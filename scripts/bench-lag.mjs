// Painting and hovering: CPU of the desktop build (CANVAST_DESKTOP_DIR), per kind of process (% of one core), and the frames.
// Painting cases: a soft brush dragged at hand speed (a move every 8 ms of real time, a fixed 2 s path, five strokes): frame gaps,
// pen-up, CPU while painting and at rest. Hover cases: the pointer moved without a button for 6 s over the painting or outside it
// (the stage round the painting), with the brush's outline shown.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { openApp } from "./lib/bench-app.mjs";

const LABEL = process.env.LABEL ?? "";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** The app's processes: CPU seconds so far by kind (browser, renderer, gpu, utility), and memory. */
const procs = () => {
  const cpu = { all: 0 };
  let kb = 0;
  for (const p of readdirSync("/proc").filter((n) => /^\d+$/.test(n))) {
    try {
      const cmd = readFileSync(`/proc/${p}/cmdline`, "utf8");
      if (!cmd.includes("electron/dist/electron")) continue;
      const kind = /--type=([a-z-]+)/.exec(cmd)?.[1] ?? "browser";
      const s = readFileSync(`/proc/${p}/stat`, "utf8"), f = s.slice(s.lastIndexOf(")") + 2).split(" ");
      const c = (Number(f[11]) + Number(f[12])) / 100;
      cpu.all += c;
      cpu[kind] = (cpu[kind] ?? 0) + c;
      kb += Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${p}/smaps_rollup`, "utf8"))?.[1] ?? 0);
    } catch {}
  }
  return { cpu, mb: Math.round(kb / 1024) };
};
const pct = (a, b, secs) => Object.fromEntries(Object.keys(b.cpu).map((k) => [k, Math.round((((b.cpu[k] ?? 0) - (a.cpu[k] ?? 0)) / secs) * 100)]));

const W = 2480, H = 3508;
/** The box of paint the mixed painting's worked layer holds (the painting's px). */
const BOX = { x0: 700, y0: 1000, x1: 1780, y1: 2500 };
const CASES = [
  { name: "paint soft 13 px", size: 13 },
  { name: "paint soft 300 px", size: 300 },
  { name: "paint soft 1000 px", size: 1000 },
  { name: "hover over 1 px", size: 1, hover: "over" },
  { name: "hover over 300 px", size: 300, hover: "over" },
  { name: "hover over 1000 px", size: 1000, hover: "over" },
  { name: "hover outside 300 px", size: 300, hover: "outside" },
  { name: "hover over, no outline", size: 300, hover: "over", outline: "none" },
  { name: "hover off the stage", size: 300, hover: "off" },
  // (the app left alone, and the pointer moved over each part of it in turn, as a person moves it about; nothing pressed. Measured
  // without the bench's own frame counter, which would draw a frame every frame)
  { name: "idle, no movement", size: 300, idle: true },
  { name: "area: hover the painting", size: 300, area: ".pt-stage" },
  { name: "area: hover the toolbox", size: 300, area: ".pt-toolbox" },
  { name: "area: hover the docked panels", size: 300, area: ".pt-panel" },
  { name: "area: hover the top bar", size: 300, area: ".pt-bar" },
  { name: "area: hover the tool options bar", size: 300, area: ".pt-optbar" },
  { name: "area: hover the status bar", size: 300, area: ".pt-status" },
  // (the least a page can cost here: the same window with an empty page, hovered the same way)
  { name: "area: hover an empty page (the floor)", size: 300, area: "body", blank: true },
  { name: "undo and redo after 5 strokes", size: 300, undo: true },
  { name: "undo and redo, 32 layers", size: 300, undo: true, layers: 32 },
  { name: "undo and redo, 32 painted layers, 300 px", size: 300, undo: true, layers: 32, full: true },
  { name: "undo and redo, 32 painted layers, 1000 px", size: 1000, undo: true, layers: 32, full: true },
  { name: "transform drag", size: 300, transform: true },
  // (a painting as a person's: 32 layers of every kind, adjustment (filter) layers, clipped ones, hidden ones, ones blended, and pixel layers
  // full of paint; each case below on it)
  { name: "mixed layers: undo and redo, 300 px", size: 300, undo: true, layers: 32, mixed: true },
  { name: "mixed layers: undo and redo, 1000 px", size: 1000, undo: true, layers: 32, mixed: true },
  { name: "mixed layers: paint soft 300 px", size: 300, layers: 32, mixed: true },
  ...[
    ["free, move", "free", "middle"], ["free, scale by a corner", "free", "corner"], ["free, rotate", "free", "outside"], ["free, shear by a side", "free", "side"],
    ["perspective, a corner", "perspective", "corner"], ["warp, a point", "warp", "middle"], ["cage, a point", "cage", "cage"],
    ["liquify, move brush", "liquify", "brush"], ["mesh, a node", "mesh", "corner"],
  ].map(([n, tmode, grab]) => ({ name: `mixed layers: transform ${n}`, size: 300, transform: true, tmode, grab, layers: 32, mixed: true })),
];
const PROF = process.env.PROF === "1", TRACE = process.env.TRACE === "1";
const ONLY = process.env.CASES_ONLY ? new RegExp(process.env.CASES_ONLY, "i") : null;

for (const c of CASES.filter((k) => !ONLY || ONLY.test(k.name))) {
  const { page, close } = await openApp("desktop");
  try {
    const run = async (id, options = {}) => {
      const r = await page.evaluate(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, options]);
      if (!r?.ok) throw new Error(`the command ${id}: ${r?.error ?? ""}`);
    };
    const state = () => page.evaluate(() => window.__canvastDebug.painting());
    /** Layers of every kind, as a person's painting has: pixel layers full of paint (some blended), adjustment layers, clipped and hidden
     *  ones; then a pixel layer in the middle holding a box (the one painted on and transformed), picked. */
    const mixedLayers = async (count) => {
      const filters = [{ id: "levels", values: {} }, { id: "hsvadjustment", values: {} }, { id: "brightnesscontrast", values: {} }, { id: "colorbalance", values: {} }];
      for (let i = 1; i < count; i++) {
        const x = (i * 197) % (W - 600), y = (i * 331) % (H - 600);
        if (i % 8 === 4) {
          await run("painting.layerKind", { kind: "filter", filter: filters[(i >> 3) % filters.length] }).catch(() => run("painting.layerKind", { kind: "filter", filter: filters[0] }));
          continue;
        }
        await run("painting.layerNew");
        await run("painting.opacity", { value: i % 3 ? 0.6 : 1 });
        await run("painting.select", { shape: { kind: "rect", x: x / 4, y: y / 4, w: W * (0.5 + (i % 4) * 0.1), h: H * (0.5 + (i % 3) * 0.12) } });
        await run("painting.fill", { colour: ["#c03030", "#30a040", "#3050c0", "#d0a020"][i % 4], opacity: true });
        await run("painting.selectNone");
        if (i % 8 === 2) await run("painting.layerSet", { inherit: true });
        if (i % 8 === 6) await run("painting.layerSet", { visible: false });
        if (i % 8 === 7) await run("painting.layerSet", { blend: ["multiply", "screen", "overlay", "color-dodge"][(i >> 3) % 4] }).catch(() => {});
        if (i === Math.floor(count / 2)) {
          // (the layer worked on: a box of paint over the middle of the page)
          await run("painting.layerNew");
          await run("painting.opacity", { value: 1 });
          await run("painting.select", { shape: { kind: "rect", x: BOX.x0, y: BOX.y0, w: BOX.x1 - BOX.x0, h: BOX.y1 - BOX.y0 } });
          await run("painting.fill", { colour: "#208080" });
          await run("painting.selectNone");
          worked = (await state()).active;
        }
      }
      await run("painting.opacity", { value: 1 });
      if (worked) await run("painting.layerPick", { layer: worked }).catch(() => {});
      const st = await state();
      console.log("LAYERS", JSON.stringify({ n: st.layers?.length, active: st.active, kinds: (st.layers ?? []).map((l) => `${l.kind ?? "paint"}${l.visible === false ? "-hidden" : ""}${l.inherit ? "-clipped" : ""}`).join(" ") }));
      await wait(3000);
    };
    let worked = null;
    /** A point of the painting on the screen (the view upright, as the bench leaves it). */
    const screenOf = async (x, y) => {
      const s = await state(), r = await page.locator(".pt-stage").boundingBox();
      const dpr = await page.evaluate(() => window.devicePixelRatio || 1), mx = Math.round((r.width / 2) * dpr) / dpr, my = Math.round((r.height / 2) * dpr) / dpr;
      return { x: r.x + mx + (x - s.pose.cx) * s.pose.zoom, y: r.y + my + (y - s.pose.cy) * s.pose.zoom };
    };
    await run("go.painting");
    // (a build that opens on the start page, no painting open: one made, as a person does)
    await wait(2000);
    if (!(await page.evaluate(() => window.__canvastDebug.painting()?.open))) await run("painting.new", { width: 64, height: 64 });
    await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
    await run("painting.new", { width: W, height: H });
    await run("painting.smoothing", { type: "none" }).catch(() => {});
    await run("painting.colour", { hex: "#3060c0" });
    await run("painting.opacity", { value: 1 });
    await run("painting.fit").catch(() => {});
    await run("painting.brush", { id: "round-soft" });
    await run("painting.size", { px: c.size });
    if (c.outline) await run("settings.set", { key: "painting.outlineShape", value: c.outline });
    await wait(5000);
    const box = await page.locator(".pt-stage").boundingBox();
    const still = !!(c.idle || c.area);
    if (!still)
      await page.evaluate(() => {
        const w = window, f = [];
        w.__f = f;
        const tick = (t) => { if (w.__f !== f) return; f.push(t); requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      });
    else
      // (who asks for frames and timers from now on, by the line that asks: what keeps the app working while nothing changes)
      await page.evaluate(() => {
        const w = window, calls = new Map();
        const note = (kind) => {
          const at = ((new Error().stack ?? "").split("\n")[3] ?? "?").trim().replace(/\(?(file|app):\/\/[^)]*\/([^/)]+)\)?/, "$2").slice(0, 120);
          calls.set(`${kind} ${at}`, (calls.get(`${kind} ${at}`) ?? 0) + 1);
        };
        w.__calls = calls;
        const raf = w.requestAnimationFrame.bind(w), st = w.setTimeout.bind(w), si = w.setInterval.bind(w);
        w.requestAnimationFrame = (f) => (note("frame"), raf(f));
        w.setTimeout = (f, ms, ...a) => (note(`timeout ${Math.round(ms ?? 0)}ms`), st(f, ms, ...a));
        w.setInterval = (f, ms, ...a) => (note(`interval ${Math.round(ms ?? 0)}ms`), si(f, ms, ...a));
      });
    const perf = still ? await page.context().newCDPSession(page) : null;
    if (perf) await perf.send("Performance.enable");
    const metrics = async () => Object.fromEntries((await perf.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
    if (c.blank) {
      await page.evaluate(() => {
        for (const a of document.getAnimations()) a.cancel();
        document.documentElement.innerHTML = "<head><style>html,body{margin:0;height:100%;background:#222}</style></head><body></body>";
      });
      await wait(1000);
    }
    // (the browser's own work, by kind: hit tests, styles, layout, paint, compositing, raster; from its timeline)
    const traced = [];
    if (perf && TRACE) {
      perf.on("Tracing.dataCollected", (e) => traced.push(...e.value));
      await perf.send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.invalidationTracking,blink,cc,gpu,viz,input", options: "record-as-much-as-possible" }).catch(() => {});
    }
    const animations = perf ? await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => `${a.animationName ?? a.constructor.name} on ${a.effect?.target?.className || a.effect?.target?.tagName || "?"}`).slice(0, 10)) : [];
    const m0 = perf ? await metrics() : null;
    const cdp = PROF ? await page.context().newCDPSession(page) : null;
    if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 200 }); await cdp.send("Profiler.start"); }
    let extra = {};
    const a = procs(), t0 = Date.now();
    if (c.idle) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await wait(6000);
      extra = { moves: 0 };
    } else if (c.area) {
      // (a slow figure of eight over the part, as a hand moves about: about 120 moves a second)
      const r = await page.locator(c.area).first().boundingBox();
      if (!r) throw new Error(`no ${c.area} shown`);
      let moves = 0;
      for (let ms = 0; ms < 6000; ms = Date.now() - t0) {
        const t = (ms / 3000) * Math.PI * 2;
        await page.mouse.move(r.x + r.width * (0.5 + 0.4 * Math.sin(t)), r.y + r.height * (0.5 + 0.4 * Math.sin(2 * t)));
        moves++;
        await wait(8);
      }
      extra = { moves, area: c.area, box: [Math.round(r.width), Math.round(r.height)] };
    } else if (c.hover) {
      // (the painting fitted in the middle of the stage: over it, a circle round its middle; outside it, along the stage's left edge)
      const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      let moves = 0;
      for (let ms = 0; ms < 6000; ms = Date.now() - t0) {
        const t = (ms / 2000) * Math.PI * 2;
        if (c.hover === "over") await page.mouse.move(cx + box.width * 0.1 * Math.cos(t), cy + box.height * 0.2 * Math.sin(t));
        else if (c.hover === "outside") await page.mouse.move(box.x + 12 + 6 * Math.cos(t), cy + box.height * 0.4 * Math.sin(t));
        else await page.mouse.move((box.x > 60 ? box.x - 30 : Math.min(1590, box.x + box.width + 30)) + 6 * Math.cos(t), cy + box.height * 0.3 * Math.sin(t));
        moves++;
        await wait(8);
      }
      extra = { moves };
    } else if (c.undo || c.transform) {
      // (a painting of many layers, as a person's A4 one: each holding a filled box somewhere; the strokes then on one in the middle)
      if (c.layers && c.mixed) await mixedLayers(c.layers);
      else if (c.layers) {
        for (let i = 1; i < c.layers; i++) {
          await run("painting.layerNew");
          const x = (i * 197) % (W - 600), y = (i * 331) % (H - 600);
          // (full: most of the painting on every layer, half see-through, so each layer shows and must be drawn)
          if (c.full) await run("painting.opacity", { value: 0.5 });
          await run("painting.select", { shape: c.full ? { kind: "rect", x: x / 4, y: y / 4, w: W * 0.75, h: H * 0.75 } : { kind: "rect", x, y, w: 400 + (i % 5) * 80, h: 300 + (i % 7) * 60 } });
          await run("painting.fill", { colour: ["#c03030", "#30a040", "#3050c0", "#d0a020"][i % 4], ...(c.full ? { opacity: true } : {}) });
          await run("painting.selectNone");
        }
        if (c.full) await run("painting.opacity", { value: 1 });
        const st = await state();
        const mid = st.layers?.[Math.floor(st.layers.length / 2)]?.id;
        if (mid) await run("painting.layerPick", { layer: mid }).catch(() => {});
        await wait(2000);
      }
      // (five strokes first, not timed; then each undo and redo a second apart, or the Transform tool dragged by its corner for 4 s)
      const n0 = (await state()).strokes, cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      for (let s = 0; s < (c.tmode ? 0 : 5); s++) {
        await page.mouse.move(cx - 150, cy - 200 + s * 80);
        await page.mouse.down();
        for (let k = 0; k <= 60; k++) { await page.mouse.move(cx - 150 + k * 5, cy - 200 + s * 80 + 30 * Math.sin(k / 6)); await wait(8); }
        await page.mouse.up();
        await page.waitForFunction((n) => window.__canvastDebug.painting().strokes >= n, n0 + s + 1, { timeout: 120000 });
      }
      await wait(2000);
      const g0 = await page.evaluate(() => window.__f.length);
      const stepMs = [];
      // (the profile of the timed part alone, not of making the painting)
      if (cdp) (await cdp.send("Profiler.stop"), await cdp.send("Profiler.start"));
      const a2 = procs(), t2 = Date.now();
      if (c.undo) {
        for (const id of ["painting.undo", "painting.undo", "painting.undo", "painting.undo", "painting.undo", "painting.redo", "painting.redo", "painting.redo", "painting.redo", "painting.redo"]) {
          const s0 = Date.now();
          await run(id);
          // (until two frames have been shown after it: what the person waits for)
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          stepMs.push(Date.now() - s0);
          await wait(1000);
        }
      } else {
        await run("painting.tool", { tool: "transform" });
        await wait(1500);
        let hx = cx + 150, hy = cy, rx = 120, ry = 80;
        if (c.tmode) {
          // (each mode of the Transform tool on its own, its own handle dragged: what the person drags)
          await run("painting.transformOptions", { mode: c.tmode });
          await wait(1500);
          const mid = { x: (BOX.x0 + BOX.x1) / 2, y: (BOX.y0 + BOX.y1) / 2 };
          let at = mid;
          if (c.grab === "corner") at = { x: BOX.x1, y: BOX.y1 };
          else if (c.grab === "side") at = { x: BOX.x1, y: mid.y };
          else if (c.grab === "outside") at = { x: BOX.x1 + 120, y: BOX.y1 + 120 };
          else if (c.grab === "cage") {
            // (a cage of four points just inside the box, then bent by its last point)
            for (const q of [[BOX.x0 + 40, BOX.y0 + 40], [BOX.x1 - 40, BOX.y0 + 40], [BOX.x1 - 40, BOX.y1 - 40], [BOX.x0 + 40, BOX.y1 - 40]]) {
              const s = await screenOf(q[0], q[1]);
              await page.mouse.click(s.x, s.y);
              await wait(200);
            }
            await run("painting.transformOptions", { cageEdit: false });
            await wait(800);
            at = { x: BOX.x0 + 40, y: BOX.y1 - 40 };
          } else if (c.grab === "brush") await run("painting.transformOptions", { size: 300 });
          const s = await screenOf(at.x, at.y);
          (hx = s.x), (hy = s.y);
          if (c.grab === "brush") (rx = 160), (ry = 160);
          console.log("GRAB", JSON.stringify({ mode: c.tmode, grab: c.grab, at, screen: s }));
        }
        await page.mouse.move(hx, hy);
        await page.mouse.down();
        const s0 = Date.now();
        for (let ms = 0; ms < 4000; ms = Date.now() - s0) { await page.mouse.move(hx + rx * Math.sin(ms / 600), hy + ry * Math.cos(ms / 700)); await wait(8); }
        await page.mouse.up();
        await wait(1000);
      }
      const b2 = procs(), secs2 = (Date.now() - t2) / 1000;
      const ff = await page.evaluate((i) => window.__f.slice(i), g0);
      const gg = ff.slice(1).map((t, i) => t - ff[i]).sort((x, y) => x - y);
      extra = { stepMs, ...(c.tmode ? { mode: c.tmode } : {}), longestFrame: Math.round(gg.at(-1) ?? 0), over100: gg.filter((g) => g > 100).length, cpuSteps: pct(a2, b2, secs2).all };
    } else {
      if (c.mixed) await mixedLayers(c.layers);
      if (cdp && c.mixed) (await cdp.send("Profiler.stop"), await cdp.send("Profiler.start"));
      const before = (await state()).strokes;
      let up = 0, moves = 0;
      for (let s = 0; s < 5; s++) {
        const cx = box.x + box.width / 2 + (s - 2) * 25, cy = box.y + box.height / 2 + (s - 2) * 15;
        const rx = box.width * 0.12, ry = box.height * 0.3;
        await page.mouse.move(cx + rx, cy);
        await page.mouse.down();
        const start = Date.now();
        for (let ms = 0; ms < 2000; ms = Date.now() - start) {
          const t = (ms / 2000) * Math.PI * 4;
          await page.mouse.move(cx + rx * Math.cos(t) * (0.6 + 0.4 * Math.sin(t * 3)), cy + ry * Math.sin(t));
          moves++;
          await wait(8);
        }
        const u = Date.now();
        await page.mouse.up();
        await page.waitForFunction((n) => window.__canvastDebug.painting().strokes >= n, before + s + 1, { timeout: 120000 });
        up = Math.max(up, Date.now() - u);
        await wait(300);
      }
      extra = { moves, penUpMs: up };
    }
    const b = procs(), secs = (Date.now() - t0) / 1000;
    if (cdp) writeFileSync(`${LABEL}-${c.name.replace(/[^a-z0-9]+/gi, "-")}.cpuprofile`, JSON.stringify((await cdp.send("Profiler.stop")).profile));
    if (perf) {
      // (what the page did in that time: script, styles worked out again, layout, and who asked for frames and timers)
      const m1 = await metrics(), d = (k) => +((m1[k] ?? 0) - (m0[k] ?? 0)).toFixed(3);
      const calls = await page.evaluate(() => [...window.__calls].sort((a, b) => b[1] - a[1]).slice(0, 12));
      if (TRACE) {
        const done = new Promise((r) => perf.once("Tracing.tracingComplete", r));
        await perf.send("Tracing.end").catch(() => {});
        await Promise.race([done, wait(15000)]);
      }
      const by = new Map();
      for (const e of traced) if (e.ph === "X" && e.dur) { const k = e.name; const v = by.get(k) ?? [0, 0]; v[0]++; v[1] += e.dur / 1000; by.set(k, v); }
      // (what made the page work out its styles or paint again, by kind, reason and element)
      const why = new Map();
      for (const e of traced) if (/InvalidationTracking/.test(e.name)) { const d = e.args?.data ?? {}; const k = `${e.name.replace("InvalidationTracking", "")} ${d.reason ?? d.invalidatedSelectorId ?? ""} ${(d.nodeName ?? "").slice(0, 70)}`; why.set(k, (why.get(k) ?? 0) + 1); }
      extra = { ...extra, invalidations: [...why].sort((a, b) => b[1] - a[1]).slice(0, 16) };
      const browserWork = [...by].sort((a, b) => b[1][1] - a[1][1]).slice(0, 14).map(([k, [n, ms]]) => `${k} ×${n} ${Math.round(ms)}ms`);
      extra = { ...extra, animations, browserWork, page: { taskS: d("TaskDuration"), scriptS: d("ScriptDuration"), styleS: d("RecalcStyleDuration"), styles: d("RecalcStyleCount"), layoutS: d("LayoutDuration"), layouts: d("LayoutCount") }, calls };
    }
    const f = (await page.evaluate(() => { const w = window, r = w.__f; w.__f = null; return r; })) ?? [];
    const gaps = f.slice(1).map((t, i) => t - f[i]).sort((x, y) => x - y);
    const q = (p) => +(gaps[Math.min(gaps.length - 1, Math.floor(p * gaps.length))] ?? NaN).toFixed(1);
    await page.mouse.move(box.x + box.width + 50, box.y + box.height + 50).catch(() => {});
    await wait(3000);
    const i0 = procs();
    await wait(8000);
    const i1 = procs();
    console.log((PROF ? "PROFILED " : TRACE ? "TRACED " : "RESULT ") + JSON.stringify({
      v: LABEL, case: c.name, view: c.blank ? "blank" : (await state()).view, ...extra, median: q(0.5), p95: q(0.95), worst: q(1), over33: gaps.filter((g) => g > 33).length,
      cpu: pct(a, b, secs).all, cpuBy: pct(a, b, secs), restCpu: pct(i0, i1, 8).all, mb: i1.mb,
    }));
  } catch (e) {
    console.log("FAILED", LABEL, c.name, String(e).slice(0, 300));
  } finally {
    await close();
  }
}
