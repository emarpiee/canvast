/**
 * The Gamut Masks panel, as the original's: the masks of the resource folder (and its bundles) as tiles, each its shapes over a wheel of
 * hues; the one picked is the mask the Artistic Color Selector uses (switched on and turned there). New, Edit and Duplicate open the
 * mask's shapes on a painting of their own (its vector layer), with the mask's title and description here and Cancel, Preview and Save;
 * Delete takes a mask out of the list (its file is kept, as the original keeps a deleted resource).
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

/**
 * The mask toolbar, as the original's (over its colour wheel and its artistic selector): the mask switched on or off, a note while it is
 * off, and its turn. One toolbar for every selector that shows the mask.
 */
export function maskBarHtml(icon: (name: string) => string): string {
  return `<button type="button" class="pt-btn" data-art-mask aria-label="Gamut mask">${icon("gamutMask")}</button><span class="pt-art-mask-note" data-art-mask-note></span><label class="pt-mask-turn-row" title="Drag the field left or right to change it"><span>Turn</span><input type="number" class="adj-num pt-mask-turn" data-art-rot min="0" max="359" step="1" aria-label="Mask rotation" title="The mask's turn, in degrees clockwise"><span aria-hidden="true">°</span></label>`;
}
/** The toolbar shown as the mask is: off without a mask, its turn only while it is on. */
export function syncMaskBar(bar: HTMLElement, gm: { mask: GamutMask | null; on: boolean; rotation: number }): void {
  const on = gm.on && !!gm.mask, b = bar.querySelector<HTMLButtonElement>("[data-art-mask]")!, rot = bar.querySelector<HTMLInputElement>("[data-art-rot]")!;
  b.disabled = !gm.mask;
  b.setAttribute("aria-pressed", String(on));
  b.title = gm.mask ? (on ? "Gamut mask on" : "Gamut mask off") : "Select a mask in \u201cGamut Masks\u201d docker";
  bar.querySelector<HTMLElement>("[data-art-mask-note]")!.textContent = gm.mask && !on ? "Mask is disabled" : "";
  rot.hidden = !on;
  if (rot !== document.activeElement) rot.value = String(gm.rotation);
}
/**
 * The toolbar's switch and turn run the mask's command. While the turn is dragged or typed, `turn` shows the mask at it (null: as kept),
 * and the command keeps it once let go: the mask follows the field at once, and is loaded and kept only once.
 */
export function wireMaskBar(bar: HTMLElement, on: () => boolean, run: (o: Record<string, unknown>) => void, turn?: (deg: number | null) => void): void {
  const degOf = (e: Event): number | null => {
    const v = Number((e.target as HTMLInputElement).value);
    return Number.isFinite(v) ? ((Math.round(v) % 360) + 360) % 360 : null;
  };
  // commands: painting.gamutMask (the mask switched on or off)
  bar.querySelector("[data-art-mask]")!.addEventListener("click", () => run({ on: !on() }));
  // view-state: (the mask shown at the turn being dragged or typed: kept by its command on change)
  bar.querySelector("[data-art-rot]")!.addEventListener("input", (e) => {
    const d = degOf(e);
    if (d !== null) turn?.(d);
  });
  // commands: painting.gamutMask (the mask's turn)
  bar.querySelector("[data-art-rot]")!.addEventListener("change", (e) => {
    const d = degOf(e);
    turn?.(null);
    if (d !== null) run({ rotation: d });
  });
}

