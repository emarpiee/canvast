import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { command, expect, test } from "./harness";
import { makePng } from "./png";

/**
 * The Notes view (src/planner): notes by folder, tag or property; every task of every note; boards whose cards are tasks; calendars
 * (.ics) with the dated tasks; alarms. Driven with real clicks, typing and drags; what each change saved is read back from its file.
 */

const today = (p: Page) => p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
const fileText = (p: Page, name: string) => p.evaluate((n) => window.__canvastDebug.plannerText(n), name);
const view = (p: Page) => p.locator("#notes-view");
const tab = (p: Page, id: string) => view(p).locator(`[data-tab="${id}"]`);

const BOARD = "---\n\nkanban-plugin: board\n\n---\n\n## To do\n\n- [ ] Sketch thumbnails\n- [ ] Pick a palette\n\n## Done\n\n**Complete**\n\n";
const ics = (day: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//test//EN\r\nX-WR-CALNAME:Studio\r\nBEGIN:VEVENT\r\nUID:life-drawing@test\r\nDTSTAMP:20260101T000000Z\r\nDTSTART:${day.replace(/-/g, "")}T180000\r\nDTEND:${day.replace(/-/g, "")}T200000\r\nSUMMARY:Life drawing\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;

test("the Notes view: notes by tag, tasks from every note added in plain words and ticked, a board's card dragged to Done, a calendar's day with its event and tasks, an alarm, and all of it turned off", async ({ app }) => {
  const p = app.page;
  const day = await today(p);
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "comic plan.md", mimeType: "text/markdown", buffer: Buffer.from(`---\ntags: [comic]\n---\n# Comic plan\n\n- [ ] Ink page 4 📅 ${day}\n- [x] Script ✅ ${day}\n`) },
    { name: "Shopping.md", mimeType: "text/markdown", buffer: Buffer.from("# Shopping\n\nInk and paper.\n") },
    { name: "Studio board.md", mimeType: "text/markdown", buffer: Buffer.from(BOARD) },
    { name: "Studio.ics", mimeType: "text/calendar", buffer: Buffer.from(ics(day)) },
  ]);
  await expect.poll(() => fileText(p, "Studio.ics")).toContain("Life drawing");
  // A folder with no note in it (here, nothing at all), made in the Library.
  await p.getByTestId("folder-new").click();
  await p.getByTestId("folder-name-input").fill("References");
  await p.getByTestId("folder-name-input").press("Enter");
  await expect(p.getByTestId("folder-tree").getByText("References")).toBeVisible();

  // Notes: all of them (the calendar is not a note), then by the tag; one opens in the notes editor beside the list.
  await p.getByTestId("view-notes").click();
  await expect(p.locator("body")).toHaveAttribute("data-view", "notes");
  await tab(p, "notes").click();
  await expect(view(p).locator(".pl-note")).toHaveCount(3);
  // The status bar (the Library's): the notes listed, and the list's order at its right.
  await expect(p.getByTestId("planner-statusbar")).toContainText("3 notes");
  await expect(view(p).locator(".pl-list-head [data-sort]")).toBeVisible();
  // The Library's sidebar, of notes only: its count is of the notes, and what is only the Library's (file types, similar pictures) is not there.
  await expect(view(p).locator('.assets-side [data-scope="all"]')).toContainText("All notes");
  await expect(view(p).locator('.assets-side [data-scope="all"] .side-n')).toHaveText("3");
  await expect(view(p).locator('.assets-side :is([data-sec="types"], [data-sec="ctags"], [data-scope="similar"])')).toHaveCount(0);
  await expect(view(p).locator(".assets-side").getByText("References"), "a folder with no note: under the line, folded at first").toHaveCount(0);
  await view(p).getByTestId("other-folders").click();
  const refs = view(p).locator('.assets-side .side-sep ~ li [data-scope^="folder:"]', { hasText: "References" });
  await expect(refs).toBeVisible();
  // A note dragged from the list onto it is filed there: the folder holds a note, so it is listed above the line.
  // (onto the row's middle, where its pin shows while the pointer is on it: the row takes it all the same)
  await view(p).locator(".pl-note").first().dragTo(refs);
  await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.catalogEntries())).filter((e) => e.state === "active" && (e.folderIds ?? []).length).map((e) => e.name), "the dragged note is filed in the folder").toHaveLength(1);
  await expect(view(p).locator('.assets-side .side-sep ~ li [data-scope^="folder:"]', { hasText: "References" })).toHaveCount(0);
  await expect(view(p).locator('.assets-side [data-scope^="folder:"]', { hasText: "References" })).toContainText("1");
  // Back and forth between the views, with a change while the Library shows: the sidebar is always the view's own, never stuck lent.
  const libSide = p.locator('.library-view .assets-side [data-scope="all"]');
  for (let i = 0; i < 3; i++) {
    await command(p, "go.library");
    if (i === 1) await p.getByTestId("assets-import-input").setInputFiles({ name: "swatch.png", mimeType: "image/png", buffer: makePng(4, 4, () => [200, 80, 40, 255]) });
    await expect(libSide, "the Library's own sidebar").toContainText("All items");
    await expect(view(p).locator(".assets-side")).toHaveCount(0);
    await command(p, "go.notes", { tab: "notes" });
    await expect(view(p).locator('.assets-side [data-scope="all"]')).toContainText("All notes");
  }
  // A note is listed by its heading (no title property), its file under it, its tags as chips: one filters the list, as the Library's sidebar does.
  const comic = view(p).locator(".pl-note").filter({ hasText: "comic plan.md" });
  await expect(comic.locator(".pl-note-title")).toHaveText("Comic plan");
  await comic.locator('[data-note-tag="comic"]').click();
  await expect(view(p).locator(".pl-note")).toHaveCount(1);
  await expect(view(p).locator('.assets-side [data-scope="tag:comic"]'), "the Library's own sidebar, its tag chosen").toHaveAttribute("aria-current", "true");
  await view(p).locator(".pl-note").click();
  await expect(view(p).locator(".pl-editor .cm-content")).toContainText("Ink page 4");
  // Its properties beside it, and hidden again.
  await view(p).locator("[data-details-toggle]").click();
  await expect(view(p).locator(".pl-details .asset-inspector")).toBeVisible();
  // Its Properties moved to the top of the note there, and back (as in the Library's viewer).
  await view(p).locator(".pl-details [data-testid='asset-props-in-note']").click();
  await expect(view(p).locator(".pl-editor .note-props-slot [data-testid='asset-notes']")).toHaveCount(1);
  await view(p).locator(".pl-editor .note-props-slot [data-testid='asset-props-in-note']").click();
  await expect(view(p).locator(".pl-editor .note-props-slot [data-testid='asset-notes']")).toHaveCount(0);
  await view(p).locator("[data-details-toggle]").click();
  await expect(view(p).locator(".pl-details")).toBeHidden();
  await view(p).locator('.assets-side [data-scope="all"]').click();
  await view(p).locator(".pl-search").fill("paper");
  await expect(view(p).locator(".pl-note")).toHaveCount(1);
  await expect(view(p).locator(".pl-note-title")).toHaveText("Shopping");
  // (what is selected is what a middle click pastes on Linux: none of it may land in the search, B74)
  await view(p).locator(".pl-search").selectText();
  await view(p).locator(".pl-search").press("Backspace");
  // Tabs and splits: a middle click (as Ctrl+click) opens a note in a new tab (the first stays open); a new note opens in a tab of its own, never in place
  // of the one open; the properties follow the focused tab; a tab dragged onto a note's right edge splits it there; its × closes it.
  const tabsOf = view(p).locator(".pl-ntab");
  const shown = view(p).locator(".pl-group.is-active .pl-tab-page:not([hidden]) .cm-content");
  await view(p).locator(".pl-note").filter({ hasText: "Shopping" }).click({ button: "middle" });
  await expect(tabsOf).toHaveCount(2);
  await expect(view(p).locator(".pl-search"), "a middle click is no paste into the search").toHaveValue("");
  await expect(shown).toContainText("paper");
  await expect(view(p).locator(".pl-note.is-open")).toHaveCount(2);
  await expect(view(p).locator(".pl-note.is-focused")).toContainText("Shopping");
  // Focus mode (the status bar's button): the note alone, the sidebar and the notes list hidden until it is pressed again.
  const focusBtn = p.getByTestId("planner-statusbar").locator("[data-notes-focus]");
  await focusBtn.click();
  await expect(focusBtn).toHaveAttribute("aria-pressed", "true");
  await expect(view(p).locator('[data-page="notes"] > .pl-list')).toBeHidden();
  await expect(view(p).locator('[data-page="notes"] > .pl-side')).toBeHidden();
  await expect(shown).toContainText("paper");
  await focusBtn.click();
  await expect(view(p).locator('[data-page="notes"] > .pl-list')).toBeVisible();
  await view(p).locator("[data-details-toggle]").first().click();
  await expect(view(p).locator(".pl-details")).toContainText("Shopping");
  await tabsOf.first().click();
  await expect(shown).toContainText("Ink page 4");
  await expect(view(p).locator(".pl-details")).not.toContainText("Shopping");
  await view(p).locator("[data-details-toggle]").first().click();
  await command(p, "planner.newNote", { name: "Thumbnails" });
  await expect(tabsOf).toHaveCount(3);
  await expect(tabsOf.filter({ hasText: /comic plan/i }), "the note open first is still open").toHaveCount(1);
  await tabsOf.filter({ hasText: "Shopping" }).dragTo(view(p).locator(".pl-group").first(), { targetPosition: { x: 600, y: 300 } });
  await expect(view(p).locator(".pl-split[data-dir='row'] > .pl-group")).toHaveCount(2);
  await expect(view(p).locator(".pl-group.is-active .pl-ntab")).toHaveText(["Shopping"]);
  await view(p).locator(".pl-group.is-active [data-tab-close]").click();
  await expect(view(p).locator(".pl-group")).toHaveCount(1);
  await expect(tabsOf).toHaveCount(2);
  // A pinned tab keeps its note: a note opened from the list goes to a tab of its own, and Ctrl+W leaves it.
  await command(p, "planner.pinTab", { name: "comic plan.md" });
  await expect(tabsOf.first()).toHaveClass(/is-pinned/);
  await tabsOf.first().click();
  await view(p).locator(".pl-note", { hasText: "Shopping" }).click();
  await expect(tabsOf.filter({ hasText: /comic plan/i }), "the pinned note stays open").toHaveCount(1);
  await expect(tabsOf).toHaveCount(3);
  await command(p, "planner.pinTab", { name: "comic plan.md", on: false });
  await expect(tabsOf.first()).not.toHaveClass(/is-pinned/);

  // Tasks: Today holds the dated task; a task typed in plain words is read as it is typed and lands on its day with its alarm and priority.
  await tab(p, "tasks").click();
  await expect(view(p).locator(".pl-task").filter({ hasText: "Ink page 4" })).toHaveCount(1);
  const quick = view(p).locator("[data-quick]");
  await quick.fill("Buy ink tomorrow 9am !high");
  await expect(view(p).locator(".pl-quick-read")).toContainText("Tomorrow");
  // (a second task added while the first one's inbox note is being made: one inbox, both in it, never a copy)
  await Promise.all([quick.press("Enter"), p.evaluate(() => window.__canvastDebug.runCommand("planner.addTask", { text: "Wash brushes" }, "test"))]);
  await expect.poll(async () => (await fileText(p, "Inbox.md")) ?? "").toContain("- [ ] Wash brushes");
  await expect.poll(async () => (await fileText(p, "Inbox.md")) ?? "").toContain("Buy ink");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.plannerRows().filter((r) => /^inbox/i.test(r.name)).length)).toBe(1);
  await view(p).locator('[data-list-pick="upcoming"]').click();
  const buy = view(p).locator(".pl-task").filter({ hasText: "Buy ink" });
  await expect(buy).toHaveCount(1);
  // (its file first: the list shows it once it is saved)
  await expect.poll(async () => (await fileText(p, "Inbox.md")) ?? "").toMatch(/- \[ \] Buy ink ⏫ 📅 \d{4}-\d\d-\d\d ⏰ \d{4}-\d\d-\d\d 09:00/);
  await expect(buy.locator(".pl-chip.is-p3")).toHaveCount(1);
  // A click opens it to edit: its priority set to low.
  await buy.locator(".pl-task-text").click();
  const taskDlg = p.getByTestId("task-dialog");
  await taskDlg.locator('[name="priority"]').selectOption("1");
  // (saved as it is changed: nothing to confirm)
  await expect.poll(async () => (await fileText(p, "Inbox.md")) ?? "").toMatch(/- \[ \] Buy ink 🔽/);
  await taskDlg.locator('button[value="close"]').click();
  // (from here each save stamps the note's created and modified dates, as many people have it: undo still takes a change back)
  await command(p, "settings.set", { key: "notes.autoDates", value: true });
  // Ticked in the list: its note says done, with today's date.
  await view(p).locator('[data-list-pick="today"]').click();
  await view(p).locator(".pl-task").filter({ hasText: "Ink page 4" }).locator(".pl-check").click();
  await expect.poll(() => fileText(p, "comic plan.md")).toContain(`- [x] Ink page 4 📅 ${day} ✅ ${day}`);
  // Undone and redone with the keys, the ticked checkbox still holding the focus (it is not a field): the note's words go back, then again.
  await p.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => fileText(p, "comic plan.md")).toContain(`- [ ] Ink page 4 📅 ${day}`);
  await p.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(() => fileText(p, "comic plan.md")).toContain(`- [x] Ink page 4 📅 ${day} ✅ ${day}`);
  // Tasks selected (Ctrl+click) and changed together from the bar: a priority for all of them; Escape lets them go.
  await view(p).locator('[data-list-pick="upcoming"]').click();
  // (first, a right click opens a task's menu where it is clicked, not at the row's far end)
  const inkText = view(p).locator(".pl-task").filter({ hasText: "Buy ink" }).locator(".pl-task-text");
  await expect(inkText).toBeVisible();
  const inkBox = (await inkText.boundingBox())!;
  await p.mouse.click(inkBox.x + 8, inkBox.y + inkBox.height / 2, { button: "right" });
  const taskMenuBox = (await p.getByRole("menu", { name: "Task" }).boundingBox())!;
  expect(Math.abs(taskMenuBox.x - (inkBox.x + 8))).toBeLessThan(24);
  await p.keyboard.press("Escape");
  await view(p).locator(".pl-task").filter({ hasText: "Buy ink" }).locator(".pl-task-text").click({ modifiers: ["ControlOrMeta"] });
  await expect(view(p).locator(".pl-batch-count")).toHaveText("1 task selected");
  await view(p).locator('[data-batch="priority"]').click();
  await p.getByRole("menuitem", { name: /^High/ }).click();
  await expect(view(p).locator(".pl-task").filter({ hasText: "Buy ink" }).locator(".pl-chip.is-p3")).toHaveCount(1);
  await expect(view(p).locator(".pl-batch")).toHaveCount(0);
  // (the Notes view is left and come back to from the Tasks page: never kept in it)
  await command(p, "go.canvas");
  await expect(p.locator("body")).toHaveAttribute("data-view", "canvas");
  await command(p, "go.tasks");
  await expect(p.locator("body")).toHaveAttribute("data-view", "notes");

  // Boards: a card dragged into the Done column is moved there in the file and ticked.
  await tab(p, "boards").click();
  await expect(p.getByTestId("planner-statusbar")).toContainText("cards");
  // Three kanbans made at once, each with its own title and file (that the list never shows more or fewer: desktop.spec.ts). One renamed:
  // its title changes, its file does not; undo gives the title back.
  const kanbans = () => p.evaluate(() => window.__canvastDebug.plannerRows().filter((r) => /^kanban-/.test(r.name)).map((r) => r.label).sort());
  await p.evaluate(() => Promise.all([1, 2, 3].map(() => window.__canvastDebug.runCommand("planner.newBoard", {}, "test"))));
  expect(await kanbans()).toEqual(["Kanban", "Kanban 2", "Kanban 3"]);
  const second = (await view(p).locator("[data-board-pick]").filter({ hasText: "Kanban 2" }).getAttribute("data-board-pick"))!;
  await command(p, "planner.renameBoard", { board: second, name: "Chapter 1: ink" });
  expect(await kanbans()).toEqual(["Chapter 1: ink", "Kanban", "Kanban 3"]);
  await command(p, "planner.undo");
  await expect.poll(kanbans).toEqual(["Kanban", "Kanban 2", "Kanban 3"]);
  await view(p).locator("[data-board-pick]").filter({ hasText: "Studio board" }).click();
  const card = view(p).locator(".pl-card").filter({ hasText: "Sketch thumbnails" });
  // Held and dragged with the pointer (both browsers): its place shows while it is held, the others make room.
  const from = (await card.boundingBox())!, to = (await view(p).locator('[data-cards="1"]').boundingBox())!;
  await p.mouse.move(from.x + 20, from.y + 10);
  await p.mouse.down();
  await p.mouse.move(from.x + 40, from.y + 30, { steps: 3 });
  await p.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 6 });
  await expect(view(p).locator('[data-cards="1"] .pl-card.is-placeholder'), "where it lands, shown before it is let go").toHaveCount(1);
  await p.mouse.up();
  await expect.poll(() => fileText(p, "Studio board.md")).toMatch(/## Done\n\n\*\*Complete\*\*\n- \[x\] Sketch thumbnails/);
  // A card added at the end of a column, written in place (as CryptPad's kanban): Enter adds it and starts the next, Escape stops.
  await view(p).locator('[data-add-card="0"]:not([data-top])').click();
  await view(p).locator(".pl-card.is-new input").fill("Ink cover");
  await view(p).locator(".pl-card.is-new input").press("Enter");
  await expect.poll(() => fileText(p, "Studio board.md")).toMatch(/- \[ \] Pick a palette\n- \[ \] Ink cover/);
  await expect(view(p).locator(".pl-card.is-new input")).toBeFocused();
  await view(p).locator(".pl-card.is-new input").press("Escape");
  await expect(view(p).locator(".pl-card.is-new")).toHaveCount(0);
  // One at the top.
  await view(p).locator('[data-add-card="0"][data-top]').click();
  await view(p).locator(".pl-card.is-new input").fill("Warm up");
  await view(p).locator(".pl-card.is-new input").press("Escape");
  await view(p).locator('[data-add-card="0"][data-top]').click();
  await view(p).locator(".pl-card.is-new input").fill("Warm up");
  await view(p).locator(".pl-card.is-new input").blur();
  await expect.poll(() => fileText(p, "Studio board.md")).toMatch(/## To do\n\n- \[ \] Warm up\n/);
  // A card's title renamed in place by a click on it; Escape keeps the words, as in CryptPad (nothing is left half written).
  await view(p).locator(".pl-card-text", { hasText: "Warm up" }).click();
  await view(p).locator(".pl-card .pl-edit-in").fill("Warm-up sketches");
  await view(p).locator(".pl-card .pl-edit-in").press("Escape");
  await expect.poll(() => fileText(p, "Studio board.md")).toContain("- [ ] Warm-up sketches\n");
  await expect(view(p).locator(".pl-card-text", { hasText: "Warm-up sketches" })).toHaveCount(1);
  // A card opened by a click (a card, not a task): its content written in the notes editor (two paragraphs), a tag and a colour.
  await view(p).locator(".pl-card").filter({ hasText: "Ink cover" }).locator("[data-card-edit]").click();
  const cardDlg = p.getByTestId("card-dialog");
  await cardDlg.locator(".cm-content").click();
  // (Ctrl+Z in the card's words is the words' own: what was typed is taken back there, the kanban's last change is left alone)
  await p.keyboard.type("oops");
  await p.keyboard.press("ControlOrMeta+z");
  await expect(cardDlg.locator(".cm-content")).not.toContainText("oops");
  await expect.poll(() => fileText(p, "Studio board.md")).toContain("- [ ] Warm-up sketches\n");
  await p.keyboard.type("Blue and **gold**");
  await p.keyboard.press("Enter");
  await p.keyboard.press("Enter");
  await p.keyboard.type("Second");
  await cardDlg.locator('[name="tag"]').fill("cover");
  await cardDlg.locator('[name="tag"]').press("Enter");
  await cardDlg.locator('[data-colour="#e5484d"]').click();
  await cardDlg.locator('button[value="close"]').click();
  await expect.poll(() => fileText(p, "Studio board.md")).toMatch(/- \[ \] Ink cover #cover <!--colour:#e5484d-->\n {4}Blue and \*\*gold\*\*\n {4}\n {4}Second/);
  // Its content drawn on the card, its tag a chip, its colour on it.
  const inked = view(p).locator(".pl-card").filter({ hasText: "Ink cover" });
  await expect(inked.locator(".pl-card-more strong")).toHaveText("gold");
  await expect(inked.locator(".pl-card-tags .pl-card-tag")).toHaveText("cover");
  await expect(inked).toHaveClass(/has-colour/);
  // Its tag at the top shows only the cards with it (the others hidden), and all again when clicked again.
  const allCards = await view(p).locator(".pl-card:visible").count();
  await view(p).locator('[data-board-tag="cover"]').click();
  await expect(view(p).locator(".pl-card:visible")).toHaveCount(1);
  await view(p).locator('[data-board-tag="cover"]').click();
  await expect(view(p).locator(".pl-card:visible")).toHaveCount(allCards);
  // A column renamed in place.
  await view(p).locator('[data-col="0"] [data-col-rename]').click();
  await view(p).locator(".pl-col .pl-edit-in").fill("Ideas");
  await view(p).locator(".pl-col .pl-edit-in").press("Enter");
  await expect.poll(() => fileText(p, "Studio board.md")).toContain("## Ideas");
  // A column sized at its edge (the arrow keys move it as a drag), kept when the kanban is drawn again.
  const colW = () => view(p).locator('[data-col="0"]').evaluate((e) => e.getBoundingClientRect().width);
  const w0 = await colW();
  await view(p).locator('[data-col-grip="Ideas"]').focus();
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  await expect.poll(colW).toBeGreaterThan(w0 + 20);
  // A kanban from CryptPad (its .json) imported as a kanban note, and shown.
  await command(p, "planner.importBoard", { name: "From CryptPad.json", text: JSON.stringify({ list: [1], data: { 1: { id: 1, title: "Pages", item: [2] } }, items: { 2: { id: 2, title: "Page 1", body: "Pencils **done**" } } }) });
  await expect.poll(() => fileText(p, "From CryptPad")).toContain("## Pages\n\n- [ ] Page 1\n    Pencils **done**");
  await expect(view(p).locator(".pl-card-more strong")).toHaveText("done");
  // Moved to another kanban: a card dragged onto that kanban in the sidebar lands in its first column (it has no "Pages"); the column
  // itself, moved by its command, goes after the other kanban's columns.
  const studioRow = view(p).locator("[data-board-pick]").filter({ hasText: "Studio board" });
  const page1 = (await view(p).locator(".pl-card").filter({ hasText: "Page 1" }).boundingBox())!;
  const dropAt = (await studioRow.boundingBox())!;
  await p.mouse.move(page1.x + 20, page1.y + 10);
  await p.mouse.down();
  await p.mouse.move(page1.x + 30, page1.y + 20, { steps: 3 });
  await p.mouse.move(dropAt.x + dropAt.width / 2, dropAt.y + dropAt.height / 2, { steps: 8 });
  await expect(studioRow).toHaveClass(/is-drop/);
  // (the sidebar drawn again under the still pointer: still marked, and still where it goes, B75)
  await studioRow.evaluate((row) => row.classList.remove("is-drop"));
  await expect(studioRow).toHaveClass(/is-drop/);
  await p.mouse.up();
  await expect.poll(() => fileText(p, "Studio board.md")).toContain("- [ ] Page 1\n    Pencils **done**");
  await expect.poll(() => fileText(p, "From CryptPad")).not.toContain("Page 1");
  const fromHash = (await view(p).locator("[data-board-pick]").filter({ hasText: "From CryptPad" }).getAttribute("data-board-pick"))!;
  await command(p, "planner.moveToBoard", { board: fromHash, to: (await studioRow.getAttribute("data-board-pick"))!, col: 0 });
  await expect.poll(() => fileText(p, "Studio board.md")).toContain("## Pages");
  await expect.poll(() => fileText(p, "From CryptPad")).not.toContain("## Pages");
  // (one undo takes back both kanbans' change; redo makes it again)
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await p.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => fileText(p, "From CryptPad")).toContain("## Pages");
  await expect.poll(() => fileText(p, "Studio board.md")).not.toContain("## Pages");
  await p.keyboard.press("ControlOrMeta+y");
  await expect.poll(() => fileText(p, "Studio board.md")).toContain("## Pages");

  // Calendar: today holds the event and the dated task; an event made by a double-click on a day is saved into the calendar file.
  await tab(p, "calendar").click();
  const cell = view(p).locator(`.pl-day[data-day="${day}"]`);
  await expect(cell.locator(".pl-ev").filter({ hasText: "Life drawing" })).toHaveCount(1);
  await expect(cell.locator(".pl-ev.is-task").filter({ hasText: "Ink page 4" })).toHaveCount(1);
  // (on the day's number: always there, never an event nor a button)
  await cell.locator(".pl-day-n").dblclick();
  const dlg = p.getByTestId("event-dialog");
  await dlg.locator('[name="title"]').fill("Figure class");
  await dlg.locator('[name="alarm"]').selectOption("15");
  await dlg.locator("button[value=ok]").click();
  await expect.poll(() => fileText(p, "Studio.ics")).toMatch(/SUMMARY:Figure class[\s\S]*TRIGGER:-PT15M/);
  await expect(cell.locator(".pl-ev").filter({ hasText: "Figure class" })).toHaveCount(1);
  await expect(dlg).toBeHidden();
  // A calendar renamed and coloured from its ⋯ (in its file); the day's note opened from its mark on the month.
  const calHash = await p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === "Studio.ics")!.hash));
  await command(p, "planner.renameCalendar", { calendar: calHash, name: "Studio classes" });
  await command(p, "planner.calendarColour", { calendar: await p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === "Studio.ics")!.hash)), colour: "#30a46c" });
  await expect.poll(() => fileText(p, "Studio.ics")).toMatch(/X-WR-CALNAME:Studio classes[\s\S]*X-CANVAST-COLOR:#30a46c/);
  await expect(view(p).locator(".pl-cal-row").filter({ hasText: "Studio classes" })).toHaveCount(1);

  // An alarm rings as a notice that stays until it is answered.
  await command(p, "planner.tryAlarm");
  const alarm = p.locator('#notices [data-notice^="alarm:"]');
  await expect(alarm).toBeVisible();
  await alarm.locator(".notice-close").click();
  await expect(alarm).toHaveCount(0);

  // Every note, kanban and calendar is a file of the library.
  await command(p, "go.library");
  await expect(p.locator('[data-testid="asset-card"]')).toHaveCount(11); // (the four files, the picture, Thumbnails, the kanban from CryptPad and the three made at once)
});

