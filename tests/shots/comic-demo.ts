// The comic tools shown for what they can do, made in canvast with its own tools: pages drawn with the Panel tool (its layouts, a cut at
// an angle, gutters), panels in plain tints, balloons of every kind lettered as comics are. No story and no scene (the owner's word:
// "just show the capabilities instead of making stories"), and no picture or drawing made outside the app.
import { expect, type Scene, type Box } from "./scene";

/** A command as the palette or an agent runs it. */
export async function run(s: Scene, id: string, options: Record<string, unknown> = {}): Promise<void> {
  const r = (await s.p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, options] as const)) as { ok: boolean; error?: string };
  expect(r, `the command ${id}: ${r.error ?? ""}`).toMatchObject({ ok: true });
  await s.settle(120);
}

/** Left, top, right, bottom on the screen. */
export type Rect = [number, number, number, number];
/** A point of a box, as fractions of its width and height. */
export const at = (b: Box, x: number, y: number): [number, number] => [b.minX + (b.maxX - b.minX) * x, b.minY + (b.maxY - b.minY) * y];
/** A part of a box, as fractions: left, top, right, bottom. */
export const part = (b: Box, x0: number, y0: number, x1: number, y1: number): Rect => [...at(b, x0, y0), ...at(b, x1, y1)] as Rect;
/** Plain tints for panels, one after another. */
export const TINTS = ["#e6ecf3", "#f3ece1", "#e4efe7", "#eee6f2", "#f2eedd", "#e1ebf0", "#f2e4e4", "#e8e9de"];

export type Kind = "" | "speech" | "thought" | "shout" | "caption" | "soft";
export interface Balloon { box: Rect; words: string; kind?: Kind; tip?: [number, number]; tips?: Array<[number, number]>; noTail?: boolean; fill?: string; size?: number; font?: string }

/** One balloon: drawn, given its kind and its tail, its words written, then painted as comics are (a white body with a black
 * outline) and its words set in a comic hand. The camera is put back after writing (writing brings the view to the balloon). Its id. */
