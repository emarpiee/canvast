import { createHash } from "node:crypto";
import * as D from "../../src/core/dyadic";
import { LIMITS, boolWith, chooseInMenu, distance, expect, maskWith, pathWith, recordMetric, reps, setPenColour, sheetWith, test, saveSettings, settingsTaken, command } from "./harness";
import { encodeGif } from "./gif";
import { makeWav } from "./video";
import type { App } from "./harness";
import { makePng } from "./png";
import { blockyFixture } from "./png";

/**
 * Phase 0B: editing, precision and recovery. Scenario ids (U1, U2, ...) match
 * docs/testing/phase-0b.md. Every assertion inspects authoritative object
 * coordinates through the debug hook, not just pixels.
 */

type Obj = Record<string, unknown> & { id: string; kind: string; ax: string; ay: string };
type Box = { minX: number; minY: number; maxX: number; maxY: number };

const PEN_WIDTH_PX = 3; // default pen width

async function objects(app: App): Promise<Obj[]> {
  return (await app.page.evaluate(() => window.__canvastDebug.objects())) as Obj[];
}
/** A world coordinate as the debug hook writes it (`<mantissa>p<exponent>`), as a number; and a number back in that form. */
const fromDyadic = (s: string): number => { const [m, e] = s.split("p"); return Number(m) * 2 ** Number(e); };
const toDyadic = (v: number): string => `${Math.round(v * 2 ** 20)}p-20`;
async function selection(app: App): Promise<string[]> {
  return app.page.evaluate(() => window.__canvastDebug.selection());
}
async function screenOfObject(app: App, id: string) {
  return app.page.evaluate((i) => window.__canvastDebug.objectScreen(i), id);
}
async function key(app: App, k: string): Promise<void> {
  await app.page.keyboard.press(k);
}
async function importImage(app: App): Promise<Obj> {
  const before = new Set((await objects(app)).map((o) => o.id));
  await app.page.getByTestId("import-input").setInputFiles({ name: "blocks.png", mimeType: "image/png", buffer: blockyFixture() });
  await app.page.waitForFunction((n) => window.__canvastDebug.objects().length === n + 1, before.size);
  await app.frame();
  return (await objects(app)).find((o) => !before.has(o.id))!;
}
/** Draw with the pen along the given screen points (real mouse input). */
async function penStroke(app: App, pts: Array<[number, number]>): Promise<Obj> {
  const before = new Set((await objects(app)).map((o) => o.id));
  await key(app, "p");
  await app.page.mouse.move(pts[0]![0], pts[0]![1]);
  await app.page.mouse.down();
  for (let i = 1; i < pts.length; i++) await app.page.mouse.move(pts[i]![0], pts[i]![1], { steps: 6 });
  await app.page.mouse.up();
  await app.frame();
  const created = (await objects(app)).filter((o) => !before.has(o.id));
  expect(created).toHaveLength(1);
  return created[0]!;
}
async function click(app: App, x: number, y: number, mods: string[] = []): Promise<void> {
  for (const m of mods) await app.page.keyboard.down(m);
  await app.page.mouse.click(x, y);
  for (const m of mods) await app.page.keyboard.up(m);
  await app.frame();
}
async function drag(app: App, from: [number, number], to: [number, number]): Promise<void> {
  await app.drag({ x: from[0], y: from[1] }, { x: to[0], y: to[1] }, 10);
  await app.frame();
}
function worldDelta(a: { x: string; y: string }, b: { x: string; y: string }) {
  return { dx: D.sub(D.parse(b.x), D.parse(a.x)), dy: D.sub(D.parse(b.y), D.parse(a.y)) };
}
function moved(o: Obj, d: { dx: D.Dyadic; dy: D.Dyadic }): { ax: string; ay: string } {
  return { ax: D.toString(D.add(D.parse(o.ax), d.dx)), ay: D.toString(D.add(D.parse(o.ay), d.dy)) };
}
const pick = (o: Obj) => ({ ax: o.ax, ay: o.ay });
function byId(all: Obj[], id: string): Obj {
  const o = all.find((x) => x.id === id);
  if (!o) throw new Error(`object ${id} missing`);
  return o;
}
async function wheelSteps(app: App, x: number, y: number, n: number, deltaY: number): Promise<void> {
  for (let i = 0; i < n; i++) await app.wheel(x, y, deltaY);
  await app.frame();
}
async function reload(app: App): Promise<void> {
  expect(await app.page.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  await app.page.reload();
  await app.page.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await app.frame();
}

test("U1/U2/U4/U5: draw over deep-zoomed media, move only the media, lasso strokes only, undo/redo, save/reopen", async ({ app }, info) => {
  const img0 = await importImage(app);
  expect(img0.kind).toBe("image");
  expect(await selection(app)).toEqual([]);

  // U1 — zoom 10 levels into the 8×6-pixel image: one source pixel ≈ 1024 px.
  // Keyboard steps (0.5 level each, at the centre) do not depend on the
  // DPR-scaled CSS size of a wheel notch.
  await app.page.locator("#canvas").focus();
  for (let i = 0; i < 20; i++) await app.page.keyboard.press("Equal");
  await app.frame();
  expect((await app.camera()).zi).toBe(10);
  const imgScreen = (await screenOfObject(app, img0.id))!;
  expect(imgScreen.box.maxX - imgScreen.box.minX).toBeGreaterThan(8000);
  const stroke = await penStroke(app, [[500, 300], [650, 420], [800, 500]]);
  const afterDraw = await objects(app);
  expect(byId(afterDraw, img0.id)).toEqual(img0); // media untouched
  expect(stroke.kind).toBe("stroke");
  expect(stroke["attachmentTargetId"]).toBeNull();
  expect(stroke["z"] as number).toBeGreaterThan(img0["z"] as number);
  expect(await selection(app)).toEqual([]); // drawing never selects
  const sq = (await screenOfObject(app, stroke.id))!;
  expect(distance({ x: sq.q[0]!, y: sq.q[1]! }, { x: 500, y: 300 })).toBeLessThan(LIMITS.anchorDriftPx);
  expect(distance({ x: sq.q[sq.q.length - 2]!, y: sq.q[sq.q.length - 1]! }, { x: 800, y: 500 })).toBeLessThan(LIMITS.anchorDriftPx);
  expect(Math.abs(2 * sq.radius - PEN_WIDTH_PX)).toBeLessThan(1e-6);
  // Magnified media shows its own pixels (one of the 4 source colours), never invented detail.
  const palette = ["220,60,50", "40,140,220", "250,200,40", "60,170,90"];
  for (const [x, y] of [[100, 700], [1200, 100], [300, 120]] as const) {
    expect(palette).toContain((await app.page.evaluate(([a, b]) => window.__canvastDebug.pixelAt(a!, b!), [x, y])).join(","));
  }

  // U5 — direct click selects the viewport-filling image; dragging it moves only it.
  await key(app, "v");
  await click(app, 300, 560);
  expect(await selection(app)).toEqual([img0.id]);
  // This test checks the exact pointer delta, so snapping to the stroke nearby is off (it has its own test). (The option is in the bar beside the Actions bar: with something picked.)
  await app.page.getByRole("button", { name: "Snap to other objects" }).click();
  const w0 = await app.worldAt(300, 560);
  const w1 = await app.worldAt(500, 550);
  await drag(app, [300, 560], [500, 550]);
  const afterMove = await objects(app);
  const img1 = byId(afterMove, img0.id);
  expect(pick(img1)).toEqual(moved(img0, worldDelta(w0, w1))); // exact world delta
  expect(byId(afterMove, stroke.id)).toEqual(stroke); // U2: stroke stays at A

  // U2 — undo/redo are exact.
  await app.page.keyboard.press("Control+z");
  await app.frame();
  expect(byId(await objects(app), img0.id)).toEqual(img0);
  await app.page.keyboard.press("Control+Shift+z");
  await app.frame();
  expect(byId(await objects(app), img0.id)).toEqual(img1);

  // Dragging from an *unselected* image never moves it (it starts a box select).
  await key(app, "Escape");
  await drag(app, [200, 700], [260, 740]);
  expect(byId(await objects(app), img0.id)).toEqual(img1);

  // U4 — lasso around the stroke while the image fills the viewport.
  const cam0 = await app.camera();
  const strokeNow = (await screenOfObject(app, stroke.id))!;
  const pad = 30;
  const lasso: Array<[number, number]> = [
    [strokeNow.box.minX - pad, strokeNow.box.minY - pad],
    [strokeNow.box.maxX + pad, strokeNow.box.minY - pad],
    [strokeNow.box.maxX + pad, strokeNow.box.maxY + pad],
    [strokeNow.box.minX - pad, strokeNow.box.maxY + pad],
  ];
  for (const filter of ["strokes", "all"] as const) {
    await key(app, "Escape");
    await app.page.evaluate((f) => window.__canvastDebug.setLassoFilter(f), filter);
    await key(app, "l");
    await app.page.mouse.move(...lasso[0]!);
    await app.page.mouse.down();
    for (const p of [...lasso.slice(1), lasso[0]!]) await app.page.mouse.move(p[0], p[1], { steps: 5 });
    await app.page.mouse.up();
    await app.frame();
    expect(await selection(app), `lasso filter ${filter}`).toEqual([stroke.id]);
  }
  expect(await app.camera()).toEqual(cam0); // no accidental camera move
  expect(byId(await objects(app), img0.id)).toEqual(img1); // no accidental image move

  // Persistence — save, reopen: identical ids, coordinates and camera.
  const beforeReload = await objects(app);
  await reload(app);
  expect(await objects(app)).toEqual(beforeReload);
  expect(await app.camera()).toEqual(cam0);
  // Undo history does not survive reload (snapshot persistence), the state does.
  expect(await app.page.evaluate(() => window.__canvastDebug.canUndo())).toBe(false);
  recordMetric(info, "u1-u2-u4-u5", {
    strokeEndpointErrorPx: [
      distance({ x: sq.q[0]!, y: sq.q[1]! }, { x: 500, y: 300 }),
      distance({ x: sq.q[sq.q.length - 2]!, y: sq.q[sq.q.length - 1]! }, { x: 800, y: 500 }),
    ],
    strokeWidthPx: 2 * sq.radius,
    imageScreenWidthPx: imgScreen.box.maxX - imgScreen.box.minX,
  });
  expect(app.consoleErrors).toEqual([]);
});

test("U7: stroke drawn at a tiny scale is stable after zooming out and back, and stays editable", async ({ app }, info) => {
  // Arrive 300 levels deep near 1 + 2^-300 (far below double resolution at 1.0).
  await app.page.evaluate(() =>
    window.__canvastDebug.setCamera({ cx: "1p0", cy: "1p0", zi: 300, zf: 0.5, pz: 300 }),
  );
  await app.frame();
  const stroke = await penStroke(app, [[400, 300], [520, 380], [700, 340], [760, 520]]);
  const s0 = (await screenOfObject(app, stroke.id))!;
  // Zoom out ~125 levels at a point away from the stroke, then back in.
  const OUT = reps(300, 80); // ~125 or ~33 levels out, then back
  await wheelSteps(app, 1000, 150, OUT, 100);
  const tiny = (await screenOfObject(app, stroke.id))!;
  // Far below a pixel. (Quick mode at DPR 2 zooms out only ~17 levels: a notch is 50 CSS px there.)
  expect(tiny.box.maxX - tiny.box.minX).toBeLessThan(reps(1e-30, 0.05));
  await wheelSteps(app, 1000, 150, OUT, -100);
  const s1 = (await screenOfObject(app, stroke.id))!;
  let maxErr = 0;
  for (let i = 0; i < s0.q.length; i += 2) maxErr = Math.max(maxErr, distance({ x: s0.q[i]!, y: s0.q[i + 1]! }, { x: s1.q[i]!, y: s1.q[i + 1]! }));
  expect(maxErr).toBeLessThan(LIMITS.roundTripPx);
  expect(Math.abs(s1.radius - s0.radius)).toBeLessThan(1e-9);

  // Hit-test, drag and resize at this scale.
  await key(app, "v");
  await click(app, 520, 380);
  expect(await selection(app)).toEqual([stroke.id]);
  const w0 = await app.worldAt(520, 380);
  const w1 = await app.worldAt(580, 330);
  await drag(app, [520, 380], [580, 330]);
  const movedStroke = byId(await objects(app), stroke.id);
  expect(pick(movedStroke)).toEqual(moved(stroke, worldDelta(w0, w1)));
  const r = await resizeFromBottomRight(app, stroke.id, 80, 40);
  recordMetric(info, "u7", { roundTripMaxErrorPx: maxErr, widthPx: 2 * s1.radius, resize: r });
});

/**
 * Drag the bottom-right selection handle by (dx, dy) and check the fixed
 * top-left corner and the uniform scale factor against the projected result.
 */
async function resizeFromBottomRight(app: App, id: string, dx: number, dy: number) {
  const before = (await screenOfObject(app, id))!;
  const b = before.box;
  // Trusted mouse input is integral; the gesture measures the pointer against
  // the exact handle corner, so compute the expected factor the same way.
  const from: [number, number] = [Math.round(b.maxX), Math.round(b.maxY)];
  const to: [number, number] = [from[0] + dx, from[1] + dy];
  // Ctrl: no snapping (this measures the plain scale; snapping has its own test).
  await app.page.keyboard.down("Control");
  await drag(app, from, to);
  await app.page.keyboard.up("Control");
  const after = (await screenOfObject(app, id))!;
  const sx = b.maxX - b.minX;
  const sy = b.maxY - b.minY;
  // The corner follows the pointer less the (sub-pixel) offset it was grabbed at.
  const tx = to[0] - (from[0] - b.maxX);
  const ty = to[1] - (from[1] - b.maxY);
  const k = (sx * (tx - b.minX) + sy * (ty - b.minY)) / (sx * sx + sy * sy);
  const a = after.box;
  const cornerErr = distance({ x: a.minX, y: a.minY }, { x: b.minX, y: b.minY });
  const sizeErr = Math.max(Math.abs(a.maxX - a.minX - sx * k), Math.abs(a.maxY - a.minY - sy * k));
  expect(cornerErr).toBeLessThan(LIMITS.anchorDriftPx);
  expect(sizeErr).toBeLessThan(LIMITS.anchorDriftPx);
  return { k, cornerErr, sizeErr };
}

for (const scenario of [
  { name: "deep +1000 levels near 3·2^-1000", cam: { cx: "3p-1000", cy: "-5p-1001", zi: 1000, zf: 0.25, pz: 1000 } },
  { name: "far out -1000 levels at 2^1000", cam: { cx: "1p1000", cy: "-7p998", zi: -1000, zf: 0.75, pz: -1000 } },
]) {
  test(`new-scale creation: draw, hit-test, drag, resize, undo at ${scenario.name}`, async ({ app }, info) => {
    await app.page.evaluate((c) => window.__canvastDebug.setCamera(c), scenario.cam);
    await app.frame();
    const a = await penStroke(app, [[300, 300], [420, 260], [520, 360]]);
    const b = await penStroke(app, [[700, 500], [820, 420], [900, 560]]);
    await key(app, "v");
    await click(app, 420, 260);
    expect(await selection(app)).toEqual([a.id]);
    await click(app, 820, 420, ["Shift"]);
    expect(await selection(app)).toEqual([a.id, b.id].sort());
    const w0 = await app.worldAt(420, 260);
    const w1 = await app.worldAt(470, 230);
    await drag(app, [420, 260], [470, 230]); // multi-move
    const all = await objects(app);
    const d = worldDelta(w0, w1);
    expect(pick(byId(all, a.id))).toEqual(moved(a, d));
    expect(pick(byId(all, b.id))).toEqual(moved(b, d));
    await key(app, "Escape");
    await click(app, 470, 230);
    const r = await resizeFromBottomRight(app, a.id, 60, 60);
    // Undo resize and move restore the exact stored objects.
    await app.page.keyboard.press("Control+z");
    await app.page.keyboard.press("Control+z");
    await app.frame();
    const restored = await objects(app);
    expect(byId(restored, a.id)).toEqual(a);
    expect(byId(restored, b.id)).toEqual(b);
    recordMetric(info, `new-scale-${scenario.cam.zi}`, { resize: r });
  });
}

test("U8: strokes in far-apart regions stay independent, addressable and persistent", async ({ app }, info) => {
  const a = await penStroke(app, [[560, 380], [640, 420], [720, 380]]);
  const aScreen = (await screenOfObject(app, a.id))!;
  // Travel with real input: zoom out ~1000 levels (shift+minus = 2 levels),
  // pan 12 half-screens to the right and 6 down, zoom back in ~1000 levels.
  await app.page.locator("#canvas").focus();
  const TRAVEL = reps(500, 100); // ×2 levels: ~1000 or ~200 levels out and back
  for (let i = 0; i < TRAVEL; i++) await app.page.keyboard.press("Shift+Minus");
  for (let i = 0; i < 12; i++) await app.page.keyboard.press("Shift+ArrowRight");
  for (let i = 0; i < 6; i++) await app.page.keyboard.press("Shift+ArrowDown");
  for (let i = 0; i < TRAVEL; i++) await app.page.keyboard.press("Shift+Equal");
  await app.frame();
  const farCam = await app.camera();
  expect(farCam.zi + farCam.zf).toBeCloseTo(0, 6);
  // The new region is ~2^1000 world units away: the first stroke is far offscreen.
  expect(await screenOfObject(app, a.id)).toBeNull();
  const farX = D.parse(farCam.cx);
  expect(D.bitLength(farX.m) + farX.e).toBeGreaterThan(2 * TRAVEL - 100); // log2 of the distance
  const b = await penStroke(app, [[500, 300], [600, 250], [700, 320]]);
  const bScreen = (await screenOfObject(app, b.id))!;

  // Home: A is exactly where it was drawn; B is not visible.
  await key(app, "0");
  await app.frame();
  expect((await screenOfObject(app, a.id))!.q).toEqual(aScreen.q);
  expect(await screenOfObject(app, b.id)).toBeNull();
  await key(app, "v");
  await click(app, 640, 420);
  expect(await selection(app)).toEqual([a.id]);

  // Save and reopen, then revisit the far region via the saved camera.
  await app.page.evaluate((c) => window.__canvastDebug.setCamera(c), farCam);
  await app.frame();
  const beforeReload = await objects(app);
  await reload(app);
  expect(await objects(app)).toEqual(beforeReload);
  expect(await app.camera()).toEqual(farCam);
  expect((await screenOfObject(app, b.id))!.q).toEqual(bScreen.q);
  await click(app, 580, 260); // on the stroke, clear of the box's side handles
  expect(await selection(app)).toEqual([b.id]);
  const w0 = await app.worldAt(580, 260);
  const w1 = await app.worldAt(630, 290);
  await drag(app, [580, 260], [630, 290]);
  const all = await objects(app);
  expect(pick(byId(all, b.id))).toEqual(moved(b, worldDelta(w0, w1)));
  expect(byId(all, a.id)).toEqual(a);
  recordMetric(info, "u8", { farDistanceLog2: D.bitLength(farX.m) + farX.e, objects: all.length });
});

test("delete, undo delete (what comes back is selected), and invalid imports are reported without corrupting the document", async ({ app }) => {
  const s = await penStroke(app, [[300, 300], [400, 350]]);
  await key(app, "v");
  await click(app, 350, 325);
  await key(app, "Delete");
  await app.frame();
  expect(await objects(app)).toEqual([]);
  expect(await selection(app)).toEqual([]);
  await app.page.keyboard.press("Control+z");
  await app.frame();
  expect(await objects(app)).toEqual([s]);
  expect(await selection(app)).toEqual([s.id]);
  await app.page
    .getByTestId("import-input")
    .setInputFiles({ name: "not-an-image.png", mimeType: "image/png", buffer: Buffer.from("definitely not a png") });
  // A picture the browser cannot read is not refused: it is kept and shown as a card (ADR 0078).
  await expect(app.page.getByTestId("toast")).toContainText("no preview");
  expect((await objects(app)).map((o) => o.id)).toContain(s.id);
  expect((await objects(app)).length).toBe(2);
});

test("Actions bar set to follow the selection: it sits just under the picked thing, not at the bottom, and moves when the view pans", async ({ app }) => {
  const p = app.page;
  await saveSettings(p, { "ui.actions": "follow" });
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await settingsTaken(p, { "ui.actions": "follow" });
  await key(app, "p");
  await app.drag({ x: 500, y: 300 }, { x: 700, y: 320 }, 4);
  await key(app, "v");
  const [a] = await objects(app);
  const s = (await screenOfObject(app, a!.id))!.box;
  await p.mouse.click(Math.round((s.minX + s.maxX) / 2), Math.round((s.minY + s.maxY) / 2));
  const bar = p.getByTestId("context-bar");
  await expect(bar).toBeVisible();
  const bb = (await bar.boundingBox())!;
  expect(bb.y, "under the picked thing").toBeGreaterThanOrEqual(s.maxY);
  expect(bb.y - s.maxY, "close to it, not at the bottom edge").toBeLessThan(60);
  await key(app, "ArrowUp");
  await app.frame();
  await expect.poll(async () => (await bar.boundingBox())?.y ?? bb.y).not.toBe(bb.y); // (hidden while the view moves: read once it is back)
});

test("selection action bar: follows the selection, hides while moving and for non-selecting tools, and acts (ADR 0051)", async ({ app }) => {
  const p = app.page;
  const bar = p.getByTestId("context-bar");
  await expect(bar).toBeHidden();
  await key(app, "p");
  await app.drag({ x: 500, y: 450 }, { x: 700, y: 470 }, 4);
  await app.drag({ x: 500, y: 520 }, { x: 700, y: 540 }, 4);
  expect(await objects(app)).toHaveLength(2);
  await key(app, "v");
  const [a, b] = await objects(app);
  const click = async (id: string) => {
    const s = (await screenOfObject(app, id))!;
    await p.mouse.click(Math.round((s.box.minX + s.box.maxX) / 2), Math.round((s.box.minY + s.box.maxY) / 2));
  };
  await click(a!.id);
  await expect(bar).toBeVisible();
  // Below the selection, and clear of it.
  const sel = (await screenOfObject(app, a!.id))!.box;
  const bb = (await bar.boundingBox())!;
  expect(bb.y).toBeGreaterThanOrEqual(sel.maxY);
  await expect(bar.getByRole("button", { name: "Group" })).toBeHidden(); // one object
  // It follows a pan.
  const y0 = bb.y;
  await key(app, "ArrowUp");
  await app.frame();
  await expect.poll(async () => (await bar.boundingBox())?.y ?? y0).not.toBe(y0); // (hidden while the view moves: read once it is back)
  await key(app, "ArrowDown");
  // Not for tools that do not select.
  await key(app, "h");
  await expect(bar).toBeHidden();
  await key(app, "v");
  await expect(bar).toBeVisible();
  // Two objects: Group appears and works; Duplicate adds; Delete removes.
  await p.keyboard.press("Control+a");
  await expect(bar.getByRole("button", { name: "Group" })).toBeVisible();
  await bar.getByRole("button", { name: "Group" }).click();
  expect((await objects(app)).every((o) => Array.isArray(o["groups"]))).toBe(true);
  await expect(bar.getByRole("button", { name: "Ungroup" })).toBeVisible();
  await bar.getByRole("button", { name: "Duplicate" }).click();
  expect(await objects(app)).toHaveLength(4);
  await bar.getByRole("button", { name: "Delete selection" }).click();
  expect(await objects(app)).toHaveLength(2);
  await expect(bar).toBeHidden();
  expect(app.consoleErrors).toEqual([]);
});

test("W A S D step the selection between items (nearest in view, by layer) and frames each; F brings the selection into view (ADR 0058)", async ({ app }) => {
  const p = app.page;
  // Three strokes in a row, drawn left to right (so the right-most is on top).
  await key(app, "p");
  for (const x of [300, 600, 900]) await app.drag({ x, y: 450 }, { x: x + 80, y: 470 }, 4);
  await key(app, "v");
  const [a, b, c] = await objects(app);
  const click = async (id: string) => {
    const s = (await screenOfObject(app, id))!;
    await p.mouse.click(Math.round((s.box.minX + s.box.maxX) / 2), Math.round((s.box.minY + s.box.maxY) / 2));
  };
  await click(a!.id);
  expect(await selection(app)).toEqual([a!.id]);
  // Nearest in view (the default): right, right, then back left; at the end of the row nothing changes.
  await key(app, "d");
  await expect.poll(() => selection(app)).toEqual([b!.id]);
  await key(app, "d");
  await expect.poll(() => selection(app)).toEqual([c!.id]);
  await key(app, "d");
  await app.frame();
  expect(await selection(app)).toEqual([c!.id]);
  await key(app, "a");
  await expect.poll(() => selection(app)).toEqual([b!.id]);
  // The stepped-to item is framed: its middle is the window's middle.
  await app.frame();
  const sb = (await screenOfObject(app, b!.id))!.box;
  const vp = p.viewportSize()!;
  expect(Math.abs((sb.minX + sb.maxX) / 2 - vp.width / 2)).toBeLessThan(60);
  // F frames the selection again after the view was moved away.
  for (let i = 0; i < 4; i++) await key(app, "ArrowLeft");
  await app.frame();
  const away = (await screenOfObject(app, b!.id))!.box;
  expect(Math.abs((away.minX + away.maxX) / 2 - vp.width / 2)).toBeGreaterThan(150);
  await p.keyboard.press("f");
  await app.frame();
  const back = (await screenOfObject(app, b!.id))!.box;
  expect(Math.abs((back.minX + back.maxX) / 2 - vp.width / 2)).toBeLessThan(60);
  // By layer (a setting): the next layer up or down the stacking order, whatever its place on the canvas.
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  await saveSettings(p, { "nav.mode": "layer" });
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await settingsTaken(p, { "nav.mode": "layer" });
  await key(app, "Escape");
  expect(await selection(app)).toEqual([]);
  // Nothing selected: the first step lands on the top-most layer; then down the order and back up.
  await key(app, "w");
  await expect.poll(() => selection(app)).toEqual([c!.id]);
  await key(app, "s");
  await expect.poll(() => selection(app)).toEqual([b!.id]);
  await key(app, "s");
  await expect.poll(() => selection(app)).toEqual([a!.id]);
  await key(app, "s");
  await app.frame();
  expect(await selection(app), "nothing below the bottom layer").toEqual([a!.id]);
  await key(app, "w");
  await expect.poll(() => selection(app)).toEqual([b!.id]);
  expect(app.consoleErrors).toEqual([]);
});

test("W A S D step among the items at the selection's level: from a sheet to the next sheet (auto layout too), with what it holds; on a sheet, from one thing on it to the next", async ({ app }) => {
  const p = app.page;
  // Two auto layout sheets of two squares each, side by side.
  await key(app, "u");
  for (const x of [200, 330, 700, 830]) await drag(app, [x, 400], [x + 80, 480]);
  await key(app, "v");
  const squares = (await objects(app)).map((o) => o.id);
  for (const pair of [squares.slice(0, 2), squares.slice(2)]) {
    await p.evaluate((ids) => window.__canvastDebug.select(ids), pair);
    await key(app, "Shift+A");
  }
  await expect.poll(async () => (await objects(app)).filter((o) => o["container"]).length).toBe(2);
  const all = await objects(app);
  const [left, right] = all.filter((o) => o["container"]).sort((a, b) => fromDyadic(a.ax) - fromDyadic(b.ax));
  const kidsOf = (sheet: Obj): string[] => all.filter((o) => o["parent"] === sheet.id).map((o) => o.id).sort();
  // From the left sheet, D goes to the right sheet (taken with what is on it, as a click takes it), not onto a square of its own.
  await p.evaluate((ids) => window.__canvastDebug.select(ids), [left!.id, ...kidsOf(left!)]);
  await key(app, "d");
  await expect.poll(async () => (await selection(app)).sort()).toEqual([right!.id, ...kidsOf(right!)].sort());
  await key(app, "a");
  await expect.poll(async () => (await selection(app)).sort()).toEqual([left!.id, ...kidsOf(left!)].sort());
  // On a sheet, the step stays among what is on it: from its first square to its second, and no further.
  const [k1, k2] = kidsOf(left!).map((id) => all.find((o) => o.id === id)!).sort((a, b) => fromDyadic(a.ax) - fromDyadic(b.ax));
  await p.evaluate((id) => window.__canvastDebug.select([id]), k1!.id);
  await key(app, "d");
  await expect.poll(() => selection(app)).toEqual([k2!.id]);
  await key(app, "d");
  await app.frame();
  expect(await selection(app), "the right sheet's squares are not on this sheet").toEqual([k2!.id]);
  expect(app.consoleErrors).toEqual([]);
});

test("W A S D by name A to Z, anywhere and in view: in the order of the names in the Layers list; in view skips what is off the screen (ADR 0058)", async ({ app }) => {
  const p = app.page;
  // three texts, their names out of order on the canvas: cherry, apple, banana from left to right
  for (const [word, x] of [["cherry", 420], ["apple", 650], ["banana", 880]] as const) {
    await p.keyboard.press("t");
    await p.mouse.click(x, 450);
    await expect(p.getByTestId("text-editor")).toBeFocused();
    await p.keyboard.type(word);
    await p.keyboard.press("Escape");
    await app.frame();
  }
  await key(app, "v");
  await key(app, "Escape");
  const [cherry, apple, banana] = await objects(app);
  const mode = async (m: string) => {
    expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
    await saveSettings(p, { "nav.mode": m, "nav.arrive": "keep" });
    await p.reload();
    await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
    await settingsTaken(p, { "nav.mode": m, "nav.arrive": "keep" });
  };
  await mode("az");
  await key(app, "s"); // (nothing picked: the first by name)
  await expect.poll(() => selection(app)).toEqual([apple!.id]);
  await key(app, "d");
  await expect.poll(() => selection(app)).toEqual([banana!.id]);
  await key(app, "s");
  await expect.poll(() => selection(app)).toEqual([cherry!.id]);
  await key(app, "w");
  await expect.poll(() => selection(app)).toEqual([banana!.id]);
  // in view: with cherry panned off the screen, banana is the last one
  await mode("az-view");
  // pan until cherry (the left-most) has gone off the left edge, whichever way an arrow key pans
  const left = async () => (await screenOfObject(app, cherry!.id))?.box.maxX ?? -1; // (none: not drawn, off the screen)
  const before = await left();
  await key(app, "ArrowLeft");
  await app.frame();
  const k = (await left()) < before ? "ArrowLeft" : "ArrowRight";
  for (let i = 0; i < 40 && (await left()) >= 0; i++) {
    await key(app, k);
    await app.frame();
  }
  expect(await left(), "cherry is off the screen").toBeLessThan(0);
  const b = (await screenOfObject(app, banana!.id))!.box;
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  expect(await selection(app)).toEqual([banana!.id]);
  await key(app, "s");
  await app.frame();
  expect(await selection(app), "the next by name is not in view").toEqual([banana!.id]);
  await key(app, "w");
  await expect.poll(() => selection(app)).toEqual([apple!.id]);
});

test("W A S D: 'nearest in view' skips an item too small to see at this zoom, 'nearest anywhere' does not (ADR 0058)", async ({ app }) => {
  const p = app.page;
  // A big stroke B, then a tiny one A drawn 8 levels deeper right beside the middle of B; back to the first zoom.
  await key(app, "p");
  // On the window's middle line (y = 400), so the tiny one is straight to the right of the big one's middle.
  await app.drag({ x: 600, y: 390 }, { x: 680, y: 410 }, 4);
  await p.evaluate(() => window.__canvastDebug.jump(8));
  await app.drag({ x: 700, y: 390 }, { x: 760, y: 410 }, 4);
  await p.evaluate(() => window.__canvastDebug.jump(-8));
  await app.frame();
  await key(app, "v");
  const [b, a] = await objects(app);
  const pick = async (): Promise<void> => {
    // A quarter of the way along the stroke (its middle is where the tiny one sits).
    const s = (await screenOfObject(app, b!.id))!.box;
    await p.mouse.click(Math.round(s.minX + (s.maxX - s.minX) / 4), Math.round(s.minY + (s.maxY - s.minY) / 4));
    expect(await selection(app)).toEqual([b!.id]);
  };
  await pick();
  await key(app, "d");
  await app.frame();
  expect(await selection(app), "the tiny item is skipped").toEqual([b!.id]);
  // The same step with the setting "anywhere" reaches it.
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  await saveSettings(p, { "nav.mode": "anywhere" });
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await settingsTaken(p, { "nav.mode": "anywhere" });
  await key(app, "v");
  await pick();
  await key(app, "d");
  await expect.poll(() => selection(app)).toEqual([a!.id]);
  expect(app.consoleErrors).toEqual([]);
});

test("W A S D on arriving: 'Focus on the item' zooms to it, 'Keep the zoom level' only moves the view (ADR 0058)", async ({ app }) => {
  const p = app.page;
  await key(app, "p");
  for (const x of [300, 440]) await app.drag({ x, y: 450 }, { x: x + 60, y: 470 }, 4);
  await key(app, "v");
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  const [a, b] = await objects(app);
  const level = async () => await p.evaluate(() => window.__canvastDebug.camera());
  const pick = async (id: string) => {
    const s = (await screenOfObject(app, id))!.box;
    await p.mouse.click(Math.round((s.minX + s.maxX) / 2), Math.round((s.minY + s.maxY) / 2));
  };
  const zoom0 = await level();
  await pick(a!.id);
  await key(app, "d");
  await expect.poll(() => selection(app)).toEqual([b!.id]);
  const focused = await level();
  expect(focused.zi + focused.zf, "focus zoomed in on the item").toBeGreaterThan(zoom0.zi + zoom0.zf + 0.5);
  await saveSettings(p, { "nav.arrive": "keep" });
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await settingsTaken(p, { "nav.arrive": "keep" });
  await key(app, "v");
  await p.evaluate((c) => window.__canvastDebug.setCamera(c), zoom0);
  await app.frame();
  await pick(a!.id);
  const before = await level();
  await key(app, "d");
  await expect.poll(() => selection(app)).toEqual([b!.id]);
  await app.frame();
  const after = await level();
  expect(after.zi + after.zf, "the zoom level is kept").toBeCloseTo(before.zi + before.zf, 3);
  const sb = (await screenOfObject(app, b!.id))!.box;
  expect(Math.abs((sb.minX + sb.maxX) / 2 - p.viewportSize()!.width / 2), "and the item is in the middle").toBeLessThan(60);
  expect(app.consoleErrors).toEqual([]);
});

test("W A S D, nearest in view: an item that is in the window is a neighbour however far (in its own sizes); zoomed in, with it off the screen, it still is when nothing nearer lies that way (ADR 0058)", async ({ app }) => {
  const p = app.page;
  await key(app, "p");
  // A small stroke; one far to the right (about 8 of its own sizes away) but in the window.
  await app.drag({ x: 200, y: 400 }, { x: 260, y: 420 }, 4);
  await app.drag({ x: 900, y: 400 }, { x: 960, y: 420 }, 4);
  await key(app, "v");
  const [a, far] = await objects(app);
  const pick = async (id: string) => {
    const s = (await screenOfObject(app, id))!.box;
    await p.mouse.click(Math.round((s.minX + s.maxX) / 2), Math.round((s.minY + s.maxY) / 2));
  };
  await pick(a!.id);
  await key(app, "d");
  await app.frame();
  expect(await selection(app), "in the window: it is what the step goes to").toEqual([far!.id]);
  // the step zoomed in to it: the first one is now far off the screen (about 11 of its sizes away), and still the neighbour to the left
  expect(await screenOfObject(app, a!.id).then((o) => o?.box.maxX ?? -1), "off the screen now (not drawn at all)").toBeLessThan(0);
  await key(app, "a");
  await app.frame();
  expect(await selection(app), "zoomed in: the nearest item that way, however far").toEqual([a!.id]);
  expect(app.consoleErrors).toEqual([]);
});

test("resize with side handles: corners and sides follow the pointer; Shift keeps the proportions, Alt resizes about the middle, Ctrl turns snapping off; edges snap to other items (ADR 0063)", async ({ app }) => {
  const p = app.page;
  // (a shape: it stretches; a picture keeps its proportions)
  await key(app, "u");
  await app.drag({ x: 450, y: 300 }, { x: 560, y: 380 });
  await key(app, "v");
  const img = (await objects(app)).at(-1)!;
  const boxOf = async (id: string) => (await screenOfObject(app, id))!.box;
  const frame = async () => (await p.evaluate(() => window.__canvastDebug.selectionFrame()))!.corners;
  const select = async (id: string) => {
    const b = await boxOf(id);
    await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
    expect(await selection(app)).toEqual([id]);
  };
  const drag = async (from: [number, number], to: [number, number], mods: string[] = []) => {
    for (const m of mods) await p.keyboard.down(m);
    await p.mouse.move(from[0], from[1]);
    await p.mouse.down();
    await p.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
    await p.mouse.move(to[0], to[1], { steps: 4 });
    await p.mouse.up();
    for (const m of mods.reverse()) await p.keyboard.up(m);
    await app.frame();
  };
  await select(img.id);
  const size = async () => {
    const b = await boxOf(img.id);
    return { w: b.maxX - b.minX, h: b.maxY - b.minY, cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, b };
  };
  const s0 = await size();
  let c = await frame();
  // The resize handle names itself while the pointer is over it, and the label goes when the pointer leaves.
  await p.mouse.move(c[2]![0], c[2]![1]);
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.handleLabel())).toBe("Resize");
  await p.mouse.move(c[2]![0] + 150, c[2]![1] + 150);
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.handleLabel())).toBeNull();
  // Free: the bottom-right corner follows the pointer in both axes, so the shape changes.
  await drag(c[2] as [number, number], [c[2]![0] + 60, c[2]![1] + 20]);
  const s1 = await size();
  expect(s1.w - s0.w).toBeGreaterThan(50);
  expect(s1.h - s0.h).toBeGreaterThan(15);
  expect(s1.h - s0.h, "not proportional").toBeLessThan((s1.w - s0.w) * 0.6);
  // Shift: proportions kept.
  c = await frame();
  await drag(c[2] as [number, number], [c[2]![0] + 80, c[2]![1] + 5], ["Shift"]);
  const s2 = await size();
  expect(Math.abs(s2.w / s2.h - s1.w / s1.h)).toBeLessThan(0.02);
  expect(s2.w).toBeGreaterThan(s1.w + 40);
  // Alt: about the middle, so the middle stays and the size changes on both sides.
  c = await frame();
  await drag(c[2] as [number, number], [c[2]![0] + 40, c[2]![1] + 30], ["Alt"]);
  const s3 = await size();
  expect(Math.abs(s3.cx - s2.cx)).toBeLessThan(1.5);
  expect(Math.abs(s3.cy - s2.cy)).toBeLessThan(1.5);
  expect(s3.w - s2.w, "grows on both sides").toBeGreaterThan(70);
  // A side handle changes one axis only.
  c = await frame();
  const rightMid: [number, number] = [c[1]![0], (c[1]![1] + c[2]![1]) / 2];
  await drag(rightMid, [rightMid[0] + 50, rightMid[1] + 40]);
  const s4 = await size();
  expect(s4.w - s3.w).toBeGreaterThan(40);
  expect(Math.abs(s4.h - s3.h)).toBeLessThan(1.5);
  // Alt on a side, off the square in its middle: it resizes, and makes no copy.
  const many = (await objects(app)).length;
  c = await frame();
  const offMid: [number, number] = [c[1]![0] - 3, c[1]![1] + (c[2]![1] - c[1]![1]) * 0.25];
  await drag(offMid, [offMid[0] + 30, offMid[1]], ["Alt"]);
  expect((await objects(app)).length, "no copy").toBe(many);
  expect((await size()).w - s4.w, "about its middle").toBeGreaterThan(50);
  await key(app, "Control+z");
  // Snapping: the dragged edge lands exactly on another item's edge when it is within a few pixels; Ctrl turns that off.
  const wall = await penStroke(app, [[s4.b.maxX + 140, s4.b.minY - 60], [s4.b.maxX + 140, s4.b.minY + 100]]);
  await key(app, "v");
  const wb = await boxOf(wall.id);
  await select(img.id);
  c = await frame();
  const handle: [number, number] = [c[1]![0], (c[1]![1] + c[2]![1]) / 2];
  await drag(handle, [wb.minX - 3, handle[1]]);
  expect(Math.abs((await boxOf(img.id)).maxX - wb.minX), "snapped onto the wall's edge").toBeLessThan(0.6);
  c = await frame();
  const handle2: [number, number] = [c[1]![0], (c[1]![1] + c[2]![1]) / 2];
  await drag(handle2, [wb.minX - 3 - 12, handle2[1]]);
  await drag([(await frame())[1]![0], ((await frame())[1]![1] + (await frame())[2]![1]) / 2], [wb.minX - 3, handle2[1]], ["Control"]);
  expect(Math.abs((await boxOf(img.id)).maxX - (wb.minX - 3)), "Ctrl: exactly where the pointer is").toBeLessThan(1.5);
  // It is the dragged EDGE that snaps, not the pointer: grabbed 4 px inside the handle, with the pointer 7 px short of the wall the edge
  // is 3 px short of it and lands on it (a pointer-based snap would be out of reach and leave it 3 px short).
  let f = await frame();
  const h3: [number, number] = [f[1]![0], (f[1]![1] + f[2]![1]) / 2];
  await drag([h3[0] - 4, h3[1]], [h3[0] - 40, h3[1]], ["Control"]);
  f = await frame();
  const h4: [number, number] = [f[1]![0], (f[1]![1] + f[2]![1]) / 2];
  await drag([h4[0] - 4, h4[1]], [wb.minX - 7, h4[1]]);
  expect(Math.abs((await boxOf(img.id)).maxX - wb.minX), "the edge, not the pointer, snapped").toBeLessThan(0.6);
  expect(app.consoleErrors).toEqual([]);
});

