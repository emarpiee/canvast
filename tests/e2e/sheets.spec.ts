import fs from "node:fs";
import { alignWith, exportWith, expect, openAdjust, sheetWith, test } from "./harness";
import type { App } from "./harness";
import type { Locator } from "@playwright/test";

/**
 * Sheets (ADR 0108): fixed areas of the canvas that hold what is drawn or moved onto them and cut it at their edge. Real mouse and
 * keyboard input; assertions read the stored objects and the painted pixels.
 */
type Obj = { id: string; kind: string; parent?: string; name?: string; container?: { clip: boolean; scale?: boolean }; fill: unknown; stroke: unknown };
const objs = async (app: App): Promise<Obj[]> => (await app.page.evaluate(() => window.__canvastDebug.objects())) as unknown as Obj[];
const key = (app: App, k: string) => app.page.keyboard.press(k);
const drag = async (app: App, a: [number, number], b: [number, number]) => {
  await app.drag({ x: a[0], y: a[1] }, { x: b[0], y: b[1] }, 8);
  await app.frame();
};
const click = async (app: App, x: number, y: number) => {
  await app.page.mouse.click(x, y);
  await app.frame();
};
const px = (app: App, x: number, y: number) => app.page.evaluate(([a, b]) => window.__canvastDebug.pixelAt(a!, b!), [x, y]);
/** The sheet at (400, 300) is picked by its name above its corner: the empty body of a sheet with things on it is ground, not the sheet. */
const pickSheet = async (app: App) => {
  await expect.poll(() => app.page.evaluate(() => window.__canvastDebug.itemLabels().length)).toBeGreaterThan(0);
  await click(app, 410, 291);
};
const selection = (app: App) => app.page.evaluate(() => window.__canvastDebug.selection());

/** Opens the Export dialog's More options, unless it is open (it stays as it was left, on this device). */
async function openMore(dlg: Locator): Promise<void> {
  const b = dlg.locator("[data-ex-more]");
  if ((await b.getAttribute("aria-expanded")) !== "true") await b.click();
}

test("a sheet drawn over objects takes the ones wholly inside it (above it, in one undo step), and not the ones it only crosses", async ({ app }) => {
  await key(app, "u");
  await drag(app, [450, 350], [520, 400]); // wholly inside the sheet drawn below
  await drag(app, [650, 350], [780, 420]); // crosses its right edge
  const [inside, crossing] = (await objs(app)).slice(-2) as [Obj, Obj];
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  let all = await objs(app);
  const sheet = all.find((o) => o.container)!;
  expect(all.find((o) => o.id === inside.id)!.parent, "the one inside is on the sheet").toBe(sheet.id);
  expect(all.find((o) => o.id === crossing.id)!.parent, "the one it only crosses is not").toBeUndefined();
  expect(all.findIndex((o) => o.id === sheet.id), "the sheet is behind what it holds").toBeLessThan(all.findIndex((o) => o.id === inside.id));
  await key(app, "v");
  await click(app, 150, 650);
  expect(await px(app, 485, 375), "what it holds is still in sight (not under the white sheet)").not.toEqual(await px(app, 420, 320));
  await key(app, "Control+z");
  await app.frame();
  all = await objs(app);
  expect(all.some((o) => o.container), "one undo takes the sheet away").toBe(false);
  expect(all.find((o) => o.id === inside.id)!.parent, "and gives the object back").toBeUndefined();
  expect(app.consoleErrors).toEqual([]);
});

test("a sheet holds what is drawn on it and cuts it at its edge; the Layers clip button shows what is outside", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  const sheet = (await objs(app)).at(-1)!;
  expect(sheet.container).toEqual({ clip: true });
  expect(sheet.name).toBe("Sheet 1");
  await key(app, "u");
  await drag(app, [550, 400], [850, 450]); // starts on the sheet, ends past its right edge
  const rect = (await objs(app)).at(-1)!;
  expect(rect.parent).toBe(sheet.id);
  await key(app, "v");
  await click(app, 150, 650); // nothing picked: a selection paints over the pixels
  const blue = await px(app, 600, 425);
  const bg = await px(app, 150, 650);
  expect(blue, "on the sheet").not.toEqual(bg);
  expect(await px(app, 800, 425), "the part past the sheet is cut").not.toEqual(blue); // (the grid shows there)
  await click(app, 800, 425);
  expect(await selection(app), "what is cut away cannot be picked").toEqual([]);
  await click(app, 600, 425);
  expect(await selection(app)).toEqual([rect.id]);
  // deep in a zoom (past where the sheet's own outline can be placed), what is on it is still there, not cut away
  await click(app, 150, 650);
  await p.mouse.move(620, 425);
  await p.mouse.down({ button: "middle" });
  await p.mouse.move(640, 400, { steps: 4 });
  await p.mouse.up({ button: "middle" });
  await app.frame();
  expect(await px(app, 640, 400), "the shape on the sheet, at the view's centre").toEqual(blue);
  await p.evaluate(() => window.__canvastDebug.jump(48));
  await app.frame();
  expect(await px(app, 640, 400), "48 levels in, the shape on the sheet is still drawn").toEqual(blue);
  await p.evaluate(() => window.__canvastDebug.jump(-48));
  await p.mouse.move(640, 400);
  await p.mouse.down({ button: "middle" });
  await p.mouse.move(620, 425, { steps: 4 });
  await p.mouse.up({ button: "middle" });
  await app.frame();
  // a blur spreads the shape, and the sheet cuts what it spreads past its edge too: just past the edge it looks as it did without the blur
  await click(app, 150, 650); // (nothing selected while the pixels are read)
  const past = await px(app, 704, 425);
  await click(app, 600, 425);
  await openAdjust(p);
  await p.locator('.adjust-pop [data-adj-num="blur"]').fill("100");
  await p.locator('.adjust-pop [data-adj-num="blur"]').blur();
  await expect.poll(async () => ((await objs(app)).find((o) => o.id === rect.id) as unknown as { adjust?: { blur?: number } }).adjust?.blur).toBe(100);
  await click(app, 150, 650);
  await app.frame();
  expect(await px(app, 704, 425), "the blur stops at the sheet's edge").toEqual(past);
  await key(app, "Control+z");

  // the Layers panel: the sheet is a row holding the rectangle, with a clip button
  await p.locator("[data-layers]").click();
  await expect(p.locator(".layers-panel [data-clip]")).toHaveCount(1);
  await p.locator(".layers-panel [data-clip]").click();
  await app.frame();
  await click(app, 150, 650);
  expect((await objs(app)).find((o) => o.id === sheet.id)!.container).toEqual({ clip: false });
  expect(await px(app, 800, 425), "no longer cut").toEqual(blue);
  await key(app, "Control+z");
  await app.frame();
  expect(await px(app, 800, 425)).not.toEqual(blue);
});

test("a sheet's adjustments are made on it and what is on it, as a frame's: its inner shadow falls over the shape that fills it, its colours change it", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  const sheet = (await objs(app)).at(-1)!;
  await key(app, "u");
  await drag(app, [402, 302], [720, 520]); // fills the sheet (cut at its edge)
  expect((await objs(app)).at(-1)!.parent).toBe(sheet.id);
  await key(app, "v");
  await click(app, 150, 650);
  const top = [550, 305] as const, mid = [550, 420] as const; // (just inside the top edge, where the inner shadow gathers; the middle)
  const [plainTop, plainMid] = [await px(app, ...top), await px(app, ...mid)];
  const set = async (k: string, v: string) => {
    await pickSheet(app);
    await openAdjust(p);
    await p.locator(`.adjust-pop [data-adj-num="${k}"]`).fill(v);
    await p.locator(`.adjust-pop [data-adj-num="${k}"]`).blur();
    await expect.poll(async () => ((await objs(app)).find((o) => o.id === sheet.id) as unknown as { adjust?: Record<string, number> }).adjust?.[k]).toBe(Number(v));
    await click(app, 150, 650);
  };
  const seen = (at: readonly [number, number]) => async () => { await app.frame(); return JSON.stringify(await px(app, ...at)); };
  await set("innerOpacity", "100");
  await expect.poll(seen(top), { message: "the inner shadow over the shape: darker at the edge" }).not.toBe(JSON.stringify(plainTop));
  expect(await seen(mid)(), "and not in the middle").toBe(JSON.stringify(plainMid));
  await key(app, "Control+z");
  await expect.poll(seen(top), { message: "one undo step" }).toBe(JSON.stringify(plainTop));
  await set("exposure", "-200");
  await expect.poll(seen(mid), { message: "the sheet's colours change the shape on it" }).not.toBe(JSON.stringify(plainMid));
  expect(app.consoleErrors).toEqual([]);
});

test("zoomed in deep and out again, a shape with a wide inner shadow and a sheet with one over what is on it keep the colour of the point zoomed at, all over the view (B71)", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown>) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>), [id, o] as const) as Promise<{ ok: boolean; made?: string[] }>;
  const vp = p.viewportSize()!, cx = Math.round(vp.width / 2), cy = Math.round(vp.height / 2);
  const shade = { innerOpacity: 100, innerBlur: 100, innerColor: "#ffffff" };
  // (the middle of the view is just inside the left edge of each, where the shadow is neither whole nor gone)
  const make = async (fill: string, x = cx - 10): Promise<string> => (await run("item.create", { kind: "rect", x, y: cy - 100, w: 300, h: 300, fill, stroke: null })).made![0]!;
  const home = await p.evaluate(() => window.__canvastDebug.camera());
  const near = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
  for (const kind of ["shape", "sheet", "pixelate"]) {
    const id = await make("#2040c0", kind === "pixelate" ? cx - 100 : undefined);
    await run("select.items", { ids: [id] });
    if (kind !== "shape") expect((await run("edit.sheet", {})).ok).toBe(true);
    expect((await run("picture.setAdjust", { values: kind === "pixelate" ? { pixelate: 60 } : shade })).ok).toBe(true);
    await run("select.none", {});
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.pictureSettled())).toBe(true);
    await app.frame();
    const ref = await px(app, cx, cy);
    if (kind === "pixelate") expect(near(ref, [32, 64, 192]), "its own colour").toBeLessThan(6);
    else expect(ref[0], `${kind}: shaded there`).toBeGreaterThan(50);
    expect(ref[0], `${kind}: not all white`).toBeLessThan(240);
    const wrong: string[] = [];
    for (const dz of [4, 6, 8, 12, 20, 28, 36, 37, 45, 80, 45, 37, 20, 8, 5]) {
      await p.evaluate(([c, dz]) => window.__canvastDebug.setCamera({ ...c, zi: c.zi + dz, pz: c.zi + dz }), [home, dz] as const);
      await expect.poll(() => p.evaluate(() => window.__canvastDebug.pictureSettled())).toBe(true);
      await app.frame();
      const at = await px(app, cx, cy), corner = await px(app, cx - 250, cy + 200);
      if (near(at, ref) > 12) wrong.push(`${dz}: ${at}`);
      if (dz >= 8 && near(corner, at) > 8) wrong.push(`${dz}: ${corner} away from the middle, ${at} in it`);
    }
    expect(wrong, `${kind}: ${ref} at home`).toEqual([]);
    await p.evaluate((c) => window.__canvastDebug.setCamera(c), home);
    await key(app, "Control+a");
    await key(app, "Delete");
  }
  expect(app.consoleErrors).toEqual([]);
});