export async function balloon(s: Scene, b: Balloon): Promise<string> {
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
  for (const [i, to] of (b.tips ?? (b.tip ? [b.tip] : [])).entries()) {
    await s.select([id]);
    if (i > 0) { // (another speaker: the Tail chip's Add tail)
      await (await s.control('[data-bl="addtail"]')).click();
      // (its base follows its tip round the body, so it leaves the body on the side it points to)
      await (await s.control("[data-bln='base']")).selectOption("follows");
      await p.keyboard.press("Escape");
      await s.select([id]);
    }
    // (a handle's drag can fall a little short: dragged again from where the tip is now, until it is where it points)
    for (let k = 0; k < 4; k++) {
      const tip = (await p.evaluate(() => window.__canvastDebug.balloonDots())).find((d) => d.part === "tip" && d.tail === i);
      if (!tip || Math.hypot(tip.x - to[0], tip.y - to[1]) < 4) break;
      await s.app.drag({ x: tip.x, y: tip.y }, { x: to[0], y: to[1] }, 8);
      await s.settle(100);
    }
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

/** The panels of a page, in reading order. */
export async function panelsOf(s: Scene, page: string): Promise<string[]> {
  const kids = ((await s.objects()) as unknown as Array<{ id: string; container?: boolean; parent?: string }>).filter((o) => o.container && o.parent === page);
  const boxes = await Promise.all(kids.map(async (o) => ({ id: o.id, b: (await s.box([o.id]))! })));
  boxes.sort((a, b) => (Math.abs(a.b.minY - b.b.minY) > 20 ? a.b.minY - b.b.minY : a.b.minX - b.b.minX));
  return boxes.map((x) => x.id);
}

/** A page drawn with the Panel tool in `layout`, its gutter `gutter` per cent of its shorter side, dragged from `from` to `to`; then,
 * when `cut` is given (two points as fractions of the page), one cut across it at an angle, as with a knife; its panels in plain tints
 * and, with `numbers`, each panel's number in it. The page, its panels in reading order and their boxes. */
export async function demoPage(s: Scene, layout: string, from: [number, number], to: [number, number], o: { gutter?: number; cut?: [[number, number], [number, number]]; numbers?: boolean } = {}): Promise<{ page: string; panels: string[]; box: Box[] }> {
  await s.tool("panel");
  await (await s.control('[data-comic-opt="layout"]')).selectOption(layout);
  const g = await s.control('[data-comic-opt="gutter"]');
  await g.fill(String(o.gutter ?? 2.4));
  await g.press("Enter");
  const before = new Set(await s.ids());
  await s.app.drag({ x: from[0], y: from[1] }, { x: to[0], y: to[1] }, 6);
  await expect.poll(async () => (await s.objects()).filter((x) => x.container && !before.has(x.id)).length).toBeGreaterThan(layout === "one" ? 1 : 2);
  const made = ((await s.objects()) as unknown as Array<{ id: string; container?: boolean; parent?: string }>).filter((x) => !before.has(x.id) && x.container);
  const page = made.find((x) => !x.parent || !made.some((m) => m.id === x.parent))!.id;
  if (o.cut) {
    const pb = (await s.box([page]))!, n = (await panelsOf(s, page)).length;
    await s.app.drag({ x: at(pb, ...o.cut[0])[0], y: at(pb, ...o.cut[0])[1] }, { x: at(pb, ...o.cut[1])[0], y: at(pb, ...o.cut[1])[1] }, 8);
    await expect.poll(async () => (await panelsOf(s, page)).length).toBeGreaterThan(n);
  }
  await s.tool("select");
  await s.select([]);
  const panels = await panelsOf(s, page);
  for (const [i, id] of panels.entries()) await s.paint(id, "fill", TINTS[i % TINTS.length]!);
  const box = await Promise.all(panels.map(async (id) => (await s.box([id]))!));
  if (o.numbers) for (const [i, b] of box.entries()) {
    const [cx, cy] = at(b, 0.5, 0.5);
    await s.text(cx - 14, cy - 30, String(i + 1), { size: 44, colour: "#8c96a3", font: "comic neue" });
  }
  await s.select([]);
  return { page, panels, box };
}

/** A page of five panels lettered with each kind of balloon: a caption box across the top, then speech, a thought, a shout and a soft
 * voice, each tail pointing down into its panel. The page. */
export async function letteredPage(s: Scene, from: [number, number] = [380, 112], to: [number, number] = [1060, 792]): Promise<{ page: string; panels: string[]; box: Box[] }> {
  const pg = await demoPage(s, "bigTop", from, to);
  const [b0, b1, b2, b3, b4] = pg.box as [Box, Box, Box, Box, Box];
  await balloon(s, { box: part(b0, 0.04, 0.1, 0.62, 0.36), words: "A CAPTION BOX, ACROSS THE TOP.", kind: "caption", noTail: true, fill: "#f3e3a6", size: 18 });
  await balloon(s, { box: part(b1, 0.1, 0.1, 0.9, 0.5), words: "SPEECH", kind: "speech", tip: at(b1, 0.3, 0.82), size: 22 });
  await balloon(s, { box: part(b2, 0.1, 0.1, 0.9, 0.5), words: "THOUGHT...", kind: "thought", tip: at(b2, 0.7, 0.85), size: 22 });
  await balloon(s, { box: part(b3, 0.08, 0.06, 0.92, 0.62), words: "SHOUT!", kind: "shout", tip: at(b3, 0.5, 0.92), font: "bangers", size: 30 });
  await balloon(s, { box: part(b4, 0.1, 0.1, 0.9, 0.5), words: "a soft voice", kind: "soft", tip: at(b4, 0.25, 0.85), size: 20 });
  await s.select([]);
  return pg;
}

/** A film of a lettered page being built (the app's own Film a drawing: its items laid one after another), for the animatic shots: a
 * small page of four panels and two balloons in the middle of the view, filmed, then taken away. The film's library hash. */
export async function demoFilm(s: Scene): Promise<string> {
  await s.fonts(); // (the balloons' comic hands)
  const { page, box } = await demoPage(s, "four", [560, 250], [880, 650]);
  await balloon(s, { box: part(box[0]!, 0.08, 0.08, 0.92, 0.5), words: "SPEECH", kind: "speech", tip: at(box[0]!, 0.3, 0.85), size: 16 });
  await balloon(s, { box: part(box[1]!, 0.08, 0.08, 0.92, 0.5), words: "THOUGHT...", kind: "thought", tip: at(box[1]!, 0.7, 0.88), size: 14 });
  await balloon(s, { box: part(box[2]!, 0.06, 0.08, 0.94, 0.3), words: "A CAPTION", kind: "caption", noTail: true, fill: "#f3e3a6", size: 14 });
  await balloon(s, { box: part(box[3]!, 0.08, 0.08, 0.92, 0.55), words: "SHOUT!", kind: "shout", tip: at(box[3]!, 0.5, 0.92), font: "bangers", size: 20 });
  const r = (await s.p.evaluate((id) => window.__canvastDebug.runCommand("export.film", { sheet: id, seconds: 5 }, "test"), page)) as { ok: boolean; error?: string; value?: { file: string } };
  expect(r, `export.film: ${r.error ?? ""}`).toMatchObject({ ok: true });
  await s.select([page]);
  await run(s, "edit.delete");
  await s.select([]);
  return r.value!.file;
}

/** A poster to lay on a wall: a yellow card with a title in Bangers. Its items. */
export async function poster(s: Scene, x: number, y: number): Promise<string[]> {
  const before = new Set(await s.ids());
  await run(s, "item.create", { kind: "rect", x, y, w: 220, h: 300, fill: "#e8c27a", stroke: "#2a2420", width: 4 });
  await run(s, "item.create", { kind: "text", x: x + 22, y: y + 40, w: 180, text: "FIRST SNOW", font: "Bangers", size: 42, fill: "#2a2420" });
  return (await s.ids()).filter((i) => !before.has(i));
}

/** Moves the visible player's slider to `f` (0 to 1) once the clip has loaded (a seek before its length is known stays at 0:00), and waits until the time shows the clip moved. */
export async function scrubTo(s: Scene, f: number): Promise<void> {
  const time = s.p.locator(".media-time").filter({ visible: true }).first();
  await expect(time).not.toHaveText(/\/ 0:00$/, { timeout: 30_000 });
  const scrub = s.p.locator(".media-scrub").filter({ visible: true }).first();
  await expect(async () => {
    await scrub.fill(String(f));
    await expect(time).not.toHaveText(/^0:00 \//, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}
