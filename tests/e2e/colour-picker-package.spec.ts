import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

/** The colour picker as a package (src/colour-picker/README.md): its demo page, built on its own, with every option on. No canvast code is loaded. */
// the picker's demo page: the snapshot's own copy (`npm run test:snap`, CANVAST_PICKER_DIR), else `dist-picker/` (`npm run build:picker`)
const DEMO = `file://${process.env["CANVAST_PICKER_DIR"] ? resolve(process.env["CANVAST_PICKER_DIR"], "demo.html") : fileURLToPath(new URL("../../dist-picker/demo.html", import.meta.url))}`;

test("colour picker package: six layouts (the triangle and the circle too), plane, transparency, text formats, contrast, harmonies, and a drag stays fast", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(DEMO);
  const cp = page.locator("#host .cp");
  const hex = cp.locator("[data-hex]");
  const visible = async (sel: string) => cp.locator(sel).isVisible();

  // Each layout shows its own parts.
  const parts: Record<string, [boolean, boolean, boolean, boolean]> = {
    // [ring and box, plane, slider rows, number strip]
    wheel: [true, false, false, true],
    triangle: [true, false, false, true],
    circle: [false, false, true, true],
    plane: [false, true, true, true],
    sliders: [false, false, true, false],
  };
  for (const [view, want] of Object.entries(parts)) {
    await cp.locator("[data-view-select]").selectOption(view);
    expect([await visible(".cp-wheel"), await visible(".cp-plane"), await visible(".cp-fields"), await visible(".cp-nums")], view).toEqual(want);
  }
  // The Sliders switch: under every shape its three sliders (the strip of numbers goes); off again, as it was.
  for (const view of ["wheel", "triangle", "circle"]) {
    await cp.locator("[data-view-select]").selectOption(view);
    await cp.locator("[data-sliders-toggle]").click();
    expect([await visible('[data-slider="0"]'), await visible('[data-slider="1"]'), await visible('[data-slider="2"]'), await visible(".cp-nums")], `${view} with sliders`).toEqual([true, true, true, false]);
    await cp.locator("[data-sliders-toggle]").click();
    expect([await visible(".cp-nums")], view).toEqual([parts[view]![3]]);
  }

  // Turning: a drag round the square (inside the ring, off the square) turns it; Ctrl on the ring turns the hues; a double-click, or the
  // reset that shows while something is turned, sets them back. The colour is not changed by turning.
  await cp.locator("[data-view-select]").selectOption("wheel");
  {
    const before = await hex.inputValue();
    const wb = (await cp.locator(".cp-wheel").boundingBox())!, cx = wb.x + wb.width / 2, cy = wb.y + wb.height / 2, inner = 0.375 * wb.width;
    await page.mouse.move(cx + inner * 0.9, cy);
    await page.mouse.down();
    await page.mouse.move(cx + inner * 0.64, cy + inner * 0.64, { steps: 4 });
    await page.keyboard.down("Shift"); // (in steps of 15°: Firefox's whole-pixel pointer lands a fraction off 90°)
    await page.mouse.move(cx, cy + inner * 0.9, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    await expect(cp.locator(".cp-box")).toHaveAttribute("style", /rotate\(90deg\)/);
    expect(await hex.inputValue(), "turning keeps the colour").toBe(before);
    await expect(cp.locator(".cp-wheel [data-turn-reset]")).toBeVisible();
    await page.mouse.dblclick(cx, cy + inner * 0.9);
    await expect(cp.locator(".cp-box")).not.toHaveAttribute("style", /rotate/);
    const ring = 0.45 * wb.width;
    await page.keyboard.down("Control");
    await page.mouse.move(cx + ring, cy);
    await page.mouse.down();
    await page.mouse.move(cx + ring * 0.7, cy + ring * 0.7, { steps: 4 });
    await page.keyboard.down("Shift"); // (in steps of 15°, as the shape's turn above)
    await page.mouse.move(cx, cy + ring, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    await page.keyboard.up("Control");
    await expect(cp.locator(".cp-ring")).toHaveAttribute("style", /from 180deg/);
    expect(await hex.inputValue(), "turning the hues keeps the colour").toBe(before);
    await cp.locator(".cp-wheel [data-turn-reset]").click();
    await expect(cp.locator(".cp-ring")).toHaveAttribute("style", /from 90deg/);
    await expect(cp.locator(".cp-wheel [data-turn-reset]")).toBeHidden();
  }

  const rgbOf = async () => { const h = (await hex.inputValue()).replace("#", ""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  // The triangle: its lower left corner is black; the circle: its middle is a grey, its right edge the hue 0 at full strength.
  await cp.locator("[data-view-select]").selectOption("triangle");
  await expect(cp.locator(".cp-tri")).toBeVisible();
  const w = (await cp.locator(".cp-wheel").boundingBox())!, r = 0.375 * w.width;
  // (a little in from the corner toward the middle: Firefox's whole-pixel pointer at the very corner can land on the ring)
  await page.mouse.click(w.x + w.width / 2 - 0.97 * r * 0.866, w.y + w.height / 2 + 0.97 * r / 2);
  expect(Math.max(...(await rgbOf())), "the black corner").toBeLessThan(16);
  await cp.locator("[data-view-select]").selectOption("circle");
  // (the disc is hue and saturation; its brightness is the slider under it, still black from the triangle's corner: full first, by its number in the row of numbers)
  await cp.locator('[data-strip="2"]').fill("100");
  await cp.locator('[data-strip="2"]').press("Enter");
  const c = (await cp.locator(".cp-disc").boundingBox())!;
  await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
  const [r0, g0, b0] = await rgbOf();
  expect(Math.max(Math.abs(r0! - g0!), Math.abs(g0! - b0!)), "the middle: a grey").toBeLessThanOrEqual(3);
  await page.mouse.click(c.x + c.width - 2, c.y + c.height / 2);
  const [r1, g1, b1] = await rgbOf();
  expect(r1! > g1! && r1! > b1!, "the right edge: a red").toBe(true);

  // The plane: a press in it sets saturation and value; the hue bar above it sets the hue.
  await cp.locator("[data-view-select]").selectOption("plane");
  const before = await hex.inputValue();
  const plane = (await cp.locator(".cp-plane").boundingBox())!;
  await page.mouse.move(plane.x + plane.width * 0.2, plane.y + plane.height * 0.8);
  await page.mouse.down();
  await page.mouse.move(plane.x + plane.width * 0.85, plane.y + plane.height * 0.15, { steps: 5 });
  await page.mouse.up();
  const picked = await hex.inputValue();
  expect(picked).not.toBe(before);
  // (its value set as a drag of it would: Firefox's native slider takes no Page Up)
  await cp.locator('[data-slider="0"]').fill("120");
  await expect(hex).not.toHaveValue(picked);
  // The slider channel (in the settings, as painting programs offer the square's kinds): with the value on the slider, the hue goes across
  // the square and the saturation up; its slider is the value's, the hue's hidden.
  await cp.locator("[data-settings-toggle]").click();
  await expect(cp.locator(".cp-plane")).toBeHidden(); // (open, the settings take the picker's place)
  await cp.locator('[data-set="axis"]').selectOption("2");
  await cp.locator("[data-settings-toggle]").click();
  await expect(cp.locator('.cp-field[data-row="2"]')).toBeVisible();
  await expect(cp.locator('.cp-field[data-row="0"]')).toBeHidden();
  const sq = (await cp.locator(".cp-plane").boundingBox())!;
  await page.mouse.click(sq.x + sq.width * 0.02, sq.y + sq.height * 0.02);
  await expect.poll(() => cp.locator('[data-strip="0"]').inputValue()).toMatch(/^[0-9]$/);
  await page.mouse.click(sq.x + sq.width * 0.5, sq.y + sq.height * 0.02);
  await expect.poll(async () => Math.abs(Number(await cp.locator('[data-strip="0"]').inputValue()) - 180)).toBeLessThan(8);
  await expect.poll(async () => Number(await cp.locator('[data-strip="1"]').inputValue())).toBeGreaterThan(90);
  await cp.locator("[data-settings-toggle]").click();
  await cp.locator('[data-set="axis"]').selectOption("0");
  await cp.locator("[data-settings-toggle]").click();
  // Square kind, tints and shades (the original's second saturation-value square): its bottom edge runs from black to the colour, so its
  // right end is the full colour, where the plain square's is black
  const corner = async (): Promise<number> => {
    await page.mouse.click(sq.x + sq.width - 2, sq.y + sq.height - 2);
    return Number(await cp.locator('[data-strip="2"]').inputValue());
  };
  expect(await corner()).toBeLessThan(5);
  await cp.locator("[data-settings-toggle]").click();
  await cp.locator('[data-set="square"]').selectOption("tints");
  await cp.locator("[data-settings-toggle]").click();
  expect(await corner()).toBeGreaterThan(95);
  await cp.locator("[data-settings-toggle]").click();
  await cp.locator('[data-set="square"]').selectOption("sv");
  await cp.locator("[data-settings-toggle]").click();

  // Transparency: the opacity slider adds two digits; typing rgb() with a slash takes the alpha; the format switch rewrites the text.
  await expect(cp.locator(".cp-alpha")).toBeVisible();
  await cp.locator("[data-alpha-slider]").focus();
  await page.keyboard.press("PageDown");
  expect(await hex.inputValue()).toMatch(/^[0-9A-F]{6}E6$/); // 90% is 0xE6
  await hex.fill("rgb(255 0 0 / 50%)");
  await hex.press("Enter");
  expect(await page.evaluate(() => (window as unknown as { picker: { value: string } }).picker.value)).toBe("#ff000080");
  await cp.locator("[data-format]").selectOption("rgb");
  expect(await hex.inputValue()).toMatch(/^rgb\(255 0 0 \/ 0\.5\)$/);
  await cp.locator("[data-format]").selectOption("oklch");
  expect(await hex.inputValue()).toMatch(/^oklch\(0\.628 0\.258 29\.2 \/ 0\.5\)$/);
  await hex.fill("#2563eb");
  await hex.press("Enter");
  expect(await hex.inputValue()).toMatch(/^oklch\(/);

  // Contrast against white, and the harmonies that follow the colour.
  await expect(cp.locator("[data-contrast]")).toContainText(/Contrast with #ffffff: \d+(\.\d+)?:1/);
  const swatches = cp.locator("[data-harmony] .cp-swatch");
  await expect(swatches).toHaveCount(2 + 3); // complement: the colour and one; triad: the colour and two
  await expect(swatches.first(), "the harmonies follow the colour typed last (painted on the next frame)").toHaveAttribute("data-c", "#2563eb");
  const first = await swatches.nth(1).getAttribute("data-c");
  await swatches.nth(1).click();
  expect(await page.evaluate(() => (window as unknown as { picker: { value: string } }).picker.value)).toBe(`${first}80`); // an opaque swatch keeps the current opacity (50%)

  // Speed: 120 hue steps (each repaints the box, the tracks and the thumbs) finish in a moment; this is a regression guard, not a benchmark.
  await cp.locator("[data-view-select]").selectOption("wheel");
  await cp.locator("[data-sliders-toggle]").click();
  const ms = await page.evaluate(async () => {
    const s = document.querySelector<HTMLInputElement>('.cp [data-slider="0"]')!;
    const t = performance.now();
    for (let i = 0; i < 120; i++) {
      s.value = String((i * 3) % 360);
      s.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(r));
    }
    return performance.now() - t;
  });
  expect(ms, `120 hue steps took ${Math.round(ms)} ms`).toBeLessThan(120 * 50); // 50 ms a step: three frames; typical is one frame

  // The custom element: attributes in, events out, inside a shadow root.
  const seen = await page.evaluate(async () => {
    const CP = (window as unknown as { ColourPicker: { defineColourPickerElement(): void } }).ColourPicker;
    CP.defineColourPickerElement();
    const el = document.createElement("colour-picker") as HTMLElement & { value: string };
    el.setAttribute("value", "#112233");
    el.setAttribute("view", "sliders");
    document.body.append(el);
    const got: string[] = [];
    el.addEventListener("input", (e) => got.push((e as unknown as CustomEvent).detail.value));
    const s = el.shadowRoot!.querySelector<HTMLInputElement>('[data-slider="1"]')!;
    s.value = "20";
    s.dispatchEvent(new Event("input", { bubbles: true }));
    el.value = "#ff0000";
    return { got, value: el.value, hasShadow: !!el.shadowRoot!.querySelector(".cp"), styled: getComputedStyle(el.shadowRoot!.querySelector(".cp")!).display };
  });
  expect(seen.hasShadow).toBe(true);
  expect(seen.styled).toBe("flex");
  expect(seen.got.length).toBe(1);
  expect(seen.value).toBe("#ff0000");
  expect(errors).toEqual([]);
});

test("colour picker package: turning only the hue keeps the saturation and lightness, and in OKHSL and OKLCH how light the colour looks; back at the first hue, the same colour", async ({ page }) => {
  await page.goto(DEMO);
  const cp = page.locator("#host .cp");
  const num = (i: number) => cp.locator(`[data-num="${i}"]`);
  const set = async (i: number, v: number) => {
    await num(i).fill(String(v));
    await num(i).press("Enter");
  };
  // OKLab lightness of a hex colour (what OKHSL and OKLCH keep at every hue: Ottosson's reference)
  const lightness = (hex: string): number => {
    const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.replace("#", "").padStart(7, "#").slice(i, i + 2), 16) / 255)) as [number, number, number];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), q = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * q;
  };
  await cp.locator("[data-view-select]").selectOption("sliders");
  // (OKLCH's middle field is the chroma itself: one inside sRGB at every hue, else the field shows what sRGB can show at each hue)
  for (const [model, sat] of [["okhsl", "50"], ["oklch", "0.05"]] as const) {
    await cp.locator("[data-model-select]").selectOption(model);
    await num(1).fill(sat);
    await num(1).press("Enter");
    await set(2, 55);
    await set(0, 0);
    const first = await cp.locator("[data-hex]").inputValue();
    const others = [await num(1).inputValue(), await num(2).inputValue()];
    for (const h of [60, 110, 180, 250, 300, 30]) {
      await set(0, h);
      expect([await num(1).inputValue(), await num(2).inputValue()], `${model} at ${h}: the other two as they were`).toEqual(others);
      expect(Math.abs(lightness(await cp.locator("[data-hex]").inputValue()) - lightness(first)), `${model} at ${h}: as light`).toBeLessThan(0.006);
    }
    await set(0, 0);
    expect(await cp.locator("[data-hex]").inputValue(), `${model}: back at the first hue, nothing drifted`).toBe(first);
  }
});

