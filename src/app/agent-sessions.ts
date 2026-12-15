import { plural } from "../doc/plural";

/**
 * The AI agents at work, one for each connection, though two may come from one program: its name (numbered when another has it), its colour,
 * the canvas it works on, and what the person said of it: go on, wait (paused) or stop. A canvas is one agent's at a time. What one leaves
 * (its link lost, the app started again) it finds again by its session, or the next of that name when it is gone.
 */
export interface AgentSession {
  readonly id: string;
  readonly name: string;
  /** Its place in the list of colours (`--agent-1`…). */
  readonly colour: number;
  canvas: string | null;
  /** When it last asked for something, and how many of its calls are under way. */
  seen: number;
  running: number;
  state: "on" | "paused" | "stopped";
  /** Canvases it may work on: those it made, and those the person allowed. */
  readonly may: Set<string>;
}

const COLOURS = 6;
/** An agent not heard of for this long has left: its canvas is free, and the next of its name goes on there. */
const GONE_MS = 600_000;
/** A second agent of the same name is the same one started again when the first was silent for this long. */
const AGAIN_MS = 60_000;
const KEPT = "canvast.agents", KEEP = 12;

export interface AgentSessions {
  /** The session a call came from, made when it is new. */
  of(id: string, name: string): AgentSession;
  /** Those heard of lately, the last one to act first. */
  list(): AgentSession[];
  /** Who works on a canvas, when it is not this one. */
  holderOf(canvas: string, but: string): AgentSession | null;
  /** Once it may go on: null, or what it is told. */
  turn(s: AgentSession): Promise<string | null>;
  set(id: string, state: AgentSession["state"]): void;
  subscribe(fn: () => void): () => void;
  changed(): void;
}

export function createAgentSessions(d: { /** Whether the person draws, drags or types right now. */ busy(): boolean; now?: () => number; store?: Pick<Storage, "getItem" | "setItem"> | null }): AgentSessions {
  const now = d.now ?? (() => Date.now()), all = new Map<string, AgentSession>(), listeners = new Set<() => void>(), waiters = new Set<() => void>();
  const changed = (): void => listeners.forEach((f) => f());
  const left = (): Array<{ id: string; name: string; canvas: string | null; may: string[] }> => {
    try {
      const v = JSON.parse(d.store?.getItem(KEPT) ?? "[]") as unknown;
      return Array.isArray(v) ? (v as ReturnType<typeof left>).filter((x) => typeof x?.id === "string" && typeof x.name === "string" && Array.isArray(x.may)) : [];
    } catch {
      return [];
    }
  };
  const keep = (): void => {
    try {
      const mine = [...all.values()].map((s) => ({ id: s.id, name: s.name, canvas: s.canvas, may: [...s.may].slice(-40) }));
      d.store?.setItem(KEPT, JSON.stringify([...left().filter((x) => !all.has(x.id)), ...mine].slice(-KEEP)));
    } catch {
      /* (full, or none: it is only for after a restart) */
    }
  };
  const here = (s: AgentSession): boolean => s.running > 0 || now() - s.seen < GONE_MS;
  return {
    of(id, name) {
      const had = all.get(id);
      if (had) return (had.seen = now()), had;
      const base = name.trim() || "AI agent", bare = (n: string): string => n.replace(/ \d+$/, "");
      // (its own place from before a restart, else that of one of its name that has gone quiet)
      const before = left().find((x) => x.id === id), quiet = [...all.values()].find((s) => bare(s.name) === base && s.running === 0 && now() - s.seen > AGAIN_MS) ?? null;
      if (quiet) all.delete(quiet.id);
      const from = before ?? quiet ?? (all.size ? null : (left().filter((x) => bare(x.name) === base).at(-1) ?? null));
      const names = new Set([...all.values()].filter(here).map((s) => s.name)), used = new Set([...all.values()].filter(here).map((s) => s.colour));
      let title = base;
      for (let n = 2; names.has(title); n++) title = `${base} ${n}`;
      const colour = Array.from({ length: COLOURS }, (_, i) => i + 1).find((c) => !used.has(c)) ?? (all.size % COLOURS) + 1;
      const s: AgentSession = { id, name: title, colour, canvas: from?.canvas ?? null, seen: now(), running: 0, state: "on", may: new Set(from?.may ?? []) };
      all.set(id, s);
      keep();
      changed();
      return s;
    },
    list: () => [...all.values()].filter(here).sort((a, b) => b.seen - a.seen),
    holderOf: (canvas, but) => [...all.values()].find((s) => s.id !== but && s.canvas === canvas && s.state !== "stopped" && here(s)) ?? null,
    async turn(s) {
      const from = now();
      // (the person's hand first: a step of an agent waits while they draw or drag, a moment at most at a time)
      while (d.busy() && now() - from < 3000) await new Promise((r) => setTimeout(r, 60));
      while (s.state === "paused" && now() - from < 40_000) await new Promise<void>((r) => { const go = (): void => (waiters.delete(go), clearTimeout(t), r()), t = setTimeout(go, 2000); waiters.add(go); });
      return s.state === "stopped" ? "The person stopped you. Ask them before you go on: they let you work again from the AI agent button." : s.state === "paused" ? "The person paused you: nothing was done. Run it again in a while." : null;
    },
    set(id, state) {
      const s = all.get(id);
      if (!s) return;
      s.state = state;
      for (const go of [...waiters]) go();
      changed();
    },
    subscribe: (fn) => (listeners.add(fn), () => void listeners.delete(fn)),
    changed: () => (keep(), changed()),
  };
}

/** What an agent is doing, in a line: "Working on Board 1 › Night", "Paused". */
export const agentSaid = (s: AgentSession, canvas: string | null): string => (s.state === "paused" ? "Paused" : s.state === "stopped" ? "Stopped" : canvas ? `${s.running ? "Working" : "Last"} on ${canvas}` : "Connected") + (s.running > 1 ? `, ${plural(s.running, "call")}` : "");
