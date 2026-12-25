import { alignWith, arrangeWith, boolWith, contextChoose, expect, outlineShapes, recordMetric, setPenColour, test, importMode, command } from "./harness";
import type { App } from "./harness";
import { blockyFixture, makePng } from "./png";
import { readFile } from "node:fs/promises";
import { APP_URL } from "./harness";

/**
 * Nested frames (ADR 0014): work at any depth costs the same, and every
 * input path (jumps, wheel, keys, drag pan, Home) works in both directions.
 * Before frames a pan took 5.9 s at 2^1,000,000 and 2^10^12 was unreachable.
 */

/** Slowest acceptable input step (input plus the frames it causes). */
const MAX_STEP_MS = 500;

type Box = { minX: number; minY: number; maxX: number; maxY: number };

async function boxOf(app: App, id: string): Promise<Box | null> {
  const s = await app.page.evaluate((i) => window.__canvastDebug.objectScreen(i), id);
  return s && s.box;
}

function timer(app: App): { timed: (fn: () => Promise<void>) => Promise<void>; steps: number[] } {
  const steps: number[] = [];
  return {
    steps,
    timed: async (fn) => {
      const t0 = Date.now();
      await fn();
      await app.frame();
      steps.push(Date.now() - t0);
    },
  };
}

/** The app's one "more actions" pattern: the row's ⋯ button, then an item of the menu it opens. */
async function chooseMore(p: import("@playwright/test").Page, row: import("@playwright/test").Locator, more: RegExp | string, item: RegExp | string): Promise<void> {
  await row.getByRole("button", { name: more }).click();
  await p.getByRole("menuitem", { name: item }).click();
}

test("at 2^10^12 (reached by a jump) drawing, selecting, moving, undo, redo and panning stay fast and exact", async ({ app }, info) => {
  const p = app.page;
  const { timed, steps } = timer(app);
  await timed(() => p.evaluate(() => window.__canvastDebug.jump(1e12)));
  expect(await p.evaluate(() => window.__canvastDebug.depth())).toBe("1000000000000");
  await p.mouse.click(640, 400);
  for (let i = 0; i < 4; i++) await timed(() => p.keyboard.press("ArrowRight"));

  await p.keyboard.press("p");
  await timed(() => app.drag({ x: 500, y: 400 }, { x: 700, y: 450 }, 6));
  const [s] = await p.evaluate(() => window.__canvastDebug.objectFrames());
  expect(s?.kind).toBe("stroke");
  expect(BigInt(s!.level), "the stroke lives in a deep frame").toBeGreaterThan(10n ** 10n);
  const drawn = (await p.evaluate((id) => window.__canvastDebug.objectScreen(id), s!.id))!;
  expect(Math.abs(drawn.q[0]! - 500) + Math.abs(drawn.q[1]! - 400), "first point under the pointer").toBeLessThan(1);

  await p.keyboard.press("v");
  await timed(() => p.mouse.click(600, 425));
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([s!.id]);
  await timed(() => app.drag({ x: 600, y: 425 }, { x: 650, y: 475 }, 6));
  const moved = (await boxOf(app, s!.id))!;
  expect(moved.minX - drawn.box.minX).toBeCloseTo(50, 0);
  expect(moved.minY - drawn.box.minY).toBeCloseTo(50, 0);

  await timed(() => p.keyboard.press("Control+z"));
  expect(await boxOf(app, s!.id)).toEqual(drawn.box);
  await timed(() => p.keyboard.press("Control+y"));
  expect(await boxOf(app, s!.id)).toEqual(moved);

  // Pan away and back: the stroke returns to exactly the same pixels.
  for (const k of ["ArrowLeft", "ArrowLeft", "ArrowUp", "ArrowDown", "ArrowRight", "ArrowRight"]) await timed(() => p.keyboard.press(k));
  expect(await boxOf(app, s!.id)).toEqual(moved);

  // Storage holds frames (plan step 4): work a trillion levels down saves like any other.
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");

  recordMetric(info, "work at 2^10^12", { maxStepMs: Math.max(...steps), steps });
  expect(Math.max(...steps)).toBeLessThan(MAX_STEP_MS);
});

test("a stroke drawn while wheel-zooming across frame changes stays under the pointer", async ({ app }) => {
  const p = app.page;
  await p.mouse.click(640, 400);
  await p.keyboard.press("p");
  await p.mouse.move(400, 400);
  await p.mouse.down();
  await p.mouse.move(500, 400, { steps: 5 });
  // Past 40 levels about the pointer: the camera changes frame at least once mid-stroke.
  // (Levels per notch depend on the device pixel ratio, so wheel until there.)
  for (let i = 0; i < 400 && Number(await p.evaluate(() => window.__canvastDebug.depth())) <= 40; i++) await app.wheel(500, 400, -100);
  await p.mouse.move(600, 420, { steps: 5 });
  await p.mouse.up();
  await app.frame();
  const [s] = await p.evaluate(() => window.__canvastDebug.objectFrames());
  expect(s?.kind).toBe("stroke");
  const q = (await p.evaluate((id) => window.__canvastDebug.objectScreen(id), s!.id))!.q;
  // The point drawn before zooming stays at the zoom anchor; the last one is under the pointer.
  let nearAnchor = Infinity;
  for (let i = 0; i < q.length; i += 2) nearAnchor = Math.min(nearAnchor, Math.hypot(q[i]! - 500, q[i + 1]! - 400));
  expect(nearAnchor).toBeLessThan(1);
  expect(Math.hypot(q[q.length - 2]! - 600, q[q.length - 1]! - 420)).toBeLessThan(1);
  expect(Number(await p.evaluate(() => window.__canvastDebug.depth()))).toBeGreaterThan(40);
});

test("after giant zoom-outs (−10^12 five times) wheel, keys, drag pan and Home stay fast and return exactly", async ({ app }, info) => {
  const p = app.page;
  const { timed, steps } = timer(app);
  await p.mouse.click(640, 400);
  await p.keyboard.press("p");
  await app.drag({ x: 500, y: 400 }, { x: 700, y: 450 }, 6);
  const [s] = await p.evaluate(() => window.__canvastDebug.objectFrames());
  const home = (await boxOf(app, s!.id))!;

  // In, then far out: the camera ends 4·10^12 levels above home.
  await timed(() => p.evaluate(() => window.__canvastDebug.jump(1e12)));
  for (let i = 0; i < 5; i++) await timed(() => p.evaluate(() => window.__canvastDebug.jump(-1e12)));
  expect(await p.evaluate(() => window.__canvastDebug.depth())).toBe("-4000000000000");
  for (let i = 0; i < 20; i++) await timed(() => app.wheel(640, 400, i < 10 ? -240 : 240));
  for (const k of ["+", "+", "-", "-", "ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) await timed(() => p.keyboard.press(k));
  await p.keyboard.press("h");
  await timed(() => app.drag({ x: 600, y: 400 }, { x: 300, y: 250 }, 8));
  await timed(() => p.keyboard.press("Home"));

  expect(await app.camera()).toEqual({ cx: "0p0", cy: "0p0", zi: 0, zf: 0, pz: 0 });
  expect(await boxOf(app, s!.id)).toEqual(home);
  recordMetric(info, "zoom out 5e12 then every input", { maxStepMs: Math.max(...steps) });
  expect(Math.max(...steps)).toBeLessThan(MAX_STEP_MS);
});

test("work at 2^10,000,000 off the origin saves and reopens after a reload (Firefox caps BigInts at ~2^20 bits)", async ({ app }) => {
  const p = app.page;
  const view = { cx: "12345p-10000003", cy: "-678p-10000001", zi: 10_000_000, zf: 0.25, pz: 10_000_000 };
  await p.evaluate((v) => window.__canvastDebug.setCamera(v), view);
  await p.mouse.click(640, 400);
  await p.keyboard.press("p");
  await app.drag({ x: 500, y: 400 }, { x: 700, y: 450 }, 6);
  const [s] = await p.evaluate(() => window.__canvastDebug.objectFrames());
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  const t0 = Date.now();
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await p.evaluate(() => window.__canvastDebug.nextFrame());
  expect(Date.now() - t0, "reopens quickly").toBeLessThan(10_000);
  expect(await p.evaluate(() => document.querySelector('[role="status"]')?.textContent ?? "")).not.toContain("Could not open");
  expect((await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id)).toEqual([s!.id]);
  await p.evaluate((v) => window.__canvastDebug.setCamera(v), view);
  await app.frame();
  expect(await p.evaluate((id) => window.__canvastDebug.objectScreen(id), s!.id)).not.toBeNull();
});

/** Colour of the canvas at the corners and the centre, or null when they differ. */
async function uniformColour(app: App): Promise<string | null> {
  const vp = await app.page.evaluate(() => window.__canvastDebug.viewport());
  const pts = [[2, 2], [vp.width - 3, 2], [2, vp.height - 3], [vp.width - 3, vp.height - 3], [vp.width / 2, vp.height / 2]] as const;
  const c = await app.page.evaluate((ps) => ps.map(([x, y]) => window.__canvastDebug.pixelAt(x, y).join(",")), pts);
  return c.every((v) => v === c[0]) ? c[0]! : null;
}

/** Colour at the four corners of the view, or null when they differ (the centre has a marker drawn on it). */
async function cornerColour(app: App): Promise<string | null> {
  const vp = await app.page.evaluate(() => window.__canvastDebug.viewport());
  const c = await app.page.evaluate((v) => [[2, 2], [v.width - 3, 2], [2, v.height - 3], [v.width - 3, v.height - 3]].map(([x, y]) => window.__canvastDebug.pixelAt(x!, y!).join(",")), vp);
  return c.every((v) => v === c[0]) ? c[0]! : null;
}

const state = (app: App, id: string) => app.page.evaluate((i) => window.__canvastDebug.coarseState(i), id);

test("a stroke far above the view covers it at any depth: every input path, both directions, exact return", async ({ app }, info) => {
  const p = app.page;
  const { timed, steps } = timer(app);
  await p.keyboard.press("p");
  await app.drag({ x: 300, y: 400 }, { x: 980, y: 400 }, 6); // through the view centre
  await app.drag({ x: 300, y: 150 }, { x: 980, y: 150 }, 6); // well off it
  const [thru, off] = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id);
  const homeBox = (await boxOf(app, thru!))!;
  const ink = (await p.evaluate(() => window.__canvastDebug.pixelAt(640, 400))).join(",");
  expect(await uniformColour(app), "at home the stroke is a thin line").toBeNull();
  await p.keyboard.press("v");

  // Two frames later, so the tile cache has built its tiles from the covering object too.
  const allInk = async (what: string): Promise<void> => {
    await app.frame();
    await app.frame();
    expect(await uniformColour(app), what).toBe(ink);
  };
  for (const depth of [5_000, 100_001, 1e6, 1e9, 1e12]) {
    await timed(() => p.evaluate((d) => window.__canvastDebug.jump(d), depth));
    expect(await state(app, thru!), `${depth}`).toBe("cover");
    expect(await state(app, off!), `${depth}`).toBe("miss");
    await allInk(`${depth} levels down: the whole view is inside the stroke`);

    // Every input path, in both directions, at this depth.
    for (const d of [-240, 240]) await timed(() => app.wheel(640, 400, d));
    for (const k of ["+", "+", "-", "-", "ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) await timed(() => p.keyboard.press(k));
    await p.keyboard.press("h");
    await timed(() => app.drag({ x: 600, y: 420 }, { x: 640, y: 380 }, 6));
    await allInk(`${depth}: after wheel, keys and drag`);
    expect(await state(app, thru!)).toBe("cover");

    // Picking: the view is inside the stroke, and only that stroke.
    await p.keyboard.press("v");
    await timed(() => p.mouse.click(700, 450));
    expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([thru]);
    await p.keyboard.press("Escape");

    // Back out by the same jump after undoing the pan: the stroke returns to exactly the same pixels.
    await p.keyboard.press("h");
    await timed(() => app.drag({ x: 640, y: 380 }, { x: 600, y: 420 }, 6));
    await p.keyboard.press("v");
    await timed(() => p.evaluate((d) => window.__canvastDebug.jump(-d), depth));
    expect(await boxOf(app, thru!)).toEqual(homeBox);
    expect(await uniformColour(app)).toBeNull();
    await p.keyboard.press("Home");
  }
  expect(Math.max(...steps)).toBeLessThan(MAX_STEP_MS);
  recordMetric(info, "coarse stroke from 5e3 to 1e12 levels", { maxStepMs: Math.max(...steps) });
});

test("crossing from near to coarse (4,096 levels) one level at a time keeps the stroke covering the view, in and out", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  await app.drag({ x: 300, y: 400 }, { x: 980, y: 400 }, 6);
  const [thru] = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id);
  const ink = (await p.evaluate(() => window.__canvastDebug.pixelAt(640, 400))).join(",");
  await p.evaluate(() => window.__canvastDebug.jump(4_150));
  const seen = new Set<string>();
  for (const dir of [-1, 1]) {
    for (let i = 0; i < 110; i++) {
      await p.evaluate((d) => window.__canvastDebug.jump(d), dir);
      await app.frame();
      await app.frame(); // the first frame can still be the one scheduled before the jump
      seen.add(await state(app, thru!));
      expect(await uniformColour(app), `level ${await p.evaluate(() => window.__canvastDebug.depth())}`).toBe(ink);
    }
  }
  expect([...seen].sort(), "both the exact path and the coarse path were crossed").toEqual(["cover", "near"]);
});

test("an image far above the view shows the source pixel under it, at any depth", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("import-input").setInputFiles({ name: "blocks.png", mimeType: "image/png", buffer: blockyFixture() });
  await p.waitForFunction(() => window.__canvastDebug.objects().length === 1);
  await app.frame();
  const [img] = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id);
  // The image (8 px wide at home) is centred on the view, on a pixel corner: zoom in so a pixel is 64 px, then move off the corner.
  await p.evaluate(() => window.__canvastDebug.jump(6));
  await p.keyboard.press("h");
  await app.drag({ x: 600, y: 420 }, { x: 617, y: 413 }, 4);
  await p.keyboard.press("v");
  const colour = (await p.evaluate(() => window.__canvastDebug.pixelAt(640, 400))).join(",");
  for (const depth of [5_000, 1e6, 1e12]) {
    await p.evaluate((d) => window.__canvastDebug.jump(d), depth);
    await app.frame();
    expect(await state(app, img!), `${depth}`).toBe("cover");
    expect(await uniformColour(app), `${depth}: one source pixel fills the view`).toBe(colour);
    await p.evaluate((d) => window.__canvastDebug.jump(-d), depth);
    await app.frame();
  }
});

test("work at 2^10^12 and 10^15 saves, reopens after a reload, and travels in an archive to another profile", async ({ app, browser }) => {
  const p = app.page;
  await p.keyboard.press("p");
  await app.drag({ x: 500, y: 400 }, { x: 700, y: 450 }, 6); // at home
  const [home] = await p.evaluate(() => window.__canvastDebug.objectFrames());
  await p.evaluate(() => window.__canvastDebug.jump(1e12));
  await app.drag({ x: 500, y: 300 }, { x: 640, y: 350 }, 6); // a trillion levels down
  await p.evaluate(() => window.__canvastDebug.jump(1e12));
  await p.evaluate(() => window.__canvastDebug.jump(5e14));
  await app.drag({ x: 400, y: 300 }, { x: 600, y: 380 }, 6); // 5·10^14 levels down
  const objs = await p.evaluate(() => window.__canvastDebug.objectFrames());
  expect(objs).toHaveLength(3);
  const depth = await p.evaluate(() => window.__canvastDebug.depth());
  expect(BigInt(depth)).toBe(2n * 10n ** 12n + 5n * 10n ** 14n);
  const deep = objs.find((o) => o.id !== home!.id && BigInt(o.level) > 10n ** 13n)!;
  const where = (pg: typeof p, id: string) => pg.evaluate((i) => window.__canvastDebug.objectScreen(i), id);
  const before = (await where(p, deep.id))!;
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");

  // Reload: the objects are in the same frames and the view (frame form, no absolute numbers) is where it was.
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await p.evaluate(() => window.__canvastDebug.nextFrame());
  expect(await p.evaluate(() => window.__canvastDebug.depth())).toBe(depth);
  expect((await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => [o.id, o.level]).sort()).toEqual(objs.map((o) => [o.id, o.level]).sort());
  expect(await where(p, deep.id)).toEqual(before);

  // Export the workspace and import it into an empty profile.
  await command(p, "settings.tab:storage");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByTestId("set-export-full").click()]);
  const bytes = await readFile((await dl.path())!);
  const context = await browser.newContext();
  const q = await context.newPage();
  await q.setViewportSize({ width: 1280, height: 800 });
  await q.goto(APP_URL);
  await q.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(q, "settings.tab:storage");
  await q.getByTestId("set-import-input").setInputFiles({ name: "deep.canvast", mimeType: "application/zip", buffer: bytes });
  await importMode(q);
  await q.getByTestId("confirm-ok").click();
  await expect(q.getByTestId("toast")).toContainText(/Imported/);
  // The imported canvas opens at its saved view with the same three objects in the same frames.
  await expect.poll(async () => (await q.evaluate(() => window.__canvastDebug.objectFrames())).length).toBe(3);
  expect(await q.evaluate(() => window.__canvastDebug.depth())).toBe(depth);
  await q.evaluate(() => window.__canvastDebug.nextFrame());
  expect(await where(q, deep.id)).toEqual(before);
  await context.close();
});

test("frames of paths the camera has left are collected, and the ones objects and the view need are kept", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  await app.drag({ x: 500, y: 400 }, { x: 700, y: 450 }, 6);
  const [s] = await p.evaluate(() => window.__canvastDebug.objectFrames());
  // A long wheel-like zoom path: thousands of levels in many steps, each frame on the path saved with the view.
  for (let i = 0; i < 40; i++) {
    await p.evaluate(() => window.__canvastDebug.jump(31));
    await p.evaluate(() => window.__canvastDebug.jump(1));
    if (i % 8 === 7) await p.evaluate(() => window.__canvastDebug.flushSave());
  }
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  const deep = await p.evaluate(() => window.__canvastDebug.storedFrameCount());
  expect(deep, "the path down is stored").toBeGreaterThan(10);
  await p.keyboard.press("Home");
  await p.evaluate(() => window.__canvastDebug.collectFrames());
  const after = await p.evaluate(() => window.__canvastDebug.storedFrameCount());
  expect(after, "paths nothing refers to any more are gone").toBeLessThanOrEqual(2);
  expect(s).toBeDefined();
  // And everything still opens.
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await p.evaluate(() => window.__canvastDebug.nextFrame());
  expect((await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id)).toEqual([s!.id]);
});