test("gradient editor in the package: stops by bar, handle, field and key; kinds; angle and centre; the stop's own colour picker", async ({ page }) => {
  await page.goto(DEMO);
  type G = { type: string; angle: number; cx: number; r: number; stops: Array<{ offset: number; colour: string }> };
  const value = () => page.evaluate(() => (window as unknown as { gradient: { value: G } }).gradient.value);
  const ed = page.locator(".cg");
  const bar = ed.locator("[data-bar]");
  const box = (await bar.boundingBox())!;
  expect((await value()).stops).toHaveLength(2);

  // the numbers of the editor sit in one column, as wide as three digits, at the right edge (the same as the numbers of the sliders)
  const posBox = (await ed.locator("[data-pos]").boundingBox())!;
  const angBox = (await ed.locator("[data-angle]").boundingBox())!;
  expect(Math.abs(posBox.x + posBox.width - (angBox.x + angBox.width)), "Position and Angle end at the same place").toBeLessThan(1.5);
  expect(posBox.width, "a box for three digits, not the whole row").toBeLessThan(80);

  // a click on the bar adds a stop there, in the colour the gradient has at that offset, and selects it
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
  let v = await value();
  expect(v.stops).toHaveLength(3);
  expect(v.stops[1]!.offset).toBeCloseTo(0.5, 1);
  expect(v.stops[1]!.colour).toMatch(/^#2563eb[0-9a-f]{2}$/); // half way to nothing
  await expect(ed.locator(".cg-stop.is-on")).toHaveCount(1);

  // drag its handle: the stops stay in order
  const h = (await ed.locator(".cg-stop").nth(1).boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, h.y + h.height / 2, { steps: 6 });
  await page.mouse.up();
  v = await value();
  expect(v.stops.map((s) => Math.round(s.offset * 10) / 10)).toEqual([0, 0.8, 1]);

  // the position field, and a stop dragged past its neighbour
  await ed.locator("[data-pos]").fill("30");
  expect((await value()).stops[1]!.offset).toBeCloseTo(0.3, 6);

  // the selected stop's colour: its own picker (typing an opaque 8-digit hex sets colour and opacity)
  await ed.locator("[data-hex]").fill("ff0000ff");
  await ed.locator("[data-hex]").press("Enter");
  expect((await value()).stops[1]!.colour).toBe("#ff0000");

  // reverse, angle, kind
  await ed.locator("[data-reverse]").click();
  v = await value();
  expect(v.stops.at(-1)!.colour).toBe("#2563eb");
  expect(v.stops[1]!.offset).toBeCloseTo(0.7, 6);
  await ed.locator("[data-angle]").fill("45");
  expect((await value()).angle).toBe(45);
  await ed.locator('[data-gtype="radial"]').click();
  expect((await value()).type).toBe("radial");
  await expect(ed.locator(".cg-radial")).toBeVisible();
  await expect(ed.locator(".cg-linear")).toBeHidden();
  await ed.locator("[data-cx]").fill("25");
  expect((await value()).cx).toBeCloseTo(0.25, 6);
  await ed.locator("[data-r]").fill("80");
  expect((await value()).r).toBeCloseTo(0.8, 6);

  // keys: Delete removes the stop with the focus, never below two
  await ed.locator(".cg-stop").nth(1).focus();
  await page.keyboard.press("Delete");
  expect((await value()).stops).toHaveLength(2);
  await ed.locator(".cg-stop").nth(0).focus();
  await page.keyboard.press("Delete");
  expect((await value()).stops).toHaveLength(2);
  await page.keyboard.press("ArrowRight");
  expect((await value()).stops[0]!.offset).toBeCloseTo(0.01, 6);
  expect(await page.evaluate(() => (window as unknown as { gradientEvents: number }).gradientEvents)).toBeGreaterThan(8);
  // Randomize: every stop gets a new, fully opaque colour; the ends are at 0 and 100 %
  await ed.locator("[data-random]").click();
  const r = await value();
  expect(r.stops.every((s) => /^#[0-9a-f]{6}$/.test(s.colour)), "no transparency in a random gradient").toBe(true);
  expect([r.stops[0]!.offset, r.stops[r.stops.length - 1]!.offset]).toEqual([0, 1]);
});

test("colour picker package: the opacity number and the channel numbers scrub by dragging, and Shift lands on round steps", async ({ page }) => {
  await page.goto(DEMO);
  const cp = page.locator("#host .cp");
  await expect(cp.locator(".cp-alpha")).toBeVisible();
  await cp.locator("[data-view-select]").selectOption("sliders");
  for (const sel of ["[data-alpha-num]", '[data-num="1"]']) {
    const f = cp.locator(sel);
    const r = (await f.boundingBox())!;
    const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2);
    const before = Number(await f.inputValue());
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.keyboard.down("Shift");
    await page.mouse.move(x - 30, y, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    const after = Number(await f.inputValue());
    expect(after, `${sel} follows the drag`).not.toBe(before);
    expect(after % 5, `${sel} is on a step of 5`).toBe(0);
  }
});

test("colour picker package: light and dark follow the system, and a theme (option, attribute on it or around it, the tag) chooses whatever the system says", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(DEMO);
  const bg = () => page.evaluate(() => getComputedStyle(document.querySelector("#host .cp")!).getPropertyValue("--cp-bg").trim());
  const LIGHT = "oklch(1 0 0)", DARK = "oklch(0.246 0.011 254)";
  await page.emulateMedia({ colorScheme: "light" });
  expect(await bg()).toBe(LIGHT);
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await bg()).toBe(DARK);
  // A theme on the picker, or on anything around it, wins over the system either way; the browser's own controls follow (color-scheme).
  await page.evaluate(() => document.querySelector("#host .cp")!.setAttribute("data-cp-theme", "light"));
  expect(await bg()).toBe(LIGHT);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector("#host .cp")!).colorScheme)).toBe("light");
  await page.evaluate(() => { document.querySelector("#host .cp")!.removeAttribute("data-cp-theme"); document.body.setAttribute("data-cp-theme", "light"); });
  expect(await bg()).toBe(LIGHT);
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.body.setAttribute("data-cp-theme", "dark"));
  expect(await bg()).toBe(DARK);
  // A host's own rule still wins (the defaults have no specificity).
  await page.addStyleTag({ content: ".cp { --cp-bg: #123456; }" });
  expect(await bg()).toBe("#123456");
  // The option, the gradient editor, and the tag (in a shadow root, which a page's selectors cannot see into).
  const result = await page.evaluate(() => {
    const CP = (window as unknown as { ColourPicker: { createColourPicker(o: object): { el: HTMLElement }; createGradientEditor(o: object): { el: HTMLElement }; defineColourPickerElement(): void } }).ColourPicker;
    document.body.removeAttribute("data-cp-theme");
    document.querySelectorAll("style").forEach((s) => { if (s.textContent?.includes("#123456")) s.remove(); });
    const read = (el: Element): string => getComputedStyle(el).getPropertyValue("--cp-bg").trim();
    const picker = CP.createColourPicker({ theme: "dark" });
    const editor = CP.createGradientEditor({ theme: "dark" });
    document.body.append(picker.el, editor.el);
    CP.defineColourPickerElement();
    const tag = document.createElement("colour-picker");
    tag.setAttribute("theme", "dark");
    document.body.append(tag);
    const inner = (): Element => tag.shadowRoot!.querySelector(".cp")!;
    const out = { option: read(picker.el), editor: read(editor.el.querySelector(".cp:not(.cg)") ?? editor.el), tag: read(inner()), tagLight: "" };
    tag.setAttribute("theme", "light");
    out.tagLight = read(inner());
    return out;
  });
  await page.emulateMedia({ colorScheme: "light" });
  expect(result).toEqual({ option: DARK, editor: DARK, tag: DARK, tagLight: LIGHT });
  expect(errors).toEqual([]);
});

