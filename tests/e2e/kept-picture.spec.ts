import type { Page } from "@playwright/test";
import { resolve } from "node:path";
import type { App } from "./harness";
import { command, expect, reps, test } from "./harness";
import { blockyFixture, makePng } from "./png";

/**
 * The kept picture of the view (src/render/retained.ts): what is on the canvas is the same as the view drawn directly, whatever was done to
 * reach it; an edit draws only its own area again; and a zoom always has a picture to show.
 */

/** At rest, what is on the canvas is what drawing the view directly gives: no piece missing, doubled, stale or soft. */
async function samePicture(app: App, label: string): Promise<void> {
  await app.page.waitForTimeout(250); // (the names above things come back a moment after a move)
  await app.frame();
  const r = await app.page.evaluate(() => window.__canvastDebug.shownVsDirect(24));
  expect(r.bad, `${label}: blocks of ${r.blocks} unlike the view drawn directly`).toBe(0);
  expect(r.sharp, `${label}: as sharp as drawn directly`).toBeGreaterThan(0.9);
}
const stats = (p: Page) => p.evaluate(() => window.__canvastDebug.retainedStats());
/** The view at rest with what is round it drawn too (a zoom out shows that at once). */
async function rested(app: App): Promise<void> {
  await expect.poll(async () => (await stats(app.page)).busy, { message: "everything round the view drawn", timeout: 30_000 }).toBe(false);
}
const dense = (p: Page, n: number) => p.evaluate((k) => window.__canvastDebug.benchLoad({ kind: "dense", n: k }), n);

test("the canvas shows what drawing it directly does: after a pan (by part of a pixel too), zooms in and out, a jump", async ({ app }) => {
  const p = app.page;
  await dense(p, 3000);
  await samePicture(app, "home");
  for (const [dx, dy] of [[300, 170], [3.375, 0.6]]) {
    await p.evaluate(([x, y]) => {
      const h = window.__canvastDebug, v = h.viewport(), w = h.screenToWorld(v.width / 2 + x!, v.height / 2 + y!);
      h.setCamera({ ...h.camera(), cx: w.x, cy: w.y });
    }, [dx, dy]);
    await rested(app);
    await samePicture(app, `panned by ${dx}, ${dy}`);
  }
  for (const d of [-300, 500, 900, -1200]) {
    for (let i = 0; i < 3; i++) await app.wheel(500, 350, d);
    await rested(app);
    await samePicture(app, `wheel ${d}`);
  }
  await p.evaluate(() => window.__canvastDebug.jump(-9));
  await rested(app);
  await samePicture(app, "nine levels out at once");
  expect(app.consoleErrors).toEqual([]);
});

test("an edit, and every step of a drag, draws only its own area again, and shows what drawing directly does", async ({ app }) => {
  const p = app.page;
  await dense(p, 300);
  await p.keyboard.press("p");
  await app.drag({ x: 420, y: 300 }, { x: 540, y: 360 });
  await samePicture(app, "drawn");
  await p.keyboard.press("v");
  await p.mouse.click(480, 330);
  await rested(app);
  const before = (await stats(p)).whole;
  await p.mouse.move(480, 330);
  await p.mouse.down();
  await p.mouse.move(500, 340, { steps: 3 });
  await app.frame();
  const parts = (await stats(p)).parts;
  for (let i = 1; i <= 6; i++) { await p.mouse.move(480 + i * 60, 330 + i * 30); await app.frame(); }
  expect((await stats(p)).parts, "a step of a drag draws nothing again: its own picture is laid where it is").toBe(parts);
  await samePicture(app, "half-way through a drag");
  await p.mouse.up();
  await samePicture(app, "moved");
  await p.keyboard.press("Control+z");
  await samePicture(app, "undone");
  expect((await stats(p)).whole, "the view was never drawn again whole").toBe(before);
  // a copy dragged off with Alt, from a picture drawn ahead while the pointer rested on it: the thing stays, its copy goes along
  const n = await p.evaluate(() => window.__canvastDebug.objects().length);
  await p.mouse.move(481, 331);
  await p.waitForTimeout(500);
  await p.keyboard.down("Alt");
  await p.mouse.down();
  for (let i = 1; i <= 4; i++) { await p.mouse.move(481 + i * 60, 331 + i * 30); await app.frame(); }
  await samePicture(app, "half-way through a copy's drag");
  await p.mouse.up();
  await p.keyboard.up("Alt");
  await samePicture(app, "copied");
  expect(await p.evaluate(() => window.__canvastDebug.objects().length)).toBe(n + 1);
  await p.keyboard.press("Control+z");
  await p.keyboard.press("Control+z");
  await samePicture(app, "the copy undone");
  await p.evaluate(() => window.__canvastDebug.runCommand("edit.selectAll"));
  expect(await p.evaluate(() => window.__canvastDebug.objects().length)).toBe(n);
  await p.evaluate(() => window.__canvastDebug.select([window.__canvastDebug.objects().at(-1)!.id]));
  await p.keyboard.press("Delete");
  await samePicture(app, "deleted");
  expect(app.consoleErrors).toEqual([]);
});

