import { _electron as electron, chromium, expect, test } from "@playwright/test";
import type { ElectronApplication, Page } from "@playwright/test";
import { appendFileSync, cpSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, truncateSync, utimesSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { request as httpsRequest } from "node:https";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { createHash, scryptSync } from "node:crypto";
import { buildDir } from "./build-dir";
import { makeFakeMp4 } from "./mp4";
import { makePng } from "./png";
import { command, importMode, settingsRowProblems } from "./harness";
import { makeLock } from "../../src/assets/hidden-lock";
import { readZip, writeZip } from "../../src/storage/zip";

// The desktop build (ADR 0177): the snapshot's own desktop shell (test-snap builds it into <snapshot>/desktop), on a
// fresh workspace folder, with a hidden window.

/** The app on `workspace`; `device` names the app's own data folder (another one is another device with its own cache). */
async function launch(workspace: string, device = "userdata"): Promise<{ app: ElectronApplication; page: Page; requests: string[] }> {
  const app = await electron.launch({
    args: [join(buildDir(), "desktop"), `--workspace=${workspace}`, `--user-data-dir=${workspace}-${device}`],
    // (an export outside the workspace goes to `<workspace>-exports`, standing for the folder chosen in the system's dialog)
    env: { ...process.env, CANVAST_HIDDEN: "1", CANVAST_HASH: "#debug", CANVAST_EXPORT_DIR: `${workspace}-exports`, CANVAST_NO_OPEN: "1" },
  });
  const page = await app.firstWindow();
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 30_000 });
  await page.evaluate(() => (window.__canvastDebug.setSetting("ui.properties", "bar"), window.__canvastDebug.setSetting("ui.groupNames", "bottom"), window.__canvastDebug.setSetting("notes.editorMode", "live"))); // (as every spec: harness.ts)
  // Every change of the person's data is a command's (ADR 0205), as the harness checks in the browser: what the app wrote outside one
  // while this window ran is read as it closes, and fails the test.
  const close = app.close.bind(app);
  app.close = async () => {
    outsideEdits.push(...(await page.evaluate(() => window.__canvastDebug.editsOutsideCommands()).catch(() => [])));
    return close();
  };
  return { app, page, requests };
}
const outsideEdits: string[] = [];
test.afterEach(() => {
  const found = outsideEdits.splice(0);
  expect(found, "an edit outside a command (ADR 0205)").toEqual([]);
});

/** A hidden item's file: in its encrypted folders, named by its encrypted name (or a random `.bin` one of before, until it is placed). */
const SEALED_FILE = /^\.hidden\/(?:0?[a-z2-7]{26,}\/)*(?:0?[a-z2-7]{26,}|[0-9a-f]{32}\.bin)$/;
/** Temporary folders of these tests (`tempDir`), removed with everything named after them (`<dir>-userdata`, `<dir>-out`…) when the file ends. */
const made: string[] = [];
const tempDir = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
};
test.afterAll(() => {
  for (const dir of made) {
    for (const n of readdirSync(tmpdir())) if (n === basename(dir) || n.startsWith(`${basename(dir)}-`)) rmSync(join(tmpdir(), n), { recursive: true, force: true });
  }
});
/** Where the boards are, inside the app's own folder. */
const B = ".canvast/boards/";
/** The workspace's files without the app's own bookkeeping (its boards included). */
const visible = (root: string): string[] => files(root).filter((f) => !f.startsWith(".canvast/") || f.startsWith(B));
const files = (root: string, dir = root): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(root, join(dir, e.name)) : [relative(root, join(dir, e.name))])).sort();

/** Settings > Storage > Back up workspace, as a person would: Electron hands the download over (to a save dialog; here, to `to`). */
async function exportBackup(app: ElectronApplication, page: Page, to: string, asked?: () => Promise<void>): Promise<Buffer> {
  await app.evaluate(({ BrowserWindow }, to) => {
    const g = globalThis as { saved?: Promise<string> };
    g.saved = new Promise((done) => BrowserWindow.getAllWindows()[0]!.webContents.session.once("will-download", (_e, item) => {
      item.setSavePath(to);
      item.once("done", (_d, state) => done(state));
    }));
  }, to);
  await page.getByTestId("save-status").click();
  await page.getByTestId("set-export-full").click();
  await asked?.(); // (what the export asks first, answered)
  expect(await app.evaluate(() => (globalThis as { saved?: Promise<string> }).saved)).toBe("completed");
  return readFileSync(to);
}

test("a first start, with no workspace to open, shows the app itself with the welcome over it: new, open a folder, quit (no system message box)", async () => {
  const data = tempDir("canvast-welcome-");
  // (a start of its own: no recent workspace, whatever this machine has; its user data, recent list included, under XDG_CONFIG_HOME)
  const app = await electron.launch({ args: [join(buildDir(), "desktop"), `--user-data-dir=${data}`], env: { ...process.env, CANVAST_HIDDEN: "1", XDG_CONFIG_HOME: data } });
  const closed = new Promise<void>((done) => app.process().once("exit", () => done()));
  const page = await app.firstWindow();
  const card = page.getByTestId("welcome");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.getByRole("heading")).toHaveText("Choose a workspace");
  await expect(card.locator(".lock-logo svg")).toHaveCount(1); // (the app's logo)
  await expect(card.locator(".lock-other.is-first button").first(), "Start now first").toHaveAttribute("data-testid", "welcome-start");
  await expect(page.getByTestId("welcome-new")).toBeVisible();
  await expect(page.getByTestId("welcome-open")).toBeVisible();
  // (the app behind it, seen through the dimming: its canvas and its bars, an empty canvas of this window only)
  await expect(page.locator("#canvas")).toBeVisible();
  expect(await card.evaluate((d) => getComputedStyle(d, "::backdrop").backgroundColor), "the app shows through").toMatch(/\/ 0\.\d+\)|, 0\.\d+\)$/);
  // (one column of choices, each as wide as the others)
  const widths = await Promise.all(["welcome-start", "welcome-new", "welcome-open", "welcome-quit"].map(async (t) => Math.round((await page.getByTestId(t).boundingBox())!.width)));
  expect(new Set(widths).size, `the choices are one column (${widths.join(", ")})`).toBe(1);
  await expect(page.getByRole("button", { name: "Settings" })).toBeAttached();
  // (it cannot be closed: Escape leaves it)
  await page.keyboard.press("Escape");
  await expect(card).toBeVisible();
  await page.getByTestId("welcome-quit").click({ noWaitAfter: true }).catch((e: Error) => { if (!/closed/.test(e.message)) throw e; }); // (the app may end before the click returns)
  await closed; // (Quit ends the app: no window of a workspace opens)
});

test("canvast with no window (the canvast tools' commands, run and export): a script's item is made, kept after the app closes and exported to a PNG file; deleting is refused unless allowed (B29)", async () => {
  test.setTimeout(240_000);
  const ws = tempDir("canvast-headless-");
  const tools = "../../scripts/tools/tools-source.mjs"; // (plain JavaScript, no types: imported by its path)
  const { withHeadless } = (await import(tools)) as { withHeadless: (o: Record<string, unknown>, fn: (call: (m: string, p: unknown) => Promise<any>, files: (n: number) => Promise<Array<{ ok: boolean; path: string }>>) => Promise<any>) => Promise<any> };
  const run = (fn: (call: (m: string, p: unknown) => Promise<any>, files: (n: number) => Promise<Array<{ ok: boolean; path: string }>>) => Promise<any>, allow = false, exportDir?: string) => withHeadless({ workspace: ws, app: join(buildDir(), "desktop"), args: [`--user-data-dir=${ws}-userdata`], allow, exportDir }, fn);
  // The commands, as an agent reads them; then an item made by a script.
  expect(JSON.stringify(await run((call) => call("list", { filter: "item.create" })))).toContain("item.create");
  const made = await run((call) => call("run", { id: "item.create", options: { kind: "rect", w: 120, h: 80 } }));
  expect(made.ok, JSON.stringify(made)).toBe(true);
  const id = made.made[0] as string;
  // Kept: the app was closed by the tools as a window is (its last writes saved), and opened again on the workspace.
  const read = await run((call) => call("run", { id: "read.items", options: { all: true } }));
  expect(read.value.items.map((i: { id: string }) => i.id)).toEqual([id]);
  // Exported as the tools' export does: everything selected, Export's Download into the folder named, the file told when written.
  const saved = await run(async (call, files) => {
    const r = await call("batch", { steps: [{ id: "edit.selectAll" }, { id: "export.picture", options: { action: "download", format: "png" } }], stopOnError: true });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    return files(1);
  }, true, `${ws}-out`);
  expect(saved).toHaveLength(1);
  expect(saved[0].ok).toBe(true);
  expect(saved[0].path.startsWith(`${ws}-out`)).toBe(true);
  expect(readFileSync(saved[0].path).subarray(1, 4).toString()).toBe("PNG");
  // A command that asks the person first: refused with no one to ask, done when the tools allow it.
  const refused = await run((call) => call("run", { id: "edit.delete", options: { ids: [id] } }));
  expect(refused.ok).toBe(false);
  expect(refused.error).toMatch(/did not allow/);
  expect((await run((call) => call("run", { id: "edit.delete", options: { ids: [id] } }), true)).ok).toBe(true);
  expect((await run((call) => call("run", { id: "read.items", options: { all: true } }))).value.items).toEqual([]);
});

test("Start now, on the first start: the workspace canvast in Documents is made and opened, with no folder to choose", async () => {
  const home = tempDir("canvast-home-");
  const app = await electron.launch({ args: [join(buildDir(), "desktop"), `--user-data-dir=${join(home, ".data")}`], env: { ...process.env, CANVAST_HIDDEN: "1", HOME: home, XDG_CONFIG_HOME: join(home, ".config") } });
  try {
    const page = await app.firstWindow();
    const docs = await app.evaluate(({ app: a }) => a.getPath("documents")); // (where the system says Documents is)
    await page.getByTestId("welcome-start").click({ timeout: 30_000 });
    // (opened: the app keeps its own files in the folder's .canvast from the moment a workspace opens)
    await expect.poll(() => existsSync(join(docs, "canvast", ".canvast")), { timeout: 30_000 }).toBe(true);
  } finally {
    await app.close().catch(() => {});
  }
});

test("the desktop page is sandboxed: no Node, no path outside the workspace folder, nothing from the network; media plays a part at a time from library/ only", async () => {
  const ws = tempDir("canvast-ws-");
  const outside = tempDir("canvast-out-");
  symlinkSync(outside, join(ws, "link-out")); // a link inside the workspace that leads out of it
  // what the media address may serve (a library file, a byte range of it) and what it must not (a hidden item's sealed file, a link out of library/)
  mkdirSync(join(ws, "library/video"), { recursive: true });
  mkdirSync(join(ws, ".hidden"), { recursive: true });
  writeFileSync(join(ws, "library/video/clip.mp4"), Buffer.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
  writeFileSync(join(ws, ".hidden/sealed"), Buffer.from([9, 9]));
  const elsewhere = tempDir("canvast-else-");
  writeFileSync(join(elsewhere, "secret.mp4"), Buffer.from([7, 7]));
  symlinkSync(join(elsewhere, "secret.mp4"), join(ws, "library/video/out.mp4"));
  const { app, page, requests } = await launch(ws);
  try {
    expect(page.url()).toBe("app://canvast/#debug");
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getTitle())).toMatch(new RegExp(`^${ws.split("/").pop()} — canvast \\d+\\.\\d+\\.\\d+$`));
    expect(await page.evaluate(() => [typeof (globalThis as { require?: unknown }).require, typeof (globalThis as { process?: unknown }).process])).toEqual(["undefined", "undefined"]);
    expect(await page.evaluate(() => window.canvastDesktop!.workspace())).toEqual({ path: ws, name: ws.split("/").pop() });
    const refused = await page.evaluate(async () => {
      const b = window.canvastDesktop!;
      const bytes = new Uint8Array([1, 2, 3]);
      const tries: Array<[string, () => Promise<unknown>]> = [
        ["../escape.txt", () => b.write("../escape.txt", bytes)],
        ["/abs", () => b.write("/tmp/canvast-abs.txt", bytes)],
        ["dots", () => b.write("library/../../escape.txt", bytes)],
        ["link", () => b.write("link-out/escape.txt", bytes)],
        ["read link", () => b.read("link-out/x")],
      ];
      const out: string[] = [];
      for (const [name, f] of tries) await f().then(() => out.push(`${name}: allowed`), () => out.push(`${name}: refused`));
      return out;
    });
    expect(refused).toEqual(["../escape.txt: refused", "/abs: refused", "dots: refused", "link: refused", "read link: refused"]);
    const media = await app.evaluate(async ({ BrowserWindow }, paths) => {
      const ses = BrowserWindow.getAllWindows()[0]!.webContents.session;
      const out: string[] = [];
      for (const p of paths) {
        const r = await ses.fetch(`app://canvast/media/${p}`, { headers: { Range: "bytes=2-4" } });
        out.push(`${p}: ${r.status}${r.status === 206 ? ` ${r.headers.get("content-range")} ${[...new Uint8Array(await r.arrayBuffer())].join(",")}` : ""}`);
      }
      return out;
    }, ["library/video/clip.mp4", ".hidden/sealed", "library/video/out.mp4", "library/..%2F.hidden%2Fsealed", "link-out/x.mp4"]);
    expect(media).toEqual(["library/video/clip.mp4: 206 bytes 2-4/10 2,3,4", ".hidden/sealed: 404", "library/video/out.mp4: 404", "library/..%2F.hidden%2Fsealed: 404", "link-out/x.mp4: 404"]);
    // Many writes of one file at once (hidden.json while hidden files move) all land: each has its own temporary file.
    expect(await page.evaluate(() => Promise.allSettled(Array.from({ length: 40 }, (_, i) => window.canvastDesktop!.write("burst.json", new Uint8Array([i])))).then((r) => r.filter((x) => x.status === "rejected").length))).toBe(0);
    expect(readdirSync(ws).filter((n) => n.startsWith("burst.json"))).toEqual(["burst.json"]);
    expect(readdirSync(outside)).toEqual([]);
    expect(await page.evaluate(() => fetch("https://example.com/").then(() => "fetched", () => "blocked"))).toBe("blocked");
    expect(requests.filter((u) => !/^(app|data|blob):/.test(u))).toEqual([]);
    // the page is kept apart from other origins, so the painting's dab helpers (the other cores) share memory with it: big dabs laid
    // by them are the same, pixel for pixel, as the page alone, a round tip and a picture tip
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
    type P = { open: boolean; dabHelpers: number; brushes: Array<{ id: string }> };
    const painting = (): Promise<P> => page.evaluate(() => window.__canvastDebug.painting() as unknown as P);
    await command(page, "go.painting");
    await command(page, "painting.new", { width: 800, height: 600 }); // (it starts on the start page)
    await expect.poll(async () => (await painting())?.open).toBe(true);
    // (the helpers start with the painting, before any dab: a file opened at once has its first drawing shared too)
    await expect.poll(async () => (await painting()).dabHelpers, { timeout: 15_000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await painting()).brushes.some((b) => b.id === "file:y)_Texture_Hair.kpp"), { timeout: 15_000 }).toBe(true);
    await command(page, "painting.new", { width: 800, height: 600 });
    const curve = Array.from({ length: 12 }, (_, i) => [60 + i * 60, 300 + Math.sin(i) * 120, 1]);
    for (const [brush, size] of [["airbrush", 600], ["file:y)_Texture_Hair.kpp", 500]] as const)
      expect(await page.evaluate(([c, b, s]) => window.__canvastDebug.paintingStrokePieces(c, b, s, true), [curve, brush, size] as const), brush).toBe(0);
    expect((await painting()).dabHelpers).toBeGreaterThan(0);
    // big soft strokes painted fast with the mouse over each other, the helpers laying them, then undone and redone: the picture shown
    // is the layers put together, to the pixel (a person saw squares and lines of an older picture in it)
    test.setTimeout(600_000); // (two views, three steps each, the view read at three zooms)
    await command(page, "painting.new", { width: 1240, height: 1754 });
    await command(page, "painting.brush", { id: "round-soft" });
    await command(page, "painting.size", { px: 270 });
    type S = { strokes: number; pose: { cx: number; cy: number; zoom: number } };
    const st = (): Promise<S> => page.evaluate(() => window.__canvastDebug.painting() as unknown as S);
    const at = async (x: number, y: number): Promise<{ x: number; y: number }> => {
      const s = await st(), r = (await page.locator(".pt-stage").boundingBox())!;
      return { x: r.x + r.width / 2 + (x - s.pose.cx) * s.pose.zoom, y: r.y + r.height / 2 + (y - s.pose.cy) * s.pose.zoom };
    };
    // (what the view shows over a grid of the painting, against the picture: the paper is opaque, so they are the same but for smoothing)
    const offShown = (): Promise<string[]> => page.evaluate(() => {
      const d = window.__canvastDebug, bad: string[] = [];
      for (let y = 30; y < 1754; y += 90)
        for (let x = 30; x < 1240; x += 90) {
          const c = d.paintingPixel(x, y), v = d.paintingShownPixel(x, y);
          if (c && v && [0, 1, 2].some((k) => Math.abs(v[k]! - c[k]!) > 24)) bad.push(`${x},${y} shown ${v.slice(0, 3).join(" ")} picture ${c.slice(0, 3).join(" ")}`);
        }
      return bad.length > 6 ? [...bad.slice(0, 6), `${bad.length} in all`] : bad;
    });
    for (const gl of [false, true]) {
      if (gl) await page.evaluate(() => ((globalThis as { __paintingSoftGl?: boolean }).__paintingSoftGl = true, window.__canvastDebug.setSetting("painting.gpuCanvas", true)));
      else await page.evaluate(() => window.__canvastDebug.setSetting("painting.gpuCanvas", false));
      const view = gl ? "graphics card" : "2D";
      const strokesWas = (await st()).strokes;
      for (const [i, y] of [200, 500, 800, 1100, 1400].entries()) {
        const a = await at(150, y), b = await at(1090, y + (i % 2 ? -250 : 250));
        await page.mouse.move(a.x, a.y);
        await page.mouse.down();
        await page.mouse.move(b.x, b.y, { steps: 30 });
        await page.mouse.up();
      }
      const stale = async (what: string, n: number): Promise<void> => {
        await expect.poll(async () => (await st()).strokes, { timeout: 60_000 }).toBe(strokesWas + n);
        await page.screenshot({ path: test.info().outputPath(`${view}-${what}.png`.replace(/\s+/g, "-")) });
        expect(await page.evaluate(() => window.__canvastDebug.paintingStaleness()), `${view}, ${what}: pixels left of an older picture`).toEqual({ pixels: 0, box: null });
        // (zoomed out, at 100 % and zoomed out again: each from its own copies of the picture)
        for (const z of [37.5, 100, 37.5]) {
          await command(page, "painting.viewZoom", { percent: z });
          expect(await offShown(), `${view}, ${what}, ${z} %: shown unlike the picture`).toEqual([]);
        }
      };
      await stale("strokes", 5);
      await page.locator(".pt-surface").focus();
      await page.keyboard.press("Control+z");
      await stale("undo", 4);
      await page.keyboard.press("Control+Shift+z");
      await stale("redo", 5);
    }
  } finally {
    await app.close();
  }
});

test("library files are readable files under library/: the same bytes once, -2 on a name clash, read back after a restart", async () => {
  const ws = tempDir("canvast-ws-");
  const red = makePng(3, 2, () => [220, 30, 30, 255]);
  const blue = makePng(3, 2, () => [30, 30, 220, 255]);
  let { app, page } = await launch(ws);
  try {
    for (const buffer of [red, red, blue]) {
      const before = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.reduce((n, e) => n + e.instances, 0)));
      await page.getByTestId("import-input").setInputFiles({ name: "Hand Study (Loomis).PNG", mimeType: "image/png", buffer });
      await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.reduce((n, e) => n + e.instances, 0)))).toBe(before + 1);
    }
    // Where each is placed follows the canvas at once: kept between asks, it is read again after a change of a canvas (B85).
    const placed = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.reduce((n, e) => n + e.instances, 0)));
    await command(page, "edit.selectAll");
    await command(page, "edit.delete");
    await expect.poll(placed).toBe(0);
    await command(page, "edit.undo");
    await expect.poll(placed).toBe(3);
    expect(files(ws).filter((f) => f.startsWith("library/"))).toEqual(["library/images/Hand Study (Loomis)-2.PNG", "library/images/Hand Study (Loomis).PNG"]);
    expect(readFileSync(join(ws, "library/images/Hand Study (Loomis).PNG")).equals(red)).toBe(true);
    expect(readFileSync(join(ws, "library/images/Hand Study (Loomis)-2.PNG")).equals(blue)).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.saveStatus()), { timeout: 5000 }).toBe("verified"); // (the placed pictures are saved before closing)
  } finally {
    await app.close();
  }
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.instances, e.present]).sort())), { timeout: 10_000 }).toEqual([[1, true], [2, true]]);
    expect(await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.missing.length))).toBe(0);
    expect(existsSync(join(ws, ".trash"))).toBe(false);
    // Deleted everywhere: its file goes into .trash at once (the way back), even while undo on the canvas could put a picture back.
    const hashOf = (n: number) => page.evaluate((k) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.instances === k)!.hash), n);
    const blueHash = await hashOf(1);
    const redHash = await hashOf(2);
    expect(await page.evaluate((h) => window.__canvastDebug.deleteEverywhere([h]), blueHash)).toBe(1);
    // (where the other is placed is still known: kept through the delete, not gone through again, B85)
    expect(await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => e.instances)))).toEqual([2]);
    await expect.poll(() => files(ws).filter((f) => f.startsWith(".trash/"))).toEqual([".trash/library/images/Hand Study (Loomis)-2.PNG"]);
    expect(await page.evaluate((h) => window.__canvastDebug.deleteEverywhere([h]), redHash)).toBe(1);
    await expect.poll(() => files(ws).filter((f) => f.startsWith("library/") || f.startsWith(".trash/")).sort()).toEqual([".trash/library/images/Hand Study (Loomis)-2.PNG", ".trash/library/images/Hand Study (Loomis).PNG"]);
  } finally {
    await app.close();
  }
});

test("boards are folders of .canvast/boards/ and canvases .cvst files: safe names, -2 on a clash, renames move them, a deleted canvas goes to .trash, closing writes the last change", async () => {
  const ws = tempDir("canvast-ws-");
  let { app, page } = await launch(ws);
  const tree = () => page.evaluate(() => window.__canvastDebug.session().tree!);
  const op = (...a: Parameters<typeof window.__canvastDebug.workspaceOp>) => page.evaluate((a) => window.__canvastDebug.workspaceOp(...a), a);
  try {
    await expect.poll(async () => (await tree()).length).toBe(1);
    let t = await tree();
    await op("renameBoard", t[0]!.id, "Sketches");
    await op("renameCanvas", t[0]!.canvases[0]!.id, "Characters");
    await op("newCanvas", t[0]!.id);
    t = await tree();
    await op("renameCanvas", t[0]!.canvases[1]!.id, "characters");
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(visible(ws)).toEqual([`${B}sketches/characters-2.cvst`, `${B}sketches/characters.cvst`]);
    const wsFile = JSON.parse(readFileSync(join(ws, ".canvast/workspace.json"), "utf8"));
    expect(wsFile.boards.map((b: { name: string; folder: string }) => [b.name, b.folder])).toEqual([["Sketches", `${B}sketches`]]);
    await op("renameBoard", t[0]!.id, "Drawings");
    await op("deleteCanvas", t[0]!.canvases[1]!.id);
    // the last change, not flushed: closing the window writes it
    await page.getByTestId("import-input").setInputFiles({ name: "dot.png", mimeType: "image/png", buffer: makePng(2, 2, () => [0, 0, 0, 255]) });
    // (stored, not only "verified": right after an import the save status can still be the one from before)
    await expect.poll(() => page.evaluate((id) => window.__canvastDebug.storedObjectIds(id).then((ids) => ids.length), t[0]!.canvases[0]!.id)).toBe(1);
  } finally {
    await app.close();
  }
  expect(visible(ws)).toEqual([`${B}drawings/characters.cvst`, `.trash/${B}drawings/characters-2.cvst`, "library/images/dot.png"]);
  const canvas = JSON.parse(readFileSync(join(ws, `${B}drawings/characters.cvst`), "utf8"));
  expect([canvas.format, canvas.objects.length, canvas.objects[0].kind]).toEqual(["canvast-canvas", 1, "image"]);
  // Dated when it went into .trash (a move keeps a file's own date): Empty .trash after counts from then.
  const trashed = join(ws, `.trash/${B}drawings/characters-2.cvst`);
  expect(Date.now() - statSync(trashed).mtimeMs).toBeLessThan(120_000);
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(async () => (await tree()).map((b) => [b.name, b.canvases.map((c) => [c.name, c.objectCount])])).toEqual([["Drawings", [["Characters", 1]]]]);
    // Settings > Storage, "Delete it permanently": the next deleted canvas leaves nothing, in .trash or anywhere.
    await page.evaluate(() => window.__canvastDebug.setSetting("storage.deleteTo", "erase"));
    const b = (await tree())[0]!.id;
    await op("newCanvas", b);
    await op("renameCanvas", (await tree())[0]!.canvases[1]!.id, "Scrap");
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(existsSync(join(ws, `${B}drawings/scrap.cvst`))).toBe(true);
    await op("deleteCanvas", (await tree())[0]!.canvases[1]!.id);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(visible(ws)).toEqual([`${B}drawings/characters.cvst`, `.trash/${B}drawings/characters-2.cvst`, "library/images/dot.png"]);
    // Two canvases of one name, the first deleted: the second takes its file name.
    for (const i of [1, 2]) {
      await op("newCanvas", b);
      await op("renameCanvas", (await tree())[0]!.canvases[i]!.id, "Twin");
    }
    const [, first, second] = (await tree())[0]!.canvases;
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(visible(ws)).toContain(`${B}drawings/twin-2.cvst`);
    await op("deleteCanvas", first!.id);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(visible(ws).filter((f) => f.includes("twin"))).toEqual([`${B}drawings/twin.cvst`]);
    expect(readFileSync(join(ws, `${B}drawings/twin.cvst`), "utf8")).toContain(second!.id);
    expect(JSON.parse(readFileSync(join(ws, ".canvast/workspace.json"), "utf8")).boards[0].canvases[1].file).toBe(`${B}drawings/twin.cvst`);
    await op("deleteCanvas", second!.id);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    // Settings > Storage, "Empty .trash after" 30 days: at the next start, what went there 40 days ago is gone.
    await page.evaluate(() => window.__canvastDebug.setSetting("storage.trashDays", "30"));
  } finally {
    await app.close();
  }
  const fortyDaysAgo = new Date(Date.now() - 40 * 86_400_000);
  utimesSync(trashed, fortyDaysAgo, fortyDaysAgo);
  // A workspace written before the boards moved into .canvast/boards/ (at the top): they are moved in, and open as before.
  renameSync(join(ws, `${B}drawings`), join(ws, "drawings"));
  const wsFile = join(ws, ".canvast/workspace.json");
  writeFileSync(wsFile, readFileSync(wsFile, "utf8").replaceAll(B, ""));
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(async () => (await tree()).map((b) => [b.name, b.canvases.map((c) => [c.name, c.objectCount])])).toEqual([["Drawings", [["Characters", 1]]]]);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(visible(ws).filter((f) => f.endsWith(".cvst") && !f.startsWith(".trash/"))).toEqual([`${B}drawings/characters.cvst`]);
    expect(existsSync(join(ws, "drawings"))).toBe(false);
    await expect.poll(() => existsSync(trashed), { timeout: 10_000 }).toBe(false);
  } finally {
    await app.close();
  }
});

test("the folder is the truth: a new device opens the whole workspace, another device's change is read at start-up, edits on both sides keep both", async () => {
  const ws = tempDir("canvast-ws-");
  // What each canvas holds in the app's storage (the stored objects, not the tree's cached counts).
  const counts = (p: Page) =>
    p.evaluate(async () => {
      const d = window.__canvastDebug;
      const rows = d.session().tree!.flatMap((b) => b.canvases.map((c) => ({ board: b.name, name: c.name, id: c.id })));
      return (await Promise.all(rows.map(async (r) => [r.board, r.name, (await d.storedObjectIds(r.id)).length] as [string, string, number]))).sort();
    });
  let shade = 0;
  // Each picture is a new object (a new id), so a count says whose edits a canvas holds.
  const total = async (p: Page): Promise<number> => (await counts(p)).reduce((n, r) => n + r[2], 0);
  const add = async (p: Page, n: number): Promise<void> => {
    const before = await total(p);
    for (let i = 0; i < n; i++) {
      const v = 10 + 20 * shade++;
      await p.getByTestId("import-input").setInputFiles({ name: `p${v}.png`, mimeType: "image/png", buffer: makePng(2, 2, () => [v, v, v, 255]) });
    }
    await expect.poll(() => total(p)).toBe(before + n); // (stored: a save status alone may still be the one from before)
  };
  const ready = async (p: Page): Promise<void> => void (await expect.poll(async () => (await p.evaluate(() => window.__canvastDebug.session().tree?.length ?? 0))).toBeGreaterThan(0));

  let a = await launch(ws, "device-a");
  await ready(a.page);
  const t = await a.page.evaluate(() => window.__canvastDebug.session().tree!);
  await a.page.evaluate(([b, c]) => window.__canvastDebug.workspaceOp("renameBoard", b, "Sketches").then(() => window.__canvastDebug.workspaceOp("renameCanvas", c, "Characters")), [t[0]!.id, t[0]!.canvases[0]!.id] as [string, string]);
  await add(a.page, 3);
  // Settings: the workspace's go with the folder (in workspace.json), a device's stay on it.
  const setting = (p: Page, k: string) => p.evaluate((key) => window.__canvastDebug.getSetting(key), k);
  await a.page.evaluate(() => (window.__canvastDebug.setSetting("notes.folder", "Journal"), window.__canvastDebug.setSetting("pen.widthPx", 9)));
  await a.page.evaluate(() => window.__canvastDebug.flushStorage());
  const filed = () => (JSON.parse(readFileSync(join(ws, ".canvast/workspace.json"), "utf8")) as { settings?: Record<string, unknown> }).settings?.["notes.folder"];
  await expect.poll(filed, { timeout: 20_000 }).toBe("Journal");
  await a.app.close();

  // A new device (its own empty cache) on the same folder: the whole workspace, as the folder has it.
  let b = await launch(ws, "device-b");
  await ready(b.page);
  await expect.poll(() => counts(b.page)).toEqual([["Sketches", "Characters", 3]]);
  await expect.poll(() => setting(b.page, "notes.folder")).toBe("Journal");
  expect(await setting(b.page, "pen.widthPx")).toBe(3);
  await b.page.evaluate(() => window.__canvastDebug.setSetting("notes.folder", "Diary"));
  await add(b.page, 2);
  await b.page.evaluate(() => window.__canvastDebug.flushStorage());
  await expect.poll(filed, { timeout: 20_000 }).toBe("Diary");
  await b.app.close();

  // The first device reads the other one's change at start-up.
  a = await launch(ws, "device-a");
  await ready(a.page);
  await expect.poll(() => counts(a.page)).toEqual([["Sketches", "Characters", 5]]);
  await expect.poll(() => setting(a.page, "notes.folder")).toBe("Diary");
  expect(await setting(a.page, "pen.widthPx")).toBe(9);
  await add(a.page, 1);
  await a.app.process().kill("SIGKILL"); // its edit is in its cache, not yet in the folder

  b = await launch(ws, "device-b");
  await ready(b.page);
  await add(b.page, 2);
  await b.app.close();

  // Both changed the canvas: the folder's version is kept, and this device's beside it as a conflict copy.
  a = await launch(ws, "device-a");
  await ready(a.page);
  await expect.poll(async () => (await counts(a.page)).map(([bn, cn, n]) => [bn, cn.replace(/\(conflict [^)]*\)/, "(conflict)"), n])).toEqual([
    ["Sketches", "Characters (conflict)", 6],
    ["Sketches", "Characters", 7],
  ]);
  await a.page.evaluate(() => window.__canvastDebug.flushStorage());
  await a.app.close();
  expect(files(ws).filter((f) => f.endsWith(".cvst")).map((f) => f.replace(/conflict_[0-9_-]+/, "conflict"))).toEqual([`${B}sketches/characters-conflict.cvst`, `${B}sketches/characters.cvst`]);

  // Device B adds a canvas and a library item while this device changes the boards and the library too: the sync tool keeps this
  // device's workspace.json and library files, and puts B's beside them (`workspace (1).json`, `items-x (1).json`). At start-up the
  // canvas and the item B added are taken from the copies, which then go to .trash/.
  const lib = (): Map<string, Buffer> => new Map(files(ws).filter((f) => f.startsWith(".canvast/library/") || f === ".canvast/workspace.json").map((f) => [f, readFileSync(join(ws, f))]));
  const kept = lib();
  b = await launch(ws, "device-b");
  await ready(b.page);
  await b.page.evaluate((bid) => window.__canvastDebug.workspaceOp("newCanvas", bid), t[0]!.id);
  const poses = await b.page.evaluate(() => window.__canvastDebug.session().tree![0]!.canvases.find((c) => !c.name.startsWith("Characters"))!.id);
  await b.page.evaluate((c) => window.__canvastDebug.workspaceOp("renameCanvas", c, "Poses"), poses);
  await add(b.page, 1);
  await b.page.evaluate(() => window.__canvastDebug.flushStorage());
  await b.app.close();
  for (const [f, was] of lib()) {
    if (kept.get(f)?.equals(was)) continue;
    renameSync(join(ws, f), join(ws, f.replace(/\.json$/, " (1).json")));
    if (kept.has(f)) writeFileSync(join(ws, f), kept.get(f)!);
  }
  expect(files(ws).filter((f) => f.includes(" (1).json")).length).toBeGreaterThanOrEqual(2); // (workspace.json and a part, at least)
  a = await launch(ws, "device-a");
  await ready(a.page);
  await expect.poll(async () => (await counts(a.page)).map(([bn, cn, n]) => [bn, cn.replace(/\(conflict [^)]*\)/, "(conflict)"), n])).toEqual([
    ["Sketches", "Characters (conflict)", 6],
    ["Sketches", "Characters", 7],
    ["Sketches", "Poses", 1],
  ]);
  await expect.poll(() => a.page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length)), { timeout: 15_000 }).toBe(shade); // (taken from the copy after start-up)
  await a.page.evaluate(() => window.__canvastDebug.flushStorage());
  await a.app.close();
  expect(files(ws).filter((f) => f.startsWith(".canvast/") && f.includes(" (1).json"))).toEqual([]);
  expect(files(ws).filter((f) => f.startsWith(".trash/") && f.endsWith(" (1).json")).length).toBeGreaterThanOrEqual(2);
  expect(JSON.parse(readFileSync(join(ws, ".canvast/workspace.json"), "utf8")).boards[0].canvases.map((c: { name: string }) => c.name)).toContain("Poses");

  // A canvas file that does not read whole (a newer header, the rest cut off: damaged, or still arriving): the workspace still opens,
  // this device's copy of the canvas stays, and the file is not written over.
  const poseFile = join(ws, `${B}sketches/poses.cvst`);
  const cut = readFileSync(poseFile, "utf8").replace(/"revision":(\d+)/, (_m, r) => `"revision":${Number(r) + 5}`).slice(0, 400);
  writeFileSync(poseFile, cut);
  a = await launch(ws, "device-a");
  await ready(a.page);
  await expect.poll(() => counts(a.page).then((c) => c.find((r) => r[1] === "Poses"))).toEqual(["Sketches", "Poses", 1]);
  await a.page.evaluate(() => window.__canvastDebug.flushStorage());
  await a.app.close();
  expect(readFileSync(poseFile, "utf8")).toBe(cut);

  // Last written by a newer canvast on another device: this one says to update (once).
  const wsJson = JSON.parse(readFileSync(join(ws, ".canvast/workspace.json"), "utf8")) as { app?: string };
  expect(wsJson.app).toMatch(/^\d+\.\d+\.\d+$/); // (the version that wrote it)
  writeFileSync(join(ws, ".canvast/workspace.json"), JSON.stringify({ ...wsJson, app: "99.0.0" }));
  a = await launch(ws, "device-a");
  await ready(a.page);
  await expect(a.page.getByTestId("toast")).toContainText("newer than this one", { timeout: 15_000 });
  await a.app.close();

  // The folder deleted and a new, empty one made at the same path: a new workspace, nothing of the old one's cache.
  rmSync(ws, { recursive: true, force: true });
  mkdirSync(ws);
  a = await launch(ws, "device-a");
  await ready(a.page);
  expect(await counts(a.page)).toEqual([[expect.any(String), expect.any(String), 0]]);
  await a.app.close();
});

