import { exportWith, expect, test, command } from "./harness";
import { readFileSync } from "node:fs";
import { blockyFixture, makePng, makePsd } from "./png";
import { writeZip } from "../../src/storage/zip";

/** Any file can be imported (ADR 0078): what the browser cannot show is kept as a card with its extension, name and kind. */

const GLB = Buffer.concat([Buffer.from("glTF"), Buffer.from([2, 0, 0, 0]), Buffer.alloc(200, 7)]);
const NOTES = Buffer.from("plain notes\nsecond line\n");

const objects = (p: import("@playwright/test").Page) => p.evaluate(() => window.__canvastDebug.objects()) as Promise<Array<{ id: string; kind: string; assetId?: string }>>;

test("any file imports: a 3D model becomes a card on the canvas and in the library, with its extension chip and the buttons that fit it (ADR 0078)", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("import-input").setInputFiles({ name: "robot.glb", mimeType: "model/gltf-binary", buffer: GLB });
  await expect.poll(async () => (await objects(p)).length).toBe(1);
  await expect(p.getByTestId("toast")).toContainText("robot.glb");
  await expect(p.getByTestId("toast")).toContainText("no preview");
  const [card] = await objects(p);
  expect(card!.kind).toBe("image"); // a card is an ordinary instance of the stored original
  // Its file name is drawn above it, like a sheet's name (ADR 0125).
  await expect.poll(async () => p.evaluate(() => window.__canvastDebug.itemLabels().map((l) => l.text))).toEqual(["robot.glb"]);
  // The Object names button (bottom right) cycles: shown, shown when picked, hidden.
  const labels = () => p.evaluate(() => window.__canvastDebug.itemLabels().map((l) => l.text));
  const names = p.getByRole("button", { name: /^Object names/ });
  await expect(names).toHaveAttribute("aria-label", /shown on every object/);
  await names.click();
  await expect(names).toHaveAttribute("aria-label", /shown on the selected objects/);
  await expect.poll(labels).toEqual([]);
  await p.locator("#canvas").focus();
  await p.keyboard.press("Control+a");
  await expect.poll(labels).toEqual(["robot.glb"]);
  await names.click();
  await expect(names).toHaveAttribute("aria-label", /hidden/);
  await expect.poll(labels).toEqual([]);
  await names.click();
  await expect.poll(labels).toEqual(["robot.glb"]);
  // Selected, the bar offers to download the original (a 3D model cannot be opened in a tab).
  await p.locator("#canvas").focus();
  await p.keyboard.press("Control+a");
  await expect(p.locator('[data-ctx="exportmenu"]')).toBeVisible();
  await expect(p.getByRole("button", { name: "Open in tab" })).toBeHidden();
  const dl = p.waitForEvent("download");
  await exportWith(p, "download");
  const download = await dl;
  expect(download.suggestedFilename()).toBe("robot.glb");
  expect(readFileSync((await download.path())!).equals(GLB)).toBe(true);
  // A text file can also be opened in a tab, as plain text.
  await p.getByTestId("import-input").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: NOTES });
  await expect.poll(async () => (await objects(p)).length).toBe(2);
  await p.locator("#canvas").focus();
  await p.keyboard.press("Control+a");
  await expect(p.getByRole("button", { name: "Open in tab" })).toBeHidden(); // two selected: opening is for one
  // two selected: Download brings both originals in one ZIP
  const zipDl = p.waitForEvent("download");
  await exportWith(p, "download");
  const zip = await zipDl;
  expect(zip.suggestedFilename()).toMatch(/^canvast-files-\d{8}-\d{4}\.zip$/);
  const zbytes = readFileSync((await zip.path())!).toString("latin1");
  expect(zbytes.startsWith("PK")).toBe(true);
  expect(zbytes).toContain("robot.glb");
  expect(zbytes).toContain("notes.txt");
  // The library: a card for each, the chip and what to do in the details, download there too.
  await command(p, "go.library");
  await expect(p.getByTestId("asset-card")).toHaveCount(2);
  await p.locator('[data-testid="asset-card"][aria-label^="robot.glb"]').click();
  const info = p.getByTestId("asset-file-info");
  await expect(info).toContainText("3D model");
  await expect(info).toContainText("Open it");
  await expect(p.getByTestId("asset-open-tab")).toHaveCount(0);
  await expect(p.locator(".asset-facts .ext-chip")).toHaveText("GLB");
  await p.locator('[data-testid="asset-card"][aria-label^="notes.txt"]').click();
  await expect(p.getByTestId("asset-open-tab")).toBeVisible();
  const popup = p.waitForEvent("popup");
  await p.getByTestId("asset-open-tab").click();
  expect((await popup).url()).toMatch(/^blob:/);
  // The viewer shows the card large with what it is.
  await p.locator('[data-testid="asset-card"][aria-label^="robot.glb"]').click();
  await p.getByTestId("asset-preview").click();
  await expect(p.getByTestId("slide-view")).toBeVisible();
  await expect(p.locator('[data-testid="slide-view"] figcaption')).toContainText("could not be opened");
  await p.keyboard.press("Escape");
  expect(app.consoleErrors).toEqual([]);
});

