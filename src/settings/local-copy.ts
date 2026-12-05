/**
 * A copy of what canvast keeps in localStorage for this device (its settings, the Library's look) in the workspace's database (B24).
 *
 * A page opened from `file://` can lose its localStorage writes over a reload in Chromium (all of them since the page began: measured
 * on the test machines, about one reload in 40), while IndexedDB keeps them. So each write is stamped (`<key>@at`) and copied there
 * a moment later; at the start, a copy newer than what localStorage has is written back and announced as a `storage` event, which the
 * settings and the Library already take (their late-write listeners).
 */
export const COPIED_KEYS = ["canvast.settings", "canvast.assets.ui"] as const;
type CopiedKey = (typeof COPIED_KEYS)[number];

export interface LocalCopyStore {
  deviceCopy(): Promise<unknown>;
  saveDeviceCopy(key: string, at: number, text: string): Promise<void>;
}

type Area = Pick<Storage, "getItem" | "setItem">;

let store: LocalCopyStore | null = null;
let area: Area | null = null;
const due = new Map<string, ReturnType<typeof setTimeout>>();
/** Written before the store was there: copied once it is. */
const early = new Set<string>();

const stampOf = (a: Area, key: string): number => {
  const n = Number(a.getItem(`${key}@at`));
  return Number.isFinite(n) ? n : 0;
};

/** `key` was just written to localStorage: stamped now, copied a moment later (many writes in a row make one copy). */
export function localWrote(key: CopiedKey, a: Area | null = safeArea()): void {
  if (!a) return;
  try {
    a.setItem(`${key}@at`, String(Math.max(Date.now(), stampOf(a, key) + 1)));
  } catch {
    return; // (storage blocked or full: nothing to copy either)
  }
  if (!store) return void early.add(key);
  const t = due.get(key);
  if (t) clearTimeout(t);
  due.set(key, setTimeout(() => copyNow(key), 100));
}

function copyNow(key: string): void {
  due.delete(key);
  const a = area, s = store;
  const text = a?.getItem(key);
  if (!a || !s || text == null) return;
  void s.saveDeviceCopy(key, stampOf(a, key), text).catch(() => undefined); // (a failed copy leaves localStorage as the only one, as before)
}

/**
 * Take the copies newer than localStorage's (written back, then told as a `storage` event), and copy what is written from now on.
 * Returns the keys taken back.
 */
export async function startLocalCopy(s: LocalCopyStore, a: Area | null = safeArea(), tell: (e: { key: string; oldValue: string | null; newValue: string }) => void = announce): Promise<string[]> {
  if (!a) return [];
  const copies = await s.deviceCopy().catch(() => undefined);
  const taken: string[] = [];
  if (copies && typeof copies === "object") {
    for (const key of COPIED_KEYS) {
      const c = (copies as Record<string, unknown>)[key] as { at?: unknown; text?: unknown } | undefined;
      if (!c || typeof c.at !== "number" || typeof c.text !== "string" || c.at <= stampOf(a, key)) continue;
      const before = a.getItem(key);
      if (before === c.text) continue;
      try {
        a.setItem(key, c.text);
        a.setItem(`${key}@at`, String(c.at));
      } catch {
        continue;
      }
      taken.push(key);
      tell({ key, oldValue: before, newValue: c.text });
    }
  }
  store = s;
  area = a;
  for (const key of early) copyNow(key);
  early.clear();
  return taken;
}

function announce(e: { key: string; oldValue: string | null; newValue: string }): void {
  window.dispatchEvent(new StorageEvent("storage", { ...e, storageArea: localStorage }));
}

function safeArea(): Area | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
