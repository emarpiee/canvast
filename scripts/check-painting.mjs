// The painting tool must stay one piece that can be switched off, taken out or replaced (src/painting/README.md): no file in it may import
// from outside its folder. The app reaches it through src/ui/painting-host.ts alone.
import { readdir, readFile } from "node:fs/promises";
import { resolve, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dir = resolve(root, "src/painting");
const files = async (d) => (await Promise.all((await readdir(d, { withFileTypes: true })).map((e) => (e.isDirectory() ? files(resolve(d, e.name)) : e.name.endsWith(".ts") ? [resolve(d, e.name)] : [])))).flat();
let bad = 0;
for (const f of await files(dir)) {
  const src = await readFile(f, "utf8");
  for (const m of src.matchAll(/(?<=^|[\s;}])(?:from|import)\s*\(?\s*["']([^"']+)["']/gm)) {
    const spec = m[1];
    // (its own workers, which the build bundles from its own folder: scripts/build.mjs)
    if (spec === "virtual:dab-worker") continue;
    if (!(spec.startsWith(".") && !relative(dir, resolve(dirname(f), spec)).startsWith(".."))) {
      bad++;
      console.error(`FAIL painting: ${relative(dir, f).split(sep).join("/")} imports "${spec}"; it may import only its own folder.`);
    }
  }
}
// (and only the host reaches into it)
const app = (await files(resolve(root, "src"))).filter((f) => !f.startsWith(dir + sep));
for (const f of app) {
  const src = await readFile(f, "utf8");
  for (const m of src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']*painting[^"']*)["']/g)) {
    const target = resolve(dirname(f), m[1]);
    if (target.startsWith(dir) && relative(root, f).split(sep).join("/") !== "src/ui/painting-host.ts") {
      bad++;
      console.error(`FAIL painting: ${relative(root, f)} imports the painting tool; only src/ui/painting-host.ts does.`);
    }
  }
}
if (bad) process.exit(1);
console.log("PASS painting: imports stay inside src/painting, and only its host imports it");