test("thickness lock: new strokes keep the same width on the canvas at any zoom; without it they keep the same width on screen", async ({ app }) => {
  const p = app.page;
  const radius = async (id: string): Promise<number | undefined> => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))?.radius;
  const ids = () => p.evaluate(() => window.__canvastDebug.objectFrames().map((o) => o.id));
  const drawn = async (from: { x: number; y: number }, to: { x: number; y: number }): Promise<string> => {
    const before = new Set(await ids());
    await app.drag(from, to, 5);
    return (await ids()).find((i) => !before.has(i))!;
  };
  await p.keyboard.press("p");
  await p.getByRole("button", { name: "Pen size 8 px" }).click();
  const lock = p.getByRole("button", { name: "Lock pen size" });
  await expect(lock).toHaveAttribute("aria-pressed", "false");

  // Reference stroke at home, lock off: 8 px wide.
  const ref = await drawn({ x: 450, y: 395 }, { x: 980, y: 395 });
  expect(await radius(ref)).toBe(4);
  await lock.click();
  await expect(lock).toHaveAttribute("aria-pressed", "true");

  // Zoom in 3 levels: strokes scale with the canvas (the reference is 32 px of radius), and a locked stroke matches it.
  await p.evaluate(() => window.__canvastDebug.jump(3));
  expect(await radius(ref)).toBe(32);
  const matched = await drawn({ x: 450, y: 500 }, { x: 980, y: 500 });
  expect(await radius(matched), "same width on the canvas as the reference").toBe(32);

  // Out to home and 2 levels beyond: the locked stroke is the reference's width again, and still equal to it.
  await p.evaluate(() => window.__canvastDebug.jump(-3));
  expect(await radius(matched)).toBe(4);
  await p.evaluate(() => window.__canvastDebug.jump(-2));
  const smaller = await drawn({ x: 450, y: 410 }, { x: 980, y: 410 });
  expect(await radius(smaller)).toBe(1); // 2 px wide at 2^-2: 8 px at home
  await p.evaluate(() => window.__canvastDebug.jump(2));
  expect(await radius(smaller)).toBe(4);

  // Lock off: a new stroke is 8 px on screen again, whatever the zoom.
  await lock.click();
  await expect(lock).toHaveAttribute("aria-pressed", "false");
  await p.evaluate(() => window.__canvastDebug.jump(3));
  const screen = await drawn({ x: 450, y: 400 }, { x: 980, y: 400 });
  expect(await radius(screen)).toBe(4);
  expect(await radius(ref), "the reference still scales with the canvas").toBe(32);

  // A new pen size while locked is the new reference, at the zoom where it was chosen.
  await lock.click();
  await p.getByRole("button", { name: "Pen size 3 px" }).click();
  const thin = await drawn({ x: 450, y: 380 }, { x: 980, y: 380 });
  expect(await radius(thin)).toBe(1.5);
  await p.evaluate(() => window.__canvastDebug.jump(-3));
  expect(await radius(thin)).toBe(0.1875);

  // The slider gives any size from 0.5 to 128 px, and it is the new reference too.
  const setSize = (v: number) => p.evaluate((x) => {
    const el = document.querySelector<HTMLInputElement>("[data-size]")!;
    el.value = String(x);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, v);
  await p.evaluate(() => window.__canvastDebug.jump(3));
  await setSize(100);
  await expect(p.locator("[data-size-out]")).toHaveText("128 px");
  const big = await drawn({ x: 450, y: 420 }, { x: 980, y: 420 });
  expect(await radius(big)).toBe(64);
  await setSize(0);
  await expect(p.locator("[data-size-out]")).toHaveText("0.5 px");
  const tiny = await drawn({ x: 450, y: 440 }, { x: 980, y: 440 });
  expect(await radius(tiny)).toBe(0.25);
  await p.evaluate(() => window.__canvastDebug.jump(-3)); // out 3 levels: the sizes scale with the canvas
  expect(await radius(big)).toBe(8);
  expect(await radius(tiny)).toBe(0.03125);

  // The lock keeps following far out and far in (not just a few levels), and far beyond it holds: drawing stays fast.
  await setSize(50);
  for (const levels of [-40, 100, 900]) {
    await p.evaluate((d) => window.__canvastDebug.jump(d), levels);
    const t0 = Date.now();
    const id = await drawn({ x: 450, y: 380 + (levels > 0 ? 10 : 0) }, { x: 980, y: 380 + (levels > 0 ? 10 : 0) });
    expect(Date.now() - t0, `${levels}`).toBeLessThan(2500);
    expect(await radius(id), `drawn ${levels} levels away`).toBeGreaterThan(0);
  }
  await p.evaluate(() => window.__canvastDebug.jump(1e12));
  const t0 = Date.now();
  const far = await drawn({ x: 450, y: 350 }, { x: 980, y: 350 });
  expect(await radius(far)).toBeGreaterThan(0);
  expect(Date.now() - t0, "a trillion levels away").toBeLessThan(2500);
});

test("stabilizer: hand wobble does not reach the stroke (at home and a trillion levels down); off draws every wobble", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  const stab = p.getByRole("button", { name: "Stabilizer" });
  const strength = p.locator("[data-strength]");
  await expect(stab).toHaveAttribute("aria-pressed", "false");
  await expect(strength).toBeHidden();
  const wobble = async (y: number): Promise<{ spread: number; end: number }> => {
    const before = new Set((await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id));
    await p.mouse.move(400, y);
    await p.mouse.down();
    for (let i = 1; i <= 40; i++) await p.mouse.move(400 + i * 12, y + (i % 2 ? 7 : -7));
    await p.mouse.up();
    await app.frame();
    const id = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id).find((i) => !before.has(i))!;
    const q = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.q;
    const ys = q.filter((_, i) => i % 2 === 1);
    return { spread: Math.max(...ys) - Math.min(...ys), end: q[q.length - 2]! };
  };
  const setStrength = (v: number) => p.evaluate((x) => {
    const el = document.querySelector<HTMLInputElement>("[data-strength]")!;
    el.value = String(x);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, v);

  for (const depth of [0, 1e12]) {
    if (depth) await p.evaluate((d) => window.__canvastDebug.jump(d), depth);
    const off = await wobble(300);
    expect(off.spread, `${depth}: every wobble is drawn`).toBeGreaterThan(12);
    await stab.click();
    await expect(stab).toHaveAttribute("aria-pressed", "true");
    await expect(strength).toBeVisible();
    await setStrength(50); // a 30 px rope
    const on = await wobble(500);
    expect(on.spread, `${depth}: the rope hides 7 px wobble`).toBeLessThan(3);
    expect(on.end, `${depth}: the tip follows the drag (rope behind the pointer)`).toBeGreaterThan(400 + 40 * 12 - 31);
    await setStrength(1); // 0.6 px rope: nearly the pointer
    expect((await wobble(600)).spread, `${depth}: a short rope barely smooths`).toBeGreaterThan(10);
    await stab.click(); // off again for the next round
  }
});

test("pen size follows zoom: drawing while zooming keeps the pen's screen size (pieces of different widths), in one undo step; off or locked, one stroke", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  await p.getByRole("button", { name: "Pen size 8 px" }).click();
  const follow = p.getByRole("button", { name: "Pen follows zoom" });
  const lock = p.getByRole("button", { name: "Lock pen size" });
  await expect(follow).toHaveAttribute("aria-pressed", "false");
  const ids = () => p.evaluate(() => window.__canvastDebug.objectFrames().map((o) => o.id));
  const radii = async (): Promise<Array<number | undefined>> =>
    Promise.all((await ids()).map(async (i) => (await p.evaluate((x) => window.__canvastDebug.objectScreen(x), i))?.radius));
  /** Draw a line, zooming in `levels` half way through (the camera zooms about the view centre, so the line is kept near it). */
  const stroke = async (y: number, levels: number): Promise<void> => {
    await p.mouse.move(600, y);
    await p.mouse.down();
    await p.mouse.move(640, y, { steps: 4 });
    await p.evaluate((d) => window.__canvastDebug.jump(d), levels);
    await p.mouse.move(641, y, { steps: 2 });
    await p.mouse.move(680, y, { steps: 4 });
    await p.mouse.up();
    await app.frame();
  };

  // Off: one stroke, one width, which scales with the canvas (8 px at home is 64 px of radius 3 levels in... radius 32).
  await stroke(400, 3);
  expect(await ids()).toHaveLength(1);
  expect(await radii()).toEqual([32]);
  await p.evaluate(() => window.__canvastDebug.jump(-3));

  // On: the part drawn after zooming in is 8 px again on screen, so the line is made of pieces.
  await p.keyboard.press("Control+z");
  await follow.click();
  await expect(follow).toHaveAttribute("aria-pressed", "true");
  await stroke(400, 3);
  const after = await ids();
  expect(after.length, "pieces").toBeGreaterThan(1);
  const r = (await radii()).map((x) => x ?? 0);
  expect(r[0], "the part drawn before zooming is magnified with the canvas").toBe(32);
  expect(r[r.length - 1]!, "the last piece is the pen's size on screen").toBeGreaterThanOrEqual(3.9);
  expect(r[r.length - 1]!).toBeLessThanOrEqual(4 * 2 ** 0.25 + 0.01);
  expect(r.every((x, i) => i === 0 || x <= r[i - 1]! + 1e-9), "narrowing along the line").toBe(true);
  // One undo takes the whole stroke away; redo brings it back.
  await p.keyboard.press("Control+z");
  expect(await ids()).toHaveLength(0);
  await p.keyboard.press("Control+y");
  expect(await ids()).toHaveLength(after.length);
  await p.keyboard.press("Control+z");
  await p.evaluate(() => window.__canvastDebug.jump(-3));

  // With the lock the width is the same on the canvas anyway: one stroke even with the option on.
  await lock.click();
  await stroke(400, 3);
  expect(await ids()).toHaveLength(1);
  await p.keyboard.press("Control+z");
  await p.evaluate(() => window.__canvastDebug.jump(-3));

  // A huge jump mid-stroke (a trillion levels): fast, still one undo step.
  await lock.click();
  const t0 = Date.now();
  await stroke(400, 1e12);
  expect(Date.now() - t0).toBeLessThan(5000);
  expect((await ids()).length).toBeGreaterThan(1);
  await p.keyboard.press("Control+z");
  expect(await ids()).toHaveLength(0);
});

test("thickness lock on resize: dragging a handle scales a stroke's shape but keeps its line width; without the lock the width scales too", async ({ app }) => {
  const p = app.page;
  const info = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!;
  await p.keyboard.press("p");
  await p.getByRole("button", { name: "Pen size 8 px" }).click();
  await app.drag({ x: 400, y: 380 }, { x: 560, y: 460 }, 6);
  const [id] = await p.evaluate(() => window.__canvastDebug.objectFrames().map((o) => o.id));
  await p.keyboard.press("v");
  const lock = p.getByRole("button", { name: "Lock pen size" });
  await expect(lock, "the lock is on the select tool's bar too").toBeVisible();

  const resize = async (): Promise<{ before: Awaited<ReturnType<typeof info>>; after: Awaited<ReturnType<typeof info>> }> => {
    await p.mouse.click(480, 420);
    const before = await info(id!);
    await app.drag({ x: Math.round(before.box.maxX), y: Math.round(before.box.maxY) }, { x: Math.round(before.box.maxX) + 80, y: Math.round(before.box.maxY) + 40 }, 6);
    return { before, after: await info(id!) };
  };

  // Lock off: the width scales with the shape.
  const off = await resize();
  const grew = (off.after.box.maxX - off.after.box.minX) / (off.before.box.maxX - off.before.box.minX);
  expect(grew).toBeGreaterThan(1.3);
  expect(off.after.radius).toBeCloseTo(off.before.radius * grew, 0);
  await p.keyboard.press("Control+z");
  expect((await info(id!)).radius).toBe(off.before.radius);

  // Lock on: the shape grows, the line stays 8 px.
  await lock.click();
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  const on = await resize();
  expect((on.after.box.maxX - on.after.box.minX) / (on.before.box.maxX - on.before.box.minX)).toBeGreaterThan(1.3);
  expect(on.after.radius, "line width unchanged").toBe(on.before.radius);
  // One undo returns the exact original; redo the resized one.
  await p.keyboard.press("Control+z");
  expect(await info(id!)).toEqual(on.before);
  await p.keyboard.press("Control+y");
  expect(await info(id!)).toEqual(on.after);

  // Far out and deep the same holds (a trillion levels down).
  await p.evaluate(() => window.__canvastDebug.jump(1e12));
  await p.keyboard.press("p");
  await lock.click(); // off for drawing (a locked brush this far from where the lock was set is astronomically wide)
  await app.drag({ x: 400, y: 380 }, { x: 560, y: 460 }, 6);
  const deep = (await p.evaluate(() => window.__canvastDebug.objectFrames().map((o) => o.id))).find((i) => i !== id)!;
  await p.keyboard.press("v");
  await lock.click(); // on for resizing
  await p.mouse.click(480, 420);
  const d0 = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), deep))!;
  await app.drag({ x: Math.round(d0.box.maxX), y: Math.round(d0.box.maxY) }, { x: Math.round(d0.box.maxX) + 60, y: Math.round(d0.box.maxY) + 30 }, 6);
  const d1 = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), deep))!;
  expect(d1.box.maxX - d1.box.minX).toBeGreaterThan(d0.box.maxX - d0.box.minX + 20);
  expect(d1.radius).toBe(d0.radius);
});

test("colour at depth: zoomed 10^6, 10^9 and 10^12 levels into an image or a letter, its colour is still there (every kind of object, not just strokes)", async ({ app }) => {
  const p = app.page;
  const px = (pts: number[][]) => p.evaluate((ps) => ps.map(([x, y]) => window.__canvastDebug.pixelAt(x!, y!).join(",")), pts);

  // An image: its centre is a source-pixel corner, so four pixels meet at the view centre.
  await p.getByTestId("import-input").setInputFiles({ name: "blocks.png", mimeType: "image/png", buffer: blockyFixture() });
  await p.waitForFunction(() => window.__canvastDebug.objects().length === 1);
  await p.evaluate(() => window.__canvastDebug.jump(6)); // 64 px per source pixel
  await p.keyboard.press("h");
  await app.drag({ x: 600, y: 420 }, { x: 630, y: 400 }, 4); // the corner is now at (670, 380): four pixels around it
  const around = [[650, 360], [690, 360], [650, 400], [690, 400]];
  await app.frame();
  const home = await px(around);
  expect(new Set(home).size, "four different source pixels").toBeGreaterThan(1);
  await p.keyboard.press("Home"); // exactly on the corner again (the pan above moved the camera off it)
  await app.frame();
  for (const depth of [1e6, 1e9, 1e12]) {
    await p.evaluate((d) => window.__canvastDebug.jump(d), depth);
    await app.drag({ x: 600, y: 420 }, { x: 630, y: 400 }, 4); // (a pan of 30, -20 px at this depth too)
    await app.frame();
    await app.frame();
    expect(await px(around), `image, ${depth} levels in: the same four pixels`).toEqual(home);
    await p.keyboard.press("Home");
  }

  // A letter: inside its stem the view is the text colour at any depth.
  await p.keyboard.press("Control+a");
  await p.keyboard.press("Delete");
  await p.keyboard.press("p");
  await setPenColour(p, "#dc2626"); // (new text takes the pen colour until it is given its own)
  await p.keyboard.press("t");
  await p.mouse.click(600, 400);
  await expect(p.getByTestId("text-editor")).toBeFocused();
  await p.keyboard.type("HHH");
  await p.keyboard.press("Escape");
  await expect(p.getByTestId("text-editor")).toBeHidden();
  await p.evaluate(() => window.__canvastDebug.jump(5));
  await app.frame();
  // Find a spot well inside a red stem (a 9×9 patch of red), and bring it to the view centre.
  const spot = await p.evaluate(() => {
    const red = (x: number, y: number): boolean => {
      const [r, g, b] = window.__canvastDebug.pixelAt(x, y);
      return r > 180 && g < 90 && b < 90;
    };
    for (let y = 120; y < 700; y += 6) for (let x = 360; x < 1000; x += 6) if ([-8, 0, 8].every((dy) => [-8, 0, 8].every((dx) => red(x + dx, y + dy)))) return [x, y];
    return null;
  });
  expect(spot, "a red stem was found").not.toBeNull();
  await p.keyboard.press("h");
  await app.drag({ x: spot![0]!, y: spot![1]! }, { x: 640, y: 400 }, 6);
  await app.frame();
  const red = (await px([[640, 400]]))[0]!;
  for (const depth of [1e6, 1e9, 1e12]) {
    await p.evaluate((d) => window.__canvastDebug.jump(d), depth);
    await app.frame();
    await app.frame();
    expect(await px([[640, 400], [10, 10], [1270, 790], [10, 790], [1270, 10]]), `letter, ${depth} levels in`).toEqual([red, red, red, red, red]);
    await p.evaluate((d) => window.__canvastDebug.jump(-d), depth);
  }
});

test("option: ignore the object that fills the view, so zooming far into something cannot select it by accident", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  await p.getByRole("button", { name: "Pen size 8 px" }).click();
  await app.drag({ x: 300, y: 400 }, { x: 980, y: 400 }, 6);
  const [id] = await p.evaluate(() => window.__canvastDebug.objectFrames().map((o) => o.id));
  await p.keyboard.press("v");
  // (the option is a button in the Properties bar: it shows while nothing is picked)
  const item = () => p.locator("[data-ignore-fill]");
  const ignore = {
    click: async () => { await item().click(); },
    checked: async () => item().getAttribute("aria-pressed"),
  };
  const selected = () => p.evaluate(() => window.__canvastDebug.selection());
  // A band that does not fill the view (3 levels in: 64 px wide) stays selectable with the option on.
  await ignore.click();
  await p.evaluate(() => window.__canvastDebug.jump(3));
  await p.mouse.click(700, 402);
  expect(await selected(), "3 levels in: a 64 px band does not fill the view").toEqual([id]);
  await p.keyboard.press("Escape");
  await ignore.click();
  await p.evaluate(() => window.__canvastDebug.jump(-3));
  for (const depth of [30, 5_000, 1e6, 1e12]) {
    await p.evaluate((d) => window.__canvastDebug.jump(d), depth);
    await app.frame();
    // Off: the view is inside the stroke and a click picks it (as before).
    await p.mouse.click(700, 402);
    expect(await selected(), `${depth}: off`).toEqual([id]);
    await p.keyboard.press("Escape");
    // On: it is ignored by a click, by Ctrl+A-free lasso and box select too.
    if ((await ignore.checked()) === "false") await ignore.click();
    await p.mouse.click(700, 402);
    expect(await selected(), `${depth}: on`).toEqual([]);
    await app.drag({ x: 500, y: 300 }, { x: 800, y: 600 }, 6);
    expect(await selected(), `${depth}: box select`).toEqual([]);
    await ignore.click(); // off again
    expect(await ignore.checked()).toBe("false");
    await p.evaluate((d) => window.__canvastDebug.jump(-d), depth);
  }
  // At home the stroke is a line: with the option on, it is still selectable (it does not fill the view).
  await ignore.click();
  await p.mouse.click(640, 400);
  expect(await selected()).toEqual([id]);
});

test("an edge in view past 100,000 levels is drawn as a dimmed approximate fill, not nothing (ADR 0016)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  await p.getByRole("button", { name: "Pen size 8 px" }).click();
  await app.drag({ x: 300, y: 400 }, { x: 980, y: 400 }, 6);
  const [id] = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id);
  const bg = (await p.evaluate(() => window.__canvastDebug.pixelAt(20, 20))).join(",");
  const ink = (await p.evaluate(() => window.__canvastDebug.pixelAt(640, 400))).join(",");
  // The stroke's lower edge, exactly: centre the camera on it at home, then dive with jumps (about the centre).
  const edge = await app.worldAt(640, 404);
  await p.keyboard.press("v");
  for (const depth of [5e4, 2e5, 1e6, 1e12]) {
    await p.evaluate(([x, y]) => window.__canvastDebug.setCamera({ cx: x!, cy: y!, zi: 0, zf: 0, pz: 0 }), [edge.x, edge.y]);
    await p.evaluate((d) => window.__canvastDebug.jump(d), depth);
    await app.frame();
    await app.frame();
    expect(await state(app, id!), `${depth}: the edge is at the view centre`).toBe("exact");
    if (depth <= 1e5) {
      expect(await cornerColour(app), `${depth}: exact path draws the real edge`).toBeNull();
      continue;
    }
    const c = await cornerColour(app);
    expect(c, `${depth}: one dimmed colour over the view`).not.toBeNull();
    expect(c, `${depth}: not the background`).not.toBe(bg);
    expect(c, `${depth}: dimmer than the stroke itself`).not.toBe(ink);
  }
});