test("colour picker package: the demo page has an Auto, Light and Dark switch that drives the picker, the gradient editor and the browser's own controls", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(DEMO);
  const state = () =>
    page.evaluate(() => {
      const cp = document.querySelector("#host .cp")!;
      const ge = document.querySelector("#ghost .cp")!;
      return { picker: getComputedStyle(cp).getPropertyValue("--cp-bg").trim(), scheme: getComputedStyle(cp).colorScheme, gradient: getComputedStyle(ge).getPropertyValue("--cp-bg").trim(), page: getComputedStyle(document.body).backgroundColor };
    });
  const DARK = { picker: "oklch(0.246 0.011 254)", scheme: "dark", gradient: "oklch(0.246 0.011 254)", page: "rgb(20, 23, 26)" };
  const LIGHT = { picker: "oklch(1 0 0)", scheme: "light", gradient: "oklch(1 0 0)", page: "rgb(238, 241, 243)" };
  expect(await state(), "Auto follows the system: dark").toEqual(DARK);
  await page.getByRole("button", { name: "Light" }).click();
  expect(await state()).toEqual(LIGHT);
  await expect(page.getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("button", { name: "Dark" }).click();
  expect(await state(), "Dark whatever the system says").toEqual(DARK);
  await page.getByRole("button", { name: "Auto" }).click();
  expect(await state(), "Auto follows the system again: light (no colour-scheme is set, so the browser's own controls are light anyway)").toEqual({ ...LIGHT, scheme: "normal" });
  expect(errors).toEqual([]);
});
