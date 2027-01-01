// The check's report (see check.sh): for each file, whether the original painting app warned when it opened it (open-check.sh), and
// for each of the original's own files saved by canvast, what the original reads in it against what it read in the file it made
// (describe_files.py): the document's colour model, depth and profile, and every layer and mask by name, its kind, properties, colour
// profile and pixels, and the merged picture as the original draws it. Writes report.md and report.json into the folder; exits 1 when a
// file warned or lost something that is not a known limit of canvast.
// Run from the repo root: node scripts/krita-check/compare.mjs <folder with k-*.kra, the saved files and their .json/.png/.open.txt>
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

const dir = resolve(process.argv[2]);
const read = (f) => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), "utf8")) : null);
const warned = (f) => {
  const t = existsSync(join(dir, `${f}.open.txt`)) ? readFileSync(join(dir, `${f}.open.txt`), "utf8") : "";
  // (its main window is one; any other is a message: "There were problems opening…", "File not found…")
  const windows = t.trim().split("\n").filter(Boolean);
  return { checked: windows.length > 0, warned: windows.length > 1, windows };
};
const flat = (nodes, path = "") => nodes.flatMap((n) => [[`${path}${n.name}`, n], ...flat(n.children ?? [], `${path}${n.name}/`)]);
const PROPS = ["type", "visible", "locked", "alphaLocked", "inheritAlpha", "opacity", "blend", "label", "passThrough", "style"];

const browser = await chromium.launch();
const page = await browser.newPage();
/** How many pixels of two pictures differ by more than 3 (of 255) in a channel, and how many there are (null: one is missing). */
const picDiff = async (a, b, skip) => {
  if (!existsSync(join(dir, a)) || !existsSync(join(dir, b))) return null;
  const [x, y] = [a, b].map((f) => `data:image/png;base64,${readFileSync(join(dir, f)).toString("base64")}`);
  return page.evaluate(async ([x, y, skip]) => {
    const px = async (u) => {
      const i = await createImageBitmap(await (await fetch(u)).blob()), c = new OffscreenCanvas(i.width, i.height), g = c.getContext("2d");
      g.drawImage(i, 0, 0);
      return { w: i.width, h: i.height, d: g.getImageData(0, 0, i.width, i.height).data };
    };
    const [p, q] = [await px(x), await px(y)];
    if (p.w !== q.w || p.h !== q.h) return { size: [p.w, p.h, q.w, q.h] };
    let n = 0, big = 0, at = null;
    const box = [1e9, 1e9, -1, -1];
    for (let i = 0; i < p.d.length; i += 4) {
      const X = (i / 4) % p.w, Y = Math.floor(i / 4 / p.w);
      if (skip.some(([x0, y0, w, h]) => X >= x0 && X < x0 + w && Y >= y0 && Y < y0 + h)) continue;
      if ([0, 1, 2, 3].some((k) => Math.abs(p.d[i + k] - q.d[i + k]) > 3)) n++;
      if ([0, 1, 2, 3].some((k) => Math.abs(p.d[i + k] - q.d[i + k]) > 64)) {
        big++;
        box[0] = Math.min(box[0], X), box[1] = Math.min(box[1], Y), box[2] = Math.max(box[2], X), box[3] = Math.max(box[3], Y);
        if (!at) at = [X, Y, [...p.d.slice(i, i + 4)], [...q.d.slice(i, i + 4)]];
      }
    }
    // (where each draws anything but the colour of its top left corner: the two boxes show a shift)
    const ink = (d) => {
      const b = [1e9, 1e9, -1, -1];
      for (let i = 0; i < d.length; i += 4) if ([0, 1, 2, 3].some((k) => Math.abs(d[i + k] - d[k]) > 64)) {
        const X = (i / 4) % p.w, Y = Math.floor(i / 4 / p.w);
        b[0] = Math.min(b[0], X), b[1] = Math.min(b[1], Y), b[2] = Math.max(b[2], X), b[3] = Math.max(b[3], Y);
      }
      return b[2] < 0 ? null : b;
    };
    return { differ: n, big, of: p.w * p.h, box: big ? box : null, at, inks: big ? [ink(p.d), ink(q.d)] : null };
  }, [x, y, skip]);
};

