/**
 * PhotoCraft's preferences as canvast leaves them before it starts (they are its own JSON, in the browser's storage under `PREFS_KEY`):
 * the switches' menu items and tools hidden or shown (PHOTOCRAFT_FEATURES), and no list of recent files. Everything else is the person's.
 */
export const PREFS_KEY = "photocraft.preferences";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** `hidden` with the switches applied: a `false` id in it, a `true` one out of it, the others as they were. */
export function applySwitches(hidden: readonly string[], switches: Readonly<Record<string, boolean>>): string[] {
  const out = hidden.filter((id) => switches[id] !== true);
  for (const [id, on] of Object.entries(switches)) if (!on && !out.includes(id)) out.push(id);
  return out;
}

/**
 * A key no keyboard of a person sends, given to its File › Open as an extra key (its own keys stay) for a start: canvast presses it to hand
 * it files (frame.ts), as a person choosing them in its file picker would. A file dropped on its page is opened or placed twice in 0.24.6
 * (its issue #24251, fixed after it), so files go this way; its web build has no Place Embedded (it reads no disk). Taken out of what is
 * kept (state.ts).
 */
export const FILE_KEYS = [{ command: "file.open", key: "F14" }] as const;

/** The preferences text PhotoCraft finds when it starts, from what it saved last (null or unreadable: none yet). */
export function preparePrefs(saved: string | null, menus: Readonly<Record<string, boolean>>, tools: Readonly<Record<string, boolean>>, keys: ReadonlyArray<{ command: string; key: string }> = []): string {
  let p: Json = {};
  try {
    p = obj(saved ? JSON.parse(saved) : {});
  } catch {
    p = {};
  }
  const m = obj(p["menus"]);
  const t = obj(p["toolbar"]);
  const files = obj(p["fileHandling"]);
  const alternates = obj(p["alternateShortcuts"]);
  return JSON.stringify({
    ...p,
    // (a file of its first version has an older default for one key: a new file is written as its current version)
    version: typeof p["version"] === "number" ? p["version"] : 2,
    menus: { ...m, hidden: applySwitches(strings(m["hidden"]), menus) },
    toolbar: { ...t, hidden: applySwitches(strings(t["hidden"]), tools) },
    fileHandling: { ...files, recentFiles: [] },
    ...(keys.length ? { shortcuts: { ...obj(p["shortcuts"]), ...Object.fromEntries(keys.map((k) => [k.command, k.key])) } } : {}),
    alternateShortcuts: { ...alternates, ...Object.fromEntries(FILE_KEYS.map((k) => [k.command, [...strings(alternates[k.command]).filter((x) => x !== k.key), k.key]])) },
  });
}

/** Older theme names and the theme id and mode each became (its `prefs/theme_ids.rs`): `[id, dark]`. */
const THEME_NAMES: Record<string, [string, boolean]> = Object.fromEntries(([
  ["craft.pro", true, "pro prodark photoshop dark"], ["craft.artcraft", true, "promedium promediumgray medium mediumgray"],
  ["craft.pro-light-gray", false, "prolightgray lightgray mediumlight"], ["craft.pro", false, "prolight prolightest lightest light"],
  ["craft.studio", true, "studio studiodark"], ["craft.studio", false, "studiolight"], ["craft.classic", false, "classic win2000 retro"],
  ["craft.adwaita", false, "adwaita adwaitalight gnome gnomelight"], ["craft.adwaita", true, "adwaitadark gnomedark"],
  ["craft.solarized-dark", true, "solarizeddark solarized"], ["craft.breeze", false, "breezelight breeze kde kdelight plasma plasmalight"],
  ["craft.breeze", true, "breezedark kdedark plasmadark"], ["craft.soft", true, "softdark"], ["craft.soft", false, "softlight"],
] as const).flatMap(([id, dark, names]) => names.split(" ").map((n) => [n, [id, dark] as [string, boolean]])));

/** A theme's id, and its mode when its name says one, from what its preferences hold: an older file's name (`solarizedDark`) reads as the id it became. */
export function themeOf(value: string): { id: string; dark?: boolean } {
  const named = THEME_NAMES[value.toLowerCase().replace(/[ _\-()]/g, "")];
  return named ? { id: named[0], dark: named[1] } : { id: value };
}
export const themeId = (value: string): string => themeOf(value).id;

/** The action canvast gives PhotoCraft for a start, in a set of its own, to show the theme chosen again (see `themeKeys`). */
export const THEME_ACTION = { name: "Your theme (canvast)", set: "canvast" } as const;
/** What PhotoCraft's web build sets at each start (`AppTheme::pro()`): nothing to give back when this is the theme chosen. */
const START_THEME = { mode: "dark", dark: "craft.pro" };

