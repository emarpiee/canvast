/**
 * The desktop build's bridge (ADR 0177): the only way the sandboxed page reaches the main process. It exposes
 * `window.canvastDesktop`, a few calls that each go through one IPC channel; the page never gets Node or Electron.
 */
import { contextBridge, ipcRenderer, webFrame } from "electron";
import type { DesktopBridge } from "../src/storage/desktop-bridge";

const bridge: DesktopBridge = {
  workspace: () => ipcRenderer.invoke("canvast:workspace"),
  memory: () => ipcRenderer.invoke("canvast:memory"),
  windowPicture: () => ipcRenderer.invoke("canvast:windowPicture"),
  notify: (title, body, stay) => ipcRenderer.invoke("canvast:notify", title, body, stay),
  agentCode: () => ipcRenderer.invoke("canvast:agentCode"),
  headless: () => ipcRenderer.invoke("canvast:headless"),
  read: (path) => ipcRenderer.invoke("canvast:read", path),
  exists: (path) => ipcRenderer.invoke("canvast:exists", path),
  folderExists: (path) => ipcRenderer.invoke("canvast:folderExists", path),
  part: (path, from, to) => ipcRenderer.invoke("canvast:part", path, from, to),
  head: (path) => ipcRenderer.invoke("canvast:head", path),
  stream: {
    begin: (path, replace) => ipcRenderer.invoke("canvast:stream", "begin", path, replace === true),
    save: (name) => ipcRenderer.invoke("canvast:stream", "save", name),
    intoExport: (exportId, path) => ipcRenderer.invoke("canvast:stream", "export", exportId, path),
    copy: (name) => ipcRenderer.invoke("canvast:stream", "copy", name),
    append: (id, bytes) => ipcRenderer.invoke("canvast:stream", "append", id, bytes),
    read: (id, from, to) => ipcRenderer.invoke("canvast:stream", "read", id, from, to),
    finish: (id, hashIt) => ipcRenderer.invoke("canvast:stream", "finish", id, hashIt),
    commit: (id) => ipcRenderer.invoke("canvast:stream", "commit", id),
    abort: (id) => ipcRenderer.invoke("canvast:stream", "abort", id),
  },
  write: (path, bytes, opts) => ipcRenderer.invoke("canvast:write", path, bytes, opts?.durable !== false),
  syncFiles: (paths) => ipcRenderer.invoke("canvast:syncFiles", paths),
  openFile: (path) => ipcRenderer.invoke("canvast:openFile", path),
  openCopy: (name, bytes) => ipcRenderer.invoke("canvast:openCopy", name, bytes),
  floatWindow: (title, html) => ipcRenderer.invoke("canvast:floatWindow", title, html),
  floatFrame: (id, picture) => ipcRenderer.invoke("canvast:floatFrame", id, picture),
  copyFiles: (files, copies, also) => ipcRenderer.invoke("canvast:copyFiles", files, copies, also),
  startDrag: (files) => ipcRenderer.send("canvast:startDrag", files),
  frame: () => ipcRenderer.invoke("canvast:frame"),
  setFrame: (mode) => ipcRenderer.invoke("canvast:setFrame", mode),
  setRememberSize: (on) => ipcRenderer.invoke("canvast:setRememberSize", on),
  windowAct: (act) => ipcRenderer.send("canvast:windowAct", act),
  dropOpened: () => ipcRenderer.invoke("canvast:dropOpened"),
  forgetHiddenCopy: () => ipcRenderer.invoke("canvast:forgetHiddenCopy"),
  showFile: (path) => ipcRenderer.invoke("canvast:showFile", path),
  sizes: (paths) => ipcRenderer.invoke("canvast:sizes", paths),
  remove: (path, how) => ipcRenderer.invoke("canvast:remove", path, how ?? "trash"),
  list: (path) => ipcRenderer.invoke("canvast:list", path),
  exportTo: {
    begin: (name) => ipcRenderer.invoke("canvast:export", "begin", name),
    write: (id, path, bytes) => ipcRenderer.invoke("canvast:export", "write", id, path, bytes),
    end: (id) => ipcRenderer.invoke("canvast:export", "end", id),
  },
  lib: {
    get: (hashes) => ipcRenderer.invoke("canvast:lib", "get", hashes),
    entries: (which) => ipcRenderer.invoke("canvast:lib", "entries", which ?? "all"),
    changes: (since, epoch) => ipcRenderer.invoke("canvast:lib", "changes", since, epoch),
    recs: (which) => ipcRenderer.invoke("canvast:lib", "recs", which ?? "all"),
    write: (only, compatMax, blank) => ipcRenderer.invoke("canvast:lib", "write", only, compatMax, blank === true),
    byFile: (file) => ipcRenderer.invoke("canvast:lib", "byFile", file),
    meta: (key) => ipcRenderer.invoke("canvast:lib", "meta", key),
    apply: (ops) => ipcRenderer.invoke("canvast:lib", "apply", ops),
    sync: (keys, extra, deletions, all, copies) => ipcRenderer.invoke("canvast:lib", "sync", keys, extra, deletions, all === true, copies ?? []),
    parts: () => ipcRenderer.invoke("canvast:lib", "parts"),
    pending: () => ipcRenderer.invoke("canvast:lib", "pending"),
    orphans: () => ipcRenderer.invoke("canvast:lib", "orphans"),
    absent: (gone) => ipcRenderer.invoke("canvast:lib", "absent", gone === true),
    query: (q) => ipcRenderer.invoke("canvast:lib", "query", q),
    counts: (hidden, concealed) => ipcRenderer.invoke("canvast:lib", "counts", hidden === true, concealed ?? []),
    fieldKeys: (hidden?: boolean) => ipcRenderer.invoke("canvast:lib", "fieldKeys", hidden),
    fieldValues: (key: string, hidden?: boolean) => ipcRenderer.invoke("canvast:lib", "fieldValues", key, hidden),
    listed: (hashes) => ipcRenderer.invoke("canvast:lib", "listed", hashes),
    unnamed: () => ipcRenderer.invoke("canvast:lib", "unnamed"),
    holds: (dir) => ipcRenderer.invoke("canvast:lib", "holds", dir),
    reset: () => ipcRenderer.invoke("canvast:lib", "reset"),
    onProgress: (fn) => void ipcRenderer.on("canvast:libProgress", (_e, done: number, total: number) => fn(done, total)),
  },
  tree: (path) => ipcRenderer.invoke("canvast:tree", path),
  canvasFiles: () => ipcRenderer.invoke("canvast:canvasFiles"),
  onChanged: (fn) => void ipcRenderer.on("canvast:changed", (_e, paths: string[]) => fn(paths)),
  onWatchLimit: (fn) => void ipcRenderer.on("canvast:watchLimit", (_e, count: number) => fn(count)),
  guest: {
    find: () => ipcRenderer.invoke("canvast:guest", "find"),
    check: (address) => ipcRenderer.invoke("canvast:guest", "check", address),
    open: (host) => ipcRenderer.invoke("canvast:guest", "open", host),
  },
  share: {
    call: (op, arg) => ipcRenderer.invoke("canvast:share", op, arg),
    onStatus: (fn) => void ipcRenderer.on("canvast:shareStatus", (_e, st) => fn(st)),
    onAsk: (fn) => void ipcRenderer.on("canvast:shareAsk", (_e, ask) => fn(ask)),
    onDav: (fn) => void ipcRenderer.on("canvast:davAsk", (_e, ask) => fn(ask)),
  },
  hiddenMedia: {
    onAsk: (fn) => void ipcRenderer.on("canvast:hiddenMediaAsk", (_e, ask) => fn(ask)),
    answer: (id, value) => ipcRenderer.invoke("canvast:hiddenMediaAnswer", id, value),
  },
  hash: (path) => ipcRenderer.invoke("canvast:hash", path),
  libraryChanges: () => ipcRenderer.invoke("canvast:libraryChanges"),
  libraryLookDone: () => ipcRenderer.invoke("canvast:libraryLookDone"),
  emptyOldTrash: (days) => ipcRenderer.invoke("canvast:emptyOldTrash", days),
  scrypt: (password, salt, N, r, p) => ipcRenderer.invoke("canvast:scrypt", password, salt, N, r, p),
  rename: (from, to) => ipcRenderer.invoke("canvast:rename", from, to),
  erase: (path) => ipcRenderer.invoke("canvast:erase", path),
  makeFolder: (path) => ipcRenderer.invoke("canvast:makeFolder", path),
  removeEmptyFolder: (path) => ipcRenderer.invoke("canvast:removeEmptyFolder", path),
  onClosing: (write) => {
    ipcRenderer.on("canvast:closing", () => {
      void write()
        .catch(() => undefined)
        .then((close) => ipcRenderer.invoke(close === false ? "canvast:keepOpen" : "canvast:closed"));
    });
  },
  holdClose: () => ipcRenderer.invoke("canvast:holdClose"),
  // (the browser's caches: decoded pictures and the like, made again when shown; and the library database's page cache)
  freeMemory: async () => {
    webFrame.clearCache();
    await ipcRenderer.invoke("canvast:lib", "shrink");
  },
  keepRunning: (on) => ipcRenderer.invoke("canvast:keepRunning", on),
  workspaces: () => ipcRenderer.invoke("canvast:workspaces"),
  switchWorkspace: (to) => ipcRenderer.invoke("canvast:switchWorkspace", to),
  forgetWorkspace: (path) => ipcRenderer.invoke("canvast:forgetWorkspace", path),
};

contextBridge.exposeInMainWorld("canvastDesktop", bridge);
