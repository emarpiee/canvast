// README pictures of "Notes": an artist's notes on a colour study, with its facts as properties, the study embedded, a checklist of what
// to look at and a plan for the next one; a second note it links to; and the note as a card beside the study on a canvas (manifest.ts).
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { test, expect, artFiles, type Scene } from "./scene";

const PEARS = artFiles("colour-yellow_pears")[0]!;
const GREYS = artFiles("grey-three_pears")[0]!;
const md = (name: string, text: string) => ({ name, mimeType: "text/markdown", buffer: Buffer.from(text) });
const STUDY = md("Yellow pears - study notes.md", `---
artist: "@emarpiee"
date: 2024-07-03
medium: Digital colour study
subject: Two pears on a table
status: studying
tags: [study, colour]
---
# Yellow pears: study notes

A colour study from life, *two pears on a table*, painted on 3 July 2024.

![[${PEARS}]]

## What to look at

- [x] One light from the left, warm on the pears
- [ ] The cast shadow, cooler and softer as it goes
- [ ] The light bounced back into the pears' shadow side

## Next study

| Pass | Tool | Aim |
| --- | --- | --- |
| 1 | Pen | the two big shapes and their shadow |
| 2 | Shapes | the table edge and the wall |
| 3 | Adjust | a greyscale copy to read the values |

> Compare the greys of [[Three pears - notes]].
`);
const GREYS_NOTE = md("Three pears - notes.md", `---
artist: "@emarpiee"
date: 2023-10-14
medium: Digital value study
---
# Three pears

The same subject a year earlier, in greys only: *three pears in a hard light* on a dark ground.
`);

async function notes(s: Scene): Promise<{ card: (n: string) => ReturnType<Scene["p"]["locator"]>; h: Record<string, string> }> {
  // (files and buffers cannot go in one input: the pictures as buffers too)
  const jpg = (f: string) => ({ name: f, mimeType: "image/jpeg", buffer: readFileSync(resolve("scripts/showcase/art", f)) });
  const h = await s.library([jpg(PEARS), jpg(GREYS), STUDY, GREYS_NOTE]);
  await s.p.getByTestId("view-assets").click();
  return { card: (n: string) => s.p.locator(`[data-testid="asset-card"][data-hash="${h[n]}"]`), h };
}

test("notes-editor", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 210 });
  const { card } = await notes(s);
  await card(STUDY.name).dblclick();
  await s.p.locator(".viewer-note .cm-line.me-h1").first().waitFor();
  await s.settle(800);
  await s.shot("notes-editor");
});

test("notes-links", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 210 });
  const { card } = await notes(s);
  await card(GREYS_NOTE.name).click();
  await expect(s.p.getByTestId("asset-backlinks")).toBeVisible();
  await s.p.getByTestId("asset-backlinks").scrollIntoViewIfNeeded();
  await s.settle();
  await s.shot("notes-links");
});

test("note-properties", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 40 });
  const { card } = await notes(s);
  await card(STUDY.name).click();
  await s.p.locator(".field-key").last().scrollIntoViewIfNeeded();
  await s.settle();
  await s.shot("note-properties", await s.around({ els: ['[data-testid="asset-inspector"]'], pad: 0 }));
});

test("notes-panel", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 200 });
  const { h } = await notes(s);
  await s.p.getByTestId("view-canvas").click();
  await s.canvas("Pears study");
  const ids = await s.placeRow([h[PEARS]!, h[STUDY.name]!]);
  await s.fit(ids, 0.6, [0.36, 0.5]);
  const b = (await s.box([ids[1]!]))!;
  await s.tool("select");
  await s.p.mouse.dblclick(Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2));
  await s.p.getByTestId("note-panel").locator(".cm-line.me-h1").first().waitFor();
  await s.settle(600);
  await s.shot("notes-panel");
});


test("notes-repair", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 150 });
  // Settings > Notes: links to pictures that find nothing (a file renamed or moved by another program) written again, once pressed
  await s.p.getByTestId("view-settings").click();
  await s.p.getByRole("tab", { name: /Notes/ }).click();
  const row = s.p.getByTestId("repair-note-links");
  await expect(row).toBeVisible();
  await row.click();
  await expect(s.p.locator("[data-repair-note]")).toBeVisible();
  await s.settle();
  await s.shot("notes-repair", await s.around({ els: ['.set-card:has([data-repair-links])'], pad: 12 }));
});

