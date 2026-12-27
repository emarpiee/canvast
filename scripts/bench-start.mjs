// How soon a stroke shows under the pen (the first moments of a quick long stroke): the desktop build (CANVAST_DESKTOP_DIR), a W x H
// painting fitted in the view, a straight stroke across the view at hand speed (a move every 8 ms of real time, a fixed time, so a
// slow app gets fewer moves, never a longer stroke). For each move, how long until the view shows paint under that point (the 2D
// view's own pixel there read after every frame): its lag. Per stroke the median and worst lag of the moves made in each part of the
// stroke's time (0-150, 150-300, 300-600, 600-1000, 1000+ ms), and the moves never shown before the pen lifted.
// VARIANT=after0: the quick preview begun at once (the app's own knob), to tell whether its wait is the cause.
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openApp } from "./lib/bench-app.mjs";

const LABEL = process.env.LABEL ?? "";
const W = Number(process.env.W ?? 4000), H = Number(process.env.H ?? 3000);
const SIZES = (process.env.SIZES ?? "30,100,300,1000").split(",").map(Number);
const BRUSHES = (process.env.BRUSHES ?? "round-soft,file:m)_RGBA_04_Impasto.kpp").split(",");
const VARIANTS = (process.env.VARIANTS ?? "default").split(",");
const STROKES = Number(process.env.STROKES ?? 4), STROKE_MS = Number(process.env.STROKE_MS ?? 1200);
const PARTS = [0, 150, 300, 600, 1000];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

