import type { CommandRegistry } from "../commands/registry";
import { MAX_BATCH, pressCommand } from "../commands/registry";
import type { ScreenPoint } from "../core/camera";
import type { DocumentStore } from "../doc/document-store";
import { plural } from "../doc/plural";
import type { SettingsStore } from "../settings/settings";
import { desktopBridge } from "../storage/desktop-bridge";
import { confirmDialog } from "../ui/confirm";
import { ICONS } from "../ui/icons";
import { commands } from "../commands/registry";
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

export function mountAgentPresence(d: AgentPresenceDeps): { watchItems: () => () => Touched; agentRan(method: string, params: unknown, result: unknown): void; showAgentChip(connected: boolean): void; agentState(): "connected" | "waiting" | "off" } {
  const { registry, settings, doc, editor, view } = d;
  // An outside caller's risky run asks the person here (ADR 0205); only the person answers. The link to AI agents opens while it is on.
  // Run by the canvast tools with no window (B29): linked at once with their code, and nothing asks (no one is there): what would ask the
  // person runs only when the tools were told to allow it.
  let headless: { code: string; allow: boolean } | null = null;
  registry.setConfirmer((c, options, _caller, agent) => headless ? Promise.resolve(headless.allow) : c.undoable ? Promise.resolve(true) : confirmDialog({
    title: `${agent || "An AI agent"} wants to: ${c.title}`,
    lines: [c.hint ?? "", ...(Object.keys(options).length ? [`With: ${JSON.stringify(options).slice(0, 300)}`] : []), "Allow it only if you asked the agent for this."],
    confirmLabel: "Allow",
    danger: true,
  }));
  // The person's files (their names too) are theirs to give: each agent asks once, and the answer, yes or no, holds until the link closes.
  const filesAllowed = new Map<string, Promise<boolean>>();
  registry.setFileAsker((c, agent) => {
    if (headless) return Promise.resolve(headless.allow);
    let said = filesAllowed.get(agent);
    if (!said) filesAllowed.set(agent, (said = confirmDialog({
      title: `Let ${agent || "an AI agent"} use your files?`,
      lines: [`It wants to: ${c.title}.`, "If you allow it, it can see the names of your files, read them and put them on a canvas.", "It asks only once: your answer holds until the agent disconnects."],
      confirmLabel: "Allow",
      danger: false,
    })));
    return said;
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
  const watchItems = (): (() => Touched) => {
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
  // What the agents did is a tab of the one Activity list (ui/activity-panel.ts, made by the app): the chip opens Activity.
  registry.setProvider("agents", () => [{
    id: "agents.activity", group: "AI agents", kind: "settings", title: "AI agent activity", hint: "Its last actions, newest first", icon: ICONS.tabAgents, risk: "read",
    why: () => null,
    exec: () => commands.execute("activity.show", {}, { caller: "ui" }), // (Activity opens on your actions; its AI agents' tab is beside)
  }]);
  const agentLink = mountAgentLink({
    registry,
    on: () => !!headless || settings.get("agents.on"),
    code: () => headless?.code || settings.get("agents.code") || toolsCode, // (typed, or the desktop app's: the code the canvast tools made on this computer)
    readOnly: () => settings.get("agents.readOnly"),
    say: (text) => { editor.message = text; editor.changed(); },
    changed: (on) => {
      if (!on) filesAllowed.clear();
      showAgentChip(on);
    },
    watch: watchItems,
    groupsOf: (ids) => {
      const groups = new Map<string, { id: string; name: string; items: number }>(), loose: string[] = [];
      for (const id of ids) {
        const o = doc.get(id), g = o?.groups?.[0];
        if (!g) loose.push(id);
        else groups.set(g, { id: g, name: o.groupNames?.[g] ?? "Group", items: (groups.get(g)?.items ?? 0) + 1 });
      }
      return { groups: [...groups.values()], loose };
    },
    ran: agentRan,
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
  const agentState = (): "connected" | "waiting" | "off" => (!settings.get("agents.on") ? "off" : agentChip?.dataset["state"] === "connected" ? "connected" : "waiting");
  return { watchItems, agentRan, showAgentChip, agentState };
}