test("moving onto and off a sheet changes what holds it; Ctrl+Alt+G puts picked objects on a new sheet and Release takes it away; a sheet moves with what is on it", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  const sheet = (await objs(app)).at(-1)!;
  await key(app, "u");
  await drag(app, [800, 300], [900, 400]);
  const a = (await objs(app)).at(-1)!;
  expect(a.parent).toBeUndefined();
  await key(app, "v");
  await click(app, 850, 350);
  await drag(app, [850, 350], [550, 400]); // let go on the sheet
  expect((await objs(app)).find((o) => o.id === a.id)!.parent).toBe(sheet.id);
  await drag(app, [550, 400], [850, 350]); // and off it again
  expect((await objs(app)).find((o) => o.id === a.id)!.parent).toBeUndefined();

  // a sheet around the picked object
  const n0 = (await objs(app)).length;
  await click(app, 850, 350);
  await key(app, "Control+Alt+g");
  const all = await objs(app);
  expect(all.length).toBe(n0 + 1);
  const made = all.find((o) => o.container && o.id !== sheet.id)!;
  expect(made.name).toBe("Sheet 2");
  expect(all.find((o) => o.id === a.id)!.parent).toBe(made.id);
  // releasing (the new sheet and what is on it are picked) keeps the object and takes the sheet away
  expect(await selection(app)).toContain(made.id);
  await sheetWith(p, "unsheet");
  const after = await objs(app);
  expect(after.length).toBe(n0);
  expect(after.find((o) => o.id === a.id)!.parent).toBeUndefined();
});

test("the name above a sheet picks it with what is on it, and dragging the name moves them together", async ({ app }) => {
  const p = app.page;
  const top = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box.minY;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  const sheet = (await objs(app)).at(-1)!;
  await key(app, "u");
  await drag(app, [450, 350], [550, 450]);
  const inner = (await objs(app)).at(-1)!;
  await key(app, "v");
  await click(app, 150, 650);
  const [s0, i0] = [await top(sheet.id), await top(inner.id)];
  await drag(app, [410, 291], [410, 341]); // on the name, which sits just above the top-left corner
  expect((await selection(app)).sort()).toEqual([sheet.id, inner.id].sort());
  expect((await top(sheet.id)) - s0).toBeCloseTo(50, 0);
  expect((await top(inner.id)) - i0).toBeCloseTo(50, 0);
});

test("resizing a sheet moves and stretches what is on it by its pin; Fit to contents takes the sheet in to what is on it", async ({ app }) => {
  const p = app.page;
  const box = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  const sheet = (await objs(app)).at(-1)!;
  await key(app, "u");
  await drag(app, [420, 350], [480, 450]); // B: keeps its left (the default pin)
  const b = (await objs(app)).at(-1)!;
  await drag(app, [610, 350], [670, 450]); // A: pinned to the right
  const a = (await objs(app)).at(-1)!;
  await key(app, "v");
  await click(app, 640, 400);
  await expect(p.locator("[data-pin-wrap]")).toBeVisible();
  await p.locator("[data-pin-h]").selectOption("right");
  expect((await objs(app)).find((o) => o.id === a.id)).toMatchObject({ constraint: { h: "right", v: "top" } });
  await click(app, 150, 650);

  const [a0, b0] = [await box(a.id), await box(b.id)];
  await pickSheet(app); // the sheet's name picks the sheet with what is on it
  await drag(app, [700, 400], [800, 400]); // its right side handle, 100 px out
  const sh = await box(sheet.id);
  expect(sh.maxX - sh.minX).toBeCloseTo(400, 0);
  expect((await box(b.id)).minX - b0.minX, "B stays by the left edge").toBeCloseTo(0, 0);
  expect((await box(a.id)).minX - a0.minX, "A follows the right edge").toBeCloseTo(100, 0);
  expect((await box(a.id)).maxX - (await box(a.id)).minX, "and keeps its size").toBeCloseTo(a0.maxX - a0.minX, 0);
  await key(app, "Control+z");
  expect((await box(a.id)).minX - a0.minX).toBeCloseTo(0, 0);

  // both: A stretches with the sheet
  await click(app, 640, 400);
  await p.locator("[data-pin-h]").selectOption("both");
  await pickSheet(app);
  await drag(app, [700, 400], [800, 400]);
  const stretched = (await box(a.id)).maxX - (await box(a.id)).minX;
  expect(Math.abs(stretched - (a0.maxX - a0.minX + 100)), "A stretched by about 100 (its outline is not stretched)").toBeLessThan(4);

  // fit: the sheet shrinks to what is on it
  await pickSheet(app);
  await sheetWith(p, "fitsheet");
  await app.frame();
  const fit = await box(sheet.id);
  const [ba, bb] = [await box(a.id), await box(b.id)];
  expect(fit.minX).toBeCloseTo(Math.min(ba.minX, bb.minX), 0);
  expect(fit.maxX).toBeCloseTo(Math.max(ba.maxX, bb.maxX), 0);
});

test("the Fill of a sheet selected with what is on it stays when its fill is taken away, and gives the sheet alone a colour", async ({ app }) => {
  const p = app.page;
  await key(app, "u");
  await drag(app, [560, 360], [640, 420]);
  const inner = (await objs(app))[0]!;
  await p.evaluate(() => window.__canvastDebug.setTool("sheet"));
  await drag(app, [500, 300], [720, 480]);
  await key(app, "v");
  const sheet = (await objs(app)).find((o) => o.id !== inner.id)!;
  await p.evaluate((ids) => window.__canvastDebug.select(ids), [sheet.id, inner.id]);
  const fillOf = async (id: string) => ((await objs(app)).find((o) => o.id === id) as unknown as { fill: unknown }).fill;
  const run = (paint: unknown) => p.evaluate((v) => window.__canvastDebug.runCommand("paint.set", { which: "fill", paint: v }), paint);
  const was = await fillOf(inner.id);
  await run(null);
  expect([await fillOf(sheet.id), await fillOf(inner.id)], "the sheet's alone").toEqual([null, was]);
  await expect(p.locator('[data-paint="fill"]')).not.toHaveAttribute("hidden");
  await run("#22c55e");
  expect([await fillOf(sheet.id), await fillOf(inner.id)]).toEqual(["#22c55e", was]);
  expect(app.consoleErrors).toEqual([]);
});

test("sheets in a group, as design tools: the group holds the sheets, what is on them stays on them; a click takes the group whole, a double-click goes in; its name is the one written", async ({ app }) => {
  const p = app.page;
  for (const x of [420, 720]) {
    await key(app, "u");
    await drag(app, [x + 60, 340], [x + 140, 400]);
    await p.evaluate(() => window.__canvastDebug.setTool("sheet"));
    await drag(app, [x, 280], [x + 220, 460]);
    await key(app, "Escape");
  }
  await key(app, "v");
  const all = await objs(app);
  const sheets = all.filter((o) => (o as unknown as { container?: unknown }).container), kids = all.filter((o) => (o as unknown as { parent?: string }).parent);
  expect([sheets.length, kids.length]).toEqual([2, 2]);
  const sel = () => p.evaluate(() => window.__canvastDebug.selection());
  const everything = all.map((o) => o.id).sort();
  await key(app, "Control+a");
  await key(app, "Control+g");
  const groups = async () => Object.fromEntries((await objs(app)).map((o) => [o.id, (o as unknown as { groups?: string[] }).groups?.length ?? 0]));
  expect(await groups(), "the sheets are grouped, not what is on them").toEqual(Object.fromEntries(all.map((o) => [o.id, sheets.some((s) => s.id === o.id) ? 1 : 0])));
  await p.waitForTimeout(300); // (the names are back once the view rests)
  await app.frame();
  expect((await p.evaluate(() => window.__canvastDebug.itemLabels())).map((l) => l.text), "one name: the group's").toEqual(["Group"]);
  const x0 = 420 + 100;
  await p.mouse.click(1150, 650);
  await expect.poll(sel).toEqual([]);
  await p.mouse.click(x0, 370);
  await expect.poll(sel, { message: "a click on what is on a sheet of it takes the group whole" }).toEqual(everything);
  const first = (kids[0] as unknown as { parent: string }).parent;
  await p.mouse.dblclick(x0, 370);
  await expect.poll(sel, { message: "a double-click goes in: the sheet" }).toEqual([first, kids[0]!.id].sort());
  const none = async () => { await key(app, "Escape"); await key(app, "Escape"); await p.mouse.click(1150, 650); await expect.poll(sel).toEqual([]); };
  await none();
  await app.drag({ x: 400, y: 500 }, { x: 500, y: 380 }, 6);
  await expect.poll(sel, { message: "a selection box that reaches into a grouped sheet takes the group" }).toEqual(everything);
  await none();
  await key(app, "Control+a");
  await key(app, "Control+Shift+g");
  expect(Object.values(await groups()), "ungrouped: the sheets are as they were").toEqual(all.map(() => 0));
  expect((await objs(app)).map((o) => (o as unknown as { parent?: string }).parent).filter(Boolean).length).toBe(2);
  // loose sheets and a selection box, as frames: one only reached gives what is touched on it; one all in the box comes whole, and then so does one reached
  await none();
  await app.drag({ x: 400, y: 500 }, { x: 500, y: 380 }, 6);
  await expect.poll(sel, { message: "reached: what is touched on it" }).toEqual([kids[0]!.id]);
  await none();
  await app.drag({ x: 400, y: 500 }, { x: 660, y: 260 }, 6);
  await expect.poll(sel, { message: "all in the box: the sheet" }).toEqual([first, kids[0]!.id].sort());
  await none();
  await app.drag({ x: 400, y: 500 }, { x: 750, y: 260 }, 6);
  await expect.poll(sel, { message: "and the one it reaches, whole" }).toEqual(everything);
  expect(app.consoleErrors).toEqual([]);
});

test("a group and a sheet, as design tools: one thing of it dragged stays in the group, off the sheet; the whole group dragged goes onto it, and off again", async ({ app }) => {
  const p = app.page;
  await key(app, "u");
  await drag(app, [420, 320], [480, 380]);
  await drag(app, [420, 420], [480, 480]);
  await key(app, "v");
  const [a, b] = (await objs(app)).map((o) => o.id);
  await key(app, "Control+a");
  await key(app, "Control+g");
  await p.evaluate(() => window.__canvastDebug.setTool("sheet"));
  await drag(app, [700, 280], [1000, 580]);
  const sheet = (await objs(app)).at(-1)!.id;
  await key(app, "v");
  const on = async () => Object.fromEntries((await objs(app)).map((o) => [o.id, (o as unknown as { parent?: string }).parent ?? null]));
  const select = (ids: string[]) => p.evaluate((x) => window.__canvastDebug.select(x), ids);
  await select([a!]);
  await app.drag({ x: 450, y: 350 }, { x: 850, y: 350 }, 8);
  expect((await on())[a!], "one of a group stays in it").toBeNull();
  await key(app, "Control+z");
  await select([a!, b!]);
  await app.drag({ x: 450, y: 350 }, { x: 850, y: 350 }, 8);
  expect(await on(), "the whole group goes onto the sheet").toEqual({ [a!]: sheet, [b!]: sheet, [sheet]: null });
  await app.drag({ x: 850, y: 350 }, { x: 450, y: 350 }, 8);
  expect(await on(), "and off it").toEqual({ [a!]: null, [b!]: null, [sheet]: null });
  expect(app.consoleErrors).toEqual([]);
});

