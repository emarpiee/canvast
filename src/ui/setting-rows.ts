import { scrubNumbers } from "../colour-picker/scrub";
import type { PickerSetting, PickerSettingGroup } from "../colour-picker";
import type { Section, Setting } from "../gen/types";
import { openColourPopover } from "./colour-popover";
import { esc } from "./format";
import { ICONS } from "./icons";
import { afterTyping, liveNumber, typingIn } from "./live";
import { commands, pressCommand } from "../commands/registry";

/** The most choices a row shows as buttons. */
const MOST_BUTTONS = 4;

/** A curved slider's places (`exp`): the value is `min + (max - min) × (place / PLACES)^exp`. */
const PLACES = 1000;
const placeOf = (s: { min: number; max: number; exp?: number }, v: number): number => (s.exp ? Math.round(Math.max(0, Math.min(1, (v - s.min) / (s.max - s.min))) ** (1 / s.exp) * PLACES) : v);
const valueAt = (s: { min: number; max: number; step: number; exp?: number }, place: number): number => {
  if (!s.exp) return place;
  const v = s.min + (s.max - s.min) * (place / PLACES) ** s.exp, d = Math.max(0, -Math.floor(Math.log10(s.step)));
  return Number((Math.round(v / s.step) * s.step).toFixed(d));
};

/** One setting's value. */
export type SettingValue = number | string | boolean;

/**
 * The rows of settings of a panel, whatever they set (a pattern's, a 3D view's): a range and its number, a tick, a choice or a colour. `extra` goes beside
 * its name (a lock). Double-click on the name or the range: its usual value.
 */
export function settingRowHtml(s: Setting, v: SettingValue, extra = "", /** Unique among the panels that can be open together. */ idPrefix = "pg-n-"): string {
  if (s.t === "range") return `<div class="adj-row${s.field ? " is-field" : ""}" data-k="${s.k}"><label class="adj-label" for="${idPrefix}${s.k}">${esc(s.label)}${extra}</label>${s.field ? "" : s.exp ? `<input type="range" min="0" max="${PLACES}" step="1" value="${placeOf(s, Number(v))}" aria-label="${esc(s.label)}">` : `<input type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${v}" aria-label="${esc(s.label)}">`}<input type="number" class="adj-num" id="${idPrefix}${s.k}" min="${s.min}" max="${s.max}" step="${s.step}" value="${v}" aria-label="${esc(s.label)} value">${s.switch ? `<button type="button" class="layer-btn adj-switch" data-switch="${esc(s.switch.k)}" aria-pressed="false" title="${esc(s.switch.label)}" aria-label="${esc(s.switch.label)}">${(ICONS as Record<string, string>)[s.switch.icon] ?? ""}</button>` : ""}</div>`;
  if (s.t === "toggle") return `<div class="adj-row pg-line" data-k="${s.k}"><label class="pg-check"><input type="checkbox"${v ? " checked" : ""}> <span>${esc(s.label)}</span>${extra}</label></div>`;
  // (more than a few: a dropdown, one line, however many there are)
  if (s.t === "choice" && (s.opts.length > MOST_BUTTONS || s.dropdown)) return `<div class="adj-row has-select" data-k="${s.k}"><span class="adj-label">${esc(s.label)}${extra}</span><select data-choice aria-label="${esc(s.label)}">${optionsHtml(s.opts, v)}</select></div>`;
  if (s.t === "choice") return `<div class="adj-row pg-line" data-k="${s.k}"><span class="adj-label">${esc(s.label)}${extra}</span><div class="adj-layers pg-seg" role="group" aria-label="${esc(s.label)}">${s.opts.map(([o, l]) => `<button type="button" data-v="${esc(o)}" aria-pressed="${o === v}">${esc(l)}</button>`).join("")}</div></div>`;
  if (s.t === "text") return `<div class="adj-row has-select" data-k="${s.k}"><label class="adj-label" for="${idPrefix}${s.k}">${esc(s.label)}${extra}</label><input type="text" class="prompt-input" id="${idPrefix}${s.k}" maxlength="${s.max ?? 200}" value="${esc(String(v))}" autocomplete="off" spellcheck="false">${s.act ? `<button type="button" class="layer-btn" data-row-act="${esc(s.k)}" aria-label="${esc(s.act.label)}" title="${esc(s.act.label)}">${(ICONS as Record<string, string>)[s.act.icon] ?? ""}</button>` : ""}</div>`;
  const none = v === "";
  return `<div class="adj-row pg-line" data-k="${s.k}"><span class="adj-label">${esc(s.label)}${extra}</span><div class="pg-colour"><button type="button" class="pg-swatch" data-swatch aria-label="${esc(s.label)} colour"></button><code>${none ? "none" : String(v).toUpperCase()}</code>${s.hide ? `<button type="button" class="pg-eye" data-eye aria-pressed="${!none}" aria-label="Show ${esc(s.label)}" title="${none ? "Show" : "Hide"} ${esc(s.label.toLowerCase())}">${none ? ICONS.eyeOff : ICONS.eye}</button>` : ""}</div></div>`;
}

