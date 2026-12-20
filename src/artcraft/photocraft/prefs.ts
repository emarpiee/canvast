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
  return JSON.stringify({
    ...p,
    // (a file of its first version has an older default for one key: a new file is written as its current version)
    version: typeof p["version"] === "number" ? p["version"] : 2,
    menus: { ...m, hidden: applySwitches(strings(m["hidden"]), menus) },
    toolbar: { ...t, hidden: applySwitches(strings(t["hidden"]), tools) },
    fileHandling: { ...files, recentFiles: [] },
    ...(keys.length ? { shortcuts: { ...obj(p["shortcuts"]), ...Object.fromEntries(keys.map((k) => [k.command, k.key])) } } : {}),
  });
}

/** Older theme names and the theme id and mode each became (its `theme_ids.rs`): `[id, dark]`. */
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

/** The key of a binding to its Appearance command (`app.theme`) with `params`, as it writes one: its keys in order, no spaces. */
const themeCommand = (params: Record<string, string | boolean>): string =>
  `app.theme ${JSON.stringify(Object.fromEntries(Object.keys(params).sort().map((k) => [k, params[k]])))}`;

/**
 * Its web build starts in its Pro theme each time, over the theme chosen (its `apps/photocraft-web/src/web.rs`). The theme chosen is
 * then applied by its own Appearance commands (`app.theme`, a theme in a mode, or the system's mode), as a click on them would: each is
 * given a key no keyboard of a person sends (F13…), pressed once it runs (frame.ts), and taken out of what is kept (state.ts). In the
 * order to press: a mode that follows the system sets both its themes, then the mode.
 */
export function themeKeys(saved: string | null): Array<{ command: string; key: string }> {
  let i: Json = {};
  try {
    i = obj(obj(saved ? JSON.parse(saved) : {})["interface"]);
  } catch {
    return [];
  }
  const id = (k: string): string | null => (typeof i[k] === "string" && /^[a-zA-Z0-9._-]+$/.test(i[k] as string) ? themeId(i[k] as string) : null);
  const mode = typeof i["appearanceMode"] === "string" ? i["appearanceMode"] : null;
  const dark = id("darkTheme"), light = id("lightTheme");
  const legacy = typeof i["theme"] === "string" && /^[a-zA-Z0-9._-]+$/.test(i["theme"]) ? themeOf(i["theme"]) : null;
  const commands: Array<string | null> =
    mode === "light" ? [light && themeCommand({ theme: light, dark: false })]
    : mode === "dark" ? [dark && themeCommand({ theme: dark, dark: true })]
    : mode === "auto" ? [dark && themeCommand({ theme: dark, dark: true }), light && themeCommand({ theme: light, dark: false }), themeCommand({ mode: "system" })]
    : [legacy && themeCommand({ theme: legacy.id, dark: legacy.dark ?? true })];
  return commands.filter((c): c is string => !!c).map((command, n) => ({ command, key: `F${13 + n}` }));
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
