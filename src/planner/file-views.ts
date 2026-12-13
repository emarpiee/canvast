import { pressCommand } from "../commands/registry";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import type { OpenView } from "../ui/file-views";
import { MONTHS, dateOf, today, type Day } from "./dates";
import { BoardView } from "./board-ui";
import { dayHtml, eventDialog, monthHtml, monthOf, monthStep } from "./calendar-ui";
import { planner } from "./index";

/**
 * A board and a calendar opened by themselves: in the library's viewer, beside a canvas. The same parts as the Notes view's, on the
 * one file; what is changed is saved into it at once (nothing to ask when it closes).
 */

const view = (hash: string, close: () => void): OpenView => ({ hash, leave: async () => true, close });

export async function openBoardFile(el: HTMLElement, hash: string): Promise<OpenView> {
  const p = planner();
  if (!p) throw new Error("the Notes view is off");
  if (!p.store.ready) await p.store.refresh();
  const b = new BoardView(el, p.store, hash);
  return { ...view(hash, () => b.destroy()), get hash() { return b.hash || hash; } };
}

export async function openCalendarFile(el: HTMLElement, hash: string): Promise<OpenView> {
  const p = planner();
  if (!p) throw new Error("the Notes view is off");
  const store = p.store;
  if (!store.ready) await store.refresh();
  const name = store.row(hash)?.name ?? "";
  let month: Day = monthOf(today());
  let selected: Day = today();
  const now = (): string => store.named(name)?.hash ?? hash;
  const opts = () => ({ hidden: new Set<string>(), only: now(), tasks: false, weekStart: store.deps.settings.get("planner.weekStart") === "sunday" ? 0 : 1 });
  el.classList.add("pl-view", "pl-cal-file");
  const render = (): void => {
    const m = dateOf(month);
    const cal = store.calendarOf(now());
    el.innerHTML = `<div class="pl-cal-head"><h2 class="pl-cal-title">${esc(cal?.name ?? name)} · ${MONTHS[m.getMonth()]} <span class="pl-muted">${m.getFullYear()}</span></h2><div class="pl-cal-nav"><button type="button" class="layer-btn" data-month="-1" data-view-state aria-label="Month before" title="Month before">${ICONS.chevronLeft}</button><button type="button" class="assets-btn" data-month="0" data-view-state>Today</button><button type="button" class="layer-btn" data-month="1" data-view-state aria-label="Month after" title="Month after">${ICONS.chevronRight}</button></div><button type="button" class="assets-btn" data-open-planner data-command="go.notes" title="In the Notes view, with your tasks and other calendars">${ICONS.notebookPen}Notes view</button></div>
      <div class="pl-cal-file-body"><div class="pl-cal-month">${monthHtml(store, month, selected, opts())}</div><aside class="pl-dayside">${dayHtml(store, selected, opts())}</aside></div>`;
  };
  const stop = store.subscribe(render);
  // view-state: (which month and day show; an event's buttons run planner.saveEvent's dialog and planner.removeEvent)
  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const mo = t.closest<HTMLElement>("[data-month]");
    if (mo) {
      const n = Number(mo.dataset["month"]);
      month = n === 0 ? monthOf(today()) : monthStep(month, n);
      return render();
    }
    if (t.closest("[data-open-planner]")) return void pressCommand("go.notes", { tab: "calendar", open: now() });
    if (t.closest("[data-new-event]")) return void eventDialog(store, { day: selected, calendar: now() });
    if (t.closest("[data-day-note]")) return void pressCommand("planner.openDay", { day: selected });
    const ev = t.closest<HTMLElement>("[data-event]");
    if (ev && t.closest("[data-remove-event]")) return void pressCommand("planner.removeEvent", { calendar: now(), uid: ev.dataset["event"]! });
    if (ev) {
      const e2 = store.calendarOf(now())?.events.find((x) => x.uid === ev.dataset["event"]);
      if (e2) void eventDialog(store, { day: ev.dataset["day"]!, event: e2, calendar: now() });
      return;
    }
    const day = t.closest<HTMLElement>(".pl-day");
    if (day) {
      selected = day.dataset["day"]!;
      render();
    }
  });
  // view-state: (a double-click on a day makes an event there by planner.saveEvent's dialog)
  el.addEventListener("dblclick", (e) => {
    const day = (e.target as HTMLElement).closest<HTMLElement>(".pl-day");
    if (day) void eventDialog(store, { day: day.dataset["day"]!, calendar: now() });
  });
  render();
  return { ...view(hash, () => (stop(), el.replaceChildren())), get hash() { return now(); } };
}
