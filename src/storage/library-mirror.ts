/**
 * The library in the workspace folder (ADR 0177, "library.json"): every original is a file under `library/`, in the folder of
 * its library folder (`library/refs/hands/…`) or, in none, of its kind (`library/images/…`), named after its library name.
 * Filing an item in another folder or renaming it moves its file; the library's undo puts the name or folder back, so the
 * file moves back. Originals that came in with their bytes in the app's storage (a backup's import) are written out as files.
 * `.canvast/library.json` holds the entries (names, tags, folders, notes, fields, hash ↔ file) and the library folders.
 *
 * As with the canvases, IndexedDB stays the one place the app's logic works on; this only follows it, a moment later.
 */
import type { AssetField, AssetFolder, CatalogEntry } from "../assets/asset-catalog";
import { FOLDERS_KEY, fieldParts, folderPath, meta, normalizeFields, normalizeNote, normalizeTags, visibleFolders } from "../assets/asset-catalog";
import type { AssetRecord } from "../assets/asset-library";
import { MAX_IMPORT_BYTES, storedStub } from "../assets/asset-library";
import type { DeleteMode, DesktopBridge, LibraryOp } from "./desktop-bridge";
import type { DesktopLibrary } from "./desktop-library";
import { DiskFile, WINDOW, hashOf, pipeInto, writeProven } from "./disk-file";
import { externalFolder } from "./external-folder";
import type { HiddenVault } from "./hidden-store";
import { RECOVERED_PREFIX } from "./hidden-store";
import { FILE_MAGIC, SEALED_COPY_RE, SEALED_DIR_RE, SEALED_NAME_RE, chunkDigests, hiddenFileName, isHiddenFile, nameKeys, openName, sameChunks, sealName } from "./hidden-vault";
import type { NameKeys } from "./hidden-vault";
import { sha256Hex } from "../assets/sha256";
import { done, idbGet, req } from "./idb";
import { noteKindOf } from "../notes/note-file";
import { UNFINISHED_FILE, numberedName, splitName } from "../doc/file-names";
import { KIND_FOLDERS, MAX_LIBRARY_DIR, extOfBytes, fileExt, freePath, isFolderOf, isSafeRelativePath, keptFile, keptFits, keptPart, libraryDir, safeBase } from "./workspace-names";
import type { FolderFile, TrashFile } from "./store";
import { EMPTY_CONTENT, ITEM_KEY_RE, contentOf, copyKey } from "../assets/library-match";

export const LIBRARY_JSON = ".canvast/library.json";
export const LIBRARY_JSON_FORMAT = "canvast-library";
/**
 * The library in parts (ADR 0179): `index.json` holds the library folders and names the parts; each part `items-<x>.json` holds the
 * items whose hash starts with `x` (16 parts), so a change rewrites one part, not the whole library, and a sync tool copies only it.
 */
export const LIBRARY_DIR = ".canvast/library";
export const LIBRARY_INDEX = `${LIBRARY_DIR}/index.json`;
export const LIBRARY_PART_FORMAT = "canvast-library-items";
export const partPath = (key: string): string => `${LIBRARY_DIR}/items-${key}.json`;
/** The part an item is in: the first two hex digits of its hash (256 parts; version 2 of the index had 16, by one digit, still read). */
export const partKey = (hash: string, split = 2): string => hash.slice(0, split);
export const PART_KEY_RE = /^[0-9a-f]{1,3}$/;
/** The library's meta of how many characters of a hash name a part (see `Library.split`), as the index says it (`split`). */
export const PART_SPLIT = "partSplit";
/** This device's record of what it last wrote or read of each part, kept per part (meta `libraryPart:<key>`): one save writes only its parts'. */
const PART_STATE = "libraryPart:";
/** Up to this many items, `library.json` (the single file of earlier versions) is still written, so an older app keeps working on the workspace. */
export const COMPAT_MAX_ITEMS = 10_000;
/** The limit in use (tests lower it, so a small library takes the path of a big one: only what changed is written). */
export const libraryTesting = { compatMax: COMPAT_MAX_ITEMS };
/** How long a sealed file with no entry waits before it is taken back as a hidden item (its entry may still be on its way); tests shorten it. */
export const HIDDEN_ORPHAN_WAIT = { ms: 30_000 };
/** Hidden items (hashes) and folders (`folder:<id>`) blanked in this device's cache while locked (app storage `meta`). */
const BLANK_KEY = "hiddenBlanked";
/** The hidden items (hashes) and folders (`folder:<id>`) the sealed index held when it was last written or read here: only those may be blanked
 * (their details come back from it). */
const INDEXED_KEY = "hiddenIndexed";
/** The sealed index (`hidden.json`'s text, encrypted) as it was when items were last blanked here: should the file be lost, they come back from it. */
const KEPT_INDEX_KEY = "hiddenKeptIndex";
/** Sealed files a backup put into `.hidden/`, taken in without that wait (app storage `meta`). */
const NO_WAIT_KEY = "hiddenNoWait";

/** One library item as `library.json` keeps it. */
export interface LibraryItem {
  hash: string;
  /** Its file in the workspace folder; null while the original is not stored as one. */
  file: string | null;
  name: string;
  type: string;
  size: number;
  pixelW: number;
  pixelH: number;
  importedAt: number;
  card?: true;
  duration?: number;
  frames?: number;
  tags: string[];
  favorite: boolean;
  hidden?: true;
  folderId: string | null;
  note: string;
  fields: AssetField[];
  thumb?: string;
  viewer?: string;
  state: "active" | "deleted";
}

export interface LibraryJson {
  format: typeof LIBRARY_JSON_FORMAT;
  version: 1;
  folders: AssetFolder[];
  items: LibraryItem[];
}

/** `.canvast/library/index.json`. */
export interface LibraryIndex {
  /** Characters of an item's hash that name its part (version 4): 1 or 3; 2 when absent. */
  split?: 1 | 2 | 3;
  format: typeof LIBRARY_JSON_FORMAT;
  /** 3: 256 parts by two hex digits (0.50.56); 2: 16 by one (still read). An older app reads neither of 3's, and never erases for it. */
  version: 2 | 3 | 4;
  folders: AssetFolder[];
  /** The parts there are (`0` … `f`): a part not named has no items. */
  parts: string[];
}

/** What this device last wrote or read of the library's folders, as JSON (the library's meta "libraryMirror"; each item's is its seen mark). */
interface LibraryState {
  folders: string;
  /** The library folders' places this device has seen on disk: one of them gone was deleted there, and is not made again. Kept per device. */
  dirs?: string[];
  /**
   * The library folders whose name was seen on disk as it is written though a system forbids some of its characters (`My Art: 2024?`), by id:
   * renamed in the app and back again (an undo), the folder takes that name again, never the one with dashes made for a new folder.
   */
  spelled?: Record<string, string>;
}
const STATE_KEY = "libraryMirror";
/** The library file being moved (meta "libraryMoving"), so a move cut short is finished at start-up. */
interface Moving {
  hash: string;
  from: string;
  to: string;
}
const MOVING_KEY = "libraryMoving";
/** Where a deleted file goes in `.trash/`, by what it was. */
const TRASH_SHOWN = ".trash/library";
const TRASH_SEALED = ".trash/.hidden";
const HASH_RE = ITEM_KEY_RE; // (an item: its content's hash, or a copy of it elsewhere, `<hash>~<n>`)

/** What a write of the library works from. */
interface LibraryRead {
  entries: CatalogEntry[];
  recs: Map<string, AssetRecord>;
  /** Seen marks (of the hidden items whose files are sealed: one changed here since is sealed again). */
  seen: Map<string, string>;
  folders: AssetFolder[];
}
/** A file worth looking at: not hidden, not a file being written (the app's own temporary files, a sync tool's or a browser's partial ones). */
/**
 * The name an item takes from its file, null when it has it already: the library lists a file as it is named on disk, one to one (its tidy
 * name with Keep file names off, a "-2" when two had one name), so what is shown is what is found and what another app sees. A hidden item
 * keeps its own: its file's name on disk is sealed.
 */
export function nameOnDisk(entry: CatalogEntry, file: string): string | null {
  if (isHiddenFile(file) || meta(entry).hidden) return null;
  const base = file.slice(file.lastIndexOf("/") + 1);
  return base && base !== entry.name ? base : null;
}

/** How long a changed file's size must stay still before it is taken (a program may still be saving it). */
const SETTLE_MS = 1500;
/** How many files changed outside the app are taken as new versions at a time. */
const FOLLOW_LOT = 20;

const usable = (path: string): boolean => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  // (nothing in a dot-folder either: another app's own, as Obsidian's .obsidian/, is never taken into the library)
  return !path.split("/").some((part) => part.startsWith(".")) && !UNFINISHED_FILE.test(name) && !/^(thumbs\.db|desktop\.ini)$/i.test(name);
};
const parentOf = (path: string): string => path.slice(0, path.lastIndexOf("/"));
/** A file's own extension (`library/images/x.png` → `png`), or "" when it has none. */
const extOfPath = (path: string): string => /\.([a-z0-9]{1,8})$/.exec(path.slice(path.lastIndexOf("/") + 1))?.[1] ?? "";

/** The item for an entry and its stored original (a stub names its file). Always the same key order, so two compare as text. */
export function itemOf(e: CatalogEntry, rec: AssetRecord | undefined): LibraryItem {
  const m = meta(e);
  return {
    hash: e.hash,
    file: rec?.ext && rec.file ? rec.file : null,
    name: e.name,
    type: e.type,
    size: e.size,
    pixelW: e.pixelW,
    pixelH: e.pixelH,
    importedAt: e.importedAt,
    ...(e.card ? { card: true as const } : {}),
    ...(rec?.duration !== undefined ? { duration: rec.duration } : {}),
    ...(rec?.frames !== undefined ? { frames: rec.frames } : {}),
    tags: m.tags,
    favorite: m.favorite,
    ...(m.hidden ? { hidden: true as const } : {}),
    folderId: m.folderIds[0] ?? null,
    note: m.note,
    fields: m.fields,
    ...(m.thumb ? { thumb: m.thumb } : {}),
    ...(e.viewer ? { viewer: e.viewer } : {}),
    state: e.state,
  };
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** An item read from the file, checked and in the stored form (the same as `itemOf` would give), or null when it is damaged. */
export function readItem(a: unknown): LibraryItem | null {
  if (!a || typeof a !== "object") return null;
  const r = a as Record<string, unknown>;
  if (typeof r.hash !== "string" || !HASH_RE.test(r.hash) || typeof r.name !== "string" || !r.name || typeof r.type !== "string" || !num(r.size) || !num(r.pixelW) || !num(r.pixelH)) return null;
  const file = typeof r.file === "string" && ((isSafeRelativePath(r.file) && r.file.startsWith("library/")) || isHiddenFile(r.file)) ? r.file : null;
  const fields = Array.isArray(r.fields) ? (r.fields as unknown[]).filter((f): f is AssetField => !!f && typeof (f as AssetField).key === "string" && typeof (f as AssetField).value === "string").map(fieldParts) : [];
  try {
    return {
      hash: r.hash,
      file,
      name: r.name,
      type: r.type,
      size: r.size,
      pixelW: r.pixelW,
      pixelH: r.pixelH,
      importedAt: num(r.importedAt) ? r.importedAt : 0,
      ...(r.card === true ? { card: true as const } : {}),
      ...(num(r.duration) ? { duration: r.duration } : {}),
      ...(num(r.frames) ? { frames: r.frames } : {}),
      tags: normalizeTags(Array.isArray(r.tags) ? (r.tags as unknown[]).filter((t): t is string => typeof t === "string") : []),
      favorite: r.favorite === true,
      ...(r.hidden === true ? { hidden: true as const } : {}),
      folderId: typeof r.folderId === "string" ? r.folderId : null,
      note: normalizeNote(typeof r.note === "string" ? r.note : ""),
      fields: normalizeFields(fields),
      ...(typeof r.thumb === "string" && HASH_RE.test(r.thumb) ? { thumb: r.thumb } : {}),
      ...(typeof r.viewer === "string" && r.viewer ? { viewer: r.viewer } : {}),
      state: r.state === "deleted" ? "deleted" : "active",
    };
  } catch {
    return null; // (too many tags, a note too long…)
  }
}

/** The library folders read from the file: well-formed ones only, a parent that is not there made none. */
export function readFolders(a: unknown): AssetFolder[] {
  if (!Array.isArray(a)) return [];
  const out = (a as unknown[]).filter((f): f is AssetFolder => !!f && typeof (f as AssetFolder).id === "string" && typeof (f as AssetFolder).name === "string" && !!(f as AssetFolder).name.trim());
  const ids = new Set(out.map((f) => f.id));
  return out.map((f) => ({ id: f.id, name: f.name, parentId: typeof f.parentId === "string" && ids.has(f.parentId) && f.parentId !== f.id ? f.parentId : null, ...(f.hidden === true ? { hidden: true as const } : {}) }));
}

/** Folders in one order (by id), so two lists compare as text whatever order each was written in. */
function canonFolders(folders: readonly AssetFolder[]): string {
  return JSON.stringify([...folders].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)));
}

/** The entry an item from the file makes (what this device had of it, `prev`, gives only its deletion time). */
/** The record of an item whose file is in the folder (`ext`), as the folder's item says it. */
export function recStubOf(it: LibraryItem & { file: string }, name = it.name): AssetRecord {
  return { hash: it.hash, type: it.type, size: it.size, name, pixelW: it.pixelW, pixelH: it.pixelH, importedAt: it.importedAt, ...(it.card ? { card: true } : {}), ...(it.duration !== undefined ? { duration: it.duration } : {}), ...(it.frames !== undefined ? { frames: it.frames } : {}), ext: 1, file: it.file } as unknown as AssetRecord;
}

export function entryOf(it: LibraryItem, prev: CatalogEntry | undefined): CatalogEntry {
  return {
    hash: it.hash,
    name: it.name,
    type: it.type,
    size: it.size,
    pixelW: it.pixelW,
    pixelH: it.pixelH,
    importedAt: it.importedAt,
    ...(it.card ? { card: true } : {}),
    state: it.state,
    deletedAt: it.state === "deleted" ? (prev?.deletedAt ?? Date.now()) : null,
    tags: it.tags,
    favorite: it.favorite,
    ...(it.hidden ? { hidden: true } : {}),
    folderIds: it.folderId ? [it.folderId] : [],
    ...(it.note ? { note: it.note } : {}),
    ...(it.fields.length ? { fields: it.fields } : {}),
    ...(it.thumb ? { thumb: it.thumb } : {}),
    ...(it.viewer ? { viewer: it.viewer } : {}),
  };
}

/** A part's text: one item per line, as in `library.json`. */
export function libraryPartText(items: readonly LibraryItem[]): string {
  return `{"format":"${LIBRARY_PART_FORMAT}","version":2,\n"items":[${items.length ? "\n" : ""}${items.map(leanLine).join(",\n")}${items.length ? "\n" : ""}]}\n`;
}

/**
 * An item's line, without the values that only say "nothing" (no tags, not a favourite, in no folder, no note, no fields, not deleted):
 * about a quarter shorter, and read back the same (`readItem` gives each its empty value).
 */
export function leanLine(i: LibraryItem): string {
  const { tags, favorite, folderId, note, fields, state, ...rest } = i;
  return JSON.stringify({ ...rest, ...(tags.length ? { tags } : {}), ...(favorite ? { favorite } : {}), ...(folderId ? { folderId } : {}), ...(note ? { note } : {}), ...(fields.length ? { fields } : {}), ...(state !== "active" ? { state } : {}) });
}

/** `library.json`'s text: one item per line, so a sync tool or a diff shows what changed. */
export function libraryJsonText(folders: readonly AssetFolder[], items: readonly LibraryItem[], copy = false): string {
  return `{"format":"${LIBRARY_JSON_FORMAT}","version":1,${copy ? `"copyOf":"${LIBRARY_DIR}",` : ""}\n"folders":${JSON.stringify(folders)},\n"items":[${items.length ? "\n" : ""}${items.map((i) => JSON.stringify(i)).join(",\n")}${items.length ? "\n" : ""}]}\n`;
}

/**
 * An item changed on two devices before they synced (B94): `base` as both last had it, `mine` this device's, `theirs` the other's. Each
 * part follows whoever changed it: tags and fields are combined (one added on either side is there, one taken out on either side is
 * gone), a name, folder, note, favourite or thumbnail changed on one side only is that side's; changed on both to different values,
 * this device's stays. What only says where the file is (its file, size and kind) is the other side's when only it changed.
 */
