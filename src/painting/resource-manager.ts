/**
 * Manage Resources, as the original's: a resource type, its resources (searched by name, the deleted ones shown on demand), the one
 * picked's thumbnail and details (ID, type, file name, name, location, tags and what its kind says of it), Delete Resources (Undelete
 * Resources when the picked one is deleted: a deleted resource keeps its file and leaves the lists), Import Resources and Open Resource
 * Folder; Close.
 */
import { tagLabel } from "./brushes";
import type { PaintingAction } from "./actions";
import type { ImageWindowCtx } from "./image-windows";

/** One resource as the manager shows it. */
export interface ResourceItem {
  id: string;
  name: string;
  file: string;
  location: string;
  tags: readonly string[];
  /** Taken out of the lists (its file kept). */
  removed: boolean;
  /** What its kind says of it (a preset's engine, a mask's description). */
  about?: string;
  /** Its picture drawn into an element (none: its name only). */
  thumb?(el: HTMLElement): void;
  /** Why it cannot be deleted (it comes with the app). */
  kept?: string;
  /** Its tags can be changed here (a brush preset's). */
  tagsEditable?: boolean;
}

/** The resource types, as the original names them (the ones this app reads). */
export const RESOURCE_TYPES = [
  ["presets", "Brush presets"],
  ["patterns", "Patterns"],
  ["gradients", "Gradients"],
  ["palettes", "Palettes"],
  ["gamutmasks", "Gamut masks"],
  ["workspaces", "Workspaces"],
] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number][0];

