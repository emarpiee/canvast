import { command, expect, test } from "./harness";
import type { App } from "./harness";
import { makePng } from "./png";
import { KEY_COMMANDS } from "../../src/settings/keymap";

/**
 * The live audit of the command rule (ADR 0205): every action of the app is a command an outside caller can run by id. It runs on every
 * `Tests` run. What was there before the rule is counted in scripts/lib/commands-todo.json (`live`); a count over it fails (a new action
 * that is not a command), and the counts only go down. The source is checked by `npm run check:commands`.
 *
 *   rule      every command has a fixed id, a hint, a risk and `exec` (commandRuleProblems)
 *   keys      every key of Settings > Shortcuts runs a command of the same id (a hold, as Space to pan, is a gesture and is not)
 *   options   a command given options it does not take, or of the wrong kind, says so and changes nothing; it never throws
 *   callers   an outside caller cannot run what only the person may, and its risky runs wait for the person
 *   screens   every button, menu row and switch shown on the canvas, in the Library and in Settings runs a command (`data-command`), or
 *             only changes what is shown (`data-view-state`), or opens a menu of commands (`aria-haspopup`)
 */
/** No allowance: every command follows the rule and every control runs one (the list of what was left emptied in 0.60.15). */
const live: { rule?: number; keys?: number; screens?: Record<string, number> } = {};
/** Gestures held down, not actions (a key that is pressed and held while dragging). */
const GESTURES = new Set(["view.panHold"]);

const ruleProblems = (app: App) => app.page.evaluate(() => window.__canvastDebug.commandRuleProblems());
const ids = (app: App) => app.page.evaluate(() => window.__canvastDebug.commandList().map((c) => c.id));

/** The controls shown now that run no command, or name one that is not there: their names, for the report. */
async function bareControls(app: App): Promise<string[]> {
  return app.page.evaluate(() => {
    const out: string[] = [];
    // (a control's command must be one the app has: a renamed or a mistyped id wires nothing and hides it from the list of commands)
    for (const el of document.querySelectorAll<HTMLElement>("[data-command]")) {
      if (!el.getClientRects().length || el.closest("[hidden], [inert], iframe")) continue;
      for (const id of (el.dataset["command"] ?? "").split(/[\s,]+/).filter(Boolean)) if (!window.__canvastDebug.hasCommand(id)) out.push(`no command "${id}": ${(el.getAttribute("aria-label") ?? el.getAttribute("title") ?? el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60)}`);
    }
    for (const el of document.querySelectorAll<HTMLElement>("button, [role=menuitem], [role=menuitemradio], [role=switch], input[type=checkbox]")) {
      if (!el.getClientRects().length || el.closest("[hidden], [inert], iframe")) continue;
      if (el.closest("[data-command], [data-view-state], [aria-haspopup]") || el.hasAttribute("aria-haspopup")) continue;
      const name = (el.getAttribute("aria-label") ?? el.getAttribute("title") ?? el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
      out.push(`${el.dataset["testid"] ?? el.className.toString().split(" ")[0] ?? el.tagName}: ${name}`);
    }
    return out;
  });
}

test("every command follows the rule, but those made before it (fewer each time)", async ({ app }) => {
  const problems = await ruleProblems(app);
  const all = await ids(app);
  console.log(`commands: ${all.length}; not following the rule yet: ${problems.length}`);
  for (const p of problems) console.log(`  ${p.id} (${p.source}): needs ${p.missing.join(", ")}`);
  expect(problems.length, "a new command must follow the rule (ADR 0205); see the list above").toBeLessThanOrEqual(live.rule ?? 0);
  // (a fixed id given twice is numbered by the registry: that is a mistake)
  const fixed = new Set(all.filter((id) => !/^[a-z]+:[a-z0-9-]+$/.test(id)));
  expect(all.filter((id) => /-\d+$/.test(id) && fixed.has(id.replace(/-\d+$/, ""))), "no fixed id twice").toEqual([]);
  expect(app.consoleErrors).toEqual([]);
});

test("every key of Settings > Shortcuts runs the command of the same id", async ({ app }) => {
  const have = new Set(await ids(app));
  const missing = KEY_COMMANDS.filter((k) => !GESTURES.has(k.id) && !have.has(k.id)).map((k) => `${k.id} (${k.name})`);
  console.log(`keys without a command: ${missing.length}`);
  for (const m of missing) console.log(`  ${m}`);
  expect(missing.length, "a new key must run a command").toBeLessThanOrEqual(live.keys ?? 0);
});

test("a command given wrong options says so and changes nothing; an outside caller cannot do what only the person may", async ({ app }) => {
  const p = app.page;
  // something on the canvas, selected, so that most commands can run
  await p.evaluate(() => window.__canvastDebug.runCommand("tool.shape"));
  await app.drag({ x: 500, y: 300 }, { x: 640, y: 420 });
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.selection().length)).toBe(1);
  const before = await p.evaluate(() => JSON.stringify(window.__canvastDebug.objects()));
  const report = await p.evaluate(async () => {
    const d = window.__canvastDebug;
    const bad: string[] = [];
    for (const c of d.commandList()) {
      const tries: Array<Record<string, unknown>> = [{ __none: 1 }];
      for (const o of c.options) tries.push({ [o.name]: o.type === "number" ? "x" : o.type === "boolean" || o.type === "ids" ? 7 : o.type === "choice" ? "__none" : { not: "text" } });
      for (const t of tries) {
        try {
          const r = await d.runCommand(c.id, t, "test");
          if (r.ok) bad.push(`${c.id} took ${JSON.stringify(t)}`);
        } catch (e) {
          bad.push(`${c.id} threw ${(e as Error).message}`);
        }
      }
    }
    return bad;
  });
  expect(report, "every command refuses options that do not fit").toEqual([]);
  expect(await p.evaluate(() => JSON.stringify(window.__canvastDebug.objects())), "and nothing changed").toBe(before);
  // an outside caller: deleting from the canvas is undone by Undo, and asks nothing (an agent editing would ask hundreds of times)
  const run = (id: string): Promise<{ ok: boolean }> => p.evaluate((i) => window.__canvastDebug.runCommand(i, {}, "agent"), id);
  const dialog = p.getByRole("dialog").filter({ hasText: "An AI agent wants to" });
  expect((await run("edit.delete")).ok).toBe(true);
  await expect(dialog).toHaveCount(0);
  expect(await p.evaluate(() => window.__canvastDebug.objects().length)).toBe(0);
  // deleting everywhere (the file and all its uses) asks the person first, with its own dialog; Cancel keeps it all
  await p.getByTestId("import-input").setInputFiles({ name: "kept.png", mimeType: "image/png", buffer: makePng(40, 40, () => [200, 60, 60, 255]) });
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
  await p.evaluate(() => window.__canvastDebug.select(window.__canvastDebug.objects().map((o) => o.id)));
  const refused = run("edit.deleteEverywhere");
  const asks = p.getByTestId("confirm-dialog");
  await expect(asks).toContainText("everywhere?");
  await asks.getByRole("button", { name: "Cancel" }).click();
  await refused;
  expect(await p.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
  // the person's files, even their names: an agent asks once, and the answer holds
  const search = (): Promise<{ ok: boolean }> => p.evaluate(() => window.__canvastDebug.runCommand("library.search", { query: "kept" }, "agent"));
  const first = search(), second = search();
  await expect(asks).toContainText("use your files?");
  await asks.getByRole("button", { name: "Allow" }).click();
  expect((await first).ok && (await second).ok).toBe(true);
  expect((await run("read.items")).ok).toBe(true);
  await expect(asks).toHaveCount(0);
  // only the person may: an agent never changes the agents' own settings, whatever it asks
  const own = await p.evaluate(() => window.__canvastDebug.runCommand("settings.set", { key: "agents.readOnly", value: false }, "agent"));
  expect(own.ok).toBe(false);
  const unknown = await p.evaluate(() => window.__canvastDebug.runCommand("edit.undoo", {}, "agent"));
  expect(unknown.ok === false && unknown.suggest).toContain("edit.undo");
  expect(app.consoleErrors).toEqual([]);
});

