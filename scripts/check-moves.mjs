// Is a canvas ever seen wrong while a person moves about in it? Zooms, pans, copies of everything (Alt-drag) and other canvases and back, by
// chance (SEED) and with real input: what the frames showed is kept small with the camera of each, and compared afterwards with the same view
// drawn directly. A soft picture passes; a missing, misplaced or old piece does not. The same moves are timed on every canvas given, to compare
// how smooth they are. Numbers only, no picture is kept.
// CANVAST_BUILD_DIR=<build> node scripts/check-moves.mjs <canvas to check.canvast> <others to compare with.canvast…>
import { openApp } from "./lib/bench-app.mjs";

const files = process.argv.slice(2), COPIES = Number(process.env.COPIES ?? 2), MOVES = Number(process.env.MOVES ?? 14), SAMPLES = Number(process.env.SAMPLES ?? 45);
let seed = Number(process.env.SEED || 7);
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), between = (a, b) => a + rnd() * (b - a);
const { page, close } = await openApp();
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), H = (f, x) => page.evaluate(f, x);
const run = (id, o = {}) => H(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, o]);
const count = () => H(() => window.__canvastDebug.objects().length);
const settled = async (most = 90000) => { const t = Date.now(); while (Date.now() - t < most && !(await H(() => window.__canvastDebug.pictureSettled() && !window.__canvastDebug.retainedStats().busy))) await wait(50); return Date.now() - t; };
let failed = 0;
const say = (ok, what) => { if (!ok) failed++; console.log(ok ? "✅" : "❌", what); };
const go = async (n) => { await page.locator(".nav-name-btn").first().click(); await page.getByPlaceholder("Find a board or canvas").fill(n); await wait(300); await page.getByTestId("workspace-menu").getByText(n, { exact: true }).last().click({ timeout: 5000 }); };
/** Look at what the frames show from now on, as part `part`. */
const look = (part) => H((p) => { window.__part = p; window.__last = 0; }, part);

/** Zooms and pans by chance, some with a rest between and some without. */
const move = async () => {
  let out = 0;
  await run("view.fitAll");
  await wait(between(50, 900));
  for (let i = 0; i < MOVES; i++) {
    const x = between(500, 1300), y = between(250, 800);
    if (rnd() < 0.6) {
      const d = out > 8 ? 1 : out < -4 ? -1 : rnd() < 0.5 ? 1 : -1, n = Math.round(between(2, 9));
      await page.mouse.move(x, y);
      for (let k = 0; k < n; k++) { await page.mouse.wheel(0, d * 120); await wait(between(8, 40)); }
      out -= d * n;
    } else {
      await run("tool.hand");
      await page.mouse.move(x, y);
      await page.mouse.down();
      const dx = between(-45, 45), dy = between(-30, 30);
      for (let k = 1; k <= 14; k++) { await page.mouse.move(x + dx * k, y + dy * k); await wait(12); }
      await page.mouse.up();
      await run("tool.select");
    }
    await wait(rnd() < 0.5 ? between(0, 150) : between(300, 1500));
  }
};

/** An Alt-drag of everything, let go near by. */
const copyAll = async (part) => {
  await run("view.fitAll");
  await wait(800);
  await page.keyboard.press("v");
  await page.keyboard.press("Control+a");
  await wait(800);
  const at = await H(() => {
    const h = window.__canvastDebug;
    for (const id of h.selection()) { const s = h.objectScreen(id), x = s && (s.box.minX + s.box.maxX) / 2, y = s && (s.box.minY + s.box.maxY) / 2; if (s && s.box.maxX - s.box.minX > 5 && x > 0 && x < innerWidth * 0.8 && y > 0 && y < innerHeight * 0.8 && document.elementFromPoint(x, y)?.id === "canvas") return { x, y }; }
    return null;
  });
  if (!at) for (let i = 0; i < 3; i++) { console.log(`   view ${await H(() => { const h = window.__canvastDebug, c = h.camera(), b = h.objectScreen(h.objects().find((o) => !o.parent).id); return JSON.stringify({ zi: c.zi, zf: c.zf, cx: String(c.cx).length, b, stats: h.retainedStats().zooms, n: h.objects().length }); })}`); if (i === 1) await run("view.fitAll"); await wait(3000); }
  if (!at) throw new Error(`nothing to hold: ${await H(() => { const h = window.__canvastDebug, b = h.selection().map((id) => h.objectScreen(id)?.box).filter((b) => b && b.maxX - b.minX > 5); return JSON.stringify({ picked: h.selection().length, boxes: b.length, some: b.slice(0, 3), over: b.slice(0, 5).map((b) => document.elementFromPoint((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2)?.className ?? null), focus: document.activeElement?.id || document.activeElement?.className, dialog: !!document.querySelector("dialog[open]") }); })}`);
  const dx = between(8, 30), dy = between(-10, 20);
  await page.keyboard.down("Alt");
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) { await page.mouse.move(at.x + k * dx, at.y + k * dy); await wait(20); }
  await wait(300);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.keyboard.press("Escape"); // (its outline is not part of what is compared)
  await wait(120);
  await look(part);
};

