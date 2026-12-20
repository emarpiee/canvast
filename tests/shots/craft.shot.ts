// README pictures of the drawing tools that came after 1.4.0: the pens, own brushes and symmetry, bending and warping, perspective by hand,
// tracing a picture, light and print looks, linked copies, fills made of drawings, styles with modes, the colour picker's layouts, more
// vector tools, a turned view, printing and filming a sheet, isolating a selection, surfaces and the Layers following the selection.
// Everything drawn here is drawn by the shot through the app (commands, as an agent or the palette runs them); the pictures are the
// owner's studies (manifest.ts).
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { command, setPenColour } from "../e2e/harness";
import { test, expect, artFiles, type Scene } from "./scene";

/** A command as the palette or an agent runs it; what it made. */
async function run(s: Scene, id: string, options: Record<string, unknown> = {}): Promise<string[]> {
  const r = (await s.p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, options] as const)) as { ok: boolean; error?: string; made?: string[]; value?: unknown };
  expect(r, `the command ${id}: ${r.error ?? ""}`).toMatchObject({ ok: true });
  await s.settle(200);
  return r.made ?? [];
}
async function made(s: Scene, before: Set<string>): Promise<string[]> {
  return (await s.ids()).filter((i) => !before.has(i));
}
/** A motif drawn small (pasted, grouped, then sized and moved as one): its items, and the group's id (one motif of an objects fill). */
async function motif(s: Scene, svg: string, x: number, y: number, h = 150): Promise<{ ids: string[]; group: string }> {
  const ids = await s.svg(svg, [720, 450]);
  await s.select(ids);
  await run(s, "edit.group");
  await run(s, "item.size", { ids, h });
  await run(s, "item.move", { ids, x, y });
  const group = ((await s.objects()).find((o) => o.id === ids[0]) as { groups?: string[] } | undefined)?.groups?.[0];
  expect(group, "the motif is one group").toBeTruthy();
  return { ids, group: group! };
}
/** Sets of items placed in a row, left to right, each moved as one, their tops lined up with the first's. */
async function row(s: Scene, sets: string[][], gap = 60): Promise<void> {
  const first = (await s.box(sets[0]!))!;
  let x = first.maxX + gap;
  for (const ids of sets.slice(1)) {
    await run(s, "item.move", { ids, x, y: first.minY });
    x = (await s.box(ids))!.maxX + gap;
  }
}
async function line(s: Scene, pts: Array<[number, number]>): Promise<void> {
  await s.p.mouse.move(pts[0]![0], pts[0]![1]);
  await s.p.mouse.down();
  for (const [x, y] of pts.slice(1)) await s.p.mouse.move(x, y, { steps: 3 });
  await s.p.mouse.up();
}
/** A wave across, from x0 to x1 at y. */
const wave = (x0: number, x1: number, y: number, amp = 14, n = 28): Array<[number, number]> =>
  Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y + Math.sin((i / n) * Math.PI * 2.2) * amp] as [number, number]);

const LEAF = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 100"><path d="M30 2 C 58 30, 52 78, 30 98 C 8 78, 2 30, 30 2 Z" fill="#4f8a3c"/><path d="M30 10 L 30 92" stroke="#2f5a24" stroke-width="3" fill="none"/></svg>`;
const FLOWER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="#e8a33d"><circle cx="50" cy="22" r="18"/><circle cx="78" cy="50" r="18"/><circle cx="50" cy="78" r="18"/><circle cx="22" cy="50" r="18"/></g><circle cx="50" cy="50" r="14" fill="#7a3b1e"/></svg>`;
const PETAL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 160"><path d="M40 4 C 76 50, 66 120, 40 156 C 14 120, 4 50, 40 4 Z" fill="none" stroke="#c9b27a" stroke-width="4"/><path d="M40 40 C 52 70, 48 110, 40 130" fill="none" stroke="#e8c27a" stroke-width="3"/></svg>`;
const CAT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="M20 30 L 34 4 L 50 26 L 70 26 L 86 4 L 100 30 C 116 60, 104 104, 60 110 C 16 104, 4 60, 20 30 Z" fill="#f2a65a" stroke="#3b2a1e" stroke-width="5"/><circle cx="44" cy="58" r="7" fill="#3b2a1e"/><circle cx="76" cy="58" r="7" fill="#3b2a1e"/><path d="M52 78 L 60 84 L 68 78" fill="none" stroke="#3b2a1e" stroke-width="5"/></svg>`;
const STILL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 340"><rect x="0" y="250" width="600" height="90" fill="#c9b9a0"/><circle cx="190" cy="185" r="70" fill="#d9a62e"/><rect x="320" y="120" width="140" height="140" fill="#9aa7b4"/></svg>`;

