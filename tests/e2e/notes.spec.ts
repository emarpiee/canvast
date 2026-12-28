import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { chooseInMenu, expect, outOfView, test, command } from "./harness";
import { makePng } from "./png";

/** The notes editor (src/markdown-editor/) in the library viewer and beside a canvas: markdown and plain text notes, their links to library items. */

const CAT = makePng(4, 4, () => [200, 120, 40, 255]);
const TEMPLATE = "## Sketch log\n\nFrom the library.\n";
const MD = "# Plan\n\nSome **bold** words.\n\n- [ ] a task\n\n![cat](Pictures/cat.png)\n";
const hashOf = (b: Buffer | string): string => createHash("sha256").update(b).digest("hex");
const card = (p: Page, hash: string) => p.locator(`[data-testid="asset-card"][data-hash="${hash}"]`);
const note = (p: Page) => p.getByTestId("note-editor");
/** The words of the note open in `within` (the library's viewer by default). */
const page = (p: Page, within: Locator = note(p)) => within.locator(".cm-content").first();
/** A choice of the note toolbar's Mode, Format or Insert list (`list`: modes, formats, blocks). */
const tool = async (within: Locator, list: "modes" | "formats" | "blocks", id: string): Promise<void> => {
  await within.locator(`[data-me="${list}"]`).click();
  await within.page().locator(`.pop-menu [data-id="note.tool.${id}"]`).click(); // (the app names a note menu's rows note.<id>)
};
/** Its first heading of level `n`, as live mode draws it. */
const heading = (p: Page, n = 1, within?: Locator) => page(p, within).locator(`.cm-line.me-h${n}`).first();
/** Its first line of words that is no heading. */
const words = (p: Page, within?: Locator) => page(p, within).locator(".cm-line:not(.me-h)").filter({ hasText: /\S/ }).first();
/** The note's words as its file keeps them. */
const text = (p: Page) => p.evaluate(() => window.__canvastDebug.notesAsText()[0]?.text ?? "");
/** The cursor at the end of a line. */
const endOf = async (p: Page, line: Locator): Promise<void> => {
  await line.click();
  await p.keyboard.press("End");
};
/** A row of the editor's list (`[[`, `#`, `/`). */
const choice = (p: Page, name: string | RegExp) => p.locator(".cm-tooltip-autocomplete li").filter({ hasText: name }).first();
const downloaded = async (p: Page): Promise<string> => {
  if (!(await p.getByTestId("asset-download").isVisible())) await p.locator(".viewer-details").click(); // (the details panel, if it is closed)
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByTestId("asset-download").click()]);
  return readFile((await dl.path())!, "utf8");
};
/** A paste of this clipboard into the note's words, where the cursor is. */
const paste = (p: Page, plain: string, html = "", within?: Locator) =>
  page(p, within).evaluate((el, [plain, html]) => {
    const dt = new DataTransfer();
    if (html) dt.setData("text/html", html);
    dt.setData("text/plain", plain!);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [plain, html]);
const shows = (p: Page) => page(p).locator(".me-media img").evaluateAll((l) => l.map((i) => (i as HTMLImageElement).naturalWidth > 0));

test("a markdown note opens in live mode with its library links, saves exactly what was typed, takes templates and pictures, and asks before changes are lost", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "cat.png", mimeType: "image/png", buffer: CAT },
    { name: "plan.md", mimeType: "text/markdown", buffer: Buffer.from(MD) },
    { name: "Sketch log.md", mimeType: "text/markdown", buffer: Buffer.from(TEMPLATE) },
  ]);
  // Its card on a canvas is its whole page at twice its size: 1200 px wide, as tall as the note (here the shortest, 4:3).
  await expect.poll(() => p.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.hash === h).map((e) => [e.pixelW, e.pixelH])[0]), hashOf(MD))).toEqual([1200, 900]);
  // A note's card shows its page (its preview, the same picture as its card on a canvas), not the plain file tile.
  await expect.poll(() => card(p, hashOf(MD)).locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  // A note tagged `template` is offered as a template in every other note.
  await card(p, hashOf(TEMPLATE)).click();
  await expect.poll(() => p.getByTestId("asset-preview").locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0); // (its details show its page too)
  await p.getByTestId("asset-tag-input").fill("template");
  await p.getByTestId("asset-tag-input").press("Enter");
  await card(p, hashOf(MD)).dblclick();

  // Opened in live mode: its heading without its mark, its task box, and its picture shown from the library (the link names it by its path).
  await expect(heading(p)).toHaveText("Plan");
  await expect(page(p).locator(".me-task")).toHaveCount(1);
  await expect(page(p).locator(".me-media img")).toHaveAttribute("src", /^blob:/);
  expect(await text(p), "nothing is rewritten by opening it").toBe(MD);
  // (the picture's own button opens it in the painting view)
  await page(p).locator(".me-media").first().hover();
  await page(p).locator(".me-media-action").click();
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.appView())).toBe("painting");
  await command(p, "go.library");
  // A picture is drawn, never opened into its Markdown by the cursor; a click selects it: + sizes it, 0 takes the size off, Space shows it
  // full size (Escape closes), Enter shows its Markdown to edit, the cursor leaving its line draws it again.
  const pic = page(p).locator(".me-media").first();
  await pic.locator("img").click();
  await expect(pic).toHaveClass(/is-selected/);
  await p.keyboard.press("+");
  await expect.poll(() => text(p)).toMatch(/!\[[^\]]*\|\d+\]|!\[\[[^\]]*\|\d+\]\]/);
  await p.keyboard.press("0");
  await expect.poll(() => text(p)).toBe(MD);
  await p.keyboard.press(" ");
  await expect(p.locator(".me-lightbox img")).toBeVisible();
  const level = p.locator(".me-lightbox-level");
  await expect(level).toHaveText(/\d+%/); // (written once the picture is fitted)
  const fitted = await level.textContent();
  await p.locator(".me-lightbox-in").click();
  await expect(level).not.toHaveText(fitted!);
  await p.locator(".me-lightbox-fit").click();
  await expect(level).toHaveText(fitted!);
  await p.keyboard.press("Escape");

  await expect(p.locator(".me-lightbox")).toHaveCount(0);
  await p.keyboard.press("Enter");
  await expect(page(p).locator(".cm-line", { hasText: "cat.png" }).first()).toContainText("![");
  await p.keyboard.press("Control+Home");
  await expect(page(p).locator(".cm-line", { hasText: "![" })).toHaveCount(0);

  // Written to and saved (Ctrl+S): the same item, its file exactly what the editor holds.
  await endOf(p, heading(p));
  await p.keyboard.type(" for today");
  await page(p).locator(".me-task").click(); // (a task box is ticked in the note)
  await p.keyboard.press("Control+s");
  await expect(p.getByTestId("assets-status")).toContainText("Saved “plan.md”");
  expect(await downloaded(p)).toBe(MD.replace("# Plan", "# Plan for today").replace("- [ ]", "- [x]"));
  // Ctrl+S pressed fast, again and again: one save, not a question about another app (it is the same save).
  await endOf(p, heading(p));
  await p.keyboard.type("!");
  for (let i = 0; i < 3; i++) await p.keyboard.press("Control+s");
  await expect.poll(async () => (await downloaded(p)).includes("# Plan for today!")).toBe(true);
  await expect(p.getByTestId("confirm-dialog")).toHaveCount(0);

  // The / menu at a line's start: the built-in templates, then the library's notes tagged `template`.
  for (const name of ["Meeting notes", "Sketch log"]) {
    await page(p).click();
    await p.keyboard.press("Control+End");
    await p.keyboard.press("Enter");
    await p.keyboard.type("/");
    await choice(p, name).click();
    await expect.poll(() => text(p)).toContain(`## ${name}`);
  }
  expect(await text(p)).toMatch(/\*\*Date:\*\* \d{4}-\d\d-\d\d/); // ({{date}} in a template is filled in)

  // The toolbar's Picture: the library chooser (pictures only), the one chosen written as a link by its path and shown.
  await tool(note(p), "blocks", "picture");
  const chooser = p.locator(".lib-pick.is-centred");
  await expect(chooser.locator(".lib-item")).toHaveCount(1);
  await chooser.getByRole("button", { name: "cat.png" }).click();
  await expect.poll(() => text(p)).toMatch(/!\[cat\.png\]\([^)]*cat\.png\)/);
  await page(p).locator(".cm-line").first().click(); // (the cursor off the new picture: it is drawn)
  await expect.poll(() => shows(p)).toEqual([true, true]);

  // A web address pasted over words makes those words the link. (Chromium only: Firefox does not let a test make a paste with its data.)
  if (test.info().project.name !== "firefox") {
    await heading(p).click();
    await p.keyboard.press("End");
    await p.keyboard.press("ArrowLeft"); // (before the `!`)
    for (let i = 0; i < 5; i++) await p.keyboard.press("Shift+ArrowLeft"); // (`today`)
    await paste(p, "https://example.com/brief");
    await expect.poll(() => text(p)).toContain("# Plan for [today](https://example.com/brief)!");
    // Pasted alone, it goes in as written and a menu asks: Enter makes it a link (its site and path as words), Escape keeps the text, and
    // the writing goes on in the note either way.
    await p.keyboard.press("End");
    await p.keyboard.type(" See ");
    await paste(p, "https://www.example.com/guides/page/");
    await expect(p.locator('.pop-menu [data-id="note.paste.link"]')).toBeFocused();
    await p.keyboard.press("Enter");
    await p.keyboard.type(" ok");
    await expect.poll(() => text(p)).toContain("! See [example.com/guides/page](https://www.example.com/guides/page/) ok");
    await paste(p, "https://example.com/x");
    await expect(p.locator('.pop-menu [data-id="note.paste.text"]')).toBeVisible();
    await p.keyboard.press("Escape");
    await p.keyboard.type("!");
    await expect.poll(() => text(p)).toContain(" okhttps://example.com/x!");
  }

  // Leaving with changes asks first: Don't save lets them go.
  await p.getByTestId("slide-view").locator('[data-act="close"]').click();
  await expect(p.getByTestId("choose-dialog")).toContainText("has changes that are not saved");
  await p.getByTestId("choose-dialog").getByLabel("Don't save").check();
  await p.getByTestId("choose-dialog").getByRole("button", { name: "Go on" }).click();
  await expect(p.getByTestId("slide-view")).toBeHidden();
});

test("New note makes a markdown note in the open folder and opens it to write in; the toolbar's Table puts a table in, whose cells are edited in place", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await command(p, "library.newNote"); // (the Library's New note: the palette, or the Notes view's own)
  await expect(heading(p)).toHaveText(/^Note \d{4}-\d\d-\d\d \d{6}$/);
  await expect(p.getByTestId("asset-card")).toHaveCount(1);
  await expect(p.getByTestId("asset-backlinks")).toContainText("No notes link here."); // (a note always has the card)
  await page(p).click();
  await p.keyboard.press("Control+End");
  await tool(note(p), "blocks", "table");
  await expect.poll(() => text(p)).toContain("| Column 1 | Column 2 |\n| --- | --- |");
  await expect(page(p).locator(".me-table table th")).toHaveText(["Column 1", "Column 2"]);
  // A cell typed in, Tab to the next: the table's Markdown follows.
  await page(p).locator(".me-table td .me-cell").first().click();
  await p.keyboard.type("Ink");
  await p.keyboard.press("Tab");
  await expect(page(p).locator('.me-table td .me-cell[data-c="1"] .cm-content').first()).toBeFocused();
  await p.keyboard.type("Paper");
  await p.keyboard.press("Escape");
  await expect.poll(() => text(p)).toContain("| Ink | Paper |");
  // Made with no folder open: in the Notes folder (Settings > Notes). With a folder open: there, the button or a note made from a note alike.
  const folderOf = (name: RegExp) => p.evaluate((src) => window.__canvastDebug.assetListing().then((l) => {
    const e = l.entries.find((x) => new RegExp(src).test(x.name) && x.name.endsWith(".md"));
    return l.folders.find((f) => f.id === e?.folderIds?.[0])?.name ?? null;
  }), name.source);
  await expect.poll(() => folderOf(/^Note /)).toBe("Notes");
  await p.getByTestId("slide-view").locator('[data-act="close"]').click();
  // (the table typed in is not saved yet: the viewer asks first)
  await p.getByTestId("choose-dialog").getByRole("button", { name: "Go on" }).click();
  await expect(p.getByTestId("slide-view")).toBeHidden();
  await p.evaluate(() => window.__canvastDebug.libraryOp("createFolder", "f-comics", "Comics"));
  await p.getByTestId("assets-side").getByRole("button", { name: /^Comics/ }).click({ position: { x: 24, y: 8 } });
  await command(p, "library.newNote");
  const inComics = () => p.evaluate(() => window.__canvastDebug.assetListing().then((l) => {
    const id = l.folders.find((f) => f.name === "Comics")?.id;
    return l.entries.filter((e) => e.name.endsWith(".md") && e.folderIds?.[0] === id).length;
  }));
  await expect.poll(inComics).toBe(1);
  await page(p).click(); // (the command is the open note's, as /Page in it)
  await command(p, "notes.newNote");
  await expect.poll(inComics).toBe(2);
});