test("a board nudged, then a fast zoom out straight away: the pictures round the view are kept, and none of it is bare", async ({ app }) => {
  const p = app.page;
  await dense(p, 3000);
  await p.keyboard.press("f");
  await p.evaluate(() => window.__canvastDebug.select([]));
  // a sheet, as a board is
  const id = await p.evaluate(async () => { await window.__canvastDebug.runCommand("edit.selectAll"); await window.__canvastDebug.runCommand("edit.sheet"); return window.__canvastDebug.selection()[0]; });
  expect(id).toBeTruthy();
  await rested(app);
  const round = ((await stats(p)).zooms as { surrounds: number[] }).surrounds.length;
  expect(round, "pictures round the view").toBeGreaterThan(3);
  await p.keyboard.press("ArrowRight");
  await p.evaluate(() => window.__canvastDebug.nextFrame());
  expect(((await stats(p)).zooms as { surrounds: number[] }).surrounds.length, "still there").toBe(round);
  await p.evaluate(() => { const w = window as unknown as { __bare: number }; w.__bare = 0; const f = (): void => { w.__bare = Math.max(w.__bare, window.__canvastDebug.retainedStats().bareNow); requestAnimationFrame(f); }; requestAnimationFrame(f); });
  for (let i = 0; i < 16; i++) await app.wheel(640, 400, 400);
  expect(await p.evaluate(() => (window as unknown as { __bare: number }).__bare), "the most of the view left bare on any frame").toBeLessThan(0.03);
  await rested(app);
  await samePicture(app, "zoomed out");
  expect(app.consoleErrors).toEqual([]);
});

test("a zoom in from far out never lays a picture taken closer in whose text is letters where the view shows lines (they came and went)", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.benchStore({ kind: "words", n: 1, seed: 1 }));
  await command(p, "view.fitAll"); // (fit: the text big, in letters; the picture of all the canvas is taken at about this zoom)
  await rested(app);
  await p.evaluate(() => window.__canvastDebug.jump(-7)); // (its letters a pixel or two: lines)
  await rested(app);
  await app.wheel(640, 400, -100);
  await app.frame();
  const laid = (await stats(p)).laidList as { kind: string; soft: number }[];
  expect(laid.filter((x) => x.kind === "surround" && x.soft < 2), `mid-zoom, nothing shrunk with letters laid: ${JSON.stringify(laid)}`).toEqual([]);
  expect(app.consoleErrors).toEqual([]);
});

test("a thing dragged away leaves nothing where it was in the pictures round the view: they are drawn again, and shown right at once", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => { window.__canvastDebug.setSetting("ui.pattern", "none"); });
  await p.keyboard.press("u");
  await app.drag({ x: 300, y: 300 }, { x: 420, y: 400 });
  await p.keyboard.press("v");
  await rested(app);
  const round = (await stats(p)).surrounds;
  expect(round, "pictures round the view").toBeGreaterThan(3);
  await app.drag({ x: 360, y: 350 }, { x: 860, y: 550 });
  await p.evaluate(() => window.__canvastDebug.select([]));
  // (out at once, what is round the view shown: at the thing's old place, only paper)
  const at = await p.evaluate(() => window.__canvastDebug.screenToWorld(360, 350));
  const paper = await p.evaluate(() => window.__canvastDebug.pixelAt(200, 600));
  for (let i = 0; i < 6; i++) {
    await app.wheel(640, 400, 200);
    await p.evaluate(() => window.__canvastDebug.nextFrame());
    const s = await p.evaluate((w) => window.__canvastDebug.worldToScreen(w.x, w.y), at);
    expect(await p.evaluate(([x, y]) => window.__canvastDebug.pixelAt(x!, y!), [s.x, s.y]), `zoomed out ${i + 1} times`).toEqual(paper);
  }
  await rested(app);
  expect((await stats(p)).surrounds, "drawn again").toBeGreaterThan(round);
  expect(app.consoleErrors).toEqual([]);
});

