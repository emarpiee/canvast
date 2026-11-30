import type { CommandRegistry } from "../commands/registry";
import { MAX_BATCH, pressCommand } from "../commands/registry";
import type { ScreenPoint } from "../core/camera";
import type { DocumentStore } from "../doc/document-store";
import { plural } from "../doc/plural";
import type { SettingsStore } from "../settings/settings";
import { desktopBridge } from "../storage/desktop-bridge";
import { confirmDialog, listDialog } from "../ui/confirm";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { saveStepsAsMacro } from "../ui/macro-panel";
import { toneOf } from "../ui/more-menu";
import { controlOf, showAgentPointer } from "../ui/agent-pointer";
import type { Touched } from "./agent-link";
import { mountAgentLink } from "./agent-link";
import type { EditorState } from "./editor-state";
import type { ViewState } from "./view-state";

/**
 * The link to AI agents as the person sees it (ADR 0205): the confirm dialog of a risky run, the agent's chip and pointer, what it did
 * (the activity list), and the link itself (`mountAgentLink`), with the code the canvast tools keep on this computer (desktop).
 */
export interface AgentPresenceDeps {
  registry: CommandRegistry;
  settings: SettingsStore;
  /** The main view's canvas: what an agent's run touched, and where its pointer goes. */
  doc: DocumentStore;
  editor: EditorState;
  view: ViewState;
  appView(): string;
  setView(v: "canvas"): void;
  agentPointerAt(): ScreenPoint | null;
}

