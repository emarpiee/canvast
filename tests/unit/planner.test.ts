import { describe, expect, it } from "vitest";
import { addMonths, dayOfNote, monthGrid, momentOf, nextRepeat, parseQuick, parseRepeat } from "../../src/planner/dates";
import { addTask, changeTask, readTasks, taskOrder, writeTask } from "../../src/planner/tasks";
import { boardFromJson, boardToJson, cardLines, cardParts, cardText, boardTitle, isBoard, mergeBoard, moveCard, newBoard, readBoard, withBoardTitle, writeBoard } from "../../src/planner/kanban";
import { newCalendar, nthWeekday, occurrences, readCalendar, writeCalendar } from "../../src/planner/ics";
import { alarmsBetween } from "../../src/planner/alarm-times";

// A fixed "now": Wednesday 16 December 2026, 10:00 local.
const NOW = new Date(2026, 11, 16, 10, 0).getTime();

describe("quick add", () => {
  it("reads days, times, priority and repeats out of the words", () => {
    expect(parseQuick("Ink page 4 tomorrow 9am !high", NOW)).toEqual({ text: "Ink page 4", due: "2026-12-17", time: "09:00", priority: 3 });
    expect(parseQuick("Call Ana fri at 14:30", NOW)).toMatchObject({ text: "Call Ana", due: "2026-12-18", time: "14:30" });
    expect(parseQuick("Sketch every week", NOW)).toMatchObject({ text: "Sketch", due: "2026-12-16", repeat: { every: 1, unit: "week" } });
    expect(parseQuick("Send files 20 dec", NOW)).toMatchObject({ text: "Send files", due: "2026-12-20" });
    expect(parseQuick("Renew 5 jan", NOW).due).toBe("2027-01-05"); // (a day already past this year: next year's)
    expect(parseQuick("Review in 3 days", NOW).due).toBe("2026-12-19");
    expect(parseQuick("Stretch 8:00", NOW)).toMatchObject({ due: "2026-12-17", time: "08:00" }); // (a time already past today: tomorrow's)
    expect(parseQuick("Read page 12 of the book", NOW)).toEqual({ text: "Read page 12 of the book", priority: 0 });
    expect(parseQuick("Monday meeting next monday", NOW).due).toBe("2026-12-21");
    // (a word that is also a short day's name is a day only with "on", "next" or "this" before it)
    expect(parseQuick("Paint the sun study", NOW)).toEqual({ text: "Paint the sun study", priority: 0 });
    expect(parseQuick("Paint the sun study on sun", NOW)).toMatchObject({ text: "Paint the sun study", due: "2026-12-20" });
  });
  it("repeats and months", () => {
    expect(parseRepeat("every 2 weeks")).toEqual({ every: 2, unit: "week" });
    expect(nextRepeat("2026-12-18", { every: 1, unit: "weekday" })).toBe("2026-12-21");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    const g = monthGrid(2026, 11, 1);
    expect(g).toHaveLength(42);
    expect(g[0]).toBe("2026-11-30"); // (December 2026 starts on a Tuesday: the page starts on the Monday before)
  });
});

const NOTE = `---
tags: [comic]
---
# Page 4

- [ ] Pencils #comic 📅 2026-12-17 ⏫
- [x] Script ✅ 2026-12-10
  - [/] Thumbnails ⏰ 2026-12-16 15:00

\`\`\`
- [ ] not a task
\`\`\`

## Later
- [ ] Colours 🔁 every week 📅 2026-12-18 ⏰ 09:30
`;

