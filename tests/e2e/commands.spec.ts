import { chooseInMenu, command, expect, test } from "./harness";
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

test("drawing by numbers, as an AI agent does: strokes, a path, SVG and text on a sheet from its corner, nodes, a turn, what was made read back, and a picture of it", async ({ app }) => {
  const p = app.page;
  type R = { ok: boolean; made?: string[]; value?: any; error?: string };
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<R>;
  const object = (id: string) => p.evaluate((i) => window.__canvastDebug.objects().find((o) => o.id === i), id) as Promise<any>;
  // A sheet keeps the fill it is asked for, and says its own size.
  const sheet = await run("item.create", { kind: "sheet", x: 400, y: 100, w: 600, h: 400, fill: "#0a0a0a", name: "Poster" });
  expect(await object(sheet.made![0]!)).toMatchObject({ fill: "#0a0a0a", name: "Poster" });
  expect(sheet.value.size).toEqual({ w: 600, h: 400 });
  const on = sheet.made![0]!;
  // Seen from far: everything below is still placed by the sheet's own px.
  await run("view.zoomOut");
  await run("view.zoomOut");
  const details = async (id: string) => (await run("read.item", { ids: [id] })).value[0];
  const box = await run("item.create", { kind: "rect", sheet: on, x: 50, y: 40, w: 200, h: 100, fill: "#ff0000", stroke: null, opacity: 0.5, name: "Red" });
  expect(await details(box.made![0]!)).toMatchObject({ sheet: on, boxOnSheet: { x: 50, y: 40, w: 200, h: 100 }, opacity: 0.5, name: "Red", clippedBy: [on] });
  // A line of the fine pen passes through every point given, on a curve; a pencil's line is one item; several lines are one undo step.
  const line = await run("stroke.create", { points: [[300, 300], [350, 250], [400, 300]], width: 4, color: "#3e63dd", sheet: on });
  expect(line.made).toHaveLength(1);
  const drawn = await object(line.made![0]!);
  expect(drawn).toMatchObject({ kind: "stroke", color: "#3e63dd", parent: on });
  expect(drawn.points.length / 2).toBeGreaterThan(20);
  const pencil = await run("stroke.create", { points: [[10, 10], [60, 60]], pen: "pencil", sheet: on });
  expect(pencil.made).toHaveLength(1);
  const many = await run("strokes.create", { strokes: [{ points: [[0, 350], [100, 350]] }, { points: [[0, 370], [100, 370]], color: "#30a46c" }], width: 6, sheet: on, name: "Word" });
  expect(many.value.strokes).toBe(2);
  // (one group, whose id stands for both in any command)
  expect((await run("read.groups", { filter: "word" })).value).toMatchObject([{ id: many.value.group, name: "Word", items: 2, sheet: on }]);
  expect((await run("item.setEffects", { ids: [many.value.group], blur: 50, shadow: { y: 60, opacity: 50 } })).ok).toBe(true);
  for (const m of many.made!) expect(await object(m)).toMatchObject({ adjust: { blur: 50, dropY: 60, dropOpacity: 50 } });
  expect(await run("item.setEffects", { ids: many.made, blur: 9000 })).toMatchObject({ ok: false });
  await run("item.setEffects", { ids: many.made, blur: 0, shadow: null });
  expect((await object(many.made![0]!)).adjust?.blur).toBeUndefined();
  await run("edit.undo");
  await run("edit.undo");
  await run("edit.undo");
  expect(await Promise.all(many.made!.map(object))).toEqual([undefined, undefined]);
  expect(await run("stroke.create", { points: [[0, 0]] })).toMatchObject({ ok: false });
  // A path with a curve, its nodes read, one moved and set again.
  const path = await run("path.create", { d: "M0 0 C0 50 100 50 100 0 Z", x: 300, y: 50, fill: "#ffcc00", sheet: on });
  const id = path.made![0]!;
  expect(await object(id)).toMatchObject({ kind: "path", fill: "#ffcc00", stroke: null, parent: on });
  const nodes = (await run("path.getNodes", { id, sheet: on })).value.nodes;
  expect(nodes).toEqual([{ closed: true, nodes: [[300, 50, 300, 50, 300, 100], [400, 50, 400, 100, 400, 50]] }]);
  nodes[0].nodes[1][0] = 450;
  expect(await run("path.setNodes", { id, nodes, sheet: on })).toMatchObject({ ok: true });
  expect((await run("path.getNodes", { id, sheet: on })).value.nodes[0].nodes[1][0]).toBe(450);
  expect(await run("path.create", { d: "hello" })).toMatchObject({ ok: false });
  const text0 = await run("item.create", { kind: "text", text: "Note", x: 500, y: 20, size: 20, sheet: on });
  // Turned by an angle, then to one.
  await run("item.rotate", { ids: box.made, degrees: 30 });
  await run("item.rotate", { ids: box.made, degrees: 15 });
  expect((await details(box.made![0]!)).rotation).toBe(45);
  await run("item.rotate", { ids: box.made, degrees: 0, mode: "to" });
  expect(await details(box.made![0]!)).toMatchObject({ rotation: 0, boxOnSheet: { x: 50, y: 40, w: 200, h: 100 } });
  // SVG text as shapes, fitted; a script in it is left out and never run.
  const svg = await run("svg.insert", { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>window.__ran = 1</script><rect width="10" height="10" fill="#00ff00" onload="window.__ran = 1"/></svg>', x: 500, y: 300, w: 50, sheet: on });
  expect(await details(svg.made![0]!)).toMatchObject({ fill: "#00ff00", boxOnSheet: { x: 500, y: 300, w: 50, h: 50 } });
  expect(await p.evaluate(() => (window as { __ran?: number }).__ran)).toBeUndefined();
  // A command given ids acts on them with nothing selected before: a line made a shape; what it cannot act on is said, the selection kept.
  const open = await run("path.create", { d: "M0 0 C20 40 60 40 80 0", x: 300, y: 320, width: 6, sheet: on });
  await run("select.items", { ids: box.made });
  expect(await run("path.outline", { ids: text0.made })).toMatchObject({ ok: false, error: "Select a path with an outline, or a pen stroke." });
  expect(await p.evaluate(() => window.__canvastDebug.selection())).toEqual(box.made);
  expect(await run("path.outline", { ids: open.made })).toMatchObject({ ok: true });
  // Two shapes of a sheet made one: the result is on that sheet, and cut by it.
  const two = await Promise.all([420, 450].map((x) => run("path.create", { d: "M0 0 L60 0 L60 60 L0 60 Z", x, y: 180, fill: "#8e4ec6", sheet: on })));
  const union = await run("bool.union", { ids: two.flatMap((x) => x.made!) });
  const whole = (await p.evaluate(() => window.__canvastDebug.objects().find((o) => (o as { result?: string }).result)!.id)) as string;
  expect(union.ok).toBe(true);
  expect(await details(whole)).toMatchObject({ sheet: on, clippedBy: [on], boxOnSheet: { x: 420, y: 180, w: 90, h: 60 } });
  // An SVG's page is what is fitted, named by its width and height too: what is drawn in it keeps its place; its shapes are one named group.
  const page = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><circle cx="25" cy="25" r="20" fill="#123456"/><rect x="60" y="10" width="20" height="20" fill="#654321"/></svg>';
  const art = await run("svg.insert", { svg: page, x: 100, y: 250, w: 200, h: 100, sheet: on, name: "Page" });
  expect((await details(art.made![0]!)).boxOnSheet).toMatchObject({ x: 110, y: 260, w: 80, h: 80 });
  expect((await run("read.groups", { filter: "page" })).value).toMatchObject([{ id: art.value.group, items: 2 }]);
  const tight = await run("svg.insert", { svg: page, x: 100, y: 250, w: 150, sheet: on, fit: "content" });
  expect((await details(tight.made![0]!)).boxOnSheet).toMatchObject({ x: 100, w: 80 });
  await run("edit.delete", { ids: [tight.value.group] });
  expect(await object(tight.made![0]!)).toBeUndefined();
  // A text with its font, size and colour in one step; a font that is not there is said.
  const text = await run("item.create", { kind: "text", text: "Hello", x: 60, y: 200, size: 40, font: "inter", fill: "#ffffff", sheet: on });
  const t = await details(text.made![0]!);
  expect(t).toMatchObject({ text: "Hello", size: 40, color: "#ffffff", font: null, sheet: on });
  expect(t.letters.h).toBeLessThan(40);
  expect((await run("text.setStyle", { ids: text.made, style: { font: "No such font" } })).error).toContain("No font");
  expect((await run("read.fonts")).value[0]).toMatchObject({ family: "Inter" });
  expect((await run("read.fonts", { filter: "handwriting" })).value).toEqual([]);
  const patterns = (await run("read.patterns")).value.length;
  expect(patterns).toBeGreaterThan(50);
  expect((await run("read.patterns", { filter: "waves" })).value.length).toBeLessThan(patterns);
  // The picture: the sheet alone, its own shape, the red box's half red where it is; nothing was saved.
  const before = await p.evaluate(() => window.__canvastDebug.catalogEntries().then((e) => e.length));
  const shot = await run("read.image", { sheet: on, maxWidth: 600 });
  expect(shot.value).toMatchObject({ width: 600, height: 400, image: { mimeType: "image/png" } });
  const at = (x: number, y: number) => p.evaluate(async ([data, x, y]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const g = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d")!;
    g.drawImage(img, 0, 0);
    return [...g.getImageData(x as number, y as number, 1, 1).data];
  }, [shot.value.image.data, x, y] as const);
  expect(await at(580, 20)).toEqual([10, 10, 10, 255]);
  const red = await at(240, 60);
  expect(Math.abs(red[0]! - 133)).toBeLessThan(3);
  expect((await at(525, 325)).slice(0, 3)).toEqual([0, 255, 0]);
  // That picture put in as a locked reference, and traced: its colours as shapes over it.
  const ref = await run("picture.insert", { data: shot.value.image.data, x: 0, y: 0, w: 300, sheet: on, opacity: 0.5, locked: true, name: "Reference" });
  expect(await object(ref.made![0]!)).toMatchObject({ kind: "image", locked: true, opacity: 0.5, name: "Reference", parent: on });
  expect((await details(ref.made![0]!)).boxOnSheet).toMatchObject({ x: 0, y: 0, w: 300, h: 200 });
  const traced = await run("picture.trace", { id: ref.made![0], colours: 4, name: "Traced" });
  expect(traced.value.colours.length).toBeGreaterThan(1);
  expect((await run("read.groups", { filter: "traced" })).value[0].boxOnSheet).toMatchObject({ x: 0, y: 0, w: 300, h: 200 });
  expect(await run("picture.insert", { data: "aGVsbG8=" })).toMatchObject({ ok: false });
  expect((await run("read.image")).value.image.data.length).toBeGreaterThan(100);
  expect(await p.evaluate(() => window.__canvastDebug.catalogEntries().then((e) => e.length)), "the reference's file alone").toBe(before + 1);
  expect(app.consoleErrors).toEqual([]);
});

test("read from a picture and bent: its subject's outline, its lines, a mesh from below, a warp of shape, text and picture, a smudge, and the Reshape tool by hand (1.33 of the agent's report)", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; changed?: string[]; value?: any; note?: string; error?: string }>;
  const object = (id: string) => p.evaluate((i) => window.__canvastDebug.objects().find((o) => o.id === i), id) as Promise<any>;
  const made = async (id: string, o: Record<string, unknown>): Promise<string> => { const r = await run(id, o); expect(r, `${id}: ${r.error}`).toMatchObject({ ok: true }); return r.made![0]!; };
  const data = await p.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 300, height: 200 }), g = c.getContext("2d")!;
    (g.fillStyle = "#dddddd"), g.fillRect(0, 0, 300, 200), (g.fillStyle = "#cc2222"), g.beginPath(), g.arc(150, 100, 60, 0, 7), g.fill();
    return c.toDataURL("image/png").split(",")[1]!;
  });
  const sheet = await made("item.create", { kind: "sheet", x: 420, y: 160, w: 600, h: 400 });
  const pic = await made("picture.insert", { data, x: 0, y: 0, w: 300, sheet });
  // The red disc: found by itself and by a point on it, a closed path of few nodes as large as it is.
  for (const how of [{}, { at: [150, 100], sheet }]) {
    const id = await made("picture.outline", { id: pic, ...how }), o = await object(id), b = (await run("read.item", { ids: [id] })).value[0].boxOnSheet;
    expect([o.sub.length, o.sub[0].closed, o.parent]).toEqual([1, true, sheet]);
    expect(o.sub[0].n.length / 6).toBeLessThan(16);
    for (const [k, v] of Object.entries({ x: 90, y: 40, w: 120, h: 120 })) expect(Math.abs(b[k] - v), k).toBeLessThan(8);
    await run("edit.delete", { ids: [id] });
  }
  const lines = await run("picture.trace", { id: pic, as: "lines" });
  expect(lines).toMatchObject({ ok: true });
  expect(lines.made).toHaveLength(1);
  await run("edit.delete", { ids: lines.made });
  // (the Trace menu's rows run on the selected picture: a row's own options reach its command)
  await p.evaluate((i) => window.__canvastDebug.select([i]), pic);
  const count = () => p.evaluate(() => window.__canvastDebug.objects().length);
  const n0 = await count();
  await chooseInMenu(p, "tracemenu", "picture.trace:Contour lines");
  await expect.poll(count).toBe(n0 + 1);
  await run("edit.undo");
  await expect.poll(count).toBe(n0);
  const half = await run("picture.trace", { id: pic, colours: 2, sheet, area: [0, 0, 150, 200] });
  expect(half.value.shapes).toHaveLength(2);
  expect((await run("read.item", { ids: half.made })).value[0].boxOnSheet.w).toBeLessThanOrEqual(151);
  await run("edit.delete", { ids: half.made });
  // A mesh in the colours under it: red in the middle, grey at its corners; the person's selection is left alone.
  const over = await made("item.create", { kind: "rect", x: 60, y: 10, w: 180, h: 180, sheet, fill: "#000000" });
  await run("select.none");
  expect(await run("paint.meshFrom", { ids: [over], columns: 5, rows: 5 })).toMatchObject({ ok: true });
  const mesh = (await object(over)).fill.mesh;
  expect(mesh.points).toHaveLength(25);
  expect(parseInt(mesh.points[12][2].slice(1, 3), 16) - parseInt(mesh.points[12][2].slice(3, 5), 16)).toBeGreaterThan(120);
  expect(mesh.points[0][2].slice(0, 7)).toBe("#dddddd");
  expect(await run("picture.setAdjust", { ids: [pic], values: { saturation: -100 } })).toMatchObject({ ok: true });
  expect((await object(pic)).adjust).toMatchObject({ saturation: -100 });
  expect(await p.evaluate(() => window.__canvastDebug.selection().length)).toBe(0);
  // Bent: a shape keeps its id, a text becomes shapes, a picture a new one over the old, which is hidden; one undo step.
  const bar = await made("item.create", { kind: "rect", x: 320, y: 40, w: 200, h: 20, sheet }), words = await made("item.create", { kind: "text", text: "Label", x: 320, y: 100, sheet });
  const bent = await run("item.warp", { ids: [bar, words, pic], bend: 90, sheet });
  expect(bent).toMatchObject({ ok: true });
  expect(bent.made).toHaveLength(1);
  expect([(await object(words)).kind, (await object(pic)).hidden, (await object(bent.made![0]!)).parent]).toEqual(["path", true, sheet]);
  await run("edit.undo");
  expect([(await object(words)).kind, (await object(pic)).hidden ?? false, await object(bent.made![0]!)]).toEqual(["text", false, undefined]);
  const smudge = await run("picture.smudge", { points: [[150, 100], [280, 100]], radius: 30, strength: 100, sheet });
  expect(smudge).toMatchObject({ ok: true });
  expect((await object(smudge.made![0]!)).parent).toBe(sheet);
  // By hand: the Reshape tool pushes the bar down where it is dragged, and a point of the grid moves a corner.
  await run("edit.delete", { ids: [smudge.made![0]] });
  const at = async (id: string) => (await run("read.item", { ids: [id] })).value[0].box as { x: number; y: number; w: number; h: number };
  await run("select.items", { ids: [bar] });
  await p.keyboard.press("r");
  const b0 = await at(bar), mid = { x: b0.x + b0.w / 2, y: b0.y + b0.h / 2 };
  await app.drag(mid, { x: mid.x, y: mid.y + 50 });
  const b1 = await at(bar);
  expect(b1.h).toBeGreaterThan(b0.h + 20);
  expect(Math.abs(b1.w - b0.w)).toBeLessThan(2);
  await run("tools.choose", { name: "reshape", value: "grid" });
  await p.mouse.move(b1.x + 1, b1.y + 1);
  await app.drag({ x: b1.x, y: b1.y }, { x: b1.x - 60, y: b1.y });
  expect((await at(bar)).x).toBeLessThan(b1.x - 40);
  expect(app.consoleErrors).toEqual([]);
});

