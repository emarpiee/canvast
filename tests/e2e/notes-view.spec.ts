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
  await expect(p.getByTestId("planner-statusbar").locator("[data-sort]")).toBeVisible();
  // The Library's sidebar, of notes only: its count is of the notes, and what is only the Library's (file types, similar pictures) is not there.
  await expect(view(p).locator('.assets-side [data-scope="all"]')).toContainText("All notes");
  await expect(view(p).locator('.assets-side [data-scope="all"] .side-n')).toHaveText("3");
  await expect(view(p).locator('.assets-side :is([data-sec="types"], [data-sec="ctags"], [data-scope="similar"])')).toHaveCount(0);
  await expect(view(p).locator(".assets-side").getByText("References"), "a folder with no note: under the line, folded at first").toHaveCount(0);
  await view(p).getByTestId("other-folders").click();
  const refs = view(p).locator('.assets-side .side-sep ~ li [data-scope^="folder:"]', { hasText: "References" });
  await expect(refs).toBeVisible();
  // A note dragged from the list onto it is filed there: the folder holds a note, so it is listed above the line.
  const dragged = await view(p).locator(".pl-note").first().getAttribute("data-note");
  // (what the drop met, for a failure to say: the drag's types and target, and whether the note dragged is in the library)
  await p.evaluate(() => {
    const w = window as unknown as { dropSeen: string[] };
    w.dropSeen = [];
    for (const k of ["dragstart", "dragover", "drop", "dragend"]) window.addEventListener(k, (e) => { const d = e as DragEvent; if (k !== "dragover" || w.dropSeen.at(-1)?.startsWith("dragover") !== true) w.dropSeen.push(`${k} ${(e.target as Element)?.closest?.("[data-scope], .pl-note")?.getAttribute("data-scope") ?? (e.target as Element)?.className} [${[...(d.dataTransfer?.types ?? [])].join(",")}] ${e.defaultPrevented}`); });
  });
  await view(p).locator(".pl-note").first().dragTo(refs);
  const seen = await p.evaluate(() => (window as unknown as { dropSeen: string[] }).dropSeen);
  const inLibrary = (await p.evaluate(() => window.__canvastDebug.catalogEntries())).some((e) => e.hash === dragged && e.state === "active");
  console.log(`drop seen: ${JSON.stringify(seen)}; dragged ${dragged} in the library: ${inLibrary}`);
  await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.catalogEntries())).filter((e) => e.state === "active" && (e.folderIds ?? []).length).map((e) => e.name), "the dragged note is filed in the folder").toHaveLength(1);
  expect(dragged).toBeTruthy();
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
  await view(p).locator(".pl-search").fill("");
  // Tabs and splits: Ctrl+click opens a note in a new tab (the first stays open); a new note opens in a tab of its own, never in place
  // of the one open; the properties follow the focused tab; a tab dragged onto a note's right edge splits it there; its × closes it.
  const tabsOf = view(p).locator(".pl-ntab");
  const shown = view(p).locator(".pl-group.is-active .pl-tab-page:not([hidden]) .cm-content");
  await view(p).locator(".pl-note").filter({ hasText: "Shopping" }).click({ modifiers: ["ControlOrMeta"] });
  await expect(tabsOf).toHaveCount(2);
  await expect(shown).toContainText("paper");
  await expect(view(p).locator(".pl-note.is-open")).toHaveCount(2);
  await expect(view(p).locator(".pl-note.is-focused")).toContainText("Shopping");
  await view(p).locator("[data-details-toggle]").first().click();
  await expect(view(p).locator(".pl-details")).toContainText("Shopping");
  await tabsOf.first().click();
  await expect(shown).toContainText("Ink page 4");
  await expect(view(p).locator(".pl-details")).not.toContainText("Shopping");
  await view(p).locator("[data-details-toggle]").first().click();
  await command(p, "planner.newNote", { name: "Thumbnails" });
  await expect(tabsOf).toHaveCount(3);
  await expect(tabsOf.filter({ hasText: "Ink" }), "the note open first is still open").toHaveCount(1);
  await tabsOf.filter({ hasText: "Shopping" }).dragTo(view(p).locator(".pl-group").first(), { targetPosition: { x: 600, y: 300 } });
  await expect(view(p).locator(".pl-split[data-dir='row'] > .pl-group")).toHaveCount(2);
  await expect(view(p).locator(".pl-group.is-active .pl-ntab")).toHaveText(["Shopping"]);
  await view(p).locator(".pl-group.is-active [data-tab-close]").click();
  await expect(view(p).locator(".pl-group")).toHaveCount(1);
  await expect(tabsOf).toHaveCount(2);

  // Tasks: Today holds the dated task; a task typed in plain words is read as it is typed and lands on its day with its alarm and priority.
  await tab(p, "tasks").click();
  await expect(view(p).locator(".pl-task").filter({ hasText: "Ink page 4" })).toHaveCount(1);
  const quick = view(p).locator("[data-quick]");
  await quick.fill("Buy ink tomorrow 9am !high");
  await expect(view(p).locator(".pl-quick-read")).toContainText("Tomorrow");
  await quick.press("Enter");
  await view(p).locator('[data-list-pick="upcoming"]').click();
  const buy = view(p).locator(".pl-task").filter({ hasText: "Buy ink" });
  await expect(buy).toHaveCount(1);
  await expect(buy.locator(".pl-chip.is-p3")).toHaveCount(1);
  await expect.poll(async () => (await fileText(p, "Inbox.md")) ?? "").toMatch(/- \[ \] Buy ink ⏫ 📅 \d{4}-\d\d-\d\d ⏰ \d{4}-\d\d-\d\d 09:00/);
  // A click opens it to edit: its priority set to low.
  await buy.locator(".pl-task-text").click();
  const taskDlg = p.getByTestId("task-dialog");
  await taskDlg.locator('[name="priority"]').selectOption("1");
  // (saved as it is changed: nothing to confirm)
  await expect.poll(async () => (await fileText(p, "Inbox.md")) ?? "").toMatch(/- \[ \] Buy ink 🔽/);
  await taskDlg.locator('button[value="close"]').click();
  // Ticked in the list: its note says done, with today's date.
  await view(p).locator('[data-list-pick="today"]').click();
  await view(p).locator(".pl-task").filter({ hasText: "Ink page 4" }).locator(".pl-check").click();
  await expect.poll(() => fileText(p, "comic plan.md")).toContain(`- [x] Ink page 4 📅 ${day} ✅ ${day}`);

  // Boards: a card dragged into the Done column is moved there in the file and ticked.
  await tab(p, "boards").click();
  await expect(p.getByTestId("planner-statusbar")).toContainText("cards");
  const card = view(p).locator(".pl-card").filter({ hasText: "Sketch thumbnails" });
  // shortcut: Playwright's drag reaches the board's drag events in Chromium only; in Firefox the move is checked through its command (planner.moveCard). Upgrade when Playwright's Firefox drag does.
  if (test.info().project.name === "firefox") await command(p, "planner.moveCard", { board: await p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === "Studio board.md")!.hash)), fromCol: 0, fromCard: 0, toCol: 1, toCard: 0 });
  else await card.dragTo(view(p).locator('[data-cards="1"]'));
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
  // A card's title renamed in place by a click on it.
  await view(p).locator(".pl-card-text", { hasText: "Warm up" }).click();
  await view(p).locator(".pl-card .pl-col-name").fill("Warm-up sketches");
  await view(p).locator(".pl-card .pl-col-name").press("Escape");
  await expect(view(p).locator(".pl-card-text", { hasText: "Warm up" })).toHaveCount(1);
  await view(p).locator(".pl-card-text", { hasText: "Warm up" }).click();
  await view(p).locator(".pl-card .pl-col-name").fill("Warm-up sketches");
  await view(p).locator(".pl-card .pl-col-name").press("Tab");
  await expect.poll(() => fileText(p, "Studio board.md")).toContain("- [ ] Warm-up sketches\n");
  // A card opened by a click (a card, not a task): its content written in the notes editor (two paragraphs), a tag and a colour.
  await view(p).locator(".pl-card").filter({ hasText: "Ink cover" }).locator("[data-card-edit]").click();
  const cardDlg = p.getByTestId("card-dialog");
  await cardDlg.locator(".cm-content").click();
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
  await expect(inked.locator(".pl-card-tags .tag-chip")).toHaveText("#cover");
  await expect(inked).toHaveClass(/has-colour/);
  // A column renamed in place.
  await view(p).locator('[data-col="0"] [data-col-rename]').click();
  await view(p).locator(".pl-col-name").fill("Ideas");
  await view(p).locator(".pl-col-name").press("Enter");
  await expect.poll(() => fileText(p, "Studio board.md")).toContain("## Ideas");
  // A column sized at its edge (the arrow keys move it as a drag), kept when the kanban is drawn again.
  const colW = () => view(p).locator('[data-col="0"]').evaluate((e) => e.getBoundingClientRect().width);
  const w0 = await colW();
  await view(p).locator('[data-col-grip="Ideas"]').focus();
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  await expect.poll(colW).toBeGreaterThan(w0 + 20);

  // Calendar: today holds the event and the dated task; an event made by a double-click on a day is saved into the calendar file.
  await tab(p, "calendar").click();
  const cell = view(p).locator(`.pl-day[data-day="${day}"]`);
  await expect(cell.locator(".pl-ev").filter({ hasText: "Life drawing" })).toHaveCount(1);
  await expect(cell.locator(".pl-ev.is-task").filter({ hasText: "Ink page 4" })).toHaveCount(1);
  await cell.dblclick({ position: { x: 4, y: 4 } });
  const dlg = p.getByTestId("event-dialog");
  await dlg.locator('[name="title"]').fill("Figure class");
  await dlg.locator('[name="alarm"]').selectOption("15");
  await dlg.locator("button[value=ok]").click();
  await expect.poll(() => fileText(p, "Studio.ics")).toMatch(/SUMMARY:Figure class[\s\S]*TRIGGER:-PT15M/);
  await expect(cell.locator(".pl-ev").filter({ hasText: "Figure class" })).toHaveCount(1);
  await expect(dlg).toBeHidden();

  // An alarm rings as a notice that stays until it is answered.
  await command(p, "planner.tryAlarm");
  const alarm = p.locator('#notices [data-notice^="alarm:"]');
  await expect(alarm).toBeVisible();
  await alarm.locator(".notice-close").click();
  await expect(alarm).toHaveCount(0);

  // Turned off: the tab goes, the app goes back to the canvas, the commands are not offered; the files stay.
  await p.evaluate(() => window.__canvastDebug.setSetting("planner.on", false));
  await expect(p.getByTestId("view-notes")).toBeHidden();
  await expect(p.locator("body")).toHaveAttribute("data-view", "canvas");
  expect(await p.evaluate(() => window.__canvastDebug.commandList("planner.").filter((c) => c.id.startsWith("planner.")).map((c) => c.id)), "the Notes view's own commands (its settings' stay)").toEqual([]);
  await command(p, "go.library");
  await expect(p.locator('[data-testid="asset-card"]')).toHaveCount(6);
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