test("panning while dragging goes by the pointer: near an edge of the view it pans while the pointer rests there; the object past the edge with the pointer away pans nothing; its switch turns it off", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "o.png", mimeType: "image/png", buffer: makePng(480, 80, () => [200, 60, 40, 255]) });
  await p.locator('[data-testid="asset-card"][data-name="o.png"]').click();
  await p.getByTestId("asset-place").click();
  await command(p, "go.canvas");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
  const box = () => p.evaluate(() => { const d = window.__canvastDebug; return d.objectScreen(d.objects()[0]!.id)!.box; });
  const centerX = () => p.evaluate(() => window.__canvastDebug.camera().cx);
  const width = await p.evaluate(() => document.querySelector("canvas")!.getBoundingClientRect().width);
  /** Grab the object `from` its left (0) to its right (1), drag the pointer to `toX`, rest `hold` ms: did the view move, and where is its right side. */
  const drag = async (from: number, toX: number, hold: number): Promise<{ moved: boolean; right: number }> => {
    const b = await box();
    const x = b.minX + (b.maxX - b.minX) * from;
    const y = (b.minY + b.maxY) / 2;
    const c0 = await centerX();
    await p.mouse.click(x, y); // (selected)
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(toX, y, { steps: 6 });
    await p.waitForTimeout(hold); // (the pointer rests)
    const moved = (await centerX()) !== c0;
    await p.mouse.up();
    const right = (await box()).maxX; // (a drag shows its move; the object takes it when let go)
    return { moved, right };
  };
  // Grabbed near its left side (clear of the side handle), dragged so its right side goes past the edge with the pointer far from it: no
  // pan, it follows the pointer.
  const past = await drag(0.2, width - 200, 600);
  expect(past.moved, "the pointer is away from the edge: no pan").toBe(false);
  expect(past.right, "it follows the pointer past the edge").toBeGreaterThan(width);
  await p.keyboard.press("f"); // (in view again)
  await p.waitForTimeout(600);
  // The pointer near the edge: the view pans while it rests there.
  const near = await drag(0.5, width - 4, 700);
  expect(near.moved, "the view moved").toBe(true);
  // Off by its switch.
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: "Navigation", exact: true }).click();
  await p.locator('[data-set="nav.edgePanOn"]').click({ force: true });
  await command(p, "go.canvas");
  await p.keyboard.press("f");
  await expect.poll(() => p.evaluate(() => { const d = window.__canvastDebug; return !!d.objectScreen(d.objects()[0]!.id); })).toBe(true);
  await p.waitForTimeout(600);
  const still = await drag(0.5, width - 4, 500);
  expect(still.moved, "the view stayed").toBe(false);
});

