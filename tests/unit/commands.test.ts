import { describe, expect, it, vi } from "vitest";
import { CommandRegistry, clearWhich, findCommands, kindOf, parseQuery } from "../../src/commands/registry";
import { keysIn, shortTitle } from "../../src/commands/from-bars";
import { settingCommands } from "../../src/commands/settings-commands";
import type { Command, Result } from "../../src/commands/types";
import { Macros } from "../../src/commands/macros";
import { batchLater, answer, short } from "../../src/app/agent-link";

const c = (group: string, title: string, extra: Partial<Command> = {}): Command => ({ group, title, run: () => undefined, ...extra });

describe("the command registry (ADR 0129)", () => {
  it("hands out every provider's commands with an id, a kind and its source; a title another source gave first is left out; ids are unique", () => {
    const r = new CommandRegistry();
    r.setProvider("app", () => [c("Edit", "Undo"), c("Edit", "Redo"), c("Go to", "Canvas view")]);
    r.setProvider("bars", () => [c("Dock", "undo", { kind: "toolbar" }), c("Actions", "Group", { kind: "toolbar" }), c("Actions", "Group", { kind: "toolbar", id: "toolbar:group" })]);
    const all = r.all();
    expect(all.map((x) => x.title)).toEqual(["Undo", "Redo", "Canvas view", "Group", "Group"]); // (two of one source stay: it is the other sources that cannot repeat a name)
    expect(all[0]!.kinds).toEqual(["edit", "toolbar"]); // the bar's Undo is the same command, also found under @toolbar
    expect(all.map((x) => x.source)).toEqual(["app", "app", "app", "bars", "bars"]);
    expect(all.map((x) => x.kind)).toEqual(["edit", "edit", "go", "toolbar", "toolbar"]);
    expect(new Set(all.map((x) => x.id)).size).toBe(all.length);
    expect(r.kinds()).toEqual([{ kind: "edit", count: 2 }, { kind: "go", count: 1 }, { kind: "toolbar", count: 3 }]);
    expect(findCommands(all, "@toolbar undo").map((x) => x.title)).toEqual(["Undo"]);
  });

  it("runs a command by id only when it can be done now, and a provider can be replaced (what a macro needs)", () => {
    const r = new CommandRegistry();
    const log: string[] = [];
    let on = false;
    r.setProvider("app", () => [c("Edit", "A", { id: "a", run: () => log.push("a") }), c("Edit", "B", { id: "b", enabled: () => on, run: () => log.push("b") })]);
    r.setProvider("macros", () => [c("Macro", "A then B", { id: "macro:ab", run: () => { r.run("a"); r.run("b"); } })]);
    expect(r.run("nope")).toBe(false);
    expect(r.run("b")).toBe(false);
    r.run("macro:ab");
    expect(log).toEqual(["a"]);
    on = true;
    r.run("macro:ab");
    expect(log).toEqual(["a", "a", "b"]);
    r.setProvider("macros", () => []);
    expect(r.get("macro:ab")).toBeUndefined();
    // (a known id is looked up in its own source alone, as FigCraft finds a command by id: the others, the bars' read from the page, are not listed)
    let listed = 0;
    r.setProvider("bars", () => (listed++, [c("Dock", "Zoom", { kind: "toolbar" })]));
    r.all();
    listed = 0;
    expect(r.get("a")?.source).toBe("app");
    expect(r.run("a")).toBe(true);
    expect(listed).toBe(0);
  });
});

