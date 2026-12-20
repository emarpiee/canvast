#!/usr/bin/env node
// How long simple clicks take in the desktop app on a very large workspace (B85): a person's own grows to tens of thousands of files and
// tens of gigabytes, and they feel a pause of a second or more on plain buttons and when they make a note. Each action is done with real
// input (a click, typing), timed from the click until its result shows, and then watched until all is quiet: the page's long tasks, how
// long the app's main process could not answer (its event loop held), and each call from the page to the main process that took long.
//   node scripts/bench-click.mjs --dir <folder> [--pictures N] [--notes N] [--big N] [--big-mb MB] [--build <test-builds/… | dist-desktop>]
//                                [--boards N] [--reuse] [--settle s] [--profile] [--strace] [--slow-fsync ms --shim <lib.so>] [--keep]
// --boards N: N new boards of 1,000 placed pictures each, made on the first open. The folder is made once (a marker keeps its sizes) and opened twice: the first open builds this device's copy of the library, the
// second is a day of work, the one measured (--reuse: this device's copy kept from a run before). --profile saves CPU profiles of each action
// (page and main process) next to the folder. --strace counts the main process's disk calls, but slows them: its times are not the app's.
// --slow-fsync: each disk sync made that much slower by a preloaded library of your own (fsync and fdatasync wrapped), as a slower disk.
import { _electron as electron } from "@playwright/test";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { bytesOf, makeBigWorkspace, readMarker } from "./lib/bench-big-workspace.mjs";

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const sizes = { pictures: Number(opt("--pictures", 20000)), notes: Number(opt("--notes", 3000)), big: Number(opt("--big", 200)), bigMB: Number(opt("--big-mb", 100)) };
const dir = resolve(opt("--dir", "/tmp/canvast-big"));
const PROFILE = args.includes("--profile");
/** --strace: the disk calls of the app's main process during each action (fsync, rename, unlink, open for writing), counted by strace. */
const STRACE = args.includes("--strace");
const pick = () => {
  const b = opt("--build", null);
  if (b) return existsSync(join(b, "desktop")) ? join(b, "desktop") : b;
  const snaps = existsSync("test-builds") ? readdirSync("test-builds").filter((d) => existsSync(join("test-builds", d, "desktop"))).sort() : [];
  return snaps.length ? join("test-builds", snaps.pop(), "desktop") : "dist-desktop";
};
const build = resolve(pick());
const marker = join(dir, ".bench-big.json");
const results = [];
const note = (what, value) => (results.push([what, value]), console.log(`${what}: ${value}`));
const s1 = (ms) => `${(ms / 1000).toFixed(2)} s`;

if (JSON.stringify(readMarker(marker)) !== JSON.stringify(sizes)) {
  const t = performance.now();
  const items = makeBigWorkspace(dir, sizes);
  writeFileSync(marker, JSON.stringify(sizes));
  console.log(`made ${items.length.toLocaleString()} files, ${(bytesOf(items) / 2 ** 30).toFixed(1)} GB, in ${s1(performance.now() - t)}`);
}

