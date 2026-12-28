// The brush comparison: each default preset painted in canvast exactly as scripts/brush-compare/run-krita.sh paints it in the original
// (the same starting picture, white at the left and colour stripes at the right; one line from light to full pressure, black, the
// preset at its own size), then each pair measured and laid side by side. On a GitHub runner, after run-krita.sh and a build:
//   node scripts/brush-compare/compare.mjs
// Writes compare-out/sheet-NN.png (the original above, canvast below, each pair named and measured) and compare-out/report.md (every
// preset by how far apart they are: the line's width and darkness along it, and how much of the stripes it moved).
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { openApp } from "../lib/bench-app.mjs";

const W = 1000, H = 300;
const STRIPES = [[500, "#d03030"], [600, "#f0d040"], [700, "#3050c0"], [800, "#30a050"], [900, "#202020"]];
const out = "compare-out", kdir = join(out, "krita"), cdir = join(out, "canvast");
mkdirSync(cdir, { recursive: true });
const only = process.env.COMPARE_ONLY ? new RegExp(process.env.COMPARE_ONLY, "i") : null;
const names = readFileSync(join(out, "tmp", "list.txt"), "utf8").split("\n").filter((n) => n && (!only || only.test(n)));

const { page, close } = await openApp(undefined, { viewport: { width: 1600, height: 1000 } });
const run = async (id, o = {}) => {
  const r = await page.evaluate(([i, x]) => window.__canvastDebug.runCommand(i, x, "test"), [id, o]);
  if (!r?.ok) throw new Error(`${id}: ${r?.error ?? ""}`);
  return r;
};
const state = () => page.evaluate(() => window.__canvastDebug.painting());
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// the line as many points, as a pen sends them: every 2 px, its pressure from 0.1 to 1
const points = [];
for (let x = 40; x <= 960; x += 2) points.push([x, 150, 0.1 + (0.9 * (x - 40)) / 920]);