test("a sheet on a sheet is picked first, as a frame in a frame; a double click goes into it; the pointer outlines what a click picks", async ({ app }) => {
  const p = app.page;
  await key(app, "c"); // (every press right of the dev panel)
  await drag(app, [400, 250], [900, 600]);
  const outer = (await objs(app)).at(-1)!;
  await drag(app, [500, 300], [800, 500]);
  const inner = (await objs(app)).at(-1)!;
  expect(inner.parent).toBe(outer.id);
  await key(app, "u");
  await drag(app, [550, 350], [700, 450]);
  const r = (await objs(app)).at(-1)!;
  expect(r.parent).toBe(inner.id);
  await key(app, "v");
  await click(app, 150, 650);
  // resting over the shape outlines the inner sheet, which a click picks (its left edge is drawn in the selection colour)
  const edge = await px(app, 500, 470);
  await p.mouse.move(600, 400);
  await expect.poll(async () => JSON.stringify(await px(app, 500, 470)), { message: "the inner sheet outlined" }).not.toBe(JSON.stringify(edge));
  await click(app, 600, 400);
  expect(await selection(app), "the inner sheet (with what is on it), not the outer one").toEqual([inner.id, r.id].sort());
  // the sheet selected, a click picks what is on it; Shift+Enter goes back to the sheet
  await click(app, 600, 400);
  expect(await selection(app), "a click in the selected sheet picks what is on it").toEqual([r.id]);
  await key(app, "Shift+Enter");
  const back = await selection(app);
  expect(back, "Shift+Enter: back to its sheet").toContain(inner.id);
  expect(back, "not the outer one").not.toContain(outer.id);
  // with nothing selected, a double click goes straight to what is on the inner sheet (a double click on it then edits its points, as in design tools)
  await click(app, 150, 650);
  await p.mouse.dblclick(600, 400);
  expect(await selection(app), "a double click goes into it").toEqual([r.id]);
  expect(app.consoleErrors).toEqual([]);
});

test("an object larger than its sheet fills it, fits in it or stretches to it (the Sheets menu), centred, one undo step each", async ({ app }) => {
  const p = app.page;
  const box = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  const near = (a: number, b: number, what: string) => expect(Math.abs(a - b), what).toBeLessThan(4); // (a shape's outline widens its box a little)
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]); // 3 : 2
  const sheet = (await objs(app)).at(-1)!;
  await key(app, "u");
  await drag(app, [450, 350], [850, 650]); // 4 : 3, past the sheet's edges
  const r = (await objs(app)).at(-1)!;
  expect(r.parent).toBe(sheet.id);
  await key(app, "v");
  await click(app, 500, 400);
  expect(await selection(app)).toEqual([r.id]);
  const sb = await box(sheet.id);
  const mid = (b: { minX: number; maxX: number; minY: number; maxY: number }) => [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2] as const;
  await sheetWith(p, "sheet.fitObject:stretch");
  let b = await box(r.id);
  near(b.minX, sb.minX, "stretch: left");
  near(b.maxX, sb.maxX, "stretch: right");
  near(b.minY, sb.minY, "stretch: top");
  near(b.maxY, sb.maxY, "stretch: bottom");
  await key(app, "Control+z");
  await sheetWith(p, "sheet.fitObject:fill");
  b = await box(r.id);
  near(b.maxX - b.minX, sb.maxX - sb.minX, "fill: as wide as the sheet");
  expect(b.maxY - b.minY, "and taller, its shape kept").toBeGreaterThan(sb.maxY - sb.minY + 10);
  near(mid(b)[1], mid(sb)[1], "fill: centred");
  // as in design tools: a thing that covers its whole sheet gives the sheet to a click; the sheet selected, a click picks the thing on it
  await click(app, 150, 650);
  await click(app, 550, 400);
  expect(await selection(app), "the covered sheet (with what is on it)").toContain(sheet.id);
  // its box is the sheet's own, not one stretched over what passes its edges
  await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.selectionBox()))?.bottom ?? 0, { message: "the box ends at the sheet" }).toBeLessThan(sb.maxY + 4);
  await click(app, 550, 400);
  expect(await selection(app), "then what covers it").toEqual([r.id]);
  await key(app, "Control+z");
  await sheetWith(p, "sheet.fitObject:fit");
  b = await box(r.id);
  near(b.maxY - b.minY, sb.maxY - sb.minY, "fit: as tall as the sheet");
  expect(b.maxX - b.minX, "and narrower, its shape kept").toBeLessThan(sb.maxX - sb.minX - 10);
  near(mid(b)[0], mid(sb)[0], "fit: centred");
  expect(app.consoleErrors).toEqual([]);
});

test("Attach: the picked objects follow the object clicked next when it moves; Detach lets them go (ADR 0109)", async ({ app }) => {
  const p = app.page;
  const left = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box.minX;
  await key(app, "u");
  await drag(app, [400, 300], [480, 380]);
  const a = (await objs(app)).at(-1)!;
  await drag(app, [600, 300], [680, 380]);
  const b = (await objs(app)).at(-1)!;
  await key(app, "v");
  await click(app, 440, 340); // A
  await p.locator('[data-ctx=\"attach\"]').click();
  await expect(p.getByText("Click the object to attach", { exact: false })).toBeVisible();
  await click(app, 640, 340); // B is the target
  expect((await objs(app)).find((o) => o.id === a.id)).toMatchObject({ attachmentTargetId: b.id });
  await click(app, 150, 650);
  const [a0, b0] = [await left(a.id), await left(b.id)];
  await click(app, 640, 340);
  expect((await selection(app)).sort(), "picking the target picks what follows it").toEqual([a.id, b.id].sort());
  await drag(app, [640, 340], [700, 440]);
  expect((await left(b.id)) - b0).toBeCloseTo(60, 0);
  expect((await left(a.id)) - a0, "A went along").toBeCloseTo(60, 0);
  await key(app, "Control+z");
  // detach: A alone, then moving B leaves it
  await click(app, 150, 650);
  await click(app, 440, 340);
  await p.locator('[data-ctx=\"detach\"]').click();
  expect(((await objs(app)).find((o) => o.id === a.id) as unknown as { attachmentTargetId: string | null }).attachmentTargetId).toBeNull();
  await click(app, 150, 650);
  await click(app, 640, 340);
  expect(await selection(app)).toEqual([b.id]);
});

test("a sheet has a shape, not a size: the Ratio field shows it (3 : 2), typing 16:9 or A4 portrait, a preset or Turn changes only the sheet, keeping its area, in one undo step (ADR 0147)", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  await key(app, "u");
  await drag(app, [420, 320], [500, 380]);
  const [sheet, rect] = (await objs(app)).slice(-2) as [Obj, Obj];
  await key(app, "v");
  await pickSheet(app); // the sheet (not the rectangle)
  const ratio = p.locator("[data-sheet-ratio]");
  await expect(ratio).toBeVisible();
  await expect(ratio).toHaveValue("3 : 2");
  const sb = async () => (await p.evaluate((id) => window.__canvastDebug.objectScreen(id), sheet.id))!.box;
  const shape = async () => { const b = await sb(); return { r: (b.maxX - b.minX) / (b.maxY - b.minY), area: (b.maxX - b.minX) * (b.maxY - b.minY) }; };
  const a0 = (await shape()).area;
  await ratio.fill("16:9");
  await ratio.press("Enter");
  await app.frame();
  await expect(ratio).toHaveValue("16 : 9");
  const s1 = await shape();
  expect(s1.r).toBeCloseTo(16 / 9, 1);
  expect(Math.abs(s1.area / a0 - 1), "the area is kept").toBeLessThan(0.02);
  expect((await objs(app)).length, "nothing was added or lost").toBe(2);
  expect(JSON.stringify((await objs(app)).find((o) => o.id === rect.id)), "what is on the sheet keeps its place and size").toBe(JSON.stringify(rect));
  await key(app, "Control+z");
  await app.frame();
  await expect(ratio).toHaveValue("3 : 2");
  // words work too, with the way up
  await ratio.fill("A4 portrait");
  await ratio.press("Enter");
  await app.frame();
  await expect(ratio).toHaveValue("1 : 1.414");
  // Turn: the same area on its side; a preset on a sheet that is upright stays upright
  await p.locator("[data-sheet-turn]").click();
  await app.frame();
  await expect(ratio).toHaveValue("1.414 : 1");
  await p.locator("[data-sheet-turn]").click();
  await p.locator("[data-sheet-preset]").selectOption({ label: "Video 16 : 9" });
  await app.frame();
  await expect(ratio).toHaveValue("9 : 16");
  expect(await p.locator("[data-sheet-preset]").inputValue()).toBe(""); // (ready for the next pick)
  // not a shape: the field goes back and says so
  await ratio.fill("nonsense");
  await ratio.press("Enter");
  await expect(p.getByTestId("toast")).toContainText("is not a shape");
  await expect(ratio).toHaveValue("9 : 16");
  await expect(p.locator("[data-sheet-scale]")).toBeVisible();
  // A shape has it too (not Scale contents, which is a sheet's): the rectangle on the sheet, 4 : 3 to 16 : 9, its area kept
  const rb = async () => { const b = (await p.evaluate((id) => window.__canvastDebug.objectScreen(id), rect.id))!.box; return { r: (b.maxX - b.minX) / (b.maxY - b.minY), area: (b.maxX - b.minX) * (b.maxY - b.minY) }; };
  await click(app, 460, 350);
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([rect.id]);
  await expect(ratio).toHaveValue("4 : 3");
  await expect(p.locator("[data-sheet-scale]")).toBeHidden();
  const ra = (await rb()).area;
  await p.locator("[data-sheet-preset]").selectOption({ label: "Video 16 : 9" });
  await app.frame();
  await expect(ratio).toHaveValue("16 : 9");
  expect((await rb()).r).toBeCloseTo(16 / 9, 1);
  expect(Math.abs((await rb()).area / ra - 1), "the area is kept").toBeLessThan(0.02);
  // A custom ratio: one dialog, its name first (empty, the next free name shown) and its ratio (the sheet's, typed here as a size in px);
  // listed under Custom and given as it was saved (upright here)
  const preset = p.locator("[data-sheet-preset]");
  await preset.selectOption("save");
  await expect(p.getByTestId("prompt-input-0")).toBeFocused();
  await expect(p.getByTestId("prompt-input-1")).toHaveValue("16 : 9");
  await p.getByTestId("prompt-input-0").fill("Story");
  await p.getByTestId("prompt-input-1").fill("1080 x 1920");
  await p.getByTestId("prompt-ok").click();
  await expect(preset.locator("optgroup[label=Custom] option", { hasText: "Story 9 : 16" })).toHaveCount(1);
  await preset.selectOption({ label: "Story 9 : 16" });
  await app.frame();
  await expect(ratio).toHaveValue("9 : 16");
  expect((await rb()).r).toBeCloseTo(1080 / 1920, 2);
  await expect(preset.locator("option[value=manage]")).toHaveCount(1);
  expect(app.consoleErrors).toEqual([]);
});

