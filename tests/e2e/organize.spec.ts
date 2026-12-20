import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { APP_URL, expect, test, importMode, command } from "./harness";
import { blockyFixture, makePng } from "./png";
import { readZip } from "../../src/storage/zip";

/**
 * Phase 1, slice 6: organizing the asset library (ADR 0011): tags,
 * favourites, nested folders with non-exclusive membership, search, sidebar
 * scopes, and their round trip through archives.
 */

const BLOCKS = blockyFixture();
const HASH = createHash("sha256").update(BLOCKS).digest("hex");
const GREEN = makePng(4, 4, () => [30, 160, 70, 255]);
const GREEN_HASH = createHash("sha256").update(GREEN).digest("hex");

const card = (p: Page, hash: string) => p.locator(`[data-testid="asset-card"][data-hash="${hash}"]`);
const cards = (p: Page) => p.getByTestId("asset-card");
const side = (p: Page, label: RegExp) => p.getByTestId("assets-side").getByRole("button", { name: label });
/** Where a row is pressed: on its name (under the pointer, Pin and More sit over the name's end). */
const onName = { position: { x: 24, y: 8 } };

async function libraryWithTwo(p: Page): Promise<void> {
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "blocks.png", mimeType: "image/png", buffer: BLOCKS },
    { name: "green.png", mimeType: "image/png", buffer: GREEN },
  ]);
  await expect(cards(p)).toHaveCount(2);
}

/** Select an asset and wait until the inspector shows it. */
async function pick(p: Page, hash: string): Promise<void> {
  await card(p, hash).click();
  await expect(card(p, hash)).toHaveAttribute("aria-pressed", "true");
}

async function addTags(p: Page, hash: string, text: string): Promise<void> {
  await pick(p, hash);
  await p.getByTestId("asset-tag-input").fill(text);
  await p.getByTestId("asset-tag-input").press("Enter");
}

/** Open a sidebar row's More menu and choose one of its actions (the sidebar keeps one "more" button per row, not a row of buttons). */
async function sideAct(p: Page, kind: "folder" | "tag", name: string, action: string): Promise<void> {
  await p.getByRole("button", { name: `More actions for ${kind} ${name}`, exact: true }).click();
  await p.getByRole("menuitem", { name: action, exact: true }).click();
}

/** Move what is selected to a folder, with Organize. */
async function fileInto(p: Page, name: string, testid = "asset-organize"): Promise<void> {
  await p.getByTestId(testid).click();
  await p.getByTestId("tree-chooser").getByRole("radio", { name, exact: true }).check();
  await p.getByTestId("choice-ok").click();
  await expect(p.getByTestId("tree-chooser")).toHaveCount(0);
}

async function newFolder(p: Page, name: string, parent?: string): Promise<void> {
  if (parent) await sideAct(p, "folder", parent, `New folder inside ${parent}`);
  else await p.getByTestId("folder-new").click();
  await p.getByTestId("folder-name-input").fill(name);
  await p.getByTestId("folder-name-input").press("Enter");
  await expect(side(p, new RegExp(`^${name}\\b`))).toBeVisible();
}

test("tags and favourites: edit in the inspector, filter by sidebar and search, and they persist", async ({ app }) => {
  const p = app.page;
  await libraryWithTwo(p);
  await addTags(p, HASH, "Hands, ref");
  await expect(p.getByTestId("asset-tags")).toContainText("#Hands");
  await expect(p.getByTestId("asset-tags")).toContainText("#ref");
  await addTags(p, HASH, "hands"); // case-insensitive duplicate: no change
  await expect(p.getByTestId("asset-tags").locator(".tag-chip")).toHaveCount(2);
  await p.getByTestId("asset-favorite").click();
  await expect(p.getByTestId("asset-favorite")).toHaveAttribute("aria-pressed", "true");
  await addTags(p, GREEN_HASH, "colour");
  await expect(card(p, HASH).getByTestId("asset-card-tags")).toHaveText("#Hands #ref");
  // Ctrl+click adds a tag (or a file type) to the filter: either tag; again, it is taken out.
  const tagRow = (name: string) => p.getByTestId("tag-list").getByRole("button", { name: new RegExp(`^#${name}\\b`) });
  await tagRow("Hands").click();
  await expect(cards(p)).toHaveCount(1);
  await tagRow("colour").click({ modifiers: ["Control"] });
  await expect(cards(p)).toHaveCount(2);
  await expect(tagRow("Hands")).toHaveAttribute("aria-current", "true");
  await expect(tagRow("colour")).toHaveAttribute("aria-current", "true");
  await tagRow("colour").click({ modifiers: ["Control"] });
  await expect(cards(p)).toHaveCount(1);
  await tagRow("Hands").click({ modifiers: ["Control"] });
  await expect(cards(p)).toHaveCount(2); // (nothing left in it: all items)

  // Sidebar scopes.
  await expect(side(p, /Favourites/)).toContainText("1");
  await side(p, /Favourites/).click(onName);
  await expect(cards(p)).toHaveCount(1);
  await side(p, /#ref/).click(onName);
  await expect(cards(p)).toHaveCount(1);
  await expect(card(p, HASH)).toBeVisible();
  // Choosing the chosen tag again lets go of it.
  await side(p, /#ref/).click(onName);
  await expect(cards(p)).toHaveCount(2);
  await expect(side(p, /All items/)).toHaveAttribute("aria-current", "true");
  await side(p, /All items/).click(onName);
  await expect(cards(p)).toHaveCount(2);

  // Search: words match name, type or tags; #tag is exact.
  const searchFor = async (q: string, n: number): Promise<void> => {
    await p.getByTestId("assets-search").fill(q);
    await expect(cards(p)).toHaveCount(n);
  };
  await searchFor("hand", 1);
  await searchFor("#ref", 1);
  await searchFor("#re", 0);
  await searchFor("png colour", 1);
  // AND, OR, XOR, NOT and brackets (ADR 0069); an unreadable query is read as plain words.
  await searchFor("hand OR png", 2);
  await searchFor("hand AND png", 1);
  await searchFor("hand XOR png", 1);
  await searchFor("png -#ref", 1);
  await searchFor("NOT (hand OR colour)", 0);
  await searchFor("(hand", 1);
  await p.getByRole("button", { name: "How to combine search words" }).click();
  await p.getByRole("dialog", { name: "Combining search words" }).getByRole("button", { name: "red OR blue", exact: true }).click();
  await expect(p.getByTestId("assets-search")).toHaveValue("red OR blue");
  // Suggestions follow the word being typed (ADR 0083): a dot word suggests file types, a plain word tags, a finished word the operators.
  const sg = p.locator(".assets-search-pop").getByTestId("search-suggest");
  await p.getByTestId("assets-search").focus();
  await p.getByTestId("assets-search").fill(".p");
  await expect(sg.getByRole("button", { name: /^\.png/ })).toBeVisible();
  await sg.getByRole("button", { name: /^\.png/ }).click();
  await expect(p.getByTestId("assets-search")).toHaveValue(".png ");
  await expect(sg.getByRole("button", { name: /^OR/ })).toBeVisible(); // after a finished word: what can follow
  await p.getByTestId("assets-search").fill("han");
  await expect(sg.getByRole("button", { name: /^#hands/i })).toBeVisible();
  await p.keyboard.press("Tab"); // Tab takes the first suggestion
  await expect(p.getByTestId("assets-search")).toHaveValue("#Hands ");
  await expect(cards(p)).toHaveCount(1);
  await p.getByTestId("assets-search").fill("");
  // The same search as the canvas search (ADR 0071): ways, a first "/" for Name, a clear button and recent searches that found something.
  const box = p.getByTestId("assets-search");
  const pop = p.getByTestId("assets-search-pop");
  await box.focus();
  // The canvas search's parts: All selected at first, a line saying what to type, the keys at the bottom; Esc closes it.
  await expect(pop.getByRole("tab", { name: "All" })).toHaveAttribute("aria-selected", "true");
  await expect(pop.locator("[data-search-help]")).toContainText("search the library");
  await expect(pop.locator(".cs-hint")).toContainText("Esc");
  await p.keyboard.press("Escape");
  await expect(pop).toBeHidden();
  await box.focus();
  await pop.getByRole("tab", { name: /Tag/ }).click();
  await searchFor("png", 0); // tags only
  await searchFor("hand", 1);
  await pop.getByRole("tab", { name: /Name/ }).click();
  await searchFor("hand", 0); // names only
  await searchFor("blocks", 1);
  await pop.getByRole("tab", { name: "All" }).click();
  await box.fill("/green"); // a first "/" chooses Name and is not part of the search
  await expect(box).toHaveValue("green");
  await expect(pop.getByRole("tab", { name: /Name/ })).toHaveAttribute("aria-selected", "true");
  await expect(cards(p)).toHaveCount(1);
  await box.press("Enter"); // used and it found something: remembered
  await p.getByRole("button", { name: "Clear the search" }).click();
  await expect(box).toHaveValue("");
  await expect(cards(p)).toHaveCount(2);
  const recent = pop.getByTestId("search-recent");
  await expect(recent).toContainText("/ green");
  await recent.getByRole("button", { name: "/ green", exact: true }).click();
  await expect(box).toHaveValue("green");
  await expect(cards(p)).toHaveCount(1);
  await box.fill("zzz-nothing");
  await box.press("Enter"); // found nothing: not remembered
  await box.fill("");
  await expect(recent).not.toContainText("zzz-nothing");
  await recent.getByRole("button", { name: "Clear recent" }).click();
  await expect(recent).toBeHidden();
  // Saved searches: the library keeps its own list (the canvas search's is separate), kept over a reload.
  await box.fill("green");
  await p.getByRole("button", { name: "Save this search" }).click();
  await box.fill("");
  await expect(recent.getByTestId("search-saved")).toContainText("/ green");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p, "go.library");
  await box.focus();
  await recent.getByRole("button", { name: "/ green", exact: true }).click();
  await expect(box).toHaveValue("green");
  await expect(cards(p)).toHaveCount(1);
  await expect(p.getByRole("button", { name: "Save this search" })).toHaveAttribute("aria-pressed", "true");
  await p.getByRole("button", { name: "Save this search" }).click(); // pressed again: no longer saved
  await box.fill("");
  await expect(recent).toBeHidden();
  await pop.getByRole("tab", { name: "All" }).click();
  await searchFor("", 2);

  // File types (ADR 0082): one chip per extension in the library, with its count; pressing one shows those files, pressing it again lets go.
  const types = p.getByTestId("type-list");
  await expect(types).toContainText(".PNG");
  await expect(types.getByRole("button", { name: /^\.PNG/ })).toContainText("2");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "robot.glb", mimeType: "model/gltf-binary", buffer: Buffer.from("glTF-demo-bytes") });
  await expect(cards(p)).toHaveCount(3);
  await expect(types.getByRole("button", { name: /^\.GLB/ })).toContainText("1");
  await types.getByRole("button", { name: /^\.GLB/ }).click();
  await expect(cards(p)).toHaveCount(1);
  await types.getByRole("button", { name: /^\.GLB/ }).click();
  await expect(cards(p)).toHaveCount(3);
  // A word that starts with a dot is a file type in the search, and combines like any other word.
  await searchFor(".png", 2);
  await searchFor(".glb", 1);
  await searchFor(".png OR .glb", 3);
  await searchFor(".png -#ref", 1);
  await searchFor(".jpg", 0);
  await searchFor("", 3);
  await p.keyboard.press("Escape"); // (an empty search box shows its help over the grid until Escape or a press elsewhere)

  // Removing a tag.
  await card(p, HASH).click();
  await p.getByRole("button", { name: "Remove tag ref" }).click();
  await expect(p.getByTestId("asset-tags").locator(".tag-chip")).toHaveCount(1);

  // A plain-text note and fields the user names: stored when left (Enter in a field), found by the search, removed with ×.
  const rows = p.getByTestId("asset-fields").locator(".asset-field");
  await p.getByTestId("asset-note").fill("Two hands\nfrom the life class");
  await p.getByTestId("asset-field-add").click(); // leaving the note stores it; the new field's name is ready to type in
  await expect(p.getByRole("combobox", { name: "Name of property 1" })).toBeFocused();
  await p.keyboard.type("link");
  await p.keyboard.press("Tab");
  await p.keyboard.type("https://example.com/hands");
  await p.keyboard.press("Enter");
  await p.getByTestId("asset-field-add").click();
  await p.keyboard.type("author");
  await p.keyboard.press("Tab");
  await p.keyboard.type("Ana");
  await p.keyboard.press("Enter");
  await expect(p.getByRole("combobox", { name: "Value of author" })).toHaveValue("Ana");
  await expect(rows).toHaveCount(2);
  await searchFor("life class", 1);
  await searchFor("example.com", 1);
  await searchFor("", 3);
  // A field is moved by dragging its grip, or with the arrows on it; the order is stored.
  const stored = () => p.evaluate((h) => window.__canvastDebug.assetListing().then((l) => (l.entries.find((e) => e.hash === h)?.fields ?? []).map((f) => f.key)), HASH);
  const names = () => rows.locator(".field-key").evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value));
  const authorGrip = p.getByRole("button", { name: "Move the property author", exact: true });
  const g = (await authorGrip.boundingBox())!;
  const top = (await rows.first().boundingBox())!;
  await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await p.mouse.down();
  await p.mouse.move(g.x + g.width / 2, top.y + 2, { steps: 4 });
  await p.mouse.up();
  await expect.poll(stored).toEqual(["author", "link"]);
  await expect.poll(names).toEqual(["author", "link"]);
  await authorGrip.focus();
  await p.keyboard.press("ArrowDown");
  await expect.poll(stored).toEqual(["link", "author"]);
  await expect(p.getByRole("button", { name: "Move the property author", exact: true })).toBeFocused(); // (the grip keeps the keyboard)
  await p.getByRole("button", { name: "Remove the property author" }).click();
  await expect(rows).toHaveCount(1);

  // Everything survives a reload.
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p, "go.library");
  await pick(p, HASH);
  await expect(p.getByTestId("asset-tags")).toHaveText(/#Hands/);
  await expect(p.getByTestId("asset-favorite")).toHaveAttribute("aria-pressed", "true");
  await expect(p.getByTestId("tag-list")).toContainText("#colour");
  await expect(p.getByTestId("asset-note")).toHaveValue("Two hands\nfrom the life class");
  await expect(p.getByLabel("Value of link")).toHaveValue("https://example.com/hands");
  expect(app.consoleErrors).toEqual([]);
});