test("a table cell is the note's own words: one selection, the note's keys, its one undo (a sort too), cells selected together", async ({ app }) => {
  const p = app.page;
  const FILE = "Above the table.\n\n| Tool | Use |\n| --- | --- |\n| Ink | lines |\n| Brush | washes |\n";
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "tools.md", mimeType: "text/markdown", buffer: Buffer.from(FILE) });
  await p.locator('[data-testid="asset-card"][data-name="tools.md"]').dblclick();
  const cell = (i: number) => page(p).locator(".me-table td .me-cell").nth(i);
  // Words selected above the table, then a cell pressed: the note's selection and its bar go, the cell's is the one selection.
  await page(p).locator(".cm-line", { hasText: "Above the table." }).dblclick();
  await expect(note(p).locator(".me-selbar:visible")).toHaveCount(1);
  await cell(0).click();
  await expect(cell(0).locator(".cm-content")).toBeFocused();
  await expect(note(p).locator(".me-selbar:visible")).toHaveCount(0);
  // Typed words are in the note at once (before leaving the cell); the note's keys work in it: Ctrl+B bolds (never the browser's key).
  await p.keyboard.press("End");
  await p.keyboard.type(" pen");
  await expect.poll(() => text(p)).toContain("| Ink pen | lines |");
  await p.keyboard.press("Shift+Home");
  await p.keyboard.press("Control+b");
  await expect.poll(() => text(p)).toContain("| **Ink pen** | lines |");
  // A pair's sign over selected words goes round them, as in the note.
  await p.keyboard.press("Tab");
  await p.keyboard.press("Control+a");
  await p.keyboard.type("(");
  await expect.poll(() => text(p)).toContain("| **Ink pen** | (lines) |");
  // Ctrl+Z in a cell is the note's undo: the wrap, then the bold, come off.
  await p.keyboard.press("Control+z");
  await expect.poll(() => text(p)).toContain("| **Ink pen** | lines |");
  await p.keyboard.press("Control+z");
  await expect.poll(() => text(p)).toContain("| Ink pen | lines |");
  await p.keyboard.press("Control+y");
  await expect.poll(() => text(p)).toContain("| **Ink pen** | lines |");
  // Shift+Enter is a new line in the cell (the file keeps <br>, never shown); Enter on a list's line adds the next item.
  await p.keyboard.press("End");
  await p.keyboard.press("Shift+Enter");
  await expect(cell(1).locator(".cm-cursor").first(), "the cursor shows on the cell's new line").toBeVisible();
  await p.keyboard.type("- dip");
  await p.keyboard.press("Enter");
  await p.keyboard.type("pen");
  await expect.poll(() => text(p)).toContain("| lines<br>- dip<br>- pen |");
  await expect(cell(1).locator(".cm-line")).toHaveCount(3);
  // (typing joins into fewer undo steps: undone until the cell is back, never past the bold)
  for (let i = 0; i < 6 && !(await text(p)).includes("| **Ink pen** | lines |"); i++) await p.keyboard.press("Control+z");
  expect(await text(p)).toContain("| **Ink pen** | lines |");
  // A sort from a cell's menu, undone from a cell.
  await cell(0).click({ button: "right" });
  await p.locator(".pop-menu [data-sub]", { hasText: "Sort" }).click(); // (the table's menu groups its actions: Sort opens beside it)
  await p.locator(".pop-menu [role=menuitem]", { hasText: "Sort column (A → Z)" }).click();
  await expect.poll(() => text(p)).toContain("| Brush | washes |\n| **Ink pen** | lines |");
  await cell(1).click();
  await p.keyboard.press("Control+z");
  await expect.poll(() => text(p)).toContain("| **Ink pen** | lines |\n| Brush | washes |");
  // Cells dragged across are selected together (from a cell being edited too); Delete empties them, Ctrl+Z brings them back.
  const a = (await cell(2).boundingBox())!, b = (await cell(3).boundingBox())!;
  await p.mouse.move(a.x + 4, a.y + a.height / 2);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 });
  await p.mouse.up();
  await expect(page(p).locator(".me-table .me-cell-selected")).toHaveCount(2);
  await p.keyboard.press("Delete");
  await expect.poll(() => text(p)).toContain("| **Ink pen** | lines |\n|  |  |");
  await p.keyboard.press("Control+z");
  await expect.poll(() => text(p)).toContain("| Brush | washes |");
  // Escape leaves the table: the cursor is in the note after it.
  await cell(0).click();
  await p.keyboard.press("Escape");
  await expect(page(p).locator(".me-cell.is-editing")).toHaveCount(0);
  // A row's grip, clicked: the whole row is selected (as notes apps do); Delete takes it out; Ctrl+Z puts it back.
  await cell(2).hover();
  await page(p).locator(".me-table-grip").click();
  await expect(page(p).locator(".me-table .me-cell-selected")).toHaveCount(2);
  await p.keyboard.press("Delete");
  await expect.poll(() => text(p)).not.toContain("| Brush | washes |");
  await p.keyboard.press("Control+z");
  await expect.poll(() => text(p)).toContain("| Brush | washes |");
  // A column aligned from the menu is drawn so at once.
  await cell(1).click({ button: "right" });
  // (the menu's groups, and Delete table last, in red)
  await expect(p.locator(".pop-menu:not(.is-child) [role=menuitem]").last()).toHaveText(/Delete table/);
  await expect(p.locator('.pop-menu [data-id="note.table.delete"]')).toHaveClass(/is-danger/);
  // (each family of actions has its colour, read from the row's first word: Copy through the clipboard, Duplicate makes, Delete removes)
  await expect(p.locator(".pop-menu:not(.is-child) [role=menuitem]", { hasText: "Copy table" })).toHaveAttribute("data-tone", "clipboard");
  await expect(p.locator(".pop-menu:not(.is-child) [role=menuitem]", { hasText: "Duplicate table" })).toHaveAttribute("data-tone", "create");
  await expect(p.locator('.pop-menu [data-id="note.table.delete"]')).toHaveAttribute("data-tone", "remove");
  // (a group opens beside the menu when the pointer rests on its row, and stays open on the way to it)
  await p.locator(".pop-menu [data-sub]", { hasText: "Align" }).hover();
  const sub = p.locator(".pop-menu.is-sub");
  await expect(sub).toBeVisible();
  const [mb, sb] = [(await p.locator(".pop-menu:not(.is-child)").boundingBox())!, (await sub.boundingBox())!];
  expect(sb.x >= mb.x + mb.width - 1 || sb.x + sb.width <= mb.x + 1, "beside the menu, not over its rows").toBe(true);
  await sub.locator("[role=menuitem]", { hasText: "Align right" }).hover();
  await sub.locator("[role=menuitem]", { hasText: "Align right" }).click();
  await expect(page(p).locator(".me-table td").nth(1)).toHaveCSS("text-align", "right");
  // Turn into from the table's menu: a line per row.
  await cell(0).click({ button: "right" });
  await p.locator(".pop-menu [data-sub]", { hasText: "Turn into" }).click();
  await p.locator(".pop-menu [role=menuitem]", { hasText: "Turn into bulleted list" }).click();

  await expect.poll(() => text(p)).toContain("- Tool — Use\n- **Ink pen** — lines\n- Brush — washes");
});

test("a note's properties (YAML, as notes apps write them) are its item's tags, note and fields, both ways", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  // (written into the file when asked for: Settings > Notes; off by default)
  await p.getByTestId("view-settings").click();
  await p.getByRole("tablist", { name: "Settings" }).getByRole("tab", { name: "Notes", exact: true }).click();
  await p.locator('[data-set="notes.writeProps"]').click({ force: true });
  // (on before the note is read: a tag later written into its file depends on it; failed twice in Firefox at that write)
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.getSetting("notes.writeProps"))).toBe(true);
  const NOTE = "---\ntags:\n  - design\nauthor: Ana\ndescription: The cover plan\nnested:\n  a: 1\n---\n# Cover\n\nText.\n";
  const entry = () => p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.name === "cover.md").map((e) => ({ tags: e.tags ?? [], note: e.note ?? "", fields: e.fields ?? [] }))[0]));
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "cover.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) });
  // Read in: its tags, its note (description) and its fields (the nested map is kept in the file, not shown).
  await expect.poll(entry).toEqual({ tags: ["design"], note: "The cover plan", fields: [{ key: "author", value: "Ana" }] });
  // The search finds a note by the words in it too ("text" is in its words only).
  await p.getByTestId("assets-search").fill("text");
  await expect(p.getByTestId("asset-card")).toHaveCount(1);
  await p.getByTestId("assets-search").fill("");
  await p.getByTestId("assets-search").press("Escape"); // (its help card closes)
  // The editor shows the note without its properties.
  await p.getByTestId("asset-card").first().dblclick();
  await expect(heading(p)).toHaveText("Cover");
  await expect(page(p)).not.toContainText("author");
  // A tag added in the details goes into the file's YAML (a new version: the same item, its name and place).
  await p.getByTestId("asset-tag-input").fill("print");
  await p.getByTestId("asset-tag-input").press("Enter");
  await expect.poll(async () => (await downloaded(p)).includes("  - print"), { timeout: 20_000 }).toBe(true); // (a new version, through the queue of writes)
  // Saved from the editor: the text changes, the properties stay.
  await endOf(p, heading(p));
  await p.keyboard.type(" art");
  // #tags in the words: typed, or chosen from the library's tags (# offers them); they are the item's tags too.
  await endOf(p, words(p));
  await p.keyboard.type(" #urgent and #des");
  await choice(p, "design").click();
  await p.keyboard.press("Control+s");
  await expect(p.getByTestId("assets-status")).toContainText("Saved “cover.md”");
  const file = await downloaded(p);
  // (the YAML lists the tags not written in the words, and keeps one it had already)
  expect(file).toMatch(/^---\ntags:\n  - design\n  - print\nauthor: Ana\ndescription: The cover plan\nnested:\n  a: 1\n---\n# Cover art/);
  expect(file).toMatch(/Text\. #urgent and #design/);
  await expect.poll(async () => (await entry())?.tags.sort()).toEqual(["design", "print", "urgent"]);
  // Properties in the note (the switch on the details' Properties card): the same form at the top of the note, back in the details when off.
  await p.getByTestId("asset-props-in-note").click();
  await expect(page(p).locator(".note-props-slot [data-testid='asset-notes']")).toHaveCount(1);
  await expect(p.getByTestId("asset-props-in-note")).toHaveAttribute("aria-pressed", "true");
  // Kept: the note closed and opened again has them at its top at once (the details were drawn before the note was open).
  await p.locator(".viewer-head .viewer-back").click();
  await expect(page(p)).toBeHidden();
  await p.getByTestId("asset-card").first().dblclick();
  await expect(page(p).locator(".note-props-slot [data-testid='asset-notes']")).toHaveCount(1);
  await page(p).locator(".note-props-slot [data-testid='asset-props-in-note']").click();
  await expect(page(p).locator(".note-props-slot [data-testid='asset-notes']")).toHaveCount(0);
  // Controls hidden: a note's header waits at the bottom (its toolbar is at the top), shown as the pointer nears that edge only.
  await p.getByRole("button", { name: "Hide the controls" }).click();
  const head = p.getByTestId("viewer-head"), vb = (await p.getByTestId("slide-view").boundingBox())!;
  await p.mouse.move(vb.x + vb.width / 2, vb.y + 10);
  await expect(head).toHaveCSS("opacity", "0");
  await p.mouse.move(vb.x + vb.width / 2, vb.y + vb.height - 10);
  await expect(head).toHaveCSS("opacity", "1");
  expect((await head.boundingBox())!.y + (await head.boundingBox())!.height, "at the bottom edge").toBeGreaterThan(vb.y + vb.height - 2);
  await p.mouse.move(vb.x + vb.width / 2, vb.y + vb.height - 120);
  await expect(head, "farther in, the pointer is on the note").toHaveCSS("opacity", "0");
});

test("[[links]] between notes: shown by their words, Ctrl+click opens the note, [[ offers the library's notes and canvases, kept as written", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  const PLAN = "# Plan\n\nSee [[Brief|the brief]].\n\nNot links: [plain words], \\[[escaped]]; keys <kbd>Ctrl</kbd>.\n";
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "Plan.md", mimeType: "text/markdown", buffer: Buffer.from(PLAN) },
    { name: "Brief.md", mimeType: "text/markdown", buffer: Buffer.from("# Brief\n") },
  ]);
  await card(p, hashOf(PLAN)).dblclick();
  const link = page(p).locator('.me-wikilink[data-wiki="Brief"]').first();
  await expect(link).toHaveText("the brief");
  // As notes apps show them: brackets with no address (nor a `[name]: address` of the note) are words, an escaped `\[[` is no link, and a
  // simple tag (<kbd>) draws its words as the tag does, the tags hidden.
  const plain = page(p).locator(".cm-line", { hasText: "Not links" });
  await expect(plain).toHaveText("Not links: [plain words], [[escaped]]; keys Ctrl.");
  await expect(plain.locator(".me-link, .me-wikilink")).toHaveCount(0);
  await expect(plain.locator(".me-html-kbd")).toHaveText("Ctrl");
  // Typed: [[ offers the notes of the library; the one chosen goes in as a link.
  await endOf(p, words(p));
  await p.keyboard.type(" Also [[Bri");
  const list = (await p.locator(".cm-tooltip-autocomplete").boundingBox())!;
  expect(list.x >= 0 && list.x + list.width <= (p.viewportSize()?.width ?? 1280), "the [[ list is inside the window").toBe(true);
  await choice(p, "Brief").click();
  await expect.poll(() => text(p)).toBe("# Plan\n\nSee [[Brief|the brief]]. Also [[Brief]]\n\nNot links: [plain words], \\[[escaped]]; keys <kbd>Ctrl</kbd>.\n");
  // Resting the pointer on a link shows the preview of what it points at.
  await heading(p).click(); // (the cursor away from the links: they show their words)
  await link.hover();
  await expect(p.locator(".note-link-peek img")).toBeVisible();
  await p.mouse.move(5, 400);
  await p.keyboard.press("Control+s");
  await expect(p.getByTestId("assets-status")).toContainText("Saved “Plan.md”");
  // Ctrl+click opens the note it points at; its details list the notes that link to it.
  await link.click({ modifiers: ["ControlOrMeta"] });
  await expect(heading(p)).toHaveText("Brief");
  if (!(await p.getByTestId("asset-download").isVisible())) await p.locator(".viewer-details").click();
  await expect(p.getByTestId("asset-backlinks")).toContainText("Plan.md");
  await expect(p.getByTestId("asset-backlinks").locator("[data-count]")).toHaveText("1");
  await expect(p.getByTestId("asset-outlinks")).toContainText("links to nothing");
  // Renamed: the links to it follow ([[Brief]] was its name alone).
  await p.evaluate(() => window.__canvastDebug.assetListing().then((l) => window.__canvastDebug.libraryOp("rename", l.entries.find((e) => e.name === "Brief.md")!.hash, "Overview.md")));
  await p.getByTestId("asset-backlinks").getByRole("button", { name: "Plan.md" }).click();
  await expect.poll(async () => (await downloaded(p)).match(/(?<!\\)\[\[[^\]]+\]\]/g)).toEqual(["[[Overview|the brief]]", "[[Overview]]"]); // (an escaped \[[ is no link: left as it is)
  // [[ offers the canvases too: Ctrl+click opens one.
  await endOf(p, words(p));
  await p.keyboard.type(" [[canvas:Can");
  await choice(p, "Canvas 1").click();
  await heading(p).click();
  await page(p).locator('[data-wiki="canvas:Canvas 1"]').click({ modifiers: ["ControlOrMeta"] });
  await p.getByTestId("choose-dialog").getByRole("button", { name: "Go on" }).click(); // (Save them)
  await expect(p.locator(".asset-inspector")).toBeHidden();
});

