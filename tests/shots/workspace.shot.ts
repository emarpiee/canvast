// README pictures of "The endless canvas", "Your workspace and data", "Exporting and sharing" and "The interface, settings and keys":
// the showcase for depth, a studio's boards for moving around, and each panel and dialog doing its job (manifest.ts).
import { resolve } from "node:path";
import { APP_URL, exportWith } from "../e2e/harness";
import { test, expect, type Scene } from "./scene";

/** The showcase (showcase.canvast, drawn by scripts/showcase/build.mjs) imported and its canvas open. */
async function showcase(s: Scene): Promise<void> {
  const p = s.p;
  await p.getByTestId("save-status").click();
  await p.getByTestId("set-import-input").setInputFiles(resolve("showcase.canvast"));
  await p.getByTestId("choose-ok").click();
  await p.getByTestId("confirm-ok").click();
  await expect(p.getByTestId("toast").filter({ hasText: /Imported/ })).toBeVisible({ timeout: 60_000 });
  await p.keyboard.press("Escape");
  await p.getByTestId("workspace-nav").click();
  await p.getByTestId("workspace-menu").getByText("Powers of two", { exact: true }).click();
  if (await p.getByTestId("workspace-menu").isVisible()) await p.keyboard.press("Escape");
  await s.blur();
}
async function bookmarks(s: Scene, open: boolean): Promise<void> {
  if ((await s.p.locator(".bookmarks-panel").isVisible()) !== open) await s.p.getByRole("button", { name: "Bookmarks panel", exact: true }).click();
}
async function go(s: Scene, name: string): Promise<void> {
  await bookmarks(s, true);
  await s.p.getByRole("button", { name: `Go to ${name}` }).click();
  await s.settle(900);
  await bookmarks(s, false);
}
/** A studio's boards: a picture book and its references, with canvases named as such work is. */
async function studio(s: Scene): Promise<void> {
  const p = s.p;
  const op = (...a: string[]): Promise<void> => p.evaluate((x) => window.__canvastDebug.workspaceOp(...(x as [never])), a);
  const tree = async () => (await p.evaluate(() => window.__canvastDebug.session().tree))!;
  // (each board's first canvas is renamed, the others added)
  const fill = async (boardId: string, names: string[]): Promise<void> => {
    for (const [i, name] of names.entries()) {
      if (i > 0) await op("newCanvas", boardId);
      const b = (await tree()).find((x) => x.id === boardId)!;
      await op("renameCanvas", b.canvases.at(-1)!.id, name);
    }
  };
  const first = (await tree())[0]!;
  await op("renameBoard", first.id, "Picture book");
  await fill(first.id, ["Cover", "Spread 1", "Spread 2"]);
  await op("newBoard");
  const refs = (await tree()).at(-1)!;
  await op("renameBoard", refs.id, "References");
  await fill(refs.id, ["Value studies", "Colour studies"]);
}

test("hero", async ({ scene: s }) => {
  await showcase(s);
  await go(s, "1 · The Solar System");
  await s.shot("hero");
});

test("deep-zoom", async ({ scene: s }) => {
  await showcase(s);
  await go(s, "19 · One million levels down");
  await s.shot("deep-zoom");
});

test("zoom-out", async ({ scene: s }) => {
  await showcase(s);
  await go(s, "7 · The multiverse (1,000 levels up)");
  await s.shot("zoom-out");
});

test("tour", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 300 });
  await showcase(s);
  await bookmarks(s, true);
  await s.p.getByRole("button", { name: "Play bookmark tour" }).click();
  for (let i = 0; i < 12; i++) { await s.p.keyboard.press("ArrowRight"); await s.settle(150); }
  await s.shot("tour");
});

test("switcher", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 40 });
  await studio(s);
  await s.p.getByTestId("workspace-nav").click();
  await expect(s.p.getByTestId("workspace-menu")).toBeVisible();
  await s.shot("switcher", await s.around({ els: ['[data-testid="workspace-menu"]', '[data-testid="workspace-nav"]'], pad: 20 }));
});

test("bookmarks", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 40 });
  const art = await s.art("random_sketch-20220819", "value_study-20231014", "random_sketch-color_study-20240707", "take-me-back-to-november-nft-20211101");
  await s.canvas("References");
  const ids = await s.placeRow(art, 400);
  // (each view kept under its study's title, from the file name)
  const names = ["Random sketch", "Value study", "Random sketch, color study", "Take me back to November, NFT"];
  for (const [i, id] of ids.entries()) {
    await s.fit([id], 0.6);
    await bookmarks(s, true);
    await s.p.evaluate((n) => window.__canvastDebug.runCommand("bookmark.add", { name: n }, "test"), names[i]!);
    await expect(s.p.getByText(names[i]!, { exact: true }).first()).toBeVisible();
    await s.settle();
  }
  await s.settle();
  await s.shot("bookmarks");
});