// ---- the app, with its main process watched ----
async function open(device, { wait = true } = {}) {
  const t = performance.now();
  const app = await electron.launch({
    args: [build, `--workspace=${dir}`, `--user-data-dir=${dir}-${device}`],
    env: { ...process.env, CANVAST_HASH: "#debug", CANVAST_NO_OPEN: "1", ...(opt("--slow-fsync", null) && opt("--shim", null) ? { LD_PRELOAD: resolve(opt("--shim")), SLOW_FSYNC_MS: opt("--slow-fsync") } : {}) },
    timeout: 600_000,
  });
  const page = await app.firstWindow({ timeout: 600_000 });
  // (a build with timing marks, ⏱name ms, logs them: summed per action)
  page.on("console", (m) => { const t = m.text().match(/^⏱(\S+) (\d+)/); if (t && globalThis.__marks) { const c = (globalThis.__marks[t[1]] ??= [0, 0]); c[0]++; c[1] += Number(t[2]); } });
  page.on("console", (m) => /error/i.test(m.type()) && console.log(`  [page ${m.type()}] ${m.text().slice(0, 300)}`));
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.setContentSize(1400, 900); });
  page.setDefaultTimeout(600_000);
  await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined" && !document.querySelector(".boot-screen:not([hidden]), .startup-screen:not([hidden])"), null, { timeout: 1_800_000, polling: 250 });
  const ready = performance.now() - t;
  // The main process: how long its event loop is held (a timer every 10 ms, its lateness), and every page call (ipcMain.handle) that
  // takes more than 30 ms: its channel, its first argument (the op) and its time.
  await app.evaluate(({ ipcMain }) => {
    const g = globalThis;
    g.__b = { lag: [], calls: [], n: {} };
    let last = performance.now();
    setInterval(() => { const now = performance.now(), late = now - last - 10; if (late > 30) g.__b.lag.push([now, late]); last = now; }, 10);
    const handlers = ipcMain._invokeHandlers;
    for (const [ch, fn] of handlers) {
      handlers.set(ch, async (e, ...a) => {
        const t0 = performance.now();
        try { return await fn(e, ...a); } finally {
          const d = performance.now() - t0;
          const k = `${ch}${typeof a[0] === "string" && !a[0].includes("/") ? ` ${a[0]}` : ""}`;
          const c = (g.__b.n[k] ??= [0, 0]); c[0]++; c[1] += d;
          if (d > 30) g.__b.calls.push([t0, d, ch, typeof a[0] === "string" ? a[0].slice(0, 60) : typeof a[0], Array.isArray(a[1]) ? a[1].length : typeof a[1] === "string" ? a[1].slice(0, 40) : ""]);
        }
      });
    }
  });
  // The page: its long tasks (over 50 ms), with the time each started; and each write to its own storage (IndexedDB), by store.
  await page.evaluate(() => {
    window.__idb = new Map();
    const tx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, o) {
      if (mode === "readwrite") { const k = `${[].concat(stores).join("+")}${o?.durability === "strict" ? " (strict)" : ""}`; window.__idb.set(k, (window.__idb.get(k) ?? 0) + 1); }
      return tx.call(this, stores, mode, o);
    };
    window.__long = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: false });
  });
  return { app, page, ready };
}

/** Starts watching: the profiles too when asked. */
async function begin(s) {
  globalThis.__marks = {};
  if (STRACE) {
    const pid = s.app.process().pid;
    const tids = readdirSync(`/proc/${pid}/task`);
    s.strace = spawn("strace", ["-f", "-qq", "-y", "-e", "trace=fsync,fdatasync,rename,renameat,renameat2,unlink,unlinkat", "-o", `${dir}-strace.txt`, ...tids.flatMap((t) => ["-p", t])], { stdio: "ignore" });
    await new Promise((r) => setTimeout(r, 700));
  }
  await s.page.evaluate(() => { window.__long = []; window.__t0 = performance.now(); window.__idb.clear(); });
  await s.app.evaluate(() => { globalThis.__b.lag = []; globalThis.__b.calls = []; globalThis.__b.n = {}; globalThis.__b.t0 = performance.now(); });
  if (PROFILE) {
    s.cdp ??= await s.page.context().newCDPSession(s.page);
    await s.cdp.send("Profiler.enable"); await s.cdp.send("Profiler.setSamplingInterval", { interval: 250 }); await s.cdp.send("Profiler.start");
    await s.app.evaluate(async () => {
      const req = process.mainModule?.require ?? globalThis.require;
      const inspector = req("node:inspector");
      const sess = new inspector.Session(); sess.connect();
      const post = (m, p = {}) => new Promise((ok, no) => sess.post(m, p, (err, r) => (err ? no(err) : ok(r))));
      await post("Profiler.enable"); await post("Profiler.setSamplingInterval", { interval: 250 }); await post("Profiler.start");
      globalThis.__prof = { sess, post };
    });
  }
}