test("a note's preview shows the pictures it links to (and an ![[embed]]), on the paper of the Preview look", async ({ app }) => {
  const p = app.page;
  const PIC = makePng(300, 180, (x) => [220, 40 + (x % 60), 30, 255]);
  const NOTE = "# Moodboard\n\n![](pic.png)\n\n![[pic.png]]\n";
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "pic.png", mimeType: "image/png", buffer: PIC });
  await expect(p.getByTestId("asset-card")).toHaveCount(1);
  await p.getByTestId("assets-import-input").setInputFiles({ name: "board.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) });
  /** A pixel test of a card's picture, run in the page: -1 while it has none. */
  const read = (hash: string, at: "reds" | "corner" | "bottom") =>
    card(p, hash)
      .locator("img")
      .evaluate((img: HTMLImageElement, at) => {
        if (!img.complete || !img.naturalWidth) return -1;
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const g = c.getContext("2d")!;
        g.drawImage(img, 0, 0);
        if (at === "corner") return g.getImageData(4, 4, 1, 1).data[0]!;
        if (at === "bottom") return g.getImageData(4, c.height - 2, 1, 1).data[0]!;
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i]! > 150 && d[i + 2]! < 90) n++;
        return n;
      }, at);
  // Its library preview has the picture in it: many red pixels (the page itself is near white and grey).
  await expect.poll(() => read(hashOf(NOTE), "reds"), { timeout: 10_000 }).toBeGreaterThan(500);
  // Settings > Notes, Preview look: Dark draws its preview on dark paper at once (Auto, the default, follows the app's theme).
  await p.getByTestId("view-settings").click();
  await p.getByRole("tablist", { name: "Settings" }).getByRole("tab", { name: "Notes", exact: true }).click();
  await p.locator('[data-row="notes.look"] select').selectOption("dark");
  await command(p, "go.library");
  await expect.poll(() => read(hashOf(NOTE), "corner"), { timeout: 10_000 }).toBeLessThan(80);
  const LONG = `# Long\n\n${"A line of the note.\n\n".repeat(200)}`;
  await p.getByTestId("assets-import-input").setInputFiles({ name: "long.md", mimeType: "text/markdown", buffer: Buffer.from(LONG) });
  await expect.poll(() => p.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.hash === h).map((e) => [e.pixelW, e.pixelH])[0]), hashOf(LONG))).toEqual([1200, 8000]);
  // Two versions alike in length and start (a size changed back) each get a card of their own height (the second took the first's).
  const sized = (px: number) => `<p><span style="font-size: ${px}px;">${"Words that wrap when they are big. ".repeat(6)}</span></p>\n`;
  await p.getByTestId("assets-import-input").setInputFiles([{ name: "big.md", mimeType: "text/markdown", buffer: Buffer.from(sized(66)) }, { name: "small.md", mimeType: "text/markdown", buffer: Buffer.from(sized(16)) }]);
  const tall = (h: string) => p.evaluate((x) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === x)?.pixelH), h);
  await expect.poll(() => tall(hashOf(sized(16)))).toBe(900);
  expect(await tall(hashOf(sized(66)))).toBeGreaterThan(900);
  // A long note fades out into its own paper: dark on the dark look (it faded to white).
  await expect.poll(() => read(hashOf(LONG), "bottom"), { timeout: 10_000 }).toBeGreaterThanOrEqual(0);
  expect(await read(hashOf(LONG), "bottom")).toBeLessThan(80);
});

test("a note on a canvas opens in the note panel (a double-click, or Edit note): the same editor, saved in place, the card follows, renamed, undo never returns an old version", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  const NOTE = `# On the canvas\n\nFirst words.\n\n## Part two\n\n${"More of the page.\n\n".repeat(30)}`; // (long enough to cover the middle of the view, where it is pressed)
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "pic.png", mimeType: "image/png", buffer: makePng(60, 40, () => [200, 60, 40, 255]) });
  await p.getByTestId("assets-import-input").setInputFiles({ name: "board note.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) });
  await card(p, hashOf(NOTE)).click();
  await p.getByTestId("asset-place").click();
  await command(p, "go.canvas");
  const placed = () => p.evaluate(() => (window.__canvastDebug.objects() as unknown as Array<{ assetId?: string }>).map((o) => o.assetId));
  await expect.poll(placed).toEqual([hashOf(NOTE)]);
  // A double-click on its card opens the panel, with the note in the notes editor.
  const box = (await p.locator("canvas").first().boundingBox())!;
  await p.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  const panel = p.getByTestId("note-panel");
  // Layers (ADR 0096): the bars that follow the selection (its chips, the Actions bar by it, the text format bar by the words) are drawn
  // under the panels and the edge bars, never over the note's panel.
  const z = await p.evaluate(() => {
    const zOf = (el: Element | null): number => Number(el ? getComputedStyle(el).zIndex : NaN);
    const probe = (cls: string): number => {
      const el = document.createElement("div");
      el.className = cls;
      document.getElementById("canvas-host")!.append(el);
      const n = zOf(el);
      el.remove();
      return n;
    };
    return { near: probe("props-near"), following: probe("ctx-wrap is-following"), words: probe("toolbar text-format is-near"), float: zOf(document.getElementById("dock-float")), toolbar: zOf(document.getElementById("toolbar")) };
  });
  for (const bar of [z.near, z.following, z.words]) {
    expect(bar).toBeLessThan(z.float);
    expect(bar).toBeLessThan(z.toolbar);
  }
  await expect(heading(p, 1, panel)).toHaveText(/^(# )?On the canvas$/); // (its mark shows while the cursor is on it, as Firefox puts it)
  // A dock panel like the others: as wide as its place in the dock whatever it holds, its header the same as theirs.
  const widths = () => panel.evaluate((el) => [Math.round(el.getBoundingClientRect().width), Math.round(el.closest(".dock-item")!.getBoundingClientRect().width)]);
  await expect.poll(async () => { const [a, b] = await widths(); return a === b; }).toBe(true);
  expect(await panel.evaluate((el) => el.classList.contains("layers-panel"))).toBe(true);
  // An editor never folds (a press on its header is no fold), and the panels' header rules stay out of the note's headings (a ## heading is larger than the words).
  await panel.locator(".panel-head h2").click();
  await expect(heading(p, 1, panel)).toBeVisible();
  const size = (l: Locator) => l.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(await size(heading(p, 2, panel).locator(".me-t-h2").first())).toBeGreaterThan(await size(words(p, panel)));
  await endOf(p, words(p, panel));
  await p.keyboard.type(" More words.");
  await p.keyboard.press("Control+s");
  await expect(p.getByTestId("assets-status").or(p.locator(".notice")).first()).toBeAttached();
  // Saved: the card on the canvas is the new version (its item followed it).
  await expect.poll(placed).not.toEqual([hashOf(NOTE)]);
  // The library chooser works in the panel (nothing over it takes the clicks): a picture of the library goes in.
  await tool(panel, "blocks", "picture");
  await p.locator(".lib-pick.is-centred").getByRole("button", { name: "pic.png" }).click();
  await expect.poll(() => text(p)).toMatch(/!\[pic\.png\]\([^)]*pic\.png\)/);
  await p.keyboard.press("Control+s");
  await expect(p.getByTestId("choose-dialog")).toBeHidden();
  await panel.locator("[data-close]").click();
  await expect(panel).toBeHidden();
  // Edit note, in the Actions bar of the selected card, opens it too.
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await p.locator('[data-ctx="editnote"]').filter({ visible: true }).click();
  await expect(words(p, p.getByTestId("note-panel"))).toContainText("More words.");
  // The canvas stays usable while the panel is open (it is a panel, not a dialog): the canvas takes a click beside it.
  await p.mouse.click(box.x + 20, box.y + box.height - 20);
  await expect(p.getByTestId("note-panel")).toBeVisible();
  // Renamed from the panel's header with the library's dialog: the extension stays as it was.
  await p.getByTestId("note-panel").locator("[data-rename]").click();
  await expect(p.locator('[data-rn="ext-fixed"]')).toHaveText(".md");
  // A paste into a field (or a dialog) is the field's: a copied file on the clipboard is not also imported and placed. (Chromium only: Firefox does not let a test make a paste with its data.)
  if (test.info().project.name !== "firefox") {
    await p.locator('[data-rn="one"]').evaluate((el, bytes) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(bytes)], "pasted.png", { type: "image/png" }));
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, [...makePng(30, 20, () => [20, 160, 60, 255])]);
    await p.waitForTimeout(1000); // (a wrong import would place it by now)
    expect(await placed()).toHaveLength(1);
  }
  await p.locator('[data-rn="one"]').fill("plan");
  await p.getByTestId("rename-ok").click();
  await expect(p.getByTestId("note-panel").locator(".panel-head h2")).toHaveText("plan.md");
  // Floating, it sizes from every side and corner: its left edge widens it leftward, its top-left corner both ways (its place follows).
  const dockBox = () => p.locator('.dock-item[data-dock="note"]').boundingBox().then((b) => b!);
  const b0 = await dockBox();
  const edgeAt = async (edge: string) => (await p.locator(`.dock-item[data-dock="note"] > .resize-edge[data-edge="${edge}"]`).boundingBox())!;
  const w = await edgeAt("w");
  await p.mouse.move(w.x + w.width / 2, w.y + w.height / 2);
  await p.mouse.down();
  await p.mouse.move(w.x + w.width / 2 - 60, w.y + w.height / 2, { steps: 4 });
  await p.mouse.up();
  const b1 = await dockBox();
  expect([Math.round(b1.width - b0.width), Math.round(b0.x - b1.x)], "60 px wider, to the left").toEqual([60, 60]);
  const nw = await edgeAt("nw");
  await p.mouse.move(nw.x + nw.width / 2, nw.y + nw.height / 2);
  await p.mouse.down();
  await p.mouse.move(nw.x + nw.width / 2 + 30, nw.y + nw.height / 2 + 40, { steps: 4 });
  await p.mouse.up();
  const b2 = await dockBox();
  expect([Math.round(b1.width - b2.width), Math.round(b1.height - b2.height), Math.round(b2.y - b1.y)], "the corner: narrower, lower, its top moved").toEqual([30, 40, 40]);
  // Its header's Properties: the library's details of this note at its right (its name, no preview: the note is open beside it); again, gone.
  const details = p.getByTestId("note-panel").getByTestId("file-panel-details");
  await p.getByTestId("note-panel").locator("[data-details]").click();
  await expect(details.getByTestId("asset-favorite")).toBeVisible();
  await expect(details.getByTestId("asset-preview")).toBeHidden();
  // (beside the note, which keeps its room: the details are a share of the panel, never as wide as their longest line)
  const noteBox = (await p.getByTestId("note-panel").locator(".viewer-note").boundingBox())!, sideBox = (await details.boundingBox())!;
  expect(noteBox.width, "the note keeps most of the panel").toBeGreaterThan(sideBox.width);
  await p.getByTestId("note-panel").locator("[data-details]").click();
  await expect(details).toBeHidden();
  // Ctrl+= and Ctrl with the wheel zoom the note's text, never the page; Ctrl+0 back. (Real keys: the browser would act on them.)
  const zoomOf = () => p.getByTestId("note-panel").locator(".viewer-note").evaluate((el) => (el as HTMLElement).style.getPropertyValue("--note-zoom"));
  await words(p, p.getByTestId("note-panel")).click();
  const kept = await p.evaluate(() => { const seen: boolean[] = []; window.addEventListener("keydown", (e) => void (!/^(Control|Shift|Alt|Meta)$/.test(e.key) && setTimeout(() => seen.push(e.defaultPrevented))), true); (window as unknown as { seenKeys: boolean[] }).seenKeys = seen; return true; });
  expect(kept).toBe(true);
  await p.keyboard.press("Control+=");
  await expect.poll(zoomOf).toBe("1.25");
  const wheelKept = p.evaluate(() => new Promise<boolean>((done) => window.addEventListener("wheel", (e) => setTimeout(() => done(e.defaultPrevented)), { once: true, capture: true })));
  await p.keyboard.down("Control");
  await p.mouse.wheel(0, 100);
  await p.keyboard.up("Control");
  expect(await wheelKept, "Ctrl with the wheel never zooms the page").toBe(true);
  await expect.poll(zoomOf).toBe("1");
  await p.keyboard.press("Control+0");
  expect(await p.evaluate(() => (window as unknown as { seenKeys: boolean[] }).seenKeys.every(Boolean)), "the zoom keys are kept from the browser").toBe(true);
  // The saves are no steps of the canvas's undo: Undo takes back the placing (never back to the old version), Redo places the saved note.
  const saved = await placed();
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); // (the keys go to the canvas, not the editor)
  await p.mouse.click(5, 450); // (a press outside the note)
  await p.keyboard.press("Control+z");
  await expect.poll(placed).toEqual([]);
  await p.keyboard.press("Control+Shift+z");
  await expect.poll(placed).toEqual(saved);
});

test("a note's card lays its page out at its own size: a side handle flows the words, an even corner zooms, Part keeps the height set, Whole note follows the note at once", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  type Card = { assetId: string; w: number; h: number; pixelW: number; pixelH: number; page?: true };
  const cardNow = () => p.evaluate(() => window.__canvastDebug.objects()[0] as unknown as Card);
  const NOTE = `# Flowing\n\n${"Words that wrap at the width of the page they are laid out on. ".repeat(30)}\n`;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "flow.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) });
  await card(p, hashOf(NOTE)).click();
  await p.getByTestId("asset-place").click();
  await command(p, "go.canvas");
  // Whole note, the default: as tall as the note, never stretched.
  await expect.poll(async () => (await cardNow())?.page).toBe(true); // (placed a moment later)
  const unstretched = (c: Card): void => expect(Math.abs(c.w / c.h / (c.pixelW / c.pixelH) - 1)).toBeLessThan(0.02);
  const c0 = await cardNow();
  unstretched(c0);
  const box = (await p.locator("canvas").first().boundingBox())!;
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const frame = async () => (await p.evaluate(() => window.__canvastDebug.selectionFrame()))!.corners;
  const drag = async (from: readonly number[], dx: number, dy: number): Promise<void> => {
    await p.mouse.move(from[0]!, from[1]!);
    await p.mouse.down();
    await p.mouse.move(from[0]! + dx, from[1]! + dy, { steps: 6 });
    await p.mouse.up();
  };
  // The right handle: a wider page, the words as big, fewer lines (Whole note: a shorter card).
  let c = await frame();
  await drag([c[1]![0], (c[1]![1] + c[2]![1]) / 2], 120, 0);
  await expect.poll(async () => (await cardNow()).pixelH).toBeLessThan(c0.pixelH);
  const c1 = await cardNow();
  expect(c1.pixelW).toBeGreaterThan(c0.pixelW);
  unstretched(c1);
  expect(Math.abs(c1.w / c1.pixelW / (c0.w / c0.pixelW) - 1), "the words keep their size").toBeLessThan(0.02);
  // A corner with Shift (even): the card zooms, its page as it was.
  c = await frame();
  await p.keyboard.down("Shift");
  await drag(c[2]!, 40, 40);
  await p.keyboard.up("Shift");
  await expect.poll(async () => (await cardNow()).w).toBeGreaterThan(c1.w);
  expect((await cardNow()).pixelW).toBe(c1.pixelW);
  // Part: the bottom handle sets the height, and it stays.
  await p.getByTestId("view-settings").click();
  await p.getByRole("tablist", { name: "Settings" }).getByRole("tab", { name: "Notes", exact: true }).click();
  await p.locator('[data-row="notes.cardShows"] select').selectOption("part");
  await command(p, "go.canvas");
  c = await frame();
  const before = await cardNow();
  await drag([(c[2]![0] + c[3]![0]) / 2, c[2]![1]], 0, -60);
  await expect.poll(async () => (await cardNow()).pixelH).toBeLessThan(before.pixelH);
  const cut = await cardNow();
  unstretched(cut);
  await p.waitForTimeout(400);
  expect((await cardNow()).pixelH, "not fitted again").toBe(cut.pixelH);
  // Back to Whole note: the existing card is the whole note again at once.
  await p.getByTestId("view-settings").click();
  await p.getByRole("tablist", { name: "Settings" }).getByRole("tab", { name: "Notes", exact: true }).click();
  await p.locator('[data-row="notes.cardShows"] select').selectOption("whole");
  await command(p, "go.canvas");
  await expect.poll(async () => (await cardNow()).pixelH).toBe(before.pixelH);
  // Saved longer: it follows the new version, as wide as it was, taller.
  await p.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  const panel = p.getByTestId("note-panel");
  await page(p, panel).click();
  await p.keyboard.press("Control+End");
  for (let i = 0; i < 6; i++) await p.keyboard.press("Enter"), await p.keyboard.press("Enter"), await p.keyboard.type("More.");
  await p.keyboard.press("Control+s");
  await expect.poll(async () => (await cardNow()).assetId).not.toBe(hashOf(NOTE));
  await expect.poll(async () => (await cardNow()).pixelH).toBeGreaterThan(before.pixelH);
  expect((await cardNow()).pixelW).toBe(before.pixelW);
  expect(app.consoleErrors).toEqual([]);
});

