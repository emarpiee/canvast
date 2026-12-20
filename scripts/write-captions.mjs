// docs/screenshots/captions.json: every README picture's file, section, use and alt text (from tests/shots/manifest.ts), the animation,
// and the studies' credits (scripts/showcase/art/art.json), in one list a web page can read beside the pictures themselves.
// `node scripts/write-captions.mjs` writes it; `node scripts/write-captions.mjs --check` (in check:shots) fails when it is out of date.
import { readFileSync, writeFileSync } from "node:fs";

const unq = (s) => JSON.parse(`"${s}"`);
export function captions() {
  const manifest = readFileSync("tests/shots/manifest.ts", "utf8");
  const pictures = [...manifest.matchAll(/^\s*"([a-z0-9-]+)": \{ section: "((?:[^"\\]|\\.)*)", use: "((?:[^"\\]|\\.)*)", alt: "((?:[^"\\]|\\.)*)"/gm)]
    .map(([, name, section, use, alt]) => ({ file: `${name}.webp`, section: unq(section), use: unq(use), alt: unq(alt) }));
  const readme = readFileSync("README.md", "utf8");
  const gif = /!\[((?:[^\]\\]|\\.)*)\]\(docs\/screenshots\/canvast-60s\.gif\)/.exec(readme);
  const art = JSON.parse(readFileSync("scripts/showcase/art/art.json", "utf8"));
  return {
    note: "Written by scripts/write-captions.mjs from tests/shots/manifest.ts, README.md and scripts/showcase/art/art.json: do not edit by hand.",
    pictures,
    animation: { file: "canvast-60s.gif", alt: gif ? gif[1] : "" },
    studies: art.map((a) => ({ ...a, file: `../../scripts/showcase/art/${a.file}` })),
  };
}
const text = `${JSON.stringify(captions(), null, 1)}\n`;
if (process.argv.includes("--check")) {
  if (readFileSync("docs/screenshots/captions.json", "utf8") !== text) {
    console.error("docs/screenshots/captions.json is out of date: run node scripts/write-captions.mjs");
    process.exit(1);
  }
} else writeFileSync("docs/screenshots/captions.json", text);
