import { styleKind, APP_URL, expect, settingsRowProblems, test, saveSettings, settingsTaken, command } from "./harness";

/** The Settings view (ADR 0048): tabs, rows that write the shared store, scope and reset, theme, and what is remembered. */

test("every setting says what it is on one short line, the rest under its More; Notes is in cards, and search finds what is under More", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("view-settings").click();
  const long = await p.locator(".set-row .set-help").evaluateAll((l) => l.map((h) => h.textContent ?? "").filter((t) => t.length > 130));
  expect(long).toEqual([]);
  // Nothing of a row is cut or runs into the next one.
  await p.getByRole("tablist", { name: "Settings" }).getByRole("tab", { name: "Notes", exact: true }).click();
  const cut = await p.locator('[data-panel="notes"] .set-row').evaluateAll((rows) => rows.filter((r) => {
    const words = r.querySelector(".set-words")!;
    return words.scrollHeight > words.clientHeight + 1 || words.getBoundingClientRect().bottom > r.getBoundingClientRect().bottom + 1;
  }).map((r) => (r as HTMLElement).dataset["row"]));
  expect(cut).toEqual([]);
  await p.getByRole("tablist", { name: "Settings" }).getByRole("tab", { name: "Notes", exact: true }).click();
  const titles = await p.locator('[data-panel="notes"] :is(.set-card > h3, .set-card > .set-card-head > h3)').allTextContents();
  expect(titles).toEqual(["Editor", "New notes", "Cards and previews", "Properties", "File names", "Links in notes", "Note styles"]);
  // Note styles' Reset all: a style changed goes back with every other, after asking.
  const h1 = p.locator('[data-row="notes.style.headingSizes"] select');
  await h1.selectOption("same");
  await p.getByTestId("note-styles-reset").click();
  await p.getByTestId("confirm-ok").click();
  await expect(h1).toHaveValue("steps");
  // Its sample's task boxes are the app's checkbox, as a note's are (not the browser's).
  expect(await p.getByTestId("note-style-sample").evaluate((h) => [...h.shadowRoot!.querySelectorAll('input[type="checkbox"]')].map((i) => getComputedStyle(i).appearance))).toEqual(["none", "none"]);
  const row = p.locator('[data-row="notes.renameOnSave"]');
  await expect(row.locator(".set-more p")).toBeHidden();
  await row.locator(".set-more summary").click();
  await expect(row.locator(".set-more p")).toContainText("links to it in other notes follow");
  await expect(row.locator('input[type="checkbox"]')).not.toBeChecked(); // (opening More is not a click on the setting)
  await p.getByTestId("settings-search").fill("links to it in other notes");
  await expect(row).toBeVisible();
});

