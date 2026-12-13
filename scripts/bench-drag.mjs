// Grabbing, dragging and letting go of many things at once, with real input (B62): `n` shapes (default 16,000) are made, all selected,
// and dragged at hand speed. Prints the pause at the grab (from the press to the first frame that shows them moved), the frames while
// dragging, and the pause at the drop (from the release until the frames run again), with the long tasks of each. PROF=<prefix>: a CPU
// profile of the grab and of the drop (read them with `npm run bench:profile -- <file>`). ALT=1: dragged with Alt held (a copy is dragged);
// STAND_IN=<n>: Settings' Grey drag from (from how many things a drag shows one grey shape).
// Run from the repo root: node scripts/bench-drag.mjs [canvast-x.AppImage] [n]
import { writeFileSync } from "node:fs";
import { openApp } from "./lib/bench-app.mjs";

const [target, nArg] = process.argv.slice(2);
const n = Number(nArg ?? 16000);
const { page, close } = await openApp(target);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  console.log("app", await page.evaluate(() => document.title), "things", n);
  await page.evaluate(([n, kind]) => window.__canvastDebug.benchStore({ kind, n, seed: 7 }), [n, process.env.SCENE ?? "dense"]);
  if (process.env.STAND_IN) await page.evaluate((v) => window.__canvastDebug.setSetting("drag.standInFrom", v), Number(process.env.STAND_IN));
  await page.keyboard.press("Control+a");
  await page.keyboard.press("f");
  await wait(2500);
  const sel = await page.evaluate(() => window.__canvastDebug.selection());
  // (press on a selected thing near the middle of the view)
  const at = await page.evaluate((ids) => {
    const W = innerWidth / 2, H = innerHeight / 2;
    let best = null;
    for (const id of ids.slice(0, 4000)) {
      const s = window.__canvastDebug.objectScreen(id);
      if (!s) continue;
      const x = (s.box.minX + s.box.maxX) / 2, y = (s.box.minY + s.box.maxY) / 2, d = Math.hypot(x - W, y - H);
      if (!best || d < best.d) best = { x, y, d };
    }
    return best;
  }, sel);
  if (!at) throw new Error("no selected thing on the screen");
  console.log("selected", sel.length, "press at", Math.round(at.x), Math.round(at.y));
  const watch = () => page.evaluate(() => {
    const w = window, frames = [], long = [];
    w.__f = frames; w.__l = long;
    const tick = (t) => { if (w.__f !== frames) return; frames.push(t); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    try { w.__po?.disconnect(); w.__po = new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push([Math.round(e.startTime), Math.round(e.duration)]); }); w.__po.observe({ type: "longtask" }); } catch {}
  });
  const now = () => page.evaluate(() => performance.now());
  const cdp = process.env.PROF ? await page.context().newCDPSession(page) : null;
  if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 200 }); }
  const profile = async (on, name) => {
    if (!cdp) return;
    if (on) { await cdp.send("Profiler.start"); return; }
    const { profile: p } = await cdp.send("Profiler.stop");
    writeFileSync(`${process.env.PROF}-${name}.cpuprofile`, JSON.stringify(p));
  };
  for (const round of [1, 2]) {
    await page.mouse.move(at.x, at.y);
    await wait(800);
    await watch();
    if (round === 1) await profile(true);
    if (process.env.ALT) await page.keyboard.down("Alt");
    const tDown = await now();
    await page.mouse.down();
    // (hand speed: a step every 16 ms, 60 steps)
    let tMove = 0;
    for (let i = 1; i <= 60; i++) {
      await page.mouse.move(at.x + i * 4, at.y + i * 2);
      if (i === 1) tMove = await now();
      await wait(16);
    }
    if (round === 1) await profile(false, "grab");
    await profile(true);
    const tUp = await now();
    await page.mouse.up();
    if (process.env.ALT) await page.keyboard.up("Alt");
    await wait(2500);
    await profile(false, `drop${round}`);
    const r = await page.evaluate(() => ({ f: window.__f, l: window.__l }));
    const gaps = (from, to) => { let max = 0; for (let i = 1; i < r.f.length; i++) if (r.f[i] > from && r.f[i - 1] < to) max = Math.max(max, r.f[i] - r.f[i - 1]); return Math.round(max); };
    const firstAfter = (t) => r.f.find((x) => x > t) ?? NaN;
    const longIn = (from, to) => r.l.filter(([s]) => s >= from && s < to).map(([, d]) => d);
    const dragFrames = r.f.filter((x) => x > tMove + 300 && x < tUp);
    const fps = dragFrames.length > 1 ? ((dragFrames.length - 1) * 1000) / (dragFrames.at(-1) - dragFrames[0]) : 0;
    console.log(JSON.stringify({ round, grabPauseMs: Math.round(firstAfter(tMove) - tDown), grabWorstFrameMs: gaps(tDown, tMove + 300), dragFps: Math.round(fps), dragWorstFrameMs: gaps(tMove + 300, tUp), dropWorstFrameMs: gaps(tUp, tUp + 2500), longGrab: longIn(tDown, tMove + 300), longDrag: longIn(tMove + 300, tUp), longDrop: longIn(tUp, tUp + 2500) }));
    // (the next round grabs them where they are now)
    at.x += 240; at.y += 120;
    await page.keyboard.press("f");
    await wait(1500);
    const again = await page.evaluate((ids) => { const s = window.__canvastDebug.objectScreen(ids[0]); return s && { x: (s.box.minX + s.box.maxX) / 2, y: (s.box.minY + s.box.maxY) / 2 }; }, sel);
    if (again) Object.assign(at, again);
  }
} finally {
  await close();
}
