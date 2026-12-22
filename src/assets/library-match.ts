/**
 * What the Library lists, for a scope, a search and a sort (ADR 0069, 0071): shared by the Library view (the browser build lists from
 * memory) and the desktop app's main process (which lists a library of a million items from its database, a page at a time).
 */
import type { AssetFolder, CatalogEntry, Usage } from "./asset-catalog";
import { folderPath, folderSubtree, meta } from "./asset-catalog";
import { chipOf, extOf } from "./file-kind";
import type { Extra, Filter } from "./filters";
import { parseFilter, typedValue } from "./filters";
import type { Look } from "./look";
import { tagIsOrUnder } from "../doc/tags";
import { evalQuery } from "../search/query";
import type { Query } from "../search/query";

/**
 * From how many items the desktop app's Library lists a page at a time (`CatalogStore.pages`); below it, the whole library is in the
 * page, as in the browser (every feature works over it, Similar pictures too). Tests lower it.
 */
export const libraryPaging = { from: 20_000 };

export type Way = "all" | "name" | "tag";
type Has = { has(hash: string): boolean };
export type UsageFilter = "all" | "used" | "unused";
export type SortKey = "newest" | "name" | "size" | "uses" | "pixels" | "type" | "tags" | "folder" | "favourite" | "width" | "height" | "canvases" | `prop:${string}`;
/** A listed item: its entry, how it is used, whether its file is there. */
export type ListedEntry = CatalogEntry & Usage & { present: boolean };

/** What the view lists: its scope, search, usage filter and sort, and what only the page knows (where items are used, canvas tags). */
export interface LibraryQuery {
  scope: string;
  text: string;
  way: Way;
  usage: UsageFilter;
  sort: SortKey;
  reversed: boolean;
  /** Items placed on canvases: instances, canvases, those canvases' ids. */
  used: Record<string, [number, number, string[]]>;
  /** Each canvas's name and its board's, lower case (the `on:` keyword). */
  canvasNames: Record<string, string[]>;
  /** Scope `folder:`: the folder and those under it. */
  inFolders?: string[];
  /** Scope `ctag:`: the items the canvas tag is on. */
  canvasTagged?: string[];
  /** Hidden mode: the hidden items instead of the shown ones. */
  hidden?: boolean;
}

/** Whether a query lists the items whose file is missing (the Missing category, or the words of the search). */
export const asksMissing = (q: Pick<LibraryQuery, "scope" | "text">): boolean => q.scope === "missing" || /missing/i.test(q.text);

/** What a keyword reads besides the entry: the canvases' names, files' lengths and pictures' looks (unknown where not given). */
export interface MatchContext {
  folders: readonly AssetFolder[];
  canvasNames?: (ids: readonly string[]) => string[];
  duration?: (hash: string) => number | null | undefined;
  look?: (hash: string) => Look | null | undefined;
  /** The words of a note of the library, lower case (the search finds them too), when they have been read. */
  words?: (hash: string) => string | undefined;
  /** Told when a word needs what is not known yet (a look, a length): the item does not match until it is. */
  unknown?: (f: Filter) => void;
  /** Every item of the library, for `is:copy` and `is:samename` (counted once, when a search first asks). */
  all?: () => Iterable<CatalogEntry>;
}

/** The content an item's file has: its hash (a copy of a file elsewhere is `<hash>~<n>`, the same content; `#` is taken by a raster's key). */
export const contentOf = (key: string): string => key.split("~")[0]!;
/** The content of every empty file: it says nothing of which file one is, so empty files are never taken for one another (B146). */
export const EMPTY_CONTENT = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
/** An item's key: its content's hash, or a copy's `<hash>~<n>`. */
export const ITEM_KEY_RE = /^[0-9a-f]{64}(~[1-9][0-9]{0,5})?$/;
/** The key of the `n`th copy (from 2) of a content. */
export const copyKey = (hash: string, n: number): string => `${hash}~${n}`;

/**
 * What is in the library more than once, each among the items of its own side (shown or hidden: a hidden item never makes a shown one
 * a copy or a namesake): contents, and names (without case).
 */
