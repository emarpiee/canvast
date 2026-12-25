// A look at the colour pickers (to lay them out by what is drawn, not by guessing): the painting's Colour panel floated and sized as a
// small, a short, a narrow, a wide and a large panel, in each of the picker's layouts, a picture of each saved (look-colour-<layout>-
// <size>.png); then the colour popover the rest of the app opens. Run from the repo root after a build: node scripts/look-colour.mjs
import { openApp } from "./lib/bench-app.mjs";

const { page, close } = await openApp(undefined, { viewport: { width: 1600, height: 1000 } });
const run = async (id, o = {}) => {
  const r = await page.evaluate(([i, x]) => window.__canvastDebug.runCommand(i, x, "test"), [id, o]);
  if (!r?.ok) throw new Error(`${id}: ${r?.error ?? ""}`);
};
const SIZES = [["small", 330, 430], ["medium", 400, 470], ["short", 330, 260], ["narrow", 240, 600], ["wide", 860, 330], ["large", 860, 760]];
try {
  await run("go.painting");
  await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
  await run("painting.new", { width: 1200, height: 800 });
  // (as used: colours painted with, so the history shows patches; colours saved, so the picker's saved row has some)
  for (const hex of ["#808080", "#ffffff", "#7a1f2b", "#000000", "#a780c8", "#2f6f5a", "#d0a040", "#3060c0", "#c05080", "#40a0a0", "#e0c090", "#203050"]) {
    await run("painting.colour", { hex });
    await run("painting.stroke", { points: [[100, 100, 1], [200, 120, 1]] });
  }
  await run("painting.commonColours").catch(() => {});
  await run("painting.showPanel", { panel: "colour", on: true });
  await page.evaluate(() => window.__canvastDebug.setSetting("ui.theme", "dark"));
  await page.waitForTimeout(300);
  const panel = page.getByTestId("painting-panel-colour");
  const pick = (v) => panel.evaluate((p, v) => {
    const s = [...p.querySelectorAll("select")].find((x) => [...x.options].some((o) => o.value === v));
    if (s) (s.value = v, s.dispatchEvent(new Event("change", { bubbles: true })));
  }, v);
  // (first as it really is: in the dock beside the painting, then floated in a window of its own, the dock's edges and scrollbar room in)
  for (const where of ["docked", "float"]) {
    if (where === "float") await run("painting.dockPanel", { panel: "colour", float: true });
    await page.waitForTimeout(400);
    for (const v of ["wheel", "plane", "sliders"]) {
      await pick(v);
      await page.waitForTimeout(300);
      const box = where === "float" ? page.locator(".pt-float").filter({ has: panel }) : page.locator(".pt-dgroup").filter({ has: panel });
      await box.screenshot({ path: `look-colour-${where}-${v}.png` }).catch((e) => console.log(where, v, String(e).slice(0, 120)));
    }
  }
  await run("painting.dockPanel", { panel: "colour", float: false });
  await page.waitForTimeout(400);
  // (as a person sizes it: a long colour history, Layers under the Colour panel, the splitter between them dragged up and down in steps; at
  // each step the picker must come to rest (its layout and ring the same over a second) and nothing be cut)
  try {
    for (let i = 0; i < 30; i++) {
      await run("painting.colour", { hex: `#${((i * 2654435761) >>> 8 & 0xffffff).toString(16).padStart(6, "0")}` });
      await run("painting.stroke", { points: [[300 + i * 10, 300, 1], [320 + i * 10, 330, 1]] });
    }
    await run("painting.showPanel", { panel: "layers", on: true });
    await run("painting.showPanel", { panel: "colour", on: true });
    await pick("wheel");
    await page.waitForTimeout(400);
    // (the splitter right under the Colour panel's row)
    const sb = await panel.evaluate((p) => {
      const row = p.closest(".pt-drow"), s = row?.nextElementSibling;
      if (!s || !s.matches(".pt-dsplit")) return null;
      const r = s.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    if (!sb) throw new Error("no splitter between the Colour panel and the next row");
    const x = sb.x + sb.width / 2;
    let y = sb.y + sb.height / 2;
    for (const [k, dy] of [[1, -120], [2, -80], [3, -60], [4, 200], [5, 90]]) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let s = 1; s <= 8; s++) await page.mouse.move(x, y + (dy * s) / 8);
      await page.mouse.up();
      y += dy;
      await page.waitForTimeout(300);
      const states = [];
      for (let s = 0; s < 10; s++) {
        states.push(await panel.evaluate((p) => { const c = p.querySelector(".cp"), r = p.querySelector(".cp-wheel, .cp-disc, .cp-plane"); return `${c?.dataset.flow}:${r?.offsetWidth}x${r?.offsetHeight}`; }));
        await page.waitForTimeout(100);
      }
      const changes = states.filter((s, i) => i && s !== states[i - 1]).length;
      const g = await page.locator(".pt-dgroup").filter({ has: panel }).boundingBox();
      console.log(`resize ${k}: group ${Math.round(g?.height ?? 0)} px tall, layout changes over a second: ${changes}${changes ? " (NOT AT REST: " + [...new Set(states)].join(" / ") + ")" : ""}`);
      await page.locator(".pt-area").filter({ has: panel }).screenshot({ path: `look-colour-resize-${k}.png` }).catch((e) => console.log("resize shot", String(e).slice(0, 120)));
    }
    // (the top bar's Opacity and Size: off, then each pressure switch on, its slider split in two at its own width)
    const values = page.locator("[data-tb=values]").first();
    await values.screenshot({ path: "look-press-off.png" }).catch((e) => console.log("press off", String(e).slice(0, 120)));
    for (const w of ["opacity", "size"]) await page.locator(`[data-press="${w}"]`).first().click().catch((e) => console.log("press", w, String(e).slice(0, 120)));
    await page.waitForTimeout(300);
    await values.screenshot({ path: "look-press-on.png" }).catch((e) => console.log("press on", String(e).slice(0, 120)));
    console.log("press widths:", await values.evaluate((v) => [...v.querySelectorAll("[data-press-value]")].map((b) => `${b.dataset.pressValue} ${Math.round(b.getBoundingClientRect().width)}`).join(", ")));
    // (the wheel on the strip lying down scrolls it sideways)
    const lying = panel.locator('.pt-strip[data-align="horizontal"] .pt-strip-cells').first();
    if (await lying.count()) {
      const lb = await lying.boundingBox();
      await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2);
      const before = await lying.evaluate((e) => e.scrollLeft);
      await page.mouse.wheel(0, 200);
      await page.waitForTimeout(200);
      console.log(`wheel on the lying strip: scrollLeft ${before} -> ${await lying.evaluate((e) => e.scrollLeft)}`);
    }
    // (a panel dropped at the dock's edge beside the Colour panel: it goes beside it, a new column)
    const vt = page.getByRole("tab", { name: "Versions" }).first();
    const tb = await vt.boundingBox().catch(() => null);
    const cg = await page.locator(".pt-dgroup").filter({ has: panel }).boundingBox();
    if (tb && cg) {
      await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
      await page.mouse.down();
      for (let s = 1; s <= 12; s++) await page.mouse.move(tb.x + (cg.x - 12 - tb.x) * s / 12, tb.y + (cg.y + cg.height / 2 - tb.y) * s / 12);
      await page.locator(".pt-area").filter({ has: panel }).screenshot({ path: "look-dock-beside-preview.png" }).catch(() => {});
      await page.mouse.up();
      await page.waitForTimeout(400);
      await page.locator(".pt-area").filter({ has: panel }).screenshot({ path: "look-dock-beside.png" }).catch(() => {});
      console.log("dock beside:", await page.evaluate(() => [...document.querySelectorAll(".pt-drow")].map((r) => r.querySelectorAll(".pt-dgroup").length).join(",")));
    } else console.log("dock beside: no Versions tab");
  } catch (e) { console.log("resize", String(e).slice(0, 200)); }
  // (title bars off: the panel's own buttons keep a thin row)
  await run("painting.workspace", { titles: false });
  await page.waitForTimeout(400);
  await page.locator(".pt-dgroup").filter({ has: panel }).screenshot({ path: "look-colour-notitles.png" }).catch((e) => console.log("notitles", String(e).slice(0, 120)));
  await page.locator(".pt-dgroup").filter({ has: page.getByTestId("painting-panel-layers") }).screenshot({ path: "look-layers-notitles.png" }).catch(() => {});
  await run("painting.workspace", { titles: true });
  await page.waitForTimeout(400);
  // (the menus: the colour model list with its words, and the Filter menu: names over descriptions, one line a row)
  await panel.locator(".cp-model").click().catch((e) => console.log("model list", String(e).slice(0, 120)));
  await page.waitForTimeout(400);
  await page.locator(".combo-pop").screenshot({ path: "look-menu-models.png" }).catch((e) => console.log("model list shot", String(e).slice(0, 120)));
  await page.keyboard.press("Escape");
  await page.locator("[data-filter-menu]").first().click().catch((e) => console.log("filter menu", String(e).slice(0, 120)));
  await page.waitForTimeout(400);
  await page.locator(".pop-menu").last().screenshot({ path: "look-menu-filter.png" }).catch((e) => console.log("filter shot", String(e).slice(0, 120)));
  await page.keyboard.press("Escape");
  // (the Panels menu: each panel's own icon and what it is for)
  await page.locator("[data-panels]").first().click().catch((e) => console.log("panels menu", String(e).slice(0, 120)));
  await page.waitForTimeout(400);
  await page.locator(".pop-menu").last().screenshot({ path: "look-menu-panels.png" }).catch((e) => console.log("panels shot", String(e).slice(0, 120)));
  await page.keyboard.press("Escape");
  // (the Layers panel with its find row open: colour labels, the name to find, then blending and opacity)
  await run("painting.showPanel", { panel: "layers", on: true });
  await page.getByRole("button", { name: "Filter the layers" }).first().click().catch((e) => console.log("layers filter", String(e).slice(0, 120)));
  await page.waitForTimeout(400);
  await page.locator(".pt-dgroup").filter({ has: page.getByTestId("painting-panel-layers") }).screenshot({ path: "look-layers-find.png" }).catch((e) => console.log("layers shot", String(e).slice(0, 120)));
  // (a reference image picked: canvast's box, square handles, the round turn handle, and the tag over the turn handle)
  try {
    const screenOf = async (x, y) => {
      const st = await page.evaluate(() => window.__canvastDebug.painting());
      const r = await page.locator(".pt-stage").boundingBox();
      const dx = (x - st.pose.cx) * st.pose.zoom, dy = (y - st.pose.cy) * st.pose.zoom;
      return { x: r.x + r.width / 2 + dx, y: r.y + r.height / 2 + dy };
    };
    await run("painting.tool", { tool: "refImages" });
    await run("painting.referenceAdd", { from: "visible" });
    await page.waitForTimeout(500);
    const st = await page.evaluate(() => window.__canvastDebug.painting());
    const c = await screenOf(st.width / 2, st.height / 2);
    await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(300);
    await run("painting.referenceTransform", { act: "cw" });
    await page.waitForTimeout(300);
    const ref = (await page.evaluate(() => window.__canvastDebug.painting())).references.list[0];
    const xs = [0, ref.w].flatMap((x) => [0, ref.h].map((y) => ref.m[0] * x + ref.m[2] * y + ref.m[4]));
    const ys = [0, ref.w].flatMap((x) => [0, ref.h].map((y) => ref.m[1] * x + ref.m[3] * y + ref.m[5]));
    const e = await screenOf(Math.max(...xs), (Math.min(...ys) + Math.max(...ys)) / 2);
    await page.mouse.move(e.x + 26, e.y);
    await page.waitForTimeout(300);
    await page.locator(".pt-stage").screenshot({ path: "look-ref-gizmo.png" });
    // (the Transform tool's box: the same look, its round turn handle and its turn point)
    await run("painting.assistantView", { references: false }).catch(() => {});
    await run("painting.tool", { tool: "transform" });
    await page.waitForTimeout(500);
    await page.locator(".pt-stage").screenshot({ path: "look-transform-gizmo.png" });
    // (turned: a press outside the box turns it; the box stays whole, the canvas's turn cursor, the angle in a tag)
    const sbx = await page.locator(".pt-stage").boundingBox(), o = { x: sbx.x + 720, y: sbx.y + 90 }, o2 = { x: sbx.x + 720, y: sbx.y + 420 };
    await page.mouse.move(o.x, o.y);
    await page.waitForTimeout(200);
    console.log("turn cursor:", await page.locator(".pt-stage canvas").first().evaluate((el) => getComputedStyle(el).cursor.slice(0, 40)));
    await page.mouse.down();
    for (let s2 = 1; s2 <= 10; s2++) await page.mouse.move(o.x + (o2.x - o.x) * s2 / 10, o.y + (o2.y - o.y) * s2 / 10);
    await page.waitForTimeout(200);
    await page.locator(".pt-stage").screenshot({ path: "look-transform-turning.png" });
    await page.mouse.up();
    await page.keyboard.press("Escape");
    await run("painting.tool", { tool: "brush" });
  } catch (err) { console.log("ref gizmo", String(err).slice(0, 160)); }
  // (the quick pick: Ctrl and a press on the strokes takes their colour, with the right button on the white the second colour)
  try {
    const sw = (w) => page.locator(`[data-swatch="${w}"]`).first().evaluate((el) => el.style.getPropertyValue("--pt-sw"));
    const sb = (await page.locator(".pt-stage").boundingBox());
    const before = [await sw("main"), await sw("second")];
    await page.keyboard.down("Control");
    await page.mouse.click(sb.x + 330, sb.y + 340);
    await page.mouse.click(sb.x + 700, sb.y + 500, { button: "right" });
    await page.keyboard.up("Control");
    await page.waitForTimeout(300);
    console.log("quick pick:", before.join(" "), "->", await sw("main"), await sw("second"), "pie open:", await page.locator(".pt-pie, [data-pie]").count());
  } catch (err) { console.log("quick pick", String(err).slice(0, 160)); }
  // (the default brushes: the original's own presets, listed with their pictures; the Blender Blur picked and painted with)
  try {
    await run("painting.showPanel", { panel: "brushes", on: true });
    await page.waitForFunction(() => document.querySelectorAll(".pt-brush[data-brush^='file:']").length > 50, null, { timeout: 30000 }).catch(() => {});
    console.log("default brushes:", await page.locator(".pt-brush[data-brush^='file:']").count(), "first-made shown:", await page.locator(".pt-brush[data-brush='ink']").count());
    await page.locator(".pt-dgroup").filter({ has: page.getByTestId("painting-panel-brushes") }).screenshot({ path: "look-default-brushes.png" }).catch((e) => console.log("brushes shot", String(e).slice(0, 120)));
    console.log("blur pick:", JSON.stringify(await run("painting.brush", { id: "file:k)_Blender_Blur.kpp" })));
  } catch (err) { console.log("default brushes", String(err).slice(0, 160)); }
  try {
    // (a default mask picked: shown over the Colour panel's disc, with its toolbar)
    await run("painting.showPanel", { panel: "gamut", on: true });
    await page.locator("[data-mask]").first().waitFor({ timeout: 15000 });
    console.log("default masks", await page.locator("[data-mask]").count());
    await page.locator('[data-mask="Complementary.kgm"]').click();
    await run("painting.showPanel", { panel: "colour", on: true });
    const cp = page.getByTestId("painting-colour");
    await cp.locator("select[data-view-select]").selectOption("circle");
    await page.waitForTimeout(500);
    await cp.screenshot({ path: "look-disc-mask.png" });
    await page.getByTestId("painting-gamut").screenshot({ path: "look-gamut-panel.png" });
    await cp.locator("select[data-view-select]").selectOption("wheel");
  } catch (err) { console.log("disc mask", String(err).slice(0, 200)); }
  try {
    // (the timelapse: its settings, and its Export window)
    await run("painting.record", { on: true, every: 1 });
    await run("painting.showPanel", { panel: "recorder", on: true });
    await page.waitForTimeout(400);
    await page.getByTestId("painting-recorder").screenshot({ path: "look-timelapse-panel.png" });
    await run("painting.exportTimelapse", { ask: true });
    await page.getByTestId("painting-timelapse-export").screenshot({ path: "look-timelapse-export.png" });
    await page.keyboard.press("Escape");
  } catch (err) { console.log("timelapse", String(err).slice(0, 200)); }
  try {
    await run("painting.tabletSettings");
    await page.getByTestId("painting-tablet-settings").screenshot({ path: "look-tablet-settings.png" });
    await page.keyboard.press("Escape");
  } catch (err) { console.log("tablet settings", String(err).slice(0, 160)); }
  // (every action in the palette: a tool, a blending mode, a filter, a menu row; a value asked for)
  try {
    for (const q of ["fill", "multiply", "gaussian", "snap to grid", "brush size"]) {
      await page.locator(".pt-stage").click({ position: { x: 5, y: 5 }, button: "middle" }).catch(() => {});
      await page.keyboard.press("Control+Enter");
      await page.locator(".palette-input").fill(q);
      await page.waitForTimeout(250);
      const rows = await page.locator(".palette-list li").evaluateAll((ls) => ls.slice(0, 6).map((l) => l.textContent.trim()));
      console.log(`palette "${q}":`, JSON.stringify(rows));
      if (q === "fill") await page.screenshot({ path: "look-palette.png" });
      await page.keyboard.press("Escape");
    }
  } catch (err) { console.log("palette", String(err).slice(0, 160)); }
  // (nested groups: the tick and the eye in their columns, the guides under each group's arrow)
  try {
    await run("painting.layerNew", { name: "Sketch" });
    await run("painting.layerGroup", {});
    await run("painting.layerGroup", {});
    await run("painting.layerGroup", {});
    await run("painting.showPanel", { panel: "layers", on: true });
    await run("painting.dockPanel", { panel: "layers", float: true });
    await page.waitForTimeout(500);
    const lp = page.getByTestId("painting-panel-layers");
    await lp.evaluate((p) => { const f = p.closest(".pt-float"); if (f) f.style.height = "560px"; });
    await page.waitForTimeout(300);
    await page.locator(".pt-float").filter({ has: lp }).screenshot({ path: "look-layers-nested.png" });
    await run("painting.dockPanel", { panel: "layers", float: false });
  } catch (e) { console.log("nested", String(e).slice(0, 160)); }
  // (a dropdown's tick and a menu's: the same, at the right end; then every painting closed: the start page, and the tabs gone)
  await panel.locator(".cp-model").click().catch(() => {});
  await page.waitForTimeout(300);
  await page.locator(".combo-pop").screenshot({ path: "look-menu-models-tick.png" }).catch(() => {});
  await page.keyboard.press("Escape");
  await page.locator(".pt-docs").screenshot({ path: "look-tabs-one.png" }).catch((e) => console.log("tabs shot", String(e).slice(0, 120)));
  for (let i = 0; i < 6; i++) await run("painting.docClose", { discard: true }).catch(() => {});
  await page.waitForTimeout(400);
  await page.locator("[data-stage]").screenshot({ path: "look-home.png" }).catch((e) => console.log("home shot", String(e).slice(0, 120)));
  // (the app's tooltip and the hover over the painting's bars: what a pointer resting on a button shows)
  try {
    await run("painting.docNew", {}).catch(() => {});
    await page.waitForTimeout(500);
    for (const [name, q] of [["bar", ".pt-bar button[title]"], ["tools", ".pt-toolbox button[title]"]]) {
      const b = page.locator(q).nth(2);
      await b.hover();
      await page.waitForTimeout(900);
      const r = await b.boundingBox();
      await page.screenshot({ path: `look-tip-${name}.png`, clip: { x: Math.max(0, r.x - 120), y: Math.max(0, r.y - 60), width: 420, height: 160 } });
    }
  } catch (err) { console.log("tips", String(err).slice(0, 160)); }
  // (the Brushes panel: its title bar's brush editor button, and the pressure switches at the end of Size and Opacity)
  await page.locator(".pt-dgroup").filter({ has: page.getByTestId("painting-panel-brushes") }).screenshot({ path: "look-brushes-panel.png" }).catch((e) => console.log("brushes shot", String(e).slice(0, 120)));
  // (splits: the Layers tab dropped on the right part of the Brushes panel, beside it; the drop's preview while dragged, then the right side)
  try {
    const right = page.getByTestId("painting-area-right");
    const lt = await right.getByRole("tab", { name: "Layers" }).boundingBox(), bb = await right.getByTestId("painting-panel-brushes").boundingBox();
    await page.mouse.move(lt.x + lt.width / 2, lt.y + lt.height / 2);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width * 0.9, bb.y + bb.height / 2, { steps: 10 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: "look-split-drop.png" });
    await page.mouse.up();
    await page.waitForTimeout(400);
    await right.screenshot({ path: "look-split-right.png" });
    await run("painting.dockPanel", { panel: "versions", area: "top" }).catch(() => {});
    await page.waitForTimeout(400);
    await page.screenshot({ path: "look-split-top.png" });
    await run("painting.workspace", { load: "Default" }).catch(() => {});
  } catch (err) { console.log("split", String(err).slice(0, 160)); }
  // (floating windows: their title, their body and their buttons; Configure Toolbars, Resource libraries, the tablet tester, the export, Rotate image)
  for (const [cmd, id, o] of [["toolbars", "painting-toolbars", {}], ["bundles", "painting-bundles", {}], ["tabletTester", "painting-tablet-tester", {}], ["docExport", "painting-export", { ask: true }], ["imageRotate", "painting-rotate-image", { ask: true }]]) {
    try {
      await run(`painting.${cmd}`, o).catch(() => {});
      await page.waitForTimeout(500);
      const d = page.getByTestId(id);
      const r = await d.boundingBox();
      console.log("window", id, r && `${Math.round(r.width)}x${Math.round(r.height)}`);
      await page.screenshot({ path: `look-win-${cmd}.png` });
      await page.keyboard.press("Escape");
      await d.evaluate((x) => x.close()).catch(() => {});
    } catch (err) { console.log("win", cmd, String(err).slice(0, 120)); }
  }
  // (Settings > Painting: the Pies card, and its list with a pie of your own)
  try {
    await run("painting.pieNew", { kind: "opacity", name: "Inking" });
    await page.getByTestId("view-settings").click();
    await page.getByRole("tablist", { name: "Settings" }).getByRole("tab", { name: "Painting", exact: true }).click();
    const card = page.locator("[data-pies-card]");
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: "look-pies-card.png" });
    await page.getByTestId("pies-show").click();
    await page.waitForTimeout(500);
    await page.getByTestId("pies-dialog").screenshot({ path: "look-pies-list.png" });
    await page.keyboard.press("Escape");
    await page.getByTestId("pies-new").click();
    await page.waitForTimeout(300);
    await page.locator("dialog[open], .modal").last().screenshot({ path: "look-pies-new.png" });
    await page.keyboard.press("Escape");
    await page.getByTestId("view-painting").click().catch(() => {});
  } catch (err) { console.log("pies", String(err).slice(0, 160)); }
  // (the panel put in a box of each size, as a docked or floated panel of that size is: what it does with the room it is given)
  await panel.evaluate((p) => {
    const host = document.createElement("div");
    host.id = "look-box";
    host.style.cssText = "position:fixed;left:20px;top:20px;z-index:99999;display:flex;flex-direction:column;overflow:hidden;background:var(--hud-bg, #222);border:1px solid #888";
    document.body.append(host);
    host.append(p);
    p.style.flex = "1";
    p.style.minHeight = "0";
  });
  const layouts = await panel.evaluate((p) => [...p.querySelectorAll("select")].flatMap((s) => [...s.options].map((o) => o.value)).filter((v) => ["wheel", "triangle", "circle", "plane", "sliders", "mixer"].includes(v)));
  console.log("layouts", layouts.join(", "));
  for (const layout of layouts) {
    await panel.evaluate((p, v) => {
      const s = [...p.querySelectorAll("select")].find((x) => [...x.options].some((o) => o.value === v));
      s.value = v;
      s.dispatchEvent(new Event("change", { bubbles: true }));
    }, layout);
    for (const [name, w, h] of SIZES) {
      await page.evaluate(([W, H]) => {
        const box = document.getElementById("look-box");
        box.style.width = `${W}px`;
        box.style.height = `${H}px`;
      }, [w, h]);
      await page.waitForTimeout(400);
      const box = await page.locator("#look-box").boundingBox();
      await page.screenshot({ path: `look-colour-${layout}-${name}.png`, clip: { x: Math.max(0, box.x - 4), y: Math.max(0, box.y - 4), width: Math.min(box.width + 8, 1600), height: Math.min(box.height + 8, 1000) } });
      // (what spills out of the panel or is cut off, in words)
      const spill = await panel.evaluate((p) => {
        const b = document.getElementById("look-box").getBoundingClientRect(), out = [];
        for (const e of p.querySelectorAll("*")) {
          const r = e.getBoundingClientRect();
          if (!r.width || !r.height || getComputedStyle(e).visibility === "hidden") continue;
          if (r.right > b.right + 1 || r.bottom > b.bottom + 1) out.push(`${e.tagName.toLowerCase()}.${[...e.classList].join(".")}`);
        }
        return [...new Set(out)].slice(0, 8);
      });
      if (spill.length) console.log(layout, name, "outside:", spill.join(" "));
    }
  }
  // (the canvas's side panels: where their scrollbar sits beside what they show)
  try {
    await run("go.canvas");
    await page.waitForTimeout(600);
    // (the colour pictures' box away; thirty shapes, so the Layers panel has a list long enough to scroll)
    await page.evaluate(() => document.getElementById("look-box")?.remove());
    await page.mouse.click(700, 500);
    await page.keyboard.press("u");
    for (let i = 0; i < 30; i++) {
      const x = 420 + (i % 6) * 70, y = 300 + Math.floor(i / 6) * 70;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 40, y + 40, { steps: 3 });
      await page.mouse.up();
    }
    await page.keyboard.press("v");
    // (long lists for Bookmarks and Tags too: twenty-five of each, the tags on the selected shape)
    for (let i = 1; i <= 25; i++) await run("bookmark.add", { name: `Place ${i}` }).catch((e) => console.log(String(e).slice(0, 120)));
    for (let i = 1; i <= 25; i++) await run("tag.add", { tag: `study ${i}` }).catch((e) => console.log(String(e).slice(0, 120)));
    for (const name of ["layers", "bookmarks", "styles", "tags", "adjust"]) {
      await run(`panel.${name}`).catch(() => {});
      await page.waitForTimeout(500);
      await page.screenshot({ path: `look-canvas-panel-${name}.png` });
      await run(`panel.${name}`).catch(() => {});
    }
  } catch (err) { console.log("canvas panels", String(err).slice(0, 160)); }
} finally {
  await close();
}
