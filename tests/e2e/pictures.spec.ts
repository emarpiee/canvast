import { exportWith, expect, outlineShapes, test, styleKind, openAdjust, saveSettings, settingsTaken, command } from "./harness";
import type { App } from "./harness";
import { makePng } from "./png";
import { encodeGif } from "./gif";
import { makeWebm } from "./video";

/**
 * Pictures on the canvas (ADR 0118): crop, and non-destructive adjustments. Real input; assertions read the stored objects and pixels.
 */
type Pic = { id: string; kind: string; w: number; h: number; crop?: { x: number; y: number; w: number; h: number }; flipX?: true; flipY?: true; adjust?: Record<string, number> };
const objs = async (app: App): Promise<Pic[]> => (await app.page.evaluate(() => window.__canvastDebug.objects())) as unknown as Pic[];
const boxOf = async (app: App, id: string) => (await app.page.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
const px = (app: App, x: number, y: number) => app.page.evaluate(([a, b]) => window.__canvastDebug.pixelAt(a!, b!), [x, y]);
const PIC = makePng(120, 80, (x, y) => [x * 2, y * 3, 100, 255]);

async function place(app: App, name = "pic.png", buffer = PIC): Promise<Pic> {
  const before = (await objs(app)).length;
  await app.page.getByTestId("import-input").setInputFiles({ name, mimeType: "image/png", buffer });
  await expect.poll(async () => (await objs(app)).length).toBe(before + 1);
  await app.frame();
  return (await objs(app)).at(-1)!;
}

/** The Adjust panel is a dock panel: the button shows it, and it stays (ADR 0123). */
test("crop: the picture's handles move its window, what stays does not move, pulling back out restores it, one undo each", async ({ app }) => {
  const p = app.page;
  const pic = await place(app);
  await p.keyboard.press("v");
  const b0 = await boxOf(app, pic.id);
  await p.mouse.click(Math.round((b0.minX + b0.maxX) / 2), Math.round((b0.minY + b0.maxY) / 2));
  await p.getByRole("button", { name: "Crop the picture" }).click();
  await expect(p.getByRole("button", { name: "Crop the picture" })).toHaveAttribute("aria-pressed", "true");
  const midY = Math.round((b0.minY + b0.maxY) / 2);
  await app.drag({ x: Math.round(b0.maxX), y: midY }, { x: Math.round(b0.maxX) - 80, y: midY }, 6);
  const c1 = (await objs(app)).find((o) => o.id === pic.id)!;
  expect(c1.crop, "cut in from the right").toBeTruthy();
  expect(c1.crop!.w).toBeLessThan(120);
  expect(c1.crop!.x).toBe(0);
  const b1 = await boxOf(app, pic.id);
  expect(b1.minX, "what is left has not moved").toBeCloseTo(b0.minX, 0);
  expect(b0.maxX - b1.maxX, "and the box follows the cut").toBeGreaterThan(70);
  // crop mode looks unlike resizing: what is cut away shows faintly beside the window, and is gone when cropping ends
  const ghostAt = [Math.round(b1.maxX) + 30, Math.round(b1.minY) + 15] as const;
  const bg = await px(app, 60, 650);
  expect(await px(app, ghostAt[0], ghostAt[1]), "the cut-away part shows").not.toEqual(bg);
  await expect(p.locator(".rail"), "the floating bars step aside while cropping").toBeHidden();
  // from the left too: the picture's own left edge stays where the cut leaves it
  const leftNow = Math.round(b1.minX);
  await app.drag({ x: leftNow, y: midY }, { x: leftNow + 40, y: midY }, 6);
  const c2 = (await objs(app)).find((o) => o.id === pic.id)!;
  expect(c2.crop!.x).toBeGreaterThan(0);
  const b2 = await boxOf(app, pic.id);
  expect(b2.minX - b1.minX).toBeGreaterThan(30);
  // the pixel at the middle of what is left is the one it was before the cut
  await p.keyboard.press("Enter");
  await expect(p.getByRole("button", { name: "Crop the picture" })).toHaveAttribute("aria-pressed", "false");
  await expect(p.locator(".rail")).toBeVisible();
  await p.mouse.click(60, 650);
  expect(await px(app, ghostAt[0], ghostAt[1]), "and is gone when cropping ends").toEqual(await px(app, 60, 650));
  // undo the two crops one by one, then crop and show the whole picture with the button
  await p.keyboard.press("Control+z");
  expect((await objs(app)).find((o) => o.id === pic.id)!.crop!.x).toBe(0);
  await p.keyboard.press("Control+z");
  expect((await objs(app)).find((o) => o.id === pic.id)!.crop).toBeUndefined();
  await p.keyboard.press("Control+Shift+z");
  await p.mouse.click(Math.round(b1.minX + 10), midY);
  await p.getByRole("button", { name: "Show the whole picture" }).click();
  const whole = (await objs(app)).find((o) => o.id === pic.id)!;
  expect(whole.crop).toBeUndefined();
  const bw = await boxOf(app, pic.id);
  expect(bw.maxX - bw.minX).toBeCloseTo(b0.maxX - b0.minX, 0);
  expect(bw.minX).toBeCloseTo(b0.minX, 0);
  // a cropped edge snaps to a line near it (here a shape's side under the picture), as a resized one does
  await p.keyboard.press("u");
  await app.drag({ x: Math.round(bw.minX) + 10, y: Math.round(bw.maxY) + 40 }, { x: Math.round(bw.minX) + 63, y: Math.round(bw.maxY) + 90 }, 4);
  const shape = (await objs(app)).at(-1)!;
  const sb = await boxOf(app, shape.id);
  await p.keyboard.press("v");
  await p.mouse.click(Math.round(bw.minX + 10), midY);
  await p.getByRole("button", { name: "Crop the picture" }).click();
  await app.drag({ x: Math.round(bw.maxX), y: midY }, { x: Math.round(sb.maxX) + 3, y: midY }, 6);
  expect(Math.abs((await boxOf(app, pic.id)).maxX - sb.maxX), "the edge is on the shape's side").toBeLessThan(1);
  expect(app.consoleErrors).toEqual([]);
});

test("flip: the picture is mirrored in its box, crop cuts the side that is seen, Reset flip is there only while it is flipped; one undo each, exact when magnified", async ({ app }) => {
  const p = app.page;
  const pic = await place(app); // red grows to the right (x * 2), green downward (y * 3)
  await p.keyboard.press("v");
  const b0 = await boxOf(app, pic.id);
  const midY = Math.round((b0.minY + b0.maxY) / 2);
  // (a tenth of the way in: clear of the side handles)
  const left = [Math.round(b0.minX + (b0.maxX - b0.minX) * 0.1), midY] as const, top = [Math.round((b0.minX + b0.maxX) / 2), Math.round(b0.minY + (b0.maxY - b0.minY) * 0.1)] as const;
  await p.mouse.click(Math.round((b0.minX + b0.maxX) / 2), midY);
  const reset = p.getByRole("button", { name: "Reset flip" });
  await expect(reset).toBeHidden();
  expect((await px(app, ...left))[0], "not flipped: dark red on the left").toBeLessThan(60);
  await p.getByRole("button", { name: "Flip horizontally" }).click();
  await expect(p.getByRole("button", { name: "Flip horizontally" })).toHaveAttribute("aria-pressed", "true");
  await app.frame();
  expect((await px(app, ...left))[0], "flipped: the right side's red is on the left").toBeGreaterThan(180);
  expect((await objs(app)).find((o) => o.id === pic.id)!.flipX).toBe(true);
  const b1 = await boxOf(app, pic.id);
  expect([b1.minX, b1.maxX], "in the same box").toEqual([b0.minX, b0.maxX]);
  await p.getByRole("button", { name: "Flip vertically" }).click();
  await app.frame();
  expect((await px(app, ...top))[1], "and the bottom's green is at the top").toBeGreaterThan(180);
  await expect(reset).toBeVisible();
  // crop cuts what is seen on the side dragged: here the source's left (dark) side, from the right
  await p.getByRole("button", { name: "Crop the picture" }).click();
  await app.drag({ x: Math.round(b0.maxX), y: midY }, { x: Math.round(b0.maxX) - 40, y: midY }, 6);
  const c = (await objs(app)).find((o) => o.id === pic.id)!;
  expect(c.crop!.x, "the source's left is cut").toBeGreaterThan(0);
  expect(c.crop!.x + c.crop!.w).toBe(120);
  expect((await boxOf(app, pic.id)).minX, "the left side seen stays put").toBeCloseTo(b0.minX, 0);
  await p.keyboard.press("Enter");
  await p.keyboard.press("Control+z");
  // magnified until each source pixel is drawn as a rectangle: still the mirrored one
  await p.mouse.move(...left);
  for (let i = 0; i < 40 && (await boxOf(app, pic.id)).maxX - (await boxOf(app, pic.id)).minX < 120 * 80; i++) await p.mouse.wheel(0, -400);
  await app.frame();
  expect((await px(app, ...left))[0], "magnified: still the right side's red").toBeGreaterThan(180);
  await p.keyboard.press("Home");
  await app.frame();
  const b2 = await boxOf(app, pic.id);
  await p.mouse.click(Math.round((b2.minX + b2.maxX) / 2), Math.round((b2.minY + b2.maxY) / 2));
  await reset.click();
  let now = (await objs(app)).find((o) => o.id === pic.id)!;
  expect([now.flipX, now.flipY], "Reset flip: the right way round").toEqual([undefined, undefined]);
  await expect(reset).toBeHidden();
  await p.keyboard.press("Control+z");
  now = (await objs(app)).find((o) => o.id === pic.id)!;
  expect([now.flipX, now.flipY], "one undo brings both back").toEqual([true, true]);
  expect(app.consoleErrors).toEqual([]);
});

test("adjustments: kept on the picture, drawn live, one undo step, copied to another, reset", async ({ app }) => {
  const p = app.page;
  const a = await place(app, "a.png");
  const ba = await boxOf(app, a.id);
  const at = [Math.round(ba.minX + (ba.maxX - ba.minX) * 0.25), Math.round(ba.minY + (ba.maxY - ba.minY) * 0.5)] as const;
  await p.keyboard.press("v");
  await p.mouse.click(60, 650);
  const dark = await px(app, ...at);
  await p.mouse.click(Math.round((ba.minX + ba.maxX) / 2), Math.round((ba.minY + ba.maxY) / 2));
  await openAdjust(p);
  const pop = p.locator(".adjust-pop");
  await pop.locator('[data-adj-num="exposure"]').fill("70");
  await pop.locator('[data-adj-num="exposure"]').blur();
  expect((await objs(app)).find((o) => o.id === a.id)!.adjust).toEqual({ exposure: 70 });
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await app.frame();
  const bright = await px(app, ...at);
  expect(bright[0] + bright[1] + bright[2], "brighter than the original").toBeGreaterThan(dark[0] + dark[1] + dark[2] + 30);
  // a second picture takes the same adjustments by Copy and Paste
  const b = await place(app, "b.png", makePng(60, 60, () => [30, 80, 160, 255]));
  const bb = await boxOf(app, b.id);
  // (the second one is placed over the first: take the first by a point of its own, outside the second)
  const edge = [Math.round(ba.minX + 6), Math.round((ba.minY + ba.maxY) / 2)] as const;
  expect(edge[0] < bb.minX || edge[0] > bb.maxX || edge[1] < bb.minY || edge[1] > bb.maxY).toBe(true);
  await p.mouse.click(60, 650);
  await p.mouse.click(...edge);
  await p.getByTestId("context-bar").getByRole("button", { name: "Copy the adjustments of the picture" }).click(); // (on the bar under the picture)
  await p.mouse.click(Math.round((bb.minX + bb.maxX) / 2), Math.round((bb.minY + bb.maxY) / 2));
  await p.getByTestId("context-bar").getByRole("button", { name: "Paste the copied adjustments on the selected pictures" }).click();
  expect((await objs(app)).find((o) => o.id === b.id)!.adjust).toEqual({ exposure: 70 });
  await p.keyboard.press("Control+z");
  expect((await objs(app)).find((o) => o.id === b.id)!.adjust, "one undo step").toBeUndefined();
  // reset
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await p.mouse.click(...edge);
  await openAdjust(p);
  await p.getByTestId("adjust-panel").getByRole("button", { name: "Reset the adjustments" }).click();
  expect((await objs(app)).find((o) => o.id === a.id)!.adjust).toBeUndefined();
  expect(app.consoleErrors).toEqual([]);
});

test("a blur has a type (motion, zoom, spin) and a picture can be pixelated (ADR 0189): each draws its own way; the angle only for motion; kept over a reload", async ({ app }) => {
  const p = app.page;
  const a = await place(app, "stripes.png", makePng(120, 90, (x) => (Math.floor(x / 6) % 2 ? [20, 20, 20, 255] : [240, 240, 240, 255])));
  const ba = await boxOf(app, a.id);
  const cx = Math.round((ba.minX + ba.maxX) / 2), cy = Math.round((ba.minY + ba.maxY) / 2);
  const row = (): Promise<string> => p.evaluate(([x0, x1, y]) => JSON.stringify(Array.from({ length: 24 }, (_, i) => window.__canvastDebug.pixelAt(Math.round(x0! + ((x1! - x0!) * i) / 23), y!))), [ba.minX + 12, ba.maxX - 12, cy]);
  await p.keyboard.press("v");
  await p.mouse.click(cx, cy);
  await openAdjust(p);
  const pop = p.locator(".adjust-pop");
  const num = async (k: string, v: number): Promise<void> => {
    await pop.locator(`[data-adj-num="${k}"]`).fill(String(v));
    await pop.locator(`[data-adj-num="${k}"]`).blur();
  };
  await num("blur", 300); // (past the old 100)
  await app.frame();
  const looks = [await row()];
  // the blur's type and its own settings are folded under it (ADR 0190)
  await expect(pop.locator('[data-adv-of="blur"]')).toBeHidden();
  await pop.locator('[data-adj-more="blur"]').click();
  await expect(pop.locator('[data-adv-of="blur"]')).toBeVisible();
  await expect(pop.locator('[data-adj-row="blurAngle"]')).toBeHidden();
  for (const t of ["motion", "zoom", "spin"]) {
    await pop.locator("[data-adj-blur-type]").selectOption(t);
    if (t === "motion") await expect(pop.locator('[data-adj-row="blurAngle"]')).toBeVisible();
    await expect.poll(row, `${t} draws differently`).not.toBe(looks.at(-1));
    looks.push(await row());
  }
  expect((await objs(app)).find((o) => o.id === a.id)!.adjust).toEqual({ blur: 300, blurType: "spin" });
  await expect(pop.locator('[data-adj-row="blurCenterX"]')).toBeVisible();
  await num("blurCenterX", 60);
  await expect.poll(row, "a spin round another middle").not.toBe(looks.at(-1));
  await num("blurCenterX", 0);
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved"); // (saved before the reload: a change is written a moment after it)
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  expect((await objs(app)).find((o) => o.id === a.id)!.adjust).toEqual({ blur: 300, blurType: "spin" });
  // pixelate: cells of a tenth of the picture, each one colour: the fine stripes are gone
  await p.keyboard.press("v");
  await p.mouse.click(cx, cy);
  await openAdjust(p);
  await num("blur", 0);
  // (the last adjustment put back to 0: the next field, clicked into at once, stays and takes what is typed)
  await pop.locator('[data-adj-num="pixelate"]').focus();
  await app.frame();
  await app.frame();
  await expect(pop.locator('[data-adj-num="pixelate"]')).toBeFocused();
  await num("pixelate", 100);
  await app.frame();
  await expect.poll(async () => { const r = JSON.parse(await row()) as number[][]; const v = r.map((c) => c[0]!); return Math.max(...v) - Math.min(...v); }).toBeLessThan(160);
  // round cells: its shape, under its fold
  if (await pop.locator('[data-adv-of="pixelate"]').isHidden()) await pop.locator('[data-adj-more="pixelate"]').click();
  await pop.locator("[data-adj-pixel-shape]").selectOption("dots");
  await expect.poll(async () => (await objs(app)).find((o) => o.id === a.id)!.adjust).toEqual({ pixelate: 100, pixelShape: "dots" });
  expect(app.consoleErrors).toEqual([]);
});

test("an adjusted picture too big to be decoded whole is still drawn whole when zoomed out (a reduced copy is adjusted at its own size), and adjusted when zoomed in on its whole source", async ({ app }) => {
  const p = app.page;
  // (past 8 million pixels: zoomed in, its whole source is adjusted at a smaller size, never drawn as it is)
  const big = makePng(3600, 2400, (x, y) => [x % 256, y % 256, 120, 255]);
  const pic = await place(app, "big.png", big);
  await p.keyboard.press("v");
  const b = await boxOf(app, pic.id);
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  await openAdjust(p);
  const pop = p.locator(".adjust-pop");
  await pop.locator('[data-adj-num="contrast"]').fill("30");
  await pop.locator('[data-adj-num="contrast"]').blur();
  await p.mouse.click(200, 690);
  await p.evaluate(() => window.__canvastDebug.jump(-3)); // far enough out that a reduced copy is used
  await app.frame();
  const s = await boxOf(app, pic.id);
  const bg = await px(app, 40, 700);
  // the far corner of the picture is the picture, not the empty page
  const corner = await px(app, Math.round(s.maxX - 3), Math.round(s.maxY - 3));
  expect(corner).not.toEqual(bg);
  await p.evaluate(() => window.__canvastDebug.jump(6)); // in, where the whole source is drawn
  await app.frame();
  const at = (await boxOf(app, pic.id));
  const mid = [Math.round((Math.max(at.minX, 0) + Math.min(at.maxX, 1200)) / 2), Math.round((Math.max(at.minY, 0) + Math.min(at.maxY, 700)) / 2)] as const;
  await expect.poll(async () => { await app.frame(); return JSON.stringify(await px(app, mid[0], mid[1])); }).not.toBe("null");
  const adjusted = await px(app, mid[0], mid[1]);
  await p.keyboard.press("Control+z");
  await expect.poll(async () => { await app.frame(); return JSON.stringify(await px(app, mid[0], mid[1])); }, { message: "zoomed in, the contrast showed" }).not.toBe(JSON.stringify(adjusted));
  expect(app.consoleErrors).toEqual([]);
});

test("Make a new picture files it as an edited picture: its own folder, name and tag, not those of extracted frames (ADR 0118)", async ({ app }) => {
  const p = app.page;
  const pic = await place(app, "holiday.png");
  await p.keyboard.press("v");
  const b = await boxOf(app, pic.id);
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  await openAdjust(p);
  await p.locator('.adjust-pop [data-adj-num="exposure"]').fill("40");
  await p.locator('.adjust-pop [data-adj-num="exposure"]').blur();
  await p.getByTestId("context-bar").getByRole("button", { name: "Make a new picture of it as it looks now, beside it" }).click();
  await expect.poll(async () => (await objs(app)).length).toBe(2);
  const listing = await p.evaluate(() => window.__canvastDebug.assetListing());
  const made = listing.entries.find((e) => e.name.startsWith("holiday-edited"));
  expect(made, "named from the original and the edited name").toBeTruthy();
  expect(made!.tags).toContain("edited-picture");
  expect(made!.tags).not.toContain("extracted-frame");
  expect(listing.folders.map((f) => f.name)).toContain("Edited pictures");
  expect(listing.folders.map((f) => f.name)).not.toContain("Extracted frames");
  expect(app.consoleErrors).toEqual([]);
});

test("Download: an edited still comes with its original, named as edited pictures are; a plain one comes alone; a video's adjustments are said to stay on the canvas", async ({ app }) => {
  const p = app.page;
  const pic = await place(app, "trip.png");
  await p.keyboard.press("v");
  const b = await boxOf(app, pic.id);
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  // plain: the file as it is, under its own name
  const plain = p.waitForEvent("download");
  await exportWith(p, "download"); // (an entry of the Actions bar's Export menu)
  expect((await plain).suggestedFilename()).toBe("trip.png");
  // adjusted: the original and the edited picture, in one ZIP
  await openAdjust(p);
  await p.locator('.adjust-pop [data-adj-num="contrast"]').fill("30");
  await p.locator('.adjust-pop [data-adj-num="contrast"]').blur();
  const both = p.waitForEvent("download");
  await exportWith(p, "download"); // (an entry of the Actions bar's Export menu)
  const dl = await both;
  expect(dl.suggestedFilename()).toMatch(/\.zip$/);
  const text = (await import("node:fs")).readFileSync((await dl.path())!).toString("latin1");
  expect(text).toContain("trip.png");
  expect(text).toContain("trip-edited.png");
  expect(app.consoleErrors).toEqual([]);
});

test("Reset beside Adjust takes the adjustments off at once, and is there only while there are some", async ({ app }) => {
  const p = app.page;
  const pic = await place(app);
  await p.keyboard.press("v");
  const b = await boxOf(app, pic.id);
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  const reset = p.getByTestId("context-bar").getByRole("button", { name: "Reset the adjustments" }); // (in the Actions bar's Adjust group: ADR 0198)
  await expect(reset).toBeHidden();
  await openAdjust(p);
  await p.locator('.adjust-pop [data-adj-num="exposure"]').fill("25");
  await p.locator('.adjust-pop [data-adj-num="exposure"]').blur();
  await expect(reset).toBeVisible();
  await reset.click();
  expect((await objs(app)).find((o) => o.id === pic.id)!.adjust).toBeUndefined();
  await expect(reset).toBeHidden();
  await p.keyboard.press("Control+z");
  expect((await objs(app)).find((o) => o.id === pic.id)!.adjust).toEqual({ exposure: 25 });
});

test("the player stays right under its video, whatever else is on screen; the Actions bar (set to follow) goes above the video, or under the player when there is no room above", async ({ app }) => {
  const slow = expect.configure({ timeout: 20_000 });
  const p = app.page;
  await saveSettings(p, { "ui.actions": "follow" });
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await settingsTaken(p, { "ui.actions": "follow" });
  await p.getByTestId("import-input").setInputFiles({ name: "clip.webm", mimeType: "video/webm", buffer: await makeWebm(p, 2) });
  await slow.poll(async () => (await objs(app)).length).toBe(1);
  const [v] = await objs(app);
  await p.keyboard.press("v");
  const rects = async () => {
    const b = await boxOf(app, v!.id);
    await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
    await expect(p.getByTestId("context-bar")).toBeVisible(); // (the bar by the selection steps aside while the view moves)
    const player = (await p.getByTestId("media-bar").boundingBox())!;
    const actions = (await p.getByTestId("context-bar").boundingBox())!;
    return { b: await boxOf(app, v!.id), player, actions };
  };
  await slow(p.getByTestId("media-bar")).toBeHidden();
  let r = await rects();
  await slow(p.getByTestId("media-bar")).toBeVisible();
  r = await rects();
  expect(r.player.y, "the player is under the video").toBeGreaterThanOrEqual(r.b.maxY);
  expect(r.player.y - r.b.maxY, "right under it").toBeLessThan(40);
  expect(r.actions.y + r.actions.height, "the Actions bar is above the video when there is room").toBeLessThanOrEqual(r.b.minY);
  // No room above: the video is moved to the top of the view; the Actions bar goes under the player, the player stays under the video.
  const top = async () => (await boxOf(app, v!.id)).minY;
  const y0 = await top();
  await p.keyboard.press("ArrowUp");
  await app.frame();
  const toTop = (await top()) < y0 ? "ArrowUp" : "ArrowDown";
  for (let i = 0; i < 80 && (await top()) > 60; i++) await p.keyboard.press(toTop);
  r = await rects();
  expect(r.b.minY, "the video is at the top of the view").toBeLessThan(100);
  expect(r.player.y - r.b.maxY, "the player is still right under the video").toBeLessThan(40);
  expect(r.actions.y, "the Actions bar is under the player").toBeGreaterThanOrEqual(r.player.y + r.player.height);
  // Worst case: the video fills the view (and goes past it). The player is pulled up to stay on screen, the Actions bar stays on screen and off the player.
  const vh = p.viewportSize()!.height;
  for (let i = 0; i < 30; i++) {
    const b = await boxOf(app, v!.id);
    if (b.maxY - b.minY > vh * 0.9) break;
    await app.wheel(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2), -100);
  }
  r = await rects();
  expect(r.player.y + r.player.height, "the player is inside the view").toBeLessThanOrEqual(vh);
  expect(r.actions.y + r.actions.height, "the Actions bar is inside the view").toBeLessThanOrEqual(vh);
  expect(r.actions.y, "the Actions bar is inside the view").toBeGreaterThanOrEqual(0);
  expect(r.actions.y + r.actions.height <= r.player.y || r.actions.y >= r.player.y + r.player.height, "the two bars do not overlap").toBe(true);
});