export function twinsOf(entries: Iterable<CatalogEntry>): { contents: Set<string>; names: Set<string> } {
  const seenC = new Set<string>(), seenN = new Set<string>(), contents = new Set<string>(), names = new Set<string>();
  for (const e of entries) {
    if (e.state !== "active") continue;
    const side = meta(e).hidden ? "h" : "s";
    const c = `${side}${contentOf(e.hash)}`, n = `${side}${e.name.toLowerCase()}`;
    if (contentOf(e.hash) !== EMPTY_CONTENT) (seenC.has(c) ? contents : seenC).add(c); // (empty files are no copies of each other)
    (seenN.has(n) ? names : seenN).add(n);
  }
  return { contents, names };
}

/** The search and usage filter, made once for a query (the lower-case forms of each item are kept with it). */
export function matcher(ctx: MatchContext): (e: ListedEntry, query: Query | null, usage: UsageFilter, way: Way) => boolean {
  const filters = new Map<string, Filter | null>();
  const filterOf = (w: string): Filter | null => {
    if (!filters.has(w)) filters.set(w, parseFilter(w));
    return filters.get(w)!;
  };
  const lowered = new WeakMap<object, { m: ReturnType<typeof meta>; tags: string[]; name: string }>();
  const lowerOf = (e: ListedEntry): { m: ReturnType<typeof meta>; tags: string[]; name: string } => {
    let l = lowered.get(e);
    if (!l) {
      const m = meta(e);
      l = { m, tags: m.tags.map((t) => t.toLowerCase()), name: e.name.toLowerCase() };
      lowered.set(e, l);
    }
    return l;
  };
  let twins: ReturnType<typeof twinsOf> | null = null;
  const twinsNow = (): ReturnType<typeof twinsOf> => (twins ??= twinsOf(ctx.all?.() ?? []));
  const extraOf = (e: ListedEntry, m: ReturnType<typeof meta>): Extra => ({
    copy: () => twinsNow().contents.has(`${m.hidden ? "h" : "s"}${contentOf(e.hash)}`),
    samename: () => twinsNow().names.has(`${m.hidden ? "h" : "s"}${e.name.toLowerCase()}`),
    hidden: m.hidden,
    favorite: m.favorite,
    tags: m.tags.length,
    thumbed: !!m.thumb,
    folders: m.folderIds.length ? folderPath(ctx.folders, m.folderIds[0]!).map((n) => n.toLowerCase()) : [],
    note: m.note.toLowerCase(),
    fields: m.fields.map((f) => ({ key: f.key.toLowerCase(), value: f.value.toLowerCase() })),
    on: () => ctx.canvasNames?.(e.canvasIds) ?? [],
    duration: () => ctx.duration?.(e.hash),
  });
  return (e, query, usage, how) => {
    const { m, tags, name } = lowerOf(e);
    let notes: string | null = null; // the note and the fields, lowercased only when a word gets that far
    const wordsOk = evalQuery(query, ({ text: w }) => {
      if (w.startsWith("#")) return tags.some((t) => tagIsOrUnder(t, w.slice(1))); // a tag and the tags nested under it
      // `.png` is the file type: a word that starts with a dot matches files with that extension (a lone dot: files that have one).
      if (w.startsWith(".")) return w.length > 1 ? chipOf(e.name, e.type).toLowerCase() === w.slice(1) : extOf(e.name) !== "";
      const f = filterOf(w);
      if (f) {
        const verdict = f.test(e, ctx.look?.(e.hash), extraOf(e, m));
        if (verdict === "unknown") {
          ctx.unknown?.(f);
          return false;
        }
        return verdict;
      }
      const inTags = tags.some((t) => t.includes(w));
      if (how === "tag") return inTags;
      if (how === "name") return name.includes(w);
      if (name.includes(w) || e.type.toLowerCase().includes(w) || e.hash.startsWith(w) || inTags) return true;
      notes ??= [m.note, ...m.fields.flatMap((f) => [f.key, f.value])].join("\n").toLowerCase();
      return notes.includes(w) || !!ctx.words?.(e.hash)?.includes(w);
    });
    return wordsOk && (usage === "all" || (usage === "used" ? e.instances > 0 : e.instances === 0));
  };
}

