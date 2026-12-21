// Following a workspace folder's changes on disk, made outside the app (ADR 0177, "Changes from outside the app"), for the desktop app's
// main process.
import { watch as fsWatch } from "node:fs";
import { readdir, stat as fsStat } from "node:fs/promises";
import { join, sep } from "node:path";

/** How often a folder the system would not let the app watch is looked at instead. */
const WATCH_POLL_MS = 30_000;

/** `pollMs`: how often an unwatched folder is looked at; `fullLookMs`: how often all its files are (else ten looks); `watch`: the system's (tests). */
export interface WatchTreeOptions {
  pollMs?: number | undefined;
  fullLookMs?: number | undefined;
  watch?: typeof fsWatch;
  stat?: typeof fsStat;
}

/**
 * Watch a folder and every folder in it; `onChange` gets each changed path, relative, with `/`. Linux has no recursive watch
 * of its own, and Node's stand-in watches every file and reads a folder again, synchronously, on each change in it: an
 * import writing thousands of files into one folder then held this process for minutes (the window stayed blank). Here each
 * folder is watched once (a folder's watch reports its files) and a new folder is added when it appears, never blocking.
 */
export function watchTree(root: string, skip: (rel: string) => boolean, opts: WatchTreeOptions, onLimit: (unwatched: number) => void, onChange: (rel: string) => void): () => void {
  const pollMs = opts.pollMs ?? WATCH_POLL_MS;
  const fullLookMs = opts.fullLookMs ?? pollMs * 10;
  const watch = opts.watch ?? fsWatch;
  const stat = opts.stat ?? fsStat;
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
  // pollMs instead, and each change said as a watch would. A folder's own date changes when a name in it comes, goes or is renamed: only
  // then are its files looked at (their names, sizes and dates compared), and all of them every fullLookMs for a file changed in place.
  // Looking at every file of every such folder each time kept the app's main process busy at rest in a large workspace (B125). Watching is
  // tried again each time, without a look.
  const unwatched = new Map<string, { look: Map<string, string> | null; dirAt: number; fullAt: number }>();
  /** Watch one folder; false when the system would not (its limit reached: the folder is then looked at), null when it is gone or not readable. */
  const tryWatch = (rel: string, full: string): boolean | null => {
    let w: ReturnType<typeof watch>;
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
      return code === "ENOSPC" || code === "EMFILE" || code === "ENFILE" ? false : null;
    }
    w.on("error", () => drop(rel));
    watchers.set(rel, w);
    return true;
  };
  const lookAt = async (full: string): Promise<{ look: Map<string, string> | null; dirAt: number; fullAt: number }> =>
    ({ dirAt: (await stat(full).catch(() => null))?.mtimeMs ?? 0, look: await looks(full), fullAt: Date.now() });
  const add = async (rel: string): Promise<void> => {
    if (closed || watchers.has(rel) || unwatched.has(rel) || (rel && skip(rel))) return;
    const full = rel ? join(root, ...rel.split("/")) : root;
    const watched = tryWatch(rel, full);
    if (watched === null) return; // (gone already, or not readable)
    if (!watched) {
      unwatched.set(rel, await lookAt(full));
      onLimit(unwatched.size);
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
  let polling = false;
  const poll = setInterval(() => {
    if (polling) return; // (a look that takes longer than the time between two is not started twice)
    polling = true;
    void (async () => {
      for (const [rel, was] of [...unwatched]) {
        if (closed) return;
        const full = rel ? join(root, ...rel.split("/")) : root;
        const dirAt = (await stat(full).catch(() => null))?.mtimeMs;
        if (dirAt === undefined) {
          unwatched.delete(rel); // (gone: its parent's look or watch says so)
          continue;
        }
        // (a watch freed meanwhile: this folder is watched from now on, after a last look for what changed since the one before)
        const watchedNow = tryWatch(rel, full) === true;
        if (!watchedNow && dirAt === was.dirAt && Date.now() - was.fullAt < fullLookMs) continue;
        const now = await looks(full);
        if (!now) {
          unwatched.delete(rel);
          continue;
        }
        if (watchedNow) unwatched.delete(rel);
        else unwatched.set(rel, { look: now, dirAt, fullAt: Date.now() });
        for (const name of new Set([...(was.look?.keys() ?? []), ...now.keys()])) {
          if (was.look?.get(name) === now.get(name)) continue;
          const child = rel ? `${rel}/${name}` : name;
          if (!skip(child)) onChange(child);
          if (now.get(name)?.startsWith("d")) await add(child);
        }
      }
    })().finally(() => (polling = false));
  }, pollMs);
  void add("");
  return () => {
    closed = true;
    clearInterval(poll);
    for (const w of watchers.values()) w.close();
    watchers.clear();
    unwatched.clear();
  };
}

