// Zooming, panning and editing a large vector drawing with real input, as a person does, and the frames the screen really got for each:
// seven different actions, each once and each through every way a person does it (zoom in and out, a sweep far out, a deep zoom and
// jumps, a pan, a zoom with a selection, a duplicate by dragging, a drag of everything): improve one rather than add another like it. The drawing is 426 filled paths (about 89,000 curves, 47 clipped groups) pasted,
// or the SVG file given. WORKSPACE=<file.canvast> (CANVAS=<name>): a workspace imported instead (`npm run bench:zoom-pan` uses the repo's
// docs/brand/canvast-brand-guidelines.canvast); PHASES=<comma words>: only
// the actions whose names have one of them. PROF=<prefix>: CPU profiles per action (`npm run bench:profile -- <file>`); TRACE=<words>: a
// trace of that action; HIDE=<kinds>: those kinds hidden first; PORT=: the debugging port.
// Run from the repo root: node scripts/bench-vectors.mjs [canvast-x.AppImage] [drawing.svg]
// (an AppImage opens on a throwaway workspace and profile, never the person's; without one: the build in Chromium, CANVAST_BUILD_DIR or dist)
import { readFileSync, writeFileSync } from "node:fs";
import { openApp } from "./lib/bench-app.mjs";

const [target, svgFile] = process.argv.slice(2);
const { page, browser, close } = await openApp(target, { port: Number(process.env.PORT ?? 9333) }); // (PORT=: beside a window already open on 9333)
try {
  console.log("app", await page.evaluate(() => navigator.userAgent.match(/canvast\/[\d.]+/)?.[0]));
  // PATTERN=grid|dots|scale|none: the canvas pattern behind the drawing (Settings > Canvas)
  if (process.env.PATTERN) await page.evaluate((v) => window.__canvastDebug.setSetting("ui.pattern", v), process.env.PATTERN);
  let cx = 0, cy = 0;
  const wheel = async (label, notches) => {
    { await page.keyboard.press("Control+a"); await page.keyboard.press("f"); await page.waitForTimeout(600); await page.keyboard.press("Escape"); await page.waitForTimeout(600); }
    const aimAt = () => page.evaluate(() => { const c = document.getElementById("canvas"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; const W = c.width, H = c.height, r = devicePixelRatio;
      const ink = (x, y) => { const i = (y * W + x) * 4; return Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 60; };
      for (let R = 0; R < Math.max(W, H) / 2; R += 6) for (let k = 0; k < 32; k++) { const x = Math.round(W / 2 + R * Math.cos(k * Math.PI / 16)), y = Math.round(H / 2 + R * Math.sin(k * Math.PI / 16)); if (x > 400 * r && y > 60 * r && x < W - 80 * r && y < H - 80 * r && ink(x, y)) return [x / r, y / r]; }
      return [innerWidth / 2, innerHeight / 2]; });
    const aim = await aimAt();
    cx = Math.round(aim[0]); cy = Math.round(aim[1]);
    await page.mouse.move(cx, cy);
    // (the frame timer starts after the aim: reading the canvas to aim stalls a frame, which is the test's, not the app's)
    await page.waitForTimeout(300);
    await page.evaluate(() => { const w = window; const arr = []; w.__t = arr; w.__long = []; w.__k = { direct: 0, preview: 0, tiles: 0, built: 0 }; w.__slow = []; const tick = (t) => { if (w.__t !== arr) return; const prev = arr.at(-1); arr.push(t); if (prev && t - prev > 40) { const L = w.__canvastDebug.tileStats().last; w.__slow.push(Math.round(t - prev) + (L ? (L.preview ? "P" : "T") + (L.rendered ? "r" + L.rendered : "") + (L.edgeMs ? "e" + Math.round(L.edgeMs) : "") + (L.holes ? "h" : "") : "D/" + w.__canvastDebug.tileStats().held + "k" + w.__canvastDebug.tileStats().restarts.key) + "@" + (() => { const c = w.__canvastDebug.camera(); return (c.zi + c.zf).toFixed(0); })()); } const st = w.__canvastDebug.tileStats(); const l = st.last; if (l && l === w.__seen) { requestAnimationFrame(tick); return; } w.__seen = l; if (!l) w.__k.direct++; else if (l.preview) w.__k.preview++; else { w.__k.tiles++; w.__k.built += l.rendered; } if (l && l.edgeMs) { w.__k.edgeFrames = (w.__k.edgeFrames ?? 0) + 1; w.__k.edgeMs = Math.round((w.__k.edgeMs ?? 0) + l.edgeMs); } if (l && l.holes) { w.__k.holeFrames = (w.__k.holeFrames ?? 0) + 1; w.__k.maxHoles = Math.max(w.__k.maxHoles ?? 0, l.holes); } w.__k.weight = st.weight; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
      try { w.__po = new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__long.push(Math.round(e.duration)); }); w.__po.observe({ type: "longtask" }); } catch {} });
    const prof = process.env.PROF ? await page.context().newCDPSession(page) : null;
    if (prof) { await prof.send("Profiler.enable"); await prof.send("Profiler.setSamplingInterval", { interval: 200 }); await prof.send("Profiler.start"); }
  const tracing = process.env.TRACE && label.includes(process.env.TRACE);
    // (the frames the screen really got: the page's own frame timer runs on while the graphics process drops frames behind it, so every
    // phase also counts the browser's presented and dropped frames, from its lightest trace category)
    await browser.startTracing(page, tracing ? { path: `${process.env.PROF ?? "t"}-${label.replace(/\W+/g, "_")}.trace.json`, categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "toplevel", "gpu", "cc", "viz", "benchmark"] } : { categories: ["benchmark"] });
    const t = Date.now();
    // (each action goes through every way a person does it, briefly, once: one action per kind of moving, never the same moving twice)
    const wheelBy = async (n, dy, ms) => { for (let i = 0; i < n; i++) { await page.mouse.wheel(0, dy); await page.waitForTimeout(ms); } };
    if (notches === "zoom") {
      // the wheel, a trackpad pinch (Ctrl+wheel in small steps), the + and - keys (Shift: four times as far), the zoom buttons, and a slow
      // zoom out and in about a corner (the view moves off the centre)
      await wheelBy(16, -240, 4); await wheelBy(16, 240, 4);
      await page.keyboard.down("Control"); await wheelBy(40, -8, 4); await wheelBy(40, 8, 4); await page.keyboard.up("Control");
      for (const k of ["=", "=", "=", "Shift+=", "-", "-", "-", "Shift+-"]) { await page.keyboard.press(k); await page.waitForTimeout(30); }
      for (const a of ["zoom-in", "zoom-in", "zoom-in", "zoom-out", "zoom-out", "zoom-out"]) { await page.locator(`[data-action="${a}"]`).click(); await page.waitForTimeout(40); }
      await page.mouse.move(120, 120); await wheelBy(12, -120, 60); await wheelBy(12, 120, 60); await page.mouse.move(cx, cy);
    } else if (notches === "deep") {
      // far in with the wheel, a pan down there, back out; a jump far in by the zoom field and back (Previous view); home; fit all
      await wheelBy(80, -240, 4);
      await page.mouse.down({ button: "middle" }); for (let i = 0; i < 40; i++) await page.mouse.move(cx + 400 * Math.sin(i / 6), cy + 200 * Math.sin(i / 12), { steps: 1 }); await page.mouse.up({ button: "middle" });
      await wheelBy(80, 240, 4);
      await page.getByTestId("zoom-readout").click(); await page.getByTestId("zoom-input").fill("2^60"); await page.getByTestId("zoom-input").press("Enter"); await page.waitForTimeout(1200);
      await page.keyboard.press("Alt+Shift+ArrowLeft"); await page.waitForTimeout(1200);
      await page.keyboard.press("0"); await page.waitForTimeout(1000);
      await page.locator('[data-action="fit-all"]').click(); await page.waitForTimeout(1000);
    } else if (notches === "pan") {
      // the middle button (slow, then a fast flick), Space held and a drag, the Hand tool's drag, Shift+wheel, and the arrows (Shift: far)
      const drag = async (n, r, wait) => { for (let i = 0; i < n; i++) { const a = (i / n) * 4 * Math.PI; await page.mouse.move(cx + r * Math.sin(a), cy + (r / 2) * Math.sin(a / 2), { steps: 1 }); if (wait) await page.waitForTimeout(wait); } };
      await page.mouse.move(cx, cy);
      await page.mouse.down({ button: "middle" }); await drag(60, 600, 4); await drag(60, 900, 0); await page.mouse.up({ button: "middle" });
      await page.keyboard.down(" "); await page.mouse.down(); await drag(50, 600, 4); await page.mouse.up(); await page.keyboard.up(" ");
      await page.keyboard.press("h"); await page.mouse.down(); await drag(50, 600, 4); await page.mouse.up(); await page.keyboard.press("v");
      await page.keyboard.down("Shift"); for (let i = 0; i < 40; i++) { await page.mouse.wheel(i % 20 < 10 ? 0 : 100, i % 40 < 20 ? 100 : -100); await page.waitForTimeout(4); } await page.keyboard.up("Shift");
      for (const k of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) for (let i = 0; i < 4; i++) { await page.keyboard.press(i < 3 ? k : `Shift+${k}`); await page.waitForTimeout(30); }
    } else if (notches === "selected") {
      // the wheel with one thing selected (the one under the pointer, which stays hovered), then with everything selected (the bars and
      // handles follow)
      await page.mouse.click(cx, cy); await wheelBy(15, -240, 4); await wheelBy(15, 240, 4);
      await page.keyboard.press("Control+a"); await wheelBy(15, -240, 4); await wheelBy(15, 240, 4);
      await page.keyboard.press("Escape");
    } else if (notches === "sweep") {
      // a person's sweep: in quickly, a short look, then far out and back, as wide as ten levels and more
      for (let i = 0; i < 24; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(20); }
      await page.waitForTimeout(1200);
      for (let i = 0; i < 70; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(30); }
      for (let i = 0; i < 46; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(30); }
    } else if (notches === "duplicate" || notches === "drag") {
      // everything selected and dragged away and back (with Alt held: a copy is made and dragged), let go, then a zoom out and in at once;
      // the copies are taken back after (the undo is part of what is timed)
      await page.keyboard.press("Control+a");
      if (notches === "duplicate") await page.keyboard.down("Alt");
      await page.mouse.move(cx, cy); await page.mouse.down();
      for (let i = 1; i <= 60; i++) { await page.mouse.move(cx + 300 * Math.sin((i / 60) * Math.PI), cy + 120 * Math.sin((i / 60) * Math.PI), { steps: 1 }); await page.waitForTimeout(8); }
      await page.mouse.up();
      if (notches === "duplicate") await page.keyboard.up("Alt");
      for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, (i < 8 ? 1 : -1) * 240); await page.waitForTimeout(20); }
      if (notches === "duplicate") { console.log("    objects after the copy:", await page.evaluate(() => window.__canvastDebug.objects().length)); await page.keyboard.press("Control+z"); }
      await page.keyboard.press("Escape");
    }
    await page.waitForTimeout(1500);
    const tr = JSON.parse((await browser.stopTracing()).toString());
    if (process.env.OVERVIEW) console.log("picture", JSON.stringify(await page.evaluate(() => window.__canvastDebug.tileStats().picture)), "overview", JSON.stringify(await page.evaluate(() => window.__canvastDebug.tileStats().overview)));
    const shown = { all: 0, partial: 0, dropped: 0 };
    for (const e of tr.traceEvents ?? tr) if (e.name === "PipelineReporter" && e.ph !== "e") { const st = e.args?.frame_reporter?.state; if (st === "STATE_PRESENTED_ALL") shown.all++; else if (st === "STATE_PRESENTED_PARTIAL") shown.partial++; else if (st === "STATE_DROPPED") shown.dropped++; }
    if (prof) { const { profile } = await prof.send("Profiler.stop"); writeFileSync(`${process.env.PROF}-${label.replace(/\W+/g, "_")}.cpuprofile`, JSON.stringify(profile)); }
    const r = await page.evaluate(() => { const w = window; const t = w.__t; w.__t = null; w.__po?.disconnect(); return { t, long: w.__long, k: w.__k, slow: w.__slow }; });
    const g = r.t.slice(1).map((v, i) => v - r.t[i]).sort((a, b) => a - b);
    const q = (p) => Math.round(g[Math.min(g.length - 1, Math.floor(g.length * p))] ?? 0);
    const over = g.filter((x) => x > 34).length;
    console.log(`${label}: shown ${shown.all + shown.partial} dropped ${shown.dropped} (${Math.round((100 * shown.dropped) / Math.max(1, shown.all + shown.partial + shown.dropped))}%), ${(1000 * (r.t.length - 1) / (r.t.at(-1) - r.t[0])).toFixed(1)} fps, p50 ${q(0.5)} p95 ${q(0.95)} worst ${Math.round(g.at(-1) ?? 0)} ms, frames over 34 ms ${over}/${g.length}, long tasks ${r.long.length} (worst ${Math.max(0, ...r.long)} ms), wall ${Date.now() - t} ms, frames ${JSON.stringify(r.k)}\n    slow: ${r.slow.join(" ")}`);
  };
  // Seven different actions, each once (about a minute): improve one rather than add another like it.
  const ACTIONS = [
    ["zoom in and out", "zoom"], ["sweep far out", "sweep"], ["deep zoom and jumps", "deep"], ["pan", "pan"],
    ["zoom with a selection", "selected"], ["duplicate by dragging", "duplicate"], ["drag everything", "drag"],
  ];


  const pick = (process.env.PHASES ?? "").split(",").map((w) => w.trim()).filter(Boolean);
  const suite = async (what) => { for (const [name, how] of ACTIONS) if (!pick.length || pick.some((w) => name.includes(w))) await wheel(`${what}, ${name}`, how); };
  if (process.env.WORKSPACE) {
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles(process.env.WORKSPACE);
    await page.getByTestId("choose-ok").click({ timeout: 3000 }).catch(() => {}); // (asked only when the file holds several boards)
    await page.getByTestId("confirm-ok").click();
    await page.getByTestId("toast").filter({ hasText: /Imported/ }).waitFor({ timeout: 180000 });
    await page.keyboard.press("Escape");
    if (process.env.CANVAS) {
      await page.getByTestId("workspace-nav").click();
      await page.getByTestId("workspace-menu").getByText(process.env.CANVAS, { exact: true }).click();
      if (await page.getByTestId("workspace-menu").isVisible()) await page.keyboard.press("Escape");
    }
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.activeElement?.blur());
    const vw = await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]);
    console.log(`workspace ${process.env.WORKSPACE.split("/").pop()}${process.env.CANVAS ? `, canvas ${process.env.CANVAS}` : ""}: ${await page.evaluate(() => window.__canvastDebug.objects().length)} objects, window ${vw[0]}x${vw[1]} dpr ${vw[2]}`);
    // HIDE=<kind>: that kind hidden first (what a kind costs the frames: compare with and without)
    if (process.env.HIDE) { await page.evaluate((k) => { const d = window.__canvastDebug; d.select(d.objects().filter((o) => k.split(",").includes(o.kind)).map((o) => o.id)); d.runCommand("item.hide", {}); d.select([]); }, process.env.HIDE); await page.waitForTimeout(800); console.log(`hidden: every ${process.env.HIDE}`); }
    await suite("workspace");
    await close();
    process.exit(0);
  }
  // the drawing (no file given): 426 paths of 30 closed wobbly rings (7 curves each, a hole in every other), in 47 clipped groups
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ring = (cx, cy, r, rev) => { const n = 7; const pts = []; for (let k = 0; k < n; k++) { const a = ((rev ? -1 : 1) * 2 * Math.PI * k) / n; const rr = r * (0.8 + 0.4 * rnd()); pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); }
    let d = `M${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`; for (let k = 0; k < n; k++) { const p = pts[k], q = pts[(k + 1) % n]; d += `C${(p[0] + (q[1] - p[1]) * 0.3).toFixed(2)} ${(p[1] - (q[0] - p[0]) * 0.3).toFixed(2)} ${(q[0] + (q[1] - p[1]) * 0.3).toFixed(2)} ${(q[1] - (q[0] - p[0]) * 0.3).toFixed(2)} ${q[0].toFixed(2)} ${q[1].toFixed(2)}`; } return d + "Z"; };
  const paths = Array.from({ length: 426 }, (_, i) => { const x0 = (i % 30) * 52, y0 = Math.floor(i / 30) * 70; let d = ""; for (let g = 0; g < 15; g++) { const cx = x0 + 6 + (g % 5) * 10, cy = y0 + 10 + Math.floor(g / 5) * 20; d += ring(cx, cy, 5, false) + ring(cx, cy, 2.2, true); }
    return `<path d="${d}" fill="#${(0x203040 + i * 2654435 % 0xbfbfbf).toString(16).padStart(6, "0").slice(0, 6)}"/>`; });
  const clips = Array.from({ length: 47 }, (_, k) => `<clipPath id="c${k}"><rect x="0" y="0" width="1600" height="1100"/></clipPath>`).join("");
  const groups = Array.from({ length: 47 }, (_, k) => `<g clip-path="url(#c${k})">${paths.slice(k * 10, k * 10 + 10).join("")}</g>`).join("");
  // (a file given: that drawing instead, read here and pasted into the bench's own workspace only)
  const svg = svgFile ? readFileSync(svgFile, "utf8") : `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1100" viewBox="0 0 1600 1100"><defs>${clips}</defs>${groups}</svg>`;
  const t0 = Date.now();
  await page.evaluate((t) => { const dt = new DataTransfer(); dt.setData("text/plain", t); document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, svg);
  await page.waitForFunction(() => window.__canvastDebug.objects().length >= 50, null, { timeout: 180000 });
  await page.waitForTimeout(3000);
  console.log(`pasted ${await page.evaluate(() => window.__canvastDebug.objects().length)} objects in ${Date.now() - t0} ms`);
  await page.keyboard.press("f"); // (bring the pasted drawing, still selected, into view)
  await page.waitForTimeout(800);
  await page.keyboard.press("Escape");
  const vw = await page.evaluate(() => [innerWidth, innerHeight]);
  console.log("window", vw.join("x"), "dpr", await page.evaluate(() => devicePixelRatio));
  await suite("drawing");
} catch (e) { console.log("ERROR", e.message); } finally { await close(); }
