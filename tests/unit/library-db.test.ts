import { describe, expect, it } from "vitest";
import { Library, openLibraryDb } from "../../desktop/library-db";
import { asksMissing, folderScope, pickedKeys, scopeFolders, toggleFolder, togglePicked } from "../../src/assets/library-match";
import { LibraryIndex } from "../../desktop/library-index";
import { DesktopLibrary } from "../../src/storage/desktop-library";
import type { LibraryCalls } from "../../src/storage/desktop-bridge";
import { leanLine, libraryPartText, mergeItems, readItem } from "../../src/storage/library-mirror";
import { mergeSettings } from "../../src/storage/workspace-mirror";
import type { LibraryItem } from "../../src/storage/library-mirror";

const item = (n: number, over: Partial<LibraryItem> = {}): LibraryItem => ({
  hash: n.toString(16).padStart(2, "0").repeat(32), file: `library/images/p${n}.png`, name: `p${n}.png`, type: "image/png", size: 10, pixelW: 1, pixelH: 1,
  importedAt: n, tags: [], favorite: false, folderId: null, note: "", fields: [], state: "active", ...over,
});
/** A folder of parts as another device wrote them. */
const folder = (items: LibraryItem[]) => {
  const parts = new Map<string, LibraryItem[]>();
  for (const i of items) (parts.get(i.hash.slice(0, 2)) ?? parts.set(i.hash.slice(0, 2), []).get(i.hash.slice(0, 2))!).push(i);
  const files = new Map([...parts].map(([k, l]) => [k, Buffer.from(libraryPartText(l))]));
  return { keys: [...files.keys()].sort(), read: (k: string) => files.get(k) ?? null };
};

