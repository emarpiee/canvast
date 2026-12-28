// The big test painting (scripts/bench-kra/make.mjs) opened in canvast and timed as a person meets it: how long it takes to open and the
// longest stop meanwhile, then the pointer moved over it (does the cursor follow), ten idle seconds (how much the app works at rest), a
// stroke, and the memory. Then each part of the painting (a group per kind of layer) hidden in turn: what the painting costs with that kind
// out shows which kind makes it slow. PROF=1: a CPU profile of each step (read with `npm run bench:profile -- <file>`).
// OPEN_LIMIT: how long the open may take (ms); the memory is read every 5 s meanwhile, and a profile of the open is kept even when it
// does not end. ONE_PART=1: a file of one part (make.mjs's fifth argument): no part hidden in turn.
// Run from the repo root: node scripts/bench-kra/run.mjs <file.kra> [canvast-x.AppImage]
import { writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { basename, resolve } from "node:path";
import { openApp } from "../lib/bench-app.mjs";

const file = resolve(process.argv[2] ?? "big-test.kra");
const { page, close } = await openApp(process.argv[3]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = async (id, options = {}) => {
  const r = await page.evaluate(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, options]);
  if (!r?.ok) throw new Error(`the command ${id}: ${r?.error ?? ""}`);
};
const state = () => page.evaluate(() => window.__canvastDebug.painting());
const memory = () => {
  try {
    const kb = execSync("for p in $(pgrep -f 'chrome|headless_shell|electron|canvast'); do awk '/^Pss:/ {print $2}' /proc/$p/smaps_rollup 2>/dev/null; done | awk '{s+=$1} END {print s}'", { encoding: "utf8", shell: "/bin/bash" });
    return Math.round(Number(kb) / 1024);
  } catch {
    return NaN;
  }
};
/** The same memory by kind of process (MB): the page's renderer, the graphics process (where canvases may keep their pixels) and the rest. */
const memorySplit = () => {
  try {
    const out = execSync("for p in $(pgrep -f 'chrome|headless_shell|electron|canvast'); do t=$(tr '\\0' ' ' < /proc/$p/cmdline | grep -o -- '--type=[a-z-]*' | head -1); k=$(awk '/^Pss:/ {print $2}' /proc/$p/smaps_rollup 2>/dev/null); echo \"${t:-main} ${k:-0}\"; done", { encoding: "utf8" });
    const m = {};
    for (const l of out.trim().split("\n")) { const [t, kb] = l.split(" "); const k = (t ?? "main").replace("--type=", ""); m[k] = (m[k] ?? 0) + Number(kb || 0) / 1024; }
    return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Math.round(v)]));
  } catch {
    return null;
  }
};
const say = (o) => console.log(JSON.stringify(o));
// (why the page went, when it does: a crash, or the last errors it printed)
page.on("crash", () => say({ page: "crashed" }));
page.on("pageerror", (e) => say({ pageError: String(e).slice(0, 300) }));
page.on("console", (m) => { if (m.type() === "error") say({ consoleError: m.text().slice(0, 300) }); });
// (the longest gap between frames while a step runs: the time the app stops)
const ticks = () => page.evaluate(() => { const w = window, f = []; w.__g = f; const tick = (t) => { if (w.__g !== f) return; f.push(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
const longest = () => page.evaluate(() => {
  const f = window.__g ?? []; window.__g = null;
  const g = []; for (let i = 1; i < f.length; i++) g.push(f[i] - f[i - 1]);
  window.__frames = { frames: g.length, over25: g.filter((d) => d > 25).length, over50: g.filter((d) => d > 50).length, p95: Math.round([...g].sort((a, b) => a - b)[Math.floor(g.length * 0.95)] ?? 0) };
  return Math.round(Math.max(0, ...g));
});
const drawn = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
// (a page that is stuck answers nothing: every question to it has a time limit, and the step says so instead of waiting for ever)
const within = (p, ms, otherwise) => Promise.race([p, wait(ms).then(() => otherwise)]).catch(() => otherwise);
const step = async (name, fn, limit = 180000) => {
  const cdp = process.env.PROF ? await page.context().newCDPSession(page) : null;
  if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.start"); }
  await within(ticks(), 5000);
  const t0 = Date.now();
  let peak = 0;
  const watch = setInterval(() => { const m = memory(); peak = Math.max(peak, m || 0); if (Date.now() - t0 > 4000) say({ during: name, s: Math.round((Date.now() - t0) / 1000), mem: m, split: memorySplit() }); }, 5000);
  const done = await Promise.race([fn().then(drawn).then(() => true), wait(limit).then(() => false)]).catch((e) => (say({ step: name, error: String(e).slice(0, 200) }), false));
  clearInterval(watch);
  const ms = Date.now() - t0;
  if (cdp) {
    const prof = await within(cdp.send("Profiler.stop"), 30000, null);
    if (prof) writeFileSync(`kra-${name.replace(/[^a-z0-9]+/gi, "-")}.cpuprofile`, JSON.stringify(prof.profile));
    else say({ step: name, profile: "the page did not answer in 30 s: no profile" });
  }
  say({ step: name, ms: done ? ms : `over ${ms}`, longestStop: await within(longest(), 10000, "no answer"), frames: await within(page.evaluate(() => window.__frames ?? null), 10000, null), mem: memory(), split: memorySplit(), peakMem: peak, parts: await within(page.evaluate(() => window.__canvastDebug.painting()?.memory ?? null), 10000, "no answer"), under: await within(page.evaluate(() => window.__canvastDebug.painting()?.under ?? null), 10000, "no answer") });
  if (!done) {
    await close().catch(() => undefined);
    process.exit(2);
  }
};
/** How much of `ms` the app works at rest: its long tasks (over 50 ms) added up, and the longest. */
const idle = (ms) => page.evaluate((ms) => new Promise((r) => {
  let busy = 0, n = 0, worst = 0;
  const o = new PerformanceObserver((l) => { for (const e of l.getEntries()) { busy += e.duration; n++; worst = Math.max(worst, e.duration); } });
  o.observe({ type: "longtask" });
  setTimeout(() => { o.disconnect(); r({ longTasks: n, busyMs: Math.round(busy), worstMs: Math.round(worst) }); }, ms);
}), ms);

// The file brought into the library, then opened in the painting
const name = basename(file);
await run("go.library");
const hashOf = async () => (await page.evaluate(() => window.__canvastDebug.assetListing())).entries.find((e) => e.name === name)?.hash;
await step("import", async () => {
  await page.getByTestId("assets-import-input").setInputFiles(file);
  for (let i = 0; i < 850 && !(await hashOf()); i++) await wait(200);
});
const hash = await hashOf();
if (!hash) throw new Error("the file did not reach the library");
await run("go.painting");
await wait(3000);
const limit = Number(process.env.OPEN_LIMIT ?? 170000);
await step("open", async () => {
  await run("painting.open", { hash });
  // (open when its layers are there and their number has stopped changing for two seconds)
  let n = -1, same = 0;
  while (same < 8) {
    await wait(250);
    const m = (await state())?.layers?.length ?? 0;
    same = m > 3 && m === n ? same + 1 : 0;
    n = m;
  }
}, limit);
const layers = (await state()).layers;
say({ layers: layers.length, kinds: Object.fromEntries([...new Set(layers.map((l) => l.kind))].map((k) => [k, layers.filter((l) => l.kind === k).length])) });
const box = await page.locator("canvas").first().boundingBox();
const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
const hover = async () => { for (let i = 0; i < 120; i++) { await page.mouse.move(mid.x - 300 + (i % 60) * 10, mid.y + Math.sin(i / 7) * 120); await wait(16); } };
await step("hover after open", hover);
say({ step: "idle 10 s after open", ...(await idle(10000)), mem: memory() });
const stroke = async () => {
  const want = (await state()).strokes + 1;
  await page.mouse.move(mid.x - 200, mid.y);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) { await page.mouse.move(mid.x - 200 + i * 10, mid.y + Math.sin(i / 5) * 60); await wait(8); }
  await page.mouse.up();
  await page.waitForFunction((n) => window.__canvastDebug.painting().strokes >= n, want, { timeout: 60000 });
};
await run("painting.brush", { id: "round-soft" }).catch(() => undefined);
// (LAYER=top: the highest painted layer, as a person most often paints on the top of a big file; else Layer 3, near the bottom)
const pick = process.env.LAYER === "top" ? [...layers].reverse().find((l) => l.kind === "paint" && !l.name.startsWith("Part: ")) : layers.find((l) => l.name === "Layer 3");
await run("painting.layerPick", { layer: pick?.id ?? layers[0].id }).catch(() => undefined);
await step("stroke", stroke);
// (STROKES: more strokes in a row, as a person paints on: what memory they leave, and whether it is given back)
for (let i = 2; i <= Number(process.env.STROKES ?? 1); i++) await step(`stroke ${i}`, stroke);
// (a long stroke at hand speed, a move every 16 ms for five seconds: its longest stop is the hiccup a person feels while painting)
const longStroke = async () => {
  const want = (await state()).strokes + 1;
  await page.mouse.move(mid.x - 300, mid.y - 100);
  await page.mouse.down();
  for (let i = 1; i <= 300; i++) { await page.mouse.move(mid.x - 300 + (i % 150) * 4, mid.y - 100 + Math.sin(i / 9) * 150 + (i > 150 ? 60 : 0)); await wait(16); }
  await page.mouse.up();
  await page.waitForFunction((n) => window.__canvastDebug.painting().strokes >= n, want, { timeout: 60000 });
};
await step("long stroke", longStroke);
// (undo and redo of the last stroke, each until it is drawn)
for (const [name, id] of [["undo", "painting.undo"], ["redo", "painting.redo"], ["undo again", "painting.undo"], ["redo again", "painting.redo"]]) await step(name, () => run(id));
// Each part hidden in turn: the painting drawn without it, a stroke and ten idle seconds; the part that changes them most is the cause
// (PARTS: only the parts named, comma-separated, as a comparison of two builds runs a few)
const only = process.env.PARTS ? new Set(process.env.PARTS.split(",")) : null;
for (const part of process.env.ONE_PART ? [] : layers.filter((l) => l.name.startsWith("Part: ") && (!only || only.has(l.name.slice(6))))) {
  await step(`hide ${part.name.slice(6)}`, () => run("painting.layerSet", { layer: part.id, visible: false }));
  const rest = await idle(5000);
  await step(`stroke without ${part.name.slice(6)}`, stroke);
  say({ part: part.name.slice(6), idle5s: rest });
  await run("painting.layerSet", { layer: part.id, visible: true });
  await drawn();
}
// (ORDERS: undo, redo and Clear in the orders a person meets them, each followed by 1.5 s at rest so a late stop counts: several undos in
// a row, fast; undo past several strokes; Clear, its undo and redo; on layers inside groups, with masks and filters; across layers; after rest)
if (process.env.ORDERS) {
  const act = (name, fn) => step(name, async () => { const t = Date.now(); await fn(); await drawn(); say({ step: name, cmdMs: Date.now() - t, drawn: await within(page.evaluate(() => window.__canvastDebug.painting()?.under?.drawn ?? null), 10000, null) }); await wait(1500); });
  const fast = (id, n) => async () => { for (let i = 0; i < n; i++) { await run(id); await wait(40); } };
  const named = (n) => layers.find((l) => l.kind === "paint" && l.name === n);
  const on = async (n) => { const l = named(n); if (!l) { say({ missing: n }); return false; } await run("painting.layerPick", { layer: l.id }); return true; };
  await act("undo x5 fast", fast("painting.undo", 5));
  await act("redo x5 fast", fast("painting.redo", 5));
  for (let i = 1; i <= 4; i++) await act(`undo ${i} of 4`, () => run("painting.undo"));
  for (let i = 1; i <= 4; i++) await act(`redo ${i} of 4`, () => run("painting.redo"));
  await act("clear top", () => run("painting.clear", { layer: pick?.id ?? layers[0].id }));
  await act("undo clear top", () => run("painting.undo"));
  await act("redo clear top", () => run("painting.redo"));
  await act("undo clear top again", () => run("painting.undo"));
  for (const n of ["Masked 3", "Filter masked 5", "Deepest", "Layer 3"]) {
    if (!(await on(n))) continue;
    await act(`stroke on ${n}`, stroke);
    await act(`stroke 2 on ${n}`, stroke);
    await act(`undo on ${n}`, () => run("painting.undo"));
    await act(`redo on ${n}`, () => run("painting.redo"));
    await act(`clear ${n}`, () => run("painting.clear", { layer: named(n).id }));
    await act(`undo clear ${n}`, () => run("painting.undo"));
  }
  // (back across the layers just painted: each undo on another layer than the one before)
  for (let i = 1; i <= 8; i++) await act(`undo across ${i}`, () => run("painting.undo"));
  await act("redo x8 fast", fast("painting.redo", 8));
  await act("undo x8 fast", fast("painting.undo", 8));
  say({ step: "idle 12 s", ...(await idle(12000)) });
  await act("undo after rest", () => run("painting.undo"));
  await act("redo after rest", () => run("painting.redo"));
}
await close();
