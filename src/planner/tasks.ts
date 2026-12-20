import { type Day, type Priority, type Repeat, addDays, daysBetween, isDay, isTime, nextRepeat, parseRepeat, repeatWords } from "./dates";

/**
 * Tasks are checklist lines in any note, written as Obsidian's Tasks plugin writes them, so a note is the same task list in both:
 *
 *   - [ ] Ink page 4 #comic 📅 2026-12-20 ⏰ 2026-12-20 09:30 ⏫ 🔁 every week
 *
 * `[ ]` to do, `[/]` doing, `[x]` done, `[-]` dropped. 📅 due, ⏳ scheduled, 🛫 starts, ✅ done on, ⏰ a reminder (a day and a time),
 * 🔁 a repeat, ⏫ 🔼 🔽 priority (high, medium, low). A board's cards are such lines too (planner/kanban.ts), so they are tasks as well.
 * Reading never changes a note; each change rewrites the one line (and, for a repeat done, adds the next one above it).
 */

/** `[ ]` to do, `[/]` doing, `[x]` done, `[-]` dropped; any other mark (`[>]`, `[!]`, …) is kept as written and counts as to do. */
export type Status = string;

export interface Task {
  /** Its line in the file, from 0. */
  line: number;
  /** The line as written (a change checks it is still there). */
  raw: string;
  status: Status;
  /** Its words, the dates and marks taken out (tags kept). */
  text: string;
  tags: string[];
  due?: Day | undefined;
  scheduled?: Day | undefined;
  start?: Day | undefined;
  done?: Day | undefined;
  /** A reminder: its day and time. */
  remind?: { day: Day; time: string } | undefined;
  repeat?: Repeat | undefined;
  priority: Priority;
  /** The heading above it (a board's column), "" when none. */
  heading: string;
  /** How deep in a list (0 at the left). */
  depth: number;
  /** The priority mark as written (🔺 highest and ⏬ lowest are kept when the priority is not changed). */
  mark?: string | undefined;
  /** Other apps' marks kept as written (➕ created, ❌ cancelled, 🆔 its id, ⛔ waits for, 🏁 on completion): not in its words. */
  extra?: string[] | undefined;
  /** Its day and time written as Obsidian's Kanban writes a card's (`@{2026-12-20}`, `@@{09:30}`): written back the same way. */
  atStyle?: boolean | undefined;
}

// (in a quote or a callout too: "> - [ ] …")
const LINE = /^((?:\s*>)*\s*)([-*+]|\d+[.)])\s+\[(.)\]\s?(.*)$/;
const MARK: Record<string, "due" | "scheduled" | "start" | "done"> = { "📅": "due", "⏳": "scheduled", "🛫": "start", "✅": "done" };
const PRIORITY: Record<string, Priority> = { "⏫": 3, "🔼": 2, "🔽": 1, "🔺": 3, "⏬": 1 };
const PRIORITY_MARK: Record<Priority, string> = { 0: "", 1: "🔽", 2: "🔼", 3: "⏫" };
/**
 * A `#tag` in a task's or a card's words (the tag: group 2), as notes read them (frontmatter.ts `inlineTags`, the editor's `#tag`): at
 * the start or after a space, and at least one of its letters not a digit, so `Comic strip #01` or `page #4` keep their number.
 */
export const TAG = /(^|\s)#(\p{N}*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu;

const statusOf = (c: string): Status => c;
export const isDone = (t: Pick<Task, "status">): boolean => t.status === "x" || t.status === "X" || t.status === "-";

