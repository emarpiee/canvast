#!/usr/bin/env node
// How the desktop app copes with a big library: a workspace folder of N library files, as another device would have made it (the files
// in library/<folder>/, a thousand to a folder, and the library index in parts), opened by the desktop build of a test snapshot.
//   node scripts/bench-library.mjs <N> [--dir <folder>] [--build <test-builds/…>] [--keep] [--scroll]
// Times: making the folder; the first open on a new device (the whole library taken from the folder), until the Library view shows
// every item; a second open (from the app's own storage), the same; a file put into library/ from outside, until the Library view shows
// it; one rename, until it is written. The folder is made again only when it does not hold N items; it is removed at the end unless
// --keep. Never point --dir inside a synced folder.
// --scroll: the window is shown (a hidden one draws a frame a second); the files are real small pictures, and the Library view is scrolled with the mouse wheel in Thumbnails and List, the
// thumbnail size at its smallest and its largest, each twice (the first time its thumbnails are made, the second they are ready):
// frames per second, the slowest frames, and how long the cards in view wait for their pictures once the wheel stops.
// --memory: what the app holds, not how fast it is: a library of small pictures, every tenth file a note, opened again on the canvas, then the
// Library view scrolled a little, the Notes view, and the canvas again, 45 s of rest at each: every process's own share of memory as the
// system counts it (PSS), at its highest and at rest, the script heaps after a full collection (what is really kept), and what the page's
// and the main process's memory is made of (Chromium's own count). Then a board of 100 pictures, looked at one by one, and an empty
// board after it. --canvases C (with --memory): C canvases of 600 things and 30 GB of files, and in place of those views, 30 of the canvases
// opened one after another, then the Library view and the canvas again. Only that. Run it at several N to see what grows with the workspace; with --thumbs the pictures are 12-megapixel ones.
import { _electron as electron } from "@playwright/test";
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { addBigFiles, addCanvases, makeWorkspace } from "./lib/bench-workspace.mjs";

const args = process.argv.slice(2);
const N = Number(args[0]);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
if (!Number.isInteger(N) || N < 1) {
  console.error("usage: node scripts/bench-library.mjs <N> [--dir <folder>] [--build <test-builds/…>] [--keep]");
  process.exit(2);
}
const dir = resolve(opt("--dir", join(tmpdir(), `canvast-bench-${N}`)));
const build = resolve(opt("--build", join("test-builds", readdirSync("test-builds").filter((d) => existsSync(join("test-builds", d, "desktop"))).sort().pop() ?? "")));
if (!existsSync(join(build, "desktop"))) throw new Error(`no desktop build in ${build}: run a test:snap first`);
const PER_FOLDER = 1000;
const SCROLL = args.includes("--scroll");
/** `--thumbs`: big pictures (12 megapixels) with no thumbnails made yet, the processor slowed 4 times: how long until the cards in view show
 *  their pictures, how many fail, and the memory it takes (B42: an older computer, a large synced workspace). Only that, then it stops. */
const THUMBS = args.includes("--thumbs");
const MEMORY = args.includes("--memory");
/** --mp M: how many megapixels a big picture (--thumbs) has: 12 as a phone's photo, 48 as a scan or a finished painting. */
const MP = Number(opt("--mp", 12));
const CANVASES = Number(opt("--canvases", 0));
const ms = (t) => `${((performance.now() - t) / 1000).toFixed(1)} s`;
const results = [];
const note = (what, value) => (results.push([what, value]), console.log(`${what}: ${value}`));

// ---- the folder ----
const marker = join(dir, ".bench-items");
const kind = MEMORY ? (THUMBS ? String.fromCharCode(64 + (MP % 26)) : "m") : THUMBS ? "t" : SCROLL ? "p" : "x";
if (!existsSync(marker) || Number(String(statSync(marker).size)) !== N || readFileSync(marker, "utf8")[0] !== kind) {
  const t = performance.now();
  const made = makeWorkspace(dir, N, { perFolder: PER_FOLDER, pictures: SCROLL || (MEMORY && !THUMBS), big: THUMBS && MP, notes: MEMORY ? 10 : 0 });
  if (CANVASES) (addCanvases(dir, made.items, CANVASES), addBigFiles(dir, made.items, made.folders, 30));
  writeFileSync(marker, kind.repeat(N));
  note(`made ${N.toLocaleString()} files`, ms(t));
}

// ---- the app ----
async function open(device, view = "assets") {
  const t = performance.now();
  const app = await electron.launch({ args: [join(build, "desktop"), `--workspace=${dir}`, `--user-data-dir=${dir}-${device}`], env: { ...process.env, ...(SCROLL || MEMORY ? {} : { CANVAST_HIDDEN: "1" }), CANVAST_HASH: "#debug" }, timeout: 600_000 });
  const page = await app.firstWindow({ timeout: 600_000 });
  // (one window size for every run: 1400 x 900)
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.setContentSize(1400, 900); } });
  if (args.includes("--trace")) page.on("console", (m) => m.text().startsWith("⏱") && console.log(`  ${((performance.now() - t) / 1000).toFixed(1)}s ${m.text()}`));
  page.setDefaultTimeout(1_800_000);
  await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 1_800_000, polling: 500 });
  const ready = ms(t);
  // What a person sees: the Library view open, its count saying every item is there (asked of the view, never of the whole library
  // again and again, which at a million items would be the benchmark loading the app).
  await page.evaluate((v) => window.__canvastDebug.setView(v), view);
  if (view !== "assets") return { app, page, ready };
  // (the count is logged as it changes, and a count that stays the same for 3 minutes stops the run with what it says)
  const listed = async (n) => {
    const want = new RegExp(`^${n} items?$`);
    let last = null, since = Date.now();
    for (const end = Date.now() + 1_800_000; Date.now() < end; await page.waitForTimeout(2000)) {
      const text = ((await page.locator('.library-view:not(.is-embedded) [data-testid="assets-count"]').textContent().catch(() => "")) ?? "").trim();
      if (want.test(text)) return;
      if (text !== last) (last = text, since = Date.now(), console.log(`  library count: "${text}" after ${ms(t)}`));
      else if (Date.now() - since > 180_000) throw new Error(`the Library's count stayed at "${text}" for 3 minutes (waiting for ${n} items)`);
    }
    throw new Error(`the Library never counted ${n} items`);
  };
  await listed(CANVASES ? N + 300 : N);
  return { app, page, ready, listed: ms(t), until: listed };
}
const heap = (page) => page.evaluate(() => (performance.memory ? `${Math.round(performance.memory.usedJSHeapSize / 2 ** 20)} MB` : "?"));

