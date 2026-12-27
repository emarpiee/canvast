// Painting lag across versions: a big soft brush dragged at hand speed (a move every 8 ms of real time, a fixed 2 s path, so a slow
// app gets fewer moves, never a longer stroke) in the desktop build (CANVAST_DESKTOP_DIR). Per case: frame gaps (median, p95, worst,
// frames over 33 / 100 / 250 ms), the longest wait for one move to be taken, long tasks, pen-up, undo and redo, CPU (all the app's
// processes, % of one core) while painting and at rest, and memory (PSS, MB).
// PROF=1: a CPU profile of each case's strokes.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { openApp } from "./lib/bench-app.mjs";

const LABEL = process.env.LABEL ?? "";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** The app's processes: CPU seconds used so far, and memory. */
const procs = () => {
  let cpu = 0, kb = 0;
  for (const p of readdirSync("/proc").filter((n) => /^\d+$/.test(n))) {
    try {
      if (!readFileSync(`/proc/${p}/cmdline`, "utf8").includes("electron/dist/electron")) continue;
      const s = readFileSync(`/proc/${p}/stat`, "utf8"), f = s.slice(s.lastIndexOf(")") + 2).split(" ");
      cpu += (Number(f[11]) + Number(f[12])) / 100;
      kb += Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${p}/smaps_rollup`, "utf8"))?.[1] ?? 0);
    } catch {}
  }
  return { cpu, mb: Math.round(kb / 1024) };
};

const CASES = [
  { name: "soft 1000 px, 1 layer", w: 1200, h: 1600, size: 1000 },
  { name: "soft 300 px, 1 layer", w: 1200, h: 1600, size: 300 },
  { name: "soft 1000 px, 5 layers", w: 1200, h: 1600, size: 1000, layers: 4 },
  { name: "soft 1000 px, A4 300 dpi", w: 2480, h: 3508, size: 1000 },
];

for (const c of CASES) {
  // (a fresh app each case: nothing kept from the one before)
  const { page, close } = await openApp("desktop");
  try {
    const run = async (id, options = {}) => {
      const r = await page.evaluate(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, options]);
      if (!r?.ok) throw new Error(`the command ${id}: ${r?.error ?? ""}`);
    };
    const state = () => page.evaluate(() => window.__canvastDebug.painting());
    await run("go.painting");
    await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
    await run("painting.new", { width: c.w, height: c.h });
    await run("painting.smoothing", { type: "none" }).catch(() => {});
    await run("painting.colour", { hex: "#3060c0" });
    await run("painting.opacity", { value: 1 });
    await run("painting.fit").catch(() => {});
    for (let k = 0; k < (c.layers ?? 0); k++) await run("painting.layerNew");
    await run("painting.brush", { id: "round-soft" });
    await run("painting.size", { px: c.size });
    await wait(5000);
    const box = await page.locator(".pt-stage").boundingBox();
    const frames = () => page.evaluate(() => {
      const w = window, f = [], l = [];
      w.__f = f; w.__l = l;
      const tick = (t) => { if (w.__f !== f) return; f.push(t); requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      w.__o?.disconnect();
      w.__o = new PerformanceObserver((list) => { for (const e of list.getEntries()) l.push(e.duration); });
      w.__o.observe({ type: "longtask" });
    });
    const cdp = process.env.PROF ? await page.context().newCDPSession(page) : null;
    if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.start"); }
    await frames();
    const before = (await state()).strokes;
    const a = procs(), t0 = Date.now();
    let up = 0, slowMove = 0, moves = 0, painting = 0;
    for (let s = 0; s < 5; s++) {
      const cx = box.x + box.width / 2 + (s - 2) * 25, cy = box.y + box.height / 2 + (s - 2) * 15;
      const rx = box.width * 0.18, ry = box.height * 0.3;
      await page.mouse.move(cx + rx, cy);
      await page.mouse.down();
      const start = Date.now();
      for (let ms = 0; ms < 2000; ms = Date.now() - start) {
        const t = (ms / 2000) * Math.PI * 4, m = Date.now();
        await page.mouse.move(cx + rx * Math.cos(t) * (0.6 + 0.4 * Math.sin(t * 3)), cy + ry * Math.sin(t));
        slowMove = Math.max(slowMove, Date.now() - m);
        moves++;
        await wait(8);
      }
      const u = Date.now();
      await page.mouse.up();
      await page.waitForFunction((n) => window.__canvastDebug.painting().strokes >= n, before + s + 1, { timeout: 120000 });
      up = Math.max(up, Date.now() - u);
      painting += Date.now() - start;
      await wait(300);
    }
    const b = procs(), secs = (Date.now() - t0) / 1000;
    const { f, long } = await page.evaluate(() => { const w = window, r = { f: w.__f, long: w.__l }; w.__f = null; return r; });
    if (cdp) writeFileSync(`lag-${LABEL}-${c.name.replace(/[^a-z0-9]+/gi, "-")}.cpuprofile`, JSON.stringify((await cdp.send("Profiler.stop")).profile));
    const gaps = f.slice(1).map((t, i) => t - f[i]).sort((x, y) => x - y);
    const q = (p) => +(gaps[Math.min(gaps.length - 1, Math.floor(p * gaps.length))] ?? NaN).toFixed(1);
    const drawn = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const timed = async (id) => { const t = Date.now(); await run(id); await drawn(); return Date.now() - t; };
    const undoMs = await timed("painting.undo").catch(() => -1), redoMs = await timed("painting.redo").catch(() => -1);
    await wait(5000);
    const i0 = procs();
    await wait(10000);
    const i1 = procs();
    console.log("RESULT " + JSON.stringify({
      v: LABEL, case: c.name, view: (await state()).view, moves, median: q(0.5), p95: q(0.95), worst: q(1),
      over33: gaps.filter((g) => g > 33).length, over100: gaps.filter((g) => g > 100).length, over250: gaps.filter((g) => g > 250).length,
      slowMoveMs: slowMove, longTasks: long.length, longMs: Math.round(long.reduce((x, y) => x + y, 0)), paintingMs: painting, penUpMs: up, undoMs, redoMs,
      cpu: Math.round(((b.cpu - a.cpu) / secs) * 100), restCpu: Math.round(((i1.cpu - i0.cpu) / 10) * 100), mb: i1.mb,
    }));
  } catch (e) {
    console.log("FAILED", LABEL, c.name, String(e).slice(0, 300));
  } finally {
    await close();
  }
}
