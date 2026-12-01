/**
 * Every change of the person's data is made by a command (ADR 0205): this guard checks it as the app runs. The registry counts the
 * commands running (until their work is done, a promise too); every place that writes (a canvas's change, the Library's names, tags,
 * folders and properties, the workspace's boards and canvases, a setting) calls `edited`, which reports a write made while none runs.
 * What the app changes by itself, not for an action of the person's (loading, an outside change of the folder, a migration, a picture made
 * for a card), runs inside `internal` with why.
 *
 * Reports are kept only while it is on (`#debug`, so every test): `outside()` lists them and the test harness fails a test that made one.
 */
let running = 0;
let on = false;
const found: string[] = [];
/** For a report: the person's last input (its kind and what it was on) and the last command that ended, so it says where to look. */
let lastInput = "";
let lastInputAt = 0;
let lastEnded = "";
let lastEndedAt = 0;
const describe = (t: EventTarget | null): string => {
  const el = t instanceof Element ? t : null;
  if (!el) return "the window";
  const named = el.closest("[data-testid], [data-command], [aria-label], [data-action], [data-cmd]");
  const at = named ?? el;
  const a = (k: string): string | null => at.getAttribute(k);
  return `${at.tagName.toLowerCase()}${a("data-testid") ? ` testid=${a("data-testid")}` : ""}${a("data-command") ? ` command=${a("data-command")}` : ""}${a("data-action") ? ` action=${a("data-action")}` : ""}${a("data-cmd") ? ` cmd=${a("data-cmd")}` : ""}${a("aria-label") ? ` "${a("aria-label")!.slice(0, 50)}"` : ""}`;
};

export const commandGuard = {
  /** A command starts (the registry). */
  begin(): void {
    running++;
  },
  /** A command's work is done (`id`: which, for a report). */
  end(id = ""): void {
    running = Math.max(0, running - 1);
    if (id) (lastEnded = id), (lastEndedAt = performance.now());
  },
  /** Whether a command (or the app's own work) is running now. */
  get busy(): boolean {
    return running > 0;
  },
  /** Keep reports (debug builds: the tests). */
  enable(): void {
    if (on) return;
    on = true;
    if (typeof window === "undefined") return; // (no page, as in unit tests: nothing to note the last input from)
    for (const type of ["pointerdown", "pointerup", "dblclick", "keydown", "change", "drop", "paste"])
      window.addEventListener(type, (e) => void ((lastInput = `${type}${e instanceof KeyboardEvent ? ` ${e.key}` : ""} on ${describe(e.target)}`), (lastInputAt = performance.now())), { capture: true }); // view-state: (only noted, for the reports)
  },
  /** The writes made outside a command, oldest first (at most 100). */
  outside(): string[] {
    return [...found];
  },
  clear(): void {
    found.length = 0;
  },
};

/** A write of the person's data: reported when no command is running. `what` names it ("canvas: Move 2 objects", "settings: ui.zen"). */
export function edited(what: string): void {
  if (!on || running > 0) return;
  const now = performance.now();
  const where = `${lastInput ? `after ${lastInput} (${Math.round(now - lastInputAt)} ms)` : "with no input yet"}; last command ended: ${lastEnded ? `${lastEnded} (${Math.round(now - lastEndedAt)} ms)` : "none"}`;
  if (found.length < 100) found.push(`${what} | ${where}\n${new Error().stack?.split("\n").slice(2, 7).join("\n") ?? ""}`);
  console.error(`An edit outside a command (ADR 0205): ${what} | ${where}`);
}

/** What the app does by itself, not for an action of the person's (`why` says what): its writes are not reported. */
export function internal<T>(why: string, fn: () => T): T {
  void why;
  running++;
  let r: T;
  try {
    r = fn();
  } catch (e) {
    running--;
    throw e;
  }
  if (r instanceof Promise) return r.finally(() => void running--) as T;
  running--;
  return r;
}