test("hiding: a hidden item is in no list until the word is typed (and the password given); an export asks about it", async ({ app }) => {
  const p = app.page;
  await libraryWithTwo(p);
  await pick(p, HASH);
  await p.getByTestId("asset-hide").click();
  await expect(cards(p)).toHaveCount(1); // gone from All; nothing stays picked
  const locked = () => p.evaluate((h) => window.__canvastDebug.pictureLocked(h), HASH);
  await expect.poll(locked).toBe(true); // its pictures on canvases are a padlock at once, with no password set
  await expect(side(p, /^All items/)).toContainText("1");
  await expect(side(p, /Hidden/)).toHaveCount(0); // (no Hidden row: the list is not shown anywhere)
  const search = p.getByTestId("assets-search");

  // A password, set in Settings > Privacy.
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: /Privacy/ }).click();
  await p.getByTestId("hidden-pw-set").click();
  await p.getByTestId("prompt-input").fill("secret");
  // The eye button shows what was typed and hides it again; the field keeps the focus.
  const reveal = p.getByTestId("secret-reveal");
  await reveal.click();
  await expect(p.getByTestId("prompt-input")).toHaveAttribute("type", "text");
  await expect(reveal).toHaveAttribute("aria-label", "Hide the password");
  await expect(p.getByTestId("prompt-input")).toBeFocused();
  await reveal.click();
  await expect(p.getByTestId("prompt-input")).toHaveAttribute("type", "password");
  await expect(p.getByTestId("prompt-dialog")).toBeVisible(); // (not an answer: the dialog stays)
  await p.getByTestId("prompt-ok").click();
  await p.getByTestId("prompt-input").fill("secret");
  await p.getByTestId("prompt-ok").click();
  await expect(p.locator('[data-pw-card="hidden"] [data-pw-state]')).toContainText(/The password was set|A password is set/);

  // The word opens the list, after the password; a wrong one asks again.
  await command(p, "go.library");
  // A filter left on outside hidden mode is kept for its end, and the reset button inside says only hidden mode's own (it showed and did nothing).
  const reset = p.getByTestId("assets-reset-filters");
  await side(p, /^Favourites/).click(onName);
  await expect(reset).toBeVisible();
  await search.fill("hidden:");
  await p.getByTestId("prompt-input").fill("nope");
  await p.getByTestId("prompt-ok").click();
  await expect(p.getByTestId("prompt-dialog")).toContainText("not the password");
  await p.getByTestId("prompt-input").fill("secret");
  await p.getByTestId("prompt-ok").click();
  // Hidden mode: the same view, listing the hidden items only, with a chip in the status bar.
  const bar = p.getByTestId("hidden-mode-bar");
  await expect(bar).toBeVisible();
  await expect(side(p, /^All hidden items/)).toContainText("1");
  await expect(card(p, HASH)).toBeVisible();
  await expect(cards(p)).toHaveCount(1);
  await expect(reset).toBeHidden();
  // The pin in its status bar chip keeps hidden mode on when the library is left (Settings > Privacy has it too); unpinned, it ends.
  const stay = p.getByTestId("hidden-mode-stay");
  await stay.click();
  await expect(stay).toHaveAttribute("aria-pressed", "true");
  await command(p, "go.canvas");
  await command(p, "go.library");
  await expect(bar).toBeVisible();
  await expect(cards(p)).toHaveCount(1);
  await stay.click();
  await expect(stay).toHaveAttribute("aria-pressed", "false");
  // Tags and folders work here as anywhere: a folder made here is hidden, and a shown item filed into it is hidden with it.
  await addTags(p, HASH, "secretTag");
  await expect(p.getByTestId("tag-list")).toContainText("#secretTag");
  await newFolder(p, "Vault");
  const vault = await p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.hiddenFolders!.find((f) => f.name === "Vault")!.id));
  for (const h of [HASH, GREEN_HASH]) await p.evaluate(([h, f]) => window.__canvastDebug.libraryOp("file", h, f), [h, vault] as const);
  await expect(side(p, /^All hidden items/)).toContainText("2");
  await expect(side(p, /^Vault/)).toContainText("2");
  await side(p, /^Vault/).click(onName);
  await expect(reset).toBeVisible(); // (a hidden folder filters too)
  await reset.click();
  await expect(side(p, /^All hidden items/)).toHaveAttribute("aria-current", "true");
  await expect(reset).toBeHidden();
  // Exit ends it: the view as it was (Favourites again, so the button is back and resets it), with nothing hidden anywhere in it.
  await p.getByTestId("hidden-mode-exit").click();
  await expect(bar).toBeHidden();
  await expect(cards(p)).toHaveCount(0);
  await expect(p.getByTestId("tag-list")).not.toContainText("secretTag");
  await expect(p.getByTestId("folder-tree")).not.toContainText("Vault");
  await expect(side(p, /^Favourites/)).toHaveAttribute("aria-current", "true");
  await expect(reset).toBeVisible();
  await reset.click();
  await expect(side(p, /^All items/)).toHaveAttribute("aria-current", "true");
  await expect(reset).toBeHidden();
  // Unhide folder (in hidden mode) shows it and everything in it; Exit ends hidden mode.
  await search.fill("hidden:");
  await p.getByTestId("prompt-input").fill("secret");
  await p.getByTestId("prompt-ok").click();
  await sideAct(p, "folder", "Vault", "Unhide folder Vault and everything in it");
  await p.getByTestId("confirm-ok").click();
  await expect(side(p, /^All hidden items/)).toContainText("0");
  await p.getByTestId("hidden-mode-exit").click();
  await expect(bar).toBeHidden();
  await expect(cards(p)).toHaveCount(2);
  await expect(side(p, /^Vault/)).toContainText("2");
  // Hidden again (one by one, from a shown folder), for what follows.
  await pick(p, HASH);
  await p.getByTestId("asset-hide").click();
  await expect(cards(p)).toHaveCount(1);

  // An export that would carry it asks; leaving it out keeps it out of the file.
  await command(p, "go.canvas");
  await command(p, "settings.tab:storage");
  const [dl] = await Promise.all([p.waitForEvent("download"), (async () => {
    await p.getByTestId("set-export-full").click();
    await expect(p.getByTestId("choose-dialog")).toContainText("1 hidden item");
    await p.getByTestId("choose-ok").click(); // (the first choice: leave them out)
    await expect(p.getByTestId("choose-dialog")).toContainText(/privacy settings/i); // (a password is set: asked whether to include it)
    await p.getByTestId("choose-ok").click();
  })()]);
  const z = await readZip(new Blob([new Uint8Array(await readFile((await dl.path())!))]));
  const manifest = JSON.parse(await z.get("manifest.json")!.data.text()) as { assets: Array<{ hash: string }> };
  expect(manifest.assets.map((a) => a.hash)).toEqual([GREEN_HASH]);

  // Hidden mode ends when the library is left; with "remember the password" on, it begins again without asking until the tab closes.
  await command(p, "go.library");
  await expect(bar).toBeHidden();
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: /Privacy/ }).click();
  await p.locator('[data-row="library.hiddenRemember"] input').check();
  await command(p, "go.library");
  await search.fill("hidden:");
  await p.getByTestId("prompt-input").fill("secret");
  await p.getByTestId("prompt-ok").click();
  await expect(side(p, /^All hidden items/)).toContainText("1");
  // Remembered: its pictures on canvases show (the screen only; files and copies keep the padlock).
  await expect.poll(locked).toBe(false);
  await command(p, "go.canvas");
  await command(p, "go.library");
  await expect(bar).toBeHidden();
  await search.fill("hidden:");
  await expect(side(p, /^All hidden items/)).toContainText("1");
  await expect(p.getByTestId("prompt-dialog")).toHaveCount(0);
  // Remembering turned off: a padlock again at once.
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: /Privacy/ }).click();
  await p.locator('[data-row="library.hiddenRemember"] input').uncheck();
  await expect.poll(locked).toBe(true);
  // Stay in hidden mode (remembering off): while hidden mode stays on outside the library, its pictures show on canvases; Exit locks them.
  await command(p, "go.library");
  await search.fill("hidden:");
  await p.getByTestId("prompt-input").fill("secret");
  await p.getByTestId("prompt-ok").click();
  await p.getByTestId("hidden-mode-stay").click();
  await command(p, "go.canvas");
  await expect.poll(locked).toBe(false);
  await command(p, "go.library");
  await p.getByTestId("hidden-mode-exit").click();
  await expect.poll(locked).toBe(true);
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: /Privacy/ }).click();
  await p.locator('[data-row="library.hiddenStay"] input').uncheck();
  await p.locator('[data-row="library.hiddenRemember"] input').check();
  await command(p, "go.library"); // (the password given again, now remembered)
  await search.fill("hidden:");
  await p.getByTestId("prompt-input").fill("secret");
  await p.getByTestId("prompt-ok").click();
  await expect(side(p, /^All hidden items/)).toContainText("1");

  // The password and these settings stay out of a backup unless the person includes them when asked.
  const backup = async (include: boolean): Promise<{ hiddenLock?: string; settings?: Record<string, unknown> }> => {
    await command(p, "go.canvas");
    await command(p, "settings.tab:storage");
    const [d] = await Promise.all([p.waitForEvent("download"), (async () => {
      await p.getByTestId("set-export-full").click();
      await p.getByTestId("choose-ok").click(); // (hidden items: leave them out)
      await expect(p.getByTestId("choose-dialog")).toContainText(/privacy settings/i);
      if (include) {
        await p.getByRole("radio", { name: /Include them/ }).check();
        await p.getByTestId("choose-ok").click(); // (no password asked again: it was given a moment ago)
      } else await p.getByTestId("choose-ok").click();
    })()]);
    const zip = await readZip(new Blob([new Uint8Array(await readFile((await d.path())!))]));
    return JSON.parse(await zip.get("manifest.json")!.data.text());
  };
  const without = await backup(false);
  expect(without.hiddenLock).toBeUndefined();
  expect(without.settings?.["library.hiddenRemember"]).toBeUndefined();
  const withIt = await backup(true);
  expect(withIt.hiddenLock).toMatch(/^pbkdf2\$/);
  expect(withIt.settings?.["library.hiddenRemember"]).toBe(true);
  expect(await locked()).toBe(false); // (the password given again with remembering on: shown on the screen)

  // Shown again (from hidden mode, begun without the password now): its pictures are drawn again.
  await command(p, "go.library");
  await search.fill("hidden:");
  await pick(p, HASH);
  await p.getByTestId("asset-hide").click();
  await expect.poll(locked).toBe(false);
  expect(app.consoleErrors).toEqual([]);
});

