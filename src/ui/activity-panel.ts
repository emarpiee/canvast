// What was done (ADR 0205): every action, from the registry's activity, in two tabs: yours (and your macros') and the AI agents', each
// agent's row naming which agent did it. Each row: its time, its state in a word (DONE, FAILED, REFUSED, UNKNOWN) in the colours of the
// menus' actions, what was done in its kind's colour, why under it; Go there, Run again; rows chosen to run again or keep as a macro.
import type { ActivityEntry } from "../commands/registry";
import { clearWhich, commands, pressCommand } from "../commands/registry";
import { plural } from "../doc/plural";
import { chooseDialog } from "./confirm";
import type { PanelDock } from "./panel-dock";
import { redraw } from "./redraw";
import { topWindow, type TopWindow } from "./top-window";
import { esc } from "./format";
import { ICONS } from "./icons";
import { saveStepsAsMacro } from "./macro-panel";
import { toneOf } from "./more-menu";
import { tabHtml } from "./tabs";

export type ActivityTab = "you" | "agents";
/** A row's state, in one word: done, failed, refused (not allowed, or the person's only), unknown (no such command). */
export const stateOf = (e: Pick<ActivityEntry, "ok" | "error">): "DONE" | "FAILED" | "REFUSED" | "UNKNOWN" =>
  e.ok ? "DONE" : /^There is no command/.test(e.error ?? "") ? "UNKNOWN" : /did not allow|can only be done by the person|may only read|only be changed by the person|only for the person/.test(e.error ?? "") ? "REFUSED" : "FAILED";
const isAgents = (e: ActivityEntry): boolean => e.caller === "agent";
/** Who did it, as the row says it. */
const whoOf = (e: ActivityEntry): string => (e.caller === "agent" ? `${e.agent ?? "An AI agent"}${e.where ? ` · ${e.where}` : ""}` : e.caller === "macro" ? "A macro" : e.caller === "key" ? "You, by a key" : e.caller === "palette" ? "You, in the palette" : "You");

export interface ActivityDeps {
  /** The dock its window floats in (over everything: ui/top-window.ts). */
  dock: PanelDock;
  /** Whether AI agents may use canvast (Settings > AI agents): their tab is shown only then. */
  agentsOn(): boolean;
  /** Whether an agent is connected now (the agents' tab says so). */
  agentState(): "connected" | "waiting" | "off";
  /** Show what an action made or changed (select it on the canvas); false when none of it is there. */
  goTo(ids: readonly string[]): boolean;
  /** Whether any of these is there to show. */
  canGo(ids: readonly string[]): boolean;
  /** How long the list keeps an action (Settings > AI agents > Activity keeps), in ms; null: until the app closes. */
  keepFor(): number | null;
}

/**
 * Activity: a window over everything (the shared top window), opened on your actions; the AI agents' tab is there while AI agents are on.
 * Every button runs a command; the tabs and the boxes only change what is shown.
 */
