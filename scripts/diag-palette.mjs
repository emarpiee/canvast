// diag: every command the palette offers with no words typed (on the canvas, nothing selected; then with a shape selected; then in the Library).
import { writeFileSync } from "node:fs";
import { openApp } from "./lib/bench-app.mjs";
const { page, close } = await openApp();
const dump = (label) => page.evaluate(async (l) => {
  const { findCommands } = window.__canvastPalette;
  return { l, rows: findCommands(window.__canvastPalette.all(), "").map((c) => [c.id ?? "", c.group, c.title, c.hint ?? "", c.paletteOnly ? "bar" : ""]) };
}, label);
const out = [];
out.push(await dump("canvas"));
await page.keyboard.press("u");
await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(700, 420, { steps: 4 }); await page.mouse.up();
await page.keyboard.press("v");
out.push(await dump("shape selected"));
await page.evaluate(() => window.__canvastDebug.setView?.("assets"));
out.push(await dump("library"));
writeFileSync("out/palette.json", JSON.stringify(out, null, 1));
for (const o of out) console.log(o.l, o.rows.length);
await close();
