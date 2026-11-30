import type { CommandRegistry } from "./registry";
import type { Caller, Command, Options } from "./types";

/**
 * Macros (ADR 0129, ADR 0205): a macro is a named list of commands run in order, a recipe. It is made by recording (every command that runs,
 * from a button, a menu, a key, the palette or an AI agent; reads and commands marked `record: false` are left out), from the actions done
 * last (the person's, an agent's or both: `macro.fromRecent`), or written step by step (`macro.set`, by the person or an agent). Every macro is
 * readable as steps (`macro.get`), editable, and runs each step as a command of its own, so a macro an outside caller runs cannot skip what
 * asks the person. They are the workspace's (the app gives a store that keeps them there), so they move with it and its archives.
 */
export interface MacroStep {
  id: string;
  /** The options it ran with. */
  options?: Options;
  /** (Old macros) the value of a command that takes one. */
  arg?: string;
}
export interface Macro {
  name: string;
  /** What it does, in a line: for the person and for an agent choosing it. */
  description?: string;
  steps: MacroStep[];
}
/** Where macros are kept. */
export interface MacroStore {
  load(): Macro[];
  save(list: readonly Macro[]): void;
}
/** An action done lately: what `macro.recent` reads and `macro.fromRecent` keeps. */
export interface RecentStep extends MacroStep {
  /** Who did it: the person (a button, a key, the palette), an AI agent, a macro. */
  by: "person" | "agent" | "macro";
  at: number;
  title: string;
}

/** The longest macro, and how many actions done lately are remembered. */
export const MAX_STEPS = 256;
export const RECENT_KEPT = 100;
const KEY = "canvast.macros";

const isMacro = (m: unknown): m is Macro =>
  !!m && typeof (m as Macro).name === "string" && Array.isArray((m as Macro).steps) && (m as Macro).steps.every((s: MacroStep) => s && typeof s.id === "string");

/** Macros from before the workspace kept them: on this device (`localStorage`). */
export const loadMacros = (): Macro[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter(isMacro) : [];
  } catch {
    return [];
  }
};
/** The store of old: this device's (`localStorage`); the app gives the workspace's. */
export const deviceMacros: MacroStore = {
  load: loadMacros,
  save: (list) => {
    try {
      if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
      else localStorage.removeItem(KEY);
    } catch {
      // storage unavailable: the macro lasts until the page closes
    }
  },
};
/** Forget this device's old macros (once they are the workspace's). */
export const forgetDeviceMacros = (): void => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage unavailable
  }
};

/** Options a macro can keep: plain values only (an in-page file, event or object is the moment's, never a step to replay). */
const plain = (o: Options): boolean => {
  try {
    return JSON.stringify(JSON.parse(JSON.stringify(o))) === JSON.stringify(o) && !Object.values(o).some((v) => typeof v === "object" && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype);
  } catch {
    return false;
  }
};
const whoOf = (caller: Caller): RecentStep["by"] => (caller === "agent" ? "agent" : caller === "macro" ? "macro" : "person");

/** The steps given, checked: each an id the registry knows (or an old id), its options an object of plain values. An error in plain words, or the steps. */
export function checkSteps(registry: CommandRegistry, steps: unknown): MacroStep[] | string {
  if (!Array.isArray(steps) || steps.length === 0) return '"steps" is a list of { id, options }, at least one.';
  if (steps.length > MAX_STEPS) return `A macro has at most ${MAX_STEPS} steps.`;
  const out: MacroStep[] = [];
  for (const [i, s] of steps.entries()) {
    if (!s || typeof s !== "object" || typeof (s as MacroStep).id !== "string") return `Step ${i + 1} is not { id, options }.`;
    const { id, options } = s as MacroStep;
    if (id.startsWith("macro")) return `Step ${i + 1}: a macro does not run macros (${id}).`;
    if (!registry.get(id) && !registry.list().some((c) => c.id === id)) return `Step ${i + 1}: there is no command "${id}".`;
    if (options !== undefined && (typeof options !== "object" || options === null || Array.isArray(options) || !plain(options))) return `Step ${i + 1}: its options are an object of plain values.`;
    out.push(options && Object.keys(options).length ? { id, options } : { id });
  }
  return out;
}

export class Macros {
  private list: Macro[];
  private steps: MacroStep[] | null = null;
  private playing = false;
  /** The actions done lately, newest last (every recordable command, whoever ran it). */
  private readonly recentSteps: RecentStep[] = [];

  constructor(private readonly registry: CommandRegistry, private readonly tell: (text: string) => void, private readonly store: MacroStore = deviceMacros) {
    this.list = store.load();
    registry.onRun((c, options, ctx) => {
      if (c.kind === "macro" || c.record === false || (c.risk === "read" && c.record !== true) || options["live"] === true || !plain(options)) return; // (a live step is a preview: the kept one follows)
      if (c.id === "settings.set" && /^(ui\.|macros\.|pins\.)/.test(String(options["key"]))) return; // (how the interface is laid out: no action to repeat)
      const step: MacroStep = Object.keys(options).length ? { id: c.id, options } : { id: c.id };
      if (!this.playing) {
        this.recentSteps.push({ ...step, by: whoOf(ctx.caller), at: Date.now(), title: c.title });
        if (this.recentSteps.length > RECENT_KEPT) this.recentSteps.shift();
      }
      if (this.steps && !this.playing) this.steps.push(step);
    });
    registry.setProvider("macros", () => this.commands());
  }