test("Actions bar at the bottom (the default): when a low video brings its player down onto it, the bar stands above the player", async ({ app }) => {
  const slow = expect.configure({ timeout: 20_000 });
  const p = app.page;
  await p.getByTestId("import-input").setInputFiles({ name: "clip.webm", mimeType: "video/webm", buffer: await makeWebm(p, 2) });
  await slow.poll(async () => (await objs(app)).length).toBe(1);
  const [v] = await objs(app);
  await p.keyboard.press("v");
  const vh = p.viewportSize()!.height;
  const bottom = async () => (await boxOf(app, v!.id)).maxY;
  const y0 = await bottom();
  await p.keyboard.press("ArrowUp");
  await app.frame();
  const toBottom = (await bottom()) > y0 ? "ArrowUp" : "ArrowDown";
  for (let i = 0; i < 120 && (await bottom()) < vh - 110; i++) await p.keyboard.press(toBottom);
  const b = await boxOf(app, v!.id);
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  await slow(p.getByTestId("media-bar")).toBeVisible();
  const player = (await p.getByTestId("media-bar").boundingBox())!;
  await expect(p.getByTestId("context-bar"), `the Actions bar shows: ${JSON.stringify(await p.evaluate(() => ({ moving: window.__canvastDebug.viewMoving(), tool: window.__canvastDebug.tool(), focus: document.activeElement?.outerHTML.slice(0, 140), list: !!document.querySelector(".combo-pop"), dialog: document.querySelector("dialog[open]")?.textContent?.slice(0, 120) ?? null })))}`).toBeVisible();
  const actions = (await p.getByTestId("context-bar").boundingBox())!;
  expect(player.y - (await bottom()), "the player is under the video").toBeLessThan(40);
  expect(actions.y + actions.height <= player.y || actions.y >= player.y + player.height, "the two bars do not overlap").toBe(true);
});