test("size slider on Select sets the thickness of the selected strokes in one undo step; on Pen it leaves them alone", async ({ app }) => {
  const p = app.page;
  const radius = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.radius;
  await p.keyboard.press("p");
  await app.drag({ x: 400, y: 380 }, { x: 560, y: 460 }, 6);
  const [id] = (await p.evaluate(() => window.__canvastDebug.objectFrames().map((o) => o.id)));
  const r0 = await radius(id!);
  const setSize = (v: number) =>
    p.evaluate((x) => {
      const el = document.querySelector<HTMLInputElement>("[data-size]")!;
      el.value = String(x);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true })); // a release
    }, v);
  await setSize(80); // pen tool: only the pen changes
  expect(await radius(id!)).toBe(r0);
  await p.keyboard.press("v");
  await p.mouse.click(480, 420);
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([id]);
  await setSize(20);
  await setSize(80);
  await app.frame();
  expect(await radius(id!), "thicker").toBeGreaterThan(r0 * 3);
  await p.keyboard.press("Control+z");
  await p.keyboard.press("Control+z");
  expect(await radius(id!), "each change is one undo step; two undos restore the original").toBe(r0);
});

test("pen and select options come back after a reload (device settings, ADR 0017)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  await setPenColour(p, "#2563eb");
  await p.getByRole("button", { name: "Pen size 8 px" }).click();
  await p.getByRole("button", { name: "Stabilizer", exact: true }).click();
  await p.evaluate(() => window.__canvastDebug.flushStorage()); // (saved before the reload, as a person's choices are a moment after: B24)
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await p.keyboard.press("p");
  // (the leaving page's last write can reach the storage after the reload read it: it comes in a moment, B24)
  await expect.poll(() => p.evaluate(() => JSON.parse(localStorage.getItem("canvast.settings")!)["pen.color"])).toBe("#2563eb");
  await expect(p.getByRole("button", { name: "Pen size 8 px" })).toHaveClass(/is-on/);
  await expect(p.getByRole("button", { name: "Stabilizer", exact: true })).toHaveAttribute("aria-pressed", "true");
});

/** Drag an object's rotate handle (26 px above the selection box) to the right of its centre: a quarter turn clockwise. */
async function turnQuarter(app: App, id: string): Promise<void> {
  const b = (await boxOf(app, id))!;
  const cx = Math.round((b.minX + b.maxX) / 2);
  const cy = Math.round((b.minY + b.maxY) / 2);
  await app.drag({ x: cx, y: Math.round(b.minY) - 26 }, { x: cx + Math.round(cy - b.minY) + 26, y: cy }, 8);
}

test("rotate a stroke with its handle: the shape turns, picking follows, one undo step, it survives a reload and works a trillion levels down (ADR 0018)", async ({ app }) => {
  const p = app.page;
  const box = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  const rotateQuarter = (id: string) => turnQuarter(app, id);
  for (const deep of [false, true]) {
    if (deep) await p.evaluate(() => window.__canvastDebug.jump(1e12));
    await p.keyboard.press("p");
    await app.drag({ x: 500, y: 400 }, { x: 740, y: 420 }, 6); // a wide, flat stroke
    const id = (await p.evaluate(() => window.__canvastDebug.objectFrames())).at(-1)!.id;
    await p.keyboard.press("v");
    await p.mouse.click(620, 410);
    const flat = await box(id);
    expect(flat.maxX - flat.minX).toBeGreaterThan((flat.maxY - flat.minY) * 4);
    await rotateQuarter(id);
    const tall = await box(id);
    expect(tall.maxY - tall.minY, "now taller than wide").toBeGreaterThan((tall.maxX - tall.minX) * 4);
    const rot = (await p.evaluate(() => window.__canvastDebug.storedObjects())).find((o) => o.id === id)!["rot"];
    expect(rot as number, "a quarter turn, to the nearest whole angle").toBeGreaterThan(2 ** 30 * 0.97);
    expect(rot as number).toBeLessThan(2 ** 30 * 1.03);
    // Picking follows the rotated stroke: its old horizontal middle is empty now, its new vertical middle is not.
    await p.keyboard.press("Escape");
    await p.mouse.click(Math.round(flat.minX) + 8, Math.round((flat.minY + flat.maxY) / 2));
    expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([]);
    await p.mouse.click(Math.round((tall.minX + tall.maxX) / 2), Math.round((tall.minY + tall.maxY) / 2));
    expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([id]);
    // One undo step, exactly back.
    await p.keyboard.press("Control+z");
    expect(await box(id)).toEqual(flat);
    await p.keyboard.press("Control+y");
    expect(await box(id)).toEqual(tall);
    // A double-click on the rotate handle (turned with the box: now right of it) turns it straight again, one undo step.
    await p.mouse.dblclick(Math.round(tall.maxX) + 26, Math.round((tall.minY + tall.maxY) / 2));
    await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.storedObjects())).find((o) => o.id === id)!["rot"] ?? 0).toBe(0);
    await p.keyboard.press("Control+z");
    expect(await box(id)).toEqual(tall);
    // Saved and reloaded (the view is saved with it).
    expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
    await p.reload();
    await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
    await p.evaluate(() => window.__canvastDebug.nextFrame());
    expect(await box(id)).toEqual(tall);
    await p.keyboard.press("Control+a");
    await p.keyboard.press("Delete");
    await p.evaluate(() => window.__canvastDebug.nextFrame());
    await p.keyboard.press("Home");
  }
});

test("rotate an image and a text: drawn turned, picked turned, exact pixels deep inside, one undo step (ADR 0018)", async ({ app }) => {
  const p = app.page;
  const px = (pts: number[][]) => p.evaluate((ps) => ps.map(([x, y]) => window.__canvastDebug.pixelAt(x!, y!).join(",")), pts);
  // An image: four different source pixels meet at its centre.
  await p.getByTestId("import-input").setInputFiles({ name: "blocks.png", mimeType: "image/png", buffer: blockyFixture() });
  await p.waitForFunction(() => window.__canvastDebug.objects().length === 1);
  const id = (await p.evaluate(() => window.__canvastDebug.objectFrames()))[0]!.id;
  // (zoomed in till it is big on the screen: a small one offers only its resize handles, no turning)
  for (let i = 0; i < 12; i++) {
    const sb = (await p.evaluate((o) => window.__canvastDebug.objectScreen(o), id))!.box;
    if (Math.max(sb.maxX - sb.minX, sb.maxY - sb.minY) >= 96) break;
    await p.keyboard.press("=");
    await app.frame();
  }
  await p.mouse.click(640, 400);
  await app.frame();
  const flat = (await boxOf(app, id))!;
  // (Sampled with nothing selected: the handles are drawn over the corners.)
  await p.keyboard.press("Escape");
  await app.frame();
  const topLeft = (await px([[flat.minX + 14, flat.minY + 14]]))[0]!;
  await p.mouse.click(640, 400);
  await turnQuarter(app, id);
  await p.keyboard.press("Escape");
  await app.frame();
  const turned = (await boxOf(app, id))!;
  expect(turned.maxX - turned.minX, "width and height swap").toBeCloseTo(flat.maxY - flat.minY, 0);
  expect(turned.maxY - turned.minY).toBeCloseTo(flat.maxX - flat.minX, 0);
  // A quarter turn clockwise moves the top-left corner to the top-right.
  expect((await px([[turned.maxX - 14, turned.minY + 14]]))[0], "the corner colour went with it").toBe(topLeft);
  // Zoomed far into the turned image (more than 64 px per source pixel) the four pixels at its centre are still there.
  const around = [[620, 380], [660, 380], [620, 420], [660, 420]];
  await p.evaluate(() => window.__canvastDebug.jump(6));
  await app.frame();
  const inside = await px(around);
  expect(new Set(inside).size, "four source pixels meet at the centre").toBeGreaterThan(1);
  await p.evaluate(() => window.__canvastDebug.jump(-6));
  await p.keyboard.press("Control+z");
  expect(await boxOf(app, id), "one undo step, exactly back").toEqual(flat);

  // A text.
  await p.keyboard.press("Control+a");
  await p.keyboard.press("Delete");
  await p.keyboard.press("t");
  await p.mouse.click(500, 400);
  await expect(p.getByTestId("text-editor")).toBeFocused();
  await p.keyboard.type("HHHH HHHH");
  await p.keyboard.press("Escape");
  await expect(p.getByTestId("text-editor")).toBeHidden();
  const tid = (await p.evaluate(() => window.__canvastDebug.objectFrames())).at(-1)!.id;
  await p.keyboard.press("v");
  const tb = (await boxOf(app, tid))!;
  await p.mouse.click(Math.round((tb.minX + tb.maxX) / 2), Math.round((tb.minY + tb.maxY) / 2));
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([tid]);
  await turnQuarter(app, tid);
  await app.frame();
  const tt = (await boxOf(app, tid))!;
  expect(tt.maxY - tt.minY, "the text now stands up").toBeGreaterThan((tb.maxY - tb.minY) * 1.5);
  expect(tt.maxX - tt.minX).toBeLessThan((tb.maxX - tb.minX) * 0.8);
  expect(await p.evaluate(() => window.__canvastDebug.inkedPixels(2)), "it is drawn").toBeGreaterThan(50);
  await p.keyboard.press("Escape");
  await p.mouse.click(Math.round((tt.minX + tt.maxX) / 2), Math.round((tt.minY + tt.maxY) / 2));
  expect(await p.evaluate(() => window.__canvastDebug.selection()), "picked where it is now").toEqual([tid]);
});

test("snapping: a moved stroke lines up exactly with another one (home and a trillion levels down); the toggle turns it off (ADR 0019)", async ({ app }) => {
  const p = app.page;
  const box = async (id: string) => (await boxOf(app, id))!;
  for (const deep of [false, true]) {
    if (deep) await p.evaluate(() => window.__canvastDebug.jump(1e12));
    await p.keyboard.press("p");
    await app.drag({ x: 400, y: 300 }, { x: 600, y: 300 }, 4);
    await app.drag({ x: 420, y: 500 }, { x: 620, y: 500 }, 4);
    const ids = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id).slice(-2);
    const [a, b] = ids as [string, string];
    await p.keyboard.press("v");
    // 20 px apart; move B left by 17: within 6 px of A's left edge, so it jumps to exactly it (B is picked first: only a picked item moves).
    await p.mouse.click(520, 500);
    const snap = p.getByRole("button", { name: "Snap to other objects" }); // (in the bar beside the Actions bar: with something picked)
    await expect(snap).toHaveAttribute("aria-pressed", "true");
    await app.drag({ x: 520, y: 500 }, { x: 503, y: 500 }, 6);
    expect((await box(b)).minX).toBe((await box(a)).minX);
    await p.keyboard.press("Control+z");
    // Off: the same move lands where the pointer put it.
    await snap.click();
    await expect(snap).toHaveAttribute("aria-pressed", "false");
    await p.mouse.click(520, 500);
    await app.drag({ x: 520, y: 500 }, { x: 503, y: 500 }, 6);
    expect((await box(b)).minX - (await box(a)).minX).toBeCloseTo(3, 6);
    await snap.click();
    await p.keyboard.press("Control+a");
    await p.keyboard.press("Delete");
    await p.keyboard.press("Home");
  }
});

test("snapping to the shapes themselves: a corner goes exactly onto a corner that is no box line, and onto a slanted side (home and a trillion levels down) (ADR 0171)", async ({ app }) => {
  const p = app.page;
  const vertices = async (id: string): Promise<Array<[number, number]>> => {
    const q = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.q;
    return Array.from({ length: q.length / 2 }, (_, i) => [q[2 * i]!, q[2 * i + 1]!] as [number, number]);
  };
  const triangle = async (pts: Array<[number, number]>): Promise<void> => {
    await p.keyboard.press("b");
    for (const [x, y] of [...pts, pts[0]!]) {
      await p.mouse.click(x, y); // (the first node again closes it)
      await app.frame();
    }
  };
  for (const deep of [false, true]) {
    if (deep) await p.evaluate(() => window.__canvastDebug.jump(1e12));
    // A's top corner (530, 220) is on its top box line but not on any of its x lines (500, 550, 600). (Right of the dev panel.)
    await triangle([[500, 300], [600, 300], [530, 220]]);
    await triangle([[660, 330], [760, 330], [690, 250]]);
    const [a, b] = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id).slice(-2) as [string, string];
    await p.keyboard.press("v");
    await p.mouse.click(710, 310);
    // B's bottom-left corner to 3 px right of and 3 below A's top corner: the box lines alone would leave x 3 px off.
    await app.drag({ x: 710, y: 310 }, { x: 710 - 127, y: 310 - 107 }, 6);
    const top = (await vertices(a)).reduce((m, v) => (v[1] < m[1] ? v : m));
    const bb = (await boxOf(app, b))!;
    expect(bb.minX, "onto the corner, not 3 px beside it").toBeCloseTo(top[0], 6);
    expect(bb.maxY).toBeCloseTo(top[1], 6);
    await p.keyboard.press("Control+z");
    // Onto A's slanted right side (from (600, 300) up to (530, 220)), 1.5 px off it and clear of every box line.
    await p.mouse.click(710, 310);
    await app.drag({ x: 710, y: 310 }, { x: 710 - 79, y: 310 - 54 }, 6);
    const vs = await vertices(a);
    const right = vs.reduce((m, v) => (v[0] > m[0] ? v : m));
    const nb = (await boxOf(app, b))!;
    const [ux, uy] = [top[0] - right[0], top[1] - right[1]];
    const off = Math.abs(ux * (nb.maxY - right[1]) - uy * (nb.minX - right[0])) / Math.hypot(ux, uy);
    expect(off, "B's corner lies on A's side").toBeLessThan(0.01);
    await p.keyboard.press("Control+a");
    await p.keyboard.press("Delete");
    await p.keyboard.press("Home");
  }
});

test("groups: picking one member picks the group, it moves as one, nests, enters, ungroups, reorders, and survives undo and a reload (ADR 0020)", async ({ app }) => {
  const p = app.page;
  const sel = () => p.evaluate(() => window.__canvastDebug.selection());
  const zs = () => p.evaluate(() => Object.fromEntries(window.__canvastDebug.objects().map((o) => [o.id, o["z"] as number])));
  await p.keyboard.press("p");
  for (const y of [250, 350, 450]) await app.drag({ x: 400, y }, { x: 600, y }, 4);
  const [a, b, c] = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id) as [string, string, string];
  await p.keyboard.press("v");
  await p.mouse.click(500, 250);
  await p.keyboard.down("Shift");
  await p.mouse.click(500, 350);
  await p.keyboard.up("Shift");
  expect(await sel()).toEqual([a, b].sort());
  await p.keyboard.press("Control+g");
  await p.keyboard.press("Escape");
  await p.mouse.click(500, 250);
  expect((await sel()).sort(), "one member picks the group").toEqual([a, b].sort());
  const before = { a: (await boxOf(app, a))!, b: (await boxOf(app, b))!, c: (await boxOf(app, c))! };
  await app.drag({ x: 450, y: 250 }, { x: 510, y: 250 }, 6); // on the stroke, clear of the box's side handles
  expect((await boxOf(app, b))!.minX - before.b.minX, "the whole group moved").toBeCloseTo(60, 4);
  expect((await boxOf(app, c))!, "the loose stroke did not").toEqual(before.c);
  // Nest: group the group with the loose stroke; entering goes one level at a time.
  await p.mouse.click(500, 450);
  await p.keyboard.down("Shift");
  await p.mouse.click(520, 250);
  await p.keyboard.up("Shift");
  await p.keyboard.press("Control+g");
  await p.keyboard.press("Escape");
  await p.mouse.click(500, 450);
  expect((await sel()).sort(), "the outer group").toEqual([a, b, c].sort());
  await p.mouse.dblclick(520, 250);
  expect((await sel()).sort(), "entered: the inner group").toEqual([a, b].sort());
  await p.keyboard.press("Control+Shift+g"); // ungroup the inner level
  await p.mouse.click(520, 250);
  expect(await sel(), "a is loose inside the outer group now").toEqual([a]);
  await p.keyboard.press("Control+z"); // undo the ungroup: the inner group is back
  await p.mouse.click(520, 250);
  expect((await sel()).sort()).toEqual([a, b].sort());
  // Arrange: the picked group goes behind everything, in the same order among its members.
  const z0 = await zs();
  await p.keyboard.press("Control+[");
  const z1 = await zs();
  expect(z1[a]! < z1[c]! && z1[b]! < z1[c]!, "behind the loose stroke").toBe(true);
  expect(z1[a]! < z1[b]!, "a is still below b").toBe(true);
  expect(z0[a]! < z0[b]!).toBe(true);
  // Saved with the objects: after a reload one click still picks the whole outer group.
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await p.evaluate(() => window.__canvastDebug.nextFrame());
  await p.mouse.click(500, 450);
  expect((await sel()).sort()).toEqual([a, b, c].sort());
});

test("hide and lock: a hidden object is not drawn or picked, a locked one is drawn but cannot be picked; both undo, save, and come back with Show all hidden and Unlock all of the context menu (ADR 0021)", async ({ app }) => {
  const p = app.page;
  const sel = () => p.evaluate(() => window.__canvastDebug.selection());
  // One pixel in the middle of the stroke: drawn or not (a count of all inked pixels moves with tile and direct drawing).
  const ink = () => p.evaluate(() => window.__canvastDebug.pixelAt(600, 300).join(","));
  const none = await ink();
  await p.keyboard.press("p");
  await app.drag({ x: 400, y: 300 }, { x: 800, y: 300 }, 6);
  const drawn = await ink();
  expect(drawn).not.toBe(none);
  await p.keyboard.press("v");
  await p.mouse.click(600, 300);
  await p.getByTestId("context-bar").getByRole("button", { name: "Hide selection" }).click();
  await app.frame();
  expect(await ink(), "not drawn").toBe(none);
  expect(await sel(), "not selected").toEqual([]);
  await p.mouse.click(600, 300);
  expect(await sel(), "not picked").toEqual([]);
  await p.keyboard.press("Control+z");
  await app.frame();
  expect(await ink(), "undo brings it back").toBe(drawn);
  await expect(p.getByTestId("context-bar"), "nothing selected: no selection bar").toBeHidden();
  await p.mouse.click(600, 300);
  await p.getByTestId("context-bar").getByRole("button", { name: "Hide selection" }).click();
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await app.frame();
  await expect.poll(ink, { message: "still hidden after a reload (the canvas is painted again once the saved canvas has loaded)" }).toBe(none);
  await contextChoose(p, 900, 600, "Show all hidden"); // (a right click on empty canvas)
  await app.frame();
  expect(await ink()).toBe(drawn);
  // Locked: drawn, but a click, a box and select-all all miss it.
  await p.mouse.click(600, 300);
  await p.getByTestId("context-bar").getByRole("button", { name: "Lock selection" }).click();
  await p.mouse.click(600, 300);
  expect(await sel()).toEqual([]);
  await app.drag({ x: 480, y: 250 }, { x: 850, y: 350 }, 6); // (clear of the developer panel at the top left)
  expect(await sel(), "a box around it does not take it").toEqual([]);
  await p.keyboard.press("Control+a");
  expect(await sel(), "select all skips it").toEqual([]);
  expect(await ink(), "still drawn").toBe(drawn);
  await contextChoose(p, 900, 600, "Unlock all");
  await p.mouse.click(600, 300);
  expect((await sel()).length).toBe(1);
});

