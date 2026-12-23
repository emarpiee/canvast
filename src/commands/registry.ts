import { reachesFiles } from "./files";
import { commandGuard } from "./guard";
import type { Caller, Command, CommandProvider, CommandRow, Options, OptionSpec, ResolvedCommand, Result, RunContext } from "./types";
import { REASON } from "./types";

/** What the person answered, or `waiting`: not yet. The question stays open, and the same run again takes its answer. */
export type Answer = boolean | "waiting";
const waitingFor = (c: ResolvedCommand): string => `canvast is asking the person to allow "${c.title}", and they have not answered yet (they may be in another window). Tell them, then run it again: it takes their answer.`;
const FILES_REFUSED = (c: ResolvedCommand): string => `The person did not allow access to their files ("${c.title}"). Do not try again: ask them.`;

/**
 * The one list of commands (ADR 0129, ADR 0205). Each part of the app that has commands adds a provider under its own name
 * (`setProvider`): the palette, the menus, the keys, a macro runner, tests and an outside caller ask the registry, never the parts.
 * `execute` is the one way to run a command: it finds it by id (or an old id, `alias`), checks its options, says why it cannot run, asks
 * the person before an outside caller's risky run, never throws, and tells the listeners (recents, the macro recorder).
 */
export class CommandRegistry {
  private readonly providers = new Map<string, CommandProvider>();
  private readonly aliases = new Map<string, string>();
  /** The source that last gave each fixed id: a lookup by id asks that source alone, as FigCraft finds a command by its id, instead of listing
   * every command of the app (the bars' are found by reading the page) on each press: a pan started and ended with two such lists. */
  private readonly sourceOf = new Map<string, string>();
  /** Asks the person whether an outside caller may run a `confirm` command (the app sets it; without one the run is refused). */
  private confirmer: ((c: ResolvedCommand, options: Options, caller: Caller, agent: string) => Promise<Answer>) | null = null;
  /** Outside callers may only read (the control channel's read-only switch). */
  readOnlyCallers = false;
  /** How many commands have started running (one that finishes later, a promise's, counts at once: `canvas.gesture` leaves a change to it). */
  started = 0;

  /** Add or replace the commands of one source. Sources keep their order of first adding: earlier ones win a tie on a title. */
  setProvider(source: string, provider: CommandProvider): void {
    this.providers.set(source, provider);
  }

  removeProvider(source: string): void {
    this.providers.delete(source);
  }

  /** An old id that now means another (a renamed command keeps working in macros and for outside callers). */
  alias(old: string, now: string): void {
    this.aliases.set(old, now);
  }

  /** Asks the person whether an outside caller may reach their files (the app sets it, and keeps the answer; without one the run is refused). */
  private fileAsker: ((c: ResolvedCommand, agent: string) => Promise<Answer>) | null = null;
  private targeter: Targeter | null = null;
  /** The items a list of ids means: a group's id stands for all that is in it (the app's). */
  private expander: ((ids: readonly string[]) => readonly string[]) | null = null;
  setExpander(fn: (ids: readonly string[]) => readonly string[]): void {
    this.expander = fn;
  }
  expandIds(ids: readonly string[]): readonly string[] {
    return this.expander?.(ids) ?? ids;
  }
  /** How a command of the selection runs on the items its `ids` name instead, the selection left as it was (B28): the app's. */
  setTargeter(fn: Targeter): void {
    this.targeter = fn;
  }
  setFileAsker(fn: (c: ResolvedCommand, agent: string) => Promise<Answer>): void {
    this.fileAsker = fn;
  }
  setConfirmer(fn: (c: ResolvedCommand, options: Options, caller: Caller, agent: string) => Promise<Answer>): void {
    this.confirmer = fn;
  }