describe("tasks", () => {
  it("reads every task, its marks, heading and depth", () => {
    const t = readTasks(NOTE);
    expect(t.map((x) => x.text)).toEqual(["Pencils #comic", "Script", "Thumbnails", "Colours"]);
    expect(t[0]).toMatchObject({ status: " ", due: "2026-12-17", priority: 3, tags: ["comic"], heading: "Page 4", depth: 0 });
    expect(t[1]).toMatchObject({ status: "x", done: "2026-12-10" });
    expect(t[2]).toMatchObject({ status: "/", depth: 1, remind: { day: "2026-12-16", time: "15:00" } });
    expect(t[3]).toMatchObject({ heading: "Later", repeat: { every: 1, unit: "week" }, remind: { day: "2026-12-18", time: "09:30" } });
  });
  it("writes a task back as it read it", () => {
    const parts = (t: ReturnType<typeof readTasks>[number]) => [t.text, t.status, t.due ?? null, t.priority, t.repeat ?? null, t.remind ?? null, t.done ?? null];
    for (const t of readTasks(NOTE)) expect(parts(readTasks(writeTask(t))[0]!)).toEqual(parts(t));
  });
  it("ticks a task with today's date, and a repeat leaves its next one", () => {
    const [pencils, , , colours] = readTasks(NOTE);
    const done = changeTask(NOTE, pencils!, { status: "x" }, "2026-12-16")!;
    expect(done.split("\n")[5]).toBe("- [x] Pencils #comic ⏫ 📅 2026-12-17 ✅ 2026-12-16");
    const rep = changeTask(NOTE, colours!, { status: "x" }, "2026-12-16")!;
    const after = readTasks(rep).filter((x) => x.text === "Colours");
    expect(after.map((x) => [x.status, x.due, x.remind?.day])).toEqual([[" ", "2026-12-25", "2026-12-25"], ["x", "2026-12-18", "2026-12-18"]]);
    // a file changed meanwhile (a line added above): the task is found by its words
    expect(changeTask("Intro\n" + NOTE, pencils!, { status: "x" }, "2026-12-16")).toContain("- [x] Pencils");
    expect(changeTask("nothing here", pencils!, { status: "x" }, "2026-12-16")).toBeNull();
  });
  it("adds a task under a heading, making the heading when there is none", () => {
    expect(addTask("# Inbox\n", "- [ ] One")).toBe("# Inbox\n\n- [ ] One\n");
    expect(addTask("# Day\n\n## Tasks\n- [ ] One\n\n## Notes\nHi\n", "- [ ] Two", "Tasks")).toBe("# Day\n\n## Tasks\n- [ ] One\n- [ ] Two\n\n## Notes\nHi\n");
    expect(addTask("# Day\n", "- [ ] One", "Tasks")).toBe("# Day\n\n## Tasks\n\n- [ ] One\n");
  });
  it("orders: open first, earliest day, then priority", () => {
    const t = readTasks("- [x] a 📅 2026-01-01\n- [ ] b\n- [ ] c 📅 2026-12-20 🔽\n- [ ] d 📅 2026-12-20 ⏫");
    expect([...t].sort(taskOrder).map((x) => x.text)).toEqual(["d", "c", "b", "a"]);
  });
});

