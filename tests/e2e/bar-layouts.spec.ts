import { expect, floatingProblems, test } from "./harness";
import type { App } from "./harness";

/**
 * The Properties bar near the selection (ADR 0198): value chips just above what is selected, each opening its options as a form, and the one
 * rule of the tools that make things (what a tool has just made stays selected, its chips edit it and the next one takes it). Every chip of
 * every kind is checked against the rules of floating bars (`floatingProblems`). (The app's own place since 0.58.27; every other spec uses the bar at the top: harness.ts.)
 */
const set = (app: App, key: string, value: unknown) => app.page.evaluate(([k, v]) => window.__canvastDebug.setSetting(k, v), [key, value] as const);
const objects = (app: App) => app.page.evaluate(() => window.__canvastDebug.objects() as Array<{ id: string; container?: unknown; fill?: unknown; kind: string; flipX?: true }>);
const select = (app: App, ids: string[]) => app.page.evaluate((x) => window.__canvastDebug.select(x), ids);
/** Open every chip in turn (the ones near the selection, or at the top) and gather the rules each breaks. */
async function auditChips(app: App, where: string): Promise<string[]> {
  const p = app.page;
  const out: string[] = [];
  const ids = await p.locator(`${where} [data-vchip]:not([data-part])`).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["vchip"]!));
  expect(ids.length, `chips in ${where}`).toBeGreaterThan(0);
  for (const id of ids) {
    await p.locator(`${where} [data-vchip="${id}"]`).click();
    await expect(p.locator(".vchip-pop")).toBeVisible();
    out.push(...(await floatingProblems(p)).map((m) => `${id}: ${m}`));
    await p.keyboard.press("Escape");
    await expect(p.locator(".vchip-pop")).toHaveCount(0);
  }
  return [...out, ...(await floatingProblems(p))];
}