test("library folders are real folders: filing or renaming an item moves its file, undo moves it back, library.json brings the library to a new device", async () => {
  const ws = tempDir("canvast-ws-");
  const red = makePng(3, 2, () => [220, 30, 30, 255]);
  const blue = makePng(3, 2, () => [30, 30, 220, 255]);
  let { app, page } = await launch(ws);
  const lib = (...a: Parameters<typeof window.__canvastDebug.libraryOp>) => page.evaluate((a) => window.__canvastDebug.libraryOp(...a), a);
  const flush = () => page.evaluate(() => window.__canvastDebug.flushStorage());
  const libraryFiles = () => files(ws).filter((f) => f.startsWith("library/"));
  try {
    for (const [name, buffer] of [["Hand Study.png", red], ["Pose.png", blue]] as const) {
      await page.getByTestId("import-input").setInputFiles({ name, mimeType: "image/png", buffer });
      // (the name its file has on disk: as written)
      await expect.poll(() => page.evaluate((n) => window.__canvastDebug.assetListing().then((l) => l.entries.some((e) => e.name === n)), name)).toBe(true);
    }
    const hashOf = (name: string) => page.evaluate((n) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === n)!.hash), name);
    const [r, b] = [await hashOf("Hand Study.png"), await hashOf("Pose.png")];
    await lib("createFolder", "f1", "Refs: Hands?");
    await lib("createFolder", "f2", "Sub", "f1");
    await flush();
    expect(libraryFiles()).toEqual(["library/images/Hand Study.png", "library/images/Pose.png"]);
    expect(existsSync(join(ws, "library/Refs- Hands-/Sub"))).toBe(true); // (an empty library folder is a folder too)

    // Filed: the file moves into the folder's path; renamed onto the name it left: the other file takes that name.
    await lib("file", r, "f2");
    await lib("rename", b, "Hand Study.png");
    await flush();
    expect(libraryFiles()).toEqual(["library/Refs- Hands-/Sub/Hand Study.png", "library/images/Hand Study.png"]);
    expect(readFileSync(join(ws, "library/Refs- Hands-/Sub/Hand Study.png")).equals(red)).toBe(true);
    expect(readFileSync(join(ws, "library/images/Hand Study.png")).equals(blue)).toBe(true);

    // The library's undo puts both back, and so the files.
    await lib("undo");
    await lib("undo");
    await flush();
    expect(libraryFiles()).toEqual(["library/images/Hand Study.png", "library/images/Pose.png"]);
    expect(readFileSync(join(ws, "library/images/Hand Study.png")).equals(red)).toBe(true);

    // A renamed folder is renamed on disk; the old one, emptied, goes.
    await lib("redo");
    await lib("renameFolder", "f1", "Anatomy");
    await flush();
    expect(libraryFiles()).toEqual(["library/Anatomy/Sub/Hand Study.png", "library/images/Pose.png"]);
    expect(existsSync(join(ws, "library/Refs- Hands-"))).toBe(false);
    expect(await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.every((e) => e.present)))).toBe(true);
    // The library is kept in parts (by the first two hex digits of each hash: 256 at most), with an index naming them (version 3);
    // library.json stays as a copy for older apps.
    const index = JSON.parse(readFileSync(join(ws, ".canvast/library/index.json"), "utf8")) as { version: number; parts: string[]; folders: unknown[] };
    expect(index.folders.length).toBe(2);
    expect([index.version, index.parts.every((k) => /^[0-9a-f]{2}$/.test(k))]).toEqual([3, true]);
    const inParts = index.parts.flatMap((k) => (JSON.parse(readFileSync(join(ws, `.canvast/library/items-${k}.json`), "utf8")) as { items: { name: string }[] }).items.map((i) => i.name));
    expect(inParts.sort()).toEqual(["Hand Study.png", "Pose.png"]);
    const json = readFileSync(join(ws, ".canvast/library.json"), "utf8");
    expect(JSON.parse(json).copyOf).toBe(".canvast/library");
    expect(JSON.parse(json).items.map((i: { name: string; file: string; folderId: string | null }) => [i.name, i.file, i.folderId]).sort()).toEqual([
      ["Hand Study.png", "library/Anatomy/Sub/Hand Study.png", "f2"],
      ["Pose.png", "library/images/Pose.png", null],
    ]);
    // Show in folder (the details, and the item's right-click menu): the system is asked to show that very file in its folder.
    await app.evaluate(({ shell }) => {
      const g = globalThis as unknown as { shown: string[] };
      g.shown = [];
      shell.showItemInFolder = (path: string) => void g.shown.push(path);
    });
    const shown = () => app.evaluate(() => (globalThis as unknown as { shown: string[] }).shown);
    await command(page, "go.library");
    await page.locator('[data-testid="asset-card"][aria-label^="Hand Study.png"]').click();
    await page.getByTestId("asset-show-file").click();
    await expect.poll(shown).toEqual([join(ws, "library/Anatomy/Sub/Hand Study.png")]);
    await page.locator('[data-testid="asset-card"][aria-label^="Pose.png"]').click({ button: "right" });
    await page.getByRole("menuitem", { name: "Show in folder" }).click();
    await expect.poll(shown).toEqual([join(ws, "library/Anatomy/Sub/Hand Study.png"), join(ws, "library/images/Pose.png")]);
  } finally {
    await app.close();
  }
  // Another device (its own empty cache), on a workspace of an earlier version (library.json only): the library as the folder has it,
  // names, folders and files; then the parts are written.
  rmSync(join(ws, ".canvast/library"), { recursive: true });
  const unmarked = JSON.parse(readFileSync(join(ws, ".canvast/library.json"), "utf8")) as { copyOf?: string; items: { name: string }[] };
  delete unmarked.copyOf;
  writeFileSync(join(ws, ".canvast/library.json"), JSON.stringify(unmarked));
  ({ app, page } = await launch(ws, "device-b"));
  try {
    const listing = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => [l.folders.map((f) => f.name).sort(), l.entries.map((e) => [e.name, e.folderIds?.[0] ?? null, e.present]).sort()]));
    await expect.poll(listing, { timeout: 10_000 }).toEqual([
      ["Anatomy", "Sub"],
      [["Hand Study.png", "f2", true], ["Pose.png", null, true]],
    ]);
    await expect.poll(async () => (await page.evaluate(() => window.__canvastDebug.flushStorage()), existsSync(join(ws, ".canvast/library/index.json"))), { timeout: 10_000 }).toBe(true);
    // An older app on a third device renames an item in library.json (it knows no parts), but not its file: the file stays as it is, and
    // the item keeps its file's name (nothing is renamed on disk that was not renamed in the app here).
    const old = JSON.parse(readFileSync(join(ws, ".canvast/library.json"), "utf8")) as { copyOf?: string; items: { name: string }[] };
    delete old.copyOf;
    old.items.find((i) => i.name === "Pose.png")!.name = "Pose (renamed).png";
    writeFileSync(join(ws, ".canvast/library.json"), JSON.stringify(old));
    await expect.poll(listing, { timeout: 10_000 }).toEqual([
      ["Anatomy", "Sub"],
      [["Hand Study.png", "f2", true], ["Pose.png", null, true]],
    ]);
  } finally {
    await app.close();
  }
});

test("a big library (past the size library.json is kept for) writes only what changed: a rename rewrites its item's part, nothing else", async () => {
  const ws = tempDir("canvast-ws-");
  let { app, page } = await launch(ws);
  const parts = () => new Map(files(ws).filter((f) => /^\.canvast\/library\/items-[0-9a-f]{2}\.json$/.test(f)).map((f) => [f, readFileSync(join(ws, f), "utf8")]));
  const listing = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, e.present]).sort()));
  const pics = [1, 2, 3, 4, 5, 6].map((k) => makePng(k, 3, () => [k * 30, 200 - k * 20, 90, 255]));
  try {
    await page.evaluate(() => window.__canvastDebug.libraryTesting({ compatMax: 0 })); // (as if past 10,000 items)
    await page.getByTestId("import-input").setInputFiles(pics.map((buffer, k) => ({ name: `pic_${k}.png`, mimeType: "image/png", buffer })));
    await expect.poll(() => listing().then((l) => l.length)).toBe(6);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(existsSync(join(ws, ".canvast/library.json"))).toBe(false); // (not kept past the limit)
    const before = parts();
    const hash = createHash("sha256").update(pics[2]!).digest("hex");
    await page.evaluate((h) => window.__canvastDebug.libraryOp("rename", h, "renamed_one.png"), hash);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    const after = parts();
    const changed = [...after.keys()].filter((f) => after.get(f) !== before.get(f));
    expect(changed).toEqual([`.canvast/library/items-${hash.slice(0, 2)}.json`]);
    expect(after.get(changed[0]!)).toContain("renamed_one.png");
    expect(existsSync(join(ws, "library/images/renamed_one.png"))).toBe(true);
    // Check library files (command palette): every file read and compared with its item; one damaged, one gone, both named.
    writeFileSync(join(ws, "library/images/pic_0.png"), Buffer.from("not the picture any more"));
    rmSync(join(ws, "library/images/pic_1.png"));
    await page.keyboard.press("Control+Enter");
    await page.locator(".palette-input").fill("check library files");
    await expect(page.locator(".palette-title").first()).toHaveText("Check library files");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("toast")).toContainText("Checked 6 library files: 1 changed or damaged (“pic_0.png”); 1 missing (“pic_1.png”)", { timeout: 15_000 });
    // The quick check looks at sizes only: the same two are found without reading anything.
    await page.keyboard.press("Control+Enter");
    await page.locator(".palette-input").fill("check library files quick");
    await expect(page.locator(".palette-title").first()).toHaveText("Check library files (quick)");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("toast")).toContainText("Quick check of 6 library files: 1 changed or damaged (“pic_0.png”); 1 missing (“pic_1.png”)", { timeout: 15_000 });
    // The file removed while the app runs: under Missing (its count too) and found by is:missing, never in All items any more.
    await command(page, "go.library");
    const shown = () => page.locator('[data-testid="asset-card"] .asset-name').allTextContents().then((n) => n.sort());
    await expect.poll(shown).not.toContain("pic_1.png");
    await expect(page.locator('[data-scope="missing"] .side-n')).toHaveText("1");
    await page.getByTestId("assets-search").fill("is:missing");
    await expect.poll(shown).toEqual(["pic_1.png"]);
    await page.getByTestId("assets-search").fill("");
    await page.locator('[data-scope="missing"]').click();
    await expect.poll(shown).toEqual(["pic_1.png"]);
    await page.locator('[data-scope="all"]').click();
  } finally {
    await app.close();
  }
  // Another device reads the whole library from the parts: the file saved again above is followed (its item is the new version, as an
  // item's file changed outside the app always is), the one removed is missing.
  ({ app, page } = await launch(ws, "device-b"));
  try {
    await expect.poll(listing, { timeout: 15_000 }).toEqual([["pic_0.png", true], ["pic_1.png", false], ...["renamed_one.png", "pic_3.png", "pic_4.png", "pic_5.png"].map((n) => [n, true])].sort());
    // Listed a page at a time (as if past 20,000 items: the library never comes to the page whole): the same cards, missing ones marked,
    // the same search, and an item picked shows its details; a rename shows on its card.
    await page.evaluate(() => window.__canvastDebug.libraryPaging(1));
    await command(page, "go.library");
    await expect(page.getByTestId("assets-count")).toHaveText("5 of 6 items");
    const names = () => page.locator('[data-testid="asset-card"] .asset-name').allTextContents().then((n) => n.sort());
    await expect.poll(names).toEqual(["pic_0.png", "pic_3.png", "pic_4.png", "pic_5.png", "renamed_one.png"]); // (the missing one: under Missing)
    await page.locator('[data-scope="missing"]').click();
    await expect.poll(names).toEqual(["pic_1.png"]);
    await expect(page.locator('[data-testid="asset-card"].is-missing')).toHaveCount(1);
    await page.locator('[data-scope="all"]').click();
    await page.getByTestId("assets-search").fill("renamed");
    await expect(page.getByTestId("assets-count")).toHaveText("1 of 6 items");
    await page.getByTestId("asset-card").first().click();
    await expect(page.getByTestId("asset-inspector")).toContainText("renamed_one.png");
    await page.evaluate((h) => window.__canvastDebug.libraryOp("rename", h, "again.png"), createHash("sha256").update(pics[2]!).digest("hex"));
    await page.getByTestId("assets-search").fill("");
    await expect.poll(names).toEqual(["again.png", "pic_0.png", "pic_3.png", "pic_4.png", "pic_5.png"]);
    // A property: suggested and sorted by where the library is, too.
    const setProp = async (name: string, key: string, value: string): Promise<void> => {
      await page.locator(`[data-testid="asset-card"][data-name="${name}"]`).click();
      await page.getByTestId("asset-field-add").click();
      await page.locator(".field-key").last().fill(key);
      await page.locator(".field-value").last().fill(value);
      await page.locator(".field-value").last().blur();
      await expect(page.locator(".field-value").last()).toHaveValue(value);
    };
    await setProp("pic_3.png", "rank", "10");
    await setProp("pic_4.png", "rank", "9");
    await page.locator('[data-testid="asset-card"][data-name="pic_5.png"]').click();
    await page.getByTestId("asset-field-add").click();
    await page.locator(".field-key").last().fill("rank");
    await page.locator(".field-value").last().focus();
    await expect.poll(() => page.getByTestId("field-value-suggest").locator("option").evaluateAll((l) => l.map((o) => (o as HTMLOptionElement).value).sort())).toEqual(["10", "9"]);
    await page.getByTestId("assets-sort").selectOption("prop:rank");
    await expect.poll(() => page.locator('[data-testid="asset-card"] .asset-name').allTextContents().then((n) => n.slice(0, 2))).toEqual(["pic_4.png", "pic_3.png"]);
    // A list's items stay whole: in the library's files, and read again.
    await page.locator('[data-testid="asset-card"][data-name="pic_3.png"]').click();
    await page.getByTestId("asset-field-add").click();
    await page.locator(".field-key").last().fill("aliases");
    await page.locator(".field-key").last().blur();
    await page.getByLabel("Add an item to aliases").fill("Smith, John");
    await page.keyboard.press("Enter");
    await expect.poll(() => readdirSync(join(ws, ".canvast", "library")).some((f) => readFileSync(join(ws, ".canvast", "library", f), "utf8").includes('"items":["Smith, John"]')), { timeout: 15000 }).toBe(true);
    await page.reload();
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
    await command(page, "go.library");
    await page.locator('[data-testid="asset-card"][data-name="pic_3.png"]').click();
    await expect(page.locator(".field-item")).toHaveText(["Smith, John×"]);
  } finally {
    await app.close();
  }
});

/** A note long enough that the hidden items' index is past the 4 KiB a key file was once read up to (it was then skipped). */
const LONG_NOTE = "From the life class. ".repeat(300).trim();
/** A few dozen small pictures, each its own content. */
const MANY = Array.from({ length: 24 }, (_, k) => makePng(3, 2, () => [k * 9, 255 - k * 7, 100, 255]));
const MANY_HASHES = MANY.map((b) => createHash("sha256").update(b).digest("hex"));
/** A name whose encrypted form is near the 255 bytes a file name may have: a temporary name made from it went past them (ENAMETOOLONG). */
const LONG_NAME = `${"Secret Plan of the long study ".repeat(4).trim()}.png`;

test("away and back on the desktop: a backup updates another workspace folder and comes home: one set of boards, the changes made there, home's own change kept beside", async () => {
  const pic = makePng(4, 3, () => [20, 120, 220, 255]);
  const hash = createHash("sha256").update(pic).digest("hex");
  const shape = (page: Page) => page.evaluate(() => window.__canvastDebug.session().tree!.map((b) => [b.name, b.canvases.map((c) => c.name)]));
  const note = (page: Page) => page.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === h)?.note ?? null), hash);
  const importAs = async (app: ElectronApplication, page: Page, buffer: Buffer): Promise<void> => {
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles({ name: "backup.canvast", mimeType: "application/zip", buffer });
    await importMode(page, "update");
    await Promise.all([page.waitForEvent("load", { timeout: 30_000 }), page.getByTestId("confirm-ok").click()]);
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 30_000 });
    await expect(page.getByTestId("toast")).toContainText(/Imported/);
  };
  const homeWs = tempDir("cv-home-");
  let { app, page } = await launch(homeWs);
  let homeBackup: Buffer;
  try {
    await page.getByTestId("import-input").setInputFiles({ name: "Ref.png", mimeType: "image/png", buffer: pic });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
    await page.evaluate((h) => window.__canvastDebug.libraryOp("note", h, "at home"), hash);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    homeBackup = await exportBackup(app, page, `${homeWs}-home.canvast`);
  } finally {
    await app.close();
  }
  const awayWs = tempDir("cv-away-");
  ({ app, page } = await launch(awayWs, "away-userdata"));
  let awayBackup: Buffer;
  try {
    await importAs(app, page, homeBackup);
    const id = await page.evaluate(() => window.__canvastDebug.session().tree![0]!.canvases[0]!.id);
    await page.evaluate((c) => window.__canvastDebug.workspaceOp("renameCanvas", c, "Studies"), id);
    await page.evaluate((h) => window.__canvastDebug.libraryOp("note", h, "changed away"), hash);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    awayBackup = await exportBackup(app, page, `${awayWs}-away.canvast`);
  } finally {
    await app.close();
  }
  ({ app, page } = await launch(homeWs));
  try {
    // Home, meanwhile: its canvas changed since its backup.
    await page.getByTestId("import-input").setInputFiles({ name: "Other.png", mimeType: "image/png", buffer: makePng(2, 2, () => [200, 200, 20, 255]) });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length)).toBe(2);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await importAs(app, page, awayBackup);
    await expect.poll(() => shape(page).then((t) => t.length)).toBe(1);
    expect((await shape(page))[0]![1]).toEqual(expect.arrayContaining(["Studies", expect.stringMatching(/\(conflict /)]));
    await expect.poll(() => note(page)).toBe("changed away");
  } finally {
    await app.close();
  }
});

test("hidden items, browser to desktop: a browser backup's hidden item (readable, marked hidden) comes in hidden, with its note and the date it came", async () => {
  const pic = makePng(5, 3, () => [200, 60, 120, 255]);
  const hash = createHash("sha256").update(pic).digest("hex");
  const at = 1_700_000_000_000;
  // A backup as the browser makes one: the item's file readable in it, with what the library says of it (hidden, its note and date).
  const src = tempDir("cv-browser-");
  let { app, page } = await launch(src, "userdata"); // (Keep file names: the item keeps its name as given, its file's)
  let made: Buffer;
  try {
    await command(page, "go.library");
    await page.getByTestId("assets-import-input").setInputFiles({ name: LONG_NAME, mimeType: "image/png", buffer: pic });
    // (many more, as a real backup has: all encrypted in the import, none left for after the start, each with the date it came)
    await page.getByTestId("assets-import-input").setInputFiles(MANY.map((b, k) => ({ name: `many ${k}.png`, mimeType: "image/png", buffer: b })));
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(1 + MANY.length);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await page.getByTestId("view-canvas").click();
    const plain = await exportBackup(app, page, `${src}-plain.canvast`);
    const z = await readZip(new Blob([new Uint8Array(plain)]));
    const man = JSON.parse(await z.get("manifest.json")!.data.text()) as { assets: Array<Record<string, unknown>> };
    Object.assign(man.assets.find((a) => a["hash"] === hash)!, { hidden: true, note: LONG_NOTE, importedAt: at });
    for (const [k, h] of MANY_HASHES.entries()) Object.assign(man.assets.find((a) => a["hash"] === h)!, { hidden: true, importedAt: at - (k + 1) * 60_000 });
    made = Buffer.from(await (await writeZip([...z.values()].map((e) => ({ name: e.name, data: e.name === "manifest.json" ? new Blob([JSON.stringify(man)]) : e.data })))).arrayBuffer());
  } finally {
    await app.close();
  }
  const ws = tempDir("cv-from-browser-");
  ({ app, page } = await launch(ws));
  try {
    expect((await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"))).ok).toBe(true);
    await page.evaluate(() => window.__canvastDebug.setSetting("library.hiddenNamesOff", true)); // (blanked while locked: they must come back)
    await page.evaluate(() => window.__canvastDebug.hiddenOp("lock"));
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles({ name: "browser.canvast", mimeType: "application/zip", buffer: made });
    await importMode(page);
    await page.getByTestId("confirm-ok").click();
    // Readable in the backup, locked here: its password is asked, and it is encrypted in the import, before the app starts again.
    await page.getByTestId("prompt-input").fill("pw");
    await Promise.all([page.waitForEvent("load", { timeout: 60_000 }), page.getByTestId("prompt-ok").click()]);
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 30_000 });
    expect(files(ws).filter((f) => f.startsWith(".hidden/") && !f.startsWith(".hidden/thumbnails/") && !f.endsWith(".name") && !f.endsWith("/"))).toHaveLength(1 + MANY.length);
    expect(files(ws).filter((f) => f.startsWith("library/") && f.endsWith(".png"))).toEqual([]);
    expect((await page.evaluate(() => window.__canvastDebug.hiddenOp("check", "pw"))).ok).toBe(true);
    await expect.poll(() => page.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.hash === h).map((e) => [!!e.hidden, e.note ?? "", e.importedAt])), hash), { timeout: 15_000 }).toEqual([[true, LONG_NOTE, at]]);
    expect(await page.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === h)?.name), hash)).toBe(LONG_NAME);
  } finally {
    await app.close();
  }
  // Started again (locked: its details blanked here), then opened: all of them back from the sealed index.
  ({ app, page } = await launch(ws));
  try {
    expect((await page.evaluate(() => window.__canvastDebug.hiddenOp("check", "pw"))).ok).toBe(true);
    await expect.poll(() => page.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.hash === h).map((e) => [e.name, !!e.hidden, e.note ?? "", e.importedAt])), hash), { timeout: 15_000 }).toEqual([[LONG_NAME, true, LONG_NOTE, at]]);
    const dates = await page.evaluate((hs) => window.__canvastDebug.assetListing().then((l) => hs.map((h) => l.entries.find((e) => e.hash === h)?.importedAt)), MANY_HASHES);
    expect(dates).toEqual(MANY_HASHES.map((_, k) => at - (k + 1) * 60_000));
  } finally {
    await app.close();
  }
  // Into an empty workspace, with no Hidden password yet: one is set in the import (typed twice), and they are encrypted then, not when the
  // hidden list is first opened.
  const empty = tempDir("cv-empty-");
  ({ app, page } = await launch(empty));
  try {
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles({ name: "browser.canvast", mimeType: "application/zip", buffer: made });
    await importMode(page);
    await page.getByTestId("confirm-ok").click();
    await page.getByTestId("prompt-input").fill("new pw");
    await page.getByTestId("prompt-ok").click();
    await page.getByTestId("prompt-input").fill("new pw");
    await Promise.all([page.waitForEvent("load", { timeout: 60_000 }), page.getByTestId("prompt-ok").click()]);
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 30_000 });
    expect(files(empty).filter((f) => f.startsWith(".hidden/") && !f.startsWith(".hidden/thumbnails/") && !f.endsWith(".name"))).toHaveLength(1 + MANY.length);
    expect((await page.evaluate(() => window.__canvastDebug.hiddenOp("check", "new pw"))).ok).toBe(true);
  } finally {
    await app.close();
  }
  // A backup that brings its Hidden password (the owner's): asked once and checked against it, it becomes this workspace's, and they are
  // encrypted with it in the import; the hidden list then opens with it, every date as it was.
  const z = await readZip(new Blob([new Uint8Array(made)]));
  const man = JSON.parse(await z.get("manifest.json")!.data.text()) as Record<string, unknown>;
  man["hiddenLock"] = await makeLock("from backup");
  const locked = Buffer.from(await (await writeZip([...z.values()].map((e) => ({ name: e.name, data: e.name === "manifest.json" ? new Blob([JSON.stringify(man)]) : e.data })))).arrayBuffer());
  const third = tempDir("cv-with-lock-");
  ({ app, page } = await launch(third));
  try {
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles({ name: "browser.canvast", mimeType: "application/zip", buffer: locked });
    await importMode(page);
    await page.getByTestId("confirm-ok").click();
    await page.getByTestId("prompt-input").fill("not it");
    await page.getByTestId("prompt-ok").click();
    await expect(page.getByTestId("prompt-dialog")).toContainText("not the backup's Hidden password");
    await page.getByTestId("prompt-input").fill("from backup");
    await Promise.all([page.waitForEvent("load", { timeout: 60_000 }), page.getByTestId("prompt-ok").click()]);
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 30_000 });
    expect(files(third).filter((f) => f.startsWith(".hidden/") && !f.startsWith(".hidden/thumbnails/") && !f.endsWith(".name"))).toHaveLength(1 + MANY.length);
    expect((await page.evaluate(() => window.__canvastDebug.hiddenOp("check", "from backup"))).ok).toBe(true);
    const dates = await page.evaluate((hs) => window.__canvastDebug.assetListing().then((l) => hs.map((h) => l.entries.find((e) => e.hash === h)?.importedAt)), MANY_HASHES);
    expect(dates).toEqual(MANY_HASHES.map((_, k) => at - (k + 1) * 60_000));
  } finally {
    await app.close();
  }
});

