// The selectable-text check (ADR 0214; the source's half of the audit: tests/e2e/selectable.spec.ts looks at what is drawn, and in `#debug`
// src/ui/selectable.ts reports a selection of the interface's words in every test). The interface's words are not text to select: only a
// text field, what is edited in place, a note's words, the Library's file facts and what is marked data-selectable (SELECTABLE) can be.
//   every     the stylesheet sets user-select: none on every element (`:where(*)`), not only the page: the browsers' own styles start a modal
//             dialog again at `text`, so a page-wide none never reached a dialog's words
//   same      the stylesheet's selectable rule is SELECTABLE of src/ui/selectable.ts, word for word
//   rules     no other rule, in the stylesheet or in a package's styles kept in its source, makes words selectable (user-select other than
//             none), unless it is one of ALLOWED below: each a text field or an editor, with why
//   reset     a rule with `all: unset` (initial, revert) sets user-select: none again: the reset puts it back to auto
//   inline    no code sets user-select other than none on an element (style.userSelect, setProperty, a style="" attribute)
//   marked    every data-selectable says why (data-selectable="<why>"), so a place made selectable on purpose is never a blank opt-out
// `npm run build`, `npm run release` and CI run it: words that can be selected by mistake are never built or released.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const files = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|css)$/.test(p)) files.push(p);
  }
};
walk(resolve(root, "src"));
if (statSync(resolve(root, "desktop"), { throwIfNoEntry: false })?.isDirectory()) walk(resolve(root, "desktop"));

/** The rules allowed to make words selectable: file, selector, why. Each one is a text field or an editor, never the interface's words. */
const ALLOWED = [
  ["src/styles.css", ":where(SELECTABLE), :where(SELECTABLE) *", "the one rule: the places of SELECTABLE and what is inside them"],
  ["src/styles.css", ".font-sample-try", "a <textarea>: typing a line to try a font"],
  ["src/styles.css", "input[data-scrub-input]", "a number field that is also dragged: its number is typed"],
  ["src/colour-picker/style.ts", "input[data-scrub-input]", "the picker's number fields (the package's own copy of the rule)"],
  ["src/markdown-editor/style.ts", ":where(.me-table) .me-cell.is-editing", "a note's table cell while its words are typed"],
  ["src/markdown-editor/style.ts", ":where(.me-preview)", "a note's preview: the person's own words, read and copied"],
];

const sel = readFileSync(resolve(root, "src/ui/selectable.ts"), "utf8");
const textInput = /export const TEXT_INPUT = '([^']+)'/.exec(sel)?.[1];
const selectableTpl = /export const SELECTABLE = `([^`]+)`/.exec(sel)?.[1];
const problems = [];
if (!textInput || !selectableTpl) problems.push("src/ui/selectable.ts: TEXT_INPUT and SELECTABLE not found");
const SELECTABLE = (selectableTpl ?? "").replace("${TEXT_INPUT}", textInput ?? "");

const at = (f, text, i) => `${relative(root, f)}:${text.slice(0, i).split("\n").length}`;
const norm = (s) => s.replace(/\s+/g, " ").trim();
const css = readFileSync(resolve(root, "src/styles.css"), "utf8");
if (!/:where\(\*\)\s*\{\s*-webkit-user-select:\s*none;\s*user-select:\s*none;\s*\}/.test(css))
  problems.push("src/styles.css: no `:where(*) { -webkit-user-select: none; user-select: none; }`: every element must be set, not only the page (a modal dialog's words start again at text)");

for (const f of files) {
  const text = readFileSync(f, "utf8");
  const rel = relative(root, f);
  if (rel === "src/ui/selectable.ts") continue;
  // rules: every user-select declaration with a value other than none, with the selector of its rule
  for (const m of text.matchAll(/(?:-webkit-|-moz-)?user-select\s*:\s*([a-z-]+)/g)) {
    if (m[1] === "none") continue;
    const open = text.lastIndexOf("{", m.index);
    const before = text.lastIndexOf("}", m.index);
    const inAttr = text.lastIndexOf('style="', m.index) > Math.max(open, before, text.lastIndexOf("\n", m.index));
    if (inAttr || open < before || open < 0) {
      problems.push(`${at(f, text, m.index)}: user-select: ${m[1]} set on an element (a style attribute): the interface's words are not selectable (mark a place data-selectable="<why>" if it must be)`);
      continue;
    }
    // (the selector: from the end of the rule before it, a comment or a line of the package's style text)
    let start = Math.max(before, text.lastIndexOf("*/", open) + 1, text.lastIndexOf(";", open), text.lastIndexOf("`", open)) + 1;
    const selector = norm(text.slice(start, open)).replace(/^\/\s*/, "");
    const shown = norm(selector.split(SELECTABLE).join("SELECTABLE"));
    if (ALLOWED.some(([file, s]) => file === rel && s === shown)) continue;
    problems.push(`${at(f, text, m.index)}: \`${shown.slice(0, 120)}\` makes words selectable (user-select: ${m[1]}): only a text field, an editor or a place of SELECTABLE (src/ui/selectable.ts) can be; add it to ALLOWED in scripts/check-selectable.mjs only if it is one, with why`);
  }
  // reset: `all: unset` (initial, revert) puts user-select back to auto, which a modal dialog takes as text: the rule sets none again
  for (const m of text.matchAll(/(?<![\w-])all\s*:\s*(unset|initial|revert|revert-layer)/g)) {
    const end = text.indexOf("}", m.index);
    const open = text.lastIndexOf("{", m.index);
    if (!/user-select\s*:\s*none/.test(text.slice(open, end))) problems.push(`${at(f, text, m.index)}: \`all: ${m[1]}\` puts user-select back to auto (selectable in a modal dialog): set \`-webkit-user-select: none; user-select: none;\` in the same rule`);
  }
  // inline: code setting it on an element
  for (const m of text.matchAll(/\.(?:webkitU|u)serSelect\s*=\s*["'`]([a-z-]*)["'`]|setProperty\(\s*["'](?:-webkit-)?user-select["']\s*,\s*["']([a-z-]*)["']/g)) {
    const v = m[1] ?? m[2];
    if (v === "none") continue;
    problems.push(`${at(f, text, m.index)}: user-select set to "${v}" from code: the interface's words are not selectable (mark a place data-selectable="<why>" if it must be)`);
  }
  // marked: data-selectable says why
  for (const m of text.matchAll(/<[a-z][^<>]*?\sdata-selectable(?:=""|(?=[\s>/]))|setAttribute\(\s*["']data-selectable["']\s*,\s*["']["']|dataset\.selectable\s*=\s*["']["']/g))
    problems.push(`${at(f, text, m.index)}: data-selectable with no why: write data-selectable="<why its words can be selected>"`);
}
// same: the stylesheet's rule is SELECTABLE
const want = `:where(${SELECTABLE}), :where(${SELECTABLE}) *`;
if (!css.includes(`${want} { -webkit-user-select: text; user-select: text; }`))
  problems.push(`src/styles.css: the selectable rule is not SELECTABLE of src/ui/selectable.ts: write \`${want.slice(0, 80)}… { -webkit-user-select: text; user-select: text; }\``);

if (problems.length) {
  console.error(`check:selectable: ${problems.length} place${problems.length === 1 ? "" : "s"} where the interface's words could be selected by mistake (ADR 0214):\n${problems.map((p) => `  ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`check:selectable: ok (every element is user-select: none but text fields, editors and ${ALLOWED.length} allowed rules; ${files.length} files read).`);
