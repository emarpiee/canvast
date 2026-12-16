import type { CommandRegistry } from "../commands/registry";
import { type Answer, MAX_BATCH, pressCommand } from "../commands/registry";
import type { ScreenPoint } from "../core/camera";
import type { DocumentStore } from "../doc/document-store";
import { plural } from "../doc/plural";
import type { SettingsStore } from "../settings/settings";
import { desktopBridge } from "../storage/desktop-bridge";
import { confirmDialog } from "../ui/confirm";
import { ICONS } from "../ui/icons";
import { systemNotify } from "../ui/system-notify";
import { commands } from "../commands/registry";
import { controlOf, showAgentPointer } from "../ui/agent-pointer";
import type { Command, RunContext } from "../commands/types";
import type { AgentCanvases, AgentPlace, AskPerson } from "./agent-canvases";
import { onStage } from "../canvas/focus";
import { type AgentSession, type AgentSessions, agentSaid } from "./agent-sessions";
import { type MenuItem, openMoreMenu } from "../ui/more-menu";
import { type Job, batchLater, type GroupsOf, type Touched, answer, mountAgentLink, short } from "./agent-link";
import type { EditorState } from "./editor-state";
import type { ViewState } from "./view-state";

/** How long an agent's run waits for the person's answer before it is told there is none yet (its own program gives up after a minute or two). */
const ASK_MS = 40_000;
const ANSWER_KEPT_MS = 600_000;

/**
 * The link to AI agents as the person sees it (ADR 0205): the confirm dialog of a risky run, the agent's chip and pointer, what it did
 * (the activity list), and the link itself (`mountAgentLink`), with the code the canvast tools keep on this computer (desktop).
 */
export interface AgentPresenceDeps {
  registry: CommandRegistry;
  /** The agents at work, and the canvas each works on. */
  sessions: AgentSessions;
  canvases(ask: AskPerson): AgentCanvases;
  settings: SettingsStore;
  /** The main view's canvas: what an agent's run touched, and where its pointer goes. */
  doc: DocumentStore;
  editor: EditorState;
  view: ViewState;
  appView(): string;
  setView(v: "canvas"): void;
  agentPointerAt(): ScreenPoint | null;
  /** The canvas open in the main view. */
  openCanvas(): string | null;
}

