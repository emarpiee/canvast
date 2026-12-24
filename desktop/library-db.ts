import { randomUUID } from "node:crypto";
/**
 * The desktop build's library (SQLite, main process, ADR 0177): the two stores the browser build keeps in IndexedDB, `assetCatalog`
 * (entries) and the records of `assets` (where each original's file is; never bytes), and what this device last read or wrote of each
 * item in the folder (`seen`, a fingerprint of its line). The part files in `.canvast/library/` stay the truth the devices share;
 * this is this device's working copy, made again from them when it is gone. A library of a million items is read here, not in the page.
 */
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import type { AssetFolder, CatalogEntry } from "../src/assets/asset-catalog";
import { FOLDERS_KEY, visibleFolders } from "../src/assets/asset-catalog";
import type { AssetRecord } from "../src/assets/asset-library";
import type { LibraryItem } from "../src/storage/library-mirror";
import type { LibraryOp } from "../src/storage/desktop-bridge";
export type { LibraryOp };
import { LIBRARY_INDEX, LIBRARY_JSON, LIBRARY_JSON_FORMAT, PART_SPLIT, entryOf, recStubOf, itemOf, libraryJsonText, libraryPartText, mergeItems, partKey, partPath, readItem, seen } from "../src/storage/library-mirror";
import { isHiddenFile } from "../src/storage/hidden-vault";