rmSync(`${dir}-device-a`, { recursive: true, force: true });
let s = await open("device-a");
note("first open, new device: page ready", s.ready);
note("first open, new device: the Library view shows every item", s.listed);
note("first open: page heap", await heap(s.page));
if (MEMORY) {
  // (every canvas read in from the folder, before this device's copy is closed and opened again)
  if (CANVASES) await s.page.waitForFunction((n) => window.__canvastDebug.session().tree.flatMap((b) => b.canvases).filter((c) => c.objectCount > 0).length >= n, CANVASES, { timeout: 600_000, polling: 1000 });
  await s.page.evaluate(() => window.__canvastDebug.setView("canvas"));
  await s.page.evaluate(() => window.__canvastDebug.flushStorage());
  await s.app.close();
  s = await open("device-a", "canvas");
  await memoryPass(s);
  await s.app.close();
  if (!args.includes("--keep")) for (const d of [dir, `${dir}-device-a`]) rmSync(d, { recursive: true, force: true });
  process.exit(0);
}
if (THUMBS) {
  await thumbsPass(s);
  console.log(`\n| ${N.toLocaleString()} items | time |\n| --- | --- |\n${results.map(([a, b]) => `| ${a} | ${b} |`).join("\n")}`);
  await s.app.close();
  process.exit(0);
}