describe("@kind in the query", () => {
  const all = [c("Tool", "Select"), c("Setting", "Theme: Dark", { kind: "settings" }), c("Settings", "Appearance", { kind: "settings" }), c("Actions", "Group", { kind: "toolbar" }), c("Edit", "Group")];
  it("reads the kind, the words after it, and whether the kind is still being typed", () => {
    expect(parseQuery("zoom in")).toEqual({ kind: null, words: ["zoom", "in"], choosing: false });
    expect(parseQuery("@settings theme")).toEqual({ kind: "settings", words: ["theme"], choosing: false });
    expect(parseQuery("@set")).toEqual({ kind: "set", words: [], choosing: true });
    expect(parseQuery("@")).toEqual({ kind: "", words: [], choosing: true });
    expect(kindOf(c("Go to", "x"))).toBe("go");
  });
  it("narrows to a kind by its start, and the other words must still match", () => {
    expect(findCommands(all, "@settings").map((x) => x.title)).toEqual(["Theme: Dark", "Appearance"]);
    expect(findCommands(all, "@set dark").map((x) => x.title)).toEqual(["Theme: Dark"]);
    expect(findCommands(all, "@toolbar group").map((x) => x.title)).toEqual(["Group"]);
    expect(findCommands(all, "group")).toHaveLength(2);
    expect(findCommands(all, "@nothing")).toEqual([]);
  });
});

describe("commands made from the bars and the settings", () => {
  it("names a control by its short title and finds the key in its tooltip", () => {
    expect(shortTitle("Union: join the shapes into one")).toBe("Union");
    expect(shortTitle("Undo (Ctrl+Z)")).toBe("Undo");
    expect(shortTitle("Layers panel")).toBe("Layers");
    expect(keysIn("Undo (Ctrl+Z)")).toBe("Ctrl+Z");
    expect(keysIn("Zoom in (+)")).toBe("+");
    expect(keysIn("Download the original file (several files: one ZIP)")).toBeUndefined();
  });
  it("makes a command for a switch, for each choice of a menu (not the one now), and to open every row", () => {
    const values: Record<string, unknown> = { "ui.zen": false, "ui.theme": "light" };
    const store = { get: (k: string) => values[k], set: (k: string, v: unknown) => void (values[k] = v) } as never;
    const tabs = [{ id: "appearance", label: "Appearance", rows: [{ key: "ui.zen", label: "Zen mode", control: { kind: "toggle" } }, { key: "ui.theme", label: "Theme", control: { kind: "select", options: [["system", "System"], ["light", "Light"], ["dark", "Dark"]] as const } }] }];
    let opened = "";
    const cmds = settingCommands(tabs, store, (t) => (opened = t));
    expect(cmds.map((x) => x.title)).toEqual(["Toggle zen mode", "Zen mode", "Theme: System", "Theme: Light", "Theme: Dark", "Theme"]);
    void cmds[0]!.exec!({}, { caller: "test" });
    expect(values["ui.zen"]).toBe(true);
    expect(cmds.filter((x) => x.why && x.why() !== null).map((x) => x.title)).toEqual(["Theme: Light"]);
    void cmds.find((x) => x.title === "Theme: Dark")!.exec!({}, { caller: "test" });
    expect(values["ui.theme"]).toBe("dark");
    void cmds.find((x) => x.title === "Theme")!.exec!({}, { caller: "test" });
    expect(opened).toBe("appearance");
  });
});