test("the note keeps what is done at it: Undo and Redo with the focus off its words are the note's, not the canvas's; nothing typed while it saves is lost", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  const NOTE = `# Keys\n\n${"Words on the page.\n\n".repeat(25)}`;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "keys.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) });
  await card(p, hashOf(NOTE)).click();
  await p.getByTestId("asset-place").click();
  await command(p, "go.canvas");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
  const left = () => p.evaluate(async () => { const d = window.__canvastDebug; const o = d.objects()[0]; return o ? d.objectScreen(o.id)!.box.minX : null; });
  // A step on the canvas (the card moved), then the note open beside it.
  const b0 = await p.evaluate(() => { const d = window.__canvastDebug; return d.objectScreen(d.objects()[0]!.id)!.box; });
  await p.mouse.click((b0.minX + b0.maxX) / 2, (b0.minY + b0.maxY) / 2);
  await p.keyboard.press("ArrowRight");
  await expect.poll(left).not.toBe(b0.minX);
  const moved = await left();
  const b1 = await p.evaluate(() => { const d = window.__canvastDebug; return d.objectScreen(d.objects()[0]!.id)!.box; });
  await p.mouse.dblclick((b1.minX + b1.maxX) / 2, (b1.minY + b1.maxY) / 2);
  const panel = p.getByTestId("note-panel");
  await expect(heading(p, 1, panel)).toHaveText("Keys");
  // Typed, then the panel's header pressed: Undo and Redo are the note's.
  await endOf(p, heading(p, 1, panel));
  await p.keyboard.type("!");
  await expect.poll(() => text(p)).toMatch(/^# Keys!/);
  await panel.locator(".panel-head h2").click();
  await p.keyboard.press("Control+z");
  await expect.poll(() => text(p)).toMatch(/^# Keys\n/);
  expect(await left()).toBe(moved);
  await p.keyboard.press("Control+Shift+z");
  await expect.poll(() => text(p)).toMatch(/^# Keys!/);
  expect(await left()).toBe(moved);
  // A press outside: the canvas's keys are the canvas's again.
  await p.mouse.click(5, 450);
  await p.keyboard.press("Control+z");
  await expect.poll(left).not.toBe(moved);
  await p.keyboard.press("Control+Shift+z");
  // Typed while it is being saved: still a change, so leaving asks.
  await endOf(p, heading(p, 1, panel));
  await p.keyboard.press("Control+s");
  await p.keyboard.type("more");
  await expect(heading(p, 1, panel)).toContainText("more");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.some((e) => e.name === "keys.md" && e.hash !== "")))).toBe(true);
  await p.waitForTimeout(600); // (the save has ended)
  await panel.locator("[data-close]").click();
  const ask = p.getByTestId("choose-dialog");
  await expect(ask).toContainText("has changes that are not saved");
  await ask.getByLabel("Save them").check();
  await ask.getByRole("button", { name: "Go on" }).click();
  await expect(panel).toBeHidden();
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.name === "keys.md").length))).toBe(1);
});

test("live, source and preview: a file is kept exactly as written; source shows its marks, preview draws its page and ticks its tasks; Ctrl+4, 5 and 6 switch", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  const SAME = "# Same\n\nfirst line\nsecond line\n\n==marked== and <kbd>Ctrl</kbd>\n\n> [!note] Title\n> body\n\n```c++ x\nint a;\n\n  int b;\n```\n\n````md\n```x\ny\n```\n````\n\n| a | b |\n| :--- | ---: |\n| *i* **b** | 2 |\n\n[[Foo (bar)]] and [x](obsidian://open?f=1)\n\n- [ ] to do\n";
  const FIXED = "T\n===\n\n* star   list\n\n2 * 3 * 4 ![c](cat%20(2).png)\n\n![[cat (2).png]]\n\n1. a\n\n   para\n\n| a |\n|:--|\n| 1 | 2 |\n";
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "cat (2).png", mimeType: "image/png", buffer: CAT },
    { name: "same.md", mimeType: "text/markdown", buffer: Buffer.from(SAME) },
    { name: "fixed.md", mimeType: "text/markdown", buffer: Buffer.from(FIXED) },
  ]);
  const close = async (): Promise<void> => {
    await p.getByTestId("slide-view").locator('[data-act="close"]').click();
    await expect(p.getByTestId("slide-view")).toBeHidden();
  };
  await card(p, hashOf(FIXED)).dblclick();
  await expect(heading(p)).toHaveText("T");
  await expect.poll(() => shows(p)).toEqual([true, true]); // (a name with brackets, an embed)
  // Nothing edited: as the file has it. One word edited: only that changes.
  expect(await text(p)).toBe(FIXED);
  await heading(p).click();
  await p.keyboard.press("End");
  await p.keyboard.type("!");
  await expect.poll(() => text(p)).toBe(FIXED.replace("T\n===", "T!\n==="));
  await p.keyboard.press("Control+s");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === "fixed.md")?.hash))).not.toBe(hashOf(FIXED));
  await close();
  await card(p, hashOf(SAME)).dblclick();
  await expect(heading(p)).toHaveText("Same");
  expect(await text(p)).toBe(SAME);
  // Source: the marks as written, in the editor's code font.
  await tool(note(p), "modes", "source");
  await expect(note(p).locator('[data-me="modes"]')).toHaveAttribute("aria-label", /: Source$/i);
  await expect(page(p).locator(".cm-line").first()).toHaveText("# Same");
  // Preview: the page drawn, the formats unavailable; a task's box ticks it in the text.
  await tool(note(p), "modes", "preview");
  const preview = note(p).locator(".me-preview");
  await expect(preview.locator("h1")).toHaveText("Same");
  await expect(preview.locator("table th")).toHaveText(["a", "b"]);
  await expect(preview.locator("mark")).toHaveText("marked");
  await expect(note(p).locator('[data-me="bold"]')).toBeDisabled();
  await preview.locator("input[data-task]").click();
  await expect.poll(() => text(p)).toBe(SAME.replace("- [ ] to do", "- [x] to do"));
  // Ctrl+4 back to live, Ctrl+6 to preview again.
  await p.keyboard.press("Control+4");
  await expect(note(p).locator('[data-me="modes"]')).toHaveAttribute("aria-label", /: Live/i);
  await expect(preview).toBeHidden();
  await p.keyboard.press("Control+6");
  await expect(preview).toBeVisible();
  // Ctrl+E: preview and live editing, one then the other; Ctrl+Shift+E: the source and back (keys the person may rebind: Settings > Shortcuts).
  const pressed = (m: string) => expect(note(p).locator('[data-me="modes"]')).toHaveAttribute("aria-label", new RegExp(`: ${m}$`, "i"));
  await p.keyboard.press("Control+e");
  await pressed("live");
  await p.keyboard.press("Control+e");
  await pressed("preview");
  await p.keyboard.press("Control+e");
  await pressed("live");
  await p.keyboard.press("Control+Shift+E");
  await pressed("source");
  await p.keyboard.press("Control+Shift+E");
  await pressed("live");
  await p.getByTestId("slide-view").locator('[data-act="close"]').click();
  await p.getByTestId("choose-dialog").getByLabel("Don't save").check();
  await p.getByTestId("choose-dialog").getByRole("button", { name: "Go on" }).click();
  await expect(p.getByTestId("slide-view")).toBeHidden();
});

test("a note copied from another notes app: its source, or the page it drew, shows its pictures; its properties join the note's at the save", async ({ app }) => {
  test.skip(test.info().project.name === "firefox", "Firefox does not let a test make a paste with its data");
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  const SOURCE = "---\ntitle: Sample\nstatus: new\ntags:\n  - alpha\n---\n# Sample\n\n| One | Two |\n| --- | --- |\n| ![[Mix (RGB) One.png]] | text |\n";
  const DRAWN = '<pre class="frontmatter language-yaml"><code class="language-yaml"><span class="token key">kind</span>: drawn\n<span class="token key">tags</span>:\n  - beta\n</code></pre><h1>Sample</h1><table><tbody><tr><td><span alt="Mix (RGB) One.png" src="Mix (RGB) One.png" class="internal-embed">Mix (RGB) One.png</span></td><td><img src="app://0abc/some/where/Mix%20(RGB)%20One.png?123"></td></tr></tbody></table>';
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([{ name: "Mix (RGB) One.png", mimeType: "image/png", buffer: CAT }, { name: "to.md", mimeType: "text/markdown", buffer: Buffer.from("---\nstatus: mine\ntags:\n  - own\n---\n# To\n") }]);
  await p.locator('[data-testid="asset-card"][data-name="to.md"]').dblclick();
  await expect(heading(p)).toBeVisible();
  const atEnd = async (): Promise<void> => {
    await heading(p).click(); // (the note's words, not its middle: once tables are pasted, a press there edits a cell)
    await p.keyboard.press("Control+End");
  };
  await atEnd();
  await paste(p, SOURCE, DRAWN);
  await expect.poll(() => text(p)).toContain("| ![[Mix (RGB) One.png]] | text |");
  expect(await text(p), "its properties are no words of the note").not.toContain("status: new");
  // No source with it (a notes app's reading view): the page it drew, read as Markdown.
  await atEnd();
  await paste(p, "Sample\nOne Two", DRAWN);
  await expect.poll(async () => (await text(p)).match(/!\[\[Mix \(RGB\) One\.png\]\]/g)?.length).toBe(3); // (a name with brackets, written whole)
  expect(await text(p)).not.toContain("kind: drawn");
  await heading(p).click(); // (the cursor off the tables: they are drawn, their pictures shown)
  await expect.poll(() => page(p).locator(".me-table img").evaluateAll((l) => l.map((i) => (i as HTMLImageElement).naturalWidth > 0))).toEqual([true, true, true]);
  // The save: what the note says stays, what it did not say is added, tags join; the library reads them from the file.
  await p.keyboard.press("Control+s");
  const entry = () => p.evaluate(async () => (await window.__canvastDebug.assetListing()).entries.find((x) => x.name === "to.md")!);
  await expect.poll(async () => (await entry()).fields?.find((f) => f.key === "kind")?.value).toBe("drawn");
  const e = await entry();
  const field = (k: string) => e.fields?.find((f) => f.key === k)?.value;
  expect(field("status")).toBe("mine");
  expect(field("title")).toBe("Sample");
  for (const t of ["own", "alpha", "beta"]) expect(e.tags).toContain(t);
  // Undone, what was pasted leaves its properties out of the next save.
  await atEnd();
  await paste(p, "---\nundone: yes\n---\nWords pasted and undone\n");
  await expect.poll(() => text(p)).toContain("Words pasted and undone");
  await p.keyboard.press("Control+z");
  await expect.poll(() => text(p)).not.toContain("Words pasted and undone");
  await p.keyboard.type(" more");
  await p.keyboard.press("Control+s");
  await expect.poll(async () => (await entry()).hash).not.toBe(e.hash);
  await expect.poll(async () => (await entry()).fields?.find((f) => f.key === "status")?.value).toBe("mine");
  expect((await entry()).fields?.find((f) => f.key === "undone")).toBeUndefined();
});

test("copying the whole note takes its words, and its properties as the file's YAML once Settings say so; a part is copied as it is written; Copy in the library too", async ({ app, browserName }) => {
  test.skip(browserName === "firefox", "Firefox does not let a test give a copy its data, or read the clipboard");
  const p = app.page;
  const FILE = '---\ntitle: "Sample"\ncast:\n  - "Smith, John"\n---\n# Words\n\nMore **words**\n\n- one\n- two\n';
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "c.md", mimeType: "text/markdown", buffer: Buffer.from(FILE) });
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await p.locator('[data-testid="asset-card"][data-name="c.md"]').click({ button: "right" });
  await p.getByRole("menu", { name: "Library actions" }).getByRole("menuitem", { name: "Copy", exact: true }).click();
  await expect.poll(() => p.evaluate(() => navigator.clipboard.readText())).toBe(FILE);
  await p.locator('[data-testid="asset-card"][data-name="c.md"]').dblclick();
  await expect(heading(p)).toBeVisible();
  await heading(p).click();
  const copyAll = async (): Promise<string> => {
    await p.keyboard.press("Control+a");
    await p.evaluate(() => navigator.clipboard.writeText(""));
    await p.keyboard.press("Control+c");
    return p.evaluate(() => navigator.clipboard.readText());
  };
  // Off at first: the words only, never the properties by accident.
  await expect.poll(copyAll).toBe(FILE.slice(FILE.indexOf("# Words")));
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.copyProperties", true));
  await expect.poll(copyAll).toBe(FILE);
  // A part: as written, a heading with its mark, list items with theirs.
  await heading(p).click();
  await p.keyboard.press("Home");
  await p.keyboard.press("Shift+End");
  await p.keyboard.press("Control+c");
  await expect.poll(() => p.evaluate(() => navigator.clipboard.readText())).toBe("# Words");
  await page(p).click();
  await p.keyboard.press("Control+End");
  await p.keyboard.press("Shift+ArrowUp");
  await p.keyboard.press("Shift+ArrowUp");
  await p.keyboard.press("Shift+Home");
  await p.keyboard.press("Control+c");
  await expect.poll(() => p.evaluate(() => navigator.clipboard.readText())).toBe("- one\n- two\n");
});

