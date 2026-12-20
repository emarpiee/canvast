// "Flowers and pets", a canvas the owner made in canvast (with Claude Code driving the app): two sheets of flat vector motifs, flowers
// (daisy, tulip, anemone, sunflower, lavender, rose, leaf, blossom) and pets in circles (cats, dogs, birds, fish), kept in
// scripts/showcase/canvases/flowers-and-pets.canvast. The shots import it and use its motifs; credited in docs/screenshots/CREDITS.md.
import { resolve } from "node:path";
import { expect, type Scene } from "./scene";

export const FLOWERS_SHEET = "P1-06 Flowers (source objects)";
export const PETS_SHEET = "P2-SRC2 Animals (source objects)";

interface Item { id: string; name?: string; container?: unknown; groups?: string[]; groupNames?: Record<string, string> }

/** A command as the palette or an agent runs it. */
async function run(s: Scene, id: string, options: Record<string, unknown> = {}): Promise<void> {
  const r = (await s.p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, options] as const)) as { ok: boolean; error?: string };
  expect(r, `the command ${id}: ${r.error ?? ""}`).toMatchObject({ ok: true });
  await s.settle(150);
}

/** The canvas imported (a new canvas on the open board) and open, named "Flowers and pets". What finds its parts: a sheet by its name, and a
 * motif's group (its id, for an objects fill) and items (to select or move it) by the group's name. */
export async function flowersAndPets(s: Scene): Promise<{ sheet: (name: string) => Promise<string>; group: (name: string) => Promise<string>; items: (name: string) => Promise<string[]> }> {
  const p = s.p;
  const ids = async (): Promise<string[]> => (await p.evaluate(() => window.__canvastDebug.session().tree))!.flatMap((x) => x.canvases.map((c) => c.id));
  const before = new Set(await ids());
  // (a canvas's backup comes in as a new canvas on the open board, once its summary is confirmed)
  await p.getByTestId("save-status").click();
  await p.getByTestId("set-import-input").setInputFiles(resolve("scripts/showcase/canvases/flowers-and-pets.canvast"));
  if (await p.getByTestId("choose-ok").isVisible({ timeout: 3_000 }).catch(() => false)) await p.getByTestId("choose-ok").click();
  await p.getByTestId("confirm-ok").click();
  await expect(p.getByTestId("toast").filter({ hasText: /Imported/ })).toBeVisible({ timeout: 60_000 });
  await p.keyboard.press("Escape");
  await expect.poll(async () => (await ids()).some((i) => !before.has(i))).toBe(true);
  const id = (await ids()).find((i) => !before.has(i))!;
  // (named for what it holds, and opened from the workspace menu)
  await p.evaluate((c) => window.__canvastDebug.workspaceOp("renameCanvas", c, "Flowers and pets"), id);
  await p.getByTestId("workspace-nav").click();
  await p.getByTestId("workspace-menu").getByText("Flowers and pets", { exact: true }).click();
  if (await p.getByTestId("workspace-menu").isVisible()) await p.keyboard.press("Escape");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.session().current?.canvasId)).toBe(id);
  await s.blur();
  if ((await p.locator("body").getAttribute("data-view")) !== "canvas") await p.getByTestId("view-canvas").click(); // (from the Library, where fonts are added)
  await expect(p.locator("body")).toHaveAttribute("data-view", "canvas");
  await expect.poll(async () => (await s.objects()).length).toBeGreaterThan(200);
  await s.settle(600);
  const all = async (): Promise<Item[]> => (await s.objects()) as unknown as Item[];
  const gid = async (name: string): Promise<string> => {
    for (const o of await all()) for (const [g, n] of Object.entries(o.groupNames ?? {})) if (n === name) return g;
    throw new Error(`no group named ${name}`);
  };
  return {
    sheet: async (name) => (await all()).find((o) => o.container && o.name === name)!.id,
    group: gid,
    items: async (name) => { const g = await gid(name); return (await all()).filter((o) => o.groups?.includes(g)).map((o) => o.id); },
  };
}

/** The pets' sheet taken out of the way (moved far to the right with all on it), so the flowers' sheet and what is made beside it fill the view. */
export async function petsAway(s: Scene, sheetId: string): Promise<void> {
  await run(s, "item.move", { ids: [sheetId], dx: 20000, dy: 0 });
}
