// A look at the painting view's panels (to fix what is cramped by what is drawn, not by guessing): each panel shown in its place at every
// Density, a picture of it saved (look-<density>-<panel>.png), and the spacing audit's problems in it printed. Run from the repo root after
// a build: node scripts/look-painting.mjs
import { openApp } from "./lib/bench-app.mjs";

// (a tall window: each panel shown whole, nothing cut off at the bottom)
const { page, close } = await openApp(undefined, { viewport: { width: 1600, height: 2400 } });
const run = async (id, o = {}) => {
  const r = await page.evaluate(([i, x]) => window.__canvastDebug.runCommand(i, x, "test"), [id, o]);
  if (!r?.ok) throw new Error(`${id}: ${r?.error ?? ""}`);
};
const { spacingAudit } = await import("../tests/e2e/spacing-audit.ts").catch(() => ({ spacingAudit: null }));
try {
  await run("go.painting");
  await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
  await run("painting.new", { width: 1200, height: 800 });
  await run("painting.smoothing", { type: "stabilizer" });
  // (as used: colours painted with in the history, so the strips show what they look like with patches)
  for (const hex of ["#808080", "#ffffff", "#7a1f2b", "#000000", "#a780c8", "#2f6f5a", "#d0a040", "#3060c0"]) {
    await run("painting.colour", { hex });
    await run("painting.stroke", { points: [[100, 100, 1], [200, 120, 1]] });
  }
  const panels = await page.evaluate(() => Object.keys(window.__canvastDebug.painting().panels));
  for (const density of ["dense", "compact", "comfortable"]) {
    await page.evaluate((d) => window.__canvastDebug.setSetting("ui.density", d), density);
    for (const panel of panels) {
      await run("painting.showPanel", { panel, on: true }).catch(() => {});
      await page.waitForTimeout(150);
      const el = page.getByTestId(`painting-panel-${panel}`);
      if (!(await el.isVisible().catch(() => false))) continue;
      const box = await el.boundingBox();
      await page.screenshot({ path: `look-${density}-${panel}.png`, clip: { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 40), width: Math.min(box.width + 16, 1600), height: Math.min(box.height + 48, 2400) } });
      if (spacingAudit) {
        const found = (await page.evaluate(spacingAudit, `${density}, ${panel}`)).filter((f) => true);
        for (const f of found) console.log(f);
      }
    }
  }
  // the top bars, once
  await page.screenshot({ path: "look-bars.png", clip: { x: 0, y: 0, width: 1600, height: 120 } });
} finally {
  await close();
}