test("settings view: tabs, a row reaches the tools, reset, theme and reload (ADR 0048)", async ({ app }) => {
  const p = app.page;
  const view = p.getByTestId("view-settings");
  const panel = p.locator("#settings-view");
  await expect(panel).toBeHidden();
  await view.click();
  await expect(panel).toBeVisible();
  expect(await p.evaluate(() => window.__canvastDebug.appView())).toBe("settings");
  // Canvas shortcuts do not act here (P would pick the pen), and the tabs move with the arrow keys.
  const tool = () => p.evaluate(() => window.__canvastDebug.tool());
  const before = await tool();
  await p.keyboard.press("p");
  expect(await tool()).toBe(before);
  await expect(panel.getByRole("tab", { name: "Drawing and selection" })).toHaveAttribute("aria-selected", "true");
  await p.keyboard.press("ArrowDown");
  await expect(panel.getByRole("tab", { name: "Navigation" })).toHaveAttribute("aria-selected", "true");
  await expect(panel.locator("#set-panel-navigation")).toBeVisible();
  await expect(panel.locator("#set-panel-drawing")).toBeHidden();
  // A row writes the shared store and the tool: the marker is one translucent stroke.
  await panel.getByRole("tab", { name: "Drawing and selection" }).click();
  const pen = panel.getByLabel("Pen", { exact: true });
  await pen.selectOption("marker");
  const reset = panel.getByRole("button", { name: "Reset Pen to its default" });
  await expect(reset).toBeEnabled();
  expect(await p.evaluate(() => JSON.parse(localStorage.getItem("canvast.settings")!)["pen.kind"])).toBe("marker");
  await command(p, "go.canvas");
  expect(await p.evaluate(() => window.__canvastDebug.appView())).toBe("canvas");
  await p.keyboard.press("p");
  await app.drag({ x: 400, y: 300 }, { x: 700, y: 360 }, 6);
  const [stroke] = (await p.evaluate(() => window.__canvastDebug.objects())) as unknown as Array<{ opacity: number }>;
  expect(stroke!.opacity).toBeLessThan(1);
  // Reset goes back to the default pen (and a value the row refuses is not stored).
  await view.click();
  await reset.click();
  await expect(pen).toHaveValue("fine");
  await expect(reset).toBeDisabled();
  // Theme: dark and light are applied at once and kept across a reload.
  await panel.getByRole("tab", { name: "Appearance" }).click();
  await panel.getByLabel("Theme", { exact: true }).selectOption("dark");
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await command(p, "go.canvas");
  await app.frame();
  const bg = async () => (await p.evaluate(() => window.__canvastDebug.pixelAt(6, 6))).join(",");
  const dark = await bg();
  await view.click();
  await panel.getByLabel("Theme", { exact: true }).selectOption("light");
  await command(p, "go.canvas");
  await app.frame();
  expect(await bg(), "the canvas background follows the theme").not.toBe(dark);
  await view.click();
  await panel.getByLabel("Theme", { exact: true }).selectOption("dark");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  // The Settings view itself is not remembered; the canvas opens.
  expect(await p.evaluate(() => window.__canvastDebug.appView())).toBe("canvas");
  // The Storage tab reports what the browser says.
  await p.getByTestId("view-settings").click();
  await p.locator("#settings-view").getByRole("tab", { name: "Storage" }).click();
  await expect(p.locator("#settings-view [data-used]")).toHaveText(/MB|GB|unknown/);
  // A folder setting suggests the library's folders as it is typed (every folder setting, one list): the arrows and Enter take one.
  await p.evaluate(() => window.__canvastDebug.libraryOp("createFolder", "fz", "Zettels"));
  await p.getByTestId("view-canvas").click();
  await p.getByTestId("view-settings").click();
  await p.locator("#settings-view").getByRole("tab", { name: "Notes" }).click();
  const folder = p.locator("#set-notes-folder");
  await folder.fill("zet");
  await expect(p.locator(".combo-pop .combo-item")).toHaveText(["Zettels"]);
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  await expect(folder).toHaveValue("Zettels");
  await expect(p.locator(".combo-pop")).toHaveCount(0);
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.getSetting("notes.folder"))).toBe("Zettels");
  expect(app.consoleErrors).toEqual([]);
});