for (const variant of VARIANTS) for (const brush of BRUSHES) {
// (a fresh app for each brush: nothing kept from the one before)
const { page, close } = await openApp("desktop");
const run = async (id, options = {}) => {
  const r = await page.evaluate(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, options]);
  if (!r?.ok) throw new Error(`the command ${id}: ${r?.error ?? ""}`);
};
const state = () => page.evaluate(() => window.__canvastDebug.painting());
try {
  await run("go.painting");
  await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
  if (brush.startsWith("file:")) {
    const extra = join("compare-out", "tmp", "extra"), bundles = existsSync(extra) ? readdirSync(extra).filter((f) => f.endsWith(".bundle") && !f.startsWith("cmp-")).map((f) => join(extra, f)) : [];
    if (bundles.length) {
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("painting-brushes").getByRole("button", { name: /Import brushes/ }).click()]);
      await chooser.setFiles(bundles);
      await page.waitForFunction((w) => w.every((id) => (window.__canvastDebug.painting()?.brushes ?? []).some((b) => b.id === id)), BRUSHES, { timeout: 180000 }).catch(() => console.log("not every brush came in"));
    } else console.log("no bundles");
  }
  await page.evaluate((v) => ((globalThis.__paintingPreviewAfterMs = v === "after0" ? 0 : undefined), (globalThis.__keepSheets = v === "keep")), variant);
  await run("painting.new", { width: W, height: H });
  await run("painting.smoothing", { type: "none" }).catch(() => {});
  await run("painting.fit").catch(() => {});
  {
    {
      for (const size of SIZES) {
        try {
          await run("painting.brush", { id: brush });
          for (let i = 0; i < 100 && !(await state()).brushes.find((b) => b.id === brush)?.read; i++) await wait(100);
          await run("painting.colour", { hex: "#000000" });
          await run("painting.opacity", { value: 1 });
          await run("painting.size", { px: size });
          await wait(3000);
          const box = await page.locator(".pt-surface").boundingBox();
          const p0 = (await state()).previews;
          for (let s = 0; s < STROKES; s++) {
            // (the last stroke after a pause, as an artist rests between strokes)
            if (s === STROKES - 1 && s > 0) await wait(5000);
            const y = box.y + box.height * (0.2 + 0.2 * s), x0 = box.x + box.width * 0.12, x1 = box.x + box.width * 0.88;
            // (the probe: each move's time and place, and after every frame the first move not yet shown read in the view's pixels)
            await page.evaluate(() => {
              const w = window, c = document.querySelector(".pt-surface"), x = c.getContext("2d"), moves = [], frames = [];
              let next = 0;
              // (the pixel there when the move came: shown once it changed from it)
              const px = (cx, cy) => { const r = c.getBoundingClientRect(); return x.getImageData(Math.round((cx - r.left) * (c.width / r.width)), Math.round((cy - r.top) * (c.height / r.height)), 1, 1).data; };
              const onMove = (e) => moves.push({ t: performance.now(), x: e.clientX, y: e.clientY, shown: 0, was: [...px(e.clientX, e.clientY)] });
              w.addEventListener("pointermove", onMove, true);
              w.addEventListener("pointerdown", onMove, true);
              const look = () => {
                const r = c.getBoundingClientRect(), kx = c.width / r.width, ky = c.height / r.height, now = performance.now();
                frames.push(now);
                // (in order: a move is counted shown when its pixel is; the next few looked at too, as paint may come in a little out of order)
                for (let i = next; i < Math.min(moves.length, next + 6); i++) {
                  const m = moves[i];
                  if (m.shown) continue;
                  const d = x.getImageData(Math.round((m.x - r.left) * kx), Math.round((m.y - r.top) * ky), 1, 1).data;
                  if (Math.max(Math.abs(d[0] - m.was[0]), Math.abs(d[1] - m.was[1]), Math.abs(d[2] - m.was[2]), Math.abs(d[3] - m.was[3])) > 40) m.shown = now;
                }
                while (next < moves.length && moves[next].shown) next++;
              };
              const tick = () => { if (w.__probe !== probe) return; setTimeout(look, 0); requestAnimationFrame(tick); };
              const probe = { moves, frames, stop: () => { w.removeEventListener("pointermove", onMove, true); w.removeEventListener("pointerdown", onMove, true); w.__probe = null; } };
              w.__probe = probe;
              requestAnimationFrame(tick);
            });
            const n0 = (await state()).strokes;
            await page.mouse.move(x0, y);
            // (PROF=1: a CPU profile of each stroke's first 700 ms)
            const prof = process.env.PROF ? await page.context().newCDPSession(page) : null;
            if (prof) { await prof.send("Profiler.enable"); await prof.send("Profiler.setSamplingInterval", { interval: 200 }); await prof.send("Profiler.start"); }
            await page.mouse.down();
            const start = Date.now();
            for (let ms = 0; ms < STROKE_MS; ms = Date.now() - start) {
              await page.mouse.move(x0 + ((x1 - x0) * ms) / STROKE_MS, y);
              await wait(8);
              if (prof && ms > 700 && !prof.done) {
                prof.done = true;
                writeFileSync(`start-${LABEL}-${variant}-${brush.replace(/[^a-z0-9]+/gi, "-")}-${size}-s${s + 1}.cpuprofile`, JSON.stringify((await prof.send("Profiler.stop")).profile));
              }
            }
            const upAt = await page.evaluate(() => performance.now());
            await page.mouse.up();
            await page.waitForFunction((n) => window.__canvastDebug.painting().strokes > n, n0, { timeout: 120000 });
            await wait(400);
            const r = await page.evaluate((up) => {
              const p = window.__probe;
              p.stop();
              const t0 = p.moves[0]?.t ?? 0;
              return { moves: p.moves.map((m) => [Math.round(m.t - t0), m.shown ? Math.round(m.shown - m.t) : -1, m.shown && m.shown <= up ? 1 : 0]), frames: p.frames.length };
            }, upAt);
            const parts = PARTS.map((a, i) => {
              const b = PARTS[i + 1] ?? Infinity, lags = r.moves.filter((m) => m[0] >= a && m[0] < b && m[1] >= 0).map((m) => m[1]).sort((u, v) => u - v);
              return lags.length ? [lags[Math.floor(lags.length / 2)], lags.at(-1)] : [-1, -1];
            });
            console.log("RESULT " + JSON.stringify({
              v: LABEL, variant, brush: brush.replace(/^file:/, ""), size, stroke: s + 1, moves: r.moves.length,
              lag: Object.fromEntries(PARTS.map((a, i) => [String(a), parts[i]])),
              unshownAtUp: r.moves.filter((m) => !m[2]).length, neverShown: r.moves.filter((m) => m[1] < 0).length,
            }));
          }
          console.log("PREVIEWS " + JSON.stringify({ v: LABEL, variant, brush, size, previews: (await state()).previews - p0 }));
          // (the strokes undone: each size paints on the same blank painting)
          for (let s = 0; s < STROKES; s++) await run("painting.undo").catch(() => {});
          await wait(1000);
        } catch (e) {
          console.log("FAILED", LABEL, variant, brush, size, String(e).slice(0, 300));
        }
      }
    }
  }
} finally {
  await close();
}
}
