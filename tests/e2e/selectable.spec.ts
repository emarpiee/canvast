import { expect, test, command, selectableProblems } from "./harness";
import type { App } from "./harness";
import type { Locator } from "@playwright/test";
import { makePng } from "./png";
import { SELECTABLE } from "../../src/ui/selectable";

/**
 * The selectable-text audit (ADR 0214): no words of the interface can be selected, only what takes typing (text fields, the editors, a note's
 * words and the Library's file facts: SELECTABLE in src/ui/selectable.ts). Every test already fails on a selection of them and on what is shown
 * when it ends (harness); this one opens the parts a test rarely leaves open, in every area of the app: the canvas with a shape, a vector path,
 * a speech balloon and a comic page, its context menu, the command palette, the workspace menu, Export, the macro editor, Activity and its
 * Clear dialog, the Library with an item's details, its context menu and its dialogs, the notes, the boards, every page of Settings, the
 * painting view with every panel, a pie held open and the close dialog of a painting with changes (the one where its choices' words were
 * selected). In each it looks at what is shown (`selectableProblems`) and tries to select words as a person would, with the mouse: a drag
 * across the surface from its first words to its last, and in a dialog a triple click on a line and Select all. The build stops first on a rule
 * that makes words selectable (`npm run check:selectable`). Chromium and Firefox; the other Chromium set-ups draw the same rules.
 */
test.beforeEach(() => {
  test.skip(!["chromium", "firefox"].includes(test.info().project.name), "the rules are the browser's: once in Chromium and once in Firefox");
});