test("shortcuts: every key can be changed, to a key or a chord, with warnings; the list opens with ? (ADR 0049, 0158)", async ({ app }) => {
  const p = app.page;
  const panel = p.locator("#settings-view");
  const note = panel.locator("[data-key-note]");
  const tool = () => p.evaluate(() => window.__canvastDebug.tool());
  const change = (name: string) => panel.getByRole("button", { name: `Change the keys for ${name}`, exact: true });
  // "?" opens the list on the Shortcuts tab; the editable keys and the fixed shortcuts are there.
  await p.keyboard.press("?");
  await expect(panel).toBeVisible();
  await expect(panel.locator("#set-panel-shortcuts")).toBeVisible();
  await expect(panel.locator("#set-panel-shortcuts")).toContainText("Ctrl+Z");
  await expect(panel.locator('[data-key-row="view.focus"] .set-chip .set-key')).toHaveText("F"); // (the focus is F, not an Alt tap)
  // Pen to Y: Y works on the canvas, P no longer does, the button says Y.
  await change("Pen").click();
  await p.keyboard.press("y");
  await expect(note).toContainText("Pen: Y.");
  // A key another command has is asked about, not taken silently; Cancel leaves everything as it was.
  await change("Lasso").click();
  await p.keyboard.press("y");
  await expect(note).toContainText("already the key for Pen");
  await note.getByRole("button", { name: "Cancel" }).click();
  await expect(panel.locator('[data-key-row="tool.lasso"] .set-chip .set-key')).toHaveText("L");
  // A chord with Alt: warned (a menu may open), and used when confirmed.
  await change("Lasso").click();
  await p.keyboard.press("Alt+q");
  await expect(note).toContainText("can open a menu");
  await note.getByRole("button", { name: /Use it anyway/ }).click();
  await expect(panel.locator('[data-key-row="tool.lasso"] .set-chip .set-key')).toHaveText("Alt+Q");
  // A chord with Ctrl and Shift: no warning. A second key is added beside the first, and a key can be taken away.
  await change("Undo").click();
  await p.keyboard.press("Control+Shift+u");
  await expect(note).toContainText("Undo: Ctrl+Shift+U.");
  await panel.getByRole("button", { name: "Add a key for Undo" }).click();
  await p.keyboard.press("F7");
  await expect(note).toContainText("caret browsing"); // (a key the browser may take is asked about)
  await note.getByRole("button", { name: /Use it anyway/ }).click();
  await expect(panel.locator('[data-key-row="edit.undo"] .set-chip .set-key')).toHaveText(["Ctrl+Shift+U", "F7"]);
  await panel.getByRole("button", { name: "Take F7 away from Undo" }).click();
  await expect(panel.locator('[data-key-row="edit.undo"] .set-chip .set-key')).toHaveText(["Ctrl+Shift+U"]);
  // What can never work is refused with the reason; Escape cancels.
  await change("Pen").click();
  await p.keyboard.press("Control+w");
  await expect(note).toContainText("The browser keeps Ctrl+W");
  await change("Pen").click();
  await p.keyboard.press("Escape");
  await expect(note).toContainText("Cancelled");
  await expect(panel).toBeVisible(); // Escape ended the waiting, it did not close the view
  // Waiting for keys never gets stuck: a click elsewhere, another tab or closing ends it.
  const waiting = panel.getByText("press the keys");
  await change("Pen").click();
  await expect(waiting).toBeVisible();
  await panel.getByRole("tab").nth(1).click();
  await expect(waiting).toHaveCount(0);
  await panel.getByRole("tab", { name: "Shortcuts" }).click();
  await change("Pen").click();
  await p.mouse.click(5, 5); // the focus leaves the panel
  await expect(waiting).toHaveCount(0);
  await command(p, "go.canvas");
  await expect(p.getByRole("radio", { name: "Pen" })).toHaveAttribute("title", "Pen (Y)");
  // The tool tooltips belong to the tool buttons only; the canvas (which also carries the current tool) has none.
  await expect(p.locator("#canvas")).not.toHaveAttribute("title", /.+/);
  // On the canvas: the new keys work, the old ones do not.
  await p.keyboard.press("v");
  expect(await tool()).toBe("select");
  await p.keyboard.press("p");
  expect(await tool(), "the old key no longer picks the pen").toBe("select");
  await p.keyboard.press("y");
  expect(await tool()).toBe("pen");
  await p.keyboard.press("v");
  await p.keyboard.press("Alt+q");
  expect(await tool(), "the chord picks the lasso").toBe("lasso");
  await p.keyboard.press("v");
  await p.keyboard.press("l");
  expect(await tool(), "the old key no longer picks the lasso").toBe("select");
  // Undo on its chord, and no longer on Ctrl+Z.
  await p.keyboard.press("u");
  await p.locator('[data-shape-kind="rect"]').click();
  await app.drag({ x: 500, y: 300 }, { x: 600, y: 360 }, 5);
  const count = () => p.evaluate(() => window.__canvastDebug.objects().length);
  expect(await count()).toBe(1);
  await p.keyboard.press("Control+z");
  expect(await count(), "Ctrl+Z is not Undo now").toBe(1);
  await p.keyboard.press("Control+Shift+u");
  expect(await count(), "the chord is").toBe(0);
  // Kept after a reload; one button puts every key back.
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await p.keyboard.press("v");
  await p.keyboard.press("y");
  expect(await tool()).toBe("pen");
  await p.keyboard.press("?");
  await panel.getByRole("button", { name: "Reset every shortcut" }).click();
  await expect(panel.locator('[data-key-row="tool.pen"] .set-chip .set-key')).toHaveText("P");
  // Found by its name, or by pressing its keys (Press keys: the keys are searched for, nothing runs)
  const find = panel.locator("[data-keys-find]");
  await find.fill("lasso");
  await expect(panel.locator("[data-key-row]:not([hidden])")).toHaveCount(1);
  await find.fill("");
  await panel.getByRole("button", { name: "Press keys" }).click();
  await p.keyboard.press("p");
  await expect(find).toHaveValue("P");
  // (P is the Pen on the canvas and the Colour sampler in the Painting view)
  await expect(panel.locator("[data-key-row]:not([hidden])")).toHaveText([/Pen/, /Colour sampler/]);
  await expect(panel).toBeVisible(); // (the key pressed to find it ran nothing)
  await command(p, "go.canvas");
  await p.keyboard.press("v");
  await p.keyboard.press("p");
  expect(await tool()).toBe("pen");
  expect(app.consoleErrors).toEqual([]);
});