// ---- what the app holds at rest (--memory) ----
async function memoryPass({ app, page }) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  const mb = (b) => Math.round(b / 2 ** 20);
  const pss = (pid) => { try { return Number(readFileSync(`/proc/${pid}/smaps_rollup`, "utf8").match(/^Pss:\s+(\d+)/m)?.[1] ?? 0) / 1024; } catch { return 0; } };
  const rows = [];
  const share = async () => { let all = 0; for (const pid of await app.evaluate(({ app }) => app.getAppMetrics().map((m) => m.pid))) all += pss(pid); return all; };
  /** What each process's memory is made of, as Chromium counts it (its memory-infra trace): the largest parts, two levels deep. */
  const madeOf = async () => {
    const file = await app.evaluate(async ({ contentTracing }) => {
      await contentTracing.startRecording({ recording_mode: "record-until-full", included_categories: ["disabled-by-default-memory-infra"], excluded_categories: ["*"], memory_dump_config: { triggers: [{ mode: "detailed", periodic_interval_ms: 2000 }] } });
      await new Promise((ok) => setTimeout(ok, 5000));
      return contentTracing.stopRecording();
    });
    const trace = JSON.parse(readFileSync(file, "utf8"));
    rmSync(file, { force: true });
    const names = new Map(trace.traceEvents.filter((e) => e.name === "process_name").map((e) => [e.pid, e.args.name]));
    const last = new Map();
    for (const e of trace.traceEvents) if (e.ph === "v" && e.args?.dumps?.allocators) last.set(e.pid, e.args.dumps.allocators);
    for (const [pid, parts] of last) {
      const size = (a) => parseInt(a?.attrs?.size?.value ?? "0", 16) / 2 ** 20;
      const top = Object.entries(parts).filter(([k]) => k.split("/").length <= 2 && !k.startsWith("global/")).map(([k, a]) => [k, size(a)]).filter(([, v]) => v >= 3).sort((a, b) => b[1] - a[1]).slice(0, 14);
      if (top.length) console.log(`    ${names.get(pid) ?? pid}: ${top.map(([k, v]) => `${k} ${v.toFixed(0)}`).join(", ")}`);
    }
  };
  let peak = 0, sampling = true, resting = false;
  const sampler = (async () => { while (sampling) { if (!resting) peak = Math.max(peak, await share().catch(() => 0)); await new Promise((ok) => setTimeout(ok, 700)); } })();
  /** Processor time every process of the app has used so far, in seconds (100 ticks a second on Linux). */
  const cpuUsed = async () => { let t = 0; for (const pid of await app.evaluate(({ app }) => app.getAppMetrics().map((m) => m.pid))) { try { const f = readFileSync(`/proc/${pid}/stat`, "utf8"); const a = f.slice(f.lastIndexOf(")") + 2).split(" "); t += (Number(a[11]) + Number(a[12])) / 100; } catch { /* gone */ } } return t; };
  let usedAt = 0;
  const look = async (where) => {
    // (busy: the processor time since the last look, the step itself; at rest: the last 10 s of the rest, the memory sampler stopped)
    const busy = (await cpuUsed()) - usedAt;
    await page.waitForTimeout(35_000);
    resting = true;
    const from = await cpuUsed();
    await page.waitForTimeout(10_000);
    const rest = (((await cpuUsed()) - from) / 10) * 100;
    resting = false;
    console.log(`cpu, ${where}: ${busy.toFixed(1)} s for the step, ${rest.toFixed(1)}% of one core at rest`);
    const most = Math.round(peak);
    const ri = await page.evaluate(() => window.__canvastDebug.restInfo?.() ?? null);
    if (ri) console.log(`cpu, rest: ${where}: asked ${ri.asked} times, last ${((ri.now - ri.askedAt) / 1000).toFixed(0)} s ago; let go ${ri.freed} times, last ${((ri.now - ri.freedAt) / 1000).toFixed(0)} s ago; still to let go ${ri.viewLeft}`);
    const by = { Browser: 0, Tab: 0, GPU: 0, other: 0 };
    for (const [type, pid] of await app.evaluate(({ app }) => app.getAppMetrics().map((m) => [m.type, m.pid]))) by[type in by ? type : "other"] += pss(pid);
    const main = await app.evaluate(() => process.memoryUsage().heapUsed);
    // (read before the collection: this is what a person's system shows; the collection then says what is kept, not only not cleaned up yet)
    const before = await page.evaluate(() => performance.memory.usedJSHeapSize);
    await cdp.send("HeapProfiler.collectGarbage");
    await page.waitForTimeout(500);
    const kept = await page.evaluate(() => performance.memory.usedJSHeapSize);
    rows.push([where, most, ...[by.Browser + by.Tab + by.GPU + by.other, by.Browser, by.Tab, by.GPU, by.other].map((v) => Math.round(v)), mb(main), mb(before), mb(kept)]);
    console.log(`memory, ${where}: ${rows.at(-1).slice(1).join(" ")}; decoded ${JSON.stringify(await page.evaluate(() => window.__canvastDebug.decodedStats()))}`);
    // (the page's share by kind: its own memory, files mapped in (the browser's code), memory shared with the graphics process)
    for (const pid of await app.evaluate(({ app }) => app.getAppMetrics().filter((m) => m.type === "Tab").map((m) => m.pid))) { try { const t = readFileSync(`/proc/${pid}/smaps_rollup`, "utf8"); const k = (n) => Math.round(Number(t.match(new RegExp(`^${n}:\\s+(\\d+)`, "m"))?.[1] ?? 0) / 1024); console.log(`    page by kind: own ${k("Pss_Anon")}, files ${k("Pss_File")}, shared ${k("Pss_Shmem")}, freed but not taken back ${k("LazyFree")}`); } catch { /* gone */ } }
    await madeOf().catch((e) => console.log(`    (no breakdown: ${e.message.split("\n")[0]})`));
    peak = 0;
    usedAt = await cpuUsed();
  };
  const view = (v) => page.evaluate((x) => window.__canvastDebug.setView(x), v);
  await look("Opened on the canvas");
  if (CANVASES) {
    const ids = await page.evaluate(() => window.__canvastDebug.session().tree.flatMap((b) => b.canvases).filter((c) => c.objectCount > 0).map((c) => c.id));
    console.log(`  canvases with things on them: ${ids.length} of ${CANVASES}`);
    if (ids.length < CANVASES) throw new Error("not every canvas was taken in from the folder");
    for (const id of ids.slice(0, 30)) { await page.evaluate((i) => window.__canvastDebug.runCommand(`canvas.open:${i}`, {}, "test"), id); await page.waitForTimeout(800); }
    await look("30 canvases opened one after another");
    await view("assets");
    await page.locator('[data-testid="asset-card"]').first().waitFor();
    await page.waitForTimeout(3000);
    await view("canvas");
    await look("The Library view, then the canvas");
  } else {
  await view("assets");
  await page.locator('[data-testid="asset-card"]').first().waitFor();
  // (what a person sees while it fills in: cards in view with no picture yet, and how long until none is left)
  const blank = () => page.evaluate(() => {
    const sc = document.querySelector(".assets-scroll"), top = sc.getBoundingClientRect().top, bottom = top + sc.clientHeight;
    const cards = [...document.querySelectorAll(".library-view:not(.is-embedded) .asset-card")].filter((c) => { const r = c.getBoundingClientRect(); return r.bottom > top && r.top < bottom; });
    return cards.length ? cards.filter((c) => c.querySelector(".thumb-slot.is-waiting")).length : -1;
  });
  const whole = async () => { const t = performance.now(); while (performance.now() - t < 60_000) { if ((await blank()) === 0) return Math.round(performance.now() - t); await page.waitForTimeout(30); } return -1; };
  const steps = [];
  for (let i = 0; i < 10; i++) { await page.evaluate(() => { const sc = document.querySelector(".assets-scroll"); sc.scrollTop += sc.clientHeight; }); await page.waitForTimeout(400); steps.push(await blank()); }
  console.log(`cpu, blank: cards without a picture 0.4 s after each of ten screens: ${steps.join(" ")}`);
  await look("The Library view, scrolled ten screens");
  const near = [], far = [];
  for (let i = 0; i < 6; i++) { await page.evaluate(() => { const sc = document.querySelector(".assets-scroll"); sc.scrollTop += sc.clientHeight; }); near.push(await whole()); await page.waitForTimeout(500); }
  for (const f of [0.3, 0.5, 0.7, 0.9, 0.4, 0.8]) { await page.evaluate((k) => { const sc = document.querySelector(".assets-scroll"); sc.scrollTop = sc.scrollHeight * k; }, f); far.push(await whole()); await page.waitForTimeout(500); }
  console.log(`cpu, blank: ms until no card in view is blank: the next six screens ${near.join(" ")}; six jumps far away ${far.join(" ")}`);
  await view("notes");
  if (args.includes("--probe")) {
    // (what makes the browser give back the pictures it keeps of the Library after a jump around it: one thing at a time, each measured)
    const tab = async () => { let t = 0; for (const pid of await app.evaluate(({ app }) => app.getAppMetrics().filter((m) => m.type === "Tab").map((m) => m.pid))) t += pss(pid); return Math.round(t); };
    const press = () => cdp.send("Memory.simulatePressureNotification", { level: "critical" });
    const step = async (what, fn) => { await fn(); await page.waitForTimeout(2500); console.log(`cpu, probe: ${what}: page ${await tab()} MB`); };
    const frames = () => page.evaluate(async () => { const d = document.createElement("div"); d.style.cssText = "position:fixed;inset:0;z-index:99999"; document.body.append(d); for (let i = 0; i < 60; i++) { d.style.background = i % 2 ? "#123" : "#321"; await new Promise((r) => requestAnimationFrame(r)); } d.remove(); });
    await step("Notes, 2.5 s after the Library", async () => {});
    await step("asked at once", press);
    await page.waitForTimeout(35_000);
    await step("after the app's own rest (30 s)", async () => {});
    await step("asked again", press);
    await step("60 frames drawn over the whole window", frames);
    await step("asked after the frames", press);
    await step("the Library shown again 3 s, then Notes", async () => { await view("assets"); await page.waitForTimeout(3000); await view("notes"); });
    await step("asked after that", press);
    await step("the window hidden 2 s and shown", async () => { await app.evaluate(async ({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.hide(); await new Promise((r) => setTimeout(r, 2000)); w.show(); }); });
    await step("asked after that", press);
    sampling = false;
    await sampler;
    return;
  }
  await look("The Notes view");
  await look("The Notes view, 45 s later");
  await view("canvas");
  await look("Back on the canvas");
  const run = (id, o = {}) => page.evaluate(([i, x]) => window.__canvastDebug.runCommand(i, x, "test"), [id, o]);
  const pictures = await page.evaluate(async () => (await window.__canvastDebug.catalogEntries()).filter((e) => e.state === "active" && e.name.endsWith(".png")).slice(0, 100).map((e) => e.hash));
  await view("assets");
  await run("library.placeOn", { hashes: pictures, where: "new-board" });
  await view("canvas");
  const placedAt = performance.now();
  await page.waitForFunction((n) => window.__canvastDebug.objects().length >= n, pictures.length, { timeout: 300_000 });
  // (how long the board takes to fill in: every picture decoded, at the size it is shown)
  await page.waitForFunction((n) => window.__canvastDebug.decodedStats().count >= n, pictures.length, { timeout: 120_000, polling: 100 }).then(() => console.log(`cpu, fill: a board of ${pictures.length} pictures shown whole after ${ms(placedAt)}`), () => console.log("cpu, fill: the board was not whole after 2 minutes"));
  await look("A new board of 100 pictures");
  const ids = await page.evaluate(() => window.__canvastDebug.objects().map((o) => o.id));
  for (const id of ids.slice(0, 40)) {
    await page.evaluate((i) => window.__canvastDebug.select([i]), id);
    await run("view.fitSelection");
    await page.waitForTimeout(1200);
  }
  await run("view.fitAll");
  await look("40 of them looked at one by one, then the board");
  await page.evaluate(() => window.__canvastDebug.workspaceOp("newBoard"));
  await look("An empty board after it");
  }
  // (what the browser gives back when the system asks for memory: what is only kept ready, not needed)
  await cdp.send("Memory.simulatePressureNotification", { level: "critical" }).catch((e) => console.log(`  (no pressure: ${e.message})`));
  await look("The same, after the system asked for memory");
  sampling = false;
  await sampler;
  await cdp.detach();
  console.log(`\n| ${N.toLocaleString()} items: memory after 45 s of rest (MB) | At most before it | All | Main process | Page | Graphics | Others | Main script heap | Page script heap | Page script heap, kept |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}`);
}
// ---- thumbnails of big pictures on a slow machine (--thumbs, B42) ----
async function thumbsPass({ app, page }) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  // (the page's own process: its memory, as the system counts it, now and at its highest)
  const pids = await app.evaluate(({ webContents }) => webContents.getAllWebContents().map((w) => w.getOSProcessId()));
  const mem = () => pids.map((pid) => { try { const t = readFileSync(`/proc/${pid}/status`, "utf8"); const kb = (k) => Number(t.match(new RegExp(`${k}:\\s+(\\d+)`))?.[1] ?? 0); return [kb("VmRSS"), kb("VmHWM")]; } catch { return [0, 0]; } }).reduce((a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1])], [0, 0]).map((k) => `${Math.round(k / 1024)} MB`);
  await page.locator('[data-layout="grid"]').first().click();
  const look = () => page.evaluate(() => {
    const sc = document.querySelector(".assets-scroll"), top = sc.getBoundingClientRect().top, bottom = top + sc.clientHeight;
    const inView = [...document.querySelectorAll(".library-view:not(.is-embedded) .asset-card")].filter((c) => { const r = c.getBoundingClientRect(); return r.bottom > top && r.top < bottom; });
    const state = (c) => (c.querySelector("img.is-broken") ? "broken" : c.querySelector(".thumb-slot.is-waiting") ? "waiting" : c.querySelector("img.is-loaded") ? "shown" : "other");
    const n = { shown: 0, waiting: 0, broken: 0, other: 0 };
    for (const c of inView) n[state(c)]++;
    return { inView: inView.length, ...n, heap: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 2 ** 20), queue: window.__canvastDebug.thumbQueue?.() };
  });
  const rows = [];
  for (const [i, where] of ["the top", "one screen down", "three screens down", "back at the top"].entries()) {
    // (the first screen down is profiled: where the time of making its thumbnails goes)
    if (i === 1) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 }); await cdp.send("Profiler.start"); }
    if (i) await page.evaluate((k) => { const sc = document.querySelector(".assets-scroll"); sc.scrollTop = k ? sc.clientHeight * k : 0; }, [0, 1, 3, 0][i]);
    const t = performance.now();
    let last = await look(), heapMax = last.heap;
    while (performance.now() - t < 300_000) {
      await page.waitForTimeout(500);
      last = await look();
      heapMax = Math.max(heapMax, last.heap);
      // (how it fills in: the cards shown, and the queue, every 2 s)
      if (Math.round((performance.now() - t) / 500) % 4 === 0) console.log(`  ${ms(t)}: shown ${last.shown}/${last.inView}, queue ${JSON.stringify(last.queue)}`);
      if (!last.waiting && last.inView) break;
    }
    if (i === 1) printProfile((await cdp.send("Profiler.stop")).profile, "thumbnails one screen down");
    const [rss, peak] = mem();
    const row = [where, last.inView, last.shown, last.broken, last.other, last.waiting, ms(t), `${heapMax} MB`, rss, peak];
    console.log(`thumbs, ${where}: ${JSON.stringify(last)} in ${ms(t)}; page memory ${rss}, at most ${peak}`);
    rows.push(row);
  }
  console.log(`\n| Big pictures (12 MP), processor slowed 4x | Cards in view | Shown | Failed | Neither | Still waiting | Until none waits | Script heap, most | Page memory | Page memory, most |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}`);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
}