test("the view turned and mirrored: what is seen is what is clicked and drawn on, nothing of the canvas changes, and it goes back straight (GG17)", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; error?: string }>;
  const { width, height } = p.viewportSize()!, c = { x: width / 2, y: height / 2 }, picked = () => p.evaluate(() => window.__canvastDebug.selection());
  const id = (await run("item.create", { kind: "rect", x: c.x + 130, y: c.y - 20, w: 60, h: 40, fill: "#cc2222" })).made![0]!;
  await run("select.none");
  const before = JSON.stringify(await p.evaluate(() => window.__canvastDebug.objects()));
  const clicked = async (x: number, y: number): Promise<string[]> => { await p.keyboard.press("v"); await p.mouse.click(c.x, c.y - 60); await p.mouse.click(x, y); return picked(); };
  await p.keyboard.press("Shift+M");
  expect(await clicked(c.x - 160, c.y), "mirrored: it is at the left").toEqual([id]);
  expect(await clicked(c.x + 160, c.y)).toEqual([]);
  await p.keyboard.press("Shift+N");
  expect(await clicked(c.x + 160, c.y)).toEqual([id]);
  await run("view.turnRight", { degrees: 90 });
  expect(await clicked(c.x, c.y + 160), "turned a quarter: it is below").toEqual([id]);
  // What is drawn lies where it was drawn, and the chips stand by the selection in the window.
  await run("select.none");
  await p.keyboard.press("p");
  await app.drag({ x: c.x - 100, y: c.y + 100 }, { x: c.x - 60, y: c.y + 100 });
  const line = await p.evaluate(() => window.__canvastDebug.objects().at(-1) as unknown as { id: string; kind: string });
  expect(line.kind).toBe("stroke");
  expect(await clicked(c.x - 80, c.y + 100)).toEqual([line.id]);
  await p.keyboard.press("Control+z");
  await run("view.straighten");
  expect(JSON.stringify(await p.evaluate(() => window.__canvastDebug.objects())), "nothing on the canvas changed").toBe(before);
  expect(app.consoleErrors).toEqual([]);
});