test("a backup exported from Settings and imported into a workspace folder: written as folders and files; Rebuild from the folder reads it all again", async () => {
  let secretHash = "", secretAt = 0, greenAt = 0; // (kept to compare after the import: when each came into the library)
  const src = tempDir("canvast-ws-");
  const green = makePng(3, 2, () => [30, 200, 30, 255]);
  const secret = makePng(2, 5, () => [220, 20, 90, 255]);
  let { app, page } = await launch(src);
  let backup: string;
  let thumbFile = "";
  let thumbBytes = Buffer.alloc(0);
  try {
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.session().tree?.length ?? 0)).toBe(1);
    const t = await page.evaluate(() => window.__canvastDebug.session().tree!);
    await page.evaluate(([bid, cid]) => window.__canvastDebug.workspaceOp("renameBoard", bid, "Studies").then(() => window.__canvastDebug.workspaceOp("renameCanvas", cid, "Hands")), [t[0]!.id, t[0]!.canvases[0]!.id] as [string, string]);
    await page.getByTestId("import-input").setInputFiles({ name: "green_leaf.png", mimeType: "image/png", buffer: green });
    await expect.poll(() => page.evaluate((id) => window.__canvastDebug.storedObjectIds(id).then((ids) => ids.length), t[0]!.canvases[0]!.id)).toBe(1);
    const hash = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries[0]!.hash));
    await page.evaluate((h) => window.__canvastDebug.libraryOp("createFolder", "f1", "Plants").then(() => window.__canvastDebug.libraryOp("file", h, "f1")), hash);
    // A hidden item (in the library only): included in the backup, it goes in still encrypted, with its key file, and nothing readable.
    expect(await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"))).toEqual({ ok: true, state: "open" });
    await command(page, "go.library");
    await page.getByTestId("assets-import-input").setInputFiles({ name: "secret_plan.png", mimeType: "image/png", buffer: secret });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(2);
    // Its note and the date it came: in the backup too (the hidden items' index, sealed, with their key).
    greenAt = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === "green_leaf.png")!.importedAt));
    secretHash = createHash("sha256").update(secret).digest("hex");
    await page.evaluate(([h, n]) => window.__canvastDebug.libraryOp("note", h!, n!), [secretHash, LONG_NOTE]);
    secretAt = await page.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === h)!.importedAt), secretHash);
    // With an uploaded custom thumbnail, hidden with it (sealed in .hidden/thumbnails/): it goes in the backup as it is sealed.
    await page.locator(`[data-testid="asset-card"][data-hash="${createHash("sha256").update(secret).digest("hex")}"]`).click();
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      (async () => {
        await page.getByTestId("asset-thumb").click();
        await page.getByRole("radio", { name: /Upload a picture/ }).check();
        await page.getByTestId("choose-ok").click();
      })(),
    ]);
    await chooser.setFiles({ name: "cover.png", mimeType: "image/png", buffer: makePng(40, 30, () => [200, 40, 40, 255]) });
    await expect.poll(() => (existsSync(join(src, ".canvast/thumbnails")) ? readdirSync(join(src, ".canvast/thumbnails")).length : 0)).toBe(1);
    await page.getByTestId("asset-hide").click();
    const sealedThumb = () => (existsSync(join(src, ".hidden/thumbnails")) ? readdirSync(join(src, ".hidden/thumbnails")) : []);
    await expect.poll(sealedThumb).toHaveLength(1);
    thumbFile = sealedThumb()[0]!;
    thumbBytes = readFileSync(join(src, ".hidden/thumbnails", thumbFile));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await page.getByTestId("view-canvas").click();
    const zip = await exportBackup(app, page, `${src}-backup.canvast`, async () => {
      await page.getByTestId("choose-dialog").locator('input[value="include"]').check();
      await page.getByTestId("choose-ok").click();
      await page.getByTestId("prompt-input").fill("pw");
      await page.getByTestId("prompt-ok").click();
      await page.getByTestId("choose-ok").click(); // (the passwords and privacy settings: left out, the first choice)
    });
    expect([zip.includes("sealed/"), zip.includes("hidden-key.json"), /secret/i.test(zip.toString("latin1")), zip.includes(secret.subarray(0, 24))]).toEqual([true, true, false, false]);
    expect(zip.includes(`sealed-thumbnails/${thumbFile.replace(/\.bin$/, "")}.bin`)).toBe(true);
    backup = zip.toString("base64");
  } finally {
    await app.close();
  }

  const ws = tempDir("canvast-ws-");
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.session().tree?.length ?? 0)).toBe(1);
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles({ name: "backup.canvast", mimeType: "application/zip", buffer: Buffer.from(backup, "base64") });
    await importMode(page);
    // Imported, its files written into the folder, then the app starts again on it and says the result.
    await Promise.all([page.waitForEvent("load", { timeout: 30_000 }), page.getByTestId("confirm-ok").click()]);
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 30_000 });
    await expect(page.getByTestId("toast")).toContainText(/Imported/);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(visible(ws).filter((f) => !f.startsWith(".hidden/"))).toEqual([`${B}board_1/canvas_1.cvst`, `${B}studies/hands.cvst`, "library/Plants/green_leaf.png"]);
    // The hidden item's file is in .hidden/ as it was sealed, with its key: the item shows once the Hidden items are opened (below).
    expect(files(ws).filter((f) => f.startsWith(".hidden/") && !f.startsWith(".hidden/thumbnails/"))).toHaveLength(1);
    expect(readFileSync(join(ws, ".hidden/thumbnails", thumbFile)).equals(thumbBytes)).toBe(true); // (its custom thumbnail, as it was sealed)
    expect(existsSync(join(ws, ".canvast/hidden.json"))).toBe(true);
    expect(readFileSync(join(ws, "library/Plants/green_leaf.png")).equals(green)).toBe(true);
    const canvas = JSON.parse(readFileSync(join(ws, `${B}studies/hands.cvst`), "utf8"));
    expect(canvas.objects.map((o: { kind: string }) => o.kind)).toEqual(["image"]);
    // As if the app had stopped after writing the file but before its record was kept: the next write finds the file by its
    // content and takes it, never writing it a second time beside itself (green_leaf-2.png).
    // (the library's record of the file gone, its bytes held in the page's storage, as an import keeps them until written out)
    await page.evaluate(async (bytes) => {
      const hash = (await window.__canvastDebug.assetListing()).entries[0]!.hash;
      await window.__canvastDebug.removeAssetBytes(hash);
      const db = await new Promise<IDBDatabase>((ok, ko) => Object.assign(indexedDB.open("canvast"), { onsuccess(this: IDBRequest<IDBDatabase>) { ok(this.result); }, onerror: ko }));
      const tx = db.transaction("assets", "readwrite");
      tx.objectStore("assets").put({ hash, type: "image/png", size: bytes.length, name: "green_leaf.png", pixelW: 3, pixelH: 2, importedAt: 1, blob: new Blob([new Uint8Array(bytes)], { type: "image/png" }) }, hash);
      await new Promise((ok) => (tx.oncomplete = ok));
      db.close();
    }, Array.from(green));
    await page.evaluate(() => window.__canvastDebug.libraryOp("createFolder", "f9", "Later")); // (any change writes the library again)
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(visible(ws).filter((f) => f.startsWith("library/") && !f.endsWith("/"))).toEqual(["library/Plants/green_leaf.png"]);
    expect(await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => e.present)))).toEqual([true]);
  } finally {
    await app.close();
  }
  // The original is the file now, not a copy in the app's storage: it is read from there after a restart.
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, e.present]))), { timeout: 10_000 }).toEqual([["green_leaf.png", true]]);
    // The Hidden items opened with the password they were hidden with: the item comes back from its own file, hidden, with its name (after a restart too).
    expect((await page.evaluate(() => window.__canvastDebug.hiddenOp("check", "pw"))).ok).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, !!e.hidden, e.present]).sort())), { timeout: 15_000 }).toEqual([["green_leaf.png", false, true], ["secret_plan.png", true, true]]);
    expect(await page.evaluate((h) => window.__canvastDebug.originalBytes(h), createHash("sha256").update(secret).digest("hex"))).toEqual(Array.from(secret));
    await expect.poll(() => page.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.hash === h).map((e) => [e.note, e.importedAt])), secretHash), { timeout: 15_000 }).toEqual([[LONG_NOTE, secretAt]]);
    // (a shown item keeps when it came too: the library's Newest is the same as where the backup was made)
    expect(await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === "green_leaf.png")!.importedAt))).toBe(greenAt);
    // Settings > Storage > Rebuild from the folder: the working copy goes, the app reloads, and reads it all again from the folder (settings kept).
    await page.evaluate(() => window.__canvastDebug.setSetting("ui.density", "dense"));
    await page.getByTestId("save-status").click();
    await page.getByTestId("reset-all").click();
    await Promise.all([page.waitForEvent("load"), page.getByTestId("confirm-ok").click()]);
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 30_000, polling: 100 });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, e.present]))), { timeout: 10_000 }).toEqual([["green_leaf.png", true]]);
    expect(await page.evaluate(() => window.__canvastDebug.session().tree!.map((b) => b.name).sort())).toEqual(["Board 1", "Studies"]);
    expect(await page.evaluate(() => localStorage.getItem("canvast.settings")?.includes("dense") ?? null)).toBe(true);
  } finally {
    await app.close();
  }
});

test("a backup of many files: the busy screen shows how far its files are written into the folder, then the app starts again on them", async () => {
  const src = tempDir("canvast-ws-");
  let { app, page } = await launch(src);
  let backup: Buffer;
  try {
    await command(page, "go.library");
    await page.getByTestId("assets-import-input").setInputFiles(Array.from({ length: 25 }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: makePng(4, 3, () => [i * 9, 40, 200 - i, 255]) })));
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(25);
    await page.getByTestId("view-canvas").click();
    backup = await exportBackup(app, page, `${src}-backup.canvast`);
  } finally {
    await app.close();
  }
  const ws = tempDir("canvast-ws-");
  ({ app, page } = await launch(ws));
  try {
    // (this workspace has a password, given when it was opened)
    await page.getByTestId("view-settings").click();
    await page.getByRole("tab", { name: /Privacy/ }).click();
    await page.getByTestId("workspace-pw-set").click();
    for (let i = 0; i < 2; i++) {
      await page.getByTestId("prompt-input").fill("open sesame");
      await page.getByTestId("prompt-ok").click();
    }
    await page.getByTestId("view-canvas").click();
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles({ name: "backup.canvast", mimeType: "application/zip", buffer: backup });
    await importMode(page);
    // (on a fast disk the screen may come and go in a moment: what it said is collected as it changes, across the reload)
    const said: string[] = [];
    page.on("console", (m) => m.text().startsWith("busy: ") && said.push(m.text().slice(6)));
    await page.evaluate(() => new MutationObserver(() => {
      const d = document.querySelector("[data-testid=busy-detail]")?.textContent;
      if (d) console.log(`busy: ${d}`);
    }).observe(document.body, { subtree: true, childList: true, characterData: true }));
    const loaded = page.waitForEvent("load", { timeout: 60_000 });
    await page.getByTestId("confirm-ok").click();
    await loaded;
    expect(said.length).toBeGreaterThan(0);
    // (the files are written straight into the folder while the backup is saved: the screen shows how far)
    const files = said.filter((t) => t.startsWith("Writing the files"));
    expect(files.length).toBeGreaterThan(0);
    expect(files.some((t) => /25 of 25/.test(t))).toBe(true);
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 30_000 });
    // (the app starts again without asking for the password: it was given before the import, in this window)
    await expect(page.getByTestId("toast")).toContainText(/Imported/);
    await expect(page.getByTestId("lock-screen")).toHaveCount(0);
    expect(visible(ws).filter((f) => f.startsWith("library/"))).toHaveLength(25);
  } finally {
    await app.close();
  }
});

test("switching workspace from the app: the recent ones (a gone one left out), the open one written before the switch, and clearing the list", async () => {
  const ws = tempDir("canvast-ws-");
  const other = tempDir("canvast-ws-");
  const gone = join(tmpdir(), "canvast-ws-gone-never-made");
  mkdirSync(`${ws}-userdata`, { recursive: true });
  const recent = join(`${ws}-userdata`, "workspaces.json");
  writeFileSync(recent, JSON.stringify({ workspaces: [{ path: other, openedAt: 2 }, { path: gone, openedAt: 1 }] }));
  process.env["CANVAST_NO_RELAUNCH"] = "1"; // (the switch is checked; no second app is left running)
  let { app, page } = await launch(ws);
  try {
    const items = () => page.locator(".pop-menu [data-i]").evaluateAll((els) => els.map((el) => `${el.getAttribute("data-id")}:${el.getAttribute("aria-label")}`));
    const openSwitcher = async () => {
      if (await page.getByTestId("workspace-menu").isHidden()) await page.getByTestId("workspace-chevron").click();
      await page.getByTestId("nav-ws-more").click();
      await page.locator('.pop-menu [data-id="nav-switch-workspace"]').click();
      await expect(page.locator(".pop-menu")).toBeVisible();
    };
    await openSwitcher();
    expect(await items()).toEqual([`current:${ws.split("/").pop()}`, `recent:Switch to the workspace ${other.split("/").pop()}`, "open:Open a folder…", "new:New workspace…", "connect:Join shared workspace…", "clear:Clear the recent list"]);
    // An edit made a moment ago is in the folder before the app leaves for the other workspace.
    await page.keyboard.press("Escape");
    const t = await page.evaluate(() => window.__canvastDebug.session().tree!);
    await page.evaluate((bid) => window.__canvastDebug.workspaceOp("renameBoard", bid, "Last Edit"), t[0]!.id);
    await openSwitcher();
    await Promise.all([app.waitForEvent("close", { timeout: 30_000 }), page.locator('.pop-menu [data-id="recent"]').click()]);
    expect(JSON.parse(readFileSync(recent, "utf8")).workspaces[0].path).toBe(other);
    expect(visible(ws)).toContain(`${B}last_edit/canvas_1.cvst`);
    // Back on the first one: clearing leaves only the open workspace on the list (no folder is touched).
    ({ app, page } = await launch(ws));
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.session().tree?.length ?? 0)).toBe(1);
    await openSwitcher();
    await page.locator('.pop-menu [data-id="clear"]').click();
    await expect.poll(() => JSON.parse(readFileSync(recent, "utf8")).workspaces.map((w: { path: string }) => w.path)).toEqual([ws]);
    expect(existsSync(other)).toBe(true);
  } finally {
    delete process.env["CANVAST_NO_RELAUNCH"];
    await app.close().catch(() => undefined);
  }
});

test("a workspace with a password, moved and renamed, still asks for it when opened from its new place", async () => {
  const ws = tempDir("canvast-ws-");
  let { app, page } = await launch(ws);
  try {
    await page.getByTestId("view-settings").click();
    await page.getByRole("tab", { name: /Privacy/ }).click();
    await page.getByTestId("workspace-pw-set").click();
    for (let i = 0; i < 2; i++) {
      await page.getByTestId("prompt-input").fill("open sesame");
      await page.getByTestId("prompt-ok").click();
    }
    await expect(page.locator('[data-pw-card="workspace"] [data-pw-state]')).toContainText(/set/);
    // (the folder follows a moment later: its workspace.json carries the password's kept form)
    await expect.poll(() => (existsSync(join(ws, ".canvast/workspace.json")) ? JSON.parse(readFileSync(join(ws, ".canvast/workspace.json"), "utf8")).locks?.workspace : undefined), { timeout: 15_000 }).toMatch(/^pbkdf2\$/);
  } finally {
    await app.close();
  }
  const moved = `${ws}-moved`;
  renameSync(ws, moved);
  writeFileSync(`${ws}-userdata/window.json`, JSON.stringify({ frame: "off" })); // (and with no frame, the window's row in front of the lock screen)
  // (the same device: its data folder is named after the old place here)
  app = await electron.launch({ args: [join(buildDir(), "desktop"), `--workspace=${moved}`, `--user-data-dir=${ws}-userdata`], env: { ...process.env, CANVAST_HIDDEN: "1", CANVAST_HASH: "#debug" } });
  try {
    page = await app.firstWindow();
    await expect(page.getByTestId("lock-screen")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("lock-open-folder")).toBeVisible(); // (another workspace can be reached from here)
    await expect(page.getByTestId("lock-new-workspace")).toBeVisible();
    await expect(page.getByTestId("win-row")).toContainText(basename(moved));
    await page.waitForTimeout(3_500); // (longer than it shows at a start: here it stays)
    await page.getByTestId("win-close").click({ trial: true }); // (seen, and not inert behind the modal)
    await expect(page.getByTestId("win-minimize")).toBeVisible();
  } finally {
    await app.close();
  }
});

test("hidden items are encrypted: sealed into .hidden/ with nothing readable left, opened only with the password, shown back into library/, the same key under a new password", async () => {
  const ws = tempDir("canvast-ws-");
  const secret = makePng(3, 2, () => [200, 40, 160, 255]);
  // Every file of the workspace, as text: no trace of the hidden item's name or its picture may be in any of them.
  const traces = () => files(ws).filter((f) => { const b = readFileSync(join(ws, f)); return /secret/i.test(b.toString("latin1")) || b.includes(secret.subarray(0, 24)); });
  let { app, page } = await launch(ws);
  const lib = (...a: Parameters<typeof window.__canvastDebug.libraryOp>) => page.evaluate((a) => window.__canvastDebug.libraryOp(...a), a);
  const hid = (op: "set" | "check" | "lock", pw?: string, current?: string) => page.evaluate(([op, pw, current]) => window.__canvastDebug.hiddenOp(op as "set", pw, current), [op, pw, current] as const);
  const flush = () => page.evaluate(() => window.__canvastDebug.flushStorage());
  const listing = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, !!e.hidden, e.present])));
  let hash = "";
  let sealed0 = "";
  type Tool = { decryptHidden: (ws: string, out: string, pw: string, opts?: { flat?: boolean }) => Promise<number>; encryptHidden: (ws: string, files: string[], pw: string) => Promise<number> };
  const { decryptHidden, encryptHidden } = (await import(join(process.cwd(), "scripts/hidden-items.mjs"))) as Tool;
  try {
    await page.getByTestId("import-input").setInputFiles({ name: "secret_plan.png", mimeType: "image/png", buffer: secret });
    await expect.poll(listing).toEqual([["secret_plan.png", false, true]]);
    hash = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries[0]!.hash));
    expect(await hid("set", "pw1")).toEqual({ ok: true, state: "open" });
    // Filed in a library folder, then the folder hidden (Hide folder): the item is hidden with it, and the folder's name is in no
    // readable file (its real folder leaves library/; the name is only in hidden.json, sealed).
    await lib("createFolder", "sf1", "Secret Folder");
    await lib("file", hash, "sf1");
    await flush();
    expect(existsSync(join(ws, "library/Secret Folder/secret_plan.png"))).toBe(true);
    await lib("hideFolder", "sf1");
    await flush();
    expect(existsSync(join(ws, "library/Secret Folder"))).toBe(false);
    const sealed = files(ws).filter((f) => f.startsWith(".hidden/"));
    expect(sealed).toHaveLength(1);
    sealed0 = sealed[0]!;
    expect(sealed[0]).toMatch(/^\.hidden\/[a-z2-7]{26,}\/[a-z2-7]{26,}$/); // (in its folder, named by its name, both encrypted)
    // The password is stretched with scrypt (version 2 of the vault, 128 MiB), done natively in the main process.
    expect(JSON.parse(readFileSync(join(ws, ".canvast/hidden.json"), "utf8"))).toMatchObject({ version: 2, kdf: { name: "scrypt", N: 131072, r: 8, p: 1 } });
    // No cheaper form of the same password beside it in a synced file (the browser's PBKDF2 gate stays on this device).
    expect(JSON.parse(readFileSync(join(ws, ".canvast/workspace.json"), "utf8")).locks?.hidden).toBeUndefined();
    expect(files(ws).filter((f) => f.startsWith("library/") || f.startsWith(".trash/"))).toEqual([]);
    expect(traces()).toEqual([]);
    expect(await listing()).toEqual([["secret_plan.png", true, true]]);
    expect(await hid("set", null as unknown as string)).toEqual({ ok: false, state: "open" }); // (not removed while an item is hidden)
    expect(await hid("set", "pw2")).toEqual({ ok: false, state: "open" }); // (the current password is needed: the key cannot be read out)
    expect(await hid("set", "pw2", "nope")).toEqual({ ok: false, state: "open" });
    expect(await hid("set", "pw2", "pw1")).toEqual({ ok: true, state: "open" }); // the same key under a new password
    // Outside the app, scripts/hidden-items.mjs opens the same files with the password alone (the README's documented format).
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await expect(decryptHidden(ws, `${ws}-out`, "pw1")).rejects.toThrow(/wrong password/);
    expect(await decryptHidden(ws, `${ws}-out`, "pw2")).toBe(1);
    // (in its library folder, which the file's own header names: the tree comes back from the files alone; --flat puts it at the top)
    expect(readFileSync(join(`${ws}-out`, "Secret Folder", "secret_plan.png")).equals(secret)).toBe(true);
    expect(JSON.parse(readFileSync(join(`${ws}-out`, "hidden-items.json"), "utf8"))[0]).toMatchObject({ name: "secret_plan.png", hidden: true, writtenAs: "Secret Folder/secret_plan.png" });
    expect(await decryptHidden(ws, `${ws}-flat`, "pw2", { flat: true })).toBe(1);
    expect(readFileSync(join(`${ws}-flat`, "secret_plan.png")).equals(secret)).toBe(true);
    // The simple way: the script, .hidden and a loose hidden.json in one folder, run with no arguments (the password piped in).
    const simple = `${ws}-simple`;
    mkdirSync(simple);
    cpSync(join(ws, ".hidden"), join(simple, ".hidden"), { recursive: true });
    cpSync(join(ws, ".canvast", "hidden.json"), join(simple, "hidden.json"));
    cpSync(join(process.cwd(), "scripts", "hidden-items.mjs"), join(simple, "hidden-items.mjs"));
    execFileSync(process.execPath, [join(simple, "hidden-items.mjs")], { input: "pw2\n", cwd: tmpdir() });
    expect(readFileSync(join(simple, "output", "Secret Folder", "secret_plan.png")).equals(secret)).toBe(true);
    // New key (Settings > Privacy): every file sealed again with a new key, its name and folder too; the item opens as before; a copy of
    // hidden.json from before, with the password it took, opens nothing any more.
    const before = readFileSync(join(ws, ".canvast", "hidden.json"));
    const sealedBefore = files(ws).filter((f) => f.startsWith(".hidden/") && !f.endsWith(".name"));
    await page.getByTestId("view-canvas").click();
    await page.getByTestId("save-status").click();
    await page.getByRole("tab", { name: "Privacy" }).click();
    await page.getByTestId("hidden-pw-newkey").click();
    await page.getByTestId("confirm-ok").click();
    await page.getByTestId("prompt-input").fill("pw2");
    await page.getByTestId("prompt-ok").click();
    await expect.poll(() => existsSync(join(ws, ".canvast", "hidden (before new key).json")), { message: "done: the old key's record goes", timeout: 60_000 }).toBe(false);
    await expect.poll(() => files(ws).filter((f) => f.startsWith(".hidden/") && !f.endsWith(".name")), { timeout: 30_000 }).not.toEqual(sealedBefore); // (named with the new key)
    expect(await page.evaluate((h) => window.__canvastDebug.originalBytes(h), hash)).toEqual(Array.from(secret));
    expect(await decryptHidden(ws, `${ws}-newkey`, "pw2")).toBe(1);
    const old = `${ws}-oldcopy`;
    mkdirSync(join(old, ".canvast"), { recursive: true });
    cpSync(join(ws, ".hidden"), join(old, ".hidden"), { recursive: true });
    writeFileSync(join(old, ".canvast", "hidden.json"), before);
    expect(await decryptHidden(old, `${old}-out`, "pw2"), "the old key file opens nothing now").toBe(0);
    await command(page, "go.canvas"); // (back to the canvas)
    // Locked (from the command palette): the picture on the canvas leaves memory and is drawn with a padlock; the password opens it again.
    await page.keyboard.press("Control+Enter");
    await page.locator(".palette-input").fill("lock hidden");
    await expect(page.locator(".palette-title").first()).toHaveText("Lock hidden items");
    await page.keyboard.press("Enter");
    // (the key goes once what waits is written: the bytes stop opening a moment later)
    await expect.poll(() => page.evaluate((h) => window.__canvastDebug.originalBytes(h), hash)).toBeNull();
    expect(await page.evaluate((h) => window.__canvastDebug.pictureLocked(h), hash)).toBe(true);
    expect((await hid("check", "pw2")).ok).toBe(true);
    expect(await page.evaluate((h) => window.__canvastDebug.originalBytes(h), hash)).toEqual(Array.from(secret));
    expect(await page.evaluate((h) => window.__canvastDebug.pictureLocked(h), hash)).toBe(true); // (opened, but still hidden: a padlock)
  } finally {
    await app.close();
  }
  // With the app closed, the same tool seals a new picture into .hidden/ and the index (its size read from the file).
  const outside = makePng(5, 4, () => [90, 90, 250, 255]);
  writeFileSync(`${ws}-outside.png`, outside);
  await expect(encryptHidden(ws, [`${ws}-outside.png`], "pw1")).rejects.toThrow(/wrong password/);
  expect(await encryptHidden(ws, [`${ws}-outside.png`], "pw2")).toBe(1);
  const name = basename(`${ws}-outside.png`);
  const sealedNow = files(ws).filter((f) => f.startsWith(".hidden/"));
  expect(sealedNow).toHaveLength(2);
  expect(sealedNow.some((f) => readFileSync(join(ws, f)).includes(outside.subarray(0, 24)))).toBe(false);
  const outsideFile = sealedNow.find((f) => f !== sealed0)!;
  // Another device: it knows nothing of the hidden items until the password is given there.
  ({ app, page } = await launch(ws, "device-b"));
  try {
    await expect.poll(() => hid("check", "x").then((r) => r.state)).toBe("locked");
    expect(await listing()).toEqual([]);
    expect((await hid("check", "pw1")).ok).toBe(false);
    expect(await hid("check", "pw2")).toEqual({ ok: true, state: "open" });
    // (how long the list takes after the password is said, for a run that is slow: an empty list for good is a bug, a late one is not)
    const opened = Date.now();
    const onDisk = () => ({ sealed: files(ws).filter((f) => f.startsWith(".hidden/") && !f.endsWith(".name")), trashed: files(ws).filter((f) => f.startsWith(".trash/.hidden/")) });
    try {
      await expect.poll(() => listing().then((l) => l.sort()), { timeout: 45_000 }).toEqual([["secret_plan.png", true, true], [name, true, true]].sort());
    } catch (e) {
      // (the list did not come: are the files still there, and where?)
      console.error(`hidden list empty after ${Date.now() - opened} ms; on disk: ${JSON.stringify(onDisk())}`);
      throw e;
    }
    console.log(`hidden list after the password: ${Date.now() - opened} ms`);
    // Whatever the list said: both files still sealed, none in the trash. (Opened, a file the outside tool named `<random>.bin` takes the encrypted name of its place, so the count says it, and their bytes below.)
    expect(onDisk().sealed.length, "still sealed on disk").toBeGreaterThanOrEqual(sealedNow.length);
    expect(onDisk().trashed, "none in the trash").toEqual([]);
    // (each file is opened from .hidden/ after the list shows it: wait for its bytes)
    await expect.poll(() => page.evaluate((h) => window.__canvastDebug.originalBytes(h), hash)).toEqual(Array.from(secret));
    await expect.poll(() => page.evaluate((h) => window.__canvastDebug.originalBytes(h), createHash("sha256").update(outside).digest("hex"))).toEqual(Array.from(outside));
    // Shown again: opened back into its place in library/, the sealed file erased, its picture drawn again.
    await lib("hide", hash, "");
    await flush();
    await expect.poll(() => page.evaluate((h) => window.__canvastDebug.pictureLocked(h), hash)).toBe(false);
    // (back into its folder, which this device knew only from the sealed list, and which shows again)
    // (the one sealed by the tool outside the app was renamed under its own encrypted name: it is the one file left in .hidden/)
    expect(files(ws).filter((f) => f.startsWith("library/"))).toEqual(["library/Secret Folder/secret_plan.png"]);
    expect(files(ws).filter((f) => f.startsWith(".hidden/") && !f.startsWith(".hidden/thumbnails/"))).toHaveLength(1);
    void outsideFile;
    expect(readFileSync(join(ws, "library/Secret Folder/secret_plan.png")).equals(secret)).toBe(true);
    expect(await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.folders.map((f) => f.name)))).toEqual(["Secret Folder"]);
    // Locked again: hiding (its folder, here) waits for the key (the readable file stays until the password is given).
    await hid("lock");
    // (by its name: opening can read the folder from the sealed files before the sealed list, and it then has another id)
    const folderNow = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.folders.find((f) => f.name === "Secret Folder")!.id));
    await lib("hideFolder", folderNow);
    await flush();
    expect(files(ws).filter((f) => f.startsWith("library/"))).toEqual(["library/Secret Folder/secret_plan.png"]);
    page.on("console", (m) => void (m.text().startsWith("canvast: the library's files") && console.log(`HIDDEN WATCH: ${m.text()}`))); // (a write that had to be tried again: in the run's log)
    expect((await hid("check", "pw2")).ok).toBe(true);
    await flush();
    await expect.poll(() => files(ws).filter((f) => f.startsWith("library/")), { timeout: 20_000 }).toEqual([]); // (what waited for the key starts when the key is there, maybe after this flush)
    expect(traces()).toEqual([]);
    // A readable file put in .hidden/ from outside (a file manager) while the hidden items are open: it becomes a hidden item, sealed,
    // and nothing readable of it is left.
    const dropped = makePng(2, 3, () => [10, 220, 90, 255]);
    // While the hidden items are locked it cannot be encrypted: the app asks for their password at once, and encrypts it then.
    await hid("lock");
    writeFileSync(join(ws, ".hidden", "Dropped Secret.png"), dropped);
    await expect(page.getByTestId("prompt-dialog")).toContainText("Dropped Secret.png", { timeout: 15_000 });
    await page.getByTestId("prompt-input").fill("pw2");
    await page.getByTestId("prompt-ok").click();
    await expect.poll(() => files(ws).filter((f) => f.startsWith(".hidden/") && !SEALED_FILE.test(f)), { timeout: 15_000 }).toEqual([]);
    expect(files(ws).filter((f) => f.startsWith(".hidden/"))).toHaveLength(3);
    expect(files(ws).some((f) => readFileSync(join(ws, f)).includes(dropped.subarray(0, 24)))).toBe(false);
    await expect.poll(listing).toContainEqual(["Dropped Secret.png", true, true]);
    // A readable folder put there (with a folder inside): its files sealed, its folders hidden library folders of their names, no folder left.
    const nested = makePng(3, 3, () => [200, 20, 90, 255]);
    mkdirSync(join(ws, ".hidden", "Art Folder", "Items"), { recursive: true });
    writeFileSync(join(ws, ".hidden", "Art Folder", "Items", "Nested Secret.png"), nested);
    await expect.poll(listing, { timeout: 15_000 }).toContainEqual(["Nested Secret.png", true, true]);
    await flush();
    await expect.poll(() => existsSync(join(ws, ".hidden", "Art Folder")), { timeout: 15_000 }).toBe(false);
    expect(files(ws).some((f) => readFileSync(join(ws, f)).includes(nested.subarray(0, 24)))).toBe(false);
    expect(await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => (l.hiddenFolders ?? []).map((f) => f.name).sort()))).toEqual(expect.arrayContaining(["Art Folder", "Items"]));
    // Unhide folder: the folder and what is in it opened back into library/; a shown item filed into a hidden folder is sealed with it.
    // (by its name: this device gave the folder its own id when it opened the sealed list)
    await lib("showFolder", await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => (l.hiddenFolders ?? []).find((f) => f.name === "Secret Folder")!.id)));
    await flush();
    expect(files(ws).filter((f) => f.startsWith("library/"))).toEqual(["library/Secret Folder/secret_plan.png"]);
    expect(readFileSync(join(ws, "library/Secret Folder/secret_plan.png")).equals(secret)).toBe(true);
    await lib("createFolder", "sf2", "Other Secret");
    await lib("hideFolder", "sf2");
    await lib("file", hash, "sf2");
    await flush();
    expect(files(ws).filter((f) => f.startsWith("library/"))).toEqual([]);
    expect(files(ws).some((f) => readFileSync(join(ws, f)).includes(secret.subarray(0, 24)))).toBe(false); // (its folder is shown now: only the picture is checked)
  } finally {
    await app.close();
  }
});

test("a hidden sound or video plays as it is read: its parts decrypted by the page, served by the shell a byte range at a time", async () => {
  const ws = tempDir("canvast-ws-");
  // (a WAV made here, 8 kHz mono 16-bit: 5.4 MB, longer than one 4 MiB part the shell asks of the page at a time)
  const n = 2_700_000, pcm = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin(i / 4)), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + pcm.length, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24); head.writeUInt32LE(16000, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(pcm.length, 40);
  const wav = Buffer.concat([head, pcm]);
  const { app, page } = await launch(ws);
  try {
    await page.getByTestId("import-input").setInputFiles({ name: "tone.wav", mimeType: "audio/wav", buffer: wav });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(1);
    const hash = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries[0]!.hash));
    expect(await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"))).toEqual({ ok: true, state: "open" });
    await page.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, "1"), hash);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await expect.poll(() => files(ws).filter((f) => f.startsWith(".hidden/")).length).toBe(1);
    const fetchRange = (range: string) => app.evaluate(async ({ BrowserWindow }, [h, range]) => {
      const r = await BrowserWindow.getAllWindows()[0]!.webContents.session.fetch(`app://canvast/hidden-media/${h}`, { headers: { Range: range! } });
      return `${r.status} ${r.headers.get("content-range") ?? ""} ${r.headers.get("content-type") ?? ""} ${r.status === 206 ? [...new Uint8Array(await r.arrayBuffer())].join(",") : ""}`;
    }, [hash, range] as const);
    // the bytes asked for, as they were before they were sealed
    expect(await fetchRange("bytes=0-3")).toBe(`206 bytes 0-3/${wav.length} audio/wav ${[...wav.subarray(0, 4)].join(",")}`);
    expect(await fetchRange("bytes=40-43")).toBe(`206 bytes 40-43/${wav.length} audio/wav ${[...wav.subarray(40, 44)].join(",")}`);
    // across the end of the first part, and from a place to the end as a player asks: the whole range, as it was
    const across = 4 * 2 ** 20 - 2;
    expect(await fetchRange(`bytes=${across}-${across + 3}`)).toBe(`206 bytes ${across}-${across + 3}/${wav.length} audio/wav ${[...wav.subarray(across, across + 4)].join(",")}`);
    const rest = await app.evaluate(async ({ BrowserWindow }, [h, from]) => {
      const r = await BrowserWindow.getAllWindows()[0]!.webContents.session.fetch(`app://canvast/hidden-media/${h}`, { headers: { Range: `bytes=${from}-` } });
      const b = new Uint8Array(await r.arrayBuffer());
      return { status: r.status, range: r.headers.get("content-range"), length: b.length, sum: b.reduce((a, x) => (a * 31 + x) >>> 0, 7) };
    }, [hash, 1000] as const);
    expect(rest).toEqual({ status: 206, range: `bytes 1000-${wav.length - 1}/${wav.length}`, length: wav.length - 1000, sum: wav.subarray(1000).reduce((a, x) => (a * 31 + x) >>> 0, 7) });
    // and the page's player plays it from there
    expect(await page.evaluate((h) => new Promise<string>((ok) => {
      const a = new Audio(`app://canvast/hidden-media/${h}`);
      a.addEventListener("loadedmetadata", () => ok(`loaded ${a.duration.toFixed(2)}`), { once: true });
      a.addEventListener("error", () => ok(`error ${a.error?.code} ${a.error?.message}`), { once: true });
    }), hash)).toBe("loaded 337.50");
    // locked: nothing
    expect(await page.evaluate(() => window.__canvastDebug.hiddenOp("lock"))).toMatchObject({ ok: true });
    expect(await fetchRange("bytes=0-3")).toMatch(/^404/);
  } finally {
    await app.close();
  }
});