/** What happened since `begin`, after all is quiet (no long task and no held main process for `quiet` ms, at most `limit` ms). */
async function end(s, name, { quiet = 1200, limit = 30_000 } = {}) {
  const t = performance.now();
  for (;;) {
    await s.page.waitForTimeout(200);
    const lastPage = await s.page.evaluate(() => Math.max(window.__t0, ...window.__long.map(([a, d]) => a + d)) - performance.now());
    const lastMain = await s.app.evaluate(() => { const b = globalThis.__b; return Math.max(b.t0, ...b.lag.map(([a]) => a), ...b.calls.map(([a, d]) => a + d)) - performance.now(); });
    if ((lastPage > -1e9 && -lastPage > quiet && -lastMain > quiet) || performance.now() - t > limit) break;
  }
  const long = await s.page.evaluate(() => window.__long.map(([a, d]) => [a - window.__t0, d]));
  s.idb = await s.page.evaluate(() => [...window.__idb].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}× ${k}`).join(", "));
  if (s.strace) {
    s.strace.kill("SIGINT");
    await new Promise((r) => s.strace.on("exit", r));
    const lines = readFileSync(`${dir}-strace.txt`, "utf8").split("\n");
    const count = (re) => lines.filter((l) => re.test(l)).length;
    s.disk = { fsync: count(/\b(fsync|fdatasync)\(/), rename: count(/\brename(at2?)?\(/), unlink: count(/\bunlink(at)?\(/) };
    // (where the syncs went: the file each one was for, grouped by its folder)
    const where = new Map();
    for (const l of lines) { const m = l.match(/\b(?:fsync|fdatasync)\(\d+<([^>]*)>/); if (m) { const k = m[1].replace(dir, "<workspace>").replace(/\/[^/]*$/, "/").replace(/[0-9a-f]{6,}/g, "#"); where.set(k, (where.get(k) ?? 0) + 1); } }
    s.syncWhere = [...where].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${n}× ${k}`).join(", ");
    s.strace = null;
  } else s.disk = null;
  const main = await s.app.evaluate(() => { const b = globalThis.__b; return { lag: b.lag.map(([a, d]) => [a - d - b.t0, d]), calls: b.calls.map(([a, d, ...r]) => [a - b.t0, d, ...r]), n: b.n }; });
  if (PROFILE) {
    const page = (await s.cdp.send("Profiler.stop")).profile;
    writeFileSync(`${dir}-prof-${name}.page.cpuprofile`, JSON.stringify(page));
    const mainProf = await s.app.evaluate(async () => { const r = await globalThis.__prof.post("Profiler.stop"); globalThis.__prof.sess.disconnect(); return JSON.stringify(r.profile); });
    writeFileSync(`${dir}-prof-${name}.main.cpuprofile`, mainProf);
  }
  return { long, main };
}

const sum = (a) => a.reduce((x, [, d]) => x + d, 0);
const max = (a) => a.reduce((x, [, d]) => Math.max(x, d), 0);

