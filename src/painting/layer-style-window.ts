/**
 * The Layer Styles window, as the original's: Enable Effects, the list of effects (each with its tick, the page shown picked), the picked
 * effect's settings, its saved styles (New Style, Import Style, Export Style), and OK and Cancel. The painting shows the style as it changes; OK keeps it as one undo step, Cancel puts back the one before.
 */
import { LAYER_BLEND_OPTS } from "./composite-ops";
import { cleanStyle, defaultStyle, FILL_TYPES, GRADIENT_STYLES, STROKE_POSITIONS, type FxKey, type LayerStyle } from "./layer-style";
import type { PaintingAction } from "./actions";
import type { NamedStyle } from "./asl";
import { resourceRowHtml } from "./filter-window";
import type { PaintSection, PaintSetting, SettingRowsOptions } from "./tool-options";

export interface LayerStyleWindowCtx {
  dialog(o: { className: string; testid: string; titleId: string; html: string; /** Left open beside the work (painting goes on under it); else it holds the rest until it is closed. */ free?: true }): HTMLDialogElement;
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  run(a: PaintingAction, o?: Record<string, unknown>): void;
  /** The layer drawn with this style while the window is open (undefined: as it was). */
  preview(layer: string, style: LayerStyle | undefined): void;
  /** The page shown last time (kept for next time). */
  page(): string;
  keepPage(id: string): void;
  /** A gradient or a pattern chosen from its list (null: none chosen), and the name shown for one. */
  pick(kind: "gradient" | "pattern", anchor: HTMLElement): Promise<string | null>;
  nameOf(kind: "gradient" | "pattern", id: string): string;
  /** The saved styles, by the layer style library of the resource folder each is in. */
  libraries(): Promise<Array<{ file: string; styles: NamedStyle[] }>>;
  /** Told when the libraries may have changed (a style saved or a library brought in); gives back what stops it. */
  watch(fn: () => void): () => void;
}

/** The original's list, in its order. Contour and Texture are parts of Bevel and Emboss, ticked by their own key. */
type PageId = FxKey | "contour" | "texture" | "styles";
const PAGES: ReadonlyArray<{ id: PageId; name: string; fx?: FxKey; under?: true; tick?: "contourOn" | "textureOn" }> = [
  { id: "styles", name: "Styles" },
  { id: "dropShadow", name: "Drop Shadow", fx: "dropShadow" },
  { id: "innerShadow", name: "Inner Shadow", fx: "innerShadow" },
  { id: "outerGlow", name: "Outer Glow", fx: "outerGlow" },
  { id: "innerGlow", name: "Inner Glow", fx: "innerGlow" },
  { id: "bevel", name: "Bevel and Emboss", fx: "bevel" },
  { id: "contour", name: "Contour", fx: "bevel", under: true, tick: "contourOn" },
  { id: "texture", name: "Texture", fx: "bevel", under: true, tick: "textureOn" },
  { id: "satin", name: "Satin", fx: "satin" },
  { id: "colorOverlay", name: "Colour Overlay", fx: "colorOverlay" },
  { id: "gradientOverlay", name: "Gradient Overlay", fx: "gradientOverlay" },
  { id: "patternOverlay", name: "Pattern Overlay", fx: "patternOverlay" },
  { id: "stroke", name: "Stroke", fx: "stroke" },
];
const esc = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const BLEND_OPTS = LAYER_BLEND_OPTS;
const cap = (t: string): string => t[0]!.toUpperCase() + t.slice(1);
const STYLE_OPTS = GRADIENT_STYLES.map((v) => [v, cap(v)] as const);

