#!/usr/bin/env node
// Every action is a command (ADR 0205). This check reads the app's source and fails when an action is not one:
//
//   handler   a click, double-click, context-menu, change, input or submit listener (or `.onclick =`) whose code does not run a command
//             (`runCommand(`, `commands.run(`, `commands.execute(`, `registry.run(`, `registry.execute(`, `pressCommand(`) and is not
//             marked as view state (`// view-state: <why>` on its line or the line above: it only changes what is shown, as folding a
//             section, typing in a search box, a tab, a hover), or as a named handler that runs commands (`// commands: <which>`: this
//             check reads text, so it cannot follow a function's name to its body)
//   menu      a menu row (an object with `label:` and `run:`) without `command:` (the id of the command it runs)
//   command   a command (an object with `title:` and `group:` that runs: `run:`, `exec:` or `takes:`) without a fixed `id:`, a `hint:`, a
//             `risk:` and `exec:` or `takes:` (not the old `run:`)
//   import    a command file (src/commands/) that imports the interface (src/ui/): commands work without the page drawn
//
// Every action of the app follows the rule: there is no allowance. (While the app was moved to commands, scripts/lib/commands-todo.json
// counted what was left per file; it emptied in 0.60.15 and went.)
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const TODO = join(ROOT, "scripts/lib/commands-todo.json");
const SCAN = ["src"];
const SKIP = [/^src\/commands\//, /\.d\.ts$/, /^src\/gen\//, /^src\/render\//, /^src\/core\//, /^src\/scene\//, /^src\/storage\//];

const RUNS = /\b(runCommand|pressCommand|commands\.(run|execute|batch)|registry\.(run|execute|batch))\s*\(/;
const MARK = /\/\/\s*(view-state|typing|commands):\s*\S/;

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (p.endsWith(".ts")) out.push(p);
  }
  return out;
}

/** The text with comments and strings blanked (same length, so offsets and lines stay), for finding brackets. */
function blank(src) {
  let out = "";
  let i = 0;
  const n = src.length;
  const keep = (s) => s.replace(/[^\n]/g, " ");
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === "/" && d === "/") {
      const e = src.indexOf("\n", i);
      const end = e < 0 ? n : e;
      out += keep(src.slice(i, end));
      i = end;
    } else if (c === "/" && d === "*") {
      const e = src.indexOf("*/", i + 2);
      const end = e < 0 ? n : e + 2;
      out += keep(src.slice(i, end));
      i = end;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
      out += c + keep(src.slice(i + 1, j)) + (src[j] ?? "");
      i = j + 1;
    } else if (c === "`") {
      // (a template: its text is blanked, its ${…} kept, with nesting)
      let j = i + 1;
      out += "`";
      while (j < n && src[j] !== "`") {
        if (src[j] === "\\") {
          out += "  ";
          j += 2;
        } else if (src[j] === "$" && src[j + 1] === "{") {
          let depth = 1;
          let k = j + 2;
          while (k < n && depth) {
            if (src[k] === "{") depth++;
            else if (src[k] === "}") depth--;
            k++;
          }
          out += src.slice(j, k);
          j = k;
        } else {
          out += src[j] === "\n" ? "\n" : " ";
          j++;
        }
      }
      out += "`";
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** The end of the bracket that opens at `at` (in the blanked text). */
function close(text, at) {
  const open = text[at];
  const shut = { "(": ")", "{": "}", "[": "]" }[open];
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    if (text[i] === open) depth++;
    else if (text[i] === shut && --depth === 0) return i;
  }
  return text.length - 1;
}

/** The `{` of the object literal around `at`, or -1. */
function openerOf(text, at) {
  let depth = 0;
  for (let i = at; i >= 0; i--) {
    const c = text[i];
    if (c === "}" || c === ")" || c === "]") depth++;
    else if (c === "(" || c === "[") {
      if (depth === 0) return -1;
      depth--;
    } else if (c === "{") {
      if (depth === 0) return i;
      depth--;
    }
  }
  return -1;
}

const lineOf = (src, at) => src.slice(0, at).split("\n").length;

