// A heavy canvas measured as a person uses it, two builds on the same machine one after the other (runs on GitHub: the `Bench pan`
// workflow, scene canvas): all of it in view, each heavy sheet in view and zoomed far into it; panned by hand, zoomed by the wheel, and edited (an item
// dragged, recoloured, a line drawn, an item moved in the layers), with an AI agent drawing beside it. For each: frames a second, frame times,
// the longest stop, how long until the view is sharp again, and what the page still does at rest. Pictures of the sheets named are compared.
// The canvas is drawn by the run itself, the same in both (`draw` below): about 15,000 items of the kinds a detailed drawing is made of.
// node scripts/bench-canvas.mjs <out> <name>=<build dir> [<name>=<build dir>…]
// BENCH_CANVAS: a .canvast to open in its place (a person's own canvas: then no picture of it is kept, only numbers). BENCH_GPU=1: drawn by an
// emulated graphics chip, whose memory is a process's own, so what a canvas asks of a real one is seen (its speed is not a real chip's).
// BENCH_SHEETS: names of sheets, apart by |; BENCH_PROFILE=1: also a CPU profile of each run, and where its time went.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [outDir, ...builds] = process.argv.slice(2), out = resolve(outDir ?? "bench-canvas"), SHEETS = (process.env.BENCH_SHEETS ?? "Street|Room").split("|"), PROFILE = process.env.BENCH_PROFILE === "1", FILE = process.env.BENCH_CANVAS, GPU = process.env.BENCH_GPU === "1";
const CHIP = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"];
mkdirSync(out, { recursive: true });
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0; };
/** Numbers 0 to 1, the same in every run. */
const random = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
/**
 * Two heavy sheets and some lighter ones: thousands of thin tapered see-through strokes (hair, rain, straw), groups of hundreds of strokes
 * blurred as one picture, wide glows that blend, meshes, surfaces, an objects fill of many copies, clips.
 */