test("a long sidebar list shows its first rows and a button for the rest; the open one always shows, and the choice is remembered", async ({ app }) => {
  const p = app.page;
  await libraryWithTwo(p);
  const names = Array.from({ length: 15 }, (_, i) => `t${String(i + 1).padStart(2, "0")}`);
  const tags = p.getByTestId("tag-list").locator(".side-item");
  await addTags(p, HASH, names.slice(0, 8).join(","));
  await expect(tags).toHaveCount(8);
  await addTags(p, HASH, names.slice(8).join(",")); // (the tag field takes a line of limited length)
  const more = p.getByTestId("tag-list").getByTestId("side-show-all");
  await expect(tags).toHaveCount(12);
  await expect(more).toHaveText("Show 3 more");
  await more.click();
  await expect(tags).toHaveCount(15);
  await side(p, /^#t15/).click(onName); // the list of a tag past the first twelve
  await p.getByTestId("tag-list").getByTestId("side-show-all").click(); // Show fewer
  await expect(tags).toHaveCount(13); // (the open one stays)
  await expect(side(p, /^#t15/)).toHaveAttribute("aria-current", "true");
  await p.getByTestId("tag-list").getByTestId("side-show-all").click();
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p, "go.library");
  await expect(tags).toHaveCount(15); // (shown in full again, as it was left)
  expect(app.consoleErrors).toEqual([]);
});

test("folders nest, an asset is in one folder at a time, and deleting a folder never deletes assets", async ({ app }) => {
  const p = app.page;
  await libraryWithTwo(p);
  await newFolder(p, "Refs");
  await newFolder(p, "Hands", "Refs");
  // One folder each: blocks go to Hands, green to Refs. Choosing another folder moves the asset, it does not add one.
  await pick(p, HASH);
  await fileInto(p, "Hands");
  await expect(p.getByTestId("asset-folder-now")).toHaveText("Refs › Hands");
  await pick(p, GREEN_HASH);
  await fileInto(p, "Refs");
  await pick(p, HASH);
  await expect(p.getByTestId("asset-folder-now")).toHaveText("Refs › Hands");
  await fileInto(p, "Refs");
  await expect(p.getByTestId("asset-folder-now")).toHaveText("Refs");
  await fileInto(p, "Hands");

  await side(p, /^Hands/).click(onName);
  await expect(cards(p)).toHaveCount(1);
  await side(p, /^Refs/).click(onName);
  await expect(cards(p)).toHaveCount(2); // a folder shows its subfolders too
  await expect(side(p, /^Hands/), "an open folder chosen from another stays open").toBeVisible();
  await side(p, /^Unfiled/).click(onName);
  await expect(cards(p)).toHaveCount(0);
  expect(await p.evaluate(() => window.__canvastDebug.storedAssetHashes())).toEqual([HASH, GREEN_HASH].sort());

  // Conceal Refs: a view filter only. Its items, and its subfolder's, are listed only when it or a folder in it is opened; nothing of them changes.
  await sideAct(p, "folder", "Refs", "Conceal folder Refs: its items are listed only when it is opened");
  await side(p, /^All items/).click(onName);
  await expect(cards(p)).toHaveCount(0);
  await expect(side(p, /^All items/)).toContainText("0");
  await side(p, /^Refs/).click(onName);
  await expect(cards(p)).toHaveCount(2);
  await expect(p.getByTestId("assets-filtered")).toContainText("concealed: listed only here");
  await side(p, /^Hands/).click(onName);
  await expect(cards(p)).toHaveCount(1);
  await pick(p, HASH);
  await expect(p.getByTestId("asset-folder-now")).toHaveText("Refs › Hands"); // (still filed where it was)
  await sideAct(p, "folder", "Refs", "Reveal folder Refs: its items are listed everywhere again");
  await side(p, /^All items/).click(onName);
  await expect(cards(p)).toHaveCount(2);

  // Export folder: its files and its subfolders', as a ZIP that keeps its folders (from the folder itself) or puts them all together.
  const exported = async (flat: boolean): Promise<string[]> => {
    const [dl] = await Promise.all([p.waitForEvent("download"), (async () => {
      await sideAct(p, "folder", "Refs", "Export the files of folder Refs");
      if (flat) await p.getByRole("radio", { name: /ZIP, flattened/ }).check();
      await p.getByTestId("choose-ok").click();
    })()]);
    expect(dl.suggestedFilename()).toBe("Refs.zip");
    return [...(await readZip(new Blob([new Uint8Array(await readFile((await dl.path())!))]))).keys()].sort();
  };
  expect(await exported(false)).toEqual(["Refs/Hands/blocks.png", "Refs/green.png"]);
  expect(await exported(true)).toEqual(["blocks.png", "green.png"]);

  // Rename.
  await sideAct(p, "folder", "Hands", "Rename folder Hands");
  await p.getByTestId("folder-name-input").fill("Palms");
  await p.getByTestId("folder-name-input").press("Enter");
  await expect(side(p, /^Palms/)).toBeVisible();
  // An empty name is refused with a message, and nothing changes.
  await sideAct(p, "folder", "Palms", "Rename folder Palms");
  await p.getByTestId("folder-name-input").fill("   ");
  await p.getByTestId("folder-name-input").press("Enter");
  await expect(p.getByTestId("assets-status")).toHaveText("A folder needs a name.");
  await expect(side(p, /^Palms/)).toBeVisible();

  // Move to: the Organize chooser, with Top level first and the folder itself not offered; then dragged back onto Refs.
  await sideAct(p, "folder", "Palms", "Move folder Palms");
  const chooser = p.getByTestId("tree-chooser");
  await expect(chooser.getByRole("radio", { name: "Palms", exact: true })).toHaveCount(0);
  await expect(chooser.getByRole("radio", { name: "Refs", exact: true })).toBeChecked();
  await chooser.getByRole("radio", { name: "Top level", exact: true }).check();
  await p.getByTestId("choice-ok").click();
  await expect(p.getByTestId("assets-status")).toHaveText("Moved “Palms” to Top level.");
  await pick(p, HASH);
  await expect(p.getByTestId("asset-folder-now")).toHaveText("Palms"); // (its item with it)
  await side(p, /^Palms/).dragTo(side(p, /^Refs/), { sourcePosition: onName.position, targetPosition: onName.position });
  await expect(p.getByTestId("assets-status")).toHaveText("Moved “Palms” to Refs.");
  await expect(p.getByTestId("asset-folder-now")).toHaveText("Refs › Palms");

  // Hide folder Palms: the folder leaves every list, and its item is hidden with it; showing the item again shows its folder again.
  await sideAct(p, "folder", "Palms", "Hide folder Palms and everything in it");
  await expect(p.getByTestId("confirm-dialog")).toContainText("every item in them are hidden");
  await p.getByTestId("confirm-ok").click();
  await expect(side(p, /^Palms/)).toHaveCount(0);
  await expect(side(p, /^All items/)).toContainText("1");
  await side(p, /^All items/).click(onName);
  await pick(p, GREEN_HASH);
  await p.getByTestId("asset-organize").click();
  await expect(p.getByTestId("tree-chooser").getByRole("radio", { name: "Palms" })).toHaveCount(0); // (not offered to file into)
  await p.getByTestId("choice-cancel").click();
  await p.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, ""), HASH);
  await expect(side(p, /^Palms/)).toBeVisible();
  await expect(side(p, /^All items/)).toContainText("2");

  // Delete Refs (with Palms inside): confirmed; both assets stay, now unfiled.
  await sideAct(p, "folder", "Refs", "Delete folder Refs");
  await expect(p.getByTestId("confirm-dialog")).toContainText("stay in the library");
  await p.getByTestId("confirm-ok").click();
  await expect(p.getByTestId("folder-tree")).toContainText("No folders yet.");
  await expect(side(p, /^Unfiled/)).toContainText("2");
  await expect(side(p, /^All items/)).toContainText("2");
  expect(await p.evaluate(() => window.__canvastDebug.storedAssetHashes())).toEqual([HASH, GREEN_HASH].sort());
  expect(app.consoleErrors).toEqual([]);
});

test("tags, favourites, folders, notes and fields travel in archives and merge on import without duplicates", async ({ app, browser }) => {
  const p = app.page;
  await libraryWithTwo(p);
  await newFolder(p, "Refs");
  await newFolder(p, "Hands", "Refs");
  await addTags(p, HASH, "Hands");
  await p.getByTestId("asset-favorite").click();
  await fileInto(p, "Hands");
  await expect(p.getByTestId("asset-folder-now")).toHaveText("Refs › Hands");
  await p.getByTestId("asset-note").fill("From the life class");
  await p.getByTestId("asset-field-add").click();
  await p.keyboard.type("link");
  await p.keyboard.press("Tab");
  await p.keyboard.type("https://example.com");
  await p.keyboard.press("Enter");
  await expect(p.getByRole("combobox", { name: "Value of link" })).toBeVisible();
  // An uploaded custom thumbnail travels too, as a file of its own.
  const [chooser] = await Promise.all([
    p.waitForEvent("filechooser"),
    (async () => {
      await p.getByTestId("asset-thumb").click();
      await p.getByRole("radio", { name: /Upload a picture/ }).check();
      await p.getByTestId("choose-ok").click();
    })(),
  ]);
  await chooser.setFiles({ name: "cover.png", mimeType: "image/png", buffer: makePng(40, 30, () => [200, 40, 40, 255]) });
  await expect.poll(() => p.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === h)?.thumb ?? null), HASH)).toMatch(/^[0-9a-f]{64}$/);
  const thumb = await p.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === h)!.thumb!), HASH);

  await command(p, "go.canvas");
  await command(p, "settings.tab:storage");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByTestId("set-export-full").click()]);
  const bytes = await readFile((await dl.path())!);
  const zip = await readZip(new Blob([new Uint8Array(bytes)]));
  const man = JSON.parse(await zip.get("manifest.json")!.data.text()) as {
    assets: Array<{ hash: string; tags: string[]; favorite: boolean; folders: string[][]; note?: string; fields?: unknown[]; thumb?: string }>;
    thumbnails?: string[];
  };
  expect(man.assets.find((a) => a.hash === HASH)?.thumb).toBe(thumb);
  expect(man.thumbnails).toEqual([thumb]);
  expect(zip.has(`thumbnails/${thumb}.webp`)).toBe(true);
  expect(man.assets.find((a) => a.hash === HASH)).toMatchObject({ tags: ["Hands"], favorite: true, folders: [["Refs", "Hands"]], note: "From the life class", fields: [{ key: "link", value: "https://example.com" }] });
  expect(man.assets.find((a) => a.hash === GREEN_HASH)).toMatchObject({ tags: [], favorite: false, folders: [] });

  // Into a fresh profile, twice: the second import merges and creates no second "Refs" or "Hands".
  const context = await browser.newContext();
  const q = await context.newPage();
  q.on("console", (m) => console.log("TEMPCONSOLE", m.type(), m.text().slice(0, 400))); // TEMP
  q.on("pageerror", (e) => console.log("TEMPPAGEERR", e.message, e.stack?.slice(0, 800))); // TEMP
  await q.setViewportSize({ width: 1280, height: 800 });
  await q.goto(APP_URL);
  await q.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  for (let i = 0; i < 2; i++) {
    if (await q.getByTestId("set-export-full").isHidden()) await command(q, "settings.tab:storage");
    await q.getByTestId("set-import-input").setInputFiles({ name: dl.suggestedFilename(), mimeType: "application/zip", buffer: bytes });
    await importMode(q);
    await q.getByTestId("confirm-ok").click();
    await q.waitForTimeout(6000); // TEMP
    console.log("TEMPDOM", await q.evaluate(() => [...document.querySelectorAll("dialog[open], [role=dialog], .busy, [data-testid*=busy], [aria-busy=true]")].map((d) => `${d.tagName}.${d.className} ${d.getAttribute("data-testid")}: ${(d as HTMLElement).innerText.slice(0, 300)}`).join(" || "))); // TEMP
    console.log("TEMPBODY", await q.evaluate(() => document.body.innerText.slice(0, 1500).replace(/\n+/g, " | "))); // TEMP
    await expect(q.getByTestId("toast")).toContainText("Imported");
  }
  await command(q, "go.library");
  await expect(q.getByTestId("folder-tree").getByRole("button", { name: /^Refs/ })).toHaveCount(1);
  await q.getByTestId("folder-tree").getByRole("button", { name: /^Refs/ }).click(onName); // (folders start folded: Refs opened to show Hands)
  await expect(q.getByTestId("folder-tree").getByRole("button", { name: /^Hands/ })).toHaveCount(1);
  await q.locator(`[data-testid="asset-card"][data-hash="${HASH}"]`).click();
  await expect(q.getByTestId("asset-favorite")).toHaveAttribute("aria-pressed", "true");
  await expect(q.getByTestId("asset-tags").locator(".tag-chip")).toHaveCount(1);
  await expect(q.getByTestId("asset-folder-now")).toHaveText("Refs › Hands");
  await expect(q.getByTestId("asset-note")).toHaveValue("From the life class");
  await expect(q.getByTestId("asset-fields").locator(".asset-field")).toHaveCount(1);
  expect(await q.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === h)?.thumb ?? null), HASH)).toBe(thumb);
  await q.getByTestId("asset-thumb").click();
  await q.getByRole("radio", { name: /^Uploaded thumbnails/ }).check();
  await q.getByTestId("choose-ok").click();
  await expect(q.locator(".lib-item")).toHaveCount(1); // (the picture came with it)
  await context.close();
});

