// README pictures of the Notes view (its notes, tabs and splits, tasks, kanban, calendar and alarms): one picture-book project planned in
// ordinary notes, a kanban of its pages and a calendar of classes, all written here as an artist would write them (manifest.ts).
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { command } from "../e2e/harness";
import { test, expect, OUT, type Scene } from "./scene";

const md = (name: string, text: string) => ({ name, mimeType: "text/markdown", buffer: Buffer.from(text) });
/** A day from today, as notes and calendars write it (YYYY-MM-DD), and as an .ics writes it (YYYYMMDD). */
const dayOf = (offset: number): string => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const ics = (d: string) => d.replace(/-/g, "");

function files() {
  const [today, tomorrow, later, yesterday] = [dayOf(0), dayOf(1), dayOf(4), dayOf(-1)];
  const plan = md("Picture book plan.md", `---
tags: [picture-book, planning]
status: inking
---
# Picture book plan

Twelve pages about a walk on the first snowy day, in pencil and one warm colour.

## This week

- [x] Thumbnails of every page ✅ ${yesterday}
- [ ] Ink page 4 ⏫ 📅 ${today}
- [ ] Letter the cover 📅 ${tomorrow}
- [ ] Scan the pencils of pages 5 to 8 📅 ${later}
- [ ] Choose the paper for the proofs

## Look and feel

| Part | Choice |
| --- | --- |
| Line | soft pencil, then ink for the outlines |
| Colour | one warm yellow over greys |
| Lettering | Comic Neue, capitals |

See the [[Script - page 4]] and the pages' kanban.
`);
  const script = md("Script - page 4.md", `---
tags: [picture-book, script]
---
# Script: page 4

**Panel 1.** The boy at the window. Snow on the sill.

**Panel 2.** Close on his face: he has seen something outside.

**Panel 3.** Wide: the street white, one set of footprints.

> CAPTION: The first snow came in the night.
`);
  const journal = md("Warm-ups.md", `---
tags: [practice]
---
# Warm-ups

- Ten one-minute gestures before each session
- Five heads from life a day, ${today}
- One page of hands a week
`);
  const kanban = md("Picture book pages.md", `---

kanban-plugin: board

---

## Sketch

- [ ] Page 9 #thumbnail
- [ ] Page 10 #thumbnail
- [ ] Page 11
- [ ] Page 12

## Pencils

- [ ] Page 6 #snow <!--colour:#3e9b8f-->
    The street, wide, one set of footprints.
- [ ] Page 7 #snow
- [ ] Page 8

## Ink

- [ ] Page 4 #cover-spread <!--colour:#e5484d-->
    Outlines first, then the window frame.
- [ ] Page 5

## Done

**Complete**
- [x] Page 1
- [x] Page 2
- [x] Page 3
`);
  const cal = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//canvast shots//EN\r\nX-WR-CALNAME:Classes\r\n` +
    [["life", 0, "180000", "200000", "Life drawing", "RRULE:FREQ=WEEKLY;COUNT=6\r\n"], ["colour", 2, "100000", "120000", "Colour class", ""], ["editor", 6, "090000", "093000", "Pages to the editor", ""], ["print", 9, "140000", "150000", "Proofs at the print shop", ""], ["sketch", -3, "080000", "090000", "Sketching at the market", ""]]
      .map(([uid, off, s, e, what, rule]) => `BEGIN:VEVENT\r\nUID:${uid}@shots\r\nDTSTAMP:20260101T000000Z\r\nDTSTART:${ics(dayOf(off as number))}T${s}\r\nDTEND:${ics(dayOf(off as number))}T${e}\r\nSUMMARY:${what}\r\n${rule}END:VEVENT\r\n`).join("") +
    "END:VCALENDAR\r\n";
  return [plan, script, journal, kanban, { name: "Classes.ics", mimeType: "text/calendar", buffer: Buffer.from(cal) }];
}

const view = (s: Scene) => s.p.locator("#notes-view");
const tab = (s: Scene, id: string) => view(s).locator(`[data-tab="${id}"]`);

