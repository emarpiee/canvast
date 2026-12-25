// The big test painting (scripts/bench-kra/make.mjs) opened in canvast and timed as a person meets it: how long it takes to open and the
// longest stop meanwhile, then the pointer moved over it (does the cursor follow), ten idle seconds (how much the app works at rest), a
// stroke, and the memory. Then each part of the painting (a group per kind of layer) hidden in turn: what the painting costs with that kind
// out shows which kind makes it slow. PROF=1: a CPU profile of each step (read with `npm run bench:profile -- <file>`).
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
const say = (o) => console.log(JSON.stringify(o));
// (the longest gap between frames while a step runs: the time the app stops)
const ticks = () => page.evaluate(() => { const w = window, f = []; w.__g = f; const tick = (t) => { if (w.__g !== f) return; f.push(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
const longest = () => page.evaluate(() => { const f = window.__g ?? []; window.__g = null; let m = 0; for (let i = 1; i < f.length; i++) m = Math.max(m, f[i] - f[i - 1]); return Math.round(m); });
const drawn = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const step = async (name, fn, limit = 180000) => {
  const cdp = process.env.PROF ? await page.context().newCDPSession(page) : null;
  if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.start"); }
  await ticks();
  const t0 = Date.now();
  const done = await Promise.race([fn().then(drawn).then(() => true), wait(limit).then(() => false)]).catch((e) => (say({ step: name, error: String(e).slice(0, 200) }), false));
  const ms = Date.now() - t0;
  if (cdp) writeFileSync(`kra-${name.replace(/[^a-z0-9]+/gi, "-")}.cpuprofile`, JSON.stringify((await cdp.send("Profiler.stop")).profile));
  say({ step: name, ms: done ? ms : `over ${ms}`, longestStop: await longest(), mem: memory() });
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
await step("import", async () => {
  await page.getByTestId("assets-import-input").setInputFiles(file);
  await page.waitForFunction((n) => window.__canvastDebug.assetListing().entries.some((e) => e.name === n), name, { timeout: 170000, polling: 500 });
});
const hash = (await page.evaluate((n) => window.__canvastDebug.assetListing().entries.find((e) => e.name === n)?.hash, name));
await page.evaluate(() => window.__canvastDebug.setView("painting")).catch(() => undefined);
await wait(3000);
await step("open", async () => {
  await run("painting.open", { hash });
  await page.waitForFunction(() => (window.__canvastDebug.painting()?.layers?.length ?? 0) > 100, null, { timeout: 170000, polling: 250 });
});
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
await run("painting.layerPick", { layer: layers.find((l) => l.name === "Layer 3")?.id ?? layers[0].id }).catch(() => undefined);
await step("stroke", stroke);
// Each part hidden in turn: the painting drawn without it, a stroke and ten idle seconds; the part that changes them most is the cause
for (const part of layers.filter((l) => l.name.startsWith("Part: "))) {
  await step(`hide ${part.name.slice(6)}`, () => run("painting.layerSet", { layer: part.id, visible: false }));
  const rest = await idle(5000);
  await step(`stroke without ${part.name.slice(6)}`, stroke);
  say({ part: part.name.slice(6), idle5s: rest });
  await run("painting.layerSet", { layer: part.id, visible: true });
  await drawn();
}
await close();
