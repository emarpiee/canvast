import { spacingAudit } from "./spacing-audit";
import { selectableAudit } from "./selectable-audit";
import { SELECTABLE } from "../../src/ui/selectable";
import { expect, test as base } from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildDir } from "./build-dir";
import type { DebugHook } from "../../src/app/debug-hook";
import type { SerializedCamera } from "../../src/core/camera";

/**
 * Acceptance thresholds, fixed before the Phase 0A runs (see
 * docs/testing/phase-0a.md). They must not be loosened to make a run pass.
 */
export const LIMITS = {
  /** Max distance between the zoom pointer and its world point after zoom. */
  anchorDriftPx: 0.01,
  /** Max landmark displacement after a navigation round trip. */
  roundTripPx: 0.01,
  /** Rendering must put visible ink on screen in every region. */
  minInkedSamples: 200,
  /** Render-call p95 on the reference machine (CPU-side recording time). */
  renderP95Ms: 8,
};

/** The build the tests open: the snapshot `npm run test:snap` made (CANVAST_BUILD_DIR), never `dist/` (see build-dir.ts). */
export const APP_URL = pathToFileURL(resolve(buildDir(), "canvast.html")).href + "#debug";

/**
 * Quick vs full suites (docs/testing/README.md). Every test runs in both;
 * only the length of the stress loops differs. The full suite (milestone
 * commits) sets CANVAST_E2E_FULL=1 via playwright.full.config.ts.
 */
export const FULL = process.env["CANVAST_E2E_FULL"] === "1";

/** Repetition count: `full` in the full suite, `quick` otherwise. */
export function reps(full: number, quick: number): number {
  return FULL ? full : quick;
}

type Hook = DebugHook;

declare global {
  interface Window {
    __canvastDebug: Hook;
  }
}

export interface App {
  page: Page;
  camera(): Promise<SerializedCamera>;
  frame(): Promise<void>;
  landmark(id: string): Promise<{ x: number; y: number; sizePx: number }>;
  worldAt(x: number, y: number): Promise<{ x: string; y: string }>;
  screenOf(w: { x: string; y: string }): Promise<{ x: number; y: number }>;
  inked(): Promise<number>;
  wheel(x: number, y: number, deltaY: number, opts?: { ctrl?: boolean }): Promise<void>;
  drag(from: { x: number; y: number }, to: { x: number; y: number }, steps?: number): Promise<void>;
  externalRequests: string[];
  consoleErrors: string[];
}

/**
 * Input helpers must start on the canvas, not on an overlay (toolbar, HUD,
 * dev panel); otherwise a test silently exercises the wrong element.
 */
const checkedPoints = new WeakMap<Page, Set<string>>();
async function assertCanvasAt(page: Page, x: number, y: number): Promise<void> {
  const key = `${x},${y}`;
  let seen = checkedPoints.get(page);
  if (!seen) checkedPoints.set(page, (seen = new Set()));
  if (seen.has(key)) return; // overlays are static during a test
  const id = await page.evaluate(([a, b]) => { const e = document.elementFromPoint(a!, b!); return e?.id === "canvas" ? "canvas" : `${e?.tagName ?? "nothing"}.${e?.className ?? ""} in ${e?.closest("[class]")?.className ?? ""}`; }, [x, y]);
  expect(id, `input at (${x}, ${y}) must land on the canvas, not an overlay`).toBe("canvas");
  seen.add(key);
}