describe("the command contract (ADR 0205)", () => {
  const mk = (): { r: CommandRegistry; log: string[] } => {
    const r = new CommandRegistry();
    const log: string[] = [];
    r.setProvider("app", () => [
      { id: "item.rename", title: "Rename", group: "Edit", hint: "Give it a new name", risk: "edit", options: [{ name: "name", type: "text", doc: "the new name", required: true }, { name: "size", type: "number", doc: "a size", min: 1, max: 10 }], exec: (o) => { log.push(`rename ${String(o["name"])}`); return { ok: true, changed: ["a"] }; } },
      { id: "item.delete", title: "Delete", group: "Edit", hint: "Remove it", risk: "confirm", exec: () => void log.push("delete") },
      { id: "hidden.password", title: "Change the password", group: "Hidden", hint: "A new password", risk: "refused", exec: () => void log.push("password") },
      { id: "item.broken", title: "Broken", group: "Edit", hint: "Fails", risk: "edit", exec: () => { throw new Error("boom"); } },
      { id: "item.off", title: "Off", group: "Edit", hint: "Cannot run", risk: "edit", why: () => "Nothing is selected.", exec: () => void log.push("off") },
      { id: "item.slow", title: "Slow", group: "Edit", hint: "Waits", risk: "read", exec: async () => ({ ok: true, value: 42 }) },
    ]);
    return { r, log };
  };

  it("runs by id with checked options, gives a result, and never throws", async () => {
    const { r, log } = mk();
    expect(await r.execute("item.rename", { name: "Moon" })).toEqual({ ok: true, changed: ["a"] });
    expect(log).toEqual(["rename Moon"]);
    expect((await r.execute("item.rename", {})).ok).toBe(false); // (a required option)
    expect((await r.execute("item.rename", { name: 3 })).ok).toBe(false); // (a wrong type)
    expect((await r.execute("item.rename", { name: "x", size: 99 })).ok).toBe(false); // (out of range)
    expect((await r.execute("item.rename", { name: "x", colour: "red" })).ok).toBe(false); // (an option it does not take)
    expect(await r.execute("item.broken")).toEqual({ ok: false, error: '"Broken" failed: boom' });
    expect(await r.execute("item.off")).toEqual({ ok: false, error: "Nothing is selected." });
    expect(await r.execute("item.slow")).toEqual({ ok: true, value: 42 });
    expect(log).toEqual(["rename Moon"]);
  });

  it("suggests close ids for an unknown one, and an old id still works through its alias", async () => {
    const { r } = mk();
    const miss = await r.execute("item.renam");
    expect(miss.ok).toBe(false);
    expect(!miss.ok && miss.suggest).toEqual(["item.rename"]);
    r.alias("edit:rename", "item.rename");
    expect((await r.execute("edit:rename", { name: "y" })).ok).toBe(true);
  });

  it("an outside caller reaches the person's files, a read too, only with their leave", async () => {
    const r = new CommandRegistry();
    let done = 0;
    const c = (id: string, files?: () => boolean): Command => ({ id, title: "T", group: "G", hint: "h", risk: "read", ...(files ? { files } : {}), exec: () => void done++ });
    r.setProvider("app", () => [c("library.search"), c("library.place"), c("notes.read"), c("read.items", () => true), c("item.move")]);
    const reach = ["library.search", "library.place", "notes.read", "read.items"];
    for (const id of reach) expect((await r.execute(id, {}, { caller: "agent" })).ok, id).toBe(false); // (no one to ask: refused)
    r.setFileAsker(async () => false);
    for (const id of reach) expect((await r.execute(id, {}, { caller: "agent" })).ok, id).toBe(false);
    expect(done).toBe(0);
    expect((await r.execute("item.move", {}, { caller: "agent" })).ok).toBe(true);
    expect((await r.execute("library.search", {}, { caller: "ui" })).ok).toBe(true); // (the person's own)
    r.setFileAsker(async () => true);
    for (const id of reach) expect((await r.execute(id, {}, { caller: "agent" })).ok, id).toBe(true);
  });

  it("an outside caller cannot run a refused command, and its run of a risky one waits for the person", async () => {
    const { r, log } = mk();
    expect((await r.execute("hidden.password", {}, { caller: "agent" })).ok).toBe(false);
    expect((await r.execute("hidden.password", {}, { caller: "ui" })).ok).toBe(true); // (the person may)
    expect((await r.execute("item.delete", {}, { caller: "agent" })).ok).toBe(false); // (no one to ask: refused)
    let asked = 0;
    r.setConfirmer(async () => (asked++, false));
    expect((await r.execute("item.delete", {}, { caller: "agent" })).ok).toBe(false);
    // (the person has not answered yet: said, and not done; the same run again takes the answer)
    r.setConfirmer(async () => "waiting");
    const wait = await r.execute("item.delete", {}, { caller: "agent" });
    expect(wait.ok ? "" : wait.error).toContain("have not answered yet");
    // Where it runs is asked first: refused there, or run inside, and again after the person's answer.
    const where: string[] = [];
    const at = async () => ({ stage: <T>(fn: () => T): T => { where.push("in"); try { return fn(); } finally { where.push("out"); } }, done: async (x: Result): Promise<Result> => (where.push("done"), x) });
    expect(await r.execute("item.delete", {}, { caller: "agent", at: async () => "Not there." })).toEqual({ ok: false, error: "Not there." });
    r.setConfirmer(async () => true);
    expect((await r.execute("item.delete", {}, { caller: "agent", at })).ok).toBe(true);
    expect(where).toEqual(["in", "out", "in", "out", "done"]);
    let who = "";
    r.setConfirmer(async (_c, _o, _caller, agent) => ((asked++, (who = agent)), true));
    expect((await r.execute("item.delete", {}, { caller: "agent", agent: "Claude Code" })).ok).toBe(true);
    expect(who).toBe("Claude Code"); // (the box names the agent that asks, B65)
    expect(asked).toBe(2);
    expect((await r.execute("item.delete", {}, { caller: "ui" })).ok).toBe(true); // (the person's own run asks in its own way)
    r.setProvider("asks", () => [{ id: "item.deleteAsks", title: "Delete, asking", group: "Edit", hint: "h", risk: "confirm", asks: true, exec: () => void log.push("asked itself") }]);
    expect((await r.execute("item.deleteAsks", {}, { caller: "agent" })).ok).toBe(true); // (its own dialog asks the person: not twice)
    expect(asked).toBe(2);
    log.pop();
    expect(asked).toBe(2);
    r.readOnlyCallers = true;
    expect((await r.execute("item.rename", { name: "z" }, { caller: "agent" })).ok).toBe(false);
    expect((await r.execute("item.slow", {}, { caller: "agent" })).ok).toBe(true);
    expect(log).toEqual(["password", "delete", "delete", "delete"]);
  });

  it("lists every command with its options, risk and why it cannot run; a batch stops at the first failure", async () => {
    const { r, log } = mk();
    const rows = r.list();
    expect(rows.find((x) => x.id === "item.off")).toMatchObject({ enabled: false, disabledReason: "Nothing is selected.", needsWorkspace: false, risk: "edit" });
    expect(rows.find((x) => x.id === "item.rename")!.options.map((o) => o.name)).toEqual(["name", "size"]);
    expect(r.list("delete").map((x) => x.id)).toEqual(["item.delete"]);
    const b = await r.batch([{ id: "item.rename", options: { name: "1" } }, { id: "item.off" }, { id: "item.rename", options: { name: "2" } }], { caller: "test" });
    expect(b).toMatchObject({ ok: false, completed: 1 });
    expect(log).toEqual(["rename 1"]);
    const b2 = await r.batch([{ id: "item.off" }, { id: "item.rename", options: { name: "3" } }], { caller: "test" }, false);
    expect(b2.completed).toBe(1);
  });

  it("a button's run is done when it returns; a failure is told", () => {
    const { r, log } = mk();
    const fails: string[] = [];
    r.onFail((_c, e) => fails.push(e));
    expect(r.press("item.rename", { name: "now" })).toBe(true);
    expect(log).toEqual(["rename now"]);
    expect(r.press("item.off")).toBe(false);
    r.press("item.broken");
    expect(fails).toEqual(['"Broken" failed: boom']);
  });

  it("a macro records what ran from anywhere but reads, and plays each step as a command of its own", async () => {
    const { r, log } = mk();
    const m = new Macros(r, () => undefined);
    await r.execute("macro.record");
    r.press("item.rename", { name: "A" }, "ui");
    await r.execute("item.slow"); // (a read: not recorded)
    await r.execute("item.delete", {}, { caller: "key" });
    await r.execute("macro.save", { name: "two" });
    expect(m.macros[0]!.steps).toEqual([{ id: "item.rename", options: { name: "A" } }, { id: "item.delete" }]);
    log.length = 0;
    expect(await m.play("two", "agent")).toBe(1); // (an outside caller's macro: the risky step is not allowed, no one was asked)
    expect(log).toEqual(["rename A"]);
  });

  it("a macro is read, written step by step and made of any of the actions done lately, the person's or an agent's; a bad step is refused", async () => {
    const { r } = mk();
    const saved: unknown[] = [];
    const m = new Macros(r, () => undefined, { load: () => [], save: (list) => void saved.push(list) });
    r.press("item.rename", { name: "A" }, "ui");
    r.press("item.rename", { name: "B" }, "agent");
    r.press("item.rename", { name: "C" }, "agent");
    const recent = (await r.execute("macro.recent", { by: "agent" })) as { ok: true; value: Array<{ place: number; id: string; options: { name: string } }> };
    expect(recent.value.map((x) => [x.place, x.options.name])).toEqual([[0, "B"], [1, "C"]]);
    // (any of them, in any order: not a fixed count)
    expect((await r.execute("macro.fromRecent", { name: "picked", by: "agent", pick: [1, 0] })).ok).toBe(true);
    expect(m.macros.find((x) => x.name === "picked")!.steps).toEqual([{ id: "item.rename", options: { name: "C" } }, { id: "item.rename", options: { name: "B" } }]);
    expect((await r.execute("macro.fromRecent", { name: "all" })).ok).toBe(true);
    expect(m.macros.find((x) => x.name === "all")!.steps.length).toBe(3);
    expect((await r.execute("macro.set", { name: "bad", steps: [{ id: "no.such" }] })).ok).toBe(false);
    expect((await r.execute("macro.set", { name: "two", steps: [{ id: "item.delete" }, { id: "item.rename", options: { name: "D" } }], description: "rename after" })).ok).toBe(true);
    expect(await r.execute("macro.get", { name: "two" })).toEqual({ ok: true, value: { name: "two", description: "rename after", steps: [{ id: "item.delete" }, { id: "item.rename", options: { name: "D" } }] } });
    expect(saved.length).toBe(3);
  });
});

