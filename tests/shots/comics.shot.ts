// README pictures of "Comics and storyboards": "In the garden", a short comic made only with canvast's own tools (garden-comic.ts: a page
// drawn with the Panel tool, shapes made with the Shape tool's kinds, characters and flowers from the owner's Flowers and pets canvas,
// made in canvast), lettered as comics are (white balloons with a black outline, capitals in a comic hand, short tails to the speaker,
// caption boxes with no tail); the balloon kinds; and the cover's type (manifest.ts).
import { test, expect, type Scene, type Box } from "./scene";
import { COVER, drawing } from "./comic-art";
import { garden, panelPage, part, at, SKY, GRASS, SUN, WARM, type Garden } from "./garden-comic";

type Kind = "" | "speech" | "thought" | "shout" | "caption" | "soft";
interface Balloon { box: [number, number, number, number]; words: string; kind?: Kind; tip?: [number, number]; noTail?: boolean; fill?: string; size?: number; font?: string }

/** One balloon: drawn, given its kind and its tail, its words written, then painted as comics are (a white body with a black
 * outline) and its words set in a comic hand. The camera is put back after writing (writing brings the view to the balloon). Its id. */
async function balloon(s: Scene, b: Balloon): Promise<string> {
  const p = s.p;
  const cam = await p.evaluate(() => window.__canvastDebug.camera());
  const before = new Set(await s.ids());
  await s.tool("balloon");
  const [x0, y0, x1, y1] = b.box;
  await s.app.drag({ x: x0, y: y0 }, { x: x1, y: y1 }, 4);
  const id = (await s.objects()).find((o) => !before.has(o.id) && o.shape === "balloon")!.id;
  await s.tool("select");
  await s.select([id]);
  if (b.kind) {
    await (await s.control("[data-bln='preset']")).selectOption(b.kind); // (the balloon's Balloon chip)
    await p.keyboard.press("Escape"); // (its options closed: the words are typed next)
  }
  if (b.noTail) { // (a caption box has none: the Tail chip's Remove tail)
    await (await s.control('[data-bl="deltail"]')).click();
    await p.keyboard.press("Escape");
  }
  // its words first (a double-click in the body, where it was drawn), then its tail to the speaker
  await p.mouse.dblclick((x0 + x1) / 2, (y0 + y1) / 2);
  await p.waitForFunction(() => document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable);
  await p.keyboard.type(b.words);
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await s.blur();
  await p.evaluate((c) => window.__canvastDebug.setCamera(c), cam);
  await s.settle();
  if (b.tip) {
    await s.select([id]);
    const tip = (await p.evaluate(() => window.__canvastDebug.balloonDots())).find((d) => d.part === "tip");
    if (tip) await s.app.drag({ x: tip.x, y: tip.y }, { x: b.tip[0], y: b.tip[1] }, 5);
  }
  await s.paint(id, "fill", b.fill ?? "#ffffff");
  await s.paint(id, "stroke", "#111111");
  const words = (await p.evaluate(() => window.__canvastDebug.objects() as unknown as Array<{ id: string; kind: string; inShape?: { shape: string } }>)).find((o) => o.kind === "text" && o.inShape?.shape === id);
  if (words) {
    await s.select([words.id]);
    await s.font(b.font ?? "comic neue");
    const sz = await s.control("[data-text-size]");
    await sz.fill(String(b.size ?? 20));
    await sz.press("Enter");
    await (await s.control("[data-text-colour]")).click();
    await s.hex("#111111");
    // (never words past the shape: when they do not fit at that size, the balloon's own Fit text to shape makes them as big as fits)
    await s.select([id]);
    const fit = await s.control('[data-bl="fit"]');
    if (/does not fit/.test((await fit.getAttribute("title")) ?? "")) await fit.click();
    await p.keyboard.press("Escape");
  }
  await s.select([]);
  await s.settle();
  return id;
}


/** The story's page: four panels drawn with the Panel tool, the sky and the ground as shapes, the cat, the bird and the dog of Flowers
 * and pets among its flowers. The page, its panels, and each panel's box on the screen. */