export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export const test = base.extend<{ app: App }>({
  app: async ({ page }, use) => {
    // Every reload waits for the settings' database copy first: a file:// page in Chromium can lose localStorage over a reload (B24),
    // and a choice a test makes just before one must not be lost (the app restores it from that copy). Nothing else is flushed.
    const reload = page.reload.bind(page);
    page.reload = async (o) => {
      await page.evaluate(() => window.__canvastDebug?.localCopies?.()).catch(() => undefined);
      return reload(o);
    };
    const externalRequests: string[] = [];
    const consoleErrors: string[] = [];
    page.on("request", (r) => {
      if (!/^(file|data|blob):/.test(r.url())) externalRequests.push(r.url());
    });
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("pageerror", (e) => consoleErrors.push(String(e) + "\n" + (e.stack ?? "")));
    // (the specs were written for the Properties bar at the top and the Actions bar's names under it; bar-layouts.spec tries the chips by the
    // selection, the app's own place since 0.58.27. Before the app, on the page's first load only: storage is never read or written on a reload,
    // where it could come before the last write of the page that is leaving and keep the old settings (Chromium), and a test's own settings,
    // written before a reload or cleared by Start from scratch, stay as they are. Only what is not set already.)
    await page.addInitScript(() => {
      try {
        if (sessionStorage.getItem("harness.barPlaces")) return;
        sessionStorage.setItem("harness.barPlaces", "1");
        const saved = JSON.parse(localStorage.getItem("canvast.settings") ?? "{}") as Record<string, unknown>;
        const want: Record<string, unknown> = { "ui.barPlaces": 1, "ui.properties": "bar", "ui.groupNames": "bottom", "notes.editorMode": "live", "notes.nameFromTitle": false }; // (notes open in preview at first; the specs write in them: live. A save keeps a note's name: Name from title is notes.spec's)
        if (Object.keys(want).some((k) => !(k in saved))) localStorage.setItem("canvast.settings", JSON.stringify({ ...want, ...saved }));
      } catch { /* (no storage: the app's own places) */ }
    });
    await page.goto(APP_URL);
    // (an app that never starts says why: the page's errors so far)
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined").catch((e: Error) => {
      throw new Error(`${e.message}\nThe page's errors: ${consoleErrors.join("\n") || "none"}`);
    });
    // (a drag in a test goes by the pixels it says: the grid catching it is tested on its own)
    await page.evaluate(() => window.__canvastDebug.setSetting("snap.grid", false));
    // (the text font loads after the start, and when it is ready the whole view is drawn again: on a slow machine that came in the
    // middle of a test. A test starts once it is in)
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.evaluate(() => window.__canvastDebug.nextFrame());

    const app: App = {
      page,
      externalRequests,
      consoleErrors,
      camera: () => page.evaluate(() => window.__canvastDebug.camera()),
      // (and until the view is drawn sharp: after a zoom its picture is drawn over the next frames, and a pixel read before is the soft one's)
      frame: () => page.evaluate(async () => {
        const h = window.__canvastDebug, t0 = performance.now();
        await h.nextFrame();
        while (!h.pictureSettled() && performance.now() - t0 < 2000) await new Promise((r) => requestAnimationFrame(r));
      }),
      landmark: (id) => page.evaluate((i) => window.__canvastDebug.landmarkScreen(i), id),
      worldAt: (x, y) => page.evaluate(([a, b]) => window.__canvastDebug.screenToWorld(a!, b!), [x, y]),
      screenOf: (w) => page.evaluate((p) => window.__canvastDebug.worldToScreen(p.x, p.y), w),
      inked: () => page.evaluate(() => window.__canvastDebug.inkedPixels()),
      wheel: async (x, y, deltaY, opts) => {
        // Trusted input through the browser's own event pipeline.
        await assertCanvasAt(page, x, y);
        await page.mouse.move(x, y);
        if (opts?.ctrl) await page.keyboard.down("Control");
        await page.mouse.wheel(0, deltaY);
        if (opts?.ctrl) await page.keyboard.up("Control");
      },
      drag: async (from, to, steps = 8) => {
        await assertCanvasAt(page, from.x, from.y);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps });
        await page.mouse.up();
      },
    };
    await use(app);
    // Every change of the person's data is a command's (ADR 0205): the app reports one made while no command ran (src/commands/guard.ts).
    const outside = consoleErrors.filter((e) => e.startsWith("An edit outside a command"));
    expect(outside, "every change is made by a command (ADR 0205): run one from the key, button or gesture that made it").toEqual([]);
    // The interface's words are not text to select (ADR 0214): the app reports a selection of them and a press where they could be selected
    // (src/ui/selectable.ts), and what is shown when the test ends is looked at too (selectable-audit.ts). Text fields and editors are not.
    const selected = consoleErrors.filter((e) => e.startsWith("Interface text can be selected"));
    const shownAtEnd = page.isClosed() ? [] : await selectableProblems(page, "when the test ended").catch(() => [] as string[]);
    expect([...selected, ...shownAtEnd], "the interface's words are not text to select (ADR 0214): only text fields and editors are (src/ui/selectable.ts)").toEqual([]);
  },
});

export { expect };

export function assertFiniteCamera(cam: SerializedCamera): void {
  expect(Number.isSafeInteger(cam.zi), `zi ${cam.zi}`).toBe(true);
  expect(cam.zf >= 0 && cam.zf < 1, `zf ${cam.zf}`).toBe(true);
  expect(cam.cx).toMatch(/^-?\d+p-?\d+$/);
  expect(cam.cy).toMatch(/^-?\d+p-?\d+$/);
}

export function percentile(xs: number[], p: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!;
}

/** Write a measurement to metrics/<project>--<name>.json (kept across runs; Playwright wipes test-results/). */
export function recordMetric(info: TestInfo, name: string, value: Record<string, unknown>): void {
  const dir = resolve("metrics");
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, `${info.project.name}--${name}.json`);
  writeFileSync(file, JSON.stringify({ project: info.project.name, test: info.title, ...value }, null, 2));
  info.annotations.push({ type: "metric", description: `${name}: ${JSON.stringify(value)}` });
}

/** The readout starts in its Simple view; a few specs read the technical numbers (the third view of the information button). */
export async function showTechnicalReadout(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: /^Information shown/ });
  for (let i = 0; i < 3 && (await button.getAttribute("data-mode")) !== "technical"; i++) await button.click();
}

/** Open the actions (the "More" button) of a board or canvas in the workspace menu, opening the menu first if it is closed. */
export async function openActions(page: Page, kind: "board" | "canvas", name: string): Promise<void> {
  if (await page.getByTestId("workspace-menu").isHidden()) await page.getByTestId("workspace-nav").click();
  const open = page.getByRole("menu", { name: /^Actions for / });
  if (await open.isVisible()) await page.keyboard.press("Escape"); // a row's menu sits over the next row's button: close it first, as a person would
  const more = page.getByRole("button", { name: `More actions for ${kind} ${name}` }).last(); // the newest board when names repeat, as the plain buttons were
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
}

/** Rename, Export or Delete a board or canvas from its actions. */
export async function rowAction(page: Page, kind: "board" | "canvas", name: string, action: "Rename" | "Export" | "Delete"): Promise<void> {
  await openActions(page, kind, name);
  await page.getByRole("menuitem", { name: `${action} ${kind} ${name}` }).click();
}

type GroupMenu = "alignmenu" | "arrangemenu" | "boolmenu" | "maskmenu" | "pathmenu" | "sheetmenu" | "exportmenu" | "statemenu" | "sizemenu" | "tracemenu";