describe("the link to AI agents, the app's side (ADR 0205)", () => {
  it("a batch runs on while its agent asks how far it is, and stops when told to (GG23)", async () => {
    const r = new CommandRegistry();
    r.setProvider("t", () => [{ id: "a.edit", group: "T", title: "Edit", hint: "", risk: "edit", why: () => null, exec: async () => { await Promise.resolve(); return { ok: true }; } }]);
    const steps = Array.from({ length: 5 }, () => ({ id: "a.edit" })), later = (o: Record<string, unknown>) => batchLater(o, (j) => answer(r, "batch", { steps }, false, undefined, undefined, j)) as Record<string, unknown>;
    const long = later({ later: true, steps });
    expect(long).toMatchObject({ running: true, done: 0, of: 5 });
    await vi.waitFor(() => expect(later({ of: long["batch"] })).toMatchObject({ running: false, done: 5, ok: true, completed: 5 }));
    const cut = later({ later: true, steps });
    later({ of: cut["batch"], stop: true });
    await vi.waitFor(() => expect(later({ of: cut["batch"] })).toMatchObject({ running: false, stopped: true }));
    expect(later({ of: cut["batch"] })["done"]).toBeLessThan(5);
    expect(() => later({ of: "none" })).toThrow(/no such batch/);
  });

  it("answers list, run and batch as the agent's runs; read-only refuses all but reads; an unknown method says so", async () => {
    const r = new CommandRegistry();
    const log: string[] = [];
    r.setProvider("app", () => [
      { id: "a.read", title: "Read", group: "G", hint: "h", risk: "read", exec: () => ({ ok: true, value: 1 }) },
      { id: "a.edit", title: "Edit", group: "G", hint: "h", risk: "edit", exec: () => void log.push("edit") },
      { id: "a.pass", title: "Password", group: "G", hint: "h", risk: "refused", exec: () => void log.push("pass") },
    ]);
    expect(((await answer(r, "list", {}, false)) as Array<{ id: string }>).map((c) => c.id)).toEqual(["a.read", "a.edit", "a.pass"]);
    expect(await answer(r, "run", { id: "a.edit" }, false)).toEqual({ ok: true });
    expect(((await answer(r, "run", { id: "a.pass" }, false)) as { ok: boolean }).ok).toBe(false);
    expect(((await answer(r, "run", { id: "a.edit" }, true)) as { ok: boolean }).ok).toBe(false);
    expect(await answer(r, "run", { id: "a.read" }, true)).toEqual({ ok: true, value: 1 });
    // Past a few items, an answer tells those in groups by their groups; a batch's steps tell theirs, the whole only how many.
    const many = Array.from({ length: 30 }, (_, i) => `i${i}`);
    const groupsOf = (ids: readonly string[]) => ({ groups: [{ id: "g", name: "Word", items: ids.length - 1 }], loose: [ids[0]!] });
    expect(short({ ok: true, made: many }, groupsOf)).toEqual({ ok: true, made: ["i0"], madeCount: 30, madeGroups: [{ id: "g", name: "Word", items: 29 }] });
    expect(short({ ok: true, made: many, results: [{ ok: true, made: ["i0"] }] }, groupsOf)).toEqual({ ok: true, madeCount: 30, results: [{ ok: true, made: ["i0"] }] });
    expect(short({ ok: true, made: ["a"] }, groupsOf)).toEqual({ ok: true, made: ["a"] });
    // (the commands' list, what an agent asks for first, stays a list: as an object it broke the connection)
    expect(short(await answer(r, "list", {}, false), groupsOf)).toEqual(await answer(r, "list", {}, false));
    expect(Array.isArray(short([{ id: "a" }], groupsOf))).toBe(true);
    // What a batch made is counted from before its first step, done at once as it may be.
    const there: string[] = [];
    r.setProvider("makes", () => [{ id: "a.make", title: "Make", group: "A", hint: "", exec: () => void there.push(`n${there.length}`) }]);
    const counts = () => { const was = there.length; return () => ({ made: there.slice(was), changed: [], removed: [] }); };
    expect(await answer(r, "batch", { steps: [{ id: "a.make" }, { id: "a.make" }, { id: "a.make" }] }, false, counts)).toMatchObject({ ok: true, madeCount: 3 });
    // A picture goes only to tools that can hand it on as one; others are told to start again.
    r.setProvider("shot", () => [{ id: "a.shot", title: "Shot", group: "A", hint: "", risk: "read", exec: () => ({ ok: true, value: { image: { data: "QUJD", mimeType: "image/png" } } }) }]);
    expect(await answer(r, "run", { id: "a.shot", options: {}, pictures: true }, false)).toMatchObject({ ok: true, value: { image: { data: "QUJD" } } });
    expect(await answer(r, "run", { id: "a.shot" }, false)).toMatchObject({ ok: false });
    expect(await answer(r, "batch", { steps: [{ id: "a.edit" }, { id: "a.edit" }] }, false)).toEqual({ ok: true, completed: 2 });
    // (short by default: only the steps that read something or failed, by their number; details: every step)
    expect(await answer(r, "batch", { steps: [{ id: "a.edit" }, { id: "a.read" }] }, false)).toEqual({ ok: true, completed: 2, results: [{ step: 1, ok: true, value: 1 }] });
    expect(((await answer(r, "batch", { steps: [{ id: "a.edit" }], details: true }, false)) as { results: unknown[] }).results).toEqual([{ ok: true }]);
    // what a run did to the items is told in its answer; a refused run tells nothing
    const watch = () => () => ({ made: ["n1"], changed: [], removed: ["o1"] });
    expect(await answer(r, "run", { id: "a.edit" }, false, watch)).toEqual({ ok: true, made: ["n1"], removed: ["o1"] });
    expect(await answer(r, "run", { id: "a.pass" }, false, watch)).not.toHaveProperty("made");
    await expect(answer(r, "drop", {}, false)).rejects.toThrow("no method");
    await expect(answer(r, "run", {}, false)).rejects.toThrow("id");
    expect(log).toEqual(["edit", "edit", "edit", "edit", "edit", "edit"]);
  });
});