test("pen-kinds", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 30, pattern: "dots" });
  await s.fonts();
  await s.canvas("Pens");
  const kinds = ["fine", "pencil", "ink", "brush", "marker", "highlighter", "crayon", "watercolour", "dashed"];
  const names = ["Fine pen", "Pencil", "Ink pen", "Brush", "Marker", "Highlighter", "Crayon", "Watercolour", "Dashed pen"];
  await s.tool("pen");
  await setPenColour(s.p, "#3b3428");
  for (const [i, k] of kinds.entries()) {
    await s.tool("pen");
    await (await s.control(`[data-pen-kind="${k}"]`)).click();
    await line(s, wave(520, 1060, 140 + i * 74));
  }
  const strokes = await s.ids();
  for (const [i, n] of names.entries()) await s.text(330, 124 + i * 74, n, { size: 26, font: "caveat", colour: "#3b3428" });
  await s.select([]);
  await s.shot("pen-kinds", await s.around({ objects: await s.ids(), pad: 30 }));
  expect(strokes.length).toBeGreaterThanOrEqual(kinds.length);
});

test("own-brush", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 95 });
  await s.canvas("Hedge");
  const [leaf] = await s.svg(LEAF, [300, 300], true);
  await s.select([]);
  // the leaf made into a brush, then a hedge painted with it along one line
  const r = (await s.p.evaluate((ids) => window.__canvastDebug.runCommand("brush.save", { ids, name: "Leaf", turn: 40, vary: 30, fade: 15 }, "test"), [leaf!])) as { ok: boolean; value?: { brush: string } };
  expect(r.ok).toBe(true);
  const pts = wave(420, 1180, 470, 60, 60).map(([x, y], i) => [x, y + (i % 3) * 8, 0.6 + (i % 5) * 0.08]);
  await run(s, "brush.paint", { brush: r.value!.brush, points: pts, size: 54, seed: 7 });
  await s.select([]);
  await s.settle(400);
  await s.shot("own-brush", await s.around({ objects: await s.ids(), pad: 24 }));
});

test("symmetry", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 40 });
  await s.canvas("Mandala");
  const [petal] = await s.svg(PETAL, [720, 330], true);
  const b = (await s.box([petal!]))!;
  // the petal repeated eight times round the point under its tip, each one mirrored too
  await run(s, "item.symmetry", { ids: [petal!], at: [(b.minX + b.maxX) / 2, b.maxY + 4], parts: 8, mirror: true });
  await s.fit(await s.ids(), 0.62);
  await s.select([]);
  await s.shot("symmetry", await s.around({ objects: await s.ids(), pad: 40 }));
});

test("reshape-warp", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 40 });
  await s.fonts();
  await s.canvas("Jar label");
  // a jar drawn with shapes, and a flat label beside it
  const [jar] = await s.svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 320"><path d="M40 40 L 220 40 L 230 70 C 250 110, 250 270, 220 310 L 40 310 C 10 270, 10 110, 30 70 Z" fill="#e8dcc4" stroke="#6b5a3a" stroke-width="4"/><rect x="60" y="10" width="140" height="36" rx="6" fill="#8a6a3a"/></svg>`, [480, 470], true);
  const before = new Set(await s.ids());
  await run(s, "item.create", { kind: "rect", x: 760, y: 360, w: 280, h: 130, fill: "#d9a62e", stroke: "#6b4a1a", width: 3 });
  await run(s, "item.create", { kind: "text", x: 790, y: 395, w: 230, text: "HONEY", font: "Bangers", size: 54, fill: "#3b2a1e" });
  const label = await made(s, before);
  await s.select(label);
  await s.command("Group");
  const [group] = await made(s, before).then((m) => m.filter((i) => !label.includes(i)));
  // the label bent round the jar: an arc, its ends down
  await run(s, "item.warp", { ids: [group ?? label[0]!], bend: 38, direction: "across" });
  await s.select([group ?? label[0]!]);
  await s.p.locator('[data-ctx="pathmenu"]').click().catch(() => undefined);
  await s.settle(500);
  await s.shot("reshape-warp", await s.around({ objects: [jar!, ...(await s.ids())], els: [".pop-menu"], pad: 30 }));
});

