// Zooming and panning a large vector drawing, with real input, as a person does: fast wheel flicks and drags aimed at the drawing.
// A drawing of 426 filled paths (about 89,000 curves, in 47 clipped groups) is pasted, or an SVG file given, then zoomed (and deep in),
// duplicated to `copies`, and zoomed, panned, flicked and zoomed deep again; prints frames per second, frame times, long tasks and how
// each slow frame was drawn (T tiles, P scaled preview, D directly; r tiles built, e edge ms, h holes), what share of the exact picture is
// on screen mid-zoom, and undoes the copies. POWERS=<showcase.canvast>: the showcase's Powers of two canvas instead, zoomed and panned.
// Every way to zoom and pan is a phase: the wheel (and deep, and a fast flick), a trackpad pinch (Ctrl+wheel), the + - keys and arrows,
// the zoom buttons and the wheel with everything selected, each in then out and out then in; a middle-button drag (and fast), Space+drag,
// the Hand tool and Shift+wheel, each at five zooms (fit, in, 30 levels deep, out, 20 levels out); trips (home, previous view, fit all, a
// jump by the zoom field). PHASES=<comma words>: only the phases whose names have one of them ("out-in", "deep in", "pinch").
// WORKSPACE=<file.canvast> (CANVAS=<name>: which canvas of it): a whole workspace imported as a person would, then zoomed, flicked, panned and
// zoomed deep (`npm run bench:zoom-pan` uses the repo's own docs/brand/canvast-brand-guidelines.canvast, its logo and guidelines).
// PROF=<prefix>: CPU profiles per phase (read them with `npm run bench:profile -- <file>`); TRACE=<phase words>: a trace of that phase; SHOT=<png>: what shows right after duplicating.
// Run from the repo root: node scripts/bench-vectors.mjs [canvast-x.AppImage] [copies] [drawing.svg]
// (an AppImage opens on a throwaway workspace and profile, never the person's; without one: the build in Chromium, CANVAST_BUILD_DIR or dist)
import { readFileSync, writeFileSync } from "node:fs";
import { openApp } from "./lib/bench-app.mjs";

