// Panning a drawing with many long strokes, measured with real input (runs on GitHub: the `Bench pan` workflow). A scene of hatching
// (`hatch` in src/app/bench.ts) is panned by mouse drags with the Hand tool, at 60 moves a second and at 4 moves a frame (a fast mouse),
// while the page records each frame and Chrome records a CPU profile. Prints frames per second, frame times, the app's own draw times,
// and where the time went, at a whole zoom level and at a fraction of one (the functions with the most time of their own).
// Run from the repo root after `npm run build`: node scripts/bench-pan.mjs [strokes | file.canvast] [outDir] [--check]   (CANVAST_BUILD_DIR:
// the build, default dist). --check: the pan and zoom standard (scripts/lib/pan-zoom-budget.mjs, on the showcase): fails when a run is over it.
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PAN_ZOOM_BUDGET, overBudget } from "./lib/pan-zoom-budget.mjs";

const check = process.argv.includes("--check");
const args = process.argv.slice(2).filter((a) => a !== "--check");

// The scene: a number (that many generated hatching strokes), or a .canvast file (the showcase: its Powers of two canvas, at a bookmark).
const sceneArg = args[0] ?? "900";
const n = Number(sceneArg);
const BOOKMARK = process.env.BENCH_BOOKMARK ?? "1 · The Solar System";
const out = resolve(args[1] ?? "bench-pan");
mkdirSync(out, { recursive: true });
const url = pathToFileURL(resolve(process.env.CANVAST_BUILD_DIR ?? "dist", "canvast.html")).href + "#debug";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(url);
await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
const H = (fn, arg) => page.evaluate(fn, arg);
let loaded;
if (Number.isFinite(n)) loaded = await H((k) => window.__canvastDebug.benchLoad({ kind: "hatch", n: k }), n);
else {
  // the showcase imported as a person would, its canvas opened at a bookmark
  await page.getByTestId("save-status").click();
  await page.getByTestId("set-import-input").setInputFiles(resolve(sceneArg));
  await page.getByTestId("choose-ok").click();
  await page.getByTestId("confirm-ok").click();
  await page.getByTestId("toast").filter({ hasText: /Imported/ }).waitFor({ timeout: 120_000 });
  await page.keyboard.press("Escape");
  await page.getByTestId("workspace-nav").click();
  await page.getByTestId("workspace-menu").getByText("Powers of two", { exact: true }).click();
  if (await page.getByTestId("workspace-menu").isVisible()) await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Bookmarks panel", exact: true }).click();
  await page.getByRole("button", { name: `Go to ${BOOKMARK}` }).click();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Bookmarks panel", exact: true }).click();
  await H(() => document.activeElement?.blur());
  loaded = { objects: (await H(() => window.__canvastDebug.objects())).length, generateMs: 0 };
  console.log(`showcase at "${BOOKMARK}": ${loaded.objects} objects in view's canvas`);
}
// BENCH_ADJUST: adjustment shapes over the scene (B30), "kind:value" each, apart by commas ("blur:40,pixelate:30"): each an ellipse with
// no fill, drawn zoomed out so it covers four times the view, that adjusts what is under it.
for (const [i, spec] of (process.env.BENCH_ADJUST ?? "").split(",").filter(Boolean).entries()) {
  const [kind, value] = spec.split(":");
  await H(() => window.__canvastDebug.jump(-2));
  await H(() => window.__canvastDebug.nextFrame());
  await page.keyboard.press("u");
  if (i === 0) {
    await page.click('[data-shape-kind="ellipse"]');
    await page.locator('[data-paint="fill"]').click();
    await page.locator('.colour-pop [data-mode="none"]').click();
    await page.locator('[data-paint="fill"]').click();
  }
  await page.mouse.move(380 + i * 8, 60 + i * 8);
  await page.mouse.down();
  await page.mouse.move(800, 450, { steps: 4 });
  await page.mouse.move(1400 - i * 8, 860 - i * 8, { steps: 4 });
  await page.mouse.up();
  for (const [id, o] of [["adjust.setBackdrop", { on: true }], ["picture.setAdjust", { values: { [kind]: Number(value) } }]]) {
    const r = await H(([c, opts]) => window.__canvastDebug.runCommand(c, opts, "test"), [id, o]);
    if (!r.ok) throw new Error(`${id}: ${r.error}`);
  }
  await page.keyboard.press("Escape");
  await H(() => window.__canvastDebug.select([]));
  await H(() => window.__canvastDebug.jump(2));
  await H(() => window.__canvastDebug.nextFrame());
  console.log(`adjustment shape ${i + 1}: ${kind} ${value}`);
}
await H(() => window.__canvastDebug.setSetting("ui.info", "technical"));
await H(() => window.__canvastDebug.setTool("hand"));
await H(() => window.__canvastDebug.nextFrame());
await page.waitForTimeout(800);