/** One action: `act` does it with real input, `shown` (in the page) says when its result shows. */
async function action(s, name, act, shown, arg) {
  await s.page.waitForTimeout(1500);
  await begin(s);
  const t = performance.now();
  await act();
  await s.page.waitForFunction(shown, arg, { timeout: 60_000, polling: "raf" }).catch(async (e) => {
    await s.page.screenshot({ path: `${dir}-fail-${name.replace(/\W+/g, "_")}.png` });
    console.log(`  ${name}: never showed (${e.message.split("\n")[0]}); focus on ${await s.page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200))}`);
  });
  const visible = performance.now() - t;
  const { long, main } = await end(s, name.replace(/\W+/g, "_"));
  // (a write of the person's data made while no command ran: the app's own check, ADR 0205)
  const outside = await s.page.evaluate(() => window.__canvastDebug.editsOutsideCommands());
  if (outside.length > (s.outsideSeen ?? 0)) for (const o of outside.slice(s.outsideSeen ?? 0)) console.log(`    EDIT OUTSIDE A COMMAND: ${o.split("\n").join("\n      ")}`);
  s.outsideSeen = outside.length;
  const row = [name, s1(visible), `${long.length} / ${Math.round(sum(long))} ms (worst ${Math.round(max(long))})`, `${Math.round(sum(main.lag))} ms (worst ${Math.round(max(main.lag))})`, s.disk ? `${s.disk.fsync} / ${s.disk.rename} / ${s.disk.unlink}` : "-"];
  note(name, row.slice(1).join(" | "));
  results.at(-1).push(row);
  console.log(`    page calls to the main process: ${Object.entries(main.n).sort((a, b) => b[1][1] - a[1][1]).slice(0, 6).map(([k, [n, ms]]) => `${k} ${n}× ${Math.round(ms)} ms`).join(", ")}`);
  if (Object.keys(globalThis.__marks).length) console.log(`    timing marks: ${Object.entries(globalThis.__marks).map(([k, [n, ms]]) => `${k} ${n}× ${ms} ms`).join(", ")}`);
  if (s.syncWhere) console.log(`    disk syncs: ${s.syncWhere}`);
  if (s.idb) console.log(`    storage writes (IndexedDB): ${s.idb}`);
  for (const [at, d, ch, op, a] of main.calls.sort((x, y) => y[1] - x[1]).slice(0, 6)) console.log(`    main call ${Math.round(d)} ms at +${Math.round(at)}: ${ch} ${op} ${a}`);
  for (const [at, d] of long.sort((x, y) => y[1] - x[1]).slice(0, 4)) console.log(`    page long task ${Math.round(d)} ms at +${Math.round(at)}`);
  return row;
}

const click = async (s, locator) => {
  const l = s.page.locator(locator).first();
  await l.waitFor({ state: "visible" });
  await l.scrollIntoViewIfNeeded(); // (a button low in a panel that scrolls)
  const b = await l.boundingBox();
  await s.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
};

// ---- first open: this device's copy is built ----
console.log(`build: ${build}\nfolder: ${dir} (${JSON.stringify(sizes)})`);
const total = sizes.pictures + sizes.notes + sizes.big;
let s;
if (!args.includes("--reuse") || !existsSync(`${dir}-device-a`)) {
  rmSync(`${dir}-device-a`, { recursive: true, force: true });
  s = await open("device-a");
  note("first open: page ready", s1(s.ready));
  await s.page.evaluate(() => window.__canvastDebug.setView("assets"));
  const t1 = performance.now();
  await s.page.waitForFunction((n) => Number((document.querySelector('.library-view:not(.is-embedded) [data-testid="assets-count"]')?.textContent ?? "").replace(/[^0-9]/g, "")) >= n, total, { timeout: 1_800_000, polling: 1000 });
  note("first open: the Library lists every item", s1(performance.now() - t1));
  await s.page.waitForTimeout(5000);
  await s.app.close();


  // (the thumbnails of every item are made once, in the background, a while after the first open: waited for, so what is measured is a
  // day of work, not this device's first hours)
  s = await open("device-a");
  let was = -1;
  for (let n = await s.page.evaluate(() => window.__canvastDebug.setView("assets")); ; await s.page.waitForTimeout(10_000)) {
    n = (await s.page.evaluate(() => window.__canvastDebug.thumbRecords())).length;
    console.log(`  thumbnails made: ${n}`);
    if (n === was) break;
    was = n;
  }
  // (--boards N: N boards of 1,000 placed pictures each, as reference boards are: every placed picture is a use the library counts)
  const boards = Number(opt("--boards", 0));
  if (boards) {
    const hashes = await s.page.evaluate(async () => (await window.__canvastDebug.catalogEntries()).filter((e) => e.state === "active" && /\.png$/.test(e.name)).map((e) => e.hash));
    for (let b = 0; b < boards; b++) {
      await s.page.evaluate(() => window.__canvastDebug.setView("assets"));
      const from = (b * 1000) % Math.max(1, hashes.length - 1000);
      await s.page.evaluate((h) => window.__canvastDebug.runCommand("library.placeOn", { hashes: h, where: "new-board" }), hashes.slice(from, from + 1000));
      await s.page.waitForTimeout(3000);
      await s.page.evaluate(() => window.__canvastDebug.flushStorage());
    }
    console.log(`  placed ${boards * 1000} pictures on ${boards} boards`);
  }
  await s.app.close();
}
// ---- second open: a day of work ----
s = await open("device-a");
note("second open: page ready", s1(s.ready));
await s.page.evaluate(() => window.__canvastDebug.setSetting("notes.editorMode", "live"));
const heap = () => s.page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 2 ** 20));
// (the Notes view reads every note once, in the moments the app is idle, after it opens: let it finish, as on a day of work)
await s.page.waitForTimeout(Number(opt("--settle", 45)) * 1000);