test("a read-only tab sees the writer's changes and cannot edit organization", async ({ app, context }) => {
  const p1 = app.page;
  await libraryWithTwo(p1);
  const p2 = await context.newPage();
  await p2.setViewportSize({ width: 1280, height: 800 });
  await p2.goto(APP_URL);
  await p2.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p2, "go.library");
  await card(p2, HASH).click();
  await expect(p2.getByTestId("asset-tag-input")).toBeDisabled();
  await expect(p2.getByTestId("asset-favorite")).toBeDisabled();
  await expect(p2.getByTestId("folder-new")).toHaveCount(0);
  // The writer tags it; the reader's view follows.
  await addTags(p1, HASH, "shared");
  await expect(p2.getByTestId("tag-list")).toContainText("#shared");
  await p2.close();
});

test("tags can be renamed and deleted for the whole library (ADR 0057)", async ({ app }) => {
  const p = app.page;
  await libraryWithTwo(p);
  await addTags(p, HASH, "hands, ref");
  await addTags(p, GREEN_HASH, "ref, colour");
  const tagRow = (name: string) => p.getByTestId("tag-list").getByRole("button", { name: new RegExp(`^#${name}\\b`) });
  await expect(tagRow("ref")).toContainText("2");
  // Rename: every asset that had it has the new name; renaming onto an existing tag merges.
  await sideAct(p, "tag", "ref", "Rename tag ref");
  await expect(p.getByTestId("prompt-input")).toHaveValue("ref");
  await p.getByTestId("prompt-input").fill("reference");
  await p.keyboard.press("Enter");
  await expect(tagRow("reference")).toContainText("2");
  await expect(tagRow("ref")).toHaveCount(0);
  await p.getByTestId("assets-search").fill("#reference");
  await expect(cards(p)).toHaveCount(2);
  await p.getByTestId("assets-search").fill("");
  // The same from the details: a double-click on a tag; Cancel changes nothing.
  await p.getByTestId("assets-search").blur(); // (its help covers the cards while it has the focus)
  await pick(p, GREEN_HASH);
  const chip = p.getByTestId("asset-tags").locator('[data-tag-label="colour"]');
  await chip.dblclick({ position: { x: 8, y: 8 } });
  await expect(p.getByTestId("prompt-input")).toHaveValue("colour");
  await p.getByTestId("prompt-cancel").click();
  await expect(tagRow("colour")).toBeVisible();
  await chip.dblclick({ position: { x: 8, y: 8 } });
  await p.getByTestId("prompt-input").fill("hands");
  await p.getByTestId("prompt-ok").click();
  await expect(tagRow("hands")).toContainText("2");
  await expect(tagRow("colour")).toHaveCount(0);
  // Delete: taken off every asset, the assets stay.
  await sideAct(p, "tag", "hands", "Delete tag hands");
  await expect(p.getByTestId("confirm-dialog")).toContainText("items stay");
  await p.getByTestId("confirm-ok").click();
  await expect(tagRow("hands")).toHaveCount(0);
  await p.getByRole("button", { name: /^All items/ }).click();
  await expect(cards(p)).toHaveCount(2);
  await pick(p, HASH);
  await expect(p.getByTestId("asset-tags")).toHaveText(/#reference/);
  await expect(p.getByTestId("asset-tags")).not.toHaveText(/hands/);
  expect(app.consoleErrors).toEqual([]);
});

test("the workspace menu exports the whole workspace as a backup or as plain files (by file type or by folder) and imports a file (ADR 0057)", async ({ app, browser }) => {
  const p = app.page;
  await libraryWithTwo(p);
  await newFolder(p, "Refs");
  await pick(p, HASH);
  await fileInto(p, "Refs");
  await command(p, "go.canvas");
  const crumb = p.getByTestId("view-canvas");
  const zipPaths = async (choice: RegExp): Promise<string[]> => {
    await crumb.click();
    const [dl] = await Promise.all([p.waitForEvent("download"), (async () => {
      await p.getByTestId("nav-ws-more").click(); // (the workspace's ⋯, at the top of the menu)
      await p.locator('.pop-menu [data-id="nav-export-files"]').click();
      await p.getByRole("radio", { name: choice }).check();
      await p.getByTestId("choose-ok").click();
    })()]);
    expect(dl.suggestedFilename()).toMatch(/-files-\d{4}-\d{2}-\d{2}\.zip$/);
    const entries = await readZip(new Blob([new Uint8Array(await readFile((await dl.path())!))]));
    return [...entries.keys()].sort();
  };
  // By file type: every file under its own name in a folder named for its extension.
  expect(await zipPaths(/By file type/)).toEqual(["png/blocks.png", "png/green.png"]);
  // By my folders: the filed one goes to its folder, the other to the folder of its kind.
  expect(await zipPaths(/By my folders/)).toEqual(["Refs/blocks.png", "png/green.png"]);
  // A backup of the whole workspace, imported into a fresh profile from the same menu.
  await crumb.click();
  await p.getByTestId("nav-ws-more").click();
  const [bk] = await Promise.all([p.waitForEvent("download"), p.locator('.pop-menu [data-id="nav-export-workspace"]').click()]);
  expect(bk.suggestedFilename()).toMatch(/\.canvast$/);
  const bytes = await readFile((await bk.path())!);
  const context = await browser.newContext();
  const q = await context.newPage();
  await q.setViewportSize({ width: 1280, height: 800 });
  await q.goto(APP_URL);
  await q.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await q.getByTestId("view-canvas").click(); // (the workspace menu: its Import is the subject)
  await q.getByTestId("nav-import-input").setInputFiles({ name: bk.suggestedFilename(), mimeType: "application/zip", buffer: bytes });
  await importMode(q);
  await q.getByTestId("confirm-ok").click();
  await expect(q.getByTestId("toast")).toContainText("Imported");
  await command(q, "go.library");
  await expect(cards(q)).toHaveCount(2);
  await expect(q.getByTestId("folder-tree").getByRole("button", { name: /^Refs/ })).toHaveCount(1);
  await context.close();
  expect(app.consoleErrors).toEqual([]);
});

test("the library's filters are kept over a reload, are said over the grid, and one button resets them all", async ({ app }) => {
  const p = app.page;
  await libraryWithTwo(p);
  const reset = p.getByTestId("assets-reset-filters");
  await expect(reset).toBeHidden(); // (nothing to reset)
  await p.getByTestId("assets-usage").selectOption("unused");
  await p.getByTestId("assets-sort").selectOption("name");
  await p.getByTestId("assets-sort-dir").click();
  await side(p, /^Favourites/).click(onName);
  await expect(reset).toBeVisible();
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p, "go.library");
  await expect(p.getByTestId("assets-usage")).toHaveValue("unused");
  await expect(p.getByTestId("assets-sort")).toHaveValue("name");
  await expect(p.getByTestId("assets-sort-dir")).toHaveAttribute("aria-pressed", "true");
  await expect(side(p, /^Favourites/)).toHaveAttribute("aria-current", "true");
  // What hides items is said over the grid (a filter left on is not taken for lost files), with a way back: Show all items resets them.
  await expect(p.getByTestId("assets-filtered")).toContainText("Showing 0 of 2 items: Unused · Favourites");
  await expect(reset).toBeVisible();
  await p.getByTestId("assets-show-all").click();
  await expect(p.getByTestId("assets-usage")).toHaveValue("all");
  await expect(p.getByTestId("assets-sort")).toHaveValue("newest");
  await expect(p.getByTestId("assets-sort-dir")).toHaveAttribute("aria-pressed", "false");
  await expect(side(p, /^All items/)).toHaveAttribute("aria-current", "true");
  await expect(reset).toBeHidden();
  await expect(p.getByTestId("assets-filtered")).toBeHidden();
  // a search filters too: the reset button shows while one is typed, and resets it with the rest
  await p.getByTestId("assets-search").fill("zzz");
  await expect(reset).toBeVisible();
  await reset.click();
  await expect(p.getByTestId("assets-search")).toHaveValue("");
  await expect(reset).toBeHidden();
  // Reload, at the end of the status bar: the library is read and drawn again, as it was
  const cards = p.getByTestId("asset-card");
  const n = await cards.count();
  await p.getByTestId("assets-reload").click();
  await expect(cards).toHaveCount(n);
  expect(app.consoleErrors).toEqual([]);
});