test("a shape drawn with the Shape tool: its chips stand above it and edit it, the tool stays, and the next shape takes the colour", async ({ app }) => {
  const p = app.page;
  await set(app, "ui.properties", "near");
  await p.keyboard.press("u");
  await app.drag({ x: 500, y: 380 }, { x: 700, y: 520 }, 6);
  await expect(p.getByRole("radio", { name: "Shape and path" })).toHaveAttribute("aria-checked", "true");
  const near = p.locator(".props-near");
  // (named groups as the Actions bar's: the section's name, and on its chip the section's icon and value)
  await expect(near.locator(".tb-cap")).toHaveText(["Appearance", "Shape", "Flip", "Size"]);
  // a group's name never leaves empty room beside its controls: the Actions bar's Attach (one button, a longer name) is as wide as its button
  const attach = await p.locator('.ctx-bar .tb-captioned:has([data-ctx="attach"])').evaluate((g) => { const row = g.querySelector(".tb-row")!.getBoundingClientRect(), cs = getComputedStyle(g); return g.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - row.width; });
  expect(attach, "no empty room beside Attach's button").toBeLessThanOrEqual(1);
  expect((await near.boundingBox())!.y + (await near.boundingBox())!.height, "the chips above the shape, clear of its rotate handle (26 px over it)").toBeLessThanOrEqual(380 - 26 - 6);
  // the Shape chip: its corner radius is the drawn shape's
  const chip = near.locator('[data-vchip="shape"]');
  await chip.click();
  const radius = p.locator(".vchip-pop").getByLabel("Corner radius (px)");
  await radius.fill("20");
  await radius.press("Enter");
  await expect(chip, "the chip reads it, its popover still open").toContainText("20 px");
  // a double-click on a value's name puts it back to its usual value, as in Adjust and Patterns (every value of the app that has one)
  await p.locator(".vchip-pop label:has([data-sel-radius])").dblclick({ position: { x: 4, y: 6 } });
  await expect(chip, "the radius back to 0").toContainText("0 px");
  await p.keyboard.press("Escape");
  // While the view moves (a wheel zoom), nothing of the selection's floats over the canvas: its chips, a popover open from one (closed),
  // the Actions bar (docked at the bottom too); they are back when it rests.
  await chip.click();
  await expect(p.locator(".vchip-pop")).toBeVisible();
  await p.evaluate(() => {
    const w = window as unknown as { __mv: boolean[][] };
    w.__mv = [];
    const vis = (sel: string): boolean => [...document.querySelectorAll<HTMLElement>(sel)].some((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden");
    const loop = (): void => {
      w.__mv.push([window.__canvastDebug.viewMoving(), vis(".props-near"), vis(".props-chips"), vis(".vchip-pop"), vis('[data-testid="context-bar"]')]);
      if (w.__mv.length < 600) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await p.mouse.move(900, 650);
  for (let i = 0; i < 4; i++) await p.mouse.wheel(0, -120);
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.viewMoving())).toBe(false);
  const moving = await p.evaluate(() => (window as unknown as { __mv: boolean[][] }).__mv.filter((r) => r[0]));
  expect(moving.length, "frames while the view moved").toBeGreaterThan(0);
  expect(moving.filter((r) => r.slice(1).some(Boolean)), "shown while the view moved").toEqual([]);
  await expect(near).toBeVisible();
  await expect(p.getByTestId("context-bar")).toBeVisible();
  await expect(p.locator(".vchip-pop")).toBeHidden();
  // Appearance is its three buttons at once (Fill, Outline, Outline options: no chip to open first, no width beside them, that is in the
  // options); a fill for this shape is the next one's too
  await expect(near.locator('[data-vchip="look"]').first()).toHaveAttribute("data-part", "0");
  expect(await near.locator('[data-vchip="look"]').evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")))).toEqual(["Fill", "Outline", "Outline options"]);
  // an icon alone on the top bar wears the corner mark, as on the Actions bar; a chip with its value has none (held down while open)
  expect(await near.locator('[data-vchip="look"][aria-label="Fill"]').evaluate((e) => getComputedStyle(e, "::after").content), "Fill's mark").not.toBe("none");
  expect(await near.locator('[data-vchip="shape"]').evaluate((e) => getComputedStyle(e, "::after").content), "no mark on a worded chip").toBe("none");
  // a section's button shown at once runs as the bar's own does: Flip mirrors the shape (its own listener, not only the bar's shared one)
  // (a shape is mirrored in its points: what it is changes, and a second Flip gives it back)
  const shapeNow = async () => JSON.stringify((await objects(app))[0]);
  const unflipped = await shapeNow();
  expect(await floatingProblems(p), "before Flip").toEqual([]);
  await near.locator('[data-vchip="flip"][aria-label="Flip horizontally"]').click({ timeout: 5000 });
  await expect.poll(shapeNow, "Flip from the chips").not.toBe(unflipped);
  await near.locator('[data-vchip="flip"][aria-label="Flip horizontally"]').click({ timeout: 5000 }); // (the chips stay by the selection after a flip)
  await expect.poll(shapeNow, "flipped back").toBe(unflipped);
  expect(await floatingProblems(p), "after Flip").toEqual([]);
  const fillCover = await near.locator('[data-vchip="look"][aria-label="Fill"]').evaluate((b) => {
    const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!hit || b.contains(hit)) return null;
    const box = (e: Element) => { const q = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()}.${[...e.classList].join(".")}#${e.id} ${Math.round(q.x)},${Math.round(q.y)} ${Math.round(q.width)}x${Math.round(q.height)} z=${getComputedStyle(e).zIndex}`; };
    const chain: string[] = [];
    for (let e: Element | null = hit; e && e !== document.body; e = e.parentElement) chain.push(box(e));
    return { fill: box(b), near: box(b.closest(".props-near")!), hit: chain };
  });
  expect(fillCover, "nothing over the Fill chip").toBeNull();
  await near.locator('[data-vchip="look"][aria-label="Fill"]').click({ timeout: 5000 });
  await expect(p.locator(".vchip-pop"), "no popover first").toBeHidden();
  // a colour tried by dragging in the picker is no drag on the canvas: the chips stay the selection's (not the tool's own, Brush and Options)
  const slider = (await p.locator(".colour-pop .cp-wheel, .colour-pop .cp-plane, .colour-pop [data-slider='1']").first().boundingBox())!; // (whichever the picker's layout shows)
  await p.mouse.move(slider.x + slider.width * 0.3, slider.y + slider.height / 2);
  await p.mouse.down();
  await p.mouse.move(slider.x + slider.width * 0.7, slider.y + slider.height / 2, { steps: 4 });
  await expect(near.locator(".tb-cap"), "while the colour is dragged").toHaveText(["Appearance", "Shape", "Flip", "Size"]);
  await p.mouse.up();
  const hex = p.locator(".colour-pop [data-hex]");
  await hex.fill("ff8800");
  await hex.press("Enter");
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  const first = (await objects(app))[0]!;
  expect(JSON.stringify(first.fill)).toContain("ff8800");
  await app.drag({ x: 800, y: 180 }, { x: 920, y: 260 }, 6); // (clear of the chips, the Actions bar the drawn shape now has, and the dev panel)
  const second = (await objects(app)).at(-1)!;
  expect(second.id).not.toBe(first.id);
  expect(JSON.stringify(second.fill), "the tool kept the colour").toContain("ff8800");
  expect(await auditChips(app, ".props-near")).toEqual([]);
  // a shape just under the bars at the top right: its chips keep off them (drawn over the chips, they took the presses), beside them
  await select(app, []); // (the last shape's chips out of the way of the drag)
  await app.drag({ x: 960, y: 95 }, { x: 1200, y: 150 }, 6);
  const covered = () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".props-near [data-vchip]")].filter((c) => {
    const r = c.getBoundingClientRect();
    return !c.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }).map((c) => c.dataset["vchip"]));
  await expect.poll(covered, "every chip can be pressed").toEqual([]);
  await near.locator('[data-vchip="shape"]').click();
  await expect(p.locator(".vchip-pop")).toBeVisible();
  await p.keyboard.press("Escape");
  expect(app.consoleErrors).toEqual([]);
});

