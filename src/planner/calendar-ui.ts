import { runCommand } from "../commands/registry";
import { askNotifications } from "./alarms";
import { fieldHtml } from "../ui/confirm";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { makeModal, showModal } from "../ui/modal";
import { type Day, addDays, dateOf, dayOf, dayWords, isDay, isTime, MONTHS, monthGrid, nextRepeat, repeatWords, today, WEEKDAYS } from "./dates";
import { type CalEvent, type Rule, occurrences } from "./ics";
import { type Task, isDone, taskDay } from "./tasks";
import { inkOn, taskBox, taskWords } from "./parts";
import type { PlannerStore, Row } from "./store";

/**
 * The calendar's month page: six weeks, each day with its events (every calendar shown, in its colour), the tasks of that day (from every
 * note and board) and a mark when it has a day note. A day is chosen by a click (its list shows beside the month), an event made by a
 * double-click; an event or a task is dragged to another day to move it there. The same page shows one calendar file when it is opened
 * by itself (the library's viewer, beside a canvas).
 */

export const EVENT_TYPE = "application/x-canvast-event";
export const TASK_TYPE = "application/x-canvast-task";

export interface DayItems {
  events: Array<{ row: Row; colour: string; event: CalEvent; start: Day; end: Day }>;
  tasks: Array<{ row: Row; task: Task }>;
  /** Repeating tasks' later days: shown faded, ticked only on their own day. */
  later: Array<{ row: Row; task: Task }>;
  note: Row | undefined;
}

export interface MonthOptions {
  /** Calendars left out (by name). */
  hidden: ReadonlySet<string>;
  /** Only this calendar (a calendar file opened by itself). */
  only?: string;
  tasks: boolean;
  weekStart: number;
  /** Only events and tasks with these words (lower case; "": all). */
  query?: string;
}

/** What each day of these days holds. */
export function daysItems(store: PlannerStore, days: readonly Day[], o: MonthOptions): Map<Day, DayItems> {
  const map = new Map<Day, DayItems>(days.map((d) => [d, { events: [], tasks: [], later: [], note: store.dayNote(d) }]));
  const first = days[0]!, last = days[days.length - 1]!;
  for (const { row, calendar } of store.calendars()) {
    if (o.only ? row.hash !== o.only : o.hidden.has(row.name)) continue;
    for (const e of calendar.events) {
      if (o.query && ![e.title, e.location, e.notes].some((x) => x.toLowerCase().includes(o.query!))) continue;
      for (const oc of occurrences(e, first, last))
        for (let d = oc.start < first ? first : oc.start; d <= oc.end && d <= last; d = addDays(d, 1)) map.get(d)?.events.push({ row, colour: calendar.colour, event: e, start: oc.start, end: oc.end });
    }
  }
  if (o.tasks && !o.only)
    for (const { row, task } of store.allTasks()) {
      const d = taskDay(task);
      if (!d || (o.query && !task.text.toLowerCase().includes(o.query))) continue;
      map.get(d)?.tasks.push({ row, task });
      // (a repeat counted from its own day has its later days known; one counted from when it is done does not)
      if (task.repeat && !task.repeat.whenDone && !isDone(task))
        for (let n = nextRepeat(d, task.repeat), i = 0; n <= last && i < MAX_LATER; n = nextRepeat(n, task.repeat), i++) if (n >= first) map.get(n)?.later.push({ row, task });
    }
  for (const v of map.values()) v.events.sort((a, b) => Number(!!a.event.startTime) - Number(!!b.event.startTime) || (a.event.startTime ?? "").localeCompare(b.event.startTime ?? ""));
  return map;
}

const eventLine = (x: DayItems["events"][number], day: Day): string => {
  const e = x.event, time = e.startTime && x.start === day ? `<span class="pl-ev-time">${esc(e.startTime)}</span>` : "";
  // (an event of several days is one bar across them: joined to the day before and after)
  const joins = `${day > x.start ? " is-from-before" : ""}${day < x.end ? " goes-on" : ""}`;
  return `<div class="pl-ev${e.startTime ? "" : " is-allday"}${joins}" draggable="true" data-event="${esc(e.uid)}" data-cal="${esc(x.row.hash)}" data-day="${day}" style="--ev:${esc(x.colour)};--ev-ink:var(${inkOn(x.colour)})" title="${esc([e.title, e.startTime ? `${e.startTime}–${e.endTime ?? ""}` : "All day", e.location].filter(Boolean).join(" · "))}">${time}<span class="pl-ev-title">${esc(e.title)}</span></div>`;
};
/** How many later days of one repeating task are looked at, at most (an every-day one over the days shown). */
const MAX_LATER = 400;
const laterLine = (x: DayItems["later"][number]): string =>
  `<div class="pl-ev is-task is-later" title="${esc(`Repeats ${repeatWords(x.task.repeat!)} · ${x.task.text} · ${x.row.title}`)}">${ICONS.repeat}<span class="pl-ev-title">${taskWords(x.task.text)}</span></div>`;