/** The theme chosen, as its own `prefs.set` takes it (its mode and the theme of each mode), or null: none chosen, or the one it starts in. */
export function themeValues(saved: string | null): Record<string, string> | null {
  let i: Json = {};
  try {
    i = obj(obj(saved ? JSON.parse(saved) : {})["interface"]);
  } catch {
    return null;
  }
  const ok = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9._-]+$/.test(v);
  let mode = i["appearanceMode"] === "dark" || i["appearanceMode"] === "light" || i["appearanceMode"] === "auto" ? (i["appearanceMode"] as string) : null;
  let dark = ok(i["darkTheme"]) ? themeId(i["darkTheme"]) : null, light = ok(i["lightTheme"]) ? themeId(i["lightTheme"]) : null;
  // (an older file with its one theme: the mode its name says)
  if (!mode && ok(i["theme"])) {
    const t = themeOf(i["theme"]);
    mode = t.dark === false ? "light" : "dark";
    if (mode === "light") light = t.id;
    else dark = t.id;
  }
  if (!mode || (mode === "dark" && !dark) || (mode === "light" && !light)) return null;
  if (mode === START_THEME.mode && dark === START_THEME.dark) return null;
  return { "interface.appearanceMode": mode, ...(dark ? { "interface.darkTheme": dark } : {}), ...(light ? { "interface.lightTheme": light } : {}) };
}

/**
 * Its web build starts in its Pro theme each time and saves that over the theme chosen (its `apps/photocraft-web/src/web.rs`), and its
 * command that picks a theme takes choices that no key binding can give it. So canvast gives it an action of its own for the start
 * (`themeAction`, set "canvast"), whose one step sets the theme chosen with its own `prefs.set`, and a key no keyboard of a person sends
 * (F13) that plays it, pressed once it runs (frame.ts). Both are taken out of what is kept (state.ts). None when the theme chosen is the
 * one it starts in.
 */
export function themeKeys(saved: string | null): Array<{ command: string; key: string }> {
  return themeValues(saved) ? [{ command: `actions.play:${THEME_ACTION.name}`, key: "F13" }] : [];
}

/** That action, as its `actions.json` keeps one, or null when there is no theme to give back. */
export function themeAction(saved: string | null): Record<string, unknown> | null {
  const values = themeValues(saved);
  return values ? { name: THEME_ACTION.name, set: THEME_ACTION.set, steps: [["prefs.set", { values }]] } : null;
}

/** Its `actions.json` text with the theme action in it (`action`), or without it (null); a file left with no action at all: null. */
export function withThemeAction(text: string | null, action: Record<string, unknown> | null): string | null {
  let file: Json = {};
  try {
    file = obj(text ? JSON.parse(text) : {});
  } catch {
    return text; // (a file it cannot read is left as it is)
  }
  const mine = (a: unknown): boolean => obj(a)["name"] === THEME_ACTION.name && obj(a)["set"] === THEME_ACTION.set;
  const actions = [...(Array.isArray(file["actions"]) ? file["actions"] : []).filter((a) => !mine(a)), ...(action ? [action] : [])];
  const sets = Array.isArray(file["sets"]) ? file["sets"] : [];
  if (!actions.length && !sets.length && !text) return null;
  if (!actions.length && !sets.length && Object.keys(file).every((k) => k === "version" || k === "actions")) return null;
  return JSON.stringify({ ...file, version: typeof file["version"] === "number" ? file["version"] : 1, actions });
}

/** The theme fields of the preferences kept (its mode and its dark and light themes), to see when it shows them again. */
export function themeWanted(saved: string | null): { mode?: string; dark?: string; light?: string } {
  try {
    const i = obj(obj(saved ? JSON.parse(saved) : {})["interface"]);
    const str = (k: string): string | undefined => (typeof i[k] === "string" ? (i[k] as string) : undefined);
    const mode = str("appearanceMode"), dark = str("darkTheme"), light = str("lightTheme");
    // (an older file's theme names read as the ids it saves now)
    return { ...(mode ? { mode } : {}), ...(dark ? { dark: themeId(dark) } : {}), ...(light ? { light: themeId(light) } : {}) };
  } catch {
    return {};
  }
}

/** Whether the preferences it saved show the theme `wanted`: its mode, and the theme of that mode (both when it follows the system). */
export function themeIs(saved: string | null, wanted: { mode?: string; dark?: string; light?: string }): boolean {
  if (!wanted.mode) return true; // (an older file with only its single theme: nothing more to check)
  const now = themeWanted(saved);
  if (now.mode !== wanted.mode) return false;
  const darkOk = !wanted.dark || now.dark === wanted.dark, lightOk = !wanted.light || now.light === wanted.light;
  return wanted.mode === "dark" ? darkOk : wanted.mode === "light" ? lightOk : darkOk && lightOk;
}