test("a calendar's first event, with no calendar yet: a double-click on a day makes the calendar and opens the event dialog", async ({ app }) => {
  const p = app.page;
  const day = await today(p);
  await command(p, "go.notes", { tab: "calendar" });
  const cell = view(p).locator(`.pl-day[data-day="${day}"]`);
  await cell.dblclick({ position: { x: 4, y: 4 } });
  const dlg = p.getByTestId("event-dialog");
  await expect(dlg).toBeVisible();
  await dlg.locator('[name="title"]').fill("Life drawing");
  await dlg.locator("button[value=ok]").click();
  await expect(cell.locator(".pl-ev").filter({ hasText: "Life drawing" })).toHaveCount(1);
});

test("hidden notes beside the others while the hidden items are open: a part of the sidebar for the other kind, gone once locked", async ({ app }) => {
  const p = app.page;
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (a save keeps the note's name: Name from title is tested on its own)
  const notes = view(p).locator(".pl-note[data-note]");
  // Two notes, one of them hidden, and a password.
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "plain.md", mimeType: "text/markdown", buffer: Buffer.from("# Plain\n\nOut in the open.\n") },
    { name: "secret.md", mimeType: "text/markdown", buffer: Buffer.from("# Secret\n\nKept apart.\n") },
  ]);
  const secretCard = p.locator('[data-testid="asset-card"]', { hasText: /secret/i });
  await secretCard.click();
  await p.getByTestId("asset-hide").click();
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: /Privacy/ }).click();
  await p.getByTestId("hidden-pw-set").click();
  for (let i = 0; i < 2; i++) {
    await p.getByTestId("prompt-input").fill("secret");
    await p.getByTestId("prompt-ok").click();
  }
  // Hidden mode, kept on outside the library: the Notes view lists both, and its sidebar has the other kind's part.
  await command(p, "go.library");
  await p.getByTestId("assets-search").fill("hidden:");
  await expect.poll(async () => (await p.getByTestId("hidden-mode-bar").isVisible()) || (await p.getByTestId("prompt-input").isVisible())).toBe(true); // (the password may be asked for a moment later)
  if (await p.getByTestId("prompt-input").isVisible()) (await p.getByTestId("prompt-input").fill("secret"), await p.getByTestId("prompt-ok").click());
  await expect(p.getByTestId("hidden-mode-bar")).toBeVisible();
  await p.getByTestId("hidden-mode-stay").click();
  await command(p, "go.notes");
  await expect(notes).toHaveCount(2);
  await expect(notes.filter({ hasText: "Secret" }).locator(".pl-note-title svg")).toHaveCount(1); // (its closed eye)
  // (in the same cards, under a line of their own: no card of their own)
  await expect(view(p).getByTestId("kind-line-views")).toBeVisible();
  await expect(view(p).locator('[data-sec^="other"]')).toHaveCount(0);
  await view(p).locator('[data-scope="other:all"]').click();
  await expect(notes).toHaveCount(1);
  await expect(notes).toContainText("Plain");
  // A note made there is of that kind: not hidden. (Notes open to read, as the app's default: a new one opens to write in all the same, B80)
  await p.evaluate(() => window.__canvastDebug.setSetting("notes.editorMode", "preview"));
  await view(p).locator("[data-new-note]").first().click();
  await expect(notes).toHaveCount(2);
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.plannerRows().filter((r) => r.name.startsWith("Untitled")).map((r) => !!r.hidden))).toEqual([false]);
  await expect(view(p).getByRole("button", { name: /^Close Untitled/ })).toBeVisible(); // (it opens once made, in this view; gone to the Library sooner, the app stays there: B78, below)
  // Ready to type in at once (B80): the focus in its words, the caret after its heading.
  await expect(view(p).locator(".pl-group.is-active .pl-tab-page:not([hidden]) .cm-content")).toBeFocused();
  await p.keyboard.type("First line");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.notesAsText().find((n) => n.name.startsWith("Untitled"))?.text)).toMatch(/^# Untitled\n+First line\s*$/);
  await command(p, "notes.save");
  // Out of hidden mode, the hidden items locked: the part is gone, and so is the hidden note.
  await command(p, "go.library");
  await p.getByTestId("hidden-mode-exit").click();
  await command(p, "go.notes");
  await expect(view(p).getByTestId("kind-line-views")).toHaveCount(0);
  await expect(view(p).locator('[data-scope="other:all"]')).toHaveCount(0);
  await expect(notes.filter({ hasText: "Secret" })).toHaveCount(0);
  expect(app.consoleErrors).toEqual([]);
});