test("appearance: motion, density and corners apply at once, persist, and the tools never sit under the view tabs (ADR 0050)", async ({ app }) => {
  const p = app.page;
  const panel = p.locator("#settings-view");
  const root = p.locator("html");
  const clear = async () => {
    const [nav, tools] = await Promise.all([p.locator("#nav").boundingBox(), p.locator("#toolbar > .toolbar[aria-label=\"Tool options\"]").boundingBox()]);
    return tools!.x >= nav!.x + nav!.width - 1 || tools!.y >= nav!.y + nav!.height - 1;
  };
  expect(await clear(), "100%: the tools are clear of the view tabs").toBe(true);
  await p.getByTestId("view-settings").click();
  await panel.getByRole("tab", { name: "Appearance" }).click();
  await panel.getByRole("tab", { name: "Performance" }).click();
  await panel.getByLabel("Animation", { exact: true }).selectOption("reduce");
  await panel.getByRole("tab", { name: "Appearance" }).click();
  // Compact is the default; comfortable loosens every floating element on one grid (the dock, the tabs and the rail share the control size).
  const dockHeight = async () => (await p.locator("#toolbar > .dock").boundingBox())!.height;
  const compact = await dockHeight();
  await expect(root).not.toHaveAttribute("data-density", /.*/);
  // Sharp corners: every radius token goes to zero (a button of the view, the dock, a round dot).
  const radii = () => p.evaluate(() => [".set-tabs button", "#toolbar > .dock", ".set-colour-dot"].map((q) => (document.querySelector(q) ? getComputedStyle(document.querySelector(q)!).borderRadius : "none")));
  expect((await radii())[0], "round by default").not.toBe("0px");
  await panel.getByLabel("Corners", { exact: true }).selectOption("sharp");
  await expect(root).toHaveAttribute("data-corners", "sharp");
  expect((await radii()).filter((r) => r !== "none" && r !== "0px"), "no radius left").toEqual([]);
  await panel.getByLabel("Corners", { exact: true }).selectOption("round");
  await expect(root).not.toHaveAttribute("data-corners", /.*/);
  await panel.getByLabel("Density", { exact: true }).selectOption("dense");
  await expect(root).toHaveAttribute("data-density", "dense");
  expect(await dockHeight(), "dense: a smaller dock").toBeLessThan(compact);
  // Density sets the spacing too, not only the controls: the sets of the three are different.
  const spacing = () => p.evaluate(() => { const cs = getComputedStyle(document.documentElement); return ["--s-4", "--s-6", "--tree-row-h", "--near", "--edge", "--row-btn", "--icon-md", "--tree-indent"].map((k) => parseFloat(cs.getPropertyValue(k))); });
  const denseSpacing = await spacing();
  expect(denseSpacing).toEqual([4, 8, 22, 4, 4, 22, 14, 16]);
  await panel.getByLabel("Density", { exact: true }).selectOption("comfortable");
  await expect(root).toHaveAttribute("data-density", "comfortable");
  expect(await spacing()).toEqual([12, 16, 30, 12, 12, 30, 18, 24]);
  expect(await dockHeight(), "comfortable: a larger dock").toBeGreaterThan(compact);
  await expect(root).toHaveAttribute("data-motion", "reduce");
  await p.evaluate(() => window.__canvastDebug.flushStorage()); // (saved, its database copy too, before the reload: B24)
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await expect(root).toHaveAttribute("data-density", "comfortable"); // kept over the reload
  expect(await clear(), "comfortable: the tools are clear of the view tabs").toBe(true);
  // Back to the defaults leaves no attribute behind.
  await p.getByTestId("view-settings").click();
  await panel.getByRole("tab", { name: "Appearance" }).click();
  await panel.getByRole("tab", { name: "Performance" }).click();
  await panel.getByRole("button", { name: /Reset Animation /i }).first().click();
  await expect(root).not.toHaveAttribute("data-motion", /.*/);
  // Subtle and the speed set the durations: the tokens, not each rule.
  await panel.getByLabel("Animation", { exact: true }).selectOption("subtle");
  await panel.getByLabel("Animation speed", { exact: true }).selectOption("slow");
  await expect(root).toHaveAttribute("data-motion", "subtle");
  expect(await root.evaluate((e) => e.style.getPropertyValue("--anim-speed"))).toBe("0.96");
  await panel.getByRole("button", { name: /Reset Animation /i }).first().click();
  await panel.getByRole("button", { name: /Reset Animation speed/ }).click();
  await panel.getByRole("tab", { name: "Appearance" }).click();
  expect(await clear(), "comfortable: the tools are clear of the view tabs").toBe(true);
  await panel.getByRole("button", { name: /Reset Density/ }).click();
  await expect(root).not.toHaveAttribute("data-density", /.*/);
  await expect(root).not.toHaveAttribute("data-motion", /.*/);
  expect(app.consoleErrors).toEqual([]);
});