export interface GamutPanelCtx {
  el: HTMLElement;
  bar: HTMLElement;
  list(): Promise<MaskItem[]>;
  /** Why a mask cannot be deleted (it comes with the app), or null. */
  kept(file: string): string | null;
  state(): GamutState;
  /** Run the panel's command (pick, delete). */
  run(o: Record<string, unknown>): void;
  /** Run the editor's command (new, edit, duplicate, preview, save, cancel). */
  edit(o: Record<string, unknown>): void;
  /** The mask being edited: its title and description (null: none). */
  editing(): { title: string; description: string } | null;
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
    const s = ctx.state(), has = items.some((i) => i.file === s.file), why = has ? "" : " disabled";
    const btn = (data: string, label: string, icon: string, off = ""): string => `<button type="button" class="pt-btn" ${data} aria-label="${label}" title="${off ? "Pick a mask first" : label}"${off}>${ctx.icon(icon)}</button>`;
    ctx.bar.innerHTML = ctx.editing()
      ? btn('data-mask-do="cancel"', "Cancel", "x") + btn('data-mask-do="preview"', "Preview", "eye") + btn('data-mask-do="save"', "Save", "save")
      : btn('data-mask-do="new"', "Create new mask", "plus") + btn('data-mask-do="edit"', "Edit selected mask", "filePenLine", why) + btn('data-mask-do="duplicate"', "Duplicate selected mask", "copyPlus", why) + (has && ctx.kept(s.file) ? `<button type="button" class="pt-btn" data-mask-delete aria-label="Delete selected mask" title="${esc(ctx.kept(s.file)!)}" disabled>${ctx.icon("trash")}</button>` : btn("data-mask-delete", "Delete selected mask", "trash", why));
  }
  /** The title and description fields while a mask is edited, as the original's Edit the gamut mask box. */
  function form(): string {
    const e = ctx.editing();
    return e
      ? `<fieldset class="pt-mask-edit" data-mask-edit><legend class="confirm-sub">Edit the gamut mask</legend><div class="adj-row has-select"><label class="adj-label" for="pt-mask-title">Title</label><input type="text" class="prompt-input" id="pt-mask-title" data-mask-title maxlength="200" value="${esc(e.title)}" autocomplete="off"></div><label class="adj-label" for="pt-mask-desc">Description</label><textarea class="prompt-input" id="pt-mask-desc" data-mask-desc rows="3" maxlength="2000">${esc(e.description)}</textarea></fieldset>`
      : "";
  }
  async function draw(): Promise<void> {
    items = (await ctx.list().catch(() => [])).filter((i) => !ctx.state().removed.includes(i.file));
    read.clear();
    const cur = ctx.state().file;
    ctx.el.innerHTML = `${form()}<div class="pt-brush-grid" role="listbox" aria-label="Gamut masks" data-view="thumbnails"${ctx.editing() ? ' aria-disabled="true"' : ""}>${
      items.length
        ? items.map((i) => `<button type="button" role="option" class="pt-brush" data-mask="${esc(i.file)}" aria-selected="${i.file === cur}" title="${esc(i.name)}"><span class="pt-brush-pic"><canvas width="64" height="64"></canvas></span><span class="pt-brush-name">${esc(i.name)}</span></button>`).join("")
        : `<p class="pt-empty">No gamut masks in the resource folder.</p>`
    }</div>`;
    bar();
    for (const b of ctx.el.querySelectorAll<HTMLElement>("[data-mask]")) void mask(b.dataset["mask"]!).then((m) => m && maskThumb(b.querySelector("canvas")!, m));
  }
  // commands: painting.gamutMask (a tile pressed: the mask picked; not while one is edited)
  ctx.el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-mask]");
    if (b && !ctx.editing()) ctx.run({ file: b.dataset["mask"]! });
  });
  // commands: painting.gamutMask, painting.gamutMaskEdit (Delete: asked first; New, Edit, Duplicate; Cancel, Preview, Save with the title and description typed)
  ctx.bar.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, d = t.closest<HTMLElement>("[data-mask-do]");
    if (t.closest("[data-mask-delete]")) ctx.run({ remove: ctx.state().file, ask: true });
    if (!d) return;
    const what = d.dataset["maskDo"]!, title = ctx.el.querySelector<HTMLInputElement>("[data-mask-title]")?.value, description = ctx.el.querySelector<HTMLTextAreaElement>("[data-mask-desc]")?.value;
    ctx.edit({ do: what, ...(what === "save" && title !== undefined ? { title, description: description ?? "" } : {}) });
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