test("a video has every adjustment: highlights, shadows, tint, sharpen and grain too, through a filter the player and the canvas share", async ({ app }) => {
  const slow = expect.configure({ timeout: 20_000 });
  const p = app.page;
  const webm = await makeWebm(p, 2);
  await p.getByTestId("import-input").setInputFiles({ name: "clip.webm", mimeType: "video/webm", buffer: webm });
  await slow.poll(async () => (await objs(app)).length).toBe(1);
  const [v] = await objs(app);
  await p.keyboard.press("v");
  const b = await boxOf(app, v!.id);
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  await slow(p.getByTestId("media-bar")).toBeVisible();
  await openAdjust(p);
  const pop = p.locator(".adjust-pop");
  for (const key of ["exposure", "highlights", "shadows", "tint", "sharpen", "grain"]) {
    await expect(pop.locator(`[data-adj-num="${key}"]`), `${key} is offered for a video`).toBeVisible();
  }
  for (const [key, val] of [["shadows", "40"], ["tint", "-20"], ["grain", "30"]] as const) {
    await pop.locator(`[data-adj-num="${key}"]`).fill(val);
    await pop.locator(`[data-adj-num="${key}"]`).blur();
  }
  await expect.poll(async () => (await objs(app)).find((o) => o.id === v!.id)!.adjust).toEqual({ shadows: 40, tint: -20, grain: 30 });
  // the player shows it through a filter that exists in the page and holds those steps
  await expect.poll(() => p.evaluate(() => document.querySelector<HTMLElement>("video.media-video")?.style.filter ?? "")).toMatch(/^url\("?#adj-/);
  const parts = await p.evaluate(() => {
    const url = document.querySelector<HTMLElement>("video.media-video")!.style.filter;
    const id = /#([^")]+)/.exec(url)![1]!;
    const f = document.getElementById(id)!;
    return [...f.children].map((c) => c.localName);
  });
  expect(parts).toContain("feComponentTransfer"); // shadows
  expect(parts).toContain("feColorMatrix"); // tint (and the grain's)
  expect(parts).toContain("feTurbulence"); // grain
  expect(app.consoleErrors).toEqual([]);
});

test("Styles: an adjustment is saved from the Adjust panel into the library's Styles card, applied from there to another picture, renamed, kept over a reload and deleted (ADR 0120)", async ({ app }) => {
  const p = app.page;
  const first = await place(app, "one.png");
  await p.keyboard.press("v");
  const b = await boxOf(app, first.id);
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  await openAdjust(p);
  const pop = p.locator(".adjust-pop");
  await pop.locator('[data-adj-num="contrast"]').fill("30");
  await pop.locator('[data-adj-num="contrast"]').blur();
  const foot = p.getByTestId("adjust-panel").locator(".panel-foot"); // (the save row stays under the numbers: ADR 0156)
  await foot.locator("[data-adj-name]").fill("Punchy");
  await foot.getByRole("button", { name: "Save", exact: true }).click();
  await expect(foot.locator("[data-adj-name]")).toHaveAttribute("placeholder", /Saved/);
  // double-clicking a name takes that one number off
  await pop.locator('[data-adj-row="contrast"] label').dblclick();
  await expect(pop.locator('[data-adj-num="contrast"]')).toHaveValue("0");

  // the Styles panel lists it, with what it does, and renames it
  await p.getByRole("button", { name: "Styles panel", exact: true }).click();
  const panel = p.getByTestId("styles-panel");
  const card = (name: string) => panel.locator(".style-card", { hasText: name });
  await expect(card("Punchy")).toContainText("Contrast +30");
  await panel.getByRole("button", { name: /^More actions for style Punchy/ }).click();
  await p.getByRole("menuitem", { name: /^Rename style Punchy/ }).click();
  await p.locator(".style-rename").fill("Punchy 2");
  await p.keyboard.press("Enter");
  await expect(card("Punchy 2")).toBeVisible();
  // kept over a reload
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  if (!(await panel.isVisible())) await p.getByRole("button", { name: "Styles panel", exact: true }).click();
  await expect(card("Punchy 2")).toBeVisible();

  const second = await place(app, "two.png", makePng(60, 60, () => [30, 80, 160, 255]));
  await p.keyboard.press("v");
  const sb = await boxOf(app, second.id);
  await p.mouse.click(Math.round((sb.minX + sb.maxX) / 2), Math.round((sb.minY + sb.maxY) / 2));

  // ... and from the Styles panel: disabled with nothing selected, searchable, one undo step
  await p.mouse.click(1100, 700); // empty canvas: nothing selected
  await expect(card("Punchy 2")).toBeDisabled();
  await panel.getByRole("searchbox").fill("zzz");
  await expect(panel.getByText("No adjustments match.")).toBeVisible();
  await panel.getByRole("searchbox").fill("punchy");
  await p.mouse.click(Math.round((sb.minX + sb.maxX) / 2), Math.round((sb.minY + sb.maxY) / 2));
  await card("Punchy 2").click();
  expect((await objs(app)).find((o) => o.id === second.id)!.adjust).toEqual({ contrast: 30 });
  await p.keyboard.press("Control+z");
  expect((await objs(app)).find((o) => o.id === second.id)!.adjust).toBeUndefined();
  // a picture that follows the style changes with it: the style is updated from the first picture, and the second one follows (ADR 0157)
  await card("Punchy 2").click();
  expect((await objs(app)).find((o) => o.id === second.id)!.adjust).toEqual({ contrast: 30 });
  const fb = await boxOf(app, first.id);
  await p.mouse.click(Math.round((fb.minX + fb.maxX) / 2), Math.round((fb.minY + fb.maxY) / 2));
  await openAdjust(p);
  await pop.locator('[data-adj-num="contrast"]').fill("50");
  await pop.locator('[data-adj-num="contrast"]').blur();
  await panel.getByRole("button", { name: /^More actions for style Punchy 2/ }).click();
  await p.getByRole("menuitem", { name: /^Replace Punchy 2 with the adjustments/ }).click();
  await expect.poll(async () => (await objs(app)).find((o) => o.id === second.id)!.adjust).toEqual({ contrast: 50 });
  await styleKind(p, "gradient"); // another tab shows other styles
  await expect(card("Punchy 2")).toHaveCount(0);

  // deleted from the panel
  await styleKind(p, "adjustment");
  await panel.getByRole("button", { name: /^More actions for style Punchy 2/ }).click();
  await p.getByRole("menuitem", { name: /^Delete style Punchy 2/ }).click();
  await p.getByTestId("confirm-ok").click();
  await expect(panel).toContainText("Save an adjustment from the Adjust panel");
  expect(app.consoleErrors).toEqual([]);
});

test("Styles: a colour is saved from the colour picker, offered as Saved in the picker", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  await p.locator("[data-colour-open]").click();
  await p.getByRole("button", { name: "Save colour" }).click();
  await p.keyboard.press("Escape");
  await p.locator("[data-colour-open]").click();
  await expect(p.locator(".colour-pop").getByText("Saved colours", { exact: true })).toBeVisible();
  expect(app.consoleErrors).toEqual([]);
});

test("adjustments: red, green and blue, levels, a curve and a stack of layers are kept on the picture, drawn, and each layer is edited on its own (ADR 0136)", async ({ app }) => {
  const p = app.page;
  const grey = makePng(80, 60, () => [100, 100, 100, 255]);
  const pic = await place(app, "grey.png", grey);
  const b = await boxOf(app, pic.id);
  const at = [Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2)] as const;
  await p.keyboard.press("v");
  await p.mouse.click(...at);
  await openAdjust(p);
  const pop = p.locator(".adjust-pop");
  const adjust = async () => (await objs(app)).find((o) => o.id === pic.id)!.adjust as Record<string, unknown> | undefined;
  // red: a stop of red added
  await pop.locator('[data-adj-num="red"]').fill("100");
  await pop.locator('[data-adj-num="red"]').blur();
  expect(await adjust()).toEqual({ red: 100 });
  await app.frame();
  const lit = await px(app, ...at);
  expect(lit[0]).toBeGreaterThan(lit[1] + 60);
  // levels of the red channel: its white point at 100 makes red full
  await pop.locator("[data-lv-ch]").selectOption("r");
  await pop.locator('[data-lv="white"]').fill("120");
  await pop.locator('[data-lv="white"]').blur();
  expect((await adjust())!["levels"]).toEqual({ r: { white: 120 } });
  // a curve of the blue channel: a point added by a click on the curve, then moved down with the keyboard
  await pop.locator("[data-cv-ch]").selectOption("b");
  // (Reset curve on one line, beside the channel)
  expect(await pop.locator("[data-cv-reset]").evaluate((b) => b.getClientRects().length), "Reset curve on one line").toBe(1);
  expect((await pop.locator("[data-cv-reset]").boundingBox())!.height).toBeLessThanOrEqual((await pop.locator("[data-cv-ch]").boundingBox())!.height + 1);
  const curve = pop.locator("[data-curve]");
  await curve.scrollIntoViewIfNeeded();
  const cb = (await curve.boundingBox())!;
  await p.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2);
  await curve.press("ArrowDown");
  await curve.press("Shift+ArrowDown");
  const blue = ((await adjust())!["curves"] as { b: number[][] }).b;
  expect(blue).toHaveLength(3);
  expect(blue[1]![1]).toBeLessThan(blue[1]![0]! - 5);
  // a second layer: its own numbers, applied to the result of the first
  const layers = p.getByTestId("adjust-panel").locator(".panel-sub"); // (the layer row stays under the header: ADR 0156)
  await layers.getByRole("button", { name: "Add a layer of adjustments after this one" }).click();
  await expect(layers.locator("[data-layer]")).toHaveCount(2);
  await pop.locator('[data-adj-num="exposure"]').fill("30");
  await pop.locator('[data-adj-num="exposure"]').blur();
  const a2 = (await adjust())!;
  expect(a2["red"]).toBe(100);
  expect((a2["next"] as Record<string, unknown>)["exposure"]).toBe(30);
  // the first layer is still as it was, and the second is only what it has
  await layers.locator('[data-layer="0"]').click();
  await expect(pop.locator('[data-adj-num="red"]')).toHaveValue("100");
  await expect(pop.locator('[data-adj-num="exposure"]')).toHaveValue("0");
  await layers.locator('[data-layer="1"]').click();
  await expect(pop.locator('[data-adj-num="exposure"]')).toHaveValue("30");
  // removing the second layer leaves the first
  await layers.getByRole("button", { name: "Remove this layer" }).click();
  expect((await adjust())!["next"]).toBeUndefined();
  expect((await adjust())!["red"]).toBe(100);
  // reset takes everything off, one undo brings it back
  await p.getByTestId("adjust-panel").getByRole("button", { name: "Reset the adjustments" }).click();
  expect(await adjust()).toBeUndefined();
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await p.mouse.click(...at);
  await p.keyboard.press("Control+z");
  expect((await adjust())!["red"]).toBe(100);
  expect(app.consoleErrors).toEqual([]);
});