test("Scale contents makes what is on a sheet grow with it, whatever its pins say, by the ratio and by the handles, and belongs to its sheet (ADR 0133)", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  await key(app, "u");
  await drag(app, [420, 320], [500, 380]);
  const rect = (await objs(app)).at(-1)!;
  await key(app, "v");
  await pickSheet(app);
  const ratio = p.locator("[data-sheet-ratio]");
  await expect(ratio).toBeVisible();
  const width = async () => {
    const b = (await p.evaluate((id) => window.__canvastDebug.objectScreen(id), rect.id))!.box;
    return b.maxX - b.minX;
  };
  const w0 = await width();
  // without it, a new shape leaves what is on the sheet as it is
  await ratio.fill("3:1");
  await ratio.press("Enter");
  await app.frame();
  expect(await width()).toBeCloseTo(w0, 1);
  await key(app, "Control+z");
  await app.frame();
  // Scale contents: the same change grows what is on the sheet in the same proportion (3 : 1 at the same area: 1.414 times as wide)
  await p.locator("[data-sheet-scale]").click();
  await expect(p.locator("[data-sheet-scale]")).toHaveAttribute("aria-pressed", "true");
  expect((await objs(app)).find((o) => o.container)!.container, "kept with the sheet").toEqual({ clip: true, scale: true });
  await ratio.fill("3:1");
  await ratio.press("Enter");
  await app.frame();
  expect(Math.abs((await width()) - w0 * Math.SQRT2)).toBeLessThan(3); // (the outline of the shape keeps its own width)
  await key(app, "Control+z");
  await app.frame();
  expect(await width()).toBeCloseTo(w0, 1);
  // the same with the resize handle: dragging the right edge out by a third grows what is on the sheet by a third (Scale contents is still on)
  await drag(app, [700, 400], [800, 400]);
  await app.frame();
  expect(Math.abs((await width()) - (w0 * 4) / 3)).toBeLessThan(3);
  // it belongs to this sheet: another sheet starts without it, and the button shows the state of the sheet that is picked
  await key(app, "c");
  await drag(app, [900, 100], [1000, 160]);
  await key(app, "v");
  await expect(p.locator("[data-sheet-scale]")).toHaveAttribute("aria-pressed", "false");
  expect((await objs(app)).filter((o) => o.container).map((o) => o.container!.scale)).toEqual([true, undefined]);
  expect(app.consoleErrors).toEqual([]);
});

test("Scale contents on a sheet with sheets on it: its button is there and works, and what is on the inner one grows too", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 260], [800, 560]);
  await drag(app, [440, 300], [700, 500]);
  await key(app, "u");
  await drag(app, [460, 320], [540, 380]);
  await key(app, "v");
  const all = await objs(app);
  const shape = all.at(-1)!, outer = all.find((o) => o.container && !(o as unknown as { parent?: string }).parent)!;
  const boxOf = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  // (the sheet picked, with all that is on it, as a click on its name does)
  await p.evaluate((ids) => window.__canvastDebug.select(ids), all.map((o) => o.id));
  const button = p.locator("[data-sheet-scale]");
  await expect(button).toBeVisible();
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  const w0 = (await boxOf(shape.id)).maxX - (await boxOf(shape.id)).minX;
  const b = await boxOf(outer.id);
  await drag(app, [Math.round(b.maxX), Math.round(b.maxY)], [Math.round(b.maxX) + 200, Math.round(b.maxY) + 150]);
  await app.frame();
  const b1 = await boxOf(outer.id), s1 = await boxOf(shape.id);
  expect((s1.maxX - s1.minX) / w0, "as much as the sheet").toBeCloseTo((b1.maxX - b1.minX) / (b.maxX - b.minX), 1);
  expect((b1.maxX - b1.minX) / (b.maxX - b.minX)).toBeGreaterThan(1.3);
  expect(app.consoleErrors).toEqual([]);
});

test("the Scale tool (K) scales a sheet and everything on it together, without Scale contents, and is off again with V", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 260], [700, 460]);
  await drag(app, [440, 300], [640, 420]);
  await key(app, "u");
  await drag(app, [460, 320], [540, 380]);
  await key(app, "v");
  const all = await objs(app);
  const shape = all.at(-1)!, outer = all.find((o) => o.container && !(o as unknown as { parent?: string }).parent)!;
  const boxOf = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  const wide = async (id: string) => { const b = await boxOf(id); return b.maxX - b.minX; };
  await p.evaluate((ids) => window.__canvastDebug.select(ids), all.map((o) => o.id));
  const button = p.locator("[data-scale-tool]");
  await key(app, "k");
  await expect(button).toHaveAttribute("aria-checked", "true");
  await expect(p.locator('.rail [data-tool="select"]')).toHaveAttribute("aria-checked", "false");
  // (a side handle scales the whole, its shape kept)
  const s0 = await wide(shape.id), b = await boxOf(outer.id);
  await drag(app, [Math.round(b.maxX), Math.round((b.minY + b.maxY) / 2)], [Math.round(b.maxX) + 150, Math.round((b.minY + b.maxY) / 2)]);
  await app.frame();
  const b1 = await boxOf(outer.id), k = (b1.maxX - b1.minX) / (b.maxX - b.minX);
  expect(k).toBeGreaterThan(1.3);
  expect((b1.maxY - b1.minY) / (b.maxY - b.minY), "its shape kept").toBeCloseTo(k, 1);
  expect((await wide(shape.id)) / s0, "what is on the sheet on it, as much").toBeCloseTo(k, 1);
  // a balloon with words and a pattern on the inner sheet: all of them, as much
  await p.evaluate(() => window.__canvastDebug.select([]));
  const inner = all.find((o) => o.container && o.id !== outer.id)!;
  const ib = await boxOf(inner.id);
  await key(app, "q");
  await drag(app, [Math.round(ib.minX) + 150, Math.round(ib.minY) + 20], [Math.round(ib.minX) + 250, Math.round(ib.minY) + 90]);
  await p.mouse.dblclick(Math.round(ib.minX) + 200, Math.round(ib.minY) + 55);
  await p.keyboard.type("Hi there");
  await p.keyboard.press("Escape");
  await key(app, "v");
  await p.evaluate((id) => window.__canvastDebug.select([id]), inner.id);
  for (const [id, o] of [["pattern.choose", { generator: "ripple" }], ["pattern.make", {}]] as const) expect(await p.evaluate(([i, x]) => window.__canvastDebug.runCommand(i as string, x as Record<string, unknown>), [id, o] as const)).toMatchObject({ ok: true });
  const on = (await objs(app)).filter((o) => o.id !== outer.id);
  expect(on.filter((o) => o.kind === "text")).toHaveLength(1);
  expect(on.some((o) => (o as unknown as { gen?: unknown }).gen), "the pattern's pieces too").toBe(true);
  const sizes = async () => new Map(await Promise.all(on.map(async (o) => [o.id, await wide(o.id)] as const)));
  const was = await sizes();
  await p.evaluate(() => window.__canvastDebug.runCommand("edit.selectAll"));
  expect(await p.evaluate(() => window.__canvastDebug.runCommand("item.scale", { percent: 70 }))).toMatchObject({ ok: true });
  await app.frame();
  for (const [id, w] of await sizes()) expect(Math.abs(w - was.get(id)! * 0.7), `${on.find((o) => o.id === id)!.kind}: ${was.get(id)} to ${w}`).toBeLessThan(3);
  await key(app, "Control+z");
  await app.frame();
  // typed: half as big
  const s1 = await wide(shape.id);
  expect(await p.evaluate(() => window.__canvastDebug.runCommand("item.scale", { percent: 50 }))).toMatchObject({ ok: true });
  await app.frame();
  expect((await wide(shape.id)) / s1).toBeCloseTo(0.5, 1);
  await key(app, "v");
  await expect(button).toHaveAttribute("aria-checked", "false");
  expect(app.consoleErrors).toEqual([]);
});

test("a sheet resized with its handle takes what is on it along when deep in a zoom, where near objects are filed in different frames (Scale contents)", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setCamera({ cx: "0p0", cy: "0p0", zi: 16, zf: 0, pz: 16 }));
  await app.frame();
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  await key(app, "u");
  await drag(app, [420, 320], [500, 380]);
  const rect = (await objs(app)).at(-1)!;
  await key(app, "v");
  await pickSheet(app);
  await p.locator("[data-sheet-scale]").click();
  const width = async () => {
    const b = (await p.evaluate((id) => window.__canvastDebug.objectScreen(id), rect.id))!.box;
    return b.maxX - b.minX;
  };
  const w0 = await width();
  await drag(app, [700, 400], [800, 400]);
  expect(Math.abs((await width()) - (w0 * 4) / 3)).toBeLessThan(3);
  await key(app, "Control+z");
  await app.frame();
  expect(await width()).toBeCloseTo(w0, 1);
  // the shape and the place on the sheet are the same at any depth: a ratio, and per cent of the sheet
  const box = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  const sheet = (await objs(app)).at(-2)!;
  await expect(p.locator("[data-sheet-ratio]")).toHaveValue("3 : 2");
  await click(app, 450, 350);
  const x = p.locator("[data-on-x]");
  const sbox = await box(sheet.id);
  expect(Number(await x.inputValue()), "where it is, per cent of the sheet's width").toBeCloseTo((((await box(rect.id)).minX - sbox.minX) / (sbox.maxX - sbox.minX)) * 100, 0);
  const x0 = (await box(rect.id)).minX;
  await x.evaluate((e: HTMLInputElement) => e.blur()); // (a field being typed in does not scrub)
  const label = (await x.boundingBox())!; // (the field scrubs; its name is only a label)
  await p.mouse.move(label.x + 4, label.y + label.height / 2);
  await p.mouse.down();
  await p.mouse.move(label.x + 44, label.y + label.height / 2, { steps: 8 });
  await p.mouse.up();
  await app.frame();
  expect((await box(rect.id)).minX - x0, "40 dragged px move it 4 per cent of the sheet's 300 px").toBeGreaterThan(9);
  expect((await box(rect.id)).minX - x0).toBeLessThan(15);
  expect(app.consoleErrors).toEqual([]);
});

test("objects filed in different frames (one drawn deep in a zoom, one at home) can be put on one sheet, and the sheet can be fitted to them", async ({ app }) => {
  const p = app.page;
  await key(app, "u");
  await drag(app, [400, 300], [500, 380]); // at home
  await p.evaluate(() => window.__canvastDebug.setCamera({ cx: "3p-5", cy: "1p-5", zi: 20, zf: 0, pz: 20 }));
  await app.frame();
  await drag(app, [400, 300], [500, 380]); // deep: another size, another frame
  await key(app, "v");
  await key(app, "Control+a");
  await key(app, "Control+Alt+g");
  await app.frame();
  const all = await objs(app);
  const sheet = all.find((o) => o.container);
  expect(sheet, "a sheet was made, not a message about spaces").toBeDefined();
  expect(all.filter((o) => o.parent === sheet!.id)).toHaveLength(2);
  expect(app.consoleErrors).toEqual([]);
});

test("an object on a sheet shows where it is from the sheet's corner, and X, Y, W and H change it, in per cent of the sheet (ADR 0147)", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 300], [800, 560]);
  const sheet = (await objs(app)).at(-1)!;
  await key(app, "u");
  await drag(app, [440, 340], [540, 400]);
  const rect = (await objs(app)).at(-1)!;
  await key(app, "v");
  await click(app, 490, 370);
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([rect.id]);
  const box = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  const [sb, rb] = [await box(sheet.id), await box(rect.id)];
  const x = p.locator("[data-on-x]"), y = p.locator("[data-on-y]"), w = p.locator("[data-on-w]"), h = p.locator("[data-on-h]");
  await expect(x).toBeVisible();
  const [sw, sh] = [sb.maxX - sb.minX, sb.maxY - sb.minY];
  // the fields are per cent of the sheet: where it is from the corner, and how big
  expect(Number(await x.inputValue())).toBeCloseTo(((rb.minX - sb.minX) / sw) * 100, 0);
  expect(Number(await y.inputValue())).toBeCloseTo(((rb.minY - sb.minY) / sh) * 100, 0);
  expect(Number(await w.inputValue())).toBeCloseTo(((rb.maxX - rb.minX) / sw) * 100, 0);
  // X moves it (one undo step), W resizes it about its corner
  await x.fill("25");
  await x.press("Enter");
  await app.frame();
  expect(((await box(rect.id)).minX - sb.minX) / sw).toBeCloseTo(0.25, 2);
  expect((await box(rect.id)).minY).toBeCloseTo(rb.minY, 0);
  await w.fill("40");
  await w.press("Enter");
  await w.blur();
  await app.frame();
  const after = await box(rect.id);
  expect(Math.abs((after.maxX - after.minX) / sw - 0.4)).toBeLessThan(0.01); // (the box includes the outline)
  expect((after.minX - sb.minX) / sw).toBeCloseTo(0.25, 2);
  await key(app, "Control+z");
  await key(app, "Control+z");
  await app.frame();
  expect((await box(rect.id)).minX).toBeCloseTo(rb.minX, 0);
  // the fields X, Y, W and H scrub like the other numbers: drag the field to the right and the field grows (and the object moves)
  const x0 = Number(await x.inputValue());
  await x.evaluate((e: HTMLInputElement) => e.blur()); // (a field being typed in does not scrub)
  const label = (await x.boundingBox())!; // (the field scrubs; its name is only a label)
  await p.mouse.move(label.x + 4, label.y + label.height / 2);
  await p.mouse.down();
  await p.mouse.move(label.x + 44, label.y + label.height / 2, { steps: 8 });
  await p.mouse.up();
  await app.frame();
  expect(Number(await x.inputValue())).toBeGreaterThan(x0 + 2);
  expect(((await box(rect.id)).minX - sb.minX) / sw * 100).toBeCloseTo(Number(await x.inputValue()), 0);
  await key(app, "Control+z");
  await app.frame();
  // a sheet itself, or an object that is on none, has no such fields
  await click(app, 700, 520);
  await expect(x).toBeHidden();
  expect(app.consoleErrors).toEqual([]);
});

