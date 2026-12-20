// A short comic drawn by the scripts themselves, for the pictures of the comic and lettering tools (and the motion piece): "Midnight
// walk", four panels of flat vector shapes (a night street after the rain, a child in a yellow raincoat looking for a cat), and its cover.
// Nothing in it is anyone's artwork: each panel is SVG written here and pasted into canvast, where it becomes the app's own shapes.
// Each panel is 600 × 450; where its balloon goes is left empty (comics.shot.ts and footage.spec.ts letter them).
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chooseInMenu } from "../e2e/harness";
import { expect, type Scene } from "./scene";

const STARS = [[60, 40], [140, 90], [230, 30], [330, 70], [420, 25], [520, 60], [570, 120], [90, 150], [270, 120]]
  .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4" fill="#f4efe0"/>`).join("");

/** 1. The street at midnight: rooftops, the moon, one window still lit. (Its caption goes top left.) */
export const PANEL_STREET = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 450">
<defs><linearGradient id="sky1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121a33"/><stop offset="1" stop-color="#2c3d66"/></linearGradient></defs>
<rect width="600" height="450" fill="url(#sky1)"/>${STARS}
<circle cx="470" cy="95" r="46" fill="#f6e7b4"/><circle cx="452" cy="84" r="9" fill="#e6d49a"/><circle cx="484" cy="110" r="6" fill="#e6d49a"/>
<path d="M0 260 L60 260 L60 220 L120 190 L180 220 L180 250 L230 250 L230 200 L300 200 L300 240 L360 240 L360 175 L420 150 L480 175 L480 230 L540 230 L540 205 L600 205 L600 450 L0 450 Z" fill="#0b1020"/>
<rect x="250" y="220" width="26" height="30" fill="#f2c14e"/><rect x="382" y="200" width="18" height="22" fill="#1d2747"/><rect x="408" y="200" width="18" height="22" fill="#1d2747"/>
<rect x="86" y="236" width="16" height="20" fill="#1d2747"/><rect x="500" y="250" width="16" height="20" fill="#1d2747"/>
<path d="M0 395 L600 380 L600 450 L0 450 Z" fill="#1a2238"/>
<ellipse cx="200" cy="415" rx="70" ry="9" fill="#3a4c7a"/><ellipse cx="430" cy="405" rx="50" ry="7" fill="#3a4c7a"/>
<rect x="3" y="3" width="594" height="444" fill="none" stroke="#111" stroke-width="6"/>
</svg>`;

/** The child in a yellow raincoat, at x, facing right, `s` times the size of panel 2. */
const child = (x: number, y: number, s = 1): string => `<g transform="translate(${x} ${y}) scale(${s})">
<path d="M-40 0 Q0 -70 40 0 Z" fill="#e8b33a"/><path d="M-38 0 L38 0 L50 120 L-50 120 Z" fill="#f2c14e"/>
<circle cx="0" cy="-28" r="26" fill="#f1c7a3"/><path d="M-30 -34 Q0 -78 30 -34 L30 -24 Q0 -50 -30 -24 Z" fill="#e8b33a"/>
<circle cx="9" cy="-28" r="3.5" fill="#1b1b1b"/><path d="M4 -14 Q10 -10 16 -15" fill="none" stroke="#1b1b1b" stroke-width="2.5" stroke-linecap="round"/>
<rect x="-30" y="120" width="18" height="34" fill="#2a3552"/><rect x="12" y="120" width="18" height="34" fill="#2a3552"/>
<path d="M-34 154 L-8 154 L-8 164 L-40 164 Z" fill="#c0392b"/><path d="M8 154 L36 154 L42 164 L8 164 Z" fill="#c0392b"/>
<line x1="38" y1="30" x2="58" y2="-90" stroke="#3b2a1e" stroke-width="5" stroke-linecap="round"/>
<path d="M-30 -96 Q58 -170 146 -96 Q124 -104 102 -96 Q80 -106 58 -96 Q36 -106 14 -96 Q-8 -104 -30 -96 Z" fill="#c0392b"/>
</g>`;

/** 2. Under the street lamp: the child calls out. (The speech balloon goes top right, its tail to the child's head.) */
export const PANEL_LAMP = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 450">
<rect width="600" height="450" fill="#1e2a4a"/>
<path d="M70 450 L70 80 Q70 50 100 50 L150 50" fill="none" stroke="#0e1428" stroke-width="10"/>
<path d="M120 50 L180 50 L170 70 L130 70 Z" fill="#0e1428"/><path d="M130 70 L170 70 L240 400 L40 400 Z" fill="#f6e7b4" opacity="0.18"/>
<circle cx="150" cy="72" r="9" fill="#fff6d6"/>
<path d="M0 400 L600 400 L600 450 L0 450 Z" fill="#141c33"/>
<ellipse cx="250" cy="420" rx="110" ry="10" fill="#3a4c7a"/><ellipse cx="250" cy="420" rx="60" ry="5" fill="#f2c14e" opacity="0.5"/>
${child(240, 238)}
<g stroke="#8fa3cf" stroke-width="2" opacity="0.5">${[[330, 60], [380, 140], [430, 40], [480, 200], [540, 110], [360, 260], [450, 300], [520, 330]].map(([x, y]) => `<line x1="${x}" y1="${y}" x2="${x! - 8}" y2="${y! + 26}"/>`).join("")}</g>
<rect x="3" y="3" width="594" height="444" fill="none" stroke="#111" stroke-width="6"/>
</svg>`;

