// README pictures of "The Library": one collection of the owner's studies, organized as an artist would (folders by medium, tags by
// medium and subject, true to art.json), and a picture of each Library feature in use (manifest.ts).
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test, expect, ART, artFiles, type Scene } from "./scene";

const FOLDERS: Array<[string, string, string[]]> = [
  ["f-pencil", "Pencil", ["pencil"]],
  ["f-paint", "MS Paint", ["mspaint"]],
  ["f-greys", "Digital greys", ["grey"]],
  ["f-colour", "Digital colour", ["colour"]],
];
// (tags by what each study is, true to art.json: its medium and its subject)
const TAGS: Array<[string[], string[]]> = [
  [["pencil"], ["pencil"]],
  [["mspaint"], ["mspaint"]],
  [["pencil-portrait", "pencil-curly", "pencil-two_heads", "grey-portrait", "grey-four", "grey-two", "mspaint", "colour-moustache", "colour-bucket", "colour-cowboy", "colour-heads"], ["portrait"]],
  [["pencil-reader", "pencil-scribble", "pencil-pumpkin", "pencil-girl", "pencil-two_figures", "pencil-clipboard", "grey-bearded", "grey-beanie", "colour-figure", "colour-november"], ["figure"]],
  [["grey-three", "grey-sphere", "grey-still", "colour-yellow"], ["still-life"]],
  [["pencil-portrait", "grey-three_pears"], ["study/value"]],
  [["colour-yellow", "colour-cowboy", "colour-moustache", "colour-bucket"], ["study/colour"]],
];

interface Collection { h: (file: string) => string; card: (file: string) => ReturnType<Scene["p"]["locator"]> }

/** The whole collection in the library, filed and tagged; the Library view open. */
async function collection(s: Scene, extra: string[] = []): Promise<Collection> {
  const p = s.p;
  const files = ART.map((a) => resolve("scripts/showcase/art", a.file));
  const hashes = await s.library([...files, ...extra]);
  const h = (f: string): string => hashes[f]!;
  const op = (...a: string[]): Promise<void> => p.evaluate((x) => window.__canvastDebug.libraryOp(...(x as [never])), a);
  for (const [id, name, starts] of FOLDERS) {
    await op("createFolder", id, name, "");
    for (const f of artFiles(...starts)) await op("file", h(f), id);
  }
  await p.getByTestId("view-assets").click();
  const card = (f: string) => p.locator(`[data-testid="asset-card"][data-hash="${h(f)}"]`);
  // (one card at a time: each tag is checked on its card before the next)
  for (const [starts, tags] of TAGS) for (const f of artFiles(...starts)) {
    await card(f).click();
    for (const tag of tags) {
      const input = p.getByTestId("asset-tag-input");
      await input.fill(tag);
      await input.press("Enter");
      await expect(p.getByTestId("asset-inspector")).toContainText(tag.split("/").pop()!);
    }
  }
  await p.keyboard.press("Escape");
  await s.settle();
  return { h, card };
}

/** Two art files that keep a picture inside (an OpenRaster and a Krita file), made from two studies, as a painter's work in progress. */
function artFilesMade(): string[] {
  const work = mkdtempSync(join(tmpdir(), "cv-art-"));
  return [["pears_colour_study.ora", "colour-yellow_pears"], ["figure_paintover.kra", "grey-bearded_figure"]].map(([name, from], i) => {
    const dir = join(work, `a${i}`);
    mkdirSync(join(dir, "Thumbnails"), { recursive: true });
    execFileSync("convert", [resolve("scripts/showcase/art", artFiles(from!)[0]!), "-resize", "800x800>", join(dir, "mergedimage.png")]);
    copyFileSync(join(dir, "mergedimage.png"), join(dir, "preview.png"));
    copyFileSync(join(dir, "mergedimage.png"), join(dir, "Thumbnails", "thumbnail.png"));
    writeFileSync(join(dir, "mimetype"), name!.endsWith(".ora") ? "image/openraster" : "application/x-krita");
    const zip = join(work, name!);
    execFileSync("zip", ["-q", "-X", "-0", zip, "mimetype", "mergedimage.png", "preview.png", "Thumbnails/thumbnail.png"], { cwd: dir });
    return zip;
  });
}