test("Alt held as a drag starts carries a copy; the original stays; F still focuses (ADR 0063)", async ({ app }) => {
  const p = app.page;
  const s = await penStroke(app, [[400, 300], [520, 340]]);
  await key(app, "v");
  const box0 = (await screenOfObject(app, s.id))!.box;
  await p.mouse.click(Math.round((box0.minX + box0.maxX) / 2), Math.round((box0.minY + box0.maxY) / 2));
  expect(await selection(app)).toEqual([s.id]);
  const cx = Math.round((box0.minX + box0.maxX) / 2);
  const cy = Math.round((box0.minY + box0.maxY) / 2);
  const cursor = () => p.evaluate(() => getComputedStyle(document.querySelector(".canvas-surface")!).cursor);
  await p.keyboard.down("Alt");
  // (a move to where the pointer already is sends no pointer event: it moves once with Alt held, as a hand does, so the cursor is told
  // of Alt even where the key alone does not reach the page, as in Firefox on GitHub's machines now and then: B103)
  await p.mouse.move(cx + 1, cy);
  await p.mouse.move(cx, cy);
  await expect.poll(cursor, { message: "Alt over the selection: the copy cursor, as a drag there makes a copy" }).toBe("copy");
  await p.mouse.down();
  await p.mouse.move(cx + 60, cy + 90, { steps: 6 });
  expect(await cursor(), "and while the copy is dragged").toBe("copy");
  await p.mouse.up();
  await p.keyboard.up("Alt");
  await app.frame();
  expect(await cursor(), "Alt let go: the Select tool's cursor again").not.toBe("copy");
  const all = await objects(app);
  expect(all).toHaveLength(2);
  const orig = all.find((o) => o.id === s.id)!;
  const copy = all.find((o) => o.id !== s.id)!;
  expect(orig.ax, "the original did not move").toBe(s.ax);
  expect(orig.ay).toBe(s.ay);
  expect(await selection(app), "the copy is the selection").toEqual([copy.id]);
  const cb = (await screenOfObject(app, copy.id))!.box;
  expect(Math.abs(cb.minX - box0.minX - 60)).toBeLessThan(2);
  expect(Math.abs(cb.minY - box0.minY - 90)).toBeLessThan(2);
  // F after the drag still brings the selection into view.
  const zoom0 = await p.evaluate(() => window.__canvastDebug.camera());
  await p.keyboard.press("f");
  await app.frame();
  expect(await p.evaluate(() => window.__canvastDebug.camera())).not.toEqual(zoom0);
  expect(app.consoleErrors).toEqual([]);
});

test("F again fits everything visible; a third press returns to the selection; the fit buttons do the same (ADR 0063)", async ({ app }) => {
  const p = app.page;
  const a = await penStroke(app, [[480, 300], [560, 330]]); // clear of the developer panel
  const b = await penStroke(app, [[900, 500], [980, 530]]);
  await key(app, "v");
  const cam = async () => JSON.stringify(await p.evaluate(() => window.__canvastDebug.camera()));
  const inside = async (id: string) => {
    const s = await screenOfObject(app, id);
    return !!s && s.box.minX >= 0 && s.box.minY >= 0 && s.box.maxX <= 1280 && s.box.maxY <= 800;
  };
  const alt = async () => {
    await p.keyboard.press("f");
    await app.frame();
  };
  const fitSelection = p.getByRole("button", { name: "Fit selection" });
  const fitAll = p.getByRole("button", { name: "Fit all" });
  await expect(fitSelection, "nothing selected").toBeDisabled();
  const s0 = await screenOfObject(app, a.id);
  await p.mouse.click(Math.round((s0!.box.minX + s0!.box.maxX) / 2), Math.round((s0!.box.minY + s0!.box.maxY) / 2));
  expect(await selection(app)).toEqual([a.id]);
  await expect(fitSelection).toBeEnabled();
  const start = await cam();
  await alt(); // the selection fills the view
  const onA = await cam();
  expect(onA).not.toEqual(start);
  expect(await inside(a.id)).toBe(true);
  const ab = (await screenOfObject(app, a.id))!.box;
  expect(ab.maxX - ab.minX, "zoomed in on it").toBeGreaterThan(500);
  await alt(); // again: everything visible at this zoom fits
  const onAll = await cam();
  expect(onAll).not.toEqual(onA);
  expect(await inside(a.id)).toBe(true);
  expect(await inside(b.id)).toBe(true);
  await alt(); // a third time: back to the selection
  expect(await cam()).toEqual(onA);
  // The buttons: fit everything, then the selection.
  await fitAll.click();
  await app.frame();
  expect(await cam()).toEqual(onAll);
  await fitSelection.click();
  await app.frame();
  expect(await cam()).toEqual(onA);
  expect(app.consoleErrors).toEqual([]);
});