test("a video plays at the speed set for it and can be cropped: the player shows only the window of every frame (ADR 0137)", async ({ app }) => {
  const slow = expect.configure({ timeout: 20_000 });
  const p = app.page;
  const webm = await makeWebm(p, 2);
  await p.getByTestId("import-input").setInputFiles({ name: "clip.webm", mimeType: "video/webm", buffer: webm });
  await slow.poll(async () => (await objs(app)).length).toBe(1);
  const [v] = await objs(app);
  await p.keyboard.press("v");
  const b0 = await boxOf(app, v!.id);
  await p.mouse.click(Math.round((b0.minX + b0.maxX) / 2), Math.round((b0.minY + b0.maxY) / 2));
  await slow(p.getByTestId("media-bar")).toBeVisible();
  // speed: kept on the instance and given to the player
  await p.getByTestId("media-bar").getByRole("button", { name: "Media & Playback settings" }).click();
  await p.getByRole("combobox", { name: "Playing speed" }).selectOption("2");
  const media = async () => ((await objs(app)).find((o) => o.id === v!.id) as unknown as { media: { speed?: number } }).media;
  expect((await media()).speed).toBe(2);
  await expect.poll(() => p.evaluate(() => document.querySelector<HTMLVideoElement>("video.media-video")?.playbackRate)).toBe(2);
  await p.getByRole("combobox", { name: "Playing speed" }).selectOption("1");
  expect((await media()).speed).toBeUndefined(); // (1 is the default: not stored)
  // crop: cut in from the right; the window is smaller, the player is clipped to it
  await p.getByTestId("media-bar").getByRole("button", { name: "Media & Playback settings" }).click(); // (the settings are over the picture: closed)
  await p.getByRole("button", { name: "Crop the picture" }).click();
  const midY = Math.round((b0.minY + b0.maxY) / 2);
  await app.drag({ x: Math.round(b0.maxX), y: midY }, { x: Math.round(b0.maxX) - 60, y: midY }, 6);
  const c = (await objs(app)).find((o) => o.id === v!.id)!;
  expect(c.crop, "cut in from the right").toBeTruthy();
  await p.keyboard.press("Enter");
  await expect.poll(() => p.evaluate(() => document.querySelector<HTMLElement>("video.media-video")?.style.clipPath ?? "")).toMatch(/^inset\(/);
  const el = await p.evaluate(() => {
    const e = document.querySelector<HTMLElement>("video.media-video")!;
    const r = e.getBoundingClientRect();
    return { w: r.width, clip: e.style.clipPath };
  });
  const b1 = await boxOf(app, v!.id);
  expect(b1.maxX - b1.minX).toBeLessThan(b0.maxX - b0.minX - 40); // the object is narrower
  expect(el.w).toBeGreaterThan(b1.maxX - b1.minX); // the player is the whole picture, clipped
  expect(app.consoleErrors).toEqual([]);
});

test("a picture gets rounded corners and an outline with the same controls as a shape (ADR 0148): Radius, and the Outline options (width, position); one undo each, and they survive a reload", async ({ app }) => {
  const p = app.page;
  const pic = await place(app);
  await p.keyboard.press("v");
  const b0 = await boxOf(app, pic.id);
  const mid = Math.round((b0.minY + b0.maxY) / 2);
  await p.mouse.click(Math.round((b0.minX + b0.maxX) / 2), mid);
  const radius = p.locator("[data-sel-radius]");
  await expect(radius, "the shape's own Radius field").toBeVisible();
  await expect(p.locator('[data-paint="fill"]'), "a picture has no fill").toBeHidden();
  await expect(p.locator('[data-paint="stroke"]')).toBeVisible();
  const corner = [Math.round(b0.minX) + 3, Math.round(b0.minY) + 3] as const;
  const away = async () => { await p.mouse.click(60, 650); await app.frame(); }; // (no selection box over what is read)
  const pickAgain = async () => { await p.mouse.click(Math.round((b0.minX + b0.maxX) / 2), mid); await app.frame(); };
  await away();
  const inside = await px(app, corner[0], corner[1]);
  const behind = await px(app, corner[0], Math.round(b0.minY) - 4); // (the ground just above the corner)
  expect(inside, "a square corner shows the picture").not.toEqual(behind);
  await pickAgain();
  await radius.fill("40");
  await radius.press("Enter");
  await app.frame();
  const rounded = (await objs(app)).find((o) => o.id === pic.id) as unknown as { radius?: number };
  expect(rounded.radius).toBeCloseTo(40, 0);
  await away();
  expect(await px(app, corner[0], corner[1]), "a rounded corner shows what is behind it").toEqual(behind);
  await pickAgain();
  // the outline: the shape's popover, a width and a position
  await p.click("[data-outline-options]");
  const width = p.locator(".op-width").first();
  await expect(width).toBeVisible();
  await width.fill("6");
  await width.press("Enter");
  await p.locator('[data-align="outside"]').click();
  await key2(app, "Escape");
  await app.frame();
  const look = (await objs(app)).find((o) => o.id === pic.id) as unknown as { stroke?: string; width?: number; align?: string };
  expect(look.stroke, "white to begin with, as a shape's first outline").toBe("#ffffff");
  expect(look.width).toBeCloseTo(6, 0);
  expect(look.align).toBe("outside");
  await away();
  expect(await px(app, Math.round(b0.minX) - 3, mid), "the line is outside the edge").toEqual([255, 255, 255]);
  expect(await px(app, Math.round(b0.minX) + 3, mid), "and none of it over the picture").not.toEqual([255, 255, 255]);
  await pickAgain();
  for (let i = 0; i < 3; i++) await key2(app, "Control+z");
  const bare = (await objs(app)).find((o) => o.id === pic.id) as unknown as { radius?: number; stroke?: string; align?: string };
  expect([bare.radius, bare.stroke, bare.align], "three undo steps take all of it away").toEqual([undefined, undefined, undefined]);
  for (let i = 0; i < 3; i++) await key2(app, "Control+y");
  await app.frame();
  await expect(p.getByTestId("save-status")).toContainText("Saved"); // (the debounced save has landed)
  await p.reload();
  await p.waitForFunction(() => window.__canvastDebug !== undefined);
  await expect.poll(async () => (await objs(app)).length).toBe(1);
  const again = (await objs(app)).find((o) => o.id === pic.id) as unknown as { radius?: number; stroke?: string; align?: string };
  expect(again.radius).toBeCloseTo(40, 0);
  expect(again.stroke).toBe("#ffffff");
  expect(again.align).toBe("outside");
  expect(app.consoleErrors).toEqual([]);
});
test("a picture's corner radius has a dot on the canvas, a click in a cut corner does not pick it, and its outline can be a gradient with handles (ADR 0153)", async ({ app }) => {
  const p = app.page;
  const pic = await place(app);
  await p.keyboard.press("v");
  const b0 = await boxOf(app, pic.id);
  const mid = Math.round((b0.minY + b0.maxY) / 2);
  const centre = Math.round((b0.minX + b0.maxX) / 2);
  const away = async () => { await p.mouse.click(60, 650); await app.frame(); };
  await p.mouse.click(centre, mid);
  // the dot: drag it along the corner's diagonal and the radius follows, live
  const d0 = (await p.evaluate(() => window.__canvastDebug.cornerDots()))!.main;
  expect(d0, "a picked picture has the dot").toBeTruthy();
  await app.drag({ x: d0[0], y: d0[1] }, { x: d0[0] + 40, y: d0[1] + 40 });
  const r1 = ((await objs(app)).find((o) => o.id === pic.id) as unknown as { radius?: number | number[] }).radius as number;
  expect(r1).toBeGreaterThan(5);
  await p.keyboard.press("Control+z");
  expect(((await objs(app)).find((o) => o.id === pic.id) as unknown as { radius?: number }).radius, "one undo step").toBeUndefined();
  await p.keyboard.press("Control+y");
  // a click in the cut corner picks what is behind it (nothing), a click just inside picks the picture
  await p.locator("[data-sel-radius]").fill("60");
  await p.locator("[data-sel-radius]").press("Enter");
  await away();
  await p.mouse.click(Math.round(b0.minX) + 3, Math.round(b0.minY) + 3);
  expect(await p.evaluate(() => window.__canvastDebug.selection()), "the cut corner is not the picture").toHaveLength(0);
  await p.mouse.click(centre, mid);
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toHaveLength(1);
  // the outline: white first, then a gradient from white to nothing, left to right
  await p.click("[data-outline-options]");
  const width = p.locator(".op-width").first();
  await width.fill("8");
  await width.press("Enter");
  await p.keyboard.press("Escape");
  const pop = p.locator(".colour-pop");
  await p.click('[data-paint="stroke"]');
  await pop.locator('[data-mode="linear"]').click();
  await p.keyboard.press("Escape");
  type Grad = { type: string; x0: number; x1: number };
  const strokeOf = async () => ((await objs(app)).find((o) => o.id === pic.id) as unknown as { stroke?: Grad | string }).stroke;
  expect(await strokeOf(), "the outline is a gradient").toMatchObject({ type: "linear", x0: 0, x1: 1 });
  await away();
  const white = (c: number[]) => c[0]! > 240 && c[1]! > 240 && c[2]! > 240;
  expect(white(await px(app, Math.round(b0.minX) + 1, mid)), "the start of the gradient is white").toBe(true);
  expect(white(await px(app, Math.round(b0.maxX) - 2, mid)), "the end of the line is gone").toBe(false);
  // its handle on the canvas: the end dragged to the middle
  await p.mouse.click(centre, mid);
  await app.drag({ x: Math.round(b0.maxX) - 1, y: mid }, { x: centre, y: mid });
  const g = (await strokeOf()) as Grad;
  expect(g.x1).toBeGreaterThan(0.4);
  expect(g.x1).toBeLessThan(0.6);
  await p.keyboard.press("Control+z");
  expect(((await strokeOf()) as Grad).x1, "one undo step").toBe(1);
  // turned a quarter: the dot is on the turned picture, and still sets the radius
  await app.drag({ x: centre, y: Math.round(b0.minY) - 26 }, { x: centre + Math.round(mid - b0.minY) + 26, y: mid }, 8);
  const b1 = await boxOf(app, pic.id);
  const d1 = (await p.evaluate(() => window.__canvastDebug.cornerDots()))!.main;
  expect(d1[0]).toBeGreaterThan(b1.minX - 2);
  expect(d1[0]).toBeLessThan(b1.maxX + 2);
  expect(d1[1]).toBeGreaterThan(b1.minY - 2);
  expect(d1[1]).toBeLessThan(b1.maxY + 2);
  const radiusNow = async () => ((await objs(app)).find((o) => o.id === pic.id) as unknown as { radius?: number }).radius;
  const before = await radiusNow();
  const cx1 = (b1.minX + b1.maxX) / 2, cy1 = (b1.minY + b1.maxY) / 2;
  const dx = Math.sign(cx1 - d1[0]) * 25, dy = Math.sign(cy1 - d1[1]) * 25; // (inwards: a bigger radius)
  await app.drag({ x: d1[0], y: d1[1] }, { x: d1[0] + dx, y: d1[1] + dy });
  expect(await radiusNow(), "the dot on a turned picture sets the radius").not.toBe(before);
  expect(app.consoleErrors).toEqual([]);
});
const key2 = (app: App, k: string) => app.page.keyboard.press(k);

test("a curve's points are dragged with the mouse: a point added by a click, an end point moved, kept as one undo step each (the panel is not rebuilt under the drag)", async ({ app }) => {
  const p = app.page;
  const pic = await place(app, "grey.png", makePng(80, 60, () => [100, 100, 100, 255]));
  const b = await boxOf(app, pic.id);
  await p.keyboard.press("v");
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  await openAdjust(p);
  const curve = p.locator(".adjust-pop [data-curve]");
  await curve.scrollIntoViewIfNeeded();
  const cb = (await curve.boundingBox())!;
  const master = async () => (((await objs(app)).find((o) => o.id === pic.id)!.adjust as { curves?: { master: number[][] } } | undefined)?.curves?.master);
  const mx = cb.x + cb.width / 2, my = cb.y + cb.height / 2;
  await p.mouse.move(mx, my);
  await p.mouse.down();
  await p.mouse.move(mx + 20, my - 30, { steps: 8 }); // (a point is added where it is pressed, then dragged up and right)
  await p.mouse.up();
  const dragged = (await master())!;
  expect(dragged).toHaveLength(3);
  expect(dragged[1]![1], "the middle point went up").toBeGreaterThan(dragged[1]![0]! + 8);
  await p.mouse.move(cb.x + 6, cb.y + cb.height - 6); // the black end
  await p.mouse.down();
  await p.mouse.move(cb.x + 6, cb.y + cb.height - 60, { steps: 8 });
  await p.mouse.up();
  expect((await master())![0]![1], "the end point was lifted").toBeGreaterThan(40);
  await p.keyboard.press("Control+z");
  expect((await master())![0]![1], "one undo step").toBe(0);
  expect(app.consoleErrors).toEqual([]);
});

/** A rectangle drawn with the Shape tool, then the Select tool and the rectangle picked: ready for its Fill to be opened. */
async function pickedRect(app: App, from: readonly [number, number], to: readonly [number, number]): Promise<Pic & { fill?: unknown }> {
  const p = app.page;
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="rect"]').click();
  await app.drag({ x: from[0], y: from[1] }, { x: to[0], y: to[1] }, 6);
  const rect = (await objs(app)).at(-1)!;
  await p.keyboard.press("v");
  await p.mouse.click(60, 650);
  await p.mouse.click(Math.round((from[0] + to[0]) / 2), Math.round((from[1] + to[1]) / 2));
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual([rect.id]);
  return rect;
}
/** Open the paint chooser on the Fill of the shape at `at` (the chooser of a step before may still be open over the shape, or be closed by this Fill: press away, pick the shape, try again until it is open). */
async function openFill(app: App, at: readonly [number, number]): Promise<void> {
  const p = app.page;
  await expect(async () => {
    await p.keyboard.press("Escape");
    await p.mouse.click(60, 650);
    await p.mouse.click(at[0], at[1]);
    await p.click('[data-paint="fill"]', { timeout: 1500 });
    await expect(p.locator(".colour-pop")).toBeVisible({ timeout: 1500 }); // (Fill on an open chooser closes it: then try again)
  }).toPass({ timeout: 20000 });
}
/** Fill the shape at `target` with what is at `source` (all of its group), and close the chooser. */
async function objectsFill(app: App, target: readonly [number, number], source: readonly [number, number]): Promise<void> {
  const p = app.page;
  await openFill(app, target);
  await p.locator('.colour-pop [data-mode="objects"]').click();
  await p.locator(".colour-pop [data-tex-pick]").click();
  await p.mouse.click(source[0], source[1]);
  await p.keyboard.press("Enter");
  await expect(async () => {
    await p.keyboard.press("Escape");
    await p.mouse.click(60, 650);
    await expect(p.locator(".colour-pop")).toBeHidden({ timeout: 500 }); // (a press at the very moment the source is taken does not close it)
  }).toPass();
  await app.frame();
}
const fillOf = async (app: App, id: string) => (await objs(app)).find((o) => o.id === id) as unknown as { fill?: { type?: string; src?: { kind: string; hash?: string; ids?: string[] }; mode?: string; spacing?: number[] } | string | null };
const is = (c: number[] | undefined, r: number, g: number, b: number): boolean => !!c && Math.abs(c[0]! - r) < 12 && Math.abs(c[1]! - g) < 12 && Math.abs(c[2]! - b) < 12;