export function mountAgentPresence(d: AgentPresenceDeps): { watchItems: () => () => Touched; agentRan(method: string, params: unknown, result: unknown): void; showAgentChip(connected: boolean): void } {
  const { registry, settings, doc, editor, view } = d;
  // An outside caller's risky run asks the person here (ADR 0205); only the person answers. The link to AI agents opens while it is on.
  registry.setConfirmer((c, options) => confirmDialog({
    title: `An AI agent wants to: ${c.title}`,
    lines: [c.hint ?? "", ...(Object.keys(options).length ? [`With: ${JSON.stringify(options).slice(0, 300)}`] : []), "Allow it only if you asked the agent for this."],
    confirmLabel: "Allow",
    danger: true,
  }));
  // The desktop app pairs by itself: the canvast tools on this computer keep their code where the app can read it (desktop/tools-home.ts).
  let toolsCode = "";
  const readToolsCode = (): void => void desktopBridge()?.agentCode?.().then((c) => {
    if (c && c !== toolsCode) {
      toolsCode = c;
      agentLink.sync();
    }
  });
  // What an agent's run did to the items (told in its answer, and where its pointer goes): from the steps the canvas stored meanwhile.
  const watchItems = (): (() => Touched) => {
    // (told from the ids there were when it started: a step another part stores in between never makes a new item look changed)
    const was = new Set([...doc.all()].map((o) => o.id));
    const touched = new Set<string>();
    const off = doc.subscribe((source, ids) => void (source !== "load" && ids && ids.forEach((id) => touched.add(id))));
    return () => {
      off();
      const t = [...touched];
      return { made: t.filter((id) => !was.has(id) && doc.get(id)), changed: t.filter((id) => was.has(id) && doc.get(id)), removed: t.filter((id) => was.has(id) && !doc.get(id)) };
    };
  };
  /** What agents did, newest last (Settings never grows with it: the AI agent button opens it in a list). */
  /** What the agent did, oldest first: one row a call, with its steps (to run again or keep as a macro). */
  const agentLog: Array<{ at: number; title: string; ok: boolean; error?: string; ids: string[]; steps: Array<{ id: string; options?: Record<string, unknown> }> }> = [];
  let agentLoop = 0;
  /** Its pointer moves to what it touched, or to the selection; the info bar says what it did. */
  const agentRan = (method: string, params: unknown, result: unknown): void => {
    const p = (params ?? {}) as { id?: unknown; options?: Record<string, unknown>; steps?: Array<{ id?: unknown; options?: Record<string, unknown> }> };
    const r = (result ?? {}) as { ok?: boolean; error?: string; made?: string[]; changed?: string[]; results?: Array<{ ok: boolean; error?: string; step?: number }> };
    const title = (id: unknown): string => registry.get(String(id))?.title ?? String(id);
    const ids = [...(r.made ?? []), ...(r.changed ?? [])];
    // (a batch's answer lists every step, or by default only those that failed or read something, each by its number)
    const said = new Map((r.results ?? []).map((x, i) => [x.step ?? i, x]));
    const stop = (p as { stopOnError?: unknown }).stopOnError === false ? undefined : [...said].find(([, x]) => x.ok === false)?.[0];
    const done = method === "batch" ? (p.steps ?? []).slice(0, stop === undefined ? MAX_BATCH : stop + 1).map((st, i) => ({ title: title(st.id), res: said.get(i) ?? { ok: true } })) : [];
    const steps = method === "run" ? [{ title: title(p.id), res: r }] : done.length ? done : [{ title: method === "batch" ? "Several commands" : "Read the list of commands", res: r.ok === false ? r : { ok: true } }];
    if (method === "list") return;
    // (one row a call: a batch's steps are counted by kind, so a long batch is one line)
    const counts = new Map<string, number>();
    for (const st of steps) counts.set(st.title, (counts.get(st.title) ?? 0) + 1);
    const failed = steps.find((st) => st.res.ok === false);
    const asSteps = (method === "run" ? [{ id: p.id, options: p.options }] : (p.steps ?? []).slice(0, done.length || MAX_BATCH)).map((st) => ({ id: String(st.id), ...(st.options && Object.keys(st.options).length ? { options: st.options } : {}) }));
    agentLog.push({ at: Date.now(), title: [...counts].map(([t, n]) => (n > 1 ? `${t} ×${n}` : t)).join(" · "), ok: r.ok !== false && !failed, ...((failed?.res.error ?? r.error) ? { error: failed?.res.error ?? r.error } : {}), ids, steps: asSteps });
    if (agentLog.length > 500) (agentLog.splice(0, agentLog.length - 500), picked.clear()); // (the rows chosen are by place: they move)
    agentList?.refresh();
    const last = steps[steps.length - 1];
    const words = steps.length > 1 ? `${last?.title ?? ""} (${plural(steps.length, "step")})` : (last?.title ?? "");
    editor.message = r.ok === false ? `AI agent: ${words}: ${r.error ?? last?.res.error ?? "not done"}` : `AI agent: ${words}`;
    // (its pointer on the interface: to the control of each command it ran that is on the screen, a batch's one after another; what it made
    // or changed on the canvas, the canvas's own pointer shows)
    const ran = (method === "run" ? [String(p.id)] : (p.steps ?? []).slice(0, done.length || MAX_BATCH).map((st) => String(st.id))).map((id) => ({ id, title: title(id) }));
    const onScreen = ran.map((x) => ({ ...x, el: controlOf(x.id) })).filter((x) => x.el).slice(-12);
    if (!ids.length || d.appView() !== "canvas")
      onScreen.forEach((x, i) => void window.setTimeout(() => x.el!.isConnected && showAgentPointer(x.el!, x.title, !!view.glideMs), i * 600));
    const at = performance.now();
    const shown = ids.length ? ids : d.appView() === "canvas" ? [...editor.selection] : [];
    editor.agentMark = { ids: shown, title: words, at, until: at + 4000, from: view.glideMs ? d.agentPointerAt() : null }; // (reduced motion: it jumps)
    const loop = ++agentLoop;
    // (frames only while the pointer glides and fades: one frame between)
    const frames = (): void => {
      const m = editor.agentMark;
      if (loop !== agentLoop || !m) return;
      const now = performance.now();
      if (now >= m.until) return void ((editor.agentMark = null), editor.redraw());
      editor.redraw();
      if (now < m.at + 350 || now > m.until - 600 || m.off) requestAnimationFrame(frames);
      else setTimeout(frames, m.until - 600 - now);
    };
    frames();
    editor.changed();
  };
  let agentList: { refresh(): void } | null = null;
  /** The rows chosen in the list (by their place in the log). */
  const picked = new Set<number>();
  /** A row's state, in one word: done, failed, refused (the person did not allow it, or it is the person's only), unknown (no such command). */
  const stateOf = (e: { ok: boolean; error?: string }): "DONE" | "FAILED" | "REFUSED" | "UNKNOWN" =>
    e.ok ? "DONE" : /^There is no command/.test(e.error ?? "") ? "UNKNOWN" : /did not allow|can only be done by the person|may only read|only be changed by the person/.test(e.error ?? "") ? "REFUSED" : "FAILED";
  const agentChip = document.querySelector<HTMLButtonElement>('[data-testid="agent-chip"]');
  const showAgentChip = (connected: boolean): void => {
    if (!agentChip) return;
    agentChip.hidden = !settings.get("agents.on");
    agentChip.dataset["state"] = connected ? "connected" : "waiting";
    const words = connected ? "AI agent: connected. What it did" : "AI agent: waiting for one. What it did";
    agentChip.setAttribute("aria-label", words);
    agentChip.title = words;
  };
  agentChip?.addEventListener("click", () => void pressCommand("agents.activity"));
  registry.setProvider("agents", () => [{
    id: "agents.activity", group: "AI agents", kind: "settings", title: "What the AI agent did", hint: "Its last actions, newest first", icon: ICONS.tabAgents, risk: "read",
    why: () => null,
    exec: () => {
      agentList = listDialog({
        title: "What the AI agent did",
        testid: "agent-activity-dialog",
        lines: [agentChip?.dataset["state"] === "connected" ? "An AI agent is connected. Turn it off in Settings > AI agents." : "No AI agent is connected now (Settings > AI agents)."], // (as the button shows it)
        body: () => {
          const rows = agentLog.map((e, i) => ({ e, i })).reverse().map(({ e, i }) => {
            const state = stateOf(e);
            const tone = toneOf({ label: e.title });
            const go = e.ids.length && e.ids.some((id) => doc.get(id));
            return `<li class="agent-row${picked.has(i) ? " is-picked" : ""}" data-agent-row="${i}">
              <input type="checkbox" data-agent-pick="${i}"${picked.has(i) ? " checked" : ""} aria-label="Choose: ${esc(e.title)}">
              <time>${new Date(e.at).toLocaleTimeString()}</time>
              <span class="agent-state" data-state="${state.toLowerCase()}">${state}</span>
              <span class="agent-log-what"><span class="agent-log-title"${tone ? ` data-tone="${tone}"` : ""}>${esc(e.title)}</span>${e.error ? `<span class="agent-log-why">${esc(e.error)}</span>` : ""}</span>
              ${go ? `<button type="button" class="set-done" data-agent-go="${i}" data-command="select.items">Go there</button>` : ""}
              <button type="button" class="set-done" data-agent-again="${i}" data-command="${esc(e.steps[0]?.id ?? "")}">Run again</button>
            </li>`;
          });
          const n = picked.size;
          return `<div class="confirm-actions agent-log-bar">
              <button type="button" class="set-done" data-agent-all>${n === agentLog.length && n ? "Choose none" : "Choose all"}</button>
              <button type="button" class="set-done" data-agent-save data-command="macro.set"${n ? "" : " disabled"}>${n ? `Save ${plural(n, "action")} as a macro…` : "Save as a macro…"}</button>
              <button type="button" class="set-done" data-agent-run data-command="macro.run"${n ? "" : " disabled"}>Run again</button>
              <button type="button" class="set-done" data-agent-macros data-command="macro.manage">Macros</button>
            </div><ul class="confirm-list agent-log">${rows.join("") || "<li>Nothing yet.</li>"}</ul>`;
        },
        onChange: (t, refresh) => {
          const i = t.dataset?.["agentPick"];
          if (i === undefined) return;
          if (t.checked) picked.add(Number(i));
          else picked.delete(Number(i));
          refresh();
        },
        onClick: (t, refresh, close) => {
          if (t.closest("[data-agent-all]")) {
            if (picked.size === agentLog.length) picked.clear();
            else agentLog.forEach((_e, i) => picked.add(i));
            return refresh();
          }
          // (the rows chosen, oldest first, as steps: those of a command that is no longer there are left out)
          const chosen = (): Array<{ id: string; options?: Record<string, unknown> }> => [...picked].sort((a, b) => a - b).flatMap((i) => agentLog[i]?.steps ?? []).filter((st) => registry.get(st.id));
          if (t.closest("[data-agent-save]")) return void saveStepsAsMacro(chosen(), "What the AI agent did").then(() => (picked.clear(), refresh()));
          if (t.closest("[data-agent-run]")) return void registry.batch(chosen(), { caller: "ui" }).then(refresh);
          if (t.closest("[data-agent-macros]")) return void (close(), pressCommand("macro.manage"));
          const again = t.closest<HTMLElement>("[data-agent-again]")?.dataset["agentAgain"];
          if (again !== undefined) return void registry.batch((agentLog[Number(again)]?.steps ?? []).filter((st) => registry.get(st.id)), { caller: "ui" }).then(refresh);
          const i = t.closest<HTMLElement>("[data-agent-go]")?.dataset["agentGo"];
          const e = i === undefined ? undefined : agentLog[Number(i)];
          if (!e) return;
          close();
          d.setView("canvas");
          void pressCommand("select.items", { ids: e.ids.filter((id) => doc.get(id)) });
          void pressCommand("view.fitSelection");
        },
      });
      return { ok: true };
    },
  }]);
  const agentLink = mountAgentLink({
    registry,
    on: () => settings.get("agents.on"),
    code: () => settings.get("agents.code") || toolsCode, // (typed, or the desktop app's: the code the canvast tools made on this computer)
    readOnly: () => settings.get("agents.readOnly"),
    say: (text) => { editor.message = text; editor.changed(); },
    changed: showAgentChip,
    watch: watchItems,
    ran: agentRan,
  });
  showAgentChip(false);
  settings.subscribe(() => {
    if (settings.get("agents.on")) readToolsCode(); // (the tools may have made their code since)
    agentLink.sync();
    showAgentChip(agentLink.connected);
  });
  if (settings.get("agents.on")) readToolsCode();
  return { watchItems, agentRan, showAgentChip };
}