/** Give the pen a colour through the colour picker of the Properties bar (it has no row of colours any more): type the hex, close the picker. */
/** New shapes have no outline: a test about outlines first gives the next shapes the one they used to get, 2 px of the ink (slider 25). */
/**
 * A control of the Properties bar wherever it stands (ADR 0198): shown (in the bar at the top, or in a chip's form already open), else in the
 * form of its chip, opened (its section's chip, by the selection or at the top). The one way the specs, the shots and the motion clips reach one.
 */
export async function barControl(page: Page, sel: string): Promise<Locator> {
  const shown = page.locator(sel).filter({ visible: true });
  if (await shown.count()) return shown.first();
  // (a section of a few buttons shows them at once, each a part of its chips: the part stands for the control)
  const key = await page.locator(sel).first().getAttribute("data-part-key");
  if (key) {
    const [vchip, part] = key.split("/");
    const shownPart = page.locator(`.props-near:not([hidden]) [data-vchip="${vchip}"][data-part="${part}"], .props-chips:not([hidden]) [data-vchip="${vchip}"][data-part="${part}"]`).filter({ visible: true });
    if (await shownPart.count()) return shownPart.first();
  }
  const section = await page.locator(sel).first().evaluate((el) => (el.closest("[data-section]") as HTMLElement | null)?.dataset["section"] ?? null);
  expect(section, `${sel} belongs to a section of the Properties bar`).not.toBeNull();
  const chip = page.locator(`.props-near:not([hidden]) [data-vchip="${section}"], .props-chips:not([hidden]) [data-vchip="${section}"]`).first();
  if ((await chip.getAttribute("aria-expanded")) !== "true") await chip.click();
  const inForm = page.locator(`.vchip-pop ${sel}`).filter({ visible: true }).first();
  await expect(inForm, `${sel} in the ${section} chip's options`).toBeVisible();
  return inForm;
}

/** Settings for the page's next load, added to what is saved (the bar places the specs use stay as they are): a test's own settings before a reload. */
/** Set settings as the app does (so their database copy is made too: Chromium can lose a page's localStorage over a reload, B24), then flush. */
export const saveSettings = (page: Page, values: Record<string, unknown>): Promise<void> =>
  page.evaluate(async (v) => {
    for (const [k, x] of Object.entries(v)) window.__canvastDebug.setSetting(k, x);
    await window.__canvastDebug.flushStorage();
  }, values);

/** After a reload, until the page has the settings `saveSettings` wrote: the leaving page's write can reach the storage after the new page read
 *  it, and the app takes it a moment later (B24). A test acts only once they are in. */
export async function settingsTaken(page: Page, values: Record<string, unknown>): Promise<void> {
  for (const [k, v] of Object.entries(values)) await expect.poll(() => page.evaluate((key) => window.__canvastDebug.getSetting(key), k), { message: `setting ${k} after the reload` }).toEqual(v);
}

export async function outlineShapes(page: Page): Promise<void> {
  await page.keyboard.press("u");
  await (await barControl(page, "[data-shape-width]")).fill("25");
  if (await page.locator(".vchip-pop").count()) await page.keyboard.press("Escape"); // (the chip's options, closed)
}

export async function setPenColour(page: Page, hex: string): Promise<void> {
  await (await barControl(page, "[data-colour-open]")).click();
  const field = page.locator(".colour-pop [data-hex]");
  await field.fill(hex.replace("#", ""));
  await field.press("Enter");
  await page.keyboard.press("Escape");
  if (await page.locator(".vchip-pop").count()) await page.keyboard.press("Escape"); // (and the chip's options, closed)
}

/**
 * Choose an item (e.g. "align:left") in a grouped-tools menu of the Actions bar. The menu stays open after a choice, so it is opened only when
 * it is not; it is closed again (Escape) unless `keepOpen`, so later input does not land on it.
 */
export async function chooseInMenu(page: Page, button: GroupMenu, id: string, keepOpen = false): Promise<void> {
  const b = page.locator(`[data-ctx="${button}"]`);
  if ((await b.getAttribute("aria-expanded")) !== "true") await b.click({ timeout: 5000 });
  await page.locator(`.pop-menu [data-id="${id}"]`).click();
  if (!keepOpen && (await b.getAttribute("aria-expanded")) === "true") {
    await page.keyboard.press("Escape");
    await expect(page.locator(".pop-menu")).toHaveCount(0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); // (the focus went back to the bar's button, whose name the hint line would show)
  }
}
/**
 * Run a command by id, as the palette, a macro and an outside caller do (ADR 0205), and expect it to run: for a test's setup (going to the
 * Library, opening a panel), where clicking the control is not what the test is about.
 */