test("a note's created and modified are automatic: a save writes them, under the names and in the format of the settings, and the panel does not edit them", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.autoDates", true));
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (Name from title, on by default: at the end)
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "d.md", mimeType: "text/markdown", buffer: Buffer.from("---\ncreated: 2000-01-02T03:04\nmodified: 2000-01-02T03:04\n---\n# Dated\n") });
  await p.locator('[data-testid="asset-card"][data-name="d.md"]').dblclick();
  await expect(heading(p)).toBeVisible();
  const saved = () => p.evaluate(async () => (await window.__canvastDebug.assetListing()).entries.find((x) => x.name === "d.md")!.fields ?? []);
  await endOf(p, heading(p));
  await p.keyboard.type("x");
  await p.keyboard.press("Control+s");
  await expect.poll(async () => (await saved()).find((f) => f.key === "modified")?.value).toMatch(/^20[2-9]\d-\d\d-\d\dT\d\d:\d\d$/);
  expect((await saved()).find((f) => f.key === "created")?.value, "created stays").toBe("2000-01-02T03:04");
  // In the panel: read only, no remove.
  await expect(p.getByLabel("Value of modified")).toHaveAttribute("readonly");
  await expect(p.getByRole("button", { name: "Remove the property modified" })).toHaveCount(0);
  // Their own names and format: a note with none shows them, and has them after a save.
  await p.evaluate(() => {
    const d = window.__canvastDebug;
    d.setSetting("notes.createdKey", "created-on");
    d.setSetting("notes.modifiedKey", "updated");
    d.setSetting("notes.dateFormat", "DD/MM/YYYY [at] HH:mm");
  });
  await expect(p.getByLabel("Value of updated")).toHaveAttribute("placeholder", "Set at the next save");
  await endOf(p, heading(p));
  await p.keyboard.type("y");
  await p.keyboard.press("Control+s");
  await expect.poll(async () => (await saved()).find((f) => f.key === "updated")?.value).toMatch(/^\d\d\/\d\d\/20[2-9]\d at \d\d:\d\d$/);
  await expect.poll(async () => (await saved()).find((f) => f.key === "created-on")?.value).toMatch(/^\d\d\/\d\d\/20[2-9]\d at /);
  expect(await text(p)).toContain("# Dated");
  // The title follows the first heading, read only.
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.titleFrom", "h1"));
  await expect(p.getByLabel("Value of title")).toHaveAttribute("readonly");
  await endOf(p, heading(p));
  await p.keyboard.type(": z");
  await p.keyboard.press("Control+s");
  await expect.poll(async () => (await saved()).find((f) => f.key === "title")?.value).toBe("Datedxy: z");
  // Name from title off: a save keeps the file's name. On: the next save names it by its title, as written but for what a file or a link cannot hold.
  const named = () => p.evaluate(async () => (await window.__canvastDebug.assetListing()).entries.map((e) => e.name));
  expect(await named()).toEqual(["d.md"]);
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", true));
  expect(await named(), "turned on: nothing until a save").toEqual(["d.md"]);
  await endOf(p, heading(p));
  await p.keyboard.type("!");
  await p.keyboard.press("Control+s");
  await expect.poll(named).toEqual(["Datedxy- z!.md"]);
  expect(await text(p), "the words stay as written").toContain("Datedxy: z!");
});

test("Copy, by kind of file: words of notes, joined when several; only a name where that is all there can be; a note card on a canvas is its note, and pastes back as the card", async ({ app, browserName }) => {
  test.skip(browserName === "firefox", "Firefox does not let a test read the clipboard");
  const p = app.page;
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await command(p, "go.library");
  const FILE = "---\nstatus: new\n---\n# One\n";
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "one.md", mimeType: "text/markdown", buffer: Buffer.from(FILE) },
    { name: "two.txt", mimeType: "text/plain", buffer: Buffer.from("Two words") },
    { name: "four.zip", mimeType: "application/zip", buffer: Buffer.from("PK") },
  ]);
  const card = (n: string) => p.locator(`[data-testid="asset-card"][data-name="${n}"]`);
  await expect(card("four.zip")).toBeAttached();
  const clip = () => p.evaluate(() => navigator.clipboard.readText());
  const copy = async (n: string) => {
    await p.evaluate(() => navigator.clipboard.writeText(""));
    await card(n).click();
    await p.keyboard.press("Control+c");
  };
  await copy("one.md");
  await expect.poll(clip).toBe(FILE);
  await copy("two.txt");
  await expect.poll(clip).toBe("Two words");
  await copy("four.zip");
  await expect.poll(clip).toBe("four.zip");
  await p.evaluate(() => navigator.clipboard.writeText(""));
  await card("one.md").click();
  await card("two.txt").click({ modifiers: ["Control"] });
  await p.keyboard.press("Control+c");
  await expect.poll(clip).toContain("# One");
  expect(await clip()).toContain("Two words");
  // On a canvas.
  await card("one.md").click();
  await p.getByTestId("asset-place").click();
  await command(p, "go.canvas");
  const objects = () => p.evaluate(() => window.__canvastDebug.objects().length);
  await expect.poll(objects).toBe(1);
  await p.keyboard.press("Control+a");
  await p.evaluate(() => navigator.clipboard.writeText(""));
  await p.keyboard.press("Control+c");
  await expect.poll(clip).toBe(FILE);
  await p.keyboard.press("Control+v");
  await expect.poll(objects).toBe(2);
});

test("Cards show properties: a card shows the note's chosen properties, at once", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "b.md", mimeType: "text/markdown", buffer: Buffer.from("---\nstatus: done\n---\n# Words\n") });
  await p.locator('[data-testid="asset-card"][data-name="b.md"]').click();
  await p.getByTestId("asset-place").click();
  await command(p, "go.canvas");
  const tall = () => p.evaluate(() => (window.__canvastDebug.objects().at(-1) as unknown as { pixelH: number }).pixelH);
  await expect.poll(tall).toBeGreaterThan(0);
  await p.waitForTimeout(400);
  const plain = await tall();
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.cardProps", "Status, nothing"));
  await expect.poll(tall, "the label takes a line of the page").toBeGreaterThan(plain);
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.cardProps", ""));
  await expect.poll(tall).toBe(plain);
  // A property only the library has (not written into the file): the card shows it too, as soon as it changes.
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.cardProps", "reviewer"));
  await p.waitForTimeout(400);
  expect(await tall(), "nothing to show yet").toBe(plain);
  await command(p, "go.library");
  await p.locator('[data-testid="asset-card"][data-name="b.md"]').click();
  await p.getByTestId("asset-field-add").click();
  await p.locator(".field-key").last().fill("reviewer");
  await p.locator(".field-value").last().fill("Ana");
  await p.locator(".field-value").last().blur();
  await command(p, "go.canvas");
  await expect.poll(tall, "its label takes a line of the page").toBeGreaterThan(plain);
});

test("Settings > Notes: Save on close saves without asking; Notes open in sets the mode; the / menu offers blocks at a line's start, never inside a word", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  await p.getByTestId("view-settings").click();
  await p.getByRole("tablist", { name: "Settings" }).getByRole("tab", { name: "Notes", exact: true }).click();
  await p.locator('[data-set="notes.saveOnClose"]').click({ force: true });
  await p.locator('[data-row="notes.editorMode"] select').selectOption("source");
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "keep.md", mimeType: "text/markdown", buffer: Buffer.from("# Keep\n\nWords.\n") });
  await p.locator('[data-testid="asset-card"][data-name="keep.md"]').dblclick();
  await expect(note(p).locator('[data-me="modes"]')).toHaveAttribute("aria-label", /: Source$/i);
  await expect(page(p).locator(".cm-line").first()).toHaveText("# Keep");
  // The / menu: at a line's start it offers blocks; inside a word it stays away.
  await page(p).click();
  await p.keyboard.press("Control+End");
  await p.keyboard.type("/Head");
  await choice(p, "Heading 2").click();
  await p.keyboard.type("and/or");
  await p.waitForTimeout(300);
  await expect(p.locator(".cm-tooltip-autocomplete")).toHaveCount(0);
  await expect.poll(() => text(p)).toBe("# Keep\n\nWords.\n## and/or");
  // Note styles: Rainbow headings and H1's size, in the editor at once (H2 a step smaller than H1).
  await p.evaluate(() => { window.__canvastDebug.setSetting("notes.style.headingColours", "rainbow"); window.__canvastDebug.setSetting("notes.style.h1Size", 2.4); });
  await expect(page(p).locator(".me-t-h1:not(.me-t-mark)").last()).toHaveCSS("color", "rgb(229, 72, 77)"); // (its words: the # keeps the marks' colour)
  const sizes = await page(p).evaluate(() => [".me-t-h1", ".me-t-h2"].map((s) => parseFloat(getComputedStyle(document.querySelector(s)!).fontSize)));
  expect(sizes[0]).toBeGreaterThan(sizes[1]!);
  // Closed with a change: saved, nothing asked.
  await p.getByTestId("slide-view").locator('[data-act="close"]').click();
  await expect(p.getByTestId("slide-view")).toBeHidden();
  await expect(p.getByTestId("choose-dialog")).toHaveCount(0);
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === "keep.md")?.hash))).not.toBe(hashOf("# Keep\n\nWords.\n"));
});

test("the Note tool (M) makes a note file in the Notes folder, places its card and opens it; Make note files turns a text on a card into one", async ({ app }) => {
  const p = app.page;
  const objs = () => p.evaluate(() => window.__canvastDebug.objects() as unknown as Array<{ id: string; kind: string; assetId?: string; z: number }>);
  // Its name is the pattern of Settings > Notes > New note name.
  await p.getByTestId("view-settings").click();
  await p.getByRole("tablist", { name: "Settings" }).getByRole("tab", { name: "Notes", exact: true }).click();
  await p.locator('[data-row="notes.name"] input').fill("Idea {yyyy}");
  await p.locator('[data-row="notes.name"] input').press("Tab");
  await command(p, "go.canvas");
  await p.keyboard.press("m");
  await p.mouse.click(420, 260);
  const panel = p.getByTestId("note-panel");
  await expect(heading(p, 1, panel)).toHaveText(/^(# )?Idea \d{4}$/); // (opened to write in: its line may show its mark)
  await expect(panel.locator(".panel-head h2")).toHaveText(/^Idea \d{4}\.md$/);
  await expect.poll(async () => (await objs()).map((o) => o.kind)).toEqual(["image"]);
  // The tool is Select again: a second click makes no second note by accident
  expect(await p.evaluate(() => window.__canvastDebug.tool())).toBe("select");
  // A text on a card (made before notes were files) becomes a note: the same place and stacking, its words in the file.
  await panel.locator("[data-close]").click();
  await p.keyboard.press("t");
  await p.mouse.click(420, 520);
  await p.keyboard.type("Buy paper");
  await p.keyboard.press("Escape");
  await p.keyboard.press("v");
  const made0 = (await objs()).find((o) => o.kind === "text")!;
  const tb = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), made0.id))!.box;
  await p.mouse.click(Math.round((tb.minX + tb.maxX) / 2), Math.round((tb.minY + tb.maxY) / 2));
  await p.getByRole("button", { name: "Paragraph and box options" }).click();
  await p.locator('.colour-pop [data-card="#ffe58a"]').click();
  await p.keyboard.press("Escape");
  await p.locator('[data-ctx="makenote"]').filter({ visible: true }).click();
  await expect.poll(async () => (await objs()).find((o) => o.id === made0.id)?.kind).toBe("image");
  const made = (await objs()).find((o) => o.id === made0.id)!;
  expect(made.z).toBe(made0.z);
  // Both are in the Notes folder of the library; the converted one is named by its words.
  await command(p, "go.library");
  await p.getByTestId("assets-side").getByRole("button", { name: /^Notes/ }).click();
  await expect(p.getByTestId("asset-card")).toHaveCount(2);
  await expect(card(p, made.assetId!)).toContainText("Buy paper");
  // Settings > Notes > Canvas files: Window opens it centred over the canvas; a press beside it closes it.
  await p.getByTestId("view-settings").click();
  await p.getByRole("tablist", { name: "Settings" }).getByRole("tab", { name: "Notes", exact: true }).click();
  await p.locator('[data-row="notes.panelMode"] select').selectOption("window");
  await command(p, "go.canvas");
  const mb = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), made.id))!.box;
  await p.mouse.dblclick(Math.round((mb.minX + mb.maxX) / 2), Math.round((mb.minY + mb.maxY) / 2));
  const win = p.getByTestId("note-window");
  await expect(page(p, win)).toContainText("Buy paper");
  await expect(p.getByTestId("note-panel")).toBeHidden();
  await p.mouse.click(4, 300);
  await expect(win).toBeHidden();
  // Reset size: a note card goes back to the Note card size (320 px wide), not to its picture's pixels.
  await p.mouse.click(Math.round((mb.minX + mb.maxX) / 2), Math.round((mb.minY + mb.maxY) / 2));
  await chooseInMenu(p, "sizemenu", "size:reset");
  await expect.poll(async () => { const b = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), made.id))!.box; return Math.round(b.maxX - b.minX); }).toBe(320);
  expect(app.consoleErrors).toEqual([]);
});

test("a hidden note open in the Note panel closes when hidden items are no longer shown (Exit hidden mode), its changes kept", async ({ app }) => {
  const p = app.page;
  // Hidden mode: the word in the search, and the password when it is asked (it is not while the hidden items are still open).
  const enter = async (): Promise<void> => {
    await p.getByTestId("assets-search").fill("hidden:");
    await expect(p.getByTestId("hidden-mode-bar").or(p.getByTestId("prompt-input")).filter({ visible: true })).toHaveCount(1);
    if (await p.getByTestId("prompt-input").isVisible()) {
      await p.getByTestId("prompt-input").fill("secret");
      await p.getByTestId("prompt-ok").click();
    }
    await expect(p.getByTestId("hidden-mode-bar")).toBeVisible();
  };
  const NOTE = "# Secret plan\n\nFirst words.\n";
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "secret.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) });
  await card(p, hashOf(NOTE)).click();
  await p.getByTestId("asset-place").click();
  await command(p, "go.library");
  await card(p, hashOf(NOTE)).click();
  await p.getByTestId("asset-hide").click();
  // A password; hidden mode, kept on outside the library (Stay), with remembering the password off.
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: /Privacy/ }).click();
  await p.getByTestId("hidden-pw-set").click();
  for (let i = 0; i < 2; i++) {
    await p.getByTestId("prompt-input").fill("secret");
    await p.getByTestId("prompt-ok").click();
  }
  await command(p, "go.library");
  await enter();
  await p.getByTestId("hidden-mode-stay").click();
  // On the canvas it opens in the Note panel and is edited, not saved.
  await command(p, "go.canvas");
  const placedAt = await p.evaluate(async () => { const d = window.__canvastDebug; return d.objectScreen(d.objects()[0]!.id)!.box; });
  await p.mouse.dblclick((placedAt.minX + placedAt.maxX) / 2, (placedAt.minY + placedAt.maxY) / 2);
  const panel = p.getByTestId("note-panel");
  await expect(heading(p, 1, panel)).toHaveText("Secret plan");
  await endOf(p, words(p, panel));
  await p.keyboard.type(" More.");
  // Exit hidden mode in the library: the panel is gone (it would let a hidden note be read and written with hidden items locked).
  await command(p, "go.library");
  await p.getByTestId("hidden-mode-exit").click();
  await command(p, "go.canvas");
  await expect(panel).toBeHidden();
  // Its changes were saved as it closed: shown again (hidden mode), it has them.
  await command(p, "go.library");
  await p.getByTestId("assets-search").fill(""); // (the search as it was before hidden mode: the word)
  await enter();
  await card(p, hashOf("# Secret plan\n\nFirst words. More.\n")).dblclick(); // (the saved version's own card: the old one may still be in the list)
  await expect(words(p)).toContainText("More.");
  expect(app.consoleErrors).toEqual([]);
});

