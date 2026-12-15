import { type Day, addDays, addMonths, dateOf, dayOf, daysBetween, isDay, isTime, momentOf, timeOf, weekdayOf } from "./dates";

/**
 * A calendar is an iCalendar file (`.ics`, RFC 5545): the format every calendar program reads and writes, so a calendar exported from
 * one is imported here as it is, and the other way. One file is one calendar, with its name (`X-WR-CALNAME`) and colour
 * (`X-CANVAST-COLOR`, or Apple's `X-APPLE-CALENDAR-COLOR`). Its events: a title, notes, a place, a start and an end (a day, or a day and
 * a time), a repeat (`RRULE`: daily, weekly on chosen days, monthly, yearly; an interval, a count or an end; `EXDATE` days left out)
 * and reminders (`VALARM`, minutes before). Times are read as the wall clock they say (a `Z` time is turned into this computer's).
 * What it does not use (time zones, to-dos, other fields) is kept and written back as it was.
 */

export type Freq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export interface Rule {
  freq: Freq;
  interval: number;
  count?: number;
  until?: Day;
  /** For WEEKLY: the weekdays, 0 Sunday … 6 Saturday. */
  byDay?: number[];
  /** For MONTHLY: the nth weekday of the month (n 1 to 4, or -1 the last; day 0 Sunday … 6 Saturday), "every 2nd Tuesday". */
  nth?: { n: number; day: number };
}

export interface CalEvent {
  uid: string;
  title: string;
  notes: string;
  location: string;
  start: Day;
  /** Absent: all day. */
  startTime?: string;
  /** The last day it covers (an all-day event of one day: its start). */
  end: Day;
  endTime?: string;
  rule?: Rule | undefined;
  /** Occurrences left out (their start days). */
  except: Day[];
  /** Reminders, minutes before its start (0: at its start). */
  alarms: number[];
  /** Its lines this file does not use, kept. */
  extra: string[];
  /** Its times were written for a time zone (or as UTC): written back as UTC, the same moment for every app. */
  utc?: boolean | undefined;
  /** One time of a repeating event changed in another app (its RECURRENCE-ID kept in `extra`): the repeating event's UID, and the day it stands for. */
  series?: string | undefined;
  instead?: Day | undefined;
  /** A repeating event's days that such a changed time stands for (not shown twice). */
  replaced?: Day[] | undefined;
}

export interface Calendar {
  name: string;
  colour: string;
  events: CalEvent[];
  /** Its own lines and parts this file does not use (VTIMEZONE, VTODO…), kept. */
  extra: string[];
}

/** Their names, in the same order. */
export const COLOUR_NAMES = ["Blue", "Red", "Green", "Orange", "Purple", "Yellow", "Teal", "Pink"] as const;
export const CALENDAR_COLOURS = ["#3e63dd", "#e5484d", "#30a46c", "#f76b15", "#8e4ec6", "#e2a336", "#0d9488", "#d6409f"] as const;

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
  raw: string;
}

const unfold = (text: string): string[] => text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
function propOf(line: string): Prop | null {
  // NAME;PARAM=a;PARAM="b:c":value
  let i = 0, inQuote = false;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ":" && !inQuote) break;
  }
  if (i >= line.length) return null;
  const head = line.slice(0, i), value = line.slice(i + 1);
  const [name, ...ps] = head.split(";");
  const params: Record<string, string> = {};
  for (const p of ps) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: name!.toUpperCase(), params, value, raw: line };
}
const unescape = (v: string): string => v.replace(/\\([\\;,nN])/g, (_m, c: string) => (c === "n" || c === "N" ? "\n" : c));
const escape = (v: string): string => v.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");