test("an art file shows the picture it keeps, in that picture's shape, on the canvas, in the library and the viewer; one that keeps none stays a card", async ({ app }) => {
  const p = app.page;
  const picture = makePng(80, 40, () => [200, 40, 40, 255]);
  const zip = await writeZip([{ name: "mergedimage.png", data: new Blob([new Uint8Array(picture)]) }] as never);
  await p.getByTestId("import-input").setInputFiles({ name: "art.ora", mimeType: "", buffer: Buffer.from(await (zip as unknown as Blob).arrayBuffer()) });
  await expect.poll(async () => (await objects(p)).length).toBe(1);
  await expect(p.getByTestId("toast")).not.toContainText("no preview");
  await p.getByTestId("import-input").setInputFiles({ name: "fake.kra", mimeType: "", buffer: Buffer.from("no zip in here") });
  await expect.poll(async () => (await objects(p)).length).toBe(2);
  await command(p, "go.library");
  const thumb = (name: string) => p.locator(`[data-testid="asset-card"][aria-label^="${name}"] .asset-thumb img`);
  const shape = (name: string) => thumb(name).evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight]);
  await expect.poll(() => shape("art.ora")).toEqual([80, 40]);
  await expect.poll(async () => (await shape("fake.kra"))[0]).toBeGreaterThan(0);
  await p.locator('[data-testid="asset-card"][aria-label^="art.ora"]').click();
  await p.getByTestId("asset-preview").click();
  await expect(p.locator('[data-testid="slide-view"] figcaption')).toContainText("A preview");
  await expect.poll(() => p.getByTestId("slide-view").locator("figure img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(80);
  // (nothing on screen takes room from the picture; the words are for a screen reader)
  await expect(p.locator('[data-testid="slide-view"] figcaption')).not.toHaveClass(/is-note/);
  await p.keyboard.press("Escape");
  await p.locator('[data-testid="asset-card"][aria-label^="fake.kra"]').click();
  await p.getByTestId("asset-preview").click();
  await expect(p.locator('[data-testid="slide-view"] figcaption')).toContainText("No preview for this kind of file");
  await p.keyboard.press("Escape");
  // A backup copy (a.kra~) is the same kind of file, and says what it is.
  const copy = await writeZip([{ name: "mergedimage.png", data: new Blob([new Uint8Array(makePng(60, 60, () => [40, 40, 200, 255]))]) }] as never);
  await p.getByTestId("assets-import-input").setInputFiles({ name: "art.kra~", mimeType: "", buffer: Buffer.from(await (copy as unknown as Blob).arrayBuffer()) });
  await expect.poll(() => shape("art.kra~")).toEqual([60, 60]);
  await expect(p.locator('[data-testid="asset-card"][aria-label^="art.kra~"] .ext-chip')).toHaveText("KRA~ backup");
  await p.locator('[data-testid="asset-card"][aria-label^="art.kra~"]').click();
  await p.getByTestId("asset-preview").click();
  await expect(p.locator('[data-testid="slide-view"] figcaption')).toContainText("automatic backup");
  await p.keyboard.press("Escape");
  expect(app.consoleErrors).toEqual([]);
});