test("library", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 30 });
  const c = await collection(s);
  await c.card(artFiles("colour-november_room")[0]!).click();
  await s.settle();
  await s.shot("library");
});

test("library-list", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 250 });
  const c = await collection(s);
  await s.p.locator('[data-layout="list"]').click();
  await c.card(artFiles("pencil-reader_with_book")[0]!).click();
  await s.settle();
  await s.shot("library-list");
});

test("sidebar", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  await collection(s);
  await s.p.getByRole("button", { name: "Pin folder Pencil", exact: true }).click();
  for (const q of ["#pencil #portrait", "kind:picture orientation:portrait"]) {
    await s.p.getByTestId("assets-search").fill(q);
    await s.p.getByRole("button", { name: "Save this search" }).filter({ visible: true }).click();
  }
  await s.p.getByTestId("assets-search").fill("");
  await s.p.getByTestId("assets-search").press("Escape");
  await s.settle();
  await s.shot("sidebar", await s.around({ els: ['[data-testid="assets-side"]'], pad: 0 }));
});

test("search", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 200 });
  await collection(s);
  // (the figure drawings in pencil, in a tall format: a search by medium, subject and shape)
  await s.p.getByTestId("assets-search").fill("#pencil #figure orientation:portrait");
  await s.p.getByTestId("assets-search").press("Enter");
  await expect(s.p.getByTestId("asset-card").first()).toBeVisible();
  await s.p.mouse.click(1000, 700); // (out of the search box: its suggestions close)
  await s.settle();
  await s.shot("search");
});

test("search-help", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 160 });
  await collection(s);
  await s.p.locator(".assets-searchbox .search-help-btn").filter({ visible: true }).first().click();
  await s.settle();
  await s.shot("search-help");
});

test("viewer-grey", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 200 });
  const c = await collection(s);
  await c.card(artFiles("colour-november_room")[0]!).dblclick();
  await s.p.getByTestId("viewer-grey").click();
  await expect(s.p.getByTestId("viewer-grey")).toHaveAttribute("aria-pressed", "true");
  await s.settle(800);
  await s.shot("viewer-grey");
});

test("organize", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 95 });
  const c = await collection(s);
  await c.card(artFiles("colour-yellow_pears")[0]!).click();
  await s.p.getByTestId("asset-organize").click();
  await s.p.getByTestId("tree-chooser").waitFor();
  await s.settle();
  await s.shot("organize");
});

test("folder-move", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 150 });
  await collection(s);
  // (the collection grows: the MS Paint drawings go under a folder of all digital work)
  await s.p.evaluate(() => window.__canvastDebug.libraryOp("createFolder", "f-digital", "Digital", ""));
  await s.p.getByRole("button", { name: "More actions for folder MS Paint", exact: true }).click();
  await s.p.getByRole("menuitem", { name: "Move folder MS Paint", exact: true }).click();
  const chooser = s.p.getByTestId("tree-chooser");
  await chooser.getByRole("radio", { name: "Digital", exact: true }).check();
  await s.settle();
  await s.shot("folder-move", await s.around({ els: ['[data-testid="tree-chooser"]'], pad: 30 }));
});

test("bulk", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 300 });
  const c = await collection(s);
  const fs = artFiles("pencil-portrait");
  await c.card(fs[0]!).click();
  for (const f of fs.slice(1)) await c.card(f).click({ modifiers: ["Control"] });
  await s.settle();
  await s.shot("bulk");
});

test("similar", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 210 });
  // (a second export of the same study, smaller and warmer, as a collection gathers: Similar pictures finds the pair)
  const work = mkdtempSync(join(tmpdir(), "cv-sim-"));
  const scan = join(work, "three_pears_second_export.jpg");
  execFileSync("convert", [resolve("scripts/showcase/art", artFiles("grey-three_pears")[0]!), "-resize", "70%", "-modulate", "100,108,98", scan]);
  await collection(s, [scan]);
  await s.p.locator('[data-scope="similar"]').click();
  await expect(s.p.getByTestId("asset-card").first()).toBeVisible();
  await s.settle();
  await s.shot("similar");
});

