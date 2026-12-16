// Do the drawings of a canvas look the same in two builds? Each sheet on the canvas is drawn by both and compared px by px (only numbers are
// printed, no picture is kept). WORKSPACE=<file.canvast> node scripts/look-same.mjs <build dir before> <build dir after>
import { chromium } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const browser = await chromium.launch(), shots = [], views = [];
let wrong = 0, seen = 0;
for (const dir of process.argv.slice(2, 4)) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(pathToFileURL(resolve(dir, "canvast.html")).href + "#debug");
  await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  const run = (id, o = {}) => page.evaluate(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, o]);
  await page.getByTestId("save-status").click();
  await page.getByTestId("set-import-input").setInputFiles(process.env.WORKSPACE);
  await page.getByTestId("choose-ok").click({ timeout: 3000 }).catch(() => {});
  await page.getByTestId("confirm-ok").click();
  await page.getByTestId("toast").filter({ hasText: /Imported/ }).waitFor({ timeout: 180000 });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__canvastDebug.objects().length > 0, null, { timeout: 120000 }); // (an imported canvas is opened)
  await page.waitForTimeout(3000);
  const sheets = await page.evaluate(() => window.__canvastDebug.objects().filter((o) => o.container && !o.container.mask && !o.parent).map((o) => ({ id: o.id, name: o.name }))), own = new Map();
  for (const s of sheets) {
    let r = await run("read.image", { sheet: s.id, maxWidth: 1200, background: "white" });
    await page.waitForTimeout(150);
    r = await run("read.image", { sheet: s.id, maxWidth: 1200, background: "white" }); // (again: fills and fonts that were not ready)
    if (r.ok) own.set(s.id, { name: s.name, ...r.value.image });
    else console.log(`${s.name}: ${r.error}`);
  }
  shots.push(own);
  // In each build, the same zooms and pans: the view as shown against the same view drawn anew (nothing missing, old or soft on it), and, below,
  // against the other build's, px by px.
  const here = new Map();
  views.push(here);
  {
    const settled = async () => { for (let i = 0; i < 600 && !(await page.evaluate(() => window.__canvastDebug.pictureSettled())); i++) await page.waitForTimeout(50); await page.waitForTimeout(500); };
    const check = async (label) => { await settled(); const r = await page.evaluate(() => { const { blocks, bad, sharp } = window.__canvastDebug.shownVsDirect(24); return { blocks, bad, sharp }; }); if (r.bad) wrong++; seen++; here.set(label, { name: label, mimeType: "image/png", data: (await page.evaluate(() => document.getElementById("canvas").toDataURL("image/png"))).split(",")[1], cam: await page.evaluate(() => JSON.stringify(window.__canvastDebug.camera(), (k, v) => (typeof v === "bigint" ? String(v) : v))) }); if (r.bad) console.log(`${r.bad ? "❌" : "✅"} shown, ${label}: ${r.bad} of ${r.blocks} blocks differ`); };
    const wheel = async (n, d) => { await page.mouse.move(800, 500); for (let i = 0; i < n; i++) { await page.mouse.wheel(0, d); await page.waitForTimeout(10); } };
    const pan = async () => { await run("tool.hand"); await page.mouse.move(800, 500); await page.mouse.down(); for (let i = 0; i < 12; i++) { await page.mouse.move(800 + i * 23, 500 - i * 11); await page.waitForTimeout(12); } await page.mouse.up(); await run("tool.select"); };
    await run("view.fitAll");
    await check("all in view");
    await pan();
    await check("all in view, panned");
    for (const [n, d] of [[3, -120], [5, -120], [12, 120]]) { await wheel(n, d); await check(`all in view, wheel ${n} × ${d}`); await pan(); await check(`all in view, wheel ${n} × ${d}, then panned`); }
    const some = sheets.filter((x) => /^(F-D1|F-D2|F-CHK|P2-D4|P2-D3|P2-D1|P1-09|P1-08|P2-06b)/.test(x.name ?? ""));
    for (const s of some.length ? some : sheets.slice(0, 4)) {
      await run("select.items", { ids: [s.id] });
      await run("view.fitSelection");
      await run("select.none");
      await check(s.name);
      for (const [n, d] of [[6, -120], [8, -120], [10, 200], [5, -160]]) { await wheel(n, d); await check(`${s.name}, wheel ${n} × ${d}`); await pan(); await check(`${s.name}, then panned`); }
    }
  }
  await page.close();
}
const page = await browser.newPage();
let bad = 0, off = 0;
for (const [id, a] of [...shots[0], ...views[0]]) {
  const live = views[0].get(id) === a, b = (live ? views[1] : shots[1]).get(id);
  if (live && b && a.cam !== b.cam) { off++; console.log(`⚠️ ${a.name}: the two are not at the same place`); continue; }
  if (!b) { bad++; console.log(`❌ ${a.name}: missing`); continue; }
  const d = await page.evaluate(async ([p, q]) => {
    const px = async (m) => { const i = new Image(); i.src = `data:${m.mimeType};base64,${m.data}`; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }), g = c.getContext("2d"); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
    const [x, y] = [await px(p), await px(q)];
    let most = 0, over = 0, sum = 0, any = 0, far = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let i = 0; i < x.data.length; i++) { const e = Math.abs(x.data[i] - y.data[i]); sum += e; if (e) any++; if (e > 2) { const n = i >> 2, u = n % x.width, v = (n / x.width) | 0; far++; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); } if (e > most) most = e; if (e > 8) over++; }
    return { any, far, box: far ? `${x0},${y0} to ${x1},${y1}` : "", most, over: (100 * over) / x.data.length, mean: sum / x.data.length, same: x.width === y.width && x.height === y.height };
  }, [a, b]);
  const ok = d.same && (live ? d.most <= 2 : d.over < 0.05); // (the views: no more than a rounding of the colour, anywhere)
  if (!ok) bad++;
  if (live) { if (d.any) console.log(`${ok ? "✅" : "❌"} view ${a.name}: ${d.any} values differ, most ${d.most} of 255, ${d.over.toFixed(4)}% by more than 8; ${d.far} by more than 2, in ${d.box}`); continue; }
  if (!ok || process.env.ALL) console.log(`${ok ? "✅" : "❌"} ${a.name}: mean ${d.mean.toFixed(3)}, most ${d.most} of 255, ${d.over.toFixed(3)}% by more than 8`);
}
console.log(`${shots[0].size} sheets and ${views[0].size} views compared, ${bad} look different, ${off} not at the same place`);
console.log(`${seen} views, ${wrong} shown wrong`);
if (!views[0].size) process.exitCode = 1; // (nothing compared is no pass)
await browser.close();