/** A dropdown's options; those with a group (the third part) under its heading, in the order given. */
function optionsHtml(opts: readonly (readonly [string, string, string?])[], v: SettingValue): string {
  let out = "", group: string | undefined;
  for (const [o, l, g] of opts) {
    if (g !== group) out += `${group !== undefined ? "</optgroup>" : ""}${g !== undefined ? `<optgroup label="${esc(g)}">` : ""}`;
    group = g;
    out += `<option value="${esc(o)}"${o === v ? " selected" : ""}>${esc(l)}</option>`;
  }
  return out + (group !== undefined ? "</optgroup>" : "");
}

/** Makes a row work. `get` reads a value now, `set` changes it; `reset` is its double-click. */
// (each control calls `set` or `reset`, which mountSettings runs as its owner's command, ADR 0205: the listeners below are marked so)
export function bindSettingRow(r: HTMLElement, s: Setting, get: (k: string) => SettingValue, set: (k: string, v: SettingValue) => void, reset: () => void): void {
  r.querySelector(".adj-label, .pg-check")?.setAttribute("title", `${s.tip ? `${s.tip} ` : ""}Double-click to reset`);
  // commands: (set and reset run the owner's command)
  r.addEventListener("dblclick", (e) => {
    const on = e.target as HTMLElement;
    if (on.closest("[data-lock]") || !on.closest(".adj-label, .pg-check, input[type=range]")) return;
    reset();
  });
  if (s.t === "range") {
    const range = r.querySelector<HTMLInputElement>("input[type=range]"), num = r.querySelector<HTMLInputElement>("input[type=number]")!;
    // commands: (set and reset run the owner's command)
    range?.addEventListener("input", () => { const v = valueAt(s, Number(range.value)); num.value = String(v); set(s.k, v); });
    liveNumber(num, (x) => { if (range) range.value = String(placeOf(s, x)); set(s.k, Math.min(s.max, Math.max(s.min, x))); });
  // commands: (set and reset run the owner's command)
  } else if (s.t === "toggle") r.querySelector("input")!.addEventListener("change", (e) => set(s.k, (e.target as HTMLInputElement).checked));
  // commands: (set and reset run the owner's command)
  else if (s.t === "choice" && r.querySelector("select")) r.querySelector("select")!.addEventListener("change", (e) => set(s.k, (e.target as HTMLSelectElement).value));
  // commands: (set and reset run the owner's command)
  // commands: (set and reset run the owner's command; the text is kept when the field is left or Enter is pressed)
  else if (s.t === "text") r.querySelector("input")!.addEventListener("change", (e) => set(s.k, (e.target as HTMLInputElement).value));
  // commands: (set and reset run the owner's command)
  else if (s.t === "choice") r.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-v]");
    if (!b) return;
    for (const o of r.querySelectorAll("[data-v]")) o.setAttribute("aria-pressed", String(o === b));
    set(s.k, b.dataset["v"]!);
  });
  else {
    const sw = r.querySelector<HTMLElement>("[data-swatch]")!, code = r.querySelector("code")!;
    let last = (get(s.k) as string) || s.shown || s.def;
    const paint = (): void => {
      const c = get(s.k) as string;
      sw.style.background = c || last;
      sw.classList.toggle("is-none", c === "");
      code.textContent = c ? c.toUpperCase() : "none";
      const eye = r.querySelector<HTMLElement>("[data-eye]");
      if (eye) { eye.setAttribute("aria-pressed", String(c !== "")); eye.innerHTML = c ? ICONS.eye : ICONS.eyeOff; }
    };
    paint();
    // commands: (set and reset run the owner's command)
    sw.addEventListener("click", () => openColourPopover(sw, { name: s.label, value: last, onInput: (h) => { last = h.slice(0, 7); set(s.k, last); paint(); } }));
    // commands: (set and reset run the owner's command)
    r.querySelector("[data-eye]")?.addEventListener("click", () => { set(s.k, get(s.k) === "" ? last : ""); paint(); });
  }
}