test("deep zoom: exact-path strokes and image pixels 1,600 levels in match direct drawing", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setCamera({ cx: "123456789p-1590", cy: "-98765p-1590", zi: 1600, zf: 0.25, pz: 1600 }));
  await p.getByTestId("import-input").setInputFiles({ name: "blocks.png", mimeType: "image/png", buffer: blockyFixture() });
  await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.objects())).length).toBe(1);
  await p.keyboard.press("p");
  await app.drag({ x: 500, y: 300 }, { x: 800, y: 500 });
  await p.keyboard.press("v");
  for (const extra of [0, 8, 30]) {
    await p.evaluate((k) => {
      const h = window.__canvastDebug, v = h.viewport(), w = h.screenToWorld(v.width / 2 + 40, v.height / 2 + 20);
      h.setCamera({ cx: w.x, cy: w.y, zi: 1600 + k, zf: 0.25, pz: 1600 + k });
    }, extra);
    await rested(app);
    await samePicture(app, `deep +${extra}`);
  }
  expect(app.consoleErrors).toEqual([]);
});

test("a picture that was still loading when drawn is drawn again once it is ready", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("import-input").setInputFiles({ name: "blocks.png", mimeType: "image/png", buffer: blockyFixture() });
  await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.objects())).length).toBe(1);
  await p.evaluate(() => window.__canvastDebug.flushSave());
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await p.evaluate(() => window.__canvastDebug.setCamera({ cx: "0p0", cy: "0p0", zi: 6, zf: 0, pz: 6 }));
  await app.frame();
  const box = await p.evaluate((i) => window.__canvastDebug.objectScreen(i)!.box, (await p.evaluate(() => window.__canvastDebug.objects()))[0]!.id);
  const at: [number, number] = [box.minX + ((box.maxX - box.minX) * 4.5) / 8, box.minY + ((box.maxY - box.minY) * 3.5) / 6];
  await expect.poll(async () => { await app.frame(); return p.evaluate(([x, y]) => window.__canvastDebug.pixelAt(x!, y!), at); }).toEqual([40, 140, 220]);
});

