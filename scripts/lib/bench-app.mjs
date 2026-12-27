// Open canvast for a bench driven with real input: a desktop AppImage (started on its own throwaway workspace and profile, never the
// person's, reached over the DevTools port, its window maximised), or the single-file build in Chromium (CANVAST_BUILD_DIR, default dist).
// Both open with the debug hook (#debug). Returns { page, browser, close }.
import { _electron as electron, chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function openApp(target, { port = 9333, viewport = { width: 1600, height: 1000 } } = {}) {
  if (target && /\.AppImage$/i.test(target)) {
    const dir = mkdtempSync(join(tmpdir(), "canvast-bench-"));
    mkdirSync(join(dir, "data"), { recursive: true });
    // (the window's place and size, as the app keeps them: maximised)
    writeFileSync(join(dir, "data", "window.json"), JSON.stringify({ bounds: { width: 1920, height: 1080, x: 0, y: 0 }, maximized: true }));
    const proc = spawn(resolve(target), [`--workspace=${join(dir, "ws")}`, `--user-data-dir=${join(dir, "data")}`, `--remote-debugging-port=${port}`], { stdio: "ignore" });
    const close = async () => {
      try { proc.kill("SIGTERM"); } catch {}
      await wait(3000);
      try { rmSync(dir, { recursive: true, force: true }); } catch {}
    };
    let browser, page;
    for (let i = 0; i < 60 && !browser; i++) { try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch { await wait(500); } }
    for (let i = 0; i < 60 && browser && !page; i++) { page = browser.contexts().flatMap((c) => c.pages()).find((p) => /app:/.test(p.url())); if (!page) await wait(500); }
    if (!page) { await close(); throw new Error("the AppImage did not open a window"); }
    await page.goto(page.url().split("#")[0] + "#debug");
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined", null, { timeout: 60000 });
    await wait(2000);
    return { page, browser, close };
  }
  // ("desktop": the desktop build (CANVAST_DESKTOP_DIR, else dist-desktop) in Electron, on a throwaway workspace and profile: its page
  // may share memory with workers, so the painting's helpers work on every core)
  if (target === "desktop") {
    const dir = mkdtempSync(join(tmpdir(), "canvast-bench-"));
    const app = await electron.launch({
      args: [resolve(process.env.CANVAST_DESKTOP_DIR ?? "dist-desktop"), `--workspace=${join(dir, "ws")}`, `--user-data-dir=${join(dir, "data")}`],
      env: { ...process.env, CANVAST_HASH: "#debug", CANVAST_NO_OPEN: "1" },
      timeout: 600_000,
    });
    const page = await app.firstWindow({ timeout: 600_000 });
    await page.setViewportSize(viewport).catch(() => undefined);
    await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined" && !document.querySelector(".boot-screen:not([hidden]), .startup-screen:not([hidden])"), null, { timeout: 600_000 });
    await wait(2000);
    const close = async () => {
      await app.close().catch(() => undefined);
      try { rmSync(dir, { recursive: true, force: true }); } catch {}
    };
    return { page, browser: null, close };
  }
  // (HEADED=1: a window on the screen, drawn by the computer's own graphics card rather than the browser's imitation of one)
  const browser = await chromium.launch(process.env.HEADED === "1" ? { headless: false, args: ["--ignore-gpu-blocklist"] } : {});
  const page = await browser.newPage({ viewport });
  await page.goto(pathToFileURL(resolve(process.env.CANVAST_BUILD_DIR ?? "dist", "canvast.html")).href + "#debug");
  await page.waitForFunction(() => typeof window.__canvastDebug !== "undefined");
  await wait(1000);
  return { page, browser, close: () => browser.close() };
}