describe("library database (desktop)", () => {
  it("an item whose file is still there is never taken as erased: a list behind is written again; with its file gone, it is erased", () => {
    const lib = new Library(openLibraryDb(":memory:"));
    const sealed = (n: number) => item(n, { file: `.hidden/a/${n}` });
    lib.sync([], () => null, [sealed(1), sealed(2)], true);
    // The sealed index is behind (the app stopped before writing it): both still on disk.
    const on = new Set([sealed(1).file!, sealed(2).file!]);
    expect(lib.sync([], () => null, [], true, undefined, false, (f) => on.has(f)).whole).toBe(false);
    expect(lib.entry(sealed(1).hash)!.state).toBe("active");
    expect(lib.entry(sealed(2).hash)!.state).toBe("active");
    // Erased on another device: the list and, then, the file.
    on.delete(sealed(2).file!);
    lib.sync([], () => null, [sealed(1)], true, undefined, false, (f) => on.has(f));
    expect(lib.entry(sealed(1).hash)!.state).toBe("active");
    expect(lib.entry(sealed(2).hash)!.state).toBe("deleted");
  });
  it("takes the folder's items, then only what changed; this device's own change wins; erased items are marked deleted", () => {
    const lib = new Library(openLibraryDb(":memory:"));
    let f = folder([item(1), item(2), item(3)]);
    expect(lib.sync(f.keys, f.read, [], true)).toEqual({ took: true, whole: true, read: 3 });
    expect(lib.rec(item(2).hash)!.file).toBe("library/images/p2.png");
    expect(lib.pending()).toEqual([]); // (what was read from the folder is what the folder has)
    // Unchanged parts are not read again.
    expect(lib.sync(f.keys, f.read, [], true)).toEqual({ took: false, whole: true, read: 0 });
    // Here: item 1 renamed. There: item 1 and item 2 renamed, item 3 erased.
    lib.apply([{ t: "entry", hash: item(1).hash, v: { ...lib.entry(item(1).hash)!, name: "mine.png" } }]);
    expect(lib.pending()).toEqual([item(1).hash]);
    f = folder([item(1, { name: "theirs.png" }), item(2, { name: "two.png" })]);
    const r = lib.sync(f.keys, f.read, [], true);
    expect(r.took).toBe(true);
    expect(lib.entry(item(1).hash)!.name).toBe("mine.png");
    expect(lib.entry(item(2).hash)!.name).toBe("two.png");
    expect(lib.entry(item(3).hash)!.state).toBe("deleted");
    expect(JSON.parse(lib.entriesText("state = 'active'")).length).toBe(2);
  });

  it("erases nothing when a part is missing or damaged, or deletions are off (hidden items locked)", () => {
    const lib = new Library(openLibraryDb(":memory:"));
    const f = folder([item(1), item(2)]);
    lib.sync(f.keys, f.read, [], true);
    // An item given here (from a sync tool's copy) is not in the parts yet: it is to be written.
    lib.sync([], () => null, [item(9)], false);
    expect(lib.pending()).toEqual([item(9).hash]);
    expect(lib.sync([...f.keys, "ff"], (k) => (k === "ff" ? Buffer.from("{oops") : null), [], true).whole).toBe(false);
    expect(lib.entry(item(1).hash)!.state).toBe("active");
    const g = folder([item(2)]);
    lib.sync(g.keys, g.read, [], false);
    expect(lib.entry(item(1).hash)!.state).toBe("active");
  });

  it("the same item changed on two devices before they sync: the changes are combined, whether the sync tool keeps one file or a copy too (B94)", () => {
    const lib = new Library(openLibraryDb(":memory:"));
    const f = folder([item(1, { tags: ["sky", "old"] }), item(2, { tags: ["a"] })]);
    lib.sync(f.keys, f.read, [], true);
    // Here: a tag added to item 1, its note written; there (the file the sync tool kept): another tag added, one taken out, a favourite.
    lib.apply([{ t: "entry", hash: item(1).hash, v: { ...lib.entry(item(1).hash)!, tags: ["sky", "old", "mine"], note: "here" } }]);
    const there = folder([item(1, { tags: ["sky", "theirs"], favorite: true }), item(2, { tags: ["a"] })]);
    expect(lib.sync(there.keys, there.read, [], true).took).toBe(true);
    const one = lib.entry(item(1).hash)!;
    expect([one.tags, one.note, one.favorite]).toEqual([["sky", "mine", "theirs"], "here", true]);
    expect(lib.pending(), "the combined item is written to the folder with the next save").toContain(item(1).hash);
    // A sync tool's copy holding the other device's version of item 2 (both wrote at once): combined too.
    lib.apply([{ t: "entry", hash: item(2).hash, v: { ...lib.entry(item(2).hash)!, tags: ["a", "b"] } }]);
    expect(lib.sync([], () => null, [], false, undefined, false, undefined, [item(2, { tags: ["a", "c"] })]).took).toBe(true);
    expect(lib.entry(item(2).hash)!.tags).toEqual(["a", "b", "c"]);
  });

  it("writes the parts from here: only changed ones, then the index; what it wrote reads back as nothing new", async () => {
    const lib = new Library(openLibraryDb(":memory:"));
    const disk = new Map<string, string>();
    const files = { read: (p: string) => (disk.has(p) ? Buffer.from(disk.get(p)!) : null), exists: (p: string) => disk.has(p), write: async (p: string, t: string) => void disk.set(p, t), remove: async (p: string) => void disk.delete(p) };
    const f = folder([item(1), item(2)]);
    for (const k of f.keys) disk.set(`.canvast/library/items-${k}.json`, f.read(k)!.toString());
    lib.sync(f.keys, f.read, [], true);
    await lib.writeParts(null, 10, files);
    expect(disk.get(".canvast/library/items-01.json")).toBe(f.read("01")!.toString());
    expect(JSON.parse(disk.get(".canvast/library/index.json")!).parts).toEqual(["01", "02"]);
    expect(disk.has(".canvast/library.json")).toBe(true);
    // A rename here: only its part is written again, and reading the folder back takes nothing.
    lib.apply([{ t: "entry", hash: item(2).hash, v: { ...lib.entry(item(2).hash)!, name: "two.png" } }]);
    const writes: string[] = [];
    const w = await lib.writeParts([item(2).hash], 1, { ...files, write: async (p, t) => void (writes.push(p), disk.set(p, t)) });
    expect(writes).toEqual([".canvast/library/items-02.json"]);
    // A part deleted by hand (or the whole folder): written back by the next whole write, though nothing in it changed here.
    disk.delete(".canvast/library/items-01.json");
    await lib.writeParts(null, 1, files);
    expect(disk.get(".canvast/library/items-01.json")).toBe(f.read("01")!.toString());
    expect(w.compat).toBe("-");
    expect(disk.has(".canvast/library.json")).toBe(false);
    const keys = JSON.parse(disk.get(".canvast/library/index.json")!).parts as string[];
    expect(lib.sync(keys, (k) => files.read(`.canvast/library/items-${k}.json`), [], true).took).toBe(false);
  });

  it("lists for the Library view as the browser does: scope, search, sort; kept in step with each change", () => {
    const lib = new Library(openLibraryDb(":memory:"));
    const index = new LibraryIndex(lib);
    const f = folder([item(1, { name: "b.png", tags: ["Cat"] }), item(2, { name: "a.png", favorite: true }), item(3, { name: "c.jpg", hidden: true })]);
    lib.sync(f.keys, f.read, [], true);
    const q = { scope: "all", text: "", way: "all" as const, usage: "all" as const, sort: "name" as const, reversed: false, used: {}, canvasNames: {} };
    const list = (over = {}) => index.query({ ...q, ...over }, new Set()).hashes.match(/.{64}/g) ?? [];
    expect(list()).toEqual([item(2).hash, item(1).hash]); // (hidden: only in the Hidden scope)
    expect(list({ text: "#cat" })).toEqual([item(1).hash]);
    expect(list({ scope: "favorites" })).toEqual([item(2).hash]);
    // Missing: asked about by its category as by the words; the sidebar counts what the list lists, and no more once the item is gone.
    expect([asksMissing({ scope: "missing", text: "" }), asksMissing({ scope: "all", text: "is:missing" }), asksMissing({ scope: "all", text: "cat" })]).toEqual([true, true, false]);
    expect(index.counts().missing).toBe(0);
    expect(index.query({ ...q, scope: "missing" }, new Set([item(1).hash])).hashes).toBe(item(1).hash);
    expect(index.counts().missing).toBe(1);
    expect(list({ scope: "missing" })).toEqual([]);
    expect(index.counts().missing).toBe(0);
    // A quick filter of several file types and tags: any of the types, and any of the tags (Ctrl+click in the sidebar).
    expect(list({ scope: "ext:png|jpg" })).toEqual([item(2).hash, item(1).hash]);
    expect(list({ scope: "ext:png&tag:cat" })).toEqual([item(1).hash]);
    expect(togglePicked("ext:png", "tag:cat")).toBe("ext:png&tag:cat");
    expect(togglePicked("ext:png|jpg&tag:cat", "ext:png")).toBe("ext:jpg&tag:cat");
    expect(togglePicked("ext:png", "ext:png")).toBe("all");
    // Several folders at once (Ctrl or Shift+click on folders in the sidebar)
    expect(toggleFolder("folder:a", "b")).toBe("folder:a|b");
    expect(toggleFolder("folder:a|b", "a")).toBe("folder:b");
    expect(toggleFolder("folder:a", "a")).toBe("all");
    expect(toggleFolder("tag:cat", "a")).toBe("folder:a");
    expect(folderScope(["a", "b", "a"])).toBe("folder:a|b");
    expect(scopeFolders("folder:a|b")).toEqual(["a", "b"]);
    expect([...pickedKeys("folder:a|b")]).toEqual(["folder:a", "folder:b"]);
    expect(list({ hidden: true })).toEqual([item(3).hash]); // hidden mode: the hidden items only
    expect(list({ hidden: true, scope: "favorites" })).toEqual([]);
    expect(index.counts(true)).toMatchObject({ hidden: 1, shown: 2, favourites: 0, types: [["jpg", 1]] });
    expect(index.query(q, new Set()).total).toBe(2); // (the shown items; the hidden one in hidden mode only)
    expect(index.query({ ...q, hidden: true }, new Set()).total).toBe(1);
    lib.apply([{ t: "entry", hash: item(1).hash, v: { ...lib.entry(item(1).hash)!, name: "0.png" } }]);
    expect(list()).toEqual([item(1).hash, item(2).hash]);
    expect(index.counts().tags).toEqual([["cat", "Cat", 1]]);
  });
  it("the page's copy of the entries follows each change by reading only what changed; after a wipe, or for a guest, all of them (B27)", async () => {
    const lib = new Library(openLibraryDb(":memory:"));
    const f = folder([item(1), item(2), item(3, { hidden: true })]);
    lib.sync(f.keys, f.read, [], true);
    let whole = 0;
    let asked: string[] = [];
    const WHERE = { all: "1", active: "state = 'active'", deleted: "state = 'deleted'", hidden: "hidden = 1" } as const;
    const calls = {
      get: async (hs: readonly string[]) => ((asked = [...asked, ...hs]), lib.get(hs)),
      entries: async (w: keyof typeof WHERE = "all") => (whole++, lib.entriesText(WHERE[w])),
      changes: async (since: number, epoch: string) => lib.changes(since, epoch),
      apply: async (ops: Parameters<Library["apply"]>[0]) => lib.apply(ops),
    } as unknown as LibraryCalls;
    const page = new DesktopLibrary(calls);
    const names = async (w: "all" | "hidden" = "all") => (await page.entries(w)).map((e) => e.name).sort();
    expect(await names()).toEqual(["p1.png", "p2.png", "p3.png"]);
    expect(whole).toBe(1);
    expect(await names("hidden")).toEqual(["p3.png"]);
    expect([whole, asked]).toEqual([1, []]); // (nothing changed: nothing read)
    await calls.apply([{ t: "entry", hash: item(1).hash, v: { ...lib.entry(item(1).hash)!, hidden: true } }]);
    expect(await names("hidden")).toEqual(["p1.png", "p3.png"]);
    expect([whole, asked]).toEqual([1, [item(1).hash]]); // (the one changed, and only it)
    await calls.apply([{ t: "entry", hash: item(2).hash, v: null }]);
    expect(await names()).toEqual(["p1.png", "p3.png"]);
    // Many reads at once each see what was done before them.
    await Promise.all([calls.apply([{ t: "entry", hash: item(3).hash, v: { ...lib.entry(item(3).hash)!, name: "q.png" } }]), page.entries()]);
    expect(await names()).toEqual(["p1.png", "q.png"]);
    lib.reset();
    expect(await names()).toEqual([]);
    expect(whole).toBe(2);
    const guest = new DesktopLibrary({ ...calls, changes: undefined } as unknown as LibraryCalls);
    expect((await guest.entries()).length).toBe(0);
    expect(whole).toBe(3);
  });
});

