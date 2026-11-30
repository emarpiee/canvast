// The spacing check (the source's half of the spacing audit; tests/e2e/spacing.spec.ts measures what is drawn). Every part of the interface
// has room to breathe, by the Density's own spacing:
//   wrapper   a field's wrapper (a <label> or <fieldset>, or a class named …-field, …-fields, …-form, …-row or …-actions on one) has a style
//             of its own: one with none lays its name and its field against each other (the bug of the macro dialog's fields)
//   textarea  a <textarea> that takes a one-line field's class (`prompt-input`) has a textarea rule too, or it is squeezed to one line
//   tokens    every margin, padding and gap is a Density token (`npm run check:tokens`, run here too)
// `npm run build`, `npm run release` and CI run it: a part with no room is never built or released.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";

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
// (every style the app has: the stylesheet, and the packages' own, kept as text in their sources)
const styles = files.map((f) => readFileSync(f, "utf8")).join("\n");
const styled = (cls) => new RegExp(`\\.${cls.replace(/[-]/g, "\\-")}(?![\\w-])`).test(styles);
const problems = [];
const WRAPPER = /-(field|fields|form|row|actions)$/;
for (const f of files.filter((x) => x.endsWith(".ts"))) {
  const text = readFileSync(f, "utf8");
  const at = (i) => `${relative(root, f)}:${text.slice(0, i).split("\n").length}`;
  for (const m of text.matchAll(/<(label|fieldset|div|span)\s[^>]*?class="([^"$]+)"/g)) {
    const classes = m[2].split(/\s+/).filter(Boolean);
    const wrapper = m[1] === "label" || m[1] === "fieldset";
    for (const c of classes) if ((wrapper || WRAPPER.test(c)) && !styled(c)) problems.push(`${at(m.index)}: <${m[1]} class="${c}"> has no style: give it room (a gap between its name and its field, room after it), or use the shared field (ui/confirm.ts fieldHtml)`);
  }
  for (const m of text.matchAll(/<textarea\s[^>]*?class="([^"$]+)"/g))
    if (m[1].split(/\s+/).includes("prompt-input") && !/textarea\.prompt-input/.test(styles)) problems.push(`${at(m.index)}: a <textarea> with the one-line field's class and no textarea rule: it is squeezed to one line`);
}
const tokens = spawnSync(process.execPath, [resolve(root, "scripts/check-tokens.mjs")], { cwd: root, encoding: "utf8" });
if (tokens.status !== 0) problems.push(`spacing and sizes are Density tokens (npm run check:tokens):\n${(tokens.stdout + tokens.stderr).trim()}`);
if (problems.length) {
  console.error(`check:spacing: ${problems.length} part${problems.length === 1 ? "" : "s"} with no room to breathe:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  process.exit(1);
}
console.log("check:spacing: ok (every field's wrapper has its style; spacing is Density tokens).");