const taskLine = (x: DayItems["tasks"][number]): string =>
  `<div class="pl-ev is-task${isDone(x.task) ? " is-checked" : ""}" draggable="true" data-task-note="${esc(x.row.hash)}" data-line="${x.task.line}" data-raw="${esc(x.task.raw)}" title="${esc(`${x.task.text} · ${x.row.title}`)}">${taskBox(x.task, x.task.text)}<span class="pl-ev-title">${taskWords(x.task.text)}</span></div>`;

/** The month page's markup: `month` its first day, `selected` the day chosen. */
export function monthHtml(store: PlannerStore, month: Day, selected: Day, o: MonthOptions): string {
  const m = dateOf(month);
  return gridHtml(store, monthGrid(m.getFullYear(), m.getMonth(), o.weekStart), selected, o, 3, m.getMonth(), `${MONTHS[m.getMonth()]} ${m.getFullYear()}`);
}
/** The week of `selected`: its seven days, everything on each. */
export function weekHtml(store: PlannerStore, selected: Day, o: MonthOptions): string {
  const first = weekOf(selected, o.weekStart);
  return gridHtml(store, Array.from({ length: 7 }, (_, i) => addDays(first, i)), selected, o, Infinity, -1, `Week of ${dayWords(first)}`, " is-week");
}
/** The first day of the week `day` is in. */
export const weekOf = (day: Day, weekStart: number): Day => addDays(day, -((dateOf(day).getDay() - weekStart + 7) % 7));
/** The days from `from` on that hold something (up to `days` days), each with its events and tasks, as the day's list shows them. */
export function agendaHtml(store: PlannerStore, from: Day, o: MonthOptions, days = AGENDA_DAYS): string {
  const list = Array.from({ length: days }, (_, i) => addDays(from, i));
  const items = daysItems(store, list, o);
  const out = list.map((d) => {
    const it = items.get(d)!;
    const body = agendaItems(it, d);
    return body ? `<section class="pl-agenda-day${d === today() ? " is-today" : ""}"><h4 class="pl-side-title"><button type="button" class="pl-more" data-day-more="${d}" data-view-state title="See the whole day">${esc(dayWords(d))}</button></h4><ul class="pl-agenda">${body}</ul></section>` : "";
  }).join("");
  return `<div class="pl-agenda-view">${out || `<p class="pl-muted">Nothing in the next ${days} days.</p>`}</div>`;
}
/** How many days the agenda looks ahead. */
const AGENDA_DAYS = 60;
function gridHtml(store: PlannerStore, days: readonly Day[], selected: Day, o: MonthOptions, MAX: number, month: number, label: string, kind = ""): string {
  const items = daysItems(store, days, o);
  const t = today();
  const heads = Array.from({ length: 7 }, (_, i) => `<div class="pl-wd" aria-hidden="true">${WEEKDAYS[(i + o.weekStart) % 7]!.slice(0, 3)}</div>`).join("");
  const cells = days
    .map((d) => {
      const it = items.get(d)!;
      const all = [...it.events.map((x) => eventLine(x, d)), ...it.tasks.map(taskLine), ...it.later.map(laterLine)];
      const extra = all.length - MAX;
      const dd = dateOf(d);
      return `<div class="pl-day${month >= 0 && dd.getMonth() !== month ? " is-other" : ""}${d === t ? " is-today" : ""}${d === selected ? " is-selected" : ""}" data-day="${d}" role="gridcell" aria-selected="${d === selected}" aria-label="${esc(dayWords(d))}${all.length ? `, ${all.length} on it` : ""}" tabindex="${d === selected ? 0 : -1}" title="Click to see the day; double-click to add an event"><div class="pl-day-head"><span class="pl-day-n">${dd.getDate()}</span>${it.note ? `<button type="button" class="layer-btn pl-day-note" data-open-day="${d}" data-command="planner.openDay" aria-label="Open the day's note" title="Open the day's note">${ICONS.fileText}</button>` : ""}</div>${all.slice(0, extra > 0 ? MAX - 1 : MAX).join("")}${extra > 0 ? `<button type="button" class="pl-more" data-day-more="${d}" data-view-state title="See the whole day">${extra + 1} more</button>` : ""}</div>`;
    })
    .join("");
  return `<div class="pl-month${kind}" role="grid" aria-label="${esc(label)}"><div class="pl-week-heads">${heads}</div><div class="pl-days">${cells}</div></div>`;
}