export interface ResourceManagerDeps {
  list(type: ResourceType): Promise<ResourceItem[]>;
  run(a: PaintingAction, o?: Record<string, unknown>): void;
  /** Every tag a resource can be given (the brushes' tags). */
  tagChoices(): string[];
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Opens the window; `again()` on the result draws it again after a change. */
export function openResourceManager(ctx: ImageWindowCtx, d: ResourceManagerDeps, start: ResourceType = "presets"): { again(): void } {
  document.querySelector<HTMLDialogElement>("dialog.pt-image-dlg")?.close();
  const dlg = ctx.dialog({
    className: "confirm pt-selop-dlg pt-image-dlg pt-resman",
    testid: "painting-resources",
    free: true,
    titleId: "pt-image-title",
    html: `<h2 id="pt-image-title">Manage Resources</h2>
      <div class="pt-resman-body">
        <section class="pt-resman-list">
          <div class="adj-row has-select"><label class="adj-label" for="pt-res-type">Resource type</label><select id="pt-res-type" data-res-type>${RESOURCE_TYPES.map(([k, n]) => `<option value="${k}"${k === start ? " selected" : ""}>${n}</option>`).join("")}</select></div>
          <input type="search" class="prompt-input" data-res-find aria-label="Search resources" placeholder="Search">
          <label class="pg-check"><input type="checkbox" data-res-deleted> <span>Show deleted resources</span></label>
          <div class="pt-brush-grid" role="listbox" aria-label="Resources" data-view="thumbnails" data-res-grid></div>
        </section>
        <section class="pt-resman-info">
          <fieldset class="pt-mask-edit"><legend class="confirm-sub">Thumbnail</legend><div class="pt-resman-thumb" data-res-thumb></div></fieldset>
          <fieldset class="pt-mask-edit"><legend class="confirm-sub">Details</legend><dl class="pt-resman-facts" data-res-facts></dl><div class="tag-chips" data-res-tags hidden></div></fieldset>
          <button type="button" data-res-delete disabled>Delete Resources</button>
        </section>
      </div>
      <div class="confirm-actions"><div class="confirm-start"><button type="button" data-res-import>Import Resources</button><button type="button" data-res-folder>Open Resource Folder</button></div><button type="button" class="is-primary" data-res-close>Close</button></div>`,
  });
  const $ = <T extends HTMLElement>(s: string): T => dlg.querySelector<T>(s)!;
  const type = (): ResourceType => $<HTMLSelectElement>("[data-res-type]").value as ResourceType;
  let items: ResourceItem[] = [], picked = "";
  const shown = (): ResourceItem[] => {
    const q = $<HTMLInputElement>("[data-res-find]").value.trim().toLowerCase(), del = $<HTMLInputElement>("[data-res-deleted]").checked;
    return items.filter((i) => (del || !i.removed) && (!q || i.name.toLowerCase().includes(q)));
  };
  function details(): void {
    const it = items.find((i) => i.id === picked && shown().includes(i)), none = "(None selected)";
    const typeName = RESOURCE_TYPES.find(([k]) => k === type())![1];
    const facts: Array<[string, string]> = [["ID", it?.id ?? none], ["Type", typeName], ["Filename", it?.file ?? none], ["Name", it?.name ?? none], ["Location", it?.location ?? none], ["Tags", it ? it.tags.join(", ") : none]];
    // (a brush preset's tags, as the original's: each with its remove button, and Add tag: one of the tags, or a new one)
    const edit = !!it?.tagsEditable;
    $("[data-res-facts]").innerHTML = facts.filter(([k]) => !(edit && k === "Tags")).map(([k, v]) => `<dt>${k}:</dt><dd${it ? "" : ' class="is-off"'}>${esc(v)}</dd>`).join("") + (it?.about ? `<dd class="pt-resman-about">${esc(it.about)}</dd>` : "");
    const tags = $("[data-res-tags]");
    tags.hidden = !edit;
    if (it && edit) {
      const more = d.tagChoices().filter((t) => !it.tags.includes(t));
      tags.innerHTML = it.tags.map((t) => `<span class="tag-chip">${esc(tagLabel(t))}<button type="button" data-res-untag="${esc(t)}" aria-label="Remove tag ${esc(t)}" title="Remove">×</button></span>`).join("") +
        `<select class="tag-input" data-res-addtag aria-label="Add tag"><option value="">Add tag…</option>${more.map((t) => `<option value="${esc(t)}">${esc(tagLabel(t))}</option>`).join("")}<option value="\u0000new">New tag…</option></select>`;
    }
    const th = $("[data-res-thumb]");
    th.innerHTML = it ? "" : `<span class="is-off">${none}</span>`;
    if (it?.thumb) it.thumb(th);
    const del = $<HTMLButtonElement>("[data-res-delete]");
    del.disabled = !it || (!!it.kept && !it.removed);
    del.title = it?.kept && !it.removed ? it.kept : "";
    del.textContent = it?.removed ? "Undelete Resources" : "Delete Resources";
  }
  function grid(): void {
    const list = shown(), g = $("[data-res-grid]");
    g.innerHTML = list.length
      ? list.map((i) => `<button type="button" role="option" class="pt-brush${i.removed ? " is-removed" : ""}" data-res="${esc(i.id)}" aria-selected="${i.id === picked}" title="${esc(i.name)}"><span class="pt-brush-pic" data-res-pic></span><span class="pt-brush-name">${esc(i.name)}</span></button>`).join("")
      : `<p class="pt-brush-empty">No resources of this type.</p>`;
    g.querySelectorAll<HTMLElement>("[data-res]").forEach((b) => {
      const it = items.find((i) => i.id === b.dataset["res"]);
      if (it?.thumb) it.thumb(b.querySelector<HTMLElement>("[data-res-pic]")!);
    });
    details();
  }
  async function load(): Promise<void> {
    const t = type();
    const got = await d.list(t).catch(() => []);
    if (t !== type()) return;
    items = got;
    grid();
  }
  // commands: painting.brushTagAssign, painting.brushTagNew (Add tag; the type, search and Show deleted change only what the window lists)
  dlg.addEventListener("input", (e) => {
    const t = e.target as HTMLElement;
    if (t.matches("[data-res-addtag]")) {
      const v = (t as HTMLSelectElement).value;
      if (v === "\u0000new") d.run("brushTagNew", { ask: true, brush: picked });
      else if (v) d.run("brushTagAssign", { tag: v, brush: picked });
    } else if (t.matches("[data-res-type]")) {
      picked = "";
      void load();
    } else if (t.matches("[data-res-find], [data-res-deleted]")) grid();
  });
  // commands: painting.resourceActive, painting.brushesImport, painting.resourceFolder, painting.brushTagAssign (Delete or Undelete, Import Resources, Open Resource Folder; a tile picked and Close only change the window)
  dlg.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, tile = t.closest<HTMLElement>("[data-res]");
    if (tile) {
      picked = tile.dataset["res"]!;
      dlg.querySelectorAll<HTMLElement>("[data-res]").forEach((b) => b.setAttribute("aria-selected", String(b === tile)));
      details();
    }
    if (t.closest("[data-res-delete]")) {
      const it = items.find((i) => i.id === picked);
      if (it) d.run("resourceActive", { type: type(), id: it.id, active: it.removed });
    }
    const untag = t.closest<HTMLElement>("[data-res-untag]");
    if (untag) d.run("brushTagAssign", { tag: untag.dataset["resUntag"], brush: picked, remove: true });
    if (t.closest("[data-res-import]")) d.run("brushesImport");
    if (t.closest("[data-res-folder]")) d.run("resourceFolder", { type: type() });
    if (t.closest("[data-res-close]")) dlg.close();
  });
  // view-state: (Escape closes, as Close)
  dlg.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      dlg.close();
    }
  });
  void load();
  return { again: () => void (dlg.open ? load() : undefined) };
}
