// The app opened for a person to try by hand, with the canvases given, on a throwaway workspace, while what they feel is recorded: each second
// the frames drawn and the longest one, how the view was drawn and the memory and processor used (log.jsonl), and a CPU profile saved whenever
// nothing moves (part-*.cpuprofile, read with bench-profile.mjs). Hands off until it says "recording": it clicks the imports itself. It ends
// when the window closes, when <out>/stop is made, when the app stops answering, or when the computer runs short of memory. Linux.
//   node scripts/bench-live.mjs <app.AppImage> <out folder> <canvas.canvast…>
import { openApp } from "./lib/bench-app.mjs";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

const [app, D, ...files] = process.argv.slice(2);
if (!app || !D || !files.length) { console.error("node scripts/bench-live.mjs <app.AppImage> <out folder> <canvas.canvast…>"); process.exit(1); }
mkdirSync(D, { recursive: true });
rmSync(D + "/stop", { force: true });
const log = (o) => appendFileSync(D + "/log.jsonl", JSON.stringify(o) + "\n");
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), within = (p, ms) => Promise.race([p, wait(ms).then(() => { throw new Error("no answer"); })]);
const { page, browser, close } = await openApp(app);
let over = false; browser.on("disconnected", () => (over = true)); page.on("close", () => (over = true));
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => (over = true));
try {
  for (const f of files) {
    const was = await page.evaluate(() => window.__canvastDebug.objects().length);
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles(f);
    await page.getByTestId("choose-ok").click({ timeout: 3000 }).catch(() => {});
    await page.getByTestId("confirm-ok").click();
    await page.getByTestId("toast").filter({ hasText: /Imported/ }).last().waitFor({ timeout: 180000 });
    await page.waitForFunction((k) => window.__canvastDebug.objects().length !== k, was, { timeout: 60000 }).catch(() => {});
    await page.keyboard.press("Escape"); await wait(4500);
    console.log(basename(f), await page.evaluate(() => window.__canvastDebug.objects().length), "objects");
  }
  await page.evaluate(() => {
    document.activeElement?.blur();
    const w = window; w.__g = []; w.__px = 0; w.__n = 0; let last = performance.now();
    const tick = (t) => { const d = t - last; last = t; w.__g.push(d); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    for (const k of ["width", "height"]) { const p = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, k); Object.defineProperty(HTMLCanvasElement.prototype, k, { ...p, set(v) { p.set.call(this, v); if (k === "height") { w.__px += this.width * this.height; w.__n++; } } }); }
  });
  await page.evaluate(() => window.__canvastDebug.runCommand("view.fitAll", {}, "bench"));
  const b = await browser.newBrowserCDPSession(), c = await page.context().newCDPSession(page);
  await c.send("Profiler.enable"); await c.send("Profiler.setSamplingInterval", { interval: 1000 });
  const stopProf = async (file) => { const { profile } = await c.send("Profiler.stop"); writeFileSync(file, JSON.stringify(profile)); };
  await c.send("Profiler.start"); let idle = 0, from = Date.now(), chunk = 0, seen = -1;
  let silent = 0, t0 = Date.now(), before = new Map();
  console.log("recording"); log({ start: new Date().toISOString() });
  while (!over && !existsSync(D + "/stop")) {
    await wait(1000);
    const mem = readFileSync("/proc/meminfo", "utf8"), kb = (k) => Math.round(+mem.match(new RegExp(k + ":\\s+(\\d+)"))[1] / 1024);
    const row = { t: Math.round((Date.now() - t0) / 1000), free: kb("MemAvailable"), shmem: kb("Shmem"), swapFree: kb("SwapFree"), stall: readFileSync("/proc/pressure/memory", "utf8").match(/full avg10=([\d.]+)/)?.[1] };
    try {
      const now = await within(b.send("SystemInfo.getProcessInfo"), 12000);
      for (const p of now.processInfo) if (/GPU|renderer/i.test(p.type)) { row[p.type + " cpu"] = +(p.cpuTime - (before.get(p.id) ?? p.cpuTime)).toFixed(2); before.set(p.id, p.cpuTime); try { row[p.type + " mb"] = Math.round(+readFileSync(`/proc/${p.id}/status`, "utf8").match(/VmRSS:\s+(\d+)/)[1] / 1024); } catch {} }
      Object.assign(row, await within(page.evaluate(() => { const w = window, g = w.__g; w.__g = []; const px = w.__px, n = w.__n; w.__px = w.__n = 0; const cam = window.__canvastDebug.camera(); return { canvas: document.querySelector(".nav-name-btn")?.textContent, frames: g.length, worst: Math.round(Math.max(0, ...g)), canvasMpx: +(px / 1e6).toFixed(1), canvases: n, z: +(cam.zi + cam.zf).toFixed(2), layers: window.__canvastDebug.retainedStats().layers, kept: window.__canvastDebug.retainedStats(), heap: Math.round(performance.memory.usedJSHeapSize / 2 ** 20) }; }), 12000));
      silent = 0;
    } catch (e) { row.silent = ++silent; row.error = String(e.message).slice(0, 80); }
    log(row);
    const at = row.kept?.laid ?? seen; idle = at === seen && (row.worst ?? 0) < 60 ? idle + 1 : 0; seen = at;
    if (idle >= 4 && Date.now() - from > 25000) { // (saved only while nothing moves)
      await within(stopProf(`${D}/part-${++chunk}.cpuprofile`), 20000).catch((e) => log({ e: "prof " + e.message }));
      log({ part: chunk, from, to: Date.now(), t0 }); from = Date.now(); idle = 0; await c.send("Profiler.start").catch(() => {});
    }
    if (silent >= 2 || row.free < 900) { log({ guard: silent >= 2 ? "no answer" : "memory low" }); console.log("guard closed it"); break; }
  }
  if (!over) await within(stopProf(D + "/end.cpuprofile"), 15000).catch(() => {});
} catch (e) { console.log("error", String(e).slice(0, 300)); }
await close(); console.log("closed"); process.exit(0);