/** The title of a group of settings, with its Reset (one look: the Adjust panel's, a pattern's and a 3D view's). */
export const groupHeadHtml = (name: string, changed: boolean): string =>
  `<div class="adj-group-head"><h4>${esc(name)}</h4><button type="button" class="layer-btn adj-reset" data-group-reset="${esc(name)}" aria-label="Reset ${esc(name.toLowerCase())}" title="Reset ${esc(name.toLowerCase())}"${changed ? "" : " disabled"}>${ICONS.listRestart}</button></div>`;

/**
 * A panel's settings in their groups: each row with its double-click and each group with its Reset, the numbers draggable. It is the whole of what a
 * panel of settings does, whatever it sets: the panel says what its values are and what a change or a reset does. Draw again with `build`.
 */
export function mountSettings(host: HTMLElement, o: {
  sections(): readonly Section[];
  get(k: string): SettingValue;
  set(k: string, v: SettingValue): void;
  /** Values back to their usual ones (several at once: one change). */
  reset(keys: readonly Setting[]): void;
  /** Beside a name (a lock). */
  extra?(s: Setting): string;
  /** After a row is made. */
  bound?(r: HTMLElement, s: Setting): void;
  idPrefix?: string;
  /** No group headings (a strip of one or two rows that its own place names): a row's double-click still resets it. */
  noHeads?: boolean;
  /** Each name over its control, the whole width (a narrow panel with long names, as a menu's slider rows). */
  namesOver?: boolean;
  /** The command these settings are (ADR 0205): `<id>` sets one ({ key, value }), `<id>Reset` puts them back; the rows run them. */
  command?: { id: string; title: string; group: string };
}): { build(): void; sync(): void; syncResets(): void } {
  const all = (): Setting[] => o.sections().flatMap((x) => x.items);
  const fits = (st: Setting, v: unknown): boolean => (st.t === "range" ? typeof v === "number" && v >= st.min && v <= st.max : st.t === "toggle" ? typeof v === "boolean" : st.t === "choice" || st.t === "text" ? typeof v === "string" : typeof v === "string" && (v === "" || /^#[0-9a-f]{6}$/i.test(v)));
  const setNow = (k: string, v: SettingValue): void => {
    o.set(k, v);
    syncResets();
  };
  const resetNow = (keys: readonly Setting[]): void => {
    o.reset(keys);
    build();
  };
  if (o.command) {
    const c = o.command;
    commands.setProvider(`settings-rows:${c.id}`, () => [
      { id: c.id, group: c.group, title: c.title, hint: "One of its settings, by its key", risk: "edit", why: () => (host.isConnected ? null : "It is not open."),
        options: [{ name: "key", type: "text", doc: "the setting's key", required: true }, { name: "value", type: "json", doc: "a number, true or false, a choice or a colour (#rrggbb)", required: true }],
        exec: (opt) => {
          const st = all().find((x) => x.k === opt["key"]);
          if (!st) return { ok: false, error: `No setting "${String(opt["key"])}": ${all().map((x) => x.k).join(", ")}.` };
          if (!fits(st, opt["value"])) return { ok: false, error: `That is not a value for "${st.label}".` };
          setNow(st.k, opt["value"] as SettingValue);
          return { ok: true };
        } },
      { id: `${c.id}Reset`, group: c.group, title: `${c.title}: reset`, hint: "Back to their usual values", risk: "edit", unlisted: true, why: () => (host.isConnected ? null : "It is not open."),
        options: [{ name: "keys", type: "ids", doc: "which (default: all)" }],
        exec: (opt) => resetNow(all().filter((x) => !opt["keys"] || (opt["keys"] as string[]).includes(x.k))) },
    ]);
  }
  /** A row's change: the owner's command when it has one. */
  const setRow = (k: string, v: SettingValue): void => void (o.command ? pressCommand(o.command.id, { key: k, value: v }) : setNow(k, v));
  const resetRows = (keys: readonly Setting[]): void => void (o.command ? pressCommand(`${o.command.id}Reset`, { keys: keys.map((x) => x.k) }) : resetNow(keys));
  // (a switch's value reads "true" or "false"; a row whose row it depends on is hidden is hidden too)
  const shown = (s: Setting, depth = 0): boolean => {
    if (!s.when) return true;
    if (!s.when.slice(1).includes(String(o.get(s.when[0]!)))) return false;
    const parent = depth < 8 ? all().find((x) => x.k === s.when![0]) : undefined;
    return !parent || shown(parent, depth + 1);
  };
  const items = (sec: Section): readonly Setting[] => sec.items.filter((s) => shown(s));
  const changed = (sec: Section): boolean => sec.items.some((s) => o.get(s.k) !== s.def);
  const syncResets = (): void => {
    for (const sec of o.sections()) {
      const b = [...host.querySelectorAll<HTMLButtonElement>("[data-group-reset]")].find((x) => x.dataset["groupReset"] === sec.title);
      if (b) b.disabled = !changed(sec);
    }
  };
  // (while a pointer is held in the rows (a slider or a number dragged), a row made again under it would stop following it, issue #2:
  // the values are put in the rows there, and they are made again once it is let go)
  let held = false, owed = false;
  // view-state: (a press in the rows: they are not made again under it until it is let go)
  host.addEventListener("pointerdown", () => {
    held = true;
    const up = (): void => {
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
      held = false;
      owedBuild();
    };
    // view-state: (the press let go, wherever the pointer is)
    document.addEventListener("pointerup", up, true);
    // view-state: (the press taken away)
    document.addEventListener("pointercancel", up, true);
  }, true);
  // (nor while a field in them is typed in: made again under the keys, it loses its cursor and each key goes in at its start, 1234 read
  // 4321; the values are put in the other rows, and they are made again once its words are settled, Enter or leaving it)
  const owedBuild = (): void => {
    if (owed && host.isConnected) build();
  };
  const build = (): void => {
    if (held || typingIn(host)) {
      if (!held) afterTyping(host, owedBuild);
      owed = true;
      return values();
    }
    owed = false;
    const was = document.activeElement instanceof HTMLElement && host.contains(document.activeElement) ? document.activeElement.id : "";
    host.innerHTML = o.sections().filter((sec) => items(sec).length).map((sec) => `<div class="adj-group${o.namesOver ? " is-names-over" : ""}${items(sec).some((s) => s.t === "range" && s.switch) ? " has-switches" : ""}">${o.noHeads ? "" : groupHeadHtml(sec.title, changed(sec))}${items(sec).map((s) => settingRowHtml(s, o.get(s.k), o.extra?.(s) ?? "", o.idPrefix)).join("")}</div>`).join("");
    const all = o.sections().flatMap((x) => x.items);
    for (const r of host.querySelectorAll<HTMLElement>("[data-k]")) {
      const s = all.find((x) => x.k === r.dataset["k"])!;
      o.bound?.(r, s);
      bindSettingRow(r, s, o.get, setRow, () => resetRows([s]));
      // (bound to the row, so rows made again over the same place never answer one click twice)
      // commands: (a row's switch sets its setting through the owner's set, as its own row would)
      r.querySelector<HTMLElement>("[data-switch]")?.addEventListener("click", (e) => {
        const k = (e.currentTarget as HTMLElement).dataset["switch"]!;
        setNow(k, o.get(k) !== true);
        sync();
      });
      syncSwitch(r);
    }
    // (a field settled with Enter keeps the focus in the rows made again)
    if (was) document.getElementById(was)?.focus({ preventScroll: true });
  };
  /** A row's switch held down while its setting is on. */
  const syncSwitch = (r: HTMLElement): void => {
    const sw = r.querySelector<HTMLElement>("[data-switch]");
    if (sw) sw.setAttribute("aria-pressed", String(o.get(sw.dataset["switch"]!) === true));
  };
  /**
   * The values again, in the rows already there: a row is made again only when the rows shown change. Call this on every change the rows
   * may follow (never build(): a slider made again under the pointer stops following it, issue #2); a field in use keeps what is typed or dragged.
   */
  const sync = (): void => {
    const want = o.sections().flatMap((sec) => items(sec).map((x) => x.k)).join("|");
    const have = [...host.querySelectorAll<HTMLElement>("[data-k]")].map((r) => r.dataset["k"]).join("|");
    if (want !== have) return build();
    values();
  };
  /** The values put in the rows there now (a field in use keeps what is typed or dragged). */
  const values = (): void => {
    for (const r of host.querySelectorAll<HTMLElement>("[data-k]")) {
      const v = o.get(r.dataset["k"]!);
      const st = all().find((x) => x.k === r.dataset["k"]);
      for (const f of r.querySelectorAll<HTMLInputElement>("input[type=range], input[type=number]")) if (f !== document.activeElement && !f.matches(":active")) f.value = String(f.type === "range" && st?.t === "range" ? placeOf(st, Number(v)) : v);
      const sel = r.querySelector<HTMLSelectElement>("select");
      if (sel && sel !== document.activeElement) sel.value = String(v);
      for (const b of r.querySelectorAll<HTMLElement>("[data-v]")) b.setAttribute("aria-pressed", String(b.dataset["v"] === String(v)));
      const line = r.querySelector<HTMLInputElement>("input[type=text]");
      if (line && line !== document.activeElement) line.value = String(v);
      const tick = r.querySelector<HTMLInputElement>("input[type=checkbox]");
      if (tick) tick.checked = !!v;
      syncSwitch(r);
    }
    syncResets();
  };
  // commands: (a group's Reset runs the owner's reset command)
  host.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-group-reset]");
    const sec = b && o.sections().find((x) => x.title === b.dataset["groupReset"]);
    if (!sec) return;
    resetRows(sec.items);
  });
  if (!host.closest("[data-scrub-root]")) scrubNumbers(host); // (drag a number to change it, as everywhere; rows made again later are marked on the first pointer over)
  return { build, sync, syncResets };
}