const rows = [], problems = [];
const files = readdirSync(dir).filter((f) => f.endsWith(".kra")).sort();
for (const f of files) {
  const w = warned(f), d = read(`${f}.json`);
  const row = { file: f, openChecked: w.checked, warned: w.warned, windows: w.windows, opened: !!d && !d.error };
  // (the control, canvast's file without its colour profiles, must make the original warn: else the check sees nothing)
  if (f.startsWith("control-")) {
    if (w.checked && !w.warned) problems.push(`${f}: the control did not make the original warn, so this check cannot see a warning`);
    rows.push(row);
    continue;
  }
  if (w.warned) problems.push(`${f}: the original showed a message when opening it (${w.windows.join(", ")})`);
  if (!row.opened) problems.push(`${f}: the original could not open it`);
  // (one of the original's files saved by canvast: against the original's own)
  const m = /^(k-.+)\.(saved|edited)\.kra$/.exec(f);
  if (m && d && !d.error) {
    const o = read(`${m[1]}.kra.json`);
    if (o) {
      const changes = [], kept = [];
      for (const k of ["model", "depth", "profile"]) if (o[k] !== d[k]) changes.push(`document ${k}: ${o[k]} → ${d[k]}`);
      const before = new Map(flat(o.nodes)), after = new Map(flat(d.nodes));
      const renamed = m[2] === "edited" ? { Ink: "Ink renamed" } : {};
      const gone = m[2] === "edited" ? ["Hidden sketch"] : [];
      for (const [name, n] of before) {
        const base = name.split("/").pop(), to = renamed[base] ? name.replace(base, renamed[base]) : name, a = after.get(to);
        if (gone.includes(base)) continue;
        if (!a) {
          changes.push(`${name} (${n.type}): missing`);
          continue;
        }
        for (const k of PROPS) if (JSON.stringify(n[k]) !== JSON.stringify(a[k])) changes.push(`${name}: ${k} ${JSON.stringify(n[k])} → ${JSON.stringify(a[k])}`);
        if (n.profile !== a.profile) changes.push(`${name}: profile ${n.profile} → ${a.profile}`);
        if (n.model !== a.model || n.depth !== a.depth) changes.push(`${name}: ${n.model} ${n.depth} → ${a.model} ${a.depth}`);
        if (n.pixels && a.pixels && n.pixels !== a.pixels) kept.push(`${name}: pixels differ`);
        else if (!n.pixels && n.drawn && a.drawn && n.drawn !== a.drawn) kept.push(`${name} (${n.type}): what it draws differs`);
        if (JSON.stringify(n.bounds) !== JSON.stringify(a.bounds)) kept.push(`${name}: bounds ${n.bounds} → ${a.bounds}`);
      }
      for (const [name, a] of after) if (![...before.keys()].some((b) => b === name || name.endsWith("Ink renamed") || name.endsWith("Added in canvast"))) changes.push(`${name} (${a.type}): new`);
      // (vector layers: the shapes the original reads, each one's kind, box (2 pt either way) and look)
      for (const [name, n] of before) {
        const a = after.get(name);
        if (!n.shapes || !a) continue;
        if (!a.shapes) {
          changes.push(`${name}: its ${n.shapes.length} shapes are gone (${a.type})`);
          continue;
        }
        if (n.shapes.length !== a.shapes.length) changes.push(`${name}: ${n.shapes.length} shapes → ${a.shapes.length}`);
        n.shapes.forEach((x, i) => {
          const y = a.shapes[i];
          if (!y) return;
          const what = `${name}: shape ${i + 1}`;
          if (x.type !== y.type) changes.push(`${what}: kind ${x.type} → ${y.type}`);
          if (x.box.some((v, k) => Math.abs(v - y.box[k]) > 2)) changes.push(`${what}: box ${x.box} → ${y.box}`);
          for (const k of new Set([...Object.keys(x.look ?? {}), ...Object.keys(y.look ?? {})])) {
            const [u, v] = [x.look?.[k], y.look?.[k]];
            const same = u === v || (u != null && v != null && !Number.isNaN(+u) && Math.abs(+u - +v) < 0.05) || (k !== "gradient" && String(u).toLowerCase() === String(v).toLowerCase());
            if (!same) changes.push(`${what}: ${k} ${u ?? "none"} → ${v ?? "none"}`);
          }
        });
      }
      row.changes = changes;
      row.pixels = kept;
      // (the merged picture of the file saved over: the same but for the little square painted; the edited one changes on purpose)
      row.picture = m[2] === "saved" ? await picDiff(`${m[1]}.kra.png`, `${f}.png`, [[2, 2, 6, 6]]) : null;
    }
  }
  // (vector layers: each one's shapes as the original reads them, kind and box; text marked)
  if (d && !d.error) {
    const shapes = flat(d.nodes).filter(([, n]) => n.shapes).map(([name, n]) => `${name}: ${n.shapes.map((x) => `${x.type}${x.text ? " (text)" : ""} ${x.box.join(",")} ${JSON.stringify(x.look ?? {})}`).join(" | ") || "no shapes"}`);
    if (shapes.length) row.shapes = shapes;
  }
  // (canvast's own files: the original's picture of it against canvast's own)
  if (f.startsWith("c-") && d && !d.error) row.picture = await picDiff(`${f}.canvast.png`, `${f}.png`, []);
  // (canvast's own files: what the original reads in them, each node's kind and name, a style where it sees one)
  if (f.startsWith("c-") && d && !d.error) row.reads = flat(d.nodes).map(([name, n]) => `${name} (${n.type}${n.style ? ", styled" : ""}${n.visible ? "" : ", hidden"})`);
  rows.push(row);
}
await browser.close();
const md = ["# The original painting app opening canvast's .kra files", "", "| File | Opened | Warned | What the original reads differently | Merged picture |", "| --- | --- | --- | --- | --- |"];
for (const r of rows) md.push(`| ${r.file} | ${r.opened ? "yes" : "NO"} | ${!r.openChecked ? "not checked" : r.warned ? "**YES**" : "no"} | ${(r.changes ?? []).concat(r.pixels ?? []).join("<br>") || (r.changes ? "nothing" : "")} | ${r.picture ? (r.picture.size ? `size ${r.picture.size}` : `${r.picture.differ} of ${r.picture.of} px differ (${r.picture.big} by more than a quarter${r.picture.box ? `, in ${r.picture.box}, first at ${JSON.stringify(r.picture.at)}; drawn in ${JSON.stringify(r.picture.inks)}` : ""})`) : ""} |`);
for (const r of rows) if (r.reads) md.push("", `${r.file}, as the original reads it: ${r.reads.join("; ")}`);
for (const r of rows) if (r.shapes) md.push("", `${r.file}, its vector layers' shapes: ${r.shapes.join(" ;; ")}`);
md.push("", ...problems.map((p) => `- ${p}`));
writeFileSync(join(dir, "report.md"), md.join("\n") + "\n");
writeFileSync(join(dir, "report.json"), JSON.stringify(rows, null, 1));
console.log(md.join("\n"));
process.exit(problems.length ? 1 : 0);