test("every chip of a sheet, a thing on it, several things and a mix keeps the rules of floating bars; the popover follows its chip", async ({ app }) => {
  const p = app.page;
  await set(app, "ui.properties", "near");
  for (const x of [300, 450, 600]) {
    await p.keyboard.press("u");
    await app.drag({ x, y: 300 }, { x: x + 100, y: 380 }, 4);
  }
  await p.keyboard.press("v");
  await p.keyboard.press("Control+a");
  await p.keyboard.press("Shift+A");
  await expect.poll(async () => (await objects(app)).some((o) => o.container)).toBe(true);
  const all = await objects(app);
  const sheet = all.find((o) => o.container)!.id;
  const kids = all.filter((o) => !o.container).map((o) => o.id);
  for (const [name, ids, expected] of [
    ["a sheet", [sheet], ["layout", "spacing", "columns"]],
    ["a thing on it", [kids[1]!], ["inlayout", "position"]],
    ["several", kids, ["colours"]],
  ] as const) {
    await select(app, [...ids]);
    const near = p.locator(".props-near");
    await expect(near).toBeVisible();
    for (const id of expected) await expect(near.locator(`[data-vchip="${id}"]`), `${name}: ${id}`).toBeVisible();
    expect(await auditChips(app, ".props-near"), name).toEqual([]);
  }
  // a mix: the Kind chip; choosing a kind changes the chips, and its popover stays by it (not at a corner of the window)
  await select(app, [sheet, kids[1]!]);
  const kind = p.locator('.props-near [data-vchip="kind"]');
  await kind.click();
  await p.locator('.vchip-pop [data-subject="shape"]').click();
  await expect(kind).toHaveAttribute("aria-expanded", "true");
  const [k, pop] = [(await kind.boundingBox())!, (await p.locator(".vchip-pop").boundingBox())!];
  expect(pop.x < k.x + k.width && pop.x + pop.width > k.x, "under or over its chip, not elsewhere").toBe(true);
  expect(Math.min(Math.abs(pop.y - (k.y + k.height)), Math.abs(k.y - (pop.y + pop.height))), "next to it").toBeLessThan(24);
  expect(await floatingProblems(p)).toEqual([]);
  // a small window: the sheet's chips stay inside it and scroll sideways, with the cue at the end that has more (as the Actions bar)
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 427, height: 900 });
  await select(app, [sheet]);
  const row = p.locator(".props-near > .props-row");
  await expect(row).toHaveAttribute("data-scroll-end", "");
  expect((await p.locator(".props-near").boundingBox())!.x + (await p.locator(".props-near").boundingBox())!.width, "inside the window").toBeLessThanOrEqual(427);
  await row.evaluate((r) => r.scrollTo({ left: r.scrollWidth }));
  await expect(row).toHaveAttribute("data-scroll-start", "");
  await row.locator("[data-vchip]").last().click();
  await expect(p.locator(".vchip-pop")).toBeVisible();
  expect(app.consoleErrors).toEqual([]);
});

