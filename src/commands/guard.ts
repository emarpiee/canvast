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

export const commandGuard = {
  /** A command starts (the registry). */
  begin(): void {
    running++;
  },
  /** A command's work is done. */
  end(): void {
    running = Math.max(0, running - 1);
  },
  /** Whether a command (or the app's own work) is running now. */
  get busy(): boolean {
    return running > 0;
  },
  /** Keep reports (debug builds: the tests). */
  enable(): void {
    on = true;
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
  if (found.length < 100) found.push(`${what}\n${new Error().stack?.split("\n").slice(2, 7).join("\n") ?? ""}`);
  console.error(`An edit outside a command (ADR 0205): ${what}`);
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