export async function command(page: Page, id: string, options: Record<string, unknown> = {}): Promise<void> {
  const r = await page.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, options] as const);
  expect(r, `the command ${id}: ${(r as { error?: string }).error ?? ""}`).toMatchObject({ ok: true });
}
/** Show the saved styles of a kind in the Styles panel: its one list of kinds (the shared menu). */
export async function styleKind(page: Page, kind: string): Promise<void> {
  await page.locator("[data-kind-pick]").click();
  await page.locator(`.pop-menu [data-id="kind:${kind}"]`).click();
  await expect(page.locator("[data-kind-pick]")).toHaveAttribute("aria-label", new RegExp(`^Kind of style: `));
}
export const alignWith = (page: Page, id: string, keepOpen = false): Promise<void> => chooseInMenu(page, "alignmenu", id, keepOpen);
export const arrangeWith = (page: Page, id: string, keepOpen = false): Promise<void> => chooseInMenu(page, "arrangemenu", id, keepOpen);
export const boolWith = (page: Page, id: string): Promise<void> => chooseInMenu(page, "boolmenu", id);
export const maskWith = (page: Page, id: string): Promise<void> => chooseInMenu(page, "maskmenu", id);
export const sheetWith = (page: Page, id: string): Promise<void> => chooseInMenu(page, "sheetmenu", id);
/** Open the Adjust panel for what is selected (its button on the Actions bar), and wait for its controls. */
export async function openAdjust(page: Page): Promise<void> {
  if (!(await page.getByTestId("adjust-panel").isVisible())) await page.getByRole("button", { name: /^Adjust the picture/ }).click();
  await page.getByTestId("adjust-panel").locator(".adjust-pop").waitFor();
}
export const stateWith = (page: Page, id: "stateset" | "stateupdate" | "statereset"): Promise<void> => chooseInMenu(page, "statemenu", id);
export const exportWith = (page: Page, id: string): Promise<void> => chooseInMenu(page, "exportmenu", id);
/** Right-click empty canvas at (x, y) and choose a row of the context menu by its name (what the Properties bar's Show all and Unlock all buttons became). */
export async function contextChoose(page: Page, x: number, y: number, name: string): Promise<void> {
  await page.mouse.click(x, y, { button: "right" });
  await page.getByRole("menuitem", { name }).click();
}
export const pathWith = (page: Page, id: string): Promise<void> => chooseInMenu(page, "pathmenu", id);

/**
 * After a backup is picked for import: a workspace backup asks how to import it (update this workspace, or add new boards); this answers
 * it, "add" by default (what an import did before the choice). Another backup goes straight to its confirmation.
 */
export async function importMode(p: Page, mode: "add" | "update" = "add"): Promise<void> {
  const choose = p.getByTestId("choose-dialog").filter({ hasText: "How to import" });
  await expect(choose.or(p.getByTestId("confirm-dialog")).first()).toBeVisible({ timeout: 30_000 });
  if (!(await choose.isVisible())) return;
  await choose.locator(`input[value="${mode}"]`).check();
  await choose.getByTestId("choose-ok").click();
}

/**
 * Every visible settings row of a panel, checked as one design: its controls end at the row's right edge, sit on one line, and each
 * button, field and select is the standard control height (`--ctl`). Answers what is wrong, by row name (empty when nothing is).
 */
/**
 * Contrast measured on the real thing: every text at 4.5:1 (3:1 when large) and every icon at 3:1 against what is really behind it, overlays
 * and translucent panels included, inside `scope` (a selector). Disabled controls and what lies on a picture are left out. One line a problem.
 */
export async function lowContrast(p: Page, scope: string): Promise<string[]> {
  return p.evaluate((sel) => {
    const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgba = (css: string): number[] => {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = "oklch(0 0 0 / 0)";
      pen.fillStyle = css;
      pen.fillRect(0, 0, 1, 1);
      const d = pen.getImageData(0, 0, 1, 1).data;
      return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
    };
    const over = (top: number[], under: number[]): number[] => [0, 1, 2].map((i) => top[i]! * top[3]! + under[i]! * (1 - top[3]!)).concat(1);
    const lum = (c: number[]): number => {
      const lin = c.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
    };
    const ratio = (a: number[], b: number[]): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    const opacityOf = (el: Element): number => {
      let o = 1;
      for (let at: Element | null = el; at; at = at.parentElement) o *= Number(getComputedStyle(at).opacity);
      return o;
    };
    const pageBg = rgba(getComputedStyle(document.documentElement).getPropertyValue("--theme-bg"));
    /** What is behind a point of this element: everything under it there, from the back up. Null when that is a picture. */
    const behind = (el: Element, x: number, y: number): number[] | null => {
      const stack = document.elementsFromPoint(x, y);
      const from = stack.findIndex((s) => s === el || s.contains(el));
      let back = pageBg;
      for (const s of stack.slice(from < 0 ? 0 : from).reverse()) {
        const cs = getComputedStyle(s);
        if (s.id !== "canvas" && (s instanceof HTMLImageElement || s instanceof HTMLVideoElement || s instanceof HTMLCanvasElement || cs.backgroundImage !== "none")) return null;
        const c = rgba(cs.backgroundColor);
        c[3] = c[3]! * opacityOf(s);
        back = over(c, back);
      }
      return back;
    };
    const out = new Set<string>();
    for (const el of document.querySelectorAll(`${sel} *`)) {
      const icon = el.localName === "svg";
      const words = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
      if ((!icon && !words) || el.closest("svg svg, :disabled, [aria-disabled='true'], [hidden], .thumb-slot, .asset-card")) continue;
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const opacity = opacityOf(el);
      if (!box.width || !box.height || cs.visibility === "hidden" || cs.display === "none" || opacity === 0) continue;
      if (box.right <= 0 || box.bottom <= 0 || box.left >= innerWidth || box.top >= innerHeight) continue;
      const back = behind(el, box.left + box.width / 2, box.top + box.height / 2);
      if (!back) continue;
      const ink = rgba(cs.color);
      ink[3] = ink[3]! * opacity;
      const px = parseFloat(cs.fontSize);
      const need = icon || px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700) ? 3 : 4.5;
      const got = ratio(over(ink, back), back);
      if (got < need - 0.01) out.add(`${icon ? "icon" : "text"} ${got.toFixed(2)} < ${need}: ${el.closest("[class]")?.getAttribute("class")?.slice(0, 40)} in ${el.parentElement?.closest("[class]")?.getAttribute("class")?.slice(0, 40)} ${el.closest("[aria-label], [title]")?.getAttribute("aria-label") ?? el.closest("[title]")?.getAttribute("title")?.slice(0, 30) ?? ""} “${(el.textContent ?? "").trim().slice(0, 24)}”`);
    }
    return [...out];
  }, scope);
}