test("a number changed in the fill options never makes the chooser blink: it stays fully shown while the value is changed again and again", async ({ app }) => {
  const p = app.page;
  const picture = await place(app, "halves.png", makePng(40, 40, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255])));
  const rect = await pickedRect(app, [400, 450], [600, 550]);
  const pop = p.locator(".colour-pop");
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-mode="image"]').click();
  await pop.locator("[data-tex-pick]").click();
  const pb = await boxOf(app, picture.id);
  await p.mouse.click(Math.round((pb.minX + pb.maxX) / 2), Math.round((pb.minY + pb.maxY) / 2));
  await p.keyboard.press("Enter");
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { type?: string } | undefined)?.type).toBe("texture");
  await p.waitForTimeout(500); // (the chooser has finished appearing)
  const dips = await p.evaluate(async () => {
    const pop = document.querySelector<HTMLElement>(".colour-pop")!;
    const num = document.querySelector<HTMLInputElement>('[data-tex-num="scale"]')!;
    const seen: number[] = [];
    for (let v = 30; v <= 90; v += 6) {
      num.value = String(v);
      num.dispatchEvent(new Event("input", { bubbles: true }));
      for (let i = 0; i < 3; i++) {
        await new Promise((r) => requestAnimationFrame(() => r(0)));
        seen.push(Number(getComputedStyle(pop).opacity));
      }
    }
    return seen.filter((o) => o < 0.99);
  });
  expect(dips, "the chooser's opacity never drops").toEqual([]);
  // Randomize: another set of options, in one undo step
  const before = JSON.stringify((await fillOf(app, rect.id)).fill);
  await pop.locator("[data-tex-random]").click();
  await expect.poll(async () => JSON.stringify((await fillOf(app, rect.id)).fill)).not.toBe(before);
  await p.keyboard.press("Escape");
  await p.keyboard.press("Control+z");
  expect(JSON.stringify((await fillOf(app, rect.id)).fill), "one undo step").toBe(before);
});

test("picture and objects fills still show their own colour far inside the shape, where they are no longer drawn as patterns (not their average)", async ({ app }) => {
  const p = app.page;
  const picture = await place(app, "halves.png", makePng(40, 40, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255])));
  const vp = p.viewportSize()!;
  const [cx, cy] = [Math.round(vp.width / 2), Math.round(vp.height / 2)];
  const rect = await pickedRect(app, [cx + 160, cy - 60], [cx + 560, cy + 120]); // right of the picture; the view is moved over it below
  const pop = p.locator(".colour-pop");
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-mode="image"]').click();
  await pop.locator("[data-tex-pick]").click();
  const pb = await boxOf(app, picture.id);
  await p.mouse.click(Math.round((pb.minX + pb.maxX) / 2), Math.round((pb.minY + pb.maxY) / 2));
  await p.keyboard.press("Enter");
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { type?: string } | undefined)?.type).toBe("texture");
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  // move the view until its middle is in the left (red) quarter of the rectangle
  const left = async () => (await boxOf(app, rect.id)).minX;
  const before = await left();
  await p.keyboard.press("ArrowRight");
  await app.frame();
  const key = (await left()) < before ? "ArrowRight" : "ArrowLeft";
  for (let i = 0; i < 60 && (await left()) > cx - 60; i++) await p.keyboard.press(key);
  await app.frame();
  expect(is(await px(app, cx, cy), 255, 0, 0), "in the red half of the picture").toBe(true);
  await p.evaluate(() => window.__canvastDebug.jump(20));
  await app.frame();
  const deep = await px(app, cx, cy);
  expect(is(deep, 255, 0, 0), `deep inside the red half: red, not the purple average (${deep})`).toBe(true);
  await p.evaluate(() => window.__canvastDebug.jump(-20));
  await app.frame();
  expect(is(await px(app, cx, cy), 255, 0, 0), "back out: the picture is drawn again").toBe(true);
});

test("a picture fill can take its picture from the library first: a panel of the library's pictures, searched by name, opens beside the chooser", async ({ app }) => {
  const p = app.page;
  await place(app, "alpha.png", makePng(40, 40, () => [255, 0, 0, 255]));
  const beta = await place(app, "beta.png", makePng(40, 40, () => [0, 0, 255, 255]));
  const rect = await pickedRect(app, [400, 450], [600, 550]);
  const pop = p.locator(".colour-pop");
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-mode="image"]').click();
  const first = await pop.locator(".tex-source button").first().textContent();
  expect(first, "the library is the first way").toContain("library");
  await pop.locator("[data-tex-lib]").click();
  const lib = p.locator(".lib-pick");
  await expect(lib.locator(".lib-item")).toHaveCount(2);
  await lib.locator("[data-lib-search]").fill("bet");
  await expect(lib.locator(".lib-item")).toHaveCount(1);
  await lib.locator(".lib-item").click();
  await expect(lib).toBeHidden();
  await expect(pop, "the chooser stays open").toBeVisible();
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { src?: { hash?: string } } | undefined)?.src?.hash).toBe((await objs(app)).find((o) => o.id === beta.id) && (await fillOf(app, beta.id) as unknown as { assetId: string }).assetId);
});

test("a picture fills a shape (ADR 0154): picked on the canvas, Fill covers it, Tile repeats it, space opens gaps; one undo step, kept after a reload", async ({ app }) => {
  const p = app.page;
  const picture = await place(app, "halves.png", makePng(40, 40, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255])));
  const rect = await pickedRect(app, [400, 450], [600, 550]); // 200 × 100, below the picture
  const pop = p.locator(".colour-pop");
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-mode="image"]').click();
  await expect(pop.locator("[data-tex-note]")).toContainText("Choose a picture");
  await pop.locator("[data-tex-pick]").click();
  // a click on something that is not a picture is not a source; the chooser waits out of the way
  await p.mouse.click(500, 500);
  await expect(pop, "the chooser leaves the canvas free while a source is chosen").toBeHidden();
  expect(typeof (await fillOf(app, rect.id)).fill, "still its own fill").toBe("string");
  const pb = await boxOf(app, picture.id);
  await p.mouse.click(Math.round((pb.minX + pb.maxX) / 2), Math.round((pb.minY + pb.maxY) / 2));
  await p.keyboard.press("Enter");
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { type?: string } | undefined)?.type).toBe("texture");
  const t = (await fillOf(app, rect.id)).fill as { src: { kind: string; hash: string }; mode: string };
  expect([t.src.kind, t.mode]).toEqual(["asset", "fill"]);
  await expect(pop.locator("[data-tex-note]")).toContainText("Picture");
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await app.frame();
  // Fill: the picture covers the shape, its red half on the left and its blue half on the right
  expect(is(await px(app, 430, 500), 255, 0, 0), "left: red").toBe(true);
  expect(is(await px(app, 570, 500), 0, 0, 255), "right: blue").toBe(true);
  // Tile: a repeat a quarter of the longer side across (50 px): red, blue, red again 50 px on
  await p.mouse.click(500, 500);
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-tex-sel="mode"]').selectOption("tile");
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await app.frame();
  expect([is(await px(app, 410, 470), 255, 0, 0), is(await px(app, 435, 470), 0, 0, 255), is(await px(app, 460, 470), 255, 0, 0), is(await px(app, 485, 470), 0, 0, 255)], "red, blue, red, blue").toEqual([true, true, true, true]);
  // a tile of space across: the tiles are 50 px in cells of 100, so the first 25 px of each cell is the ground
  await p.mouse.click(500, 500);
  await p.click('[data-paint="fill"]');
  const space = pop.locator('[data-tex-num="sx"]');
  await space.fill("100");
  await space.press("Enter");
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await app.frame();
  const ground = await px(app, 60, 650);
  expect([await px(app, 410, 470), is(await px(app, 435, 470), 255, 0, 0), is(await px(app, 460, 470), 0, 0, 255)], "ground, then the tile").toEqual([ground, true, true]);
  // one undo step each, and it all survives a reload
  await p.mouse.click(500, 500);
  await p.keyboard.press("Control+z");
  expect(((await fillOf(app, rect.id)).fill as { spacing: number[] }).spacing).toEqual([0, 0]);
  await p.keyboard.press("Control+y");
  await app.frame();
  await expect(p.getByTestId("save-status")).toContainText("Saved");
  await p.reload();
  await p.waitForFunction(() => window.__canvastDebug !== undefined);
  await expect.poll(async () => (await objs(app)).length).toBe(2);
  await app.frame();
  const again = (await fillOf(app, rect.id)).fill as { src: { hash: string }; spacing: number[] };
  expect([again.src.hash, again.spacing]).toEqual([t.src.hash, [1, 0]]);
  await expect.poll(async () => is(await px(app, 435, 470), 255, 0, 0)).toBe(true);
  // a picture file chosen in the chooser goes into the library and becomes the source; the placement stays
  await p.mouse.click(500, 500);
  await p.click('[data-paint="fill"]');
  await p.locator(".colour-pop [data-tex-input]").setInputFiles({ name: "green.png", mimeType: "image/png", buffer: makePng(8, 8, () => [0, 200, 0, 255]) });
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { src: { hash: string } }).src.hash).not.toBe(t.src.hash);
  expect(((await fillOf(app, rect.id)).fill as { spacing: number[] }).spacing, "the placement is kept").toEqual([1, 0]);
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await expect.poll(async () => is(await px(app, 435, 470), 0, 200, 0)).toBe(true);
  expect(app.consoleErrors).toEqual([]);
});