test("canvas-search", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 160 });
  const art = await s.art("sketch-20250220", "sketch-20250525", "sketch-20250218-0001", "random_sketch-20220819", "oscar_isaac-value_study-20220511", "value_study-20231014", "yellow_fruit-color_study-20240703");
  await s.canvas("Studies");
  const ids = await s.placeRow(art);
  await s.select(ids.slice(0, 4));
  await s.p.getByRole("button", { name: "Tags panel", exact: true }).click();
  await s.p.getByLabel("Add a tag to the selection").fill("sketch");
  await s.p.keyboard.press("Enter");
  await s.p.getByRole("button", { name: "Tags panel", exact: true }).click();
  await s.select([]);
  await s.fit(ids, 0.8);
  await s.p.locator("#canvas").focus();
  await s.p.keyboard.press("Control+f");
  await s.p.keyboard.type("#sketch");
  await s.settle(600);
  await s.shot("canvas-search");
});

test("command-palette", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 178 });
  const art = await s.art("take-me-back-to-november-nft-20211101");
  await s.canvas("Refs");
  const [id] = await s.place(art);
  await s.fit([id!], 0.6);
  await s.select([id!]);
  await s.p.keyboard.press("Control+Enter");
  await s.p.keyboard.type("flip");
  await s.settle();
  await s.shot("command-palette");
});

test("settings", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 178 });
  await s.p.getByTestId("view-settings").click();
  await s.p.getByRole("tab", { name: "Appearance" }).click();
  await s.settle();
  await s.shot("settings");
});

test("ai-agents", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 260 });
  await s.p.getByTestId("view-settings").click();
  await s.p.getByRole("tab", { name: "AI agents" }).click();
  // (the code the canvast tools showed, typed; then the switch: it looks for the tools on this computer, which are not running here)
  const code = s.p.locator('[data-row="agents.code"] input');
  await code.fill("K7QM-3XPA-9TRB");
  await code.press("Tab");
  await s.p.locator('[data-row="agents.on"] input').check();
  await expect(s.p.locator('[data-row="agents.on"] input')).toBeChecked();
  await s.settle();
  await s.shot("ai-agents", await s.around({ els: ['[data-panel="agents"]'], pad: 8 }));
});

// (an AI agent at work, as a real link shows it: agentRun answers through the link's own code, so its pointer, the button and the list are drawn)
const agentScene = async (s: Parameters<Parameters<typeof test>[2]>[0]["scene"]): Promise<string[]> => {
  const art = await s.art("yellow_fruit-color_study-20240703", "take-me-back-to-november-nft-20211101");
  await s.canvas("Moodboard");
  const placed = await s.placeRow(art);
  await s.fit(placed, 0.6, [0.5, 0.42]);
  await s.p.evaluate(() => window.__canvastDebug.setSetting("agents.on", true));
  await s.settle();
  return placed;
};

test("agent-pointer", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 220 });
  const placed = await agentScene(s);
  const box = await s.box(placed);
  // the agent labels the references it was asked to sort: a note under them, in its own words
  const r = (await s.p.evaluate(({ x, y }) => window.__canvastDebug.agentRun("item.create", { kind: "text", x, y, w: 420, text: "Compare the values of these two studies" }), { x: (box!.minX + box!.maxX) / 2 - 210, y: box!.maxY + 28 })) as { ok: boolean; made?: string[] };
  expect(r.ok).toBe(true);
  // (the person's own selection cleared, so the text's bar is not over the picture; the pointer stays on what the agent made)
  await s.p.evaluate(() => window.__canvastDebug.runCommand("select.none"));
  await s.settle(300);
  await s.shot("agent-pointer", await s.around({ objects: [...placed, ...(r.made ?? [])], pad: 72 }));
});

test("agent-activity", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 220 });
  const placed = await agentScene(s);
  for (const [id, options] of [["select.items", { ids: placed }], ["edit.sheet", {}], ["tag.add", { tag: "light study", ids: placed }], ["view.fitSelection", {}]] as const) await s.p.evaluate(({ id, options }) => window.__canvastDebug.agentRun(id, options), { id, options });
  await s.p.evaluate(() => window.__canvastDebug.agentShown(true));
  await s.settle(300);
  await s.shot("agent-button", await s.around({ els: [".view-settings"], pad: 16 }));
  // (the chip opens a menu when an agent is connected: its "What they did", the agents.activity command, opens Activity on their tab)
  await s.p.evaluate(() => window.__canvastDebug.runCommand("agents.activity", {}, "ui"));
  await expect(s.p.getByTestId("activity")).toBeVisible();
  await s.p.locator('[data-testid="activity"] [data-tab="agents"]').click();
  await s.settle();
  await s.shot("agent-activity", await s.around({ els: ['[data-testid="activity"]'], pad: 12 }));
});