test("hidden items and sync tools: a conflict copy of hidden.json is joined, a lost entry's file comes back, a copied sealed file is not sealed twice, no second key", async () => {
  const ws = tempDir("canvast-ws-");
  const alpha = makePng(3, 2, () => [200, 40, 160, 255]);
  const beta = makePng(2, 2, () => [20, 200, 60, 255]);
  const gamma = makePng(4, 1, () => [30, 30, 220, 255]);
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  type Tool = { decryptHidden: (ws: string, out: string, pw: string, opts?: { flat?: boolean }) => Promise<number>; encryptHidden: (ws: string, files: string[], pw: string) => Promise<number> };
  const { decryptHidden, encryptHidden } = (await import(join(process.cwd(), "scripts/hidden-items.mjs"))) as Tool;
  let { app, page } = await launch(ws);
  const hid = (op: "set" | "check", pw?: string) => page.evaluate(([op, pw]) => window.__canvastDebug.hiddenOp(op as "set", pw), [op, pw] as const);
  const listing = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, !!e.hidden, e.present]).sort()));
  const sealedNames = () => files(ws).filter((f) => f.startsWith(".hidden/"));
  try {
    await page.getByTestId("import-input").setInputFiles({ name: "Alpha.png", mimeType: "image/png", buffer: alpha });
    await expect.poll(listing).toEqual([["Alpha.png", false, true]]);
    expect(await hid("set", "pw")).toEqual({ ok: true, state: "open" });
    await page.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, "1"), sha(alpha));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(sealedNames()).toHaveLength(1);
  } finally {
    await app.close();
  }
  const alphaFile = sealedNames()[0]!;
  const json = join(ws, ".canvast/hidden.json");
  const added = (had: string[]) => sealedNames().find((f) => !had.includes(f))!;
  // Another device hid Beta while this one's hidden.json changed too: the sync tool kept this one's and put the other beside it.
  const before = readFileSync(json);
  writeFileSync(`${ws}-beta.png`, beta);
  expect(await encryptHidden(ws, [`${ws}-beta.png`], "pw")).toBe(1);
  const betaFile = added([alphaFile]);
  renameSync(json, join(ws, ".canvast/hidden (1).json"));
  writeFileSync(json, before);
  // Gamma's entry was lost for good (no copy kept it), and the sync tool left its file under a copy's name; and a copy of Alpha's file.
  writeFileSync(`${ws}-gamma.png`, gamma);
  expect(await encryptHidden(ws, [`${ws}-gamma.png`], "pw")).toBe(1);
  const gammaFile = added([alphaFile, betaFile]);
  writeFileSync(json, before);
  renameSync(join(ws, gammaFile), join(ws, gammaFile.replace(".bin", " (1).bin")));
  writeFileSync(join(ws, alphaFile.replace(".bin", " (1).bin")), readFileSync(join(ws, alphaFile)));
  ({ app, page } = await launch(ws));
  try {
    // Locked at first, as on any start; the password opens the key, and with it what the sync tool left.
    await expect.poll(() => hid("check", "x").then((r) => r.state)).toBe("locked");
    expect(await hid("check", "pw")).toEqual({ ok: true, state: "open" });
    // Gamma's file stands on its own (version 2): it comes back under its own name, not a recovered one.
    const gammaName = basename(`${ws}-gamma.png`);
    await expect.poll(listing, { timeout: 15_000 }).toEqual([["Alpha.png", true, true], [basename(`${ws}-beta.png`), true, true], [gammaName, true, true]].sort());
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    // The copy of hidden.json was joined and erased; the copy of Alpha's file erased; Gamma's renamed back to a hidden file's name, not sealed again.
    await expect.poll(() => files(ws).filter((f) => f.startsWith(".canvast/hidden")), { timeout: 15_000 }).toEqual([".canvast/hidden.json"]);
    expect(sealedNames()).toHaveLength(3);
    for (const f of sealedNames()) expect(f).toMatch(SEALED_FILE);
    expect(sealedNames().filter((f) => f.endsWith(".bin"))).toEqual([]); // (each renamed under its own encrypted name, not sealed again)
    expect(await page.evaluate((h) => window.__canvastDebug.originalBytes(h), sha(gamma))).toEqual(Array.from(gamma));
  } finally {
    await app.close();
  }
  // The tool reads the joined index: all three come out under their names.
  expect(await decryptHidden(ws, `${ws}-out`, "pw")).toBe(3);
  expect(readFileSync(join(`${ws}-out`, basename(`${ws}-gamma.png`))).equals(gamma)).toBe(true);
  // A file sealed before 0.50.53 (version 1: the bytes only): Alpha's, sealed that way again with the same key. It still opens, and
  // stays as it is (below).
  const vault = JSON.parse(readFileSync(json, "utf8")) as { kdf: { N: number; r: number; p: number; salt: string }; key: string };
  const kek = await crypto.subtle.importKey("raw", new Uint8Array(scryptSync("pw", Buffer.from(vault.kdf.salt, "base64"), 32, { N: vault.kdf.N, r: vault.kdf.r, p: vault.kdf.p, maxmem: 2 ** 28 })), "AES-KW", false, ["unwrapKey"]);
  const dataKey = await crypto.subtle.unwrapKey("raw", new Uint8Array(Buffer.from(vault.key, "base64")), kek, "AES-KW", { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  writeFileSync(join(ws, alphaFile), Buffer.concat([iv, new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, dataKey, new Uint8Array(alpha)))]));
  expect(readFileSync(join(ws, alphaFile)).subarray(0, 8).toString("latin1")).not.toBe("CVSTHID2");
  // The spare of the key: with hidden.json lost, the password still opens every file (each says its own name; one of version 1 is
  // named by its content), and the app
  // writes hidden.json again from what this device has, its hidden items kept (none taken as shown or erased elsewhere).
  expect(existsSync(join(ws, ".canvast/keys/hidden.json"))).toBe(true);
  rmSync(json);
  expect(await decryptHidden(ws, `${ws}-out2`, "pw")).toBe(3);
  // (version 1 holds no name, but its own file name, encrypted, says it: no "recovered-…" one)
  expect(readdirSync(`${ws}-out2`).sort()).toEqual([basename(`${ws}-beta.png`), basename(`${ws}-gamma.png`), "hidden-items.json", "Alpha.png"].sort());
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(() => hid("check", "x").then((r) => r.state)).toBe("locked");
    expect(await hid("check", "pw")).toEqual({ ok: true, state: "open" });
    await expect.poll(() => existsSync(json), { timeout: 15_000 }).toBe(true);
    expect(await listing()).toEqual([["Alpha.png", true, true], [basename(`${ws}-beta.png`), true, true], [basename(`${ws}-gamma.png`), true, true]].sort());
    // Alpha's version 1 file is left as it is (its content did not change: never encrypted again), and opens the same.
    expect(readFileSync(join(ws, alphaFile)).subarray(0, 8).toString("latin1")).not.toBe("CVSTHID2");
    expect(await page.evaluate((h) => window.__canvastDebug.originalBytes(h), sha(alpha))).toEqual(Array.from(alpha));
    // Hiding five at once: a notice says it is encrypting them, and how far it is (the app is not held up).
    await page.evaluate(() => {
      const w = window as { seen?: string };
      w.seen = "";
      new MutationObserver(() => (w.seen += document.querySelector("[data-testid=toast]")?.textContent ?? "")).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    const five = [1, 2, 3, 4, 5].map((k) => makePng(k, 2, () => [k * 40, 90, 30, 255]));
    await page.getByTestId("import-input").setInputFiles(five.map((buffer, k) => ({ name: `Five ${k}.png`, mimeType: "image/png", buffer })));
    await expect.poll(() => listing().then((l) => l.length)).toBe(8);
    await page.evaluate(async (hs) => { for (const h of hs) await window.__canvastDebug.libraryOp("hide", h, "1"); }, five.map(sha));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(await page.evaluate(() => (window as { seen?: string }).seen)).toMatch(/Encrypting hidden items: \d of 5 files/);
    await expect(page.getByTestId("busy-screen")).toHaveCount(0);
    expect(sealedNames()).toHaveLength(8);
    // Renamed here: only its file is renamed (its encrypted name), never encrypted again: the same bytes under one new name (the tool,
    // with no index, gives it the new name).
    const contents = () => sealedNames().map((f) => sha(readFileSync(join(ws, f)))).sort();
    const [namesBefore, contentsBefore] = [sealedNames(), contents()];
    await page.evaluate((h) => window.__canvastDebug.libraryOp("rename", h, "Beta Renamed.png"), sha(beta));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await expect.poll(() => sealedNames().filter((f) => !namesBefore.includes(f)).length, { timeout: 15_000 }).toBe(1);
    expect(contents()).toEqual(contentsBefore);
    expect(await page.evaluate((h) => window.__canvastDebug.originalBytes(h), sha(beta))).toEqual(Array.from(beta));
    // Settings > Privacy, hidden items' names off this device while locked: locking clears them from its cache (the files keep them);
    // opening brings them back from the sealed index.
    const names = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.hidden).map((e) => e.name).sort()));
    const before = await names();
    expect(before).toContain("Beta Renamed.png");
    await page.evaluate(() => window.__canvastDebug.setSetting("library.hiddenNamesOff", true));
    await page.evaluate(() => window.__canvastDebug.hiddenOp("lock"));
    await expect.poll(names, { timeout: 15_000 }).toEqual(before.map((n) => `Hidden item.${n.split(".").pop()}`).sort());
    // A write while blank, then opening: no sealed file is written again (new bytes a sync tool would upload again each start).
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    const bytes = () => sha(Buffer.concat(sealedNames().map((n) => readFileSync(join(ws, n)))));
    const sealedBefore = bytes();
    expect((await hid("check", "pw")).ok).toBe(true);
    await expect.poll(names, { timeout: 15_000 }).toEqual(before);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(bytes()).toBe(sealedBefore);
    // hidden.json lost while they are blank: opened, they come back from this device's encrypted copy of it, and it is written again.
    await page.evaluate(() => window.__canvastDebug.hiddenOp("lock"));
    await expect.poll(names, { timeout: 15_000 }).not.toEqual(before);
    await app.close();
    const keptJson = readFileSync(json);
    rmSync(json);
    ({ app, page } = await launch(ws));
    expect((await hid("check", "pw")).ok).toBe(true);
    await expect.poll(names, { timeout: 15_000 }).toEqual(before);
    await expect.poll(() => existsSync(json), { timeout: 15_000 }).toBe(true);
    expect(keptJson.toString()).not.toContain("Beta Renamed");
    // The same across a restart: started locked (names blank), then opened.
    await page.evaluate(() => window.__canvastDebug.hiddenOp("lock"));
    await expect.poll(names, { timeout: 15_000 }).not.toEqual(before);
    await app.close();
    ({ app, page } = await launch(ws));
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(8);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    // Opened from the Library's hidden mode: the cards show the real names without the Library being opened again.
    await command(page, "go.library");
    await page.getByTestId("assets-search").fill("hidden:");
    await page.getByTestId("prompt-input").fill("pw");
    await page.getByTestId("prompt-ok").click();
    await expect.poll(names, { timeout: 15_000 }).toEqual(before);
    await expect.poll(() => page.locator("[data-testid=asset-card] .asset-name").allTextContents().then((t) => t.sort()), { timeout: 15_000 }).toEqual(before);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(bytes()).toBe(sealedBefore);
  } finally {
    await app.close();
  }
  rmSync(json);
  expect(await decryptHidden(ws, `${ws}-out3`, "pw")).toBe(8);
  expect(readFileSync(join(`${ws}-out3`, "Beta Renamed.png")).equals(beta)).toBe(true);
  // A workspace whose sealed files came before their hidden.json: no new key is made (it would be a second one).
  const ws2 = tempDir("canvast-ws-");
  mkdirSync(join(ws2, ".hidden"));
  writeFileSync(join(ws2, alphaFile), readFileSync(join(ws, sealedNames()[0]!))); // (any sealed file)
  ({ app, page } = await launch(ws2));
  try {
    expect(await hid("set", "other")).toEqual({ ok: false, state: "none" });
    expect(existsSync(join(ws2, ".canvast/hidden.json"))).toBe(false);
  } finally {
    await app.close();
  }
});

test("a library folder deleted outside the app stays deleted, while it runs and after a restart; one never seen on disk is made; its items' missing files are not moved again at each change", async () => {
  const ws = tempDir("cv-folders-");
  let { app, page } = await launch(ws);
  const names = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.folders.map((f) => f.name).sort()));
  try {
    await page.evaluate(() => window.__canvastDebug.libraryOp("createFolder", "f1", "Going"));
    await page.evaluate(() => window.__canvastDebug.libraryOp("createFolder", "f2", "Staying"));
    // (an item filed in the folder: its file goes with it, and it shows as missing)
    await page.getByTestId("import-input").setInputFiles({ name: "Gone With It.png", mimeType: "image/png", buffer: makePng(3, 2, () => [200, 120, 40, 255]) });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(1);
    const goneHash = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries[0]!.hash));
    await page.evaluate((h) => window.__canvastDebug.libraryOp("file", h, "f1"), goneHash);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await expect.poll(() => (existsSync(join(ws, "library/Going")) ? readdirSync(join(ws, "library/Going")) : []), { timeout: 20_000 }).toEqual(["Gone With It.png"]);
    await page.waitForTimeout(500);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    // (a save just before: the app made no folder in it, so the deletion is seen as someone else's)
    await page.evaluate(() => window.__canvastDebug.libraryOp("createFolder", "f9", "Another moment"));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    rmSync(join(ws, "library/Going"), { recursive: true });
    try {
      await expect.poll(names, { timeout: 20_000 }).toEqual(["Another moment", "Staying"]);
    } catch (e) {
      // (what the app had kept, and what is on the disk, said with the failure)
      const state = await page.evaluate(() => window.__canvastDebug.libraryState());
      throw new Error(`${(e as Error).message}\nkept: ${JSON.stringify(state)}\nlibrary/: ${JSON.stringify(readdirSync(join(ws, "library")))}`);
    }
    // A change of the library after: the missing item's file is not moved again (each change tried it, and a notice of a long write came back each time).
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    const written = await page.evaluate(() => window.__canvastDebug.folderFilesWritten());
    for (const tag of ["one", "two"]) {
      await page.evaluate(([h, t]) => window.__canvastDebug.libraryOp("tag", h!, t!), [goneHash, tag]);
      await page.evaluate(() => window.__canvastDebug.flushStorage());
    }
    expect(await page.evaluate(() => window.__canvastDebug.folderFilesWritten())).toBe(written);
    await page.evaluate(() => window.__canvastDebug.libraryOp("createFolder", "f3", "Another"));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await expect.poll(() => existsSync(join(ws, "library/Another")), { timeout: 20_000 }).toBe(true);
    expect(existsSync(join(ws, "library/Going"))).toBe(false);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
  } finally {
    await app.close();
  }
  // While it is closed.
  rmSync(join(ws, "library/Staying"), { recursive: true });
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(names, { timeout: 20_000 }).toEqual(["Another", "Another moment"]);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect([existsSync(join(ws, "library/Going")), existsSync(join(ws, "library/Staying"))]).toEqual([false, false]);
  } finally {
    await app.close();
  }
});

