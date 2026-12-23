/**
 * Compositions, as the original's: a painting keeps named sets of which layers show (and which groups are folded in the Layers panel);
 * applying one shows and hides its layers as it kept them, a layer it does not know hidden; each has an export tick for Export Images,
 * which makes a picture of each ticked one. They are kept with the painting; making, updating, renaming, deleting and moving them are
 * not undo steps (as the original's). The panel: the list (a double-click applies one; its menu updates or renames it), a name box and
 * New, Delete, Move up, Move down and Export in its action bar.
 */
import type { Painting, LayerMeta } from "./engine";

export interface Composition {
  name: string;
  /** Each layer's (and mask's) shown state, by its id. */
  visible: Record<string, boolean>;
  /** Each group's folded state in the Layers panel (true: unfolded). */
  open: Record<string, boolean>;
  export: boolean;
}

const walk = (ns: readonly LayerMeta[], f: (n: LayerMeta) => void): void => ns.forEach((n) => (f(n), n.masks && walk(n.masks, f), n.children && walk(n.children, f)));

/** The layers as they show now (Update Composition, New Composition). */
export function storeComposition(p: Painting, name: string, isOpen: (id: string) => boolean, was?: Composition): Composition {
  const visible: Record<string, boolean> = {}, open: Record<string, boolean> = {};
  walk(p.tree, (n) => {
    visible[n.id] = n.visible;
    if (n.kind === "group") open[n.id] = isOpen(n.id);
  });
  return { name, visible, open, export: was?.export ?? true };
}

/** Each layer shown or hidden as the composition keeps it (one it does not know: hidden, as the original's); whether any changed. */
export function applyVisibility(p: Painting, c: Composition): boolean {
  let changed = false;
  walk(p.tree, (n) => {
    const v = c.visible[n.id] ?? false;
    if (n.visible !== v) (n.visible = v), (changed = true);
  });
  return changed;
}

/** Whether applying the composition would show or hide any layer. */
export function differs(p: Painting, c: Composition): boolean {
  let any = false;
  walk(p.tree, (n) => void (n.visible !== (c.visible[n.id] ?? false) && (any = true)));
  return any;
}

/** The next free name, as the original's: 001, 002 … */
export function nextName(list: readonly Composition[]): string {
  for (let i = 1; i < 1000; i++) {
    const n = String(i).padStart(3, "0");
    if (!list.some((c) => c.name === n)) return n;
  }
  return "999";
}

/** Compositions as kept in a file: what can be read, the rest left out. */
export function readCompositions(v: unknown): Composition[] {
  const bools = (o: unknown): Record<string, boolean> => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {}).filter(([k, b]) => /^[\w-]{1,80}$/.test(k) && typeof b === "boolean")) as Record<string, boolean>;
  return (Array.isArray(v) ? v : []).slice(0, 999).flatMap((x) => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    return typeof o["name"] === "string" && o["name"] ? [{ name: (o["name"] as string).slice(0, 120), visible: bools(o["visible"]), open: bools(o["open"]), export: o["export"] !== false }] : [];
  });
}

export interface CompositionsCtx {
  el: HTMLElement;
  bar: HTMLElement;
  painting(): Painting | null;
  /** The command for the panel's buttons and rows. */
  run(o: Record<string, unknown>): void;
  exportAll(): void;
  menu(at: HTMLElement, title: string, rows: Array<{ name: string; icon: string; hint: string; does: readonly ["composition", Record<string, unknown>] }>): void;
  icon(name: string): string;
}