export function mountAgentPresence(d: AgentPresenceDeps): { agentCall(method: string, params: unknown, readOnly: boolean): Promise<unknown>; showAgentChip(connected: boolean): void; agentState(): "connected" | "waiting" | "off" } {
  const { registry, settings, doc, editor, view } = d;
  // An outside caller's risky run asks the person here (ADR 0205); only the person answers. The link to AI agents opens while it is on.
  // Run by the canvast tools with no window (B29): linked at once with their code, and nothing asks (no one is there): what would ask the
  // person runs only when the tools were told to allow it.
  let headless: { code: string; allow: boolean } | null = null;
  /** A question to the person, who may be in another window: the system tells them. An agent that has waited `ASK_MS` is told they have not answered. */
  const ask = (agent: string, what: string, dialog: Parameters<typeof confirmDialog>[0]): Promise<boolean> => {
    if (!document.hasFocus()) void systemNotify(`${agent || "An AI agent"} is waiting for you`, `It asks: ${what}. Answer in canvast.`, true);
    return confirmDialog(dialog);
  };
  const soon = (answer: Promise<boolean>): Promise<Answer> => Promise.race([answer, new Promise<Answer>((r) => setTimeout(() => r("waiting"), ASK_MS))]);
  // (a risky run asked for and not answered in time: the same run again finds its question, or the answer given meanwhile, once)
  const asked = new Map<string, Promise<boolean>>();
  /** The one way an agent's question is asked: once while it waits, its answer kept a while for an agent that comes back for it. */
  const put = async (key: string, agent: string, what: string, dialog: Parameters<typeof confirmDialog>[0]): Promise<Answer> => {
    let said = asked.get(key);
    if (!said) asked.set(key, (said = ask(agent, what, dialog)));
    const answer = await soon(said);
    if (answer !== "waiting") asked.delete(key);
    else void said.then(() => setTimeout(() => asked.delete(key), ANSWER_KEPT_MS)); // (an agent that never comes back for it: asked again later)
    return answer;
  };
  const canvases = d.canvases(async (s, what, lines) => {
    if (headless) return headless.allow || "this canvast runs with no one to ask.";
    const said = await put(`${s.id}|${what}`, s.name, what, { title: `Let ${s.name} ${what}?`, lines, confirmLabel: "Allow", danger: false });
    return said === true || (said === "waiting" ? `${s.name} waits for the person to allow it: run the same again to take their answer.` : "the person did not allow it.");
  });
  registry.setConfirmer(async (c, options, _caller, agent) => {
    if (headless) return headless.allow;
    if (c.undoable) return true;
    const on = d.sessions.list().find((x) => x.name === agent)?.canvas, where = on ? canvases.named(on)?.name : undefined;
    return put(JSON.stringify([agent, c.id, options]), agent, c.title, {
      title: `${agent || "An AI agent"} wants to: ${c.title}`,
      lines: [...(where ? [`It works on “${where}”.`] : []), c.hint ?? "", ...(Object.keys(options).length ? [`With: ${JSON.stringify(options).slice(0, 300)}`] : []), "Allow it only if you asked the agent for this."],
      confirmLabel: "Allow",
      danger: true,
    });
  });
  // The person's files (their names too) are theirs to give: each agent asks once, and the answer, yes or no, holds until the link closes.
  const filesAllowed = new Map<string, Promise<boolean>>();
  registry.setFileAsker((c, agent) => {
    if (headless) return Promise.resolve(headless.allow);
    let said = filesAllowed.get(agent);
    if (!said) filesAllowed.set(agent, (said = ask(agent, "to use your files", {
      title: `Let ${agent || "an AI agent"} use your files?`,
      lines: [`It wants to: ${c.title}.`, "If you allow it, it can see the names of your files, read them and put them on a canvas.", "It asks only once: your answer holds until the agent disconnects."],
      confirmLabel: "Allow",
      danger: false,
    })));
    return soon(said);
  });
  // The desktop app pairs by itself: the canvast tools on this computer keep their code where the app can read it (desktop/tools-home.ts).
  let toolsCode = "";
  const readToolsCode = (): void => void desktopBridge()?.agentCode?.().then((c) => {
    if (c && c !== toolsCode) {
      toolsCode = c;
      agentLink.sync();
    }
  });
  // What an agent's run did to the items (told in its answer, and where its pointer goes): from the steps the canvas stored meanwhile.
  const watchItems = (doc: DocumentStore, view: ViewState): (() => Touched) => {
    // (told from the ids there were when it started: a step another part stores in between never makes a new item look changed)
    const was = new Set([...doc.all()].map((o) => o.id));
    const touched = new Set<string>();
    const off = doc.subscribe((source, ids) => void (source !== "load" && ids && ids.forEach((id) => touched.add(id))));
    // (a view command is there when it answers, not on its way: what comes next is placed by the view)
    const glide = view.glideMs;
    view.glideMs = 0;
    return () => {
      off();
      view.glideMs = glide;
      const t = [...touched];
      return { made: [...doc.all()].filter((o) => !was.has(o.id)).map((o) => o.id), changed: t.filter((id) => was.has(id) && doc.get(id)), removed: t.filter((id) => was.has(id) && !doc.get(id)) };
    };
  };
  /** What agents did, newest last (Settings never grows with it: the AI agent button opens it in a list). */
  let agentLoop = 0;
  /** Its pointer moves to what it touched, or to the selection; the info bar says what it did. */
  const agentRan = (method: string, params: unknown, result: unknown, elsewhere = "", who = "AI agent"): void => {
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
    const last = steps[steps.length - 1];
    const words = steps.length > 1 ? `${last?.title ?? ""} (${plural(steps.length, "step")})` : (last?.title ?? "");
    editor.message = r.ok === false ? `${who}${elsewhere}: ${words}: ${r.error ?? last?.res.error ?? "not done"}` : `${who}${elsewhere}: ${words}`;
    // (its pointer on the interface: to the control of each command it ran that is on the screen, a batch's one after another; what it made
    // or changed on the canvas, the canvas's own pointer shows)
    const ran = (method === "run" ? [String(p.id)] : (p.steps ?? []).slice(0, done.length || MAX_BATCH).map((st) => String(st.id))).map((id) => ({ id, title: title(id) }));
    const onScreen = ran.map((x) => ({ ...x, el: controlOf(x.id) })).filter((x) => x.el).slice(-12);
    if (elsewhere) return editor.changed(); // (nothing of it is on the screen)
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
  const agentChip = document.querySelector<HTMLButtonElement>('[data-testid="agent-chip"]');
  const where = (s: AgentSession): string | null => (s.canvas ? (canvases.named(s.canvas)?.name ?? null) : null);
  let linked = false;
  const showAgentChip = (connected: boolean): void => {
    linked = connected;
    if (!agentChip) return;
    const there = d.sessions.list(), busy = there.filter((s) => s.running > 0 || Date.now() - s.seen < 8000), one = busy[0];
    agentChip.hidden = !settings.get("agents.on");
    agentChip.dataset["state"] = !connected ? "waiting" : there.some((s) => s.state !== "on") ? "held" : one ? "working" : "connected";
    const words = connected && one ? `${busy.length > 1 ? plural(busy.length, "AI agent") : one.name}: ${agentSaid(one, where(one))}` : connected ? "AI agent: connected" : "AI agent: waiting for one";
    if (agentChip.title === words) return;
    agentChip.setAttribute("aria-label", words);
    agentChip.title = words;
  };
  let chipTimer: ReturnType<typeof setTimeout> | undefined;
  d.sessions.subscribe(() => {
    showAgentChip(linked);
    clearTimeout(chipTimer);
    chipTimer = setTimeout(() => showAgentChip(linked), 8500); // (no longer at work: its sign goes)
  });
  /** The agents at work, what each does and where, and what the person can do about it. */
  const agentRows = (): MenuItem[] => {
    const there = d.sessions.list(), rows: MenuItem[] = [];
    for (const s of there) {
      const on = where(s), o = { agent: s.id };
      rows.push({ label: s.name, hint: agentSaid(s, on), icon: `<span class="agent-dot" style="--agent:var(--agent-${s.colour})">${ICONS.tabAgents}</span>`, sep: rows.length > 0, disabled: !s.canvas, command: "agents.show", run: () => void pressCommand("agents.show", o) });
      rows.push(s.state === "on" ? { label: "Pause", hint: "It waits where it is", icon: ICONS.pause, command: "agents.pause", run: () => void pressCommand("agents.pause", o) } : { label: "Go on", hint: "Let it work again", icon: ICONS.play, command: "agents.resume", run: () => void pressCommand("agents.resume", o) });
      if (s.state !== "stopped") rows.push({ label: "Stop", hint: "Nothing more from it", icon: ICONS.x, command: "agents.stop", run: () => void pressCommand("agents.stop", o) });
      rows.push({ label: "Undo its work", hint: "All it did on that canvas", icon: ICONS.undo, disabled: !s.canvas, command: "agents.undoWork", run: () => void pressCommand("agents.undoWork", o) });
    }
    if (there.length > 1) rows.push({ label: "Stop all", hint: "Every agent", icon: ICONS.x, sep: true, command: "agents.stop", run: () => void pressCommand("agents.stop") });
    rows.push({ label: "What they did", hint: "Newest first, in Activity", icon: ICONS.history, sep: rows.length > 0, command: "agents.activity", run: () => void pressCommand("agents.activity") });
    return rows;
  };
  agentChip?.addEventListener("click", () => (d.sessions.list().length ? openMoreMenu(agentChip, agentRows(), "AI agents") : void pressCommand("agents.activity"))); // commands: agents.activity, or its menu's rows
  // What the agents did is a tab of the one Activity list (ui/activity-panel.ts, made by the app): the chip opens Activity.
  registry.setProvider("agents", () => [{
    id: "agents.activity", group: "AI agents", kind: "settings", title: "AI agent activity", hint: "Its last actions, newest first", icon: ICONS.tabAgents, risk: "read",
    why: () => null,
    exec: () => commands.execute("activity.show", {}, { caller: "ui" }), // (Activity opens on your actions; its AI agents' tab is beside)
  }, ...([
    ["show", "Show its canvas", "Open the canvas it works on", async (s: AgentSession) => void (s.canvas && (await commands.execute("canvas.openId", { id: s.canvas }, { caller: "ui" })), d.setView("canvas"))],
    ["pause", "Pause an agent", "It waits where it is", (s: AgentSession) => d.sessions.set(s.id, "paused")],
    ["resume", "Let it go on", "After a pause or a stop", (s: AgentSession) => d.sessions.set(s.id, "on")],
    ["stop", "Stop an agent", "Nothing more from it until you let it", (s: AgentSession) => d.sessions.set(s.id, "stopped")],
    ["undoWork", "Undo its work", "All it did on its canvas; yours stays", async (s: AgentSession) => { const n = await canvases.undoWork(s); editor.message = n ? `Undone: ${plural(n, "step")} of ${s.name}.` : `Nothing of ${s.name} to undo there.`; editor.changed(); }],
  ] as const).map(([id, title, hint, go]): Command => ({
    id: `agents.${id}`, group: "AI agents", kind: "settings", title, hint, icon: ICONS.tabAgents, risk: "refused",
    why: () => (d.sessions.list().length ? null : "No AI agent is connected."),
    options: [{ name: "agent", type: "id", doc: "which one (default: all of them)" }],
    exec: async (o) => {
      const of = d.sessions.list().filter((s) => o["agent"] === undefined || s.id === o["agent"]);
      if (!of.length) return { ok: false, error: "That agent has left." };
      for (const s of of) await go(s);
      return { ok: true };
    },
  }))]);
  /** The outermost groups of these items of `doc`, and those in none. */
  const groupsIn = (doc: DocumentStore) => (ids: readonly string[]): ReturnType<NonNullable<GroupsOf>> => {
    const groups = new Map<string, { id: string; name: string; items: number }>(), loose: string[] = [];
    for (const id of ids) {
      const o = doc.get(id), g = o?.groups?.[0];
      if (!g) loose.push(id);
      else groups.set(g, { id: g, name: o.groupNames?.[g] ?? "Group", items: (groups.get(g)?.items ?? 0) + 1 });
    }
    return { groups: [...groups.values()], loose };
  };
  const lastStep = (doc: DocumentStore) => doc.lastTransaction;
  const agentCall = async (method: string, params: unknown, readOnly: boolean, job?: Job): Promise<unknown> => {
    const later = method === "batch" && !job ? batchLater((params ?? {}) as Record<string, unknown>, (j) => agentCall(method, params, readOnly, j)) : null;
    if (later) return later;
    const p = (params ?? {}) as { agent?: unknown; session?: unknown; canvas?: unknown; id?: unknown; options?: Record<string, unknown>; undo?: unknown; allOrNothing?: unknown };
    if (p.allOrNothing === true) (params as { stopOnError?: boolean }).stopOnError = true;
    // (tools older than sessions: one agent for each name)
    const named = typeof p.agent === "string" ? p.agent : "", agent = d.sessions.of(typeof p.session === "string" && p.session ? p.session : `name:${named}`, named);
    params = { ...p, agent: agent.name, session: agent.id };
    const asked = typeof p.canvas === "string" && p.canvas.trim() ? p.canvas.trim() : undefined;
    const seen = new Map<DocumentStore, () => Touched>();
    // (a batch asked for as one: each canvas it works on, with the agent's last step there before it)
    const whole = method === "batch" && (p.allOrNothing === true || p.undo === "one"), began = new Map<DocumentStore, { place: AgentPlace; mark: ReturnType<typeof lastStep> }>();
    let on: AgentPlace | null = null;
    const at: RunContext["at"] = async (c, _id, options) => {
      const place = await canvases.place(c, agent, asked, options);
      if (typeof place === "string") return place;
      on = place;
      if (whole && !began.has(place.view.doc)) began.set(place.view.doc, { place, mark: onStage(place.view, () => lastStep(place.view.doc)) });
      if (!seen.has(place.view.doc)) seen.set(place.view.doc, watchItems(place.view.doc, place.view.view));
      return {
        where: place.canvas?.name,
        stage: place.stage,
        done: async (r) => {
          const out = await place.done(r);
          // (the canvas it asked for, or made, is the one it works on)
          const made = out.ok ? (out.value as { canvas?: unknown } | undefined)?.canvas : undefined;
          if (out.ok && c?.id === "canvas.openId") canvases.now(agent, String(options?.["id"]));
          else if (typeof made === "string" && canvases.named(made)) canvases.now(agent, made);
          return out;
        },
      };
    };
    const watch = () => (): Touched => {
      const all = [...seen.values()].map((stop) => stop());
      return { made: all.flatMap((t) => t.made), changed: all.flatMap((t) => t.changed), removed: all.flatMap((t) => t.removed) };
    };
    const run = (): Promise<unknown> => answer(registry, method, params, readOnly, watch, at, job);
    let result: unknown;
    agent.running++;
    d.sessions.changed();
    try {
      result = await (method === "list" ? canvases.listed(run) : run());
      const all = result as { ok: boolean; results?: unknown } | undefined;
      for (const [on, { place, mark }] of began) {
        const back = p.allOrNothing === true && !all?.ok;
        onStage(place.view, () => (back ? on.dropSince(mark) : on.joinSince(mark, "Several changes")));
        await place.done({ ok: true });
        if (back) result = { ok: false, completed: 0, note: "One step failed, so what the others did on the canvas was taken back (saved styles, settings and library files are not).", ...(all?.results ? { results: all.results } : {}) };
      }
    } catch (e) {
      agentRan(method, params, { ok: false, error: (e as Error)?.message ?? String(e) }, "", agent.name);
      throw e;
    } finally {
      agent.running--;
      agent.seen = Date.now();
      d.sessions.changed();
    }
    const place = on as AgentPlace | null, away = place && !place.open ? place.canvas : null;
    agentRan(method, params, result, away ? ` on “${away.name}”` : "", agent.name);
    const told = short(result, groupsIn(place?.view.doc ?? doc));
    // (where it was done, when that is not the canvas the person has open)
    return away && told && typeof told === "object" && !Array.isArray(told) ? { ...told, canvas: { ...away, open: false } } : told;
  };
  const agentLink = mountAgentLink({
    registry,
    on: () => !!headless || settings.get("agents.on"),
    code: () => headless?.code || settings.get("agents.code") || toolsCode, // (typed, or the desktop app's: the code the canvast tools made on this computer)
    readOnly: () => settings.get("agents.readOnly"),
    say: (text) => { editor.message = text; editor.changed(); },
    changed: (on) => {
      if (!on) filesAllowed.clear(), asked.clear();
      showAgentChip(on);
    },
    call: agentCall,
  });
  showAgentChip(false);
  settings.subscribe(() => {
    if (settings.get("agents.on")) readToolsCode(); // (the tools may have made their code since)
    agentLink.sync();
    showAgentChip(agentLink.connected);
  });
  if (settings.get("agents.on")) readToolsCode();
  void desktopBridge()?.headless?.().then((h) => {
    if (!h) return;
    headless = h;
    agentLink.sync();
  }, () => undefined);
  const agentState = (): "connected" | "waiting" | "off" => (!settings.get("agents.on") ? "off" : agentChip?.dataset["state"] !== "waiting" ? "connected" : "waiting");
  return { agentCall, showAgentChip, agentState };
}