async function draw(run) {
  const rnd = random(7), ok = async (id, o) => { const r = await run(id, o); if (!r.ok) throw new Error(`${id}: ${r.error}`); return r; }, colour = () => `#${[0, 1, 2].map(() => Math.floor(40 + rnd() * 200).toString(16).padStart(2, "0")).join("")}`;
  const page = async (name, x, y, fill) => (await ok("item.create", { kind: "sheet", sheet: "canvas", x, y, w: 1600, h: 1000, fill, name })).made[0];
  const strokes = (sheet, n, o = {}) => ok("strokes.create", { sheet, width: 1.6, taper: "end", opacity: 0.5, strokes: Array.from({ length: n }, () => { const x = (o.x ?? 0) + rnd() * (o.w ?? 1600), y = (o.y ?? 0) + rnd() * (o.h ?? 1000), l = 20 + rnd() * 60, a = o.way ?? rnd() * 6.283; return { color: colour(), points: [0, 1, 2, 3, 4].map((k) => [x + Math.cos(a + k * 0.12) * l * (k / 4), y + Math.sin(a + k * 0.12) * l * (k / 4)]) }; }) });
  const shape = (sheet, kind, x, y, w, h, fill, o = {}) => ok("item.create", { kind, sheet, x, y, w, h, fill, stroke: null, ...o });
  const glow = async (sheet, n, blend) => { for (let i = 0; i < n; i++) { const g = (await shape(sheet, "ellipse", rnd() * 1300, rnd() * 700, 200 + rnd() * 400, 150 + rnd() * 300, colour(), { opacity: 0.4 })).made[0]; await ok("item.setEffects", { ids: [g], blur: 40, unit: "px" }); await ok("layer.setBlend", { ids: [g], blend }); } };
  const mesh = () => ({ type: "mesh", colours: Array.from({ length: 4 }, () => Array.from({ length: 4 }, colour)) });
  const street = await page("Street", 0, 0, "#101828");
  await shape(street, "rect", 0, 0, 1600, 1000, mesh());
  for (let i = 0; i < 160; i++) await shape(street, "rect", rnd() * 1550, rnd() * 600, 10 + rnd() * 40, 10 + rnd() * 60, colour(), { opacity: 0.6 });
  for (let k = 0; k < 6; k++) { const g = (await strokes(street, 480, { x: k * 250, y: 620, w: 320, h: 360, way: 0 })).value.group; await ok("item.setEffects", { ids: [g], blur: 3, unit: "px", as: "group" }); }
  for (let k = 0; k < 2; k++) await strokes(street, 1500, { way: 1.4 });
  await glow(street, 14, "screen");
  const room = await page("Room", 1900, 0, "#e8dcc8");
  for (let i = 0; i < 6; i++) await shape(room, "rect", (i % 3) * 520, Math.floor(i / 3) * 480, 500, 460, mesh());
  for (const [i, kind] of ["denim", "wool", "canvas", "leather", "paper", "noise"].entries()) { const c = (await shape(room, "rect", 60 + i * 250, 300, 220, 260, colour())).made[0]; await ok("item.setEffects", { ids: [c], surface: { kind, strength: 50 } }); }
  const motif = (await shape(room, "star", 40, 900, 40, 40, colour())).made[0], second = (await shape(room, "ellipse", 100, 900, 40, 40, colour())).made[0];
  await shape(room, "rect", 0, 0, 1600, 280, { type: "texture", src: { kind: "objects", ids: [motif, second] }, tile: "hex-v", scale: 0.1, vary: { rotation: 40, size: 0.2 } });
  for (let k = 0; k < 2; k++) await strokes(room, 1300, { x: 300, y: 560, w: 900, h: 400 });
  await glow(room, 8, "multiply");
  for (let i = 0; i < 9; i++) await strokes(await page(`Sheet ${i + 1}`, (i % 5) * 1900, 1300 + Math.floor(i / 5) * 1300, "#ffffff"), 620, {});
  await run("select.none");
}
const all = {};
for (const b of builds) {
  const [name, dir] = b.split("="), rows = [], shots = {};
  const browser = await chromium.launch({ headless: !GPU, args: GPU ? CHIP : process.env.BENCH_CPU === "1" ? ["--disable-accelerated-2d-canvas"] : [] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => console.log(`page error: ${e}`));
  // (every canvas the app makes: how many px they hold together, and how many were asked for in all: four bytes each on a real chip)
  await page.addInitScript(() => {
    const live = new Set(), P = HTMLCanvasElement.prototype, made = (window.__px = { asked: 0, peak: 0, big: 0 }), size = new WeakMap();
    let held = 0;
    const gone = new FinalizationRegistry((h) => { held -= h.n; live.delete(h); });
    for (const k of ["width", "height"]) {
      const d = Object.getOwnPropertyDescriptor(P, k);
      Object.defineProperty(P, k, { ...d, set(v) {
        d.set.call(this, v);
        let h = size.get(this);
        if (!h) size.set(this, (h = { n: 0 })), live.add(h), gone.register(this, h);
        const n = this.width * this.height;
        held += n - h.n, (h.n = n), (made.asked += n), (made.peak = Math.max(made.peak, held)), (made.big = Math.max(made.big, n));
      } });
    }
    window.__held = () => held;
  });
  const procs = await browser.newBrowserCDPSession();
  /** MB each kind of the browser's processes holds now, and the most it has held. */
  const memory = async () => { const m = {}; for (const { type, id } of (await procs.send("SystemInfo.getProcessInfo")).processInfo) { const s = readFileSync(`/proc/${id}/status`, "utf8"), n = (k) => Math.round(Number(new RegExp(`${k}:\\s+(\\d+)`).exec(s)?.[1] ?? 0) / 1024); (m[type] ??= [0, 0])[0] += n("VmRSS"), (m[type][1] += n("VmHWM")); } return m; };
  const mem = async (label) => { const m = await memory(), c = await H(() => { const { asked, peak, big } = window.__px, held = window.__held(); Object.assign(window.__px, { asked: 0, peak: held, big: 0 }); return { asked, peak, big, held }; }), mb = (n) => Math.round((n * 4) / 1048576); console.log(`${name} |    memory, ${label}: chip ${m.GPU?.[0]} MB (most ${m.GPU?.[1]}), page ${m.renderer?.[0]} MB (most ${m.renderer?.[1]}); canvases hold ${mb(c.held)} MB, at most ${mb(c.peak)}, the largest ${mb(c.big)}; asked for ${mb(c.asked)} MB`); return { chip: m.GPU, page: m.renderer, held: mb(c.held), peak: mb(c.peak), asked: mb(c.asked) }; };
  await page.goto(`${pathToFileURL(resolve(dir, "canvast.html")).href}#debug`);
  await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  const H = (fn, arg) => page.evaluate(fn, arg);
  const run = (id, o = {}) => H(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, o]);
  const agent = (id, o = {}) => H(([i, o]) => window.__canvastDebug.agentRun(i, o, undefined, "bench"), [id, o]);
  if (FILE) {
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles(resolve(FILE));
    await page.getByTestId("choose-ok").click({ timeout: 8000 }).catch(() => undefined); // (asked only when there is something to add it to)
    await page.getByTestId("confirm-ok").click({ timeout: 60_000 });
    await page.getByTestId("toast").filter({ hasText: /Imported/ }).waitFor({ timeout: 180_000 });
    await page.keyboard.press("Escape");
    const most = (await run("read.canvases")).value.flatMap((b) => b.canvases).sort((x, y) => y.items - x.items)[0], t = Date.now();
    await run("canvas.openId", { id: most.id, show: true });
    await page.waitForFunction((n) => window.__canvastDebug.objects().length >= n, most.items, { timeout: 180_000 });
    await H(() => document.activeElement?.blur());
    while (Date.now() - t < 120_000 && !(await H(() => window.__canvastDebug.pictureSettled()))) await page.waitForTimeout(50);
    console.log(`${name} | opened and sharp after ${Date.now() - t} ms`);
    await mem("opened");
  } else {
    const boards = (await run("read.canvases")).value;
    await run("canvas.newIn", { id: boards[0].id });
    await draw(run);
  }
  await page.waitForTimeout(1500);
  console.log(`\n### ${name}: ${await H(() => window.__canvastDebug.objects().length)} objects`);
  const cdp = await page.context().newCDPSession(page);
  if (PROFILE) await cdp.send("Profiler.enable"), await cdp.send("Profiler.setSamplingInterval", { interval: 400 });
  await cdp.send("Performance.enable");
  const cpu = async () => (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "TaskDuration").value * 1000;
  const settled = async (max = 30_000) => { const t = Date.now(); while (Date.now() - t < max && !(await H(() => window.__canvastDebug.pictureSettled()))) await page.waitForTimeout(30); return Date.now() - t; };
  /** What `input` does, frame by frame. */
  const measure = async (label, input) => {
    await settled();
    await page.waitForTimeout(250);
    if (PROFILE) await cdp.send("Profiler.start");
    await H(() => {
      const n = (window.__run = (window.__run ?? 0) + 1), f = (window.__frames = []), tick = (t) => { if (window.__run === n) f.push(t), requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      window.__canvastDebug.resetFrameTimes();
    });
    const t0 = Date.now();
    await input();
    const took = Date.now() - t0, frames = await H(() => (window.__run++, window.__frames.slice())), sharp = await settled(), draws = await H(() => window.__canvastDebug.frameTimes());
    const gaps = frames.slice(1).map((t, i) => t - frames[i]), r = { label, fps: Math.round((frames.length / took) * 10000) / 10, p50: Math.round(pct(gaps, 50)), p95: Math.round(pct(gaps, 95)), worst: Math.round(Math.max(0, ...gaps)), draw50: Math.round(pct(draws, 50)), draw95: Math.round(pct(draws, 95)), sharp, took };
    if (PROFILE) {
      const { profile } = await cdp.send("Profiler.stop"), at = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map(), up = new Map(), dt = (profile.endTime - profile.startTime) / 1000 / Math.max(1, profile.samples.length);
      for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id);
      const key = (n) => `${n.callFrame.functionName || "(anonymous)"}:${n.callFrame.lineNumber + 1}`, whole = new Map();
      for (const id of profile.samples) { const k = key(at.get(id)); self.set(k, (self.get(k) ?? 0) + dt); const seen = new Set(); for (let i = id; i !== undefined; i = up.get(i)) { const q = key(at.get(i)); if (!seen.has(q)) seen.add(q), whole.set(q, (whole.get(q) ?? 0) + dt); } }
      r.self = [...self].sort((a, c) => c[1] - a[1]).slice(0, 16).map(([k, v]) => `${Math.round(v)} ${k}`);
      r.total = [...whole].sort((a, c) => c[1] - a[1]).slice(2, 40).map(([k, v]) => `${Math.round(v)} ${k}`);
    }
    r.memory = await mem(label);
    rows.push(r);
    console.log(`${name} | ${label.padEnd(34)} | ${String(r.fps).padStart(5)} fps | p50 ${String(r.p50).padStart(4)} p95 ${String(r.p95).padStart(4)} worst ${String(r.worst).padStart(5)} ms | draw ${r.draw50}/${r.draw95} | sharp after ${r.sharp} ms`);
    if (PROFILE) console.log(`   self:  ${r.self.join("  ·  ")}\n   total: ${r.total.join("  ·  ")}`);
  };
  const pan = async (seconds = 2) => { await run("tool.hand"); await page.mouse.move(800, 450); await page.mouse.down(); const n = seconds * 60; for (let i = 0; i < n; i++) { await page.mouse.move(800 + Math.sin((i / n) * Math.PI * 2) * 420, 450 + Math.sin((i / n) * Math.PI * 4) * 180); await page.waitForTimeout(14); } await page.mouse.up(); await run("tool.select"); };
  const zoom = async (seconds = 2) => { await page.mouse.move(800, 450); const n = seconds * 60; for (let i = 0; i < n; i++) { await page.mouse.wheel(0, Math.floor((i / n) * 4) % 2 ? 40 : -40); await page.waitForTimeout(14); } };
  const items = (await run("read.items", { sheet: "canvas", limit: 1000 })).value.items, sheet = (n) => items.find((i) => i.name === n);
  const fit = async (id) => { await run("select.items", { ids: [id] }); await run("view.fitSelection"); await run("select.none"); await page.waitForTimeout(900); await settled(); };
  // (right after the view stops, and once what is round it is drawn: then it must be quiet)
  const rest = async (label) => { await settled(); for (const wait of [500, 6000, 6000]) { const before = await H(() => window.__canvastDebug.retainedStats()), a = await cpu(); await page.waitForTimeout(wait); const busy = Math.round(((await cpu()) - a) / wait * 100), now = await H(() => window.__canvastDebug.retainedStats()); rows.push({ label, wait, busy }); console.log(`${name} | ${label.padEnd(34)} | page busy ${busy}% for ${wait} ms (surrounds ${now.surrounds - before.surrounds}, starts ${now.starts - before.starts}, whole ${now.whole - before.whole}, bands ${now.bands - before.bands})`); } };
  const only = process.env.BENCH_ONLY ? new RegExp(process.env.BENCH_ONLY) : null, want = (l) => !only || only.test(l);
  await run("view.fitAll");
  await page.waitForTimeout(900);
  if (want("rest")) await rest("rest, all in view");
  if (want("all: pan")) await measure("all: pan", () => pan());
  if (want("all: zoom")) await measure("all: zoom", () => zoom());
  // (as a person looks round: far into a sheet, and out again past all of it, quickly, again and again)
  for (const n of SHEETS) {
    const s = sheet(n);
    if (!s || !want("in and out")) continue;
    await fit(s.id);
    await measure(`${n}: in and out, four times`, async () => { await page.mouse.move(800, 450); for (let k = 0; k < 4; k++) for (const d of [-1, 1]) { for (let i = 0; i < 45; i++) { await page.mouse.wheel(0, d * (d < 0 ? 100 : 160)); await page.waitForTimeout(14); } await page.waitForTimeout(500); if (d > 0) for (let i = 0; i < 27; i++) await page.mouse.wheel(0, -100); } });
  }
  for (const n of SHEETS) {
    const s = sheet(n);
    if (!s) { console.log(`no sheet "${n}"`); continue; }
    await fit(s.id);
    if (want("picture")) { const p = await run("read.image", { sheet: s.id, maxWidth: 1600, background: "white" }); if (p.ok) FILE || writeFileSync(resolve(out, `${name} - ${n}.${p.value.image.mimeType.split("/")[1]}`), Buffer.from(p.value.image.data, "base64")), (shots[n] = p.value.image); else console.log(p.error); }
    // (what is on the screen against the same view drawn anew without anything kept)
    if (want("picture")) { const d = await H(() => { const { blocks, bad, sharp } = window.__canvastDebug.shownVsDirect(24); return { blocks, bad, sharp }; }); console.log(`${name} | ${n}: shown against drawn anew: ${d.bad} of ${d.blocks} blocks differ`); await settled(); }
    if (want(`${n}: pan`)) await measure(`${n}: pan`, () => pan());
    if (want(`${n}: zoom`)) await measure(`${n}: zoom`, () => zoom());
    await H(() => window.__canvastDebug.jump(3));
    await page.waitForTimeout(400);
    if (want(`${n}: pan deep`)) await measure(`${n}: pan deep in`, () => pan());
    await H(() => window.__canvastDebug.jump(-3));
    if (want(`${n}: edit`)) {
      const on = (await run("read.items", { sheet: s.id, kind: "rect", limit: 5 })).value.items.find((i) => i.sheet === s.id) ?? (await run("read.items", { sheet: s.id, limit: 1 })).value.items[0];
      const mine = (await run("item.create", { kind: "rect", sheet: s.id, x: 720, y: 420, w: 120, h: 120, fill: "#ff8800", stroke: null, name: "Bench" })).made[0];
      await run("select.items", { ids: [mine] });
      await settled();
      const at = (await run("read.item", { ids: [mine] })).value[0].box, x = at.x + at.w / 2, y = at.y + at.h / 2;
      await measure(`${n}: edit, drag`, async () => { await page.mouse.move(x, y); await page.mouse.down(); for (let i = 0; i < 90; i++) { await page.mouse.move(x + i * 3, y + Math.sin(i / 8) * 60); await page.waitForTimeout(14); } await page.mouse.up(); });
      await measure(`${n}: edit, recolour x10`, async () => { for (let i = 0; i < 10; i++) { await run("paint.set", { ids: [mine], which: "fill", paint: i % 2 ? "#ff8800" : "#0088ff" }); await page.waitForTimeout(60); } });
      await measure(`${n}: edit, draw a line`, async () => { await run("select.none"); await run("tool.pen"); await page.mouse.move(500, 300); await page.mouse.down(); for (let i = 0; i < 90; i++) { await page.mouse.move(500 + i * 4, 300 + Math.sin(i / 6) * 80); await page.waitForTimeout(14); } await page.mouse.up(); await run("tool.select"); });
      const t = Date.now(), r = await run("layer.move", { keys: [mine], target: on.id, place: "after" });
      console.log(`${name} | ${n}: layer.move ${Date.now() - t} ms ${r.ok ? "" : r.error}`);
      rows.push({ label: `${n}: layer.move`, took: Date.now() - t });
    }
    if (want(`${n}: agent`)) await measure(`${n}: pan, an agent draws`, async () => { let on = true; const work = (async () => { for (let i = 0; on; i++) await agent("strokes.create", { sheet: s.id, strokes: Array.from({ length: 20 }, (_, k) => ({ points: [[i * 4, k * 8], [i * 4 + 60, k * 8 + 20]] })), width: 2, taper: "end" }); })(); await pan(); on = false; await work; });
  }
  if (want("rest")) await rest("rest, after it all");
  all[name] = { rows, shots };
  await browser.close();
}
// How far the pictures of the same sheet are apart (the sheets as they were drawn on before are in both alike)
const [a, b] = Object.values(all);
if (b) {
  const browser = await chromium.launch(), page = await browser.newPage();
  for (const n of Object.keys(a.shots)) {
    const d = await page.evaluate(async ([p, q]) => {
      const px = async (m) => { const i = new Image(); i.src = `data:${m.mimeType};base64,${m.data}`; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }), g = c.getContext("2d"); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
      const [x, y] = [await px(p), await px(q)]; let far = 0, sum = 0;
      for (let i = 0; i < x.data.length; i += 4) { const e = Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2])); sum += e; if (e > 24) far++; }
      return { mean: sum / (x.data.length / 4), far: (400 * far) / x.data.length };
    }, [a.shots[n], b.shots[n]]);
    console.log(`picture of ${n}: mean difference ${d.mean.toFixed(2)} of 255, ${d.far.toFixed(2)}% of it by more than 24`);
  }
  await browser.close();
}
writeFileSync(resolve(out, "results.json"), JSON.stringify(Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.rows])), null, 1));