test("Export…: a sheet's shape becomes a size here (px, in, cm, mm at a resolution), the sides follow the ratio, and the file is exactly that size (ADR 0147)", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  await key(app, "u");
  await drag(app, [420, 320], [500, 380]);
  await key(app, "v");
  await pickSheet(app);
  await exportWith(p, "exportpic"); // (the Actions bar: the one place for Export…)
  const dlg = p.getByTestId("export-dialog");
  await expect(dlg).toBeVisible();
  await expect(p.getByTestId("export-shape")).toContainText("3 : 2");
  const w = dlg.locator('[data-ex="w"]'), h = dlg.locator('[data-ex="h"]');
  // it begins at the first size the shape is made for; typing one side makes the other follow the ratio
  await expect(w).toHaveValue("1800"); // (3 : 2 is the shape of a 4 × 6 in photo: that size is first)
  await expect(h).toHaveValue("1200");
  await w.fill("900");
  await expect(h).toHaveValue("600");
  await h.fill("400");
  await expect(w).toHaveValue("600");
  // inches at 300 ppi: 600 px is 2 in; typing 5 in gives 1500 px, and the other side follows
  await dlg.locator('[data-unit="in"]').click();
  await expect(w).toHaveValue("2");
  await w.fill("5");
  await expect(h).toHaveValue("3.33");
  await expect(dlg.locator("[data-ex-readout]")).toContainText("1500 × 1000 px");
  await expect(dlg.locator("[data-ex-readout]")).toContainText("5 × 3.33 in at 300 ppi"); // (the print size only in the unit chosen)
  // a resolution change keeps 5 in and changes the pixels
  await openMore(dlg); // (the resolution is among the less used choices, folded)
  await dlg.locator('[data-ex="dpi"]').selectOption("150");
  await expect(dlg.locator("[data-ex-readout]")).toContainText("750 × 500 px");
  // a size chip takes its pixels (and its resolution)
  await dlg.locator("[data-chip]", { hasText: "1080 px wide" }).click();
  await dlg.locator('[data-unit="px"]').click();
  await expect(w).toHaveValue("1080");
  await expect(h).toHaveValue("720");
  // the file is exactly that size
  const [download] = await Promise.all([p.waitForEvent("download"), dlg.locator('[data-ex="download"]').click()]);
  expect(download.suggestedFilename(), "named by the default pattern, {name}").toMatch(/^Sheet \d+\.png$/);
  const bytes = fs.readFileSync(await download.path());
  expect(bytes.readUInt32BE(16), "the width in the PNG header").toBe(1080);
  expect(bytes.readUInt32BE(20)).toBe(720);
  const phys = bytes.indexOf("pHYs");
  expect(phys, "the resolution is written in the file").toBeGreaterThan(0);
  expect(bytes.readUInt32BE(phys + 4), "150 ppi in pixels per metre").toBe(5906);
  // and it is the sheet: the rectangle where it is on it (a fifth across, a quarter down), the rest of the sheet white
  const at = await p.evaluate(async (b64) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/png" })); // (no fetch: the page may not make requests)
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const x = c.getContext("2d")!;
    x.drawImage(bmp, 0, 0);
    return { rect: [...x.getImageData(216, 180, 1, 1).data], blank: [...x.getImageData(900, 600, 1, 1).data] };
  }, bytes.toString("base64"));
  expect(at.rect[2]!, "blue where the rectangle is").toBeGreaterThan(at.rect[0]! + 60);
  expect(at.blank.slice(0, 3), "white elsewhere on the sheet").toEqual([255, 255, 255]);
  await expect(dlg.locator("[data-ex-note]")).toContainText("1080 × 720 px");
  // SVG is there when everything is vector, sized in the unit chosen
  await dlg.locator('[data-format="svg"]').click();
  await dlg.locator('[data-unit="in"]').click();
  const [svgDownload] = await Promise.all([p.waitForEvent("download"), dlg.locator('[data-ex="download"]').click()]);
  const svg = fs.readFileSync(await svgDownload.path(), "utf8");
  expect(svg, "1080 × 720 px at 150 ppi is 7.2 × 4.8 in").toContain('width="7.2in" height="4.8in"');
  await key(app, "Escape");
  await expect(dlg).toBeHidden();
  // Opened again it starts as last time; padding adds room round it (the width stays); Enter exports; Export again needs no dialog
  await exportWith(p, "exportpic");
  await expect(dlg.locator('[data-format="svg"]')).toHaveAttribute("aria-checked", "true");
  await dlg.locator('[data-format="png"]').click();
  await dlg.locator('[data-unit="px"]').click(); // (it opened in inches, as last time)
  await expect(w).toHaveValue("1080");
  await expect(dlg.locator("[data-chip]", { hasText: "1×" })).toHaveCount(1);
  await openMore(dlg);
  await expect(dlg.locator("[data-ex-dpi-hint]")).toBeVisible(); // (in px the resolution is only recorded)
  await expect(dlg.locator("[data-ex-readout]")).not.toContainText(" in ");
  await dlg.locator('[data-ex="pad"]').fill("10");
  await expect(h).toHaveValue("727"); // (1060 × 706.7 inside, 10 px round it)
  const [entered] = await Promise.all([p.waitForEvent("download"), dlg.locator('[data-ex="pad"]').press("Enter")]);
  expect(entered.suggestedFilename()).toMatch(/^Sheet \d+\.png$/);
  await key(app, "Escape");
  await expect(dlg).toBeHidden();
  const [again] = await Promise.all([p.waitForEvent("download"), exportWith(p, "exportagain")]);
  expect(again.suggestedFilename()).toMatch(/^Sheet \d+\.png$/);
  await expect(dlg).toHaveCount(0);
  expect(app.consoleErrors).toEqual([]);
});

test("Export… of picked shapes uses their box (with the outline) as the shape, and of a sheet deep in a zoom is as sharp and as right as at home", async ({ app }) => {
  const p = app.page;
  const dlg = p.getByTestId("export-dialog");
  const px = async (x: number, y: number, bytes: Buffer) =>
    p.evaluate(async ([b64, a, b]) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64 as string), (c) => c.charCodeAt(0))], { type: "image/png" }));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const g = c.getContext("2d")!;
      g.drawImage(bmp, 0, 0);
      return [...g.getImageData(a as number, b as number, 1, 1).data];
    }, [bytes.toString("base64"), x, y] as const);
  const exportPng = async (): Promise<Buffer> => {
    const [d] = await Promise.all([p.waitForEvent("download"), dlg.locator('[data-ex="download"]').click()]);
    return fs.readFileSync(await d.path());
  };
  // shapes: a 200 × 100 rectangle (2 : 1 and a bit for its outline) offers SVG, and the file has no sheet or canvas around it
  await p.evaluate(() => window.__canvastDebug.setCamera({ cx: "0p0", cy: "0p0", zi: 20, zf: 0, pz: 20 }));
  await app.frame();
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  await key(app, "u");
  await drag(app, [420, 320], [500, 380]);
  await key(app, "v");
  await pickSheet(app);
  await exportWith(p, "exportpic"); // (the Actions bar: the one place for Export…)
  await expect(p.getByTestId("export-shape")).toContainText("3 : 2");
  await dlg.locator('[data-ex="w"]').fill("1200");
  const deep = await exportPng();
  expect(deep.readUInt32BE(16)).toBe(1200);
  expect(deep.readUInt32BE(20)).toBe(800);
  expect((await px(240, 200, deep)).slice(0, 3), "the rectangle, a fifth across and a quarter down").not.toEqual([255, 255, 255]);
  expect((await px(1000, 700, deep)).slice(0, 3)).toEqual([255, 255, 255]);
  await key(app, "Escape");
  // the rectangle alone: its own box, SVG offered
  await click(app, 450, 350);
  await exportWith(p, "exportpic");
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-format="svg"]')).toBeVisible();
  const shape = await p.getByTestId("export-shape").innerText();
  expect(shape).toMatch(/Shape \d/);
  // the same shape as a PDF is drawn by its paths, not a picture of them (ADR 0153); a WebP carries its resolution (EXIF)
  await dlg.locator('[data-format="pdf"]').click();
  const pdf = (await exportPng()).toString("latin1");
  expect(pdf.startsWith("%PDF-1.4")).toBe(true);
  expect(pdf, "paths, no picture").toContain(" cm");
  expect(pdf).toMatch(/ c\n|\d l\n/);
  expect(pdf).not.toContain("/Subtype /Image");
  await dlg.locator('[data-format="webp"]').click();
  const webp = (await exportPng()).toString("latin1");
  expect(webp.slice(0, 4) + webp.slice(8, 16)).toBe("RIFFWEBPVP8X");
  expect(webp).toContain("EXIF");
  await key(app, "Escape");
  expect(app.consoleErrors).toEqual([]);
});

test("Alt+drag of a picked thing on a sheet drags a copy (the sheet under it is not picked instead); a click with Alt goes on to what is under it", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  const sheet = (await objs(app)).at(-1)!;
  await key(app, "u");
  await drag(app, [420, 320], [500, 380]);
  const rect = (await objs(app)).at(-1)!;
  await key(app, "v");
  await click(app, 460, 350);
  expect(await selection(app)).toEqual([rect.id]);
  const box = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  const r0 = await box(rect.id);
  await p.evaluate(() => window.__canvastDebug.setSetting("snap.enabled", false)); // (the copy alone: the sheet's middle, held within twice the reach, pulls it 10 px)
  await p.keyboard.down("Alt");
  await p.mouse.move(460, 350);
  await p.mouse.down();
  await p.mouse.move(560, 440, { steps: 8 });
  await p.mouse.up();
  await p.keyboard.up("Alt");
  await app.frame();
  const all = await objs(app);
  expect(all, "a copy was made").toHaveLength(3);
  const copy = all.find((o) => o.id !== sheet.id && o.id !== rect.id)!;
  expect((await box(rect.id)).minX, "the original stays").toBeCloseTo(r0.minX, 0);
  expect((await box(copy.id)).minX - r0.minX, "the copy moved with the drag").toBeCloseTo(100, 0);
  expect(await selection(app)).toEqual([copy.id]);
  // a click with Alt that does not move picks what is under the pointer
  await pickSheet(app);
  await p.keyboard.down("Alt");
  await p.mouse.click(540, 400);
  await p.keyboard.up("Alt");
  await app.frame();
  expect(await selection(app), "the copy was picked; Alt+click goes down to the sheet under it").not.toEqual([rect.id]);
  expect(app.consoleErrors).toEqual([]);
});

