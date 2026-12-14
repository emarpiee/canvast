import { type Day, addDays, dayOf, momentOf } from "./dates";
import { type Calendar, occurrences } from "./ics";
import { type Task, isDone } from "./tasks";

/** A reminder that rings at a moment: a task's ⏰, or an event's reminder before one of its times. */
export interface Alarm {
  /** The same for the same reminder however its file changes around it (so a snoozed or rung one is known again). */
  id: string;
  /** When it rings (ms). */
  at: number;
  title: string;
  /** What it is about: the day and time, the place. */
  detail: string;
  kind: "task" | "event";
  /** Its note or calendar (by hash), and for a task its line, to open it or tick it from the alarm. */
  hash: string;
  task?: { line: number; raw: string };
  /** An event's day (its time that rings): Open shows that day in the calendar. */
  day?: Day;
}

export interface AlarmSource {
  /** Tasks by their note's hash and name. */
  tasks: ReadonlyArray<{ hash: string; name: string; tasks: readonly Task[] }>;
  calendars: ReadonlyArray<{ hash: string; calendar: Calendar }>;
}

const hhmm = (ms: number): string => new Date(ms).toTimeString().slice(0, 5);

/** The alarms that ring from `from` to `to` (ms), in order. */
export function alarmsBetween(src: AlarmSource, from: number, to: number): Alarm[] {
  const out: Alarm[] = [];
  for (const n of src.tasks)
    for (const t of n.tasks) {
      if (!t.remind || isDone(t)) continue;
      const at = momentOf(t.remind.day, t.remind.time);
      if (at < from || at > to) continue;
      out.push({ id: `task|${t.text}|${t.remind.day} ${t.remind.time}`, at, title: t.text, detail: n.name.replace(/\.(md|markdown|txt)$/i, ""), kind: "task", hash: n.hash, task: { line: t.line, raw: t.raw } });
    }
  // (an event's reminder can be up to days before it: its times are looked for that much later)
  const firstDay: Day = dayOf(new Date(from)), lastDay: Day = addDays(dayOf(new Date(to)), 8);
  for (const c of src.calendars)
    for (const e of c.calendar.events) {
      if (!e.alarms.length) continue;
      for (const o of occurrences(e, firstDay, lastDay)) {
        const start = momentOf(o.start, e.startTime ?? "09:00");
        for (const m of e.alarms) {
          const at = start - m * 60_000;
          if (at < from || at > to) continue;
          const when = e.startTime ? `${o.start} ${hhmm(start)}` : o.start;
          out.push({ id: `event|${e.uid}|${o.start}|${m}`, at, title: e.title || "Event", detail: [when, e.location].filter(Boolean).join(" · "), kind: "event", hash: c.hash, day: o.start });
        }
      }
    }
  return out.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}
