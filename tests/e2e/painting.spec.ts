import type { Page } from "@playwright/test";
import { expect, test, command } from "./harness";
import type { App } from "./harness";

/**
 * The painting tool (src/painting/, its host src/ui/painting-host.ts): its own view with pixel layers, brushes that follow pressure,
 * selections, checkpoints and a timelapse, every action a command, saved in the library as OpenRaster. Pen pressure cannot be given by a
 * test (a mouse presses at 1), so strokes with pressure are sent as the stroke command's points.
 */

type State = { open: boolean; name: string; unsaved: boolean; width: number; height: number; layers: Array<{ id: string; name: string; kind: string; visible: boolean; opacity: number; blend: string; alphaLock: boolean }>; active: string; selection: boolean; undo: string | null; redo: string | null; strokes: number; brush: string; size: number; colour: string; eraser: boolean; tool: string; pose: { cx: number; cy: number; zoom: number; angle: number; mirror: boolean }; recording: boolean; frames: number; checkpoints: Array<{ id: string; name: string }>; ring: string; hash: string | null; panels: Record<string, boolean> };

const state = (p: Page): Promise<State> => p.evaluate(() => window.__canvastDebug.painting() as unknown as State);
const pixel = (p: Page, x: number, y: number, layer?: string): Promise<number[] | null> => p.evaluate(([a, b, l]) => window.__canvastDebug.paintingPixel(a as number, b as number, l as string | undefined), [x, y, layer] as const);
const selected = (p: Page): Promise<number> => p.evaluate(() => window.__canvastDebug.paintingSelected());
const stroke = (p: Page, points: number[][], o: Record<string, unknown> = {}): Promise<void> => command(p, "painting.stroke", { points, ...o });

/** The Painting view, by its tab, with a new painting of 800 × 600 in view. */
async function openPainting(app: App): Promise<void> {
  const p = app.page;
  // (its tab, or on a phone, where the top row has no room for it, the palette's Painting)
  if (await p.getByTestId("view-painting").isVisible()) await p.getByTestId("view-painting").click();
  else await command(p, "go.painting");
  await expect(p.getByTestId("painting-view")).toBeVisible();
  await expect.poll(async () => (await state(p))?.open).toBe(true);
  await command(p, "painting.new", { width: 800, height: 600 });
  await command(p, "painting.colour", { hex: "#ff0000" });
  await command(p, "painting.brush", { id: "round-hard" });
  await command(p, "painting.size", { px: 20 });
  await command(p, "painting.opacity", { value: 1 });
  await command(p, "painting.stabilizer", { value: 0 });
  await expect.poll(async () => (await state(p)).width).toBe(800);
}

/** A point of the painting, on the screen (the view upright and not mirrored). */
async function screenOf(p: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const s = await state(p);
  const r = (await p.locator(".pt-stage").boundingBox())!;
  return { x: r.x + r.width / 2 + (x - s.pose.cx) * s.pose.zoom, y: r.y + r.height / 2 + (y - s.pose.cy) * s.pose.zoom };
}