/** The marks of a task's words, and its words without them. */
function readMarks(body: string): Omit<Task, "line" | "raw" | "status" | "heading" | "depth"> {
  const out: Omit<Task, "line" | "raw" | "status" | "heading" | "depth"> = { text: "", tags: [], priority: 0 };
  let s = body;
  s = s.replace(/(?:➕|❌)️?\s*\d{4}-\d{2}-\d{2}|🆔️?\s*[\w-]+|⛔️?\s*[\w-]+(?:\s*,\s*[\w-]+)*|🏁️?\s*\w+/gu, (m) => ((out.extra ??= []).push(m.replace(/\s+/g, " ")), " "));
  // a kanban card's day and time as Obsidian's Kanban writes them: @{day} and @@{time} (a reminder on that day)
  s = s.replace(/@@\{(\d{1,2}:\d{2})\}/u, (m, t: string) => {
    const time = t.padStart(5, "0");
    if (!isTime(time)) return m;
    out.remind = { day: "", time };
    out.atStyle = true;
    return " ";
  });
  s = s.replace(/(?<!@)@\{(\d{4}-\d{2}-\d{2})\}/u, (m, d: string) => {
    if (!isDay(d)) return m;
    out.due = d;
    out.atStyle = true;
    return " ";
  });
  // ⏰ day time (or ⏰ time: on its due day, filled in below)
  s = s.replace(/⏰️?\s*(?:(\d{4}-\d{2}-\d{2})\s+)?(\d{1,2}:\d{2})/u, (_m, d: string | undefined, t: string) => {
    const time = t.padStart(5, "0");
    if (isTime(time) && (!d || isDay(d))) out.remind = { day: d ?? "", time };
    return " ";
  });
  s = s.replace(/(📅|⏳|🛫|✅)️?\s*(\d{4}-\d{2}-\d{2})/gu, (_m, e: string, d: string) => {
    if (isDay(d)) out[MARK[e]!] = d;
    return " ";
  });
  s = s.replace(/🔁️?\s*((?:every\s+[^📅⏳🛫✅⏰⏫🔼🔽🔺⏬#]+?)|daily|weekly|monthly|yearly)(?=\s*(?:$|[📅⏳🛫✅⏰⏫🔼🔽🔺⏬#]))/u, (m, r: string) => {
    const rep = parseRepeat(r);
    if (!rep) return m;
    out.repeat = rep;
    return " ";
  });
  s = s.replace(/[⏫🔼🔽🔺⏬]️?/gu, (e) => {
    const k = e.replace("️", ""), p = PRIORITY[k] ?? 0;
    if (p >= out.priority) (out.priority = p), (out.mark = k);
    return " ";
  });
  if (out.remind && !out.remind.day) {
    const d = out.due ?? out.scheduled;
    if (d) out.remind.day = d;
    else delete out.remind;
  }
  out.text = s.replace(/\s+/g, " ").trim();
  for (const m of out.text.matchAll(TAG)) out.tags.push(m[2]!.toLowerCase());
  return out;
}

/** Every task of a note's text (not in code blocks, not in its properties). */
export function readTasks(text: string): Task[] {
  const lines = text.split(/\r?\n/);
  const out: Task[] = [];
  let heading = "";
  let fence: string | null = null;
  let i = 0;
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    if (end > 0) i = end + 1;
  }
  for (; i < lines.length; i++) {
    const l = lines[i]!;
    const f = /^\s*(```+|~~~+)/.exec(l);
    if (f) {
      if (!fence) fence = f[1]![0]!;
      else if (f[1]![0] === fence) fence = null;
      continue;
    }
    if (fence) continue;
    const h = /^#{1,6}\s+(.*?)\s*#*$/.exec(l);
    if (h) {
      heading = h[1]!;
      continue;
    }
    const m = LINE.exec(l);
    if (!m) continue;
    out.push({ line: i, raw: l, status: statusOf(m[3]!), heading, depth: Math.floor(m[1]!.replace(/>/g, "").replace(/\t/g, "  ").length / 2), ...readMarks(m[4]!) });
  }
  return out;
}

/** A task's line written from its parts (its list sign and indent kept from `raw`). */
export function writeTask(t: Pick<Task, "raw" | "status" | "text" | "due" | "scheduled" | "start" | "done" | "remind" | "repeat" | "priority"> & Pick<Partial<Task>, "mark" | "extra" | "atStyle">): string {
  const m = LINE.exec(t.raw);
  const lead = m ? `${m[1]}${m[2]} ` : "- ";
  const parts = [t.text];
  // (its own mark while its priority is the one it says: 🔺 stays 🔺, ⏬ stays ⏬)
  if (t.priority) parts.push(t.mark && PRIORITY[t.mark] === t.priority ? t.mark : PRIORITY_MARK[t.priority]);
  if (t.repeat) parts.push(`🔁 ${repeatWords(t.repeat)}`);
  if (t.start) parts.push(`🛫 ${t.start}`);
  if (t.scheduled) parts.push(`⏳ ${t.scheduled}`);
  if (t.atStyle && t.due) {
    // (as it was written: Obsidian's Kanban's own marks; a reminder on another day than its own is written as a task's)
    parts.push(`@{${t.due}}`);
    if (t.remind) parts.push(t.remind.day === t.due ? `@@{${t.remind.time}}` : `⏰ ${t.remind.day} ${t.remind.time}`);
  } else {
    if (t.due) parts.push(`📅 ${t.due}`);
    if (t.remind) parts.push(`⏰ ${t.remind.day} ${t.remind.time}`);
  }
  if (t.done) parts.push(`✅ ${t.done}`);
  if (t.extra) parts.push(...t.extra);
  return `${lead}[${t.status}] ${parts.filter(Boolean).join(" ")}`;
}

/** A new task line from its words and marks. */
export const newTaskLine = (t: Omit<Partial<Task>, "text"> & { text: string }): string =>
  writeTask({ raw: "- [ ] ", status: " ", priority: 0, ...t });

/** Where a task is: its line, found again when the file moved it (lines added above) by its words. */
export function findTask(text: string, at: { line: number; raw: string }): number {
  const lines = text.split(/\r?\n/);
  if (lines[at.line] === at.raw) return at.line;
  let best = -1;
  for (let i = 0; i < lines.length; i++) if (lines[i] === at.raw && (best < 0 || Math.abs(i - at.line) < Math.abs(best - at.line))) best = i;
  return best;
}

/** The note's text with one line replaced (and more put above it), keeping the file's line ends. */
function replaceLine(text: string, line: number, next: string, above: readonly string[] = []): string {
  const nl = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  lines.splice(line, 1, ...above, next);
  return lines.join(nl);
}

export type TaskChange = Partial<Pick<Task, "status" | "text" | "due" | "scheduled" | "priority" | "repeat">> & {
  /** A reminder: null takes it off. */
  remind?: { day: Day; time: string } | null;
  due?: Day | undefined;
};

/**
 * The note's text with a task changed, or null when it is not there any more. Done: today's ✅ is added (taken off when undone); a
 * repeating task done leaves a new one above it for its next day, as Obsidian's Tasks does, with its dates moved as far.
 */
export function changeTask(text: string, at: { line: number; raw: string }, change: TaskChange, day: Day): string | null {
  const line = findTask(text, at);
  if (line < 0) return null;
  const t = readTasks(text).find((x) => x.line === line);
  if (!t) return null;
  const next: Task = { ...t, ...change, remind: change.remind === null ? undefined : (change.remind ?? t.remind) } as Task;
  if ("due" in change && change.due === undefined) delete next.due;
  if (change.status !== undefined && change.status !== t.status) {
    if (change.status === "x") next.done = day;
    else delete next.done;
  }
  const above: string[] = [];
  if (change.status === "x" && !isDone(t) && t.repeat) {
    const from = t.due ?? t.scheduled ?? t.start ?? day;
    // ("when done": the next one counted from the day it was done)
    const to = nextRepeat(t.repeat.whenDone ? day : from, t.repeat), shift = daysBetween(from, to);
    const moved = (d?: Day): Day | undefined => (d ? addDays(d, shift) : undefined);
    const fresh = { ...t, status: " " as Status, due: moved(t.due), scheduled: moved(t.scheduled), start: moved(t.start), done: undefined, remind: t.remind ? { day: addDays(t.remind.day, shift), time: t.remind.time } : undefined, extra: t.extra?.filter((x) => !/^(?:🆔|❌)/u.test(x)) };
    if (!fresh.due && !fresh.scheduled && !fresh.start) fresh.due = to;
    above.push(writeTask(fresh));
  }
  return replaceLine(text, line, writeTask(next), above);
}

/** The note's text with this task line taken out. */
export function removeTask(text: string, at: { line: number; raw: string }): string | null {
  const line = findTask(text, at);
  if (line < 0) return null;
  const nl = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  lines.splice(line, 1);
  return lines.join(nl);
}

/**
 * The note's text with a task added: under the heading `under` (made at the end when the note has none), else at the end of the note's
 * last list of tasks, else at its end.
 */
export function addTask(text: string, taskLine: string, under?: string): string {
  const nl = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.length ? text.split(/\r?\n/) : [];
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  if (under) {
    const h = lines.findIndex((l) => new RegExp(`^#{1,6}\\s+${under.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i").test(l));
    if (h < 0) return [...lines, ...(lines.length ? [""] : []), `## ${under}`, "", taskLine, ""].join(nl);
    let end = h + 1;
    while (end < lines.length && !/^#{1,6}\s/.test(lines[end]!)) end++;
    let at = end;
    while (at > h + 1 && lines[at - 1]!.trim() === "") at--;
    if (at === h + 1) lines.splice(h + 1, 0, "", taskLine);
    else lines.splice(at, 0, taskLine);
    return [...lines, ""].join(nl);
  }
  const tasks = readTasks(lines.join("\n"));
  const last = tasks[tasks.length - 1];
  if (last && last.line === lines.length - 1) lines.push(taskLine);
  else lines.push(...(lines.length ? [""] : []), taskLine);
  return [...lines, ""].join(nl);
}

/** The order tasks are listed in: not done first, then the earliest day (due, else scheduled), higher priority, then as written. */
export function taskOrder(a: Task, b: Task): number {
  if (isDone(a) !== isDone(b)) return isDone(a) ? 1 : -1;
  const da = a.due ?? a.scheduled ?? "9999", db = b.due ?? b.scheduled ?? "9999";
  if (da !== db) return da < db ? -1 : 1;
  if (a.priority !== b.priority) return b.priority - a.priority;
  return a.line - b.line;
}

/** The day a task belongs to on a calendar: its due day, else when it is scheduled, else when it starts. */
export const taskDay = (t: Task): Day | undefined => t.due ?? t.scheduled ?? t.start;
