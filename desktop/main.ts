/**
 * The desktop build's main process (ADR 0177): one window running the same single-file app, on a workspace folder.
 *
 * The page is served from `app://canvast/` (not file://) and is sandboxed: no Node, context isolation, no navigation, no
 * new windows, no network (the page's CSP already refuses it). Each workspace folder gets its own storage partition, so
 * two workspaces never share boards or a library. The folder is the one passed with `--workspace=<path>`, else the last
 * one opened, else the one chosen in the start dialog (recent ones, open a folder, a new workspace).
 */
import { COPY_MARK, clipboardEntries, type ClipboardAlso } from "./clipboard-entries";
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, Notification, protocol, screen, session, shell, clipboard, ClipboardItem } from "electron";
import { execFile } from "node:child_process";
import { createHash, randomBytes, randomUUID, scrypt } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, watch, writeFileSync } from "node:fs";
import { lstat, mkdir, open, type FileHandle, readFile, readdir, realpath, rename, rm, rmdir, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
import { cleanWholeName } from "../src/doc/file-names";
import { agentsFile } from "./tools-home";
import { AGENT_PORT } from "../src/app/agent-link";
import { BOARDS_DIR, isSafeRelativePath } from "../src/storage/workspace-names";
import { readItem } from "../src/storage/library-mirror";
import { SEAL_OVERHEAD, isHiddenFile } from "../src/storage/hidden-vault";
import type { LibraryItem } from "../src/storage/library-mirror";
import { Library, openLibraryDb } from "./library-db";
import { LibraryIndex } from "./library-index";

// Started from a terminal that was closed since, the app's log goes to a broken pipe: writing it fails (EPIPE), and unhandled that is a
// crash dialog (Electron logs a refused request too). A lost log line is harmless.
for (const out of [process.stdout, process.stderr]) out.on("error", () => undefined);
import type { LibraryQuery } from "./library-index";
import type { LibraryOp } from "../src/storage/desktop-bridge";
import { pathToFileURL } from "node:url";
import { Readable } from "node:stream";
import { SHARED, SHARE_CALLS, WRITE_CALLS, installShare, setShareDisk, shareChanged } from "./share-host";
import { installGuestCalls } from "./guest-window";

const SCHEME = "app";
const ORIGIN = `${SCHEME}://canvast`;
/** The built app: `CANVAST_HTML` (the tests point it at their snapshot), else the copy beside this file. */
const HTML = process.env["CANVAST_HTML"] ?? join(__dirname, "canvast.html");
const RECENT_MAX = 10;

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

interface Recent {
  workspaces: Array<{ path: string; openedAt: number }>;
}

const recentFile = (): string => join(app.getPath("userData"), "workspaces.json");
/**
 * The window's own settings (Settings > Appearance), read when a window is made: its frame (it cannot change on an open one), whether it
 * remembers its size, and the size and place it had when it last closed.
 */
const frameFile = (): string => join(app.getPath("userData"), "window.json");
interface WindowFile { frame?: unknown; remember?: unknown; bounds?: unknown; maximized?: unknown }
function readWindowFile(): WindowFile {
  try {
    const v = JSON.parse(readFileSync(frameFile(), "utf8")) as unknown;
    return v && typeof v === "object" ? (v as WindowFile) : {};
  } catch {
    return {};
  }
}
function writeWindowFile(change: WindowFile): void {
  mkdirSync(app.getPath("userData"), { recursive: true });
  writeFileSync(frameFile(), JSON.stringify({ ...readWindowFile(), ...change }));
}
const readFrame = (): "system" | "off" => (readWindowFile().frame === "off" ? "off" : "system");
const saveFrame = (frame: "system" | "off"): void => writeWindowFile({ frame });
const readRemember = (): boolean => readWindowFile().remember !== false;
/** The size (and place, when it is still on a screen) the window had when it last closed, when it remembers it; else the first size. */
function windowBounds(): { width: number; height: number; x?: number; y?: number; maximized: boolean } {
  const first = { width: 1400, height: 900, maximized: false };
  const f = readWindowFile();
  const b = f.bounds as { x?: unknown; y?: unknown; width?: unknown; height?: unknown } | undefined;
  if (f.remember === false || !b || typeof b.width !== "number" || typeof b.height !== "number" || !(b.width >= 400 && b.height >= 300)) return first;
  const size = { width: Math.round(b.width), height: Math.round(b.height), maximized: f.maximized === true };
  if (typeof b.x !== "number" || typeof b.y !== "number") return size;
  const rect = { x: Math.round(b.x), y: Math.round(b.y), width: size.width, height: size.height };
  // (a place on a screen that is not there any more, or mostly off every screen, is dropped: the system places the window)
  const area = screen.getDisplayMatching(rect).workArea;
  const seen = Math.max(0, Math.min(rect.x + rect.width, area.x + area.width) - Math.max(rect.x, area.x)) * Math.max(0, Math.min(rect.y + rect.height, area.y + area.height) - Math.max(rect.y, area.y));
  return seen >= (rect.width * rect.height) / 4 ? { ...size, x: rect.x, y: rect.y } : size;
}
/** Keep the window's size and place for the next start (its size before it was maximised, and whether it was). */
function keepBounds(win: BrowserWindow): void {
  if (!readRemember() || win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
  writeWindowFile({ bounds: win.getNormalBounds(), maximized: win.isMaximized() });
}
let frameAtStart: "system" | "off" = "system";

function readRecent(): Recent {
  try {
    const r = JSON.parse(readFileSync(recentFile(), "utf8")) as Recent;
    return Array.isArray(r.workspaces) ? r : { workspaces: [] };
  } catch {
    return { workspaces: [] };
  }
}

function forget(path: string): void {
  const next: Recent = { workspaces: readRecent().workspaces.filter((w) => w.path !== path) };
  writeFileSync(recentFile(), JSON.stringify(next, null, 2));
}

function remember(path: string): void {
  const rest = readRecent().workspaces.filter((w) => w.path !== path);
  const next: Recent = { workspaces: [{ path, openedAt: Date.now() }, ...rest].slice(0, RECENT_MAX) };
  mkdirSync(app.getPath("userData"), { recursive: true });
  writeFileSync(recentFile(), JSON.stringify(next, null, 2));
}

const isFolder = (p: string): boolean => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

async function pickFolder(): Promise<string | null> {
  const r = await dialog.showOpenDialog({ title: "Open a workspace folder", buttonLabel: "Open workspace", properties: ["openDirectory", "createDirectory"] });
  return r.canceled || !r.filePaths[0] ? null : resolve(r.filePaths[0]);
}

/** A new workspace: a folder named in a save dialog, made empty (an existing folder that has files is refused). Its path, or null. */
async function newWorkspaceFolder(near: string | null): Promise<string | null> {
  const r = await dialog.showSaveDialog({
    title: "New workspace",
    buttonLabel: "Create workspace",
    nameFieldLabel: "Workspace name:",
    defaultPath: join(near ? dirname(near) : app.getPath("documents"), "New workspace"),
    properties: ["createDirectory", "showOverwriteConfirmation"],
  });
  if (r.canceled || !r.filePath) return null;
  const p = resolve(r.filePath);
  if (existsSync(p) && (!isFolder(p) || readdirSync(p).length > 0)) {
    await dialog.showMessageBox({ type: "info", message: "That folder is not empty", detail: `${p}\n\nA new workspace starts in an empty folder. To use this one as it is, choose Open a folder… instead.`, buttons: ["OK"] });
    return null;
  }
  mkdirSync(p, { recursive: true });
  return p;
}

/**
 * Start now (the welcome): the workspace "canvast" in the person's Documents folder, made there the first time and opened after; a folder
 * of that name that holds something else is left alone ("canvast 2", … then). Null, with a message, when it cannot be made.
 */
async function defaultWorkspaceFolder(): Promise<string | null> {
  const docs = app.getPath("documents");
  try {
    for (let i = 1; i < 100; i++) {
      const p = join(docs, i === 1 ? "canvast" : `canvast ${i}`);
      if (!existsSync(p)) return mkdirSync(p, { recursive: true }), p;
      if (isFolder(p) && (isFolder(join(p, ".canvast")) || readdirSync(p).length === 0)) return p; // (a workspace: its .canvast, made when it first opens)
    }
  } catch (err) {
    await dialog.showMessageBox({ type: "error", message: "The workspace could not be made", detail: `In ${docs}: ${err instanceof Error ? err.message : String(err)}\n\nChoose New workspace… or Open a folder… to put it somewhere else.`, buttons: ["OK"] });
  }
  return null;
}

/** While the welcome page is between its window and the workspace's: the app does not quit when its last window closes. */
let starting = false;

/**
 * The welcome, when there is no workspace to open: the app itself in a window of its own, on an empty canvas kept in memory only (a
 * session of no partition on the disk: nothing of it is written anywhere), with the welcome card over it (src/ui/welcome-screen.ts):
 * the recent workspaces that are still there, open a folder, a new workspace, quit. `missing`: the last workspace, whose folder is not
 * there any more (moved or deleted). The folder chosen, or null to quit.
 */
async function startDialog(missing: string | null): Promise<string | null> {
  const ses = session.fromPartition("welcome"); // (no "persist:": in memory, gone with the window)
  ses.setPermissionRequestHandler((_wc, _permission, done) => done(false));
  ses.webRequest.onBeforeRequest((details, done) => done({ cancel: !/^(file|data|blob|devtools):/.test(details.url) })); // (offline, as the app)
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    title: `canvast ${app.getVersion()}`,
    show: process.env["CANVAST_HIDDEN"] !== "1",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#171615" : "#f1f0ee", // (as the app's window: Electron takes no oklch())
    webPreferences: { partition: "welcome", preload: join(__dirname, "welcome-preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  starting = true;
  const recent = (): Array<{ path: string }> => readRecent().workspaces.filter((w) => isFolder(w.path)).slice(0, 3);
  try {
    return await new Promise<string | null>((done) => {
      // (only this window's own page is answered)
      ipcMain.handle("canvast:welcomeChoices", (e) => (e.sender === win.webContents ? { recent: recent().map((w) => ({ name: basename(w.path), path: w.path })), missing } : null));
      ipcMain.handle("canvast:welcomeChoose", async (e, choice: unknown) => {
        if (e.sender !== win.webContents || typeof choice !== "string") return false;
        if (choice === "quit") return done(null), true;
        const r = /^recent-(\d)$/.exec(choice);
        const p = r ? recent()[Number(r[1])]?.path ?? null : choice === "open" ? await pickFolder() : choice === "new" ? await newWorkspaceFolder(missing) : choice === "start" ? await defaultWorkspaceFolder() : null;
        if (!p) return false;
        done(p);
        return true;
      });
      win.on("closed", () => done(null));
      void win.loadFile(HTML).catch(() => done(null));
    });
  } finally {
    ipcMain.removeHandler("canvast:welcomeChoices");
    ipcMain.removeHandler("canvast:welcomeChoose");
    if (!win.isDestroyed()) win.destroy();
    void ses.clearStorageData().catch(() => undefined);
  }
}

/** The workspace folder to open, or null when none was chosen. */
async function chooseWorkspace(): Promise<string | null> {
  const arg = process.argv.find((a) => a.startsWith("--workspace="))?.slice("--workspace=".length);
  if (arg) {
    const p = resolve(arg);
    mkdirSync(p, { recursive: true });
    return p;
  }
  if (HEADLESS) return void console.error("canvast: --headless needs --workspace=<folder>."), null; // (never the last one, never a dialog)
  const last = readRecent().workspaces[0];
  if (last && isFolder(last.path)) return last.path;
  return startDialog(last?.path ?? null);
}

/** Where the process that has a workspace open notes its pid (the workspace's storage can be open in one process only). */
const holderFile = (workspace: string): string => join(app.getPath("userData"), "open", `${createHash("sha256").update(workspace).digest("hex").slice(0, 24)}.pid`);

/** Whether `pid` is a canvast process that is still running (a pid the system gave to another program after a restart is not). */
function runningCanvast(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  try {
    process.kill(pid, 0);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EPERM") return false;
  }
  if (process.platform !== "linux") return true;
  try {
    return readFileSync(`/proc/${pid}/cmdline`, "utf8").includes(basename(process.execPath));
  } catch {
    return false;
  }
}

/** `full`, or `name (2).ext`, `name (3).ext`… when it is taken: a file saved never replaces one already there. */
function freeFile(full: string): string {
  const dot = basename(full).lastIndexOf(".");
  const stem = dot > 0 ? full.slice(0, full.length - (basename(full).length - dot)) : full;
  const ext = dot > 0 ? basename(full).slice(dot) : "";
  let out = full;
  for (let n = 2; existsSync(out); n++) out = `${stem} (${n})${ext}`;
  return out;
}

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/**
 * Run with no window for the canvast tools (B29): `--headless` with `--workspace=<folder>`, the pairing code in `CANVAST_AGENT_CODE` (never
 * on the command line, where other users of the computer can read it). The page links to the tools at once with that code, without
 * changing Settings > AI agents, and asks nothing: a command that would ask the person runs only when `CANVAST_AGENT_ALLOW=1`.
 */
const HEADLESS = process.argv.includes("--headless");
const headlessLink = (): { code: string; allow: boolean } | null => {
  const code = process.env["CANVAST_AGENT_CODE"] ?? "";
  return HEADLESS && /^[A-Z0-9-]{4,32}$/.test(code) ? { code, allow: process.env["CANVAST_AGENT_ALLOW"] === "1" } : null;
};

/**
 * Take the workspace for this process. Another canvast that has it open (or is still closing: the window is gone while it
 * finishes writing to the storage) is waited for, quietly for up to 20 s, then with a question, never opened beside it: the
 * second would find the storage taken and open with nothing. False when the person chose to quit.
 */
async function holdWorkspace(workspace: string): Promise<boolean> {
  const file = holderFile(workspace);
  const other = (): boolean => {
    try {
      return runningCanvast(Number(readFileSync(file, "utf8")));
    } catch {
      return false;
    }
  };
  for (let i = 0; i < 40 && other(); i++) await pause(500);
  // (with no window there is no one to ask: the tools say it and stop)
  if (HEADLESS && other()) return void console.error(`canvast: "${basename(workspace)}" is open in another canvast window: close it first.`), false;
  while (other()) {
    const { response } = await dialog.showMessageBox({
      type: "info",
      title: "canvast",
      message: `“${basename(workspace)}” is open in another canvast window`,
      detail: "A workspace can be open in one window at a time. If you have just closed it, it is still finishing its writes: wait a moment.",
      buttons: ["Wait", "Quit"],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (response === 1) return false;
    for (let i = 0; i < 20 && other(); i++) await pause(500);
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, String(process.pid));
  return true;
}

/** The workspace the window switches to once it has closed (saved first, and asked when files are still being written). */
let switchTo: string | null = null;

/** Switch to another workspace: the window closes as always (its work written first), then the app starts again on that folder. */
function switchWorkspace(win: BrowserWindow, to: string): void {
  switchTo = to;
  win.close();
}

/** The app starts again on the folder it switches to (one workspace per window, each with its own storage). */
function relaunchOn(p: string): void {
  remember(p);
  if (process.env["CANVAST_NO_RELAUNCH"] === "1") return app.exit(0); // (tests: the switch is checked, no second app left running)
  app.relaunch({ args: process.argv.slice(1).filter((a) => !a.startsWith("--workspace=")).concat(`--workspace=${p}`) });
  app.exit(0);
}

/** The full path of `rel` inside the workspace, or an error when it is not a safe path that stays inside it (no `..`, no link out). */
async function inside(root: string, rel: string): Promise<string> {
  if (typeof rel !== "string" || !isSafeRelativePath(rel)) throw new Error("not a path inside the workspace");
  const full = resolve(root, ...rel.split("/"));
  if (!full.startsWith(root + sep)) throw new Error("not a path inside the workspace");
  // The deepest folder that exists must really be inside (a link must not lead out).
  const realRoot = await realpath(root);
  let probe = dirname(full);
  for (;;) {
    try {
      const real = await realpath(probe);
      if (real !== realRoot && !real.startsWith(realRoot + sep)) throw new Error("not a path inside the workspace");
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT" || probe === root) throw e;
      probe = dirname(probe);
    }
  }
  return full;
}

/** What a media file is, by its extension, for the element that plays it (it reads the file's own header too). */
const MEDIA_TYPES: Record<string, string> = {
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska", ogv: "video/ogg", avi: "video/x-msvideo",
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac",
};

/**
 * A readable library file of the workspace (`library/…`, never a hidden item's sealed file), served to the page's video or sound element a byte
 * range at a time, so a long film plays at once instead of after the whole file has gone through the page. Anything else is not found.
 */
async function mediaResponse(root: string, rel: string, range: string | null): Promise<Response> {
  const none = (): Response => new Response("not found", { status: 404 });
  if (!rel.startsWith("library/") || isHiddenFile(rel)) return none();
  let real: string;
  try {
    real = await realpath(await inside(root, rel)); // (the file itself must not be a link out either)
    const realRoot = await realpath(root);
    if (!real.startsWith(realRoot + sep)) return none();
  } catch {
    return none();
  }
  const info = await stat(real).catch(() => null);
  if (!info?.isFile()) return none();
  const size = info.size;
  const type = MEDIA_TYPES[rel.slice(rel.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";
  const body = (start: number, end: number): ReadableStream => Readable.toWeb(createReadStream(real, { start, end })) as ReadableStream;
  const m = /^bytes=(\d*)-(\d*)$/.exec(range?.trim() ?? "");
  if (!m || (!m[1] && !m[2])) return new Response(size ? body(0, size - 1) : "", { status: 200, headers: { "Content-Type": type, "Content-Length": String(size), "Accept-Ranges": "bytes" } });
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end || start >= size) return new Response("", { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(body(start, end), { status: 206, headers: { "Content-Type": type, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes" } });
}

/**
 * A hidden item's video or sound, served to the page's player a byte range at a time: each part is asked of the window's page, which holds the
 * key while the hidden items are open and decrypts only the chunks of that part. Nothing decrypted is written anywhere. The range asked is
 * one stream, as a readable file's is (a player asks for "from here to the end"), asked of the page 4 MiB at a time as it is read and never
 * further than it is read; not found when the page cannot answer (locked, or not a hidden item).
 */
const hiddenMediaAsks = new Map<string, (v: { bytes: Uint8Array; size: number; type: string } | null) => void>();
const HIDDEN_PART = 4 * 2 ** 20;
async function hiddenMediaResponse(win: BrowserWindow, hash: string, range: string | null): Promise<Response> {
  const none = (): Response => new Response("not found", { status: 404 });
  if (!/^[0-9a-f]{64}$/.test(hash) || win.isDestroyed()) return none();
  const ask = (from: number, to: number): Promise<{ bytes: Uint8Array; size: number; type: string } | null> =>
    new Promise((ok) => {
      const id = randomUUID();
      hiddenMediaAsks.set(id, ok);
      setTimeout(() => hiddenMediaAsks.delete(id) && ok(null), 30_000);
      win.webContents.send("canvast:hiddenMediaAsk", { id, hash, from, to });
    });
  const m = /^bytes=(\d*)-(\d*)$/.exec(range?.trim() ?? "");
  const head = await ask(0, 0);
  if (!head) return none();
  const size = head.size;
  const type = head.type || "application/octet-stream";
  if (!size) return new Response("", { status: 200, headers: { "Content-Type": type, "Content-Length": "0" } });
  const start = m && m[1] ? Number(m[1]) : m && m[2] ? Math.max(0, size - Number(m[2])) : 0;
  const asked = m && m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > asked || start >= size) return new Response("", { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  const end = asked;
  let at = start;
  const body = new ReadableStream<Uint8Array>({
    async pull(c) {
      if (at > end) return c.close();
      const to = Math.min(end + 1, at + HIDDEN_PART);
      const part = await ask(at, to);
      if (!part || part.bytes.length !== to - at) return c.error(new Error("the hidden file could not be read"));
      c.enqueue(new Uint8Array(part.bytes));
      at = to;
      if (at > end) c.close();
    },
  });
  return new Response(body, { status: 206, headers: { "Content-Type": type, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes" } });
}
ipcMain.handle("canvast:hiddenMediaAnswer", (_e, id: unknown, value: unknown) => {
  if (typeof id !== "string") return;
  const v = value as { bytes?: unknown; size?: unknown; type?: unknown } | null;
  const ok = v && v.bytes instanceof Uint8Array && typeof v.size === "number" && typeof v.type === "string" ? { bytes: v.bytes, size: v.size, type: v.type } : null;
  hiddenMediaAsks.get(id)?.(ok);
  hiddenMediaAsks.delete(id);
});

/**
 * Write a file safely: a temporary file beside it, flushed to the disk, then renamed over it (never half a file). Not `durable`:
 * not waited for on the disk (`canvast:syncFiles` does it for many at once; the app keeps its own copy until then).
 */
/**
 * Every file under a folder, at any depth (names starting with a dot, and what is in such folders, left out), with its size and
 * modification time: folders are read and files looked at many at a time (a big library on a spinning disk), with no limit on how many.
 */
/**
 * Temporary files of writes a crash or a kill cut off (`writeAtomic`): removed at start-up once old enough to be no write in progress,
 * another device's included (the stress run shortens the wait).
 */
const STALE_TMP_MS = Number(process.env["CANVAST_STALE_TMP_MS"] ?? 10 * 60_000);
// (a write's own name, exactly: `.tmp-` and a UUID, see writeAtomic. A person's own file named `notes.tmp-2` is never taken for one)
const TMP_RE = /(?:^|\/)\.tmp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const staleTmp = (name: string, mtimeMs: number): boolean => TMP_RE.test(name) && Date.now() - mtimeMs >= STALE_TMP_MS;
async function sweepTemps(dir: string): Promise<void> {
  for (const ent of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) await sweepTemps(full);
    else if (TMP_RE.test(ent.name) && staleTmp(ent.name, (await stat(full).catch(() => null))?.mtimeMs ?? Date.now())) await unlink(full).catch(() => undefined);
  }
}

async function walkFiles(dir: string, at: string): Promise<Array<{ path: string; size: number; mtimeMs: number }>> {
  const out: Array<{ path: string; size: number; mtimeMs: number }> = [];
  let folders: Array<[string, string]> = [[dir, at]];
  while (folders.length) {
    const next: Array<[string, string]> = [];
    const files: Array<[string, string]> = [];
    await Promise.all(
      folders.map(async ([d, rel]) => {
        for (const ent of await readdir(d, { withFileTypes: true }).catch(() => [])) {
          if (ent.name.startsWith(".")) continue;
          if (ent.isDirectory()) next.push([join(d, ent.name), `${rel}/${ent.name}`]);
          else if (ent.isFile()) files.push([join(d, ent.name), `${rel}/${ent.name}`]);
        }
      }),
    );
    for (let i = 0; i < files.length; i += 256) {
      await Promise.all(
        files.slice(i, i + 256).map(async ([full, rel]) => {
          const s = await stat(full).catch(() => null);
          if (s?.isFile() && staleTmp(rel, s.mtimeMs)) await unlink(full).catch(() => undefined);
          else if (s?.isFile()) out.push({ path: rel, size: s.size, mtimeMs: s.mtimeMs });
        }),
      );
    }
    folders = next;
  }
  return out;
}

/** Where hidden items opened in the system's app get their readable copies (see `canvast:openCopy`); emptied at start, lock and quit. */
const OPENED_DIR = join(app.getPath("temp"), `canvast-opened-${createHash("sha256").update(app.getPath("userData")).digest("hex").slice(0, 12)}`);
/** Readable copies the page wrote a part at a time: the only paths it can name to `openCopy` and `copyFiles`. */
const copiedByStream = new Set<string>();
/** The copy of hidden items last put on the clipboard: its mark, and its readable copies. */
let hiddenCopy: { mark: string; made: string[] } | null = null;
const dropMade = (made: readonly string[]): Promise<unknown> => Promise.all(made.map((f) => rm(dirname(f), { recursive: true, force: true }).catch(() => undefined)));
/** That copy goes: off the clipboard unless something else was copied since, and its readable copies always. Whether it left the clipboard. */
async function forgetHiddenCopy(): Promise<boolean> {
  const copy = hiddenCopy;
  if (!copy) return false;
  hiddenCopy = null;
  await dropMade(copy.made);
  const [item] = await clipboard.read().catch(() => []);
  if (!item?.types.includes(COPY_MARK) || (await (await item.getType(COPY_MARK) as Blob).text()) !== copy.mark) return false;
  clipboard.clear();
  return true;
}
const dropOpened = async (): Promise<void> => {
  await forgetHiddenCopy();
  await rm(OPENED_DIR, { recursive: true, force: true });
};
void dropOpened(); // (left by a crash)

async function writeAtomic(full: string, bytes: Uint8Array, durable = true): Promise<void> {
  await mkdir(dirname(full), { recursive: true });
  // (one of its own: two writes of a file in the same millisecond shared one, and one failed; named apart from the file's name, which with
  // `.tmp-` and an id after it went past the 255 bytes a name may have: a hidden file's long encrypted name did, ENAMETOOLONG)
  const tmp = join(dirname(full), `.tmp-${randomUUID()}`);
  const fh = await open(tmp, "w");
  try {
    await fh.writeFile(bytes);
    if (durable) await fh.sync();
  } finally {
    await fh.close();
  }
  await rename(tmp, full);
}

/** Move a file into the workspace's `.trash/` at the same relative path (numbered when one is there already). */
async function toTrash(root: string, rel: string, full: string): Promise<void> {
  let target = resolve(root, ".trash", ...rel.split("/"));
  for (let n = 2; existsSync(target); n++) target = resolve(root, ".trash", ...rel.split("/")).replace(/(\.[^./\\]+)?$/, `-${n}$1`);
  await mkdir(dirname(target), { recursive: true });
  await rename(full, target);
  // Dated when it went into the trash (a move keeps a file's own date), so emptying old ones (Settings > Storage) counts from then.
  const now = new Date();
  const touch = async (p: string): Promise<void> => {
    const s = await lstat(p).catch(() => null);
    if (s?.isDirectory()) for (const n of await readdir(p).catch(() => [])) await touch(join(p, n));
    if (s) await utimes(p, now, now).catch(() => undefined);
  };
  await touch(target);
}

/** Erase what has been in the workspace's `.trash/` longer than `days` (by its date there), then the folders it emptied. How many files. */
async function emptyOldTrash(root: string, days: number): Promise<number> {
  const cutoff = Date.now() - days * 86_400_000;
  let n = 0;
  const sweep = async (dir: string): Promise<boolean> => {
    let empty = true;
    for (const ent of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const p = join(dir, ent.name);
      if (ent.isDirectory()) {
        if (await sweep(p)) await rmdir(p).catch(() => undefined);
        else empty = false;
      } else if (((await lstat(p).catch(() => null))?.mtimeMs ?? Infinity) < cutoff) {
        await unlink(p).catch(() => undefined);
        n++;
      } else empty = false;
    }
    return empty;
  };
  await sweep(join(root, ".trash"));
  return n;
}

/**
 * Sizes of `library/`'s files as the start-up walk found them (path → size), until the folder says one changed: a library of a million
 * files is not looked at twice to show which are there. One window, one workspace, per process.
 */
const walkedSizes = new Map<string, number>();
/** Told when a file of the workspace changed (what was known of which files are there is made again). */
const walkedListeners: Array<() => void> = [];
function forgetWalked(rel: string): void {
  for (const fn of walkedListeners) fn();
  if (!walkedSizes.size) return;
  walkedSizes.delete(rel);
  if (!/\.[^/]+$/.test(rel)) for (const p of walkedSizes.keys()) if (p.startsWith(`${rel}/`)) walkedSizes.delete(p); // (a folder)
}
/**
 * A change of these files by the app: what was known of them is forgotten when it starts and again when it is done, so a look taken
 * while it ran (a moved file not yet at its new place, seen as missing) is never kept as the answer.
 */
async function changingFiles<T>(rels: readonly string[], fn: () => Promise<T>): Promise<T> {
  for (const r of rels) forgetWalked(r);
  try {
    return await fn();
  } finally {
    for (const r of rels) forgetWalked(r);
  }
}

/** The file calls of the bridge, each answering only this window's page and only inside its workspace folder. */
/** The name of this device's caches of a workspace folder in the app's own data (library database, start-up look): by its partition, so per folder, not per path. */
const cacheKey = (partition: string): string => createHash("sha256").update(partition).digest("hex").slice(0, 24);

/**
 * Caches kept by path before 0.52.4 (`<sha256 of the path>`): moved to the folder's own name when the folder at that path is the one
 * that made them, else removed (a folder renamed onto the path of one opened before must never read that one's library).
 */
function moveCaches(root: string, partition: string, same: boolean): void {
  const old = createHash("sha256").update(root).digest("hex").slice(0, 24);
  const now = cacheKey(partition);
  const data = app.getPath("userData");
  for (const [dir, ext] of [["library-db", ".sqlite"], ["library-db", ".sqlite-wal"], ["library-db", ".sqlite-shm"], ["library-looks", ".json"]] as const) {
    const from = join(data, dir, `${old}${ext}`);
    if (!existsSync(from)) continue;
    if (same && !existsSync(join(data, dir, `${now}${ext}`))) renameSync(from, join(data, dir, `${now}${ext}`));
    else rmSync(from, { force: true });
  }
}

function installFileCalls(win: BrowserWindow, root: string, partition: string): void {
  const own = (e: Electron.IpcMainInvokeEvent): void => {
    if (e !== SHARED && e.sender !== win.webContents) throw new Error("not this window");
  };
  // A read call: the page's, and a guest's of the sharing server (ADR 0184) with the same rules; only these are given to it.
  const readCall = (ch: string, fn: (e: Electron.IpcMainInvokeEvent, ...a: never[]) => unknown): void => {
    ipcMain.handle(ch, fn as (e: Electron.IpcMainInvokeEvent, ...a: unknown[]) => unknown);
    SHARE_CALLS.set(ch, async (...a) => (fn as (e: Electron.IpcMainInvokeEvent, ...a: unknown[]) => unknown)(SHARED, ...a));
  };
  // A file change: the page's, and a device's through the sharing folder when its login allows it (never a guest's /call).
  const writeCall = (ch: string, fn: (e: Electron.IpcMainInvokeEvent, ...a: never[]) => unknown): void => {
    ipcMain.handle(ch, fn as (e: Electron.IpcMainInvokeEvent, ...a: unknown[]) => unknown);
    WRITE_CALLS.set(ch, async (...a) => (fn as (e: Electron.IpcMainInvokeEvent, ...a: unknown[]) => unknown)(SHARED, ...a));
  };
  // An export outside the workspace: only into a folder the person chose in the system's dialog (tests name one), never inside the
  // workspace, and only at safe relative paths under the folder made there. Each file is read back and its SHA-256 answered.
  const exports = new Map<string, string>();
  // What each of the app's processes holds in memory (MB), for Information shown: Technical: the page, the GPU and the app itself.
  // The pairing code the canvast tools made on this computer (ADR 0205): Settings > AI agents uses it when none is typed. Only the code.
  ipcMain.handle("canvast:agentCode", (e) => {
    own(e);
    try {
      const code = (JSON.parse(readFileSync(agentsFile(), "utf8")) as { code?: unknown }).code;
      return typeof code === "string" && /^[A-Z0-9-]{4,32}$/.test(code) ? code : null;
    } catch {
      return null;
    }
  });
  ipcMain.handle("canvast:headless", (e) => {
    own(e);
    return headlessLink();
  });
  ipcMain.handle("canvast:windowPicture", async (e) => {
    own(e);
    return new Uint8Array((await win.webContents.capturePage()).toPNG());
  });
  // An alarm of the Notes view as the system's notification (Settings > Notes > Desktop alarms): a click brings the window up.
  ipcMain.handle("canvast:notify", (e, title: unknown, body: unknown, stay: unknown) => {
    own(e);
    if (stay === true && !win.isFocused()) {
      win.flashFrame(true);
      win.once("focus", () => win.flashFrame(false));
    }
    if (!Notification.isSupported()) return false;
    const n = new Notification({ title: String(title).slice(0, 200), body: String(body).slice(0, 500), silent: false, ...(stay === true ? { urgency: "critical" as const, timeoutType: "never" as const } : {}) });
    n.on("click", () => {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    });
    n.show();
    return true;
  });
  ipcMain.handle("canvast:memory", (e) => {
    own(e);
    return app.getAppMetrics().map((m) => ({ type: m.type, mb: Math.round(m.memory.workingSetSize / 1024) }));
  });
  ipcMain.handle("canvast:export", async (e, op: unknown, ...args: unknown[]) => {
    own(e);
    if (op === "begin") {
      const name = typeof args[0] === "string" && isSafeRelativePath(args[0]) && !args[0].includes("/") ? args[0] : "canvast export";
      const chosen = process.env["CANVAST_EXPORT_DIR"] ?? (await dialog.showOpenDialog(win, { title: "Export to a folder", buttonLabel: "Export here", properties: ["openDirectory", "createDirectory"] })).filePaths[0];
      if (!chosen) return null;
      const dest = await realpath(chosen);
      const realRoot = await realpath(root);
      if (dest === realRoot || dest.startsWith(realRoot + sep)) throw new Error("choose a folder outside the workspace");
      let target = join(dest, name);
      for (let n = 2; existsSync(target); n++) target = join(dest, `${name} (${n})`);
      await mkdir(target, { recursive: true });
      const id = randomUUID();
      exports.set(id, target);
      return { id, path: target };
    }
    const base = exports.get(String(args[0]));
    if (!base) throw new Error("no such export");
    if (op === "end") return void exports.delete(String(args[0]));
    if (op !== "write") throw new Error("an export call the app does not know");
    const rel = args[1];
    if (typeof rel !== "string" || !isSafeRelativePath(rel) || !(args[2] instanceof Uint8Array)) throw new Error("not a path inside the export");
    const full = resolve(base, ...rel.split("/"));
    if (!full.startsWith(base + sep)) throw new Error("not a path inside the export");
    await writeAtomic(full, args[2]);
    return createHash("sha256").update(await readFile(full)).digest("hex");
  });
  readCall("canvast:read", async (e, rel: string) => {
    own(e);
    try {
      return new Uint8Array(await readFile(await inside(root, rel)));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT" || (err as NodeJS.ErrnoException).code === "EISDIR") return null;
      throw err;
    }
  });
  // A file too big to pass through the page at once: written a part at a time to a temporary file beside its place (swept like `writeAtomic`'s when a
  // crash leaves one), made sure on the disk and read back for its SHA-256, and only then moved into its place.
  const streams = new Map<string, { tmp: string; target: string; fh: FileHandle | null; replace: boolean; copy: boolean }>();
  const begun = async (target: string, replace: boolean, copy = false): Promise<string> => {
    await mkdir(dirname(target), { recursive: true, ...(copy ? { mode: 0o700 } : {}) });
    const tmp = join(dirname(target), `.tmp-${randomUUID()}`); // (see writeAtomic: the target's own name may be long)
    const id = randomUUID();
    streams.set(id, { tmp, target, fh: await open(tmp, "w", copy ? 0o600 : 0o666), replace, copy });
    return id;
  };
  ipcMain.handle("canvast:stream", async (e, op: unknown, ...args: unknown[]) => {
    own(e);
    if (op === "begin") return begun(await inside(root, String(args[0])), args[1] === true);
    if (op === "copy") return begun(join(OPENED_DIR, randomUUID(), cleanWholeName(basename(String(args[0])), "file")), false, true);
    if (op === "save") {
      const name = cleanWholeName(basename(String(args[0])), "file");
      const chosen = process.env["CANVAST_EXPORT_DIR"] ? freeFile(join(process.env["CANVAST_EXPORT_DIR"], name)) : (await dialog.showSaveDialog(win, { title: "Save", defaultPath: name })).filePath;
      if (!chosen) return null;
      await mkdir(dirname(chosen), { recursive: true }); // (tests name a folder not made yet)
      const realRoot = await realpath(root);
      const dest = await realpath(dirname(chosen));
      if (dest === realRoot || dest.startsWith(realRoot + sep)) throw new Error("choose a place outside the workspace");
      return { id: await begun(chosen, true), path: chosen };
    }
    if (op === "export") {
      const base = exports.get(String(args[0]));
      const rel = args[1];
      if (!base || typeof rel !== "string" || !isSafeRelativePath(rel)) throw new Error("not a path inside the export");
      const full = resolve(base, ...rel.split("/"));
      if (!full.startsWith(base + sep)) throw new Error("not a path inside the export");
      return begun(full, true);
    }
    const s = streams.get(String(args[0]));
    if (!s) throw new Error("no such write");
    if (op === "append") {
      if (!s.fh || !(args[1] instanceof Uint8Array)) throw new Error("not a part of a write");
      await s.fh.appendFile(args[1]);
      return;
    }
    if (op === "read") {
      const from = args[1];
      const to = args[2];
      if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || (from as number) < 0 || (to as number) < (from as number) || (to as number) - (from as number) > 64 * 2 ** 20) throw new Error("not a part of a file");
      const fh = await open(s.tmp, "r");
      try {
        const buf = Buffer.alloc((to as number) - (from as number));
        const { bytesRead } = await fh.read(buf, 0, buf.length, from as number);
        return new Uint8Array(buf.subarray(0, bytesRead));
      } finally {
        await fh.close();
      }
    }
    if (op === "finish") {
      if (s.fh) {
        await s.fh.sync();
        await s.fh.close();
        s.fh = null;
      }
      if (args[1] === false) return { hash: "", size: (await stat(s.tmp)).size };
      const h = createHash("sha256");
      let size = 0;
      for await (const chunk of createReadStream(s.tmp)) {
        h.update(chunk as Buffer);
        size += (chunk as Buffer).length;
      }
      return { hash: h.digest("hex"), size };
    }
    if (op === "commit") {
      if (s.fh) throw new Error("a write is committed once it is finished");
      if (!s.replace && existsSync(s.target)) throw new Error("a file is already at that place");
      await rename(s.tmp, s.target);
      streams.delete(String(args[0]));
      if (s.copy) copiedByStream.add(s.target);
      return s.target;
    }
    if (op === "abort") {
      streams.delete(String(args[0]));
      await s.fh?.close().catch(() => undefined);
      await rm(s.tmp, { force: true });
      return;
    }
    throw new Error("a write call the app does not know");
  });
  readCall("canvast:part", async (e, rel: string, from: unknown, to: unknown) => {
    own(e);
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || (from as number) < 0 || (to as number) < (from as number) || (to as number) - (from as number) > 64 * 2 ** 20) throw new Error("not a part of a file");
    try {
      const fh = await open(await inside(root, rel), "r");
      try {
        const buf = Buffer.alloc((to as number) - (from as number));
        const { bytesRead } = await fh.read(buf, 0, buf.length, from as number);
        return new Uint8Array(buf.subarray(0, bytesRead));
      } finally {
        await fh.close();
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT" || (err as NodeJS.ErrnoException).code === "EISDIR") return null;
      throw err;
    }
  });
  readCall("canvast:head", async (e, rel: string) => {
    own(e);
    try {
      const fh = await open(await inside(root, rel), "r");
      try {
        const buf = Buffer.alloc(1024);
        const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
        return buf.subarray(0, bytesRead).toString("utf8");
      } finally {
        await fh.close();
      }
    } catch {
      return null;
    }
  });
  readCall("canvast:exists", async (e, rel: string) => {
    own(e);
    try {
      return (await stat(await inside(root, rel))).isFile();
    } catch {
      return false;
    }
  });
  readCall("canvast:folderExists", async (e, rel: string) => {
    own(e);
    try {
      return (await stat(await inside(root, rel))).isDirectory();
    } catch {
      return false;
    }
  });
  writeCall("canvast:write", async (e, rel: string, bytes: Uint8Array, durable: unknown = true) => {
    own(e);
    if (!(bytes instanceof Uint8Array)) throw new Error("bytes expected");
    await changingFiles([String(rel)], async () => writeAtomic(await inside(root, rel), bytes, durable !== false));
  });
  // Many files' sizes at once (whether the library's files are still there), without reading them. A link is not followed (lstat), so a
  // path can only ever say something about the workspace folder itself.
  readCall("canvast:sizes", async (e, rels: unknown) => {
    own(e);
    if (!Array.isArray(rels)) throw new Error("paths expected");
    return Promise.all(
      rels.map(async (r) => {
        if (typeof r !== "string" || !isSafeRelativePath(r)) return null;
        const walked = walkedSizes.get(r);
        if (walked !== undefined) return walked;
        const full = resolve(root, ...r.split("/"));
        if (!full.startsWith(root + sep)) return null;
        try {
          const s = await lstat(full);
          return s.isFile() ? s.size : null;
        } catch {
          return null;
        }
      }),
    );
  });
  // A file of the workspace opened in the system's default app for its kind (one canvast cannot show, or to edit it elsewhere).
  // A hidden item's readable copy, for the system's app: in this app's own temporary folder (mode 700, a file 600), never in the
  // workspace; deleted on lock (the page asks), when the app quits, and at the next start for any a crash left.
  ipcMain.handle("canvast:openCopy", async (e, name: unknown, bytes: unknown) => {
    own(e);
    if (typeof name !== "string") throw new Error("not a file to open");
    // (a copy too big to pass through the page: already written, by the page, a part at a time)
    if (typeof bytes === "string" && copiedByStream.has(bytes)) return process.env["CANVAST_NO_OPEN"] === "1" ? "" : shell.openPath(bytes);
    if (!(bytes instanceof Uint8Array)) throw new Error("not a file to open");
    const dir = join(OPENED_DIR, randomUUID());
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const file = join(dir, cleanWholeName(basename(name), "file"));
    await writeFile(file, bytes, { mode: 0o600 });
    return process.env["CANVAST_NO_OPEN"] === "1" ? "" : shell.openPath(file); // (tests: the copy is made, no app is started)
  });
  // A Pins window floated over every app (ADR 0208): a page of the picture of its canvas (view only), in a small window kept on top of
  // the others, sandboxed, with nothing to reach but its picture; the app sends a new picture as the canvas changes (`floatFrame`). Its file goes when it closes.
  const floats = new Map<string, BrowserWindow>();
  ipcMain.handle("canvast:floatWindow", async (e, title: unknown, html: unknown) => {
    own(e);
    if (typeof title !== "string" || typeof html !== "string" || html.length > 200 * 1024 * 1024) throw new Error("not a reference window");
    const dir = join(OPENED_DIR, randomUUID());
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const file = join(dir, "reference.html");
    await writeFile(file, html, { mode: 0o600 });
    const float = new BrowserWindow({ width: 480, height: 400, alwaysOnTop: true, title: title.slice(0, 80) || "Reference", autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true } });
    float.setAlwaysOnTop(true, "floating");
    float.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    float.webContents.on("will-navigate", (ev) => ev.preventDefault());
    const id = randomUUID();
    floats.set(id, float);
    float.on("closed", () => {
      floats.delete(id);
      void rm(dir, { recursive: true, force: true }).catch(() => undefined);
    });
    await float.loadFile(file);
    return id;
  });
  // (its page runs no script of its own: the new picture is put in by this process, a PNG as a data URL and nothing else)
  ipcMain.handle("canvast:floatFrame", async (e, id: unknown, picture: unknown) => {
    own(e);
    const float = typeof id === "string" ? floats.get(id) : undefined;
    if (!float || float.isDestroyed()) return false;
    if (typeof picture !== "string" || !picture.startsWith("data:image/png;base64,") || picture.length > 64 * 1024 * 1024) return true;
    await float.webContents.executeJavaScript(`void (document.querySelector("img").src = ${JSON.stringify(picture)})`).catch(() => undefined);
    return true;
  });
  // Real files on the system clipboard, of any kind: the workspace's own, and readable copies of hidden items (made as for opening them, deleted the same way).
  ipcMain.handle("canvast:copyFiles", async (e, rels: unknown, copies: unknown, also: unknown) => {
    own(e);
    if (!Array.isArray(rels) || !Array.isArray(copies)) throw new Error("not files to copy");
    const fulls = await Promise.all(rels.map((r) => inside(root, String(r))));
    const made: string[] = [];
    for (const c of copies as Array<{ name?: unknown; bytes?: unknown }>) {
      if (typeof c?.bytes === "string" && copiedByStream.has(c.bytes)) {
        fulls.push(c.bytes);
        made.push(c.bytes);
        continue;
      }
      if (typeof c?.name !== "string" || !(c.bytes instanceof Uint8Array)) throw new Error("not a file to copy");
      const dir = join(OPENED_DIR, randomUUID());
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const file = join(dir, cleanWholeName(basename(c.name), "file"));
      await writeFile(file, c.bytes, { mode: 0o600 });
      fulls.push(file);
      made.push(file);
    }
    // (as file managers read files: a list of addresses for most, the same list after a word for those of GNOME)
    const urls = fulls.map((f) => pathToFileURL(f).href);
    const { svg, png, text, hidden } = (also ?? {}) as ClipboardAlso & { hidden?: unknown };
    const mark = hidden === true ? randomUUID() : undefined;
    await clipboard.write([new ClipboardItem(clipboardEntries(urls, { svg, png, text, ...(mark ? { mark } : {}) }, process.platform))]);
    if (mark) {
      // (the one before it is over: its readable copies go, and the clipboard already holds this)
      const before = hiddenCopy;
      hiddenCopy = { mark, made };
      if (before) await dropMade(before.made);
    }
    return fulls.length || (svg !== undefined || png !== undefined || text !== undefined ? 1 : 0); // (how many things went)
  });
  // A real file drag out of the app (only the workspace's own files: a hidden item's is encrypted, and is not asked for). The picture under the pointer is a plain tile.
  ipcMain.removeAllListeners("canvast:startDrag");
  ipcMain.on("canvast:startDrag", (e, rels: unknown) => {
    if (e.sender !== win.webContents || !Array.isArray(rels) || !rels.length) return;
    void Promise.all(rels.map((r) => inside(root, String(r)))).then((fulls) => {
      if (win.isDestroyed()) return;
      e.sender.startDrag({ file: fulls[0]!, files: fulls, icon: nativeImage.createFromBitmap(Buffer.alloc(32 * 32 * 4, 0x88), { width: 32, height: 32 }) });
    }, () => undefined);
  });
  ipcMain.handle("canvast:frame", (e) => {
    own(e);
    return { saved: readFrame(), window: frameAtStart, remember: readRemember() };
  });
  ipcMain.handle("canvast:setRememberSize", (e, on: unknown) => {
    own(e);
    if (typeof on === "boolean") writeWindowFile(on ? { remember: true } : { remember: false, bounds: undefined, maximized: undefined });
  });
  ipcMain.handle("canvast:setFrame", (e, mode: unknown) => {
    own(e);
    if (mode === "system" || mode === "off") saveFrame(mode);
  });
  ipcMain.removeAllListeners("canvast:windowAct");
  ipcMain.on("canvast:windowAct", (e, act: unknown) => {
    if (e.sender !== win.webContents) return;
    if (act === "minimize") win.minimize();
    else if (act === "maximize") (win.isMaximized() ? win.unmaximize() : win.maximize());
    else if (act === "close") win.close();
  });
  ipcMain.handle("canvast:forgetHiddenCopy", (e) => {
    own(e);
    return forgetHiddenCopy();
  });
  ipcMain.handle("canvast:dropOpened", (e) => {
    own(e);
    return dropOpened();
  });
  ipcMain.handle("canvast:openFile", async (e, rel: string) => {
    own(e);
    return shell.openPath(await inside(root, rel));
  });
  // A file of the workspace shown in the system's file manager: its folder opened with the file selected.
  ipcMain.handle("canvast:showFile", async (e, rel: string) => {
    own(e);
    shell.showItemInFolder(await inside(root, rel));
  });
  // Files written without waiting for the disk, now on it: on Linux one request for the whole file system (one wait for the
  // disk instead of one per file), else each file in turn.
  ipcMain.handle("canvast:syncFiles", async (e, rels: unknown) => {
    own(e);
    if (!Array.isArray(rels)) throw new Error("paths expected");
    const fulls = await Promise.all(rels.map((r) => inside(root, String(r))));
    if (process.platform === "linux") {
      const ok = await new Promise<boolean>((done) => execFile("sync", ["-f", root], (err) => done(!err)));
      if (ok) return;
    }
    for (const full of fulls) {
      const fh = await open(full, "r+").catch(() => null);
      if (!fh) continue;
      try {
        await fh.sync();
      } finally {
        await fh.close();
      }
    }
  });
  writeCall("canvast:remove", async (e, rel: string, how: unknown = "trash") => {
    own(e);
    await changingFiles([String(rel)], async () => {
      const full = await inside(root, rel);
      if (!existsSync(full)) return;
      if (how === "erase") return rm(full, { recursive: true, force: true });
      if (how === "system") return shell.trashItem(full);
      if (rel === ".trash" || rel.startsWith(".trash/")) throw new Error("already in the trash");
      await toTrash(root, rel, full);
    });
  });
  ipcMain.handle("canvast:emptyOldTrash", async (e, days: unknown) => {
    own(e);
    if (!Number.isInteger(days) || (days as number) < 1) return 0;
    return emptyOldTrash(root, days as number);
  });
  writeCall("canvast:rename", async (e, from: string, to: string) => {
    own(e);
    await changingFiles([String(from), String(to)], async () => {
      const a = await inside(root, from);
      const b = await inside(root, to);
      if (existsSync(b) && a.toLowerCase() !== b.toLowerCase()) throw new Error(`${to} is already there`);
      await mkdir(dirname(b), { recursive: true });
      await rename(a, b);
    });
  });
  ipcMain.handle("canvast:erase", async (e, rel: string) => {
    own(e);
    await changingFiles([String(rel)], async () => {
      try {
        if ((await stat(await inside(root, rel))).isFile()) await unlink(await inside(root, rel));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      }
    });
  });
  writeCall("canvast:makeFolder", async (e, rel: string) => {
    own(e);
    await mkdir(await inside(root, rel), { recursive: true });
  });
  ipcMain.handle("canvast:removeEmptyFolder", async (e, rel: string) => {
    own(e);
    try {
      await rmdir(await inside(root, rel)); // (refused by the system unless the folder is empty)
      return true;
    } catch {
      return false;
    }
  });
  // (the folder for file managers reads the library straight from here: its files with their times, a file as it is sent)
  setShareDisk({
    files: async () => (await walkFiles(join(root, "library"), "library")).map((f) => ({ path: f.path.slice("library/".length), size: f.size, at: f.mtimeMs })),
    open: async (rel, from, to) => {
      const full = await inside(root, rel);
      if (!(await lstat(full).catch(() => null))?.isFile() || to <= from) return null; // (never a link)
      return createReadStream(full, { start: from, end: to - 1 });
    },
  });
  readCall("canvast:tree", async (e, rel: string) => {
    own(e);
    return (await walkFiles(await inside(root, rel), rel)).map(({ path, size }) => ({ path, size }));
  });
  // Start-up: what changed in library/ since the last look (each file's size and modification time against the look kept for this
  // workspace in the app's own folder), so a big library is not looked through file by file in the page. Null the first time (the
  // page then looks at everything). The look is kept only once the page says it has taken what changed (`libraryLookDone`).
  let look: Map<string, string> | null = null;
  const lookFile = join(app.getPath("userData"), "library-looks", `${cacheKey(partition)}.json`);
  ipcMain.handle("canvast:libraryChanges", async (e) => {
    own(e);
    await Promise.all([sweepTemps(join(root, ".canvast")), sweepTemps(join(root, ".hidden")), sweepTemps(join(root, "library"))]);
    const walked = await walkFiles(join(root, "library"), "library");
    walkedSizes.clear();
    for (const f of walked) walkedSizes.set(f.path, f.size);
    for (const fn of walkedListeners) fn();
    look = new Map(walked.map((f) => [f.path, `${f.size}:${Math.round(f.mtimeMs)}`]));
    let before: Record<string, string> | null = null;
    try {
      before = JSON.parse(await readFile(lookFile, "utf8")) as Record<string, string>;
    } catch {
      before = null;
    }
    if (!before) return null;
    const changed = [...look].filter(([p, v]) => before![p] !== v).map(([p]) => p);
    for (const p of Object.keys(before)) if (!look.has(p)) changed.push(p);
    return changed;
  });
  ipcMain.handle("canvast:libraryLookDone", async (e) => {
    own(e);
    if (!look) return;
    mkdirSync(dirname(lookFile), { recursive: true });
    await writeAtomic(lookFile, Buffer.from(JSON.stringify(Object.fromEntries(look))), true);
    look = null;
  });
  // The library (desktop/library-db.ts): this workspace's SQLite file in the app's own data, opened on first use.
  let lib: Library | null = null;
  let index: LibraryIndex | null = null;
  const library = (): Library => {
    if (lib) return lib;
    const dir = join(app.getPath("userData"), "library-db");
    mkdirSync(dir, { recursive: true });
    lib = new Library(openLibraryDb(join(dir, `${cacheKey(partition)}.sqlite`)));
    index = new LibraryIndex(lib);
    // (an item's file or record changed: only it is looked at again, not every file of the library, B27)
    // (also while the first look runs: what changed during it is looked at again)
    lib.listeners.push((op) => {
      if (op.t !== "rec" && op.t !== "entry") return;
      if (absentDirty.size < 50_000) return void absentDirty.add(op.hash);
      absentDrop(); // (past that many, everything is looked at again: fewer to hold)
    });
    return lib;
  };
  // The active items whose file is not there, kept until a file or a record changes.
  let absentCache: { absent: Set<string>; gone: Set<string> } | null = null;
  /** The items changed since `absentCache` was made: looked at again on the next ask. */
  const absentDirty = new Set<string>();
  /** Counts each time the whole look is started over: a look begun before it is not kept. */
  let absentGen = 0;
  const absentDrop = (): void => {
    absentCache = null;
    absentDirty.clear();
    absentGen++;
  };
  walkedListeners.push(absentDrop);
  /** Whether each of these items' file is there (and of its size): looked at for them alone. */
  const presentOf = async (rows: Array<[string, string | null, number | null]>): Promise<Set<string>> => {
    const out = new Set<string>();
    await Promise.all(rows.map(async ([hash, file, size]) => {
      if (!file || size === null || !isSafeRelativePath(file) || !(file.startsWith("library/") || isHiddenFile(file))) return;
      let got = walkedSizes.get(file);
      if (got === undefined) got = await lstat(join(root, ...file.split("/"))).then((st) => (st.isFile() ? st.size : -1), () => -1);
      if (isHiddenFile(file) ? got >= size + SEAL_OVERHEAD : got >= 0) out.add(hash); // (changed outside, it is there: not missing)
    }));
    return out;
  };
  /** The active items whose file is not there (`gone`: what the library calls missing, so never a file that was only changed outside the app, which deleting a missing item would trash), and those and the changed ones (`absent`: what a look through the folder asks about). */
  const absentNow = async (l: Library): Promise<{ absent: Set<string>; gone: Set<string> }> => {
    const look = async (out: { absent: Set<string>; gone: Set<string> }, [hash, file, size]: [string, string | null, number | null]): Promise<void> => {
      if (!file || size === null || !isSafeRelativePath(file) || !(file.startsWith("library/") || isHiddenFile(file))) return void (out.absent.add(hash), out.gone.add(hash));
      let got = walkedSizes.get(file);
      if (got === undefined) got = await lstat(join(root, ...file.split("/"))).then((st) => (st.isFile() ? st.size : -1), () => -1);
      if (isHiddenFile(file) ? got < size + SEAL_OVERHEAD : got !== size) out.absent.add(hash);
      if (isHiddenFile(file) ? got < size + SEAL_OVERHEAD : got < 0) out.gone.add(hash);
    };
    const SELECT = "SELECT e.hash, r.file, json_extract(r.json, '$.size') FROM entries e LEFT JOIN recs r ON r.hash = e.hash WHERE e.state = 'active'";
    if (absentCache) {
      if (!absentDirty.size) return absentCache;
      // (a new answer, not the old one changed in place: the index takes the same one as already known and would keep what it set)
      const cache = { absent: new Set(absentCache.absent), gone: new Set(absentCache.gone) };
      absentCache = cache;
      const changed = [...absentDirty];
      absentDirty.clear(); // (a change made while these are looked at is looked at next time)
      for (const h of changed) (cache.absent.delete(h), cache.gone.delete(h));
      const some = l.db.prepare(`${SELECT} AND e.hash IN (SELECT value FROM json_each(?))`).raw().all(JSON.stringify(changed)) as Array<[string, string | null, number | null]>;
      await Promise.all(some.map((row) => look(cache, row)));
      return cache;
    }
    absentDirty.clear();
    const gen = absentGen;
    const rows = l.db.prepare(SELECT).raw().all() as Array<[string, string | null, number | null]>;
    const out = { absent: new Set<string>(), gone: new Set<string>() };
    for (let i = 0; i < rows.length; i += 2000) {
      await Promise.all(rows.slice(i, i + 2000).map((row) => look(out, row)));
    }
    if (gen === absentGen) absentCache = out;
    return out;
  };
  const HASH = /^[0-9a-f]{64}(~[1-9][0-9]{0,5})?$/; // (an item: its content's hash, or a copy's `<hash>~<n>`, as ITEM_KEY_RE)
  const hashes = (a: unknown): string[] => (Array.isArray(a) ? a.filter((h): h is string => typeof h === "string" && HASH.test(h)) : []);
  // (what the page sends is checked: kinds, hashes and values; no SQL from the page)
  const opOf = (o: unknown): LibraryOp | null => {
    if (!o || typeof o !== "object") return null;
    const { t, hash, k, v } = o as { t?: unknown; hash?: unknown; k?: unknown; v?: unknown };
    if (t === "meta") return typeof k === "string" && k.length < 200 ? { t, k, v } : null;
    if (t === "part") return typeof k === "string" && /^[0-9a-f]{1,2}$/.test(k) && (v === null || (typeof v === "string" && /^[0-9a-f]{64}$/.test(v))) ? { t, k, v } : null;
    if (typeof hash !== "string" || !HASH.test(hash)) return null;
    if (t === "seen") return v === null || typeof v === "string" ? { t, hash, v } : null;
    if (t !== "entry" && t !== "rec") return null;
    if (v !== null && (!v || typeof v !== "object" || (v as { hash?: unknown }).hash !== hash)) return null;
    return { t, hash, v } as LibraryOp;
  };
  const WHERE = { all: "1", active: "state = 'active'", deleted: "state = 'deleted'", hidden: "hidden = 1" } as const;
  readCall("canvast:lib", async (e, op: unknown, ...args: unknown[]) => {
    own(e);
    const l = library();
    switch (op) {
      case "get":
        return l.get(hashes(args[0]));
      case "entries":
        return l.entriesText(WHERE[args[0] as keyof typeof WHERE] ?? WHERE.all);
      case "changes":
        return l.changes(Number(args[0]), String(args[1]));
      case "recs":
        return l.recsText(args[0] === "sealed");
      case "byFile":
        return typeof args[0] === "string" ? (l.byFile(args[0]) ?? null) : null;
      case "meta":
        return typeof args[0] === "string" ? (l.meta(args[0]) ?? null) : null;
      case "apply": {
        const ops = Array.isArray(args[0]) ? args[0].map(opOf) : [];
        if (ops.some((o) => !o)) throw new Error("a library change the app does not know");
        return void l.apply(ops as LibraryOp[]);
      }
      case "sync": {
        const keys = Array.isArray(args[0]) ? args[0].filter((k): k is string => typeof k === "string" && /^[0-9a-f]{1,2}$/.test(k)) : [];
        const extra = Array.isArray(args[1]) ? args[1].map(readItem).filter((i): i is LibraryItem => i !== null) : [];
        const read = (key: string): Buffer | null => {
          try {
            return readFileSync(join(root, ".canvast", "library", `items-${key}.json`));
          } catch {
            return null;
          }
        };
        const copies = Array.isArray(args[4]) ? args[4].map(readItem).filter((i): i is LibraryItem => i !== null) : [];
        return l.sync(keys, read, extra, args[2] === true, (done, total) => !win.webContents.isDestroyed() && win.webContents.send("canvast:libProgress", done, total), args[3] === true, (file) => isSafeRelativePath(file) && existsSync(join(root, file)), copies);
      }
      case "write": {
        const only = args[0] === null ? null : hashes(args[0]);
        const at = (rel: string): string => join(root, ...rel.split("/"));
        return l.writeParts(only, typeof args[1] === "number" ? args[1] : 10_000, {
          read: (rel) => {
            try {
              return readFileSync(at(rel));
            } catch {
              return null;
            }
          },
          exists: (rel) => existsSync(at(rel)),
          write: (rel, text) => writeAtomic(at(rel), Buffer.from(text)),
          remove: (rel) => unlink(at(rel)).catch(() => undefined),
        }, args[2] === true);
      }
      case "unnamed": {
        // (library/ walked here: the files no record names, with their sizes; a million known files never cross to the page)
        const walked = await walkFiles(join(root, "library"), "library");
        return l.unnamed(walked).map(({ path, size, was }) => (was ? { path, size, was } : { path, size }));
      }
      case "holds":
        return typeof args[0] === "string" && l.holds(args[0]);
      case "absent":
        // Which active items' files are not there (or, but for `gone`, not of their size), looked at here: the sizes of the start-up walk, else each file.
        return [...(await absentNow(l))[args[0] === true ? "gone" : "absent"]];
      case "query": {
        // (which files are missing is known for every list: a missing item is listed under Missing only. After the first look, only what
        // changed is looked at again)
        const q = args[0] as LibraryQuery;
        return index!.query(q, (await absentNow(l)).gone);
      }
      case "counts":
        // (how many are missing is looked at again after each change, in a library of any size: the Missing row shows them)
        index!.setAbsent((await absentNow(l)).gone);
        return index!.counts(args[0] === true, Array.isArray(args[1]) ? args[1].filter((x): x is string => typeof x === "string").slice(0, 5000) : []);
      case "fieldKeys":
        return index!.fieldKeys(args[0] === true);
      case "fieldValues":
        return index!.fieldValues(String(args[0]), args[1] === true);
      case "listed": {
        // Some items for the view to draw: their entries, and whether each one's file is there (looked at for them alone).
        const rows = l.get(hashes(args[0]));
        const here = await presentOf(rows.map(([h, , r]) => [h, r?.ext && r.file ? r.file : null, r?.size ?? null]));
        return rows.flatMap(([h, e]) => (e ? [{ ...e, present: here.has(h) }] : []));
      }
      case "orphans":
        return l.orphansText();
      case "pending":
        return l.pending();
      case "parts": {
        return l.parts();
      }
      case "reset":
        index?.reset();
        absentDrop();
        return void l.reset();
      default:
        throw new Error("not a library call");
    }
  });
  readCall("canvast:canvasFiles", async (e) => {
    own(e);
    const out: string[] = [];
    const boards = join(root, ...BOARDS_DIR.split("/"));
    for (const d of await readdir(boards, { withFileTypes: true }).catch(() => [])) {
      if (!d.isDirectory() || d.name.startsWith(".")) continue;
      for (const f of await readdir(join(boards, d.name), { withFileTypes: true }).catch(() => [])) if (f.isFile() && f.name.endsWith(".cvst")) out.push(`${BOARDS_DIR}/${d.name}/${f.name}`);
    }
    return out;
  });
  // The Hidden password stretched with scrypt (RFC 7914), natively: the page's WebCrypto has no memory-hard function (and Electron's
  // crypto has no Argon2). Only the ranges a vault may name are done (a page cannot ask for gigabytes); nothing is kept.
  ipcMain.handle("canvast:scrypt", async (e, password: string, salt: Uint8Array, N: number, r: number, p: number) => {
    own(e);
    if (typeof password !== "string" || !(salt instanceof Uint8Array) || salt.length < 16 || salt.length > 64) throw new Error("bad scrypt input");
    if (!Number.isInteger(Math.log2(N)) || N < 2 ** 14 || N > 2 ** 20 || !Number.isInteger(r) || r < 8 || r > 16 || !Number.isInteger(p) || p < 1 || p > 4) throw new Error("bad scrypt parameters");
    const key = await new Promise<Buffer>((done, fail) => scrypt(Buffer.from(password, "utf8"), Buffer.from(salt), 32, { N, r, p, maxmem: 256 * N * r + 2 ** 24 }, (err, k) => (err ? fail(err) : done(k))));
    return new Uint8Array(key);
  });
  readCall("canvast:hash", async (e, rel: string) => {
    own(e);
    try {
      const h = createHash("sha256");
      for await (const chunk of createReadStream(await inside(root, rel))) h.update(chunk as Buffer);
      return h.digest("hex");
    } catch {
      return null;
    }
  });
  readCall("canvast:list", async (e, rel: string) => {
    own(e);
    try {
      return (await readdir(await inside(root, rel), { withFileTypes: true })).filter((d) => d.isFile()).map((d) => d.name);
    } catch {
      return [];
    }
  });
}

/**
 * Tell the page which paths of the workspace folder changed (ADR 0177, "Changes from outside the app"), a second after the
 * last change, in one message. The app's own temporary files and the trash are left out.
 */
function watchFolder(win: BrowserWindow, root: string): void {
  const pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const skipped = (rel: string): boolean => /^\.trash(\/|$)|^\.canvast\/moving(\/|$)|\.tmp-/.test(rel);
  let close: () => void;
  let toldLimit = false;
  let limitTimer: ReturnType<typeof setTimeout> | null = null;
  try {
    close = watchTree(root, skipped, (count) => {
      // (the system's limit on watched folders, Linux's inotify watches: said once, with the count once the walk is done)
      if (toldLimit) return;
      if (limitTimer) clearTimeout(limitTimer);
      limitTimer = setTimeout(() => {
        toldLimit = true;
        if (!win.isDestroyed()) win.webContents.send("canvast:watchLimit", count);
      }, 3000);
    }, (rel) => {
      if (skipped(rel)) return;
      forgetWalked(rel);
      pending.add(rel);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!win.isDestroyed()) win.webContents.send("canvast:changed", [...pending]);
        shareChanged([...pending]);
        pending.clear();
      }, 1000);
    });
  } catch {
    return; // (no watching on this system: changes are still read at the next start)
  }
  win.on("closed", () => close());
}

/** How often a folder the system would not let the app watch is looked at instead. */
const WATCH_POLL_MS = Number(process.env.CANVAST_WATCH_POLL_MS) || 30_000;

/**
 * Watch a folder and every folder in it; `onChange` gets each changed path, relative, with `/`. Linux has no recursive watch
 * of its own, and Node's stand-in watches every file and reads a folder again, synchronously, on each change in it: an
 * import writing thousands of files into one folder then held this process for minutes (the window stayed blank). Here each
 * folder is watched once (a folder's watch reports its files) and a new folder is added when it appears, never blocking.
 */
function watchTree(root: string, skip: (rel: string) => boolean, onLimit: (unwatched: number) => void, onChange: (rel: string) => void): () => void {
  if (process.platform !== "linux") {
    const w = watch(root, { recursive: true }, (_event, name) => name && onChange(name.toString().split(sep).join("/")));
    return () => w.close();
  }
  const watchers = new Map<string, ReturnType<typeof watch>>(); // (by folder, relative; "" is the root)
  let closed = false;
  const drop = (rel: string): void => {
    for (const [d, w] of watchers) {
      if (d !== rel && !d.startsWith(`${rel}/`)) continue;
      w.close();
      watchers.delete(d);
    }
  };
  // Folders the system would not let us watch (its limit on watched folders reached: ENOSPC, or too many open files): looked at every
  // POLL_MS instead, their names, sizes and dates compared, and each change said as a watch would. Watching is tried again each time.
  const unwatched = new Map<string, Map<string, string> | null>();
  const add = async (rel: string): Promise<void> => {
    if (closed || watchers.has(rel) || (rel && skip(rel))) return;
    const full = rel ? join(root, ...rel.split("/")) : root;
    let w: ReturnType<typeof watch> | null = null;
    try {
      w = watch(full, (event, name) => {
        if (!name) return;
        const child = rel ? `${rel}/${name.toString()}` : name.toString();
        if (skip(child)) return;
        onChange(child);
        // A name that came or went: a folder made (or moved in) is watched too, one removed is let go.
        if (event === "rename") void stat(join(full, name.toString())).then((s) => (s.isDirectory() ? add(child) : undefined), () => drop(child));
      });
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code !== "ENOSPC" && code !== "EMFILE" && code !== "ENFILE") return; // (gone already, or not readable)
      if (!unwatched.has(rel)) {
        unwatched.set(rel, await looks(full));
        onLimit(unwatched.size);
      }
    }
    if (w) {
      w.on("error", () => drop(rel));
      watchers.set(rel, w);
      unwatched.delete(rel);
    }
    for (const d of await readdir(full, { withFileTypes: true }).catch(() => [])) if (d.isDirectory()) await add(rel ? `${rel}/${d.name}` : d.name);
  };
  /** What a folder holds, for the look that stands for a watch: each name with its kind, size and date. Null: not there. */
  const looks = async (full: string): Promise<Map<string, string> | null> => {
    const ds = await readdir(full, { withFileTypes: true }).catch(() => null);
    if (!ds) return null;
    const out = new Map<string, string>();
    for (const d of ds) {
      const st = await stat(join(full, d.name)).catch(() => null);
      out.set(d.name, st ? `${d.isDirectory() ? "d" : "f"}${st.size}:${st.mtimeMs}` : "?");
    }
    return out;
  };
  const poll = setInterval(() => {
    void (async () => {
      for (const [rel, was] of [...unwatched]) {
        if (closed) return;
        const full = rel ? join(root, ...rel.split("/")) : root;
        const now = await looks(full);
        if (!now) {
          unwatched.delete(rel); // (gone: its parent's look or watch says so)
          continue;
        }
        for (const name of new Set([...(was?.keys() ?? []), ...now.keys()])) {
          if (was?.get(name) === now.get(name)) continue;
          const child = rel ? `${rel}/${name}` : name;
          if (!skip(child)) onChange(child);
          if (now.get(name)?.startsWith("d")) await add(child);
        }
        unwatched.set(rel, now);
        // (a watch freed meanwhile: this folder is watched again)
        if (unwatched.has(rel)) {
          unwatched.delete(rel);
          await add(rel);
        }
      }
    })();
  }, WATCH_POLL_MS);
  void add("");
  return () => {
    closed = true;
    clearInterval(poll);
    for (const w of watchers.values()) w.close();
    watchers.clear();
    unwatched.clear();
  };
}

/** The folder's own id, in the folder (`.canvast/folder.json`): a new folder at the path of a deleted one is another workspace. */
const FOLDER_FILE = join(".canvast", "folder.json");
const FOLDER_ID_RE = /^[0-9a-f]{32}$/;
const partitionsFile = (): string => join(app.getPath("userData"), "partitions.json");
/** Which storage partition each workspace folder uses on this device: by path, with the folder's id. */
type Partitions = Record<string, { id: string; partition: string }>;

function readPartitions(): Partitions {
  try {
    const p = JSON.parse(readFileSync(partitionsFile(), "utf8")) as Partitions;
    return p && typeof p === "object" ? p : {};
  } catch {
    return {};
  }
}

function readFolderId(workspace: string): string | null {
  try {
    const id = (JSON.parse(readFileSync(join(workspace, FOLDER_FILE), "utf8")) as { id?: unknown }).id;
    return typeof id === "string" && FOLDER_ID_RE.test(id) ? id : null;
  } catch {
    return null;
  }
}

const hashed = (text: string): string => `persist:ws-${createHash("sha256").update(text).digest("hex").slice(0, 24)}`;

/**
 * The storage partition of a workspace folder (its cache on this device): one per folder, not per path, so a folder made
 * where a deleted one was never opens the deleted one's boards, library or passwords. A folder that has no id yet gets one;
 * one made before folders had ids keeps the partition it had (named by its path). A partition left behind by a folder that
 * is gone from that path is cleared: what it held was a cache of that folder.
 */
async function partitionOf(workspace: string): Promise<string> {
  const known = readPartitions();
  const legacy = hashed(workspace);
  let id = readFolderId(workspace);
  let partition: string;
  if (id && known[workspace]?.id === id) partition = known[workspace].partition;
  else if (id) partition = hashed(`${workspace}\n${id}`);
  else {
    id = randomBytes(16).toString("hex");
    const before = existsSync(join(workspace, ".canvast", "workspace.json")) && !known[workspace];
    partition = before ? legacy : hashed(`${workspace}\n${id}`);
    mkdirSync(join(workspace, ".canvast"), { recursive: true });
    writeFileSync(join(workspace, FOLDER_FILE), JSON.stringify({ format: "canvast-folder", version: 1, id }, null, 1));
  }
  const onDisk = (p: string): boolean => existsSync(join(app.getPath("userData"), "Partitions", p.slice("persist:".length)));
  const inUse = (p: string): boolean => Object.entries(known).some(([path, k]) => path !== workspace && k.partition === p);
  for (const p of new Set([known[workspace]?.partition, legacy])) {
    if (p && p !== partition && !inUse(p)) {
      if (onDisk(p)) await session.fromPartition(p).clearStorageData().catch(() => undefined);
      for (const f of [`library-db/${cacheKey(p)}.sqlite`, `library-db/${cacheKey(p)}.sqlite-wal`, `library-db/${cacheKey(p)}.sqlite-shm`, `library-looks/${cacheKey(p)}.json`]) rmSync(join(app.getPath("userData"), f), { force: true });
    }
  }
  moveCaches(await realpath(workspace), partition, known[workspace]?.partition === partition || (!known[workspace] && partition === legacy));
  known[workspace] = { id, partition };
  mkdirSync(app.getPath("userData"), { recursive: true });
  writeFileSync(partitionsFile(), JSON.stringify(known, null, 2));
  return partition;
}

async function openWindow(workspace: string): Promise<void> {
  const partition = await partitionOf(workspace);
  const ses = session.fromPartition(partition);
  // The app itself, and the workspace's readable library files for its video and sound elements (a part at a time); any other path is not found.
  ses.protocol.handle(SCHEME, (req) => {
    const url = new URL(req.url);
    if (url.host === "canvast" && url.pathname.startsWith("/media/")) {
      let rel = "";
      try {
        rel = decodeURIComponent(url.pathname.slice("/media/".length));
      } catch {
        return new Response("not found", { status: 404 });
      }
      return mediaResponse(workspace, rel, req.headers.get("range"));
    }
    if (url.host === "canvast" && url.pathname.startsWith("/hidden-media/")) return hiddenMediaResponse(win, url.pathname.slice("/hidden-media/".length), req.headers.get("range"));
    if (url.host !== "canvast" || (url.pathname !== "/" && url.pathname !== "/canvast.html")) return new Response("not found", { status: 404 });
    return net.fetch(pathToFileURL(HTML).toString());
  });
  // What the page may ask for: the clipboard (copy and paste) and to keep its storage. Nothing else.
  const allowed = new Set(["clipboard-read", "clipboard-sanitized-write", "persistent-storage"]);
  ses.setPermissionRequestHandler((_wc, permission, done) => done(allowed.has(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));
  // A file the page downloads (Export's Download): into the export folder when one is named (tests, the canvast tools), never asking with no
  // window; otherwise the system's save dialog, as usual. The tools read the line said when it is written.
  ses.on("will-download", (_e, item) => {
    const dir = process.env["CANVAST_EXPORT_DIR"];
    if (!dir) return void (HEADLESS && item.cancel());
    mkdirSync(dir, { recursive: true });
    const to = freeFile(join(dir, cleanWholeName(item.getFilename(), "file")));
    item.setSavePath(to);
    item.once("done", (_d, state) => console.error(`canvast: ${state === "completed" ? "saved" : "could not save"} ${to}`));
  });
  ses.webRequest.onBeforeRequest((details, done) => {
    // (and the AI agents' link, on this computer only: Settings > AI agents, ADR 0205)
    const ok = /^(app|data|blob|devtools|chrome-extension):/.test(details.url) || details.url.startsWith(`ws://127.0.0.1:${AGENT_PORT}/canvast?`);
    done({ cancel: !ok });
  });

  const hidden = process.env["CANVAST_HIDDEN"] === "1" || HEADLESS; // (tests, and the canvast tools: no window on the screen)
  frameAtStart = readFrame();
  const { maximized, ...bounds } = windowBounds();
  const win = new BrowserWindow({
    frame: frameAtStart !== "off",
    ...bounds,
    show: !hidden,
    title: `${basename(workspace)} — canvast ${app.getVersion()}`, // (the version, as the browser tab shows it)
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#171615" : "#f1f0ee", // (the app's own background before the page paints; Electron takes no oklch())
    webPreferences: {
      partition,
      preload: join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      backgroundThrottling: !hidden,
    },
  });
  if (maximized && !hidden) win.maximize(); // (maximising shows a hidden window)
  win.setMenuBarVisibility(false); // (no bar and no Alt to bring it back, as Alt is one of the canvas's keys; its keys still work, and the workspace switcher has its commands)
  // The page asks which workspace it is in; only this window's own page is answered.
  ipcMain.handle("canvast:workspace", (e) => (e.sender === win.webContents ? { path: workspace, name: basename(workspace) } : null));
  SHARE_CALLS.set("canvast:workspace", async () => ({ path: "", name: basename(workspace) }));
  installFileCalls(win, await realpath(workspace), partition);
  watchFolder(win, await realpath(workspace));
  installShare(win, HTML, basename(workspace));
  installGuestCalls(win);
  // Closing waits (up to 15 s) for the page to write what is not in the folder yet (ADR 0177: files follow edits by a moment).
  // While files are still being written the page may hold the close to ask first, and keep the window open.
  let closing = false;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  win.on("close", (e) => {
    if (!closing) keepBounds(win);
    if (closing || win.webContents.isDestroyed()) return;
    // (Run in background: the window is minimized, the page and its alarms keep going; Quit, a workspace switch or the system's end close it)
    if (keepRunning && !quitting && !switchTo) {
      e.preventDefault();
      win.minimize();
      return;
    }
    e.preventDefault();
    closing = true;
    win.webContents.send("canvast:closing");
    closeTimer = setTimeout(() => win.destroy(), 15_000);
  });
  ipcMain.handle("canvast:closed", (e) => {
    if (e.sender === win.webContents) setImmediate(() => win.destroy());
  });
  let keepRunning = false;
  ipcMain.handle("canvast:keepRunning", (e, on: unknown) => {
    if (e.sender === win.webContents) keepRunning = on === true;
  });
  ipcMain.handle("canvast:holdClose", (e) => {
    if (e.sender === win.webContents) clearTimeout(closeTimer);
  });
  ipcMain.handle("canvast:keepOpen", (e) => {
    if (e.sender !== win.webContents) return;
    clearTimeout(closeTimer);
    closing = false;
    switchTo = null;
  });
  win.on("closed", () => {
    if (switchTo) relaunchOn(switchTo);
  });
  // Switching workspaces from the page: the recent ones (and whether each is still there), another folder, a new one.
  ipcMain.handle("canvast:workspaces", (e) => {
    if (e.sender !== win.webContents) return null;
    return { current: workspace, recent: readRecent().workspaces.map((w) => ({ path: w.path, name: basename(w.path), exists: isFolder(w.path) })) };
  });
  ipcMain.handle("canvast:switchWorkspace", async (e, to: string) => {
    if (e.sender !== win.webContents) return false;
    const p = to === "open" ? await pickFolder() : to === "new" ? await newWorkspaceFolder(workspace) : readRecent().workspaces.find((w) => w.path === to && isFolder(w.path))?.path ?? null;
    if (!p || p === workspace) return false;
    switchWorkspace(win, p);
    return true;
  });
  ipcMain.handle("canvast:forgetWorkspace", (e, path: string) => {
    if (e.sender === win.webContents && path !== workspace) forget(path);
  });
  // Nothing else is ever loaded; a reload of the app itself is allowed (Delete all data, Settings' Reload button).
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(`${ORIGIN}/`)) e.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.on("page-title-updated", (e) => e.preventDefault()); // (the title names the workspace folder)
  await win.loadURL(`${ORIGIN}/${process.env["CANVAST_HASH"] ?? ""}`);
}

/** A switch from the File menu: the folder chosen, then the same way as from the page (saved first). */
async function menuSwitch(choose: () => Promise<string | null>): Promise<void> {
  const p = await choose();
  const win = BrowserWindow.getAllWindows()[0];
  if (p && win) switchWorkspace(win, p);
}

function installMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "File",
        submenu: [
          { label: "Open workspace folder…", accelerator: "CmdOrCtrl+Shift+O", click: () => void menuSwitch(pickFolder) },
          { label: "New workspace…", click: () => void menuSwitch(() => newWorkspaceFolder(null)) },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      { role: "editMenu" },
      { label: "View", submenu: [{ role: "reload" }, { role: "toggleDevTools" }, { type: "separator" }, { role: "togglefullscreen" }] },
    ]),
  );
}

app.on("web-contents-created", (_e, contents) => {
  contents.on("will-attach-webview", (e) => e.preventDefault());
});

// (the canvast tools stop a run with no window by a signal: it closes as a window does, its last writes saved first, then quits)
if (HEADLESS) for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => (BrowserWindow.getAllWindows().length ? BrowserWindow.getAllWindows().forEach((w) => w.close()) : app.quit()));
/** The app is ending (Quit, the system shutting down): a window set to run in the background closes for real. */
let quitting = false;
app.on("before-quit", () => void (quitting = true));
app.on("window-all-closed", () => void (!starting && app.quit())); // (the welcome page's window closing before the workspace's opens: not the end)
app.on("will-quit", (e) => {
  rmSync(OPENED_DIR, { recursive: true, force: true });
  if (!hiddenCopy) return;
  // (a copied hidden item does not outlive the app on the clipboard)
  e.preventDefault();
  void forgetHiddenCopy().finally(() => app.exit());
});

void app.whenReady().then(async () => {
  if (process.platform === "win32") app.setAppUserModelId("canvast"); // (Windows shows a notification only for an app with an id)
  if (!existsSync(HTML)) {
    dialog.showErrorBox("canvast", `The app file is missing: ${HTML}`);
    return app.exit(1);
  }
  installMenu();
  const workspace = await chooseWorkspace();
  if (!workspace) return (starting = false), app.quit();
  if (!(await holdWorkspace(workspace))) return (starting = false), app.quit();
  if (!HEADLESS) remember(workspace); // (a run of the tools is not one of the person's recent workspaces)
  await openWindow(workspace);
  starting = false;
  void sweepOldCaches().catch(() => undefined);
});

/** Working copies older than this, of no workspace this device records, are removed at start-up (see `sweepOldCaches`). */
const OLD_CACHE_MS = 30 * 24 * 3600_000;

/**
 * The working copies (storage partitions) and their library database and start-up look that no workspace on this device names any
 * more (a folder deleted, renamed or moved, or a copy of an older version), untouched for a month: removed. They are caches of
 * folders: what a workspace holds is in its folder, and a working copy is made again from it when it is opened.
 */
async function sweepOldCaches(): Promise<void> {
  const data = app.getPath("userData");
  const known = new Set(Object.values(readPartitions()).map((k) => k.partition.slice("persist:".length)));
  const keys = new Set([...known].map((p) => cacheKey(`persist:${p}`)));
  const old = async (path: string): Promise<boolean> => Date.now() - (await stat(path).then((st) => st.mtimeMs, () => Date.now())) > OLD_CACHE_MS;
  for (const name of await readdir(join(data, "Partitions")).catch(() => [] as string[])) {
    if (!name.startsWith("ws-") || known.has(name) || !(await old(join(data, "Partitions", name)))) continue;
    await rm(join(data, "Partitions", name), { recursive: true, force: true });
  }
  for (const dir of ["library-db", "library-looks"]) {
    for (const name of await readdir(join(data, dir)).catch(() => [] as string[])) {
      const key = name.replace(/\.(sqlite(-wal|-shm)?|json)$/, "");
      if (keys.has(key) || !(await old(join(data, dir, name)))) continue;
      await rm(join(data, dir, name), { force: true });
    }
  }
}
