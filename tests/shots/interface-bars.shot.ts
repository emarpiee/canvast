// README pictures of the bars at the top and on the right: the view buttons at the top left, the panels' buttons on the right edge, and
// the art file pictures' setting.
import { test, expect } from "./scene";

test("view-buttons", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  await s.canvas("Studies");
  await s.settle();
  await s.shot("view-buttons", await s.around({ els: ["#nav"], pad: 8 }));
});

test("panel-buttons", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 178 });
  const art = await s.art("random_sketch-color_study-20240707", "jurko_bohun-color_study-20241021", "johnny_depp-color_study-20240710");
  await s.canvas("Colour studies");
  const ids = await s.placeRow(art);
  await s.fit(ids, 0.5, [0.38, 0.5]);
  await s.p.getByRole("button", { name: "Layers panel" }).click();
  await expect(s.p.getByTestId("layers-panel")).toBeVisible();
  await s.settle();
  await s.shot("panel-buttons", await s.around({ els: ["#toolbar > .dock", '[data-testid="layers-panel"]', ".view-settings"], pad: 10 }));
});

test("art-pictures", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  await s.p.getByTestId("view-settings").click();
  await s.p.getByRole("tab", { name: "Performance" }).click();
  await s.settle();
  await s.shot("art-pictures", await s.around({ els: ['[data-row="quality.artCards"]'], pad: 12 }));
});