/** The keys at the top level of an object literal (its own, not those of objects inside it). */
function topKeys(text, from, to) {
  const keys = new Set();
  let depth = 0;
  for (let i = from + 1; i < to; i++) {
    const c = text[i];
    if (c === "{" || c === "(" || c === "[") depth++;
    else if (c === "}" || c === ")" || c === "]") depth--;
    else if (depth === 0) {
      const m = /^(?:\.\.\.)?([A-Za-z_$][\w$]*)\??\s*(:|\(|,|\s*})/.exec(text.slice(i, i + 64)); // (an optional key too: command?:)
      const prev = text.slice(Math.max(from + 1, i - 1), i);
      if (m && (i === from + 1 || /[\s,{]/.test(prev))) {
        keys.add(m[1]);
        i += m[1].length - 1;
      }
    }
  }
  return keys;
}

function problems(path) {
  const src = readFileSync(path, "utf8");
  const text = blank(src);
  const lines = src.split("\n");
  const found = [];
  const marked = (at) => {
    const l = lineOf(src, at);
    return MARK.test(lines[l - 1] ?? "") || MARK.test(lines[l - 2] ?? "");
  };
  // handlers
  for (const m of src.matchAll(/addEventListener\(\s*"(click|dblclick|contextmenu|change|input|submit)"/g)) {
    if (!text.startsWith("addEventListener", m.index)) continue; // (in a comment or a string)
    const at = m.index + "addEventListener".length;
    const end = close(text, at);
    const body = src.slice(at, end + 1);
    if (RUNS.test(body) || marked(m.index)) continue;
    found.push({ kind: "handler", line: lineOf(src, m.index), what: `a "${m[1]}" listener that does not run a command` });
  }
  for (const m of text.matchAll(/\.on(click|dblclick|change|input|submit)\s*=(?!=)/g)) {
    const l = lineOf(src, m.index);
    const stmt = src.slice(m.index, src.indexOf(";", m.index) + 1 || m.index + 400);
    if (RUNS.test(stmt) || marked(m.index)) continue;
    found.push({ kind: "handler", line: l, what: `".on${m[1]}" that does not run a command` });
  }
  // menu rows and commands: objects with a run
  const seen = new Set();
  for (const m of text.matchAll(/(?<![\w$.])(run|exec|takes)\s*[:(]/g)) {
    const open = openerOf(text, m.index - 1);
    if (open < 0 || seen.has(open)) continue;
    seen.add(open);
    const end = close(text, open);
    const keys = topKeys(text, open, end);
    const line = lineOf(src, open);
    if (keys.has("label") && keys.has("run") && !keys.has("title")) {
      if (!keys.has("command")) found.push({ kind: "menu", line, what: "a menu row without the command it runs (command:)" });
    } else if (keys.has("title") && keys.has("group")) {
      const miss = ["id", "hint", "risk"].filter((k) => !keys.has(k));
      if (!keys.has("exec") && !keys.has("takes")) miss.push("exec");
      if (keys.has("run") && !keys.has("exec")) miss.push("(not the old run:)");
      if (miss.length) found.push({ kind: "command", line, what: `a command without ${miss.join(", ")}` });
    }
  }
  return found;
}

function importProblems() {
  const out = [];
  for (const p of files(join(ROOT, "src/commands"))) {
    const src = readFileSync(p, "utf8");
    for (const m of src.matchAll(/^import[^;]*from\s+"([^"]+)"/gm)) {
      if (/(^|\/)ui\//.test(m[1])) out.push(`${relative(ROOT, p)}:${lineOf(src, m.index)}: a command file imports the interface (${m[1]}); commands work without the page drawn`);
    }
  }
  return out;
}

// ---- the audit (part of the check: it fails on any) ---------------------------------------------------------------------------------
// It finds what the check above lets through: what is marked as typing but is a button (an edit made in the page), key and pointer
// listeners that run no command, and key bindings that run code (CodeMirror's `{ key, run }`). What is not an action is marked with why:
//
//   // view-state: <why>   only what is shown changes (a list's arrow keys, a menu closed by a press outside, a viewer's zoom)
//   // commands: <which>   a named handler that runs those commands (this check reads text: it cannot follow a name to its body)
//   (a gesture held down, a drag, a stroke, runs its command at its end: canvas.gesture, library.moveProperty, notes.moveBlock)
//   // typing: <why>       (key listeners and key bindings) keys that write or move in the words being typed: Enter, Tab, a newline
//
// The check reads the code; the app checks itself as it runs too: every change of the person's data made while no command runs is
// reported (src/commands/guard.ts), and the end-to-end harness fails the test that made it.
//
// `npm run check:commands` runs it and fails (CI, `npm run build`, `npm run release`); `--audit` lists every one (`--list`: each line).
function auditProblems(path) {
  const src = readFileSync(path, "utf8");
  const text = blank(src);
  const lines = src.split("\n");
  const found = [];
  const near = (at) => [lines[lineOf(src, at) - 1] ?? "", lines[lineOf(src, at) - 2] ?? ""].join("\n");
  for (const m of src.matchAll(/addEventListener\(\s*"(click|dblclick|contextmenu|change|input|submit)"/g)) {
    if (!text.startsWith("addEventListener", m.index)) continue;
    const body = src.slice(m.index, close(text, m.index + "addEventListener".length) + 1);
    if (!RUNS.test(body) && /\/\/\s*typing:/.test(near(m.index))) found.push({ line: lineOf(src, m.index), what: `a "${m[1]}" listener marked typing that edits without a command` });
  }
  // (every listener of an action's events, by addEventListener or a helper of the same shape, onPanel("click", …), and one whose event is a
  // name held in a variable: each runs a command or says why it is not one)
  const EVENTS = "keydown|keyup|mousedown|mouseup|pointerdown|pointerup|pointercancel|wheel|focusout|blur|drop|paste|cut|copy|dragend|touchend|auxclick";
  for (const m of src.matchAll(new RegExp(`(addEventListener|\\bon[A-Z]\\w*)\\(\\s*(?:"(${EVENTS}|click|dblclick|contextmenu|change|input|submit)"|([a-z]\\w*)\\s*,)`, "g"))) {
    if (!text.startsWith(m[1], m.index)) continue;
    if (m[3] && m[1] !== "addEventListener") continue; // (a helper called with a value is no listener: onChange(cols, …))
    if (m[1] === "addEventListener" && m[2] && /^(click|dblclick|contextmenu|change|input|submit)$/.test(m[2])) continue; // (the check above's)
    const body = src.slice(m.index, close(text, m.index + m[1].length) + 1);
    const ev = m[2] ?? m[3];
    // (typing: keys, and the clipboard's events in the words being typed)
    const ok = /^(key|paste$|cut$|copy$)/.test(ev) ? /\/\/\s*(view-state|commands|typing):\s*\S/ : /\/\/\s*(view-state|commands):\s*\S/;
    if (!RUNS.test(body) && !ok.test(near(m.index))) found.push({ line: lineOf(src, m.index), what: `a "${ev}" listener${m[3] ? " (its event a name held)" : ""} that runs no command` });
  }
  for (const m of text.matchAll(/(?<![\w$.])key\s*:/g)) {
    const open = openerOf(text, m.index - 1);
    if (open < 0) continue;
    const keys = topKeys(text, open, close(text, open));
    if (keys.has("key") && keys.has("run") && !RUNS.test(src.slice(open, close(text, open) + 1)) && !/\/\/\s*(view-state|commands|typing):\s*\S/.test(near(open))) found.push({ line: lineOf(src, open), what: "a key binding that runs code, not a command" });
  }
  return found;
}
if (process.argv.includes("--audit")) {
  const strict = process.argv.includes("--strict");
  const rows = [];
  let n = 0;
  for (const rel of SCAN.flatMap((d) => files(join(ROOT, d))).map((p) => relative(ROOT, p)).filter((p) => !SKIP.some((r) => r.test(p))).sort()) {
    const found = auditProblems(join(ROOT, rel));
    if (!found.length) continue;
    n += found.length;
    rows.push([rel, found.length]);
    if (process.argv.includes("--list")) for (const f of found) console.log(`${rel}:${f.line}: ${f.what}`);
  }
  for (const [rel, k] of rows) console.log(`  ${String(k).padStart(4)}  ${rel}`);
  const say = n ? `audit:commands: ${n} actions are not commands, in ${rows.length} files (ADR 0205; --list shows each).` : "audit:commands: every action is a command.";
  console.log(say);
  process.exit(strict && n ? 1 : 0);
}

const shrink = process.argv.includes("--shrink");
const list = process.argv.includes("--list");
const todo = existsSync(TODO) ? JSON.parse(readFileSync(TODO, "utf8")) : { files: {} }; // (the list of actions made before the rule: gone once it was empty)
const listed = todo.files ?? {};
const errors = [...importProblems()];
const counts = {};
const all = SCAN.flatMap((d) => files(join(ROOT, d)))
  .map((p) => relative(ROOT, p))
  .filter((p) => !SKIP.some((r) => r.test(p)))
  .sort();
let total = 0;
for (const rel of all) {
  const found = problems(join(ROOT, rel));
  if (!found.length) continue;
  counts[rel] = found.length;
  total += found.length;
  const allowed = listed[rel] ?? 0;
  if (list) for (const f of found) console.log(`${rel}:${f.line}: ${f.kind}: ${f.what}`);
  if (found.length > allowed) {
    errors.push(`${rel}: ${found.length} actions that are not commands, ${allowed} allowed (a new action must be a command, ADR 0205):`);
    for (const f of found) errors.push(`  ${rel}:${f.line}: ${f.kind}: ${f.what}`);
  }
}
// (the audit's: every key, pointer and key binding is a command or says why it is not)
for (const rel of all) for (const f of auditProblems(join(ROOT, rel))) errors.push(`${rel}:${f.line}: ${f.what} (mark it // view-state:, // gesture:, // typing: or // commands: with why, when it is not an action)`);
const stale = Object.entries(listed).filter(([f, n]) => (counts[f] ?? 0) < n);
if (shrink) {
  const next = { ...todo, files: Object.fromEntries(Object.entries(listed).map(([f, n]) => [f, Math.min(n, counts[f] ?? 0)]).filter(([, n]) => n > 0)) };
  writeFileSync(TODO, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`check:commands: commands-todo.json lowered (${stale.length} files).`);
} else for (const [f, n] of stale) errors.push(`${f}: ${counts[f] ?? 0} actions left, the list says ${n}: lower it (npm run check:commands -- --shrink), the list only shrinks`);

if (errors.length) {
  console.error(errors.join("\n"));
  console.error(`\ncheck:commands: ${errors.filter((e) => !e.startsWith("  ")).length} problems. The rule: CLAUDE.md, "Commands".`);
  process.exit(1);
}
console.log(`check:commands: ok (${total} actions before the rule still to move, in ${Object.keys(counts).length} files).`);