test("an own brush: items kept as a style, painted along a line by command and by the Pen, light when it is one shape (GG8)", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; value?: any; error?: string }>;
  const count = () => p.evaluate(() => window.__canvastDebug.objects().length);
  const leaf = (await run("item.create", { kind: "ellipse", x: 420, y: 120, w: 40, h: 16, fill: "#2e7d32" })).made![0]!, vein = (await run("item.create", { kind: "rect", x: 424, y: 127, w: 32, h: 2, fill: "#a5d6a7" })).made![0]!;
  const one = await run("brush.save", { ids: [leaf], name: "Leaf", spacing: 50 }), two = await run("brush.save", { ids: [leaf, vein], name: "Veined" });
  expect([one.value.parts, two.value.parts]).toEqual([1, 2]);
  const light = await run("brush.paint", { brush: one.value.brush, points: [[420, 300], [820, 300]], size: 40, seed: 3 });
  expect(light.value).toMatchObject({ stamps: 21, items: 1 });
  const box = (await run("read.item", { ids: light.made })).value[0].box;
  for (const [k, v] of Object.entries({ x: 400, y: 292, w: 440, h: 16 })) expect(Math.abs(box[k] - v), k).toBeLessThan(2);
  expect((await run("brush.paint", { brush: two.value.brush, points: [[420, 360], [620, 360]], size: 40, colors: ["#ff0000"], scatter: 50, turn: 90 })).value).toMatchObject({ stamps: 6, items: 12 });
  expect(await run("brush.paint", { brush: "no such brush", points: [[0, 0], [9, 9]] })).toMatchObject({ ok: false });
  // By hand: chosen in Styles, the Pen sets it along the line; one undo step.
  await run("style.apply", { style: one.value.brush });
  const before = await count();
  await app.drag({ x: 450, y: 450 }, { x: 750, y: 450 });
  await expect.poll(count).toBe(before + 1);
  expect(await p.evaluate(() => window.__canvastDebug.objects().at(-1)!.kind)).toBe("path");
  await p.keyboard.press("Control+z");
  expect(await count()).toBe(before);
  // With symmetry: the line is there in each of its places, one undo step (GG10).
  await run("tools.choose", { name: "penKind", value: "fine" });
  await run("tools.setSymmetry", { parts: 4, mirror: true, x: 700, y: 450 });
  await app.drag({ x: 760, y: 440 }, { x: 800, y: 420 });
  await expect.poll(count).toBe(before + 8);
  const boxes = (await run("read.item", { ids: await p.evaluate(() => window.__canvastDebug.objects().slice(-8).map((o) => o.id)) })).value.map((x: any) => x.box as { x: number; w: number });
  expect(Math.abs(Math.min(...boxes.map((x: any) => x.x)) - 600), "as far to the left as to the right").toBeLessThan(3);
  await p.keyboard.press("Control+z");
  expect(await count()).toBe(before);
  await run("tools.setSymmetry", { parts: 0 });
  // A point in time: kept apart, compared, and gone back to (GG18).
  const kept = await run("canvas.keepPoint", { name: "before" });
  expect(kept, kept.error).toMatchObject({ ok: true });
  await run("edit.delete", { ids: [leaf] });
  const since = await run("canvas.comparePoint", { id: kept.value.point });
  expect(since.value).toMatchObject({ same: before - 1, new: { count: 0 }, gone: { count: 1 } });
  await run("canvas.goBack", { id: kept.value.point });
  await expect.poll(count).toBe(before);
  expect(app.consoleErrors).toEqual([]);
});

test("an SVG's texts come in as texts where they are; a sticker's border; a drawing in other colours (FF10, GG12, GG13)", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; value?: any; note?: string; error?: string }>;
  const object = (id: string) => p.evaluate((i) => window.__canvastDebug.objects().find((o) => o.id === i), id) as Promise<any>;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><rect x="0" y="0" width="100" height="40" fill="#cc2222"/><rect x="20" y="10" width="60" height="20" fill="#7a1010"/><text x="200" y="100" font-size="40" fill="#cc2222" text-anchor="middle">Mid <tspan font-weight="bold">dle</tspan></text><g transform="translate(40 190) rotate(-90)"><text font-size="20">Up</text></g><text x="10" y="80" font-size="16">one<tspan x="10" dy="20">two</tspan></text></svg>';
  const r = await run("svg.insert", { svg, x: 420, y: 150 });
  expect(r.error ?? r.note ?? "").toBe("");
  const all = await Promise.all(r.made!.map(object)), texts = all.filter((o) => o.kind === "text");
  expect(texts.map((t) => t.md)).toEqual(["Mid dle", "Up", "one", "two"]);
  const letters = async (id: string) => (await run("read.item", { ids: [id] })).value[0].letters as { x: number; y: number; w: number; h: number };
  const mid = await letters(texts[0].id);
  expect(Math.abs(mid.x + mid.w / 2 - 620), "centred on its place").toBeLessThan(4);
  expect(Math.abs(mid.y + mid.h - 250), "on its baseline").toBeLessThan(3);
  expect(texts[0].color).toBe("#cc2222");
  expect(texts[1].rot).toBeTruthy();
  const [big, small] = all.filter((o) => o.kind === "path");
  const border = await run("path.offset", { ids: [big.id, small.id], by: 12, together: true, fill: "#ffffff" });
  expect(border.made, border.error).toHaveLength(1);
  const b = (await run("read.item", { ids: border.made })).value[0].box;
  for (const [k, v] of Object.entries({ x: 408, y: 138, w: 124, h: 64 })) expect(Math.abs(b[k] - v), k).toBeLessThan(2);
  expect((await object(border.made![0]!)).z).toBeLessThan((await object(big.id)).z);
  expect(await run("item.recolour", { ids: r.made, swap: { "#cc2222": "#2244cc" } })).toMatchObject({ ok: true });
  expect((await object(big.id)).fill).toBe("#2244cc");
  const dark = (await object(small.id)).fill as string;
  expect(parseInt(dark.slice(5, 7), 16)).toBeGreaterThan(parseInt(dark.slice(1, 3), 16));
  expect(app.consoleErrors).toEqual([]);
});

test("finishing a drawing: one light with its shadows, a print look, a wall, widths along a line, a page for the printer, a film, a comparison in numbers (GG4 to GG6, GG15, GG16, GG20, GG21)", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; changed?: string[]; value?: any; note?: string; error?: string }>;
  const object = (id: string) => p.evaluate((i) => window.__canvastDebug.objects().find((o) => o.id === i), id) as Promise<any>;
  const made = async (id: string, o: Record<string, unknown>): Promise<string> => { const r = await run(id, o); expect(r.error ?? "", id).toBe(""); return r.made![0]!; };
  const sheet = await made("item.create", { kind: "sheet", x: 420, y: 150, w: 400, h: 300 }), ball = await made("item.create", { kind: "ellipse", x: 200, y: 120, w: 80, h: 80, fill: "#3366cc", sheet });
  // The light at the left: the shadow falls to the right; moved to the right and set again, it falls to the left.
  const lit = await run("light.set", { sheet, at: [60, 160], ids: [ball], reach: 200, dark: 40 });
  expect(lit.made, lit.error).toHaveLength(2);
  expect((await object(ball)).adjust.dropX).toBeGreaterThan(10);
  const lamp = (await Promise.all(lit.made!.map(object))).find((o) => o.name === "Light")!;
  expect(await run("item.moveOnSheet", { ids: [lamp.id], x: 180, y: -40 })).toMatchObject({ ok: true });
  const again = await run("light.set", { sheet, ids: [ball] });
  expect(again.made, again.error).toHaveLength(1);
  expect((await object(ball)).adjust.dropX).toBeLessThan(0);
  expect(await object(lamp.id), "the one before is gone").toBeUndefined();
  // Compared in numbers: the drawing with itself is the same, with a dark card it is lighter.
  const card = await made("item.create", { kind: "rect", x: 900, y: 150, w: 120, h: 90, fill: "#000000" });
  expect((await run("read.compare", { sheet, with: [sheet], show: "grid", cells: 4 })).value.colour.flat()).toEqual(Array(16).fill(0));
  expect(Math.min(...(await run("read.compare", { sheet, with: [card], show: "grid", cells: 4 })).value.light.flat())).toBeGreaterThan(20);
  const dots = await made("picture.printLook", { ids: [ball], look: "halftone", size: 6 });
  expect((await object(dots)).parent).toBe(sheet);
  await run("item.transform", { ids: [card], plane: { to: [1500, 195], near: "left" } });
  const n = (await object(card)).sub[0].n as number[], right = n.filter((_, i) => i % 6 === 0), tall = (at: number): number => { const ys = n.filter((_, i) => i % 6 === 1 && Math.abs(n[i - 1]! - at) < 1e-6 * Math.abs(at || 1) + 1e-9); return Math.max(...ys) - Math.min(...ys); };
  expect(tall(Math.max(...right))).toBeLessThan(tall(Math.min(...right)));
  const line = await made("stroke.create", { points: [[420, 520], [720, 520]], width: 2 });
  expect(await run("path.setWidths", { ids: [line], widths: [2, 30, 2] })).toMatchObject({ ok: true });
  const b = (await run("read.item", { ids: [line] })).value[0].box;
  expect(Math.abs(b.h - 30)).toBeLessThan(3);
  expect((await object(line)).kind).toBe("path");
  const page = await run("export.print", { sheet, width: 100, dpi: 100, bleed: 3 });
  expect(page.error ?? "").toBe("");
  expect(page.value).toMatchObject({ mm: { width: 100, height: 75, bleed: 3 }, dpi: 100 });
  const film = await run("export.film", { sheet, seconds: 3, width: 320 });
  expect(film.error ?? "").toBe("");
  const kept = await p.evaluate(() => window.__canvastDebug.catalogEntries().then((l) => l.map((e) => e.name)));
  expect(kept.some((x) => x.endsWith(".pdf")) && kept.some((x) => x.endsWith(".webm")), kept.join()).toBe(true);
  // Blinking shows and hides it, and stores nothing.
  const before = JSON.stringify(await object(ball));
  await run("view.blink", { ids: [ball], every: 200 });
  await p.waitForTimeout(500);
  await run("view.blink");
  expect(JSON.stringify(await object(ball))).toBe(before);
  expect(app.consoleErrors).toEqual([]);
});