describe("agents change any item by its id (B28)", () => {
  it("a command of the selection takes ids: run as if they were selected, the selection put back; an edit that touched nothing says so; a batch counts what it touched", async () => {
    const r = new CommandRegistry();
    let selection = ["s"];
    const seen: string[][] = [];
    r.setProvider("app", () => [{ id: "b.paint", title: "Paint", group: "G", kind: "selection", hint: "h", risk: "edit", exec: () => void seen.push([...selection]) }]);
    r.setTargeter((ids, run) => {
      const was = selection;
      selection = [...ids];
      try {
        return run();
      } finally {
        selection = was;
      }
    });
    expect(r.list().find((c) => c.id === "b.paint")!.options.map((o) => o.name)).toContain("ids");
    expect((await r.execute("b.paint", { ids: ["x", "y"] })).ok).toBe(true);
    expect(seen).toEqual([["x", "y"]]);
    expect(selection).toEqual(["s"]);
    expect(await answer(r, "run", { id: "b.paint" }, false)).toMatchObject({ ok: true, note: expect.stringContaining("changed nothing") });
    const many = () => () => ({ made: Array.from({ length: 30 }, (_, i) => `m${i}`), changed: ["c1"], removed: [] });
    expect(await answer(r, "batch", { steps: [{ id: "b.paint" }] }, false, many)).toEqual({ ok: true, completed: 1, madeCount: 30, changed: ["c1"], changedCount: 1 });
  });
});