test("sidebar: one More menu per row (Escape closes only it, one click elsewhere still works), sections fold and are remembered, and on a phone the list is a strip that opens on demand", async ({ app }) => {
  const p = app.page;
  await libraryWithTwo(p);
  await newFolder(p, "Refs");
  await pick(p, HASH);
  const more = p.getByRole("button", { name: "More actions for folder Refs", exact: true });
  await more.click();
  await expect(p.getByRole("menuitem")).toHaveCount(8); // New subfolder, Rename, Move to, Pin to top, Conceal folder, Hide folder, Export folder, Delete
  await p.keyboard.press("Escape");
  await expect(p.getByRole("menu")).toHaveCount(0);
  await expect(card(p, HASH), "Escape closed the menu only").toHaveAttribute("aria-pressed", "true");
  // With a menu open, one click on another row both closes it and does that row's action.
  await more.click();
  await side(p, /^Favourites/).click(onName);
  await expect(p.getByRole("menu")).toHaveCount(0);
  await expect(side(p, /^Favourites/)).toHaveAttribute("aria-current", "true");
  // A section folds away and stays folded over a reload.
  await p.getByRole("button", { name: "Folders", exact: true }).click();
  await expect(p.getByTestId("folder-tree")).toHaveCount(0);
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p, "go.library");
  await expect(p.getByTestId("folder-tree")).toHaveCount(0);
  await p.getByRole("button", { name: "Folders", exact: true }).click();
  await expect(p.getByTestId("folder-tree")).toBeVisible();
  // The sections move: Alt+Up on a section's name, or its head dragged onto another; the order stays over a reload.
  const order = () => p.locator("[data-sec]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["sec"]));
  await expect.poll(order).toEqual(["folders", "types", "tags", "ctags"]);
  await p.getByRole("button", { name: "Tags", exact: true }).focus();
  await p.keyboard.press("Alt+ArrowUp");
  await expect.poll(order).toEqual(["folders", "tags", "types", "ctags"]);
  await p.locator('[data-sec="ctags"] .side-head').dragTo(p.locator('[data-sec="folders"]'), { targetPosition: { x: 20, y: 4 } });
  await expect.poll(order).toEqual(["ctags", "folders", "tags", "types"]);
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p, "go.library");
  await expect.poll(order).toEqual(["ctags", "folders", "tags", "types"]);
  // Small screen: a strip naming the current choice; opening it shows the lists; choosing folds it again.
  await p.setViewportSize({ width: 390, height: 800 });
  const strip = p.locator(".side-collapse");
  await expect(strip).toBeVisible();
  await expect(p.locator(".side-body")).toBeHidden();
  await strip.click();
  await expect(p.locator(".side-body")).toBeVisible();
  await side(p, /^Unfiled/).click(onName);
  await expect(p.locator(".side-body")).toBeHidden();
  await expect(strip).toContainText("Library: Unfiled");
  expect(app.consoleErrors).toEqual([]);
});

test("the workspace menu's ⋯ menu opens right beside its button, even though the menu is a blurred panel (ADR 0068)", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("workspace-nav").click();
  const btn = p.getByRole("button", { name: /^More actions for canvas / }).first();
  await btn.click();
  const menu = p.getByRole("menu", { name: /^Actions for canvas / });
  await expect(menu).toBeVisible();
  await menu.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))); // (where it settles, not part-way through its pop-in)
  const b = (await btn.boundingBox())!;
  const m = (await menu.boundingBox())!;
  expect(Math.abs(m.y - (b.y + b.height))).toBeLessThan(12); // just under the button
  // Right edges line up, or (near the window's left edge) the menu is kept inside the window and still sits under its button.
  expect(b.x).toBeGreaterThanOrEqual(m.x - 1);
  expect(b.x + b.width).toBeLessThanOrEqual(m.x + m.width + 1);
  await p.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  expect(app.consoleErrors).toEqual([]);
});

test("a property's type belongs to its name: the value's control follows it, and a value that does not fit is kept and warned about", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  const png = (c: number) => makePng(8, 8, () => [c, 90, 200, 255]);
  await p.getByTestId("assets-import-input").setInputFiles(["a", "b"].map((n, i) => ({ name: `${n}.png`, mimeType: "image/png", buffer: png(40 + i * 40) })));
  const card = (n: string) => p.locator(`[data-testid="asset-card"][data-name="${n}.png"]`);
  const stored = (n: string, key: string) => p.evaluate(async ([n, key]) => (await window.__canvastDebug.assetListing()).entries.find((e) => e.name === `${n}.png`)!.fields?.find((f) => f.key === key)?.value, [n, key]);
  const add = async (n: string, key: string, value: string): Promise<void> => {
    await card(n).click();
    await p.getByTestId("asset-field-add").click();
    await p.locator(".field-key").last().fill(key);
    await p.locator(".field-value").last().fill(value);
    await p.locator(".field-value").last().blur();
    await expect.poll(() => stored(n, key), { timeout: 20_000 }).toBe(value); // (through the queue of writes, on a shared machine)
  };
  const warn = p.getByTestId("field-warn").filter({ visible: true });
  await add("a", "rating", "4");
  // Read from the value: a number. Typed wrong, it warns at once; stored, it is kept as typed and still warned about.
  const box = p.getByLabel("Value of rating");
  await box.fill("four");
  await expect(warn).toContainText("expected a number");
  await expect(box).toHaveAttribute("aria-invalid");
  await box.blur();
  await expect.poll(() => stored("a", "rating")).toBe("four");
  await expect(p.getByLabel("Value of rating")).toHaveValue("four");
  await expect(warn).toContainText("expected a number");
  await p.getByLabel("Value of rating").fill("5");
  await expect(warn).toHaveCount(0);
  await p.getByLabel("Value of rating").blur();
  // Chosen from its button: the type is the name's. A date's picker; another item with that name is checked too.
  await add("b", "when", "soon");
  await expect(warn).toHaveCount(0);
  await p.getByRole("button", { name: /^Type of when/ }).click();
  await p.locator('[data-id="prop-type-date"]').click();
  await expect(warn).toContainText("expected a date");
  await expect.poll(() => stored("b", "when")).toBe("soon");
  await p.getByLabel("Value of when").fill("2025-02-30");
  await expect(warn).toContainText("expected a date"); // (not on the calendar)
  await p.getByLabel("Value of when").fill("2025-02-20");
  await p.getByLabel("Value of when").blur();
  await expect.poll(() => stored("b", "when")).toBe("2025-02-20");
  await expect(p.getByLabel("Value of when")).toHaveAttribute("type", "date");
  await add("a", "when", "2025-03-01");
  await expect(p.getByLabel("Value of when")).toHaveAttribute("type", "date");
  // A checkbox: a click says true, and again false.
  await add("a", "done", "false");
  const done = p.getByLabel("Value of done");
  await expect(done).toHaveAttribute("type", "checkbox");
  await done.check();
  await expect.poll(() => stored("a", "done")).toBe("true");
  await expect(p.getByLabel("Value of done")).toBeChecked();
  // A list: an item per Enter, a comma is part of one; the last goes with Backspace; dragged, they change places.
  await card("a").click();
  await p.getByTestId("asset-field-add").click();
  await p.locator(".field-key").last().fill("aliases");
  await p.locator(".field-key").last().blur();
  const items = p.getByLabel("Add an item to aliases");
  await items.fill("Smith, John");
  await p.keyboard.press("Enter");
  await expect(items).toBeFocused();
  await p.keyboard.type("Ana");
  await p.keyboard.press("Enter");
  await p.keyboard.type("Bo");
  await p.keyboard.press("Enter");
  const listed = () => p.evaluate(async () => (await window.__canvastDebug.assetListing()).entries.find((e) => e.name === "a.png")!.fields?.find((f) => f.key === "aliases")?.items);
  await expect.poll(listed).toEqual(["Smith, John", "Ana", "Bo"]);
  await expect(p.locator(".field-item")).toHaveCount(3);
  await p.keyboard.press("Backspace");
  await expect.poll(listed).toEqual(["Smith, John", "Ana"]);
  const ana = (await p.locator('.field-item[data-item="Ana"]').boundingBox())!;
  const smith = (await p.locator('.field-item[data-item="Smith, John"]').boundingBox())!;
  await p.mouse.move(ana.x + ana.width / 3, ana.y + ana.height / 2);
  await p.mouse.down();
  await p.mouse.move(smith.x + 3, smith.y + 3, { steps: 5 });
  await p.mouse.up();
  await expect.poll(listed).toEqual(["Ana", "Smith, John"]);
  await p.getByRole("button", { name: "Remove the item Ana" }).click();
  await expect.poll(listed).toEqual(["Smith, John"]);
  await p.getByLabel("Add an item to aliases").fill("left in the box");
  await p.getByLabel("Add an item to aliases").blur();
  await expect.poll(listed).toEqual(["Smith, John", "left in the box"]);
  // Dragged by its grip, over more than one row: it goes where the pointer ends, and nothing stays lifted.
  const keys = () => p.locator(".field-key").evaluateAll((l) => l.map((k) => (k as HTMLInputElement).value));
  const order = await keys();
  const grip = (await p.getByRole("button", { name: `Move the property ${order.at(-1)}`, exact: true }).boundingBox())!;
  const top = (await p.locator(".asset-field").first().boundingBox())!;
  await p.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await p.mouse.down();
  await p.mouse.move(grip.x + grip.width / 2, top.y + 2, { steps: 12 });
  await p.mouse.up();
  await expect.poll(keys).toEqual([order.at(-1), ...order.slice(0, -1)]);
  await expect(p.locator(".asset-field.is-moving")).toHaveCount(0);
  await expect.poll(() => p.evaluate(async () => (await window.__canvastDebug.assetListing()).entries.find((e) => e.name === "a.png")!.fields?.map((f) => f.key))).toEqual([order.at(-1), ...order.slice(0, -1)]);
  // A date and time keeps how it was written.
  await add("a", "created", "2024-09-03T10:30:00");
  await expect(p.getByLabel("Value of created")).toHaveAttribute("type", "datetime-local");
  await p.getByLabel("Value of created").focus();
  await p.getByLabel("Value of created").blur();
  expect(await stored("a", "created")).toBe("2024-09-03T10:30:00");
  // Kept over a restart.
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p, "go.library");
  await card("b").click();
  await expect(p.getByLabel("Value of when")).toHaveAttribute("type", "date");
});