test("a pattern of the canvas's own items, as an AI agent makes it: a group is one motif, a wrong value is named, its background fills the gaps, and it outlives its source", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; value?: any; error?: string; note?: string }>;
  const object = (id: string) => p.evaluate((i) => window.__canvastDebug.objects().find((o) => o.id === i), id) as Promise<any>;
  // The motif: a red square with a blue one in its middle, named by the SVG's own <g>.
  const svg = await run("svg.insert", { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 100"><defs><g id="eye"><rect width="100" height="100" fill="#ff0000"/><rect x="30" y="30" width="40" height="40" fill="#0000ff"/></g></defs><use href="#eye"/><use href="#eye" x="120"/></svg>', x: 400, y: 80 });
  const eyes = (await run("read.groups", { filter: "eye" })).value as Array<{ id: string; items: number }>;
  expect(eyes.map((g) => g.items)).toEqual([2, 2]);
  expect(svg.made).toHaveLength(4);
  const fill = (extra: Record<string, unknown>) => ({ type: "texture", src: { kind: "objects", ids: [eyes[0]!.id] }, scale: 1, spacing: [1, 1], vary: { each: true }, background: "#00ff00", ...extra });
  const bad = await run("item.create", { kind: "rect", x: 400, y: 250, w: 400, h: 400, fill: fill({ tile: "brick" }) });
  expect(bad).toMatchObject({ ok: false });
  expect(bad.error).toContain('"tile"');
  const shape = (await run("item.create", { kind: "rect", x: 400, y: 250, w: 400, h: 400, stroke: null, fill: fill({}) })).made!;
  expect((await run("paint.set", { ids: shape, which: "fill", paint: fill({ vary: { order: "random" } }) })).error).toContain('"vary.order"');
  // Whole tiles of 100 px with 100 px between them: the blue middle in the red square, the background between.
  const colours = async () => {
    const shot = await run("read.image", { ids: shape, maxWidth: 400 });
    return p.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const g = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d")!;
      g.drawImage(img, 0, 0);
      return [[100, 50], [65, 50], [10, 50]].map(([x, y]) => [...g.getImageData(x!, y!, 1, 1).data].slice(0, 3).map((v) => (v > 127 ? 1 : 0)).join(""));
    }, shot.value.image.data);
  };
  await expect.poll(colours).toEqual(["001", "100", "010"]);
  // In two colours: the red is one or the other, the blue eye stays.
  const seen = async (ids: string[], maxWidth = 400) => {
    const shot = await run("read.image", { ids, maxWidth });
    return p.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const g = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d", { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, img.width, img.height).data, n: Record<string, number> = {};
      for (let i = 0; i < d.length; i += 4) { const k = [d[i]!, d[i + 1]!, d[i + 2]!].map((v) => Math.round(v / 85)).join(""); n[k] = (n[k] ?? 0) + 1; }
      const side = (x: number) => Array.from({ length: img.height }, (_, y) => [d[(y * img.width + x) * 4]!, d[(y * img.width + x) * 4 + 1]!, d[(y * img.width + x) * 4 + 2]!]);
      const same = (x: number, z: number) => { const [a, b] = [side(x), side(z)]; return a.filter((c, y) => c.every((v, i) => Math.abs(v - b[y]![i]!) < 60)).length / img.height; };
      // (across the seam, and the average of columns as far apart inside: no seam is seen when the two are alike)
      const inside = Array.from({ length: 20 }, (_, k) => Math.round(((k + 0.5) / 20) * (img.width - 10))).map((x) => same(x, x + 3));
      return { n, seam: same(img.width - 2, 1) - inside.reduce((x, y) => x + y, 0) / inside.length };
    }, shot.value.image.data);
  };
  expect((await run("paint.set", { ids: shape, which: "fill", paint: fill({ scale: 0.5, vary: { colours: ["#ffff00", "#ff00ff"] } }) })).ok).toBe(true);
  await expect.poll(async () => { const { n } = await seen(shape); return [(n["330"] ?? 0) > 500, (n["303"] ?? 0) > 500, (n["003"] ?? 0) > 100, (n["300"] ?? 0) < 50]; }).toEqual([true, true, true, true]);
  // Scattered, with the other motif small in the gaps; one repeat of it is a seamless tile: its sides meet.
  const look = await run("paint.set", { ids: shape, which: "fill", paint: fill({ look: "scattered", spacing: undefined, vary: undefined, scale: 0.2, filler: { ids: [eyes[1]!.id], size: 0.3 } }) });
  expect(look.error).toBeUndefined();
  expect(await object(shape[0]!)).toMatchObject({ fill: { tile: "scatter", filler: { size: 0.3 }, vary: { order: "apart" } } });
  const tile = await run("fill.makeTile", { ids: shape });
  expect(tile.made).toHaveLength(1);
  await expect.poll(async () => (await seen(tile.made!, 2000)).seam, "its left side meets its right, as columns inside it meet").toBeGreaterThan(-0.1);
  expect(await run("paint.set", { ids: shape, which: "fill", paint: fill({ look: "kaleidoscope", spacing: undefined, vary: undefined }) })).toMatchObject({ ok: true });
  await expect.poll(async () => ((await seen(shape)).n["300"] ?? 0) > 1000).toBe(true);
  expect((await run("fill.makeTile", { ids: shape })).error).toContain("do not repeat");
  await run("edit.delete", { ids: tile.made });
  // A pattern that keeps its size: the shape twice as wide, its tiles as big as before.
  await run("paint.set", { ids: shape, which: "fill", paint: fill({ fixed: true }) });
  await run("item.size", { ids: shape, w: 800, h: 400 });
  expect((await object(shape[0]!)).fill.scale).toBeCloseTo(0.5, 2);
  await run("edit.undo");
  // A linked copy shows the original as it is now.
  const linked = await run("edit.linkedCopy", { ids: [eyes[0]!.id] });
  expect(linked.made).toHaveLength(1);
  await run("paint.set", { ids: [svg.made![1]!], which: "fill", paint: "#00ffff" });
  await expect.poll(async () => ((await seen(linked.made!)).n["033"] ?? 0) > 1000, "the copy's middle, recoloured with the original's").toBe(true);
  await run("edit.undo");
  await run("edit.delete", { ids: linked.made });
  await run("paint.set", { ids: shape, which: "fill", paint: fill({}) });
  // Its source deleted: hidden instead, said, and the pattern is still drawn; once hidden, deleting it is meant.
  const gone = await run("edit.delete", { ids: [eyes[0]!.id] });
  expect(gone.note).toContain("hidden, not deleted");
  for (const id of svg.made!.slice(0, 2)) expect(await object(id)).toMatchObject({ hidden: true });
  await expect.poll(colours).toEqual(["001", "100", "010"]);
  await run("edit.delete", { ids: svg.made!.slice(2) });
  expect(await object(svg.made![2]!), "what no pattern is made of is deleted").toBeUndefined();
  // A sheet of a size at 100%, whatever the zoom.
  await run("view.zoomOut");
  const sheet = await run("item.create", { kind: "sheet", x: 10, y: 10, w: 640, h: 320, units: "full" });
  expect(sheet.value.size).toEqual({ w: 640, h: 320 });
  expect(app.consoleErrors).toEqual([]);
});

