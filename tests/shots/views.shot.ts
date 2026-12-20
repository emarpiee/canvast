// README pictures of PDFs and 3D models in the Library, and the question a backup's import asks: a study handout on light and
// value, a turned vase for a lighting study, and the import choice (manifest.ts).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { writeZip } from "../../src/storage/zip";
import { makeBlend } from "../e2e/blend";
import { test, expect, type Scene } from "./scene";

// (the 3D view needs WebGL: the software rasterizer on runners without a GPU)
test.use({ launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } });

/** A PDF of pages, each a title, paragraphs of set lines and a figure: as a study handout is laid out (Helvetica, A4). */
function pdf(pages: Array<{ title: string; text: string[][]; figure: string; colour: string }>): Buffer {
  const esc = (s: string): string => s.replace(/[()\\]/g, (c) => "\\" + c);
  const objs: string[] = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  pages.forEach((pg, i) => {
    let y = 770;
    const lines = [`BT /F2 24 Tf 60 ${y} Td (${esc(pg.title)}) Tj ET`];
    y -= 36;
    for (const para of pg.text) {
      for (const line of para) lines.push(`BT /F1 12 Tf 60 ${(y -= 17)} Td (${esc(line)}) Tj ET`);
      y -= 12;
    }
    lines.push(`${pg.colour} rg 60 ${y - 190} 475 170 re f 0 0 0 rg BT /F1 10 Tf 60 ${y - 208} Td (${esc(`Figure ${i + 1}. ${pg.figure}`)}) Tj ET`);
    lines.push(`BT /F1 10 Tf 290 40 Td (${i + 1}) Tj ET`);
    const text = lines.join("\n");
    objs[5 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`;
    objs[6 + i * 2] = `<< /Length ${text.length} >>\nstream\n${text}\nendstream`;
  });
  let s = "%PDF-1.4\n";
  const at: number[] = [];
  for (let i = 1; i < objs.length; i++) { at[i] = s.length; s += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = s.length;
  s += `xref\n0 ${objs.length}\n0000000000 65535 f \n${at.slice(1).map((a) => `${String(a).padStart(10, "0")} 00000 n \n`).join("")}`;
  s += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(s, "latin1");
}
const HANDOUT = pdf([
  { title: "Reading values", colour: "0.55 0.55 0.55", figure: "A middle grey: most of a lit object sits close to it.", text: [
    ["Squint at the set-up until the colours drop away. What is left", "is a few big masses of light and dark: paint those first."],
    ["Keep the shadow side in one value. Detail in the dark", "reads as noise from across the room."],
  ] },
  { title: "Warm light, cool shadow", colour: "0.85 0.65 0.18", figure: "A swatch of a pear's lit side, warm and bright.", text: [
    ["Under one warm lamp, the lit side of an object turns warmer", "and the shadow side cooler, with no colour added to either."],
    ["Mixing the shadow, cool the lit colour and darken it a little,", "rather than adding black."],
  ] },
  { title: "Edges", colour: "0.36 0.34 0.30", figure: "A dark ground where a soft edge can disappear.", text: [
    ["Hard edges pull the eye; soft ones let a shape sit back.", "Keep the hardest edge where you want the eye to land."],
    ["Draw the first pass with the Pen in long strokes:", "the big shapes first, then the edges between them."],
  ] },
]);

/** A turned vase as an ASCII STL: a profile spun round, the kind of simple object a still-life lighting study starts with. */
function vase(n = 72): Buffer {
  const profile: Array<[number, number]> = [[0.0, 0], [0.42, 0], [0.48, 0.08], [0.62, 0.35], [0.66, 0.6], [0.55, 0.9], [0.32, 1.15], [0.24, 1.35], [0.3, 1.5], [0.36, 1.55]];
  const ring = (k: number, j: number): [number, number, number] => { const a = (j / n) * Math.PI * 2; const [r, z] = profile[k]!; return [r * Math.cos(a), r * Math.sin(a), z]; };
  const f: string[] = [];
  const tri = (t: Array<[number, number, number]>): void => {
    const u = t[1]!.map((x, k) => x - t[0]![k]!), v = t[2]!.map((x, k) => x - t[0]![k]!);
    const nn = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const l = Math.hypot(...nn) || 1;
    f.push(`facet normal ${nn.map((x) => (x / l).toFixed(5)).join(" ")}\nouter loop\n${t.map((q) => `vertex ${q.map((x) => x.toFixed(5)).join(" ")}`).join("\n")}\nendloop\nendfacet`);
  };
  for (let k = 0; k < profile.length - 1; k++) for (let j = 0; j < n; j++) {
    const [a, b, c, d] = [ring(k, j), ring(k, j + 1), ring(k + 1, j + 1), ring(k + 1, j)];
    tri([a, b, c]); tri([a, c, d]);
  }
  return Buffer.from(`solid vase\n${f.join("\n")}\nendsolid vase\n`);
}

/** A still life set up in Blender for a lighting study, as a .blend: a turned bottle, a block and a ball on a low base, each an object of its own. */
function stillLife(): Buffer {
  const spun = (profile: ReadonlyArray<readonly [number, number]>, n: number): { verts: Array<[number, number, number]>; faces: number[][] } => {
    const verts: Array<[number, number, number]> = [];
    for (const [r, z] of profile) for (let j = 0; j < n; j++) verts.push([r * Math.cos((j / n) * Math.PI * 2), r * Math.sin((j / n) * Math.PI * 2), z]);
    const faces: number[][] = [];
    for (let k = 0; k < profile.length - 1; k++) for (let j = 0; j < n; j++) faces.push([k * n + j, k * n + ((j + 1) % n), (k + 1) * n + ((j + 1) % n), (k + 1) * n + j]);
    faces.push([...Array(n).keys()].reverse(), [...Array(n).keys()].map((j) => (profile.length - 1) * n + j));
    return { verts, faces };
  };
  const bottle = spun([[0.34, 0], [0.4, 0.05], [0.42, 0.7], [0.36, 0.95], [0.14, 1.2], [0.11, 1.55], [0.13, 1.6]], 48);
  const ball = spun([...Array(17).keys()].map((i) => { const a = -Math.PI / 2 + (i / 16) * Math.PI; return [Math.max(0.001, Math.cos(a) * 0.38), 0.38 + Math.sin(a) * 0.38] as const; }), 32);
  return makeBlend({ objects: [
    { name: "Base", at: [0, 0, -0.06], scale: 1, verts: [[-1.8, -1.1, -0.06], [1.8, -1.1, -0.06], [1.8, 1.1, -0.06], [-1.8, 1.1, -0.06], [-1.8, -1.1, 0.06], [1.8, -1.1, 0.06], [1.8, 1.1, 0.06], [-1.8, 1.1, 0.06]] },
    { name: "Bottle", at: [-0.6, 0.25, 0], ...bottle },
    { name: "Block", at: [0.55, 0.35, 0.3], scale: 0.3, turnZ: 0.5 },
    { name: "Ball", at: [0.75, -0.45, 0], ...ball },
  ] });
}

async function files(s: Scene): Promise<void> {
  await s.library([{ name: "notes_on_light_and_value.pdf", mimeType: "application/pdf", buffer: HANDOUT }, { name: "vase_for_light_study.stl", mimeType: "application/octet-stream", buffer: vase() }]);
  await s.p.getByTestId("view-assets").click();
}

test("pdf-view", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 210 });
  await files(s);
  await s.p.locator('[data-testid="asset-card"][data-name="notes_on_light_and_value.pdf"]').dblclick();
  await s.p.locator('[data-testid="pdf-view"] .pdf-page[data-page="1"][data-drawn]').waitFor();
  await s.settle(800);
  await s.shot("pdf-view");
});

test("model-view", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 30 });
  await files(s);
  await s.p.locator('[data-testid="asset-card"][data-name="vase_for_light_study.stl"]').dblclick();
  await s.p.locator('[data-testid="model-stage"][data-drawn]').waitFor({ timeout: 60_000 });
  const box = (await s.p.getByTestId("model-stage").boundingBox())!;
  await s.p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await s.p.mouse.down();
  await s.p.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 70, { steps: 8 }); // (turned a little: seen from above)
  await s.p.mouse.up();
  await s.settle(800);
  await s.shot("model-view");
});

test("model-blend", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 30 });
  await s.library([{ name: "still_life.blend", mimeType: "application/octet-stream", buffer: stillLife() }]);
  await s.p.getByTestId("view-assets").click();
  await s.p.locator('[data-testid="asset-card"][data-name="still_life.blend"]').dblclick();
  await s.p.locator('[data-testid="model-stage"][data-drawn]').waitFor({ timeout: 60_000 });
  const box = (await s.p.getByTestId("model-stage").boundingBox())!;
  await s.p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await s.p.mouse.down();
  await s.p.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2 + 60, { steps: 8 }); // (seen from a little above, at an angle)
  await s.p.mouse.up();
  await s.settle(800);
  await s.shot("model-blend");
});

test("pdf-extract", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 30 });
  await files(s);
  await s.p.locator('[data-testid="asset-card"][data-name="notes_on_light_and_value.pdf"]').dblclick();
  await s.p.locator('[data-testid="pdf-view"] .pdf-page[data-page="1"][data-drawn]').waitFor();
  await expect(async () => {
    if (!(await s.p.getByTestId("asset-place").isVisible())) await s.p.locator(".viewer-details").click();
    await expect(s.p.getByTestId("asset-place")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await s.p.getByTestId("asset-place").click();
  await expect.poll(async () => (await s.objects()).filter((o) => o.kind === "image").length).toBe(1);
  const card = (await s.objects()).find((o) => o.kind === "image")!.id;
  const at = (await s.p.locator("canvas").first().boundingBox())!;
  await s.p.mouse.dblclick(at.x + at.width / 2, at.y + at.height / 2);
  const panel = s.p.getByTestId("note-panel");
  await panel.locator('.pdf-page[data-page="1"][data-drawn]').waitFor();
  await panel.getByTestId("pdf-page").fill("2");
  await panel.getByTestId("pdf-page").press("Enter");
  await panel.getByTestId("view-extract").click();
  await expect.poll(async () => (await s.objects()).filter((o) => o.kind === "image").length).toBe(2);
  const page = (await s.objects()).filter((o) => o.kind === "image").at(-1)!.id;
  await panel.locator("[data-close]").click();
  await s.fit([card, page], 0.6);
  await s.blur();
  await s.settle(800);
  await s.shot("pdf-extract", await s.around({ objects: [card, page] }));
});

/** The vase open in its 3D view, in a line style (turned a little to be seen from above, unless asked not to); the Lines tab shown. */
async function vaseInLines(s: Scene, style: string, turn = true): Promise<void> {
  await s.p.locator('[data-testid="asset-card"][data-name="vase_for_light_study.stl"]').dblclick();
  const stage = s.p.locator('[data-testid="model-stage"][data-drawn]');
  await stage.waitFor({ timeout: 60_000 });
  if (turn) {
    const box = (await stage.boundingBox())!;
    await s.p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await s.p.mouse.down();
    await s.p.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 70, { steps: 8 });
    await s.p.mouse.up();
  }
  await s.p.getByTestId("view-styles").click();
  await s.p.getByRole("menuitem", { name: new RegExp(`^${style}`) }).click();
  await s.p.locator('[data-testid="model-stage"][data-inked="1"]').waitFor({ timeout: 60_000 });
}

test("model-lines", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 40 });
  await files(s);
  await vaseInLines(s, "Etching");
  await s.settle(800);
  await s.shot("model-lines");
});

test("model-line-styles", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 210 });
  await files(s);
  await vaseInLines(s, "Blueprint");
  await s.p.getByTestId("view-styles").click();
  const menu = s.p.getByRole("menu", { name: "Line styles" });
  await expect(menu).toBeVisible();
  await s.settle(400);
  await s.shot("model-line-styles", await s.around({ els: ['[data-testid="model-view"] .view-bar', '[role="menu"][aria-label="Line styles"]', '[data-testid="model-stage"]'], pad: 0 }));
});

test("model-narrow", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 178 });
  await files(s);
  await s.p.setViewportSize({ width: 390, height: 844 });
  await vaseInLines(s, "Ink", false);
  await expect(s.p.getByTestId("view-more")).toBeVisible();
  await s.settle(400);
  await s.shot("model-narrow");
});

test("import-choice", async ({ scene: s }) => {
  await s.look({ theme: "light", hue: 178 });
  await s.p.getByTestId("save-status").click();
  await s.p.getByTestId("set-import-input").setInputFiles(resolve("showcase.canvast"));
  await expect(s.p.getByTestId("choose-dialog").filter({ hasText: "How to import" })).toBeVisible({ timeout: 60_000 });
  await s.shot("import-choice");
});

test("zip-view", async ({ scene: s }) => {
  await s.look({ theme: "dark", hue: 300 });
  // (a pack of studies as one sends it: four studies of 2022 and a note on where they come from)
  const art = ["timofei_rudenko-value_study-20220317.jpg", "andrew_licout-value_study-20220507.jpg", "oscar_isaac-value_study-20220511.jpg", "random_sketch-20220930.jpg"];
  const zip = await writeZip([
    ...art.map((f) => ({ name: `studies-2022/${f}`, data: new Blob([new Uint8Array(readFileSync(resolve("scripts/showcase/art", f)))]) })),
    { name: "studies-2022/sources.txt", data: new Blob(["Studies by @emarpiee, 2022."]) },
  ]);
  await s.library([{ name: "studies_2022.zip", mimeType: "application/zip", buffer: Buffer.from(await zip.arrayBuffer()) }]);
  await s.p.getByTestId("view-assets").click();
  await s.p.locator('[data-testid="asset-card"][data-name="studies_2022.zip"]').dblclick();
  await expect(s.p.getByTestId("archive-view")).toBeVisible();
  const row = s.p.getByTestId("archive-row");
  await expect(row.first()).toBeVisible();
  if ((await row.count()) === 1) await row.first().dblclick(); // (its folder: opened)
  await expect(row).toHaveCount(5);
  // (the two studies wanted, picked: Import takes them)
  await row.filter({ hasText: "portrait_scarf" }).first().click();
  await row.filter({ hasText: "curly_profile" }).first().click({ modifiers: ["Control"] });
  await expect(s.p.locator('[data-testid="archive-row"][aria-selected="true"]')).toHaveCount(2);
  await s.settle(800);
  // (the view's bar, its path and the files: what the picture is about; the details beside it are the Library's)
  await s.shot("zip-view", await s.around({ els: ['[data-testid="archive-view"] .view-bar', '[data-testid="archive-row"] >> nth=-1'], pad: 12 }));
});
