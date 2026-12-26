import { describe, expect, it } from "vitest";
import { KEY_COMMANDS, Keymap, keyCommand, registerKeyCommands, comboOfEvent, eventInit, judge, keptFromBrowser, normalizeCombo, parseCombo, scopesMeet } from "../../src/settings/keymap";
import { SettingsStore } from "../../src/settings/settings";
import { keyList } from "../../src/painting/keys";

function memory(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: () => null, length: 0, clear: () => m.clear() } as unknown as Storage;
}
const ev = (key: string, mods: Partial<{ ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }> = {}, code = "") => ({ key, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

describe("key combos (ADR 0158)", () => {
  it("are written the same however they are typed", () => {
    expect(["ctrl+shift+f", "Shift+Control+F", "cmd+shift+f"].map(normalizeCombo)).toEqual(["Ctrl+Shift+F", "Ctrl+Shift+F", "Ctrl+Shift+F"]);
    expect([normalizeCombo("alt+q"), normalizeCombo("f"), normalizeCombo("space"), normalizeCombo("left"), normalizeCombo("f5"), normalizeCombo("Ctrl++")]).toEqual(["Alt+Q", "F", "Space", "ArrowLeft", "F5", "Ctrl++"]);
    expect([normalizeCombo(""), normalizeCombo("Ctrl+"), normalizeCombo("Ctrl+Blah")]).toEqual([null, null, null]);
    expect(parseCombo("Shift+#")?.shift, "a shifted symbol is the symbol").toBe(false);
  });
  it("are read from a key event, and sent on as one", () => {
    expect([comboOfEvent(ev("z", { ctrlKey: true })), comboOfEvent(ev("Z", { ctrlKey: true, shiftKey: true })), comboOfEvent(ev(" ", { ctrlKey: true })), comboOfEvent(ev("#", { shiftKey: true })), comboOfEvent(ev("ArrowLeft", { altKey: true, shiftKey: true }))])
      .toEqual(["Ctrl+Z", "Ctrl+Shift+Z", "Ctrl+Space", "#", "Alt+Shift+ArrowLeft"]);
    expect(comboOfEvent(ev("å", { altKey: true }, "KeyA")), "Alt changes the letter on some systems: the key is meant").toBe("Alt+A");
    expect([comboOfEvent(ev("Shift", { shiftKey: true })), comboOfEvent(ev("Control", { ctrlKey: true }))]).toEqual([null, null]);
    expect(eventInit("Ctrl+Shift+Z")).toMatchObject({ key: "Z", code: "KeyZ", ctrlKey: true, shiftKey: true, altKey: false });
    expect(eventInit("Space")).toMatchObject({ key: " ", code: "Space" });
    expect(eventInit("P")).toMatchObject({ key: "p", shiftKey: false });
  });
});

describe("the commands", () => {
  it("each listen for a key of their own, and no two share one", () => {
    const seen = new Map<string, string>();
    for (const c of KEY_COMMANDS) for (const k of c.internal) {
      expect(seen.get(k), `${c.id} and ${seen.get(k)} both listen for ${k}`).toBeUndefined();
      seen.set(k, c.id);
    }
    // (bound to one key only where they never meet: Ctrl+E is Flatten on the canvas and a note's in a note)
    for (const a of KEY_COMMANDS) for (const b of KEY_COMMANDS) {
      if (a === b || !scopesMeet(a.scope, b.scope)) continue;
      for (const k of a.defaults) expect(b.defaults.includes(k), `${a.id} and ${b.id} are both bound to ${k}`).toBe(false);
    }
  });
  it("start with F for the focus, not the Alt tap", () => {
    const km = new Keymap(new SettingsStore(null));
    expect(km.bindings("view.focus")).toEqual(["F"]);
    expect(km.resolve("F", "canvas")).toEqual({ kind: "to", combo: "Ctrl+Space" });
    expect(km.resolve("Ctrl+Space", "canvas"), "the old internal key is not a binding any more").toEqual({ kind: "swallow" });
  });
});

describe("the keymap", () => {
  it("passes a command's own keys through, and sends a rebound key on as the command's own", () => {
    const km = new Keymap(new SettingsStore(null));
    expect(km.resolve("Ctrl+Z", "canvas")).toEqual({ kind: "pass", owned: true });
    km.set("edit.undo", ["Ctrl+Shift+U"]);
    expect(km.resolve("Ctrl+Shift+U", "canvas")).toEqual({ kind: "to", combo: "Ctrl+Z" });
    expect(km.resolve("Ctrl+Z", "canvas"), "the old key is dropped").toEqual({ kind: "swallow" });
    expect(km.resolve("Ctrl+Shift+U", "none"), "nothing is changed while typing or capturing").toEqual({ kind: "pass" });
    km.reset("edit.undo");
    expect(km.resolve("Ctrl+Z", "canvas")).toEqual({ kind: "pass", owned: true });
  });
  it("keeps two keys for a command, and none when they are all taken away", () => {
    const km = new Keymap(new SettingsStore(null));
    expect(km.bindings("edit.redo")).toEqual(["Ctrl+Shift+Z", "Ctrl+Y"]);
    km.set("edit.redo", ["Ctrl+Y"]);
    expect(km.resolve("Ctrl+Shift+Z", "canvas")).toEqual({ kind: "swallow" });
    km.set("edit.redo", []);
    expect(km.resolve("Ctrl+Y", "canvas")).toEqual({ kind: "swallow" });
    expect(km.display("edit.redo")).toBe("");
  });
  it("tells who has a key, and works only for the views a command is for", () => {
    const km = new Keymap(new SettingsStore(null));
    expect(km.owners("Ctrl+Z").map((c) => c.id)).toEqual(["edit.undo"]);
    expect(km.owners("Ctrl+Z", "edit.undo")).toEqual([]);
    km.set("find.palette", ["Ctrl+P"]);
    expect(km.resolve("Ctrl+P", "global")).toEqual({ kind: "to", combo: "Ctrl+Enter" });
    expect(km.resolve("Ctrl+Z", "global"), "an editing key is not for the Assets view").toEqual({ kind: "pass" });
  });
  it("is kept in the device settings, and takes over the letters chosen before it existed", () => {
    const st = memory({ "canvast.settings": JSON.stringify({ "key.pen": "x", "key.navUp": "i" }) });
    const s = new SettingsStore(st);
    const km = new Keymap(s);
    expect([km.bindings("tool.pen"), km.bindings("nav.up"), km.bindings("tool.hand")]).toEqual([["X"], ["I"], ["H"]]);
    expect(s.get("key.pen"), "the old setting goes back to its default").toBe("p");
    km.set("edit.undo", ["Ctrl+U"]);
    expect(JSON.parse(String(s.get("keys.custom" as never)))).toMatchObject({ "edit.undo": ["Ctrl+U"], "tool.pen": ["X"] });
    expect(new Keymap(s).bindings("edit.undo")).toEqual(["Ctrl+U"]);
  });
  it("keeps each view's keys to it: the Painting view's Undo has its own keys, apart from the canvas's; every painting key has a key its view listens for", () => {
    registerKeyCommands("painting.", keyList("").map((k) => keyCommand(`painting.${k.id}`, k.name, k.group, k.key, k.none ? [] : k.key, "painting")));
    try {
      const km = new Keymap(new SettingsStore(null));
      expect(km.owners("Backspace", "painting.undo").map((c) => c.id), "Settings asks first: Backspace fills with the background colour there").toEqual(["painting.fillBack"]);
      km.set("painting.fillBack", []);
      km.set("painting.undo", ["Ctrl+Z", "Backspace"]);
      expect(km.resolve("Backspace", "painting")).toEqual({ kind: "to", combo: "Ctrl+Z" });
      expect(km.resolve("Backspace", "canvas"), "the canvas's Backspace stays its Delete").toEqual({ kind: "pass", owned: true });
      km.set("edit.undo", ["Ctrl+U"]);
      expect(km.resolve("Ctrl+Z", "painting"), "the canvas's Undo moved: the painting's stays").toEqual({ kind: "pass", owned: true });
      const keys = keyList("").map((k) => k.key);
      expect(keys.filter((k) => !k), "a command with no key its view listens for").toEqual([]);
      expect(new Set(keys).size).toBe(keys.length);
    } finally {
      registerKeyCommands("painting.", []);
    }
  });
});

describe("what to warn about", () => {
  it("refuses what cannot be used, warns about what may not arrive, and notes the rest", () => {
    expect(judge("Escape", "edit.undo").level).toBe("refuse");
    expect(judge("Ctrl+W", "edit.undo").level, "the browser keeps it").toBe("refuse");
    expect(judge("Ctrl+Space", "view.focus").level, "an input method may take it").toBe("warn");
    expect(judge("Ctrl+S", "edit.undo").level, "the browser's save").toBe("warn");
    expect(judge("Alt+Q", "tool.pen").level, "Alt and a letter can open a menu").toBe("warn");
    expect(judge("Ctrl+Alt+Q", "tool.pen").level, "AltGr").toBe("warn");
    expect(judge("Ctrl+I", "tool.pen").level, "italic while typing").toBe("note");
    expect(judge("F", "view.focus").level, "a bare key: not while typing").toBe("note");
    expect(judge("Ctrl+Shift+F", "find.library").level).toBe("ok");
    expect(judge("F8", "view.focus").level).toBe("ok");
  });
});

describe("a note's keys", () => {
  it("are a note's in a note and leave the canvas's same keys to the canvas; rebound, the old key does nothing in a note", () => {
    const km = new Keymap(new SettingsStore(null));
    expect(km.resolve("Ctrl+E", "note")).toEqual({ kind: "to", combo: "Ctrl+Alt+Shift+F9" });
    expect(km.resolve("Ctrl+Shift+E", "note")).toEqual({ kind: "to", combo: "Ctrl+Alt+Shift+F10" });
    expect(km.resolve("Ctrl+E", "canvas"), "Flatten's on the canvas").toEqual({ kind: "pass", owned: true });
    km.set("notes.liveOrPreview", ["Ctrl+R"]);
    expect(km.resolve("Ctrl+R", "note")).toEqual({ kind: "to", combo: "Ctrl+Alt+Shift+F9" });
    expect(km.resolve("Ctrl+E", "note")).toEqual({ kind: "pass" });
    expect(km.owners("Ctrl+E", "notes.liveOrPreview").map((c) => c.id), "no clash with Flatten: they never meet").toEqual([]);
  });
});

describe("audit: no shortcut of the app reaches the browser", () => {
  const page = { tagName: "BODY", isContentEditable: false, closest: () => null } as unknown as EventTarget;
  const field = { tagName: "INPUT", type: "text", isContentEditable: false, closest: () => null } as unknown as EventTarget;
  // (what a page needs the browser for: its clipboard events; Escape, whose handlers ask who took it)
  const BROWSERS = new Set(["Ctrl+C", "Ctrl+X", "Ctrl+V", "Ctrl+Shift+V", "Escape"]);
  const scopesOf = (s: string) => (s === "note" ? (["note"] as const) : s === "global" ? (["canvas", "global", "note"] as const) : (["canvas"] as const));
  it("every command's keys, in every view it works in, are kept from the browser (its find, print, save, bookmarks, scrolling…)", () => {
    const km = new Keymap(new SettingsStore(null));
    const leaks = KEY_COMMANDS.flatMap((c) => km.bindings(c.id).filter((k) => !BROWSERS.has(k)).flatMap((k) => scopesOf(c.scope).filter((v) => !keptFromBrowser(km, k, v, page)).map((v) => `${c.id}: ${k} in ${v}`)));
    expect(leaks).toEqual([]);
  });
  it("a rebound command's new key too; the page's zoom keys always; a text field keeps its own editing keys", () => {
    const km = new Keymap(new SettingsStore(null));
    km.set("edit.duplicate", ["Ctrl+Shift+J"]);
    expect([keptFromBrowser(km, "Ctrl+Shift+J", "canvas", page), keptFromBrowser(km, "Ctrl+D", "canvas", page)]).toEqual([true, true]);
    expect(["Ctrl+=", "Ctrl+-", "Ctrl+0"].map((k) => keptFromBrowser(km, k, "note", field))).toEqual([true, true, true]);
    expect([keptFromBrowser(km, "Ctrl+A", "canvas", field), keptFromBrowser(km, "Ctrl+C", "canvas", page)]).toEqual([false, false]);
  });
});