test("reshape-smudge", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 20 });
  await s.canvas("Shadow");
  const [still] = await s.svg(STILL, [720, 430], true);
  await s.fit([still!], 0.6);
  const b = (await s.box([still!]))!;
  // the Reshape tool, Soften, then Smudge, drawn along the shadow's edge under the ball
  await command(s.p, "tool.reshape");
  await s.settle();
  for (const mode of ["soften", "smudge"]) {
    const btn = s.p.locator(`[data-reshape="${mode}"]`).filter({ visible: true });
    if (await btn.count()) await btn.first().click();
    const y = b.minY + (b.maxY - b.minY) * 0.76;
    await line(s, wave(b.minX + (b.maxX - b.minX) * 0.12, b.minX + (b.maxX - b.minX) * 0.48, y, 6, 20));
  }
  await s.settle(600);
  const tools = (await s.p.locator('[data-reshape="smudge"]').filter({ visible: true }).count()) ? ['[data-reshape="smudge"]'] : [];
  await s.shot("reshape-smudge", await s.around({ objects: await s.ids(), els: tools, pad: 30 }));
});

test("perspective", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 200 });
  await s.fonts();
  await s.canvas("Street");
  // a wall going away to the right, and a poster to lay on it
  await s.svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 520"><path d="M60 20 L 700 150 L 700 400 L 60 510 Z" fill="#7a6a5a" stroke="#3b3028" stroke-width="3"/><path d="M60 510 L 700 400 L 900 420 L 900 520 L 0 520 Z" fill="#4a4038"/></svg>`, [720, 450], true);
  const before = new Set(await s.ids());
  await run(s, "item.create", { kind: "rect", x: 300, y: 290, w: 220, h: 300, fill: "#e8c27a", stroke: "#2a2420", width: 4 });
  await run(s, "item.create", { kind: "text", x: 322, y: 330, w: 180, text: "FIRST SNOW", font: "Bangers", size: 42, fill: "#2a2420" });
  const poster = await made(s, before);
  await s.select(poster);
  // by hand: the grid over the selection shows the plane, its corners and vanishing points to drag
  await command(s.p, "item.perspective", { near: "left" });
  await s.settle(500);
  const grip = s.p.locator('[data-perspective="apply"]').filter({ visible: true });
  await s.shot("perspective", await s.around({ objects: await s.ids(), els: (await grip.count()) ? ['[data-perspective="apply"]'] : [], pad: 24 }));
});

test("trace", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 40 });
  const [h] = await s.art("colour-yellow_pears");
  await s.canvas("Trace");
  const [pic] = await s.place([h!]);
  await s.fit([pic!], 0.32, [0.18, 0.5]);
  const b = (await s.box([pic!]))!;
  const w = b.maxX - b.minX;
  // the study traced twice: as flat colour shapes, then as contour lines, each moved beside it
  for (const [i, as] of (["shapes", "lines"] as const).entries()) {
    const before = new Set(await s.ids());
    await run(s, "picture.trace", { id: pic!, as, colours: 8 });
    const out = await made(s, before);
    const ob = (await s.box(out))!;
    await run(s, "item.move", { ids: out, x: b.minX + (w + 40) * (i + 1), y: b.minY });
    expect(ob).not.toBeNull();
  }
  await s.select([]);
  await s.fit(await s.ids(), 0.86);
  await s.shot("trace", await s.around({ objects: await s.ids(), pad: 30 }));
});