test("the objects of a fill are selected as anything is: a box, the view panned meanwhile, Shift, a row of the Layers; a drag moves none of them, and the shape is selected again after", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="ellipse"]').click();
  await app.drag({ x: 800, y: 300 }, { x: 840, y: 340 }, 6);
  await app.drag({ x: 880, y: 300 }, { x: 920, y: 340 }, 6);
  const [a, b] = (await objs(app)).slice(-2) as unknown as [Pic, Pic];
  const rect = await pickedRect(app, [400, 450], [700, 600]);
  const pop = p.locator(".colour-pop"), use = p.locator('[data-ctx="sourceuse"]'), say = p.locator("[data-ctx-say]");
  const selected = () => p.evaluate(() => window.__canvastDebug.selection());
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-mode="objects"]').click();
  await pop.locator("[data-tex-pick]").click();
  await expect(pop, "out of the way").toBeHidden();
  await expect(use).toBeDisabled();
  // Nothing else floats there: no bar of the shape beside it, whole or as an empty frame, and no message over it.
  await expect(p.locator(".toolbar:visible, .notice:visible")).toHaveCount(0);
  // The view is panned, then a box is drawn round both.
  await p.mouse.move(900, 600);
  await p.mouse.down({ button: "middle" });
  await p.mouse.move(900, 640, { steps: 4 });
  await p.mouse.up({ button: "middle" });
  await app.drag({ x: 780, y: 320 }, { x: 940, y: 400 }, 6);
  await expect(say).toHaveText("2 objects: Ellipse ×2");
  // A drag from a selected one draws another box: nothing is moved.
  const was = await boxOf(app, a.id);
  await app.drag({ x: 820, y: 360 }, { x: 860, y: 385 }, 6);
  await expect(say).toHaveText("Ellipse");
  expect(await boxOf(app, a.id)).toEqual(was);
  await p.keyboard.press("Delete");
  expect((await objs(app)).some((o) => o.id === a.id), "nor deleted").toBe(true);
  // Shift adds; a row of the Layers selects.
  await p.keyboard.down("Shift");
  await p.mouse.click(900, 360);
  await p.keyboard.up("Shift");
  await expect(say).toHaveText("2 objects: Ellipse ×2");
  await p.evaluate(() => window.__canvastDebug.runCommand("panel.layers", {}, "test"));
  await p.locator(`li.layer[data-key="${b.id}"] .layer-name`).click();
  await expect(say).toHaveText("Ellipse");
  expect(await selected()).toEqual([b.id]);
  await use.click();
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { src?: { ids: string[] } } | undefined)?.src?.ids).toEqual([b.id]);
  await expect(pop, "back, on the shape").toBeVisible();
  expect(await selected()).toEqual([rect.id]);
  // Asked for again, what it has is selected to start with; Escape leaves all as it was.
  await pop.locator("[data-tex-pick]").click();
  await expect(say).toHaveText("Ellipse");
  await p.keyboard.press("Escape");
  await expect(pop).toBeVisible();
  expect(((await fillOf(app, rect.id)).fill as { src: { ids: string[] } }).src.ids).toEqual([b.id]);
  // A group is one thing, said by its name, or each shape of it on its own.
  await p.evaluate((ids) => window.__canvastDebug.runCommand("edit.group", { ids }, "test"), [a.id, b.id]);
  await p.evaluate((id) => window.__canvastDebug.select([id]), rect.id);
  if (!(await pop.isVisible())) await p.click('[data-paint="fill"]');
  await pop.locator("[data-tex-pick]").click();
  await p.mouse.click(820, 360);
  await expect(say).toHaveText("Group, 2 shapes");
  await p.locator('[data-ctx="sourceapart"]').click();
  await expect.poll(async () => (await fillOf(app, rect.id)).fill).toMatchObject({ src: { ids: [a.id, b.id], parts: true }, vary: { each: true } });
  await expect(pop.locator("[data-tex-note]")).toHaveText("2 objects: Ellipse ×2");
  // (names, however long, never make the chooser wider)
  expect(await pop.evaluate((el: HTMLElement) => { const n = el.querySelector("[data-tex-note]")!, was = el.offsetWidth, text = n.textContent; n.textContent = "A very long name of a layer, and another one ".repeat(4); const now = el.offsetWidth; n.textContent = text; return now - was; })).toBe(0);
  await expect(pop.locator('[data-tex-sel="veach"]')).toHaveValue("parts");
  // A picture is chosen the same way; a fill holds one, so of several it asks for one.
  await p.keyboard.press("Escape");
  const one = await place(app, "halves.png", makePng(40, 40, () => [255, 0, 0, 255])), other = await place(app, "other.png", makePng(40, 40, () => [0, 0, 255, 255]));
  await p.evaluate((id) => window.__canvastDebug.select([id]), rect.id);
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-mode="image"]').click();
  await pop.locator("[data-tex-pick]").click();
  await expect(say).toHaveText("Select a picture");
  await p.evaluate((ids) => window.__canvastDebug.select(ids), [one.id, other.id]);
  await expect(say).toHaveText("2 pictures: select one");
  await expect(use).toBeDisabled();
  await p.locator(`li.layer[data-key="${other.id}"] .layer-name`).click();
  await expect(say).toHaveText("other.png");
  await p.keyboard.press("Enter");
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { src?: { hash?: string } } | undefined)?.src?.hash).toBe((other as unknown as { assetId: string }).assetId);
});

test("objects repeat over a shape as a fill (ADR 0154): picked on the canvas, the grid and its rows, and a change to the source changes the fill", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="ellipse"]').click();
  await app.drag({ x: 900, y: 300 }, { x: 960, y: 360 }, 6); // the source: a 60 px ellipse
  const src = (await objs(app)).at(-1)!;
  const rect = await pickedRect(app, [400, 450], [700, 600]); // 300 × 150: the tile is 75 px
  const pop = p.locator(".colour-pop");
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-mode="objects"]').click();
  await pop.locator("[data-tex-pick]").click();
  await p.mouse.click(930, 330);
  await p.keyboard.press("Enter");
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { src?: { kind: string; ids: string[] } } | undefined)?.src?.ids).toEqual([src.id]);
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await app.frame();
  const ground = await px(app, 60, 650);
  const blue = await px(app, 930, 330); // the source's own fill
  // the middle of a tile has the ellipse's fill, the corner of it is the ground, and the next tile is the same
  expect([await px(app, 437, 487), await px(app, 512, 487), await px(app, 403, 453)]).toEqual([blue, blue, ground]);
  // brick rows: the second row is half a tile across, so the middle of its first tile is under the seam of the first row
  await p.mouse.click(550, 525);
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-tex-sel="tile"]').selectOption("hex-h");
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await app.frame();
  expect([await px(app, 437, 487), await px(app, 475, 562)], "row one at 37, row two half a tile across").toEqual([blue, blue]);
  // the source is hidden (the usual way to use a shape as a tile): the fill still shows it
  await p.mouse.click(930, 330);
  await p.getByRole("button", { name: "Layers panel", exact: true }).click();
  await p.getByTestId("layers-panel").locator('[data-do="hide"]').click();
  await p.mouse.click(60, 650);
  await app.frame();
  expect(await px(app, 930, 330), "the source itself is gone from the canvas").toEqual(ground);
  expect(await px(app, 437, 487), "and the fill still has it").toEqual(blue);
  await p.keyboard.press("Control+z"); // (shown again)
  await app.frame();
  // the source changes (its fill is taken away): the fill follows
  await p.mouse.click(930, 330);
  await p.click('[data-paint="fill"]');
  await pop.locator(".colour-none").click();
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await app.frame();
  expect(await px(app, 437, 487), "the fill shows the change").not.toEqual(blue);
  // deep in and far out: tiles as big as the screen, then too small to see (their average colour), without a fault
  await app.wheel(550, 525, -6000);
  await app.frame();
  await app.wheel(550, 525, 20000);
  await app.frame();
  expect(app.consoleErrors).toEqual([]);
});

test("an objects fill of an objects fill shows the inner one, follows a change of the innermost source, and a cycle or itself as the source cannot hang or error", async ({ app }) => {
  const p = app.page;
  await outlineShapes(p);
  const pop = p.locator(".colour-pop");
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="ellipse"]').click();
  await app.drag({ x: 950, y: 320 }, { x: 1010, y: 380 }, 6); // S: the source
  const s = (await objs(app)).at(-1)!;
  const t = await pickedRect(app, [400, 320], [700, 470]);
  const setObjects = (target: [number, number], source: [number, number]) => objectsFill(app, target, source);
  // the share of a region's pixels that are the colour of S's middle, and of the ground (a flat average has neither a grid nor gaps)
  const [blue, ground] = [(await px(app, 980, 350)).join(), (await px(app, 60, 650)).join()]; // (before S loses its fill)
  const share = async (x0: number, y0: number, w: number, h: number) => {
    let [nb, ng, n] = [0, 0, 0];
    for (let y = y0 + 4; y < y0 + h; y += 8) for (let x = x0 + 4; x < x0 + w; x += 8, n++) {
      const c = (await px(app, x, y)).join();
      if (c === blue) nb++;
      else if (c === ground) ng++;
    }
    return { blue: nb / n, ground: ng / n };
  };
  await setObjects([670, 440], [980, 350]); // T <- S (clicks on the right of the shapes: the chooser of the step before may still cover their middle)
  await pickedRect(app, [400, 520], [700, 670]); // Q
  await setObjects([670, 640], [670, 440]); // Q <- T
  const inner = await share(400, 520, 300, 150);
  expect(inner.blue, "Q shows the ellipses of T's fill").toBeGreaterThan(0.1);
  expect(inner.ground, "and the gaps between them (not one flat colour)").toBeGreaterThan(0.1);
  // the innermost source loses its fill: Q, two fills away, follows
  await p.mouse.click(60, 650);
  await p.mouse.click(980, 350);
  await p.click('[data-paint="fill"]');
  await pop.locator(".colour-none").click();
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await app.frame();
  expect((await share(400, 520, 300, 150)).blue, "Q follows the change of S").toBeLessThan(inner.blue / 4);
  // a cycle (S uses T, T uses S) and a shape that is its own source: drawn, no error
  await p.keyboard.press("Control+z"); // (S has its fill again, so it can be clicked)
  await setObjects([980, 350], [670, 440]);
  await setObjects([670, 440], [670, 440]);
  await app.wheel(550, 395, -3000);
  await app.frame();
  expect(app.consoleErrors).toEqual([]);
  expect(s.id).not.toBe(t.id);
});

test("an objects fill follows a source while it is being resized, before the release, and ends as it was shown (ADR 0154)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="ellipse"]').click();
  await app.drag({ x: 950, y: 320 }, { x: 1010, y: 380 }, 6); // S: the source
  await pickedRect(app, [400, 320], [700, 470]); // T, filled with S
  await objectsFill(app, [670, 440], [980, 350]);
  // what T looks like: its pixels on a grid
  const look = async () => {
    const out: string[] = [];
    for (let y = 330; y < 470; y += 9) for (let x = 410; x < 700; x += 9) out.push((await px(app, x, y)).join());
    return out.join(" ");
  };
  const before = await look();
  await p.keyboard.press("v");
  await p.mouse.click(60, 650);
  await p.mouse.click(980, 350); // pick S
  await app.frame();
  const c = (await p.evaluate(() => window.__canvastDebug.selectionFrame()))!.corners;
  await p.mouse.move(c[2]![0], c[2]![1]);
  await p.mouse.down();
  await p.mouse.move(c[2]![0] + 20, c[2]![1] + 70, { steps: 6 });
  await app.frame();
  const during = await look();
  expect(during, "T follows S while it is still being resized").not.toBe(before);
  await p.mouse.up();
  await app.frame();
  const after = (await look()).split(" ");
  const off = during.split(" ").filter((v, i) => v !== after[i]).length;
  expect(off, `and ends as it was shown (${off} of ${after.length} points differ; a point on an edge may be smoothed differently)`).toBeLessThanOrEqual(after.length / 100);
  expect(app.consoleErrors).toEqual([]);
});

