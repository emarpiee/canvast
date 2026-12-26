/**
 * Manage Resource Libraries, as the original's bundle manager: the bundles of the resource folder, each one's preview and facts (type,
 * author, license, website, email, created, updated, description), Import, and Deactivate or Activate (a bundle turned off is not read:
 * its brushes, patterns, gradients, palettes and masks leave the lists, its file kept). Close.
 */
import type { PaintingAction } from "./actions";
import type { BundleInfo } from "./brush-file";
import type { ImageWindowCtx } from "./image-windows";

export interface BundleManagerDeps {
  list(): Promise<Array<{ file: string; info: () => Promise<BundleInfo | null> }>>;
  off(): readonly string[];
  run(a: PaintingAction, o?: Record<string, unknown>): void;
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function openBundleManager(ctx: ImageWindowCtx, d: BundleManagerDeps): { again(): void } {
  document.querySelector<HTMLDialogElement>("dialog.pt-image-dlg")?.close();
  const dlg = ctx.dialog({
    className: "confirm pt-selop-dlg pt-image-dlg pt-resman",
    testid: "painting-bundles",
    free: true,
    titleId: "pt-image-title",
    html: `<h2 id="pt-image-title">Manage Resource Libraries</h2>
      <div class="pt-resman-body">
        <section class="pt-resman-list">
          <div class="choice-list" role="listbox" aria-label="Resource libraries" data-bun-list></div>
          <div class="confirm-start"><button type="button" class="has-icon" data-bun-import title="Import a resource library">${ctx.icon("arrowDownToLine")}Import</button><button type="button" data-bun-toggle disabled title="Delete a resource library">Deactivate</button></div>
        </section>
        <section class="pt-resman-info">
          <fieldset class="pt-mask-edit"><legend class="confirm-sub" data-bun-title>(None selected)</legend><div class="pt-resman-thumb" data-bun-pic></div><dl class="pt-resman-facts" data-bun-facts></dl></fieldset>
        </section>
      </div>
      <div class="confirm-actions"><button type="button" class="is-primary" data-bun-close>Close</button></div>`,
  });
  const $ = <T extends HTMLElement>(s: string): T => dlg.querySelector<T>(s)!;
  let files: Awaited<ReturnType<BundleManagerDeps["list"]>> = [], picked = "", url = "";
  async function details(): Promise<void> {
    const f = files.find((x) => x.file === picked), on = !d.off().includes(picked);
    const tg = $<HTMLButtonElement>("[data-bun-toggle]");
    tg.disabled = !f;
    tg.textContent = f && !on ? "Activate" : "Deactivate";
    tg.title = f && !on ? "Add its resources again" : "Remove its resources from the lists";
    $("[data-bun-title]").textContent = f ? f.file.replace(/\.bundle$/i, "") : "(None selected)";
    const info = f ? await f.info().catch(() => null) : null;
    if (picked !== (f?.file ?? "")) return;
    if (info?.title) $("[data-bun-title]").textContent = info.title;
    const facts: Array<[string, string]> = f ? [["Type", "Bundle"], ["Author", info?.author ?? ""], ["License", info?.license ?? ""], ["Website", info?.website ?? ""], ["Email", info?.email ?? ""], ["Created", info?.created ?? ""], ["Updated", info?.updated ?? ""]] : [];
    $("[data-bun-facts]").innerHTML = facts.map(([k, v]) => `<dt>${k}:</dt><dd>${esc(v)}</dd>`).join("") + (info?.description ? `<dd class="pt-resman-about" data-bun-about>${esc(info.description)}</dd>` : "");
    if (url) URL.revokeObjectURL(url);
    url = info?.preview ? URL.createObjectURL(new Blob([info.preview as BlobPart], { type: "image/png" })) : "";
    $("[data-bun-pic]").innerHTML = url ? `<img alt="" src="${url}">` : "";
  }
  async function load(): Promise<void> {
    files = await d.list().catch(() => []);
    const off = d.off();
    $("[data-bun-list]").innerHTML = files.length
      ? files.map((f) => `<button type="button" role="option" class="tree-row choice-row" data-bun="${esc(f.file)}" aria-selected="${f.file === picked}"><span>${esc(f.file.replace(/\.bundle$/i, ""))}</span>${off.includes(f.file) ? ' <span class="is-off">(off)</span>' : ""}</button>`).join("")
      : `<p class="pt-brush-empty">No resource libraries in the resource folder yet.</p>`;
    await details();
  }
  // commands: painting.bundleActive, painting.brushesImport (Deactivate or Activate; Import; a row picked and Close only change the window)
  dlg.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, row = t.closest<HTMLElement>("[data-bun]");
    if (row) {
      picked = row.dataset["bun"]!;
      dlg.querySelectorAll<HTMLElement>("[data-bun]").forEach((b) => b.setAttribute("aria-selected", String(b === row)));
      void details();
    }
    if (t.closest("[data-bun-toggle]") && picked) d.run("bundleActive", { file: picked, active: d.off().includes(picked) });
    if (t.closest("[data-bun-import]")) d.run("brushesImport");
    if (t.closest("[data-bun-close]")) dlg.close();
  });
  // view-state: (Escape closes, as Close)
  dlg.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      dlg.close();
    }
  });
  // view-state: (closed: its preview picture let go)
  dlg.addEventListener("close", () => url && URL.revokeObjectURL(url));
  void load();
  return { again: () => void (dlg.open ? load() : undefined) };
}
