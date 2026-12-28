// Brushes at every size (the painting tool's lag with big brushes), beside the original (scripts/brush-compare/krita-plugin/brushbench,
// run first by run-krita.sh with PLUGIN=brushbench) and another painting app, on the same GitHub runner. The goal: a stroke takes about
// as long whatever the brush's size.
//   node scripts/bench-brushes.mjs path            the stroke's path, a JSON list of [x, y] on a W x H painting (the original reads it)
//   node scripts/bench-brushes.mjs                 canvast: for every preset and size, the whole stroke painted at once and timed until
//                                                  painted, then the same path dragged with the mouse at hand speed (frames, dropped
//                                                  frames, pen-up)
//   URL=<address> node scripts/bench-brushes.mjs   another app's tools dragged the same way (its own brush sizes, set by its keys)
// PROF=1: a CPU profile of canvast's biggest size of each preset. Each result is a JSON line; a table at the end.
// START=1: how soon a brought-in brush paints when the Painting view starts: the first preset of PRESETS (from the original's bundles,
// brought in) chosen, BIG=<file.kra> opened as the painting last open (scripts/bench-kra/make.mjs), then the page started again REPS
// times, each timed from the view's start until the painting is open, the brush is listed and the brush is read.
import { writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const W = Number(process.env.W ?? 4000), H = Number(process.env.H ?? 3000);
const PRESETS = (process.env.PRESETS ?? "b)_Basic-1.kpp,b)_Airbrush_Soft.kpp,x)_Filter_Blur.kpp,i)_Wet_Paint.kpp,f)_Charcoal_Rock_Soft.kpp,m)_RGBA_04_Impasto.kpp").split(",");
const SIZES = (process.env.SIZES ?? "20,100,300,600,1000").split(",").map(Number);
// (two loops round the middle, as a hand paints a patch: about 9000 px long, a point every 6 px)
const PATH = (() => {
  const out = [], cx = W / 2, cy = H / 2, r = Math.min(W, H) * 0.3;
  // (LOOPS: how many times round, two at first; LONG=1 a long stroke as a person draws one, every mouse point given)
  const loops = Number(process.env.LOOPS ?? 2), n = 750 * loops;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2 * loops;
    out.push([Math.round((cx + r * Math.cos(t) * (0.6 + 0.4 * Math.sin(t * 3))) * 10) / 10, Math.round((cy + r * Math.sin(t)) * 10) / 10]);
  }
  return out;
})();
if (process.argv[2] === "path") {
  process.stdout.write(JSON.stringify(PATH));
  process.exit(0);
}