test("a data file opens as plain text: its spaces, tabs and line ends come back exactly, and one not in UTF-8 stays a file", async ({ app }) => {
  const p = app.page;
  const JSON_TEXT = '{\n  "a": [\n    1,\n\t\t2\n  ],\n  "b":   "x  y",\n\n    "c": "<&>"\n}\n';
  const YAML_TEXT = "a:\r\n  b: 1\r\n";
  const LATIN = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]);
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "data.json", mimeType: "application/json", buffer: Buffer.from(JSON_TEXT) },
    { name: "conf.yaml", mimeType: "text/yaml", buffer: Buffer.from(YAML_TEXT) },
    { name: "old.log", mimeType: "text/plain", buffer: LATIN },
  ]);
  const back = () => p.locator(".viewer-back").click();
  await card(p, hashOf(JSON_TEXT)).dblclick();
  // A text file opens in Preview (JSON laid out), with Source to edit it: two modes, no Live.
  await expect(note(p).locator(".me-preview pre"), "its JSON laid out").toContainText('"c": "<&>"');
  await expect(note(p).locator('[data-me="modes"]')).toContainText("Preview");
  await command(p, "notes.source");
  await expect(note(p).locator('[data-me="modes"]')).toContainText("Source");
  await expect(page(p)).toContainText('"b"');
  await expect.poll(() => text(p)).toBe(JSON_TEXT);
  await page(p).click();
  await p.keyboard.press("Control+End");
  await p.keyboard.type("z");
  await expect.poll(() => text(p)).toBe(`${JSON_TEXT}z`);
  await p.keyboard.press("Backspace");
  await expect.poll(() => text(p)).toBe(JSON_TEXT);
  // The viewer's zoom control and keys are the note's too: its words are drawn bigger, its file stays.
  const pct = p.locator(".viewer-zoom-pct");
  const zoomed = () => page(p).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  const base = await zoomed();
  await expect(pct).toHaveText("100%");
  await p.locator('.viewer-zoom [data-zoom="in"]').click();
  await expect(pct).toHaveText("125%");
  expect(await zoomed()).toBeCloseTo(base * 1.25, 1);
  await page(p).click();
  await p.keyboard.press("Control+-");
  await expect(pct).toHaveText("100%");
  expect(await zoomed()).toBeCloseTo(base, 1);
  await expect.poll(() => text(p)).toBe(JSON_TEXT);
  await back();
  await card(p, hashOf(YAML_TEXT)).dblclick();
  await expect(note(p).locator(".me-plain-page"), "other text as written").toContainText("b: 1");
  await expect.poll(() => text(p)).toBe(YAML_TEXT);
  await back();
  await card(p, hashOf(LATIN)).dblclick();
  await expect(p.locator(".assets-body.is-viewing")).toBeVisible();
  await expect(page(p)).toBeHidden();
});

test("a note's Links card lists what it links to, pictures too, and links that find nothing; a link and the rows open them", async ({ app }) => {
  const p = app.page;
  const NOTE = "# Note\n\nSee [[Other]], [[Gone]] and ![cat](cat.png).\n";
  const OTHER = "# Other\n";
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "cat.png", mimeType: "image/png", buffer: CAT },
    { name: "Note.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) },
    { name: "Other.md", mimeType: "text/markdown", buffer: Buffer.from(OTHER) },
  ]);
  await card(p, hashOf(NOTE)).dblclick();
  await expect(heading(p)).toHaveText("Note");
  if (!(await p.getByTestId("asset-download").isVisible())) await p.locator(".viewer-details").click();
  const out = p.getByTestId("asset-outlinks");
  await expect(out.locator("[data-count]")).toHaveText("3");
  await expect(out.getByRole("button", { name: "Other.md" })).toBeVisible();
  await expect(out.getByRole("button", { name: "cat.png" })).toBeVisible();
  await expect(out.locator(".asset-link-missing")).toHaveText("Gone");
  // The link goes where it points (Ctrl+click).
  await page(p).locator('[data-wiki="Other"]').click({ modifiers: ["ControlOrMeta"] });
  await expect(heading(p)).toHaveText("Other");
  await expect(p.getByTestId("asset-backlinks").getByRole("button", { name: "Note.md" })).toBeVisible();
  // Back by the card, which is there each time.
  await p.getByTestId("asset-backlinks").getByRole("button", { name: "Note.md" }).click();
  await expect(heading(p)).toHaveText("Note");
  await expect(p.getByTestId("asset-backlinks")).toContainText("No notes link here.");
  await expect(out.locator("[data-count]")).toHaveText("3");
  expect(app.consoleErrors).toEqual([]);
});

test("Ctrl+F in an open note finds in that note with the focus off its words, in the library's viewer and beside a canvas", async ({ app }) => {
  const p = app.page;
  const NOTE = `# Find here\n\n${"Some words of the page.\n\n".repeat(30)}`;
  const inFind = () => p.evaluate(() => !!document.activeElement?.closest(".me-find"));
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "find.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) });
  await card(p, hashOf(NOTE)).dblclick();
  await expect(heading(p)).toHaveText("Find here");
  await p.locator(".viewer-details").click();
  await p.keyboard.press("Control+f");
  await expect.poll(inFind).toBe(true);
  // The find bar says how many there are and which one is shown; Enter goes to the next.
  await p.keyboard.type("words");
  await expect(p.locator(".me-find-count")).toHaveText(/^(–|1) of 30$/);
  await p.keyboard.press("Enter");
  await p.keyboard.press("Enter");
  await expect(p.locator(".me-find-count")).toHaveText(/^\d+ of 30$/);
  await expect(p.locator(".assets-body.is-viewing")).toBeVisible();
  await p.locator(".viewer-details").click(); // (back on: Place is in the details)
  await p.locator(".viewer-back").click();
  await card(p, hashOf(NOTE)).click();
  await p.getByTestId("asset-place").click();
  await command(p, "go.canvas");
  const box = (await p.locator("canvas").first().boundingBox())!;
  await p.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  const panel = p.getByTestId("note-panel");
  await expect(heading(p, 1, panel)).toHaveText(/^(# )?Find here$/); // (its # shows with the caret on it)
  await panel.locator("header").first().click();
  await p.keyboard.press("Control+f");
  await expect.poll(inFind).toBe(true);
});

test("selected words: a sign typed over them goes round them as Markdown marks; Ctrl+B and Ctrl+I wrap and unwrap, or make an empty pair to type in", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "signs.md", mimeType: "text/markdown", buffer: Buffer.from("first\n\nsecond\n\nthird\n\nfourth word here\n") });
  await p.locator('[data-testid="asset-card"][data-name="signs.md"]').dblclick();
  const line = (n: number) => page(p).locator(".cm-line").filter({ hasText: /\S/ }).nth(n);
  const select = async (n: number): Promise<void> => {
    await line(n).click();
    await p.keyboard.press("End");
    await p.keyboard.press("Shift+Home");
  };
  await expect(line(2)).toHaveText("third");
  await select(0);
  await p.keyboard.type('"');
  await p.keyboard.type("(");
  await expect.poll(() => text(p), "the word stays selected: another goes round it").toMatch(/^"\(first\)"\n/);
  await select(1);
  await p.keyboard.type("*");
  await p.keyboard.type("*");
  await expect.poll(() => text(p), "twice: bold").toContain("\n**second**\n");
  await select(2);
  await p.keyboard.type("`");
  await expect.poll(() => text(p)).toContain("\n`third`\n");
  // Ctrl+B over selected words: marks round them, and off again. With nothing selected: an empty pair, the cursor in it; at its closing
  // mark, Ctrl+I steps out.
  await select(3);
  await p.keyboard.press("Control+b");
  await expect.poll(() => text(p)).toContain("\n**fourth word here**");
  // (the key ran the editor's command, as its button and an outside caller do: ADR 0205)
  expect(await p.evaluate(() => window.__canvastDebug.commandsRun())).toContain("notes.bold");
  await p.keyboard.press("Control+b");
  await expect.poll(() => text(p)).toContain("\nfourth word here");
  // With the cursor inside a word: the word takes the format, the cursor staying where it was; inside the format, it comes off.
  await p.keyboard.press("Home");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Control+b");
  await p.keyboard.type("X");
  await expect.poll(() => text(p), "the cursor is where it was").toContain("**foXurth** word here");
  await p.keyboard.press("Control+b");
  await expect.poll(() => text(p)).toContain("\nfoXurth word here");
  await p.keyboard.press("Backspace");
  await p.keyboard.press("End");
  await p.keyboard.type(" ");
  await p.keyboard.press("Control+i");
  await p.keyboard.type("x");
  await p.keyboard.press("Control+i");
  await p.keyboard.type(" y");
  await expect.poll(() => text(p)).toContain("fourth word here *x* y");
  expect(app.consoleErrors).toEqual([]);
});

test("a code block with a language is coloured over its words, and the note is as it was", async ({ app }) => {
  const p = app.page;
  const FILE = "```python\ndef f():\n    return 'x'\n```\n";
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "code.md", mimeType: "text/markdown", buffer: Buffer.from(FILE) });
  await p.locator('[data-testid="asset-card"][data-name="code.md"]').dblclick();
  await expect(page(p)).toContainText("return");
  const seen = (group: string) => page(p).locator(`.me-tok-${group}`).allTextContents();
  await expect.poll(() => seen("keyword")).toEqual(["def", "return"]);
  expect(await seen("string")).toEqual(["'x'"]);
  expect(await text(p), "nothing added to the note").toBe(FILE);
  // Typing changes them.
  await page(p).locator(".cm-line", { hasText: "return" }).click();
  await p.keyboard.press("End");
  await p.keyboard.type(" import os");
  await expect.poll(() => seen("keyword")).toContain("import");
  expect(app.consoleErrors).toEqual([]);
});

test("in the library's viewer the arrows go to the next note unless the cursor is in the words", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([{ name: "one.md", mimeType: "text/markdown", buffer: Buffer.from("# One\n") }, { name: "two.md", mimeType: "text/markdown", buffer: Buffer.from("# Two\n") }]);
  await p.locator('[data-testid="asset-card"][data-name="one.md"]').dblclick();
  await expect(heading(p)).toHaveText("One");
  // The cursor in the words: the arrow moves the cursor, and the note stays.
  await heading(p).click();
  await p.keyboard.press("ArrowRight");
  await p.waitForTimeout(300);
  await expect(heading(p)).toContainText("One");
  // Off the words: the arrow is the viewer's.
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); // (the focus on nothing)
  await p.keyboard.press("ArrowRight");
  await expect(heading(p)).toHaveText("Two");
  await p.keyboard.press("ArrowLeft");
  await expect(heading(p)).toHaveText("One");
  // On a button of the note's toolbar: still the viewer's.
  await note(p).locator('[data-me="bold"]').focus();
  await p.keyboard.press("ArrowRight");
  await expect(heading(p)).toHaveText("Two");
  // Escape in the words closes the viewer, as it does for a picture: the note stays selected, its details shown.
  await heading(p).click();
  await p.keyboard.press("Escape");
  await expect(p.getByTestId("slide-view")).toBeHidden();
  await expect(p.getByTestId("asset-inspector")).toContainText("two.md");
  expect(app.consoleErrors).toEqual([]);
});

test("Escape closes a note open on a canvas, in the panel and in the window: the first one right after it opens, from its words, and from the canvas with nothing selected; the editor's open list closes first", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.saveOnClose", true)); // (a change is saved on close, not asked about)
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "cat.png", mimeType: "image/png", buffer: CAT },
    { name: "esc.md", mimeType: "text/markdown", buffer: Buffer.from("# Esc\n\nWords.\n\n![cat](Pictures/cat.png)\n") },
  ]);
  await p.locator('[data-testid="asset-card"][data-name="esc.md"]').click();
  await p.getByTestId("asset-place").click();
  await command(p, "go.canvas");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
  await p.waitForTimeout(300);
  const at = await p.evaluate(() => { const d = window.__canvastDebug; return d.objectScreen(d.objects()[0]!.id)!.box; });
  const open = async (host: "note-panel" | "note-window") => {
    await p.evaluate(() => window.__canvastDebug.select([]));
    await p.mouse.dblclick((at.minX + at.maxX) / 2, (at.minY + at.maxY) / 2);
    await expect(page(p, p.getByTestId(host))).toBeVisible();
    await p.evaluate(() => document.querySelectorAll<HTMLElement>("[data-escape]").forEach((x) => delete x.dataset["escape"])); // (what the last Escape did, forgotten)
  };
  const said = () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-escape]")].map((x) => x.dataset["escape"]).join(", ") || "no Escape heard");
  for (const mode of ["panel", "window"] as const) {
    const host = mode === "panel" ? "note-panel" : "note-window";
    await p.evaluate((m) => window.__canvastDebug.setSetting("notes.panelMode", m), mode);
    // the first Escape right after it opens (double-clicked on its card, nothing else pressed)
    await open(host);
    await p.keyboard.press("Escape");
    await expect(p.getByTestId(host), `${mode}: the first Escape after opening (${await said()})`).toBeHidden();
    // from the words
    await open(host);
    await words(p, p.getByTestId(host)).click();
    await p.keyboard.press("Escape");
    await expect(p.getByTestId(host), `${mode}: Escape in the words`).toBeHidden();
    if (mode === "window") continue; // (the window covers the canvas: its own Escape is the one above)
    // from the canvas, with nothing selected
    await open(host);
    await p.mouse.click(400, 680); // (empty canvas, clear of the tools and the dev panel)
    await p.evaluate(() => window.__canvastDebug.select([]));
    await p.keyboard.press("Escape");
    await expect(p.getByTestId(host), `${mode}: Escape on the canvas (${await said()})`).toBeHidden();
  }
  // The editor's list open: the first Escape closes it, the note stays; the next closes the note.
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.panelMode", "panel"));
  await open("note-panel");
  await endOf(p, words(p, p.getByTestId("note-panel")));
  await p.keyboard.press("Enter");
  await p.keyboard.type("/");
  await expect(p.locator(".cm-tooltip-autocomplete")).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(p.locator(".cm-tooltip-autocomplete")).toHaveCount(0);
  await expect(p.getByTestId("note-panel")).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(p.getByTestId("note-panel")).toBeHidden();
  // A picture of the note shown full size: the first Escape closes the picture, the note stays; the next closes the note.
  await open("note-panel");
  await page(p, p.getByTestId("note-panel")).locator(".me-media img").first().click();
  await p.keyboard.press(" ");
  await expect(p.locator(".me-lightbox img")).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(p.locator(".me-lightbox")).toHaveCount(0);
  await expect(p.getByTestId("note-panel"), `the note stays (${await said()})`).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(p.getByTestId("note-panel")).toBeHidden();
});

