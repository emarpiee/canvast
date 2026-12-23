/**
 * The Layer Styles window, as the original's: Enable Effects, the list of effects (each with its tick, the page shown picked), the picked
 * effect's settings, and OK and Cancel. The painting shows the style as it changes; OK keeps it as one undo step, Cancel puts back the one before.
 */
import { BLEND_MODES, BLEND_NAMES } from "./engine";
import { cleanStyle, defaultStyle, type LayerStyle, type OverlayFx, type ShadowFx } from "./layer-style";
import type { PaintingAction } from "./actions";
import type { PaintSection, PaintSetting, SettingRowsOptions } from "./tool-options";

export interface LayerStyleWindowCtx {
  dialog(o: { className: string; testid: string; titleId: string; html: string }): HTMLDialogElement;
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  run(a: PaintingAction, o?: Record<string, unknown>): void;
  /** The layer drawn with this style while the window is open (undefined: as it was). */
  preview(layer: string, style: LayerStyle | undefined): void;
  /** The page shown last time (kept for next time). */
  page(): string;
  keepPage(id: string): void;
}

type FxKey = "dropShadow" | "innerShadow" | "outerGlow" | "innerGlow" | "colorOverlay";
/** The original's list, in its order; the pages without `fx` are not made yet. Contour and Texture are under Bevel and Emboss. */
const PAGES: ReadonlyArray<{ id: string; name: string; fx?: FxKey; under?: true }> = [
  { id: "styles", name: "Styles" },
  { id: "dropShadow", name: "Drop Shadow", fx: "dropShadow" },
  { id: "innerShadow", name: "Inner Shadow", fx: "innerShadow" },
  { id: "outerGlow", name: "Outer Glow", fx: "outerGlow" },
  { id: "innerGlow", name: "Inner Glow", fx: "innerGlow" },
  { id: "bevel", name: "Bevel and Emboss" },
  { id: "contour", name: "Contour", under: true },
  { id: "texture", name: "Texture", under: true },
  { id: "satin", name: "Satin" },
  { id: "colorOverlay", name: "Color Overlay", fx: "colorOverlay" },
  { id: "gradientOverlay", name: "Gradient Overlay" },
  { id: "patternOverlay", name: "Pattern Overlay" },
  { id: "stroke", name: "Stroke" },
];
const NOT_YET = "Not in this version yet";
const esc = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const BLEND_OPTS = BLEND_MODES.filter((b) => b !== "erase").map((b) => [b, BLEND_NAMES[b]] as const);

const range = (k: string, label: string, min: number, max: number, def: number): PaintSetting => ({ k, t: "range", label, min, max, step: 1, def, usual: [min, max] });
/** A page's rows, as the original's page shows them (its group boxes and labels). */
function pageSections(fx: FxKey, d: LayerStyle): PaintSection[] {
  if (fx === "colorOverlay") {
    const o = d.colorOverlay;
    return [{ title: "Color", items: [{ k: "blend", t: "choice", label: "Blend Mode", opts: BLEND_OPTS, def: o.blend, dropdown: true }, { k: "colour", t: "colour", label: "Color", def: o.colour }, range("opacity", "Opacity", 0, 100, o.opacity)] }];
  }
  const f = d[fx];
  const blend: PaintSetting = { k: "blend", t: "choice", label: "Blend Mode", opts: BLEND_OPTS, def: f.blend, dropdown: true };
  const colour: PaintSetting = { k: "colour", t: "colour", label: "Color", def: f.colour };
  const noise = range("noise", "Noise", 0, 100, f.noise), aa: PaintSetting = { k: "antiAliased", t: "toggle", label: "Anti-aliased", def: f.antiAliased };
  if (fx === "dropShadow" || fx === "innerShadow") {
    return [
      ...(fx === "dropShadow" ? [{ title: "Drop Shadow", items: [{ k: "knocksOut", t: "toggle" as const, label: "Layer knocks out drop shadow", tip: "Use to obscure the shadow when fill is transparent", def: f.knocksOut }] }] : []),
      { title: "Quality", items: [aa, noise] },
      { title: "Structure", items: [blend, colour, range("opacity", "Opacity", 0, 100, f.opacity), range("angle", "Angle", -179, 180, f.angle), { k: "globalLight", t: "toggle", label: "Use global light", def: f.globalLight }, range("distance", "Distance", 0, 500, f.distance), range("spread", fx === "innerShadow" ? "Choke" : "Spread", 0, 100, f.spread), range("size", "Size", 0, 250, f.size)] },
    ];
  }
  return [
    { title: "Structure", items: [blend, range("opacity", "Opacity", 0, 100, f.opacity), noise, colour] },
    {
      title: "Elements",
      items: [
        { k: "technique", t: "choice", label: "Technique", opts: [["softer", "Softer"], ["precise", "Precise"]], def: f.technique, dropdown: true },
        ...(fx === "innerGlow" ? [{ k: "source", t: "choice" as const, label: "Source", opts: [["center", "Center"], ["edge", "Edge"]] as const, def: f.source, dropdown: true as const }] : []),
        range("spread", fx === "innerGlow" ? "Choke" : "Spread", 0, 100, f.spread),
        range("size", "Size", 0, 250, f.size),
      ],
    },
    { title: "Quality", items: [aa, range("range", "Range", 1, 100, f.range)] },
  ];
}

