// README pictures of "Comics and storyboards": the comic tools shown for what they can do (comic-demo.ts), made in canvast with its own
// tools: a page drawn with the Panel tool and lettered with every kind of balloon, the panel layouts and a cut at an angle, the balloon
// kinds side by side, a tail and its options, and type set in fonts of one's own. No story and no scene (manifest.ts).
import { test } from "./scene";
import { balloon, demoPage, letteredPage, run } from "./comic-demo";

test("comic", async ({ scene: s }) => {
  test.setTimeout(360_000); // (a page of panels and five balloons, each set up as a person would)
  await s.look({ theme: "dark", hue: 210 });
  await s.fonts();
  await s.canvas("Page 1");
  const { page } = await letteredPage(s);
  await s.shot("comic", await s.around({ objects: [page], pad: 20 }));
});

test("balloon-kinds", async ({ scene: s }) => {
  test.setTimeout(360_000);
  await s.look({ theme: "light", hue: 30, pattern: "none" });
  await s.fonts();
  await s.canvas("Lettering");
  // every kind side by side, its tail pointing another way each time; the last with two tails, for two speakers
  const cols = [330, 720, 1110], top = [170, 480];
  const made: string[] = [];
  const box = (c: number, r: number, w = 280, h = 140): [number, number, number, number] => [cols[c]! - w / 2, top[r]!, cols[c]! + w / 2, top[r]! + h];
  made.push(await balloon(s, { box: box(0, 0), words: "SPEECH", kind: "speech", tip: [cols[0]! - 120, top[0]! + 230], size: 24 }));
  made.push(await balloon(s, { box: box(1, 0), words: "THOUGHT...", kind: "thought", tip: [cols[1]! + 120, top[0]! + 235], size: 24 }));
  made.push(await balloon(s, { box: box(2, 0, 280, 170), words: "SHOUT!", kind: "shout", tip: [cols[2]!, top[0]! + 260], font: "bangers", size: 38 }));
  made.push(await balloon(s, { box: box(0, 1, 300, 70), words: "A CAPTION BOX", kind: "caption", noTail: true, fill: "#f3e3a6", size: 22 }));
  made.push(await balloon(s, { box: box(1, 1), words: "a soft voice", kind: "soft", tip: [cols[1]! - 200, top[1]! + 40], size: 24 }));
  made.push(await balloon(s, { box: box(2, 1), words: "TWO SPEAKERS", kind: "speech", tips: [[cols[2]! - 120, top[1]! + 230], [cols[2]! + 120, top[1]! + 230]], size: 22 }));
  await s.select([made[2]!]);
  await s.settle();
  await s.control("[data-bln='preset']"); // (the Balloon chip's options open: its Preset)
  await s.shot("balloon-kinds", await s.around({ objects: made, els: ["[data-bln='preset']", ...(await s.chipEls())], pad: 30 }));
});

test("balloons", async ({ scene: s }) => {
  test.setTimeout(360_000);
  await s.look({ theme: "dark", hue: 30, pattern: "none" });
  await s.fonts();
  await s.canvas("Lettering");
  // one balloon, its tail dragged to where it points: selected, with the tail's handles and the Tail chip's options
  const id = await balloon(s, { box: [430, 250, 800, 440], words: "THE TAIL POINTS WHERE YOU DRAG IT", kind: "speech", tip: [380, 600], size: 22 });
  await s.select([id]);
  await s.settle();
  await s.control("[data-bln='tail']");
  await s.shot("balloons", await s.around({ objects: [id], els: ["[data-bln='tail']", ...(await s.chipEls())], pad: 60 }));
});

test("text", async ({ scene: s }) => {
  test.setTimeout(240_000);
  await s.look({ theme: "dark", hue: 220 });
  await s.fonts();
  await s.canvas("Type");
  // a plain card to set type on: a subtitle in Cormorant Garamond italic under, the title in Bangers being written over it
  const before = new Set(await s.ids());
  await run(s, "item.create", { kind: "rect", x: 470, y: 260, w: 500, h: 300, fill: "#f4efe6", stroke: null });
  const card = (await s.ids()).find((i) => !before.has(i))!;
  const b = (await s.box([card]))!;
  const sub = await s.text(b.minX + 40, b.minY + 190, "a subtitle in a second font", { size: 30, font: "cormorant garamond semibold italic", colour: "#3b3428" });
  await s.tool("text");
  await s.font("bangers");
  const sz = s.p.getByRole("spinbutton", { name: "Text size (px at this zoom)" });
  await sz.fill("72");
  await sz.press("Enter");
  await s.p.getByRole("button", { name: "Text colour" }).click();
  await s.hex("#c8392b");
  await s.p.mouse.click(b.minX + 40, b.minY + 60);
  await s.p.waitForFunction(() => document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable);
  await s.p.keyboard.type("A TITLE");
  await s.p.keyboard.press("Control+a");
  await s.settle();
  // (no chip's options open: the formatting bar over the title is the picture)
  await s.shot("text", await s.around({ objects: [card, sub], els: [".text-format", ...(await s.chipEls())], pad: 30 }));
});

test("comic-panels", async ({ scene: s }) => {
  test.setTimeout(360_000);
  await s.look({ theme: "dark", hue: 30 });
  await s.fonts();
  await s.canvas("Page 2");
  // a page in the Manga layout, one row cut again at an angle (from margin to margin, as with a knife), each panel numbered; then the
  // page selected with the Panel tool: the handles of its gutters
  const { page } = await demoPage(s, "manga", [470, 100], [970, 800], { numbers: true, cut: [[0.015, 0.56], [0.985, 0.45]] });
  await s.tool("panel");
  await s.select([page]);
  await s.settle(500);
  await s.shot("comic-panels", await s.around({ objects: [page], pad: 24 }));
});