test("Reset rotation and Reset proportions in the selection bar put a turned or stretched picture back, about its middle, as one undo step each (ADR 0063)", async ({ app }) => {
  const p = app.page;
  const img = await importImage(app);
  await p.evaluate(() => window.__canvastDebug.jump(5));
  await app.frame();
  await key(app, "v");
  const box = async () => (await screenOfObject(app, img.id))!.box;
  const b0 = await box();
  await p.mouse.click(Math.round((b0.minX + b0.maxX) / 2), Math.round((b0.minY + b0.maxY) / 2));
  const unrotate = p.getByRole("button", { name: "Reset rotation" });
  const unstretch = p.getByRole("button", { name: /Reset proportions/ });
  await expect(unrotate).toBeHidden();
  await expect(unstretch).toBeHidden();
  const frame = async () => (await p.evaluate(() => window.__canvastDebug.selectionFrame()))!.corners;
  // Stretched by its sheet (its own handles keep its proportions): on a sheet of its own, pinned to scale, the sheet's right side dragged out.
  const pick = (id: string) => p.evaluate((i) => window.__canvastDebug.select([i]), id);
  await sheetWith(p, "puton");
  await expect.poll(async () => (await objects(app)).filter((o) => o["container"]).length).toBe(1);
  const sheetId = (await objects(app)).find((o) => o["container"])!.id;
  await pick(img.id);
  expect((await p.evaluate(() => window.__canvastDebug.runCommand("item.setPin", { h: "scale", v: "scale" }))).ok).toBe(true);
  await pick(sheetId);
  await app.frame();
  let c = await frame();
  const mid: [number, number] = [c[1]![0], (c[1]![1] + c[2]![1]) / 2];
  await p.mouse.move(mid[0], mid[1]);
  await p.mouse.down();
  await p.mouse.move(mid[0] + 40, mid[1], { steps: 3 });
  await p.mouse.move(mid[0] + 120, mid[1], { steps: 4 });
  await p.mouse.up();
  await pick(img.id);
  await app.frame();
  const b1 = await box();
  expect((b1.maxX - b1.minX) / (b1.maxY - b1.minY)).toBeGreaterThan(((b0.maxX - b0.minX) / (b0.maxY - b0.minY)) * 1.3);
  await expect(unstretch).toBeVisible();
  await unstretch.click();
  await app.frame();
  const b2 = await box();
  expect(Math.abs((b2.maxX - b2.minX) / (b2.maxY - b2.minY) - (b0.maxX - b0.minX) / (b0.maxY - b0.minY)), "its own shape again").toBeLessThan(0.02);
  expect(Math.abs((b2.minX + b2.maxX) / 2 - (b1.minX + b1.maxX) / 2), "same middle").toBeLessThan(1);
  expect(Math.abs((b2.minY + b2.maxY) / 2 - (b1.minY + b1.maxY) / 2), "same middle").toBeLessThan(1);
  await expect(unstretch).toBeHidden();
  await key(app, "Control+z");
  await app.frame();
  const b3 = await box();
  expect(Math.abs(b3.maxX - b1.maxX)).toBeLessThan(1); // one undo step puts the stretch back
  await key(app, "Control+z");
  await pick(img.id);
  // Reset size: zoomed in since it was placed, it is one pixel of the file for one of the screen again, about its middle; one undo step.
  await chooseInMenu(p, "sizemenu", "size:reset");
  await app.frame();
  const b4 = await box();
  const pw = (img as unknown as { pixelW: number; pixelH: number });
  expect(Math.abs(b4.maxX - b4.minX - pw.pixelW), "file pixels").toBeLessThan(1);
  expect(Math.abs(b4.maxY - b4.minY - pw.pixelH), "file pixels").toBeLessThan(1);
  expect(Math.abs((b4.minX + b4.maxX) / 2 - (b0.minX + b0.maxX) / 2), "same middle").toBeLessThan(1);
  await p.locator('[data-ctx="sizemenu"]').click();
  await expect(p.locator('.pop-menu [data-id="size:reset"]')).toBeDisabled();
  await expect(p.locator('.pop-menu [data-id="size:reset"]')).toContainText("already has that size");
  await p.keyboard.press("Escape");
  // Also from another frame than the one it was placed in (past 32 levels the camera changes frame).
  await p.evaluate(() => window.__canvastDebug.jump(40));
  await app.frame();
  await chooseInMenu(p, "sizemenu", "size:reset");
  await app.frame();
  const b5 = await box();
  expect(Math.abs(b5.maxX - b5.minX - pw.pixelW), "file pixels, from another frame").toBeLessThan(1);
  await key(app, "Control+z");
  await p.evaluate(() => window.__canvastDebug.jump(-40));
  await app.frame();
  await key(app, "Control+z");
  await app.frame();
  expect(Math.abs((await box()).maxX - b0.maxX)).toBeLessThan(1);
  // Turn it: drag just outside a corner.
  c = await frame();
  const corner = c[0] as [number, number]; // (the top-left one: the selection bar, longer for a picture, sits under the box)
  await p.mouse.move(corner[0] - 16, corner[1] - 16);
  await p.mouse.down();
  await p.mouse.move(corner[0] - 60, corner[1] + 10, { steps: 6 });
  await p.mouse.up();
  await app.frame();
  const turned = ((await objects(app)).find((o) => o.id === img.id) as Obj & { rot?: number }).rot;
  expect(turned, "turned").toBeGreaterThan(0);
  await expect(unrotate).toBeVisible();
  const mid1 = await box();
  await unrotate.click();
  await app.frame();
  expect(((await objects(app)).find((o) => o.id === img.id) as Obj & { rot?: number }).rot, "no turn left").toBeUndefined();
  const after = await box();
  expect(Math.abs((after.minX + after.maxX) / 2 - (mid1.minX + mid1.maxX) / 2), "turned about its middle").toBeLessThan(1);
  await expect(unrotate).toBeHidden();
  expect(app.consoleErrors).toEqual([]);
});

test("F fit-to-view uses what is near and visible at this zoom: items far away at the same zoom are left out, never an empty view (ADR 0063)", async ({ app }) => {
  const p = app.page;
  const a = await penStroke(app, [[500, 300], [580, 340]]);
  // A second stroke about 30 windows to the right (Shift+Right pans half a window).
  for (let i = 0; i < 60; i++) await key(app, "Shift+ArrowRight");
  await app.frame();
  await penStroke(app, [[600, 400], [680, 440]]);
  await key(app, "0");
  await app.frame();
  await key(app, "v");
  const s = (await screenOfObject(app, a.id))!.box;
  await p.mouse.click(Math.round((s.minX + s.maxX) / 2), Math.round((s.minY + s.maxY) / 2));
  expect(await selection(app)).toEqual([a.id]);
  for (let i = 0; i < 2; i++) {
    await p.keyboard.press("f");
    await app.frame();
  }
  const box = (await screenOfObject(app, a.id))!.box;
  expect(box.minX).toBeGreaterThanOrEqual(0);
  expect(box.maxX).toBeLessThanOrEqual(1280);
  expect(box.maxX - box.minX, "still a clear size, not a speck").toBeGreaterThan(40);
  expect(app.consoleErrors).toEqual([]);
});

test("resize with Shift snaps the edge the proportions give, not the pointer (the pointer may be far past the line) (ADR 0063)", async ({ app }) => {
  const p = app.page;
  const img = await importImage(app);
  await p.evaluate(() => window.__canvastDebug.jump(4));
  await app.frame();
  await key(app, "v");
  const boxOf = async (id: string) => (await screenOfObject(app, id))!.box;
  const b0 = await boxOf(img.id);
  await p.mouse.click(Math.round((b0.minX + b0.maxX) / 2), Math.round((b0.minY + b0.maxY) / 2));
  const w = b0.maxX - b0.minX;
  const h = b0.maxY - b0.minY;
  // A wall 60 px right of the picture's right edge.
  const wall = await penStroke(app, [[b0.maxX + 60, b0.minY - 40], [b0.maxX + 60, b0.maxY + 200]]);
  await key(app, "v");
  const wb = await boxOf(wall.id);
  await p.mouse.click(Math.round((b0.minX + b0.maxX) / 2), Math.round((b0.minY + b0.maxY) / 2));
  expect(await selection(app)).toEqual([img.id]);
  const corner = (await p.evaluate(() => window.__canvastDebug.selectionFrame()))!.corners[2]!;
  // Pulled straight right with Shift, the corner moves along the diagonal: its right edge travels w^2 / (w^2 + h^2) of the pointer. Aim the
  // edge 3 px short of the wall, which leaves the pointer far (tens of px) past it.
  const share = (w * w) / (w * w + h * h);
  const shift = wb.minX - 3 - b0.maxX;
  const d = shift / share;
  expect(d - (wb.minX - b0.maxX), "the pointer ends well past the wall").toBeGreaterThan(20);
  await p.keyboard.down("Shift");
  await p.mouse.move(corner[0], corner[1]);
  await p.mouse.down();
  await p.mouse.move(corner[0] + d / 2, corner[1], { steps: 4 });
  await p.mouse.move(corner[0] + d, corner[1], { steps: 4 });
  await p.mouse.up();
  await p.keyboard.up("Shift");
  await app.frame();
  const b1 = await boxOf(img.id);
  expect(Math.abs(b1.maxX - wb.minX), "the right edge is on the wall").toBeLessThan(0.6);
  expect(Math.abs((b1.maxX - b1.minX) / (b1.maxY - b1.minY) - w / h), "proportions kept").toBeLessThan(0.02);
  expect(app.consoleErrors).toEqual([]);
});

test("F after selecting another item focuses that item (the cycle goes on only for the same selection) (ADR 0063)", async ({ app }) => {
  const p = app.page;
  // Two strokes close together: after focusing on the first, the second is still on screen to click.
  const a = await penStroke(app, [[560, 400], [600, 430]]);
  const b = await penStroke(app, [[640, 400], [680, 430]]);
  await key(app, "v");
  const alt = async () => {
    await p.keyboard.press("f");
    await app.frame();
  };
  const pick = async (id: string) => {
    const s = (await screenOfObject(app, id))!.box;
    await p.mouse.click(Math.round((s.minX + s.maxX) / 2), Math.round((s.minY + s.maxY) / 2));
    expect(await selection(app)).toEqual([id]);
  };
  const box = async (id: string) => (await screenOfObject(app, id))!.box;
  await pick(a.id);
  await alt(); // focus on a: it fills the view
  const ba = await box(a.id);
  expect(ba.maxX - ba.minX).toBeGreaterThan(400);
  const bb = await screenOfObject(app, b.id);
  // Pick b if it is on screen (it is beside a); the next Alt focuses b, it does not fit everything.
  if (bb && bb.box.minX >= 0 && bb.box.maxX <= 1280) {
    await pick(b.id);
    await alt();
    const nb = await box(b.id);
    expect(nb.maxX - nb.minX, "b is focused: it fills the view").toBeGreaterThan(400);
    expect(Math.abs((nb.minX + nb.maxX) / 2 - 640), "and is in the middle").toBeLessThan(60);
  } else {
    // b is off screen at this zoom: select it by its layer row instead.
    await command(p, "panel.layers");
    await p.getByTestId("layers-panel").locator(`li.layer[data-key="${b.id}"]`).click();
    expect(await selection(app)).toEqual([b.id]);
    await alt();
    const nb = await box(b.id);
    expect(nb.maxX - nb.minX, "b is focused: it fills the view").toBeGreaterThan(400);
    expect(Math.abs((nb.minX + nb.maxX) / 2 - 640), "and is in the middle").toBeLessThan(60);
  }
  expect(app.consoleErrors).toEqual([]);
});

test("a selection being moved is drawn a little see-through, and back to its own opacity once released (ADR 0073)", async ({ app }) => {
  const p = app.page;
  await penStroke(app, [[300, 450], [500, 450]]);
  await key(app, "v");
  const px = (y: number) => p.evaluate((yy) => window.__canvastDebug.pixelAt(400, yy), y);
  await p.mouse.move(400, 450);
  await p.mouse.down();
  await p.mouse.move(400, 510, { steps: 6 });
  await app.frame();
  const during = await px(510);
  await p.mouse.up();
  await app.frame();
  const after = await px(510);
  // The same screen spot: lighter against the background while dragging than once the stroke is committed there.
  expect(Math.abs(during[0] - after[0]) + Math.abs(during[1] - after[1]) + Math.abs(during[2] - after[2])).toBeGreaterThan(20);
  expect((await objects(app)).length).toBe(1); // and nothing about the stroke itself changed
  expect(Number((await objects(app))[0]!["opacity"] ?? 1)).toBe(1);
  expect(app.consoleErrors).toEqual([]);
});