test("agent-control", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 220 });
  await agentScene(s);
  await s.p.evaluate(() => window.__canvastDebug.agentShown(true));
  // (the agent picks the Pen to draw the line of action: its pointer glides to the Pen's button and presses it)
  await s.p.evaluate(() => window.__canvastDebug.agentRun("tool.pen", {}));
  await expect(s.p.locator(".agent-pointer")).toBeVisible();
  await s.settle(700);
  await s.shot("agent-control", await s.around({ els: ['.rail [data-tool="pen"]', ".agent-pointer-label"], pad: 40 }));
});

// (what an artist did on a mood board: tagged the studies, mirrored one, and made three copies of it by a key for value studies)
test("activity", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 220 });
  const art = await s.art("value_study-20231014", "yellow_fruit-color_study-20240703", "random_sketch-color_study-20240707");
  await s.canvas("Moodboard");
  const placed = await s.placeRow(art);
  await s.fit(placed, 0.55, [0.3, 0.5]);
  const run = (id: string, options: Record<string, unknown> = {}) => s.p.evaluate(({ id, options }) => window.__canvastDebug.runCommand(id, options as never, "ui"), { id, options });
  await run("activity.clear");
  await run("tag.add", { tag: "still-life", ids: placed.slice(0, 2) });
  await run("select.items", { ids: [placed[2]!] });
  await run("edit.flipH");
  for (let i = 0; i < 3; i++) await s.p.keyboard.press("Control+d");
  await run("activity.show");
  await expect(s.p.getByTestId("activity")).toBeVisible();
  await s.settle();
  await s.shot("activity", await s.around({ els: ['[data-testid="activity"]'], pad: 12 }));
});

test("macros", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 260 });
  const set = (name: string, description: string, steps: unknown[]) => s.p.evaluate((o) => window.__canvastDebug.runCommand("macro.set", o as never, "ui"), { name, description, steps });
  await set("Mirror check", "Flip the selection to see its proportions fresh, and zoom to it", [{ id: "edit.flipH" }, { id: "view.fitSelection" }]);
  await set("Tidy references", "Put the selection on a sheet and tag it reference", [{ id: "edit.sheet" }, { id: "tag.add", options: { tag: "reference" } }]);
  await s.p.evaluate(() => window.__canvastDebug.runCommand("macro.manage", {}, "ui"));
  await expect(s.p.getByTestId("macro-list-dialog")).toBeVisible();
  await s.settle();
  await s.shot("macros", await s.around({ els: ['[data-testid="macro-list-dialog"]'], pad: 12 }));
});

test("paste-name", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 40 });
  await s.p.getByTestId("view-settings").click();
  await s.p.getByRole("tab", { name: "Saving to the library" }).click();
  // (references pasted while working on a canvas, named after it)
  const row = s.p.locator('[data-row="library.pasteName"]');
  await row.locator("input").fill("ref-{canvas}-{yyyymmdd}");
  await row.locator("input").press("Tab");
  await s.settle();
  await s.shot("paste-name", await s.around({ els: ['[data-row="library.pasteName"]'], pad: 24 }));
});

test("shortcuts", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 260 });
  await s.p.getByTestId("view-settings").click();
  await s.p.getByRole("tab", { name: "Shortcuts" }).click();
  await s.settle();
  await s.shot("shortcuts");
});

test("info-bar", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 178 });
  const art = await s.art("yellow_fruit-color_study-20240703", "take-me-back-to-november-nft-20211101");
  await s.canvas("Refs");
  await s.placeRow(art);
  await s.p.evaluate(() => window.__canvastDebug.setSetting("ui.info", "technical"));
  await s.settle(1200);
  await s.shot("info-bar", { x: 0, y: 900 - 70, width: 1440, height: 70 });
});

test("storage", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 210 });
  await s.p.getByTestId("save-status").click();
  await s.settle();
  await s.shot("storage");
});

test("advanced-export", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 210 });
  const hs = await s.art("johnny_depp-color_study-20240710", "random_sketch-color_study-20240707", "wild_rift-paint_your_poro-event-20241220", "sketch-20250220", "sketch-20250525", "jurko_bohun-color_study-20241021", "take-me-back-to-november-nft-20211101", "yellow_fruit-color_study-20240703");
  await s.p.getByTestId("save-status").click();
  await s.p.getByTestId("set-export-advanced").click();
  await expect(s.p.getByTestId("advanced-export")).toBeVisible();
  for (const h of hs.slice(0, 3)) await s.p.locator(`[data-ax-item="${h}"]`).check();
  await s.settle();
  await s.shot("advanced-export", await s.around({ els: ['[data-testid="advanced-export"]'], pad: 30 }));
});