test("views: the Assets tab, the Settings button at the end of the dock and the Canvas infinity button; Assets is remembered over a reload, Settings is not (ADR 0048, 0079)", async ({ app }) => {
  const p = app.page;
  const view = () => p.evaluate(() => window.__canvastDebug.appView());
  await expect(p.getByTestId("view-canvas")).toHaveAttribute("aria-current", "page");
  await command(p, "go.library");
  expect(await view()).toBe("assets");
  await expect(p.getByTestId("view-canvas")).not.toHaveAttribute("aria-current", "page");
  await p.getByTestId("view-settings").click();
  expect(await view()).toBe("settings");
  await expect(p.getByTestId("view-settings")).toHaveAttribute("aria-pressed", "true");
  await expect(p.getByTestId("view-assets")).toHaveAttribute("aria-selected", "false");
  await command(p, "go.library");
  expect(await view()).toBe("assets");
  await expect(p.getByTestId("view-settings")).toHaveAttribute("aria-pressed", "false");
  await p.getByTestId("view-settings").click();
  await command(p, "go.canvas"); // the infinity button is the way back to the canvas
  expect(await view()).toBe("canvas");
  await p.getByTestId("view-settings").click();
  await command(p, "go.library");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  expect(await view(), "Assets is reopened").toBe("assets");
  await p.getByTestId("view-settings").click();
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  expect(await view(), "Settings is not reopened (the view before it is)").not.toBe("settings");
  expect(app.consoleErrors).toEqual([]);
});

test("theme colour: the hue and colourfulness dials recolour the interface but never change its contrast (ADR 0052)", async ({ app }) => {
  const p = app.page;
  const panel = p.locator("#settings-view");
  await p.getByTestId("view-settings").click();
  await panel.getByRole("tab", { name: "Appearance" }).click();
  /** Contrast of the selected view tab (its text on its fill) and the brightness of the canvas background, read from the real colours. */
  const measure = () =>
    p.evaluate(() => {
      const rgb = (css: string): [number, number, number] => {
        const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
        c.fillStyle = "#000";
        c.fillStyle = css;
        c.fillRect(0, 0, 1, 1);
        const d = c.getImageData(0, 0, 1, 1).data;
        return [d[0]!, d[1]!, d[2]!];
      };
      const lum = ([r, g, b]: [number, number, number]) => {
        const f = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const tab = getComputedStyle(document.querySelector('[data-view="settings"][aria-pressed="true"]')!);
      const a = lum(rgb(tab.backgroundColor));
      const b = lum(rgb(tab.color));
      const bg = rgb(getComputedStyle(document.body).backgroundColor);
      return { contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), bgLum: lum(bg), bg };
    });
  await panel.getByLabel("Saturation", { exact: true }).fill("150");
  const seen: Array<{ hue: number; contrast: number; bgLum: number; bg: number[] }> = [];
  for (const hue of [20, 90, 190, 265, 330]) {
    await panel.getByLabel("Theme colour", { exact: true }).fill(String(hue));
    expect(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--hue").trim())).toBe(String(hue));
    seen.push({ hue, ...(await measure()) });
  }
  for (const m of seen) expect(m.contrast, `accent text contrast at hue ${m.hue}`).toBeGreaterThanOrEqual(4.5);
  const lums = seen.map((m) => m.bgLum);
  expect(Math.max(...lums) - Math.min(...lums), "the surface keeps its brightness whatever the hue").toBeLessThan(0.02);
  expect(new Set(seen.map((m) => m.bg.join(","))).size, "but its colour does change").toBeGreaterThan(1);
  // A preset sets the hue; kept after a reload; Reset puts the default back.
  await panel.getByRole("button", { name: "Ultramarine" }).click();
  await expect(panel.getByLabel("Theme colour", { exact: true })).toHaveValue("265");
  await p.evaluate(() => window.__canvastDebug.flushStorage()); // (the settings' copy written: a file:// page can lose localStorage over a reload)
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  expect(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--hue").trim())).toBe("265");
  await p.getByTestId("view-settings").click();
  await panel.getByRole("tab", { name: "Appearance" }).click();
  await panel.getByRole("button", { name: /Reset Theme colour/ }).click();
  expect(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--hue").trim())).toBe("70");
  expect(app.consoleErrors).toEqual([]);
});

test("Settings > Develop switches the developer tools on and off for every session; there is one HTML file (ADR 0067)", async ({ app }) => {
  const p = app.page;
  const plain = APP_URL.replace("#debug", "");
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: "Develop" }).click();
  const toggle = p.getByRole("checkbox", { name: "Developer tools" });
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(p.getByText("Reload to apply the change.")).toBeVisible();
  // Without #debug on the address the tools are on now: the panel is there and the hook is installed.
  await p.goto(plain);
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await expect(p.getByTestId("debug-panel")).toBeVisible();
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: "Develop" }).click();
  await p.getByRole("checkbox", { name: "Developer tools" }).uncheck();
  await p.goto(plain);
  await p.waitForFunction(() => document.documentElement.dataset["version"] !== undefined);
  expect(await p.evaluate(() => typeof window.__canvastDebug)).toBe("undefined");
  await expect(p.getByTestId("debug-panel")).toBeHidden();
  expect(app.consoleErrors).toEqual([]);
});