test("light-print", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 40 });
  const [h] = await s.art("colour-cowboy");
  await s.canvas("Light and print");
  const [still] = await s.svg(STILL, [440, 450], true);
  // one light from the upper left: the ball and the box shaded, their shadows away from it
  const b = (await s.box([still!]))!;
  await s.select([still!]);
  await s.p.keyboard.press("Control+Shift+g").catch(() => undefined);
  await s.select([]);
  await run(s, "light.set", { at: [b.minX + 40, b.minY - 60], ids: await s.ids(), strength: 70, reach: 700 });
  // a colour study given a halftone print look, beside it
  const [pic] = await s.place([h!]);
  await run(s, "item.move", { ids: [pic!], x: b.maxX + 60, y: b.minY });
  await run(s, "picture.printLook", { look: "halftone", ids: [pic!], size: 7 });
  await s.select([]);
  await s.fit(await s.ids(), 0.8);
  await s.shot("light-print", await s.around({ objects: await s.ids(), pad: 30 }));
});

test("linked-copies", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 30, pattern: "dots" });
  await s.fonts();
  await s.canvas("Character");
  // the cat's head drawn as one group (its outline, eyes and mouth), then two linked copies of it
  const cat = await s.svg(CAT, [380, 420]);
  await s.select(cat);
  await run(s, "edit.group");
  await s.select(cat);
  const c1 = await run(s, "edit.linkedCopy");
  await s.select(cat);
  const c2 = await run(s, "edit.linkedCopy");
  const copies = [...c1, ...c2];
  expect(c1.length && c2.length).toBeTruthy(); // (a linked copy of a group is one item that draws all of it)
  await s.select([]);
  await row(s, [cat, c1, c2]);
  await s.fit([...cat, ...copies], 0.6);
  const ob = (await s.box(cat))!;
  await s.text(ob.minX, ob.maxY + 20, "original", { size: 28, font: "caveat", colour: "#5b4636" });
  const cb = (await s.box(copies))!;
  await s.text(cb.minX, cb.maxY + 20, "linked copies: they follow it", { size: 28, font: "caveat", colour: "#5b4636" });
  await s.select(cat);
  await s.settle(400);
  await s.shot("linked-copies", await s.around({ objects: await s.ids(), pad: 30 }));
});

test("fill-objects", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 95 });
  await s.canvas("Wallpaper");
  const leaf = await motif(s, LEAF, 200, 200);
  const flower = await motif(s, FLOWER, 180, 420);
  // a sheet of wallpaper: the leaf and the flower repeated by the Wallpaper look, each copy varied
  await run(s, "item.create", { kind: "rect", x: 420, y: 160, w: 600, h: 520, stroke: null, fill: { type: "texture", src: { kind: "objects", ids: [leaf.group, flower.group] }, look: "wallpaper", background: "#f3ead8", vary: { each: true, order: "apart", rotation: 25, size: 0.2, seed: 4 } } });
  const rect = (await s.ids()).filter((i) => !leaf.ids.includes(i) && !flower.ids.includes(i)).at(-1)!;
  await s.select([rect]);
  await (await s.control('[data-paint="fill"]')).click();
  await s.settle(800);
  await s.shot("fill-objects", await s.around({ objects: await s.ids(), els: [".colour-pop"], pad: 24 }));
});

test("fill-along-edge", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 120 });
  await s.fonts();
  await s.canvas("Garland");
  const leaf = await motif(s, LEAF, 90, 160);
  const flower = await motif(s, FLOWER, 70, 380);
  const motifs = { type: "texture", src: { kind: "objects", ids: [leaf.group, flower.group] } };
  // a garland: a curved line whose outline is the leaf and the flower, one after another along it; under it a word filled with them
  await run(s, "path.create", { d: "M300 150 C 520 330, 900 330, 1120 150", stroke: { ...motifs, tile: "edge", vary: { each: true, order: "sequence" } }, width: 60 });
  await run(s, "item.create", { kind: "text", x: 420, y: 420, w: 700, text: "SPRING", font: "Bangers", size: 200, fill: { ...motifs, look: "garden", scale: 0.25 } });
  await s.select([]);
  await s.fit(await s.ids(), 0.8);
  await s.shot("fill-along-edge", await s.around({ objects: await s.ids(), pad: 24 }));
});