test("every kind of thing on one canvas: panned, zoomed slow and fast, dragged, and random zooms with things clicked and nudged: always the right picture at rest (frame times in the log)", async ({ app }) => {
  test.setTimeout(420_000);
  const p = app.page;
  // a real canvas of boards, texts, shapes and clipped drawings
  await p.getByTestId("save-status").click();
  await p.getByTestId("set-import-input").setInputFiles(resolve("docs/brand/canvast-brand-guidelines.canvast"));
  await p.getByTestId("choose-ok").click({ timeout: 5000 }).catch(() => undefined); // (asked only when there is something to add it to)
  await p.getByTestId("confirm-ok").click();
  await p.getByTestId("toast").filter({ hasText: /Imported/ }).waitFor({ timeout: 60_000 });
  await p.keyboard.press("Escape");
  const run = (id: string, options?: Record<string, unknown>) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>), [id, options ?? {}] as const);
  const logo = (await p.evaluate(() => window.__canvastDebug.commandList().filter((c) => c.id.startsWith("canvas.open:") && /Logo and guidelines/.test(c.title)).map((c) => c.id)))[0]!;
  await run(logo);
  await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.objects())).length, { timeout: 30_000 }).toBeGreaterThan(500);
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  // with a photo, effects, a pen stroke
  await p.getByTestId("import-input").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: makePng(320, 200, (x, y) => [x % 256, y % 256, (x ^ y) % 256, 255]) });
  const boards = await p.evaluate(() => window.__canvastDebug.objects().filter((o) => !(o as { parent?: string }).parent && o.kind === "path").map((o) => o.id));
  for (const [i, values] of [{ blur: 40 }, { pixelate: 40 }, { dropOpacity: 60, dropY: 20, dropBlur: 40 }].entries()) {
    await p.evaluate((id) => window.__canvastDebug.select([id]), boards[i]!);
    await run("picture.setAdjust", { values });
  }
  await p.evaluate(() => window.__canvastDebug.select([]));
  await run("view.fitAll");
  await rested(app);
  await samePicture(app, "all in view");
  /** One action, its frames timed for the log, then the picture at rest checked. */
  const act = async (label: string, body: () => Promise<void>): Promise<void> => {
    await p.evaluate(() => { const w = window as unknown as { __ts: number[] | null }; w.__ts = []; const f = (t: number): void => { if (!w.__ts) return; w.__ts.push(t); requestAnimationFrame(f); }; requestAnimationFrame(f); });
    await body();
    const ts = await p.evaluate(() => { const w = window as unknown as { __ts: number[] | null }; const t = w.__ts!; w.__ts = null; return t; });
    const gaps = ts.slice(1).map((t, i) => t - ts[i]!).sort((a, b) => a - b);
    console.log(`kept picture, ${label}: ${((1000 * gaps.length) / Math.max(1, ts.at(-1)! - ts[0]!)).toFixed(0)} fps, p95 ${gaps[Math.floor(gaps.length * 0.95)]?.toFixed(0)} ms, worst ${gaps.at(-1)?.toFixed(0)} ms`);
    await rested(app);
    await samePicture(app, label);
  };
  const wheel = (n: number, d: number) => async () => { await p.mouse.move(640, 400); for (let i = 0; i < n; i++) { await p.mouse.wheel(0, d); await p.waitForTimeout(16); } };
  await act("zoom in slow", wheel(20, -60));
  await act("pan", async () => { await p.keyboard.press("h"); await p.mouse.move(640, 400); await p.mouse.down(); for (let i = 0; i < 20; i++) { await p.mouse.move(640 - i * 12, 400 - i * 6); await p.waitForTimeout(16); } await p.mouse.up(); await p.keyboard.press("v"); });
  await act("zoom out fast", wheel(10, 300));
  await act("zoom in fast", wheel(10, -250));
  await act("everything dragged", async () => { await p.keyboard.press("Control+a"); await p.mouse.move(640, 400); await p.mouse.down(); for (let i = 0; i < 12; i++) { await p.mouse.move(640 + i * 6, 400 + i * 3); await p.waitForTimeout(16); } await p.mouse.up(); await p.keyboard.press("Control+z"); await p.keyboard.press("Escape"); });
  let seed = 7;
  const rnd = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let step = 0; step < reps(24, 10); step++) await act(`random ${step}`, async () => {
    const x = 420 + rnd() * 500, y = 200 + rnd() * 350;
    if (rnd() < 0.5) { await p.mouse.click(x, y); if (rnd() < 0.5) await p.keyboard.press("ArrowRight"); }
    await p.mouse.move(x, y);
    const n = 2 + Math.floor(rnd() * 10), d = (rnd() < 0.5 ? -1 : 1) * (40 + rnd() * 300);
    for (let i = 0; i < n; i++) { await p.mouse.wheel(0, d); await p.waitForTimeout(4 + rnd() * 16); }
  });
  expect(app.consoleErrors).toEqual([]);
});

test("a blend mode on a solid sheet is in the kept picture: a pan draws its strips, not the view again at each frame, and it looks the same panned, zoomed, edited and dragged", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; error?: string }>;
  const made = async (o: Record<string, unknown>): Promise<string> => { const r = await run("item.create", o); expect(r.error ?? "").toBe(""); return r.made![0]!; };
  const sheet = await made({ kind: "sheet", x: 420, y: 150, w: 500, h: 400, fill: "#203040" });
  for (let i = 0; i < 12; i++) await made({ kind: "rect", sheet, x: 20 + (i % 4) * 120, y: 20 + Math.floor(i / 4) * 125, w: 100, h: 100, fill: i % 2 ? "#cc8844" : "#4488cc" });
  const glow = await made({ kind: "ellipse", sheet, x: 60, y: 60, w: 380, h: 260, fill: { type: "radial", cx: 0.5, cy: 0.5, r: 0.5, ry: 0.4, stops: [{ o: 0, c: "#ffcc66" }, { o: 1, c: "#ffcc6600" }] } });
  expect(await run("layer.setBlend", { ids: [glow], blend: "screen" })).toMatchObject({ ok: true });
  await run("select.none");
  await rested(app);
  await samePicture(app, "at first");
  const before = await stats(p);
  await p.keyboard.press("h");
  await app.drag({ x: 600, y: 600 }, { x: 700, y: 640 });
  await samePicture(app, "panned");
  expect((await stats(p)).parts, "strips were drawn").toBeGreaterThan(before.parts);
  await p.keyboard.press("v");
  for (const d of [-400, 700]) { for (let i = 0; i < 3; i++) await app.wheel(600, 350, d); await rested(app); await samePicture(app, `wheel ${d}`); }
  await run("view.fitAll");
  await rested(app);
  await run("paint.set", { ids: [glow], which: "fill", paint: "#336699" });
  await samePicture(app, "another colour");
  await run("item.move", { ids: [glow], dx: 40, dy: 20 });
  await samePicture(app, "moved");
  expect(app.consoleErrors).toEqual([]);
});