test.describe("the Painting view", () => {
  test("a mouse stroke paints the active layer as one undo step; Ctrl+Z and Ctrl+Shift+Z take it back and forth", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const s0 = await state(p);
    const a = await screenOf(p, 200, 300), b = await screenOf(p, 600, 300);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 12 });
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).strokes).toBe(1);
    expect((await pixel(p, 400, 300, s0.active))!.slice(0, 4)).toEqual([255, 0, 0, 255]);
    expect((await pixel(p, 400, 200, s0.active))![3]).toBe(0);
    expect((await state(p)).undo).toBe("Stroke");
    await p.keyboard.press("Control+z");
    await expect.poll(async () => (await pixel(p, 400, 300, s0.active))![3]).toBe(0);
    await p.keyboard.press("Control+Shift+z");
    await expect.poll(async () => (await pixel(p, 400, 300, s0.active))![3]).toBe(255);
    // the paper under it, and the whole picture shows the stroke
    expect((await pixel(p, 400, 200))!.slice(0, 3)).toEqual([255, 255, 255]);
  });

  test("switched off in the code (src/app/packages.ts), the app runs without it: no tab, view, command or Settings page of it", async ({ app }) => {
    const p = app.page;
    await expect(p.getByTestId("view-painting")).toBeVisible();
    // (#debug-no-painting: the tests' way to run the app once as if its line in packages.ts were false)
    await p.goto(p.url().replace(/#.*$/, "") + "#debug-no-painting");
    await p.reload();
    await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
    await expect(p.getByTestId("view-painting")).toBeHidden();
    const ids = (await p.evaluate(() => window.__canvastDebug.commandList())).map((c) => c.id);
    expect(ids.filter((id) => id.startsWith("painting.") || id === "go.painting")).toEqual([]);
    expect((await p.evaluate(() => window.__canvastDebug.runCommand("painting.new", {}, "test"))).ok).toBe(false);
    // the rest works: the library, the notes, Settings (without its Painting page) and the canvas
    await p.evaluate(() => window.__canvastDebug.setView("assets"));
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.appView())).toBe("assets");
    await p.evaluate(() => window.__canvastDebug.setView("notes"));
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.appView())).toBe("notes");
    await p.getByTestId("view-settings").click();
    await expect(p.locator("#settings-view")).toBeVisible();
    await expect(p.locator("#settings-view").getByRole("tab", { name: "Painting" })).toHaveCount(0);
    await p.evaluate(() => window.__canvastDebug.setView("canvas"));
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.appView())).toBe("canvas");
    expect(app.consoleErrors).toEqual([]);
  });

  test("layers: new, opacity and blend, group, merge down and delete, each undone", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.layerNew", { name: "Shadows" });
    let s = await state(p);
    expect(s.layers.map((l) => l.name)).toEqual(["Paper", "Layer 1", "Shadows"]);
    await command(p, "painting.layerSet", { opacity: 0.5, blend: "multiply" });
    s = await state(p);
    expect(s.layers[2]).toMatchObject({ opacity: 0.5, blend: "multiply" });
    await stroke(p, [[100, 100, 1], [300, 100, 1]]);
    // multiply at half: red over white stays red-ish, lighter in green and blue than full red
    const px = (await pixel(p, 200, 100))!;
    expect(px[0]).toBe(255);
    expect(px[1]).toBeGreaterThan(100);
    await command(p, "painting.layerGroup");
    s = await state(p);
    expect(s.layers.map((l) => l.kind)).toEqual(["paint", "paint", "group", "paint"]);
    await command(p, "painting.undo");
    await command(p, "painting.layerMerge");
    s = await state(p);
    expect(s.layers.map((l) => l.name)).toEqual(["Paper", "Layer 1"]);
    expect((await pixel(p, 200, 100, s.active))![3]).toBeGreaterThan(0);
    await command(p, "painting.undo");
    await command(p, "painting.layerDelete");
    expect((await state(p)).layers.map((l) => l.name)).toEqual(["Paper", "Layer 1"]);
    await command(p, "painting.undo");
    expect((await state(p)).layers.map((l) => l.name)).toEqual(["Paper", "Layer 1", "Shadows"]);
    // the layers panel lists them, the top one first
    await expect(p.locator(".pt-layer .pt-layer-name")).toHaveText(["Shadows", "Layer 1", "Paper"]);
  });

  test("selections: painting stays inside; Select opaque replaces, adds, subtracts and intersects", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    // a rectangle dragged with the Rectangle select tool
    await command(p, "painting.tool", { tool: "rect" });
    const a = await screenOf(p, 100, 100), b = await screenOf(p, 300, 300);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(() => selected(p)).toBeGreaterThan(0.07);
    expect(await selected(p)).toBeLessThan(0.1);
    await command(p, "painting.tool", { tool: "brush" });
    await stroke(p, [[20, 200, 1], [500, 200, 1]], { size: 30 });
    expect((await pixel(p, 200, 200, layer))![3]).toBe(255);
    expect((await pixel(p, 50, 200, layer))![3]).toBe(0);
    expect((await pixel(p, 400, 200, layer))![3]).toBe(0);
    await command(p, "painting.selectNone");
    // a square of paint on a layer of its own, then its opaque part as the selection
    await command(p, "painting.layerNew");
    const sq = (await state(p)).active;
    await command(p, "painting.select", { shape: { kind: "rect", x: 400, y: 0, w: 400, h: 600 } });
    await command(p, "painting.fill", { colour: "#00ff00" });
    await command(p, "painting.selectNone");
    expect(await selected(p)).toBe(1);
    await command(p, "painting.selectOpaque", { layer: sq });
    await expect.poll(() => selected(p)).toBeCloseTo(0.5, 1);
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 800, h: 300 }, mode: "add" });
    expect(await selected(p)).toBeCloseTo(0.75, 1);
    await command(p, "painting.selectOpaque", { layer: sq, mode: "subtract" });
    expect(await selected(p)).toBeCloseTo(0.25, 1);
    await command(p, "painting.selectAll");
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 800, h: 300 } });
    await command(p, "painting.selectOpaque", { layer: sq, mode: "intersect" });
    expect(await selected(p)).toBeCloseTo(0.25, 1);
    // Ctrl+Shift+click on the layer's picture adds its opaque part, as Shift adds with any selection tool
    await p.locator(`.pt-layer[data-layer="${layer}"] .pt-thumb`).click({ modifiers: ["Control", "Shift"] });
    await expect.poll(() => selected(p)).toBeGreaterThan(0.25);
    await command(p, "painting.selectInvert");
    expect(await selected(p)).toBeLessThan(0.75);
  });

  test("smudge pushes paint along and blur softens its edge", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 200, h: 200 } });
    await command(p, "painting.fill");
    await command(p, "painting.selectNone");
    expect((await pixel(p, 330, 200, layer))![3]).toBe(0);
    await stroke(p, [[200, 200, 1], [260, 200, 1], [340, 200, 1], [380, 200, 1]], { brush: "smear", size: 40 });
    expect((await pixel(p, 330, 200, layer))![3]).toBeGreaterThan(0);
    const edge = (await pixel(p, 296, 120, layer))![3]!;
    await stroke(p, [[300, 100, 1], [300, 150, 1], [300, 190, 1]], { brush: "blur", size: 60 });
    expect((await pixel(p, 296, 120, layer))![3]).toBeLessThan(edge);
    expect((await pixel(p, 304, 120, layer))![3]).toBeGreaterThan(0);
  });

  test("saved in the library as OpenRaster, opened again as it was, placed on a canvas", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.layerNew", { name: "Ink" });
    await stroke(p, [[100, 100, 1], [700, 500, 1]], { colour: "#0000ff", size: 12 });
    await command(p, "painting.layerSet", { blend: "multiply", opacity: 0.8 });
    await command(p, "painting.save");
    const s = await state(p);
    expect(s.hash).toBeTruthy();
    expect(s.unsaved).toBe(false);
    const items = (await p.evaluate(() => window.__canvastDebug.assetListing())).entries;
    const item = items.find((e) => e.hash === s.hash)!;
    expect(item.name).toMatch(/^Painting .+\.ora$/);
    await command(p, "painting.new", { width: 64, height: 64 });
    expect((await state(p)).width).toBe(64);
    await command(p, "painting.open", { hash: s.hash });
    const back = await state(p);
    expect(back.width).toBe(800);
    expect(back.layers.map((l) => [l.name, l.blend, Math.round(l.opacity * 10)])).toEqual([["Paper", "normal", 10], ["Layer 1", "normal", 10], ["Ink", "multiply", 8]]);
    expect((await pixel(p, 400, 300, back.active))!.slice(0, 4)).toEqual([0, 0, 255, 255]);
    const before = (await p.evaluate(() => window.__canvastDebug.objects())).length;
    await command(p, "painting.place");
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.appView())).toBe("canvas");
    await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.objects())).length).toBe(before + 1);
  });

  test("a checkpoint brings the layer back as it was, and undo brings it back again", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    await stroke(p, [[100, 300, 1], [300, 300, 1]]);
    await command(p, "painting.checkpoint", { name: "Lines" });
    const cp = (await state(p)).checkpoints[0]!;
    expect(cp.name).toBe("Lines");
    await stroke(p, [[500, 300, 1], [700, 300, 1]]);
    expect((await pixel(p, 600, 300, layer))![3]).toBe(255);
    await p.locator(`[data-cp="${cp.id}"] [data-cp-back]`).click();
    await expect.poll(async () => (await pixel(p, 600, 300, layer))![3]).toBe(0);
    expect((await pixel(p, 200, 300, layer))![3]).toBe(255);
    await command(p, "painting.undo");
    expect((await pixel(p, 600, 300, layer))![3]).toBe(255);
  });

  test("the timelapse takes a picture every few strokes and makes a GIF in the library", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.record", { on: true, every: 2 });
    const first = (await state(p)).frames;
    for (let i = 0; i < 4; i++) await stroke(p, [[100 + i * 100, 100, 1], [150 + i * 100, 500, 1]]);
    await expect.poll(async () => (await state(p)).frames).toBe(first + 2);
    await command(p, "painting.exportGif");
    const gif = (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.find((e) => e.name.endsWith("timelapse.gif"));
    expect(gif).toBeTruthy();
  });

  test("the pop-up palette (right-click) and the brush pie (Q) choose brushes; the view turns and mirrors (4, 6, 5, M)", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    await p.mouse.click(mid.x, mid.y, { button: "right" });
    await expect(p.getByTestId("painting-ring")).toBeVisible();
    expect((await state(p)).ring).toBe("palette");
    await p.getByTestId("painting-ring").getByRole("button", { name: "Pencil" }).click();
    await expect(p.getByTestId("painting-ring")).toBeHidden();
    expect((await state(p)).brush).toBe("pencil");
    // the pie: held Q, a move toward a slice, Q let go
    await p.mouse.move(mid.x, mid.y);
    await p.keyboard.down("q");
    await expect(p.getByTestId("painting-ring")).toBeVisible();
    const box = (await p.getByTestId("painting-ring").getByRole("button", { name: "Ink pen" }).boundingBox())!;
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
    await p.keyboard.up("q");
    await expect(p.getByTestId("painting-ring")).toBeHidden();
    expect((await state(p)).brush).toBe("ink");
    await p.keyboard.press("6");
    expect((await state(p)).pose.angle).toBe(15);
    await p.keyboard.press("m");
    expect((await state(p)).pose.mirror).toBe(true);
    await p.keyboard.press("5");
    expect((await state(p)).pose.angle).toBe(0);
    // E held: the eraser while held, back when let go
    await p.keyboard.down("e");
    expect((await state(p)).eraser).toBe(true);
    await p.waitForTimeout(350);
    await p.keyboard.up("e");
    expect((await state(p)).eraser).toBe(false);
  });

  test("an AI agent may paint in a test setup (in everyday use strokes are refused to it)", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const r = await p.evaluate(() => window.__canvastDebug.runCommand("painting.stroke", { points: [[10, 10, 1], [60, 60, 1]] }, "agent"));
    expect(r.ok).toBe(true);
    expect((await state(p)).strokes).toBe(1);
  });

  test("on a small screen the touch bar shows and the panels are one stack", async ({ app }) => {
    const p = app.page;
    await p.setViewportSize({ width: 420, height: 820 });
    await openPainting(app);
    await expect(p.locator(".pt-touch")).toBeVisible();
    await expect(p.locator(".pt-side.is-left")).toBeHidden();
  });
});