test("Zen mode fades the floating bars out, each shows while the pointer is over it, the Z key and the button toggle it, and it is remembered (ADR 0075)", async ({ app }) => {
  const p = app.page;
  const rail = p.locator("#toolbar > .rail");
  const readout = p.locator(".hud-readout:not(.assets-readout)");
  const zen = p.getByRole("button", { name: "Zen mode" });
  await expect(rail).toHaveCSS("opacity", "1");
  await zen.click();
  await expect(zen).toHaveAttribute("aria-pressed", "true");
  await p.mouse.move(600, 300); // away from every bar
  await expect(rail).toHaveCSS("opacity", "0");
  await expect(readout).toHaveCSS("opacity", "0");
  await rail.hover();
  await expect(rail).toHaveCSS("opacity", "1");
  await p.mouse.move(600, 300);
  await expect(rail).toHaveCSS("opacity", "0");
  // Reload: still on. The Z key turns it off, on the canvas.
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await p.mouse.move(600, 300);
  await expect(rail).toHaveCSS("opacity", "0");
  await p.locator("#canvas").focus();
  await p.keyboard.press("z");
  await expect(rail).toHaveCSS("opacity", "1");
  await expect(p.getByRole("button", { name: "Zen mode" })).toHaveAttribute("aria-pressed", "false");
  expect(app.consoleErrors).toEqual([]);
});

test("settings search: every word must match, all tabs show with only their matches and a count each, Escape clears, and a miss says so (ADR 0094)", async ({ app }) => {
  const p = app.page;
  const panel = p.locator("#settings-view");
  await p.getByTestId("view-settings").click();
  const search = p.getByTestId("settings-search");
  await search.fill("tag screenshot");
  await expect(panel.getByRole("tab", { name: /Screenshot/ }).locator(".set-hits")).toHaveText(/^[1-9]/);
  await expect(panel.getByRole("tab", { name: /Appearance/ }).locator(".set-hits")).toBeHidden();
  await expect(panel.locator('[data-row="shot.tagShot"]')).toBeVisible();
  await expect(panel.locator('[data-row="shot.format"]')).toBeHidden();
  await expect(panel.locator('[data-row="pen.kind"]')).toBeHidden();
  await search.fill("zzzz");
  await expect(p.getByTestId("settings-none")).toBeVisible();
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(panel).toBeVisible(); // the first Escape only clears the search
  await expect(panel.locator('[data-row="pen.kind"]')).toBeVisible();
  expect(app.consoleErrors).toEqual([]);
});

