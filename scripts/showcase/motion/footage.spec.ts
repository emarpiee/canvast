// Footage for the one-minute motion piece (comp.html): each test is one clip of the app in use, recorded frame by frame as JPEGs (2160 × 1350,
// the 1440 × 900 window at 1.5×) with meta.json beside them: per frame the pointer (CSS px; the comp draws the cursor) and whatever the
// comp needs to line its graphics up with the app (object boxes). Scenes are built the way the README shots build theirs.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { boolWith, chooseInMenu, maskWith, setPenColour } from "../../../tests/e2e/harness";
import { test, expect, ART, artFiles, type Scene, type Box } from "../../../tests/shots/scene";

const OUT = resolve(process.env["MOTION_OUT"] ?? "docs/media/footage");
type Pt = [number, number];

/** The clip's look in full colour: the app's default theme is the grey Stone (colourfulness 20%), these clips show their theme colours. */
async function look(s: Scene, o: Parameters<Scene["look"]>[0]): Promise<void> {
  await s.look(o);
  await s.p.evaluate(() => window.__canvastDebug.setSetting("ui.vivid", 100));
  await s.settle();
}

class Rec {
  n = 0;
  frames: Array<Record<string, unknown>> = [];
  ptr: Pt | null = null;
  down = false;
  readonly dir: string;
  constructor(readonly s: Scene, readonly name: string) {
    this.dir = resolve(OUT, name);
    rmSync(this.dir, { recursive: true, force: true });
    mkdirSync(this.dir, { recursive: true });
  }
  async quiet(): Promise<void> {
    await this.s.p.evaluate(() => { for (const b of document.querySelectorAll<HTMLElement>(".notice-close")) b.click(); });
    await this.s.settle(300);
  }
  async snap(extra: Record<string, unknown> = {}, wait = 0): Promise<void> {
    await this.s.frame();
    if (wait) await this.s.p.waitForTimeout(wait);
    await this.s.frame();
    await this.s.p.screenshot({ path: `${this.dir}/f${String(this.n++).padStart(4, "0")}.jpg`, type: "jpeg", quality: 90 });
    this.frames.push({ ptr: this.ptr, down: this.down, ...extra });
  }
  async hold(k: number): Promise<void> {
    for (let i = 0; i < k; i++) await this.snap();
  }
  async move(x: number, y: number): Promise<void> {
    await this.s.p.mouse.move(x, y);
    this.ptr = [x, y];
  }
  /** The pointer carried to `to` in `n` frames. */
  async glide(to: Pt, n = 6): Promise<void> {
    const [x0, y0] = this.ptr ?? to;
    for (let i = 1; i <= n; i++) { const t = i / n, e = t * t * (3 - 2 * t); await this.move(x0 + (to[0] - x0) * e, y0 + (to[1] - y0) * e); await this.snap(); }
  }
  /** What holds `el` scrolled to its end in `n` frames (the editor's or the page's own scroller). */
  async scrollEnd(el: ReturnType<Scene["p"]["locator"]>, n = 8): Promise<void> {
    for (let i = 1; i <= n; i++) {
      await el.first().evaluate((x, k) => {
        let e: HTMLElement | null = x as HTMLElement;
        while (e && !(e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
        if (!e) return;
        const from = Number(e.dataset["from"] ?? (e.dataset["from"] = String(e.scrollTop)));
        e.scrollTop = from + (e.scrollHeight - e.clientHeight - from) * (k * k * (3 - 2 * k));
        if (k === 1) delete e.dataset["from"];
      }, i / n);
      await this.snap();
    }
  }
  /** A drag in `steps`, one frame every `every` steps. */
  async drag(a: Pt, b: Pt, steps = 12, every = 1): Promise<void> {
    await this.move(a[0], a[1]);
    await this.s.p.mouse.down();
    this.down = true;
    await this.snap();
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, e = t * t * (3 - 2 * t);
      await this.move(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e);
      if (i % every === 0 || i === steps) await this.snap();
    }
    await this.s.p.mouse.up();
    this.down = false;
    await this.snap();
  }
  /** A freehand line through these points, one frame every `every` points. */
  async line(pts: Pt[], every = 2): Promise<void> {
    await this.move(...pts[0]!);
    await this.s.p.mouse.down();
    this.down = true;
    for (const [i, [x, y]] of pts.slice(1).entries()) {
      await this.s.p.mouse.move(x, y, { steps: 2 });
      this.ptr = [x, y];
      if (i % every === 0) await this.snap();
    }
    await this.s.p.mouse.up();
    this.down = false;
    await this.snap();
  }
  /** Words typed into what has the focus, one frame every `every` characters. */
  async type(words: string, every = 1): Promise<void> {
    for (let i = 0; i < words.length; i++) {
      await this.s.p.keyboard.type(words[i]!);
      if ((i + 1) % every === 0 || i === words.length - 1) await this.snap({ key: (i % every) + 1 });
    }
  }
  async at(sel: string): Promise<Pt> {
    const b = (await this.s.p.locator(sel).filter({ visible: true }).first().boundingBox())!;
    this.ptr = [b.x + b.width / 2, b.y + b.height / 2];
    return this.ptr;
  }
  /** A control of the Properties bar, as the harness's barControl finds it: where it shows; else the chip's part that stands for it (a
   * section of a few buttons shows them at once); else its chip pressed on camera first (the chips stand by the selection, ADR 0198).
   * The pointer at its middle; the control to press or fill. */
  async ctl(sel: string): Promise<ReturnType<Scene["p"]["locator"]>> {
    const p = this.s.p;
    let el = p.locator(sel).filter({ visible: true }).first();
    if (!(await p.locator(sel).filter({ visible: true }).count())) {
      const key = await p.locator(sel).first().getAttribute("data-part-key");
      const [vchip, part] = (key ?? "/").split("/");
      const shownPart = p.locator(`.props-near:not([hidden]) [data-vchip="${vchip}"][data-part="${part}"], .props-chips:not([hidden]) [data-vchip="${vchip}"][data-part="${part}"]`).filter({ visible: true });
      if (key && (await shownPart.count())) el = shownPart.first();
      else {
        const section = await p.locator(sel).first().evaluate((e) => (e.closest("[data-section]") as HTMLElement | null)?.dataset["section"] ?? null);
        const chip = `.props-near:not([hidden]) [data-vchip="${section}"], .props-chips:not([hidden]) [data-vchip="${section}"]`;
        if ((await p.locator(chip).first().getAttribute("aria-expanded")) !== "true") {
          await this.at(chip);
          await this.hold(2);
          await p.locator(chip).first().click();
          this.down = true; await this.snap(); this.down = false;
          await this.hold(2);
        }
        el = p.locator(`.vchip-pop ${sel}`).filter({ visible: true }).first();
        await el.waitFor();
      }
    }
    const b = (await el.boundingBox())!;
    this.ptr = [b.x + b.width / 2, b.y + b.height / 2];
    return el;
  }
  save(extra: Record<string, unknown> = {}): void {
    writeFileSync(`${this.dir}/meta.json`, JSON.stringify({ count: this.n, frames: this.frames, ...extra }));
  }
}

const curve = (pts: Pt[], n = 10): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)]!, pts[i]!, pts[i + 1]!, pts[Math.min(pts.length - 1, i + 2)]!];
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number): number => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts.at(-1)!);
  return out;
};
const inside = (b: Box, x: number, y: number): Pt => [b.minX + (b.maxX - b.minX) * x, b.minY + (b.maxY - b.minY) * y];

/** The Text tool set up (font, size, colour) and a click where the text goes: the next keys write it. */
async function startText(s: Scene, x: number, y: number, { size = 24, colour = "#f2efe8", font = "" } = {}): Promise<void> {
  const p = s.p;
  await s.tool("text");
  if (font) await s.font(font);
  const sz = p.getByRole("spinbutton", { name: "Text size (px at this zoom)" });
  await sz.fill(String(size));
  await sz.press("Enter");
  await p.getByRole("button", { name: "Text colour" }).click();
  await s.hex(colour);
  await p.mouse.click(x, y);
  await p.waitForFunction(() => document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable);
}
async function endText(s: Scene): Promise<void> {
  await s.p.keyboard.press("Escape");
  await s.tool("select");
  await s.p.keyboard.press("Escape");
  await s.blur();
  await s.settle();
}