test("one thing on a sheet is aligned with its sheet (its parent), by the align buttons", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  const sheet = (await objs(app)).at(-1)!;
  await key(app, "u");
  await drag(app, [420, 320], [500, 380]);
  const rect = (await objs(app)).at(-1)!;
  await key(app, "v");
  await click(app, 150, 650);
  await click(app, 460, 350);
  expect(await selection(app)).toEqual([rect.id]);
  const box = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  const r0 = await box(rect.id);
  await alignWith(p, "align:centre");
  await app.frame();
  const [s, r] = [await box(sheet.id), await box(rect.id)];
  expect((r.minX + r.maxX) / 2, "centred across the sheet").toBeCloseTo((s.minX + s.maxX) / 2, 0);
  expect(r.minY, "and not moved up or down").toBeCloseTo(r0.minY, 0);
  await alignWith(p, "align:right");
  await app.frame();
  expect((await box(rect.id)).maxX, "the right edge on the sheet's").toBeCloseTo(s.maxX, 0);
  await key(app, "Control+z");
  await key(app, "Control+z");
  await app.frame();
  expect((await box(rect.id)).minX, "two undos: where it was").toBeCloseTo(r0.minX, 0);
  expect(app.consoleErrors).toEqual([]);
});

test("Export… of several sheets: each at the width chosen with its own shape, together as a ZIP or as the pages of one PDF", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [420, 300], [720, 500]); // 3 : 2
  await key(app, "c");
  await drag(app, [800, 300], [1000, 700]); // 1 : 2
  await key(app, "v");
  await key(app, "Control+a");
  await exportWith(p, "exportpic");
  const dlg = p.getByTestId("export-dialog");
  await expect(dlg).toBeVisible();
  await expect(dlg.locator(".ex-what")).toHaveText("2 sheets");
  await expect(dlg.locator('[data-ex="h"]')).toBeHidden(); // (each sheet has its own height)
  await dlg.locator('[data-ex="w"]').fill("600");
  await expect(dlg.locator("[data-ex-readout]")).toContainText("600 × 400 px");
  await expect(dlg.locator("[data-ex-readout]")).toContainText("600 × 1200 px");
  // the files' names by a pattern of tokens, shown before they are made; an extra @2x version shows in them too
  await dlg.locator('[data-ex="name"]').fill("{n}-{name}-{w}x{h}");
  await expect(dlg.getByTestId("export-names")).toContainText("01-Sheet");
  await openMore(dlg);
  await dlg.locator('[data-variant="2x"]').click();
  await expect(dlg.getByTestId("export-names")).toContainText("@2x.png");
  await dlg.locator('[data-variant="2x"]').click();
  const [zip] = await Promise.all([p.waitForEvent("download"), dlg.locator('[data-ex="download"]').click()]);
  expect(zip.suggestedFilename()).toMatch(/\.zip$/);
  const z = fs.readFileSync(await zip.path());
  const names = [...z.toString("latin1").matchAll(/(\d{2}-Sheet \d+-\d+x\d+\.png)/g)].map((m) => m[1]);
  expect(new Set(names).size, "a file for each sheet, named by the pattern with its size").toBe(2);
  expect(names.some((n) => n!.endsWith("600x400.png")) && names.some((n) => n!.endsWith("600x1200.png"))).toBe(true);
  // one left out without leaving the dialog: the other leaves alone, as a file of its own
  await dlg.locator('[data-mini="1"] .ex-frame').click(); // (anywhere on the picture, not only its box)
  await expect(dlg.getByTestId("export-count")).toHaveText("1 of 2 objects");
  await expect(dlg.locator('[data-mini="1"] [data-tick]')).not.toBeChecked();
  // the title says the same as the count, one file is no ZIP, and Copy works for the one picture
  await expect(dlg.locator(".ex-what")).toHaveText("1 of 2 sheets");
  await expect(dlg.getByTestId("export-names")).toHaveText(/^Saves as 01-Sheet \d+-600x\d+\.png$/);
  await expect(dlg.locator('[data-ex="copy"]')).toBeEnabled();
  await expect(dlg.locator('[data-mini="1"] .ex-out-tag')).toBeVisible(); // (it says so on the picture)
  await expect(dlg.locator('[data-mini="0"] .ex-out-tag')).toBeHidden();
  const [alone] = await Promise.all([p.waitForEvent("download"), dlg.locator('[data-ex="download"]').click()]);
  expect(alone.suggestedFilename()).toMatch(/^01-Sheet \d+-600x\d+\.png$/);
  // Shift+click sets a run like the last one clicked: the first left out too, then All brings them back
  await dlg.locator('[data-mini="0"] .ex-frame').click();
  await dlg.locator('[data-mini="1"] .ex-frame').click({ modifiers: ["Shift"] });
  await expect(dlg.getByTestId("export-count")).toHaveText("0 of 2 objects");
  await dlg.locator('[data-ex="all"]').click();
  await expect(dlg.getByTestId("export-count")).toHaveText("All 2 objects");
  await expect(dlg.locator(".ex-what")).toHaveText("2 sheets");
  // Copy takes one picture: greyed, and it says why beside it
  await expect(dlg.locator('[data-ex="copy"]')).toBeDisabled();
  await expect(dlg.locator("[data-ex-copywhy]")).toHaveText("Copy takes one picture: tick only one");
  // a double-click shows one large, with its file's size; Escape goes back to the list, the dialog still open (and the double-click left both in)
  await dlg.locator('[data-mini="1"] .ex-frame').dblclick();
  await expect(dlg.getByTestId("export-big")).toContainText("× 1200 px");
  await expect.poll(() => dlg.getByTestId("export-big").locator("canvas").evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(300);
  await p.keyboard.press("Escape");
  await expect(dlg.getByTestId("export-big")).toHaveCount(0);
  await expect(dlg).toBeVisible();
  await expect(dlg.getByTestId("export-count")).toHaveText("All 2 objects");
  // the same sheets as one PDF: a page each, at the physical size (600 px at 300 ppi is 2 in = 144 pt)
  await dlg.locator('[data-output="pdf"]').click();
  await expect(dlg.locator('[data-ex="copy"]')).toBeDisabled();
  // the pages follow the order shown: the first sheet moved later goes second
  await dlg.locator('[data-mini="0"] [data-move="1"]').click();
  await expect(dlg.locator('[data-mini="1"] .ex-page')).toHaveText("2");
  // and a picture can be dragged to where it should go: back to the front
  await dlg.locator('[data-mini="1"]').dragTo(dlg.locator('[data-mini="0"]'));
  await dlg.locator('[data-mini="0"] [data-move="1"]').click(); // (one more later again, so the PDF below is the other way round)
  const [pdf] = await Promise.all([p.waitForEvent("download"), dlg.locator('[data-ex="download"]').click()]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  const text = fs.readFileSync(await pdf.path()).toString("latin1");
  expect(text.startsWith("%PDF-1.4")).toBe(true);
  expect(text).toContain("/Count 2");
  expect(text).toContain("/MediaBox [0 0 144 96]");
  expect(text).toContain("/MediaBox [0 0 144 288]");
  expect(text.indexOf("/MediaBox [0 0 144 288]"), "the tall sheet is now the first page").toBeLessThan(text.indexOf("/MediaBox [0 0 144 96]"));
  await key(app, "Escape");
  expect(app.consoleErrors).toEqual([]);
});

test("Ctrl+click on the empty body of a sheet picks the sheet alone (not what is on it), and moving it carries what is on it", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  const sheet = (await objs(app)).at(-1)!;
  await key(app, "u");
  await drag(app, [420, 320], [500, 380]);
  const rect = (await objs(app)).at(-1)!;
  await key(app, "v");
  await click(app, 150, 650);
  await p.keyboard.down("Control");
  await p.mouse.click(600, 450);
  await p.keyboard.up("Control");
  expect(await selection(app), "the sheet, and only it").toEqual([sheet.id]);
  const box = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  const r0 = await box(rect.id);
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.itemLabels().length)).toBeGreaterThan(0);
  await drag(app, [412, 291], [512, 291]); // by its name
  expect((await box(rect.id)).minX - r0.minX, "what is on it went with it").toBeCloseTo(100, 0);
  expect(app.consoleErrors).toEqual([]);
});

test("Export… of many sheets lists every one of them for ordering, each with a small preview drawn when it is on screen", async ({ app }) => {
  const p = app.page;
  // 26 small sheets: more than get a drawn preview
  await key(app, "c");
  for (let i = 0; i < 26; i++) await drag(app, [420 + (i % 13) * 50, 300 + Math.floor(i / 13) * 120], [450 + (i % 13) * 50, 380 + Math.floor(i / 13) * 120]);
  await key(app, "v");
  await key(app, "Control+a");
  await exportWith(p, "exportpic");
  const dlg = p.getByTestId("export-dialog");
  await expect(dlg.locator("[data-mini]")).toHaveCount(26);
  await expect(dlg.locator("[data-ex-thumb]"), "a picture for every one").toHaveCount(26);
  await expect(dlg.locator('[data-mini="0"] [data-ex-thumb][data-ready]')).toHaveCount(1); // (those on screen are drawn first)
  const last = dlg.locator('[data-mini="25"]');
  await expect(last.locator("[data-ex-thumb][data-ready]"), "not drawn until it is on screen").toHaveCount(0);
  await last.scrollIntoViewIfNeeded();
  await expect(last.locator("[data-ex-thumb][data-ready]"), "drawn when it scrolls into view").toHaveCount(1);
  await last.locator('[data-move="-1"]').click(); // the last one moves earlier: it can be reached and moved
  await expect(dlg.locator('[data-mini="24"] .ex-page')).toHaveText("25");
  await key(app, "Escape");
  expect(app.consoleErrors).toEqual([]);
});

test("a sheet's handle dragged past its far side stops at a small size: the sheet stays", async ({ app }) => {
  const p = app.page;
  await key(app, "c");
  await drag(app, [400, 300], [700, 500]);
  await pickSheet(app);
  const id = (await objs(app)).find((o) => o.container)!.id;
  const size = async () => {
    const b = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
    return [Math.round(b.maxX - b.minX), Math.round(b.maxY - b.minY)];
  };
  await expect.poll(size).toEqual([300, 200]);
  for (const [from, to] of [[[700, 400], [200, 400]], [[400, 400], [900, 400]], [[550, 300], [550, 700]], [[700, 500], [200, 100]]] as Array<[[number, number], [number, number]]>) {
    await drag(app, from, to);
    await app.frame();
    const [w, h] = await size();
    expect(w, `${from} width`).toBeGreaterThanOrEqual(7);
    expect(h, `${from} height`).toBeGreaterThanOrEqual(7);
    await p.keyboard.press("Control+z");
    await expect.poll(size).toEqual([300, 200]);
  }
});

