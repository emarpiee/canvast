import { expect, test, command } from "./harness";

/**
 * Every view a file opens in is made without an error: a note in the library's viewer in each of its modes, with its find.
 * CI runs this spec on each push (a view that throws while it is made opens nothing: "could not be opened").
 */
test("a note opens in the viewer in live, source and preview, finds in each (no error while its views are made)", async ({ app }) => {
  const p = app.page;
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "open.md", mimeType: "text/markdown", buffer: Buffer.from("# Open\n\n> [!tip] A tip\n> words\n\n- [?] a state\n\nlast\n") });
  await p.getByTestId("asset-card").first().dblclick();
  const view = p.getByTestId("slide-view");
  await expect(view.locator(".me .cm-content")).toBeVisible();
  await expect(view, "nothing says it could not be opened").not.toContainText("could not be opened");
  await view.locator(".cm-line").last().click(); // (the mode keys are the note's: the focus in it)
  for (const key of ["Control+5", "Control+6", "Control+4"]) {
    await p.keyboard.press(key);
    // (line numbers in source mode only)
    if (key !== "Control+6") await expect(view.locator(".cm-lineNumbers")).toHaveCount(key === "Control+5" ? 1 : 0);
    await p.keyboard.press("Control+f");
    await expect(view.locator(".me-find").first()).toBeVisible();
    await p.keyboard.press("Escape");
  }
  // A text file: the whole width, its lines numbered.
  await p.keyboard.press("Escape");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "plain.txt", mimeType: "text/plain", buffer: Buffer.from("one\ntwo\nthree\n") });
  await p.locator('[data-testid="asset-card"][data-name="plain.txt"]').dblclick();
  await expect(view.locator(".me-plain-page"), "it opens in Preview").toContainText("three");
  await command(p, "notes.source");
  await expect(view.locator(".cm-lineNumbers .cm-gutterElement", { hasText: /^3$/ })).toHaveCount(1);
  expect(errors, "no error thrown while the views were made").toEqual([]);
});