try {
  const names = [];
  for (const file of [...files].reverse()) {
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles(file);
    await page.getByTestId("choose-ok").click({ timeout: 3000 }).catch(() => {});
    await page.getByTestId("confirm-ok").click();
    await page.getByTestId("toast").filter({ hasText: /Imported/ }).last().waitFor({ timeout: 180000 });
    await page.keyboard.press("Escape");
    await wait(3000);
    names.unshift((await page.locator(".nav-name-btn").first().innerText()).split("›").at(-1).trim());
  }
  await H(() => {
    const W = 80, K = 50, c = document.getElementById("canvas"), half = document.createElement("canvas"), k = document.createElement("canvas");
    (half.width = W * 4), (half.height = K * 4), (k.width = W), (k.height = K);
    const a = half.getContext("2d"), b = k.getContext("2d", { willReadFrequently: true });
    a.imageSmoothingQuality = b.imageSmoothingQuality = "high";
    window.__small = () => { a.drawImage(c, 0, 0, W * 4, K * 4); b.drawImage(half, 0, 0, W, K); return b.getImageData(0, 0, W, K).data; };
    window.__frames = [];
    window.__times = {};
    let was = 0;
    // (what a frame was made of, told with one seen wrong)
    const how = () => { const h = window.__canvastDebug, r = h.retainedStats(), kinds = {}; for (const x of r.laidList) kinds[x.kind] = (kinds[x.kind] ?? 0) + 1; return { kinds, soft: Math.max(0, ...r.laidList.map((x) => x.soft)), picked: h.selection().length, busy: r.busy, shown: r.zooms.shown, z: r.zooms.last }; };
    const after = new MessageChannel();
    // (after every frame callback of this frame: the camera is that of what was just drawn)
    after.port1.onmessage = () => {
      const p = window.__part, t = performance.now();
      if (p && t - window.__last > 110) (window.__last = t), window.__frames.push({ p, t, how: how(), cam: window.__canvastDebug.camera(), d: window.__small() });
    };
    const tick = (t) => {
      requestAnimationFrame(tick);
      if (window.__timed && was) (window.__times[window.__timed] ??= []).push(t - was);
      was = t;
      after.port2.postMessage(0);
    };
    requestAnimationFrame(tick);
    // How much of a frame is unlike the view drawn directly: a cell counts when nothing next to it there looks like it.
    window.__unlike = (s, d) => {
      let n = 0;
      for (let y = 0; y < K; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        let lo = [255, 255, 255], hi = [0, 0, 0];
        for (let v = Math.max(0, y - 1); v <= Math.min(K - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(W - 1, x + 1); u++) for (let q = 0; q < 3; q++) { const w = d[(v * W + u) * 4 + q]; if (w < lo[q]) lo[q] = w; if (w > hi[q]) hi[q] = w; }
        for (let q = 0; q < 3; q++) if (s[i + q] < lo[q] - 30 || s[i + q] > hi[q] + 30) { n++; break; }
      }
      return n / (W * K);
    };
  });
  // How smooth: the same moves on each canvas, the one checked last.
  const start = seed;
  for (const name of [...names].reverse()) {
    await go(name);
    await wait(2500);
    await run("view.fitAll");
    await settled();
    seed = start;
    await H((n) => { window.__timed = n; }, name);
    await move();
    const r = await H((n) => { window.__timed = null; const t = window.__times[n].slice(1).sort((a, b) => a - b), at = (q) => Math.round(t[Math.floor((t.length - 1) * q)]); return { half: at(0.5), p95: at(0.95), worst: at(1), slow: Math.round((100 * t.filter((x) => x > 50).length) / t.length) }; }, name);
    console.log(`⏱️ canvas ${names.indexOf(name) + 1} of ${names.length}: a frame ${r.half} ms, 95 % under ${r.p95} ms, longest ${r.worst} ms, ${r.slow} % over 50 ms`);
  }
  // What is seen: as it is, then with each copy, then opened again.
  const keep = (part) => H((p) => { (window.__ids ??= {})[p] = new Set(window.__canvastDebug.objects().map((o) => o.id)); }, part);
  const states = [{ part: "moves", n: await count() }];
  await keep("moves");
  await look("moves");
  await move();
  for (let i = 1; i <= COPIES; i++) {
    await look(null);
    await copyAll(`copy ${i}`);
    states.push({ part: `copy ${i}`, n: await count() });
    await wait(700);
    await look(null);
    await keep(`copy ${i}`);
    await look(`copy ${i}`);
    await move();
  }
  await look(null);
  const last = states.at(-1);
  for (let i = 0; i < 2; i++) {
    await go(names[1]);
    await wait(i ? 400 : 2500);
    await go(names[0]);
    await page.waitForFunction((n) => window.__canvastDebug.objects().length === n, last.n, { timeout: 60000, polling: 20 });
    await wait(60);
    await look("opened again");
    await wait(i ? 0 : 3000);
    await move();
    await look(null);
  }
  // Each of them against the same view drawn directly, the last copy taken away again as the frames before it are reached.
  await settled();
  await H(() => { window.__canvastDebug.setKeptPicture(false); });
  const seen = await H(() => window.__frames.length);
  console.log(`${seen} frames looked at`);
  for (let i = states.length - 1; i >= 0; i--) {
    const parts = i === states.length - 1 ? [states[i].part, "opened again"] : [states[i].part];
    if ((await count()) !== states[i].n) throw new Error(`${await count()} things, not the ${states[i].n} there were`);
    for (const part of parts) {
      const all = await H((p) => window.__frames.flatMap((f, i) => (f.p === p ? [i] : [])), part), pick = all.filter((_, k) => Math.floor((k * SAMPLES) / all.length) !== Math.floor(((k - 1) * SAMPLES) / all.length));
      let wrong = 0, worst = 0, sum = 0;
      for (const f of pick) {
        // (a frame that is the last or next camera's is only a frame late)
        let least = 1;
        for (const g of [f, f - 1, f + 1]) {
          const there = await H(([g, p]) => { const x = window.__frames[g]; if (!x || x.p !== p) return false; window.__canvastDebug.setCamera(x.cam); return true; }, [g, part]);
          if (!there) continue;
          for (const ms of [60, 600]) {
            await wait(ms);
            least = Math.min(least, await H((f) => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(window.__unlike(window.__frames[f].d, window.__small()))))), f));
            if (least < 0.01) break;
          }
          if (least < 0.01) break;
        }
        if (least >= 0.01) {
          if (++wrong <= 12) console.log(`   ${await H(([f, first, w]) => {
            const x = window.__frames[f], d = window.__small(), c = [0, 0, 0, 0, 0, 0], at = [80, 50, 0, 0];
            let n = 0;
            for (let y = 0; y < 50; y++) for (let u = 0; u < 80; u++) { const i = (y * 80 + u) * 4; if (Math.max(...[0, 1, 2].map((q) => Math.abs(x.d[i + q] - d[i + q]))) <= 40) continue; n++; for (let q = 0; q < 3; q++) (c[q] += x.d[i + q]), (c[q + 3] += d[i + q]); (at[0] = Math.min(at[0], u)), (at[1] = Math.min(at[1], y)), (at[2] = Math.max(at[2], u)), (at[3] = Math.max(at[3], y)); }
            return `${Math.round(x.t - window.__frames[first].t)} ms: ${w} %, cells ${at}, colour ${c.slice(0, 3).map((v) => Math.round(v / n))} not ${c.slice(3).map((v) => Math.round(v / n))}, ${JSON.stringify(x.how)}`;
          }, [f, all[0], Math.round(least * 100)])}`);
        }
        worst = Math.max(worst, least);
        sum += least;
      }
      say(!wrong, `${part}: ${wrong} of ${pick.length} frames seen wrong (${all.length} kept), at most ${Math.round(worst * 100)} % of the view, ${((100 * sum) / Math.max(1, pick.length)).toFixed(1)} % on average`);
    }
    if (i) {
      // (opened again, a canvas has no steps to undo: the copies are picked and deleted)
      await H((p) => window.__canvastDebug.runCommand("select.items", { ids: window.__canvastDebug.objects().flatMap((o) => (window.__ids[p].has(o.id) ? [] : [o.id])) }, "test"), states[i - 1].part);
      await page.keyboard.press("Delete");
      await wait(3000);
    }
  }
} catch (e) { failed++; console.log("❌", String(e).slice(0, 400)); }
await close();
process.exit(failed ? 1 : 0);