/** The chosen day's list: its events, its tasks, its note. */
/** A day's events, then its tasks and its repeating tasks' later days, as rows of a list ("" when it has none): the day's list's and the agenda's. */
function agendaItems(it: DayItems, day: Day): string {
  const ev = it.events
    .map((x) => {
      const e = x.event;
      return `<li class="pl-agenda-ev" data-event="${esc(e.uid)}" data-cal="${esc(x.row.hash)}" data-day="${day}" style="--ev:${esc(x.colour)}"><span class="pl-agenda-time">${e.startTime && x.start === day ? esc(`${e.startTime}–${e.endTime ?? ""}`) : "All day"}</span><span class="pl-agenda-title">${esc(e.title)}${e.location ? `<span class="pl-muted"> · ${esc(e.location)}</span>` : ""}</span><button type="button" class="layer-btn" data-edit-event data-command="planner.saveEvent" aria-label="Edit ${esc(e.title)}" title="Edit">${ICONS.pencil}</button><button type="button" class="layer-btn" data-remove-event data-command="planner.removeEvent" aria-label="Delete ${esc(e.title)}" title="Delete">${ICONS.trash2}</button></li>`;
    })
    .join("");
  const tasks = it.tasks
    .map((x) => `<li class="pl-agenda-task${isDone(x.task) ? " is-checked" : ""}" data-task-note="${esc(x.row.hash)}" data-line="${x.task.line}" data-raw="${esc(x.task.raw)}">${taskBox(x.task, x.task.text)}<span class="pl-agenda-title">${taskWords(x.task.text)}<span class="pl-muted"> · ${esc(x.row.title)}</span></span></li>`)
    .join("");
  // (a repeating task's later day: shown, ticked only on its own day)
  const later = it.later.map((x) => `<li class="pl-agenda-task is-later" title="${esc(`Repeats ${repeatWords(x.task.repeat!)}`)}">${ICONS.repeat}<span class="pl-agenda-title">${taskWords(x.task.text)}<span class="pl-muted"> · ${esc(x.row.title)}</span></span></li>`).join("");
  return ev + tasks + later;
}

export function dayHtml(store: PlannerStore, day: Day, o: MonthOptions): string {
  const it = daysItems(store, [day], o).get(day)!;
  const rows = agendaItems(it, day);
  return `<div class="pl-dayview"><h3>${esc(dayWords(day))}<span class="pl-muted"> ${esc(day)}</span></h3>
    <div class="pl-day-actions"><button type="button" class="assets-btn" data-new-event data-command="planner.saveEvent" title="An event on this day">${ICONS.plus}Event</button><button type="button" class="assets-btn" data-day-note data-command="planner.openDay" title="${it.note ? "Open this day's note" : "A note for this day: a journal, its tasks"}">${ICONS.fileText}${it.note ? "Day note" : "Write a day note"}</button></div>
    <input type="text" class="pl-add" data-add-day-task data-command="planner.addTask" placeholder="Add a task for this day" aria-label="Add a task for this day" title="Enter adds it to the day's note">
    ${rows ? `<ul class="pl-agenda">${rows}</ul>` : `<p class="pl-muted">Nothing on this day yet.</p>`}</div>`;
}