test("speed: how long the pen's moves and its lift take with a small and a large brush (printed, for the record)", async ({ app }, info) => {
  test.skip(info.project.name !== "chromium" && info.project.name !== "chromium-cpu", "measured in Chromium, with and without a graphics card");
  const p = app.page;
  await openPainting(app);
  await command(p, "painting.new", { width: 2400, height: 1600 });
  const out: Record<string, number> = {};
  for (const [brush, size] of [["round-hard", 50], ["round-soft", 500], ["smear", 120]] as const) {
    await command(p, "painting.brush", { id: brush });
    await command(p, "painting.size", { px: size });
    // a pen's stroke across the painting: 300 moves of 6 px, each as the browser sends it, then the lift
    const r = await p.evaluate(async () => {
      const el = document.querySelector<HTMLCanvasElement>(".pt-surface")!, b = el.getBoundingClientRect();
      const ev = (type: string, i: number): PointerEvent => new PointerEvent(type, { pointerId: 77, pointerType: "pen", pressure: 0.8, button: 0, buttons: 1, isPrimary: true, bubbles: true, clientX: b.left + b.width * 0.15 + i * 2, clientY: b.top + b.height * 0.5 + Math.sin(i / 25) * b.height * 0.15 });
      const before = (window.__canvastDebug.painting() as { strokes: number }).strokes;
      el.dispatchEvent(ev("pointerdown", 0));
      const t0 = performance.now();
      for (let i = 1; i <= 300; i++) el.dispatchEvent(ev("pointermove", i));
      const t1 = performance.now();
      el.dispatchEvent(ev("pointerup", 300));
      while ((window.__canvastDebug.painting() as { strokes: number }).strokes === before && performance.now() - t1 < 10_000) await new Promise((ok) => setTimeout(ok, 5));
      return { move: (t1 - t0) / 300, lift: performance.now() - t1, parts: (window.__canvastDebug.painting() as { lift: Record<string, number> }).lift };
    });
    out[`${brush} ${size}px: ms per pen move`] = Math.round(r.move * 100) / 100;
    out[`${brush} ${size}px: ms to lift`] = Math.round(r.lift);
    out[`${brush} ${size}px: lift parts ${JSON.stringify(r.parts)}`] = 0;
  }
  const s = await p.evaluate(() => window.__canvastDebug.painting() as { strokes: number });
  expect(s.strokes).toBe(3);
  const mem = await p.evaluate(() => window.__canvastDebug.runCommand("painting.info", {}, "test"));
  console.log(`PAINTING-SPEED ${info.project.name} ${JSON.stringify(out)} ${JSON.stringify((mem as { what?: string }).what)}`);
});