test("a hidden PDF opens in its view in hidden mode, with nothing of it readable on the disk", async () => {
  const ws = tempDir("canvast-ws-");
  const word = "HiddenWordInsideThePdf";
  const text = `BT /F1 20 Tf 10 50 Td (${word}) Tj ET`;
  const objs = ["", "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Count 1 /Kids [3 0 R] >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 100] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> /Contents 4 0 R >>", `<< /Length ${text.length} >>\nstream\n${text}\nendstream`];
  let out = "%PDF-1.4\n";
  const at: number[] = [];
  for (let i = 1; i < objs.length; i++) {
    at[i] = out.length;
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 5\n0000000000 65535 f \n${[1, 2, 3, 4].map((n) => `${String(at[n]).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const { app, page } = await launch(ws);
  try {
    await page.getByTestId("import-input").setInputFiles({ name: "secret.pdf", mimeType: "application/pdf", buffer: Buffer.from(out, "latin1") });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(1);
    const hash = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries[0]!.hash));
    await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"));
    await page.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, "1"), hash);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await command(page, "go.library");
    await page.getByTestId("assets-search").fill("hidden:");
    await page.getByTestId("prompt-input").fill("pw");
    await page.getByTestId("prompt-ok").click();
    const card = page.locator(`[data-testid="asset-card"][data-hash="${hash}"]`);
    await expect(card).toHaveCount(1);
    await card.dblclick();
    await expect(page.locator('.pdf-page[data-page="1"] .textLayer')).toContainText(word);
    await page.getByTestId("view-mark").click();
    await page.waitForTimeout(800);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    // Nothing of it is plain on the disk: not its file, its words or its name.
    await expect.poll(() => files(ws).filter((f) => f.endsWith(".pdf"))).toEqual([]);
    expect(files(ws).filter((f) => readFileSync(join(ws, f)).includes(word))).toEqual([]);
    expect(files(ws).filter((f) => f === "library.json" || f.endsWith("/library.json")).filter((f) => readFileSync(join(ws, f)).includes("secret.pdf"))).toEqual([]);
  } finally {
    await app.close();
  }
});

test("a hidden item's picture is not read while locked, so after a restart its card shows in hidden mode; its thumbnail is kept encrypted", async () => {
  const ws = tempDir("canvast-ws-");
  const pic = (k: number) => makePng(600, 400, (x, y) => [(x * k) % 256, y % 256, 120, 255]); // (bigger than a thumbnail: one is made)
  let { app, page } = await launch(ws);
  const listing = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length));
  let hash = "";
  try {
    for (const k of [1, 2]) await page.getByTestId("import-input").setInputFiles({ name: `p${k}.png`, mimeType: "image/png", buffer: pic(k) });
    await expect.poll(listing).toBe(2);
    hash = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === "p1.png")!.hash));
    await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"));
    await page.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, "1"), hash);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
  } finally {
    await app.close();
  }
  ({ app, page } = await launch(ws));
  try {
    // Locked: Similar pictures reads how every picture looks, but not the hidden one's.
    await command(page, "go.library");
    await page.getByTestId("assets-side").getByRole("button", { name: /^Similar pictures/ }).click();
    await page.waitForTimeout(500);
    await page.getByTestId("assets-search").fill("hidden:");
    await page.getByTestId("prompt-input").fill("pw");
    await page.getByTestId("prompt-ok").click();
    const img = page.locator(`[data-testid="asset-card"][data-hash="${hash}"] img`);
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
    // Its thumbnail is stored encrypted with the hidden items' key: nothing of the picture is readable in the app's storage.
    const stored = () =>
      page.evaluate((h) => new Promise<{ sealed: string | null; head: string } | null>((res) => {
        const r = indexedDB.open("canvast");
        r.onsuccess = () => {
          const g = r.result.transaction("thumbs").objectStore("thumbs").get(h);
          g.onsuccess = () => void (g.result ? (g.result.blob as Blob).slice(0, 12).text().then((head) => res({ sealed: g.result.sealed ?? null, head })) : res(null));
        };
      }), hash);
    await expect.poll(() => stored().then((t) => t?.sealed ?? null)).toMatch(/^image\//);
    expect((await stored())!.head).not.toMatch(/RIFF|PNG|JFIF|WEBP/);
    // Out of hidden mode and in again: the card is drawn from that thumbnail, opened with the key.
    await page.getByTestId("hidden-mode-exit").click();
    await expect(img).toHaveCount(0);
    await page.getByTestId("assets-search").fill("hidden:");
    await page.getByTestId("prompt-input").fill("pw");
    await page.getByTestId("prompt-ok").click();
    await expect(page.getByTestId("hidden-mode-bar")).toBeVisible();
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
    // Export folder, from hidden mode: its hidden items written readable (after asking) into a folder outside the workspace, each checked.
    await page.evaluate(() => window.__canvastDebug.libraryOp("createFolder", "pf", "Private"));
    await page.evaluate(() => window.__canvastDebug.libraryOp("hideFolder", "pf"));
    await page.evaluate((h) => window.__canvastDebug.libraryOp("file", h, "pf"), hash);
    await page.waitForTimeout(1000);
    mkdirSync(`${ws}-exports`, { recursive: true });
    await page.getByRole("button", { name: "More actions for folder Private", exact: true }).click();
    await page.getByRole("menuitem", { name: "Export the files of folder Private", exact: true }).click();
    await expect(page.getByTestId("confirm-dialog")).toContainText("1 hidden item will be written readable");
    await page.getByTestId("confirm-ok").click();
    await page.getByTestId("choose-ok").click(); // (the first way: a folder, keeping its folders)
    await expect.poll(() => existsSync(join(`${ws}-exports`, "Private", "p1.png"))).toBe(true);
    expect(readFileSync(join(`${ws}-exports`, "Private", "p1.png")).equals(pic(1))).toBe(true);
    // Open externally, for a hidden item: after asking (once), a readable copy in the app's own temporary folder; locked, it is gone.
    const tmp = await app.evaluate(({ app }) => app.getPath("temp"));
    const copies = () => readdirSync(tmp).filter((d) => d.startsWith("canvast-opened-")).flatMap((d) => readdirSync(join(tmp, d)).flatMap((x) => readdirSync(join(tmp, d, x)).map((f) => join(tmp, d, x, f))));
    await page.locator(`[data-testid="asset-card"][data-hash="${hash}"]`).click();
    await page.getByTestId("asset-open-app").click();
    await page.getByTestId("confirm-ok").click();
    await expect.poll(() => copies().filter((f) => f.endsWith("p1.png")).length).toBe(1);
    expect(readFileSync(copies().find((f) => f.endsWith("p1.png"))!).equals(pic(1))).toBe(true);
    await page.evaluate(() => window.__canvastDebug.hiddenOp("lock"));
    await expect.poll(() => copies().filter((f) => f.endsWith("p1.png")).length).toBe(0);
  } finally {
    await app.close();
  }
});

test("library files changed outside the app: a renamed or moved file is found by its content, a new one is imported where it lies, a deleted one shows as missing", async () => {
  const ws = tempDir("canvast-ws-");
  const red = makePng(3, 2, () => [220, 30, 30, 255]);
  const blue = makePng(3, 2, () => [30, 30, 220, 255]);
  let { app, page } = await launch(ws);
  const listing = () =>
    page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, l.folders.find((f) => f.id === e.folderIds?.[0])?.name ?? null, e.present, e.instances]).sort()));
  try {
    await page.getByTestId("import-input").setInputFiles({ name: "hand_study.png", mimeType: "image/png", buffer: red });
    await expect.poll(listing).toEqual([["hand_study.png", null, true, 1]]);
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.saveStatus())).toBe("verified");
  } finally {
    await app.close();
  }
  // In the file manager: the file renamed into a new folder, a new file dropped into another, a download not finished yet.
  mkdirSync(join(ws, "library/anatomy"));
  renameSync(join(ws, "library/images/hand_study.png"), join(ws, "library/anatomy/Loomis Hands.png"));
  mkdirSync(join(ws, "library/poses"));
  writeFileSync(join(ws, "library/poses/Pose One.png"), blue);
  writeFileSync(join(ws, "library/poses/half.png.part"), blue.subarray(0, 10));
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(listing, { timeout: 10_000 }).toEqual([
      ["Loomis Hands.png", "anatomy", true, 1], // (the placed picture still shows it)
      ["Pose One.png", "poses", true, 0],
    ]);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    // Their files stay as they are, named as they were (never tidied).
    expect(files(ws).filter((f) => f.startsWith("library/"))).toEqual(["library/anatomy/Loomis Hands.png", "library/poses/Pose One.png", "library/poses/half.png.part"]);
  } finally {
    await app.close();
  }
  const poseBytes = readFileSync(join(ws, "library/poses/Pose One.png"));
  rmSync(join(ws, "library/poses/Pose One.png"));
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(listing, { timeout: 10_000 }).toEqual([
      ["Loomis Hands.png", "anatomy", true, 1],
      ["Pose One.png", "poses", false, 0],
    ]);
    // Put back in its place while the app runs (from a trash, by hand): there again at once, no restart.
    writeFileSync(join(ws, "library/poses/Pose One.png"), poseBytes);
    await expect.poll(listing, { timeout: 10_000 }).toEqual([
      ["Loomis Hands.png", "anatomy", true, 1],
      ["Pose One.png", "poses", true, 0],
    ]);
    // A copy of a file the library has, put in another folder under another name: an item of its own, and never removed for it.
    writeFileSync(join(ws, "library/poses/Hand Copy.png"), red);
    await expect.poll(listing, { timeout: 10_000 }).toEqual([
      ["Hand Copy.png", "poses", true, 0],
      ["Loomis Hands.png", "anatomy", true, 1],
      ["Pose One.png", "poses", true, 0],
    ]);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await expect.poll(() => files(ws).filter((f) => f.startsWith("library/") && f.endsWith(".png")).sort(), { timeout: 10_000 }).toEqual(["library/anatomy/Loomis Hands.png", "library/poses/Hand Copy.png", "library/poses/Pose One.png"]);
    await command(page, "go.library");
    await page.getByTestId("assets-search").fill("is:copy");
    await expect(page.locator('[data-testid="asset-card"]')).toHaveCount(2);
  } finally {
    await app.close();
  }
  // A file far past what can be read into the page (300 MiB, sparse: no disk used): taken in where it lies from its hash, as a card.
  ({ app, page } = await launch(ws));
  try {
    truncateSync((writeFileSync(join(ws, "library/poses/huge_scan.tif"), ""), join(ws, "library/poses/huge_scan.tif")), 300 * 2 ** 20);
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.name === "huge_scan.tif").map((e) => [e.present, e.size, !!e.card]))), { timeout: 30_000 }).toEqual([[true, 300 * 2 ** 20, true]]);
    // An art file that big keeps its picture: read a part at a time, and the card takes its shape.
    const png = makePng(30, 10, () => [240, 120, 0, 255]);
    const name = Buffer.from("preview.png");
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    const entry = Buffer.alloc(46 + name.length);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt32LE(png.length, 20);
    entry.writeUInt32LE(png.length, 24);
    entry.writeUInt16LE(name.length, 28);
    name.copy(entry, 46);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt32LE(entry.length, 12);
    const dirAt = 300 * 2 ** 20;
    end.writeUInt32LE(dirAt, 16);
    const artPath = join(ws, "library/poses/huge_art.kra");
    writeFileSync(artPath, Buffer.concat([local, png]));
    truncateSync(artPath, dirAt); // (the rest of the file a hole: no disk used)
    appendFileSync(artPath, Buffer.concat([entry, end]));
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.name === "huge_art.kra").map((e) => [e.present, e.pixelW, e.pixelH]))), { timeout: 30_000 }).toEqual([[true, 800, 267]]);
  } finally {
    await app.close();
  }
  rmSync(join(ws, "library/poses/huge_scan.tif"));
  rmSync(join(ws, "library/poses/huge_art.kra"));
  // A file put in while the app is closed: at the next start only what changed since the last look is looked at (kept in the app's own
  // folder), and the new file is found that way too.
  writeFileSync(join(ws, "library/poses/while_closed.png"), makePng(3, 3, () => [240, 120, 0, 255]));
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(listing, { timeout: 15_000 }).toEqual([
      ["Hand Copy.png", "poses", true, 0], // (the copy stays an item of its own)
      ["Loomis Hands.png", "anatomy", true, 1],
      ["Pose One.png", "poses", true, 0],
      ["huge_art.kra", "poses", false, 0], // (their files removed above: missing)
      ["huge_scan.tif", "poses", false, 0],
      ["while_closed.png", "poses", true, 0],
    ]);
    expect(readdirSync(join(`${ws}-userdata`, "library-looks"))).toHaveLength(1);
  } finally {
    await app.close();
  }
});

test("moves outside the app made of a copy and a delete, or of letter case only, or a save under a new name, are moves: nothing shows as missing, no copy is left, no file moves; Find moved files joins a missing item with the copy an older version made", async () => {
  const ws = tempDir("cv-moves-");
  const L = join(ws, "library");
  mkdirSync(join(L, "refs"), { recursive: true });
  for (let i = 0; i < 3; i++) writeFileSync(join(L, "refs", `p${i}.png`), makePng(3, 2, () => [i * 60, 10, 10, 255]));
  let { app, page } = await launch(ws, "userdata"); // (Keep file names, the default)
  const state = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => ({
    folders: l.folders.map((f) => f.name).sort(),
    items: l.entries.map((e) => `${e.name} ${l.folders.find((f) => f.id === e.folderIds?.[0])?.name ?? "-"}${e.present ? "" : " missing"}`).sort(),
  })));
  const items = (folder: string) => [0, 1, 2].map((i) => `p${i}.png ${folder}`);
  const onDisk = () => files(ws).filter((f) => f.startsWith("library/"));
  let firstHash = "";
  try {
    await expect.poll(state, { timeout: 20_000 }).toEqual({ folders: ["refs"], items: items("refs") });
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    // Moved by hand into a folder of the same name in other letter cases; then the empty one deleted (a backup tool sees the two as one).
    mkdirSync(join(L, "Refs"));
    for (let i = 0; i < 3; i++) renameSync(join(L, "refs", `p${i}.png`), join(L, "Refs", `p${i}.png`));
    await expect.poll(state, { timeout: 20_000 }).toEqual({ folders: ["refs"], items: items("refs") });
    rmSync(join(L, "refs"), { recursive: true });
    // (the library folder is not taken as deleted, and takes the name it has on disk: its files stay where they are)
    await expect.poll(state, { timeout: 20_000 }).toEqual({ folders: ["Refs"], items: items("Refs") });
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(onDisk()).toEqual(["library/Refs/p0.png", "library/Refs/p1.png", "library/Refs/p2.png"]);
    // Copied, then the first deleted (a move by a sync tool, or to another drive): the items follow, no copy is left.
    cpSync(join(L, "Refs"), join(L, "Moved"), { recursive: true });
    await expect.poll(() => state().then((s) => s.items.length), { timeout: 20_000 }).toBe(6);
    rmSync(join(L, "Refs"), { recursive: true });
    await expect.poll(state, { timeout: 20_000 }).toEqual({ folders: ["Moved"], items: items("Moved") });
    // A folder renamed by letter case only.
    renameSync(join(L, "Moved"), join(L, "moved"));
    await expect.poll(state, { timeout: 20_000 }).toEqual({ folders: ["moved"], items: items("moved") });
    // Saved under a new name by its program (renamed and changed in one step): the same item, on its new file and content (B91).
    const before = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length));
    writeFileSync(join(L, "moved", "p2-v2.png"), makePng(5, 4, () => [0, 200, 0, 255]));
    rmSync(join(L, "moved", "p2.png"));
    await expect.poll(state, { timeout: 20_000 }).toEqual({ folders: ["moved"], items: ["p0.png moved", "p1.png moved", "p2-v2.png moved"] });
    expect(await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(before);
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === "p2-v2.png")?.pixelW))).toBe(5);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
  } finally {
    await app.close();
  }
  // After a restart: the same, and no folder made again under an old spelling.
  ({ app, page } = await launch(ws, "userdata"));
  try {
    await expect.poll(state, { timeout: 20_000 }).toEqual({ folders: ["moved"], items: ["p0.png moved", "p1.png moved", "p2-v2.png moved"] });
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(onDisk()).toEqual(["library/moved/p0.png", "library/moved/p1.png", "library/moved/p2-v2.png"]);
    // As an older version left a copy-then-delete move: the copy a second item someone worked on (a tag, a place on a canvas), the
    // first item missing, with its note and its own place.
    const entries = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => ({ hash: e.hash, name: e.name, tags: e.tags ?? [], note: e.note ?? "", present: e.present, instances: e.instances }))));
    const first = (await entries()).find((e) => e.name === "p0.png")!;
    firstHash = first.hash;
    await page.evaluate((h) => window.__canvastDebug.libraryOp("note", h, "kept note"), first.hash);
    await page.evaluate((h) => window.__canvastDebug.placeFromLibrary(h), first.hash);
    mkdirSync(join(L, "Copies"));
    cpSync(join(L, "moved", "p0.png"), join(L, "Copies", "p0 copy.png"));
    await expect.poll(() => entries().then((l) => l.find((e) => e.hash.startsWith(`${first.hash}~`))?.name), { timeout: 20_000 }).toBe("p0 copy.png");
    const copy = (await entries()).find((e) => e.hash.startsWith(`${first.hash}~`))!;
    await page.evaluate((h) => window.__canvastDebug.libraryOp("tag", h, "kept tag"), copy.hash);
    await page.evaluate((h) => window.__canvastDebug.placeFromLibrary(h), copy.hash);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    rmSync(join(L, "moved", "p0.png"));
    await expect.poll(() => entries().then((l) => l.find((e) => e.hash === first.hash)?.present), { timeout: 20_000 }).toBe(false);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
  } finally {
    await app.close();
  }
  // Opened again: it is said once; Find moved files asks, then joins them on the copy's file, where it is; no file is moved, renamed or deleted.
  ({ app, page } = await launch(ws, "userdata"));
  try {
    await expect(page.getByText(/in the library as a second item\. Find moved files/)).toBeVisible({ timeout: 30_000 });
    const before = onDisk();
    await command(page, "go.library");
    const ran = page.evaluate(() => window.__canvastDebug.runCommand("library.findMoved", {}, "test"));
    await page.getByTestId("confirm-ok").click({ timeout: 30_000 });
    expect(await ran).toMatchObject({ ok: true });
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    const after = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => ({ entries: l.entries.map((e) => ({ hash: e.hash, name: e.name, tags: e.tags ?? [], note: e.note ?? "", present: e.present, instances: e.instances })), missing: l.missing.length })));
    const joined = after.entries.filter((e) => e.hash.startsWith(firstHash));
    expect(joined).toEqual([{ hash: firstHash, name: "p0 copy.png", tags: ["kept-tag"], note: "kept note", present: true, instances: 2 }]);
    expect(after.missing).toBe(0);
    expect(onDisk()).toEqual(before);
  } finally {
    await app.close();
  }
});

test("a file past what the page can hold (300 MiB): imported by the button, hidden and shown again, kept in a backup and brought back, every time the same bytes", async () => {
  const ws = tempDir("canvast-ws-");
  const hugeAt = (path: string, seed: number): string => {
    // (mostly a hole: no disk used; its first and last bytes say which file it is)
    const mark = Buffer.alloc(4096, seed);
    writeFileSync(path, mark);
    truncateSync(path, 300 * 2 ** 20);
    appendFileSync(path, mark);
    return path;
  };
  const shaOf = (path: string): Promise<string> => new Promise((done, fail) => {
    const h = createHash("sha256");
    createReadStream(path).on("data", (c) => h.update(c)).on("end", () => done(h.digest("hex"))).on("error", fail);
  });
  const source = hugeAt(join(tempDir("canvast-src-"), "huge_scan.tif"), 7);
  const want = await shaOf(source);
  const size = statSync(source).size;
  let { app, page } = await launch(ws);
  const listing = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, !!e.hidden, e.present, e.size, e.hash])));
  const hid = (op: "set" | "check", pw: string) => page.evaluate(([o, p]) => window.__canvastDebug.hiddenOp(o as "set", p), [op, pw] as const);
  const hide = (v: string) => page.evaluate(([h, x]) => window.__canvastDebug.libraryOp("hide", h!, x!), [want, v] as const);
  const flush = () => page.evaluate(() => window.__canvastDebug.flushStorage());
  const inLibrary = () => files(ws).filter((f) => f.startsWith("library/") && !/\.tmp-/.test(f));
  const sealed = () => files(ws).filter((f) => f.startsWith(".hidden/"));
  const item = ["huge_scan.tif", false, true, size, want];
  try {
    // Imported by the button: copied into the folder, the first write's temporary file gone; the same content again adds nothing.
    await command(page, "go.library");
    await page.getByTestId("assets-import-input").setInputFiles(source);
    await expect.poll(listing, { timeout: 60_000 }).toEqual([item]);
    await expect.poll(inLibrary).toHaveLength(1);
    const placed = inLibrary()[0]!;
    expect(await shaOf(join(ws, placed))).toBe(want);
    await page.getByTestId("assets-import-input").setInputFiles(source);
    await page.waitForTimeout(3000);
    // (the same content again: it is copied a part at a time to be proven, and that copy goes when the hash says it is not new)
    await expect.poll(() => files(ws).filter((f) => f.startsWith("library/")), { timeout: 60_000 }).toEqual([placed]);

    // Hidden: sealed where nothing readable is left, in the same format the outside tool opens, whole and a chunk at a time.
    expect(await hid("set", "pw")).toEqual({ ok: true, state: "open" });
    await hide("1");
    await flush();
    await expect.poll(() => [inLibrary().length, sealed().length], { timeout: 90_000 }).toEqual([0, 1]);
    const onDisk = join(ws, sealed()[0]!);
    expect(statSync(onDisk).size).toBeGreaterThan(size);
    expect(readFileSync(onDisk).subarray(0, 8).toString()).toBe("CVSTHID2");
    expect(readFileSync(onDisk).includes(Buffer.alloc(4096, 7))).toBe(false);
    const { decryptHidden } = (await import(join(process.cwd(), "scripts/hidden-items.mjs"))) as { decryptHidden: (ws: string, out: string, pw: string, o?: { flat?: boolean; largeFrom?: number }) => Promise<number> };
    for (const largeFrom of [2 ** 30, 2 ** 20]) {
      const out = tempDir("canvast-out-");
      await decryptHidden(ws, out, "pw", { flat: true, largeFrom });
      const got = readdirSync(out).filter((n) => n.endsWith(".tif"));
      expect(got).toHaveLength(1);
      expect(await shaOf(join(out, got[0]!))).toBe(want);
      expect(readdirSync(out).filter((n) => n.startsWith(".opening-"))).toEqual([]);
    }
  } finally {
    await app.close();
  }
  // After a restart, opened with the password: the sealed file holds it; the file back in the library is the same bytes, the sealed one gone.
  ({ app, page } = await launch(ws));
  try {
    expect(await hid("check", "pw")).toMatchObject({ ok: true });
    await expect.poll(listing, { timeout: 60_000 }).toEqual([["huge_scan.tif", true, true, size, want]]);
    await hide("");
    await flush();
    await expect.poll(() => [inLibrary().length, sealed().length], { timeout: 90_000 }).toEqual([1, 0]);
    expect(await shaOf(join(ws, inLibrary()[0]!))).toBe(want);
    // A backup holds it: written where the person chose (tests name the place), a ZIP past 300 MiB that comes back whole in another workspace.
    await page.getByTestId("view-canvas").click();
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-export-full").click();
    await page.getByTestId("choose-ok").click(); // (the passwords and privacy settings: left out)
    await expect(page.getByTestId("toast")).toContainText(/Exported|Export failed/, { timeout: 150_000 });
    await expect(page.getByTestId("toast")).toContainText(/Exported/);
  } finally {
    await app.close();
  }
  const backup = join(`${ws}-exports`, readdirSync(`${ws}-exports`).find((n) => n.endsWith(".canvast"))!);
  expect(statSync(backup).size).toBeGreaterThan(size);
  const ws2 = tempDir("canvast-ws-");
  ({ app, page } = await launch(ws2));
  try {
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.session().tree?.length ?? 0)).toBe(1);
    await page.getByTestId("save-status").click();
    await page.getByTestId("set-import-input").setInputFiles(backup);
    await importMode(page);
    await Promise.all([page.waitForEvent("load", { timeout: 120_000 }), page.getByTestId("confirm-ok").click({ timeout: 120_000 })]);
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 30_000 });
    await expect.poll(listing, { timeout: 60_000 }).toEqual([item]);
    const back = files(ws2).filter((f) => f.startsWith("library/") && !/\.tmp-/.test(f));
    expect(back).toHaveLength(1);
    expect(await shaOf(join(ws2, back[0]!))).toBe(want);
  } finally {
    await app.close();
  }
});

test("an item's file saved again outside the app, of any kind (a painting in its own program): the item and its pictures on the canvas follow the new version, its note kept, nothing shown as missing", async () => {
  const ws = tempDir("canvast-ws-");
  const bytes = (n: number, seed: number): Buffer => Buffer.from(Array.from({ length: n }, (_, i) => (i * 31 + seed * 7) % 251));
  let { app, page } = await launch(ws);
  const listing = () =>
    page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => ({ name: e.name, hash: e.hash, present: e.present, instances: e.instances, note: e.note ?? "" }))));
  const placed = () => page.evaluate(() => (window.__canvastDebug.objects() as unknown as Array<{ assetId?: string }>).map((o) => o.assetId));
  let file = "";
  try {
    await page.getByTestId("import-input").setInputFiles({ name: "study.kra", mimeType: "application/octet-stream", buffer: bytes(4000, 1) });
    await expect.poll(async () => (await listing()).length).toBe(1);
    const [first] = await listing();
    await page.evaluate((h) => window.__canvastDebug.libraryOp("note", h, "keep me"), first!.hash);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    file = files(ws).find((f) => f.startsWith("library/") && f.endsWith(".kra"))!;
    expect(file).toBeTruthy();
    // (open in the Library's viewer meanwhile)
    await command(page, "go.library");
    await page.getByTestId("asset-card").dblclick();
    await expect(page.getByTestId("slide-view")).toBeVisible();
    // Saved again by its program while the app runs (a new size): the same item follows it, on the canvas too.
    await page.waitForTimeout(2000); // (a save a moment after the app's own writes, not in the same batch of the folder's changes)
    writeFileSync(join(ws, file), bytes(5200, 2));
    await expect.poll(async () => (await listing()).map((e) => [e.name, e.present, e.instances, e.note, e.hash !== first!.hash]), { timeout: 15_000 }).toEqual([["study.kra", true, 1, "keep me", true]]);
    const [second] = await listing();
    expect(await placed()).toEqual([second!.hash]);
    await page.waitForTimeout(1000);
    await expect(page.getByTestId("slide-view"), "the viewer stays open, on the new version").toBeVisible();
    // Saved again at the same size: told apart by its content.
    await page.waitForTimeout(2000);
    writeFileSync(join(ws, file), bytes(5200, 3));
    await expect.poll(async () => (await listing()).map((e) => [e.present, e.hash !== second!.hash]), { timeout: 15_000 }).toEqual([[true, true]]);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
  } finally {
    await app.close();
  }
  // Saved again while the app is closed: followed at the next start.
  writeFileSync(join(ws, file), bytes(6100, 4));
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(async () => (await listing()).map((e) => [e.name, e.present, e.instances, e.note]), { timeout: 15_000 }).toEqual([["study.kra", true, 1, "keep me"]]);
    const [third] = await listing();
    expect(await placed()).toEqual([third!.hash]);
    expect(readFileSync(join(ws, file)).length, "the file is the one saved, untouched").toBe(6100);
  } finally {
    await app.close();
  }
});

test("a note saved in the notes editor is written over its own file (same name, same place) and its item follows it", async () => {
  const ws = tempDir("canvast-ws-");
  const { app, page } = await launch(ws);
  try {
    await page.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (the name it has: Name from title is notes.spec's)
    await command(page, "go.library");
    await page.getByTestId("assets-import-input").setInputFiles({ name: "todo.md", mimeType: "text/markdown", buffer: Buffer.from("# Todo\n") });
    await expect(page.getByTestId("asset-card")).toHaveCount(1);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    const file = files(ws).find((f) => f.startsWith("library/") && f.endsWith(".md"))!;
    await page.getByTestId("asset-card").dblclick();
    await page.getByTestId("note-editor").locator(".cm-line.me-h1").first().click();
    await page.keyboard.press("End");
    await page.keyboard.type(" today");
    await page.keyboard.press("Control+s");
    await expect(page.getByTestId("assets-status")).toContainText("Saved “todo.md”");
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(readFileSync(join(ws, file), "utf8")).toContain("# Todo today");
    expect(files(ws).filter((f) => f.startsWith("library/"))).toEqual([file]);
    await expect(page.getByTestId("asset-card")).toHaveCount(1);
    // Its properties written in another app (as Obsidian does): read into its item, its tags and fields.
    await page.waitForTimeout(2000); // (a save a moment after the app's own writes)
    writeFileSync(join(ws, file), "---\ntags: [plans]\nowner: Ana\n---\n# Todo today\n\nAdded elsewhere.\n");
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, e.tags ?? [], e.fields ?? []]))), { timeout: 15_000 }).toEqual([["todo.md", ["plans"], [{ key: "owner", value: "Ana" }]]]);
    await expect(page.getByTestId("note-editor").locator(".cm-content"), "nothing was typed here: the open note shows the other app's words").toContainText("Added elsewhere.");
    // A tag taken out of the file there (Write note properties off, the default): it leaves the library too; one given only here stays (B93).
    await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => window.__canvastDebug.libraryOp("tag", l.entries[0]!.hash, "mine")));
    await page.waitForTimeout(2000);
    writeFileSync(join(ws, file), "---\nowner: Ana\n---\n# Todo today\n\nAdded elsewhere.\n");
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, e.tags ?? [], e.fields ?? []]))), { timeout: 15_000 }).toEqual([["todo.md", ["mine"], [{ key: "owner", value: "Ana" }]]]);
    await page.getByTestId("note-editor").locator(".cm-line.me-h1").first().click();
    await page.keyboard.press("End");
    // Closing the window with changes not saved asks first; Save them saves, then the window closes.
    await page.keyboard.type(" and tomorrow");
    const closed = app.waitForEvent("close");
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());
    await expect(page.getByTestId("choose-dialog")).toContainText("has changes that are not saved");
    await page.getByTestId("choose-dialog").getByRole("button", { name: "Go on" }).click(); // (Save them is chosen first)
    await closed;
    expect(readFileSync(join(ws, file), "utf8")).toMatch(/^---\nowner: Ana\n---\n# Todo today and tomorrow\n\nAdded elsewhere\./); // (its properties kept, and the words of the other app: the open note had taken them in)
  } finally {
    await app.close().catch(() => undefined);
  }
});

test("while the app runs it follows the folder: a canvas file renamed by hand, a file dropped into library/, another device's edits (loaded again), both sides' edits (a conflict copy) and a canvas copied in from another workspace", async () => {
  const ws = tempDir("canvast-ws-");
  const a = await launch(ws, "device-a");
  let b: Awaited<ReturnType<typeof launch>> | null = null;
  let shade = 0;
  const add = async (p: Page, n: number): Promise<void> => {
    const before = (await p.evaluate(() => window.__canvastDebug.objects().length));
    for (let i = 0; i < n; i++) {
      const v = 10 + 20 * shade++;
      await p.getByTestId("import-input").setInputFiles({ name: `p${v}.png`, mimeType: "image/png", buffer: makePng(2, 2, () => [v, v, v, 255]) });
    }
    await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().length)).toBe(before + n);
  };
  const tree = (p: Page) => p.evaluate(() => window.__canvastDebug.session().tree?.map((x) => [x.name, x.canvases.map((c) => c.name)]) ?? []);
  try {
    await expect.poll(async () => (await tree(a.page)).length).toBe(1);
    const t = await a.page.evaluate(() => window.__canvastDebug.session().tree!);
    await a.page.evaluate(([bid, cid]) => window.__canvastDebug.workspaceOp("renameBoard", bid, "Sketches").then(() => window.__canvastDebug.workspaceOp("renameCanvas", cid, "Characters")), [t[0]!.id, t[0]!.canvases[0]!.id] as [string, string]);
    await add(a.page, 1);
    await a.page.evaluate(() => window.__canvastDebug.flushStorage());

    // By hand, in the file manager (in the app's own folder, but someone may still): the canvas file renamed, a picture dropped into a new folder of library/.
    renameSync(join(ws, `${B}sketches/characters.cvst`), join(ws, `${B}sketches/Heroes.cvst`));
    mkdirSync(join(ws, "library/drops"));
    mkdirSync(join(ws, "library/.obsidian")); // (another app's own folder: never taken into the library)
    writeFileSync(join(ws, "library/.obsidian/app.json"), "{}");
    writeFileSync(join(ws, "library/drops/New One.png"), makePng(2, 2, () => [5, 200, 5, 255]));
    await expect.poll(() => tree(a.page), { timeout: 10_000 }).toEqual([["Sketches", ["Heroes"]]]);
    await expect.poll(() => a.page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.name === "New One.png").map((e) => l.folders.find((f) => f.id === e.folderIds?.[0])?.name))), { timeout: 10_000 }).toEqual(["drops"]);
    expect(await a.page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.name === "app.json").length))).toBe(0);
    await a.page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(files(ws).filter((f) => f.endsWith(".cvst"))).toEqual([`${B}sketches/heroes.cvst`]);

    // Another device on the same folder at the same time: its saved edits are loaded again on this one (no edits here).
    b = await launch(ws, "device-b");
    await expect.poll(() => b!.page.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
    await add(b.page, 2);
    await b.page.evaluate(() => window.__canvastDebug.flushStorage());
    await expect.poll(() => a.page.evaluate(() => window.__canvastDebug.objects().length), { timeout: 10_000 }).toBe(3);
    const savedByB = readFileSync(join(ws, `${B}sketches/heroes.cvst`)); // (device B's version: kept for the sync tool's copy below)

    // Both edit before either file is written: this device keeps the folder's version, and its own as a conflict copy.
    await add(a.page, 1);
    await add(b.page, 1);
    await b.page.evaluate(() => window.__canvastDebug.flushStorage());
    await expect.poll(async () => (await tree(a.page)).map(([n, cs]) => [n, (cs as string[]).map((c) => c.replace(/\(conflict [^)]*\)/, "(conflict)"))]), { timeout: 10_000 }).toEqual([["Sketches", ["Heroes", "Heroes (conflict)"]]]);
    await expect.poll(() => a.page.evaluate(() => window.__canvastDebug.objects().length)).toBe(4); // (the folder's version: 3 + device B's one)

    // A sync tool kept two versions of the canvas file: device B's beside the canvas's own. Device B (whose edits it holds) makes it a
    // canvas of its own at once; device A waits (so they do not both). A copy the same as the canvas's file only goes, into .trash/.
    await b.page.evaluate(() => window.__canvastDebug.flushStorage());
    await a.page.evaluate(() => window.__canvastDebug.flushStorage());
    writeFileSync(join(ws, `${B}sketches/heroes (1).cvst`), savedByB);
    writeFileSync(join(ws, `${B}sketches/heroes (2).cvst`), readFileSync(join(ws, `${B}sketches/heroes.cvst`)));
    const names = (p: Page) => tree(p).then((t) => t.flatMap(([, cs]) => (cs as string[]).map((c) => c.replace(/\(conflict from sync [^)]*\)/, "(sync)").replace(/\(conflict [^)]*\)/, "(conflict)"))));
    for (const p of [b.page, a.page]) await expect.poll(() => names(p), { timeout: 15_000 }).toEqual(["Heroes", "Heroes (conflict)", "Heroes (sync)"]);
    await expect.poll(() => files(ws).filter((f) => f.startsWith(`${B}sketches/heroes (`)), { timeout: 10_000 }).toEqual([]);
    expect(files(ws).filter((f) => f.startsWith(".trash/") && f.endsWith(".cvst"))).toHaveLength(2);
    const synced = files(ws).find((f) => /sketches\/heroes-conflict_from_sync.*\.cvst$/.test(f))!;
    expect((JSON.parse(readFileSync(join(ws, synced), "utf8")) as { objects: unknown[] }).objects).toHaveLength(3); // (device B's version: 3 objects)

    // A canvas file copied in from another workspace (an id this one never had): a canvas of its own, named after its file (B92).
    const own = readFileSync(join(ws, synced), "utf8");
    const id = /"id":"([0-9a-f]{32})"/.exec(own)![1]!;
    writeFileSync(join(ws, `${B}sketches/From the studio.cvst`), own.split(id).join("0123456789abcdef0123456789abcdef"));
    for (const p of [b.page, a.page]) await expect.poll(() => names(p), { timeout: 15_000 }).toEqual(["Heroes", "Heroes (conflict)", "Heroes (sync)", "From the studio"]);
    await expect.poll(() => files(ws).filter((f) => f.startsWith(`${B}sketches/`) && f.toLowerCase().includes("studio")).length, { timeout: 10_000 }).toBe(1);
  } finally {
    await b?.app.close();
    await a.app.close();
  }
});

test("custom thumbnails in the workspace folder: an uploaded one in .canvast/thumbnails/, sealed into .hidden/thumbnails/ when its item is hidden, readable again when it is shown", async () => {
  const ws = tempDir("canvast-ws-");
  const { app, page } = await launch(ws);
  try {
    await page.getByTestId("import-input").setInputFiles({ name: "notes.xyz", mimeType: "application/octet-stream", buffer: Buffer.from("not a picture") });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(1);
    const hash = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries[0]!.hash));
    expect((await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"))).ok).toBe(true);
    await command(page, "go.library");
    await page.locator(`[data-testid="asset-card"][data-hash="${hash}"]`).click();
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      (async () => {
        await page.getByTestId("asset-thumb").click();
        await page.getByRole("radio", { name: /Upload a picture/ }).check();
        await page.getByTestId("choose-ok").click();
      })(),
    ]);
    await chooser.setFiles({ name: "cover.png", mimeType: "image/png", buffer: makePng(40, 30, () => [200, 40, 40, 255]) });
    const inDir = (d: string) => (existsSync(join(ws, d)) ? readdirSync(join(ws, d)).filter((f) => !f.includes(".tmp-")) : []); // (not one still being written)
    await expect.poll(() => inDir(".canvast/thumbnails").length).toBe(1);
    expect(inDir(".canvast/thumbnails")[0]).toMatch(/^[0-9a-f]{64}\.webp$/);
    const thumbName = inDir(".canvast/thumbnails")[0]!;
    const webp = readFileSync(join(ws, ".canvast/thumbnails", thumbName));
    // Hidden: the thumbnail goes with it, sealed; nothing readable of it is left.
    await page.getByTestId("asset-hide").click();
    await expect.poll(() => inDir(".hidden/thumbnails").length).toBe(1);
    expect(inDir(".canvast/thumbnails")).toEqual([]);
    expect(readFileSync(join(ws, ".hidden/thumbnails", inDir(".hidden/thumbnails")[0]!)).includes(webp.subarray(12, 40))).toBe(false);
    // Outside the app, the tool writes it out with the hidden items (thumbnails/<hash>.webp).
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    const { decryptHidden } = (await import(join(process.cwd(), "scripts/hidden-items.mjs"))) as { decryptHidden: (ws: string, out: string, pw: string) => Promise<number> };
    await decryptHidden(ws, `${ws}-out`, "pw");
    expect(readFileSync(join(`${ws}-out`, "thumbnails", thumbName)).equals(webp)).toBe(true);
    // Shown again (from hidden mode): readable again.
    await page.getByTestId("assets-search").fill("hidden:");
    await page.getByTestId("prompt-input").fill("pw");
    await page.getByTestId("prompt-ok").click();
    await page.locator(`[data-testid="asset-card"][data-hash="${hash}"]`).click();
    await page.getByTestId("asset-hide").click();
    await expect.poll(() => inDir(".canvast/thumbnails").length).toBe(1);
    expect(inDir(".hidden/thumbnails")).toEqual([]);
  } finally {
    await app.close();
  }
});

test("a workspace folder renamed onto the path of another opened before reads none of that one's cache: its own library, its hidden items, nothing of the other written", async () => {
  const base = tempDir("canvast-ren-");
  const [a, b] = [join(base, "main"), join(base, "other")];
  mkdirSync(a);
  mkdirSync(b);
  const mine = makePng(3, 2, () => [220, 30, 30, 255]);
  const secret = makePng(2, 2, () => [30, 220, 30, 255]);
  const theirs = makePng(2, 3, () => [30, 30, 220, 255]);
  const sha = (x: Buffer) => createHash("sha256").update(x).digest("hex");
  const names = (page: Page) => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, !!e.hidden]).sort()));
  // The other workspace, opened here once with an item of its own (this device's cache of it is kept by the app), then deleted.
  let { app, page } = await launch(b, "device");
  try {
    await page.getByTestId("import-input").setInputFiles({ name: "theirs.png", mimeType: "image/png", buffer: theirs });
    await expect.poll(() => names(page)).toEqual([["theirs.png", false]]);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
  } finally {
    await app.close();
  }
  rmSync(b, { recursive: true });
  ({ app, page } = await launch(a, "device-a"));
  try {
    await page.getByTestId("import-input").setInputFiles([{ name: "mine.png", mimeType: "image/png", buffer: mine }, { name: "secret.png", mimeType: "image/png", buffer: secret }]);
    await expect.poll(() => names(page)).toHaveLength(2);
    await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"));
    await page.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, "1"), sha(secret));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
  } finally {
    await app.close();
  }
  // The main workspace renamed to the deleted one's name, and opened on the device that knew the other.
  renameSync(a, b);
  renameSync(`${a}-device-a`, `${b}-device-a`); // (not used: the device of the other is)
  ({ app, page } = await launch(b, "device"));
  try {
    // (read again from the folder, as on a new device: the hidden item comes from its sealed index once the password is given)
    await expect.poll(() => names(page), { timeout: 15_000 }).toEqual([["mine.png", false]]);
    expect((await page.evaluate(() => window.__canvastDebug.hiddenOp("check", "pw"))).ok).toBe(true);
    await expect.poll(() => names(page), { timeout: 15_000 }).toEqual([["mine.png", false], ["secret.png", true]]);
    expect(await page.evaluate((h) => window.__canvastDebug.originalBytes(h), sha(secret))).toEqual(Array.from(secret));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    // Nothing of the other was written into it.
    expect(files(b).some((f) => readFileSync(join(b, f)).toString("latin1").includes(sha(theirs)))).toBe(false);
  } finally {
    await app.close();
  }
});

test("hidden items' files are kept in their library folders inside .hidden/, the folders' names encrypted: a rename or a move renames, never encrypts again", async () => {
  const ws = tempDir("canvast-ws-");
  const art = makePng(3, 3, () => [120, 30, 200, 255]);
  const hash = createHash("sha256").update(art).digest("hex");
  const { app, page } = await launch(ws);
  const lib = (...a: Parameters<typeof window.__canvastDebug.libraryOp>) => page.evaluate((a) => window.__canvastDebug.libraryOp(...a), a);
  const flush = () => page.evaluate(() => window.__canvastDebug.flushStorage());
  const sealed = () => files(ws).filter((f) => f.startsWith(".hidden/") && !f.startsWith(".hidden/thumbnails/"));
  type Tool = { decryptHidden: (ws: string, out: string, pw: string) => Promise<number> };
  const { decryptHidden } = (await import(join(process.cwd(), "scripts/hidden-items.mjs"))) as Tool;
  let studySeg = "";
  let studyAt = "";
  try {
    await page.getByTestId("import-input").setInputFiles({ name: "Study.png", mimeType: "image/png", buffer: art });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(1);
    expect((await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"))).ok).toBe(true);
    await lib("createFolder", "fa", "Hidden Art");
    await lib("createFolder", "fi", "Items", "fa");
    await lib("file", hash, "fi");
    await lib("hide", hash, "1");
    await flush();
    // In its folders, each name encrypted: nothing of "Hidden Art" or "Items" is readable in a path.
    const [first] = sealed();
    expect(sealed()).toHaveLength(1);
    expect(first).toMatch(/^\.hidden\/[a-z2-7]{26,}\/[a-z2-7]{26,}\/[a-z2-7]{26,}$/);
    expect(first).not.toMatch(/art|items|study/i);
    studySeg = first!.split("/").pop()!; // ("Study.png", encrypted)
    const bytes = readFileSync(join(ws, first!));
    // The folder renamed: only its folder is renamed; the file is the same bytes (a sync tool sees a rename).
    await lib("renameFolder", "fi", "Pieces");
    await flush();
    await expect.poll(() => sealed()[0]).not.toBe(first);
    const renamed = sealed()[0]!;
    expect(renamed.split("/")[1]).toBe(first!.split("/")[1]);
    expect(renamed.split("/").pop()).toBe(first!.split("/").pop());
    expect(readFileSync(join(ws, renamed)).equals(bytes)).toBe(true);
    expect(existsSync(join(ws, ...first!.split("/").slice(0, 3)))).toBe(false); // (the old folder is gone)
    // Outside the app, the tool writes the tree and the names the folders and files say (nothing but its hash is inside the file).
    expect(await decryptHidden(ws, `${ws}-out`, "pw")).toBe(1);
    expect(readFileSync(join(`${ws}-out`, "Hidden Art", "Pieces", "Study.png")).equals(art)).toBe(true);
    // Filed in the parent folder: the file moves up, the emptied folder goes.
    await lib("file", hash, "fa");
    await flush();
    await expect.poll(() => sealed()[0]).toMatch(/^\.hidden\/[a-z2-7]{26,}\/[a-z2-7]{26,}$/);
    expect(readFileSync(join(ws, sealed()[0]!)).equals(bytes)).toBe(true);
    expect(existsSync(join(ws, ...renamed.split("/").slice(0, 3)))).toBe(false);
    // Renamed: only its file is renamed. A note: only the sealed index changes, never the file (a sync tool uploads nothing big).
    const before = sealed()[0]!;
    await lib("rename", hash, "Study Final.png");
    await flush();
    await expect.poll(() => sealed()[0]).not.toBe(before);
    expect(readFileSync(join(ws, sealed()[0]!)).equals(bytes)).toBe(true);
    const at = sealed()[0]!;
    studyAt = at;
    const mtime = statSync(join(ws, at)).mtimeMs;
    await lib("note", hash, "a note about it");
    await flush();
    expect([sealed()[0], statSync(join(ws, at)).mtimeMs]).toEqual([at, mtime]);
    // A name too long to encrypt into a file name: a short one, with the name sealed in a `.name` beside it; the tool reads it back.
    const longName = `${"Long reference sheet ".repeat(9)}.png`;
    const other = makePng(2, 2, () => [10, 200, 200, 255]);
    await page.getByTestId("import-input").setInputFiles({ name: longName, mimeType: "image/png", buffer: other });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(2);
    await lib("hide", createHash("sha256").update(other).digest("hex"), "1");
    await flush();
    const longFile = sealed().find((f) => /\/0[a-z2-7]+$/.test(f));
    expect(longFile, "a short name for it").toBeTruthy();
    expect(existsSync(join(ws, `${longFile}.name`))).toBe(true);
    expect(await decryptHidden(ws, `${ws}-long`, "pw")).toBe(2);
    expect(readFileSync(join(`${ws}-long`, longName)).equals(other)).toBe(true);
  } finally {
    await app.close();
  }
  // Renamed and moved outside the app (a file manager, a sync tool): to the top, under another (encrypted) name it had before. Found
  // by the hash inside it; its name and folder are taken from its place.
  const elsewhere = `.hidden/${studySeg}`;
  renameSync(join(ws, studyAt), join(ws, elsewhere));
  const again = await launch(ws);
  try {
    expect((await again.page.evaluate(() => window.__canvastDebug.hiddenOp("check", "pw"))).ok).toBe(true);
    const item = () => again.page.evaluate((h) => window.__canvastDebug.assetListing().then((l) => { const e = l.entries.find((x) => x.hash === h); return e ? [e.name, e.folderIds?.length ?? 0, e.present] : null; }), hash);
    await expect.poll(item, { timeout: 40_000 }).toEqual(["Study.png", 0, true]);
    expect(await again.page.evaluate((h) => window.__canvastDebug.originalBytes(h), hash)).toEqual(Array.from(art));
  } finally {
    await again.app.close();
  }
});

test("the library's files in .canvast/library/ deleted by hand: nothing is taken as erased, and this device's copy writes them all back", async () => {
  const ws = tempDir("canvast-ws-");
  const pics = [1, 2, 3].map((k) => makePng(k + 1, 2, () => [k * 60, 40, 90, 255]));
  let { app, page } = await launch(ws);
  const parts = () => (existsSync(join(ws, ".canvast/library")) ? readdirSync(join(ws, ".canvast/library")).sort() : []);
  let before: string[] = [];
  try {
    await page.getByTestId("import-input").setInputFiles(pics.map((buffer, k) => ({ name: `pic_${k}.png`, mimeType: "image/png", buffer })));
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length)), { timeout: 20_000 }).toBe(3);
    await page.evaluate((h) => window.__canvastDebug.libraryOp("note", h, "kept note"), createHash("sha256").update(pics[0]!).digest("hex"));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    before = parts();
    expect(before).toContain("index.json");
  } finally {
    await app.close();
  }
  rmSync(join(ws, ".canvast/library"), { recursive: true });
  rmSync(join(ws, ".canvast/library.json"), { force: true }); // (the copy a small library also has: gone too, the worst case)
  ({ app, page } = await launch(ws));
  try {
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await expect.poll(parts, { timeout: 15_000 }).toEqual(before);
    const listing = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, e.state, e.note ?? ""]).sort()));
    expect(listing).toEqual([["pic_0.png", "active", "kept note"], ["pic_1.png", "active", ""], ["pic_2.png", "active", ""]]);
    expect(parts().filter((n) => n.startsWith("items-")).map((n) => readFileSync(join(ws, ".canvast/library", n), "utf8")).join("")).toContain("kept note");
  } finally {
    await app.close();
  }
});

test("the library's files split another way (Settings > Storage, Library files): 16 or 4,096 parts, read back the same, kept by the workspace", async () => {
  const ws = tempDir("canvast-ws-");
  const pics = [1, 2, 3, 4, 5].map((k) => makePng(k + 1, 3, () => [k * 40, 120, 60, 255]));
  let { app, page } = await launch(ws);
  const parts = () => readdirSync(join(ws, ".canvast/library")).filter((n) => n.startsWith("items-")).map((n) => n.slice(6, -5));
  const index = () => JSON.parse(readFileSync(join(ws, ".canvast/library/index.json"), "utf8")) as { version: number; split?: number; parts: string[] };
  const listing = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, e.state]).sort()));
  const choose = async (split: string): Promise<void> => {
    await page.getByTestId("view-settings").click();
    await page.getByRole("tab", { name: /Storage/ }).click();
    await page.getByTestId("set-library-split").selectOption(split);
    await page.getByTestId("confirm-ok").click();
    await page.evaluate(() => window.__canvastDebug.flushStorage());
  };
  let before: unknown;
  try {
    await page.getByTestId("import-input").setInputFiles(pics.map((buffer, k) => ({ name: `P${k}.png`, mimeType: "image/png", buffer })));
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length))).toBe(5);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    before = await listing();
    expect(parts().every((k) => k.length === 2)).toBe(true);
    await choose("1");
    await expect.poll(() => parts().every((k) => k.length === 1)).toBe(true);
    expect(index()).toMatchObject({ version: 4, split: 1 });
    expect(index().parts.sort()).toEqual(parts().sort());
    expect(await listing()).toEqual(before);
  } finally {
    await app.close();
  }
  // Started again: the workspace keeps its split, nothing is taken as erased; then 4,096.
  ({ app, page } = await launch(ws));
  try {
    await expect.poll(listing).toEqual(before);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    expect(parts().every((k) => k.length === 1)).toBe(true);
    await choose("3");
    await expect.poll(() => parts().every((k) => k.length === 3)).toBe(true);
    expect(index()).toMatchObject({ version: 4, split: 3 });
    expect(await listing()).toEqual(before);
  } finally {
    await app.close();
  }
});

test("working copies no workspace names any more, untouched for a month, are removed at start-up; the open one's are kept", async () => {
  const ws = tempDir("canvast-ws-");
  const data = `${ws}-userdata`;
  const old = new Date(Date.now() - 40 * 24 * 3600_000);
  mkdirSync(join(data, "Partitions", "ws-0123456789abcdef01234567"), { recursive: true });
  writeFileSync(join(data, "Partitions", "ws-0123456789abcdef01234567", "x"), "old");
  mkdirSync(join(data, "library-db"), { recursive: true });
  writeFileSync(join(data, "library-db", "0123456789abcdef01234567.sqlite"), "old");
  mkdirSync(join(data, "Partitions", "ws-fresh00000000000000000000"), { recursive: true }); // (recent: kept, it may be in use)
  utimesSync(join(data, "Partitions", "ws-0123456789abcdef01234567"), old, old);
  utimesSync(join(data, "library-db", "0123456789abcdef01234567.sqlite"), old, old);
  const { app, page } = await launch(ws);
  try {
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await expect.poll(() => existsSync(join(data, "Partitions", "ws-0123456789abcdef01234567")), { timeout: 15_000 }).toBe(false);
    expect(existsSync(join(data, "library-db", "0123456789abcdef01234567.sqlite"))).toBe(false);
    expect(existsSync(join(data, "Partitions", "ws-fresh00000000000000000000"))).toBe(true);
    const own = (JSON.parse(readFileSync(join(data, "partitions.json"), "utf8")) as Record<string, { partition: string }>)[ws]!.partition.slice("persist:".length);
    expect(existsSync(join(data, "Partitions", own))).toBe(true);
  } finally {
    await app.close();
  }
});

test("a note's pictures are found by their files: pasted ones (the disk's name not the item's), one added from outside, a copy; written from the library's root", async () => {
  const ws = tempDir("cv-note-pics-");
  const { app, page } = await launch(ws);
  const words = page.getByTestId("note-editor").locator(".cm-content").first();
  const shown = () => words.locator(".me-media img").evaluateAll((l) => l.map((i) => (i as HTMLImageElement).naturalWidth > 0));
  const entry = (name: string) => page.locator(`[data-testid="asset-card"][data-name="${name}"]`).first();
  const png = (seed: number): Buffer => makePng(6, 4, () => [seed, 90, 40, 255]);
  await page.evaluate(() => window.__canvastDebug.setSetting("notes.nameFromTitle", false)); // (the name it has: Name from title is notes.spec's)
  await command(page, "go.library");
  await page.getByTestId("assets-import-input").setInputFiles({ name: "note.md", mimeType: "text/markdown", buffer: Buffer.from("# Note\n\nWords.\n") });
  await entry("note.md").dblclick();
  await expect(words.locator(".cm-line.me-h1")).toHaveText("Note");
  // Pasted, as from another program: one picture each, named as the disk cannot name them.
  const names = ["image.png", "image.png", "photo (1).png", "my cat.png"];
  for (const [i, name] of names.entries()) {
    await words.locator(".cm-line.me-h1").click();
    await words.evaluate((el, [bytes, name]) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(bytes as number[])], name as string, { type: "image/png" }));
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, [[...png(10 + i)], name] as const);
    await expect(words.locator(".me-media img")).toHaveCount(i + 1);
  }
  await page.keyboard.press("Control+s");
  await expect.poll(() => readFileSync(join(ws, "library/notes/note.md"), "utf8")).toContain("](images/my%20cat.png)");
  expect(readFileSync(join(ws, "library/notes/note.md"), "utf8"), "the heading stays a heading: a picture goes on a line of its own").toMatch(/^# Note\n\n!\[/);
  expect(files(ws).filter((f) => f.startsWith("library/images/"))).toHaveLength(4); // (each stored once)
  await page.getByTestId("slide-view").locator('[data-act="close"]').click();
  await entry("note.md").waitFor();
  await page.waitForTimeout(300);
  await page.locator('[data-testid="asset-card"][data-name="note.md"]').first().dblclick();
  await expect.poll(shown).toEqual([true, true, true, true]);
  await page.getByTestId("slide-view").locator('[data-act="close"]').click();
  // One of its pictures changed outside the app: the note's thumbnail in the Library is made again with it (B95).
  const noteThumb = () => page.evaluate(async () => {
    const h = (await window.__canvastDebug.assetListing()).entries.find((e) => e.name === "note.md")!.hash;
    return (await window.__canvastDebug.thumbRecords()).find((t) => t.hash === h)?.bytes ?? 0;
  });
  await expect.poll(noteThumb, { timeout: 15_000 }).toBeGreaterThan(0);
  const thumbBefore = await noteThumb();
  await page.waitForTimeout(2000); // (a save a moment after the app's own writes)
  writeFileSync(join(ws, "library/images/my cat.png"), makePng(300, 200, (x, y) => [(x * 7) % 256, (y * 5) % 256, (x * y) % 256, 255]));
  await expect.poll(noteThumb, { timeout: 20_000 }).not.toBe(thumbBefore);
  // From outside the app: however the link is written, and a copy of a file the library has (an item of its own).
  mkdirSync(join(ws, "library/ext"), { recursive: true });
  writeFileSync(join(ws, "library/ext/orig (2).png"), png(90));
  writeFileSync(join(ws, "library/ext/out.md"), "# Out\n\n![a](orig%20(2).png)\n\n![b](<orig (2).png>)\n\n![c](copy.png)\n\n![d](ext/copy.png)\n\n![e](library/ext/copy.png)\n");
  await expect(entry("out.md")).toBeAttached({ timeout: 15_000 });
  // (its folder comes a moment after the item, and its links are read from there)
  await expect.poll(() => page.evaluate(async () => (await window.__canvastDebug.assetListing()).entries.find((e) => e.name === "out.md")?.folderIds?.length ?? 0), { timeout: 15_000 }).toBeGreaterThan(0);
  // (a picture that comes in after it: the open note shows it when it does)
  await entry("out.md").dblclick();
  await expect(words.locator(".me-media.is-missing")).toHaveCount(3);
  writeFileSync(join(ws, "library/ext/copy.png"), png(90));
  await expect.poll(shown, { timeout: 20_000 }).toEqual([true, true, true, true, true]);
  await app.close();
});

test("a file renamed outside the app keeps its place in notes: the links follow, while the app runs and when it was closed", async () => {
  const ws = tempDir("cv-note-rename-");
  let { app, page } = await launch(ws);
  const note = join(ws, "library/ext/n.md");
  mkdirSync(join(ws, "library/ext"), { recursive: true });
  writeFileSync(join(ws, "library/ext/pic_one.png"), makePng(6, 4, () => [70, 90, 40, 255]));
  writeFileSync(note, "# N\n\n![a](pic_one.png)\n\n![[pic_one.png]]\n");
  await command(page, "go.library");
  await expect(page.locator('[data-testid="asset-card"][data-name="n.md"]')).toBeAttached({ timeout: 15_000 });
  // While it runs (a name the disk writes its own way).
  renameSync(join(ws, "library/ext/pic_one.png"), join(ws, "library/ext/Second Name.png"));
  await expect.poll(() => readFileSync(note, "utf8"), { timeout: 15_000 }).toContain("![a](ext/Second%20Name.png)");
  await expect.poll(() => readFileSync(note, "utf8"), { timeout: 15_000 }).toContain("![[Second Name.png]]"); // (the item takes its file's name, and the wikilink follows)
  expect(existsSync(join(ws, "library/ext/Second Name.png"))).toBe(true);
  await app.close();
  // While it is closed.
  renameSync(join(ws, "library/ext/Second Name.png"), join(ws, "library/ext/third.png"));
  ({ app, page } = await launch(ws));
  await expect.poll(() => readFileSync(note, "utf8"), { timeout: 15_000 }).toContain("![a](ext/third.png)");
  expect(readFileSync(note, "utf8")).toContain("![[third.png]]");
  await command(page, "go.library");
  await page.locator('[data-testid="asset-card"][data-name="n.md"]').dblclick();
  const words = page.getByTestId("note-editor").locator(".cm-content").first();
  await expect.poll(() => words.locator(".me-media img").evaluateAll((l) => l.map((i) => (i as HTMLImageElement).naturalWidth > 0))).toEqual([true, true]);
  await app.close();
});

test("the Trash is a state of the library: this workspace's .trash for the mode, in the library's cards, with Restore and Delete permanently in the details", async () => {
  const ws = tempDir("cv-trash-");
  let { app, page } = await launch(ws, "userdata");
  try {
    await command(page, "go.library");
    const png = (seed: number) => makePng(60, 40, () => [seed, 90, 40, 255]);
    await page.getByTestId("assets-import-input").setInputFiles([{ name: "keep.png", mimeType: "image/png", buffer: png(10) }, { name: "gone.png", mimeType: "image/png", buffer: png(60) }, { name: "also.png", mimeType: "image/png", buffer: png(90) }, { name: "secret.png", mimeType: "image/png", buffer: png(120) }, { name: "words.md", mimeType: "text/markdown", buffer: Buffer.from("# Words\n\nA note in the trash.\n") }]);
    await expect.poll(() => files(ws).filter((f) => f.startsWith("library/")).length, { timeout: 15_000 }).toBe(5);
    const hashOf = (n: string) => page.evaluate((n) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === n)!.hash), n);
    const trash = page.locator('[data-scope="trash"]');
    const cards = page.getByTestId("trash-card");
    const libraryCards = page.getByTestId("asset-card");
    const search = page.getByTestId("assets-search");
    const trashedShown = () => files(ws).filter((f) => f.startsWith(".trash/library/")).length;
    const gone = await hashOf("gone.png");
    const also = await hashOf("also.png");
    await page.evaluate((h) => window.__canvastDebug.deleteEverywhere(h), [gone, also]);
    await expect.poll(trashedShown, { timeout: 15_000 }).toBe(2);
    // In place of the grid: only they, the library's cards gone, only Trash lit, its count and size below.
    await trash.click();
    await expect(search).toHaveValue("is:trash");
    await expect(cards).toHaveCount(2);
    await expect(cards.first()).toBeInViewport();
    await expect(libraryCards.filter({ visible: true })).toHaveCount(0);
    await expect(page.locator('[data-scope="trash"].is-active')).toHaveCount(1);
    await expect(page.locator('[data-scope="all"].is-active')).toHaveCount(0);
    await expect(page.getByTestId("assets-count")).toHaveText("2 files in the trash");
    await expect(page.getByTestId("inspector-empty")).toContainText("Select a file");
    // Anything else of the sidebar goes back, and the library is there.
    for (const other of ["unfiled", "all", "favorites"]) {
      await page.locator(`[data-scope="${other}"]`).click();
      await expect(search).toHaveValue("");
      await expect(cards.filter({ visible: true })).toHaveCount(0);
      await trash.click();
      await expect(cards.first()).toBeInViewport();
    }
    await page.locator('[data-scope="all"]').click();
    await expect(libraryCards.first()).toBeInViewport();
    await trash.click();
    await trash.click(); // (this again: out)
    await expect(search).toHaveValue("");
    await expect(libraryCards.first()).toBeInViewport();
    await trash.click();
    // By name, in the box.
    await search.fill("is:trash nothing");
    await expect(page.getByTestId("trash-empty")).toBeVisible();
    await search.fill("is:trash gone");
    await expect(cards).toHaveCount(1);
    await search.fill("is:trash");
    await expect(cards).toHaveCount(2);
    // Picked: the details say so. Restored: its file where it was, its item back, out of the trash.
    await cards.filter({ hasText: "gone.png" }).click();
    await expect(cards.filter({ hasText: "gone.png" })).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("trash-restore").click();
    await expect(cards).toHaveCount(1);
    await expect.poll(() => files(ws).filter((f) => f.startsWith("library/") && f.endsWith("gone.png")).length, { timeout: 15_000 }).toBe(1);
    await expect.poll(() => page.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.some((e) => e.hash === h && e.present)), gone), { timeout: 15_000 }).toBe(true);
    // Delete permanently, from its right-click menu: asked first.
    await cards.first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "Delete permanently" }).click();
    await page.getByTestId("confirm-ok").click();
    await expect(cards).toHaveCount(0);
    await expect(page.getByTestId("trash-empty")).toBeVisible();
    await expect.poll(trashedShown).toBe(0);
    await search.fill("");
    // A hidden item's sealed file in .trash/.hidden (an item deleted on purpose is erased; this is what a stopped app could leave): nothing of it outside hidden mode, not even the count.
    expect(await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"))).toEqual({ ok: true, state: "open" });
    const secret = await hashOf("secret.png");
    await page.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, "1"), secret);
    const sealedFiles = () => files(ws).filter((f) => f.startsWith(".hidden/") && !f.endsWith(".json") && !f.includes("/thumbnails/") && !f.endsWith(".name"));
    await expect.poll(() => sealedFiles().length, { timeout: 15_000 }).toBe(1);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await app.close();
    const sealedFile = sealedFiles()[0]!;
    mkdirSync(join(ws, ".trash", sealedFile.slice(0, sealedFile.lastIndexOf("/"))), { recursive: true });
    renameSync(join(ws, sealedFile), join(ws, ".trash", sealedFile));
    ({ app, page } = await launch(ws, "userdata"));
    await command(page, "go.library");
    await page.locator('[data-scope="trash"]').click();
    await expect(page.getByTestId("trash-empty")).toBeVisible();
    await expect(page.getByTestId("assets-count")).toHaveText("0 files in the trash");
    await page.getByTestId("assets-search").fill("");
    // In hidden mode: it, by its own name, and only it. Restored: sealed where it was, hidden still.
    await page.getByTestId("assets-search").fill("hidden:");
    await page.getByTestId("prompt-input").fill("pw");
    await page.getByTestId("prompt-ok").click();
    await expect(page.getByTestId("hidden-mode-exit")).toBeVisible();
    await page.locator('[data-scope="trash"]').click();
    const back = page.getByTestId("trash-card");
    await expect(back).toHaveCount(1);
    await expect(back).toContainText("secret.png");
    await back.first().click();
    await page.getByTestId("trash-restore").click();
    await expect(back).toHaveCount(0);
    await expect.poll(() => files(ws).filter((f) => f.startsWith(".trash/.hidden/")).length).toBe(0);
    await expect.poll(() => page.evaluate((h) => window.__canvastDebug.originalBytes(h), secret), { timeout: 15_000 }).toEqual(Array.from(png(120)));
    // Deleted in the app and restored again: back where it was, and no write fails after it (its file was looked for where it no longer was).
    await page.evaluate((h) => window.__canvastDebug.deleteEverywhere(h), [secret]);
    await expect.poll(() => files(ws).filter((f) => f.startsWith(".trash/.hidden/")).length, { timeout: 15_000 }).toBe(1);
    // (the Trash is still on show: a click on it again would leave it)
    await expect(back).toHaveCount(1);
    await back.first().click();
    await page.getByTestId("trash-restore").click();
    await expect(back).toHaveCount(0);
    await expect.poll(() => page.evaluate((h) => window.__canvastDebug.originalBytes(h), secret), { timeout: 15_000 }).toEqual(Array.from(png(120)));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await page.waitForTimeout(3000); // (a later write of the library: where the failure showed)
    await expect(page.locator("#notices"), "no write of the workspace folder failed").not.toContainText("could not be written");
    await page.getByTestId("assets-search").fill("");
    await page.getByTestId("hidden-mode-exit").click();
    // A note in the trash shows the picture the library gave it (its page), not only a tile: every kind, as in the library.
    await page.evaluate((h) => window.__canvastDebug.deleteEverywhere(h), [await hashOf("words.md")]);
    await expect.poll(() => files(ws).some((f) => f.startsWith(".trash/library/") && f.endsWith("words.md")), { timeout: 15_000 }).toBe(true);
    await page.locator('[data-scope="trash"]').click();
    const note = page.locator('[data-testid="trash-card"][data-name="words.md"]');
    await expect.poll(() => note.locator(".thumb-slot img").evaluateAll((l) => l.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length), { timeout: 15_000 }).toBe(1);
  } finally {
    await app.close();
  }
});

test("the window frame off: a row from the top edge has the window's buttons and moves it; after a restart, and back; the window's size remembered, or not", async () => {
  const ws = tempDir("cv-frame-");
  let { app, page } = await launch(ws, "userdata");
  try {
    await expect(page.getByTestId("win-close")).toHaveCount(0);
    await page.evaluate(() => window.__canvastDebug.setSetting("ui.frame", "off"));
    await expect.poll(() => readFileSync(`${ws}-userdata/window.json`, "utf8")).toContain("off");
    await expect(page.getByTestId("win-close")).toHaveCount(0); // (a window's frame cannot change: at the next start)
    // Remember window size (on by default): the next start opens at the size it closed at.
    const firstSize = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getSize()); // (1400 × 900, or less on a smaller screen)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1000, 700));
    await app.close();
    ({ app, page } = await launch(ws, "userdata"));
    const size = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getSize());
    expect(await size()).toEqual([1000, 700]);
    // It shows for a moment at the start, goes, comes from the very top edge, and goes when the pointer leaves.
    const row = page.getByTestId("win-row");
    await expect(row).toHaveClass(/is-shown/);
    await expect(page.getByTestId("win-close")).toBeVisible();
    await expect(row).not.toHaveClass(/is-shown/, { timeout: 8_000 });
    await expect(page.getByTestId("win-close")).toBeHidden();
    await page.mouse.move(400, 300);
    await page.mouse.move(400, 1);
    await expect(row).toHaveClass(/is-shown/);
    await expect(page.getByTestId("win-minimize")).toBeVisible();
    await expect(page.getByTestId("win-maximize")).toBeVisible();
    await expect(page.getByTestId("win-close")).toBeVisible();
    expect(await row.evaluate((e) => getComputedStyle(e).getPropertyValue("-webkit-app-region"))).not.toBe("drag"); // (the row itself never)
    // Its title is a drag area, as an app's title bar is (the desktop moves the window): only while it shows, never its buttons, and the row is
    // the page's own element then, not in the top layer, where a drag area once took the whole window.
    expect(await row.evaluate((e) => e.matches(":popover-open"))).toBe(false);
    expect(await page.locator(".win-title").evaluate((e) => getComputedStyle(e).getPropertyValue("-webkit-app-region"))).toBe("drag");
    expect(await page.getByTestId("win-close").evaluate((e) => getComputedStyle(e).getPropertyValue("-webkit-app-region"))).toBe("no-drag");
    await page.getByTestId("win-maximize").focus(); // (a button clicked keeps the focus: that must not keep the row)
    await page.mouse.move(400, 300);
    await expect(row).not.toHaveClass(/is-shown/);
    await page.evaluate(() => window.__canvastDebug.setSetting("ui.frame", "system"));
    await expect.poll(() => readFileSync(`${ws}-userdata/window.json`, "utf8")).toContain("system");
    await page.evaluate(() => window.__canvastDebug.setSetting("ui.rememberSize", false)); // (off: the first size again, the kept one forgotten)
    await expect.poll(() => readFileSync(`${ws}-userdata/window.json`, "utf8")).toContain('"remember":false');
    await app.close();
    ({ app, page } = await launch(ws, "userdata"));
    await expect(page.getByTestId("win-close")).toHaveCount(0);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getSize())).toEqual(firstSize);
    expect(await page.evaluate(() => window.__canvastDebug.getSetting("ui.rememberSize"))).toBe(false);
  } finally {
    await app.close();
  }
});

test("Copy file: the real files on the clipboard, from the library, as a list of addresses inside the workspace", async () => {
  const ws = tempDir("cv-copy-file-");
  const { app, page } = await launch(ws, "userdata");
  try {
    await command(page, "go.library");
    await page.getByTestId("assets-import-input").setInputFiles([{ name: "a.zip", mimeType: "application/zip", buffer: Buffer.from("PK") }, { name: "b file.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") }]);
    const on = (n: string) => page.locator(`[data-testid="asset-card"][data-name="${n}"]`);
    await expect(on("b file.pdf")).toBeAttached();
    await expect.poll(() => files(ws).filter((f) => f.startsWith("library/")).length, { timeout: 15_000 }).toBe(2);
    await on("a.zip").click();
    await on("b file.pdf").click({ modifiers: ["Control"] });
    await on("b file.pdf").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Copy files", exact: true }).click();
    const FORMAT = "text/uri-list";
    const listed = () => app.evaluate(async ({ clipboard }, format) => {
      const [item] = await clipboard.read();
      return item && item.types.includes(format) ? (await item.getType(format) as Blob).text() : `no file list in: ${item?.types.join(", ")}`;
    }, FORMAT);
    await expect.poll(listed).toContain("b%20file.pdf");
    const list = await listed();
    expect(list).toContain("a.zip");
    expect(list.trim().split(/\r\n/)).toHaveLength(2);
    for (const line of list.trim().split(/\r\n/)) expect(decodeURIComponent(line)).toContain(ws);
    // Dragged out: a plain drag says where the files are, as a copy only; with Alt, a real file drag. A hidden item stays in, its file encrypted.
    const drag = (name: string, altKey = false) => on(name).evaluate(async (el, alt) => {
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 500));
      const dataTransfer = new DataTransfer();
      el.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer, altKey: alt }));
      const list = dataTransfer.getData("text/uri-list");
      el.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer }));
      return list;
    }, altKey);
    const carried = await drag("b file.pdf");
    expect(carried.trim().split(/\r\n/)).toHaveLength(2);
    expect(decodeURIComponent(carried)).toContain(`${ws}/library/`);
    await app.evaluate(({ BrowserWindow }) => void (BrowserWindow.getAllWindows()[0]!.webContents.startDrag = (item) => void ((globalThis as { dragged?: unknown }).dragged = item.files ?? [item.file])));
    expect(await drag("b file.pdf", true)).toBe("");
    await expect.poll(() => app.evaluate(() => ((globalThis as { dragged?: string[] }).dragged ?? []).length)).toBe(2);
    await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"));
    const hash = await on("a.zip").getAttribute("data-hash");
    await page.evaluate((h) => window.__canvastDebug.libraryOp("hide", h!, "1"), hash);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await page.keyboard.press("Escape");
    await expect(on("a.zip")).toHaveCount(0);
    await app.evaluate(() => void ((globalThis as { dragged?: unknown }).dragged = undefined));
    await drag("b file.pdf", true);
    await expect.poll(() => app.evaluate(() => ((globalThis as { dragged?: string[] }).dragged ?? []).length)).toBe(1); // (the other, hidden, stays in)
  } finally {
    await app.close();
  }
});

test("Copy of vectors reaches other programs as SVG and PNG; a hidden SVG asks first, and goes nowhere out of reach", async () => {
  const ws = tempDir("cv-copy-svg-");
  const { app, page } = await launch(ws, "userdata");
  const MARK = (m: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><title>${m}</title><circle cx="20" cy="15" r="9" fill="#123456"/></svg>`);
  const clear = () => app.evaluate(({ clipboard }) => clipboard.clear());
  /** Whether the file on the clipboard holds these words. */
  const fileHas = async (words: string): Promise<boolean> => {
    const { file } = await out();
    return !!file && existsSync(file) && readFileSync(file, "utf8").includes(words);
  };
  /** What another program would be offered. */
  const out = () => app.evaluate(async ({ clipboard }) => {
    const [item] = await clipboard.read();
    const read = async (t: string): Promise<string> => (item?.types.includes(t) ? await (await item.getType(t) as Blob).text() : "");
    // (what is offered, by its list of types: asked for its data, any picture type comes back as the PNG)
    const offered = (t: string): boolean => !!item?.types.includes(t) || !!item?.types.includes(`electron application/osclipboard;format="${t}"`);
    return { svg: offered("image/svg+xml"), png: offered("image/png"), text: await clipboard.readText(), file: decodeURIComponent((await read("text/uri-list")).trim().replace(/^file:\/\//gm, "")) };
  });
  try {
    // On the canvas: a shape, and an SVG picture with its own file.
    await page.keyboard.press("u");
    await page.mouse.move(500, 300);
    await page.mouse.down();
    await page.mouse.move(700, 400, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press("v");
    await clear();
    await page.keyboard.press("Control+c");
    await expect.poll(() => out().then((o) => o.file)).toMatch(/\.svg$/);
    expect((await out()).svg).toBe(true);
    expect((await out()).png).toBe(true);
    expect(readFileSync((await out()).file, "utf8")).toMatch(/<svg[\s>]/);
    await page.keyboard.press("Control+v"); // (back in here: the shape itself, not an import)
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length)).toBe(2);
    await page.getByTestId("import-input").setInputFiles({ name: "placed.svg", mimeType: "image/svg+xml", buffer: MARK("placed-mark") });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length)).toBe(3);
    const placed = await page.evaluate(() => (window.__canvastDebug.objects().at(-1) as unknown as { id: string; assetId: string }));
    const at = (await page.evaluate((id) => window.__canvastDebug.objectScreen(id), placed.id))!.box;
    await page.mouse.click((at.minX + at.maxX) / 2, (at.minY + at.maxY) / 2);
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.selection())).toEqual([placed.id]);
    await clear();
    await page.keyboard.press("Control+c");
    await expect.poll(() => fileHas("placed-mark")).toBe(true);
    expect((await out()).file).toMatch(/placed\.svg$/);
    expect((await out()).svg).toBe(true);
    // Several, a picture and two shapes: a file each, and pasted back here the objects, with nothing imported.
    const items = () => page.evaluate(async () => (await window.__canvastDebug.assetListing()).entries.length);
    const had = await items();
    await page.keyboard.press("Control+a");
    await clear();
    await page.keyboard.press("Control+c");
    await expect.poll(() => out().then((o) => o.file.split(/\r?\n/).length)).toBe(3);
    expect((await out()).file).toMatch(/placed\.svg/);
    expect((await out()).file).toMatch(/\/shape\.svg/);
    expect((await out()).file).toMatch(/\/shape-2\.svg/);
    // The shapes' own file keeps their proportions (not those of everything selected).
    const shapesFile = readFileSync((await out()).file.split(/\r?\n/).find((f) => !f.includes("placed"))!, "utf8");
    const [, boxW, boxH, wide, high] = /viewBox="0 0 (\S+) (\S+)" width="([\d.]+)[^"]*" height="([\d.]+)/.exec(shapesFile)!;
    expect(Number(wide) / Number(high)).toBeCloseTo(Number(boxW) / Number(boxH), 1);
    expect((await out()).png, "several files go alone: given one picture, a program would leave the rest").toBe(false);
    await page.keyboard.press("Control+v");
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length)).toBe(6);
    expect(await items()).toBe(had);
    await page.keyboard.press("Control+z");
    await page.mouse.click((at.minX + at.maxX) / 2, (at.minY + at.maxY) / 2);
    // Hidden, out of hidden mode: the canvas puts nothing of its file out.
    await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"));
    await page.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, "1"), placed.assetId);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await clear();
    await page.keyboard.press("Control+c");
    await page.waitForTimeout(1000);
    expect((await out()).svg).toBe(false);
    expect((await out()).file).not.toContain("placed");
    expect((await out()).png, "it goes as a padlock").toBe(true);
    // The Actions bar's Copy as picture too: a padlock, not a failure to read its file.
    await page.evaluate(() => window.__canvastDebug.hiddenOp("lock"));
    await clear();
    await page.locator('[data-ctx="copypng"]').first().click();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.blur()); // (away from the app before it is ready: it still lands)
    await expect.poll(() => out().then((o) => o.png)).toBe(true);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.focus());
    await expect(page.getByTestId("toast")).toContainText("padlock");
    await page.evaluate(() => window.__canvastDebug.hiddenOp("check", "pw"));
    // In the library: an SVG goes as itself.
    await command(page, "go.library");
    await page.getByTestId("assets-import-input").setInputFiles({ name: "shelf.svg", mimeType: "image/svg+xml", buffer: MARK("shelf-mark") });
    const shelf = page.locator('[data-testid="asset-card"][data-name="shelf.svg"]');
    await expect(shelf).toBeAttached();
    await shelf.click();
    await clear();
    await page.keyboard.press("Control+c");
    await expect.poll(() => fileHas("shelf-mark")).toBe(true);
    expect((await out()).png).toBe(true);
    // A real file too, with its own name, for a program that takes files.
    const shelfFile = (await out()).file;
    expect(shelfFile).toMatch(/shelf\.svg$/);
    expect(readFileSync(shelfFile, "utf8")).toContain("shelf-mark");
    // Several in the library: every file, of any kind.
    await page.getByTestId("assets-import-input").setInputFiles({ name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.from("not really a video") });
    const clip = page.locator('[data-testid="asset-card"][data-name="clip.mp4"]');
    await expect(clip).toBeAttached();
    await expect.poll(() => files(ws).filter((f) => f.endsWith("clip.mp4")).length, { timeout: 15_000 }).toBe(1);
    await clip.click({ modifiers: ["Control"] });
    await clear();
    await page.keyboard.press("Control+c");
    await expect.poll(() => out().then((o) => o.file.split(/\r?\n/).length)).toBe(2);
    expect((await out()).file).toContain("clip.mp4");
    expect((await out()).png).toBe(false);
    // Hidden, in hidden mode: it asks; declined, nothing goes; agreed, it goes as itself.
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.__canvastDebug.hiddenOp("lock"));
    await page.getByTestId("assets-search").fill("hidden:");
    await page.getByTestId("prompt-input").fill("pw");
    await page.getByTestId("prompt-ok").click();
    await expect(page.getByTestId("hidden-mode-bar")).toBeVisible();
    const secret = page.locator(`[data-testid="asset-card"][data-hash="${placed.assetId}"]`);
    await expect(secret).toBeAttached();
    await secret.click();
    await clear();
    await page.keyboard.press("Control+c");
    await page.getByTestId("confirm-cancel").click();
    await expect(page.getByTestId("confirm-dialog")).toHaveCount(0); // (a dialog leaves the page a moment after it closes, and until then its answer stands)
    expect((await out()).file).toBe("");
    await page.keyboard.press("Control+c");
    await page.getByTestId("confirm-ok").click();
    await expect.poll(() => fileHas("placed-mark")).toBe(true);
    const readable = (await out()).file;
    expect(readFileSync(readable, "utf8")).toContain("placed-mark");
    // A hidden video on the canvas, in hidden mode: its real file, and never the line a copy starts from.
    await page.evaluate(() => window.__canvastDebug.setSetting("library.hiddenStay", true));
    await page.getByTestId("view-canvas").click();
    const placedBefore = await page.evaluate(() => window.__canvastDebug.objects().length);
    await page.getByTestId("import-input").setInputFiles({ name: "secret.mp4", mimeType: "video/mp4", buffer: makeFakeMp4(320, 240, 1, "avc1") });
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length), { timeout: 15_000 }).toBe(placedBefore + 1);
    const clipOn = await page.evaluate(() => window.__canvastDebug.objects().at(-1) as unknown as { id: string; assetId: string });
    await page.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, "1"), clipOn.assetId);
    const onCanvas = (await page.evaluate((id) => window.__canvastDebug.objectScreen(id), clipOn.id))!.box;
    await page.keyboard.press("Escape"); // (a press inside what is selected would stay with that)
    await page.mouse.click((onCanvas.minX + onCanvas.maxX) / 2, (onCanvas.minY + onCanvas.maxY) / 2);
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.selection())).toEqual([clipOn.id]);
    await clear();
    await page.keyboard.press("Control+c");
    await expect.poll(() => out().then((o) => o.file)).toMatch(/secret\.mp4$/);
    expect((await out()).text).not.toMatch(/^canvast: \d+ object/);
    await command(page, "go.library");
    // Its time up: off the clipboard with its readable copy; what was copied since is left alone.
    await page.evaluate(() => window.__canvastDebug.setSetting("library.hiddenCopySeconds", 2));
    await secret.click();
    await clear();
    await page.keyboard.press("Control+c");
    await expect.poll(() => fileHas("placed-mark")).toBe(true);
    const timed = (await out()).file;
    await expect.poll(() => existsSync(timed), { timeout: 8000 }).toBe(false);
    await expect.poll(() => out().then((o) => o.file)).toBe("");
    await page.keyboard.press("Control+c");
    await expect.poll(() => fileHas("placed-mark")).toBe(true);
    await app.evaluate(({ clipboard }) => clipboard.writeText("copied since"));
    await page.waitForTimeout(3000);
    expect((await out()).text).toBe("copied since");
    await page.evaluate(() => window.__canvastDebug.setSetting("library.hiddenCopySeconds", 0));
    // Out again and locked: the card is gone, Ctrl+C has nothing to take, and its readable copy is deleted.
    await page.getByTestId("hidden-mode-exit").click();
    await expect(secret).toHaveCount(0);
    await page.evaluate(() => window.__canvastDebug.hiddenOp("lock"));
    await expect.poll(() => existsSync(readable)).toBe(false);
    await clear();
    await page.keyboard.press("Control+c");
    await page.waitForTimeout(500);
    expect((await out()).file).toBe("");
  } finally {
    await app.close();
  }
});