test("a speech balloon's options are chips (Body, Tail) with the forms of every chip; a value set there reaches the balloon, and Add tail adds one", async ({ app }) => {
  const p = app.page;
  await set(app, "ui.properties", "near");
  await p.keyboard.press("q");
  await app.drag({ x: 560, y: 420 }, { x: 800, y: 580 }, 5);
  await p.keyboard.press("v");
  await p.mouse.click(680, 480);
  const near = p.locator(".props-near");
  await expect(near.locator(".tb-cap")).toHaveText(["Appearance", "Balloon", "Tail", "Flip", "Size"]);
  await expect(p.getByTestId("balloon-panel"), "no panel of its own any more").toHaveCount(0);
  expect(await auditChips(app, ".props-near")).toEqual([]);
  const tails = () => p.evaluate(() => (window.__canvastDebug.objects().find((o) => o["params"]) as unknown as { params: { balloon: { tails: Array<{ width: number }> } } }).params.balloon.tails);
  const w0 = (await tails())[0]!.width;
  await near.locator('[data-vchip="tail"]').click();
  const base = p.locator('.vchip-pop [data-bln="tailW"]');
  await base.fill("60");
  await base.press("Enter");
  await expect.poll(async () => (await tails())[0]!.width, "the tail's base is wider").toBeGreaterThan(w0);
  await p.locator('.vchip-pop [data-bl="addtail"]').click();
  await expect.poll(async () => (await tails()).length).toBe(2);
  await expect(p.locator('.vchip-pop [data-bln="which"]'), "two tails: which one is set").toBeVisible();
  expect(app.consoleErrors).toEqual([]);
});

test("with nothing selected a tool's chips are at the top; the palette opens a closed chip; back to the bar, the options are in it", async ({ app }) => {
  const p = app.page;
  await set(app, "ui.properties", "near");
  await p.keyboard.press("p");
  const top = p.locator(".props-chips");
  await expect(top.locator(".tb-cap")).toHaveText(["Appearance", "Pen"]);
  expect(await auditChips(app, ".props-chips")).toEqual([]);
  await p.keyboard.press("/");
  await p.keyboard.type("Stabilizer");
  await p.getByRole("option").filter({ hasText: "Properties" }).first().click();
  await expect(top.locator('[data-vchip="brush"]')).toHaveAttribute("aria-expanded", "true");
  await expect(p.locator(".vchip-pop").getByRole("button", { name: "Stabilizer" })).toHaveAttribute("aria-pressed", "true");
  await p.keyboard.press("Escape");
  await set(app, "ui.properties", "bar");
  await expect(p.getByRole("toolbar", { name: "Tool options" }).getByRole("button", { name: "Stabilizer" })).toBeVisible();
  await expect(top).toBeHidden();
  expect(app.consoleErrors).toEqual([]);
});