describe("the command guard (ADR 0205): every change of the person's data is a command's", () => {
  it("reports a write made while no command runs; a command's (sync or until its promise is done) and the app's own are not", async () => {
    const { commandGuard, edited, internal } = await import("../../src/commands/guard");
    const errors: unknown[] = [];
    const was = console.error;
    console.error = (m: unknown) => void errors.push(m);
    try {
      commandGuard.enable();
      commandGuard.clear();
      const r = new CommandRegistry();
      let later: () => void = () => undefined;
      r.setProvider("t", () => [
        { id: "t.now", group: "T", title: "Now", hint: "h", risk: "edit", exec: () => void edited("now") },
        { id: "t.later", group: "T", title: "Later", hint: "h", risk: "edit", exec: () => new Promise<void>((done) => (later = () => (edited("later"), done()))) },
      ]);
      await r.execute("t.now");
      const running = r.execute("t.later");
      later(); // (while its promise is not done: still its command's)
      await running;
      internal("a test's own", () => edited("own"));
      expect(commandGuard.outside()).toEqual([]);
      edited("outside");
      expect(commandGuard.outside().map((x) => x.split("\n")[0]!.split(" | ")[0])).toEqual(["outside"]);
      expect(String(errors[0])).toContain("An edit outside a command (ADR 0205): outside");
      expect(commandGuard.busy).toBe(false);
    } finally {
      console.error = was;
      commandGuard.clear();
    }
  });
});

