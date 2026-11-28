import { expect, test } from "./harness";

/**
 * Every view a file opens in is made without an error: a note in the library's viewer in each of its modes, with its find.
 * CI runs this spec on each push (a view that throws while it is made opens nothing: "could not be opened").
 */
test("a note opens in the viewer in live, source and preview, finds in each (no error while its views are made)", async ({ app }) => {
  const p = app.page;
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.getByTestId("view-assets").click();
  await p.getByTestId("assets-import-input").setInputFiles({ name: "open.md", mimeType: "text/markdown", buffer: Buffer.from("# Open\n\n> [!tip] A tip\n> words\n\n- [?] a state\n\nlast\n") });
  await p.getByTestId("asset-card").first().dblclick();
  const view = p.getByTestId("slide-view");
  await expect(view.locator(".me .cm-content")).toBeVisible();
  await expect(view, "nothing says it could not be opened").not.toContainText("could not be opened");
  for (const key of ["Control+5", "Control+6", "Control+4"]) {
    await p.keyboard.press(key);
    await p.keyboard.press("Control+f");
    await expect(view.locator(".me-find").first()).toBeVisible();
    await p.keyboard.press("Escape");
  }
  expect(errors, "no error thrown while the views were made").toEqual([]);
});
