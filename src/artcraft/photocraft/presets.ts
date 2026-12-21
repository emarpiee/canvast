/**
 * PhotoCraft's brush presets (and its other preset files) as its web build keeps them: the browser database `photocraft.presets`, store
 * `files`, a Blob under each key (its `apps/photocraft-web/src/indexed_presets.rs`). canvast reads them after PhotoCraft has run and puts
 * the workspace's back before it starts, so they live with the workspace (state.ts). This is PhotoCraft's own database, not canvast's
 * storage: the one place canvast opens it (scripts/check-storage.mjs names this file).
 */
const DATABASE = "photocraft.presets";
const FILES = "files";

export interface PresetFile {
  key: IDBValidKey;
  blob: Blob;
}

/** Its database at whatever version it is (its own code moves it on: 2 since 0.24); made at the first when there is none yet. */
function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const req = indexedDB.open(DATABASE);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(FILES)) req.result.createObjectStore(FILES);
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error ?? new Error("PhotoCraft's presets could not be opened"));
    req.onblocked = () => no(new Error("PhotoCraft's presets are in use"));
  });
}

const done = (tx: IDBTransaction): Promise<void> =>
  new Promise((ok, no) => {
    tx.oncomplete = () => ok();
    tx.onerror = tx.onabort = () => no(tx.error ?? new Error("PhotoCraft's presets could not be written"));
  });

/** The keys its actions are played by (`actions.play:<name>`): its shortcuts and alternate shortcuts. */
export type ActionKeys = [Record<string, string>, Record<string, string[]>];

/** Its actions file's key, and how its newer versions keep it: `[revision, actions.json or null, keys]` (its `indexed_presets.rs`). */
const ACTIONS_FILE = "actions.json";

/**
 * Every preset file it keeps, in key order, each a file of its own. Its actions as a newer version keeps them (their file and the keys
 * that play them together, in one record) come back as the plain `actions.json` file older versions read, and `actionKeys` (null when
 * they are kept the older way, with its preferences): a version reads either, and writes them its own way again once they change.
 */
export async function readPresets(): Promise<{ files: PresetFile[]; actionKeys: ActionKeys | null }> {
  const db = await open();
  try {
    const tx = db.transaction(FILES, "readonly");
    const store = tx.objectStore(FILES);
    const out: PresetFile[] = [];
    let paired: [unknown, unknown, unknown] | null = null;
    await new Promise<void>((ok, no) => {
      const req = store.openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return ok();
        if (c.value instanceof Blob) out.push({ key: c.key, blob: c.value });
        else if (c.key === ACTIONS_FILE && Array.isArray(c.value) && c.value.length === 3) paired = c.value as [unknown, unknown, unknown];
        c.continue();
      };
      req.onerror = () => no(req.error);
    });
    let actionKeys: ActionKeys | null = null;
    const pair = paired as [unknown, unknown, unknown] | null;
    if (pair) {
      if (pair[1] instanceof Blob) out.push({ key: ACTIONS_FILE, blob: pair[1] });
      if (pair[2] instanceof Blob) {
        try {
          const [primary, alternate] = JSON.parse(await pair[2].text()) as ActionKeys;
          actionKeys = [primary && typeof primary === "object" ? primary : {}, alternate && typeof alternate === "object" ? alternate : {}];
        } catch {
          actionKeys = null;
        }
      }
      out.sort((a, b) => (String(a.key) < String(b.key) ? -1 : String(a.key) > String(b.key) ? 1 : 0));
    }
    return { files: out, actionKeys };
  } finally {
    db.close();
  }
}

/** Its preset files made exactly `files` (none: its built-in presets only). Only while PhotoCraft is not running. */
export async function writePresets(files: readonly PresetFile[]): Promise<void> {
  const db = await open();
  try {
    const tx = db.transaction(FILES, "readwrite");
    const store = tx.objectStore(FILES);
    store.clear();
    for (const f of files) store.put(f.blob, f.key);
    await done(tx);
  } finally {
    db.close();
  }
}