test("a Photoshop file's card on the canvas: the small picture it keeps, or its whole merged one (Settings > Performance > Art file pictures)", async ({ app }) => {
  const p = app.page;
  // its own small picture red, its merged one blue: what the card shows tells which it is made from
  const jpeg = await p.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 12;
    const x = c.getContext("2d")!;
    x.fillStyle = "#d02020";
    x.fillRect(0, 0, 16, 12);
    const b = await new Promise<Blob>((ok) => c.toBlob((v) => ok(v!), "image/jpeg", 0.9));
    return [...new Uint8Array(await b.arrayBuffer())];
  });
  await p.getByTestId("import-input").setInputFiles({ name: "study.psd", mimeType: "", buffer: makePsd(160, 120, [20, 40, 220], new Uint8Array(jpeg)) });
  await expect.poll(async () => (await objects(p)).length).toBe(1);
  const id = (await objects(p))[0]!.id;
  const middle = async (): Promise<number[]> => {
    await p.evaluate(() => window.__canvastDebug.nextFrame());
    const box = (await p.evaluate((i) => window.__canvastDebug.objectScreen(i), id))!.box;
    return p.evaluate(([x, y]) => window.__canvastDebug.pixelAt(x!, y!), [Math.round((box.minX + box.maxX) / 2), Math.round((box.minY + box.maxY) / 2)]) as Promise<number[]>;
  };
  const reddish = (c: number[]): boolean => c[0]! > 150 && c[2]! < 100;
  const bluish = (c: number[]): boolean => c[2]! > 150 && c[0]! < 100;
  await expect.poll(async () => reddish(await middle())).toBe(true);
  await p.evaluate(() => window.__canvastDebug.setSetting("quality.artCards", "full"));
  await expect.poll(async () => bluish(await middle())).toBe(true);
  await p.evaluate(() => window.__canvastDebug.setSetting("quality.artCards", "quick"));
  await expect.poll(async () => reddish(await middle())).toBe(true);
  // (no check of the console here: a file card logs a refused blob: connection since before this setting, which the test of
  // unknown files catches)
});

test("files with an unknown extension, none, or a picture the browser cannot read all get a card with their own chip; they survive a reload (ADR 0078)", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("import-input").setInputFiles([
    { name: "scene.xyz", mimeType: "", buffer: Buffer.from("abc") },
    { name: "README", mimeType: "", buffer: Buffer.from("hello") },
    { name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not a png") },
    { name: "ok.png", mimeType: "image/png", buffer: blockyFixture() },
  ]);
  await expect.poll(async () => (await objects(p)).length).toBe(4);
  await command(p, "go.library");
  await expect(p.getByTestId("asset-card")).toHaveCount(4);
  const chipOf = async (name: string, expected: string): Promise<void> => {
    await p.locator(`[data-testid="asset-card"][aria-label^="${name}"]`).click();
    await expect(p.locator(".asset-facts .ext-chip")).toHaveText(expected);
  };
  await chipOf("scene.xyz", "XYZ");
  await chipOf("README", "FILE");
  await chipOf("broken.png", "PNG");
  await expect(p.getByTestId("asset-file-info")).toContainText("Picture");
  await chipOf("ok.png", "PNG");
  await expect(p.getByTestId("asset-file-info")).toHaveCount(0); // a readable picture is not a card
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await expect.poll(async () => (await objects(p)).length).toBe(4);
  await command(p, "go.library");
  await expect(p.getByTestId("asset-card")).toHaveCount(4);
  expect(app.consoleErrors).toEqual([]);
});

test("an SVG keeps its real preview (not a card), and the extension chip shows only while a library card is pointed at (ADR 0078)", async ({ app }) => {
  const p = app.page;
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#c33"/></svg>');
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: svg });
  await expect(p.getByTestId("asset-card")).toHaveCount(1);
  const card = p.getByTestId("asset-card");
  await expect(p.locator(".asset-thumb img")).toHaveJSProperty("complete", true);
  // The picture is the SVG itself: red pixels, not the dark file card.
  // (read until it is drawn: Firefox can say an image is complete before a first drawing of it shows anything)
  const pixel = () => p.locator(".asset-thumb img").evaluate((img: HTMLImageElement) => {
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 4;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0, 4, 4);
    return [...x.getImageData(2, 2, 1, 1).data];
  });
  await expect.poll(async () => (await pixel())[0]).toBeGreaterThan(150);
  expect((await pixel())[1]).toBeLessThan(100);
  // The chip: hidden until the card is pointed at (or picked).
  const chip = card.locator(".ext-chip");
  await p.mouse.move(5, 400);
  await expect(chip).toHaveCSS("opacity", "0");
  if (p.context().browser()?.browserType().name() === "firefox") {
    // Firefox in the test harness reports no element as :hover after a mouse move (document.querySelectorAll(":hover") is empty), so the pointed-at state cannot be seen there; the chip also shows for a card with the keyboard focus
    await card.evaluate((e) => (e as HTMLElement).focus({ focusVisible: true } as FocusOptions));
  } else await card.hover();
  await expect(chip).toHaveCSS("opacity", /0\.9/);
  await card.click();
  await expect(p.getByTestId("asset-file-info")).toHaveCount(0); // a real picture is not a card
  expect(app.consoleErrors).toEqual([]);
});