test("an objects fill on an outline, on letters and beside another alike, and what an AI agent is told: a tile in free room, a union's group, a pen stroke's clean outline, what cannot be", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; value?: any; error?: string }>;
  const object = (id: string) => p.evaluate((i) => window.__canvastDebug.objects().find((o) => o.id === i), id) as Promise<any>;
  const rect = async (x: number, y: number, w: number, h: number, o: Record<string, unknown> = {}) => (await run("item.create", { kind: "rect", x, y, w, h, stroke: null, ...o })).made![0]!;
  const reds = await rect(380, 80, 60, 60, { fill: "#ff0000" }), blues = await rect(460, 80, 60, 60, { fill: "#0000ff" });
  const of = (id: string, extra: Record<string, unknown> = {}) => ({ type: "texture", src: { kind: "objects", ids: [id] }, vary: { each: true }, ...extra });
  /** The share of an item's picture that is red, and that is blue. */
  const seen = async (id: string) => {
    const shot = await run("read.image", { ids: [id], maxWidth: 400, background: "white" });
    return p.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const g = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d")!;
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, img.width, img.height).data;
      let red = 0, blue = 0;
      for (let i = 0; i < d.length; i += 4) (red += Number(d[i]! > 200 && d[i + 1]! < 60 && d[i + 2]! < 60)), (blue += Number(d[i]! < 60 && d[i + 1]! < 60 && d[i + 2]! > 200));
      return { red: (4 * red) / d.length, blue: (4 * blue) / d.length };
    }, shot.value.image.data);
  };
  // Two shapes alike but for what they are filled with: each shows its own.
  const one = await rect(380, 180, 120, 120, { fill: of(reds) }), two = await rect(520, 180, 120, 120, { fill: of(blues) });
  await expect.poll(async () => [(await seen(one)).red > 0.9, (await seen(two)).blue > 0.9, (await seen(two)).red < 0.05]).toEqual([true, true, true]);
  // Round the edge of a shape, on its outline alone; and the letters of a text.
  const framed = await rect(380, 330, 200, 120, { fill: "#ffffff" });
  await run("item.setStrokeWidth", { ids: [framed], px: 30 });
  expect(await run("paint.set", { ids: [framed], which: "stroke", paint: of(reds, { tile: "edge" }) })).toMatchObject({ ok: true });
  await expect.poll(async () => { const { red } = await seen(framed); return red > 0.35 && red < 0.6; }).toBe(true);
  const words = (await run("item.create", { kind: "text", text: "WWW", x: 620, y: 330, size: 90 })).made![0]!;
  expect(await run("paint.set", { ids: [words], which: "fill", paint: of(blues, { scale: 0.5 }) })).toMatchObject({ ok: true });
  await expect.poll(async () => (await seen(words)).blue > 0.1).toBe(true);
  expect((await run("paint.set", { ids: [words], which: "fill", paint: { type: "texture", src: { kind: "asset", hash: "a".repeat(64) } } })).error).toContain("fills shapes only");
  // Deleted, what an outline is made of is hidden, as a fill's.
  await run("edit.delete", { ids: [reds] });
  expect(await object(reds)).toMatchObject({ hidden: true });
  expect((await run("paint.set", { ids: [one], which: "fill", paint: of(one) })).error).toContain("itself");
  // A tile lands in free room, and where it is told.
  const tile = (await run("fill.makeTile", { ids: [one] })).made![0]!, boxes = (await run("read.item", { ids: [tile, two] })).value as Array<{ box: { x: number; y: number; w: number; h: number } }>;
  expect(boxes[0]!.box.x, "past the shape beside it").toBeGreaterThan(boxes[1]!.box.x + boxes[1]!.box.w);
  const placed = (await run("fill.makeTile", { ids: [one], x: 400, y: 500 })).made![0]!;
  expect((await run("read.item", { ids: [placed] })).value[0].box).toMatchObject({ x: 400, y: 500, w: 30, h: 30 });
  // A union says which group it made; a pen stroke's outline is a clean shape.
  const union = await run("bool.union", { ids: [await rect(700, 80, 60, 60, { fill: "#00aa00" }), await rect(730, 100, 60, 60, { fill: "#00aa00" })] });
  expect((await object(union.value.shape)).groups).toContain(union.value.group);
  const pen = (await run("stroke.create", { points: [[700, 200], [760, 260], [800, 190]], pen: "fine", width: 12 })).made![0]!;
  expect(await run("path.outline", { ids: [pen] })).toMatchObject({ ok: true });
  const outline = await object(pen);
  expect(outline).toMatchObject({ kind: "path", stroke: null });
  expect(outline.sub.reduce((n: number, s: { n: number[] }) => n + s.n.length / 6, 0)).toBeLessThan(60);
  expect((await run("item.resizeOnSheet", { ids: [one, two], w: 50, h: 50 })).error).toContain("item.size");
  expect((await run("item.setEffects", { ids: [two], blur: 1600 })).ok).toBe(true);
  expect(app.consoleErrors).toEqual([]);
});

test("pens by command: as wide as asked, one item each, no dots when see-through, changed and erased after, your own items as a pen, and a saved pen that is followed", async ({ app }) => {
  const p = app.page;
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<{ ok: boolean; made?: string[]; removed?: string[]; value?: any; error?: string }>;
  const object = (id: string) => p.evaluate((i) => window.__canvastDebug.objects().find((o) => o.id === i), id) as Promise<any>;
  /** How many shades of dark an item's picture has, and how high its ink is in the middle. */
  const seen = async (id: string) => {
    const box = (await run("read.item", { ids: [id] })).value[0].box, shot = await run("read.image", { ids: [id], maxWidth: 600, background: "white" });
    return p.evaluate(async ([data, w]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const g = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d")!;
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, img.width, img.height).data, n = new Map<number, number>(), x = img.width >> 1;
      for (let i = 0; i < d.length; i += 4) n.set(d[i]! >> 4, (n.get(d[i]! >> 4) ?? 0) + 1);
      let high = 0;
      for (let y = 0; y < img.height; y++) high += Number(d[(y * img.width + x) * 4]! < 200);
      return { high: (high * (w as number)) / img.width, shades: [...n].filter(([v, k]) => v < 15 && k > d.length / 4 / 100).length, darkest: Math.min(...[...n].filter(([, k]) => k > 20).map(([v]) => v)) };
    }, [shot.value.image.data, box.w] as const);
  };
  const wave = (y: number) => Array.from({ length: 30 }, (_, i) => [400 + i * 12, y]);
  const made: Record<string, string> = {};
  const [kinds, y0] = [["fine", "ink", "marker", "pencil", "crayon", "brush", "watercolour", "highlighter", "dashed"], 80];
  const all = await run("strokes.create", { strokes: kinds.map((pen, i) => ({ pen, points: wave(y0 + i * 45), width: 16, color: "#101010" })), group: false });
  expect(all.made, "one item for each stroke").toHaveLength(kinds.length);
  kinds.forEach((k, i) => (made[k] = all.made![i]!));
  for (const k of ["fine", "marker", "highlighter"]) expect((await run("read.item", { ids: [made[k]!] })).value[0], k).toMatchObject({ lineWidth: 16, pen: { kind: k } });
  expect(Math.abs((await seen(made["marker"]!)).high - 16), "16 px is 16 px").toBeLessThan(2.5);
  expect((await seen(made["pencil"]!)).shades, "grain").toBeGreaterThan((await seen(made["fine"]!)).shades + 3);
  // See-through ink that turns sharply: one tone, no darker dots where it meets itself.
  const zig = (await run("stroke.create", { pen: "ink", width: 16, color: "#000000", opacity: 0.5, smooth: 0, points: [[400, 560], [470, 620], [540, 560], [610, 620]] })).made![0]!;
  expect((await seen(zig)).darkest).toBeGreaterThanOrEqual(7);
  // Changed after it was drawn, cut in two, and drawn with items of the canvas.
  expect(await run("stroke.setPen", { ids: [made["fine"]!], pen: "brush", width: 24, taper: "both", wobble: 20 })).toMatchObject({ ok: true });
  expect((await run("read.item", { ids: [made["fine"]!] })).value[0]).toMatchObject({ lineWidth: 24, pen: { kind: "brush", taper: "both", wobble: 20 } });
  const cut = await run("stroke.erase", { ids: [made["ink"]!], points: [[570, 90], [570, 160]], size: 12 });
  expect(cut.made).toHaveLength(2);
  expect(await object(made["ink"]!)).toBeUndefined();
  const leaf = (await run("item.create", { kind: "ellipse", x: 900, y: 80, w: 40, h: 20, fill: "#ff0000", stroke: null })).made![0]!;
  const trail = await run("stroke.create", { points: wave(640), width: 20, objects: { ids: [leaf], spacing: 0.3 } });
  expect(await object(trail.made![0]!)).toMatchObject({ fill: null, stroke: { type: "texture", tile: "edge", src: { ids: [leaf] } } });
  // A saved pen: the stroke given it follows it.
  const pen = (await run("style.save", { kind: "pen", name: "Sketch", value: { kind: "pencil", widthPx: 6, color: "#3355aa", wobble: 10 } })).value.id as string;
  expect(await run("style.apply", { ids: [made["dashed"]!], style: pen })).toMatchObject({ ok: true });
  expect(await object(made["dashed"]!)).toMatchObject({ color: "#3355aa", pen: { kind: "pencil", wobble: 10 } });
  await run("style.set", { style: pen, value: { kind: "ink", widthPx: 12, color: "#aa3355" } });
  await expect.poll(async () => (await run("read.item", { ids: [made["dashed"]!] })).value[0]).toMatchObject({ lineWidth: 12, stroke: "#aa3355", pen: { kind: "ink", wobble: 0 } });
  expect(app.consoleErrors).toEqual([]);
});