const cdp = await page.context().newCDPSession(page);
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 200 });

let traced = false;
/** One pan: the pointer dragged across and back for `seconds`, `perFrame` moves each ~16 ms. */
async function pan(label, perFrame, seconds = 4, fraction = 0, input = null) {
  // The profiler (and a trace) start first: starting it stops the page for a moment (CpuProfiler::StartProfiling, ~0.5 s on a runner,
  // longer as the file grows), which counted as a frozen frame of the app when frames were counted already. Then a frame settles.
  // (PAN_TRACE=1: a Chromium trace of the first run, every thread: what the page waits on when no script runs)
  const tracing = process.env.PAN_TRACE === "1" && !traced;
  if (tracing) {
    traced = true;
    await browser.startTracing(page, { path: resolve(out, `${label}.trace.json`), categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "disabled-by-default-devtools.timeline.frame", "toplevel", "blink", "cc", "gpu", "viz", "v8", "disabled-by-default-v8.gc", "benchmark", "rail"] });
  }
  await cdp.send("Profiler.start");
  await H(() => window.__canvastDebug.nextFrame());
  await H(() => {
    // (one counter of frames at a time: the last run's stops)
    window.__panRun = (window.__panRun ?? 0) + 1;
    const run = window.__panRun;
    window.__panFrames = [];
    const tick = (t) => {
      if (window.__panRun !== run) return;
      window.__panFrames.push(t);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.__canvastDebug.resetFrameTimes();
  });
  await page.mouse.move(720, 450);
  const steps = Math.round(seconds * 60);
  if (input) await input(steps);
  else await page.mouse.down();
  for (let i = 0; !input && i < steps; i++) {
    const phase = Math.sin((i / steps) * Math.PI * 2);
    // (fraction: the pointer between whole pixels, as Wayland and scaled screens report it)
    for (let k = 0; k < perFrame; k++) await page.mouse.move(720 + phase * 500 + k + (fraction ? ((i * 7 + k) % 10) * fraction : 0), 450 + Math.cos((i / steps) * Math.PI * 4) * 200 + (fraction ? ((i * 3 + k) % 10) * fraction : 0));
    await page.waitForTimeout(16);
  }
  if (!input) await page.mouse.up();
  const { profile } = await cdp.send("Profiler.stop");
  if (tracing) await browser.stopTracing();
  const frames = await H(() => window.__panFrames.slice());
  const draws = await H(() => window.__canvastDebug.frameTimes());
  writeFileSync(resolve(out, `${label}.cpuprofile`), JSON.stringify(profile));
  // frame intervals
  const gaps = frames.slice(1).map((t, i) => t - frames[i]);
  { const w = gaps.indexOf(Math.max(...gaps)); console.log(`   (${label}: worst gap ${Math.round(gaps[w] ?? 0)} ms after frame ${w} of ${gaps.length}, ${Math.round((frames[w] ?? 0) - (frames[0] ?? 0))} ms into the run; rAF time ${Math.round(frames[w] ?? 0)})`); }
  const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0; };
  // self time by function
  const byId = new Map(profile.nodes.map((nd) => [nd.id, nd]));
  const self = new Map();
  const dt = (profile.endTime - profile.startTime) / 1000 / Math.max(1, profile.samples.length);
  for (const id of profile.samples) {
    const nd = byId.get(id);
    const f = nd.callFrame;
    const key = `${f.functionName || "(anonymous)"} ${f.url ? f.url.split("/").pop() : ""}:${f.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + dt);
  }
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, ms]) => ({ fn: k, ms: Math.round(ms), share: `${((ms / total) * 100).toFixed(1)}%` }));
  const r = {
    label, moves_per_frame: perFrame, frames: frames.length, fps: Math.round((frames.length / seconds) * 10) / 10,
    frame_ms: { p50: Math.round(pct(gaps, 50)), p95: Math.round(pct(gaps, 95)), worst: Math.round(Math.max(0, ...gaps)) },
    draw_ms: { p50: Math.round(pct(draws, 50) * 10) / 10, p95: Math.round(pct(draws, 95) * 10) / 10, worst: Math.round(Math.max(0, ...draws)) },
    profile_ms: Math.round(total), top,
  };
  console.log(`\n== ${label}: ${r.fps} FPS, frame p50 ${r.frame_ms.p50} ms p95 ${r.frame_ms.p95} ms worst ${r.frame_ms.worst} ms; draw p50 ${r.draw_ms.p50} p95 ${r.draw_ms.p95} worst ${r.draw_ms.worst} ms`);
  for (const x of top) console.log(`  ${x.share.padStart(6)}  ${String(x.ms).padStart(5)} ms  ${x.fn}`);
  return r;
}

// At a whole zoom level, then at a fraction of one (as after a wheel zoom: 2^-0.3), where a pan is not a whole number of device pixels.
const runs = [await pan("zoom-whole-60hz", 1), await pan("zoom-whole-fast-mouse", 4), await pan("zoom-whole-subpixel-pointer", 1, 4, 0.037)];
await H(() => window.__canvastDebug.jump(-0.3));
await H(() => window.__canvastDebug.nextFrame());
await page.waitForTimeout(800);
console.log(`\n(zoom now ${JSON.stringify(await H(() => window.__canvastDebug.camera()))})`);
runs.push(await pan("zoom-fraction-60hz", 1), await pan("zoom-fraction-fast-mouse", 4));
// Zooming with the wheel: in and out over two levels, a notch a frame (slow) and four a frame (a fast wheel or a touchpad).
const wheel = (perFrame) => async (steps) => {
  for (let i = 0; i < steps; i++) {
    const dir = Math.floor((i / steps) * 4) % 2 === 0 ? -1 : 1; // (in, out, in, out)
    for (let k = 0; k < perFrame; k++) await page.mouse.wheel(0, dir * 40);
    await page.waitForTimeout(16);
  }
};
runs.push(await pan("wheel-zoom-slow", 1, 4, 0, wheel(1)), await pan("wheel-zoom-fast", 4, 4, 0, wheel(4)));
// (for the log, outside the standard: the same slow wheel with the Select tool, the pointer resting on what is under it, then with
// everything selected: what the outline of a hovered thing and a selection's frame, bars and chips cost a zoom, B55)
await H(() => window.__canvastDebug.setTool("select"));
runs.push(await pan("wheel-zoom-hovered", 1, 4, 0, wheel(1)));
await page.keyboard.press("Control+a");
await H(() => window.__canvastDebug.nextFrame());
console.log(`(selected: ${(await H(() => window.__canvastDebug.selection())).length})`);
runs.push(await pan("wheel-zoom-selected", 1, 4, 0, wheel(1)));
const results = { strokes: loaded.objects, generateMs: loaded.generateMs, runs };
writeFileSync(resolve(out, "results.json"), JSON.stringify(results, null, 2));
await browser.close();
if (check) {
  const over = overBudget(runs);
  console.log(`\n== The pan and zoom standard (${Object.keys(PAN_ZOOM_BUDGET).length} runs): ${over.length ? "FAILED" : "passed"}`);
  for (const line of over) console.log(`  over: ${line}`);
  if (over.length) {
    console.log("A change made the canvas view slower to pan or zoom: fix it (the budget is never loosened; a time over it once is run again first).");
    process.exit(1);
  }
}