// The busiest functions of a script profile (self time), with the code around them: where a slow pass spends its script.
const sourceLines = new Map();
function printProfile(profile, title) {
  const dt = new Map();
  const deltas = profile.timeDeltas ?? [];
  for (let i = 0; i < (profile.samples ?? []).length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) ?? 0) + (deltas[i] ?? 0) / 1000);
  const self = new Map();
  for (const n of profile.nodes) {
    const f = n.callFrame;
    const key = `${f.functionName || "(anonymous)"} @${f.lineNumber}:${f.columnNumber}|${f.url}`;
    self.set(key, (self.get(key) ?? 0) + (dt.get(n.id) ?? 0));
  }
  const near = (url, line, col) => {
    if (!url.startsWith("file://")) return "";
    if (!sourceLines.has(url)) { try { sourceLines.set(url, readFileSync(decodeURIComponent(new URL(url).pathname), "utf8").split("\n")); } catch { sourceLines.set(url, []); } }
    const text = sourceLines.get(url)[line] ?? "";
    return text.slice(Math.max(0, col - 60), col + 100).replace(/\s+/g, " ");
  };
  console.log(`  profile, ${title} (self time, ms):`);
  for (const [key, ms] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 18)) {
    const [name, url] = key.split("|");
    const [, line, col] = name.match(/@(\d+):(\d+)$/) ?? [];
    console.log(`    ${ms.toFixed(0).padStart(6)}  ${name.padEnd(36)} ${url ? near(url, Number(line), Number(col)) : ""}`);
  }
}

