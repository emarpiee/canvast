import { internal } from "../../commands/guard";
import type { AssetLibrary } from "../../assets/asset-library";
import type { SettingsStore } from "../../settings/settings";
import type { Session } from "../../app/session";
import { fileInLibrary } from "../../app/library-filing";
import { readZip, writeZip } from "../../storage/zip";
import { FILE_KEYS, PREFS_KEY, THEME_ACTION, themeAction, themeKeys, withThemeAction } from "./prefs";
import { readPresets, writePresets } from "./presets";
import type { ActionKeys, PresetFile } from "./presets";

/**
 * PhotoCraft's own state kept with the workspace, so it goes into the workspace's folder, its backups and exports, and to other devices:
 * its preferences (Edit > Preferences, Keyboard Shortcuts, Menus, Toolbar: one JSON) in the workspace setting `photocraft.prefs`, and its
 * preset files (brushes, gradients, patterns, swatches it was given) packed into one library item, `photocraft-presets.zip`, in the
 * library's PhotoCraft folder (concealed: listed only when opened), whose hash is `photocraft.presets`. The browser's copies are only
 * where PhotoCraft reads them while it runs: put back from the workspace before it starts, taken in again while it runs and when it stops.
 */
export interface StateDeps {
  settings: SettingsStore;
  session: Session;
  assets: AssetLibrary;
}

const PRESETS_NAME = "photocraft-presets.zip";
const FOLDER = "PhotoCraft";
/** The same files make the same zip (and so the same library item): its dates are fixed. */
const FIXED_DATE = new Date(Date.UTC(2020, 0, 1));

/** What a set of preset files is, cheaply: their keys and sizes (to know whether they changed without packing them). */
const signature = (files: readonly PresetFile[]): string => JSON.stringify(files.map((f) => [f.key, f.blob.size]));

/** The fields of its preferences that choose its theme on screen (its Window › Theme, Edit › Preferences › Interface). */
export const THEME_FIELDS = ["theme", "appearanceMode", "darkTheme", "lightTheme"] as const;

/** `text` with the theme of `from` (its preferences JSON): the fields that choose it, as `from` has them. */
export function withThemeOf(text: string, from: string): string {
  try {
    const now = JSON.parse(text) as { interface?: Record<string, unknown> };
    const was = (JSON.parse(from) as { interface?: Record<string, unknown> }).interface ?? {};
    const keep = THEME_FIELDS.filter((k) => was[k] !== undefined && now.interface?.[k] !== was[k]);
    if (!keep.length) return text;
    return JSON.stringify({ ...now, interface: { ...(now.interface ?? {}), ...Object.fromEntries(keep.map((k) => [k, was[k]])) } });
  } catch {
    return text;
  }
}

/** The command that plays canvast's theme action (prefs.ts `themeKeys`): never kept, whatever key it has. */
const THEME_PLAY = `actions.play:${THEME_ACTION.name}`;

/** Its preferences without the keys canvast gave its theme action for a start (prefs.ts `themeKeys`). */
export function withoutHelperKeys(text: string, helper: Readonly<Record<string, string>>): string {
  try {
    const p = JSON.parse(text) as { shortcuts?: Record<string, string>; alternateShortcuts?: Record<string, unknown> };
    if (!p.shortcuts && !p.alternateShortcuts) return text;
    const out = { ...p };
    const fileKey = (id: string): string | undefined => FILE_KEYS.find((k) => k.command === id)?.key;
    if (p.shortcuts) out.shortcuts = Object.fromEntries(Object.entries(p.shortcuts).filter(([id, key]) => helper[id] !== key && id !== THEME_PLAY && fileKey(id) !== key));
    if (p.alternateShortcuts)
      out.alternateShortcuts = Object.fromEntries(Object.entries(p.alternateShortcuts).filter(([id]) => id !== THEME_PLAY).flatMap(([id, keys]): Array<[string, unknown]> => {
        if (!fileKey(id) || !Array.isArray(keys)) return [[id, keys]];
        const left = keys.filter((k) => k !== fileKey(id));
        return left.length ? [[id, left]] : [];
      }));
    return JSON.stringify(out);
  } catch {
    return text;
  }
}

/**
 * Its preferences with the keys that play its actions: a newer PhotoCraft keeps those beside its actions (presets.ts `ActionKeys`), an
 * older one in its preferences. The workspace keeps them in its preferences, which every version reads.
 */
export function withActionKeys(text: string, keys: ActionKeys | null): string {
  if (!keys) return text;
  try {
    const p = JSON.parse(text) as { shortcuts?: Record<string, string>; alternateShortcuts?: Record<string, string[]> };
    const play = (id: string): boolean => id.startsWith("actions.play");
    const primary = Object.fromEntries(Object.entries(p.shortcuts ?? {}).filter(([id]) => !play(id)));
    const alternate = Object.fromEntries(Object.entries(p.alternateShortcuts ?? {}).filter(([id]) => !play(id)));
    return JSON.stringify({ ...p, shortcuts: { ...primary, ...keys[0] }, alternateShortcuts: { ...alternate, ...keys[1] } });
  } catch {
    return text;
  }
}

