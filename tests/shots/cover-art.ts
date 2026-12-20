// "Midnight walk"'s cover, drawn in canvast with its own tools: rectangles, ovals and lines made with the Shape tool's kinds
// (item.create) and the rest drawn as paths (path.create, as the Path tool draws). No picture or drawing made outside the app.
// A child in a yellow raincoat under a red umbrella, an arm holding it, in the rain by a street lamp; a black cat on the kerb;
// a small moon behind clouds over the rooftops. 480 × 600 at k = 1.
import { expect, type Scene } from "./scene";

type Look = { fill?: string | null; stroke?: string | null; width?: number; opacity?: number };

/** The cover drawn with its top left at (ox, oy) on the screen, `w` px wide: its items, grouped as one. */
export async function coverArt(s: Scene, ox: number, oy: number, w = 480): Promise<string[]> {
  const k = w / 480;
  const before = new Set(await s.ids());
  const run = async (id: string, o: Record<string, unknown>): Promise<void> => {
    const r = (await s.p.evaluate(([i, x]) => window.__canvastDebug.runCommand(i as string, x as Record<string, unknown>, "test"), [id, o] as const)) as { ok: boolean; error?: string };
    expect(r, `${id}: ${r.error ?? ""}`).toMatchObject({ ok: true });
  };
  const look = (l: Look): Record<string, unknown> => ({ fill: l.fill ?? null, stroke: l.stroke ?? null, ...(l.width ? { width: l.width * k } : {}), ...(l.opacity ? { opacity: l.opacity } : {}) });
  /** A rectangle or an oval in its box (cover units). */
  const box = (kind: "rect" | "ellipse", x: number, y: number, bw: number, bh: number, l: Look): Promise<void> =>
    run("item.create", { kind, x: ox + x * k, y: oy + y * k, w: bw * k, h: bh * k, ...look(l) });
  /** A path from SVG path data in cover units (absolute M, L, Q, C and Z only). */
  const path = (d: string, l: Look): Promise<void> =>
    run("path.create", { d: d.replace(/-?\d+(\.\d+)?/g, (n) => String(Math.round(Number(n) * k * 100) / 100)), x: ox, y: oy, ...look(l) });
  const line = (x: number, y: number, dx: number, dy: number, l: Look): Promise<void> =>
    run("item.create", { kind: "line", x: ox + x * k, y: oy + y * k, w: dx * k, h: dy * k, ...look(l) });

  // the sky, a lighter band low down, the rooftops and a low wall, a few lit windows
  await box("rect", 0, 0, 480, 600, { fill: "#1b2446" });
  await box("rect", 0, 300, 480, 170, { fill: "#232e58" });
  await path("M0 470 L0 398 L46 398 L46 372 L98 372 L98 404 L140 404 L140 380 L188 352 L236 380 L236 412 L330 412 L330 446 L480 446 L480 470 Z", { fill: "#141a35" });
  for (const [x, y] of [[60, 384], [112, 414], [150, 392], [262, 424]] as const) await box("rect", x, y, 8, 10, { fill: "#f2c14e" });
  // a small moon, half behind rain clouds, and a few stars
  await box("ellipse", 316, 60, 104, 104, { fill: "#f3e6b5" });
  await box("ellipse", 342, 88, 16, 13, { fill: "#e6d59c" });
  await box("ellipse", 378, 122, 11, 9, { fill: "#e6d59c" });
  for (const [x, y, bw, bh] of [[262, 150, 84, 30], [298, 134, 76, 40], [344, 150, 100, 30], [228, 162, 72, 24]] as const) await box("ellipse", x, y, bw, bh, { fill: "#343f6b" });
  for (const [x, y] of [[40, 50], [120, 92], [196, 38], [252, 96], [446, 62], [150, 170], [64, 226], [452, 236]] as const) await box("ellipse", x, y, 4, 4, { fill: "#dfe6ff" });
  // the street lamp, its light on the pavement
  await path("M72 196 L86 196 L132 462 L24 462 Z", { fill: "#f6e7a8", opacity: 0.16 });
  await box("rect", 36, 170, 8, 296, { fill: "#0c1124" });
  await box("rect", 36, 168, 44, 6, { fill: "#0c1124" });
  await path("M64 174 L94 174 L87 192 L71 192 Z", { fill: "#0c1124" });
  await box("ellipse", 72, 186, 14, 9, { fill: "#fff1b8" });
  // the pavement, its kerb and puddles, the lamp in one of them
  await box("rect", 0, 470, 480, 130, { fill: "#121833" });
  await box("rect", 0, 462, 480, 12, { fill: "#3a4166" });
  await box("ellipse", 22, 474, 120, 12, { fill: "#f6e7a8", opacity: 0.22 });
  await box("ellipse", 60, 518, 100, 14, { fill: "#2c3a6e" });
  await box("ellipse", 92, 522, 26, 5, { fill: "#f6e7a8", opacity: 0.5 });
  await box("ellipse", 270, 548, 130, 16, { fill: "#2c3a6e" });
  // the cat on the kerb, looking at the child, all of it inside the frame
  await path("M404 462 Q436 458 432 426 Q430 416 438 414 Q448 448 410 472 Z", { fill: "#0b0d14" });
  await box("ellipse", 352, 420, 58, 50, { fill: "#0b0d14" });
  await box("ellipse", 342, 392, 38, 34, { fill: "#0b0d14" });
  await path("M346 402 L348 380 L360 394 Z", { fill: "#0b0d14" });
  await path("M366 394 L378 380 L380 402 Z", { fill: "#0b0d14" });
  await box("ellipse", 349, 404, 8, 6, { fill: "#f2c14e" });
  await box("ellipse", 364, 404, 8, 6, { fill: "#f2c14e" });
  // the child: boots on the kerb, legs, the coat with its buttons, the left arm down
  await path("M178 450 L204 450 L207 466 Q207 472 200 472 L172 472 Q166 472 170 465 Z", { fill: "#c8392b" });
  await path("M224 450 L250 450 L256 465 Q258 472 252 472 L226 472 Q220 472 221 466 Z", { fill: "#c8392b" });
  await box("rect", 184, 424, 16, 30, { fill: "#24325f" });
  await box("rect", 228, 424, 16, 30, { fill: "#24325f" });
  await path("M180 318 Q215 306 250 318 L270 430 Q215 442 160 430 Z", { fill: "#f2c14e" });
  await path("M226 322 L252 320 L270 430 Q250 436 232 438 Z", { fill: "#e3ad3a" });
  for (const y of [346, 372, 398]) await box("ellipse", 212, y, 7, 7, { fill: "#b98a24" });
  await path("M186 330 Q168 366 170 398", { stroke: "#e5b13f", width: 15 });
  await box("ellipse", 162, 392, 15, 15, { fill: "#f1c7a3" });
  // the hood round a face that looks at us, as the body does
  await box("ellipse", 173, 236, 84, 86, { fill: "#f2c14e" });
  await box("ellipse", 189, 256, 52, 50, { fill: "#f1c7a3" });
  await path("M178 270 Q215 220 252 270 Q215 246 178 270 Z", { fill: "#e3ad3a" });
  await box("ellipse", 202, 274, 6, 8, { fill: "#1b1b1b" });
  await box("ellipse", 222, 274, 6, 8, { fill: "#1b1b1b" });
  await box("ellipse", 194, 287, 9, 5, { fill: "#e89a8a", opacity: 0.6 });
  await box("ellipse", 228, 287, 9, 5, { fill: "#e89a8a", opacity: 0.6 });
  await path("M207 292 Q215 299 223 292", { stroke: "#7a3a2a", width: 2.5 });
  // the umbrella just over the hood: its shaft, the hook, the canopy with its ribs, and the right arm and hand that hold it
  await line(238, 206, 0, 96, { stroke: "#2a1d16", width: 4 });
  await path("M238 300 Q238 314 228 312", { stroke: "#2a1d16", width: 4 });
  await path("M150 206 Q160 152 238 146 Q316 152 326 206 Q304 196 282 206 Q260 196 238 206 Q216 196 194 206 Q172 196 150 206 Z", { fill: "#d9483b" });
  for (const d of ["M238 146 L238 205", "M238 146 Q206 162 194 205", "M238 146 Q270 162 282 205"]) await path(d, { stroke: "#a8332a", width: 2 });
  await box("rect", 236, 136, 4, 11, { fill: "#2a1d16" });
  await path("M246 328 Q264 304 242 288", { stroke: "#e5b13f", width: 15 });
  await box("ellipse", 230, 279, 17, 17, { fill: "#f1c7a3" });
  // the rain, everywhere but under the umbrella
  for (let row = 0; row < 10; row++) for (let col = 0; col < 11; col++) {
    const x = 18 + col * 44 + (row % 2) * 22, y = 18 + row * 46;
    if (x > 146 && x < 334 && y > 140) continue;
    if (y > 440) continue;
    await line(x, y, -5, 16, { stroke: "#a8bbe8", width: 1.4, opacity: 0.6 });
  }
  await s.settle(200);
  const ids = (await s.ids()).filter((i) => !before.has(i));
  await s.select(ids);
  await run("edit.group", {});
  await s.select([]);
  await s.settle();
  return ids;
}

/** A film of the cover being drawn (canvast's own Film a drawing: its items laid one after another), for the animatic shots: the cover
 * drawn on a sheet in the middle of the view, filmed, then taken away. The film's library hash. */
export async function coverFilm(s: Scene): Promise<string> {
  const ids = await coverArt(s, 720 - 180, 450 - 225, 360);
  await s.select(ids);
  await s.p.evaluate(() => window.__canvastDebug.runCommand("edit.sheet", {}, "test"));
  await expect.poll(async () => (await s.objects()).some((o) => o.container)).toBe(true);
  const sheet = (await s.objects()).find((o) => o.container)!.id;
  const r = (await s.p.evaluate((id) => window.__canvastDebug.runCommand("export.film", { sheet: id, seconds: 5 }, "test"), sheet)) as { ok: boolean; error?: string; value?: { file: string } };
  expect(r, `export.film: ${r.error ?? ""}`).toMatchObject({ ok: true });
  await s.select([sheet]);
  await s.p.evaluate(() => window.__canvastDebug.runCommand("edit.delete", {}, "test"));
  await s.select([]);
  await s.settle();
  return r.value!.file;
}