// The notes editor's own features, each in a note an artist would keep (manifest.ts says what each shows).
const PALETTE = md("Yellow pears palette.md", `# Yellow pears palette

The study's colours, for the next painting and for the board's swatches.

\`\`\`css
:root {
  --pear-yellow: #d9a62e;
  --shadow-olive: #6b5a2a;
  --table-cream: #efe7d4;
  --wall-umber: #6e5a3c;
  --stem-brown: #5a3a22;
}
\`\`\`

From a colour study of July 2024.
`);
const PROCESS = md("Study process.md", `# Study process

The order of a colour study, one pass at a time.

\`\`\`mermaid
graph LR
  A[Thumbnail] --> B[Big shapes]
  B --> C[Values in grey]
  C --> D[Colour]
  D --> E[Edges and details]
  C -. too dark .-> B
\`\`\`
`);
const CRITIQUE = md("Pears study - critique.md", `# Pears study: critique

> [!tip] What works
> The light from the left reads from across the room.

> [!warning] Watch the values
> The cast shadow is as dark as the stem, so they merge.

> [!question] Ask at the next class
> Does the back pear need a softer edge?

> [!quote] Note to self
> Squint first. Colour comes last.
`);
const CHECKLIST = md("Pears study - passes.md", `# Pears study: passes

- [x] Thumbnail of the whole set-up
- [/] Big shapes: the two pears and their shadow
- [!] Values in grey before any colour
- [?] Background: warm or cool
- [*] The highlight on the front pear
- [ ] Edges and details
`);

/** The open note in the library's viewer. */
const ed = (s: Scene) => s.p.getByTestId("note-editor");
async function open(s: Scene, file: ReturnType<typeof md>, extra: Array<ReturnType<typeof md>> = []): Promise<void> {
  const h = await s.library([file, ...extra]);
  await s.p.getByTestId("view-assets").click();
  await s.p.locator(`[data-testid="asset-card"][data-hash="${h[file.name]}"]`).dblclick();
  await ed(s).locator(".cm-line.me-h1").first().waitFor();
}
/** The cursor on the note's last line, so every block above is drawn. */
async function away(s: Scene): Promise<void> {
  await ed(s).locator(".cm-content .cm-line").last().click();
  await s.p.keyboard.press("End");
}

test("notes-modes", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 210 });
  await open(s, CHECKLIST);
  await away(s);
  await s.p.keyboard.press("Control+e");
  await ed(s).locator(".me-preview h1").waitFor();
  await ed(s).locator('[data-me="modes"]').click();
  await s.p.locator('.pop-menu [data-id="note.tool.live"]').waitFor();
  await s.settle();
  const c = await s.around({ els: [".me-toolbar", ".pop-menu", ".me-preview ul"], pad: 20 });
  const top = (await ed(s).locator(".me-toolbar").boundingBox())!.y;
  await s.shot("notes-modes", { ...c, y: Math.round(top), height: c.height - Math.round(top - c.y) });
});

test("notes-selection-bar", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 210 });
  await open(s, PALETTE);
  const line = ed(s).locator(".cm-line", { hasText: "The study's colours" });
  await line.click();
  await s.p.keyboard.press("End");
  for (let i = 0; i < "for the next painting and for the board's swatches.".length; i++) await s.p.keyboard.press("Shift+ArrowLeft");
  await ed(s).locator(".me-selbar").filter({ visible: true }).waitFor();
  await s.settle();
  await s.shot("notes-selection-bar", await s.around({ els: [".me-selbar", ".cm-line.me-h1"], pad: 24 }));
});

test("notes-callouts", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  await open(s, CRITIQUE);
  await away(s);
  await s.p.keyboard.press("Control+e");
  await ed(s).locator(".me-preview .callout").first().waitFor();
  await s.settle();
  await s.shot("notes-callouts", await s.around({ els: [".me-preview .me-page"], pad: 8 }));
});

test("notes-task-states", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 150 });
  await open(s, CHECKLIST);
  await away(s);
  await ed(s).locator(".me-task-star").dispatchEvent("mousedown");
  await s.p.locator(".pop-menu.is-columns").waitFor();
  await s.settle();
  await s.shot("notes-task-states", await s.around({ els: [".viewer-note .cm-line.me-h1", ".pop-menu.is-columns"], pad: 16 }));
});