export function mergeItems(base: LibraryItem, mine: LibraryItem, theirs: LibraryItem): LibraryItem {
  const pick = <T>(b: T, m: T, t: T): T => (JSON.stringify(m) === JSON.stringify(b) ? t : m);
  const low = (xs: readonly string[]): Set<string> => new Set(xs.map((x) => x.toLowerCase()));
  const [bt, mt, tt] = [low(base.tags), low(mine.tags), low(theirs.tags)];
  const tags = [...mine.tags.filter((x) => bt.has(x.toLowerCase()) ? tt.has(x.toLowerCase()) : true), ...theirs.tags.filter((x) => !bt.has(x.toLowerCase()) && !mt.has(x.toLowerCase()))];
  const byKey = (fs: readonly AssetField[]): Map<string, AssetField> => new Map(fs.map((f) => [f.key, f]));
  const [bf, mf, tf] = [byKey(base.fields), byKey(mine.fields), byKey(theirs.fields)];
  const fields: AssetField[] = [];
  for (const key of new Set([...mf.keys(), ...tf.keys(), ...bf.keys()])) {
    const f = pick(bf.get(key), mf.get(key), tf.get(key));
    if (f) fields.push(f);
  }
  const out: LibraryItem = {
    ...mine,
    name: pick(base.name, mine.name, theirs.name),
    folderId: pick(base.folderId, mine.folderId, theirs.folderId),
    note: pick(base.note, mine.note, theirs.note),
    favorite: pick(base.favorite, mine.favorite, theirs.favorite),
    tags,
    fields,
  };
  const thumb = pick(base.thumb, mine.thumb, theirs.thumb);
  if (thumb === undefined) delete out.thumb;
  else out.thumb = thumb;
  const viewer = pick(base.viewer, mine.viewer, theirs.viewer);
  if (viewer === undefined) delete out.viewer;
  else out.viewer = viewer;
  if (JSON.stringify([mine.file, mine.size, mine.type]) === JSON.stringify([base.file, base.size, base.type])) Object.assign(out, { file: theirs.file, size: theirs.size, type: theirs.type, pixelW: theirs.pixelW, pixelH: theirs.pixelH });
  return out;
}

/**
 * What this device last knew of an item of `library.json`: a short fingerprint of its line (FNV-1a), not the line itself, so the record
 * kept of a big library stays small (it is written with each change).
 */
export function seen(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
  }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

/** How many files only the app's storage holds are written into the folder at once. */
const PARALLEL_WRITES = 6;
/** How many of those files are written before the disk is asked, once, to store them (and the app's copies are let go). */
const SYNC_BATCH = 100;
/** A file written for an item only the app's storage held, before the app lets go of its copy. */
interface Written {
  hash: string;
  file: string;
  size: number;
}

export class LibraryMirror {
  /** The library folders as this device last wrote or read them (kept in the library's meta, "libraryMirror"). */
  private state: LibraryState = { folders: "" };
  /** The library folders' places on disk as last written (to remove the ones a rename or delete emptied). */
  private dirs = new Set<string>();
  /** `library.json` as last written or read (another text there was written by an older app); "-" when the library is too big for it. */
  private lastText = "";
  private lastIndex = "";
  private lastFolders = "[]";
  private failing = false;
  /** Why the last write left files out. */
  lastFailed: readonly string[] = [];
  /** Imports files found in `library/` that no item has (set by the app through `Storage.folderImports`). */
  importFiles: ((files: FolderFile[]) => Promise<void>) | null = null;
  /** Told how many of the files found outside have been looked at. */
  onLooking: ((done: number, total: number) => void) | null = null;
  /** Told when an item could not be moved or written, in plain words. */
  /** An item took its file's name (see `nameFollowsFile`): the lists are drawn again. */
  onNamesChanged: (() => void) | null = null;
  private namesTimer: ReturnType<typeof setTimeout> | null = null;
  onNotice: ((text: string) => void) | null = null;
  /** Told how far a write of files is (files written or moved of all it has to), after each one; `total` 0 when it ended. */
  onProgress: ((done: number, total: number, encrypting?: boolean | "placing") => void) | null = null;

  constructor(
    private readonly db: IDBDatabase,
    private readonly lib: DesktopLibrary,
    private readonly bridge: DesktopBridge,
    private readonly vault: HiddenVault,
    private readonly deleteTo: () => DeleteMode = () => "trash",
  ) {}

  /** An original's record: in the library, or (bytes an import has not written out yet) in the page's storage. */
  private async recOf(hash: string): Promise<AssetRecord | undefined> {
    return (await this.lib.rec(hash)) ?? (await idbGet<AssetRecord>(this.db, "assets", hash).catch(() => undefined));
  }
  private async metaOf<T>(key: string): Promise<T | undefined> {
    return ((await this.lib.calls.meta(key)) as T | null) ?? undefined;
  }
  private setMeta(key: string, v: unknown): Promise<void> {
    return this.lib.apply([{ t: "meta", k: key, v }]);
  }

  /** At start-up: what another device changed in the library's files is taken (new items, names, tags, folders, where each file is). */
  async start(): Promise<void> {
    const kept = await this.metaOf<LibraryState>(STATE_KEY);
    this.state = { folders: kept?.folders ?? "", ...(kept?.dirs ? { dirs: kept.dirs } : {}), ...(kept?.spelled ? { spelled: kept.spelled } : {}) };
    await this.finishMove();
    await this.reread();
  }

  /**
   * Read the library's files, and the hidden items' index when the hidden items are open, and take what changed. Also when the
   * hidden items are opened: what another device hid or changed among them is known only then.
   */
  async reread(): Promise<boolean> {
    const took = await this.rereadMain();
    return (await this.mergeCopies()) || took;
  }