test("properties: a column, a sort, typed search, suggested values; a saved search brings its look back", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  const png = (c: number) => makePng(8, 8, () => [c, 90, 200, 255]);
  await p.getByTestId("assets-import-input").setInputFiles(["a", "b", "c"].map((n, i) => ({ name: `${n}.png`, mimeType: "image/png", buffer: png(40 + i * 40) })));
  const card = (n: string) => p.locator(`[data-testid="asset-card"][data-name="${n}.png"]`);
  await expect(card("c")).toBeAttached();
  const setProp = async (n: string, key: string, value: string): Promise<void> => {
    await card(n).click();
    await p.getByTestId("asset-field-add").click();
    await p.locator(".field-key").last().fill(key);
    await p.locator(".field-value").last().fill(value);
    await p.locator(".field-value").last().blur();
    await expect(p.locator(".field-value").last()).toHaveValue(value);
  };
  await expect(p.locator('[data-dsec="notes"] h3')).toHaveCount(0); // (none selected)
  await card("a").click();
  await expect(p.locator('[data-dsec="notes"] h3')).toHaveText("Properties");
  await expect(p.locator('[data-dsec="notes"] label[for="asset-note-box"]')).toHaveText("Description");
  await setProp("a", "created", "2024-05-01");
  await setProp("b", "created", "2025-03-01T10:00");
  // The name and what others of that name say are suggested.
  await card("c").click();
  await p.getByTestId("asset-field-add").click();
  await p.locator(".field-key").last().fill("created");
  await p.locator(".field-value").last().focus();
  await expect.poll(() => p.getByTestId("field-value-suggest").locator("option").evaluateAll((l) => l.map((o) => (o as HTMLOptionElement).value).sort())).toEqual(["2024-05-01", "2025-03-01T10:00"]);
  // A long value wraps whole, stays on one line in the file, and its name is not cut in a narrow panel.
  const LONG = "A long title that takes more than one line of the panel";
  await p.locator(".field-value").last().fill(LONG);
  await p.locator(".field-value").last().blur();
  const longBox = p.locator("textarea.field-value");
  await expect(longBox).toHaveValue(LONG);
  await longBox.focus();
  await p.keyboard.press("Enter");
  await expect(longBox).not.toBeFocused();
  await expect(longBox).toHaveValue(LONG);
  expect(await longBox.evaluate((b) => b.scrollHeight <= b.clientHeight + 1), "the whole value shows").toBe(true);
  await p.locator(".field-key").last().fill("cssclasses");
  expect(await p.locator(".field-key").last().evaluate((b) => (b as HTMLInputElement).scrollWidth <= b.clientWidth), "the name shows").toBe(true);
  await p.getByRole("button", { name: /Remove the property/ }).last().click();
  // Typed search.
  const names = () => p.locator('[data-testid="asset-card"]').evaluateAll((l) => l.map((c) => c.getAttribute("data-name")));
  const search = p.getByTestId("assets-search");
  await search.fill("property:created>2025-01");
  await expect.poll(names).toEqual(["b.png"]);
  await search.fill("");
  // A column, from the panel.
  await p.locator('[data-layout="list"]').click();
  await p.getByTestId("assets-columns").click();
  await p.getByTestId("columns-add-input").fill("CREATED"); // (written as the library writes it)
  await p.getByTestId("columns-add").click();
  await p.keyboard.press("Escape");
  const head = p.locator('.assets-list-head [data-col="prop:created"]');
  await expect(head).toHaveText(/created/);
  await expect(card("a").getByTestId("asset-prop")).toHaveText("2024-05-01");
  await expect(card("c").getByTestId("asset-prop")).toHaveText("");
  const headBox = (await head.boundingBox())!;
  const cellBox = (await card("a").getByTestId("asset-prop").boundingBox())!;
  expect(Math.abs(headBox.x - cellBox.x), "the cell is under its head").toBeLessThan(16);
  // Its head sorts: lowest first, what has none last, either way.
  await head.click();
  await expect.poll(names).toEqual(["a.png", "b.png", "c.png"]);
  await head.click();
  await expect.poll(names).toEqual(["b.png", "a.png", "c.png"]);
  await expect(p.getByTestId("assets-sort")).toHaveValue("prop:created");
  // A saved search keeps this look: the grid and another sort meanwhile, and one click on it brings it back.
  await search.fill("kind:picture");
  await p.getByRole("button", { name: "Save this search" }).filter({ visible: true }).click();
  await expect(p.getByTestId("side-saved").locator("button", { hasText: "kind:picture" })).toBeVisible();
  await search.fill("");
  await p.locator('[data-layout="grid"]').click();
  await p.getByTestId("assets-sort").selectOption("name");
  await p.getByTestId("side-saved").locator("button", { hasText: "kind:picture" }).click();
  await expect(search).toHaveValue("kind:picture");
  await expect(p.getByTestId("assets-sort")).toHaveValue("prop:created");
  await expect(head).toBeVisible();
  await expect.poll(names).toEqual(["b.png", "a.png", "c.png"]);
  // Its button updates it to the look now; the look is in the settings, so it comes back on a device that has only those.
  await p.getByTestId("assets-sort").selectOption("name");
  await p.getByTestId("side-saved").getByRole("button", { name: /^More actions for saved search/ }).click();
  await p.locator('.pop-menu [role="menuitem"]', { hasText: "Update" }).click();
  await p.evaluate(() => localStorage.removeItem("canvast.assets.ui"));
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p, "go.library");
  await p.getByTestId("side-saved").locator("button", { hasText: "kind:picture" }).first().click();
  await expect(p.getByTestId("assets-sort")).toHaveValue("name");
  await expect(head).toBeVisible();
  // Its row: how many it finds, and its ⋯ renames it (its words stay what it searches for).
  const savedRow = p.getByTestId("side-saved").locator(".side-row", { hasText: "kind:picture" });
  await expect(savedRow.locator(".side-n")).toHaveText("3");
  await savedRow.getByRole("button", { name: /^More actions for saved search/ }).click();
  await p.locator('.pop-menu [role="menuitem"]', { hasText: "Rename" }).click();
  await p.getByTestId("prompt-input").fill("Pictures");
  await p.getByTestId("prompt-ok").click();
  await expect(p.getByTestId("side-saved").locator(".side-label")).toHaveText(["Pictures"]);
  await p.getByTestId("side-saved").locator("button", { hasText: "Pictures" }).click();
  await expect(search).toHaveValue("kind:picture");
  // Kept over a restart; unticked, it is gone.
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p, "go.library");
  await expect(p.locator('.assets-list-head [data-col="prop:created"]')).toBeVisible();
  await p.getByTestId("assets-columns").click();
  await p.locator('[data-col-show="prop:created"]').click(); // (the panel is drawn again without it)
  await expect(p.locator('.assets-list-head [data-col="prop:created"]')).toHaveCount(0);
});

test("the library's details panel: its sections move as the sidebar's do, and stay; a double-click on its name renames", async ({ app }) => {
  const p = app.page;
  // (tall enough that every section is in view: a drag that has to scroll the panel on its way is lost by the browser, not by the app)
  await p.setViewportSize({ width: 1280, height: 1100 });
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "d.png", mimeType: "image/png", buffer: makePng(8, 8, () => [40, 90, 200, 255]) });
  await p.locator('[data-testid="asset-card"]').first().click();
  const details = () => p.locator("[data-dsec]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["dsec"]));
  await expect.poll(details).toEqual(["file", "organize", "notes", "links", "where"]);
  await p.locator('[data-dsec="notes"] h3').focus();
  await p.keyboard.press("Alt+ArrowUp");
  await expect.poll(details).toEqual(["file", "notes", "organize", "links", "where"]);
  await p.locator('[data-dsec="where"] h3').dragTo(p.locator('[data-dsec="notes"]'), { targetPosition: { x: 20, y: 4 } });
  await expect.poll(details).toEqual(["file", "where", "notes", "organize", "links"]);
  await p.locator(".asset-insp-head h2").dblclick();
  await expect(p.locator("dialog[open]")).toContainText(/rename/i);
  await p.keyboard.press("Escape");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p, "go.library");
  await p.locator('[data-testid="asset-card"]').first().click();
  await expect.poll(details).toEqual(["file", "where", "notes", "organize", "links"]);
});

test("the workspace can be renamed from its row at the top of the menu, and the name is kept (ADR 0079)", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("workspace-chevron").click();
  await expect(p.locator(".nav-ws-name")).toContainText("My workspace");
  await p.getByRole("button", { name: /^Rename the workspace/ }).click();
  await p.getByLabel("New workspace name").fill("Studio 2026");
  await p.keyboard.press("Enter");
  await expect(p.locator(".nav-ws-name")).toContainText("Studio 2026");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await p.getByTestId("workspace-chevron").click();
  await expect(p.locator(".nav-ws-name")).toContainText("Studio 2026");
  expect(app.consoleErrors).toEqual([]);
});

test("the board menu keeps long names and counts inside its edges (ADR 0079)", async ({ app }) => {
  const p = app.page;
  await p.keyboard.press("p");
  for (let i = 0; i < 5; i++) await app.drag({ x: 500 + i * 60, y: 420 }, { x: 530 + i * 60, y: 450 }, 3);
  await p.getByTestId("workspace-chevron").click();
  await p.getByRole("button", { name: /^More actions for canvas/ }).click();
  await p.getByRole("menuitem", { name: /^Rename canvas/ }).click();
  await p.locator(".nav-rename").fill("this is an awesome canvas with a very long name indeed");
  await p.keyboard.press("Enter");
  await p.getByRole("button", { name: /^More actions for board/ }).click();
  await p.getByRole("menuitem", { name: /^Rename board/ }).click();
  await p.locator(".nav-rename").fill("a board with a long name too");
  await p.keyboard.press("Enter");
  await expect(p.locator(".nav-count")).toContainText("objects");
  const menu = (await p.locator(".nav-menu").boundingBox())!;
  const over = await p.locator(".nav-menu button, .nav-menu h3, .nav-menu section").evaluateAll((els, right) => els.filter((e) => e.getBoundingClientRect().right > (right as number) + 0.5).map((e) => e.className || e.tagName), menu.x + menu.width);
  expect(over).toEqual([]);
  expect(app.consoleErrors).toEqual([]);
});

test("canvases and boards can be duplicated, moved up and down, and a canvas moved to another board (ADR 0110)", async ({ app }) => {
  const p = app.page;
  const objects = () => p.evaluate(() => window.__canvastDebug.objects().length);
  const names = () => p.locator(".nav-canvas .nav-name").allTextContents();
  await p.keyboard.press("p");
  for (let i = 0; i < 3; i++) await app.drag({ x: 500 + i * 60, y: 420 }, { x: 530 + i * 60, y: 450 }, 3);
  const n = await objects();
  expect(n).toBeGreaterThan(0);
  const first = (await p.evaluate(() => window.__canvastDebug.objects()))[0]!.id;
  await p.getByTestId("workspace-chevron").click();
  await p.getByRole("button", { name: /^More actions for canvas Canvas 1/ }).click();
  await p.getByRole("menuitem", { name: /^Duplicate canvas/ }).click();
  await expect(p.getByTestId("workspace-nav")).toContainText("Canvas 1 copy"); // the copy is open
  expect(await objects()).toBe(n);
  expect((await p.evaluate(() => window.__canvastDebug.objects())).some((o) => o.id === first), "new ids").toBe(false);

  // the copy sits after the original; move it up
  await p.getByTestId("workspace-chevron").click();
  expect(await names()).toEqual(["Canvas 1", "Canvas 1 copy"]);
  await p.getByRole("button", { name: /^More actions for canvas Canvas 1 copy/ }).click();
  await p.getByRole("menuitem", { name: /^Move canvas Canvas 1 copy up/ }).click();
  await expect.poll(names).toEqual(["Canvas 1 copy", "Canvas 1"]);

  // a second board; the copy moves to it (the open canvas stays open)
  await p.getByRole("button", { name: "+ New board" }).click();
  await p.getByTestId("workspace-chevron").click();
  await p.getByRole("button", { name: /^More actions for canvas Canvas 1 copy/ }).click();
  await p.getByRole("menuitem", { name: /^Move canvas Canvas 1 copy to board Board 2/ }).click();
  await p.getByTestId("workspace-chevron").click();
  await expect(p.locator(".nav-board").nth(1).locator(".nav-name")).toContainText(["Canvas 1", "Canvas 1 copy"]);
  await expect(p.locator(".nav-board").first().locator(".nav-name")).toHaveText(["Canvas 1"]);

  // a board is duplicated with its canvases, and moves
  await p.getByRole("button", { name: /^More actions for board Board 1/ }).click();
  await p.getByRole("menuitem", { name: /^Duplicate board/ }).click();
  await p.getByTestId("workspace-chevron").click();
  await expect(p.locator(".nav-board-name")).toHaveText(["Board 1", "Board 1 copy", "Board 2"]);
  await p.getByRole("button", { name: /^More actions for board Board 2/ }).click();
  await p.getByRole("menuitem", { name: /^Move board Board 2 up/ }).click();
  await expect(p.locator(".nav-board-name")).toHaveText(["Board 1", "Board 2", "Board 1 copy"]);
  expect(app.consoleErrors).toEqual([]);
});

test("several picked: each tag with how many have it, removed from all or added to the rest at once; tags typed with commas and a new folder go to all; a mixed folder shows counts, nothing ticked", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  const files = [0, 1, 2, 3].map((i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: makePng(4, 4, () => [40 * i, 90, 160, 255]) }));
  await p.getByTestId("assets-import-input").setInputFiles(files);
  await expect(cards(p)).toHaveCount(4);
  const hashes = await cards(p).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["hash"]!));
  await addTags(p, hashes[0]!, "half");
  await addTags(p, hashes[1]!, "half");
  await expect(p.getByTestId("asset-tags")).toContainText("#half"); // (stored: the field gets the focus back after it)
  const all = async () =>
    expect(async () => {
      await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); // (Ctrl+A in a text field selects its text)
      await p.keyboard.press("Control+a");
      await expect(p.getByTestId("bulk-tags")).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10000 });
  await all();
  const chip = p.getByTestId("bulk-tags").locator(".tag-chip", { hasText: "#half" });
  await expect(chip).toContainText("2/4");
  // + puts it on the rest
  await chip.getByRole("button", { name: "Add tag half to all 4" }).click();
  await expect(chip).not.toContainText("2/4");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.catalogEntries().then((es) => es.filter((e) => (e.tags ?? []).includes("half")).length))).toBe(4);
  // × takes it off all of them
  await chip.getByRole("button", { name: "Remove tag half from all 4" }).click();
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.catalogEntries().then((es) => es.filter((e) => (e.tags ?? []).length).length))).toBe(0);
  // two tags at once, to all
  await p.getByTestId("bulk-tag-input").fill("one, two");
  await p.getByTestId("bulk-tag-input").press("Enter");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.catalogEntries().then((es) => es.filter((e) => (e.tags ?? []).length === 2).length))).toBe(4);
  // a new folder for these, all moved in
  await p.getByTestId("bulk-organize").click();
  await p.getByTestId("choice-search").fill("Mix");
  await p.getByTestId("choice-make").click();
  await p.getByTestId("choice-ok").click();
  await expect(p.getByTestId("bulk-folder-now")).toHaveText("Mix");
  // two of them out again: the four together are mixed
  await p.keyboard.press("Escape");
  await pick(p, hashes[0]!);
  await card(p, hashes[1]!).click({ modifiers: ["Shift"] });
  await fileInto(p, "Unfiled", "bulk-organize");
  await p.keyboard.press("Escape");
  await pick(p, hashes[0]!);
  await all();
  await expect(p.getByTestId("bulk-folder-now").locator("li").filter({ hasText: "Mix" })).toContainText("2");
  expect(app.consoleErrors).toEqual([]);
});