test("every control on the canvas, in the Library, in the Notes view's pages and in Settings runs a command the app has, but those made before the rule (fewer each time)", async ({ app }) => {
  const p = app.page;
  const counts: Record<string, number> = {};
  const look = async (view: string): Promise<void> => {
    // (a view draws some of its parts after it opens: counted once the count holds for three looks in a row)
    let bare = await bareControls(app);
    for (let same = 0, tries = 0; same < 2 && tries < 40; tries++) {
      await p.waitForTimeout(250);
      const again = await bareControls(app);
      same = again.length === bare.length ? same + 1 : 0;
      bare = again;
    }
    counts[view] = bare.length;
    console.log(`${view}: ${bare.length} controls without a command`);
    for (const b of bare) console.log(`  ${b}`);
  };
  await p.evaluate(() => window.__canvastDebug.runCommand("tool.shape"));
  await app.drag({ x: 500, y: 300 }, { x: 640, y: 420 });
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.selection().length)).toBe(1);
  await look("canvas");
  await p.getByTestId("view-assets").click();
  await expect(p.locator("body")).toHaveAttribute("data-view", "assets");
  await look("library");
  // (the Notes view: each page, by its own command, as its tab runs it)
  for (const [page, id] of [["notes", "go.notePage"], ["tasks", "go.tasks"], ["kanban", "go.kanban"], ["calendar", "go.calendar"]] as const) {
    expect(await p.evaluate((c) => window.__canvastDebug.runCommand(c), id), `${id} opens its page`).toMatchObject({ ok: true });
    await expect(p.locator("body")).toHaveAttribute("data-view", "notes");
    await expect(p.locator(".pl-tabs [aria-selected=true]"), "its page is drawn").toHaveCount(1);
    await look(`notes ${page}`);
  }
  await p.getByTestId("view-settings").click();
  await expect(p.locator("body")).toHaveAttribute("data-view", "settings");
  await look("settings");
  for (const [view, n] of Object.entries(counts)) expect(n, `${view}: a new control must run a command (ADR 0205)`).toBeLessThanOrEqual(live.screens?.[view] ?? 0);
});