test("styles-modes", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 230 });
  await s.fonts();
  await s.canvas("Day and night");
  // four saved colours, each with a value of its own in the Night mode
  const save = async (name: string, day: string, night: string): Promise<string> => {
    const r = (await s.p.evaluate(([n, v]) => window.__canvastDebug.runCommand("style.save", { kind: "colour", name: n, value: v }, "test"), [name, day] as const)) as { ok: boolean; error?: string; value?: { id: string } };
    expect(r, `style.save: ${r.error ?? ""}`).toMatchObject({ ok: true });
    await run(s, "style.setMode", { style: r.value!.id, mode: "Night", value: night });
    return r.value!.id;
  };
  const sky = await save("Sky", "#9fc7e8", "#1c2846"), wall = await save("Wall", "#e8c27a", "#4a3f5c"), win = await save("Window", "#5d7fa3", "#f2c14e"), ground = await save("Ground", "#8fae6b", "#26331f");
  // one street on a sheet, then the same street on a second sheet set to the Night mode
  const sheets: string[] = [];
  for (const [x, label] of [[340, "Day"], [880, "Night"]] as const) {
    const [sheet] = await run(s, "item.create", { kind: "sheet", x, y: 180, w: 480, h: 360 });
    sheets.push(sheet!);
    await run(s, "item.create", { kind: "rect", sheet, x: 0, y: 0, w: 480, h: 260, fill: { style: sky }, stroke: null });
    await run(s, "item.create", { kind: "rect", sheet, x: 0, y: 260, w: 480, h: 100, fill: { style: ground }, stroke: null });
    await run(s, "item.create", { kind: "rect", sheet, x: 150, y: 110, w: 180, h: 170, fill: { style: wall }, stroke: null });
    await run(s, "item.create", { kind: "rect", sheet, x: 200, y: 150, w: 80, h: 70, fill: { style: win }, stroke: null });
    if (label === "Night") { await s.select([sheet!]); await run(s, "sheet.setMode", { mode: "Night" }); }
    await s.text(x, 560, label, { size: 30, font: "caveat", colour: "#e8e1cf" });
  }
  await s.select([]);
  // the Styles panel on its Colours
  await s.p.getByRole("button", { name: "Styles panel", exact: true }).click();
  await s.p.locator("[data-kind-pick]").click();
  await s.p.locator('.pop-menu [data-id="kind:colour"]').click();
  await expect(s.p.locator("[data-kind-pick]")).toContainText("Colours");
  await s.settle(600);
  await s.shot("styles-modes", await s.around({ objects: await s.ids(), els: ["[data-kind-pick]"], pad: 24 }));
});

test("styles-usage", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 230 });
  const [h] = await s.art("colour-november_room");
  await s.canvas("Palette");
  const [pic] = await s.place([h!]);
  await s.fit([pic!], 0.45, [0.62, 0.5]);
  await s.select([pic!]);
  await s.p.getByRole("button", { name: "Styles panel", exact: true }).click();
  await s.p.locator("[data-kind-pick]").first().click();
  await s.p.locator('[data-id="kind:palette"]').click();
  await s.p.locator('[data-new-from="picture"]').click();
  await expect(s.p.locator(".style-palette")).toHaveCount(1);
  // three shapes painted with the palette's colours: the palette's card says how many items follow it
  for (const [i, c] of ["#c0392b", "#2e86ab", "#d9a62e"].entries()) await run(s, "item.create", { kind: "ellipse", x: 260 + i * 90, y: 640, w: 70, h: 70, fill: c });
  await s.select([]);
  await s.settle(600);
  await s.shot("styles-usage", await s.around({ objects: [pic!], els: [".styles-panel, [data-panel='styles']"], pad: 24 }));
});

test("picker-layouts", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 220 });
  await s.canvas("Swatch");
  await run(s, "item.create", { kind: "rect", x: 300, y: 300, w: 200, h: 200, fill: "#3f9e96" });
  const [id] = await s.ids();
  await s.select([id!]);
  await (await s.control('[data-paint="fill"]')).click();
  await expect(s.p.locator(".colour-pop")).toBeVisible();
  // the picker's list of layouts open: ring and box, ring and triangle, circle, sliders
  const layout = s.p.locator(".colour-pop select, .colour-pop [data-picker-layout]").first();
  if (await layout.count()) await layout.click().catch(() => undefined);
  await s.settle(500);
  await s.shot("picker-layouts", await s.around({ objects: [id!], els: [".colour-pop"], pad: 24 }));
});