// ---------- 1. a reference board: three studies land, then a title and a note under each are written ----------
test("refs", async ({ scene: s }) => {
  await s.fonts();
  const art = await s.art("grey-sphere_on_cube", "grey-still_life_shapes", "grey-three_pears");
  await s.canvas("Light on form");
  const ids = await s.placeRow(art);
  await s.fit(ids, 0.6, [0.5, 0.53]);
  const boxes = await Promise.all(ids.map(async (id) => (await s.box([id]))!));
  for (const id of ids) await s.p.evaluate((i) => window.__canvastDebug.setOpacity(i, 0.002), id);
  await s.select([]);
  const r = new Rec(s, "refs");
  await r.quiet();
  await r.move(1300, 860);
  await r.hold(2);
  for (const id of ids) for (let k = 1; k <= 4; k++) { await s.p.evaluate(([i, o]) => window.__canvastDebug.setOpacity(i as string, o as number), [id, k / 4]); await r.snap(k === 4 ? { land: 1 } : {}); }
  await r.hold(2);
  const all = (await s.box(ids))!;
  await startText(s, all.minX, all.minY - 64, { size: 40, font: "cormorant garamond semibold", colour: "#efe6d2" });
  r.ptr = [all.minX, all.minY - 50];
  await r.type("Light on form: three studies", 1);
  await endText(s);
  await r.snap();
  const notes = ["one light, one cast shadow", "the big shapes before the apple", "a dark ground, bright edges"];
  for (const [i, b] of boxes.entries()) {
    await startText(s, b.minX, b.maxY + 18, { size: 22, font: "caveat", colour: "#e8c27a" });
    r.ptr = [b.minX, b.maxY + 30];
    await r.type(notes[i]!, 3);
    await endText(s);
  }
  r.ptr = null;
  await r.hold(3);
  r.save({ boxes, files: artFiles("grey-sphere_on_cube", "grey-still_life_shapes", "grey-three_pears") });
});

// ---------- 2. a value study: a copy turned grey, contrast raised, flipped ----------
test("values", async ({ scene: s }) => {
  await s.fonts();
  const [h] = await s.art("colour-yellow_pears");
  await s.canvas("Value study");
  const ids = await s.placeRow([h!, h!]);
  await s.fit(ids, 0.56, [0.42, 0.5]);
  const [a, b] = [(await s.box([ids[0]!]))!, (await s.box([ids[1]!]))!];
  await s.text(a.minX, a.maxY + 16, "colour", { size: 26, font: "caveat", colour: "#e8c27a" });
  await s.text(b.minX, b.maxY + 16, "values: light and dark masses", { size: 26, font: "caveat", colour: "#e8c27a" });
  await s.select([ids[1]!]);
  await s.p.getByRole("button", { name: "Adjust panel", exact: true }).click();
  const r = new Rec(s, "values");
  await r.quiet();
  r.ptr = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
  await r.hold(2);
  const set = async (k: string, v: number): Promise<void> => {
    const n = s.p.locator(`[data-adj-num="${k}"]`).first();
    await r.at(`[data-adj-num="${k}"]`);
    await n.fill(String(Math.round(v)));
    await n.press("Enter");
    await r.snap();
  };
  for (let i = 1; i <= 10; i++) await set("saturation", -100 * (i / 10) ** 0.8);
  for (let i = 1; i <= 6; i++) await set("contrast", 45 * i / 6);
  await s.blur();
  const flip = await r.ctl('[data-flip="x"]');
  await r.hold(2);
  await flip.click();
  r.down = true; await r.snap(); r.down = false;
  await r.hold(4);
  r.save({ boxes: [a, b] });
});

// ---------- 3. gesture lines over three standing figures ----------
test("draw", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 20 });
  const art = await s.art("pencil-clipboard_sketch", "pencil-reader_with_book", "pencil-scribble_figure");
  await s.canvas("Gesture");
  const ids = await s.place(art);
  await s.select(ids);
  await s.p.locator('[data-ctx="arrangemenu"]').click();
  await s.p.locator('.pop-menu [data-id="grid:name-asc"]').click();
  await s.p.keyboard.press("Escape");
  await s.fit(ids, 0.72, [0.5, 0.55]);
  await s.tool("pen");
  await setPenColour(s.p, "#ff5a3c");
  const r = new Rec(s, "draw");
  await r.quiet();
  await r.move(300, 820);
  await r.hold(2);
  const boxes: Box[] = [];
  for (const id of ids) {
    const b = (await s.box([id]))!;
    boxes.push(b);
    const at = (x: number, y: number): Pt => inside(b, x, y);
    await r.line(curve([at(0.5, 0.1), at(0.42, 0.35), at(0.53, 0.6), at(0.47, 0.93)], 8), 2);
  }
  await r.hold(3);
  r.save({ boxes });
});