/** Open the window on a layer whose style (or none) is `was`. */
export function openLayerStyle(ctx: LayerStyleWindowCtx, layer: string, was: LayerStyle | undefined): void {
  document.querySelector<HTMLDialogElement>("dialog.pt-style-dlg")?.close();
  const s: LayerStyle = was ? structuredClone(was) : defaultStyle();
  const kept = PAGES.find((x) => x.id === ctx.page() && x.fx);
  let page: FxKey = kept?.fx ?? "dropShadow";
  let done = false;
  const dlg = ctx.dialog({
    className: "confirm list-dialog pt-filter-dlg pt-style-dlg",
    testid: "painting-layer-style",
    titleId: "pt-style-title",
    html: `<h2 id="pt-style-title">Layer Styles</h2>
      <label class="pg-check pt-style-master"><input type="checkbox" data-ls-master> <span>Enable Effects</span></label>
      <div class="pt-filter-body"><div class="choice-list pt-filter-list" data-ls-list></div><div class="pt-filter-fields" data-ls-fields></div></div>
      <div class="confirm-actions">
        <div class="confirm-start"><button type="button" disabled title="${NOT_YET}">Save as…</button><button type="button" disabled title="${NOT_YET}">Import…</button><button type="button" disabled title="${NOT_YET}">Export…</button></div>
        <button type="button" data-ls-cancel>Cancel</button>
        <button type="button" class="is-primary" data-ls-ok>OK</button>
      </div>`,
  });
  const q = <T extends HTMLElement>(sel: string): T => dlg.querySelector<T>(sel)!;
  const fx = (): ShadowFx | OverlayFx => s[page];
  const defaults = defaultStyle();
  const rows = ctx.rows(q("[data-ls-fields]"), {
    sections: () => pageSections(page, defaults),
    get: (k) => {
      const f = fx() as unknown as Record<string, number | string | boolean>;
      // (with the global light, the angle shown is the style's own: changing it turns every effect that uses it)
      return k === "angle" && (f["globalLight"] as boolean) ? s.globalAngle : f[k]!;
    },
    set: (k, v) => {
      const f = fx() as unknown as Record<string, unknown>;
      if (k === "angle" && f["globalLight"]) s.globalAngle = Number(v);
      else f[k] = v;
      if (k === "globalLight") rows.sync();
      show();
    },
    reset: (keys) => {
      const f = fx() as unknown as Record<string, unknown>, d = defaults[page] as unknown as Record<string, unknown>;
      for (const r of keys) {
        if (r.k === "angle" && f["globalLight"]) s.globalAngle = defaults.globalAngle;
        else f[r.k] = d[r.k];
      }
      show();
    },
  });
  const list = (): string =>
    `<ul class="choice-tree" role="tree" aria-label="Effects">${PAGES.map((x) => {
      const on = x.fx ? s[x.fx].on : false, tick = x.id === "styles" ? "" : `<input type="checkbox" data-ls-on="${x.id}" aria-label="Use ${esc(x.name)}"${on ? " checked" : ""}${x.fx ? "" : ` disabled title="${NOT_YET}"`}>`;
      return `<li class="tree-row choice-row pt-style-row" role="treeitem" style="--depth:${x.under ? 1 : 0}">${tick}<label class="choice-name"${x.fx ? "" : ` title="${NOT_YET}"`}><input type="radio" name="pt-style-page" data-ls-page="${x.id}"${x.fx === page && x.id === page ? " checked" : ""}${x.fx ? "" : " disabled"}><span>${esc(x.name)}</span></label></li>`;
    }).join("")}</ul>`;
  const render = (): void => {
    q<HTMLInputElement>("[data-ls-master]").checked = s.on;
    q("[data-ls-list]").innerHTML = list();
    rows.build();
  };
  let frame = 0;
  /** The painting shows the style as it is now (once a frame). */
  const show = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!done) ctx.preview(layer, structuredClone(s));
    });
  };
  const finish = (keep: boolean): void => {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    ctx.preview(layer, was);
    if (dlg.open) dlg.close();
    if (keep) ctx.run("layerStyle", { layer, style: cleanStyle(s) });
  };
  render();
  // view-state: (Enable Effects, an effect ticked or another page shown: the painting previews; OK keeps it)
  dlg.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.matches("[data-ls-master]")) s.on = el.checked;
    else if (el.matches("[data-ls-on]")) {
      const p = PAGES.find((x) => x.id === el.dataset["lsOn"]);
      if (!p?.fx) return;
      s[p.fx].on = el.checked;
    } else if (el.matches("[data-ls-page]")) {
      const p = PAGES.find((x) => x.id === el.dataset["lsPage"]);
      if (!p?.fx) return;
      page = p.fx;
      ctx.keepPage(p.id);
      rows.build();
      return;
    } else return;
    show();
  });
  // commands: painting.layerStyle (OK); Cancel puts back the style before
  dlg.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-ls-cancel]")) finish(false);
    else if (t.closest("[data-ls-ok]")) finish(true);
  });
  // typing: (Escape is Cancel, Enter is OK)
  dlg.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      finish(false);
    } else if (e.key === "Enter" && !(e.target as HTMLElement).matches("button, select")) {
      e.stopPropagation();
      finish(true);
    }
  });
  // (closed any other way: as Cancel)
  dlg.addEventListener("close", () => finish(false));
  q<HTMLElement>("[data-ls-ok]").focus();
}
