// How long a big brush's strokes take to land in full after the pen lifts (the painting tool's wait behind its quick preview): an A4
// painting at 300 dpi of many mixed layers (normal, multiply, inherit alpha, hidden, in a group), three strokes drawn one after another
// with real input at hand speed, for each brush, size, zoom and with Instant Preview on and off. Prints, for each case, the time from
// each pen-up until that stroke is kept in full (`land`), the longest of them, and the dropped frames while drawing.
// Run from the repo root: node scripts/bench-land.mjs [desktop | canvast-x.AppImage]
// The original's bundles in compare-out/tmp/extra are brought in for the `file:` brushes they hold (scripts/brush-compare/run-krita.sh).
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openApp } from "./lib/bench-app.mjs";

const LABEL = process.env.LABEL ?? "head";
const W = Number(process.env.W ?? 2480), H = Number(process.env.H ?? 3508), LAYERS = Number(process.env.LAYERS ?? 32);
const BRUSHES = (process.env.BRUSHES ?? "chalk,file:m)_RGBA_04_Impasto.kpp").split(",");
const SIZES = (process.env.SIZES ?? "300,600,1000").split(",").map(Number);
const ZOOMS = (process.env.ZOOMS ?? "fit,50").split(",");
const PREVIEWS = (process.env.PREVIEWS ?? "on,off").split(",");
const LIMIT = Number(process.env.LIMIT ?? 240000);
// (HAND=mouse: Playwright's mouse, which waits for the page at each move; else a pen's moves sent in the page by the clock)
const HAND = process.env.HAND ?? "pen", STROKE_MS = Number(process.env.STROKE_MS ?? 800);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { page, close } = await openApp(process.argv[2]);
const run = async (id, options = {}) => {
  const r = await page.evaluate(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, options]);
  if (!r?.ok) throw new Error(`the command ${id}: ${r?.error ?? ""}`);
};
const state = () => page.evaluate(() => window.__canvastDebug.painting());
const strokes = () => page.evaluate(() => window.__canvastDebug.painting()?.strokes ?? 0);
try {
  await run("go.painting");
  // (it opens on its start page: a painting made first, for the brushes panel)
  await page.getByTestId("painting-view").waitFor({ timeout: 60000 });
  await run("painting.new", { width: 800, height: 600 });
  await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
  const extra = join("compare-out", "tmp", "extra"), bundles = existsSync(extra) ? readdirSync(extra).filter((f) => f.endsWith(".bundle") && !f.startsWith("cmp-")).map((f) => join(extra, f)) : [];
  const want = BRUSHES.filter((b) => b.startsWith("file:"));
  if (bundles.length && want.length) {
    for (let i = 0; i < 150 && !((await state())?.brushes ?? []).some((b) => b.id.startsWith("file:b)_")); i++) await wait(100);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("painting-brushes").getByRole("button", { name: /Import brushes/ }).click()]);
    await chooser.setFiles(bundles);
    await page.waitForFunction((w) => w.every((id) => (window.__canvastDebug.painting()?.brushes ?? []).some((b) => b.id === id)), want, { timeout: 180000 }).catch(() => console.log("not every brush came in"));
  } else if (want.length) console.log("no bundles: the file: brushes are left out");
  // (the painting: many layers, each painted over a part, of the kinds a real painting has)
  await run("painting.new", { width: W, height: H });
  await run("painting.smoothing", { type: "none" });
  await run("painting.opacity", { value: 1 });
  for (let k = 0; k < LAYERS; k++) {
    if (k === Math.floor(LAYERS / 2)) await run("painting.layerGroupNew");
    await run("painting.layerNew");
    await run("painting.colour", { hex: `#${((k * 2654435761) >>> 8 & 0xffffff).toString(16).padStart(6, "0")}` });
    const x = Math.round(((k * 37) % 50) / 100 * W), y = Math.round(((k * 53) % 50) / 100 * H);
    await run("painting.select", { shape: { kind: k % 3 ? "rect" : "ellipse", x, y, w: Math.round(W * 0.5), h: Math.round(H * 0.5) } });
    await run("painting.fill");
    await run("painting.selectNone");
    const kind = k % 4;
    if (kind === 1) await run("painting.layerSet", { blend: "multiply", opacity: 0.8 });
    else if (kind === 2) await run("painting.layerSet", { inherit: true });
    else if (kind === 3 && k % 8 === 3) await run("painting.layerSet", { visible: false });
    else await run("painting.layerSet", { opacity: 0.7 });
  }
  await run("painting.layerNew");
  await run("painting.colour", { hex: "#3060c0" });
  // (FILTERS=blur,smalltiles: filter layers over the one painted, as a person's colour grading over their painting)
  const paintOn = (await state()).active;
  for (const id of (process.env.FILTERS ?? "").split(",").filter(Boolean)) await run("painting.layerKind", { kind: "filter", filter: { id, values: {} } });
  if (process.env.FILTERS) await run("painting.layerPick", { layer: paintOn });
  console.log("painting", W, "x", H, "layers", (await state()).layers.length, "shown by", (await state()).view);
  const box = await page.locator(".pt-stage").boundingBox();
  for (const preview of PREVIEWS) {
    await run("painting.instantPreview", { on: preview === "on" });
    for (const zoom of ZOOMS) {
      if (zoom === "fit") await run("painting.fit");
      else await run("painting.viewZoom", { percent: Number(zoom) });
      const percent = Math.round(((await state()).pose.zoom ?? 0) * 1000) / 10;
      for (const brush of BRUSHES) {
        if (brush.startsWith("file:") && !((await state()).brushes ?? []).some((b) => b.id === brush)) continue;
        for (const size of SIZES) {
          await run("painting.brush", { id: brush });
          for (let i = 0; i < 100 && !(await state()).brushes.find((b) => b.id === brush)?.read; i++) await wait(100);
          await run("painting.size", { px: size });
          // (a few seconds before painting, as a person takes: the app gets ready while idle)
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await wait(3000);
          const before = await strokes();
          // (PROF=1: where the time went, from the first pen-down until the last stroke landed, for the sizes in PROF_SIZES, fitted, on)
          const prof = process.env.PROF && preview === "on" && zoom === ZOOMS[0] && (process.env.PROF_SIZES ?? "600").split(",").map(Number).includes(size);
          const cdp = prof ? await page.context().newCDPSession(page) : null;
          if (cdp) (await cdp.send("Profiler.enable"), await cdp.send("Profiler.start"));
          await page.evaluate(() => { const w = window, f = []; w.__f = f; const tick = (t) => { if (w.__f !== f) return; f.push(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
          // (three strokes, one after another as a hand draws them: a loop, a zigzag and a wave across the middle of the view)
          const ups = [], t0 = Date.now();
          for (let s = 0; s < 3; s++) {
            const cx = box.x + box.width / 2, cy = box.y + box.height * (0.3 + 0.2 * s), r = Math.min(box.width, box.height) * 0.25;
            if (HAND === "mouse") {
              // (Playwright's mouse: each move waits for the page to take it, so a busy page slows the hand down with it)
              await page.mouse.move(cx - r, cy);
              await page.mouse.down();
              for (let i = 1; i <= 120; i++) {
                const t = i / 120;
                await page.mouse.move(cx - r + 2 * r * t, cy + r * 0.4 * Math.sin(t * Math.PI * (2 + s)));
                await wait(8);
              }
              await page.mouse.up();
              ups.push(Date.now());
            } else {
              // (a hand that never waits for the page, as a pen's: a move every 4 ms where the pen is by the clock, the stroke STROKE_MS long
              // whatever the page does; a busy page gets fewer moves, further apart, over the same way)
              ups.push(await page.evaluate(([cx, cy, r, s, ms]) => new Promise((done) => {
                const at = (t) => [cx - r + 2 * r * t, cy + r * 0.4 * Math.sin(t * Math.PI * (2 + s))];
                const send = (type, [x, y], pressure) => (document.elementFromPoint(x, y) ?? document.body).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: "pen", isPrimary: true, clientX: x, clientY: y, pressure, buttons: type === "pointerup" ? 0 : 1, button: type === "pointermove" ? -1 : 0 }));
                const t0 = performance.now();
                send("pointerdown", at(0), 0.8);
                const tick = () => {
                  const t = Math.min(1, (performance.now() - t0) / ms);
                  if (t >= 1) return (send("pointerup", at(1), 0), done(Date.now()));
                  send("pointermove", at(t), 0.5 + 0.5 * Math.abs(Math.sin(t * 5)));
                  setTimeout(tick, 4);
                };
                setTimeout(tick, 4);
              }), [cx, cy, r, s, STROKE_MS]));
            }
            await wait(300);
          }
          const drawMs = Date.now() - t0;
          const { frames } = await page.evaluate(() => { const w = window, r = { frames: w.__f }; w.__f = null; return r; });
          const gaps = frames.slice(1).map((t, i) => t - frames[i]);
          // (each stroke's landing: when the count of strokes kept passed it, looked at every 100 ms)
          const land = [];
          const end = Date.now() + LIMIT;
          while (land.length < 3 && Date.now() < end) {
            const n = (await strokes()) - before;
            while (land.length < Math.min(3, n)) land.push(Date.now() - ups[land.length]);
            if (land.length < 3) await wait(100);
          }
          if (cdp) writeFileSync(`land-${LABEL}-${brush.replace(/^file:/, "").replace(/[^A-Za-z0-9_.-]+/g, "_")}-${size}.cpuprofile`, JSON.stringify((await cdp.send("Profiler.stop")).profile));
          const r = { v: LABEL, hand: HAND, preview, zoom: percent, brush, size, drawMs, land, worstLand: land.length === 3 ? Math.max(...land) : `over ${LIMIT}`, dropped: gaps.filter((g) => g > 33).length, previews: (await state()).previews };
          console.log("RESULT " + JSON.stringify(r));
          // (the three strokes taken back, the painting as it was for the next case)
          for (let i = 0; i < 3; i++) await run("painting.undo").catch(() => {});
          await page.waitForFunction((n) => window.__canvastDebug.painting().strokes <= n, before, { timeout: LIMIT }).catch(() => console.log("undo did not come back"));
        }
      }
    }
  }
} finally {
  await close();
}