const REMINDERS: ReadonlyArray<[string, string]> = [["", "None"], ["0", "At its start"], ["5", "5 minutes before"], ["10", "10 minutes before"], ["15", "15 minutes before"], ["30", "30 minutes before"], ["60", "1 hour before"], ["120", "2 hours before"], ["1440", "1 day before"], ["10080", "1 week before"]];
const REPEATS: ReadonlyArray<[string, string]> = [["", "Never"], ["DAILY", "Every day"], ["WEEKDAYS", "Every weekday"], ["WEEKLY", "Every week"], ["MONTHLY", "Every month"], ["MONTHLY_NTH", ""], ["YEARLY", "Every year"]];
/** A day's place among its month's weekdays: its nth (1 to 4), or the last (−1) when it is in the month's last seven days. */
const nthOf = (day: Day): { n: number; day: number } => {
  const d = dateOf(day), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return { n: d.getDate() > last - 7 && d.getDate() > 28 ? -1 : Math.ceil(d.getDate() / 7), day: d.getDay() };
};
/** "Every 2nd Tuesday", "Every last Friday": the repeat a day gives by its place in its month. */
const nthWords = (day: Day): string => {
  const { n, day: w } = nthOf(day);
  return `Every ${n === -1 ? "last" : ["", "1st", "2nd", "3rd", "4th", "5th"][n]} ${WEEKDAYS[w]}`;
};

/**
 * The event dialog: a new event on `day`, or `event` changed. Saved by planner.saveEvent into the calendar chosen (a calendar is made
 * when there is none). Resolves when it closes.
 */