/**
 * Whether an item is in a scope. Hidden items are listed in hidden mode only, and only they are (`hiddenMode`). `inFolders`: a folder's
 * subtree (scope `folder:`); `canvasTagged`: the items a canvas tag is on (scope `ctag:`); `similar`: the items in a look-alike group.
 */
/** The folders a folder scope shows (`folder:a|b|c`: several folders chosen with Ctrl or Shift), each with what is under it. */
export function scopeFolders(scope: string): string[] {
  return scope.startsWith("folder:") ? scope.slice(7).split("|").filter(Boolean) : [];
}

/** A folder scope with these folders, in this order; "all" when none is left. */
export function folderScope(ids: readonly string[]): string {
  const kept = [...new Set(ids)];
  return kept.length ? `folder:${kept.join("|")}` : "all";
}

/** A folder scope with folder `id` added or taken out (Ctrl+click); a scope of another kind starts from nothing. */
export function toggleFolder(scope: string, id: string): string {
  const ids = scopeFolders(scope);
  return folderScope(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
}

/** The file types, tags or folders a quick filter holds (`ext:png|jpg&tag:cat`, `folder:a|b`): each `ext:`, `tag:` or `folder:` key in it. */
export function pickedKeys(scope: string): Set<string> {
  if (scope.startsWith("folder:")) return new Set(scopeFolders(scope).map((id) => `folder:${id}`));
  if (!/^(ext|tag):/.test(scope)) return new Set();
  return new Set(scope.split("&").flatMap((part) => part.slice(4).split("|").map((v) => part.slice(0, 4) + v)));
}

/** A quick filter with `key` (`ext:png`, `tag:cat`) added or taken out; "all" when nothing is left. */
export function togglePicked(scope: string, key: string): string {
  const keys = pickedKeys(scope);
  if (keys.has(key)) keys.delete(key);
  else keys.add(key);
  const part = (k: string): string[] => {
    const v = [...keys].filter((x) => x.startsWith(k)).map((x) => x.slice(4));
    return v.length ? [`${k}${v.join("|")}`] : [];
  };
  return [...part("ext:"), ...part("tag:")].join("&") || "all";
}

/**
 * Concealed folders (Conceal folder): only a view filter, kept apart from the folders (setting `library.concealed`), so nothing of a folder or
 * its items changes. Each folder named and every folder under it.
 */
export function concealedUnder(folders: readonly AssetFolder[], ids: readonly string[]): Set<string> | null {
  if (!ids.length) return null;
  const out = new Set<string>();
  for (const id of ids) for (const f of folderSubtree(folders, id)) out.add(f);
  return out;
}
/** Whether an item lies in a concealed folder: then it is listed only when a concealed folder is the one opened. */
const isConcealed = (folderIds: readonly string[], concealed: Has | null | undefined): boolean => !!concealed && folderIds.some((id) => concealed.has(id));

export function inScope(e: ListedEntry, scope: string, sets: { inFolders?: Has | null; canvasTagged?: Has | null; similar?: Has | null; concealed?: Has | null; /** The search asks for missing items (`is:missing`). */ missing?: boolean } = {}, hiddenMode = false): boolean {
  const m = meta(e);
  if (m.hidden !== hiddenMode) return false;
  // (an item whose file is gone is listed under Missing, with where it was, and by a search for it: never in its folder, a tag or All items)
  if (e.present === false && scope !== "missing" && !sets.missing) return false;
  // (in a concealed folder: nowhere but that folder, or a folder of it, opened; not All items, a search, a type, a tag or a parent folder)
  if (isConcealed(m.folderIds, sets.concealed) && !scopeFolders(scope).some((id) => sets.concealed!.has(id))) return false;
  if (scope === "similar") return !!sets.similar?.has(e.hash);
  if (scope === "favorites") return m.favorite;
  if (scope === "unfiled") return m.folderIds.length === 0;
  if (scope === "missing") return e.present === false;
  if (scope.startsWith("folder:")) return !!sets.inFolders && m.folderIds.some((id) => sets.inFolders!.has(id));
  // File types and tags, one or several (`ext:png|jpg&tag:cat|dog`): any of the types, and any of the tags.
  if (scope.startsWith("ext:") || scope.startsWith("tag:")) {
    for (const part of scope.split("&")) {
      const any = part.slice(4).split("|");
      if (part.startsWith("ext:") && !any.includes(chipOf(e.name, e.type).toLowerCase())) return false;
      if (part.startsWith("tag:") && !m.tags.some((t) => any.some((x) => tagIsOrUnder(t, x)))) return false;
    }
    return true;
  }
  if (scope.startsWith("ctag:")) return !!sets.canvasTagged?.has(e.hash);
  return true;
}

/** Sort items in place by `key` (then by hash, so the order is the same every time); text keys are made once per item. */
export function sortListed<T extends ListedEntry>(rows: T[], key: SortKey, reversed: boolean, folders: readonly AssetFolder[], collator: Intl.Collator): T[] {
  // Text sorts compare a key made once per item (a folder path or the joined tags, made in every comparison, made sorting slow).
  const textKey: Partial<Record<SortKey, (e: T) => string>> = {
    type: (e) => chipOf(e.name, e.type),
    tags: (e) => meta(e).tags.join(" "),
    folder: (e) => (meta(e).folderIds[0] ? folderPath(folders, meta(e).folderIds[0]!).join(" › ") : ""),
  };
  const keyOf = textKey[key];
  const keys = keyOf ? new Map(rows.map((e) => [e, keyOf(e)])) : null;
  const byKey = (a: T, b: T): number => collator.compare(keys!.get(a)!, keys!.get(b)!);
  const byName = (a: T, b: T): number => collator.compare(a.name, b.name);
  const cmp: Record<SortKey, (a: T, b: T) => number> = {
    newest: (a, b) => b.importedAt - a.importedAt,
    name: byName,
    size: (a, b) => b.size - a.size,
    uses: (a, b) => b.instances - a.instances,
    pixels: (a, b) => b.pixelW * b.pixelH - a.pixelW * a.pixelH,
    type: byKey,
    tags: (a, b) => byKey(a, b) || byName(a, b),
    folder: (a, b) => byKey(a, b) || byName(a, b),
    favourite: (a, b) => Number(meta(b).favorite) - Number(meta(a).favorite),
    width: (a, b) => b.pixelW - a.pixelW,
    height: (a, b) => b.pixelH - a.pixelH,
    canvases: (a, b) => b.canvases - a.canvases,
  };
  const flip = reversed ? -1 : 1;
  if (key.startsWith("prop:")) {
    const seen = new Map(rows.map((e) => [e, propValue(e, key.slice(5))]));
    const typed = new Map([...seen].map(([e, v]) => [e, v === "" ? null : typedValue(v)]));
    return rows.sort((a, b) => {
      const x = typed.get(a)!;
      const y = typed.get(b)!;
      if (!x || !y) return x ? -1 : y ? 1 : byName(a, b) || (a.hash < b.hash ? -1 : 1); // (what does not have it comes last, either way)
      const c = "n" in x && "n" in y ? x.n - y.n : "n" in x ? -1 : "n" in y ? 1 : collator.compare(x.t, y.t);
      return flip * c || (a.hash < b.hash ? -1 : 1);
    });
  }
  const by = cmp[key as Exclude<SortKey, `prop:${string}`>];
  return rows.sort((a, b) => flip * by(a, b) || (a.hash < b.hash ? -1 : 1));
}

/** What an item's property says (`description` is its Description); empty when it has none. A name is found in capitals or not. */
export function propValue(e: CatalogEntry, key: string): string {
  const k = key.toLowerCase();
  const m = meta(e);
  if (k === "description") return m.note;
  return m.fields.find((f) => f.key.toLowerCase() === k)?.value ?? "";
}

/** The values a property has across items, the most used first, each item of a list on its own (the details panel suggests them). */
export function propValues(entries: Iterable<CatalogEntry>, key: string, most = 50, hidden = false): string[] {
  const k = key.toLowerCase();
  const counts = new Map<string, number>();
  for (const e of entries) {
    if (meta(e).hidden !== hidden) continue; // (what hidden items say is never offered outside hidden mode)
    for (const f of meta(e).fields) {
      if (f.key.toLowerCase() !== k || f.value.includes("\n")) continue;
      for (const v of f.items ?? f.value.split(/,\s+/)) if (v.trim()) counts.set(v.trim(), (counts.get(v.trim()) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, most).map(([v]) => v);
}

/**
 * The sidebar's counts: hidden and shown items, then favourites, unfiled, each tag (by its lower-case form), file type and folder (with its
 * subfolders) of the shown items, or of the hidden ones in hidden mode (`hiddenMode`).
 */
export interface SideCounts {
  hidden: number;
  shown: number;
  favourites: number;
  /** Items whose file is gone (`is:missing`). */
  missing: number;
  unfiled: number;
  tags: Map<string, { label: string; n: number }>;
  /** How many items a tag finds: those with it or a tag nested under it, each once (a parent that is only a path is here too). */
  tagsUnder: Map<string, number>;
  types: Map<string, number>;
  folders: Map<string, number>;
}
export function countSide(entries: Iterable<CatalogEntry>, folders: readonly AssetFolder[], hiddenMode = false, concealedIds: readonly string[] = []): SideCounts {
  const concealed = concealedUnder(folders, concealedIds);
  const c: SideCounts = { hidden: 0, shown: 0, favourites: 0, missing: 0, unfiled: 0, tags: new Map(), tagsUnder: new Map(), types: new Map(), folders: new Map() };
  const parentOf = new Map(folders.map((f) => [f.id, f.parentId]));
  for (const e of entries) {
    const m = meta(e);
    const hush = isConcealed(m.folderIds, concealed);
    if (m.hidden) c.hidden++;
    else if (!hush) c.shown++;
    if (m.hidden !== hiddenMode) continue; // (what is hidden is counted in hidden mode only, and only it is)
    if (hush) {
      // (a concealed item counts only in the concealed folders it lies in: everywhere else it is not listed)
      for (let id: string | null | undefined = m.folderIds.find((x) => concealed!.has(x)), guard = 0; id && concealed!.has(id) && guard < 1000; guard++) {
        c.folders.set(id, (c.folders.get(id) ?? 0) + 1);
        id = parentOf.get(id);
      }
      continue;
    }
    // (a missing item is counted under Missing only: it is listed nowhere else)
    if ((e as { present?: boolean }).present === false) {
      c.missing++;
      continue;
    }
    if (m.favorite) c.favourites++;
    if (!m.folderIds.length) c.unfiled++;
    for (const t of m.tags) {
      const k = t.toLowerCase();
      const tc = c.tags.get(k);
      if (tc) tc.n++;
      else c.tags.set(k, { label: t, n: 1 });
    }
    const paths = new Set<string>();
    for (const t of m.tags) for (let k = t.toLowerCase(); k && !paths.has(k); k = k.slice(0, Math.max(0, k.lastIndexOf("/")))) paths.add(k);
    for (const k of paths) c.tagsUnder.set(k, (c.tagsUnder.get(k) ?? 0) + 1);
    // The file types in the workspace: one chip per extension, with how many files have it.
    const k = chipOf(e.name, e.type).toLowerCase();
    c.types.set(k, (c.types.get(k) ?? 0) + 1);
    // A folder counts what is in it and in the folders under it, each item once.
    const under = new Set<string>();
    for (let id of m.folderIds) {
      for (let guard = 0; id && !under.has(id) && guard < 1000; guard++) {
        under.add(id);
        id = parentOf.get(id) ?? "";
      }
    }
    for (const id of under) c.folders.set(id, (c.folders.get(id) ?? 0) + 1);
  }
  return c;
}
