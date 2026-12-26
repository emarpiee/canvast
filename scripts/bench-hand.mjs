#!/usr/bin/env node
/**
 * The desktop app (dist-desktop) in a throwaway workspace and profile, for strokes painted by hand: each stroke is written as one line
 * (brush, size, how long the pen was down, frames, dropped frames, the worst frame, long tasks, how long after the pen went up it was
 * finished) and its CPU profile kept. Closing the window ends it.
 *
 *   node scripts/bench-hand.mjs [--bundle=<a .bundle to bring in>] [--out=<folder>]   (default: a new folder in the system's temp folder)
 */
import { _electron as electron } from "@playwright/test";
import { mkdirSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const opt = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
const root = resolve(opt("out") ?? join(tmpdir(), `canvast-hand-${stamp}`)), ws = join(root, "workspace"), ud = join(root, "profile"), out = join(root, "strokes");
mkdirSync(ws, { recursive: true });
mkdirSync(ud, { recursive: true });
mkdirSync(out, { recursive: true });
const log = join(root, "strokes.jsonl");
const BUNDLE = opt("bundle");

const app = await electron.launch({
  args: [resolve("dist-desktop"), `--workspace=${ws}`, `--user-data-dir=${ud}`],
  env: { ...process.env, CANVAST_HASH: "#debug", CANVAST_NO_OPEN: "1" },
  timeout: 600_000,
});
const page = await app.firstWindow({ timeout: 600_000 });
page.setDefaultTimeout(600_000);
await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined" && !document.querySelector(".boot-screen:not([hidden]), .startup-screen:not([hidden])"), null, { timeout: 600_000 });
const run = (id, o = {}) => page.evaluate(([i, x]) => window.__canvastDebug.runCommand(i, x, "test"), [id, o]);
await page.evaluate(() => (window.__canvastDebug.setSetting("ui.theme", "dark"), window.__canvastDebug.setSetting("ui.density", "compact")));
await run("go.painting");
await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 120_000 });
const gpu = await page.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"), e = g?.getExtension("WEBGL_debug_renderer_info"); return g ? (e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)) : "none"; });
console.log(`graphics card: ${gpu}; view: ${(await page.evaluate(() => window.__canvastDebug.painting().view))}`);

await page.waitForFunction(() => (window.__canvastDebug.painting()?.brushes ?? []).some((b) => b.id.startsWith("file:b)_")), null, { timeout: 120_000 }).catch(() => undefined);
// a bundle's brushes, brought in as a person does (Import brushes)
if (BUNDLE && existsSync(BUNDLE)) {
  try {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 15_000 }), page.getByTestId("painting-brushes").getByRole("button", { name: /Import brushes/ }).click()]);
    await chooser.setFiles(BUNDLE);
    console.log("the bundle's brushes brought in");
  } catch (e) {
    console.log(`could not bring in the bundle by itself (${String(e).slice(0, 80)}): use Import brushes in the Brushes panel and pick ${BUNDLE}`);
  }
}

// each stroke: the pen's press and lift seen in the page; frames and long tasks while it lasts; done when the painting counts it
await page.evaluate(() => {
  const w = window;
  w.__hs = null;
  const frames = (s) => { if (w.__hs !== s) return; s.f.push(performance.now()); requestAnimationFrame(() => frames(s)); };
  new PerformanceObserver((x) => { for (const e of x.getEntries()) w.__hs?.l.push([e.startTime, e.duration]); }).observe({ type: "longtask" });
  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !(e.target instanceof Element) || !e.target.closest(".pt-stage")) return;
    const st = w.__canvastDebug.painting();
    const s = { t0: performance.now(), up: 0, f: [], l: [], strokes: st.strokes, brush: st.brush, size: st.size, view: st.view, points: 0 };
    w.__hs = s;
    requestAnimationFrame(() => frames(s));
    (w.__hq ??= []).push({ start: true });
  }, true);
  document.addEventListener("pointermove", (e) => { if (w.__hs && !w.__hs.up) w.__hs.points += e.getCoalescedEvents?.().length || 1; }, true);
  document.addEventListener("pointerup", () => { if (w.__hs && !w.__hs.up) w.__hs.up = performance.now(); }, true);
  const watch = () => {
    const s = w.__hs;
    if (s && s.up && w.__canvastDebug.painting().strokes > s.strokes) {
      w.__hs = null;
      const now = performance.now(), gaps = s.f.slice(1).map((t, i) => t - s.f[i]).sort((a, b) => a - b);
      const lt = s.l.map(([t, d]) => [Math.round(t - s.t0), Math.round(d)]);
      (w.__hq ??= []).push({ brush: s.brush, size: Math.round(s.size), view: s.view, penDownMs: Math.round(s.up - s.t0), points: s.points, finishAfterUpMs: Math.round(now - s.up), frames: gaps.length, dropped: gaps.filter((g) => g > 33).length, worstFrameMs: Math.round(gaps.at(-1) ?? 0), longTasksMs: lt.reduce((a, [, d]) => a + d, 0), longest: lt.sort((a, b) => b[1] - a[1]).slice(0, 5) });
    }
    setTimeout(watch, 50);
  };
  watch();
});
// (the CPU profile of each stroke, when the browser lets it be taken: without it, the strokes are still timed)
const cdp = await Promise.race([page.context().newCDPSession(page).then(async (c) => (await c.send("Profiler.enable"), c)), new Promise((r) => setTimeout(() => r(null), 5000))]).catch(() => null);
console.log(cdp ? "CPU profiles: on" : "CPU profiles: off (the browser did not allow them)");
let n = 0, profiling = false;
const started = async () => {
  if (profiling || !cdp) return;
  profiling = true;
  await cdp.send("Profiler.start").catch(() => (profiling = false));
};
const done = async (r) => {
  n++;
  const name = `stroke-${String(n).padStart(3, "0")}`;
  if (profiling) {
    const { profile } = await cdp.send("Profiler.stop");
    profiling = false;
    writeFileSync(join(out, `${name}.cpuprofile`), JSON.stringify(profile));
  }
  appendFileSync(log, JSON.stringify({ n, ...r }) + "\n");
  console.log(`${name}: ${r.brush} ${r.size} px, pen down ${(r.penDownMs / 1000).toFixed(1)} s, finished ${(r.finishAfterUpMs / 1000).toFixed(1)} s after lift, dropped ${r.dropped}/${r.frames} frames, worst ${r.worstFrameMs} ms`);
};
let closed = false;
app.on("close", () => (closed = true));
(async () => {
  while (!closed) {
    const q = await page.evaluate(() => window.__hq?.splice(0) ?? []).catch(() => []);
    for (const e of q) await (e.start ? started() : done(e));
    await new Promise((r) => setTimeout(r, 200));
  }
})();
console.log(`workspace (throwaway): ${ws}\nready: paint by hand. Each stroke is written to ${log}. Close the window when done.`);
await new Promise((r) => app.on("close", r));
console.log("closed");