async function tour(app: App): Promise<string[]> {
  const p = app.page;
  const found: string[] = [];
  let reported = 0;
  // words of a surface: the boxes of its first and last words that are not in a text field or an editor (the places to drag from and to)
  const wordsOf = (surface: Locator): Promise<Array<{ x: number; y: number; w: number; h: number }>> =>
    surface.evaluate((root, selectable) => {
      const out: Array<{ x: number; y: number; w: number; h: number }> = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const el = n.parentElement;
        if (!el || !(n.textContent ?? "").trim() || el.closest(selectable) || el.closest("[hidden], svg, canvas")) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const r = range.getBoundingClientRect();
        if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
        out.push({ x: r.x, y: r.y, w: r.width, h: r.height });
      }
      return out.length > 2 ? [out[0]!, out[Math.floor(out.length / 2)]!, out[out.length - 1]!] : out;
    }, SELECTABLE);
  const frame = (): Promise<void> => p.evaluate(() => window.__canvastDebug.nextFrame());
  const newReports = (): string[] => {
    const r = app.consoleErrors.filter((e) => e.startsWith("Interface text can be selected"));
    const fresh = r.slice(reported);
    reported = r.length;
    return fresh;
  };
  /** Look at `where`; with a surface, try to select its words with the mouse (and in a dialog, a triple click and Select all). */
  const look = async (where: string, surface?: Locator, dialog = false): Promise<void> => {
    await frame();
    found.push(...(await selectableProblems(p, where)));
    if (surface) {
      const words = await wordsOf(surface);
      expect(words.length, `${where}: words to try to select`).toBeGreaterThan(0);
      const a = words[0]!, b = words[words.length - 1]!;
      // a drag from the first words to the last, as a person sweeps across them (it starts and ends on words: no control is pressed and let go)
      await p.mouse.move(a.x + 2, a.y + a.h / 2);
      await p.mouse.down();
      await p.mouse.move(b.x + b.w - 2, b.y + b.h / 2, { steps: 8 });
      await p.mouse.up();
      if (dialog) {
        const m = words[Math.floor(words.length / 2)]!;
        await p.mouse.click(m.x + m.w / 2, m.y + m.h / 2, { clickCount: 3 });
        await p.keyboard.press("ControlOrMeta+a");
      }
      await frame();
      await frame();
      // (what the app's guard reported: a selection of the interface's words, a press where they could be selected)
      found.push(...newReports().map((r) => `${where}: ${r}`));
      // (and the selection itself, in case it came between the guard's looks)
      const stray = await p.evaluate((selectable) => {
        const s = getSelection();
        if (!s || s.isCollapsed) return "";
        const a = s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode?.parentElement;
        return a?.closest(selectable) ? "" : s.toString().trim().slice(0, 60);
      }, SELECTABLE);
      if (stray) found.push(`${where}: the mouse selected "${stray}"`);
      await p.evaluate(() => getSelection()?.removeAllRanges());
    }
  };
  const dialogOf = async (id: string, what: string, options: Record<string, unknown> = {}): Promise<void> => {
    await p.evaluate(([c, o]) => void window.__canvastDebug.runCommand(c as string, o as Record<string, unknown>), [id, options] as const);
    const dlg = p.locator("dialog[open]").last();
    await expect(dlg, `${what} opens`).toBeVisible();
    await look(what, dlg, true);
    await p.keyboard.press("Escape");
    await expect(p.locator("dialog[open]")).toHaveCount(0);
  };
  const menu = (): Locator => p.locator('[role="menu"], .pop-menu').filter({ visible: true }).last();

  // (each part on its own: one that cannot be opened is named, and the others are still looked at)
  const broken: string[] = [];
  const part = async (name: string, fn: () => Promise<void>): Promise<void> => {
    try {
      await fn();
    } catch (e) {
      broken.push(`${name}: ${String((e as Error).message ?? e).split("\n")[0]}`);
      for (let i = 0; i < 3; i++) await p.keyboard.press("Escape").catch(() => undefined);
      await p.mouse.up().catch(() => undefined);
    }
  };
  await part("the canvas: a shape (vectors), its bars, its context menu", async () => {
    await command(p, "tool.shape");
    await app.drag({ x: 500, y: 320 }, { x: 640, y: 440 });
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.selection().length)).toBe(1);
    await look("the canvas, a shape selected");
    await dialogOf("export.open", "Export…");
    await dialogOf("macro.edit", "a macro's editor");
    await p.mouse.click(570, 380, { button: "right" });
    await expect(menu(), "the canvas's context menu").toBeVisible();
    await look("the canvas's context menu", menu());
    await p.keyboard.press("Escape");
  });
  await part("a vector path with the node tool", async () => {
    await command(p, "tool.node");
    await look("the canvas, the node tool on a shape");
  });
  await part("comics: a speech balloon and a page", async () => {
    await command(p, "tool.balloon");
    await app.drag({ x: 450, y: 460 }, { x: 540, y: 520 });
    await look("the canvas, a speech balloon");
    await p.keyboard.press("Escape");
    await command(p, "tool.sheet");
    await app.drag({ x: 720, y: 180 }, { x: 900, y: 300 });
    await look("the canvas, a comic page");
    await command(p, "tool.select");
  });
  await part("the command palette", async () => {
    await p.keyboard.press("Control+Enter");
    const palette = p.getByTestId("command-palette");
    await expect(palette).toBeVisible();
    await p.locator(".palette-input").fill("zoom");
    await look("the command palette", palette.locator(".palette-list, [role=listbox]").first());
    await p.keyboard.press("Escape");
  });
  await part("the workspace menu (boards and canvases)", async () => {
    await p.getByTestId("workspace-nav").click();
    await expect(p.getByTestId("workspace-menu")).toBeVisible();
    await look("the workspace menu", p.getByTestId("workspace-menu"));
    await p.keyboard.press("Escape");
  });
  await part("panels of the canvas", async () => {
    for (const panel of ["panel.layers", "panel.bookmarks", "panel.styles"]) {
      await command(p, panel);
      await look(`the canvas, ${panel}`);
      await command(p, panel);
    }
    await command(p, "activity.show");
    await look("Activity", p.getByTestId("activity"));
    await p.getByTestId("activity").locator("[data-clear]").click();
    await look("Activity, Clear…", p.locator("dialog[open]").last(), true);
    await p.keyboard.press("Escape");
    await command(p, "activity.close");
  });
  await part("the Library: an item, its details, its context menu, its dialogs", async () => {
    await command(p, "go.library");
    await p.getByTestId("assets-import-input").setInputFiles({ name: "words.png", mimeType: "image/png", buffer: makePng(16, 12, () => [40, 120, 200, 255]) });
    const card = p.getByTestId("asset-card").first();
    await card.click();
    await look("the Library, an item's details", p.getByTestId("asset-metadata").locator("xpath=.."));
    await card.click({ button: "right" });
    await expect(menu(), "an item's context menu").toBeVisible();
    await look("the Library, an item's context menu", menu());
    await p.keyboard.press("Escape");
    for (const [id, what] of [["library.rename", "Rename"], ["library.renameAll", "Rename them"], ["library.organize", "Organize"]] as const) await dialogOf(id, what);
  });
  await part("the notes and the boards", async () => {
    await command(p, "go.library");
    await command(p, "library.newNote"); // (the Library's New note: it opens in the notes)
    await look("the notes, a new note");
    await command(p, "go.kanban");
    await look("the boards");
  });
  await part("every page of Settings", async () => {
    const tabs = await p.evaluate(() => window.__canvastDebug.commandList().map((c) => c.id).filter((id) => id.startsWith("settings.tab:")));
    expect(tabs.length).toBeGreaterThan(3);
    for (const id of tabs) {
      await command(p, id);
      await look(`Settings, ${id.slice("settings.tab:".length)}`, p.locator(".set-panels").filter({ visible: true }).first());
    }
  });
  await part("the painting view: every panel, a pie held open, and the close dialog of a painting with changes", async () => {
    await command(p, "go.painting");
    await command(p, "painting.new", { width: 800, height: 600 });
    await expect.poll(() => p.evaluate(() => (window.__canvastDebug.painting() as { open?: boolean } | null)?.open === true)).toBe(true);
    const panels = await p.evaluate(() => Object.keys((window.__canvastDebug.painting() as unknown as { panels: Record<string, boolean> }).panels));
    for (const panel of panels) {
      await command(p, "painting.showPanel", { panel, on: true });
      await look(`the painting view, its ${panel} panel`);
    }
    await command(p, "painting.quick", { id: "pie.blends", down: true });
    const pie = p.getByTestId("painting-pie");
    await expect(pie, "a pie held open").toBeVisible();
    await look("the painting view, a pie", pie);
    await command(p, "painting.quick", { id: "pie.blends", down: false });
  });
  await part("(a change, so closing asks: Save or Discard)", async () => {
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 20, h: 30 } });
    await command(p, "painting.fill", { colour: "#0000ff" });
    await command(p, "painting.selectNone");
    await expect.poll(() => p.evaluate(() => (window.__canvastDebug.painting() as { unsaved?: boolean } | null)?.unsaved === true)).toBe(true);
    await p.evaluate(() => void window.__canvastDebug.runCommand("painting.docClose"));
    const ask = p.getByTestId("choose-dialog");
    await expect(ask, "closing a painting with changes asks").toBeVisible();
    await look("the painting view, Close with changes", ask, true);
    await ask.getByTestId("choose-cancel").click();
  });
  if (broken.length) found.push(...broken.map((b) => `could not open ${b}`));
  return found;
}

test("no words of the interface can be selected, in every part of the app: only text fields and editors (ADR 0214)", async ({ app }) => {
  const found = await tour(app);
  for (const f of found) console.log(f);
  expect(found, "the interface's words are not text to select (the parts are listed above)").toEqual([]);
  // (the words of a text field still are: typing and copying need them)
  await command(app.page, "go.library");
  await app.page.keyboard.press("Control+Enter");
  const field = app.page.locator(".palette-input");
  await field.fill("words to copy");
  await field.selectText();
  expect(await field.evaluate((f: HTMLInputElement) => f.value.slice(f.selectionStart ?? 0, f.selectionEnd ?? 0))).toBe("words to copy");
  expect(await field.evaluate((f) => getComputedStyle(f).userSelect)).toBe("text");
});
