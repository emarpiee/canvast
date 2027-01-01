import { test } from "./harness";
import type { Page } from "@playwright/test";

// Probe (not kept): how UI text in a dialog gets selected with real input, with the app's styles as they are and with radios not selectable.
async function dialog(page: Page, fix: boolean): Promise<void> {
  await page.evaluate((f) => {
    document.querySelectorAll("dialog.probe").forEach((d) => d.remove());
    if (f && !document.getElementById("probe-fix")) { const s = document.createElement("style"); s.id = "probe-fix"; s.textContent = `input[type=radio], input[type=checkbox] { -webkit-user-select: none; user-select: none; }`; document.head.append(s); }
    const d = document.createElement("dialog");
    d.className = "confirm probe";
    d.innerHTML = `<h2 id="pt">Close “x”?</h2><p id="pline">It has changes that are not saved.</p><div class="choose-list" role="radiogroup"><label class="choose-item is-checked" id="l1"><input type="radio" name="choose" value="save" checked id="r1"><span><strong id="s1">Save</strong><small id="h1">Saved into the library, then closed</small></span></label><label class="choose-item" id="l2"><input type="radio" name="choose" value="discard" id="r2"><span><strong id="s2">Discard</strong><small id="h2">Closed without its changes</small></span></label></div><div class="confirm-actions"><button type="button">Cancel</button><button type="button" class="is-primary">Close</button></div>`;
    document.body.append(d);
    d.showModal();
    d.querySelector<HTMLInputElement>("input:checked")!.focus();
    getSelection()?.removeAllRanges();
  }, fix);
}
const sel = (page: Page) => page.evaluate(() => JSON.stringify(getSelection()?.toString() ?? ""));
const at = async (page: Page, id: string, fx = 0.3, fy = 0.5) => { const b = (await page.locator(`#${id}`).boundingBox())!; return { x: b.x + b.width * fx, y: b.y + b.height * fy }; };

for (const fix of [false, true])
  test(`probe: dialog text selection, radios ${fix ? "not selectable" : "as now"}`, async ({ app, browserName }) => {
    const p = app.page;
    const out: string[] = [];
    const run = async (name: string, f: () => Promise<void>) => { await dialog(p, fix); await f(); out.push(`${name}: ${await sel(p)}`); await p.mouse.up().catch(() => {}); };
    await dialog(p, fix);
    out.push(`computed: ${await p.evaluate(() => ["r1", "l1", "s1", "h1", "pline"].map((i) => `${i}=${getComputedStyle(document.getElementById(i)!).userSelect || (getComputedStyle(document.getElementById(i)!) as unknown as Record<string, string>)["webkitUserSelect"]}`).join(" "))}`);
    await run("drag help1 -> help2", async () => { const a = await at(p, "h1"), b = await at(p, "h2", 0.9); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 10 }); await p.mouse.up(); });
    await run("drag name1 -> help2", async () => { const a = await at(p, "s1"), b = await at(p, "h2", 0.9); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 10 }); await p.mouse.up(); });
    await run("drag from radio1 -> help2", async () => { const a = await at(p, "r1", 0.5), b = await at(p, "h2", 0.9); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 10 }); await p.mouse.up(); });
    await run("drag line -> help2", async () => { const a = await at(p, "pline", 0.1), b = await at(p, "h2", 0.9); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 10 }); await p.mouse.up(); });
    await run("drag backdrop -> help2", async () => { const b = await at(p, "h2", 0.9); await p.mouse.move(5, 5); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 10 }); await p.mouse.up(); });
    await run("dblclick help1", async () => { const a = await at(p, "h1"); await p.mouse.dblclick(a.x, a.y); });
    await run("tripleclick help1", async () => { const a = await at(p, "h1"); await p.mouse.click(a.x, a.y, { clickCount: 3 }); });
    await run("ctrl+a radio focused", async () => { await p.keyboard.press("ControlOrMeta+a"); });
    await run("shift+click help2 after click help1", async () => { const a = await at(p, "h1"), b = await at(p, "h2", 0.9); await p.mouse.click(a.x, a.y); await p.keyboard.down("Shift"); await p.mouse.click(b.x, b.y); await p.keyboard.up("Shift"); });
    await run("click label then shift+arrow", async () => { const a = await at(p, "h1"); await p.mouse.click(a.x, a.y); await p.keyboard.press("Shift+ArrowRight"); await p.keyboard.press("Shift+End"); });
    console.log(`PROBE ${browserName} fix=${fix}\n  ${out.join("\n  ")}`);
  });