/** A date or date-time value: its day and (for a time) its wall-clock time, read in this computer's zone when it ends in Z. */
function whenOf(p: Prop): { day: Day; time?: string; utc?: true } | null {
  const v = p.value.trim();
  const d = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (d) {
    const day = `${d[1]}-${d[2]}-${d[3]}`;
    return isDay(day) ? { day } : null;
  }
  const t = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!t) return null;
  if (t[7]) {
    const at = new Date(Date.UTC(+t[1]!, +t[2]! - 1, +t[3]!, +t[4]!, +t[5]!, +t[6]!));
    return { day: dayOf(at), time: timeOf(at), utc: true };
  }
  // (a time in a named zone, as calendars from other apps write them: turned into this computer's)
  const tz = p.params["TZID"]?.replace(/^"|"$/g, "").replace(/^\//, "");
  const zoned = tz ? fromZone(+t[1]!, +t[2]!, +t[3]!, +t[4]!, +t[5]!, +t[6]!, tz) : null;
  if (zoned) return { day: dayOf(zoned), time: timeOf(zoned), utc: true };
  const day = `${t[1]}-${t[2]}-${t[3]}`, time = `${t[4]}:${t[5]}`;
  return isDay(day) && isTime(time) ? { day, time } : null;
}
/** The moment a wall-clock time in the zone `tz` is (null: a zone this system does not know, such as a Windows zone name: read as written). */
function fromZone(y: number, mo: number, d: number, h: number, mi: number, sec: number, tz: string): Date | null {
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const want = Date.UTC(y, mo - 1, d, h, mi, sec);
    let at = want;
    // (twice: the zone's offset found at a guess, then at the moment it gives, which is right across a change of the clocks)
    for (let i = 0; i < 2; i++) {
      const q = Object.fromEntries(f.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
      at += want - Date.UTC(+q["year"]!, +q["month"]! - 1, +q["day"]!, +q["hour"]!, +q["minute"]!, +q["second"]!);
    }
    return new Date(at);
  } catch {
    return null;
  }
}
const icsDay = (day: Day): string => day.replace(/-/g, "");
const icsWhen = (day: Day, time?: string, utc = false): string =>
  !time ? icsDay(day) : utc ? new Date(momentOf(day, time === "24:00" ? "00:00" : time) + (time === "24:00" ? 86_400_000 : 0)).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "") : `${icsDay(day)}T${time.replace(":", "")}00`;

/** Minutes of an ISO duration (-PT15M, P1D, -P1DT2H). */
function minutesOf(dur: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(dur.trim());
  if (!m) return null;
  const n = (+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * 1440 + +(m[4] ?? 0) * 60 + +(m[5] ?? 0) + Math.round(+(m[6] ?? 0) / 60);
  return m[1] === "-" ? -n : n;
}
const durationOf = (min: number): string => {
  const a = Math.abs(min), d = Math.floor(a / 1440), h = Math.floor((a % 1440) / 60), m = a % 60;
  return `${min > 0 ? "-" : ""}P${d ? `${d}D` : ""}${h || m || !d ? "T" : ""}${h ? `${h}H` : ""}${m || (!h && !d) ? `${m}M` : ""}`;
};

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
function ruleOf(v: string): Rule | undefined {
  const parts = Object.fromEntries(v.split(";").map((kv) => kv.split("=") as [string, string]).map(([k, x]) => [k.toUpperCase(), x ?? ""]));
  const freq = parts["FREQ"] as Freq;
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) return undefined;
  const r: Rule = { freq, interval: Math.max(1, Number(parts["INTERVAL"] ?? 1) || 1) };
  if (parts["COUNT"]) r.count = Math.max(1, Number(parts["COUNT"]) || 1);
  if (parts["UNTIL"]) {
    const w = whenOf({ name: "UNTIL", params: {}, value: parts["UNTIL"], raw: "" });
    if (w) r.until = w.day;
  }
  const nth = freq === "MONTHLY" ? /^([+-]?[1-5])(SU|MO|TU|WE|TH|FR|SA)$/i.exec(parts["BYDAY"] ?? "") : null;
  if (nth) r.nth = { n: Math.max(-1, Math.min(5, Number(nth[1]))), day: DAYS.indexOf(nth[2]!.toUpperCase()) };
  if (freq === "WEEKLY" && parts["BYDAY"]) {
    const days = parts["BYDAY"].split(",").map((d) => DAYS.indexOf(d.slice(-2).toUpperCase())).filter((d) => d >= 0);
    if (days.length) r.byDay = [...new Set(days)].sort();
  }
  return r;
}
const ruleText = (r: Rule): string =>
  [`FREQ=${r.freq}`, r.interval > 1 ? `INTERVAL=${r.interval}` : "", r.count ? `COUNT=${r.count}` : "", r.until ? `UNTIL=${icsDay(r.until)}` : "", r.byDay?.length ? `BYDAY=${r.byDay.map((d) => DAYS[d]).join(",")}` : "", r.nth ? `BYDAY=${r.nth.n}${DAYS[r.nth.day]}` : ""].filter(Boolean).join(";");