export function mountActivity(d: ActivityDeps): { refresh(): void } {
  let tab: ActivityTab = "you";
  const picked = new Set<number>(); // (by the entries' numbers: they never move)
  const tabNow = (): ActivityTab => (tab === "agents" && d.agentsOn() ? "agents" : "you");
  const entries = (): ActivityEntry[] => commands.activity.filter((e) => (tabNow() === "agents") === isAgents(e));
  /** A row's icon: its command's (its kind's family, as the menus show it), else the canvas's pointer for a gesture, else the clock. */
  const iconOf = (e: ActivityEntry): string => {
    const own = commands.get(e.id)?.icon;
    if (own) return own;
    const exact: Readonly<Record<string, string>> = { "edit.undo": ICONS.undo, "edit.redo": ICONS.redo, "canvas.gesture": ICONS.pointer };
    if (exact[e.id]) return exact[e.id]!;
    const byArea: ReadonlyArray<readonly [RegExp, string]> = [
      [/^(view|zoom)\./, ICONS.focus], [/^(select\.|edit\.select)/, ICONS.boxSelect], [/^tools?\./, ICONS.shapes], [/^edit\.(copy|cut)/, ICONS.copy], [/^edit\.paste/, ICONS.clipboardPaste],
      [/^(library|folder)\./, ICONS.library], [/^notes?\./, ICONS.notebookPen], [/^tag\./, ICONS.tag], [/^bookmark\./, ICONS.bookmark], [/^settings?\./, ICONS.settings],
      [/^(style|styles|palette)\./, ICONS.slidersHorizontal], [/^panel\./, ICONS.layers], [/^hidden\./, ICONS.lock], [/^macro\./, ICONS.play], [/^go\./, ICONS.house],
    ];
    const area = byArea.find(([re]) => re.test(e.id));
    if (area) return area[1];
    const tone = toneOf({ label: e.title });
    return tone === "remove" ? ICONS.trash2 : tone === "create" ? ICONS.plus : tone === "clipboard" ? ICONS.copy : ICONS.history;
  };
  /** When, as a heading: a minute is one group. */
  const whenOf = (at: number, now: number): string => {
    const min = Math.floor((now - at) / 60_000);
    const clock = new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (min < 1) return "Just now";
    if (min < 60) return `${plural(min, "minute")} ago · ${clock}`;
    const day = new Date(at).toDateString() === new Date(now).toDateString();
    return day ? clock : `${new Date(at).toLocaleDateString([], { month: "short", day: "numeric" })} · ${clock}`;
  };
  /** One row: the same action done again and again in a row, by the same, folds into one with how many times. */
  interface Row { e: ActivityEntry; all: ActivityEntry[] }
  const rowHtml = ({ e, all }: Row): string => {
    const state = stateOf(e);
    const tone = toneOf({ label: e.title });
    const who = whoOf(e);
    const sub = [who === "You" ? "" : who, e.error ?? ""].filter(Boolean).join(" · ");
    const on = all.some((x) => picked.has(x.n));
    return `<li class="act-row${on ? " is-picked" : ""}${state === "DONE" ? "" : " is-not-done"}"${tone ? ` data-tone="${tone}"` : ""} title="${esc(`${e.title} · ${who}${e.error ? ` · ${e.error}` : ""}`)}">
      <span class="act-lead${e.repeatable ? " can-pick" : ""}"><span class="act-icon" aria-hidden="true">${iconOf(e)}</span><input type="checkbox" data-pick="${all.map((x) => x.n).join(" ")}"${on ? " checked" : ""}${e.repeatable ? "" : " disabled"} aria-label="Choose: ${esc(e.title)}"></span>
      <span class="act-text"><span class="act-title">${esc(e.title)}${all.length > 1 ? ` <span class="act-times">×${all.length}</span>` : ""}</span>${sub ? `<span class="act-sub">${esc(sub)}</span>` : ""}</span>
      <span class="act-acts">${e.ids.length && d.canGo(e.ids) ? `<button type="button" class="layer-btn" data-go="${e.n}" data-command="select.items" aria-label="Go there" title="Go there: select it on the canvas">${ICONS.locate}</button>` : ""}${e.repeatable ? `<button type="button" class="layer-btn" data-again="${e.n}" data-command="${esc(e.id)}" aria-label="Run again" title="Run again">${ICONS.repeat}</button>` : ""}</span>
      <span class="act-state" data-state="${state.toLowerCase()}">${state}</span>
    </li>`;
  };
  /** Newest first, in groups of a minute; in a group, the same action repeated in a row is one row. */
  const groupsOf = (list: readonly ActivityEntry[]): Array<{ when: string; rows: Row[] }> => {
    const now = Date.now();
    const out: Array<{ when: string; rows: Row[] }> = [];
    for (const e of [...list].reverse()) {
      const when = whenOf(e.at, now);
      let g = out[out.length - 1];
      if (!g || g.when !== when) out.push((g = { when, rows: [] }));
      const last = g.rows[g.rows.length - 1];
      // (one row for the same action done again in a row, on whatever it was done to: the row keeps every one of them, to run or save)
      const same = last && last.e.title === e.title && whoOf(last.e) === whoOf(e) && last.e.ok === e.ok;
      if (same) last.all.push(e);
      else g.rows.push({ e, all: [e] });
    }
    return out;
  };
  const bodyHtml = (): string => {
    const all = entries();
    const choosable = all.filter((e) => e.repeatable);
    const n = choosable.filter((e) => picked.has(e.n)).length;
    const state = d.agentState();
    const allOn = n > 0 && n === choosable.length;
    const list = groupsOf(all).map((g) => `<li class="act-when" role="presentation">${esc(g.when)}</li>${g.rows.map(rowHtml).join("")}`).join("");
    return `${tabNow() === "agents" ? `<p class="act-note"><span class="act-dot" data-on="${state === "connected"}"></span>${state === "connected" ? "An AI agent is connected." : "No AI agent is connected now."}</p>` : ""}
      <div class="act-bar${n ? " is-picking" : ""}">
        <label class="act-all" data-view-state><input type="checkbox" data-all${allOn ? " checked" : ""}${choosable.length ? "" : " disabled"} aria-label="${allOn ? "Choose none" : "Choose all"}"><span>${n ? `${plural(n, "action")} chosen` : `${plural(all.length, "action")}`}</span></label>
        ${n ? `<span class="act-picked"><button type="button" class="set-done" data-run data-command="macro.run">${ICONS.repeat}<span>Run again</span></button><button type="button" class="set-done" data-save data-command="macro.set">${ICONS.save}<span>Save as macro…</span></button></span>` : ""}
        <span class="act-tools">
          <button type="button" class="layer-btn" data-macros data-command="macro.manage" aria-label="Macros" title="Macros: run, edit or save lists of commands">${ICONS.play}</button>
          <button type="button" class="layer-btn" data-clear data-command="activity.clear"${all.length ? "" : " disabled"} aria-label="Clear…" title="Clear the list…">${ICONS.trash2}</button>
        </span>
      </div>
      ${all.length ? `<ul class="agent-log act-list${n ? " is-picking" : ""}">${list}</ul>` : `<div class="act-empty"><span class="act-empty-icon" aria-hidden="true">${ICONS.history}</span><p>${tabNow() === "agents" ? "Nothing done by AI agents yet." : "Nothing done yet."}</p><p class="act-sub">${tabNow() === "agents" ? "What an AI agent does in canvast shows here, step by step." : "What you do shows here, newest first, to do again or keep as a macro."}</p></div>`}`;
  };
  const tabsHtml = (): string =>
    d.agentsOn() ? `<div class="seg activity-tabs" role="tablist" aria-label="Whose actions" data-view-state>${tabHtml("you", "Your actions", tabNow() === "you", `You <span class="act-count">${commands.activity.filter((e) => !isAgents(e)).length}</span>`)}${tabHtml("agents", "AI agents' actions", tabNow() === "agents", `AI agents <span class="act-count">${commands.activity.filter(isAgents).length}</span>`)}</div>` : "";
  let win: TopWindow | null = null;
  const refresh = (): void => {
    if (!win?.open) return;
    const sub = win.el.querySelector<HTMLElement>("[data-activity-tabs]");
    if (sub) redraw(sub, tabsHtml());
    redraw(win.body, bodyHtml());
  };
  commands.onActivity(refresh);
  const make = (): TopWindow => {
    const w = topWindow(d.dock, { id: "activity", title: "Activity", className: "activity-panel", testid: "activity", closeCommand: "activity.close", keepPlace: true, width: 520, height: 460, parts: { sub: `<div data-activity-tabs></div>`, body: "" } });
    // view-state: (a box chosen: what Save and Run again take)
    w.el.addEventListener("change", (e) => {
      const t = e.target as HTMLInputElement;
      if (t.matches?.("[data-all]")) {
        const choosable = entries().filter((x) => x.repeatable);
        if (choosable.every((x) => picked.has(x.n))) picked.clear();
        else choosable.forEach((x) => picked.add(x.n));
        return refresh();
      }
      const n = t.dataset?.["pick"];
      if (n === undefined) return;
      for (const x of n.split(" ").map(Number)) if (t.checked) picked.add(x);
      else picked.delete(x);
      refresh();
    });
    // commands: activity.show (a tab), macro.set, macro.run (the rows chosen, as a batch), activity.clear, macro.manage, select.items, a row's own command
    w.el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const tabEl = t.closest<HTMLElement>("[data-tab]");
      if (tabEl) return void pressCommand("activity.show", { tab: tabEl.dataset["tab"] });
      // (the rows chosen, oldest first, as steps; one of a command no longer there is left out)
      const chosen = () => entries().filter((x) => picked.has(x.n) && x.repeatable && commands.get(x.id)).map((x) => (x.options ? { id: x.id, options: x.options } : { id: x.id }));
      if (t.closest("[data-save]")) return void saveStepsAsMacro(chosen(), tabNow() === "agents" ? "What AI agents did" : "What was done").then(() => (picked.clear(), refresh()));
      if (t.closest("[data-run]")) return void commands.batch(chosen(), { caller: "ui" });
      if (t.closest("[data-macros]")) return void pressCommand("macro.manage");
      if (t.closest("[data-clear]"))
        return void chooseDialog({
          title: `Clear ${tabNow() === "agents" ? "the AI agents' actions" : "your actions"}`,
          lines: ["Only this list is cleared: what was done stays done, and macros are kept."],
          choices: [
            { value: "all", label: "All of them", help: "Every action in this tab" },
            { value: "recent", label: "The last hour", help: "What was done in the last 60 minutes" },
            { value: "older", label: "Over an hour", help: "Keeps the last 60 minutes" },
          ],
          confirmLabel: "Clear",
        }).then((which) => void (which && pressCommand("activity.clear", { whose: tabNow(), which, minutes: 60 })));
      const again = commands.activity.find((x) => String(x.n) === t.closest<HTMLElement>("[data-again]")?.dataset["again"]);
      if (again) return void commands.execute(again.id, again.options ?? {}, { caller: "ui" });
      const go = commands.activity.find((x) => String(x.n) === t.closest<HTMLElement>("[data-go]")?.dataset["go"]);
      if (go) d.goTo(go.ids);
    });
    return w;
  };
  // (Activity keeps: older actions go by themselves, a minute at a time)
  window.setInterval(() => {
    const ms = d.keepFor();
    if (ms !== null) commands.clearActivity((e) => Date.now() - e.at > ms);
  }, 60_000);
  commands.setProvider("activity", () => [
    { id: "activity.show", group: "Activity", kind: "activity", title: "Activity", hint: "What you and AI agents did", risk: "read", words: "history log what was done agents",
      options: [{ name: "tab", type: "choice", doc: "whose: you (default) or agents (while AI agents are on)", choices: ["you", "agents"] }],
      exec: (o) => {
        const want = (o["tab"] as ActivityTab | undefined) ?? "you";
        if (want !== tab) picked.clear();
        tab = want;
        win ??= make();
        win.place();
        refresh();
      } },
    { id: "activity.close", group: "Activity", kind: "activity", title: "Close Activity", hint: "Its window; the list stays", risk: "read", why: () => (win?.open ? null : "Activity is not open."),
      exec: () => void win?.remove() },
    { id: "activity.clear", group: "Activity", kind: "activity", title: "Clear the activity", hint: "All of it, the last minutes, or older", risk: "edit", record: false, why: () => (commands.activity.length ? null : "The activity is empty."),
      options: [{ name: "whose", type: "choice", doc: "all (default), you or agents", choices: ["all", "you", "agents"] }, { name: "which", type: "choice", doc: "all (default), recent (the last minutes) or older (than that)", choices: ["all", "recent", "older"] }, { name: "minutes", type: "number", doc: "for recent and older (default 60)", min: 1, max: 525600 }],
      exec: (o) => {
        const n = commands.clearActivity((e) => clearWhich(e, (o["whose"] as "all" | "you" | "agents" | undefined) ?? "all", (o["which"] as "all" | "recent" | "older" | undefined) ?? "all", Number(o["minutes"] ?? 60)));
        picked.clear();
        return { ok: true, note: n ? `${plural(n, "action")} cleared from the activity.` : "Nothing to clear." };
      } },
  ]);
  return { refresh };
}