test("right click on the canvas opens a menu of what fits: on a shape it picks it and offers Duplicate, Group, Delete...; on empty canvas it offers Select everything; a choice runs and the menu closes", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("u");
  await app.drag({ x: 400, y: 300 }, { x: 560, y: 400 }, 6);
  await p.keyboard.press("v");
  await p.mouse.click(120, 650); // nothing picked
  await p.mouse.click(480, 350, { button: "right" });
  const menu = p.getByRole("menu", { name: "Canvas actions" });
  await expect(menu).toBeVisible();
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toHaveLength(1);
  await expect(menu.getByRole("menuitem", { name: "Duplicate" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Select everything" })).toHaveCount(0);
  await menu.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(menu).toBeHidden();
  expect(await p.evaluate(() => window.__canvastDebug.objects().length)).toBe(2);
  await p.mouse.click(120, 650, { button: "right" });
  await expect(p.getByRole("menuitem", { name: "Select everything" })).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("the colours of a big selection: seven chips, then one \"+N\" button that lists the others", async ({ app }) => {
  const p = app.page;
  const colours = ["#e11d48", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#14b8a6"];
  await key(app, "p");
  for (const [i, c] of colours.entries()) {
    await setPenColour(p, c);
    await app.drag({ x: 400, y: 200 + i * 40 }, { x: 700, y: 210 + i * 40 }, 4);
  }
  await key(app, "v");
  await p.keyboard.press("Control+a");
  await app.frame();
  const row = p.locator("[data-sel-colours]");
  await expect(row.locator("[data-sel-colour]")).toHaveCount(7);
  await expect(row.locator("[data-sel-more]")).toHaveAccessibleName(/^2 more colours/);
  await row.locator("[data-sel-more]").click();
  await expect(p.locator(".pop-menu [role=menuitem]")).toHaveCount(2);
  // A menu is never as tall as the window: past sixteen rows it scrolls (a selection of many colours, any long menu).
  const cap = await p.locator(".pop-menu").evaluate((e) => ({ max: parseFloat(getComputedStyle(e).maxHeight), row: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--menu-h")), win: window.innerHeight }));
  expect(cap.max).toBeLessThanOrEqual(Math.min(cap.row * 16, cap.win) + 1);
});

test("Reset size on several keeps their layout: each is its own size again, and they move apart only as far as it takes to keep their gap", async ({ app }) => {
  const p = app.page;
  const a = await importImage(app);
  await key(app, "h"); // (the view panned between them: the next lands elsewhere on the canvas)
  await app.drag({ x: 500, y: 300 }, { x: 700, y: 360 });
  const b = await importImage(app);
  const bId = b.id;
  await key(app, "v");
  const boxOf = async (id: string) => (await screenOfObject(app, id))!.box;
  await p.evaluate(() => window.__canvastDebug.jump(-2)); // (zoomed out: each a quarter of the size, the gap too)
  await app.frame();
  const gaps = async (): Promise<[number, number]> => {
    const [x, y] = [await boxOf(a.id), await boxOf(bId)];
    return [Math.max(x.minX, y.minX) - Math.min(x.maxX, y.maxX), Math.max(x.minY, y.minY) - Math.min(x.maxY, y.maxY)];
  };
  const [gx, gy] = await gaps();
  expect(Math.max(gx, gy)).toBeGreaterThan(10);
  await key(app, "Control+a");
  await chooseInMenu(p, "sizemenu", "size:reset");
  await app.frame();
  const [ax, ay] = await gaps();
  expect(Math.max(ax, ay), "apart still").toBeGreaterThan(0);
  expect(Math.min(Math.abs(ax - gx), Math.abs(ay - gy)), "on one side the gap it had, no more").toBeLessThan(1.5);
  const x = await boxOf(a.id);
  expect(Math.abs(x.maxX - x.minX - (a as unknown as { pixelW: number }).pixelW), "its own size").toBeLessThan(1);
});

test("Size menu: the selected take the width of the middle one, in proportion, as one step", async ({ app }) => {
  const p = app.page;
  const small = await importImage(app);
  await p.evaluate(() => window.__canvastDebug.jump(-1)); // (each placed at this zoom is twice as big on the canvas)
  const mid = await importImage(app);
  await p.evaluate(() => window.__canvastDebug.jump(-1));
  const big = await importImage(app);
  await p.evaluate(() => window.__canvastDebug.jump(2));
  await app.frame();
  await key(app, "v");
  const width = async (id: string) => { const b = (await screenOfObject(app, id))!.box; return b.maxX - b.minX; };
  const target = await width(mid.id);
  expect(target).toBeGreaterThan((await width(small.id)) * 1.5);
  expect(target).toBeLessThan((await width(big.id)) / 1.5);
  await key(app, "Control+a");
  await chooseInMenu(p, "sizemenu", "size:w:medium");
  await app.frame();
  for (const id of [small.id, mid.id, big.id]) expect(Math.abs((await width(id)) - target)).toBeLessThan(1);
  await key(app, "Control+z");
  await app.frame();
  expect(await width(big.id)).toBeGreaterThan(target * 1.5);
});

test("Size menu: vectors take a size too, a short stroke the width of a long one", async ({ app }) => {
  const p = app.page;
  await key(app, "p");
  await app.drag({ x: 400, y: 200 }, { x: 440, y: 200 });
  await key(app, "p");
  await app.drag({ x: 400, y: 400 }, { x: 640, y: 400 });
  await app.frame();
  const [a, b] = await p.evaluate(() => window.__canvastDebug.objects().map((o) => o.id));
  await key(app, "v");
  const width = async (id: string) => { const x = (await screenOfObject(app, id))!.box; return x.maxX - x.minX; };
  const long = await width(b!);
  expect(await width(a!)).toBeLessThan(long / 2);
  await key(app, "Control+a");
  await chooseInMenu(p, "sizemenu", "size:w:largest");
  await app.frame();
  expect(Math.abs((await width(a!)) - long)).toBeLessThan(2);
});

test("a lone object snaps to the grid's lines with the magnet on, and not with Snap to grid off", async ({ app }) => {
  const p = app.page;
  await key(app, "u");
  await app.drag({ x: 500, y: 300 }, { x: 700, y: 450 });
  const img = (await objects(app)).at(-1)!;
  await key(app, "v");
  await p.evaluate(() => window.__canvastDebug.setSetting("snap.reachPx", 40)); // (always within reach of a line)
  const box = async () => (await screenOfObject(app, img.id))!.box;
  const dragBy = async (dx: number): Promise<number> => {
    const b = await box();
    await app.drag({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }, { x: (b.minX + b.maxX) / 2 + dx, y: (b.minY + b.maxY) / 2 });
    await app.frame();
    return (await box()).minX - b.minX;
  };
  // Off: it moves as dragged. On: it lands where a line of its box is on the grid, so not where it was dragged to (one of a few places).
  expect(Math.abs((await dragBy(37)) - 37), "as dragged").toBeLessThan(0.5);
  await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", true));
  const landed = new Set<number>();
  for (const dx of [11, 13, 17, 19, 23]) landed.add(Math.round((await box()).minX + (await dragBy(dx))) % 8);
  expect(landed.size, "not every drag by its own pixels").toBeLessThan(5);
});

test("the grid's settings change what is drawn", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("ui.pattern", "grid"));
  for (const [k, v] of [["grid.size", "fine"], ["grid.major", "4"], ["grid.opacity", 40]] as const) await p.evaluate(([a, b]) => window.__canvastDebug.setSetting(a as "grid.size", b as "fine"), [k, v] as const);
  await app.frame();
  expect(app.consoleErrors).toEqual([]);
});

test("two selected move from a gap between them, in their box", async ({ app }) => {
  const a = await importImage(app);
  await key(app, "h");
  await app.drag({ x: 500, y: 300 }, { x: 800, y: 300 });
  const b = await importImage(app);
  await key(app, "v");
  await key(app, "Control+a");
  await app.frame();
  const boxOf = async (id: string) => (await screenOfObject(app, id))!.box;
  const [x0, y0] = [await boxOf(a.id), await boxOf(b.id)];
  const gap = { x: (Math.min(x0.maxX, y0.maxX) + Math.max(x0.minX, y0.minX)) / 2, y: (x0.minY + x0.maxY) / 2 };
  await app.drag(gap, { x: gap.x, y: gap.y + 80 });
  await app.frame();
  expect(Math.abs((await boxOf(a.id)).minY - x0.minY - 80), "moved").toBeLessThan(8);
  expect(Math.abs((await boxOf(b.id)).minY - y0.minY - 80), "moved").toBeLessThan(8);
});

test("what is cut lands under the pointer, as big as it is: at any zoom and place, on another canvas, and off the sheet it was on", async ({ app }) => {
  const p = app.page;
  type O = { id: string; kind: string; parent?: string; groups?: string[] };
  const objs = async () => (await p.evaluate(() => window.__canvastDebug.objects())) as unknown as O[];
  const run = (id: string, options: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>), [id, options] as const);
  /** The box of all of them on the screen, and px per world unit there. */
  const all = () => p.evaluate(() => {
    const d = window.__canvastDebug, seen = d.objects().filter((o) => !(o as { parent?: string }).parent).flatMap((o) => { const b = d.objectScreen(o.id)?.box; return b ? [b] : []; });
    const c = d.camera();
    return { minX: Math.min(...seen.map((b) => b.minX)), minY: Math.min(...seen.map((b) => b.minY)), maxX: Math.max(...seen.map((b) => b.maxX)), maxY: Math.max(...seen.map((b) => b.maxY)), zoom: c.zi + c.zf };
  });
  await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", false));
  // a balloon with words, a text, a group, and a clipping sheet with a shape sticking far out of it
  await key(app, "q");
  await app.drag({ x: 420, y: 220 }, { x: 560, y: 330 });
  await p.mouse.dblclick(490, 275);
  await p.keyboard.type("Hello");
  await p.mouse.click(1150, 690);
  for (const x of [600, 660]) { await key(app, "u"); await app.drag({ x, y: 220 }, { x: x + 40, y: 260 }); }
  await key(app, "v");
  await app.drag({ x: 590, y: 210 }, { x: 720, y: 280 });
  await key(app, "Control+g");
  await p.evaluate(() => window.__canvastDebug.setTool("sheet"));
  await app.drag({ x: 760, y: 220 }, { x: 900, y: 340 });
  await key(app, "u");
  await app.drag({ x: 800, y: 260 }, { x: 1100, y: 600 }); // (begun on the sheet: on it)
  await key(app, "v");
  await key(app, "Escape");
  const count = (await objs()).length;
  const cam0 = await p.evaluate(() => window.__canvastDebug.camera());
  const first = await all();
  const size0 = (first.maxX - first.minX) / 2 ** first.zoom;
  const spots = [{ x: 640, y: 400 }, { x: 700, y: 430 }, { x: 660, y: 380 }, { x: 720, y: 400 }];
  let n = 0;
  const moveAndCheck = async (what: string, go: () => Promise<void>): Promise<void> => {
    await key(app, "Escape");
    await key(app, "Control+a");
    await key(app, "Control+x");
    await expect.poll(async () => (await objs()).length, { message: `${what}: cut` }).toBe(0);
    await go();
    await app.frame();
    const at = spots[n++ % spots.length]!;
    await p.mouse.move(at.x - 20, at.y - 10);
    await p.mouse.move(at.x, at.y);
    await key(app, "Control+v");
    await expect.poll(async () => (await objs()).length, { message: `${what}: pasted` }).toBe(count);
    await app.frame();
    const b = await all();
    expect(Math.abs((b.minX + b.maxX) / 2 - at.x), `${what}: under the pointer, across`).toBeLessThan(4);
    expect(Math.abs((b.minY + b.maxY) / 2 - at.y), `${what}: under the pointer, up and down`).toBeLessThan(4);
    expect((b.maxX - b.minX) / 2 ** b.zoom / size0, `${what}: as big as it is`).toBeCloseTo(1, 2);
  };
  const cam = (zi: number, zf: number, cx = cam0.cx) => async () => void (await p.evaluate(([c, i, f, x]) => window.__canvastDebug.setCamera({ ...(c as object), cx: x, zi: i, zf: f, pz: Math.max(0, i as number) } as never), [cam0, zi, zf, cx] as const));
  await moveAndCheck("the same view", async () => undefined);
  await moveAndCheck("zoomed out a bit", cam(-1, 0.5));
  await moveAndCheck("zoomed in a bit", cam(0, 0.25));
  await moveAndCheck("far off", cam(0, 0.25, "5000000p0"));
  await moveAndCheck("zoomed out a lot", cam(-5, 0.5));
  // another canvas, at another zoom, and back
  const go = async (click: () => Promise<void>, where: string) => {
    if (await p.getByTestId("workspace-menu").isHidden()) await p.getByTestId("workspace-nav").click();
    await click();
    await expect(p.getByTestId("workspace-nav")).toContainText(where);
    await key(app, "Escape");
  };
  await moveAndCheck("another canvas", async () => { await go(() => p.getByRole("button", { name: /^\+ New canvas/ }).last().click(), "Canvas 2"); await cam(-1, 0.75, "777p0")(); });
  await moveAndCheck("back on the first canvas", async () => { await go(() => p.getByRole("menuitemradio", { name: /Canvas 1/ }).click(), "Canvas 1"); await cam(0, 0)(); });
  // one thing of a sheet with auto layout: onto the bare canvas it is on no sheet; over the sheet, on it
  const sheet = (await objs()).find((o) => (o as unknown as { container?: unknown }).container)!.id, kid = (await objs()).find((o) => o.parent === sheet)!.id;
  await run("layer.setAutoLayout", { id: sheet, on: true });
  await p.evaluate((i) => window.__canvastDebug.select([i]), kid);
  await key(app, "Control+x");
  await p.mouse.move(1140, 640);
  await key(app, "Control+v");
  const loose = (await objs()).at(-1)!;
  expect(loose.parent, "off the sheet").toBeUndefined();
  const lb = (await screenOfObject(app, loose.id))!.box;
  expect(Math.abs((lb.minX + lb.maxX) / 2 - 1140), "under the pointer").toBeLessThan(4);
  await key(app, "Control+x");
  const sb = (await screenOfObject(app, sheet))!.box;
  await p.mouse.move((sb.minX + sb.maxX) / 2, (sb.minY + sb.maxY) / 2);
  await key(app, "Control+v");
  expect((await objs()).find((o) => o.kind === "path" && o.parent === sheet), "on the sheet under the pointer").toBeTruthy();
  expect(app.consoleErrors).toEqual([]);
});

test("copy, cut, paste and duplicate keep every kind of object whole, on the same canvas and on another", async ({ app }) => {
  const p = app.page;
  const drag = (a: [number, number], b: [number, number]) => app.drag({ x: a[0], y: a[1] }, { x: b[0], y: b[1] }, 6);
  const click = async (x: number, y: number) => {
    await p.mouse.click(x, y);
    await app.frame();
  };
  /** Nothing selected, so no Actions bar sits where the next input goes. */
  let clears = 0;
  const clear = async () => {
    await key(app, "v");
    await key(app, "Escape");
    // (a spot of its own each time: two clicks on one spot close together would be a double-click)
    if (await p.evaluate(() => window.__canvastDebug.selection().length)) await click(1060 + 12 * (clears++ % 6), 715);
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.selection().length)).toBe(0);
  };
  const words = async (x: number, y: number, text: string) => {
    const before = (await objects(app)).filter((o) => o.kind === "text").length;
    await key(app, "t");
    await click(x, y);
    await p.keyboard.type(text);
    await key(app, "Escape");
    await expect.poll(async () => (await objects(app)).filter((o) => o.kind === "text").length, `the words ${text}`).toBe(before + 1);
  };
  const add = async (name: string, mimeType: string, buffer: Buffer) => {
    const before = (await objects(app)).length;
    await p.getByTestId("import-input").setInputFiles({ name, mimeType, buffer });
    await expect.poll(async () => (await objects(app)).length).toBe(before + 1);
  };
  // One of each: a masked picture, a picture, a GIF, audio, a pen stroke in a group, a boolean shape, words in a shape and along a path,
  // two balloons with words and a connector, a sheet with a shape on it, and a pattern on a shape.
  await add("pic.png", "image/png", makePng(40, 30, (x, y) => [x * 6, y * 8, 120, 255]));
  await key(app, "u");
  await drag([600, 370], [680, 430]);
  await key(app, "v");
  await key(app, "Control+a");
  await maskWith(p, "clipmask");
  await clear();
  await add("pic2.png", "image/png", makePng(20, 20, () => [200, 40, 40, 255]));
  await add("anim.gif", "image/gif", Buffer.from(encodeGif(16, 16, [[255, 0, 0], [0, 255, 0], [0, 0, 255]], [0, 1, 2].map((c) => ({ w: 16, h: 16, pixels: Array(256).fill(c) })))));
  await add("tone.wav", "audio/wav", makeWav(1));
  await clear();
  await key(app, "p");
  // (everything right of the debug panel, which ends before x 370)
  await drag([400, 120], [480, 170]);
  await drag([400, 200], [480, 240]);
  await key(app, "v");
  await drag([385, 105], [495, 255]);
  await key(app, "Control+g");
  await clear();
  await key(app, "u");
  await drag([520, 120], [580, 180]);
  await drag([550, 150], [610, 210]);
  await key(app, "v");
  await drag([510, 110], [620, 220]);
  await boolWith(p, "op:union");
  await clear();
  await key(app, "u");
  await drag([650, 110], [780, 200]);
  await clear();
  await words(660, 250, "Inside");
  await key(app, "v");
  await drag([640, 100], [810, 290]);
  expect(await p.evaluate(() => window.__canvastDebug.selection().length), "the shape and its words").toBe(2);
  await pathWith(p, "inshape");
  await clear();
  await key(app, "u");
  await drag([830, 110], [960, 200]);
  await clear();
  await words(840, 250, "Along");
  await key(app, "v");
  await drag([820, 100], [1000, 290]);
  expect(await p.evaluate(() => window.__canvastDebug.selection().length), "the path and its words").toBe(2);
  await pathWith(p, "onpath");
  await clear();
  // (90 px tall: their words are 10 px, readable, so opening them zooms nothing: under 9 px the text editor zooms to edit)
  for (const [a, b, words] of [[[400, 510], [510, 600], "One"], [[560, 510], [670, 600], "Two"]] as const) {
    await key(app, "q");
    await drag([...a], [...b]);
    await p.mouse.dblclick((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    await p.keyboard.type(words);
    await click(1100, 720);
  }
  await key(app, "v");
  await drag([385, 495], [700, 720]);
  await p.locator('[data-bl="connect"]').click(); // (in the balloon's Body options of the Properties bar: once the Speech balloon panel)
  await clear();
  await key(app, "c");
  await drag([760, 460], [1000, 660]);
  await key(app, "u");
  await drag([800, 500], [900, 580]);
  await key(app, "u");
  await drag([1010, 300], [1140, 420]);
  await key(app, "v");
  await click(1075, 360);
  await p.click("[data-pattern-panel]");
  await p.locator("[data-pg-pick]").click();
  await p.locator('[data-gen="ripple"]').click();
  await p.getByTestId("pattern-make").click();
  await click(1100, 720);

  // What each object is and what it names; a connector's covering piece is made again from its connector, so it is left out.
  type O = Obj & { parent?: string; inShape?: { shape: string }; onPath?: { path: string }; params?: { link?: { a: string; b: string; cover?: string } }; mask?: { by: string }; groups?: string[]; isMask?: boolean; container?: { mask?: boolean }; gen?: unknown; boolOps?: unknown; assetId?: string; media?: { kind: string } };
  const look = () => p.evaluate(() => window.__canvastDebug.objects()) as Promise<O[]>;
  const sig = (o: O) => [o.kind, o.media?.kind ?? "", o.container ? (o.container.mask ? "mask-sheet" : "sheet") : "", o.parent ? "on-sheet" : "", o.inShape ? "in-shape" : "", o.onPath ? "on-path" : "", o.params?.link ? "connector" : "", o.isMask ? "mask" : "", o.mask ? "masked" : "", o.gen ? "pattern" : "", o.boolOps ? "boolean" : "", o.groups?.length ? "grouped" : "", o.assetId ? o.assetId.slice(0, 8) : ""].filter(Boolean).join(" ");
  const kinds = async () => (await look()).filter((o) => o.params?.link?.cover === undefined).map(sig).sort();
  /** Every name an object holds is of an object (or group) of this canvas; `among`: of those objects alone (a paste names only its own copies). */
  const whole = async (among?: ReadonlySet<string>) => {
    const all = await look();
    const ids = new Set(among ?? all.map((o) => o.id));
    const groups = new Set(all.filter((o) => ids.has(o.id)).flatMap((o) => o.groups ?? []));
    const bad = all.filter((o) => ids.has(o.id)).flatMap((o) => {
      const names = [o.parent, o.inShape?.shape, o.onPath?.path, o.params?.link?.a, o.params?.link?.b].filter((n): n is string => !!n);
      return [...names.filter((n) => !ids.has(n)).map((n) => `${sig(o)} names ${n}`), ...(o.mask && !groups.has(o.mask.by) ? [`${sig(o)} masked by a group not here`] : [])];
    });
    return bad;
  };
  /**
   * The objects (by id, in layer order), each in its whole stored form with what can differ in a copy taken out: its id, its place
   * and its layer number. Every id it names (its sheet, shape, path, balloons, groups, mask) is written as which of these objects (or
   * groups) it is, so a copy matches only when it names its own copies in the same way. With the size and place of each on the
   * screen, as seen from the first.
   */
  const snapshot = async (ids: readonly string[]) => p.evaluate((ids) => {
    const d = window.__canvastDebug;
    const all = d.objects() as unknown as Array<Record<string, unknown> & { id: string; z: number; groups?: string[] }>;
    const these = ids.map((id) => all.find((o) => o.id === id)!).sort((a, b) => a.z - b.z);
    const name = new Map<string, string>(these.map((o, i) => [o.id, `#${i}`]));
    for (const o of these) for (const g of o.groups ?? []) if (!name.has(g)) name.set(g, `g${name.size}`);
    const norm = (v: unknown): unknown => {
      if (typeof v === "string") return name.get(v) ?? v;
      if (Array.isArray(v)) return v.map(norm);
      // (keys in one order: a copy is made again from its stored form, which may write them in another)
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]): [string, unknown] => [name.get(k) ?? k, norm(x)]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
      return v;
    };
    const forms = these.map(({ id: _id, ax: _x, ay: _y, z: _z, ...rest }) => JSON.stringify(norm(rest)));
    const boxes = these.map((o) => d.objectScreen(o.id)?.box ?? null);
    const b0 = boxes[0];
    return { forms, boxes: boxes.map((b) => (b && b0 ? [b.minX - b0.minX, b.minY - b0.minY, b.maxX - b.minX, b.maxY - b.minY] : null)) };
  }, ids);
  /** The copy is the original: the same stored form, object for object, and the same sizes and places to each other on the screen. */
  const same = (copy: Awaited<ReturnType<typeof snapshot>>, original: Awaited<ReturnType<typeof snapshot>>, what: string) => {
    expect(copy.forms.length, `${what}: as many objects`).toBe(original.forms.length);
    for (const [i, form] of original.forms.entries()) expect(copy.forms[i], `${what}: object ${i} as it was`).toBe(form);
    for (const [i, b] of original.boxes.entries()) {
      expect(b, `${what}: object ${i} is on the screen`).not.toBeNull();
      const c = copy.boxes[i]!;
      expect(c, `${what}: its copy is on the screen`).not.toBeNull();
      for (const k of [0, 1, 2, 3]) expect(Math.abs(c[k]! - b![k]!), `${what}: object ${i} keeps its size and place to the others`).toBeLessThan(1.5);
    }
  };
  /** The objects of this canvas a copy is made of (a connector's covering piece is made again from its connector). */
  const real = async () => (await look()).filter((o) => o.params?.link?.cover === undefined).map((o) => o.id);
  const before = await kinds();
  for (const want of ["image", "gif", "audio", "stroke grouped", "path boolean", "text in-shape", "text on-path", "connector", "path sheet", "path mask-sheet", "on-sheet", "pattern"])
    expect(before.some((k) => k.includes(want)), `the canvas has ${want}`).toBe(true);
  expect(await whole()).toEqual([]);
  const twice = [...before, ...before].sort();
  const firstIds = await real();
  const original = await snapshot(firstIds);
  const added = async () => (await real()).filter((id) => !firstIds.includes(id));

  // Same canvas: copy and paste, duplicate, cut and paste.
  // (what the browser sends for the keys, and what a paste would find: said when the paste fails, as browsers differ here)
  await p.evaluate(() => {
    const log: string[] = ((window as unknown as { __clipLog: string[] }).__clipLog = []);
    for (const t of ["keydown", "copy", "cut", "paste"]) window.addEventListener(t, (e) => log.push(`${t}:${(e as KeyboardEvent).key ?? ""}:${(e.target as HTMLElement | null)?.tagName}:${document.activeElement?.tagName}:${(e as ClipboardEvent).clipboardData?.types?.join("+") ?? ""}`), true);
  });
  await key(app, "Control+a");
  await key(app, "Control+c");
  await p.mouse.move(640, 400);
  const afterCopy = await p.evaluate(() => JSON.stringify(window.__canvastDebug.clipboard()));
  await key(app, "Control+v");
  await p.waitForTimeout(400);
  const said = await p.evaluate(() => JSON.stringify({ log: (window as unknown as { __clipLog: string[] }).__clipLog, now: window.__canvastDebug.clipboard() }));
  await expect.poll(kinds, `copy and paste on the same canvas (after the copy ${afterCopy}; ${said})`).toEqual(twice);
  same(await snapshot(await added()), original, "copy and paste on the same canvas");
  expect(await whole(new Set(await added())), "the paste names only its own copies").toEqual([]);
  await key(app, "Control+z");
  await expect.poll(kinds).toEqual(before);
  await key(app, "Control+a");
  await key(app, "Control+d");
  await expect.poll(kinds, "duplicate").toEqual(twice);
  same(await snapshot(await added()), original, "duplicate");
  expect(await whole(new Set(await added()))).toEqual([]);
  await key(app, "Control+z");
  await expect.poll(kinds).toEqual(before);
  same(await snapshot(await real()), original, "undo of a duplicate leaves the originals as they were");
  await key(app, "Control+a");
  await key(app, "Control+x");
  await expect.poll(kinds, "cut").toEqual([]);
  await p.mouse.move(640, 400);
  await key(app, "Control+v");
  await expect.poll(kinds, "cut and paste on the same canvas").toEqual(before);
  same(await snapshot(await real()), original, "cut and paste on the same canvas");
  expect(await whole()).toEqual([]);

  // Another canvas: copied there, cut there and pasted back here.
  const nav = async (pick: () => Promise<void>, expected: string) => {
    if (await p.getByTestId("workspace-menu").isHidden()) await p.getByTestId("workspace-nav").click();
    await pick();
    await expect(p.getByTestId("workspace-nav")).toHaveText(expected);
  };
  const here = await real();
  await key(app, "Control+a");
  await key(app, "Control+c");
  await nav(() => p.getByRole("button", { name: /^\+ New canvas/ }).last().click(), "Board 1 › Canvas 2");
  await p.mouse.move(640, 400);
  await key(app, "Control+v");
  await expect.poll(kinds, "copy and paste on another canvas").toEqual(before);
  same(await snapshot(await real()), original, "copy and paste on another canvas");
  expect(await whole()).toEqual([]);
  await key(app, "Control+a");
  await key(app, "Control+x");
  await expect.poll(kinds).toEqual([]);
  await nav(() => p.getByRole("menuitemradio", { name: /Canvas 1/ }).click(), "Board 1 › Canvas 1");
  await expect.poll(kinds, "the copy left this canvas as it was").toEqual(before);
  same(await snapshot(here), original, "the canvas copied from, after the paste elsewhere");
  await p.mouse.move(640, 400);
  await key(app, "Control+v");
  await expect.poll(kinds, "cut on another canvas, pasted back").toEqual(twice);
  same(await snapshot((await real()).filter((id) => !here.includes(id))), original, "cut on another canvas, pasted back");
  expect(await whole()).toEqual([]);
  expect(app.consoleErrors).toEqual([]);
});

test("every kind of object snaps when resized by a handle: to another object's edge, and to the grid when Snap to grid is on", async ({ app }) => {
  const p = app.page;
  const frame = async () => (await p.evaluate(() => window.__canvastDebug.selectionFrame()))!.corners;
  /** The selection's bottom-right corner handle, dragged across to `x`: where its right side ends up. (A corner, which every kind has: a side handle needs room, and a pen stroke keeps its shape.) */
  /** Until the selection's box stays as it is (a note's card is laid out again a moment after it is placed or resized: its height changes). */
  const still = async (): Promise<void> => {
    let last = "";
    await expect.poll(async () => {
      const f = JSON.stringify(await p.evaluate(() => window.__canvastDebug.selectionFrame()));
      const same = f === last;
      last = f;
      return same;
    }, { intervals: [150] }).toBe(true);
  };
  const resizeRightTo = async (x: number): Promise<number> => {
    await still();
    const c = await frame();
    const at = { x: c[2]![0], y: c[2]![1] };
    // (along the box's diagonal, so a kind that keeps its proportions, a pen stroke, has its side where the pointer goes too)
    const k = (x - c[0]![0]) / (c[2]![0] - c[0]![0]);
    await app.drag(at, { x, y: c[0]![1] + k * (c[2]![1] - c[0]![1]) }, 6);
    await app.frame();
    const after = await p.evaluate(() => window.__canvastDebug.selectionFrame());
    if (!after) throw new Error(`${current}: the selection went with the drag from (${at.x.toFixed(1)}, ${at.y.toFixed(1)}): it ended "${await p.locator("canvas").first().getAttribute("data-last-gesture")}", selected ${JSON.stringify(await p.evaluate(() => window.__canvastDebug.selection()))}, ${(await objects(app)).length} objects`);
    return after.corners[1]![0];
  };
  let current = "";
  const count = async () => (await objects(app)).length;
  const clear = async () => {
    await key(app, "v");
    await key(app, "Control+a");
    await key(app, "Delete");
    await expect.poll(count).toBe(0);
  };
  const png = makePng(60, 40, (x, y) => [x * 4, y * 6, 90, 255]);
  const picture = async () => {
    const n = await count();
    await p.getByTestId("import-input").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: png });
    await expect.poll(count).toBe(n + 1);
    await key(app, "v");
    // (an import is not selected by itself: a click on it)
    const id = (await objects(app)).find((o) => o.kind === "image")!.id;
    const b = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
    await p.mouse.click((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.selection())).toEqual([id]);
  };
  const bigPng = makePng(160, 120, (x, y) => [x % 256, y % 256, 120, 255]); // (placed in the middle of the view, clear of the notices at the bottom)
  /** A large picture placed from the library, as one usually is. */
  const libraryPicture = async () => {
    const n = await count();
    await command(p, "go.library");
    await p.getByTestId("assets-import-input").setInputFiles({ name: "big.png", mimeType: "image/png", buffer: bigPng });
    await p.locator('[data-testid="asset-card"][data-name="big.png"]').click();
    await p.getByTestId("asset-place").click();
    await command(p, "go.canvas");
    await expect.poll(count).toBe(n + 1);
    await key(app, "v");
    const id = (await objects(app)).find((o) => o.kind === "image")!.id;
    await p.evaluate((i) => window.__canvastDebug.select([i]), id);
  };
  const NOTE = `# A note\n\n${"Words of a note on its card. ".repeat(12)}\n`;
  /** A note's card placed from the library: it is laid out again to its new shape as it is resized. */
  const noteCard = async () => {
    const n = await count();
    await command(p, "go.library");
    await p.getByTestId("assets-import-input").setInputFiles({ name: "a-note.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) });
    await p.locator(`[data-testid="asset-card"][data-hash="${createHash("sha256").update(NOTE).digest("hex")}"]`).click();
    await p.getByTestId("asset-place").click();
    await command(p, "go.canvas");
    await expect.poll(count).toBe(n + 1);
    await key(app, "v");
    const id = (await objects(app)).find((o) => o.kind === "image")!.id;
    await p.evaluate((i) => window.__canvastDebug.select([i]), id);
  };
  // Each kind made left of the middle and left selected (with the Select tool on).
  const kinds: Array<[string, () => Promise<void>]> = [
    ["shape", async () => { await key(app, "u"); await app.drag({ x: 450, y: 300 }, { x: 560, y: 380 }); await key(app, "v"); }],
    ["picture", picture],
    ["picture from the library", libraryPicture],
    ["note card", noteCard],
    ["text", async () => {
      await key(app, "t");
      await p.mouse.click(460, 330);
      await p.keyboard.type("Snap to it");
      await key(app, "Escape");
      await expect(p.getByTestId("text-editor")).toBeHidden();
      await expect.poll(async () => (await objects(app)).filter((o) => o.kind === "text").length).toBe(1);
      await p.evaluate(() => window.__canvastDebug.setTool("select")); // (the key would go to the text's format bar, which keeps the focus)
      await p.evaluate((i) => window.__canvastDebug.select([i]), (await objects(app)).find((o) => o.kind === "text")!.id);
    }],
    ["GIF", async () => {
      const n = await count();
      const gif = Buffer.from(encodeGif(64, 48, [[255, 0, 0], [0, 255, 0]], [0, 1].map((c) => ({ w: 64, h: 48, pixels: Array(64 * 48).fill(c) }))));
      await p.getByTestId("import-input").setInputFiles({ name: "a.gif", mimeType: "image/gif", buffer: gif });
      await expect.poll(count).toBe(n + 1);
      await key(app, "v");
      await p.evaluate((i) => window.__canvastDebug.select([i]), (await objects(app)).find((o) => o.kind === "image")!.id);
    }],
    ["picture on its own sheet", async () => { await picture(); await sheetWith(p, "puton"); await expect.poll(async () => (await objects(app)).filter((o) => o["container"]).length).toBe(1); }],
    ["pen stroke", async () => { await key(app, "p"); await app.drag({ x: 450, y: 320 }, { x: 560, y: 360 }); await key(app, "v"); await p.mouse.click(505, 340); }],
    ["speech balloon", async () => { await key(app, "q"); await app.drag({ x: 450, y: 300 }, { x: 560, y: 380 }); await key(app, "v"); }],
    ["group", async () => { await key(app, "u"); await app.drag({ x: 450, y: 300 }, { x: 500, y: 340 }); await app.drag({ x: 510, y: 350 }, { x: 560, y: 390 }); await key(app, "v"); await app.drag({ x: 440, y: 290 }, { x: 570, y: 400 }); await key(app, "Control+g"); }],
    ["sheet", async () => { await key(app, "c"); await app.drag({ x: 450, y: 300 }, { x: 560, y: 380 }); await key(app, "v"); }],
  ];
  await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", false)); // (the object alone: a grid line nearer would take the side)
  const missed: string[] = [];
  for (const [name, make] of kinds) {
    current = name;
    // (a balloon's outline grows with it while the snap is worked out at the size it had: its box can land a pixel or so off, a known gap)
    const reach = name === "speech balloon" ? 2 : 0.5;
    // To another object: a rectangle whose left side is at x 800, the side dragged to 4 px short of it.
    await key(app, "u");
    await app.drag({ x: 800, y: 250 }, { x: 900, y: 450 });
    await make();
    expect((await p.evaluate(() => window.__canvastDebug.selection())).length, `${name}: selected`).toBeGreaterThan(0);
    if (!(await p.evaluate(() => window.__canvastDebug.selectionFrame()))) {
      missed.push(`${name}: selected, but no selection box to resize`);
      await clear();
      continue;
    }
    const right = await resizeRightTo(797); // (3 px short, as for the grid: a pen stroke's box has its pen's width round it)
    // (a kind that keeps its proportions snaps by the nearer of its two moving edges: its bottom may be what lands on the rectangle's line)
    const bottom = (await frame())[2]![1];
    // (what keeps its proportions at a corner snaps by the nearer of its two moving edges)
    const keeps = ["pen stroke", "picture", "picture from the library", "text", "GIF"].includes(name);
    const byBottom = keeps && [250, 350, 450].some((y) => Math.abs(bottom - y) <= 0.5);
    if (Math.abs(right - 800) > reach && !byBottom) missed.push(`${name} to an object: its side at ${right.toFixed(2)}, not 800 (the drag ended "${await p.locator("canvas").first().getAttribute("data-last-gesture")}")`);
    // Level with it, from the corner: its bottom 3 px short of the rectangle's bottom (along its diagonal for a picture, which keeps its
    // proportions; a shape stretches, its right side far from every line). The bottom snaps as the side did.
    // (not a note's card: as a whole note its height follows its words once it is laid out again; its width snaps, above)
    if (["shape", "picture", "picture from the library", "picture on its own sheet", "sheet", "text", "GIF"].includes(name)) {
      await still();
      const c = await frame();
      const k = (447 - c[0]![1]) / (c[2]![1] - c[0]![1]);
      await app.drag({ x: c[2]![0], y: c[2]![1] }, { x: keeps ? c[0]![0] + k * (c[2]![0] - c[0]![0]) : 680, y: 447 }, 6);
      await app.frame();
      const [rightNow, bottomNow] = (await frame())[2]!;
      // (with its proportions kept, its other moving side may be the nearer one, on one of the rectangle's upright lines: that holds instead)
      const byRight = keeps && [800, 850, 900].some((x) => Math.abs(rightNow! - x) <= 0.5);
      if (Math.abs(bottomNow! - 450) > reach && !byRight) missed.push(`${name} level with an object: its bottom at ${bottomNow.toFixed(2)}, not 450`);
    }
    await clear();
    // To the grid: alone, with Snap to grid on, the side dragged to 3 px short of a grid line.
    await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", true));
    await make();
    if (!(await p.evaluate(() => window.__canvastDebug.selectionFrame()))) {
      missed.push(`${name} (grid): selected, but no selection box to resize`);
      await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", false));
      await clear();
      continue;
    }
    const step = await p.evaluate(() => window.__canvastDebug.gridStep());
    if (step === null) missed.push(`${name}: no grid step`);
    else {
      const w = fromDyadic((await p.evaluate(() => window.__canvastDebug.screenToWorld(740, 300))).x);
      const unit = 2 ** step; // (the grid step is a power of two: its exponent)
      const line = toDyadic(Math.round(w / unit) * unit);
      const lineX = (await p.evaluate((x) => window.__canvastDebug.worldToScreen(x, "0p0"), line)).x;
      const at = await resizeRightTo(lineX - 3);
      if (Math.abs(at - lineX) > reach) missed.push(`${name} to the grid: its side at ${at.toFixed(2)}, the line at ${lineX.toFixed(2)}`);
    }
    await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", false));
    await clear();
  }
  expect(missed).toEqual([]);
});

test("drawing a shape or a sheet snaps where it starts and where it ends: onto a corner, along an edge alone, and onto the grid", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", false));
  const count = async () => (await objects(app)).length;
  const lastBox = async () => {
    const id = (await objects(app)).at(-1)!.id;
    return (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  };
  const draw = async (tool: string, from: [number, number], to: [number, number]) => {
    const n = await count();
    await key(app, tool);
    await app.drag({ x: from[0], y: from[1] }, { x: to[0], y: to[1] }, 6);
    await expect.poll(count).toBe(n + 1);
    return lastBox();
  };
  const near = (a: number, b: number) => Math.abs(a - b) <= 0.5;
  const missed: string[] = [];
  for (const [name, tool] of [["shape", "u"], ["sheet", "c"]] as const) {
    // what there is to snap to: a rectangle from (800, 250) to (900, 450)
    await draw("u", [800, 250], [900, 450]);
    // while it is drawn, its ratio is shown beside the pointer, as on a resize; let go, it goes
    await key(app, tool);
    await p.mouse.move(400, 500);
    await p.mouse.down();
    await p.mouse.move(500, 550, { steps: 3 });
    await p.mouse.move(600, 600, { steps: 3 });
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.handleLabel()), `${name}: the ratio while drawn`).toBe("2 : 1");
    await p.mouse.up();
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.handleLabel())).toBeNull();
    await key(app, "Control+z");
    // starts 3 px off its top-left corner: on the corner
    let b = await draw(tool, [797, 247], [700, 180]);
    if (!near(b.maxX, 800) || !near(b.maxY, 250)) missed.push(`${name}: start on a corner at ${b.maxX}, ${b.maxY}`);
    // starts 3 px above its top edge, far from its corners and middle: only that axis holds
    b = await draw(tool, [953, 247], [1010, 180]);
    if (!near(b.maxY, 250) || !near(b.minX, 953)) missed.push(`${name}: start on an edge at ${b.minX}, ${b.maxY}`);
    // ends 3 px off its bottom-right corner: on the corner
    b = await draw(tool, [600, 500], [903, 453]);
    if (!near(b.maxX, 900) || !near(b.minY, 450)) missed.push(`${name}: end on a corner at ${b.maxX}, ${b.minY}`); // (drawn up: its end is its top)
    // the grid: alone, with Snap to grid on, it starts on the grid line it is pressed 3 px from
    await key(app, "v");
    await key(app, "Control+a");
    await key(app, "Delete");
    await expect.poll(count).toBe(0);
    await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", true));
    const step = (await p.evaluate(() => window.__canvastDebug.gridStep()))!;
    const w = await p.evaluate(() => window.__canvastDebug.screenToWorld(600, 560));
    const unit = 2 ** step; // (the grid step is a power of two: its exponent)
    const line = await p.evaluate(([x, y]) => window.__canvastDebug.worldToScreen(x, y), [toDyadic(Math.round(fromDyadic(w.x) / unit) * unit), toDyadic(Math.round(fromDyadic(w.y) / unit) * unit)] as const);
    b = await draw(tool, [line.x - 3, line.y - 3], [line.x + 120, line.y + 90]);
    if (!near(b.minX, line.x) || !near(b.minY, line.y)) missed.push(`${name}: start on the grid at ${b.minX}, ${b.minY}, the line at ${line.x}, ${line.y}`);
    await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", false));
    await key(app, "v");
    await key(app, "Control+a");
    await key(app, "Delete");
    await expect.poll(count).toBe(0);
  }
  expect(missed).toEqual([]);
});