test("two folders a disk would take for one: the person chooses to merge or keep them separate, when naming and when renaming", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  const label = (t: string) => p.locator(".side-label", { hasText: new RegExp(`^${t}$`) });
  await newFolder(p, "A: B");
  await expect(label("A: B")).toBeVisible();
  // Naming: cancel, then keep separate.
  const typeNew = async (name: string): Promise<void> => {
    await p.getByTestId("folder-new").click();
    await p.getByTestId("folder-name-input").fill(name);
    await p.keyboard.press("Enter");
  };
  await typeNew("a- b");
  await expect(p.getByTestId("choose-dialog")).toContainText("one folder");
  await p.getByTestId("choose-cancel").click();
  await expect(label("a- b")).toHaveCount(0);
  await typeNew("a- b");
  await p.locator('input[name="choose"][value="separate"]').check();
  await p.getByTestId("choose-ok").click();
  await expect(label("a- b-2")).toBeVisible();
  // Renaming: an item in the folder goes with a merge; none leaves the library.
  await p.getByTestId("assets-import-input").setInputFiles({ name: "in.png", mimeType: "image/png", buffer: makePng(4, 4, () => [9, 9, 9, 255]) });
  await expect(cards(p)).toHaveCount(1);
  const folderOf = () => p.evaluate(async () => {
    const l = await window.__canvastDebug.assetListing();
    return l.folders.find((f) => f.id === l.entries[0]?.folderIds?.[0])?.name ?? null;
  });
  const idOf = (n: string) => p.evaluate(async (n) => (await window.__canvastDebug.assetListing()).folders.find((f) => f.name === n)!.id, n);
  const hash = await p.evaluate(async () => (await window.__canvastDebug.assetListing()).entries[0]!.hash);
  const other = await idOf("a- b-2");
  await p.evaluate(([h, id]) => window.__canvastDebug.libraryOp("file", h!, id!), [hash, other]);
  await expect.poll(folderOf).toBe("a- b-2");
  await sideAct(p, "folder", "a- b-2", "Rename folder a- b-2");
  await p.getByTestId("folder-name-input").fill("a: b");
  await p.keyboard.press("Enter");
  await p.getByTestId("choose-ok").click(); // (merge, the first)
  await expect.poll(folderOf).toBe("A: B");
  await expect(label("a- b-2")).toHaveCount(0);
  await expect(cards(p)).toHaveCount(1);
});

test("on a canvas Delete everywhere asks as the library does and goes from every canvas; a hidden item is a padlock no file action reaches outside hidden mode", async ({ app, browserName }) => {
  const p = app.page;
  await p.getByTestId("import-input").setInputFiles({ name: "blocks.png", mimeType: "image/png", buffer: BLOCKS });
  const objects = () => p.evaluate(() => window.__canvastDebug.objects().filter((o) => o.kind === "image").length);
  await expect.poll(objects).toBe(1);
  await p.getByTestId("workspace-nav").click();
  await p.getByRole("button", { name: /^\+ New canvas/ }).click();
  await expect(p.getByTestId("workspace-nav")).toHaveText("Board 1 › Canvas 2");
  await p.getByTestId("import-input").setInputFiles({ name: "blocks.png", mimeType: "image/png", buffer: BLOCKS });
  await expect.poll(objects).toBe(1);
  await p.keyboard.press("Control+a");
  const menu = async () => {
    const box = (await p.locator("canvas").first().boundingBox())!;
    await p.evaluate(() => window.__canvastDebug.nextFrame());
    const at = await p.evaluate(() => window.__canvastDebug.objects().find((o) => o.kind === "image")!.id);
    const c = await app.landmark(at).catch(() => ({ x: box.width / 2, y: box.height / 2 }));
    await p.mouse.click(box.x + c.x, box.y + c.y, { button: "right" });
  };
  // Hidden: a padlock. Not offered, and a copy does not read it.
  await p.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, "1"), HASH);
  await expect.poll(() => p.evaluate((h) => window.__canvastDebug.pictureLocked(h), HASH)).toBe(true);
  await menu();
  await expect(p.getByRole("menuitem", { name: "Delete the selection" })).toBeVisible();
  await expect(p.getByRole("menuitem", { name: "Delete everywhere" })).toHaveCount(0);
  await p.keyboard.press("Escape");
  await p.keyboard.press("Control+c");
  await expect(p.getByTestId("confirm-dialog")).toHaveCount(0);
  // Shown again: offered, asked as in the library, gone from both canvases and the library.
  await p.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, ""), HASH);
  await expect.poll(() => p.evaluate((h) => window.__canvastDebug.pictureLocked(h), HASH)).toBe(false);
  await menu();
  await p.getByRole("menuitem", { name: "Delete everywhere" }).click();
  await expect(p.getByTestId("confirm-dialog")).toContainText("used 2 times");
  await p.getByTestId("confirm-ok").click();
  await expect.poll(objects).toBe(0);
  await expect.poll(() => p.evaluate((h) => window.__canvastDebug.catalogEntries().then((es) => es.find((e) => e.hash === h)?.state), HASH)).not.toBe("active");
  expect(browserName).toBeTruthy();
});

test("the library's own undo and redo; items dragged onto a folder or a tag; a plain click picks one alone after Ctrl+A; picks a search hides are shown and can be dropped", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  const files = [0, 1, 2].map((i) => ({ name: `q${i}.png`, mimeType: "image/png", buffer: makePng(4, 4, () => [60 * i, 120, 90, 255]) }));
  await p.getByTestId("assets-import-input").setInputFiles(files);
  await expect(cards(p)).toHaveCount(3);
  const hashes = await cards(p).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["hash"]!));
  const tagsOf = (h: string) => p.evaluate((x) => window.__canvastDebug.catalogEntries().then((es) => es.find((e) => e.hash === x)?.tags ?? []), h);
  const keyOutside = async (key: string) => {
    await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await p.keyboard.press(key);
  };
  // undo and redo, one step each
  await addTags(p, hashes[0]!, "keep");
  await expect.poll(() => tagsOf(hashes[0]!)).toEqual(["keep"]);
  await keyOutside("Control+z");
  await expect.poll(() => tagsOf(hashes[0]!)).toEqual([]);
  await keyOutside("Control+Shift+z");
  await expect.poll(() => tagsOf(hashes[0]!)).toEqual(["keep"]);
  // dragged onto a tag of the sidebar: tagged; onto a folder: moved in
  await card(p, hashes[1]!).dragTo(side(p, /#keep/));
  await expect.poll(() => tagsOf(hashes[1]!)).toEqual(["keep"]);
  await newFolder(p, "Box");
  await card(p, hashes[2]!).dragTo(side(p, /^Box/));
  await expect.poll(() => p.evaluate((x) => window.__canvastDebug.catalogEntries().then((es) => (es.find((e) => e.hash === x)?.folderIds ?? []).length), hashes[2]!)).toBe(1);
  // dragged onto the strip that shows at the top while dragging: placed on the open canvas, and the library stays open
  const before = await p.evaluate(() => window.__canvastDebug.objects().length);
  await card(p, hashes[0]!).hover();
  await p.mouse.down();
  await p.mouse.move(400, 300, { steps: 4 });
  const zone = p.getByTestId("assets-place-zone");
  await expect(zone).toBeVisible();
  await expect(zone).toContainText("Drop here to place it on");
  // every place that takes them shows it the same way: the strip, and the sidebar's folders, tags, Unfiled and Favourites
  await expect(p.locator('[data-scope="favorites"]')).toHaveClass(/drop-zone/);
  await expect(p.locator('[data-scope^="folder:"]').first()).toHaveClass(/drop-zone/);
  await expect(p.locator('[data-scope="all"]')).not.toHaveClass(/drop-zone/);
  await zone.hover();
  await p.mouse.up();
  await p.getByTestId("choose-ok").click(); // (it has a tag: asked whether the tag goes with it)
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().length)).toBe(before + 1);
  await expect(zone).toBeHidden();
  await expect(p.getByTestId("assets-grid")).toBeVisible();
  // Ctrl+A, then a plain click: that one alone
  await keyOutside("Escape");
  await keyOutside("Control+a");
  await expect(p.getByRole("heading", { name: "3 selected" })).toBeVisible();
  await card(p, hashes[1]!).click();
  await expect(card(p, hashes[1]!)).toHaveAttribute("aria-pressed", "true");
  await expect(card(p, hashes[0]!)).toHaveAttribute("aria-pressed", "false");
  // two picked, a search hides one: said, and it can be dropped
  await card(p, hashes[0]!).click({ modifiers: ["Control"] });
  await expect(p.getByRole("heading", { name: "2 selected" })).toBeVisible();
  const name0 = await p.evaluate((x) => window.__canvastDebug.catalogEntries().then((es) => es.find((e) => e.hash === x)!.name), hashes[0]!);
  await p.getByTestId("assets-search").fill(name0);
  await expect(p.locator(".asset-facts")).toContainText("1 of 2 not shown");
  await p.getByTestId("bulk-hidden").click();
  await expect(card(p, hashes[0]!)).toHaveAttribute("aria-pressed", "true");
  await expect(p.getByTestId("bulk-hidden")).toHaveCount(0);
  expect(app.consoleErrors).toEqual([]);
});

test("a plain click picks without opening or closing the details panel, so nothing moves under the pointer; toggling the panel keeps the picked item where it is", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  const files = Array.from({ length: 40 }, (_, i) => ({ name: `g${i}.png`, mimeType: "image/png", buffer: makePng(8 + (i % 5) * 4, 8 + (i % 3) * 6, () => [6 * i, 100, 200, 255]) }));
  await p.getByTestId("assets-import-input").setInputFiles(files);
  await expect(p.getByTestId("assets-count")).toHaveText("40 items"); // (only the cards near the view are in the page)
  const panelButton = p.locator('.assets-bar [data-action="details"]');
  await panelButton.click(); // the panel closed
  await expect(p.getByTestId("asset-inspector")).toBeHidden();
  const c = cards(p).nth(17);
  const before = await c.boundingBox();
  await c.click();
  await expect(c).toHaveAttribute("aria-pressed", "true");
  expect(await c.boundingBox(), "the click did not open the panel: nothing moved").toEqual(before);
  // the panel opened again: the grid is narrower, the picked item keeps its height on the screen
  await panelButton.click();
  await expect(p.getByTestId("asset-inspector")).toBeVisible();
  await expect.poll(async () => Math.abs((await c.boundingBox())!.y - before!.y)).toBeLessThan(2);
  // with nothing picked the panel stays (and says so), so the grid does not change width
  await p.keyboard.press("Escape");
  await expect(p.getByTestId("inspector-empty")).toBeVisible();
  expect(app.consoleErrors).toEqual([]);
});