// ---- why the smallest thumbnails make layers (B2): the layers, their reasons and the frame time under a few CSS variants ----
async function layerProbe(page) {
  await page.locator('[data-layout="grid"]').first().click();
  await page.locator(".assets-size input").evaluate((el) => { el.value = "96"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await page.waitForTimeout(2000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.getDocument", { depth: -1 });
  let latest = [];
  cdp.on("LayerTree.layerTreeDidChange", (e) => { if (e.layers) latest = e.layers; });
  await cdp.send("LayerTree.enable");
  const variants = [
    ["as it is", ""],
    ["no ring", ".asset-card::after { display: none !important; }"],
    ["no name, no chip", ".asset-info, .asset-thumb .ext-chip { display: none !important; }"],
    ["no pictures", ".asset-thumb img { display: none !important; }"],
    ["card not clipped", ".asset-card, .thumb-slot { overflow: visible !important; }"],
    ["no blurred buttons", "* { backdrop-filter: none !important; }"],
    ["cards not positioned", ".asset-info, .asset-thumb .ext-chip, .asset-card::after { position: static !important; }"],
  ];
  for (const [name, css] of variants) {
    await page.evaluate((c) => { let st = document.getElementById("b2-probe"); if (!st) { st = document.createElement("style"); st.id = "b2-probe"; document.head.append(st); } st.textContent = c; }, css);
    await page.evaluate(() => { document.querySelector(".assets-scroll").scrollTop = 20000; });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { document.querySelector(".assets-scroll").scrollTop += 50; });
    await page.waitForTimeout(500);
    const layers = latest, why = new Map();
    for (const l of layers) {
      const r = await cdp.send("LayerTree.compositingReasons", { layerId: l.layerId }).catch((e) => ({ compositingReasonIds: [`(gone)`] }));
      const node = l.backendNodeId ? await cdp.send("DOM.describeNode", { backendNodeId: l.backendNodeId }).then(({ node: n }) => `${n.localName}${n.pseudoType ? `::${n.pseudoType}` : ""}${(n.attributes ?? []).reduce((a, v, i, all) => (i % 2 === 0 && v === "class" ? `.${all[i + 1].split(" ").join(".")}` : a), "")}`, () => "(node?)") : "";
      const k = `${(r.compositingReasonIds ?? r.compositingReasons ?? []).join(",") || "(no reason)"} ${node}${l.drawsContent ? "" : " [empty]"}`;
      why.set(k, (why.get(k) ?? 0) + 1);
    }
    const box = await page.locator(".assets-scroll").boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.evaluate(() => { const w = window; w.__f = []; w.__on = true; let last = performance.now(); const t = (n) => { w.__f.push(n - last); last = n; if (w.__on) requestAnimationFrame(t); }; requestAnimationFrame(t); });
    for (let i = 0; i < 60; i++) { await page.mouse.wheel(0, 200); await page.waitForTimeout(16); }
    const ms = await page.evaluate(() => { const w = window; w.__on = false; const f = w.__f.slice(1); return f.reduce((a, b) => a + b, 0) / f.length; });
    console.log(`layer probe, ${name}: ${layers.length} layers, ${(1000 / ms).toFixed(0)} FPS`);
    for (const [k, n] of [...why].sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`    ${String(n).padStart(4)}  ${k}`);
  }
  await page.evaluate(() => document.getElementById("b2-probe")?.remove());
  await cdp.detach();
}

// ---- scrolling the Library view (--scroll) ----
const scrollRows = [];
const timeRows = [];
async function scrollPass(page, mode, size, pass) {
  await page.locator(`.assets-view [data-layout="${mode}"], [data-layout="${mode}"]`).first().click();
  await page.locator(".assets-size input").evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event("input", { bubbles: true })); }, size);
  await page.evaluate(() => { document.querySelector(".assets-scroll").scrollTop = 0; });
  await page.waitForTimeout(2000);
  const box = (await page.locator(".assets-scroll").boundingBox());
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => {
    const w = window; w.__frames = []; w.__on = true; let last = performance.now();
    const tick = (t) => { w.__frames.push(t - last); last = t; if (w.__on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  // Where the time goes: the page's own counters (script, style, layout, and the rest of each task: paint and decoding), and for the
  // smallest thumbnails a profile of the script, its busiest functions with the code around them.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const before = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const profiling = mode === "grid" && size === 96;
  // (and a trace of the same: which of painting, decoding, rastering or the rest takes the time, by thread; ignored where it cannot run)
  const traced = [];
  const tracing = profiling && (await cdp.send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline,cc,blink,gpu,skia", transferMode: "ReportEvents" }).then(() => true, (e) => (console.log(`  (no trace: ${e.message})`), false)));
  if (tracing) cdp.on("Tracing.dataCollected", ({ value }) => traced.push(...value));
  // (how many composited layers the page has while it scrolls: what Layerize sorts the painted pieces into)
  let layers = 0, lastLayers = [];
  if (profiling) await cdp.send("LayerTree.enable").then(() => cdp.on("LayerTree.layerTreeDidChange", (e) => { if ((e.layers?.length ?? 0) >= layers) (layers = e.layers.length), (lastLayers = e.layers); }), () => undefined);
  if (profiling) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
  }
  const t0 = performance.now();
  const STEPS = 250, DELTA = 200; // (a wheel notch every 16 ms: a fast, steady scroll of about 50,000 px)
  for (let i = 0; i < STEPS; i++) { await page.mouse.wheel(0, DELTA); await page.waitForTimeout(16); }
  const secs = (performance.now() - t0) / 1000;
  const r = await page.evaluate(() => {
    const w = window; w.__on = false;
    const f = w.__frames.slice(1).sort((a, b) => a - b), sum = f.reduce((a, b) => a + b, 0);
    const sc = document.querySelector(".assets-scroll");
    return { fps: f.length / (sum / 1000), p95: f[Math.floor(f.length * 0.95)] ?? 0, worst: f[f.length - 1] ?? 0, long: f.filter((x) => x > 50).length, top: sc.scrollTop, height: sc.scrollHeight };
  });
  const after = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const d = (k) => ((after[k] ?? 0) - (before[k] ?? 0)) * 1000;
  const task = d("TaskDuration"), script = d("ScriptDuration"), style = d("RecalcStyleDuration"), lay = d("LayoutDuration");
  console.log(`  time in ${secs.toFixed(1)} s of scrolling: tasks ${task.toFixed(0)} ms = script ${script.toFixed(0)}, style ${style.toFixed(0)} (${after.RecalcStyleCount - before.RecalcStyleCount}x), layout ${lay.toFixed(0)} (${after.LayoutCount - before.LayoutCount}x), the rest (paint, decoding, other) ${(task - script - style - lay).toFixed(0)}; nodes ${after.Nodes}`);
  timeRows.push([`${mode === "grid" ? "Thumbnails" : "List"}, size ${size}`, pass, task.toFixed(0), script.toFixed(0), style.toFixed(0), lay.toFixed(0), (task - script - style - lay).toFixed(0)]);
  if (tracing) {
    const done = new Promise((ok) => cdp.once("Tracing.tracingComplete", ok));
    await cdp.send("Tracing.end");
    await done;
    const threads = new Map(traced.filter((e) => e.ph === "M" && e.name === "thread_name").map((e) => [`${e.pid}:${e.tid}`, e.args.name]));
    const by = new Map();
    for (const e of traced) if (e.ph === "X" && e.dur) { const k = `${e.name} @ ${threads.get(`${e.pid}:${e.tid}`) ?? e.tid}`; by.set(k, (by.get(k) ?? 0) + e.dur / 1000); }
    console.log(`  trace, ${pass} (total time by event and thread, ms; nested events counted in their parents too); at most ${layers} layers:`);
    for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`    ${v.toFixed(0).padStart(7)}  ${k}`);
    // why the layers are layers (Chromium's own reasons, counted over the most layers seen), and on which elements
    const why = new Map();
    for (const l of lastLayers) {
      const r = await cdp.send("LayerTree.compositingReasons", { layerId: l.layerId }).catch(() => null);
      let node = "";
      if (l.backendNodeId) node = await cdp.send("DOM.describeNode", { backendNodeId: l.backendNodeId }).then(({ node: n }) => `${n.localName}${(n.attributes ?? []).reduce((a, v, i, all) => (i % 2 === 0 && v === "class" ? `${a}.${all[i + 1].split(" ").join(".")}` : a), "")}`, () => "");
      const k = `${(r?.compositingReasonIds ?? r?.compositingReasons ?? ["?"]).join(",")} ${node}`.trim();
      why.set(k, (why.get(k) ?? 0) + 1);
    }
    console.log(`  layers, ${pass} (count, reasons, element):`);
    for (const [k, n] of [...why].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`    ${String(n).padStart(5)}  ${k}`);
  }
  if (profiling) {
    const { profile } = await cdp.send("Profiler.stop");
    printProfile(profile, pass);
  }
  await cdp.detach();
  // the cards in view once the wheel stops: how long until each shows its picture
  const t1 = performance.now();
  const waiting = () => page.evaluate(() => {
    const sc = document.querySelector(".assets-scroll").getBoundingClientRect();
    let n = 0;
    for (const c of document.querySelectorAll('[data-testid="asset-card"]')) {
      const b = c.getBoundingClientRect();
      if (b.bottom < sc.top || b.top > sc.bottom) continue;
      const img = c.querySelector(".asset-thumb img");
      if (!img || !img.getAttribute("src") || !img.complete || !img.naturalWidth) n++;
    }
    return n;
  });
  const atStop = await waiting();
  let left = atStop;
  while (left > 0 && performance.now() - t1 < 30_000) { await page.waitForTimeout(100); left = await waiting(); }
  const filled = left > 0 ? "over 30 s" : `${((performance.now() - t1) / 1000).toFixed(2)} s`;
  scrollRows.push([`${mode === "grid" ? "Thumbnails" : "List"}, size ${size}`, pass, `${r.fps.toFixed(0)}`, `${r.p95.toFixed(0)} ms`, `${r.worst.toFixed(0)} ms`, String(r.long), `${Math.round(r.top / secs).toLocaleString()} px/s`, `${atStop}`, filled]);
  console.log(`scroll ${mode} ${size} ${pass}: ${JSON.stringify(r)} cards waiting ${atStop}, all shown ${filled}`);
}
// ---- dragging a panel's edge over the grid (--scroll): frames and where their time goes, as for scrolling, to compare the two
const resizeRows = [];
async function resizePass(page, grip, size) {
  await page.locator(`.assets-view [data-layout="grid"], [data-layout="grid"]`).first().click();
  await page.locator(".assets-size input").evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event("input", { bubbles: true })); }, size);
  await page.waitForTimeout(2000);
  const g = page.locator(`.col-grip[data-grip="${grip}"]`);
  const b = (await g.count()) ? await g.boundingBox() : null;
  if (!b || !b.height) return console.log(`resize ${grip} ${size}: no grip shown`);
  // (the grip is a line of no width: what is pressed is its grab area, a strip just before it)
  const x = b.x - 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.evaluate(() => {
    const w = window; w.__frames = []; w.__on = true; let last = performance.now();
    const tick = (t) => { w.__frames.push(t - last); last = t; if (w.__on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const before = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const t0 = performance.now();
  // (pressed, then moved 4 px a step, 120 px one way and back, twice, a move every 16 ms; let go where it began)
  await page.mouse.down();
  const dir = grip === "side" ? 1 : -1;
  for (let lap = 0; lap < 2; lap++) for (const sign of [1, -1]) for (let i = 1; i <= 30; i++) { await page.mouse.move(x + dir * sign * (sign > 0 ? i : 30 - i) * 4, y); await page.waitForTimeout(16); }
  await page.mouse.up();
  await page.waitForTimeout(500); // (the grid takes its place once, when the edge is let go)
  const secs = (performance.now() - t0) / 1000;
  const r = await page.evaluate(() => {
    const w = window; w.__on = false;
    const f = w.__frames.slice(1).sort((a, b) => a - b), sum = f.reduce((a, b) => a + b, 0);
    return { fps: f.length / (sum / 1000), p95: f[Math.floor(f.length * 0.95)] ?? 0, worst: f[f.length - 1] ?? 0, long: f.filter((v) => v > 50).length };
  });
  const after = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  await cdp.detach();
  const d = (k) => ((after[k] ?? 0) - (before[k] ?? 0)) * 1000;
  const task = d("TaskDuration"), script = d("ScriptDuration"), style = d("RecalcStyleDuration"), lay = d("LayoutDuration");
  console.log(`resize ${grip} ${size}: ${JSON.stringify(r)}; in ${secs.toFixed(1)} s: tasks ${task.toFixed(0)} ms = script ${script.toFixed(0)}, style ${style.toFixed(0)} (${after.RecalcStyleCount - before.RecalcStyleCount}x), layout ${lay.toFixed(0)} (${after.LayoutCount - before.LayoutCount}x), the rest (paint, decoding, other) ${(task - script - style - lay).toFixed(0)}`);
  resizeRows.push([`${grip === "side" ? "Library panel" : "Details panel"}, size ${size}`, `${r.fps.toFixed(0)}`, `${r.p95.toFixed(0)} ms`, `${r.worst.toFixed(0)} ms`, String(r.long), task.toFixed(0), script.toFixed(0), style.toFixed(0), lay.toFixed(0), (task - script - style - lay).toFixed(0)]);
}
// ---- dragging pictures between a Pins window and the canvas (--scroll): how long each takes, and where the main thread spends it
const dragRows = [];
async function timedDrag(page, label, drag, placed) {
  await page.evaluate(() => {
    const w = window; w.__long = [];
    w.__longObs?.disconnect();
    w.__longObs = new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__long.push(e.duration); });
    w.__longObs.observe({ entryTypes: ["longtask"] });
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  await cdp.send("Profiler.start");
  const before = await page.evaluate(() => window.__canvastDebug.objects().length);
  const t0 = performance.now();
  await drag();
  const released = performance.now() - t0;
  await page.waitForFunction((n) => window.__canvastDebug.objects().length > n, before, { timeout: 60_000, polling: 20 });
  const total = performance.now() - t0;
  await page.evaluate(() => window.__canvastDebug.nextFrame());
  const drawn = performance.now() - t0;
  const { profile } = await cdp.send("Profiler.stop");
  await cdp.detach();
  const long = await page.evaluate(() => { window.__longObs.disconnect(); return window.__long; });
  console.log(`drag ${label}: released after ${released.toFixed(0)} ms, placed after ${total.toFixed(0)} ms, drawn after ${drawn.toFixed(0)} ms; long tasks ${long.length}, longest ${Math.max(0, ...long).toFixed(0)} ms, together ${long.reduce((a, b) => a + b, 0).toFixed(0)} ms`);
  printProfile(profile, `drag ${label}`);
  dragRows.push([label, released.toFixed(0), total.toFixed(0), drawn.toFixed(0), String(long.length), Math.max(0, ...long).toFixed(0)]);
  return placed;
}
async function dragPasses(page) {
  await page.evaluate(() => window.__canvastDebug.setView("canvas"));
  // a Pins window on all the pictures, and one on the canvas
  await page.evaluate(() => window.__canvastDebug.runCommand("pins.open", { source: "all" }, "test"));
  const lib = page.locator('[data-testid="pins"]').first();
  const card = lib.locator('[data-testid="asset-card"]').first();
  await card.waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500); // (its thumbnails loaded)
  const canvas = page.locator("#canvas");
  const cb = await canvas.boundingBox();
  // (the app's own handling of a drag, by the events a drag gives: its start on the card, its drop on the canvas; the system's part of a
  // drag, which the test driver cannot do in the desktop app, is left out)
  const startMs = await card.evaluate((el) => {
    const t = performance.now();
    el.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: (window.__dt = new DataTransfer()) }));
    return performance.now() - t;
  });
  console.log(`drag start on a Pins card: ${startMs.toFixed(0)} ms in its handler`);
  await timedDrag(page, "from a Pins window's pictures onto the canvas", () => canvas.evaluate((el, at) => {
    const dt = window.__dt;
    const r = el.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width * at.x, clientY: r.top + r.height * at.y };
    el.dispatchEvent(new DragEvent("dragover", o));
    el.dispatchEvent(new DragEvent("drop", o));
    document.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt }));
  }, { x: 0.3, y: 0.5 }));
  await page.evaluate(() => window.__canvastDebug.runCommand("pins.open", {}, "test"));
  const pinned = page.locator(".pins-canvas").first();
  await pinned.waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  // the picture just placed, dragged off the canvas onto the pinned canvas (pressed off its middle: the middle of a selection turns it)
  const id = await page.evaluate(() => window.__canvastDebug.objects().at(-1).id);
  await page.evaluate((i) => window.__canvastDebug.select([i]), id);
  await page.evaluate(() => window.__canvastDebug.nextFrame());
  const box = await page.evaluate((i) => window.__canvastDebug.objectScreen(i).box, id);
  const from = { x: cb.x + (box.minX + box.maxX) / 2 - (box.maxX - box.minX) / 4, y: cb.y + (box.minY + box.maxY) / 2 + (box.maxY - box.minY) / 4 };
  const pb = await pinned.boundingBox();
  const to = { x: pb.x + pb.width / 2, y: pb.y + pb.height / 2 };
  await timedDrag(page, "from the canvas onto a pinned canvas", async () => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= 20; i++) { await page.mouse.move(from.x + ((to.x - from.x) * i) / 20, from.y + ((to.y - from.y) * i) / 20); await page.waitForTimeout(16); }
    await page.mouse.up();
  });
}
if (SCROLL) {
  for (const pass of ["first time", "again"])
    for (const mode of ["grid", "list"])
      for (const size of [96, 240]) await scrollPass(s.page, mode, size, pass);
  await layerProbe(s.page).catch((e) => console.log(`layer probe stopped: ${e.message.split("\n")[0]}`));
  for (const grip of ["side", "insp"]) for (const size of [96, 240]) await resizePass(s.page, grip, size);
  await dragPasses(s.page).catch((e) => console.log(`drag passes stopped: ${e.message.split("\n")[0]}`));
  note("after scrolling: page heap", await heap(s.page));
}
await s.page.evaluate(() => window.__canvastDebug.flushStorage());
await s.app.close();

