// How a big brush's quick preview looks beside its stroke in full (the app's paintingPreviewLook): strokes painted over each other, the
// last one on the preview's small copy and in full, for each brush and size. Prints each one's mean difference (0 to 255) and saves both
// pictures in OUT (preview-<label>-<brush>-<size>.png, full-…). The single-file build (CANVAST_BUILD_DIR), the original's bundles in
// compare-out/tmp/extra brought in for the `file:` brushes they hold.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openApp } from "./lib/bench-app.mjs";

const LABEL = process.env.LABEL ?? "head", OUT = process.env.OUT ?? "preview-out";
const BRUSHES = (process.env.BRUSHES ?? "round-soft,round-hard,pencil,chalk,wet,file:i)_Wet_Paint.kpp,file:f)_Charcoal_Rock_Soft.kpp,file:m)_RGBA_04_Impasto.kpp").split(",");
const SIZES = (process.env.SIZES ?? "100,610").split(",").map(Number);
const COLOUR = process.env.COLOUR ?? "#2563eb";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });
// (a wavy stroke from a to b, its pressure and time changing, as a hand's)
const stroke = (ax, ay, bx, by, n = 60, wave = 40) => Array.from({ length: n }, (_, i) => {
  const t = i / (n - 1), nx = -(by - ay), ny = bx - ax, l = Math.hypot(nx, ny) || 1, s = wave * Math.sin(t * Math.PI * 3);
  return [ax + (bx - ax) * t + (nx / l) * s, ay + (by - ay) * t + (ny / l) * s, 0.4 + 0.6 * Math.abs(Math.sin(t * 5)), i * 12];
});
const { page, close } = await openApp(undefined);
const run = async (id, options = {}) => {
  const r = await page.evaluate(([i, o]) => window.__canvastDebug.runCommand(i, o, "test"), [id, options]);
  if (!r?.ok) throw new Error(`the command ${id}: ${r?.error ?? ""}`);
};
const state = () => page.evaluate(() => window.__canvastDebug.painting());
try {
  await run("go.painting");
  await page.waitForFunction(() => window.__canvastDebug.painting()?.open === true, null, { timeout: 60000 });
  for (let i = 0; i < 150 && !((await state())?.brushes ?? []).some((b) => b.id.startsWith("file:b)_")); i++) await wait(100);
  const extra = join("compare-out", "tmp", "extra"), bundles = existsSync(extra) ? readdirSync(extra).filter((f) => f.endsWith(".bundle") && !f.startsWith("cmp-")).map((f) => join(extra, f)) : [];
  if (bundles.length) {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("painting-brushes").getByRole("button", { name: /Import brushes/ }).click()]);
    await chooser.setFiles(bundles);
    const want = BRUSHES.filter((b) => b.startsWith("file:"));
    await page.waitForFunction((w) => w.every((id) => (window.__canvastDebug.painting()?.brushes ?? []).some((b) => b.id === id)), want, { timeout: 180000 }).catch(() => console.log("not every brush came in"));
  } else console.log("no bundles");
  for (const brush of BRUSHES)
    for (const size of SIZES) {
      try {
        await run("painting.new", { width: 1600, height: 1000 });
        await run("painting.colour", { hex: COLOUR });
        await run("painting.brush", { id: brush });
        for (let i = 0; i < 100 && !(await state()).brushes.find((b) => b.id === brush)?.read; i++) await wait(100);
        const before = [stroke(150, 300, 1450, 350), stroke(150, 650, 1450, 600)], pts = stroke(200, 200, 1400, 800, 80, 60);
        const r = await page.evaluate(([p, b, s, bf]) => window.__canvastDebug.paintingPreviewLook(p, b, s, bf), [pts, brush, size, before]);
        if (!r) {
          console.log("NONE " + JSON.stringify({ v: LABEL, brush, size }));
          continue;
        }
        const name = `${LABEL}-${brush.replace(/^file:/, "").replace(/[^A-Za-z0-9_.-]+/g, "_")}-${size}`;
        writeFileSync(join(OUT, `preview-${name}.png`), Buffer.from(r.preview.split(",")[1], "base64"));
        writeFileSync(join(OUT, `full-${name}.png`), Buffer.from(r.full.split(",")[1], "base64"));
        console.log("LOOK " + JSON.stringify({ v: LABEL, brush, size, diff: Math.round(r.diff * 100) / 100 }));
      } catch (e) {
        console.log("FAILED", LABEL, brush, size, String(e).slice(0, 300));
      }
    }
} finally {
  await close();
}