async function story(s: Scene): Promise<{ page: string; panels: string[]; box: Box[]; g: Garden }> {
  const g = await garden(s);
  const { page, panels } = await panelPage(s, "four", [300, 112], [1140, 792]);
  const box = await Promise.all(panels.map(async (id) => (await s.box([id]))!));
  for (const [i, id] of panels.entries()) await s.paint(id, "fill", i === 2 ? WARM : SKY);
  const sun = (b: Box, x: number, y: number, r: number): [number, number, number, number] => { const [cx, cy] = at(b, x, y), k = r * (b.maxX - b.minX); return [cx - k, cy - k, cx + k, cy + k]; };
  // 1. Sunday in the garden: the sun, the grass, three flowers and the cat
  let b = box[0]!;
  await g.shape("ellipse", sun(b, 0.85, 0.2, 0.07), SUN);
  await g.shape("rect", part(b, -0.02, 0.74, 1.02, 1.03), GRASS);
  await g.motif("Tulip", part(b, 0.5, 0.46, 0.63, 0.8));
  await g.motif("Lavender", part(b, 0.65, 0.42, 0.78, 0.8));
  await g.motif("Tulip", part(b, 0.8, 0.5, 0.93, 0.8));
  await g.motif("A1 cat red", part(b, 0.06, 0.28, 0.44, 0.92));
  // 2. the bird on its branch, turned to the cat's side
  b = box[1]!;
  await g.shape("rect", part(b, -0.02, 0.86, 1.02, 1.03), GRASS);
  await g.motif("Rose", part(b, 0.7, 0.64, 0.9, 0.9));
  await g.motif("D1 bird blue", part(b, 0.06, 0.3, 0.56, 0.86), true);
  // 3. the cat, close up
  b = box[2]!;
  await g.motif("A1 cat red", part(b, 0.06, 0.14, 0.6, 1.12));
  // 4. the dog runs in; the cat at the side
  b = box[3]!;
  await g.shape("rect", part(b, -0.02, 0.8, 1.02, 1.03), GRASS);
  await g.motif("Lavender", part(b, 0.88, 0.5, 0.98, 0.84));
  await g.motif("A1 cat red", part(b, 0.62, 0.48, 0.86, 0.9));
  await g.motif("C2 dog yellow", part(b, 0.03, 0.42, 0.52, 0.9));
  await s.select([]);
  return { page, panels, box, g };
}

test("comic", async ({ scene: s }) => {
  test.setTimeout(360_000); // (Flowers and pets imported, then each piece copied, sized and placed)
  await s.look({ theme: "dark", hue: 210 });
  await s.fonts();
  const { page, box } = await story(s);
  await balloon(s, { box: part(box[0]!, 0.03, 0.04, 0.7, 0.18), words: "SUNDAY IN THE GARDEN.", kind: "caption", noTail: true, fill: "#f3e3a6", size: 16 });
  await balloon(s, { box: part(box[1]!, 0.56, 0.06, 0.97, 0.32), words: "TWEET! TWEET!", kind: "speech", tip: at(box[1]!, 0.5, 0.44), size: 18 });
  await balloon(s, { box: part(box[2]!, 0.56, 0.06, 0.96, 0.36), words: "LUNCH...?", kind: "thought", tip: at(box[2]!, 0.44, 0.3), size: 18 });
  await balloon(s, { box: part(box[3]!, 0.46, 0.03, 0.98, 0.42), words: "NOT TODAY, CAT!", kind: "shout", tip: at(box[3]!, 0.47, 0.48), font: "bangers", size: 24 });
  await s.select([]);
  await s.shot("comic", await s.around({ objects: [page], pad: 20 }));
});

test("balloon-kinds", async ({ scene: s }) => {
  test.setTimeout(360_000); // (Flowers and pets imported, then each piece copied, sized and placed)
  await s.look({ theme: "light", hue: 30, pattern: "dots" });
  await s.fonts();
  const g = await garden(s);
  // (each kind with the one who says it: the bird speaks, the cat thinks, the dog shouts; the caption box tells when)
  const made: string[] = [
    ...(await g.motif("D1 bird blue", [110, 520, 330, 720], true)),
    ...(await g.motif("A1 cat red", [440, 470, 630, 720])),
    ...(await g.motif("C2 dog yellow", [720, 540, 1020, 720])),
  ];
  made.push(await balloon(s, { box: [120, 150, 560, 210], words: "MEANWHILE, IN THE GARDEN.", kind: "caption", noTail: true, fill: "#f3e3a6", size: 18 }));
  made.push(await balloon(s, { box: [90, 300, 330, 430], words: "TWEET! TWEET!", kind: "speech", tip: [215, 478], size: 20 }));
  made.push(await balloon(s, { box: [400, 250, 660, 400], words: "LUNCH...?", kind: "thought", tip: [520, 462], size: 20 }));
  made.push(await balloon(s, { box: [690, 250, 950, 450], words: "WOOF!", kind: "shout", tip: [868, 492], font: "bangers", size: 36 }));
  const shout = made.at(-1)!;
  await s.select([shout]);
  await s.settle();
  await s.control("[data-bln='preset']"); // (the Balloon chip's options open: its Preset)
  await s.shot("balloon-kinds", await s.around({ objects: made, els: ["[data-bln='preset']", ...(await s.chipEls())], pad: 30 }));
});