test("load: how hard the computer works with the painting open, idle, hovering and painting (printed, for the record)", async ({ app }, info) => {
  test.skip(info.project.name !== "chromium" && info.project.name !== "chromium-cpu", "measured in Chromium");
  const p = app.page;
  await openPainting(app);
  await command(p, "painting.new", { width: 2400, height: 1600 });
  await command(p, "painting.brush", { id: "round-soft" });
  await command(p, "painting.size", { px: 120 });
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("Performance.enable");
  const busy = async (): Promise<number> => {
    const m = (await cdp.send("Performance.getMetrics")) as { metrics: Array<{ name: string; value: number }> };
    return m.metrics.find((x) => x.name === "TaskDuration")!.value;
  };
  const box = (await p.locator(".pt-surface").boundingBox())!;
  const out: Record<string, number> = {};
  // three seconds each: nothing, the mouse moving over the painting, a stroke with the mouse held (real moves, one per frame)
  for (const phase of ["idle", "hover", "paint"] as const) {
    if (phase === "paint") await p.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
    if (phase === "paint") await p.mouse.down();
    const b0 = await busy(), t0 = Date.now();
    let i = 0;
    while (Date.now() - t0 < 3000) {
      if (phase === "idle") await p.waitForTimeout(50);
      else {
        i++;
        await p.mouse.move(box.x + box.width * (0.2 + 0.6 * ((i % 180) / 180)), box.y + box.height * (0.5 + 0.2 * Math.sin(i / 15)));
        await p.waitForTimeout(16);
      }
    }
    const share = (await busy()) - b0, wall = (Date.now() - t0) / 1000;
    if (phase === "paint") await p.mouse.up();
    out[`${phase}: % of one processor core busy`] = Math.round((share / wall) * 1000) / 10;
  }
  const d = (await p.evaluate(() => window.__canvastDebug.painting())) as { drawn?: { frames: number; ms: number; overs: number; overMs: number } };
  if (d.drawn) out["frames drawn, painting / over it"] = Number(`${d.drawn.frames}.${d.drawn.overs}`);
  if (d.drawn) out["ms per painting frame"] = Math.round((d.drawn.ms / Math.max(1, d.drawn.frames)) * 100) / 100;
  console.log(`PAINTING-LOAD ${info.project.name} ${JSON.stringify(out)}`);
});