  /**
   * Every command now, ids and kinds filled in. A command whose title another source already gave is not listed twice: the first stays and
   * is also found under the kind of the later one (the Undo button of a bar is `@toolbar` as well as `@edit`). Settings are the exception:
   * a row to open in Settings and a button of the same name are two different commands. A command with its own id is always listed.
   */
  all(): ResolvedCommand[] {
    const out: ResolvedCommand[] = [];
    const byTitle = new Map<string, ResolvedCommand>();
    const ids = new Set<string>();
    for (const [source, provider] of this.providers) {
      const mine = new Map<string, ResolvedCommand>();
      let list: readonly Command[];
      try {
        list = provider();
      } catch {
        continue; // (a part that cannot list its commands now offers none, the others still do)
      }
      for (const c of list) {
        const kind = kindOf(c);
        const key = (kind === "settings" ? "s:" : "") + c.title.toLowerCase();
        const first = byTitle.get(key);
        if (first && (!c.id || c.paletteOnly)) { // (a bar's button of the same name as a command is that command, also found under the bar's kind)
          if (!first.kinds!.includes(kind)) first.kinds!.push(kind);
          continue;
        }
        let id = c.id ?? `${kind}:${slug(c.title)}`;
        for (let n = 2; ids.has(id); n++) id = `${c.id ?? `${kind}:${slug(c.title)}`}-${n}`; // (a fixed id given twice is a mistake the live audit reports)
        ids.add(id);
        if (c.id && id === c.id) this.sourceOf.set(id, source);
        const r: ResolvedCommand = { ...c, id, kind, kinds: [kind, ...(c.kinds ?? [])], source, ...(c.id ? {} : { auto: true }) };
        mine.set(key, r);
        out.push(r);
      }
      for (const [k, r] of mine) if (!byTitle.has(k) && !r.quiet) byTitle.set(k, r); // (a quiet command, found only by its kind, takes no one's name)
    }
    // A bar's button that runs a command listed already is that command, by another name: listed once, also under the bar's kind.
    const byId = new Map(out.map((c) => [c.id, c]));
    return out.filter((c) => {
      const same = c.paletteOnly && c.paletteOf && !c.paletteShows ? byId.get(c.paletteOf) : undefined;
      // (only into a command the palette lists and runs as the button does: one that needs values, or is not listed, keeps the button's entry)
      if (!same || same === c || same.unlisted || same.quiet || (!same.takes && same.options?.some((o) => o.required))) return true;
      if (!same.kinds!.includes(c.kind!)) same.kinds!.push(c.kind!);
      same.words = `${same.words ?? ""} ${c.title} ${c.words ?? ""}`.trim(); // (found by the button's name too)
      return false;
    });
  }

  get(id: string): ResolvedCommand | undefined {
    const want = this.aliases.get(id) ?? id;
    const source = this.sourceOf.get(want);
    const provider = source === undefined ? undefined : this.providers.get(source);
    if (source !== undefined && provider) {
      let list: readonly Command[] = [];
      try {
        list = provider();
      } catch {
        // (a part that cannot list its commands now: the whole list says what there is)
      }
      const c = list.find((x) => x.id === want && !x.paletteOnly);
      if (c) {
        const kind = kindOf(c);
        return { ...c, id: want, kind, kinds: [kind, ...(c.kinds ?? [])], source };
      }
    }
    return this.all().find((c) => c.id === want);
  }

  /** Why the command cannot run now, or null. */
  reasonOf(c: Command, options?: Options): string | null {
    try {
      if (c.why) return c.why(options);
      if (c.enabled && !c.enabled()) return "It cannot be done now.";
    } catch (e) {
      return `It cannot be checked now: ${(e as Error).message}`;
    }
    return null;
  }

  /** The command list an outside caller reads: every command with its options, risk and whether it can run now. */
  list(filter = ""): CommandRow[] {
    const f = filter.toLowerCase();
    return this.all()
      .filter((c) => !c.paletteOnly && (!f || `${c.id} ${c.title} ${c.group} ${c.words ?? ""}`.toLowerCase().includes(f)))
      .map((c): CommandRow => {
        const reason = this.reasonOf(c);
        return {
          id: c.id,
          title: c.title,
          group: c.group,
          hint: c.hint ?? "",
          ...(c.keys ? { keys: c.keys } : {}),
          options: optionsOf(c),
          risk: c.risk ?? "edit",
          job: !!c.job,
          enabled: reason === null,
          disabledReason: reason,
          needsWorkspace: reason === REASON.noWorkspace || reason === REASON.noCanvas,
        };
      });
  }