test("a sheet's handle resizes it from its far corner at any zoom, also where the sheet is in another frame than the view", async ({ app }) => {
  const p = app.page;
  const frame = async () => (await p.evaluate(() => window.__canvastDebug.selectionFrame()))!.corners;
  for (const zi of [-9, 8, 24]) {
    await p.evaluate((z) => window.__canvastDebug.setCamera({ cx: "0p0", cy: "0p0", zi: z, zf: 0, pz: z }), zi);
    await app.frame();
    await key(app, "c");
    await drag(app, [400, 300], [700, 500]);
    await key(app, "v");
    await p.evaluate((z) => window.__canvastDebug.setCamera({ cx: "0p0", cy: "0p0", zi: z, zf: 0, pz: z }), zi - 1);
    await app.frame();
    const before = await frame();
    const [cx, cy] = before[2]!;
    await drag(app, [cx, cy], [cx - 30, cy - 20]);
    await app.frame();
    const after = await frame();
    expect(Math.abs(after[0]![0] - before[0]![0]), `zoom ${zi}: the far corner stays`).toBeLessThan(3);
    expect(Math.abs(after[0]![1] - before[0]![1]), `zoom ${zi}: the far corner stays`).toBeLessThan(3);
    expect(after[2]![0], `zoom ${zi}: it got smaller`).toBeLessThan(cx - 5);
    await key(app, "Delete");
  }
});

test("several selected items: a sheet each, one undo step; and in Export, each on its own", async ({ app }) => {
  const p = app.page;
  await key(app, "u");
  await drag(app, [300, 300], [400, 380]);
  await drag(app, [500, 300], [600, 380]);
  // (a balloon and its words are one item)
  await key(app, "q");
  await drag(app, [700, 200], [920, 360]);
  await p.mouse.dblclick(810, 280);
  await p.keyboard.type("Hi");
  await click(app, 1100, 650);
  await key(app, "v");
  await key(app, "Control+a");
  await sheetWith(p, "eachsheet");
  await expect.poll(async () => (await objs(app)).filter((o) => o.container).length).toBe(3);
  await key(app, "Control+z");
  await expect.poll(async () => (await objs(app)).filter((o) => o.container).length).toBe(0);
  await key(app, "Control+a");
  await exportWith(p, "exportpic");
  await p.getByTestId("export-each").click();
  await expect(p.locator("[data-mini]")).toHaveCount(3);
  await expect(p.getByTestId("export-together")).toBeVisible();
});

test("auto layout: Shift+A puts the picked things on a sheet that lays them out in a row with their gap and hugs them; a shape drawn on it joins the row, deleting one closes the gap, dragging one past another reorders; the Layers badge and the Sheets menu switch it (ADR 0186)", async ({ app }) => {
  const p = app.page;
  type Laid = Obj & { container?: { clip: boolean; layout?: { flow: string; gap: number[]; hug: boolean[] } }; z: number };
  const laid = async (): Promise<Laid[]> => (await objs(app)) as Laid[];
  const boxOf = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", false)); // (the places below are exact)
  await key(app, "u");
  await drag(app, [400, 300], [460, 360]);
  await drag(app, [480, 300], [540, 360]);
  await drag(app, [560, 300], [620, 360]);
  const [s1, s2, s3] = (await objs(app)).slice(-3).map((o) => o.id) as [string, string, string];
  await key(app, "v");
  await key(app, "Control+a");
  // (with no sheet picked the Sheets menu offers the same, for a touch screen; the key does it here)
  await p.locator('[data-ctx="sheetmenu"]').click();
  await expect(p.locator('.pop-menu [data-id="autolayout"]')).toContainText("Auto layout sheet");
  await key(app, "Escape");
  await expect(p.locator(".pop-menu")).toHaveCount(0);
  await key(app, "Shift+A");
  await app.frame();
  const sheet = (await laid()).find((o) => o.container)!;
  expect(sheet.container!.layout!.flow, "a row, read from where they are").toBe("row");
  expect(sheet.container!.layout!.hug, "the new sheet hugs them").toEqual([true, true]);
  expect((await laid()).filter((o) => o.parent === sheet.id).map((o) => o.id).sort()).toEqual([s1, s2, s3].sort());
  expect(await selection(app)).toEqual([sheet.id]);
  const xs = async () => Promise.all([s1, s2, s3].map(async (id) => (await boxOf(id)).minX));
  expect((await xs()).map(Math.round)).toEqual([400, 480, 560]);
  const sb = await boxOf(sheet.id);
  expect([sb.minX, sb.minY, sb.maxX, sb.maxY].map(Math.round), "as large as the row").toEqual([400, 300, 620, 360]);
  // the Properties bar shows the layout of the picked sheet: the gap in px as seen (20)
  await expect(p.locator("[data-auto-layout]")).toBeVisible();
  await expect(p.locator('[data-layout-flow="row"]')).toHaveAttribute("aria-checked", "true");
  expect(Number(await p.locator('[data-layout-gap="0"]').inputValue())).toBeCloseTo(20, 0);
  // a shape drawn on the sheet joins the row where it is drawn (in the gap after the first), and the sheet grows round it
  await key(app, "u");
  await drag(app, [463, 320], [477, 340]);
  const s4 = (await objs(app)).find((o) => !o.container && ![s1, s2, s3].includes(o.id))!.id; // (not the last in the list: the layout deals the stacking order again)
  await key(app, "v");
  await app.frame();
  expect((await laid()).find((o) => o.id === s4)!.parent).toBe(sheet.id);
  expect(Math.round((await boxOf(s4)).minX), "second in the row").toBe(480);
  const w4 = (await boxOf(s4)).maxX - (await boxOf(s4)).minX;
  expect((await xs()).map(Math.round)).toEqual([400, Math.round(500 + w4), Math.round(580 + w4)]);
  expect(Math.round((await boxOf(sheet.id)).maxX), "the sheet grew by the shape and a gap").toBe(Math.round(640 + w4));
  // taken away, the gap closes (a click on it where the row put it: a small shape has no turning zone round it to take a click beside it)
  const b4 = await boxOf(s4);
  await click(app, Math.round((b4.minX + b4.maxX) / 2), Math.round((b4.minY + b4.maxY) / 2));
  expect(await selection(app)).toEqual([s4]);
  await key(app, "Delete");
  await app.frame();
  expect((await xs()).map(Math.round)).toEqual([400, 480, 560]);
  expect(Math.round((await boxOf(sheet.id)).maxX)).toBe(620);
  // the first dragged past the last goes last; one undo brings the order back
  await click(app, 430, 330);
  expect(await selection(app)).toEqual([s1]);
  await drag(app, [430, 330], [600, 330]); // (still on the sheet, its middle past the last one's)
  await app.frame();
  expect((await xs()).map(Math.round), "s2, s3, then s1").toEqual([560, 400, 480]);
  const z = (await laid()).filter((o) => [s1, s2, s3].includes(o.id)).map((o) => [o.id, o.z] as const);
  expect(z.find(([id]) => id === s1)![1], "the front one, first in Layers, is now the last in the row").toBeLessThan(z.find(([id]) => id === s3)![1]);
  await key(app, "Control+z");
  await app.frame();
  expect((await xs()).map(Math.round)).toEqual([400, 480, 560]);
  // the Layers badge turns it off and on again (the layout read from the row again); the Sheets menu does the same
  await p.locator("[data-layers]").click();
  const badge = p.locator(".layers-panel [data-auto-layout]");
  await expect(badge).toHaveAttribute("aria-pressed", "true");
  const look = (): Promise<string> => badge.evaluate((el) => `${getComputedStyle(el).color} ${getComputedStyle(el).opacity}`);
  const onLook = await look();
  await badge.click();
  await expect.poll(async () => (await laid()).find((o) => o.id === sheet.id)!.container!.layout).toBeUndefined();
  await expect.poll(look, "the badge looks off once off (B26)").not.toBe(onLook);
  await badge.click();
  await expect.poll(async () => (await laid()).find((o) => o.id === sheet.id)!.container!.layout?.flow).toBe("row");
  await pickSheet(app);
  await sheetWith(p, "autolayout");
  await expect.poll(async () => (await laid()).find((o) => o.id === sheet.id)!.container!.layout).toBeUndefined();
  expect(app.consoleErrors).toEqual([]);
});

test("auto layout, more (ADR 0193): live reflow while dragging, the gap handle, masonry, justified rows, grid tracks and spans, a sort rule, a saved layout", async ({ app }) => {
  const p = app.page;
  type Laid = Obj & { inLayout?: { span?: number[] }; container?: { clip: boolean; layout?: { flow: string; gap: number[]; rowHeight?: number; columns?: number; cols?: Array<{ size: string }>; sort?: string } } };
  const laid = async (): Promise<Laid[]> => (await objs(app)) as Laid[];
  const boxOf = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
  const shown = async (id: string) => (await p.evaluate((i) => window.__canvastDebug.shownBox(i), id))!;
  const layout = async () => (await laid()).find((o) => o.container)!.container!.layout!;
  await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", false));
  await key(app, "u");
  await drag(app, [400, 300], [460, 390]);
  await drag(app, [480, 300], [580, 360]);
  await drag(app, [600, 300], [650, 350]);
  await drag(app, [670, 300], [750, 420]);
  const [s1, s2, s3, s4] = (await objs(app)).slice(-4).map((o) => o.id) as [string, string, string, string];
  await key(app, "v");
  await key(app, "Control+a");
  await key(app, "Shift+A");
  await app.frame();
  // Dragged past the next one and not yet let go, the next one already takes its place; the stored places wait for the drop.
  await click(app, 430, 345);
  expect(await selection(app)).toEqual([s1]);
  await p.mouse.move(430, 345);
  await p.mouse.down();
  await p.mouse.move(560, 345, { steps: 8 });
  await expect.poll(async () => Math.round((await shown(s2)).minX)).toBe(400);
  expect(Math.round((await boxOf(s2)).minX), "nothing stored while dragging").toBe(480);
  await p.mouse.up();
  await app.frame();
  expect(Math.round((await boxOf(s2)).minX)).toBe(400);
  await key(app, "Control+z");
  await app.frame();
  // The gap handle between the first two: dragged, the gap follows, as its number in the bar.
  await pickSheet(app);
  expect((await layout()).gap[0] ?? 0).toBeCloseTo(20, 1);
  await drag(app, [470, 345], [480, 345]);
  await expect.poll(async () => Math.round((await layout()).gap[0] ?? 0)).toBe(30);
  // Masonry: every item one width; justified rows: one row height kept; a grid with a fixed first column and a spanning item.
  await p.locator('[data-layout-flow="masonry"]').click();
  await expect.poll(async () => new Set(await Promise.all([s1, s2, s3, s4].map(async (id) => Math.round((await boxOf(id)).maxX - (await boxOf(id)).minX)))).size).toBe(1);
  await p.locator('[data-layout-flow="justified"]').click();
  await expect.poll(async () => (await layout()).rowHeight ?? 0).toBeGreaterThan(0);
  await p.locator('[data-layout-flow="grid"]').click();
  // (a number of columns set, then emptied: chosen automatically again)
  await p.locator("[data-layout-columns]").fill("2");
  await p.locator("[data-layout-columns]").press("Enter");
  await expect.poll(async () => (await layout()).columns).toBe(2);
  await p.locator("[data-layout-columns]").fill("");
  await p.locator("[data-layout-columns]").press("Enter");
  await expect.poll(async () => (await layout()).columns).toBeUndefined();
  await expect(p.locator("[data-layout-colsby]")).toBeVisible();
  await p.locator("[data-layout-tracks]").click();
  await p.locator('button[data-track="c:0:fixed"]').click();
  await expect.poll(async () => (await layout()).cols?.[0]?.size).toBe("fixed");
  await key(app, "Escape");
  // A sort rule: the largest first, whatever was drawn first.
  await p.locator("[data-layout-sort]").selectOption("size");
  await expect.poll(async () => (await layout()).sort).toBe("size");
  // A layout kept as a style, offered again in its menu.
  await p.locator("[data-layout-styles]").click();
  await p.getByRole("menuitem", { name: /^Save layout style/ }).click();
  await p.locator("[data-layout-styles]").click();
  await expect(p.getByRole("menuitem", { name: /^Layout 1/ })).toBeVisible();
  await key(app, "Escape");
  // An item spans two columns of the grid.
  const [x, y] = await (async () => { const b = await boxOf(s3); return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]; })();
  await click(app, x, y);
  expect(await selection(app)).toEqual([s3]);
  await p.locator('[data-in-span="0"]').fill("2");
  await p.locator('[data-in-span="0"]').press("Enter");
  await expect.poll(async () => (await laid()).find((o) => o.id === s3)!.inLayout?.span).toEqual([2, 1]);
  expect(app.consoleErrors).toEqual([]);
});

