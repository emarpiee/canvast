// README pictures of "Painting": one of the developer's studies (Yellow fruit, color study) opened in the Painting view and worked over on
// layers of its own, with its panels; a new painting's window; layers; brushes and their tags; a filter; the File menu; the brush pie; a
// selection; checkpoints; the timelapse; the Settings page. Every stroke is the command painting.stroke with made-up pen pressure (the shots
// run in a test setup, where strokes may be sent this way).
import type { Page } from "@playwright/test";
import { test, expect, type Scene } from "./scene";

const run = async (p: Page, id: string, options: Record<string, unknown> = {}): Promise<void> => {
  const r = await p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [`painting.${id}`, options] as const);
  expect(r, `painting.${id}`).toMatchObject({ ok: true });
};
/** A stroke along points, the pressure rising and falling along it as a hand's does. */
const stroke = (p: Page, pts: Array<[number, number]>, o: Record<string, unknown> = {}): Promise<void> =>
  run(p, "stroke", { points: pts.map(([x, y], i) => [x, y, 0.35 + 0.65 * Math.sin((Math.PI * (i + 0.5)) / pts.length)]), ...o });
type Pt = [number, number];
type Layers = { layers: Array<{ id: string; name: string }> };
const layers = async (p: Page): Promise<Layers["layers"]> => (await p.evaluate(() => window.__canvastDebug.painting() as unknown as Layers)).layers;
/** A loop or an arc of an oval, in the painting's pixels. */
const arc = (cx: number, cy: number, rx: number, ry: number, from = 0, turn = Math.PI * 2.05, n = 28): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => [cx + rx * Math.cos(from + (turn * i) / n), cy + ry * Math.sin(from + (turn * i) / n)]);
/** The left pear's outline, its stem left out (the study is 720 x 900, and so is the painting). */
const PEAR: Pt[] = [[250, 258], [270, 265], [292, 300], [308, 350], [345, 420], [357, 485], [338, 550], [290, 586], [215, 588], [148, 558], [106, 485], [108, 420], [140, 370], [178, 318], [208, 268]];

/** The study opened in Painting; a soft light on a layer of its own, and construction lines on the layer over it. */
async function study(s: Scene): Promise<{ base: string }> {
  const p = s.p;
  const [hash] = await s.art("yellow_fruit-color_study-20240703");
  await run(p, "open", { hash, show: true });
  await expect(p.getByTestId("painting-view")).toBeVisible();
  await expect.poll(async () => (await layers(p)).length).toBe(1);
  const base = (await layers(p))[0]!.id;
  await run(p, "smoothing", { type: "none" });
  await run(p, "record", { on: true, every: 2 });
  await run(p, "layerNew", { name: "Light" });
  await run(p, "layerSet", { blend: "screen", opacity: 0.6 });
  await stroke(p, [[40, 210], [120, 280], [190, 330]], { brush: "airbrush", colour: "#ffe2a6", size: 260, opacity: 0.5 });
  await stroke(p, [[30, 640], [200, 700], [380, 690]], { brush: "airbrush", colour: "#fff1cf", size: 220, opacity: 0.35 });
  await run(p, "layerNew", { name: "Construction" });
  const line = { brush: "ink", colour: "#2f6fb0", size: 4 };
  await stroke(p, arc(230, 468, 124, 122), line);
  await stroke(p, arc(240, 320, 58, 62), line);
  await stroke(p, [[308, 176], [262, 230], [240, 320], [232, 468], [228, 592]], line);
  await stroke(p, arc(494, 452, 124, 132), line);
  await stroke(p, [[292, 612], [398, 560], [494, 452], [560, 340]], line);
  for (const y of [560, 590, 626]) await stroke(p, [[372, y], [700, y]], { ...line, size: 2 });
  await run(p, "colour", { hex: "#2f6fb0" });
  await run(p, "brush", { id: "chalk" });
  await run(p, "size", { px: 48 });
  await run(p, "fit");
  return { base };
}

async function open(p: Page): Promise<void> {
  await p.getByTestId("view-painting").click();
  await expect(p.getByTestId("painting-view")).toBeVisible();
  await run(p, "new", { width: 800, height: 600 }); // (it starts on the start page)
  await expect.poll(() => p.evaluate(() => (window.__canvastDebug.painting() as { open?: boolean } | null)?.open)).toBe(true);
}