  /**
   * Run a command by id. Never throws: an unknown id (with up to three close matches), options that do not fit, a reason it cannot run,
   * a refusal and a failure inside it are all `{ ok: false, error }`. An outside caller (`agent`) cannot run a `refused` command, and its
   * run of a `confirm` command waits for the person's answer.
   */
  async execute(id: string, options: Options = {}, ctx: RunContext = { caller: "ui" }): Promise<Result> {
    if (!ctx.at) return await this.start(id, options, ctx);
    const { at, ...rest } = ctx, place = await at(this.get(id), id, options);
    if (typeof place === "string") return { ok: false, error: place };
    return place.done(await place.stage(() => this.start(id, options, { ...rest, stage: place.stage, ...(place.where ? { where: place.where } : {}) })));
  }

  /**
   * What was done, oldest first (the last ACTIVITY_KEPT): every command run but reads, by whom (the person, a macro, an AI agent by its name),
   * done or not and why, with its options when they are plain values (so it can be run again or kept as a macro). The Activity list shows it.
   */
  readonly activity: ActivityEntry[] = [];
  private activitySeq = 0;
  private readonly activityListeners = new Set<() => void>();
  /** Take entries out of the activity (`drop` says which): how many went. */
  clearActivity(drop: (e: ActivityEntry) => boolean): number {
    const before = this.activity.length;
    const keep = this.activity.filter((e) => !drop(e));
    this.activity.splice(0, this.activity.length, ...keep);
    if (keep.length !== before) this.activityListeners.forEach((fn) => fn());
    return before - keep.length;
  }
  /** Told after each entry of the activity. */
  onActivity(fn: () => void): () => void {
    this.activityListeners.add(fn);
    return () => this.activityListeners.delete(fn);
  }
  private note(id: string, options: Options, ctx: RunContext, r: Result, was?: ResolvedCommand): void {
    const c = was ?? this.get(id);
    if (c && (c.risk ?? "edit") === "read" && r.ok) return; // (a read changes nothing: not an action)
    if (r.ok && r.unseen) return;
    if (c?.id === "settings.set" && /^(ui\.|macros\.|pins\.)/.test(String(options["key"]))) return; // (how the interface is laid out)
    const keep = plainOptions(options);
    this.activity.push({
      n: ++this.activitySeq, at: Date.now(), id: c?.id ?? id, title: c ? (r.ok && r.title ? r.title : r.ok && r.what ? `${c.title}: ${r.what}` : typeof options["what"] === "string" ? `${c.title}: ${options["what"]}` : c.title) : id, caller: ctx.caller, ...(ctx.agent ? { agent: ctx.agent } : {}), ...(ctx.where ? { where: ctx.where } : {}),
      ok: r.ok, ...(r.ok ? {} : { error: r.error }), ...(keep && Object.keys(options).length ? { options } : {}),
      repeatable: !!c && c.record !== false && keep && c.kind !== "macro",
      ids: r.ok ? [...(r.made ?? []), ...(r.changed ?? [])] : [],
    });
    if (this.activity.length > ACTIVITY_KEPT) this.activity.splice(0, this.activity.length - ACTIVITY_KEPT);
    this.activityListeners.forEach((fn) => fn());
  }

