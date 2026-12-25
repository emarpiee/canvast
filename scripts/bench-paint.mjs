// Painting with real input at hand speed (the painting tool's lag): strokes dragged with the mouse at about 120 moves a second over a
// painting of `W` × `H`, for a few brushes and sizes, alone and over layers with blend modes. Prints, for each case, the frames while
// painting (the median and slowest gap, how many were over 33 ms: a dropped frame you feel), the long tasks, and how long the pen-up took.
// PROF=1: a CPU profile of each case (read them with `npm run bench:profile -- <file>`).
// URL=<address>: another painting app at that address timed the same way instead (its largest canvas, whatever brush it starts with), to
// compare on the same machine.
// Run from the repo root: node scripts/bench-paint.mjs [canvast-x.AppImage]
import { writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { chromium } from "@playwright/test";
import { openApp } from "./lib/bench-app.mjs";

const W = Number(process.env.W ?? 3000), H = Number(process.env.H ?? 2000);
const other = process.env.URL;
const { page, close } = other ? await (async () => {
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(other);
  return { page, close: () => browser.close() };
})() : await openApp(process.argv[2]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = async (id, options = {}) => {
  const r = await page.evaluate(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, options]);
  if (!r?.ok) throw new Error(`the command ${id}: ${r?.error ?? ""}`);
};
const state = () => page.evaluate(() => window.__canvastDebug.painting());
/** The browser's memory now, all its processes together (MB, resident): what a person's PC has to hold. */
// (each process's share by its kind: the page, the graphics, the browser itself, others)
const byProcess = () => {
  try {
    const out = execSync("for p in $(pgrep -f 'chrome|headless_shell'); do t=$(tr '\\0' ' ' < /proc/$p/cmdline | grep -oE -- '--type=[a-z-]+' | head -1); k=$(awk '/^Pss:/ {print $2}' /proc/$p/smaps_rollup 2>/dev/null); echo \"${t:-main} ${k:-0}\"; done", { encoding: "utf8", shell: "/bin/bash" });
    const m = {};
    for (const line of out.trim().split("\n")) {
      const [t, kb] = line.split(" ");
      m[t.replace("--type=", "")] = (m[t.replace("--type=", "")] ?? 0) + Math.round(Number(kb) / 1024);
    }
    return m;
  } catch {
    return null;
  }
};
const memory = () => {
  try {
    // (each process's share of what it uses: memory shared between the browser's processes counted once, as a system monitor's)
    const kb = execSync("for p in $(pgrep -f 'chrome|headless_shell|electron|canvast'); do awk '/^Pss:/ {print $2}' /proc/$p/smaps_rollup 2>/dev/null; done | awk '{s+=$1} END {print s}'", { encoding: "utf8", shell: "/bin/bash" });
    return Math.round(Number(kb) / 1024);
  } catch {
    return NaN;
  }
};

const CASES = [
  { name: "round hard 20 px", brush: "round-hard", size: 20 },
  { name: "round soft 80 px", brush: "round-soft", size: 80 },
  { name: "round soft 300 px", brush: "round-soft", size: 300 },
  { name: "pencil 8 px", brush: "pencil", size: 8 },
  { name: "wet 60 px", brush: "wet", size: 60 },
  { name: "smear 60 px", brush: "smear", size: 60 },
  { name: "round soft 80 px, 6 layers, multiply", brush: "round-soft", size: 80, layers: 6 },
  // (a big painting of many full layers, as a large file of many layers is when opened)
  { name: "round soft 80 px, 30 full layers", brush: "round-soft", size: 80, layers: 30, fill: true },
];

try {
  if (other) {
    await wait(8000);
    // (its largest canvas is where it paints)
    const id = await page.evaluate(() => { const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]; if (c) c.dataset.bench = "1"; return c ? `${c.clientWidth} x ${c.clientHeight}` : null; });
    if (!id) throw new Error("no canvas on that page");
    console.log("other app, its canvas", id);
    CASES.splice(0, CASES.length, { name: "its first brush" });
  }
  // (what canvast holds before the painting view opens)
  if (!other && process.env.ACTIONS) {
    await wait(3000);
    const heapMb = await page.evaluate(() => Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576));
    console.log(JSON.stringify({ action: "app at start", mem: memory(), heapMb }));
  }
  if (!other) await run("go.painting");
  if (!other) await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
  if (!other) {
    await run("painting.new", { width: W, height: H });
    await run("painting.smoothing", { type: "none" });
    await run("painting.colour", { hex: "#3060c0" });
    await run("painting.opacity", { value: 1 });
    await run("painting.fit").catch(() => {});
    await wait(1500);
  }
  const box = await page.locator(other ? "canvas[data-bench]" : ".pt-stage").boundingBox();
  console.log("painting", W, "x", H, "view", Math.round(box.width), "x", Math.round(box.height));
  if (!other) console.log("shown by", (await state()).view);
  const results = [];
  if (process.env.ACTIONS && !other) {
    // (a large file of many layers, as a 30-50 MB file is: 36 layers each painted over a part of the painting; then the everyday actions
    // timed one by one, each until the view has drawn it, with where the time went)
    const N = Number(process.env.LAYERS ?? 36);
    for (let k = 0; k < N; k++) {
      await run("painting.layerNew");
      await run("painting.colour", { hex: `#${((k * 2654435761) >>> 8 & 0xffffff).toString(16).padStart(6, "0")}` });
      const x = Math.round(((k * 37) % 50) / 100 * W), y = Math.round(((k * 53) % 50) / 100 * H);
      if (k % 2) {
        // (every other layer as line art or shading is: a few thin lines across the painting, most of the layer clear)
        for (let j = 0; j < 6; j++) {
          const across = j % 2 === 0, at = ((k * 131 + j * 977) % 90) / 100;
          const shape = across ? { kind: "rect", x: Math.round(W * 0.05), y: Math.round(H * at), w: Math.round(W * 0.9), h: 6 } : { kind: "rect", x: Math.round(W * at), y: Math.round(H * 0.05), w: 6, h: Math.round(H * 0.9) };
          await run("painting.select", { shape });
          await run("painting.fill");
        }
      } else {
        await run("painting.select", { shape: { kind: "rect", x, y, w: Math.round(W * 0.5), h: Math.round(H * 0.5) } });
        await run("painting.fill");
      }
      await run("painting.selectNone");
    }
    const layers = (await state()).layers;
    await wait(4000);
    const drawn = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const time = async (name, fn) => {
      const cdp = process.env.PROF ? await page.context().newCDPSession(page) : null;
      if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.start"); }
      const t0 = Date.now();
      // (an action that never ends is written as such, with where its time went, and the next one tried)
      const done = await Promise.race([fn().then(drawn).then(() => true), wait(60000).then(() => false)]).catch((e) => (console.log("error", name, String(e).slice(0, 200)), false));
      const ms = done ? Date.now() - t0 : `over ${Date.now() - t0}`;
      if (cdp) writeFileSync(`act-${name.replace(/[^a-z0-9]+/gi, "-")}.cpuprofile`, JSON.stringify((await cdp.send("Profiler.stop")).profile));
      const heapMb = await page.evaluate(() => Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576));
      console.log(JSON.stringify({ action: name, ms, mem: memory(), heapMb, procs: byProcess(), parts: (await state()).memory }));
      await wait(1500);
    };
    const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const strokeOnce = async () => {
      const want = (await state()).strokes + 1;
      await page.evaluate(() => { const w = window, f = []; w.__f = f; const tick = (t) => { if (w.__f !== f) return; f.push(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
      await page.mouse.move(mid.x - 200, mid.y);
      await page.mouse.down();
      for (let i = 1; i <= 40; i++) { await page.mouse.move(mid.x - 200 + i * 10, mid.y + Math.sin(i / 5) * 60); await wait(8); }
      const f = await page.evaluate(() => { const r = window.__f; window.__f = null; return r; });
      const gaps = f.slice(1).map((t, i) => t - f[i]).sort((a, b) => a - b);
      console.log(JSON.stringify({ frames: gaps.length, median: +(gaps[gaps.length >> 1] ?? 0).toFixed(1), p95: +(gaps[Math.floor(gaps.length * 0.95)] ?? 0).toFixed(1), worst: +(gaps.at(-1) ?? 0).toFixed(1) }));
      await page.mouse.up();
      await page.waitForFunction((n) => window.__canvastDebug.painting().strokes >= n, want, { timeout: 60000 });
    };
    console.log(JSON.stringify({ action: "made", layers: layers.length, mem: memory() }));
    // (the Layers panel of the big painting, its thumbnails made from the squares: looked at, not guessed)
    await run("painting.showPanel", { panel: "layers", on: true }).catch(() => undefined);
    await wait(1500);
    await page.locator(".pt-panel-layers").first().screenshot({ path: "layers-big.png" }).catch((e) => console.log("error shot", String(e).slice(0, 120)));
    await run("painting.brush", { id: "round-soft" });
    await run("painting.size", { px: 60 });
    await time("stroke", strokeOnce);
    await time("stroke again", strokeOnce);
    await time("undo", () => run("painting.undo"));
    await time("redo", () => run("painting.redo"));
    const pick = layers[Math.floor(layers.length / 2)].id;
    await time("click a layer", () => run("painting.layerPick", { layer: pick }));
    await time("stroke on it", strokeOnce);
    await time("hide a layer", () => run("painting.layerSet", { visible: false }));
    await time("show it", () => run("painting.layerSet", { visible: true }));
    await time("undo again", () => run("painting.undo"));
    // (an artist who picks another layer and paints at once: nothing is ready under it yet)
    const other = layers[Math.floor(layers.length / 4)].id;
    await time("click and paint", async () => (await run("painting.layerPick", { layer: other }), await strokeOnce()));
    // (the big painting saved as the original's file and opened again: how long, and the longest the app stops while it opens)
    // (the same painting as a PSD too, to open in PhotoCraft afterwards)
    if (process.env.PHOTOCRAFT) await run("painting.saveAs", { name: "Big bench.psd" });
    await run("painting.saveAs", { name: "Big bench.kra" });
    const kraHash = async () => (await page.evaluate(() => window.__canvastDebug.assetListing())).entries.find((e) => e.name === "Big bench.kra")?.hash;
    for (let i = 0; i < 600 && !(await kraHash()); i++) await wait(200);
    const hash = await kraHash();
    const ticks = () => page.evaluate(() => { const w = window, f = []; w.__g = f; const tick = (t) => { if (w.__g !== f) return; f.push(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    const longest = async () => page.evaluate(() => { const f = window.__g ?? []; window.__g = null; let m = 0; for (let i = 1; i < f.length; i++) m = Math.max(m, f[i] - f[i - 1]); return Math.round(m); });
    await run("painting.docClose", { discard: true });
    await page.waitForFunction((n) => (window.__canvastDebug.painting().layers?.length ?? 0) < n, layers.length, { timeout: 60000 }).catch(() => console.log("error close"));
    await ticks();
    await time("open the KRA", async () => {
      await run("painting.open", { hash });
      await page.waitForFunction((n) => window.__canvastDebug.painting().layers?.length >= n, layers.length, { timeout: 120000 });
    });
    console.log(JSON.stringify({ longestStop: await longest() }));
    await ticks();
    await time("stroke after open", strokeOnce);
    console.log(JSON.stringify({ longestStop: await longest() }));
    {
      // (the file open, the browser's own cleanup forced: what the open painting really holds, and by what)
      const g = await page.context().newCDPSession(page);
      for (let i = 0; i < 3; i++) (await g.send("HeapProfiler.collectGarbage"), await wait(1500));
      console.log(JSON.stringify({ action: "open, after cleanup", mem: memory(), heapMb: Math.round((await g.send("Runtime.getHeapUsage")).usedSize / 1048576), procs: byProcess(), parts: (await state()).memory }));
      if (process.env.HEAP) {
        await g.send("HeapProfiler.enable");
        const chunks = [];
        g.on("HeapProfiler.addHeapSnapshotChunk", (e) => chunks.push(e.chunk));
        await g.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
        writeFileSync("open.heapsnapshot", chunks.join(""));
      }
      await g.detach();
    }
    // (the painting closed and the canvas shown: what is held then)
    await run("painting.docClose", { discard: true }).catch(() => undefined);
    await page.evaluate(() => window.__canvastDebug.setView("canvas"));
    await wait(5000);
    console.log(JSON.stringify({ action: "closed, canvas shown", mem: memory() }));
    // (the browser's own cleanup forced: what stays is held by something)
    const gc = await page.context().newCDPSession(page);
    for (let i = 0; i < 3; i++) (await gc.send("HeapProfiler.collectGarbage"), await wait(1500));
    console.log(JSON.stringify({ action: "closed, after cleanup", mem: memory(), heapMb: Math.round((await gc.send("Runtime.getHeapUsage")).usedSize / 1048576) }));
    if (process.env.HEAP) {
      // (what holds it: the biggest kinds of things left)
      await gc.send("HeapProfiler.enable");
      const chunks = [];
      gc.on("HeapProfiler.addHeapSnapshotChunk", (e) => chunks.push(e.chunk));
      await gc.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
      writeFileSync("after-close.heapsnapshot", chunks.join(""));
    }
    if (process.env.PHOTOCRAFT) {
      // (the photo editor inside the app, with the same large file as a PSD: what it takes, and by which process, as the painting's)
      const psd = (await page.evaluate(() => window.__canvastDebug.assetListing())).entries.find((e) => e.name === "Big bench.psd")?.hash;
      const settle = async (name) => {
        // (until its memory stops growing for 10 s, at most 3 minutes: it opens the file in its own time)
        let last = -1, still = 0;
        for (let i = 0; i < 90 && still < 5; i++) (await wait(2000), (still = Math.abs(memory() - last) < 20 ? still + 1 : 0), (last = memory()));
        const heapMb = await page.evaluate(() => Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576));
        console.log(JSON.stringify({ action: name, mem: memory(), heapMb, procs: byProcess() }));
      };
      if (!psd) console.log("error no psd");
      else {
        const id = await page.evaluate((h) => window.__canvastDebug.placeFromLibrary(h), psd);
        await wait(3000);
        const sel = typeof id === "string" ? [id] : [];
        // (selected, as a person does before Edit in PhotoCraft: the command edits the selection)
        await page.evaluate((ids) => window.__canvastDebug.select(ids), sel);
        console.log("placed", sel.length, "selected", (await page.evaluate(() => window.__canvastDebug.selection())).length);
        const t0 = Date.now();
        await run("picture.photocraft", { ids: sel }).catch((e) => console.log("error photocraft", String(e).slice(0, 200)));
        await page.waitForFunction(() => {
          const d = document.querySelector(".photocraft-frame")?.contentDocument;
          return !!d?.getElementById("photocraft_canvas") && !d.getElementById("photocraft_loading");
        }, null, { timeout: 180000 }).catch(() => console.log("error photocraft did not start"));
        console.log(JSON.stringify({ action: "PhotoCraft started", ms: Date.now() - t0 }));
        await settle("PhotoCraft with the PSD");
        for (let i = 0; i < 3; i++) (await gc.send("HeapProfiler.collectGarbage"), await wait(1500));
        await settle("PhotoCraft with the PSD, after cleanup");
        await page.screenshot({ path: "photocraft-big.png" });
      }
    }
    CASES.length = 0;
  }
  for (const c of CASES) {
    if (c.layers) for (let k = 0; k < c.layers; k++) {
      await run("painting.layerNew");
      if (c.fill) {
        await run("painting.colour", { hex: `#${((k * 2654435761) >>> 8 & 0xffffff).toString(16).padStart(6, "0")}` });
        await run("painting.fillOptions", { source: "fg", mode: "contiguous", region: "flood" });
        await run("painting.floodFill", { x: 1, y: 1 });
        await run("painting.layerSet", { opacity: 0.5 });
      } else await run("painting.layerSet", { blend: "multiply", opacity: 0.8 });
    }
    if (c.fill) await run("painting.colour", { hex: "#3060c0" });
    if (c.brush) await run("painting.brush", { id: c.brush });
    if (c.size) await run("painting.size", { px: c.size });
    // (after new layers, a few seconds, as a person takes before painting on a file just opened: the app gets ready while idle)
    await wait(c.layers ? 3000 : 500);
    const before = other ? 0 : (await state()).strokes;
    const memBefore = memory();
    await page.evaluate(() => {
      const w = window, frames = [], long = [];
      w.__f = frames; w.__l = long;
      const tick = (t) => { if (w.__f !== frames) return; frames.push(t); requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      w.__o?.disconnect();
      w.__o = new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push(e.duration); });
      w.__o.observe({ type: "longtask" });
    });
    const cdp = process.env.PROF ? await page.context().newCDPSession(page) : null;
    if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.start"); }
    // (three strokes of loops and zigzags across the view, a move every 8 ms, as a hand draws)
    let up = 0;
    for (let s = 0; s < 3; s++) {
      const cx = box.x + box.width * (0.25 + 0.25 * s), cy = box.y + box.height / 2, r = Math.min(box.width, box.height) * 0.3;
      await page.mouse.move(cx + r, cy);
      await page.mouse.down();
      for (let i = 1; i <= 150; i++) {
        const t = (i / 150) * Math.PI * 4;
        await page.mouse.move(cx + r * Math.cos(t) * (0.6 + 0.4 * Math.sin(t * 3)), cy + r * Math.sin(t));
        await wait(8);
      }
      const t0 = Date.now();
      await page.mouse.up();
      if (other) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      else await page.waitForFunction((n) => window.__canvastDebug.painting().strokes >= n, before + s + 1, { timeout: 60000 });
      up = Math.max(up, Date.now() - t0);
    }
    if (cdp) {
      const { profile } = await cdp.send("Profiler.stop");
      const file = `paint-${c.name.replace(/[^a-z0-9]+/gi, "-")}.cpuprofile`;
      writeFileSync(file, JSON.stringify(profile));
      console.log("profile", file);
    }
    const { frames, long } = await page.evaluate(() => { const w = window, r = { frames: w.__f, long: w.__l }; w.__f = null; return r; });
    const gaps = frames.slice(1).map((t, i) => t - frames[i]).sort((a, b) => a - b);
    const q = (p) => (gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(p * gaps.length))] : NaN);
    const r = { case: c.name, memBefore, memAfter: memory(), frames: gaps.length, median: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), worst: +(gaps.at(-1) ?? NaN).toFixed(1), dropped: gaps.filter((g) => g > 33).length, longTasks: long.length, longMs: Math.round(long.reduce((a, b) => a + b, 0)), penUpMs: up };
    results.push(r);
    console.log(JSON.stringify(r));
    if (!other) await run("painting.undo").catch(() => {});
  }
  console.table(results);
} finally {
  await close();
}
