import type { FileStream } from "./disk-file";
/**
 * What the desktop build's preload gives the page as `window.canvastDesktop` (ADR 0177). Absent in the browser build,
 * which is how the app knows where it runs. Types only, shared by the page and `desktop/preload.ts`.
 */
export interface DesktopWorkspace {
  /** The workspace folder's full path. */
  path: string;
  /** Its folder name. */
  name: string;
}

import type { CatalogEntry } from "../assets/asset-catalog";
import type { AssetRecord } from "../assets/asset-library";

/** One change to the desktop build's library (its SQLite file): a put (a value) or a delete (null) of an entry, a record, a seen mark or a meta value. */
export type LibraryOp =
  | { t: "entry"; hash: string; v: CatalogEntry | null }
  | { t: "rec"; hash: string; v: AssetRecord | null }
  | { t: "seen"; hash: string; v: string | null }
  | { t: "meta"; k: string; v: unknown }
  | { t: "part"; k: string; v: string | null };

/** The desktop build's library calls (`desktop/library-db.ts`, in the main process). */
export interface LibraryCalls {
  /** Entry, record and seen mark of each item that has an entry or a record. */
  get(hashes: readonly string[]): Promise<Array<[string, CatalogEntry | null, AssetRecord | null, string | null]>>;
  /** Every entry (or the active, or the deleted ones), as JSON array text. */
  entries(which?: "all" | "active" | "deleted" | "hidden"): Promise<string>;
  /** The entries changed since change `since` of run `epoch`, and the number now (`hashes` null: read them all). A guest has none. */
  changes?(since: number, epoch: string): Promise<{ epoch: string; rev: number; hashes: string[] | null }>;
  /** Every record (or those of sealed files), as JSON array text. */
  recs(which?: "all" | "sealed"): Promise<string>;
  /** The item whose record names this file. */
  byFile(file: string): Promise<string | null>;
  meta(key: string): Promise<unknown>;
  /** Changes in one transaction: all or nothing. */
  apply(ops: readonly LibraryOp[]): Promise<void>;
  /**
   * Take the changes of the part files `keys` (`extra`: items given here, the sealed index's or an older `library.json`'s; `deletions`:
   * erased items are marked deleted; `all`: every item not given or in a part read counts, as for a whole `library.json`).
   */
  /** `copies`: items of a sync tool's copy of a part this device knows: each is combined with this device's version when both changed it. */
  sync(keys: readonly string[], extra: readonly unknown[], deletions: boolean, all?: boolean, copies?: readonly unknown[]): Promise<{ took: boolean; whole: boolean; read: number }>;
  /**
   * Write the part files (of `only`'s items, or all), `index.json` and, small enough, `library.json`, in the main process. The hidden
   * items among them whose files are sealed (for the sealed index), and `library.json`'s text ("-": none, the library is too big).
   */
  write(only: readonly string[] | null, compatMax: number, blank?: boolean): Promise<{ sealed: unknown[]; compat: string }>;
  /** The files of `library/` no record names (a file put there from outside), with their sizes; `was`: the record's file it most likely is, renamed or moved (`Library.unnamed` in desktop/library-db.ts). */
  unnamed(): Promise<Array<{ path: string; size: number; was?: string }>>;
  /** Whether a record names a file under this folder of the workspace. */
  holds(dir: string): Promise<boolean>;
  /** The Library view's list: the items a scope, search and sort list, in order (hashes, 64 characters each), their picture shapes, and the library's size. */
  query(q: unknown): Promise<{ hashes: string; ratios: Float32Array; total: number; bytes: number }>;
  /** The sidebar's counts (tags as [lower case, label, count]); of the hidden items in hidden mode (`hidden`). */
  counts(hidden?: boolean, /** Concealed folders (`library.concealed`): left out of the counts, but their own. */ concealed?: readonly string[]): Promise<{ hidden: number; shown: number; favourites: number; missing: number; unfiled: number; tags: Array<[string, string, number]>; tagsUnder: Array<[string, number]>; types: Array<[string, number]>; folders: Array<[string, number]> }>;
  /** Every field name the items use. */
  fieldKeys(hidden?: boolean): Promise<string[]>;
  fieldValues(key: string, hidden?: boolean): Promise<string[]>;
  /** Some items' entries, with whether each one's file is there. */
  listed(hashes: readonly string[]): Promise<Array<CatalogEntry & { present: boolean }>>;
  /** The active items whose file is not in the workspace folder (or, but for `gone`, not of its size): looked at in the main process. */
  absent(gone?: boolean): Promise<string[]>;
  /** The records with no entry, as JSON array text. */
  orphans(): Promise<string>;
  /** The items changed here since they were last written to (or read from) the folder. */
  pending(): Promise<string[]>;
  /** Each part's fingerprint (SHA-256 of its text) as last read or written here. */
  parts(): Promise<Record<string, string>>;
  /** Empty it (Delete all data: it is made again from the folder). */
  reset(): Promise<void>;
  /** Told how many parts of how many a `sync` has read. */
  onProgress(fn: (done: number, total: number) => void): void;
}

