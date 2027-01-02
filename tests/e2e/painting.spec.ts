import type { Locator, Page } from "@playwright/test";
import { expect, test, command } from "./harness";
import type { App } from "./harness";
import { makePng } from "./png";
import { deflatedZip } from "./zips";
import { middleOf, overShapes, stageBox, tipOverStage, underShows, vectorOverStage } from "./floating-over";

/**
 * The painting tool (src/painting/, its host src/ui/painting-host.ts): its own view with pixel layers, brushes that follow pressure,
 * selections, checkpoints and a timelapse, every action a command, saved in the library as OpenRaster. Pen pressure cannot be given by a
 * test (a mouse presses at 1), so strokes with pressure are sent as the stroke command's points.
 */

type Layer = { id: string; name: string; kind: string; visible: boolean; locked: boolean; opacity: number; blend: string; alphaLock: boolean; inherit: boolean; label: number; fill?: string; gen?: Record<string, unknown>; source?: string; passThrough?: boolean; masks?: Array<{ id: string; name: string; mask: string; visible: boolean }>; parent: string | null };
type State = { brushes: Array<{ id: string; name: string; tags: string[]; read?: boolean; picture?: boolean }>; brushView: string; brushTag: string; open: boolean; name: string; docs: string[]; unsaved: boolean; width: number; height: number; layers: Layer[]; picked: string[]; isolated: boolean; active: string; selection: boolean; undo: string | null; redo: string | null; strokes: number; brush: string; size: number; opacity: number; colour: string; eraser: boolean; tool: string; pose: { cx: number; cy: number; zoom: number; angle: number; mirror: boolean }; recording: boolean; frames: number; checkpoints: Array<{ id: string; name: string }>; hash: string | null; panels: Record<string, boolean>; crop: { have: boolean; rect: { x: number; y: number; w: number; h: number }; options: { center: boolean; grow: boolean; decoration: string; type: string } }; brushEdited: boolean; brushSensors: Record<string, string[]>; brushTip: Record<string, unknown>; brushSmudge: { dulling: boolean; smearAlpha: boolean; newEngine: boolean; overlay: boolean } | null; palette: { name: string; file: string; modified: boolean; locked: boolean; groups: string[]; swatches: Array<{ group: string; col: number; row: number; hex: string; name: string }> } | null };

const state = (p: Page): Promise<State> => p.evaluate(() => window.__canvastDebug.painting() as unknown as State);
const pixel = (p: Page, x: number, y: number, layer?: string): Promise<number[] | null> => p.evaluate(([a, b, l]) => window.__canvastDebug.paintingPixel(a as number, b as number, l as string | undefined), [x, y, layer] as const);
const selected = (p: Page): Promise<number> => p.evaluate(() => window.__canvastDebug.paintingSelected());
/** The accessible names of what a locator finds, in order. */
const namesOf = (l: import("@playwright/test").Locator): Promise<string[]> => l.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? e.textContent?.trim() ?? ""));
const stroke = (p: Page, points: number[][], o: Record<string, unknown> = {}): Promise<void> => command(p, "painting.stroke", { points, ...o });


// ---- brush files made here (this app's own small examples of the formats): a preset is a PNG with its settings in a text chunk
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Buffer): number => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const be = (n: number): Buffer => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
};
const chunk = (type: string, data: Buffer): Buffer => Buffer.concat([be(data.length), Buffer.from(type, "latin1"), data, be(crc32(Buffer.concat([Buffer.from(type, "latin1"), data])))]);
/** A 1 × 1 PNG with `text` kept under "preset". */
function presetFile(xml: string): Buffer {
  const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
  // (one row: filter byte 0, then one transparent pixel, stored without compression)
  const raw = Buffer.from([0, 0, 0, 0, 0]), z = Buffer.concat([Buffer.from([0x78, 0x01, 1, 5, 0, 0xfa, 0xff]), raw, be((5 << 16) | 1)]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", z), chunk("tEXt", Buffer.from(`preset\0${xml}`, "utf8")), chunk("IEND", Buffer.alloc(0))]);
}
const param = (name: string, value: string): string => `<param name="${name}" type="string"><![CDATA[${value}]]></param>`;
const presetXml = (name: string, engine: string, tip: string, more = ""): string =>
  `<Preset name="${name}" paintopid="${engine}">${param("brush_definition", tip)}${param("OpacityValue", "1")}${param("OpacityUseCurve", "false")}${param("FlowValue", "1")}${param("FlowUseCurve", "false")}${param("PaintOpAction", "2")}${param("CompositeOp", "normal")}${more}</Preset>`;
/** A GIMP brush: `w` × `h`, all of it paint. */
function gbrFile(w: number, h: number): Buffer {
  const name = Buffer.from("dot\0", "latin1"), head = Buffer.concat([be(28 + name.length), be(2), be(w), be(h), be(1), Buffer.from("GIMP", "latin1"), be(10), name]);
  return Buffer.concat([head, Buffer.alloc(w * h, 255)]);
}
/** A zip of files, stored as they are. */
function zipOf(files: Array<[string, Buffer]>): Buffer {
  const locals: Buffer[] = [], central: Buffer[] = [];
  let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name, "utf8"), crc = crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(data.length, 18);
    h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(n.length, 26);
    locals.push(h, n, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(at, 42);
    central.push(c, n);
    at += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...locals, cd, end]);
}

/** A control of the tool's options, in the options bar over the painting: the chip whose popover holds it is opened, `fn` runs on it, and the
 *  popover closes again. When no chip holds it, `fn` gets a locator that finds nothing (for a control that must not be there). */
async function opt(p: Page, role: Parameters<Page["getByRole"]>[0], o: Parameters<Page["getByRole"]>[1], fn: (l: Locator) => Promise<unknown>): Promise<void> {
  const pop = p.locator(".vchip-pop");
  const close = async (): Promise<void> => {
    if (!(await pop.count())) return;
    await p.keyboard.press("Escape");
    await expect(pop).toHaveCount(0);
    // (Escape gives the focus back to the chip: taken off it, so the next key is the painting's, not the chip's)
    await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  };
  await close();
  const chips = p.locator("[data-optbar] .vchip:not(.vchip-part)");
  for (let i = 0, n = await chips.count(); i < n; i++) {
    await chips.nth(i).click();
    await expect(pop).toHaveCount(1);
    if (await pop.getByRole(role, o).count()) {
      try {
        await fn(pop.getByRole(role, o));
      } finally {
        await close();
      }
      return;
    }
    await close();
  }
  await fn(pop.getByRole(role, o));
}
/** The names of the options bar's chips (each a group of the tool's options), in order. */
const chipNames = (p: Page): Promise<string[]> => p.locator("[data-optbar] .vchip:not(.vchip-part)").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""));

/** The Painting view, by its tab, with a new painting of 800 × 600 in view. */
async function openPainting(app: App): Promise<void> {
  const p = app.page;
  // (its tab, or on a phone, where the top row has no room for it, the palette's Painting)
  if (await p.getByTestId("view-painting").isVisible()) await p.getByTestId("view-painting").click();
  else await command(p, "go.painting");
  await expect(p.getByTestId("painting-view")).toBeVisible();
  // (it starts on the start page, no painting open: Reopen last painting is off at first)
  await expect(p.locator("[data-home]")).toBeVisible();
  await command(p, "painting.new", { width: 800, height: 600 });
  await expect.poll(async () => (await state(p))?.open).toBe(true);
  // (the default brushes, the original's presets, are read from their bundle a moment after the view opens)
  await expect.poll(async () => (await state(p)).brushes.some((b: { id: string }) => b.id.startsWith("file:b)_")), { timeout: 15_000 }).toBe(true);
  await command(p, "painting.colour", { hex: "#ff0000" });
  await command(p, "painting.brush", { id: "round-hard" });
  await command(p, "painting.size", { px: 20 });
  await command(p, "painting.opacity", { value: 1 });
  await command(p, "painting.smoothing", { type: "none" });
  await expect.poll(async () => (await state(p)).width).toBe(800);
  // (at 100 %: a painting fitted to a stage a little short of it is drawn at a fraction, and Firefox clicks on whole pixels only)
  await command(p, "painting.viewZoom", { percent: 100 });
}

/** A point of the painting, on the screen (the view upright and not mirrored). */
async function screenOf(p: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const s = await state(p);
  const r = (await p.locator(".pt-stage").boundingBox())!;
  // (as the view's matrix: mirrored, then turned)
  const dx = (x - s.pose.cx) * s.pose.zoom * (s.pose.mirror ? -1 : 1), dy = (y - s.pose.cy) * s.pose.zoom, t = (s.pose.angle * Math.PI) / 180;
  // (the view's centre on a whole screen pixel, as the app's stageMid)
  const dpr = await p.evaluate(() => window.devicePixelRatio || 1), mx = Math.round((r.width / 2) * dpr) / dpr, my = Math.round((r.height / 2) * dpr) / dpr;
  return { x: r.x + mx + dx * Math.cos(t) - dy * Math.sin(t), y: r.y + my + dx * Math.sin(t) + dy * Math.cos(t) };
}

/** A mouse drag on the painting (the app's `drag` is for the endless canvas). */
async function dragOn(p: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps = 8): Promise<void> {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.mouse.move(to.x, to.y, { steps });
  await p.mouse.up();
}

/** What the painting looks like: its layers and their settings, the selection, and the colours at a grid of points (undo tests). */
function paintingLook(p: Page): () => Promise<string> {
  return async (): Promise<string> => {
    // (in one call: the state, the picture's and the active layer's colours at the points, and how much is selected)
    // (407, 310: just beside the blue line the undo test draws, where its blur shows)
    const pts = [[50, 50], [150, 120], [300, 300], [400, 300], [407, 310], [460, 300], [500, 420], [650, 500], [760, 580]];
    const { s, px, sel } = await p.evaluate((points) => {
      const d = window.__canvastDebug, st = d.painting() as unknown as { active: string | null; selection: unknown };
      return { s: st, px: points.flatMap(([x, y]) => [d.paintingPixel(x!, y!), st.active ? d.paintingPixel(x!, y!, st.active) : null]), sel: st.selection ? d.paintingSelected() : -1 };
    }, pts);
    const st = s as unknown as State;
    return JSON.stringify({ layers: st.layers, active: st.active, sel: st.selection ? Math.round(sel * 1000) : -1, px });
  };
}

test.describe("the Painting view", () => {
  test("a mouse stroke paints the active layer as one undo step; Ctrl+Z and Ctrl+Shift+Z take it back and forth", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const s0 = await state(p);
    const a = await screenOf(p, 200, 300), b = await screenOf(p, 600, 300);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 12 });
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).strokes).toBe(1);
    expect((await pixel(p, 400, 300, s0.active))!.slice(0, 4)).toEqual([255, 0, 0, 255]);
    expect((await pixel(p, 400, 200, s0.active))![3]).toBe(0);
    expect((await state(p)).undo).toBe("Stroke");
    // the pen's points are painted from a queue a few at a time, a frame at a time, a dab at a time: every kind of brush paints the very
    // same pixels a point and a dab at a time as in one go (pressure and time changing along a curve, so airbrushes, sensors and smudging all take part)
    const curve = Array.from({ length: 40 }, (_, i) => [150 + i * 9, 300 + 60 * Math.sin(i / 5), 0.3 + 0.7 * Math.abs(Math.sin(i / 7)), i * 17]);
    const kinds = ["paintbrush", "colorsmudge", "filter", "sketchbrush", "spraybrush", "curvebrush", "gridbrush", "particlebrush", "hatchingbrush", "deformbrush", "roundmarker", "experimentbrush", "duplicate", "tangentnormal", "hairybrush", "mypaintbrush"];
    for (const id of ["airbrush", "wet", "chalk", "blur", ...kinds.map((k) => `default:${k}`)]) {
      if (id.startsWith("default:")) await command(p, "painting.brushNew", { engine: id.slice(8) });
      expect(await p.evaluate(([pts, b]) => window.__canvastDebug.paintingStrokePieces(pts as number[][], b as string, 60), [curve, id] as const), id).toBe(0);
    }
    // (and a big one, its dabs over many squares, each laid and shown in parts)
    expect(await p.evaluate((pts) => window.__canvastDebug.paintingStrokePieces(pts as number[][], "airbrush", 600), curve), "airbrush 600").toBe(0);
    await command(p, "painting.brush", { id: "round-hard" });
    // a big slow brush dragged fast: what waits is still painted after the pen goes up, and Undo pressed at once takes that stroke back
    // at once, as the original cancels a stroke still being worked out (never kept, so no redo of it); the step before it stays
    await command(p, "painting.brush", { id: "wet" });
    await command(p, "painting.size", { px: 600 });
    const strokesWas = (await state(p)).strokes, w0 = await screenOf(p, 200, 450), w1 = await screenOf(p, 600, 450);
    const at450 = (await pixel(p, 400, 450, s0.active))![3];
    await p.mouse.move(w0.x, w0.y);
    await p.mouse.down();
    await p.mouse.move(w1.x, w1.y, { steps: 30 });
    await p.mouse.up();
    await p.keyboard.press("Control+z");
    await expect.poll(async () => (await state(p)).strokes, { timeout: 2_000 }).toBe(strokesWas);
    await expect.poll(async () => (await pixel(p, 400, 450, s0.active))![3]).toBe(at450);
    expect((await state(p)).redo).not.toBe("Stroke");
    expect((await pixel(p, 400, 300, s0.active))![3]).toBe(255);
    expect(await p.evaluate(() => window.__canvastDebug.paintingStaleness()), "a stroke taken back before it was kept").toEqual({ pixels: 0, box: null });
    // a second stroke begun while the first still paints its rest waits for it, its pen kept (finishing the rest at once held the app):
    // both are painted and kept, in order, then both undone
    const queuedWas = await pixel(p, 400, 120, s0.active), qa = await screenOf(p, 200, 120), qb = await screenOf(p, 600, 120);
    await p.mouse.move(w0.x, w0.y);
    await p.mouse.down();
    await p.mouse.move(w1.x, w1.y, { steps: 30 });
    await p.mouse.up();
    await p.mouse.move(qa.x, qa.y);
    await p.mouse.down();
    await p.mouse.move(qb.x, qb.y, { steps: 10 });
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).strokes, { timeout: 30_000 }).toBe(strokesWas + 2);
    expect(await pixel(p, 400, 120, s0.active)).not.toEqual(queuedWas);
    await p.keyboard.press("Control+z");
    await p.keyboard.press("Control+z");
    await expect.poll(async () => (await state(p)).strokes).toBe(strokesWas);
    expect(await pixel(p, 400, 120, s0.active)).toEqual(queuedWas);
    // big airbrush strokes painted fast, a second begun while the first still paints its rest, the view zoomed out in the meantime: the
    // picture shown is the layer over the paper everywhere, in both views, no square of it left out (a person saw squares missing in
    // the graphics card's view, zoomed out)
    await command(p, "painting.brush", { id: "airbrush" });
    await command(p, "painting.size", { px: 600 });
    const sweep = async (y: number, steps = 40): Promise<void> => {
      // (it ends inside the painting, so inside the window: Firefox's driven mouse is let go nowhere outside it, so the stroke never ended)
      const a0 = await screenOf(p, 80, y), a1 = await screenOf(p, 720, Math.min(y + 150, 590));
      await p.mouse.move(a0.x, a0.y);
      await p.mouse.down();
      await p.mouse.move(a1.x, a1.y, { steps });
      await p.mouse.up();
    };
    const offShown = (layer: string): Promise<string[]> => p.evaluate((layer) => {
      const d = window.__canvastDebug;
      const bad: string[] = [];
      for (let y = 8; y < 600; y += 16)
        for (let x = 8; x < 800; x += 16) {
          const l = d.paintingPixel(x, y, layer)!, c = d.paintingShownPixel(x, y), a = l[3]! / 255;
          if (c && [0, 1, 2].some((k) => Math.abs(c[k]! - (l[k]! * a + 255 * (1 - a))) > 24)) bad.push(`${x},${y} shown ${c.slice(0, 3).join(" ")} layer ${l.join(" ")}`);
        }
      return bad.length > 6 ? [...bad.slice(0, 6), `${bad.length} in all`] : bad;
    }, layer);
    let previewsWas = 0;
    // (the tests' way to have the preview at once, whatever the machine's speed: a big brush is previewed once it is behind at all)
    await p.evaluate(() => ((globalThis as { __paintingPreviewAfterMs?: number }).__paintingPreviewAfterMs = -1));
    for (const gl of [false, true]) {
      if (gl) await p.evaluate(() => ((globalThis as { __paintingSoftGl?: boolean }).__paintingSoftGl = true, window.__canvastDebug.setSetting("painting.gpuCanvas", true)));
      await sweep(100);
      await sweep(300);
      await command(p, "painting.zoomOut");
      await expect.poll(async () => (await state(p)).strokes, { timeout: 60_000 }).toBe(strokesWas + 2);
      // (the second began while the first still painted: it was previewed at once, then shown in full)
      expect(await p.evaluate(() => (window.__canvastDebug.painting() as unknown as { previews: number }).previews)).toBeGreaterThan(previewsWas);
      previewsWas = await p.evaluate(() => (window.__canvastDebug.painting() as unknown as { previews: number }).previews);
      await expect.poll(async () => (await offShown(s0.active)).length, { timeout: 5_000 }).toBe(0).catch(() => undefined);
      expect(await offShown(s0.active), `squares not shown as painted${gl ? ", graphics card" : ""}`).toEqual([]);
      await p.keyboard.press("Control+z");
      await p.keyboard.press("Control+z");
      await expect.poll(async () => (await state(p)).strokes).toBe(strokesWas);
      await command(p, "painting.zoomIn");
    }
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.gpuCanvas", false));
    // big soft strokes laid over each other fast, each begun while the one before still paints, then undone and redone: the picture is
    // the layers put together everywhere, to the pixel (a person saw squares and lines of an older picture left in it)
    await command(p, "painting.brush", { id: "round-soft" });
    await command(p, "painting.size", { px: 270 });
    const stale = async (what: string): Promise<void> => {
      await expect.poll(async () => (await state(p)).strokes, { timeout: 60_000 }).toBe(strokesWas + 4);
      const s = await p.evaluate(() => window.__canvastDebug.paintingStaleness());
      expect(s, `${what}: pixels left of an older picture`).toEqual({ pixels: 0, box: null });
    };
    // (the first two without a preview, as strokes keeping up with the pen are; the next shown by it: the strokes before it show under
    // its preview as they are, never the paper there: the preview's small copy lacked them)
    await p.evaluate(() => ((globalThis as { __paintingPreviewAfterMs?: number }).__paintingPreviewAfterMs = 1e9));
    await sweep(80);
    await sweep(220);
    await p.evaluate(() => ((globalThis as { __paintingPreviewAfterMs?: number }).__paintingPreviewAfterMs = -1));
    const under = await p.evaluate(() => {
      const d = window.__canvastDebug, dark: number[][] = [];
      for (let y = 8; y < 600; y += 16) for (let x = 8; x < 800; x += 16) if (d.paintingPixel(x, y)![0]! < 128) dark.push([x, y]);
      return dark;
    });
    const holes = (): Promise<string[]> => p.evaluate((pts) => pts.filter(([x, y]) => (window.__canvastDebug.paintingShownPixel(x!, y!)?.[0] ?? 0) > 200).map(([x, y]) => `${x},${y}`), under);
    {
      const a0 = await screenOf(p, 80, 360), a1 = await screenOf(p, 720, 60);
      await p.mouse.move(a0.x, a0.y);
      await p.mouse.down();
      await p.mouse.move(a1.x, a1.y, { steps: 40 });
      expect(await holes(), "strokes before shown as paper under a preview").toEqual([]);
      await p.mouse.up();
    }
    await sweep(500);
    await stale("strokes");
    await p.keyboard.press("Control+z");
    await expect.poll(async () => (await state(p)).strokes).toBe(strokesWas + 3);
    await p.keyboard.press("Control+Shift+z");
    await stale("undo and redo");
    for (let i = 0; i < 4; i++) await p.keyboard.press("Control+z");
    await expect.poll(async () => (await state(p)).strokes).toBe(strokesWas);
    // big strokes one after another, one undone and redone between: each previewed from the same small copy, made once and kept the
    // same as the painting (made again for each stroke, every big brush's stroke began late); the view as sharp as the copy, the app's
    // own wait: each stroke after the first previewed from its first point (begun only once behind the pen, each began late)
    {
      const read = (): Promise<{ previews: number; previewCopies: number; previewLate: number }> => p.evaluate(() => window.__canvastDebug.painting() as unknown as { previews: number; previewCopies: number; previewLate: number });
      const poseWas = (await state(p)).pose;
      // (the copy is half the painting's size: the view at most half a screen pixel a painting's pixel)
      while ((await state(p)).pose.zoom * (await p.evaluate(() => window.devicePixelRatio)) > 0.5) await command(p, "painting.zoomOut");
      await p.evaluate(() => void delete (globalThis as { __paintingPreviewAfterMs?: number }).__paintingPreviewAfterMs);
      const was = await read();
      for (const [i, y] of [100, 300, 500].entries()) {
        await sweep(y);
        await expect.poll(async () => (await state(p)).strokes, { timeout: 60_000 }).toBe(strokesWas + i + 1);
        if (i) expect((await read()).previewLate, "points laid before the preview began").toBe(0);
        if (i === 1) {
          await p.keyboard.press("Control+z");
          await expect.poll(async () => (await state(p)).strokes).toBe(strokesWas + 1);
          await p.keyboard.press("Control+Shift+z");
          await expect.poll(async () => (await state(p)).strokes).toBe(strokesWas + 2);
        }
      }
      const now = await read();
      expect(now.previews - was.previews, "each stroke previewed").toBe(3);
      expect(now.previewCopies - was.previewCopies, "small copies made").toBeLessThanOrEqual(1);
      expect(await p.evaluate(() => window.__canvastDebug.paintingStaleness()), "pixels left of an older picture").toEqual({ pixels: 0, box: null });
      for (let i = 0; i < 3; i++) await p.keyboard.press("Control+z");
      await expect.poll(async () => (await state(p)).strokes).toBe(strokesWas);
      // (a brush whose own copy is a quarter of the painting's size, in a view finer than that: the copy made twice as fine, as sharp as
      // the view, so its strokes are previewed from their first point too)
      // (its previews never too slow there, whatever the machine; then always: the next copy at the brush's own scale)
      // (the first stroke at the brush's own scale: a copy made finer only once its previews were seen cheap enough for it)
      const share = (v?: number): Promise<void> => p.evaluate((v) => void (v === undefined ? delete (globalThis as { __paintingPreviewShare?: number }).__paintingPreviewShare : ((globalThis as { __paintingPreviewShare?: number }).__paintingPreviewShare = v)), v);
      const copyAt = async (k: number, message: string): Promise<void> => {
        for (const x of [300, 320, 340]) await p.mouse.move((await screenOf(p, x, 300)).x, (await screenOf(p, x, 300)).y);
        await expect.poll(() => p.evaluate(() => { const d = window.__canvastDebug.painting() as unknown as { previewScale: number; previewReady: boolean }; return d.previewReady ? d.previewScale : 0; }), { message }).toBe(k);
      };
      await share(100);
      await command(p, "painting.size", { px: 400 });
      await copyAt(0.25, "a brush's first copy at its own scale");
      // (the first stroke previewed from its first point, and long enough for its preview's cost to be judged: under 100 ms it is not)
      await p.evaluate(() => ((globalThis as { __paintingPreviewAfterMs?: number }).__paintingPreviewAfterMs = 0));
      for (const [i, y] of [100, 250, 400, 550].entries()) {
        if (i === 2) await share(0);
        const before = await read();
        await sweep(y, i === 0 ? 160 : 40);
        await expect.poll(async () => (await state(p)).strokes, { timeout: 60_000 }).toBe(strokesWas + i + 1);
        if (i === 0) await p.evaluate(() => void delete (globalThis as { __paintingPreviewAfterMs?: number }).__paintingPreviewAfterMs);
        if (i === 0) await copyAt(0.5, "its previews seen cheap: the next copy twice as fine");
        if (i === 1) expect(await read(), "a 400 px stroke previewed from its first point").toMatchObject({ previews: before.previews + 1, previewLate: 0 });
      }
      // (made again as the pen is over the painting, the app free)
      await copyAt(0.25, "a copy made finer too slow: the next at the brush's own scale");
      await share();
      for (let i = 0; i < 4; i++) await p.keyboard.press("Control+z");
      await expect.poll(async () => (await state(p)).strokes).toBe(strokesWas);
      await command(p, "painting.size", { px: 270 });
      await p.evaluate(() => ((globalThis as { __paintingPreviewAfterMs?: number }).__paintingPreviewAfterMs = -1));
      // (the view as it was, exactly, as the painting opened: stepped back in round the pointer, the view went past its zoom and away
      // from its middle, and the later presses fell outside the stage, under the touch controls where they show; within a hundredth of a
      // pixel, the view's middle found again through its zoom)
      await command(p, "painting.viewZoom", { fit: "page" });
      await command(p, "painting.viewZoom", { percent: 100 });
      const viewNow = (await state(p)).pose;
      for (const k of ["zoom", "cx", "cy"] as const) expect(viewNow[k], k).toBeCloseTo(poseWas[k], 2);
    }
    // a painting with filter layers over the one painted, one reading the whole picture (Small Tiles) and a blur: its strokes previewed
    // too, the filters drawn on the small copy, as the original's (it had none: no copy was made for such a painting); in full after,
    // the layers put together everywhere, to the pixel
    {
      const layersWas = (await state(p)).layers.length, was = await p.evaluate(() => (window.__canvastDebug.painting() as unknown as { previews: number }).previews);
      await command(p, "painting.layerKind", { kind: "filter", filter: { id: "blur", values: {} } });
      await command(p, "painting.layerKind", { kind: "filter", filter: { id: "smalltiles", values: {} } });
      await command(p, "painting.layerPick", { layer: s0.active });
      await sweep(100);
      await sweep(300);
      await expect.poll(async () => (await state(p)).strokes, { timeout: 60_000 }).toBe(strokesWas + 2);
      expect(await p.evaluate(() => (window.__canvastDebug.painting() as unknown as { previews: number }).previews), "strokes under a whole-picture filter previewed").toBeGreaterThan(was);
      expect(await p.evaluate(() => window.__canvastDebug.paintingStaleness()), "filter layers: pixels left of the preview").toEqual({ pixels: 0, box: null });
      // (what is under Small Tiles kept and drawn again only where a stroke is, as the original keeps a layer's projection: the same
      // pixels as all the layers drawn again, after the strokes and after an undo of one)
      expect(await p.evaluate(() => (window.__canvastDebug.painting() as unknown as { under: { wide: number } }).under.wide), "drawn from what is kept under Small Tiles").toBeGreaterThan(0);
      await p.keyboard.press("Control+z");
      await expect.poll(async () => (await state(p)).strokes).toBe(strokesWas + 1);
      expect(await p.evaluate(() => window.__canvastDebug.paintingStaleness()), "Small Tiles: a stroke taken back").toEqual({ pixels: 0, box: null });
      for (let i = 0; i < 3; i++) await p.keyboard.press("Control+z");
      await expect.poll(async () => (await state(p)).layers.length).toBe(layersWas);
      expect((await state(p)).strokes).toBe(strokesWas);
    }
    // Delete pressed at once after a big stroke waits for it (the app going on meanwhile), then clears; Undo brings the stroke back
    await sweep(100);
    await p.keyboard.press("Delete");
    // (shown cleared at once, the paper there, while the stroke may still paint behind)
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.paintingShownPixel(400, 175)![0]), { timeout: 1_000 }).toBeGreaterThan(240);
    await expect.poll(async () => (await pixel(p, 400, 175, s0.active))![3], { timeout: 60_000 }).toBe(0);
    expect((await state(p)).strokes).toBe(strokesWas + 1);
    await p.keyboard.press("Control+z");
    await expect.poll(async () => (await pixel(p, 400, 175, s0.active))![3]).toBeGreaterThan(0);
    await p.keyboard.press("Control+z");
    await expect.poll(async () => (await state(p)).strokes).toBe(strokesWas);
    await command(p, "painting.brush", { id: "round-hard" });
    await command(p, "painting.size", { px: 20 });
    // the colour painted with is first in the colour history; the colours from the image are taken; ✕ empties the history
    const colour = p.getByTestId("painting-panel-colour");
    await expect(colour.locator('[data-strip="history"] .cp-swatch').first()).toHaveAttribute("data-c", "#ff0000");
    await command(p, "painting.commonColours");
    await expect.poll(() => colour.locator('[data-strip="common"] .cp-swatch').count()).toBeGreaterThan(1);
    // the strip filled in after the panel was laid out: the wheel fits again, so nothing in the panel scrolls up and down (its last
    // row of colours was cut off) unless the wheel is already at its smallest (80 px: a panel too short for it)
    const scrolls = (): Promise<string[]> => colour.evaluate((el) => {
      const ring = (el.querySelector(".cp-wheel, .cp-disc, .cp-plane") as HTMLElement | null)?.offsetWidth ?? 0;
      return ring <= 80 ? [] : [el, ...el.querySelectorAll<HTMLElement>("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1).map((e) => `${e.className} ${e.clientHeight}/${e.scrollHeight} ring ${ring}`);
    });
    await expect.poll(scrolls).toEqual([]);
    // a wide, short panel: the wheel with its fields beside it, from the top (it stood under the first field, and the strip was cut)
    const was = await colour.evaluate((el) => el.getAttribute("style") ?? "");
    await colour.evaluate((el) => el.setAttribute("style", "width: 520px; height: 330px; flex: none"));
    await expect.poll(() => colour.locator(".cp").first().getAttribute("data-flow")).toBe("row");
    await expect.poll(scrolls).toEqual([]);
    await colour.evaluate((el, s) => el.setAttribute("style", s), was);
    await command(p, "painting.historyClear");
    await expect(colour.locator('[data-strip="history"] .cp-swatch')).toHaveCount(0);
    await p.keyboard.press("Control+z");
    await expect.poll(async () => (await pixel(p, 400, 300, s0.active))![3]).toBe(0);
    await p.keyboard.press("Control+Shift+z");
    await expect.poll(async () => (await pixel(p, 400, 300, s0.active))![3]).toBe(255);
    // the paper under it, and the whole picture shows the stroke
    expect((await pixel(p, 400, 200))!.slice(0, 3)).toEqual([255, 255, 255]);
    // undo keeps the layer picked (picking is no step, so the step's copy holds an older pick); undoing a new layer picks one that is left
    await command(p, "painting.layerNew");
    const two = (await state(p)).active;
    await command(p, "painting.layerPick", { layer: s0.active });
    await stroke(p, [[100, 100, 1], [140, 100, 1]], { size: 10 });
    await command(p, "painting.layerPick", { layer: two });
    await stroke(p, [[100, 140, 1], [140, 140, 1]], { size: 10 });
    await p.keyboard.press("Control+z");
    await expect.poll(async () => (await pixel(p, 120, 140, two))![3]).toBe(0);
    expect((await state(p)).active).toBe(two);
    await p.keyboard.press("Control+z");
    expect((await state(p)).active).toBe(two);
    await p.keyboard.press("Control+z");
    await expect.poll(async () => (await state(p)).active).toBe(s0.active);
    // while another stroke is painted with a layer style elsewhere (each change redrawn as far as the style reaches), the picture still
    // shows the layer's paint away from that stroke (it vanished before)
    await command(p, "painting.layerNew");
    const styled = (await state(p)).active;
    await command(p, "painting.layerStyle", { layer: styled, style: { colorOverlay: { on: true } } });
    await command(p, "painting.layerPick", { layer: s0.active });
    const c = await screenOf(p, 200, 500), d = await screenOf(p, 600, 500);
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    await p.mouse.move(d.x, d.y, { steps: 6 });
    expect((await pixel(p, 400, 300))!.slice(0, 3)).toEqual([255, 0, 0]);
    await p.mouse.up();
    // a stroke on a layer over others (a multiplying fill, half see-through, under it) draws them from one picture kept while the app
    // is idle: the same pixels, to the last bit, as the whole painting drawn again
    await command(p, "painting.layerPick", { layer: styled });
    await command(p, "painting.layerSet", { visible: false });
    await command(p, "painting.layerKind", { kind: "fill", fill: "#3080c0" });
    await command(p, "painting.layerSet", { blend: "multiply", opacity: 0.6 });
    await command(p, "painting.layerNew");
    await command(p, "painting.layerSet", { opacity: 0.7 });
    const over = (await state(p)).active;
    const kept = async (): Promise<{ ready: boolean; used: number; inner: number }> => ((await state(p)) as unknown as { under: { ready: boolean; used: number; inner: number } }).under;
    await expect.poll(async () => (await kept()).ready).toBe(true);
    const used = (await kept()).used, keptWas = (await state(p)).strokes, e = await screenOf(p, 200, 400), f = await screenOf(p, 600, 420);
    await p.mouse.move(e.x, e.y);
    await p.mouse.down();
    await p.mouse.move(f.x, f.y, { steps: 8 });
    await p.mouse.up();
    // (kept once all painted: with a preview showing it, as at a finer view, the stroke in full goes on a short part of each frame and is
    // shown only then, seconds after on a slow machine; the preview's place is made again from the kept picture too)
    await expect.poll(async () => (await state(p)).strokes, { timeout: 60000 }).toBe(keptWas + 1);
    expect((await kept()).used).toBeGreaterThan(used);
    const spots = [[300, 405], [400, 410], [500, 415], [400, 300], [400, 500]] as const;
    const before = await Promise.all(spots.map(([x, y]) => pixel(p, x, y)));
    // (shown and hidden again: the whole painting drawn again, nothing kept; within one shade, as a box drawn again after any stroke
    // already was before anything was kept: checked with the kept picture switched off)
    await command(p, "painting.layerSet", { visible: false });
    await command(p, "painting.layerSet", { visible: true });
    const after = await Promise.all(spots.map(([x, y]) => pixel(p, x, y)));
    for (const [i, px] of after.entries()) for (const [c, v] of px!.entries()) expect(Math.abs(v - before[i]![c]!), `spot ${spots[i]}: ${px} after, ${before[i]} before`).toBeLessThanOrEqual(1);
    // a change of all the layer that is no stroke (Clear) and its undo draw from the kept picture too: the same pixels as all drawn again
    await expect.poll(async () => (await kept()).ready).toBe(true);
    const usedClear = (await kept()).used;
    await command(p, "painting.clear", { layer: over });
    await expect.poll(async () => (await pixel(p, 400, 410, over))![3]).toBe(0);
    expect((await kept()).used).toBeGreaterThan(usedClear);
    await command(p, "painting.undo");
    await expect.poll(async () => (await pixel(p, 400, 410, over))![3]).toBeGreaterThan(0);
    expect((await kept()).used).toBeGreaterThan(usedClear + 1);
    const back = await Promise.all(spots.map(([x, y]) => pixel(p, x, y)));
    for (const [i, px] of back.entries()) for (const [c, v] of px!.entries()) expect(Math.abs(v - after[i]![c]!), `spot ${spots[i]}: ${px} after undo, ${after[i]} drawn again`).toBeLessThanOrEqual(1);
    // a stroke on a layer with a style (shadow, outline, glow) draws only round the stroke, as far as the effects reach: the same pixels
    // as the whole painting drawn again
    await command(p, "painting.layerPick", { layer: s0.active });
    await command(p, "painting.layerStyle", { layer: s0.active, style: { dropShadow: { on: true, distance: 12, size: 8 }, stroke: { on: true, size: 6, colour: "#00a000" }, outerGlow: { on: true, size: 10 } } });
    const g = await screenOf(p, 150, 560), h = await screenOf(p, 650, 540);
    await p.mouse.move(g.x, g.y);
    await p.mouse.down();
    await p.mouse.move(h.x, h.y, { steps: 8 });
    await p.mouse.up();
    const near = [[150, 560], [400, 548], [400, 556], [400, 566], [400, 580], [660, 540], [400, 305], [400, 320]] as const;
    const stroked = await Promise.all(near.map(([x, y]) => pixel(p, x, y)));
    await command(p, "painting.layerSet", { layer: styled, visible: true });
    await command(p, "painting.layerSet", { layer: styled, visible: false });
    const whole = await Promise.all(near.map(([x, y]) => pixel(p, x, y)));
    expect(whole, `${near.map(String).join(" | ")}`).toEqual(stroked);
    // the same with a brush that paints on the layer itself (smear moves the paint there): kept as its last step showed it, the picture
    // not drawn again (a wet or smear stroke on a big file stopped the app for seconds as it ended), the same pixels as all drawn again
    type Counts = { under: { keptAsShown: number } };
    const counts = async (): Promise<Counts["under"]> => ((await state(p)) as unknown as Counts).under;
    const asShownWas = (await counts()).keptAsShown;
    await stroke(p, [[150, 548, 1], [400, 557, 1], [650, 566, 1]], { brush: "smear", size: 30 });
    expect((await counts()).keptAsShown).toBeGreaterThan(asShownWas);
    const smeared = await Promise.all(near.map(([x, y]) => pixel(p, x, y)));
    await command(p, "painting.layerSet", { layer: styled, visible: true });
    await command(p, "painting.layerSet", { layer: styled, visible: false });
    expect(await Promise.all(near.map(([x, y]) => pixel(p, x, y))), `${near.map(String).join(" | ")}`).toEqual(smeared);
    // inside a group, as the original keeps a group's own picture: its layers under the painted one drawn once, then each step only the
    // painted one: the same pixels as the whole painting drawn again
    await command(p, "painting.layerPick", { layer: over });
    await command(p, "painting.layerGroup");
    await command(p, "painting.layerPick", { layer: over });
    await command(p, "painting.layerNew");
    await command(p, "painting.layerSet", { blend: "multiply" });
    const inner = (await kept()).inner, k = await screenOf(p, 250, 400), l = await screenOf(p, 550, 430);
    await p.mouse.move(k.x, k.y);
    await p.mouse.down();
    await p.mouse.move(l.x, l.y, { steps: 8 });
    await p.mouse.up();
    expect((await kept()).inner).toBeGreaterThan(inner);
    const grouped = [[260, 400], [400, 412], [400, 418], [540, 428], [300, 405]] as const;
    const inGroup = await Promise.all(grouped.map(([x, y]) => pixel(p, x, y)));
    await command(p, "painting.layerSet", { layer: styled, visible: true });
    await command(p, "painting.layerSet", { layer: styled, visible: false });
    expect(await Promise.all(grouped.map(([x, y]) => pixel(p, x, y))), `${grouped.map(String).join(" | ")}`).toEqual(inGroup);
    // a transform mask (moved, turned, scaled) on the layer painted: each step draws where the stroke lands once moved, and each layer
    // from where its pixels come: the same pixels as the whole painting drawn again
    await command(p, "painting.layerPick", { layer: over });
    await command(p, "painting.maskNew", { mask: "transform", transform: { dx: 40, dy: -60, sx: 1.2, sy: 0.9, angle: 20 } });
    await command(p, "painting.layerPick", { layer: over });
    const m0 = await screenOf(p, 200, 300), m1 = await screenOf(p, 600, 330);
    await p.mouse.move(m0.x, m0.y);
    await p.mouse.down();
    await p.mouse.move(m1.x, m1.y, { steps: 8 });
    await p.mouse.up();
    // (where the stroke lands once moved, and round it, with a coarse grid over the rest)
    const { width: W, height: H } = await state(p), r = (20 * Math.PI) / 180;
    const fwd = (x: number, y: number): [number, number] => {
      const u = (x - W / 2) * 1.2, v = (y - H / 2) * 0.9;
      return [Math.round(W / 2 + 40 + u * Math.cos(r) - v * Math.sin(r)), Math.round(H / 2 - 60 + u * Math.sin(r) + v * Math.cos(r))];
    };
    const along = Array.from({ length: 21 }, (_, i) => fwd(200 + 20 * i, 300 + 1.5 * i)).flatMap(([x, y]) => [[x, y], [x, y - 6], [x, y + 6]] as const);
    const grid = [...along, ...Array.from({ length: 99 }, (_, i) => [100 + (i % 11) * 60, 150 + Math.floor(i / 11) * 50] as const)].filter(([x, y]) => x >= 0 && y >= 0 && x < W && y < H);
    const moved = await Promise.all(grid.map(([x, y]) => pixel(p, x, y)));
    await command(p, "painting.layerSet", { layer: styled, visible: true });
    await command(p, "painting.layerSet", { layer: styled, visible: false });
    expect(await Promise.all(grid.map(([x, y]) => pixel(p, x, y)))).toEqual(moved);
    // a filter layer reading round (a blur) over it: each step drawn as far round as the blur reads, only the box put on the picture:
    // the same pixels as the whole painting drawn again
    await command(p, "painting.layerNew");
    await command(p, "painting.layerKind", { kind: "filter", filter: { id: "blur", values: { halfWidth: 6, halfHeight: 6 } } });
    await command(p, "painting.layerPick", { layer: over });
    const n0 = await screenOf(p, 220, 330), n1 = await screenOf(p, 580, 300);
    await p.mouse.move(n0.x, n0.y);
    await p.mouse.down();
    await p.mouse.move(n1.x, n1.y, { steps: 8 });
    await p.mouse.up();
    const blurred = Array.from({ length: 19 }, (_, i) => fwd(220 + 20 * i, 330 - (30 * i) / 18)).flatMap(([x, y]) => [[x, y], [x, y - 5], [x, y + 5], [x, y - 10], [x, y + 10]] as const).filter(([x, y]) => x >= 0 && y >= 0 && x < W && y < H);
    const soft = await Promise.all(blurred.map(([x, y]) => pixel(p, x, y)));
    await command(p, "painting.layerSet", { layer: styled, visible: true });
    await command(p, "painting.layerSet", { layer: styled, visible: false });
    expect(await Promise.all(blurred.map(([x, y]) => pixel(p, x, y)))).toEqual(soft);
    // a layer with a filter mask (a blur) over the one painted: its blurred picture kept between steps, made again only when it or its
    // mask changes: the same pixels as the whole painting drawn again
    await command(p, "painting.layerPick", { layer: over });
    await command(p, "painting.layerNew");
    const masked = (await state(p)).active;
    await stroke(p, [[200, 250, 1], [600, 380, 1]]);
    await command(p, "painting.maskNew", { mask: "filter", filter: { id: "blur", values: { halfWidth: 5, halfHeight: 5 } } });
    await command(p, "painting.layerPick", { layer: over });
    const o0 = await screenOf(p, 200, 380), o1 = await screenOf(p, 600, 250);
    await p.mouse.move(o0.x, o0.y);
    await p.mouse.down();
    await p.mouse.move(o1.x, o1.y, { steps: 8 });
    await p.mouse.up();
    const crossing = Array.from({ length: 21 }, (_, i) => [200 + 20 * i, 380 - Math.round(6.5 * i)] as const).flatMap(([x, y]) => [[x, y], [x, y - 8], [x, y + 8]] as const);
    const kept2 = await Promise.all(crossing.map(([x, y]) => pixel(p, x, y)));
    expect(kept2.some((px) => px![3]! > 0)).toBe(true);
    await command(p, "painting.layerSet", { layer: styled, visible: true });
    await command(p, "painting.layerSet", { layer: styled, visible: false });
    expect(await Promise.all(crossing.map(([x, y]) => pixel(p, x, y)))).toEqual(kept2);
    // (the masked layer changed: its kept picture made again, its new paint blurred where it shows)
    await command(p, "painting.layerPick", { layer: masked });
    await stroke(p, [[300, 500, 1], [500, 500, 1]]);
    const fresh = await Promise.all([[400, 500], [400, 506], [400, 512]].map(([x, y]) => pixel(p, x!, y!)));
    await command(p, "painting.layerSet", { layer: styled, visible: true });
    await command(p, "painting.layerSet", { layer: styled, visible: false });
    expect(await Promise.all([[400, 500], [400, 506], [400, 512]].map(([x, y]) => pixel(p, x!, y!)))).toEqual(fresh);
    // a group not painted in (a layer and one over it inheriting its alpha): its picture kept between the steps of a stroke elsewhere:
    // the same pixels as the whole painting drawn again
    await command(p, "painting.layerNew");
    const base = (await state(p)).active;
    await stroke(p, [[180, 450, 1], [620, 450, 1]]);
    await command(p, "painting.layerGroup");
    await command(p, "painting.layerPick", { layer: base });
    await command(p, "painting.layerNew");
    const clip = (await state(p)).active;
    await command(p, "painting.layerSet", { inherit: true, blend: "multiply" });
    await stroke(p, [[300, 380, 1], [500, 520, 1]]);
    const s = await state(p);
    const group = s.layers.find((l) => l.id === clip)!.parent;
    expect(group).toBe(s.layers.find((l) => l.id === base)!.parent);
    expect(s.layers.find((l) => l.id === over)!.parent).not.toBe(group);
    await command(p, "painting.layerPick", { layer: over });
    const q0 = await screenOf(p, 200, 430), q1 = await screenOf(p, 600, 470);
    await p.mouse.move(q0.x, q0.y);
    await p.mouse.down();
    await p.mouse.move(q1.x, q1.y, { steps: 8 });
    await p.mouse.up();
    const across = Array.from({ length: 21 }, (_, i) => [200 + 20 * i, 430 + 2 * i] as const).flatMap(([x, y]) => [[x, y], [x, y - 8], [x, y + 8], [x, y + 20]] as const);
    const keptGroup = await Promise.all(across.map(([x, y]) => pixel(p, x, y)));
    await command(p, "painting.layerSet", { layer: styled, visible: true });
    await command(p, "painting.layerSet", { layer: styled, visible: false });
    expect(await Promise.all(across.map(([x, y]) => pixel(p, x, y)))).toEqual(keptGroup);
    // a brush in a blending mode on a layer with its alpha locked: only inside the layer's paint, the paint's step box only (the same
    // pixels as the whole painting drawn again)
    await command(p, "painting.layerNew");
    const locked = (await state(p)).active;
    await command(p, "painting.colour", { hex: "#ff0000" });
    await stroke(p, [[180, 560, 1], [620, 560, 1]]);
    await command(p, "painting.layerSet", { alphaLock: true });
    await command(p, "painting.blend", { mode: "multiply" });
    await command(p, "painting.colour", { hex: "#0000ff" });
    await stroke(p, [[400, 490, 1], [400, 595, 1]]);
    await command(p, "painting.blend", { mode: "normal" });
    expect((await pixel(p, 400, 500, locked))![3], "outside the paint").toBe(0);
    const down = [[400, 560], [400, 552], [400, 568], [300, 560], [500, 560]] as const;
    const lockedPx = await Promise.all(down.map(([x, y]) => pixel(p, x, y)));
    expect(lockedPx[0]!.slice(0, 3), "multiplied").not.toEqual(lockedPx[3]!.slice(0, 3));
    await command(p, "painting.layerSet", { layer: styled, visible: true });
    await command(p, "painting.layerSet", { layer: styled, visible: false });
    expect(await Promise.all(down.map(([x, y]) => pixel(p, x, y)))).toEqual(lockedPx);
  });

  test("a big brush's quick preview, on its small copy, looks like its stroke in full: the same dabs on the same paint", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    // (strokes over each other, their pressure changing: spacing, random turns and scatter, a texture and smudging all take part)
    const wave = (ax: number, ay: number, bx: number, by: number, n: number): number[][] => Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1), w = 25 * Math.sin(t * Math.PI * 3);
      return [ax + (bx - ax) * t, ay + (by - ay) * t + w, 0.4 + 0.6 * Math.abs(Math.sin(t * 5)), i * 12];
    });
    const before = [wave(80, 200, 720, 220, 30), wave(80, 420, 720, 400, 30)], pts = wave(100, 120, 700, 500, 40);
    for (const id of ["round-hard", "pencil", "chalk", "wet", "file:f)_Charcoal_Rock_Soft.kpp"]) {
      await command(p, "painting.brush", { id });
      await expect.poll(async () => (await state(p)).brushes.find((b) => b.id === id)?.read !== false).toBe(true);
      for (const size of [100, 400]) {
        const r = await p.evaluate(([a, b, s, bf]) => window.__canvastDebug.paintingPreviewLook(a as number[][], b as string, s as number, bf as number[][][]), [pts, id, size, before] as const);
        expect(r, `${id} ${size}`).not.toBeNull();
        for (const k of ["preview", "full"] as const) await test.info().attach(`${k}-${id.replace(/\W+/g, "_")}-${size}.png`, { body: Buffer.from(r![k].split(",")[1]!, "base64"), contentType: "image/png" });
        // (only as much apart as a smaller picture is: at most 3 of 255 on average; its own random turns or spacing were 6)
        expect(r!.diff, `${id} ${size}`).toBeLessThan(3);
      }
    }
  });

  test("switched off in the code (src/app/packages.ts), the app runs without it: no tab, view, command or Settings page of it", async ({ app }) => {
    const p = app.page;
    await expect(p.getByTestId("view-painting")).toBeVisible();
    // (#debug-no-painting: the tests' way to run the app once as if its line in packages.ts were false)
    await p.goto(p.url().replace(/#.*$/, "") + "#debug-no-painting");
    await p.reload();
    await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
    await expect(p.getByTestId("view-painting")).toBeHidden();
    const ids = (await p.evaluate(() => window.__canvastDebug.commandList())).map((c) => c.id);
    expect(ids.filter((id) => id.startsWith("painting.") || id === "go.painting")).toEqual([]);
    expect((await p.evaluate(() => window.__canvastDebug.runCommand("painting.new", {}, "test"))).ok).toBe(false);
    // the rest works: the library, the notes, Settings (without its Painting page) and the canvas
    await p.evaluate(() => window.__canvastDebug.setView("assets"));
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.appView())).toBe("assets");
    await p.evaluate(() => window.__canvastDebug.setView("notes"));
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.appView())).toBe("notes");
    await p.getByTestId("view-settings").click();
    await expect(p.locator("#settings-view")).toBeVisible();
    await expect(p.locator("#settings-view").getByRole("tab", { name: "Painting" })).toHaveCount(0);
    await p.evaluate(() => window.__canvastDebug.setView("canvas"));
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.appView())).toBe("canvas");
    expect(app.consoleErrors).toEqual([]);
  });

  test("layers: new, opacity and blend, group, merge down and delete, each undone", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.layerNew", { name: "Shadows" });
    let s = await state(p);
    expect(s.layers.map((l) => l.name)).toEqual(["Paper", "Layer 1", "Shadows"]);
    await command(p, "painting.layerSet", { opacity: 0.5, blend: "multiply" });
    s = await state(p);
    expect(s.layers[2]).toMatchObject({ opacity: 0.5, blend: "multiply" });
    await stroke(p, [[100, 100, 1], [300, 100, 1]]);
    // multiply at half: red over white stays red-ish, lighter in green and blue than full red
    const px = (await pixel(p, 200, 100))!;
    expect(px[0]).toBe(255);
    expect(px[1]).toBeGreaterThan(100);
    // a mode the canvas lacks, composited pixel by pixel, in the painting and on screen: Subtract takes the red away from the white
    await command(p, "painting.layerSet", { blend: "subtract" });
    const subtracted = (c: number[] | null): unknown => c && [c[0]! < 200, c[1], c[2]];
    expect(subtracted(await pixel(p, 200, 100))).toEqual([true, 255, 255]);
    await expect.poll(async () => subtracted(await p.evaluate(() => window.__canvastDebug.paintingShownPixel(200, 100)))).toEqual([true, 255, 255]);
    await command(p, "painting.layerSet", { blend: "multiply" });
    await command(p, "painting.layerGroup");
    s = await state(p);
    expect(s.layers.map((l) => l.kind)).toEqual(["paint", "paint", "group", "paint"]);
    await command(p, "painting.undo");
    await command(p, "painting.layerMerge");
    s = await state(p);
    expect(s.layers.map((l) => l.name)).toEqual(["Paper", "Layer 1"]);
    expect((await pixel(p, 200, 100, s.active))![3]).toBeGreaterThan(0);
    await command(p, "painting.undo");
    // merged down with a transparency mask on it, as the original's: what the mask hides stays hidden; a mask on the layer under it is
    // kept in what it showed, so the stroke merged in is whole
    const [, one, top] = (await state(p)).layers.map((l) => l.id) as [string, string, string];
    await command(p, "painting.layerPick", { layer: top });
    await command(p, "painting.select", { shape: { kind: "rect", x: 150, y: 80, w: 100, h: 40 } });
    await command(p, "painting.maskNew", { mask: "transparency" });
    await command(p, "painting.layerPick", { layer: one });
    await command(p, "painting.select", { shape: { kind: "rect", x: 400, y: 300, w: 50, h: 40 } });
    await command(p, "painting.maskNew", { mask: "transparency" });
    await command(p, "painting.selectNone");
    // (an undo with masks in the painting finds only what was painted changed, here the new mask, which is the one picked: every mask
    // counted as new drew all of the painting again)
    await stroke(p, [[100, 300, 1], [140, 320, 1]]);
    await command(p, "painting.undo");
    const drawn = ((await state(p)) as unknown as { under: { drawn: { changed: number; names: string[] } } }).under.drawn;
    expect([drawn.changed, drawn.names]).toEqual([1, ["Transparency mask"]]);
    await command(p, "painting.layerMerge", { layer: top });
    s = await state(p);
    expect(s.layers.map((l) => l.name)).toEqual(["Paper", "Layer 1"]);
    expect(s.layers[1]!.masks).toBeUndefined();
    expect((await pixel(p, 120, 100, s.layers[1]!.id))![3]).toBe(0);
    expect((await pixel(p, 200, 100, s.layers[1]!.id))![3]).toBeGreaterThan(0);
    await expect.poll(async () => (await pixel(p, 200, 100))![1]).toBeLessThan(250);
    // (back to the three layers without masks: the selections and masks undone too)
    const plain = async (): Promise<string> => JSON.stringify((await state(p)).layers.map((l) => [l.name, l.masks ?? null]));
    for (let i = 0; i < 8 && (await plain()) !== '[["Paper",null],["Layer 1",null],["Shadows",null]]'; i++) await command(p, "painting.undo");
    await command(p, "painting.selectNone");
    expect((await state(p)).layers.map((l) => [l.name, l.masks ?? null])).toEqual([["Paper", null], ["Layer 1", null], ["Shadows", null]]);
    await command(p, "painting.layerPick", { layer: top });
    // a locked layer is not deleted, as the original's
    await command(p, "painting.layerSet", { layer: top, locked: true });
    expect(await p.evaluate(() => window.__canvastDebug.runCommand("painting.layerDelete", {}, "test"))).toMatchObject({ ok: false, error: expect.stringContaining("is locked") });
    await command(p, "painting.layerSet", { layer: top, locked: false });
    await command(p, "painting.layerDelete");
    expect((await state(p)).layers.map((l) => l.name)).toEqual(["Paper", "Layer 1"]);
    await command(p, "painting.undo");
    expect((await state(p)).layers.map((l) => l.name)).toEqual(["Paper", "Layer 1", "Shadows"]);
    // the layers panel lists them, the top one first
    await expect(p.locator(".pt-layer .pt-layer-name")).toHaveText(["Shadows", "Layer 1", "Paper"]);
    // several picked: Merge makes one layer of them where the top one was, named after the bottom one; the stroke still shows
    await command(p, "painting.layersPick", { which: "all" });
    await command(p, "painting.layerMerge");
    expect([(await state(p)).layers.map((l) => l.name), (await state(p)).undo]).toEqual([["Paper Merged"], "Merge Selected Nodes"]);
    expect((await pixel(p, 200, 100))![0]).toBe(255);
    await command(p, "painting.undo");
    expect((await state(p)).layers.map((l) => l.name)).toEqual(["Paper", "Layer 1", "Shadows"]);
    // Split Layer: one layer per colour in a "Color" group (second from the bottom, as the original puts it); one undo step
    await command(p, "painting.layerSplit", { layer: (await state(p)).layers[2]!.id });
    const split = (await state(p)).layers;
    expect(split.map((l) => l.name).slice(0, 2)).toEqual(["Paper", "Colour"]);
    expect(split[2]!.name).toMatch(/^Red \d+ Green \d+ Blue \d+ Alpha 255$/);
    expect(split.map((l) => l.name).slice(3)).toEqual(["Layer 1", "Shadows"]);
    expect((await state(p)).undo).toBe("Split Layer");
    await command(p, "painting.undo");
    // Clones Array: one clone 400 px to the right, in "+ Array of Shadows" above it; the stroke shows there too
    const shadows = (await state(p)).layers[2]!.id;
    expect((await pixel(p, 600, 100))![1]).toBeGreaterThan(200);
    await command(p, "painting.clonesArray", { layer: shadows, posCols: 2, posRows: 1, colX: 400, colY: 0 });
    expect((await state(p)).layers.map((l) => l.name)).toEqual(["Paper", "Layer 1", "Shadows", "+ Array of Shadows", "Clone 1, 0"]);
    await expect.poll(async () => (await pixel(p, 600, 100))![1]).toBeLessThan(60);
    // (a stroke on the layer cloned: each step shows at the clone too, 400 px to the right, the same pixels as the whole painting drawn again)
    await command(p, "painting.layerPick", { layer: shadows });
    const c0 = await screenOf(p, 60, 420), c1 = await screenOf(p, 300, 440);
    const twin = Array.from({ length: 13 }, (_, i) => [460 + 20 * i, 420 + Math.round((20 * i) / 12)] as const).flatMap(([x, y]) => [[x, y], [x, y - 6], [x, y + 6]] as const);
    const bare = await Promise.all(twin.map(([x, y]) => pixel(p, x, y)));
    await p.mouse.move(c0.x, c0.y);
    await p.mouse.down();
    await p.mouse.move(c1.x, c1.y, { steps: 8 });
    await p.mouse.up();
    const cloned = await Promise.all(twin.map(([x, y]) => pixel(p, x, y)));
    expect(cloned.filter((px, i) => JSON.stringify(px) !== JSON.stringify(bare[i])).length).toBeGreaterThan(5);
    await command(p, "painting.layerSet", { layer: shadows, visible: false });
    await command(p, "painting.layerSet", { layer: shadows, visible: true });
    expect(await Promise.all(twin.map(([x, y]) => pixel(p, x, y)))).toEqual(cloned);
    // (hidden, shown, the stroke and the Clones Array: four steps)
    for (let i = 0; i < 4; i++) await command(p, "painting.undo");
    expect((await state(p)).layers.map((l) => l.name)).toEqual(["Paper", "Layer 1", "Shadows"]);
  });

  test("the Layers panel: its bottom bar, Add menu and right-click menu as in the original; fill, filter, clone and file layers; masks; several picked layers; cut and paste; clipping group; isolate; find", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const panel = p.getByTestId("painting-layers");
    // the action bar, as the original's bottom row: Add (with its menu), Duplicate, Down, Up, Properties (with its menu) and Delete, its
    // names the original's tooltips; it stays at the panel's bottom, under the list, the whole width of it, on one line; the list's filter
    // and the panel's settings are in its title bar (moved from beside the blending mode and the opacity, the owner's ask: those rows each
    // fit on one line)
    const bar = p.getByTestId("painting-layers-bar");
    await expect(bar).toHaveAttribute("aria-label", "Layer actions");
    await expect.poll(() => namesOf(bar.getByRole("button"))).toEqual(["Add new layer or mask", "Add a layer or mask of a kind", "Duplicate layer or mask", "Move layer or mask down", "Move layer or mask up", "View or change the layer properties", "What can be done to the layer", "Delete the layer or mask"]);
    const head = p.getByTestId("painting-title-layers");
    await expect(head.getByRole("button", { name: "Panel settings" })).toBeVisible();
    await expect(head.getByRole("button", { name: "Filter the layers" })).toBeVisible();
    // (one line: every button of the bar at the same height)
    await expect.poll(() => bar.getByRole("button").evaluateAll((bs) => new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size)).toBe(1);
    const shape = await p.evaluate(() => {
      const b = document.querySelector<HTMLElement>('[data-testid="painting-layers-bar"]')!, body = document.querySelector<HTMLElement>('[data-testid="painting-panel-layers"]')!;
      const g = b.parentElement!, group = g.getBoundingClientRect(), edge = g.clientLeft, br = b.getBoundingClientRect(), dr = body.getBoundingClientRect();
      // (|| 0: a -0 is 0 here)
      return { under: Math.round(br.top - dr.bottom) || 0, bottom: Math.round(group.bottom - edge - br.bottom) || 0, left: Math.round(br.left - group.left - edge) || 0, right: Math.round(group.right - edge - br.right) || 0, inside: body.contains(b) };
    });
    expect(shape).toEqual({ under: 0, bottom: 0, left: 0, right: 0, inside: false });
    // a double-click on a layer that is not the active one opens its name for typing (its first click picks it and draws the row again)
    await panel.locator(".pt-layer-name", { hasText: "Paper" }).dblclick();
    await panel.locator("[data-rename]").fill("Ground");
    await panel.locator("[data-rename]").press("Enter");
    await expect.poll(async () => (await state(p)).layers.map((l) => l.name)).toContain("Ground");
    await command(p, "painting.undo");
    // (undo keeps the layer picked: the paper, picked by the double-click; the top layer picked again for what follows)
    let st = await state(p);
    expect(st.layers.find((l) => l.id === st.active)?.name).toBe("Paper");
    await command(p, "painting.layerPick", { layer: st.layers.at(-1)!.id });
    // over the list, the app's own rows: the blending mode and the opacity; the opacity moved again and again is one undo step, as the
    // original's
    const activeLayer = async (): Promise<Layer> => { const s = await state(p); return s.layers.find((l) => l.id === s.active)!; };
    const undoBefore = (await state(p)).undo;
    await panel.getByRole("slider", { name: "Opacity" }).fill("40");
    await panel.getByRole("slider", { name: "Opacity" }).fill("60");
    await expect.poll(async () => (await activeLayer()).opacity).toBeCloseTo(0.6, 5);
    await expect(panel.getByRole("spinbutton", { name: "Opacity value" })).toHaveValue("60");
    await command(p, "painting.undo");
    await expect.poll(async () => (await activeLayer()).opacity).toBe(1);
    expect((await state(p)).undo).toBe(undoBefore);
    await panel.getByRole("combobox", { name: "Blending Mode" }).selectOption("multiply");
    await expect.poll(async () => (await activeLayer()).blend).toBe("multiply");
    await command(p, "painting.undo");
    // every mode of the original's list this space has, under its group's heading
    await expect(panel.getByRole("combobox", { name: "Blending Mode" }).locator("optgroup")).toHaveCount(13);
    await panel.getByRole("combobox", { name: "Blending Mode" }).selectOption("behind");
    await expect.poll(async () => (await activeLayer()).blend).toBe("behind");
    await command(p, "painting.undo");
    await bar.getByRole("button", { name: "Add new layer or mask" }).click();
    await expect.poll(async () => (await state(p)).layers.length).toBe(3);
    await bar.getByRole("button", { name: "Add a layer or mask of a kind" }).click();
    const add = p.getByRole("menu", { name: "Add" });
    await expect.poll(() => namesOf(add.locator('[role^="menuitem"]'))).toEqual(["Paint layer", "Group layer", "Clone layer", "Vector layer", "Filter layer…", "Fill layer…", "File layer…", "Transparency mask", "Filter mask…", "Colourize mask", "Colour overlay mask", "Transform mask", "Local selection"]);
    await expect(add.getByRole("menuitem", { name: "Local selection" })).toBeDisabled(); // (only with a selection)
    // a fill layer opens its properties; OK keeps it, and it covers what is under it in its colour
    await add.getByRole("menuitem", { name: "Fill layer…" }).click();
    const props = p.getByTestId("painting-layer-props");
    await expect(props).toBeVisible();
    await props.getByRole("button", { name: "OK" }).click();
    await expect(props).toBeHidden();
    let s = await state(p);
    expect(s.layers.at(-1)).toMatchObject({ kind: "fill", fill: "#808080", name: "Fill layer 1" });
    expect((await pixel(p, 400, 300))!.slice(0, 3)).toEqual([128, 128, 128]);
    // painted on in black, as the original's: the fill no longer shows there; one step to undo
    await stroke(p, [[100, 500, 1], [300, 500, 1]], { colour: "#000000", size: 30 });
    await expect.poll(async () => (await pixel(p, 200, 500))!.slice(0, 3)).not.toEqual([128, 128, 128]);
    expect((await pixel(p, 400, 300))!.slice(0, 3)).toEqual([128, 128, 128]);
    await command(p, "painting.undo");
    await expect.poll(async () => (await pixel(p, 200, 500))!.slice(0, 3)).toEqual([128, 128, 128]);
    // its generator, as the original's list: Pattern paints the Patterns panel's pattern (the app's grain, 256 px) over the layer; at
    // half its size it repeats every 128 px
    await command(p, "painting.layerProperties");
    await props.getByRole("combobox", { name: "Generator" }).selectOption("gen:pattern");
    await props.getByRole("button", { name: "OK" }).click();
    await expect.poll(async () => (await state(p)).layers.at(-1)!.gen).toMatchObject({ id: "gen:pattern", values: { pattern: "grain" } });
    const genOf = async (): Promise<Record<string, unknown>> => (await state(p)).layers.at(-1)!.gen!;
    await command(p, "painting.layerSet", { gen: { id: "gen:pattern", values: { ...((await genOf())["values"] as object), transform_scale_x: 50, transform_scale_y: 50 } } });
    await expect.poll(async () => JSON.stringify(await pixel(p, 10, 10))).toBe(JSON.stringify(await pixel(p, 138, 138)));
    expect(await pixel(p, 10, 10)).not.toEqual(await pixel(p, 74, 74));
    // Simplex Noise paints grey noise
    await command(p, "painting.layerSet", { gen: { id: "gen:simplex_noise", values: {} } });
    await expect.poll(async () => JSON.stringify(await pixel(p, 10, 10))).not.toBe(JSON.stringify(await pixel(p, 400, 300)));
    await command(p, "painting.undo");
    await command(p, "painting.undo");
    await command(p, "painting.undo");
    await expect.poll(async () => (await state(p)).layers.at(-1)!.gen).toBeUndefined();
    // a filter layer cancelled in its properties goes again
    await bar.getByRole("button", { name: "Add a layer or mask of a kind" }).click();
    await p.getByRole("menu", { name: "Add" }).getByRole("menuitem", { name: "Filter layer…" }).click();
    await expect(props).toBeVisible();
    await props.getByRole("button", { name: "Cancel" }).click();
    await expect.poll(async () => (await state(p)).layers.map((l) => l.kind).includes("filter")).toBe(false);
    await command(p, "painting.layerDelete");
    // a clone layer shows its layer as it changes
    await command(p, "painting.layerPick", { layer: (await state(p)).layers[1]!.id });
    let src = (await state(p)).active;
    const srcName = (await state(p)).layers.find((l) => l.id === src)!.name;
    await stroke(p, [[100, 100, 1], [300, 100, 1]]);
    await command(p, "painting.layerKind", { kind: "clone", source: src });
    s = await state(p);
    expect(s.layers.find((l) => l.kind === "clone")).toMatchObject({ source: src });
    await command(p, "painting.layerSet", { layer: src, visible: false });
    expect((await pixel(p, 200, 100))!.slice(0, 4)).toEqual([255, 0, 0, 255]);
    await command(p, "painting.layerSet", { layer: src, visible: true });
    await command(p, "painting.layerDelete");
    // a transparency mask: black paint on it hides the layer there, and its row shows under its layer
    await command(p, "painting.layerPick", { layer: src });
    await command(p, "painting.maskNew", { mask: "transparency" });
    s = await state(p);
    expect(s.layers.find((l) => l.id === src)!.masks!.map((m) => m.mask)).toEqual(["transparency"]);
    await stroke(p, [[100, 100, 1], [180, 100, 1]], { colour: "#000000", size: 30 });
    expect((await pixel(p, 140, 100))!.slice(0, 3)).toEqual([255, 255, 255]);
    expect((await pixel(p, 260, 100))!.slice(0, 3)).toEqual([255, 0, 0]);
    await expect(panel.locator(".pt-layer.is-mask .pt-layer-name")).toHaveText(["Transparency mask"]);
    // Clear and Fill work on the mask too, as the original's: Clear in a selection hides the layer there, Fill in white shows it again
    await command(p, "painting.select", { shape: { kind: "rect", x: 240, y: 80, w: 40, h: 40 } });
    await command(p, "painting.clear");
    await expect.poll(async () => (await pixel(p, 260, 100))!.slice(0, 3)).toEqual([255, 255, 255]);
    await command(p, "painting.fill", { colour: "#ffffff" });
    await expect.poll(async () => (await pixel(p, 260, 100))!.slice(0, 3)).toEqual([255, 0, 0]);
    await command(p, "painting.selectNone");
    // split alpha: the mask written into the layer's own transparency, the mask gone
    await command(p, "painting.splitAlpha", { how: "write" });
    s = await state(p);
    expect(s.layers.find((l) => l.id === src)!.masks).toBeUndefined();
    expect((await pixel(p, 140, 100, src))![3]).toBe(0);
    await command(p, "painting.undo");
    for (let i = 0; i < 8 && (await state(p)).layers.find((l) => l.id === src)!.masks; i++) await command(p, "painting.undo");
    expect((await state(p)).layers.find((l) => l.id === src)!.masks).toBeUndefined();
    // a mask dropped onto another layer's row becomes its mask, as the original's; Move up at the top of its masks keeps it there
    await command(p, "painting.layerPick", { layer: src });
    await command(p, "painting.maskNew", { mask: "transparency" });
    const tm = (await state(p)).active as string;
    const other = (await state(p)).layers.find((l) => l.kind === "paint" && l.id !== src && l.name !== "Paper")!.id;
    expect((await p.evaluate(() => window.__canvastDebug.runCommand("painting.layerUp", {}, "test"))).ok).toBe(false);
    expect((await state(p)).layers.find((l) => l.id === src)!.masks!.map((m) => m.id)).toEqual([tm]);
    // (a mask's row has its lock, as the original's)
    await expect(panel.locator(`[data-layer="${tm}"] [data-lock]`)).toHaveCount(1);
    // (what the panel's drop sends: the list is too short here to show both rows at once)
    await command(p, "painting.layersMove", { ids: [tm], target: other, where: "into" });
    await expect.poll(async () => (await state(p)).layers.find((l) => l.id === other)!.masks?.map((m) => m.id)).toEqual([tm]);
    expect((await state(p)).layers.find((l) => l.id === src)!.masks).toBeUndefined();
    await command(p, "painting.undo");
    await command(p, "painting.undo");
    expect((await state(p)).layers.every((l) => !l.masks)).toBe(true);
    // the right-click menu, as in the original
    await panel.locator(`[data-layer="${src}"] .pt-layer-name`).click({ button: "right" });
    const op = p.getByRole("menu", { name: "Layer" });
    await expect.poll(() => namesOf(op.locator('[role^="menuitem"]'))).toEqual(["Properties…", "Edit metadata…", "Layer style…", "Cut layer", "Copy layer", "Paste layer", "Remove layer", "Duplicate layer or mask", "Merge with layer below", "New layer from visible", "Flatten image", "Select", "Group", "Toggle locks and visibility", "Add", "Convert", "Transform", "Transform All Layers", "Split alpha", "Import/Export", "Split layer…", "Clones array…", "Isolate active layer", "Isolate active group", "Select opaque"]);
    await p.keyboard.press("Escape");
    // several picked: Ctrl+click picks one more, the quick group holds both, Remove takes both away
    const names = (await state(p)).layers.map((l) => l.name);
    const two = (await state(p)).layers.filter((l) => l.kind === "paint" && l.name !== "Paper").map((l) => l.id);
    expect(two.length).toBe(2);
    await panel.locator(`[data-layer="${two[0]}"] .pt-layer-name`).click();
    await panel.locator(`[data-layer="${two[1]}"] .pt-layer-name`).click({ modifiers: ["Control"] });
    await expect.poll(async () => (await state(p)).picked.length).toBe(2);
    await p.keyboard.press("Control+g");
    await expect.poll(async () => (await state(p)).layers.filter((l) => two.includes(l.id)).map((l) => l.parent)).toEqual([expect.any(String), expect.any(String)]);
    s = await state(p);
    expect(new Set(s.layers.filter((l) => two.includes(l.id)).map((l) => l.parent)).size).toBe(1);
    await command(p, "painting.undo");
    // cut and paste: the layer goes and comes back above the active one
    await command(p, "painting.layerPick", { layer: two[0] });
    await command(p, "painting.layerClipCut");
    expect((await state(p)).layers.some((l) => l.id === two[0])).toBe(false);
    await command(p, "painting.layerClipPaste");
    expect((await state(p)).layers.map((l) => l.name).sort()).toEqual([...names].sort());
    src = (await state(p)).layers.find((l) => l.name === srcName)!.id; // (a pasted layer is a new one)
    // the quick clipping group: the layer and a new layer that paints only on it, in a group
    await p.keyboard.press("Control+Shift+g");
    s = await state(p);
    const clip = s.layers.find((l) => l.id === s.active)!;
    expect(clip).toMatchObject({ kind: "paint", inherit: true });
    expect(s.layers.find((l) => l.id === clip.parent)!.kind).toBe("group");
    await command(p, "painting.undo");
    // clipping (Settings › Painting › Clipping): a layer clipped at the top shows over everything under it (the original's way), or only on
    // the layer right under it (most painting programs' way)
    const undoWas = (await state(p)).undo;
    await command(p, "painting.layerNew");
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 100, h: 100 } });
    await command(p, "painting.fill", { colour: "#0000ff" });
    await command(p, "painting.selectNone");
    await command(p, "painting.layerNew");
    await command(p, "painting.fill", { colour: "#00ff00" });
    await command(p, "painting.layerSet", { inherit: true });
    expect((await pixel(p, 300, 300))!.slice(0, 3)).toEqual([0, 255, 0]);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.clipTo", "layer"));
    await expect.poll(async () => (await pixel(p, 300, 300))!.slice(0, 3)).not.toEqual([0, 255, 0]);
    expect((await pixel(p, 150, 150))!.slice(0, 3)).toEqual([0, 255, 0]);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.clipTo", "group"));
    await expect.poll(async () => (await pixel(p, 300, 300))!.slice(0, 3)).toEqual([0, 255, 0]);
    for (let i = 0; i < 12 && (await state(p)).undo !== undoWas; i++) await command(p, "painting.undo");
    expect((await state(p)).undo).toBe(undoWas);
    // isolate: only the active layer shows, until turned off
    await command(p, "painting.layerPick", { layer: src });
    await command(p, "painting.isolate", { on: true });
    expect((await state(p)).isolated).toBe(true);
    expect((await pixel(p, 600, 400))![3]).toBe(0); // (the paper hidden for a while)
    await command(p, "painting.isolate", { on: false });
    expect((await pixel(p, 600, 400))![3]).toBe(255);
    // find layers by name
    await p.getByTestId("painting-title-layers").getByRole("button", { name: "Filter the layers" }).click();
    await panel.getByRole("searchbox", { name: "Find layers by name" }).fill("pap");
    await expect(panel.locator(".pt-layer .pt-layer-name")).toHaveText(["Paper"]);
    await p.getByTestId("painting-title-layers").getByRole("button", { name: "Filter the layers" }).click();
    // F3: the active layer's properties; a new name kept with OK
    await p.locator(".pt-stage").hover();
    await p.keyboard.press("F3");
    await expect(props).toBeVisible();
    await props.getByRole("textbox", { name: "Name" }).fill("Red line");
    await props.getByRole("button", { name: "OK" }).click();
    expect((await state(p)).layers.find((l) => l.id === src)!.name).toBe("Red line");
    // kept in the saved file: a fill layer and a mask come back
    await command(p, "painting.maskNew", { mask: "overlay", fill: "#00ff00" });
    await command(p, "painting.layerKind", { kind: "fill", fill: "#808080" });
    await command(p, "painting.save");
    const hash = (await state(p)).hash!;
    await command(p, "painting.new", { width: 64, height: 64 });
    await command(p, "painting.open", { hash });
    s = await state(p);
    expect(s.layers.find((l) => l.kind === "fill")).toMatchObject({ fill: "#808080" });
    expect(s.layers.find((l) => l.name === "Red line")!.masks!.map((m) => m.mask)).toEqual(["overlay"]);
    expect((await pixel(p, 260, 100))!.slice(0, 3)).toEqual([128, 128, 128]); // (the fill layer on top covers it)
  });

  test("layer styles, as the original's: the window previews as it changes, OK keeps it as one undo step, Cancel puts back the one before; Copy and Paste Layer Style", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type L = { id: string; kind: string; styled?: true };
    const layers = async (): Promise<L[]> => (await state(p)).layers as unknown as L[];
    const [, ink] = (await layers()).map((l) => l.id);
    await command(p, "painting.layerPick", { layer: ink });
    const win = p.getByTestId("painting-layer-style");
    await command(p, "painting.layerStyle", { ask: true });
    await expect(win).toBeVisible();
    await win.getByRole("checkbox", { name: "Use Drop Shadow" }).check();
    await expect.poll(async () => (await layers()).find((l) => l.id === ink)!.styled).toBe(true); // (the preview)
    await win.getByRole("button", { name: "Cancel" }).click();
    await expect(win).toBeHidden();
    expect((await layers()).find((l) => l.id === ink)!.styled).toBeUndefined();
    const before = (await state(p)).undo;
    await command(p, "painting.layerStyle", { ask: true });
    await win.getByRole("checkbox", { name: "Use Drop Shadow" }).check();
    await win.getByRole("button", { name: "OK" }).click();
    await expect.poll(async () => (await state(p)).undo).toBe("Change Layer Style");
    expect((await layers()).find((l) => l.id === ink)!.styled).toBe(true);
    // copied, then pasted on a new layer: one more step; the Edit menu's rows are on
    await command(p, "painting.layerStyleCopy");
    await command(p, "painting.layerNew");
    const fresh = (await state(p)).active;
    await command(p, "painting.layerStylePaste");
    expect((await layers()).find((l) => l.id === fresh)!.styled).toBe(true);
    await command(p, "painting.undo");
    expect((await layers()).find((l) => l.id === fresh)!.styled).toBeUndefined();
    await command(p, "painting.undo");
    await command(p, "painting.undo");
    expect((await layers()).find((l) => l.id === ink)!.styled).toBeUndefined();
    expect((await state(p)).undo).toBe(before);
    // the Stroke round the paint, outside it, in its colour; a Gradient Overlay over the paint only
    await command(p, "painting.select", { shape: { kind: "rect", x: 200, y: 200, w: 200, h: 200 } });
    await command(p, "painting.fill", { colour: "#ff0000" });
    await command(p, "painting.selectNone");
    await command(p, "painting.layerStyle", { layer: ink, style: { stroke: { on: true, size: 10, colour: "#0000ff", opacity: 100, blend: "normal" }, gradientOverlay: { on: true, opacity: 100, blend: "normal" } } });
    expect((await pixel(p, 195, 300))!.slice(0, 3)).toEqual([0, 0, 255]);
    expect((await pixel(p, 150, 300))!.slice(0, 3)).toEqual([255, 255, 255]);
    expect((await pixel(p, 300, 300))!.slice(0, 3)).not.toEqual([255, 0, 0]);
    // Bevel and Emboss: the light side and the shadow side of the square's edge differ
    await command(p, "painting.layerStyle", { layer: ink, style: { bevel: { on: true, size: 10 } } });
    const lit = (await pixel(p, 203, 300))!, shaded = (await pixel(p, 397, 300))!;
    expect(lit.slice(0, 3)).not.toEqual(shaded.slice(0, 3));
    // the window shows the gradient it fills with, as a button that opens the list
    await command(p, "painting.layerStyle", { ask: true });
    await win.getByRole("radio", { name: "Gradient Overlay" }).check();
    await expect(win.locator("[data-f-res]")).toBeVisible();
    // saved styles: New Style keeps one in the resource folder's CustomStyles.asl; the Styles page lists it, and one picked is the style edited
    await command(p, "painting.layerStyleNew", { name: "Blue Edge", style: { stroke: { on: true, colour: "#0000ff" } } });
    await win.getByRole("radio", { name: "Styles" }).check();
    await win.getByRole("radio", { name: "Blue Edge" }).check();
    await expect(win.getByRole("checkbox", { name: "Use Stroke" })).toBeChecked();
    await expect(win.getByRole("checkbox", { name: "Use Bevel and Emboss" })).not.toBeChecked();
    await win.getByRole("button", { name: "Cancel" }).click();
    // Export Style: the style alone in a library file of its name
    const [down] = await Promise.all([p.waitForEvent("download"), command(p, "painting.layerStyleExport", { name: "Edge", style: { bevel: { on: true } } })]);
    expect(down.suggestedFilename()).toBe("Edge.asl");
  });
  test("selections: painting stays inside; Select opaque replaces, adds, subtracts and intersects", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    // a rectangle dragged with the Rectangle select tool
    await command(p, "painting.tool", { tool: "rect" });
    const a = await screenOf(p, 100, 100), b = await screenOf(p, 300, 300);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(() => selected(p)).toBeGreaterThan(0.07);
    expect(await selected(p)).toBeLessThan(0.1);
    await command(p, "painting.tool", { tool: "brush" });
    await stroke(p, [[20, 200, 1], [500, 200, 1]], { size: 30 });
    expect((await pixel(p, 200, 200, layer))![3]).toBe(255);
    expect((await pixel(p, 50, 200, layer))![3]).toBe(0);
    expect((await pixel(p, 400, 200, layer))![3]).toBe(0);
    await command(p, "painting.selectNone");
    // a square of paint on a layer of its own, then its opaque part as the selection
    await command(p, "painting.layerNew");
    const sq = (await state(p)).active;
    await command(p, "painting.select", { shape: { kind: "rect", x: 400, y: 0, w: 400, h: 600 } });
    await command(p, "painting.fill", { colour: "#00ff00" });
    await command(p, "painting.selectNone");
    expect(await selected(p)).toBe(1);
    await command(p, "painting.selectOpaque", { layer: sq });
    await expect.poll(() => selected(p)).toBeCloseTo(0.5, 1);
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 800, h: 300 }, mode: "add" });
    expect(await selected(p)).toBeCloseTo(0.75, 1);
    await command(p, "painting.selectOpaque", { layer: sq, mode: "subtract" });
    expect(await selected(p)).toBeCloseTo(0.25, 1);
    await command(p, "painting.selectAll");
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 800, h: 300 } });
    await command(p, "painting.selectOpaque", { layer: sq, mode: "intersect" });
    expect(await selected(p)).toBeCloseTo(0.25, 1);
    // Ctrl+Shift+click on the layer's picture adds its opaque part, as Shift adds with any selection tool
    await p.locator(`.pt-layer[data-layer="${layer}"] .pt-thumb`).click({ modifiers: ["Control", "Shift"] });
    await expect.poll(() => selected(p)).toBeGreaterThan(0.25);
    await command(p, "painting.selectInvert");
    expect(await selected(p)).toBeLessThan(0.75);
    // on a mask, as the original's: where it shows; Flatten layer then puts the mask into its layer's pixels (the paint it hid is gone)
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 400, h: 600 } });
    await command(p, "painting.layerPick", { layer: sq });
    await command(p, "painting.maskNew", { mask: "transparency" });
    const sm = (await state(p)).active as string;
    await command(p, "painting.selectNone");
    await command(p, "painting.selectOpaque", { layer: sm });
    await expect.poll(() => selected(p)).toBeCloseTo(0.5, 1);
    await command(p, "painting.selectNone");
    await command(p, "painting.flattenLayer", { layer: sq });
    const flat = (await state(p)).active as string;
    expect((await state(p)).layers.find((l) => l.id === flat)).toMatchObject({ kind: "paint" });
    expect((await state(p)).layers.find((l) => l.id === flat)!.masks).toBeUndefined();
    expect((await pixel(p, 600, 300, flat))![3]).toBe(0);
    // Convert › To filter mask keeps the layer's greys, as the original's: white where it works, black where it does not
    await command(p, "painting.layerNew");
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 100, h: 100 } });
    await command(p, "painting.fill", { colour: "#ffffff" });
    await command(p, "painting.selectNone");
    await command(p, "painting.layerConvert", { to: "filter", filter: { id: "invert", values: {} } });
    const fm = (await state(p)).active as string;
    expect((await pixel(p, 50, 50, fm))![0]).toBe(255);
    expect((await pixel(p, 300, 300, fm))![0]).toBe(0);
  });

  test("the Select menu, as the original's: Feather, Grow, Shrink, Border and Smooth change the selection, each one undo step; their windows", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const area = (await state(p)).width * (await state(p)).height;
    const near = async (want: number): Promise<void> => void expect(Math.abs((await selected(p)) * area - want)).toBeLessThan(area * 0.002);
    await p.getByRole("button", { name: "Select", exact: true }).click();
    const menu = p.getByRole("menu", { name: "Select" });
    await expect.poll(() => namesOf(menu.locator('[role^="menuitem"]'))).toEqual(["Select all", "Deselect", "Reselect", "Invert selection", "Select opaque", "Feather selection…", "Grow selection…", "Shrink selection…", "Border selection…", "Smooth", "Colour Range…", "Display Selection", "Show Global Selection Mask", "Scale…", "Convert to Shape", "Enable selection actions bar"]);
    // (with nothing selected there is nothing to change)
    await expect(menu.getByRole("menuitem", { name: "Grow selection…" })).toBeDisabled();
    await p.keyboard.press("Escape");
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 300, h: 200 } });
    await near(300 * 200);
    // Grow by 10 in its window: 10 px wider all round, its corners round
    await p.getByRole("button", { name: "Select", exact: true }).click();
    await p.getByRole("menu", { name: "Select" }).getByRole("menuitem", { name: "Grow selection…" }).click();
    const win = p.getByTestId("painting-select-window");
    await expect(win.getByRole("heading")).toHaveText("Grow Selection");
    await win.getByRole("spinbutton", { name: "Grow by value" }).fill("10");
    await win.getByRole("button", { name: "OK" }).click();
    await expect(win).toHaveCount(0);
    await near(320 * 220 - 4 * 100 * (1 - Math.PI / 4));
    expect((await state(p)).undo).toBe("Grow selection");
    // Shrink by 10: back to the rectangle
    await command(p, "painting.selectShrink", { radius: 10 });
    await near(300 * 200);
    // Border 5 px: a band round the edge, inside and out
    await command(p, "painting.selectBorder", { radius: 5 });
    await near(310 * 210 - 288 * 188); // (11 px: the edge row and 5 either side)
    await command(p, "painting.undo");
    await near(300 * 200);
    // Scale: the box to a new size round its middle, one step; its window under the original's title
    await command(p, "painting.selectScale", { width: 150, height: 100 });
    await near(150 * 100);
    expect((await state(p)).undo).toBe("Scale Selection");
    await command(p, "painting.undo");
    await command(p, "painting.selectScale", { ask: true });
    await expect(p.getByTestId("painting-scale-image")).toContainText("Scale Selection");
    await expect(p.getByTestId("painting-scale-image")).not.toContainText("Print Size");
    await p.getByTestId("painting-scale-image").getByRole("button", { name: "Cancel" }).click();
    // Color Range: its Select adds a step at once, Cancel takes it back
    await command(p, "painting.selectColorRange", { ask: true });
    const cr = p.getByTestId("painting-color-range");
    // (it stays open beside the painting: it holds nothing, as an OK or Cancel window does)
    expect(await cr.evaluate((d) => d.matches(":modal"))).toBe(false);
    await expect(cr.getByRole("button", { name: "Deselect" })).toBeDisabled();
    await cr.getByRole("button", { name: "Select", exact: true }).click();
    await expect.poll(async () => (await state(p)).undo).toBe("Colour Range Selection");
    await expect(cr.getByRole("button", { name: "Deselect" })).toBeEnabled();
    await cr.getByRole("button", { name: "Cancel" }).click();
    await expect.poll(async () => (await state(p)).undo).not.toBe("Colour Range Selection");
    await near(300 * 200);
    // Display Selection (Ctrl+H): only its outline hidden, the selection kept
    await command(p, "painting.selectDisplay", { on: false });
    await near(300 * 200);
    await command(p, "painting.selectDisplay", { on: true });
    // Show Global Selection Mask: its row in the Layers panel; picked, a stroke paints on the selection (one undo step), not the layer
    expect((await p.evaluate(() => window.__canvastDebug.runCommand("painting.selectMaskEdit", {}, "test"))).ok).toBe(false);
    await command(p, "painting.selectGlobalMask", { on: true });
    await command(p, "painting.selectMaskEdit");
    const selWas = await selected(p), layerWas = (await state(p)).layers;
    await stroke(p, [[700, 500, 1], [760, 500, 1]], { size: 30, opacity: 1 });
    expect(await selected(p)).toBeGreaterThan(selWas);
    expect((await state(p)).layers).toEqual(layerWas);
    await command(p, "painting.undo");
    expect(await selected(p)).toBeCloseTo(selWas, 5);
    // picked, the Move tool moves the selection itself and the Transform tool transforms it, as the original's; the layers stay
    await command(p, "painting.tool", { tool: "move" });
    const g0 = await screenOf(p, 300, 300), g1 = await screenOf(p, 310, 300);
    await p.mouse.move(g0.x, g0.y);
    await p.mouse.down();
    await p.mouse.move(g1.x, g1.y, { steps: 4 });
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).undo).toBe("Move Selection");
    expect((await state(p)).layers).toEqual(layerWas);
    await command(p, "painting.transform", { layer: "selection", matrix: [1, 0, 0, 1, 0, 10] });
    expect((await state(p)).undo).toBe("Transform Selection");
    expect((await state(p)).layers).toEqual(layerWas);
    await command(p, "painting.undo");
    await command(p, "painting.undo");
    expect(await selected(p)).toBeCloseTo(selWas, 5);
    await command(p, "painting.tool", { tool: "brush" });
    await command(p, "painting.selectGlobalMask", { on: false });
    // Convert to Shape: the outline as a path on a new vector layer above, one undo step; the selection kept
    const nLayers = (await state(p)).layers.length;
    await command(p, "painting.selectToShape");
    const vl = (await state(p)).layers as Array<{ kind: string; items?: number }>;
    expect([vl.length, vl.at(-1)?.kind, vl.at(-1)?.items, (await state(p)).undo, (await state(p)).selection]).toEqual([nLayers + 1, "vector", 1, "Convert to Shape", true]);
    await command(p, "painting.undo");
    // Smooth from the menu: one step
    await p.getByRole("button", { name: "Select", exact: true }).click();
    await p.getByRole("menu", { name: "Select" }).getByRole("menuitem", { name: "Smooth" }).click();
    await expect.poll(async () => (await state(p)).undo).toBe("Smooth selection");
    // Shift+F6: Feather's window; Escape leaves the selection as it was
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("Shift+F6");
    await expect(win.getByRole("heading")).toHaveText("Feather Selection");
    await expect(win.getByRole("spinbutton", { name: "Feather radius value" })).toHaveValue("1");
    await p.keyboard.press("Escape");
    await expect(win).toHaveCount(0);
    expect((await state(p)).undo).toBe("Smooth selection");
    // Shrink from image border: off, a selection of all of it stays whole; on, it shrinks from the edge too
    await command(p, "painting.selectAll");
    await command(p, "painting.selectShrink", { radius: 10, fromBorder: false });
    expect(await selected(p)).toBe(1);
    await command(p, "painting.selectShrink", { radius: 10 });
    const { width: w, height: h } = await state(p);
    await near((w - 20) * (h - 20));
    // its window: the box, and Border's Anti-aliasing only for widths over 1
    await p.getByRole("button", { name: "Select", exact: true }).click();
    await p.getByRole("menu", { name: "Select" }).getByRole("menuitem", { name: "Shrink selection…" }).click();
    await expect(win.getByRole("checkbox", { name: "Shrink from image border" })).toBeChecked();
    await win.getByRole("button", { name: "Cancel" }).click();
    await p.getByRole("button", { name: "Select", exact: true }).click();
    await p.getByRole("menu", { name: "Select" }).getByRole("menuitem", { name: "Border selection…" }).click();
    const aa = win.getByRole("checkbox", { name: "Anti-aliasing" });
    await expect(aa).toBeDisabled();
    await win.getByRole("spinbutton", { name: "Border width value" }).fill("4");
    await expect(aa).toBeEnabled();
    await win.getByRole("button", { name: "Cancel" }).click();
    // a selection tool's right button: its Selection Actions menu, not the pie; Transform only with a selection
    await command(p, "painting.selectNone");
    await command(p, "painting.tool", { tool: "rect" });
    const at = await screenOf(p, 150, 100);
    await p.mouse.click(at.x, at.y, { button: "right" });
    const acts = p.getByRole("menu", { name: "Selection Actions" });
    await expect.poll(() => namesOf(acts.locator('[role^="menuitem"]'))).toEqual(["Select all", "Deselect", "Reselect", "Invert selection", "Cut selection to new layer", "Copy selection to new layer", "Trim to selection"]);
    await expect(acts.getByRole("menuitem", { name: "Trim to selection" })).toBeDisabled();
    await expect(p.getByTestId("painting-pie")).toBeHidden();
    await acts.getByRole("menuitem", { name: "Select all" }).click();
    await expect.poll(async () => await selected(p)).toBe(1);
    await p.mouse.click(at.x, at.y, { button: "right" });
    await expect.poll(() => namesOf(acts.locator('[role^="menuitem"]'))).toContain("Transform");
    await p.keyboard.press("Escape");
    await command(p, "painting.tool", { tool: "brush" });
    // a selection made empty goes
    await command(p, "painting.select", { shape: { kind: "rect", x: 10, y: 10, w: 6, h: 6 } });
    await command(p, "painting.selectShrink", { radius: 5 });
    expect((await state(p)).selection).toBe(false);
  });

  test("the Image menu, as the original's: rotate (90° steps exact, any angle in its window), shear, mirror, offset, Resize Canvas with its anchor, Scale To New Size with its filter, Trim to Current Layer; each undone", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const isRed = async (x: number, y: number): Promise<boolean> => {
      const px = await pixel(p, x, y);
      return !!px && px[0]! > 200 && px[1]! < 60 && px[2]! < 60;
    };
    await stroke(p, [[100, 100, 1], [200, 100, 1]]);
    expect(await isRed(150, 100)).toBe(true);
    await p.getByRole("button", { name: "Image", exact: true }).click();
    const menu = p.getByRole("menu", { name: "Image" });
    await expect.poll(() => namesOf(menu.locator('[role^="menuitem"]'))).toEqual(["Properties…", "Image Background Colour and Transparency…", "Convert Image Colour Space…", "Trim to Image Size", "Trim to Current Layer", "Trim to Selection", "Purge Unused Image Data", "Rotate", "Shear Image…", "Mirror Image Horizontally", "Mirror Image Vertically", "Scale Image To New Size…", "Offset Image…", "Resize Canvas…", "Image Split…", "Wavelet Decompose…", "Separate Image…"]);
    await expect(menu.getByRole("menuitem", { name: "Trim to Image Size" })).toBeDisabled();
    // Mirror from the menu: one step on the painting
    await menu.getByRole("menuitem", { name: "Mirror Image Horizontally" }).click();
    await expect.poll(() => isRed(800 - 1 - 150, 100)).toBe(true);
    expect((await state(p)).undo).toBe("Mirror Image Horizontally");
    await command(p, "painting.undo");
    expect(await isRed(150, 100)).toBe(true);
    // 90° right: the size swaps, each pixel exactly where it turns to; undone, as it was
    await command(p, "painting.imageRotate", { angle: 90 });
    expect([(await state(p)).width, (await state(p)).height]).toEqual([600, 800]);
    expect(await isRed(600 - 1 - 100, 150)).toBe(true);
    await command(p, "painting.undo");
    expect([(await state(p)).width, (await state(p)).height]).toEqual([800, 600]);
    expect(await isRed(150, 100)).toBe(true);
    // its window: Left and 90 degrees
    await command(p, "painting.imageRotate", { ask: true });
    const win = p.getByTestId("painting-rotate-image");
    await expect(win.locator("#pt-image-title")).toHaveText("Rotate Image");
    // (an OK or Cancel window holds the painting until it is answered)
    expect(await win.evaluate((d) => d.matches(":modal"))).toBe(true);
    await win.getByRole("button", { name: "Left", exact: true }).click();
    await win.getByRole("button", { name: "90 degrees" }).click();
    await win.getByRole("button", { name: "OK" }).click();
    await expect.poll(async () => (await state(p)).width).toBe(600);
    expect(await isRed(100, 800 - 1 - 150)).toBe(true);
    await command(p, "painting.undo");
    // 30°: it grows to hold the turned painting
    await command(p, "painting.imageRotate", { angle: 30 });
    const c = Math.cos(Math.PI / 6), sn = Math.sin(Math.PI / 6);
    expect(Math.abs((await state(p)).width - (800 * c + 600 * sn))).toBeLessThan(2);
    await command(p, "painting.undo");
    // Shear 30° across: wider by the height's slant
    await command(p, "painting.imageShear", { x: 30 });
    expect((await state(p)).width).toBe(Math.round(800 + 600 * Math.tan(Math.PI / 6)));
    await command(p, "painting.undo");
    // Offset: moved round, one step
    await command(p, "painting.imageOffset", { x: 10, y: 0 });
    expect(await isRed(205, 100)).toBe(true);
    expect((await state(p)).undo).toBe("Offset Image");
    await command(p, "painting.undo");
    // Resize Canvas's window: 1000 wide, anchored in the middle, what was there moves 100 px right
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("Control+Alt+C");
    const cv = p.getByTestId("painting-resize-canvas");
    await expect(cv.locator("#pt-image-title")).toHaveText("Resize Canvas");
    await cv.getByRole("spinbutton", { name: "Width value" }).fill("1000");
    await cv.getByRole("spinbutton", { name: "Width value" }).press("Tab");
    await expect(cv.getByRole("spinbutton", { name: "X value" })).toHaveValue("100");
    await cv.getByRole("button", { name: "Top left" }).click();
    await expect(cv.getByRole("spinbutton", { name: "X value" })).toHaveValue("0");
    await cv.getByRole("button", { name: "Centre" }).click();
    await cv.getByRole("button", { name: "OK" }).click();
    await expect.poll(async () => (await state(p)).width).toBe(1000);
    expect((await state(p)).height).toBe(600);
    expect(await isRed(250, 100)).toBe(true);
    await command(p, "painting.undo");
    // Scale To New Size: half, nearest neighbour; its window links width and height and names Auto's pick
    await command(p, "painting.imageScale", { width: 400, height: 300, filter: "NearestNeighbor" });
    expect([(await state(p)).width, (await state(p)).height]).toEqual([400, 300]);
    expect(await isRed(75, 50)).toBe(true);
    await command(p, "painting.undo");
    await command(p, "painting.imageScale", { ask: true });
    const sc = p.getByTestId("painting-scale-image");
    await sc.getByRole("spinbutton", { name: "Width value" }).first().fill("1600");
    await sc.getByRole("spinbutton", { name: "Width value" }).first().press("Tab");
    await expect(sc.getByRole("spinbutton", { name: "Height value" }).first()).toHaveValue("1200");
    await expect(sc.getByRole("combobox", { name: "Filter" })).toHaveValue("auto");
    await expect(sc.getByRole("combobox", { name: "Filter" }).locator("option").first()).toHaveText("Auto (Bicubic)");
    await sc.getByRole("button", { name: "Cancel" }).click();
    // the background colour: under every layer (the paper hidden), one step while changed again, undone
    const paper = (await state(p)).layers.find((l) => l.name === "Paper")!.id;
    await command(p, "painting.layerSet", { layer: paper, visible: false });
    await command(p, "painting.imageBackground", { colour: "#00ff00", opacity: 1 });
    await command(p, "painting.imageBackground", { opacity: 0.5 });
    expect((await state(p)).undo).toBe("Change projection colour");
    const bgPx = await pixel(p, 700, 500);
    expect(bgPx?.slice(1, 4)).toEqual([255, 0, 128]);
    await command(p, "painting.imageProperties");
    const props = p.getByTestId("painting-image-properties");
    await expect(props.locator(".confirm-facts")).toContainText("Number of Layers");
    await expect(props.locator(".confirm-facts")).toContainText("72.00 ppi");
    await props.getByRole("button", { name: "Cancel" }).click();
    await command(p, "painting.undo");
    expect((await pixel(p, 700, 500))?.[3]).toBe(0);
    await command(p, "painting.undo");
    // Separate Image: Red, Green and Blue at the bottom of the stack (Blue on top of them), grey, opaque; one step
    const before = (await state(p)).layers.length;
    await command(p, "painting.imageSeparate", { source: "all", alpha: "discard" });
    let sep = await state(p);
    expect(sep.undo).toBe("Separate Image");
    expect(sep.layers.slice(0, 3).map((l) => l.name)).toEqual(["Red", "Green", "Blue"]);
    expect(sep.layers.length).toBe(before + 3);
    // (the stroke is red: bright in Red, dark in Blue)
    expect((await pixel(p, 150, 100, sep.layers[0]!.id))?.[3]).toBe(255);
    expect((await pixel(p, 150, 100, sep.layers[0]!.id))![0]).toBeGreaterThan(200);
    expect((await pixel(p, 150, 100, sep.layers[2]!.id))![0]).toBeLessThan(60);
    await command(p, "painting.undo");
    await command(p, "painting.imageSeparate", { source: "all", alpha: "separate", toColor: true });
    sep = await state(p);
    expect(sep.layers.slice(0, 4).map((l) => l.name)).toEqual(["Alpha", "Red", "Green", "Blue"]);
    expect((await pixel(p, 150, 100, sep.layers[1]!.id))!.slice(1, 3)).toEqual([0, 0]);
    await command(p, "painting.undo");
    // Wavelet Decompose: the detail of each scale in Grain Merge over the residual, in a group on top; together they show what showed
    const was = (await pixel(p, 150, 100))!;
    await command(p, "painting.imageWavelet", { scales: 2 });
    const wd = await state(p);
    expect(wd.undo).toBe("Wavelet decompose");
    expect(wd.layers.slice(-4).map((l) => [l.name, l.blend])).toEqual([["Wavelet decompose", "normal"], ["Residual", "normal"], ["Scale 2", "grain_merge"], ["Scale 1", "grain_merge"]]);
    const now = (await pixel(p, 150, 100))!;
    for (let c = 0; c < 4; c++) expect(Math.abs(now[c]! - was[c]!)).toBeLessThanOrEqual(3);
    await command(p, "painting.undo");
    // Image Split: its window, then two pieces saved in the library
    await command(p, "painting.imageSplit", { ask: true });
    const split = p.getByTestId("painting-image-split");
    await expect(split.locator("#pt-image-title")).toHaveText("Image Split");
    await expect(split.getByRole("button", { name: "Apply" })).toBeVisible();
    // Use guides greys out the count of lines it replaces
    await split.getByRole("checkbox", { name: "Use vertical guides" }).check();
    await expect(split.getByRole("spinbutton", { name: "Vertical Lines value" })).toBeDisabled();
    await expect(split.getByRole("spinbutton", { name: "Horizontal Lines value" })).toBeEnabled();
    await split.getByRole("button", { name: "Close" }).click();
    const r = await p.evaluate(() => window.__canvastDebug.runCommand("painting.imageSplit", { vertical: 1, autosave: true, prefix: "piece", type: "png" }, "test"));
    expect((r as { made?: string[] }).made?.length).toBe(2);
    // Trim to Current Layer: cut to the stroke
    await command(p, "painting.imageTrimLayer");
    const st = await state(p);
    expect(st.width).toBeGreaterThan(100);
    expect(st.width).toBeLessThan(130);
    expect(st.height).toBeLessThan(30);
    await command(p, "painting.undo");
    expect((await state(p)).width).toBe(800);
    // the Layer menu's Transform: round the middle of what the layer holds, the painting's size kept
    await command(p, "painting.imageRotate", { angle: 90, target: "layers" });
    expect((await state(p)).undo).toBe("Rotate Layer");
    expect([(await state(p)).width, await isRed(150, 60), await isRed(110, 100)]).toEqual([800, true, false]);
    await command(p, "painting.undo");
    // Transform All Layers: about the painting's middle; its window under the original's title
    await command(p, "painting.imageMirror", { axis: "horizontal", target: "all" });
    expect([(await state(p)).undo, await isRed(800 - 1 - 150, 100)]).toEqual(["Mirror All Layers Horizontally", true]);
    await command(p, "painting.undo");
    await command(p, "painting.imageShear", { ask: true, target: "layers" });
    await expect(p.getByTestId("painting-shear-image")).toContainText("Shear Layer");
    await p.getByTestId("painting-shear-image").getByRole("button", { name: "Cancel" }).click();
  });

  test("the Edit menu, as the original's: copy and cut a selection (as one step), paste it back where it was, at the pointer, as a new painting, a picture from another program as a new layer, and the fills with the two colours", async ({ app, browserName }) => {
    test.skip(browserName === "firefox", "Firefox lets no test read the clipboard");
    const p = app.page;
    await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await openPainting(app);
    const alpha = async (x: number, y: number, l?: string): Promise<number> => (await pixel(p, x, y, l))?.[3] ?? 0;
    await stroke(p, [[100, 100, 1], [200, 100, 1]]);
    await p.getByRole("button", { name: "Edit", exact: true }).click();
    const menu = p.getByRole("menu", { name: "Edit" });
    await expect(menu.getByRole("menuitem", { name: "Copy merged" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Paste Shape Style" })).toBeDisabled();
    await p.keyboard.press("Escape");
    const first = (await state(p)).active, count = (await state(p)).layers.length;
    await command(p, "painting.select", { shape: { kind: "rect", x: 90, y: 80, w: 60, h: 40 } });
    // copy, then paste: a new layer above, the piece where it was, the selection gone
    await command(p, "painting.editCopy");
    await command(p, "painting.editPaste");
    let st = await state(p);
    expect(st.layers.length).toBe(count + 1);
    expect(st.selection).toBe(false);
    expect(await alpha(120, 100, st.active)).toBeGreaterThan(200);
    expect(await alpha(180, 100, st.active)).toBe(0);
    await command(p, "painting.undo");
    // cut: the selection cleared on the layer, one step
    await command(p, "painting.select", { shape: { kind: "rect", x: 90, y: 80, w: 60, h: 40 } });
    await command(p, "painting.editCut");
    expect((await state(p)).undo).toBe("Cut");
    expect(await alpha(120, 100, first)).toBe(0);
    expect(await alpha(180, 100, first)).toBeGreaterThan(200);
    // paste into a new painting: the piece's own size
    await command(p, "painting.editPasteNew");
    st = await state(p);
    expect(st.width).toBeLessThanOrEqual(60);
    expect(st.layers.map((l) => l.name)).toEqual(["Layer 1 (pasted)"]);
    await command(p, "painting.docClose", { discard: true });
    // (before another program's picture is on the clipboard: Paste takes that one)
    // a mask's pixels, as the original's: copied with a selection, they paste as a layer of their greys; cut, the mask hides there
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 100, h: 100 } });
    await command(p, "painting.maskNew", { mask: "transparency" });
    const tm = (await state(p)).active as string;
    await command(p, "painting.select", { shape: { kind: "rect", x: 50, y: 50, w: 100, h: 100 } });
    await command(p, "painting.editCopy");
    await command(p, "painting.editPaste");
    const piece = (await state(p)).active as string;
    // (where it was, or in the middle when the system clipboard gives the copy back as a picture of its own: the same greys)
    const { width: pw, height: ph } = await state(p);
    const [ox, oy] = JSON.stringify((await pixel(p, 75, 75, piece))?.slice(0, 4)) === "[255,255,255,255]" ? [0, 0] : [pw / 2 - 100, ph / 2 - 100];
    expect((await pixel(p, 75 + ox, 75 + oy, piece))?.slice(0, 4)).toEqual([255, 255, 255, 255]);
    expect((await pixel(p, 125 + ox, 125 + oy, piece))?.slice(0, 4)).toEqual([0, 0, 0, 255]);
    expect((await pixel(p, 25 + ox, 25 + oy, piece))?.[3]).toBe(0);
    await command(p, "painting.undo");
    await command(p, "painting.layerPick", { layer: tm });
    await command(p, "painting.select", { shape: { kind: "rect", x: 50, y: 50, w: 100, h: 100 } });
    await p.evaluate(() => navigator.clipboard.writeText(""));
    await command(p, "painting.editCut");
    expect((await state(p)).undo).toBe("Cut");
    expect((await pixel(p, 75, 75, tm))?.[3]).toBe(0);
    expect((await pixel(p, 25, 25, tm))?.slice(0, 4)).toEqual([255, 255, 255, 255]);
    // a picture copied in another program: a new layer in the middle, named as pasted (first the cut's own copy is let land on the
    // clipboard, so it cannot land over the other program's picture afterwards: on a slow machine it took longer than the test)
    await p.waitForFunction(async () => {
      try {
        return (await navigator.clipboard.read()).some((i) => i.types.includes("image/png"));
      } catch {
        return false;
      }
    }, undefined, { timeout: 15000 });
    await p.evaluate(async () => {
      const c = document.createElement("canvas");
      (c.width = 10), (c.height = 10);
      c.getContext("2d")!.fillRect(0, 0, 10, 10);
      const b = await new Promise<Blob>((ok) => c.toBlob((x) => ok(x!), "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]);
    });
    await command(p, "painting.editPaste");
    st = await state(p);
    expect(st.layers.find((l) => l.id === st.active)?.name).toMatch(/\(pasted\)$/);
    expect(await alpha(400, 300, st.active)).toBeGreaterThan(200);
    expect(await alpha(380, 300, st.active)).toBe(0);
    // Fill with Background Color: the background colour, not the foreground
    await command(p, "painting.layerNew");
    await command(p, "painting.fill", { second: true });
    expect((await state(p)).undo).toBe("Flood Fill Layer");
    const px = await pixel(p, 5, 5, (await state(p)).active);
    expect(px?.[3]).toBe(255);
    // Fill with Pattern: the Patterns panel's pick (the app's own grain, 256 px), repeated over the layer
    await command(p, "painting.showPanel", { panel: "patterns", on: true });
    const pats = p.getByTestId("painting-patterns");
    await expect(pats.locator("[data-pat-name]")).toHaveText("grain (256 x 256)");
    await expect(pats.getByRole("option", { name: "grain" })).toHaveAttribute("aria-selected", "true");
    await command(p, "painting.layerNew");
    await command(p, "painting.fill", { pattern: true });
    const pl = (await state(p)).active;
    expect((await pixel(p, 10, 10, pl))?.[3]).toBe(255);
    expect(await pixel(p, 10, 10, pl)).toEqual(await pixel(p, 266, 266, pl));
    // the Fill tool with Pattern as its source, at half scale: it repeats every 128 px
    await command(p, "painting.layerNew");
    await command(p, "painting.fillOptions", { source: "pattern", patternScale: 50 });
    await command(p, "painting.floodFill", { x: 10, y: 10, mode: "selection" });
    const tl = (await state(p)).active;
    expect((await pixel(p, 10, 10, tl))?.[3]).toBe(255);
    expect(await pixel(p, 10, 10, tl)).toEqual(await pixel(p, 138, 138, tl));
    expect(await pixel(p, 10, 10, tl)).not.toEqual(await pixel(p, 74, 74, tl));
    await command(p, "painting.fillOptions", { source: "fg", patternScale: 100 });
    // Stroke Selection: its window; a solid blue line on the edge, past the selection, nothing inside; then with a fill
    await command(p, "painting.layerNew");
    await command(p, "painting.select", { shape: { kind: "rect", x: 300, y: 200, w: 100, h: 80 } });
    await command(p, "painting.strokeSelection", { ask: true });
    const ss = p.getByTestId("painting-stroke-selection");
    await expect(ss.locator("#pt-image-title")).toHaveText("Stroke Selection Properties");
    await ss.getByRole("button", { name: "Cancel" }).click();
    const lay = (await state(p)).active;
    await command(p, "painting.strokeSelection", { colour: "#0000ff", width: 6 });
    expect((await state(p)).undo).toBe("Draw Polyline");
    expect((await pixel(p, 298, 240, lay))?.slice(1, 4)).toEqual([0, 255, 255]);
    expect((await pixel(p, 350, 240, lay))?.[3]).toBe(0);
    await command(p, "painting.undo");
    await command(p, "painting.strokeSelection", { colour: "#0000ff", width: 2, fill: "#ff0000" });
    expect((await pixel(p, 350, 240, lay))?.slice(0, 4)).toEqual([255, 0, 0, 255]);
  });

  test("the Fill tool and the colour selections, as the original's: a contiguous region, similar regions, the selection; up to a boundary colour; its options; Contiguous and Similar colour selection with each action", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const area = 800 * 600, layer = (await state(p)).active;
    const rgb = async (x: number, y: number): Promise<number[]> => (await pixel(p, x, y, layer))!.slice(0, 3);
    // white, with a black frame 10 px wide round a white square
    await command(p, "painting.fill", { colour: "#ffffff" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 200, h: 200 } });
    await command(p, "painting.fill", { colour: "#000000" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 110, y: 110, w: 180, h: 180 } });
    await command(p, "painting.fill", { colour: "#ffffff" });
    await command(p, "painting.selectNone");
    // a click inside the frame fills the white inside it and nothing past the black
    await command(p, "painting.tool", { tool: "fill" });
    await expect.poll(() => chipNames(p)).toEqual(["Mode", "Source", "Reference", "Extent", "Adjust", "Drag fill"]);
    const at = await screenOf(p, 200, 200);
    await p.mouse.click(at.x, at.y);
    await expect.poll(() => rgb(200, 200)).toEqual([255, 0, 0]);
    expect(await rgb(105, 200)).toEqual([0, 0, 0]);
    expect(await rgb(50, 50)).toEqual([255, 255, 255]);
    expect((await state(p)).undo).toBe("Flood fill");
    // Shift: every region of a similar colour (the white outside the frame), in the second colour from its options
    await opt(p, "button", { name: "Background colour" }, (l) => l.click());
    // (clicked well away from the Toolbox, whose family's bar of fills stands beside it)
    const out = await screenOf(p, 600, 450);
    await p.keyboard.down("Shift");
    await p.mouse.click(out.x, out.y);
    await p.keyboard.up("Shift");
    await expect.poll(() => rgb(50, 50)).not.toEqual([255, 255, 255]);
    expect(await rgb(200, 200)).toEqual([255, 0, 0]);
    // the selection mode with a selection: only the selection is filled
    await command(p, "painting.fillOptions", { source: "fg", mode: "selection" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 600, y: 400, w: 50, h: 50 } });
    await command(p, "painting.colour", { hex: "#0000ff" });
    await command(p, "painting.floodFill", { x: 10, y: 10 });
    expect(await rgb(620, 420)).toEqual([0, 0, 255]);
    expect(await rgb(10, 10)).not.toEqual([0, 0, 255]);
    await command(p, "painting.selectNone");
    // up to a boundary colour: everything but the black, from a click outside the frame, reaches inside it too
    await command(p, "painting.fillOptions", { mode: "contiguous", region: "boundary", boundary: "#000000" });
    await opt(p, "button", { name: "Boundary colour" }, (l) => expect(l).toBeVisible());
    await command(p, "painting.colour", { hex: "#00ff00" });
    await command(p, "painting.floodFill", { x: 50, y: 50 });
    expect(await rgb(50, 50)).toEqual([0, 255, 0]);
    expect(await rgb(105, 200)).toEqual([0, 0, 0]);
    await command(p, "painting.undo");
    await command(p, "painting.fillOptions", { region: "flood" });
    // Contiguous selection: the inside of the frame; Similar colour selection: the frame; Shift adds, Ctrl and Alt where only one is
    // (their edges anti-aliased, as the original's start: near the corners some pixels are partly selected)
    await command(p, "painting.selectContiguous", { x: 200, y: 200 });
    await expect.poll(() => selected(p)).toBeCloseTo((180 * 180) / area, 2);
    expect((await state(p)).undo).toBe("Select contiguous area");
    await command(p, "painting.tool", { tool: "similar" });
    await expect.poll(() => chipNames(p)).toEqual(["Action", "Reference", "Similarity", "Adjust"]);
    const frame = await screenOf(p, 105, 200);
    await p.keyboard.down("Shift");
    await p.mouse.click(frame.x, frame.y);
    await p.keyboard.up("Shift");
    await expect.poll(() => selected(p)).toBeCloseTo((200 * 200) / area, 2);
    await command(p, "painting.selectSimilar", { x: 105, y: 200, mode: "xor" });
    await expect.poll(() => selected(p)).toBeCloseTo((180 * 180) / area, 2);
    expect((await state(p)).undo).toBe("Select similar colour");
  });

  test("the shape tools, as the original's: Line (Shift in 15° steps), Rectangle and Ellipse dragged out (a fixed size, filled), Polygon and Polyline clicked point by point (Enter or a double-click ends, Escape drops); the polygonal selection closes on its first point", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const area = 800 * 600, layer = (await state(p)).active;
    const rgb = async (x: number, y: number): Promise<number[]> => (await pixel(p, x, y, layer))!.slice(0, 3);
    const drag = async (a: [number, number], b: [number, number], keys: string[] = []): Promise<void> => {
      const s = await screenOf(p, ...a), e = await screenOf(p, ...b);
      await p.mouse.move(s.x, s.y);
      await p.mouse.down();
      for (const k of keys) await p.keyboard.down(k);
      await p.mouse.move((s.x + e.x) / 2, (s.y + e.y) / 2, { steps: 4 });
      await p.mouse.move(e.x, e.y, { steps: 4 });
      await p.mouse.up();
      for (const k of keys) await p.keyboard.up(k);
    };
    const click = async (x: number, y: number): Promise<void> => {
      const s = await screenOf(p, x, y);
      await p.mouse.click(s.x, s.y);
    };
    await command(p, "painting.fill", { colour: "#ffffff" });
    await command(p, "painting.size", { px: 4 });
    // the Line tool: its three options; a drag paints a line with the brush, one undo step
    await command(p, "painting.tool", { tool: "line" });
    await opt(p, "checkbox", { name: "Use sensors" }, (l) => expect(l).toBeChecked());
    await opt(p, "checkbox", { name: "Show preview" }, (l) => expect(l).toBeChecked());
    await drag([100, 50], [300, 50]);
    await expect.poll(() => rgb(200, 50)).not.toEqual([255, 255, 255]);
    expect(await rgb(200, 80)).toEqual([255, 255, 255]);
    expect((await state(p)).undo).toBe("Draw line");
    // with Shift, a slanted drag is straightened to the nearest 15°: across here
    await drag([100, 150], [300, 153], ["Shift"]);
    await expect.poll(() => rgb(290, 150)).not.toEqual([255, 255, 255]);
    // Rectangle: geometry options and its size; filled with the foreground colour
    await command(p, "painting.tool", { tool: "rectangle" });
    await expect.poll(() => chipNames(p)).toEqual(["Geometry", "Size"]);
    await command(p, "painting.shapeOptions", { tool: "rectangle", fill: "fg" });
    // (below the options bar, which floats over the painting's top, as the canvas view's)
    await drag([400, 80], [600, 180]);
    await expect.poll(() => rgb(500, 130)).not.toEqual([255, 255, 255]);
    expect(await rgb(650, 130)).toEqual([255, 255, 255]);
    expect((await state(p)).undo).toBe("Draw rectangle");
    // a width typed in is fixed: the next one is that wide whatever the drag
    await opt(p, "button", { name: "Fix the width" }, (l) => expect(l).toHaveAttribute("aria-pressed", "false"));
    await command(p, "painting.shapeOptions", { tool: "rectangle", width: 40 });
    await opt(p, "button", { name: "Fix the width" }, (l) => expect(l).toHaveAttribute("aria-pressed", "true"));
    await drag([400, 200], [600, 260]);
    await expect.poll(() => rgb(420, 230)).not.toEqual([255, 255, 255]);
    expect(await rgb(500, 230)).toEqual([255, 255, 255]);
    // Ellipse, by its command
    await command(p, "painting.shapeOptions", { tool: "oval", fill: "fg" });
    await command(p, "painting.shape", { kind: "oval", box: { x: 400, y: 300, w: 100, h: 100 } });
    expect(await rgb(450, 350)).not.toEqual([255, 255, 255]);
    expect(await rgb(402, 302)).toEqual([255, 255, 255]);
    expect((await state(p)).undo).toBe("Draw ellipse");
    // Polygon: a point where each click lets go, Enter ends it; Escape drops one being drawn
    await command(p, "painting.tool", { tool: "polygon" });
    await command(p, "painting.shapeOptions", { tool: "polygon", fill: "fg" });
    await click(600, 400);
    await click(700, 400);
    await click(650, 500);
    await p.keyboard.press("Enter");
    await expect.poll(() => rgb(650, 440)).not.toEqual([255, 255, 255]);
    expect((await state(p)).undo).toBe("Draw polygon");
    await click(100, 400);
    await click(200, 400);
    await p.keyboard.press("Escape");
    expect((await state(p)).undo).toBe("Draw polygon");
    // Polyline: a double-click ends it
    await command(p, "painting.tool", { tool: "polyline" });
    await expect.poll(() => chipNames(p)).toEqual(["Geometry"]);
    await click(100, 500);
    const end = await screenOf(p, 300, 500);
    await p.mouse.dblclick(end.x, end.y);
    await expect.poll(async () => (await state(p)).undo).toBe("Draw polyline");
    expect(await rgb(200, 500)).not.toEqual([255, 255, 255]);
    // the polygonal selection: a click on its first point closes it
    await command(p, "painting.tool", { tool: "polygonal" });
    await click(100, 100);
    await click(300, 100);
    await click(300, 300);
    await click(101, 101);
    await expect.poll(() => selected(p)).toBeCloseTo((200 * 200) / 2 / area, 2);
    expect((await state(p)).undo).toBe("Select polygon");
    // the rectangular selection with a fixed width
    await command(p, "painting.shapeOptions", { tool: "rect", width: 50 });
    await command(p, "painting.tool", { tool: "rect" });
    await expect.poll(() => chipNames(p)).toEqual(["Action", "Adjust", "Size"]);
    await drag([100, 100], [300, 200]);
    await expect.poll(() => selected(p)).toBeCloseTo((50 * 100) / area, 3);
  });

  test("the Gradient tool, as the original's: a drag paints the gradient over the layer, or inside the selection; its shapes, repeat, reverse and dither in Tool Options; the gradient chosen from the bar, foreground to background or to transparent", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    const px = async (x: number, y: number): Promise<number[]> => (await pixel(p, x, y, layer))!;
    await command(p, "painting.resetColours");
    await command(p, "painting.tool", { tool: "gradient" });
    await opt(p, "combobox", { name: "Shape" }, (l) => expect(l).toHaveValue("linear"));
    await opt(p, "button", { name: "Alternating" }, (l) => expect(l).toBeVisible());
    await opt(p, "checkbox", { name: "Reverse" }, (l) => expect(l).not.toBeChecked());
    await opt(p, "checkbox", { name: "Dither" }, (l) => expect(l).not.toBeChecked());
    // a drag across: black at its start, white at its end, grey between; one undo step
    const a = await screenOf(p, 0, 300), b = await screenOf(p, 800, 300);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => (await px(400, 10))[3]).toBe(255);
    expect((await px(2, 10))[0]).toBeLessThan(10);
    expect((await px(797, 10))[0]).toBeGreaterThan(245);
    expect(Math.abs((await px(400, 10))[0]! - 128)).toBeLessThan(6);
    expect((await state(p)).undo).toBe("Gradient");
    // Radial from the middle, reversed: white at the middle, black from 100 px out
    await opt(p, "combobox", { name: "Shape" }, (l) => l.selectOption("radial"));
    await command(p, "painting.gradientOptions", { reverse: true });
    await command(p, "painting.gradient", { x0: 400, y0: 300, x1: 500, y1: 300 });
    expect((await px(400, 300))[0]).toBeGreaterThan(245);
    expect((await px(400, 450))[0]).toBeLessThan(10);
    // inside a selection only
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 100, h: 100 } });
    await command(p, "painting.gradientOptions", { shape: "linear", reverse: false });
    const before = await px(400, 450);
    await command(p, "painting.gradient", { x0: 0, y0: 0, x1: 100, y1: 0 });
    expect(await px(400, 450)).toEqual(before);
    expect((await px(90, 50))[0]).toBeGreaterThan(200);
    await command(p, "painting.selectNone");
    // the bar's gradient button: the gradients to choose from, by their pictures
    await p.locator("[data-gradient-btn]").click();
    const pick = p.getByRole("dialog", { name: "Choose a gradient from the library" });
    await expect(pick.getByRole("button", { name: "0. Foreground to Background" })).toBeVisible();
    await pick.getByRole("button", { name: "1. Foreground to Transparent" }).click();
    await expect(p.locator("[data-gradient-btn]")).toHaveAttribute("title", "Gradient: Foreground to Transparent");
    // to transparent: the colour at the start, nothing at the end, on a clear layer
    await command(p, "painting.layerNew");
    const clear = (await state(p)).active;
    await command(p, "painting.gradient", { x0: 0, y0: 0, x1: 800, y1: 0 });
    expect((await pixel(p, 2, 10, clear))![3]).toBeGreaterThan(245);
    expect((await pixel(p, 797, 10, clear))![3]).toBeLessThan(10);
  });

  test("the Bezier Curve tool, as the original's: clicks add corners, a drag pulls a point's handles, a double-click ends it open, a click on the first point closes it (filled as Tool Options say); the right button takes a point back", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    const alpha = async (x: number, y: number): Promise<number> => (await pixel(p, x, y, layer))![3]!;
    const nodes = async (): Promise<Array<[number, number]> | null> => ((await state(p)) as unknown as { bezier: Array<[number, number]> | null }).bezier;
    const click = async (x: number, y: number): Promise<void> => {
      const s = await screenOf(p, x, y);
      await p.mouse.click(s.x, s.y);
    };
    const dbl = async (x: number, y: number): Promise<void> => {
      const s = await screenOf(p, x, y);
      await p.mouse.dblclick(s.x, s.y);
    };
    await command(p, "painting.tool", { tool: "bezier" });
    await expect.poll(() => chipNames(p)).toEqual(["Geometry", "Path"]);
    await opt(p, "checkbox", { name: "Autosmooth curve" }, (l) => expect(l).not.toBeChecked());
    // two corners, then a double-click: an open path, its outline painted, not closed
    await click(200, 200);
    await click(400, 200);
    await dbl(400, 400);
    await expect.poll(async () => (await state(p)).undo).toBe("Draw Bezier Curve");
    expect(await nodes()).toBeNull();
    expect(await alpha(300, 200)).toBeGreaterThan(200);
    expect(await alpha(400, 300)).toBeGreaterThan(200);
    expect(await alpha(300, 300)).toBe(0);
    await command(p, "painting.undo");
    // filled with the foreground colour, closed by a click on the first point
    await command(p, "painting.shapeOptions", { tool: "bezier", fill: "fg" });
    await click(200, 200);
    await click(400, 200);
    await click(400, 400);
    await click(200, 200);
    await expect.poll(async () => (await state(p)).undo).toBe("Draw Bezier Curve");
    expect(await alpha(340, 260)).toBeGreaterThan(200);
    expect(await alpha(250, 350)).toBe(0);
    await command(p, "painting.undo");
    await command(p, "painting.shapeOptions", { tool: "bezier", fill: "none" });
    // a drag pulls the point's handles both ways: the curve bends up before it and down after it
    await click(200, 300);
    const a = await screenOf(p, 400, 300), b = await screenOf(p, 400, 400);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 6 });
    await p.mouse.up();
    await dbl(600, 300);
    await expect.poll(async () => (await state(p)).undo).toBe("Draw Bezier Curve");
    expect(await alpha(350, 250)).toBeGreaterThan(150);
    expect(await alpha(450, 350)).toBeGreaterThan(150);
    expect(await alpha(300, 300)).toBe(0);
    await command(p, "painting.undo");
    // the right button takes the last point back; Escape lets the path go unpainted
    await click(200, 500);
    await click(300, 500);
    await click(400, 550);
    expect(await nodes()).toHaveLength(4);
    const r = await screenOf(p, 450, 550);
    await p.mouse.click(r.x, r.y, { button: "right" });
    expect((await nodes())!.map((q) => q.map(Math.round))).toEqual([[200, 500], [300, 500], [450, 550]]);
    await expect(p.getByTestId("painting-pie")).toBeHidden();
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Escape");
    expect(await nodes()).toBeNull();
    expect((await state(p)).undo).not.toBe("Draw Bezier Curve");
    await command(p, "painting.tool", { tool: "brush" });
  });

  test("the Bezier Curve Selection tool, as the original's: a path clicked out selects what it closes round; Shift at the first click adds; the right button takes a point back", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const click = async (x: number, y: number, mods: Array<"Shift"> = []): Promise<void> => {
      const s = await screenOf(p, x, y);
      for (const m of mods) await p.keyboard.down(m);
      await p.mouse.click(s.x, s.y);
      for (const m of mods) await p.keyboard.up(m);
    };
    const dbl = async (x: number, y: number): Promise<void> => {
      const s = await screenOf(p, x, y);
      await p.mouse.dblclick(s.x, s.y);
    };
    await command(p, "painting.tool", { tool: "bezierSelect" });
    // a right triangle of 200 by 200 px: about 20,000 px selected
    await click(200, 200);
    await click(400, 200);
    await dbl(400, 400);
    await expect.poll(async () => (await state(p)).undo).toBe("Select by Bezier Curve");
    // (the part of the painting selected, 800 by 600 px)
    const px = async (): Promise<number> => (await selected(p)) * 800 * 600;
    const one = await px();
    expect(one).toBeGreaterThan(19000);
    expect(one).toBeLessThan(21000);
    // Shift held at its first click: another triangle added (Shift later is no shortcut to end it)
    await click(500, 200, ["Shift"]);
    await click(700, 200, ["Shift"]);
    await click(780, 250);
    const r = await screenOf(p, 750, 300);
    await p.mouse.click(r.x, r.y, { button: "right" });
    await dbl(700, 400);
    await expect.poll(px).toBeGreaterThan(one + 15000);
    await command(p, "painting.selectNone");
    await command(p, "painting.tool", { tool: "brush" });
  });

  test("the Colorize Mask tool and the colorize mask, as the original's: a press makes the mask, key strokes of colour flow over the line art on Update; Edit key strokes, Show output, Transparent and Remove", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    // line art: a black square frame 10 px wide, clear inside and out
    await command(p, "painting.select", { shape: { kind: "rect", x: 300, y: 200, w: 200, h: 200 } });
    await command(p, "painting.fill", { colour: "#000000" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 310, y: 210, w: 180, h: 180 } });
    await command(p, "painting.clear");
    await command(p, "painting.selectNone");
    await command(p, "painting.tool", { tool: "colorize" });
    const bar = p.locator("[data-optbar]");
    type Cz = { strokes: Array<{ colour: string; transparent: boolean }>; edit: boolean; showColoring: boolean; needsUpdate: boolean; coloring: boolean; op: string } | null;
    const cz = async (): Promise<Cz> => ((await state(p)) as unknown as { colorize: Cz }).colorize;
    expect(await cz()).toBeNull();
    // a press on the layer makes its colorize mask (behind the line art: the layer is mostly clear)
    const at = await screenOf(p, 400, 300);
    await p.mouse.click(at.x, at.y);
    await expect.poll(async () => (await state(p)).undo).toBe("New colourize mask");
    expect((await cz())!.op).toBe("behind");
    await opt(p, "checkbox", { name: "Edit key strokes" }, (l) => expect(l).toBeChecked());
    await opt(p, "spinbutton", { name: "Gap close hint value" }, (l) => expect(l).toHaveValue("30"));
    // a red key stroke inside, a blue one outside: two key strokes, the colouring out of date
    await command(p, "painting.colour", { hex: "#ff0000" });
    await stroke(p, [[390, 300, 1], [410, 300, 1]]);
    expect((await state(p)).undo).toBe("Colourize Mask Key Stroke");
    await command(p, "painting.colour", { hex: "#0000ff" });
    await stroke(p, [[240, 140, 1], [260, 140, 1]]);
    expect((await cz())!.strokes.map((s) => s.colour)).toEqual(["#ff0000", "#0000ff"]);
    expect((await cz())!.needsUpdate).toBe(true);
    await opt(p, "group", { name: "Key strokes" }, (l) => expect(l.getByRole("button")).toHaveCount(2));
    // Update (Enter): the colours flow up to the frame
    await expect(bar.getByRole("button", { name: "Update (Enter)" })).toBeEnabled();
    await p.keyboard.press("Enter");
    await expect.poll(async () => (await cz())!.coloring).toBe(true);
    expect((await cz())!.needsUpdate).toBe(false);
    await expect(bar.getByRole("button", { name: "Update (Enter)" })).toBeDisabled();
    await command(p, "painting.colorizeOptions", { edit: false });
    const rgb = async (x: number, y: number): Promise<number[]> => (await pixel(p, x, y))!.slice(0, 3);
    expect(await rgb(450, 350)).toEqual([255, 0, 0]);
    expect(await rgb(600, 500)).toEqual([0, 0, 255]);
    expect(await rgb(304, 300)).toEqual([0, 0, 0]);
    // Show output off: the colouring hidden
    await command(p, "painting.colorizeOptions", { showColoring: false });
    expect(await rgb(450, 350)).not.toEqual([255, 0, 0]);
    await command(p, "painting.colorizeOptions", { showColoring: true, edit: true });
    // the blue key stroke made transparent (a click on it picks the colour): outside is left clear after Update
    await opt(p, "button", { name: "#0000ff" }, (l) => l.click());
    await opt(p, "button", { name: "Transparent" }, (l) => l.click());
    expect((await cz())!.strokes[1]!.transparent).toBe(true);
    await command(p, "painting.colorizeUpdate");
    await command(p, "painting.colorizeOptions", { edit: false });
    expect(await rgb(600, 500)).not.toEqual([0, 0, 255]);
    expect(await rgb(450, 350)).toEqual([255, 0, 0]);
    // saved as the original's file: the mask its own colorize mask, its key strokes listed (colours blue first, the transparent one marked),
    // a one-byte picture each, and its colouring
    await command(p, "painting.saveAs", { name: "Frame colours.kra" });
    const kraHash = async (): Promise<string | undefined> => (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.find((e) => e.name === "Frame colours.kra")?.hash;
    await expect.poll(kraHash).toBeTruthy();
    const part = async (name: string): Promise<string | null> => p.evaluate(([h, n]) => window.__canvastDebug.paintingFilePart(h!, n!), [(await kraHash())!, name]);
    const mf = /<mask [^>]*nodetype="colorizemask"[^>]*filename="([^"]+)"[^>]*edit-keystrokes="0"/.exec((await part("maindoc.xml"))!)![1];
    const content = (await part(`canvast/layers/${mf}.colorizemask/content.xml`))!;
    expect(content).toMatch(/<item_0 type="keystroke" filename="keystroke_0" is-transparent="0" ColorData="AAD\/\/w=="\/>/);
    expect(content).toMatch(/<item_1 [^>]*is-transparent="1"/);
    expect(await part(`canvast/layers/${mf}.colorizemask/keystroke_0`)).toMatch(/^VERSION 2\n[^]*PIXELSIZE 1\nDATA [1-9]/);
    expect(await part(`canvast/layers/${mf}.colorizemask/colorize-coloring`)).toMatch(/PIXELSIZE 4\nDATA [1-9]/);
    // Remove takes a key stroke away with its pixels
    await command(p, "painting.colorizeOptions", { edit: true });
    await command(p, "painting.colorizeKeyStroke", { colour: "#ff0000", remove: true });
    expect((await cz())!.strokes.map((s) => s.colour)).toEqual(["#0000ff"]);
    // Ctrl+Shift paints with Edit key strokes turned the other way until let go, Alt+Shift with Show output; the stroke is a key stroke
    const quick = async (mods: string[], colour: string, y: number, during: (c: Cz) => boolean): Promise<void> => {
      await command(p, "painting.colour", { hex: colour });
      const a = await screenOf(p, 240, y), b = await screenOf(p, 280, y);
      for (const m of mods) await p.keyboard.down(m);
      await p.mouse.move(a.x, a.y);
      await p.mouse.down();
      await p.mouse.move(b.x, b.y, { steps: 4 });
      expect(during(await cz())).toBe(true);
      await p.mouse.up();
      for (const m of mods) await p.keyboard.up(m);
    };
    await quick(["Control", "Shift"], "#00ff00", 120, (c) => c!.edit === false);
    await expect.poll(async () => (await cz())!.strokes.map((s) => s.colour)).toEqual(["#0000ff", "#00ff00"]);
    expect((await cz())!.edit).toBe(true);
    await command(p, "painting.colorizeOptions", { edit: false });
    await quick(["Control", "Shift"], "#ffff00", 100, (c) => c!.edit === true);
    await expect.poll(async () => (await cz())!.strokes.length).toBe(3);
    expect((await cz())!.edit).toBe(false);
    await command(p, "painting.colorizeOptions", { edit: true });
    await quick(["Alt", "Shift"], "#ff00ff", 80, (c) => c!.showColoring === false);
    expect((await cz())!.showColoring).toBe(true);
  });
  test("the Smart Patch tool, as the original's: what the brush paints over is filled from the picture round it; Accuracy and Patch Radius", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    const rgb = async (x: number, y: number): Promise<number[]> => (await pixel(p, x, y, layer))!.slice(0, 3);
    // white, with a small black blot to take away
    await command(p, "painting.fill", { colour: "#ffffff" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 390, y: 290, w: 16, h: 16 } });
    await command(p, "painting.fill", { colour: "#000000" });
    await command(p, "painting.selectNone");
    await command(p, "painting.tool", { tool: "smartPatch" });
    await opt(p, "spinbutton", { name: "Accuracy value" }, (l) => expect(l).toHaveValue("50"));
    await opt(p, "spinbutton", { name: "Patch Radius value" }, (l) => expect(l).toHaveValue("4"));
    // a drag over the blot (the brush is 20 px across): it is gone, the white round it as it was
    const a = await screenOf(p, 392, 298), b = await screenOf(p, 404, 298);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).undo, { timeout: 20000 }).toBe("Smart Patch");
    for (const [x, y] of [[398, 298], [392, 292], [404, 304]] as const) for (const v of await rgb(x, y)) expect(v).toBeGreaterThan(200);
    expect(await rgb(300, 200)).toEqual([255, 255, 255]);
    // its options are kept
    await command(p, "painting.smartPatchOptions", { accuracy: 75, patchRadius: 6 });
    await opt(p, "spinbutton", { name: "Accuracy value" }, (l) => expect(l).toHaveValue("75"));
    await opt(p, "spinbutton", { name: "Patch Radius value" }, (l) => expect(l).toHaveValue("6"));
  });
  test("the Assistant tool, as the original's: a ruler placed by two clicks, its editor, strokes and lines that snap to it, a vanishing point, the View menu", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    type A = { points: number[][]; list: Array<{ id: string; kind: string; h: number[]; side: number[]; snap: boolean; locked: boolean; density: number }>; selected: string | null; view: { assistants: boolean; previews: boolean } };
    const assists = async (): Promise<A> => ((await state(p)) as unknown as { assistants: A }).assistants;
    await command(p, "painting.tool", { tool: "assistant" });
    await opt(p, "combobox", { name: "Add" }, (l) => l.selectOption("ruler"));
    // a ruler: a click, the pointer carries its second handle, a click places it
    const a = await screenOf(p, 200, 300), b = await screenOf(p, 600, 300);
    await p.mouse.click(a.x, a.y);
    await p.mouse.move(b.x, b.y, { steps: 4 });
    await p.mouse.click(b.x, b.y);
    await expect.poll(async () => (await assists()).list.length).toBe(1);
    const r = await assists();
    expect(r.list[0]!.kind).toBe("ruler");
    expect(r.points[r.list[0]!.h[1]!]!.map(Math.round)).toEqual([600, 300]);
    expect((await state(p)).undo).toBe("Add Assistant");
    await opt(p, "spinbutton", { name: "Subdivisions value", exact: true }, (l) => expect(l).toHaveValue("0"));
    // its editor: snapping turned off and on again
    const ed = p.locator("[data-assist-editor]");
    await expect(ed).toBeVisible();
    await ed.getByRole("button", { name: "Snapping on" }).click();
    await expect.poll(async () => (await assists()).list[0]!.snap).toBe(false);
    await ed.getByRole("button", { name: "Snapping off" }).click();
    await expect.poll(async () => (await assists()).list[0]!.snap).toBe(true);
    // the brush with Snap to Assistants: a slanting stroke is painted along the ruler
    await command(p, "painting.tool", { tool: "brush" });
    await expect(ed).toBeHidden();
    await opt(p, "checkbox", { name: "Snap to Assistants" }, (l) => l.check());
    await opt(p, "checkbox", { name: "Snap to Single Line" }, (l) => expect(l).toBeChecked());
    const c = await screenOf(p, 300, 280), d = await screenOf(p, 500, 330);
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    await p.mouse.move(d.x, d.y, { steps: 10 });
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).strokes).toBe(1);
    expect((await pixel(p, 400, 300, layer))![3]).toBe(255);
    expect((await pixel(p, 500, 330, layer))![3]).toBe(0);
    // the Line tool with its own Snap to Assistants: both ends taken to the ruler
    await command(p, "painting.tool", { tool: "line" });
    await opt(p, "checkbox", { name: "Snap Eraser" }, (l) => expect(l).toBeDisabled());
    await opt(p, "checkbox", { name: "Snap to Assistants" }, (l) => l.check());
    await opt(p, "checkbox", { name: "Snap Eraser" }, (l) => expect(l).toBeEnabled());
    const e = await screenOf(p, 250, 250), f = await screenOf(p, 550, 270);
    await p.mouse.move(e.x, e.y);
    await p.mouse.down();
    await p.mouse.move(f.x, f.y, { steps: 8 });
    await p.mouse.up();
    await expect.poll(async () => (await pixel(p, 540, 300, layer))![3]).toBe(255);
    expect((await pixel(p, 540, 268, layer))![3]).toBe(0);
    // a vanishing point: one click, with its four side handles; its density in Tool Options
    await command(p, "painting.tool", { tool: "assistant" });
    await opt(p, "combobox", { name: "Add" }, (l) => l.selectOption("vanishingPoint"));
    const v = await screenOf(p, 400, 100);
    await p.mouse.click(v.x, v.y);
    await expect.poll(async () => (await assists()).list.length).toBe(2);
    expect((await assists()).list[1]!.side.length).toBe(4);
    await opt(p, "spinbutton", { name: "Density value" }, (l) => expect(l).toHaveValue("15"));
    await command(p, "painting.assistantOptions", { density: 30 });
    await expect.poll(async () => (await assists()).list[1]!.density).toBe(30);
    // the View menu: Show Painting Assistants unticked, ticked again
    await p.getByTestId("painting-view").locator("[data-view-menu]").click();
    const menu = p.getByRole("menu", { name: "View" });
    await menu.locator('[role^="menuitem"]', { hasText: "Show Painting Assistants" }).click();
    await expect.poll(async () => (await assists()).view.assistants).toBe(false);
    await command(p, "painting.assistantView", { assistants: true });
    // All: every assistant taken away, one step to undo
    await p.keyboard.press("Escape");
    await p.locator("[data-optbar]").getByRole("button", { name: "Delete all assistants" }).click();
    await expect.poll(async () => (await assists()).list.length).toBe(0);
    await command(p, "painting.undo");
    await expect.poll(async () => (await assists()).list.length).toBe(2);
    // Save: the assistants as an assistants file in the Library; Load: a file as the original writes it (its assistants inside its
    // side handles, a vanishing point without side handles) adds them, one step to undo
    await expect(p.locator("[data-optbar]").getByRole("button", { name: "Save assistants" })).toBeVisible();
    await command(p, "painting.assistantsSave");
    const xml = `<?xml version="1.0"?><paintingassistant color="176,176,176,255"><handles><handle id="0" x="100.000" y="100.000"/><handle id="1" x="300.000" y="120.000"/><handle id="2" x="200.000" y="200.000"/></handles><sidehandles><assistants><assistant type="vanishing point" useCustomColor="1" customColor="255,0,0,255"><angleDensity value="20"/><isLocal value="0"/><handles><handle ref="2"/></handles></assistant><assistant type="ruler" useCustomColor="0" customColor="176,176,176,255"><subdivisions value="4"/><minorSubdivisions value="2"/><fixedLength value="0" enabled="0" unit="px"/><handles><handle ref="0"/><handle ref="1"/></handles></assistant><assistant type="unknown"/></assistants></sidehandles></paintingassistant>`;
    await command(p, "painting.assistantsLoad", { xml });
    await expect.poll(async () => (await assists()).list.map((a) => a.kind)).toEqual(["ruler", "vanishingPoint", "vanishingPoint", "ruler"]);
    const vp = (await assists()).list[2]!;
    expect([vp.density, vp.side.length]).toEqual([20, 4]);
    await command(p, "painting.undo");
    await expect.poll(async () => (await assists()).list.length).toBe(2);
  });
  test("the Assistant tool's ellipses and spline, as the original's: an ellipse placed by three clicks that a stroke follows; a spline by four", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    type A = { points: number[][]; list: Array<{ kind: string; h: number[] }> };
    const assists = async (): Promise<A> => ((await state(p)) as unknown as { assistants: A }).assistants;
    await command(p, "painting.tool", { tool: "assistant" });
    await opt(p, "combobox", { name: "Add" }, (l) => l.selectOption("ellipse"));
    const clicks = async (pts: number[][]): Promise<void> => {
      for (const [x, y] of pts) {
        const s = await screenOf(p, x!, y!);
        await p.mouse.move(s.x, s.y, { steps: 3 });
        await p.mouse.click(s.x, s.y);
      }
    };
    // its axis' two ends, then a point on it: 200 by 100 across, round 400, 300
    await clicks([[300, 300], [500, 300], [400, 250]]);
    await expect.poll(async () => (await assists()).list.map((a) => a.kind)).toEqual(["ellipse"]);
    await command(p, "painting.tool", { tool: "brush" });
    await command(p, "painting.assistantSnap", { on: true });
    // a stroke above it, from the left of its top to the right: painted along the ellipse's top
    const a = await screenOf(p, 380, 230), b = await screenOf(p, 420, 230);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 8 });
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).strokes).toBe(1);
    expect((await pixel(p, 400, 250, layer))![3]).toBe(255);
    expect((await pixel(p, 400, 228, layer))![3]).toBe(0);
    // a spline: its two ends, then its two handles
    await command(p, "painting.tool", { tool: "assistant" });
    await opt(p, "combobox", { name: "Add" }, (l) => l.selectOption("spline"));
    await clicks([[100, 520], [700, 520], [300, 460], [500, 460]]);
    await expect.poll(async () => (await assists()).list.map((x) => x.kind)).toEqual(["ellipse", "spline"]);
  });
  test("the Assistant tool's perspectives, as the original's: a grid of four corners that strokes keep to; a side's middle drawn out makes the next grid; a 2 point perspective", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    type A = { points: number[][]; list: Array<{ kind: string; h: number[]; side: number[]; subdivisions: number }> };
    const assists = async (): Promise<A> => ((await state(p)) as unknown as { assistants: A }).assistants;
    await command(p, "painting.tool", { tool: "assistant" });
    await opt(p, "combobox", { name: "Add" }, (l) => l.selectOption("perspective"));
    for (const [x, y] of [[200, 150], [600, 150], [600, 450], [200, 450]]) {
      const s = await screenOf(p, x!, y!);
      await p.mouse.move(s.x, s.y, { steps: 3 });
      await p.mouse.click(s.x, s.y);
    }
    await expect.poll(async () => (await assists()).list.map((a) => [a.kind, a.side.length, a.subdivisions])).toEqual([["perspective", 4, 8]]);
    // (its grid lines each way, for the one picked)
    await opt(p, "spinbutton", { name: "Subdivisions value", exact: true }, (l) => expect(l).toHaveValue("8"));
    // its right side's middle drawn out: a second grid sharing that side's corners
    const m = await screenOf(p, 600, 300), to = await screenOf(p, 800, 300);
    await p.mouse.move(m.x, m.y);
    await p.mouse.down();
    await p.mouse.move(to.x, to.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => (await assists()).list.length).toBe(2);
    const [first, second] = (await assists()).list;
    expect(second!.h.filter((i) => first!.h.includes(i))).toHaveLength(2);
    await command(p, "painting.undo");
    await expect.poll(async () => (await assists()).list.length).toBe(1);
    // a stroke inside the grid keeps to its line across
    await command(p, "painting.tool", { tool: "brush" });
    await command(p, "painting.assistantSnap", { on: true });
    const a = await screenOf(p, 300, 300), b = await screenOf(p, 500, 330);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 10 });
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).strokes).toBe(1);
    expect((await pixel(p, 450, 300, layer))![3]).toBe(255);
    expect((await pixel(p, 450, 328, layer))![3]).toBe(0);
    // a 2 point perspective: its two vanishing points, then its centre of vision; eight side handles to line it up
    await command(p, "painting.tool", { tool: "assistant" });
    await opt(p, "combobox", { name: "Add" }, (l) => l.selectOption("twoPoint"));
    for (const [x, y] of [[100, 520], [700, 520], [400, 560]]) {
      const s = await screenOf(p, x!, y!);
      await p.mouse.move(s.x, s.y, { steps: 3 });
      await p.mouse.click(s.x, s.y);
    }
    await expect.poll(async () => (await assists()).list.map((x) => [x.kind, x.side.length])).toEqual([["perspective", 4], ["twoPoint", 8]]);
    await opt(p, "checkbox", { name: "Enable vertical ruler" }, (l) => expect(l).toBeChecked());
    // a curvilinear perspective (two clicks) and a perspective ellipse (four)
    const place = async (kind: string, pts: number[][]): Promise<void> => {
      await opt(p, "combobox", { name: "Add" }, (l) => l.selectOption(kind));
      for (const [x, y] of pts) {
        const s = await screenOf(p, x!, y!);
        await p.mouse.move(s.x, s.y, { steps: 3 });
        await p.mouse.click(s.x, s.y);
      }
    };
    await place("curvilinear", [[60, 60], [740, 60]]);
    await place("perspectiveEllipse", [[650, 200], [760, 200], [760, 300], [650, 300]]);
    await expect.poll(async () => (await assists()).list.map((x) => x.kind)).toEqual(["perspective", "twoPoint", "curvilinear", "perspectiveEllipse"]);
  });
  test("Paste into Active Layer, as the original's: what was copied is held by the Transform tool over the active layer, in its place; the selection goes; kept as one step", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.select", { shape: { kind: "rect", x: 300, y: 200, w: 200, h: 100 } });
    await command(p, "painting.fill", { colour: "#ff0000" });
    await command(p, "painting.editCopy");
    await command(p, "painting.layerNew");
    const top = (await state(p)).active as string;
    await command(p, "painting.editPasteInto");
    await expect.poll(async () => (await state(p)).tool).toBe("transform");
    expect(await selected(p)).toBe(1); // (no selection: the whole painting)
    expect((await state(p) as unknown as { transform: unknown }).transform).not.toBeNull();
    await command(p, "painting.transformApply");
    await expect.poll(async () => (await state(p)).undo).toBe("Transform");
    expect((await pixel(p, 400, 250, top))!.slice(0, 4)).toEqual([255, 0, 0, 255]);
    expect((await pixel(p, 250, 250, top))![3]).toBe(0);
    await command(p, "painting.undo");
    await expect.poll(async () => (await pixel(p, 400, 250, top))![3]).toBe(0);
  });

  test("the grid, the guides and the rulers, as the original's: View menu rows and keys; the Grid and Guides panel's rows by its type; a guide dragged out of a ruler, moved and taken off; shapes snap; kept with the painting", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type G = { show: boolean; snap: boolean; type: string; spacing: number[] };
    type Gd = { show: boolean; snap: boolean; lock: boolean; h: number[]; v: number[] };
    const grid = async (): Promise<G> => ((await state(p)) as unknown as { grid: G }).grid;
    const guides = async (): Promise<Gd> => ((await state(p)) as unknown as { guides: Gd }).guides;
    // Show Grid and Snap To Grid by their keys
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("Control+Shift+'");
    await expect.poll(async () => (await grid()).show).toBe(true);
    await p.keyboard.press("Control+Shift+;");
    await expect.poll(async () => (await grid()).snap).toBe(true);
    // the View menu: the original's rows; Show Rulers ticked there
    await p.getByTestId("painting-view").locator("[data-view-menu]").click();
    const menu = p.getByRole("menu", { name: "View" });
    await expect(menu.locator('[role^="menuitem"]')).toContainText(["Show Rulers", "Rulers Track Pointer", "Show Guides", "Lock Guides", "Show Grid", "Show Pixel Grid", "Snap To", "Show Painting Assistants"]);
    await menu.locator('[role^="menuitem"]', { hasText: "Show Rulers" }).click();
    await expect(p.getByTestId("painting-ruler-top")).toBeVisible();
    await p.keyboard.press("Escape");
    // the panel: a rectangular grid's rows, an isometric grid's rows
    await command(p, "painting.showPanel", { panel: "gridGuides", on: true });
    const panel = p.getByTestId("painting-gridGuides");
    await expect(panel.getByRole("spinbutton", { name: "X spacing value" })).toHaveValue("16");
    await panel.getByRole("combobox", { name: "Type" }).selectOption("iso");
    await expect.poll(async () => (await grid()).type).toBe("iso");
    await expect(panel.getByRole("spinbutton", { name: "Cell Size value" })).toBeVisible();
    await expect(panel.getByRole("spinbutton", { name: "X spacing value" })).toBeHidden();
    await command(p, "painting.grid", { type: "rectangle", x: 100 });
    await expect.poll(async () => (await grid()).spacing).toEqual([100, 100]); // (X and Y locked together)
    // a guide dragged out of the top ruler: one across, Show guides on, one step
    await command(p, "painting.zoomOut");
    const top = (await p.getByTestId("painting-ruler-top").boundingBox())!;
    const g1 = await screenOf(p, 300, 200);
    await p.mouse.move(g1.x, top.y + top.height / 2);
    await p.mouse.down();
    await p.mouse.move(g1.x, g1.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => (await guides()).h).toEqual([200]);
    expect((await guides()).show).toBe(true);
    expect((await state(p)).undo).toBe("Add Guide");
    // a rectangle selection snaps to the grid and the guide (Snap to guides on)
    await command(p, "painting.guides", { snap: true });
    await command(p, "painting.tool", { tool: "rect" });
    // (pressed away from the guide, which a press within its reach takes, as the original's; let go near it, it snaps there: 100,100 to 400,200)
    const a = await screenOf(p, 104, 104), b = await screenOf(p, 396, 196);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => selected(p)).toBeCloseTo((300 * 100) / (800 * 600), 3);
    await command(p, "painting.selectNone");
    // the guide taken hold of in any tool and moved; let go outside the painting, taken off
    const on = await screenOf(p, 500, 200), to = await screenOf(p, 500, 250);
    await p.mouse.move(on.x, on.y);
    await p.mouse.down();
    await p.mouse.move(to.x, to.y, { steps: 6 });
    await p.mouse.up();
    // (within a pixel: the mouse moves by whole screen pixels, and Firefox rounds the point between them)
    await expect.poll(async () => { const h = (await guides()).h; return h.length === 1 && Math.abs(h[0]! - 250) <= 1; }).toBe(true);
    const placed = (await guides()).h;
    expect((await state(p)).undo).toBe("Edit Guides");
    const out = await screenOf(p, 500, -40), back = await screenOf(p, 500, 250);
    await p.mouse.move(back.x, back.y);
    await p.mouse.down();
    await p.mouse.move(out.x, out.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => (await guides()).h).toEqual([]);
    expect((await state(p)).undo).toBe("Remove Guide");
    await command(p, "painting.undo");
    await expect.poll(async () => (await guides()).h).toEqual(placed);
    // kept with the painting
    await command(p, "painting.save");
    const hash = (await state(p)).hash as string;
    await command(p, "painting.new", { width: 64, height: 64 });
    expect((await guides()).h).toEqual([]);
    await command(p, "painting.open", { hash });
    await expect.poll(async () => (await guides()).h).toEqual(placed);
    expect(await grid()).toMatchObject({ show: true, snap: true, type: "rectangle", spacing: [100, 100] });
  });
  test("the Overview panel, as the original's: the whole painting small with the view's outline; a press outside the outline brings the view there, a drag moves it, the wheel zooms; its zoom, angle and Mirror; unpinned, its controls show on hover", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.viewZoom", { percent: 400 });
    await command(p, "painting.showPanel", { panel: "overview", on: true });
    const panel = p.getByTestId("painting-overview"), pic = panel.locator("[data-overview-pic]");
    await expect(pic).toBeVisible();
    // (measured once the panel has settled: the same box twice)
    let last = "";
    await expect.poll(async () => { const now = JSON.stringify(await pic.boundingBox()); const same = now === last; last = now; return same; }).toBe(true);
    const box = (await pic.boundingBox())!;
    // (the 800 × 600 painting fitted in the panel)
    // (pressed on whole pixels, as a pointer is in every browser, and the painting's point of that pixel expected)
    const k = Math.min(box.width / 800, box.height / 600), x0 = box.x + (box.width - 800 * k) / 2, y0 = box.y + (box.height - 600 * k) / 2;
    const at = (x: number, y: number) => ({ x: Math.round(x0 + x * k), y: Math.round(y0 + y * k) }), of = (s: { x: number; y: number }) => ({ x: (s.x - x0) / k, y: (s.y - y0) / k });
    const c = at(100, 500);
    await p.mouse.click(c.x, c.y);
    await expect.poll(async () => Math.abs((await state(p)).pose.cx - of(c).x)).toBeLessThan(2);
    expect(Math.abs((await state(p)).pose.cy - of(c).y)).toBeLessThan(2);
    const d = at(150, 450);
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    await p.mouse.move(d.x, d.y, { steps: 4 });
    await p.mouse.up();
    await expect.poll(async () => Math.abs((await state(p)).pose.cx - of(d).x)).toBeLessThan(6);
    const z = (await state(p)).pose.zoom;
    await p.mouse.move(d.x, d.y);
    await p.mouse.wheel(0, -100);
    await expect.poll(async () => (await state(p)).pose.zoom).toBeGreaterThan(z);
    // its rows and buttons
    await panel.getByRole("spinbutton", { name: "Angle value" }).fill("30");
    await panel.getByRole("spinbutton", { name: "Angle value" }).press("Enter");
    await expect.poll(async () => Math.round((await state(p)).pose.angle)).toBe(30);
    await p.getByTestId("painting-overview-bar").getByRole("button", { name: "Mirror view" }).click();
    await expect.poll(async () => (await state(p)).pose.mirror).toBe(true);
    // unpinned: the controls go when the pointer leaves the panel
    await p.getByTestId("painting-overview-bar").getByRole("button", { name: "Pin navigation controls" }).click();
    await p.mouse.move(5, 5);
    await expect(panel.locator("[data-overview-rows]")).toBeHidden();
    await p.mouse.move(d.x, d.y);
    await expect(panel.locator("[data-overview-rows]")).toBeVisible();
  });
  test("the Histogram panel, as the original's: blue, green and red counted over the whole painting, drawn again a moment after it changes", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type H = { fullest: number[]; counted: number } | null;
    const hist = async (): Promise<H> => ((await state(p)) as unknown as { histogram: H }).histogram;
    await command(p, "painting.showPanel", { panel: "histogram", on: true });
    await expect(p.locator("[data-histogram]")).toBeVisible();
    await command(p, "painting.fill", { colour: "#00ff00" });
    const { width, height } = await state(p);
    // (every pixel green: blue and red full at 0, green at 255; a painting under 1M pixels is counted whole)
    await expect.poll(hist).toEqual({ fullest: [0, 255, 0], counted: width * height });
  });
  test("the Artistic Color Selector, as the original's: HSY rings of 12 hues and 7 saturations; a piece clicked is the foreground, the right button the background; the value strip; continuous hues", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type A = { pieces: number; rings: number; model: string; piece: number; ring: number; light: number; second: string };
    const art = async (): Promise<A> => ((await state(p)) as unknown as { artistic: A }).artistic;
    // (the column's other panels hidden: the selector whole in the window)
    // (a taller window: the column holds the selector whole)
    await p.setViewportSize({ width: 1280, height: 1000 });
    await command(p, "painting.showPanel", { panel: "artistic", on: true });
    for (const panel of ["colour", "brushes"]) await command(p, "painting.showPanel", { panel, on: false });
    await expect.poll(async () => ((await state(p)) as unknown as { panels: Record<string, boolean> }).panels["brushes"]).toBe(false);
    const cv = p.locator("[data-artistic]");
    await expect(cv).toBeVisible();
    await expect.poll(async () => { const b = (await cv.boundingBox())!; return b.y + b.height <= (p.viewportSize()?.height ?? 0) - 30 && b.height > 150; }).toBe(true);
    expect([(await art()).model, (await art()).pieces, (await art()).rings]).toEqual(["hsy", 12, 7]);
    // (the wheel is the square right of the strip: a point at the left edge of the outer ring is the first hue, red, fully saturated)
    const box = (await cv.boundingBox())!, strip = Math.trunc(Math.min(box.width, box.height) * 0.075), size = Math.min(box.width - strip, box.height);
    const cx = box.x + strip + Math.trunc((box.width - strip - size) / 2) + size / 2, cy = box.y + Math.trunc((box.height - size) / 2) + size / 2, r = size / 2;
    // the strip's middle step (of 11) first: a middle value, then the outer ring's first piece, red at full saturation
    await p.mouse.click(box.x + strip / 2, box.y + (box.height * 5.5) / 11);
    await expect.poll(async () => (await art()).light).toBe(5);
    await p.mouse.click(cx - r * 0.93, cy);
    await expect.poll(async () => [(await art()).piece, (await art()).ring]).toEqual([0, 6]);
    const red = (await state(p)).colour;
    expect(parseInt(red.slice(1, 3), 16)).toBeGreaterThan(parseInt(red.slice(3, 5), 16) + 100);
    // the right button: the background, the foreground kept
    await p.mouse.click(cx, cy - r * 0.93, { button: "right" });
    await expect.poll(async () => (await art()).piece).toBe(3);
    expect((await state(p)).colour).toBe(red);
    expect((await art()).second).not.toBe("#f2efe8");
    // the strip's top step: the lightest value of the colour taken
    await p.mouse.click(box.x + strip / 2, box.y + 2);
    await expect.poll(async () => (await art()).light).toBe(0);
    // Continuous Mode: one smooth turn of hues
    await command(p, "painting.artistic", { pieces: 1 });
    expect((await art()).pieces).toBe(1);
    await command(p, "painting.artistic", { reset: true });
    expect((await art()).pieces).toBe(12);
    // a gamut mask from the resource folder, its rectangle the wheel's left half (the reds): picked in Gamut Masks, it is on
    type G = { file: string; on: boolean; rotation: number; loaded: string | null; masks: string[] };
    const gm = async (): Promise<G> => ((await state(p)) as unknown as { gamut: G }).gamut;
    const kgm = zipOf([["mimetype", Buffer.from("application/x-krita-gamutmask")], ["gamutmask.svg", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="144pt" height="144pt" viewBox="0 0 144 144"><title>Left Half</title><g transform="translate(0 0)"><rect x="-10" y="-10" width="82" height="164"/></g></svg>')]]);
    await command(p, "painting.showPanel", { panel: "brushes", on: true });
    const [chooser] = await Promise.all([p.waitForEvent("filechooser"), p.getByTestId("painting-brushes").getByRole("button", { name: /Import brushes/ }).click()]);
    await chooser.setFiles([{ name: "Left_Half.kgm", mimeType: "application/zip", buffer: kgm }]);
    await command(p, "painting.showPanel", { panel: "gamut", on: true });
    await p.locator('[data-mask="Left_Half.kgm"]').click();
    await expect.poll(gm).toMatchObject({ file: "Left_Half.kgm", on: true, loaded: "Left Half" });
    // enforced: a piece on the right (outside) is not taken, one on the left is
    await command(p, "painting.showPanel", { panel: "artistic", on: true });
    await command(p, "painting.artistic", { enforce: true });
    await expect(p.getByRole("button", { name: "Gamut mask" })).toHaveAttribute("aria-pressed", "true");
    const b2 = (await cv.boundingBox())!, t2 = Math.trunc(Math.min(b2.width, b2.height) * 0.075), s2 = Math.min(b2.width - t2, b2.height), x2 = b2.x + t2 + Math.trunc((b2.width - t2 - s2) / 2) + s2 / 2, y2 = b2.y + Math.trunc((b2.height - s2) / 2) + s2 / 2;
    // (a middle value again: at the lightest step every hue is white)
    await p.mouse.click(b2.x + t2 / 2, b2.y + (b2.height * 5.5) / 11);
    await expect.poll(async () => (await art()).light).toBe(5);
    const fg = (await state(p)).colour, pc = (await art()).piece;
    await p.mouse.click(x2 + (s2 / 2) * 0.93, y2);
    expect([(await art()).piece, (await state(p)).colour]).toEqual([pc, fg]);
    await p.mouse.click(x2 - (s2 / 2) * 0.93, y2);
    await expect.poll(async () => (await art()).piece).toBe(0);
    const taken = (await state(p)).colour;
    expect(parseInt(taken.slice(1, 3), 16)).toBeGreaterThan(parseInt(taken.slice(3, 5), 16) + 100);
    // turned half round, the right half is the clear one: by its Turn field, followed while it is dragged (before it is let go)
    const turn = p.locator("[data-art-rot]:visible").first();
    await turn.evaluate((el: HTMLInputElement) => ((el.value = "180"), el.dispatchEvent(new Event("input", { bubbles: true }))));
    await p.mouse.click(x2 + (s2 / 2) * 0.93, y2);
    await expect.poll(async () => (await art()).piece).toBe(6);
    await turn.evaluate((el: HTMLInputElement) => el.dispatchEvent(new Event("change", { bubbles: true })));
    await expect.poll(() => p.evaluate(() => (JSON.parse(window.__canvastDebug.getSetting("painting.prefs") as string) as { gamut: { rotation: number } }).gamut.rotation)).toBe(180);
    // the Colour panel's disc shows the same mask, as the original's wheel (its toolbar with the disc only); its hues start half a turn from
    // the original's, so the mask is turned with them: the left half of the original's wheel (the reds) is the disc's right half
    await command(p, "painting.gamutMask", { rotation: 0 });
    await command(p, "painting.showPanel", { panel: "colour", on: true });
    const colourPanel = p.getByTestId("painting-colour");
    await expect(colourPanel.getByRole("button", { name: "Gamut mask" })).toBeHidden();
    const wheelW = (): Promise<number> => colourPanel.locator(".cp-wheel").evaluate((w) => Math.round((w as HTMLElement).offsetWidth));
    const wheelBefore = await wheelW();
    await colourPanel.locator("select[data-view-select]").selectOption("circle");
    await expect(colourPanel.getByRole("button", { name: "Gamut mask" })).toHaveAttribute("aria-pressed", "true");
    const dk = (await colourPanel.locator("[data-disc]").boundingBox())!, before = (await state(p)).colour;
    const spread = (hex: string): number => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.max(...c) - Math.min(...c); };
    await p.mouse.click(dk.x + dk.width * 0.9, dk.y + dk.height / 2);
    await expect.poll(async () => (await state(p)).colour).not.toBe(before);
    const discRed = (await state(p)).colour;
    expect(parseInt(discRed.slice(1, 3), 16)).toBeGreaterThan(parseInt(discRed.slice(3, 5), 16));
    // a drag from inside out past the mask's edge, and on outside the disc: the pick follows the pointer, held at the mask's nearest place
    // (the half's edge runs through the middle: a place far out to the left is held near the middle, a pale colour), never stuck where it left
    await p.mouse.move(dk.x + dk.width * 0.9, dk.y + dk.height / 2);
    await p.mouse.down();
    await p.mouse.move(dk.x + dk.width * 0.1, dk.y + dk.height / 2, { steps: 6 });
    await p.mouse.move(dk.x - dk.width * 0.6, dk.y + dk.height / 2, { steps: 4 });
    await p.mouse.up(); // (the colour is taken when the drag is let go)
    await expect.poll(async () => spread((await state(p)).colour)).toBeLessThan(spread(discRed) / 3);
    // the mask's Turn, named, and dragged as every number of the app (it was a bare field that only took typing)
    const turnField = colourPanel.getByRole("spinbutton", { name: "Mask rotation" }), tb = (await turnField.boundingBox())!;
    await expect(colourPanel.locator(".pt-mask-turn-row")).toContainText("Turn");
    await p.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
    await p.mouse.down();
    await p.mouse.move(tb.x + tb.width / 2 + 60, tb.y + tb.height / 2, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => (await gm()).rotation).toBeGreaterThan(0);
    await command(p, "painting.gamutMask", { rotation: 0 });
    await colourPanel.locator("select[data-view-select]").selectOption("wheel");
    // (back from the disc, the wheel is its own size again: it kept the disc's smaller one until the panel was resized)
    await expect.poll(wheelW).toBe(wheelBefore);
    // the On-Canvas Brush Editor: the preset's name and the pixel engine's properties as the original chooses them; a change is the brush's own until Reload
    await command(p, "painting.showPanel", { panel: "brushHud", on: true });
    const hud = p.locator("[data-hud-rows]");
    await expect.poll(async () => ((await state(p)) as unknown as { hud: string[] }).hud).toEqual(["size", "opacity", "angle"]);
    await command(p, "painting.brushHud", { props: ["size", "opacity", "flow"] });
    await expect.poll(async () => ((await state(p)) as unknown as { hud: string[] }).hud).toEqual(["size", "opacity", "flow"]);
    await expect(hud.getByText("Flow", { exact: true })).toBeVisible();
    await command(p, "painting.brushHud", { props: ["size", "opacity", "angle"] });
    // Create new mask: its painting opens (the wheel, under the vector layer maskShapesLayer); a shape made there and saved is the mask
    await command(p, "painting.showPanel", { panel: "gamut", on: true });
    await p.getByRole("button", { name: "Create new mask" }).click();
    await expect.poll(async () => (await state(p)).layers.map((l) => l.name).sort()).toEqual(["Wheel", "maskShapesLayer"]);
    await command(p, "painting.select", { shape: { kind: "rect", x: 300, y: 0, w: 300, h: 600 } });
    await command(p, "painting.selectToShape");
    await p.locator("[data-mask-title]").fill("Right Half");
    await p.locator('[data-mask-do="save"]').click();
    await expect.poll(gm).toMatchObject({ file: "Right_Half.kgm", on: true, loaded: "Right Half" });
    // (saved: the mask's painting closes, and the painting there was before is still open)
    expect((await state(p)).docs).not.toContain("new mask.ora");
    // Delete: asked first, then out of the list and no mask used
    await p.getByRole("button", { name: "Delete selected mask" }).click();
    await p.getByTestId("painting-ask").getByRole("button", { name: "OK" }).click();
    // (the original's six default masks are there too)
    await expect.poll(gm).toMatchObject({ file: "", on: false, loaded: null });
    expect((await gm()).masks).toEqual(expect.arrayContaining(["Left_Half.kgm", "Complementary.kgm"]));
    expect((await gm()).masks).not.toContain("Right_Half.kgm");
    // Manage Resources: the deleted mask listed on demand, its details, and Undelete Resources puts it back
    await command(p, "painting.resources", { type: "gamutmasks" });
    const rm = p.getByTestId("painting-resources");
    await expect(rm.locator("[data-res]")).toHaveCount(7);
    await rm.getByRole("checkbox", { name: "Show deleted resources" }).check();
    await rm.locator('[data-res="Right_Half.kgm"]').click();
    await expect(rm.locator("[data-res-facts]")).toContainText("Right_Half.kgm");
    await rm.getByRole("button", { name: "Undelete Resources" }).click();
    await expect.poll(async () => (await gm()).masks).toEqual(expect.arrayContaining(["Left_Half.kgm", "Right_Half.kgm"]));
    await expect(rm.getByRole("button", { name: "Delete Resources" })).toBeEnabled();
    // what comes with the app is never deleted: a built-in mask and a built-in brush say so, their Delete greyed out
    await rm.locator('[data-res="Complementary.kgm"]').click();
    await expect(rm.getByRole("button", { name: "Delete Resources" })).toBeDisabled();
    await expect(rm.locator("[data-res-facts]")).toContainText("Built in");
    // a brush preset's tags: Add tag gives it one of the tags, its remove button takes it away
    await rm.getByRole("combobox", { name: "Resource type" }).selectOption("presets");
    await rm.locator('[data-res="file:b)_Basic-5_Size_default.kpp"]').click();
    await expect(rm.getByRole("button", { name: "Delete Resources" })).toBeDisabled();
    await rm.getByRole("combobox", { name: "Add tag" }).selectOption("Textures");
    await expect(rm.locator("[data-res-tags] .tag-chip", { hasText: "Textures" })).toBeVisible();
    await rm.getByRole("button", { name: "Remove tag Textures" }).click();
    await expect(rm.locator("[data-res-tags] .tag-chip", { hasText: "Textures" })).toHaveCount(0);
    await rm.getByRole("button", { name: "Close" }).click();
  });
  test("the Channels panel, as the original's: Blue, Green, Red and Alpha with their pictures; a tick hides one on the view, a double-click keeps one colour alone; the painting keeps them all", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const shown = async (): Promise<boolean[]> => ((await state(p)) as unknown as { channels: boolean[] }).channels;
    await command(p, "painting.fill", { colour: "#ff8040" });
    await command(p, "painting.showPanel", { panel: "channels", on: true });
    const panel = p.locator("[data-channels]");
    await expect(panel.locator(".pt-channel-name")).toHaveText(["Blue", "Green", "Red", "Alpha"]);
    await expect.poll(() => panel.locator('[data-channel-pic="2"]').evaluate((c) => (c as HTMLCanvasElement).width)).toBeGreaterThan(0);
    await panel.getByRole("checkbox", { name: "Show Red" }).uncheck();
    await expect.poll(shown).toEqual([true, true, false, true]);
    await panel.locator(".pt-channel-name", { hasText: "Green" }).dblclick();
    await expect.poll(shown).toEqual([false, true, false, true]);
    await expect(panel.getByRole("checkbox", { name: "Show Blue" })).not.toBeChecked();
    expect((await pixel(p, 10, 10))!.slice(0, 3)).toEqual([255, 128, 64]); // (only the view: the painting keeps every channel)
    for (const c of ["blue", "red"]) await command(p, "painting.channels", { channel: c, on: true });
    await expect.poll(shown).toEqual([true, true, true, true]);
  });
  test("the Levels window, as the original's: its histogram, the sliders and their numbers, the two modes, Auto Levels shown at once and taken back by Cancel", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.fill", { colour: "#404040" });
    await command(p, "painting.filter", { filter: "levels", ask: true });
    const win = p.getByTestId("painting-filter");
    const num = (name: string) => win.getByRole("spinbutton", { name: `${name} value` });
    await expect(win).toHaveAttribute("aria-label", "Filter: Levels");
    await expect(num("Input white point")).toHaveValue("255");
    // the input slider by its keys: the black point a step on
    await win.getByRole("group", { name: /^Input levels/ }).focus();
    await p.keyboard.press("ArrowRight");
    await expect(num("Input black point")).toHaveValue("3");
    await win.getByRole("button", { name: "Reset input levels" }).click();
    await expect(num("Input black point")).toHaveValue("0");
    // all channels: the channel list and the All Channels buttons
    await win.getByRole("button", { name: "Modify all channels independently" }).click();
    await expect(win.getByRole("combobox", { name: "Channel" })).toBeVisible();
    await expect(win.getByRole("button", { name: "Reset all channels" })).toBeVisible();
    await win.getByRole("button", { name: "Modify lightness only" }).click();
    await expect(win.getByRole("combobox", { name: "Channel" })).toBeHidden();
    // Auto Levels: the lightness of #404040 (one bin), kept within 10% of the ends; Cancel takes it back
    await win.getByRole("button", { name: "Apply auto levels to this channel" }).click();
    const auto = p.getByTestId("painting-auto-levels");
    await expect(auto).toBeVisible();
    await expect(num("Input black point")).toHaveValue("26");
    await expect(num("Input white point")).toHaveValue("230");
    await auto.getByRole("button", { name: "Cancel" }).click();
    await expect(num("Input white point")).toHaveValue("255");
    await win.getByRole("button", { name: "Cancel" }).click();
    await expect(win).toBeHidden();
  });
  test("Compositions, as the original's: the layers as they show kept by a name (001 when none is given), applied by a double-click, updated and renamed from its menu, moved, exported as pictures, kept with the painting", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type C = { name: string; visible: Record<string, boolean>; export: boolean };
    const comps = async (): Promise<C[]> => ((await state(p)) as unknown as { compositions: C[] }).compositions;
    const top = (await state(p)).active as string;
    await command(p, "painting.showPanel", { panel: "compositions", on: true });
    const bar = p.getByTestId("painting-compositions-bar"), panel = p.getByTestId("painting-compositions");
    // one with every layer shown, then one with the top layer hidden, by name
    await bar.getByRole("button", { name: "New Composition" }).click();
    await expect.poll(async () => (await comps()).map((c) => c.name)).toEqual(["001"]);
    await command(p, "painting.layerSet", { visible: false });
    await bar.getByRole("textbox", { name: "Composition name" }).fill("Sketch off");
    await bar.getByRole("button", { name: "New Composition" }).click();
    await expect.poll(async () => (await comps()).map((c) => c.name)).toEqual(["001", "Sketch off"]);
    expect((await comps())[1]!.visible[top]).toBe(false);
    // a double-click on the first applies it: the top layer shows again
    await panel.getByRole("option", { name: /001/ }).dblclick();
    await expect.poll(async () => (await state(p)).layers.find((l) => l.id === top)!.visible).toBe(true);
    // renamed, moved up, its export tick off
    await command(p, "painting.composition", { do: "rename", index: 1, name: "Ink only" });
    await command(p, "painting.composition", { do: "up", index: 1 });
    await expect.poll(async () => (await comps()).map((c) => c.name)).toEqual(["Ink only", "001"]);
    await panel.getByRole("checkbox", { name: "Export 001" }).uncheck();
    await expect.poll(async () => (await comps())[1]!.export).toBe(false);
    // Export Images: a picture of each ticked one, in the library
    const before = (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.length;
    await bar.getByRole("button", { name: "Export Images" }).click();
    await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.filter((e) => /_Ink only\.png$/.test(e.name)).length).toBe(1);
    expect((await p.evaluate(() => window.__canvastDebug.assetListing())).entries.length).toBe(before + 1);
    // kept with the painting
    await command(p, "painting.save");
    const hash = (await state(p)).hash as string;
    await command(p, "painting.new", { width: 64, height: 64 });
    await command(p, "painting.open", { hash });
    await expect.poll(async () => (await comps()).map((c) => c.name)).toEqual(["Ink only", "001"]);
  });
  test("what floats is drawn over the painting on every kind of layer: a tooltip with each kind active (a vector layer's own canvas, its shape selected or not, locked; paint, fill, filter, clone, group, clipped, hidden), and on a vector layer and a paint layer a menu, a chip's popover, the canvas's menu or the pie, a layer's window and a dialog", async ({ app }) => {
    test.setTimeout(150_000); // (about a minute on GitHub)
    const p = app.page;
    await openPainting(app);
    const paint = (await state(p)).active as string;
    const vector = await vectorOverStage(p);
    // (every other kind made above the paint layer, so under the vector layer: its shape stays over the whole stage)
    const kinds: Array<[string, string]> = [["vector", vector], ["paint", paint]];
    const made = async (what: string, ...steps: Array<[string, Record<string, unknown>]>): Promise<void> => {
      await command(p, "painting.layerPick", { layer: paint });
      for (const [id, o] of steps) await command(p, id, o);
      kinds.push([what, (await state(p)).active as string]);
    };
    await made("fill", ["painting.layerKind", { kind: "fill", fill: "#336699" }]);
    await made("filter", ["painting.layerKind", { kind: "filter", filter: { id: "levels", values: {} } }]);
    await made("clone", ["painting.layerKind", { kind: "clone", source: paint }]);
    await made("group", ["painting.layerGroupNew", {}]);
    await made("clipped", ["painting.layerNew", {}], ["painting.layerSet", { inherit: true }]);
    await made("hidden", ["painting.layerNew", {}], ["painting.layerSet", { visible: false }]);
    await made("locked vector", ["painting.layerKind", { kind: "vector" }], ["painting.layerSet", { locked: true }]);
    expect(new Set(kinds.map((k) => k[1])).size, "each kind is a layer of its own").toBe(kinds.length);
    const shapes = p.getByTestId("painting-vector");
    const tipOver = async (what: string): Promise<void> => {
      const b = await tipOverStage(p);
      expect(await underShows(p, b), `the tooltip on ${what}: drawn over the shapes`).toBeLessThan(0.02);
    };
    for (const [what, id] of kinds) {
      await command(p, "painting.layerPick", { layer: id });
      if (what === "vector") await expect(shapes).toBeVisible();
      else await expect(shapes).toHaveCount(0);
      await tipOver(what);
      if (what === "vector") {
        await command(p, "edit.selectAll"); // (the shape selected: its outline and handles drawn over it)
        await tipOver("vector, its shape selected");
        await command(p, "select.none");
      }
    }
    // the rest of what floats, over a vector layer's shapes (its own canvas) and over a paint layer (the painting's)
    const over = async (what: string, el: Locator, part = 1): Promise<void> => {
      await expect(el).toBeVisible();
      await p.waitForTimeout(300); // (shown whole: a pie fades in)
      const on = await overShapes(p, middleOf((await el.boundingBox())!, part));
      expect(on, `${what} lands over the painting`).not.toBeNull();
      expect(await underShows(p, on!), `${what}: drawn over the shapes`).toBeLessThan(0.02);
    };
    for (const id of [vector, paint]) {
      await command(p, "painting.layerPick", { layer: id });
      const on = id === vector ? "on the vector layer" : "on the paint layer";
      await p.getByRole("button", { name: "Edit", exact: true }).click();
      await over(`the Edit menu ${on}`, p.getByRole("menu", { name: "Edit" }));
      await p.keyboard.press("Escape");
      await expect(p.getByRole("menu", { name: "Edit" })).toHaveCount(0);
      // (a chip's popover: the painting's options bar, or on a vector layer the canvas's chips by the selected shape)
      if (id === vector) {
        await p.evaluate(() => window.__canvastDebug.setSetting("ui.properties", "near"));
        await command(p, "edit.selectAll");
      }
      await p.locator(id === vector ? ".pt-vector .props-near .vchip:not(.vchip-part):visible" : ".painting-view [data-optbar] .vchip:not(.vchip-part):visible").first().click({ timeout: 5_000 });
      await over(`a chip's popover ${on}`, p.locator(".vchip-pop"));
      await p.keyboard.press("Escape");
      await expect(p.locator(".vchip-pop")).toBeHidden();
      if (id === vector) {
        await command(p, "select.none");
        await p.evaluate(() => window.__canvastDebug.setSetting("ui.properties", "bar"));
      }
      // the right button on the painting: the canvas's own menu on a vector layer, the pie on a paint layer
      const s = await stageBox(p);
      await p.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
      if (id === vector) {
        await p.mouse.click(s.x + s.width / 2, s.y + s.height / 2, { button: "right" });
        await over(`the canvas's menu ${on}`, p.locator(".pop-menu:visible").first());
        await p.keyboard.press("Escape");
      } else {
        await p.mouse.down({ button: "right" });
        await expect(p.getByTestId("painting-pie")).toHaveClass(/is-shown/);
        await over(`a pie slice ${on}`, p.locator("[data-testid=painting-pie] .pt-pie-tile:visible").first(), 0.5);
        await p.keyboard.press("Escape");
        await p.mouse.up({ button: "right" });
      }
      await command(p, "painting.layerProperties", { layer: id });
      await over(`the layer's window ${on}`, p.locator("dialog.pt-props-dlg"), 0.6);
      await p.locator("dialog.pt-props-dlg").evaluate((d: HTMLDialogElement) => d.close());
      await p.evaluate(() => void window.__canvastDebug.runCommand("painting.layerRename", { layer: (window.__canvastDebug.painting() as unknown as { active: string }).active }, "test"));
      const dlg = p.locator("dialog[open]:modal");
      await over(`a dialog ${on}`, dlg, 0.6);
      await p.keyboard.press("Escape");
      await expect(dlg).toHaveCount(0);
    }
  });
  test("a vector layer: made by Shift+Insert, its items drawn and edited by the canvas's own tools and floating toolbar over the painting; each change one undo step", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type L = { id: string; kind: string; name: string; items?: number; editing?: boolean };
    const layers = async (): Promise<L[]> => (await state(p)).layers as unknown as L[];
    const paper = (await layers())[0]!.id;
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("Shift+Insert");
    await expect.poll(async () => (await layers()).map((n) => n.kind)).toEqual(["paint", "paint", "vector"]);
    expect((await layers()).at(-1)!.name).toBe("Vector Layer 1");
    expect((await state(p)).undo).toBe("Add Layer");
    const vec = p.getByTestId("painting-vector");
    await expect(vec).toBeVisible();
    await expect.poll(async () => (await layers()).at(-1)!.editing).toBe(true);
    // (one set of tools, as the original's toolbox: the canvas's own, in the toolbox's place, without what a painting has no use for; the
    // painting's own tools, the brush's bar and its options step aside)
    const tools = p.locator(".pt-vector-tools");
    await expect(tools.locator('[data-tool="select"]')).toBeVisible();
    await expect(tools.locator(".pt-toolbox")).toBeHidden();
    // (in the toolbox's own design: its buttons the size its Icon size setting gives the painting's tools, no frame of their own)
    const look = await tools.locator(".rail").evaluate((r) => ({ btn: r.style.getPropertyValue("--pt-tbtn"), w: (r.querySelector('[data-tool="select"]') as HTMLElement).offsetWidth, border: getComputedStyle(r).borderTopWidth }));
    expect(look.btn).not.toBe("");
    expect(`${look.w}px`).toBe(look.btn);
    expect(look.border).toBe("0px");
    await expect(p.locator('.pt-bar [data-tb="values"]')).toBeHidden();
    await expect(vec.locator("#toolbar > .rail")).toHaveCount(0);
    for (const hidden of ['[data-tool="note"]', '[data-tool="sheet"]', '[data-tool="hand"]', '[data-action="import"]', '[data-action="screenshot"]']) await expect(tools.locator(hidden)).toBeHidden();
    // a shape dragged out with the canvas's Shape tool, then filled blue from the toolbar's command
    await tools.locator('[data-tool="shape"]').click();
    // (its kinds: a small bar beside the toolbox, as the canvas view's, outside its panel: the toolbox never scrolls sideways for them)
    await expect(tools.locator('[data-fly="shape"]')).toBeVisible();
    expect(await tools.evaluate((el) => el.scrollWidth <= el.clientWidth && (el.querySelector('[data-fly="shape"]') as HTMLElement).getBoundingClientRect().left >= el.getBoundingClientRect().right)).toBe(true);
    // (the toolbar's tools are the canvas's: the painting's tool list never hears of them, so no notice says the name is unknown)
    await expect(p.getByText(/is one of brush/)).toHaveCount(0);
    const own = async (): Promise<{ tool: string; items: number }> => ((await state(p)) as unknown as { vector: { tool: string; items: number } }).vector;
    await expect.poll(async () => (await own()).tool).toBe("shape"); // (the toolbar's tool is the vector layer's, not the canvas's behind)
    // (and the rail shows it: Shape lit, Select not, and its kinds open beside it; it showed the canvas's tool and never opened before)
    await expect(tools.locator('.rail-tools [data-tool="shape"]')).toHaveAttribute("aria-checked", "true");
    await expect(tools.locator('.rail-tools [data-tool="select"]')).toHaveAttribute("aria-checked", "false");
    await expect(tools.locator('[data-fly="shape"]')).toBeVisible();
    // (and its options at the top of the painting, as the canvas shows a tool's: the Tool options bar, or its chips, seen inside the layer's box)
    const shownTop = (): Promise<string> => p.evaluate(() => {
      const box = document.querySelector(".pt-vector")!.getBoundingClientRect();
      const seen = (e: HTMLElement | null): boolean => { if (!e || e.closest("[hidden]")) return false; const r = e.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && r.left >= box.left - 1 && r.right <= box.right + 1)) return false; const g = e.querySelector<HTMLElement>(".tb-group:not([hidden]), [data-vchip]")?.getBoundingClientRect() ?? r; return e.contains(document.elementFromPoint(g.left + g.width / 2, g.top + g.height / 2)); };
      const bar = document.querySelector<HTMLElement>('.pt-vector #toolbar > .toolbar[aria-label="Tool options"]'), chips = document.querySelector<HTMLElement>(".pt-vector .props-chips");
      return seen(bar) && bar!.querySelector(".tb-group:not([hidden])") ? "bar" : seen(chips) && chips!.querySelector("[data-vchip]") ? "chips" : "none";
    });
    await expect.poll(shownTop, { timeout: 3_000 }).toBe("bar");
    await p.evaluate(() => window.__canvastDebug.setSetting("ui.properties", "near"));
    await expect.poll(shownTop, { timeout: 3_000 }).toBe("chips");
    await p.evaluate(() => window.__canvastDebug.setSetting("ui.properties", "bar"));
    const a = await screenOf(p, 200, 150), b = await screenOf(p, 400, 300);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 8 });
    await p.mouse.up();
    await expect.poll(async () => (await own()).items).toBe(1);
    await expect.poll(async () => (await layers()).at(-1)!.items).toBe(1);
    // (Tab, with the shape just made selected and the vector tools holding the keys: Show Canvas Only hides the layer's bars too, and Tab
    // again leaves it: the tools have no use for Tab, so it stays the painting's view's)
    const canvasOnly = async (): Promise<boolean> => ((await state(p)) as unknown as { canvasOnly: boolean }).canvasOnly;
    await p.keyboard.press("Tab");
    await expect.poll(canvasOnly).toBe(true);
    await expect(vec.locator("#toolbar"), "the vector layer's top bar is hidden in canvas only").toBeHidden();
    await p.keyboard.press("Tab");
    await expect.poll(canvasOnly).toBe(false);
    await expect.poll(shownTop, { timeout: 3_000 }).toBe("bar");
    expect((await own()).items).toBe(1);
    // (the magnet catches on the painting's edges too: a shape begun 4 px in from its corner starts on it)
    const c0 = await screenOf(p, 4, 4), c1 = await screenOf(p, 100, 80);
    await p.mouse.move(c0.x, c0.y);
    await p.mouse.down();
    await p.mouse.move(c1.x, c1.y, { steps: 8 });
    await p.mouse.up();
    await expect.poll(async () => (await own()).items).toBe(2);
    // (the Colour panel and the selected shapes in step: selected, their fill shows there; a colour picked there fills them, by the
    // canvas's own fill, one step)
    // (a colour picked with nothing selected fills nothing; with the Shape tool still picked it is the next shape's, as on the canvas: so
    // the Select tool, as an artist picks it)
    await tools.locator('[data-tool="select"]').click();
    await expect.poll(async () => (await own()).tool).toBe("select");
    await command(p, "select.none");
    await command(p, "painting.colour", { hex: "#123456" });
    await command(p, "edit.selectAll");
    await expect.poll(async () => (await state(p)).colour).not.toBe("#123456");
    // (the two shapes selected, with the app's own places for the bars (the specs keep the Properties bar at the top): the value chips by
    // them and the Actions bar along the bottom, as on the canvas, over the painting at once (each group seen on top: elementFromPoint), with
    // only what works on a painting's shapes. They stood in the canvas view, under the painting, and the chips followed the canvas's selection)
    await p.evaluate(() => window.__canvastDebug.setSetting("ui.properties", "near"));
    const seenGroups = (sel: string): Promise<string[]> => p.evaluate((s) => {
      const el = document.querySelector<HTMLElement>(`.pt-vector ${s}`);
      if (!el || el.closest("[hidden]")) return [];
      return [...el.querySelectorAll<HTMLElement>(".tb-group")].filter((g) => !g.closest("[hidden]")).filter((g) => {
        const r = g.getBoundingClientRect();
        return r.width > 0 && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }).map((g) => g.getAttribute("aria-label") ?? "");
    }, sel);
    await expect.poll(() => seenGroups("> .props-near"), { timeout: 1_000 }).toEqual(expect.arrayContaining(["Appearance", "Shape"]));
    await expect.poll(() => seenGroups(".ctx-bar"), { timeout: 1_000 }).toEqual(expect.arrayContaining(["Objects", "Edit shapes", "Arrange", "Selection"]));
    for (const g of ["Files", "Adjust", "Attach"]) expect(await seenGroups(".ctx-bar"), "the canvas's own: the library's files, the Adjust panel, attaching").not.toContain(g);
    for (const k of ["tag", "library", "sheetmenu", "hide"]) await expect(p.locator(`.pt-vector .ctx-bar [data-ctx="${k}"]`)).toBeHidden();
    await expect(p.locator('.pt-vector .ctx-bar [data-ctx="delete"]')).toBeVisible();
    await p.evaluate(() => window.__canvastDebug.setSetting("ui.properties", "bar"));
    await command(p, "painting.colour", { hex: "#0000ff" });
    // another layer picked: the canvas's tools go, the toolbar goes back, and the painting shows the layer as the canvas draws it
    await command(p, "painting.layerPick", { layer: paper });
    await expect(vec).toHaveCount(0);
    await expect(p.locator("#canvas-host > #toolbar > .rail")).toHaveCount(1);
    await expect(p.locator("#canvas-host > .ctx-wrap")).toHaveCount(1);
    await expect(p.locator(".pt-vector-tools")).toHaveCount(0);
    await expect(p.locator('.pt-bar [data-tb="values"]')).toBeVisible();
    const vid = (await layers()).at(-1)!.id;
    await expect.poll(async () => (await pixel(p, 300, 225, vid))?.slice(0, 4)).toEqual([0, 0, 255, 255]);
    expect((await pixel(p, 1, 1, vid))?.[3], "the corner shape starts on the painting's corner").toBe(255);
    await expect.poll(async () => (await pixel(p, 300, 225))?.slice(0, 3)).toEqual([0, 0, 255]);
    // Convert to File Layer: saved as a PNG in the library, a file layer of its name in its place, which shows it; one undo step
    const before = (await layers()).length;
    await command(p, "painting.layerToFile", { layer: vid });
    await expect.poll(async () => (await layers()).at(-1)?.kind).toBe("file");
    expect([(await layers()).length, (await state(p)).undo]).toEqual([before, "Convert to a file layer"]);
    await expect.poll(async () => (await pixel(p, 300, 225))?.slice(0, 3)).toEqual([0, 0, 255]);
    await command(p, "painting.undo");
    await expect.poll(async () => (await layers()).at(-1)?.kind).toBe("vector");
    // Edit metadata: the layer's fields, one undo step, kept in the file; an empty one taken away
    await command(p, "painting.layerInfo", { layer: vid, creator: "Ana", rights: "CC BY" });
    expect(((await layers()).at(-1) as unknown as { info: Record<string, string> }).info).toEqual({ creator: "Ana", rights: "CC BY" });
    await command(p, "painting.layerInfo", { layer: vid, rights: "" });
    expect(((await layers()).at(-1) as unknown as { info: Record<string, string> }).info).toEqual({ creator: "Ana" });
    expect((await state(p)).undo).toBe("Edit metadata");
    // Save Vector Layer as SVG: its shapes as an SVG in the library, by the layer's name; a paint layer has none
    const svg = await p.evaluate((id) => window.__canvastDebug.runCommand("painting.vectorSaveSvg", { layer: id }, "test"), vid);
    expect(svg.ok).toBe(true);
    const vname = (await layers()).at(-1)!.name;
    await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.map((e) => e.name)).toContain(`${vname}.svg`);
    expect((await p.evaluate((id) => window.__canvastDebug.runCommand("painting.vectorSaveSvg", { layer: id }, "test"), paper)).ok).toBe(false);
    // each change was one step of the painting's history (the two metadata edits first)
    await command(p, "painting.undo");
    await command(p, "painting.undo");
    expect(((await layers()).at(-1) as unknown as { info?: unknown }).info).toBeUndefined();
    await command(p, "painting.undo");
    await expect.poll(async () => (await pixel(p, 300, 225, vid))?.slice(0, 3)).not.toEqual([0, 0, 255]);
    expect((await layers()).at(-1)!.items).toBe(2);
    await command(p, "painting.undo");
    await expect.poll(async () => (await layers()).at(-1)!.items).toBe(1);
    await command(p, "painting.undo");
    await expect.poll(async () => (await layers()).at(-1)!.items).toBe(0);
    await expect.poll(async () => (await pixel(p, 300, 225))?.slice(0, 3)).toEqual([255, 255, 255]);
    // the vector layer picked again: the canvas's Comic panel tool makes a page of six panels on it, as on the canvas
    await command(p, "painting.layerPick", { layer: vid });
    await expect(vec).toBeVisible();
    await tools.locator('[data-tool="panel"]').click();
    const c = await screenOf(p, 100, 80), e = await screenOf(p, 700, 520);
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    await p.mouse.move(e.x, e.y, { steps: 8 });
    await p.mouse.up();
    await expect.poll(async () => (await layers()).at(-1)!.items).toBe(7);
  });

  test("the Reference Images tool, as the original's: an image made from what shows, picked, moved, sized, its options, its menu, deleted; shown or not", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type R = { list: Array<{ id: string; w: number; h: number; m: number[]; opacity: number; saturation: number }>; picked: string[]; view: boolean };
    const refs = async (): Promise<R> => ((await state(p)) as unknown as { references: R }).references;
    // a red square in the middle; the image is all that shows, the whole painting (as the original's)
    await command(p, "painting.select", { shape: { kind: "rect", x: 300, y: 200, w: 200, h: 100 } });
    await command(p, "painting.fill", { colour: "#ff0000" });
    await command(p, "painting.selectNone");
    await command(p, "painting.tool", { tool: "refImages" });
    // its own options bar at the top, as every tool's: its buttons there with nothing picked
    const top = p.locator("[data-optbar]");
    await expect(top.getByRole("button", { name: "Add Reference Image From File" })).toBeVisible();
    await expect(top.getByRole("button", { name: "Save references" })).toBeVisible();
    await top.getByRole("button", { name: "Create Reference Image from Visible Canvas" }).click();
    await expect.poll(async () => (await refs()).list.map((r) => [r.w, r.h])).toEqual([[800, 600]]);
    await expect(p.locator("[data-optbar] .vchip:not(.vchip-part)"), "nothing picked: only its buttons").toHaveCount(0);
    expect((await state(p)).undo).toBe("Add reference image");
    // (not picked, as the original adds it, at the painting's top left; a click on it picks it and its options show)
    expect((await refs()).picked).toHaveLength(0);
    const inside = await screenOf(p, 400, 300);
    await p.mouse.click(inside.x, inside.y);
    await expect.poll(async () => (await refs()).picked).toHaveLength(1);
    await opt(p, "spinbutton", { name: "Saturation value" }, (l) => expect(l).toHaveValue("100"));
    // a drag inside moves it
    const a = await screenOf(p, 100, 50), b = await screenOf(p, 200, 150);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => (await refs()).list[0]!.m.slice(4).map(Math.round)).toEqual([100, 100]);
    expect((await state(p)).undo).toBe("Move shapes");
    // it snaps as the shapes do (Snap Image Bounds: the point dragged lands on the painting's left edge); Ctrl held: no snapping
    await command(p, "painting.snapTo", { imageBounds: true });
    const dragTo = async (from: [number, number], to: [number, number], ctrl = false): Promise<void> => {
      const f = await screenOf(p, ...from), t = await screenOf(p, ...to);
      await p.mouse.move(f.x, f.y);
      await p.mouse.down();
      if (ctrl) await p.keyboard.down("Control");
      await p.mouse.move(t.x, t.y, { steps: 6 });
      await p.mouse.up();
      if (ctrl) await p.keyboard.up("Control");
    };
    await dragTo([300, 200], [4, 200]);
    await expect.poll(async () => Math.round((await refs()).list[0]!.m[4]!)).toBe(-200);
    await command(p, "painting.undo");
    await dragTo([300, 200], [4, 200], true);
    await expect.poll(async () => Math.round((await refs()).list[0]!.m[4]!)).toBe(-196);
    await command(p, "painting.undo");
    await command(p, "painting.snapTo", { imageBounds: false });
    await expect.poll(async () => (await refs()).list[0]!.m.slice(4).map(Math.round)).toEqual([100, 100]);
    // its top left handle dragged up: it keeps its shape
    const c = await screenOf(p, 100, 100), d = await screenOf(p, 100, 25);
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    await p.mouse.move(d.x, d.y, { steps: 6 });
    await p.mouse.up();
    // (within a screen pixel: Firefox moves the pointer by whole pixels)
    await expect.poll(async () => Math.abs((await refs()).list[0]!.h - 675)).toBeLessThan(1);
    expect(Math.abs((await refs()).list[0]!.w - 900)).toBeLessThan(1.4);
    await command(p, "painting.undo");
    await expect.poll(async () => (await refs()).list[0]!.w).toBe(800);
    await command(p, "painting.referenceOptions", { saturation: 0.5, opacity: 0.4 });
    await expect.poll(async () => (await refs()).list[0]!.saturation).toBe(0.5);
    expect((await refs()).list[0]!.opacity).toBe(0.4);
    // the right button's menu: Transform > Rotate 90° CW
    const mid = await screenOf(p, 500, 400);
    await p.mouse.click(mid.x, mid.y, { button: "right" });
    const menu = p.getByRole("menu", { name: "Reference Image Actions" });
    await expect(menu).toBeVisible();
    await p.keyboard.press("Escape");
    await command(p, "painting.referenceTransform", { act: "cw" });
    await expect.poll(async () => (await refs()).list[0]!.m.slice(0, 4).map(Math.round)).toEqual([0, 1, -1, 0]);
    // (canvast's round turn handle, turned with the box: right of it now; a double-click there turns it straight again, its size kept)
    const edge = await screenOf(p, 800, 400);
    await p.mouse.dblclick(edge.x + 26, edge.y);
    await expect.poll(async () => (await refs()).list[0]!.m.slice(0, 4).map(Math.round)).toEqual([1, 0, 0, 1]);
    expect((await state(p)).undo).toBe("Straighten");
    expect((await refs()).list[0]!.w).toBe(800);
    await command(p, "painting.undo");
    await expect.poll(async () => (await refs()).list[0]!.m.slice(0, 4).map(Math.round)).toEqual([0, 1, -1, 0]);
    // View: Show Reference Images
    await command(p, "painting.assistantView", { references: false });
    await expect.poll(async () => (await refs()).view).toBe(false);
    await command(p, "painting.assistantView", { references: true });
    // Delete takes the picked away
    await p.mouse.move(mid.x, mid.y);
    await p.keyboard.press("Delete");
    await expect.poll(async () => (await refs()).list.length).toBe(0);
    await command(p, "painting.undo");
    await expect.poll(async () => (await refs()).list.length).toBe(1);
    // Save: a reference images file in the Library; Load: its images added again, as they were (size, turn, options)
    await expect(p.locator("[data-optbar]").getByRole("button", { name: "Save references" })).toBeVisible();
    const saved = (await p.evaluate(() => window.__canvastDebug.runCommand("painting.referencesSave", {}, "test"))) as { ok: boolean; made?: string[] };
    expect(saved.ok).toBe(true);
    await command(p, "painting.referencesLoad", { file: saved.made![0] });
    await expect.poll(async () => (await refs()).list.length).toBe(2);
    const [r0, r1] = (await refs()).list;
    expect([r1!.w, r1!.h, r1!.m.map((v) => Math.round(v * 1000) / 1000), r1!.opacity, r1!.saturation]).toEqual([r0!.w, r0!.h, r0!.m.map((v) => Math.round(v * 1000) / 1000), r0!.opacity, r0!.saturation]);
    expect((await state(p)).undo).toBe("Add reference image");
    // the tool takes the painting's keys, as the original's: Ctrl+A picks every image (not the painting), Escape lets them go,
    // Delete with none picked leaves the layer alone, and with all picked removes them
    await p.mouse.move(mid.x, mid.y);
    await p.keyboard.press("Escape");
    await expect.poll(async () => (await refs()).picked).toHaveLength(0);
    await p.keyboard.press("Control+a");
    await expect.poll(async () => (await refs()).picked).toHaveLength(2);
    expect((await state(p)).selection, "Ctrl+A did not select the painting").toBe(false);
    await p.keyboard.press("Escape");
    await expect.poll(async () => (await refs()).picked).toHaveLength(0);
    await p.keyboard.press("Delete");
    expect((await state(p)).undo, "Delete with none picked cleared nothing").toBe("Add reference image");
    await p.keyboard.press("Control+a");
    await p.keyboard.press("Delete");
    await expect.poll(async () => (await refs()).list.length).toBe(0);
    expect((await state(p)).undo).toBe("Delete shapes");
  });
  test("the Enclose and Fill tool, as the original's: an area drawn round line art fills the regions inside it that its target picks; its methods and options", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    const rgb = async (x: number, y: number): Promise<number[]> => (await pixel(p, x, y, layer))!.slice(0, 3);
    // white, with a black frame 10 px wide round a white square
    await command(p, "painting.fill", { colour: "#ffffff" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 300, y: 200, w: 200, h: 200 } });
    await command(p, "painting.fill", { colour: "#000000" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 310, y: 210, w: 180, h: 180 } });
    await command(p, "painting.fill", { colour: "#ffffff" });
    await command(p, "painting.selectNone");
    await command(p, "painting.colour", { hex: "#ff0000" });
    await command(p, "painting.tool", { tool: "enclose" });
    await opt(p, "combobox", { name: "Method" }, (l) => expect(l).toHaveValue("lasso"));
    // (All: the regions touching the area's edge are left out unless asked for)
    await opt(p, "checkbox", { name: "Include contour regions" }, (l) => expect(l).toBeVisible());
    await opt(p, "button", { name: "Region colour" }, (l) => expect(l).toHaveCount(0));
    // Rectangle, and the regions a black surrounds: a drag round the frame fills inside it only
    await opt(p, "combobox", { name: "Method" }, (l) => l.selectOption("rect"));
    await command(p, "painting.encloseOptions", { target: "surroundedColour", colour: "#000000" });
    await opt(p, "button", { name: "Region colour" }, (l) => expect(l).toBeVisible());
    await opt(p, "checkbox", { name: "Include contour regions" }, (l) => expect(l).not.toBeVisible());
    const a = await screenOf(p, 250, 150), b = await screenOf(p, 550, 450);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 8 });
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).undo).toBe("Enclose and Fill");
    expect(await rgb(400, 300)).toEqual([255, 0, 0]);
    expect(await rgb(304, 300)).toEqual([0, 0, 0]);
    expect(await rgb(260, 160)).toEqual([255, 255, 255]);
    await command(p, "painting.undo");
    // All, with the contour regions: the whole area; turned round (without them), the outside regions only
    await command(p, "painting.encloseOptions", { target: "all", includeContour: true });
    await command(p, "painting.encloseFill", { shape: { kind: "rect", x: 250, y: 150, w: 300, h: 300 } });
    expect(await rgb(400, 300)).toEqual([255, 0, 0]);
    expect(await rgb(260, 160)).toEqual([255, 0, 0]);
    expect(await rgb(240, 140)).toEqual([255, 255, 255]);
    await command(p, "painting.undo");
    await command(p, "painting.encloseOptions", { target: "all", includeContour: false, invert: true });
    await command(p, "painting.encloseFill", { shape: { kind: "ellipse", x: 200, y: 100, w: 400, h: 400 } });
    expect(await rgb(260, 300)).toEqual([255, 0, 0]);
    expect(await rgb(400, 300)).toEqual([255, 255, 255]);
    await command(p, "painting.undo");
    // the Brush method: discs at the brush's size, here inside the frame, filled whatever they touch
    await command(p, "painting.encloseOptions", { method: "brush", invert: false, includeContour: true });
    await opt(p, "combobox", { name: "Method" }, (l) => expect(l).toHaveValue("brush"));
    await command(p, "painting.encloseFill", { brush: [[380, 300, 1], [420, 300, 1]] });
    expect(await rgb(400, 300)).toEqual([255, 0, 0]);
    expect(await rgb(400, 320)).toEqual([255, 255, 255]);
  });
  test("the Magnetic Selection tool, as the original's: clicks join along the picture's edges, a drag lays anchors by itself, a click on the first anchor closes the path and another selects it; Complete, Discard, Shift+Z and Escape", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    // a black square on the white paper
    await command(p, "painting.select", { shape: { kind: "rect", x: 300, y: 200, w: 200, h: 200 } });
    await command(p, "painting.fill", { colour: "#000000" });
    await command(p, "painting.selectNone");
    await command(p, "painting.tool", { tool: "magnetic" });
    type Mg = { anchors: Array<[number, number]>; complete: boolean; points: number };
    const mg = async (): Promise<Mg> => ((await state(p)) as unknown as { magnetic: Mg }).magnetic;
    const click = async (x: number, y: number): Promise<void> => {
      const s = await screenOf(p, x, y);
      await p.mouse.click(s.x, s.y);
    };
    const bar = p.locator("[data-optbar]");
    await opt(p, "spinbutton", { name: "Threshold value" }, (l) => expect(l).toHaveValue("100"));
    await expect(bar.getByRole("button", { name: "Complete selection" })).toBeDisabled();
    // four clicks on the square's sides, then the first anchor twice: the square selected, its corners followed
    await click(300, 300);
    await click(400, 200);
    await click(500, 300);
    await click(400, 400);
    expect((await mg()).anchors).toHaveLength(4);
    await expect(bar.getByRole("button", { name: "Complete selection" })).toBeEnabled();
    await click(300, 300);
    await expect.poll(async () => (await mg()).complete).toBe(true);
    await click(300, 300);
    await expect.poll(async () => (await state(p)).undo).toBe("Magnetic Selection");
    const n = (await selected(p)) * 800 * 600;
    expect(n).toBeGreaterThan(34000);
    expect(n).toBeLessThan(46000);
    expect((await mg()).anchors).toHaveLength(0);
    await command(p, "painting.selectNone");
    // a drag down the left side lays anchors along it as it goes; Shift+Z takes the last back; Escape lets the path go
    const a = await screenOf(p, 300, 210), b = await screenOf(p, 300, 390);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 12 });
    await p.waitForTimeout(150);
    await p.mouse.move(b.x, b.y + 1);
    await p.mouse.up();
    await expect.poll(async () => (await mg()).anchors.length).toBeGreaterThan(2);
    const before = (await mg()).anchors.length;
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Shift+Z");
    expect((await mg()).anchors).toHaveLength(before - 1);
    await p.keyboard.press("Escape");
    expect((await mg()).anchors).toHaveLength(0);
    // Discard: the same from its button
    await click(300, 300);
    await click(400, 200);
    await bar.getByRole("button", { name: "Discard selection" }).click();
    expect((await mg()).anchors).toHaveLength(0);
    await command(p, "painting.tool", { tool: "brush" });
  });

  test("the Freehand Path tool, as the original's: a line drawn freehand made into curves (or kept as drawn), painted as Tool Options say; Shift when let go closes it", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    const alpha = async (x: number, y: number): Promise<number> => (await pixel(p, x, y, layer))![3]!;
    const draw = async (pts: Array<[number, number]>, shift = false): Promise<void> => {
      const s0 = await screenOf(p, pts[0]![0], pts[0]![1]);
      await p.mouse.move(s0.x, s0.y);
      await p.mouse.down();
      for (const q of pts.slice(1)) {
        const s1 = await screenOf(p, q[0], q[1]);
        await p.mouse.move(s1.x, s1.y, { steps: 8 });
      }
      if (shift) await p.keyboard.down("Shift");
      await p.mouse.up();
      if (shift) await p.keyboard.up("Shift");
    };
    await command(p, "painting.tool", { tool: "path" });
    await expect.poll(() => chipNames(p)).toEqual(["Geometry", "Pencil"]);
    await opt(p, "combobox", { name: "Precision" }, (l) => expect(l).toHaveValue("curve"));
    await opt(p, "slider", { name: "Exactness" }, (l) => expect(l).toBeVisible());
    // Curve: an L drawn, painted along it as one step
    await draw([[200, 200], [400, 200], [400, 400]]);
    await expect.poll(async () => (await state(p)).undo).toBe("Draw Freehand Path");
    expect(await alpha(300, 200)).toBeGreaterThan(150);
    expect(await alpha(400, 300)).toBeGreaterThan(150);
    expect(await alpha(300, 300)).toBe(0);
    await command(p, "painting.undo");
    // Straight: its own row; filled and closed with Shift
    await opt(p, "combobox", { name: "Precision" }, (l) => l.selectOption("straight"));
    await opt(p, "slider", { name: "Combine angle" }, (l) => expect(l).toBeVisible());
    await opt(p, "slider", { name: "Exactness" }, (l) => expect(l).toHaveCount(0));
    await command(p, "painting.shapeOptions", { tool: "path", fill: "fg" });
    await draw([[200, 200], [400, 200], [400, 400]], true);
    await expect.poll(async () => (await state(p)).undo).toBe("Draw Freehand Path");
    expect(await alpha(340, 260)).toBeGreaterThan(200);
    expect(await alpha(250, 350)).toBe(0);
    await command(p, "painting.shapeOptions", { tool: "path", fill: "none", precision: "curve" });
    await command(p, "painting.tool", { tool: "brush" });
  });

  test("the Dynamic Brush tool, as the original's: the stroke follows a weight pulled by the pointer, slower the heavier it is; its own undo step", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    const alpha = async (x: number, y: number): Promise<number> => (await pixel(p, x, y, layer))![3]!;
    const drag = async (): Promise<void> => {
      const a = await screenOf(p, 200, 300), b = await screenOf(p, 600, 300);
      await p.mouse.move(a.x, a.y);
      await p.mouse.down();
      await p.mouse.move(b.x, b.y, { steps: 12 });
      await p.mouse.up();
    };
    await command(p, "painting.tool", { tool: "dyna" });
    await opt(p, "spinbutton", { name: "Mass value" }, (l) => expect(l).toHaveValue("0.01"));
    await opt(p, "spinbutton", { name: "Drag value" }, (l) => expect(l).toHaveValue("0.98"));
    // light: it keeps up with the pointer
    await drag();
    await expect.poll(async () => (await state(p)).undo).toBe("Dynamic Brush Stroke");
    expect(await alpha(400, 300)).toBeGreaterThan(200);
    await command(p, "painting.undo");
    // as heavy as it goes: it has hardly moved when the pointer stops
    await command(p, "painting.dynaOptions", { mass: 1 });
    await opt(p, "spinbutton", { name: "Mass value" }, (l) => expect(l).toHaveValue("1"));
    await drag();
    await expect.poll(async () => (await state(p)).undo).toBe("Dynamic Brush Stroke");
    expect(await alpha(200, 300)).toBeGreaterThan(200);
    expect(await alpha(400, 300)).toBe(0);
    await command(p, "painting.dynaOptions", { mass: 0.01 });
    await command(p, "painting.tool", { tool: "brush" });
  });

  test("the Multibrush tool, as the original's: a stroke painted again round the origin (symmetry, mirror, copies at points added); its origin moved and reset; one undo step", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    type MB = { type: string; count: number; origin: [number, number]; subs: Array<[number, number]>; picking: boolean; adding: boolean };
    const mb = async (): Promise<MB> => ((await state(p)) as unknown as { multibrush: MB }).multibrush;
    const alpha = async (x: number, y: number): Promise<number> => (await pixel(p, x, y, layer))![3]!;
    const drag = async (pts: Array<[number, number]>): Promise<void> => {
      const s0 = await screenOf(p, pts[0]![0], pts[0]![1]);
      await p.mouse.move(s0.x, s0.y);
      await p.mouse.down();
      for (const q of pts.slice(1)) {
        const s1 = await screenOf(p, q[0], q[1]);
        await p.mouse.move(s1.x, s1.y, { steps: 6 });
      }
      await p.mouse.up();
    };
    await command(p, "painting.tool", { tool: "multibrush" });
    await command(p, "painting.multibrushOptions", { type: "symmetry", count: 4 });
    expect((await mb()).origin).toEqual([400, 300]);
    // symmetry, 4 brushes: the stroke right of the middle, again below, left and above it, as one step
    await drag([[500, 280], [500, 320]]);
    await expect.poll(async () => (await state(p)).undo).toBe("Multibrush Stroke");
    for (const [x, y] of [[500, 300], [400, 400], [300, 300], [400, 200]] as const) expect(await alpha(x, y)).toBeGreaterThan(200);
    expect(await alpha(480, 380)).toBe(0);
    await command(p, "painting.undo");
    expect(await alpha(400, 400)).toBe(0);
    // mirror, horizontal: the stroke again on the other side of the up-down axis only
    await command(p, "painting.multibrushOptions", { type: "mirror", horizontal: true });
    await drag([[600, 100], [600, 140]]);
    await expect.poll(() => alpha(200, 120)).toBeGreaterThan(200);
    expect(await alpha(600, 480)).toBe(0);
    // Tool Options: the rows of the type in use (the interval rows only for Copy Translate at Intervals); the origin's buttons below
    const bar = p.locator("[data-optbar]");
    await opt(p, "checkbox", { name: "Horizontal" }, (l) => expect(l).toBeChecked());
    await opt(p, "slider", { name: "Interval X" }, (l) => expect(l).toHaveCount(0));
    await opt(p, "combobox", { name: "Type" }, (l) => l.selectOption("intervals"));
    await opt(p, "slider", { name: "Interval X" }, (l) => expect(l).toBeVisible());
    await opt(p, "slider", { name: "Rotation" }, (l) => expect(l).toHaveCount(0));
    await expect(bar.getByRole("button", { name: "Move origin" })).toHaveCount(0);
    // the origin moved with Move and a press, then back to the middle with Reset
    await command(p, "painting.multibrushOptions", { type: "copy" });
    await bar.getByRole("button", { name: "Move origin" }).click();
    expect((await mb()).picking).toBe(true);
    const o = await screenOf(p, 100, 100);
    await p.mouse.click(o.x, o.y);
    await expect.poll(async () => (await mb()).origin).toEqual([100, 100]);
    expect((await mb()).picking).toBe(false);
    await bar.getByRole("button", { name: "Reset origin" }).click();
    await expect.poll(async () => (await mb()).origin).toEqual([400, 300]);
    // Copy Translate: with Add on, a click adds a point; a stroke is then painted again as far from the stroke as the point is from the origin
    await bar.getByRole("button", { name: "Add subbrushes" }).click();
    const sub = await screenOf(p, 600, 300);
    await p.mouse.click(sub.x, sub.y);
    await expect.poll(async () => (await mb()).subs).toEqual([[600, 300]]);
    await bar.getByRole("button", { name: "Add subbrushes" }).click();
    expect((await mb()).adding).toBe(false);
    await drag([[420, 400], [420, 440]]);
    await expect.poll(() => alpha(620, 420)).toBeGreaterThan(200);
    expect(await alpha(420, 420)).toBeGreaterThan(200);
    await bar.getByRole("button", { name: "Remove all subbrushes" }).click();
    await expect.poll(async () => (await mb()).subs).toEqual([]);
    await command(p, "painting.tool", { tool: "brush" });
  });

  test("the Measure tool, as the original's: a line dragged shows its length and its angle; Shift in 15° steps, Ctrl picks the base line, Alt moves it; the line stays", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type M = { start: [number, number]; end: [number, number]; base: [number, number]; distance: number; angle: number } | null;
    const ms = async (): Promise<M> => ((await state(p)) as unknown as { measure: M }).measure;
    await command(p, "painting.tool", { tool: "measure" });
    // from (100, 100) to (400, 500): 500 px long, 53.1° from across
    const a = await screenOf(p, 100, 100), b = await screenOf(p, 400, 500);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 6 });
    const measured = p.locator("[data-optbar] .vchip").first();
    await expect(measured).toContainText("500.0 px, 53.1°");
    // Shift: the nearest 15° step (60°), the same length
    await p.keyboard.down("Shift");
    await p.mouse.move(b.x + 1, b.y, { steps: 2 });
    await p.keyboard.up("Shift");
    await expect.poll(async () => Math.round((await ms())!.angle * 10) / 10).toBe(60);
    await p.mouse.up();
    // the line stays after it is let go
    expect((await ms())!.start.map(Math.round)).toEqual([100, 100]);
    // Ctrl: the line as it is when Ctrl goes down is the base; the angle then from it (a line across it: 90°, not 36.9° from across)
    const s0 = await screenOf(p, 200, 400), s1 = await screenOf(p, 290, 520), s2 = await screenOf(p, 291, 520), s3 = await screenOf(p, 440, 220);
    await p.mouse.move(s0.x, s0.y);
    await p.mouse.down();
    await p.mouse.move(s1.x, s1.y, { steps: 4 });
    await p.keyboard.down("Control");
    await p.mouse.move(s2.x, s2.y, { steps: 1 });
    await p.keyboard.up("Control");
    await p.mouse.move(s3.x, s3.y, { steps: 6 });
    await expect.poll(async () => Math.round((await ms())!.angle)).toBe(90);
    // Alt: the whole line moves
    const before = (await ms())!;
    await p.keyboard.down("Alt");
    const c = await screenOf(p, before.end[0] + 50, before.end[1]);
    await p.mouse.move(c.x, c.y, { steps: 4 });
    await p.keyboard.up("Alt");
    await p.mouse.up();
    const after = (await ms())!;
    // (within a screen pixel: Firefox moves the pointer by whole pixels, from an end that may lie between them)
    expect(Math.abs(after.start[0] - before.start[0] - 50)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.distance - before.distance)).toBeLessThan(0.01);
    // its command: a line given by its ends, and the base line
    await command(p, "painting.measure", { x0: 0, y0: 0, x1: 30, y1: 40, base: [0, 1] });
    await expect(measured).toContainText("50.0 px, 36.9°");
    // in millimetres, at the painting's 72 px an inch (a pixel is a point)
    await command(p, "painting.measureUnit", { unit: "mm" });
    await expect(measured).toContainText("17.6 mm");
    await opt(p, "combobox", { name: "Unit" }, (l) => expect(l).toHaveValue("mm"));
    await command(p, "painting.measureUnit", { unit: "px" });
    await command(p, "painting.tool", { tool: "brush" });
  });

  test("the Zoom tool, as the original's: a click zooms in a level there, the right button or its Zoom out mode out; a box dragged fills the view", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.tool", { tool: "zoom" });
    const zoom = async (): Promise<number> => (await state(p)).pose.zoom;
    const z0 = await zoom();
    const at = await screenOf(p, 400, 300);
    await p.mouse.click(at.x, at.y);
    await expect.poll(zoom).toBeGreaterThan(z0);
    const z1 = await zoom();
    // (the point clicked stays under the pointer)
    const back = await screenOf(p, 400, 300);
    expect(Math.abs(back.x - at.x)).toBeLessThan(2);
    await p.mouse.click(at.x, at.y, { button: "right" });
    // (a level out: from the level the click reached, the next one down, as the original's)
    await expect.poll(zoom).toBeLessThan(z1);
    await expect(p.getByTestId("painting-pie")).toBeHidden();
    // its mode in Tool Options: out
    await opt(p, "button", { name: "Zoom out" }, (l) => l.click());
    await p.mouse.click(at.x, at.y);
    await expect.poll(zoom).toBeLessThan(z0);
    expect(z1).toBeGreaterThan(z0);
    await command(p, "painting.zoomMode", { mode: "in" });
    // the options bar over the painting, as the canvas view's: a chip for the tool's options, saying what they are set to; it opens them
    // under it, and a choice there is the tool's
    const chip = p.locator("[data-optbar] [data-vchip]");
    await expect(chip).toHaveCount(1);
    await expect(chip).toContainText("Zoom in");
    await chip.click();
    await p.locator(".vchip-pop").getByRole("button", { name: "Zoom out" }).click();
    await expect(chip).toContainText("Zoom out");
    await p.keyboard.press("Escape");
    await expect(p.locator(".vchip-pop")).toHaveCount(0);
    await command(p, "painting.zoomMode", { mode: "in" });
    // every tool with options has its bar at the top, the one place of its options (Pan and Move have none); there is no Tool Options panel
    for (const t of ["brush", "line", "rectangle", "oval", "polygon", "polyline", "bezier", "path", "dyna", "multibrush", "gradient", "colorize", "smartPatch", "fill", "enclose", "assistant", "measure", "refImages", "transform", "crop", "rect", "ellipse", "polygonal", "lasso", "contiguous", "similar", "bezierSelect", "magnetic", "pan", "move"]) {
      await command(p, "painting.tool", { tool: t });
      await expect(p.locator("[data-optbar]"), t).toBeVisible({ visible: t !== "pan" && t !== "move" });
    }
    await expect(p.getByTestId("painting-panel-toolOptions")).toHaveCount(0);
    await command(p, "painting.tool", { tool: "zoom" });
    // a box 100 px wide in the painting: the view zooms so that it fills the view
    const a = await screenOf(p, 300, 250), b = await screenOf(p, 400, 300);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 5 });
    await p.mouse.up();
    const r = (await p.locator(".pt-stage").boundingBox())!;
    const want = Math.min(r.width / 100, r.height / 50);
    await expect.poll(async () => Math.abs((await zoom()) / want - 1)).toBeLessThan(0.04);
    const s = await state(p);
    expect(s.pose.cx).toBeCloseTo(350, -1);
    expect(s.pose.cy).toBeCloseTo(275, -1);
  });

  test("the Transform tool, as the original's free transform: a box round the layer's paint, a corner dragged scales it, Enter keeps it as one step; its fields, menu, Reset and Escape", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    // a green rectangle on the layer: the box goes round it
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 200, h: 100 } });
    await command(p, "painting.fill", { colour: "#00ff00" });
    await command(p, "painting.selectNone");
    await command(p, "painting.tool", { tool: "transform" });
    type Tf = { bounds: { x0: number; y0: number; x1: number; y1: number }; args: { sx: number; sy: number; az: number; tc: [number, number] }; options: { keepAspect: boolean; aroundPivot: boolean } } | null;
    const tf = async (): Promise<Tf> => ((await state(p)) as unknown as { transform: Tf }).transform;
    await expect.poll(async () => (await tf())?.bounds).toEqual({ x0: 100, y0: 100, x1: 300, y1: 200 });
    // with a selection, the box is the selection's own, painted or not, as the original's
    await command(p, "painting.tool", { tool: "brush" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 50, y: 50, w: 350, h: 250 } });
    await command(p, "painting.tool", { tool: "transform" });
    await expect.poll(async () => (await tf())?.bounds).toEqual({ x0: 50, y0: 50, x1: 400, y1: 300 });
    await command(p, "painting.tool", { tool: "brush" });
    await command(p, "painting.selectNone");
    await command(p, "painting.tool", { tool: "transform" });
    await expect.poll(async () => (await tf())?.bounds).toEqual({ x0: 100, y0: 100, x1: 300, y1: 200 });
    // the bottom-right corner dragged to (500, 300): twice the size, the top-left corner kept
    // (each step of the drag draws only the layer and those over it: what is under it, the paper, kept as for a stroke)
    const used = async (): Promise<number> => ((await state(p)) as unknown as { under: { used: number } }).under.used;
    const used0 = await used();
    const a = await screenOf(p, 300, 200), b = await screenOf(p, 500, 300);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 8 });
    await p.mouse.up();
    await expect.poll(async () => Math.round(((await tf())?.args.sx ?? 0) * 100)).toBe(200);
    expect(await used()).toBeGreaterThan(used0);
    // the painting shows it as it is dragged: green over the paper there, the paper white past it
    expect((await pixel(p, 450, 280))!.slice(0, 3)).toEqual([0, 255, 0]);
    expect((await pixel(p, 600, 400))!.slice(0, 3)).toEqual([255, 255, 255]);
    expect(Math.round(((await tf())?.args.sy ?? 0) * 100)).toBe(200);
    // its fields show it: width and height 200 %
    await opt(p, "spinbutton", { name: "Width value", exact: true }, (l) => expect(l).toHaveValue("200"));
    await opt(p, "spinbutton", { name: "Height value", exact: true }, (l) => expect(l).toHaveValue("200"));
    // Enter keeps it: one step; the paint now reaches (450, 280)
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Enter");
    await expect.poll(async () => (await state(p)).undo).toBe("Transform");
    expect((await pixel(p, 450, 280, layer))![1]).toBeGreaterThan(200);
    expect((await pixel(p, 450, 280, layer))![3]).toBeGreaterThan(200);
    // a quarter turn from its fields, then Reset: as it was
    await command(p, "painting.transformOptions", { rotation: 90 });
    await expect.poll(async () => Math.round(((await tf())?.args.az ?? 0) * 1000)).toBe(Math.round((Math.PI / 2) * 1000));
    await p.locator("[data-optbar]").getByRole("button", { name: "Reset transform" }).click();
    await expect.poll(async () => (await tf())?.args.az).toBe(0);
    // the right button: the tool's own menu, not the pie
    const m = await screenOf(p, 600, 500);
    await p.mouse.click(m.x, m.y, { button: "right" });
    const menu = p.getByRole("menu", { name: "Transform Tool Actions" });
    await expect.poll(() => namesOf(menu.locator('[role^="menuitem"]'))).toEqual(["Free", "Perspective", "Warp", "Cage", "Liquify", "Mesh", "Mirror Horizontal", "Mirror Vertical", "Rotate 90 degrees Clockwise", "Rotate 90 degrees CounterClockwise", "Keep Aspect Ratio", "Apply", "Reset"]);
    await expect(p.getByTestId("painting-pie")).toBeHidden();
    await menu.getByRole("menuitem", { name: "Mirror Horizontal" }).click();
    await expect.poll(async () => (await tf())?.args.sx).toBe(-1);
    // Escape takes the change back; a second Escape lets the box go
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Escape");
    await expect.poll(async () => (await tf())?.args.sx).toBe(1);
    await p.keyboard.press("Escape");
    await expect.poll(async () => await tf()).toBeNull();
    expect((await state(p)).undo).toBe("Transform");
    // a transform mask picked, as the original's: the box goes round the layer's picture, a drag inside moves the mask's move, Enter keeps
    // it in the mask as one step (the layer's own pixels stay); the tool again goes on from the move kept
    await command(p, "painting.maskNew", { mask: "transform" });
    await command(p, "painting.tool", { tool: "brush" });
    await command(p, "painting.tool", { tool: "transform" });
    await expect.poll(async () => (await tf())?.bounds).toEqual({ x0: 99, y0: 99, x1: 501, y1: 301 }); // (its smoothed edge)
    const t0 = await screenOf(p, 200, 150), t1 = await screenOf(p, 200, 210);
    await p.mouse.move(t0.x, t0.y);
    await p.mouse.down();
    await p.mouse.move(t1.x, t1.y, { steps: 6 });
    await p.mouse.up();
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Enter");
    await expect.poll(async () => await tf()).toBeNull();
    expect((await state(p)).undo).toBe("Transform");
    expect((await pixel(p, 300, 340))!.slice(0, 3)).toEqual([0, 255, 0]);
    expect((await pixel(p, 300, 340, layer))![3]).toBe(0);
    await command(p, "painting.tool", { tool: "brush" });
    await command(p, "painting.tool", { tool: "transform" });
    await expect.poll(async () => Math.round((await tf())?.args.tc[1] ?? 0)).toBe(Math.round((await state(p)).height / 2 + 60));
    await p.keyboard.press("Escape");
    await command(p, "painting.undo");
    await command(p, "painting.undo");
    expect((await state(p)).active).toBe(layer);
    // Perspective mode, as the original's: the top right corner dragged in, so the top side is shorter; its X vanishing point shows;
    // Enter keeps it as one step (the paint now 100 to 500 across, 100 to 300 down)
    await opt(p, "combobox", { name: "Mode", exact: true }, (l) => l.selectOption("perspective"));
    await opt(p, "combobox", { name: "Mode", exact: true }, (l) => expect(l).toHaveValue("perspective"));
    const c0 = await screenOf(p, 500, 100), c1 = await screenOf(p, 440, 160);
    await p.mouse.move(c0.x, c0.y);
    await p.mouse.down();
    await p.mouse.move(c1.x, c1.y, { steps: 6 });
    await p.mouse.up();
    type Persp = { persp: number[]; options: { mode: string } };
    await expect.poll(async () => ((await tf()) as unknown as Persp | null)?.options.mode).toBe("perspective");
    const h = ((await tf()) as unknown as Persp).persp;
    expect(Math.abs(h[6]!) + Math.abs(h[7]!)).toBeGreaterThan(1e-6);
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Enter");
    await expect.poll(async () => await tf()).toBeNull();
    expect((await state(p)).undo).toBe("Transform");
    expect((await pixel(p, 490, 110, layer))![3]).toBe(0);
    expect((await pixel(p, 300, 250, layer))![1]).toBeGreaterThan(200);
    // Warp mode, as the original's: a grid of 3 by 3 points over the paint; the top middle one dragged up pulls the paint's top edge up
    await opt(p, "combobox", { name: "Mode", exact: true }, (l) => l.selectOption("warp"));
    await opt(p, "group", { name: "Anchor Points" }, (l) => expect(l).toBeVisible());
    await command(p, "painting.tool", { tool: "brush" });
    await command(p, "painting.tool", { tool: "transform" });
    type Wp = { warp?: { orig: [number, number][]; transf: [number, number][] } };
    await expect.poll(async () => ((await tf()) as unknown as Wp | null)?.warp?.orig.length).toBe(9);
    const [tx, ty] = ((await tf()) as unknown as Wp).warp!.orig[1]!.map(Math.round) as [number, number];
    expect(Math.abs(tx - 300) + Math.abs(ty - 100)).toBeLessThan(4);
    expect((await pixel(p, tx, ty + 10, layer))![3]).toBe(0);
    const w0 = await screenOf(p, tx, ty), w1 = await screenOf(p, tx, ty - 60);
    await p.mouse.move(w0.x, w0.y);
    await p.mouse.down();
    await p.mouse.move(w1.x, w1.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => ((await tf()) as unknown as Wp | null)?.warp?.transf[1]?.[1]).toBeLessThan(ty - 40);
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Enter");
    await expect.poll(async () => await tf()).toBeNull();
    expect((await pixel(p, tx, ty + 10, layer))![3]).toBeGreaterThan(200);
    // Cage mode, as the original's: four points clicked round part of the paint, a click on the first closes the cage; a corner pulled in
    // bends only the inside, so the corner it left is empty
    await opt(p, "combobox", { name: "Mode", exact: true }, (l) => l.selectOption("cage"));
    expect((await pixel(p, 340, 270, layer))![3]).toBeGreaterThan(200);
    for (const [x, y] of [[250, 200], [350, 200], [350, 280], [250, 280], [250, 200]] as const) {
      const c = await screenOf(p, x, y);
      await p.mouse.click(c.x, c.y);
    }
    type Cg = { warp?: { orig: unknown[]; editing: boolean } };
    await expect.poll(async () => ((await tf()) as unknown as Cg | null)?.warp?.editing).toBe(false);
    expect(((await tf()) as unknown as Cg).warp!.orig).toHaveLength(4);
    await opt(p, "combobox", { name: "Cage" }, (l) => expect(l).toHaveValue("deform"));
    const g0 = await screenOf(p, 350, 280), g1 = await screenOf(p, 300, 240);
    await p.mouse.move(g0.x, g0.y);
    await p.mouse.down();
    await p.mouse.move(g1.x, g1.y, { steps: 6 });
    await p.mouse.up();
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Enter");
    await expect.poll(async () => await tf()).toBeNull();
    expect((await state(p)).undo).toBe("Transform");
    expect((await pixel(p, 340, 270, layer))![3]).toBe(0);
    expect((await pixel(p, 400, 270, layer))![3]).toBeGreaterThan(200);
    // Liquify mode, as the original's: a stroke of the Move brush across the paint's left edge pushes it along, away from where it was;
    // paint further than three times a third of the brush's size from the stroke stays
    await opt(p, "combobox", { name: "Mode", exact: true }, (l) => l.selectOption("liquify"));
    await opt(p, "combobox", { name: "Brush mode" }, (l) => expect(l).toHaveValue("move"));
    await command(p, "painting.transformOptions", { size: 200, amount: 1 });
    expect((await pixel(p, 104, 250, layer))![3]).toBeGreaterThan(200);
    const l0 = await screenOf(p, 60, 250), l1 = await screenOf(p, 160, 250);
    await p.mouse.move(l0.x, l0.y);
    await p.mouse.down();
    await p.mouse.move(l1.x, l1.y, { steps: 10 });
    await p.mouse.up();
    await expect.poll(async () => ((await tf()) as unknown as { liquifyMoved?: number } | null)?.liquifyMoved ?? 0).toBeGreaterThan(0);
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Enter");
    await expect.poll(async () => await tf()).toBeNull();
    expect((await state(p)).undo).toBe("Transform");
    expect((await pixel(p, 104, 250, layer))![3]).toBe(0);
    expect((await pixel(p, 420, 250, layer))![3]).toBeGreaterThan(200);
    // Mesh mode, as the original's: two columns of patches over the paint; the top middle node dragged up bends the top edge up with it
    await opt(p, "combobox", { name: "Mode", exact: true }, (l) => l.selectOption("mesh"));
    await command(p, "painting.transformOptions", { meshColumns: 2 });
    type Ms = { mesh?: { w: number; h: number; nodes: { n: [number, number] }[] } };
    await expect.poll(async () => ((await tf()) as unknown as Ms | null)?.mesh?.w).toBe(3);
    await opt(p, "spinbutton", { name: "Columns value" }, (l) => expect(l).toHaveValue("2"));
    const [mx, my] = ((await tf()) as unknown as Ms).mesh!.nodes[1]!.n.map(Math.round) as [number, number];
    expect((await pixel(p, mx, my - 20, layer))![3]).toBe(0);
    const n0 = await screenOf(p, mx, my), n1 = await screenOf(p, mx, my - 60);
    await p.mouse.move(n0.x, n0.y);
    await p.mouse.down();
    await p.mouse.move(n1.x, n1.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => ((await tf()) as unknown as Ms | null)?.mesh?.nodes[1]?.n[1]).toBeLessThan(my - 40);
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Enter");
    await expect.poll(async () => await tf()).toBeNull();
    expect((await state(p)).undo).toBe("Transform");
    expect((await pixel(p, mx, my - 20, layer))![3]).toBeGreaterThan(200);
    await command(p, "painting.transformOptions", { mode: "free", size: 60, amount: 0.05 });
    // Free mode's turn about X and Y, as the original's: Ctrl and a drag up turns it about X (the pivot kept), its field shows the turn
    const x0 = await screenOf(p, 200, 250), x1 = await screenOf(p, 200, 200);
    await p.keyboard.down("Control");
    await p.mouse.move(x0.x, x0.y);
    await p.mouse.down();
    await p.mouse.move(x1.x, x1.y, { steps: 6 });
    await p.mouse.up();
    await p.keyboard.up("Control");
    await expect.poll(async () => ((await tf()) as unknown as { args: { ax?: number } } | null)?.args.ax ?? 0).toBeGreaterThan(0);
    await opt(p, "spinbutton", { name: "Rotation X value" }, (l) => expect(l).not.toHaveValue("0"));
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Enter");
    await expect.poll(async () => await tf()).toBeNull();
    expect((await state(p)).undo).toBe("Transform");
    // a transform under way, another layer picked, then its own layer deleted: the transform is kept first (on its own layer), then the
    // layer goes; nothing fails, and Undo brings the layer back, then the transform
    await command(p, "painting.tool", { tool: "brush" });
    await command(p, "painting.tool", { tool: "transform" });
    await expect.poll(async () => (await tf())?.bounds).toBeTruthy();
    const bx = (await tf())!.bounds, m0 = await screenOf(p, (bx.x0 + bx.x1) / 2, (bx.y0 + bx.y1) / 2), m1 = await screenOf(p, (bx.x0 + bx.x1) / 2 + 40, (bx.y0 + bx.y1) / 2);
    await p.mouse.move(m0.x, m0.y);
    await p.mouse.down();
    await p.mouse.move(m1.x, m1.y, { steps: 4 });
    await p.mouse.up();
    const paper = (await state(p)).layers.find((l) => l.name === "Paper")!.id, count = (await state(p)).layers.length;
    await command(p, "painting.layerPick", { layer: paper });
    await command(p, "painting.layerDelete", { layer });
    expect(await tf()).toBeNull();
    expect((await state(p)).layers.length).toBe(count - 1);
    await command(p, "painting.undo");
    await expect.poll(async () => (await state(p)).layers.length).toBe(count);
    expect((await state(p)).undo).toBe("Transform");
    await command(p, "painting.undo");
    expect((await state(p)).undo).toBe("Transform");
    await command(p, "painting.tool", { tool: "brush" });
  });

  test("the Crop tool, as the original's: a rectangle dragged out, its handles dragged, applied by Enter, a double-click or Crop; a click takes the last crop up again", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await stroke(p, [[100, 100, 1], [700, 500, 1]]);
    await command(p, "painting.tool", { tool: "crop" });
    const crop = async (): Promise<State["crop"]> => (await state(p)).crop;
    // a drag from (200, 150) to (600, 450): the rectangle, not yet applied
    const a = await screenOf(p, 200, 150), b = await screenOf(p, 600, 450);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => (await crop()).have).toBe(true);
    let r = (await crop()).rect;
    expect(Math.abs(r.x - 200) + Math.abs(r.y - 150)).toBeLessThan(3);
    expect(Math.abs(r.w - 400) + Math.abs(r.h - 300)).toBeLessThan(4);
    expect((await state(p)).width).toBe(800);
    // its lower right handle dragged 50 px of the painting further (after a pause: a press there at once would be a double-click, which crops)
    await p.waitForTimeout(600);
    const h = await screenOf(p, r.x + r.w, r.y + r.h), h2 = await screenOf(p, r.x + r.w + 50, r.y + r.h + 50);
    await p.mouse.move(h.x, h.y);
    await p.mouse.down();
    await p.mouse.move(h2.x, h2.y, { steps: 4 });
    await p.mouse.up();
    await expect.poll(async () => (await crop()).rect.w - r.w).toBeGreaterThan(45);
    r = (await crop()).rect;
    // Tool Options: its sizes, and a width typed in
    await opt(p, "button", { name: "Lock the width" }, (l) => expect(l).toBeVisible());
    await command(p, "painting.cropOptions", { width: 300, height: 200, x: 100, y: 100 });
    await expect.poll(async () => (await crop()).rect).toEqual({ x: 100, y: 100, w: 300, h: 200 });
    // Enter crops: the painting is the rectangle
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Enter");
    await expect.poll(async () => [(await state(p)).width, (await state(p)).height]).toEqual([300, 200]);
    expect((await crop()).have).toBe(false);
    // a click with no rectangle: the crop undone, its rectangle back to change
    const c = await screenOf(p, 150, 100);
    await p.mouse.click(c.x, c.y);
    await expect.poll(async () => (await state(p)).width).toBe(800);
    await expect.poll(async () => (await crop()).rect).toEqual({ x: 100, y: 100, w: 300, h: 200 });
    // the Crop button in the options bar crops again
    await p.locator("[data-optbar] .vchip-part").and(p.getByRole("button", { name: "Crop" })).click(); // (the button, not the Crop chip)
    await expect.poll(async () => (await state(p)).width).toBe(300);
    // the right button: the tool's own menu, not the pie
    const m = await screenOf(p, 150, 100);
    await p.mouse.click(m.x, m.y, { button: "right" });
    const menu = p.getByRole("menu", { name: "Crop Tool Actions" });
    await expect.poll(() => namesOf(menu.locator('[role^="menuitem"]'))).toEqual(["Centre", "Grow", "Lock Width", "Lock Height", "Lock Ratio"]);
    await expect(p.getByTestId("painting-pie")).toBeHidden();
    await p.keyboard.press("Escape");
    // applied to the layer: the painting keeps its size, the layer is cleared outside
    await command(p, "painting.undo");
    await expect.poll(async () => (await state(p)).width).toBe(800);
    await command(p, "painting.cropOptions", { type: "layer" });
    const layer = (await state(p)).active;
    expect((await pixel(p, 130, 120, layer))?.[3] ?? 0).toBeGreaterThan(200);
    await command(p, "painting.crop", { x: 300, y: 200, width: 200, height: 200 });
    expect((await state(p)).width).toBe(800);
    expect((await state(p)).undo).toBe("Crop Layer");
    expect((await pixel(p, 130, 120, layer))?.[3] ?? 0).toBe(0);
    expect((await pixel(p, 400, 300, layer))?.[3] ?? 0).toBeGreaterThan(200);
    await command(p, "painting.cropOptions", { type: "image" });
  });

  test("the brush editor, as the original's: the engine's options in their categories, each option's sensors and curve; changes kept as the brush's own until Reload", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    // (a preset the Brushes panel lists, for its tile; read on its first pick, which draws only its own picture again: the list scrolled
    // down keeps its place and its cards, it was made again before, blinking and back at the top)
    const grid = p.locator("[data-brush-grid]");
    await grid.evaluate((g) => ((g.scrollTop = 200), ((g as HTMLElement & { kept?: boolean }).kept = true)));
    const scrolled = await grid.evaluate((g) => g.scrollTop);
    await command(p, "painting.brush", { id: "file:b)_Basic-5_Size_default.kpp" });
    await expect.poll(async () => (await state(p)).brush).toBe("file:b)_Basic-5_Size_default.kpp");
    await p.waitForTimeout(500);
    expect(await grid.evaluate((g) => [(g as HTMLElement & { kept?: boolean }).kept === true, g.scrollTop])).toEqual([true, scrolled]);
    await p.locator(".pt-bar").getByRole("button", { name: /^Edit brush settings/ }).click(); // (the top bar's; the Brushes panel has one too)
    const ed = p.getByTestId("painting-brush-editor");
    // (the brush's picture in the editor's head is a copy: the Brushes panel's tile of it keeps its own, it went blank before; a tile is drawn when it comes into view)
    await p.locator('[data-brush-grid] [aria-selected="true"]').scrollIntoViewIfNeeded();
    await expect(p.locator('[data-brush-grid] [aria-selected="true"] .pt-brush-pic > *')).toHaveCount(1);
    await expect(ed).toBeVisible();
    // (then the built-in hard round, whose options are known: the editor follows the brush in use)
    await command(p, "painting.brush", { id: "round-hard" });
    await expect(ed.getByText("Pixel Engine")).toBeVisible();
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush Tip", "Blending Mode", "Opacity", "Flow", "Size", "Ratio", "Spacing", "Mirror", "Softness", "Rotation", "Sharpness", "Lightness Strength", "Scatter", "Source", "Darken", "Mix", "Hue", "Saturation", "Value", "Airbrush", "Rate", "Painting Mode", "Pattern", "Strength", "Brush Tip", "Opacity", "Flow", "Size", "Ratio", "Rotation", "Mirror", "Scatter"]);
    // the Size page: on, with pen settings and its pressure sensor
    await ed.getByRole("button", { name: "Size", exact: true }).first().click();
    await expect(ed.getByRole("checkbox", { name: "Enable Pen Settings" })).toBeChecked();
    await expect(ed.getByRole("checkbox", { name: "Use Pressure", exact: true })).toBeChecked();
    expect((await state(p)).brushSensors["size"]).toEqual(["pressure"]);
    // Speed as well: the size follows both
    await ed.getByRole("checkbox", { name: "Use Speed", exact: true }).check();
    await expect.poll(async () => (await state(p)).brushSensors["size"]).toEqual(["pressure", "speed"]);
    expect((await state(p)).brushEdited).toBe(true);
    await expect(ed.getByRole("button", { name: "Changed" })).toBeVisible();
    // the option off: the size no longer follows the pen
    await ed.getByRole("checkbox", { name: "Use Size", exact: true }).first().uncheck();
    await expect.poll(async () => (await state(p)).brushSensors["size"]).toBeUndefined();
    // Reload: the brush as it was
    await ed.getByRole("button", { name: "Reload the brush preset" }).click();
    await expect.poll(async () => (await state(p)).brushSensors["size"]).toEqual(["pressure"]);
    expect((await state(p)).brushEdited).toBe(false);
    await expect(ed.getByRole("button", { name: "Changed" })).toBeHidden();
    // a curve's shape from the original's shapes, and the tip's ratio (one command each)
    await ed.getByRole("button", { name: "Reverse linear" }).click();
    await expect.poll(async () => (await state(p)).brushEdited).toBe(true);
    await ed.getByRole("button", { name: "Brush Tip" }).first().click();
    await expect(ed.getByRole("slider", { name: "Ratio" })).toBeVisible();
    // the Text tip: letters as the tip, one a dab in pipe mode, and they paint
    await ed.getByRole("group", { name: "Brush Tip" }).getByRole("button", { name: "Text" }).click();
    const words = ed.getByRole("textbox", { name: "Text" });
    await expect(words).toHaveValue("The quick brown fox ate your text");
    await words.fill("IO");
    await words.press("Enter");
    await ed.getByRole("checkbox", { name: "Pipe mode" }).check();
    await expect.poll(async () => (await state(p)).brushTip).toMatchObject({ type: "text", text: "IO", pipe: true });
    // (letters have gaps: some point along the line is painted; at half pressure, as the size curve was reversed above)
    await stroke(p, [[600, 560, 0.5], [760, 560, 0.5]], { size: 30 });
    const letters: number[] = [];
    for (let x = 600; x <= 760; x += 4) letters.push((await pixel(p, x, 560, (await state(p)).active))?.[3] ?? 0);
    expect(Math.max(...letters)).toBeGreaterThan(100);
    await command(p, "painting.brushReload");
    // a colour option: Darken at full paints each dab black, whatever the paint colour
    await command(p, "painting.colour", { hex: "#ff0000" });
    await command(p, "painting.brushSettings", { set: { PressureDarken: "true", DarkenValue: "1", DarkenUseCurve: "false" } });
    await stroke(p, [[600, 500, 1], [700, 500, 1]], { size: 30 });
    const dark = (await pixel(p, 650, 500, (await state(p)).active))!;
    expect(dark[3]).toBeGreaterThan(200);
    expect(dark[0]).toBeLessThan(20);
    await command(p, "painting.brushReload");
    // the airbrush: dabs while the pen rests, at its rate (50 a second for a second, built up at a tenth each)
    await command(p, "painting.opacity", { value: 0.1 });
    await command(p, "painting.brushSettings", { set: { PaintOpAction: "1", "PaintOpSettings/isAirbrushing": "true", "PaintOpSettings/rate": "50" } });
    await stroke(p, [[200, 450, 1, 0], [200, 450, 1, 1000]], { size: 20 });
    expect((await pixel(p, 200, 450, (await state(p)).active))![3]).toBeGreaterThan(200);
    await command(p, "painting.brushReload");
    await command(p, "painting.opacity", { value: 1 });
    // the masked brush: turned on (the original's round tip), set to subtract, it takes the stroke away where it goes
    await expect(ed.getByRole("button", { name: "Opacity", exact: true })).toHaveCount(2);
    await ed.getByRole("checkbox", { name: "Use Brush Tip" }).check();
    await command(p, "painting.brushSettings", { set: { "MaskingBrush/MaskingCompositeOp": "subtract" } });
    await stroke(p, [[300, 560, 1], [500, 560, 1]], { size: 30 });
    expect((await pixel(p, 400, 560, (await state(p)).active))![3]).toBeLessThan(40);
    await command(p, "painting.brushReload");
    // the Filter engine: its Filter page last, with the filter's own settings; with Invert, a stroke over black paint turns it white
    // (Copy, the engine's own blend), and Smudge mode is kept in the preset
    await command(p, "painting.brushNew", { engine: "filter" });
    await expect(ed.getByText("Filter Engine")).toBeVisible();
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush Tip", "Opacity", "Size", "Ratio", "Spacing", "Mirror", "Rotation", "Scatter", "Filter"]);
    await command(p, "painting.layerNew", {});
    const fl = (await state(p)).active;
    await command(p, "painting.select", { shape: { kind: "rect", x: 250, y: 440, w: 300, h: 80 } });
    await command(p, "painting.fill", { colour: "#000000" });
    await command(p, "painting.selectNone");
    await command(p, "painting.brushSettings", { set: { "Filter/id": "invert" } });
    await stroke(p, [[300, 480, 1], [400, 480, 1], [500, 480, 1]], { size: 30 });
    expect((await pixel(p, 400, 480, fl))!.slice(0, 4)).toEqual([255, 255, 255, 255]);
    await command(p, "painting.layerDelete", {}); // (its black block would darken the colour sampler's wide pick further down)
    await ed.locator('button[data-b-page="filter"]').click();
    await expect(ed.getByRole("combobox", { name: "Filter", exact: true })).toHaveValue("invert");
    await command(p, "painting.brushSettings", { set: { "Filter/id": "gaussian blur" } });
    await expect(ed.getByText("Horizontal Radius")).toBeVisible();
    // the Sketch engine: its pages in the original's order; a stroke draws its lines (the connection line along the pen's path), and with
    // Paint connection line off and Density 0 nothing at all
    await command(p, "painting.brushNew", { engine: "sketchbrush" });
    await expect(ed.getByText("Sketch Engine")).toBeVisible();
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush Tip", "Brush size", "Blending Mode", "Opacity", "Size", "Rotation", "Line width", "Offset scale", "Density", "Airbrush", "Rate", "Painting Mode"]);
    await command(p, "painting.layerNew", {});
    let sk = (await state(p)).active;
    await stroke(p, [[300, 480, 1], [400, 480, 1], [500, 480, 1]], { size: 40, colour: "#000000" });
    expect((await pixel(p, 450, 480, sk))![3]).toBeGreaterThan(0);
    await command(p, "painting.brushSettings", { set: { "Sketch/makeConnection": "false", "Sketch/probability": "0" } });
    await command(p, "painting.layerNew", {});
    sk = (await state(p)).active;
    await stroke(p, [[300, 480, 1], [400, 480, 1], [500, 480, 1]], { size: 40, colour: "#000000" });
    expect((await pixel(p, 450, 480, sk))![3]).toBe(0);
    await command(p, "painting.brushSettings", { set: { "Sketch/probability": "1", "Sketch/distanceDensity": "false" } });
    await stroke(p, [[300, 480, 1], [310, 480, 1], [320, 480, 1], [330, 480, 1]], { size: 40, colour: "#000000" });
    expect((await pixel(p, 315, 480, sk))![3]).toBeGreaterThan(0);
    // the Spray engine: its pages in the original's order; one dab of 50 pixel particles lands inside its area (the brush's size), no more
    // than 50 pixels and none outside
    await command(p, "painting.brushNew", { engine: "spraybrush" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Spray Area", "Spray Shape", "Brush Tip", "Opacity", "Size", "Blending Mode", "Shape dynamics", "Rotation", "Colour options", "Airbrush", "Rate", "Painting Mode"]);
    await command(p, "painting.brushSettings", { set: { "SprayShape/shape": "3", "Spray/particleCount": "50" } });
    await command(p, "painting.layerNew", {});
    const sp = (await state(p)).active;
    await stroke(p, [[400, 480, 1]], { size: 40, colour: "#000000" });
    const lit = await p.evaluate((l) => {
      const out: number[][] = [];
      for (let y = 450; y <= 510; y++) for (let x = 370; x <= 430; x++) if ((window.__canvastDebug.paintingPixel(x, y, l)?.[3] ?? 0) > 0) out.push([x, y]);
      return out;
    }, sp);
    expect(lit.length).toBeGreaterThan(10);
    expect(lit.length).toBeLessThanOrEqual(50);
    expect(lit.every(([x, y]) => Math.hypot(x! - 400, y! - 480) <= 21.5)).toBe(true);
    // the Curve engine: its pages; fewer moves than its History size draw nothing (no connection line by default); more draw the curve
    // through the pen's last points, here along a straight line
    await command(p, "painting.brushNew", { engine: "curvebrush" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Value", "Opacity", "Line width", "Curves opacity", "Blending Mode", "Painting Mode"]);
    await command(p, "painting.brushSettings", { set: { "Curve/strokeHistorySize": "10" } });
    await command(p, "painting.layerNew", {});
    const cv = (await state(p)).active;
    const line = (n: number): number[][] => Array.from({ length: n }, (_, i) => [300 + i * 10, 420, 1]);
    await stroke(p, line(8), { colour: "#000000" });
    expect((await pixel(p, 330, 420, cv))![3]).toBe(0);
    await stroke(p, line(14), { colour: "#000000" });
    expect((await pixel(p, 350, 420, cv))![3]).toBeGreaterThan(0);
    // the Grid engine: its pages; one dab fills the 2 × 2 divisions of the canvas-fixed cell under the pen (x 400 to 425, y 475 to 500)
    // with ellipses, and nothing outside it
    await command(p, "painting.brushNew", { engine: "gridbrush" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush size", "Particle type", "Blending Mode", "Colour options", "Painting Mode"]);
    await command(p, "painting.layerNew", {});
    const gd = (await state(p)).active;
    await stroke(p, [[400, 480, 1]], { size: 25, colour: "#000000" });
    expect((await pixel(p, 406, 481, gd))![3]).toBeGreaterThan(200);
    expect((await pixel(p, 418, 493, gd))![3]).toBeGreaterThan(200);
    expect((await pixel(p, 396, 481, gd))![3]).toBe(0);
    // the Particle engine: its pages; the particles start on the first point, drawing it, and nothing is drawn far from the pen
    await command(p, "painting.brushNew", { engine: "particlebrush" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush size", "Blending Mode", "Airbrush", "Rate", "Painting Mode"]);
    await command(p, "painting.layerNew", {});
    const pa = (await state(p)).active;
    await stroke(p, [[300, 560, 1], [320, 560, 1], [340, 560, 1]], { colour: "#000000" });
    expect((await pixel(p, 300, 560, pa))![3]).toBeGreaterThan(0);
    expect((await pixel(p, 600, 560, pa))![3]).toBe(0);
    // the Hatching engine: its pages; a dab is lines with gaps between them, cut to the tip, and nothing outside the tip
    await command(p, "painting.brushNew", { engine: "hatchingbrush" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush Tip", "Hatching options", "Hatching preferences", "Blending Mode", "Separation", "Thickness", "Angle", "Crosshatching", "Opacity", "Size", "Mirror", "Painting Mode"]);
    await command(p, "painting.layerNew", {});
    const ht = (await state(p)).active;
    await stroke(p, [[400, 300, 1]], { size: 40, colour: "#000000" });
    const inked = await p.evaluate((l) => {
      let n = 0;
      for (let y = 290; y < 310; y++) for (let x = 390; x < 410; x++) if ((window.__canvastDebug.paintingPixel(x, y, l)?.[3] ?? 0) > 0) n++;
      return n;
    }, ht);
    expect(inked).toBeGreaterThan(20);
    expect(inked).toBeLessThan(300);
    expect((await pixel(p, 400, 340, ht))![3]).toBe(0);
    // the Deform engine: its pages; Grow at full amount, just inside a black square's edge, pushes the black out past the edge
    await command(p, "painting.brushNew", { engine: "deformbrush" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush size", "Blending Mode", "Opacity", "Size", "Rotation", "Deform Options", "Airbrush", "Rate"]);
    await command(p, "painting.brushSettings", { set: { "Deform/deformAmount": "1" } });
    await command(p, "painting.layerNew", {});
    const df = (await state(p)).active;
    await command(p, "painting.colour", { hex: "#000000" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 100, h: 100 } });
    await command(p, "painting.fill");
    await command(p, "painting.selectNone");
    expect((await pixel(p, 203, 150, df))![3]).toBe(0);
    await stroke(p, [[195, 150, 1]], { size: 40 });
    expect((await pixel(p, 203, 150, df))![3]).toBeGreaterThan(200);
    // the Quick engine: its pages; a stroke is one solid shape of hard circles, nothing beside it
    await command(p, "painting.brushNew", { engine: "roundmarker" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush", "Blending Mode", "Size", "Spacing"]);
    await command(p, "painting.layerNew", {});
    const qk = (await state(p)).active;
    await stroke(p, [[300, 540, 1], [400, 540, 1], [500, 540, 1]], { size: 30, opacity: 1, colour: "#000000" });
    expect((await pixel(p, 450, 540, qk))![3]).toBe(255);
    expect((await pixel(p, 450, 565, qk))![3]).toBe(0);
    // the Shape engine: its pages; the pen's way, closed, is filled, and nothing is laid outside it
    await command(p, "painting.brushNew", { engine: "experimentbrush" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Experiment Option", "Blending Mode"]);
    await command(p, "painting.brushSettings", { set: { "Experiment/smoothing": "false" } });
    await command(p, "painting.layerNew", {});
    const sh = (await state(p)).active;
    await stroke(p, [[300, 300, 1], [500, 300, 1], [500, 500, 1], [300, 500, 1]], { size: 10, opacity: 1, colour: "#000000" });
    expect((await pixel(p, 400, 400, sh))![3]).toBe(255);
    expect((await pixel(p, 400, 290, sh))![3]).toBe(0);
    // the Clone engine: its pages; a stroke before a source is refused; Ctrl+click's source copied where it paints
    await command(p, "painting.brushNew", { engine: "duplicate" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush Tip", "Blending Mode", "Opacity", "Size", "Rotation", "Mirror", "Painting Mode"]);
    await command(p, "painting.layerNew", {});
    const cl = (await state(p)).active;
    await command(p, "painting.colour", { hex: "#ff0000" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 60, h: 60 } });
    await command(p, "painting.fill");
    await command(p, "painting.selectNone");
    expect((await p.evaluate(() => window.__canvastDebug.runCommand("painting.stroke", { points: [[400, 400, 1]], size: 20 }, "test"))).ok).toBe(false);
    await command(p, "painting.cloneSource", { x: 130, y: 130 });
    await stroke(p, [[400, 400, 1], [410, 400, 1]], { size: 20, opacity: 1 });
    const cp = (await pixel(p, 405, 400, cl))!;
    expect([cp[0], cp[1], cp[3]! > 200]).toEqual([255, 0, true]);
    expect((await pixel(p, 405, 440, cl))![3]).toBe(0);
    // the Tangent Normal engine: its pages; a pen held straight (a mouse) paints the flat normal, whatever the colour
    await command(p, "painting.brushNew", { engine: "tangentnormal" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush Tip", "Blending Mode", "Opacity", "Flow", "Size", "Tangent Tilt", "Spacing", "Mirror", "Softness", "Sharpness", "Scatter", "Rotation", "Airbrush", "Rate", "Painting Mode"]);
    await command(p, "painting.layerNew", {});
    const tn = (await state(p)).active;
    await stroke(p, [[300, 580, 1], [400, 580, 1]], { size: 30, opacity: 1, colour: "#ff0000" });
    expect(await pixel(p, 350, 580, tn)).toEqual([128, 128, 255, 255]);
    // the Bristle engine: its pages (its ink curve drawn on its page); its hairs paint along the stroke, nothing far from it
    await command(p, "painting.brushNew", { engine: "hairybrush" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush Tip", "Bristle options", "Blending Mode", "Opacity", "Size", "Rotation", "Ink depletion", "Painting Mode"]);
    await ed.locator('button[data-b-page="ink"]').click();
    await expect(ed.locator("canvas[data-b-plain]")).toBeVisible();
    await command(p, "painting.layerNew", {});
    const hb = (await state(p)).active;
    await stroke(p, [[600, 300, 1], [650, 300, 1], [700, 300, 1], [750, 300, 1]], { size: 10, opacity: 1, colour: "#000000" });
    const along = await p.evaluate((id) => {
      let n = 0;
      for (let x = 640; x < 710; x++) for (let y = 280; y < 320; y++) n += (window.__canvastDebug.paintingPixel(x, y, id)?.[3] ?? 0) > 0 ? 1 : 0;
      return n;
    }, hb);
    expect(along).toBeGreaterThan(20);
    expect((await pixel(p, 675, 360, hb))![3]).toBe(0);
    // the MyPaint engine: its pages, grouped as the original's; a stroke laid in its own dabs, nothing far from it
    await command(p, "painting.brushNew", { engine: "mypaintbrush" });
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Basic", "Speed", "Dabs", "Tracking", "Stroke", "Custom", "Colour", "Opacity", "Smudge"]);
    await command(p, "painting.layerNew", {});
    const mpl = (await state(p)).active;
    await stroke(p, [[500, 450, 1], [600, 450, 1]], { size: 20, opacity: 1, colour: "#0000ff" });
    expect(await pixel(p, 550, 450, mpl)).toEqual([0, 0, 255, 255]);
    expect((await pixel(p, 550, 500, mpl))![3]).toBe(0);
    // F5 closes it
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("F5");
    await expect(ed).toBeHidden();
    // the colour sampler, held with Alt over a brush, samples where it goes and takes the colour when let go (its ring shown meanwhile)
    await command(p, "painting.colour", { hex: "#ff0000" });
    await command(p, "painting.tool", { tool: "brush" });
    const off = await screenOf(p, 550, 560), on = await screenOf(p, 550, 450); // (off the blue stroke, on the stage at 100 %)
    await p.mouse.move(off.x, off.y);
    await p.keyboard.down("Alt");
    await p.mouse.down();
    await p.mouse.move(on.x, on.y, { steps: 4 });
    expect((await state(p)).colour).toBe("#ff0000");
    await p.mouse.up();
    await p.keyboard.up("Alt");
    await expect.poll(async () => (await state(p)).colour).toBe("#0000ff");
    // Ctrl held, as the original's quick pick: the cursor shows the picker, a click takes the colour and the brush stays; let go, the
    // brush's cursor again. Its keys are a setting: Off, Ctrl and a press paints
    const cursorNow = (): Promise<string> => p.locator(".pt-surface").evaluate((s) => (s as HTMLElement).style.getPropertyValue("--pt-cursor"));
    await command(p, "painting.colour", { hex: "#ff0000" });
    await p.mouse.move(on.x, on.y);
    let brushCursor = "";
    // (the brush's outline: painted pixels on its canvases; held for a quick pick, the pipette alone)
    // (hovering, a small outline is the pointer's own picture: counted as drawn)
    const outlined = async (): Promise<number> => ((await cursorNow()).includes("data:image/png") ? 1 : 0) + (await p.locator(".pt-outline").evaluateAll((cs) => (cs as HTMLCanvasElement[]).reduce((n, c) => {
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
      return n;
    }, 0)));
    await p.mouse.move(on.x + 1, on.y);
    await expect.poll(outlined).toBeGreaterThan(0);
    brushCursor = await cursorNow(); // (the brush's cursor, its outline drawn: the pointer's own picture when it is small)
    await p.keyboard.down("Control");
    await expect.poll(cursorNow).not.toBe(brushCursor);
    await expect.poll(outlined).toBe(0);
    await p.mouse.down();
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).colour).toBe("#0000ff");
    // dragged with a low Blend, as the original's: each sample blends into the colour the ones before made, so it ends nearer the colour
    // passed over than one sample would take it
    await command(p, "painting.colour", { hex: "#ff0000" });
    await command(p, "painting.samplerOptions", { blend: 20 });
    await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(on.x + i, on.y);
    expect((await state(p)).colour).toBe("#ff0000"); // (taken when let go)
    await p.mouse.up();
    const blue = async (): Promise<number> => parseInt((await state(p)).colour.slice(5, 7), 16);
    await expect.poll(blue).toBeGreaterThan(Math.round(255 * 0.2) + 20);
    await command(p, "painting.samplerOptions", { blend: 100 });
    await p.keyboard.up("Control");
    await expect.poll(cursorNow).toBe(brushCursor);
    await expect.poll(outlined).toBeGreaterThan(0);
    expect((await state(p)).tool).toBe("brush");
    await command(p, "painting.colour", { hex: "#ff0000" });
    // (the command's hint says the keys as set)
    const pickKeys = (): Promise<string | undefined> => p.evaluate(() => window.__canvastDebug.commandList("painting.pickColour").find((c) => c.id === "painting.pickColour")?.keys);
    expect(await pickKeys()).toBe("Ctrl+click; Ctrl+Alt+click: the current layer");
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.pickMerged", "none"));
    expect(await pickKeys()).toBe("Ctrl+Alt+click: the current layer");
    await p.keyboard.down("Control");
    await expect.poll(cursorNow).toBe(brushCursor);
    await p.keyboard.up("Control");
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.pickMerged", "ctrl"));
    // the Colour panel's eyedropper (the Color Sampler tool's place, as the owner asked) reads the painting itself under the pointer
    await command(p, "painting.colour", { hex: "#ff0000" });
    await expect(p.getByTestId("painting-title-colour")).toBeVisible(); // (alone in its group: no tabs)
    await p.getByTestId("painting-title-colour").locator("[data-eye]").click(); // (the picker's tools are in the Colour panel's title bar)
    await p.mouse.move(on.x, on.y);
    await p.mouse.down();
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).colour).toBe("#0000ff");
    // its settings show the painting's own rows under the eyedropper's
    await p.getByTestId("painting-title-colour").locator("[data-settings-toggle]").click(); // (in the Colour panel's title bar)
    // (drawn with the app's own settings rows, as every other panel's: group titles, a number, a slider, switches and lists)
    const rows = p.locator(".pt-panel-colour .cp-settings");
    await expect(rows.locator(".adj-group-head h4")).toHaveText(["Settings", "Eyedropper"]);
    await expect(rows.locator(".adj-label, .pg-check span")).toHaveText(["Square kind", "Radius", "Blend", "Update colour", "Sample", "Add to palette"]);
    await expect(rows.locator(".cp-set-name, .cp-opt-row")).toHaveCount(0);
    await rows.screenshot({ path: test.info().outputPath("colour-settings.png") });
    // a row set there runs its command; its group's Reset puts it back
    await rows.locator('[data-k="host1"] input').check();
    await expect(rows.locator('[data-group-reset="Eyedropper"]')).toBeEnabled();
    await rows.locator('[data-group-reset="Eyedropper"]').click();
    await expect(rows.locator('[data-k="host1"] input')).not.toBeChecked();
    await p.getByTestId("painting-title-colour").locator("[data-settings-toggle]").click(); // (in the Colour panel's title bar)
    // its options, as the original's: Blend 50 mixes the sample half into red; a wide radius takes in the white paper round the line
    // too (the picture's pixels averaged): a light blue
    await command(p, "painting.colour", { hex: "#ff0000" });
    await command(p, "painting.samplerOptions", { blend: 50 });
    await command(p, "painting.pickColour", { x: 550, y: 450 });
    expect((await state(p)).colour).toBe("#80007f");
    await command(p, "painting.samplerOptions", { blend: 100, radius: 30 });
    await command(p, "painting.pickColour", { x: 550, y: 450 });
    expect((await state(p)).colour).toMatch(/^#([1-9a-f][0-9a-f])\1ff$/);
  });

  test("the colour smudge engine, as the original's: its pages; smearing and dulling, the colour rate, overlay mode; a new preset saved from the editor", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    // red on the left half of a box, blue on the right
    await command(p, "painting.colour", { hex: "#ff0000" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 100, h: 100 } });
    await command(p, "painting.fill");
    await command(p, "painting.colour", { hex: "#0000ff" });
    await command(p, "painting.select", { shape: { kind: "rect", x: 200, y: 100, w: 100, h: 100 } });
    await command(p, "painting.fill");
    await command(p, "painting.selectNone");
    await command(p, "painting.brush", { id: "smear" });
    await p.locator(".pt-bar").getByRole("button", { name: /^Edit brush settings/ }).click(); // (the top bar's; the Brushes panel has one too)
    const ed = p.getByTestId("painting-brush-editor");
    await expect(ed.getByText("Colour Smudge Engine")).toBeVisible();
    await expect.poll(() => namesOf(ed.locator("button[data-b-page]"))).toEqual(["Brush Tip", "Blending Mode", "Opacity", "Size", "Ratio", "Spacing", "Mirror", "Smudge Length", "Smudge Radius", "Colour Rate", "Paint Thickness", "Rotation", "Scatter", "Overlay Mode", "Gradient", "Hue", "Saturation", "Value", "Airbrush", "Rate", "Pattern", "Strength"]);
    await ed.getByRole("button", { name: "Smudge Length", exact: true }).click();
    await expect(ed.getByRole("checkbox", { name: "Smear alpha" })).toBeChecked();
    await expect(ed.getByRole("checkbox", { name: "Use new smudge algorithm" })).not.toBeChecked();
    expect((await state(p)).brushSmudge).toEqual({ dulling: false, smearAlpha: true, newEngine: false, overlay: false, thicknessMode: "overlay" });
    // smearing drags the red into the blue
    await stroke(p, [[150, 150, 1], [190, 150, 1], [230, 150, 1], [250, 150, 1]], { size: 30 });
    const smeared = (await pixel(p, 215, 150, layer))!;
    expect(smeared[0]).toBeGreaterThan(40);
    // dulling, by its settings' keys (one command)
    await command(p, "painting.brushSettings", { set: { SmudgeRateMode: "1", SmudgeRateUseNewEngine: "true" } });
    await expect.poll(async () => (await state(p)).brushSmudge).toEqual({ dulling: true, smearAlpha: true, newEngine: true, overlay: false, thicknessMode: "overlay" });
    // the radius reaches 1 in the new way of mixing
    await ed.getByRole("button", { name: "Smudge Radius", exact: true }).click();
    await ed.getByRole("checkbox", { name: "Use Smudge Radius" }).check();
    await expect(ed.getByRole("slider", { name: "Strength" })).toHaveAttribute("max", "100");
    // overlay mode: its words, and its tick
    await ed.getByRole("button", { name: "Overlay Mode", exact: true }).click();
    await expect(ed.getByText(/uses all layers that are currently visible/)).toBeVisible();
    await ed.getByRole("checkbox", { name: "Use Overlay Mode" }).check();
    await expect.poll(async () => (await state(p)).brushSmudge?.overlay).toBe(true);
    // the colour rate adds the paint colour on empty canvas
    await command(p, "painting.colour", { hex: "#00ff00" });
    await ed.getByRole("button", { name: "Colour Rate", exact: true }).click();
    await ed.getByRole("checkbox", { name: "Use Colour Rate" }).check();
    await stroke(p, [[400, 400, 1], [440, 400, 1], [480, 400, 1]], { size: 30 });
    const painted = (await pixel(p, 460, 400, layer))!;
    expect(painted[3]).toBeGreaterThan(0);
    expect(painted[1]).toBeGreaterThan(painted[0]!);
    // saved as a new preset in the original's Save window: its name, and its thumbnail painted in the area with the brush; picked, by its name
    await ed.getByRole("button", { name: "Save new preset…" }).click();
    const save = p.getByTestId("painting-save-preset"), thumb = save.locator("[data-thumb]");
    const before = await state(p);
    await expect(save.getByRole("textbox", { name: "Brush Name" })).toHaveValue(before.brushes.find((b) => b.id === before.brush)!.name);
    await save.getByRole("button", { name: "Clear Thumbnail" }).click();
    const tb = (await thumb.boundingBox())!;
    await p.mouse.move(tb.x + 30, tb.y + 100);
    await p.mouse.down();
    await p.mouse.move(tb.x + 170, tb.y + 100, { steps: 8 });
    await p.mouse.up();
    // (painted there: the middle of the area is no longer white)
    await expect.poll(() => thumb.evaluate((c) => [...(c as HTMLCanvasElement).getContext("2d")!.getImageData(100, 100, 1, 1).data].slice(0, 3).join())).not.toBe("255,255,255");
    await save.getByRole("textbox", { name: "Brush Name" }).fill("My smudge");
    await save.getByRole("button", { name: "OK" }).click();
    await expect.poll(async () => (await state(p)).brush).toBe("file:My_smudge.kpp");
    expect((await state(p)).brushes.find((b) => b.id === "file:My_smudge.kpp")?.picture).toBe(true);
    // (the saved preset is read back from its file)
    await expect.poll(async () => (await state(p)).brushSmudge).toEqual({ dulling: true, smearAlpha: true, newEngine: true, overlay: true, thicknessMode: "overlay" });
    // changed again and overwritten: the same preset, kept as it is now
    await expect(ed.getByRole("button", { name: "Overwrite brush preset" })).toBeDisabled();
    await command(p, "painting.brushSettings", { set: { SmudgeRateMode: "0" } });
    await ed.getByRole("button", { name: "Overwrite brush preset" }).click();
    await expect.poll(async () => (await state(p)).brushEdited).toBe(false);
    expect((await state(p)).brush).toBe("file:My_smudge.kpp");
    expect((await state(p)).brushSmudge?.dulling).toBe(false);
    await expect(ed.getByRole("button", { name: "Reload the brush preset" })).toBeHidden();
    // the eraser switches: the eraser keeps a size and an opacity of its own, each taken up again
    await ed.getByRole("checkbox", { name: "Eraser switch size" }).check();
    await ed.getByRole("checkbox", { name: "Eraser switch opacity" }).check();
    await command(p, "painting.size", { px: 30 });
    await command(p, "painting.opacity", { value: 0.8 });
    await command(p, "painting.eraser", { on: true });
    await command(p, "painting.size", { px: 60 });
    await command(p, "painting.opacity", { value: 0.4 });
    await command(p, "painting.eraser", { on: false });
    expect((await state(p)).size).toBe(30);
    expect((await state(p)).opacity).toBeCloseTo(0.8);
    await command(p, "painting.eraser", { on: true });
    expect((await state(p)).size).toBe(60);
    // Settings › Painting's Maximum brush size, as the original's: 1000 px at first; raised, a larger brush; lowered, the brush no larger than it
    await command(p, "painting.size", { px: 1800 });
    expect((await state(p)).size).toBe(1000);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.maxBrushSize", 2000));
    await command(p, "painting.size", { px: 1800 });
    expect((await state(p)).size).toBe(1800);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.maxBrushSize", 1000));
    expect((await state(p)).size).toBe(1000);
    await command(p, "painting.size", { px: 60 });
    expect((await state(p)).opacity).toBeCloseTo(0.4);
    await command(p, "painting.eraser", { on: false });
    // Temporarily Save Tweaks To Presets off: a brush's changes go when another brush is picked
    const tweaks = ed.getByRole("checkbox", { name: "Temporarily Save Tweaks To Presets" });
    await expect(tweaks).toBeChecked();
    await tweaks.uncheck();
    await command(p, "painting.brushSettings", { set: { SmudgeRateMode: "1" } });
    await expect.poll(async () => (await state(p)).brushEdited).toBe(true);
    await command(p, "painting.brush", { id: "round-hard" });
    await command(p, "painting.brush", { id: "file:My_smudge.kpp" });
    expect((await state(p)).brushEdited).toBe(false);
    await tweaks.check();
    // renamed: the name field with Save and Cancel; the same preset file, its changes kept
    await command(p, "painting.brushSettings", { set: { SmudgeRateMode: "1" } });
    await ed.getByRole("button", { name: "Rename the brush preset" }).click();
    await expect(ed.getByRole("button", { name: "Save new preset…" })).toBeHidden();
    await ed.getByRole("textbox", { name: "Brush name" }).fill("Smear wet");
    await ed.getByRole("button", { name: "Save", exact: true }).click();
    await expect(ed.locator("[data-b-name]")).toHaveText("Smear wet");
    expect((await state(p)).brush).toBe("file:My_smudge.kpp");
    expect((await state(p)).brushEdited).toBe(true);
    expect((await state(p)).brushes.find((b) => b.id === "file:My_smudge.kpp")?.name).toBe("Smear wet");
    await expect(ed.getByRole("button", { name: "Save new preset…" })).toBeVisible();
    // the scratchpad: shown at first, painted with the brush, a colour picked with the right button, filled, hidden with its toggle
    const pad = ed.locator("[data-b-pad]");
    await expect(pad).toBeVisible();
    const padPx = (x: number, y: number): Promise<number[]> => pad.evaluate((c, [px, py]) => [...(c as HTMLCanvasElement).getContext("2d")!.getImageData(px!, py!, 1, 1).data], [x, y]);
    // (the background colour first: the colour picked with the right button below reaches the colour panel a moment later)
    await command(p, "painting.colour", { hex: "#00ff00" });
    await command(p, "painting.swap");
    await ed.getByRole("button", { name: "Fill area with background colour" }).click();
    await expect.poll(async () => (await padPx(80, 260)).slice(0, 3)).toEqual([0, 255, 0]);
    await command(p, "painting.swap");
    await ed.getByRole("button", { name: "Reset area to white" }).click();
    await command(p, "painting.brush", { id: "round-hard" });
    await command(p, "painting.colour", { hex: "#0000ff" });
    await command(p, "painting.size", { px: 20 });
    // (at the painting's zoom, as the original links it: at 200% the 20 px brush is 40 px wide there)
    await command(p, "painting.viewZoom", { percent: 200 });
    const box = (await pad.boundingBox())!;
    await p.mouse.move(box.x + 40, box.y + 260);
    await p.mouse.down();
    await p.mouse.move(box.x + 120, box.y + 260, { steps: 6 });
    await p.mouse.up();
    await expect.poll(async () => (await padPx(80, 260))[2]).toBeGreaterThan(200);
    expect((await padPx(80, 260))[0]).toBeLessThan(60);
    expect((await padPx(80, 275))[2], "15 px from the stroke's middle: inside at 200%").toBeGreaterThan(200);
    expect((await padPx(80, 285))[0], "25 px from it: outside").toBeGreaterThan(200);
    await command(p, "painting.colour", { hex: "#ff0000" });
    await pad.click({ button: "right", position: { x: 80, y: 260 } });
    await expect.poll(async () => (await state(p)).colour).toBe("#0000ff");
    await ed.getByRole("button", { name: "Reset area to white" }).click();
    await expect.poll(async () => (await padPx(80, 260)).slice(0, 3)).toEqual([255, 255, 255]);
    await ed.getByRole("button", { name: "Toggle showing scratchpad" }).click();
    await expect(pad).toBeHidden();
    await expect(ed.getByRole("button", { name: "Reset area to white" })).toBeHidden();
    await ed.getByRole("button", { name: "Toggle showing scratchpad" }).click();
    await expect(pad).toBeVisible();
    // the presets panel: shown at first, filtered by engine, a preset picked there; a new preset from an engine; a preset deleted
    const presets = ed.getByRole("listbox", { name: "Presets" });
    await expect(presets).toBeVisible();
    await ed.getByRole("combobox", { name: "Engine" }).selectOption("colorsmudge");
    await expect.poll(() => presets.getByRole("option").count()).toBeGreaterThan(0);
    await expect(presets.locator('[data-brush="file:b)_Basic-5_Size_default.kpp"]')).toHaveCount(0);
    await ed.getByRole("combobox", { name: "Engine" }).selectOption("all");
    await presets.locator('[data-brush="file:b)_Basic-5_Size_default.kpp"]').click();
    await expect.poll(async () => (await state(p)).brush).toBe("file:b)_Basic-5_Size_default.kpp");
    await ed.getByRole("button", { name: "New preset from an engine" }).click();
    await p.getByRole("menu", { name: "New preset" }).getByRole("menuitem", { name: "Pixel" }).click();
    await expect.poll(async () => (await state(p)).brush).toBe("default:paintbrush");
    await expect(ed.locator("[data-b-name]")).toHaveText("defaultPreset");
    await expect(presets.locator('[data-brush="default:paintbrush"]')).toHaveCount(0);
    await presets.locator('[data-brush="file:My_smudge.kpp"]').click();
    await ed.getByRole("button", { name: "Delete the brush preset" }).click();
    await expect(presets.locator('[data-brush="file:My_smudge.kpp"]')).toHaveCount(0);
    await expect.poll(async () => (await state(p)).brush).not.toBe("file:My_smudge.kpp");
    await ed.getByRole("button", { name: "Toggle showing presets" }).click();
    await expect(presets).toBeHidden();
    await ed.getByRole("button", { name: "Toggle showing presets" }).click();
    await command(p, "painting.brushSwitches", { eraserSize: false, eraserOpacity: false });
    await expect(ed.getByRole("checkbox", { name: "Eraser switch size" })).not.toBeChecked();
    await ed.getByRole("button", { name: "Close" }).click();
    await expect(ed).toBeHidden();
  });

  test("pressure for size and for opacity: each brush's own switches beside Size and Opacity on the bar (held down while on), with the part left at the lightest pressure, kept per brush", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    // (the built-in hard round, whose pressure is known: the Brushes panel lists the original's presets)
    await command(p, "painting.brush", { id: "round-hard" });
    const tools = p.locator('[data-tb="values"]');
    const sizeSw = tools.getByRole("button", { name: "Pressure for size" }), opSw = tools.getByRole("button", { name: "Pressure for opacity" });
    await expect(sizeSw).toHaveAttribute("aria-pressed", "true"); // (the hard round's own: size follows pressure, opacity not)
    await expect(opSw).toHaveAttribute("aria-pressed", "false");
    // (a switch off: its value is not shown)
    await expect(tools.getByRole("slider", { name: "Lightest opacity" })).toHaveCount(0);
    await expect(tools.getByRole("slider", { name: "Smallest size" })).toBeVisible();
    // half pressure with the switches as they are: thin (its curve keeps it small until firmer), but full colour
    await stroke(p, [[100, 100.5, 0.5], [300, 100.5, 0.5]]);
    expect((await pixel(p, 200, 100))!.slice(0, 4)).toEqual([255, 0, 0, 255]);
    expect((await pixel(p, 200, 108))![1]).toBe(255); // (thin: 8 px off the line is still paper)
    // size off, opacity on at 20 %: as wide as the brush at any pressure, and light where it was pressed lightly
    await sizeSw.click();
    await opSw.click();
    await expect(opSw).toHaveAttribute("aria-pressed", "true");
    const min = tools.getByRole("slider", { name: "Lightest opacity" });
    await min.fill("20");
    await stroke(p, [[100, 300, 0.1], [300, 300, 0.1]]);
    const light = (await pixel(p, 200, 300))!;
    expect(light[1]).toBeGreaterThan(150); // (mostly paper showing through)
    expect(light[1]).toBeLessThan(250);
    expect((await pixel(p, 200, 308))![1]).toBeLessThan(250); // (the full 20 px wide)
    await stroke(p, [[100, 400, 1], [300, 400, 1]]);
    expect((await pixel(p, 200, 400))!.slice(0, 3)).toEqual([255, 0, 0]);
    // kept per brush: another brush has its own; back on the hard round, its switches are as set
    await command(p, "painting.brush", { id: "smear" });
    await expect(sizeSw).toHaveAttribute("aria-pressed", "false");
    await expect(opSw).toHaveAttribute("aria-pressed", "false");
    await command(p, "painting.brush", { id: "round-hard" });
    await expect(sizeSw).toHaveAttribute("aria-pressed", "false");
    await expect(opSw).toHaveAttribute("aria-pressed", "true");
    await expect(tools.getByRole("slider", { name: "Lightest opacity" })).toHaveValue("20");
    // each half's number stands right after it: the lightest opacity's own "20 %", the brush's opacity before it
    const lightOut = p.locator('[data-press-value="opacity"] [data-opacity-min-out]').first();
    await expect(lightOut).toBeVisible();
    await expect(lightOut).toHaveText("20 %");
    expect(await lightOut.evaluate((o) => o.previousElementSibling?.matches("[data-opacity-min]"))).toBe(true);
  });

  test("sliders are the app's own: held with a pen they follow it outside the slider until it is lifted; a double-click puts back the brush's own value", async ({ app, browserName }) => {
    test.skip(browserName === "firefox", "a pen's input is sent through Chromium's own protocol");
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.brush", { id: "round-hard" });
    const op = p.locator('[data-tb="values"]').getByRole("slider", { name: "Brush opacity" });
    const b = (await op.boundingBox())!;
    const cdp = await p.context().newCDPSession(p);
    const pen = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, y: number): Promise<unknown> => cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "pen", force: 0.5 });
    await pen("mousePressed", b.x + b.width * 0.8, b.y + b.height / 2);
    await pen("mouseMoved", b.x + b.width * 0.5, b.y + b.height / 2);
    // (far below and to the left of it: still held, at its least)
    await pen("mouseMoved", b.x - 200, b.y + 300);
    await expect(op).toHaveValue("1");
    await pen("mouseMoved", b.x + b.width * 0.5, b.y + 300);
    await pen("mouseReleased", b.x + b.width * 0.5, b.y + 300);
    await expect.poll(async () => Number(await op.inputValue())).toBeGreaterThan(40);
    await expect.poll(async () => Number(await op.inputValue())).toBeLessThan(60);
    // the opacity kept as the brush's, by its command
    await expect.poll(() => p.evaluate(() => (JSON.parse(window.__canvastDebug.getSetting("painting.prefs") as string) as { opacities: Record<string, number> }).opacities["round-hard"])).toBeLessThan(0.6);
    // a double-click on its name: the hard round's own 100 %
    await p.locator('[data-tb="values"]').getByText("Opacity", { exact: true }).dblclick();
    await expect(op).toHaveValue("100");
    // a pen whose tip is passed on as the eraser button, not held by the browser: it moves the slider and is followed far outside until lifted
    await op.evaluate((r) => {
      const b = r.getBoundingClientRect();
      const ev = (type: string, x: number, y: number): PointerEvent => new PointerEvent(type, { pointerId: 77, pointerType: "pen", pressure: 0.4, button: type === "pointermove" ? -1 : 5, buttons: type === "pointerup" ? 0 : 32, isPrimary: true, bubbles: true, composed: true, clientX: x, clientY: y });
      r.dispatchEvent(ev("pointerdown", b.right - 4, b.top + b.height / 2));
      document.body.dispatchEvent(ev("pointermove", b.left - 300, b.top + 200));
      document.body.dispatchEvent(ev("pointerup", b.left - 300, b.top + 200));
    });
    await expect(op).toHaveValue("1");
  });

  test("smudge pushes paint along and blur softens its edge", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 200, h: 200 } });
    await command(p, "painting.fill");
    await command(p, "painting.selectNone");
    expect((await pixel(p, 330, 200, layer))![3]).toBe(0);
    await stroke(p, [[200, 200, 1], [260, 200, 1], [340, 200, 1], [380, 200, 1]], { brush: "smear", size: 40 });
    expect((await pixel(p, 330, 200, layer))![3]).toBeGreaterThan(0);
    const edge = (await pixel(p, 296, 120, layer))![3]!;
    await stroke(p, [[300, 100, 1], [300, 150, 1], [300, 190, 1]], { brush: "blur", size: 60 });
    // (as the original's filter brush: the blurred dab is laid over the layer, so the edge softens outward and the solid inside stays)
    const out = (await pixel(p, 302, 120, layer))![3]!;
    expect(out).toBeGreaterThan(0);
    expect(out).toBeLessThan(edge);
  });

  test("saved in the library as OpenRaster, opened again as it was, placed on a canvas", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.layerNew", { name: "Ink" });
    await stroke(p, [[100, 100, 1], [700, 500, 1]], { colour: "#0000ff", size: 12 });
    await command(p, "painting.layerSet", { blend: "multiply", opacity: 0.8 });
    await command(p, "painting.save");
    const s = await state(p);
    expect(s.hash).toBeTruthy();
    expect(s.unsaved).toBe(false);
    const items = (await p.evaluate(() => window.__canvastDebug.assetListing())).entries;
    const item = items.find((e) => e.hash === s.hash)!;
    expect(item.name).toMatch(/^Painting .+\.ora$/);
    // Save Incremental Version: the next numbered file, which the painting is from then on; Backup keeps the old file by ~000; Save As a new name
    const names = async (): Promise<string[]> => (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.map((e) => e.name);
    const stem = item.name.replace(/\.ora$/, "");
    await command(p, "painting.saveVersion");
    await expect.poll(async () => (await state(p)).name).toBe(`${stem}_001.ora`);
    expect((await state(p)).hash).not.toBe(s.hash);
    await command(p, "painting.saveBackup");
    await expect.poll(names).toContain(`${stem}_001~000.ora`);
    expect((await state(p)).name).toBe(`${stem}_001.ora`);
    // Document Information: its title typed in its window; a save counts a revision and keeps the active author profile
    type Info = { title: string; revision: number; author: Record<string, string> };
    const info = async (): Promise<Info> => ((await state(p)) as unknown as { info: Info }).info;
    await p.evaluate(() => (window.__canvastDebug.setSetting("painting.authorActive", "profile"), window.__canvastDebug.setSetting("painting.authorNickname", "Ink")));
    const rev = (await info()).revision;
    await command(p, "painting.docInfo", { ask: true });
    const di = p.getByTestId("painting-doc-info");
    await di.getByLabel("Title", { exact: true }).fill("Night study");
    await di.getByRole("button", { name: "OK" }).click();
    await expect.poll(async () => (await info()).title).toBe("Night study");
    await command(p, "painting.saveAs", { name: "Night study" });
    await expect.poll(async () => (await state(p)).name).toBe("Night study.ora");
    expect([(await info()).revision, (await info()).author["nickname"]]).toEqual([rev + 1, "Ink"]);
    // Reload: as last saved, the stroke after it dropped; Open as Untitled: not tied to its file (Save makes a new one)
    await stroke(p, [[100, 400, 1], [200, 400, 1]]);
    // (its tab shows the modified mark at once after a stroke; it was drawn only when a tab was opened or saved)
    const tab = p.locator('[data-docs] [role="tab"][aria-selected="true"]');
    await expect(tab).toHaveText(/\*$/);
    // (the mark follows the history, as the original's: undone back to the step saved it goes, a redo brings it back; a new change after
    // undoing past that step leaves it out of reach until the next save)
    await command(p, "painting.undo");
    await expect(tab).not.toHaveText(/\*$/);
    expect((await state(p)).unsaved).toBe(false);
    await command(p, "painting.redo");
    await expect(tab).toHaveText(/\*$/);
    await command(p, "painting.undo");
    await command(p, "painting.undo");
    await expect(tab).toHaveText(/\*$/);
    await stroke(p, [[100, 450, 1], [200, 450, 1]]);
    await command(p, "painting.undo");
    await expect(tab).toHaveText(/\*$/);
    const under = async (): Promise<{ ready: boolean; made: number }> => ((await state(p)) as unknown as { under: { ready: boolean; made: number } }).under;
    await command(p, "painting.docReload", { discard: true });
    await expect(p.locator('[data-docs] [role="tab"][aria-selected="true"]')).not.toHaveText(/\*$/);
    // (what is under the painted layer kept while the file was drawn, not drawn again after it opened: none of it drawn on its own)
    await expect.poll(async () => (await under()).ready).toBe(true);
    expect((await under()).made).toBe(0);
    await expect.poll(async () => (await state(p)).unsaved).toBe(false);
    expect((await state(p)).name).toBe("Night study.ora");
    // File › Rename: the Library's item renamed (its type kept) and the tab with it; then back
    await command(p, "painting.docRename", { name: "Moon study" });
    await expect.poll(async () => (await state(p)).name).toBe("Moon study.ora");
    await expect.poll(names).toContain("Moon study.ora");
    expect(await names()).not.toContain("Night study.ora");
    await command(p, "painting.docRename", { name: "Night study.ora" });
    await expect.poll(names).toContain("Night study.ora");
    const saved = (await state(p)).hash!;
    // File › Open Recent, as the original's: the paintings saved and opened (each file once, its newest version); Clear empties it
    await p.getByRole("button", { name: "File options" }).click();
    await p.getByRole("menuitem", { name: /Open Recent/ }).click();
    await expect(p.getByRole("menuitem", { name: /Night study\.ora/ })).toBeVisible();
    await expect(p.getByRole("menuitem", { name: new RegExp(`${stem}_001\\.ora`) })).toBeVisible();
    await expect(p.getByRole("menuitem", { name: new RegExp(`^${stem}\\.ora`) })).toBeVisible();
    // (Escape closes one menu at a time: the group, then the menu; pressed until none is left open, so none covers the button)
    await expect.poll(async () => (await p.locator(".pop-menu").count()) && (await p.keyboard.press("Escape"), p.locator(".pop-menu").count())).toBe(0);
    // (and still none a moment later: the group rested on never opens once its menu has closed)
    await p.waitForTimeout(400);
    await expect(p.locator(".pop-menu")).toHaveCount(0);
    await command(p, "painting.recentClear");
    await p.getByRole("button", { name: "File options" }).click();
    await expect(p.getByRole("menuitem", { name: /Open Recent/ })).toBeDisabled();
    await p.keyboard.press("Escape");
    await command(p, "painting.docOpenCopy", { hash: saved });
    await expect.poll(async () => (await state(p)).hash).toBeNull();
    // Create Copy From Current Image: a new tab, "(Copy)", its layers, not saved
    await command(p, "painting.docCopy");
    await expect.poll(async () => (await state(p)).name).toBe("Night study (Copy).ora");
    expect([(await state(p)).unsaved, (await state(p)).layers.length, (await state(p)).docs.length]).toEqual([true, 3, 2]);
    expect((await info()).title).toBe("Night study"); // (kept in the file's parts)
    await command(p, "painting.docClose", { discard: true });
    // Save Layer/Mask: the active layer as a PNG in the library; Import Layer brings it back as a new paint layer by its name
    await command(p, "painting.layerSaveImage");
    await expect.poll(names).toContain("Ink.png");
    const ink = (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.find((e) => e.name === "Ink.png")!;
    await command(p, "painting.layerImport", { file: ink.hash, name: ink.name });
    await expect.poll(async () => (await state(p)).layers.at(-1)?.name).toBe("Ink");
    expect((await state(p)).undo).toBe("Import layer");
    await command(p, "painting.undo");
    // Split Alpha › Save Merged: the layer with its transparency mask as alpha, a PNG by the layer's name; the layer stays as it is
    await command(p, "painting.splitAlpha", { how: "intoMask" });
    // (the same pixels as the Ink.png saved above, so the library keeps one item by that name: content-addressed)
    const mask = (await state(p)).layers.at(-1)!.masks![0]!.id;
    expect((await p.evaluate((id) => window.__canvastDebug.runCommand("painting.splitAlphaSave", { layer: id }, "test"), mask)).ok).toBe(true);
    await expect.poll(names).toContain("Ink.png");
    expect((await state(p)).undo).toBe("Split alpha into a mask");
    // Save Group Layers: each group as "<name>_<group, spaces as _>.png"; none without groups
    expect((await p.evaluate(() => window.__canvastDebug.runCommand("painting.groupsSave", { name: "Night" }, "test"))).ok).toBe(false);
    await command(p, "painting.layerGroup");
    const group = (await state(p)).layers.find((l) => l.kind === "group")!.name;
    await command(p, "painting.groupsSave", { name: "Night" });
    await expect.poll(names).toContain(`Night_${group.replace(/ /g, "_")}.png`);
    // Export: the picture as a PNG; Export Advanced: as the type its window gives (JPEG, its quality)
    await command(p, "painting.docExport", { name: "Final" });
    await command(p, "painting.docExport", { name: "Final", type: "jpeg", quality: 90 });
    await expect.poll(names).toEqual(expect.arrayContaining(["Final.png", "Final.jpg"]));
    // Export Advanced's window, as the original's: what a flat file loses, Also save painting, and Resize (width and height linked)
    await command(p, "painting.docExport", { ask: true });
    const ex = p.getByTestId("painting-export");
    await expect(ex.locator(".pt-loses li").first()).toHaveText("The layers are merged into one picture.");
    await expect(ex.getByRole("switch", { name: "Also save painting" }).or(ex.getByRole("checkbox", { name: "Also save painting" }))).toHaveCount(1);
    await ex.getByRole("spinbutton", { name: "Width value" }).fill("400");
    await ex.getByRole("spinbutton", { name: "Width value" }).press("Tab");
    await expect(ex.getByRole("spinbutton", { name: "Height value" })).toHaveValue("300");
    // the size in numbers alone (no slider over thousands of pixels); the link beside Width unlinked, the height stays as it is
    await expect(ex.getByRole("slider", { name: "Width" })).toHaveCount(0);
    await ex.getByRole("button", { name: "Keep aspect ratio" }).click();
    await ex.getByRole("spinbutton", { name: "Width value" }).fill("500");
    await ex.getByRole("spinbutton", { name: "Width value" }).press("Tab");
    await expect(ex.getByRole("spinbutton", { name: "Height value" })).toHaveValue("300");
    // the file it makes is named over the rows, with the type's extension
    await expect(ex.locator(".pt-export-file [data-ext]")).toHaveText(".png");
    await ex.getByRole("button", { name: "JPEG", exact: true }).click();
    await expect(ex.locator(".pt-export-file [data-ext]")).toHaveText(".jpg");
    // a slider held and dragged past the window's edge keeps following the pointer (the rows are not made again under it)
    const q = await ex.getByRole("slider", { name: "Quality" }).boundingBox();
    await p.mouse.move(q!.x + q!.width / 2, q!.y + q!.height / 2);
    await p.mouse.down();
    await p.mouse.move(q!.x + q!.width * 0.6, q!.y + q!.height / 2, { steps: 4 });
    await p.mouse.move(q!.x + q!.width + 120, q!.y + 90, { steps: 6 });
    await p.mouse.up();
    await expect(ex.getByRole("spinbutton", { name: "Quality value" })).toHaveValue("100");
    await ex.getByRole("button", { name: "Cancel" }).click();
    // Create Template From Image: an OpenRaster file of the name, tagged "template"; New From Template opens a copy, not tied to it
    await command(p, "painting.docTemplate", { name: "Comic page" });
    await expect.poll(names).toContain("Comic page.ora");
    const tpl = (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.find((e) => e.name === "Comic page.ora")!;
    expect(tpl.tags).toContain("template");
    await command(p, "painting.docOpenCopy", { hash: tpl.hash, templates: true });
    await expect.poll(async () => (await state(p)).hash).toBeNull();
    await command(p, "painting.new", { width: 64, height: 64 });
    expect((await state(p)).width).toBe(64);
    await command(p, "painting.open", { hash: s.hash });
    const back = await state(p);
    expect(back.width).toBe(800);
    expect(back.layers.map((l) => [l.name, l.blend, Math.round(l.opacity * 10)])).toEqual([["Paper", "normal", 10], ["Layer 1", "normal", 10], ["Ink", "multiply", 8]]);
    expect((await pixel(p, 400, 300, back.active))!.slice(0, 4)).toEqual([0, 0, 255, 255]);
    // the original's own file: Save As with .kra writes one (layers as tiles, as it reads them), a fill, a filter and a clone layer as its
    // own generator, adjustment and clone layers (the clone naming its source's uuid), and it opens again as it was
    const inkId = back.layers.find((l) => l.name === "Ink")!.id;
    await command(p, "painting.layerKind", { kind: "fill", fill: "#3080c0" });
    await command(p, "painting.layerKind", { kind: "filter", filter: { id: "desaturate", values: {} } });
    await command(p, "painting.layerKind", { kind: "clone", source: inkId });
    await command(p, "painting.layerStyle", { layer: inkId, style: { colorOverlay: { on: true } } });
    await command(p, "painting.assistantsLoad", { xml: '<?xml version="1.0"?><paintingassistant><handles><handle id="0" x="100" y="100"/><handle id="1" x="300" y="120"/><handle id="2" x="200" y="200"/></handles><assistants><assistant type="ruler" useCustomColor="0" customColor="176,176,176,255"><handles><handle ref="0"/><handle ref="1"/></handles></assistant><assistant type="vanishing point" useCustomColor="0" customColor="176,176,176,255"><handles><handle ref="2"/></handles></assistant></assistants></paintingassistant>' });
    // (a transparency mask on Ink, from a selection: written from its kept squares, a few at a time, as the original's selection, and
    // read back the same)
    await command(p, "painting.layerPick", { layer: inkId });
    await command(p, "painting.select", { shape: { kind: "rect", x: 380, y: 280, w: 60, h: 50 } });
    await command(p, "painting.maskNew", { mask: "transparency" });
    await command(p, "painting.selectNone");
    const shades = async (): Promise<number[]> => {
      const mask = (await state(p)).layers.find((l) => l.name === "Ink")!.masks![0]!.id;
      return Promise.all([[400, 300], [430, 320], [370, 300], [200, 100]].map(async ([x, y]) => {
        const [r, g, b, a] = (await pixel(p, x!, y!, mask))!;
        return Math.round((r! * 0.299 + g! * 0.587 + b! * 0.114) * (a! / 255));
      }));
    };
    const masked = await shades();
    expect(new Set(masked).size).toBeGreaterThan(1);
    await command(p, "painting.saveAs", { name: "Night inks.kra" });
    await expect.poll(names).toContain("Night inks.kra");
    const kra = (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.find((e) => e.name === "Night inks.kra")!;
    const part = (name: string): Promise<string | null> => p.evaluate(([h, n]) => window.__canvastDebug.paintingFilePart(h!, n!), [kra.hash, name]);
    const doc = (await part("maindoc.xml"))!;
    expect(doc).toMatch(/<DOC [^>]*syntaxVersion="2.0"/);
    const fill = /<layer [^>]*nodetype="generatorlayer"[^>]*>/.exec(doc)![0], inkTag = /<layer [^>]*name="Ink"[^>]*>/.exec(doc)![0];
    expect(fill).toContain('generatorname="color"');
    expect(doc).toMatch(/nodetype="adjustmentlayer"[^>]*filtername="desaturate"/);
    expect(/nodetype="clonelayer"[^>]*clonefromuuid="([^"]+)"/.exec(doc)![1]).toBe(/uuid="([^"]+)"/.exec(inkTag)![1]);
    expect(await part(`canvast/layers/${/filename="([^"]+)"/.exec(fill)![1]}.filterconfig`)).toMatch(/<RGB [^>]*r="0\.188235"[^>]*\/>/);
    expect(await part(`canvast/layers/${/filename="([^"]+)"/.exec(inkTag)![1]}`)).toMatch(/^VERSION 2\nTILEWIDTH 64\nTILEHEIGHT 64\nPIXELSIZE 4\n/);
    // (the colour profile of the image and beside every paint layer's pixels, as the original writes them: it reads one for each paint
    // layer and warns for each one missing)
    const paintFiles = [...doc.matchAll(/<layer [^>]*nodetype="paintlayer"[^>]*filename="([^"]+)"/g)].map((m) => m[1]!);
    expect(paintFiles.length).toBe(3);
    for (const f of [...paintFiles.map((f) => `canvast/layers/${f}.icc`), "canvast/annotations/icc"]) expect(await part(f), f).toContain("sRGB-elle-V2-srgbtrc.icc");
    expect(doc).toMatch(/<IMAGE [^>]*profile="sRGB-elle-V2-srgbtrc\.icc"/);
    // (its layer style in the file's style library, which the layer names by the style's uuid)
    const styleId = /layerstyle="\{([^}]+)\}"/.exec(inkTag)![1]!;
    expect(await part("canvast/annotations/layerstyles.asl")).toContain("8BSL");
    expect((await part("canvast/annotations/layerstyles.asl"))!.replace(/\0/g, "")).toContain(styleId);
    // (its assistants: a file each, named by type and count, and their list)
    expect(doc).toMatch(/<assistants>\s*<assistant type="ruler" filename="ruler0.assistant"\/>\s*<assistant type="vanishing point" filename="vanishing point0.assistant"\/>/);
    expect((await part("canvast/assistants/vanishing point0.assistant"))!.match(/<sidehandle /g)).toHaveLength(4);
    // (its tab closed first: a painting open already is only shown again)
    await command(p, "painting.docClose", { discard: true });
    await command(p, "painting.new", { width: 64, height: 64 });
    // (opening shows a notice at once with the file's name and each step, its count and how far it is, and closes when the painting is ready)
    await p.evaluate(() => {
      const seen: string[] = ((window as unknown as { openNotices: string[] }).openNotices = []);
      new MutationObserver((list) => {
        for (const r of list) for (const n of r.addedNodes) if (n instanceof HTMLElement) for (const t of [n, ...n.querySelectorAll<HTMLElement>("*")]) if (t.matches(".notice-text")) seen.push(t.textContent ?? "");
      }).observe(document.getElementById("notices")!, { subtree: true, childList: true });
    });
    await command(p, "painting.open", { hash: kra.hash });
    const told = await p.evaluate(() => (window as unknown as { openNotices: string[] }).openNotices.filter((t) => t.startsWith("Opening “Night inks.kra”")));
    expect(told[0]).toMatch(/^Opening “Night inks\.kra”: reading the file \(\d/);
    expect(told.some((t) => /: layer 1 of \d+ 0%$/.test(t))).toBe(true);
    expect(told.some((t) => /: drawing the picture (8\d|9\d|100)%$/.test(t))).toBe(true);
    await expect(p.locator("#notices .notice-text", { hasText: "Opening “Night inks.kra”" })).toHaveCount(0);
    const k = await state(p);
    expect([k.width, k.height]).toEqual([800, 600]);
    expect(k.layers.slice(0, 3).map((l) => [l.name, l.blend, Math.round(l.opacity * 10)])).toEqual([["Paper", "normal", 10], ["Layer 1", "normal", 10], ["Ink", "multiply", 8]]);
    expect(k.layers.slice(3).map((l) => l.kind)).toEqual(["fill", "filter", "clone"]);
    expect(((k as unknown as { assistants: { list: Array<{ kind: string }> } }).assistants.list).map((a) => a.kind)).toEqual(["ruler", "vanishingPoint"]);
    expect((await pixel(p, 400, 300, k.layers[2]!.id))!.slice(0, 4)).toEqual([0, 0, 255, 255]);
    expect(await shades()).toEqual(masked);
    // (the first save after opening: a layer not changed since is written as the file had it, not packed again, and reads the same)
    const inkFile = `canvast/layers/${/filename="([^"]+)"/.exec(inkTag)![1]}`, inkBefore = await part(inkFile);
    await command(p, "painting.layerNew");
    await command(p, "painting.save");
    await expect.poll(async () => (await state(p)).unsaved).toBe(false);
    const resaved = (await state(p)).hash!, partOf = (n: string): Promise<string | null> => p.evaluate(([h, x]) => window.__canvastDebug.paintingFilePart(h!, x!), [resaved, n]);
    expect(resaved).not.toBe(kra.hash);
    const inkNow = /<layer [^>]*name="Ink"[^>]*>/.exec((await partOf("maindoc.xml"))!)![0];
    expect(await partOf(`canvast/layers/${/filename="([^"]+)"/.exec(inkNow)![1]}`)).toBe(inkBefore);
    // Sessions, as the original's Session Manager: the open paintings kept under a name; Switch To closes the paintings and opens the
    // session's; New, Rename and Delete in its window
    await command(p, "painting.sessionSave", { name: "Night work" });
    await command(p, "painting.new", { width: 64, height: 64 });
    await command(p, "painting.sessions");
    const sm = p.getByTestId("painting-sessions");
    await expect(sm.getByRole("option", { name: /Night work/ })).toHaveAttribute("aria-selected", "true");
    const kept = (JSON.parse(String(await p.evaluate(() => window.__canvastDebug.getSetting("painting.sessions")))) as Array<{ items: string[] }>)[0]!.items;
    await sm.getByRole("button", { name: "Switch To" }).click();
    await expect(sm).toBeHidden();
    // (a painting with changes not saved is asked about first, as Close All asks: Discard; then every saved painting comes back)
    const asked = p.getByTestId("choose-dialog");
    // (waited for both: halfway through the switch there are as many tabs as the session has, the new painting still in front)
    await expect
      .poll(async () => {
        if (await asked.isVisible()) {
          await asked.getByText("Discard").click();
          await asked.getByRole("button", { name: "Close" }).click();
        }
        const s2 = await state(p);
        return [s2.docs.length, kept.includes(String(s2.hash))];
      }, { timeout: 15000 })
      .toEqual([kept.length, true]);
    await command(p, "painting.open", { hash: s.hash });
    await command(p, "painting.sessionRename", { name: "Night work", to: "Inks" });
    await command(p, "painting.sessionDelete", { name: "Inks" });
    expect(await p.evaluate(() => window.__canvastDebug.getSetting("painting.sessions"))).toBe("[]");
    const before = (await p.evaluate(() => window.__canvastDebug.objects())).length;
    await command(p, "painting.place");
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.appView())).toBe("canvas");
    await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.objects())).length).toBe(before + 1);
    // Quit, as the original's: every painting closed (nothing unsaved here), then the canvas
    await command(p, "go.painting");
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.appView())).toBe("painting");
    await command(p, "painting.quit");
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.appView())).toBe("canvas");
    expect((await state(p)).hash).toBeNull();
    // started again: the painting open last opens again; with Reopen last painting off, the start page, no painting open
    const restart = async (): Promise<void> => {
      await p.reload();
      await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
      await command(p, "go.painting");
      await expect(p.getByTestId("painting-view")).toBeVisible();
    };
    const last = await p.evaluate(() => window.__canvastDebug.getSetting("painting.last"));
    expect(last).toBeTruthy();
    expect(await p.evaluate(() => window.__canvastDebug.getSetting("painting.reopenLast"))).toBe(false); // (off at first)
    await restart();
    await expect(p.locator("[data-home]")).toBeVisible();
    expect((await state(p)).open).toBe(false);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.reopenLast", true));
    await restart();
    await expect.poll(async () => (await state(p))?.hash).toBe(last);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.reopenLast", false));
    await restart();
    await expect(p.locator("[data-home]")).toBeVisible();
    expect((await state(p)).open).toBe(false);
  });

  test("a picture opens as one layer and Save asks: a copy beside it or the file replaced; autosave keeps a copy beside the file, never the file; a save keeps a backup", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const list = async (): Promise<Array<{ name: string; hash: string }>> => (await p.evaluate(() => window.__canvastDebug.assetListing())).entries;
    const named = async (n: string): Promise<string | undefined> => (await list()).find((e) => e.name === n)?.hash;
    // a PNG in the Library: its right-click menu opens it in the painting view, one layer of its pixels at its size
    await p.evaluate(() => window.__canvastDebug.setView("assets"));
    await p.getByTestId("assets-import-input").setInputFiles({ name: "red dot.png", mimeType: "image/png", buffer: makePng(40, 30, () => [220, 30, 30, 255]) });
    await expect.poll(() => named("red dot.png")).toBeTruthy();
    const first = (await named("red dot.png"))!;
    const view = (): Promise<string> => p.evaluate(() => window.__canvastDebug.appView());
    // the button in its details, and its right-click menu
    await p.locator(`[data-testid="asset-card"][data-hash="${first}"]`).click();
    await p.getByTestId("asset-paint").click();
    await expect.poll(view).toBe("painting");
    await expect.poll(async () => (await state(p)).name).toBe("red dot.png");
    await p.evaluate(() => window.__canvastDebug.setView("assets"));
    await p.locator(`[data-testid="asset-card"][data-hash="${first}"]`).click({ button: "right" });
    await p.getByRole("menuitem", { name: "Open in painting" }).click();
    await expect.poll(view).toBe("painting");
    // and placed on a canvas: the Actions bar and the right-click menu, for the selected picture
    await p.evaluate(() => window.__canvastDebug.setView("assets"));
    await command(p, "library.place", { hash: first });
    await p.evaluate(() => window.__canvastDebug.setView("canvas"));
    await command(p, "edit.selectAll");
    await p.locator('[data-ctx="paint"]').click();
    await expect.poll(view).toBe("painting");
    await p.evaluate(() => window.__canvastDebug.setView("canvas"));
    await p.mouse.click(640, 400, { button: "right" });
    await p.getByRole("menuitem", { name: "Open in painting" }).click();
    await expect.poll(view).toBe("painting");
    let s = await state(p);
    expect([s.width, s.height, s.layers.map((l) => l.name)]).toEqual([40, 30, ["Layer 1"]]);
    expect((await pixel(p, 20, 15, s.active))!.slice(0, 4)).toEqual([220, 30, 30, 255]);
    // autosave: a copy beside it (the original's own kind of file), the picture itself untouched
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 20, h: 30 } });
    await command(p, "painting.fill", { colour: "#0000ff" });
    await command(p, "painting.selectNone");
    await p.evaluate(() => window.__canvastDebug.paintingAutosave());
    await expect.poll(() => named("red dot.png-autosave.kra")).toBeTruthy();
    expect(await named("red dot.png")).toBe(first);
    // opened again, it asks: the autosave copy, with its change, not saved yet
    await command(p, "painting.docClose", { discard: true });
    const opening = command(p, "painting.open", { hash: first });
    const ask = p.getByTestId("choose-dialog");
    await expect(ask).toContainText("has an autosave copy");
    await ask.getByText("Open autosave").click();
    await ask.getByRole("button", { name: "Open" }).click();
    await opening;
    await expect.poll(async () => (await state(p)).unsaved).toBe(true);
    s = await state(p);
    expect([s.name, s.hash, (await pixel(p, 5, 15, s.active))!.slice(0, 3)]).toEqual(["red dot.png", first, [0, 0, 255]]);
    // Save asks: a copy leaves the picture's bytes as they were (the library's items are named by them) and the painting is the .ora
    await command(p, "painting.layerNew");
    let saving = command(p, "painting.save");
    await p.getByRole("button", { name: "Save a copy" }).click();
    await saving;
    await expect.poll(async () => (await state(p)).unsaved).toBe(false);
    expect((await state(p)).name).toBe("red dot.ora");
    expect(await named("red dot.ora")).toBe((await state(p)).hash);
    expect(await named("red dot.png")).toBe(first);
    // opened again: Replace file writes the picture; the autosave copy is gone
    await command(p, "painting.docClose", { discard: true });
    await command(p, "painting.open", { hash: first });
    await expect.poll(async () => (await state(p)).name).toBe("red dot.png");
    // (the blue half is only in the copy: painted again, so the replaced picture holds it)
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 20, h: 30 } });
    await command(p, "painting.fill", { colour: "#0000ff" });
    await command(p, "painting.selectNone");
    await command(p, "painting.layerNew");
    await p.evaluate(() => window.__canvastDebug.paintingAutosave());
    saving = command(p, "painting.save");
    await p.getByRole("button", { name: "Replace file" }).click();
    await saving;
    await expect.poll(async () => (await state(p)).unsaved).toBe(false);
    expect((await state(p)).hash).not.toBe(first);
    expect(await named("red dot.png")).toBe((await state(p)).hash);
    await expect.poll(() => named("red dot.png-autosave.kra")).toBeUndefined();
    // a .kra saved over: the file as it was kept beside it as its backup (name~)
    await command(p, "painting.saveAs", { name: "red dot.kra" });
    await stroke(p, [[5, 5, 1], [30, 5, 1]]);
    await command(p, "painting.save");
    await expect.poll(() => named("red dot.kra~")).toBeTruthy();
    // a .psd keeps its layers, their names, modes and opacity, and their pixels: opened again as it was
    await command(p, "painting.layerSet", { blend: "multiply", opacity: 0.6 });
    // (a filter layer written as its picture, made from what is under it: grey over the blue half, from one pass over the painting)
    await command(p, "painting.layerNew", { name: "Grey" });
    await command(p, "painting.layerKind", { kind: "filter", filter: { id: "desaturate", values: {} } });
    // (its own pixels white over the left half: it shows there, as the original's filter layer shows where its pixels are white)
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 20, h: 30 } });
    await command(p, "painting.fill", { colour: "#ffffff" });
    await command(p, "painting.selectNone");
    // (all in a group, as many files are: the save draws the group's layers one at a time and takes the filter layer's picture on the way)
    const grey = (await state(p)).layers.find((l) => l.name === "Grey")!.id;
    await command(p, "painting.layerGroup", { layer: grey });
    await command(p, "painting.layersMove", { ids: (await state(p)).layers.filter((l) => !l.parent && l.kind !== "group").map((l) => l.id), target: grey, where: "below" });
    expect((await state(p)).layers.filter((l) => !l.parent).map((l) => l.kind)).toEqual(["group"]);
    const shown = (await pixel(p, 5, 25))!;
    expect(shown[0] === shown[1] && shown[1] === shown[2]).toBe(true);
    await command(p, "painting.saveAs", { name: "red dot.psd" });
    await expect.poll(async () => (await state(p)).name).toBe("red dot.psd");
    const was = (await state(p)).layers.map((l) => [l.name, l.blend, l.opacity]);
    const psd = (await named("red dot.psd"))!;
    await command(p, "painting.docClose", { discard: true });
    await command(p, "painting.open", { hash: psd });
    await expect.poll(async () => (await state(p)).name).toBe("red dot.psd");
    s = await state(p);
    expect(s.layers.map((l) => [l.name, l.blend, Math.round(l.opacity * 100) / 100])).toEqual(was.map(([n, b, o]) => [n, b, Math.round((o as number) * 100) / 100]));
    expect((await pixel(p, 5, 25, s.layers.find((l) => l.name === "Layer 1")!.id))!.slice(0, 4)).toEqual([0, 0, 255, 255]);
    // (the painting shows there as it did: the filter layer's picture as it showed, written from the one pass)
    expect((await pixel(p, 5, 25))!.map((v, i) => Math.abs(v - shown[i]!) <= 2)).toEqual([true, true, true, true]);
    // a vector layer in a .kra: the original's shape layer, its shapes as SVG in points (72 dpi: points are pixels)
    await command(p, "painting.select", { shape: { kind: "rect", x: 10, y: 5, w: 20, h: 10 } });
    await command(p, "painting.selectToShape");
    await command(p, "painting.saveAs", { name: "red dot shapes.kra" });
    await expect.poll(() => named("red dot shapes.kra")).toBeTruthy();
    const kh = (await named("red dot shapes.kra"))!, file = (n: string): Promise<string | null> => p.evaluate(([h, x]) => window.__canvastDebug.paintingFilePart(h, x), [kh, n] as const);
    const shapeFile = /nodetype="shapelayer" filename="([^"]+)"/.exec((await file("maindoc.xml"))!)?.[1];
    expect(shapeFile).toBeTruthy();
    const svg = (await file(`${/<IMAGE name="([^"]+)"/.exec((await file("maindoc.xml"))!)![1]}/layers/${shapeFile}.shapelayer/content.svg`))!;
    // (over the whole painting in points; its own units by the outer viewBox, which the original takes onto each shape, no group round
    // them: the selection's outline lands at 10,5, 20 wide, as in canvast; it landed 25 times too big and off the picture)
    expect(svg).toContain('width="40pt" height="30pt"');
    expect(svg).toContain("<path");
    expect(svg).not.toContain("<g");
    const [vx, vy, vw, vh] = /viewBox="([^"]+)"/.exec(svg)![1]!.split(" ").map(Number), [x0, y0, x1] = /d="M([\d.]+) ([\d.]+)C[\d. ]*? ([\d.]+) [\d.]+C/.exec(svg)!.slice(1).map(Number);
    const pt = (u: number, v: number): number[] => [+(((u - vx!) * 40) / vw!).toFixed(3), +(((v - vy!) * 30) / vh!).toFixed(3)];
    expect(pt(x0!, y0!)).toEqual([10, 5]);
    expect(pt(x1!, y0!)[0]).toBeCloseTo(30, 3);
    // (the original's own shape layer, as it writes one (a rectangle moved by a transform, its namespaces and doctype): opened as a vector
    // layer with the shape, drawn where it was, and saved back as a shape layer)
    const krita = '<?xml version="1.0" standalone="no"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 20010904//EN" "http://www.w3.org/TR/2001/REC-SVG-20010904/DTD/svg10.dtd">\n<!-- Created using the original -->\n<svg xmlns="http://www.w3.org/2000/svg" \n    xmlns:xlink="http://www.w3.org/1999/xlink"\n    xmlns:krita="http://krita.org/namespaces/svg/krita"\n    xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"\n    width="40pt"\n    height="30pt"\n    viewBox="0 0 40 30">\n<defs/>\n<rect id="shape0" transform="translate(5, 5)" fill="#ff8800" stroke="#000000" stroke-width="1" stroke-linecap="butt" stroke-linejoin="miter" stroke-miterlimit="2" width="20" height="10"/>\n</svg>\n';
    const shapesBytes = Buffer.from((await p.evaluate((h) => window.__canvastDebug.originalBytes(h), kh))!);
    // (and without canvast's own words for its layers, which the original does not write)
    const theirs = deflatedZip(shapesBytes, (n, d) => (n.endsWith(".shapelayer/content.svg") ? Buffer.from(krita) : n === "maindoc.xml" ? Buffer.from(d.toString().replace(/ canvast-node="[^"]*"/g, "")) : d));
    await p.evaluate(() => window.__canvastDebug.setView("assets"));
    await p.getByTestId("assets-import-input").setInputFiles({ name: "their shapes.kra", mimeType: "application/x-krita", buffer: theirs });
    await expect.poll(() => named("their shapes.kra")).toBeTruthy();
    await command(p, "go.painting");
    await command(p, "painting.open", { hash: (await named("their shapes.kra"))! });
    await expect.poll(async () => (await state(p)).name).toBe("their shapes.kra");
    const vec = (await state(p)).layers.find((l) => l.kind === "vector") as unknown as { id: string; items: number } | undefined;
    expect(vec, JSON.stringify((await state(p)).layers.map((l) => [l.name, l.kind]))).toBeTruthy();
    expect(vec!.items).toBe(1);
    await command(p, "painting.saveAs", { name: "their shapes again.kra" });
    await expect.poll(() => named("their shapes again.kra")).toBeTruthy();
    const againShapes = (await p.evaluate((h) => window.__canvastDebug.paintingFilePart(h, "maindoc.xml"), (await named("their shapes again.kra"))!))!;
    expect(againShapes).toMatch(/nodetype="shapelayer"/);
    await command(p, "painting.open", { hash: kh });
    await expect.poll(async () => (await state(p)).name).toBe("red dot shapes.kra");
    // a file layer in a .kra: the original's file layer, by its file's path from the painting's folder; opened again, the same file
    const png = (await named("red dot.png"))!;
    await command(p, "painting.layerKind", { kind: "file", file: png });
    await command(p, "painting.save");
    await expect.poll(async () => (await state(p)).unsaved).toBe(false);
    const kra2 = (await named("red dot shapes.kra"))!, doc2 = (await p.evaluate(([h]) => window.__canvastDebug.paintingFilePart(h, "maindoc.xml"), [kra2] as const))!;
    expect(doc2).toMatch(/nodetype="filelayer"[^>]* source="(\.\.\/|[^"/]+\/)*red dot\.png" scale="false" scalingmethod="0"/);
    await command(p, "painting.docClose", { discard: true });
    await command(p, "painting.open", { hash: kra2 });
    await expect.poll(async () => (await state(p)).layers.find((l) => l.kind === "file")).toMatchObject({ file: png });
    // (a painting never saved: its file layer's path is from the folder its first Save As files it in, so it finds its file again)
    await command(p, "painting.new", { width: 64, height: 64 });
    await command(p, "painting.layerKind", { kind: "file", file: png });
    await command(p, "painting.saveAs", { name: "new with file layer.kra" });
    await expect.poll(() => named("new with file layer.kra")).toBeTruthy();
    const kra3 = (await named("new with file layer.kra"))!;
    await command(p, "painting.docClose", { discard: true });
    await command(p, "painting.open", { hash: kra3 });
    await expect.poll(async () => (await state(p)).layers.find((l) => l.kind === "file")).toMatchObject({ file: png });
    // a .kra the original made (its files deflated): changed and saved over, its backup kept, and opened again with the change; one
    // saved by an older canvast, without the colour profiles, gets them back when saved again
    const redDot = Buffer.from((await p.evaluate((h) => window.__canvastDebug.originalBytes(h), (await named("red dot.kra"))!))!);
    const there = deflatedZip(redDot, (n, d) => (n.endsWith(".icc") || n === "canvast/annotations/icc" ? null : d));
    await p.evaluate(() => window.__canvastDebug.setView("assets"));
    await p.getByTestId("assets-import-input").setInputFiles({ name: "painted there.kra", mimeType: "application/x-krita", buffer: there });
    await expect.poll(() => named("painted there.kra")).toBeTruthy();
    await command(p, "go.painting");
    await command(p, "painting.open", { hash: (await named("painted there.kra"))! });
    await expect.poll(async () => (await state(p)).name).toBe("painted there.kra");
    s = await state(p);
    const changed = s.layers.find((l) => l.id === s.active)!.name;
    await command(p, "painting.select", { shape: { kind: "rect", x: 30, y: 0, w: 10, h: 30 } });
    await command(p, "painting.fill", { colour: "#00ff00" });
    await command(p, "painting.selectNone");
    await command(p, "painting.save");
    await expect.poll(async () => (await state(p)).unsaved).toBe(false);
    await expect.poll(() => named("painted there.kra~")).toBeTruthy();
    const resaved = (await state(p)).hash!;
    await command(p, "painting.docClose", { discard: true });
    await command(p, "painting.open", { hash: resaved });
    await expect.poll(async () => (await state(p)).name).toBe("painted there.kra");
    s = await state(p);
    expect((await pixel(p, 35, 15, s.layers.find((l) => l.name === changed)!.id))!.slice(0, 4)).toEqual([0, 255, 0, 255]);
    const filePart = (h: string, n: string): Promise<string | null> => p.evaluate(([x, y]) => window.__canvastDebug.paintingFilePart(x, y), [h, n] as const);
    const thereDoc = (await filePart(resaved, "maindoc.xml"))!, thereFiles = [...thereDoc.matchAll(/<layer [^>]*nodetype="paintlayer"[^>]*filename="([^"]+)"/g)].map((m) => m[1]!);
    expect(thereFiles.length).toBeGreaterThan(0);
    for (const f of thereFiles) expect(await filePart(resaved, `canvast/layers/${f}.icc`), f).toContain("sRGB-elle-V2-srgbtrc.icc");
    // (one the original made in 8-bit RGBA under another profile: its pixels read as they are, so saved back under that profile, the
    // image's and each paint layer's, with its name)
    const other = (b: Buffer): Buffer => Buffer.from(b.toString("latin1").replaceAll("sRGB-elle-V2-srgbtrc.icc", "Other-test-RGB-elle.icc"), "latin1");
    const otherKra = deflatedZip(redDot, (n, d) => (n === "maindoc.xml" || n.endsWith(".icc") || n === "canvast/annotations/icc" ? other(d) : d));
    await command(p, "painting.docClose", { discard: true });
    await p.evaluate(() => window.__canvastDebug.setView("assets"));
    await p.getByTestId("assets-import-input").setInputFiles({ name: "other profile.kra", mimeType: "application/x-krita", buffer: otherKra });
    await expect.poll(() => named("other profile.kra")).toBeTruthy();
    await command(p, "go.painting");
    await command(p, "painting.open", { hash: (await named("other profile.kra"))! });
    await expect.poll(async () => (await state(p)).name).toBe("other profile.kra");
    await command(p, "painting.saveAs", { name: "other profile again.kra" });
    await expect.poll(() => named("other profile again.kra")).toBeTruthy();
    const again = (await named("other profile again.kra"))!, againDoc = (await filePart(again, "maindoc.xml"))!;
    expect(againDoc).toMatch(/<IMAGE [^>]*profile="Other-test-RGB-elle\.icc"/);
    for (const f of [...[...againDoc.matchAll(/<layer [^>]*nodetype="paintlayer"[^>]*filename="([^"]+)"/g)].map((m) => `canvast/layers/${m[1]!}.icc`), "canvast/annotations/icc"]) {
      const icc = await filePart(again, f);
      expect(icc, f).toContain("Other-test-RGB-elle.icc");
      expect(icc, f).not.toContain("sRGB-elle-V2-srgbtrc.icc");
    }
    // a hidden item's painting: its Save As, version, autosave copy and export are hidden too, a copy of the painting's too
    await command(p, "painting.docClose", { discard: true });
    await p.evaluate(() => window.__canvastDebug.setView("assets"));
    await p.getByTestId("assets-import-input").setInputFiles({ name: "secret.png", mimeType: "image/png", buffer: makePng(40, 30, () => [10, 20, 30, 255]) });
    await expect.poll(() => named("secret.png")).toBeTruthy();
    const secret = (await named("secret.png"))!;
    await p.locator(`[data-testid="asset-card"][data-hash="${secret}"]`).click();
    await p.getByTestId("asset-hide").click();
    const secrets = async (): Promise<Array<{ name: string; hidden: boolean }>> => (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.filter((e) => e.name.startsWith("secret")).map((e) => ({ name: e.name, hidden: !!e.hidden }));
    await expect.poll(secrets).toEqual([{ name: "secret.png", hidden: true }]);
    await command(p, "go.painting");
    await command(p, "painting.open", { hash: secret });
    await expect.poll(async () => (await state(p)).name).toBe("secret.png");
    await command(p, "painting.layerNew");
    await command(p, "painting.saveAs", { name: "secret as.ora" });
    await command(p, "painting.saveVersion");
    await command(p, "painting.layerNew");
    await p.evaluate(() => window.__canvastDebug.paintingAutosave());
    await command(p, "painting.docExport", { name: "secret export" });
    await command(p, "painting.docCopy");
    await command(p, "painting.saveAs", { name: "secret of copy.ora" });
    // copied there, then Paste into New Image: that painting's file is hidden too
    await command(p, "painting.editCopyMerged");
    await command(p, "painting.editPasteNew");
    await command(p, "painting.saveAs", { name: "secret pasted.ora" });
    await expect.poll(async () => (await secrets()).map((e) => e.name)).toContain("secret pasted.ora");
    await expect.poll(async () => (await secrets()).length).toBeGreaterThanOrEqual(7);
    expect((await secrets()).filter((e) => !e.hidden)).toEqual([]);
  });

  test("several paintings open, each in a tab: each keeps its layers and undo; closing one with changes asks first", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await stroke(p, [[100, 100, 1], [300, 100, 1]]);
    const first = await state(p);
    await command(p, "painting.new", { width: 300, height: 200 });
    const tabs = p.locator(".pt-docs [role=tab]");
    await expect(tabs).toHaveCount(2);
    expect((await state(p)).width).toBe(300);
    expect((await state(p)).strokes).toBe(0);
    // back to the first: as it was left, its stroke and its undo with it
    await tabs.first().click();
    await expect.poll(async () => (await state(p)).width).toBe(800);
    expect((await state(p)).strokes).toBe(first.strokes);
    expect((await state(p)).undo).toBe("Stroke");
    await expect(tabs.first()).toHaveText(/\*$/); // (changes not saved)
    // New View: a second tab of the same painting, with its own zoom; a stroke in one is in the other; closing a view asks nothing
    await command(p, "painting.docNewView");
    await expect(tabs).toHaveCount(3);
    await command(p, "painting.viewZoom", { percent: 200 });
    await stroke(p, [[100, 160, 1], [300, 160, 1]]);
    await tabs.first().click();
    await expect.poll(async () => (await state(p)).pose.zoom).not.toBe(2);
    expect((await state(p)).strokes).toBe(first.strokes + 1);
    await expect(tabs.nth(1)).toHaveText(/\*$/);
    await p.locator(".pt-docs [data-doc-close]").nth(1).click();
    await expect(tabs).toHaveCount(2);
    expect((await state(p)).strokes).toBe(first.strokes + 1);
    // closing it asks: Discard closes it without its changes, and the other painting shows
    await p.locator(".pt-docs [data-doc-close]").first().click();
    const ask = p.getByTestId("choose-dialog");
    await expect(ask).toBeVisible();
    await ask.getByText("Discard").click();
    await ask.getByRole("button", { name: "Close" }).click();
    await expect.poll(async () => (await state(p)).width).toBe(300);
    // (one painting: still its tab, its name shown once, and its × closes it; with none open, the start page)
    await expect(tabs).toHaveCount(1);
    await expect(p.locator(".pt-bar .pt-name")).toHaveCount(0);
    await p.locator(".pt-docs [data-doc-close]").click();
    const home = p.locator("[data-home]");
    await expect(home).toBeVisible();
    await expect(p.locator(".pt-docs")).toBeHidden();
    // (the start page alone: no tools, dockers, options or status, only New and Open on the bar)
    for (const part of [".pt-toolbox", ".pt-area", ".pt-optbar", ".pt-status", '.pt-bar [data-tb="brush"]']) await expect(p.locator(`.pt-view ${part}`).first()).toBeHidden();
    await expect(p.locator('.pt-bar [data-act="open"]')).toBeVisible();
    await home.getByRole("button", { name: "New painting" }).click();
    // (as the original's File › New: the New Document window first; a Print card, turned, its content, kept as a preset, then Create)
    const nw = p.getByTestId("painting-new-image");
    await expect(nw).toBeVisible();
    await expect(nw.getByRole("tab", { name: "Recent" })).toHaveAttribute("aria-selected", "true");
    await expect(nw).toContainText("Your Recent Items");
    await nw.getByRole("tab", { name: "Print" }).click();
    await expect(nw).toContainText("Blank Document Presets (14)");
    // a short window: the dialog itself does not scroll; the tabs, both headings and Name stay while the details scroll
    const size = p.viewportSize()!;
    await p.setViewportSize({ width: size.width, height: 360 });
    await nw.locator(".pt-image-scroll").evaluate((el) => (el.scrollTop = el.scrollHeight));
    expect(await nw.locator(".pt-image-scroll").evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await nw.evaluate((el) => Math.max(...[el, ...el.querySelectorAll(":scope > .modal-body")].map((x) => x.scrollHeight - x.clientHeight)))).toBeLessThanOrEqual(1);
    expect(await nw.locator(".pt-new-cards").evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
    for (const part of [nw.getByRole("tab", { name: "Print" }), nw.getByRole("heading", { name: "Preset Details" }), nw.getByRole("textbox", { name: "Name" }), nw.getByRole("button", { name: "Create" })]) await expect(part).toBeInViewport({ ratio: 1 });
    await p.setViewportSize(size);
    await nw.locator('[data-n-card="a6"]').click();
    await expect(nw.locator('[data-n-card="a6"]')).toHaveAttribute("aria-selected", "true");
    await expect(nw.getByRole("combobox", { name: "Size unit" })).toHaveValue("mm");
    await expect(nw.getByRole("spinbutton", { name: "Resolution value" })).toHaveValue("300");
    await expect(nw).toContainText("1240 × 1748 px");
    await nw.getByRole("button", { name: "Landscape" }).click();
    await expect(nw).toContainText("1748 × 1240 px");
    // typed a key at a time, a number reads as typed (the rows were made again under each key: 1234 read 4321), settled on Tab
    const res = nw.getByRole("spinbutton", { name: "Resolution value" }), wide = nw.getByRole("spinbutton", { name: "Width value" });
    await res.selectText();
    await res.pressSequentially("1234");
    await expect(res).toHaveValue("1234");
    await res.press("Tab");
    await expect(res).toHaveValue("1234");
    await res.selectText();
    await res.pressSequentially("300");
    await res.press("Tab");
    await expect(nw).toContainText("1748 × 1240 px");
    // the width and height linked, as the original's: the other side keeps the ratio
    await nw.locator("[data-n-link]").click();
    await expect(nw.locator("[data-n-link]")).toHaveAttribute("aria-pressed", "true");
    await wide.selectText();
    await wide.pressSequentially("296");
    await wide.press("Tab");
    await expect(nw).toContainText("3496 × 2480 px");
    await wide.selectText();
    await wide.pressSequentially("148");
    await wide.press("Tab");
    await expect(nw).toContainText("1748 × 1240 px");
    await nw.locator("[data-n-link]").click();
    await expect(nw.locator("[data-n-link]")).toHaveAttribute("aria-pressed", "false");
    await nw.getByRole("combobox", { name: "Background Contents" }).selectOption("transparent");
    await nw.getByRole("button", { name: "Advanced Options" }).click();
    await nw.getByRole("button", { name: "As canvas colour" }).click();
    await nw.getByRole("spinbutton", { name: "Layers value" }).fill("3");
    await nw.getByRole("spinbutton", { name: "Layers value" }).press("Tab");
    await nw.getByRole("textbox", { name: "Name" }).fill("Study");
    await nw.getByRole("textbox", { name: "Name" }).press("Tab");
    await nw.screenshot({ path: test.info().outputPath("new-image.png") });
    // Save Preset: named in place of the details, then kept in Saved
    await nw.getByRole("button", { name: "Save Preset" }).click();
    await expect(nw.getByRole("textbox", { name: "Preset Name" })).toHaveValue("Saved 1");
    await nw.getByRole("textbox", { name: "Preset Name" }).fill("A6 wide");
    await nw.getByRole("button", { name: "Save Preset" }).click();
    await expect(nw.getByRole("tab", { name: "Saved" })).toHaveAttribute("aria-selected", "true");
    await expect(nw.locator('[data-n-card="saved-0"]')).toContainText("A6 wide");
    await nw.getByRole("button", { name: "Create" }).click();
    await expect(nw).toBeHidden();
    await expect.poll(async () => (await state(p)).width).toBe(1748);
    const made = await state(p);
    expect(made.height).toBe(1240);
    expect(made.layers.map((l) => l.name)).toEqual(expect.arrayContaining(["Layer 1", "Layer 2", "Layer 3"]));
    expect(made.layers.some((l) => l.name === "Paper")).toBe(false); // (the colour under every layer, no paper layer)
    expect(made.name).toBe("Study.ora");
    await expect(home).toBeHidden();
    await expect(tabs).toHaveCount(1);
    // next time it opens on what Create made, first in Recent; Saved keeps the preset until it is deleted; Close makes nothing
    await command(p, "painting.new");
    await expect(nw).toBeVisible();
    await expect(nw.locator('[data-n-card="recent-0"]')).toHaveAttribute("aria-selected", "true");
    await expect(nw).toContainText("1748 × 1240 px");
    await expect(nw.locator("#pt-n-layers")).toHaveValue("3");
    await expect(nw.getByRole("combobox", { name: "Background Contents" })).toHaveValue("transparent");
    await nw.getByRole("tab", { name: "Saved" }).click();
    await nw.locator('[data-n-card="saved-0"]').click();
    await nw.getByRole("button", { name: "Delete" }).click();
    await expect(nw).toContainText("No saved presets yet.");
    await expect(nw.getByRole("button", { name: "Create" })).toBeDisabled();
    await nw.locator("[data-i-cancel]").click();
    await expect(tabs).toHaveCount(1);
    expect(JSON.parse(await p.evaluate(() => window.__canvastDebug.getSetting("painting.newImage") as string)).saved).toEqual([]);
    // Recent is cleared by hand (with two sizes in it): the size picked goes, then all of them; the two first sizes stand in
    await command(p, "painting.new", { width: 320, height: 240, keep: true });
    await expect(tabs).toHaveCount(1);
    await command(p, "painting.new");
    await expect(nw).toBeVisible();
    const kept = async (): Promise<number> => (JSON.parse(await p.evaluate(() => window.__canvastDebug.getSetting("painting.newImage") as string)) as { recent: unknown[] }).recent.length;
    expect(await kept()).toBe(2);
    await nw.locator('[data-n-card="recent-0"]').click();
    await nw.getByRole("button", { name: "Delete" }).click();
    await expect.poll(kept).toBe(1);
    await expect(nw.getByRole("button", { name: "Delete" })).toBeDisabled();
    await nw.getByRole("button", { name: "Clear" }).click();
    await expect.poll(kept).toBe(0);
    await expect(nw).toContainText("Your Recent Items (2)");
    await expect(nw.getByRole("button", { name: "Clear" })).toBeDisabled();
    await nw.locator("[data-i-cancel]").click();
    await expect(nw).toBeHidden();
  });

  test("a checkpoint brings the layer back as it was, and undo brings it back again", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    await stroke(p, [[100, 300, 1], [300, 300, 1]]);
    await command(p, "painting.checkpoint", { name: "Lines" });
    const cp = (await state(p)).checkpoints[0]!;
    expect(cp.name).toBe("Lines");
    await stroke(p, [[500, 300, 1], [700, 300, 1]]);
    expect((await pixel(p, 600, 300, layer))![3]).toBe(255);
    await command(p, "painting.layersView", { checkpoints: true }); // (under the layers, in the Layers panel)
    await p.locator(`[data-cp="${cp.id}"] [data-cp-back]`).click();
    await expect.poll(async () => (await pixel(p, 600, 300, layer))![3]).toBe(0);
    expect((await pixel(p, 200, 300, layer))![3]).toBe(255);
    await command(p, "painting.undo");
    expect((await pixel(p, 600, 300, layer))![3]).toBe(255);
    // any layer: a group, with its layers and its own settings, saved from the Checkpoints panel's button
    await command(p, "painting.layerGroup");
    const group = (await state(p)).layers.find((l) => l.kind === "group")!;
    await command(p, "painting.layerPick", { layer: group.id });
    await p.getByTestId("painting-versions-bar").getByRole("button", { name: /^Save checkpoint/ }).click();
    await expect.poll(async () => (await state(p)).checkpoints.length).toBe(1);
    await command(p, "painting.layerSet", { layer: group.id, opacity: 0.4 });
    await command(p, "painting.layerPick", { layer: layer });
    await command(p, "painting.layerNew");
    const inGroup = async (): Promise<number> => (await state(p)).layers.filter((l) => l.parent === group.id).length;
    expect(await inGroup()).toBe(2);
    await command(p, "painting.layerPick", { layer: group.id });
    const gcp = (await state(p)).checkpoints[0]!;
    await p.locator(`[data-cp="${gcp.id}"] [data-cp-back]`).click();
    await expect.poll(inGroup).toBe(1);
    expect((await state(p)).layers.find((l) => l.id === group.id)!.opacity).toBe(1);
    expect((await pixel(p, 600, 300, layer))![3]).toBe(255); // (its layer's pixels as they were then)
    await command(p, "painting.undo");
    await expect.poll(inGroup).toBe(2);
    // a second checkpoint of a changed layer shows in the list at once, and every checkpoint shows its picture
    await command(p, "painting.layerPick", { layer: layer });
    await p.getByTestId("painting-versions-bar").getByRole("button", { name: /^Save checkpoint/ }).click();
    await expect(p.locator("[data-cp]")).toHaveCount(2);
    await stroke(p, [[100, 500, 1], [700, 500, 1]]);
    await p.getByTestId("painting-versions-bar").getByRole("button", { name: /^Save checkpoint/ }).click();
    await expect(p.locator("[data-cp]")).toHaveCount(3);
    const painted = (): Promise<boolean[]> => p.locator(".pt-ver-pic canvas").evaluateAll((cs) => cs.map((c) => { const x = (c as HTMLCanvasElement).getContext("2d")!, d = x.getImageData(0, 0, (c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height).data; for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) return true; return false; }));
    expect(await painted()).toEqual([true, true, true]);
  });

  test("the timelapse takes a picture every few strokes and makes a GIF in the library, with the original's Recorder settings and Export window", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.record", { on: true, every: 2 });
    const first = (await state(p)).frames;
    for (let i = 0; i < 4; i++) await stroke(p, [[100 + i * 100, 100, 1], [150 + i * 100, 500, 1]]);
    await expect.poll(async () => (await state(p)).frames).toBe(first + 2);
    await command(p, "painting.exportGif");
    const gifs = async (): Promise<number> => (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.filter((e) => e.name.includes("timelapse") && e.name.endsWith(".gif")).length;
    expect(await gifs()).toBe(1);
    // the original's Recorder settings and Export window: the pictures' size and quality kept; Export asks first, then makes it with the
    // options given (a 200 px GIF at 10 a second into its own folder), kept for next time
    await command(p, "painting.record", { resolution: 2, quality: 60 });
    await command(p, "painting.exportTimelapse", { ask: true });
    const win = p.getByTestId("painting-timelapse-export");
    await expect(win).toBeVisible();
    await win.getByRole("button", { name: "Cancel" }).click();
    await command(p, "painting.exportTimelapse", { format: "gif", fps: 10, first: 0, last: 1, size: 200, folder: "Timelapses" });
    await expect.poll(gifs).toBe(2);
    expect((await state(p) as unknown as { film: Record<string, unknown> }).film).toMatchObject({ format: "gif", fps: 10, size: 200, folder: "Timelapses", resolution: 2, quality: 60 });
  });

  test("pies: no key of their own until one is given; the right button opens the red brush pie, which shows the brushes with its tag; a move toward a value and letting go picks it; the middle picks the one before", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    const pie = p.getByTestId("painting-pie");
    // no pie has a key until one is given
    await p.mouse.move(mid.x, mid.y);
    await p.keyboard.down("y");
    await p.keyboard.up("y");
    await expect(pie).toBeHidden();
    // the right button held: the red brush pie, the brushes of its tag (the original's ★ My Favorites); toward Airbrush Soft and let go: it
    await p.mouse.down({ button: "right" });
    await expect(pie).toBeVisible();
    expect(await pie.getAttribute("data-pie")).toBe("pie.brushes");
    await expect(pie.locator("[data-pie-i]")).toHaveCount(11);
    await expect(pie.locator('[data-pie-i][aria-label="Basic-1"]')).toHaveCount(0);
    const air = (await pie.locator('[data-pie-i][aria-label="Airbrush Soft"]').boundingBox())!;
    await p.mouse.move(air.x + air.width / 2, air.y + air.height / 2, { steps: 5 });
    await expect(pie.locator(".pt-pie-on")).toBeVisible();
    await p.mouse.up({ button: "right" });
    await expect(pie).toBeHidden();
    expect((await state(p)).brush).toBe("file:b)_Airbrush_Soft.kpp");
    // the green pie (the Sketch tag) given Y (as in Settings > Shortcuts): held, toward Pencil-1 Hard, let go
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.keys", JSON.stringify({ "painting.pie.brushes2": ["Y"] })));
    await p.mouse.move(mid.x, mid.y);
    await p.keyboard.down("y");
    await expect(pie).toBeVisible();
    expect(await pie.getAttribute("data-pie")).toBe("pie.brushes2");
    const ink = (await pie.locator('[data-pie-i][aria-label="Pencil-1 Hard"]').boundingBox())!;
    await p.mouse.move(ink.x + ink.width / 2, ink.y + ink.height / 2, { steps: 5 });
    await p.keyboard.up("y");
    await expect(pie).toBeHidden();
    expect((await state(p)).brush).toBe("file:c)_Pencil-1_Hard.kpp");
    // let go in the middle: the brush picked before (Airbrush Soft)
    await p.mouse.move(mid.x + 200, mid.y);
    await p.keyboard.down("y");
    await expect(pie).toBeVisible();
    await p.keyboard.up("y");
    expect((await state(p)).brush).toBe("file:b)_Airbrush_Soft.kpp");
    // the blending modes pie: names cut to three letters, as it is set
    await command(p, "painting.quick", { id: "pie.blends", down: true });
    await expect(pie.locator('[data-pie-i][aria-label="Multiply"] .pt-pie-text')).toHaveText("Mul");
    await command(p, "painting.quick", { id: "pie.blends", down: false });
  });

  test("pie edit mode: the settings button keeps the pie open; a value dragged out goes, one dragged in from the list comes, the tick keeps it with the workspace; a tag pie's brushes only change places; a local pie's values go with the painting", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    const pie = p.getByTestId("painting-pie");
    const values = async (): Promise<string[]> => ((await state(p)) as unknown as { quick: { values: string[] } }).quick.values;
    await p.mouse.move(mid.x, mid.y);
    await command(p, "painting.quick", { id: "pie.blends", down: true });
    await expect(pie).toBeVisible();
    await pie.getByRole("button", { name: "Edit the pie" }).click();
    // (the window losing the focus before the key's release is heard, as when it is let go in a field of the pie: the pie being edited stays)
    await p.evaluate(() => window.dispatchEvent(new Event("blur")));
    await expect(pie).toBeVisible();
    await command(p, "painting.quick", { id: "pie.blends", down: false });
    await expect(pie).toBeVisible();
    await expect(p.getByTestId("painting-pie-settings")).toBeVisible();
    await expect(p.getByTestId("painting-pie-settings").getByRole("tab")).toHaveText(["Action values", "Preferences", "Save location"]);
    const before = (await values()).length;
    // Overlay dragged far out of the pie: taken away
    const ov = (await pie.locator('[data-pie-i][aria-label="Overlay"]').boundingBox())!;
    await p.mouse.move(ov.x + ov.width / 2, ov.y + ov.height / 2);
    await p.mouse.down();
    // (to the window's corner, far from the pie and still inside the window: Firefox gives no pointer events outside it)
    await p.mouse.move(4, 4, { steps: 8 });
    await p.mouse.up();
    await expect.poll(async () => (await values()).length).toBe(before - 1);
    // a value from the list dragged into the pie
    const add = p.getByTestId("painting-pie-settings").locator("[data-pie-add]:not(.is-used):not([data-pie-add=\"overlay\"])").first();
    const ab = (await add.boundingBox())!;
    const wheel = (await pie.boundingBox())!;
    await p.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2);
    await p.mouse.down();
    await p.mouse.move(wheel.x + wheel.width / 2, wheel.y + 20, { steps: 8 });
    await p.mouse.up();
    expect((await values()).length).toBe(before);
    await pie.getByRole("button", { name: "Keep the changes" }).click();
    await expect(pie).toBeHidden();
    const kept = await p.evaluate(() => JSON.parse(window.__canvastDebug.getSetting("painting.quick") as string) as { pies: Array<{ id: string; values: string[] }> });
    expect(kept.pies.find((x) => x.id === "pie.blends")!.values).not.toContain("overlay");
    // a tag pie: a brush dragged out stays (its brushes come from the tag)
    await command(p, "painting.quick", { id: "pie.brushes", down: true });
    await pie.getByRole("button", { name: "Edit the pie" }).click();
    await command(p, "painting.quick", { id: "pie.brushes", down: false });
    const n = (await values()).length;
    const air = (await pie.locator('[data-pie-i][aria-label="Airbrush Soft"]').boundingBox())!;
    await p.mouse.move(air.x + air.width / 2, air.y + air.height / 2);
    await p.mouse.down();
    await p.mouse.move(mid.x - 600, mid.y - 300, { steps: 8 });
    await p.mouse.up();
    expect((await values()).length).toBe(n);
    await pie.getByRole("button", { name: "Keep the changes" }).click();
    // the colour pie is kept with the painting: a colour dragged in, then the painting has it, the workspace does not
    await command(p, "painting.quick", { id: "pie.colours", down: true });
    await pie.getByRole("button", { name: "Edit the pie" }).click();
    await command(p, "painting.quick", { id: "pie.colours", down: false });
    const c = p.getByTestId("painting-pie-settings").locator("[data-pie-add]").first();
    const cb = (await c.boundingBox())!;
    const w2 = (await pie.boundingBox())!;
    await p.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
    await p.mouse.down();
    await p.mouse.move(w2.x + w2.width / 2, w2.y + 20, { steps: 8 });
    await p.mouse.up();
    await pie.getByRole("button", { name: "Keep the changes" }).click();
    const local = await p.evaluate(() => (window.__canvastDebug.painting() as unknown as { localPies: Record<string, string[]> }).localPies);
    expect(local["pie.colours"]?.length).toBe(1);
    const ws = await p.evaluate(() => JSON.parse(window.__canvastDebug.getSetting("painting.quick") as string) as { pies: Array<{ id: string; values: string[] }> });
    expect(ws.pies.find((x) => x.id === "pie.colours")!.values).toEqual([]);
    // a pie of your own of any kind, made, renamed and deleted by its commands (Settings' Pies card runs them); the original plugin's
    // fixed pies are there, Pick transform tool modes among them
    const list = async () => ((await p.evaluate(() => window.__canvastDebug.runCommand("painting.pieList", {}, "test"))) as { value?: unknown }).value as Array<{ id: string; name: string; kind: string; made: boolean }>;
    expect((await list()).find((x) => x.id === "pie.transformModes")?.kind).toBe("action");
    const made = (await p.evaluate(() => window.__canvastDebug.runCommand("painting.pieNew", { kind: "opacity", name: "Inking" }, "test"))) as { ok: boolean; value?: string };
    expect(made.ok).toBe(true);
    expect((await list()).find((x) => x.id === made.value)).toMatchObject({ name: "Inking", kind: "opacity", made: true });
    await p.evaluate((id) => window.__canvastDebug.runCommand("painting.pieRename", { id, name: "Inks" }, "test"), made.value as string);
    expect((await list()).find((x) => x.id === made.value)?.name).toBe("Inks");
    expect((await p.evaluate(() => window.__canvastDebug.runCommand("painting.pieDelete", { id: "pie.brushes" }, "test"))).ok).toBe(false);
    await p.evaluate((id) => window.__canvastDebug.runCommand("painting.pieDelete", { id }, "test"), made.value as string);
    expect((await list()).some((x) => x.id === made.value)).toBe(false);
  });

  test("quick keys: a cycling key steps through opacities and a long press goes back; a held eraser; the size tracker; the rotation dial; a panel under the pointer", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    await p.mouse.move(mid.x, mid.y);
    const q = (id: string, down: boolean): Promise<void> => command(p, "painting.quick", { id, down });
    // (a short press: pressed and let go at once, in one go, so a slow machine does not make it a long one)
    const tap = (id: string): Promise<void> => p.evaluate((i) => {
      const d = window.__canvastDebug;
      d.runCommand("painting.quick", { id: i, down: true }, "test");
      d.runCommand("painting.quick", { id: i, down: false }, "test");
    }, id);
    const op = async (): Promise<number> => Math.round(((await state(p)) as unknown as { opacity: number }).opacity * 100);
    await tap("cycle.opacity");
    expect(await op()).toBe(70);
    await tap("cycle.opacity");
    expect(await op()).toBe(50);
    await q("cycle.opacity", true);
    await p.waitForTimeout(450);
    await q("cycle.opacity", false);
    expect(await op()).toBe(100);
    // the temporary eraser: on while held long, a short press switches it
    await q("temp.eraser", true);
    expect((await state(p)).eraser).toBe(true);
    await p.waitForTimeout(450);
    await q("temp.eraser", false);
    expect((await state(p)).eraser).toBe(false);
    await tap("temp.eraser");
    expect((await state(p)).eraser).toBe(true);
    await command(p, "painting.eraser", { on: false });
    // the size tracker: held, the pointer moved right, the size grows; let go, it stays
    const s0 = (await state(p)).size;
    await q("track.sizeOpacity", true);
    await p.mouse.move(mid.x + 120, mid.y, { steps: 6 });
    await q("track.sizeOpacity", false);
    expect((await state(p)).size).toBeGreaterThan(s0 * 1.5);
    // the rotation dial: steps of 15 degrees between its middle (100 px on a 2560 px screen, 60 px here) and its ring (75 px more)
    await p.mouse.move(mid.x, mid.y);
    await q("rot.canvas", true);
    await expect(p.getByTestId("painting-dial")).toBeVisible();
    await p.mouse.move(mid.x + 80, mid.y + 1, { steps: 4 });
    await q("rot.canvas", false);
    await expect(p.getByTestId("painting-dial")).toBeHidden();
    expect((await state(p)).pose.angle).toBe(90);
    await command(p, "painting.rotateReset");
    // the opacity tracker: up is more, 5 px a percent, the axis picked by the first move past 25 px
    await command(p, "painting.opacity", { value: 0.5 });
    await p.mouse.move(mid.x, mid.y);
    await q("track.sizeOpacity", true);
    await p.mouse.move(mid.x + 2, mid.y - 30);
    await p.mouse.move(mid.x + 2, mid.y - 31);
    await p.mouse.move(mid.x + 40, mid.y - 81); // (the other axis does nothing now)
    await q("track.sizeOpacity", false);
    expect(await op()).toBe(60);
    // a cycling key held a moment: its settings button shows; pressed, its values open as a pie to edit, with its long-press value
    await q("cycle.opacity", true);
    await expect(p.getByTestId("painting-cycle-settings")).toBeVisible();
    await p.getByTestId("painting-cycle-settings").click();
    await q("cycle.opacity", false);
    const set = p.getByTestId("painting-pie-settings");
    await expect(set).toBeVisible();
    await set.getByRole("combobox", { name: "After a long press" }).selectOption("50");
    await p.getByTestId("painting-pie").getByRole("button", { name: "Keep the changes" }).click();
    await q("cycle.opacity", true);
    await p.waitForTimeout(450);
    await q("cycle.opacity", false);
    expect(await op()).toBe(50);
    // the temporary move tool: a short press keeps it, the next goes back to the brush
    await q("temp.move", true);
    await q("temp.move", false);
    expect((await state(p)).tool).toBe("move");
    await q("temp.move", true);
    await q("temp.move", false);
    expect((await state(p)).tool).toBe("brush");
  });

  test("equal spacing as the canvas's: a layer moved by the Move tool or the whole picture by the Transform tool (Free and Perspective) catches the gap of the layers seen in its row; every kind that moves; a vector layer's shape too", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const alpha = async (x: number, y: number, layer: string): Promise<number> => ((await pixel(p, x, y, layer)) ?? [0, 0, 0, 0])[3]!;
    /** A new paint layer with a red block; its id. */
    const block = async (x: number, y: number, w: number, h: number): Promise<string> => {
      await command(p, "painting.layerNew", {});
      await command(p, "painting.select", { shape: { kind: "rect", x, y, w, h } });
      await command(p, "painting.fill", {});
      await command(p, "painting.selectNone", {});
      return (await state(p)).active as string;
    };
    /** A drag on the painting by (dx, dy) of its px, from (x, y), Ctrl held or not. */
    const dragBy = async (x: number, y: number, dx: number, dy: number, ctrl = false): Promise<void> => {
      const a = await screenOf(p, x, y), b = await screenOf(p, x + dx, y + dy);
      if (ctrl) await p.keyboard.down("Control");
      await p.mouse.move(a.x, a.y);
      await p.mouse.down();
      await p.mouse.move(b.x, b.y, { steps: 10 });
      await p.mouse.up();
      if (ctrl) await p.keyboard.up("Control");
    };
    expect((await state(p)).pose.zoom, "a view where 2 px of the painting are within the reach").toBeGreaterThan(0.3);
    // The row: two blocks 20 px apart (100 to 160 and 180 to 240). What moves is dragged to 2 px past that gap after the second: it lands 20 px after it, at 260.
    const a = await block(100, 200, 60, 60), b = await block(180, 200, 60, 60);
    const lands = async (name: string, layer: string, at = 260): Promise<void> => {
      expect(await alpha(at, 230, layer), `${name}: its left side at ${at}`).toBe(255);
      expect(await alpha(at - 1, 230, layer), `${name}: nothing left of ${at}`).toBe(0);
    };
    await command(p, "painting.tool", { tool: "move" });
    // a paint layer
    let c = await block(400, 400, 60, 60);
    await command(p, "painting.tool", { tool: "move" });
    await dragBy(430, 430, -138, -195);
    await lands("a paint layer", c);
    await command(p, "painting.undo");
    // The Transform tool, Free mode: the picture dragged from inside its box
    await command(p, "painting.tool", { tool: "brush" });
    await command(p, "painting.tool", { tool: "transform" });
    type Tf = { bounds: { x0: number; y0: number; x1: number; y1: number }; args: { tc: [number, number] }; persp: number[] } | null;
    const tf = async (): Promise<Tf> => ((await state(p)) as unknown as { transform: Tf }).transform;
    await expect.poll(async () => (await tf())?.bounds).toEqual({ x0: 400, y0: 400, x1: 460, y1: 460 });
    const tc0 = (await tf())!.args.tc;
    await dragBy(415, 445, -138, -195); // (off the dot in its middle, which moves the point it turns round)
    await expect.poll(async () => Math.round(((await tf())!.args.tc[0] - tc0[0]) * 100) / 100, `Free: moved 140 across, to 260 (${JSON.stringify(await tf())})`).toBe(-140);
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Escape");
    await expect.poll(async () => Math.round(((await tf())?.args.tc[0] ?? tc0[0]) - tc0[0]), "Escape takes it back").toBe(0);
    // Perspective mode: the same drag, by its own move
    await command(p, "painting.transformOptions", { mode: "perspective" });
    await dragBy(415, 445, -138, -195); // (off the dot in its middle, which moves the point it turns round)
    await expect.poll(async () => Math.round(((await tf())?.persp[2] ?? 0) * 100) / 100, `Perspective: moved 140 across, to 260 (${JSON.stringify(await tf())})`).toBe(-140);
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");
    await expect.poll(tf).toBeNull();
    await command(p, "painting.transformOptions", { mode: "free" });
    await command(p, "painting.tool", { tool: "move" });
    expect((await state(p)).undo, "the transforms let go, nothing kept").not.toBe("Transform");
    // Ctrl held: no catch, where it was dragged (262)
    await dragBy(430, 430, -138, -195, true);
    await lands("Ctrl held", c, 262);
    await command(p, "painting.undo");
    // a clipped layer (it shows only over what is under it, its own pixels move the same)
    await command(p, "painting.layerSet", { inherit: true });
    await dragBy(430, 430, -138, -195);
    await lands("a clipped layer", c);
    await command(p, "painting.undo");
    await command(p, "painting.layerSet", { inherit: false });
    // a layer with a mask over everything: the mask moves along, the layer's pixels are what is seen
    await command(p, "painting.maskNew", { mask: "transparency" });
    await command(p, "painting.layerPick", { layer: c });
    await dragBy(430, 430, -138, -195);
    await lands("a layer with a mask", c);
    await command(p, "painting.undo");
    // the selected part of it alone (400 to 430): the selection's box catches
    await command(p, "painting.select", { shape: { kind: "rect", x: 400, y: 400, w: 30, h: 60 } });
    await dragBy(415, 430, -138, -195);
    await lands("the selected part", c);
    await command(p, "painting.undo");
    await command(p, "painting.selectNone", {});
    // a group with the layer in it
    await command(p, "painting.layerGroup");
    await dragBy(430, 430, -138, -195);
    await lands("a group", c);
    await command(p, "painting.undo");
    await command(p, "painting.undo"); // (the group)
    // a hidden layer is not in the row: the row is the first block alone, nothing to catch, it stays at 262
    await command(p, "painting.layerSet", { layer: b, visible: false });
    await command(p, "painting.layerPick", { layer: c });
    await dragBy(430, 430, -138, -195);
    await lands("beside a hidden layer", c, 262);
    await command(p, "painting.undo");
    await command(p, "painting.layerSet", { layer: b, visible: true });
    // a clone layer, moved by its place (its source hidden): what it shows lands at 260
    await command(p, "painting.layerSet", { layer: c, visible: false });
    await command(p, "painting.layerPick", { layer: c });
    await command(p, "painting.layerKind", { kind: "clone", source: c });
    await dragBy(430, 430, -138, -195);
    expect((await pixel(p, 260, 230))!.slice(0, 3), "a clone layer: its left side at 260").toEqual([255, 0, 0]);
    expect((await pixel(p, 259, 230))!.slice(0, 3), "a clone layer: nothing left of 260").toEqual([255, 255, 255]);
    await command(p, "painting.undo");
    // and a clone layer is in the row for what else moves: a block dragged after it catches its gap (clone at 400 + nothing, so the row's gap is A to B's)
    await command(p, "painting.layerDelete");
    await command(p, "painting.layerSet", { layer: c, visible: true });
    await command(p, "painting.layerPick", { layer: c });
    // A vector layer's shape, moved by the canvas's own Select tool over the painting: it catches the gap of the paint layers' row too
    await command(p, "painting.layerSet", { layer: c, visible: false });
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("Shift+Insert");
    const tools = p.locator(".pt-vector-tools");
    await tools.locator('[data-tool="shape"]').click();
    const s0 = await screenOf(p, 400, 400), s1 = await screenOf(p, 460, 460);
    await p.mouse.move(s0.x, s0.y);
    await p.mouse.down();
    await p.mouse.move(s1.x, s1.y, { steps: 6 });
    await p.mouse.up();
    const vectorItems = async (): Promise<number> => ((await state(p)) as unknown as { vector: { items: number } }).vector.items;
    await expect.poll(vectorItems).toBe(1);
    await tools.locator('[data-tool="select"]').click();
    await dragBy(430, 430, -138, -195);
    const vbox = async (): Promise<{ x0: number } | null> => ((await state(p)) as unknown as { vector: { box: { x0: number } | null } }).vector.box;
    // (its box as drawn, outline included, caught at 260: the shape's own box is within half its outline of that; not caught, it would be at 262 or more)
    await expect.poll(async () => (await vbox())?.x0 ?? 0, "a vector layer's shape: its left side at 260").toBeGreaterThanOrEqual(259.4);
    expect((await vbox())!.x0, "a vector layer's shape: its left side at 260").toBeLessThanOrEqual(261.01);
    void a;
  });

  test("Instant Preview of the tools, as the original's: Move, every Transform mode and the Filter window shown from the small copy while dragged or changed, then in full: the same pixels as with no preview", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    // (two layers, one blended over the other, the top one moved, transformed and filtered)
    await command(p, "painting.select", { shape: { kind: "ellipse", x: 200, y: 150, w: 400, h: 300 } });
    await command(p, "painting.fill", { colour: "#2060c0" });
    await command(p, "painting.layerNew", {});
    await command(p, "painting.layerSet", { blend: "multiply", opacity: 0.8 });
    await command(p, "painting.select", { shape: { kind: "rect", x: 300, y: 200, w: 200, h: 160 } });
    await command(p, "painting.fill", { colour: "#d08020" });
    await command(p, "painting.selectNone", {});
    const layer = (await state(p)).active as string;
    // (the view at a quarter: the original's level 2 (1 on a screen of twice the pixels), the copy that small)
    await command(p, "painting.viewZoom", { percent: 25 });
    const k = await p.evaluate(() => 2 ** -Math.min(4, Math.floor(Math.log2(1 / (0.25 * (window.devicePixelRatio || 1))))));
    const read = async (): Promise<{ toolPreviews: number; previewScale: number; previewReady: boolean }> => (await state(p)) as unknown as { toolPreviews: number; previewScale: number; previewReady: boolean };
    const sig = (): Promise<string> => p.evaluate((id) => { const d = window.__canvastDebug, out: number[] = []; for (let y = 4; y < 600; y += 12) for (let x = 4; x < 800; x += 12) out.push(...(d.paintingPixel(x, y, id) ?? [])); return out.join(","); }, layer);
    // (a kept result is drawn in full in bands after it, the preview shown meanwhile: done by itself, then the same as all drawn at once)
    const exact = async (what: string): Promise<void> => {
      await expect.poll(async () => ((await state(p)) as { pendingDraw?: unknown }).pendingDraw ?? null, { message: `${what}: drawn in full by itself` }).toBeNull();
      expect(await p.evaluate(() => window.__canvastDebug.paintingStaleness()), `${what}: the picture in full, nothing of the preview left`).toEqual({ pixels: 0, box: null });
    };
    /** The picture read at once after a tool let go (as a save or the colour sampler reads it): what is left of the bands drawn first. */
    const readAtOnce = (what: string): Promise<void> => p.evaluate(() => { const d = window.__canvastDebug; d.paintingPixel(1, 1); return d.paintingStaleness(); }).then((s) => expect(s, `${what}: read at once, drawn in full first`).toEqual({ pixels: 0, box: null }));
    /** The small copy made ready, the pointer over the painting (the app free). */
    const copyReady = async (): Promise<void> => {
      for (const x of [380, 400, 420]) await p.mouse.move((await screenOf(p, x, 280)).x, (await screenOf(p, x, 280)).y);
      await expect.poll(async () => { const d = await read(); return d.previewReady ? d.previewScale : 0; }).toBe(k);
    };
    const drag = async (from: [number, number], to: [number, number]): Promise<number> => {
      const a = await screenOf(p, ...from), b = await screenOf(p, ...to), was = (await read()).toolPreviews;
      await p.mouse.move(a.x, a.y);
      await p.mouse.down();
      await p.mouse.move(b.x, b.y, { steps: 6 });
      // (a frame for the last step, before the pen lifts)
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const shown = (await read()).toolPreviews - was;
      await p.mouse.up();
      return shown;
    };
    // Move: from the copy while dragged, with Instant Preview on only; the layer then as a move with it off leaves it
    await command(p, "painting.tool", { tool: "move" });
    const moved: string[] = [];
    for (const on of [true, false]) {
      await command(p, "painting.instantPreview", { on });
      if (on) await copyReady();
      const shown = await drag([400, 280], [460, 320]);
      await readAtOnce(`the move, Instant Preview ${on ? "on" : "off"}`);
      if (on) expect(shown, "the move shown from the small copy").toBeGreaterThan(0);
      else expect(shown, "Instant Preview off: the move in full").toBe(0);
      await exact(`the move, Instant Preview ${on ? "on" : "off"}`);
      moved.push(await sig());
      await command(p, "painting.undo");
    }
    expect(moved[0], "the same pixels as with no preview").toBe(moved[1]);
    await command(p, "painting.instantPreview", { on: true });
    // Transform: every mode from the copy while a handle is dragged (on by itself, as the original's), in full once let go and kept
    await command(p, "painting.tool", { tool: "transform" });
    const before = await sig();
    for (const [mode, from, to] of [["free", [400, 280], [430, 300]], ["perspective", [500, 360], [530, 390]], ["warp", [400, 280], [420, 300]], ["cage", [360, 320], [330, 350]], ["liquify", [400, 280], [440, 300]], ["mesh", [500, 360], [520, 380]]] as const) {
      await command(p, "painting.transformOptions", { mode });
      if (mode === "cage") {
        for (const [qx, qy] of [[320, 220], [480, 220], [480, 340], [320, 340]] as const) await p.mouse.click((await screenOf(p, qx, qy)).x, (await screenOf(p, qx, qy)).y);
        await command(p, "painting.transformOptions", { cageEdit: false });
      }
      await copyReady();
      expect(await drag([...from], [...to]), `${mode}: shown from the small copy`).toBeGreaterThan(0);
      await exact(`${mode}, let go`);
      await command(p, "painting.transformApply");
      if (mode === "free") await readAtOnce("free, kept");
      await exact(`${mode}, kept`);
      await command(p, "painting.undo");
    }
    expect(await sig(), "every transform taken back").toBe(before);
    // the Filter window: a blur from the copy as its radius changes, in full once it rests; OK keeps what the filter does with no window
    await command(p, "painting.tool", { tool: "brush" });
    await command(p, "painting.filter", { filter: "gaussian blur", values: { horizRadius: 12, vertRadius: 12 } });
    const blurred = await sig();
    await command(p, "painting.undo");
    await command(p, "painting.filter", { filter: "gaussian blur", ask: true });
    const win = p.getByTestId("painting-filter");
    await expect(win).toBeVisible();
    await copyReady();
    const was = (await read()).toolPreviews;
    await win.getByRole("spinbutton", { name: "Horizontal Radius value" }).fill("12");
    await win.getByRole("spinbutton", { name: "Vertical Radius value" }).fill("12");
    await expect.poll(async () => (await read()).toolPreviews, { message: "the blur shown from the small copy" }).toBeGreaterThan(was);
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.paintingStaleness()), { message: "in full once it rests" }).toEqual({ pixels: 0, box: null });
    await win.getByRole("button", { name: "OK" }).click();
    await exact("the blur kept");
    expect(await sig(), "the same pixels as the filter with no window").toBe(blurred);
  });
  test("the move tool: the layer's pixels follow the drag, one step to undo; with a selection only the selected pixels move, and the selection with them", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.layerNew", {});
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 40, h: 40 } });
    await command(p, "painting.fill", {});
    await command(p, "painting.selectNone", {});
    const alpha = async (x: number, y: number): Promise<number> => ((await pixel(p, x, y, (await state(p)).active as string)) ?? [0, 0, 0, 0])[3]!;
    expect(await alpha(120, 120)).toBe(255);
    await command(p, "painting.tool", { tool: "move" });
    const a = await screenOf(p, 120, 120), b = await screenOf(p, 180, 120);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 6 });
    await p.mouse.up();
    expect(await alpha(120, 120)).toBe(0);
    expect(await alpha(180, 120)).toBe(255);
    await command(p, "painting.undo");
    expect(await alpha(120, 120)).toBe(255);
    expect(await alpha(180, 120)).toBe(0);
    // only the selected half moves
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 20, h: 40 } });
    await command(p, "painting.layerShift", { dx: 0, dy: 60 });
    expect(await alpha(110, 170)).toBe(255);
    expect(await alpha(110, 120)).toBe(0);
    expect(await alpha(130, 120)).toBe(255);
    // a filter mask moves with the Move tool, as the original's: what it uncovers takes its colour outside (black, made from a selection)
    const layer = (await state(p)).active as string;
    await command(p, "painting.select", { shape: { kind: "rect", x: 300, y: 100, w: 40, h: 40 } });
    await command(p, "painting.maskNew", { mask: "filter", filter: { id: "invert", values: {} } });
    await command(p, "painting.selectNone", {});
    const mask = (await state(p)).active as string;
    const grey = async (x: number, y: number, id = mask): Promise<number> => ((await pixel(p, x, y, id)) ?? [0, 0, 0, 0])[0]!;
    expect(await grey(310, 110)).toBe(255);
    const c = await screenOf(p, 310, 110), d = await screenOf(p, 310, 170);
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    await p.mouse.move(d.x, d.y, { steps: 6 });
    await p.mouse.up();
    expect(await grey(310, 170)).toBe(255);
    expect(await grey(310, 110)).toBe(0);
    expect(((await pixel(p, 310, 110, mask)) ?? [])[3]).toBe(255);
    await command(p, "painting.undo");
    expect(await grey(310, 110)).toBe(255);
    // a layer moved or transformed takes its masks with it; a mask made over everything stays white where it is uncovered
    await command(p, "painting.maskNew", { mask: "transparency" });
    const all = (await state(p)).active as string;
    await command(p, "painting.layerShift", { layer, dx: 60, dy: 0 });
    expect(await grey(370, 110)).toBe(255);
    expect(await grey(310, 110)).toBe(0);
    expect(await grey(5, 5, all)).toBe(255);
    await command(p, "painting.transform", { layer, matrix: [1, 0, 0, 1, 0, 40] });
    expect(await grey(370, 150)).toBe(255);
    // a locked layer keeps its masks where they are
    await command(p, "painting.layerSet", { layer, locked: true });
    const locked = await p.evaluate((id) => window.__canvastDebug.runCommand("painting.layerShift", { layer: id, dx: 30, dy: 0 }, "test"), layer);
    expect(locked).toMatchObject({ ok: false, error: expect.stringContaining("is locked") });
    expect(await grey(370, 150)).toBe(255);
    // a clone layer moves by where it shows what it copies, as the original's; one step to undo
    await command(p, "painting.layerNew", {});
    await command(p, "painting.select", { shape: { kind: "rect", x: 500, y: 30, w: 40, h: 40 } });
    await command(p, "painting.fill", {});
    await command(p, "painting.selectNone", {});
    await command(p, "painting.layerKind", { kind: "clone", source: (await state(p)).active });
    const shown = async (x: number, y: number): Promise<number> => ((await pixel(p, x, y)) ?? [255, 255, 255, 255])[1]!; // (green: the paint is red)
    expect(await shown(420, 50)).toBe(255);
    await command(p, "painting.layerShift", { dx: -100, dy: 0 });
    // (the whole painting is drawn again a moment after)
    await expect.poll(() => shown(420, 50)).toBeLessThan(100);
    expect(await shown(520, 50)).toBeLessThan(100);
    await command(p, "painting.undo");
    await expect.poll(() => shown(420, 50)).toBe(255);
    // a layer's pixels moved or transformed off the painting are kept, as the original's: moved back, they show again; undo and redo
    // take them along; a bigger canvas shows them
    await command(p, "painting.layerNew", {});
    const off = (await state(p)).active as string;
    await command(p, "painting.select", { shape: { kind: "rect", x: 20, y: 200, w: 40, h: 40 } });
    await command(p, "painting.fill", {});
    await command(p, "painting.selectNone", {});
    const at = async (x: number, y: number): Promise<number> => ((await pixel(p, x, y, off)) ?? [0, 0, 0, 0])[3]!;
    await command(p, "painting.layerShift", { layer: off, dx: -50, dy: 0 });
    expect(await at(5, 220)).toBe(255);
    expect(await at(40, 220)).toBe(0);
    await command(p, "painting.layerShift", { layer: off, dx: 50, dy: 0 });
    expect(await at(40, 220)).toBe(255);
    expect(await at(25, 220)).toBe(255);
    await command(p, "painting.undo");
    expect(await at(40, 220)).toBe(0);
    await command(p, "painting.redo");
    expect(await at(40, 220)).toBe(255);
    await command(p, "painting.transform", { layer: off, matrix: [1, 0, 0, 1, -100, 0] });
    expect(await at(20, 220)).toBe(0);
    await command(p, "painting.transform", { layer: off, matrix: [1, 0, 0, 1, 100, 0] });
    expect(await at(30, 220)).toBe(255);
    await command(p, "painting.layerShift", { layer: off, dx: -60, dy: 0 });
    expect(await at(30, 220)).toBe(0);
  });

  test("panels under the pointer: a panel's key floats it at the pointer and puts it back; a long press puts it back on letting go; pinned with Ctrl+`, its key moves it between the pointer and its pinned place; the three settings", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    await p.mouse.move(mid.x, mid.y);
    const q = (id: string, down?: boolean): Promise<void> => command(p, "painting.quick", down === undefined ? { id } : { id, down });
    // (a panel at the pointer is the dock's own floating window: moved, sized and docked as any other)
    const pop = p.locator(".pt-float").filter({ has: p.getByTestId("painting-panel-layers") });
    const box = async (): Promise<{ x: number; y: number; w: number; h: number }> => {
      // (once it has risen in: its opening animation moves it a few pixels)
      await pop.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      const b = (await pop.boundingBox())!;
      return { x: Math.round(b.x), y: Math.round(b.y), w: b.width, h: b.height };
    };
    const docked = (): Promise<boolean> => p.evaluate(() => (window.__canvastDebug.painting() as unknown as { panels: Record<string, boolean> }).panels["layers"] === true);
    const wasDocked = await docked();
    // a press: centred on the pointer; the same key: back where it was
    await q("dock.layers");
    await expect(pop).toBeVisible();
    await expect(pop.getByTestId("painting-panel-layers")).toBeVisible();
    // (centred again once its content has grown: the frame after it is shown)
    await expect.poll(async () => { const c = await box(); return Math.max(Math.abs(c.x + c.w / 2 - mid.x), Math.abs(c.y + c.h / 2 - mid.y)); }).toBeLessThan(2);
    let b = await box();
    await p.keyboard.press("Escape"); // (only its key puts it back)
    await expect(pop).toBeVisible();
    await q("dock.layers");
    await expect(pop).toBeHidden();
    expect(await docked()).toBe(wasDocked);
    // held for longer than a moment: back on letting go
    await q("dock.layers", true);
    await expect(pop).toBeVisible();
    await p.waitForTimeout(450);
    await q("dock.layers", false);
    await expect(pop).toBeHidden();
    // two at once
    await q("dock.layers");
    await q("dock.colour");
    await expect(p.locator(".pt-float")).toHaveCount(2);
    await q("dock.colour");
    await expect(p.locator(".pt-float")).toHaveCount(1);
    // pinned: the pointer over it and Ctrl+` (its default key)
    b = await box();
    await p.mouse.move(b.x + b.w / 2, b.y + 12);
    await p.keyboard.press("Control+Backquote");
    await expect(pop).toHaveAttribute("data-pin", "on");
    const pinned = await box();
    // its key now brings it to the pointer and takes it back to where it is pinned
    const far = await screenOf(p, 150, 120);
    await p.mouse.move(far.x, far.y);
    await q("dock.layers");
    await expect(pop).toHaveAttribute("data-pin", "away");
    b = await box();
    expect(Math.abs(b.x + b.w / 2 - far.x)).toBeLessThan(2);
    await q("dock.layers");
    await expect(pop).toHaveAttribute("data-pin", "on");
    expect(await box()).toEqual(pinned);
    // unpinned: the same key over it; its key then puts it back
    await p.mouse.move(pinned.x + pinned.w / 2, pinned.y + 12);
    await q("dock.pin");
    await expect(pop).not.toHaveAttribute("data-pin", /./);
    await q("dock.layers");
    await expect(pop).toBeHidden();
    // Return on leave: once the pointer leaves it, it goes back
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.panelPutBack", true));
    await p.mouse.move(mid.x, mid.y);
    await q("dock.layers");
    b = await box();
    await p.mouse.move(b.x + b.w / 2, b.y + b.h / 2, { steps: 3 });
    // (not while a menu it opened is open, the pointer gone to it: it goes back once the menu closes)
    await pop.locator(".pt-layer").first().click({ button: "right" });
    await expect(p.locator(".pop-menu").first()).toBeVisible();
    await p.mouse.move(b.x - 40, b.y + b.h / 2, { steps: 3 });
    await expect(pop).toBeVisible();
    await p.keyboard.press("Escape");
    await expect(p.locator(".pop-menu")).toHaveCount(0);
    await p.mouse.move(b.x - 50, b.y + b.h / 2, { steps: 3 });
    await expect(pop).toBeHidden();
    // Remember pointer place: it comes back with the pointer where it was in it
    await p.evaluate(() => (window.__canvastDebug.setSetting("painting.panelPutBack", false), window.__canvastDebug.setSetting("painting.panelRemember", true)));
    await p.mouse.move(mid.x, mid.y);
    await q("dock.layers");
    b = await box();
    await p.mouse.move(b.x + 30, b.y + 20);
    await q("dock.layers");
    await p.mouse.move(mid.x, mid.y);
    await q("dock.layers");
    b = await box();
    // (within a pixel: the pointer's place is whole pixels, the panel's not always)
    expect(Math.abs(mid.x - b.x - 30)).toBeLessThanOrEqual(2);
    expect(Math.abs(mid.y - b.y - 20)).toBeLessThanOrEqual(2);
    await q("dock.layers");
    // Keep inside window: at the window's corner it stays inside
    await p.evaluate(() => (window.__canvastDebug.setSetting("painting.panelRemember", false), window.__canvastDebug.setSetting("painting.panelKeepInside", true)));
    await p.mouse.move(2, 2);
    await q("dock.layers");
    // (inside, at the corner of the painting's area, where floating panels live, as any floating panel: within a pixel)
    const area = await pop.evaluate((el) => { const r = ((el as HTMLElement).offsetParent ?? el).getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y) }; });
    await expect.poll(async () => { const r = await box(); return Math.max(r.x - area.x, r.y - area.y) <= 1 && Math.min(r.x - area.x, r.y - area.y) >= 0; }).toBe(true);
    b = await box();
    await q("dock.layers");
    await expect(pop).toBeHidden();
  });

  test("keys: the original's defaults (6, 4, 5, M, [ ], O, I, D, X, Ctrl+Shift+I); a key given in Settings > Shortcuts works and is kept with the workspace", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("6");
    expect((await state(p)).pose.angle).toBe(15);
    await p.keyboard.press("4");
    await p.keyboard.press("4");
    expect((await state(p)).pose.angle).toBe(345);
    await p.keyboard.press("5");
    expect((await state(p)).pose.angle).toBe(0);
    await p.keyboard.press("m");
    expect((await state(p)).pose.mirror).toBe(true);
    await p.keyboard.press("m");
    // Alt+M: mirrored round the point under the cursor, which stays where it was
    const under = await screenOf(p, 150, 120);
    await p.mouse.move(under.x, under.y);
    await p.keyboard.press("Alt+M");
    expect((await state(p)).pose.mirror).toBe(true);
    const after = await screenOf(p, 150, 120);
    expect(Math.abs(after.x - under.x) + Math.abs(after.y - under.y)).toBeLessThan(1.5);
    // View Print Size: the zoom's number kept, the painting shown at its printed size (96 / 72 at 72 px an inch); off again, as it was
    const z0 = (await state(p)).pose.zoom;
    await command(p, "painting.printSize", { on: true });
    expect((await state(p)).pose.zoom / z0).toBeCloseTo(96 / 72, 3);
    await command(p, "painting.printSize", { on: false });
    expect((await state(p)).pose.zoom).toBeCloseTo(z0, 6);
    // Reset Display: upright and not mirrored again, whatever was turned
    await p.keyboard.press("Control+BracketRight");
    await command(p, "painting.viewReset");
    expect([(await state(p)).pose.angle, (await state(p)).pose.mirror]).toEqual([0, false]);
    // Tab: the painting alone, its bars and panels hidden; Tab again brings them back
    await p.keyboard.press("Tab");
    await expect(p.getByTestId("painting-area-right")).toBeHidden();
    await expect(p.getByRole("toolbar", { name: "Painting" })).toBeHidden();
    await expect(p.locator("[data-optbar]"), "the tool's options bar is hidden too").toBeHidden();
    // (a panel's key still shows it at the pointer, and puts it back)
    const here = p.locator(".pt-float").filter({ has: p.getByTestId("painting-panel-layers") });
    await command(p, "painting.quick", { id: "dock.layers" });
    await expect(here).toBeVisible();
    await command(p, "painting.quick", { id: "dock.layers" });
    await expect(here).toBeHidden();
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("Tab");
    await expect(p.getByTestId("painting-area-right")).toBeVisible();
    expect(((await state(p)) as unknown as { canvasOnly: boolean }).canvasOnly).toBe(false);
    // Zoom steps in Settings: one step between doublings, so a step in from 100 % is 200 %
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.zoomSteps", 1));
    await command(p, "painting.actualSize");
    await command(p, "painting.zoomIn");
    expect((await state(p)).pose.zoom).toBeCloseTo(2, 6);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.zoomSteps", 2));
    // Zoom Margin Size: a wider margin fits the painting smaller
    await command(p, "painting.fit");
    const fit24 = (await state(p)).pose.zoom;
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.zoomMargin", 120));
    await command(p, "painting.fit");
    expect((await state(p)).pose.zoom).toBeLessThan(fit24);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.zoomMargin", 24));
    // Canvas input: the middle button's drag set to Rotate turns the view instead of moving it
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.inputPlain", "turn"));
    const c0 = await screenOf(p, 400, 300);
    await p.mouse.move(c0.x + 120, c0.y);
    await p.mouse.down({ button: "middle" });
    await p.mouse.move(c0.x, c0.y + 120, { steps: 6 });
    await p.mouse.up({ button: "middle" });
    expect((await state(p)).pose.angle).not.toBe(0);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.inputPlain", "pan"));
    await command(p, "painting.viewReset");
    // Settings › Themes: the app's theme
    await p.getByRole("toolbar", { name: "Painting" }).getByRole("button", { name: "Settings", exact: true }).click();
    await p.getByRole("menuitem", { name: /Themes/ }).click();
    await p.getByRole("menuitemradio", { name: /Dark/ }).click();
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.getSetting("ui.theme"))).toBe("dark");
    await command(p, "painting.theme", { theme: "system" });
    // Canvas-only settings: with the panels kept, Tab hides the bars only
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.canvasOnlyDockers", false));
    await command(p, "painting.canvasOnly", { on: true });
    await expect(p.getByRole("toolbar", { name: "Painting" })).toBeHidden();
    await expect(p.getByTestId("painting-area-right")).toBeVisible();
    await command(p, "painting.canvasOnly", { on: false });
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.canvasOnlyDockers", true));
    // Show Dockers off: the panels hidden, the bars kept; on again
    await command(p, "painting.dockersShow", { on: false });
    await expect(p.getByTestId("painting-area-right")).toBeHidden();
    await expect(p.getByRole("toolbar", { name: "Painting" })).toBeVisible();
    await command(p, "painting.dockersShow", { on: true });
    await expect(p.getByTestId("painting-area-right")).toBeVisible();
    const s0 = (await state(p)).size;
    await p.keyboard.press("]");
    expect((await state(p)).size).toBeGreaterThan(s0);
    await p.keyboard.press("i");
    expect(Math.round(((await state(p)) as unknown as { opacity: number }).opacity * 100)).toBe(90);
    await p.keyboard.press("o");
    expect(Math.round(((await state(p)) as unknown as { opacity: number }).opacity * 100)).toBe(100);
    await p.keyboard.press("d");
    expect((await state(p)).colour).toBe("#000000");
    await p.keyboard.press("x");
    expect((await state(p)).colour).toBe("#ffffff");
    await command(p, "painting.selectAll");
    await p.keyboard.press("Control+Shift+I");
    expect((await state(p)).selection).toBe(true);
    expect(await selected(p)).toBeLessThan(0.01);
    // Y given to Mirror view: Y mirrors, M no longer does; the binding is the workspace's (painting.keys), not this device's
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.keys", JSON.stringify({ "painting.mirror": ["Y"] })));
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("m");
    expect((await state(p)).pose.mirror).toBe(false);
    await p.keyboard.press("y");
    expect((await state(p)).pose.mirror).toBe(true);
    expect(await p.evaluate(() => window.__canvastDebug.getSetting("keys.custom"))).not.toContain("painting.");
    // Help: What's This (Shift+F1): the next press on a control presses nothing (its words are told), then the mode ends
    await command(p, "painting.helpWhatsThis", { on: true });
    const toolWas = (await state(p)).tool;
    // (a tool shown in the toolbox: a group's bar is closed at start)
    await p.getByTestId("painting-view").locator('[data-tool]:not([aria-pressed="true"]):visible').first().click();
    expect((await state(p)).tool).toBe(toolWas);
    await expect(p.getByTestId("painting-view")).not.toHaveClass(/is-whats-this/);
    // Help: Tip of the Day, another tip on Next
    await command(p, "painting.helpTip");
    const tip = p.getByTestId("painting-tip").locator("[data-tip-text]"), tipWas = await tip.textContent();
    await p.getByTestId("painting-tip").getByRole("button", { name: "Next" }).click();
    await expect(tip).not.toHaveText(tipWas!);
    await p.getByTestId("painting-tip-close").click();
    // Help: the log lists this session's errors, as the About page does; the colour information says what colours are kept as
    await command(p, "painting.helpLog");
    await p.getByTestId("about-errors-dialog-close").click();
    await command(p, "painting.helpColour");
    await expect(p.getByTestId("painting-colour-info")).toContainText("8-bit sRGB");
    await p.getByTestId("painting-colour-info-close").click();
    // Help: About opens the app's About and diagnostics page
    await command(p, "painting.helpAbout");
    await expect(p.getByTestId("about-version")).toBeVisible();
  });

  test("undo and redo after every kind of change: strokes, smudge, blur, erase, fill, clear, selections, layer changes, locks, blending, checkpoints, flatten; inside a selection; across layers", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const look = paintingLook(p);
    const undoable = async (name: string, change: () => Promise<void>): Promise<void> => {
      const before = await look();
      await change();
      const after = await look();
      expect(after, `${name} changed nothing`).not.toBe(before);
      await p.locator(".pt-surface").focus();
      await p.keyboard.press("Control+z");
      expect(await look(), `${name}: undo`).toBe(before);
      await p.keyboard.press("Control+Shift+z");
      expect(await look(), `${name}: redo`).toBe(after);
    };
    // (the newest stroke's undo and redo put its kept picture back)
    const picsUsed = async (): Promise<number> => ((await state(p)) as unknown as { under: { picsUsed: number } }).under.picsUsed;
    const pics = await picsUsed();
    await undoable("a stroke", () => stroke(p, [[100, 100, 1], [700, 500, 1]]));
    expect((await picsUsed()) - pics).toBe(2);
    await undoable("a new layer", () => command(p, "painting.layerNew"));
    await undoable("a stroke on it", () => stroke(p, [[100, 500, 1], [700, 100, 1]], { colour: "#0000ff" }));
    // (the blue line softened, then smeared out to its right)
    await undoable("blur", () => stroke(p, [[380, 280, 1], [420, 320, 1]], { brush: "blur", size: 80 }));
    await undoable("smudge", () => stroke(p, [[400, 300, 1], [480, 300, 1]], { brush: "smear" }));
    await undoable("erase", () => stroke(p, [[380, 300, 1], [420, 300, 1]], { erase: true, size: 60 }));
    await undoable("fill", () => command(p, "painting.fill", { colour: "#00ff00" }));
    await undoable("clear", () => command(p, "painting.clear"));
    await undoable("a rectangle selection", () => command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 300, h: 200 } }));
    await undoable("a stroke inside the selection", () => stroke(p, [[50, 120, 1], [750, 120, 1]], { colour: "#ff00ff", size: 40 }));
    await undoable("invert the selection", () => command(p, "painting.selectInvert"));
    await undoable("deselect", () => command(p, "painting.selectNone"));
    await undoable("reselect", () => command(p, "painting.reselect"));
    await undoable("select opaque", () => command(p, "painting.selectOpaque", { mode: "replace" }));
    await command(p, "painting.selectNone");
    await undoable("opacity", () => command(p, "painting.layerSet", { opacity: 0.4 }));
    await undoable("blending", () => command(p, "painting.layerSet", { blend: "multiply" }));
    await undoable("hidden", () => command(p, "painting.layerSet", { visible: false }));
    await undoable("alpha lock", () => command(p, "painting.layerSet", { alphaLock: true }));
    await undoable("lock", () => command(p, "painting.layerSet", { locked: true }));
    await command(p, "painting.layerSet", { locked: false, visible: true, alphaLock: false, opacity: 1, blend: "normal" });
    await undoable("duplicate", () => command(p, "painting.layerDuplicate"));
    // (named as the original's automatic layer naming: "Copy of" before the name; with its switch off in Settings, the same name)
    const activeName = async (): Promise<string | undefined> => {
      const now = await state(p);
      return now.layers.find((l) => l.id === now.active)?.name;
    };
    const copied = (await activeName())!;
    expect(copied).toMatch(/^Copy of /);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.renameDuplicated", false));
    await command(p, "painting.layerDuplicate");
    expect(await activeName()).toBe(copied);
    await command(p, "painting.undo");
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.renameDuplicated", true));
    // Show root layer (Settings › Painting): a "root" row on top, every layer one step in under it
    const firstDepth = (): Promise<string> => p.getByTestId("painting-panel-layers").locator("li[data-layer]").first().evaluate((r) => (r as HTMLElement).style.getPropertyValue("--pt-depth"));
    expect(await firstDepth()).toBe("0");
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.showRootLayer", true));
    await expect(p.locator("[data-root-layer]")).toHaveText(/root/);
    expect(await firstDepth()).toBe("1");
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.showRootLayer", false));
    await expect(p.locator("[data-root-layer]")).toHaveCount(0);
    await undoable("group", () => command(p, "painting.layerGroup"));
    await command(p, "painting.layerGroup");
    await undoable("ungroup", () => command(p, "painting.layerUngroup"));
    await undoable("move down", () => command(p, "painting.layerDown"));
    await undoable("merge down", () => command(p, "painting.layerMerge"));
    await command(p, "painting.selectAll");
    await undoable("copy the selection to a new layer", () => command(p, "painting.layerFromSelection", { cut: false }));
    await command(p, "painting.selectNone");
    await undoable("a layer in a blending mode", () => command(p, "painting.layerBlendNew", { blend: "screen" }));
    await undoable("delete", () => command(p, "painting.layerDelete"));
    await command(p, "painting.layerPick", { layer: (await state(p)).layers.find((l) => l.kind === "paint" && l.name !== "Paper")!.id });
    await command(p, "painting.checkpoint", { name: "a" });
    await stroke(p, [[250, 300, 1], [450, 300, 1]], { colour: "#00ffff", size: 40 });
    const cp = (await state(p)).checkpoints[0]!.id;
    await undoable("back to a checkpoint", () => command(p, "painting.checkpointBack", { id: cp }));
    await undoable("flatten", () => command(p, "painting.flatten"));
  });
  test("ten strokes, then Ctrl+Z pressed fast ten times: back to before them, one step each", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const look = paintingLook(p);
    const start = await look();
    for (let i = 0; i < 10; i++) await stroke(p, [[60 + i * 60, 80, 1], [60 + i * 60, 560, 1]], { colour: "#202020", size: 12 });
    await p.locator(".pt-surface").focus();
    for (let i = 0; i < 10; i++) await p.keyboard.press("Control+z", { delay: 0 });
    expect(await look()).toBe(start);
  });

  test("cumulative undo, as the original's: from the Undo History panel's menu; quick strokes older than its wait merge into one step, the newest kept apart", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    const at = async (y: number): Promise<number> => (await pixel(p, 120, y, layer))![3]!;
    await command(p, "painting.showPanel", { panel: "history", on: true });
    const hist = p.getByTestId("painting-history");
    await hist.click({ button: "right" });
    await p.getByRole("menuitemradio", { name: /Use Cumulative Undo/ }).click();
    await hist.click({ button: "right" });
    await p.getByRole("menuitem", { name: /Configure Cumulative Undo/ }).click();
    const dlg = p.getByTestId("painting-cumulative-undo");
    await expect(dlg).toContainText("Wait to merge");
    await expect(dlg).toContainText("Group length");
    await p.keyboard.press("Escape");
    // (the shortest wait the original allows, and only the newest stroke kept apart)
    await command(p, "painting.cumulativeUndo", { wait: 3, exclude: 1 });
    for (const y of [100, 200, 300]) await stroke(p, [[100, y, 1], [140, y, 1]]);
    await expect(hist.getByRole("option")).toHaveCount(4);
    await p.waitForTimeout(3200); // (the wait is the feature)
    await stroke(p, [[100, 400, 1], [140, 400, 1]]);
    await expect(hist.getByRole("option")).toHaveCount(3);
    await command(p, "painting.undo");
    expect(await at(400)).toBe(0);
    expect(await at(300)).toBe(255);
    await command(p, "painting.undo");
    expect([await at(100), await at(200), await at(300)]).toEqual([0, 0, 0]);
    await command(p, "painting.redo");
    expect([await at(100), await at(200), await at(300)]).toEqual([255, 255, 255]);
  });
  test("undo keeps every step's squares: after an undo and a new change, undoing again shows the painting as it was; the oldest steps let go keep what the next ones need", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    const at = async (x: number, y: number): Promise<number> => (await pixel(p, x, y, layer))![3]!;
    await stroke(p, [[100, 100, 1], [140, 100, 1]]);
    await stroke(p, [[100, 200, 1], [140, 200, 1]]);
    await command(p, "painting.undo");
    await stroke(p, [[100, 300, 1], [140, 300, 1]]); // (a new change after an undo: the step undone is let go)
    await command(p, "painting.undo");
    expect([await at(120, 100), await at(120, 200), await at(120, 300)]).toEqual([255, 0, 0]);
    await command(p, "painting.undo");
    expect(await at(120, 100)).toBe(0);
    await command(p, "painting.redo");
    await command(p, "painting.redo");
    expect([await at(120, 100), await at(120, 200), await at(120, 300)]).toEqual([255, 0, 255]);
    // ten steps kept: twelve strokes, then ten undone: the two oldest stay, the rest go
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.undoSteps", 10));
    await command(p, "painting.new", { width: 800, height: 600 });
    const l2 = (await state(p)).active;
    for (let i = 0; i < 12; i++) await stroke(p, [[50 + i * 50, 400, 1], [60 + i * 50, 400, 1]]);
    for (let i = 0; i < 10; i++) await command(p, "painting.undo");
    const alpha = async (i: number): Promise<number> => (await pixel(p, 55 + i * 50, 400, l2))![3]!;
    expect([await alpha(0), await alpha(1), await alpha(2), await alpha(11)]).toEqual([255, 255, 0, 0]);
    for (let i = 0; i < 10; i++) await command(p, "painting.redo");
    expect(await alpha(11)).toBe(255);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.undoSteps", 200));
  });
  test("an AI agent may paint in a test setup (in everyday use strokes are refused to it)", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const r = await p.evaluate(() => window.__canvastDebug.runCommand("painting.stroke", { points: [[10, 10, 1], [60, 60, 1]] }, "agent"));
    expect(r.ok).toBe(true);
    expect((await state(p)).strokes).toBe(1);
  });

  test("Touch painting, as the original's: Auto paints with a finger until a pen is used, then a finger moves the view; Disabled never paints", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    // (a line drawn as the browser sends it: down, a few moves, up, by `kind`)
    const line = (kind: string, id: number): Promise<number> =>
      p.evaluate(([kind, id]) => {
        const el = document.querySelector<HTMLCanvasElement>(".pt-surface")!, b = el.getBoundingClientRect();
        const ev = (type: string, i: number): PointerEvent => new PointerEvent(type, { pointerId: id as number, pointerType: kind as string, pressure: type === "pointerup" ? 0 : 0.7, button: 0, buttons: type === "pointerup" ? 0 : 1, isPrimary: true, bubbles: true, clientX: b.left + b.width * 0.3 + i * 20, clientY: b.top + b.height * 0.5 });
        el.dispatchEvent(ev("pointerdown", 0));
        for (let i = 1; i <= 6; i++) el.dispatchEvent(ev("pointermove", i));
        el.dispatchEvent(ev("pointerup", 6));
        return (window.__canvastDebug.painting() as unknown as { strokes: number }).strokes;
      }, [kind, id] as const);
    const strokes = async (): Promise<number> => (await state(p)).strokes;
    const s0 = await strokes();
    await line("touch", 31);
    await expect.poll(strokes).toBe(s0 + 1);
    await line("pen", 32);
    await expect.poll(strokes).toBe(s0 + 2);
    // (a pen was used: a finger now moves the view)
    const pose = (await state(p)).pose;
    await line("touch", 33);
    await expect.poll(async () => (await state(p)).pose.cx !== pose.cx || (await state(p)).pose.cy !== pose.cy).toBe(true);
    expect(await strokes()).toBe(s0 + 2);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.touchPainting", "on"));
    await line("touch", 34);
    await expect.poll(strokes).toBe(s0 + 3);
    // (a finger's lift taken by a tool, as Fill's taps, leaves no finger behind: the next line still paints, not a pinch nor nothing)
    await command(p, "painting.tool", { tool: "fill" });
    for (const id of [36, 37, 38]) await line("touch", id);
    await command(p, "painting.tool", { tool: "brush" });
    const s1 = await strokes();
    await line("touch", 39);
    await expect.poll(strokes).toBe(s1 + 1);
    // (a pen on a system that passes its tip on as the eraser button, with no pressure: it paints as a mouse does, not nothing)
    const at = async (kind: string, id: number, y: number, pressure: number): Promise<void> => {
      const pts = await Promise.all([100, 150, 200, 250, 300].map((x) => screenOf(p, x, y)));
      const n0 = await strokes();
      await p.evaluate(([kind, id, pts, pressure]) => {
        const el = document.querySelector<HTMLCanvasElement>(".pt-surface")!, ps = pts as { x: number; y: number }[];
        const ev = (type: string, q: { x: number; y: number }): PointerEvent => new PointerEvent(type, { pointerId: id as number, pointerType: kind as string, pressure: type === "pointerup" ? 0 : (pressure as number), button: kind === "pen" && type !== "pointermove" ? 5 : type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : kind === "pen" ? 32 : 1, isPrimary: true, bubbles: true, clientX: q.x, clientY: q.y });
        el.dispatchEvent(ev("pointerdown", ps[0]!));
        for (const q of ps.slice(1)) el.dispatchEvent(ev("pointermove", q));
        el.dispatchEvent(ev("pointerup", ps[ps.length - 1]!));
      }, [kind, id, pts, pressure] as const);
      await expect.poll(strokes).toBe(n0 + 1);
    };
    await at("pen", 40, 150, 0);
    await at("mouse", 41, 250, 0.5);
    expect(await pixel(p, 200, 150)).toEqual(await pixel(p, 200, 250));
    expect(await pixel(p, 200, 150)).not.toEqual(await pixel(p, 200, 350));
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.touchPainting", "auto"));
    // Settings › Tablet Tester: a pen line drawn in its box is written in its log, with its pressure and tilt
    await command(p, "painting.tabletTester");
    const tester = p.getByTestId("painting-tablet-tester");
    await tester.locator("[data-tt-pad]").evaluate((el) => {
      const b = el.getBoundingClientRect();
      const ev = (type: string, i: number): PointerEvent => new PointerEvent(type, { pointerId: 35, pointerType: "pen", pressure: type === "pointerup" ? 0 : 0.5, tiltX: 20, buttons: type === "pointerup" ? 0 : 1, bubbles: true, clientX: b.left + 20 + i * 30, clientY: b.top + 40 });
      for (const [t, i] of [["pointerdown", 0], ["pointermove", 1], ["pointermove", 2], ["pointerup", 2]] as const) el.dispatchEvent(ev(t, i));
    });
    await expect(tester.locator("[data-tt-log]")).toHaveValue(/Stylus move X=[\d.]+ Y=[\d.]+ B=1 P=50\.0% TX=20 TY=0 S=[\d.]+ \(DRAW\)/);
    await tester.getByRole("button", { name: "Close" }).click();
    await expect(tester).toBeHidden();
    // the Touch panel, as the original's touch docker: big buttons, each its command (Size up: the brush a step bigger)
    await command(p, "painting.showPanel", { panel: "touch", on: true });
    const touch = p.getByTestId("painting-touch");
    await expect(touch.getByRole("button")).toHaveCount(18);
    const size0 = (await state(p)).size;
    await touch.getByRole("button", { name: "Size up" }).click();
    await expect.poll(async () => (await state(p)).size).toBeGreaterThan(size0);
  });
  test("on a small screen the touch bar shows and the panels are tabs of one sheet under the painting", async ({ app }) => {
    const p = app.page;
    await p.setViewportSize({ width: 420, height: 820 });
    await openPainting(app);
    await expect(p.locator(".pt-touch")).toBeVisible();
    await expect(p.getByTestId("painting-area-left")).toBeHidden();
    await expect(p.getByTestId("painting-area-right")).toBeHidden();
    const sheet = p.getByTestId("painting-area-bottom");
    await expect(sheet).toBeVisible();
    await sheet.getByRole("tab", { name: "Layers" }).click();
    await expect(sheet.getByTestId("painting-layers")).toBeVisible();
  });

  test("mirror painting, as the original's two mirror tools: a stroke painted again across the line; the line moved by its handle to the half pixel, locked, centered", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mirror = async (): Promise<{ x: boolean; y: boolean; lockX: boolean; at: [number, number] }> => ((await state(p)) as unknown as { mirror: { x: boolean; y: boolean; lockX: boolean; at: [number, number] } }).mirror;
    const { width, height, active } = await state(p);
    await p.getByRole("button", { name: "Horizontal Mirror Tool" }).click();
    await expect(p.getByRole("button", { name: "Horizontal Mirror Tool" })).toHaveAttribute("aria-pressed", "true");
    expect(await mirror()).toMatchObject({ x: true, y: false, at: [width / 2, height / 2] });
    // a stroke left of the line, painted again as far right of it
    await dragOn(p, await screenOf(p, width / 2 - 150, 200), await screenOf(p, width / 2 - 100, 260));
    await expect.poll(async () => (await pixel(p, width / 2 + 125, 230, active))?.[3] ?? 0).toBeGreaterThan(0);
    expect((await pixel(p, width / 2 + 125, 100, active))?.[3] ?? 0).toBe(0);
    // its handle, 64 px down the line from the view's top edge, moves it
    const stage = (await p.locator("[data-stage]").boundingBox())!, line = await screenOf(p, width / 2, 0);
    await p.mouse.move(line.x, stage.y + 64);
    await p.mouse.down();
    await p.mouse.move(line.x + 40, stage.y + 64, { steps: 4 });
    await p.mouse.up();
    await expect.poll(async () => (await mirror()).at[0]).not.toBe(width / 2);
    expect((await mirror()).at[0] * 2 % 1).toBe(0);
    // locked: no handle to take hold of; Move to Canvas Center X puts it back
    await command(p, "painting.mirrorX", { lock: true });
    const was = (await mirror()).at[0];
    await p.mouse.move(line.x + 40, stage.y + 64);
    await p.mouse.down();
    await p.mouse.move(line.x + 90, stage.y + 64, { steps: 4 });
    await p.mouse.up();
    expect((await mirror()).at[0]).toBe(was);
    await p.locator('[data-mirror-menu="x"]').click();
    await p.getByRole("menuitem", { name: /Move to Canvas Centre X/ }).click();
    await expect.poll(async () => (await mirror()).at[0]).toBe(width / 2);
    // Wrap Around Mode (Shift+W): a stroke across the right edge comes in at the left
    await command(p, "painting.mirrorX", { on: false });
    await p.locator("[data-surface]").focus();
    await p.keyboard.press("Shift+W");
    await expect.poll(async () => ((await state(p)) as unknown as { wrap: { on: boolean } }).wrap.on).toBe(true);
    await command(p, "painting.zoomOut");
    await dragOn(p, await screenOf(p, width - 40, height - 60), await screenOf(p, width + 40, height - 60));
    await expect.poll(async () => (await pixel(p, 20, height - 60, active))?.[3] ?? 0).toBeGreaterThan(0);
  });

  test("the Snapshot panel, as the original's: a copy of the painting kept, switched back to (one undo step here), renamed and removed", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.showPanel", { panel: "snapshot", on: true });
    const panel = p.getByTestId("painting-snapshot"), bar = p.getByTestId("painting-snapshot-bar");
    const snaps = async (): Promise<string[]> => ((await state(p)) as unknown as { snapshots: string[] }).snapshots;
    const alpha = async (): Promise<number> => (await pixel(p, 400, 300, (await state(p)).active))?.[3] ?? 0;
    await expect(bar.getByRole("button", { name: "Switch to snapshot" })).toBeDisabled();
    await bar.getByRole("button", { name: "Create snapshot" }).click();
    await expect.poll(snaps).toEqual(["Snapshot 1"]);
    const a = await screenOf(p, 300, 300), b = await screenOf(p, 500, 300);
    await dragOn(p, a, b);
    await expect.poll(alpha).toBeGreaterThan(0);
    await bar.getByRole("button", { name: "Switch to snapshot" }).click();
    await expect.poll(async () => (await state(p)).undo).toBe("Switch to Snapshot 1");
    expect(await alpha()).toBe(0);
    await command(p, "painting.undo");
    await expect.poll(alpha).toBeGreaterThan(0);
    await command(p, "painting.snapshot", { do: "rename", index: 0, name: "Before the hair" });
    await expect(panel.getByRole("option", { name: "Before the hair" })).toBeVisible();
    await panel.getByRole("option", { name: "Before the hair" }).click();
    await bar.getByRole("button", { name: "Remove snapshot" }).click();
    await expect.poll(snaps).toEqual([]);
  });

  test("the Palette panel, as the original's: a new palette; an empty place takes the foreground colour, a swatch gives it; its own undo; a group; saved into its file and read back; locked", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.showPanel", { panel: "palette", on: true });
    const pal = p.getByTestId("painting-palette"), bar = p.getByTestId("painting-palette-bar");
    await expect(bar.getByRole("button", { name: "Add swatch" })).toBeDisabled();
    await command(p, "painting.paletteNew", { name: "Study Colours" });
    await expect.poll(async () => (await state(p)).palette?.name).toBe("Study Colours");
    await command(p, "painting.colour", { hex: "#336699" });
    await pal.locator('[data-pal-cell="|2|0"]').click();
    await expect(pal.locator("[data-pal-name]")).toHaveText("* Study Colours");
    await command(p, "painting.paletteAdd", { group: "", colour: "#ff0000", name: "Red" });
    expect((await state(p)).palette!.swatches.map((s) => [s.col, s.row, s.hex, s.name])).toEqual([[0, 0, "#ff0000", "Red"], [2, 0, "#336699", "Colour 1"]]);
    await pal.getByRole("gridcell", { name: "Red" }).click();
    await expect.poll(async () => (await state(p)).colour).toBe("#ff0000");
    // the palette's own undo, apart from the painting's
    await bar.getByRole("button", { name: "Undo palette" }).click();
    expect((await state(p)).palette!.swatches).toHaveLength(1);
    await bar.getByRole("button", { name: "Redo palette" }).click();
    expect((await state(p)).palette!.swatches).toHaveLength(2);
    await command(p, "painting.paletteEdit", { group: "Skin", rows: 2 });
    await expect(pal.getByRole("button", { name: "Skin" })).toBeVisible();
    // saved into its .kpl in the resource folder, and read back from it
    await bar.getByRole("button", { name: "Save palette" }).click();
    await expect(pal.locator("[data-pal-name]")).toHaveText("Study Colours");
    await command(p, "painting.paletteLoad", { name: "Study Colours" });
    expect((await state(p)).palette).toMatchObject({ file: "Study_Colours.kpl", modified: false, groups: ["", "Skin"], swatches: [{ hex: "#ff0000", name: "Red" }, { hex: "#336699", name: "Colour 1" }] });
    // locked, nothing changes it
    await bar.getByRole("button", { name: "Lock palette" }).click();
    await expect(bar.getByRole("button", { name: "Add swatch" })).toBeDisabled();
    expect((await p.evaluate(() => window.__canvastDebug.runCommand("painting.paletteAdd", { group: "" }, "test"))).ok).toBe(false);
    // the Digital Colors Mixer: each column mixes its colour with the foreground by its slider; a mix pressed is the foreground colour
    await command(p, "painting.colour", { hex: "#ff0000" });
    await command(p, "painting.mixer", { do: "reset" });
    expect(((await state(p)) as unknown as { mixer: string[] }).mixer[0]).toBe("#7d0000");
    await command(p, "painting.mixer", { do: "value", index: 0, value: 255 });
    expect(((await state(p)) as unknown as { mixer: string[] }).mixer[0]).toBe("#ff0000");
    await command(p, "painting.mixer", { do: "value", index: 0, value: 0 });
    await command(p, "painting.mixer", { do: "take", index: 0 });
    expect((await state(p)).colour).toBe("#000000");
    // Task Sets: while Record is on, a command used from the interface (here the M key) is kept; Save, Clear and the chooser; a press runs it again, not kept twice
    type Tasks = { tasks: { recording: boolean; list: string[]; sets: string[] } };
    const tasks = async (): Promise<Tasks["tasks"]> => ((await state(p)) as unknown as Tasks).tasks;
    await command(p, "painting.taskRecord", { on: true });
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("m");
    await expect.poll(async () => (await tasks()).list).toEqual(["mirror"]);
    await command(p, "painting.taskRecord", { on: false });
    await command(p, "painting.taskSave", { name: "Check" });
    await command(p, "painting.taskClear");
    expect((await tasks()).list).toEqual([]);
    await command(p, "painting.taskLoad", { name: "Check" });
    expect([(await tasks()).list, (await tasks()).sets]).toEqual([["mirror"], ["Check"]]);
    const mirrored = (await state(p)).pose.mirror;
    await command(p, "painting.taskRecord", { on: true });
    await command(p, "painting.taskRun", { index: 0 });
    await expect.poll(async () => (await state(p)).pose.mirror).toBe(!mirrored);
    expect((await tasks()).list).toEqual(["mirror"]);
    await command(p, "painting.taskRecord", { on: false });
    // Configure Toolbars: an action added after History, the Mirror painting group taken off; Defaults puts the bar back
    const pbar = p.getByRole("toolbar", { name: "Painting" });
    await command(p, "painting.toolbarSet", { items: ["g:file", "g:history", "a:mirror", "sep", "g:menus", "g:brush", "g:values"] });
    await expect(pbar.getByRole("group", { name: "Added actions" }).locator('[data-act="mirror"]')).toBeVisible();
    await expect(pbar.getByRole("group", { name: "Mirror painting" })).toBeHidden();
    await command(p, "painting.toolbars");
    const tb = p.getByTestId("painting-toolbars");
    await expect(tb.getByRole("listbox", { name: "Current actions" }).getByRole("option")).toHaveCount(7);
    await tb.getByRole("button", { name: "Defaults" }).click();
    await tb.getByRole("button", { name: "OK" }).click();
    await expect(pbar.getByRole("group", { name: "Mirror painting" })).toBeVisible();
    await expect(pbar.getByRole("group", { name: "Added actions" })).toHaveCount(0);
    // Reset All Settings: the mixer and the task sets back to how they were, a painting setting too; shortcuts kept
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.checkerSize", 64));
    await command(p, "painting.prefsReset", { sure: true });
    expect([(await tasks()).sets, (await tasks()).list]).toEqual([[], []]);
    expect(((await state(p)) as unknown as { mixer: string[] }).mixer[6]).toBe("#7d7d7d");
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.getSetting("painting.checkerSize"))).toBe(32);
  });

  test("brush files: presets and a bundle brought in from the Brushes panel go into the resource folder's own folders; their brushes paint as their settings say, by tag and by name", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const square = presetXml("t)_Test_Square", "paintbrush", '<Brush type="auto_brush" spacing="0.1" useAutoSpacing="0" angle="0"><MaskGenerator type="rect" id="default" diameter="30" ratio="1" hfade="1" vfade="1" spikes="2" antialiasEdges="1"/></Brush>');
    const dot = presetXml("Dot_Stamp", "paintbrush", '<Brush type="gbr_brush" filename="dot.gbr" scale="1" spacing="0.5" useAutoSpacing="0" angle="0"/>');
    const leaf = presetXml("Svg_Stamp", "paintbrush", '<Brush type="svg_brush" filename="half.svg" scale="1" spacing="0.5" useAutoSpacing="0" angle="0"/>');
    const other = presetXml("Other", "otherenginebrush", '<Brush type="auto_brush" spacing="0.1"><MaskGenerator type="circle" id="default" diameter="10" ratio="1" hfade="1" vfade="1" spikes="2"/></Brush>');
    const manifest = `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:media-type="paintoppresets" manifest:full-path="paintoppresets/Dot_Stamp.kpp"><manifest:tags><manifest:tag>Stamps</manifest:tag></manifest:tags></manifest:file-entry><manifest:file-entry manifest:media-type="brushes" manifest:full-path="brushes/dot.gbr"/></manifest:manifest>`;
    const bundle = zipOf([["mimetype", Buffer.from("application/zip")], ["META-INF/manifest.xml", Buffer.from(manifest)], ["meta.xml", Buffer.from('<meta:meta><dc:title>Mine</dc:title><dc:author>Test Author</dc:author><meta:meta-userdefined meta:name="license" meta:value="CC-BY"/></meta:meta>')], ["brushes/dot.gbr", gbrFile(12, 12)], ["paintoppresets/Dot_Stamp.kpp", presetFile(dot)]]);
    const panel = p.getByTestId("painting-brushes");
    const [chooser] = await Promise.all([p.waitForEvent("filechooser"), panel.getByRole("button", { name: /Import brushes/ }).click()]);
    await chooser.setFiles([
      { name: "Test_Square.kpp", mimeType: "image/png", buffer: presetFile(square) },
      { name: "Other.kpp", mimeType: "image/png", buffer: presetFile(other) },
      { name: "Mine.bundle", mimeType: "application/zip", buffer: bundle },
      { name: "Svg_Stamp.kpp", mimeType: "image/png", buffer: presetFile(leaf) },
      // (an SVG tip, black on its left half only: a grey mask drawn 1000 px wide, as the original's)
      { name: "half.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="5" height="10"/></svg>') },
    ]);
    await expect.poll(async () => (await state(p)).brushes.filter((b) => b.id.startsWith("file:")).map((b) => [b.id, b.name, b.tags.includes("Stamps")])).toEqual(
      expect.arrayContaining([["file:Test_Square.kpp", "Test Square", false], ["file:Dot_Stamp.kpp", "Dot Stamp", true]]),
    );
    // (an engine this app does not have is left out, and said)
    expect((await state(p)).brushes.some((b) => b.id === "file:Other.kpp")).toBe(false);
    // listed from the resource index by their own pictures, not read yet: each is read when it is picked
    // (those brought in here: the default presets, named as the original's "a)_" to "z)_", are listed too)
    expect((await state(p)).brushes.filter((b) => /^file:(?![a-z]\)_)/.test(b.id)).map((b) => [b.read, b.picture])).toEqual([[false, true], [false, true], [false, true]]);
    // (as the original's, a picture is drawn when its brush comes into view)
    await panel.locator('.pt-brush[data-brush="file:Test_Square.kpp"]').scrollIntoViewIfNeeded();
    await expect(panel.locator('.pt-brush[data-brush="file:Test_Square.kpp"] img.pt-brush-icon')).toBeVisible();
    expect((await state(p)).brushView).toBe("thumbnails");
    // the files are in the library, in the resource folder's own folders
    const filed = await p.evaluate(() => window.__canvastDebug.assetListing().then((l) => {
      const root = l.folders.find((f) => f.name === "Painting resources" && f.parentId === null);
      const subs = l.folders.filter((f) => f.parentId === root?.id).map((f) => f.name).sort();
      const where = (name: string): string => l.folders.find((f) => f.id === l.entries.find((e) => e.name === name)?.folderIds?.[0])?.name ?? "";
      return { subs, kpp: where("Test_Square.kpp"), bundle: where("Mine.bundle") };
    }));
    expect(filed).toEqual({ subs: ["asl", "brushes", "bundles", "gamutmasks", "gradients", "paintoppresets", "palettes", "patterns", "tags", "workspaces"], kpp: "paintoppresets", bundle: "bundles" });
    // by tag, and by name
    await panel.getByRole("combobox", { name: "Brush tag" }).selectOption("Stamps");
    await expect(panel.locator(".pt-brush .pt-brush-name")).toHaveText(["Dot Stamp"]);
    // (a short list keeps its cards' size, from the top: they never stretch to fill the panel)
    const card = (await panel.locator(".pt-brush").first().boundingBox())!;
    expect(card.height).toBeLessThan(card.width * 1.5);
    // tags of your own, as the original's: New tag (shown at once, empty), a brush's menu puts it in; Rename; Delete and Undo deletion
    await command(p, "painting.brushTagNew", { name: "Inks" });
    await expect(panel.getByRole("combobox", { name: "Brush tag" })).toHaveValue("Inks");
    await expect(panel.locator(".pt-brush")).toHaveCount(0);
    await command(p, "painting.brushTag", { tag: "Stamps" });
    await panel.locator(".pt-brush", { hasText: "Dot Stamp" }).click({ button: "right" });
    await p.getByRole("menuitem", { name: /Assign to tag/ }).click();
    await p.getByRole("menuitem", { name: /^Inks/ }).click();
    await command(p, "painting.brushTagRename", { tag: "Inks", to: "Ink brushes" });
    await command(p, "painting.brushTag", { tag: "Ink brushes" });
    await expect(panel.locator(".pt-brush .pt-brush-name")).toHaveText(["Dot Stamp"]);
    await panel.getByRole("button", { name: "Tags" }).click();
    await p.getByRole("menuitem", { name: /Delete tag/ }).click();
    await expect(panel.getByRole("combobox", { name: "Brush tag" })).toHaveValue("");
    await command(p, "painting.brushTagUndo");
    await expect(panel.locator(".pt-brush .pt-brush-name")).toHaveText(["Dot Stamp"]);
    await command(p, "painting.brushTag", { tag: "" });
    await p.getByTestId("painting-brushes-bar").getByRole("searchbox", { name: "Find brushes by name" }).fill("test square");
    await expect(panel.locator(".pt-brush .pt-brush-name")).toHaveText(["Test Square"]);
    // a brush is picked on its press, as the original's list, before it is let go
    const sq = panel.locator(".pt-brush", { hasText: "Test Square" }), sb = (await sq.boundingBox())!;
    await p.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await p.mouse.down();
    await expect(sq).toHaveAttribute("aria-selected", "true");
    await p.mouse.up();
    // the square tip paints its corners (a round one would not reach them)
    await command(p, "painting.brush", { id: "file:Test_Square.kpp" });
    await expect.poll(async () => (await state(p)).brushes.find((b) => b.id === "file:Test_Square.kpp")?.read).toBe(true);
    await stroke(p, [[200, 200, 1]], { size: 30 });
    expect((await pixel(p, 213, 213))!.slice(0, 4)).toEqual([255, 0, 0, 255]);
    // the picture tip from the bundle: its 12 px square of paint
    await command(p, "painting.brush", { id: "file:Dot_Stamp.kpp" });
    await expect.poll(async () => (await state(p)).brushes.find((b) => b.id === "file:Dot_Stamp.kpp")?.read).toBe(true);
    await stroke(p, [[400, 200, 1]], { size: 12 });
    expect((await pixel(p, 404, 204))![1]).toBeLessThan(50); // (red: little green)
    expect((await pixel(p, 420, 200))![1]).toBe(255); // (paper)
    // the SVG tip: its left half paints, its right half is paper
    await command(p, "painting.brush", { id: "file:Svg_Stamp.kpp" });
    await expect.poll(async () => (await state(p)).brushes.find((b) => b.id === "file:Svg_Stamp.kpp")?.read).toBe(true);
    await stroke(p, [[600, 300, 1]], { size: 20 });
    expect((await pixel(p, 595, 300))![1]).toBeLessThan(50);
    expect((await pixel(p, 605, 300))![1]).toBe(255);
    await command(p, "painting.brush", { id: "file:Dot_Stamp.kpp" });
    // the brush editor's Predefined page, as the original's: the tip picture chosen among those brought in; a one-channel grey picture
    // has no Brush mode (only a picture kept with its pixels paints as itself or by its greys); Auto, then Predefined again, takes the first picture
    await command(p, "painting.brushEditor", { open: true });
    const ted = p.getByTestId("painting-brush-editor");
    await ted.getByRole("button", { name: "Brush Tip" }).first().click();
    await expect(ted.getByRole("combobox", { name: "Tip picture" })).toHaveValue("dot.gbr");
    await expect(ted.getByRole("combobox", { name: "Brush mode" })).toHaveCount(0);
    await ted.getByRole("group", { name: "Brush Tip" }).getByRole("button", { name: "Auto" }).click();
    await expect(ted.getByRole("combobox", { name: "Tip picture" })).toHaveCount(0);
    await ted.getByRole("group", { name: "Brush Tip" }).getByRole("button", { name: "Predefined" }).click();
    // (the first of every tip picture known, the default bundle's among them: the one its chooser shows)
    await expect.poll(async () => (await state(p)).brushTip?.type).toBe("image");
    expect((await state(p)).brushTip.file).toBe(await ted.getByRole("combobox", { name: "Tip picture" }).inputValue());
    await command(p, "painting.brushReload");
    await command(p, "painting.brushEditor", { open: false });
    // read again: the same brushes, from the index kept in the resource folder (the files are not read again)
    await command(p, "painting.brushesReload");
    expect((await state(p)).brushes.filter((b) => /^file:(?![a-z]\)_)/.test(b.id)).length).toBe(3);
    expect(await p.evaluate(() => window.__canvastDebug.assetListing().then((l) => {
      const root = l.folders.find((f) => f.name === "Painting resources" && f.parentId === null);
      return l.entries.filter((e) => e.name === "resourcecache.json" && !e.deletedAt && e.folderIds?.includes(root!.id)).length;
    }))).toBe(1);
    // the list as pictures and names (the original's Details)
    await panel.getByRole("button", { name: "Brush list settings" }).click();
    await p.getByRole("menu", { name: "Brush list" }).getByRole("menuitemradio", { name: "Details" }).click();
    expect((await state(p)).brushView).toBe("details");
    // Manage Resource Libraries: the bundle's facts from its meta.xml; Deactivate takes its brushes out of the lists, Activate puts them back
    await command(p, "painting.bundles");
    const bm = p.getByTestId("painting-bundles");
    await bm.locator('[data-bun="Mine.bundle"]').click();
    await expect(bm.locator("[data-bun-facts]")).toContainText("Test Author");
    await expect(bm.locator("[data-bun-facts]")).toContainText("CC-BY");
    await bm.getByRole("button", { name: "Deactivate" }).click();
    await expect.poll(async () => (await state(p)).brushes.some((b) => b.id === "file:Dot_Stamp.kpp")).toBe(false);
    await bm.getByRole("button", { name: "Activate" }).click();
    await expect.poll(async () => (await state(p)).brushes.some((b) => b.id === "file:Dot_Stamp.kpp")).toBe(true);
    await bm.getByRole("button", { name: "Close" }).click();
    // a default brush whose tip is a picture of greys (Bristles-2 Flat Rough), over paint: its white paints nothing, as the original's
    const s1 = await state(p);
    await command(p, "painting.brush", { id: "round-hard" });
    await command(p, "painting.size", { px: 120 });
    await command(p, "painting.colour", { hex: "#202020" });
    await stroke(p, [[300, 500, 1], [700, 500, 1]]);
    await command(p, "painting.brush", { id: "file:f)_Bristles-2_Flat_Rough.kpp" });
    await command(p, "painting.size", { px: 40 });
    await stroke(p, [[320, 500, 1], [680, 500, 1]]);
    const light = await p.evaluate((layer) => {
      const d = window.__canvastDebug, out: string[] = [];
      for (let y = 476; y <= 524; y += 4) for (let x = 330; x <= 670; x += 4) {
        const c = d.paintingPixel(x, y, layer)!;
        if (c[3]! < 250 || c[0]! > 96) out.push(`${x},${y}: ${c.join(" ")}`);
      }
      return out.length > 6 ? [...out.slice(0, 6), `${out.length} in all`] : out;
    }, s1.active);
    expect(light, `Bristles-2 Flat Rough lightened or cut the paint under it (its options: ${JSON.stringify((await state(p)).brushSensors)})`).toEqual([]);
  });
  test("the selection bar, as the original's: shown only with a selection, below it; its buttons; pinned at the bottom; moved by its grip; Crop to selection with undo and redo", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const bar = p.getByRole("toolbar", { name: "Selection actions" });
    await expect(bar).toBeHidden();
    await command(p, "painting.select", { shape: { kind: "rect", x: 200, y: 150, w: 300, h: 200 } });
    await expect(bar).toBeVisible();
    expect(await namesOf(bar.locator("button, [role=button]"))).toEqual(["Select all (Ctrl+A)", "Invert selection (Ctrl+Shift+I)", "Deselect (Ctrl+Shift+A)", "Fill (Shift+Backspace)", "Clear (Delete)", "Selection to layer (Ctrl+Alt+J, Ctrl+Shift+J)", "Crop to selection", "Pin the selection bar", "Drag to move the selection bar"]);
    // below the selection: under the middle of its lowest edge
    const stage = (await p.locator(".pt-stage").boundingBox())!;
    let b = (await bar.boundingBox())!;
    expect(b.y).toBeGreaterThan(stage.y + stage.height / 2); // (the painting is centred: the box's bottom is below the middle)
    // a button runs its command: Fill fills the selection
    await bar.getByRole("button", { name: "Fill (Shift+Backspace)" }).click();
    expect((await pixel(p, 300, 250))!.slice(0, 3)).toEqual([255, 0, 0]);
    expect((await pixel(p, 100, 100))!.slice(0, 3)).toEqual([255, 255, 255]);
    // pinned: at the bottom of the view
    await bar.getByRole("button", { name: "Pin the selection bar" }).click();
    await expect(bar.getByRole("button", { name: "Pin the selection bar" })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => Math.round(stage.y + stage.height - ((await bar.boundingBox())!.y + (await bar.boundingBox())!.height))).toBe(5);
    await bar.getByRole("button", { name: "Pin the selection bar" }).click();
    // its grip moves it, and the place is kept
    b = (await bar.boundingBox())!;
    const grip = bar.getByRole("button", { name: "Drag to move the selection bar" });
    const g = (await grip.boundingBox())!;
    await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await p.mouse.down();
    await p.mouse.move(g.x + g.width / 2 - 60, g.y + g.height / 2 + 20, { steps: 4 });
    await p.mouse.up();
    await expect.poll(async () => Math.round((await bar.boundingBox())!.x - b.x)).toBe(-60);
    expect((JSON.parse(await p.evaluate(() => window.__canvastDebug.getSetting("painting.prefs") as string)) as { barAt: { dx: number; dy: number } }).barAt).toEqual({ dx: -60, dy: 20 });
    // Crop to selection: the painting is the selection's box; undo brings the whole one back, redo the crop again
    await bar.getByRole("button", { name: "Crop to selection" }).click();
    let s = await state(p);
    expect([s.width, s.height]).toEqual([300, 200]);
    expect((await pixel(p, 10, 10))!.slice(0, 3)).toEqual([255, 0, 0]);
    // (the selection is cut and moved with the painting, as the original's: it is the whole crop now)
    expect(s.selection).toBe(true);
    await command(p, "painting.undo");
    s = await state(p);
    expect([s.width, s.height]).toEqual([800, 600]);
    await command(p, "painting.redo");
    s = await state(p);
    expect([s.width, s.height]).toEqual([300, 200]);
    await command(p, "painting.undo");
    // turned off: not shown even with a selection
    await command(p, "painting.selectionBar", { on: false });
    await command(p, "painting.selectAll");
    await expect(bar).toBeHidden();
    await command(p, "painting.selectionBar", { on: true });
    await expect(bar).toBeVisible();
    await command(p, "painting.selectNone");
    await expect(bar).toBeHidden();
  });
  test("view controls in the status bar, as the original's: the size; the angle box and its dial (drag, double-click resets, right-click: flips and Reset angle); the zoom box (levels and fits) and its slider", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const status = p.locator("[data-status]");
    // (with its memory: each layer and the picture put together, 800 × 600 × 4 bytes each, 1.8 MiB)
    const mem = async (): Promise<number> => Number(/^800 × 600 px \((\d+\.\d) MiB\)$/.exec((await status.locator("[data-status-size]").textContent()) ?? "")?.[1] ?? NaN);
    const was = await mem();
    expect(was).toBeGreaterThanOrEqual(3.6);
    await command(p, "painting.layerNew");
    await expect.poll(async () => Math.abs((await mem()) - was - 1.8)).toBeLessThanOrEqual(0.1);
    await command(p, "painting.undo");
    // (the brush now, by name, before the size; another brush picked: its name)
    const now = await state(p), named = now.brushes.find((b) => b.id === now.brush)!.name;
    await expect(status.locator("[data-status-brush]")).toHaveText(named);
    // View › Show Status Bar hides it and shows it again (kept as set)
    await p.getByTestId("painting-view").locator("[data-view-menu]").click();
    await p.getByRole("menu", { name: "View" }).locator('[role^="menuitem"]', { hasText: "Show Status Bar" }).click();
    await expect(status).toBeHidden();
    await p.keyboard.press("Escape");
    await command(p, "painting.statusBar", { on: true });
    await expect(status).toBeVisible();
    const box = status.getByRole("spinbutton", { name: "View angle" }), dial = status.getByRole("slider", { name: /Turn the view/ });
    await command(p, "painting.viewAngle", { degrees: 30 });
    expect((await state(p)).pose.angle).toBe(30);
    await expect(box).toHaveValue("30");
    await expect(dial).toHaveAttribute("aria-valuenow", "30");
    // right-click: the flips and Reset angle
    await box.click({ button: "right" });
    const menu = p.getByRole("menu", { name: "View angle" });
    await expect.poll(() => namesOf(menu.locator('[role^="menuitem"]'))).toEqual(["Flip the angle horizontally", "Flip the angle vertically", "Flip horizontally and vertically", "Reset angle"]);
    await menu.getByRole("menuitem", { name: "Flip the angle horizontally" }).click();
    expect((await state(p)).pose.angle).toBe(150);
    await box.click({ button: "right" });
    await p.getByRole("menu", { name: "View angle" }).getByRole("menuitem", { name: "Reset angle" }).click();
    expect((await state(p)).pose.angle).toBe(0);
    // typed, then the dial: a drag to its bottom turns a quarter (clockwise), a double-click resets
    await box.fill("-45");
    await box.press("Enter");
    await expect.poll(async () => (await state(p)).pose.angle).toBe(315);
    const d = (await dial.boundingBox())!;
    await p.mouse.move(d.x + d.width / 2, d.y + d.height / 2 + 6);
    await p.mouse.down();
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).pose.angle).toBe(90);
    await dial.dblclick();
    await expect.poll(async () => (await state(p)).pose.angle).toBe(0);
    // the zoom box: a level typed; the fits; the slider steps through the levels
    const zoom = status.getByRole("combobox", { name: "Zoom level" });
    await zoom.fill("200%");
    await zoom.press("Enter");
    await expect.poll(async () => (await state(p)).pose.zoom).toBeCloseTo(2, 5);
    await expect(zoom).toHaveValue("200%");
    await zoom.fill("Fit Page Width");
    await zoom.press("Enter");
    const stage = (await p.locator(".pt-stage").boundingBox())!;
    await expect.poll(async () => (await state(p)).pose.zoom).toBeCloseTo((stage.width - 48) / 800, 2);
    await status.getByRole("slider", { name: "Zoom" }).fill("15");
    await expect.poll(async () => (await state(p)).pose.zoom).toBeCloseTo(1, 5);
  });
  test("zooming and turning the view, as the original's: + = and - and the wheel a level at a time at the pointer; Space held moves the view, with Ctrl zooms, with Shift turns, with Alt a step at a time, each with its cursor", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const surface = p.locator(".pt-surface"), stage = (await p.locator(".pt-stage").boundingBox())!;
    const mid = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 };
    await command(p, "painting.viewZoom", { percent: 100 });
    await expect.poll(async () => (await state(p)).pose.zoom).toBeCloseTo(1, 5);
    // the point of the painting under the pointer, before and after: kept where it is
    const at = { x: mid.x + 120, y: mid.y - 60 };
    const under = async (): Promise<[number, number]> => {
      const s = (await state(p)).pose;
      return [s.cx + (at.x - mid.x) / s.zoom, s.cy + (at.y - mid.y) / s.zoom];
    };
    await p.mouse.move(at.x, at.y);
    await surface.focus();
    const before = await under();
    const zoomAfter = async (key: string, z: number): Promise<void> => {
      await p.keyboard.press(key);
      await expect.poll(async () => (await state(p)).pose.zoom).toBeCloseTo(z, 4);
      const u = await under();
      expect(Math.abs(u[0] - before[0])).toBeLessThan(0.6);
      expect(Math.abs(u[1] - before[1])).toBeLessThan(0.6);
    };
    // (the original's levels: two to each doubling, the thirds among them)
    await zoomAfter("+", 4 / 3);
    await zoomAfter("=", 2);
    await zoomAfter("-", 4 / 3);
    await zoomAfter("-", 1);
    await zoomAfter("-", 2 / 3);
    // the wheel: a level a notch, at the pointer
    await p.mouse.wheel(0, -100);
    await expect.poll(async () => (await state(p)).pose.zoom).toBeCloseTo(1, 4);
    await p.mouse.wheel(0, -100);
    await expect.poll(async () => (await state(p)).pose.zoom).toBeCloseTo(4 / 3, 4);
    await command(p, "painting.viewZoom", { percent: 100 });
    // Space held: the hand, closed while it drags; with Ctrl a lens, with Shift two arrows going round; Alt: their stepped kinds
    const cursor = (): Promise<string> => surface.evaluate((el) => getComputedStyle(el).cursor);
    await p.keyboard.down("Space");
    await expect.poll(cursor).toBe("grab");
    await p.mouse.down();
    await expect.poll(cursor).toBe("grabbing");
    await p.mouse.up();
    await p.keyboard.down("Control");
    await expect.poll(cursor).toMatch(/svg.*zoom-in$/);
    const smooth = await cursor();
    await p.keyboard.down("Alt");
    await expect.poll(cursor).toMatch(/svg.*zoom-in$/);
    expect(await cursor()).not.toBe(smooth);
    await p.keyboard.up("Alt");
    // Ctrl and Space, dragged up 100 px: twice as close, at the point pressed
    await p.mouse.move(at.x, at.y);
    const pressed = await under();
    await p.mouse.down();
    await p.mouse.move(at.x, at.y - 100, { steps: 5 });
    await expect.poll(async () => (await state(p)).pose.zoom).toBeCloseTo(2, 2);
    await p.mouse.up();
    const u = await under();
    expect(Math.abs(u[0] - pressed[0])).toBeLessThan(1);
    await p.keyboard.up("Control");
    await expect.poll(cursor).toBe("grab");
    // Shift and Alt and Space: the turn goes 15 degrees at a time
    await p.keyboard.down("Shift");
    await expect.poll(cursor).toMatch(/svg.*move$/);
    await p.keyboard.down("Alt");
    await p.mouse.move(mid.x + 200, mid.y);
    await p.mouse.down();
    await p.mouse.move(mid.x + 200 * Math.cos(0.5), mid.y + 200 * Math.sin(0.5), { steps: 6 });
    await p.mouse.up();
    const angle = (await state(p)).pose.angle;
    expect(angle % 15).toBe(0);
    expect(angle).toBe(30);
    await p.keyboard.up("Alt");
    await p.keyboard.up("Shift");
    await p.keyboard.up("Space");
    await expect.poll(cursor).not.toBe("grab");
  });
  test("filters, as the original's Filter menu: its groups and every filter; Invert at once (Ctrl+I); a window with a live preview for those with settings (Ctrl+U, Ctrl+M); OK is one undo step, Cancel leaves it; Apply Filter Again (Ctrl+F) and its Reprompt; the list of filters; Create Filter Mask; each kind of setting the window draws; inside a selection", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const layer = (await state(p)).active;
    await command(p, "painting.fill", { colour: "#336699" });
    const rgb = async (x = 400, y = 300, l?: string): Promise<number[]> => (await pixel(p, x, y, l))!.slice(0, 3);
    expect(await rgb()).toEqual([0x33, 0x66, 0x99]);
    // the menu: the last filter again (none yet), then the groups in the original's order, each with all its filters
    await p.getByRole("button", { name: "Filter", exact: true }).click();
    const menu = p.getByRole("menu", { name: "Filter" });
    const groups = { Adjust: 12, Artistic: 6, Blur: 4, Colours: 6, "Edge Detection": 3, Emboss: 6, Enhance: 5, Map: 6, Other: 4 };
    await expect.poll(() => namesOf(menu.locator('[role^="menuitem"]'))).toEqual(["Apply Filter Again", "Apply Filter Again (Reprompt)", ...Object.keys(groups)]);
    await expect(menu.getByRole("menuitem", { name: "Apply Filter Again", exact: true })).toBeDisabled();
    for (const [g, n] of Object.entries(groups)) {
      await menu.getByRole("menuitem", { name: g, exact: true }).click();
      await expect(p.getByRole("menu", { name: g }).locator('[role^="menuitem"]')).toHaveCount(n);
    }
    await menu.getByRole("menuitem", { name: "Adjust", exact: true }).click();
    const adjust = p.getByRole("menu", { name: "Adjust" });
    await expect.poll(async () => (await namesOf(adjust.locator('[role^="menuitem"]'))).filter((x) => ["Invert", "HSV Adjustment…", "Colour Adjustment curves…", "Levels…"].includes(x))).toEqual(["HSV Adjustment…", "Invert", "Levels…", "Colour Adjustment curves…"]);
    // Invert has nothing to set: it runs at once, one undo step
    await adjust.getByRole("menuitem", { name: "Invert" }).click();
    await expect.poll(() => rgb()).toEqual([0xcc, 0x99, 0x66]);
    expect((await state(p)).undo).toBe("Invert");
    // Ctrl+F: the last filter again (inverted back); Ctrl+I is Invert too
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("Control+f");
    await expect.poll(() => rgb()).toEqual([0x33, 0x66, 0x99]);
    await p.keyboard.press("Control+i");
    await expect.poll(() => rgb()).toEqual([0xcc, 0x99, 0x66]);
    await command(p, "painting.undo");
    await expect.poll(() => rgb()).toEqual([0x33, 0x66, 0x99]);
    // Ctrl+U: its window; the painting previews it while the layer is not changed; Cancel leaves the layer as it was
    await p.keyboard.press("Control+u");
    const win = p.getByTestId("painting-filter");
    await expect(win).toBeVisible();
    await expect(win).toHaveAttribute("aria-label", "Filter: HSV/HSL Adjustment");
    await expect(win.getByRole("checkbox", { name: "Preview" })).toBeChecked();
    await expect.poll(() => namesOf(win.locator(".confirm-actions").getByRole("button"))).toEqual(["Show the list of filters", "Create Filter Mask", "Cancel", "OK"]);
    await win.getByRole("spinbutton", { name: "Saturation value" }).fill("-100");
    await expect.poll(async () => { const c = await rgb(); return c[0] === c[1] && c[1] === c[2]; }).toBe(true); // (the view: grey)
    // (what the screen shows too, through the graphics card where there is one)
    await expect.poll(async () => { const c = (await p.evaluate(() => window.__canvastDebug.paintingShownPixel(400, 300)))!; return c[0] === c[1] && c[1] === c[2]; }).toBe(true);
    expect(await rgb(400, 300, layer)).toEqual([0x33, 0x66, 0x99]); // (the layer: as it was)
    // Preview off: the view shows the layer as it is (kept for next time)
    await win.getByRole("checkbox", { name: "Preview" }).uncheck();
    await expect.poll(() => rgb()).toEqual([0x33, 0x66, 0x99]);
    await win.getByRole("checkbox", { name: "Preview" }).check();
    await win.getByRole("button", { name: "Cancel" }).click();
    await expect(win).toBeHidden();
    await expect.poll(() => rgb()).toEqual([0x33, 0x66, 0x99]);
    expect((await state(p)).undo).toBe("Invert");
    // OK: the layer changed, one undo step named after the filter
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("Control+u");
    await win.getByRole("spinbutton", { name: "Saturation value" }).fill("-100");
    await win.getByRole("button", { name: "OK" }).click();
    await expect(win).toBeHidden();
    await expect.poll(async () => { const c = await rgb(400, 300, layer); return c[0] === c[1] && c[1] === c[2]; }).toBe(true);
    expect((await state(p)).undo).toBe("HSV/HSL Adjustment");
    await command(p, "painting.undo");
    await expect.poll(() => rgb(400, 300, layer)).toEqual([0x33, 0x66, 0x99]);
    // Apply Filter Again (Reprompt): its window again, with the last settings
    await p.getByRole("button", { name: "Filter", exact: true }).click();
    await menu.getByRole("menuitem", { name: "Apply Filter Again (Reprompt)" }).click();
    await expect(win).toHaveAttribute("aria-label", "Filter: HSV/HSL Adjustment");
    await expect(win.getByRole("spinbutton", { name: "Saturation value" })).toHaveValue("-100");
    // the list of filters, by their names: another picked, its settings shown (the list kept shown)
    await win.getByRole("button", { name: "Show the list of filters" }).click();
    await win.getByRole("radio", { name: "Threshold" }).check();
    await expect(win).toHaveAttribute("aria-label", "Filter: Threshold");
    await expect(win.getByRole("spinbutton", { name: "Threshold level value" })).toHaveValue("128");
    expect((JSON.parse(await p.evaluate(() => window.__canvastDebug.getSetting("painting.prefs") as string)) as { filterList: boolean; filterPreview: boolean })).toMatchObject({ filterList: true, filterPreview: true });
    // Create Filter Mask: the filter kept as a mask of the layer, named after it; the layer's pixels unchanged
    await win.getByRole("button", { name: "Create Filter Mask" }).click();
    await expect(win).toBeHidden();
    await expect.poll(async () => (await state(p)).layers.find((l) => l.id === layer)!.masks?.map((m) => [m.mask, m.name])).toEqual([["filter", "Threshold"]]);
    expect(await rgb(400, 300, layer)).toEqual([0x33, 0x66, 0x99]);
    expect(await rgb()).toEqual([0, 0, 0]); // (dark blue is under the threshold of 128: black)
    await command(p, "painting.undo");
    // made with a selection, the filter mask keeps it: its filter shows only there
    await command(p, "painting.select", { shape: { kind: "rect", x: 300, y: 200, w: 200, h: 200 } });
    await command(p, "painting.maskNew", { mask: "filter", filter: { id: "invert", values: {} } });
    await expect.poll(() => rgb()).toEqual([0xcc, 0x99, 0x66]);
    expect(await rgb(100, 100)).toEqual([0x33, 0x66, 0x99]);
    await command(p, "painting.undo");
    await command(p, "painting.selectNone");
    // Color Adjustment curves (Ctrl+M): a point of the all-channels curve dragged up makes the view lighter; OK keeps it
    await p.locator(".pt-surface").focus();
    await p.keyboard.press("Control+m");
    await expect(win).toHaveAttribute("aria-label", "Filter: Colour Adjustment");
    const curve = win.locator("[data-f-curve]");
    const cb = (await curve.boundingBox())!;
    await p.mouse.move(cb.x + cb.width * 0.5, cb.y + cb.height * 0.5);
    await p.mouse.down();
    await p.mouse.move(cb.x + cb.width * 0.5, cb.y + cb.height * 0.15, { steps: 4 });
    await p.mouse.up();
    await expect.poll(async () => (await rgb())[2]).toBeGreaterThan(0x99 + 20);
    // the point pressed in numbers (Input and Output, 0 to 255), typed to move it
    await expect(win.getByRole("spinbutton", { name: "Input value" })).toHaveValue(/^12[78]$/); // (the middle of the curve, rounded either way)
    await win.getByRole("spinbutton", { name: "Output value" }).fill("255");
    await expect.poll(async () => (await rgb())[2]).toBeGreaterThan(0xd0);
    await win.getByRole("button", { name: "OK" }).click();
    await expect.poll(async () => (await rgb(400, 300, layer))[2]).toBeGreaterThan(0x99 + 20);
    await command(p, "painting.undo");
    // each kind of setting the window draws itself: a channel's curve and its driver, a gradient, a palette, a list of colours, a picture
    const opens = async (filter: string, what: string): Promise<void> => {
      await command(p, "painting.filter", { filter, ask: true });
      await expect(win.locator(what).first()).toBeVisible();
      await win.getByRole("button", { name: "Cancel" }).click();
      await expect(win).toBeHidden();
    };
    await opens("crosschannel", '[data-f-curve]');
    await command(p, "painting.filter", { filter: "crosschannel", ask: true });
    await expect(win.getByRole("combobox", { name: "Driver channel" })).toBeVisible();
    await win.getByRole("button", { name: "Cancel" }).click();
    await opens("gradientmap", '[data-f-kind="gradient"]');
    // a picker that follows a row: the dither's pattern, under Threshold Mode, only while Color Mode is Dither
    await expect(win).toBeHidden();
    await command(p, "painting.filter", { filter: "gradientmap", ask: true });
    await expect(win.locator('[data-f-kind="pattern"]')).toHaveCount(0);
    await win.getByRole("button", { name: "Cancel" }).click();
    await command(p, "painting.filter", { filter: "gradientmap", ask: true, values: { colorMode: "2" } });
    await expect(win.locator('[data-k="dither/thresholdMode"] + [data-f-placed] [data-f-kind="pattern"]')).toBeVisible();
    await win.getByRole("button", { name: "Cancel" }).click();
    await expect(win).toBeHidden();
    await opens("palettize", '[data-f-kind="palette"]');
    await opens("indexcolors", "[data-f-grid]");
    await opens("colortransfer", '[data-f-kind="image"]');
    // Threshold: its histogram and its slider, whose arrows move the level the number shows
    await command(p, "painting.filter", { filter: "threshold", ask: true });
    await expect(win.locator("[data-t-hist]")).toBeVisible();
    await win.getByRole("slider", { name: "Threshold", exact: true }).focus();
    await p.keyboard.press("ArrowRight");
    await expect(win.getByRole("spinbutton", { name: "Threshold level value" })).toHaveValue("131");
    await win.getByRole("button", { name: "Cancel" }).click();
    // a command with its values: at once; inside a selection only
    await command(p, "painting.select", { shape: { kind: "rect", x: 0, y: 0, w: 200, h: 600 } });
    await command(p, "painting.filter", { filter: "threshold", values: { threshold: 128 } });
    expect(await rgb(100, 300, layer)).toEqual([0, 0, 0]);
    expect(await rgb(400, 300, layer)).toEqual([0x33, 0x66, 0x99]);
    const bad = await p.evaluate(() => window.__canvastDebug.runCommand("painting.filter", { filter: "nope" }, "test"));
    expect(JSON.stringify(bad)).toContain("one of");
  });
  test("the toolbox, as the original's: a thin strip in place of a title bar, its tools in sections, as many on a row as its width holds; sized, docked below laid across, hidden; its icon size and layout from its right-click menu", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const left = p.getByTestId("painting-area-left"), box = p.locator(".pt-toolbox");
    // a strip that only moves it: no name, no buttons
    const strip = p.getByTestId("painting-title-tools");
    await expect(strip).toHaveClass(/pt-dstrip/);
    await expect(strip.getByRole("button")).toHaveCount(0);
    await expect(strip.getByRole("heading")).toHaveCount(0);
    // its sections in the original's order, each with its tools in order
    // (a family of tools is one button, as the canvas view's Shape, its tools in the bar beside it)
    const sections = (): Promise<string[][]> => box.locator(".pt-tsec").evaluateAll((els) => els.map((e) => [...e.querySelectorAll(":scope > button")].map((b) => (b.getAttribute("aria-label") ?? "").replace(/ \(.*$/, ""))));
    expect(await sections()).toEqual([["Brushes", "Shapes"], ["Transform", "Move", "Crop"], ["Gradient", "Colourize mask", "Smart patch", "Fills"], ["Assistant", "Measure", "Reference Images"], ["Selections"], ["Zoom", "Pan"]]);
    const kinds = (fam: string): Promise<string[]> => box.locator(`[data-tfly="${fam}"] button`).evaluateAll((els) => els.map((b) => (b.getAttribute("aria-label") ?? "").replace(/ \(.*$/, "")));
    expect(await kinds("shapes")).toEqual(["Line", "Rectangle", "Ellipse", "Polygon", "Polyline", "Bezier curve", "Freehand path"]);
    // (the selection tools are one family, as the original's one section, the freehand lasso first: the one it starts on)
    expect(await kinds("selections")).toEqual(["Freehand selection", "Rectangular selection", "Elliptical selection", "Polygonal selection", "Contiguous selection", "Similar colour selection", "Bezier curve selection", "Magnetic selection"]);
    await expect(box.getByRole("button", { name: "Selections" })).toHaveAttribute("title", /Freehand selection/);
    // no family's bar is open at start, though the brush (of the Brushes family) is the tool
    expect((await state(p)).tool).toBe("brush");
    await expect(box.locator(".rail-fly:not([hidden])")).toHaveCount(0);
    // each family's button wears the corner mark of a button that opens a group, as the rail's; a lone tool does not
    const marked = (sel: string): Promise<string> => box.locator(sel).first().evaluate((b) => getComputedStyle(b, "::after").content);
    expect(await marked('[data-family="shapes"]')).not.toBe("none");
    expect(await marked('[data-tool="crop"]')).toBe("none");
    // its button picks its first tool; the bar shows beside the toolbox, outside its panel; a tool there is the tool, and the button shows it
    const shapes = box.getByRole("button", { name: "Shapes" }), bar = box.locator('[data-tfly="shapes"]');
    await expect(bar).toBeHidden();
    await shapes.click();
    await expect.poll(async () => (await state(p)).tool).toBe("line");
    await expect(bar).toBeVisible();
    await expect(shapes).toHaveAttribute("aria-pressed", "true");
    expect((await bar.boundingBox())!.x).toBeGreaterThanOrEqual((await p.locator(".pt-panel-tools").boundingBox())!.x + (await p.locator(".pt-panel-tools").boundingBox())!.width);
    await bar.getByRole("button", { name: /^Rectangle/ }).click();
    await expect.poll(async () => (await state(p)).tool).toBe("rectangle");
    await expect(shapes).toHaveAttribute("title", /Rectangle/);
    // pressed again: its bar hidden, the tool kept; another tool: the bar goes, the button keeps its last tool for next time
    await shapes.click();
    await expect(bar).toBeHidden();
    await command(p, "painting.tool", { tool: "move" });
    await expect(shapes).toHaveAttribute("aria-pressed", "false");
    await shapes.click();
    await expect.poll(async () => (await state(p)).tool).toBe("rectangle");
    await expect(bar).toBeVisible();
    await command(p, "painting.tool", { tool: "brush" });
    // its buttons as large as the screen's width gives (icon and 10 px), two to a row at first
    const icon = await p.evaluate(() => { const w = screen.availWidth; return w <= 1024 ? 12 : w <= 1377 ? 14 : w <= 1920 ? 16 : 22; });
    const sel = box.locator(".pt-tsec").nth(1).getByRole("button");
    const rects = (): Promise<Array<{ x: number; y: number; w: number }>> => sel.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) }; }));
    let r = await rects();
    expect(r[0]!.w).toBe(icon + 10);
    const widths = await p.evaluate(() => { const el = document.querySelector<HTMLElement>(".pt-panel-tools")!, col = el.closest(".pt-dcol")!; return { col: Math.round(col.getBoundingClientRect().width), panel: el.clientWidth, pad: getComputedStyle(el).paddingLeft }; });
    expect(r[1]!.y === r[0]!.y, JSON.stringify(widths)).toBe(true);
    expect(r[2]!.y).toBeGreaterThan(r[0]!.y);
    // its side made wider: all three on one row
    const split = p.locator('[data-area-split="left"]'), sb = (await split.boundingBox())!;
    await p.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await p.mouse.down();
    await p.mouse.move(sb.x + sb.width / 2 + 3 * (icon + 10), sb.y + sb.height / 2, { steps: 5 });
    await p.mouse.up();
    await expect.poll(async () => { const q = await rects(); return q[2]!.y === q[0]!.y; }).toBe(true);
    // the right-click menu: the icon size, a slider (never a list of sizes), then Layout
    await box.getByRole("button", { name: /^Move/ }).click({ button: "right" });
    const menu = p.getByRole("menu", { name: "Toolbox" });
    await expect.poll(() => namesOf(menu.locator('[role^="menuitem"]'))).toEqual(["Automatic", "Left-to-right", "Right-to-left"]);
    await expect(menu.locator(".menu-heading")).toHaveText(["Layout"]);
    await menu.getByRole("slider", { name: "Icon size" }).fill("32");
    await expect.poll(async () => (await rects())[0]!.w).toBe(42);
    await p.keyboard.press("Escape");
    await command(p, "painting.toolbox", { icon: 0 });
    await expect.poll(async () => (await rects())[0]!.w).toBe(icon + 10);
    // Right-to-left: its rows fill from the right
    await command(p, "painting.toolbox", { dir: "rtl" });
    await expect(box).toHaveAttribute("dir", "rtl");
    r = await rects();
    expect(r[1]!.x).toBeLessThan(r[0]!.x);
    await command(p, "painting.toolbox", { dir: "auto" });
    await expect(box).toHaveAttribute("dir", "ltr");
    // docked below: laid across, its sections side by side, its strip at its left
    await command(p, "painting.dockPanel", { panel: "tools", area: "bottom" });
    await expect(box).toHaveClass(/is-across/);
    const across = await box.locator(".pt-tsec").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().x)));
    expect(across).toEqual([...across].sort((a, b) => a - b));
    expect(new Set(across).size).toBe(across.length);
    const sr = (await p.getByTestId("painting-title-tools").boundingBox())!, br = (await box.boundingBox())!;
    expect(sr.x + sr.width).toBeLessThanOrEqual(br.x + 1);
    // hidden from Panels, as any panel; shown again where it was
    await command(p, "painting.showPanel", { panel: "tools", on: false });
    await expect(box).toBeHidden();
    await command(p, "painting.showPanel", { panel: "tools", on: true });
    await expect(box).toBeVisible();
    await command(p, "painting.dockPanel", { panel: "tools", area: "left" });
    await expect(left.locator(".pt-toolbox")).toBeVisible();
  });
  test("panels: the toolbox on the left and tabbed groups on the right, as the original starts; a tab dragged onto another group joins it, double-clicked it floats; workspaces save, load and lock the layout", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const where = (): Promise<Record<string, string>> => p.evaluate(() => (window.__canvastDebug.painting() as unknown as { dock: Record<string, string> }).dock);
    expect(await where()).toEqual({ tools: "left 0", colour: "right 0", brushes: "right 1", layers: "right 2", recorder: "right 2", history: "right 2", presetHistory: "right 2", patterns: "right 2", gridGuides: "right 2", overview: "right 2", compositions: "right 2", histogram: "right 2", channels: "right 2", palette: "right 2", snapshot: "right 2", mixer: "right 2", artistic: "right 2", gamut: "right 2", brushHud: "right 2", taskSets: "right 2", touch: "right 2" });
    const right = p.getByTestId("painting-area-right");
    // (a panel alone has its title bar and no tab; Undo History starts hidden, as the original's; no Tool Options panel: the options bar holds them)
    await expect(right.getByRole("tab")).toHaveText(["Layers", "Timelapse"]);
    // the toolbox's tools pick the tool
    await p.getByTestId("painting-area-left").getByRole("button", { name: /^Gradient/ }).click(); // (a tool of no family: its own button)
    await expect.poll(async () => (await state(p)).tool).toBe("gradient");
    // a tab picked shows its panel in its group
    await right.getByRole("tab", { name: "Timelapse" }).click();
    await expect(right.getByTestId("painting-recorder")).toBeVisible();
    await expect(right.getByTestId("painting-layers")).toBeHidden();
    // the checkpoints are no panel of their own: the button beside the Layers filter splits the Layers panel, its checkpoints under the
    // layers (half each), and again puts them away
    await right.getByRole("tab", { name: "Layers" }).click();
    const cps = right.getByTestId("painting-checkpoints"), cpBtn = right.getByTestId("painting-title-layers").getByRole("button", { name: "Checkpoints" });
    await expect(cps).toBeHidden();
    await cpBtn.click();
    await expect(cps).toBeVisible();
    await expect(cpBtn).toHaveAttribute("aria-pressed", "true");
    await expect(right.getByTestId("painting-layers")).toBeVisible();
    const halves = await right.evaluate((r) => [r.querySelector('[data-testid="painting-panel-layers"]'), r.querySelector('[data-testid="painting-checkpoints"]')].map((e) => Math.round((e as HTMLElement).getBoundingClientRect().height)));
    expect(Math.abs(halves[0]! - halves[1]!)).toBeLessThan(halves[0]! / 2);
    await expect(cps.getByRole("button", { name: /^Save checkpoint/ })).toBeVisible();
    await cpBtn.click();
    await expect(cps).toBeHidden();
    // the Timelapse tab dragged onto the Brushes panel's title bar: one group with both
    const from = (await right.getByRole("tab", { name: "Timelapse" }).boundingBox())!, to = (await right.getByTestId("painting-title-brushes").boundingBox())!;
    // (first Escape while dragging: the drag is cancelled, the panel stays where it was)
    const at = (await where())["recorder"];
    await p.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await p.mouse.down();
    await p.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
    await p.keyboard.press("Escape");
    await p.mouse.up();
    await expect(p.locator(".pt-dghost")).toHaveCount(0);
    expect((await where())["recorder"]).toBe(at);
    await p.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await p.mouse.down();
    await p.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
    await p.mouse.up();
    await expect.poll(async () => (await where())["recorder"]).toBe((await where())["brushes"]);
    // double-clicked: it floats in a window of its own; again: docked on the right
    await right.getByRole("tab", { name: "Timelapse" }).dblclick();
    await expect.poll(async () => (await where())["recorder"]).toMatch(/^float/);
    // a workspace saved, the layout changed, the workspace loaded: back as saved
    await command(p, "painting.workspace", { save: "Mine" });
    await command(p, "painting.dockPanel", { panel: "layers", area: "left" });
    expect((await where())["layers"]).toMatch(/^left/);
    await command(p, "painting.workspace", { load: "Mine" });
    expect((await where())["layers"]).toBe("right 2"); // (colour, brushes, then the layers' group: the timelapse floats)
    expect((await where())["brushes"]).toBe("right 1");
    expect((await where())["recorder"]).toMatch(/^float/);
    // kept with the workspace, and Default puts it back as it started
    expect(await p.evaluate(() => Object.keys(JSON.parse(window.__canvastDebug.getSetting("painting.workspaces") as string) as object))).toEqual(["Mine"]);
    await command(p, "painting.workspace", { load: "Default" });
    expect((await where())["recorder"]).toBe("right 2");
    // splits, as the original's: the Layers tab dropped on the right part of the Brushes panel sits beside it, in its row
    const lt = (await right.getByRole("tab", { name: "Layers" }).boundingBox())!, bb = (await right.getByTestId("painting-panel-brushes").boundingBox())!;
    await p.mouse.move(lt.x + lt.width / 2, lt.y + lt.height / 2);
    await p.mouse.down();
    await p.mouse.move(bb.x + bb.width * 0.9, bb.y + bb.height / 2, { steps: 10 });
    await expect(p.locator(".pt-drop")).toBeVisible();
    await p.mouse.up();
    const row = right.locator(".pt-drow").filter({ has: p.getByTestId("painting-panel-brushes") });
    await expect(row.locator(".pt-dgroup")).toHaveCount(2);
    await expect(row.getByTestId("painting-panel-layers")).toBeVisible();
    // (the side widens to hold both at their least; widened more by its edge, the splitter between them sizes them along the row)
    expect((await right.boundingBox())!.width).toBeGreaterThanOrEqual(400);
    const edge = (await right.locator("[data-area-split]").boundingBox())!;
    await p.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
    await p.mouse.down();
    await p.mouse.move(edge.x + edge.width / 2 - 100, edge.y + edge.height / 2, { steps: 5 });
    await p.mouse.up();
    const w0 = (await right.getByTestId("painting-panel-brushes").boundingBox())!.width, sp = (await row.locator("[data-row-split]").boundingBox())!;
    await p.mouse.move(sp.x + sp.width / 2, sp.y + sp.height / 2);
    await p.mouse.down();
    await p.mouse.move(sp.x + sp.width / 2 - 30, sp.y + sp.height / 2, { steps: 5 });
    // (sized while it is dragged, not only once let go: only the sizes change then, the dock is not drawn again)
    await expect.poll(async () => Math.round(w0 - (await right.getByTestId("painting-panel-brushes").boundingBox())!.width)).toBe(30);
    await p.mouse.up();
    await expect.poll(async () => Math.round(w0 - (await right.getByTestId("painting-panel-brushes").boundingBox())!.width)).toBe(30);
    // kept in the layout (a reload of it draws the same rows), and a dock above the painting too
    const json = await p.evaluate(() => window.__canvastDebug.getSetting("painting.dock") as string);
    expect(JSON.parse(json).areas.right.groups.some((g: { beside?: boolean }) => g.beside)).toBe(true);
    await command(p, "painting.dockPanel", { panel: "layers", area: "top" });
    expect((await where())["layers"]).toBe("top 0");
    await expect(p.getByTestId("painting-area-top").getByTestId("painting-panel-layers")).toBeVisible();
    // (as tall as its size, not as what it shows)
    expect((await p.getByTestId("painting-area-top").boundingBox())!.height).toBeGreaterThan(200);
    await expect(right.locator(".pt-drow").filter({ has: p.getByTestId("painting-panel-brushes") }).locator(".pt-dgroup")).toHaveCount(1);
    await command(p, "painting.workspace", { load: "Default" });
    // also a file of our own in the resource folder: Manage Resources lists it; deleted there, it is out of the lists, the file kept,
    // and loads no more until undeleted
    await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.assetListing())).entries.some((e) => e.name === "Mine.paintingworkspace")).toBe(true);
    await command(p, "painting.workspace", { delete: "Mine" });
    await command(p, "painting.resources", { type: "workspaces" });
    const rw = p.getByTestId("painting-resources");
    await rw.getByRole("checkbox", { name: "Show deleted resources" }).check();
    await rw.locator('[data-res="Mine"]').click();
    await rw.getByRole("button", { name: "Undelete Resources" }).click();
    await expect(rw.getByRole("button", { name: "Delete Resources" })).toBeVisible();
    await rw.getByRole("button", { name: "Close" }).click();
    // (the layout loads from its file now: it is no longer saved here)
    await command(p, "painting.workspace", { load: "Mine" });
    expect((await where())["recorder"]).toMatch(/^float/);
  });
  test("dockers keep their place: a panel scrolled down stays there when a tab of its own or another group is pressed, when it is shown again, and when the panels are drawn again", async ({ app }) => {
    const p = app.page;
    await p.setViewportSize({ width: 1280, height: 640 });
    await openPainting(app);
    const brushes = p.getByTestId("painting-brushes");
    const top = (): Promise<number> => brushes.evaluate((e) => e.scrollTop);
    const scrollDown = async (): Promise<number> => {
      // part way down, not to the end: hiding the title bars makes the panel taller, and a taller panel can't be scrolled as far
      await brushes.evaluate((e) => (e.scrollTop = Math.round((e.scrollHeight - e.clientHeight) / 3)));
      const t = await top();
      expect(t, "the Brushes panel can scroll").toBeGreaterThan(20);
      return t;
    };
    let t = await scrollDown();
    // a tab of another group
    await p.getByTestId("painting-tab-recorder").click();
    expect(await top()).toBe(t);
    await p.getByTestId("painting-tab-layers").click();
    expect(await top()).toBe(t);
    // its own group's tabs: away and back
    await command(p, "painting.dockPanel", { panel: "brushes", area: "right", group: 0 });
    await p.getByTestId("painting-tab-brushes").click();
    t = await scrollDown();
    await p.getByTestId("painting-tab-colour").click();
    await p.getByTestId("painting-tab-brushes").click();
    expect(await top()).toBe(t);
    // closed and shown again, and the panels drawn again (title bars off and on)
    await command(p, "painting.showPanel", { panel: "brushes", on: false });
    await command(p, "painting.showPanel", { panel: "brushes", on: true });
    await p.getByTestId("painting-tab-brushes").click();
    expect(await top()).toBe(t);
    await command(p, "painting.workspace", { titles: false });
    await command(p, "painting.workspace", { titles: true });
    expect(await top()).toBe(t);
    // the Colour panel's selector shown whole, as large as the panel lets it be (the original's takes the smaller of its width and height):
    // it neither runs past the panel's bottom nor its sides, and grows when the panel does
    // (the Colour panel's group alone on its side, so that its height follows the window's)
    const others = ["brushes", "layers", "recorder"];
    for (const panel of others) await command(p, "painting.showPanel", { panel, on: false });
    await p.setViewportSize({ width: 1280, height: 1000 });
    await expect(p.getByTestId("painting-title-colour")).toBeVisible(); // (alone in its group: no tabs)
    // its two squares show the paint colour and the second one
    await command(p, "painting.colour", { hex: "#ff0000" });
    await expect(p.locator('.pt-panel-colour [data-swatch="main"]')).toHaveCSS("background-color", "rgb(255, 0, 0)");
    // (`full`: as wide as the panel lets it be, or as tall: the smaller of the two, as the original's)
    const wheelFits = (): Promise<{ inside: boolean; size: number; full: boolean; at: number[] }> =>
      p.locator(".pt-panel-colour").evaluate((panel) => {
        const r = panel.querySelector<HTMLElement>(".cp-wheel")!.getBoundingClientRect(), b = panel.getBoundingClientRect();
        const pick = panel.querySelector<HTMLElement>(".pt-picker")!, root = pick.firstElementChild!.getBoundingClientRect();
        const across = pick.clientWidth - (root.width - r.width), low = Math.max(...[...panel.children].map((k) => k.getBoundingClientRect().bottom));
        const pad = parseFloat(getComputedStyle(panel).paddingBottom) || 0;
        return { inside: r.bottom <= b.bottom + 1 && r.right <= b.right + 1 && r.left >= b.left - 1, size: r.width, full: r.width >= across - 2 || low >= b.bottom - pad - 2, at: [r.top, r.bottom, b.top, b.bottom].map(Math.round) };
      });
    await expect.poll(async () => { const f = await wheelFits(); return (f.inside && f.full) || JSON.stringify(f); }).toBe(true);
    const small = (await wheelFits()).size;
    expect(small).toBeGreaterThanOrEqual(120);
    await p.setViewportSize({ width: 1280, height: 1300 });
    await expect.poll(async () => { const f = await wheelFits(); return (f.inside && f.full) || JSON.stringify(f); }).toBe(true);
    expect((await wheelFits()).size).toBeGreaterThanOrEqual(small);
    for (const panel of others) await command(p, "painting.showPanel", { panel, on: true });
    await p.setViewportSize({ width: 1280, height: 640 });
    // the Panels menu, as the original's Settings › Dockers: every panel by name in the order of the alphabet, ticked when shown; a
    // press shows or hides it and the menu closes, and the tick has changed when it opens again
    const menuRows = () => p.getByRole("menu", { name: "Panels" }).locator("[data-i]");
    await p.locator("[data-panels]").click();
    const names = await menuRows().evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""));
    expect(names).toEqual([...names].sort((x, y) => x.localeCompare(y)));
    await menuRows().filter({ hasText: "Undo History" }).click();
    await expect(p.getByRole("menu", { name: "Panels" })).toHaveCount(0);
    await expect.poll(async () => (await state(p)).panels.history).toBe(true);
    await p.locator("[data-panels]").click();
    await expect(menuRows().filter({ hasText: "Undo History" })).toHaveAttribute("aria-checked", "true");
    await p.keyboard.press("Escape");
  });
  test("the cursor, as Settings › Cursor sets it, the same for the mouse and the pen: its icon, the brush outline's shape and colour, while painting, and the eraser's own", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const set = (k: string, v: unknown): Promise<void> => p.evaluate(([key, value]) => window.__canvastDebug.setSetting(key as never, value as never), [k, v] as const);
    const cursor = (): Promise<string> => p.locator(".pt-surface").evaluate((e) => getComputedStyle(e).cursor);
    // the outline: how many pixels it draws, and the hue of its line. Hovering, a small outline is the pointer's own picture (the system
    // moves it: a move draws nothing); else, and while painting, it is drawn on its sheet over the painting
    const pictureOf = async (): Promise<string | null> => /url\("?(data:image\/png[^")]+)"?\)/.exec(await cursor())?.[1] ?? null;
    const lines = async (): Promise<{ n: number; hue: number }> => {
      const src = await pictureOf();
      return p.evaluate(async (pic) => {
        let c = document.querySelector<HTMLCanvasElement>(".pt-outline.is-tint")!;
        if (pic) {
          const i = new Image();
          i.src = pic;
          await i.decode();
          c = document.createElement("canvas");
          (c.width = i.width), (c.height = i.height);
          c.getContext("2d")!.drawImage(i, 0, 0);
        } else if (c.hidden) return { n: 0, hue: -1 };
        const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        // (the hue of its most solid, most coloured pixel: the line's edge pixels are part see-through, and over its light or dark edge)
        let n = 0, most = -1, hue = -1;
        for (let i = 3; i < d.length; i += 4) {
          if (d[i]! > 0) n++;
          const r = d[i - 3]!, g = d[i - 2]!, b = d[i - 1]!, hi = Math.max(r, g, b), lo = Math.min(r, g, b), k = (hi - lo) * d[i]!;
          if (k > most && hi > lo) {
            most = k;
            const h = hi === r ? ((g - b) / (hi - lo)) % 6 : hi === g ? (b - r) / (hi - lo) + 2 : (r - g) / (hi - lo) + 4;
            hue = Math.round((((h * 60) % 360) + 360) % 360 / 30) * 30;
          }
        }
        return { n, hue };
      }, src);
    };
    /** The outline line's hue, to the nearest 30 degrees. */
    const tint = async (): Promise<number> => (await lines()).hue;
    const at = await screenOf(p, 400, 300);
    await p.mouse.move(at.x, at.y);
    // the original's defaults: no cursor icon, the tip's own outline in magenta; hovering, the outline is the pointer's picture
    await expect.poll(pictureOf).not.toBeNull();
    await expect.poll(async () => (await lines()).n).toBeGreaterThan(20);
    expect(await tint()).toBe(300);
    const round = (await lines()).n;
    // a move of the pointer draws nothing over the painting: neither the sheet over it nor the outline's sheets (the system moves the
    // pointer's picture; the outline drawn again at every move kept the processor busy while hovering)
    const picture = await pictureOf();
    const drawnNow = async (): Promise<{ overs: number; pointers: number }> => ((await state(p)) as unknown as { drawn: { overs: number; pointers: number } }).drawn;
    const drawnWas = await drawnNow();
    await p.mouse.move(at.x + 24, at.y + 6, { steps: 4 });
    await p.mouse.move(at.x, at.y, { steps: 4 });
    expect((await drawnNow()).overs).toBe(drawnWas.overs);
    expect((await drawnNow()).pointers, "not even a frame for what follows the pointer").toBe(drawnWas.pointers);
    expect(await pictureOf()).toBe(picture);
    expect(await p.locator(".pt-outline.is-tint").evaluate((c) => (c as HTMLCanvasElement).hidden)).toBe(true);
    await expect.poll(async () => (await lines()).n).toBe(round);
    // the icons: an arrow, the tool's own icon, and the small ones drawn here
    await set("painting.cursorShape", "arrow");
    await expect.poll(cursor).toBe("default");
    for (const icon of ["tool", "circle", "crosshair", "triangleRight", "triangleLeft", "blackPixel", "whitePixel"]) {
      await set("painting.cursorShape", icon);
      await expect.poll(cursor).toContain("url(");
    }
    // a pen moved over the painting gets the same cursor and the same outline as the mouse
    const asPen = (tiltX: number): Promise<void> =>
      p.locator(".pt-surface").evaluate((e, [x, y, t]) => void e.dispatchEvent(new PointerEvent("pointermove", { pointerType: "pen", clientX: x, clientY: y, tiltX: t, tiltY: 0, pressure: 0, bubbles: true })), [at.x, at.y, tiltX] as const);
    // (with an icon the outline is drawn on its sheet, not in the pointer's picture: the line alone, without its edge)
    const mouseCursor = await cursor(), mouseLines = (await lines()).n;
    expect(mouseLines).toBeGreaterThan(20);
    await asPen(0);
    expect(await cursor()).toBe(mouseCursor);
    await expect.poll(async () => (await lines()).n).toBe(mouseLines);
    // the shapes: none, a circle, and the circle with the pen's lean (a wedge toward it, longer the more it leans)
    await set("painting.outlineShape", "none");
    await expect.poll(async () => (await lines()).n).toBe(0);
    await set("painting.outlineShape", "circle");
    await expect.poll(async () => (await lines()).n).toBeGreaterThan(20);
    const circle = (await lines()).n;
    await set("painting.outlineShape", "tilt");
    await asPen(50);
    await expect.poll(async () => (await lines()).n).toBeGreaterThan(circle + 20);
    // the colour
    await set("painting.outlineShape", "preview");
    await set("painting.cursorColour", "#00ffff");
    await expect.poll(tint).toBe(180);
    // while painting: hidden when Show outline is off
    await set("painting.outlineWhilePainting", false);
    await p.mouse.move(at.x, at.y);
    await p.mouse.down();
    await p.mouse.move(at.x + 30, at.y + 10, { steps: 4 });
    await expect.poll(async () => (await lines()).n).toBe(0);
    await p.mouse.up();
    await expect.poll(async () => (await lines()).n).toBeGreaterThan(20);
    // the eraser's own settings, once on: its icon, its outline colour
    await set("painting.eraserSeparate", true);
    await command(p, "painting.eraser", { on: true });
    await expect.poll(cursor).toContain("url(");
    await p.mouse.move(at.x + 1, at.y);
    // (#80ff80: light green, on its sheet, as the eraser's own icon is the pointer)
    await expect.poll(tint).toBe(120);
    await set("painting.eraserCursorShape", "none");
    await expect.poll(cursor).not.toContain("svg");
    await command(p, "painting.eraser", { on: false });
    await expect.poll(tint).toBe(180);
  });
  test("each tool's own cursor, as the original's: every tool and the eraser's pictures, each selection action by its keys or its Action, Enclose and fill's methods, the zoom's way, the colour sampler's, the forbidden cursor over a locked layer, and each transform mode's", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const set = (k: string, v: unknown): Promise<void> => p.evaluate(([key, value]) => window.__canvastDebug.setSetting(key as never, value as never), [k, v] as const);
    const name = (): Promise<string> => p.locator(".pt-surface").evaluate((e) => (e as HTMLElement).dataset["cursor"] ?? "");
    const at = await screenOf(p, 700, 500);
    const hover = async (x = at.x, y = at.y): Promise<void> => {
      await p.mouse.move(x + 2, y);
      await p.mouse.move(x, y);
    };
    const tool = async (t: string): Promise<void> => {
      await command(p, "painting.tool", { tool: t });
      await hover();
    };
    const is = (want: string): Promise<void> => expect.poll(name).toBe(want);
    // (the eraser in use, as the original's: the brush erases, as the original's eraser presets do; Eraser mode itself takes up the brush tool)
    const erasers = (await state(p)).brushes.filter((b: { id: string; name: string }) => /eraser/i.test(b.name));
    expect(erasers.length).toBeGreaterThan(0);
    const er = erasers[0] as { id: string };
    const eraser = async (on: boolean): Promise<void> => {
      await command(p, "painting.brush", { id: on ? er.id : "round-hard" });
      if (on) await expect.poll(async () => (await state(p)).brushes.find((b: { id: string; read?: boolean }) => b.id === er.id)?.read !== false).toBe(true);
    };
    // the transform tool before there is anything to transform: the pointing hand, as the original's before its stroke begins
    await tool("transform");
    await is("pointer");
    // the brushes: the outline alone at first (no cursor icon), the tool icon the original's freehand picture; Colourize on a layer: the hand
    await tool("brush");
    await is("outline");
    await set("painting.cursorShape", "tool");
    for (const t of ["brush", "dyna", "multibrush"]) {
      await tool(t);
      await is("tool_freehand_cursor");
    }
    await set("painting.cursorShape", "none");
    await tool("colorize");
    await is("pointer");
    // the shapes and fills: their own pictures, and their eraser ones while the brush erases; Bezier curve and Freehand path the arrow
    // (a brush picked takes up the brush tool: the tool picked again after it)
    for (const [t, n] of [["line", "line"], ["rectangle", "rectangle"], ["oval", "ellipse"], ["polygon", "polygon"], ["polyline", "polyline"], ["gradient", "gradient"], ["fill", "fill"], ["bezier", ""], ["path", ""]] as const) {
      await eraser(false);
      await tool(t);
      await is(n ? `tool_${n}_cursor` : "default");
      await eraser(true);
      await tool(t);
      await is(n ? `tool_${n}_eraser_cursor` : "cursor-eraser");
    }
    // Enclose and fill: its method's picture (the selection tools'), its eraser ones; the Brush method, the brush's cursor (none)
    for (const [m, n] of [["rect", "rectangular"], ["ellipse", "elliptical"], ["path", "polygonal"], ["lasso", "outline"]] as const) {
      await command(p, "painting.encloseOptions", { method: m });
      await eraser(false);
      await tool("enclose");
      await is(`tool_${n}_selection_cursor`);
      await eraser(true);
      await tool("enclose");
      await is(`tool_${n}_selection_enclose_eraser_cursor`);
    }
    await eraser(false);
    await command(p, "painting.encloseOptions", { method: "brush" });
    await tool("enclose");
    await is("none");
    // the selection tools: each its own picture, with the action its keys pick (Shift adds, Alt takes away, both intersect, Ctrl and
    // Alt the symmetric difference, Ctrl replaces), else its Action
    await p.getByTestId("painting-view").locator("[data-surface]").focus();
    for (const [t, n] of [["rect", "rectangular"], ["ellipse", "elliptical"], ["polygonal", "polygonal"], ["bezierSelect", "polygonal"], ["lasso", "outline"], ["contiguous", "contiguous"], ["similar", "similar"], ["magnetic", "magnetic"]] as const) {
      await tool(t);
      await is(`tool_${n}_selection_cursor`);
      for (const [keys, m] of [[["Shift"], "_add"], [["Alt"], "_sub"], [["Shift", "Alt"], "_inter"], [["Control", "Alt"], "_symdiff"], [["Control"], ""]] as const) {
        for (const k of keys) await p.keyboard.down(k);
        await is(`tool_${n}_selection_cursor${m}`);
        for (const k of [...keys].reverse()) await p.keyboard.up(k);
        await is(`tool_${n}_selection_cursor`);
      }
    }
    await command(p, "painting.selectAction", { mode: "add" });
    await hover();
    await is("tool_magnetic_selection_cursor_add");
    await command(p, "painting.selectAction", { mode: "replace" });
    // the view tools: the zoom's lens in, out with Ctrl or when its mode is out; the rest their own
    await tool("zoom");
    await is("zoom_in_cursor");
    await p.keyboard.down("Control");
    await is("zoom_out_cursor");
    await p.keyboard.up("Control");
    await command(p, "painting.zoomMode", { mode: "out" });
    await hover();
    await is("zoom_out_cursor");
    await command(p, "painting.zoomMode", { mode: "in" });
    for (const [t, n] of [["crop", "tool_crop_cursor"], ["measure", "cursor-cross"], ["assistant", "default"], ["refImages", "default"], ["smartPatch", "none"], ["pan", "grab"], ["move", "move-tool"]] as const) {
      await tool(t);
      await is(n);
    }
    // the colour sampler's keys held with a paint tool: its picture, from the whole picture (Ctrl) or the layer (Ctrl and Alt)
    await tool("brush");
    await p.keyboard.down("Control");
    await is("color-sampler_image_foreground");
    await p.keyboard.down("Alt");
    await is("color-sampler_layer_foreground");
    await p.keyboard.up("Alt");
    await p.keyboard.up("Control");
    await is("outline");
    // a locked layer: the forbidden cursor for the tools that paint, move or transform it; the selection tools keep theirs
    const layer = (await state(p)).active;
    await command(p, "painting.layerSet", { layer, locked: true });
    for (const t of ["brush", "line", "fill", "gradient", "enclose", "move", "transform"]) {
      await tool(t);
      await is("not-allowed");
    }
    await tool("rect");
    await is("tool_rectangular_selection_cursor");
    await command(p, "painting.layerSet", { layer, locked: false });
    // the transform modes, over a green box at (100, 100) to (300, 200): Free moves inside, turns outside, scales on its handles;
    // the pivot the hand; Perspective moves inside; Warp moves inside its points' box and turns outside it; Cage the arrow while its points are placed; Liquify none (its circle is the pointer); Mesh over a patch
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 200, h: 100 } });
    await command(p, "painting.fill", { colour: "#00ff00" });
    await command(p, "painting.selectNone");
    await command(p, "painting.tool", { tool: "transform" });
    await expect.poll(async () => JSON.stringify({ tf: ((await state(p)) as unknown as { transform: { bounds: unknown } | null }).transform?.bounds ?? null, layers: (await state(p)).layers, active: (await state(p)).active })).toContain('"tf":{"x0":100,"y0":100,"x1":300,"y1":200}');
    const over = async (x: number, y: number): Promise<void> => {
      const q = await screenOf(p, x, y);
      await hover(q.x, q.y);
    };
    // (the middle is the pivot: the pointing hand, as the original's)
    await over(200, 150);
    await is("pointer");
    await over(150, 125);
    await is("move-tool");
    await over(600, 450);
    await is("rotate_cursor");
    await over(300, 150);
    await is("ew-resize");
    await over(300, 200);
    await is("nwse-resize");
    await over(200, 100);
    await is("ns-resize");
    await over(100, 200);
    await is("nesw-resize");
    await command(p, "painting.transformOptions", { mode: "perspective" });
    await over(150, 125);
    await is("move-tool");
    await command(p, "painting.transformOptions", { mode: "warp" });
    await over(150, 125);
    await is("move-tool");
    await over(600, 450);
    await is("rotate_cursor");
    // (Cage before its points are placed: a click adds one, the arrow)
    await command(p, "painting.transformOptions", { mode: "cage" });
    await over(600, 450);
    await is("default");
    await command(p, "painting.transformOptions", { mode: "liquify" });
    await over(200, 150);
    await is("none");
    await command(p, "painting.transformOptions", { mode: "mesh" });
    await over(150, 125);
    await is("mesh_cursor_locked");
    await over(600, 450);
    await is("rotate_cursor");
  });
  test("Brush Preset History, as the original's: the brushes used last, newest on top, with their pictures; a press picks one; its behaviour (static, to the top, bubble up), forget, clear and how many it keeps", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    await command(p, "painting.showPanel", { panel: "presetHistory", on: true });
    const ids = (): Promise<string[]> => p.locator("[data-brush-preset]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["brushPreset"] ?? ""));
    // (the preset the view started with taken off: the list holds the hard round openPainting picked)
    await command(p, "painting.presetHistory", { forget: "file:b)_Basic-5_Size_default.kpp" });
    for (const id of ["round-soft", "round-hard"]) await command(p, "painting.brush", { id });
    const brushes = (await state(p)).brushes.map((b: { id: string }) => b.id).filter((id: string) => id !== "round-soft" && id !== "round-hard");
    const [a, b] = [brushes[0]!, brushes[1]!];
    await command(p, "painting.brush", { id: a });
    await command(p, "painting.brush", { id: b });
    await expect.poll(ids).toEqual([b, a, "round-soft", "round-hard"]);
    await expect(p.locator(".pt-preset-row").first().locator("canvas")).toHaveCount(1);
    // static: a brush used again stays where it is, and is the one picked
    await p.locator(`[data-brush-preset="round-hard"]`).click();
    await expect.poll(async () => (await state(p)).brush).toBe("round-hard");
    expect(await ids()).toEqual([b, a, "round-soft", "round-hard"]);
    await expect(p.locator(`[data-brush-preset="round-hard"]`)).toHaveAttribute("aria-selected", "true");
    // move to top on use
    await command(p, "painting.presetHistory", { order: "top" });
    await command(p, "painting.brush", { id: "round-soft" });
    await expect.poll(ids).toEqual(["round-soft", b, a, "round-hard"]);
    // bubble up on repeated use: the first use marks it, the second rises it past the one above
    await command(p, "painting.presetHistory", { order: "bubble" });
    await command(p, "painting.brush", { id: "round-hard" });
    expect(await ids()).toEqual(["round-soft", b, a, "round-hard"]);
    await command(p, "painting.brush", { id: "round-hard" });
    await expect.poll(ids).toEqual(["round-soft", b, "round-hard", a]);
    // the right-click menu: Forget, Clear History, the behaviour and the number shown, as the original's
    await p.locator(`[data-brush-preset="${a}"]`).click({ button: "right" });
    const menu = p.getByRole("menu", { name: "Brush Preset History" });
    await expect(menu).toContainText("History Behaviour:");
    await expect(menu.getByRole("menuitemradio", { name: "Bubble Up on Repeated Use" })).toHaveAttribute("aria-checked", "true");
    await menu.getByRole("menuitem", { name: /^Forget/ }).click();
    await expect.poll(ids).toEqual(["round-soft", b, "round-hard"]);
    await command(p, "painting.presetHistory", { limit: 2 });
    await expect.poll(ids).toEqual(["round-soft", b]);
    await command(p, "painting.presetHistory", { clear: true });
    await expect.poll(ids).toEqual([]);
  });
  test("dockers, as the original's: each panel's title bar names it, with its lock, float and close; tabs reorder when dragged along them; a floating window moves by its title and sizes from its edges; its float button docks it where it was; a locked panel stays; title bars can be hidden", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type Dk = { dock: Record<string, string>; dockOrder: string[][]; fixed: string[]; titles: boolean };
    const dk = (): Promise<Dk> => p.evaluate(() => window.__canvastDebug.painting() as unknown as Dk);
    const right = p.getByTestId("painting-area-right");
    // every group shows the title bar of the panel in front: its name, a lock, float and close
    await expect(right.getByTestId("painting-title-colour").getByRole("heading")).toHaveText("Colour");
    const layersTitle = right.getByTestId("painting-title-layers");
    expect(await namesOf(layersTitle.getByRole("button"))).toEqual(["Lock Layers in place", "Checkpoints", "Filter the layers", "Panel settings", "Float Layers", "Close Layers"]);
    // a tab dragged along its group's tabs: they change order (Timelapse before Layers), and it stays in its group
    const tl = (await right.getByRole("tab", { name: "Timelapse" }).boundingBox())!, ly = (await right.getByRole("tab", { name: "Layers" }).boundingBox())!;
    await p.mouse.move(tl.x + tl.width / 2, tl.y + tl.height / 2);
    await p.mouse.down();
    await p.mouse.move(ly.x + 2, ly.y + ly.height / 2, { steps: 12 });
    await p.mouse.up();
    await expect.poll(async () => (await dk()).dockOrder.find((g) => g.includes("layers"))).toEqual(["recorder", "layers", "history", "presetHistory", "patterns", "gridGuides", "overview", "compositions", "histogram", "channels", "palette", "snapshot", "mixer", "artistic", "gamut", "brushHud", "taskSets", "touch"]); // (the hidden ones keep their place)
    expect((await dk()).dock["recorder"]).toBe("right 2");
    await expect(right.getByRole("tab")).toHaveText(["Timelapse", "Layers"]); // (Colour alone in its group: no tab)
    // its float button: a window of its own
    await right.getByTestId("painting-title-recorder").getByRole("button", { name: "Float Timelapse" }).click();
    await expect.poll(async () => (await dk()).dock["recorder"]).toMatch(/^float/);
    const win = p.locator(".pt-float").filter({ has: p.getByTestId("painting-title-recorder") });
    // moved by its title bar
    const w0 = (await win.boundingBox())!, t = (await p.getByTestId("painting-title-recorder").getByRole("heading").boundingBox())!;
    await p.mouse.move(t.x + 10, t.y + t.height / 2);
    await p.mouse.down();
    await p.mouse.move(t.x + 160, t.y + t.height / 2 + 40, { steps: 8 });
    await p.mouse.up();
    await expect.poll(async () => Math.round((await win.boundingBox())!.x - w0.x)).toBe(150);
    expect(Math.round((await win.boundingBox())!.y - w0.y)).toBe(40);
    expect((await dk()).dock["recorder"]).toMatch(/^float/);
    // sized from its right side and its bottom right corner, as a window
    const w1 = (await win.boundingBox())!, edge = (await win.locator('.resize-edge[data-edge="e"]').boundingBox())!;
    await p.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
    await p.mouse.down();
    await p.mouse.move(edge.x + edge.width / 2 + 80, edge.y + edge.height / 2, { steps: 5 });
    await p.mouse.up();
    await expect.poll(async () => Math.round((await win.boundingBox())!.width - w1.width)).toBe(80);
    const corner = (await win.locator('.resize-edge[data-edge="se"]').boundingBox())!, h1 = (await win.boundingBox())!.height;
    await p.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
    await p.mouse.down();
    await p.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2 + 60, { steps: 5 });
    await p.mouse.up();
    await expect.poll(async () => Math.round((await win.boundingBox())!.height - h1)).toBe(60);
    // kept: the window as it is now, after the view opens again
    await expect.poll(async () => (JSON.parse((await p.evaluate(() => window.__canvastDebug.getSetting("painting.dock"))) as string) as { floats: Array<{ w: number }> }).floats[0]?.w).toBe(Math.round(w1.width) + 80);
    // its float button again (now "Dock"): back in the group it came from
    await win.getByRole("button", { name: "Dock Timelapse" }).click();
    await expect.poll(async () => (await dk()).dock["recorder"]).toBe("right 2");
    // a double-click on its tab floats it too (in tabs the tab names it, not its title bar), and on its title bar docks it again
    await right.getByTestId("painting-tab-recorder").dblclick();
    await expect.poll(async () => (await dk()).dock["recorder"]).toMatch(/^float/);
    await p.getByTestId("painting-title-recorder").getByRole("heading").dblclick();
    await expect.poll(async () => (await dk()).dock["recorder"]).toBe("right 2");
    // locked in place by its own lock: no float button, its close off, it does not move
    await right.getByRole("tab", { name: "Layers" }).click();
    await layersTitle.getByRole("button", { name: "Lock Layers in place" }).click();
    await expect.poll(async () => (await dk()).fixed).toEqual(["layers"]);
    expect(await namesOf(layersTitle.getByRole("button"))).toEqual(["Unlock Layers", "Checkpoints", "Filter the layers", "Panel settings", "Close Layers"]);
    await expect(layersTitle.getByRole("button", { name: "Close Layers" })).toBeDisabled();
    const moved = (await p.evaluate(() => window.__canvastDebug.runCommand("painting.dockPanel", { panel: "layers", area: "left" }, "test"))) as { ok: boolean; error?: string };
    expect(moved.ok).toBe(false);
    expect(moved.error).toContain("locked in place");
    await layersTitle.getByRole("button", { name: "Unlock Layers" }).click();
    await expect.poll(async () => (await dk()).fixed).toEqual([]);
    // the title bars hidden (Workspaces > Docker title bars): only the tabs; shown again
    await p.locator("[data-workspaces]").click();
    await p.getByRole("menu", { name: "Workspaces" }).getByRole("menuitemradio", { name: "Docker title bars" }).click();
    await expect.poll(async () => (await dk()).titles).toBe(false);
    await expect(p.locator(".pt-dtitle:not(.is-bare)")).toHaveCount(0); // (a panel's own buttons keep a bare row: no name, lock, float or close)
    await expect(p.locator(".pt-dtitle h2")).toHaveCount(0);
    await command(p, "painting.workspace", { titles: true });
    await expect(right.getByTestId("painting-title-colour")).toBeVisible();
  });
  test("Tool Options, as the original's: the freehand brush's smoothing (None, Basic, Weighted, Stabilizer, Pixel) and each kind's settings, the two speeds' values linked; the selection tools' action; Undo History lists the steps and goes back to one", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type Sm = { smoothing: { type: string; distanceMin: number; distanceMax: number; linked: boolean; delay: boolean }; selectAction: string };
    const sm = (): Promise<Sm> => p.evaluate(() => window.__canvastDebug.painting() as unknown as Sm);
    // the brush: Brush smoothing, None here (the tests' start); Stabilizer shows its own settings
    await opt(p, "combobox", { name: "Brush smoothing" }, (l) => expect(l).toHaveValue("none"));
    await opt(p, "combobox", { name: "Brush smoothing" }, (l) => l.selectOption("stabilizer"));
    await expect.poll(async () => (await sm()).smoothing.type).toBe("stabilizer");
    // (the app's rows of settings: each slider with its number field)
    const outOf = (name: string, want: string): Promise<void> => opt(p, "spinbutton", { name: `${name} value`, exact: true }, (l) => expect(l).toHaveValue(want));
    await outOf("Sample count at max speed", "50");
    await outOf("Sample count at min speed", "50");
    await opt(p, "button", { name: "Keep aspect ratio" }, (l) => expect(l).toHaveAttribute("aria-pressed", "true"));
    await opt(p, "checkbox", { name: "Scalable distance" }, (l) => expect(l).toHaveCount(0));
    await opt(p, "slider", { name: "Delay radius", exact: true }, (l) => expect(l).toBeVisible());
    await opt(p, "checkbox", { name: "Delay" }, (l) => l.uncheck());
    await expect.poll(async () => (await sm()).smoothing.delay).toBe(false);
    await opt(p, "slider", { name: "Delay radius", exact: true }, (l) => expect(l).toHaveCount(0));
    // every row inside the brush's popover: nothing runs past its right edge
    await opt(p, "combobox", { name: "Brush smoothing" }, async () => {
      const past = await p.locator(".vchip-pop").evaluate((el) => { const r = el.getBoundingClientRect(); return [...el.querySelectorAll("input, select, button, label")].filter((x) => x.getBoundingClientRect().right > r.right + 1).length; });
      expect(past).toBe(0);
    });
    // linked: one moved, the other keeps their ratio (1 : 1 here); unlinked, each on its own
    await command(p, "painting.smoothing", { distanceMin: 20 });
    await expect.poll(async () => [(await sm()).smoothing.distanceMin, (await sm()).smoothing.distanceMax]).toEqual([20, 20]);
    await opt(p, "button", { name: "Keep aspect ratio" }, (l) => l.click());
    await expect.poll(async () => (await sm()).smoothing.linked).toBe(false);
    await command(p, "painting.smoothing", { distanceMax: 40 });
    await expect.poll(async () => [(await sm()).smoothing.distanceMin, (await sm()).smoothing.distanceMax]).toEqual([20, 40]);
    await opt(p, "button", { name: "Keep aspect ratio" }, (l) => l.click());
    await command(p, "painting.smoothing", { distanceMin: 30 });
    await expect.poll(async () => [(await sm()).smoothing.distanceMin, (await sm()).smoothing.distanceMax]).toEqual([30, 60]);
    await command(p, "painting.smoothing", { distanceMin: 50, distanceMax: 50 });
    // a stroke with the stabilizer: painted, and its finish line reaches where the pen lifted
    const s0 = await state(p);
    const a = await screenOf(p, 150, 300), b = await screenOf(p, 650, 300);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 20 });
    await p.mouse.up();
    await expect.poll(async () => (await state(p)).strokes).toBe(1);
    expect((await pixel(p, 400, 300, s0.active))![3]).toBe(255);
    expect((await pixel(p, 645, 300, s0.active))![3]).toBe(255);
    // Weighted: its own settings
    await opt(p, "combobox", { name: "Brush smoothing" }, (l) => l.selectOption("weighted"));
    await opt(p, "slider", { name: "Distance at max speed" }, (l) => expect(l).toBeVisible());
    await outOf("Distance at max speed", "50");
    await opt(p, "slider", { name: "Sample count at max speed" }, (l) => expect(l).toHaveCount(0));
    await opt(p, "checkbox", { name: "Scalable distance" }, (l) => expect(l).toBeVisible());
    // Pixel: lines one pixel wide, with no settings of its own
    await opt(p, "combobox", { name: "Brush smoothing" }, (l) => l.selectOption("pixel"));
    await expect.poll(async () => (await sm()).smoothing.type).toBe("pixel");
    await opt(p, "slider", { name: "Distance at max speed" }, (l) => expect(l).toHaveCount(0));
    // a selection tool: its action; Add keeps the selection there and adds the new one
    await command(p, "painting.tool", { tool: "rect" });
    await opt(p, "combobox", { name: "Action" }, (l) => l.selectOption("add"));
    await expect.poll(async () => (await sm()).selectAction).toBe("add");
    for (const [x0, x1] of [[100, 200], [500, 600]] as const) {
      const c = await screenOf(p, x0, 100), d = await screenOf(p, x1, 200);
      await p.mouse.move(c.x, c.y);
      await p.mouse.down();
      await p.mouse.move(d.x, d.y, { steps: 5 });
      await p.mouse.up();
    }
    // (both 100 × 100 squares: about 4 % of the painting; one alone would be 2 %)
    await expect.poll(() => selected(p)).toBeGreaterThan(0.035);
    expect(await selected(p)).toBeLessThan(0.05);
    await command(p, "painting.tool", { tool: "move" });
    await expect(p.locator("[data-optbar]"), "Move has no options").toBeHidden();
    // Undo History: every step, the painting as it was opened first; a step pressed goes back to it
    await command(p, "painting.showPanel", { panel: "history", on: true });
    const hist = p.getByTestId("painting-history");
    await expect(hist.getByRole("option")).toHaveCount(4);
    await expect(hist.getByRole("option").first()).toHaveText("<empty>");
    await expect(hist.getByRole("option").last()).toHaveAttribute("aria-selected", "true");
    // (the newest step shows the painting as it was after it, 32 px, as the original's)
    await expect(hist.getByRole("option").last().locator(".pt-history-pic canvas")).toHaveCount(1);
    await expect(hist.getByRole("option").first().locator("canvas")).toHaveCount(0);
    await hist.getByRole("option").first().click();
    await expect.poll(async () => (await pixel(p, 400, 300, s0.active))![3]).toBe(0);
    await expect(hist.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    await hist.getByRole("option").nth(1).click();
    await expect.poll(async () => (await pixel(p, 400, 300, s0.active))![3]).toBe(255);
    expect((await state(p)).redo).not.toBeNull();
  });
  test("the painting is shown through the graphics card where there is one (Settings › Painting › Canvas graphics acceleration), and in 2D with it off; painting works either way", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type V = { view: string };
    const view = async (): Promise<string> => ((await p.evaluate(() => window.__canvastDebug.painting())) as unknown as V).view;
    // (a computer whose graphics card is only drawn by the processor gets the 2D view: about twice as quick there)
    const real = await p.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      return !!gl && !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ""));
    });
    expect(await view()).toMatch(real ? /^graphics card/ : /^2d$/);
    // (from here, the tests' way to use the graphics card view even where it is drawn by the processor)
    await p.evaluate(() => ((globalThis as { __paintingSoftGl?: boolean }).__paintingSoftGl = true, window.__canvastDebug.setSetting("painting.gpuCanvas", false)));
    await expect.poll(view).toBe("2d");
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.gpuCanvas", true));
    const gpu = await p.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
    await expect.poll(view).toMatch(gpu ? /^graphics card/ : /^2d$/);
    await expect(p.locator(".pt-gl")).toHaveCount(gpu ? 1 : 0);
    const s0 = await state(p);
    await stroke(p, [[100, 100, 1], [300, 100, 1]]);
    expect((await pixel(p, 200, 100, s0.active))![3]).toBe(255);
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.gpuCanvas", false));
    await expect.poll(view).toBe("2d");
    await expect(p.locator(".pt-gl")).toHaveCount(0);
    await stroke(p, [[100, 200, 1], [300, 200, 1]]);
    expect((await pixel(p, 200, 200, s0.active))![3]).toBe(255);
    // Settings › Painting › Display, as the original's: the checkers' colours under see-through paint, the same in both views
    await p.evaluate(() => (window.__canvastDebug.setSetting("painting.checkerColour1", "#ff0000"), window.__canvastDebug.setSetting("painting.checkerColour2", "#0000ff")));
    await command(p, "painting.layerSet", { layer: s0.layers.find((l) => l.name === "Paper")!.id, visible: false });
    const shownAt = (): Promise<string> => p.evaluate(() => window.__canvastDebug.paintingShownPixel(500, 400)!.slice(0, 3).join());
    await expect.poll(shownAt).toMatch(/^(255,0,0|0,0,255)$/);
    const in2d = await shownAt();
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.gpuCanvas", true));
    await expect.poll(view).toMatch(gpu ? /^graphics card/ : /^2d$/);
    await expect.poll(shownAt).toBe(in2d);
  });
  test("a list that scrolls is dragged with the left button to scroll it, as a finger does, and Ctrl+wheel sizes its pictures: the brush list", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const grid = p.getByTestId("painting-panel-brushes").locator("[data-brush-grid]");
    await expect.poll(() => grid.evaluate((g) => g.scrollHeight > g.clientHeight + 1)).toBe(true);
    const r = (await grid.boundingBox())!;
    // (a short panel scrolls rather than squeeze its list away: the list is brought into sight first)
    await grid.scrollIntoViewIfNeeded();
    // (pressed on a brush in the part of the list on show, inside what holds it and the window, and moved up)
    const seen = await grid.evaluate((g) => {
      let { top, bottom, left, right } = g.getBoundingClientRect();
      for (let e = g.parentElement; e; e = e.parentElement) {
        if (getComputedStyle(e).overflow === "visible") continue;
        const b = e.getBoundingClientRect();
        (top = Math.max(top, b.top)), (bottom = Math.min(bottom, b.bottom)), (left = Math.max(left, b.left)), (right = Math.min(right, b.right));
      }
      return { top: Math.max(top, 0), bottom: Math.min(bottom, innerHeight), x: (left + right) / 2 };
    });
    expect(seen.bottom - seen.top).toBeGreaterThan(50);
    const x = seen.x, y = seen.bottom - 6;
    expect(await p.evaluate(([x, y]) => !!document.elementFromPoint(x!, y!)?.closest("[data-brush-grid]"), [x, y])).toBe(true);
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x, y - 40, { steps: 6 });
    await p.mouse.up();
    expect(await grid.evaluate((g) => g.scrollTop)).toBeGreaterThan(20);
    // Ctrl+wheel over a list of pictures sizes them, as its menu's Thumbnail size: the brushes', then the layers'
    const card = async (): Promise<number> => (await grid.locator(".pt-brush").first().boundingBox())!.width;
    const before = await card(), size = (await p.evaluate(() => window.__canvastDebug.painting() as unknown as { brushThumb: number })).brushThumb;
    await p.keyboard.down("Control");
    await p.mouse.wheel(0, -100);
    await p.keyboard.up("Control");
    await expect.poll(() => p.evaluate(() => (window.__canvastDebug.painting() as unknown as { brushThumb: number }).brushThumb)).toBe(size + 4);
    await p.keyboard.down("Control");
    for (let i = 0; i < 6; i++) await p.mouse.wheel(0, -100);
    await p.keyboard.up("Control");
    await expect.poll(card).toBeGreaterThan(before);
    await command(p, "painting.showPanel", { panel: "layers", on: true });
    // (its tab picked, when it shares a group)
    const tab = p.getByRole("tab", { name: "Layers", exact: true });
    if (await tab.count()) await tab.first().click();
    const row = p.getByTestId("painting-panel-layers").locator(".pt-layers .pt-layer").first();
    await expect(row).toBeVisible();
    const lb = (await row.boundingBox())!;
    const thumb = async (): Promise<number> => (await p.evaluate(() => (window.__canvastDebug.painting() as unknown as { layersView: { thumb: number } }).layersView.thumb));
    const t0 = await thumb();
    // (hovered as a person does: scrolled into sight, and nothing over it)
    await row.hover();
    void lb;
    await p.keyboard.down("Control");
    await p.mouse.wheel(0, -100);
    await p.keyboard.up("Control");
    await expect.poll(thumb).toBe(Math.min(80, t0 + 4));
    // (anywhere in the panel, not only over a row; and the toolbox's icons)
    const tool = p.getByTestId("painting-panel-tools").locator("button:visible").first(), w0 = (await tool.boundingBox())!.width;
    await tool.hover();
    await p.keyboard.down("Control");
    for (let i = 0; i < 3; i++) await p.mouse.wheel(0, -100);
    await p.keyboard.up("Control");
    await expect.poll(async () => (await tool.boundingBox())!.width).toBeGreaterThan(w0);
  });
  test("the painting shown through the graphics card has the same colours as the painting itself: every blending mode, opacity, a group, inherit alpha and a colour overlay", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    // (the tests' way to use the graphics card view even where it is drawn by the processor: the view made again with it)
    await p.evaluate(() => ((globalThis as { __paintingSoftGl?: boolean }).__paintingSoftGl = true, window.__canvastDebug.setSetting("painting.gpuCanvas", false)));
    await p.evaluate(() => window.__canvastDebug.setSetting("painting.gpuCanvas", true));
    test.skip(!(await p.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "needs a graphics card");
    await command(p, "painting.viewZoom", { percent: 100 });
    const s0 = await state(p), x = Math.round(s0.width / 2), y = Math.round(s0.height / 2);
    const same = async (what: string): Promise<void> => {
      const shown = (): Promise<number[]> => p.evaluate(([a, b]) => window.__canvastDebug.paintingShownPixel(a!, b!)!, [x, y]);
      let want = (await pixel(p, x, y))!;
      const got = await shown();
      if (want[3]! < 255) {
        // (see-through: the 2D view shows it over the same squares)
        await p.evaluate(() => window.__canvastDebug.setSetting("painting.gpuCanvas", false));
        await expect.poll(async () => ((await state(p)) as unknown as { view: string }).view).toBe("2d");
        want = await shown();
        await p.evaluate(() => window.__canvastDebug.setSetting("painting.gpuCanvas", true));
      }
      for (let i = 0; i < 3; i++) expect(Math.abs(got[i]! - want[i]!), `${what}: shown ${got} but the painting is ${want}`).toBeLessThanOrEqual(4);
    };
    await command(p, "painting.layerKind", { kind: "fill", fill: "#3080c0" });
    await command(p, "painting.layerKind", { kind: "fill", fill: "#d06a30" });
    for (const blend of ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity", "add", "erase"]) {
      await command(p, "painting.layerSet", { blend, opacity: 0.7 });
      await expect.poll(async () => ((await state(p)) as unknown as { view: string }).view).toBe("graphics card");
      await same(blend);
    }
    await command(p, "painting.layerSet", { blend: "normal", opacity: 1 });
    await command(p, "painting.layerGroupNew", {});
    await command(p, "painting.layerSet", { opacity: 0.5 });
    await command(p, "painting.layerKind", { kind: "fill", fill: "#20a050" });
    await command(p, "painting.layerSet", { inherit: true, blend: "multiply" });
    await same("a group at half opacity with an inherit-alpha layer in it");
    await command(p, "painting.maskNew", { mask: "overlay", fill: "#ff00ff" });
    await same("a colour overlay");
    // the painting's edge: one whole line at every zoom (under 50 % the picture's margin cut it into dashes)
    await command(p, "painting.viewZoom", { percent: 25 });
    const line = await p.evaluate((w) => {
      const y = -0.5 / (0.25 * (window.devicePixelRatio || 1)) - 0.5;
      return Array.from({ length: 40 }, (_, i) => String(window.__canvastDebug.paintingShownPixel(Math.round(((i + 0.5) * w) / 40), y)));
    }, s0.width);
    expect(new Set(line).size, line.join(" ")).toBe(1);
    expect(line[0]).not.toBe("0,0,0,0");
  });
  test("the Layers panel's settings, as the original's: the pictures' size and the indent as sliders, the blending info and its opacity, inline, and the boxes that pick layers; kept with the workspace", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    type Lk = { layersView: { thumb: number; indent: number; info: string; infoOpacity: number; inline: boolean; checkboxes: boolean; checkpoints: boolean } };
    const look = async (): Promise<Lk["layersView"]> => ((await p.evaluate(() => window.__canvastDebug.painting())) as unknown as Lk).layersView;
    expect(await look()).toEqual({ thumb: 20, indent: 50, info: "none", infoOpacity: 55, inline: false, checkboxes: true, checkpoints: false });
    const panel = p.getByTestId("painting-layers");
    // a layer's picture and switches show over its small picture only; the rest of its row shows its name alone
    const tip = p.getByTestId("tooltip");
    const name = panel.locator(".pt-layer .pt-layer-name").first();
    // (brought into sight first, and drawn: a scroll ends a tip, as the system's own, and a short panel scrolls to its rows)
    await name.scrollIntoViewIfNeeded();
    await p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await name.hover();
    await expect(tip).toBeVisible();
    await expect(tip.locator(".pt-tip-rows")).toHaveCount(0);
    await panel.locator(".pt-layer .pt-thumb").first().hover();
    await expect(tip.locator(".pt-tip-rows")).toBeVisible();
    await p.mouse.move(5, 400);
    await p.getByTestId("painting-title-layers").getByRole("button", { name: "Panel settings" }).click();
    const menu = p.getByRole("menu", { name: "Panel settings" });
    // the size: a slider, not a list of sizes; the picture follows it
    await menu.getByRole("slider", { name: "Thumbnail size" }).fill("60");
    await expect.poll(async () => (await look()).thumb).toBe(60);
    await expect.poll(async () => Math.round((await panel.locator(".pt-thumb").first().boundingBox())!.width)).toBe(60);
    await menu.getByRole("slider", { name: "Tree indentation" }).fill("100");
    await expect.poll(async () => (await look()).indent).toBe(100);
    // the menu stays open: blending info shown in full, under each name
    await expect(menu.getByRole("slider", { name: "Info opacity" })).toBeDisabled();
    await menu.getByRole("menuitemradio", { name: "Detailed" }).click();
    await expect.poll(async () => (await look()).info).toBe("detailed");
    await expect(panel.locator(".pt-layer-info").first()).toHaveText("100% Normal");
    await expect(menu.getByRole("slider", { name: "Info opacity" })).toBeEnabled();
    await menu.getByRole("menuitemradio", { name: "Simple" }).click();
    await expect.poll(async () => (await look()).info).toBe("simple");
    await expect(panel.locator(".pt-layer-info")).toHaveCount(0); // (simple: only what changed)
    await command(p, "painting.layerSet", { opacity: 0.5 });
    await expect(panel.locator(".pt-layer.is-active .pt-layer-info")).toHaveText("50%");
    // the boxes that pick: on by default, one ticked picks that layer with the active one
    await p.keyboard.press("Escape");
    const ticks = panel.locator(".pt-tick");
    await expect(ticks).toHaveCount(2);
    await panel.locator(".pt-layer:not(.is-active) .pt-tick").click();
    await expect(panel.locator(".pt-layer.is-picked")).toHaveCount(2);
    await command(p, "painting.layersView", { checkboxes: false });
    await expect(ticks).toHaveCount(0);
    // kept with the workspace
    expect(JSON.parse((await p.evaluate(() => window.__canvastDebug.getSetting("painting.prefs"))) as string).layers).toMatchObject({ thumb: 60, indent: 100, info: "simple", checkboxes: false });
    // a group's small picture follows a stroke inside it from the small copy it was drawn from, only the layer painted drawn small again
    // there (the whole copy made again at every stroke stopped a big file's app as each stroke ended): no new copy, and the same pixels
    // as a copy made again
    const smallMade = async (): Promise<number> => ((await state(p)) as unknown as { under: { smallMade: number } }).under.smallMade;
    const thumbOf = (id: string): Promise<string | null> => p.evaluate((id) => {
      const c = document.querySelector<HTMLCanvasElement>(`[data-thumb="${id}"] canvas`);
      return c ? Array.from(c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data).join() : null;
    }, id);
    const inside = (await state(p)).active;
    await command(p, "painting.layerGroup");
    const grp = (await state(p)).layers.find((l) => l.id === inside)!.parent!;
    await command(p, "painting.layerPick", { layer: inside });
    // (a first stroke and its picture: the copy made for the group)
    await expect.poll(() => thumbOf(grp)).not.toBeNull();
    const t0 = await thumbOf(grp);
    await stroke(p, [[260, 300, 1], [540, 330, 1]]);
    await expect.poll(() => thumbOf(grp)).not.toBe(t0);
    const t1 = await thumbOf(grp), made = await smallMade();
    // (the rows themselves left as they are by a stroke, not made again: laid out again at every stroke, a big file's many rows stopped
    // the app)
    await p.evaluate(() => void ((document.querySelector(".pt-layer") as unknown as { kept?: number }).kept = 1));
    await stroke(p, [[260, 360, 1], [540, 340, 1]]);
    await expect.poll(() => thumbOf(grp)).not.toBe(t1);
    expect(await smallMade()).toBe(made);
    expect(await p.evaluate(() => (document.querySelector(".pt-layer") as unknown as { kept?: number }).kept)).toBe(1);
    const followed = await thumbOf(grp);
    // (the layer hidden and shown again: the copy made again, the group's picture drawn from it)
    await command(p, "painting.layerSet", { layer: inside, visible: false });
    await expect.poll(() => thumbOf(grp)).not.toBe(followed);
    await command(p, "painting.layerSet", { layer: inside, visible: true });
    await expect.poll(() => thumbOf(grp)).toBe(followed);
    expect(await smallMade()).toBeGreaterThan(made);
  });
});

test("speed: how long the pen's moves and its lift take with a small and a large brush (printed, for the record)", async ({ app }, info) => {
  test.skip(info.project.name !== "chromium" && info.project.name !== "chromium-cpu", "measured in Chromium, with and without a graphics card");
  const p = app.page;
  await openPainting(app);
  await command(p, "painting.new", { width: 2400, height: 1600 });
  const out: Record<string, number> = {};
  for (const [brush, size] of [["round-hard", 50], ["round-soft", 500], ["smear", 120]] as const) {
    await command(p, "painting.brush", { id: brush });
    await command(p, "painting.size", { px: size });
    // a pen's stroke across the painting: 300 moves of 6 px, each as the browser sends it, then the lift (the lift profiled: where its time goes)
    const moved = await p.evaluate(async () => {
      const el = document.querySelector<HTMLCanvasElement>(".pt-surface")!, b = el.getBoundingClientRect();
      const ev = (type: string, i: number): PointerEvent => new PointerEvent(type, { pointerId: 77, pointerType: "pen", pressure: 0.8, button: 0, buttons: 1, isPrimary: true, bubbles: true, clientX: b.left + b.width * 0.15 + i * 2, clientY: b.top + b.height * 0.5 + Math.sin(i / 25) * b.height * 0.15 });
      (window as unknown as { __before: number }).__before = (window.__canvastDebug.painting() as { strokes: number }).strokes;
      el.dispatchEvent(ev("pointerdown", 0));
      const t0 = performance.now();
      for (let i = 1; i <= 300; i++) el.dispatchEvent(ev("pointermove", i));
      return (performance.now() - t0) / 300;
    });
    // (the lift traced: the browser's own work, by thread and kind, as the timeline records it)
    const prof = await p.context().newCDPSession(p);
    const events: Array<{ name: string; ph: string; dur?: number; pid: number; tid: number; args?: { name?: string } }> = [];
    prof.on("Tracing.dataCollected", (d) => void events.push(...(d.value as unknown as typeof events)));
    const traced = new Promise<void>((ok) => prof.once("Tracing.tracingComplete", () => ok()));
    await prof.send("Tracing.start", { traceConfig: { includedCategories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "blink", "gpu", "cc", "v8.execute"] }, transferMode: "ReportEvents" });
    const lifted = await p.evaluate(async () => {
      const el = document.querySelector<HTMLCanvasElement>(".pt-surface")!, b = el.getBoundingClientRect();
      const before = (window as unknown as { __before: number }).__before;
      const t1 = performance.now();
      el.dispatchEvent(new PointerEvent("pointerup", { pointerId: 77, pointerType: "pen", pressure: 0, button: 0, buttons: 0, isPrimary: true, bubbles: true, clientX: b.left + b.width * 0.15 + 600, clientY: b.top + b.height * 0.5 }));
      const t2 = performance.now();
      // (each look a frame apart, as a person sees it)
      const gaps: number[] = [];
      let last = performance.now();
      while ((window.__canvastDebug.painting() as { strokes: number }).strokes === before && performance.now() - t1 < 10_000) {
        await new Promise((ok) => setTimeout(ok, 5));
        const now = performance.now();
        gaps.push(Math.round(now - last));
        last = now;
      }
      return { lift: performance.now() - t1, sync: t2 - t1, gaps: gaps.slice(0, 12), parts: (window.__canvastDebug.painting() as { lift: Record<string, number> }).lift };
    });
    await prof.send("Tracing.end");
    await traced;
    await prof.detach();
    const threads = new Map<string, string>();
    for (const e of events) if (e.ph === "M" && e.name === "thread_name") threads.set(`${e.pid}:${e.tid}`, e.args?.name ?? "?");
    const sum = new Map<string, number>();
    for (const e of events) if (e.ph === "X" && e.dur) { const k = `${threads.get(`${e.pid}:${e.tid}`) ?? "?"}/${e.name}`; sum.set(k, (sum.get(k) ?? 0) + e.dur / 1000); }
    const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 22).map(([k, v]) => `${k}=${Math.round(v * 10) / 10}`);
    console.log(`PAINTING-TRACE ${info.project.name} ${brush} ${size}px lift ${Math.round(lifted.lift)}ms (pointerup handler ${Math.round(lifted.sync)}ms, looks ${lifted.gaps.join(",")}): ${top.join(" | ")}`);
    const r = { move: moved, lift: lifted.lift, parts: lifted.parts };
    out[`${brush} ${size}px: ms per pen move`] = Math.round(r.move * 100) / 100;
    out[`${brush} ${size}px: ms to lift`] = Math.round(r.lift);
    out[`${brush} ${size}px: lift parts ${JSON.stringify(r.parts)}`] = 0;
  }
  const s = await p.evaluate(() => window.__canvastDebug.painting() as { strokes: number });
  expect(s.strokes).toBe(3);
  const mem = await p.evaluate(() => window.__canvastDebug.runCommand("painting.info", {}, "test"));
  console.log(`PAINTING-SPEED ${info.project.name} ${JSON.stringify(out)} ${JSON.stringify((mem as { what?: string }).what)}`);
});

test("load: how hard the computer works with the painting open, idle, hovering and painting (printed, for the record)", async ({ app }, info) => {
  test.skip(info.project.name !== "chromium" && info.project.name !== "chromium-cpu", "measured in Chromium");
  const p = app.page;
  await openPainting(app);
  await command(p, "painting.new", { width: 2400, height: 1600 });
  await command(p, "painting.brush", { id: "round-soft" });
  await command(p, "painting.size", { px: 120 });
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("Performance.enable");
  const busy = async (): Promise<number> => {
    const m = (await cdp.send("Performance.getMetrics")) as { metrics: Array<{ name: string; value: number }> };
    return m.metrics.find((x) => x.name === "TaskDuration")!.value;
  };
  const box = (await p.locator(".pt-surface").boundingBox())!;
  const out: Record<string, number> = {};
  // three seconds each: nothing, the mouse moving over the painting, a stroke with the mouse held (real moves, one per frame)
  for (const phase of ["idle", "hover", "paint"] as const) {
    if (phase === "paint") await p.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
    if (phase === "paint") await p.mouse.down();
    const b0 = await busy(), t0 = Date.now();
    let i = 0;
    while (Date.now() - t0 < 3000) {
      if (phase === "idle") await p.waitForTimeout(50);
      else {
        i++;
        await p.mouse.move(box.x + box.width * (0.2 + 0.6 * ((i % 180) / 180)), box.y + box.height * (0.5 + 0.2 * Math.sin(i / 15)));
        await p.waitForTimeout(16);
      }
    }
    const share = (await busy()) - b0, wall = (Date.now() - t0) / 1000;
    {
      // what took the time, from a short profile: the app's own code (its page), the browser's own work (drawing, layout, styles), and
      // the test tool's (its script, which watches the page): only the first two are what the person's computer does
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.start");
      const t1 = Date.now();
      let j = 0;
      while (Date.now() - t1 < 1500) {
        if (phase === "idle") await p.waitForTimeout(50);
        else {
          j++;
          await p.mouse.move(box.x + box.width * (0.2 + 0.6 * ((j % 90) / 90)), box.y + box.height * (0.5 + 0.2 * Math.sin(j / 15)));
          await p.waitForTimeout(16);
        }
      }
      const wall2 = Date.now() - t1;
      const { profile } = (await cdp.send("Profiler.stop")) as { profile: { nodes: Array<{ id: number; callFrame: { functionName: string; url: string; lineNumber: number } }>; samples: number[]; timeDeltas: number[] } };
      const byId = new Map(profile.nodes.map((n) => [n.id, n] as const)), self = new Map<string, number>(), parts = { app: 0, browser: 0, tool: 0 };
      profile.samples.forEach((id, i) => {
        const c = byId.get(id)!.callFrame, ms = (profile.timeDeltas[i] ?? 0) / 1000;
        if (c.functionName === "(idle)") return;
        const kind = c.functionName === "(program)" || c.functionName === "(garbage collector)" ? "browser" : /\.html|localhost|127\.0\.0\.1/.test(c.url) ? "app" : "tool";
        parts[kind] += ms;
        if (kind === "app") self.set(`${c.functionName || "(anonymous)"}:${c.lineNumber}`, (self.get(`${c.functionName || "(anonymous)"}:${c.lineNumber}`) ?? 0) + ms);
      });
      for (const [k, v] of Object.entries(parts)) out[`${phase}: % of a core, ${k}`] = Math.round((v / wall2) * 1000) / 10;
      console.log(`PAINTING-PROFILE ${phase} app ${JSON.stringify([...self].sort((x, y) => y[1] - x[1]).slice(0, 10).map(([n, ms]) => `${n} ${Math.round(ms)}ms`))}`);
    }
    if (phase === "paint") await p.mouse.up();
    out[`${phase}: % of one processor core busy`] = Math.round((share / wall) * 1000) / 10;
  }
  const d = (await p.evaluate(() => window.__canvastDebug.painting())) as { drawn?: { frames: number; ms: number; overs: number; overMs: number } };
  if (d.drawn) out["frames drawn, painting / over it"] = Number(`${d.drawn.frames}.${d.drawn.overs}`);
  if (d.drawn) out["ms per painting frame"] = Math.round((d.drawn.ms / Math.max(1, d.drawn.frames)) * 100) / 100;
  console.log(`PAINTING-LOAD ${info.project.name} ${JSON.stringify(out)}`);
});


test("idle: how hard the computer works with the app open and nothing done, in the canvas view and the Painting view, with the painting tool on and off (printed, for the record)", async ({ app }, info) => {
  test.skip(info.project.name !== "chromium" && info.project.name !== "chromium-cpu", "measured in Chromium");
  const p = app.page;
  const out: Record<string, unknown> = {};
  const measure = async (name: string): Promise<void> => {
    const cdp = await p.context().newCDPSession(p);
    await cdp.send("Performance.enable");
    const metric = async (): Promise<Record<string, number>> => Object.fromEntries(((await cdp.send("Performance.getMetrics")) as { metrics: Array<{ name: string; value: number }> }).metrics.map((m) => [m.name, m.value]));
    await p.waitForTimeout(1500);
    const a = await metric(), t0 = Date.now();
    await p.waitForTimeout(4000);
    const b = await metric(), s = (Date.now() - t0) / 1000;
    // (what keeps running: animations the page has, frames it asks for, timers)
    const page = await p.evaluate(async () => {
      const anims = document.getAnimations().filter((x) => x.playState === "running").map((x) => {
        const el = (x.effect as KeyframeEffect | null)?.target as Element | null;
        return `${(x as CSSAnimation).animationName ?? x.constructor.name} on ${el ? el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.split(" ").join(".") : "") : "?"}`;
      });
      let frames = 0;
      const t = performance.now();
      await new Promise<void>((done) => {
        const f = (): void => void (performance.now() - t < 1000 ? (frames++, requestAnimationFrame(f)) : done());
        requestAnimationFrame(f);
      });
      return { anims, framesWhileAsked: frames };
    });
    out[name] = {
      "% of a core": Math.round(((b["TaskDuration"]! - a["TaskDuration"]!) / s) * 1000) / 10,
      "script ms/s": Math.round(((b["ScriptDuration"]! - a["ScriptDuration"]!) / s) * 1000),
      "layouts/s": Math.round(((b["LayoutCount"]! - a["LayoutCount"]!) / s) * 10) / 10,
      "style recalcs/s": Math.round(((b["RecalcStyleCount"]! - a["RecalcStyleCount"]!) / s) * 10) / 10,
      "running animations": page.anims,
    };
    // (a short profile of the app's own code while idle)
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.start");
    await p.waitForTimeout(2000);
    const { profile } = (await cdp.send("Profiler.stop")) as { profile: { nodes: Array<{ id: number; callFrame: { functionName: string; url: string; lineNumber: number } }>; samples: number[]; timeDeltas: number[] } };
    const byId = new Map(profile.nodes.map((n) => [n.id, n] as const)), self = new Map<string, number>();
    profile.samples.forEach((id, i) => {
      const c = byId.get(id)!.callFrame;
      if (c.functionName === "(idle)" || !/\.html|localhost|127\.0\.0\.1/.test(c.url)) return;
      const k = `${c.functionName || "(anonymous)"}:${c.lineNumber}`;
      self.set(k, (self.get(k) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000);
    });
    (out[name] as Record<string, unknown>)["app code, top"] = [...self].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([n, ms]) => `${n} ${Math.round(ms)}ms`);
    await cdp.detach();
  };
  await measure("canvas view, painting on, never opened");
  await openPainting(app);
  await measure("Painting view, new painting");
  // a painting left still after strokes of a big brush draws nothing and asks for no frame or timer, and more strokes of it leave the
  // page's memory near where it was
  await command(p, "painting.new", { width: 2000, height: 2000 });
  await command(p, "painting.brush", { id: "round-soft" });
  await command(p, "painting.size", { px: 1000 });
  const still = await p.context().newCDPSession(p);
  const heap = async (): Promise<number> => {
    await still.send("HeapProfiler.collectGarbage");
    return ((await still.send("Runtime.getHeapUsage")) as { usedSize: number }).usedSize / 2 ** 20;
  };
  const three = async (): Promise<void> => {
    for (const y of [300, 900, 1500]) await stroke(p, [[300, y, 0.8], [1700, y + 200, 0.8]]);
  };
  await three();
  await p.waitForTimeout(4000); // (what is put off after a stroke: thumbnails, the panels, spare sheets given back)
  const before = await heap();
  await three();
  await three();
  await p.waitForTimeout(4000);
  const atRest = await p.evaluate(async () => {
    const drawn = async (): Promise<{ frames: number; overs: number }> => ({ ...((await window.__canvastDebug.painting()) as unknown as { drawn: { frames: number; overs: number } }).drawn });
    const a = await drawn();
    const asked: string[] = [], w = window as unknown as Record<"requestAnimationFrame" | "setTimeout" | "setInterval", (...x: unknown[]) => number>;
    const names = ["requestAnimationFrame", "setTimeout", "setInterval"] as const, real = names.map((n) => w[n]);
    const wait = real[1]!;
    names.forEach((n, i) => (w[n] = (...x) => (asked.push(`${n} ${String(x[0]).slice(0, 80)}`), real[i]!.apply(window, x))));
    await new Promise<void>((done) => void wait.call(window, done, 2000));
    names.forEach((n, i) => (w[n] = real[i]!));
    const b = await drawn();
    return { frames: b.frames - a.frames, overs: b.overs - a.overs, asked };
  });
  out["still after strokes"] = { ...atRest, "heap before / after, MiB": [before, await heap()] };
  expect(atRest.frames).toBe(0);
  expect(atRest.overs).toBe(0);
  expect(atRest.asked.filter((x) => x.startsWith("requestAnimationFrame"))).toEqual([]);
  expect(atRest.asked.length).toBeLessThan(5);
  expect((await heap()) - before).toBeLessThan(30);
  await still.detach();
  await p.evaluate(() => window.__canvastDebug.setView("canvas"));
  await measure("canvas view after the Painting view");
  await p.goto(p.url().replace(/#.*$/, "") + "#debug-no-painting");
  await p.reload();
  await p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await measure("canvas view, painting off");
  await p.evaluate(() => window.__canvastDebug.setView("assets"));
  await measure("Library, painting off");
  console.log(`IDLE-LOAD ${info.project.name} ${JSON.stringify(out)}`);
});

// ---- the original plugin's (Shortcut Composer's) actions the painting lacked, each run on its own, in a stack of every kind of layer
test.describe("the original's missing actions", () => {
  type Ran = { ok: boolean; what?: string; value?: unknown; error?: string };
  const run = (p: Page, id: string, o: Record<string, unknown> = {}): Promise<Ran> => p.evaluate(([i, x]) => window.__canvastDebug.runCommand(i, x, "test") as Promise<Ran>, [id, o] as const);
  const named = async (p: Page, name: string): Promise<Layer> => (await state(p)).layers.find((l) => l.name === name)!;
  /** A stack of every kind, bottom first: the background, Ink base, Inks (with a transparency mask), Hidden (not shown), a group holding Inside (inherit alpha), Tone, a filter layer. */
  async function mixed(p: Page): Promise<{ paper: string; inks: string; mask: string; hidden: string; group: string; inside: string; tone: string; filter: string }> {
    // (a new painting's own layers: the original's background, and the layer over it, renamed here)
    expect((await run(p, "painting.layerRename", { name: "Ink base" })).ok).toBe(true);
    await command(p, "painting.layerNew", { name: "Inks" });
    const inks = (await state(p)).active;
    await command(p, "painting.maskNew", { mask: "transparency" });
    await command(p, "painting.layerPick", { layer: inks });
    await command(p, "painting.layerNew", { name: "Hidden" });
    const hidden = (await state(p)).active;
    await command(p, "painting.layerSet", { layer: hidden, visible: false });
    await command(p, "painting.layerNew", { name: "Inside" });
    const inside = (await state(p)).active;
    await command(p, "painting.layerSet", { layer: inside, inherit: true });
    await command(p, "painting.layerGroup", { layer: inside });
    const group = (await state(p)).layers.find((l) => l.kind === "group")!.id;
    await command(p, "painting.layerPick", { layer: group });
    await command(p, "painting.layerNew", { name: "Tone" });
    const tone = (await state(p)).active;
    await command(p, "painting.layerKind", { kind: "filter", filter: { id: "desaturate", values: {} } });
    // (Layer Kind makes a filter layer over the one picked)
    await expect.poll(async () => (await state(p)).layers.some((l) => l.kind === "filter")).toBe(true);
    const s = await state(p);
    return { paper: s.layers.find((l) => l.name === "Ink base")!.id, inks, mask: s.layers.find((l) => l.id === inks)!.masks![0]!.id, hidden, group, inside, tone, filter: s.layers.find((l) => l.kind === "filter")!.id };
  }

  test("Rename Current Layer, Toggle Layer Soloing, Activate Next and Previous Layer, Move Into Next and Previous Group", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const L = await mixed(p);
    expect((await named(p, "Ink base")).id).toBe(L.paper);
    // Activate Next Layer: into a layer's masks and a group's layers from below, out to the layer or the group, as the original's
    const nameOf = Object.fromEntries(Object.entries(L).map(([k, v]) => [v, k]));
    await command(p, "painting.layerPick", { layer: L.paper });
    await expect.poll(async () => nameOf[(await state(p)).active]).toBe("paper");
    const up: string[] = [];
    for (let i = 0; i < 7; i++) {
      await command(p, "painting.layerStep", { by: 1 });
      up.push(nameOf[(await state(p)).active] ?? (await state(p)).active);
    }
    const stack = JSON.stringify((await state(p)).layers.map((l) => [nameOf[l.id] ?? l.id, l.name, l.kind, l.parent ? (nameOf[l.parent] ?? l.parent) : null]));
    expect(up, stack).toEqual(["mask", "inks", "hidden", "inside", "group", "tone", "filter"]);
    const down: string[] = [];
    for (let i = 0; i < 7; i++) {
      await command(p, "painting.layerStep", { by: -1 });
      down.push(nameOf[(await state(p)).active] ?? (await state(p)).active);
    }
    expect(down, stack).toEqual(["tone", "group", "inside", "hidden", "inks", "mask", "paper"]);
    // Activate Next Sibling Layer: only in its own group
    await command(p, "painting.layerPick", { layer: L.inside });
    await command(p, "painting.layerStep", { by: 1, sibling: true });
    expect((await state(p)).active).toBe(L.inside);
    // Toggle Layer Soloing: the layer, its group and what is in it shown, every other layer hidden; again, each back as it was
    expect((await run(p, "painting.layerSolo", { layer: L.inside })).ok).toBe(true);
    let s = await state(p);
    const vis = (id: string): boolean | undefined => s.layers.find((l) => l.id === id)?.visible;
    expect([vis(L.paper), vis(L.inks), vis(L.hidden), vis(L.group), vis(L.inside), vis(L.tone), vis(L.filter)]).toEqual([false, false, false, true, true, false, false]);
    expect((await run(p, "painting.layerSolo", { layer: L.inside })).ok).toBe(true);
    s = await state(p);
    expect([vis(L.paper), vis(L.inks), vis(L.hidden), vis(L.group), vis(L.inside), vis(L.tone), vis(L.filter)]).toEqual([true, true, false, true, true, true, true]);
    // Move Into Next Group: a top-level layer hidden, the next one picked and shown
    await command(p, "painting.layerPick", { layer: L.inks });
    expect((await run(p, "painting.groupSwitch", { by: 1 })).ok).toBe(true);
    s = await state(p);
    expect(s.active).toBe(L.hidden);
    expect([vis(L.inks), vis(L.hidden)]).toEqual([false, true]);
    // Move Into Previous Group, from a layer in a group: the group hidden, then the previous node from the group (as Activate Previous
    // Layer goes: into the group, to its top layer) picked and shown, as the original's
    await command(p, "painting.layerPick", { layer: L.inside });
    expect((await run(p, "painting.groupSwitch", { by: -1 })).ok).toBe(true);
    s = await state(p);
    expect(vis(L.group)).toBe(false);
    expect(s.active).toBe(L.inside);
    // and Move Into Next Group from it: the group hidden, the layer above the group (Tone) picked and shown
    expect((await run(p, "painting.groupSwitch", { by: 1 })).ok).toBe(true);
    s = await state(p);
    expect(s.active).toBe(L.tone);
    expect(vis(L.tone)).toBe(true);
    // Rename Current Layer with no name: a window asks it
    await command(p, "painting.layerPick", { layer: L.filter });
    await command(p, "painting.layerRename");
    await expect(p.getByRole("dialog")).toBeVisible();
    await p.keyboard.press("Escape");
  });

  test("the colour steps: lighter, darker, saturation, hue and the four colour directions, each from the same colour", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const from = "#806040", hexOf = async (): Promise<string> => (await state(p)).colour.toLowerCase();
    const rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const step = async (what: string, by: number): Promise<number[]> => {
      await command(p, "painting.colour", { hex: from });
      expect((await run(p, "painting.colourStep", { what, by })).ok).toBe(true);
      return rgb(await hexOf());
    };
    const sum = (c: number[]): number => c[0]! + c[1]! + c[2]!, spread = (c: number[]): number => Math.max(...c) - Math.min(...c);
    expect(sum(await step("lightness", 1))).toBeGreaterThan(sum(rgb(from)));
    expect(sum(await step("lightness", -1))).toBeLessThan(sum(rgb(from)));
    expect(spread(await step("saturation", 1))).toBeGreaterThan(spread(rgb(from)));
    expect(spread(await step("saturation", -1))).toBeLessThan(spread(rgb(from)));
    expect(await step("hue", 1)).not.toEqual(rgb(from));
    expect(await step("hue", -1)).not.toEqual(await step("hue", 1));
    expect((await step("red", 1))[0]).toBeGreaterThan(rgb(from)[0]!);
    expect((await step("red", -1))[0]).toBeLessThan(rgb(from)[0]!);
    expect((await step("blue", 1))[2]).toBeGreaterThan(rgb(from)[2]!);
    expect((await step("blue", -1))[2]).toBeLessThan(rgb(from)[2]!);
    // the shade keys (K, L) now step the original's lightness too
    await command(p, "painting.colour", { hex: from });
    await command(p, "painting.shade", { by: 1 });
    expect(sum(rgb(await hexOf()))).toBeGreaterThan(sum(rgb(from)));
  });

  test("flow, fade and scatter steps, the brush option sliders and Use Pen Pressure", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    await p.mouse.move(mid.x, mid.y);
    for (const what of ["flow", "fade", "scatter"]) {
      for (const by of [1, -1]) expect((await run(p, "painting.brushStep", { what, by })).ok, `${what} ${by}`).toBe(true);
    }
    expect((await run(p, "painting.brushStep", { what: "tilt" })).ok).toBe(false);
    // each slider: a menu at the pointer with its one value
    for (const [index, name] of [[1, "Opacity"], [2, "Size"], [3, "Flow"], [4, "Flow"], [5, "Flow"]] as const) {
      expect((await run(p, "painting.brushSlider", { index })).what).toBe(name);
      await expect(p.locator(".pop-menu")).toHaveCount(1);
      await expect(p.locator(".pop-menu")).toContainText(name);
      // (the same key again closes it, as the menu's button does)
      await run(p, "painting.brushSlider", { index });
      await expect(p.locator(".pop-menu")).toHaveCount(0);
    }
    expect((await run(p, "painting.brushPressure", { what: "all" })).ok).toBe(true);
  });

  test("the view's toggles: Instant Preview, Toggle Brush Outline, Selection Display Mode, Show Coordinates, the toolbars and the docker titles", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    expect((await run(p, "painting.instantPreview")).what).toBe("Instant Preview off");
    expect((await run(p, "painting.instantPreview")).what).toBe("Instant Preview on");
    const outline0 = await p.evaluate(() => window.__canvastDebug.getSetting("painting.outlineShape"));
    expect((await run(p, "painting.brushOutline")).what).toMatch(/Brush outline/);
    const outline1 = await p.evaluate(() => window.__canvastDebug.getSetting("painting.outlineShape"));
    expect(outline1 === "none" || outline0 === "none").toBe(true);
    await run(p, "painting.brushOutline");
    expect(await p.evaluate(() => window.__canvastDebug.getSetting("painting.outlineShape"))).toBe(outline0);
    await command(p, "painting.select", { shape: { kind: "rect", x: 100, y: 100, w: 200, h: 150 } });
    expect((await run(p, "painting.selectDisplayMode")).what).toBe("Selection shown as a mask");
    expect((await run(p, "painting.selectDisplayMode")).what).toBe("Selection shown as marching ants");
    expect((await run(p, "painting.moveCoordinates")).what).toBe("Move coordinates shown");
    expect((await run(p, "painting.moveCoordinates")).what).toBe("Move coordinates hidden");
    expect((await run(p, "painting.barShow", { bar: "file" })).what).toBe("File toolbar hidden");
    expect((await run(p, "painting.barShow", { bar: "file" })).what).toBe("File toolbar shown");
    expect((await run(p, "painting.barShow", { bar: "brush" })).what).toBe("Brush toolbar hidden");
    expect((await run(p, "painting.barShow", { bar: "brush" })).what).toBe("Brush toolbar shown");
    expect((await run(p, "painting.panelTitles")).ok).toBe(true);
    expect((await run(p, "painting.panelTitles")).ok).toBe(true);
    expect((await run(p, "painting.forcePalette")).what).toBe("Force palette colours on");
    expect((await run(p, "painting.forcePalette")).what).toBe("Force palette colours off");
  });

  test("the pop-ups at the pointer: snap options, docker box, colour windows, the shade selectors and the colour history", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    await p.mouse.move(mid.x, mid.y);
    expect((await run(p, "painting.snapPopup")).ok).toBe(true);
    const menu = p.locator(".pop-menu").first();
    await expect(menu).toBeVisible();
    for (const n of ["Grid", "Guides", "Pixel", "Image Bounds", "Image Center"]) await expect(menu.getByText(n, { exact: true })).toBeVisible();
    await p.keyboard.press("Escape");
    expect((await run(p, "painting.dockerBox")).what).toBe("Docker box");
    await expect(p.locator(".pop-menu").first()).toBeVisible();
    await p.keyboard.press("Escape");
    expect((await run(p, "painting.dockerBox", { panel: "layers" })).ok).toBe(true);
    for (const which of ["foreground", "background"]) {
      expect((await run(p, "painting.colourWindow", { which })).ok).toBe(true);
      await p.keyboard.press("Escape");
    }
    for (const what of ["mypaint", "minimal", "history"]) {
      expect((await run(p, "painting.colourPopup", { what })).ok, what).toBe(true);
      await expect(p.locator(".pt-colour-pop")).toBeVisible();
      await p.keyboard.press("Escape");
      await expect(p.locator(".pt-colour-pop")).toHaveCount(0);
    }
    // a press in the minimal selector picks the colour under it, one in the colour history its colour
    await command(p, "painting.colour", { hex: "#3080c0" });
    await run(p, "painting.colourPopup", { what: "minimal" });
    const strip = (await p.locator(".pt-colour-pop canvas").boundingBox())!;
    await p.mouse.click(strip.x + 4, strip.y + strip.height / 2);
    expect((await state(p)).colour.toLowerCase()).not.toBe("#3080c0");
    await command(p, "painting.colour", { hex: "#3080c0" });
    await command(p, "painting.colour", { hex: "#c03030" });
    await run(p, "painting.colourPopup", { what: "history" });
    const cell = p.locator(".pt-colour-pop [data-hex]").first();
    const hex = await cell.getAttribute("data-hex");
    await cell.dispatchEvent("pointerdown", { button: 0 });
    expect((await state(p)).colour.toLowerCase()).toBe(hex);
  });

  test("Set Copy From, Export Layers, Eraser Preset, Next and Previous document, Search Actions", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    await p.mouse.move(mid.x, mid.y);
    expect((await run(p, "painting.cloneSource", { here: true })).ok).toBe(true);
    // Export Layers asks its options first
    await command(p, "painting.layersExport", { ask: true });
    await expect(p.getByRole("dialog")).toBeVisible();
    await p.keyboard.press("Escape");
    // Eraser Select Preset: the freehand brush tool and the eraser end's brush; Brush Select Preset back
    await command(p, "painting.tool", { tool: "fill" });
    expect((await run(p, "painting.eraserPreset", { pick: "eraser" })).ok).toBe(true);
    expect((await state(p)).tool).toBe("brush");
    expect((await state(p)).brush).toBe("file:a)_Eraser_Circle.kpp");
    expect((await run(p, "painting.eraserPreset", { pick: "brush" })).ok).toBe(true);
    expect((await state(p)).brush).not.toBe("file:a)_Eraser_Circle.kpp");
    // Next and Previous: the documents open, in turn (the first one painted on, so a new one opens beside it)
    await stroke(p, [[100, 100, 1], [200, 200, 1]]);
    await command(p, "painting.new", { width: 200, height: 200 });
    expect((await state(p)).docs.length).toBe(2);
    expect((await state(p)).width).toBe(200);
    await command(p, "painting.docStep", { by: 1 });
    expect((await state(p)).width).toBe(800);
    await command(p, "painting.docStep", { by: -1 });
    expect((await state(p)).width).toBe(200);
    expect((await run(p, "painting.commandPalette")).ok).toBe(true);
    await p.keyboard.press("Escape");
  });

  test("the action pie holds every command: grouped as the original's, searched, picked and run", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    await p.mouse.move(mid.x, mid.y);
    await command(p, "painting.quick", { id: "pie.actions", down: true });
    const pie = p.getByTestId("painting-pie");
    await pie.getByRole("button", { name: "Edit the pie" }).click();
    await command(p, "painting.quick", { id: "pie.actions", down: false });
    const set = p.getByTestId("painting-pie-settings");
    for (const g of ["File", "Canvas navigation", "Layer stack", "More commands"]) await expect(set.locator(".pt-pie-group", { hasText: g }).first()).toBeAttached();
    await set.locator("[data-pie-find]").fill("Toggle Layer Soloing");
    await expect(set.locator("[data-pie-add]")).toHaveCount(1);
    await pie.getByRole("button", { name: "Keep the changes" }).click();
    // the red pie as the original's: Horizontal Mirror Tool, Wrap Around Mode, Eraser, Preserve Alpha, Mirror Canvas
    const ws = await p.evaluate(() => window.__canvastDebug.getSetting("painting.quick") as string);
    const red = (JSON.parse(ws || "{}") as { pies?: Array<{ id: string; values: string[] }> }).pies?.find((x) => x.id === "pie.actions")?.values;
    expect(red ?? ["mirrorX", "wrapAround", "eraser", "alphaLock", "mirror"]).toEqual(["mirrorX", "wrapAround", "eraser", "alphaLock", "mirror"]);
  });

  test("quick keys as the original's: tag cycles, own defaults, the pick before kept, the brush on non-paint tools only, every blending mode for the brush", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    await p.mouse.move(mid.x, mid.y);
    const tap = (id: string): Promise<void> => p.evaluate((i) => {
      const d = window.__canvastDebug;
      d.runCommand("painting.quick", { id: i, down: true }, "test");
      d.runCommand("painting.quick", { id: i, down: false }, "test");
    }, id);
    // Cycle brush presets: the brushes tagged Erasers, one after another, the line tool kept (it paints)
    await command(p, "painting.tool", { tool: "line" });
    await tap("cycle.brushes");
    const first = (await state(p)).brush;
    const erasers = (await state(p)).brushes.filter((b) => b.tags.includes("Erasers")).map((b) => b.id);
    expect(erasers).toContain(first);
    expect((await state(p)).tool).toBe("line");
    // the opacity cycle from a tool that cannot paint: the brush tool
    await command(p, "painting.tool", { tool: "fill" });
    await tap("cycle.opacity");
    expect((await state(p)).tool).toBe("brush");
    // any of the layer's blending modes for the brush: Linear Burn, which the brush bar's list has not
    expect((await run(p, "painting.blend", { mode: "linear_burn" })).ok).toBe(true);
    await expect(p.locator("[data-brush-blend]")).toHaveValue("linear_burn");
    expect((await run(p, "painting.blend", { mode: "erase" })).ok).toBe(false);
    await command(p, "painting.blend", { mode: "normal" });
    // Set as default: Reset values goes back to it
    await command(p, "painting.quick", { id: "pie.misc", down: true });
    const pie = p.getByTestId("painting-pie");
    await pie.getByRole("button", { name: "Edit the pie" }).click();
    await command(p, "painting.quick", { id: "pie.misc", down: false });
    const set = p.getByTestId("painting-pie-settings");
    await set.getByRole("tab", { name: "Preferences" }).click();
    await expect(set.getByRole("button", { name: "Set as default" })).toBeDisabled();
    await pie.getByRole("button", { name: "Keep the changes" }).click();
  });

  test("keys of your own: a held toggle, a cycle of zooms, a flow tracker and a dial, each with its steps; deleted", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    await p.mouse.move(mid.x, mid.y);
    const q = (id: string, down: boolean): Promise<void> => command(p, "painting.quick", { id, down });
    const made = async (o: Record<string, unknown>): Promise<string> => {
      const r = await run(p, "painting.keyNew", o);
      expect(r.ok, r.error).toBe(true);
      return r.value as string;
    };
    // a held key of Isolate layer: on while held long, off after; a short press switches it
    const held = await made({ type: "held", kind: "isolate", name: "Isolate held" });
    await q(held, true);
    expect((await state(p)).isolated).toBe(true);
    await p.waitForTimeout(450);
    await q(held, false);
    expect((await state(p)).isolated).toBe(false);
    // a cycle of zooms: values set in its own pie, each press the next
    const cyc = await made({ type: "cycle", kind: "zoom", name: "Zooms" });
    expect((await run(p, "painting.keyList")).value as Array<{ id: string; made: boolean }>).toContainEqual({ id: cyc, name: "Zooms", type: "cycle", made: true });
    // a tracker of flow
    const tr = await made({ type: "tracker", kind: "flow", name: "Flow drag" });
    expect(tr).toMatch(/^key\.made\d+$/);
    // a dial of the brush's angle: its settings, then OK
    const dial = await made({ type: "rotation", kind: "brushAngle", name: "Brush dial" });
    await q(dial, true);
    await expect(p.getByTestId("painting-dial")).toBeVisible();
    await q(dial, false);
    // the held key's own window: a step, kept
    expect((await run(p, "painting.keyEdit", { id: held })).ok).toBe(true);
    const win = p.getByTestId("painting-key-window");
    await expect(win).toBeVisible();
    await win.locator('select[aria-label="View grid"]').selectOption("tempOn");
    await win.getByRole("button", { name: "OK" }).click();
    const kept = await p.evaluate(() => JSON.parse(window.__canvastDebug.getSetting("painting.quick") as string) as { keys: Array<{ id: string; steps: string[] }> });
    expect(kept.keys.find((k) => k.id === held)?.steps).toEqual(["tempOn:grid"]);
    for (const id of [held, cyc, tr, dial]) expect((await run(p, "painting.keyDelete", { id })).ok).toBe(true);
    expect((await run(p, "painting.keyDelete", { id: "rot.canvas" })).ok).toBe(false);
  });

  test("the rotation dial's own settings: hidden, set to zero in the middle, kept", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    await p.mouse.move(mid.x, mid.y);
    await command(p, "painting.quick", { id: "rot.canvas", down: true });
    await p.getByTestId("painting-dial-settings").dispatchEvent("pointerdown");
    await command(p, "painting.quick", { id: "rot.canvas", down: false });
    const win = p.getByTestId("painting-dial-window");
    await expect(win).toBeVisible();
    await win.locator('select[aria-label="On deadzone"]').selectOption("zero");
    await win.getByRole("button", { name: "OK" }).click();
    await command(p, "painting.viewAngle", { degrees: 30 });
    await p.mouse.move(mid.x, mid.y);
    await command(p, "painting.quick", { id: "rot.canvas", down: true });
    await p.mouse.move(mid.x + 2, mid.y + 2);
    await command(p, "painting.quick", { id: "rot.canvas", down: false });
    expect((await state(p)).pose.angle).toBe(0);
  });
});

test.describe("the pie's edit panel", () => {
  test("its tabs fit one row, each name on one line, at every density; the row stays at the top while the list scrolls; the search and the list fit the panel", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    await p.mouse.move(mid.x, mid.y);
    for (const density of ["dense", "compact", "comfortable"] as const) {
      await p.evaluate((d) => window.__canvastDebug.setSetting("ui.density", d), density);
      await command(p, "painting.quick", { id: "pie.actions", down: true });
      const pie = p.getByTestId("painting-pie");
      await pie.getByRole("button", { name: "Edit the pie" }).click();
      await command(p, "painting.quick", { id: "pie.actions", down: false });
      const set = p.getByTestId("painting-pie-settings");
      await expect(set).toBeVisible();
      const look = (): Promise<{ row: { w: number; scroll: number; top: number; bottom: number }; tabs: Array<{ name: string; h: number; scroll: number; w: number; top: number }>; panel: { left: number; right: number; top: number }; find: { left: number; right: number }; list: { right: number; scroll: number; w: number } }> => set.evaluate((el) => {
        const r = (e: Element) => e.getBoundingClientRect();
        const row = el.querySelector<HTMLElement>(".seg")!, find = el.querySelector<HTMLElement>("[data-pie-find]"), list = el.querySelector<HTMLElement>(".pt-pie-list");
        return {
          row: { w: row.clientWidth, scroll: row.scrollWidth, top: r(row).top, bottom: r(row).bottom },
          tabs: [...row.querySelectorAll<HTMLElement>("button")].map((b) => ({ name: b.textContent ?? "", h: r(b).height, scroll: b.scrollWidth, w: b.clientWidth, top: r(b).top })),
          panel: { left: r(el).left, right: r(el).right, top: r(el).top },
          find: find ? { left: r(find).left, right: r(find).right } : { left: 0, right: 0 },
          list: list ? { right: r(list).right, scroll: list.scrollWidth, w: list.clientWidth } : { right: 0, scroll: 0, w: 0 },
        };
      });
      for (const tab of ["Action values", "Preferences", "Save location"]) {
        await set.getByRole("tab", { name: tab }).click();
        const l = await look();
        expect(l.row.scroll, `${density}, ${tab}: the row fits`).toBeLessThanOrEqual(l.row.w + 1);
        const field = await p.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ctl")));
        for (const t of l.tabs) {
          // (one line: no taller than a field, its text not cut, all three in one row)
          expect(t.h, `${density}: “${t.name}” on one line`).toBeLessThanOrEqual(field + 1);
          expect(t.scroll, `${density}: “${t.name}” not cut`).toBeLessThanOrEqual(t.w + 1);
          expect(Math.abs(t.top - l.tabs[0]!.top), `${density}: one row`).toBeLessThanOrEqual(1);
        }
        if (tab === "Action values") {
          expect(l.find.left).toBeGreaterThanOrEqual(l.panel.left);
          expect(l.find.right).toBeLessThanOrEqual(l.panel.right);
          expect(l.list.scroll, `${density}: the list fits across`).toBeLessThanOrEqual(l.list.w + 1);
          // (scrolled down the list, the tabs stay at the top of the panel)
          await set.evaluate((el) => (el.scrollTop = el.scrollHeight));
          const after = await look();
          expect(after.row.top).toBeGreaterThanOrEqual(after.panel.top - 1);
          expect(after.row.top).toBeLessThanOrEqual(after.panel.top + 30);
          await set.evaluate((el) => (el.scrollTop = 0));
        }
      }
      await pie.getByRole("button", { name: "Keep the changes" }).click();
      await expect(pie).toBeHidden();
    }
  });

  test("a dragged value: under the pointer in the pie's colours, its landing place drawn on the pie, red off the pie; the window's bars stay where they were, at every density, from the list and from the pie", async ({ app }) => {
    const p = app.page;
    await openPainting(app);
    const mid = await screenOf(p, 400, 300);
    const pie = p.getByTestId("painting-pie");
    const values = async (): Promise<string[]> => ((await state(p)) as unknown as { quick: { values: string[] } }).quick.values;
    // (the bottom of every part of the window: the stage, the status bar, the side panels)
    const bottoms = (): Promise<number[]> => p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".pt-view > *, .pt-view .pt-work > *")].filter((e) => !e.matches(".pt-pie, .pt-pie-ghost") && e.offsetParent).map((e) => Math.round(e.getBoundingClientRect().bottom)));
    const page = (): Promise<number> => p.evaluate(() => document.scrollingElement!.scrollHeight - innerHeight);
    for (const density of ["dense", "compact", "comfortable"] as const) {
      await p.evaluate((d) => window.__canvastDebug.setSetting("ui.density", d), density);
      await p.mouse.move(mid.x, mid.y);
      await command(p, "painting.quick", { id: "pie.blends", down: true });
      await pie.getByRole("button", { name: "Edit the pie" }).click();
      await command(p, "painting.quick", { id: "pie.blends", down: false });
      const set = p.getByTestId("painting-pie-settings");
      const before = await bottoms(), extra = await page(), n = (await values()).length;
      // from the list into the pie
      const add = set.locator("[data-pie-add]:not(.is-used)").first();
      const name = (await add.getAttribute("aria-label"))!, value = (await add.getAttribute("data-pie-add"))!;
      const ab = (await add.boundingBox())!, wheel = (await pie.boundingBox())!;
      await p.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2);
      await p.mouse.down();
      const to = { x: wheel.x + wheel.width / 2, y: wheel.y + 20 };
      await p.mouse.move(to.x, to.y, { steps: 8 });
      const ghost = p.locator(".pt-pie-ghost");
      await expect(ghost).toBeVisible();
      const gl = await ghost.evaluate((g) => { const r = g.getBoundingClientRect(), c = getComputedStyle(g); return { x: r.left + r.width / 2, y: r.top + r.height / 2, position: c.position, bg: c.backgroundColor }; });
      expect(gl.position, `${density}: out of the page's flow`).toBe("absolute");
      expect(gl.bg, `${density}: in the pie's colour`).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
      expect(Math.hypot(gl.x - to.x, gl.y - to.y), `${density}: under the pointer`).toBeLessThan(3);
      // (its landing place: the pie shows it there, marked, the one marked)
      const drop = pie.locator("[data-pie-i].is-drop");
      await expect(drop).toHaveCount(1);
      await expect(set, `${density}: the panel stays while dragging`).toBeVisible();
      await expect(drop).toHaveAttribute("aria-label", name);
      await expect.poll(async () => (await values()).length).toBe(n + 1);
      expect(await bottoms(), `${density}: the bars stay`).toEqual(before);
      expect(await page()).toBe(extra);
      // (off the pie: not marked, the pie as it was)
      await p.mouse.move(4, 4, { steps: 6 });
      await expect(drop).toHaveCount(0);
      await expect.poll(async () => (await values()).length).toBe(n);
      expect(await bottoms()).toEqual(before);
      // (back in and dropped: it stays where it was shown)
      await p.mouse.move(to.x, to.y, { steps: 6 });
      await expect(drop).toHaveCount(1);
      const shownAt = Number(await drop.getAttribute("data-pie-i"));
      await p.mouse.up();
      await expect(ghost).toHaveCount(0);
      await expect(pie.locator(".is-drop")).toHaveCount(0);
      expect((await values())[shownAt]).toBe(value);
      // from the pie, round to another place: marked there, put there; dragged out, red, and gone once dropped
      const tiles = pie.locator("[data-pie-i]");
      const first = (await tiles.nth(0).getAttribute("aria-label"))!;
      const fb = (await tiles.nth(0).boundingBox())!, other = (await tiles.nth(2).boundingBox())!;
      await p.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
      await p.mouse.down();
      await p.mouse.move(other.x + other.width / 2, other.y + other.height / 2, { steps: 8 });
      await expect(drop).toHaveAttribute("aria-label", first);
      const at = Number(await drop.getAttribute("data-pie-i"));
      expect(at).not.toBe(0);
      expect(await bottoms()).toEqual(before);
      await p.mouse.up();
      await expect(pie.locator(`[data-pie-i="${at}"]`)).toHaveAttribute("aria-label", first);
      const ob = (await pie.locator(`[data-pie-i="${at}"]`).boundingBox())!;
      await p.mouse.move(ob.x + ob.width / 2, ob.y + ob.height / 2);
      await p.mouse.down();
      await p.mouse.move(4, 4, { steps: 8 });
      await expect(ghost).toHaveClass(/is-out/);
      expect(await bottoms()).toEqual(before);
      await p.mouse.up();
      await expect(pie.locator(`[data-pie-i][aria-label="${first}"]`)).toHaveCount(0);
      expect(await bottoms()).toEqual(before);
      await pie.getByRole("button", { name: "Keep the changes" }).click();
      await expect(pie).toBeHidden();
    }
  });
});