test("painting", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  const p = s.p;
  await study(s);
  await s.settle(600);
  await s.shot("painting");
  await s.shot("painting-layers", await s.around({ els: ['[data-testid="painting-panel-layers"]'], pad: 8 }));
  await s.shot("painting-brushes", await s.around({ els: ['[data-testid="painting-panel-brushes"]'], pad: 8 }));
  // the brush pie under the pointer: the right button held, the pointer moved toward a brush
  const stage = (await p.locator(".pt-stage").boundingBox())!;
  await p.mouse.move(stage.x + stage.width * 0.55, stage.y + stage.height * 0.5);
  await p.mouse.down({ button: "right" });
  await expect(p.getByTestId("painting-pie")).toBeVisible();
  await p.mouse.move(stage.x + stage.width * 0.55 + 40, stage.y + stage.height * 0.5 - 90, { steps: 4 });
  await s.settle(300);
  await s.shot("painting-pie", await s.around({ els: ['[data-testid="painting-pie"]'], pad: 12 }));
  await p.keyboard.press("Escape");
  await p.mouse.up({ button: "right" });
  await expect(p.getByTestId("painting-pie")).toBeHidden();
  // checkpoints of the construction lines
  await run(p, "checkpoint", { name: "Rough ovals" });
  await stroke(p, [...PEAR, PEAR[0]!], { brush: "ink", colour: "#2f6fb0", size: 4 });
  await run(p, "checkpoint", { name: "Contour" });
  await s.settle(300);
  await p.getByTestId("painting-title-layers").getByRole("button", { name: "Checkpoints" }).click();
  await expect(p.getByTestId("painting-checkpoints")).toBeVisible();
  await s.settle(300);
  await s.shot("painting-versions", await s.around({ els: ['[data-testid="painting-checkpoints"]'], pad: 8 }));
  await p.getByTestId("painting-title-layers").getByRole("button", { name: "Checkpoints" }).click();
  await p.getByRole("tab", { name: "Timelapse" }).click();
  await s.settle(300);
  await s.shot("painting-timelapse", await s.around({ els: ['[data-testid="painting-panel-recorder"]'], pad: 8 }));
  await p.getByRole("tab", { name: "Layers" }).click();
  // a selection round the left pear: a shading stroke crosses it and stays inside
  await run(p, "layerNew", { name: "Shade" });
  await run(p, "layerSet", { blend: "multiply", opacity: 0.8 });
  await run(p, "select", { shape: { kind: "lasso", points: PEAR } });
  await stroke(p, [[40, 560], [220, 540], [420, 470]], { brush: "chalk", colour: "#9a5a1c", size: 90, opacity: 0.7 });
  await s.settle(400);
  await s.shot("painting-selection");
});

test("painting-new", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  const p = s.p;
  await open(p);
  await p.getByRole("button", { name: "New painting" }).first().click();
  const nw = p.getByTestId("painting-new-image");
  await expect(nw).toBeVisible();
  await nw.getByRole("tab", { name: "Print" }).click();
  await nw.locator('[data-n-card="a4"]').click();
  await s.settle(400);
  await s.shot("painting-new", await s.around({ els: ['[data-testid="painting-new-image"]'], pad: 12 }));
});

test("painting-brush-files", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  const p = s.p;
  await study(s);
  await run(p, "brushTagNew", { name: "Sketching" });
  await run(p, "brushTag", { tag: "" });
  const panel = p.getByTestId("painting-panel-brushes");
  await panel.locator(".pt-brush").first().click({ button: "right" });
  await p.getByRole("menuitem", { name: /Assign to tag/ }).click();
  await expect(p.getByRole("menuitem", { name: /^Sketching/ })).toBeVisible();
  await s.settle(300);
  await s.shot("painting-brush-files", await s.around({ els: ['[data-testid="painting-panel-brushes"]', ".pop-menu >> nth=1"], pad: 8 }));
});

test("painting-filters", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  const p = s.p;
  const { base } = await study(s);
  // the study's values: its own layer picked, the construction out of the way, Levels previewed on it
  for (const name of ["Construction", "Light"]) await run(p, "layerSet", { layer: (await layers(p)).find((l) => l.name === name)!.id, visible: false });
  await run(p, "layerPick", { layer: base });
  await run(p, "filter", { filter: "levels", ask: true });
  const win = p.getByTestId("painting-filter");
  await expect(win).toBeVisible();
  await win.getByRole("group", { name: /^Input levels/ }).focus();
  for (let i = 0; i < 12; i++) await p.keyboard.press("ArrowRight");
  await expect(win.getByRole("spinbutton", { name: "Input black point value" })).not.toHaveValue("0");
  await s.settle(800);
  await s.shot("painting-filters");
});

test("painting-saving", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  const p = s.p;
  await study(s);
  await p.getByRole("button", { name: "File options" }).click();
  await expect(p.getByRole("menuitem", { name: /Save As/ }).first()).toBeVisible();
  await s.settle(300);
  await s.shot("painting-saving", await s.around({ els: ['button[aria-label="File options"]', ".pop-menu"], pad: 8 }));
});

test("painting-settings", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  await s.p.evaluate(() => window.__canvastDebug.setView("settings"));
  await s.p.locator('[data-tab="painting"]').first().click();
  await s.settle(400);
  await s.shot("painting-settings");
});