/** What the host's page sees of sharing (ADR 0184; `desktop/share-host.ts`). */
export interface ShareStatus {
  /** The server runs (one part or both is on). */
  on: boolean;
  /** Sharing with guests (browser and app), and the file managers' folder: each on or off. */
  guests: boolean;
  davOn: boolean;
  /** Hidden items' encrypted files are shared too. */
  hidden: boolean;
  port: number;
  /** The six digits a guest types. */
  code: string;
  addresses: string[];
  /** The certificate's SHA-256, as a guest's browser shows it. */
  fingerprint: string;
  /** Sharing starts with the app. */
  autoStart: boolean;
  /** How many days the sharing log is kept; 0: until the app closes. */
  logDays: number;
  /** The latest of the sharing log, the newest first. */
  log: Array<{ at: number; what: string; who: string; address: string }>;
  /** The apps that used the folder for file managers since sharing started. */
  davClients: Array<{ address: string; who: string; app: string; first: number; last: number; opened: number }>;
  /** The devices' own logins to the folder, and whether the shared password (read only) is on. */
  davLogins: Array<{ id: string; name: string; user: string; password: string; rights: { add: boolean; edit: boolean; move: boolean; delete: boolean; hidden: boolean }; added: number }>;
  davShared: boolean;
  /** The folder for file managers (WebDAV) on this computer, and its password (new at each start). */
  dav: { url: string; others: string[]; password: string } | null;
  devices: Array<{ id: string; name: string; added: number; seen: number | null; active: boolean }>;
}
export interface ShareCalls {
  /** start, stop, status; hidden (on: boolean); remove (a device's id); answer ({ id, ok }); view (the host's view, for guests that follow it). */
  call(op: "status" | "start" | "stop" | "hidden" | "remove" | "answer" | "view" | "davAnswer" | "openDav" | "newCode" | "newDavPassword" | "setDavPassword" | "autoStart" | "logDays" | "openLog" | "davAdd" | "davLogin" | "davShared" | "guests" | "dav", arg?: unknown): Promise<ShareStatus | null>;
  onStatus(fn: (st: ShareStatus) => void): void;
  /** A device asks to connect (it typed the code): answer with `call("answer", …)`. */
  onAsk(fn: (ask: { id: string; name: string; address: string }) => void): void;
  /** The file managers' folder asks for the hidden items (`list`, or `read` a part of one): answer with `call("davAnswer", { id, value })`. */
  onDav(fn: (ask: { id: string; op: "list" | "read" | "thumb"; arg?: { path: string; from: number; to: number } | string }) => void): void;
}

/** Where a deleted file of the workspace folder goes. */
export type DeleteMode = "trash" | "system" | "erase";

/** Paths are relative to the workspace folder and `/`-separated; the main process refuses any that would leave it. */
export type WindowFrame = "system" | "off";