test("an AI agent works on a canvas the person is not looking at: shapes, a fill, a layer's name and a picture of it, saved there; the open canvas and the view stay", async ({ app }) => {
  const p = app.page;
  type R = { ok: boolean; made?: string[]; value?: any; error?: string; canvas?: { id: string; open: boolean } };
  const run = (id: string, o: Record<string, unknown> = {}, canvas?: string) => p.evaluate(([i, o, c]) => window.__canvastDebug.agentRun(i as string, o as Record<string, unknown>, c as string | undefined), [id, o, canvas] as const) as Promise<R>;
  const open = () => p.evaluate(() => window.__canvastDebug.objects().map((o) => String((o as { name?: string }).name))) as Promise<string[]>;
  await run("item.create", { kind: "rect", x: 300, y: 200, w: 100, h: 80, name: "Mine", fill: "#ff0000" });
  const boards = (await run("read.canvases")).value as Array<{ id: string; canvases: Array<{ id: string }> }>;
  const first = boards[0]!.canvases[0]!.id;
  // The person goes to a new canvas, then to the Library: what the agent does next is still on its own canvas.
  await p.evaluate((b) => window.__canvastDebug.workspaceOp("newCanvas", b, "Second"), boards[0]!.id);
  await expect.poll(open).toEqual([]);
  await command(p, "go.library");
  const made = await run("item.create", { kind: "rect", x: 450, y: 200, w: 100, h: 80, name: "Theirs" });
  expect(made).toMatchObject({ ok: true, canvas: { id: first, open: false } });
  expect(await run("paint.set", { ids: made.made, which: "fill", paint: "#00ff00" })).toMatchObject({ ok: true });
  expect(await run("layer.rename", { key: made.made![0], name: "Green" })).toMatchObject({ ok: true });
  expect((await run("item.create", { kind: "text", x: 300, y: 400, text: "Away", name: "Words" })).ok).toBe(true);
  // A named part of one shape is found by its name, and the SVG's answer lists its parts.
  const svg = await run("svg.insert", { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 20"><g id="leaf"><rect width="20" height="20"/></g><g id="eye"><rect x="30" width="20" height="20"/><rect x="35" y="5" width="9" height="9" fill="#fff"/></g></svg>', x: 600, y: 200 });
  expect(svg.value.parts).toMatchObject([{ name: "leaf", items: 1 }, { name: "eye", items: 2 }]);
  // (a pattern there is of that canvas's items, and is read back by the group it was asked for with)
  const eye = svg.value.parts[1].id as string;
  const pattern = await run("item.create", { kind: "rect", x: 300, y: 500, w: 200, h: 100, name: "Pattern", stroke: null, fill: { type: "texture", src: { kind: "objects", ids: [eye] }, spacing: [1, 1], background: "#0000ff" } });
  expect((await run("read.item", { ids: pattern.made })).value[0].fill.src.ids).toEqual([eye]);
  const shot = await run("read.image", { ids: pattern.made, maxWidth: 200 });
  const blue = await p.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const g = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let n = 0, dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 2]! > 200 && d[i]! < 60) n++; else if (d[i + 2]! < 60) dark++;
    return [n > 500, dark > 500];
  }, shot.value.image.data);
  expect(blue, "its background, and its motif").toEqual([true, true]);
  expect((await run("view.zen")).error, "what is only for the screen").toContain("works only on the canvas the person has open");
  expect(await p.evaluate(() => window.__canvastDebug.objects().length), "nothing on the person's canvas").toBe(0);
  await expect(p.locator("#canvas"), "nor was their view changed").toBeHidden();
  // Named, the open canvas is worked on, from the Library too.
  const second = ((await run("read.canvases")).value as typeof boards)[0]!.canvases.map((c) => c.id).find((c) => c !== first)!;
  expect((await run("item.create", { kind: "rect", x: 300, y: 200, w: 50, h: 50, name: "Here" }, second)).canvas).toBeUndefined();
  await expect.poll(open).toEqual(["Here"]);
  // The person opens the agent's canvas: all of it is there, and goes on being saved.
  expect((await run("canvas.openId", { id: first })).ok).toBe(true);
  expect(await open(), "asked for by the agent, it works there: the person stays").toEqual(["Here"]);
  expect((await run("canvas.openId", { id: first, show: true })).ok).toBe(true);
  await expect.poll(async () => (await open()).slice(0, 3)).toEqual(["Mine", "Green", "Words"]);
  expect((await run("item.create", { kind: "rect", x: 300, y: 300, w: 50, h: 50, name: "After" })).ok).toBe(true);
  expect(await p.evaluate(() => window.__canvastDebug.flushSave()), "no other copy of it was written meanwhile").toBe("saved");
});

test("two AI agents and the person at once: each its own canvas, view, selection and undo; the person's view never moves, a taken canvas is said, and Pause, Stop and Undo are the person's", async ({ app }) => {
  const p = app.page;
  type R = { ok: boolean; made?: string[]; value?: any; error?: string; canvas?: { id: string } };
  const agent = (who: string) => (id: string, o: Record<string, unknown> = {}, canvas?: string) => p.evaluate(([w, i, o, c]) => window.__canvastDebug.agentRun(i as string, o as Record<string, unknown>, c as string | undefined, w as string), [who, id, o, canvas] as const) as Promise<R>;
  const [a, b] = [agent("one"), agent("two")];
  const names = () => p.evaluate(() => window.__canvastDebug.objects().map((o) => String((o as { name?: string }).name)).sort()) as Promise<string[]>;
  const camera = () => p.evaluate(() => JSON.stringify(window.__canvastDebug.camera()));
  await p.keyboard.press("u");
  await app.drag({ x: 400, y: 300 }, { x: 480, y: 360 }, 4);
  const mine = await p.evaluate(() => window.__canvastDebug.selection().slice());
  const before = await camera();
  // On the canvas the person has open: in a view of its own.
  const made = await a("item.create", { kind: "rect", x: 600, y: 300, w: 80, h: 60, name: "A", fill: "#ff0000" });
  await a("select.items", { ids: made.made });
  await a("view.zoomIn");
  expect((await a("read.selection")).value.items).toHaveLength(1);
  expect(await p.evaluate(() => window.__canvastDebug.selection().slice())).toEqual(mine);
  expect(await camera(), "the person's view is where it was").toBe(before);
  // The other agent makes a canvas, which is not opened, and works there; the first one's is taken.
  const boards = (await b("read.canvases")).value as Array<{ id: string; canvases: Array<{ id: string; agents?: string[]; open: boolean }> }>;
  expect(boards[0]!.canvases[0]!).toMatchObject({ open: true, agents: ["Tester"] });
  const own = (await b("canvas.newIn", { id: boards[0]!.id })).value.canvas as string;
  expect((await names()).length, "still on their own canvas").toBe(2);
  await Promise.all([...Array.from({ length: 12 }, (_, i) => a("item.create", { kind: "rect", x: 10 * i, y: 20, w: 20, h: 20, name: "A" })), ...Array.from({ length: 12 }, (_, i) => b("item.create", { kind: "ellipse", x: 10 * i, y: 20, w: 20, h: 20, name: "B" }))]);
  expect((await names()).filter((n) => n === "A")).toHaveLength(13);
  expect((await names()).filter((n) => n === "B")).toHaveLength(0);
  expect(((await b("read.items", { all: true })).value.items as Array<{ name: string }>).map((i) => i.name)).toEqual(Array(12).fill("B"));
  // Undo: the person's takes back the person's, the agent's its own.
  await p.keyboard.press("Control+z");
  expect(await names()).toEqual(Array(13).fill("A"));
  await a("edit.undo");
  expect(await names()).toHaveLength(12);
  // The person holds it back, lets it go on, and takes back all it did.
  await p.evaluate(() => window.__canvastDebug.runCommand("agents.stop", { agent: "one" }, "ui"));
  expect((await a("item.create", { kind: "rect", x: 0, y: 0, name: "A" })).error).toContain("stopped you");
  await p.evaluate(() => window.__canvastDebug.runCommand("agents.resume", { agent: "one" }, "ui"));
  await p.evaluate(() => window.__canvastDebug.runCommand("agents.undoWork", { agent: "one" }, "ui"));
  expect(await names()).toEqual([]);
  expect((await b("read.items", { all: true })).value.total).toBe(12);
  expect((await b("item.create", { kind: "rect", x: 300, y: 300, name: "B" })).canvas).toMatchObject({ id: own });
  expect(app.consoleErrors).toEqual([]);
});