describe("boards", () => {
  it("reads and writes an Obsidian Kanban board without losing anything", () => {
    const text = newBoard(["To do", "Done"]);
    expect(isBoard(text)).toBe(true);
    expect(isBoard("# Just a note")).toBe(false);
    const b = readBoard(text);
    b.columns[0]!.cards.push({ text: "Pencils 📅 2026-12-17", checked: false, more: ["  details"] });
    const written = writeBoard(b);
    expect(readBoard(written)).toEqual(b);
    expect(written).toContain("**Complete**");
    expect(written).toContain("%% kanban:settings");
    // its cards are tasks, at the lines the board says
    const t = readTasks(written);
    expect(t.map((x) => [x.text, x.heading])).toEqual([["Pencils", "To do"]]);
    expect(cardLines(written)).toEqual([{ col: 0, card: 0, line: t[0]!.line }]);
  });
  it("moving a card into a Complete column ticks it; out of one unticks it", () => {
    let b = readBoard(newBoard(["To do", "Done"]));
    b.columns[0]!.cards.push({ text: "A", checked: false, more: [] }, { text: "B", checked: false, more: [] });
    b = moveCard(b, { col: 0, card: 0 }, { col: 1, card: 0 });
    expect(b.columns[1]!.cards[0]).toMatchObject({ text: "A", checked: true });
    b = moveCard(b, { col: 1, card: 0 }, { col: 0, card: 5 });
    expect(b.columns[0]!.cards.map((c) => [c.text, c.checked])).toEqual([["B", false], ["A", false]]);
    // within a column, down one
    b = moveCard(b, { col: 0, card: 0 }, { col: 0, card: 2 });
    expect(b.columns[0]!.cards.map((c) => c.text)).toEqual(["A", "B"]);
  });
  it("keeps a kanban's title in its file, whatever the title, its columns and other properties untouched", () => {
    const plain = newBoard(["To do", "Done"]);
    expect(boardTitle(plain)).toBe("");
    for (const title of ["Kanban 2", "Chapter 1: \"ink\" #3", "2026"]) {
      const once = withBoardTitle(withBoardTitle(plain, "Old"), title);
      expect(boardTitle(once)).toBe(title);
      expect(once).not.toContain("Old");
      expect(isBoard(once)).toBe(true);
      expect(readBoard(once).columns).toEqual(readBoard(plain).columns);
      expect(boardTitle(writeBoard(readBoard(once)))).toBe(title); // (an edit of the kanban keeps it)
    }
  });
  it("reads CryptPad's kanban JSON (and Trello's), and writes it back for CryptPad", () => {
    const cp = { list: [1, 2], data: { 1: { id: 1, title: "To do", item: [11], color: "color1" }, 2: { id: 2, title: "Done", item: [] } }, items: { 11: { id: 11, title: "Ink cover", body: "Blue and **gold**\n\nSecond", tags: ["Big job"], color: "e5484d" } } };
    const b = boardFromJson(cp)!;
    expect(writeBoard(b)).toContain("## To do <!--colour:#e5484d-->\n\n- [ ] Ink cover #big-job <!--colour:#e5484d-->\n    Blue and **gold**\n    \n    Second");
    expect(boardToJson(readBoard(writeBoard(b)))).toMatchObject({ list: [1, 2], data: { 1: { title: "To do", color: "e5484d" }, 2: { title: "Done", item: [] } } });
    expect(Object.values(boardToJson(b).items)[0]).toMatchObject({ title: "Ink cover", body: "Blue and **gold**\n\nSecond", tags: ["big-job"], color: "e5484d" });
    const trello = { lists: [{ id: "a", name: "Doing" }], cards: [{ name: "Sketch", desc: "", idList: "a", labels: [{ color: "green", name: "Art" }] }] };
    expect(writeBoard(boardFromJson(trello)!)).toContain("## Doing\n\n- [ ] Sketch #art <!--colour:#30a46c-->");
    expect(boardFromJson({ nothing: 1 })).toBeNull();
  });
});

const ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//Other//EN",
  "X-WR-CALNAME:Studio",
  "X-APPLE-CALENDAR-COLOR:#30A46C",
  "BEGIN:VTIMEZONE",
  "TZID:Europe/Paris",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0200",
  "END:STANDARD",
  "END:VTIMEZONE",
  "BEGIN:VEVENT",
  "UID:a@x",
  "DTSTART;TZID=Europe/Paris:20261216T140000",
  "DTEND;TZID=Europe/Paris:20261216T153000",
  "SUMMARY:Life drawing\\, room 2",
  "LOCATION:Atelier",
  "RRULE:FREQ=WEEKLY;BYDAY=WE,FR;COUNT=4",
  "EXDATE;TZID=Europe/Paris:20261218T140000",
  "X-OTHER:kept",
  "BEGIN:VALARM",
  "TRIGGER:-PT15M",
  "ACTION:DISPLAY",
  "END:VALARM",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:b@x",
  "DTSTART;VALUE=DATE:20261224",
  "DTEND;VALUE=DATE:20261226",
  "SUMMARY:Holidays",
  "DESCRIPTION:Long line that goes on and on so that it has to be folded by the writer across more than one line of the file",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("other apps' marks", () => {
  const OTHER = [
    "- [>] Forwarded 🔺 ➕ 2026-12-01 🆔 abc ⛔ xyz",
    "- [ ] Water plants 🔁 every week when done 📅 2026-12-16 ⏬",
    "> - [ ] In a quote 📅 2026-12-17",
  ].join("\n");
  it("reads them and writes them back as they were", () => {
    const [fwd, plants, quoted] = readTasks(OTHER);
    expect(fwd).toMatchObject({ status: ">", text: "Forwarded", priority: 3, extra: ["➕ 2026-12-01", "🆔 abc", "⛔ xyz"] });
    expect(plants).toMatchObject({ priority: 1, repeat: { every: 1, unit: "week", whenDone: true } });
    expect(quoted).toMatchObject({ text: "In a quote", due: "2026-12-17" });
    // a change of its day keeps every other mark, its own status and its quote
    const moved = changeTask(OTHER, fwd!, { due: "2026-12-20" }, "2026-12-16")!;
    expect(moved.split("\n")[0]).toMatch(/^- \[>\] Forwarded 🔺 .*➕ 2026-12-01 🆔 abc ⛔ xyz/);
    expect(changeTask(OTHER, quoted!, { status: "x" }, "2026-12-16")!.split("\n")[2]).toMatch(/^> - \[x\] In a quote/);
  });
  it("a repeat counted from when it is done counts from the day it is done", () => {
    const [, plants] = readTasks(OTHER);
    const after = readTasks(changeTask(OTHER, plants!, { status: "x" }, "2026-12-20")!).filter((t) => t.text === "Water plants");
    expect(after.map((t) => [t.status, t.due])).toEqual([[" ", "2026-12-27"], ["x", "2026-12-16"]]);
    expect(after[0]!.repeat?.whenDone).toBe(true);
  });
  it("kanban cards keep Obsidian Kanban's @{day} and @@{time}", () => {
    const p = cardParts("Ink cover #comic @{2026-12-20} @@{09:30}");
    expect(p).toMatchObject({ title: "Ink cover", tags: ["comic"], task: { due: "2026-12-20", remind: { day: "2026-12-20", time: "09:30" } } });
    expect(cardText(p.task, "Ink the cover", p.tags, { due: "2026-12-21", remind: { day: "2026-12-21", time: "10:00" } })).toBe("Ink the cover #comic @{2026-12-21} @@{10:00}");
    // a card with the tasks' marks keeps them as written
    const q = cardParts("Letter page 3 📅 2026-12-18");
    expect(q.title).toBe("Letter page 3");
    expect(cardText(q.task, q.title, [])).toBe("Letter page 3 📅 2026-12-18");
  });
  it("a kanban imported into another adds its cards to the columns of the same name, and its other columns after", () => {
    const into = readBoard("---\n\nkanban-plugin: board\n\n---\n\n## To do\n\n- [ ] Sketch\n\n## Done\n\n**Complete**\n- [x] Pick paper\n\n");
    const from = readBoard("---\n\nkanban-plugin: board\n\n---\n\n## to do\n\n- [ ] Ink\n\n## Lettered\n\n- [ ] Balloons\n\n");
    const out = mergeBoard(into, from);
    expect(out.columns.map((c) => [c.title, c.cards.map((k) => k.text)])).toEqual([["To do", ["Sketch", "Ink"]], ["Done", ["Pick paper"]], ["Lettered", ["Balloons"]]]);
    expect(into.columns[0]!.cards).toHaveLength(1); // (the kanban given is not changed)
  });
  it("a # followed by digits only is part of a card's or a task's title, as in notes: no tag", () => {
    const p = cardParts("Comic Strip #01 #inking #2b");
    expect(p).toMatchObject({ title: "Comic Strip #01", tags: ["inking", "2b"] });
    expect(cardText(p.task, p.title, p.tags)).toBe("Comic Strip #01 #inking #2b");
    expect(readTasks("- [ ] Ink page #4 #comic")[0]!.tags).toEqual(["comic"]);
  });
});

