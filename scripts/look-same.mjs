// Do the drawings of a canvas look the same in two builds? Each sheet on the canvas is drawn by both and compared px by px (only numbers are
// printed, no picture is kept). WORKSPACE=<file.canvast> node scripts/look-same.mjs <build dir before> <build dir after>
import { chromium } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const browser = await chromium.launch(), shots = [];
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
  await page.waitForFunction(() => window.__canvastDebug.objects().length > 100, null, { timeout: 120000 }); // (an imported canvas is opened)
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
  await page.close();
}
const page = await browser.newPage();
let bad = 0;
for (const [id, a] of shots[0]) {
  const b = shots[1].get(id);
  if (!b) { bad++; console.log(`❌ ${a.name}: missing`); continue; }
  const d = await page.evaluate(async ([p, q]) => {
    const px = async (m) => { const i = new Image(); i.src = `data:${m.mimeType};base64,${m.data}`; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }), g = c.getContext("2d"); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
    const [x, y] = [await px(p), await px(q)];
    let most = 0, over = 0, sum = 0;
    for (let i = 0; i < x.data.length; i++) { const e = Math.abs(x.data[i] - y.data[i]); sum += e; if (e > most) most = e; if (e > 8) over++; }
    return { most, over: (100 * over) / x.data.length, mean: sum / x.data.length, same: x.width === y.width && x.height === y.height };
  }, [a, b]);
  const ok = d.same && d.over < 0.05;
  if (!ok) bad++;
  console.log(`${ok ? "✅" : "❌"} ${a.name}: mean ${d.mean.toFixed(3)}, most ${d.most} of 255, ${d.over.toFixed(3)}% by more than 8`);
}
console.log(`${shots[0].size} sheets, ${bad} look different`);
if (!shots[0].size) process.exitCode = 1; // (nothing compared is no pass)
await browser.close();
