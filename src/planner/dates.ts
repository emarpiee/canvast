/**
 * Days and times of the planner (notes, tasks, boards, calendars): a day is its local date written `YYYY-MM-DD`, a time `HH:mm`, as the
 * files write them, so a day never moves with a time zone. And the quick add: a task typed in plain words ("Ink page 4 tomorrow 9am
 * !high every week") read into its words and its date, time, priority and repeat.
 */

/** A local day, `YYYY-MM-DD`. */
export type Day = string;

const pad = (n: number, w = 2): string => String(n).padStart(w, "0");

export const isDay = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(dateOf(s).getTime()) && dayOf(dateOf(s)) === s;
export const isTime = (s: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export const dayOf = (d: Date): Day => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const timeOf = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** The day's local midnight. */
export const dateOf = (day: Day): Date => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
/** A day and time as a moment (local). */
export const momentOf = (day: Day, time = "00:00"): number => {
  const [h, m] = time.split(":").map(Number) as [number, number];
  const d = dateOf(day);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};
export const addDays = (day: Day, n: number): Day => {
  const d = dateOf(day);
  d.setDate(d.getDate() + n);
  return dayOf(d);
};
/** The same day `n` months on (the 31st of a shorter month: its last day). */
export const addMonths = (day: Day, n: number): Day => {
  const d = dateOf(day), want = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(want, last));
  return dayOf(d);
};
export const daysBetween = (a: Day, b: Day): number => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 86_400_000);
/** 0 Sunday … 6 Saturday. */
export const weekdayOf = (day: Day): number => dateOf(day).getDay();
export const today = (now = Date.now()): Day => dayOf(new Date(now));

/** The 42 days a month page shows (six weeks), starting on `weekStart` (0 Sunday, 1 Monday). */
export function monthGrid(year: number, month: number, weekStart = 1): Day[] {
  const first = new Date(year, month, 1);
  const back = (first.getDay() - weekStart + 7) % 7;
  const start = dayOf(new Date(year, month, 1 - back));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}