const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export function createCompositionsPanel(c: CompositionsCtx): { draw(): void; picked(): number; pick(i: number): void } {
  let picked = -1;
  c.el.innerHTML = `<ul class="pt-comps" data-comps role="listbox" aria-label="Compositions"></ul>`;
  c.bar.innerHTML = `<input type="text" class="pt-brush-find pt-comp-name" data-comp-name aria-label="Composition name" placeholder="Insert Name">
    <button type="button" class="pt-btn" data-comp="new" aria-label="New Composition" title="New Composition">${c.icon("plus")}</button>
    <button type="button" class="pt-btn" data-comp="up" aria-label="Move Composition Up" title="Move Composition Up">${c.icon("arrowUp")}</button>
    <button type="button" class="pt-btn" data-comp="down" aria-label="Move Composition Down" title="Move Composition Down">${c.icon("arrowDown")}</button>
    <button type="button" class="pt-btn" data-comp="export" aria-label="Export Images" title="Export Composition">${c.icon("imageDown")}</button>
    <button type="button" class="pt-btn" data-comp="delete" aria-label="Delete Composition" title="Delete Composition">${c.icon("trash2")}</button>`;
  const list = c.el.querySelector<HTMLElement>("[data-comps]")!, nameBox = c.bar.querySelector<HTMLInputElement>("[data-comp-name]")!;

  function draw(): void {
    const all = c.painting()?.compositions ?? [];
    if (picked >= all.length) picked = all.length - 1;
    list.innerHTML = all.length
      ? all.map((x, i) => `<li class="pt-comp${i === picked ? " is-picked" : ""}" role="option" aria-selected="${i === picked}" data-comp-row="${i}"><input type="checkbox" data-comp-export="${i}" aria-label="Export ${esc(x.name)}"${x.export ? " checked" : ""}><span class="pt-comp-label">${esc(x.name)}</span></li>`).join("")
      : `<li class="pt-comps-none" role="presentation">No compositions yet</li>`;
    c.bar.querySelectorAll<HTMLButtonElement>("[data-comp]").forEach((b) => (b.disabled = !c.painting() || (b.dataset["comp"] !== "new" && b.dataset["comp"] !== "export" && picked < 0)));
  }
  const rowOf = (t: EventTarget | null): number => {
    const r = (t as HTMLElement | null)?.closest<HTMLElement>("[data-comp-row]");
    return r ? Number(r.dataset["compRow"]) : -1;
  };
  // commands: painting.composition (a row picked; its export tick)
  list.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, ex = t.closest<HTMLInputElement>("[data-comp-export]");
    if (ex) return c.run({ do: "export", index: Number(ex.dataset["compExport"]), on: ex.checked });
    const i = rowOf(t);
    if (i < 0) return;
    // (picked in place, so a double-click lands on the same row)
    picked = i;
    list.querySelectorAll<HTMLElement>("[data-comp-row]").forEach((r) => {
      const on = Number(r.dataset["compRow"]) === i;
      r.classList.toggle("is-picked", on);
      r.setAttribute("aria-selected", String(on));
    });
    c.bar.querySelectorAll<HTMLButtonElement>("[data-comp]").forEach((b) => (b.disabled = false));
  });
  // commands: painting.composition (a double-click applies it)
  list.addEventListener("dblclick", (e) => {
    const i = rowOf(e.target);
    if (i >= 0 && !(e.target as HTMLElement).closest("[data-comp-export]")) c.run({ do: "apply", index: i });
  });
  // commands: painting.composition (Enter applies the one picked, as the original's list does)
  list.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && picked >= 0) c.run({ do: "apply", index: picked });
  });
  // commands: painting.composition (its menu: Update Composition, Rename Composition…)
  list.addEventListener("contextmenu", (e) => {
    const i = rowOf(e.target), row = (e.target as HTMLElement).closest<HTMLElement>("[data-comp-row]");
    if (i < 0 || !row) return;
    e.preventDefault();
    picked = i;
    draw();
    c.menu(row, "Composition", [
      { name: "Update Composition", icon: "refresh", hint: "", does: ["composition", { do: "update", index: i }] },
      { name: "Rename Composition...", icon: "pencil", hint: "", does: ["composition", { do: "rename", index: i, ask: true }] },
    ]);
  });
  // commands: painting.composition, painting.compositionsExport (the action bar's buttons)
  c.bar.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-comp]");
    if (!b) return;
    const what = b.dataset["comp"]!;
    if (what === "export") return c.exportAll();
    if (what === "new") {
      c.run({ do: "new", ...(nameBox.value.trim() ? { name: nameBox.value.trim() } : {}) });
      nameBox.value = "";
      picked = (c.painting()?.compositions.length ?? 0) - 1;
    } else if (picked >= 0) {
      c.run({ do: what, index: picked });
      if (what === "up") picked = Math.max(0, picked - 1);
      if (what === "down") picked = Math.min((c.painting()?.compositions.length ?? 1) - 1, picked + 1);
    }
    draw();
  });
  // commands: painting.composition (Enter in the name box makes one)
  nameBox.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    c.run({ do: "new", ...(nameBox.value.trim() ? { name: nameBox.value.trim() } : {}) });
    nameBox.value = "";
    picked = (c.painting()?.compositions.length ?? 0) - 1;
    draw();
  });
  draw();
  return { draw, picked: () => picked, pick: (i) => void ((picked = i), draw()) };
}