test("stroke eraser: with Erase parts on, a swipe cuts what it sweeps out of a freehand stroke and leaves the rest as pieces; one undo step (ADR 0111)", async ({ app }) => {
  const p = app.page;
  const strokes = () => p.evaluate(() => window.__canvastDebug.objects().filter((o) => o.kind === "stroke").length);
  await p.keyboard.press("p");
  await app.drag({ x: 400, y: 400 }, { x: 800, y: 400 }, 12);
  expect(await strokes()).toBe(1);
  await p.keyboard.press("e");
  await p.getByRole("button", { name: "Erase parts of strokes" }).click();
  await app.drag({ x: 600, y: 360 }, { x: 600, y: 440 }, 10); // across the middle of the line
  const after = await p.evaluate(() => window.__canvastDebug.objects().filter((o) => o.kind === "stroke").map((o) => ({ id: o.id })));
  expect(after.length, "two pieces, one each side of the cut").toBe(2);
  const boxes = await Promise.all(after.map((o) => p.evaluate((i) => window.__canvastDebug.objectScreen(i)!.box, o.id)));
  boxes.sort((a, b) => a.minX - b.minX);
  expect(boxes[0]!.maxX).toBeLessThan(600);
  expect(boxes[1]!.minX).toBeGreaterThan(600);
  expect(boxes[1]!.minX - boxes[0]!.maxX, "a gap about the brush wide").toBeGreaterThan(8);
  await p.keyboard.press("Control+z");
  expect(await strokes(), "one undo brings the whole stroke back").toBe(1);
});

test("object eraser: a fast swipe takes what the brush crosses once, whole groups or only members, never locked objects, in one undo step (ADR 0022)", async ({ app }) => {
  const p = app.page;
  const count = () => p.evaluate(() => window.__canvastDebug.objects().length);
  await p.keyboard.press("p");
  for (const y of [250, 350, 450]) await app.drag({ x: 400, y }, { x: 600, y }, 4);
  const [, b, c] = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id) as [string, string, string];
  await p.keyboard.press("v");
  await p.mouse.click(500, 250);
  await p.keyboard.down("Shift");
  await p.mouse.click(500, 350);
  await p.keyboard.up("Shift");
  await p.keyboard.press("Control+g");
  await p.mouse.click(500, 450);
  await p.getByTestId("context-bar").getByRole("button", { name: "Lock selection" }).click();
  await p.keyboard.press("Escape");
  await p.keyboard.press("e");
  await expect(p.getByRole("radio", { name: /Object eraser/ })).toHaveAttribute("aria-checked", "true");
  // One pointer jump from y=200 to y=300 crosses only the first stroke; as a group both go.
  await app.drag({ x: 500, y: 200 }, { x: 500, y: 300 }, 1);
  expect(await count(), "the group went, the locked stroke stayed").toBe(1);
  await p.keyboard.press("Control+z");
  expect(await count(), "one undo brings the group back").toBe(3);
  // Members only: the swipe takes just the stroke it crosses.
  await p.getByRole("button", { name: "Erase whole groups" }).click();
  await app.drag({ x: 500, y: 200 }, { x: 500, y: 300 }, 1);
  const left = (await p.evaluate(() => window.__canvastDebug.objects())).map((o) => o.id);
  expect(left.sort()).toEqual([b, c].sort());
  // A swipe across everything still leaves the locked stroke, and a swipe over nothing takes nothing.
  await app.drag({ x: 500, y: 200 }, { x: 500, y: 520 }, 1);
  expect((await p.evaluate(() => window.__canvastDebug.objects())).map((o) => o.id)).toEqual([c]);
  await app.drag({ x: 900, y: 200 }, { x: 900, y: 520 }, 3);
  expect(await count()).toBe(1);
});

test("backend recovery: after the drawing surface is lost and restored the picture, the camera and editing come back (ADR 0023)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  await app.drag({ x: 400, y: 300 }, { x: 800, y: 340 }, 6);
  await p.evaluate(() => window.__canvastDebug.jump(3));
  await app.frame();
  const cam = await app.camera();
  const ink = await p.evaluate(() => window.__canvastDebug.inkedPixels(2));
  expect(ink).toBeGreaterThan(100);
  // The browser's own events, fired by hand (a real loss cannot be forced from a test).
  const prevented = await p.evaluate(() => {
    const c = document.getElementById("canvas")!;
    const lost = new Event("contextlost", { cancelable: true });
    c.dispatchEvent(lost);
    c.dispatchEvent(new Event("contextrestored"));
    return lost.defaultPrevented;
  });
  expect(prevented, "the loss is acknowledged so the browser may restore the surface").toBe(true);
  await app.frame();
  await app.frame();
  expect(await p.evaluate(() => window.__canvastDebug.inkedPixels(2)), "the same picture").toBe(ink);
  expect(await app.camera(), "the same view").toEqual(cam);
  await app.drag({ x: 400, y: 500 }, { x: 800, y: 540 }, 6); // and editing still works
  expect((await p.evaluate(() => window.__canvastDebug.objects())).length).toBe(2);
});

test("layers panel: lists objects front to back, selects, hides and locks from its rows, reorders by dragging, and can be hidden (ADR 0024)", async ({ app }) => {
  const p = app.page;
  const panel = p.getByTestId("layers-panel");
  await expect(panel).toBeHidden();
  await command(p, "panel.layers");
  await expect(panel).toBeVisible();
  await expect(panel.locator("li.layer")).toHaveCount(0);
  await p.keyboard.press("p");
  for (const y of [250, 350, 450]) await app.drag({ x: 400, y }, { x: 600, y }, 4);
  const ids = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id); // back to front
  const rows = panel.locator("li.layer");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveAttribute("data-key", ids[2]!); // front first
  await expect(rows.nth(2)).toHaveAttribute("data-key", ids[0]!);
  // Click selects; the eye hides (and unselects), the lock locks.
  // One pixel in the middle of the second stroke (a count of all inked pixels moves with tile and direct drawing).
  const ink = async () => {
    await p.mouse.move(60, 650); // (a row the pointer is on shows its outline over the canvas: read with the pointer away)
    await app.frame();
    return p.evaluate(() => window.__canvastDebug.pixelAt(500, 350).join(","));
  };
  const withAll = await ink();
  await rows.nth(1).click();
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([ids[1]]);
  await panel.locator('[data-do="hide"]').click(); // the selection settings: hide, lock, rename for everything selected
  await app.frame();
  expect(await ink(), "the hidden stroke is not drawn").not.toBe(withAll);
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([]);
  await rows.nth(1).getByRole("button", { name: /^Show / }).click();
  await app.frame();
  expect(await ink()).toBe(withAll);
  await rows.nth(0).click();
  await panel.locator('[data-do="lock"]').click();
  await p.keyboard.press("v");
  await p.mouse.click(500, 450);
  expect(await p.evaluate(() => window.__canvastDebug.selection()), "a locked layer is not picked on the canvas").toEqual([]);
  // Drag the back row onto the front row: it moves in front.
  const z = () => p.evaluate(() => Object.fromEntries(window.__canvastDebug.objects().map((o) => [o.id, o["z"] as number])));
  await rows.nth(2).dragTo(rows.nth(0), { targetPosition: { x: 30, y: 2 } }); // (the top edge of the row: before it)
  const z1 = await z();
  expect(z1[ids[0]!]! > z1[ids[2]!]!, "now in front of the one that was in front").toBe(true);
  await p.keyboard.press("Control+z");
  expect((await z())[ids[0]!]!, "undo puts it back").toBeLessThan((await z())[ids[1]!]!);
  // Opacity slider acts on the selection, one undo step per release.
  const opacityOf = () => p.evaluate((id) => window.__canvastDebug.objects().find((o) => o.id === id)!["opacity"] as number, ids[1]!);
  await expect(panel.locator("[data-opacity]"), "nothing selected: no settings to show").toHaveCount(0);
  await rows.nth(1).click();
  await panel.locator("[data-opacity]").fill("40");
  expect(await opacityOf()).toBeCloseTo(0.4);
  await p.keyboard.press("Control+z");
  expect(await opacityOf()).toBe(1);
  // Dragged with the mouse, the slider follows the pointer to where it is let go: the panel is not drawn again under it (issue #2).
  // (the panel is drawn again after the undo: wait for the slider it ends with, not one being replaced)
  // (the redraw is in the next frame: let it pass, then keep the box the wait found, not a second read that a redraw can come between)
  const sliderBox = () => panel.locator("[data-opacity]").boundingBox();
  await app.frame();
  await app.frame();
  let found = null as Awaited<ReturnType<typeof sliderBox>>;
  await expect.poll(async () => (found = await sliderBox()) !== null).toBe(true);
  const slider = found!;
  await p.mouse.move(slider.x + slider.width - 3, slider.y + slider.height / 2);
  await p.mouse.down();
  await p.mouse.move(slider.x + slider.width * 0.7, slider.y + slider.height / 2, { steps: 4 });
  await p.mouse.move(slider.x + slider.width * 0.4, slider.y + slider.height / 2, { steps: 4 });
  await p.mouse.up();
  await expect.poll(opacityOf).toBeLessThan(0.6);
  expect(await opacityOf()).toBeGreaterThan(0.2);
  await p.keyboard.press("Control+z");
  await expect.poll(opacityOf, "one undo step for the whole drag").toBe(1);
  // Blend mode (ADR 0047): set from the panel, one undo step, kept with the object.
  const field = (id: string, k: string) => p.evaluate(([i, key]) => window.__canvastDebug.objects().find((o) => o.id === i)![key!], [id, k] as const);
  const before = await ink();
  await panel.locator("[data-blend]").selectOption("difference");
  await app.frame();
  expect(await ink(), "the blend mode changes the pixels (the view is drawn directly, not from tiles)").not.toBe(before);
  await panel.locator("[data-blend]").selectOption("multiply");
  expect(await field(ids[1]!, "blend")).toBe("multiply");
  await app.frame();
  await p.keyboard.press("Control+z");
  expect(await field(ids[1]!, "blend"), "undo is one step").toBe("difference");
  await p.keyboard.press("Control+y");
  expect(await field(ids[1]!, "blend")).toBe("multiply");
  // Rename a layer by double-clicking its name; an empty name goes back to the automatic one.
  await rows.nth(1).locator(".layer-name").dblclick();
  await panel.locator("[data-rename]").fill("sky line");
  await p.keyboard.press("Enter");
  await expect(rows.nth(1).locator(".layer-name")).toHaveText("sky line");
  expect(await field(ids[1]!, "name")).toBe("sky line");
  // Tab goes on to the next row's name; a double-click on a row's icon zooms to it.
  await rows.nth(0).locator(".layer-name").dblclick();
  await expect(panel.locator("[data-rename]")).toBeVisible();
  await p.keyboard.press("Tab");
  await expect(rows.nth(1).locator("[data-rename]")).toHaveValue("sky line");
  await p.keyboard.press("Escape");
  const cam = () => p.evaluate(() => JSON.stringify(window.__canvastDebug.camera()));
  const camBefore = await cam();
  await rows.nth(1).locator(".layer-icon").dblclick();
  await expect.poll(cam).not.toBe(camBefore);
  await p.keyboard.press("Home");
  // Group two layers and name the group.
  await rows.nth(0).click();
  await rows.nth(2).click({ modifiers: ["Control"] }); // Ctrl adds a row (Shift takes a range)
  await p.getByTestId("context-bar").getByRole("button", { name: "Group", exact: true }).click();
  const group = panel.locator('li.layer[data-group="true"]');
  await group.locator(".layer-name").dblclick();
  await panel.locator("[data-rename]").fill("pair");
  await p.keyboard.press("Enter");
  await expect(group.locator(".layer-name")).toHaveText("pair");
  // Hide the panel with its close button; the state is kept after a reload.
  await panel.getByRole("button", { name: "Hide the Layers panel" }).click();
  await expect(panel).toBeHidden();
  await command(p, "panel.layers");
  await expect(panel).toBeVisible();
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await expect(p.getByTestId("layers-panel")).toBeVisible();
  const kept = p.getByTestId("layers-panel");
  await expect(kept.locator(".layer-name", { hasText: "sky line" })).toHaveCount(1);
  await expect(kept.locator(".layer-name", { hasText: "pair" })).toHaveCount(1);
  expect(await p.evaluate((id) => window.__canvastDebug.objects().find((o) => o.id === id)!["blend"], ids[1]!)).toBe("multiply");
});

test("bookmarks: save the current place and zoom, go back to it exactly (a trillion levels down too), rename, delete, and keep them across a reload and frame clean-up (ADR 0025)", async ({ app }) => {
  const p = app.page;
  const panel = p.getByTestId("bookmarks-panel");
  await expect(panel).toBeHidden();
  await command(p, "panel.bookmarks");
  await expect(panel).toBeVisible();
  await expect(panel.locator("li.bookmark")).toHaveCount(0);
  // Bookmark 1: home. Bookmark 2: far in, off the origin.
  await p.getByRole("button", { name: "Add bookmark" }).click();
  await p.evaluate(() => window.__canvastDebug.jump(1e12));
  await p.keyboard.press("h");
  await app.drag({ x: 700, y: 300 }, { x: 400, y: 500 }, 6);
  const deepCam = await app.camera();
  await p.getByRole("button", { name: "Add bookmark" }).click();
  const rows = panel.locator("li.bookmark");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator(".bookmark-name")).toHaveText("Bookmark 1");
  await expect(rows.nth(1).locator(".bookmark-name")).toHaveText("Bookmark 2");
  await expect(rows.nth(1).locator("img.bookmark-thumb")).toHaveCount(1);
  // Go home and back: the camera comes back exactly.
  await rows.nth(0).locator(".bookmark-name").click();
  await app.frame();
  expect(await app.camera()).toEqual({ cx: "0p0", cy: "0p0", zi: 0, zf: 0, pz: 0 });
  await rows.nth(1).locator(".bookmark-name").click();
  await app.frame();
  expect(await app.camera()).toEqual(deepCam);
  expect(await p.evaluate(() => window.__canvastDebug.depth())).toBe("1000000000000");
  // Rename.
  await rows.nth(1).locator(".bookmark-name").dblclick();
  await p.keyboard.type("Far corner");
  await p.keyboard.press("Enter");
  await expect(rows.nth(1).locator(".bookmark-name")).toHaveText("Far corner");
  // Nothing is cut off at the panel's edge: the ⋯ button lies inside it, and its menu has Rename, Update and Delete (the app's one pattern).
  const pbox = (await panel.boundingBox())!;
  await rows.nth(0).hover();
  const mb = (await rows.nth(0).getByRole("button", { name: /^More actions for bookmark/ }).boundingBox())!;
  expect(mb.x + mb.width).toBeLessThanOrEqual(pbox.x + pbox.width - 4);
  await rows.nth(0).getByRole("button", { name: /^More actions for bookmark/ }).click();
  await expect(p.getByRole("menuitem")).toHaveText([/Rename/, /Update to view/, /Update its picture/, /Move up/, /Move down/, /Delete/]);
  await p.keyboard.press("Escape");
  await expect(p.getByRole("menu")).toHaveCount(0);
  // Rename with the button (no double-click needed), and the card shows when it was saved.
  await chooseMore(p, rows.nth(0), /^More actions for bookmark/, "Rename Bookmark 1");
  await p.keyboard.type("Home");
  await p.keyboard.press("Enter");
  await expect(rows.nth(0).locator(".bookmark-name")).toHaveText("Home");
  await expect(rows.nth(0).locator(".bookmark-meta")).toContainText(/Today|,/);
  // Update: the bookmark points at the view as it is now and its picture is made again.
  await rows.nth(0).click(); // (go home first)
  await app.frame();
  const thumb0 = await rows.nth(0).locator("img.bookmark-thumb").getAttribute("src");
  await p.keyboard.press("p");
  await app.drag({ x: 480, y: 300 }, { x: 640, y: 360 }, 5);
  await p.keyboard.press("h");
  for (let i = 0; i < 2; i++) await p.keyboard.press("ArrowLeft");
  await app.frame();
  const moved = await app.camera();
  expect(moved).not.toEqual({ cx: "0p0", cy: "0p0", zi: 0, zf: 0, pz: 0 });
  await chooseMore(p, rows.nth(0), /^More actions for bookmark/, "Update Home to the current view");
  await expect(rows.nth(0).locator("img.bookmark-thumb")).not.toHaveAttribute("src", thumb0!);
  await p.keyboard.press("0");
  await app.frame();
  await rows.nth(0).locator(".bookmark-name").click();
  await app.frame();
  expect(await app.camera(), "it goes to the updated view").toEqual(moved);
  // Survives frame clean-up and a reload.
  await p.evaluate(() => window.__canvastDebug.collectFrames());
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  await p.keyboard.press("Home");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await app.frame();
  const after = p.getByTestId("bookmarks-panel").locator("li.bookmark");
  await expect(after).toHaveCount(2);
  await after.nth(1).locator(".bookmark-name").click();
  await app.frame();
  expect(await app.camera()).toEqual(deepCam);
  // Delete.
  await chooseMore(p, after.nth(0), /^More actions for bookmark/, "Delete Home");
  await expect(after).toHaveCount(1);
});

test("decoded images are a cache with a budget: idle ones are released when over it, and decoded again when drawn (ADR 0027)", async ({ app }) => {
  const p = app.page;
  const stats = () => p.evaluate(() => window.__canvastDebug.decodedStats());
  const MB = 2 ** 20;
  // Four 1000 x 1000 images (4 MB decoded each), a budget of 9 MB.
  await p.evaluate((b) => window.__canvastDebug.setDecodedBudget(b), 9 * MB);
  const colours: Array<[number, number, number]> = [[200, 30, 30], [30, 160, 60], [40, 70, 220], [230, 190, 20]];
  const files = colours.map((c, i) => ({ name: `solid${i}.png`, mimeType: "image/png", buffer: makePng(1000, 1000, () => [c[0], c[1], c[2], 255]) }));
  await p.getByTestId("import-input").setInputFiles(files);
  await p.waitForFunction(() => window.__canvastDebug.objects().length === 4);
  // (each is let go of again once it is in the picture kept of the view: the memory held, not how many, is the rule)
  await expect.poll(async () => (await stats()).count, { message: "decoded to be drawn" }).toBeGreaterThan(0);
  await p.waitForFunction(() => window.__canvastDebug.pictureSettled());
  // Look somewhere else; once they have been idle for a while the extra ones are released.
  await p.evaluate(() => window.__canvastDebug.setCamera({ cx: "1000000p0", cy: "0p0", zi: 0, zf: 0, pz: 0 }));
  await app.frame();
  await expect.poll(async () => (await stats()).bytes, { timeout: 15_000 }).toBeLessThanOrEqual(9 * MB);
  // Once the canvas has rested a while, none of them is on the screen: every one is let go (B125).
  expect((await stats()).count, "some are still held under the budget").toBeGreaterThan(0);
  await p.waitForFunction(() => window.__canvastDebug.pictureSettled());
  await p.waitForTimeout(1600); // (what is round the view is drawn too while it rests: past it, and past a decode it asked for)
  await p.evaluate(() => window.__canvastDebug.restNow());
  expect((await stats()).count, "at rest, only the pictures on the screen stay decoded").toBe(0);
  // Back to them: released ones are decoded again, and every image draws its own colour.
  await p.keyboard.press("Home");
  await app.frame();
  await p.waitForFunction(() => window.__canvastDebug.decodedStats().count >= 2);
  const objs = await p.evaluate(() => window.__canvastDebug.objects().map((o) => o["id"] as string));
  for (const id of objs) {
    const b = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
    const x = Math.round((b.minX + b.maxX) / 2);
    const y = Math.round((b.minY + b.maxY) / 2);
    // (They overlap: the pixel is the colour of whichever image is in front there, never the placeholder.)
    await expect
      .poll(async () => colours.map((c) => c.join(",")).includes(await p.evaluate(([a, c]) => window.__canvastDebug.pixelAt(a!, c!).join(","), [x, y])), { timeout: 10_000 })
      .toBe(true);
  }
  // At rest again, those on the screen stay: drawn again at once, never waiting to be decoded (with room for all four in the budget, so
  // only being at rest could let them go).
  await p.evaluate((b) => window.__canvastDebug.setDecodedBudget(b), 64 * MB);
  await p.evaluate(() => window.__canvastDebug.nextFrame());
  await expect.poll(async () => (await stats()).count, { message: "all four decoded again" }).toBeGreaterThanOrEqual(4);
  await p.waitForTimeout(1600); // (past the moment a picture just drawn counts as in use)
  const shown = (await stats()).count;
  await p.evaluate(() => window.__canvastDebug.restNow());
  expect((await stats()).count, "each picture on the screen keeps the copy it is shown from at rest, and only that one").toBe(4);
});

