// canvast's side of the check (see check.sh): each .kra the original made (in <in>) opened in canvast, changed a little and saved over
// (<name>.saved.kra), then changed more (a layer added and painted, one renamed, one deleted, one moved) and saved as a new file
// (<name>.edited.kra); and canvast's own paintings: one with every kind of layer and mask and every property canvast writes, saved as
// .kra (c-every-kind.kra), opened again, changed and saved over (c-every-kind.saved.kra); one saved as .ora first and then as .kra
// (c-from-ora.kra). Every file written into <out>.
// Run from the repo root after a build: node scripts/krita-check/canvast-save.mjs <in> <out>
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { openApp } from "../lib/bench-app.mjs";

const [inDir, outDir] = process.argv.slice(2).map((d) => resolve(d));
mkdirSync(outDir, { recursive: true });
const { page, close } = await openApp();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
page.on("pageerror", (e) => console.log("page error:", String(e).slice(0, 300)));
const run = async (id, options = {}) => {
  const r = await page.evaluate(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, options]);
  if (!r?.ok) throw new Error(`the command ${id} ${JSON.stringify(options).slice(0, 200)}: ${r?.error ?? ""}`);
};
const state = () => page.evaluate(() => window.__canvastDebug.painting());
const hashOf = async (name) => (await page.evaluate(() => window.__canvastDebug.assetListing())).entries.find((e) => e.name === name)?.hash;
const until = async (fn, what, ms = 60000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(200)) if (await fn()) return;
  throw new Error(`waited for ${what}`);
};
const bring = async (name, bytes, mime = "application/x-krita") => {
  await run("go.library");
  await page.getByTestId("assets-import-input").setInputFiles({ name, mimeType: mime, buffer: bytes });
  await until(() => hashOf(name), `${name} in the library`);
  await run("go.painting");
  return hashOf(name);
};
const openIt = async (hash, name) => {
  await run("painting.open", { hash });
  await until(async () => (await state())?.name === name && (await state()).layers.length > 0, `${name} open`, 120000);
  await wait(1500);
};
const saved = async () => until(async () => (await state()).unsaved === false, "the painting saved");
const keep = async (name, as) => {
  await until(() => hashOf(name), `${name} saved`);
  await wait(500);
  const bytes = await page.evaluate((h) => window.__canvastDebug.originalBytes(h), await hashOf(name));
  writeFileSync(join(outDir, as), Buffer.from(bytes));
  console.log("wrote", as, bytes.length, "bytes");
};
const layer = async (name) => (await state()).layers.find((l) => l.name === name);
const paintOn = async (id, x, y, w, h, colour) => {
  await run("painting.layerPick", { layer: id });
  await run("painting.select", { shape: { kind: "rect", x, y, w, h } });
  await run("painting.fill", { colour });
  await run("painting.selectNone");
};

// (the original's files: saved over after a small change, then saved as after bigger ones)
for (const f of readdirSync(inDir).filter((f) => /^k-.*\.kra$/.test(f)).sort()) {
  const stem = basename(f, ".kra");
  try {
    const hash = await bring(f, readFileSync(join(inDir, f)));
    await openIt(hash, f);
    const s = await state();
    console.log(f, "opens as:", JSON.stringify(s.layers.map((l) => [l.name, l.kind, l.masks?.map((m) => m.mask), ...(l.kind === "vector" ? [`${l.items} items`] : [])])));
    const paint = s.layers.find((l) => l.kind === "paint" && !l.locked && l.visible);
    await paintOn(paint.id, 2, 2, 6, 6, "#ff00ff");
    await run("painting.save");
    await saved();
    await keep(f, `${stem}.saved.kra`);
    // (the vector, gradient and text files: saved over only)
    if (/vectors|gradient|text/.test(f)) {
      await run("painting.docClose", { discard: true });
      continue;
    }
    // (a new layer painted, one renamed, one deleted, one moved)
    await run("painting.layerNew", { name: "Added in canvast" });
    const added = await layer("Added in canvast");
    await paintOn(added.id, 100, 10, 30, 30, "#ffaa00");
    const ink = await layer("Ink");
    if (ink) await run("painting.layerSet", { layer: ink.id, name: "Ink renamed" });
    const hidden = await layer("Hidden sketch");
    if (hidden) await run("painting.layerDelete", { layer: hidden.id });
    const clipped = await layer("Clipped shade");
    if (clipped) await run("painting.layerDown", { layer: clipped.id });
    await run("painting.saveAs", { name: `${stem}.edited.kra` });
    await keep(`${stem}.edited.kra`, `${stem}.edited.kra`);
    await run("painting.docClose", { discard: true });
  } catch (e) {
    console.log("FAILED", f, String(e).slice(0, 500));
    await run("painting.docClose", { discard: true }).catch(() => undefined);
  }
}