test("several cards and several kanbans selected: cards moved, dragged and deleted together, kanbans deleted together, each taken back by one undo", async ({ app }) => {
  const p = app.page;
  await command(p, "go.kanban");
  const json = JSON.stringify({ list: [1, 2], data: { 1: { id: 1, title: "Pages", item: [1, 2, 3, 4] }, 2: { id: 2, title: "Inked", item: [] } }, items: Object.fromEntries([1, 2, 3, 4].map((n) => [n, { id: n, title: `Page ${n}` }])) });
  await command(p, "planner.importBoard", { name: "Chapter one.json", text: json });
  const card = (n: number) => view(p).locator(".pl-card").filter({ hasText: `Page ${n}` });
  const cardsIn = (col: number) => view(p).locator(`[data-cards="${col}"] .pl-card-text`).allTextContents();
  // Two selected by their titles (no rename starts), moved by the bar: one undo.
  await card(1).locator(".pl-card-text").click({ modifiers: ["ControlOrMeta"] });
  await card(3).locator(".pl-card-text").click({ modifiers: ["ControlOrMeta"] });
  await expect(view(p).locator(".pl-card.is-picked")).toHaveCount(2);
  await expect(view(p).locator(".pl-edit-in")).toHaveCount(0);
  await view(p).locator('[data-cards-do="move"]').click();
  await p.getByRole("menu", { name: "Move" }).getByText("Inked").click();
  await expect.poll(() => cardsIn(1)).toEqual(["Page 1", "Page 3"]);
  expect(await cardsIn(0)).toEqual(["Page 2", "Page 4"]);
  await command(p, "planner.undo");
  await expect.poll(() => cardsIn(0)).toEqual(["Page 1", "Page 2", "Page 3", "Page 4"]);
  // A range dragged by one of them: they all go.
  await card(1).click({ modifiers: ["ControlOrMeta"], position: { x: 4, y: 4 } });
  await card(2).click({ modifiers: ["Shift"], position: { x: 4, y: 4 } });
  const from = (await card(2).boundingBox())!, to = (await view(p).locator('[data-cards="1"]').boundingBox())!;
  await p.mouse.move(from.x + 20, from.y + 5);
  await p.mouse.down();
  await p.mouse.move(from.x + 40, from.y + 15, { steps: 3 });
  await p.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 8 });
  await p.mouse.up();
  await expect.poll(() => cardsIn(1)).toEqual(["Page 1", "Page 2"]);
  // Every card, deleted with the key: one undo.
  await card(3).click({ modifiers: ["ControlOrMeta"], position: { x: 4, y: 4 } });
  await p.keyboard.press("ControlOrMeta+a");
  await expect(view(p).locator(".pl-card.is-picked")).toHaveCount(4);
  await p.keyboard.press("Delete");
  await p.getByTestId("confirm-ok").click();
  await expect(view(p).locator(".pl-card")).toHaveCount(0);
  await p.keyboard.press("ControlOrMeta+z");
  await expect(view(p).locator(".pl-card")).toHaveCount(4);
  // Kanbans: two of three selected and deleted; the one shown is not touched; one undo brings both back, cards and all.
  await command(p, "planner.importBoard", { name: "Chapter two.json", text: json });
  await command(p, "planner.importBoard", { name: "Chapter three.json", text: json });
  const names = () => view(p).locator('[data-side="boards"] .pl-side-name').allTextContents();
  const kanban = (name: string) => view(p).locator("[data-board-pick]").filter({ hasText: name });
  await kanban("Chapter one").click({ modifiers: ["ControlOrMeta"] });
  await kanban("Chapter two").click({ modifiers: ["ControlOrMeta"] });
  await expect(view(p).locator(".pl-board-title")).toHaveText("Chapter three");
  await view(p).locator('[data-boards="remove"]').click();
  await expect(p.getByRole("dialog")).toContainText("8 cards");
  await p.getByTestId("confirm-ok").click();
  await expect.poll(names).toEqual(["Chapter three"]);
  await command(p, "planner.undo");
  await expect.poll(names).toEqual(["Chapter one", "Chapter three", "Chapter two"]);
  await expect.poll(() => fileText(p, "Chapter one")).toContain("- [ ] Page 4");
  // A kanban file imported into the kanban shown, from its own Import: its cards join the column of the same name, a new column comes
  // after; no kanban is made. Its Export gives the kanban as a .json, the cards added in it.
  await kanban("Chapter three").click();
  await expect(view(p).locator(".pl-board-title")).toHaveText("Chapter three");
  const more = JSON.stringify({ list: [1, 2], data: { 1: { id: 1, title: "pages", item: [5] }, 2: { id: 2, title: "Lettered", item: [6] } }, items: { 5: { id: 5, title: "Page 5" }, 6: { id: 6, title: "Page 6" } } });
  const [chooser] = await Promise.all([p.waitForEvent("filechooser"), view(p).locator("[data-board-import]").click()]);
  await chooser.setFiles({ name: "More pages.json", mimeType: "application/json", buffer: Buffer.from(more) });
  await expect.poll(() => cardsIn(0)).toEqual(["Page 1", "Page 2", "Page 3", "Page 4", "Page 5"]);
  await expect.poll(() => view(p).locator(".pl-board-wrap [data-cards]").count()).toBe(3);
  expect(await cardsIn(2)).toEqual(["Page 6"]);
  expect(await names()).toEqual(["Chapter one", "Chapter three", "Chapter two"]);
  await view(p).locator("[data-board-export]").click();
  const [dl] = await Promise.all([p.waitForEvent("download"), p.locator(".pop-menu").getByText("Kanban JSON (.json)").click()]);
  expect(dl.suggestedFilename()).toBe("Chapter three.json");
  const out = JSON.parse(await readFile(await dl.path(), "utf8")) as { items: Record<string, { title: string }> };
  expect(Object.values(out.items).map((x) => x.title)).toEqual(["Page 1", "Page 2", "Page 3", "Page 4", "Page 5", "Page 6"]);
  expect(app.consoleErrors).toEqual([]);
});