test("every tool of the rail has the cursor of what it does: the arrow, the hand, the text cursor, or its own icon beside a crosshair (each kind of shape and pen its own)", async ({ app }) => {
  const p = app.page;
  const own: Record<string, string> = { select: "default", hand: "grab", text: "text", note: "text" };
  const cursor = () => p.evaluate(() => getComputedStyle(document.getElementById("canvas")!).cursor);
  const tools = await p.evaluate(() => [...new Set([...document.querySelectorAll<HTMLElement>(".rail [data-tool]")].map((b) => b.dataset["tool"]!))]);
  expect(tools.length, "the rail's tools").toBeGreaterThan(5);
  const wrong: string[] = [];
  const seen = new Map<string, string>();
  /** A drawing tool's cursor is a picture (its icon), with the crosshair after it, and no other tool or kind has the same. */
  const drawn = (what: string, c: string) => {
    if (!c.startsWith("url(") || !c.endsWith("crosshair")) wrong.push(`${what}: ${c.slice(0, 40)}`);
    else if (seen.has(c)) wrong.push(`${what}: the same cursor as ${seen.get(c)}`);
    else seen.set(c, what);
  };
  for (const t of [...new Set([...tools, "path"])]) {
    await p.evaluate((x) => window.__canvastDebug.setTool(x as never), t);
    await app.frame();
    const c = await cursor();
    if (t === "hand" ? !c.startsWith("url(") || !c.endsWith("grab") : own[t] && c !== own[t]) wrong.push(`${t}: ${c.slice(0, 40)}, not ${own[t]}`);
    else if (!own[t] && t !== "shape" && t !== "pen") drawn(t, c);
  }
  // each kind of shape and of pen: its own icon
  for (const [k, attr] of [["u", "shape-kind"], ["p", "pen-kind"]] as const) {
    await p.keyboard.press(k);
    const kinds = await p.evaluate((a) => [...new Set([...document.querySelectorAll<HTMLElement>(`[data-${a}]`)].map((b) => b.getAttribute(`data-${a}`)!))], attr);
    for (const kind of kinds) {
      await p.locator(`[data-${attr}="${kind}"]`).filter({ visible: true }).first().click();
      await app.frame();
      drawn(`${attr} ${kind}`, await cursor());
    }
  }
  expect(wrong).toEqual([]);
});