test("with blurs, shadows and a blurred sheet in view a pan's strips look as drawn directly: effects from past the edge are whole", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; error?: string }>;
  const made = async (o: Record<string, unknown>): Promise<string> => { const r = await run("item.create", o); expect(r.error ?? "").toBe(""); return r.made![0]!; };
  const ids: string[] = [];
  for (let i = 0; i < 60; i++) ids.push(await made({ kind: "rect", x: 100 + (i % 10) * 110, y: 60 + Math.floor(i / 10) * 110, w: 80, h: 80, fill: ["#cc8844", "#4488cc", "#66aa55"][i % 3] }));
  expect(await run("item.setEffects", { ids: ids.filter((_, i) => i % 7 === 0), blur: 600 })).toMatchObject({ ok: true });
  expect(await run("item.setEffects", { ids: ids.filter((_, i) => i % 7 === 3), shadow: { x: 120, y: 160, blur: 120, spread: 40, opacity: 80, color: "#000000" } })).toMatchObject({ ok: true });
  expect(await run("item.setEffects", { ids: ids.slice(24, 27), blur: 300, as: "group" })).toMatchObject({ ok: true });
  await run("select.none");
  await rested(app);
  await samePicture(app, "at first");
  await p.keyboard.press("h");
  const before = await stats(p);
  for (const [dx, dy] of [[-160, 0], [150, 0], [0, -120], [0, 130], [-90, 70]] as const) {
    await app.drag({ x: 700, y: 400 }, { x: 700 + dx, y: 400 + dy });
    await samePicture(app, `panned by ${dx}, ${dy}`);
  }
  const after = await stats(p);
  expect(after.parts, "strips were drawn").toBeGreaterThan(before.parts);
  expect(after.layers.laid - before.layers.laid, "a blur is made once for a zoom and laid again").toBeGreaterThan(after.layers.made - before.layers.made);
  // (recoloured and moved: what was kept of it is not shown again)
  expect(await run("paint.set", { ids: [ids[7]], which: "fill", paint: "#dd2266" })).toMatchObject({ ok: true });
  expect(await run("item.move", { ids: [ids[14]], dx: 33, dy: 21 })).toMatchObject({ ok: true });
  expect(await run("paint.set", { ids: [ids[25]], which: "fill", paint: "#2255dd" }), "one on the blurred sheet").toMatchObject({ ok: true });
  expect(await run("item.setEffects", { ids: [ids[0]], blur: 200 })).toMatchObject({ ok: true });
  await run("select.none");
  await samePicture(app, "changed");
  await p.keyboard.press("v");
  for (const d of [-500, 900]) { for (let i = 0; i < 3; i++) await app.wheel(650, 380, d); await rested(app); await samePicture(app, `wheel ${d}`); }
  expect(app.consoleErrors).toEqual([]);
});