// ---------- 4. vector tools, before and after (comp flashes between them) ----------
const CREST_PARTS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
<circle cx="170" cy="170" r="120" fill="#1d4e89"/><rect x="40" y="200" width="330" height="90" fill="#1d4e89"/>
<circle cx="205" cy="150" r="80" fill="#f4efe6"/><circle cx="262" cy="70" r="24" fill="#f4efe6"/><circle cx="283" cy="104" r="17" fill="#f4efe6"/><circle cx="292" cy="133" r="12" fill="#f4efe6"/></svg>`;

test("boolean", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 220 });
  await s.canvas("Logo");
  const parts = await s.svg(CREST_PARTS, [720, 450], true);
  await s.fit(parts, 0.62);
  await s.select(parts);
  const r = new Rec(s, "boolean");
  await r.quiet();
  await r.snap();
  await boolWith(s.p, "op:subtract");
  await s.select(await s.ids());
  await r.snap();
  r.save();
});

test("pattern", async ({ scene: s }) => {
  await s.canvas("Endpapers");
  await s.tool("sheet");
  const r = new Rec(s, "pattern");
  await r.quiet();
  await r.drag([420, 190], [1020, 700], 10, 2);
  const sheet = (await s.objects()).find((o) => o.container)!.id;
  await s.select([sheet]);
  await s.p.getByRole("button", { name: "Pattern panel", exact: true }).click();
  await s.p.locator("[data-pg-pick]").click();
  await s.p.locator('.pg-tile[data-gen="scales"]').click();
  await r.at('[data-testid="pattern-make"]');
  await r.snap();
  await s.p.getByTestId("pattern-make").click();
  await expect.poll(async () => (await s.objects()).length).toBeGreaterThan(1);
  await s.settle(600);
  await r.hold(2);
  r.save();
});

test("guides", async ({ scene: s }) => {
  const [h] = await s.art("grey-three_pears");
  await s.canvas("Composition");
  const [pic] = await s.place([h!]);
  await s.fit([pic!], 0.66, [0.42, 0.5]);
  const b = (await s.box([pic!]))!;
  await s.tool("sheet");
  await s.app.drag({ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }, 6);
  const sheet = (await s.objects()).find((o) => o.container)!.id;
  await s.select([sheet]);
  await s.p.getByRole("button", { name: "Pattern panel", exact: true }).click();
  await s.p.locator('[data-pg-tabs] [role="tab"]', { hasText: "Guides" }).click();
  await s.p.locator("[data-pg-pick]").click();
  await s.p.locator('.pg-tile[data-gen="golden-spiral"]').click();
  const r = new Rec(s, "guides");
  await r.quiet();
  await r.at('[data-testid="pattern-make"]');
  await r.snap();
  await s.p.getByTestId("pattern-make").click();
  await s.settle(800);
  await r.hold(2);
  r.save({ box: b });
});

// ---------- 5. a comic page: three balloons already lettered, the fourth drawn, written and pointed live ----------
type Kind = "" | "speech" | "thought" | "shout" | "caption";
interface Balloon { box: [number, number, number, number]; words: string; kind?: Kind; tip?: Pt; fill?: string; size?: number; font?: string }
async function balloon(s: Scene, b: Balloon, r?: Rec): Promise<string> {
  const p = s.p;
  const cam = await p.evaluate(() => window.__canvastDebug.camera());
  const before = new Set(await s.ids());
  await s.tool("balloon");
  const [x0, y0, x1, y1] = b.box;
  if (r) await r.drag([x0, y0], [x1, y1], 10, 2);
  else await s.app.drag({ x: x0, y: y0 }, { x: x1, y: y1 }, 4);
  const id = (await s.objects()).find((o) => !before.has(o.id) && o.shape === "balloon")!.id;
  await s.tool("select");
  await s.select([id]);
  if (b.kind) {
    // (the balloon's Body chip: its options open, on camera when recording)
    if (r) await r.ctl("[data-bln='preset']");
    await (await s.control("[data-bln='preset']")).selectOption(b.kind);
    if (r) await r.snap();
    await p.keyboard.press("Escape"); // (its options closed: the words are typed next)
  }
  await p.mouse.dblclick((x0 + x1) / 2, (y0 + y1) / 2);
  await p.waitForFunction(() => document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable);
  if (r) { r.ptr = [(x0 + x1) / 2, (y0 + y1) / 2]; await r.type(b.words, 1); } else await p.keyboard.type(b.words);
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await s.blur();
  await p.evaluate((c) => window.__canvastDebug.setCamera(c), cam);
  await s.settle();
  if (b.tip) {
    await s.select([id]);
    const tip = (await p.evaluate(() => window.__canvastDebug.balloonDots())).find((d) => d.part === "tip");
    if (tip) { if (r) await r.drag([tip.x, tip.y], b.tip, 8, 2); else await s.app.drag({ x: tip.x, y: tip.y }, { x: b.tip[0], y: b.tip[1] }, 5); }
  }
  // (painted and lettered with the balloon in the middle of the view, its chips clear of the top bar; no frame is taken meanwhile, the camera goes back after)
  await s.fit([id], 0.3);
  await s.paint(id, "fill", b.fill ?? "#ffffff");
  await s.paint(id, "stroke", "#111111");
  const words = (await p.evaluate(() => window.__canvastDebug.objects() as unknown as Array<{ id: string; kind: string; inShape?: { shape: string } }>)).find((o) => o.kind === "text" && o.inShape?.shape === id);
  if (words) {
    await s.select([words.id]);
    await s.font(b.font ?? "comic neue");
    const sz = p.getByRole("spinbutton", { name: "Text size (px at this zoom)" });
    await sz.fill(String(b.size ?? 20));
    await sz.press("Enter");
    await p.getByRole("button", { name: "Text colour" }).click();
    await s.hex("#111111");
  }
  await s.select([]);
  await p.evaluate((c) => window.__canvastDebug.setCamera(c), cam);
  await s.settle();
  if (r) await r.snap();
  return id;
}

async function comicPage(s: Scene): Promise<{ page: string; panels: string[] }> {
  const art = await s.art("colour-november_room", "pencil-reader_with_book", "mspaint-beanie_smoker", "pencil-scribble_figure");
  const panels = await s.placeRow(art, 30);
  await s.select(panels);
  await chooseInMenu(s.p, "arrangemenu", "grid:stack");
  await chooseInMenu(s.p, "sheetmenu", "puton");
  await expect.poll(async () => (await s.objects()).some((o) => o.container)).toBe(true);
  const pg = (await s.objects()).find((o) => o.container)!.id;
  await s.paint(pg, "fill", "#fbf8f1");
  await s.select([]);
  return { page: pg, panels };
}

test("comic", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 210 });
  await s.fonts();
  await s.canvas("Page 1");
  const { page: pg, panels } = await comicPage(s);
  const on = async (i: number): Promise<Box> => { await s.fit([pg], 0.88); return (await s.box([panels[i]!]))!; };
  let b = await on(0);
  await balloon(s, { box: [...inside(b, 0.03, 0.04), ...inside(b, 0.5, 0.2)] as Balloon["box"], words: "NOVEMBER. THE ROOM STAYS WARM.", kind: "caption", fill: "#f3e3a6", size: 15 });
  b = await on(1);
  await balloon(s, { box: [...inside(b, 0.5, 0.05), ...inside(b, 0.96, 0.33)] as Balloon["box"], words: "ONE MORE CHAPTER.", kind: "speech", tip: inside(b, 0.55, 0.4), size: 15 });
  b = await on(2);
  await balloon(s, { box: [...inside(b, 0.03, 0.04), ...inside(b, 0.45, 0.18)] as Balloon["box"], words: "OUTSIDE, THE FIRST SNOW.", kind: "caption", fill: "#f3e3a6", size: 15 });
  b = await on(3);
  const r = new Rec(s, "comic");
  await r.quiet();
  await r.move(1200, 800);
  await r.hold(2);
  await balloon(s, { box: [...inside(b, 0.5, 0.03), ...inside(b, 0.97, 0.42)] as Balloon["box"], words: "HOLD ON!", kind: "shout", tip: inside(b, 0.42, 0.7), font: "bangers", size: 30 }, r);
  r.ptr = null;
  await s.fit([pg], 0.88);
  await r.hold(3);
  r.save({ page: await s.box([pg]), panel: await s.box([panels[3]!]) });
});

// ---------- 6. the Library: the collection in folders, searched as it is typed, then a card's info ----------
const FOLDERS: Array<[string, string, string[]]> = [
  ["f-pencil", "Pencil", ["pencil"]],
  ["f-paint", "MS Paint", ["mspaint"]],
  ["f-greys", "Digital greys", ["grey"]],
  ["f-colour", "Digital colour", ["colour"]],
];
test("library", async ({ scene: s }) => {
  const p = s.p;
  const hashes = await s.library(ART.map((a) => resolve("scripts/showcase/art", a.file)));
  const op = (...a: string[]): Promise<void> => p.evaluate((x) => window.__canvastDebug.libraryOp(...(x as [never])), a);
  for (const [id, name, starts] of FOLDERS) {
    await op("createFolder", id, name, "");
    for (const f of artFiles(...starts)) await op("file", hashes[f]!, id);
  }
  await p.getByTestId("view-assets").click();
  await s.settle(800);
  const r = new Rec(s, "library");
  await r.quiet();
  await r.move(900, 600);
  await r.hold(3);
  const q = p.getByTestId("assets-search");
  await r.at('[data-testid="assets-search"]');
  await q.click();
  r.down = true; await r.snap(); r.down = false;
  await r.type("pears", 1);
  await q.press("Enter");
  await s.settle(400);
  await r.hold(2);
  const card = p.locator(`[data-testid="asset-card"][data-hash="${hashes[artFiles("colour-yellow_pears")[0]!]}"]`);
  await r.at(`[data-testid="asset-card"][data-hash="${hashes[artFiles("colour-yellow_pears")[0]!]}"]`);
  await card.click();
  r.down = true; await r.snap({}, 200); r.down = false;
  await r.hold(3);
  r.save();
});

// ---------- 7. notes: a study note with properties, an embedded study and a [[link]] ----------
const WAVE = artFiles("colour-yellow_pears")[0]!;
const VILLAGE = artFiles("grey-three_pears")[0]!;
const md = (name: string, text: string) => ({ name, mimeType: "text/markdown", buffer: Buffer.from(text) });
const STUDY = md("Yellow pears - study notes.md", `---
artist: "@emarpiee"
date: 2024-07-03
medium: Digital colour study
status: studying
tags: [study, colour]
---
# Yellow pears: study notes

A colour study from life, *two pears on a table*, painted on 3 July 2024.

![[${WAVE}]]

## What to look at

- [x] One light from the left, warm on the pears
- [ ] The cast shadow, cooler and softer as it goes
- [ ] The light bounced back into the shadow side

> [!tip] Read the values first
> The shadow side of the pears is close to the wall behind: squint before painting.

> Compare the greys of [[Three pears - notes]].
`);
const VILLAGE_NOTE = md("Three pears - notes.md", `---
artist: "@emarpiee"
date: 2023-10-14
---
# Three pears