test("art-files", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 330 });
  await collection(s, artFilesMade());
  await s.p.getByTestId("assets-search").fill(".ora OR .kra");
  await s.p.getByTestId("assets-search").press("Enter");
  await s.p.locator('[data-testid="asset-card"][data-name="figure_paintover.kra"]').click();
  await s.settle();
  await s.shot("art-files");
});

test("font", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 40 });
  await s.fonts();
  await s.p.getByTestId("view-assets").click();
  await s.p.getByTestId("assets-search").fill("kind:font");
  await s.p.getByTestId("assets-search").press("Enter");
  await s.p.locator('[data-testid="asset-card"][data-name^="Bangers"]').click();
  await s.p.locator(".asset-preview .font-sample.is-ready").waitFor();
  await s.settle();
  await s.shot("font");
});

test("properties", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 210 });
  const c = await collection(s);
  const pears = ART.find((a) => a.file.startsWith("colour-yellow_pears"))! as { file: string; artist: string; date: string; medium?: string };
  await c.card(pears.file).click();
  // (a study catalogued with what it is: who made it, when, in what, and why)
  for (const [k, v] of [["artist", pears.artist], ["date", pears.date], ["medium", pears.medium ?? ""], ["purpose", "Colour study"]] as const) {
    await s.p.getByTestId("asset-field-add").click();
    await s.p.locator(".field-key").last().fill(k);
    await s.p.locator(".field-value").last().fill(v);
    await s.p.locator(".field-value").last().blur();
  }
  await s.settle();
  await s.shot("properties", await s.around({ els: ['[data-testid="asset-inspector"]'], pad: 0 }));
});

test("rename", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 120 });
  const c = await collection(s);
  await c.card(artFiles("pencil-clipboard_sketch")[0]!).click();
  await s.p.getByTestId("asset-rename").click();
  await s.settle();
  await s.shot("rename");
});

test("rename-many", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 30 });
  const c = await collection(s);
  const fs = artFiles("pencil-portrait");
  await c.card(fs[0]!).click();
  for (const f of fs.slice(1)) await c.card(f).click({ modifiers: ["Control"] });
  await s.p.getByTestId("bulk-rename").click();
  // (the portrait studies of one series: numbered, with the day they were filed)
  const dlg = s.p.getByTestId("rename-dialog");
  await dlg.locator('[data-rn="mode"]').selectOption("enumerate");
  await dlg.locator('[data-rn="pattern"]').fill("portraits-{date:YYYYMMDD}-###");
  await dlg.locator('[data-np-date="fixed"]').click();
  await dlg.locator("[data-np-day]").fill("2026-11-02");
  await expect(s.p.getByTestId("rename-preview")).toContainText("portraits-20261102-001");
  await dlg.locator("[data-np-day]").blur();
  await s.settle();
  await s.shot("rename-many", await s.around({ els: ['[data-testid="rename-dialog"]'], pad: 0 }));
});

test("thumbnail", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 300 });
  const c = await collection(s);
  await c.card(artFiles("pencil-two_heads")[0]!).click();
  await s.p.getByTestId("asset-thumb").click();
  await s.settle();
  await s.shot("thumbnail");
});

test("take-out", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  const c = await collection(s);
  const card = c.card(artFiles("colour-heads_sheet")[0]!);
  await card.click();
  await card.click({ button: "right" });
  await expect(s.p.locator(".pop-menu")).toBeVisible();
  await s.shot("take-out", await s.around({ els: [".pop-menu"], pad: 120 }));
});

test("saved-searches", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 200 });
  await collection(s);
  // two searches kept, then the first one run again from the sidebar
  for (const q of ["#pencil #portrait", "#study/colour"]) {
    await s.p.getByTestId("assets-search").fill(q);
    await s.p.getByRole("button", { name: "Save this search" }).filter({ visible: true }).click();
  }
  await s.p.getByTestId("assets-search").fill("");
  await s.p.getByTestId("assets-search").press("Escape");
  await s.p.locator(".assets-side").getByText("#pencil #portrait", { exact: true }).first().click();
  await expect(s.p.getByTestId("assets-search")).toHaveValue("#pencil #portrait");
  await s.p.mouse.click(1000, 700);
  await s.settle(600);
  await s.shot("saved-searches");
});