// (loaded only now: the path is asked for before anything is installed)
const { chromium } = await import("@playwright/test");
const { openApp } = await import("./lib/bench-app.mjs");
const other = process.env.URL;
const { page, close } = other ? await (async () => {
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(other);
  return { page, close: () => browser.close() };
})() : await openApp(undefined, { viewport: { width: 1600, height: 1000 } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = async (id, o = {}) => {
  const r = await page.evaluate(([i, x]) => window.__canvastDebug.runCommand(i, x, "test"), [id, o]);
  if (!r?.ok) throw new Error(`${id}: ${r?.error ?? ""}`);
  return r;
};
const state = () => page.evaluate(() => window.__canvastDebug.painting());
const drawn = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const results = [];
const say = (r) => { results.push(r); console.log(JSON.stringify(r)); };

/** The path dragged with the mouse over `box` (the painting fitted in it), a move every 8 ms: the frames while it is painted. */
async function drag(box, after, tag = "") {
  const k = Math.min(box.width / W, box.height / H), ox = box.x + (box.width - W * k) / 2, oy = box.y + (box.height - H * k) / 2;
  const at = ([x, y]) => [ox + x * k, oy + y * k];
  await page.evaluate(() => {
    const w = window, f = [], l = [];
    w.__f = f; w.__l = l;
    const tick = (t) => { if (w.__f !== f) return; f.push(t); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    w.__o?.disconnect();
    w.__o = new PerformanceObserver((x) => { for (const e of x.getEntries()) l.push([e.startTime, e.duration]); });
    w.__o.observe({ type: "longtask" });
  });
  const every = Number(process.env.STEP ?? 5), pause = Number(process.env.WAIT ?? 8);
  const pts = PATH.filter((_, i) => i % every === 0);
  // (PROF_DRAG=1: the page's profile while the pen moves, and another of the 15 s after it is let go)
  const profile = async () => { if (!process.env.PROF_DRAG) return null; const c = await page.context().newCDPSession(page); await c.send("Profiler.enable"); await c.send("Profiler.start"); return c; };
  const keep = async (c, part) => { if (c) writeFileSync(`drag-${part}-${tag.replace(/[^a-z0-9]+/gi, "-")}.cpuprofile`, JSON.stringify((await c.send("Profiler.stop")).profile)); };
  await page.mouse.move(...at(pts[0]));
  const pm = await profile(), tDown = Date.now();
  await page.mouse.down();
  for (const p of pts.slice(1)) {
    await page.mouse.move(...at(p));
    await wait(pause);
  }
  const t0 = Date.now();
  await page.mouse.up();
  const dragMs = t0 - tDown;
  await keep(pm, "move");
  const pu = await profile();
  const upKept = pu ? wait(15000).then(() => keep(pu, "up")) : null;
  await after();
  const penUpMs = Date.now() - t0;
  const { f, l: lt } = await page.evaluate(() => { const w = window, r = { f: w.__f, l: w.__l }; w.__f = null; return r; });
  await upKept;
  const l = lt.map((e) => e[1]);
  // (the long tasks in each quarter of the stroke's time: a stroke that falls further behind as it goes has more at the end)
  const ta = f[0] ?? 0, tb = f.at(-1) ?? 1, quarters = [0, 0, 0, 0];
  for (const [t, d] of lt) quarters[Math.min(3, Math.max(0, Math.floor(((t - ta) / Math.max(1, tb - ta)) * 4)))] += Math.round(d);
  const gaps = f.slice(1).map((t, i) => t - f[i]).sort((a, b) => a - b);
  const q = (p) => (gaps.length ? +gaps[Math.min(gaps.length - 1, Math.floor(p * gaps.length))].toFixed(1) : NaN);
  return { frames: gaps.length, median: q(0.5), p95: q(0.95), worst: +(gaps.at(-1) ?? NaN).toFixed(1), dropped: gaps.filter((g) => g > 33).length, longMs: Math.round(l.reduce((a, b) => a + b, 0)), quarters, dragMs, penUpMs };
}

try {
  if (other) {
    // (another app: its largest canvas; its tools by their keys, its size by its keys up or down until its size field says it)
    await wait(10000);
    await page.evaluate(() => { const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]; if (c) c.dataset.bench = "1"; });
    const box = await page.locator("canvas[data-bench]").boundingBox();
    const sizeNow = () => page.evaluate(() => Number(document.getElementById("size-val")?.textContent?.replace(/[^\d.]/g, "") || NaN));
    const TOOLS = [["main brush", ["1"]], ["oil bristle", ["7", "Control+2"]], ["smudge", ["4"]]];
    for (const [tool, keys] of TOOLS) {
      for (const k of keys) { await page.keyboard.press(k); await wait(400); }
      for (const size of SIZES) {
        for (let i = 0; i < 400 && (await sizeNow()) > size; i++) await page.keyboard.press("[");
        for (let i = 0; i < 400 && (await sizeNow()) < size; i++) await page.keyboard.press("]");
        await wait(500);
        say({ app: "other", preset: tool, size, got: await sizeNow(), ...(await drag(box, drawn)) });
        await page.keyboard.press("Control+z");
        await wait(800);
      }
    }
  } else if (process.env.START === "1") {
    await run("go.painting");
    await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
    const extra = join("compare-out", "tmp", "extra"), bundles = existsSync(extra) ? readdirSync(extra).filter((f) => f.endsWith(".bundle") && !f.startsWith("cmp-")).map((f) => join(extra, f)) : [];
    const id = `file:${PRESETS[0]}`;
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("painting-brushes").getByRole("button", { name: /Import brushes/ }).click()]);
    await chooser.setFiles(bundles);
    await page.waitForFunction((i) => (window.__canvastDebug.painting()?.brushes ?? []).some((b) => b.id === i), id, { timeout: 180000 });
    if (process.env.BIG) {
      const name = process.env.BIG.split("/").pop();
      await run("go.library");
      await page.getByTestId("assets-import-input").setInputFiles(process.env.BIG);
      let hash;
      for (let i = 0; i < 900 && !hash; i++) { await wait(200); hash = (await page.evaluate(() => window.__canvastDebug.assetListing())).entries.find((e) => e.name === name)?.hash; }
      await run("go.painting");
      await run("painting.open", { hash });
      await page.waitForFunction(() => (window.__canvastDebug.painting()?.layers?.length ?? 0) > 3, null, { timeout: 600000 });
    }
    await run("painting.brush", { id });
    await page.waitForFunction((i) => window.__canvastDebug.painting()?.brushes.find((b) => b.id === i)?.read, id, { timeout: 60000 });
    await wait(4000);
    for (let rep = 1; rep <= Number(process.env.REPS ?? 3); rep++) {
      await page.reload();
      await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
      // (PROF=1: a CPU profile of the first start)
      const prof = process.env.PROF && rep === 1 ? await page.context().newCDPSession(page) : null;
      if (prof) { await prof.send("Profiler.enable"); await prof.send("Profiler.start"); }
      const t0 = Date.now(), at = {};
      await run("go.painting");
      while (!at.read || !at.open) {
        const s = await page.evaluate(() => { const p = window.__canvastDebug.painting(); return p ? { open: p.open === true && (p.layers?.length ?? 0) > 0, brush: p.brush, b: p.brushes.find((x) => x.id === p.brush) } : null; });
        const ms = Date.now() - t0;
        if (s?.open && at.open === undefined) at.open = ms;
        if (s?.b && at.listed === undefined) at.listed = ms;
        if (s?.b?.read && at.read === undefined) at.read = ms;
        if (ms > 600000) break;
        await wait(50);
      }
      if (prof) writeFileSync(`start-${process.env.BIG ? "big" : "none"}-${(process.env.CANVAST_BUILD_DIR ?? "dist").replace(/\W+/g, "")}.cpuprofile`, JSON.stringify((await prof.send("Profiler.stop")).profile));
      say({ app: "canvast", start: rep, preset: PRESETS[0], big: !!process.env.BIG, openMs: at.open, listedMs: at.listed, readMs: at.read });
      await wait(3000);
    }
  } else {
    await run("go.painting");
    // (a build that opens on the start page, no painting open: a small one made, as the brushes are read once one is)
    await wait(2000);
    if (!(await page.evaluate(() => window.__canvastDebug.painting()?.open))) await run("painting.new", { width: 64, height: 64 });
    await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
    await page.waitForFunction(() => (window.__canvastDebug.painting()?.brushes ?? []).some((b) => b.id.startsWith("file:b)_")), null, { timeout: 60000 });
    // (the original's other bundles, kept by run-krita.sh (the RGBA brushes): brought in as a person does)
    const extra = join("compare-out", "tmp", "extra"), bundles = existsSync(extra) ? readdirSync(extra).filter((f) => f.endsWith(".bundle") && !f.startsWith("cmp-")).map((f) => join(extra, f)) : [];
    if (bundles.length) {
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("painting-brushes").getByRole("button", { name: /Import brushes/ }).click()]);
      await chooser.setFiles(bundles);
      await page.waitForFunction((w) => w.every((id) => (window.__canvastDebug.painting()?.brushes ?? []).some((b) => b.id === id)), PRESETS.map((n) => `file:${n}`), { timeout: 180000 }).catch(() => console.log("not every preset came in"));
    }
    await run("painting.new", { width: W, height: H });
    await run("painting.colour", { hex: "#ffffff" });
    await run("painting.fill", {});
    await run("painting.layerNew");
    await run("painting.smoothing", { type: process.env.SMOOTH ?? "none" });
    await run("painting.fit").catch(() => {});
    // (GL=1: the graphics card view, as most computers show the painting, even where the browser only imitates a card)
    if (process.env.GL === "1") {
      await page.evaluate(() => ((globalThis.__paintingSoftGl = true), window.__canvastDebug.setSetting("painting.gpuCanvas", false)));
      await page.evaluate(() => window.__canvastDebug.setSetting("painting.gpuCanvas", true));
      await page.waitForFunction(() => /^graphics card/.test(window.__canvastDebug.painting()?.view ?? ""), null, { timeout: 20000 }).catch(() => console.log("no graphics card view"));
    }
    await wait(1500);
    const box = await page.locator(".pt-stage").boundingBox();
    const gpu = await page.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"), e = g?.getExtension("WEBGL_debug_renderer_info"); return g ? (e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)) : "none"; });
    console.log(JSON.stringify({ app: "canvast", view: (await state()).view, gpu, painting: `${W} x ${H}` }));
    const points = PATH.map(([x, y]) => [x, y, 1]);
    for (const name of PRESETS) {
      const id = `file:${name}`;
      try {
        await run("painting.brush", { id });
        for (let i = 0; i < 100 && !(await state()).brushes.find((b) => b.id === id)?.read; i++) await wait(100);
      } catch (e) {
        say({ app: "canvast", preset: name, missing: String(e).slice(0, 120) });
        continue;
      }
      for (const size of SIZES) {
        await run("painting.colour", { hex: "#000000" });
        await run("painting.opacity", { value: 1 });
        await run("painting.size", { px: size });
        await wait(300);
        const prof = process.env.PROF && size === Math.max(...SIZES) ? await page.context().newCDPSession(page) : null;
        if (prof) { await prof.send("Profiler.enable"); await prof.send("Profiler.start"); }
        // (the whole stroke at once, as the original's is timed: from the call until it is painted and shown)
        const n0 = (await state()).strokes, t0 = Date.now();
        await run("painting.stroke", { points });
        await page.waitForFunction((n) => window.__canvastDebug.painting().strokes > n, n0, { timeout: 600000 });
        await drawn();
        const ms = Date.now() - t0;
        if (prof) writeFileSync(`brush-${name.replace(/[^a-z0-9]+/gi, "-")}-${size}.cpuprofile`, JSON.stringify((await prof.send("Profiler.stop")).profile));
        await run("painting.undo").catch(() => {});
        await wait(500);
        // (the same path with the mouse at hand speed: how it feels)
        const n1 = (await state()).strokes;
        const live = await drag(box, () => page.waitForFunction((n) => window.__canvastDebug.painting().strokes > n, n1, { timeout: 600000 }).then(drawn), `${name}-${size}`);
        say({ app: "canvast", preset: name, size, ms, ...live });
        await run("painting.undo").catch(() => {});
        await wait(500);
      }
    }
  }
  console.table(results.filter((r) => r.size));
} finally {
  await close();
}