test("Delete everywhere: an item in use on two canvases goes from both and from the library; Undo on the open canvas brings its instance and the item back", async ({ app }) => {
  const p = app.page;
  const place = async () => {
    await p.getByTestId("import-input").setInputFiles({ name: "blocks.png", mimeType: "image/png", buffer: BLOCKS });
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().filter((o) => o.kind === "image").length)).toBe(1);
  };
  await place(); // Board 1 › Canvas 1
  await p.getByTestId("workspace-nav").click();
  await p.getByRole("button", { name: /^\+ New canvas/ }).click();
  await expect(p.getByTestId("workspace-nav")).toHaveText("Board 1 › Canvas 2");
  await place(); // the same original again, on Canvas 2 (open)
  await command(p, "go.library");
  await pick(p, HASH);
  await p.getByTestId("asset-delete").click(); // (in use: it asks to delete it everywhere)
  await expect(p.getByTestId("confirm-dialog")).toContainText("used 2 times");
  await p.getByTestId("confirm-ok").click();
  const active = () => p.evaluate((h) => window.__canvastDebug.catalogEntries().then((es) => es.find((e) => e.hash === h)?.state), HASH);
  await expect.poll(active).toBe("deleted");
  const images = () => p.evaluate(async () => {
    const tree = window.__canvastDebug.session().tree!;
    const all = await Promise.all(tree.flatMap((b) => b.canvases.map((c) => window.__canvastDebug.canvasDump(c.id))));
    return all.reduce((n, d) => n + d.objects.filter((o) => o.kind === "image").length, 0);
  });
  await expect.poll(images, { message: "off both canvases" }).toBe(0);
  // on the open canvas, Undo brings its instance back, and with it the item
  await command(p, "go.canvas");
  await p.keyboard.press("Control+z");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().filter((o) => o.kind === "image").length)).toBe(1);
  await expect.poll(active).toBe("active");
  expect(app.consoleErrors).toEqual([]);
});

test("custom thumbnails: a picture of the library, an uploaded one (its own category, not a library item), chosen again, back to automatic; kept over a reload; hidden mode's own are not seen outside it", async ({ app }) => {
  const p = app.page;
  await libraryWithTwo(p);
  await p.getByTestId("assets-import-input").setInputFiles({ name: "notes.xyz", mimeType: "application/octet-stream", buffer: Buffer.from("not a picture") });
  await expect(cards(p)).toHaveCount(3);
  const file = p.locator('[data-testid="asset-card"][aria-label^="notes.xyz"]');
  const fileHash = (await file.getAttribute("data-hash"))!;
  const choose = async (way: RegExp): Promise<void> => {
    await p.getByTestId("asset-thumb").click();
    await p.getByRole("radio", { name: way }).check();
    await p.getByTestId("choose-ok").click();
  };
  await pick(p, fileHash);
  await expect(file.locator("img")).toHaveCount(0); // (a file with no preview: its tile)
  // A picture of the library stands for it.
  await choose(/From the library/);
  await p.locator(`.lib-item[data-hash="${GREEN_HASH}"]`).click();
  await expect(file.locator("img")).toHaveCount(1);
  // An uploaded one: kept small in its own place, never a library item.
  const [chooser] = await Promise.all([p.waitForEvent("filechooser"), choose(/Upload a picture/)]);
  await chooser.setFiles({ name: "cover.png", mimeType: "image/png", buffer: makePng(40, 30, () => [200, 40, 40, 255]) });
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(3);
  await expect.poll(() => p.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === h)?.thumb ?? null), fileHash)).toMatch(/^[0-9a-f]{64}$/);
  const uploaded = await p.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === h)!.thumb!), fileHash);
  // Chosen again for another item, from Thumbnails: its card shows it at once (no reload).
  const cardImg = p.locator(`[data-testid="asset-card"][data-hash="${HASH}"] img`);
  await expect.poll(() => cardImg.getAttribute("src")).toBeTruthy();
  const before = await cardImg.getAttribute("src");
  await pick(p, HASH);
  await choose(/^Uploaded thumbnails/);
  await expect(p.locator(".lib-item")).toHaveCount(1);
  await expect(p.locator("[data-lib-search]")).toHaveAttribute("placeholder", "Search the picture"); // (one: not "1 pictures")
  await expect(p.locator(".lib-item")).toHaveAttribute("aria-label", /used by 1 item/);
  await p.locator(".lib-item").click();
  await expect.poll(() => p.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === h)?.thumb ?? null), HASH)).toBe(uploaded);
  await expect.poll(() => cardImg.getAttribute("src")).not.toBe(before);
  // In the viewer (no preview in its details) the button stands on its own row, never over Place on canvas.
  await p.locator(`[data-testid="asset-card"][data-hash="${HASH}"]`).dblclick();
  await expect(p.getByTestId("slide-view")).toBeVisible();
  if (!(await p.getByTestId("asset-place").isVisible())) await p.locator(".viewer-details").click();
  await expect(p.getByTestId("asset-thumb")).toBeVisible();
  await expect(p.getByTestId("asset-place")).toBeVisible(); // (the details panel may still be opening: measured once both are there)
  await expect(async () => { // (the panel may be drawn again between the two: measured until both are there)
    const [tb, pb] = [(await p.getByTestId("asset-thumb").boundingBox())!, (await p.getByTestId("asset-place").locator("xpath=..").boundingBox())!];
    expect(tb.y + tb.height <= pb.y || tb.x + tb.width <= pb.x || pb.x + pb.width <= tb.x, "not over Place on canvas").toBe(true);
  }).toPass({ timeout: 5000 });
  await p.keyboard.press("Escape");
  // Kept over a reload; Automatic gives it its own picture again.
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await command(p, "go.library");
  await expect(file.locator("img")).toHaveCount(1);
  await pick(p, fileHash);
  await choose(/^Original/);
  await expect(file.locator("img")).toHaveCount(0);
  // A picture pasted while the dialog is open (Ctrl+V) is taken as an upload, and not imported into the library. (Firefox gives no
  // file to a paste event made by a script: the step is Chromium's.)
  const firefox = p.context().browser()?.browserType().name() === "firefox";
  if (!firefox) {
  await p.getByTestId("asset-thumb").click();
  await expect(p.getByTestId("choose-dialog")).toContainText("Choose a thumbnail");
  await p.evaluate(async (bytes) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], "copied.png", { type: "image/png" }));
    document.querySelector("dialog")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, Array.from(makePng(16, 12, () => [20, 160, 200, 255])));
  await expect(p.getByTestId("choose-dialog")).toHaveCount(0);
  await expect(file.locator("img")).toHaveCount(1);
  expect(await p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(3);
  }
  const uploads = firefox ? 1 : 2;
  // Hidden mode uploads a hidden one: listed there, never outside it.
  await pick(p, GREEN_HASH);
  await p.getByTestId("asset-hide").click();
  await p.getByTestId("assets-search").fill("hidden:");
  await pick(p, GREEN_HASH);
  const [hiddenChooser] = await Promise.all([p.waitForEvent("filechooser"), choose(/Upload a picture/)]);
  await hiddenChooser.setFiles({ name: "secret.png", mimeType: "image/png", buffer: makePng(20, 20, () => [10, 10, 200, 255]) });
  await expect.poll(() => p.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === h)?.thumb ?? null), GREEN_HASH)).not.toBe(null);
  await choose(/^Uploaded thumbnails/);
  await expect(p.locator(".lib-item")).toHaveCount(uploads + 1);
  await p.keyboard.press("Escape");
  await p.getByTestId("hidden-mode-exit").click();
  await pick(p, fileHash);
  await choose(/^Uploaded thumbnails/);
  await expect(p.locator(".lib-item")).toHaveCount(uploads); // (the hidden one is not seen here)
  await p.keyboard.press("Escape");
  expect(app.consoleErrors).toEqual([]);
});

test("a hidden picture shown on the canvas (its password remembered) never reaches a bookmark's picture; a padlock is not named", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("import-input").setInputFiles({ name: "red.png", mimeType: "image/png", buffer: makePng(300, 300, () => [230, 20, 20, 255]) });
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
  const hash = await p.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries[0]!.hash));
  const red = () => p.evaluate(() => window.__canvastDebug.pixelAt(innerWidth / 2, innerHeight / 2)).then(([r, g]) => r > 180 && g < 80);
  await expect.poll(red).toBe(true);
  // Hidden, with a password remembered and given: the screen shows it.
  await command(p, "go.library");
  await pick(p, hash);
  await p.getByTestId("asset-hide").click();
  // Hiding takes its file name off the open canvas: that canvas saves it itself, so its next save is not refused as changed elsewhere.
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.flushSave())).toBe("saved");
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: /Privacy/ }).click();
  await p.getByTestId("hidden-pw-set").click();
  for (let i = 0; i < 2; i++) {
    await p.getByTestId("prompt-input").fill("pw");
    await p.getByTestId("prompt-ok").click();
  }
  await expect(p.locator('[data-pw-card="hidden"] [data-pw-state]')).toContainText(/The password was set|A password is set/);
  await p.locator('[data-row="library.hiddenRemember"] input').check();
  await command(p, "go.library");
  await p.getByTestId("assets-search").fill("hidden:");
  await p.getByTestId("prompt-input").fill("pw");
  await p.getByTestId("prompt-ok").click();
  await p.getByTestId("hidden-mode-exit").click();
  await command(p, "go.canvas");
  await expect.poll(red).toBe(true);
  const label = () => p.evaluate(() => window.__canvastDebug.itemLabels().map((l) => l.text).join());
  await expect.poll(label).toBe("red.png"); // (shown with its picture)
  // A bookmark's picture is kept in the canvas file: drawn with the padlock, never the picture.
  await command(p, "panel.bookmarks");
  await p.getByRole("button", { name: "Add bookmark" }).click();
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.bookmarkThumbs()[0] ?? "")).toMatch(/^data:image\/jpeg/);
  const reds = await p.evaluate(async () => {
    const img = new Image();
    img.src = window.__canvastDebug.bookmarkThumbs()[0]!;
    await img.decode();
    const c = document.createElement("canvas");
    [c.width, c.height] = [img.width, img.height];
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! > 180 && d[i + 1]! < 80 && d[i + 2]! < 80) n++;
    return n;
  });
  expect(reds, "no red of the hidden picture in the bookmark's picture").toBe(0);
  await expect.poll(red, "the screen shows it again").toBe(true);
  // Remembering turned off: a padlock again, and its name is not shown with it.
  await p.getByTestId("view-settings").click();
  await p.getByRole("tab", { name: /Privacy/ }).click();
  await p.locator('[data-row="library.hiddenRemember"] input').uncheck();
  await command(p, "go.canvas");
  await expect.poll(red).toBe(false);
  await expect.poll(label).toBe("Hidden item.png");
});

test("a file imported with a folder open goes into it, dropped from outside or by Import; one the library had stays where it is", async ({ app }) => {
  const p = app.page;
  const first = makePng(5, 5, () => [10, 200, 30, 255]);
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "had.png", mimeType: "image/png", buffer: first });
  await expect(p.getByTestId("asset-card")).toHaveCount(1);
  await p.evaluate(() => window.__canvastDebug.libraryOp("createFolder", "box", "Box"));
  await p.getByTestId("assets-side").getByRole("button", { name: /^Box/ }).first().click();
  const folderOf = (name: string) => p.evaluate((n) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === n)?.folderIds ?? null), name);
  await p.getByTestId("assets-import-input").setInputFiles({ name: "by-button.png", mimeType: "image/png", buffer: makePng(6, 6, () => [200, 10, 30, 255]) });
  await expect.poll(() => folderOf("by-button.png")).toEqual(["box"]);
  await p.evaluate((bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], "dropped.png", { type: "image/png" }));
    document.body.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));
  }, [...makePng(7, 7, () => [30, 10, 200, 255])]);
  await expect.poll(() => folderOf("dropped.png")).toEqual(["box"]);
  await p.getByTestId("assets-import-input").setInputFiles({ name: "had.png", mimeType: "image/png", buffer: first });
  await expect(p.getByTestId("asset-card")).toHaveCount(2);
  expect(await folderOf("had.png")).toEqual([]);
});
