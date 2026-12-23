/**
 * The Patterns panel, as the original's pattern chooser: the current pattern's name and size over a grid of the patterns, each shown
 * tiled, the one picked being the current pattern (what Fill with Pattern and the other pattern fills use); a search and Import in its
 * action bar. A pattern's picture is read from its file only when its tile comes into view or it is picked.
 */
import { addPatternFile } from "./brush-file";
import { hasPattern, patternPicture } from "./resources";

export interface PatternItem {
  id: string;
  name: string;
  bytes: () => Promise<Uint8Array | null>;
}
export interface PatternsPanelCtx {
  el: HTMLElement;
  bar: HTMLElement;
  /** The patterns of the resource folder (the app's own paper grain first). */
  list(): Promise<PatternItem[]>;
  current(): string;
  /** Run when a tile is pressed: the command that makes it the current pattern. */
  pick(name: string): void;
  /** The Import button's markup (the command's own button). */
  importButton(): string;
}

const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const OWN: PatternItem = { id: "grain", name: "grain", bytes: async () => null };

export function createPatternsPanel(ctx: PatternsPanelCtx): { draw(): Promise<void>; refresh(): void; ensure(name: string): Promise<boolean> } {
  let items: PatternItem[] = [OWN], find = "";
  const watch = typeof IntersectionObserver === "function" ? new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && void paint(e.target as HTMLElement)), { root: null }) : null;

  /** The pattern's picture made known (read from its file the first time); whether it is. */
  async function ensure(name: string): Promise<boolean> {
    if (hasPattern(name)) return true;
    const it = items.find((i) => i.name === name);
    const b = it ? await it.bytes().catch(() => null) : null;
    return !!b && (await addPatternFile(name, b));
  }
  async function paint(cell: HTMLElement): Promise<void> {
    watch?.unobserve(cell);
    const name = cell.dataset["pat"]!;
    if (!(await ensure(name))) return void (cell.dataset["off"] = "");
    const pic = patternPicture(name), c = cell.querySelector("canvas");
    if (!pic || !c) return;
    // (shown tiled, as the original's chooser shows a pattern)
    const x = c.getContext("2d")!;
    x.fillStyle = x.createPattern(pic, "repeat")!;
    x.fillRect(0, 0, c.width, c.height);
  }
  function label(): void {
    const name = ctx.current(), pic = hasPattern(name) ? patternPicture(name) : null;
    ctx.el.querySelector("[data-pat-name]")!.textContent = pic ? `${name} (${pic.width} x ${pic.height})` : name;
  }
  function grid(): void {
    const g = ctx.el.querySelector<HTMLElement>("[data-pat-grid]")!, q = find.trim().toLowerCase(), cur = ctx.current();
    const shown = items.filter((i) => !q || i.name.toLowerCase().includes(q));
    g.innerHTML = shown.length
      ? shown.map((i) => `<button type="button" role="option" class="pt-brush" data-pat="${esc(i.name)}" aria-selected="${i.name === cur}" title="${esc(i.name)}"><span class="pt-brush-pic"><canvas width="64" height="64"></canvas></span><span class="pt-brush-name">${esc(i.name)}</span></button>`).join("")
      : `<p class="op-note">No pattern has that name.</p>`;
    for (const c of g.querySelectorAll<HTMLElement>("[data-pat]")) watch ? watch.observe(c) : void paint(c);
  }
  async function draw(): Promise<void> {
    ctx.el.innerHTML = `<p class="pt-pat-name" data-pat-name aria-live="polite"></p><div class="pt-brush-grid" role="listbox" aria-label="Patterns" data-pat-grid data-view="thumbnails"></div>`;
    if (!ctx.bar.firstChild) ctx.bar.innerHTML = `<input type="search" class="pt-brush-find" data-pat-find placeholder="Search" aria-label="Find patterns by name">${ctx.importButton()}`;
    items = [OWN, ...(await ctx.list().catch(() => [])).filter((i, k, all) => all.findIndex((j) => j.name === i.name) === k)];
    grid();
    label();
    void ensure(ctx.current()).then(label);
  }
  // commands: painting.pattern (a tile pressed)
  ctx.el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-pat]");
    if (b) ctx.pick(b.dataset["pat"]!);
  });
  // view-state: (the search narrows the grid)
  ctx.bar.addEventListener("input", (e) => {
    if (!(e.target as HTMLElement).matches("[data-pat-find]")) return;
    find = (e.target as HTMLInputElement).value;
    grid();
  });
  return {
    draw,
    ensure,
    // (the current pattern changed: its tile and its name)
    refresh: () => {
      for (const b of ctx.el.querySelectorAll<HTMLElement>("[data-pat]")) b.setAttribute("aria-selected", String(b.dataset["pat"] === ctx.current()));
      label();
    },
  };
}
