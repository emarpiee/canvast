// A look at the colour pickers (to lay them out by what is drawn, not by guessing): the painting's Colour panel floated and sized as a
// small, a short, a narrow, a wide and a large panel, in each of the picker's layouts, a picture of each saved (look-colour-<layout>-
// <size>.png); then the colour popover the rest of the app opens. Run from the repo root after a build: node scripts/look-colour.mjs
import { openApp } from "./lib/bench-app.mjs";

const { page, close } = await openApp(undefined, { viewport: { width: 1600, height: 1000 } });
const run = async (id, o = {}) => {
  const r = await page.evaluate(([i, x]) => window.__canvastDebug.runCommand(i, x, "test"), [id, o]);
  if (!r?.ok) throw new Error(`${id}: ${r?.error ?? ""}`);
};
const SIZES = [["small", 330, 430], ["short", 330, 260], ["narrow", 240, 600], ["wide", 860, 330], ["large", 860, 760]];
try {
  await run("go.painting");
  await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
  await run("painting.new", { width: 1200, height: 800 });
  // (as used: colours painted with, so the history shows patches; colours saved, so the picker's saved row has some)
  for (const hex of ["#808080", "#ffffff", "#7a1f2b", "#000000", "#a780c8", "#2f6f5a", "#d0a040", "#3060c0", "#c05080", "#40a0a0", "#e0c090", "#203050"]) {
    await run("painting.colour", { hex });
    await run("painting.stroke", { points: [[100, 100, 1], [200, 120, 1]] });
  }
  await run("painting.commonColours").catch(() => {});
  await run("painting.showPanel", { panel: "colour", on: true });
  await run("painting.dockPanel", { panel: "colour", float: true });
  await page.waitForTimeout(300);
  const panel = page.getByTestId("painting-panel-colour");
  const layouts = await panel.evaluate((p) => [...p.querySelectorAll("select")].flatMap((s) => [...s.options].map((o) => o.value)).filter((v) => ["wheel", "triangle", "circle", "plane", "sliders", "mixer"].includes(v)));
  console.log("layouts", layouts.join(", "));
  for (const layout of layouts) {
    await panel.evaluate((p, v) => {
      const s = [...p.querySelectorAll("select")].find((x) => [...x.options].some((o) => o.value === v));
      s.value = v;
      s.dispatchEvent(new Event("change", { bubbles: true }));
    }, layout);
    for (const [name, w, h] of SIZES) {
      await panel.evaluate((p, [W, H]) => {
        const box = p.closest(".dock-item") ?? p;
        box.style.width = `${W}px`;
        box.style.height = `${H}px`;
      }, [w, h]);
      await page.waitForTimeout(400);
      const box = await (await panel.evaluateHandle((p) => p.closest(".dock-item") ?? p)).asElement().boundingBox();
      await page.screenshot({ path: `look-colour-${layout}-${name}.png`, clip: { x: Math.max(0, box.x - 4), y: Math.max(0, box.y - 4), width: Math.min(box.width + 8, 1600), height: Math.min(box.height + 8, 1000) } });
      // (what spills out of the panel or is cut off, in words)
      const spill = await panel.evaluate((p) => {
        const b = (p.closest(".dock-item") ?? p).getBoundingClientRect(), out = [];
        for (const e of p.querySelectorAll("*")) {
          const r = e.getBoundingClientRect();
          if (!r.width || !r.height || getComputedStyle(e).visibility === "hidden") continue;
          if (r.right > b.right + 1 || r.bottom > b.bottom + 1) out.push(`${e.tagName.toLowerCase()}.${[...e.classList].join(".")}`);
        }
        return [...new Set(out)].slice(0, 8);
      });
      if (spill.length) console.log(layout, name, "outside:", spill.join(" "));
    }
  }
} finally {
  await close();
}
