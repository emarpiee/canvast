// "In the garden", a short comic made only with canvast's own tools: a page drawn with the Panel tool, the sky and the ground made with
// the Shape tool's shapes, and the characters and flowers copied from "Flowers and pets", the owner's canvas made in canvast
// (patterns.ts). No picture or drawing made outside the app goes into it. The balloons are the Balloon tool's (comics.shot.ts).
import { expect, type Scene, type Box } from "./scene";
import { FLOWERS_SHEET, PETS_SHEET, flowersAndPets } from "./patterns";

/** A command as the palette or an agent runs it. */
export async function run(s: Scene, id: string, options: Record<string, unknown> = {}): Promise<void> {
  const r = (await s.p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, options] as const)) as { ok: boolean; error?: string };
  expect(r, `the command ${id}: ${r.error ?? ""}`).toMatchObject({ ok: true });
  await s.settle(120);
}

export interface Garden {
  /** A motif of Flowers and pets (its group's name: "A1 cat red", "Tulip"…) copied without its round badge, put in `box` (screen px)
   * and, when the point is over a panel, on that panel. Its items. */
  motif(name: string, box: Rect, flip?: boolean): Promise<string[]>;
  /** A shape made with the Shape tool's kinds (rect, ellipse, polygon, star) in `box`, filled, with no outline, on the panel under it. */
  shape(kind: "rect" | "ellipse" | "polygon" | "star", box: Rect, fill: string): Promise<string>;
  /** Flowers and pets' own two sheets deleted, once nothing more is copied from them (so fitting the whole canvas fits only the work). */
  done(): Promise<void>;
}
/** Left, top, right, bottom on the screen. */
export type Rect = [number, number, number, number];

/** Flowers and pets imported and open, its two sheets moved far off, so the view is empty room to work in. */
export async function garden(s: Scene): Promise<Garden> {
  const kit = await flowersAndPets(s);
  const sheets = [await kit.sheet(PETS_SHEET), await kit.sheet(FLOWERS_SHEET)];
  await run(s, "item.move", { ids: sheets, dx: 40000, dy: 0 });
  await s.select([]);
  /** What the clipboard holds pasted where the pointer is: on the sheet (a panel) under it, or on the canvas. The new items. */
  const pasteAt = async (x: number, y: number): Promise<string[]> => {
    const before = new Set(await s.ids());
    await s.tool("select");
    await s.p.mouse.move(x, y);
    await run(s, "edit.paste");
    const made = (await s.ids()).filter((i) => !before.has(i));
    expect(made.length, "the paste made items").toBeGreaterThan(0);
    return made;
  };
  /** Items made `box`'s size and put in it (as one, their proportions kept: centred in it). */
  const fitIn = async (ids: string[], [x0, y0, x1, y1]: Rect): Promise<void> => {
    const b = (await s.box(ids))!;
    const k = Math.min((x1 - x0) / (b.maxX - b.minX), (y1 - y0) / (b.maxY - b.minY));
    const w = (b.maxX - b.minX) * k, h = (b.maxY - b.minY) * k;
    await run(s, "item.size", { ids, w, h });
    await run(s, "item.move", { ids, x: (x0 + x1) / 2 - w / 2, y: y1 - h }); // (standing on the box's bottom)
  };
  return {
    async done() {
      await s.select(sheets);
      await run(s, "edit.delete");
      await s.select([]);
    },
    async motif(name, box, flip = false) {
      const all = (await s.objects()) as unknown as Array<{ id: string; name?: string; groups?: string[]; groupNames?: Record<string, string> }>;
      let gid = "";
      for (const o of all) for (const [g, n] of Object.entries(o.groupNames ?? {})) if (n === name) gid = g;
      expect(gid, `the motif ${name}`).not.toBe("");
      const ids = all.filter((o) => o.groups?.includes(gid) && o.name !== "o").map((o) => o.id); // ("o": the round badge behind a pet)
      await run(s, "edit.copy", { ids });
      const made = await pasteAt((box[0] + box[2]) / 2, (box[1] + box[3]) / 2);
      if (flip) { await s.select(made); await run(s, "edit.flipH"); }
      await fitIn(made, box);
      await s.select([]);
      return made;
    },
    async shape(kind, [x0, y0, x1, y1], fill) {
      // (made on the canvas off to the side, then cut and pasted onto the panel under the box's middle: what is pasted goes on that sheet)
      const before = new Set(await s.ids());
      await run(s, "item.create", { kind, x: 20, y: 20, w: x1 - x0, h: y1 - y0, fill, stroke: null });
      const id = (await s.ids()).find((i) => !before.has(i))!;
      await run(s, "edit.cut", { ids: [id] });
      const [made] = await pasteAt((x0 + x1) / 2, (y0 + y1) / 2);
      await run(s, "item.move", { ids: [made], x: x0, y: y0 });
      await s.select([]);
      return made!;
    },
  };
}

/** A comic page drawn with the Panel tool in `layout`, its gutter `gutter` per cent of its shorter side, dragged from `from` to `to`,
 * then framed: the page and its panels, in reading order. */
export async function panelPage(s: Scene, layout: string, from: [number, number], to: [number, number], gutter = 2.4): Promise<{ page: string; panels: string[] }> {
  await s.tool("panel");
  await (await s.control('[data-comic-opt="layout"]')).selectOption(layout);
  const g = await s.control('[data-comic-opt="gutter"]');
  await g.fill(String(gutter));
  await g.press("Enter");
  const before = new Set(await s.ids());
  await s.app.drag({ x: from[0], y: from[1] }, { x: to[0], y: to[1] }, 6);
  await expect.poll(async () => (await s.objects()).filter((o) => o.container && !before.has(o.id)).length).toBeGreaterThan(layout === "one" ? 1 : 2);
  const made = (await s.objects()).filter((o) => !before.has(o.id) && o.container) as unknown as Array<{ id: string; parent?: string }>;
  const page = made.find((o) => !o.parent || !made.some((m) => m.id === o.parent))!.id;
  await s.tool("select");
  await s.select([]);
  const boxes = await Promise.all(made.filter((o) => o.id !== page).map(async (o) => ({ id: o.id, b: (await s.box([o.id]))! })));
  boxes.sort((a, b) => (Math.abs(a.b.minY - b.b.minY) > 20 ? a.b.minY - b.b.minY : a.b.minX - b.b.minX));
  return { page, panels: boxes.map((x) => x.id) };
}

/** A point of a box, as fractions of its width and height. */
export const at = (b: Box, x: number, y: number): [number, number] => [b.minX + (b.maxX - b.minX) * x, b.minY + (b.maxY - b.minY) * y];
/** A part of a box, as fractions: left, top, right, bottom. */
export const part = (b: Box, x0: number, y0: number, x1: number, y1: number): Rect => [...at(b, x0, y0), ...at(b, x1, y1)] as Rect;

export const SKY = "#cfe8f3", GRASS = "#9ccc8a", SUN = "#f6d55c", WARM = "#f7e2b0";

/** The story's page: four panels drawn with the Panel tool, the sky and the ground as shapes, the cat, the bird and the dog of Flowers
 * and pets among its flowers. The page, its panels, and each panel's box on the screen. */
export async function story(s: Scene, given?: Garden, from: [number, number] = [300, 112], to: [number, number] = [1140, 792]): Promise<{ page: string; panels: string[]; box: Box[]; g: Garden }> {
  const g = given ?? await garden(s);
  const { page, panels } = await panelPage(s, "four", from, to);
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
