import { systemNotify } from "../ui/system-notify";
import { internal } from "../commands/guard";
import { pressCommand } from "../commands/registry";
import { setSetting } from "../commands/settings-commands";
import { desktopBridge } from "../storage/desktop-bridge";
import type { Notices } from "../ui/notices";
import { ICONS } from "../ui/icons";
import { openMoreMenu } from "../ui/more-menu";
import { type Alarm, alarmsBetween } from "./alarm-times";
import { isDone } from "./tasks";
import { dayWords, dayOf, timeOf } from "./dates";
import type { PlannerStore } from "./store";

/**
 * The alarm clock of the Notes view. Every half minute (and when the window comes back, and when a file changes) it looks for the reminders
 * due since it last looked (tasks' ⏰, events' reminders, alarms snoozed): each rings once, as a card that stays until it is answered
 * (Snooze, Done for a task, Open, or its ×), with a soft chime (Settings > Notes > Alarm sound), and as the system's notification when
 * Settings > Notes > Desktop alarms is on (the desktop app's own; in a browser, its notifications once allowed). Alarms due while the app
 * was closed ring when it opens, up to a day late, marked as missed. What rang and what is snoozed is kept on this device.
 */

interface Snoozed {
  until: number;
  alarm: Alarm;
}
interface State {
  /** When it last looked (ms). */
  last: number;
  /** Alarms rung: id → when. */
  rung: Record<string, number>;
  snoozed: Record<string, Snoozed>;
}

const LOOK_EVERY = 30_000;
const MISSED_AT_MOST = 24 * 3600_000;
const KEEP_RUNG = 3 * 24 * 3600_000;
export const SNOOZES: ReadonlyArray<[number, string]> = [[5, "5 minutes"], [10, "10 minutes"], [30, "30 minutes"], [60, "1 hour"], [180, "3 hours"], [24 * 60, "Tomorrow"]];

export class AlarmClock {
  private state: State;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** The alarms showing (as notices), by id. */
  private readonly shown = new Map<string, Alarm>();
  private stop: (() => void) | null = null;
  private title = document.title;

  constructor(private readonly store: PlannerStore, private readonly notices: Notices) {
    this.state = this.readState();
  }

  private readState(): State {
    try {
      const s = JSON.parse(this.store.deps.settings.get("planner.alarmState") || "{}") as Partial<State>;
      return { last: typeof s.last === "number" ? s.last : Date.now(), rung: s.rung ?? {}, snoozed: s.snoozed ?? {} };
    } catch {
      return { last: Date.now(), rung: {}, snoozed: {} };
    }
  }
  private save(): void {
    const now = Date.now();
    for (const [k, at] of Object.entries(this.state.rung)) if (now - at > KEEP_RUNG) delete this.state.rung[k];
    void internal("the alarms keep what rang (Notes view)", () => setSetting("planner.alarmState", JSON.stringify(this.state)));
  }

  start(): void {
    if (this.timer) return;
    this.stop = this.store.subscribe(() => this.look());
    this.timer = setInterval(() => this.look(), LOOK_EVERY);
    document.addEventListener("visibilitychange", this.onVisible); // view-state: (looks for alarms when the window is back; its title back too)
    // (the notes are first read once the app has opened, not while it opens)
    this.first = setTimeout(() => void this.store.refresh().then(() => this.timer && this.look()), 3000);
  }
  private first: ReturnType<typeof setTimeout> | undefined;
  end(): void {
    clearTimeout(this.first);
    clearTimeout(this.exact);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.stop?.();
    this.stop = null;
    document.removeEventListener("visibilitychange", this.onVisible);
    for (const id of this.shown.keys()) this.notices.close(id);
    this.shown.clear();
    this.flashTitle(false);
  }
  private readonly onVisible = (): void => {
    if (!document.hidden) this.flashTitle(false);
    this.look();
  };

  /** Ring what is due. */
  look(): void {
    if (!this.store.ready || !this.store.deps.settings.get("planner.alarms")) return;
    const now = Date.now();
    const settled = this.settleDone();
    const from = Math.max(this.state.last, now - MISSED_AT_MOST);
    const src = { tasks: this.store.rows.filter((r) => r.kind !== "calendar").map((r) => ({ hash: r.hash, name: r.name, tasks: this.store.tasksOf(r.hash) })), calendars: this.store.calendars().map((c) => ({ hash: c.row.hash, calendar: c.calendar })) };
    const due = alarmsBetween(src, from, now).filter((a) => !this.state.rung[a.id]);
    for (const [id, s] of Object.entries(this.state.snoozed))
      if (s.until <= now) {
        delete this.state.snoozed[id];
        due.push({ ...s.alarm, at: s.until });
      }
    const changed = settled || due.length > 0 || now - this.state.last > LOOK_EVERY * 4;
    this.state.last = now;
    for (const a of due) {
      this.state.rung[a.id] = now;
      this.ring(a, now - a.at > 2 * LOOK_EVERY + 5000);
    }
    if (changed) this.save();
    this.aim();
  }
  /** Whether a task alarm's task is done now (ticked or dropped, in its note); false when it is not, or is no longer there to tell. */
  private taskDone(a: Alarm): boolean {
    if (a.kind !== "task" || !a.task) return false;
    const [, text, when] = /^task\|(.*)\|([^|]*)$/.exec(a.id) ?? [];
    return this.store.tasksOf(a.hash).some((t) => isDone(t) && t.text === (text ?? a.title) && (!t.remind || `${t.remind.day} ${t.remind.time}` === when));
  }
  /** Snoozed alarms of tasks done since: they no longer ring, and a notice says so (each once). Whether any was taken out. */
  private settleDone(): boolean {
    const done = Object.entries(this.state.snoozed).filter(([, s]) => this.taskDone(s.alarm));
    for (const [id, s] of done) {
      delete this.state.snoozed[id];
      this.notices.push({ kind: "info", text: `Snoozed alarm cancelled: ${s.alarm.title}`, detail: "The task is done, so it will not ring again" });
    }
    return done.length > 0;
  }

