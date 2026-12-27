// The manual's pictures (MANUAL.md) and tests/shots/manifest.ts agree (CLAUDE.md "Screenshots"): every picture the README links under
// docs/screenshots/ is a declared shot (or one of the few made another way), and every declared shot is linked from the README.
import { readFileSync } from "node:fs";

const readme = readFileSync("MANUAL.md", "utf8"); // (the full manual: README.md is its short front)
const manifest = readFileSync("tests/shots/manifest.ts", "utf8");
const declared = new Set([...manifest.matchAll(/^\s*"([a-z0-9-]+)": \{ section:/gm)].map((m) => m[1]));
const linked = new Set([...readme.matchAll(/docs\/screenshots\/([a-z0-9-]+)\.webp/g)].map((m) => m[1]));
// (made by other scripts: the animation, the showcase dive, the desktop app in Electron)
const OTHER = new Set(readFileSync("tests/shots/other-pictures.txt", "utf8").split("\n").filter((l) => l && !l.startsWith("#")));
const problems = [];
for (const n of linked) if (!declared.has(n) && !OTHER.has(n)) problems.push(`the manual links docs/screenshots/${n}.webp, which no shot declares (tests/shots/manifest.ts)`);
for (const n of declared) if (!linked.has(n)) problems.push(`the shot "${n}" is declared but the manual does not show it`);
// (a picture put between two rows splits a table: the rows after it, with no header of their own, show as raw text on the site)
readme.split("\n").forEach((line, i, all) => {
  if (line.startsWith("|") && !all[i - 1]?.startsWith("|") && !/^\|[ :|-]+\|?$/.test(all[i + 1] ?? "")) problems.push(`MANUAL.md line ${i + 1}: a table with no header row (a picture between its rows?): ${line.slice(0, 60)}`);
});
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`check:shots: ${linked.size} pictures in the manual, ${declared.size} declared shots, all matched.`);