test("looking closely and shading, as an AI agent does: an area, colours and a comparison read; words changed, items listed in part; effects in px, soft on one side, a surface; colours along a line; hair; shapes blended; a library picture placed", async ({ app }) => {
  const p = app.page;
  type R = { ok: boolean; made?: string[]; value?: any; error?: string; note?: string };
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<R>;
  const object = (id: string) => p.evaluate((i) => window.__canvastDebug.objects().find((o) => o.id === i), id) as Promise<any>;
  const on = (await run("item.create", { kind: "sheet", x: 400, y: 100, w: 600, h: 400, fill: "#ffffff" })).made![0]!;
  await run("view.zoomOut"); // (everything below is in the sheet's own px)
  const rect = async (x: number, y: number, w: number, h: number, fill: string, name: string) => (await run("item.create", { kind: "rect", sheet: on, x, y, w, h, fill, stroke: null, name })).made![0]!;
  const colours = async (points: number[][], o: Record<string, unknown> = {}) => (await run("read.colour", { points, sheet: on, ...o })).value.colours as Array<string | null>;
  const light = (c: string | null) => parseInt(c!.slice(1, 3), 16);
  const red = await rect(20, 20, 100, 100, "#ff0000", "Red"), blue = await rect(120, 20, 100, 100, "#0000ff", "Blue");
  // An area is that part, at the width asked; colours are read where they are, of one item alone too.
  expect((await run("read.image", { sheet: on, area: [100, 40, 40, 20], maxWidth: 400 })).value).toMatchObject({ width: 400, height: 200 });
  expect(await run("read.image", { sheet: on, area: [0, 0, 0, 10] })).toMatchObject({ ok: false });
  expect(await colours([[60, 60], [160, 60], [400, 60]])).toEqual(["#ff0000", "#0000ff", "#ffffff"]);
  expect(await colours([[160, 60]], { ids: [red] })).toEqual([null]);
  expect((await run("read.colour", { sheet: on, area: [30, 30, 50, 50] })).value).toEqual({ average: "#ff0000", main: ["#ff0000"] });
  expect((await run("read.compare", { ids: [red], with: [red], show: "difference" })).value).toMatchObject({ differs: 0, most: [] });
  expect((await run("read.compare", { ids: [red], with: [blue], show: "difference" })).value.differs).toBeGreaterThan(30);
  expect((await run("read.compare", { ids: [red], with: [blue], maxWidth: 612 })).value).toMatchObject({ width: 612, height: 300 });
  // Words changed, the look kept; a long list in part.
  const text = (await run("item.create", { kind: "text", sheet: on, x: 20, y: 300, text: "Before", size: 30, fill: "#aa0000" })).made![0]!, was = await object(text);
  expect(await run("text.setWords", { ids: [text], text: "After **all**" })).toMatchObject({ ok: true });
  expect(await object(text)).toMatchObject({ md: "After **all**", size: was.size, color: "#aa0000" });
  expect(await run("text.setWords", { ids: [red], text: "x" })).toMatchObject({ ok: false });
  expect((await run("read.items", { sheet: on, kind: "rect", brief: true })).value).toEqual({ items: [{ id: red, kind: "rect", name: "Red" }, { id: blue, kind: "rect", name: "Blue" }], total: 2 });
  expect((await run("read.items", { sheet: on, limit: 1, offset: 1 })).value).toMatchObject({ items: [{ id: blue }], total: 3 });
  // As soft in px on a small item as on a large one; soft on one side only.
  const small = await rect(300, 20, 50, 50, "#000000", "Small"), large = await rect(300, 100, 200, 100, "#000000", "Large");
  await run("item.setEffects", { ids: [small, large], blur: 4, unit: "px" });
  expect([(await object(small)).adjust.blur, (await object(large)).adjust.blur]).toEqual([400, 100]);
  await run("item.setEffects", { ids: [large], blur: 12, unit: "px", towards: 0 });
  const [sharpIn, sharpOut, softIn, softOut] = (await colours([[304, 150], [296, 150], [492, 150], [508, 150]])).map(light) as [number, number, number, number];
  expect([sharpIn < 25, sharpOut > 230], `sharp at the left: ${sharpIn} ${sharpOut}`).toEqual([true, true]);
  expect([softIn > 30, softOut < 225], `soft at the right: ${softIn} ${softOut}`).toEqual([true, true]);
  // A surface over the fill: lighter and darker places, on the item only.
  const cloth = await rect(20, 140, 160, 100, "#808080", "Cloth");
  await run("item.setEffects", { ids: [cloth], surface: { kind: "canvas", strength: 60, size: 50 } });
  const spots = (await colours(Array.from({ length: 40 }, (_, i) => [30 + i * 3.3, 150 + i * 2]))).map(light);
  expect(Math.max(...spots) - Math.min(...spots)).toBeGreaterThan(25);
  expect(await colours([[190, 190]])).toEqual(["#ffffff"]);
  // Colours along a line, straight and round; faded by how it is pressed.
  await run("stroke.create", { sheet: on, points: [[20, 270], [220, 270]], width: 12, colors: ["#ff0000", "#0000ff"] });
  const [a, b] = await colours([[26, 270], [214, 270]]);
  expect([light(a!) > 200, parseInt(b!.slice(5, 7), 16) > 200]).toEqual([true, true]);
  await run("stroke.create", { sheet: on, points: [[300, 300], [340, 260], [380, 300], [340, 340], [306, 312]], width: 10, colors: ["#00ff00", "#000000"] });
  const [from, to] = await colours([[302, 298], [309, 315]]);
  expect(parseInt(from!.slice(3, 5), 16)).toBeGreaterThan(parseInt(to!.slice(3, 5), 16) + 100);
  // A gradient mesh: a colour in each corner, drawn so, and kept when it is turned.
  const skin = (await run("item.create", { kind: "rect", sheet: on, x: 480, y: 220, w: 100, h: 60, stroke: null, fill: { type: "mesh", colours: [["#ff0000", "#0000ff"], ["#00ff00", "#ffffff"]] } })).made![0]!;
  const corners = async () => (await colours([[484, 223], [576, 223], [484, 277], [576, 277]])).map((c) => [1, 3, 5].map((i) => (parseInt(c!.slice(i, i + 2), 16) > 127 ? 1 : 0)).join(""));
  expect(await corners()).toEqual(["100", "001", "010", "111"]);
  await run("item.rotate", { ids: [skin], degrees: 180 });
  expect(await corners()).toEqual(["111", "010", "001", "100"]);
  await run("edit.delete", { ids: [skin] });
  // Hair: one group, under what it is told; cut where the shape ends.
  const hair = await run("strokes.inShape", { id: red, sheet: on, count: 50, length: 30, colors: ["#222222", "#aaaaaa"], inside: true, below: blue });
  // As one: the same strands in a few shapes; an item made under another, turned, inside a shape; a text as wide as its words; a group read in brief.
  const oneHair = await run("strokes.inShape", { id: red, sheet: on, count: 400, length: 30, colors: ["#222222", "#aaaaaa"], as: "one", name: "Light hair" });
  expect(oneHair.made!.length).toBeLessThanOrEqual(8);
  expect(oneHair.value.strokes).toBeGreaterThan(200);
  expect((await run("read.item", { ids: oneHair.made, brief: true })).value[0] ?? (await run("read.item", { ids: oneHair.made, brief: true })).value).toMatchObject({ items: oneHair.made!.length, sheet: on });
  await run("edit.delete", { ids: oneHair.made });
  const turned = await run("item.create", { kind: "rect", x: 10, y: 10, w: 30, h: 10, sheet: on, below: red, rotation: 45, fill: "#123456" });
  expect(turned, turned.error).toMatchObject({ ok: true });
  expect((await run("read.item", { ids: turned.made })).value[0].boxOnSheet.h).toBeGreaterThan(20);
  await run("edit.delete", { ids: turned.made });
  expect(hair.value.strokes).toBe(50);
  const z = async (id: string) => (await object(id)).z as number;
  expect(await z(hair.made![49]!)).toBeLessThan(await z(blue));
  // Steps between two shapes, from one colour to the other.
  const steps = await run("path.blend", { from: red, to: blue, steps: 3, sheet: on });
  expect(steps.made).toHaveLength(3);
  expect((await object(steps.made![1]!)).fill).toMatch(/^#[78]0[0-9a-f]{2}[78]/);
  // A group is put on its sheet as one; a clip that is not there is said; a name with a space is found.
  expect(await run("item.moveOnSheet", { ids: [steps.value.group], x: 400, y: 250 })).toMatchObject({ ok: true });
  const svg = (ref: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><clipPath id="Face outline"><rect width="20" height="20"/></clipPath><g clip-path="url(#${ref})"><rect width="40" height="40" fill="#0a0"/></g></svg>`;
  expect((await run("svg.insert", { svg: svg("Gone"), sheet: on })).note).toContain('"Gone" was not found');
  expect((await run("svg.insert", { svg: svg("Face outline"), sheet: on })).note).toBeUndefined();
  // Lines of an SVG that names neither ends nor corners have SVG's own; then changed by command.
  const lines = await run("svg.insert", { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 20"><path d="M0 10H100" stroke="#000" stroke-width="10" stroke-dasharray="10 10"/></svg>', sheet: on, x: 480, y: 340 }), rung = lines.made![0]!;
  expect(await object(rung)).toMatchObject({ cap: "butt", join: "miter" });
  expect(await colours([[485, 350], [495, 350]], { ids: [rung] })).toEqual(["#000000", null]);
  expect(await run("item.setStroke", { ids: [rung], cap: "square", join: "bevel", width: 5, dash: [20, 10] })).toMatchObject({ ok: true });
  expect(await object(rung)).toMatchObject({ cap: "square", join: "bevel", dash: [4, 2] });
  expect((await run("read.item", { ids: [rung] })).value[0].lineWidth, "px of the sheet, though the view is zoomed out").toBe(5);
  expect(await run("item.setStroke", { ids: [red], cap: "butt" })).toMatchObject({ ok: false });
  // Motifs two groups deep: each id is one, in the cell that names it (CC1).
  const inner = await run("svg.insert", { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 20"><g id="Animals"><g id="A"><rect width="5" height="20" fill="#f00"/><rect x="5" width="15" height="20" fill="#f00"/></g><g id="B"><rect x="40" width="5" height="20" fill="#00f"/><rect x="45" width="15" height="20" fill="#00f"/></g></g></svg>', sheet: on, x: 20, y: 360 });
  const [ga, gb] = ["A", "B"].map((n) => (inner.value.parts as Array<{ name: string; id: string }>).find((x) => x.name === n)!.id);
  const wall = (await run("item.create", { kind: "rect", sheet: on, x: 220, y: 200, w: 80, h: 80, stroke: null, fill: { type: "texture", src: { kind: "objects", ids: [ga, gb] }, scale: 2, align: "start", vary: { cells: [[ga, gb]] } } })).made![0]!;
  await expect.poll(() => colours([[240, 220], [280, 220], [240, 260], [280, 260]], { ids: [wall] })).toEqual(["#ff0000", "#0000ff", "#ff0000", "#0000ff"]);
  expect((await run("read.item", { ids: [wall] })).value[0].fill.src.ids).toEqual([ga, gb]);
  // A picture of the library by its hash; a path without the tools says so.
  const first = await run("picture.insert", { data: await p.evaluate(() => { const c = Object.assign(document.createElement("canvas"), { width: 8, height: 8 }); c.getContext("2d")!.fillRect(0, 0, 8, 8); return c.toDataURL("image/png"); }), sheet: on });
  const again = await run("picture.insert", { asset: (await object(first.made![0]!)).assetId, sheet: on, x: 500, y: 20, w: 40, locked: true });
  expect(await object(again.made![0]!)).toMatchObject({ kind: "image", locked: true, parent: on });
  expect((await run("picture.insert", { path: "/tmp/x.png" })).error).toContain("canvast tools");
  expect(app.consoleErrors).toEqual([]);
});

test("the canvas's own places, groups as one picture and an SVG whole, as an AI agent uses them: a place that stays when the view moves, free room beside an item; a batch that is one step or none; opacity with no overlap seen; clipped to a shape; skewed; masks, blends and blurs of an SVG kept and the rest said", async ({ app }) => {
  const p = app.page;
  type R = { ok: boolean; made?: string[]; value?: any; error?: string; note?: string };
  const run = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, o] as const) as Promise<R>;
  const agent = (id: string, o: Record<string, unknown> = {}) => p.evaluate(([i, o]) => window.__canvastDebug.agentRun(i as string, o as Record<string, unknown>, undefined, "one"), [id, o] as const) as Promise<R & { completed?: number }>;
  const object = (id: string) => p.evaluate((i) => window.__canvastDebug.objects().find((o) => o.id === i), id) as Promise<any>;
  const count = () => p.evaluate(() => window.__canvastDebug.objects().length);
  const colours = async (points: number[][], o: Record<string, unknown> = {}) => (await run("read.colour", { points, sheet: "canvas", ...o })).value.colours as Array<string | null>;
  const red = (c: string | null | undefined) => parseInt(c!.slice(1, 3), 16), blue = (c: string | null | undefined) => parseInt(c!.slice(5, 7), 16);
  const rect = async (x: number, y: number, w: number, h: number, fill: unknown, o: Record<string, unknown> = {}) => (await run("item.create", { kind: "rect", sheet: "canvas", x, y, w, h, fill, stroke: null, ...o })).made![0]!;
  const place = async (id: string) => (await run("read.item", { ids: [id] })).value[0].boxOnCanvas;
  // The same numbers are the same place, whatever the view shows; nothing made there goes on a sheet that happens to be under it.
  const a = await rect(100, 100, 100, 100, "#ff0000");
  await run("view.zoomOut");
  await run("view.zoomOut");
  const b = await rect(200, 100, 100, 100, "#0000ff");
  expect([await place(a), await place(b)]).toEqual([{ x: 100, y: 100, w: 100, h: 100 }, { x: 200, y: 100, w: 100, h: 100 }]);
  await run("item.move", { ids: [b], x: 150, y: 100, sheet: "canvas" });
  expect(await place(b)).toMatchObject({ x: 150 });
  expect((await run("svg.insert", { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50"/></svg>', sheet: "canvas", x: 100, y: 900 })).ok).toBe(true);
  expect((await run("read.items", { sheet: "canvas", brief: false })).value.items.at(-1)).toMatchObject({ boxOnCanvas: { x: 100, y: 900, w: 50, h: 50 } });
  // Free room: past what is beside it already.
  const sheet = (await run("item.create", { kind: "sheet", near: a, w: 300, h: 200, gap: 20 })).made![0]!;
  expect(await place(sheet)).toEqual({ x: 270, y: 100, w: 300, h: 200 });
  expect(await place((await run("item.create", { kind: "sheet", near: a, side: "below", w: 100, h: 100, gap: 20 })).made![0]!)).toMatchObject({ x: 100, y: 220 });
  // Faded as one picture: the red under the blue is not seen through it; taken as each, it is.
  const both = await run("layer.setOpacity", { ids: [a, b], opacity: 0.5, as: "group" });
  expect(both).toMatchObject({ ok: true });
  const [alone, over] = await colours([[220, 150], [175, 150]], { ids: [both.value.group] });
  expect(over).toBe(alone);
  await run("layer.setOpacity", { ids: [both.value.group], opacity: 1 });
  expect(await object(a)).toMatchObject({ opacity: 1, parent: both.value.group });
  await run("item.setEffects", { ids: [both.value.group], blur: 6, unit: "px", as: "group" });
  expect((await object(both.value.group)).adjust.blur).toBeGreaterThan(0);
  expect((await object(a)).adjust).toBeUndefined();
  // A batch as one step; one that fails leaves nothing.
  const before = await count(), step = (x: number) => ({ id: "item.create", options: { kind: "rect", sheet: "canvas", x, y: 1500, w: 20, h: 20 } });
  expect(await agent("batch", { steps: [step(0), step(30), step(60)], undo: "one" })).toMatchObject({ ok: true, completed: 3 });
  expect(await count()).toBe(before + 3);
  await agent("edit.undo");
  expect(await count()).toBe(before);
  expect(await agent("batch", { steps: [step(0), step(30), { id: "item.create", options: { kind: "text" } }], allOrNothing: true })).toMatchObject({ ok: false, completed: 0 });
  expect(await count()).toBe(before);
  // Shown only inside a shape, which stays as it is; all that is clipped to it is on one mask.
  const coat = await rect(700, 100, 100, 100, "#ffffff"), fold = await run("path.create", { d: "M0 0H200V20H0Z", x: 650, y: 140, fill: "#000000", sheet: "canvas", clipTo: coat });
  await run("strokes.inShape", { id: coat, count: 5, length: 200, direction: 0, width: 4, sheet: "canvas", clipTo: coat });
  const mask = (await object(fold.made![0]!)).parent as string;
  expect(await object(mask)).toMatchObject({ attachmentTargetId: coat, container: { clip: true } });
  expect((await p.evaluate((m) => window.__canvastDebug.objects().filter((o) => (o as { parent?: string }).parent === m).length, mask))).toBe(6);
  expect(await colours([[660, 150], [702, 150], [850, 150]], { ids: [mask] })).toEqual([null, "#000000", null]);
  // Skewed about its middle, and put in perspective.
  const sign = await rect(1000, 100, 100, 100, "#00aa00");
  await run("item.transform", { ids: [sign], skewX: 45 });
  expect(await place(sign)).toMatchObject({ x: 950, y: 100, w: 200, h: 100 });
  const wall = await rect(1200, 100, 100, 100, "#00aa00"); // (an upright one: its corners are those of its box)
  expect(await run("item.transform", { ids: [wall], corners: [[1200, 100], [1300, 130], [1300, 170], [1200, 200]], sheet: "canvas" })).toMatchObject({ ok: true });
  expect(await place(wall)).toEqual({ x: 1200, y: 100, w: 100, h: 100 });
  expect(await colours([[1205, 110], [1295, 110]], { ids: [wall] }), "lower at its far side").toEqual(["#00aa00", null]);
  expect(await run("item.transform", { ids: [sign], corners: [[0, 0], [100, 100], [100, 0], [0, 100]] })).toMatchObject({ ok: false });
  // An SVG: a mask, a blend mode, a blur and a group's opacity come in; an arrow head and another filter are said.
  const art = (inner: string, defs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${defs}</defs>${inner}</svg>`;
  const masked = await run("svg.insert", { sheet: "canvas", x: 0, y: 2000, w: 100, h: 100, svg: art('<rect id="box" width="100" height="100" fill="#f00" mask="url(#half)"/>', '<mask id="half"><rect width="50" height="100" fill="#fff"/></mask>') });
  expect(masked.note).toBeUndefined();
  expect(await colours([[25, 2050], [75, 2050]], { ids: masked.made! })).toEqual(["#ff0000", null]);
  const soft = await run("svg.insert", { sheet: "canvas", x: 200, y: 2000, w: 100, h: 100, svg: art('<g opacity="0.5"><rect width="60" height="100" fill="#f00"/><rect x="40" width="60" height="100" fill="#00f"/></g><circle cx="50" cy="50" r="9" filter="url(#b)" style="mix-blend-mode:multiply"/>', '<filter id="b"><feGaussianBlur stdDeviation="3"/></filter>') });
  expect(soft.note).toBeUndefined();
  const made = await Promise.all(soft.made!.map(object)), one = made.find((o) => o.container?.one), dot = made.find((o) => o.blend === "multiply");
  expect(one).toMatchObject({ opacity: 0.5 });
  expect(dot.adjust.blur).toBeGreaterThan(0);
  const [through, plain] = await colours([[250, 2010], [290, 2010]], { ids: [one.id] });
  expect([red(through), blue(through)], "no red seen through the blue").toEqual([red(plain), blue(plain)]);
  const rest = await run("svg.insert", { sheet: "canvas", x: 400, y: 2000, svg: art('<path d="M0 0H50" stroke="#000" marker-end="url(#m)"/><rect width="9" height="9" filter="url(#t)"/>', '<marker id="m"/><filter id="t"><feTurbulence/></filter>') });
  expect(rest.note).toContain("arrow heads");
  expect(rest.note).toContain("filters other than a plain blur");
  expect(app.consoleErrors).toEqual([]);
});