test("Arrange and auto layout (ADR 0194): Keep it tidy makes the grid a sheet with auto layout; on such a sheet Align waits for the sheet and an Arrange order becomes its rule", async ({ app }) => {
  const p = app.page;
  type Laid = Obj & { container?: { clip: boolean; layout?: { flow: string; sort?: string } } };
  const laid = async (): Promise<Laid[]> => (await objs(app)) as Laid[];
  await p.evaluate(() => window.__canvastDebug.setSetting("snap.grid", false));
  await key(app, "u");
  await drag(app, [400, 300], [440, 340]);
  await drag(app, [500, 320], [600, 420]);
  await drag(app, [650, 300], [700, 360]);
  await key(app, "v");
  await key(app, "Control+a");
  await p.locator('[data-ctx="arrangemenu"]').click();
  await p.locator('.pop-menu [data-id="keeptidy"]').click();
  await p.locator('.pop-menu [data-id="grid:size"]').click();
  await key(app, "Escape");
  await expect.poll(async () => (await laid()).find((o) => o.container)?.container?.layout?.flow).toBe("grid");
  const sheet = (await laid()).find((o) => o.container)!;
  expect(sheet.container!.layout!.sort).toBe("size");
  expect((sheet.container!.layout as { columnsBy?: string }).columnsBy, "a layout made now chooses its columns by shape (ADR 0195)").toBe("shape");
  // Two of the things on it picked: lining them up waits for the sheet; an order is its rule.
  const [a, b] = (await laid()).filter((o) => o.parent === sheet.id);
  const mid = async (id: string): Promise<[number, number]> => { const bx = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box; return [(bx.minX + bx.maxX) / 2, (bx.minY + bx.maxY) / 2]; };
  await click(app, ...(await mid(a!.id)));
  await p.keyboard.down("Shift");
  await click(app, ...(await mid(b!.id)));
  await p.keyboard.up("Shift");
  expect((await selection(app)).sort()).toEqual([a!.id, b!.id].sort());
  await p.locator('[data-ctx="alignmenu"]').click();
  await expect(p.locator('.pop-menu [data-id="align:left"]')).toBeDisabled();
  await key(app, "Escape");
  await p.locator('[data-ctx="arrangemenu"]').click();
  await p.locator('.pop-menu [data-id="grid:name-asc"]').click();
  await expect.poll(async () => (await laid()).find((o) => o.id === sheet.id)!.container!.layout!.sort).toBe("name-asc");
  await key(app, "Escape");
  expect(app.consoleErrors).toEqual([]);
});

test("comic page (ADR 0206): the Panel tool makes a page laid out in panels; a drag across a panel cuts it, a gutter dragged moves the panels on both sides, a double-click on a gutter merges two; each one undo step", async ({ app }) => {
  const p = app.page;
  type Comic = Obj & { container?: { clip: boolean; comic?: { gutter: number } } };
  const panels = async () => ((await objs(app)) as Comic[]).filter((o) => o.container && !o.container.comic);
  const boxOf = (id: string) => p.evaluate((i) => window.__canvastDebug.objectScreen(i)!.box, id);
  await key(app, "j");
  await drag(app, [420, 120], [780, 600]);
  const page = ((await objs(app)) as Comic[]).find((o) => o.container?.comic);
  expect(page, "a page").toBeTruthy();
  expect(page!.name).toMatch(/^Page \d+$/);
  await expect.poll(async () => (await panels()).length, { message: "Six, the default layout" }).toBe(6);
  for (const o of await panels()) expect(o.parent).toBe(page!.id);
  for (const o of await panels()) expect((o as unknown as { stroke: unknown }).stroke, "black borders, on any canvas").toBe("#000000");
  // The cursor says what a drag does: on a panel it cuts, on a gutter it moves it, off the page it makes a page.
  {
    const [c1, c2] = await Promise.all(["Panel 1", "Panel 2"].map(async (n) => boxOf((await panels()).find((o) => o.name === n)!.id)));
    const cursorAt = async (x: number, y: number) => {
      await p.mouse.move(x - 4, y);
      await p.mouse.move(x, y);
      return p.locator(".canvas-surface[data-tool-cursor]").first().getAttribute("data-tool-cursor");
    };
    await expect.poll(() => cursorAt((c1!.minX + c1!.maxX) / 2, (c1!.minY + c1!.maxY) / 2)).toBe("cut");
    await expect.poll(() => cursorAt((c1!.maxX + c2!.minX) / 2, (c1!.minY + c1!.maxY) / 2)).toBe("gutter");
    await expect.poll(() => cursorAt(c2!.maxX + 120, (c1!.minY + c1!.maxY) / 2)).toBe("panel");
  }
  // Margin on the selected page: the panels' outer edges move in, the gutters between them stay; one undo step.
  await p.evaluate((id) => window.__canvastDebug.select([id]), page!.id);
  const [m1, m2] = await Promise.all(["Panel 1", "Panel 2"].map(async (n) => boxOf((await panels()).find((o) => o.name === n)!.id)));
  await p.evaluate(() => window.__canvastDebug.runCommand("comic.setOption", { name: "margin", value: "100" }, "test"));
  await expect.poll(async () => Math.round((await boxOf((await panels()).find((o) => o.name === "Panel 1")!.id)).minX - m1!.minX), { message: "the margin moved panel 1's outer edge in" }).toBeGreaterThan(4);
  const [n1, n2] = await Promise.all(["Panel 1", "Panel 2"].map(async (n) => boxOf((await panels()).find((o) => o.name === n)!.id)));
  expect(Math.abs((n2!.minX - n1!.maxX) - (m2!.minX - m1!.maxX)), "the gutter between them stays").toBeLessThan(1);
  await key(app, "Control+z");
  await expect.poll(async () => Math.round((await boxOf((await panels()).find((o) => o.name === "Panel 1")!.id)).minX)).toBe(Math.round(m1!.minX));
  // A cut: Shift down the middle of the first panel, as a knife does.
  const first = (await panels()).find((o) => o.name === "Panel 1")!;
  const b = await boxOf(first.id);
  const mx = Math.round((b.minX + b.maxX) / 2);
  await p.keyboard.down("Shift");
  await drag(app, [mx, Math.round(b.minY) + 4], [mx + 3, Math.round(b.maxY) - 4]);
  await p.keyboard.up("Shift");
  await expect.poll(async () => (await panels()).length).toBe(7);
  const halves = (await panels()).filter((o) => o.id === first.id || o.name === "Panel 7");
  expect(halves).toHaveLength(2);
  const [l, r] = await Promise.all(halves.map((o) => boxOf(o.id)));
  expect(Math.abs(l!.minY - r!.minY), "cut straight down: as tall as each other").toBeLessThan(2);
  // A gutter: between the first and second rows, under the right column; dragged down, the panel above grows and the one below shrinks.
  const right = (await panels()).find((o) => o.name === "Panel 2")!, below = (await panels()).find((o) => o.name === "Panel 4")!;
  const [ra, rb] = [await boxOf(right.id), await boxOf(below.id)];
  const gx = Math.round((ra.minX + ra.maxX) / 2), gy = Math.round((ra.maxY + rb.minY) / 2);
  await drag(app, [gx, gy], [gx, gy + 20]);
  await expect.poll(async () => Math.round((await boxOf(right.id)).maxY - ra.maxY)).toBeGreaterThan(14);
  expect(Math.round((await boxOf(below.id)).minY - rb.minY)).toBeGreaterThan(14);
  // A click on a gutter's middle handle chooses it: Gutter then widens that gutter alone (row three's), not the others (row two's, which the
  // move above made one with row one's: panel 2 now reaches down beside panel 3).
  const [g3, g5, g6] = await Promise.all(["Panel 3", "Panel 5", "Panel 6"].map(async (n) => boxOf((await panels()).find((o) => o.name === n)!.id)));
  const want = { x: (g5!.maxX + g6!.minX) / 2, y: (g5!.minY + g5!.maxY) / 2 };
  const ch = await p.evaluate(() => window.__canvastDebug.comicHandles());
  const bar = ch.handles.filter((h) => h.what === "move").sort((a, b) => Math.hypot(a.x - want.x, a.y - want.y) - Math.hypot(b.x - want.x, b.y - want.y))[0];
  expect(bar && Math.hypot(bar.x - want.x, bar.y - want.y), `the middle handle between panels 5 and 6: ${JSON.stringify(ch.handles)}`).toBeLessThan(6);
  await p.mouse.click(Math.round(bar!.x), Math.round(bar!.y));
  await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.comicHandles())).chosen, { message: "the click chose that gutter" }).not.toBeNull();
  await p.evaluate(() => window.__canvastDebug.runCommand("comic.setOption", { name: "gutter", value: "80" }, "test"));
  await expect.poll(async () => Math.round((await boxOf((await panels()).find((o) => o.name === "Panel 5")!.id)).maxX)).toBeLessThan(Math.round(g5!.maxX) - 4);
  expect(Math.round((await boxOf((await panels()).find((o) => o.name === "Panel 3")!.id)).maxX), "another row's gutter stays").toBe(Math.round(g3!.maxX));
  await key(app, "Control+z");
  // A double-click on the gutter between the two panels of the last row merges them.
  const [p5, p6] = await Promise.all(["Panel 5", "Panel 6"].map(async (n) => boxOf((await panels()).find((o) => o.name === n)!.id)));
  await p.mouse.dblclick(Math.round((p5!.maxX + p6!.minX) / 2), Math.round((p5!.minY + p5!.maxY) / 2));
  await expect.poll(async () => (await panels()).length).toBe(6);
  // each one undo step: the merge, the gutter, the cut
  await key(app, "Control+z");
  await expect.poll(async () => (await panels()).length).toBe(7);
  await key(app, "Control+z");
  await expect.poll(async () => Math.round((await boxOf(right.id)).maxY)).toBe(Math.round(ra.maxY));
  await key(app, "Control+z");
  await expect.poll(async () => (await panels()).length).toBe(6);
  // Saved as a style, the page lays another layout out its way again: its panels and shape
  await p.evaluate((id) => window.__canvastDebug.select([id]), page!.id);
  await p.evaluate(() => window.__canvastDebug.runCommand("comic.saveStyle", {}, "test"));
  const comicStyles = () => p.evaluate(() => (window.__canvastDebug.styles() as Array<{ kind: string; id?: string }>).filter((x) => x.kind === "comic"));
  await expect.poll(async () => (await comicStyles()).length).toBe(1);
  await p.evaluate(() => window.__canvastDebug.runCommand("comic.setOption", { name: "layout", value: "four" }, "test"));
  await expect.poll(async () => (await panels()).length).toBe(4);
  const sid = (await comicStyles())[0]!.id;
  await p.evaluate((v) => window.__canvastDebug.runCommand("comic.setOption", { name: "layout", value: v }, "test"), `style:${sid}`);
  await expect.poll(async () => (await panels()).length, { message: "the saved page's panels" }).toBe(6);
  expect(app.consoleErrors).toEqual([]);
});
