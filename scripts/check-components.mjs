// The component audit: each kind of shared component has one owner file. Markup or code that makes one anywhere else fails here, so a copy cannot
// slip in. `known` lists the places that are still their own, each with why, and may only shrink. Menus: `MenuItem` needs `icon` and `hint`, so the
// compiler holds every row to them; tests/e2e/components.spec.ts opens the real ones.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const RULES = [
  { name: "Show more", re: /Show fewer|class="[^"]*show-more/, owners: ["src/ui/show-more.ts"] },
  { name: "Modal dialogs", re: /createElement\("dialog"\)/, owners: ["src/ui/modal.ts"] },
  {
    name: "Menus",
    re: /role="menu"|setAttribute\("role", "menu"\)/,
    owners: ["src/ui/more-menu.ts"],
    known: { "src/ui/navigator.ts": "the workspace list opens as a panel with a filter", "src/ui/assets-view.ts": "Place on: a chooser of canvases with a filter", "src/ui/board-filter.ts": "the one chooser of canvases with a filter, opened as a menu (a Pins window's title)" },
  },
  { name: "Menu rows", re: /role="menuitem"/, owners: ["src/ui/more-menu.ts"], known: { "src/ui/board-filter.ts": "the one chooser of canvases with a filter (Place on…, a Pins window's title)" } },
  { name: "Trees", re: /class="(tg|tree|tree-twist)["\s]/, owners: ["src/ui/tree.ts"] },
  { name: "Panels", re: /class="panel-(head|sub|body|foot)\b/, owners: ["src/ui/panel.ts"] },
  { name: "Docks", re: /class="dock["\s]/, owners: ["src/ui/toolbar.ts"] },
  { name: "Notices", re: /class="notice["\s]|className = "notice["\s]/, owners: ["src/ui/notices.ts"] },
  { name: "Settings rows", re: /class="[^"]*\bset-row\b/, owners: ["src/ui/settings-view.ts"] },
  { name: "Library cards", re: /class="[^"]*\basset-card\b/, owners: ["src/ui/assets-view.ts"], known: { "src/ui/trash-view.ts": "the Trash's cards, the same classes with its own contents" } },
];
const RETIRED_CSS = [".side-menu", ".nav-actions", ".layer-twist"];