describe("files of library/ no record names (a look through the folder)", () => {
  it("compares with case: a case-only rename is a rename; a folder renamed or moved is matched by name and size, never when two could fit", () => {
    const lib = new Library(openLibraryDb(":memory:"));
    const f = folder([item(1, { file: "library/Refs/a.png" }), item(2, { file: "library/Refs/b.png" }), item(3, { file: "library/Refs/c.png", size: 7 }), item(4, { file: "library/Refs/d.png" }), item(5, { file: "library/Keep/e.png" })]);
    lib.sync(f.keys, f.read, [], true);
    const on = (path: string, size = 10) => ({ path, size });
    expect(lib.unnamed([on("library/Refs/a.png"), on("library/Keep/e.png")])).toEqual([]);
    const got = lib.unnamed([
      on("library/refs/a.png"), // the folder renamed by case only
      on("library/Moved/b.png"), // moved, the same name and size
      on("library/Moved/c.png", 10), // the same name, another size: read whole
      on("library/X/d.png"), on("library/Y/d.png"), // two could be d.png: read whole
      on("library/Keep/E.png"), // another file beside one the library names (both there): never taken for it
      on("library/Keep/e.png"),
    ]);
    expect(got).toEqual([
      { ...on("library/refs/a.png"), was: "library/Refs/a.png" },
      { ...on("library/Moved/b.png"), was: "library/Refs/b.png" },
      on("library/Moved/c.png", 10),
      on("library/X/d.png"),
      on("library/Y/d.png"),
      on("library/Keep/E.png"),
    ]);
  });
});