  /** A timer at the next alarm, so it rings on its minute (the look every half minute stays, for a computer that slept). */
  private exact: ReturnType<typeof setTimeout> | undefined;
  private aim(): void {
    clearTimeout(this.exact);
    const next = this.timer ? this.upcoming(24)[0] : undefined;
    if (next) this.exact = setTimeout(() => this.look(), Math.max(0, next.at - Date.now()) + 50);
  }

  /** The upcoming alarms (for the view's list): the next ones within `hours`. */
  upcoming(hours = 48): Alarm[] {
    const now = Date.now();
    const src = { tasks: this.store.rows.filter((r) => r.kind !== "calendar").map((r) => ({ hash: r.hash, name: r.name, tasks: this.store.tasksOf(r.hash) })), calendars: this.store.calendars().map((c) => ({ hash: c.row.hash, calendar: c.calendar })) };
    return [...alarmsBetween(src, now, now + hours * 3600_000), ...Object.values(this.state.snoozed).filter((s) => !this.taskDone(s.alarm)).map((s) => ({ ...s.alarm, at: s.until }))].sort((a, b) => a.at - b.at);
  }

  ring(a: Alarm, missed = false): void {
    const when = `${dayWords(dayOf(new Date(a.at)))} ${timeOf(new Date(a.at))}`;
    this.shown.set(a.id, a);
    this.notices.push({
      id: `alarm:${a.id}`,
      kind: "info",
      icon: ICONS.bell,
      stay: true,
      text: a.title,
      detail: [missed ? `Missed: ${when}` : when, a.detail].filter(Boolean).join(" · "),
      actions: [
        { label: "Snooze", command: "planner.snooze", title: "Ring again later", menu: true, run: (b) => (openMoreMenu(b, SNOOZES.map(([min, label]) => ({ label, hint: min >= 1440 ? "Ring again in a day" : `Ring again in ${label}`, icon: ICONS.bell, command: "planner.snooze", run: () => void pressCommand("planner.snooze", { id: a.id, minutes: min }) })), "Snooze"), "keep") },
        ...(a.task ? [{ label: "Done", command: "planner.setTask", title: "Tick the task", run: () => (pressCommand("planner.setTask", { note: a.hash, line: a.task!.line, raw: a.task!.raw, status: "x" }), this.forget(a.id)) }] : []),
        ...(a.hash ? [{ label: "Open", command: "go.notes", title: a.kind === "task" ? "Open its note" : "Show its day in the calendar", run: () => (pressCommand("go.notes", { open: a.hash, ...(a.day ? { tab: "calendar", day: a.day } : {}) }), this.forget(a.id)) }] : []),
      ],
      dismiss: { command: "planner.dismiss", run: () => void pressCommand("planner.dismiss", { id: a.id }) },
    });
    if (this.store.deps.settings.get("planner.sound")) chime();
    if (document.hidden) this.flashTitle(true, a.title);
    if (this.store.deps.settings.get("planner.systemAlarms")) void systemNotify(`⏰ ${a.title}`, [missed ? "Missed" : "", a.detail].filter(Boolean).join(" · "));
  }

  /** The alarm's notice went (answered): it is no longer showing. */
  private forget(id: string): void {
    this.shown.delete(id);
    if (!this.shown.size) this.flashTitle(false);
  }
  close(id: string): void {
    this.notices.close(`alarm:${id}`);
    this.forget(id);
  }
  snooze(id: string, minutes: number): boolean {
    const alarm = this.shown.get(id) ?? this.state.snoozed[id]?.alarm;
    if (!alarm) return false;
    this.state.snoozed[id] = { until: Date.now() + minutes * 60_000, alarm };
    this.save();
    this.close(id);
    return true;
  }
  dismiss(id: string): boolean {
    const had = this.shown.has(id) || !!this.state.snoozed[id];
    delete this.state.snoozed[id];
    this.save();
    this.close(id);
    return had;
  }
  /** Ring a sample alarm now (Settings: Try the alarm). */
  test(): void {
    this.ring({ id: `test|${Date.now()}`, at: Date.now(), title: "This is how an alarm rings", detail: "Snooze it, open it, or dismiss it", kind: "event", hash: "" });
  }

  private flashTitle(on: boolean, what = ""): void {
    if (on) {
      if (!document.title.startsWith("⏰")) this.title = document.title;
      document.title = `⏰ ${what}`;
    } else if (document.title.startsWith("⏰")) document.title = this.title;
  }
}

/** A soft two-note chime, three times (made by the browser: no sound file). */
function chime(): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const note = (freq: number, at: number): void => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.9);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + at);
      o.stop(ctx.currentTime + at + 1);
    };
    for (let i = 0; i < 3; i++) {
      note(880, i * 1.1);
      note(1318.5, i * 1.1 + 0.18);
    }
    setTimeout(() => void ctx.close().catch(() => undefined), 4500);
  } catch {
    // (no sound: the card still shows)
  }
}

/** Ask the browser for leave to show notifications (Settings > Notes > Desktop alarms turned on in a browser). */
export async function askNotifications(): Promise<string> {
  if (desktopBridge()?.notify) return "granted";
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission !== "default") return Notification.permission;
  return Notification.requestPermission().catch(() => "denied");
}
