// README pictures of Pins (ADR 0208): a canvas of studies pinned above the painting it serves, and a folder of the library as a
// gallery beside the canvas (manifest.ts).
import { test, expect } from "./scene";

test("pins", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 200 });
  const [sketch, painting] = await s.art("austin_abrams-resident_evil-20261107", "take-me-back-to-november-nft-20211101");
  // the studies, on a canvas of their own
  await s.canvas("Sketches");
  const studies = await s.place([sketch!]);
  await s.fit(studies, 0.7);
  const cid = await s.p.evaluate(() => window.__canvastDebug.session().current!.canvasId);
  // the painting being worked on, with the studies pinned above it
  await s.canvas("Painting");
  const work = await s.place([painting!]);
  await s.fit(work, 0.6, [0.66, 0.5]);
  await s.p.evaluate((c) => window.__canvastDebug.runCommand("pins.open", { canvas: c }, "test"), cid);
  await expect(s.p.getByTestId("pins").locator(".pins-canvas")).toBeVisible();
  await s.settle(600);
  // (the studies in sight in the window: the window is the view in use, then everything on its canvas is fitted, as F does)
  await s.p.getByTestId("pins").evaluate((el) => el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await s.p.evaluate(() => window.__canvastDebug.runCommand("view.fitAll", {}, "test"));
  await s.settle(800);
  await s.shot("pins", await s.around({ objects: work, els: ['[data-testid="pins"]'], pad: 20 }));
});

test("pins-gallery", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 30 });
  await s.art("johnny_depp-color_study-20240710", "random_sketch-color_study-20240707", "wild_rift-paint_your_poro-event-20241220", "sketch-20250220", "sketch-20250525", "jurko_bohun-color_study-20241021", "take-me-back-to-november-nft-20211101", "yellow_fruit-color_study-20240703");
  const [study] = await s.art("yellow_fruit-color_study-20240703");
  await s.canvas("Studies");
  const placed = await s.place([study!]);
  await s.fit(placed, 0.6, [0.68, 0.5]);
  await s.p.evaluate(() => window.__canvastDebug.runCommand("pins.open", { source: "all" }, "test"));
  const pins = s.p.getByTestId("pins");
  // (the library's grid of the folder in the window: the cards in sight loaded)
  await expect.poll(() => pins.locator(".asset-card img.is-loaded").count(), { timeout: 20_000 }).toBeGreaterThan(2);
  await s.settle(800);
  await s.shot("pins-gallery", await s.around({ objects: placed, els: ['[data-testid="pins"]'], pad: 20 }));
});