export async function eventDialog(store: PlannerStore, o: { day: Day; event?: CalEvent; calendar?: string }): Promise<void> {
  // (no calendar yet: the window opens all the same, and its Save makes the calendar with the event in it)
  const cals = store.calendars();
  const e = o.event;
  const calNow = o.calendar && cals.some((c) => c.row.hash === o.calendar) ? o.calendar : (cals[0]?.row.hash ?? "");
  const rep = e?.rule ? (e.rule.freq === "WEEKLY" && e.rule.byDay?.join() === "1,2,3,4,5" ? "WEEKDAYS" : e.rule.freq === "MONTHLY" && e.rule.nth ? "MONTHLY_NTH" : e.rule.freq) : "";
  const timed = e ? !!e.startTime : false;
  const opt = (list: ReadonlyArray<[string, string]>, v: string): string => list.map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${esc(l)}</option>`).join("");
  const dlg = makeModal({
    className: "confirm pl-event-dlg",
    testid: "event-dialog",
    titleId: "event-title",
    html: `<h2 id="event-title">${e ? "Edit event" : "New event"}</h2>
      ${fieldHtml("Title", `<input type="text" class="prompt-input" name="title" value="${esc(e?.title ?? "")}" placeholder="What is it" autocomplete="off">`)}
      <div class="pl-dlg-row">${fieldHtml("Starts", `<input type="date" class="prompt-input" name="start" value="${e?.start ?? o.day}">`)}${fieldHtml("Time", `<input type="time" class="prompt-input" name="startTime" value="${e?.startTime ?? "09:00"}">`)}</div>
      <div class="pl-dlg-row">${fieldHtml("Ends", `<input type="date" class="prompt-input" name="end" value="${e?.end ?? o.day}">`)}${fieldHtml("Time", `<input type="time" class="prompt-input" name="endTime" value="${e?.endTime && e.endTime !== "24:00" ? e.endTime : "10:00"}">`)}</div>
      <label class="pl-dlg-check"><input type="checkbox" name="allDay"${timed ? "" : " checked"}> All day</label>
      <div class="pl-dlg-row">${fieldHtml("Repeat", `<select class="prompt-input" name="repeat">${opt(REPEATS.map(([k, l]) => [k, k === "MONTHLY_NTH" ? nthWords(e?.start ?? o.day) : l]), rep)}</select>`)}${fieldHtml("Reminder", `<select class="prompt-input" name="alarm">${opt(REMINDERS, e?.alarms[0] !== undefined ? String(e.alarms[0]) : e ? "" : "0")}</select>`)}</div>
      ${fieldHtml("Calendar", `<select class="prompt-input" name="calendar">${cals.length ? cals.map((c) => `<option value="${esc(c.row.hash)}"${c.row.hash === calNow ? " selected" : ""}>${esc(c.calendar.name)}</option>`).join("") : `<option value="" selected>Calendar (new)</option>`}</select>`)}
      ${fieldHtml("Place", `<input type="text" class="prompt-input" name="location" value="${esc(e?.location ?? "")}" autocomplete="off">`)}
      ${fieldHtml("Notes", `<textarea class="prompt-input" name="notes" rows="3">${esc(e?.notes ?? "")}</textarea>`)}
      <div class="confirm-actions"><button type="button" value="cancel">Cancel</button><button type="button" class="is-primary" value="ok" data-command="planner.saveEvent">${ICONS.save}Save</button></div>`,
  });
  const f = (n: string): HTMLInputElement => dlg.querySelector<HTMLInputElement>(`[name="${n}"]`)!;
  const syncAllDay = (): void => {
    for (const n of ["startTime", "endTime"]) f(n).disabled = f("allDay").checked;
  };
  syncAllDay();
  // view-state: (the form's own switch: what it gives goes to planner.saveEvent)
  f("allDay").addEventListener("change", syncAllDay);
  // view-state: (the end follows the start moved past it)
  f("start").addEventListener("change", () => {
    if (f("end").value < f("start").value) f("end").value = f("start").value;
    // (the "every 2nd Tuesday" choice follows the day it starts on)
    const nth = dlg.querySelector<HTMLOptionElement>('[name="repeat"] option[value="MONTHLY_NTH"]');
    if (nth && isDay(f("start").value)) nth.textContent = nthWords(f("start").value);
  });
  return new Promise((resolve) => {
    const save = async (): Promise<boolean> => {
      const start = f("start").value, end = f("end").value || start;
      if (!isDay(start)) return false;
      const allDay = f("allDay").checked;
      const r = f("repeat").value;
      const rule: Rule | undefined = !r ? undefined : r === "WEEKDAYS" ? { freq: "WEEKLY", interval: 1, byDay: [1, 2, 3, 4, 5] } : r === "WEEKLY" ? { freq: "WEEKLY", interval: e?.rule?.freq === "WEEKLY" ? e.rule.interval : 1, byDay: [dateOf(start).getDay()] } : r === "MONTHLY_NTH" ? { freq: "MONTHLY", interval: e?.rule?.freq === "MONTHLY" ? e.rule.interval : 1, nth: nthOf(start) } : { freq: r as Rule["freq"], interval: e?.rule?.freq === r ? e.rule.interval : 1 };
      const alarm = f("alarm").value;
      const event: Partial<CalEvent> = {
        ...(e ?? {}),
        title: f("title").value.trim() || "Event",
        start,
        end: end < start ? start : end,
        location: f("location").value.trim(),
        notes: (dlg.querySelector<HTMLTextAreaElement>('[name="notes"]')!).value,
        alarms: alarm === "" ? [] : [Number(alarm)],
        ...(rule ? { rule } : { rule: undefined }),
      };
      if (!allDay && isTime(f("startTime").value)) {
        event.startTime = f("startTime").value;
        event.endTime = isTime(f("endTime").value) ? f("endTime").value : f("startTime").value;
      } else {
        delete event.startTime;
        delete event.endTime;
      }
      // (a reminder set, and outside alarms on: the browser asks once, from this press, whether it may show them; the desktop app needs no leave)
      if (event.alarms?.length && store.deps.settings.get("planner.systemAlarms")) void askNotifications();
      const res = await runCommand("planner.saveEvent", { calendar: f("calendar").value, event, ...(e && o.calendar && o.calendar !== f("calendar").value ? { from: o.calendar } : {}) });
      if (!res.ok) {
        store.deps.session.editor.message = res.error;
        store.deps.session.editor.changed();
      }
      return res.ok;
    };
    // view-state: (a dialog's own control: what it gives goes to planner.saveEvent)
    dlg.addEventListener("click", (ev) => {
      const b = (ev.target as HTMLElement).closest("button");
      if (!b) return;
      if (b.value === "ok") void save().then((done) => done && dlg.close());
      else dlg.close();
    });
    // view-state: (Enter in a line saves, as Save does)
    dlg.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && (ev.target as HTMLElement).matches("input:not([type=checkbox])")) {
        ev.preventDefault();
        void save().then((done) => done && dlg.close());
      }
    });
    showModal(dlg, () => resolve());
    f("title").focus();
  });
}

/** The first day of the month holding `day`, and the month `n` months on. */
export const monthOf = (day: Day): Day => `${day.slice(0, 7)}-01`;
export const monthStep = (month: Day, n: number): Day => {
  const d = dateOf(month);
  return dayOf(new Date(d.getFullYear(), d.getMonth() + n, 1));
};