const files = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : []; });
const all = files("src").map((p) => relative(".", p).split(sep).join("/"));
const failed = [];
// The words of backups and exports (ui/export-words.ts): the old, mixed wordings never come back.
const OLD_EXPORT_WORDS = /"(Export (a backup|all files|files as ZIP|to a file|as archive|backup|ZIP|changes|files|the item|the folder|a board|a canvas)|Import (backup|a backup|a file…|a \.canvast archive|archive))\b/;
for (const f of all) if (f !== "src/ui/export-words.ts" && OLD_EXPORT_WORDS.test(readFileSync(f, "utf8"))) failed.push(`Export words: ${f} names a backup, an export or an import in its own words. Take them from src/ui/export-words.ts (EXPORT_WORDS).`);
for (const r of RULES) {
  const inUse = new Set();
  for (const f of all) {
    if (!r.re.test(readFileSync(f, "utf8"))) continue;
    if (r.owners.includes(f)) continue;
    if (r.known?.[f]) inUse.add(f);
    else failed.push(`${r.name}: ${f} makes its own. Use ${r.owners.join(" or ")}.`);
  }
  for (const f of Object.keys(r.known ?? {})) if (!inUse.has(f)) failed.push(`${r.name}: ${f} no longer makes its own: take it off the known list.`);
  console.log(`${r.name}: ${r.owners.join(", ")}${r.known ? `; still their own: ${Object.keys(r.known).join(", ")}` : ""}`);
}
// Floating panels are made of the shared parts (ADR 0156): in the header, buttons are the panel's own `.layer-btn`; in the strip under it, a
// button that opens a list is the Styles panel's chooser (`.pick-current`) and a search field sits in `.layers-filter`. A look of its own
// for one of these (another dropdown button, a search box with its own padding) fails here, so a new panel cannot drift from the theme.
const templ = (src, key) => {
  const out = [];
  for (const m of src.matchAll(new RegExp(`\\b${key}: \``, "g"))) {
    let i = m.index + m[0].length, depth = 0, s = "";
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === "\\") { s += c + src[++i]; continue; }
      if (c === "$" && src[i + 1] === "{") depth++;
      else if (c === "}" && depth) depth--;
      else if (c === "`" && !depth) break;
      s += c;
    }
    out.push(s);
  }
  return out;
};
for (const f of all) {
  const src = readFileSync(f, "utf8");
  if (!src.includes("panelHtml({")) continue;
  for (const t of templ(src, "tools")) for (const b of t.match(/<button\b[^>]*>/g) ?? []) if (!/class="[^"]*\blayer-btn\b/.test(b)) failed.push(`Panels: ${f}: a header button that is not the panel's .layer-btn: ${b.slice(0, 90)}`);
  for (const t of templ(src, "sub")) {
    for (const b of t.match(/<button\b[^>]*>/g) ?? []) if (/aria-haspopup=/.test(b) && !/class="[^"]*\bpick-current\b/.test(b)) failed.push(`Panels: ${f}: a button that opens a list is the shared chooser (.pick-current): ${b.slice(0, 90)}`);
    if (/type="search"/.test(t) && !/class="[^"]*\blayers-filter\b/.test(t)) failed.push(`Panels: ${f}: a search field in a panel's strip sits in .layers-filter.`);
  }
}
console.log("Panels' parts: header buttons .layer-btn, choosers .pick-current, search in .layers-filter");
// A menu row's description is very short, wherever it is written.
const HINT_MAX = 44;
for (const f of all) for (const m of readFileSync(f, "utf8").matchAll(/\bhint: "([^"]*)"/g)) if (m[1].length > HINT_MAX) failed.push(`Menu rows: ${f}: "${m[1]}" is over ${HINT_MAX} characters.`);
const css = readFileSync("src/styles.css", "utf8");
// Every colour of the notes editor (src/markdown-editor/) is the theme's: one its own stylesheet sets and our theme does not would show through, whatever the accent.
for (const m of readFileSync("src/markdown-editor/style.ts", "utf8").matchAll(/(--me-[a-z0-9-]+):\s*oklch\(/g)) {
  if (!css.includes(`${m[1]}:`)) failed.push(`Notes editor colours: ${m[1]} has its own colour. Set it in the .me rule in src/styles.css.`);
}
// One arrow for what opens: the chevron icon or --chevron-mask, never a character.
for (const f of [...all, "src/styles.css", "src/index.html"]) if (/[▾▼▿▽⌄˅⏷]/.test(readFileSync(f, "utf8"))) failed.push(`Arrows: ${f} writes an arrow as a character. Use ICONS.chevronDown or --chevron-mask.`);
// What opens a list never has an arrow taking room beside its words (the owner's rule): a button with words, a chip or a list field has no mark at
// all (it is held down while open); an icon alone on a bar wears the corner mark (aria-haspopup). Only a button that is nothing but its arrow
// (data-arrow-only) and what folds open in place (aria-expanded, no aria-haspopup) keep the arrow; --chevron-mask is only for what folds.
const ARROW = /ICONS\.chevronDown|icons\.chevron\b/g;
for (const f of all) {
  const text = readFileSync(f, "utf8");
  for (const m of text.matchAll(ARROW)) {
    const before = text.slice(0, m.index);
    const open = before.lastIndexOf("<button"), shut = before.lastIndexOf("</button>");
    const tag = open > shut ? text.slice(open, text.indexOf(">", open) + 1) : "";
    const line = before.split("\n").length;
    if (!tag) {
      if (!/^\s*\w+: ICONS\.chevronDown,?/.test(text.slice(text.lastIndexOf("\n", m.index) + 1, m.index + 20))) failed.push(`Drop marks: ${f}:${line} puts an arrow outside a button's own markup. A button that opens a list has no arrow (an icon alone on a bar takes the corner mark from aria-haspopup).`);
    } else if (/aria-haspopup/.test(tag) && !/data-arrow-only/.test(tag)) failed.push(`Drop marks: ${f}:${line} gives a button that opens a list an arrow beside its words. Take the arrow out: its look says it opens (an icon alone on a bar gets the corner mark from aria-haspopup).`);
  }
}
for (const rule of css.split("}")) if (/--chevron-(mask|image)\)/.test(rule) && /select|vchip/.test(rule.split("{")[0] ?? "")) failed.push(`Drop marks: src/styles.css gives a list field an arrow (${(rule.split("{")[0] ?? "").trim().slice(0, 60)}). A list field has no arrow.`);
console.log("Drop marks: no arrow on what opens a list; arrows only on arrow-only buttons (data-arrow-only) and folds");
// The browser's own colour picker: every colour is chosen in the app's (ui/colour-popover.ts), which keeps transparency, the swatches and the
// recent colours, and stays inside the window. Desktop and the built page are read too.
const NATIVE_COLOUR = /type\s*=\s*\\?["'`]?color\b|\.type\s*=\s*["'`]color["'`]|setAttribute\(\s*["'`]type["'`]\s*,\s*["'`]color/;
const desktop = statSync("desktop", { throwIfNoEntry: false }) ? files("desktop").map((p) => relative(".", p).split(sep).join("/")) : [];
for (const f of [...all, ...desktop, "src/index.html"]) if (NATIVE_COLOUR.test(readFileSync(f, "utf8").replace(/:not\(\[type="color"\]\)|\[type=color\]|\[type="color"\]/g, ""))) failed.push(`Colour pickers: ${f} uses the browser's colour picker (<input type="color">). Open the app's with openColourPopover (src/ui/colour-popover.ts).`);
// One tick for what is chosen in a list, in every view (painting, canvas, notes, the Library): a menu row's tick from more-menu.ts and a
// dropdown's from its ::after, both at the row's right end in the accent; the chosen row looks like the others (no background, no bold), so
// it is never mistaken for the row under the pointer. Only the checkbox and the dropdown draw --check-mask.
const TICK_RULES = [/^input\[type="checkbox"\]:checked::before$/, /^\.combo-pop \.combo-item\[aria-selected="true"\]::after$/];
for (const f of all) if (f !== "src/ui/more-menu.ts" && /\bmenu-tick\b/.test(readFileSync(f, "utf8"))) failed.push(`Ticks: ${f} draws a menu tick of its own. Set \`checked\` on the menu row (ui/more-menu.ts draws it).`);
for (const rule of css.split("}")) {
  const [sel = "", body = ""] = rule.split("{");
  const sels = sel.replace(/\/\*[\s\S]*?\*\//g, "").split(",").map((x) => x.trim()).filter(Boolean);
  if (body.includes("var(--check-mask)") && !sels.every((x) => TICK_RULES.some((r) => r.test(x)))) failed.push(`Ticks: src/styles.css draws a tick in "${sel.trim()}". Use a menu row's \`checked\` or the dropdown's tick.`);
  if (sels.some((x) => /\.pop-menu[^,]*\.is-checked$|\.combo-item\[aria-selected="true"\]$/.test(x)) && /\b(background|font-weight|border|outline)\s*:/.test(body)) failed.push(`Ticks: src/styles.css changes the look of a chosen row ("${sel.trim()}"): only its tick says it is chosen.`);
  if (sels.some((x) => /\.menu-tick svg$|\.combo-item\[aria-selected="true"\]::after$/.test(x)) && /\b(color|background)\s*:/.test(body) && !body.includes("--hud-accent-text")) failed.push(`Ticks: "${sel.trim()}" is not in the accent (--hud-accent-text) as every tick is.`);
}
if (!/\.pop-menu \.menu-tick \{[^}]*margin-left: auto/.test(css) || !/\.combo-pop \.combo-item::after \{[^}]*margin-left: auto/.test(css)) failed.push("Ticks: a menu's and a dropdown's tick both sit at the row's right end (margin-left: auto).");
console.log("Ticks: one tick, at the right end in the accent, in menus and dropdowns alike");
// One selection box (render/gizmo.ts): its look, its handles, its turn handle and the tag that names a handle, for the canvas and the
// painting's reference images and Transform tool. Nothing else draws a selection box's handles or its tag; the keys held while a
// handle is dragged are gizmoKeys (interaction/tool-geometry.ts).
const BOX_USERS = { "src/render/scene-renderer.ts": "drawSelection", "src/painting/ref-tool.ts": "draw", "src/painting/app.ts": "drawTransform" };
for (const [f, fn] of Object.entries(BOX_USERS)) {
  const text = readFileSync(f, "utf8"), at = text.search(new RegExp(`function ${fn}\\(`));
  if (at < 0) { failed.push(`Selection box: ${f} has no ${fn}() any more: update BOX_USERS in check-components.mjs.`); continue; }
  const body = text.slice(at, text.indexOf("\n  }\n", at) + 4 > at ? text.indexOf("\n}\n", at) : undefined).split(/\n {0,2}function /)[0];
  if (/fillRect\(|strokeRect\(|roundRect\(|"#c0c0c0"/.test(body)) failed.push(`Selection box: ${f} ${fn}() draws handles of its own. Use render/gizmo.ts (the painting: its host's gizmo).`);
}
for (const f of all) {
  if (f === "src/render/gizmo.ts" || f === "src/interaction/tool-geometry.ts") continue;
  const text = readFileSync(f, "utf8").split("\n").filter((l) => !l.includes("// gizmo:")).join("\n"); // (marked: not a box's handle)
  if (/HANDLE_SIZE_PX\s*\/\s*2[^\n]*(fillRect|strokeRect)|(fillRect|strokeRect)[^\n]*HANDLE_SIZE_PX/.test(text)) failed.push(`Selection box: ${f} draws a handle square of its own. Use drawSquares of render/gizmo.ts.`);
  if (/(shiftKey|keys\(e\)\.shift)[^\n]*(ANGLE_STEP|45°|7\.5°|Math\.PI \/ 4 \/ 6)/.test(text)) failed.push(`Selection box: ${f} keeps a turn step of its own. Use gizmoKeys (interaction/tool-geometry.ts).`);
}
console.log("Selection box: one look and one key rule (render/gizmo.ts, gizmoKeys) for every selection box");
// Hovered active is not hovered (the owner's rule): every look of a button, tab or row that is on (an accent fill on aria-pressed, -checked or
// -selected "true") has its hover in the one shared rule at the end of src/styles.css, so no pressed button turns dark under the pointer.
{
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const shared = plain.match(/([^{}]*)\{\s*color: var\(--hud-accent-fg\); background: var\(--hud-accent-hover\); \}\s*$/)?.[1] ?? "";
  const parts = (sel) => { const out = []; let depth = 0, cur = ""; for (const ch of sel) { if (ch === "(") depth++; if (ch === ")") depth--; if (ch === "," && !depth) { out.push(cur.trim()); cur = ""; } else cur += ch; } out.push(cur.trim()); return out; };
  const want = new Set(parts(shared).map((x) => x.replace(/\s+/g, " ")));
  for (const [, sel, body] of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/background(?:-color)?:\s*var\(--hud-accent\)/.test(body)) continue;
    for (const part of parts(sel.replace(/\s+/g, " "))) {
      if (!/\[aria-(?:pressed|checked|selected)="true"\](?::not\([^)]*\))?$/.test(part) || part.includes(":hover")) continue;
      if (!want.has(`${part}:hover:not(:disabled)`)) failed.push(`Hovered active: "${part}" is on with the accent but has no hover in the shared rule at the end of src/styles.css. Add "${part}:hover:not(:disabled)" to it.`);
    }
  }
}
console.log("Hovered active: one shared look for every on button under the pointer");
// A size or an amount is a slider, never a list of its values (the owner's rule): a menu row made for each number of a list of numbers fails.
{
  const NUMS = String.raw`\[(?:\s*-?\d+(?:\.\d+)?\s*,){2,}\s*-?\d+(?:\.\d+)?\s*\](?:\s*as\s*const)?`;
  for (const f of all) {
    const text = readFileSync(f, "utf8");
    const names = [...text.matchAll(new RegExp(String.raw`const\s+(\w+)\s*(?::[^=]+)?=\s*${NUMS}`, "g"))].map((m) => m[1]);
    const lists = [new RegExp(String.raw`${NUMS}\)?\s*\.map\(`, "g"), ...names.map((n) => new RegExp(String.raw`\b${n}\.map\(`, "g"))];
    for (const re of lists)
      for (const m of text.matchAll(re)) {
        const body = text.slice(m.index + m[0].length, m.index + m[0].length + 300);
        if (/\b(?:label|name)\s*:\s*`[^`]*\$\{/.test(body) && /checked|command:|does:|menuitem/.test(body))
          failed.push(`Slider, not a list: ${f}:${text.slice(0, m.index).split("\n").length} makes a menu row for each number of a list. Use one row with a slider (range).`);
      }
  }
}
console.log("Sliders: no menu lists a size's values as rows");
// A plain wheel scrolls whatever scrolls sideways only, everywhere (the owner's rule): one listener for the whole app (src/ui/wheel-sideways.ts,
// installed at start). It must stay installed, and no row turns the wheel sideways on its own.
if (!/^\s*installWheelSideways\(\);/m.test(readFileSync("src/app/main.ts", "utf8"))) failed.push("Wheel sideways: src/app/main.ts no longer installs installWheelSideways(): a row that scrolls sideways would need Shift+wheel.");
for (const f of all) {
  if (f === "src/ui/wheel-sideways.ts") continue;
  const text = readFileSync(f, "utf8");
  if (/addEventListener\(\s*"wheel"[\s\S]{0,600}?scrollLeft\s*(?:\+=|=)[^;\n]*delta[XY]/.test(text)) failed.push(`Wheel sideways: ${f} turns the wheel into a sideways scroll on its own. Leave it to src/ui/wheel-sideways.ts.`);
}
console.log("Wheel sideways: one listener, every row that scrolls sideways");
// Every number of the app is dragged to change it (the owner's rule): the scrub is installed once on the whole page, and works from a field
// with no name as from a named one, so no number field is left out.
if (!/^\s*scrubNumbers\(document\.body\);/m.test(readFileSync("src/app/main.ts", "utf8"))) failed.push("Scrub: src/app/main.ts no longer installs scrubNumbers(document.body): a number field outside the places that call it would not drag.");
console.log("Scrub: every number field drags");
// Ctrl+Enter is the command palette's, everywhere (the owner's rule): no other part of the app reads Enter with Ctrl (src/app/main.ts opens it).
for (const f of all) {
  if (f === "src/app/main.ts" || f === "src/settings/keymap.ts" || !f.endsWith(".ts")) continue; // (the palette's own key and its binding)
  const text = readFileSync(f, "utf8");
  if (/key\s*===\s*"Enter"\s*&&\s*\(?\s*e\.(?:ctrlKey|metaKey)|e\.(?:ctrlKey|metaKey)[^;\n]{0,40}key\s*===\s*"Enter"|"(?:Ctrl|Mod)[+-]Enter"/.test(text.replace(/^\s*\/\/.*$/gm, ""))) failed.push(`Ctrl+Enter: ${f} takes Ctrl+Enter, the command palette's key everywhere. Give it another key.`);
}
console.log("Ctrl+Enter: the command palette's alone");
for (const c of RETIRED_CSS) if (css.includes(c)) failed.push(`src/styles.css still styles ${c}, which the shared component replaced.`);
if (failed.length) {
  console.error(`\ncheck:components failed:\n${failed.map((f) => `  ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("check:components ok");
