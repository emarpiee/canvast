import { expect, test } from "./harness";
import { makePng } from "./png";

// B7 diagnosis: a brush stroke in PhotoCraft drawn with the real pointer; where its paint lands, against where the pointer went.
test("B7: where PhotoCraft's brush paints against the pointer", async ({ app }) => {
  const p = app.page;
  await p.getByTestId("import-input").setInputFiles({ name: "white.png", mimeType: "image/png", buffer: makePng(600, 400, () => [255, 255, 255, 255]) });
  await expect.poll(() => p.evaluate(() => window.__canvastDebug.objects().length)).toBe(1);
  await app.frame();
  await p.evaluate(() => window.__canvastDebug.select(window.__canvastDebug.objects().map((o) => o.id)));
  await app.frame();
  await p.locator('[data-ctx="photocraft"]').click();
  await expect.poll(() => p.evaluate(() => {
    const d = document.querySelector<HTMLIFrameElement>(".photocraft-frame")?.contentDocument;
    return !!d?.getElementById("photocraft_canvas") && !d.getElementById("photocraft_loading");
  }), { timeout: 120_000 }).toBe(true);
  await p.waitForTimeout(4000);
  const frame = p.locator(".photocraft-frame");
  const fb = (await frame.boundingBox())!;
  const info = await p.evaluate(() => ({ dpr: devicePixelRatio, inner: [innerWidth, innerHeight], frameDpr: document.querySelector<HTMLIFrameElement>(".photocraft-frame")!.contentWindow!.devicePixelRatio }));
  console.log("B7INFO", JSON.stringify({ ...info, frame: fb }));
  const cx = fb.x + fb.width / 2, cy = fb.y + fb.height / 2;
  await p.mouse.click(cx, cy + 200); // (focus in its frame, outside the stroke)
  await p.keyboard.press("b");
  await p.waitForTimeout(500);
  const shot = async () => (await p.screenshot({ clip: { x: fb.x, y: fb.y, width: fb.width, height: fb.height } })).toString("base64");
  const before = await shot();
  const from = { x: cx - 120, y: cy - 40 }, to = { x: cx + 120, y: cy - 40 };
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  for (let i = 1; i <= 24; i++) await p.mouse.move(from.x + ((to.x - from.x) * i) / 24, from.y, { steps: 1 });
  await p.mouse.up();
  await p.waitForTimeout(1000);
  const after = await shot();
  // changed pixels, in CSS px of the page
  const r = await p.evaluate(async ([a, b]) => {
    const read = async (b64: string) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
      c.drawImage(img, 0, 0);
      return c.getImageData(0, 0, img.width, img.height);
    };
    const A = await read(a!), B = await read(b!);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0;
    for (let y = 0; y < B.height; y++) for (let x = 0; x < B.width; x++) {
      const i = (y * B.width + x) * 4;
      const d = Math.abs(B.data[i]! - A.data[i]!) + Math.abs(B.data[i + 1]! - A.data[i + 1]!) + Math.abs(B.data[i + 2]! - A.data[i + 2]!);
      if (d > 60) (n++, (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y)));
    }
    return { w: B.width, n, x0, x1, y0, y1 };
  }, [before, after]);
  const s = r.w / fb.width;
  const css = (v: number, o: number) => Math.round(v / s + o);
  console.log("B7RESULT", JSON.stringify({ shotScale: s, changed: r.n, pointer: { x: [Math.round(from.x), Math.round(to.x)], y: Math.round(from.y) }, paint: r.n ? { x: [css(r.x0, fb.x), css(r.x1, fb.x)], y: [css(r.y0, fb.y), css(r.y1, fb.y)] } : null }));
  await test.info().attach("after", { body: Buffer.from(after, "base64"), contentType: "image/png" });
});