test("lists as notes apps write them: Enter adds the next item right below, numbers follow a moved line, Ctrl+L makes and ticks a task, Alt+Up moves a line; every block is dragged by its grip", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "lists.md", mimeType: "text/markdown", buffer: Buffer.from("# Lists\n\n1. one\n\n2. two\n3. three\n\nplain\n") });
  await p.locator('[data-testid="asset-card"][data-name="lists.md"]').dblclick();
  await expect(heading(p)).toBeVisible();
  // (a loose list: Enter still opens the next item without a blank line)
  await page(p).locator(".cm-line", { hasText: "three" }).click();
  await p.keyboard.press("End");
  await p.keyboard.press("Enter");
  await p.keyboard.type("four");
  await expect.poll(() => text(p)).toContain("3. three\n4. four\n");
  // Alt+Up: the line moves up, and the numbers follow it.
  await p.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => text(p)).toContain("2. two\n3. four\n4. three\n");
  // Ctrl+L: a plain line becomes a task, then is ticked.
  await page(p).locator(".cm-line", { hasText: "plain" }).click();
  await p.keyboard.press("Control+l");
  await expect.poll(() => text(p)).toContain("- [ ] plain");
  await p.keyboard.press("Control+l");
  await expect.poll(() => text(p)).toContain("- [x] plain");
  // Every block is dragged by its grip (on hover, at its left): the task goes above the heading, a blank line after it; one undo puts it back.
  const before = await text(p);
  const task = page(p).locator(".cm-line", { hasText: "plain" });
  await task.hover();
  const grip = note(p).locator(".me-block-grip");
  await expect(grip).toBeVisible();
  const g = (await grip.boundingBox())!, h = (await heading(p).boundingBox())!;
  await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await p.mouse.down();
  await p.mouse.move(h.x + 20, h.y + 3, { steps: 5 });
  await p.mouse.up();
  await expect.poll(() => text(p)).toMatch(/^- \[x\] plain\n\n# Lists\n/);
  await p.keyboard.press("Control+z");
  await expect.poll(() => text(p)).toBe(before);
  // A scroll under a still pointer: the grip goes to the block now under it, or away (it stayed where it was, over other words).
  await task.hover();
  await expect(grip).toBeVisible();
  const gripY = async (): Promise<number> => { const b = (await grip.boundingBox())!; return b.y + b.height / 2; };
  const was = await gripY();
  await page(p).evaluate((el) => { const s = el.closest<HTMLElement>(".cm-scroller")!; s.style.paddingTop = "60px"; s.dispatchEvent(new Event("scroll")); });
  await expect.poll(async () => (await grip.isHidden()) || Math.abs((await gripY()) - was) > 2).toBe(true); // (to the list's block now under it: a stuck grip moves 0)
  await page(p).evaluate((el) => void (el.closest<HTMLElement>(".cm-scroller")!.style.paddingTop = ""));
  // The outline: off, at the left, at the right, off again; its headings; the words never under it; a heading clicked puts the cursor at its line's end.
  const outlineBtn = note(p).locator('[data-me="outline"]');
  const outline = note(p).locator(".me-outline");
  await outlineBtn.click();
  await expect(outline).toBeVisible();
  await expect(outline.locator(".me-outline-item")).toHaveText(["Lists"]);
  const ob = (await outline.boundingBox())!, firstLine = (await heading(p).boundingBox())!;
  expect(firstLine.x, "the words start right of the outline").toBeGreaterThan(ob.x + ob.width);
  await page(p).locator(".cm-line", { hasText: "plain" }).click();
  await outline.locator(".me-outline-item").first().click();
  await expect(page(p).locator(".cm-activeLine")).toContainText("Lists");
  await outlineBtn.click();
  const ob2 = (await outline.boundingBox())!;
  expect(ob2.x, "now at the right").toBeGreaterThan(firstLine.x);
  await outlineBtn.click();
  await expect(outline).toBeHidden();
});

test("lists in a callout and in a table cell are drawn as lists; Turn into keeps the selected words (code block, table: a row per line)", async ({ app }) => {
  const p = app.page;
  const FILE = "> [!tip] Kit\n> - ink\n> - paper\n\n| What | Notes |\n| --- | --- |\n| Kit | - ink<br>- paper |\n\nlet a = 1;\nlet b = 2;\n\nInk\nPaper\n";
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "kit.md", mimeType: "text/markdown", buffer: Buffer.from(FILE) });
  await p.locator('[data-testid="asset-card"][data-name="kit.md"]').dblclick();
  // In the callout: each item has its bullet, inside the card's padding.
  const items = page(p).locator(".cm-line.me-callout.me-list-line");
  await expect(items).toHaveCount(2);
  await expect(items.first().locator(".me-bullet")).toHaveCount(1);
  const card = (await items.first().boundingBox())!, bullet = (await items.first().locator(".me-bullet").boundingBox())!;
  expect(bullet.x - card.x, "the bullet sits in the card, past its padding").toBeGreaterThan(8);
  // In the table cell: a list.
  await expect(page(p).locator(".me-table td .me-cell ul li")).toHaveText(["ink", "paper"]);
  // Turn into Code block keeps the lines.
  await page(p).locator(".cm-line", { hasText: "let a = 1;" }).click();
  await p.keyboard.press("Home");
  await p.keyboard.press("Shift+ArrowDown");
  await p.keyboard.press("Shift+End");
  await note(p).locator(".me-selbar .me-selbar-turn").click();
  await p.locator('.pop-menu [data-command="note.turn.codeBlock"]').click(); // (Turn into is the app's menu)
  await expect.poll(() => text(p)).toContain("```\nlet a = 1;\nlet b = 2;\n```");
  // Turn into Table: one row per line.
  await page(p).locator(".cm-line", { hasText: /^Ink$/ }).click();
  await p.keyboard.press("Home");
  await p.keyboard.press("Shift+ArrowDown");
  await p.keyboard.press("Shift+End");
  await note(p).locator(".me-selbar .me-selbar-turn").click();
  await p.locator('.pop-menu [data-command="note.turn.table"]').click();
  await expect.poll(() => text(p)).toContain("| Column 1 |\n| --- |\n| Ink |\n| Paper |");
});

test("callouts are cards (typed with [! and its list), a heading folds what is under it, and a table cell's menu acts on its row and column", async ({ app }) => {
  const p = app.page;
  const FILE = "# Folds\n\nUnder the heading.\n\n> [!warning] Mind\n> the step\n\n> [!faq]- Hidden\n> secret\n\n| a | b |\n| --- | --- |\n| 2 | x |\n| 1 | y |\n\n- [*] Star\n";
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "folds.md", mimeType: "text/markdown", buffer: Buffer.from(FILE) });
  await p.locator('[data-testid="asset-card"][data-name="folds.md"]').dblclick();
  await expect(page(p).locator(".me-callout-orange.me-callout-head")).toContainText("Mind");
  await expect(page(p).locator(".me-callout-head .me-callout-icon"), "each callout's title has its type's icon").toHaveCount(2);
  // `[!faq]-`: a question callout that starts folded; its arrow opens it (the file keeps its sign).
  await expect(page(p).locator(".cm-line", { hasText: "secret" })).toHaveCount(0);
  // Folded, it is a whole card (closed below too) with one arrow, after its title (not the line's own in the margin).
  await expect(page(p).locator(".me-callout-head.me-folded")).toHaveCSS("border-bottom-width", "1px");
  await expect(page(p).locator(".me-callout-head .me-fold:visible")).toHaveCount(0);
  await page(p).locator(".me-callout-toggle").dispatchEvent("mousedown");
  await expect(page(p).locator(".cm-line", { hasText: "secret" })).toHaveCount(1);
  expect(await text(p)).toContain("> [!faq]- Hidden");
  // A task state's box: its icon; a press lists the states, the one chosen is written in the box.
  await page(p).locator(".me-task-star").dispatchEvent("mousedown");
  await expect(p.locator(".pop-menu.is-columns"), "a long list to choose from: two columns, never taller than the window").toHaveCount(1);
  await p.locator('.pop-menu [data-id="note.taskState.question"]').click();
  await expect.poll(() => text(p)).toContain("- [?] Star");
  // In preview too: a press on its icon lists the states, and the page shows the one chosen.
  await page(p).locator(".cm-line", { hasText: "Under the heading." }).click();
  await p.keyboard.press("Control+e");
  await note(p).locator('.me-preview .task-state[data-task]').click();
  await p.locator('.pop-menu [data-id="note.taskState.star"]').click();
  await expect.poll(() => text(p)).toContain("- [*] Star");
  await expect(note(p).locator(".me-preview li.task")).toHaveAttribute("data-state", "*");
  // Undo and redo in preview: the text and the page both.
  await p.keyboard.press("Control+z");
  await expect.poll(() => text(p)).toContain("- [?] Star");
  await expect(note(p).locator(".me-preview li.task")).toHaveAttribute("data-state", "?");
  await p.keyboard.press("Control+y");
  await expect(note(p).locator(".me-preview li.task")).toHaveAttribute("data-state", "*");
  await p.keyboard.press("Control+e");
  // Sort by the first column from a cell's menu.
  await page(p).locator(".me-table td .me-cell").first().click({ button: "right" });
  await p.locator(".pop-menu [data-sub]", { hasText: "Sort" }).click(); // (the table's menu groups its actions: Sort opens beside it)
  await p.locator(".pop-menu [role=menuitem]", { hasText: "Sort column (A → Z)" }).click();
  await expect.poll(() => text(p)).toContain("| 1 | y |\n| 2 | x |");
  // A new callout: `[!` in a quote offers the types (a press on the heading: the middle of the note is the table).
  await heading(p).click();
  await p.keyboard.press("Control+End");
  await p.keyboard.type("> [!");
  await choice(p, "Tip").click();
  await expect.poll(() => text(p)).toMatch(/> \[!tip\] $/);
  // The heading's arrow folds everything under it.
  await heading(p).hover();
  await page(p).locator(".me-foldable .me-fold").first().dispatchEvent("mousedown");
  await expect(page(p).locator(".cm-foldPlaceholder")).toHaveCount(1);
  await expect(page(p).locator(".cm-line", { hasText: "Under the heading." })).toHaveCount(0);
});

test("a long note opened in preview: a code block at its end has its whole corner (the note's structure is read to its end first)", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.editorMode", "preview"));
  const NOTE = "# Long\n\n" + Array.from({ length: 300 }, (_, i) => `Line ${i + 1} with **bold** words.`).join("\n\n") + "\n\n```javascript\nlet a = 1;\n```\n";
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "Long.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) });
  await card(p, hashOf(NOTE)).dblclick();
  await expect(note(p).locator(".me-preview pre .me-code-lang")).toHaveText("javascript");
});

