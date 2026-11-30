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
const whoOf = (e: ActivityEntry): string => (e.caller === "agent" ? (e.agent ?? "An AI agent") : e.caller === "macro" ? "A macro" : e.caller === "key" ? "You, by a key" : e.caller === "palette" ? "You, in the palette" : "You");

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
  // (one line an action, the shared panel row (.layer): box, state, what was done and who when not plainly you, time; its buttons on hover)
  const row = (e: ActivityEntry): string => {
    const state = stateOf(e);
    const tone = toneOf({ label: e.title });
    const who = whoOf(e);
    const sub = [who === "You" ? "" : who, e.error ?? ""].filter(Boolean).join(" · ");
    return `<li class="layer activity-row${picked.has(e.n) ? " is-picked" : ""}" title="${esc(`${e.title} · ${who}${e.error ? ` · ${e.error}` : ""}`)}">
      <input type="checkbox" data-pick="${e.n}"${picked.has(e.n) ? " checked" : ""}${e.repeatable ? "" : " disabled"} aria-label="Choose: ${esc(e.title)}">
      <span class="agent-state" data-state="${state.toLowerCase()}">${state}</span>
      <span class="layer-name"><span class="agent-log-title"${tone ? ` data-tone="${tone}"` : ""}>${esc(e.title)}</span>${sub ? ` <span class="agent-log-why">${esc(sub)}</span>` : ""}</span>
      <time>${new Date(e.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>
      <span class="activity-acts">${e.ids.length && d.canGo(e.ids) ? `<button type="button" class="layer-btn" data-go="${e.n}" data-command="select.items" aria-label="Go there" title="Go there: select it on the canvas">${ICONS.locate}</button>` : ""}${e.repeatable ? `<button type="button" class="layer-btn" data-again="${e.n}" data-command="${esc(e.id)}" aria-label="Run again" title="Run again">${ICONS.repeat}</button>` : ""}</span>
    </li>`;
  };
  const bodyHtml = (): string => {
    const all = entries();
    const choosable = all.filter((e) => e.repeatable);
    const n = choosable.filter((e) => picked.has(e.n)).length;
    const state = d.agentState();
    const allOn = n > 0 && n === choosable.length;
    return `${tabNow() === "agents" ? `<p class="layers-note">${state === "connected" ? "An AI agent is connected." : "No AI agent is connected now."}</p>` : ""}
      <div class="agent-log-bar activity-bar">
        <label class="activity-all" data-view-state><input type="checkbox" data-all${allOn ? " checked" : ""}${choosable.length ? "" : " disabled"} aria-label="${allOn ? "Choose none" : "Choose all"}"> ${n ? `${plural(n, "action")} chosen` : "Choose"}</label>
        ${n ? `<button type="button" class="set-done" data-run data-command="macro.run">Run again</button><button type="button" class="set-done" data-save data-command="macro.set">Save as a macro…</button>` : ""}
        <span class="activity-tools">
          <button type="button" class="layer-btn" data-macros data-command="macro.manage" aria-label="Macros" title="Macros: run, edit or save lists of commands">${ICONS.play}</button>
          <button type="button" class="layer-btn" data-clear data-command="activity.clear"${all.length ? "" : " disabled"} aria-label="Clear…" title="Clear the list…">${ICONS.trash2}</button>
        </span>
      </div>
      ${all.length ? `<ul class="agent-log activity-list">${all.slice().reverse().map(row).join("")}</ul>` : `<p class="layers-empty">${tabNow() === "agents" ? "Nothing done by AI agents yet." : "Nothing done yet. What you do shows here."}</p>`}`;
  };
  const tabsHtml = (): string =>
    d.agentsOn() ? `<div class="seg activity-tabs" role="tablist" aria-label="Whose actions" data-view-state>${tabHtml("you", "Your actions", tabNow() === "you", "You")}${tabHtml("agents", "AI agents' actions", tabNow() === "agents", "AI agents")}</div>` : "";
  let win: TopWindow | null = null;
  const refresh = (): void => {
    if (!win?.open) return;
    const sub = win.el.querySelector<HTMLElement>("[data-activity-tabs]");
    if (sub) redraw(sub, tabsHtml());
    redraw(win.body, bodyHtml());
  };
  commands.onActivity(refresh);
  const make = (): TopWindow => {
    const w = topWindow(d.dock, { id: "activity", title: "Activity", className: "activity-panel", testid: "activity", closeCommand: "activity.close", width: 520, height: 460, parts: { sub: `<div data-activity-tabs></div>`, body: "" } });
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
      if (t.checked) picked.add(Number(n));
      else picked.delete(Number(n));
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
            { value: "older", label: "Older than an hour", help: "Keeps the last 60 minutes" },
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