/**
 * The rules of the floating bars and popovers (ADR 0198, CLAUDE.md "Floating bars and popovers"), checked on what is open now: the value
 * chips by the selection, a chip's popover, the colour picker and any menu. Each problem is one line that says what and where:
 * - inside the window, and never over the selected things (the box menus keep clear of) nor over the chip or bar it came from;
 * - a chip's popover is a form: every control that shows has a visible name on its row, all names in one font and size, its rows apart
 *   by a spacing token, its padding a spacing token, and it is as wide as its rows (no empty room), with nothing cut off sideways;
 * - the colours in the chips are all the same size;
 * - the colour picker is whole (it scrolls only when the window is shorter than it);
 * - every text and icon in them has the contrast of the theme's rules (`lowContrast`).
 */
/**
 * The theme audit of the floating panels open now (ADR 0156, 0198): every control's corners and text size are values of the theme's tokens
 * (so a control with a look of its own, or one that misses the density, shows up), header buttons are `.layer-btn`, a button that opens a
 * list in the strip under the header is the shared chooser (`.pick-current`), and a search field there sits in `.layers-filter`. What a
 * panel shows of a file (the notes editor, a board's pictures) is the file's, not the theme's, and is left out.
 */
export async function themeProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const tokens: string[] = [];
    for (const sheet of [...document.styleSheets]) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      const walk = (list: CSSRuleList): void => {
        for (const r of [...list]) {
          if (r instanceof CSSStyleRule && /:root/.test(r.selectorText)) for (const prop of [...r.style]) if (prop.startsWith("--")) tokens.push(prop);
          if ("cssRules" in r) walk((r as CSSGroupingRule).cssRules);
        }
      };
      walk(rules);
    }
    const probe = document.createElement("div");
    document.body.append(probe);
    const radii = new Set(["0px"]), sizes = new Set<string>();
    for (const t of new Set(tokens)) {
      probe.style.cssText = `border-top-left-radius: var(${t})`;
      const r = getComputedStyle(probe).borderTopLeftRadius;
      if (/^[\d.]+px$/.test(r)) radii.add(r);
      probe.style.cssText = `font: var(${t})`;
      if (probe.style.font) sizes.add(getComputedStyle(probe).fontSize);
      probe.style.cssText = `font-size: var(${t})`;
      const fs = getComputedStyle(probe).fontSize;
      if (/^[\d.]+px$/.test(fs)) sizes.add(fs);
    }
    probe.remove();
    const out: string[] = [];
    const shown = (el: Element): boolean => (el as HTMLElement).getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
    const say = (el: Element): string => `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? `.${el.className.trim().split(/\s+/).join(".")}` : ""}${(el as HTMLElement).getAttribute("aria-label") ? ` "${(el as HTMLElement).getAttribute("aria-label")}"` : ""}`;
    for (const panel of document.querySelectorAll(".layers-panel")) {
      if (!shown(panel)) continue;
      const name = panel.getAttribute("aria-label") ?? (panel as HTMLElement).dataset["testid"] ?? panel.className;
      for (const el of panel.querySelectorAll("button, input, select, textarea")) {
        if (!shown(el) || el.closest(".viewer-note, [data-theme-free]")) continue;
        const cs = getComputedStyle(el);
        for (const c of ["borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius"] as const) {
          const v = cs[c];
          if (!radii.has(v) && !v.endsWith("%")) out.push(`${name}: ${say(el)} has corners of ${v}, not a radius of the theme`);
        }
        // (text it shows: a field's, or a button's words; an icon alone has no text size to keep)
        const words = el.tagName !== "BUTTON" || (el.textContent ?? "").trim().length > 0;
        if (words && !sizes.has(cs.fontSize)) out.push(`${name}: ${say(el)} has text of ${cs.fontSize}, not a size of the theme`);
      }
      // (the title's own chooser, what a Pins window shows, is part of the title, not one of its tools)
      for (const b of panel.querySelectorAll(".panel-head button")) if (shown(b) && !b.classList.contains("layer-btn") && !b.matches("h2 > [aria-haspopup]")) out.push(`${name}: header button ${say(b)} is not the panel's .layer-btn`);
      for (const b of panel.querySelectorAll(".panel-sub button[aria-haspopup]")) if (shown(b) && !b.classList.contains("pick-current")) out.push(`${name}: ${say(b)} opens a list but is not the shared chooser (.pick-current)`);
      for (const i of panel.querySelectorAll('.panel-sub input[type="search"]')) if (shown(i) && !i.closest(".layers-filter")) out.push(`${name}: a search field outside .layers-filter`);
    }
    return [...new Set(out)];
  });
}

/**
 * Every menu, toolbar and popover on show that runs out of the app's window (a rule of every floating thing: CLAUDE.md, Floating bars):
 * the app's menus, a chip's popover and the colour picker, the bars by the selection, the notes editor's tooltips, link popover and lists.
 */
export async function outOfView(p: Page): Promise<string[]> {
  return p.evaluate(() => {
    const sel = ".pop-menu, .vchip-pop, .colour-pop, .props-near, .ctx-wrap, .text-format, .cm-tooltip, .me-link-pop, .me-pop, .note-link-peek, .lib-pick";
    return [...document.querySelectorAll<HTMLElement>(sel)]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden" && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1);
      })
      .map((el) => `${el.className.split(" ")[0]} runs out of the window`);
  });
}