const report = [];
try {
  await run("go.painting");
  // (a build that opens on the start page, no painting open: a small one made, as the brushes are read once one is)
  await wait(2000);
  if (!(await page.evaluate(() => window.__canvastDebug.painting()?.open))) await run("painting.new", { width: 64, height: 64 });
  await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
  await page.waitForFunction(() => (window.__canvastDebug.painting()?.brushes ?? []).some((b) => b.id.startsWith("file:b)_")), null, { timeout: 60000 });
  // (the original's other bundles, kept by run-krita.sh: brought in as a person does, by the Brushes panel's Import)
  const extra = join(out, "tmp", "extra"), bundles = existsSync(extra) ? readdirSync(extra).filter((f) => f.endsWith(".bundle")).map((f) => join(extra, f)) : [];
  if (bundles.length) {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("painting-brushes").getByRole("button", { name: /Import brushes/ }).click()]);
    await chooser.setFiles(bundles);
    const want = names.map((n) => `file:${n}`);
    await page.waitForFunction((w) => w.every((id) => (window.__canvastDebug.painting()?.brushes ?? []).some((b) => b.id === id)), want, { timeout: 180000 }).catch(() => console.log("canvast: not every preset of the bundles came in"));
  }
  for (const name of names) {
    const id = `file:${name}`;
    try {
      await run("painting.new", { width: W, height: H });
      await run("painting.colour", { hex: "#ffffff" });
      await run("painting.fill", {});
      for (let i = 0; i < STRIPES.length; i++) {
        const [x, c] = STRIPES[i], x1 = STRIPES[i + 1]?.[0] ?? W;
        await run("painting.select", { shape: { kind: "rect", x, y: 0, w: x1 - x, h: H } });
        await run("painting.fill", { colour: c });
      }
      await run("painting.selectNone");
      await run("painting.brush", { id });
      for (let i = 0; i < 100 && !(await state()).brushes.find((b) => b.id === id)?.read; i++) await wait(100);
      await run("painting.colour", { hex: "#000000" });
      await run("painting.opacity", { value: 1 });
      await run("painting.smoothing", { type: "none" });
      await run("painting.stroke", { points });
      await wait(300);
      // (Export keeps the picture in the Library: read back from there by its hash)
      const r = await run("painting.docExport", { type: "png", name: `cmp-${names.indexOf(name)}` });
      const bytes = await page.evaluate((h) => window.__canvastDebug.originalBytes(h), r.made[0]);
      writeFileSync(join(cdir, name.replace(/\.kpp$/, ".png")), Buffer.from(bytes));
    } catch (e) {
      console.log("canvast", name, String(e).slice(0, 200));
    }
  }

  // each pair: read both pictures in the page, measure them, draw them on sheets
  const pairs = names.map((n) => n.replace(/\.kpp$/, ".png")).filter((n) => existsSync(join(kdir, n)) && existsSync(join(cdir, n)));
  const url = (p) => `data:image/png;base64,${readFileSync(p).toString("base64")}`;
  const PER = 6, S = 0.5;
  for (let s = 0; s * PER < pairs.length; s++) {
    const part = pairs.slice(s * PER, (s + 1) * PER).map((n) => ({ n, k: url(join(kdir, n)), c: url(join(cdir, n)) }));
    const res = await page.evaluate(async ({ part, W, H, S, STRIPES }) => {
      const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
      const read = (img) => { const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0); return g.getImageData(0, 0, W, H).data; };
      const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
      const baseAt = (x) => { let c = [255, 255, 255]; for (const [x0, col] of STRIPES) if (x >= x0) c = hex(col); return c; };
      // (per column of the white half: how many rows changed, and how much ink; over the stripes: how far the pixels moved from them)
      const measure = (d) => {
        const cols = [];
        for (let x = 40; x < 500; x += 20) {
          let rows = 0, ink = 0;
          for (let y = 0; y < H; y++) { const o = (y * W + x) * 4, v = 255 - (d[o] + d[o + 1] + d[o + 2]) / 3; if (v > 12) rows++; ink += v / 255; }
          cols.push([rows, ink]);
        }
        let moved = 0;
        for (let y = 0; y < H; y++) for (let x = 500; x < W; x++) { const o = (y * W + x) * 4, b = baseAt(x); moved += (Math.abs(d[o] - b[0]) + Math.abs(d[o + 1] - b[1]) + Math.abs(d[o + 2] - b[2])) / 765; }
        return { cols, moved };
      };
      const sheet = document.createElement("canvas"), rowH = (2 * H + 40) * S;
      sheet.width = W * S; sheet.height = rowH * part.length;
      const g = sheet.getContext("2d");
      g.fillStyle = "#333"; g.fillRect(0, 0, sheet.width, sheet.height);
      const results = [];
      for (let i = 0; i < part.length; i++) {
        const [ki, ci] = await Promise.all([load(part[i].k), load(part[i].c)]);
        const mk = measure(read(ki)), mc = measure(read(ci));
        const width = mk.cols.reduce((a, c, j) => a + Math.abs(c[0] - mc.cols[j][0]), 0) / mk.cols.length;
        const ink = mk.cols.reduce((a, c, j) => a + Math.abs(c[1] - mc.cols[j][1]), 0) / mk.cols.length;
        const kw = mk.cols.reduce((a, c) => a + c[0], 0) / mk.cols.length, cw = mc.cols.reduce((a, c) => a + c[0], 0) / mc.cols.length;
        // (a few pixels along the line and beside it, both sides: what each paints there, to tell a mode from another)
        const dk = read(ki), dc = read(ci), at = (d, x, y) => { const o = (y * W + x) * 4; return `${d[o]},${d[o + 1]},${d[o + 2]}`; };
        const samples = [[150, 150], [300, 150], [450, 150], [300, 90], [550, 150], [650, 150], [750, 150], [850, 150], [950, 150], [750, 90]].map(([x, y]) => `${x},${y}: ${at(dk, x, y)} / ${at(dc, x, y)}`);
        // (per measured column, the inked rows near the line, original / canvast: where a thin line lands and where it has gaps)
        const rowsAt = (d, x) => { const o = []; for (let y = 140; y <= 160; y++) { const q = (y * W + x) * 4; const v = Math.round(255 - (d[q] + d[q + 1] + d[q + 2]) / 3); if (v > 12) o.push(`${y}:${v}`); } return o.join("+") || "-"; };
        for (let x = 40; x < 500; x += 20) samples.push(`col ${x}: ${rowsAt(dk, x)} / ${rowsAt(dc, x)}`);
        const r = { n: part[i].n, kw, cw, width, ink, km: mk.moved / 1000, cm: mc.moved / 1000, samples };
        results.push(r);
        const y = i * rowH;
        g.fillStyle = "#fff"; g.font = "12px sans-serif";
        g.fillText(`${part[i].n.replace(".png", "")}   width ${kw.toFixed(1)} / ${cw.toFixed(1)} px   smear ${r.km.toFixed(1)} / ${r.cm.toFixed(1)}`, 4, y + 13);
        g.drawImage(ki, 0, y + 18, W * S, H * S);
        g.drawImage(ci, 0, y + 20 + H * S, W * S, H * S);
      }
      return { results, png: sheet.toDataURL("image/png") };
    }, { part, W, H, S, STRIPES });
    writeFileSync(join(out, `sheet-${String(s + 1).padStart(2, "0")}.png`), Buffer.from(res.png.split(",")[1], "base64"));
    report.push(...res.results.map((r) => ({ ...r, sheet: s + 1 })));
  }
} finally {
  await close();
}
report.sort((a, b) => b.width + b.ink * 0.2 + Math.abs(b.km - b.cm) - (a.width + a.ink * 0.2 + Math.abs(a.km - a.cm)));
const lines = ["| Preset | Sheet | Width: original / canvast (px) | Width off (px) | Ink off | Smear: original / canvast |", "| --- | --- | --- | --- | --- | --- |"];
for (const r of report) lines.push(`| ${r.n.replace(".png", "")} | ${r.sheet} | ${r.kw.toFixed(1)} / ${r.cw.toFixed(1)} | ${r.width.toFixed(1)} | ${r.ink.toFixed(1)} | ${r.km.toFixed(1)} / ${r.cm.toFixed(1)} |`);
if (process.env.COMPARE_SAMPLES) for (const r of report) lines.push("", `${r.n.replace(".png", "")} (x,y: original / canvast)`, ...r.samples.map((t) => `- ${t}`));
const missing = names.filter((n) => !report.some((r) => r.n === n.replace(/\.kpp$/, ".png")));
if (missing.length) lines.push("", `Not compared (a side is missing): ${missing.join(", ")}`);
writeFileSync(join(out, "report.md"), lines.join("\n") + "\n");
console.log(lines.join("\n"));