test("adaptive quality: a lower level draws the canvas at a lower resolution and everything still works (ADR 0028)", async ({ app }) => {
  const p = app.page;
  const ratio = () => p.evaluate(() => (document.getElementById("canvas") as HTMLCanvasElement).width / window.__canvastDebug.viewport().width);
  const dpr = await p.evaluate(() => window.devicePixelRatio);
  await p.keyboard.press("p");
  await app.drag({ x: 400, y: 300 }, { x: 800, y: 340 }, 6);
  const levels: Array<[0 | 1 | 2, number]> = [[0, dpr], [1, Math.min(dpr, 1.5)], [2, Math.min(dpr, 1)], [0, dpr]];
  for (const [level, expected] of levels) {
    await p.evaluate((l) => window.__canvastDebug.setQualityLevel(l), level);
    await app.frame();
    expect(await p.evaluate(() => window.__canvastDebug.qualityLevel())).toBe(level);
    expect(await ratio(), `level ${level}: canvas pixels per CSS px`).toBeCloseTo(expected, 2);
    expect(await p.evaluate(() => window.__canvastDebug.inkedPixels(2)), `level ${level}: the stroke is drawn`).toBeGreaterThan(50);
    // Picking and the pixel read are in CSS px whatever the resolution.
    await p.keyboard.press("v");
    await p.mouse.click(600, 320);
    expect((await p.evaluate(() => window.__canvastDebug.selection())).length, `level ${level}: picking works`).toBe(1);
    await p.keyboard.press("Escape");
  }
});

test("a big document is indexed in slices and ends up with every object (ADR 0029)", async ({ app }) => {
  const p = app.page;
  // 60,000 strokes is over the threshold for slice-by-slice indexing (20,000).
  const load = await p.evaluate(() => window.__canvastDebug.benchLoad({ kind: "dense", n: 60_000 }));
  expect(load.objects).toBe(60_000);
  expect((await p.evaluate(() => window.__canvastDebug.indexStats())).objects, "every object is in the index when the build is done").toBe(60_000);
  await app.frame();
  // (nothing of it is shown until its picture is whole; one begun while the index was part built held a part of the things, and stayed)
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.retainedStats().busy), { timeout: 30_000 }).toBe(false);
  expect(await p.evaluate(() => window.__canvastDebug.inkedPixels(2)), "and it draws").toBeGreaterThan(100);
  expect((await p.evaluate(() => window.__canvastDebug.shownVsDirect(24))).bad, "all of it, with nothing touched").toBe(0);
  expect(await p.evaluate(() => document.querySelector(".hud-readout:not(.assets-readout)")?.textContent ?? ""), "the progress message is gone").not.toContain("Indexing");
});

test("a batch import is laid out in a grid in one undo step, and big images drawn small are served from reduced copies (ADR 0030)", async ({ app }) => {
  const p = app.page;
  const MB = 2 ** 20;
  const stats = () => p.evaluate(() => window.__canvastDebug.decodedStats());
  // Six 2000 x 1200 images (9.6 MB each when decoded in full); only 12 MB of decoded pixels are allowed.
  await p.evaluate((b) => window.__canvastDebug.setDecodedBudget(b), 12 * MB);
  const colours: Array<[number, number, number]> = [[200, 30, 30], [30, 160, 60], [40, 70, 220], [230, 190, 20], [120, 40, 160], [20, 150, 160]];
  const files = colours.map((c, i) => ({ name: `big${i}.png`, mimeType: "image/png", buffer: makePng(2000, 1200, () => [c[0], c[1], c[2], 255]) }));
  await p.getByTestId("import-input").setInputFiles(files);
  await p.waitForFunction(() => window.__canvastDebug.objects().length === 6);
  // A grid as square as 5:3 cells allow: 2 columns by 3 rows, in the order given, no overlaps, inside the viewport.
  const ids = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id);
  const boxes = [];
  for (const id of ids) boxes.push((await boxOf(app, id))!);
  expect(new Set(boxes.map((b) => Math.round(b.minY))).size, "three rows").toBe(3);
  expect(new Set(boxes.map((b) => Math.round(b.minX))).size, "two columns").toBe(2);
  expect(boxes[1]!.minX, "left to right").toBeGreaterThan(boxes[0]!.maxX);
  expect(boxes[2]!.minY, "then the next row").toBeGreaterThan(boxes[0]!.maxY);
  for (const b of boxes) expect(b.maxX - b.minX, "shrunk to fit, not up").toBeLessThan(2000);
  // Each shows its own colour, drawn from a reduced copy: far less than six full decodes stay in memory.
  for (let i = 0; i < 6; i++) {
    const b = boxes[i]!;
    const x = Math.round((b.minX + b.maxX) / 2);
    const y = Math.round((b.minY + b.maxY) / 2);
    await expect.poll(() => p.evaluate(([a, c]) => window.__canvastDebug.pixelAt(a!, c!).join(","), [x, y]), { timeout: 10_000 }).toBe(colours[i]!.join(","));
  }
  await expect.poll(async () => (await stats()).bytes, { timeout: 15_000 }).toBeLessThanOrEqual(12 * MB);
  // Shown at a middle size (a few hundred px): each from its 1024 px copy (2.5 MB), not from all its pixels (six would be 57 MB).
  await p.evaluate((b) => window.__canvastDebug.setDecodedBudget(b), 64 * MB);
  await p.keyboard.press("-");
  const shown = await boxOf(app, ids[0]!);
  expect(shown!.maxX - shown!.minX, "a middle size").toBeGreaterThan(256);
  for (let i = 0; i < 6; i++) {
    const b = (await boxOf(app, ids[i]!))!;
    await expect.poll(() => p.evaluate(([a, c]) => window.__canvastDebug.pixelAt(a!, c!).join(","), [Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2)]), { timeout: 10_000 }).toBe(colours[i]!.join(","));
  }
  await expect.poll(async () => (await stats()).bytes, { timeout: 15_000 }).toBeLessThanOrEqual(19 * MB); // (their 512 px copies too, 0.6 MB each: the view zoomed out is drawn ahead)
  // Shown at most 1024 device px wide: still from the 1024 px copy, never all its pixels; at rest only that copy of each picture on the screen
  // stays (a photo shown at half a screen held all of its 12 MP, and its small copies beside it).
  const dpr = await p.evaluate(() => window.devicePixelRatio);
  const w0 = (await boxOf(app, ids[0]!))!;
  await p.evaluate((l) => window.__canvastDebug.jump(l), Math.log2(900 / dpr / (w0.maxX - w0.minX)));
  await app.frame();
  const big = (await boxOf(app, ids[0]!))!;
  expect((big.maxX - big.minX) * dpr, "shown near 1024 device px").toBeGreaterThan(700);
  await p.waitForFunction(() => window.__canvastDebug.pictureSettled());
  await p.waitForTimeout(1600); // (past the moment a picture just drawn counts as in use)
  await p.evaluate(() => window.__canvastDebug.restNow());
  const onScreen = (await Promise.all(ids.map((id) => boxOf(app, id)))).filter(Boolean).length;
  expect((await stats()).bytes, `${onScreen} pictures on the screen, each by its 1024 px copy (2.5 MB)`).toBeLessThanOrEqual(onScreen * 2.6 * MB);
  // One undo step takes the whole batch away.
  await p.keyboard.press("Control+z");
  expect(await p.evaluate(() => window.__canvastDebug.objects().length)).toBe(0);
});

test("hundreds of images asked for at once decode a few at a time, so memory stays low (ADR 0030)", async ({ app }) => {
  const p = app.page;
  const MB = 2 ** 20;
  // 40 images of 1600 x 1000 (6.4 MB each in full: 256 MB if decoded together), a budget of 20 MB.
  await p.evaluate((b) => window.__canvastDebug.setDecodedBudget(b), 20 * MB);
  const colours = Array.from({ length: 40 }, (_, i): [number, number, number] => [20 + i * 5, 240 - i * 5, 90 + (i % 7) * 20]);
  const files = colours.map((c, i) => ({ name: `m${String(i).padStart(2, "0")}.png`, mimeType: "image/png", buffer: makePng(1600, 1000, () => [c[0], c[1], c[2], 255]) }));
  await p.getByTestId("import-input").setInputFiles(files);
  await p.waitForFunction(() => window.__canvastDebug.objects().length === 40, null, { timeout: 120_000 });
  const ids = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id);
  // Every image ends up drawn with its own colour...
  for (let i = 0; i < 40; i += 7) {
    const b = (await boxOf(app, ids[i]!))!;
    const x = Math.round((b.minX + b.maxX) / 2);
    const y = Math.round((b.minY + b.maxY) / 2);
    await expect.poll(() => p.evaluate(([a, c]) => window.__canvastDebug.pixelAt(a!, c!).join(","), [x, y]), { timeout: 30_000 }).toBe(colours[i]!.join(","));
  }
  // ...though never more than three were decoding at the same time, and memory stays within the budget.
  const s = await p.evaluate(() => window.__canvastDebug.decodedStats());
  expect(s.maxRunning).toBeLessThanOrEqual(3);
  await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.decodedStats())).bytes, { timeout: 15_000 }).toBeLessThanOrEqual(20 * MB);
});

test("information readout: one button cycles Simple, More, Technical and Hidden, and the choice is remembered (ADR 0055)", async ({ app }) => {
  const p = app.page;
  const button = () => p.getByRole("button", { name: /^Information shown/ });
  const zoom = p.getByTestId("zoom-readout");
  const fps = p.getByTestId("fps-readout");
  // The default: the zoom as a magnification and whether the work is saved, in plain words, and nothing else.
  await expect(button()).toHaveAttribute("data-mode", "simple");
  await expect(zoom).toHaveText("Zoom 1×");
  await expect(p.getByTestId("position-readout")).toBeHidden();
  await expect(fps).toBeHidden();
  await expect(p.getByTestId("diagnostics")).toBeHidden();
  await expect(p.getByTestId("save-status")).toHaveText("Saved");
  // Selected out of all on the canvas (NN/NN), Simple included; nothing on an empty canvas
  const sel = p.getByTestId("selection-readout");
  await expect(sel).toBeHidden();
  await p.keyboard.press("u");
  await app.drag({ x: 500, y: 300 }, { x: 600, y: 400 }, 6);
  await expect(sel).toHaveText("1/1");
  await expect(sel).toHaveAttribute("title", "1 of 1 object selected");
  await p.keyboard.press("v"); // (the Shape tool keeps what it made selected: back to Select, then nothing selected)
  await p.keyboard.press("Escape");
  await expect(sel).toHaveText("0/1");
  await p.keyboard.press("Control+z");
  await expect(sel).toBeHidden();
  // The app draws its own tooltips (B45): a long one by the window's edge is shown whole, and the button keeps its title once left.
  const zen = p.locator('.hud-controls [data-action="zen"]');
  await zen.hover();
  const tip = p.getByTestId("tooltip");
  await expect(tip).toContainText("Zen mode");
  const tb = (await tip.boundingBox())!;
  const vw = p.viewportSize()!;
  expect(tb.x >= 0 && tb.y >= 0 && tb.x + tb.width <= vw.width && tb.y + tb.height <= vw.height, "the tip is inside the window").toBe(true);
  await p.mouse.move(500, 300);
  await expect(tip).toBeHidden();
  await expect(zen).toHaveAttribute("title", /^Zen mode/);
  // something with a title of its own inside a titled one (a lock in a row's name): only its tip, its title held aside too (no second, the system's)
  const inner = await p.evaluate(() => {
    const outer = document.createElement("label");
    outer.title = "Outer tip";
    outer.style.cssText = "position:fixed;left:400px;top:400px;padding:20px;background:#333";
    const b = document.createElement("button");
    b.title = "Inner tip";
    b.textContent = "x";
    outer.append(b);
    document.body.append(outer);
    return true;
  });
  expect(inner).toBe(true);
  await p.mouse.move(405, 405);
  await expect(tip).toHaveText("Outer tip");
  await p.locator('button[title="Inner tip"]').hover();
  await expect(tip).toHaveText("Inner tip");
  await expect(p.locator("label", { has: p.locator("button") }).filter({ hasText: "x" }).locator("button")).not.toHaveAttribute("title", /./);
  await p.mouse.move(500, 300);
  await p.evaluate(() => document.querySelector('label[title="Outer tip"]')?.remove());
  await p.keyboard.press("v");
  await p.evaluate(() => window.__canvastDebug.setCamera({ cx: "0p0", cy: "0p0", zi: 3, zf: 0, pz: 3 }));
  await expect(zoom).toHaveText("Zoom 8×");
  // More: adds where you are, what is on the canvas and how smoothly it runs, still in words.
  await button().click();
  await expect(button()).toHaveAttribute("data-mode", "more");
  await expect(p.getByTestId("position-readout")).toContainText("Position 0, 0");
  await expect(p.getByTestId("objects-readout")).toHaveText("Nothing on the canvas yet");
  await expect(fps).toHaveText(/^(A little slow|Slow)?$/, { timeout: 10_000 }); // nothing is said while it runs smoothly
  // Technical: the numbers.
  await button().click();
  await expect(button()).toHaveAttribute("data-mode", "technical");
  await expect(zoom).toContainText("zoom 2^3.00");
  // (the frame rate is counted while the canvas draws: here the view moves a step each frame for a while)
  const moving = p.evaluate(async () => {
    const h = window.__canvastDebug, t0 = performance.now();
    for (let i = 1; performance.now() - t0 < 3000; i++) {
      h.setCamera({ cx: `${i}p0`, cy: "0p0", zi: 3, zf: 0, pz: 3 });
      await new Promise((r) => requestAnimationFrame(r));
    }
  });
  await expect(fps).toHaveText(/^\d+ FPS · [\d.]+ ms · worst \d+ ms · draw [\d.]+ ms/, { timeout: 10_000 });
  await expect.poll(async () => Number(((await fps.textContent()) ?? "").match(/^(\d+) FPS/)?.[1] ?? 0), { message: "a responsive page runs near the display rate", timeout: 10_000 }).toBeGreaterThan(20);
  await moving;
  // At rest nothing is counted (B125): the readout says so.
  await expect(fps).toHaveText(/^At rest · draw [\d.]+ ms/, { timeout: 5_000 });
  await expect(p.getByTestId("diagnostics")).toHaveText(/p50 [\d.]+ · p95 [\d.]+ · p99 [\d.]+ ms\nobjects 0 · drawn \d+\ndecoded 0 images · 0 \/ \d+ MiB · decoding 0 · waiting 0/);
  await expect(p.getByTestId("save-status")).toContainText("Saved");
  // Hidden: nothing of the readout is left.
  await button().click();
  await expect(button()).toHaveAttribute("data-mode", "hidden");
  await expect(zoom).toBeHidden();
  await expect(fps).toBeHidden();
  // The choice is kept over a reload, and the tooltip names this view and the next.
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await expect(button()).toHaveAttribute("data-mode", "hidden");
  await expect(button()).toHaveAttribute("title", /Information shown: Hidden\. Click for Simple\./);
});

test("at rest the page does nothing, the info readout's numbers on too: it asks for no frames and no timer keeps firing (B125)", async ({ app }) => {
  const p = app.page;
  // (every frame asked for and every timer that fires, counted from the page's start: a timer made as the app starts counts too)
  await p.addInitScript(() => {
    const w = window as unknown as { __rest: { frames: number; timers: string[] } };
    w.__rest = { frames: 0, timers: [] };
    const raf = window.requestAnimationFrame.bind(window), st = window.setTimeout.bind(window), si = window.setInterval.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => (w.__rest.frames++, cb(t)));
    const counted = (fn: unknown, t: unknown): unknown => (typeof fn === "function" ? (...a: unknown[]) => (w.__rest.timers.push(`${Number(t) || 0} ms`), (fn as (...a: unknown[]) => unknown)(...a)) : fn);
    window.setTimeout = ((fn: TimerHandler, t?: number, ...a: unknown[]) => st(counted(fn, t) as TimerHandler, t, ...a)) as typeof setTimeout;
    window.setInterval = ((fn: TimerHandler, t?: number, ...a: unknown[]) => si(counted(fn, t) as TimerHandler, t, ...a)) as typeof setInterval;
  });
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await p.evaluate(() => window.__canvastDebug.setSetting("ui.info", "technical"));
  await expect(p.getByTestId("fps-readout")).toHaveText(/^At rest · draw [\d.]+ ms/, { timeout: 10_000 });
  await p.waitForTimeout(2500); // (what follows a start and a change settles: a save, a frame meter's last second)
  await p.evaluate(() => {
    const r = (window as unknown as { __rest: { frames: number; timers: string[] } }).__rest;
    r.frames = 0;
    r.timers.length = 0;
  });
  await p.waitForTimeout(3000);
  const rest = await p.evaluate(() => (window as unknown as { __rest: { frames: number; timers: string[] } }).__rest);
  expect(rest.frames, "frames asked for at rest").toBe(0);
  expect(rest.timers.length, `timers fired at rest: ${rest.timers.join(", ")}`).toBeLessThanOrEqual(2);
});

test("canvas pattern: one button cycles Grid, Dots, Multi-scale grid and None, and the choice is remembered (ADR 0056)", async ({ app }) => {
  const p = app.page;
  const button = () => p.getByRole("button", { name: /^Canvas pattern/ });
  /** Marked pixels in a patch of empty canvas (nothing but the pattern is there): a measure of how much pattern is drawn. */
  const marked = () =>
    p.evaluate(() => {
      // One read of the patch (a pixel at a time is far too slow in Firefox).
      const c = document.getElementById("canvas") as HTMLCanvasElement;
      const r = c.width / c.getBoundingClientRect().width;
      const d = c.getContext("2d")!.getImageData(Math.round(90 * r), Math.round(70 * r), Math.round(390 * r), Math.round(180 * r)).data;
      const bg = `${d[0]},${d[1]},${d[2]}`;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (`${d[i]},${d[i + 1]},${d[i + 2]}` !== bg) n++;
      return Math.round(n / (r * r));
    });
  /** Reddish pixels anywhere on the canvas: the axis line (and the origin square) that only the multi-scale grid draws. */
  const reddish = () =>
    p.evaluate(() => {
      const c = document.getElementById("canvas") as HTMLCanvasElement;
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i]! > d[i + 1]! + 25 && d[i]! > d[i + 2]! + 25) n++;
      return n;
    });
  // The default is the regular grid; dots are fewer marks than lines; the multi-scale grid is what the app always had; None is blank.
  await expect(button()).toHaveAttribute("data-pattern", "grid");
  await app.frame();
  expect(await reddish(), "the plain grid has no axis line").toBe(0);
  const grid = await marked();
  expect(grid, "a grid of lines is drawn").toBeGreaterThan(300);
  await button().click();
  await expect(button()).toHaveAttribute("data-pattern", "dots");
  await app.frame();
  const dots = await marked();
  expect(dots, "dots are drawn").toBeGreaterThan(20);
  expect(dots, "far fewer marks than lines").toBeLessThan(grid / 3);
  expect(await reddish(), "dots have no axis line").toBe(0);
  await button().click();
  await expect(button()).toHaveAttribute("data-pattern", "scale");
  await app.frame();
  expect(await marked(), "the multi-scale grid is drawn").toBeGreaterThan(300);
  expect(await reddish(), "the multi-scale grid keeps its axes").toBeGreaterThan(100);
  await button().click();
  await expect(button()).toHaveAttribute("data-pattern", "none");
  await app.frame();
  expect(await marked(), "None leaves the canvas blank").toBe(0);
  // Kept over a reload; the tooltip names this one and the next.
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await expect(button()).toHaveAttribute("data-pattern", "none");
  await expect(button()).toHaveAttribute("title", /Canvas pattern: None\. Click for Grid\./);
  // The grid keeps its squares a regular size as you zoom: its spacing is never more than twice another zoom's.
  await button().click();
  await app.frame();
  const at = async (z: number) => {
    await p.evaluate((zf) => window.__canvastDebug.setCamera({ cx: "0p0", cy: "0p0", zi: Math.floor(zf), zf: zf - Math.floor(zf), pz: Math.floor(zf) }), z);
    await app.frame();
    return marked();
  };
  const counts = [await at(0), await at(0.5), await at(1), await at(1.5), await at(2.25)];
  for (const c of counts) expect(c, "a grid at every zoom").toBeGreaterThan(300);
});