  /** `execute`, but done at once when the command is: a button's command has done its work when the click returns. */
  private start(id: string, options: Options, ctx: RunContext): Result | Promise<Result> {
    const was = this.get(id); // (as it was when it ran: a command of a moment, text.format while text is edited, may be gone when it is done)
    const r = this.startRun(id, options, ctx);
    if (r instanceof Promise) void r.then((x) => this.note(id, options, ctx, x, was));
    else this.note(id, options, ctx, r, was);
    return r;
  }
  private startRun(id: string, options: Options, ctx: RunContext): Result | Promise<Result> {
    const c = this.get(id);
    if (!c) {
      const suggest = closest(id, this.all().map((x) => x.id));
      return { ok: false, error: `There is no command "${id}".${suggest.length ? ` Did you mean ${suggest.map((s) => `"${s}"`).join(", ")}?` : ""}`, suggest };
    }
    const bad = checkOptions(optionsOf(c), options, c);
    if (bad) return { ok: false, error: bad };
    if (this.expander && Array.isArray(options["ids"])) options = { ...options, ids: this.expandIds(options["ids"] as string[]) };
    // (a command of the selection given ids: run on those items, as if they were selected, and the selection is put back)
    if (targets(c) && options["ids"] !== undefined) {
      if (!this.targeter) return { ok: false, error: `"${c.title}" works on the selection here: leave out ids.` };
      const { ids, ...rest } = options;
      return this.targeter(ids as string[], () => this.checkedRun(c, rest, ctx));
    }
    return this.checkedRun(c, options, ctx);
  }
  private checkedRun(c: ResolvedCommand, options: Options, ctx: RunContext): Result | Promise<Result> {
    const reason = this.reasonOf(c, options);
    if (reason) return { ok: false, error: reason };
    const risk = c.risk ?? "edit";
    if (ctx.caller === "agent") {
      if (c.paletteOnly) return { ok: false, error: `"${c.title}" is a control of the bar: run its command (${c.paletteOf ?? "see command_list"}).` };
      if (risk === "refused") return { ok: false, error: `"${c.title}" can only be done by the person, in the app.` };
      if (this.readOnlyCallers && risk !== "read") return { ok: false, error: "Outside callers may only read now (Settings: the connection is read-only)." };
      const files = reachesFiles(c, options), asks = risk === "confirm" && !c.asks;
      if (files || asks || c.asksFor) return (async (): Promise<Result> => {
        for (const ask of [files && this.askFiles, (asks || (await c.asksFor?.(options, ctx))) && this.askRisky]) {
          const said = ask && (await ask(c, options, ctx));
          if (said && said !== true) return { ok: false, error: said };
        }
        return ctx.stage ? ctx.stage(() => this.perform(c, options, ctx)) : this.perform(c, options, ctx);
      })();
    }
    return this.perform(c, options, ctx);
  }

  private readonly askFiles = async (c: ResolvedCommand, _o: Options, ctx: RunContext): Promise<true | string> => {
    const said = await (this.fileAsker?.(c, ctx.agent ?? "") ?? Promise.resolve(false)).catch(() => false);
    return said === "waiting" ? waitingFor(c) : said || FILES_REFUSED(c);
  };
  private readonly askRisky = async (c: ResolvedCommand, o: Options, ctx: RunContext): Promise<true | string> => {
    const said = await (this.confirmer?.(c, o, ctx.caller, ctx.agent ?? "") ?? Promise.resolve(false)).catch(() => false);
    return said === "waiting" ? waitingFor(c) : said || `The person did not allow "${c.title}".`;
  };

  private perform(c: ResolvedCommand, options: Options, ctx: RunContext): Result | Promise<Result> {
    // (the person reads what failed; where it failed goes to the console, never into a notice: a stack names files on the computer)
    const fail = (e: unknown): Result => {
      console.warn(`"${c.id}" failed`, e);
      return { ok: false, error: `"${c.title}" failed: ${(e as Error)?.message ?? String(e)}` };
    };
    const done = (r: Result | void): Result => {
      const result = r ?? { ok: true };
      if (result.ok) this.listeners.forEach((fn) => fn(c, options, ctx));
      return result;
    };
    // (running until its work is done, a promise's too: what it writes is a command's, commandGuard)
    this.started++;
    commandGuard.begin();
    let pending = false;
    try {
      if (c.exec) {
        const r = c.exec(options, ctx);
        if (r instanceof Promise) {
          pending = true;
          return r.then(done, fail).finally(() => commandGuard.end(c.id));
        }
        return done(r);
      }
      if (c.takes) {
        const value = options[c.takes.option ?? "value"];
        if (typeof value !== "string") return { ok: false, error: `"${c.title}" needs its "${c.takes.option ?? "value"}".` };
        c.takes.run(value);
        return done(undefined);
      }
      if (c.run) {
        c.run();
        return done(undefined);
      }
      return { ok: false, error: `"${c.title}" does nothing yet.` };
    } catch (e) {
      return fail(e);
    } finally {
      if (!pending) commandGuard.end(c.id);
    }
  }

