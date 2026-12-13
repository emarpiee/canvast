// The titles check: a name that has a description beside it is short, at most three words; the description says the rest.
// It reads every object of src/ (and desktop/) that has a name (`label` or `title`, a plain string) and a description (`hint` or
// `help`): a command (title, hint), a menu row (label, hint), a settings row (label, help). Not counted: a shortcut or a note in
// brackets ("Bold (Ctrl+B)"), a trailing "…", and a value after a colon in a choice's name is still counted (keep the name short).
// `npm run build`, `npm run release` and CI run it. `--list` prints every name and its count.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export const MAX_WORDS = 3;
/** A tooltip (a `title="…"` written in the markup) is short: what it is, and its key; the README says the rest. */
export const MAX_TIP = 60;

/** Tooltips written whole in the markup (`title="…"` with no `${…}` in it) longer than MAX_TIP characters. */
export function longTips(src) {
  const found = [];
  for (const m of src.matchAll(/title="([^"$]*)"/g)) if ([...m[1]].length > MAX_TIP) found.push({ at: m.index, tip: m[1] });
  return found;
}

/** The words of a name: brackets and a trailing ellipsis left out, a token counted when it has a letter or a digit. */
export function wordsOf(name) {
  const plain = name.replace(/\([^)]*\)/g, " ").replace(/…$/, " ");
  return plain.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
}

/** Every object literal in `src` with its own (depth-one) keys: { start, keys: Map<key, string | null> }. */
export function objectsOf(src) {
  const out = [];
  const stack = []; // { start, keys, isObject }
  let i = 0;
  const n = src.length;
  let lastKey = null; // the key just read at the top object's depth, waiting for its value
  const top = () => stack[stack.length - 1];
  const readString = (q) => {
    let s = "";
    i++;
    while (i < n && src[i] !== q) {
      if (src[i] === "\\") { s += src[i + 1]; i += 2; continue; }
      if (q === "`" && src[i] === "$" && src[i + 1] === "{") return { s, dynamic: true, end: skipTemplate() };
      s += src[i++];
    }
    i++;
    return { s, dynamic: false };
  };
  // (a template with ${…}: skipped to its end, braces inside counted)
  const skipTemplate = () => {
    let depth = 0;
    while (i < n) {
      const c = src[i];
      if (c === "\\") { i += 2; continue; }
      if (depth === 0 && c === "`") { i++; return; }
      if (c === "$" && src[i + 1] === "{") { depth++; i += 2; continue; }
      if (depth > 0 && c === "}") { depth--; i++; continue; }
      if (depth > 0 && (c === '"' || c === "'")) { readString(c); continue; }
      i++;
    }
  };
  while (i < n) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i + 2); i = i < 0 ? n : i + 2; continue; }
    if (c === '"' || c === "'" || c === "`") {
      const at = i;
      const r = readString(c);
      const t = top();
      if (t && lastKey && t.depthKey === lastKey.depth) {
        // a key's value: a plain string right after `key:`
        if (/^\s*$/.test(src.slice(lastKey.end, at))) t.keys.set(lastKey.key, r.dynamic ? null : r.s);
        lastKey = null;
      }
      continue;
    }
    if (c === "{") { stack.push({ start: i, keys: new Map(), depthKey: stack.length + 1 }); i++; lastKey = null; continue; }
    if (c === "}") { const o = stack.pop(); if (o && o.keys.size) out.push(o); i++; lastKey = null; continue; }
    // a key at this object's own depth: `name:` after `{` or `,`
    const m = /^([A-Za-z_$][\w$]*)\s*:(?!:)/.exec(src.slice(i, i + 40));
    if (m && stack.length) {
      const before = src.slice(Math.max(0, i - 200), i).replace(/\s+$/, "");
      const prev = before[before.length - 1];
      if (prev === "{" || prev === ",") {
        const t = top();
        if (!t.keys.has(m[1])) t.keys.set(m[1], undefined);
        lastKey = { key: m[1], end: i + m[0].length, depth: stack.length };
        i += m[0].length;
        continue;
      }
    }
    i++;
  }
  return out;
}

