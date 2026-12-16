// Copies of everything on a canvas by an Alt-drag, twice, then another canvas and back, as a person does it: how long the grey shape of the
// drag stays once let go, and whether the canvas is ever shown in pieces as it opens. Numbers only, no picture is kept.
// WORKSPACE=<file.canvast> OTHER=<file.canvast> CANVAST_BUILD_DIR=<build> node scripts/check-copies.mjs [<app>.AppImage]
import { openApp } from "./lib/bench-app.mjs";

const { page, close } = await openApp(process.argv[2]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), H = (f, x) => page.evaluate(f, x);
const run = (id, o = {}) => H(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, o]);
const settled = async (most = 120000) => { const t = Date.now(); while (Date.now() - t < most && !(await H(() => window.__canvastDebug.pictureSettled() && !window.__canvastDebug.retainedStats().busy))) await wait(50); return Date.now() - t; };
let failed = 0;
const names = [];
const say = (ok, what) => { if (!ok) failed++; console.log(ok ? "✅" : "❌", what); };
try {
  for (const file of [process.env.OTHER ?? "docs/brand/canvast-brand-guidelines.canvast", process.env.WORKSPACE]) {
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles(file);
    await page.getByTestId("choose-ok").click({ timeout: 3000 }).catch(() => {});
    await page.getByTestId("confirm-ok").click();
    await page.getByTestId("toast").filter({ hasText: /Imported/ }).last().waitFor({ timeout: 180000 });
    await page.keyboard.press("Escape");
    await wait(4000);
    names.push((await page.locator(".nav-name-btn").first().innerText()).split("›").at(-1).trim());
  }
  // What each frame shows, at most every 60 ms: a small copy of the canvas, and how much of it is the drag's grey.
  await H(() => {
    const c = document.getElementById("canvas"), k = document.createElement("canvas");
    (k.width = 96), (k.height = 60);
    const x = k.getContext("2d", { willReadFrequently: true });
    window.__seen = [];
    let last = 0;
    window.__small = () => { x.drawImage(c, 0, 0, 96, 60); return x.getImageData(0, 0, 96, 60).data; };
    const tick = () => {
      requestAnimationFrame(tick);
      if (!window.__look || performance.now() - last < 60) return;
      last = performance.now();
      const d = window.__small();
      let grey = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 140) < 4 && Math.abs(d[i + 1] - 140) < 4 && Math.abs(d[i + 2] - 140) < 4) grey++;
      window.__seen.push({ t: last, grey: grey / (d.length / 4), d });
    };
    requestAnimationFrame(tick);
  });
  await run("view.fitAll");
  await settled();
  const size = page.viewportSize() ?? (await H(() => ({ width: innerWidth, height: innerHeight })));
  const mid = { x: size.width / 2, y: size.height / 2 };
  for (let i = 0; i < 2; i++) {
    // (right after a zoom out, as a person makes room for the copy: its sharp picture may not be there yet)
    await page.mouse.move(mid.x, mid.y);
    if (i) await run("view.fitAll");
    for (let k = 0; k < 2; k++) await page.mouse.wheel(0, 120);
    await wait(500);
    await page.keyboard.press("v");
    await page.keyboard.press("Control+a");
    await wait(800);
    const at = await H(() => {
      const h = window.__canvastDebug, w = innerWidth, t = innerHeight;
      for (const id of h.selection()) { const s = h.objectScreen(id), x = s && (s.box.minX + s.box.maxX) / 2, y = s && (s.box.minY + s.box.maxY) / 2; if (s && s.box.maxX - s.box.minX > 5 && x > 0 && x < w * 0.8 && y > 0 && y < t * 0.8 && document.elementFromPoint(x, y)?.id === "canvas") return { x, y }; }
      return null;
    });
    if (!at) throw new Error(`nothing to hold: ${await H(() => JSON.stringify({ picked: window.__canvastDebug.selection().length, boxes: window.__canvastDebug.selection().slice(0, 400).map((id) => window.__canvastDebug.objectScreen(id)?.box).filter((b) => b && b.maxX - b.minX > 5).slice(0, 3) }))}`);
    const was = await H(() => window.__canvastDebug.objects().length);
    await page.keyboard.down("Alt");
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    for (let k = 1; k <= 12; k++) { await page.mouse.move(at.x + k * (i ? 2 : 24), at.y + k * (i ? 16 : 2)); await wait(20); }
    const dragged = await H(() => { window.__seen = []; window.__look = true; return 0; });
    await wait(300);
    const during = await H(() => Math.max(0, ...window.__seen.map((s) => s.grey)));
    await H(() => { window.__seen = []; });
    await page.mouse.up();
    await page.keyboard.up("Alt");
    const sharp = await settled();
    const { grey, frames } = await H(() => { window.__look = false; const t0 = window.__seen[0]?.t ?? 0, g = window.__seen.filter((s) => s.grey > 0.01); return { grey: g.length ? Math.round(g.at(-1).t - t0) : 0, frames: window.__seen.length }; });
    // (the things themselves from the first frames on, not bare paper where they will be: told against the view once sharp)
    const first = await H(() => {
      const end = window.__small(), paper = [240, 239, 236], off = (d, i, q) => Math.max(Math.abs(d[i] - q[0]), Math.abs(d[i + 1] - q[1]), Math.abs(d[i + 2] - q[2]));
      let worst = 0;
      for (const s of window.__seen) { let bare = 0, things = 0; for (let i = 0; i < end.length; i += 4) if (off(end, i, paper) > 60) { things++; if (off(s.d, i, paper) < 20) bare++; } worst = Math.max(worst, bare / Math.max(1, things)); }
      return worst;
    });
    const n = await H(() => window.__canvastDebug.objects().length);
    console.log(`copy ${i + 1}: ${was} things, now ${n}; ${Math.round(during * 100)} % of the view grey in the drag, sharp ${sharp + dragged} ms after`);
    say(n > was * 1.9 && during > 0.01 && grey <= 250, `grey for ${grey} ms once let go (${frames} frames seen)`);
    say(first < 0.05, `at most ${Math.round(first * 100)} % of the artwork missing on any frame after letting go`);
    await page.keyboard.press("Escape");
    await wait(i ? 4000 : 1500);
  }
  await settled();
  const { bad, blocks } = await H(() => { const { bad, blocks } = window.__canvastDebug.shownVsDirect(24); return { bad, blocks }; });
  say(bad === 0, `the copies as drawn directly: ${bad} of ${blocks} blocks differ`);
  const go = async (n) => { await page.locator(".nav-name-btn").first().click(); await page.getByPlaceholder("Find a board or canvas").fill(n); await wait(400); await page.getByTestId("workspace-menu").getByText(n, { exact: true }).last().click({ timeout: 5000 }); };
  const here = names[1], there = names[0];
  await H(() => { window.__final = window.__small(); });
  await go(there);
  await wait(3000);
  await settled();
  await H(() => { window.__other = window.__small(); window.__seen = []; window.__look = true; });
  const t0 = Date.now();
  await go(here);
  await page.waitForFunction((k) => window.__canvastDebug.objects().length > k, 20000, { timeout: 60000 });
  await wait(300);
  await settled();
  const took = Date.now() - t0;
  const r = await H(() => {
    window.__look = false;
    const far = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) n++; return n / (a.length / 4); };
    const paper = (d) => { const m = new Map(); for (let i = 0; i < d.length; i += 4) { const k = `${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`; m.set(k, (m.get(k) ?? 0) + 1); } return Math.max(...m.values()) / (d.length / 4); };
    const end = window.__seen.at(-1).d, out = { frames: window.__seen.length, pieces: 0, worst: 0, first: null };
    for (const s of window.__seen) {
      const now = far(s.d, end);
      if (now < 0.01) { out.first ??= Math.round(s.t - window.__seen[0].t); continue; }
      if (far(s.d, window.__other) < 0.03 || paper(s.d) > 0.97) continue;
      out.pieces++;
      out.worst = Math.max(out.worst, now);
    }
    return { ...out, last: far(end, window.__final) };
  });
  say(r.pieces === 0, `opened again: in pieces on ${r.pieces} of ${r.frames} frames (at most ${Math.round(r.worst * 100)} % of the view unlike the end), all of it after ${r.first} ms, sharp and done after ${took} ms`);
  say(r.last < 0.01, `as it was when left: ${(r.last * 100).toFixed(1)} % of the view differs`);
} catch (e) { failed++; console.log("❌", String(e).slice(0, 400)); }
await close();
process.exit(failed ? 1 : 0);