test("eyedropper", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 40 });
  const [h] = await s.art("colour-cowboy");
  await s.canvas("Pick a colour");
  const [pic] = await s.place([h!]);
  await s.fit([pic!], 0.55, [0.25, 0.5]);
  const b = (await s.box([pic!]))!;
  await run(s, "item.create", { kind: "rect", x: b.maxX + 420, y: b.minY, w: 140, h: 140, fill: "#888888" });
  const sw = (await s.ids()).at(-1)!;
  await s.select([sw]);
  await (await s.control('[data-paint="fill"]')).click();
  await s.p.locator(".colour-pop [data-eye]").click();
  await expect(s.p.locator(".cp-eye-layer")).toBeVisible();
  // the crosshair over the teal of the background, Ctrl held: the magnifier of the pixels under it
  await s.p.mouse.move(b.minX + (b.maxX - b.minX) * 0.12, b.minY + (b.maxY - b.minY) * 0.3);
  await s.p.keyboard.down("Control");
  await s.p.mouse.move(b.minX + (b.maxX - b.minX) * 0.13, b.minY + (b.maxY - b.minY) * 0.31);
  await expect(s.p.locator(".cp-eye-layer .cp-eye-loupe")).toBeVisible();
  await s.settle(500);
  const clip = await s.around({ objects: [pic!, sw], els: [".colour-pop"], pad: 24 });
  await s.p.screenshot({ path: resolve(process.env["CANVAST_SHOTS_DIR"] ?? "shots", "eyedropper.png"), clip });
  await s.p.keyboard.up("Control");
});

test("vector-tools", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 260 });
  await s.canvas("Badge");
  const [cat] = await s.svg(CAT, [420, 430], true);
  // a copy of the drawing recoloured from a palette, and an offset outline round the original for a sticker's edge
  await s.select([cat!]);
  const [copy] = await run(s, "edit.duplicate");
  if (copy) await run(s, "item.move", { ids: [copy], x: 700, y: 330 });
  if (copy) await run(s, "item.recolour", { ids: [copy], palette: ["#2e86ab", "#f2efe8", "#1b263b"] });
  await s.select([]);
  await s.select([cat!]);
  await s.p.locator('[data-ctx="pathmenu"]').click();
  await s.settle(500);
  await s.shot("vector-tools", await s.around({ objects: await s.ids(), els: [".pop-menu"], pad: 24 }));
});

test("view-turn", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 200 });
  const [h] = await s.art("grey-bearded_figure");
  await s.canvas("Check the drawing");
  const [pic] = await s.place([h!]);
  await s.fit([pic!], 0.62);
  // the view turned a step, mirrored and in greys, to see the drawing with fresh eyes: the picture itself is not changed
  await command(s.p, "view.turnLeft");
  await command(s.p, "view.mirror");
  await command(s.p, "view.greys");
  await s.settle(600);
  await s.shot("view-turn");
});

/** A finished sheet: a study and its title on it. */
async function finished(s: Scene): Promise<string> {
  await s.fonts();
  const [h] = await s.art("colour-november_room");
  await s.canvas("Poster");
  const [pic] = await s.place([h!]);
  await s.fit([pic!], 0.5);
  const b = (await s.box([pic!]))!;
  const title = await s.text(b.minX, b.maxY + 20, "TAKE ME BACK TO NOVEMBER", { size: 30, font: "bangers", colour: "#2a2420" });
  await s.select([pic!, title]);
  await s.command("Put the selection on a sheet");
  await expect.poll(async () => (await s.objects()).some((o) => o.container)).toBe(true);
  return (await s.objects()).find((o) => o.container)!.id;
}

test("print-export", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 30 });
  const sheet = await finished(s);
  await s.select([sheet]);
  await s.p.locator('[data-ctx="exportmenu"]').click();
  await s.settle(500);
  await s.shot("print-export", await s.around({ objects: [sheet], els: [".pop-menu"], pad: 24 }));
});