describe("the activity: what was done, by whom (ADR 0205)", () => {
  it("keeps each action but reads, its state, who did it (an agent by its name) and its options; and clears what is asked", async () => {
    const r = new CommandRegistry();
    r.setProvider("t", () => [
      { id: "t.edit", group: "T", title: "Edit", hint: "h", risk: "edit", options: [{ name: "n", type: "number", doc: "a number" }], exec: () => ({ ok: true, made: ["a"] }) },
      { id: "t.read", group: "T", title: "Read", hint: "h", risk: "read", exec: () => ({ ok: true, value: 1 }) },
      { id: "t.no", group: "T", title: "No", hint: "h", risk: "edit", exec: () => ({ ok: false, error: "not now" }) },
    ]);
    await r.execute("t.edit", { n: 1 });
    await r.execute("t.read");
    await r.execute("t.no", {}, { caller: "agent", agent: "Claude Code" });
    await r.execute("t.missing", {}, { caller: "agent" });
    expect(r.activity.map((e) => [e.id, e.caller, e.agent ?? "", e.ok, e.repeatable])).toEqual([["t.edit", "ui", "", true, true], ["t.no", "agent", "Claude Code", false, true], ["t.missing", "agent", "", false, false]]);
    expect(r.activity[0]!.options).toEqual({ n: 1 });
    expect(r.activity[0]!.ids).toEqual(["a"]);
    const now = Date.now();
    expect(clearWhich({ caller: "agent", at: now - 5 * 60_000 }, "you", "all", 60, now)).toBe(false);
    expect(clearWhich({ caller: "ui", at: now - 5 * 60_000 }, "you", "recent", 60, now)).toBe(true);
    expect(clearWhich({ caller: "ui", at: now - 5 * 60_000 }, "all", "older", 60, now)).toBe(false);
    expect(r.clearActivity((e) => clearWhich(e, "agents", "all", 60))).toBe(2);
    expect(r.activity.map((e) => e.id)).toEqual(["t.edit"]);
  });
});