test("Copy on the canvas: a flipped picture alone goes as a PNG, and among several as a new file as it looks", async () => {
  const ws = tempDir("cv-copy-edited-");
  const { app, page } = await launch(ws, "userdata");
  const out = () => app.evaluate(async ({ clipboard }) => {
    const [item] = await clipboard.read();
    return { png: !!item?.types.includes("image/png"), files: item?.types.includes("text/uri-list") ? decodeURIComponent(await (await item.getType("text/uri-list") as Blob).text()).trim().split(/\r?\n/).map((f) => f.replace(/^file:\/\//, "")) : [] };
  });
  try {
    for (const [name, seed] of [["plain.png", 40], ["changed.png", 200]] as const) {
      const before = await page.evaluate(() => window.__canvastDebug.objects().length);
      await page.getByTestId("import-input").setInputFiles({ name, mimeType: "image/png", buffer: makePng(60, 40, (x) => [x * 4, seed, 90, 255]) });
      await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length)).toBe(before + 1);
    }
    await expect.poll(() => files(ws).filter((f) => f.startsWith("library/")).length, { timeout: 15_000 }).toBe(2);
    await page.keyboard.press("v");
    const top = (await page.evaluate(() => { const d = window.__canvastDebug; return d.objectScreen(d.objects().at(-1)!.id)!.box; }));
    await page.mouse.click((top.minX + top.maxX) / 2, (top.minY + top.maxY) / 2);
    await page.getByRole("button", { name: "Flip horizontally" }).click();
    await app.evaluate(({ clipboard }) => clipboard.clear());
    await page.keyboard.press("Control+c");
    await expect.poll(() => out().then((o) => o.png)).toBe(true);
    expect((await out()).files).toEqual([]);
    await page.keyboard.press("Control+a");
    await app.evaluate(({ clipboard }) => clipboard.clear());
    await page.keyboard.press("Control+c");
    await expect.poll(() => out().then((o) => o.files.length)).toBe(2);
    const got = (await out()).files;
    expect(got.some((f) => f.endsWith("plain.png"))).toBe(true);
    const edited = got.find((f) => f.endsWith("changed-edited.png"))!;
    expect(readFileSync(edited).subarray(1, 4).toString()).toBe("PNG");
    expect((await out()).png).toBe(false);
  } finally {
    await app.close();
  }
});

test("Copy of shapes: a file for each, a group is one, and one thing alone goes with its picture", async () => {
  const ws = tempDir("cv-copy-shapes-");
  const { app, page } = await launch(ws, "userdata");
  const out = () => app.evaluate(async ({ clipboard }) => {
    const [item] = await clipboard.read();
    return { png: !!item?.types.includes("image/png"), files: item?.types.includes("text/uri-list") ? (await (await item.getType("text/uri-list") as Blob).text()).trim().split(/\r?\n/) : [] };
  });
  const draw = async (x: number): Promise<void> => {
    await page.keyboard.press("u");
    await page.mouse.move(x, 300);
    await page.mouse.down();
    await page.mouse.move(x + 100, 380, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.press("v");
  };
  const copied = async (n: number): Promise<{ png: boolean; files: string[] }> => {
    await app.evaluate(({ clipboard }) => clipboard.clear());
    await page.keyboard.press("Control+c");
    await expect.poll(() => out().then((o) => o.files.length)).toBe(n);
    return out();
  };
  try {
    await draw(300);
    await draw(450);
    await page.keyboard.press("Control+a");
    const two = await copied(2);
    expect(two.files.map((f) => f.split("/").at(-1)).sort()).toEqual(["shape-2.svg", "shape.svg"]);
    expect(two.png).toBe(false);
    await page.keyboard.press("Control+g");
    const group = await copied(1);
    expect(group.files[0]).toMatch(/group\.svg$/);
    expect(group.png, "one thing alone: its picture too").toBe(true);
    await draw(600);
    await page.keyboard.press("Control+a");
    const both = await copied(2);
    expect(both.files.map((f) => f.split("/").at(-1)).sort()).toEqual(["group.svg", "shape.svg"]);
  } finally {
    await app.close();
  }
});

test("a folder of files an earlier version named: opening it, twice, renames and moves nothing", async () => {
  const ws = tempDir("cv-names-open-");
  const png = (seed: number): Buffer => makePng(6, 4, () => [seed, 90, 40, 255]);
  const dirs = ["library/A- B", "library/a-b", "library/Refs"];
  for (const d of dirs) mkdirSync(join(ws, d), { recursive: true });
  const NAMES = ["library/A- B/one.png", "library/a-b/two.png", "library/Refs/cafe\u0301.png", "library/Refs/a\u200bb.png", "library/Refs/C# notes.md", "library/Refs/draft.final.png", "library/Refs/README", "library/Refs/x.7z.001"];
  NAMES.forEach((f, i) => writeFileSync(join(ws, f), f.endsWith(".md") ? "# C#\n" : png(i * 20 + 10)));
  const seen = () => files(ws).filter((f) => f.startsWith("library/")).sort();
  const before = seen();
  expect(before).toEqual([...NAMES].sort());
  let { app, page } = await launch(ws, "userdata");
  const items = () => page.evaluate(async () => (await window.__canvastDebug.assetListing()).entries.length);
  await expect.poll(items, { timeout: 20_000 }).toBe(NAMES.length);
  await page.waitForTimeout(2500); // (past the app's writing pause)
  expect(seen(), "nothing moved on opening").toEqual(before);
  await app.close();
  ({ app, page } = await launch(ws, "userdata"));
  await expect.poll(items, { timeout: 20_000 }).toBe(NAMES.length);
  await page.waitForTimeout(2500);
  expect(seen(), "nor on opening again").toEqual(before);
  // A picture an earlier version named from `Scan v2.1`, its extension lost: the library knows it is a PNG.
  await command(page, "go.library");
  await page.getByTestId("assets-import-input").setInputFiles({ name: "scan.png", mimeType: "image/png", buffer: png(200) });
  await expect.poll(seen, { timeout: 15_000 }).toContain("library/images/scan.png");
  await app.close();
  renameSync(join(ws, "library/images/scan.png"), join(ws, "library/Refs/Scan v2.1"));
  ({ app, page } = await launch(ws, "userdata"));
  await expect.poll(() => page.evaluate(async () => (await window.__canvastDebug.assetListing()).entries.some((e) => e.name === "Scan v2.1" && e.type === "image/png")), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(2500);
  expect(seen(), "not moved either").toContain("library/Refs/Scan v2.1");
  expect(seen()).toHaveLength(NAMES.length + 1);
  await app.close();
});

test("an item's name is its file's on disk, one to one: two items of one name are two names in the app too (-2); a name taken in the app comes back to its file's", async () => {
  const ws = tempDir("cv-same-name-");
  const { app, page } = await launch(ws, "userdata");
  try {
    await command(page, "go.library");
    const pic = (name: string, seed: number) => ({ name, mimeType: "image/png", buffer: makePng(6, 4, () => [seed, 90, 40, 255]) });
    await page.getByTestId("assets-import-input").setInputFiles([pic("image.png", 10)]);
    await expect(page.locator('[data-testid="asset-card"][data-name="image.png"]')).toBeAttached();
    await page.getByTestId("assets-import-input").setInputFiles([pic("image.png", 200)]);
    await expect.poll(() => files(ws).filter((f) => f.startsWith("library/")).sort(), { timeout: 15_000 }).toEqual(["library/images/image-2.png", "library/images/image.png"]);
    await expect(page.locator('[data-testid="asset-card"][data-name="image-2.png"]')).toBeAttached();
    await expect(page.locator('[data-testid="asset-card"][data-name="image.png"]')).toHaveCount(1);
    // A library from before: an item says the other's name, its file is -2.
    const hash = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === "image-2.png")!.hash));
    await page.evaluate((h) => window.__canvastDebug.libraryOp("rename", h, "image.png"), hash);
    await expect.poll(() => page.evaluate((h) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.hash === h)!.name), hash), { timeout: 15_000 }).toBe("image-2.png");
    expect(files(ws).filter((f) => f.startsWith("library/")).sort()).toEqual(["library/images/image-2.png", "library/images/image.png"]);
    // Two pictures given one name with capitals and a space: both kept as written, the second -2, and the items those names.
    await page.getByTestId("assets-import-input").setInputFiles([pic("Jason Image.png", 30)]);
    await page.getByTestId("assets-import-input").setInputFiles([pic("Jason Image.png", 120)]);
    const shown = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => e.name).filter((n) => /jason/i.test(n)).sort()));
    const onDisk = () => files(ws).filter((f) => /jason/i.test(f)).map((f) => f.slice(f.lastIndexOf("/") + 1)).sort();
    await expect.poll(() => onDisk().length, { timeout: 15_000 }).toBe(2);
    await expect.poll(shown, { timeout: 15_000 }).toEqual(onDisk());
    expect(new Set(onDisk()).size).toBe(2);
  } finally {
    await app.close();
  }
});