  /** Several commands in order; stops at the first that fails unless `stopOnError` is false. Not one undo step: what ran stays. */
  async batch(steps: ReadonlyArray<{ id: string; options?: Options }>, ctx: RunContext, stopOnError = true, /** Told after each step; false: stop there. */ each?: (r: Result, step: number) => boolean | void): Promise<{ ok: boolean; completed: number; results: Result[] }> {
    const results: Result[] = [];
    for (const s of steps.slice(0, MAX_BATCH)) {
      const r = await this.execute(s.id, s.options ?? {}, ctx);
      results.push(r);
      if (each?.(r, results.length) === false || (!r.ok && stopOnError)) break;
    }
    if (steps.length > MAX_BATCH) results.push({ ok: false, error: `A batch has at most ${MAX_BATCH} steps.` });
    return { ok: results.every((r) => r.ok), completed: results.filter((r) => r.ok).length, results };
  }

  /**
   * Run a command now, without waiting (a button, a menu row, a key). The old form: true when it was found and could run. Its result,
   * when it fails, is shown by `onFail`.
   */
  run(id: string, arg?: string, caller: Caller = "ui"): boolean {
    const c = this.get(id);
    if (!c || (c.takes && arg === undefined)) return false;
    return this.press(id, arg === undefined ? {} : { [c.takes?.option ?? "value"]: arg }, caller);
  }

  /** Run a command now with these options (a button, a menu row, a key): false when it is not there or cannot run now; a failure is told to `onFail`. */
  press(id: string, options: Options = {}, caller: Caller = "ui"): boolean {
    const c = this.get(id);
    if (!c || this.reasonOf(c)) return false;
    const told = (r: Result): void => {
      if (!r.ok) this.failListeners.forEach((fn) => fn(c, r.error));
    };
    const r = this.start(id, options, { caller });
    if (r instanceof Promise) void r.then(told);
    else told(r);
    return true;
  }

  private readonly listeners = new Set<(c: ResolvedCommand, options: Options, ctx: RunContext) => void>();
  private readonly failListeners = new Set<(c: ResolvedCommand, error: string) => void>();