  /**
   * Copies a sync tool made of the library's files (`items-3 (1).json`, `index (1).json`, `library (1).json`: two devices wrote one at
   * once and the tool kept both): the items and library folders in them this device has never known are taken (added on the other
   * device); what it knew and the kept file no longer has was deleted there, and is not brought back. The copy then goes where deleted
   * files go: what it added is in the library, written with the next save. One that does not read (still arriving) waits. Whether
   * anything was taken.
   */
  private async mergeCopies(): Promise<boolean> {
    const copies = [
      // (a part's own name is `items-<1 or 2 hex digits>.json`; a copy has more before `.json`: `items-3a (1).json`)
      ...(await this.bridge.list(LIBRARY_DIR)).filter((n) => /^(items-[0-9a-f]{1,2}|index)[^/]+\.json$/i.test(n) && !/^items-[0-9a-f]{1,2}\.json$/.test(n)).map((n) => `${LIBRARY_DIR}/${n}`),
      ...(await this.bridge.list(".canvast")).filter((n) => /^library[^/]+\.json$/i.test(n) && n !== "library.json").map((n) => `.canvast/${n}`),
    ].filter((p) => !p.includes(".tmp-"));
    if (!copies.length) return false;
    const knownFolders = new Set((JSON.parse(this.state.folders || "[]") as AssetFolder[]).map((f) => f.id));
    const items = new Map<string, LibraryItem>();
    const folders = new Map<string, AssetFolder>();
    const read: string[] = [];
    for (const path of copies) {
      const bytes = await this.bridge.read(path);
      let raw: { items?: unknown; folders?: unknown } | null;
      try {
        raw = bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as { items?: unknown; folders?: unknown }) : null;
      } catch {
        raw = null;
      }
      if (!raw || typeof raw !== "object") continue;
      for (const i of Array.isArray(raw.items) ? raw.items.map(readItem) : []) if (i && !isHiddenFile(i.file)) items.set(i.hash, i);
      for (const f of readFolders(raw.folders)) if (!knownFolders.has(f.id)) folders.set(f.id, f);
      read.push(path);
    }
    // (the items this device has never known: it last saw none of them; the others are combined with this device's where both changed them)
    const known: LibraryItem[] = [];
    for (const h of (await this.lib.rows([...items.keys()])).seen.keys()) (known.push(items.get(h)!), items.delete(h));
    if (known.length && (await this.lib.serial(() => this.lib.calls.sync([], [], false, false, known))).took) this.copiesMerged = true;
    let took = false;
    if (folders.size) {
      took = await this.lib.serial(async () => {
        const local = await this.lib.folders();
        const ids = new Set(local.map((f) => f.id));
        const add = [...folders.values()].filter((f) => !ids.has(f.id));
        if (add.length) await this.setMeta(FOLDERS_KEY, [...local, ...add]);
        return add.length > 0;
      });
    }
    if (items.size && (await this.lib.serial(() => this.lib.calls.sync([], [...items.values()], false))).took) took = true;
    for (const path of read) await this.bridge.remove(path, this.deleteTo());
    if (this.copiesMerged) (this.copiesMerged = false, (took = true));
    return took;
  }
  private copiesMerged = false;

  private async rereadMain(): Promise<boolean> {
    const vault = await this.vault.state();
    // (An index this key does not open, damaged or of another key, is not whole: the hidden items here stay as they are.)
    let hiddenWhole = true;
    // The hidden folders: from the sealed list while the key is open; while locked, this device's own (as they were).
    let hiddenFolders: unknown[] = vault === "open" ? [] : (await this.lib.folders().catch(() => [])).filter((f) => f.hidden);
    const hiddenItems = async (): Promise<LibraryItem[]> => {
      if (vault !== "open") return [];
      const read = await this.vault.readIndex().catch(() => null);
      if (!read?.whole) hiddenWhole = false;
      hiddenFolders = read?.whole ? read.folders : (await this.lib.folders().catch(() => [])).filter((f) => f.hidden);
      const items = (read?.items ?? []).map(readItem).filter((i): i is LibraryItem => i !== null);
      if (read?.whole) {
        const held = readFolders(hiddenFolders);
        await this.refill(items, held);
        await this.setMeta(INDEXED_KEY, [...items.map((i) => i.hash), ...held.map((f) => `folder:${f.id}`)]);
      } else if (await this.anyBlank()) {
        // (the index lost or of another key, the details blank here: from the copy of it kept then)
        const text = await this.metaOf<string>(KEPT_INDEX_KEY);
        const kept = text ? await this.vault.openKept(text) : null;
        if (kept) {
          const back = readFolders(kept.folders);
          await this.refill(kept.items.map(readItem).filter((i): i is LibraryItem => i !== null), back);
          hiddenFolders = (await this.lib.folders()).filter((f) => f.hidden);
        }
      }
      return items;
    };
    const withHidden = (raw: unknown): AssetFolder[] => readFolders([...(Array.isArray(raw) ? raw : []), ...hiddenFolders]);
    let took = false;
    // The library in parts: read in the main process, only the parts whose text changed.
    const indexBytes = await this.bridge.read(LIBRARY_INDEX);
    let index: Partial<LibraryIndex> | null = null;
    try {
      index = indexBytes ? (JSON.parse(new TextDecoder().decode(indexBytes)) as Partial<LibraryIndex>) : null;
    } catch {
      index = null; // damaged: written again from the app's storage
    }
    const hasParts = !!index && index.format === LIBRARY_JSON_FORMAT && (index.version === 2 || index.version === 3 || index.version === 4) && Array.isArray(index.parts);
    // How the workspace splits its library into parts (Settings > Storage): every device writes it the same way.
    if (hasParts) {
      const split = index!.version === 4 && (index!.split === 1 || index!.split === 3) ? index!.split : 2;
      if (((await this.lib.calls.meta(PART_SPLIT)) ?? 2) !== split) await this.lib.serial(() => this.lib.apply([{ t: "meta", k: PART_SPLIT, v: split }]));
    }
    // The index or a part it lists not there (`.canvast/library/` deleted, whole or in part): never read as items erased; this device's
    // copy writes them all back with the next write.
    if (!index && (await this.lib.entries("active")).length) this.partsMissing = true;
    if (index && hasParts) {
      const keys = index.parts!.filter((k): k is string => typeof k === "string" && PART_KEY_RE.test(k));
      const hidden = await hiddenItems();
      // (While the hidden items are locked, an item missing from the library may have been hidden elsewhere, not erased.)
      const r = await this.lib.serial(() => this.lib.calls.sync(keys, hidden, hiddenWhole && vault !== "locked"));
      took = r.took;
      if (!r.whole) this.partsMissing = true;
      if (await this.adoptFolders(withHidden(index.folders))) took = true;
    }
    // `library.json`: read when it is the only form (a workspace of an earlier version), or when an older app changed it since.
    const bytes = await this.bridge.read(LIBRARY_JSON);
    const text = bytes ? new TextDecoder().decode(bytes) : null;
    if (text === null && hasParts) this.lastText = "-"; // (a library too big for it: written in parts only)
    if (text === null || text === this.lastText) return took;
    let raw: Partial<LibraryJson>;
    try {
      raw = JSON.parse(text) as Partial<LibraryJson>;
    } catch {
      return took; // damaged: written again from the app's storage
    }
    this.lastText = text;
    if (raw.format !== LIBRARY_JSON_FORMAT || !Array.isArray(raw.items)) return took;
    // The copy this version keeps for older apps says so: with the parts there it is never read (a copy a sync tool brings after the
    // parts would be older than them). One without the mark was written by an older app: what it changed is taken.
    if (hasParts && (raw as { copyOf?: unknown }).copyOf === LIBRARY_DIR) return took;
    const items = raw.items.map(readItem).filter((i): i is LibraryItem => i !== null);
    items.push(...(await hiddenItems()));
    const r = await this.lib.serial(() => this.lib.calls.sync([], items, hiddenWhole && vault !== "locked", true));
    return (await this.adoptFolders(withHidden(raw.folders))) || r.took || took;
  }

  /** The library folders of the files, taken when they changed there; when they changed here too, this device's and the ones added there. */
  private adoptFolders(folders: AssetFolder[]): Promise<boolean> {
    return this.lib.serial(async () => {
      const fileFolders = canonFolders(folders);
      if (fileFolders === (this.state.folders || "[]")) return false;
      const localFolders = await this.lib.folders();
      const localChanged = canonFolders(localFolders) !== (this.state.folders || "[]");
      const knownIds = new Set((JSON.parse(this.state.folders || "[]") as AssetFolder[]).map((f) => f.id));
      const localIds = new Set(localFolders.map((f) => f.id));
      this.state.folders = fileFolders;
      await this.lib.apply([
        { t: "meta", k: FOLDERS_KEY, v: localChanged ? [...localFolders, ...folders.filter((f) => !localIds.has(f.id) && !knownIds.has(f.id))] : folders },
        { t: "meta", k: STATE_KEY, v: this.state },
      ]);
      return true;
    });
  }

  /**
   * Hidden items' names, tags, notes and fields (and hidden folders' names) out of this device's cache while the key is locked
   * (Settings > Privacy, ADR 0177): those of sealed items are blanked, as the sealed index holds them, and listed; opening the key fills
   * them in again from it (`refill`) before anything else. While any is blank the index is never written, so a blank never reaches it.
   */
  async blankHidden(): Promise<void> {
    // (the sealed index lost: what this device holds is all there is of their details)
    const sealedIndex = await this.vault.keyText();
    if (!sealedIndex || !(JSON.parse(sealedIndex) as { index?: string }).index) return;
    return this.lib.serial(async () => {
      const blanked = new Set((await this.metaOf<string[]>(BLANK_KEY)) ?? []);
      // (only what the sealed index holds: one sealed after its last write, the key locked or the app stopped before the next, has its
      // details nowhere else, and blanked it lost them for good: an import of many hidden items, sealing a while after it)
      const indexed = new Set((await this.metaOf<string[]>(INDEXED_KEY)) ?? []);
      const hidden = (await this.lib.entries("hidden")).filter((e) => !blanked.has(e.hash) && indexed.has(e.hash));
      const { recs } = await this.lib.rows(hidden.map((e) => e.hash));
      const ops: LibraryOp[] = [];
      for (const e of hidden) {
        const rec = recs.get(e.hash);
        if (!rec?.ext || !isHiddenFile(rec.file)) continue; // (not sealed yet: not in the sealed index either)
        const { note: _n, fields: _f, ...rest } = e;
        ops.push({ t: "entry", hash: e.hash, v: { ...rest, name: `Hidden item${fileExt(e.name, e.type) ? `.${fileExt(e.name, e.type)}` : ""}`, tags: [] } satisfies CatalogEntry });
        blanked.add(e.hash);
      }
      const folders = await this.lib.folders();
      // (a folder hidden while the key was locked is not in the sealed index yet: its name is nowhere else)
      const shown = new Set(visibleFolders(folders).map((f) => f.id));
      const blankFolders = folders.map((f) => (!shown.has(f.id) && indexed.has(`folder:${f.id}`) && !blanked.has(`folder:${f.id}`) ? (blanked.add(`folder:${f.id}`), { ...f, name: "Hidden folder" }) : f));
      ops.push({ t: "meta", k: FOLDERS_KEY, v: blankFolders }, { t: "meta", k: BLANK_KEY, v: [...blanked] }, { t: "meta", k: KEPT_INDEX_KEY, v: sealedIndex });
      await this.lib.apply(ops);
    });
  }

  /** Fill blanked hidden items and folders in again from the sealed index (`items`, `folders`): theirs, whatever this device holds. */
  private refill(items: readonly LibraryItem[], folders: readonly AssetFolder[]): Promise<void> {
    return this.lib.serial(async () => {
      const blanked = (await this.metaOf<string[]>(BLANK_KEY)) ?? [];
      if (!blanked.length) return;
      const left = new Set(blanked);
      const { entries } = await this.lib.rows(items.filter((it) => left.has(it.hash)).map((it) => it.hash));
      const ops: LibraryOp[] = [];
      for (const it of items) {
        if (!left.has(it.hash)) continue;
        const e = entries.get(it.hash);
        if (e) ops.push({ t: "entry", hash: it.hash, v: { ...entryOf(it, e), state: e.state, deletedAt: e.deletedAt } });
        left.delete(it.hash);
      }
      const byId = new Map(folders.map((f) => [f.id, f]));
      const mine = await this.lib.folders();
      ops.push({ t: "meta", k: FOLDERS_KEY, v: mine.map((f) => (left.has(`folder:${f.id}`) && byId.has(f.id) ? (left.delete(`folder:${f.id}`), { ...f, name: byId.get(f.id)!.name }) : f)) });
      // (one no longer in the index was shown or erased elsewhere meanwhile: it is not blank any more, it is taken from the files as any)
      ops.push({ t: "meta", k: BLANK_KEY, v: [] });
      await this.lib.apply(ops);
    });
  }

  /**
   * What start-up has to write: a small library (with `library.json`) or one whose folders changed here, all of it; a big one, only the
   * items changed here since they were last written (a stop before the write), or nothing.
   */
  async pendingWrite(): Promise<true | Set<string> | false> {
    if (this.partsMissing) return true;
    if (this.lastText !== "-" || canonFolders(await this.lib.folders()) !== (this.state.folders || "[]")) return true;
    const p = await this.lib.calls.pending();
    return p.length > 50_000 ? true : p.length ? new Set(p) : false;
  }

  /** Whether any hidden item or folder is blank here (its names only in the sealed index). */
  private async anyBlank(): Promise<boolean> {
    return ((await this.metaOf<string[]>(BLANK_KEY).catch(() => undefined)) ?? []).length > 0;
  }

  /**
   * Put each original where its folder and name say, write the ones only the app's storage holds, then `library.json`.
   * False when a file could not be moved or written (it is tried again with the next change).
   */
  async write(only?: ReadonlySet<string>): Promise<boolean> {
    await this.finishMove();
    await this.dropFoldersDeletedOutside();
    // Some items changed, in a library too big for `library.json`: only they are read, placed and written (with their parts).
    const some = only && this.lastText === "-" ? only : undefined;
    // (what changed since the last write, before this one marks it written: the hidden ones among them may need a new place)
    const changedNow = new Set([...(await this.lib.calls.pending()), ...(only ?? [])]);
    const read = some ? await this.readSome(some) : await this.read();
    const { entries, recs, folders } = read;
    const folderOk = new Set(folders.map((f) => f.id));
    // (the library folders changed here since the last write: a rename or a move of one moves the files in it)
    const foldersChanged = canonFolders(folders) !== (this.state.folders || "[]");
    // Places kept: every file of an item that is not moved (deleted items stay where they are until they are erased).
    const taken = new Set<string>();
    let moves: Array<{ hash: string; from: string | null; dir: string; base: string; ext: string }> = [];
    const active = entries.filter((e) => e.state === "active").sort((a, b) => a.importedAt - b.importedAt || (a.hash < b.hash ? -1 : 1));
    const activeHashes = new Set(active.map((e) => e.hash));
    for (const r of recs.values()) if (r.ext && r.file && !activeHashes.has(r.hash)) taken.add(r.file.toLowerCase());
    const toSeal: string[] = [];
    /** Items whose file fits and is named otherwise: they take its name, in one write after the loop. */
    const toName: Array<{ hash: string; file: string }> = [];
    // A library folder's place on disk: as it is there, written either way; a new one as its name is written.
    const seenDirs = new Map<string, string>();
    const byId = new Map(folders.map((f) => [f.id, f]));
    /** A library folder's ids from the top down, with their names. */
    const chain = (id: string): AssetFolder[] => {
      const out: AssetFolder[] = [];
      for (let f = byId.get(id); f && out.length < 64; f = f.parentId ? byId.get(f.parentId) : undefined) out.unshift(f);
      return out;
    };
    const spelled = { ...(this.state.spelled ?? {}) };
    const diskDir = async (id: string, named: string): Promise<string> => {
      const parts = chain(id);
      if (!parts.length || named.length > MAX_LIBRARY_DIR || !named.startsWith(`library/${safeBase(parts[0]!.name)}`)) return named; // (too deep: under its kind)
      let cur = "library";
      for (const f of parts) {
        const part = f.name;
        const key = `${cur}\n${part}`;
        let next = seenDirs.get(key);
        if (next === undefined) {
          // (the folder as it is spelled on disk first: one named `Art: 2024?` outside the app is that folder, never a new `Art- 2024-` beside it;
          // gone and named so again (a rename undone), it is made under that name again)
          const raw = `${cur}/${part}`;
          const kept = `${cur}/${keptPart(part)}`;
          const safe = `${cur}/${safeBase(part)}`;
          const rawOk = raw !== kept && isSafeRelativePath(raw);
          if (rawOk && (await this.bridge.folderExists(raw))) (next = raw), (spelled[f.id] = part);
          else next = (await this.bridge.exists(kept)) || !(await this.bridge.exists(safe)) ? (rawOk && spelled[f.id] === part && !(await this.bridge.exists(kept)) ? raw : kept) : safe;
          seenDirs.set(key, next);
        }
        cur = next;
      }
      return cur;
    };
    for (const e of active) {
      const rec = recs.get(e.hash);
      if (!rec || (rec.ext && !rec.file)) continue; // no original stored (or a file named by its hash, from the browser's library folder)
      // Hidden: sealed into `.hidden/` (when the key is open); shown again: opened back into its place (the same).
      const sealed = rec.ext === 1 && isHiddenFile(rec.file);
      if (meta(e).hidden) {
        if (!sealed) toSeal.push(e.hash);
        continue;
      }
      if (sealed && !this.vault.dataKey) continue;
      const id = meta(e).folderIds[0];
      const names = id && folderOk.has(id) ? folderPath(folders, id) : [];
      const named = libraryDir(names, e.type, e.name); // (in no library folder, or one too deep: its kind's folder)
      // Its place: its library folder as that folder is spelled on disk (a new one as its name is written), else its kind's folder or the top of
      // `library/`. Its name as the item's is written: only what a system forbids is replaced (a hidden item shown again goes back there too).
      const kept = keptFile(e.name, rec.file && !sealed ? extOfPath(rec.file) : "", e.type);
      const places = names.length ? [await diskDir(id!, named), named] : [named, "library"];
      // (a folder on disk read as this library folder under another spelling is its place too: nothing moves for how a folder is spelled)
      if (!sealed && rec.file && isFolderOf(parentOf(rec.file), names) && !places.includes(parentOf(rec.file))) places.push(parentOf(rec.file));
      const dir = rec.file && places.includes(parentOf(rec.file)) ? parentOf(rec.file) : places[0]!;
      // (a file named exactly as its item, in its place, fits whatever characters it holds: `what?.png`, made outside the app on a system that
      // allows them, is never renamed `what-.png`)
      const exact = !sealed && !!rec.file && places.includes(parentOf(rec.file)) && rec.file.slice(rec.file.lastIndexOf("/") + 1).normalize("NFC") === e.name.normalize("NFC");
      const fits = !sealed && !!rec.file && (exact || keptFits(rec.file, places, e.name, e.type));
      // A file already in the workspace folder moves only for what was done to its item in the app since the last write (renamed, filed in another
      // folder, a library folder renamed or moved), or such a move that failed and is tried again: never by a rule of its own (owner, 2026-12-21:
      // an empty WIP.txt added beside pictures was moved to a lowercase copy of their folder; the tidy names and sorting that did such moves were
      // removed, B126 to B128).
      const asked = (changedNow.has(e.hash) && !this.unfiledOutside.has(e.hash)) || foldersChanged || this.unplaced.has(e.hash);
      if (!fits && rec.ext === 1 && rec.file && !sealed && !asked) {
        taken.add(rec.file.toLowerCase());
        // (the file is the truth: in its place under another name, the item takes the file's name, as with a file renamed outside the app)
        if (places.includes(parentOf(rec.file))) toName.push({ hash: e.hash, file: rec.file });
        continue;
      }
      // (a file that fits stays, even when another item's name is the same in other capitals: a missing `WORK IN PROGRESS.txt` once moved a
      // new `work in progress.txt` to `-2`, `-3`… each time it was put back, B146)
      if (fits) {
        taken.add(rec.file!.toLowerCase());
        // (looked at in this name first: a full pass of a big library asks the library nothing for an item that fits)
        if (!sealed && rec.file!.slice(rec.file!.lastIndexOf("/") + 1) !== e.name) toName.push({ hash: e.hash, file: rec.file! });
      } else {
        // (a file named exactly as its item moves under that name: its folder renamed or filed elsewhere renames nothing of the file itself)
        const own = !sealed && rec.file ? rec.file.slice(rec.file.lastIndexOf("/") + 1) : "";
        const same = !!own && own.normalize("NFC") === e.name.normalize("NFC");
        const ownExt = same ? extOfPath(own) : "";
        moves.push({ hash: e.hash, from: rec.ext ? rec.file! : null, dir, base: same ? (ownExt ? own.slice(0, -ownExt.length - 1) : own) : kept.base, ext: same ? ownExt : kept.ext });
      }
    }
    await this.namesFollowFiles(toName);
    // An item whose file is not on disk (missing: deleted or moved outside the app) has nothing to move: it is left as it is, and not counted
    // as a file to write. Its move was tried at every change of the library and failed quietly, and the notice of a long write came back each
    // time (with the same count, a tag added or a 3D view closed). Its file is found again by its content if it comes back.
    const froms = moves.filter((m) => m.from);
    const absent = new Set<string>();
    for (let at = 0; at < froms.length; at += 500) {
      const batch = froms.slice(at, at + 500);
      const sizes = await this.bridge.sizes(batch.map((m) => m.from!));
      batch.forEach((m, k) => void (sizes[k] === null && absent.add(m.hash)));
    }
    if (absent.size) moves = moves.filter((m) => !absent.has(m.hash));
    // A file that moves keeps its old place until it has moved, so no two items ever pass through one name.
    for (const m of moves) if (m.from) taken.add(m.from.toLowerCase());
    const emptied = new Set<string>();
    const failed: string[] = [];
    const total = moves.length + toSeal.length;
    let done = 0;
    const step = (encrypting = false): void => this.onProgress?.(++done, total, encrypting);
    // A move whose name another move still holds waits for it (undo puts two swapped files back exactly); a cycle takes the next free names.
    for (let pending = moves; pending.length; ) {
      const held = new Set(pending.flatMap((m) => (m.from ? [m.from.toLowerCase()] : [])));
      let ready: typeof moves = [];
      const wait: typeof moves = [];
      for (const m of pending) {
        const ideal = await freePath(m.dir, m.base, m.ext, async (p) => !held.has(p.toLowerCase()) && (taken.has(p.toLowerCase()) || externalFolder.claimed(p) || (await this.bridge.exists(p))));
        (held.has(ideal.toLowerCase()) ? wait : ready).push(m);
      }
      if (!ready.length) ready = wait.splice(0);
      // Files only the app's storage holds (a backup's import) are written several at a time: on a spinning disk each one waits for
      // the disk to confirm it, and the waits overlap. Moves stay one after another (one may need a name another frees).
      const writes = ready.filter((m) => !m.from);
      for (const m of ready) {
        if (!m.from) continue;
        await this.place(m, taken, emptied, failed);
        step();
      }
      // In batches: the files are written without waiting for the disk each time, then the disk is asked once to store them all,
      // and only then does the app's storage let go of its copies (one transaction), so stopping half-way loses nothing.
      for (let at = 0; at < writes.length; at += SYNC_BATCH) {
        const batch = writes.slice(at, at + SYNC_BATCH);
        const written: Written[] = [];
        let next = 0;
        const worker = async (): Promise<void> => {
          while (next < batch.length) {
            const m = batch[next++]!;
            if (await this.adoptWritten(m, taken)) step();
            else {
              const w = await this.writeNew(m, taken, failed);
              if (w) written.push(w);
              step();
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(PARALLEL_WRITES, batch.length) }, worker));
        await this.keepWritten(written);
      }
      pending = wait;
    }
    for (const hash of toSeal) {
      if (this.vault.dataKey) await this.seal(hash, failed);
      step(true);
    }
    // (the folders changed, a rename or a move of one: every hidden item may have a new place, not only the ones read)
    // (else only those changed since the last write: a rename, a move; every other one is in its place already)
    await this.placeHidden(foldersChanged ? (await this.lib.entries("hidden")).map((e) => e.hash) : active.filter((e) => meta(e).hidden && changedNow.has(e.hash)).map((e) => e.hash));
    if (total) this.onProgress?.(total, 0);
    // Library folders are real folders, even empty; the places a move or a rename emptied are removed.
    const wanted = new Set<string>();
    for (const f of visibleFolders(folders)) {
      const names = folderPath(folders, f.id);
      for (let d = await diskDir(f.id, libraryDir(names, "", "")); d.includes("/"); d = parentOf(d)) wanted.add(d);
    }
    // (only those not made yet: made again at every save, a folder deleted just after one counted as the app's own change, and was missed)
    for (const d of wanted) if (!this.dirs.has(d)) await this.bridge.makeFolder(d);
    const dirsNow = [...wanted].sort();
    // (the spellings of folders gone from the library are not kept)
    for (const k of Object.keys(spelled)) if (!byId.has(k)) delete spelled[k];
    if (JSON.stringify(dirsNow) !== JSON.stringify(this.state.dirs ?? []) || JSON.stringify(spelled) !== JSON.stringify(this.state.spelled ?? {})) {
      this.state.dirs = dirsNow;
      if (Object.keys(spelled).length) this.state.spelled = spelled;
      else delete this.state.spelled;
      await this.setMeta(STATE_KEY, this.state);
    }
    for (const d of [...emptied, ...this.dirs]) {
      for (let p = d; p.startsWith("library/") && !wanted.has(p); p = parentOf(p)) if (!(await this.bridge.removeEmptyFolder(p))) break;
    }
    this.dirs = wanted;
    this.unfiledOutside.clear();
    await this.writeJson(some);
    if (failed.length && !this.failing) this.onNotice?.(`${failed.length === 1 ? "A library file" : `${failed.length} library files`} could not be moved to ${failed.length === 1 ? "its" : "their"} place in the workspace folder (${failed[0]}). ${failed.length === 1 ? "It is" : "They are"} tried again with the next change.`);
    this.failing = failed.length > 0;
    this.lastFailed = failed;
    return !this.failing;
  }

  /** See FolderSync.checkFiles. */
  async checkFiles(onStep: (done: number, total: number) => void, quick = false): Promise<{ checked: number; missing: string[]; damaged: string[] }> {
    const { entries, recs } = await this.read();
    const items = entries.filter((e) => e.state === "active" && recs.get(e.hash)?.ext && recs.get(e.hash)?.file && !isHiddenFile(recs.get(e.hash)!.file));
    const missing: string[] = [];
    const damaged: string[] = [];
    if (quick) {
      // Sizes only, no reading: a file gone or of another size than its item's (a same-size change is for the full check).
      for (let at = 0; at < items.length; at += 500) {
        const batch = items.slice(at, at + 500);
        const sizes = await this.bridge.sizes(batch.map((e) => recs.get(e.hash)!.file!));
        batch.forEach((e, k) => void (sizes[k] === null ? missing.push(e.name) : sizes[k] !== e.size && damaged.push(e.name)));
        onStep(at + batch.length, items.length);
      }
      return { checked: items.length, missing, damaged };
    }
    for (const [i, e] of items.entries()) {
      const got = await this.bridge.hash(recs.get(e.hash)!.file!);
      if (got === null) missing.push(e.name);
      else if (got !== contentOf(e.hash)) damaged.push(e.name);
      onStep(i + 1, items.length);
    }
    return { checked: items.length, missing, damaged };
  }

  /**
   * The files the folder says changed (the watcher's paths), looked at alone instead of all of `library/` (ADR 0177): a file no item
   * names is found by its content (an item's file renamed or moved: the item follows it) or imported where it lies; one that is gone
   * shows as missing (its size is looked at again). Null when a folder came or there are many: then `scan` looks through all. Which items
   * changed (imports report themselves).
   */
  async scanPaths(paths: readonly string[]): Promise<{ changed: string[]; imported: boolean } | null> {
    // (a folder deleted is a change no file reports: whatever was said to have changed, it is looked for)
    const dropped = await this.dropFoldersDeletedOutside();
    const found = await this.scanThesePaths(paths);
    return found && dropped ? { ...found, imported: true } : found;
  }

  private async scanThesePaths(paths: readonly string[]): Promise<{ changed: string[]; imported: boolean } | null> {
    const lib = [...new Set(paths.filter((p) => p.startsWith("library/") && usable(p) && !externalFolder.claimed(p)))];
    if (paths.includes("library") || lib.length > 500) return null;
    if (!lib.length) return { changed: [], imported: false };
    const sizes = await this.bridge.sizes(lib);
    const changed: string[] = [];
    const found: FolderFile[] = [];
    const follow: string[] = [];
    const gone: string[] = [];
    /** New files that are copies of an item's content, taken in once the files of this look that are items are in (`addCopy`). */
    const copies: Array<{ hash: string; path: string }> = [];
    const newContent = new Map<string, string>();
    for (const [k, path] of lib.entries()) {
      this.onLooking?.(k, lib.length);
      const owner = await this.lib.calls.byFile(path);
      if (owner !== null) {
        if (sizes[k] !== null) follow.push(path); // an item's own file, maybe saved again by the program it is worked on in
        else gone.push(owner); // (gone: it shows as missing, unless a copy made just before is where it went)
        continue;
      }
      // No file, and no item's: a folder. One the library has files in changed (its files are said one by one); another came (what is
      // in it was not said one by one) or went: all is looked through.
      if (sizes[k] === null) {
        if (await this.lib.calls.holds(path)) continue;
        this.onLooking?.(lib.length, lib.length);
        return null;
      }
      const hash = await this.bridge.hash(path);
      if (!hash) continue;
      const rec = await this.recOf(hash);
      if (rec && hash !== EMPTY_CONTENT) {
        const owner = await this.missingOf(hash, path);
        if (owner) {
          await this.relink(owner, await this.lib.entry(owner), (await this.lib.rec(owner))!.file!, path);
          changed.push(owner);
        } else {
          const copy = await this.addCopy(hash, path);
          if (copy) changed.push(copy);
        }
        continue;
      }
      if (rec) copies.push({ hash, path }); // (an empty file: an item's renamed in this look, found below by its folder, else see `missingOf`)
      else if ([...newContent.values()].includes(hash)) {
        copies.push({ hash, path }); // (a second new file of one content in this look: a copy of the first, once that is taken in)
        continue;
      }
      newContent.set(path, hash);
      found.push({ path, name: path.slice(path.lastIndexOf("/") + 1), folderId: await this.folderFor(parentOf(path)), size: sizes[k]!, hash: async () => hash, read: async () => {
        const bytes = await this.bridge.read(path);
        return bytes && new Blob([bytes as Uint8Array<ArrayBuffer>]);
      } });
    }
    this.onLooking?.(lib.length, lib.length);
    // An item's file gone and one new file of its kind in its folder, in the same moment: a program that saves under a new name (renamed
    // and changed in one step). The item follows the new file and takes its content as its new version, its tags and places kept (B91).
    const renamed = await this.savedUnderNewName(gone, found);
    const copied = new Set(copies.map((c) => c.path));
    const fresh = found.filter((f) => !renamed.includes(f.path) && !copied.has(f.path));
    if (fresh.length && this.importFiles) await this.importFiles(fresh);
    for (const c of copies) {
      if (renamed.includes(c.path)) continue;
      const owner = await this.missingOf(c.hash, c.path);
      if (owner) {
        await this.relink(owner, await this.lib.entry(owner), (await this.lib.rec(owner))!.file!, c.path);
        changed.push(owner);
        continue;
      }
      const copy = await this.addCopy(c.hash, c.path);
      if (copy) changed.push(copy);
    }
    const followed = await this.followChanged(follow);
    changed.push(...(await this.takeOverCopies(gone)));
    return { changed, imported: fresh.length > 0 || followed || renamed.length > 0 };
  }

  /**
   * Of the items whose file went (`gone`) and the new files no item has (`found`), seen in one look of the watcher: where a folder lost
   * exactly one item's file and gained exactly one new file of the same kind (extension), that file is the item's, saved under a new
   * name: the item follows it, as a renamed file, then takes its content as its new version (as a file saved again outside the app). Any
   * other mix (two gone, two new, another kind) decides nothing: the new files come in as items, the gone ones show as missing. The paths
   * of the files taken.
   */
  private async savedUnderNewName(gone: readonly string[], found: readonly FolderFile[]): Promise<string[]> {
    if (!gone.length || !found.length) return [];
    const extOf = (p: string): string => (/\.([^./]+)$/.exec(p)?.[1] ?? "").toLowerCase();
    const key = (p: string): string => `${parentOf(p)}\n${extOf(p)}`;
    const lost = new Map<string, Array<{ hash: string; file: string }>>();
    for (const hash of new Set(gone)) {
      const rec = await this.lib.rec(hash);
      if (!rec?.ext || !rec.file || isHiddenFile(rec.file) || (await this.bridge.exists(rec.file))) continue;
      (lost.get(key(rec.file)) ?? lost.set(key(rec.file), []).get(key(rec.file))!).push({ hash, file: rec.file });
    }
    const came = new Map<string, FolderFile[]>();
    for (const f of found) (came.get(key(f.path)) ?? came.set(key(f.path), []).get(key(f.path))!).push(f);
    const taken: string[] = [];
    for (const [k, items] of lost) {
      const files = came.get(k);
      if (items.length !== 1 || files?.length !== 1 || !extOf(files[0]!.path)) continue;
      const { hash, file } = items[0]!;
      await this.relink(hash, await this.lib.entry(hash), file, files[0]!.path);
      taken.push(files[0]!.path);
    }
    if (taken.length) await this.verifyRelinked(taken);
    return taken;
  }

  /**
   * Item files that were changed outside the app (saved again by the program they are worked on in: a painting, a 3D scene, any kind of
   * file): each becomes the item's new version where it lies. The old record lets go of the file first (so nothing ever erases the newer
   * file as the old item's), the file is imported with the item's name, folder, tags, note, fields and favourite, its instances on every
   * canvas follow it (`importFiles` does that, told by `follows`), and the old item goes. A file still being written (its size not yet
   * still) waits for the next look. Whether any was taken.
   */
  /**
   * The item a new file of `content` at `path` is, its own file gone: renamed or moved outside the app, the item follows it. Of the items of
   * that content (the first and its copies) whose file is gone, the one of the file's name first, then one in its folder, then any. An empty
   * file is only the missing one of its name (in any capitals) in its folder: deleted and made again. Null: none (a new file, a copy).
   */
  private async missingOf(content: string, path: string): Promise<string | null> {
    const dir = parentOf(path);
    const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
    let best: { key: string; score: number } | null = null;
    for (let n = 1, gap = 0; n < 1_000_000 && gap < 10; n++) {
      const key = n === 1 ? content : copyKey(content, n);
      const e = await this.lib.entry(key);
      if (!e) {
        if (n > 1) gap++;
        continue;
      }
      gap = 0;
      const rec = await this.lib.rec(key);
      if (e.state !== "active" || meta(e).hidden || !rec?.ext || !rec.file || isHiddenFile(rec.file) || rec.file === path) continue;
      const sameDir = parentOf(rec.file) === dir;
      const sameName = sameDir && rec.file.slice(rec.file.lastIndexOf("/") + 1).toLowerCase() === name;
      if (content === EMPTY_CONTENT && !sameName) continue;
      const score = sameName ? 2 : sameDir ? 1 : 0;
      if ((best && best.score >= score) || (await this.bridge.exists(rec.file))) continue;
      best = { key, score };
      if (score === 2) break;
    }
    return best?.key ?? null;
  }

  /**
   * A file with the content of an item, put in `library/` by the person or another program: an item of its own (a copy), with its own
   * name, folder, tags and the rest, never removed for being a copy. Not one the app is writing or moving (the item's own file is not
   * elsewhere then), nor bytes the library keeps only in its storage or sealed. Its key, or null when it is not a copy.
   */
  private async addCopy(hash: string, path: string): Promise<string | null> {
    const rec = await this.lib.rec(hash);
    // (its first item's file may be gone: a file that was not taken as it, moved, is an item of its own; see `missingOf`)
    if (!rec?.ext || !rec.file || isHiddenFile(rec.file) || rec.file === path) return null;
    const folderId = await this.folderFor(parentOf(path));
    return this.lib.serial(async () => {
      const e = await this.lib.entry(hash);
      if (!e || e.state !== "active" || (await this.lib.calls.byFile(path)) !== null) return null;
      let n = 2;
      while (n < 1_000_000 && (await this.lib.entry(copyKey(hash, n)))) n++;
      const key = copyKey(hash, n);
      const { tags: _t, favorite: _f, hidden: _h, note: _n, fields: _fl, thumb: _th, viewer: _v, folderIds: _fo, ...rest } = e;
      const entry: CatalogEntry = { ...rest, hash: key, name: path.slice(path.lastIndexOf("/") + 1), importedAt: Date.now(), deletedAt: null, ...(folderId ? { folderIds: [folderId] } : {}) };
      await this.lib.apply([
        { t: "entry", hash: key, v: entry },
        { t: "rec", hash: key, v: storedStub({ ...rec, hash: key, ext: 1, file: path, name: entry.name }) },
      ]);
      return key;
    });
  }

  /** The readable file of an item in `library/` (not a hidden item's), or null. */
  async fileOf(hash: string): Promise<string | null> {
    const rec = await this.lib.rec(hash);
    return rec?.ext && rec.file?.startsWith("library/") && !isHiddenFile(rec.file) ? rec.file : null;
  }

  /** `inApp`: the files were just written by the app itself (a note saved), so they are taken at once, not after they settle. */
  async followChanged(paths: readonly string[], inApp = false): Promise<boolean> {
    let any = false;
    // (a few at a time, each lot whole: all let go of first, a change of thousands of files waited on one by one left every one not taken yet
    // without its file, an item missing for good, when the app closed half-way)
    for (let at = 0; at < paths.length; at += FOLLOW_LOT) any = (await this.followLot(paths.slice(at, at + FOLLOW_LOT), inApp)) || any;
    return any;
  }

  private async followLot(paths: readonly string[], inApp: boolean): Promise<boolean> {
    if (!this.importFiles) return false;
    const seen: Array<{ path: string; old: string; size: number; hash: string }> = [];
    for (const path of paths) {
      if (!path.startsWith("library/") || isHiddenFile(path)) continue;
      const old = await this.lib.calls.byFile(path);
      const rec = old ? await this.lib.rec(old) : undefined;
      if (!old || !rec?.ext || rec.file !== path) continue;
      const [size] = await this.bridge.sizes([path]);
      if (size === null || size === undefined) continue;
      const hash = await this.bridge.hash(path);
      if (!hash || hash === contentOf(old)) continue; // (the same content: nothing changed)
      seen.push({ path, old, size, hash });
    }
    if (!seen.length) return false;
    if (!inApp) await new Promise((r) => setTimeout(r, SETTLE_MS));
    const found: FolderFile[] = [];
    const olds: Array<{ old: string; path: string; hash: string }> = [];
    for (const { path, old, size, hash } of seen) {
      if (!inApp) {
        const [again] = await this.bridge.sizes([path]);
        if (again !== size || (await this.bridge.hash(path)) !== hash) continue; // (still being saved: the watcher says it again)
      }
      const e = await this.lib.entry(old);
      await this.lib.serial(async () => {
        const cur = await this.lib.rec(old);
        if (cur?.ext && cur.file === path) {
          const { file: _f, ...rest } = cur;
          await this.lib.apply([{ t: "rec", hash: old, v: rest as AssetRecord }]);
        }
      });
      olds.push({ old, path, hash });
      found.push({
        path,
        name: e?.name || path.slice(path.lastIndexOf("/") + 1),
        folderId: e?.folderIds?.[0] ?? (await this.folderFor(parentOf(path))),
        size,
        hash: async () => hash,
        read: async () => {
          const bytes = await this.bridge.read(path);
          return bytes && new Blob([bytes as Uint8Array<ArrayBuffer>]);
        },
        follows: old,
        ...(inApp ? { savedInApp: true } : {}),
        ...(e ? { meta: { tags: e.tags ?? [], favorite: !!e.favorite, note: e.note ?? "", fields: e.fields ?? [] } } : {}),
      });
    }
    if (!found.length) return false;
    try {
      await this.importFiles(found);
    } finally {
      // The old items go (their files are the new versions now: nothing of theirs is erased); one whose new version did not come in keeps its file.
      const gone: string[] = [];
      await this.lib.serial(async () => {
        const ops: LibraryOp[] = [];
        for (const { old, path, hash } of olds) {
          if (await this.recOf(hash)) (gone.push(old), ops.push({ t: "entry", hash: old, v: null }, { t: "rec", hash: old, v: null }, { t: "seen", hash: old, v: null }));
          else {
            const cur = await this.lib.rec(old);
            if (cur?.ext && !cur.file && (await this.lib.calls.byFile(path)) === null) ops.push({ t: "rec", hash: old, v: { ...cur, file: path } });
          }
        }
        await this.lib.apply(ops);
      });
      const tx = this.db.transaction(["assets", "thumbs"], "readwrite");
      for (const h of gone) (tx.objectStore("assets").delete(h), tx.objectStore("thumbs").delete(h));
      await done(tx);
    }
    return true;
  }

  /**
   * Look through `library/` for files the app did not put there (ADR 0177, "Changes from outside the app"). A file with the
   * content of an item whose file is gone is that file, renamed or moved: the item follows it (its library folder is the one of
   * the folder it is in, and a new file name becomes its name). Any other new file is imported where it lies, into the library
   * folder of its folder. A copy of a file the library has is left alone. Whether anything changed.
   */
  async scan(): Promise<boolean> {
    const dropped = await this.dropFoldersDeletedOutside();
    return (await this.scanFiles()) || dropped;
  }

  /**
   * A library folder this device has seen on disk and that is no longer there was deleted, in a file manager or by a sync tool: the decision stands. It leaves the
   * library, its items stay (their files gone with it, they show as missing; a file moved elsewhere is found by its content). A place never seen here is
   * only not made yet (a folder from another device, a new one), and with `library/` itself gone nothing is concluded (a drive not there).
   */
  async dropFoldersDeletedOutside(): Promise<boolean> {
    const seen = new Set(this.state.dirs ?? []);
    if (!seen.size || !(await this.bridge.folderExists("library"))) return false; // (a folder: `exists` is for files, so this never went on before)
    return this.lib.serial(async () => {
      const folders = await this.lib.folders();
      const gone = new Set<string>();
      /** Library folders whose folder on disk is spelled in other letter cases now (renamed by case, or the other of two spellings deleted). */
      const respelled = new Map<string, string>();
      let all: CatalogEntry[] | null = null;
      for (const f of visibleFolders(folders)) {
        const names = folderPath(folders, f.id);
        const raw = `library/${names.join("/")}`;
        const places = [libraryDir(names, "", ""), `library/${names.map((n) => keptPart(n)).join("/")}`, ...(isSafeRelativePath(raw) ? [raw] : [])];
        if (!places.some((d) => seen.has(d))) continue;
        let there = false;
        for (const d of places) there ||= await this.bridge.folderExists(d);
        // (with Keep file names, a folder renamed by letter case only, "Refs" to "refs", is still there as its tidy place: its name follows below)
        if (there && !(places[1] !== places[0] && !(await this.bridge.folderExists(places[1]!)))) continue;
        // Its items' files may be in a folder that is its name in other letter cases ("Refs" for "refs"): the folder is there, spelled so.
        all ??= await this.lib.entries();
        let other: string | null = null;
        for (const e of all) {
          if (e.folderIds?.[0] !== f.id) continue;
          const file = (await this.lib.rec(e.hash))?.file;
          const dir = file && !isHiddenFile(file) ? parentOf(file) : null;
          if (dir && isFolderOf(dir, names) && (await this.bridge.folderExists(dir))) {
            other = dir;
            break;
          }
        }
        if (other && other.slice(other.lastIndexOf("/") + 1) !== f.name) respelled.set(f.id, other.slice(other.lastIndexOf("/") + 1));
        else if (!there) gone.add(f.id);
      }
      if (respelled.size) {
        // (the library folder takes the name it has on disk: a rename by letter case only is a rename; nothing is made again under the old one)
        await this.lib.apply([{ t: "meta", k: FOLDERS_KEY, v: folders.map((f) => (respelled.has(f.id) ? { ...f, name: respelled.get(f.id)! } : f)) }]);
        if (!gone.size) return true;
        folders.splice(0, folders.length, ...(await this.lib.folders()));
      }
      if (!gone.size) return false;
      for (const id of [...gone]) for (const f of folders) if (f.parentId === id) gone.add(f.id);
      const ops: Array<Parameters<DesktopLibrary["apply"]>[0][number]> = [{ t: "meta", k: FOLDERS_KEY, v: folders.filter((f) => !gone.has(f.id)) }];
      for (const e of all ?? (await this.lib.entries())) {
        const ids = e.folderIds ?? [];
        if (ids.some((x) => gone.has(x))) (ops.push({ t: "entry", hash: e.hash, v: { ...e, folderIds: ids.filter((x) => !gone.has(x)) } }), this.unfiledOutside.add(e.hash));
      }
      await this.lib.apply(ops);
      this.onNotice?.(`${gone.size === 1 ? "A library folder was" : `${gone.size} library folders were`} deleted outside the app, and ${gone.size === 1 ? "has" : "have"} left the library.`);
      return true;
    });
  }

  private async scanFiles(): Promise<boolean> {
    // Items whose file is there but not of their size: saved again outside the app while it was closed (or unwatched).
    const absent = await this.lib.calls.absent();
    const changedFiles: string[] = [];
    if (absent.length) {
      const rows = await this.lib.calls.get(absent);
      const files = rows.flatMap(([, , r]) => (r?.ext && r.file && r.file.startsWith("library/") ? [r.file] : []));
      const sizes = files.length ? await this.bridge.sizes(files) : [];
      files.forEach((f, i) => void (sizes[i] !== null && changedFiles.push(f)));
    }
    const followed = changedFiles.length ? await this.followChanged(changedFiles) : false;
    // Items whose file is gone while a copy of it is there (copied, then the first deleted: a move by a sync tool, or across drives).
    const tookOver = (await this.takeOverCopies((await this.lib.calls.absent(true)).filter((h) => !h.includes("~")))).length > 0;
    // (the main process walks library/ and leaves out every file an item names: only the others come here, not the whole library)
    const fresh = (await this.lib.calls.unnamed()).filter((f) => usable(f.path) && !externalFolder.claimed(f.path));
    if (!fresh.length) return followed || tookOver;
    const relinked = new Set<string>();
    const found2: FolderFile[] = [];
    const newContent = new Map<string, string>();
    const twins: Array<{ hash: string; path: string }> = [];
    let changed = false;
    // Files the main process matched to an item whose file is gone (a case-only rename, or a folder renamed or moved: the same name and
    // size): the item follows at once, before any file is read whole, so nothing shows as missing while a big folder is read. Each is then
    // read to be sure; one whose content is not the item's is taken as that item's new version (see `verifyRelinked`).
    const matched: string[] = [];
    for (const f of fresh) {
      if (!f.was) continue;
      const hash = await this.lib.calls.byFile(f.was);
      const rec = hash ? await this.lib.rec(hash) : undefined;
      if (!hash || !rec?.ext || rec.file !== f.was || relinked.has(hash) || (await this.bridge.exists(f.was) && f.was.toLowerCase() !== f.path.toLowerCase())) continue;
      await this.relink(hash, await this.lib.entry(hash), f.was, f.path);
      relinked.add(hash);
      matched.push(f.path);
      changed = true;
    }
    if (matched.length) void this.verifyRelinked(matched);
    for (const [k, f] of fresh.entries()) {
      if (matched.includes(f.path)) continue;
      this.onLooking?.(k, fresh.length);
      const hash = await this.bridge.hash(f.path);
      if (!hash) continue;
      const rec = await this.recOf(hash);
      if (rec) {
        const owner = await this.missingOf(hash, f.path);
        if (owner && !relinked.has(owner)) {
          await this.relink(owner, await this.lib.entry(owner), (await this.lib.rec(owner))!.file!, f.path);
          relinked.add(owner); // (a second copy of it is not relinked too)
          changed = true;
        } else if (await this.addCopy(hash, f.path)) changed = true;
        continue;
      }
      // (a second new file of one content: a copy of the first, once that is taken in)
      if (found2.some((x) => newContent.get(x.path) === hash)) {
        twins.push({ hash, path: f.path });
        continue;
      }
      newContent.set(f.path, hash);
      const name = f.path.slice(f.path.lastIndexOf("/") + 1);
      found2.push({ path: f.path, name, folderId: await this.folderFor(parentOf(f.path)), size: f.size, hash: async () => hash, read: async () => {
        const bytes = await this.bridge.read(f.path);
        return bytes && new Blob([bytes as Uint8Array<ArrayBuffer>]);
      } });
    }
    this.onLooking?.(fresh.length, fresh.length);
    if (found2.length && this.importFiles) {
      await this.importFiles(found2);
      changed = true;
    }
    for (const t of twins) if (await this.addCopy(t.hash, t.path)) changed = true;
    return changed || followed || tookOver;
  }

  /**
   * Find moved files (the Missing list): each item whose file is gone from where the library says (moved or renamed outside the app, while
   * it ran or before the app followed such moves) is looked for in `library/` by its content. A file no item names is reconnected: the item
   * points at the file where it is now, under its name there, and is filed in that folder. Nothing on disk is moved, renamed or deleted.
   * A file that a second item of the same content already has (an older version took the moved file in as a new item) is not taken: the
   * pairs are returned, for `joinCopy` once the person agrees. Hidden items are left out. `left`: the missing items still not found.
   */
  async findMoved(onStep?: (done: number, total: number) => void): Promise<{ relinked: string[]; pairs: Array<{ keep: string; drop: string; name: string; w: number; h: number }>; left: number }> {
    const wanted = new Map<string, string>(); // (content → the missing item)
    const sizes = new Set<number>();
    for (const h of await this.lib.calls.absent(true)) {
      const e = await this.lib.entry(h);
      const rec = await this.lib.rec(h);
      if (!e || e.state !== "active" || meta(e).hidden || !rec?.ext || (rec.file && isHiddenFile(rec.file))) continue;
      if (rec.file && (await this.bridge.exists(rec.file))) continue; // (there after all: changed, not gone)
      if (wanted.has(contentOf(h)) || contentOf(h) === EMPTY_CONTENT) continue; // (an empty file is no other empty file moved)
      wanted.set(contentOf(h), h);
      sizes.add(e.size);
    }
    const missing = wanted.size;
    const relinked: string[] = [];
    if (missing) {
      // Files no item names, of the size of a missing item: read, and taken by the item of their content.
      const fresh = (await this.lib.calls.unnamed()).filter((f) => usable(f.path) && !externalFolder.claimed(f.path) && sizes.has(f.size));
      for (const [k, f] of fresh.entries()) {
        onStep?.(k, fresh.length);
        const hash = await this.bridge.hash(f.path);
        const h = hash ? wanted.get(hash) : undefined;
        if (!h) continue;
        const rec = await this.lib.rec(h);
        if (!rec?.ext || !rec.file || (await this.lib.calls.byFile(f.path)) !== null) continue;
        await this.relink(h, await this.lib.entry(h), rec.file, f.path);
        relinked.push(h);
        wanted.delete(hash!);
      }
      onStep?.(fresh.length, fresh.length);
    }
    // Those whose content another item holds, with its file there: the pairs to join.
    const pairs: Array<{ keep: string; drop: string; name: string; w: number; h: number }> = [];
    for (const [content, h] of wanted) {
      const e = await this.lib.entry(h);
      if (!e) continue;
      for (let n = 1; n < 1000; n++) {
        const key = n === 1 ? content : copyKey(content, n);
        if (key === h) continue;
        const c = await this.lib.entry(key);
        if (!c) {
          if (n > 1) break;
          continue;
        }
        const cr = await this.lib.rec(key);
        if (c.state !== "active" || meta(c).hidden || !cr?.ext || !cr.file || isHiddenFile(cr.file) || !(await this.bridge.exists(cr.file))) continue;
        pairs.push({ keep: h, drop: key, name: e.name, w: e.pixelW, h: e.pixelH });
        break;
      }
    }
    return { relinked, pairs, left: missing - relinked.length - pairs.length };
  }

  /**
   * Join a missing item (`keep`) with the second item of its content (`drop`) whose file is there: `keep` takes that file where it is, under
   * its name there and in its folder, with the tags, notes, properties and favourite of both (its own first); `drop` leaves the library.
   * The places on canvases are the caller's to move first (`Session.followAsset`). Nothing on disk is moved, renamed or deleted.
   */
  async joinCopy(keep: string, drop: string): Promise<boolean> {
    const [k, d, kr, dr] = [await this.lib.entry(keep), await this.lib.entry(drop), await this.lib.rec(keep), await this.lib.rec(drop)];
    if (!k || !d || contentOf(keep) !== contentOf(drop) || !kr?.ext || !kr.file || !dr?.ext || !dr.file || isHiddenFile(dr.file) || !(await this.bridge.exists(dr.file))) return false;
    if (await this.bridge.exists(kr.file)) return false; // (its own file is there: nothing to join)
    const mk = meta(k), md = meta(d);
    const keys = new Set(mk.fields.map((f) => f.key));
    const joined: CatalogEntry = {
      ...k,
      tags: normalizeTags([...mk.tags, ...md.tags]),
      note: mk.note && md.note && mk.note !== md.note ? `${mk.note}\n\n${md.note}` : mk.note || md.note,
      fields: [...mk.fields, ...md.fields.filter((f) => !keys.has(f.key))],
      favorite: mk.favorite || md.favorite,
      ...(k.thumb ?? d.thumb ? { thumb: (k.thumb ?? d.thumb)! } : {}),
      ...(k.viewer ?? d.viewer ? { viewer: (k.viewer ?? d.viewer)! } : {}),
    };
    const file = dr.file;
    await this.lib.serial(async () => {
      // (the second item lets go of the file first: one file, one item)
      await this.lib.apply([{ t: "entry", hash: keep, v: joined }, { t: "entry", hash: drop, v: null }, { t: "rec", hash: drop, v: null }, { t: "seen", hash: drop, v: null }]);
    });
    await this.relink(keep, joined, kr.file, file);
    const tx = this.db.transaction(["assets", "thumbs"], "readwrite");
    tx.objectStore("assets").delete(drop);
    tx.objectStore("thumbs").delete(drop);
    await done(tx);
    return true;
  }

  /**
   * Items whose file is gone, each with a copy of it (`<hash>~n`) the app took in as an item of its own while the first file was still
   * there: the file was copied, then the first one deleted (a move by a sync or backup tool, or across drives, made of a copy and a
   * delete). The item takes the copy's file, keeping its name's history, tags, notes and places on canvases, and the copy item goes. Only
   * a copy nobody worked on (no tags, note, fields, favourite or own thumbnail, on no canvas); else both stay. The items that changed.
   */
  private async takeOverCopies(gone: readonly string[]): Promise<string[]> {
    const out: string[] = [];
    for (const hash of new Set(gone)) {
      if (contentOf(hash) === EMPTY_CONTENT) continue; // (one empty file deleted and another there is no move)
      const rec = await this.lib.rec(hash);
      if (!rec?.ext || !rec.file || isHiddenFile(rec.file) || (await this.bridge.exists(rec.file))) continue;
      for (let n = 2; n < 1000; n++) {
        const key = copyKey(hash, n);
        const c = await this.lib.entry(key);
        if (!c) break;
        const cr = await this.lib.rec(key);
        const m = meta(c);
        if (c.state !== "active" || !cr?.ext || !cr.file || isHiddenFile(cr.file) || m.tags.length || m.note || m.fields.length || m.favorite || c.thumb) continue;
        if ((await req(this.db.transaction("objects", "readonly").objectStore("objects").index("assetId").count(key))) > 0) continue;
        if (!(await this.bridge.exists(cr.file))) continue;
        const from = rec.file;
        await this.relink(hash, await this.lib.entry(hash), from, cr.file);
        await this.lib.serial(async () => {
          // (relink pointed the item at the file; the copy's own record lets go of it, then goes)
          await this.lib.apply([{ t: "entry", hash: key, v: null }, { t: "rec", hash: key, v: null }, { t: "seen", hash: key, v: null }]);
        });
        const tx = this.db.transaction(["assets", "thumbs"], "readwrite");
        tx.objectStore("assets").delete(key);
        tx.objectStore("thumbs").delete(key);
        await done(tx);
        out.push(hash, key);
        break;
      }
    }
    return out;
  }

  /**
   * Files an item followed by their name and size (`scanFiles`): each is read, and one whose content is not the item's (another file of
   * the same name and size, or one changed as it moved) becomes that item's new version, as a file saved again outside the app does.
   */
  private async verifyRelinked(paths: readonly string[]): Promise<void> {
    const changed: string[] = [];
    for (const path of paths) {
      const owner = await this.lib.calls.byFile(path);
      if (!owner) continue;
      const hash = await this.bridge.hash(path);
      if (hash && hash !== contentOf(owner)) changed.push(path);
    }
    if (changed.length) await this.followChanged(changed).catch(() => false);
  }

  /**
   * Readable files someone put in `.hidden/` (a sealed one is `<32 hex>.bin`): while the hidden items are open they become hidden items,
   * taken where they lie, and the next write seals them and erases the readable file (a copy of an item the library has is erased at
   * once: its bytes are in that item, which is hidden too). While they are locked, the person is told once, to open them. Sealed files
   * are never sealed again, whatever their name: those no item names are taken back (see `recoverSealed`). Whether anything was taken.
   */
  async scanHidden(tellAgain = false): Promise<boolean> {
    // (folders inside too: a folder put there becomes a hidden library folder of its name; the hidden thumbnails' own folder is not items)
    const all = (await this.bridge.tree(".hidden")).map((f) => f.path).filter((p) => !p.includes(".tmp-") && !p.startsWith(".hidden/thumbnails/") && !SEALED_NAME_RE.test(p));
    let plain = all.filter((p) => !SEALED_COPY_RE.test(p));
    const sealed = all.filter((p) => SEALED_COPY_RE.test(p));
    if (!this.vault.dataKey) {
      if (!plain.length) return false;
      if (tellAgain) this.toldPlain.clear(); // (a file was just put there: said again, even about one said before)
      const fresh = plain.filter((p) => !this.toldPlain.has(p));
      for (const p of fresh) this.toldPlain.add(p);
      if (fresh.length && this.askKey) this.askKey(fresh.map((p) => p.slice(8)));
      else if (fresh.length) this.onNotice?.(`${fresh.length === 1 ? `A readable file (${fresh[0]!.slice(8)}) is` : `${fresh.length} readable files are`} in .hidden/ of the workspace folder. Open the Hidden items to encrypt ${fresh.length === 1 ? "it" : "them"}.`);
      return false;
    }
    // A file the key opens is sealed, whatever its name (a sync tool's copy renamed further): it is not readable.
    const opens = await Promise.all(plain.map(async (p) => {
      const big = await this.bigSize(p);
      if (big) return !!(await this.vault.openAt(this.rawAt(p, big)));
      const bytes = await this.bridge.read(p);
      return !!bytes && !!(await this.vault.open(bytes as Uint8Array<ArrayBuffer>));
    }));
    sealed.push(...plain.filter((_, i) => opens[i]));
    plain = plain.filter((_, i) => !opens[i]);
    let took = sealed.length ? await this.recoverSealed(sealed) : false;
    if (!plain.length || !this.importFiles) return took;
    const folderIds = new Map<string, string | null>();
    for (const path of plain) {
      const dir = parentOf(path);
      if (!folderIds.has(dir)) folderIds.set(dir, dir === ".hidden" ? null : await this.hiddenFolderFor(await this.dirNames(dir)));
    }
    const plainSizes = await this.bridge.sizes(plain);
    await this.importFiles(plain.map((path, k) => ({ path, name: path.slice(path.lastIndexOf("/") + 1), folderId: folderIds.get(parentOf(path)) ?? null, hidden: true, size: plainSizes[k] ?? 0, hash: () => this.bridge.hash(path), read: async () => {
      const bytes = await this.bridge.read(path);
      return bytes && new Blob([bytes as Uint8Array<ArrayBuffer>]);
    } })));
    for (const path of plain) {
      const hash = await this.bridge.hash(path);
      const rec = hash ? await this.recOf(hash) : undefined;
      if (rec && rec.file !== path) (await this.bridge.erase(path), await this.pruneHidden(path)); // (a copy: the item has the bytes, and is hidden now)
    }
    took = true;
    return took;
  }

  /**
   * Sealed files in `.hidden/` that no item names (ADR 0177, "Hidden items and sync tools"): its entry was lost (two devices wrote
   * `hidden.json` at once and the sync tool kept one), or the file is a sync tool's copy of another. One with the content of an item
   * whose file is there is a copy: erased (it is sealed: nothing readable goes). Any other is taken back as a hidden item, where it
   * lies (renamed to a hidden file's name first), named `recovered-<hash>.<ext>` as its name is not known. A file with a hidden file's
   * name is taken only once it has had no entry for `HIDDEN_ORPHAN_WAIT.ms`: its entry may still be on its way. Whether anything changed.
   */
  private async recoverSealed(paths: string[]): Promise<boolean> {
    const stubs = await this.lib.recs("sealed");
    const named = new Set(stubs.flatMap((r) => (r.file && isHiddenFile(r.file) ? [r.file] : [])));
    const now = Date.now();
    for (const p of [...this.unnamedSince.keys()]) if (!paths.includes(p) || named.has(p)) this.unnamedSince.delete(p);
    const noWait = (await this.metaOf<string[]>(NO_WAIT_KEY)) ?? [];
    for (const p of noWait) if (paths.includes(p) && !named.has(p)) this.unnamedSince.set(p, 0); // (a backup's: no entry is on its way)
    if (noWait.length) await this.setMeta(NO_WAIT_KEY, noWait.filter((p) => paths.includes(p) && !named.has(p)));
    const due: string[] = [];
    for (const p of paths) {
      if (named.has(p)) continue;
      const since = this.unnamedSince.get(p) ?? (isHiddenFile(p) ? now : 0);
      this.unnamedSince.set(p, since);
      if (now - since >= HIDDEN_ORPHAN_WAIT.ms) due.push(p);
    }
    if (due.length < this.unnamedSince.size && !this.laterTimer) {
      this.laterTimer = setTimeout(() => {
        this.laterTimer = 0;
        this.scanLater?.();
      }, HIDDEN_ORPHAN_WAIT.ms + 1000) as unknown as number;
    }
    let changed = false;
    const found: FolderFile[] = [];
    const shut: string[] = [];
    for (const p of due) {
      // (a file too big to read into the page is opened where it lies: its hash and the start of it are all that is asked of it)
      const big = await this.bigSize(p);
      const bytes = big ? null : await this.bridge.read(p);
      const at_ = big ? await this.vault.openAt(this.rawAt(p, big)) : null;
      const opened = at_ ?? (bytes && (await this.vault.openItem(bytes as Uint8Array<ArrayBuffer>)));
      const hash = at_ ? await hashOf(at_.file).catch(() => null) : opened && "bytes" in opened ? await sha256Hex(opened.bytes.buffer) : null;
      if (!opened || !hash) {
        if (bytes || big) shut.push(p);
        continue;
      }
      const plain = "bytes" in opened ? opened.bytes : new Uint8Array(await at_!.file.slice(0, 4096).arrayBuffer());
      const rec = await this.recOf(hash);
      if (rec && (!rec.ext || (rec.file && rec.file !== p && (await this.bridge.exists(rec.file))))) {
        await this.bridge.erase(p); // a copy of what an item has
        this.unnamedSince.delete(p);
        changed = true;
        continue;
      }
      let at = p;
      if (!isHiddenFile(p)) {
        at = hiddenFileName();
        await this.bridge.rename(p, at);
      }
      this.unnamedSince.delete(p);
      // Its name and folders, from its place (a file renamed or moved outside the app, by a file manager or a sync tool, says them there).
      const own = await this.placeOf(at);
      if (rec) {
        await this.setFile(hash, (r) => r.ext === 1, at); // (its item's file was lost, or moved outside the app: this is it)
        if (own.name) {
          const folderId = own.folders.length ? await this.hiddenFolderFor(own.folders) : null;
          await this.lib.serial(async () => {
            const e = await this.lib.entry(hash);
            if (e) await this.lib.apply([{ t: "entry", hash, v: { ...e, name: own.name!, folderIds: folderId ? [folderId] : [] } satisfies CatalogEntry }]);
          });
        }
        changed = true;
        continue;
      }
      // A file that stands on its own says what it was by its place (its name, folders); one sealed before names were kept so, by what
      // its header holds (version 2: its name, folder, tags…); one of version 1 by nothing: it is named by its content.
      const item = opened.item && opened.item["hash"] === hash ? readItem({ name: "x", ...opened.item, file: null }) : null;
      const path = own.name ? own.folders : Array.isArray(opened.item?.["folderPath"]) ? (opened.item["folderPath"] as unknown[]).filter((n): n is string => typeof n === "string" && !!n.trim()) : [];
      const folderId = path.length ? await this.hiddenFolderFor(path) : null;
      const headerName = item && typeof opened.item?.["name"] === "string" ? item.name : null;
      found.push({
        path: at,
        name: own.name ?? headerName ?? `${RECOVERED_PREFIX}${hash.slice(0, 12)}.${extOfBytes(plain)}`,
        folderId,
        hidden: true,
        ...(item ? { meta: { tags: item.tags, favorite: item.favorite, note: item.note, fields: item.fields } } : {}),
        ...(at_ ? { size: at_.file.size, hash: async () => hash } : {}),
        read: async () => new Blob([plain as Uint8Array<ArrayBuffer>]),
      });
    }
    if (shut.some((p) => !this.toldShut.has(p))) {
      for (const p of shut) this.toldShut.add(p);
      this.onNotice?.(`${shut.length === 1 ? "A hidden file" : `${shut.length} hidden files`} in .hidden/ of the workspace folder ${shut.length === 1 ? "does" : "do"} not open with this Hidden password (encrypted with another one). ${shut.length === 1 ? "It is" : "They are"} left as ${shut.length === 1 ? "it is" : "they are"}: scripts/hidden-items.mjs opens ${shut.length === 1 ? "it" : "them"} with that password.`);
    }
    if (found.length && this.importFiles) {
      await this.importFiles(found);
      const nameless = found.filter((f) => f.name.startsWith(RECOVERED_PREFIX)).length;
      this.onNotice?.(`${found.length === 1 ? "A hidden file" : `${found.length} hidden files`} had lost ${found.length === 1 ? "its" : "their"} entry (a sync tool kept another device's copy of the hidden items' list). ${found.length === 1 ? "It is" : "They are"} back among the Hidden items${nameless ? ` (${nameless === found.length ? "" : `${nameless} of them `}named “${RECOVERED_PREFIX}…”: sealed before 0.50.53, without their names)` : ""}.`);
      changed = true;
    }
    return changed;
  }
  /**
   * Sealed hidden files a backup brought (and their key file): each put into `.hidden/` under a new name unless the library has its item,
   * to be taken in from what it holds once the Hidden items are opened (at once if they are open). How many were put.
   */
  async importSealed(files: ReadonlyArray<{ hash: string; data: Blob; at?: string }>, key: string | null, names: ReadonlyArray<{ at: string; data: Blob }> = []): Promise<number> {
    if (key) await this.vault.adoptKey(key);
    const written: string[] = [];
    // Each where it was (its encrypted folders and name say what it is), with the long names' `.name` beside them; a place taken: a random name.
    for (const n of names) {
      if (await this.bridge.exists(n.at)) continue;
      await this.bridge.makeFolder(parentOf(n.at));
      await this.bridge.write(n.at, new Uint8Array(await n.data.arrayBuffer()));
    }
    for (const f of files) {
      const rec = await this.recOf(f.hash);
      if (rec && (!rec.ext || (rec.file && (await this.bridge.exists(rec.file))))) continue; // (the library has it)
      const at = f.at && isHiddenFile(f.at) && !(await this.bridge.exists(f.at)) ? f.at : hiddenFileName();
      if (at !== ".hidden" && parentOf(at) !== ".hidden") await this.bridge.makeFolder(parentOf(at));
      if (f.data.size > MAX_IMPORT_BYTES) await writeProven(this.bridge.stream, await this.bridge.stream.begin(at), f.data);
      else await this.bridge.write(at, new Uint8Array(await f.data.arrayBuffer()), { durable: false });
      written.push(at);
    }
    const put = written.length;
    if (put) await this.bridge.syncFiles(written);
    // No entry is on their way: they are taken without waiting, even after a restart (kept until taken).
    const was = (await this.metaOf<string[]>(NO_WAIT_KEY)) ?? [];
    if (put) await this.setMeta(NO_WAIT_KEY, [...was, ...written]);
    if (put) this.onNotice?.(`${put === 1 ? "A hidden item" : `${put} hidden items`} came in the backup, still encrypted. ${put === 1 ? "It shows" : "They show"} once the Hidden items are opened with the password ${put === 1 ? "it was" : "they were"} hidden with.`);
    if (put && this.vault.dataKey) this.scanLater?.();
    return put;
  }
  private readonly unnamedSince = new Map<string, number>();
  private readonly toldShut = new Set<string>();
  private laterTimer = 0;
  /** Look through `.hidden/` again (set by the app): a sealed file no item names waits before it is taken back. */
  scanLater: (() => void) | null = null;
  private readonly toldPlain = new Set<string>();
  /** Asks for the hidden items' password when readable files wait in `.hidden/` (set by the app). */
  askKey: ((names: string[]) => void) | null = null;

  /** An item's file was renamed or moved outside the app: the item points at it, and takes its folder and (when renamed) its name. */
  private async relink(hash: string, e: CatalogEntry | undefined, from: string, to: string): Promise<void> {
    const folderId = await this.folderFor(parentOf(to));
    const was = e && (await this.lib.entry(hash))?.name;
    await this.lib.serial(async () => {
      const ops: LibraryOp[] = [];
      const cur = await this.lib.rec(hash);
      if (cur?.ext && cur.file === from) ops.push({ t: "rec", hash, v: { ...cur, file: to } });
      const entry = e && (await this.lib.entry(hash));
      if (entry) {
        const name = nameOnDisk(entry, to);
        ops.push({ t: "entry", hash, v: { ...entry, ...(name ? { name } : {}), folderIds: folderId ? [folderId] : [] } satisfies CatalogEntry });
      }
      await this.lib.apply(ops);
    });
    if (was !== undefined) this.movedOutside({ hash, name: was, path: from });
  }

  /** Items whose move asked in the app failed (a file in use, no permission): tried again at each write until it is done. */
  private readonly unplaced = new Set<string>();
  /** Items that left a library folder deleted outside the app (`dropFoldersDeletedOutside`): not a move asked in the app, until the next write. */
  private readonly unfiledOutside = new Set<string>();
  /** Files found renamed or moved outside the app, until someone listens (the links to them in notes follow, see `onMoved`). */
  private moves: Array<{ hash: string; name: string; path: string }> = [];
  private movedOutside(m: { hash: string; name: string; path: string }): void {
    this.moves.push(m);
    if (this.onMovedFn) for (const x of this.moves.splice(0)) this.onMovedFn(x);
  }
  private onMovedFn: ((m: { hash: string; name: string; path: string }) => void) | null = null;
  /** Told of each item whose file was renamed or moved outside the app, while it ran or while it was closed: its name and file before. */
  set onMoved(fn: (m: { hash: string; name: string; path: string }) => void) {
    this.onMovedFn = fn;
    for (const x of this.moves.splice(0)) fn(x);
  }

  /**
   * The library folder a folder of `library/` stands for: the one whose path of safe names it is, made (with its parents) when
   * there is none, named as the folder on disk. A kind folder (`library/images`) or `library/` itself stands for none.
   */
  private async folderFor(dir: string): Promise<string | null> {
    const parts = dir.split("/").slice(1);
    return this.lib.serial(async () => {
      const folders = await this.lib.folders();
      const match = (parent: string | null, part: string): AssetFolder | undefined => folders.find((f) => f.parentId === parent && safeBase(f.name) === safeBase(part)); // (on disk as written, or tidied)
      if (!parts.length || (parts.length === 1 && KIND_FOLDERS.has(parts[0]!) && !match(null, parts[0]!))) return null;
      let parent: string | null = null;
      let made = false;
      for (const part of parts) {
        let f = match(parent, part);
        if (!f) {
          f = { id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join(""), name: part, parentId: parent };
          folders.push(f);
          made = true;
        }
        parent = f.id;
      }
      if (made) await this.setMeta(FOLDERS_KEY, folders);
      return parent;
    });
  }

  /** The folder names' keys of the open data key (made once per key). */
  private names: { key: CryptoKey; keys: NameKeys; segs: Map<string, { seg: string; long: boolean }> } | null = null;
  private async nameKeysNow(): Promise<NameKeys | null> {
    const key = this.vault.dataKey;
    if (!key) return null;
    if (this.names?.key !== key) this.names = { key, keys: await nameKeys(key), segs: new Map() };
    return this.names.keys;
  }

  /**
   * The folder of `.hidden/` a hidden item's file belongs in: its library folder's path, each name encrypted (`sealName`), made when
   * missing (a long name's own `.name` beside it, sealed). `.hidden` itself for an item in no folder, or while the key or the names are not there.
   */
  private async hiddenDir(hash: string): Promise<string> {
    const keys = await this.nameKeysNow();
    const e = await this.lib.entry(hash);
    const id = e && meta(e).folderIds[0];
    if (!keys || !id || (await this.anyBlank())) return ".hidden";
    let dir = ".hidden";
    for (const name of folderPath(await this.lib.folders(), id)) {
      const segs = this.names!.segs;
      const { seg, long } = segs.get(name) ?? (segs.set(name, await sealName(keys, name)), segs.get(name)!);
      dir += `/${seg}`;
      if (long && !(await this.bridge.exists(`${dir}/.name`))) {
        await this.bridge.makeFolder(dir);
        await this.bridge.write(`${dir}/.name`, await this.vault.seal(new TextEncoder().encode(name.normalize("NFC")), { kind: "folderName" }));
      }
    }
    if (dir !== ".hidden") await this.bridge.makeFolder(dir);
    return dir;
  }

  /**
   * Where a hidden item's file belongs: its folder of `.hidden/` (`hiddenDir`), named by its own name encrypted (`sealName`; a long one
   * beside its `<name>.name`, sealed), as a sync tool for encrypted files does: the files and folders stand on their own. Another file
   * there under that name: `-2`, `-3`… before its extension, as in `library/`. Its file itself is free to keep its place.
   * Before the key or the names are there: a random name at the top.
   */
  private async hiddenPath(hash: string): Promise<string> {
    const keys = await this.nameKeysNow();
    const e = await this.lib.entry(hash);
    if (!keys || !e || (await this.anyBlank())) return hiddenFileName();
    const dir = await this.hiddenDir(hash);
    const own = (await this.recOf(hash))?.file ?? null;
    const dot = e.name.lastIndexOf(".");
    const [stem, ext] = dot > 0 ? [e.name.slice(0, dot), e.name.slice(dot)] : [e.name, ""];
    for (let n = 1; n < 10_000; n++) {
      const name = numberedName(stem, n, ext);
      const { seg, long } = await sealName(keys, name);
      const path = `${dir}/${seg}`;
      if (path !== own && (await this.bridge.exists(path))) continue;
      if (long && !(await this.bridge.exists(`${path}.name`))) await this.bridge.write(`${path}.name`, await this.vault.seal(new TextEncoder().encode(name.normalize("NFC")), { kind: "fileName" }));
      return path;
    }
    return hiddenFileName(dir);
  }

  /**
   * Sealed files not where their folder and name say (filed elsewhere, renamed, their folder renamed or moved, or sealed before names
   * and folders were kept so): moved, never sealed again, so a sync tool sees a rename. With the key open and the names there.
   */
  /** Every hidden item's file put in its folder of `.hidden/` (when the key opens: the files sealed before folders were kept there). */
  async placeAllHidden(): Promise<void> {
    // (only those with a random name of before: one changed while locked is placed by the write after opening, which has it pending)
    // (a New key under way: every name is encrypted again, by a rename, before the old key's record goes; stopped half-way, it goes on here)
    const all = await this.vault.sealingAgain();
    const legacy = (await this.lib.recs("sealed")).filter((r) => r.file && (all || /[0-9a-f]{32}\.bin$/.test(r.file))).map((r) => r.hash);
    await this.placeHidden(legacy, true);
  }
  async placeHidden(hashes: readonly string[], shown = false): Promise<void> {
    if (!(await this.nameKeysNow()) || (await this.anyBlank()) || !hashes.length) return;
    const { entries, recs } = await this.lib.rows([...hashes]);
    const moved = new Set<string>();
    let done = 0;
    for (const hash of hashes) {
      // (shown: the busy screen says how far it is, past a few files; see main)
      if (shown) this.onProgress?.(++done, hashes.length, "placing");
      const rec = recs.get(hash);
      // (only an item in the library, whose file is there: a deleted one's file is in the trash, or a file moved outside the app is
      // found by the next look through the folder; moving what is not there failed every write after it)
      if (!rec?.ext || !isHiddenFile(rec.file) || entries.get(hash)?.state !== "active") continue;
      const from = rec.file!;
      if (!(await this.bridge.exists(from))) continue;
      const to = await this.hiddenPath(hash);
      if (to === from) continue;
      await this.setMeta(MOVING_KEY, { hash, from, to } satisfies Moving);
      await this.bridge.rename(from, to);
      await this.setFile(hash, (r) => r.ext === 1 && r.file === from, to);
      await this.setMeta(MOVING_KEY, null);
      if (await this.bridge.exists(`${from}.name`)) await this.bridge.erase(`${from}.name`); // (a long name's: the new one has its own)
      await this.pruneHidden(from);
      moved.add(hash);
    }
    if (shown) this.onProgress?.(hashes.length, 0, "placing");
    // (the sealed index names the files: written again for them, with the parts)
    if (moved.size) await this.writeJson(moved);
  }

  /** A hidden file's name and library folders, as its place in `.hidden/` says them (null name: a random one, sealed before names were kept so). */
  private async placeOf(file: string): Promise<{ name: string | null; folders: string[] }> {
    const keys = await this.nameKeysNow();
    const seg = file.slice(file.lastIndexOf("/") + 1);
    let name: string | null = null;
    if (keys && SEALED_DIR_RE.test(seg)) {
      if (!seg.startsWith("0")) name = await openName(keys, seg);
      else {
        const sealed = await this.bridge.read(`${file}.name`);
        const opened = sealed && (await this.vault.openItem(sealed as Uint8Array<ArrayBuffer>).catch(() => null));
        name = opened ? new TextDecoder().decode(opened.bytes) : null;
      }
    }
    const dir = parentOf(file);
    return { name, folders: dir === ".hidden" ? [] : await this.dirNames(dir) };
  }

  /** The files of `.trash/` for a mode (see FolderSync.trashList). Sealed ones only with the key open, under their own names. */
  async trashList(hidden: boolean): Promise<TrashFile[]> {
    if (!hidden) return (await this.bridge.tree(TRASH_SHOWN).catch(() => [])).filter((f) => !UNFINISHED_FILE.test(f.path)).map((f) => ({ path: f.path, name: f.path.slice(f.path.lastIndexOf("/") + 1), size: f.size }));
    if (!(await this.nameKeysNow())) return [];
    const out: TrashFile[] = [];
    for (const f of await this.bridge.tree(TRASH_SEALED).catch(() => [])) {
      if (UNFINISHED_FILE.test(f.path) || f.path.endsWith(".name") || f.path.endsWith(".json") || f.path.includes("/thumbnails/")) continue;
      out.push({ path: f.path, name: (await this.placeOf(f.path.slice(".trash/".length))).name ?? "Encrypted file", size: f.size });
    }
    return out;
  }

  /** Only a trashed file of its own kind: a path outside these two is no file of the trash, and a sealed one needs the key. */
  private async openTrashed(path: string): Promise<Uint8Array<ArrayBuffer> | null> {
    if (!isSafeRelativePath(path)) return null;
    const bytes = await this.bridge.read(path);
    if (!bytes) return null;
    if (path.startsWith(`${TRASH_SHOWN}/`)) return bytes as Uint8Array<ArrayBuffer>;
    if (!path.startsWith(`${TRASH_SEALED}/`)) return null;
    return (await this.vault.openItem(bytes as Uint8Array<ArrayBuffer>).catch(() => null))?.bytes ?? null;
  }
  /** The SHA-256 of a trashed file too big to read into the page; null when it does not open. */
  private async trashedBigHash(path: string, size: number): Promise<string | null> {
    if (!isSafeRelativePath(path)) return null;
    if (path.startsWith(`${TRASH_SHOWN}/`)) return this.bridge.hash(path);
    if (!path.startsWith(`${TRASH_SEALED}/`)) return null;
    const opened = await this.vault.openAt(this.rawAt(path, size));
    return opened && hashOf(opened.file).catch(() => null);
  }
  async trashRead(path: string): Promise<Blob | null> {
    if (await this.bigSize(path)) return null; // (its tile: too big to show from here)
    const bytes = await this.openTrashed(path);
    return bytes && new Blob([bytes]);
  }

  /**
   * A trashed file back where it was: its item taken up again when the library still has it (deleted), or the file found by the next look otherwise. Checked first, moved
   * in one step, never over another file. How it went, and the file's new place.
   */
  async trashRestore(path: string): Promise<{ result: "restored" | "already" | "shut"; file?: string; name?: string }> {
    const big = await this.bigSize(path);
    const bytes = big ? null : await this.openTrashed(path);
    const hash = big ? await this.trashedBigHash(path, big) : bytes && (await sha256Hex(bytes.buffer));
    if (!hash) return { result: "shut" };
    const sealed = path.startsWith(`${TRASH_SEALED}/`);
    const entry = await this.lib.entry(hash);
    const rec = await this.lib.rec(hash);
    if (entry?.state === "active" && rec?.file && (await this.bridge.exists(rec.file))) return { result: "already", name: entry.name };
    const place = path.slice(".trash/".length);
    const dir = parentOf(place);
    await this.bridge.makeFolder(dir);
    let target: string;
    if (sealed) {
      // (a long folder's name is kept beside it: it comes along)
      let at = ".hidden";
      for (const part of dir.split("/").slice(1)) {
        at += `/${part}`;
        if (part.startsWith("0") && !(await this.bridge.exists(`${at}/.name`))) {
          const named = await this.bridge.read(`.trash/${at}/.name`);
          if (named) await this.bridge.write(`${at}/.name`, named as Uint8Array<ArrayBuffer>);
        }
      }
      target = (await this.bridge.exists(place)) ? hiddenFileName(dir) : place;
    } else {
      const { stem, ext } = splitName(place.slice(dir.length + 1));
      target = await freePath(dir, stem, ext.slice(1), (p) => this.bridge.exists(p));
    }
    await this.bridge.rename(path, target);
    if (sealed && (await this.bridge.exists(`${path}.name`))) await this.bridge.rename(`${path}.name`, `${target}.name`);
    for (let d = parentOf(path); d.startsWith(".trash/") && d.split("/").length > 2; d = parentOf(d)) if (!(await this.bridge.removeEmptyFolder(d))) break;
    if (entry && rec) {
      await this.setFile(hash, () => true, target);
      if (entry.state !== "active") await this.lib.serial(() => this.lib.apply([{ t: "entry", hash, v: { ...entry, state: "active", deletedAt: null } }]));
    } else if (sealed) {
      // (no item names it: taken back at once, as a backup's are; no entry is on its way)
      await this.setMeta(NO_WAIT_KEY, [...((await this.metaOf<string[]>(NO_WAIT_KEY)) ?? []), target]);
    }
    return { result: "restored", file: target };
  }

  /** Erased for good, with what it leaves behind in the trash. */
  async trashErase(path: string): Promise<void> {
    if (!isSafeRelativePath(path) || !(path.startsWith(`${TRASH_SHOWN}/`) || path.startsWith(`${TRASH_SEALED}/`))) return;
    await this.bridge.erase(path);
    if (path.startsWith(`${TRASH_SEALED}/`)) await this.bridge.erase(`${path}.name`);
    for (let d = parentOf(path); d.startsWith(".trash/") && d.split("/").length > 2; d = parentOf(d)) if (!(await this.bridge.removeEmptyFolder(d))) break;
  }

  /** The library folder names a folder of `.hidden/` stands for: its encrypted ones opened (a long one from its `.name`), a person's own as they are. */
  private async dirNames(dir: string): Promise<string[]> {
    const keys = await this.nameKeysNow();
    const out: string[] = [];
    let at = ".hidden";
    for (const part of dir.split("/").slice(1)) {
      at += `/${part}`;
      let name: string | null = null;
      if (keys && SEALED_DIR_RE.test(part)) {
        if (!part.startsWith("0")) name = await openName(keys, part);
        else {
          const sealed = await this.bridge.read(`${at}/.name`);
          const opened = sealed && (await this.vault.openItem(sealed as Uint8Array<ArrayBuffer>).catch(() => null));
          name = opened ? new TextDecoder().decode(opened.bytes) : null;
        }
      }
      out.push(name ?? part);
    }
    return out;
  }

  /** The folders in `.hidden/` a sealed or erased file left empty are removed: their names are readable. */
  private async pruneHidden(file: string): Promise<void> {
    for (let d = parentOf(file); d.startsWith(".hidden/"); d = parentOf(d)) {
      // (a long name's folder keeps its `.name`: it goes once nothing else is in the folder)
      if ((await this.bridge.list(d)).includes(".name") && !(await this.bridge.tree(d)).length) await this.bridge.erase(`${d}/.name`);
      if (!(await this.bridge.removeEmptyFolder(d))) break;
    }
  }

  /** The library folder of a folder put in `.hidden/` (`parts`: its names from the top), made hidden when missing (with its parents). */
  private async hiddenFolderFor(parts: readonly string[]): Promise<string> {
    return this.lib.serial(async () => {
      const folders = await this.lib.folders();
      let parent: string | null = null;
      let made = false;
      for (const name of parts) {
        let f = folders.find((g) => g.parentId === parent && g.name.toLowerCase() === name.toLowerCase());
        if (!f) {
          f = { id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join(""), name, parentId: parent, hidden: true };
          folders.push(f);
          made = true;
        }
        parent = f.id;
      }
      if (made) await this.setMeta(FOLDERS_KEY, folders);
      return parent!;
    });
  }

  /** A move the app stopped in the middle of: the stored original follows the file to wherever it is now. */
  private async finishMove(): Promise<void> {
    const m = (await this.metaOf<Moving>(MOVING_KEY).catch(() => undefined)) ?? null;
    if (!m) return;
    // A file being sealed when the app stopped, with its readable original still there, is proven first (read back and opened):
    // unproven, or while the key is locked, the sealed one goes and the readable one stays, to be sealed again with the next write.
    const source = m.from === "" || (await this.bridge.exists(m.from));
    if (isHiddenFile(m.to) && source && (await this.bridge.exists(m.to)) && !(await this.sealedHolds(m.to, m.hash))) await this.bridge.erase(m.to);
    else if (await this.bridge.exists(m.to)) {
      await this.setFile(m.hash, (r) => r.ext === 1 && r.file === m.from, m.to);
      // Sealed or opened: the file it came from (readable, or sealed) is erased once the new one is there.
      if ((isHiddenFile(m.from) || isHiddenFile(m.to)) && (await this.recOf(m.hash))?.file === m.to) await this.bridge.erase(m.from);
    }
    await this.setMeta(MOVING_KEY, null);
  }

  /** Whether a sealed file opens, with the key in memory, into the bytes of `hash` (false while locked). */
  private async sealedHolds(file: string, hash: string): Promise<boolean> {
    const big = await this.bigSize(file);
    if (big) {
      const opened = await this.vault.openAt(this.rawAt(file, big));
      return !!opened && (await hashOf(opened.file).catch(() => null)) === contentOf(hash);
    }
    const sealed = await this.bridge.read(file);
    const bytes = sealed && (await this.vault.open(sealed as Uint8Array<ArrayBuffer>));
    return !!bytes && (await sha256Hex(bytes.buffer)) === contentOf(hash);
  }

  /** Move an item's file to the first free place for its name (a sealed one is opened back into it). */
  private async place(m: { hash: string; from: string | null; dir: string; base: string; ext: string }, taken: Set<string>, emptied: Set<string>, failed: string[]): Promise<void> {
    const target = await this.freeTarget(m.dir, m.base, m.ext, taken);
    // (its name before the move: the move renames the item to its file's new name, and links to it in notes are written with the old one)
    const was = (await this.lib.entry(m.hash).catch(() => undefined))?.name;
    try {
      if (isHiddenFile(m.from)) {
        // Shown again: opened, proven, written to its place, and only then the sealed file erased.
        const from = m.from!;
        await this.setMeta(MOVING_KEY, { hash: m.hash, from, to: target } satisfies Moving);
        const [sealedSize] = await this.bridge.sizes([from]);
        const big = sealedSize && sealedSize > WINDOW ? sealedSize : null; // (past a window: a part at a time, never held whole)
        if (big) {
          // (a part at a time: its chunks are checked as they are opened, and its hash read from the disk before it is put in its place)
          const opened = await this.vault.openAt(this.rawAt(from, big));
          if (!opened) throw new Error("a hidden file did not open with the key");
          await writeProven(this.bridge.stream, await this.bridge.stream.begin(target), opened.file, contentOf(m.hash));
        } else {
          const sealed = await this.bridge.read(from);
          const bytes = sealed && (await this.vault.open(sealed as Uint8Array<ArrayBuffer>));
          if (!bytes || (await sha256Hex(bytes.buffer)) !== contentOf(m.hash)) throw new Error("a hidden file did not open with the key");
          await externalFolder.write(contentOf(m.hash), new Blob([bytes]), target);
        }
        await this.setFile(m.hash, (r) => r.ext === 1 && r.file === from, target);
        await this.bridge.erase(from);
        await this.setMeta(MOVING_KEY, null);
      } else if (m.from) {
        // The move is noted first: if the app stops between the rename and the stored original's new place, start-up finishes it.
        await this.setMeta(MOVING_KEY, { hash: m.hash, from: m.from, to: target } satisfies Moving);
        await this.bridge.rename(m.from, target);
        // (told first, with its name and place before: renaming the item to its file's name reports it too, from its new place)
        if (was !== undefined) this.movedOutside({ hash: m.hash, name: was, path: m.from });
        await this.setFile(m.hash, (r) => r.ext === 1 && r.file === m.from, target);
        await this.setMeta(MOVING_KEY, null);
        this.unplaced.delete(m.hash);
        taken.delete(m.from.toLowerCase());
        emptied.add(parentOf(m.from));
        // (every move the app makes is followed by the links to it in notes: a setting turned off (Keep file names renames files and the
        // folders' spelling on disk, My Pictures to my_pictures), a file leaving the root for its kind's folder, a library folder renamed, moved
        // or deleted. A move the library also reports is followed twice, the second finding nothing left to change.)
      }
    } catch (e) {
      taken.delete(target.toLowerCase());
      if (/ENOENT|no such file/i.test((e as Error).message)) return; // its file is gone (moved outside the app): left as it is
      failed.push((e as Error).message);
      this.unplaced.add(m.hash); // (tried again with the next write, though nothing new was done to its item)
    } finally {
      externalFolder.release(target);
    }
  }

  /**
   * Write a file only the app's storage holds (a backup's import) to its place without waiting for the disk, and check it there by
   * its content. What `keepWritten` needs once the disk has it, or null (nothing to write, or it failed: tried again later).
   */
  private async writeNew(m: { hash: string; dir: string; base: string; ext: string }, taken: Set<string>, failed: string[]): Promise<Written | null> {
    const target = await this.freeTarget(m.dir, m.base, m.ext, taken);
    try {
      const rec = await idbGet<AssetRecord>(this.db, "assets", m.hash); // (bytes only the page's storage holds)
      if (!rec || rec.ext) {
        externalFolder.release(target);
        taken.delete(target.toLowerCase());
        return null;
      }
      await this.bridge.write(target, new Uint8Array(await rec.blob.arrayBuffer()), { durable: false });
      if ((await this.bridge.hash(target)) !== contentOf(m.hash)) throw new Error(`${target} was not written whole`);
      return { hash: m.hash, file: target, size: rec.blob.size };
    } catch (e) {
      externalFolder.release(target);
      taken.delete(target.toLowerCase());
      failed.push((e as Error).message);
      return null;
    }
  }

  /**
   * An import's originals, written into `library/` by kind and name (the next write of the library moves each one to its library
   * folder) without waiting for the disk each time, checked by their content, then made sure on the disk at once. The file of each one
   * written; one that failed is left out (the import keeps it in the app's storage, and it is written later as any).
   */
  /** A file too big to read into the page, imported: copied into `library/` a part at a time, with nothing left when the library has its content already (`path` null). */
  async importBig(file: Blob & { name?: string }): Promise<{ hash: string; path: string | null }> {
    const name = file.name ?? "";
    const kept = keptFile(name, "", file.type);
    const target = await this.freeTarget(libraryDir([], file.type, name), kept.base, kept.ext, new Set());
    const stream = this.bridge.stream;
    try {
      const id = await stream.begin(target);
      const got = await pipeInto(stream, id, file);
      if (got.size !== file.size) {
        await stream.abort(id);
        throw new Error("the file written did not read back the same");
      }
      const rec = await this.recOf(got.hash);
      if (rec?.ext && rec.file && (await this.bridge.exists(rec.file))) {
        await stream.abort(id);
        return { hash: got.hash, path: null };
      }
      await stream.commit(id);
      return { hash: got.hash, path: target };
    } finally {
      externalFolder.release(target);
    }
  }

  async writeOriginals(batch: readonly AssetRecord[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const taken = new Set<string>();
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < batch.length) {
        const a = batch[next++]!;
        const kept = keptFile(a.name, "", a.type);
        const target = await this.freeTarget(libraryDir([], a.type, a.name), kept.base, kept.ext, taken);
        try {
          if (a.size > MAX_IMPORT_BYTES) await writeProven(this.bridge.stream, await this.bridge.stream.begin(target), a.blob, a.hash);
          else {
            await this.bridge.write(target, new Uint8Array(await a.blob.arrayBuffer()), { durable: false });
            if ((await this.bridge.hash(target)) !== a.hash) throw new Error(`${target} was not written whole`);
          }
          out.set(a.hash, target);
        } catch {
          taken.delete(target.toLowerCase());
        } finally {
          externalFolder.release(target);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL_WRITES, batch.length) }, worker));
    if (out.size) await this.bridge.syncFiles([...out.values()]);
    return out;
  }

  /** The files `writeNew` wrote are made sure on the disk, then the app's storage keeps only where each one is (one transaction). */
  private async keepWritten(written: Written[]): Promise<void> {
    if (!written.length) return;
    try {
      await this.bridge.syncFiles(written.map((w) => w.file));
      for (const w of written) await this.setFile(w.hash, (r) => !r.ext && r.blob.size === w.size, w.file);
    } finally {
      for (const w of written) externalFolder.release(w.file);
    }
  }

  /**
   * A file only the app's storage holds that is already in its place, with its content (written before the app stopped, its record
   * not kept): it is taken as it is, never written a second time beside itself. Whether it was.
   */
  private async adoptWritten(m: { hash: string; dir: string; base: string; ext: string }, taken: Set<string>): Promise<boolean> {
    let found: string | null = null;
    await freePath(m.dir, m.base, m.ext, async (p) => {
      if (taken.has(p.toLowerCase()) || externalFolder.claimed(p)) return true; // (another item's)
      if (!(await this.bridge.exists(p))) return false; // the first free name: nothing was written for it
      if ((await this.bridge.hash(p)) !== contentOf(m.hash)) return true;
      found = p;
      return false;
    });
    if (!found || !externalFolder.claim(found)) return false;
    try {
      taken.add((found as string).toLowerCase());
      await this.setFile(m.hash, (r) => !r.ext, found);
      return true;
    } finally {
      externalFolder.release(found);
    }
  }

  /** A file of the workspace folder as it lies, read a part at a time. */
  private rawAt(path: string, size: number): DiskFile {
    return new DiskFile(async (from, to) => {
      const got = await this.bridge.part(path, from, to);
      if (!got) throw new Error(`${path} is not there`);
      return got;
    }, size);
  }

  /** The size of a file too big to read into the page, or null when it is not one. */
  private async bigSize(path: string): Promise<number | null> {
    const [size] = await this.bridge.sizes([path]);
    return size && size > MAX_IMPORT_BYTES ? size : null;
  }

  /**
   * `seal` for a file too big to read into the page, a part at a time. It is opened back from the disk and its hash proven before it is put in
   * its place; only then the readable file is erased. A failure leaves it as it was, with nothing at the sealed place.
   */
  private async sealBig(rec: AssetRecord, hash: string, name: string, failed: string[]): Promise<void> {
    const stream = this.bridge.stream;
    let id: string | null = null;
    try {
      if (!rec.ext || !rec.file) throw new Error(`“${rec.name}” has no file in the workspace folder`);
      // Proven at native speed: the copy on disk opens with the key, chunk by chunk, into exactly the bytes read and sealed; and the file
      // is still the item's once that is done (its SHA-256, read by the main process).
      await this.setMeta(MOVING_KEY, { hash, from: rec.file, to: name } satisfies Moving);
      const writing = (id = await stream.begin(name));
      const digests = chunkDigests();
      await this.vault.sealTo(this.rawAt(rec.file, rec.size), { hash: contentOf(hash) }, (b) => stream.append(writing, b), digests.seen);
      const written = await stream.finish(writing, false);
      const back = await this.vault.openAt(new DiskFile((from, to) => stream.read(writing, from, to), written.size));
      if (!back || back.file.size !== rec.size || !(await sameChunks(back.file, await digests.all()))) throw new Error("the sealed file did not open back the same");
      if ((await this.bridge.hash(rec.file)) !== contentOf(hash)) throw new Error("the file is not what the library says, or changed while it was being hidden");
      await stream.commit(writing);
      id = null;
      await this.setFile(hash, (r) => r.ext === 1 && r.file === rec.file, name);
      await this.bridge.erase(rec.file);
      await this.pruneHidden(rec.file);
      const tx = this.db.transaction("thumbs", "readwrite");
      tx.objectStore("thumbs").delete(hash);
      await done(tx);
      await this.setMeta(MOVING_KEY, null);
    } catch (e) {
      if (id) await stream.abort(id).catch(() => undefined);
      await this.setMeta(MOVING_KEY, null).catch(() => undefined);
      failed.push((e as Error).message);
    }
  }

  /**
   * Hide an original: sealed with the key into `.hidden/<random>.bin`, read back and opened to prove it, then the readable copy
   * erased (never put in `.trash/`) and its thumbnail dropped. A failure leaves it as it was.
   */
  private async seal(hash: string, failed: string[]): Promise<void> {
    const rec = await this.recOf(hash);
    if (!rec || isHiddenFile(rec.file)) return;
    const name = await this.hiddenPath(hash);
    // (a file past a window is sealed a part at a time, never held whole: memory stays flat at any size)
    if (rec.ext && rec.file && rec.size > WINDOW) return this.sealBig(rec, hash, name, failed);
    try {
      const bytes = rec.ext ? await this.bridge.read(rec.file ?? "") : new Uint8Array(await rec.blob.arrayBuffer());
      if (!bytes || (await sha256Hex((bytes as Uint8Array<ArrayBuffer>).slice().buffer)) !== contentOf(hash)) throw new Error("the file is not what the library says");
      await this.setMeta(MOVING_KEY, { hash, from: rec.ext ? rec.file! : "", to: name } satisfies Moving);
      // (only its content's hash inside: its name and folders are its path; tags, notes… are in the sealed index, so a change of them never writes the file)
      await this.bridge.write(name, await this.vault.seal(bytes as Uint8Array<ArrayBuffer>, { hash: contentOf(hash) }));
      const back = await this.bridge.read(name);
      const opened = back && (await this.vault.open(back as Uint8Array<ArrayBuffer>));
      if (!opened || (await sha256Hex(opened.buffer)) !== contentOf(hash)) {
        await this.bridge.erase(name);
        throw new Error("the sealed file did not open back the same");
      }
      await this.setFile(hash, (r) => (rec.ext ? r.ext === 1 && r.file === rec.file : !r.ext), name);
      if (rec.ext && rec.file) (await this.bridge.erase(rec.file), await this.pruneHidden(rec.file));
      const tx = this.db.transaction("thumbs", "readwrite");
      tx.objectStore("thumbs").delete(hash);
      await done(tx);
      await this.setMeta(MOVING_KEY, null);
    } catch (e) {
      failed.push((e as Error).message);
    }
  }

  /** The first free `<dir>/<base>[-n].<ext>`, claimed (a new original being imported at the same time never takes it). */
  private async freeTarget(dir: string, base: string, ext: string, taken: Set<string>): Promise<string> {
    for (;;) {
      const target = await freePath(dir, base, ext, async (p) => taken.has(p.toLowerCase()) || externalFolder.claimed(p) || (await this.bridge.exists(p)));
      if (!externalFolder.claim(target)) continue;
      taken.add(target.toLowerCase());
      return target;
    }
  }

  /**
   * Point the stored original at its new file, when it is still what `still` says (else nothing changes). Bytes the page's storage
   * held (an import's, now written out) are let go there once the library's record names the file.
   */
  /**
   * Keep file names: two items of one name in one place, and the file of the later one is `name-2`: the item takes that name, so the app says
   * what the disk says. (Links in notes stay: `[[name]]` now names the other, as it does in any other app reading the folder.)
   */
  private nameFollowsFile(hash: string, file: string): Promise<void> {
    return this.namesFollowFiles([{ hash, file }]);
  }

  /** Items take their files' names (`nameOnDisk`), all in one write: a library from before, whose names differ from its files' tidy names, changes in one step. */
  private async namesFollowFiles(files: ReadonlyArray<{ hash: string; file: string }>): Promise<void> {
    const shown = files.filter((f) => !isHiddenFile(f.file));
    if (!shown.length) return;
    await this.lib.serial(async () => {
      const ops: LibraryOp[] = [];
      const renamed: Array<{ hash: string; name: string; path: string }> = [];
      for (const { hash, file } of shown) {
        const entry = await this.lib.entry(hash);
        const name = entry && nameOnDisk(entry, file);
        if (name) ops.push({ t: "entry", hash, v: { ...entry, name } }), renamed.push({ hash, name: entry.name, path: file });
      }
      if (!ops.length) return;
      await this.lib.apply(ops);
      // (an item that took its file's name: `[[its old name]]` in notes follows it)
      for (const r of renamed) this.movedOutside(r);
      // (many at once: one redraw)
      if (this.namesTimer) clearTimeout(this.namesTimer);
      this.namesTimer = setTimeout(() => this.onNamesChanged?.(), 150);
    });
  }

  private async setFile(hash: string, still: (r: AssetRecord) => boolean, file: string): Promise<void> {
    await this.setFileRecord(hash, still, file);
    await this.nameFollowsFile(hash, file);
  }

  private setFileRecord(hash: string, still: (r: AssetRecord) => boolean, file: string): Promise<void> {
    return this.lib.serial(async () => {
      const cur = await this.lib.rec(hash);
      if (cur) return void (still(cur) && (await this.lib.apply([{ t: "rec", hash, v: storedStub({ ...cur, ext: 1, file }) }])));
      const held = await idbGet<AssetRecord>(this.db, "assets", hash).catch(() => undefined);
      if (!held || !still(held)) return;
      await this.lib.apply([{ t: "rec", hash, v: storedStub({ ...held, hash, size: held.blob.size, blob: new Blob([]), ext: 1, file }) }]);
      const tx = this.db.transaction("assets", "readwrite", { durability: "strict" });
      tx.objectStore("assets").delete(hash);
      await done(tx);
    });
  }

  /** `read`, for some items only. */
  private async readSome(hashes: ReadonlySet<string>): Promise<LibraryRead> {
    const [rows, folders] = await Promise.all([this.lib.rows([...hashes]), this.lib.folders()]);
    for (const h of hashes) {
      if (rows.recs.has(h)) continue;
      const held = await idbGet<AssetRecord>(this.db, "assets", h).catch(() => undefined);
      if (held) rows.recs.set(h, { ...held, hash: h });
    }
    return { entries: [...rows.entries.values()], recs: rows.recs, seen: rows.seen, folders };
  }

  /** Every entry and record (and the bytes' records an import has not written out yet: their `Blob` is not read here), the folders. */
  private async read(): Promise<LibraryRead> {
    const [entries, recs, folders] = await Promise.all([this.lib.entries(), this.lib.recs(), this.lib.folders()]);
    const byHash = new Map(recs.map((r) => [r.hash, r]));
    const tx = this.db.transaction("assets", "readonly");
    for (const k of (await req(tx.objectStore("assets").getAllKeys())) as string[]) {
      if (byHash.has(k)) continue;
      const r = await idbGet<AssetRecord>(this.db, "assets", k).catch(() => undefined);
      if (r) byHash.set(k, { ...r, hash: k });
    }
    // (seen marks only where a hidden item may need sealing again: read with its rows)
    const sealed = entries.filter((e) => e.hidden && isHiddenFile(byHash.get(e.hash)?.file)).map((e) => e.hash);
    return { entries, recs: byHash, seen: (await this.lib.rows(sealed)).seen, folders };
  }

  /**
   * Write the library's files (in the main process, from the library: `LibraryCalls.write`): the parts of `only`'s items, or all of
   * them, the index, `library.json` for a small library. Then the sealed index from the hidden items (with the key open).
   */
  private async writeJson(asked?: ReadonlySet<string>): Promise<void> {
    const blank = await this.anyBlank();
    // (the sealed index is written whole: until the hidden items have all been read here, a write of some would leave the others out of it)
    const only = asked && this.hiddenRead ? asked : undefined;
    this.hiddenRead = true;
    const r = await this.lib.serial(() => this.lib.calls.write(only ? [...only] : null, libraryTesting.compatMax, blank));
    if (!only) this.partsMissing = false;
    this.lastText = r.compat;
    const sealed = (r.sealed as LibraryItem[]).sort((a, b) => (a.hash < b.hash ? -1 : 1));
    if (only) {
      const now = new Map(sealed.map((i) => [i.hash, i]));
      for (const h of only) (now.has(h) ? this.hiddenItems.set(h, now.get(h)!) : this.hiddenItems.delete(h));
    } else this.hiddenItems = new Map(sealed.map((i) => [i.hash, i]));
    const folders = await this.lib.folders();
    const shown = visibleFolders(folders);
    const index = JSON.stringify([...this.hiddenItems.values()].sort((a, b) => (a.hash < b.hash ? -1 : 1)));
    const sealedFolders = JSON.stringify(folders.filter((f) => !shown.includes(f)));
    const sealing = !!this.vault.dataKey && !blank;
    if (sealing && (index !== this.lastIndex || sealedFolders !== this.lastFolders || this.vault.indexWaiting) && (index !== "[]" || sealedFolders !== "[]" || (await this.vault.state()) !== "none")) {
      await this.vault.writeIndex(index, sealedFolders);
      await this.setMeta(INDEXED_KEY, [...this.hiddenItems.keys(), ...folders.filter((f) => !shown.includes(f)).map((f) => `folder:${f.id}`)]);
    }
    if (this.vault.dataKey) (this.lastIndex = index), (this.lastFolders = sealedFolders);
    // (the folders are now what the files say: with the hidden ones only when the sealed index was written; a folder hidden while locked
    // is not in it yet, and stays this device's until it is, instead of being dropped when the key opens an older index)
    this.state = { ...this.state, folders: canonFolders(sealing ? folders : shown) }; // (the folders seen on disk kept: without them a folder deleted outside was never noticed)
    await this.setMeta(STATE_KEY, this.state);
  }
  /** The workspace's split of its library into parts (Settings > Storage): 16, 256 or 4,096 parts. */
  async partSplit(): Promise<1 | 2 | 3> {
    const v = await this.lib.calls.meta(PART_SPLIT);
    return v === 1 || v === 3 ? v : 2;
  }
  /** How many items the library has (not deleted). */
  async itemCount(): Promise<number> {
    return (await this.lib.entries("active")).length;
  }
  /** Split it another way: every part is written again (and the old ones removed) with the next write, which this asks for. */
  async setPartSplit(split: 1 | 2 | 3): Promise<void> {
    await this.lib.serial(() => this.lib.apply([{ t: "meta", k: PART_SPLIT, v: split }]));
    this.partsMissing = true;
  }
  /** The library's index or a part of it was not in the folder when it was read: the next write writes them all (see `rereadMain`). */
  partsMissing = false;
  /** The hidden items sealed, as last written. */
  private hiddenItems = new Map<string, LibraryItem>();
  /** Whether `hiddenItems` holds them all: after the first whole write. */
  private hiddenRead = false;
}