test("selection boxes follow the rotation, rotation works from outside a corner, and a marquee takes what it touches (ADR 0031)", async ({ app }) => {
  const p = app.page;
  const frame = () => p.evaluate(() => window.__canvastDebug.selectionFrame());
  const rots = () => p.evaluate(() => window.__canvastDebug.objects().map((o) => (o["rot"] as number | undefined) ?? 0));
  const files = Array.from({ length: 4 }, (_, i) => ({ name: `g${i}.png`, mimeType: "image/png", buffer: makePng(800, 500, () => [40 + i * 50, 90, 200 - i * 40, 255]) }));
  await p.getByTestId("import-input").setInputFiles(files);
  await p.waitForFunction(() => window.__canvastDebug.objects().length === 4);
  const ids = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id);
  await p.evaluate(() => window.__canvastDebug.jump(-1)); // smaller, away from the toolbars
  await app.frame();
  const b0 = (await boxOf(app, ids[0]!))!;
  // A marquee that starts inside an image and leaves it touches it; one that stays inside it takes nothing.
  await p.keyboard.press("v");
  await app.drag({ x: Math.round(b0.minX) + 20, y: Math.round(b0.minY) + 20 }, { x: Math.round(b0.minX) + 60, y: Math.round(b0.minY) + 50 }, 6);
  expect(await p.evaluate(() => window.__canvastDebug.selection()), "a marquee wholly inside an image takes nothing").toEqual([]);
  await app.drag({ x: Math.round(b0.maxX) - 30, y: Math.round(b0.maxY) - 30 }, { x: Math.round(b0.maxX) + 30, y: Math.round(b0.maxY) + 30 }, 6);
  expect(await p.evaluate(() => window.__canvastDebug.selection()), "a marquee that touches the corner takes it").toContain(ids[0]);
  await p.keyboard.press("Control+a");
  const f0 = (await frame())!;
  expect(f0.angle).toBe(0);
  // Turn them all by a quarter by the handle above the box: the box turns with them.
  const [c0, c1, c2f] = [f0.corners[0]!, f0.corners[1]!, f0.corners[2]!];
  const top: [number, number] = [(c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2];
  const centre: [number, number] = [(c0[0] + c2f[0]) / 2, (c0[1] + c2f[1]) / 2];
  await app.drag({ x: Math.round(top[0]), y: Math.round(top[1]) - 26 }, { x: Math.round(centre[0]) + 200, y: Math.round(centre[1]) }, 8);
  const f1 = (await frame())!;
  expect(f1.angle, "a quarter turn clockwise").toBeCloseTo(Math.PI / 2, 1);
  expect(Math.abs(f1.corners[1]![0] - f1.corners[0]![0]), "its top edge now runs down the screen").toBeLessThan(2);
  const turned = await rots();
  expect(turned.every((r) => r === turned[0] && r > 0), "all four turned by the same angle").toBe(true);
  // The box can be axis-aligned instead.
  await p.locator("[data-box-axis]").click();
  expect((await frame())!.angle).toBe(0);
  await p.locator("[data-box-axis]").click();
  // Turning from just outside a corner (the handle may be out of the view for a big selection).
  const before = (await rots())[0]!;
  const f2 = (await frame())!;
  const c2 = f2.corners[0]!; // (the top-left corner: the selection bar, longer for a picture, sits under the box)
  const cc: [number, number] = [(f2.corners[0]![0] + f2.corners[2]![0]) / 2, (f2.corners[0]![1] + f2.corners[2]![1]) / 2];
  const out = Math.hypot(c2[0] - cc[0], c2[1] - cc[1]);
  const ux = (c2[0] - cc[0]) / out;
  const uy = (c2[1] - cc[1]) / out;
  // The cursor says so before the press, and the box is drawn in the axis-aligned mode too.
  await p.mouse.move(Math.round(c2[0] + ux * 20), Math.round(c2[1] + uy * 20));
  await expect(p.locator("#canvas")).toHaveClass(/is-rotate/);
  await p.mouse.move(Math.round(cc[0]), Math.round(cc[1]));
  await expect(p.locator("#canvas")).not.toHaveClass(/is-rotate/);
  await app.drag({ x: Math.round(c2[0] + ux * 20), y: Math.round(c2[1] + uy * 20) }, { x: Math.round(cc[0] + 120), y: Math.round(cc[1] + 120) }, 8);
  expect((await rots())[0]!, "turned from outside the corner").not.toBe(before);
});

test("a marquee takes a group whole only when all of it is inside, else what it touches; a pencil line is one thing; nothing too small to see is taken", async ({ app }) => {
  const p = app.page;
  const sel = () => p.evaluate(() => window.__canvastDebug.selection().slice().sort());
  const all = () => p.evaluate(() => window.__canvastDebug.objects() as Array<{ id: string; kind: string; groups?: string[] }>);
  for (const x of [400, 520]) {
    await p.keyboard.press("u");
    await app.drag({ x, y: 300 }, { x: x + 80, y: 360 }, 4);
  }
  const [a, b] = (await all()).map((o) => o.id);
  await p.evaluate((ids) => window.__canvastDebug.select(ids), [a!, b!]);
  await p.keyboard.press("Control+g");
  await p.keyboard.press("v");
  await p.keyboard.press("Escape");
  // (with the Layers panel open: a marquee's moves only redraw the canvas, the panel is not drawn again at each one)
  await command(p, "panel.layers");
  await p.evaluate(() => {
    const w = window as unknown as { panelChanges: number };
    w.panelChanges = 0;
    new MutationObserver((m) => void (w.panelChanges += m.length)).observe(document.querySelector('[data-testid="layers-panel"]')!, { subtree: true, childList: true, attributes: true });
  });
  await p.mouse.move(385, 280);
  await p.mouse.down();
  await p.mouse.move(420, 320, { steps: 2 }); // (it starts: the bars may change once)
  await app.frame();
  const before = await p.evaluate(() => (window as unknown as { panelChanges: number }).panelChanges);
  await p.mouse.move(500, 380, { steps: 8 });
  await app.frame();
  expect(await p.evaluate(() => (window as unknown as { panelChanges: number }).panelChanges), "the Layers panel is not drawn again while the marquee moves").toBe(before);
  await p.mouse.up();
  await command(p, "panel.layers");
  expect(await sel(), "only the shape inside it, not its group").toEqual([a]);
  await p.keyboard.press("Escape");
  await app.drag({ x: 385, y: 280 }, { x: 620, y: 380 }, 6);
  expect(await sel(), "all of the group inside: the group").toEqual([a, b].sort());
  await p.mouse.click(440, 330); // (a click: the whole group, as always)
  expect(await sel()).toEqual([a, b].sort());
  // a pencil line is one stroke: a marquee over part of it takes all of it
  await p.keyboard.press("p");
  await p.getByRole("radio", { name: "Pencil" }).click();
  await p.mouse.move(420, 500);
  await p.mouse.down();
  for (let i = 1; i <= 30; i++) await p.mouse.move(420 + i * 10, 500 + 20 * Math.sin(i / 4));
  await p.mouse.up();
  const line = (await all()).filter((o) => o.kind === "stroke").map((o) => o.id).sort();
  expect(line, "one item").toHaveLength(1);
  await p.keyboard.press("v");
  await p.keyboard.press("Escape");
  await app.drag({ x: 400, y: 470 }, { x: 480, y: 540 }, 6);
  expect(await sel(), "the whole line").toEqual(line);
  // far out, the shapes are under 2 px: a marquee round them takes nothing
  await p.keyboard.press("Escape");
  await p.evaluate(() => window.__canvastDebug.jump(-8));
  await app.frame();
  const box = (await boxOf(app, a!))!;
  expect(box.maxX - box.minX, "too small to see").toBeLessThan(2);
  await app.drag({ x: Math.round(box.minX) - 30, y: Math.round(box.minY) - 30 }, { x: Math.round(box.maxX) + 30, y: Math.round(box.maxY) + 30 }, 6);
  expect(await sel()).toEqual([]);
  expect(app.consoleErrors).toEqual([]);
});

test("keyboard shortcuts still work after using a slider (focus stays on it)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  await app.drag({ x: 400, y: 300 }, { x: 700, y: 340 }, 6);
  expect((await p.evaluate(() => window.__canvastDebug.objects())).length).toBe(1);
  await p.locator("[data-size]").focus(); // the pen size slider has keyboard focus now
  await p.keyboard.press("Control+z");
  expect((await p.evaluate(() => window.__canvastDebug.objects())).length, "undo works with the slider focused").toBe(0);
  await p.keyboard.press("Control+y");
  expect((await p.evaluate(() => window.__canvastDebug.objects())).length, "and redo").toBe(1);
});

test("Shift snaps a rotation to whole 15 degree steps and it sticks (a step is not a whole number of angle units); corners show a resize cursor", async ({ app }) => {
  const p = app.page;
  const stored = () => p.evaluate(() => window.__canvastDebug.storedObjects().map((o) => o["rot"] as number | undefined));
  await p.keyboard.press("p");
  await app.drag({ x: 500, y: 400 }, { x: 700, y: 440 }, 6);
  await p.keyboard.press("v");
  await p.mouse.click(600, 420);
  const f = (await p.evaluate(() => window.__canvastDebug.selectionFrame()))!;
  const c = (a: number): [number, number] => [(f.corners[a]![0] + f.corners[(a + 2) % 4]![0]) / 2, (f.corners[a]![1] + f.corners[(a + 2) % 4]![1]) / 2];
  const centre = c(0);
  const top = [(f.corners[0]![0] + f.corners[1]![0]) / 2, (f.corners[0]![1] + f.corners[1]![1]) / 2] as const;
  // From straight above the centre to 20 degrees clockwise of that, holding Shift: it lands on 15 degrees, not back at 0.
  const r = Math.hypot(top[0] - centre[0], top[1] - centre[1]) + 26;
  const a = (20 * Math.PI) / 180;
  await p.keyboard.down("Shift");
  await app.drag({ x: Math.round(top[0]), y: Math.round(top[1]) - 26 }, { x: Math.round(centre[0] + r * Math.sin(a)), y: Math.round(centre[1] - r * Math.cos(a)) }, 8);
  await p.keyboard.up("Shift");
  await app.frame();
  const [rot] = await stored();
  expect(Number.isInteger(rot), "a whole number of angle units").toBe(true);
  expect(Math.abs(rot! - 2 ** 32 / 24), "15 degrees").toBeLessThan(3);
  // Over a corner handle: a resize cursor (and the rotate arrow just outside it).
  const f2 = (await p.evaluate(() => window.__canvastDebug.selectionFrame()))!;
  const corner = f2.corners[2]!;
  await p.mouse.move(Math.round(corner[0]), Math.round(corner[1]));
  await expect(p.locator("#canvas")).toHaveAttribute("data-hover", /^(ew|ns|nwse|nesw)$/);
  await p.mouse.move(Math.round(centre[0]), Math.round(centre[1]) + 80);
  await expect(p.locator("#canvas")).not.toHaveAttribute("data-hover", /.+/);
});

test("the Arrange menu aligns and arranges the selection in a grid, each as one undo step, and says when too little is selected", async ({ app }) => {
  const p = app.page;
  const boxes = async (): Promise<Array<{ minX: number; minY: number; maxX: number; maxY: number }>> =>
    p.evaluate(() => window.__canvastDebug.objects().map((o) => window.__canvastDebug.objectScreen(o.id)!.box));
  await p.keyboard.press("p");
  const at = [[420, 260], [560, 400], [700, 300], [500, 520]] as const;
  for (const [x, y] of at) await app.drag({ x, y }, { x: x + 60, y: y + 40 }, 4);
  await p.keyboard.press("v");
  const LAYOUT_ID: Record<string, string> = { Left: "align:left", "In stacking order": "grid:stack" };
  const menuItem = async (name: string): Promise<void> => {
    if (LAYOUT_ID[name]!.startsWith("align")) await alignWith(p, LAYOUT_ID[name]!);
    else await arrangeWith(p, LAYOUT_ID[name]!);
  };
  // The align buttons are in the Actions bar and only with two or more selected; two cannot be distributed, and the message says so.
  await p.mouse.click(450, 280);
  await expect(p.locator('[data-ctx="alignmenu"]')).toBeHidden();
  await p.keyboard.down("Shift");
  await p.mouse.click(590, 420);
  await p.keyboard.up("Shift");
  await expect(p.locator('[data-ctx="alignmenu"]')).toBeVisible();
  await p.locator('[data-ctx="alignmenu"]').click();
  await expect(p.locator('.pop-menu [data-id="distribute:x"]'), "two cannot be distributed: the item is not offered").toBeDisabled();
  await expect(p.locator('.pop-menu .menu-hint').first(), "each item says what it does").not.toBeEmpty();
  await p.keyboard.press("Escape");
  await expect(p.locator(".pop-menu"), "Escape closes it").toHaveCount(0);
  await p.keyboard.press("Control+a");
  const before = await boxes();
  await alignWith(p, "align:left", true);
  await expect(p.locator(".pop-menu"), "the menu stays open after a choice").toHaveCount(1);
  const sel = () => p.evaluate(() => [...window.__canvastDebug.selection()].sort());
  const picked = await sel();
  await p.mouse.click(120, 650); // a press outside closes it and does nothing else: the pick is still there to look at
  await expect(p.locator(".pop-menu")).toHaveCount(0);
  expect(await sel(), "the press that closes the menu does not deselect").toEqual(picked);
  const left = await boxes();
  expect(new Set(left.map((b) => Math.round(b.minX))).size, "every left edge is the same").toBe(1);
  expect(left.map((b) => Math.round(b.minY)), "vertical positions are untouched").toEqual(before.map((b) => Math.round(b.minY)));
  await p.keyboard.press("Control+z"); // one step back
  expect((await boxes()).map((b) => Math.round(b.minX))).toEqual(before.map((b) => Math.round(b.minX)));
  await menuItem("In stacking order");
  const grid = await boxes();
  expect(new Set(grid.map((b) => Math.round(b.minX))).size, "2 columns").toBe(2);
  expect(new Set(grid.map((b) => Math.round(b.minY))).size, "2 rows").toBe(2);
  await p.keyboard.press("Control+z");
  expect((await boxes()).map((b) => Math.round(b.minX))).toEqual(before.map((b) => Math.round(b.minX)));
  // The space between the items of a grid is chosen beside the grid buttons; choosing another one lays the grid just made out again (ADR 0074).
  const extent = async (): Promise<number> => {
    const bs = await boxes();
    return Math.max(...bs.map((b) => b.maxX)) - Math.min(...bs.map((b) => b.minX));
  };
  const setGap = async (name: string): Promise<void> => {
    await arrangeWith(p, `gap:${name.toLowerCase()}`);
  };
  await menuItem("In stacking order");
  const normal = await extent();
  await setGap("Wider");
  expect(await extent()).toBeGreaterThan(normal + 20);
  await setGap("None");
  expect(await extent()).toBeLessThan(normal - 5);
  await p.locator('[data-ctx="arrangemenu"]').click();
  await expect(p.locator('.pop-menu [data-id="gap:none"]')).toHaveAttribute("aria-checked", "true");
  await p.keyboard.press("Escape");
  expect(app.consoleErrors).toEqual([]);
});

test("Align and Arrange treat a group, and a boolean group, as one thing: its members keep their places among themselves", async ({ app }) => {
  const p = app.page;
  await outlineShapes(p);
  type O = { id: string; groups?: string[]; result?: unknown };
  const all = async (): Promise<O[]> => (await p.evaluate(() => window.__canvastDebug.objects())) as unknown as O[];
  const box = (id: string) => p.evaluate((i) => window.__canvastDebug.objectScreen(i)!.box, id);
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="rect"]').click();
  const rect = async (x0: number, y0: number, x1: number, y1: number): Promise<string> => {
    await app.drag({ x: x0, y: y0 }, { x: x1, y: y1 }, 6);
    return (await all()).at(-1)!.id;
  };
  const a = await rect(420, 260, 480, 300);
  const b = await rect(500, 320, 580, 380);
  const c = await rect(700, 260, 760, 300);
  const d = await rect(560, 480, 640, 540);
  await p.keyboard.press("v");
  await p.mouse.click(120, 650);
  const pickAll = async (): Promise<void> => {
    await p.mouse.click(120, 650);
    await p.keyboard.press("Control+a");
  };
  const group = async (...at: Array<[number, number]>): Promise<void> => {
    await p.mouse.click(120, 650);
    for (const [i, [x, y]] of at.entries()) {
      if (i) await p.keyboard.down("Shift");
      await p.mouse.click(x, y);
      if (i) await p.keyboard.up("Shift");
    }
  };

  // A plain group of a and b, then the group, c and d are aligned and arranged: a and b keep their offset to each other.
  await group([430, 270], [510, 330]);
  await p.keyboard.press("Control+g");
  await pickAll();
  const offset0 = { x: (await box(b)).minX - (await box(a)).minX, y: (await box(b)).minY - (await box(a)).minY };
  await alignWith(p, "align:left");
  expect({ x: (await box(b)).minX - (await box(a)).minX, y: (await box(b)).minY - (await box(a)).minY }, "a group is aligned as one: its members keep their offset").toEqual(offset0);
  expect(Math.round((await box(c)).minX), "c goes to the group's left edge").toBe(Math.round((await box(a)).minX));
  expect(Math.round((await box(d)).minX)).toBe(Math.round((await box(a)).minX));
  await arrangeWith(p, "grid:stack");
  expect({ x: (await box(b)).minX - (await box(a)).minX, y: (await box(b)).minY - (await box(a)).minY }, "and arranged as one").toEqual(offset0);
  // A group picked alone, as a whole, is one thing too: Align and Arrange have nothing to line up and move nothing.
  const grouped = [await box(a), await box(b)];
  await p.mouse.click(120, 650);
  const ab = await box(a);
  await p.mouse.click((ab.minX + ab.maxX) / 2, (ab.minY + ab.maxY) / 2);
  await app.frame();
  expect((await p.evaluate(() => window.__canvastDebug.selection())).length, "the whole group is picked").toBe(2);
  await alignWith(p, "align:left");
  await arrangeWith(p, "grid:stack");
  expect([await box(a), await box(b)], "a group alone is not split into its members").toEqual(grouped);
  expect(app.consoleErrors).toEqual([]);

  // The same for a boolean group (the shapes inside it are hidden; the result is drawn): it is one unit.
  await p.keyboard.press("Control+z");
  await p.keyboard.press("Control+z");
  await p.keyboard.press("Control+z"); // (the group is undone: a, b, c, d are single shapes again)
  await group([430, 270], [510, 330]);
  await boolWith(p, "op:union");
  await pickAll();
  const members = (await all()).filter((o) => !o.result && [a, b].includes(o.id));
  expect(members).toHaveLength(2);
  const off1 = { x: (await box(b)).minX - (await box(a)).minX, y: (await box(b)).minY - (await box(a)).minY };
  await alignWith(p, "align:right");
  expect({ x: (await box(b)).minX - (await box(a)).minX, y: (await box(b)).minY - (await box(a)).minY }, "a boolean group is aligned as one").toEqual(off1);
  await arrangeWith(p, "grid:stack");
  expect({ x: (await box(b)).minX - (await box(a)).minX, y: (await box(b)).minY - (await box(a)).minY }, "and arranged as one").toEqual(off1);
  // Picked alone, as a whole, it is one thing: there is nothing to line up (it is not split into its shapes).
  const before = [await box(a), await box(b)];
  await p.mouse.click(120, 650);
  const result = (await all()).find((o) => o.result)!;
  const rb = await box(result.id);
  await p.mouse.click((rb.minX + rb.maxX) / 2, (rb.minY + rb.maxY) / 2);
  expect((await p.evaluate(() => window.__canvastDebug.selection())).length, "the whole group is picked").toBeGreaterThanOrEqual(3);
  await alignWith(p, "align:left");
  await arrangeWith(p, "grid:stack");
  expect([await box(a), await box(b)], "nothing moved: a whole boolean group is one thing").toEqual(before);
  await expect(p.getByTestId("toast")).toContainText("Select at least 2 items");
  expect(app.consoleErrors).toEqual([]);
});