const rows = [];
rows.push(await action(s, "Library button (canvas to Library)", () => click(s, '[data-testid="view-assets"]'), () => document.querySelectorAll('.library-view:not(.is-embedded) [data-testid="asset-card"]').length > 0));
rows.push(await action(s, "Notes button (Library to Notes)", () => click(s, '[data-testid="view-notes"]'), () => document.querySelectorAll("#notes-view .pl-note[data-note]").length > 0));
await s.page.evaluate(() => (window.__untitled = [...document.querySelectorAll("#notes-view button")].filter((b) => /^Close Untitled/i.test(b.getAttribute("aria-label") ?? "")).length));
rows.push(await action(s, "New note (+ in the Notes view)", () => click(s, "#notes-view [data-new-note]"), () => [...document.querySelectorAll("#notes-view button")].filter((b) => /^Close Untitled/i.test(b.getAttribute("aria-label") ?? "")).length > window.__untitled));
console.log(`    focus after the new note: ${await s.page.evaluate(() => document.activeElement?.className)}`);
await s.page.locator("#notes-view .me-preview:visible, #notes-view .cm-content:visible").first().click({ timeout: 5000 }).catch((e) => console.log(`  no editor to click: ${e.message.split("\n")[0]}`));
await s.page.evaluate(() => (window.__untitled = [...document.querySelectorAll("#notes-view button")].filter((b) => /^Close Untitled/i.test(b.getAttribute("aria-label") ?? "")).length));
rows.push(await action(s, "New note again", () => click(s, "#notes-view [data-new-note]"), () => [...document.querySelectorAll("#notes-view button")].filter((b) => /^Close Untitled/i.test(b.getAttribute("aria-label") ?? "")).length > window.__untitled));
rows.push(await action(s, "Typing a line in the note", () => s.page.keyboard.type("A first line of words."), () => (document.querySelector("#notes-view .pl-group.is-active .pl-tab-page:not([hidden])")?.textContent ?? "").includes("A first line of words.")));
rows.push(await action(s, "Save the note (Ctrl+S)", () => s.page.keyboard.press("Control+s"), () => true));
rows.push(await action(s, "Canvas button (Notes to canvas)", () => click(s, '[data-testid="view-canvas"]'), () => document.querySelector("#notes-view")?.offsetParent == null));
rows.push(await action(s, "Settings button", () => click(s, '[data-testid="view-settings"]'), () => !!document.querySelector('[role="tab"]')));
rows.push(await action(s, "Library button again", () => click(s, '[data-testid="view-assets"]'), () => document.querySelectorAll('.library-view:not(.is-embedded) [data-testid="asset-card"]').length > 0));
rows.push(await action(s, "Click a card (select it)", () => click(s, '.library-view:not(.is-embedded) [data-testid="asset-card"]'), () => !!document.querySelector('.library-view:not(.is-embedded) [data-testid="asset-card"][aria-pressed="true"]')));
rows.push(await action(s, "Search the Library (type a word)", async () => { await click(s, '[data-testid="assets-search"]'); await s.page.keyboard.type("note_0001"); }, () => document.querySelectorAll('.library-view:not(.is-embedded) [data-testid="asset-card"]').length > 0 && document.querySelectorAll('.library-view:not(.is-embedded) [data-testid="asset-card"]').length < 50));
rows.push(await action(s, "Clear the search", async () => { await s.page.keyboard.press("Control+a"); await s.page.keyboard.press("Backspace"); }, () => document.querySelectorAll('.library-view:not(.is-embedded) [data-testid="asset-card"]').length > 50));
rows.push(await action(s, "Add a tag (type, Enter)", async () => { await click(s, '[data-testid="asset-tag-input"]'); await s.page.keyboard.type("speedtag"); await s.page.keyboard.press("Enter"); }, () => (document.querySelector('[data-testid="asset-inspector"]')?.textContent ?? "").includes("speedtag")));
// (a picture next: found by a search, so it is in view whatever came before it)
await s.page.locator('[data-testid="assets-search"]').fill("b00003");
await s.page.waitForTimeout(1500);
await s.page.locator('.library-view:not(.is-embedded) [data-testid="asset-card"][data-name$=".png"]').first().click();
await s.page.waitForFunction(() => /\.png$/.test(document.querySelector('.library-view:not(.is-embedded) [data-testid="asset-card"][aria-pressed="true"]')?.dataset.name ?? ""), null, { timeout: 30_000 });
await s.page.waitForTimeout(1000);
// (the dialog opened and the name typed first: what is timed is the press of its button, as for the delete below)
await click(s, '[data-testid="asset-rename"]');
await s.page.getByLabel("New name", { exact: true }).fill("b00003 renamed by bench", { timeout: 30_000 });
rows.push(await action(s, "Rename an item (its OK pressed)", () => click(s, '[data-testid="rename-ok"]'), () => !!document.querySelector('.library-view:not(.is-embedded) [data-testid="asset-card"][data-name^="b00003 renamed by bench"]')));
const gone = await s.page.evaluate(() => document.querySelector('.library-view:not(.is-embedded) [data-testid="asset-card"][aria-pressed="true"]')?.dataset.hash);
await click(s, '[data-testid="asset-delete"]');
await s.page.locator('[data-testid="confirm-ok"]').waitFor();
rows.push(await action(s, "Delete an item used on canvases (its OK pressed)", () => click(s, '[data-testid="confirm-ok"]'), (h) => !document.querySelector(`.library-view:not(.is-embedded) [data-testid="asset-card"][data-hash="${h}"]`), gone));
rows.push(await action(s, "Canvas button (Library to canvas)", () => click(s, '[data-testid="view-canvas"]'), () => document.querySelector(".library-view:not(.is-embedded)")?.offsetParent == null));
note("page heap after", `${await heap()} MB`);
// At rest (B68): 30 s with nothing done, then each process's memory as the system counts it.
await s.page.waitForTimeout(30_000);
const metrics = await s.app.evaluate(({ app }) => app.getAppMetrics().map((m) => [m.type, Math.round(m.memory.workingSetSize / 1024)]));
note("memory at rest (MB)", `${metrics.map(([t, mb]) => `${t} ${mb}`).join(", ")}; total ${metrics.reduce((a, [, mb]) => a + mb, 0)}`);

console.log(`\n| ${total.toLocaleString()} files, ${(sizes.pictures * 30 / 2 ** 20 + sizes.big * sizes.bigMB / 1024).toFixed(1)} GB | Until it shows | Page long tasks | Main process held | Disk syncs / renames / deletes |\n| --- | --- | --- | --- | --- |\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}`);
await s.app.close();
if (!args.includes("--keep")) for (const d of [`${dir}-device-a`]) rmSync(d, { recursive: true, force: true });
