/**
 * The Gamut Masks panel, as the original's: the masks of the resource folder (and its bundles) as tiles, each its shapes over a wheel of
 * hues; the one picked is the mask the Artistic Color Selector uses (switched on and turned there). Delete takes a mask out of the list
 * (its file is kept, as the original keeps a deleted resource).
 */
import { type GamutMask, drawMask, readMaskSvg } from "./gamut-mask";

export interface MaskItem {
  file: string;
  name: string;
  svg: () => Promise<string | null>;
}
/** What is kept of the masks: the one picked, whether the selector uses it, its turn (degrees) and those taken out of the list. */
export interface GamutState {
  file: string;
  on: boolean;
  rotation: number;
  removed: string[];
}
export const gamutStart = (): GamutState => ({ file: "", on: false, rotation: 0, removed: [] });
export function cleanGamut(v: unknown): GamutState {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const r = typeof o["rotation"] === "number" && Number.isFinite(o["rotation"]) ? ((Math.round(o["rotation"]) % 360) + 360) % 360 : 0;
  return { file: typeof o["file"] === "string" ? o["file"].slice(0, 500) : "", on: o["on"] === true, rotation: r, removed: Array.isArray(o["removed"]) ? o["removed"].filter((x): x is string => typeof x === "string").slice(0, 5000) : [] };
}

export interface GamutPanelCtx {
  el: HTMLElement;
  bar: HTMLElement;
  list(): Promise<MaskItem[]>;
  state(): GamutState;
  /** Run the panel's command (pick, delete). */
  run(o: Record<string, unknown>): void;
  icon(name: string): string;
}

const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** A small wheel of hues at full saturation, the mask over it, on a square canvas. */
export function maskThumb(c: HTMLCanvasElement, mask: GamutMask): void {
  const g = c.getContext("2d")!, r = c.width / 2;
  g.clearRect(0, 0, c.width, c.height);
  // (hue 0, red, at the left, going round by the top: as the selector's wheel)
  const grad = g.createConicGradient(Math.PI, r, r);
  for (let i = 0; i <= 12; i++) grad.addColorStop(i / 12, `hsl(${i * 30} 100% 50%)`);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  drawMask(g, mask, 0, r, r, r);
}

export function createGamutPanel(ctx: GamutPanelCtx): { draw(): Promise<void>; refresh(): void; mask(file: string): Promise<GamutMask | null>; items(): MaskItem[] } {
  let items: MaskItem[] = [];
  const read = new Map<string, Promise<GamutMask | null>>();
  const mask = (file: string): Promise<GamutMask | null> => {
    let m = read.get(file);
    if (!m) {
      const it = items.find((i) => i.file === file);
      read.set(file, (m = it ? it.svg().then((s) => (s ? readMaskSvg(s) : null)).catch(() => null) : Promise.resolve(null)));
    }
    return m;
  };
  function bar(): void {
    const s = ctx.state(), has = items.some((i) => i.file === s.file);
    ctx.bar.innerHTML = `<button type="button" class="pt-btn" data-mask-delete aria-label="Delete selected mask" title="${has ? "Delete selected mask" : "Pick a mask first"}"${has ? "" : " disabled"}>${ctx.icon("trash")}</button>`;
  }
  async function draw(): Promise<void> {
    items = (await ctx.list().catch(() => [])).filter((i) => !ctx.state().removed.includes(i.file));
    read.clear();
    const cur = ctx.state().file;
    ctx.el.innerHTML = `<div class="pt-brush-grid" role="listbox" aria-label="Gamut masks" data-view="thumbnails">${
      items.length
        ? items.map((i) => `<button type="button" role="option" class="pt-brush" data-mask="${esc(i.file)}" aria-selected="${i.file === cur}" title="${esc(i.name)}"><span class="pt-brush-pic"><canvas width="64" height="64"></canvas></span><span class="pt-brush-name">${esc(i.name)}</span></button>`).join("")
        : `<p class="pt-empty">No gamut masks in the resource folder.</p>`
    }</div>`;
    bar();
    for (const b of ctx.el.querySelectorAll<HTMLElement>("[data-mask]")) void mask(b.dataset["mask"]!).then((m) => m && maskThumb(b.querySelector("canvas")!, m));
  }
  // commands: painting.gamutMask (a tile pressed: the mask picked)
  ctx.el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-mask]");
    if (b) ctx.run({ file: b.dataset["mask"]! });
  });
  // commands: painting.gamutMask (Delete: asked first)
  ctx.bar.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("[data-mask-delete]")) ctx.run({ remove: ctx.state().file, ask: true });
  });
  return {
    draw,
    mask,
    items: () => items,
    refresh: () => {
      for (const b of ctx.el.querySelectorAll<HTMLElement>("[data-mask]")) b.setAttribute("aria-selected", String(b.dataset["mask"] === ctx.state().file));
      bar();
    },
  };
}
