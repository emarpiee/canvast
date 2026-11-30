// What was done (ADR 0205): every action, from the registry's activity, in two tabs: yours (and your macros') and the AI agents', each
// agent's row naming which agent did it. Each row: its time, its state in a word (DONE, FAILED, REFUSED, UNKNOWN) in the colours of the
// menus' actions, what was done in its kind's colour, why under it; Go there, Run again; rows chosen to run again or keep as a macro.
import type { ActivityEntry } from "../commands/registry";
import { clearWhich, commands, pressCommand } from "../commands/registry";
import { plural } from "../doc/plural";
import { chooseDialog, listDialog } from "./confirm";
import { esc } from "./format";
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
  /** Whether an agent is connected now (the agents' tab says so). */
  agentState(): "connected" | "waiting" | "off";
  /** Show what an action made or changed (select it on the canvas); false when none of it is there. */
  goTo(ids: readonly string[]): boolean;
  /** Whether any of these is there to show. */
  canGo(ids: readonly string[]): boolean;
  /** How long the list keeps an action (Settings > AI agents > Activity keeps), in ms; null: until the app closes. */
  keepFor(): number | null;
}

export function mountActivity(d: ActivityDeps): void {
  let tab: ActivityTab = "you";
  const picked = new Set<number>(); // (by the entries' numbers: they never move)
  let list: { refresh(): void } | null = null;
  commands.onActivity(() => list?.refresh());
  const entries = (): ActivityEntry[] => commands.activity.filter((e) => (tab === "agents") === isAgents(e));
  const row = (e: ActivityEntry): string => {
    const state = stateOf(e);
    const tone = toneOf({ label: e.title });
    return `<li class="agent-row${picked.has(e.n) ? " is-picked" : ""}">
      <input type="checkbox" data-pick="${e.n}"${picked.has(e.n) ? " checked" : ""}${e.repeatable ? "" : " disabled"} aria-label="Choose: ${esc(e.title)}">
      <time>${new Date(e.at).toLocaleTimeString()}</time>
      <span class="agent-state" data-state="${state.toLowerCase()}">${state}</span>
      <span class="agent-log-what"><span class="agent-log-title"${tone ? ` data-tone="${tone}"` : ""}>${esc(e.title)}</span><span class="agent-log-why">${esc(whoOf(e))}${e.error ? ` · ${esc(e.error)}` : ""}</span></span>
      ${e.ids.length && d.canGo(e.ids) ? `<button type="button" class="set-done" data-go="${e.n}" data-command="select.items">Go there</button>` : ""}
      ${e.repeatable ? `<button type="button" class="set-done" data-again="${e.n}" data-command="${esc(e.id)}">Run again</button>` : ""}
    </li>`;
  };
  const open = (): void => {
    list = listDialog({
      title: "Activity",
      testid: "activity-dialog",
      lines: [],
      body: () => {
        const all = entries();
        const choosable = all.filter((e) => e.repeatable);
        const n = choosable.filter((e) => picked.has(e.n)).length;
        const state = d.agentState();
        return `<div class="seg activity-tabs" role="tablist" aria-label="Whose actions" data-view-state>${tabHtml("you", "Your actions", tab === "you", "You")}${tabHtml("agents", "AI agents' actions", tab === "agents", "AI agents")}</div>
          ${tab === "agents" ? `<p class="agent-log-why">${state === "connected" ? "An AI agent is connected. Turn it off in Settings > AI agents." : state === "waiting" ? "No AI agent is connected now." : "AI agents are off (Settings > AI agents)."}</p>` : ""}
          <div class="confirm-actions agent-log-bar">
            <button type="button" class="set-done" data-all data-view-state${choosable.length ? "" : " disabled"}>${n && n === choosable.length ? "Choose none" : "Choose all"}</button>
            <button type="button" class="set-done" data-save data-command="macro.set"${n ? "" : " disabled"}>${n ? `Save ${plural(n, "action")} as a macro…` : "Save as a macro…"}</button>
            <button type="button" class="set-done" data-run data-command="macro.run"${n ? "" : " disabled"}>Run again</button>
            <button type="button" class="set-done" data-clear data-command="activity.clear"${all.length ? "" : " disabled"}>Clear…</button>
            <button type="button" class="set-done" data-macros data-command="macro.manage">Macros</button>
          </div>
          <ul class="confirm-list agent-log">${all.slice().reverse().map(row).join("") || "<li>Nothing yet.</li>"}</ul>`;
      },
      onChange: (t, refresh) => {
        const n = t.dataset?.["pick"];
        if (n === undefined) return;
        if (t.checked) picked.add(Number(n));
        else picked.delete(Number(n));
        refresh();
      },
      onClick: (t, refresh, close) => {
        const tabEl = t.closest<HTMLElement>("[data-tab]");
        if (tabEl) return void ((tab = tabEl.dataset["tab"] as ActivityTab), picked.clear(), refresh());
        if (t.closest("[data-all]")) {
          const choosable = entries().filter((e) => e.repeatable);
          if (choosable.every((e) => picked.has(e.n))) picked.clear();
          else choosable.forEach((e) => picked.add(e.n));
          return refresh();
        }
        // (the rows chosen, oldest first, as steps; one of a command no longer there is left out)
        const chosen = () => entries().filter((e) => picked.has(e.n) && e.repeatable && commands.get(e.id)).map((e) => (e.options ? { id: e.id, options: e.options } : { id: e.id }));
        if (t.closest("[data-save]")) return void saveStepsAsMacro(chosen(), tab === "agents" ? "What AI agents did" : "What was done").then(() => (picked.clear(), refresh()));
        if (t.closest("[data-run]")) return void commands.batch(chosen(), { caller: "ui" });
        if (t.closest("[data-macros]")) return void (close(), pressCommand("macro.manage"));
        if (t.closest("[data-clear]"))
          return void chooseDialog({
            title: `Clear ${tab === "agents" ? "the AI agents' actions" : "your actions"}`,
            lines: ["Only this list is cleared: what was done stays done, and macros are kept."],
            choices: [
              { value: "all", label: "All of them", help: "Every action in this tab" },
              { value: "recent", label: "The last hour", help: "What was done in the last 60 minutes" },
              { value: "older", label: "Older than an hour", help: "Keeps the last 60 minutes" },
            ],
            confirmLabel: "Clear",
          }).then((which) => void (which && pressCommand("activity.clear", { whose: tab, which, minutes: 60 })));
        const again = commands.activity.find((e) => String(e.n) === t.closest<HTMLElement>("[data-again]")?.dataset["again"]);
        if (again) return void commands.execute(again.id, again.options ?? {}, { caller: "ui" });
        const go = commands.activity.find((e) => String(e.n) === t.closest<HTMLElement>("[data-go]")?.dataset["go"]);
        if (go && d.goTo(go.ids)) close();
      },
    });
  };
  // (Activity keeps: older actions go by themselves, a minute at a time)
  window.setInterval(() => {
    const ms = d.keepFor();
    if (ms !== null) commands.clearActivity((e) => Date.now() - e.at > ms);
  }, 60_000);
  commands.setProvider("activity", () => [
    { id: "activity.clear", group: "Activity", kind: "activity", title: "Clear the activity", hint: "All of it, the last minutes, or older", risk: "edit", record: false, why: () => (commands.activity.length ? null : "The activity is empty."),
      options: [{ name: "whose", type: "choice", doc: "all (default), you or agents", choices: ["all", "you", "agents"] }, { name: "which", type: "choice", doc: "all (default), recent (the last minutes) or older (than that)", choices: ["all", "recent", "older"] }, { name: "minutes", type: "number", doc: "for recent and older (default 60)", min: 1, max: 525600 }],
      exec: (o) => {
        const n = commands.clearActivity((e) => clearWhich(e, (o["whose"] as "all" | "you" | "agents" | undefined) ?? "all", (o["which"] as "all" | "recent" | "older" | undefined) ?? "all", Number(o["minutes"] ?? 60)));
        picked.clear();
        return { ok: true, note: n ? `${plural(n, "action")} cleared from the activity.` : "Nothing to clear." };
      } },
    { id: "activity.show", group: "Activity", kind: "activity", title: "Activity", hint: "What you and AI agents did", risk: "read", words: "history log what was done agents",
      options: [{ name: "tab", type: "choice", doc: "whose: you (default) or agents", choices: ["you", "agents"] }],
      exec: (o) => {
        tab = (o["tab"] as ActivityTab | undefined) ?? "you";
        picked.clear();
        open();
      } },
  ]);
}