test("files keep their names and places: names, places and folders stay, notes find them, a tag leaves the file alone, files added while it runs stay as they are whatever their names hold (WIP.txt, what?.png); a rename in the app renames its file", async () => {
  const ws = tempDir("cv-keep-names-");
  const lib = join(ws, "library");
  const png = (seed: number): Buffer => makePng(6, 4, () => [seed, 90, 40, 255]);
  const put = (path: string, data: Buffer | string): void => {
    mkdirSync(join(lib, path, ".."), { recursive: true });
    writeFileSync(join(lib, path), data);
  };
  const FILES = ["My Refs/Red-Dress Sky Blue.png", "My Refs/sub dir/deep.png", "Root Pic.PNG", "noext", "plain.md", "refs.md"];
  put(FILES[0]!, png(1));
  put(FILES[1]!, png(2));
  put(FILES[2]!, png(3));
  put(FILES[3]!, png(4));
  const NOTE = "just words\n\n![a](Root%20Pic.PNG)\n";
  put(FILES[4]!, NOTE);
  // (a note with links to a picture in a library folder, which follow the folder when it is renamed in the app)
  put(FILES[5]!, "![b](My%20Refs/Red-Dress%20Sky%20Blue.png)\n\n![[Root Pic.PNG]]\n");
  let { app, page } = await launch(ws, "userdata");
  await command(page, "go.library");
  const card = (name: string) => page.locator(`[data-testid="asset-card"][data-name="${name}"]`);
  await expect(card("plain.md")).toBeAttached({ timeout: 15_000 });
  // A new file: named as written, in its kind's folder (only what a system forbids is replaced).
  await page.getByTestId("assets-import-input").setInputFiles([{ name: "Hand (Loomis) #2.PNG", mimeType: "image/png", buffer: png(20) }, { name: "a:b?.png", mimeType: "image/png", buffer: png(21) }]);
  await expect.poll(() => files(lib)).toEqual([...FILES, "images/Hand (Loomis) #2.PNG", "images/a-b-.png"].sort());
  // A tag on a note stays in the library: the file is as it was.
  await card("plain.md").click();
  await page.getByTestId("asset-tag-input").fill("newtag");
  await page.getByTestId("asset-tag-input").press("Enter");
  await expect(card("plain.md")).toContainText("");
  await page.waitForTimeout(800);
  expect(readFileSync(join(lib, "plain.md"), "utf8")).toBe(NOTE);
  // After a restart nothing moved, and the note finds its picture.
  await app.close();
  ({ app, page } = await launch(ws, "userdata"));
  await command(page, "go.library");
  await card("plain.md").dblclick();
  const words = page.getByTestId("note-editor").locator(".cm-content").first();
  await expect.poll(() => words.locator(".me-media img").evaluateAll((l) => l.map((i) => (i as HTMLImageElement).naturalWidth > 0))).toEqual([true]);
  await page.getByTestId("slide-view").locator('[data-act="close"]').click();
  expect(files(lib)).toContain("Root Pic.PNG");
  expect(files(lib)).toContain("My Refs/sub dir/deep.png");
  // The tidy names and Sort by kind were removed (B126, B127): no setting for them is shown.
  await page.getByTestId("view-settings").click();
  await page.getByRole("tab", { name: "Saving to the library" }).click();
  await expect(page.locator('[data-row="library.removeMissing"]')).toBeVisible();
  await expect(page.locator('[data-row="library.sortFiles"], [data-row="library.keepFileNames"]')).toHaveCount(0);
  await command(page, "go.library");
  // Files put in a folder of pictures while the app runs, whatever their names hold, stay as they are and where they are: an empty WIP.txt
  // was moved to a lowercase copy of its folder (owner, 2026-12-21), and a name with ? or : was renamed with dashes.
  const ODD = ["My Refs/WIP.txt", "My Refs/what?.png", "My Refs/a:b <c>.png", "My Refs/café ☕ ü.png", "My Refs/pipe|star*.png"];
  ODD.forEach((f, i) => put(f, f.endsWith(".txt") ? "" : png(60 + i)));
  await expect(card("what?.png")).toBeAttached({ timeout: 15_000 });
  await expect(card("WIP.txt")).toBeAttached({ timeout: 15_000 });
  await page.waitForTimeout(2500);
  const kept = files(lib);
  for (const f of ODD) expect(kept).toContain(f);
  expect(kept.filter((f) => /^my_refs\/|^My Refs- |what-|pipe-star/.test(f))).toEqual([]);
  // A tag on one is the library's: its file stays as it is.
  await card("what?.png").click();
  await page.getByTestId("asset-tag-input").fill("odd");
  await page.getByTestId("asset-tag-input").press("Enter");
  await page.waitForTimeout(1500);
  expect(files(lib)).toEqual(kept);
  // What is done to an item in the app is done to its file: renamed, it is renamed (only what a system forbids is replaced); its library
  // folder renamed, its files go with it, under the folder's new name as written.
  const hashOf = (name: string) => page.evaluate((n) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === n)!.hash), name);
  await page.evaluate(([h]) => window.__canvastDebug.libraryOp("rename", h!, "Hand Study 2.png"), [await hashOf("café ☕ ü.png")]);
  await expect.poll(() => files(lib), { timeout: 15_000 }).toContain("My Refs/Hand Study 2.png");
  expect(files(lib)).not.toContain("My Refs/café ☕ ü.png");
  const refs = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.folders.find((f) => f.name === "My Refs")!.id));
  await page.evaluate((id) => window.__canvastDebug.libraryOp("renameFolder", id, "Old Refs"), refs);
  await expect.poll(() => files(lib), { timeout: 15_000 }).toContain("Old Refs/what?.png");
  for (const f of ["WIP.txt", "a:b <c>.png", "pipe|star*.png", "Hand Study 2.png", "Red-Dress Sky Blue.png", "sub dir/deep.png"]) expect(files(lib)).toContain(`Old Refs/${f}`);
  expect(files(lib).filter((f) => f.startsWith("My Refs/"))).toEqual([]);
  await expect.poll(() => readFileSync(join(lib, "refs.md"), "utf8"), { timeout: 15_000 }).toContain("Old%20Refs/Red-Dress%20Sky%20Blue.png");
  // A folder made outside with characters some systems forbid, renamed in the app and back by undo: its own name again, never with dashes (B139).
  put("Art: 2024?/sketch.png", png(70));
  await expect(card("sketch.png")).toBeAttached({ timeout: 15_000 });
  await page.evaluate(() => window.__canvastDebug.flushStorage());
  const art = await page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.folders.find((f) => f.name === "Art: 2024?")!.id));
  const artNow = () => files(lib).filter((f) => /^(Art|Archive)/.test(f));
  await page.evaluate((id) => window.__canvastDebug.libraryOp("renameFolder", id, "Archive"), art);
  await expect.poll(artNow, { timeout: 15_000 }).toEqual(["Archive/sketch.png"]);
  await page.evaluate(() => window.__canvastDebug.libraryOp("undo"));
  await expect.poll(artNow, { timeout: 15_000 }).toEqual(["Art: 2024?/sketch.png"]);
  await expect.poll(() => [existsSync(join(lib, "Art- 2024-")), existsSync(join(lib, "Archive"))], { timeout: 15_000 }).toEqual([false, false]);
  await page.evaluate(() => window.__canvastDebug.libraryOp("redo"));
  await expect.poll(artNow, { timeout: 15_000 }).toEqual(["Archive/sketch.png"]);
  await page.evaluate(() => window.__canvastDebug.libraryOp("undo"));
  await expect.poll(artNow, { timeout: 15_000 }).toEqual(["Art: 2024?/sketch.png"]);
  // After a restart nothing moved.
  const now = files(lib);
  await app.close();
  ({ app, page } = await launch(ws, "userdata"));
  await command(page, "go.library");
  await expect(card("what?.png")).toBeAttached({ timeout: 15_000 });
  await page.waitForTimeout(2500);
  expect(files(lib)).toEqual(now);
  await app.close();
});

test("names other systems refuse: the Library asks once, in one dialog; Not now and an unticked name change nothing on disk, Rename renames only the ticked ones with a clash numbered, the pick used is kept, and Check file names lists them again", async () => {
  const ws = tempDir("cv-name-check-");
  const lib = join(ws, "library");
  const put = (path: string, seed: number): void => {
    mkdirSync(join(lib, path, ".."), { recursive: true });
    writeFileSync(join(lib, path), makePng(6, 4, () => [seed, 90, 40, 255]));
  };
  put("Refs/a:b.png", 1);
  put("Refs/a?b.png", 2);
  put("Refs/a b.png", 3);
  put("Refs/keep|me.png", 4);
  put("Art:2024/x.png", 5);
  let { app, page } = await launch(ws, "userdata");
  // (functions: the page is a new one after the restart)
  const dialog = () => page.getByTestId("rename-dialog");
  const preview = () => page.getByTestId("rename-preview");
  const card = (name: string) => page.locator(`[data-testid="asset-card"][data-name="${name}"]`);
  await command(page, "go.library");
  for (const n of ["a:b.png", "a?b.png", "a b.png", "keep|me.png", "x.png"]) await expect(card(n)).toBeAttached({ timeout: 15_000 });
  await page.evaluate(() => window.__canvastDebug.flushStorage());
  const before = files(lib);
  expect(before).toEqual(["Art:2024/x.png", "Refs/a b.png", "Refs/a:b.png", "Refs/a?b.png", "Refs/keep|me.png"]);
  // The app asks by itself once the Library is listed (off in tests until turned on): every odd name in one dialog, Dash first.
  await page.evaluate(() => window.__canvastDebug.nameCheckTesting({ auto: true }));
  await command(page, "library.reload");
  await expect(dialog()).toBeVisible();
  await expect(dialog().locator("h2")).toHaveText("Fix 4 names?");
  await expect(dialog().getByLabel("How to rename:")).toBeHidden();
  await expect(preview().locator("li")).toHaveCount(4);
  // a:b.png and a?b.png would both be a-b.png: the second is numbered
  await expect(preview()).toContainText("a-b.png");
  await expect(preview()).toContainText("a-b-2.png");
  await expect(preview()).toContainText("Art-2024");
  // Underscore, then a character typed (a space counts; one others refuse cannot be used)
  await dialog().getByLabel("Underscore").check();
  await expect(preview()).toContainText("a_b.png");
  await dialog().getByLabel("Other character").fill("/");
  await expect(dialog().getByLabel("Other", { exact: true })).toBeChecked();
  await expect(page.getByTestId("rename-error")).not.toBeEmpty();
  await expect(page.getByTestId("rename-ok")).toBeDisabled();
  await dialog().getByLabel("Other character").fill(" ");
  await expect(preview()).toContainText("keep me.png");
  // Not now: nothing changes, and the app does not ask about these names again
  await page.getByTestId("rename-cancel").click();
  await expect(dialog()).toBeHidden();
  await page.waitForTimeout(1500);
  expect(files(lib)).toEqual(before);
  await command(page, "library.reload");
  await page.waitForTimeout(1500);
  await expect(dialog()).toBeHidden();
  // By hand (Check file names) every one is listed again (a pick is kept only once used: Dash still); a space beside a file that has the
  // name: numbered, nothing overwritten; one unticked keeps its name
  await page.evaluate(() => void window.__canvastDebug.runCommand("library.checkNames", {}, "test"));
  await expect(dialog()).toBeVisible();
  await expect(dialog().getByLabel("Dash")).toBeChecked();
  await dialog().getByLabel("Other character").fill(" ");
  await expect(preview()).toContainText("a b-2.png");
  await expect(preview()).toContainText("a b-3.png");
  await preview().getByLabel("Rename keep|me.png").uncheck();
  await expect(page.locator(".rn-h")).toContainText("3 of 4 change");
  expect(files(lib)).toEqual(before);
  await page.getByTestId("rename-ok").click();
  await expect.poll(() => files(lib), { timeout: 15_000 }).toEqual(["Art 2024/x.png", "Refs/a b-2.png", "Refs/a b-3.png", "Refs/a b.png", "Refs/keep|me.png"]);
  expect(readFileSync(join(lib, "Refs/a b.png"))).toEqual(makePng(6, 4, () => [3, 90, 40, 255])); // (the file that had the name keeps its bytes)
  // After a restart the name left as it was is not asked about again; by hand it still is, and with nothing odd left it says so
  await app.close();
  ({ app, page } = await launch(ws, "userdata"));
  await page.evaluate(() => window.__canvastDebug.nameCheckTesting({ auto: true }));
  await command(page, "go.library");
  await expect(card("keep|me.png")).toBeAttached({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await expect(dialog()).toBeHidden();
  await page.evaluate(() => void window.__canvastDebug.runCommand("library.checkNames", {}, "test"));
  await expect(preview().locator("li")).toHaveCount(1);
  await expect(dialog().getByLabel("Other character")).toHaveValue(" "); // (the pick used last time)
  await expect(preview()).toContainText("keep me.png");
  await page.getByTestId("rename-ok").click();
  await expect.poll(() => files(lib), { timeout: 15_000 }).toContain("Refs/keep me.png");
  await command(page, "library.checkNames");
  await expect(dialog()).toBeHidden();
  await app.close();
});

test("cut, a pan with the middle button (a paste on Linux) places nothing; the paste lands under the pointer", async () => {
  const ws = tempDir("cv-middle-");
  const { app, page } = await launch(ws);
  await command(page, "go.library");
  await page.getByTestId("assets-import-input").setInputFiles({ name: "o.png", mimeType: "image/png", buffer: makePng(120, 80, () => [70, 90, 40, 255]) });
  await page.locator('[data-testid="asset-card"][data-name="o.png"]').click();
  await page.getByTestId("asset-place").click();
  await page.getByTestId("view-canvas").click();
  await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
  const box = () => page.evaluate(() => { const d = window.__canvastDebug; return d.objectScreen(d.objects().at(-1)!.id)!.box; });
  const b = await box();
  await page.mouse.click((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
  // (text copied in another program before: the cut takes the clipboard's place, or the paste would take that text)
  await app.evaluate(({ clipboard }) => clipboard.writeText("from another program"));
  await page.keyboard.press("Control+x");
  await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length)).toBe(0);
  await page.mouse.move(640, 500);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(300, 300, { steps: 5 });
  await page.mouse.up({ button: "middle" });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__canvastDebug.objects().map((o) => `${o.kind} ${String(o["assetId"] ?? "").slice(0, 6)}`)), "the pan pasted nothing").toEqual([]);
  await page.mouse.move(900, 200, { steps: 4 });
  await page.keyboard.press("Control+v");
  await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
  const a = await box();
  expect(Math.abs((a.minX + a.maxX) / 2 - 900)).toBeLessThan(4);
  expect(Math.abs((a.minY + a.maxY) / 2 - 200)).toBeLessThan(4);
  // With the pointer over a bar floating on the canvas: under it too, not back in the middle of the view.
  await page.keyboard.press("Control+x");
  await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length)).toBe(0);
  const bar = (await page.getByTestId("view-assets").boundingBox())!;
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
  await page.keyboard.press("Control+v");
  await expect.poll(() => page.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
  const c = await box();
  const canvasTop = (await page.locator("canvas").first().boundingBox())!;
  expect(Math.abs((c.minX + c.maxX) / 2 - (bar.x + bar.width / 2 - canvasTop.x))).toBeLessThan(4);
  await app.close();
});

test("sharing (ADR 0184): on in Settings, a guest pairs with the code and the host's Allow, reads files, never hidden ones unless shared; removed, it stops", async () => {
  const ws = tempDir("cv-share-");
  mkdirSync(join(ws, "library"), { recursive: true });
  writeFileSync(join(ws, "library", "shared.png"), makePng(4, 4, () => [10, 200, 30, 255]));
  const { app, page } = await launch(ws, "userdata"); // (file names as given)
  const call = (port: number, path: string, body: unknown, token?: string): Promise<{ status: number; bytes: Buffer; fingerprint: string }> =>
    new Promise((ok, fail) => {
      const req = httpsRequest({ host: "127.0.0.1", port, path, method: "POST", rejectUnauthorized: false, headers: token ? { authorization: `Bearer ${token}` } : {} }, (res) => {
        const fingerprint = (res.socket as import("node:tls").TLSSocket).getPeerCertificate().fingerprint256; // (read while the connection is open)
        const parts: Buffer[] = [];
        res.on("data", (b: Buffer) => parts.push(b));
        res.on("end", () => ok({ status: res.statusCode ?? 0, bytes: Buffer.concat(parts), fingerprint }));
      });
      req.on("error", fail);
      req.end(JSON.stringify(body));
    });
  try {
    await page.getByTestId("save-status").click();
    await page.getByRole("tab", { name: "Sharing" }).click();
    await expect(page.getByTestId("share-hidden")).toBeDisabled();
    await page.getByTestId("share-on").check();
    const code = (await page.getByTestId("share-code").textContent())!.trim();
    expect(code).toMatch(/^\d{6}$/);
    const st = (await page.evaluate(() => window.canvastDesktop!.share!.call("status"))) as { port: number; fingerprint: string };
    // A guest: the code, then the host is asked; Allow.
    const pairing = call(st.port, "/pair", { code, name: "Test laptop" });
    const ask = page.getByTestId("confirm-dialog").filter({ hasText: "Let Test laptop see this workspace?" });
    await expect(ask).toBeVisible();
    await ask.getByTestId("confirm-ok").click();
    const paired = await pairing;
    expect(paired.status).toBe(200);
    expect(paired.fingerprint, "the certificate is the one Settings shows").toBe(st.fingerprint);
    const token = String((JSON.parse(paired.bytes.toString()) as { token: string }).token);
    await page.getByTestId("share-guests").click();
    await expect(page.getByTestId("share-guests-dialog")).toContainText("Test laptop");
    await page.getByTestId("share-guests-dialog-close").click();
    await expect(page.getByTestId("share-log")).toContainText("Allowed"); // (the latest event, and the dialog with all of them)
    // kept until the app closes at first; a number of days instead is remembered
    const days = page.getByTestId("share-log-days");
    await expect(days).toHaveValue("0");
    await days.selectOption("7");
    await expect(days).toHaveValue("7");
    await page.getByTestId("share-activity").click();
    await expect(page.getByTestId("share-activity-dialog")).toContainText("Test laptop");
    await page.getByTestId("share-activity-dialog-close").click();
    // Off: what was kept goes, and nothing more is written down
    await days.selectOption("-1");
    await expect(page.getByTestId("share-log")).toContainText("Keep log is off");
    await page.getByTestId("share-activity").click();
    await expect(page.getByTestId("share-activity-dialog")).toContainText("Nothing yet");
    await page.getByTestId("share-activity-dialog-close").click();
    await days.selectOption("7");
    // Reads only; hidden items' files only when shared.
    const file = await call(st.port, "/call", { ch: "canvast:read", args: ["library/shared.png"] }, token);
    expect(file.status).toBe(200);
    expect(file.bytes.equals(readFileSync(join(ws, "library", "shared.png")))).toBe(true);
    expect((await call(st.port, "/call", { ch: "canvast:write", args: ["library/x.png", [1]] }, token)).status).toBe(403);
    expect((await call(st.port, "/call", { ch: "canvast:read", args: [".canvast/hidden.json"] }, token)).status).toBe(403);
    expect((await call(st.port, "/call", { ch: "canvast:read", args: ["../outside.txt"] }, token)).status).toBe(400); // (the main process's own path rule)
    await page.getByTestId("share-hidden").check();
    expect((await call(st.port, "/call", { ch: "canvast:read", args: [".canvast/hidden.json"] }, token)).status).not.toBe(403);
    // The page never grows with use: 20 folder logins later it has the same rows, every row in the one design; the list is in a dialog.
    const panel = page.locator('[data-panel="sharing"]');
    await page.getByTestId("share-dav-on").check();
    const rows = await panel.locator(".set-row").count();
    for (let i = 0; i < 20; i++) await page.evaluate((n) => window.canvastDesktop!.share!.call("davAdd", `Device ${n}`), i);
    await page.evaluate(() => window.canvastDesktop!.share!.call("status")); // (drawn from the next status)
    await expect(panel.getByText("20 devices:")).toBeVisible();
    expect(await panel.locator(".set-row").count()).toBe(rows);
    expect(await settingsRowProblems(panel)).toEqual([]);
    await page.getByTestId("share-logins").click();
    await expect(page.getByTestId("share-logins-dialog").locator(".set-row")).toHaveCount(20);
    await page.getByTestId("share-logins-dialog-close").click();
    // Removed: refused at once. (After another tab and back: one press, one dialog.)
    await page.getByRole("tab", { name: "About" }).click();
    await page.getByRole("tab", { name: "Sharing" }).click();
    await page.getByTestId("share-guests").click();
    await expect(page.locator('[data-testid="share-guests-dialog"]')).toHaveCount(1);
    await page.getByRole("button", { name: "Remove Test laptop" }).click();
    await page.getByTestId("share-guests-dialog-close").click();
    expect((await call(st.port, "/call", { ch: "canvast:read", args: ["library/shared.png"] }, token)).status).toBe(401);
    // Guests off: the folder is still on, so the server answers it only; both off: nothing listens.
    await page.getByTestId("share-on").uncheck();
    expect((await call(st.port, "/hello", null)).status).toBe(404);
    await page.getByTestId("share-dav-on").uncheck();
    await expect(call(st.port, "/hello", null)).rejects.toThrow();
  } finally {
    await app.close();
  }
});