test("the right-click menu highlights in colours; the link popover opens a linked note to write in; math and diagrams are drawn", async ({ app }) => {
  test.skip(test.info().project.name !== "chromium", "one browser is enough for what the libraries draw");
  const p = app.page;
  const OTHER = "# Other\n\nIts words.\n";
  const NOTE = "# Note\n\nSee [[Other]] here.\n\nArea $a^2$ found.\n\n```mermaid\ngraph TD; A-->B\n```\n\n```js\nconst a = 1;\nconst b = 2;\n```\n\nlast\n";
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([{ name: "Other.md", mimeType: "text/markdown", buffer: Buffer.from(OTHER) }, { name: "Note.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) }]);
  await card(p, hashOf(NOTE)).dblclick();
  await expect(page(p).locator(".me-math .katex")).toHaveCount(1);
  await expect(page(p).locator(".me-diagram > svg")).toHaveCount(1, { timeout: 20_000 });
  // The popover: the pointer resting on the link opens the note; what is typed there is saved into that note.
  await page(p).locator('[data-wiki="Other"]').hover();
  const pop = p.locator(".me-link-pop");
  await expect(pop.locator(".me-link-pop-title")).toHaveText("Other");
  await pop.locator(".cm-content").click();
  await p.keyboard.press("Control+End");
  await p.keyboard.type(" More.");
  await expect.poll(() => p.evaluate(async () => (await window.__canvastDebug.assetListing()).entries.find((e) => e.name === "Other.md")!.hash), { timeout: 10_000 }).not.toBe(hashOf(OTHER));
  await p.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  // Right click on selected words: Highlight: Red.
  await page(p).locator(".cm-line", { hasText: "last" }).click();
  await p.keyboard.press("End");
  await p.keyboard.press("Shift+Home");
  const line = (await page(p).locator(".cm-line", { hasText: "last" }).boundingBox())!;
  await p.mouse.click(line.x + 8, line.y + line.height / 2, { button: "right" });
  await p.locator(".pop-menu [role=menuitem]", { hasText: "Highlight: Red" }).click();
  await expect.poll(() => text(p)).toContain('<mark class="hl-red">last</mark>');
  // A diagram full size: its corner's button in live mode (zoomed there, never in the note), a click on it in preview.
  const full = p.locator(".me-lightbox .me-lightbox-drawn > svg");
  await note(p).locator(".me-diagram").hover();
  await note(p).locator(".me-diagram .me-media-zoom").click();
  await expect(full).toHaveCount(1);
  await p.keyboard.press("Escape");
  await expect(p.locator(".me-lightbox")).toHaveCount(0);
  // A code block's line numbers number preview's lines too.
  await note(p).locator(".me-code-card", { hasText: "const a" }).hover();
  await note(p).locator(".me-code-numbers-btn").first().click();
  await page(p).locator(".cm-line", { hasText: "last" }).click();
  await p.keyboard.press("Control+e");
  const numbered = note(p).locator(".me-preview .me-code-line");
  await expect(numbered).toHaveText(["const a = 1;", "const b = 2;"]);
  expect(await numbered.last().evaluate((l) => getComputedStyle(l, "::before").content)).toBe("counter(me-code)");
  await expect(note(p).locator(".me-preview pre").getByRole("button", { name: "Copy code" }), "its Copy button, shown without a pointer resting on it").toBeVisible();
  await expect(note(p).locator(".me-preview pre .me-code-lang"), "its corner as in live mode: the language list, the numbers' switch").toHaveText("js");
  await note(p).locator(".me-preview .me-diagram > svg").click();
  await expect(full).toHaveCount(1);
  await p.keyboard.press("Escape");
  // A double-click on preview's words writes there: live mode, the cursor where it was; a double-click dragged over words selects them.
  const wordAt = (w: string) => note(p).locator(".me-preview p", { hasText: w }).evaluate((el, w) => {
    const t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = t.nextNode(); n; n = t.nextNode()) {
      const i = (n as Text).data.indexOf(w);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + w.length);
      const b = r.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    }
    return null;
  }, w);
  const d = (await wordAt("Area"))!;
  await p.mouse.click(d.x, d.y);
  await p.mouse.down({ clickCount: 2 });
  await p.mouse.move(d.x + 60, d.y, { steps: 4 });
  await p.mouse.up({ clickCount: 2 });
  await expect(note(p).locator(".me-preview")).toBeVisible();
  const w = (await wordAt("here"))!; // (after a [[link]]: its signs skipped on the way)
  await p.mouse.dblclick(w.x, w.y);
  await expect(note(p).locator(".me-preview")).toBeHidden();
  expect(await p.evaluate(() => { const s = getSelection()!; return (s.anchorNode?.textContent ?? "").slice(0, s.anchorOffset); })).toMatch(/ her?$/);
  // Anywhere in the note, its empty room under the words too: there it writes at the end.
  await command(p, "notes.liveOrPreview");
  const room = (await note(p).locator(".me-preview").boundingBox())!;
  await p.mouse.dblclick(room.x + room.width / 2, room.y + room.height - 12);
  await expect(note(p).locator(".me-preview")).toBeHidden();
});

test("no menu, toolbar or popup runs out of the app's window: Turn into and the right-click menu at a note's last line, the canvas's menu at its corner", async ({ app }) => {
  const p = app.page;
  const NOTE = `# Edge\n\n${"A line of words.\n\n".repeat(40)}Last words here.\n`;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "edge.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) });
  await card(p, hashOf(NOTE)).dblclick();
  await expect(heading(p)).toHaveText("Edge");
  // (the last line at the bottom of the window)
  const last = page(p).locator(".cm-line", { hasText: "Last words here." });
  await page(p).click();
  await p.keyboard.press("Control+End");
  await last.scrollIntoViewIfNeeded();
  await last.dblclick();
  await note(p).locator(".me-selbar .me-selbar-turn").click();
  await expect(p.locator(".pop-menu")).toBeVisible();
  expect(await outOfView(p), "Turn into at the bottom").toEqual([]);
  await p.keyboard.press("Escape");
  const b = (await last.boundingBox())!;
  await p.mouse.click(b.x + b.width - 4, b.y + b.height / 2, { button: "right" });
  await expect(p.locator(".pop-menu")).toBeVisible();
  expect(await outOfView(p), "the note's right-click menu at the bottom").toEqual([]);
  await p.keyboard.press("Escape");
  await p.getByTestId("slide-view").locator('[data-act="close"]').click();
  await command(p, "go.canvas");
  const c = (await p.locator("canvas").first().boundingBox())!;
  await p.mouse.click(c.x + c.width - 6, c.y + c.height - 60, { button: "right" });
  await expect(p.locator(".pop-menu")).toBeVisible();
  expect(await outOfView(p), "the canvas's menu at its corner").toEqual([]);
});

test("Preview opens where the cursor is, not at the top, and finds in its page without going back to writing", async ({ app }) => {
  const p = app.page;
  const NOTE = `# Long\n\n${Array.from({ length: 80 }, (_, i) => `Line ${i + 1}`).join("\n\n")}\n`;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "long.md", mimeType: "text/markdown", buffer: Buffer.from(NOTE) });
  await p.getByTestId("asset-card").first().dblclick();
  // (the editor draws the lines on screen only: the cursor goes by keys to "Line 78", 5 lines up from the end: the note ends with an
  // empty line, and an empty line stands between each two "Line N")
  await page(p).locator(".cm-line").first().click();
  await p.keyboard.press("Control+End");
  for (let i = 0; i < 5; i++) await p.keyboard.press("ArrowUp");
  await expect(page(p).locator(".cm-activeLine")).toHaveText("Line 78");
  await p.keyboard.press("Control+6");
  const box = (await note(p).locator(".me-preview").boundingBox())!;
  const line = note(p).locator(".me-page p", { hasText: /^Line 78$/ });
  await expect.poll(async () => { const b = await line.boundingBox(); return !!b && b.y > box.y && b.y + b.height < box.y + box.height; }, "the cursor's line is on screen").toBe(true);
  // Back to writing from a place read in the page: the words open at that place (Line 30 at the top stays at the top).
  await note(p).locator(".me-page p", { hasText: /^Line 30$/ }).evaluate((el) => el.scrollIntoView({ block: "start" }));
  await p.mouse.move(box.x + 200, box.y + 200);
  await p.keyboard.press("Control+4");
  const back = page(p).locator(".cm-line", { hasText: /^Line 30$/ });
  await expect.poll(async () => { const b = await back.boundingBox(); return !!b && b.y >= box.y - 4 && b.y < box.y + 120; }, "the line read at the top is at the top").toBe(true);
  await p.keyboard.press("Control+6");
  // Ctrl+F in Preview: its own find over the page; the mode stays Preview.
  await p.keyboard.press("Control+f");
  await p.keyboard.type("Line 7");
  await expect(note(p).locator(".me-preview-find .me-find-count")).toHaveText(/of 11$/);
  await expect(note(p).locator('[data-me="modes"]')).toHaveAttribute("aria-label", /: Preview$/i);
});


test("Vim and Helix keys: their mode under the note, Escape is the editor's (never closes the note), :w saves, :q closes; their edits are typing", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "keys.md", mimeType: "text/markdown", buffer: Buffer.from("# Keys\n\nalpha beta\n") });
  const lines = (s: string): number => (s.match(/alpha beta/g) ?? []).length;
  for (const keys of ["vim", "helix"] as const) {
    await command(p, "settings.set", { key: "notes.keys", value: keys });
    await p.getByTestId("asset-card").first().dblclick();
    await expect(note(p).first().locator("[data-keys]")).toHaveAttribute("data-keys", keys);
    const before = lines(await page(p).innerText());
    await endOf(p, words(p));
    await p.keyboard.press("Escape");
    await expect(note(p).first()).toBeVisible(); // (Escape left insert mode only)
    await expect(note(p).first().locator(".cm-vim-panel, .cm-hx-status-panel")).toContainText(keys === "vim" ? "NORMAL" : "NOR");
    // an edit by the mode's keys (Vim: the line copied below it; Helix: the line selected, copied, pasted) is typing: no command, no report
    await p.keyboard.type(keys === "vim" ? "yyp" : "xyp");
    await expect.poll(async () => lines(await page(p).innerText())).toBe(before + 1);
    await p.keyboard.type(":w");
    await p.keyboard.press("Enter");
    await expect.poll(async () => lines(await text(p))).toBe(before + 1);
    await expect(p.getByText(/^Saved “keys\.md”/).first()).toBeVisible(); // (saved: :q leaves without asking)
    await p.keyboard.type(":q");
    await p.keyboard.press("Enter");
    await expect(note(p).first()).toBeHidden();
  }
});

test("hiding the note open in the viewer leaves it first: its changes asked about and saved, the saved version hidden; Cancel keeps it open and shown", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([{ name: "keep.md", mimeType: "text/markdown", buffer: Buffer.from("# Keep\n\nwords\n") }, { name: "hide.md", mimeType: "text/markdown", buffer: Buffer.from("# Hide\n\nwords\n") }]);
  const entries = () => p.evaluate(async () => (await window.__canvastDebug.catalogEntries()).map((e) => ({ name: e.name, hidden: !!(e as { hidden?: boolean }).hidden })));
  for (const [name, answer] of [["keep.md", "Cancel"], ["hide.md", "Go on"]] as const) {
    await p.locator('[data-testid="asset-card"]', { hasText: name.replace(".md", "") }).first().dblclick();
    await endOf(p, words(p));
    await p.keyboard.type(" and more");
    await p.getByTestId("asset-hide").click();
    await expect(p.locator("dialog[open]")).toContainText("not saved");
    await p.locator("dialog[open] button", { hasText: answer }).click();
    if (answer === "Cancel") {
      await expect(page(p)).toContainText("and more"); // (still open, still shown)
      await expect.poll(entries).toContainEqual({ name, hidden: false });
      await endOf(p, words(p)); // (the focus back in its words: Ctrl+S is the note's)
      await p.keyboard.press("Control+s");
      await expect(p.getByText(/^Saved “keep\.md”/).first()).toBeVisible();
      await p.getByTestId("slide-view").locator('[data-act="close"]').click();
      await expect(note(p).first()).toBeHidden();
    } else {
      await expect(note(p).first()).toBeHidden();
      await expect.poll(entries).toContainEqual({ name, hidden: true }); // (the version saved on leaving is the one hidden)
    }
  }
});

test("the cursor is drawn where typing goes: where a scrollbar takes room, not a letter ahead (a Backspace takes the letter before it)", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "caret.md", mimeType: "text/markdown", buffer: Buffer.from(`# Caret\n\n${"A higher-order f), which returns more. ".repeat(3)}\n`) });
  await p.getByTestId("asset-card").first().dblclick();
  await endOf(p, words(p));
  for (let i = 0; i < 40; i++) await p.keyboard.press("ArrowLeft");
  // (CodeMirror draws the cursor in a layer from the scroller's edge: room kept for a scrollbar at the left moved it that far right)
  const gap = () => p.evaluate(() => {
    const c = document.querySelector(".viewer-note .cm-cursor")!.getBoundingClientRect();
    return Math.abs(c.left - getSelection()!.getRangeAt(0).getBoundingClientRect().left);
  });
  await expect.poll(gap).toBeLessThan(2);
});

test("in a note's window on a canvas, a table cell's selection bar floats whole over it: no panel keeps its opening rise (a frame for what floats inside)", async ({ app }) => {
  const p = app.page;
  await command(p, "settings.set", { key: "notes.panelMode", value: "window" });
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "cells.md", mimeType: "text/markdown", buffer: Buffer.from("# Cells\n\n| Column 1 | Column 2 |\n| --- | --- |\n|  |  |\n") });
  await expect(p.getByTestId("asset-card")).toHaveCount(1);
  const hash = await p.evaluate(async () => (await window.__canvastDebug.catalogEntries())[0]!.hash);
  await command(p, "go.canvas");
  await p.evaluate((h) => window.__canvastDebug.placeFromLibrary(h), hash);
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
  const box = await p.evaluate(() => window.__canvastDebug.objectScreen(window.__canvastDebug.objects()[0]!.id)!.box);
  await p.mouse.dblclick((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2);
  const th = p.locator(".note-window .cm-content table th").first();
  await expect(th).toBeVisible();
  // (the window's panel, once open, keeps no translate: one kept made it the frame of fixed parts, and CodeMirror then laid its bars out in it)
  await expect.poll(() => p.locator(".note-window .note-dock").evaluate((e) => getComputedStyle(e).translate)).toBe("none");
  const b = (await th.boundingBox())!;
  await p.mouse.dblclick(b.x + b.width - 14, b.y + b.height / 2);
  const bar = p.locator(".me-selbar").filter({ visible: true });
  await expect(bar).toBeVisible();
  expect(await bar.evaluate((e) => getComputedStyle(e).position)).toBe("fixed");
  expect((await bar.boundingBox())!.height).toBeLessThan(60); // (one row of buttons, not a word wrapped a letter a line)
});

test("in preview a heading belongs to what follows it: more room above than below, a paragraph's gap between paragraphs, the first heading flush at the top", async ({ app }) => {
  const p = app.page;
  await command(p, "settings.set", { key: "notes.editorMode", value: "preview" });
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "spaced.md", mimeType: "text/markdown", buffer: Buffer.from("# Plan\n\nWords.\n\n## Next\n\nMore words.\n\nAnd more.\n") });
  await p.getByTestId("asset-card").first().dblclick();
  const page = note(p).first().locator(".me-preview .me-page");
  await expect(page.locator("h2")).toBeVisible();
  const m = (sel: string) => page.locator(sel).first().evaluate((e) => { const cs = getComputedStyle(e); return { top: parseFloat(cs.marginTop), bottom: parseFloat(cs.marginBottom), size: parseFloat(getComputedStyle(e.closest(".me-page")!).fontSize) }; });
  const h1 = await m("h1"), h2 = await m("h2"), para = await m("p");
  expect(h1.top).toBe(0);
  expect(h2.top).toBeCloseTo(2 * h2.size, 0); // (Space above headings: 2 × the text's size, whatever the heading's own size)
  expect(h2.bottom).toBeCloseTo(0.5 * h2.size, 0);
  expect(para.bottom).toBeCloseTo(para.size, 0);
  await command(p, "settings.set", { key: "notes.style.headingAbove", value: 3 });
  await expect.poll(async () => (await m("h2")).top).toBeCloseTo(3 * h2.size, 0);
});

test("live: an italic in a quote or a callout is italic, and a bold or a link there upright (a quote's own words are upright, as preview draws them)", async ({ app }) => {
  const p = app.page;
  await command(p, "settings.set", { key: "notes.editorMode", value: "live" });
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "quote.md", mimeType: "text/markdown", buffer: Buffer.from("# Q\n\n> plain *slanted* **heavy**\n\n> [!note] T\n> words *leaning*\n\nend\n") });
  await p.getByTestId("asset-card").first().dblclick();
  await page(p).locator(".cm-line").last().click();
  const look = (w: string) => page(p).evaluate((el, w) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walk.nextNode())) if (n.textContent?.includes(w)) break;
    const cs = getComputedStyle(n!.parentElement!);
    return `${cs.fontStyle} ${cs.fontWeight}`;
  }, w);
  await expect.poll(() => look("slanted")).toBe("italic 400");
  expect(await look("leaning")).toBe("italic 400");
  expect(await look("heavy")).toBe("normal 700");
  expect(await look("plain")).toBe("normal 400");
});

test("live: a click on a column's resize grip moves nothing; a drag keeps the grabbed border under the pointer, the table fills the page, and letting go moves nothing", async ({ app }) => {
  const p = app.page;
  await command(p, "settings.set", { key: "notes.editorMode", value: "live" });
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "cols.md", mimeType: "text/markdown", buffer: Buffer.from("# C\n\n| Phase | Step | Notes | Result |\n| --- | --- | --- | --- |\n| A | 1 | a few words | ok |\n\nend\n") });
  await p.getByTestId("asset-card").first().dblclick();
  const doc = page(p);
  const edges = () => doc.locator("table th").evaluateAll((ths) => ths.map((t) => Math.round(t.getBoundingClientRect().right)));
  await expect.poll(async () => (await edges()).length).toBe(4);
  const start = await edges();
  const g = (await doc.locator("table th .me-col-resize").nth(1).boundingBox())!;
  const x = g.x + g.width / 2, y = g.y + 10;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.up();
  expect(await edges(), "a click").toEqual(start);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(x + i * 5, y);
  await expect.poll(async () => (await edges())[1]).toBe(start[1]! + 40);
  const dragged = await edges();
  expect(dragged[3], "the narrow table fills the page").toBeGreaterThan(start[3]! + 50);
  expect(await doc.locator(".me-table-scroll").evaluate((s) => s.scrollWidth - s.clientWidth), "and does not scroll").toBe(0);
  await p.mouse.up();
  await p.waitForTimeout(300);
  (await edges()).forEach((e, i) => expect(Math.abs(e - dragged[i]!), `column ${i + 1} after letting go`).toBeLessThanOrEqual(1));
});