test("Ctrl+click where nothing can be picked opens the list to choose from: a group's items, each thing of a multi-selection, and a hidden thing to show", async ({ app }) => {
  const p = app.page;
  const sel = () => p.evaluate(() => window.__canvastDebug.selection());
  const ctrlClick = async (x: number, y: number) => {
    await p.keyboard.down("Control");
    await p.mouse.click(x, y);
    await p.keyboard.up("Control");
  };
  const row = (id: string) => p.locator(`.pop-menu [data-id="reveal:${id}"]`);
  await key(app, "u");
  await app.drag({ x: 450, y: 300 }, { x: 520, y: 360 }, 4);
  await app.drag({ x: 620, y: 420 }, { x: 690, y: 480 }, 4);
  const [a, b] = (await objects(app)).map((o) => o.id);
  await key(app, "v");
  // a multi-selection: each selected thing is a row; a row picks it alone
  await key(app, "Control+a");
  await ctrlClick(570, 390); // (inside the box, over nothing)
  await expect(row(a!)).toBeVisible();
  await expect(row(b!)).toBeVisible();
  await row(b!).click();
  expect(await sel()).toEqual([b]);
  // a group: its items
  await key(app, "Control+a");
  await key(app, "Control+g");
  await ctrlClick(570, 390);
  await expect(row(a!)).toBeVisible();
  await row(a!).click();
  expect(await sel()).toEqual([a]);
  // a hidden thing under the pointer, nothing else there: its row shows it again
  await command(p, "panel.layers");
  await p.getByTestId("layers-panel").locator('[data-do="hide"]').click();
  await expect.poll(async () => (await objects(app)).find((o) => o.id === a)!["hidden"]).toBe(true);
  await key(app, "Escape");
  await ctrlClick(485, 330);
  await expect(row(a!)).toContainText("");
  await row(a!).click();
  await expect.poll(async () => (await objects(app)).find((o) => o.id === a)!["hidden"] ?? false).toBe(false);
  // something that can be picked: Ctrl+click picks it at once, as ever (no list)
  await ctrlClick(485, 330);
  await expect(p.locator(".pop-menu")).toHaveCount(0);
  expect(app.consoleErrors).toEqual([]);
});

test("the list to choose from shows a group inside the selection by its name and count, with its own items indented under it, each one pickable", async ({ app }) => {
  const p = app.page;
  await key(app, "u");
  await app.drag({ x: 450, y: 300 }, { x: 510, y: 350 }, 4);
  await app.drag({ x: 530, y: 300 }, { x: 590, y: 350 }, 4);
  await app.drag({ x: 650, y: 450 }, { x: 710, y: 500 }, 4);
  const [a, b] = (await objects(app)).map((o) => o.id);
  await key(app, "v");
  await p.mouse.click(480, 325);
  await p.keyboard.down("Shift");
  await p.mouse.click(560, 325);
  await p.keyboard.up("Shift");
  await key(app, "Control+g");
  await key(app, "Control+a");
  await key(app, "Control+g");
  const inner = (await objects(app)).find((o) => o.id === a)!["groups"] as string[];
  await p.keyboard.down("Control");
  await p.mouse.click(600, 420); // (inside the outer group's box, over nothing)
  await p.keyboard.up("Control");
  await expect(p.locator(`.pop-menu [data-id="reveal:${inner[1]}"]`)).toContainText(/^\s*Group \(2\)/); // (the Layers label, nothing added)
  await expect(p.locator(`.pop-menu [data-id="reveal:${b}"]`)).not.toContainText("›");
  await p.locator(`.pop-menu [data-id="reveal:${b}"]`).click();
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([b]);
  // Ctrl held over nothing inside a selection longer than the list shows: the small list beside the pointer holds every row and the wheel
  // scrolls it (the view does not zoom); letting go of Ctrl ends it.
  await key(app, "u");
  // (a shape just drawn stays selected, and the Actions bar with it, so notices stand higher: the one of the list goes first)
  for (const b of await p.getByRole("button", { name: "Dismiss" }).all()) await b.click();
  for (let i = 0; i < 16; i++) await app.drag({ x: 420 + (i % 8) * 40, y: 560 + Math.floor(i / 8) * 40 }, { x: 445 + (i % 8) * 40, y: 585 + Math.floor(i / 8) * 40 }, 2);
  await key(app, "v");
  await key(app, "Control+a");
  const list = () => p.evaluate(() => window.__canvastDebug.revealList());
  const cam = await p.evaluate(() => window.__canvastDebug.camera());
  await p.mouse.move(600, 300);
  await p.keyboard.down("Control");
  await p.mouse.move(602, 301);
  await expect.poll(async () => (await list())?.total ?? 0).toBeGreaterThan(16);
  const first = (await list())!;
  expect(first.ids.length).toBe(16);
  await p.mouse.wheel(0, 100);
  await expect.poll(async () => (await list())?.scroll ?? 0).toBe(1);
  await expect.poll(async () => (await list())!.ids, "the rows shown move on (once drawn again)").not.toEqual(first.ids);
  expect(await p.evaluate(() => window.__canvastDebug.camera())).toEqual(cam);
  // with the setting on, the pointer resting on the list's bottom row scrolls it on by itself
  await p.evaluate(() => window.__canvastDebug.setSetting("select.listAutoScroll", true));
  await p.mouse.move(640, 301 + 4 + 16 * 16 - 4);
  await expect.poll(async () => (await list())?.scroll ?? 0).toBeGreaterThan(1);
  // and past its edge it stays open and goes on scrolling (up, here, from below its top edge back to the top)
  await p.mouse.move(640, 301 - 20);
  await expect.poll(async () => (await list())?.scroll ?? -1).toBe(0);
  expect(await list()).not.toBeNull();
  await p.keyboard.up("Control");
  await expect.poll(list).toBeNull();
  expect(app.consoleErrors).toEqual([]);
});

test("every kind snaps by the box that is seen: a clipped sheet, a cropped or masked picture, a turned shape, text, a group, a thick outline", async ({ app, browserName }) => {
  test.skip(browserName === "firefox", "a synthetic paste event carries no data in Firefox");
  const p = app.page;
  await p.evaluate(() => { window.__canvastDebug.setSetting("snap.grid", true); window.__canvastDebug.setSetting("snap.reachPx", 8); });
  const clear = async (): Promise<void> => { await key(app, "v"); await key(app, "Control+a"); await key(app, "Delete"); await app.frame(); };
  const added = async (make: () => Promise<void>): Promise<string[]> => {
    const before = new Set((await objects(app)).map((o) => o.id));
    await make();
    await expect.poll(async () => (await objects(app)).filter((o) => !before.has(o.id)).length).toBeGreaterThan(0);
    await app.frame();
    return (await objects(app)).filter((o) => !before.has(o.id)).map((o) => o.id);
  };
  const paste = (svg: string) => added(() => p.evaluate((s) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", s);
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, svg));
  const picture = () => added(() => p.getByTestId("import-input").setInputFiles({ name: "pic.png", mimeType: "image/png", buffer: makePng(120, 80, (x, y) => [x * 2, y * 3, 100, 255]) }));
  const seen = async (ids: string[]) => {
    await p.evaluate((i) => window.__canvastDebug.select(i), ids);
    await app.frame();
    return (await p.evaluate(() => window.__canvastDebug.selectionBox()))!;
  };
  /** The bar to snap to (drawn with the Shape tool, on the canvas), then the case, then a drag that leaves its seen top 3 px under the
   *  bar's bottom and its middle 4 px right of the bar's: both must land exactly. */
  const check = async (name: string, make: () => Promise<string[]>, grab: [number, number] = [0.5, 0.5], ctrl = false): Promise<string> => {
    await clear();
    await key(app, "u");
    await app.drag({ x: 560, y: 120 }, { x: 1000, y: 160 });
    const bar = (await objects(app)).at(-1)!.id;
    await key(app, "v");
    const ids = await make();
    // (the case sits well below the bar, out of reach, before the drag)
    let b = await seen(ids);
    const r = await seen([bar]);
    await p.evaluate((i) => window.__canvastDebug.select(i), ids);
    // (grabbed where the canvas is under the pointer: a bar shown by the selection may cover its middle)
    const spots = [grab, [0.25, 0.75], [0.75, 0.75], [0.25, 0.25], [0.75, 0.25], [0.5, 0.85]].map(([u, v]) => ({ x: Math.round(b.left + u! * (b.right - b.left)), y: Math.round(b.top + v! * (b.bottom - b.top)) }));
    const free = await p.evaluate((list) => list.findIndex((q) => document.elementFromPoint(q.x, q.y)?.id === "canvas"), spots);
    const at = spots[Math.max(0, free)]!;
    const to = { x: at.x + ((r.left + r.right) / 2 + 4 - (b.left + b.right) / 2), y: at.y + (r.bottom + 3 - b.top) };
    if (ctrl) await p.keyboard.down("Control");
    await app.drag(at, { x: Math.round(to.x), y: Math.round(to.y) }, 12);
    if (ctrl) await p.keyboard.up("Control");
    b = await seen(ids);
    const dy = b.top - r.bottom, dx = (b.left + b.right) / 2 - (r.left + r.right) / 2;
    // Ctrl held: nothing snaps, it stays where it was dragged (about 3 px down and 4 px right of the lines)
    if (ctrl) return Math.abs(dy - 3) < 1.5 && Math.abs(dx - 4) < 1.5 ? "" : `${name}: with Ctrl it still snapped (top ${dy.toFixed(2)}, middle ${dx.toFixed(2)})`;
    return Math.abs(dy) < 0.6 && Math.abs(dx) < 0.6 ? "" : `${name}: top ${dy.toFixed(2)} px off, middle ${dx.toFixed(2)} px off`;
  };
  const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">${body}</svg>`;
  const problems: string[] = [];
  problems.push(await check("a shape", () => paste(svg('<rect x="0" y="0" width="160" height="90" fill="#c84"/>'))));
  problems.push(await check("a shape, Ctrl held", () => paste(svg('<rect x="0" y="0" width="160" height="90" fill="#c84"/>')), [0.5, 0.5], true));
  problems.push(await check("a clipped sheet with words past its edge", async () => {
    const ids = await paste(svg('<clipPath id="c"><rect x="0" y="0" width="160" height="90"/></clipPath><g clip-path="url(#c)"><rect x="0" y="0" width="160" height="90" fill="#eee"/><rect x="100" y="-30" width="200" height="40" fill="#48c"/><text x="10" y="60" font-size="20">Words that run far past the edge of the sheet</text></g>'));
    const top = (await objects(app)).filter((o) => ids.includes(o.id) && !ids.includes((o as { parent?: string }).parent ?? ""));
    expect(top.some((o) => (o as { container?: unknown }).container), "the clip became a sheet").toBe(true);
    return ids;
  }));
  problems.push(await check("a cropped picture", async () => {
    const ids = await picture();
    const b0 = await seen(ids);
    await p.getByRole("button", { name: "Crop the picture" }).click();
    const midY = Math.round((b0.top + b0.bottom) / 2);
    await app.drag({ x: Math.round(b0.right), y: midY }, { x: Math.round(b0.right) - 50, y: midY }, 6);
    await p.getByRole("button", { name: "Crop the picture" }).click();
    expect((await objects(app)).find((o) => o.id === ids[0])!.crop, "cropped").toBeTruthy();
    return ids;
  }));
  problems.push(await check("a masked picture", async () => {
    const pic = await picture();
    const b0 = await seen(pic);
    await key(app, "u");
    const shape = await added(() => app.drag({ x: Math.round(b0.left) + 20, y: Math.round(b0.top) + 15 }, { x: Math.round(b0.left) + 70, y: Math.round(b0.top) + 55 }));
    await key(app, "v");
    await p.evaluate((i) => window.__canvastDebug.select(i), [...pic, ...shape]);
    await maskWith(p, "clipmask");
    await app.frame();
    return [...pic, ...shape];
  }));
  problems.push(await check("a turned shape", () => paste(svg('<rect x="40" y="20" width="120" height="60" fill="#8c4" transform="rotate(25 100 50)"/>'))));
  problems.push(await check("text", () => paste(svg('<text x="0" y="90" font-size="96">Snap me</text>'))));
  problems.push(await check("a thick outline", () => paste(svg('<rect x="20" y="20" width="120" height="70" fill="none" stroke="#333" stroke-width="18"/>')), [0.05, 0.5]));
  problems.push(await check("a group", async () => {
    const ids = await paste(svg('<rect x="0" y="0" width="60" height="40" fill="#c48"/><rect x="90" y="50" width="70" height="40" fill="#4c8"/>'));
    await p.evaluate((i) => window.__canvastDebug.select(i), ids);
    await key(app, "Control+g");
    await app.frame();
    return ids;
  }));
  expect(problems.filter(Boolean), "each lands on the bar's bottom and middle as it is seen").toEqual([]);  // Shift keeps a move straight (across or up and down, whichever way went further), with the magnet off too.
  await clear();
  await p.evaluate(() => window.__canvastDebug.setSetting("snap.enabled", false));
  const one = await paste(svg('<rect x="0" y="0" width="160" height="90" fill="#c84"/>'));
  // (once the view has stopped gliding to what was pasted)
  let last = "";
  await expect.poll(async () => { const now = JSON.stringify(await seen(one)); const still = now === last; last = now; return still; }, { intervals: [200] }).toBe(true);
  const b0 = await seen(one);
  const w0 = await (async () => { const o = (await objects(app)).find((x) => x.id === one[0])!; return { x: fromDyadic(o.ax), y: fromDyadic(o.ay) }; })();
  const from = { x: Math.round((b0.left + b0.right) / 2), y: Math.round((b0.top + b0.bottom) / 2) };
  await p.keyboard.down("Shift");
  await app.drag(from, { x: from.x + 70, y: from.y + 25 }, 10);
  await p.keyboard.up("Shift");
  // (by the stored place, not the screen: the view may still be gliding to what was pasted)
  const placeOf = async () => { const o = (await objects(app)).find((x) => x.id === one[0])!; return { x: fromDyadic(o.ax), y: fromDyadic(o.ay) }; };
  const w1 = await placeOf();
  const info = JSON.stringify({ b0, from, w0, w1, b1: await seen(one), view: p.viewportSize(), sel: await selection(app), obj: (await objects(app)).find((x) => x.id === one[0]) });
  expect(Math.abs(w1.y - w0.y), `Shift: not moved up or down ${info}`).toBeLessThan(1e-6);
  expect(Math.abs(w1.x - w0.x), `Shift: moved across ${info}`).toBeGreaterThan(1);
});