// (canvast's own painting: every kind of layer and mask it writes, and every property)
const png = readdirSync(inDir).find((f) => f === "file-layer-picture.png");
let picture = null;
if (png) picture = await bring("file layer picture.png", readFileSync(join(inDir, png)), "image/png");
await run("painting.new", { width: 256, height: 256 });
await until(async () => (await state())?.layers?.length > 0, "a new painting");
let s = await state();
const first = s.layers[0];
await run("painting.layerSet", { layer: first.id, name: "Paper" });
await paintOn(first.id, 0, 0, 256, 256, "#faf0e6");
const make = async (name, props = {}, box = [20, 20, 80, 60], colour = "#c81e28") => {
  await run("painting.layerNew", { name });
  const l = await layer(name);
  if (box) await paintOn(l.id, ...box, colour);
  if (Object.keys(props).length) await run("painting.layerSet", { layer: l.id, ...props });
  return l;
};
const ink = await make("Ink", { blend: "multiply", opacity: 0.8, label: 3 });
await make("Clipped shade", { inherit: true }, [0, 40, 256, 30], "#00a000");
await make("Hidden sketch", { visible: false }, [150, 150, 60, 60], "#000000");
await make("Locked", { locked: true }, [160, 20, 40, 40], "#0064c8");
await make("Alpha locked", { alphaLock: true }, [20, 160, 50, 50], "#640064");
await make("Channels off", { channels: [true, false, true, true] }, [60, 60, 40, 40], "#808080");
const grouped = await make("In group", {}, [80, 120, 70, 70], "#c8c800");
await run("painting.layerGroup", { layer: grouped.id });
const inPass = await make("In pass-through", {}, [120, 200, 60, 40], "#3c3c3c");
await run("painting.layerGroup", { layer: inPass.id });
s = await state();
const passGroup = s.layers.find((l) => l.kind === "group" && s.layers.some((c) => c.parent === l.id && c.name === "In pass-through"));
await run("painting.layerSet", { layer: passGroup.id, passThrough: true, name: "Pass-through group" });
// (masks: transparency, selection, filter, colorize, transform, colour overlay)
const masked = async (target, mask, extra = {}) => {
  await run("painting.layerPick", { layer: target });
  await run("painting.select", { shape: { kind: "rect", x: 20, y: 20, w: 60, h: 50 } });
  await run("painting.maskNew", { mask, ...extra });
  await run("painting.selectNone");
};
await masked(ink.id, "transparency");
await masked(first.id, "selection");
await masked(grouped.id, "filter", { filter: { id: "blur", values: { halfWidth: 3, halfHeight: 3 } } });
await masked((await layer("Locked")).id, "colorize");
await masked(inPass.id, "transform", { transform: { dx: 10, dy: 5, sx: 1.1, sy: 0.9, angle: 15 } });
await masked((await layer("Alpha locked")).id, "overlay", { fill: "#00ff00" });
// (layers of other kinds: fill, filter, clone, file, vector)
await run("painting.layerPick", { layer: ink.id });
await run("painting.layerKind", { kind: "fill", fill: "#3080c0" });
await run("painting.layerKind", { kind: "filter", filter: { id: "desaturate", values: {} } });
await run("painting.layerKind", { kind: "clone", source: ink.id });
if (picture) await run("painting.layerKind", { kind: "file", file: picture });
await run("painting.select", { shape: { kind: "rect", x: 30, y: 200, w: 60, h: 30 } });
await run("painting.selectToShape");
await run("painting.selectNone");
await run("painting.saveAs", { name: "c-every-kind.kra" });
await keep("c-every-kind.kra", "c-every-kind.kra");
console.log("canvast's own layers:", JSON.stringify((await state()).layers.map((l) => [l.name, l.kind, l.masks?.map((m) => m.mask)])));
await run("painting.docClose", { discard: true });
// (opened again, changed and saved over)
await openIt(await hashOf("c-every-kind.kra"), "c-every-kind.kra");
await paintOn((await layer("Paper")).id, 200, 100, 20, 20, "#123456");
await run("painting.layerDelete", { layer: (await layer("Hidden sketch")).id });
await run("painting.save");
await saved();
await keep("c-every-kind.kra", "c-every-kind.saved.kra");
await run("painting.docClose", { discard: true });
// (canvast's own vector layers: every kind of item it draws, one painting of shapes and one of text, as the app keeps its items)
const K = 0.5522847498, c6 = (x, y) => [x, y, x, y, x, y];
const ell = (x, y, w, h) => { const rx = w / 2, ry = h / 2, cx = x + rx, cy = y + ry, kx = rx * K, ky = ry * K; return [cx, y, cx - kx, y, cx + kx, y, x + w, cy, x + w, cy - ky, x + w, cy + ky, cx, y + h, cx + kx, y + h, cx - kx, y + h, x, cy, x, cy + ky, x, cy - ky]; };
let z = 0;
const item = (extra) => ({ id: randomUUID().replace(/-/g, ""), ax: "0p0", ay: "0p0", unit: 0, z: ++z, opacity: 1, attachmentTargetId: null, ...extra });
const rectN = (x, y, w, h) => [...c6(x, y), ...c6(x + w, y), ...c6(x + w, y + h), ...c6(x, y + h)];
const vectorPaintings = {
  "c-vectors.kra": () => [
    item({ kind: "path", name: "Rectangle", shape: "rect", sub: [{ n: rectN(10, 10, 60, 30), closed: true }], fill: "#ff8800", stroke: "#000000", width: 2 }),
    item({ kind: "path", name: "Ellipse", shape: "ellipse", sub: [{ n: ell(160, 10, 60, 30), closed: true }], fill: "#00aa44", stroke: null, width: 1 }),
    item({ kind: "path", name: "Line", shape: "line", sub: [{ n: [...c6(10, 240), ...c6(120, 240)], closed: false }], fill: null, stroke: "#0000cc", width: 4 }),
    item({ kind: "path", name: "Curve", sub: [{ n: [80, 100, 80, 100, 100, 50, 160, 100, 140, 50, 160, 100], closed: false }], fill: null, stroke: "#cc0000", width: 3 }),
    item({ kind: "path", name: "Polygon", shape: "polygon", sub: [{ n: [...c6(20, 200), ...c6(60, 140), ...c6(100, 200)], closed: true }], fill: "#ffcc00", stroke: "#333333", width: 1 }),
    item({ kind: "path", name: "Dashed", sub: [{ n: [...c6(140, 240), ...c6(250, 240)], closed: false }], fill: null, stroke: "#000000", width: 3, dash: [2, 1] }),
    item({ kind: "path", name: "Gradient", shape: "rect", sub: [{ n: rectN(120, 150, 120, 40), closed: true }], fill: { type: "linear", x0: 0, y0: 0.5, x1: 1, y1: 0.5, stops: [{ o: 0, c: "#ff0000" }, { o: 1, c: "#0000ff" }] }, stroke: null, width: 1 }),
    // (a pen line as the pen draws one: a point every 2 px along a wave)
    item({ kind: "stroke", name: "Pen line", points: Array.from({ length: 41 }, (_, i) => [20 + i * 2, 75 + 12 * Math.sin(i / 6)]).flat(), width: 5, color: "#884400" }),
  ],
  "c-text.kra": () => [item({ kind: "text", name: "Text", ax: "20p0", ay: "110p0", md: "Hello text", w: 160, size: 24, color: "#000000" })],
};
for (const [file, items] of Object.entries(vectorPaintings)) {
  await run("painting.new", { width: 256, height: 256 });
  await until(async () => (await state())?.layers?.length > 0, "a new painting");
  await paintOn((await state()).layers[0].id, 0, 0, 256, 256, "#ffffff");
  await run("painting.vectorLayerNew", { name: "Canvast shapes" });
  const vl = (await state()).layers.find((l) => l.kind === "vector");
  await run("painting.vectorItems", { layer: vl.id, items: items() });
  console.log(file, "vector layer:", JSON.stringify((await state()).layers.filter((l) => l.kind === "vector").map((l) => [l.name, l.items])));
  await run("painting.saveAs", { name: file });
  await keep(file, file);
  await run("painting.docClose", { discard: true });
}
// (the original's vector files opened again after canvast saved them: what canvast reads of them)
for (const f of readdirSync(inDir).filter((f) => /^k-.*(vectors|gradient|text).*\.kra$/.test(f)).sort()) {
  const h = await hashOf(f);
  if (!h) continue;
  await openIt(h, f);
  console.log(f, "(saved over) opens again as:", JSON.stringify((await state()).layers.map((l) => [l.name, l.kind, ...(l.kind === "vector" ? [`${l.items} items`] : [])])));
  await run("painting.docClose", { discard: true });
}
// (one saved as .ora first, then as .kra)
await run("painting.new", { width: 128, height: 128 });
await until(async () => (await state())?.layers?.length > 0, "a new painting");
await paintOn((await state()).layers[0].id, 10, 10, 50, 50, "#ff0000");
await make("Second", {}, [40, 40, 50, 50], "#0000ff");
await run("painting.saveAs", { name: "c-from-ora.ora" });
await until(() => hashOf("c-from-ora.ora"), "the .ora saved");
await run("painting.saveAs", { name: "c-from-ora.kra" });
await keep("c-from-ora.kra", "c-from-ora.kra");
await close();