/** 3. On the fence, two eyes: the cat. (Its caption goes top left.) */
export const PANEL_FENCE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 450">
<rect width="600" height="450" fill="#2c3d66"/>
<circle cx="390" cy="150" r="110" fill="#f6e7b4"/>
<rect x="0" y="250" width="600" height="200" fill="#141c33"/>
${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M${10 + i * 76} 450 L${10 + i * 76} 262 L${40 + i * 76} 236 L${70 + i * 76} 262 L${70 + i * 76} 450 Z" fill="#3b2f2a" stroke="#1d1714" stroke-width="3"/>`).join("")}
<rect x="0" y="300" width="600" height="16" fill="#2a211d"/>
<g fill="#0b0d14"><ellipse cx="380" cy="214" rx="56" ry="34"/><circle cx="330" cy="184" r="30"/><path d="M308 166 L310 132 L330 156 Z"/><path d="M344 158 L356 128 L360 166 Z"/>
<path d="M430 220 Q490 200 470 150 Q466 138 476 136 Q500 190 440 236 Z"/></g>
<ellipse cx="320" cy="182" rx="7" ry="5" fill="#f2c14e"/><ellipse cx="344" cy="182" rx="7" ry="5" fill="#f2c14e"/>
<ellipse cx="320" cy="182" rx="2" ry="4.5" fill="#0b0d14"/><ellipse cx="344" cy="182" rx="2" ry="4.5" fill="#0b0d14"/>
<rect x="3" y="3" width="594" height="444" fill="none" stroke="#111" stroke-width="6"/>
</svg>`;

/** 4. The child sees the cat: a close-up with speed lines, which stop at the panel's edge (a pasted drawing is not cut to its frame).
 * (The shout goes top right, its tail to the mouth.) */
export const PANEL_FACE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 450">
<rect width="600" height="450" fill="#f2c14e"/>
<g stroke="#e8a33d" stroke-width="10">${Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2, [c, n] = [Math.cos(a), Math.sin(a)]; const r = Math.min(c > 0 ? (590 - 220) / c : c < 0 ? (10 - 220) / c : 1e9, n > 0 ? (440 - 260) / n : n < 0 ? (10 - 260) / n : 1e9); return r <= 170 ? "" : `<line x1="${(220 + c * 170).toFixed(0)}" y1="${(260 + n * 170).toFixed(0)}" x2="${(220 + c * r).toFixed(0)}" y2="${(260 + n * r).toFixed(0)}"/>`; }).join("")}</g>
<path d="M60 450 Q60 240 220 230 Q380 240 380 450 Z" fill="#e8b33a"/>
<circle cx="220" cy="250" r="118" fill="#f1c7a3"/>
<path d="M98 240 Q220 70 342 240 L342 190 Q220 40 98 190 Z" fill="#e8b33a"/>
<circle cx="178" cy="250" r="26" fill="#fff"/><circle cx="262" cy="250" r="26" fill="#fff"/><circle cx="182" cy="254" r="12" fill="#1b1b1b"/><circle cx="258" cy="254" r="12" fill="#1b1b1b"/>
<path d="M150 210 Q178 196 204 210" fill="none" stroke="#3b2a1e" stroke-width="6" stroke-linecap="round"/><path d="M236 210 Q262 196 290 210" fill="none" stroke="#3b2a1e" stroke-width="6" stroke-linecap="round"/>
<ellipse cx="220" cy="318" rx="26" ry="20" fill="#7a2e22"/><circle cx="150" cy="300" r="14" fill="#e89a8a" opacity="0.6"/><circle cx="290" cy="300" r="14" fill="#e89a8a" opacity="0.6"/>
<rect x="3" y="3" width="594" height="444" fill="none" stroke="#111" stroke-width="6"/>
</svg>`;

export const PANELS = [PANEL_STREET, PANEL_LAMP, PANEL_FENCE, PANEL_FACE] as const;

/** The book's cover art, 480 × 600: the child and the cat on the wall under a big moon. (Its title goes above it, set in the app.) */
export const COVER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600">
<defs><linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121a33"/><stop offset="1" stop-color="#3a4c7a"/></linearGradient></defs>
<rect width="480" height="600" fill="url(#sky2)"/>${STARS}
<circle cx="240" cy="250" r="150" fill="#f6e7b4"/>
<rect x="0" y="420" width="480" height="180" fill="#141c33"/><rect x="0" y="400" width="480" height="24" fill="#3b2f2a"/>
${child(170, 236, 0.95)}
<g fill="#0b0d14"><ellipse cx="330" cy="384" rx="40" ry="22"/><circle cx="296" cy="366" r="20"/><path d="M282 354 L284 330 L297 346 Z"/><path d="M306 348 L314 326 L318 352 Z"/><path d="M366 390 Q410 374 396 340 Q394 330 402 330 Q420 370 376 400 Z"/></g>
<ellipse cx="290" cy="364" rx="5" ry="3.5" fill="#f2c14e"/><ellipse cx="306" cy="364" rx="5" ry="3.5" fill="#f2c14e"/>
</svg>`;

/** The cover art as a PNG (for a video: a clip made from it), drawn by the page's own browser. */
export async function svgPng(p: import("@playwright/test").Page, svg: string, width: number, height: number): Promise<Buffer> {
  const b64 = await p.evaluate(async ([text, w, h]) => {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text as string)}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = w as number, c.height = h as number;
    c.getContext("2d")!.drawImage(img, 0, 0, w as number, h as number);
    return c.toDataURL("image/png").split(",")[1]!;
  }, [svg, width, height] as const);
  return Buffer.from(b64, "base64");
}

/** A command as the palette or an agent runs it. */
async function run(s: Scene, id: string, options: Record<string, unknown> = {}): Promise<void> {
  const r = (await s.p.evaluate(([i, o]) => window.__canvastDebug.runCommand(i as string, o as Record<string, unknown>, "test"), [id, options] as const)) as { ok: boolean; error?: string };
  expect(r, `the command ${id}: ${r.error ?? ""}`).toMatchObject({ ok: true });
  await s.settle(150);
}

/** One drawing pasted from SVG, grouped and made `w` px wide on the view: its items (moved and sized as one). */
export async function drawing(s: Scene, svg: string, w: number): Promise<string[]> {
  const ids = await s.svg(svg, [720, 450]);
  await s.select(ids);
  await run(s, "edit.group");
  await run(s, "item.size", { ids, w });
  await s.select([]);
  return ids;
}

/** The comic's page: its four panels drawn, two by two with gutters between them, put on a page sheet of paper. The page's id and
 * each panel's items. */
export async function comicPage(s: Scene, w = 380, gap = 22): Promise<{ page: string; panels: string[][] }> {
  const panels: string[][] = [];
  for (const svg of PANELS) panels.push(await drawing(s, svg, w));
  const h = w * 0.75, x0 = 720 - w - gap / 2, y0 = 450 - h - gap / 2;
  for (const [i, ids] of panels.entries()) await run(s, "item.move", { ids, x: x0 + (i % 2) * (w + gap), y: y0 + Math.floor(i / 2) * (h + gap) });
  await s.select(panels.flat());
  await chooseInMenu(s.p, "sheetmenu", "puton");
  await expect.poll(async () => (await s.objects()).some((o) => o.container)).toBe(true);
  const page = (await s.objects()).find((o) => o.container)!.id;
  await s.paint(page, "fill", "#fbf8f1");
  await s.select([]);
  return { page, panels };
}

/** A clip for an animatic: a slow push in on the cover art, the whole picture in view (made with ffmpeg from the drawing). Its path. */
export async function coverClip(p: import("@playwright/test").Page): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "cv-clip-"));
  const still = join(dir, "cover.png"), clip = join(dir, CLIP);
  writeFileSync(still, await svgPng(p, COVER, 960, 1200));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-loop", "1", "-i", still, "-vf", "scale=-2:1300,pad=1920:1440:(ow-iw)/2:(oh-ih)/2:color=0x121a33,zoompan=z='1+on*0.0006':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=150:s=960x720:fps=30", "-c:v", "libvpx-vp9", "-b:v", "600k", "-t", "5", clip]);
  return clip;
}
export const CLIP = "midnight_walk_push_in.webm";