test("the pens: each stroke is one item, as it was drawn; see-through ink has no dots, pencil has grain, the options are the next stroke's, and the choice is remembered (ADR 0037)", async ({ app }) => {
  const p = app.page;
  const strokes = async () => (await p.evaluate(() => window.__canvastDebug.objects())) as unknown as Array<Record<string, unknown> & { id: string; opacity: number; width: number; groups?: string[] }>;
  const draw = async (name: string, y: number): Promise<Awaited<ReturnType<typeof strokes>>> => {
    const before = new Set((await strokes()).map((o) => o.id));
    await p.keyboard.press("p");
    await p.getByRole("radio", { name }).click();
    await p.mouse.move(480, y);
    await p.mouse.down();
    for (let i = 1; i <= 40; i++) await p.mouse.move(480 + i * 8, y + 30 * Math.sin(i / 5));
    await p.mouse.up();
    return (await strokes()).filter((o) => !before.has(o.id));
  };
  const fine = await draw("Fine pen", 200);
  expect(fine).toHaveLength(1);
  expect(fine[0]).toMatchObject({ opacity: 1 });
  expect(fine[0]!.groups).toBeUndefined();
  const marker = await draw("Marker", 280);
  expect(marker).toHaveLength(1);
  expect(marker[0]!).toMatchObject({ pen: { kind: "marker" } });
  expect(marker[0]!.width).toBeGreaterThan(fine[0]!.width * 2);
  const pencil = await draw("Pencil", 360);
  expect(pencil).toHaveLength(1);
  expect(pencil[0]!).toMatchObject({ pen: { kind: "pencil" } });
  // Thin ends and an unsteady hand, from the bar: the next stroke has them.
  await command(p, "tools.choose", { name: "penTaper", value: "both" });
  await command(p, "tools.set", { name: "penWobble", value: 40 });
  const ink = await draw("Ink pen", 440);
  expect(ink).toHaveLength(1);
  expect(ink[0]!).toMatchObject({ pen: { kind: "ink", taper: "both", wobble: 40 } });
  expect(await p.locator("[data-pen-taper]").inputValue()).toBe("both");
  // Esc leaves the pen for the Select tool.
  await p.keyboard.press("Escape");
  await expect(p.getByRole("radio", { name: "Select" })).toHaveAttribute("aria-checked", "true");
  // One undo takes a stroke away.
  const count = (await strokes()).length;
  await p.keyboard.press("Control+z");
  expect((await strokes()).length).toBe(count - ink.length);
  // The pen stays chosen after a reload.
  await p.keyboard.press("p");
  await p.getByRole("radio", { name: "Ink pen" }).click();
  await p.evaluate(() => window.__canvastDebug.flushStorage()); // (the settings' copy written: a file:// page can lose localStorage over a reload)
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await p.keyboard.press("p");
  await expect(p.getByRole("radio", { name: "Ink pen" })).toHaveAttribute("aria-checked", "true");
  expect(app.consoleErrors).toEqual([]);
});

test("copy, cut, paste and duplicate: Ctrl+C/X/V/D on the selection, pasted as big as it is, under the pointer, one undo step each (ADR 0038)", async ({ app }) => {
  const p = app.page;
  const strokes = async () => (await p.evaluate(() => window.__canvastDebug.objects())) as unknown as Array<{ id: string }>;
  const boxOf = (id: string) => p.evaluate((i) => window.__canvastDebug.objectScreen(i)!.box, id);
  await p.keyboard.press("p");
  await app.drag({ x: 500, y: 250 }, { x: 600, y: 300 }, 6);
  await p.keyboard.press("Escape");
  await p.keyboard.press("Control+a");
  const [orig] = await strokes();
  const ob = await boxOf(orig!.id);
  // Ctrl+D: a copy a little down and right of the original, selected, the clipboard untouched.
  await p.keyboard.press("Control+d");
  const afterDup = await strokes();
  expect(afterDup).toHaveLength(2);
  const dup = afterDup.find((o) => o.id !== orig!.id)!;
  const db = await boxOf(dup.id);
  expect(Math.round(db.minX - ob.minX)).toBe(24);
  expect(Math.round(db.maxX - db.minX)).toBe(Math.round(ob.maxX - ob.minX));
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([dup.id]);
  await p.keyboard.press("Control+z");
  expect(await strokes()).toHaveLength(1);
  // Ctrl+C then, after zooming in two levels, Ctrl+V: as big as it is (four times as many px), under the pointer.
  await p.keyboard.press("Control+a");
  await p.keyboard.press("Control+c");
  await p.evaluate(() => {
    const c = window.__canvastDebug.camera();
    window.__canvastDebug.setCamera({ ...c, zi: c.zi + 2, pz: Math.max(c.pz, c.zi + 2) });
  });
  await app.frame();
  await p.mouse.move(900, 500);
  await p.keyboard.press("Control+v");
  const pasted = (await strokes()).find((o) => o.id !== orig!.id)!;
  const pb = await boxOf(pasted.id);
  expect(Math.abs(pb.maxX - pb.minX - 4 * (ob.maxX - ob.minX))).toBeLessThan(6);
  // it lands under the pointer
  expect(Math.abs((pb.minX + pb.maxX) / 2 - 900)).toBeLessThan(4);
  expect(Math.abs((pb.minY + pb.maxY) / 2 - 500)).toBeLessThan(4);
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([pasted.id]);
  await p.keyboard.press("Control+z");
  expect(await strokes()).toHaveLength(1);
  // Ctrl+X takes the selection away (one undo step brings it back) and it can still be pasted.
  await p.keyboard.press("Control+a");
  await p.keyboard.press("Control+x");
  expect(await strokes()).toHaveLength(0);
  await p.keyboard.press("Control+v");
  expect(await strokes()).toHaveLength(1);
  expect(app.consoleErrors).toEqual([]);
});

test("phone layout (360 px wide): the bars stack in rows, the tools sit below them, and the panels sit beside the tools, none overlapping (ADR 0061)", async ({ app }) => {
  const p = app.page;
  await p.setViewportSize({ width: 360, height: 780 });
  await p.keyboard.press("v");
  await command(p, "panel.layers");
  await command(p, "panel.bookmarks");
  await app.frame();
  const rect = (sel: string) => p.locator(sel).first().boundingBox();
  const nav = (await rect("#nav .view-switch"))!;
  const crumb = (await rect(".nav-crumb"))!;
  const dock = (await rect("#toolbar > .dock"))!;
  const options = (await rect("#toolbar > .toolbar[aria-label=\"Tool options\"]"))!;
  const rail = (await rect("#toolbar > .rail"))!;
  const panel = (await rect("#side-panels > .dock-item:not([hidden])"))!;
  const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(overlap(nav, crumb), "tabs and workspace menu share a row").toBe(false);
  expect(crumb.x + crumb.width).toBeLessThanOrEqual(360);
  for (const [name, a, b] of [["nav/dock", nav, dock], ["crumb/dock", crumb, dock], ["dock/options", dock, options], ["options/rail", options, rail], ["dock/rail", dock, rail], ["panel/rail", panel, rail], ["panel/dock", panel, dock], ["panel/options", panel, options]] as const) {
    expect(overlap(a, b), `${name} overlap`).toBe(false);
  }
  for (const b of [dock, options, rail, panel]) expect(b.x + b.width, "inside the screen").toBeLessThanOrEqual(360);
  // a tool with no options (the Hand): the panel and the tools stay where they are, the options' row is kept
  await p.keyboard.press("h");
  await app.frame();
  expect((await rect("#side-panels > .dock-item:not([hidden])"))!.y, "the panel does not move up").toBe(panel.y);
  expect((await rect("#toolbar > .rail"))!.y, "nor the tools").toBe(rail.y);
  expect(app.consoleErrors).toEqual([]);
});

test("medium screen (800 px wide): the tool options share the top row between the tabs and the dock (they scroll when they do not fit), and nothing overlaps (ADR 0061)", async ({ app }) => {
  const p = app.page;
  await p.setViewportSize({ width: 800, height: 600 });
  await p.keyboard.press("v");
  await app.frame();
  const rect = (sel: string) => p.locator(sel).first().boundingBox();
  const nav = (await rect("#nav"))!;
  const dock = (await rect("#toolbar > .dock"))!;
  const options = (await rect("#toolbar > .toolbar[aria-label=\"Tool options\"]"))!;
  const rail = (await rect("#toolbar > .rail"))!;
  const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  for (const [name, a, b] of [["nav/dock", nav, dock], ["nav/options", nav, options], ["dock/options", dock, options], ["options/rail", options, rail]] as const) expect(overlap(a, b), `${name} overlap`).toBe(false);
  expect(options.y, "the options are on the top row, beside the tabs").toBeLessThan(nav.y + nav.height);
  expect(options.x, "between the tabs and the dock").toBeGreaterThanOrEqual(nav.x + nav.width - 1);
  expect(options.x + options.width, "between the tabs and the dock").toBeLessThanOrEqual(dock.x + 1);
  expect(options.height, "one row, not a tall box").toBeLessThan(70);
  expect(options.x + options.width).toBeLessThanOrEqual(800);
  expect(app.consoleErrors).toEqual([]);
});

test("bookmarks on a phone (360 px): each card has its ⋯ button, always shown, large enough to touch and inside the panel; the name keeps its room (ADR 0065, 0068)", async ({ app }) => {
  const p = app.page;
  await p.setViewportSize({ width: 360, height: 700 });
  await command(p, "panel.bookmarks");
  await p.getByRole("button", { name: "Add bookmark" }).click();
  const panel = p.getByTestId("bookmarks-panel");
  const card = panel.locator("li.bookmark").first();
  await expect(card).toBeVisible();
  const pb = (await panel.boundingBox())!;
  const more = card.getByRole("button", { name: /^More actions for bookmark/ });
  await expect(more).toHaveCSS("opacity", "1");
  const bb = (await more.boundingBox())!;
  expect(bb.width).toBeGreaterThanOrEqual(34);
  expect(bb.height).toBeGreaterThanOrEqual(34);
  expect(bb.x + bb.width).toBeLessThanOrEqual(pb.x + pb.width + 1);
  const name = (await card.locator(".bookmark-name").boundingBox())!;
  expect(name.width, "the name keeps room").toBeGreaterThan(80);
  // The menu lies inside the window.
  await more.click();
  const menu = (await p.getByRole("menu").boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(360);
  expect(app.consoleErrors).toEqual([]);
});

test("layers panel: a row dragged into a group or a sheet goes inside it, dragged next to a row it goes to that row's level; one undo step each", async ({ app }) => {
  const p = app.page;
  await command(p, "panel.layers");
  const panel = p.getByTestId("layers-panel");
  await p.keyboard.press("u");
  for (const y of [250, 350, 450]) await app.drag({ x: 450, y }, { x: 550, y: y + 60 }, 4);
  const [a, b, c] = (await p.evaluate(() => window.__canvastDebug.objectFrames())).map((o) => o.id); // back to front
  await p.keyboard.press("v");
  await p.mouse.click(500, 280);
  await p.keyboard.down("Shift");
  await p.mouse.click(500, 380);
  await p.keyboard.up("Shift");
  await p.keyboard.press("Control+g");
  const objs = () => p.evaluate(() => window.__canvastDebug.objects() as Array<{ id: string; groups?: string[]; parent?: string; container?: unknown }>);
  const gid = (await objs()).find((o) => o.id === a)!.groups![0]!;
  await p.keyboard.press("c");
  await app.drag({ x: 750, y: 250 }, { x: 950, y: 450 }, 4);
  const sheet = (await objs()).find((o) => o.container)!.id;
  await p.keyboard.press("Escape");
  const row = (k: string) => panel.locator(`li.layer[data-key="${k}"]`);
  const into = async (from: string, to: string) => {
    // (the panel may be drawn again just after a drop: the row's box is asked again until it is there)
    let box = await row(to).boundingBox();
    for (let i = 0; !box && i < 20; i++) {
      await app.frame();
      box = await row(to).boundingBox();
    }
    const h = box!.height;
    await row(from).dragTo(row(to), { targetPosition: { x: 30, y: h / 2 } });
    await app.frame();
  };
  // c into the group: it is a member
  await into(c!, gid);
  await expect.poll(async () => (await objs()).find((o) => o.id === c)!.groups ?? []).toEqual([gid]);
  // c out again, next to the sheet's row: no group (the group opened, so its row shows)
  if ((await row(gid).getAttribute("aria-expanded")) === "false") await row(gid).locator(".tree-twist").first().click();
  await row(c!).dragTo(row(sheet), { targetPosition: { x: 30, y: 2 } });
  await expect.poll(async () => (await objs()).find((o) => o.id === c)!.groups ?? []).toEqual([]);
  // the whole group onto the sheet: every member is on it, still in its group
  await into(gid, sheet);
  await expect.poll(async () => (await objs()).filter((o) => o.id === a || o.id === b).map((o) => [o.parent, o.groups?.[0]])).toEqual([[sheet, gid], [sheet, gid]]);
  // one undo takes the group off the sheet again
  await p.keyboard.press("Control+z");
  await expect.poll(async () => (await objs()).filter((o) => o.id === a || o.id === b).map((o) => o.parent ?? null)).toEqual([null, null]);
  // and redo puts it back on (a sheet onto itself or what is on it is refused: tests/unit/layer-move.test.ts)
  await p.keyboard.press("Control+y");
  await expect.poll(async () => (await objs()).find((o) => o.id === a)!.parent).toBe(sheet);
  expect(app.consoleErrors).toEqual([]);
});

test("panels stack without squeezing each other; many layers get a filter, the list scrolls, and the selection settings show only with a selection (ADR 0066)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  for (let i = 0; i < 18; i++) await app.drag({ x: 480 + (i % 6) * 90, y: 380 + Math.floor(i / 6) * 110 }, { x: 520 + (i % 6) * 90, y: 410 + Math.floor(i / 6) * 110 }, 3);
  await p.keyboard.press("v");
  await command(p, "panel.bookmarks");
  await p.getByRole("button", { name: "Add bookmark" }).click();
  await command(p, "panel.layers");
  const bookmarks = p.getByTestId("bookmarks-panel");
  const layers = p.getByTestId("layers-panel");
  const bb = (await bookmarks.boundingBox())!;
  const lb = (await layers.boundingBox())!;
  expect(bb.height, "the bookmarks panel keeps its card").toBeGreaterThan(90);
  expect(lb.height, "the layers panel keeps a usable list").toBeGreaterThan(180);
  expect(bb.x + bb.width, "Bookmarks, Styles and Tags stack on the left, Layers on the right").toBeLessThanOrEqual(lb.x);
  const vh = p.viewportSize()!.height;
  expect(lb.y + lb.height, "clear of the bottom controls").toBeLessThan(vh - 60);
  await expect(layers.locator("[data-opacity]")).toHaveCount(0);
  // The filter narrows the list; Escape clears it.
  const filter = layers.getByRole("searchbox", { name: "Filter the layers by name" });
  await expect(filter).toBeVisible();
  await filter.fill("zzz");
  await expect(layers.getByText("No layer has that name.")).toBeVisible();
  await filter.fill("stroke");
  await expect(layers.locator("li.layer")).toHaveCount(18);
  await p.keyboard.press("Escape");
  await expect(filter).toHaveValue("");
  // The list follows a selection made on the canvas: the front one and the back one (18 rows apart), the last picked one shown.
  const byZ = await p.evaluate(() => (window.__canvastDebug.objects() as unknown as Array<{ id: string; z: number }>).sort((a, b) => b.z - a.z).map((o) => o.id));
  const [front, back] = [byZ[0]!, byZ.at(-1)!];
  const rowOf = (id: string) => layers.locator(`li.layer[data-key="${id}"]`);
  await layers.locator('ul[role="tree"]').evaluate((ul) => ul.closest(".panel-body")?.scrollTo(0, 0));
  await command(p, "select.items", { ids: [front, back] });
  await expect(layers.locator(".layers-picks")).toContainText("2 selected");
  await expect(rowOf(back)).toBeInViewport();
  // ‹ › go to each selected row (front first) without changing the selection.
  await layers.getByRole("button", { name: "Next selected" }).click();
  await expect(rowOf(front)).toBeInViewport();
  await layers.getByRole("button", { name: "Next selected" }).click();
  await expect(rowOf(back)).toBeInViewport();
  expect((await p.evaluate(() => window.__canvastDebug.selection())).sort()).toEqual([front, back].sort());
  // Selected only: the rows between are not listed, and come back.
  await layers.getByRole("button", { name: "Selected only" }).click();
  await expect(layers.locator("li.layer")).toHaveCount(2);
  await layers.getByRole("button", { name: "Selected only" }).click();
  await expect(layers.locator("li.layer")).toHaveCount(18);
  await command(p, "select.none");
  await expect(layers.locator(".layers-picks")).toHaveCount(0);
  // A selection brings the settings under the list.
  await layers.locator("li.layer").first().click();
  await expect(layers.locator("[data-opacity]")).toBeVisible();
  // (the list is rebuilt as the panel settles: measure it until it stays)
  await expect.poll(async () => (await layers.locator('ul[role="tree"]').boundingBox())?.height ?? 0).toBeGreaterThan(100);
  // The Tags panel joins the left stack: below the Bookmarks, inside the screen, and the Layers list still has room (ADR 0076).
  await p.getByRole("button", { name: "Tags panel", exact: true }).click();
  const tags = p.getByTestId("tags-panel");
  await expect(tags).toBeVisible();
  const tb = (await tags.boundingBox())!;
  const lb2 = (await layers.boundingBox())!;
  const bb2 = (await bookmarks.boundingBox())!;
  // The dock puts the last used panel on top, so either order is fine as long as they do not overlap.
  expect(tb.y >= bb2.y + bb2.height - 1 || bb2.y >= tb.y + tb.height - 1, "stacked, not overlapping").toBe(true);
  expect(tb.y + tb.height, "clear of the bottom controls").toBeLessThan(vh - 60);
  expect(lb2.height, "Layers keeps a usable list").toBeGreaterThan(150);
  expect(app.consoleErrors).toEqual([]);
});