test("Settings > Performance holds the quality held when adaptive quality is off and the memory for pictures; About lists what the browser can do, the errors of the session, the licences and saves a report (ADR 0135)", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: "Performance" }).click();
  const level = () => p.evaluate(() => window.__canvastDebug.qualityLevel());
  expect(await level()).toBe(0);
  // (the test build pins the level; asking for another one while adaptive quality is on changes nothing)
  await p.getByRole("combobox", { name: "Memory for pictures" }).selectOption("128");
  expect((await p.evaluate(() => window.__canvastDebug.decodedStats())).budget).toBe(128 * 2 ** 20);
  await p.getByRole("combobox", { name: "Memory for pictures" }).selectOption("384");
  await p.getByRole("tab", { name: "About and diagnostics" }).click();
  await expect(p.getByTestId("about-version")).not.toHaveText("");
  await expect(p.getByTestId("about-capabilities")).toContainText("IndexedDB");
  await expect(p.getByTestId("about-errors")).toContainText("none");
  await p.evaluate(() => window.dispatchEvent(new ErrorEvent("error", { message: "Test failure", filename: "x.js", lineno: 7 })));
  await expect(p.getByTestId("about-errors")).toContainText("Test failure (x.js:7)");
  await p.getByText("Software this app is built from").click();
  await expect(p.getByTestId("about-licences")).toContainText("Lucide");
  const [file] = await Promise.all([p.waitForEvent("download"), p.getByTestId("about-report").click()]);
  expect(file.suggestedFilename()).toMatch(/^canvast-diagnostics-\d{4}-\d{2}-\d{2}\.txt$/);
  const text = await (await import("node:fs/promises")).readFile((await file.path())!, "utf8");
  expect(text).toContain("canvast diagnostic report");
  expect(text).toContain("Test failure");
  expect(text).toContain("holds no canvas content");
  await p.getByTestId("about-clear").click();
  await expect(p.getByTestId("about-errors")).toContainText("none");
  app.consoleErrors.length = 0; // (the error above was made on purpose)
  expect(app.consoleErrors).toEqual([]);
});

test("Adaptive theme colour: the hue follows the canvas background colour, and the hue set by hand comes back when it is off", async ({ app }) => {
  const p = app.page;
  const hue = () => p.evaluate(() => document.documentElement.style.getPropertyValue("--hue"));
  await saveSettings(p, { "ui.hue": 40, "ui.background": "#2a6fdb", "ui.hueAdaptive": true });
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await settingsTaken(p, { "ui.hue": 40, "ui.background": "#2a6fdb", "ui.hueAdaptive": true });
  const adaptive = Number(await hue());
  expect(adaptive, "the hue of a blue background (OKLCH about 260), not the 40 set by hand").toBeGreaterThan(240);
  expect(adaptive).toBeLessThan(280);
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: "Appearance" }).click();
  await p.getByRole("button", { name: "Adaptive" }).click();
  expect(await hue()).toBe("40");
});

test("the Information button keeps one icon and says how much is shown with a number (0 to 3)", async ({ app }) => {
  const p = app.page;
  const button = p.locator('[data-action="info"]');
  const levels: string[] = [];
  for (let i = 0; i < 4; i++) {
    levels.push((await button.getAttribute("data-level"))!);
    await button.click();
  }
  expect([...levels].sort()).toEqual(["0", "1", "2", "3"]);
  expect(await button.getAttribute("data-level"), "back to where it started").toBe(levels[0]);
});

test("a custom canvas background is what the canvas draws, and the grid and the marks on it follow it", async ({ app }) => {
  const p = app.page;
  const grid = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--canvas-grid").trim());
  const plain = await grid();
  await saveSettings(p, { "ui.background": "#d98c5f" });
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await settingsTaken(p, { "ui.background": "#d98c5f" });
  await expect(p.locator("html")).toHaveAttribute("data-custom-bg", "");
  expect(await p.evaluate(() => document.documentElement.style.getPropertyValue("--canvas-bg"))).toBe("#d98c5f");
  expect(await grid(), "the grid is made from the background").not.toBe(plain);
  const [r, g, b] = await p.evaluate(() => window.__canvastDebug.pixelAt(5, 5)); // (an empty corner away from the grid lines)
  expect(Math.abs(r! - 0xd9) + Math.abs(g! - 0x8c) + Math.abs(b! - 0x5f), "the canvas is the colour").toBeLessThan(40);
});