const [target, copiesArg, svgFile] = process.argv.slice(2);
const copies = Number(copiesArg ?? 4);
const { page, browser, close } = await openApp(target, { port: Number(process.env.PORT ?? 9333) }); // (PORT=: beside a window already open on 9333)
try {
  console.log("app", await page.evaluate(() => navigator.userAgent.match(/canvast\/[\d.]+/)?.[0]));
  // PATTERN=grid|dots|scale|none: the canvas pattern behind the drawing (Settings > Canvas)
  if (process.env.PATTERN) await page.evaluate((v) => window.__canvastDebug.setSetting("ui.pattern", v), process.env.PATTERN);
  let cx = 0, cy = 0;
  const wheel = async (label, notches = 80, { out = false, level = 0 } = {}) => {
    const sign = out ? -1 : 1; // (out: the phase zooms out first, then back in)
    if (!label.startsWith("Powers")) { await page.keyboard.press("Control+a"); await page.keyboard.press("f"); await page.waitForTimeout(600); await page.keyboard.press("Escape"); await page.waitForTimeout(600); }
    const aimAt = () => page.evaluate(() => { const c = document.getElementById("canvas"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; const W = c.width, H = c.height, r = devicePixelRatio;
      const ink = (x, y) => { const i = (y * W + x) * 4; return Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 60; };
      for (let R = 0; R < Math.max(W, H) / 2; R += 6) for (let k = 0; k < 32; k++) { const x = Math.round(W / 2 + R * Math.cos(k * Math.PI / 16)), y = Math.round(H / 2 + R * Math.sin(k * Math.PI / 16)); if (x > 400 * r && y > 60 * r && x < W - 80 * r && y < H - 80 * r && ink(x, y)) return [x / r, y / r]; }
      return [innerWidth / 2, innerHeight / 2]; });
    // (at a zoom level first, then aimed again: the pointer is on the drawing there too)
    if (level) { await page.evaluate((l) => window.__canvastDebug.runCommand(l > 0 ? "view.zoomIn" : "view.zoomOut", { levels: Math.abs(l) }), level); await page.waitForTimeout(1500); }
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
    if (notches === "pan") {
      await page.mouse.down({ button: "middle" });
      for (let i = 0; i < 200; i++) { const a = (i / 200) * 8 * Math.PI; await page.mouse.move(cx + 800 * Math.sin(a), cy + 400 * Math.sin(a / 2), { steps: 1 }); await page.waitForTimeout(4); }
      await page.mouse.up({ button: "middle" });
    } else if (notches === "fastpan") {
      await page.mouse.down({ button: "middle" });
      for (let i = 0; i < 120; i++) { const a = (i / 120) * 8 * Math.PI; await page.mouse.move(cx + 900 * Math.sin(a), cy + 450 * Math.sin(a / 2), { steps: 1 }); }
      await page.mouse.up({ button: "middle" });
    } else if (notches === "fastzoom") {
      // a flick of the wheel: bursts of notches with no wait, out and in
      const zs = [];
      for (let b = 0; b < 16; b++) { for (let i = 0; i < 8; i++) await page.mouse.wheel(0, sign * (b % 2 ? 120 : -120)); await page.waitForTimeout(60); zs.push(await page.evaluate(() => { const c = window.__canvastDebug.camera(); return +(c.zi + c.zf).toFixed(1); })); }
      console.log("    zoom levels after each burst:", zs.join(" "));
    } else if (notches === "pinch") {
      // a trackpad pinch: Ctrl+wheel in small steps, in then out
      await page.keyboard.down("Control");
      for (let i = 0; i < 160; i++) { await page.mouse.wheel(0, sign * (i < 80 ? -8 : 8)); await page.waitForTimeout(4); }
      await page.keyboard.up("Control");
    } else if (notches === "shiftpan") {
      // Shift+wheel: the wheel pans, both ways
      await page.keyboard.down("Shift");
      for (let i = 0; i < 120; i++) { await page.mouse.wheel(i % 40 < 20 ? 0 : 100, i % 80 < 40 ? 100 : -100); await page.waitForTimeout(4); }
      await page.keyboard.up("Shift");
    } else if (notches === "spacepan" || notches === "handpan") {
      // Space held and a drag, or the Hand tool's drag
      if (notches === "spacepan") await page.keyboard.down(" "); else await page.keyboard.press("h");
      await page.mouse.down();
      for (let i = 0; i < 160; i++) { const a = (i / 160) * 6 * Math.PI; await page.mouse.move(cx + 700 * Math.sin(a), cy + 350 * Math.sin(a / 2), { steps: 1 }); await page.waitForTimeout(4); }
      await page.mouse.up();
      if (notches === "spacepan") await page.keyboard.up(" "); else await page.keyboard.press("v");
    } else if (notches === "keys") {
      // the keys: + and - (and with Shift, four times as far), the arrows (and Shift for far)
      const ins = ["=", "=", "=", "=", "=", "=", "=", "=", "Shift+=", "Shift+="], outs = ins.map((k) => k.replace("=", "-"));
      for (const k of out ? [...outs, ...ins] : [...ins, ...outs]) { await page.keyboard.press(k); await page.waitForTimeout(30); }
      for (const k of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) for (let i = 0; i < 8; i++) { await page.keyboard.press(i < 6 ? k : `Shift+${k}`); await page.waitForTimeout(30); }
    } else if (notches === "buttons") {
      // the zoom buttons at the bottom right, pressed quickly
      for (const a of [...Array(6).fill(out ? "zoom-out" : "zoom-in"), ...Array(6).fill(out ? "zoom-in" : "zoom-out")]) { await page.locator(`[data-action="${a}"]`).click(); await page.waitForTimeout(40); }
    } else if (notches === "travel") {
      // trips: home (0), back to where it was (Previous view), fit all, a jump far in by the zoom field and back
      await page.keyboard.press("0"); await page.waitForTimeout(1200);
      await page.keyboard.press("Alt+Shift+ArrowLeft"); await page.waitForTimeout(1200);
      await page.locator('[data-action="fit-all"]').click(); await page.waitForTimeout(1200);
      await page.getByTestId("zoom-readout").click(); await page.getByTestId("zoom-input").fill("2^60"); await page.getByTestId("zoom-input").press("Enter"); await page.waitForTimeout(1500);
      await page.keyboard.press("Alt+Shift+ArrowLeft"); await page.waitForTimeout(1500);
    } else if (notches === "selected") {
      // everything selected while the wheel zooms (the bars and handles follow)
      await page.keyboard.press("Control+a");
      for (let i = 0; i < 60; i++) { await page.mouse.wheel(0, sign * (i < 30 ? -1 : 1) * 240); await page.waitForTimeout(4); }
      await page.keyboard.press("Escape");
    } else if (notches === "slow" || notches === "slowcorner") {
      // a slow zoom, a notch every 60 ms over several levels, as a person looks while zooming (at a corner: the view moves off the centre)
      if (notches === "slowcorner") await page.mouse.move(120, 120);
      for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, sign * (i < 20 ? -1 : 1) * 120); await page.waitForTimeout(60); }
    } else if (notches === "sweep") {
      // a person's sweep: in quickly, a short look, then far out and back, as wide as ten levels and more
      for (let i = 0; i < 24; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(20); }
      await page.waitForTimeout(1200);
      for (let i = 0; i < 70; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(30); }
      for (let i = 0; i < 46; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(30); }
    } else if (notches === "one") {
      // one thing selected (the one under the pointer, which stays hovered) while the wheel zooms
      await page.mouse.click(cx, cy);
      for (let i = 0; i < 60; i++) { await page.mouse.wheel(0, sign * (i < 30 ? -1 : 1) * 240); await page.waitForTimeout(4); }
      await page.keyboard.press("Escape");
    } else for (let i = 0; i < notches; i++) { await page.mouse.wheel(0, sign * (i < notches / 2 ? -1 : 1) * 240); await page.waitForTimeout(4); }
    await page.waitForTimeout(1500);
    const tr = JSON.parse((await browser.stopTracing()).toString());
    if (process.env.OVERVIEW) console.log("overview", JSON.stringify(await page.evaluate(() => window.__canvastDebug.tileStats().overview)));
    const shown = { all: 0, partial: 0, dropped: 0 };
    for (const e of tr.traceEvents ?? tr) if (e.name === "PipelineReporter" && e.ph !== "e") { const st = e.args?.frame_reporter?.state; if (st === "STATE_PRESENTED_ALL") shown.all++; else if (st === "STATE_PRESENTED_PARTIAL") shown.partial++; else if (st === "STATE_DROPPED") shown.dropped++; }
    if (prof) { const { profile } = await prof.send("Profiler.stop"); writeFileSync(`${process.env.PROF}-${label.replace(/\W+/g, "_")}.cpuprofile`, JSON.stringify(profile)); }
    const r = await page.evaluate(() => { const w = window; const t = w.__t; w.__t = null; w.__po?.disconnect(); return { t, long: w.__long, k: w.__k, slow: w.__slow }; });
    const g = r.t.slice(1).map((v, i) => v - r.t[i]).sort((a, b) => a - b);
    const q = (p) => Math.round(g[Math.min(g.length - 1, Math.floor(g.length * p))] ?? 0);
    const over = g.filter((x) => x > 34).length;
    console.log(`${label}: shown ${shown.all + shown.partial} dropped ${shown.dropped} (${Math.round((100 * shown.dropped) / Math.max(1, shown.all + shown.partial + shown.dropped))}%), ${(1000 * (r.t.length - 1) / (r.t.at(-1) - r.t[0])).toFixed(1)} fps, p50 ${q(0.5)} p95 ${q(0.95)} worst ${Math.round(g.at(-1) ?? 0)} ms, frames over 34 ms ${over}/${g.length}, long tasks ${r.long.length} (worst ${Math.max(0, ...r.long)} ms), wall ${Date.now() - t} ms, frames ${JSON.stringify(r.k)}\n    slow: ${r.slow.join(" ")}`);
  };
  // Every way to zoom and pan, each timed (and profiled with PROF=); PHASES=<comma words> runs only the phases whose name has one of them
  // zooms both ways (in then out, out then in); pans at five zooms (fit, in, deep in, out, far out); then the trips
  const ZOOMS = [["zoom", 80], ["fast zoom", "fastzoom"], ["deep zoom", 160], ["pinch", "pinch"], ["keys", "keys"], ["buttons", "buttons"], ["zoom selected", "selected"], ["zoom one selected", "one"], ["slow zoom", "slow"]];
  const PANS = [["pan", "pan"], ["fast pan", "fastpan"], ["space pan", "spacepan"], ["hand pan", "handpan"], ["shift wheel pan", "shiftpan"]];
  const AT = [["fit", 0], ["zoomed in", 4], ["deep in", 30], ["zoomed out", -4], ["far out", -20]];
  const ALL = [
    ...ZOOMS.flatMap(([n, how]) => [[`${n} in-out`, how, {}], [`${n} out-in`, how, { out: true }]]),
    ...PANS.flatMap(([n, how]) => AT.map(([at, level]) => [`${n} ${at}`, how, { level }])),
    ["slow zoom out from close", "slow", { out: true, level: 4 }],
    ["slow zoom out at a corner", "slowcorner", { out: true, level: 4 }],
    ["sweep in and far out", "sweep", {}],
    ["travel", "travel", {}],
  ];
  const pick = (process.env.PHASES ?? "").split(",").map((w) => w.trim()).filter(Boolean);
  const suite = async (what) => { for (const [name, how, o] of ALL) if (!pick.length || pick.some((w) => name.includes(w))) await wheel(`${what}, ${name}`, how, o); };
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
  if (process.env.POWERS) {
    // the showcase imported as a person would, its Powers of two canvas at a bookmark (as the Pan and zoom check does)
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles(process.env.POWERS);
    await page.getByTestId("choose-ok").click();
    await page.getByTestId("confirm-ok").click();
    await page.getByTestId("toast").filter({ hasText: /Imported/ }).waitFor({ timeout: 180000 });
    await page.keyboard.press("Escape");
    await page.getByTestId("workspace-nav").click();
    await page.getByTestId("workspace-menu").getByText("Powers of two", { exact: true }).click();
    if (await page.getByTestId("workspace-menu").isVisible()) await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Bookmarks panel", exact: true }).click();
    await page.getByRole("button", { name: "Go to 1 · The Solar System" }).click();
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "Bookmarks panel", exact: true }).click();
    await page.evaluate(() => document.activeElement?.blur());
    const vw = await page.evaluate(() => [innerWidth, innerHeight]);
    console.log(`Powers of two: ${await page.evaluate(() => window.__canvastDebug.objects().length)} objects`);
    await suite("Powers of two");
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
  await wheel("zoom, 1 copy");
  await wheel("deep zoom, 1 copy", 160);
  for (let c = 1; c < copies; c *= 2) {
    await page.keyboard.press("Control+a");
    const before = await page.evaluate(() => window.__canvastDebug.objects().length);
    const td = Date.now();
    await page.keyboard.press("Control+d");
    await page.waitForFunction((n) => window.__canvastDebug.objects().length > n, before, { timeout: 120000 }).catch(() => {});
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    if (c === 1) {
      // what is on screen right after the duplicate, zooming out at once, against the view drawn exactly: missing shapes show as less ink
      for (let n = 0; n < 4; n++) await page.mouse.wheel(0, 60);
      if (process.env.SHOT) { await page.evaluate(() => window.__canvastDebug.nextFrame()); await page.screenshot({ path: process.env.SHOT.replace(".png", "-before.png") }); }
      const ink = await page.evaluate(async () => {
        const h = window.__canvastDebug; const c = document.getElementById("canvas");
        await h.nextFrame();
        const inkOf = () => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 60) k++; return k; };
        const st = JSON.stringify({ ...h.tileStats().last, weight: h.tileStats().weight, held: h.tileStats().held, z: +(h.camera().zi + h.camera().zf).toFixed(2) });
        const shown = inkOf(); h.setTileCache(false); await h.nextFrame(); const exact = inkOf(); h.setTileCache(true); await h.nextFrame();
        return { shown, exact, st };
      });
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
      console.log(`right after duplicating, zoomed out: ${(100 * ink.shown / Math.max(1, ink.exact)).toFixed(0)}% of the exact picture's ink on screen ${ink.st}`);
      for (let n = 0; n < 4; n++) await page.mouse.wheel(0, -60);
      await page.waitForTimeout(800);
    }
    console.log(`duplicate to ${c * 2} copies: ${Date.now() - td} ms, ${before} -> ${await page.evaluate(() => window.__canvastDebug.objects().length)} objects`);
    await page.keyboard.press("Escape");
  }
  if (copies > 1) await suite(`${copies} copies`);
  // what is on screen mid-zoom (right after a burst of notches, no rest) against the view drawn exactly
  { const ratios = [];
    for (let b = 0; b < 8; b++) {
      for (let i = 0; i < 5; i++) await page.mouse.wheel(0, b < 4 ? 120 : -120);
      ratios.push(await page.evaluate(async () => {
        const h = window.__canvastDebug; const c = document.getElementById("canvas");
        await h.nextFrame();
        const inkOf = () => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 60) k++; return k; };
        const st = JSON.stringify({ ...h.tileStats().last, held: h.tileStats().held, ahead: h.tileStats().ahead, z: +(h.camera().zi + h.camera().zf).toFixed(2) });
        const shown = inkOf(); h.setTileCache(false); await h.nextFrame(); const exact = inkOf(); h.setTileCache(true); await h.nextFrame();
        return Math.round(100 * shown / Math.max(1, exact)) + "% " + st;
      }));
      await page.waitForTimeout(600);
    }
    console.log(`mid-zoom, share of the exact picture's ink on screen:\n  ${ratios.join("\n  ")}`); }
  // undo all duplicates
  let undos = 0; const n0 = await page.evaluate(() => window.__canvastDebug.objects().length);
  for (let c = 1; c < copies; c *= 2) { await page.keyboard.press("Control+z"); undos++; }
  await page.waitForTimeout(500);
  console.log(`undo x${undos}: ${n0} -> ${await page.evaluate(() => window.__canvastDebug.objects().length)} objects`);
} catch (e) { console.log("ERROR", e.message); } finally { await close(); }
