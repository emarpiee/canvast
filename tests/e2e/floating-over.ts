import type { Page } from "@playwright/test";
import { expect, command } from "./harness";

/** A screen box as the screen shows it (what the compositor drew, not the page's elements): a real picture of it. */
export type Shot = (clip: { x: number; y: number; width: number; height: number }) => Promise<Buffer>;
type Box = { x: number; y: number; width: number; height: number };

/** The colour the shapes under the floating things are painted in: one no floating thing of the app shows. */
export const UNDER = "#ff00ff";

/** The part of `box` (its edge left out: a shadow, a rounded corner) the screen shows in the shapes' colour: 0 when what floats is drawn over them. */
export async function underShows(p: Page, box: Box, shot?: Shot): Promise<number> {
  const clip = { x: Math.round(box.x + 4), y: Math.round(box.y + 4), width: Math.max(2, Math.round(box.width - 8)), height: Math.max(2, Math.round(box.height - 8)) };
  const png = shot ? await shot(clip) : await p.screenshot({ clip });
  return p.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    [c.width, c.height] = [img.width, img.height];
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! > 200 && d[i + 1]! < 70 && d[i + 2]! > 200) n++;
    return n / (d.length / 4);
  }, png.toString("base64"));
}

/** The stage's box on the screen (what the painting is drawn in). */
export const stageBox = async (p: Page): Promise<Box> => (await p.locator(".pt-stage").boundingBox())!;

/**
 * The active layer a vector layer on top with one shape over the whole stage, in the shapes' colour, made with the canvas's own Shape tool
 * (the painting zoomed in so it fills the stage). Left with the vector layer active, nothing selected.
 */
export async function vectorOverStage(p: Page): Promise<string> {
  await command(p, "painting.viewZoom", { percent: 300 });
  await p.locator(".pt-surface").focus();
  await p.keyboard.press("Shift+Insert");
  const vec = p.getByTestId("painting-vector");
  await expect(vec).toBeVisible();
  const tools = p.locator(".pt-vector-tools");
  await tools.locator('[data-tool="shape"]').click();
  const b = (await vec.boundingBox())!;
  await p.mouse.move(b.x + 3, b.y + 3);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width - 3, b.y + b.height - 3, { steps: 6 });
  await p.mouse.up();
  await tools.locator('[data-tool="select"]').click();
  await command(p, "edit.selectAll");
  await command(p, "painting.colour", { hex: UNDER });
  await command(p, "select.none");
  await p.mouse.move(2, 2);
  const s = await stageBox(p);
  await expect.poll(() => underShows(p, { x: s.x + s.width * 0.4, y: s.y + s.height * 0.4, width: 60, height: 60 })).toBeGreaterThan(0.95);
  return ((await p.evaluate(() => window.__canvastDebug.painting())) as unknown as { active: string }).active;
}

/**
 * A tooltip shown over the shapes: a titled thing of the painting view seen on top, hovered (the pointer coming from across the
 * stage, as a person's does, so the canvases under it are drawn again as it goes) until one's tip lands on the shapes. Its box.
 */
export async function tipOverStage(p: Page): Promise<Box> {
  const s = await stageBox(p), tip = p.getByTestId("tooltip");
  // (what is seen on top nearest the painting first: inside the stage (its options bar, a panel over it), then beside it)
  const titled = await p.evaluate((st) => [...document.querySelectorAll<HTMLElement>(".painting-view [title]")].flatMap((el) => {
    if (el.closest("[hidden]")) return [];
    const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!(r.width >= 4 && r.height >= 4 && hit && (el === hit || el.contains(hit)))) return [];
    // (how far its middle is from the stage, 0 inside it: a tip shows just under or over what it is of)
    const mx = r.left + r.width / 2, my = r.top + r.height / 2;
    const far = Math.hypot(Math.max(0, st.x - mx, mx - (st.x + st.width)), Math.max(0, st.y - my, my - (st.y + st.height)));
    return [{ x: mx, y: my, rank: far }];
  }).sort((a, b) => a.rank - b.rank), s);
  const seen: string[] = [];
  for (const t of titled.slice(0, 40)) {
    await p.mouse.move(2, 2);
    await p.waitForTimeout(450); // (past the time in which the next tip shows at once)
    await p.mouse.move(s.x + s.width / 2, s.y + s.height / 2, { steps: 3 });
    await p.mouse.move(t.x, t.y, { steps: 10 });
    if (!(await tip.waitFor({ state: "visible", timeout: 1500 }).then(() => true, () => false))) {
      seen.push(`none at ${Math.round(t.x)},${Math.round(t.y)}`);
      continue;
    }
    const b = (await tip.boundingBox())!;
    // (most of it over the shapes: the part over them is what is read)
    const on = await overShapes(p, b);
    if (on && on.width * on.height >= 0.5 * b.width * b.height) return on;
    seen.push(`${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}`);
  }
  throw new Error(`no tooltip lands over the painting (stage ${Math.round(s.x)},${Math.round(s.y)} ${Math.round(s.width)}x${Math.round(s.height)}; tips ${seen.slice(0, 12).join("; ")})`);
}

/** The middle of a box, `part` of its width and height (a round tile's corners are what is under it). */
export const middleOf = (b: Box, part: number): Box => ({ x: b.x + (b.width * (1 - part)) / 2, y: b.y + (b.height * (1 - part)) / 2, width: b.width * part, height: b.height * part });

/** The part of a box over the shapes (the stage, its edge left out), or null when too little of it is. */
export async function overShapes(p: Page, b: Box): Promise<Box | null> {
  const s = await stageBox(p);
  const x0 = Math.max(b.x, s.x + 8), y0 = Math.max(b.y, s.y + 8), x1 = Math.min(b.x + b.width, s.x + s.width - 8), y1 = Math.min(b.y + b.height, s.y + s.height - 8);
  return x1 - x0 >= 16 && y1 - y0 >= 16 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}