export interface DesktopBridge {
  /** A picture of the app's window as it is now (PNG, at the screen's pixels), for the colour picker's eyedropper. */
  windowPicture?(): Promise<Uint8Array<ArrayBuffer>>;
  /** A notification of the system (an alarm of the Notes view): shown even while the window is in the background; a click on it brings the window up. False when the system has none. */
  /** `stay`: it stays until it is seen to, and the window asks for attention (an AI agent waits for an answer). */
  notify?(title: string, body: string, stay?: boolean): Promise<boolean>;
  /** What each of the app's processes holds in memory (MB): its kind (Browser, Tab, GPU, Utility) and size. */
  memory?(): Promise<Array<{ type: string; mb: number }>>;
  /** The pairing code the canvast tools made on this computer, for the link to AI agents (null: none yet). */
  agentCode?(): Promise<string | null>;
  /** Run by the canvast tools with no window (B29): their pairing code, and whether commands that ask the person may run. Null otherwise. */
  headless?(): Promise<{ code: string; allow: boolean } | null>;
  /** The workspace folder this window is open on. */
  workspace(): Promise<DesktopWorkspace | null>;
  /** A file's bytes, or null when there is no such file. */
  read(path: string): Promise<Uint8Array | null>;
  /** The bytes of a file from one place to another (at most 64 MiB), or null when there is no such file. */
  part(path: string, from: number, to: number): Promise<Uint8Array | null>;
  /** A file too big to read into the page, written a part at a time (see `FileStream`). */
  stream: FileStream & {
    /** Into the workspace folder. */
    begin(path: string, replace?: boolean): Promise<string>;
    /** Where the person chooses in the system's dialog; null when they do not. */
    save(name: string): Promise<{ id: string; path: string } | null>;
    /** Into a folder `exportTo` began. */
    intoExport(exportId: string, path: string): Promise<string>;
    /** A readable copy in the app's own temporary folder, deleted as `openCopy`'s are. */
    copy(name: string): Promise<string>;
  };
  /** The first kilobyte of a file as text (a canvas file's header), or null when there is no such file. */
  head(path: string): Promise<string | null>;
  /** Whether a file is there. */
  exists(path: string): Promise<boolean>;
  /** Whether a folder is there (`exists` answers for files only). */
  folderExists(path: string): Promise<boolean>;
  /**
   * Write a file whole: a temporary file is written, flushed and renamed over it, so it is never half written. Folders are made.
   * `durable: false` does not wait for the disk to confirm it (many files at once): `syncFiles` does that later, for all of them.
   */
  write(path: string, bytes: Uint8Array, opts?: { durable?: boolean }): Promise<void>;
  /** The size of each file of the workspace folder, or null when it is not there (or not a plain file), in one call; nothing is read. */
  sizes(paths: string[]): Promise<Array<number | null>>;
  /** Open a file of the workspace folder in the system's default app for its kind. An error in plain words, or "" when it opened. */
  openFile(path: string): Promise<string>;
  /**
   * A hidden item opened in the system's app: its readable copy written into this app's own temporary folder (readable by this user
   * only) and opened there (the answer as `openFile`'s). `dropOpened` deletes every such copy: when the hidden items are locked, and
   * when the app closes (the next start deletes any a crash left).
   */
  openCopy(name: string, bytes: Uint8Array | string): Promise<string>;
  /** A Pins window floated over every app (ADR 0208): a page of its canvas's picture (view only), in a small window kept above the others; its id. */
  floatWindow?(title: string, html: string): Promise<string>;
  /** A new picture (a PNG data URL) for that window, as its canvas changes; false once it was closed. */
  floatFrame?(id: string, picture: string): Promise<boolean>;
  /** Real files on the system clipboard: `files` in the workspace, and `copies` written like `openCopy`'s (hidden items). `also`: the same thing as pictures or words, for a program that takes those. How many. */
  copyFiles(files: readonly string[], copies: ReadonlyArray<{ name: string; bytes: Uint8Array | string }>, also?: { svg?: string; png?: Uint8Array; text?: string; hidden?: boolean }): Promise<number>;
  /** The copy of hidden items last made leaves the clipboard, unless something else was copied since, and its readable copies are deleted. Whether it left. */
  forgetHiddenCopy(): Promise<boolean>;
  /** A real file drag out of the app, of these files of the workspace. Starts while the pointer is held. */
  startDrag(files: readonly string[]): void;
  /** The window's frame: `saved` is for the next start, `window` what this window has; `remember`: the window opens at its last size. */
  frame(): Promise<{ saved: WindowFrame; window: WindowFrame; remember: boolean }>;
  setFrame(mode: WindowFrame): Promise<void>;
  setRememberSize(on: boolean): Promise<void>;
  windowAct(act: "minimize" | "maximize" | "close"): void;
  dropOpened(): Promise<void>;
  /** Show a file of the workspace folder in the system's file manager (its folder opened, the file selected). */
  showFile(path: string): Promise<void>;
  /** Wait until the files written with `durable: false` are really on the disk (one request for the whole disk where it can). */
  syncFiles(paths: string[]): Promise<void>;
  /**
   * Delete a file or a folder the way the person chose (ADR 0177, "Deleting"): into the workspace's `.trash/` (the default),
   * into the system's trash, or for good. Nothing when it is not there.
   */
  remove(path: string, how?: DeleteMode): Promise<void>;
  /** Rename or move a file or a folder inside the workspace (folders are made; refused when the target is taken). */
  rename(from: string, to: string): Promise<void>;
  /** Delete a file for good, not into `.trash/` (a readable copy of a hidden item must not be kept); nothing when it is not there. */
  erase(path: string): Promise<void>;
  /** Make a folder (and its parents) when it is not there. */
  makeFolder(path: string): Promise<void>;
  /** Remove a folder only when it is empty; whether it was removed. */
  removeEmptyFolder(path: string): Promise<boolean>;
  /**
   * When the window closes, `write` runs first (to write what is not in the folder yet); the window waits for it, up to 15 s
   * (or as long as it takes after `holdClose`). `write` resolving to false keeps the window open.
   */
  onClosing(write: () => Promise<boolean | void>): void;
  /** Stop the 15 s limit of a close in progress (the page asks the person first). */
  holdClose(): Promise<void>;
  /** Closing the window only minimizes it, so the alarms still ring (Settings > Notes > Run in background); the menu's Quit ends it. */
  keepRunning(on: boolean): Promise<void>;
  /** Let go of what the browser and the library's database keep ready but nothing shows (decoded pictures, pages read): for a moment of rest, as what is shown again is made again. */
  freeMemory(): Promise<void>;
  /** The open workspace folder and the recent ones (newest first), each with whether its folder is still there. */
  workspaces(): Promise<{ current: string; recent: Array<{ path: string; name: string; exists: boolean }> } | null>;
  /**
   * Switch to a recent workspace (its path), another folder ("open": a folder dialog) or a new one ("new": named in a dialog, made
   * empty). The window then closes as always (its work written first, asked when files are still being written) and the app
   * starts again on it. False when nothing was chosen.
   */
  switchWorkspace(to: string): Promise<boolean>;
  /** Take a workspace off the recent list (not the open one; its folder is not touched). */
  forgetWorkspace(path: string): Promise<void>;
  /** Every file under a folder, at any depth, with its size (names starting with a dot, and what is in such folders, left out). */
  tree(path: string): Promise<Array<{ path: string; size: number }>>;
  /** The Hidden password stretched with scrypt (RFC 7914; `N` a power of two, 2^14 to 2^20), 32 bytes, in the main process. */
  scrypt(password: string, salt: Uint8Array, N: number, r: number, p: number): Promise<Uint8Array>;
  /**
   * At start-up: the paths under `library/` that changed (added, changed or gone) since the last look kept for this workspace on this
   * device, or null when there is none yet (the first open here: everything is looked at). Keep the look with `libraryLookDone` once taken.
   */
  libraryChanges(): Promise<string[] | null>;
  libraryLookDone(): Promise<void>;
  /** Erase what has been in the folder's `.trash/` longer than `days` (counted from when it went there); how many files. */
  emptyOldTrash(days: number): Promise<number>;
  /** A file's SHA-256 (hex), read in the main process; null when there is no such file. */
  hash(path: string): Promise<string | null>;
  /** The canvas files of the boards: `.canvast/boards/<board>/<name>.cvst`. */
  canvasFiles(): Promise<string[]>;
  /** Told, a moment after the folder changed (by anyone, the app too), which paths changed. */
  onChanged(fn: (paths: string[]) => void): void;
  /** Told when the system would not let the app watch some folders of the workspace (its limit on watched folders): how many. They are looked at every 30 seconds instead. */
  onWatchLimit?(fn: (unwatched: number) => void): void;
  /** The names of the files (not folders) in a folder; empty when there is none. */
  list(path: string): Promise<string[]>;
  /** The library's own storage (SQLite, in the main process). */
  lib: LibraryCalls;
  /** A guest's (ADR 0184): the host's thumbnail of an item (never a hidden one's), or null. */
  thumb?(hash: string): Promise<{ bytes: Uint8Array; type: string; w: number; h: number; face?: string } | null>;
  /** Connecting to a workspace another computer shares (ADR 0184): found on the network, or typed; its fingerprint confirmed, then opened in a window of its own. */
  guest?: {
    find(): Promise<Array<{ name: string; address: string; port: number; fingerprint: string }>>;
    check(address: string): Promise<{ address: string; port: number; fingerprint: string; known: boolean } | { error: string }>;
    open(host: { address: string; port: number; fingerprint: string }): Promise<null>;
  };
  /** Sharing this workspace on the local network (ADR 0184): absent on a guest. */
  share?: ShareCalls;
  /** A hidden video or sound played as it is read: the shell asks this page for a part of it (it holds the key), and is answered. */
  hiddenMedia?: {
    onAsk(fn: (ask: { id: string; hash: string; from: number; to: number }) => void): void;
    answer(id: string, value: { bytes: Uint8Array; size: number; type: string } | null): Promise<void>;
  };
  /**
   * An export written outside the workspace: `begin` asks for a folder (the system's dialog, never inside the workspace) and makes
   * `name` in it; `write` puts a file at a relative path under it and answers the SHA-256 of what was read back; `end` forgets it.
   */
  exportTo: {
    begin(name: string): Promise<{ id: string; path: string } | null>;
    write(id: string, path: string, bytes: Uint8Array): Promise<string>;
    end(id: string): Promise<void>;
  };
}

/** The bridge when the app runs in the desktop build, else null. */
export function desktopBridge(): DesktopBridge | null {
  return (globalThis as { canvastDesktop?: DesktopBridge }).canvastDesktop ?? null;
}

declare global {
  interface Window {
    /** Set by the desktop build's preload; absent in the browser. */
    canvastDesktop?: DesktopBridge;
  }
}
