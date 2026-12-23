import type { Painting } from "./engine";

/**
 * The Snapshot panel, as the original's: copies of the whole painting kept while it is open ("Snapshot 1", "Snapshot 2" …), one
 * switched back to, removed or renamed (a double-click). Its three buttons: create, switch to the one selected, remove it.
 */
export interface Snapshot {
  name: string;
  kept: object;
}
export interface SnapshotList {
  list: Snapshot[];
  /** The number the next one is named by (it only grows, as the original's names). */
  next: number;
}
const lists = new WeakMap<Painting, SnapshotList>();
/** A painting's snapshots (none yet: an empty list). */
export function snapshotsOf(p: Painting): SnapshotList {
  let l = lists.get(p);
  if (!l) lists.set(p, (l = { list: [], next: 1 }));
  return l;
}

export interface SnapshotsCtx {
  el: HTMLElement;
  bar: HTMLElement;
  painting(): Painting | null;
  /** The command for the panel's buttons and rows. */
  run(o: Record<string, unknown>): void;
  icon(name: string): string;
}

const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export function createSnapshotsPanel(c: SnapshotsCtx): { draw(): void; picked(): number; pick(i: number): void } {
  let picked = -1;
  c.el.innerHTML = `<ul class="pt-comps" data-snaps role="listbox" aria-label="Snapshots"></ul>`;
  c.bar.innerHTML = `<button type="button" class="pt-btn" data-snap="create" aria-label="Create snapshot" title="Create snapshot">${c.icon("plus")}</button>
    <button type="button" class="pt-btn" data-snap="switch" aria-label="Switch to snapshot" title="Switch to selected snapshot">${c.icon("snapshotSwitch")}</button>
    <button type="button" class="pt-btn" data-snap="remove" aria-label="Remove snapshot" title="Remove selected snapshot">${c.icon("x")}</button>`;
  const list = c.el.querySelector<HTMLElement>("[data-snaps]")!;

  function draw(): void {
    const p = c.painting(), all = p ? snapshotsOf(p).list : [];
    if (picked >= all.length) picked = all.length - 1;
    list.innerHTML = all.length
      ? all.map((x, i) => `<li class="pt-comp${i === picked ? " is-picked" : ""}" role="option" aria-selected="${i === picked}" data-snap-row="${i}"><span class="pt-comp-label">${esc(x.name)}</span></li>`).join("")
      : `<li class="pt-comps-none" role="presentation">No snapshots yet</li>`;
    c.bar.querySelectorAll<HTMLButtonElement>("[data-snap]").forEach((b) => (b.disabled = !p || (b.dataset["snap"] !== "create" && picked < 0)));
  }
  const rowOf = (t: EventTarget | null): number => {
    const r = (t as HTMLElement | null)?.closest<HTMLElement>("[data-snap-row]");
    return r ? Number(r.dataset["snapRow"]) : -1;
  };
  // view-state: (a row selected, for the bar's buttons)
  list.addEventListener("click", (e) => {
    const i = rowOf(e.target);
    if (i < 0) return;
    picked = i;
    draw();
  });
  // commands: painting.snapshot (a double-click renames it, as the original's list edits its name)
  list.addEventListener("dblclick", (e) => {
    const i = rowOf(e.target);
    if (i >= 0) c.run({ do: "rename", index: i, ask: true });
  });
  // commands: painting.snapshot (the bar's buttons)
  c.bar.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-snap]");
    if (!b) return;
    const what = b.dataset["snap"]!;
    if (what === "create") c.run({ do: "create" });
    else if (picked >= 0) c.run({ do: what, index: picked });
  });
  return {
    draw,
    picked: () => picked,
    pick(i) {
      picked = i;
      draw();
    },
  };
}