test("sharing (ADR 0184): a browser guest pairs, sees the host's library and canvas read-only, stays paired after a reload, and pairs again once removed", async () => {
  const ws = tempDir("cv-guest-");
  const { app, page } = await launch(ws, "userdata"); // (file names as given)
  const browser = await chromium.launch();
  try {
    await command(page, "go.library");
    await page.getByTestId("assets-import-input").setInputFiles({ name: "Shared Picture.png", mimeType: "image/png", buffer: makePng(8, 8, () => [200, 40, 40, 255]) });
    await expect(page.locator('[data-testid="asset-card"][data-name="Shared Picture.png"]')).toHaveCount(1);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await page.getByTestId("view-canvas").click(); // (the storage status is on the canvas's bar)
    await page.getByTestId("save-status").click();
    await page.getByRole("tab", { name: "Sharing" }).click();
    await page.getByTestId("share-on").check();
    const code = (await page.getByTestId("share-code").textContent())!.trim();
    const { port } = (await page.evaluate(() => window.canvastDesktop!.share!.call("status"))) as { port: number };
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true }); // (the host's own certificate: a browser warns once)
    const g = await ctx.newPage();
    g.on("pageerror", (e) => console.log(`guest page error: ${e.message}\n${e.stack ?? ""}`));
    const pair = async (): Promise<void> => {
      await g.getByTestId("prompt-input").fill(code);
      await g.getByTestId("prompt-ok").click();
      const ask = page.getByTestId("confirm-dialog").filter({ hasText: /see this workspace\?/ });
      await expect(ask).toBeVisible();
      await ask.getByTestId("confirm-ok").click();
      await g.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 60_000 });
    };
    await g.goto(`https://127.0.0.1:${port}/#debug`);
    await pair();
    // Read-only, said as a guest's; the host's library is there.
    await expect(g.getByTestId("readonly-banner")).toContainText("shared with you");
    await expect(g.getByTestId("readonly-banner").getByRole("button", { name: "Take over" })).toHaveCount(0);
    await g.getByTestId("view-assets").click();
    await expect(g.locator('[data-testid="asset-card"][data-name="Shared Picture.png"]')).toHaveCount(1, { timeout: 30_000 });
    await page.getByTestId("share-guests").click();
    await expect(page.getByTestId("share-guests-dialog")).toContainText(/on Linux/);
    await page.getByTestId("share-guests-dialog-close").click();
    // Follow the host: where the host goes, the guest goes; moving the view itself stops it.
    await g.getByTestId("view-canvas").click();
    await page.getByTestId("view-canvas").click();
    await g.getByTestId("follow-host").click();
    await expect(g.getByTestId("follow-host")).toHaveAttribute("aria-pressed", "true");
    const there = { cx: "5p0", cy: "-3p0", zi: 2, zf: 0, pz: 2 };
    await page.evaluate((c) => window.__canvastDebug.setCamera(c), there);
    await expect.poll(() => g.evaluate(() => window.__canvastDebug.camera()), { timeout: 10_000 }).toMatchObject({ cx: "5p0", cy: "-3p0", zi: 2 });
    await g.mouse.move(600, 420);
    await g.mouse.wheel(0, 100);
    await expect(g.getByTestId("follow-host")).toHaveAttribute("aria-pressed", "false");
    // A reload keeps the pairing (no code asked).
    await g.reload();
    await g.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 60_000 });
    await expect(g.getByTestId("prompt-input")).toHaveCount(0);
    // Removed by the host: the next start asks for the code again.
    await page.getByTestId("save-status").click();
    await page.getByRole("tab", { name: "Sharing" }).click();
    await page.getByTestId("share-guests").click();
    await page.getByRole("button", { name: /^Remove / }).click();
    await page.getByTestId("share-guests-dialog-close").click();
    await g.reload();
    await expect(g.getByTestId("prompt-input")).toBeVisible({ timeout: 30_000 });
  } finally {
    await browser.close();
    await app.close();
  }
});

const httpsGet = (port: number, path: string): Promise<{ status: number }> =>
  new Promise((ok, fail) => {
    const req = httpsRequest({ host: "127.0.0.1", port, path, method: "GET", rejectUnauthorized: false }, (res) => (res.resume(), res.on("end", () => ok({ status: res.statusCode ?? 0 }))));
    req.on("error", fail);
    req.end();
  });

test("sharing (ADR 0184): hidden items reach a guest only when shared, encrypted; the guest opens them with the Hidden password", async () => {
  const ws = tempDir("cv-guest-hidden-");
  const { app, page } = await launch(ws, "userdata"); // (file names as given)
  const browser = await chromium.launch();
  const secret = makePng(6, 6, () => [20, 20, 220, 255]);
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  try {
    await command(page, "go.library");
    await page.getByTestId("assets-import-input").setInputFiles([{ name: "Secret.png", mimeType: "image/png", buffer: secret }, { name: "Open.png", mimeType: "image/png", buffer: makePng(6, 6, () => [220, 20, 20, 255]) }]);
    await expect(page.locator('[data-testid="asset-card"][data-name="Open.png"]')).toHaveCount(1);
    expect(await page.evaluate(() => window.__canvastDebug.hiddenOp("set", "pw"))).toEqual({ ok: true, state: "open" });
    await page.evaluate((h) => window.__canvastDebug.libraryOp("hide", h, "1"), sha(secret));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    const sealed = files(ws).filter((f) => f.startsWith(".hidden/"));
    expect(sealed).toHaveLength(1);
    const sealedBytes = readFileSync(join(ws, sealed[0]!));
    await page.getByTestId("view-canvas").click(); // (the storage status is on the canvas's bar)
    await page.getByTestId("save-status").click();
    await page.getByRole("tab", { name: "Sharing" }).click();
    await page.getByTestId("share-on").check();
    const code = (await page.getByTestId("share-code").textContent())!.trim();
    const { port } = (await page.evaluate(() => window.canvastDesktop!.share!.call("status"))) as { port: number };
    // The folder for file managers (on this computer): the library, and the hidden items decrypted as they are read. Its own switch.
    expect((await httpsGet(port, "/dav/")).status, "off until its switch is on").toBe(404);
    await page.getByTestId("share-dav-on").check();
    const davSt = (await page.evaluate(() => window.canvastDesktop!.share!.call("status"))) as { dav: { password: string } };
    const dav = (method: string, path: string, headers: Record<string, string> = {}): Promise<{ status: number; body: Buffer }> =>
      new Promise((ok, fail) => {
        const req = httpsRequest({ host: "127.0.0.1", port, path, method, rejectUnauthorized: false, headers: { ...headers, authorization: `Basic ${Buffer.from(`me:${davSt.dav.password}`).toString("base64")}` } }, (res) => {
          const parts: Buffer[] = [];
          res.on("data", (b: Buffer) => parts.push(b));
          res.on("end", () => ok({ status: res.statusCode ?? 0, body: Buffer.concat(parts) }));
        });
        req.on("error", fail);
        req.end();
      });
    // (in the folder its kind sorts it into, or at the top)
    const listed = async (path: string): Promise<string> => {
      const text = (await dav("PROPFIND", path, { depth: "1" })).body.toString();
      const subs = [...text.matchAll(/<d:href>([^<]+\/)<\/d:href>/g)].map((m) => m[1]!).filter((h) => h !== path);
      return text + (await Promise.all(subs.map((h) => dav("PROPFIND", h, { depth: "1" }).then((r) => r.body.toString())))).join("");
    };
    expect(await listed("/dav/Library/")).toContain("Open.png");
    await expect.poll(async () => (await dav("PROPFIND", "/dav/Hidden/", { depth: "1" })).body.toString(), { timeout: 15_000 }).toContain("Secret.png");
    const got = await dav("GET", "/dav/Hidden/Secret.png");
    expect(got.status).toBe(200);
    expect(got.body.equals(secret), "decrypted as read: the original bytes").toBe(true);
    expect((await dav("PUT", "/dav/Library/x.png")).status).toBe(403);
    // Another device, as a person sets it up: Add a device…, See hidden items on in its dialog; it signs in with its own login from the network.
    await page.getByTestId("share-dav-add").click();
    await page.getByTestId("prompt-input").fill("Phone");
    await page.getByTestId("prompt-ok").click();
    await page.getByTestId("share-login-dialog").locator("[data-dav-right=hidden]").check();
    await page.getByTestId("share-login-dialog-close").click();
    const net = (await page.evaluate(() => window.canvastDesktop!.share!.call("status"))) as { addresses: string[]; davLogins: Array<{ user: string; password: string; rights: { hidden: boolean } }> };
    expect(net.davLogins.map((l) => l.rights.hidden)).toEqual([true]);
    expect(net.addresses.length, "a network address to come from").toBeGreaterThan(0);
    const phone = (method: string, path: string): Promise<{ status: number; body: string }> =>
      new Promise((ok, fail) => {
        const auth = Buffer.from(`${net.davLogins[0]!.user}:${net.davLogins[0]!.password}`).toString("base64");
        const req = httpsRequest({ host: net.addresses[0], port, path, method, rejectUnauthorized: false, headers: { depth: "1", authorization: `Basic ${auth}` } }, (res) => {
          let b = "";
          res.on("data", (d: Buffer) => (b += d.toString()));
          res.on("end", () => ok({ status: res.statusCode ?? 0, body: b }));
        });
        req.on("error", fail);
        req.end();
      });
    expect((await phone("PROPFIND", "/dav/")).body).toContain("/dav/Hidden/");
    await expect.poll(async () => (await phone("PROPFIND", "/dav/Hidden/")).body, { timeout: 15_000 }).toContain("Secret.png");
    // Locked on the host (Settings > Privacy, Lock now): the folder says so, in a note, and the activity tells it.
    await page.getByRole("tab", { name: "Privacy" }).click();
    await page.getByTestId("hidden-pw-lock").click();
    await expect(page.locator('[data-pw-card="hidden"] [data-pw-state]')).toContainText("locked", { timeout: 20_000 }); // (it writes what waits first)
    await expect(page.getByTestId("hidden-pw-lock")).toBeHidden();
    await page.getByRole("tab", { name: "Sharing" }).click();
    await expect.poll(async () => (await phone("PROPFIND", "/dav/Hidden/")).body, { timeout: 15_000 }).toContain("Locked");
    expect(((await page.evaluate(() => window.canvastDesktop!.share!.call("status"))) as { log: Array<{ what: string }> }).log.map((e) => e.what)).toContain("Folder: hidden items asked for, but they are locked on this computer");
    expect(await page.evaluate(() => window.__canvastDebug.hiddenOp("check", "pw"))).toEqual({ ok: true, state: "open" });
    const g = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
    g.on("pageerror", (e) => console.log(`guest page error: ${e.message}\n${e.stack ?? ""}`));
    await g.goto(`https://127.0.0.1:${port}/#debug`);
    await g.getByTestId("prompt-input").fill(code);
    await g.getByTestId("prompt-ok").click();
    await page.getByTestId("confirm-dialog").filter({ hasText: /see this workspace\?/ }).getByTestId("confirm-ok").click();
    await g.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 60_000 });
    const guestList = () => g.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => [e.name, !!e.hidden]).sort()));
    // Not shared: the guest has the shown item only, and the password opens nothing.
    await expect.poll(guestList, { timeout: 30_000 }).toEqual([["Open.png", false]]);
    expect((await g.evaluate(() => window.__canvastDebug.hiddenOp("check", "pw"))).ok).toBe(false);
    // Shared: the guest opens them itself, with the password.
    await page.getByTestId("share-hidden").check();
    expect(await g.evaluate(() => window.__canvastDebug.hiddenOp("check", "pw"))).toEqual({ ok: true, state: "open" });
    await expect.poll(guestList, { timeout: 30_000 }).toEqual([["Open.png", false], ["Secret.png", true]]);
    expect(readFileSync(join(ws, sealed[0]!)).equals(sealedBytes), "the host's encrypted file is as it was").toBe(true);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("sharing (ADR 0184): a guest's library of 120 pictures shows its thumbnails within 30 s, from the host's thumbnails, not the originals", async () => {
  const ws = tempDir("cv-guest-speed-");
  const { app, page } = await launch(ws, "userdata");
  const browser = await chromium.launch();
  try {
    await command(page, "go.library");
    const pics = Array.from({ length: 120 }, (_, i) => ({ name: `pic ${i}.png`, mimeType: "image/png", buffer: makePng(64, 48, (x, y) => [(i * 7) % 256, (x * 4) % 256, (y * 5) % 256, 255]) }));
    await page.getByTestId("assets-import-input").setInputFiles(pics);
    await expect.poll(() => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.length)), { timeout: 60_000 }).toBe(120);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await page.getByTestId("view-canvas").click();
    await page.getByTestId("save-status").click();
    await page.getByRole("tab", { name: "Sharing" }).click();
    await page.getByTestId("share-on").check();
    const code = (await page.getByTestId("share-code").textContent())!.trim();
    const { port } = (await page.evaluate(() => window.canvastDesktop!.share!.call("status"))) as { port: number };
    const g = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
    g.on("pageerror", (e) => console.log(`guest page error: ${e.message}`));
    await g.goto(`https://127.0.0.1:${port}/#debug`);
    await g.getByTestId("prompt-input").fill(code);
    await g.getByTestId("prompt-ok").click();
    await page.getByTestId("confirm-dialog").filter({ hasText: /see this workspace\?/ }).getByTestId("confirm-ok").click();
    await g.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 60_000 });
    const t0 = Date.now();
    await g.getByTestId("view-assets").click();
    const shown = () => g.locator('[data-testid="asset-card"] img').evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length);
    await expect.poll(shown, { timeout: 30_000 }).toBeGreaterThanOrEqual(20);
    const ms = Date.now() - t0;
    const stats = await g.evaluate(() => (window as unknown as { __canvastHostStats: Record<string, { n: number; bytes: number; ms: number }> }).__canvastHostStats);
    console.log(`guest library: ${await shown()} thumbnails in ${ms} ms; calls: ${JSON.stringify(stats)}`);
    // The originals are not read to draw thumbnails: the host's own are used.
    expect(stats["read.library"]?.n ?? 0, "originals read whole").toBeLessThan(5);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("after a crash: the next start clears what the app left (readable copies, cut-off writes, a move half done) and touches no file of the person's", async () => {
  const ws = tempDir("cv-crash-left-");
  let { app, page } = await launch(ws, "userdata");
  const sha = (f: string): string => createHash("sha256").update(readFileSync(f)).digest("hex");
  try {
    await command(page, "go.library");
    await page.getByTestId("assets-import-input").setInputFiles([{ name: "mine.png", mimeType: "image/png", buffer: makePng(8, 8, () => [10, 200, 30, 255]) }]);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await expect.poll(() => files(ws).some((f) => f.startsWith("library/") && f.endsWith(".png")), { timeout: 30_000 }).toBe(true);
    await expect.poll(() => existsSync(join(ws, ".canvast", "workspace.json"))).toBe(true);
    const userData = await app.evaluate(({ app }) => app.getPath("userData"));
    const temp = await app.evaluate(({ app }) => app.getPath("temp"));
    await app.close();
    // What a crash leaves: a hidden item's readable copy (opened in its app), a write cut off (old), a canvas parked in a move, and
    // something parked that workspace.json does not know. Beside them, the person's own files, some with names much like those.
    const opened = join(temp, `canvast-opened-${createHash("sha256").update(userData).digest("hex").slice(0, 12)}`, "x");
    mkdirSync(opened, { recursive: true });
    writeFileSync(join(opened, "secret.png"), "readable");
    const old = new Date(Date.now() - 3_600_000);
    const cutOff = join(ws, "library", ".tmp-0f8fad5b-d9cb-469f-a165-70867728950e");
    writeFileSync(cutOff, "half");
    const theirs = ["notes.tmp-2", ".tmp-keep", "draft.tmp"].map((n) => join(ws, "library", n));
    for (const f of [cutOff, ...theirs]) (writeFileSync(f, f === cutOff ? "half" : "the person's"), utimesSync(f, old, old));
    const wsFile = JSON.parse(readFileSync(join(ws, ".canvast", "workspace.json"), "utf8")) as { boards: Array<{ canvases: Array<{ id: string; file: string }> }> };
    const canvas = wsFile.boards[0]!.canvases[0]!;
    expect(existsSync(join(ws, canvas.file)), "the canvas's file, written on closing").toBe(true);
    const canvasBytes = readFileSync(join(ws, canvas.file));
    mkdirSync(join(ws, ".canvast", "moving", "unknown-id"), { recursive: true });
    renameSync(join(ws, canvas.file), join(ws, ".canvast", "moving", canvas.id));
    writeFileSync(join(ws, ".canvast", "moving", "unknown-id", "x.cvst"), "{}");
    const before = Object.fromEntries(files(ws, join(ws, "library")).map((f) => [f, sha(join(ws, f))]));
    delete before[relative(ws, cutOff)];
    // The next start.
    ({ app, page } = await launch(ws, "userdata"));
    await expect.poll(() => existsSync(opened), { message: "the readable copy is gone", timeout: 30_000 }).toBe(false);
    await expect.poll(() => existsSync(cutOff), { message: "the cut-off write is gone", timeout: 30_000 }).toBe(false);
    await expect.poll(() => existsSync(join(ws, canvas.file)), { message: "the parked canvas is back", timeout: 30_000 }).toBe(true);
    expect(readFileSync(join(ws, canvas.file)).equals(canvasBytes)).toBe(true);
    expect(existsSync(join(ws, ".canvast", "moving", canvas.id))).toBe(false);
    expect(files(ws, join(ws, ".trash")).some((f) => f.endsWith("x.cvst")), "what is not known goes to the trash, not away").toBe(true);
    const after = Object.fromEntries(files(ws, join(ws, "library")).map((f) => [f, sha(join(ws, f))]));
    expect(after, "every file of the person's as it was").toEqual(before);
  } finally {
    await app.close();
  }
});

test("deleted library items stay deleted after a restart: an unused one goes to .trash at once, a placed one once undo no longer needs it; neither comes back", async () => {
  const ws = tempDir("cv-del-restart-");
  let { app, page } = await launch(ws);
  const listing = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.map((e) => e.name).sort()));
  const inLibrary = () => files(ws).filter((f) => f.startsWith("library/")).map((f) => f.slice(f.lastIndexOf("/") + 1)).sort();
  const trashed = () => files(ws).filter((f) => f.startsWith(".trash/library/")).map((f) => f.slice(f.lastIndexOf("/") + 1)).sort();
  const pic = (c: number) => makePng(4, 4, () => [c, 40, 200 - c, 255]);
  try {
    await command(page, "go.library");
    await page.getByTestId("assets-import-input").setInputFiles([{ name: "keep.png", mimeType: "image/png", buffer: pic(10) }, { name: "gone.png", mimeType: "image/png", buffer: pic(90) }, { name: "lost.png", mimeType: "image/png", buffer: pic(130) }, { name: "edited.md", mimeType: "text/markdown", buffer: Buffer.from("# Edited\n\nfirst words\n") }]);
    await page.getByTestId("view-canvas").click();
    await page.getByTestId("import-input").setInputFiles({ name: "placed.png", mimeType: "image/png", buffer: pic(170) });
    await expect.poll(listing, { timeout: 30_000 }).toEqual(["edited.md", "gone.png", "keep.png", "lost.png", "placed.png"]);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    const hashOf = (name: string) => page.evaluate((n) => window.__canvastDebug.assetListing().then((l) => l.entries.find((e) => e.name === n)!.hash), name);
    // A note edited outside the app just before (its file no longer what the item was made from): still the file the person deletes.
    const note = files(ws).find((f) => f.startsWith("library/") && f.endsWith("edited.md"))!;
    appendFileSync(join(ws, note), "words added in another app\n");
    // An item whose record names no file any more (changed outside the app, its new version never taken in): it goes too, with nothing to move to
    // the trash (it stayed deleted for good, saying at every change that its file could not be moved).
    rmSync(join(ws, files(ws).find((f) => f.startsWith("library/") && f.endsWith("lost.png"))!));
    await page.evaluate(async (hash) => {
      const lib = window.canvastDesktop!.lib;
      const { file: _f, ...rec } = (await lib.get([hash]))[0]![2]!;
      await lib.apply([{ t: "rec", hash, v: rec as never }]);
    }, await hashOf("lost.png"));
    expect(await page.evaluate((h) => window.__canvastDebug.deleteEverywhere(h), [await hashOf("gone.png"), await hashOf("placed.png"), await hashOf("edited.md"), await hashOf("lost.png")])).toBe(4);
    await expect.poll(listing).toEqual(["keep.png"]);
    await expect.poll(() => page.evaluate(async () => (JSON.parse(await window.canvastDesktop!.lib.entries("deleted")) as Array<{ name: string }>).map((e) => e.name)), { message: "only the placed one waits (for undo)" }).not.toContain("lost.png");
    await expect.poll(trashed, { message: "the unused ones go to .trash at once, the edited note too" }).toEqual(expect.arrayContaining(["gone.png", "edited.md"]));
    await page.evaluate(() => window.__canvastDebug.flushStorage());
  } finally {
    await app.close();
  }
  // Started again (twice): what was deleted stays deleted, its file in .trash, never taken in again as a new item.
  for (const round of [1, 2]) {
    ({ app, page } = await launch(ws));
    try {
      await expect.poll(trashed, { message: `round ${round}: the placed one goes to .trash once no undo needs it`, timeout: 30_000 }).toEqual(["edited.md", "gone.png", "placed.png"]);
      for (let i = 0; i < 4; i++) {
        expect(await listing(), `round ${round}: nothing deleted came back`).toEqual(["keep.png"]);
        expect(inLibrary()).toEqual(["keep.png"]);
        await page.waitForTimeout(1500);
      }
    } finally {
      await app.close();
    }
  }
});

test("the Notes view's calendar on the desktop: with no calendar yet, a double-click on a day and the Event button open the event dialog, and the event is saved into a .ics file", async () => {
  const ws = tempDir("canvast-calendar-");
  const { app, page } = await launch(ws);
  await command(page, "go.notes", { tab: "calendar" });
  const day = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
  const cell = page.locator(`#notes-view .pl-day[data-day="${day}"]`);
  await cell.dblclick({ position: { x: 4, y: 4 } });
  const dlg = page.getByTestId("event-dialog");
  await expect(dlg, `the event dialog (notices: ${await page.locator("#notices").textContent()})`).toBeVisible({ timeout: 15_000 });
  await dlg.locator('[name="title"]').fill("Life drawing");
  await dlg.locator("button[value=ok]").click();
  await expect(cell.locator(".pl-ev").filter({ hasText: "Life drawing" })).toHaveCount(1);
  // The Event button, now that a calendar is there.
  await page.locator('#notes-view .pl-head-actions [data-new-event]').click();
  await expect(dlg).toBeVisible();
  await dlg.locator('[name="title"]').fill("Ink day");
  await dlg.locator("button[value=ok]").click();
  await expect.poll(() => files(ws).filter((f) => f.endsWith(".ics")).map((f) => readFileSync(join(ws, f), "utf8")).join(""), { timeout: 15_000 }).toContain("SUMMARY:Ink day");
  await app.close();
});

test("New kanban clicked four times fast: four at once in the list, never more or fewer while their files are written, each file kept under its name; two notes the folder names its own way stay two", async () => {
  const ws = tempDir("canvast-kanbans-");
  const { app, page } = await launch(ws);
  await command(page, "go.kanban");
  await expect(page.locator("#notes-view .pl-side-new").first()).toBeVisible();
  // What the list shows, looked at every 20 ms from the first click on.
  const took = await page.evaluate(async () => {
    const w = window as { seen?: string[] };
    const list = () => [...document.querySelectorAll('#notes-view [data-side="boards"] .pl-side-name')].map((e) => e.textContent).join(", ");
    w.seen = [];
    const from = performance.now();
    for (let i = 0; i < 4; i++) document.querySelector<HTMLElement>('#notes-view [data-side="boards"] .pl-side-new')!.click();
    setInterval(() => w.seen!.at(-1) !== list() && w.seen!.push(list()), 20);
    while (document.querySelectorAll("#notes-view [data-board-pick]").length < 4 && performance.now() - from < 5000) await new Promise((r) => setTimeout(r, 5));
    return performance.now() - from;
  });
  expect(took, "shown at once").toBeLessThan(500);
  // A card written into the one shown before its file is there.
  const board = (await page.locator('#notes-view [data-board-pick][aria-pressed="true"]').getAttribute("data-board-pick"))!;
  await command(page, "planner.addCard", { board, col: 0, text: "Ink cover" });
  const inFolder = (re: RegExp) => files(ws).filter((f) => f.startsWith("library/") && re.test(basename(f)));
  await expect.poll(() => inFolder(/^kanban/i).length, { timeout: 20_000 }).toBe(4);
  await page.evaluate(() => window.__canvastDebug.flushStorage());
  await page.waitForTimeout(1500);
  // (one picture from the fourth click to the end: the four, nothing come or gone)
  const four = "Kanban, Kanban 2, Kanban 3, Kanban 4";
  const seen = await page.evaluate(() => (window as { seen?: string[] }).seen!);
  expect(seen, seen.join(" | ")).toContain(four);
  expect(seen.slice(seen.indexOf(four)), seen.join(" | ")).toEqual([four]);
  expect(inFolder(/^kanban/i).every((f) => /^kanban-\d{8}-\d{6}(-\d)?\.md$/.test(basename(f))), inFolder(/^kanban/i).join(", ")).toBe(true);
  expect(inFolder(/^kanban/i).filter((f) => readFileSync(join(ws, f), "utf8").includes("- [ ] Ink cover"))).toHaveLength(1);
  // Two notes at once: "Untitled.md" and "Untitled 2.md", and each stays one note.
  await page.evaluate(() => Promise.all([1, 2].map(() => window.__canvastDebug.runCommand("planner.newNote", {}, "test"))));
  const most = await page.evaluate(async () => {
    let n = 0;
    for (let i = 0; i < 150; i++) {
      n = Math.max(n, window.__canvastDebug.plannerRows().filter((r) => /^untitled/i.test(r.name)).length);
      await new Promise((r) => setTimeout(r, 20));
    }
    return n;
  });
  await expect.poll(() => inFolder(/^Untitled 2\.md$/).length, { timeout: 20_000 }).toBe(1);
  expect(most, "never listed twice").toBe(2);
  await app.close();
});

test("empty files are each a file of their own: put back, renamed or two at once they keep their names, nothing moves to -2, and none is a copy of another (B146)", async () => {
  const ws = tempDir("cv-empty-");
  const L = join(ws, "library");
  mkdirSync(join(L, "art"), { recursive: true });
  mkdirSync(join(L, "misc"), { recursive: true });
  writeFileSync(join(L, "art/pic.png"), makePng(3, 2, () => [220, 30, 30, 255]));
  // (four empty files at once, two named alike in other capitals: four items, as named)
  for (const f of ["misc/jc.txt", "misc/sti.txt", "art/Notes.txt", "art/notes.txt"]) writeFileSync(join(L, f), "");
  const txt = (): string[] => files(ws).filter((f) => f.endsWith(".txt"));
  let { app, page } = await launch(ws);
  const listing = () => page.evaluate(() => window.__canvastDebug.assetListing().then((l) => l.entries.filter((e) => e.name.endsWith(".txt")).map((e) => [e.name, e.present]).sort()));
  try {
    await expect.poll(listing, { timeout: 15_000 }).toEqual([["Notes.txt", true], ["jc.txt", true], ["notes.txt", true], ["sti.txt", true]]);
    writeFileSync(join(L, "art/WORK IN PROGRESS.txt"), "");
    await expect.poll(async () => (await listing()).length, { timeout: 10_000 }).toBe(5);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
  } finally {
    await app.close();
  }
  rmSync(join(L, "art/WORK IN PROGRESS.txt"));
  rmSync(join(L, "misc/jc.txt"));
  ({ app, page } = await launch(ws));
  try {
    // (jc.txt gone is missing: sti.txt is not taken for it)
    await expect.poll(listing, { timeout: 15_000 }).toEqual([["Notes.txt", true], ["WORK IN PROGRESS.txt", false], ["jc.txt", false], ["notes.txt", true], ["sti.txt", true]]);
    // Made again in other capitals: the missing one of that name is back under the new name, and the file stays as it was made.
    writeFileSync(join(L, "art/work in progress.txt"), "");
    await expect.poll(listing, { timeout: 10_000 }).toEqual([["Notes.txt", true], ["jc.txt", false], ["notes.txt", true], ["sti.txt", true], ["work in progress.txt", true]]);
    // Renamed in the file manager: the item follows, no new one, none missing.
    renameSync(join(L, "art/work in progress.txt"), join(L, "art/wip.txt"));
    await expect.poll(listing, { timeout: 10_000 }).toEqual([["Notes.txt", true], ["jc.txt", false], ["notes.txt", true], ["sti.txt", true], ["wip.txt", true]]);
    await page.evaluate(() => window.__canvastDebug.flushStorage());
    await page.waitForTimeout(1500);
    expect(txt()).toEqual(["library/art/Notes.txt", "library/art/notes.txt", "library/art/wip.txt", "library/misc/sti.txt"]);
    await command(page, "go.library");
    await page.getByTestId("assets-search").fill("is:copy");
    await expect(page.locator('[data-testid="asset-card"]')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test("in the desktop app's own window, what floats over a painting's vector layer is drawn over its shapes: the tooltip and a menu, as the window's picture shows them", async () => {
  const { tipOverStage, underShows, vectorOverStage, overShapes } = await import("./floating-over");
  const workspace = tempDir("canvast-float-");
  // (the window on the screen, not hidden: its own picture is what the graphics put on the screen)
  const app = await electron.launch({
    args: [join(buildDir(), "desktop"), `--workspace=${workspace}`, `--user-data-dir=${workspace}-userdata`],
    env: { ...process.env, CANVAST_HIDDEN: "0", CANVAST_HASH: "#debug", CANVAST_EXPORT_DIR: `${workspace}-exports`, CANVAST_NO_OPEN: "1" },
  });
  const page = await app.firstWindow();
  await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 30_000 });
  await page.evaluate(() => window.__canvastDebug.setSetting("ui.properties", "bar"));
  await command(page, "go.painting");
  await command(page, "painting.new", { width: 800, height: 600 });
  await expect.poll(async () => ((await page.evaluate(() => window.__canvastDebug.painting())) as unknown as { open: boolean }).open).toBe(true);
  // (the window's own picture: a page screenshot takes the focus, and a tip goes when the window loses it)
  const shot = async (clip: { x: number; y: number; width: number; height: number }): Promise<Buffer> =>
    Buffer.from(await app.evaluate(async ({ BrowserWindow }, c) => (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage(c)).toPNG().toString("base64"), clip), "base64");
  await vectorOverStage(page);
  expect(await underShows(page, await tipOverStage(page), shot), "the tooltip over the vector layer's shapes").toBeLessThan(0.02);
  await page.mouse.move(2, 2);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Edit" });
  await expect(menu).toBeVisible();
  const on = await overShapes(page, (await menu.boundingBox())!);
  expect(on, "the Edit menu lands over the painting").not.toBeNull();
  expect(await underShows(page, on!, shot), "the Edit menu over the vector layer's shapes").toBeLessThan(0.02);
  await app.close();
});
