// README pictures of "Painting": a landscape study painted by the shot itself in the Painting view, with its panels; the brushes; the
// pop-up palette at the pen; a selection from a layer's opaque part; checkpoints; the timelapse; its Settings page. Every stroke is the
// command painting.stroke with made-up pen pressure (the shots run in a test setup, where strokes may be sent this way).
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect, OUT } from "./scene";

// (for a look at the pictures where the run's files cannot be fetched: each printed in the log, in parts) TEMPORARY
const print = (...names: string[]): void => {
  for (const n of names) {
    const b = readFileSync(resolve(OUT, `${n}.png`)).toString("base64");
    for (let i = 0; i < b.length; i += 60000) console.log(`SHOT-B64 ${n} ${i / 60000} ${b.slice(i, i + 60000)}`);
  }
};

const run = async (p: Page, id: string, options: Record<string, unknown> = {}): Promise<void> => {
  const r = await p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [`painting.${id}`, options] as const);
  expect(r, `painting.${id}`).toMatchObject({ ok: true });
};
/** A stroke along points, the pressure rising and falling along it as a hand's does. */
const stroke = (p: Page, pts: Array<[number, number]>, o: Record<string, unknown> = {}): Promise<void> =>
  run(p, "stroke", { points: pts.map(([x, y], i) => [x, y, 0.35 + 0.65 * Math.sin((Math.PI * (i + 0.5)) / pts.length)]), ...o });
/** A wavy line across, for a ridge or a horizon. */
const wave = (x0: number, x1: number, y: number, amp: number, phase: number, n = 24): Array<[number, number]> =>
  Array.from({ length: n }, (_, i) => [x0 + ((x1 - x0) * i) / (n - 1), y + Math.sin(i * 0.55 + phase) * amp + Math.sin(i * 1.7 + phase) * amp * 0.3]);

