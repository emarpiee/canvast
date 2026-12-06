import { describe, expect, it, vi } from "vitest";
import { SettingsStore } from "../../src/settings/settings";
import { localWrote, startLocalCopy } from "../../src/settings/local-copy";

function memory(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe("settings (device scope)", () => {
  it("gives defaults, stores valid values, rejects invalid ones and resets", () => {
    const st = memory();
    const s = new SettingsStore(st);
    expect(s.get("pen.widthPx")).toBe(3);
    expect(s.set("pen.widthPx", 8)).toBe(true);
    expect(s.set("pen.widthPx", 9999)).toBe(false); // outside 0.5-128
    expect(s.set("pen.color", "red")).toBe(false);
    expect(s.get("pen.widthPx")).toBe(8);
    expect(new SettingsStore(st).get("pen.widthPx")).toBe(8); // survives a reload
    s.reset("pen.widthPx");
    expect(new SettingsStore(st).get("pen.widthPx")).toBe(3);
  });

  it("a save writes only what changed here: a value another tab stored meanwhile is kept (B24)", () => {
    const st = memory();
    const a = new SettingsStore(st);
    const b = new SettingsStore(st); // (another tab, opened at the same time)
    a.set("ui.info", "hidden");
    b.set("pen.widthPx", 8); // (b's own copy still has ui.info at its default)
    const now = new SettingsStore(st);
    expect([now.get("ui.info"), now.get("pen.widthPx")]).toEqual(["hidden", 8]);
    b.reset("pen.widthPx");
    expect(new SettingsStore(st).get("ui.info"), "a reset elsewhere keeps it too").toBe("hidden");
    // A reload that read the storage before the leaving page's last write: that write, when it comes, is taken; what changed here since stays.
    const stale = JSON.stringify({ "ui.info": "hidden" });
    const late = new SettingsStore(memory({ "canvast.settings": stale }));
    late.set("pen.widthPx", 12);
    const seen: string[] = [];
    late.subscribe((k) => seen.push(k));
    late.takeOutside(stale, JSON.stringify({ "ui.info": "hidden", "pen.color": "#2563eb", "pen.widthPx": 3 }));
    expect([late.get("pen.color"), late.get("pen.widthPx"), seen]).toEqual(["#2563eb", 3, ["pen.color", "pen.widthPx"]]);
    late.set("pen.widthPx", 12);
    late.takeOutside(JSON.stringify({ "pen.color": "#2563eb" }), JSON.stringify({ "pen.color": "#2563eb" }));
    expect(late.get("pen.widthPx"), "a key the other page did not change is kept").toBe(12);
  });

  it("a copy in the database newer than localStorage's is taken back at the start, and what is written is copied (B24)", async () => {
    const saved = new Map<string, { at: number; text: string }>();
    const db = { deviceCopy: async () => Object.fromEntries(saved), saveDeviceCopy: async (k: string, at: number, text: string) => void saved.set(k, { at, text }) };
    // Written before the database is open: stamped, and copied once it is.
    const st = memory({ "canvast.settings": JSON.stringify({ "pen.color": "#2563eb" }) });
    localWrote("canvast.settings", st);
    await startLocalCopy(db, st, () => undefined);
    await Promise.resolve();
    expect(saved.get("canvast.settings")?.text).toContain("#2563eb");
    // A reload that lost localStorage's writes: the newer copy is written back and told.
    const lost = memory({ "canvast.settings": "{}", "canvast.settings@at": "1" });
    const told: string[] = [];
    expect(await startLocalCopy(db, lost, (e) => told.push(e.newValue))).toEqual(["canvast.settings"]);
    expect(new SettingsStore(lost).get("pen.color")).toBe("#2563eb");
    expect(told).toHaveLength(1);
    // A copy older than what localStorage has is not taken.
    const newer = memory({ "canvast.settings": JSON.stringify({ "pen.color": "#ff0000" }), "canvast.settings@at": String(Date.now() + 60_000) });
    expect(await startLocalCopy(db, newer, () => undefined)).toEqual([]);
    expect(new SettingsStore(newer).get("pen.color")).toBe("#ff0000");
  });

  it("a write at the start, before the copy is read, does not outdate a newer copy (a reload that lost localStorage's writes, B24)", async () => {
    vi.resetModules();
    const lc = await import("../../src/settings/local-copy");
    const copy = { "canvast.settings": { at: 5_000, text: JSON.stringify({ "pen.color": "#2563eb" }) } };
    const db = { deviceCopy: async () => copy, saveDeviceCopy: async () => undefined };
    const st = memory({ "canvast.settings": "{}", "canvast.settings@at": "1000" });
    st.setItem("canvast.settings", JSON.stringify({ "ui.view": "canvas" })); // (the page's own save at its start, on the stale value)
    lc.localWrote("canvast.settings", st);
    expect(await lc.startLocalCopy(db, st, () => undefined)).toEqual(["canvast.settings"]);
    expect(new SettingsStore(st).get("pen.color")).toBe("#2563eb");
  });

  it("falls back to the default for damaged or hand-edited stored values", () => {
    expect(new SettingsStore(memory({ "canvast.settings": "{not json" })).get("ui.view")).toBe("canvas");
    const s = new SettingsStore(memory({ "canvast.settings": JSON.stringify({ "ui.view": "mars", "pen.widthPx": "wide", "pen.color": "#2563eb" }) }));
    expect([s.get("ui.view"), s.get("pen.widthPx"), s.get("pen.color")]).toEqual(["canvas", 3, "#2563eb"]);
  });

  it("adopts the old stand-alone last-view key once, and drops it on the next save", () => {
    const st = memory({ "canvast.view": "assets" });
    const s = new SettingsStore(st);
    expect(s.get("ui.view")).toBe("assets");
    s.set("pen.followZoom", true);
    expect(st.m.has("canvast.view")).toBe(false);
    expect(new SettingsStore(st).get("ui.view")).toBe("assets");
  });

  it("works without storage (private mode): values live for the session", () => {
    const s = new SettingsStore(null);
    s.set("pen.stabilizer.on", true);
    expect(s.get("pen.stabilizer.on")).toBe(true);
  });
});

describe("memory tier (Phase 8)", () => {
  it("gives a device with little memory a smaller default for decoded pictures, and the usual one where memory is not reported", async () => {
    const { decodedMbFor } = await import("../../src/settings/settings");
    expect([0.25, 1, 2].map(decodedMbFor)).toEqual(["128", "128", "128"]);
    expect([3, 4].map(decodedMbFor)).toEqual(["256", "256"]);
    expect([6, 8, undefined].map(decodedMbFor)).toEqual(["384", "384", "384"]);
  });

  it("takes the settings of a backup only where this device has set none, rejects invalid ones, and keeps them", () => {
    const from = { "pen.widthPx": 12, "pen.color": "#2563eb", "nav.mode": "anywhere", "lasso.filter": "mars", "unknown.key": 1 };
    const st = memory();
    const s = new SettingsStore(st);
    s.set("pen.widthPx", 5); // set here: kept
    expect(s.restorable(from)).toBe(2); // pen.color and nav.mode (width is set here; the invalid and unknown ones are not settings)
    expect(s.restore(from)).toBe(2);
    expect([s.get("pen.widthPx"), s.get("pen.color"), s.get("nav.mode"), s.get("lasso.filter")]).toEqual([5, "#2563eb", "anywhere", "strokes"]);
    expect(new SettingsStore(st).get("nav.mode")).toBe("anywhere"); // stored
    expect(s.restore(from)).toBe(0); // nothing left to take
    expect(s.restore(null)).toBe(0);
    expect(new SettingsStore(memory()).snapshot()).toEqual({}); // defaults are not carried
    expect(s.snapshot()).toEqual({ "pen.widthPx": 5, "pen.color": "#2563eb", "nav.mode": "anywhere" });
  });
});

describe("settings (workspace scope)", () => {
  it("lists only the workspace's settings, takes the workspace's, leaves device settings alone, and tells what changed", () => {
    const s = new SettingsStore(memory());
    s.set("pen.widthPx", 8); // device
    s.set("notes.folder", "Journal"); // workspace
    s.set("library.keepFileNames", false);
    const { "@at": at, ...values } = s.workspaceValues();
    expect(values).toEqual({ "notes.folder": "Journal", "library.keepFileNames": false });
    expect(at).toBeGreaterThan(0); // (when they changed here: an older copy read back never covers them)
    s.set("pen.widthPx", 9);
    expect(s.workspaceAt()).toBe(at); // (a device setting is not the workspace's)
    const heard: Array<[string, boolean]> = [];
    s.subscribe((k) => heard.push([k, s.adopting]));
    // Another device's: one changed, one back to the default (absent), an invalid one ignored, a device setting never taken.
    const changed = s.adoptWorkspace({ "notes.folder": "Diary", "storage.trashDays": "nope", "pen.widthPx": 20, "@at": 5 });
    expect(s.workspaceAt()).toBe(5); // (taken: the time of what it has now)
    expect(changed.sort()).toEqual(["library.keepFileNames", "notes.folder"]);
    expect([s.get("notes.folder"), s.get("library.keepFileNames"), s.get("storage.trashDays"), s.get("pen.widthPx")]).toEqual(["Diary", true, "0", 9]);
    expect(heard.every(([, adopting]) => adopting)).toBe(true);
    expect(s.adopting).toBe(false);
    expect(s.adoptWorkspace({ "notes.folder": "Diary" })).toEqual([]); // the same: nothing told
  });

  it("keeps folder pins as a list of ids, and a hidden-mode saved search on the device only, out of backups unless asked", async () => {
    const s = new SettingsStore(memory());
    expect(s.set("library.pinned", JSON.stringify(["f1", "f2"]))).toBe(true);
    expect(s.set("library.pinned", "[1]")).toBe(false);
    expect(s.set("search.saved.hidden", JSON.stringify([{ q: "cat", m: "all", u: 1 }]))).toBe(true);
    expect(Object.keys(s.workspaceValues()).sort()).toEqual(["@at", "library.pinned"]);
    const { PRIVACY_KEYS } = await import("../../src/settings/settings");
    expect(PRIVACY_KEYS).toContain("search.saved.hidden");
  });
});