test("an objects fill of a sheet follows a picture on the sheet: while it is dragged (the rest of the view too), once let go, and when it is deleted", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("import-input").setInputFiles({ name: "icon.png", mimeType: "image/png", buffer: makePng(120, 120, (x, y) => ((x >> 3) + (y >> 3)) % 2 ? [220, 40, 40, 255] : [40, 80, 230, 255]) });
  await expect.poll(async () => (await objs(app)).length).toBe(1);
  const icon = (await objs(app))[0]!.id;
  const boxOf = async () => (await p.evaluate((id) => window.__canvastDebug.objectScreen(id)!.box, icon));
  const b = await boxOf();
  await p.evaluate(() => window.__canvastDebug.setTool("sheet"));
  await app.drag({ x: b.minX - 60, y: b.minY - 60 }, { x: b.maxX + 60, y: b.maxY + 60 }, 6); // (a sheet drawn round it takes it)
  expect((await objs(app)).find((o) => o.id === icon), "the picture is on the sheet").toHaveProperty("parent");
  // (with no fill of its own: still the source, clicked inside where nothing on it is)
  await p.evaluate(async (id) => { window.__canvastDebug.setTool("select"); window.__canvastDebug.select([id]); await window.__canvastDebug.runCommand("paint.set", { which: "fill", paint: null }); window.__canvastDebug.select([]); }, (await objs(app)).find((o) => o.id !== icon)!.id);
  await pickedRect(app, [880, 200], [1120, 540]);
  await objectsFill(app, [1000, 370], [b.minX - 40, b.maxY + 40]); // the fill: the sheet
  /** The pixels of an area. */
  const look = (x0: number, y0: number, x1: number, y1: number) => p.evaluate(([a0, c0, a1, c1]) => {
    const c = document.getElementById("canvas") as HTMLCanvasElement, k = c.width / c.clientWidth;
    return [...c.getContext("2d")!.getImageData(a0! * k, c0! * k, (a1! - a0!) * k, (c1! - c0!) * k).data].join();
  }, [x0, y0, x1, y1]);
  const fill = () => look(890, 210, 1110, 530);
  const sheet = () => look(b.minX - 55, b.minY - 55, b.maxX + 55, b.maxY + 55);
  await p.keyboard.press("v");
  await p.evaluate((id) => window.__canvastDebug.select([id]), icon);
  await app.frame();
  const before = await fill(), sheetBefore = await sheet();
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  await p.mouse.move(cx, cy);
  await p.mouse.down();
  await p.mouse.move(cx + 30, cy + 25, { steps: 6 });
  await app.frame();
  await expect.poll(sheet, { message: "the picture moves on the screen while it is dragged" }).not.toBe(sheetBefore);
  await expect.poll(fill, { message: "and the fill follows" }).not.toBe(before);
  await p.mouse.up();
  await app.frame();
  const after = await fill();
  expect(after, "and once let go").not.toBe(before);
  await p.keyboard.press("Delete");
  await app.frame();
  expect(await fill(), "and when it is deleted").not.toBe(after);
  expect(app.consoleErrors).toEqual([]);
});

test("Vary each copy: turned copies differ from plain ones, stay the same after a reload, change with a new seed, are drawn one by one when shown large, and at nothing varied are exactly the plain fill (ADR 0173)", async ({ app }) => {
  const p = app.page;
  const pop = p.locator(".colour-pop");
  // the source: an ellipse and a flat bar, grouped (a click on one gives the fill both)
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="ellipse"]').click();
  await app.drag({ x: 950, y: 300 }, { x: 1010, y: 360 }, 6);
  await p.locator('[data-shape-kind="rect"]').click();
  await app.drag({ x: 1030, y: 320 }, { x: 1100, y: 340 }, 6);
  await p.keyboard.press("v");
  await p.mouse.click(980, 330);
  await p.keyboard.down("Shift");
  await p.mouse.click(1065, 330);
  await p.keyboard.up("Shift");
  await p.keyboard.press("Control+g");
  await pickedRect(app, [400, 320], [700, 470]); // T
  await objectsFill(app, [670, 440], [980, 330]);
  // (read in one call in the page: hundreds of round trips take longer than a poll waits)
  const look = () => p.evaluate(() => {
    const out: string[] = [];
    for (let y = 330; y < 470; y += 7) for (let x = 410; x < 700; x += 7) out.push(window.__canvastDebug.pixelAt(x, y).join());
    return out.join(" ");
  });
  const plain = await look();
  const set = async (pairs: Array<[string, string]>, newSeed = false) => {
    await openFill(app, [670, 440]);
    for (const [key, v] of pairs) {
      const el = pop.locator(`#tex-${key}`);
      if ((await el.evaluate((e) => e.tagName)) === "SELECT") await el.selectOption(v);
      else {
        await el.fill(v);
        await el.press("Enter");
      }
    }
    if (newSeed) await pop.locator("[data-tex-newseed]").click();
    await p.keyboard.press("Escape");
    await p.mouse.click(60, 650);
    await app.frame();
  };
  await set([["vrot", "45"], ["vsize", "30"]]);
  const varied = await look();
  expect(varied, "turned and sized copies").not.toBe(plain);
  expect(await p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await app.frame();
  await expect.poll(look, { message: "the same copies after a reload" }).toBe(varied);
  await set([], true);
  expect(await look(), "a new seed: other copies").not.toBe(varied);
  // an SVG of it: the copies as vectors, a <use> of each object for each copy, turned and sized as on the canvas (not one stretched arrangement)
  await p.mouse.click(60, 650);
  await p.mouse.click(670, 440);
  await exportWith(p, "exportpic");
  const dlg = p.getByTestId("export-dialog");
  await dlg.locator('[data-format="svg"]').click();
  const [download] = await Promise.all([p.waitForEvent("download"), dlg.locator('[data-ex="download"]').click()]);
  const svg = (await import("node:fs")).readFileSync((await download.path())!, "utf8");
  await dlg.locator('[data-ex="close"]').click();
  const uses = svg.match(/<use xlink:href="#t\d+p[01]" transform="[^"]*rotate\(([-\d.]+)\) scale\(([-\d.]+) /g) ?? [];
  expect(uses.length, "a copy for each cell in the shape").toBeGreaterThan(10);
  expect(new Set(uses.map((u) => /rotate\(([-\d.]+)\)/.exec(u)![1])).size, "each turned its own way").toBeGreaterThan(5);
  expect(svg).not.toContain("<image");
  expect(svg).not.toMatch(/<g id="t\d+i"/); // (the arrangement stretched over a block of cells)
  // shown large (a copy over a few hundred px): drawn one by one, still the shape's pattern (copies and the space between them)
  await p.evaluate(() => window.__canvastDebug.jump(3));
  await app.frame();
  const vp = p.viewportSize()!;
  const seen = new Set<string>();
  for (let y = 100; y < vp.height - 100; y += 20) for (let x = 420; x < vp.width - 100; x += 20) seen.add((await px(app, x, y)).join());
  expect(seen.size, "copies and gaps, not one flat colour").toBeGreaterThan(1);
  await p.evaluate(() => window.__canvastDebug.jump(-3));
  await app.frame();
  // nothing varied, copies of the arrangement: exactly the plain fill
  await set([["vrot", "0"], ["vsize", "0"], ["veach", "all"]]);
  expect(await look(), "nothing varied: the plain fill, pixel for pixel").toBe(plain);
  expect(app.consoleErrors).toEqual([]);
});

test("a varied fill deep in shows the copy that is there, not the plain layout's; far out it is still a pattern, not one flat colour (ADR 0173)", async ({ app }) => {
  const p = app.page;
  // a red ellipse and a yellow star, grouped: the source
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="ellipse"]').click();
  await app.drag({ x: 950, y: 300 }, { x: 1010, y: 360 }, 6);
  await p.locator('[data-shape-kind="star"]').click();
  await app.drag({ x: 1030, y: 300 }, { x: 1090, y: 360 }, 6);
  await p.keyboard.press("v");
  for (const [x, hex] of [[980, "e02020"], [1060, "f0d020"]] as const) {
    await openFill(app, [x, 330]);
    await p.locator(".colour-pop [data-hex]").fill(hex);
    await p.locator(".colour-pop [data-hex]").press("Enter");
  }
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await p.mouse.click(980, 330);
  await p.keyboard.down("Shift");
  await p.mouse.click(1060, 330);
  await p.keyboard.up("Shift");
  await p.keyboard.press("Control+g");
  await pickedRect(app, [420, 200], [800, 580]);
  await objectsFill(app, [780, 560], [980, 330]);
  await openFill(app, [780, 560]);
  for (const [k, v] of [["vrot", "45"], ["vsize", "40"], ["vjit", "20"]] as const) {
    await p.locator(`.colour-pop #tex-${k}`).fill(v);
    await p.locator(`.colour-pop #tex-${k}`).press("Enter");
  }
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await app.frame();
  // a point well inside a red copy and one well inside a yellow one (the middle of a run of the same colour)
  const kind = (c: number[]) => (c[0]! > 200 && c[1]! < 80 ? "red" : c[0]! > 200 && c[1]! > 180 && c[2]! < 100 ? "yellow" : "");
  // the scan runs in the page in one call (thousands of pixelAt round trips took minutes under load)
  const find = async (want: string) => {
    const at = await p.evaluate((w) => {
      const kind = (c: number[]) => (c[0]! > 200 && c[1]! < 80 ? "red" : c[0]! > 200 && c[1]! > 180 && c[2]! < 100 ? "yellow" : "");
      for (let y = 230; y < 560; y += 6) for (let x = 450; x < 780; x += 6) {
        const ring = [[0, 0], [-5, 0], [5, 0], [0, -5], [0, 5]].map(([dx, dy]) => window.__canvastDebug.pixelAt(x + dx!, y + dy!));
        if (ring.every((c) => kind(c) === w)) return [x, y] as const;
      }
      return null;
    }, want);
    if (!at) throw new Error(`no ${want} copy found`);
    return at;
  };
  for (const want of ["red", "yellow"]) {
    const [x, y] = await find(want);
    // far in at that point (the wheel keeps it under the pointer), through every depth: drawn from the copy's picture, drawn again from its
    // objects once larger than that (positions near 10^11 px, kept in doubles), and past where the texture is drawn as a pattern
    for (let i = 1; i <= 50; i++) {
      await app.wheel(x, y, -800);
      await app.frame();
      expect(kind(await px(app, x, y)), `${want} at notch ${i}`).toBe(want);
    }
    for (let i = 0; i < 50; i++) await app.wheel(x, y, 800);
    await app.frame();
  }
  // far out: about 12 px wide, still copies of both colours, not one flat average
  await p.evaluate(() => window.__canvastDebug.jump(-5));
  await app.frame();
  const vp = p.viewportSize()!;
  const far = await p.evaluate(([w, h]) => {
    const out = new Set<string>();
    for (let y = h! / 2 - 40; y < h! / 2 + 40; y++) for (let x = w! / 2 - 40; x < w! / 2 + 40; x++) out.add(window.__canvastDebug.pixelAt(x, y).join());
    return [...out].map((c) => c.split(",").map(Number));
  }, [vp.width, vp.height]);
  const seen = new Set(far.map(kind));
  expect(seen.has("red") && seen.has("yellow"), "both colours far out").toBe(true);
  expect(app.consoleErrors).toEqual([]);
});

test("a sparse objects fill (small shapes far apart) far out is the colour of its shapes, not pale or white", async ({ app }) => {
  const p = app.page;
  const pop = p.locator(".colour-pop");
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="ellipse"]').click();
  await app.drag({ x: 900, y: 300 }, { x: 960, y: 360 }, 6);
  const rect = await pickedRect(app, [400, 450], [700, 600]);
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-mode="objects"]').click();
  await pop.locator("[data-tex-pick]").click();
  await p.mouse.click(930, 330);
  await p.keyboard.press("Enter");
  for (const [k, v] of [["sx", "300"], ["sy", "300"], ["scale", "10"]]) await pop.locator(`[data-tex-num="${k}"]`).fill(v!);
  await pop.locator('[data-tex-num="scale"]').press("Enter");
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { spacing?: number[] } | undefined)?.spacing).toEqual([3, 3]);
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { scale?: number } | undefined)?.scale).toBeCloseTo(0.1, 5);
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  // far out the tiles are below 2 px and the shape is one flat colour: that of the ellipses (blue), whatever little of the tile they cover
  await app.wheel(550, 525, 4500);
  await p.mouse.move(60, 650); // (off the shape: the pointer over it outlines it)
  await app.frame();
  const seen = new Set<string>();
  for (let y = 505; y <= 545; y += 4) for (let x = 530; x <= 570; x += 4) seen.add((await px(app, x, y)).join());
  const flat = [...seen].filter((c) => { const [r, , b] = c.split(",").map(Number); return b! > r! + 60; }); // blue, not the grey-green ground
  expect(flat.length, "the shape is still blue far out").toBeGreaterThan(0);
  for (const c of flat) {
    const [r, g, b] = c.split(",").map(Number) as [number, number, number];
    // between the ellipse's outline (31,35,41) and its fill (37,99,235): an average cannot be brighter than anything it averages
    expect([r <= 40 && r >= 28, g <= 102 && g >= 32, b <= 238 && b >= 38].every(Boolean), `${c} lies between the outline and the fill of the ellipses`).toBe(true);
  }
});