describe("what two devices changed before they synced, combined", () => {
  it("an item: tags and fields from both sides, a name or note from the side that changed it, this device's when both did (B94)", () => {
    const base = item(5, { tags: ["a", "b"], fields: [{ key: "by", value: "Ana" }], note: "n" });
    const mine = { ...base, tags: ["a", "b", "mine"], name: "here.png", fields: [{ key: "by", value: "Ana" }, { key: "year", value: "2026" }] };
    const theirs = { ...base, tags: ["b", "theirs"], note: "there", name: "there.png", fields: [] };
    const m = mergeItems(base, mine, theirs);
    expect([m.tags, m.note, m.name, m.fields]).toEqual([["b", "mine", "theirs"], "there", "here.png", [{ key: "year", value: "2026" }]]);
  });
  it("the workspace's settings: each from the side that changed it, the newer side's when both did (B96)", () => {
    const base = { grid: 1, theme: "dark", lang: "en", "@at": 10 };
    expect(mergeSettings(base, { ...base, grid: 2, "@at": 20 }, { ...base, theme: "light", "@at": 15 })).toEqual({ grid: 2, theme: "light", lang: "en", "@at": 20 });
    expect(mergeSettings(base, { ...base, lang: "fr", "@at": 20 }, { ...base, lang: "de", "@at": 30 }).lang).toBe("de");
  });
});

describe("an item's line in a part", () => {
  it("leaves out what only says nothing, and reads back the same", () => {
    const plain = item(1);
    const full = item(2, { tags: ["ref"], favorite: true, folderId: "f1", note: "a note", fields: [{ key: "k", value: "v" }], state: "deleted" });
    expect(leanLine(plain)).not.toMatch(/"tags"|"favorite"|"folderId"|"note"|"fields"|"state"/);
    expect(leanLine(plain).length).toBeLessThan(JSON.stringify(plain).length * 0.85);
    for (const i of [plain, full]) expect(readItem(JSON.parse(leanLine(i)))).toEqual(readItem(JSON.parse(JSON.stringify(i))));
  });
});