describe("calendars", () => {
  it("reads events, repeats, reminders and keeps what it does not use", () => {
    const c = readCalendar(ICS);
    expect(c).toMatchObject({ name: "Studio", colour: "#30A46C" });
    const [life, hol] = c.events;
    // (14:00 in Paris is 13:00 UTC in December: shown in this computer's time, wherever it is)
    const local = (utc: number): [string, string] => {
      const d = new Date(utc), two = (n: number): string => String(n).padStart(2, "0");
      return [`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, `${two(d.getHours())}:${two(d.getMinutes())}`];
    };
    const [start, startTime] = local(Date.UTC(2026, 11, 16, 13, 0)), [end, endTime] = local(Date.UTC(2026, 11, 16, 14, 30));
    expect(life).toMatchObject({ title: "Life drawing, room 2", start, startTime, end, endTime, alarms: [15], except: [local(Date.UTC(2026, 11, 18, 13, 0))[0]] });
    expect(life!.rule).toEqual({ freq: "WEEKLY", interval: 1, count: 4, byDay: [3, 5] });
    expect(hol).toMatchObject({ start: "2026-12-24", end: "2026-12-25" });
    expect(hol!.startTime).toBeUndefined();
    // the same calendar after a round trip
    const again = readCalendar(writeCalendar(c));
    expect(again.events.map(({ extra, ...e }) => e)).toEqual(c.events.map(({ extra, ...e }) => e));
    expect(writeCalendar(c)).toContain("X-OTHER:kept");
    expect(writeCalendar(c)).toContain("BEGIN:VTIMEZONE");
    expect(writeCalendar(c).split("\r\n").every((l) => l.length <= 75)).toBe(true);
    // (a time written for a zone is written back as the same moment in UTC)
    expect(writeCalendar(c)).toContain("DTSTART:20261216T130000Z");
  });
  it("reads one time of a series changed in another app, and every 2nd Tuesday", () => {
    const moved = ICS.replace("END:VCALENDAR", ["BEGIN:VEVENT", "UID:a@x", "RECURRENCE-ID;TZID=Europe/Paris:20261223T140000", "DTSTART:20261224T090000", "DTEND:20261224T100000", "SUMMARY:Life drawing (moved)", "END:VEVENT", "END:VCALENDAR"].join("\r\n"));
    const c = readCalendar(moved);
    const life = c.events.find((e) => e.uid === "a@x")!, once = c.events.find((e) => e.series === "a@x")!;
    expect(once).toMatchObject({ title: "Life drawing (moved)", start: "2026-12-24", startTime: "09:00" });
    expect(occurrences(life, "2026-12-01", "2027-01-31").map((o) => o.start)).not.toContain(once.instead);
    expect(writeCalendar(c).match(/UID:a@x/g)).toHaveLength(2); // (both written back under the series' UID)
    expect(nthWeekday("2027-02-01", { n: 2, day: 2 })).toBe("2027-02-09");
    expect(nthWeekday("2027-03-01", { n: -1, day: 5 })).toBe("2027-03-26");
    const nth = readCalendar(ICS.replace("RRULE:FREQ=WEEKLY;BYDAY=WE,FR;COUNT=4", "RRULE:FREQ=MONTHLY;BYDAY=3WE")).events[0]!;
    expect(occurrences(nth, "2027-01-01", "2027-03-31").map((o) => o.start)).toEqual(["2027-01-20", "2027-02-17", "2027-03-17"]);
  });
  it("lists the times a repeating event happens", () => {
    const [life, hol] = readCalendar(ICS).events;
    // Wed 16, (Fri 18 left out), Wed 23, Fri 25: four counted, three shown
    expect(occurrences(life!, "2026-12-01", "2027-01-31").map((o) => o.start)).toEqual(["2026-12-16", "2026-12-23", "2026-12-25"]);
    expect(occurrences(hol!, "2026-12-25", "2026-12-25").map((o) => o.start)).toEqual(["2026-12-24"]); // (its second day is in view)
    const daily = readCalendar(newCalendar("x")).events;
    expect(daily).toEqual([]);
    const monthly = readCalendar(ICS.replace("RRULE:FREQ=WEEKLY;BYDAY=WE,FR;COUNT=4", "RRULE:FREQ=MONTHLY;INTERVAL=2").replace("EXDATE;TZID=Europe/Paris:20261218T140000\r\n", "")).events[0]!;
    expect(occurrences(monthly, "2027-01-01", "2027-06-30").map((o) => o.start)).toEqual(["2027-02-16", "2027-04-16", "2027-06-16"]);
  });
});

describe("alarms", () => {
  it("rings tasks' reminders and events' reminders in order, never a done task", () => {
    const tasks = readTasks(NOTE);
    const calendar = readCalendar(ICS);
    const from = momentOf("2026-12-16", "00:00"), to = momentOf("2026-12-18", "23:59");
    const a = alarmsBetween({ tasks: [{ hash: "n1", name: "Page 4.md", tasks }], calendars: [{ hash: "c1", calendar }] }, from, to);
    // (the event is at 14:00 in Paris, its reminder 15 minutes before: 12:45 UTC, wherever the computer is; the tasks' at their own times)
    const want: Array<[string, string, number]> = [
      ["event", "Life drawing, room 2", Date.UTC(2026, 11, 16, 12, 45)],
      ["task", "Thumbnails", momentOf("2026-12-16", "15:00")],
      ["task", "Colours", momentOf("2026-12-18", "09:30")],
    ];
    expect(a.map((x) => [x.kind, x.title, x.at])).toEqual(want.sort((x, y) => x[2] - y[2]));
    expect(a.find((x) => x.title === "Thumbnails")!.detail).toBe("Page 4");
    const ticked = readTasks(changeTask(NOTE, tasks[2]!, { status: "x" }, "2026-12-16")!);
    expect(alarmsBetween({ tasks: [{ hash: "n1", name: "Page 4.md", tasks: ticked }], calendars: [] }, from, to).map((x) => x.title)).toEqual(["Colours"]);
  });

  it("a snoozed alarm whose task is done since never rings again, and a notice says so once (B82)", async () => {
    (globalThis as { document?: unknown }).document ??= { title: "", hidden: false, addEventListener() {}, removeEventListener() {} };
    const { AlarmClock } = await import("../../src/planner/alarms");
    let tasks = readTasks(NOTE);
    const thumbs = alarmsBetween({ tasks: [{ hash: "n1", name: "Page 4.md", tasks }], calendars: [] }, 0, Infinity).find((x) => x.title === "Thumbnails")!;
    const said: string[] = [];
    const store = { ready: true, deps: { settings: { get: (k: string) => (k === "planner.alarms" ? "1" : k === "planner.alarmState" ? JSON.stringify({ last: Date.now(), rung: {}, snoozed: { [thumbs.id]: { until: Date.now() + 600_000, alarm: thumbs } } }) : "") } }, rows: [{ hash: "n1", name: "Page 4.md", kind: "note" }], tasksOf: () => tasks, calendars: () => [] };
    const clock = new AlarmClock(store as never, { push: (n: { text: string }) => void said.push(n.text), close() {} } as never);
    clock.look();
    expect(clock.upcoming(1).map((x) => x.title), "snoozed, its task still to do: it rings later").toContain("Thumbnails");
    expect(said).toEqual([]);
    tasks = readTasks(changeTask(NOTE, tasks.find((t) => t.text === "Thumbnails")!, { status: "x" }, "2026-12-16")!);
    clock.look();
    expect(clock.upcoming(1).map((x) => x.title)).not.toContain("Thumbnails");
    expect(said).toEqual(["Snoozed alarm cancelled: Thumbnails"]);
    clock.look();
    expect(said, "said once").toHaveLength(1);
  });
});

describe("day notes", () => {
  it("are known by their name, or by their first heading once renamed from it", () => {
    expect(dayOfNote("2026-12-20", "")).toBe("2026-12-20");
    expect(dayOfNote("sunday-20-december-2026", "# Sunday, 20 December 2026\n\n## Tasks")).toBe("2026-12-20");
    expect(dayOfNote("20 december 2026", "# 20 December 2026")).toBe("2026-12-20");
    expect(dayOfNote("inbox", "# Wednesday 21 October 2026")).toBe("2026-10-21");
    expect(dayOfNote("Ideas", "# Ideas\n\n2026-12-20")).toBeUndefined();
  });
});
