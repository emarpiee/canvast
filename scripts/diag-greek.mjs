// diag: brand guidelines, zoomed out to ~0.063, rest, then zoomed in a little with the wheel: which pictures are laid mid-zoom.
import { openApp } from "./lib/bench-app.mjs";
const { page, close } = await openApp();
await page.getByTestId("save-status").click();
await page.getByTestId("set-import-input").setInputFiles("docs/brand/canvast-brand-guidelines.canvast");
await page.getByTestId("choose-ok").click({ timeout: 3000 }).catch(() => {});
await page.getByTestId("confirm-ok").click();
await page.getByTestId("toast").filter({ hasText: /Imported/ }).waitFor({ timeout: 180000 });
await page.keyboard.press("Escape");
await page.getByTestId("workspace-nav").click();
await page.getByTestId("workspace-menu").getByText("Logo and guidelines", { exact: true }).click().catch((e) => console.log("canvas", e.message));
if (await page.getByTestId("workspace-menu").isVisible()) await page.keyboard.press("Escape");
await page.waitForTimeout(1500);
await page.evaluate(() => document.activeElement?.blur());
const zoom = () => page.evaluate(() => window.__canvastDebug.camera?.().zoom ?? null).catch(() => null);
const vw = await page.evaluate(() => [innerWidth, innerHeight]);
const cx = vw[0] / 2, cy = vw[1] / 2;
await page.mouse.move(cx, cy);
// zoom out until the info bar says about 0.06
for (let i = 0; i < 40; i++) {
  const z = await page.getByText(/^Zoom /).first().textContent().catch(() => "");
  const v = parseFloat((z ?? "").replace(/[^0-9.]/g, ""));
  if (v && v <= 0.065) break;
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(60);
}
await page.waitForTimeout(4000); // rest: sharp picture and the surround
console.log("rest:", await page.getByText(/^Zoom /).first().textContent(), JSON.stringify(await page.evaluate(() => window.__canvastDebug.retainedStats().laidList)));
await page.screenshot({ path: "out/0-rest.png" });
for (let i = 1; i <= 3; i++) {
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(16);
  console.log(`mid ${i}:`, await page.getByText(/^Zoom /).first().textContent(), JSON.stringify(await page.evaluate(() => window.__canvastDebug.retainedStats().laidList)));
  await page.screenshot({ path: `out/${i}-mid.png` });
}
await page.waitForTimeout(3000);
console.log("rest again:", await page.getByText(/^Zoom /).first().textContent(), JSON.stringify(await page.evaluate(() => window.__canvastDebug.retainedStats().laidList)));
await page.screenshot({ path: "out/4-rest.png" });
await close();