const range = (k: string, label: string, min: number, max: number, def: number): PaintSetting => ({ k, t: "range", label, min, max, step: 1, def, usual: [min, max] });
/** The rows of what fills an overlay or a stroke (its gradient or pattern itself is the button over the rows). */
function fillRows(fill: string, o: LayerStyle["gradientOverlay"]): PaintSetting[] {
  if (fill === "gradient")
    return [
      { k: "reverse", t: "toggle", label: "Reverse", def: o.reverse },
      { k: "style", t: "choice", label: "Style", opts: STYLE_OPTS, def: o.style, dropdown: true },
      { k: "align", t: "toggle", label: "Align with Layer", def: o.align },
      range("angle", "Angle", -179, 180, o.angle),
      { ...range("scale", "Scale", 0, 100, o.scale), tip: "Set size of gradation" },
    ];
  if (fill === "pattern") return [range("scale", "Scale", 0, 100, o.scale), { k: "align", t: "toggle", label: "Link with Layer", def: o.align }];
  return [{ k: "colour", t: "colour", label: "Colour", def: o.colour }];
}
/** A page's rows, as the original's page shows them (its group boxes and labels); `now` is the effect as it is set. */
function pageSections(page: PageId, d: LayerStyle, now: LayerStyle): PaintSection[] {
  const b = d.bevel;
  if (page === "contour") return [{ title: "Elements", items: [{ k: "contourAntiAliased", t: "toggle", label: "Anti-aliased", tip: "Smooth the contour", def: b.contourAntiAliased }, range("contourRange", "Range", 1, 100, b.contourRange)] }];
  if (page === "texture") return [{ title: "Elements", items: [range("textureScale", "Scale", 0, 100, b.textureScale), range("textureDepth", "Depth", -1000, 1000, b.textureDepth), { k: "textureInvert", t: "toggle", label: "Invert", def: b.textureInvert }, { k: "textureAlign", t: "toggle", label: "Link with Layer", def: b.textureAlign }] }];
  if (page === "bevel")
    return [
      { title: "Structure", items: [{ k: "style", t: "choice", label: "Style", opts: [["outer", "Outer Bevel"], ["inner", "Inner Bevel"], ["emboss", "Emboss"], ["pillow", "Pillow Emboss"]], def: b.style, dropdown: true }, range("depth", "Depth", 0, 100, b.depth), { k: "direction", t: "choice", label: "Direction", opts: [["up", "Up"], ["down", "Down"]], def: b.direction, dropdown: true }, range("size", "Size", 0, 250, b.size), range("soften", "Soften", 0, 18, b.soften)] },
      {
        title: "Shading",
        items: [
          range("angle", "Angle", -179, 180, b.angle), { k: "globalLight", t: "toggle", label: "Use global light", def: b.globalLight }, range("altitude", "Altitude", 0, 90, b.altitude), { k: "glossAntiAliased", t: "toggle", label: "Anti-aliased", tip: "Smooth the gloss contour", def: b.glossAntiAliased },
          { k: "highlightBlend", t: "choice", label: "Highlight Mode", opts: BLEND_OPTS, def: b.highlightBlend, dropdown: true }, { k: "highlightColour", t: "colour", label: "Highlight Colour", def: b.highlightColour }, range("highlightOpacity", "Highlight Opacity", 0, 100, b.highlightOpacity),
          { k: "shadowBlend", t: "choice", label: "Shadow Mode", opts: BLEND_OPTS, def: b.shadowBlend, dropdown: true }, { k: "shadowColour", t: "colour", label: "Shadow Colour", def: b.shadowColour }, range("shadowOpacity", "Shadow Opacity", 0, 100, b.shadowOpacity),
        ],
      },
    ];
  if (page === "styles") return [];
  const fx: FxKey = page;
  if (fx === "satin") {
    const o = d.satin;
    return [{ title: "Structure", items: [{ k: "blend", t: "choice", label: "Blend Mode", opts: BLEND_OPTS, def: o.blend, dropdown: true }, { k: "colour", t: "colour", label: "Colour", def: o.colour }, range("opacity", "Opacity", 0, 100, o.opacity), range("angle", "Angle", -179, 180, o.angle), range("distance", "Distance", 0, 250, o.distance), range("size", "Size", 0, 250, o.size), { k: "antiAliased", t: "toggle", label: "Anti-aliased", tip: "Smooth the contour", def: o.antiAliased }, { k: "invert", t: "toggle", label: "Invert", def: o.invert }] }];
  }
  if (fx === "gradientOverlay" || fx === "patternOverlay") {
    const o = d[fx], kind = fx === "gradientOverlay" ? "gradient" : "pattern";
    return [{ title: kind === "gradient" ? "Gradient" : "Pattern Overlay", items: [{ k: "blend", t: "choice", label: "Blend Mode", opts: BLEND_OPTS, def: o.blend, dropdown: true }, range("opacity", "Opacity", 0, 100, o.opacity), ...fillRows(kind, o), ...(kind === "gradient" ? [{ k: "dither", t: "toggle" as const, label: "Dither", def: o.dither }] : [])] }];
  }
  if (fx === "stroke") {
    const o = d.stroke;
    return [
      { title: "Structure", items: [range("size", "Size", 0, 250, o.size), { k: "position", t: "choice", label: "Position", opts: STROKE_POSITIONS.map((v) => [v, cap(v)] as const), def: o.position, dropdown: true }, { k: "blend", t: "choice", label: "Blend Mode", opts: BLEND_OPTS, def: o.blend, dropdown: true }, range("opacity", "Opacity", 0, 100, o.opacity)] },
      { title: "Fill", items: [{ k: "fill", t: "choice", label: "Fill Type", opts: FILL_TYPES.map((v) => [v, cap(v)] as const), def: o.fill, dropdown: true }, ...fillRows(now.stroke.fill, o)] },
    ];
  }
  if (fx === "colorOverlay") {
    const o = d.colorOverlay;
    return [{ title: "Colour", items: [{ k: "blend", t: "choice", label: "Blend Mode", opts: BLEND_OPTS, def: o.blend, dropdown: true }, { k: "colour", t: "colour", label: "Colour", def: o.colour }, range("opacity", "Opacity", 0, 100, o.opacity)] }];
  }
  const f = d[fx];
  const blend: PaintSetting = { k: "blend", t: "choice", label: "Blend Mode", opts: BLEND_OPTS, def: f.blend, dropdown: true };
  const colour: PaintSetting = { k: "colour", t: "colour", label: "Colour", def: f.colour };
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
        ...(fx === "innerGlow" ? [{ k: "source", t: "choice" as const, label: "Source", opts: [["center", "Centre"], ["edge", "Edge"]] as const, def: f.source, dropdown: true as const }] : []),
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
  let page: PageId = kept?.id ?? "dropShadow";
  const fxOf = (id: PageId): FxKey => PAGES.find((x) => x.id === id)?.fx ?? "dropShadow";
  /** The Styles page: the library shown, and its styles as last read. */
  let lib = "", libs: Array<{ file: string; styles: NamedStyle[] }> = [];
  let done = false;
  const dlg = ctx.dialog({
    className: "confirm list-dialog pt-filter-dlg pt-style-dlg",
    testid: "painting-layer-style",
    titleId: "pt-style-title",
    html: `<h2 id="pt-style-title">Layer Styles</h2>
      <label class="pg-check pt-style-master"><input type="checkbox" data-ls-master> <span>Enable Effects</span></label>
      <div class="pt-filter-body"><div class="choice-list pt-filter-list" data-ls-list></div><div class="pt-filter-fields"><div data-ls-res></div><div data-ls-fields></div></div></div>
      <div class="confirm-actions">
        <div class="confirm-start"><button type="button" data-ls-run="layerStyleNew" title="Keep this style among the saved styles">New Style…</button><button type="button" data-ls-run="layerStylesImport" title="Bring in a layer style library (.asl)">Import Style…</button><button type="button" data-ls-run="layerStyleExport" title="Save this style as a library file">Export Style…</button></div>
        <button type="button" data-ls-cancel>Cancel</button>
        <button type="button" class="is-primary" data-ls-ok>OK</button>
      </div>`,
  });
  const q = <T extends HTMLElement>(sel: string): T => dlg.querySelector<T>(sel)!;
  const fx = (): LayerStyle[FxKey] => s[fxOf(page)];
  const defaults = defaultStyle();
  /** The gradient or pattern the page's effect fills with, as a button that opens its list (none for the others). */
  const resKind = (): "gradient" | "pattern" | null => {
    if (page === "styles") return null;
    const f = fx() as unknown as Record<string, unknown>;
    return page === "gradientOverlay" || (page === "stroke" && f["fill"] === "gradient") ? "gradient" : page === "patternOverlay" || page === "texture" || (page === "stroke" && f["fill"] === "pattern") ? "pattern" : null;
  };
  /** The key the page keeps its gradient or pattern under. */
  const resKey = (kind: "gradient" | "pattern"): string => (page === "texture" ? "texturePattern" : kind);
  const drawRes = (): void => {
    const kind = resKind(), f = fx() as unknown as Record<string, string>, id = kind ? f[resKey(kind)]! : "";
    q("[data-ls-res]").innerHTML = kind ? resourceRowHtml(kind === "gradient" ? "Gradient" : "Pattern", kind, kind, ctx.nameOf(kind, id) || id) : "";
  };
  /** The Styles page: a library chosen from a list, then its styles; one picked is the style the window edits. */
  const drawStyles = (): void => {
    const shown = libs.find((l) => l.file === lib) ?? libs[0];
    q("[data-ls-res]").innerHTML = shown
      ? `<div class="adj-row pg-line has-select"><label class="adj-label" for="pt-style-lib">Library</label><select id="pt-style-lib" data-ls-lib>${libs.map((l) => `<option value="${esc(l.file)}"${l === shown ? " selected" : ""}>${esc(l.file.replace(/\.asl$/i, ""))}</option>`).join("")}</select></div>
        <ul class="choice-tree" role="tree" aria-label="Saved styles">${shown.styles.map((x, i) => `<li class="tree-row choice-row pt-style-row" role="treeitem"><label class="choice-name"><input type="radio" name="pt-style-saved" data-ls-saved="${i}"><span>${esc(x.name)}</span></label></li>`).join("") || `<li class="pt-empty">This library has no styles.</li>`}</ul>`
      : `<p class="pt-empty">No saved styles yet: New Style keeps this one, Import Style brings in a library (.asl).</p>`;
  };
  const readStyles = (): void => {
    void ctx.libraries().then((l) => {
      libs = l;
      if (!done && page === "styles") drawStyles();
    });
  };
  const build = (): void => {
    if (page === "styles") {
      drawStyles();
      readStyles();
    } else drawRes();
    rows.build();
  };
  const rows = ctx.rows(q("[data-ls-fields]"), {
    sections: () => pageSections(page, defaults, s),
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
      if (k === "fill") build();
      show();
    },
    reset: (keys) => {
      const f = fx() as unknown as Record<string, unknown>, d = defaults[fxOf(page)] as unknown as Record<string, unknown>;
      for (const r of keys) {
        if (r.k === "angle" && f["globalLight"]) s.globalAngle = defaults.globalAngle;
        else f[r.k] = d[r.k];
      }
      show();
    },
  });
  const list = (): string =>
    `<ul class="choice-tree" role="tree" aria-label="Effects">${PAGES.map((x) => {
      const on = x.fx ? (s[x.fx] as unknown as Record<string, boolean>)[x.tick ?? "on"] : false, tick = x.id === "styles" ? "" : `<input type="checkbox" data-ls-on="${x.id}" aria-label="Use ${esc(x.name)}"${on ? " checked" : ""}>`;
      return `<li class="tree-row choice-row pt-style-row" role="treeitem" style="--depth:${x.under ? 1 : 0}">${tick}<label class="choice-name"><input type="radio" name="pt-style-page" data-ls-page="${x.id}"${x.id === page ? " checked" : ""}><span>${esc(x.name)}</span></label></li>`;
    }).join("")}</ul>`;
  const render = (): void => {
    q<HTMLInputElement>("[data-ls-master]").checked = s.on;
    q("[data-ls-list]").innerHTML = list();
    build();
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
  const unwatch = ctx.watch(() => page === "styles" && readStyles());
  const finish = (keep: boolean): void => {
    if (done) return;
    done = true;
    unwatch();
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
      (s[p.fx] as unknown as Record<string, boolean>)[p.tick ?? "on"] = el.checked;
    } else if (el.matches("[data-ls-lib]")) {
      lib = el.value;
      drawStyles();
      return;
    } else if (el.matches("[data-ls-saved]")) {
      // (as the original's: a saved style picked is the style shown and edited; OK puts it on the layer)
      const got = (libs.find((l) => l.file === lib) ?? libs[0])?.styles[Number(el.dataset["lsSaved"])];
      if (!got) return;
      Object.assign(s, structuredClone(got.style));
      q<HTMLInputElement>("[data-ls-master]").checked = s.on;
      q("[data-ls-list]").innerHTML = list();
    } else if (el.matches("[data-ls-page]")) {
      const p = PAGES.find((x) => x.id === el.dataset["lsPage"]);
      if (!p) return;
      page = p.id;
      ctx.keepPage(p.id);
      build();
      return;
    } else return;
    show();
  });
  // commands: painting.layerStyle (OK), painting.layerStyleNew, painting.layerStylesImport, painting.layerStyleExport; Cancel puts back the style before
  dlg.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const run = t.closest<HTMLElement>("[data-ls-run]");
    if (run) {
      const a = run.dataset["lsRun"] as PaintingAction;
      ctx.run(a, a === "layerStylesImport" ? {} : { style: cleanStyle(s) });
      return;
    }
    const res = t.closest<HTMLElement>("[data-f-res]");
    if (res) {
      const kind = res.dataset["fKind"] as "gradient" | "pattern", at = page;
      void ctx.pick(kind, res).then((id) => {
        if (!id || done || page !== at) return;
        (fx() as unknown as Record<string, string>)[resKey(kind)] = id;
        drawRes();
        show();
      });
    } else if (t.closest("[data-ls-cancel]")) finish(false);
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