/** A small dusk landscape: sky, two ranges of hills, a field, a tree and its light. Six layers. */
async function study(p: Page): Promise<void> {
  await run(p, "new", { width: 1600, height: 1000 });
  await run(p, "stabilizer", { value: 0 });
  await run(p, "layerSet", { name: "Sky" });
  await run(p, "select", { shape: { kind: "rect", x: 0, y: 0, w: 1600, h: 720 } });
  await run(p, "fill", { colour: "#9db8cf" });
  await run(p, "selectNone");
  for (const [y, c, s] of [[60, "#3f5f86", 320], [180, "#5f7fa3", 260], [560, "#f1c79a", 300], [650, "#f6dcb0", 220]] as const) await stroke(p, wave(-100, 1700, y, 20, y), { brush: "airbrush", colour: c, size: s, opacity: 0.8 });
  await run(p, "layerNew", { name: "Far hills" });
  await run(p, "select", { shape: { kind: "lasso", points: [...wave(0, 1600, 560, 40, 1, 30), [1600, 1000], [0, 1000]] } });
  await run(p, "fill", { colour: "#7f8fa8" });
  await run(p, "selectNone");
  await stroke(p, wave(0, 1600, 560, 40, 1, 30), { brush: "blend", size: 90 });
  await run(p, "layerNew", { name: "Field" });
  await run(p, "select", { shape: { kind: "lasso", points: [...wave(0, 1600, 720, 26, 4, 30), [1600, 1000], [0, 1000]] } });
  await run(p, "fill", { colour: "#55683f" });
  for (let i = 0; i < 7; i++) await stroke(p, wave(-50, 1650, 760 + i * 36, 8, i), { brush: "chalk", colour: i % 2 ? "#6f8a4c" : "#46582f", size: 34, opacity: 0.6 });
  await run(p, "selectNone");
  await run(p, "layerNew", { name: "Tree" });
  await stroke(p, [[1140, 900], [1136, 820], [1130, 730], [1126, 640], [1122, 560]], { brush: "ink", colour: "#2c2621", size: 26 });
  for (const [a, b] of [[[1128, 640], [1060, 560]], [[1126, 600], [1200, 520]], [[1124, 580], [1110, 470]]] as const) await stroke(p, [a as [number, number], b as [number, number]], { brush: "ink", colour: "#2c2621", size: 10 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, r = 70 + (i % 3) * 24, cx = 1122 + Math.cos(a) * r, cy = 500 + Math.sin(a) * r * 0.7;
    await stroke(p, [[cx, cy], [cx + 18, cy - 10], [cx + 28, cy + 6]], { brush: "chalk", colour: i % 3 ? "#2f4428" : "#45603a", size: 70 });
  }
  await stroke(p, [[1060, 470], [1100, 440], [1150, 450]], { brush: "wet", colour: "#c8b27a", size: 40 });
  await run(p, "layerNew", { name: "Glow" });
  await run(p, "layerSet", { blend: "screen", opacity: 0.7 });
  await stroke(p, wave(200, 1400, 640, 6, 2, 12), { brush: "airbrush", colour: "#f0a868", size: 360, opacity: 0.55 });
  await run(p, "layerPick", { layer: await p.evaluate(() => (window.__canvastDebug.painting() as { layers: Array<{ id: string; name: string }> }).layers.find((l) => l.name === "Tree")!.id) });
  await run(p, "colour", { hex: "#2f4428" });
  await run(p, "brush", { id: "chalk" });
  await run(p, "size", { px: 48 });
  await run(p, "fit");
}

async function open(p: Page): Promise<void> {
  await p.getByTestId("view-painting").click();
  await expect(p.getByTestId("painting-view")).toBeVisible();
  await expect.poll(() => p.evaluate(() => (window.__canvastDebug.painting() as { open?: boolean } | null)?.open)).toBe(true);
}

test("painting", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  const p = s.p;
  await open(p);
  await run(p, "record", { on: true, every: 3 });
  await study(p);
  await s.settle(600);
  await s.shot("painting");
  await s.shot("painting-brushes", await s.around({ els: ['[data-testid="painting-panel-brushes"]'], pad: 8 }));
  // the pop-up palette at the pen
  const stage = (await p.locator(".pt-stage").boundingBox())!;
  await p.mouse.click(stage.x + stage.width * 0.55, stage.y + stage.height * 0.5, { button: "right" });
  await expect(p.getByTestId("painting-ring")).toBeVisible();
  await s.shot("painting-palette", await s.around({ els: ['[data-testid="painting-ring"]'], pad: 12 }));
  await p.keyboard.press("Escape");
  await expect(p.getByTestId("painting-ring")).toBeHidden();
  // the tree's paint as the selection: Ctrl+click on its layer's picture
  const tree = await p.evaluate(() => (window.__canvastDebug.painting() as { layers: Array<{ id: string; name: string }> }).layers.find((l) => l.name === "Tree")!.id);
  await p.locator(`.pt-layer[data-layer="${tree}"] .pt-thumb`).click({ modifiers: ["Control"] });
  await s.settle(400);
  await s.shot("painting-selection");
  await run(p, "selectNone");
  // checkpoints of the tree
  await run(p, "checkpoint", { name: "Bare branches" });
  await stroke(p, [[1180, 430], [1230, 470], [1250, 520]], { brush: "chalk", colour: "#45603a", size: 80 });
  await run(p, "checkpoint", { name: "Fuller crown" });
  await s.settle(300);
  await s.shot("painting-versions", await s.around({ els: ['[data-testid="painting-panel-versions"]'], pad: 8 }));
  await s.shot("painting-timelapse", await s.around({ els: ['[data-testid="painting-panel-recorder"]'], pad: 8 }));
  print("painting", "painting-brushes", "painting-palette", "painting-selection", "painting-versions", "painting-timelapse");
});

test("painting-settings", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  await s.p.evaluate(() => window.__canvastDebug.setView("settings"));
  await s.p.locator('[data-tab="painting"]').first().click();
  await s.settle(400);
  await s.shot("painting-settings");
  print("painting-settings");
});