test("item.move and item.size place items on the view, sheet and all, one undo step each; item.create takes an outline's width and dash", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown>) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; value?: { items: Array<{ id: string; box: { x: number; y: number; w: number; h: number } | null }> } }>;
  const made = (await run("item.create", { kind: "rect", x: 500, y: 300, w: 100, h: 80, width: 6, dash: "dashed" })).made!;
  const shape = await p.evaluate((id) => window.__canvastDebug.objects().find((o) => o.id === id), made[0]!);
  expect(shape).toMatchObject({ dash: [3, 2] });
  const box = async () => (await run("read.items", {})).value!.items.find((i) => i.id === made[0])!.box!;
  const w0 = (await box()).w;
  expect(await run("item.move", { ids: made, x: 620, y: 200 })).toMatchObject({ ok: true });
  expect(await box()).toMatchObject({ x: 620, y: 200 });
  expect(await run("item.move", { ids: made, dx: -20 })).toMatchObject({ ok: true });
  expect((await box()).x).toBe(600);
  expect(await run("item.size", { ids: made, w: 2 * w0 })).toMatchObject({ ok: true });
  const sized = await box();
  expect(sized).toMatchObject({ x: 600, y: 200 });
  expect(Math.abs(sized.w - 2 * w0)).toBeLessThan(2); // (the outline grows with it)
  await p.keyboard.press("Control+z");
  await p.keyboard.press("Control+z");
  expect((await box()).x).toBe(620);
  expect(await run("item.move", { ids: ["nothing"], x: 0 })).toMatchObject({ ok: false });
  // Select hidden copies: a copy put back exactly on the one it came from is selected, not the one under it.
  const sel = () => p.evaluate(() => window.__canvastDebug.selection());
  await run("select.items", { ids: made });
  await run("edit.duplicate", {});
  const copy = await sel();
  expect(copy).toHaveLength(1);
  expect(copy).not.toEqual(made);
  await run("select.copies", {});
  expect(await sel(), "beside it, it is no hidden copy").toEqual([]);
  await run("item.move", { ids: copy, x: 620, y: 200 });
  await run("select.copies", {});
  expect(await sel()).toEqual(copy);
});

test("a key's command is one row in Activity, its repeats folded: not listed again as the press it came in", async ({ app }) => {
  const p = app.page;
  await command(p, "item.create", { kind: "text", x: 0, y: 0, w: 200, text: "copy me" });
  await command(p, "select.items", { ids: await p.evaluate(() => window.__canvastDebug.objects().map((o: { id: string }) => o.id)) });
  await p.mouse.move(640, 400);
  await p.keyboard.press("Control+d");
  await p.keyboard.press("Control+d");
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().length)).toBe(3);
  await command(p, "activity.show");
  const rows = p.getByTestId("activity").locator(".act-row", { hasText: "Duplicate" });
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("×2");
});

test("an AI agent's pointer goes to the control of the command it runs: the tool's button, never the canvas", async ({ app }) => {
  const p = app.page;
  await command(p, "settings.set", { key: "agents.on", value: true });
  await p.evaluate(() => window.__canvastDebug.agentShown(true));
  await p.evaluate(() => window.__canvastDebug.agentRun("tool.pen", {}));
  const pen = (await p.locator('.rail [data-tool="pen"]').boundingBox())!;
  // (its tip: the button's middle, from the top layer)
  await expect.poll(async () => {
    const r = await p.locator(".agent-pointer").boundingBox();
    return !!r && Math.abs(r.y - (pen.y + pen.height / 2)) < 2 && r.x >= pen.x && r.x <= pen.x + pen.width;
  }).toBe(true);
  await expect(p.locator(".agent-pointer"), "and goes, a few seconds after").toBeHidden({ timeout: 8000 });
});

test("each button at the top right runs its own command when pressed (a data-command alone wires nothing)", async ({ app }) => {
  const p = app.page;
  for (const id of ["activity-open", "reference-open"]) {
    const want = await p.getByTestId(id).getAttribute("data-command");
    await p.getByTestId(id).click();
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.commandsRun()), `${id} runs ${want}`).toContain(want);
  }
  await expect(p.getByTestId("activity")).toBeVisible();
  // Activity opens again where it was put (its place is kept when it closes)
  const win = p.getByTestId("activity");
  const head = (await win.locator("header").first().boundingBox())!;
  await p.mouse.move(head.x + 40, head.y + head.height / 2);
  await p.mouse.down();
  await p.mouse.move(head.x + 40 + 160, head.y + head.height / 2 + 120, { steps: 6 });
  await p.mouse.up();
  const moved = (await win.boundingBox())!;
  await command(p, "activity.close");
  await expect(win).toBeHidden();
  await command(p, "activity.show");
  await expect.poll(async () => { const b = (await win.boundingBox())!; return [Math.round(b.x - moved.x), Math.round(b.y - moved.y)]; }).toEqual([0, 0]);
});
