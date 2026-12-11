/**
 * Start from scratch (Settings > Storage): everything canvast keeps in this browser is deleted: the database (boards,
 * canvases, library, styles, backup history, the library folder's link) and the device settings. Only canvast's own keys
 * are removed from localStorage (a `file://` origin is shared with other pages). Files on the disk (the library folder) are never touched.
 */

import { copiesWritten, stopLocalCopy } from "../settings/local-copy";

export interface ResetOptions {
  /** The open connection, closed first so the delete is not blocked by this tab. */
  db: IDBDatabase | null;
  /** Another tab still holds the database open: it is asked to close; this says it is waiting. */
  onBlocked?: () => void;
  /** Keep the device settings (the desktop build's rebuild from the workspace folder clears only its working copy). */
  keepSettings?: boolean;
}

export async function resetAllData(o: ResetOptions): Promise<void> {
  if (!o.keepSettings) {
    stopLocalCopy();
    await copiesWritten(); // (one in flight lands before the delete, not after it)
  }
  o.db?.close();
  const names = new Set(["canvast"]);
  try {
    for (const d of (await indexedDB.databases?.()) ?? []) if (d.name?.startsWith("canvast")) names.add(d.name);
  } catch {
    // only the main database then
  }
  for (const name of names) {
    await new Promise<void>((resolve, reject) => {
      const r = indexedDB.deleteDatabase(name);
      r.onsuccess = () => resolve();
      r.onerror = () => reject(r.error ?? new Error("the database could not be deleted"));
      r.onblocked = () => o.onBlocked?.(); // waits: the other tabs close their connection when they are told
    });
  }
  if (!o.keepSettings) try {
    // (until the reload, nothing of canvast is written back: a save timed before, the dock's or the settings', would bring it back)
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, k: string, v: string): void {
      if (!k.startsWith("canvast") || k === "canvast-writer-lease") set.call(this, k, v);
    };
    wipe();
  } catch {
    // blocked storage: nothing was kept there
  }
  if (!o.keepSettings) history.replaceState({ ...(history.state as object | null), [WIPED]: true }, "");
  location.reload();
}

/** Says, across the reload, that everything was deleted. */
const WIPED = "canvastWiped";
const wipe = (): void => {
  for (const k of Object.keys(localStorage)) if (k.startsWith("canvast")) localStorage.removeItem(k);
  for (const k of Object.keys(sessionStorage)) if (k.startsWith("canvast")) sessionStorage.removeItem(k);
};

/** At the start, before any setting is read: whether the page was just wiped. What a page opened from a file wrote last can be lost over a
 * reload (Chromium: settings/local-copy.ts), the deletion too: the settings came back, so they are deleted again. */
export function finishReset(): boolean {
  const state = history.state as Record<string, unknown> | null;
  if (!state?.[WIPED]) return false;
  const { [WIPED]: _done, ...rest } = state;
  history.replaceState(Object.keys(rest).length ? rest : null, "");
  try {
    wipe();
  } catch {
    // blocked storage: nothing was kept there
  }
  return true;
}