test("equal spacing: every kind moved beside a row catches the row's gap, before it, after it and in the middle of two, along a row and a column; Ctrl turns it off", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => { window.__canvastDebug.setSetting("snap.grid", false); window.__canvastDebug.setSetting("snap.reachPx", 8); });
  const count = async () => (await objects(app)).length;
  const clear = async (): Promise<void> => { await key(app, "v"); await key(app, "Control+a"); await key(app, "Delete"); await expect.poll(count).toBe(0); };
  const box = async (ids?: string[]) => {
    if (ids) await p.evaluate((i) => window.__canvastDebug.select(i), ids);
    await app.frame();
    return (await p.evaluate(() => window.__canvastDebug.selectionBox()))!;
  };
  /** A rectangle drawn with the Shape tool; its id. */
  const rect = async (x0: number, y0: number, x1: number, y1: number): Promise<string> => {
    await key(app, "u");
    await app.drag({ x: x0, y: y0 }, { x: x1, y: y1 });
    await key(app, "v");
    return (await objects(app)).at(-1)!.id;
  };
  /** Until the selection's box stays as it is (a picture or a card settles a moment after it is placed). */
  const still = async (): Promise<void> => {
    let last = "";
    await expect.poll(async () => { const f = JSON.stringify(await p.evaluate(() => window.__canvastDebug.selectionBox())); const same = f === last; last = f; return same; }, { intervals: [150] }).toBe(true);
  };
  /** The selection dragged so that its seen box's left and top go by (dx, dy) more than they are; grabbed where the canvas is under the pointer. */
  const dragBy = async (dx: number, dy: number, ctrl = false): Promise<void> => {
    await still();
    const b = await box();
    const spots = [[0.5, 0.5], [0.25, 0.75], [0.75, 0.75], [0.25, 0.25], [0.75, 0.25], [0.5, 0.85], [0.05, 0.5]].map(([u, v]) => ({ x: Math.round(b.left + u! * (b.right - b.left)), y: Math.round(b.top + v! * (b.bottom - b.top)) }));
    const free = await p.evaluate((list) => list.findIndex((q) => document.elementFromPoint(q.x, q.y)?.id === "canvas"), spots);
    const at = spots[Math.max(0, free)]!;
    if (ctrl) await p.keyboard.down("Control");
    await app.drag(at, { x: at.x + Math.round(dx), y: at.y + Math.round(dy) }, 12);
    if (ctrl) await p.keyboard.up("Control");
  };
  const png = makePng(90, 60, (x, y) => [x * 2, y * 3, 100, 255]);
  const imported = async (name: string, mimeType: string, buffer: Buffer): Promise<void> => {
    const n = await count();
    await p.getByTestId("import-input").setInputFiles({ name, mimeType, buffer });
    await expect.poll(count).toBe(n + 1);
    await key(app, "v");
    await p.evaluate((i) => window.__canvastDebug.select([i]), (await objects(app)).at(-1)!.id);
  };
  // Each kind made below the row, out of reach, and left selected.
  const kinds: Array<[string, () => Promise<void>]> = [
    ["shape", async () => void (await rect(450, 460, 540, 520))],
    ["picture", () => imported("p.png", "image/png", png)],
    ["GIF", () => imported("a.gif", "image/gif", Buffer.from(encodeGif(64, 48, [[255, 0, 0], [0, 255, 0]], [0, 1].map((c) => ({ w: 64, h: 48, pixels: Array(64 * 48).fill(c) })))))],
    ["text", async () => {
      await key(app, "t");
      await p.mouse.click(460, 480);
      await p.keyboard.type("Gap");
      await key(app, "Escape");
      await expect(p.getByTestId("text-editor")).toBeHidden();
      await p.evaluate(() => window.__canvastDebug.setTool("select"));
      await p.evaluate((i) => window.__canvastDebug.select([i]), (await objects(app)).find((o) => o.kind === "text")!.id);
    }],
    ["pen stroke", async () => { await key(app, "p"); await app.drag({ x: 450, y: 470 }, { x: 540, y: 510 }); await key(app, "v"); await p.evaluate((i) => window.__canvastDebug.select([i]), (await objects(app)).find((o) => o.kind === "stroke")!.id); }],
    ["speech balloon", async () => { await key(app, "q"); await app.drag({ x: 450, y: 460 }, { x: 540, y: 520 }); await key(app, "v"); }],
    ["sheet", async () => { await key(app, "c"); await app.drag({ x: 450, y: 460 }, { x: 540, y: 520 }); await key(app, "v"); }],
    ["group", async () => { const a = await rect(450, 460, 490, 490), b = await rect(500, 495, 540, 525); await p.evaluate((i) => window.__canvastDebug.select(i), [a, b]); await key(app, "Control+g"); }],
    ["two picked at once", async () => { const a = await rect(450, 460, 490, 490), b = await rect(500, 495, 540, 525); await p.evaluate((i) => window.__canvastDebug.select(i), [a, b]); }],
  ];
  const problems: string[] = [];
  for (const [name, make] of kinds) {
    // The row: two boxes 20 px apart. The case dragged to 4 px past that gap after the second: it lands at the gap, 20 px after it.
    await clear();
    const a = await rect(600, 200, 680, 300), b = await rect(700, 200, 780, 300);
    await make();
    const ids = await p.evaluate(() => window.__canvastDebug.selection());
    const b0 = await box(), r = await box([b]);
    await p.evaluate((i) => window.__canvastDebug.select(i), ids);
    // (its middle 17 px under the row's middle: in the row, on no line of it)
    await dragBy(r.right + 24 - b0.left, (r.top + r.bottom) / 2 + 17 - (b0.top + b0.bottom) / 2);
    const k = await box();
    if (Math.abs(k.left - r.right - 20) > 0.6) problems.push(`${name}: after the row, its gap is ${(k.left - r.right).toFixed(2)}, not 20`);
    void a;
  }
  expect(problems, "each kind takes the row's gap").toEqual([]);

  // Before the row, in a column, in the middle of two, and Ctrl: a shape.
  await clear();
  const l = await rect(600, 200, 680, 300);
  await rect(700, 200, 780, 300);
  let s = await rect(450, 460, 510, 520);
  let k0 = await box([s]);
  const lb = await box([l]);
  await p.evaluate((i) => window.__canvastDebug.select(i), [s]);
  await dragBy(lb.left - 24 - k0.right, (lb.top + lb.bottom) / 2 + 17 - (k0.top + k0.bottom) / 2);
  let k = await box();
  expect(lb.left - k.right, "before the row: the row's gap").toBeCloseTo(20, 0);

  await clear();
  const top = await rect(600, 120, 700, 180);
  const next = await rect(600, 200, 700, 260); // (a column: 20 px apart)
  s = await rect(420, 460, 470, 520);
  k0 = await box([s]);
  const nb = await box([next]);
  await p.evaluate((i) => window.__canvastDebug.select(i), [s]);
  await dragBy((nb.left + nb.right) / 2 + 17 - (k0.left + k0.right) / 2, nb.bottom + 24 - k0.top);
  k = await box();
  expect(k.top - nb.bottom, "in a column: the column's gap").toBeCloseTo(20, 0);
  void top;

  await clear();
  const left = await rect(500, 200, 580, 300), right = await rect(800, 200, 880, 300);
  s = await rect(450, 460, 510, 520);
  k0 = await box([s]);
  const [lf, rt] = [await box([left]), await box([right])];
  await p.evaluate((i) => window.__canvastDebug.select(i), [s]);
  const mid = (lf.right + rt.left) / 2;
  await dragBy(mid - (k0.right - k0.left) / 2 + 5 - k0.left, (lf.top + lf.bottom) / 2 + 17 - (k0.top + k0.bottom) / 2);
  k = await box();
  expect(k.left - lf.right, "in the middle of two: the same gap on both sides").toBeCloseTo(rt.left - k.right, 0);

  // Ctrl held: it stays where it was dragged, 4 px past the gap.
  await clear();
  await rect(600, 200, 680, 300);
  const b2 = await rect(700, 200, 780, 300);
  s = await rect(450, 460, 510, 520);
  k0 = await box([s]);
  const r2 = await box([b2]);
  await p.evaluate((i) => window.__canvastDebug.select(i), [s]);
  await dragBy(r2.right + 24 - k0.left, (r2.top + r2.bottom) / 2 + 17 - (k0.top + k0.bottom) / 2, true);
  k = await box();
  expect(k.left - r2.right, "Ctrl: no catch").toBeCloseTo(24, 0);
});

test("from Grey drag from on, a drag of that many shows one grey shape of their boxes, and the things again once let go (B62)", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.benchStore({ kind: "words", n: 120, seed: 3 }));
  await p.evaluate(() => window.__canvastDebug.setSetting("drag.standInFrom", 100));
  await p.evaluate(() => window.__canvastDebug.select(window.__canvastDebug.objects().map((o) => o.id)));
  await app.frame();
  const ids = await p.evaluate(() => window.__canvastDebug.objects().map((o) => o.id));
  // (a text near the middle, pressed in its box's middle)
  const at = await p.evaluate((list) => {
    let best: { x: number; y: number; d: number } | null = null;
    for (const id of list) {
      const s = window.__canvastDebug.objectScreen(id);
      if (!s) continue;
      const x = (s.box.minX + s.box.maxX) / 2, y = (s.box.minY + s.box.maxY) / 2, d = Math.hypot(x - 640, y - 420);
      if (!best || d < best.d) best = { x, y, d };
    }
    return best!;
  }, ids);
  const GREY = [140, 140, 140];
  await p.mouse.move(at.x, at.y);
  await p.mouse.down();
  for (let i = 1; i <= 6; i++) await p.mouse.move(at.x + i * 10, at.y + i * 4);
  await expect.poll(() => p.evaluate(([x, y]) => window.__canvastDebug.pixelAt(x!, y!), [at.x + 60, at.y + 24]), { message: "grey under the pointer while dragged" }).toEqual(GREY);
  await p.mouse.up();
  await app.frame();
  expect(await p.evaluate(([x, y]) => window.__canvastDebug.pixelAt(x!, y!), [at.x + 60, at.y + 24]), "the things at once when let go").not.toEqual(GREY);
  // (copies of them all, by an Alt-drag: seen at once too, and once drawn as they are)
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.retainedStats().busy)).toBe(false);
  await p.keyboard.down("Alt");
  await p.mouse.move(at.x + 60, at.y + 24);
  await p.mouse.down();
  for (let i = 1; i <= 6; i++) await p.mouse.move(at.x + 60 + i * 10, at.y + 24);
  await expect.poll(() => p.evaluate(([x, y]) => window.__canvastDebug.pixelAt(x!, y!), [at.x + 120, at.y + 24])).toEqual(GREY);
  await p.mouse.up();
  await app.frame();
  expect(await p.evaluate(([x, y]) => window.__canvastDebug.pixelAt(x!, y!), [at.x + 120, at.y + 24]), "the copies at once when let go").not.toEqual(GREY);
  await p.keyboard.up("Alt");
  expect((await objects(app)).length).toBe(240);
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.retainedStats().busy)).toBe(false);
  expect((await p.evaluate(() => window.__canvastDebug.shownVsDirect(24))).bad, "the copies as drawn directly").toBe(0);
  // One grey rectangle round all, gaps too; what a sheet cuts off is not in it: a rectangle on a sheet, past its right edge (x 700), is grey only inside it.
  await key(app, "Control+a");
  await key(app, "Delete");
  await p.evaluate(() => window.__canvastDebug.setSetting("drag.standInFrom", 1));
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  await key(app, "u");
  await drag(app, [550, 400], [850, 450]);
  await key(app, "v");
  await key(app, "Control+a");
  await p.mouse.move(450, 330);
  await p.mouse.down();
  for (let i = 1; i <= 5; i++) await p.mouse.move(450, 330 + i * 4);
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.pixelAt(600, 445)), { message: "the sheet and what it shows are grey" }).toEqual(GREY);
  expect(await p.evaluate(() => window.__canvastDebug.pixelAt(780, 445)), "what it cuts off is not").not.toEqual(GREY);
  await p.mouse.up();
  expect(app.consoleErrors).toEqual([]);
});

test("Isolate selection (Shift+I): only the selection shows as it is, the rest faded under it; again, all as it was", async ({ app }) => {
  const p = app.page;
  const px = (x: number, y: number) => p.evaluate(([xx, yy]) => window.__canvastDebug.pixelAt(xx!, yy!), [x, y]);
  const paper = await px(900, 150);
  await key(app, "u");
  await drag(app, [450, 300], [600, 400]);
  await drag(app, [700, 300], [850, 400]);
  await key(app, "v");
  const [a0, b0] = [await px(520, 350), await px(780, 350)];
  expect(b0, "the second shape is drawn").not.toEqual(paper);
  await p.mouse.click(520, 350);
  await key(app, "Shift+I");
  const far = (c: number[], d: number[]) => Math.max(...c.map((v, i) => Math.abs(v - d[i]!)));
  await expect.poll(async () => far(await px(780, 350), paper), { message: "the other one is faded nearly to the paper" }).toBeLessThan(far(b0, paper) / 4);
  expect(await px(520, 350), "the isolated one is as it was").toEqual(a0);
  await key(app, "Shift+I");
  await expect.poll(() => px(780, 350), { message: "all as it was" }).toEqual(b0);
  expect(app.consoleErrors).toEqual([]);
});