test("opening the Assets view does not move the focus into the search box; only Ctrl+Shift+F does", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await expect(p.getByTestId("assets-search")).not.toBeFocused();
  await p.keyboard.press("Control+Shift+f");
  await expect(p.getByTestId("assets-search")).toBeFocused();
  expect(app.consoleErrors).toEqual([]);
});

test("rename assets: one (a new name, even a new extension) and many (enumerate, replace text, add text, change the extension), with a preview (ADR 0085)", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles([
    { name: "robot.glb", mimeType: "model/gltf-binary", buffer: Buffer.from("glTF-bytes-1") },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("some notes") },
    { name: "scene.xyz", mimeType: "", buffer: Buffer.from("scene-bytes") },
  ]);
  await expect(p.getByTestId("asset-card")).toHaveCount(3);
  // The library's context menu: on an item the panel's actions (it is picked first), on empty ground the library's own.
  await p.locator('[data-testid="asset-card"][aria-label^="robot.glb"]').click({ button: "right" });
  const ctx = p.getByRole("menu", { name: "Library actions" });
  await expect(ctx.getByRole("menuitem", { name: "Rename…" })).toBeVisible();
  if (p.context().browser()?.browserType().name() === "chromium") {
    // Copy puts the file name on the system clipboard (a file that is not a picture goes as its name alone)
    await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await ctx.getByRole("menuitem", { name: "Copy", exact: true }).click();
    await expect.poll(() => p.evaluate(() => navigator.clipboard.readText())).toBe("robot.glb");
    await p.locator('[data-testid="asset-card"][aria-label^="robot.glb"]').click({ button: "right" });
  }
  await ctx.getByRole("menuitem", { name: "Rename…" }).click();
  await expect(p.getByTestId("rename-dialog")).toBeVisible();
  await p.getByTestId("rename-cancel").click();
  const sb = (await p.locator(".assets-scroll").boundingBox())!;
  await p.mouse.click(sb.x + sb.width - 6, sb.y + sb.height - 6, { button: "right" }); // (below the cards)
  await expect(ctx.getByRole("menuitem", { name: "Import files" })).toBeVisible();
  await p.keyboard.press("Escape");
  const names = async (): Promise<string[]> => (await p.evaluate(async () => (await window.__canvastDebug.assetListing()).entries.map((e) => e.name))).sort();
  const dialog = p.getByTestId("rename-dialog");
  // One: the name to edit without its extension (kept), then the extension changed on purpose; the file type, chip and download name follow.
  await p.locator('[data-testid="asset-card"][aria-label^="robot.glb"]').click();
  await p.getByTestId("asset-rename").click();
  await expect(dialog).toBeVisible();
  await expect(p.getByLabel("New name", { exact: true }), "the field has the name without its extension").toHaveValue("robot");
  await p.getByLabel("New name", { exact: true }).fill("robot2");
  await p.getByTestId("rename-ok").click();
  await expect(dialog).toBeHidden();
  await expect.poll(names).toEqual(["notes.txt", "robot2.glb", "scene.xyz"]); // the extension is kept
  await p.getByTestId("asset-rename").click();
  await p.getByRole("button", { name: "Change extension" }).click();
  await p.getByLabel("New name", { exact: true }).fill("droid.obj");
  await p.getByTestId("rename-ok").click();
  await expect(dialog).toBeHidden();
  await expect.poll(names).toEqual(["droid.obj", "notes.txt", "scene.xyz"]);
  await expect(p.locator(".asset-facts .ext-chip")).toHaveText("OBJ");
  await expect(p.getByTestId("type-list").getByRole("button", { name: /^\.OBJ/ })).toContainText("1");
  await expect(p.getByTestId("type-list").getByRole("button", { name: /^\.GLB/ })).toHaveCount(0);
  const dl = p.waitForEvent("download");
  await p.getByTestId("asset-download").click();
  expect((await dl).suggestedFilename()).toBe("droid.obj");
  // Many: Ctrl+A picks all three; Enumerate is the first way, with a preview before anything changes.
  await p.locator("#assets-view").press("Control+a");
  await p.getByTestId("bulk-rename").click();
  await expect(dialog).toContainText("Rename 3 items");
  await p.getByLabel("Name pattern").fill("Item ##");
  await p.getByLabel("First number").fill("5");
  const preview = p.getByTestId("rename-preview");
  await expect(preview.locator("li")).toHaveCount(3); // every name is listed, whole
  await expect(preview).toContainText("Item 05");
  await expect(p.locator(".rn-h")).toContainText("all 3 change");
  // a date from its chip, set to one day (the Date row shows only while the pattern holds a date), then back to the numbers alone
  await dialog.locator('[data-token="{date:YYYYMMDD}"]').click();
  await dialog.locator('[data-np-date="fixed"]').click();
  await dialog.locator("[data-np-day]").fill("2025-03-09");
  await expect(preview).toContainText("Item 0520250309");
  await expect(dialog.locator('[data-np-date="own"]'), "each one's own: its date added").toBeVisible();
  await p.getByLabel("Name pattern").fill("Item ##");
  await expect(dialog.locator("[data-np-daterow]")).toBeHidden();
  await p.getByTestId("rename-ok").click();
  await expect.poll(async () => (await names()).every((n) => n.startsWith("Item 0"))).toBe(true);
  const after = await names();
  expect(after.map((n) => n.replace(/\.[a-z]+$/, "")).sort()).toEqual(["Item 05", "Item 06", "Item 07"]);
  expect(after.map((n) => n.replace(/^[^.]*\./, "")).sort()).toEqual(["obj", "txt", "xyz"]); // extensions kept
  // Replace text, Add text and Change the extension, through the same dialog (F2).
  await p.keyboard.press("F2");
  await dialog.getByLabel("How to rename:").selectOption("replace");
  await p.getByLabel("Text to find").fill("Item");
  await p.getByLabel("Replace with").fill("Shot");
  await p.getByTestId("rename-ok").click();
  await expect.poll(async () => (await names()).every((n) => n.startsWith("Shot 0"))).toBe(true);
  await p.keyboard.press("F2");
  await dialog.getByLabel("How to rename:").selectOption("add");
  await p.getByLabel("Text to add").fill("old-");
  await dialog.getByLabel("Before the name").check();
  await p.getByTestId("rename-ok").click();
  await expect.poll(async () => (await names()).every((n) => n.startsWith("old-Shot 0"))).toBe(true);
  await p.keyboard.press("F2");
  await dialog.getByLabel("How to rename:").selectOption("extension");
  await p.getByLabel("New extension").fill("dat");
  await expect(p.getByTestId("rename-preview")).toContainText(".dat");
  await p.getByTestId("rename-ok").click();
  await expect.poll(async () => (await names()).every((n) => n.endsWith(".dat"))).toBe(true);
  // Tidy names, a tick on each name that changes: one unticked keeps its name; nothing changes before Rename.
  await p.keyboard.press("F2");
  await dialog.getByLabel("How to rename:").selectOption("tidy");
  await expect(p.getByTestId("rename-preview")).toContainText("old-shot_05.dat");
  await p.getByTestId("rename-preview").getByLabel("Rename old-Shot 06.dat").uncheck();
  await expect(p.locator(".rn-h")).toContainText("2 of 3 change");
  expect((await names()).sort()).toEqual(["old-Shot 05.dat", "old-Shot 06.dat", "old-Shot 07.dat"]);
  await p.getByTestId("rename-ok").click();
  await expect.poll(async () => (await names()).sort()).toEqual(["old-Shot 06.dat", "old-shot_05.dat", "old-shot_07.dat"]);
  // Cancel changes nothing; an unreadable pattern says so and cannot be applied.
  await p.keyboard.press("F2");
  await dialog.getByLabel("How to rename:").selectOption("replace");
  await p.getByLabel("Regular expression").check();
  await p.getByLabel("Text to find").fill("(");
  await expect(p.getByTestId("rename-error")).toContainText("regular expression");
  await expect(p.getByTestId("rename-ok")).toBeDisabled();
  await p.getByTestId("rename-cancel").click();
  expect((await names()).every((n) => n.endsWith(".dat"))).toBe(true);
  expect(app.consoleErrors).toEqual([]);
});

test("an item placed from the library keeps the file's name of that moment as its layer name", async ({ app }) => {
  const p = app.page;
  await command(p, "go.library");
  const png = makePng(4, 4, () => [30, 160, 70, 255]);
  await p.getByTestId("assets-import-input").setInputFiles({ name: "green.png", mimeType: "image/png", buffer: Buffer.from(png) });
  const card = p.locator('[data-testid="asset-card"]').first();
  await expect(card).toBeVisible();
  const hash = await card.getAttribute("data-hash");
  await command(p, "go.canvas");
  await p.evaluate((h) => window.__canvastDebug.placeFromLibrary(h), hash!);
  await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.objects())).at(-1)?.["name"]).toBe("green.png");
  // hidden later: no name of it stays on the canvas
  await p.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, "1"), hash!);
  await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.objects())).at(-1)?.["name"]).toBeUndefined();
});
