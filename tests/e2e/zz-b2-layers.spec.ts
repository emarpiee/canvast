// A probe (B2), not kept: how many composited layers the Library's smallest-thumbnail grid makes, and why, under a few CSS variants.
import { command, test } from "./harness";
import { makePng } from "./png";

test("probe: Library grid layers at size 96", async ({ app }) => {
  test.setTimeout(600_000);
  const p = app.page;
  await command(p, "go.library");
  await p.getByTestId("assets-grid").waitFor();
  const files = Array.from({ length: 400 }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: makePng(48 + (i % 4) * 8, 48, (x, y) => [(i * 37) & 255, (i * 91 + x) & 255, (y * 3 + i) & 255, 255]) }));
  await p.getByTestId("assets-import-input").setInputFiles(files);
  await p.waitForFunction(() => /^400 items$/.test(document.querySelector('.library-view:not(.is-embedded) [data-testid="assets-count"]')?.textContent?.trim() ?? ""), null, { timeout: 120_000 }).catch(() => undefined);
  console.log(`B2 PROBE count: ${await p.locator('.library-view:not(.is-embedded) [data-testid="assets-count"]').textContent()}, cards ${await p.getByTestId("asset-card").count()}, status ${await p.getByTestId("assets-status").textContent().catch(() => "")}`);
  await p.locator(".assets-size input").evaluate((el: HTMLInputElement) => { el.value = "96"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await p.waitForTimeout(3000);
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("DOM.getDocument", { depth: -1 });
  let latest: { layerId: string; backendNodeId?: number; drawsContent: boolean }[] = [];
  cdp.on("LayerTree.layerTreeDidChange", (e: { layers?: typeof latest }) => { if (e.layers) latest = e.layers; });
  await cdp.send("LayerTree.enable");
  const variants: [string, string][] = [
    ["as it is", ""],
    ["no ring", ".asset-card::after { display: none !important; }"],
    ["no name, no chip", ".asset-info, .asset-thumb .ext-chip { display: none !important; }"],
    ["no transitions", ".asset-info, .asset-thumb .ext-chip { transition: none !important; }"],
    ["card not clipped", ".asset-card { overflow: visible !important; } .thumb-slot { overflow: visible !important; }"],
    ["no pictures", ".asset-thumb img { display: none !important; }"],
    ["scroller not isolated", ".assets-scroll { isolation: auto !important; }"],
    ["no blurred buttons", "* { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }"],
    ["all of these", ".asset-card::after, .asset-info, .asset-thumb .ext-chip { display: none !important; } * { backdrop-filter: none !important; }"],
  ];
  for (const [name, css] of variants) {
    await p.evaluate((c) => { let s = document.getElementById("b2-probe"); if (!s) { s = document.createElement("style"); s.id = "b2-probe"; document.head.append(s); } s.textContent = c; }, css);
    await p.evaluate(() => { const sc = document.querySelector(".assets-scroll")!; sc.scrollTop = 0; });
    await p.waitForTimeout(500);
    await p.evaluate(() => { const sc = document.querySelector(".assets-scroll")!; sc.scrollTop = 300; });
    await p.waitForTimeout(800);
    const layers = latest;
    const why = new Map<string, number>();
    for (const l of layers) {
      const r = (await cdp.send("LayerTree.compositingReasons", { layerId: l.layerId }).catch((e: Error) => ({ compositingReasonIds: [`(gone: ${e.message.slice(0, 30)})`] }))) as { compositingReasonIds?: string[]; compositingReasons?: string[] };
      let node = "";
      if (l.backendNodeId) node = await cdp.send("DOM.describeNode", { backendNodeId: l.backendNodeId }).then(({ node: n }) => `${n.localName}${n.pseudoType ? `::${n.pseudoType}` : ""}.${(n.attributes ?? []).reduce((a: string, v: string, i: number, all: string[]) => (i % 2 === 0 && v === "class" ? all[i + 1]!.split(" ").join(".") : a), "")}`, () => "(node?)");
      const k = `${(r.compositingReasonIds ?? r.compositingReasons ?? []).join(",") || "(no reason)"} ${node}${l.drawsContent ? "" : " [empty]"}`;
      why.set(k, (why.get(k) ?? 0) + 1);
    }
    // frame time while scrolling, a short steady wheel
    const box = (await p.locator(".assets-scroll").boundingBox())!;
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.evaluate(() => { const w = window as unknown as { f: number[]; on: boolean }; w.f = []; w.on = true; let last = performance.now(); const t = (n: number) => { w.f.push(n - last); last = n; if (w.on) requestAnimationFrame(t); }; requestAnimationFrame(t); });
    for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, 120); await p.waitForTimeout(16); }
    const ms = await p.evaluate(() => { const w = window as unknown as { f: number[]; on: boolean }; w.on = false; const f = w.f.slice(1); return f.reduce((a, b) => a + b, 0) / f.length; });
    console.log(`B2 PROBE ${name}: ${layers.length} layers, mean frame ${ms.toFixed(1)} ms`);
    for (const [k, n] of [...why].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`B2 PROBE    ${String(n).padStart(4)}  ${k}`);
  }
});