/**
 * Room to breathe (the spacing audit): what is shown has room between, inside and around it, by the Density's own spacing (`--s-2` at least,
 * the dialog's edge `--s-6`). Measured as drawn, so a part with no rule of its own (a field's wrapper with no style) is found too:
 *   between  two fields, a field and its label or a button, or two text buttons, side by side or one above the other, less than --s-2 apart
 *   inside   a field's or a text button's own room between its edge and its words (padding) less than --s-2
 *   around   a dialog's room between its edge and what is in it less than --s-6
 * Not measured: what is drawn on the canvas, a frame, a note's own page, and a group joined on purpose (`.seg`, tabs,
 * `[data-joined]`). Each problem names both parts as a person finds them (testid, name or class) and how far apart they are.
 */
/** The spacing audit (tests/e2e/spacing-audit.ts): room between, inside and around every part shown, by the Density's spacing. */
export function spacingProblems(page: Page, where: string): Promise<string[]> {
  return page.evaluate(spacingAudit, where);
}

/** The parts shown whose words could be selected by mistake (ADR 0214, selectable-audit.ts): none but text fields and editors. */
export function selectableProblems(page: Page, where: string): Promise<string[]> {
  return page.evaluate(selectableAudit, { where, selectable: SELECTABLE });
}

export async function floatingProblems(page: Page): Promise<string[]> {
  const contrast = (await lowContrast(page, ".vchip-pop, .props-near, .props-chips")).map((m) => `contrast: ${m}`);
  return [...contrast, ...(await floatingRules(page))];
}
function floatingRules(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const root = getComputedStyle(document.documentElement);
    const px = (v: string): number => {
      const probe = document.createElement("div");
      probe.style.width = v;
      document.body.appendChild(probe);
      const w = probe.getBoundingClientRect().width;
      probe.remove();
      return w;
    };
    const tokens = new Set(["--s-1", "--s-2", "--s-4", "--s-6", "--s-8", "--s-10", "--s-12", "--s-13", "--s-14", "--s-15", "--gap", "--pad", "--near"].filter((t) => root.getPropertyValue(t).trim()).map((t) => Math.round(px(`var(${t})`) * 10) / 10));
    tokens.add(0);
    const isToken = (v: number): boolean => [...tokens].some((t) => Math.abs(t - v) < 0.6);
    const shown = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
    };
    const name = (el: Element): string => (el.getAttribute("aria-label") ?? el.textContent ?? el.className).trim().slice(0, 40);
    type Box = { left: number; top: number; right: number; bottom: number };
    const overlaps = (a: Box, b: Box): boolean => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    // (a selection that fills more than a third of the window, zoomed in close, leaves no place clear of it: then it may be covered)
    const box = window.__canvastDebug.selectionBox();
    const seen = box ? Math.max(0, Math.min(box.right, innerWidth) - Math.max(box.left, 0)) * Math.max(0, Math.min(box.bottom, innerHeight) - Math.max(box.top, 0)) : 0;
    const sel = box && seen <= (innerWidth * innerHeight) / 3 ? box : null;
    const floating = [...document.querySelectorAll<HTMLElement>(".vchip-pop, .colour-pop, .pop-menu, .props-near")].filter(shown);
    for (const f of floating) {
      const r = f.getBoundingClientRect();
      const what = f.className.split(" ")[0];
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${what}: runs out of the window`);
      if (sel && overlaps(r, sel)) out.push(`${what}: covers the selected things`);
      // (a compositor layer of its own, drawn after the canvases under it: the floating rule at .app-tip in src/styles.css)
      if (!getComputedStyle(f).willChange.includes("opacity")) out.push(`${what}: not a layer of its own (will-change)`);
    }
    const tip = document.querySelector<HTMLElement>("[data-testid=tooltip]");
    if (tip?.matches(":popover-open") && !getComputedStyle(tip).willChange.includes("opacity")) out.push("app-tip: not a layer of its own (will-change)");
    // No floating bar over another (the owner's rule; menus are not bars): they stack past each other (ui/near-selection.ts EDGE_BARS).
    const bars = [...document.querySelectorAll<HTMLElement>(".props-near, .ctx-bar, .media-bar, .text-format, .rail-fly")].filter(shown); // (a tool's kinds beside the rail are an edge bar too)
    bars.forEach((a, i) => { for (const b of bars.slice(i + 1)) if (!a.contains(b) && !b.contains(a) && overlaps(a.getBoundingClientRect(), b.getBoundingClientRect())) out.push(`${a.className.split(" ").at(-1)}: over ${b.className.split(" ").at(-1)}`); });
    /** The rules of a form: a chip's options, or a sub-menu of the bar (`.pop-form`: Outline options, Paragraph and box options...). */
    const formChecks = (form: HTMLElement, pop: HTMLElement, tag: string): void => {
      const say = (m: string): number => out.push(tag + m);
      const cs = getComputedStyle(pop);
      const chip = document.querySelector<HTMLElement>('.vchip[aria-expanded="true"]');
      const gap = parseFloat(getComputedStyle(form).rowGap);
      if (!isToken(gap)) say(`the form's rows are ${gap} px apart, not a spacing token`);
      const controls = [...form.querySelectorAll<HTMLElement>("input:not([type=file]), select, button")].filter(shown).filter((c) => !c.closest("[role=radiogroup], .seg") && !c.matches(".width"));
      const fonts = new Set<string>();
      let widest = 0;
      for (const c of controls) {
        const row = c.closest<HTMLElement>("label, button, [data-row]") ?? c;
        const words = [...row.querySelectorAll<HTMLElement>(".pf-name, .swatch-name, .op-label")].filter(shown);
        const own = [...row.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
        if (!words.length && !own) say(`“${name(c)}” has no name on its row`);
        for (const w of words) fonts.add(`${getComputedStyle(w).fontSize} ${getComputedStyle(w).fontWeight}`);
        if (own) fonts.add(`${getComputedStyle(row).fontSize} ${getComputedStyle(row).fontWeight}`);
        widest = Math.max(widest, row.scrollWidth);
      }
      for (const g of [...form.querySelectorAll<HTMLElement>("[role=radiogroup], .seg")].filter(shown)) {
        if (!g.dataset["name"] && !(g.getAttribute("aria-labelledby") && document.getElementById(g.getAttribute("aria-labelledby")!)?.textContent?.trim())) say(`the choices “${name(g)}” have no name`);
        widest = Math.max(widest, g.scrollWidth);
      }
      if (fonts.size > 1) say(`the names of the form are in ${fonts.size} different fonts or sizes: ${[...fonts].join(", ")}`);
      // The rows (CLAUDE.md "Floating bars and popovers", ADR 0198): values, then choices, then switches, then more, a line between kinds;
      // every control on a row; the values' controls on one right edge; no two rows with one name; no row named like another chip.
      const ORDER: Record<string, number> = { value: 1, choice: 2, switch: 3, more: 4 };
      const rows = [...form.querySelectorAll<HTMLElement>("[data-row]")].filter(shown).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      if (!form.classList.contains("keeps-order")) rows.forEach((r, i) => {
        const prev = rows[i - 1];
        if (!prev) return;
        const [k0, k1] = [ORDER[prev.dataset["row"]!]!, ORDER[r.dataset["row"]!]!];
        if (k1 < k0) say(`the ${r.dataset["row"]} row “${name(r)}” comes after a ${prev.dataset["row"]} row`);
        if (k1 !== k0 && parseFloat(getComputedStyle(r).borderTopWidth) === 0) say(`no line before the ${r.dataset["row"]} rows (at “${name(r)}”)`);
      });
      for (const c of controls) if (!c.closest("[data-row]")) say(`“${name(c)}” is on no row of the form`);
      const rights = rows.filter((r) => r.dataset["row"] === "value" && r.querySelector("input, select")).map((r) => Math.round([...r.querySelectorAll("input, select")].filter(shown).at(-1)!.getBoundingClientRect().right));
      if (rights.length && Math.max(...rights) - Math.min(...rights) > 2) say(`the values' controls do not end on one edge (${[...new Set(rights)].join(", ")})`);
      const rowName = (r: HTMLElement): string => (r.dataset["name"] ?? [...r.querySelectorAll<HTMLElement>(".pf-name, .swatch-name, .op-label")].filter(shown).map((n) => n.textContent!.trim()).join(" ") ?? "").trim() || [...r.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent!.trim()).join(" ").trim();
      const names = rows.map(rowName).filter(Boolean);
      for (const n of new Set(names)) if (names.filter((x) => x === n).length > 1) say(`two rows are called “${n}”`);
      const others = [...document.querySelectorAll<HTMLElement>(".props-row .tb-cap")].map((c) => c.textContent!.trim()).filter((c) => c !== chip?.getAttribute("aria-label"));
      for (const n of names) if (others.includes(n)) say(`a row is called “${n}”, the name of another chip`);
      // (a value is never cut: its words fit in its field, a number's arrows aside)
      const pen = document.createElement("canvas").getContext("2d")!;
      for (const f of [...form.querySelectorAll<HTMLInputElement>("input[type=number], input[type=text]")].filter(shown)) {
        const cs = getComputedStyle(f);
        pen.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        // (from the outer width: browsers count a number's arrows in its inner width differently)
        const room = f.offsetWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth) - (f.type === "number" ? 18 : 0);
        if (pen.measureText(f.value).width > room + 0.5) say(`the value “${f.value}” of “${name(f)}” is cut`);
      }
      const room = pop.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (widest && room - widest > 24) say(`the popover is ${Math.round(room - widest)} px wider than its widest row`);
    };
    const pop = document.querySelector<HTMLElement>(".vchip-pop");
    const chip = document.querySelector<HTMLElement>('.vchip[aria-expanded="true"]');
    if (pop && shown(pop)) {
      if (chip && overlaps(pop.getBoundingClientRect(), chip.getBoundingClientRect())) out.push("the popover covers its own chip");
      const bar = chip?.closest<HTMLElement>(".props-near, .props-chips");
      if (bar && overlaps(pop.getBoundingClientRect(), bar.getBoundingClientRect())) out.push("the popover covers the chips it came from");
      const cs = getComputedStyle(pop);
      for (const side of ["paddingTop", "paddingLeft"] as const) if (!isToken(parseFloat(cs[side]))) out.push(`the popover's ${side} (${cs[side]}) is not a spacing token`);
      if (pop.scrollWidth > pop.clientWidth + 1) out.push("the popover cuts its rows off sideways");
      const form = pop.querySelector<HTMLElement>(".toolbar.is-form .tb-options-row");
      if (form) formChecks(form, pop, "");
    }
    for (const sub of [...document.querySelectorAll<HTMLElement>(".pop-form")].filter(shown)) formChecks(sub, sub, `${sub.getAttribute("aria-label") ?? "a sub-menu"}: `);
    const sizes = new Set([...document.querySelectorAll<HTMLElement>(".props-near .vchip-sw, .props-chips .vchip-sw")].filter(shown).map((s) => `${Math.round(s.getBoundingClientRect().width)}x${Math.round(s.getBoundingClientRect().height)}`));
    if (sizes.size > 1) out.push(`the colours of the chips are of ${sizes.size} sizes: ${[...sizes].join(", ")}`);
    const picker = document.querySelector<HTMLElement>(".colour-pop");
    if (picker && shown(picker) && picker.scrollHeight > picker.clientHeight + 1 && picker.scrollHeight < innerHeight - 16) out.push("the colour picker scrolls though the window is tall enough for it");
    return out;
  });
}

