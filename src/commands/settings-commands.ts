import type { Command } from "./types";
import { commandGuard } from "./guard";
import { pressCommand } from "./registry";

/** What this needs of a settings store and of the Settings view's rows (structural, so it does not import them). */
interface Store {
  get(key: never): unknown;
  set(key: never, value: never): unknown;
  reset?(key: never): unknown;
}
interface Row {
  readonly key: string;
  readonly label: string;
  readonly help?: string;
  readonly control: { readonly kind: string; readonly options?: ReadonlyArray<readonly [string, string]> };
}
interface Tab {
  readonly id: string;
  readonly label: string;
  readonly rows?: readonly Row[];
}

/**
 * The settings as commands (ADR 0129), from the same rows the Settings view is made of, so a new setting is in the palette with its row:
 * a switch is toggled, each choice of a menu is one command ("Theme: Dark", left out when it is the one now), and every row can be opened
 * in the Settings view. Setting and tab names are words that find them.
 */
export function settingCommands(tabs: readonly Tab[], store: Store, openTab: (tab: string) => void, refused: (key: string) => boolean = () => false, ask: Ask = () => null): Command[] {
  // (ids: settings.toggle:<key>, settings.set:<key>=<value>, settings.open:<key>; one generic settings.set takes any key and value)
  const get = (k: string): unknown => store.get(k as never);
  const set = (k: string, v: unknown): void => void store.set(k as never, v as never);
  const out: Command[] = [];
  for (const t of tabs) {
    for (const r of t.rows ?? []) {
      const words = `${t.label} ${r.help ?? ""} preferences options setting`;
      const open = (): void => openTab(t.id);
      const hint = r.help ? r.help.split(/(?<=[.:;])\s/)[0]!.slice(0, 80) : `In Settings > ${t.label}`;
      if (r.control.kind === "toggle") out.push({ id: `settings.toggle:${r.key}`, group: "Setting", kind: "settings", title: `Toggle ${r.label.toLowerCase()}`, hint: `Turn it on or off (Settings > ${t.label})`, risk: refused(r.key) ? "refused" : "edit", words, exec: () => {
        const to = !get(r.key);
        const asking = ask(r.key, to);
        if (asking) return asking.then((yes) => void (yes && set(r.key, to)));
        set(r.key, to);
      } });
      else if (r.control.kind === "select")
        for (const [value, label] of r.control.options ?? []) {
          const to = (): void => set(r.key, typeof get(r.key) === "number" ? Number(value) : value);
          out.push({ id: `settings.set:${r.key}=${value}`, group: "Setting", kind: "settings", title: `${r.label}: ${label}`, hint: `Settings > ${t.label}`, risk: refused(r.key) ? "refused" : "edit", words, why: () => (String(get(r.key)) !== value ? null : "It is already set so."), exec: to });
        }
      out.push({ id: `settings.open:${r.key}`, group: "Setting", kind: "settings", title: r.label, hint, risk: "read", words, exec: open });
    }
  }
  return out;
}

/** A change asked about first (a confirm), or null: none to ask. */
type Ask = (key: string, value: unknown) => Promise<boolean> | null;

/** The store the generic commands change (set by `settingsCore`, as the app starts). */
let core: Required<Store> | null = null;

/**
 * Change any setting by its key (`settings.set`, `settings.reset`): there from the start, before any view is made, so every part of the app
 * writes a setting through them (`setSetting`). `isKey` says whether a key is a setting; `refused`, which an outside caller may not change.
 */
export function settingsCore(store: Required<Store>, isKey: (key: string) => boolean, refused: (key: string) => boolean, ask: Ask = () => null): Command[] {
  core = store;
  return [
    { id: "settings.set", group: "Settings", kind: "settings", title: "Change a setting", hint: "Any setting, by its key", risk: "edit", asksFor: (o) => isKey(String(o["key"])) && !refused(String(o["key"])), why: () => null, // (the person's own: an AI agent asks)
      options: [{ name: "key", type: "text", doc: "the setting's key (Settings shows them)", required: true }, { name: "value", type: "json", doc: "its new value", required: true }],
      exec: (o, ctx) => {
        const key = String(o["key"]);
        if (!isKey(key)) return { ok: false, error: `There is no setting "${key}".` };
        if (ctx.caller === "agent" && refused(key)) return { ok: false, error: `"${key}" can only be changed by the person, in Settings.` };
        const put = (): { ok: true } | { ok: false; error: string } => (store.set(key as never, o["value"] as never) ? { ok: true } : { ok: false, error: `That is not a value for "${key}".` });
        const asking = ask(key, o["value"]);
        return asking ? asking.then((yes) => (yes ? put() : { ok: false, error: "Not changed: it was cancelled." })) : put();
      } },
    { id: "settings.reset", group: "Settings", kind: "settings", title: "Reset a setting", hint: "Back to its usual value", risk: "edit", why: () => null,
      options: [{ name: "key", type: "text", doc: "the setting's key", required: true }],
      exec: (o, ctx) => {
        const key = String(o["key"]);
        if (!isKey(key)) return { ok: false, error: `There is no setting "${key}".` };
        if (ctx.caller === "agent" && refused(key)) return { ok: false, error: `"${key}" can only be changed by the person, in Settings.` };
        store.reset(key as never);
      } },
  ];
}

/** A setting changed by the person: through `settings.set` (a command, ADR 0205), or at once inside a command already running (so a macro
 *  records the command the person ran, not this too). */
export function setSetting(key: string, value: unknown): void {
  if (!core) return;
  if (commandGuard.busy) void core.set(key as never, value as never);
  else pressCommand("settings.set", { key, value });
}
/** A setting back to its usual value, as `setSetting`. */
export function resetSetting(key: string): void {
  if (!core) return;
  if (commandGuard.busy) void core.reset(key as never);
  else pressCommand("settings.reset", { key });
}