export type LibraryDb = InstanceType<typeof Database>;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS entries (
  hash TEXT PRIMARY KEY, state TEXT NOT NULL, imported INTEGER NOT NULL, name TEXT NOT NULL, folder TEXT, favorite INTEGER NOT NULL,
  hidden INTEGER NOT NULL, size INTEGER NOT NULL, type TEXT NOT NULL, tags TEXT NOT NULL, json TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS entries_listed ON entries(state, imported);
CREATE INDEX IF NOT EXISTS entries_folder ON entries(folder);
CREATE TABLE IF NOT EXISTS recs (hash TEXT PRIMARY KEY, file TEXT, json TEXT NOT NULL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS recs_file ON recs(file);
CREATE TABLE IF NOT EXISTS seen (hash TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS parts (key TEXT PRIMARY KEY, fp TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS changed (hash TEXT PRIMARY KEY) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS base (hash TEXT PRIMARY KEY, at INTEGER NOT NULL, json TEXT NOT NULL) WITHOUT ROWID;
`;

export function openLibraryDb(file: string): LibraryDb {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL"); // (safe with WAL: a crash may lose the last moments, never corrupts)
  db.pragma("cache_size = -65536");
  db.pragma("secure_delete = ON"); // (a hidden item's name blanked here is overwritten, not left in a free page)
  db.exec(SCHEMA);
  return db;
}

/** A record without its bytes (the database never holds an original). */
const stubOf = (r: AssetRecord): AssetRecord => {
  const { blob: _b, ...rest } = r as AssetRecord & { blob?: Blob };
  return rest as AssetRecord;
};

/** The library's statements, made once per database. */
/** How many changed entries `Library.changes` remembers: a page further behind reads every entry again. */
const CHANGE_LOG = 20_000;

export class Library {
  private readonly s;
  /** This library's own run of changes (a page's copy from another run, or from before a reopen, is never taken for this one's). */
  private epoch = randomUUID();
  /** Changes to entries so far, and the hashes of the last `CHANGE_LOG` of them (`log[0]` is change number `logFrom + 1`). */
  private rev = 0;
  private logFrom = 0;
  private log: string[] = [];

  constructor(readonly db: LibraryDb) {
    this.s = {
      entry: db.prepare<[string], { json: string }>("SELECT json FROM entries WHERE hash = ?"),
      rec: db.prepare<[string], { json: string }>("SELECT json FROM recs WHERE hash = ?"),
      seen: db.prepare<[string], { v: string }>("SELECT v FROM seen WHERE hash = ?"),
      putEntry: db.prepare("INSERT OR REPLACE INTO entries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"),
      delEntry: db.prepare("DELETE FROM entries WHERE hash = ?"),
      putRec: db.prepare("INSERT OR REPLACE INTO recs VALUES (?, ?, ?)"),
      delRec: db.prepare("DELETE FROM recs WHERE hash = ?"),
      putSeen: db.prepare("INSERT OR REPLACE INTO seen VALUES (?, ?)"),
      delSeen: db.prepare("DELETE FROM seen WHERE hash = ?"),
      meta: db.prepare<[string], { v: string }>("SELECT v FROM meta WHERE k = ?"),
      putMeta: db.prepare("INSERT OR REPLACE INTO meta VALUES (?, ?)"),
      delMeta: db.prepare("DELETE FROM meta WHERE k = ?"),
      byFile: db.prepare<[string], { hash: string }>("SELECT hash FROM recs WHERE file = ?"),
      mark: db.prepare("INSERT OR IGNORE INTO changed VALUES (?)"),
      unmark: db.prepare("DELETE FROM changed WHERE hash = ?"),
      base: db.prepare<[string], { json: string }>("SELECT json FROM base WHERE hash = ?"),
      putBase: db.prepare("INSERT OR REPLACE INTO base VALUES (?, ?, ?)"),
    };
  }

  entry(hash: string): CatalogEntry | undefined {
    const r = this.s.entry.get(hash);
    return r ? (JSON.parse(r.json) as CatalogEntry) : undefined;
  }
  rec(hash: string): AssetRecord | undefined {
    const r = this.s.rec.get(hash);
    return r ? (JSON.parse(r.json) as AssetRecord) : undefined;
  }
  seenOf(hash: string): string | undefined {
    return this.s.seen.get(hash)?.v;
  }
  /** The item as the folder had it before this device last changed it (kept a week), or undefined. */
  baseOf(hash: string): LibraryItem | undefined {
    const r = this.s.base.get(hash);
    return r ? readItem(JSON.parse(r.json)) ?? undefined : undefined;
  }
  /** How many characters of an item's hash name its part: 1 (16 parts), 2 (256, the default) or 3 (4,096): the workspace's, from its index. */
  split(): 1 | 2 | 3 {
    const v = this.meta(PART_SPLIT);
    return v === 1 || v === 3 ? v : 2;
  }

  /** Every active entry's JSON, read a row at a time (the library index reads them once). */
  *activeJson(): Iterable<string> {
    for (const [json] of this.db.prepare("SELECT json FROM entries WHERE state = 'active'").raw().iterate() as IterableIterator<[string]>) yield json;
  }

  meta(k: string): unknown {
    const r = this.s.meta.get(k);
    return r ? JSON.parse(r.v) : undefined;
  }
  /** The hash of the record that names `file`, if any. */
  byFile(file: string): string | undefined {
    return this.s.byFile.get(file)?.hash;
  }

  /** Entries, records and seen marks of some items (missing ones left out). */
  get(hashes: readonly string[]): Array<[string, CatalogEntry | null, AssetRecord | null, string | null]> {
    const out: Array<[string, CatalogEntry | null, AssetRecord | null, string | null]> = [];
    for (const h of hashes) {
      const e = this.entry(h) ?? null;
      const r = this.rec(h) ?? null;
      if (e || r) out.push([h, e, r, this.seenOf(h) ?? null]);
    }
    return out;
  }

  /** Every entry (`where` a plain condition on the columns, e.g. "state = 'deleted'"), as one JSON array text: one string crosses to the page, not a million objects. */
  entriesText(where = "1"): string {
    const rows = this.db.prepare<[], { json: string }>(`SELECT json FROM entries WHERE ${where}`).raw().all() as unknown as string[][];
    return `[${rows.map((r) => r[0]).join(",")}]`;
  }
  /** The items changed here since they were last written to the folder: what the folder does not have yet. */
  pending(): string[] {
    return (this.db.prepare("SELECT hash FROM changed").raw().all() as string[][]).map((r) => r[0]!);
  }
  /** Each part's fingerprint as last read or written. */
  parts(): Record<string, string> {
    return Object.fromEntries((this.db.prepare("SELECT key, fp FROM parts").all() as Array<{ key: string; fp: string }>).map((r) => [r.key, r.fp]));
  }
  /**
   * Of `files` (paths found on disk, with their sizes), those no record names as written (a file the app did not put there). A file that
   * is most likely an item's own file renamed or moved (the record's file is not on disk as written, and it is the only one that fits) says
   * which in `was`: the same path in other letter cases (a folder or a file renamed by case only; on a system that ignores case, the name
   * as the disk spells it), else the same file name and size (a folder renamed or moved: its files are taken at once, not each read whole).
   * Compared with case: a case-only rename is a rename, never a file the library already names.
   */
  unnamed<T extends { path: string; size: number }>(files: readonly T[]): Array<T & { was?: string }> {
    const rows = this.db.prepare("SELECT file, json FROM recs WHERE file LIKE 'library/%'").raw().all() as string[][];
    const named = new Set(rows.map((r) => r[0]!));
    const fresh = files.filter((f) => !named.has(f.path));
    if (!fresh.length) return [];
    const onDisk = new Set(files.map((f) => f.path));
    const byCase = new Map<string, string[]>();
    const byNameSize = new Map<string, string[]>();
    const add = (m: Map<string, string[]>, k: string, v: string): void => void (m.get(k) ?? m.set(k, []).get(k)!).push(v);
    for (const [file, json] of rows) {
      if (onDisk.has(file!)) continue; // (its file is where it says: not renamed)
      add(byCase, file!.toLowerCase(), file!);
      let size = -1;
      try {
        size = (JSON.parse(json!) as { size?: number }).size ?? -1;
      } catch {
        // (a record that does not read: no size to match)
      }
      add(byNameSize, `${file!.slice(file!.lastIndexOf("/") + 1)}\n${size}`, file!);
    }
    if (!byCase.size) return fresh;
    // (a name and size several files share, or several gone records, decide nothing: those files are read whole, as before)
    const sizeCount = new Map<string, number>();
    for (const f of fresh) sizeCount.set(`${f.path.slice(f.path.lastIndexOf("/") + 1)}\n${f.size}`, (sizeCount.get(`${f.path.slice(f.path.lastIndexOf("/") + 1)}\n${f.size}`) ?? 0) + 1);
    const taken = new Set<string>();
    return fresh.map((f) => {
      const twin = byCase.get(f.path.toLowerCase());
      if (twin?.length === 1 && !taken.has(twin[0]!)) return (taken.add(twin[0]!), { ...f, was: twin[0]! });
      const key = `${f.path.slice(f.path.lastIndexOf("/") + 1)}\n${f.size}`;
      const same = byNameSize.get(key);
      if (same?.length === 1 && sizeCount.get(key) === 1 && !taken.has(same[0]!)) return (taken.add(same[0]!), { ...f, was: same[0]! });
      return f;
    });
  }
  /** Whether a record names a file under the folder `dir`. */
  holds(dir: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM recs WHERE file > ? AND file < ? LIMIT 1").get(`${dir}/`, `${dir}0`);
  }
  /** The records with no entry (an interrupted write), as JSON array text. */
  orphansText(): string {
    const rows = this.db.prepare("SELECT r.json FROM recs r LEFT JOIN entries e ON e.hash = r.hash WHERE e.hash IS NULL").raw().all() as string[][];
    return `[${rows.map((r) => r[0]).join(",")}]`;
  }
  /** Every record, as one JSON array text. */
  recsText(sealedOnly = false): string {
    const rows = this.db.prepare(`SELECT json FROM recs${sealedOnly ? " WHERE file LIKE '.hidden/%'" : ""}`).raw().all() as unknown as string[][];
    return `[${rows.map((r) => r[0]).join(",")}]`;
  }

  /** Apply changes in one transaction (all or nothing). */
  apply(ops: readonly LibraryOp[]): void {
    this.db.transaction(() => {
      for (const op of ops) this.one(op);
    })();
    // Hidden items' names blanked (Settings > Privacy): the log of earlier pages, which still holds them, is emptied at once.
    if (ops.some((o) => o.t === "meta" && o.k === "hiddenBlanked")) this.db.pragma("wal_checkpoint(TRUNCATE)");
  }

  /**
   * The entries changed since change number `since` of run `epoch` (each once), and the number now: what a page's copy of the entries
   * needs to be current (B27: a page read every entry again after each change). `hashes` null: read them all (another run, or too far behind).
   */
  changes(since: number, epoch: string): { epoch: string; rev: number; hashes: string[] | null } {
    const known = epoch === this.epoch && Number.isSafeInteger(since) && since >= this.logFrom && since <= this.rev;
    return { epoch: this.epoch, rev: this.rev, hashes: known ? [...new Set(this.log.slice(since - this.logFrom))] : null };
  }

  /** The memory the database keeps for pages read before, let go (read from the disk again when needed). */
  shrink(): void {
    this.db.pragma("shrink_memory");
  }

  /** Everything erased: a new run of changes, so no page's copy is taken for what is here now. */
  reset(): void {
    this.db.exec("DELETE FROM entries; DELETE FROM recs; DELETE FROM seen; DELETE FROM parts; DELETE FROM meta; DELETE FROM changed; DELETE FROM base;");
    this.epoch = randomUUID();
    this.rev = this.logFrom = 0;
    this.log = [];
  }

  /** Told of each change made (the view's lists and the missing files follow it). */
  readonly listeners: Array<(op: LibraryOp) => void> = [];

  /** One change; `mark`: made here (the page's), so the folder does not have it yet (`changed`, until written). */
  private one(op: LibraryOp, mark = true): void {
    for (const fn of this.listeners) fn(op);
    const s = this.s;
    // (a change made here to an item as the folder has it: what it was is kept a while, so a change of it on another device before
    // they sync is combined with this one, not lost: `mergeItems`, B94)
    if (mark && op.t === "entry" && op.v) {
      const cur = this.entry(op.hash);
      const was = cur && JSON.stringify(itemOf(cur, this.rec(op.hash)));
      if (was && this.seenOf(op.hash) === seen(was)) s.putBase.run(op.hash, Date.now(), was);
    }
    if (mark && (op.t === "entry" || op.t === "rec")) s.mark.run(op.hash);
    if (op.t === "entry") {
      this.rev++;
      this.log.push(op.hash);
      if (this.log.length > 2 * CHANGE_LOG) (this.logFrom += this.log.length - CHANGE_LOG), (this.log = this.log.slice(-CHANGE_LOG));
      if (!op.v) return void s.delEntry.run(op.hash);
      const e = op.v;
      s.putEntry.run(op.hash, e.state, e.importedAt, e.name, e.folderIds?.[0] ?? null, e.favorite ? 1 : 0, e.hidden ? 1 : 0, e.size, e.type, (e.tags ?? []).join("\n"), JSON.stringify(e));
    } else if (op.t === "rec") {
      if (!op.v) return void s.delRec.run(op.hash);
      const r = stubOf(op.v);
      s.putRec.run(op.hash, r.ext && r.file ? r.file : null, JSON.stringify(r));
    } else if (op.t === "seen") {
      if (op.v === null) s.delSeen.run(op.hash);
      else s.putSeen.run(op.hash, op.v);
    } else if (op.t === "part") {
      if (op.v === null) this.db.prepare("DELETE FROM parts WHERE key = ?").run(op.k);
      else this.db.prepare("INSERT OR REPLACE INTO parts VALUES (?, ?)").run(op.k, op.v);
    } else if (op.v === undefined || op.v === null) s.delMeta.run(op.k);
    else s.putMeta.run(op.k, JSON.stringify(op.v));
  }

  /**
   * Write the library's part files from here (`LibraryMirror.writeJson` in the page's storage): only the parts of `only` (some items
   * changed), or all of them; a part is written only when its text changed. Then `index.json` naming them (the parts first, so a reader
   * never finds it naming one not written yet), then the parts no item is in any more go. Each item's line is noted as seen. Hidden
   * items whose files are sealed are in no part (they go in the sealed index). Up to `compatMax` items, `library.json` (the single
   * file of earlier versions) is written too, for an older app on another device; past it, it goes.
   */
  async writeParts(only: readonly string[] | null, compatMax: number, files: PartFiles, blank = false): Promise<WriteResult> {
    const rowsIn = this.db.prepare<[string, string], { entry: string; rec: string | null }>("SELECT e.json AS entry, r.json AS rec FROM entries e LEFT JOIN recs r ON r.hash = e.hash WHERE e.hash >= ? AND e.hash < ? ORDER BY e.hash");
    const fps = this.parts();
    const n = this.split();
    const keys = only ? [...new Set(only.map((h) => partKey(h, n)))] : [...new Set([...(this.db.prepare("SELECT DISTINCT substr(hash, 1, ?) AS k FROM entries").raw().all(n) as string[][]).map((r) => r[0]!), ...Object.keys(fps)])];
    const sealedOut: LibraryItem[] = [];
    const drop: string[] = [];
    const seenOps: LibraryOp[] = [];
    const written: string[] = [];
    const partOps: LibraryOp[] = [];
    for (const key of keys.sort()) {
      const items = rowsIn.all(key, `${key}z`).map((r) => itemOf(JSON.parse(r.entry) as CatalogEntry, r.rec ? (JSON.parse(r.rec) as AssetRecord) : undefined));
      const open = items.filter((i) => !isHiddenFile(i.file));
      for (const i of items) {
        if (isHiddenFile(i.file)) sealedOut.push(i);
        // (names blanked while locked: a sealed item's mark stays what was last sealed, or the real names, back on unlock, read as a change
        // here and every hidden file is sealed again, new bytes a sync tool uploads again)
        if (blank && isHiddenFile(i.file)) continue;
        const v = seen(JSON.stringify(i));
        if (this.seenOf(i.hash) !== v) seenOps.push({ t: "seen", hash: i.hash, v });
        written.push(i.hash);
      }
      if (key.length !== n) {
        if (fps[key]) (drop.push(key), partOps.push({ t: "part", k: key, v: null })); // (a part of another split: its items are in this split's parts)
        continue;
      }
      if (open.length) {
        const text = libraryPartText(open);
        const fp = createHash("sha256").update(text).digest("hex");
        // (also when its file is not there: deleted by hand, or the whole folder; this device's copy writes it back)
        if (fps[key] !== fp || !files.exists(partPath(key))) await files.write(partPath(key), text);
        partOps.push({ t: "part", k: key, v: fp });
      } else if (fps[key]) (drop.push(key), partOps.push({ t: "part", k: key, v: null }));
    }
    this.db.transaction(() => {
      for (const op of [...seenOps, ...partOps]) this.one(op);
      for (const h of written) this.s.unmark.run(h);
      if (only) for (const h of only) if (!this.entry(h)) (this.one({ t: "seen", hash: h, v: null }), this.s.unmark.run(h));
      if (!only) this.db.exec("DELETE FROM seen WHERE hash NOT IN (SELECT hash FROM entries); DELETE FROM changed WHERE hash NOT IN (SELECT hash FROM entries)");
      this.db.prepare("DELETE FROM base WHERE at < ?").run(Date.now() - 7 * 86_400_000);
    })();
    const folders = (this.meta(FOLDERS_KEY) as AssetFolder[] | undefined) ?? [];
    const shown = visibleFolders(folders);
    // (split in 256, version 3 as before; another split is version 4, which an app of before 0.52.4 does not read as parts: it would
    // take items it cannot read for erased)
    const indexText = `${JSON.stringify({ format: LIBRARY_JSON_FORMAT, version: n === 2 ? 3 : 4, ...(n === 2 ? {} : { split: n }), folders: shown, parts: Object.keys(this.parts()).sort() })}\n`;
    if (files.read(LIBRARY_INDEX)?.toString("utf8") !== indexText) await files.write(LIBRARY_INDEX, indexText);
    for (const k of drop) await files.remove(partPath(k)); // (after the index stopped naming it)
    const count = (this.db.prepare("SELECT count(*) AS n FROM entries e LEFT JOIN recs r ON r.hash = e.hash WHERE r.file IS NULL OR r.file NOT LIKE '.hidden/%'").get() as { n: number }).n;
    let compat = "-";
    if (count <= compatMax) {
      const all = this.db.prepare<[], { entry: string; rec: string | null }>("SELECT e.json AS entry, r.json AS rec FROM entries e LEFT JOIN recs r ON r.hash = e.hash ORDER BY e.hash").all();
      const open = all.map((r) => itemOf(JSON.parse(r.entry) as CatalogEntry, r.rec ? (JSON.parse(r.rec) as AssetRecord) : undefined)).filter((i) => !isHiddenFile(i.file));
      compat = libraryJsonText(shown, open, true);
      if (files.read(LIBRARY_JSON)?.toString("utf8") !== compat) await files.write(LIBRARY_JSON, compat);
    } else if (files.read(LIBRARY_JSON)) await files.remove(LIBRARY_JSON);
    return { sealed: sealedOut, compat };
  }

  /**
   * Take what changed in the library's part files since this device last read or wrote them (what `LibraryMirror.adopt` does in the
   * page's storage): only parts whose text changed are read. An item this device changed since (its line is not what it last saw) keeps
   * this device's version. With `deletions` (the library read whole, the hidden items not locked) an item no longer in its part was
   * erased on another device and is marked deleted here; `extra` are the hidden items of the sealed index, which no part holds.
   */
  sync(keys: readonly string[], readPart: (key: string) => Buffer | null, extra: readonly LibraryItem[], deletions: boolean, onPart?: (done: number, total: number) => void, all = false, fileThere: (file: string) => boolean = () => false, copies: readonly LibraryItem[] = []): SyncResult {
    const fpOf = this.db.prepare<[string], { fp: string }>("SELECT fp FROM parts WHERE key = ?");
    const setFp = this.db.prepare("INSERT OR REPLACE INTO parts VALUES (?, ?)");
    const dropFp = this.db.prepare("DELETE FROM parts WHERE key = ?");
    const inRange = this.db.prepare<[string, string], { hash: string; v: string }>("SELECT hash, v FROM seen WHERE hash >= ? AND hash < ?");
    const sealed = this.db.prepare<[], { hash: string; v: string }>("SELECT seen.hash, seen.v FROM seen JOIN recs ON recs.hash = seen.hash WHERE recs.file LIKE '.hidden/%'");
    let took = false;
    let whole = true;
    let read = 0;
    const present = new Set<string>(extra.map((i) => i.hash));
    /** Parts read again (changed) or gone: what of theirs is not there any more was erased. */
    const looked: string[] = [];
    /** Parts unchanged since last read: their items are all there still. */
    const unchanged = new Set<string>();
    const changedHere = (hash: string, was: string | undefined): boolean => {
      const e = this.entry(hash);
      return !!e && seen(JSON.stringify(itemOf(e, this.rec(hash)))) !== (was ?? "");
    };
    /** `mark`: an item given here (a sync tool's copy, an older `library.json`, the sealed index), not read from a part: the parts do not have it yet. */
    // (into an empty library, as on a new device: nothing is there to compare with, so nothing is looked up item by item)
    const fresh = !this.db.prepare("SELECT 1 FROM entries LIMIT 1").get();
    const take = (it: LibraryItem, mark = false): void => {
      const v = seen(JSON.stringify(it));
      if (fresh && !mark) {
        this.one({ t: "entry", hash: it.hash, v: entryOf(it, undefined) }, false);
        this.one({ t: "seen", hash: it.hash, v }, false);
        if (it.file) this.one({ t: "rec", hash: it.hash, v: recStubOf({ ...it, file: it.file }) }, false);
        took = true;
        return;
      }
      const was = this.seenOf(it.hash);
      if (was === v) return; // (nothing new from the folder)
      if (changedHere(it.hash, was)) {
        // changed here too, since both last had it the same: the two changes are combined (written to the folder with the next save)
        const base = this.baseOf(it.hash);
        const cur = this.entry(it.hash);
        if (base && cur) {
          const merged = mergeItems(base, itemOf(cur, this.rec(it.hash)), it);
          this.one({ t: "entry", hash: it.hash, v: entryOf(merged, cur) }, true);
          this.one({ t: "seen", hash: it.hash, v }, false);
          this.s.putBase.run(it.hash, Date.now(), JSON.stringify(it));
          took = true;
          return;
        }
        // (no record of what both had: this device's stays, but for when it came, which only goes earlier (an item recovered here from
        // its hidden file a moment ago, dated now, takes the date the index says))
        const mine = this.entry(it.hash);
        if (mine && it.importedAt > 0 && it.importedAt < mine.importedAt) this.one({ t: "entry", hash: it.hash, v: { ...mine, importedAt: it.importedAt } }, mark);
        return;
      }
      const rec = this.rec(it.hash);
      const ops: LibraryOp[] = [{ t: "entry", hash: it.hash, v: entryOf(it, this.entry(it.hash)) }, { t: "seen", hash: it.hash, v }];
      if (it.file && (!rec || rec.ext)) {
        ops.push({ t: "rec", hash: it.hash, v: recStubOf({ ...it, file: it.file }, rec?.name ?? it.name) });
      }
      for (const op of ops) this.one(op, mark);
      took = true;
    };
    const listed = new Set(keys);
    const gone = (this.db.prepare("SELECT key FROM parts").all() as Array<{ key: string }>).map((r) => r.key).filter((k) => !listed.has(k));
    let done = 0;
    for (const key of keys) {
      const bytes = readPart(key);
      const fp = bytes ? createHash("sha256").update(bytes).digest("hex") : null;
      if (fp !== null && fpOf.get(key)?.fp === fp) {
        unchanged.add(key);
        onPart?.(++done, keys.length);
        continue;
      }
      let raw: { format?: unknown; items?: unknown } | null = null;
      try {
        raw = bytes ? (JSON.parse(bytes.toString("utf8")) as { format?: unknown; items?: unknown }) : null;
      } catch {
        raw = null;
      }
      if (!raw || raw.format !== "canvast-library-items" || !Array.isArray(raw.items)) {
        whole = false; // missing (a sync tool still bringing it) or damaged: nothing in it counts as erased
        onPart?.(++done, keys.length);
        continue;
      }
      const items = raw.items.map(readItem).filter((i): i is LibraryItem => i !== null);
      // One transaction per part: a library of a million items is taken in steps, each kept whole (a stop half-way loses nothing).
      this.db.transaction(() => {
        for (const it of items) (present.add(it.hash), take(it));
        setFp.run(key, fp);
      })();
      read += items.length;
      looked.push(key);
      onPart?.(++done, keys.length);
    }
    this.db.transaction(() => {
      for (const it of extra) take(it, true);
      // A sync tool's copy of a part (two devices wrote it at once): an item this device knows, in a version it never saw, was changed on
      // the other device; combined with this one's when what both had is known (else the kept file's version stays, as before).
      for (const it of copies) {
        const v = seen(JSON.stringify(it));
        const base = this.baseOf(it.hash);
        const cur = this.entry(it.hash);
        if (!base || !cur || this.seenOf(it.hash) === v || seen(JSON.stringify(base)) === v) continue;
        const now = itemOf(cur, this.rec(it.hash));
        const merged = mergeItems(base, now, it);
        if (JSON.stringify(merged) === JSON.stringify(now)) continue;
        this.one({ t: "entry", hash: it.hash, v: entryOf(merged, cur) }, true);
        took = true;
      }
      for (const k of gone) dropFp.run(k);
      if (!deletions || !whole) return;
      const candidates = all ? (this.db.prepare("SELECT hash, v FROM seen").all() as Array<{ hash: string; v: string }>) : [...[...looked, ...gone].flatMap((k) => inRange.all(k, `${k}z`)), ...sealed.all()];
      for (const c of candidates) {
        if (present.has(c.hash) || unchanged.has(c.hash.slice(0, 3)) || unchanged.has(c.hash.slice(0, 2)) || unchanged.has(c.hash.slice(0, 1))) continue;
        if (changedHere(c.hash, c.v)) continue; // changed here: kept
        // Its file is still there: it was not erased, whatever a list says. A list can be behind (the app stopped between writing the library's files and
        // the sealed index, a sync tool bringing them one by one). Kept, and the lists written again; an erase elsewhere comes with the file gone.
        const held = this.rec(c.hash) as { file?: string | null } | undefined;
        if (held?.file && fileThere(held.file)) {
          whole = false;
          continue;
        }
        const e = this.entry(c.hash);
        if (e?.state === "active") this.one({ t: "entry", hash: c.hash, v: { ...e, state: "deleted", deletedAt: Date.now() } }, false);
        this.one({ t: "seen", hash: c.hash, v: null });
        took = true;
      }
    })();
    return { took, whole, read };
  }
}

/** The files `writeParts` reads and writes (paths relative to the workspace folder; written whole, never half). */
export interface PartFiles {
  read(path: string): Buffer | null;
  exists(path: string): boolean;
  write(path: string, text: string): Promise<void>;
  remove(path: string): Promise<void>;
}

export interface WriteResult {
  /** The hidden items whose files are sealed, among those written (all of them, for a whole write): they go in the sealed index. */
  sealed: LibraryItem[];
  /** `library.json`'s text as written (a library small enough for it), or "-" when there is none (too big). */
  compat: string;
}

export interface SyncResult {
  /** Whether anything was taken from the folder. */
  took: boolean;
  /** Every part listed could be read (none missing or damaged). */
  whole: boolean;
  /** Items read from parts that changed. */
  read: number;
}