/**
 * The commands and rows made by a file's own helper, where the name is a positional argument (the helper's signature in that file):
 * file, helper, the name's place and the description's (counted from 0).
 */
export const HELPERS = [
  { file: /src\/ui\/context-bar\.ts$/, fn: "cmd", name: 1, hint: 2 },
  { file: /src\/ui\/toolbar\.ts$/, fn: "prop", name: 1, hint: 2 },
  { file: /src\/ui\/settings-view\.ts$/, fn: "setCmd", name: 1, hint: 2 },
  { file: /src\/app\/canvas-commands\.ts$/, fn: "cmd", name: 2, hint: 3 },
  { file: /src\/ui\/text-editor\.ts$/, fn: "F", name: 2, hint: 3 },
];

/** The top-level arguments of every call `fn(` in `src`, each as its source text, with where the call starts. */
export function callsOf(src, fn) {
  const out = [];
  const re = new RegExp(`(?<![\\w$.])${fn}\\(`, "g");
  for (const m of src.matchAll(re)) {
    let i = m.index + m[0].length, depth = 0, start = i;
    const args = [];
    while (i < src.length) {
      const c = src[i];
      if (c === '"' || c === "'" || c === "`") {
        const q = c;
        i++;
        while (i < src.length && src[i] !== q) i += src[i] === "\\" ? 2 : 1;
        i++;
        continue;
      }
      if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}") {
        if (depth === 0) { args.push(src.slice(start, i).trim()); break; }
        depth--;
      } else if (c === "," && depth === 0) { args.push(src.slice(start, i).trim()); start = i + 1; }
      i++;
    }
    out.push({ at: m.index, args });
  }
  return out;
}

const literal = (a) => (a && /^"(?:[^"\\]|\\.)*"$/.test(a) ? JSON.parse(a) : a && /^'(?:[^'\\]|\\.)*'$/.test(a) ? a.slice(1, -1) : null);

export function longTitles(src, file = "") {
  const found = [];
  for (const h of HELPERS) {
    if (!h.file.test(file)) continue;
    for (const c of callsOf(src, h.fn)) {
      const name = literal(c.args[h.name]);
      if (typeof name === "string" && c.args[h.hint] !== undefined && wordsOf(name).length > MAX_WORDS) found.push({ at: c.at, key: h.fn, name, words: wordsOf(name).length });
    }
  }
  for (const o of objectsOf(src)) {
    if (!o.keys.has("hint") && !o.keys.has("help")) continue;
    for (const k of ["label", "title"]) {
      const v = o.keys.get(k);
      if (typeof v === "string" && wordsOf(v).length > MAX_WORDS) found.push({ at: o.start, key: k, name: v, words: wordsOf(v).length });
    }
  }
  return found;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = resolve(import.meta.dirname, "..");
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.ts$/.test(p) && !/\.d\.ts$/.test(p)) files.push(p);
    }
  };
  for (const d of ["src", "desktop"]) walk(join(root, d));
  const bad = [];
  const tips = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const t of longTitles(src, f)) bad.push(`${relative(root, f)}:${src.slice(0, t.at).split("\n").length}  ${t.key} "${t.name}" (${t.words} words)`);
    if (/^src\/(ui|app|planner|colour-picker)\//.test(relative(root, f))) for (const t of longTips(src)) tips.push(`${relative(root, f)}:${src.slice(0, t.at).split("\n").length}  "${t.tip}"`);
  }
  if (tips.length) {
    console.error(`check:titles: ${tips.length} tooltip${tips.length === 1 ? "" : "s"} longer than ${MAX_TIP} characters (a tooltip says what it is, and its key):\n  ${tips.join("\n  ")}`);
    process.exit(1);
  }
  if (bad.length) {
    console.error(`check:titles: ${bad.length} name${bad.length === 1 ? "" : "s"} longer than ${MAX_WORDS} words (the description beside it says the rest):\n  ${bad.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`check:titles: every name with a description is ${MAX_WORDS} words or fewer; every tooltip ${MAX_TIP} characters or fewer.`);
}