test("a text's chips are Appearance (its colour and outline at once), Text and Paragraph, every field named in full with its value whole; its colour picker stays off it", async ({ app }) => {
  const p = app.page;
  await set(app, "ui.properties", "near");
  await p.keyboard.press("t");
  await p.mouse.click(500, 420);
  await p.keyboard.type("abc");
  // while typing, the format bar stands where the Properties bar is: just above the words, as the chips stand above a selection (placeAbove)
  await expect.poll(async () => { const [f, w] = [(await p.locator(".text-format").boundingBox())!, (await p.getByTestId("text-editor").boundingBox())!]; return w.y - (f.y + f.height); }, "above the words, near them").toBeGreaterThan(0);
  expect((await p.getByTestId("text-editor").boundingBox())!.y - ((await p.locator(".text-format").boundingBox())!.y + (await p.locator(".text-format").boundingBox())!.height)).toBeLessThan(80);
  await p.keyboard.press("Escape");
  await p.keyboard.press("v");
  await select(app, [(await objects(app)).at(-1)!.id]);
  const near = p.locator(".props-near");
  await expect(near.locator(".tb-cap")).toHaveText(["Appearance", "Text", "Paragraph"]);
  expect(await near.locator('[data-vchip="look"]').evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")))).toEqual(["Text colour", "Text outline"]);
  expect(await auditChips(app, ".props-near")).toEqual([]);
  await near.locator('[data-vchip="paragraph"]').click();
  await expect(p.locator(".vchip-pop").getByText("Line height", { exact: true }), "the full name, not the bar's \"Line\"").toBeVisible();
  await p.keyboard.press("Escape");
  await near.locator('[data-vchip="look"][aria-label="Text colour"]').click();
  await expect(p.locator(".colour-pop")).toBeVisible();
  expect(await floatingProblems(p)).toEqual([]);
  expect(app.consoleErrors).toEqual([]);
});

test("with something selected, another tool's options stand at the top, never by the selection; back on Select they are the selection's again", async ({ app }) => {
  const p = app.page;
  await set(app, "ui.properties", "near");
  await p.keyboard.press("u");
  await app.drag({ x: 500, y: 380 }, { x: 700, y: 520 }, 6);
  await p.keyboard.press("v");
  const barBottom = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bar-bottom"));
  const bottom = await barBottom();
  for (const [key, first] of [["e", "Eraser"], ["t", "Appearance"], ["p", "Appearance"], ["l", "Lasso"], ["u", "Appearance"]] as const) {
    await p.keyboard.press(key);
    expect(await barBottom(), `${key}: the panels under the bars do not move as the chips come and go`).toBe(bottom);
    await expect(p.locator(".props-near"), `${key}: not by the selection`).toBeHidden();
    await expect(p.locator(".props-chips .tb-cap").first(), `${key}: the tool's own, at the top`).toHaveText(first);
  }
  await p.keyboard.press("v");
  await expect(p.locator(".props-near")).toBeVisible();
  expect(app.consoleErrors).toEqual([]);
});

test("every dropdown opens the app's one list: the arrows move, a choice rested on is taken with the list still open, Enter takes and closes", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("view-settings").click();
  const field = p.locator("select:visible").first();
  const before = await field.inputValue();
  await field.focus();
  await p.keyboard.press("ArrowDown"); // (opens the list, not the browser's)
  const list = p.locator(".combo-pop");
  await expect(list).toBeVisible();
  await expect(list.locator('[aria-selected="true"]')).toHaveCount(1);
  await p.keyboard.press("ArrowDown");
  await expect.poll(() => field.inputValue(), { message: "taken after a moment, the list still open" }).not.toBe(before);
  await expect(list).toBeVisible();
  expect(await floatingProblems(p)).toEqual([]);
  await p.keyboard.press("Enter");
  await expect(list).toHaveCount(0);
  expect(app.consoleErrors).toEqual([]);
});