test("an SVG export of an objects fill is the tile put where the canvas puts it (as images cut to the shape), not one flat colour", async ({ app }) => {
  const p = app.page;
  const pop = p.locator(".colour-pop");
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="ellipse"]').click();
  await app.drag({ x: 900, y: 300 }, { x: 960, y: 360 }, 6);
  const rect = await pickedRect(app, [400, 450], [700, 600]);
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-mode="objects"]').click();
  await pop.locator("[data-tex-pick]").click();
  await p.mouse.click(930, 330);
  await p.keyboard.press("Enter");
  await pop.locator('[data-tex-sel="tile"]').selectOption("hex-h");
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { tile?: string } | undefined)?.tile).toBe("hex-h");
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await p.mouse.click(670, 580);
  await exportWith(p, "exportpic");
  const dlg = p.getByTestId("export-dialog");
  await dlg.locator('[data-format="svg"]').click();
  const [download] = await Promise.all([p.waitForEvent("download"), dlg.locator('[data-ex="download"]').click()]);
  const svg = (await import("node:fs")).readFileSync((await download.path())!, "utf8");
  expect(svg, "the tile, put where the canvas puts it, cut to the shape (no <pattern>: Qt's SVG leaves it empty)").toMatch(/<g clip-path="url\(#t\d+c\)"><use xlink:href="#t\d+i"/);
  expect(svg).not.toContain("<pattern");
  expect(svg, "the shapes of the source as vectors (one group, used for each tile), not a picture of them").not.toContain("<image");
  expect(svg).toMatch(/<g id="t\d+i" transform="scale\([^)]+\)">\s*<path /);
  // drawn: the blue ellipses and the clear gaps between them are both there (a flat fill has one or the other)
  const share = await p.evaluate(async (text) => {
    const img = new Image();
    img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text)))}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 400;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0, 400, 400);
    const d = g.getImageData(0, 0, 400, 400).data;
    let [blue, clear] = [0, 0];
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3]! === 0) clear++;
      else if (d[i + 2]! > 180 && d[i]! < 90) blue++;
    }
    return { blue: blue / (d.length / 4), clear: clear / (d.length / 4) };
  }, svg);
  expect(share.blue, "ellipses of the tile").toBeGreaterThan(0.05);
  expect(share.clear, "gaps between them").toBeGreaterThan(0.05);
});

test("an SVG export of a picture fill is the picture itself, put where the canvas puts it and cut to the shape (not its average colour)", async ({ app }) => {
  const p = app.page;
  const picture = await place(app, "halves.png", makePng(40, 40, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255])));
  const rect = await pickedRect(app, [400, 450], [600, 550]);
  const pop = p.locator(".colour-pop");
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-mode="image"]').click();
  await pop.locator("[data-tex-pick]").click();
  const pb = await boxOf(app, picture.id);
  await p.mouse.click(Math.round((pb.minX + pb.maxX) / 2), Math.round((pb.minY + pb.maxY) / 2));
  await p.keyboard.press("Enter");
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { type?: string } | undefined)?.type).toBe("texture");
  await p.keyboard.press("Escape");
  await p.mouse.click(60, 650);
  await p.mouse.click(500, 500);
  await exportWith(p, "exportpic");
  const dlg = p.getByTestId("export-dialog");
  await dlg.locator('[data-format="svg"]').click();
  const [download] = await Promise.all([p.waitForEvent("download"), dlg.locator('[data-ex="download"]').click()]);
  const svg = (await import("node:fs")).readFileSync((await download.path())!, "utf8");
  expect(svg).toMatch(/<g clip-path="url\(#t\d+c\)"><use xlink:href="#t\d+i"/);
  expect(svg).toMatch(/<image id="t\d+i" xlink:href="data:image\/png;base64,/);
  expect(svg, "design tools leave a <pattern> empty").not.toContain("<pattern");
  const side = await p.evaluate(async (text) => {
    const img = new Image();
    img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text)))}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 200;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0, 200, 200);
    const at = (x: number, y: number) => [...g.getImageData(x, y, 1, 1).data];
    return { left: at(30, 100), right: at(170, 100) };
  }, svg);
  expect(is(side.left as never, 255, 0, 0), `left half red (${side.left})`).toBe(true);
  expect(is(side.right as never, 0, 0, 255), `right half blue (${side.right})`).toBe(true);
});

test("Ctrl+C on a picture or a GIF puts only the picture on the system clipboard (the still as it looks, a GIF as its current frame), and Ctrl+V here pastes the picture itself", async ({ app }) => {
  test.skip(app.page.context().browser()?.browserType().name() !== "chromium", "the clipboard picture is read back in Chromium");
  const p = app.page;
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const clip = () => p.evaluate(async () => {
    const it = (await navigator.clipboard.read())[0]!;
    const bmp = it.types.includes("image/png") ? await createImageBitmap(await it.getType("image/png")) : null;
    return { types: it.types, w: bmp?.width ?? 0, h: bmp?.height ?? 0 };
  });
  const a = await place(app);
  await p.keyboard.press("v");
  await p.keyboard.press("Control+a");
  await p.keyboard.press("Control+c");
  await expect.poll(async () => (await clip()).types.join(",")).toBe("image/png"); // (no "N objects" text: an app that prefers text still gets the picture)
  expect(await clip()).toMatchObject({ w: 120, h: 80 });
  await p.keyboard.press("Control+v");
  await expect.poll(async () => (await objs(app)).length).toBe(2);
  expect((await objs(app)).map((o) => (o as Pic & { assetId?: string }).assetId)).toEqual([(a as Pic & { assetId?: string }).assetId, (a as Pic & { assetId?: string }).assetId]);
  // a GIF goes as the frame it shows
  await p.getByTestId("import-input").setInputFiles({ name: "t.gif", mimeType: "image/gif", buffer: Buffer.from(encodeGif(8, 8, [[255, 0, 0], [0, 0, 255]], [0, 1].map((c) => ({ w: 8, h: 8, pixels: Array(64).fill(c) })))) });
  await expect.poll(async () => (await objs(app)).length).toBe(3);
  await app.frame();
  const g = (await objs(app)).at(-1)!;
  const gb = await boxOf(app, g.id);
  await p.keyboard.press("v");
  await p.mouse.click(Math.round((gb.minX + gb.maxX) / 2), Math.round((gb.minY + gb.maxY) / 2));
  await p.keyboard.press("Control+c");
  await expect.poll(async () => (await clip()).types.join(",")).toBe("image/png");
  expect(await clip()).toMatchObject({ w: 8, h: 8 });
  expect(app.consoleErrors).toEqual([]);
});

test("Ctrl+C on a shape with a picture fill puts the picture of it on the system clipboard, not the megabytes of SVG text an embedded fill would be", async ({ app }) => {
  test.skip(app.page.context().browser()?.browserType().name() !== "chromium", "the clipboard picture is read back in Chromium");
  const p = app.page;
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const picture = await place(app, "halves.png", makePng(40, 40, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255])));
  const rect = await pickedRect(app, [400, 450], [600, 550]);
  const pop = p.locator(".colour-pop");
  await p.click('[data-paint="fill"]');
  await pop.locator('[data-mode="image"]').click();
  await pop.locator("[data-tex-pick]").click();
  const pb = await boxOf(app, picture.id);
  await p.mouse.click(Math.round((pb.minX + pb.maxX) / 2), Math.round((pb.minY + pb.maxY) / 2));
  await p.keyboard.press("Enter");
  await expect.poll(async () => ((await fillOf(app, rect.id)).fill as { type?: string } | undefined)?.type).toBe("texture");
  await p.keyboard.press("Escape");
  await p.mouse.click(500, 500);
  await p.keyboard.press("Control+c");
  await expect.poll(async () => p.evaluate(async () => (await navigator.clipboard.read())[0]?.types.join(",") ?? "")).toBe("image/png");
  await p.keyboard.press("Control+v");
  await expect.poll(async () => (await objs(app)).filter((o) => o.kind === "path").length).toBe(2);
  expect(app.consoleErrors).toEqual([]);
});

test("a picture can have a drop shadow too: it is drawn beside the picture, and the picture's own pixels are not adjusted twice", async ({ app }) => {
  const p = app.page;
  const pic = await place(app);
  await p.keyboard.press("v");
  const b = await boxOf(app, pic.id);
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  const mid = [Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2)] as const;
  const below = [mid[0], Math.round(b.maxY) + 5] as const;
  const bg = await px(app, below[0], below[1]);
  const inside = await px(app, mid[0], mid[1]);
  await openAdjust(p);
  await p.locator('.adjust-pop [data-adj-num="dropOpacity"]').fill("100");
  await p.locator('.adjust-pop [data-adj-num="dropOpacity"]').blur();
  await app.frame();
  expect(await px(app, below[0], below[1]), "a shadow below the picture").not.toEqual(bg);
  expect(await px(app, mid[0], mid[1]), "the picture itself is as it was").toEqual(inside);
});

test("an adjustment's number can be dragged left or right to change it, like the other number fields: one undo step", async ({ app }) => {
  const p = app.page;
  const pic = await place(app);
  await p.keyboard.press("v");
  const b = await boxOf(app, pic.id);
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  await openAdjust(p);
  for (const key of ["exposure", "dropBlur"]) {
    const f = p.locator(`.adjust-pop [data-adj-num="${key}"]`);
    await f.scrollIntoViewIfNeeded();
    const r = (await f.boundingBox())!;
    const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2);
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + 40, y, { steps: 6 });
    await p.mouse.up();
    expect(Number(await f.inputValue()), `${key} follows the drag`).toBeGreaterThan(0);
  }
  // with Shift the value lands on the round steps of its range (a range of 200 has steps of 10; a range of 100, of 5)
  for (const [key, step] of [["contrast", 10], ["sharpen", 5]] as const) {
    const f = p.locator(`.adjust-pop [data-adj-num="${key}"]`);
    await f.scrollIntoViewIfNeeded();
    const r = (await f.boundingBox())!;
    const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2);
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.keyboard.down("Shift");
    await p.mouse.move(x + 27, y, { steps: 9 });
    await p.mouse.up();
    await p.keyboard.up("Shift");
    const v = Number(await f.inputValue());
    expect(v, `${key} moved`).toBeGreaterThan(0);
    expect(v % step, `${key} is on a step of ${step}`).toBe(0);
  }
  const adj = (await objs(app)).find((o) => o.id === pic.id)!.adjust!;
  expect(adj["exposure"]).toBeGreaterThan(0);
  await p.keyboard.press("Control+z");
  expect((await objs(app)).find((o) => o.id === pic.id)!.adjust?.["exposure"], "the first drag is its own undo step").toBeGreaterThan(0);
});

test("every group of adjustments has its own Reset: it takes that group off, one undo step, and is off while the group is untouched", async ({ app }) => {
  const p = app.page;
  const pic = await place(app);
  await p.keyboard.press("v");
  const b = await boxOf(app, pic.id);
  await p.mouse.click(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  await openAdjust(p);
  const adj = async () => (await objs(app)).find((o) => o.id === pic.id)!.adjust;
  const reset = (name: string) => p.locator(`.adjust-pop [data-group-reset="${name}"]`);
  await expect(reset("Light"), "nothing to reset yet").toBeDisabled();
  for (const [key, v] of [["exposure", "30"], ["saturation", "-20"], ["blur", "10"]] as const) {
    await p.locator(`.adjust-pop [data-adj-num="${key}"]`).fill(v);
    await p.locator(`.adjust-pop [data-adj-num="${key}"]`).blur();
  }
  expect(await adj()).toEqual({ exposure: 30, saturation: -20, blur: 10 });
  await expect(reset("Light")).toBeEnabled();
  await reset("Light").click();
  expect(await adj(), "only the Light group went").toEqual({ saturation: -20, blur: 10 });
  await expect(reset("Light")).toBeDisabled();
  await reset("Colour").click();
  await reset("Detail").click();
  expect(await adj(), "all gone").toBeUndefined();
  await p.keyboard.press("Control+z");
  expect(await adj(), "undo brings back the last group reset").toEqual({ blur: 10 });
});