/** The project's notes, kanban and calendar in the library, and the Notes view open on its Notes page. */
async function project(s: Scene): Promise<void> {
  await s.library(files());
  await s.p.getByTestId("view-notes").click();
  await expect(s.p.locator("body")).toHaveAttribute("data-view", "notes");
  await tab(s, "notes").click();
  await expect(view(s).locator(".pl-note")).toHaveCount(4);
}
async function openNote(s: Scene, title: string): Promise<void> {
  await view(s).locator(".pl-note").filter({ hasText: title }).first().click();
  await expect(view(s).locator(".pl-group.is-active .pl-tab-page:not([hidden]) .cm-content")).toBeVisible();
}

test("notes-view", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 40 });
  await project(s);
  await openNote(s, "Picture book plan");
  await expect(view(s).locator(".pl-editor .cm-content")).toContainText("Ink page 4");
  await s.settle(800);
  await s.shot("notes-view");
});

test("notes-tabs", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 210 });
  await project(s);
  await openNote(s, "Picture book plan");
  // the script opened in a tab of its own (a middle click), then dragged beside the plan: two splits, side by side
  await view(s).locator(".pl-note").filter({ hasText: "Script" }).click({ button: "middle" });
  await expect(view(s).locator(".pl-ntab")).toHaveCount(2);
  const group = view(s).locator(".pl-group").first(), gb = (await group.boundingBox())!;
  await view(s).locator(".pl-ntab").filter({ hasText: /Script/ }).dragTo(group, { targetPosition: { x: gb.width * 0.85, y: gb.height * 0.5 } });
  await expect(view(s).locator(".pl-split[data-dir='row'] > .pl-group")).toHaveCount(2);
  await s.settle(800);
  await s.shot("notes-tabs");
});

test("tasks", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 150 });
  await project(s);
  await tab(s, "tasks").click();
  await expect(view(s).locator(".pl-task").filter({ hasText: "Ink page 4" })).toHaveCount(1);
  // a task typed in plain words, read as it is typed: its day, its time, its priority and its repeat
  await view(s).locator("[data-quick]").fill("Ink page 5 fri 9am !high every week");
  await expect(view(s).locator(".pl-quick-read")).toBeVisible();
  await s.settle(600);
  await s.shot("tasks");
});

test("kanban", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  await project(s);
  await tab(s, "boards").click();
  await view(s).locator("[data-board-pick]").filter({ hasText: "Picture book pages" }).click();
  await expect(view(s).locator(".pl-card").filter({ hasText: "Page 6" })).toHaveCount(1);
  await s.settle(800);
  await s.shot("kanban");
});

test("kanban-card", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 30 });
  await project(s);
  await tab(s, "boards").click();
  await view(s).locator("[data-board-pick]").filter({ hasText: "Picture book pages" }).click();
  await view(s).locator(".pl-card").filter({ hasText: "Page 4" }).locator("[data-card-edit]").click();
  const dlg = s.p.getByTestId("card-dialog");
  await expect(dlg).toBeVisible();
  await s.settle(600);
  await s.shot("kanban-card", await s.around({ els: ['[data-testid="card-dialog"]'], pad: 24 }));
});

test("calendar", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 200 });
  await project(s);
  await tab(s, "calendar").click();
  await expect(view(s).locator(".pl-ev").filter({ hasText: "Colour class" }).first()).toBeVisible();
  await s.settle(800);
  await s.shot("calendar");
});

test("alarm", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  await project(s);
  await tab(s, "tasks").click();
  await command(s.p, "planner.tryAlarm");
  const alarm = s.p.locator('#notices [data-notice^="alarm:"]');
  await expect(alarm).toBeVisible();
  await s.settle(400);
  // (the picture is taken here, not by shot(): shot() closes notices, and the alarm is the picture)
  await s.p.mouse.move(720, 894);
  const clip = await s.around({ els: ['#notices [data-notice^="alarm:"]'], pad: 40 });
  mkdirSync(OUT, { recursive: true });
  await s.p.screenshot({ path: resolve(OUT, "alarm.png"), clip });
});
