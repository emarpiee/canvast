import { expect, lowContrast, test, command } from "./harness";
import { blockyFixture } from "./png";

/**
 * Contrast measured on the real thing, in both themes: every text at 4.5:1 (3:1 when large) and every icon at 3:1 against what is really behind it, overlays
 * and translucent panels included. Disabled controls and what lies on a picture are left out.
 */
for (const theme of ["light", "dark"] as const) {
  test(`what is shown has enough contrast: ${theme} theme`, async ({ app }) => {
    const p = app.page;
    await p.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    const found: string[] = [];
    const look = async (where: string, scope = "body"): Promise<void> => {
      await p.waitForTimeout(350); // (what fades has finished)
      for (const line of await lowContrast(p, scope)) found.push(`${where}: ${line}`);
    };
    await look("canvas");
    await command(p, "go.library");
    await p.getByTestId("assets-import-input").setInputFiles({ name: "b.png", mimeType: "image/png", buffer: blockyFixture() });
    await expect(p.getByTestId("asset-card")).toHaveCount(1);
    await p.getByTestId("folder-new").click();
    await p.getByTestId("folder-name-input").fill("Art");
    await p.getByTestId("folder-name-input").press("Enter");
    const art = p.getByTestId("folder-tree").getByRole("button", { name: /^Art/ });
    await art.click();
    await art.hover(); // (the selected row, with its pin and More on it)
    await look("library, a selected folder under the pointer");
    await p.getByTestId("assets-side").getByRole("button", { name: /^All items/ }).click();
    await p.getByTestId("asset-card").first().click();
    await art.hover();
    await look("library, an item selected, a folder under the pointer");
    await p.keyboard.press("o");
    await expect(p.getByTestId("tree-chooser")).toBeVisible();
    await look("Organize", '[data-testid="tree-chooser"]');
    await p.getByTestId("choice-cancel").click();
    await p.keyboard.press("Escape");
    await p.getByTestId("view-settings").click();
    await look("Settings");
    expect(found).toEqual([]);
  });
}

test("code in a note: every colour keeps 4.5:1 on a code block, and inline code on the page, in both themes", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "code.md", mimeType: "text/markdown", buffer: Buffer.from("```python\ndef f(): pass\n```\n\nSome `code` here\n") });
  await p.locator('[data-testid="asset-card"][data-name="code.md"]').dblclick();
  await expect(p.locator(".me-code-line").first()).toBeVisible();
  for (const theme of ["light", "dark"] as const) {
    await p.evaluate((t) => window.__canvastDebug.setSetting("ui.theme", t), theme);
    await p.waitForTimeout(100);
    // (each colour tried in a code block's own look, beside the editor's words: nothing is written into the note)
    await p.evaluate(() => {
      const editor = document.querySelector(".me .cm-editor")!;
      editor.querySelector("[data-probe-box]")?.remove();
      const box = document.createElement("div");
      box.className = "cm-line me-code-line me-code-card";
      box.dataset["probeBox"] = "";
      for (const g of ["keyword", "string", "comment", "number", "function", "tag"]) {
        const s = document.createElement("span");
        s.className = `me-tok-${g}`;
        s.textContent = ` ${g}`;
        box.append(s);
      }
      editor.append(box);
    });
    expect(await lowContrast(p, "[data-probe-box]"), theme).toEqual([]);
    expect(await lowContrast(p, ".me .me-t-mono"), theme).toEqual([]);
    expect(await lowContrast(p, ".me .cm-line:not(.me-code-line)"), theme).toEqual([]);
  }
});

for (const theme of ["light", "dark"] as const) {
  test(`a button under the pointer, pressed or not, keeps its icon and words readable: ${theme} theme`, async ({ app }) => {
    const p = app.page;
    await p.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    // (no fade between states: each button is measured as it is under the pointer)
    await p.addStyleTag({ content: "*, *::before, *::after { transition: none !important; animation: none !important; }" });
    // a shape selected: the Actions bar and the shape's bar are there, with their pressed buttons
    await p.keyboard.press("u");
    await app.drag({ x: 500, y: 300 }, { x: 650, y: 420 }, 4);
    await p.keyboard.press("v");
    await p.mouse.click(575, 360);
    const marked = await p.evaluate(() => {
      const out: Array<{ n: number; on: boolean }> = [];
      for (const b of document.querySelectorAll<HTMLButtonElement>(":is(.rail, .dock, .toolbar, .ctx-bar, .hud-controls, .view-switch, .view-settings, .nav-pill, .seg) button")) {
        const r = b.getBoundingClientRect();
        if (!r.width || !r.height || b.disabled || b.closest("[hidden]") || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) continue;
        b.setAttribute("data-hover-audit", String(out.length));
        out.push({ n: out.length, on: ["aria-pressed", "aria-checked", "aria-selected"].some((a) => b.getAttribute(a) === "true") });
      }
      return out;
    });
    expect(marked.filter((m) => m.on).length, "pressed or selected buttons to look at").toBeGreaterThan(1);
    const found: string[] = [];
    // (what is drawn on the canvas never shows through a button over it: its own background and its bar's together)
    const solid = (sel: string) => p.locator(sel).evaluate((b) => {
      const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d")!;
      let through = 1;
      for (let e: Element | null = b; e && e !== document.body; e = e.parentElement) {
        g.clearRect(0, 0, 1, 1);
        g.fillStyle = getComputedStyle(e).backgroundColor;
        g.fillRect(0, 0, 1, 1);
        through *= 1 - g.getImageData(0, 0, 1, 1).data[3]! / 255;
      }
      return 1 - through;
    });
    for (const m of marked) {
      const b = p.locator(`[data-hover-audit="${m.n}"]`);
      if (!(await b.isVisible())) continue; // (a bar that went away when another was hovered)
      await b.hover();
      for (const line of await lowContrast(p, `[data-hover-audit="${m.n}"]`)) found.push(`${m.on ? "pressed" : "plain"} button ${m.n}: ${line}`);
      if ((await solid(`[data-hover-audit="${m.n}"]`)) < 0.9) found.push(`button ${m.n} is see-through under the pointer: ${await b.evaluate((e) => e.outerHTML.slice(0, 90))}`);
    }
    // the canvas's name with its list open, as it is then (B73)
    const name = ".nav-pill .nav-name-btn";
    await p.locator(name).click();
    await expect(p.locator(name)).toHaveAttribute("aria-expanded", "true");
    await p.mouse.move(700, 600);
    expect(await solid(name), "the opened button is solid").toBeGreaterThan(0.9);
    found.push(...(await lowContrast(p, name)));
    expect(found).toEqual([]);
  });
}