test("on a canvas with many effects each sheet is kept as a picture of its own: laid while the view moves, never an old one, exact at rest", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; error?: string }>;
  const made = async (o: Record<string, unknown>): Promise<string> => { const r = await run("item.create", o); expect(r.error ?? "").toBe(""); return r.made![0]!; };
  const on: string[] = [];
  // (what is round the view is begun only once it has rested a moment)
  const settled = async () => { await p.waitForTimeout(600); await rested(app); };
  for (let s = 0; s < 3; s++) {
    const sheet = await made({ kind: "sheet", x: 100 + s * 320, y: 80, w: 280, h: 400, fill: "#f4efe4" });
    for (let i = 0; i < 12; i++) on.push(await made({ kind: "rect", sheet, x: 10 + (i % 3) * 90, y: 10 + Math.floor(i / 3) * 95, w: 70, h: 70, fill: ["#cc8844", "#4488cc", "#66aa55"][i % 3] }));
  }
  expect(await p.evaluate(() => window.__canvastDebug.objects().filter((o) => o.parent).length), "all on their sheets").toBe(36);
  expect(await run("item.setEffects", { ids: on.filter((_, i) => i % 4), blur: 400 })).toMatchObject({ ok: true });
  await made({ kind: "ellipse", x: 480, y: 520, w: 90, h: 60, fill: "#aa3355" }); // (a loose thing)
  await run("select.none");
  await settled();
  // (the first frame after a zoom step, read before the view can come to rest)
  const zoomed = (dz: number) => p.evaluate(async (d) => { const h = window.__canvastDebug; h.jump(d); await h.nextFrame(); return (h.retainedStats().laidList as { kind: string }[]).map((x) => x.kind); }, dz);
  for (const d of [0.4, -0.9]) {
    const kinds = await zoomed(d);
    expect(kinds.filter((k) => k === "sheet").length, `mid-zoom: ${kinds}`).toBeGreaterThanOrEqual(3); // (the loose thing, small, is as sharp in the picture of all the canvas)
    expect(kinds, "nothing had to be drawn for it").not.toContain("preview");
    await settled();
    await samePicture(app, `zoomed by ${d}`);
  }
  await p.keyboard.press("h");
  await app.drag({ x: 600, y: 400 }, { x: 470, y: 330 });
  await samePicture(app, "panned");
  // Moved on while the sharp picture of the last stop is still being drawn: it is laid where the view is, no edge of it ever empty.
  const bare = (await stats(p)).bareFrames;
  for (let i = 0; i < 12; i++) {
    await p.mouse.move(600, 400);
    await p.mouse.down();
    for (let k = 1; k <= 6; k++) await p.mouse.move(600 + (i % 2 ? -40 : 40) * k, 400 + (i % 4 < 2 ? 25 : -25) * k);
    await p.mouse.up();
    await p.waitForTimeout(60 + i * 20);
  }
  expect((await stats(p)).bareFrames, "frames with an empty edge").toBe(bare);
  await settled();
  await samePicture(app, "panned again and again");
  // (while the view moves on and on, the sharp picture a zoom began is left: nothing with effects is drawn between two frames)
  const drawn = await p.evaluate(async () => {
    const h = window.__canvastDebug, c = h.camera(), v = h.viewport(), at = (dx: number) => { const w = h.screenToWorld(v.width / 2 + dx, v.height / 2); h.setCamera({ ...h.camera(), cx: w.x, cy: w.y }); };
    h.jump(0.3);
    await h.nextFrame();
    const was = h.retainedStats().bands;
    for (let i = 0; i < 30; i++) at(i % 2 ? 6 : -6), await h.nextFrame();
    const n = h.retainedStats().bands - was;
    h.setCamera(c);
    return n;
  });
  expect(drawn, "bands drawn while it moves").toBe(0);
  await settled();
  await samePicture(app, "at rest after moving on and on");
  // (a thing on a sheet changed: that sheet's picture is not laid again until it is made anew)
  await settled();
  const all = await zoomed(0.5);
  expect(all).toContain("sheet");
  await settled();
  await zoomed(-0.5);
  await settled();
  await p.keyboard.press("v"); // (with another tool the paint is the next shape's)
  // (changed and zoomed before another frame: made anew, it is back within a few)
  const after = await p.evaluate(async (id) => {
    const h = window.__canvastDebug, done = h.runCommand("paint.set", { ids: [id], which: "fill", paint: "#dd2266" }, "test");
    const ok = ((await done) as { ok: boolean }).ok; // (its change is in before the zoom)
    h.jump(0.5);
    await h.nextFrame();
    const kinds = (h.retainedStats().laidList as { kind: string }[]).map((x) => x.kind);
    return { ok, kinds };
  }, on[4]!);
  expect(after.ok).toBe(true);
  expect(after.kinds.filter((k) => k === "sheet").length, `one fewer: ${all} then ${after.kinds}`).toBe(all.filter((k) => k === "sheet").length - 1);
  await settled();
  await samePicture(app, "recoloured");
  // Copies of everything show the pictures there are: none of them blank, whatever the view does next.
  await p.keyboard.press("Control+a");
  const copied = await p.evaluate(async () => {
    const h = window.__canvastDebug, ok = ((await h.runCommand("edit.duplicate", {}, "test")) as { ok: boolean }).ok;
    h.jump(-0.5);
    await h.nextFrame();
    return { ok, kinds: (h.retainedStats().laidList as { kind: string }[]).map((k) => k.kind), bare: h.retainedStats().bareNow as number };
  });
  expect(copied.ok).toBe(true);
  expect(copied.kinds.filter((k) => k === "sheet").length, `copies too: ${copied.kinds}`).toBe(8);
  expect(copied.bare, "nothing bare").toBe(0);
  await p.keyboard.press("Escape");
  await settled();
  await samePicture(app, "copied");
  expect(app.consoleErrors).toEqual([]);
});