test("delete-all", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 20 });
  await s.p.getByTestId("save-status").click();
  await s.p.getByTestId("reset-all").click();
  await s.settle();
  await s.shot("delete-all");
});

test("take-over", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 178 });
  const art = await s.art("value_study-20231014", "yellow_fruit-color_study-20240703");
  await s.canvas("Refs");
  await s.placeRow(art);
  await s.fit();
  const second = await s.p.context().newPage();
  await second.goto(APP_URL);
  await second.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await second.addStyleTag({ content: ".hud-dev,.hud-debug{display:none!important}" });
  await expect.poll(() => second.evaluate(() => window.__canvastDebug.session().readOnly)).toBe(true);
  await second.waitForTimeout(800);
  await second.mouse.move(720, 894);
  await second.screenshot({ path: resolve(process.env["CANVAST_SHOTS_DIR"] ?? "shots", "take-over.png") });
});

test("export", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 220 });
  const art = await s.art("ms_paint_sketch_4-20230609", "ms_paint_sketch_3-20230608", "ms_paint_sketch_5-20230613", "uncharted_ocean-20230424");
  await s.canvas("Page 1");
  const ids = await s.place(art);
  await s.fit(ids, 0.6);
  await s.select(ids);
  await s.p.keyboard.press("Shift+A");
  await expect.poll(async () => (await s.objects()).some((o) => o.container)).toBe(true);
  const pg = (await s.objects()).find((o) => o.container)!.id;
  await s.select([pg]);
  await (await s.control('[data-layout-flow="grid"]')).click();
  await (await s.control("[data-layout-columns]")).fill("2");
  await (await s.control("[data-layout-columns]")).press("Enter");
  await s.select([pg]);
  await exportWith(s.p, "exportpic");
  await s.settle(1000);
  await s.shot("export");
});

test("export-each", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 220 });
  const art = await s.art("random_sketch-color_study-20240707", "jurko_bohun-color_study-20241021", "johnny_depp-color_study-20240710", "yellow_fruit-color_study-20240703");
  await s.canvas("Panels");
  const ids = await s.placeRow(art);
  await s.select(ids);
  await exportWith(s.p, "exportpic");
  // (it may open as one picture of all four, with a button for each on its own)
  await s.settle(600);
  if (await s.p.getByTestId("export-each").isVisible()) await s.p.getByTestId("export-each").click();
  await s.p.locator("[data-mini]").nth(1).waitFor();
  // (one study left out, the files named by a pattern, and a 2× copy of each for screens that need it)
  await s.p.locator('[data-mini="3"] .ex-frame').click();
  await s.p.locator('[data-ex="name"]').fill("###-{name}");
  if ((await s.p.locator("[data-ex-more]").getAttribute("aria-expanded")) !== "true") await s.p.locator("[data-ex-more]").click();
  await s.p.locator('[data-variant="2x"]').click();
  await s.settle(1000);
  await s.shot("export-each");
});

test("first-minutes", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 178 });
  await s.settle(800);
  await s.shot("first-minutes");
});

test("agents-drawing", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 40 });
  await s.canvas("Still life");
  await s.p.evaluate(() => window.__canvastDebug.setSetting("agents.on", true));
  await s.p.evaluate(() => window.__canvastDebug.agentShown(true));
  // an agent draws a still life, shape by shape: a table, a ball and a box, while the person's view and tool stay as they are
  const parts: Array<Record<string, unknown>> = [
    { kind: "rect", x: 380, y: 560, w: 680, h: 120, fill: "#7a5a3a", stroke: null, name: "Table" },
    { kind: "ellipse", x: 520, y: 380, w: 180, h: 180, fill: "#d9a62e", stroke: null, name: "Ball" },
    { kind: "rect", x: 760, y: 360, w: 200, h: 200, fill: "#8a9aa8", stroke: null, name: "Box" },
  ];
  const made: string[] = [];
  for (const o of parts) {
    const r = (await s.p.evaluate((x) => window.__canvastDebug.agentRun("item.create", x), o)) as { ok: boolean; made?: string[] };
    expect(r.ok).toBe(true);
    made.push(...(r.made ?? []));
  }
  await s.p.evaluate(() => window.__canvastDebug.runCommand("select.none"));
  await s.settle(300);
  await s.shot("agents-drawing", await s.around({ objects: made, pad: 80 }));
});