test("notes-code", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 230 });
  await open(s, PALETTE);
  await away(s);
  await ed(s).locator(".me-code-card").first().hover();
  await ed(s).locator(".me-code-numbers-btn").first().click();
  await away(s);
  await s.p.keyboard.press("Control+e");
  await ed(s).locator(".me-preview pre .me-code-lang").waitFor();
  await s.settle();
  await s.shot("notes-code", await s.around({ els: [".me-preview .me-page"], pad: 8 }));
});

test("notes-diagram", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 200 });
  await open(s, PROCESS);
  await away(s);
  await s.p.keyboard.press("Control+e");
  await ed(s).locator(".me-preview .me-diagram > svg").waitFor({ timeout: 20_000 });
  await ed(s).locator(".me-preview .me-diagram > svg").click();
  await s.p.locator(".me-lightbox .me-lightbox-drawn > svg").waitFor();
  await s.settle(500);
  await s.shot("notes-diagram");
});

test("notes-paste-link", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 210 });
  await open(s, PALETTE);
  await away(s);
  await s.p.keyboard.type("See the reference photo: ");
  await ed(s).locator(".cm-content").first().evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", "https://example.com/references/pears-on-a-table.jpg");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(s.p.locator('.pop-menu [data-id="note.paste.link"]')).toBeFocused();
  await s.settle();
  await s.shot("notes-paste-link", await s.around({ els: [".pop-menu", ".viewer-note .cm-line:last-child"], pad: 24 }));
});

test("notes-outline", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 210 });
  await s.p.evaluate(() => window.__canvastDebug.setSetting("notes.outline", "right"));
  const { card } = await notes(s);
  await card(STUDY.name).dblclick();
  await ed(s).locator(".me-outline .me-outline-item").first().waitFor();
  await s.settle(800);
  await s.shot("notes-outline");
});

test("notes-link-popover", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 200 });
  const { card } = await notes(s);
  await card(STUDY.name).dblclick();
  await away(s);
  const link = ed(s).locator('[data-wiki="Three pears - notes"]');
  await link.scrollIntoViewIfNeeded();
  await link.hover();
  await s.p.locator(".me-link-pop .me-link-pop-title").waitFor();
  await s.settle(500);
  await s.shot("notes-link-popover", await s.around({ els: [".me-link-pop", '[data-wiki="Three pears - notes"]'], pad: 24 }));
});

test("notes-props-in-note", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 40 });
  const { card } = await notes(s);
  await card(STUDY.name).dblclick();
  await ed(s).locator(".cm-line.me-h1").first().waitFor();
  if (!(await s.p.getByTestId("asset-props-in-note").isVisible())) await s.p.locator(".viewer-details").click();
  await s.p.getByTestId("asset-props-in-note").click();
  await ed(s).locator(".note-props-slot [data-testid='asset-notes']").waitFor();
  await s.settle(500);
  await s.shot("notes-props-in-note", await s.around({ els: [".note-props-slot", ".viewer-note .cm-line.me-h1"], pad: 16 }));
});

test("notes-styles", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 300 });
  await s.p.evaluate(() => { const set = window.__canvastDebug.setSetting; set("notes.style.headingColours", "rainbow"); });
  await s.p.getByTestId("view-settings").click();
  await s.p.getByRole("tab", { name: /Notes/ }).click();
  const sample = s.p.getByTestId("note-style-sample");
  await s.p.locator(".set-card:has([data-reset-styles]) .set-card-head").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await expect(sample).toBeVisible();
  await s.settle(500);
  await s.shot("notes-styles", await s.around({ els: [".set-card:has([data-reset-styles]) .set-card-head", '[data-testid="note-style-sample"]'], pad: 12 }));
});

test("notes-keys", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 150 });
  await s.p.evaluate(() => window.__canvastDebug.setSetting("notes.keys", "vim"));
  await s.p.setViewportSize({ width: 1100, height: 520 }); // (a short window: the note's last lines and Vim's line under them, close together)
  await open(s, CHECKLIST);
  await away(s);
  // (out of insert mode, then Vim's command line, :w typed: saves the note)
  await s.p.keyboard.press("Escape");
  await s.p.keyboard.type(":w");
  await ed(s).locator(".cm-vim-panel input").waitFor();
  await s.settle();
  await s.shot("notes-keys", await s.around({ els: [".viewer-note .cm-line >> nth=-4", ".cm-vim-panel"], pad: 16 }));
});