  /** Told after every command that ran (the palette's recents and the macro recorder listen). */
  onRun(fn: (c: ResolvedCommand, options: Options, ctx: RunContext) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Told when a command run without waiting failed (the app shows the error as a notice). */
  onFail(fn: (c: ResolvedCommand, error: string) => void): () => void {
    this.failListeners.add(fn);
    return () => this.failListeners.delete(fn);
  }

  /** The kinds there are now, with how many commands each has (what `@` offers). */
  kinds(): Array<{ kind: string; count: number }> {
    const counts = new Map<string, number>();
    for (const c of this.all()) if (this.reasonOf(c) === null) for (const k of c.kinds ?? [c.kind]) counts.set(k, (counts.get(k) ?? 0) + 1);
    return [...counts].map(([kind, count]) => ({ kind, count })).sort((a, b) => a.kind.localeCompare(b.kind));
  }
}

/** The one registry of the app: every part adds its commands here, every caller runs them from here. */
export const commands = new CommandRegistry();

/** Run a command of the app by id now (a button, a menu row): the one call a click handler makes (`check:commands`). */
export const runCommand = (id: string, options: Options = {}, caller: Caller = "ui"): Promise<Result> => commands.execute(id, options, { caller });

/** Run a command of the app now, without waiting (what a click handler or a key does): false when it cannot run now. */
/** One entry of what was done (`CommandRegistry.activity`). */
export interface ActivityEntry {
  /** Its number, never reused (the list keeps the last ACTIVITY_KEPT). */
  n: number;
  at: number;
  id: string;
  title: string;
  caller: Caller;
  /** An AI agent's name, as its program gives it. */
  agent?: string;
  /** The canvas it worked on, by name. */
  where?: string;
  ok: boolean;
  error?: string;
  options?: Options;
  /** It can be run again or kept in a macro (a command that records, with plain options). */
  repeatable: boolean;
  /** What it made or changed (canvas items, library files). */
  ids: string[];
}
export const ACTIVITY_KEPT = 500;
/** What `activity.clear` takes out: whose (all, yours, the agents'), and which (all, the last `minutes`, or older than that). */
export function clearWhich(e: Pick<ActivityEntry, "caller" | "at">, whose: "all" | "you" | "agents", which: "all" | "recent" | "older", minutes: number, now = Date.now()): boolean {
  if (whose !== "all" && (whose === "agents") !== (e.caller === "agent")) return false;
  const recent = now - e.at <= minutes * 60_000;
  return which === "all" || (which === "recent" ? recent : !recent);
}
/** Options a list can keep: plain values only (an in-page file, event or object is the moment's, never a step to replay). */
export function plainOptions(o: Options): boolean {
  try {
    return JSON.stringify(JSON.parse(JSON.stringify(o))) === JSON.stringify(o) && !Object.values(o).some((v) => typeof v === "object" && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype);
  } catch {
    return false;
  }
}

export const pressCommand = (id: string, options: Options = {}, caller: Caller = "ui"): boolean => commands.press(id, options, caller);

export const MAX_BATCH = 256;

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The options of a command: its own, or the one value a `takes` command asks for. */
/** A command of the selection that does not name its items itself: it takes `ids` all the same (B28). */
const targets = (c: Command): boolean => (c.kind === "selection" || !!c.onItems) && !(c.options ?? []).some((o) => o.name === "ids");
const IDS_OPTION: OptionSpec = { name: "ids", type: "ids", doc: "the items to act on, or groups by their ids (default: the selection); the selection stays as it is" };
/** Runs `run` with `ids` as the selection, then puts the selection back. */
export type Targeter = (ids: readonly string[], run: () => Result | Promise<Result>) => Result | Promise<Result>;

export function optionsOf(c: Command): readonly OptionSpec[] {
  if (targets(c)) return [...(c.options ?? (c.takes ? [{ name: c.takes.option ?? "value", type: "text", doc: c.takes.prompt, required: true } as OptionSpec] : [])), IDS_OPTION];
  if (c.options) return c.options;
  if (c.takes) return [{ name: c.takes.option ?? "value", type: "text", doc: c.takes.prompt, required: true }];
  return [];
}

/** What is wrong with these options for this command, or null when they fit. */
export function checkOptions(spec: readonly OptionSpec[], options: Options, c: Command): string | null {
  if (options === null || typeof options !== "object" || Array.isArray(options)) return `The options of "${c.title}" are a set of named values.`;
  const known = new Set(spec.map((o) => o.name));
  for (const k of Object.keys(options)) if (!known.has(k)) return `"${c.title}" has no option "${k}".${spec.length ? ` It takes: ${spec.map((o) => o.name).join(", ")}.` : " It takes none."}`;
  for (const o of spec) {
    const v = options[o.name];
    if (v === undefined || v === null) {
      if (o.required) return `"${c.title}" needs "${o.name}" (${o.doc}).`;
      continue;
    }
    const wrong = (what: string): string => `"${o.name}" of "${c.title}" is ${what}.`;
    switch (o.type) {
      case "text":
      case "id":
        if (typeof v !== "string") return wrong("text");
        if (v.length > 100_000) return wrong("too long");
        break;
      case "colour":
        if (typeof v !== "string" || !/^(#[0-9a-f]{3,8}|oklch\([^)]*\)|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(v.trim())) return wrong("a colour (#rrggbb)");
        break;
      case "number":
        if (typeof v !== "number" || !Number.isFinite(v)) return wrong("a number");
        if (o.min !== undefined && v < o.min) return wrong(`at least ${o.min}`);
        if (o.max !== undefined && v > o.max) return wrong(`at most ${o.max}`);
        break;
      case "boolean":
        if (typeof v !== "boolean") return wrong("true or false");
        break;
      case "choice":
        if (typeof v !== "string" || !(o.choices ?? []).includes(v)) return wrong(`one of ${(o.choices ?? []).join(", ")}`);
        break;
      case "ids":
        if (!Array.isArray(v) || v.length > 100_000 || !v.every((x) => typeof x === "string")) return wrong("a list of ids");
        break;
      case "json":
        break;
    }
  }
  return null;
}

/** Up to three ids close to a mistyped one (by edit distance, and ids that contain it). */
export function closest(id: string, ids: readonly string[]): string[] {
  const q = id.toLowerCase();
  return ids
    .map((x) => ({ x, d: x.toLowerCase().includes(q) || q.includes(x.toLowerCase()) ? 0 : distance(q, x.toLowerCase()) }))
    .filter((s) => s.d <= Math.max(2, Math.floor(q.length / 3)))
    .sort((a, b) => a.d - b.d || a.x.length - b.x.length)
    .slice(0, 3)
    .map((s) => s.x);
}

function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 8) return 99;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length]!;
}