/**
 * The look of every field that shows (ADR 0201: one field style for the whole app): its fill, edge, rounding, font, padding and, for a number,
 * where its value reads. Its height is its place's (a settings row, a bar of --ctl). Left out: what is not typed in (checkboxes, ranges,
 * files), the developer panel, and a search box's own field (inside its framed box, the box is the field; Settings' search keeps room for its icon).
 */
export function fieldLooks(page: Page): Promise<Array<{ label: string; look: string; reads: string | null }>> {
  return page.evaluate(() => {
    const out: Array<{ label: string; look: string; reads: string | null }> = [];
    const sel = 'select, input:not([type]), input[type="text"], input[type="number"], input[type="search"], input[type="url"], input[type="email"], .cp-hex';
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || el.closest("[hidden], .hud-dev, .cs-box, .assets-searchbox, .set-searchbox") || el.matches(".cp-hex input")) continue;
      const c = getComputedStyle(el);
      const look = [c.backgroundColor, `${c.borderTopWidth} ${c.borderTopColor}`, c.borderTopLeftRadius, `${c.fontSize} ${c.fontWeight}`, `pad ${c.paddingLeft}`].join(" | ");
      const label = el.getAttribute("aria-label") || (el as HTMLInputElement).labels?.[0]?.textContent?.trim() || el.className || el.tagName;
      out.push({ label: label.slice(0, 50), look, reads: el.matches('input[type="number"]') ? c.textAlign : null });
    }
    return out;
  });
}