/** The nth weekday of the month of `month` (its first day), or the last (n −1); null when the month has no such day (a 5th). */
export function nthWeekday(month: Day, nth: { n: number; day: number }): Day | null {
  const first = dateOf(month);
  const y = first.getFullYear(), m = first.getMonth();
  if (nth.n > 0) {
    const d = 1 + ((nth.day - new Date(y, m, 1).getDay() + 7) % 7) + 7 * (nth.n - 1);
    return d <= new Date(y, m + 1, 0).getDate() ? dayOf(new Date(y, m, d)) : null;
  }
  const last = new Date(y, m + 1, 0);
  return dayOf(new Date(y, m, last.getDate() - ((last.getDay() - nth.day + 7) % 7)));
}

let uidSeq = 0;
export const newUid = (): string => `${Date.now().toString(36)}-${(uidSeq++).toString(36)}-${Math.random().toString(36).slice(2, 10)}@canvast`;

const USED = new Set(["UID", "SUMMARY", "DESCRIPTION", "LOCATION", "DTSTART", "DTEND", "DURATION", "RRULE", "EXDATE"]);

export function readCalendar(text: string, fallbackName = "Calendar"): Calendar {
  const lines = unfold(text);
  const cal: Calendar = { name: "", colour: "", events: [], extra: [] };
  let depth = 0;
  let ev: (CalEvent & { dur?: number }) | null = null;
  let alarm: string[] | null = null;
  let other: string[] | null = null; // (a part of the calendar it does not use: kept whole)
  for (const line of lines) {
    if (!line.trim()) continue;
    const p = propOf(line);
    if (!p) continue;
    if (p.name === "BEGIN") {
      const what = p.value.toUpperCase();
      if (what === "VCALENDAR") depth++;
      else if (what === "VEVENT" && !ev && !other) ev = { uid: "", title: "", notes: "", location: "", start: "", end: "", except: [], alarms: [], extra: [] };
      else if (what === "VALARM" && ev) alarm = [line];
      else if (other) other.push(line);
      else other = [line];
      continue;
    }
    if (p.name === "END") {
      const what = p.value.toUpperCase();
      if (what === "VALARM" && ev && alarm) {
        alarm.push(line);
        const trig = alarm.map(propOf).find((x) => x?.name === "TRIGGER");
        const min = trig && !trig.params["VALUE"] ? minutesOf(trig.value) : null;
        if (min !== null && min <= 0) ev.alarms.push(-min);
        else ev.extra.push(...alarm); // (an alarm at a fixed time or after: kept as it was)
        alarm = null;
      } else if (what === "VEVENT" && ev) {
        if (ev.start) {
          if (!ev.end) {
            if (ev.dur !== undefined && ev.startTime) {
              const at = new Date(momentOf(ev.start, ev.startTime) + ev.dur * 60_000);
              ev.end = dayOf(at);
              ev.endTime = timeOf(at);
            } else ev.end = ev.dur !== undefined ? addDays(ev.start, Math.max(0, Math.round(ev.dur / 1440) - 1)) : ev.start;
          }
          if (!ev.uid) ev.uid = newUid();
          delete ev.dur;
          ev.alarms.sort((a, b) => a - b);
          cal.events.push(ev);
        }
        ev = null;
      } else if (other) {
        other.push(line);
        if (/^END:(VTIMEZONE|VTODO|VJOURNAL|VFREEBUSY)$/i.test(line) || other.filter((l) => /^BEGIN:/i.test(l)).length === other.filter((l) => /^END:/i.test(l)).length) {
          cal.extra.push(...other);
          other = null;
        }
      } else if (what === "VCALENDAR") depth--;
      continue;
    }
    if (alarm) {
      alarm.push(line);
      continue;
    }
    if (other) {
      other.push(line);
      continue;
    }
    if (ev) {
      if (p.name === "UID") ev.uid = p.value;
      else if (p.name === "SUMMARY") ev.title = unescape(p.value);
      else if (p.name === "DESCRIPTION") ev.notes = unescape(p.value);
      else if (p.name === "LOCATION") ev.location = unescape(p.value);
      else if (p.name === "DTSTART") {
        const w = whenOf(p);
        if (w) {
          ev.start = w.day;
          if (w.time) ev.startTime = w.time;
          if (w.utc) ev.utc = true;
        }
      } else if (p.name === "DTEND") {
        const w = whenOf(p);
        if (w) {
          // (an all-day end is the day after: the last day it covers is the one before)
          if (w.time) {
            ev.end = w.time === "00:00" && ev.startTime && w.day > ev.start ? addDays(w.day, -1) : w.day;
            ev.endTime = w.time === "00:00" && ev.startTime && w.day > ev.start ? "24:00" : w.time;
          } else ev.end = ev.start && w.day > ev.start ? addDays(w.day, -1) : w.day;
        }
      } else if (p.name === "DURATION") {
        const m = minutesOf(p.value);
        if (m !== null) ev.dur = m;
      } else if (p.name === "RRULE") ev.rule = ruleOf(p.value);
      else if (p.name === "EXDATE") for (const v of p.value.split(",")) {
        const w = whenOf({ ...p, value: v });
        if (w) ev.except.push(w.day);
      }
      else if (!USED.has(p.name)) ev.extra.push(line);
      continue;
    }
    if (depth > 0) {
      if (p.name === "X-WR-CALNAME") cal.name = unescape(p.value);
      else if (p.name === "X-CANVAST-COLOR" || (p.name === "X-APPLE-CALENDAR-COLOR" && !cal.colour)) cal.colour = p.value.trim().slice(0, 7);
      else if (!["VERSION", "PRODID", "CALSCALE"].includes(p.name)) cal.extra.push(line);
    }
  }
  // (one time of a repeating event changed in another app: its own event, standing for that day of the series, never shown twice)
  for (const ev of cal.events) {
    const line = ev.extra.find((l) => /^RECURRENCE-ID[:;]/i.test(l));
    const w = line ? whenOf(propOf(line)!) : null;
    if (!w) continue;
    const master = cal.events.find((x) => x !== ev && x.uid === ev.uid && !x.series);
    ev.series = ev.uid;
    ev.instead = w.day;
    ev.uid = `${ev.uid}/${w.day}`;
    if (master) (master.replaced ??= []).push(w.day);
  }
  if (!cal.name) cal.name = fallbackName;
  if (!/^#[0-9a-f]{6}$/i.test(cal.colour)) cal.colour = CALENDAR_COLOURS[0];
  return cal;
}

/** Long lines folded at 75 characters, as the format asks. */
const fold = (line: string): string => {
  if (line.length <= 75) return line;
  const out = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) out.push(` ${line.slice(i, i + 74)}`);
  return out.join("\r\n");
};