test("a note deleted closes in its tabs, from the Notes view or the Library; words not saved are asked about first, or keep it (B79)", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "sketch.md", mimeType: "text/markdown", buffer: Buffer.from("# Sketch\n\nLoose lines.\n") },
    { name: "palette.md", mimeType: "text/markdown", buffer: Buffer.from("# Palette\n\nWarm ochre.\n") },
  ]);
  await command(p, "go.notes");
  const notes = view(p).locator(".pl-note[data-note]");
  const closeTab = (name: string) => view(p).getByRole("button", { name: new RegExp(`^Close ${name}`, "i") });
  const words = view(p).locator(".pl-group.is-active .pl-tab-page:not([hidden]) .cm-content");
  const deleteInList = async (name: string) => {
    await notes.filter({ hasText: name }).click({ button: "right" });
    await p.locator(".pop-menu").getByText("Delete", { exact: true }).click();
    await p.getByTestId("confirm-ok").click();
  };
  // From the Notes view's list: its tab closes with it.
  await notes.filter({ hasText: "Sketch" }).click();
  await expect(closeTab("Sketch")).toBeVisible();
  await deleteInList("Sketch");
  await expect(notes).toHaveCount(1);
  await expect(closeTab("Sketch")).toHaveCount(0);
  // From the Library, with words typed and not saved: not deleted, said why; the tab and its words stay.
  await notes.filter({ hasText: "Palette" }).click();
  await words.click();
  await p.keyboard.press("ControlOrMeta+End");
  await p.keyboard.type(" Cool shadows.");
  await command(p, "go.library");
  const card = p.locator('[data-testid="asset-card"]', { hasText: /palette/i });
  await card.click();
  await p.getByTestId("asset-delete").click();
  await p.getByTestId("confirm-ok").click();
  await expect(p.getByTestId("assets-status")).toContainText("open in the Notes view with changes not saved");
  await expect(card).toHaveCount(1);
  await command(p, "go.notes");
  await expect(closeTab("Palette")).toBeVisible();
  await expect(words).toContainText("Cool shadows.");
  // From the Notes view: they are asked about first; saved, the note goes with them, and undo brings it back with them.
  await deleteInList("Palette");
  await expect(p.getByTestId("choose-dialog")).toContainText("has changes that are not saved");
  await p.getByTestId("choose-dialog").getByLabel("Save them").check();
  await p.getByTestId("choose-dialog").getByRole("button", { name: "Go on" }).click();
  await expect(notes).toHaveCount(0);
  await expect(closeTab("Palette")).toHaveCount(0);
  await command(p, "planner.undo");
  await expect.poll(() => fileText(p, "palette.md")).toContain("Cool shadows.");
  // Saved and open, deleted from the Library: its tab closes too.
  await notes.filter({ hasText: "Palette" }).click();
  await expect(closeTab("Palette")).toBeVisible();
  await command(p, "go.library");
  await card.click();
  await p.getByTestId("asset-delete").click();
  await p.getByTestId("confirm-ok").click();
  await expect(card).toHaveCount(0);
  await command(p, "go.notes");
  await expect(closeTab("Palette")).toHaveCount(0);
  // + Note, then the Library chosen at once, before the note is written (B78): the app stays in the Library; the note is in the list.
  await view(p).locator("[data-new-note]").first().click();
  await command(p, "go.library");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.plannerRows().filter((r) => r.name.startsWith("Untitled")).length)).toBe(1);
  await p.waitForTimeout(300); // (where the note's tab would have taken the app back)
  await expect(view(p)).toBeHidden();
  await expect(p.locator('[data-testid="asset-card"]', { hasText: /untitled/i })).toHaveCount(1);
  expect(app.consoleErrors).toEqual([]);
});
