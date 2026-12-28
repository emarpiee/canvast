import { expect, test, command, spacingProblems } from "./harness";
import type { App } from "./harness";
import { makePng } from "./png";

/**
 * The spacing audit: every part of the interface has room to breathe at every Density (harness `spacingProblems`: between, inside and
 * around, by the Density's own spacing). It opens the canvas with something selected, the Library with an item's details, every page of
 * Settings, the panels, Activity, Export, Rename, Organize and the macro editor, at Dense, Compact and Comfortable. A new part with no room fails here, and so the release
 * waits (it needs the Tests run green); `npm run check:spacing` refuses the build first for a field's wrapper with no style at all.
 */
const DENSITIES = ["dense", "compact", "comfortable"] as const;

async function surfaces(app: App, density: string): Promise<string[]> {
  const p = app.page;
  const found: string[] = [];
  const look = async (where: string): Promise<void> => {
    await p.evaluate(() => window.__canvastDebug.nextFrame());
    found.push(...(await spacingProblems(p, `${density}, ${where}`)));
  };
  // a dialog opened by its command, measured, closed
  const dialogOf = async (id: string, what: string): Promise<void> => {
    await p.evaluate((c) => void window.__canvastDebug.runCommand(c), id);
    await expect(p.locator("dialog[open]").last()).toBeVisible();
    await look(what);
    await p.keyboard.press("Escape");
    await expect(p.locator("dialog[open]")).toHaveCount(0);
  };
  // the canvas, a shape selected: its bars and chips
  await command(p, "tool.shape");
  await app.drag({ x: 500, y: 320 }, { x: 640, y: 440 });
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.selection().length)).toBe(1);
  await look("the canvas, a shape selected");
  await dialogOf("export.open", "Export…");
  for (const panel of ["panel.layers", "panel.bookmarks", "panel.styles"]) {
    await command(p, panel);
    await look(`the canvas, ${panel}`);
    await command(p, panel);
  }
  // Activity, and its Clear… dialog
  await command(p, "activity.show");
  await look("Activity");
  await p.getByTestId("activity").locator("[data-clear]").click();
  await look("Activity, Clear…");
  await p.keyboard.press("Escape");
  await command(p, "activity.close");
  // a macro's editor
  await p.evaluate(() => void window.__canvastDebug.runCommand("macro.edit"));
  await expect(p.getByTestId("macro-editor")).toBeVisible();
  await look("a macro's editor");
  await p.keyboard.press("Escape");
  // the Library, an item's details
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "room.png", mimeType: "image/png", buffer: makePng(16, 12, () => [40, 120, 200, 255]) });
  await p.getByTestId("asset-card").first().click();
  await look("the Library, an item's details");
  for (const [id, what] of [["library.rename", "Rename"], ["library.renameAll", "Rename them"], ["library.organize", "Organize"]] as const) await dialogOf(id, what);
  // the painting view: every panel, each in front in its place (Tool Options with the stabilizer's rows too)
  await command(p, "go.painting");
  await command(p, "painting.new", { width: 800, height: 600 }); // (it starts on the start page)
  await expect.poll(() => p.evaluate(() => (window.__canvastDebug.painting() as { open?: boolean } | null)?.open === true)).toBe(true);
  await command(p, "painting.smoothing", { type: "stabilizer" });
  const panels = await p.evaluate(() => Object.keys((window.__canvastDebug.painting() as unknown as { panels: Record<string, boolean> }).panels));
  for (const panel of panels) {
    await command(p, "painting.showPanel", { panel, on: true });
    await look(`the painting view, its ${panel} panel`);
  }
  await command(p, "painting.smoothing", { type: "basic" });
  // every page of Settings
  const tabs = await p.evaluate(() => window.__canvastDebug.commandList().map((c) => c.id).filter((id) => id.startsWith("settings.tab:")));
  for (const id of tabs) {
    await command(p, id);
    await look(`Settings, ${id.slice("settings.tab:".length)}`);
  }
  return found;
}

for (const density of DENSITIES)
  test(`every part has room to breathe: ${density}`, async ({ app }) => {
    await app.page.evaluate((d) => window.__canvastDebug.setSetting("ui.density", d), density);
    const found = await surfaces(app, density);
    for (const f of found) console.log(f);
    expect(found, "room between, inside and around every part, by the Density's spacing (the problems are listed above)").toEqual([]);
  });