/**
 * Every slider shown under `root` dragged with the mouse, from near its right end to a third of the way along: it must stay the same element
 * (a panel drawn again under the pointer stops the drag, issue #2) and end where it was let go. Returns what failed, by the slider's name.
 */
export async function sliderDragProblems(page: Page, root: ReturnType<Page["locator"]>, most = 12): Promise<string[]> {
  const out: string[] = [];
  const all = root.locator('input[type="range"]');
  const n = Math.min(most, await all.count());
  for (let i = 0; i < n; i++) {
    const r = all.nth(i);
    if (!(await r.isVisible()) || (await r.isDisabled())) continue;
    const box = await r.boundingBox();
    if (!box || box.width < 40) continue;
    const name = await r.evaluate((el) => {
      el.dataset["dragAudit"] = "1";
      return el.getAttribute("aria-label") || el.closest("[data-k]")?.querySelector(".adj-label")?.textContent?.trim() || el.id || "a slider";
    });
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.9, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, y, { steps: 4 });
    await page.mouse.move(box.x + box.width / 3, y, { steps: 4 });
    const kept = await r.evaluate((el) => el.isConnected && el.dataset["dragAudit"] === "1").catch(() => false);
    await page.mouse.up();
    if (!kept) {
      out.push(`${name}: made again while dragged`);
      continue;
    }
    const at = await r.evaluate((el) => {
      const f = el as HTMLInputElement, lo = Number(f.min || 0), hi = Number(f.max || 100);
      return (Number(f.value) - lo) / (hi - lo || 1);
    });
    if (Math.abs(at - 1 / 3) > 0.15) out.push(`${name}: ended at ${Math.round(at * 100)}% of its range, let go at 33%`);
  }
  return out;
}

export function settingsRowProblems(panel: ReturnType<Page["locator"]>): Promise<string[]> {
  return panel.evaluate((root) => {
    const probe = document.createElement("div");
    probe.style.height = "var(--ctl)";
    root.appendChild(probe);
    const ctl = probe.getBoundingClientRect().height;
    probe.remove();
    const out: string[] = [];
    const visible = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
    };
    for (const row of root.querySelectorAll<HTMLElement>(".set-row")) {
      if (!visible(row)) continue;
      const name = row.querySelector(".set-label")?.textContent?.trim() ?? "(a row)";
      const control = row.querySelector<HTMLElement>(":scope > .set-control");
      if (!control) continue;
      if (control.querySelector("input.set-hue")) continue; // (the hue slider takes a line of its own, by design)
      const kids = [...control.children].filter(visible);
      if (!kids.length) continue;
      const box = control.getBoundingClientRect();
      const last = kids.at(-1)!.getBoundingClientRect();
      if (Math.abs(box.right - last.right) > 2) out.push(`${name}: its controls do not end at the right edge (${Math.round(box.right - last.right)} px short)`);
      const mids = kids.map((k) => k.getBoundingClientRect()).map((r) => r.top + r.height / 2);
      if (Math.max(...mids) - Math.min(...mids) > 4) out.push(`${name}: its controls are on more than one line`);
      for (const k of kids) {
        const sized = k.matches("button, select, input[type=text], input[type=password], input:not([type])");
        const h = k.getBoundingClientRect().height;
        if (sized && Math.abs(h - ctl) > 1) out.push(`${name}: “${(k.textContent || k.getAttribute("aria-label") || k.tagName).trim().slice(0, 30)}” is ${Math.round(h)} px high, not ${Math.round(ctl)}`);
      }
    }
    return out;
  });
}
