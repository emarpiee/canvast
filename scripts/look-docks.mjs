// A look at each painting panel in its dock at an ordinary window height (to find, by what is drawn, a list held at a fixed height
// with empty room left under it): each panel shown in the right-hand dock, a picture of its dock saved (look-dock-<panel>.png), and
// the panels whose scrolling part could grow into room left empty printed. Run from the repo root after a build:
// node scripts/look-docks.mjs
import { openApp } from "./lib/bench-app.mjs";

const { page, close } = await openApp(undefined, { viewport: { width: 1600, height: 1000 } });
const run = async (id, o = {}) => {
  const r = await page.evaluate(([i, x]) => window.__canvastDebug.runCommand(i, x, "test"), [id, o]);
  if (!r?.ok) throw new Error(`${id}: ${r?.error ?? ""}`);
};
try {
  await run("go.painting");
  await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
  await page.waitForFunction(() => (window.__canvastDebug.painting()?.brushes ?? []).some((b) => b.id.startsWith("file:b)_")), null, { timeout: 60000 });
  await run("painting.new", { width: 1200, height: 800 });
  await run("painting.brush", { id: "file:c)_Pencil-2.kpp" }).catch(() => {});
  for (const hex of ["#808080", "#ffffff", "#7a1f2b", "#000000", "#a780c8", "#2f6f5a"]) {
    await run("painting.colour", { hex });
    await run("painting.stroke", { points: [[100, 100, 1], [200, 120, 1]] });
  }
  await page.evaluate(() => window.__canvastDebug.setSetting("ui.theme", "dark"));
  const panels = await page.evaluate(() => Object.keys(window.__canvastDebug.painting().panels));
  const found = [];
  for (const panel of panels) {
    // (each alone in view: the others of its column hidden, so it has the whole height)
    for (const other of panels) await run("painting.showPanel", { panel: other, on: other === panel }).catch(() => {});
    await page.waitForTimeout(250);
    const el = page.getByTestId(`painting-panel-${panel}`);
    if (!(await el.isVisible().catch(() => false))) continue;
    const box = page.locator(".pt-dgroup").filter({ has: el }).first();
    await box.screenshot({ path: `look-dock-${panel}.png` }).catch((e) => console.log(panel, String(e).slice(0, 120)));
    // (the room left under the panel's last part, and any part of it that scrolls with more to show)
    const m = await el.evaluate((p) => {
      const body = p.closest(".pt-dbody") ?? p.parentElement, bb = body.getBoundingClientRect();
      let bottom = bb.top;
      for (const c of p.querySelectorAll("*")) { const r = c.getBoundingClientRect(); if (r.height > 0 && getComputedStyle(c).visibility !== "hidden") bottom = Math.max(bottom, r.bottom); }
      const capped = [...p.querySelectorAll("*")].filter((c) => { const s = getComputedStyle(c); return /auto|scroll/.test(s.overflowY) && c.scrollHeight > c.clientHeight + 4; }).map((c) => c.className || c.tagName);
      return { empty: Math.round(bb.bottom - bottom), capped };
    });
    if (m.empty > 40 && m.capped.length) found.push(`${panel}: ${m.empty} px empty under it while ${m.capped.join(", ")} scrolls`);
    console.log(`${panel}: empty ${m.empty} px${m.capped.length ? `, scrolls: ${m.capped.join(", ")}` : ""}`);
  }
  // the Layers panel narrow with groups five deep: the tree's lines and steps kept, the names giving way
  for (const other of panels) await run("painting.showPanel", { panel: other, on: other === "layers" }).catch(() => {});
  for (let i = 0; i < 5; i++) await run("painting.layerGroup").catch((e) => console.log("group", String(e).slice(0, 100)));
  for (const w of [260, 330]) {
    await page.evaluate((w) => { const a = document.querySelector('[data-testid="painting-area-right"]'); if (a) a.style.width = a.style.minWidth = a.style.maxWidth = `${w}px`; }, w);
    await page.waitForTimeout(300);
    await page.locator(".pt-dgroup").filter({ has: page.getByTestId("painting-panel-layers") }).first().screenshot({ path: `look-dock-layers-deep-${w}.png` }).catch((e) => console.log("deep", String(e).slice(0, 120)));
  }
    console.log(found.length ? `\nLISTS HELD SHORT:\n${found.join("\n")}` : "\nno list held short");
} finally {
  await close();
}