/** The preset files with canvast's theme action put in (`action`) or taken out (null); a file it is not in is left as it is. */
export async function withThemeActionIn(files: readonly PresetFile[], action: Record<string, unknown> | null): Promise<PresetFile[]> {
  const at = files.findIndex((f) => f.key === "actions.json");
  const text = at >= 0 ? await files[at]!.blob.text() : null;
  if (!action && !(text ?? "").includes(THEME_ACTION.name)) return [...files];
  const next = withThemeAction(text, action);
  const rest = files.filter((_, i) => i !== at);
  if (next === null) return rest;
  const file = { key: "actions.json", blob: new Blob([next], { type: "application/json" }) };
  return at >= 0 ? [...files.slice(0, at), file, ...files.slice(at + 1)] : [...rest, file];
}

export function createState(deps: StateDeps): { restore(): Promise<void>; keep(touched?: boolean): Promise<void>; keepPrefs(text: string | null, touched: boolean): void } {
  const { settings, session, assets } = deps;
  let lastSignature: string | null = null;
  /** The keys given to its theme commands for this start (taken out of what is kept). */
  let helperKeys: Record<string, string> = {};
  /** The keys that play its actions, as it keeps them beside them (null: it keeps them in its preferences). */
  let actionKeys: ActionKeys | null = null;
  let keeping: Promise<void> = Promise.resolve();

  /** The workspace's state, where PhotoCraft reads it (before it starts). */
  async function restore(): Promise<void> {
    try {
      const prefs = settings.get("photocraft.prefs");
      helperKeys = Object.fromEntries(themeKeys(prefs).map((k) => [k.command, k.key]));
      if (prefs) localStorage.setItem(PREFS_KEY, prefs);
      else localStorage.removeItem(PREFS_KEY);
    } catch {
      // (no storage: it starts with its defaults)
    }
    const hash = settings.get("photocraft.presets");
    let files: PresetFile[] = [];
    if (hash) {
      const rec = await assets.record(hash).catch(() => undefined);
      if (rec) {
        const zip = await readZip(rec.blob);
        const keys = JSON.parse(await (zip.get("keys.json")?.data.text() ?? "[]")) as Array<PresetFile["key"]>;
        files = keys.flatMap((key, i) => {
          const e = zip.get(`files/${i}`);
          return e ? [{ key, blob: e.data }] : [];
        });
      }
    }
    lastSignature = signature(files);
    // (the action that shows the theme chosen again, for this start only)
    let theme: Record<string, unknown> | null = null;
    try {
      theme = themeAction(settings.get("photocraft.prefs"));
    } catch {
      theme = null;
    }
    files = await withThemeActionIn(files, theme).catch(() => files);
    actionKeys = null;
    await writePresets(files).catch(() => undefined);
  }

  /**
   * Its preferences as it just saved them. `touched`: something was done in it since it started. Until then a change is its own start's:
   * its web build sets its theme to Pro each time it starts (its `apps/photocraft-web/src/web.rs`), which would replace the theme chosen;
   * the workspace keeps the one chosen.
   */
  function keepPrefs(text: string | null, touched: boolean): void {
    if (text === null || text.length > 4_000_000) return;
    const was = settings.get("photocraft.prefs");
    text = withoutHelperKeys(withActionKeys(text, actionKeys), helperKeys);
    if (!touched && was) text = withThemeOf(text, was);
    if (text !== was) internal("PhotoCraft's own preferences, kept as its page changes them", () => settings.set("photocraft.prefs", text));
  }

  /** What it keeps now, into the workspace (its preferences, and its presets when they changed). */
  function keep(touched = true): Promise<void> {
    keeping = keeping.then(async () => {
      const read = await readPresets().catch(() => null);
      if (read?.actionKeys) actionKeys = read.actionKeys;
      try {
        keepPrefs(localStorage.getItem(PREFS_KEY), touched);
      } catch {
        // (no storage)
      }
      if (!read) return;
      const files = await withThemeActionIn(read.files, null).catch(() => read.files);
      const sig = signature(files);
      if (sig === lastSignature) return;
      const old = settings.get("photocraft.presets");
      let hash = "";
      if (files.length) {
        const zip = await writeZip([{ name: "keys.json", data: new Blob([JSON.stringify(files.map((f) => f.key))]) }, ...files.map((f, i) => ({ name: `files/${i}`, data: f.blob }))], FIXED_DATE);
        const { record } = await assets.importFileDetailed(new File([zip], PRESETS_NAME, { type: "application/zip" }), false);
        hash = record.hash;
        if (hash !== old) await fileInLibrary(session, hash, FOLDER, ["photocraft"]);
        await concealFolder();
      }
      if (hash !== old) {
        internal("PhotoCraft's presets, kept as its page changes them", () => settings.set("photocraft.presets", hash));
        if (old) await session.deleteAssets([old]).catch(() => 0); // (the older pack: into the trash, as any deleted item)
      }
      lastSignature = sig;
    }).catch(() => undefined);
    return keeping;
  }

  /** The library's PhotoCraft folder listed only when opened (its items are PhotoCraft's, not yours to sort). Once. */
  async function concealFolder(): Promise<void> {
    const listing = await session.catalog?.list().catch(() => undefined);
    const folder = listing?.folders.find((f) => f.parentId === null && f.name === FOLDER);
    if (!folder) return;
    let ids: string[] = [];
    try {
      ids = JSON.parse(settings.get("library.concealed")) as string[];
    } catch {
      ids = [];
    }
    if (!ids.includes(folder.id)) internal("PhotoCraft's own folder, concealed when it is made", () => settings.set("library.concealed", JSON.stringify([...ids, folder.id])));
  }

  return { restore, keep, keepPrefs };
}