test("balloons", async ({ scene: s }) => {
  test.setTimeout(360_000); // (Flowers and pets imported, then each piece copied, sized and placed)
  await s.look({ theme: "dark", hue: 30 });
  await s.fonts();
  const g = await garden(s);
  const { page, panels } = await panelPage(s, "one", [250, 130], [970, 690]);
  const b = (await s.box([panels[0]!]))!;
  await s.paint(panels[0]!, "fill", SKY);
  const [cx, cy] = at(b, 0.1, 0.16), r = 0.06 * (b.maxX - b.minX);
  await g.shape("ellipse", [cx - r, cy - r, cx + r, cy + r], SUN);
  await g.shape("rect", part(b, -0.02, 0.84, 1.02, 1.03), GRASS);
  await g.motif("Tulip", part(b, 0.66, 0.58, 0.76, 0.86));
  await g.motif("Rose", part(b, 0.76, 0.68, 0.9, 0.9));
  await g.motif("Lavender", part(b, 0.9, 0.56, 0.98, 0.86));
  await g.motif("D1 bird blue", part(b, 0.12, 0.3, 0.6, 0.9), true);
  const id = await balloon(s, { box: part(b, 0.6, 0.06, 0.95, 0.34), words: "TWEET! TWEET!", kind: "speech", tip: at(b, 0.52, 0.48), size: 22 });
  await s.select([id]);
  await s.settle();
  await s.control("[data-bln='tail']"); // (the Tail chip's options open: where the tail points is the speaker)
  await s.shot("balloons", await s.around({ objects: [page], els: ["[data-bln='tail']", ...(await s.chipEls())], pad: 24 }));
});

test("text", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 220 });
  await s.fonts();
  await s.canvas("Cover");
  const pic = await drawing(s, COVER, 400);
  await s.fit(pic, 0.52, [0.5, 0.52]); // (room above for the title, below for the subtitle, clear of the Actions bar)
  const b = (await s.box(pic))!;
  // (the subtitle under the picture: the title's format bar stands between them, over nothing)
  const sub = await s.text(b.minX, b.maxY + 24, "a short story in pictures", { size: 26, font: "cormorant garamond semibold italic", colour: "#e9dfc8" });
  // the title, left being edited: its formatting bar shows
  await s.tool("text");
  await s.font("bangers");
  const sz = s.p.getByRole("spinbutton", { name: "Text size (px at this zoom)" });
  await sz.fill("64");
  await sz.press("Enter");
  await s.p.getByRole("button", { name: "Text colour" }).click();
  await s.hex("#f4efe6");
  await s.p.mouse.click(b.minX, b.minY - 130);
  await s.p.waitForFunction(() => document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable);
  await s.p.keyboard.type("MIDNIGHT WALK");
  await s.p.keyboard.press("Control+a");
  await s.settle();
  // (no chip's options open: the formatting bar over the title is the picture)
  await s.shot("text", await s.around({ objects: [...pic, sub], els: [".text-format", ...(await s.chipEls())], pad: 30 }));
});

test("comic-panels", async ({ scene: s }) => {
  test.setTimeout(360_000); // (Flowers and pets imported, then each piece copied, sized and placed)
  await s.look({ theme: "dark", hue: 30 });
  // the story's page, made with the Panel tool, selected with it: the handles of its gutters and the page's options
  const { page } = await story(s);
  await s.tool("panel");
  await s.select([page]);
  await s.settle(500);
  await s.shot("comic-panels", await s.around({ objects: [page], pad: 24 }));
});