/** The seven days of the week holding `day`. */
export const weekOf = (day: Day, weekStart = 1): Day[] => {
  const start = addDays(day, -((weekdayOf(day) - weekStart + 7) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
};

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** A day in words, near ones by name: "Today", "Tomorrow", "Yesterday", "Mon 21 Dec", with the year when it is not this one. */
export function dayWords(day: Day, now = Date.now()): string {
  const t = today(now), n = daysBetween(t, day);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  const d = dateOf(day);
  const words = `${WEEKDAYS[d.getDay()]!.slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()]!.slice(0, 3)}`;
  return d.getFullYear() === new Date(now).getFullYear() ? words : `${words} ${d.getFullYear()}`;
}

/** A time in words as the clock reads it ("9:30"), 24-hour. */
export const timeWords = (time: string): string => time.replace(/^0(\d)/, "$1");

export type Priority = 0 | 1 | 2 | 3;
export type RepeatUnit = "day" | "week" | "month" | "year";
/** A repeat: every `n` units, or every weekday (Monday to Friday). */
export interface Repeat {
  every: number;
  unit: RepeatUnit | "weekday";
  /** Counted from the day it is done, not from its own day (Obsidian's "when done"). */
  whenDone?: boolean;
}

export const repeatWords = (r: Repeat): string =>
  (r.unit === "weekday" ? "every weekday" : r.every === 1 ? `every ${r.unit}` : `every ${r.every} ${r.unit}s`) + (r.whenDone ? " when done" : "");

/** Reads "every day", "every 2 weeks", "every weekday", "daily", "weekly", "monthly", "yearly". */
export function parseRepeat(s: string): Repeat | null {
  const all = s.trim().toLowerCase();
  const t = all.replace(/\s+when done$/, "");
  const r = readRepeat(t);
  return r && t !== all ? { ...r, whenDone: true } : r;
}
function readRepeat(t: string): Repeat | null {
  const one: Record<string, RepeatUnit> = { daily: "day", weekly: "week", monthly: "month", yearly: "year", annually: "year" };
  if (one[t]) return { every: 1, unit: one[t]! };
  if (/^every week ?days?$/.test(t)) return { every: 1, unit: "weekday" };
  const m = /^every\s+(?:(\d{1,3})\s+)?(day|week|month|year)s?$/.exec(t);
  if (!m) return null;
  const every = m[1] ? Number(m[1]) : 1;
  return every >= 1 ? { every, unit: m[2] as RepeatUnit } : null;
}

/** The next day of a repeat after `day`. */
export function nextRepeat(day: Day, r: Repeat): Day {
  if (r.unit === "weekday") {
    let d = addDays(day, 1);
    while (weekdayOf(d) === 0 || weekdayOf(d) === 6) d = addDays(d, 1);
    return d;
  }
  if (r.unit === "day") return addDays(day, r.every);
  if (r.unit === "week") return addDays(day, 7 * r.every);
  return addMonths(day, r.unit === "month" ? r.every : 12 * r.every);
}

/** What a quick add says. */
export interface QuickTask {
  /** Its words, the date and time words taken out. */
  text: string;
  due?: Day;
  time?: string;
  priority: Priority;
  repeat?: Repeat;
}

const AMBIGUOUS_DAYS = new Set(["sun", "sat", "wed", "mon"]);
const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTH_NAMES = MONTHS.map((m) => m.toLowerCase());
const monthIndex = (w: string): number => MONTH_NAMES.findIndex((m) => w.length >= 3 && m.startsWith(w));
const dayIndex = (w: string): number => DAY_NAMES.findIndex((d) => w.length >= 3 && d.startsWith(w));

/**
 * A task typed in plain words. Understood anywhere in it: today, tonight, tomorrow (tmr), yesterday, a weekday ("fri", "next monday"),
 * "next week", "in 3 days" (weeks, months), "2026-12-20", "20 dec", "dec 20"; a time ("9am", "9:30", "21:00", "at 9", "noon"); a
 * priority ("!high", "!medium", "!low", or "!!!", "!!", "!"); a repeat ("every week", "every 2 days", "every weekday", "daily").
 * What is understood is taken out of the words; the rest is the task.
 */
export function parseQuick(input: string, now = Date.now()): QuickTask {
  let s = ` ${input.trim()} `;
  const t = today(now);
  const out: QuickTask = { text: "", priority: 0 };
  /** The first match `fn` accepts is taken out of the words (one not accepted, "page 4" for "dec 4", lets the search go on). */
  const take = (re: RegExp, fn: (m: RegExpExecArray) => boolean): void => {
    const g = new RegExp(re.source, re.flags + "g");
    for (let m = g.exec(s); m; m = g.exec(s)) {
      if (fn(m)) return void (s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length));
      g.lastIndex = m.index + 1;
    }
  };
  // repeat first ("every monday" is a repeat, not a date)
  take(/\s(every\s+(?:\d{1,3}\s+)?(?:days?|weeks?|months?|years?)|every\s+week ?days?|daily|weekly|monthly|yearly)(?=\s)/i, (m) => {
    const r = parseRepeat(m[1]!);
    return r ? ((out.repeat = r), true) : false;
  });
  take(/\s(?:priority\s+)?!(high|medium|med|low|!!|!|)(?=\s)/i, (m) => {
    const w = m[1]!.toLowerCase();
    out.priority = w === "high" || w === "!!" ? 3 : w === "medium" || w === "med" || w === "!" ? 2 : 1;
    return true;
  });
  // times
  take(/\s(?:at\s+)?(noon|midnight)(?=\s)/i, (m) => ((out.time = m[1]!.toLowerCase() === "noon" ? "12:00" : "00:00"), true));
  take(/\s(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm)(?=\s)/i, (m) => {
    let h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (h < 1 || h > 12 || min > 59) return false;
    if (m[3]!.toLowerCase() === "pm" && h !== 12) h += 12;
    if (m[3]!.toLowerCase() === "am" && h === 12) h = 0;
    out.time = `${pad(h)}:${pad(min)}`;
    return true;
  });
  if (!out.time)
    take(/\s(?:at\s+)?([01]?\d|2[0-3])[:.]([0-5]\d)(?=\s)/i, (m) => ((out.time = `${pad(Number(m[1]))}:${m[2]}`), true));
  if (!out.time) take(/\sat\s+([01]?\d|2[0-3])(?=\s)/i, (m) => ((out.time = `${pad(Number(m[1]))}:00`), true));
  // days
  take(/\s(\d{4}-\d{2}-\d{2})(?=\s)/, (m) => (isDay(m[1]!) ? ((out.due = m[1]!), true) : false));
  if (!out.due)
    take(/\s(today|tonight|tomorrow|tmr|tmrw|yesterday)(?=\s)/i, (m) => {
      const w = m[1]!.toLowerCase();
      out.due = w === "yesterday" ? addDays(t, -1) : w.startsWith("t") && w !== "today" && w !== "tonight" ? addDays(t, 1) : t;
      if (w === "tonight" && !out.time) out.time = "20:00";
      return true;
    });
  if (!out.due) take(/\snext\s+week(?=\s)/i, () => ((out.due = addDays(t, 7 - ((weekdayOf(t) + 6) % 7))), true));
  if (!out.due)
    take(/\sin\s+(\d{1,3})\s+(day|week|month)s?(?=\s)/i, (m) => {
      const n = Number(m[1]), u = m[2]!.toLowerCase();
      out.due = u === "day" ? addDays(t, n) : u === "week" ? addDays(t, 7 * n) : addMonths(t, n);
      return true;
    });
  if (!out.due)
    take(/\s(next\s+|on\s+|this\s+)?([a-z]{3,9})(?=\s)/i, (m) => {
      const w = m[2]!.toLowerCase();
      const i = dayIndex(w);
      if (i < 0 || !DAY_NAMES[i]!.startsWith(w)) return false;
      // ("the sun", "I sat", "wed", "mon": words of their own; a day only with "on", "next" or "this", or written whole)
      if (!m[1] && AMBIGUOUS_DAYS.has(w)) return false;
      let n = (i - weekdayOf(t) + 7) % 7 || 7;
      if (m[1]?.trim().toLowerCase() === "next" && n < 7) n += 7;
      out.due = addDays(t, n);
      return true;
    });
  if (!out.due) {
    const dated = (d: number, mon: number, y?: number): boolean => {
      const now0 = new Date(now);
      let year = y ?? now0.getFullYear();
      let day = `${pad(year, 4)}-${pad(mon + 1)}-${pad(d)}`;
      if (!isDay(day)) return false;
      if (y === undefined && day < t) day = `${pad(++year, 4)}-${pad(mon + 1)}-${pad(d)}`; // ("20 jan" in December: next January)
      out.due = day;
      return true;
    };
    take(/\s(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?(?:\s+(\d{4}))?(?=\s)/i, (m) => {
      const mon = monthIndex(m[2]!.toLowerCase());
      return mon >= 0 && MONTH_NAMES[mon]!.startsWith(m[2]!.toLowerCase()) && dated(Number(m[1]), mon, m[3] ? Number(m[3]) : undefined);
    });
    if (!out.due)
      take(/\s([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?(?=\s)/i, (m) => {
        const mon = monthIndex(m[1]!.toLowerCase());
        return mon >= 0 && MONTH_NAMES[mon]!.startsWith(m[1]!.toLowerCase()) && dated(Number(m[2]), mon, m[3] ? Number(m[3]) : undefined);
      });
  }
  if (out.time && !out.due) out.due = momentOf(t, out.time) < now ? addDays(t, 1) : t; // (a time alone: the next one)
  if (out.repeat && !out.due) out.due = t;
  out.text = s.replace(/\s+/g, " ").trim();
  return out;
}

/** The day a note's name or first heading says, as a day's note writes it. */
export function dayOfNote(title: string, body: string): Day | undefined {
  if (isDay(title)) return title;
  const h = /^#\s+(.+)$/m.exec(body)?.[1]?.trim() ?? "";
  if (isDay(h)) return h;
  const m = /^(?:[A-Za-z]+,?\s+)?(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(h);
  const month = m ? MONTHS.findIndex((x) => x.toLowerCase() === m[2]!.toLowerCase()) : -1;
  return m && month >= 0 ? dayOf(new Date(Number(m[3]), month, Number(m[1]))) : undefined;
}