test("film", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  const sheet = await finished(s);
  // the sheet filmed (its film kept in the library), then the film beside it, its player half way through
  const r = (await s.p.evaluate((id) => window.__canvastDebug.runCommand("export.film", { sheet: id, seconds: 6 }, "test"), sheet)) as { ok: boolean; error?: string; value?: { file: string } };
  expect(r, `export.film: ${r.error ?? ""}`).toMatchObject({ ok: true });
  const [film] = await s.place([r.value!.file]);
  await row(s, [[sheet], [film!]]);
  await s.fit([sheet, film!], 0.75);
  const b = (await s.box([film!]))!;
  await s.tool("select");
  await s.p.mouse.click((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
  const scrub = s.p.locator(".media-scrub").filter({ visible: true }).first();
  await expect(scrub).toBeVisible();
  await scrub.fill("0.5");
  await s.settle(1000);
  await s.shot("film", await s.around({ objects: [sheet, film!], els: [".media-scrub"], pad: 30 }));
});

test("isolate", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 300 });
  const art = await s.art("pencil-portrait_scarf", "pencil-portrait_chin", "pencil-portrait_beard", "pencil-curly_profile");
  await s.canvas("Portraits");
  const ids = await s.placeRow(art);
  await s.fit(ids, 0.8);
  await s.select([ids[1]!]);
  await command(s.p, "view.isolate");
  await s.select([]);
  await s.settle(600);
  await s.shot("isolate", await s.around({ objects: ids, pad: 24 }));
});

test("adjust-surface", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 40 });
  await s.canvas("Surfaces");
  // the same flat brown in three boxes, each given a surface: wood, brick and paper
  const ids: string[] = [];
  for (const [i] of ["wood", "brick", "paper"].entries()) {
    await run(s, "item.create", { kind: "rect", x: 260 + i * 300, y: 300, w: 260, h: 260, fill: ["#9a6a3a", "#a0503a", "#e8dcc4"][i]!, stroke: null });
    ids.push((await s.ids()).at(-1)!);
  }
  await s.select([ids[0]!]);
  await s.p.getByRole("button", { name: "Adjust panel", exact: true }).click();
  await s.settle(600);
  await s.shot("adjust-surface", await s.around({ objects: ids, els: ['[data-testid="adjust-panel"]'], pad: 24 }));
});

test("layers-follow", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 20 });
  const art = await s.art("colour-figure_sheet", "colour-heads_sheet", "colour-cowboy", "colour-yellow_pears", "colour-moustache_portrait", "colour-bucket_hat");
  await s.canvas("Colour studies");
  const ids = await s.placeRow(art);
  await s.fit(ids, 0.55, [0.4, 0.5]);
  await s.p.getByRole("button", { name: "Layers panel", exact: true }).click();
  await s.select([ids[1]!, ids[4]!]);
  await s.settle(600);
  await s.shot("layers-follow", await s.around({ objects: ids, els: ['[data-testid="layers-panel"]'], pad: 24 }));
});

test("media-copy-frame", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 50 });
  const dir = mkdtempSync(join(tmpdir(), "cv-clip-"));
  const clip = join(dir, "november_room_push_in.webm");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-loop", "1", "-i", resolve("scripts/showcase/art", artFiles("colour-november_room")[0]!), "-vf", "scale=-2:1300,pad=1920:1440:(ow-iw)/2:(oh-ih)/2:color=0x16130f,zoompan=z='1+on*0.0006':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=150:s=960x720:fps=30", "-c:v", "libvpx-vp9", "-b:v", "600k", "-t", "5", clip]);
  const h = await s.library([clip]);
  await s.canvas("Animatic");
  const [id] = await s.place([h["november_room_push_in.webm"]!]);
  await s.fit([id!], 0.5);
  const b = (await s.box([id!]))!;
  await s.tool("select");
  await s.p.mouse.click((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
  const copy = s.p.getByRole("button", { name: /^Copy this frame/ }).first();
  await expect(copy).toBeVisible();
  await copy.hover();
  await s.settle(800);
  await s.shot("media-copy-frame", await s.around({ objects: [id!], pad: 90 }));
});