/** The colour picker's settings (its `settingsUi`) drawn with these rows, as every other panel's; one set of rows per box, its values followed. */
const pickerRows = new WeakMap<HTMLElement, { groups: readonly PickerSettingGroup[]; values: Map<string, SettingValue>; rows: ReturnType<typeof mountSettings>; sig: string }>();
export function pickerSettingsUi(box: HTMLElement, groups: readonly PickerSettingGroup[]): void {
  const asSetting = (r: PickerSetting): Setting => {
    const base = { k: r.key, label: r.name, ...(r.hint ? { tip: r.hint } : {}) };
    if (r.type === "number") return { ...base, t: "range", min: r.min, max: r.max, step: r.step, def: r.def, usual: [r.min, r.max], ...(r.slider ? {} : { field: true as const }) };
    if (r.type === "switch") return { ...base, t: "toggle", def: r.def };
    return { ...base, t: "choice", opts: r.choices, def: r.def, dropdown: true };
  };
  const row = (k: string): PickerSetting | undefined => kept?.groups.flatMap((g) => g.rows).find((r) => r.key === k);
  let kept = pickerRows.get(box);
  const values = new Map<string, SettingValue>(groups.flatMap((g) => g.rows.map((r) => [r.key, r.value] as const)));
  // (the rows made again only when which rows there are, or which do nothing now, changes)
  const sig = groups.map((g) => `${g.title}:${g.rows.map((r) => `${r.key}${r.off ? "-" : ""}`).join(",")}`).join("|");
  if (kept) {
    kept.groups = groups;
    kept.values = values;
    if (kept.sig === sig) return kept.rows.sync();
    kept.sig = sig;
    return kept.rows.build();
  }
  box.classList.add("is-app-rows");
  const rows = mountSettings(box, {
    sections: () => (kept?.groups ?? groups).map((g) => ({ title: g.title, items: g.rows.map(asSetting) })),
    get: (k) => kept!.values.get(k) ?? "",
    set: (k, v) => {
      kept!.values.set(k, v);
      row(k)?.onChange(v);
    },
    reset: (keys) => {
      for (const s of keys) {
        const r = row(s.k);
        if (r) (kept!.values.set(r.key, r.def), r.onChange(r.def));
      }
    },
    // (a row that does nothing now: greyed out, its tip saying why)
    bound: (el, s) => {
      const off = row(s.k)?.off;
      if (!off) return;
      for (const c of el.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")) c.disabled = true;
      el.title = off;
    },
    idPrefix: "cp-set-",
  });
  kept = { groups, values, rows, sig };
  pickerRows.set(box, kept);
  rows.build();
}