test("settings context menu: a right click on a setting offers its reset, and it works", async ({ app }) => {
  const p = app.page;
  const panel = p.locator("#settings-view");
  await p.getByTestId("view-settings").click();
  await panel.getByRole("tab", { name: "Drawing and selection" }).click();
  await panel.getByLabel("Pen", { exact: true }).selectOption("marker");
  const reset = panel.getByRole("button", { name: "Reset Pen to its default" });
  await expect(reset).toBeEnabled();
  await panel.locator('[data-row="pen.kind"] .set-label').click({ button: "right" });
  await p.getByRole("menu", { name: "Setting actions" }).getByRole("menuitem", { name: "Reset to the default" }).click();
  await expect(reset).toBeDisabled();
});

test("a workspace password: the app asks for it when it opens, a wrong one is refused, Escape does not close it", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: /Privacy/ }).click();
  await p.getByTestId("workspace-pw-set").click();
  await p.getByTestId("prompt-input").fill("open sesame");
  await p.getByTestId("prompt-ok").click();
  await p.getByTestId("prompt-input").fill("open sesame");
  await p.getByTestId("prompt-ok").click();
  await expect(p.locator('[data-pw-card="workspace"] [data-pw-state]')).toContainText(/The password was set|A password is set/);
  await p.reload();
  const lock = p.getByTestId("lock-screen");
  await expect(lock).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(lock).toBeVisible();
  await p.getByTestId("lock-input").fill("wrong");
  await p.getByTestId("lock-ok").click();
  await expect(lock.locator("[data-lock-error]")).toBeVisible();
  await p.getByTestId("lock-input").fill("open sesame");
  await p.getByTestId("lock-input").press("Enter");
  await expect(lock).toHaveCount(0);
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  expect(app.consoleErrors).toEqual([]);
});

test("every settings tab: each row's controls end at the right edge, on one line, at the standard height; About shows only its latest error", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("view-settings").click();
  const problems: string[] = [];
  for (const tab of await p.locator('#settings-view [role="tab"]').all()) {
    await tab.click();
    const id = await tab.getAttribute("data-tab");
    problems.push(...(await settingsRowProblems(p.locator(`[data-panel="${id}"]`))).map((x) => `${id}: ${x}`));
  }
  expect(problems).toEqual([]);
  // A list that grows is never the page's: About shows the latest error, the rest in a dialog.
  await p.evaluate(() => {
    for (let i = 0; i < 30; i++) window.dispatchEvent(new ErrorEvent("error", { message: `Many ${i}` }));
  });
  await p.locator('[data-tab="about"]').click();
  await expect(p.getByTestId("about-errors").locator("li")).toHaveCount(1);
  await p.getByTestId("about-all").click();
  await expect.poll(() => p.getByTestId("about-errors-dialog").locator("li").count()).toBeGreaterThanOrEqual(30);
});

test("the app starts as it was left: every panel open, saved styles, a pen with options and AI agents on; the tools show and the keys work", async ({ app }) => {
  const p = app.page;
  for (const [kind, value] of [["colour", "#3366cc"], ["palette", { colours: [{ c: "#aa0000" }] }], ["pen", { kind: "ink", widthPx: 4 }]] as const) await command(p, "style.save", { kind, name: `Kept ${kind}`, value });
  const set = { "ui.stylesOpen": true, "ui.layersOpen": true, "ui.tagsOpen": true, "ui.bookmarksOpen": true, "agents.on": true, "pen.kind": "brush", "pen.taper": "both", "pen.wobble": 20 };
  for (const [key, value] of Object.entries(set)) await command(p, "settings.set", { key, value });
  await p.evaluate(() => window.__canvastDebug.flushStorage());
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await expect(p.getByRole("radio", { name: "Select" })).toBeVisible();
  for (const id of ["styles-panel", "layers-panel", "tags-panel"]) await expect(p.getByTestId(id), id).toBeVisible();
  for (const kind of ["colour", "palette", "pen"]) {
    await styleKind(p, kind);
    await expect(p.getByTestId("styles-panel").locator(".style-card")).toContainText(`Kept ${kind}`);
  }
  await p.keyboard.press("p");
  await app.drag({ x: 560, y: 500 }, { x: 760, y: 540 }, 6);
  expect(await p.evaluate(() => window.__canvastDebug.objects())).toMatchObject([{ kind: "stroke", pen: { kind: "brush", taper: "both", wobble: 20 } }]);
  expect(app.consoleErrors).toEqual([]);
});