The same subject a year earlier, in greys only: *three pears in a hard light* on a dark ground.
`);
test("notes", async ({ scene: s }) => {
  const jpg = (f: string) => ({ name: f, mimeType: "image/jpeg", buffer: readFileSync(resolve("scripts/showcase/art", f)) });
  const h = await s.library([jpg(WAVE), jpg(VILLAGE), STUDY, VILLAGE_NOTE]);
  await s.canvas("Pears study");
  const ids = await s.placeRow([h[WAVE]!, h[STUDY.name]!]);
  await s.fit(ids, 0.62, [0.36, 0.5]);
  const b = (await s.box([ids[1]!]))!;
  await s.tool("select");
  const r = new Rec(s, "notes");
  await r.quiet();
  await r.move(1250, 820);
  await r.hold(2);
  const c: Pt = [Math.round((b.minX + b.maxX) / 2), Math.round((b.minY + b.maxY) / 2)];
  for (let i = 1; i <= 6; i++) { await r.move(1250 + (c[0] - 1250) * i / 6, 820 + (c[1] - 820) * i / 6); await r.snap(); }
  await s.p.mouse.dblclick(c[0], c[1]);
  const panel = s.p.getByTestId("note-panel");
  await panel.locator(".cm-line.me-h1").first().waitFor();
  r.down = true; await r.snap({}, 400); r.down = false;
  await r.hold(3);
  // canvast's own editor, live: down to the checklist, and a new task written (Enter on a task starts the next; the Markdown drawn as typed)
  const last = panel.locator(".cm-line", { hasText: "The light bounced back" });
  await r.scrollEnd(last, 6);
  const lb = (await last.boundingBox())!;
  await r.glide([lb.x + Math.min(lb.width, 420), lb.y + lb.height / 2], 5);
  await s.p.mouse.click(lb.x + Math.min(lb.width, 420), lb.y + lb.height / 2);
  r.down = true; await r.snap(); r.down = false;
  await s.p.keyboard.press("End");
  await s.p.keyboard.press("Enter");
  await r.snap();
  await r.type("The table edge: sharp in front, lost behind", 2);
  await r.hold(4);
  // the same note to read (Ctrl+E): the picture, the tasks, the callout and the link as a page
  await r.glide([lb.x + lb.width + 60, lb.y + 140], 3);
  await s.p.keyboard.press("Control+e");
  await panel.locator(".me-preview .callout").first().waitFor();
  await r.snap({ pop: 1 }, 300);
  await r.hold(3);
  await r.scrollEnd(panel.locator(".me-preview .callout"), 8);
  await r.hold(6);
  r.save();
});

// ---------- Activity: what was done, folded and run again ----------
test("activity", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 220 });
  const art = await s.art("colour-yellow_pears", "colour-cowboy", "grey-sphere_on_cube");
  await s.canvas("Moodboard");
  const ids = await s.placeRow(art);
  await s.fit(ids, 0.5, [0.36, 0.55]);
  await s.select([ids[2]!]);
  await s.p.evaluate(() => window.__canvastDebug.runCommand("activity.clear", {}, "ui"));
  const r = new Rec(s, "activity");
  await r.quiet();
  await r.move(760, 760);
  await r.hold(2);
  // a study flipped, then copied three times by a key, for value studies
  await s.p.keyboard.press("Shift+H");
  await r.snap({ pop: 1 }, 200);
  await r.hold(2);
  for (let i = 0; i < 3; i++) { await s.p.keyboard.press("Control+d"); await r.snap({ pop: 1 }, 150); await r.hold(1); }
  // Activity, at the top right: the copies are one row, Duplicate ×3
  const btn = (await s.p.getByTestId("activity-open").boundingBox())!;
  await r.glide([btn.x + btn.width / 2, btn.y + btn.height / 2], 7);
  await s.p.getByTestId("activity-open").click();
  await s.p.getByTestId("activity").locator(".act-row").first().waitFor();
  r.down = true; await r.snap({ pop: 1 }, 300); r.down = false;
  await r.hold(4);
  // its Run again: one more copy, listed on top
  const row = s.p.getByTestId("activity").locator(".act-row").first();
  const rb = (await row.boundingBox())!;
  await r.glide([rb.x + rb.width * 0.5, rb.y + rb.height / 2], 5);
  await row.hover();
  await r.hold(2);
  const again = row.locator("[data-again]");
  const ab = (await again.boundingBox())!;
  await r.glide([ab.x + ab.width / 2, ab.y + ab.height / 2], 3);
  const before = (await s.objects()).length;
  await again.click();
  await expect.poll(async () => (await s.objects()).length).toBe(before + 1);
  r.down = true; await r.snap({ pop: 1 }, 300); r.down = false;
  await r.hold(8);
  r.save();
});

// ---------- 8. the whole project on one canvas, and a study hidden 24 levels down: recorded zooming out from it ----------
test("endless", async ({ scene: s }) => {
  test.setTimeout(900_000);
  await s.fonts();
  const p = s.p;
  const horses = await s.art("grey-sphere_on_cube", "grey-still_life_shapes", "grey-three_pears");
  const dancers = await s.art("pencil-clipboard_sketch", "pencil-reader_with_book", "pencil-scribble_figure");
  const [bird] = await s.art("pencil-pumpkin_reaper");
  const [plants1, plants2] = await s.art("colour-figure_sheet", "colour-heads_sheet");
  await s.canvas("The project");
  const cam0 = await p.evaluate(() => window.__canvastDebug.camera());
  const from = async (dx: number, dy: number): Promise<void> => { await p.evaluate((c) => window.__canvastDebug.setCamera(c), cam0); await s.pan(dx, dy); };
  // four corners round an empty middle: studies of light, figures with gesture lines, a comic page, colour sketches
  await from(-1500, -900);
  const hIds = await s.placeRow(horses);
  await s.fit(hIds, 0.6);
  const hb = (await s.box(hIds))!;
  await s.text(hb.minX, hb.minY - 64, "Light on form: three studies", { size: 40, font: "cormorant garamond semibold", colour: "#efe6d2" });
  await from(1500, -900);
  const dIds = await s.placeRow(dancers);
  await s.fit(dIds, 0.7);
  await s.tool("pen");
  await setPenColour(p, "#ff5a3c");
  for (const id of dIds) {
    const b = (await s.box([id]))!;
    const pts = curve([inside(b, 0.5, 0.1), inside(b, 0.42, 0.35), inside(b, 0.53, 0.6), inside(b, 0.47, 0.93)]);
    await p.mouse.move(...pts[0]!); await p.mouse.down();
    for (const pt of pts.slice(1)) await p.mouse.move(...pt, { steps: 2 });
    await p.mouse.up();
  }
  await s.tool("select");
  await from(-1500, 900);
  await comicPage(s);
  await from(1500, 900);
  const pIds = await s.placeRow([plants1!, plants2!]);
  await s.fit(pIds, 0.6);
  const pb = (await s.box(pIds))!;
  await s.text(pb.minX, pb.maxY + 20, "colour sketches: figures and heads", { size: 26, font: "caveat", colour: "#e8c27a" });
  // the overview, then 24 levels down into its empty middle, where the bird is placed
  await s.fit(undefined, 0.84);
  const overview = await p.evaluate(() => window.__canvastDebug.camera());
  const centre = await p.evaluate(() => window.__canvastDebug.screenToWorld(720, 450));
  const DEEP = 24;
  await p.evaluate(([c, x, y]) => window.__canvastDebug.setCamera({ ...(c as object), cx: x, cy: y } as never), [overview, centre.x, centre.y] as const);
  // a picture every 6 levels, each in the middle of the one above it: the dive passes through them
  const [horse, dancer] = await s.art("grey-three_pears", "pencil-reader_with_book");
  const nested = [plants1!, horse!, dancer!];
  for (const [k, h] of nested.entries()) {
    for (let i = 0; i < 6; i += 3) { await p.evaluate(() => window.__canvastDebug.jump(3)); await s.settle(60); }
    const [n] = await s.place([h]);
    await s.fit([n!], 0.5);
    await s.select([]);
    const c = await p.evaluate(() => window.__canvastDebug.screenToWorld(720, 450));
    await p.evaluate(([x, y]) => window.__canvastDebug.setCamera({ ...window.__canvastDebug.camera(), cx: x, cy: y } as never), [c.x, c.y] as const);
    void k;
  }
  for (let i = 0; i < 6; i += 3) { await p.evaluate(() => window.__canvastDebug.jump(3)); await s.settle(60); }
  const [bId] = await s.place([bird!]);
  await s.fit([bId!], 0.62, [0.5, 0.47]);
  const bb = (await s.box([bId!]))!;
  await s.text(bb.minX, bb.maxY + 18, "a pumpkin-head reaper: 24 levels below the board", { size: 24, font: "caveat", colour: "#e8c27a" });
  await s.select([]);
  // camera on the bird's centre: every zoom step keeps it in the middle
  const r = new Rec(s, "endless");
  await r.quiet();
  await p.mouse.move(1440, 899);
  const depth = async (): Promise<number> => p.evaluate(() => { const c = window.__canvastDebug.camera() as unknown as { zi: string | number; zf: string | number }; return Number(c.zi) + Number(c.zf); });
  const z0 = await depth();
  const zEnd = Number((overview as unknown as { zi: number }).zi) + Number((overview as unknown as { zf: number }).zf) - 3;
  await r.snap({ z: 0 });
  const STEP = 0.2;
  while ((await depth()) > zEnd + 1e-6) {
    await p.evaluate((d) => window.__canvastDebug.jump(-d), Math.min(STEP, (await depth()) - zEnd));
    await r.snap({ z: (await depth()) - z0 }, 40);
  }
  r.save({ deep: z0 - zEnd - 3, overviewAt: -(z0 - zEnd - 3), step: STEP });
});

// ======================= clips added for the 60 s cut =======================

// ---------- crop: the right edge pulled in, live ----------
test("crop", async ({ scene: s }) => {
  await look(s, { theme: "light", hue: 25 });
  const [h] = await s.art("grey-four_heads");
  await s.canvas("Crop");
  const [id] = await s.place([h!]);
  await s.fit([id!], 0.62);
  await s.select([id!]);
  await (await s.control("[data-crop]")).click();
  const b = (await s.box([id!]))!;
  const r = new Rec(s, "crop");
  await r.quiet();
  await r.move(b.maxX + 80, (b.minY + b.maxY) / 2 + 60);
  await r.hold(1);
  await r.drag([b.maxX - 2, (b.minY + b.maxY) / 2], [b.minX + (b.maxX - b.minX) * 0.5, (b.minY + b.maxY) / 2], 14, 1);
  await s.p.keyboard.press("Enter");
  await r.hold(2);
  r.save();
});

// ---------- auto layout: a pile of eight becomes a grid ----------
test("autolayout", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 210 });
  const art = await s.art("grey-sphere_on_cube", "grey-still_life_shapes", "grey-three_pears", "pencil-clipboard_sketch", "pencil-reader_with_book", "pencil-scribble_figure", "colour-yellow_pears", "colour-cowboy");
  await s.canvas("Studies");
  const ids = await s.place(art);
  await s.fit(ids, 0.42);
  await s.select(ids);
  const r = new Rec(s, "autolayout");
  await r.quiet();
  await r.hold(2);
  await s.p.keyboard.press("Shift+A");
  await expect.poll(async () => (await s.objects()).some((o) => o.container)).toBe(true);
  const sheet = (await s.objects()).find((o) => o.container)!.id;
  await s.select([sheet]);
  await r.snap({ key: 1 });
  const field = async (sel: string, v: string): Promise<void> => {
    const f = await r.ctl(sel);
    await f.fill(v);
    await f.press("Enter");
    await r.snap({ key: 1 });
  };
  const flow = async (f: string): Promise<void> => {
    await (await r.ctl(`[data-layout-flow="${f}"]`)).click();
    r.down = true; await r.snap({ pop: 1 }); r.down = false;
    await r.hold(2);
  };
  await flow("grid");
  for (const [sel, v] of [['[data-layout-gap="0"]', "32"], ['[data-layout-gap="1"]', "32"], ['[data-layout-pad="h"]', "40"], ['[data-layout-pad="v"]', "40"]] as const) await field(sel, v);
  await flow("masonry");
  await field("[data-layout-columns]", "4");
  await flow("justified");
  r.ptr = null;
  await s.fit([sheet], 0.7, [0.45, 0.52]);
  await s.select([sheet]);
  await r.hold(2);
  r.save();
});

// ---------- adjustment shapes: a shape with no fill pixelates and blurs what is under it ----------
test("adjust", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 300 });
  const [art] = await s.art("colour-cowboy");
  await s.canvas("Adjust");
  const ids = await s.place([art!]);
  await s.fit(ids, 0.66);
  const b = (await s.p.locator("canvas").first().boundingBox())!;
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  await s.select([]);
  const r = new Rec(s, "adjust");
  await r.quiet();
  await r.hold(1);
  await s.p.keyboard.press("u");
  await s.p.click('[data-shape-kind="ellipse"]');
  await (await s.control('[data-paint="fill"]')).click();
  await s.p.locator('.colour-pop [data-mode="none"]').click();
  await s.p.keyboard.press("Escape");
  await s.p.keyboard.press("Escape"); // (the picker and the chip's options closed before the shape is drawn)
  await r.drag([cx - 260, cy - 170], [cx + 120, cy + 150], 14, 1);
  await s.p.keyboard.press("v");
  const btn = s.p.getByRole("button", { name: /^Adjust the picture/ });
  await r.at('[aria-label^="Adjust the picture"]');
  await btn.click();
  r.down = true; await r.snap({ pop: 1 }); r.down = false;
  await r.at('[data-testid="adjust-backdrop"]');
  await s.p.getByTestId("adjust-backdrop").check();
  await r.snap({ key: 1 });
  for (const [k, v] of [["pixelate", "35"], ["pixelate", "70"], ["exposure", "40"]] as const) {
    const n = s.p.locator(`.adjust-pop [data-adj-num="${k}"]`);
    await r.at(`.adjust-pop [data-adj-num="${k}"]`);
    await n.fill(v);
    await n.blur();
    await r.snap({ key: 1 });
  }
  r.ptr = null;
  await s.p.keyboard.press("Escape");
  await s.select([]);
  await r.hold(2);
  r.save();
});

// ---------- shapes: a value thumbnail blocked in, shape by shape ----------
test("shapes", async ({ scene: s }) => {
  await look(s, { theme: "light", hue: 210, pattern: "dots" });
  await s.canvas("Thumbnail");
  const r = new Rec(s, "shapes");
  await r.quiet();
  await r.hold(1);
  const parts: Array<[string, Pt, Pt, string]> = [["rect", [470, 230], [970, 590], "#d9dde3"], ["ellipse", [790, 300], [860, 370], "#f6f3ec"], ["polygon", [470, 360], [800, 590], "#9aa3ae"], ["polygon", [640, 410], [990, 590], "#5d6672"], ["rect", [470, 520], [970, 590], "#2a3038"]];
  for (const [kind, a, b, fill] of parts) {
    const before = new Set(await s.ids());
    await s.tool("shape");
    await s.p.locator(`[data-shape-kind="${kind}"]`).click();
    await r.drag(a, b, 6, 2);
    const id = (await s.ids()).find((i) => !before.has(i))!;
    await s.paint(id, "fill", fill);
    await r.snap({ pop: 1 });
  }
  r.ptr = null;
  await s.select([]);
  await r.hold(2);
  r.save();
});

// ---------- a mask: an oval drawn over a study, then used as its mask ----------
test("mask", async ({ scene: s }) => {
  await look(s, { theme: "light", hue: 95 });
  const [h] = await s.art("colour-yellow_pears");
  await s.canvas("Pears");
  const [pic] = await s.place([h!]);
  await s.fit([pic!], 0.66);
  const b = (await s.box([pic!]))!;
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, rx = (b.maxX - b.minX) * 0.4, ry = (b.maxY - b.minY) * 0.44;
  const r = new Rec(s, "mask");
  await r.quiet();
  await s.tool("shape");
  await s.p.locator('[data-shape-kind="ellipse"]').click();
  await r.drag([cx - rx, cy - ry], [cx + rx, cy + ry], 8, 2);
  const oval = (await s.ids()).find((i) => i !== pic)!;
  await s.paint(oval, "fill", "#ffffff");
  await s.tool("select");
  const ids = await s.ids();
  await s.select(ids);
  await r.snap();
  await maskWith(s.p, "clipmask");
  await s.select([]);
  r.ptr = null;
  await r.snap({ pop: 1 });
  await r.hold(2);
  r.save();
});

// ---------- a gradient: a sky turned from flat to linear ----------
test("gradient", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 30 });
  await s.canvas("Sky");
  const before = new Set(await s.ids());
  await s.tool("shape");
  await s.p.locator('[data-shape-kind="rect"]').click();
  await s.app.drag({ x: 420, y: 250 }, { x: 900, y: 600 }, 4);
  const id = (await s.ids()).find((i) => !before.has(i))!;
  await s.paint(id, "fill", "#f2a65a");
  await s.select([id]);
  const r = new Rec(s, "gradient");
  await r.quiet();
  const fill = await r.ctl('[data-paint="fill"]');
  await r.snap();
  await fill.click();
  r.down = true; await r.snap(); r.down = false;
  await r.at('.colour-pop [data-mode="linear"]');
  await s.p.locator('.colour-pop [data-mode="linear"]').click();
  r.down = true; await r.snap({ pop: 1 }); r.down = false;
  await r.hold(2);
  r.save();
});

// ---------- the colour picker: a swatch matched to the pears, colour by colour ----------
test("picker", async ({ scene: s }) => {
  await look(s, { theme: "light", hue: 220 });
  const [h] = await s.art("colour-yellow_pears");
  await s.canvas("Matching");
  const [pic] = await s.place([h!]);
  await s.fit([pic!], 0.5, [0.35, 0.5]);
  const b = (await s.box([pic!]))!;
  const before = new Set(await s.ids());
  await s.tool("shape");
  await s.p.locator('[data-shape-kind="rect"]').click();
  await s.app.drag({ x: b.maxX + 30, y: b.minY }, { x: b.maxX + 150, y: b.minY + 120 }, 4);
  const sw = (await s.ids()).find((i) => !before.has(i))!;
  await s.paint(sw, "fill", "#e8e1cf");
  await s.select([sw]);
  await (await s.control('[data-paint="fill"]')).click();
  const r = new Rec(s, "picker");
  await r.quiet();
  await r.hold(1);
  const field = s.p.locator(".colour-pop [data-hex]").filter({ visible: true }).first();
  for (const c of ["efe6cf", "e8cf7a", "d9ab32", "a87a1f", "6b4c1a", "3a2c18"]) {
    await r.at(".colour-pop [data-hex]");
    await field.fill(c);
    await field.press("Enter");
    await r.snap({ key: 1 }, 60);
  }
  await r.hold(2);
  r.save();
});

// ---------- a title in Bangers, typed over a cover ----------
test("title", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 220 });
  await s.fonts();
  const [h] = await s.art("mspaint-beanie_smoker");
  await s.canvas("Cover");
  const [pic] = await s.place([h!]);
  await s.fit([pic!], 0.6, [0.5, 0.58]);
  const b = (await s.box([pic!]))!;
  await s.text(b.minX, b.minY - 46, "a story told in four pictures", { size: 26, font: "cormorant garamond semibold italic", colour: "#e9dfc8" });
  await startText(s, b.minX, b.minY - 140, { size: 72, font: "bangers", colour: "#f4efe6" });
  const r = new Rec(s, "title");
  await r.quiet();
  r.ptr = [b.minX, b.minY - 120];
  await r.hold(1);
  await r.type("FIRST SNOW", 1);
  await endText(s);
  r.ptr = null;
  await r.hold(3);
  r.save();
});

// ---------- the Library's viewer: a study opened, then seen in grey ----------
test("viewer", async ({ scene: s }) => {
  const p = s.p;
  const hashes = await s.library(ART.map((a) => resolve("scripts/showcase/art", a.file)));
  await p.getByTestId("view-assets").click();
  await s.settle(600);
  const sel = `[data-testid="asset-card"][data-hash="${hashes[artFiles("colour-yellow_pears")[0]!]}"]`;
  const r = new Rec(s, "viewer");
  await r.quiet();
  await r.move(1000, 700);
  await r.hold(1);
  await r.at(sel);
  await r.snap();
  await p.locator(sel).dblclick();
  r.down = true; await r.snap({}, 700); r.down = false;
  await r.hold(1);
  await r.at('[data-testid="viewer-grey"]');
  await r.snap();
  await p.getByTestId("viewer-grey").click();
  r.down = true; await r.snap({ pop: 1 }, 700); r.down = false;
  await r.hold(2);
  r.save();
});

// ---------- PDFs and 3D models in the Library ----------
function pdf(pages: Array<{ title: string; text: string[][]; figure: string; colour: string }>): Buffer {
  const esc = (t: string): string => t.replace(/[()\\]/g, (c) => "\\" + c);
  const objs: string[] = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  pages.forEach((pg, i) => {
    let y = 770;
    const lines = [`BT /F2 24 Tf 60 ${y} Td (${esc(pg.title)}) Tj ET`];
    y -= 36;
    for (const para of pg.text) { for (const line of para) lines.push(`BT /F1 12 Tf 60 ${(y -= 17)} Td (${esc(line)}) Tj ET`); y -= 12; }
    lines.push(`${pg.colour} rg 60 ${y - 190} 475 170 re f 0 0 0 rg BT /F1 10 Tf 60 ${y - 208} Td (${esc(`Figure ${i + 1}. ${pg.figure}`)}) Tj ET`);
    const text = lines.join("\n");
    objs[5 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`;
    objs[6 + i * 2] = `<< /Length ${text.length} >>\nstream\n${text}\nendstream`;
  });
  let out = "%PDF-1.4\n";
  const at: number[] = [];
  for (let i = 1; i < objs.length; i++) { at[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${at.slice(1).map((a) => `${String(a).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
const HANDOUT = pdf([
  { title: "Reading values", colour: "0.55 0.55 0.55", figure: "A middle grey: most of a lit object sits close to it.", text: [
    ["Squint at the set-up until the colours drop away. What is left", "is a few big masses of light and dark: paint those first."],
    ["Keep the shadow side in one value. Detail in the dark", "reads as noise from across the room."],
  ] },
  { title: "Warm light, cool shadow", colour: "0.85 0.65 0.18", figure: "A swatch of a pear's lit side, warm and bright.", text: [
    ["Under one warm lamp, the lit side of an object turns warmer", "and the shadow side cooler, with no colour added to either."],
    ["Mixing the shadow, cool the lit colour and darken it a little,", "rather than adding black."],
  ] },
  { title: "Edges", colour: "0.36 0.34 0.30", figure: "A dark ground where a soft edge can disappear.", text: [
    ["Hard edges pull the eye; soft ones let a shape sit back.", "Keep the hardest edge where you want the eye to land."],
    ["Draw the first pass with the Pen in long strokes:", "the big shapes first, then the edges between them."],
  ] },
]);
function vase(n = 72): Buffer {
  const profile: Array<[number, number]> = [[0.0, 0], [0.42, 0], [0.48, 0.08], [0.62, 0.35], [0.66, 0.6], [0.55, 0.9], [0.32, 1.15], [0.24, 1.35], [0.3, 1.5], [0.36, 1.55]];
  const ring = (k: number, j: number): [number, number, number] => { const a = (j / n) * Math.PI * 2; const [rr, z] = profile[k]!; return [rr * Math.cos(a), rr * Math.sin(a), z]; };
  const f: string[] = [];
  const tri = (t: Array<[number, number, number]>): void => {
    const u = t[1]!.map((x, k) => x - t[0]![k]!), v = t[2]!.map((x, k) => x - t[0]![k]!);
    const nn = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const l = Math.hypot(...nn) || 1;
    f.push(`facet normal ${nn.map((x) => (x / l).toFixed(5)).join(" ")}\nouter loop\n${t.map((q) => `vertex ${q.map((x) => x.toFixed(5)).join(" ")}`).join("\n")}\nendloop\nendfacet`);
  };
  for (let k = 0; k < profile.length - 1; k++) for (let j = 0; j < n; j++) { const [a, b, c, d] = [ring(k, j), ring(k, j + 1), ring(k + 1, j + 1), ring(k + 1, j)]; tri([a, b, c]); tri([a, c, d]); }
  return Buffer.from(`solid vase\n${f.join("\n")}\nendsolid vase\n`);
}
async function viewFiles(s: Scene): Promise<void> {
  await s.library([{ name: "notes_on_light_and_value.pdf", mimeType: "application/pdf", buffer: HANDOUT }, { name: "vase_for_light_study.stl", mimeType: "application/octet-stream", buffer: vase() }]);
  await s.p.getByTestId("view-assets").click();
}
test("pdf", async ({ scene: s }) => {
  await viewFiles(s);
  await s.p.locator('[data-testid="asset-card"][title="notes_on_light_and_value.pdf"]').dblclick();
  await s.p.locator('[data-testid="pdf-view"] .pdf-page[data-page="1"][data-drawn]').waitFor();
  await s.settle(800);
  const r = new Rec(s, "pdf");
  await r.quiet();
  await r.move(720, 500);
  await r.hold(2);
  for (let i = 0; i < 14; i++) { await s.p.mouse.wheel(0, 70); await r.snap({}, 60); }
  await r.hold(1);
  r.save();
});
test("model", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 30 });
  await viewFiles(s);
  await s.p.locator('[data-testid="asset-card"][title="vase_for_light_study.stl"]').dblclick();
  await s.p.locator('[data-testid="model-stage"][data-drawn]').waitFor({ timeout: 60_000 });
  await s.settle(600);
  const box = (await s.p.getByTestId("model-stage").boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const r = new Rec(s, "model");
  await r.quiet();
  await r.drag([cx - 160, cy], [cx + 220, cy + 60], 22, 1);
  await r.hold(1);
  await r.at('[data-testid="view-styles"]');
  await s.p.getByTestId("view-styles").click();
  r.down = true; await r.snap({ pop: 1 }); r.down = false;
  await s.p.getByRole("menuitem", { name: /^Etching/ }).click();
  await s.p.locator('[data-testid="model-stage"][data-inked="1"]').waitFor({ timeout: 60_000 });
  r.ptr = null;
  await r.snap({ key: 1 });
  await r.hold(2);
  r.save();
});

// ---------- export: a page of four pictures, the Export dialog ----------
test("export", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 220 });
  const art = await s.art("colour-november_room", "pencil-reader_with_book", "mspaint-beanie_smoker", "pencil-scribble_figure");
  await s.canvas("Page 1");
  const ids = await s.place(art);
  await s.fit(ids, 0.6);
  await s.select(ids);
  await s.p.keyboard.press("Shift+A");
  await expect.poll(async () => (await s.objects()).some((o) => o.container)).toBe(true);
  const pg = (await s.objects()).find((o) => o.container)!.id;
  await s.select([pg]);
  await (await s.control('[data-layout-flow="grid"]')).click();
  const cols = await s.control("[data-layout-columns]");
  await cols.fill("2");
  await cols.press("Enter");
  await s.p.keyboard.press("Escape");
  await s.fit([pg], 0.6);
  await s.select([pg]);
  const r = new Rec(s, "export");
  await r.quiet();
  await r.at('[data-ctx="exportmenu"]');
  await r.hold(1);
  await s.p.locator('[data-ctx="exportmenu"]').click();
  r.down = true; await r.snap(); r.down = false;
  await r.at('.pop-menu [data-id="exportpic"]');
  await r.snap();
  await s.p.locator('.pop-menu [data-id="exportpic"]').click();
  r.down = true; await r.snap({ pop: 1 }, 1000); r.down = false;
  r.ptr = null;
  await r.hold(2);
  r.save();
});

// ---------- privacy: drawings hidden from the Library one by one, then the workspace locked and opened with its password ----------
test("hide", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 300 });
  const hs = await s.art("mspaint", "colour-yellow_pears", "colour-cowboy", "grey-three_pears", "pencil-reader_with_book", "grey-sphere_on_cube");
  const files = artFiles("mspaint", "colour-yellow_pears", "colour-cowboy", "grey-three_pears", "pencil-reader_with_book", "grey-sphere_on_cube");
  await s.p.getByTestId("view-assets").click();
  await s.settle(600);
  const r = new Rec(s, "hide");
  await r.quiet();
  await r.move(1100, 700);
  await r.hold(1);
  for (const f of artFiles("mspaint")) {
    const card = s.p.locator(`[data-testid="asset-card"][data-hash="${hs[files.indexOf(f)]}"]`);
    await r.at(`[data-testid="asset-card"][data-hash="${hs[files.indexOf(f)]}"]`);
    await card.click();
    await r.snap();
    await r.at('[data-testid="asset-hide"]');
    await s.p.getByTestId("asset-hide").click();
    r.down = true; await r.snap({ pop: 1 }, 250); r.down = false;
  }
  await r.hold(2);
  r.save();
});
test("lock", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 70 }); // (the default theme, Stone)
  await s.p.getByTestId("view-settings").click();
  await s.p.getByRole("tab", { name: /Privacy/ }).click();
  await s.p.getByTestId("workspace-pw-set").click();
  for (let i = 0; i < 2; i++) { await s.p.getByTestId("prompt-input").fill("correct horse"); await s.p.getByTestId("prompt-ok").click(); }
  await expect(s.p.locator('[data-pw-card="workspace"] [data-pw-state]')).toContainText("password was set");
  await s.p.reload();
  await s.p.getByTestId("lock-screen").waitFor();
  await s.p.waitForTimeout(500);
  const r = new Rec(s, "lock");
  r.snap = async (extra = {}) => { await s.p.waitForTimeout(40); await s.p.screenshot({ path: `${r.dir}/f${String(r.n++).padStart(4, "0")}.jpg`, type: "jpeg", quality: 90 }); r.frames.push({ ptr: r.ptr, down: r.down, ...extra }); };
  await r.hold(2);
  await s.p.getByTestId("lock-input").click();
  await r.type("correct horse", 1);
  await s.p.keyboard.press("Enter");
  await s.p.getByTestId("lock-screen").waitFor({ state: "hidden" });
  await s.p.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await s.p.addStyleTag({ content: ".hud-dev,.hud-debug{display:none!important}" });
  await s.p.waitForTimeout(600);
  await r.snap({ pop: 1 });
  await r.hold(2);
  r.save();
});

// ---------- make it yours: the same board through the theme colours, dark and light ----------
test("themes", async ({ scene: s }) => {
  await s.fonts();
  const art = await s.art("grey-sphere_on_cube", "grey-still_life_shapes", "grey-three_pears");
  await s.canvas("Light on form");
  const ids = await s.placeRow(art);
  await s.fit(ids, 0.6, [0.5, 0.53]);
  const all = (await s.box(ids))!;
  await s.text(all.minX, all.minY - 64, "Light on form: three studies", { size: 40, font: "cormorant garamond semibold", colour: "#c9b27a" });
  await s.select([ids[1]!]);
  const r = new Rec(s, "themes");
  await r.quiet();
  const set = (k: string, v: unknown): Promise<void> => s.p.evaluate(([a, b]) => window.__canvastDebug.setSetting(a as string, b), [k, v] as const);
  for (let i = 0; i < 24; i++) {
    if (i === 12) await set("ui.theme", "light");
    if (i === 2) await set("ui.vivid", 100); // (Stone, the default, first; then the hues in full colour)
    await set("ui.hue", Math.round((70 + i * 15) % 360));
    await set("ui.pattern", ["grid", "dots", "scale", "grid"][Math.floor(i / 6)]!);
    await r.snap(i % 6 === 0 ? { pop: 1 } : {});
  }
  r.save();
});

// ---------- PhotoCraft, inside: a study opened in it from the canvas, a few strokes over it, saved back into its file ----------
// (recorded at a pixel ratio of 1: at 1.5 PhotoCraft's web build put the strokes 1.5 times as far from its canvas's corner as the pointer)
test.describe(() => {
  test.use({ deviceScaleFactor: 1 });
  test("photocraft", async ({ scene: s }) => {
    test.setTimeout(480_000);
    await look(s, { theme: "dark", hue: 30 });
    const [horse] = await s.art("colour-yellow_pears");
    await s.canvas("Studies");
    const [id] = await s.place([horse!]);
    await s.fit([id!], 0.62);
    await s.select([id!]);
    const r = new Rec(s, "photocraft");
    await r.quiet();
    await r.hold(2);
    // Edit in PhotoCraft on the Actions bar
    await r.at('[data-ctx="photocraft"]');
    await r.hold(3);
    r.down = true; await s.p.locator('[data-ctx="photocraft"]').click(); await r.snap({ pop: 1 }); r.down = false;
    // it starts (a frame every half second while it loads)
    const started = (): Promise<boolean> => s.p.evaluate(() => {
      const d = document.querySelector<HTMLIFrameElement>(".photocraft-frame")?.contentDocument;
      return !!d?.getElementById("photocraft_canvas") && !d.getElementById("photocraft_loading");
    });
    // (its loading screen kept short: a frame every second and a half)
    for (let i = 0; i < 120 && !(await started()); i++) { if (i % 3 === 0) await r.snap({}, 500); else await s.p.waitForTimeout(500); }
    await s.p.waitForTimeout(2500); // (the study opened and drawn in it)
    await r.hold(5);
    // Construction lines over the colour study, as a painter checks a set-up: the left pear's contour, the right pear's mass as one
    // oval, the line of its cast shadow.
    const area = (await s.p.locator(".photocraft-frame").boundingBox())!;
    await s.p.mouse.click(area.x + area.width * 0.5, area.y + area.height - 12); // (its status line: the focus, nothing drawn)
    await s.p.keyboard.press("Control+0"); // (the study fitted to its window)
    await s.p.waitForTimeout(1500);
    await r.hold(3);
    // (where the study is in it, found on screen: its warm colours, left of its panels; the top tenth of the study, a dark wall, is not
    // counted as warm, so the found box starts about 0.09 of the way down)
    const png = (await s.p.screenshot({ clip: area })).toString("base64");
    const found = await s.p.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bm = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const g = new OffscreenCanvas(bm.width, bm.height).getContext("2d")!;
      g.drawImage(bm, 0, 0);
      const { data: d, width: w, height: h } = g.getImageData(0, 0, bm.width, bm.height);
      const warm = (x: number, y: number): boolean => { const i = (y * w + x) * 4; return d[i]! > 90 && d[i]! - d[i + 2]! > 20; };
      const xs = (y: number): number[] => { const o: number[] = []; for (let x = 0; x < w * 0.75; x++) if (warm(x, y)) o.push(x); return o; };
      const row = xs(Math.round(h * 0.55));
      const x0 = row[0]!, x1 = row[row.length - 1]!, mid = Math.round((x0 + x1) / 2);
      const col: number[] = []; for (let y = 0; y < h; y++) if (warm(mid, y)) col.push(y);
      return { x0: x0 / w, x1: x1 / w, y0: col[0]! / h, y1: col[col.length - 1]! / h };
    }, png);
    const L = area.x + found.x0 * area.width, R = area.x + found.x1 * area.width, T = area.y + found.y0 * area.height, B = area.y + found.y1 * area.height;
    const TOP = 0.088;
    const img = (x: number, y: number): Pt => [L + x * (R - L), T + ((y - TOP) / (1 - TOP)) * (B - T)];
    await s.p.keyboard.press("b");
    for (let i = 0; i < 5; i++) await s.p.keyboard.press("[");
    await r.hold(2);
    const sweep = (pts: Pt[]): Pt[] => curve(pts, 10);
    await r.line(sweep([img(0.37, 0.24), img(0.3, 0.32), img(0.18, 0.46), img(0.17, 0.58), img(0.3, 0.66), img(0.45, 0.62), img(0.48, 0.5), img(0.4, 0.34), img(0.37, 0.24)]), 3);
    await r.hold(2);
    const oval: Pt[] = [];
    for (let k = 0; k <= 28; k++) { const a = -Math.PI * 0.9 + (k / 28) * Math.PI * 2.05; oval.push(img(0.68 + 0.17 * Math.cos(a), 0.52 + 0.14 * Math.sin(a))); }
    await r.line(oval, 3);
    await r.hold(2);
    await r.line(sweep([img(0.55, 0.72), img(0.7, 0.71), img(0.83, 0.68), img(0.95, 0.66)]), 3);
    await r.hold(5);
    // Save: into the study's own file, in its own kind (a new version of it in the Library and on the canvas)
    await s.p.keyboard.press("Control+s");
    await r.hold(8);
    await r.at('[data-testid="view-canvas"]');
    await r.hold(2);
    r.down = true; await s.p.getByTestId("view-canvas").click(); await r.snap({ pop: 1 }); r.down = false;
    await s.settle(800);
    await r.hold(10);
    r.save();
  });
});

// ======================= clips added for what came after 1.4.0 =======================

/** A command as the palette or an agent runs it. */
async function cmd(s: Scene, id: string, options: Record<string, unknown> = {}): Promise<string[]> {
  const r = (await s.p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, options] as const)) as { ok: boolean; error?: string; made?: string[] };
  expect(r, `the command ${id}: ${r.error ?? ""}`).toMatchObject({ ok: true });
  await s.settle(200);
  return r.made ?? [];
}
const wave = (x0: number, x1: number, y: number, amp = 16, n = 24): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y + Math.sin((i / n) * Math.PI * 2.2) * amp] as Pt);

// ---------- pens: the same stroke with five of the pens, one under another ----------
test("pens", async ({ scene: s }) => {
  await look(s, { theme: "light", hue: 30, pattern: "dots" });
  await s.fonts();
  await s.canvas("Pens");
  await s.tool("pen");
  await setPenColour(s.p, "#3b3428");
  const kinds: Array<[string, string]> = [["pencil", "Pencil"], ["ink", "Ink pen"], ["brush", "Brush"], ["crayon", "Crayon"], ["watercolour", "Watercolour"]];
  for (const [i, [, name]] of kinds.entries()) await s.text(330, 210 + i * 110, name, { size: 30, font: "caveat", colour: "#3b3428" });
  await s.tool("pen");
  const r = new Rec(s, "pens");
  await r.quiet();
  await r.move(520, 160);
  await r.hold(2);
  for (const [i, [k]] of kinds.entries()) {
    await s.tool("pen");
    await (await s.control(`[data-pen-kind="${k}"]`)).click();
    await s.p.keyboard.press("Escape");
    await r.line(wave(540, 1080, 230 + i * 110), 2);
  }
  r.ptr = null;
  await r.hold(4);
  r.save();
});

// ---------- fills made of drawings: a leaf and a flower, then a sheet of wallpaper repeating them ----------
const LEAF = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 100"><path d="M30 2 C 58 30, 52 78, 30 98 C 8 78, 2 30, 30 2 Z" fill="#4f8a3c"/><path d="M30 10 L 30 92" stroke="#2f5a24" stroke-width="3" fill="none"/></svg>`;
const FLOWER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="#e8a33d"><circle cx="50" cy="22" r="18"/><circle cx="78" cy="50" r="18"/><circle cx="50" cy="78" r="18"/><circle cx="22" cy="50" r="18"/></g><circle cx="50" cy="50" r="14" fill="#7a3b1e"/></svg>`;
test("objfill", async ({ scene: s }) => {
  await look(s, { theme: "light", hue: 95 });
  await s.canvas("Wallpaper");
  const small = async (svg: string, x: number, y: number): Promise<{ ids: string[]; group: string }> => {
    const ids = await s.svg(svg, [720, 450]);
    await s.select(ids);
    await cmd(s, "edit.group");
    await cmd(s, "item.size", { ids, h: 170 });
    await cmd(s, "item.move", { ids, x, y });
    return { ids, group: ((await s.objects()).find((o) => o.id === ids[0]) as unknown as { groups: string[] }).groups[0]! };
  };
  const leaf = await small(LEAF, 230, 220), flower = await small(FLOWER, 200, 470);
  await s.select([]);
  const r = new Rec(s, "objfill");
  await r.quiet();
  await r.hold(3);
  for (const [i, look] of (["wallpaper", "garden"] as const).entries()) {
    if (i) await cmd(s, "edit.delete");
    await cmd(s, "item.create", { kind: "rect", x: 460, y: 170, w: 640, h: 560, stroke: null, fill: { type: "texture", src: { kind: "objects", ids: [leaf.group, flower.group] }, look, background: "#f3ead8", vary: { each: true, order: "apart", rotation: 25, size: 0.2, seed: 4 } } });
    await s.select([]);
    await r.snap({ pop: 1 }, 400);
    await r.hold(5);
    const made = (await s.ids()).filter((x) => !leaf.ids.includes(x) && !flower.ids.includes(x));
    await s.select(made);
  }
  await s.select([]);
  await r.hold(2);
  r.save();
});

// ---------- perspective by hand: a study laid onto a wall going away ----------
test("persp", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 200 });
  await s.canvas("Street");
  await s.svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 520"><path d="M60 20 L 700 150 L 700 400 L 60 510 Z" fill="#7a6a5a" stroke="#3b3028" stroke-width="3"/><path d="M60 510 L 700 400 L 900 420 L 900 520 L 0 520 Z" fill="#4a4038"/></svg>`, [720, 450], true);
  const [h] = await s.art("mspaint-beanie_smoker");
  const [pic] = await s.place([h!]);
  await s.fit([pic!], 0.4, [0.4, 0.47]);
  await s.select([pic!]);
  const r = new Rec(s, "persp");
  await r.quiet();
  await r.hold(2);
  await cmd(s, "item.perspective");
  await r.snap({ pop: 1 }, 400);
  const b = (await s.box([pic!]))!;
  const hgt = b.maxY - b.minY;
  await r.drag([b.maxX, b.minY], [b.maxX, b.minY + hgt * 0.2], 10, 2);
  await r.drag([b.maxX, b.maxY], [b.maxX, b.maxY - hgt * 0.16], 10, 2);
  await r.hold(2);
  await s.p.keyboard.press("Enter");
  await s.select([]);
  r.ptr = null;
  await r.snap({ pop: 1 }, 300);
  await r.hold(4);
  r.save();
});

// ---------- the Notes view: tasks typed in plain words, a kanban card moved to Done, the calendar ----------
const pmd = (name: string, text: string) => ({ name, mimeType: "text/markdown", buffer: Buffer.from(text) });
const dayOf = (offset: number): string => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
function planFiles() {
  const ics = (d: string) => d.replace(/-/g, "");
  const plan = pmd("Picture book plan.md", `---
tags: [picture-book, planning]
---
# Picture book plan

## This week

- [x] Thumbnails of every page ✅ ${dayOf(-1)}
- [ ] Ink page 4 ⏫ 📅 ${dayOf(0)}
- [ ] Letter the cover 📅 ${dayOf(1)}
- [ ] Scan the pencils of pages 5 to 8 📅 ${dayOf(4)}
`);
  const board = pmd("Picture book pages.md", `---

kanban-plugin: board

---

## Sketch

- [ ] Page 9 #thumbnail
- [ ] Page 10

## Pencils

- [ ] Page 6 #snow
- [ ] Page 7

## Ink

- [ ] Page 4 #cover-spread
- [ ] Page 5

## Done

**Complete**
- [x] Page 1
- [x] Page 2
- [x] Page 3
`);
  const cal = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//canvast footage//EN\r\nX-WR-CALNAME:Classes\r\n` +
    ([["life", 0, "180000", "200000", "Life drawing", "RRULE:FREQ=WEEKLY;COUNT=6\r\n"], ["colour", 2, "100000", "120000", "Colour class", ""], ["editor", 6, "090000", "093000", "Pages to the editor", ""], ["print", 9, "140000", "150000", "Proofs at the print shop", ""]] as const)
      .map(([uid, off, st, en, what, rule]) => `BEGIN:VEVENT\r\nUID:${uid}@footage\r\nDTSTAMP:20260101T000000Z\r\nDTSTART:${ics(dayOf(off))}T${st}\r\nDTEND:${ics(dayOf(off))}T${en}\r\nSUMMARY:${what}\r\n${rule}END:VEVENT\r\n`).join("") + "END:VCALENDAR\r\n";
  return [plan, board, { name: "Classes.ics", mimeType: "text/calendar", buffer: Buffer.from(cal) }];
}
async function planner(s: Scene, tab: string): Promise<ReturnType<Scene["p"]["locator"]>> {
  await s.library(planFiles());
  await s.p.getByTestId("view-notes").click();
  await expect(s.p.locator("body")).toHaveAttribute("data-view", "notes");
  const v = s.p.locator("#notes-view");
  await v.locator(`[data-tab="${tab}"]`).click();
  await s.settle(600);
  return v;
}
test("tasks", async ({ scene: s }) => {
  await look(s, { theme: "light", hue: 150 });
  const v = await planner(s, "tasks");
  await expect(v.locator(".pl-task").filter({ hasText: "Ink page 4" })).toHaveCount(1);
  const r = new Rec(s, "tasks");
  await r.quiet();
  await r.move(900, 700);
  await r.hold(2);
  const q = v.locator("[data-quick]");
  await r.at("#notes-view [data-quick]");
  await q.click();
  r.down = true; await r.snap(); r.down = false;
  await r.type("Ink page 5 today 6pm !high every week", 2);
  await r.hold(3);
  await q.press("Enter");
  await expect(v.locator(".pl-task").filter({ hasText: "Ink page 5" })).toHaveCount(1);
  await r.snap({ pop: 1 }, 300);
  r.ptr = null;
  await r.hold(4);
  r.save();
});
test("kanban", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 30 });
  const v = await planner(s, "boards");
  await v.locator("[data-board-pick]").filter({ hasText: "Picture book pages" }).click();
  const card = v.locator(".pl-card").filter({ hasText: "Page 4" });
  await expect(card).toHaveCount(1);
  await s.settle(600);
  const r = new Rec(s, "kanban");
  await r.quiet();
  await r.move(700, 760);
  await r.hold(2);
  const from = (await card.boundingBox())!, to = (await v.locator('[data-cards="3"]').boundingBox())!;
  await r.glide([from.x + 30, from.y + 14], 5);
  await s.p.mouse.down();
  r.down = true; await r.snap();
  for (let i = 1; i <= 10; i++) { const t = i / 10, e = t * t * (3 - 2 * t); await r.move(from.x + 30 + (to.x + to.width / 2 - from.x - 30) * e, from.y + 14 + (to.y + 14 - from.y - 14) * e); await r.snap(); }
  await s.p.mouse.up();
  r.down = false;
  await r.snap({ pop: 1 }, 300);
  r.ptr = null;
  await r.hold(4);
  r.save();
});
test("calendar", async ({ scene: s }) => {
  await look(s, { theme: "dark", hue: 200 });
  const v = await planner(s, "tasks");
  const r = new Rec(s, "calendar");
  await r.quiet();
  await r.move(800, 600);
  await r.hold(2);
  await r.at('#notes-view [data-tab="calendar"]');
  await r.hold(1);
  await v.locator('[data-tab="calendar"]').click();
  await expect(v.locator(".pl-ev").filter({ hasText: "Colour class" }).first()).toBeVisible();
  r.down = true; await r.snap({ pop: 1 }, 400); r.down = false;
  r.ptr = null;
  await r.hold(4);
  r.save();
});
