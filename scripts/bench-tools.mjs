// The painting tools other than brushes, dragged with real input at hand speed on an A4 painting at 300 dpi of many mixed layers (paint
// layers normal, multiply, faded, inherit alpha (clipped), hidden, in a group; filter layers; a fill layer; a vector layer; layers with a
// filter mask and a transparency mask): the Move tool (a layer, a selection), the Transform tool in each of its six modes, the Filter
// window changing a value (a colour filter and a blur), a stroke on a layer under filter masks, and undo, redo and Clear under a filter
// layer of each kind (or a filter mask, a masked one, one in a group). Prints, for each case, the frames
// while dragging (median, p95, worst, over 100 ms), the time from the pen-up (or OK) until the result is kept, and the steps' times.
// Run from the repo root: node scripts/bench-tools.mjs [desktop | canvast-x.AppImage]; CASES: a regular expression of the cases to run.
import { writeFileSync } from "node:fs";
import { openApp } from "./lib/bench-app.mjs";

const LABEL = process.env.LABEL ?? "head";
const W = Number(process.env.W ?? 2480), H = Number(process.env.H ?? 3508), LAYERS = Number(process.env.LAYERS ?? 32);
const ONLY = process.env.CASES ? new RegExp(process.env.CASES, "i") : null;
const ZOOMS = (process.env.ZOOMS ?? "fit").split(",");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** The box of paint the worked layer holds (the painting's px). */
const BOX = { x0: 700, y0: 1000, x1: 1780, y1: 2500 };
const CASES = [
  { name: "move: a layer", tool: "move", grab: "middle" },
  { name: "move: a selection", tool: "move", grab: "middle", select: true },
  ...[
    ["free, move", "free", "middle"], ["free, scale by a corner", "free", "corner"], ["free, rotate", "free", "outside"],
    ["perspective, a corner", "perspective", "corner"], ["warp, a point", "warp", "middle"], ["cage, a point", "cage", "cage"],
    ["liquify, move brush", "liquify", "brush"], ["mesh, a node", "mesh", "corner"],
  ].map(([n, mode, grab]) => ({ name: `transform: ${n}`, tool: "transform", mode, grab })),
  { name: "filter window: hsv adjustment", filter: "hsvadjustment" },
  { name: "filter window: gaussian blur", filter: "gaussian blur" },
  { name: "stroke under filter masks, 300 px", stroke: 300 },
  // (undo, redo and Clear on the worked layer with a filter layer of each kind over it, each one measured on its own against the
  // painting's own layers alone: "none")
  ...[
    ["none", null], ["levels", { id: "levels", values: { inBlack: 20, gamma: 1.3, inWhite: 235 } }], ["invert", { id: "invert", values: {} }],
    ["desaturate", { id: "desaturate", values: { type: "1" } }], ["hsv adjustment", { id: "hsvadjustment", values: { h: 30, s: 10 } }],
    ["colour balance", { id: "colorbalance", values: { cyan_red_midtones: 30, yellow_blue_shadows: -20 } }],
    ["gaussian blur", { id: "gaussian blur", values: { horizRadius: 8, vertRadius: 8 } }], ["auto contrast", { id: "autocontrast", values: {} }],
  ].map(([n, f]) => ({ name: `undo over: ${n}`, over: f })),
  { name: "undo over: levels, masked", over: { id: "levels", values: { inBlack: 20, gamma: 1.3, inWhite: 235 } }, masked: true },
  { name: "undo over: levels filter mask", over: { id: "levels", values: { inBlack: 20, gamma: 1.3, inWhite: 235 } }, fmask: true },
  { name: "undo over: levels, in a group", over: { id: "levels", values: { inBlack: 20, gamma: 1.3, inWhite: 235 } }, group: true },
];
const { page, close } = await openApp(process.argv[2]);
const run = async (id, options = {}) => {
  const r = await page.evaluate(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, options]);
  if (!r?.ok) throw new Error(`the command ${id}: ${r?.error ?? ""}`);
};
const state = () => page.evaluate(() => window.__canvastDebug.painting());
const frames2 = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const startFrames = () => page.evaluate(() => { const w = window, f = []; w.__f = f; const tick = (t) => { if (w.__f !== f) return; f.push(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
const stopFrames = async () => {
  const f = (await page.evaluate(() => { const w = window, r = w.__f; w.__f = null; return r; })) ?? [];
  const g = f.slice(1).map((t, i) => t - f[i]).sort((a, b) => a - b), q = (p) => Math.round(g[Math.min(g.length - 1, Math.floor(p * g.length))] ?? 0);
  return { frames: g.length, median: q(0.5), p95: q(0.95), worst: Math.round(g.at(-1) ?? 0), over100: g.filter((x) => x > 100).length };
};
let worked = null, inGroup = null;
try {
  await run("go.painting");
  await page.getByTestId("painting-view").waitFor({ timeout: 60000 });
  await run("painting.new", { width: W, height: H });
  await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
  await run("painting.smoothing", { type: "none" }).catch(() => {});
  await run("painting.opacity", { value: 1 });
  // (the painting: many layers, each painted over a part, of every kind a real painting has)
  const filters = [{ id: "levels", values: {} }, { id: "hsvadjustment", values: {} }, { id: "colorbalance", values: {} }];
  for (let k = 1; k < LAYERS; k++) {
    if (k === Math.floor(LAYERS * 0.7)) await run("painting.layerGroupNew");
    if (k % 8 === 4) {
      await run("painting.layerKind", { kind: "filter", filter: filters[(k >> 3) % filters.length] });
      continue;
    }
    if (k === 5) { await run("painting.layerKind", { kind: "fill", fill: "#e8e0d0" }); await run("painting.layerSet", { opacity: 0.3 }); continue; }
    if (k === 9) { await run("painting.vectorLayerNew"); continue; }
    await run("painting.layerNew");
    await run("painting.colour", { hex: ["#c03030", "#30a040", "#3050c0", "#d0a020"][k % 4] });
    const x = Math.round(((k * 37) % 50) / 100 * W), y = Math.round(((k * 53) % 50) / 100 * H);
    await run("painting.select", { shape: { kind: k % 3 ? "rect" : "ellipse", x, y, w: Math.round(W * 0.5), h: Math.round(H * 0.5) } });
    await run("painting.fill");
    await run("painting.selectNone");
    if (!inGroup && k > Math.floor(LAYERS * 0.7)) inGroup = (await state()).active;
    const kind = k % 8;
    if (kind === 1) await run("painting.layerSet", { blend: "multiply", opacity: 0.8 });
    else if (kind === 2) await run("painting.layerSet", { inherit: true });
    else if (kind === 3) await run("painting.layerSet", { visible: false });
    else if (kind === 6) await run("painting.maskNew", { mask: "filter", filter: { id: "gaussian blur", values: { horizRadius: 6, vertRadius: 6 } } });
    else if (kind === 7) await run("painting.maskNew", { mask: "transparency" });
    else await run("painting.layerSet", { opacity: 0.7 });
    if (k === Math.floor(LAYERS / 2)) {
      // (the layer worked on: a box of paint over the middle of the page)
      await run("painting.layerNew");
      await run("painting.colour", { hex: "#208080" });
      await run("painting.select", { shape: { kind: "rect", x: BOX.x0, y: BOX.y0, w: BOX.x1 - BOX.x0, h: BOX.y1 - BOX.y0 } });
      await run("painting.fill");
      await run("painting.selectNone");
      worked = (await state()).active;
    }
  }
  const st0 = await state();
  console.log("LAYERS", JSON.stringify({ n: st0.layers?.length, kinds: (st0.layers ?? []).map((l) => `${l.kind ?? "paint"}${l.visible === false ? "-hidden" : ""}${l.inherit ? "-clipped" : ""}`).join(" ") }));
  const box = await page.locator(".pt-stage").boundingBox();
  /** A point of the painting on the screen (the view upright, as the bench leaves it). */
  const screenOf = async (x, y) => {
    const s = await state(), r = await page.locator(".pt-stage").boundingBox();
    const dpr = await page.evaluate(() => window.devicePixelRatio || 1), mx = Math.round((r.width / 2) * dpr) / dpr, my = Math.round((r.height / 2) * dpr) / dpr;
    return { x: r.x + mx + (x - s.pose.cx) * s.pose.zoom, y: r.y + my + (y - s.pose.cy) * s.pose.zoom };
  };
  for (const zoom of ZOOMS)
    for (const c of CASES.filter((k) => !ONLY || ONLY.test(k.name))) {
      try {
        // (the view set for each case: a key of the last case's could change it)
        if (zoom === "fit") await run("painting.viewZoom", { fit: "page" });
        else await run("painting.viewZoom", { percent: Number(zoom) });
        const percent = Math.round(((await state()).pose.zoom ?? 0) * 1000) / 10;
        await run("painting.layerPick", { layer: worked });
        const n0 = (await state()).strokes;
        let u0 = (await state()).undo;
        const tp0 = (await state()).toolPreviews ?? 0;
        // (the result kept: a new undo step named, or a stroke more)
        const kept = () => page.waitForFunction(([n, u]) => { const s = window.__canvastDebug.painting(); return s.strokes > n || (s.undo !== u && !s.transform); }, [n0, u0], { timeout: 120000, polling: 50 }).catch(() => console.log("not kept in 120 s"));
        let extra = {};
        const cdp = process.env.PROF ? await page.context().newCDPSession(page) : null;
        if (c.tool) {
          await run("painting.tool", { tool: c.tool });
          if (c.select) (await run("painting.select", { shape: { kind: "rect", x: BOX.x0 + 100, y: BOX.y0 + 100, w: 500, h: 600 } }), (u0 = (await state()).undo));
          const mid = { x: (BOX.x0 + BOX.x1) / 2, y: (BOX.y0 + BOX.y1) / 2 };
          let at = mid, rx = 120, ry = 80;
          if (c.mode) {
            await run("painting.transformOptions", { mode: c.mode });
            await wait(1500);
            // (the transform begun by a click on the painting, as a person begins it)
            if (c.grab === "corner" && c.mode !== "mesh") {
              // (the corner of the box the transform begins with, as it is now: an earlier case moved the layer. A click in the middle
              // begins the transform without changing it, then its box is read)
              const m = await screenOf((BOX.x0 + BOX.x1) / 2, (BOX.y0 + BOX.y1) / 2);
              await page.mouse.click(m.x, m.y);
              await wait(800);
              const b = (await state()).transform?.bounds;
              at = b ? { x: b.x1, y: b.y1 } : { x: BOX.x1, y: BOX.y1 };
              if (!b) console.log("no transform begun by the click");
            } else if (c.grab === "corner") at = { x: BOX.x1, y: BOX.y1 };
            else if (c.grab === "outside") at = { x: BOX.x1 + 120, y: BOX.y1 + 120 };
            else if (c.grab === "cage") {
              for (const q of [[BOX.x0 + 40, BOX.y0 + 40], [BOX.x1 - 40, BOX.y0 + 40], [BOX.x1 - 40, BOX.y1 - 40], [BOX.x0 + 40, BOX.y1 - 40]]) {
                const s = await screenOf(q[0], q[1]);
                await page.mouse.click(s.x, s.y);
                await wait(200);
              }
              await run("painting.transformOptions", { cageEdit: false });
              await wait(800);
              at = { x: BOX.x0 + 40, y: BOX.y1 - 40 };
            } else if (c.grab === "brush") (await run("painting.transformOptions", { size: 300 }), (rx = 160), (ry = 160));
          }
          await wait(2000);
          const s = await screenOf(at.x, at.y);
          // (the pen over the painting a moment before it goes down, as a person's: the small copy is made while it hovers)
          for (let ms = 0, h0 = Date.now(); ms < 2500; ms = Date.now() - h0) { await page.mouse.move(s.x + 30 * Math.sin(ms / 300), s.y + 30 * Math.cos(ms / 300)); await wait(50); }
          if (cdp) (await cdp.send("Profiler.enable"), await cdp.send("Profiler.start"));
          await startFrames();
          await page.mouse.move(s.x, s.y);
          await page.mouse.down();
          const s0 = Date.now();
          for (let ms = 0; ms < 4000; ms = Date.now() - s0) { await page.mouse.move(s.x + rx * Math.sin(ms / 600), s.y + ry * Math.cos(ms / 700)); await wait(8); }
          const up = Date.now();
          await page.mouse.up();
          await frames2();
          const upMs = Date.now() - up;
          // (the transform kept, as Enter keeps it, until no transform is left; the move is kept as the pen lifts)
          let keepMs = 0;
          if (c.mode) {
            const k0 = Date.now();
            await run("painting.transformApply");
            await page.waitForFunction(() => !window.__canvastDebug.painting()?.transform, null, { timeout: 120000, polling: 50 }).catch(() => console.log("not kept in 120 s"));
            await frames2();
            keepMs = Date.now() - k0;
          } else await kept();
          extra = { upMs, keepMs };
        } else if (c.filter) {
          await run("painting.filter", { filter: c.filter, ask: true });
          const dlg = page.getByTestId("painting-filter");
          await dlg.waitFor({ timeout: 20000 });
          await wait(2000);
          if (cdp) (await cdp.send("Profiler.enable"), await cdp.send("Profiler.start"));
          await startFrames();
          // (its first value changed step by step, as a slider dragged: each step's time until the painting shows it)
          const steps = [];
          for (let i = 1; i <= 12; i++) {
            const t0 = Date.now();
            await page.evaluate((i) => {
              const el = document.querySelector('[data-testid="painting-filter"] [data-f-fields] input[type="range"], [data-testid="painting-filter"] [data-f-fields] input[type="number"]');
              if (!el) return;
              const lo = Number(el.min || 0), hi = Number(el.max || 100);
              el.value = String(Math.min(hi, lo + ((hi - lo) * i) / 30));
              el.dispatchEvent(new Event("input", { bubbles: true }));
              el.dispatchEvent(new Event("change", { bubbles: true }));
            }, i);
            await frames2();
            await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
            steps.push(Date.now() - t0);
            await wait(120);
          }
          const k0 = Date.now();
          await dlg.getByRole("button", { name: "OK" }).click();
          await kept();
          await frames2();
          extra = { steps, keepMs: Date.now() - k0 };
        } else if ("over" in c) {
          // (a filter layer of the kind over the layer painted (or a layer over it with a filter mask), a 1000 px stroke on it, then each
          // of undo, redo, Clear and its undo and redo timed until two frames are shown after it)
          const base = c.group ? inGroup : worked;
          await run("painting.layerPick", { layer: base });
          let added = null;
          if (c.fmask) {
            await run("painting.layerNew");
            await run("painting.select", { shape: { kind: "rect", x: 0, y: 0, w: W, h: H } });
            await run("painting.fill", { colour: "#80a0c0", opacity: true });
            await run("painting.selectNone");
            await run("painting.layerSet", { opacity: 0.5 });
            await run("painting.maskNew", { mask: "filter", filter: c.over });
            added = (await state()).active;
          } else if (c.over) {
            await run("painting.layerKind", { kind: "filter", filter: c.over });
            added = (await state()).active;
            if (c.masked) await run("painting.maskNew", { mask: "transparency" });
          }
          await run("painting.layerPick", { layer: base });
          await run("painting.tool", { tool: "brush" });
          await run("painting.brush", { id: "round-soft" });
          await run("painting.size", { px: 1000 });
          await wait(2000);
          const cx = box.x + box.width / 2, cy = box.y + box.height / 2, s1 = (await state()).strokes;
          await page.mouse.move(cx - 150, cy);
          await page.mouse.down();
          for (let k = 0; k <= 60; k++) { await page.mouse.move(cx - 150 + k * 5, cy + 30 * Math.sin(k / 6)); await wait(8); }
          await page.mouse.up();
          await page.waitForFunction((n) => window.__canvastDebug.painting().strokes > n, s1, { timeout: 120000 });
          await wait(3000);
          if (cdp) (await cdp.send("Profiler.enable"), await cdp.send("Profiler.start"));
          await startFrames();
          const steps = [], drawn = [];
          for (const [id, o] of [["painting.undo"], ["painting.redo"], ["painting.clear", { layer: base }], ["painting.undo"], ["painting.redo"], ["painting.undo"]]) {
            const t0 = Date.now();
            await run(id, o ?? {});
            await frames2();
            steps.push(Date.now() - t0);
            const d = (await state()).under?.drawn;
            drawn.push(d ? `${d.box ? `${d.box.x1 - d.box.x0}x${d.box.y1 - d.box.y0}` : "all"}/${d.readers}` : "");
            await wait(1000);
          }
          extra = { steps, drawn, layers: (await state()).layers?.length };
          // (the painting as it was: the stroke taken back, the layer added deleted)
          await run("painting.undo").catch(() => {});
          if (added) await run("painting.layerDelete", { layer: added }).catch(() => {});
          u0 = (await state()).undo;
        } else if (c.stroke) {
          // (painted on the layer with a filter mask, the one under the group)
          const st = await state(), masked = st.layers.find((l) => (l.masks ?? []).some((m) => m.mask === "filter" || m.kind === "filter"));
          if (masked) await run("painting.layerPick", { layer: masked.id }).catch(() => {});
          await run("painting.tool", { tool: "brush" });
          await run("painting.brush", { id: "round-soft" });
          await run("painting.size", { px: c.stroke });
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await wait(3000);
          if (cdp) (await cdp.send("Profiler.enable"), await cdp.send("Profiler.start"));
          await startFrames();
          const cx = box.x + box.width / 2, cy = box.y + box.height / 2, r = Math.min(box.width, box.height) * 0.25;
          await page.mouse.move(cx - r, cy);
          await page.mouse.down();
          for (let i = 1; i <= 200; i++) { await page.mouse.move(cx - r + (2 * r * i) / 200, cy + r * 0.4 * Math.sin((i / 200) * Math.PI * 3)); await wait(8); }
          const up = Date.now();
          await page.mouse.up();
          await kept();
          await frames2();
          extra = { masked: !!masked, landMs: Date.now() - up };
        }
        const fr = await stopFrames();
        if (cdp) writeFileSync(`tools-${LABEL}-${c.name.replace(/[^a-z0-9]+/gi, "-")}.cpuprofile`, JSON.stringify((await cdp.send("Profiler.stop")).profile));
        console.log("RESULT " + JSON.stringify({ v: LABEL, case: c.name, zoom: percent, ...fr, ...extra, toolPreviews: ((await state()).toolPreviews ?? 0) - tp0 }));
        // (the painting as it was for the next case)
        await page.keyboard.press("Escape").catch(() => {});
        await run("painting.selectNone").catch(() => {});
        if ((await state()).undo !== u0) await run("painting.undo").catch(() => {});
        await wait(1500);
      } catch (e) {
        console.log("FAILED", LABEL, c.name, String(e).slice(0, 300));
        await page.keyboard.press("Escape").catch(() => {});
      }
    }
} finally {
  await close();
}