  get recording(): boolean {
    return this.steps !== null;
  }
  get macros(): readonly Macro[] {
    return this.list;
  }
  /** The actions done lately, newest last; `by`: only the person's or an agent's. */
  recent(count = RECENT_KEPT, by: "any" | "person" | "agent" = "any"): RecentStep[] {
    const mine = this.recentSteps.filter((s) => by === "any" || s.by === by);
    return mine.slice(Math.max(0, mine.length - count));
  }
  /** Read the store again (the workspace's macros changed: another device, an archive). */
  reload(): void {
    this.list = this.store.load();
  }

  /** Keep a macro (one of that name is replaced). */
  put(m: Macro): void {
    this.list = [...this.list.filter((x) => x.name !== m.name), m];
    this.store.save(this.list);
  }

  /** Save the steps recorded so far under `name` (a macro of that name is replaced). */
  stop(name: string): boolean {
    const steps = this.steps;
    this.steps = null;
    const n = name.trim();
    if (!steps || !n || steps.length === 0) return false;
    this.put({ name: n, steps });
    return true;
  }

  /** Run a macro: its commands in order, one turn apart so each sees the result of the one before. Returns how many could run. */
  async play(name: string, caller: Caller = "macro"): Promise<number> {
    const m = this.list.find((x) => x.name === name);
    if (!m) return 0;
    this.playing = true;
    let done = 0;
    try {
      for (const s of m.steps) {
        // (each step is checked as a command of its own: a macro an outside caller runs cannot skip what asks the person)
        const c = this.registry.get(s.id);
        const options = s.options ?? (s.arg !== undefined && c ? { [c.takes?.option ?? "value"]: s.arg } : {});
        if ((await this.registry.execute(s.id, options, { caller })).ok) done++;
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally {
      this.playing = false;
    }
    this.tell(done === m.steps.length ? `Macro "${name}" ran (${done} steps).` : `Macro "${name}": ${done} of ${m.steps.length} steps could run now.`);
    return done;
  }

  remove(name: string): void {
    this.list = this.list.filter((m) => m.name !== name);
    this.store.save(this.list);
  }

  private commands(): Command[] {
    const out: Command[] = [];
    const NAME = { name: "name", type: "text" as const, doc: "the macro's name", required: true };
    const has = (o: Options): Macro | undefined => this.list.find((m) => m.name === String(o["name"]).trim());
    const missing = (o: Options) => ({ ok: false as const, error: `There is no macro "${String(o["name"])}".`, suggest: this.list.map((m) => m.name).slice(0, 3) });
    const named = (o: Options): string | null => {
      const n = String(o["name"]).trim();
      return n && n.length <= 120 ? n : null;
    };
    if (this.steps === null) out.push({ id: "macro.record", group: "Macro", kind: "macro", title: "Record a macro", hint: "Start recording what you do", risk: "edit", words: "start recording", exec: () => { this.steps = []; this.tell("Recording: do what the macro should do, then Save the macro."); } });
    else {
      out.push({
        id: "macro.save", group: "Macro", kind: "macro", title: "Save the macro", hint: "Stop recording and keep it", risk: "edit", words: "stop recording",
        takes: { prompt: "Name the macro", option: "name", run: (name) => this.tell(this.stop(name) ? `Macro "${name.trim()}" saved.` : "Nothing was recorded.") },
      });
      out.push({ id: "macro.cancel", group: "Macro", kind: "macro", title: "Cancel the recording", hint: "Stop without keeping it", risk: "edit", exec: () => { this.steps = null; } });
    }
    out.push(
      { id: "macro.list", group: "Macro", kind: "macro", title: "List the macros", hint: "Every saved list of commands, with what it does", risk: "read", words: "recipes saved actions",
        exec: () => ({ ok: true, value: this.list.map((m) => ({ name: m.name, ...(m.description ? { description: m.description } : {}), steps: m.steps.length })) }) },
      { id: "macro.get", group: "Macro", kind: "macro", title: "Read a macro", hint: "Its steps: each command's id and options", risk: "read", options: [NAME],
        exec: (o) => {
          const m = has(o);
          return m ? { ok: true, value: m } : missing(o);
        } },
      { id: "macro.set", group: "Macro", kind: "macro", title: "Write a macro", hint: "A new one, or one of that name written anew, step by step", risk: "edit", words: "edit recipe",
        options: [NAME, { name: "steps", type: "json", doc: "its steps: [{ id, options }], the commands in order", required: true }, { name: "description", type: "text", doc: "what it does, in a line" }],
        exec: (o) => {
          const name = named(o);
          if (!name) return { ok: false, error: "A macro's name is 1 to 120 characters." };
          const steps = checkSteps(this.registry, o["steps"]);
          if (typeof steps === "string") return { ok: false, error: steps };
          const description = String(o["description"] ?? has(o)?.description ?? "").trim().slice(0, 300);
          this.put({ name, ...(description ? { description } : {}), steps });
          return { ok: true, note: `Macro "${name}": ${steps.length} steps.` };
        } },
      { id: "macro.recent", group: "Macro", kind: "macro", title: "What was done lately", hint: "The last actions, the person's and an AI agent's, as steps", risk: "read", words: "history activity log",
        options: [{ name: "count", type: "number", doc: `how many, newest last (default: all remembered, at most ${RECENT_KEPT})`, min: 1, max: RECENT_KEPT }, { name: "by", type: "choice", doc: "whose: any (default), person or agent", choices: ["any", "person", "agent"] }],
        exec: (o) => {
          // (each with its place in the whole list of that by, as macro.fromRecent's pick reads it)
          const all = this.recent(RECENT_KEPT, (o["by"] as "any" | "person" | "agent" | undefined) ?? "any").map((r, place) => ({ place, ...r }));
          return { ok: true, value: all.slice(Math.max(0, all.length - Number(o["count"] ?? RECENT_KEPT))) };
        } },
      { id: "macro.fromRecent", group: "Macro", kind: "macro", title: "Save what was done lately as a macro", hint: "The last actions, as a macro to run again", risk: "edit", words: "save history recipe",
        options: [NAME, { name: "count", type: "number", doc: `how many of the last actions (default: all remembered, at most ${RECENT_KEPT})`, min: 1, max: RECENT_KEPT }, { name: "pick", type: "json", doc: "or which ones: their places (place) in macro.recent's list, of the same by, in the order to run" }, { name: "by", type: "choice", doc: "whose: any (default), person or agent", choices: ["any", "person", "agent"] }, { name: "description", type: "text", doc: "what it does, in a line" }],
        exec: (o) => {
          const name = named(o);
          if (!name) return { ok: false, error: "A macro's name is 1 to 120 characters." };
          const by = (o["by"] as "any" | "person" | "agent" | undefined) ?? "any";
          const pick = o["pick"];
          if (pick !== undefined && (!Array.isArray(pick) || !pick.every((n) => Number.isInteger(n) && n >= 0))) return { ok: false, error: '"pick" is a list of places (place) in macro.recent\'s list.' };
          const all = this.recent(RECENT_KEPT, by);
          const chosen = pick ? (pick as number[]).map((n) => all[n]) : this.recent(Number(o["count"] ?? RECENT_KEPT), by);
          if (chosen.some((x) => !x)) return { ok: false, error: `macro.recent has ${all.length} actions (place 0 to ${all.length - 1}).` };
          const steps = (chosen as RecentStep[]).map(({ id, options }) => (options ? { id, options } : { id }));
          if (!steps.length) return { ok: false, error: "Nothing was done lately to keep." };
          const description = String(o["description"] ?? "").trim().slice(0, 300);
          this.put({ name, ...(description ? { description } : {}), steps });
          return { ok: true, note: `Macro "${name}": ${steps.length} steps.` };
        } },
      { id: "macro.run", group: "Macro", kind: "macro", title: "Run a macro", hint: "Its steps in order, each a command of its own", risk: "edit", options: [NAME], why: () => (this.playing ? "A macro is running." : null),
        exec: async (o, ctx) => {
          const m = has(o);
          if (!m) return missing(o);
          const done = await this.play(m.name, ctx.caller === "agent" ? "agent" : "macro");
          return { ok: true, value: { done, steps: m.steps.length } };
        } },
      { id: "macro.rename", group: "Macro", kind: "macro", title: "Rename a macro", hint: "The same steps, another name", risk: "edit", options: [NAME, { name: "to", type: "text", doc: "its new name", required: true }],
        exec: (o) => {
          const m = has(o);
          const to = named({ name: o["to"] });
          if (!m) return missing(o);
          if (!to) return { ok: false, error: "A macro's name is 1 to 120 characters." };
          this.list = this.list.filter((x) => x !== m && x.name !== to);
          this.put({ ...m, name: to });
        } },
      { id: "macro.delete", group: "Macro", kind: "macro", title: "Delete a macro", hint: "From the workspace", risk: "confirm", options: [NAME],
        exec: (o) => {
          const m = has(o);
          if (!m) return missing(o);
          this.remove(m.name);
        } },
    );
    for (const m of this.list) {
      out.push({ id: `macro:run:${m.name}`, group: "Macro", kind: "macro", title: `Run ${m.name}`, hint: m.description ?? `Its ${m.steps.length} steps in order`, risk: "edit", words: "play", why: () => (this.playing ? "A macro is running." : null), exec: async (_o, ctx) => { await this.play(m.name, ctx.caller === "agent" ? "agent" : "macro"); } });
      out.push({ id: `macro:delete:${m.name}`, group: "Macro", kind: "macro", title: `Delete the macro ${m.name}`, hint: "Remove it from the workspace", risk: "confirm", words: "remove", exec: () => this.remove(m.name) });
    }
    return out;
  }
}