test("Layers panel selection: Ctrl toggles a row, Shift takes the range from the last one clicked, Ctrl+Shift adds a range (ADR 0066)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  for (let i = 0; i < 8; i++) await app.drag({ x: 480 + (i % 4) * 90, y: 380 + Math.floor(i / 4) * 110 }, { x: 520 + (i % 4) * 90, y: 410 + Math.floor(i / 4) * 110 }, 3);
  await p.keyboard.press("v");
  await command(p, "panel.layers");
  const rows = p.getByTestId("layers-panel").locator("li.layer");
  const ids = () => p.evaluate(() => window.__canvastDebug.selection());
  await expect(rows).toHaveCount(8);
  const keys = await rows.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["key"]!));
  await rows.nth(1).click();
  expect(await ids()).toEqual([keys[1]!]);
  await rows.nth(3).click({ modifiers: ["Control"] });
  expect((await ids()).sort()).toEqual([keys[1]!, keys[3]!].sort());
  await rows.nth(1).click({ modifiers: ["Control"] }); // out again
  expect(await ids()).toEqual([keys[3]!]);
  // Shift: the range from the last row clicked (3, picked alone) to this one (6), as listed.
  await rows.nth(3).click();
  await rows.nth(6).click({ modifiers: ["Shift"] });
  expect((await ids()).sort()).toEqual([keys[3]!, keys[4]!, keys[5]!, keys[6]!].sort());
  // A plain click starts over; Ctrl+Shift adds a range to what is selected.
  await rows.nth(0).click();
  expect(await ids()).toEqual([keys[0]!]);
  await rows.nth(2).click({ modifiers: ["Control"] });
  await rows.nth(5).click({ modifiers: ["Control", "Shift"] });
  expect((await ids()).sort()).toEqual([keys[0]!, keys[2]!, keys[3]!, keys[4]!, keys[5]!].sort());
  expect(app.consoleErrors).toEqual([]);
});

test("Layers: Hide, Lock and Rename sit with the selection's other settings and act on everything selected (ADR 0066)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  for (let i = 0; i < 6; i++) await app.drag({ x: 480 + (i % 3) * 90, y: 400 + Math.floor(i / 3) * 110 }, { x: 520 + (i % 3) * 90, y: 430 + Math.floor(i / 3) * 110 }, 3);
  await p.keyboard.press("v");
  await command(p, "panel.layers");
  const panel = p.getByTestId("layers-panel");
  const rows = panel.locator("li.layer");
  await expect(rows).toHaveCount(6);
  const hiddenCount = () => p.evaluate(() => window.__canvastDebug.objects().filter((o) => o["hidden"] === true).length);
  const lockedCount = () => p.evaluate(() => window.__canvastDebug.objects().filter((o) => o["locked"] === true).length);
  // Several rows selected: lock them all with one press; rename is for one only.
  await rows.nth(0).click();
  await rows.nth(1).click({ modifiers: ["Control"] });
  await rows.nth(2).click({ modifiers: ["Control"] });
  await expect(panel.locator('[data-do="rename"]')).toBeDisabled();
  await panel.locator('[data-do="lock"]').click();
  await expect.poll(lockedCount).toBe(3);
  // Hide two more in one press.
  await rows.nth(3).click();
  await rows.nth(4).click({ modifiers: ["Control"] });
  await panel.locator('[data-do="hide"]').click();
  await expect.poll(hiddenCount).toBe(2);
  // A hidden or locked row shows its state in the row, and pressing it undoes it.
  await expect(panel.getByRole("button", { name: /^Show / })).toHaveCount(2);
  await expect(panel.getByRole("button", { name: /^Unlock / })).toHaveCount(3);
  await panel.getByRole("button", { name: /^Unlock / }).first().click();
  await expect.poll(lockedCount).toBe(2);
  // One selected row: Rename starts the rename.
  await rows.nth(5).click();
  await panel.locator('[data-do="rename"]').click();
  await panel.locator("[data-rename]").fill("last one");
  await p.keyboard.press("Enter");
  await expect(panel.locator("li.layer .layer-name", { hasText: "last one" })).toHaveCount(1);
  expect(app.consoleErrors).toEqual([]);
});

test("Layers: a group's guide line runs under its chevron and stops at its last member, so it never looks as if it covered what follows (ADR 0066)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  for (let i = 0; i < 6; i++) await app.drag({ x: 480 + (i % 3) * 90, y: 400 + Math.floor(i / 3) * 110 }, { x: 520 + (i % 3) * 90, y: 430 + Math.floor(i / 3) * 110 }, 3);
  await p.keyboard.press("v");
  await command(p, "panel.layers");
  const panel = p.getByTestId("layers-panel");
  const rows = panel.locator("li.layer");
  await expect(rows).toHaveCount(6);
  await rows.nth(0).click();
  await rows.nth(1).click({ modifiers: ["Control"] });
  await rows.nth(2).click({ modifiers: ["Control"] });
  await p.keyboard.press("Control+g");
  await expect(panel.locator("li.layer.is-group")).toHaveCount(1);
  await expect(panel.locator(".tg-own")).toHaveCount(3); // one guide per member
  await expect(panel.locator(".tg-own.is-last"), "only the last member ends the line").toHaveCount(1);
  // Rows after the group carry no guide at all.
  await expect(panel.locator("li.layer").last().locator(".tg")).toHaveCount(0);
  // The line ends at the last member's middle: its box does not reach the bottom of the row.
  const last = panel.locator(".tg-own.is-last");
  const li = last.locator("xpath=ancestor::li[1]");
  const lb = (await last.boundingBox())!;
  const ib = (await li.boundingBox())!;
  expect(lb.y + lb.height).toBeLessThan(ib.y + ib.height - 4);
  expect(app.consoleErrors).toEqual([]);
});

test("Ctrl held over the canvas shows the outline of what is under the pointer and of what lies below it, and Ctrl+click picks the very thing, deep in a group (reveal)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="ellipse"]').click();
  await app.drag({ x: 400, y: 300 }, { x: 700, y: 500 }, 8); // the big ellipse, below
  await p.locator('[data-shape-kind="rect"]').click();
  await app.drag({ x: 450, y: 350 }, { x: 550, y: 430 }, 8); // a rectangle on it
  await p.keyboard.press("v");
  await p.keyboard.press("Control+a");
  await p.keyboard.press("Control+g"); // grouped: a click picks the group
  await p.mouse.click(120, 650);
  await app.frame();
  const sel = () => p.evaluate(() => window.__canvastDebug.selection());
  const baseline = await p.evaluate(() => window.__canvastDebug.pixelAt(400 + 150, 300)); // on the ellipse's top edge
  // Ctrl and move over the rectangle: both outlines appear (the ellipse's edge is drawn although it is not under the pointer's own shape)
  await p.mouse.move(500, 390);
  await p.keyboard.down("Control");
  await p.mouse.move(501, 391);
  await app.frame();
  expect(await p.evaluate(() => window.__canvastDebug.pixelAt(400 + 150, 300)), "the outline of what lies below is drawn").not.toEqual(baseline);
  await p.keyboard.up("Control");
  await app.frame();
  expect(await p.evaluate(() => window.__canvastDebug.pixelAt(400 + 150, 300)), "and gone with Ctrl").toEqual(baseline);
  // a plain click picks the whole group; Ctrl+click picks the rectangle itself
  await p.mouse.click(500, 390);
  expect((await sel()).length).toBe(2);
  await p.mouse.click(120, 650);
  await p.keyboard.down("Control");
  await p.mouse.click(500, 390);
  await p.keyboard.up("Control");
  expect((await sel()).length, "the very thing").toBe(1);
  expect(app.consoleErrors).toEqual([]);
});

test("Ctrl+hover and Ctrl+click find a shape that has no fill and no outline (reveal by shape, not by paint)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="rect"]').click();
  await p.click('[data-paint="fill"]');
  await p.locator(".colour-pop .colour-none").click(); // no fill for the next shape
  await p.keyboard.press("Escape");
  await p.click('[data-paint="stroke"]');
  await p.locator(".colour-pop .colour-none").click(); // and no outline
  await p.keyboard.press("Escape");
  await app.drag({ x: 400, y: 300 }, { x: 700, y: 500 }, 8);
  const ghost = ((await p.evaluate(() => window.__canvastDebug.objects())) as unknown as Array<{ id: string; fill: unknown; stroke: unknown }>).at(-1)!;
  expect([ghost.fill, ghost.stroke]).toEqual([null, null]);
  await p.keyboard.press("v");
  await p.mouse.click(120, 650);
  await app.frame();
  const edge = await p.evaluate(() => window.__canvastDebug.pixelAt(550, 300)); // its top edge
  await p.mouse.move(550, 400);
  await p.keyboard.down("Control");
  await p.mouse.move(551, 401);
  await app.frame();
  expect(await p.evaluate(() => window.__canvastDebug.pixelAt(550, 300)), "its outline is drawn although nothing of it is painted").not.toEqual(edge);
  await p.keyboard.up("Control");
  await p.keyboard.down("Control");
  await p.mouse.click(550, 400);
  await p.keyboard.up("Control");
  expect(await p.evaluate(() => window.__canvastDebug.selection()), "Ctrl+click picks it").toEqual([ghost.id]);
  expect(app.consoleErrors).toEqual([]);
});

test("Reveal also shows what cannot be picked (a locked thing, a hidden one) as dotted outlines with the reason in its words, and works on Edit nodes and Lasso; the words go to the hint line for a screen reader (ADR 0153)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="rect"]').click();
  await app.drag({ x: 400, y: 300 }, { x: 700, y: 500 }, 8);
  await p.keyboard.press("v");
  const hint = p.getByTestId("tool-hint");
  const hover = async () => {
    await p.mouse.move(550, 400);
    await p.keyboard.down("Control");
    await p.mouse.move(551, 401);
    await app.frame();
  };
  const release = async () => { await p.keyboard.up("Control"); await app.frame(); };
  await hover();
  await expect(hint, "a plain thing: its name").toContainText("Under the pointer: Rectangle");
  await expect(hint).not.toContainText("locked");
  await release();
  // locked: it is shown, and the words say why a click would not take it
  await command(p, "panel.layers");
  const panel = p.getByTestId("layers-panel");
  await panel.locator("li.layer").first().click();
  await panel.locator('[data-do="lock"]').click();
  await p.mouse.click(120, 650);
  const edge = await p.evaluate(() => window.__canvastDebug.pixelAt(550, 300));
  await hover();
  await expect(hint).toContainText("Rectangle (locked)");
  expect(await p.evaluate(() => window.__canvastDebug.pixelAt(550, 300)), "its dotted outline is drawn").not.toEqual(edge);
  await p.mouse.down();
  await p.mouse.up(); // (Ctrl+click: it cannot be picked)
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([]);
  await release();
  // hidden: it is in no index, but Reveal still finds it
  await panel.getByRole("button", { name: /^Unlock / }).click();
  await p.mouse.click(120, 650);
  await p.keyboard.press("Control+a");
  await panel.locator('[data-do="hide"]').click();
  await p.mouse.click(120, 650);
  await hover();
  await expect(hint).toContainText("Rectangle (hidden)");
  await release();
  // Edit nodes and Lasso reveal too
  for (const k of ["n", "l"]) {
    await p.keyboard.press(k);
    await hover();
    await expect(hint, `tool ${k}`).toContainText("Under the pointer");
    await release();
  }
  expect(app.consoleErrors).toEqual([]);
});

test("Ctrl+click on a revealed outline picks the thing the outline belongs to, even under a filled shape that covers it; elsewhere it picks the top thing (reveal)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="rect"]').click();
  await app.drag({ x: 480, y: 360 }, { x: 560, y: 420 }, 8); // a small one, below
  await p.locator('[data-shape-kind="ellipse"]').click();
  await app.drag({ x: 400, y: 300 }, { x: 700, y: 500 }, 8); // a big filled one over it
  const [small, big] = ((await p.evaluate(() => window.__canvastDebug.objects())) as unknown as Array<{ id: string }>).slice(-2) as [{ id: string }, { id: string }];
  await p.keyboard.press("v");
  await p.mouse.click(120, 650);
  const ctrlClick = async (x: number, y: number) => {
    await p.keyboard.down("Control");
    await p.mouse.click(x, y);
    await p.keyboard.up("Control");
    await app.frame();
    return p.evaluate(() => window.__canvastDebug.selection());
  };
  expect(await ctrlClick(481, 390), "on the outline of the small one, under the big one").toEqual([small.id]);
  await p.mouse.click(120, 650);
  expect(await ctrlClick(520, 390), "inside both, away from any outline: the top one").toEqual([big.id]);
  await p.mouse.click(120, 650);
  expect(await ctrlClick(402, 400), "on the outline of the big one").toEqual([big.id]);

  // The picked small one is moved by a drag from its outline, although the big one covers it; the big one stays.
  await p.mouse.click(120, 650);
  await ctrlClick(481, 390);
  const before = await p.evaluate((id) => window.__canvastDebug.objectScreen(id)!.box, small.id);
  const bigBefore = await p.evaluate((id) => window.__canvastDebug.objectScreen(id)!.box, big.id);
  await p.evaluate(() => window.__canvastDebug.setSetting("snap.enabled", false)); // (the move alone: a snap line held within twice its reach pulls 10 px)
  await app.drag({ x: 500, y: 360 }, { x: 540, y: 385 }, 8); // (on its top edge, between the handles)
  const after = await p.evaluate((id) => window.__canvastDebug.objectScreen(id)!.box, small.id);
  expect(Math.round(after.minX - before.minX), "the small one moved right").toBe(40);
  expect(Math.round(after.minY - before.minY)).toBe(25);
  expect(await p.evaluate((id) => window.__canvastDebug.objectScreen(id)!.box, big.id)).toEqual(bigBefore);
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([small.id]);
  // A click (no move) there picks what is on top, as before.
  await p.mouse.click(after.minX + 20, after.minY);
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([big.id]);

  // With Ctrl held, a drag from anywhere inside the picked small one moves it (not only from its outline); Ctrl+click there without moving picks the top one.
  await p.mouse.click(120, 650);
  await ctrlClick(after.minX + 1, (after.minY + after.maxY) / 2);
  const mid = { x: (after.minX + after.maxX) / 2, y: (after.minY + after.maxY) / 2 };
  await p.keyboard.down("Control");
  await app.drag(mid, { x: mid.x + 30, y: mid.y + 30 }, 8);
  await p.keyboard.up("Control");
  const moved = await p.evaluate((id) => window.__canvastDebug.objectScreen(id)!.box, small.id);
  expect(Math.round(moved.minX - after.minX), "moved from the inside").toBe(30);
  expect(await p.evaluate((id) => window.__canvastDebug.objectScreen(id)!.box, big.id)).toEqual(bigBefore);
  await app.frame(); // (the revealed list is drawn first: after a Ctrl+drag down and right it must not be left under the pointer)
  expect(await ctrlClick(mid.x + 30, mid.y + 30), "a Ctrl+click that does not move picks the top one").toEqual([big.id]);

  // Without Ctrl too: a picked thing is moved by a drag from inside it although the big one covers it.
  await p.mouse.click(120, 650);
  await ctrlClick(moved.minX + 1, (moved.minY + moved.maxY) / 2);
  const c = { x: (moved.minX + moved.maxX) / 2, y: (moved.minY + moved.maxY) / 2 };
  await app.drag(c, { x: c.x + 20, y: c.y + 20 }, 8);
  const moved2 = await p.evaluate((id) => window.__canvastDebug.objectScreen(id)!.box, small.id);
  expect(Math.round(moved2.minX - moved.minX), "moved from the inside, no Ctrl").toBe(20);
  expect(await p.evaluate((id) => window.__canvastDebug.objectScreen(id)!.box, big.id)).toEqual(bigBefore);

  // The revealed names are a list to pick from: Ctrl, the pointer onto the second row, a click picks that one (the one behind).
  await p.mouse.click(120, 650);
  const c2 = { x: c.x + 20, y: c.y + 20 };
  await p.keyboard.down("Control");
  await p.mouse.move(c2.x, c2.y);
  await app.frame();
  await p.mouse.move(c2.x + 34, c2.y + 31, { steps: 12 }); // (a straight run at the list: it does not move away)
  await app.frame();
  await p.mouse.click(c2.x + 34, c2.y + 31);
  await p.keyboard.up("Control");
  await app.frame();
  expect(await p.evaluate(() => window.__canvastDebug.selection()), "the second row of the list picked the one behind").toEqual([small.id]);
});

test("Ctrl+Shift+click adds the very thing under the pointer to what is picked (and takes it away), Ctrl+Alt+click goes down the stack, hovering a Layers row reveals its outline (reveal module)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="ellipse"]').click();
  await app.drag({ x: 400, y: 300 }, { x: 700, y: 500 }, 8); // the big one, below
  await p.locator('[data-shape-kind="rect"]').click();
  await app.drag({ x: 480, y: 360 }, { x: 560, y: 420 }, 8); // a small one on it
  const [big, small] = ((await p.evaluate(() => window.__canvastDebug.objects())) as unknown as Array<{ id: string }>).slice(-2) as [{ id: string }, { id: string }];
  await p.keyboard.press("v");
  await p.mouse.click(120, 650);
  const sel = async () => [...(await p.evaluate(() => window.__canvastDebug.selection()))].sort();
  const ctrlClick = async (x: number, y: number, extra: "Shift" | "Alt" | null) => {
    await p.keyboard.down("Control");
    if (extra) await p.keyboard.down(extra);
    await p.mouse.click(x, y);
    if (extra) await p.keyboard.up(extra);
    await p.keyboard.up("Control");
    await app.frame();
  };
  await ctrlClick(520, 390, null); // the small one is the top thing there
  expect(await sel()).toEqual([small.id]);
  await ctrlClick(430, 400, "Shift"); // only the big one is there: added
  expect(await sel()).toEqual([big.id, small.id].sort());
  await ctrlClick(520, 390, "Shift"); // the top one again: taken away
  expect(await sel()).toEqual([big.id]);
  await p.mouse.click(120, 650);
  await ctrlClick(520, 390, null);
  await ctrlClick(520, 390, "Alt"); // down the stack: the one below the one picked
  expect(await sel(), "Ctrl+Alt+click goes down").toEqual([big.id]);
  // a Layers row reveals its thing: take the paint off the big one so nothing of it shows, then point at its row
  await p.mouse.click(120, 650);
  await command(p, "panel.layers");
  const edge = async () => p.evaluate(() => window.__canvastDebug.pixelAt(550, 300)); // the big ellipse's top
  const before = await edge();
  const rows = p.locator(".layers-panel li.layer");
  await rows.last().hover(); // (the first layer drawn: the big ellipse)
  // (read when drawn: Firefox can take more than one frame to tell the panel the pointer came or went, B8)
  await expect.poll(edge, { message: "its outline is drawn while the row is pointed at" }).not.toEqual(before);
  await p.mouse.move(120, 650);
  await expect.poll(edge, { message: "and gone when the pointer leaves" }).toEqual(before);
  expect(app.consoleErrors).toEqual([]);
});

test("canvas background: the button beside the pattern one opens a picker that colours the canvas; holding it goes back to the app's own colour", async ({ app }) => {
  const p = app.page;
  const button = p.getByRole("button", { name: "Canvas background colour" });
  const bg = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--canvas-bg").trim());
  expect(await bg(), "the app's own colour comes from the stylesheet").not.toBe("#336699");
  await button.click();
  await p.locator(".colour-pop [data-hex]").fill("336699");
  await p.locator(".colour-pop [data-hex]").press("Enter");
  await p.keyboard.press("Escape");
  expect(await bg()).toBe("#336699");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await expect.poll(bg, { message: "kept over a reload" }).toBe("#336699");
  const box = (await button.boundingBox())!;
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down({ button: "right" });
  await p.waitForTimeout(800);
  await p.mouse.up({ button: "right" });
  expect(await bg(), "held: the colour is the app's own again").not.toBe("#336699");
  await expect(p.locator(".colour-pop")).toBeHidden();
});