s = await open("device-a");
note("second open: page ready", s.ready);
note("second open: the Library view shows every item", s.listed);
note("second open: page heap", await heap(s.page));
let t = performance.now();
// (an outside file is imported: it is decoded, so it must be a picture; a tiny PNG)
writeFileSync(join(dir, "library", "bench_00000", "outside.png"), Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005fe02fe0d1d71e40000000049454e44ae426082", "hex"));
// (a step that never ends is reported, and the rest still runs: the tables are printed)
const outside = await s.until(N + 1).then(() => ms(t), (e) => `not shown: ${e.message.split("\n")[0]}`);
note("a file put into library/ from outside, until the Library view shows it", outside);
const hash = await s.page.locator('[data-testid="asset-card"]').first().getAttribute("data-hash");
t = performance.now();
await s.page.evaluate((h) => window.__canvastDebug.libraryOp("rename", h, "renamed in the bench.png"), hash);
await s.page.evaluate(() => window.__canvastDebug.flushStorage());
note("one rename, until written to the folder", ms(t));
await s.app.close();

console.log(`\n| ${N.toLocaleString()} items | time |\n| --- | --- |\n${results.map(([a, b]) => `| ${a} | ${b} |`).join("\n")}`);
if (timeRows.length) console.log(`\n| Where the time went (ms) | Pass | Tasks | Script | Style | Layout | Paint, decoding, other |\n| --- | --- | --- | --- | --- | --- | --- |\n${timeRows.map((r) => `| ${r.join(" | ")} |`).join("\n")}`);
if (scrollRows.length) console.log(`\n| Scrolling ${N.toLocaleString()} items | Pass | FPS | Slowest 5 % | Slowest | Frames over 50 ms | Speed | Cards waiting at stop | Until all shown |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n${scrollRows.map((r) => `| ${r.join(" | ")} |`).join("\n")}`);
if (resizeRows.length) console.log(`\n| Dragging a panel edge over ${N.toLocaleString()} items | FPS | Slowest 5 % | Slowest | Frames over 50 ms | Tasks (ms) | Script | Style | Layout | Paint, decoding, other |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n${resizeRows.map((r) => `| ${r.join(" | ")} |`).join("\n")}`);
if (dragRows.length) console.log(`\n| Dragging a picture (${N.toLocaleString()} items in the library) | Let go after (ms) | Placed after | Drawn after | Long tasks | Longest (ms) |\n| --- | --- | --- | --- | --- | --- |\n${dragRows.map((r) => `| ${r.join(" | ")} |`).join("\n")}`);
if (!args.includes("--keep")) for (const d of [dir, `${dir}-device-a`]) rmSync(d, { recursive: true, force: true });