/** The `@keyword` of a command: its own, else its group in lower case as one word. */
export const kindOf = (c: Command): string => c.kind ?? slug(c.group).split("-")[0]!;

export interface ParsedQuery {
  /** The kind typed with `@` (`@settings theme`), as typed so far; null when there is none. */
  kind: string | null;
  /** The words after the kind. */
  words: string[];
  /** The query is only the kind being typed (`@set`): offer the kinds instead of commands. */
  choosing: boolean;
}

export function parseQuery(query: string): ParsedQuery {
  const q = query.trimStart();
  const m = /^@(\S*)(\s*)(.*)$/.exec(q);
  if (!m) return { kind: null, words: q.toLowerCase().split(/\s+/).filter(Boolean), choosing: false };
  return { kind: m[1]!.toLowerCase(), words: m[3]!.toLowerCase().split(/\s+/).filter(Boolean), choosing: m[2] === "" };
}

const usable = (c: Command): boolean => {
  try {
    return c.why ? c.why() === null : !c.enabled || c.enabled();
  } catch {
    return false;
  }
};

/**
 * The commands that match `query`, best first. `@kind` narrows to a kind (its start is enough: `@set`); the other words must each be in
 * the group, title or extra words. A title that starts with a word scores best, then shorter titles; with no words the order stays as listed.
 */
export function findCommands(all: readonly Command[], query: string): Command[] {
  const { kind, words } = parseQuery(query);
  const scored: Array<{ c: Command; score: number }> = [];
  for (const c of all) {
    if (!usable(c)) continue;
    if (c.unlisted || (c.quiet && !kind)) continue;
    if (!c.takes && c.options?.some((o) => o.required)) continue; // (the palette asks for one value at most: a command that needs more is for a caller that gives them)
    if (kind !== null && kind !== "" && ![kindOf(c), ...(c.kinds ?? [])].some((k) => k.startsWith(kind)) && !c.group.toLowerCase().startsWith(kind)) continue;
    const title = c.title.toLowerCase();
    const hay = `${c.group} ${c.title} ${c.words ?? ""}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) continue;
    let score = 0;
    for (const w of words) score += title.startsWith(w) ? 3 : title.includes(` ${w}`) ? 2 : title.includes(w) ? 1 : 0;
    scored.push({ c, score: score * 100 - title.length });
  }
  return (words.length ? scored.sort((a, b) => b.score - a.score) : scored).map((s) => s.c);
}
