import { esc } from "../ui/format";
import { cleanHtml, injectStyles, renderMarkdown } from "../markdown-editor";
import { ICONS } from "../ui/icons";
import { type Day, dayWords, daysBetween, repeatWords, timeWords, today } from "./dates";
import { type Task, isDone } from "./tasks";

/** The look of a task, the same in the list of tasks, on a board's card and on the calendar: its words, its tags and its chips. */

const PRIORITY_WORDS = ["", "Low", "Medium", "High"] as const;

/**
 * A note's Markdown drawn as the notes draw it: one renderer and one look (`.me-doc`, the notes editor's page) for every part of the
 * Notes view, a kanban card's content, a task's words, a card's title. Each drawn once for the same words (a view is drawn again often).
 */
const drawnMd = new Map<string, string>();
const remember = (key: string, make: () => string): string => {
  let html = drawnMd.get(key);
  if (html === undefined) {
    if (!drawnMd.size) injectStyles(); // (the look of a note's page, before any note was opened)
    html = make();
    if (drawnMd.size > 4000) drawnMd.delete(drawnMd.keys().next().value!);
    drawnMd.set(key, html);
  }
  return html;
};
export const markdownHtml = (md: string): string => remember(`b${md}`, () => cleanHtml(renderMarkdown(md, { html: true })));
/** One line of it, as a note shows it inside a line: its bold, links, code and #tags, never a heading or a list made of its first sign. */
export const inlineMarkdown = (md: string): string =>
  remember(`i${md}`, () => cleanHtml(renderMarkdown(md.replace(/^(\s*)([-*+>#=]|\d+[.)])/, "$1\\$2"), { html: true })).replace(/^\s*<p>([\s\S]*?)<\/p>\s*$/, "$1"));

/** Its words, as the notes draw them (its #tags among them). */
export function taskWords(text: string): string {
  return `<span class="me-doc me-inline">${inlineMarkdown(text)}</span>`;
}

/** How near a day is: past (overdue), today, soon (this week), later. */
export function dayTone(day: Day, done = false, now = Date.now()): "late" | "today" | "soon" | "later" {
  const n = daysBetween(today(now), day);
  return n < 0 && !done ? "late" : n === 0 ? "today" : n <= 7 ? "soon" : "later";
}

/** Its chips: its day, its reminder, its repeat, its priority (and, when asked, its note). */
export function taskChips(t: Task, note?: { title: string; hash: string }): string {
  const out: string[] = [];
  const day = t.due ?? t.scheduled;
  if (day) out.push(`<span class="pl-chip is-${dayTone(day, isDone(t))}" title="${t.due ? "Due" : "Scheduled"} ${esc(day)}">${ICONS.calendarDays}${esc(dayWords(day))}</span>`);
  if (t.remind) out.push(`<span class="pl-chip" title="Reminder ${esc(`${t.remind.day} ${t.remind.time}`)}">${ICONS.bell}${esc(t.remind.day === day ? timeWords(t.remind.time) : `${dayWords(t.remind.day)} ${timeWords(t.remind.time)}`)}</span>`);
  if (t.repeat) out.push(`<span class="pl-chip" title="Repeats ${esc(repeatWords(t.repeat))}">${ICONS.repeat}</span>`);
  if (t.priority) out.push(`<span class="pl-chip is-p${t.priority}" title="${PRIORITY_WORDS[t.priority]} priority">${ICONS.triangleAlert}</span>`);
  if (note) out.push(`<button type="button" class="pl-chip is-note" data-open-note="${esc(note.hash)}" data-command="go.notes" title="Open its note">${ICONS.fileText}${esc(note.title)}</button>`);
  return out.join("");
}

/** A task's checkbox: its state for a screen reader, `[/]` (doing) shown half. */
export const taskBox = (t: Pick<Task, "status">, name: string): string =>
  `<input type="checkbox" class="pl-check${t.status === "/" ? " is-doing" : ""}" data-command="planner.setTask" ${isDone(t) ? "checked" : ""} aria-label="${esc(isDone(t) ? `Not done: ${name}` : `Done: ${name}`)}">`;

/** An empty page's words: what it is for and how to start. */
export const emptyHtml = (icon: string, title: string, lines: readonly string[]): string =>
  `<div class="pl-empty">${icon}<strong>${esc(title)}</strong>${lines.map((l) => `<span>${l}</span>`).join("")}</div>`;

/** The words' colour on a colour (dark on a light one, light on a dark one), as a token's name. */
export const inkOn = (hex: string): string => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? "--ink-on-light" : "--ink-on-dark";
};

/** Whether a press selects (Ctrl or ⌘ adds or takes away, Shift the ones between): tasks, cards and kanbans alike. */
export const selects = (e: MouseEvent): boolean => e.button === 0 && (e.ctrlKey || e.metaKey || e.shiftKey);
/** `key` pressed so: added or taken away, or with `between` every one of `keys` (as listed) from `anchor` to it. */
export function pickIn(picked: Set<string>, keys: readonly string[], key: string, anchor: string, between: boolean): void {
  const [a, b] = [keys.indexOf(anchor), keys.indexOf(key)].sort((x, y) => x - y) as [number, number];
  if (between && a >= 0) for (const k of keys.slice(a, b + 1)) picked.add(k);
  else if (picked.has(key)) picked.delete(key);
  else picked.add(key);
}
/** Where that bar goes, always there: what is under it keeps its place (its focus, its scroll) when the bar comes and goes. */
export const batchSlot = (bar: string): string => `<div class="pl-batch-slot">${bar}</div>`;
/** The bar over what is selected: how many, what is done to all of them (`data-<attr>` says which), Select all (`-all`) and × (`-clear`). */
export const batchBar = (o: { attr: string; label: string; count: string; command: string; all: string; actions: ReadonlyArray<{ id: string; icon: string; label: string; title: string; menu?: boolean }> }): string =>
  `<div class="pl-batch" role="toolbar" aria-label="${o.label}"><span class="pl-batch-count">${esc(o.count)} selected</span>${o.actions.map((a) => `<button type="button" class="assets-btn" data-${o.attr}="${a.id}" data-command="${o.command}"${a.menu ? ' aria-haspopup="menu"' : ""} title="${a.title}">${a.icon}${a.label}</button>`).join("")}<span class="pl-batch-end"><button type="button" class="assets-btn" data-${o.attr}-all data-view-state title="${o.all} (Ctrl+A)">Select all</button><button type="button" class="layer-btn" data-${o.attr}-clear data-view-state aria-label="Clear the selection" title="Clear the selection (Esc)">${ICONS.x}</button></span></div>`;