export function writeCalendar(cal: Calendar): string {
  const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//canvast//Calendar//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${escape(cal.name)}`, `X-CANVAST-COLOR:${cal.colour}`, ...cal.extra];
  const stamp = `${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "")}`;
  for (const e of cal.events) {
    out.push("BEGIN:VEVENT", `UID:${e.series ?? e.uid}`);
    if (!e.extra.some((l) => /^DTSTAMP[:;]/i.test(l))) out.push(`DTSTAMP:${stamp}`);
    if (e.startTime) {
      out.push(`DTSTART:${icsWhen(e.start, e.startTime, e.utc)}`);
      const endTime = e.endTime ?? e.startTime;
      out.push(endTime === "24:00" ? `DTEND:${icsWhen(addDays(e.end, 1), "00:00", e.utc)}` : `DTEND:${icsWhen(e.end, endTime, e.utc)}`);
    } else {
      out.push(`DTSTART;VALUE=DATE:${icsDay(e.start)}`, `DTEND;VALUE=DATE:${icsDay(addDays(e.end, 1))}`);
    }
    out.push(`SUMMARY:${escape(e.title)}`);
    if (e.notes) out.push(`DESCRIPTION:${escape(e.notes)}`);
    if (e.location) out.push(`LOCATION:${escape(e.location)}`);
    if (e.rule) out.push(`RRULE:${ruleText(e.rule)}`);
    if (e.except.length) out.push(e.startTime ? `EXDATE:${e.except.map((d) => icsWhen(d, e.startTime, e.utc)).join(",")}` : `EXDATE;VALUE=DATE:${e.except.map(icsDay).join(",")}`);
    out.push(...e.extra);
    for (const m of e.alarms) out.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(e.title)}`, `TRIGGER:${durationOf(m)}`, "END:VALARM");
    out.push("END:VEVENT");
  }
  out.push("END:VCALENDAR");
  return out.map(fold).join("\r\n") + "\r\n";
}

export const newCalendar = (name: string, colour: string = CALENDAR_COLOURS[0]): string => writeCalendar({ name, colour, events: [], extra: [] });

/** One time an event happens. */
export interface Occurrence {
  event: CalEvent;
  start: Day;
  end: Day;
}

/** How many times one event is looked at for occurrences at most (a repeat of every day for years is still quick). */
const MAX_STEPS = 5000;

/** The times an event happens that touch the days `from` to `to` (both included), in order. */
export function occurrences(e: CalEvent, from: Day, to: Day): Occurrence[] {
  const span = Math.max(0, daysBetween(e.start, e.end));
  const out: Occurrence[] = [];
  const add = (day: Day): void => {
    if (e.except.includes(day) || e.replaced?.includes(day)) return;
    const end = addDays(day, span);
    if (end >= from && day <= to) out.push({ event: e, start: day, end });
  };
  if (!e.rule) {
    add(e.start);
    return out;
  }
  const r = e.rule;
  let n = 0;
  const done = (day: Day): boolean => (r.until !== undefined && day > r.until) || (r.count !== undefined && n >= r.count) || day > to;
  if (r.freq === "WEEKLY" && r.byDay?.length) {
    // week by week from the week of its start, each chosen day in it (none before its start)
    const weekStart = addDays(e.start, -weekdayOf(e.start));
    for (let w = 0, steps = 0; steps < MAX_STEPS; w += r.interval, steps++) {
      for (const d of r.byDay) {
        const day = addDays(weekStart, 7 * w + d);
        if (day < e.start) continue;
        if (done(day)) return out;
        n++;
        add(day);
      }
      // (far before `from`: jump close to it)
      if (w === 0 && daysBetween(e.start, from) > 7 * r.interval * 4 && r.count === undefined) w += Math.floor(daysBetween(e.start, from) / 7 / r.interval - 2) * r.interval;
    }
    return out;
  }
  if (r.freq === "MONTHLY" && r.nth) {
    // month by month from the month of its start: that month's nth weekday (none before its start)
    const first = `${e.start.slice(0, 7)}-01`;
    for (let k = 0, steps = 0; steps < MAX_STEPS; k += r.interval, steps++) {
      const day = nthWeekday(addMonths(first, k), r.nth);
      if (!day || day < e.start) continue;
      if (done(day)) return out;
      n++;
      add(day);
    }
    return out;
  }
  let day = e.start;
  // (a count needs every occurrence counted; without one, it starts close to `from`)
  if (r.count === undefined && day < from) {
    const back = daysBetween(day, from) - span;
    if (r.freq === "DAILY" && back > r.interval) day = addDays(day, Math.floor(back / r.interval) * r.interval);
    else if (r.freq === "WEEKLY" && back > 7 * r.interval) day = addDays(day, Math.floor(back / (7 * r.interval)) * 7 * r.interval);
  }
  for (let k = 0, steps = 0; steps < MAX_STEPS; steps++) {
    const at = r.freq === "MONTHLY" ? addMonths(e.start, k * r.interval) : r.freq === "YEARLY" ? addMonths(e.start, 12 * k * r.interval) : day;
    if (done(at)) break;
    // (the 31st of a month with fewer days: that month has none, as calendars do)
    if ((r.freq === "MONTHLY" || r.freq === "YEARLY") && dateOf(at).getDate() !== dateOf(e.start).getDate()) {
      k++;
      continue;
    }
    n++;
    add(at);
    k++;
    if (r.freq === "DAILY") day = addDays(day, r.interval);
    else if (r.freq === "WEEKLY") day = addDays(day, 7 * r.interval);
  }
  return out;
}
