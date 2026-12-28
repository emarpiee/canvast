import { type PaintingAction } from "./actions";
import { LAYER_BLEND_OPTS } from "./composite-ops";
import { layerBlendName, maskHasPixels, type LayerMeta, type Painting, type MaskKind } from "./engine";
import { FILTERS, FILTER_IDS, GENERATOR_DEFS, GENERATOR_IDS, defaultValues } from "./filters";
import { mountFilterFields, type FilterFieldsCtx } from "./filter-window";
import { MASK_NAMES } from "./ops";
import type { PaintSetting, SettingRowsOptions } from "./tool-options";

/**
 * The Layers panel: the blend mode and opacity of the active layer at the top, a filter (by name and colour label), the tree of layers
 * (each layer's masks under it), and the bar under it (Add with its menu of kinds and masks, Duplicate, Up, Down, Properties with the
 * menu of what can be done to the layer, Delete, and the panel's own settings). A right-click on a layer opens that menu too; a
 * double-click on its name renames it, elsewhere on it opens its properties (F3).
 *
 * Several layers can be picked (Ctrl+click adds one, Shift+click a run of them); what acts on layers acts on all of them. Layers are
 * dragged to another place in the tree, into a group in its middle. Everything it changes goes through the painting's actions.
 */

/** A menu row as the host draws it: its words, icon and the action it runs (with options), or a group of rows beside it. */
/** The original's names of an RGBA layer's channels, in its order (Layer Properties › Active Channels). */
const CHANNEL_NAMES = ["Red", "Green", "Blue", "Alpha"] as const;
export interface PaintMenuRow {
  name: string;
  icon: string;
  hint: string;
  does?: readonly [PaintingAction, Record<string, unknown>?];
  sub?: readonly PaintMenuRow[];
  sep?: boolean;
  /** A title over the rows after it: not a choice. */
  heading?: boolean;
  checked?: boolean;
  /** Why it cannot be chosen now (shown, and it is off). */
  off?: string;
  /** A slider in the row: moved, it runs its action with `option` set to the value (the menu stays open). */
  range?: { min: number; max: number; step?: number; value: number; default?: number; option: string };
}

/** How the Layers panel shows its rows: its settings menu (the cog at the end of its buttons). */
export interface LayersLook {
  /** The layers' pictures, px. */
  thumb: number;
  /** How far a group's layers are indented, % of a row's picture and its margins. */
  indent: number;
  /** A layer's opacity and blending mode beside its name: none, when changed (simple: only what changed), or always (detailed). */
  info: "none" | "simple" | "balanced" | "detailed";
  /** That text's opacity, %. */
  infoOpacity: number;
  /** That text on the name's line (else under it). */
  inline: boolean;
  /** A box on each row that picks it with the others. */
  checkboxes: boolean;
  /** The picked layer's checkpoints shown under the layers, the panel split in two. */
  checkpoints: boolean;
}
export const INFO_STYLES = ["none", "simple", "balanced", "detailed"] as const;
/** Two clicks on one layer within this many milliseconds are a double-click (the usual system default). */
const DOUBLE_MS = 500;
export const DEFAULT_LOOK: LayersLook = { thumb: 20, indent: 50, info: "none", infoOpacity: 55, inline: false, checkboxes: true, checkpoints: false };
/** A look read back from what was kept, each value in its range. */
export function cleanLook(o: Partial<Record<keyof LayersLook, unknown>> | undefined): LayersLook {
  const n = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
  return {
    thumb: n(o?.thumb, 20, 80, DEFAULT_LOOK.thumb),
    indent: n(o?.indent, 20, 100, DEFAULT_LOOK.indent),
    info: (INFO_STYLES as readonly unknown[]).includes(o?.info) ? (o!.info as LayersLook["info"]) : DEFAULT_LOOK.info,
    infoOpacity: n(o?.infoOpacity, 55, 100, DEFAULT_LOOK.infoOpacity),
    inline: typeof o?.inline === "boolean" ? o.inline : DEFAULT_LOOK.inline,
    checkboxes: typeof o?.checkboxes === "boolean" ? o.checkboxes : DEFAULT_LOOK.checkboxes,
    checkpoints: typeof o?.checkpoints === "boolean" ? o.checkpoints : DEFAULT_LOOK.checkpoints,
  };
}

export interface LayersCtx {
  el: HTMLElement;
  /** Its action bar, fixed under the list: the buttons of the original's bottom row. */
  bar: HTMLElement;
  /** Its buttons in its title bar: the list's filter and the panel's settings. */
  tools: HTMLElement;
  /** Where its windows (the properties) open. */
  root: HTMLElement;
  painting(): Painting | null;
  /** Settings › Painting › Show root layer, as the original's: the painting's own group shown over its layers. */
  rootShown(): boolean;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  icon(name: string): string;
  /** `again`: the menu stays open after a pick, its rows read anew (a settings menu). */
  menu(anchor: HTMLElement, title: string, rows: readonly PaintMenuRow[], again?: () => readonly PaintMenuRow[]): void;
  chooseColour(anchor: HTMLElement, name: string, value: string, pick: (hex: string) => void): void;
  pickPicture(anchor: HTMLElement): Promise<{ hash: string; name: string } | null>;
  /** A layer's small picture (its pixels, or what it shows), drawn into `slot`. */
  thumb(slot: HTMLElement, id: string, size: number): void;
  /** A layer's picture of its own, up to `size` px a side (the tip's: never the row's). */
  shot(id: string, size: number): HTMLCanvasElement | null;
  isolated(): boolean;
  /** The app's own rows of settings (the blending mode and the opacity). */
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  /** The app's own dialog (a layer's properties). */
  dialog(o: { className: string; testid: string; titleId: string; html: string; /** Left open beside the work (painting goes on under it); else it holds the rest until it is closed. */ free?: true }): HTMLDialogElement;
  /** What a filter layer's or filter mask's settings need (as the filter window's). */
  filterFields: FilterFieldsCtx;
  /** The Patterns panel's pattern (a new Pattern generator's). */
  pattern(): string;
  /** Whether a layer style was copied (Paste Layer Style is listed then, as the original's). */
  styleCopied(): boolean;
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** The colour labels' colours, 1 to 8. */
export const LABEL_COLOURS = ["", "#7aa6d6", "#8fc77a", "#e6cf5c", "#e6a35c", "#a37a5c", "#e67a7a", "#b48ad6", "#9a9a9a"] as const;
const KIND_ICON: Record<LayerMeta["kind"], string> = { paint: "penBrush", group: "group", fill: "paintSolid", filter: "slidersHorizontal", clone: "copy", file: "fileImage", vector: "shapes", mask: "squareStack" };
const MASK_ICON: Record<MaskKind, string> = { transparency: "droplets", filter: "slidersHorizontal", overlay: "paintSolid", transform: "scaling", selection: "boxSelect", colorize: "colorize" };

export interface LayersPanel {
  draw(): void;
  thumbs(): void;
  /** Fill a row's tip with the layer's name, its picture and its switches, as the original's (false: no such layer). */
  tip(id: string, box: HTMLElement): boolean;
  /** The layers picked (the active one among them), top first. */
  picked(): string[];
  pick(ids: readonly string[]): void;
  /** Open a layer's properties; `made`: it was just made, so Cancel takes it away again. */
  properties(id: string, made?: boolean): void;
  /** The rows of the menu of what can be done to the layer (right-click, the Properties button's menu). */
  opRows(): PaintMenuRow[];
  addRows(): PaintMenuRow[];
  /** How the rows show (the panel's settings menu). */
  setLook(look: LayersLook): void;
  /** Whether a group is open in the list (its layers shown). */
  isOpen(id: string): boolean;
  /** A group folded or unfolded in the list (a composition applied). */
  setOpen(id: string, on: boolean): void;
}

export function createLayersPanel(c: LayersCtx): LayersPanel {
  const I = c.icon;
  /** The groups folded (as the original's, a group stays as it was left: open until folded). */
  const shut = new Set<string>();
  const picked = new Set<string>();
  let anchor = "";
  let renaming: string | null = null;
  let find = "";
  let labels = new Set<number>();
  let showFilter = false;
  let look: LayersLook = { ...DEFAULT_LOOK };
  /** A layer's opacity and blending mode as the text beside its name ("" for none), as the settings ask. */
  const infoText = (n: LayerMeta): string => {
    if (look.info === "none" || n.kind === "mask") return "";
    const pct = Math.round(n.opacity * 100), plain = n.blend === "normal", blend = layerBlendName(n.blend);
    if (look.info !== "detailed" && pct === 100 && plain) return "";
    if (look.info === "simple") {
      if (pct === 100) return blend;
      if (plain) return `${pct}%`;
    }
    return `${pct}% ${blend}`;
  };
  // (over the list: the blending mode, then the opacity, on the app's own rows, each on one line; the filter and the panel's settings are
  // in its title bar; the rows stay while the list is drawn again, so a slider being dragged keeps its place)
  // (top to bottom, as asked: the find row (colour labels, then the name to find), the layer's blending and opacity, then the layers)
  const findEl = document.createElement("div"), propsEl = document.createElement("div"), restEl = document.createElement("div");
  propsEl.className = "pt-layer-props";
  restEl.className = "pt-layer-rest";
  let propRows: { build(): void; sync(): void } | null = null, rowsKey = "";
  const ROWS: readonly PaintSetting[] = [
    { k: "blend", t: "choice", label: "Blending Mode", opts: LAYER_BLEND_OPTS, def: "normal", dropdown: true },
    { k: "opacity", t: "range", label: "Opacity", min: 0, max: 100, step: 1, def: 100, usual: [0, 100] },
  ];
  /** A group's indent, px: the share the settings give of a row's picture and its margins (8 px at least). */
  const indentPx = (): number => Math.max(8, Math.round((look.indent * (look.thumb + 8)) / 100));

  /** The rows as they show, top first (a folded group's layers left out), each with its depth. */
  /** The global selection's row, at the top as the original shows it (Show Global Selection Mask): picked, the brush tools paint on it. */
  function selectionRow(p: Painting): string {
    return `<li class="pt-layer is-mask${p.onSelection ? " is-active" : ""}" data-gsel style="--pt-depth:0" role="treeitem" aria-selected="${p.onSelection}"><span class="pt-layer-text"><span class="pt-layer-name">Selection</span></span><span class="pt-layer-marks"><span class="pt-mark pt-kind-mark" title="Global selection mask">${I("boxSelect")}</span></span></li>`;
  }
  /** The root's row (Show root layer): the group every layer is in, named as the original names it; it is only shown, never picked. */
  const rootRow = (): string =>
    `<li class="pt-layer" data-root-layer style="--pt-depth:0" role="treeitem" aria-selected="false"><span class="pt-layer-text"><span class="pt-layer-name">root</span></span><span class="pt-layer-marks"><span class="pt-mark pt-kind-mark" title="Root layer">${I("group")}</span></span></li>`;
  function rows(p: Painting): Array<{ n: LayerMeta; depth: number; owner?: LayerMeta }> {
    const out: Array<{ n: LayerMeta; depth: number; owner?: LayerMeta }> = [];
    const match = (n: LayerMeta): boolean => (!find || n.name.toLowerCase().includes(find.toLowerCase())) && (!labels.size || labels.has(n.label ?? 0));
    const any = (n: LayerMeta): boolean => match(n) || !!n.children?.some(any);
    const go = (list: readonly LayerMeta[], depth: number): void => {
      for (const n of [...list].reverse()) {
        if (!any(n)) continue;
        out.push({ n, depth });
        const unfolded = n.kind !== "group" || !shut.has(n.id) || !!find || labels.size > 0;
        if (n.masks) for (const m of [...n.masks].reverse()) out.push({ n: m, depth: depth + 1, owner: n });
        if (n.children && unfolded) go(n.children, depth + 1);
      }
    };
    go(p.nodes, c.rootShown() ? 1 : 0);
    return out;
  }

  /**
   * The markup a part was last given: given the same again, it is left as it is (its rows, their pictures and what is focused in them).
   * Drawn again after every stroke, the rows of a painting of many layers made the browser lay out the whole panel again each time, a
   * quarter of a second on a big file.
   */
  const given = new WeakMap<Element, string>();
  const put = (e: Element, html: string): void => {
    if (given.get(e) === html) return;
    given.set(e, html);
    e.innerHTML = html;
  };
  function draw(): void {
    const el = c.el, p = c.painting();
    if (!p) {
      el.replaceChildren();
      put(c.bar, "");
      c.bar.hidden = true;
      return;
    }
    for (const id of [...picked]) if (!p.find(id)) picked.delete(id);
    if (!picked.has(p.active)) {
      picked.clear();
      picked.add(p.active);
    }
    const act = p.find(p.active)?.node;
    const shownRows = rows(p), anyGroup = shownRows.some((r) => r.n.kind === "group");
    const row = ({ n, depth, owner }: { n: LayerMeta; depth: number; owner?: LayerMeta }): string => {
      const isGroup = n.kind === "group", isMask = n.kind === "mask";
      const folded = isGroup && shut.has(n.id) && !find && !labels.size;
      const kindIcon = isMask ? MASK_ICON[n.mask ?? "transparency"] : KIND_ICON[n.kind];
      const pic = n.kind === "paint" || (isMask && maskHasPixels(n.mask) && !!n.tiles) || n.kind === "fill" || n.kind === "clone" || n.kind === "file" || n.kind === "vector" || n.kind === "group";
      const label = n.label ? `;--pt-label:${LABEL_COLOURS[n.label]}` : "";
      const info = infoText(n);
      return `<li class="pt-layer${n.id === p.active && !p.onSelection ? " is-active" : ""}${picked.has(n.id) ? " is-picked" : ""}${n.visible ? "" : " is-hidden"}${isMask ? " is-mask" : ""}${n.label ? " has-label" : ""}" data-layer="${n.id}" title="${esc(n.name)}"${owner ? ` data-owner="${owner.id}"` : ""} style="--pt-depth:${depth}${label}" role="treeitem" aria-selected="${picked.has(n.id)}"${isGroup ? ` aria-expanded="${!folded}"` : ""}>
        ${look.checkboxes ? `<button type="button" class="pt-btn pt-tick" data-tick role="checkbox" aria-checked="${picked.has(n.id)}" aria-label="Pick ${esc(n.name)} with the others" title="Pick it with the others">${I(picked.has(n.id) ? "squareCheckBig" : "squareIcon")}</button>` : ""}
        <button type="button" class="pt-btn pt-eye" data-vis aria-pressed="${n.visible}" aria-label="${n.visible ? "Hide" : "Show"} ${esc(n.name)}" title="${n.visible ? "Hide" : "Show"}">${I(n.visible ? "eye" : "eyeOff")}</button><span class="pt-indent" aria-hidden="true"></span>
        ${!isGroup && anyGroup ? `<span class="pt-btn pt-fold pt-fold-gap" aria-hidden="true"></span>` : ""}${isGroup ? `<button type="button" class="pt-btn pt-fold" data-fold aria-label="${folded ? "Open" : "Fold"} ${esc(n.name)}" title="${folded ? "Open" : "Fold"}">${I(folded ? "chevronRight" : "chevronDown")}</button>` : ""}${pic ? `<span class="pt-thumb" data-thumb="${n.id}" title="Ctrl+click: select opaque (Shift adds, Alt takes away)"></span>` : `<span class="pt-kind" aria-hidden="true">${I(kindIcon)}</span>`}
        <span class="pt-layer-text">${renaming === n.id ? `<input class="pt-rename" data-rename value="${esc(n.name)}" maxlength="120" aria-label="Layer name">` : `<span class="pt-layer-name" data-name-of="${n.id}">${esc(n.name)}</span>`}${info ? `<span class="pt-layer-info">${esc(info)}</span>` : ""}</span>
        <span class="pt-layer-marks">${!isGroup && n.kind !== "paint" ? `<span class="pt-mark pt-kind-mark" title="${esc(kindTitle(n))}">${I(kindIcon)}</span>` : ""}</span>
        ${`<button type="button" class="pt-btn" data-lock aria-pressed="${n.locked}" aria-label="${n.locked ? "Unlock" : "Lock"} ${esc(n.name)}" title="${n.locked ? "Unlock" : "Lock"}">${I(n.locked ? "lockKeyhole" : "lockKeyholeOpen")}</button>`}
        ${isGroup ? `<button type="button" class="pt-btn" data-pass aria-pressed="${!!n.passThrough}" aria-label="Pass through ${esc(n.name)}" title="Pass through: its layers blend with what is under the group">${I("layers2")}</button>` : isMask ? "" : `<button type="button" class="pt-btn" data-inherit aria-pressed="${!!n.inherit}" aria-label="Inherit alpha of ${esc(n.name)}" title="Inherit alpha: shown only where the layers under it have paint">${I("layers")}</button>`}
        ${n.kind === "paint" ? `<button type="button" class="pt-btn" data-alpha aria-pressed="${n.alphaLock}" aria-label="Lock alpha of ${esc(n.name)}" title="Alpha lock: paint only where it has paint">${I("droplet")}</button>` : ""}
      </li>`;
    };
    if (el.firstElementChild !== findEl) el.replaceChildren(findEl, propsEl, restEl);
    const filtering = showFilter || !!find || labels.size > 0, key = `${act?.kind === "mask"}|${filtering}`;
    if (!propRows || key !== rowsKey) {
      rowsKey = key;
      propRows = c.rows(propsEl, {
        sections: () => [{ title: "", items: ROWS }],
        get: (k) => {
          const a = c.painting()?.find(c.painting()!.active)?.node;
          return k === "blend" ? (a?.blend ?? "normal") : Math.round((a?.opacity ?? 1) * 100);
        },
        set: (k, v) => {
          const q = c.painting();
          if (q) c.run("layerSet", k === "blend" ? { layer: q.active, blend: v } : { layer: q.active, opacity: Number(v) / 100 });
        },
        reset: (keys) => {
          const q = c.painting();
          if (q) for (const s0 of keys) c.run("layerSet", s0.k === "blend" ? { layer: q.active, blend: "normal" } : { layer: q.active, opacity: 1 });
        },
        // (a mask has no blending mode of its own: its list is off, as the original's)
        bound: (r, s0) => {
          if (s0.k === "blend" && act?.kind === "mask") r.querySelector("select")!.disabled = true;
        },
        noHeads: true,
      });
      propRows.build();
    } else propRows.sync();
    findEl.hidden = !(showFilter || find || labels.size);
    findEl.className = "pt-layer-find";
    put(findEl, findEl.hidden ? "" : `<span class="pt-labels" role="group" aria-label="Colour labels">${LABEL_COLOURS.map((col, i) => (i ? `<button type="button" class="pt-label-chip" data-label-chip="${i}" aria-pressed="${labels.has(i)}" aria-label="Colour label ${i}" style="--pt-label:${col}"></button>` : "")).join("")}</span><input type="search" data-layer-find placeholder="Find layers" aria-label="Find layers by name" value="${esc(find)}">`);
    put(restEl, `
      <ul class="pt-layers${look.inline ? " is-inline" : ""}" style="--pt-thumb:${look.thumb}px;--pt-indent:${indentPx()}px;--pt-info:${look.infoOpacity / 100}" role="tree" aria-label="Layers, the top one first" aria-multiselectable="true">${p.showGlobalSelection ? selectionRow(p) : ""}${c.rootShown() ? rootRow() : ""}${shownRows.map(row).join("")}</ul>`);
    // (the action bar, as the original's bottom row: Add with its menu, Duplicate, Move down, Move up, Properties with its menu, and Delete at the far end)
    c.bar.hidden = false;
    put(c.bar, `<button type="button" class="pt-btn" data-run="layerNew" aria-label="Add new layer or mask" title="Add new layer or mask (Insert)">${I("squarePlus")}</button><button type="button" class="pt-btn pt-arrow" data-arrow-only data-add-menu aria-label="Add a layer or mask of a kind" title="Add a layer or mask of a kind">${I("chevronDown")}</button>
      <button type="button" class="pt-btn" data-run="layerDuplicate" aria-label="Duplicate layer or mask" title="Duplicate layer or mask (Ctrl+J)">${I("copyPlus")}</button>
      <button type="button" class="pt-btn" data-run="layerDown" aria-label="Move layer or mask down" title="Move layer or mask down (Ctrl+PgDown)">${I("arrowDown")}</button>
      <button type="button" class="pt-btn" data-run="layerUp" aria-label="Move layer or mask up" title="Move layer or mask up (Ctrl+PgUp)">${I("arrowUp")}</button>
      <button type="button" class="pt-btn" data-run="layerProperties" aria-label="View or change the layer properties" title="View or change the layer properties (F3)">${I("slidersHorizontal")}</button><button type="button" class="pt-btn pt-arrow" data-arrow-only data-op-menu aria-label="What can be done to the layer" title="What can be done to the layer">${I("chevronDown")}</button>
      <button type="button" class="pt-btn pt-push" data-run="layerDelete" aria-label="Delete the layer or mask" title="Delete the layer or mask (Shift+Delete)">${I("trash")}</button>`);
    put(c.tools, `<button type="button" class="layer-btn" data-layer-checkpoints aria-pressed="${look.checkpoints}" aria-label="Checkpoints" title="Show the picked layer's checkpoints under the layers">${I("folderClock")}</button><button type="button" class="layer-btn" data-layer-filter aria-pressed="${filtering}" aria-label="Filter the layers" title="Find layers by name or colour label">${I("funnelX")}</button><button type="button" class="layer-btn" data-config-menu aria-haspopup="menu" aria-label="Panel settings" title="Panel settings: thumbnail size, indent, blending info">${I("settings")}</button>`);
    thumbs();
    el.querySelector<HTMLInputElement>("[data-rename]")?.focus();
    el.querySelector<HTMLInputElement>("[data-rename]")?.select();
  }
  /** The settings menu: the pictures' size and the indent as sliders, how a layer's blending shows, and the boxes that pick. */
  function lookRows(): PaintMenuRow[] {
    const NAMES: Record<LayersLook["info"], [string, string]> = { none: ["Blending info: none", "Nothing beside the names"], simple: ["Simple", "The opacity or the mode that changed"], balanced: ["Balanced", "Both, when either changed"], detailed: ["Detailed", "Both, always"] };
    return [
      { name: "Thumbnail size", icon: "image", hint: "The layers' pictures", does: ["layersView"], range: { min: 20, max: 80, step: 1, value: look.thumb, default: DEFAULT_LOOK.thumb, option: "thumb" } },
      { name: "Tree indentation", icon: "listTree", hint: "How far a group's layers sit in", does: ["layersView"], range: { min: 20, max: 100, step: 5, value: look.indent, default: DEFAULT_LOOK.indent, option: "indent" } },
      ...INFO_STYLES.map((k, i): PaintMenuRow => ({ name: NAMES[k][0], icon: "textStyle", hint: NAMES[k][1], does: ["layersView", { info: k }], checked: look.info === k, ...(i === 0 ? { sep: true } : {}) })),
      { name: "Info opacity", icon: "droplet", hint: "How strong that text shows", does: ["layersView"], range: { min: 55, max: 100, step: 5, value: look.infoOpacity, default: DEFAULT_LOOK.infoOpacity, option: "infoOpacity" }, ...(look.info === "none" ? { off: "no blending info shows" } : {}) },
      { name: "Inline", icon: "wrapText", hint: "That text beside the name, not under it", does: ["layersView", { inline: !look.inline }], checked: look.inline, ...(look.info === "none" ? { off: "no blending info shows" } : {}) },
      { name: "Checkbox for selecting layers", icon: "squareCheckBig", hint: "A box on each row that picks it", does: ["layersView", { checkboxes: !look.checkboxes }], checked: look.checkboxes, sep: true },
    ];
  }
  const kindTitle = (n: LayerMeta): string => (n.kind === "mask" ? MASK_NAMES[n.mask ?? "transparency"] : { paint: "Paint layer", group: "Group", fill: "Fill layer", filter: "Filter layer", clone: "Clone layer", vector: "Vector layer", file: "File layer", mask: "Mask" }[n.kind]);

  function thumbs(): void {
    for (const slot of c.el.querySelectorAll<HTMLElement>("[data-thumb]")) c.thumb(slot, slot.dataset["thumb"]!, look.thumb);
  }

  // ---- menus
  /** A new filter layer's or mask's filter: Levels, as the original's filter selector starts. */
  const filt = (id: string): Record<string, unknown> => ({ id, values: defaultValues(id) });
  function addRows(): PaintMenuRow[] {
    const p = c.painting();
    const sel = !!p?.selection;
    return [
      { name: "Paint layer", icon: "squarePlus", hint: "Empty, above the active layer (Insert)", does: ["layerNew"] },
      { name: "Group layer", icon: "group", hint: "An empty group", does: ["layerGroupNew"] },
      { name: "Clone layer", icon: "copy", hint: "Shows the active layer, as it changes", does: ["layerKind", { kind: "clone", source: p?.active }] },
      { name: "Vector layer", icon: "shapes", hint: "Shapes, text and comics (Shift+Insert)", does: ["vectorLayerNew"] },
      { name: "Filter layer…", icon: "slidersHorizontal", hint: "A filter of everything under it", does: ["layerKind", { kind: "filter", filter: filt("levels"), props: true }] },
      { name: "Fill layer…", icon: "paintSolid", hint: "One colour everywhere", does: ["layerKind", { kind: "fill", fill: "#808080", props: true }] },
      { name: "File layer…", icon: "fileImage", hint: "A picture of the library, as it is there", does: ["layerKind", { kind: "file", pick: true }] },
      { name: "Transparency mask", icon: "droplets", hint: "Black hides, white shows", does: ["maskNew", { mask: "transparency" }], sep: true },
      { name: "Filter mask…", icon: "slidersHorizontal", hint: "A filter of the layer alone", does: ["maskNew", { mask: "filter", filter: filt("levels"), props: true }] },
      { name: "Colourize mask", icon: "colorize", hint: "Colours flowing from key strokes", does: ["maskNew", { mask: "colorize" }] },
      { name: "Colour overlay mask", icon: "paintSolid", hint: "The layer's paint in one colour", does: ["maskNew", { mask: "overlay", props: true }] },
      { name: "Transform mask", icon: "scaling", hint: "Moved, scaled or turned; pixels kept", does: ["maskNew", { mask: "transform", props: true }] },
      { name: "Local selection", icon: "boxSelect", hint: sel ? "Keeps the selection with the layer" : "Select something first", does: ["maskNew", { mask: "selection" }], ...(sel ? {} : { off: "Select something first" }) },
    ];
  }
  /** The original's Layer › Transform rows (`all`: Transform All Layers), each the Image menu's command on the layers. */
  function transformRows(all: boolean): PaintMenuRow[] {
    const t = { target: all ? "all" : "layers" }, L = all ? "All Layers" : "Layers";
    return [
      { name: `Mirror ${L} Horizontally`, icon: "flipHorizontal", hint: "Left and right swapped", does: ["imageMirror", { axis: "horizontal", ...t }] },
      { name: `Mirror ${L} Vertically`, icon: "flipVertical", hint: "Top and bottom swapped", does: ["imageMirror", { axis: "vertical", ...t }] },
      { name: `Scale ${L} to new Size...`, icon: "imageUpscale", hint: "What they hold, to a size", does: ["imageScale", { ask: true, ...t }] },
      {
        name: "Rotate", icon: "iterationCw", hint: "Round the middle of what they hold",
        sub: [
          { name: `Rotate ${L}...`, icon: "iterationCw", hint: "By an angle", does: ["imageRotate", { ask: true, ...t }] },
          { name: `Rotate ${L} 90° to the Right`, icon: "rotateCwSquare", hint: "", does: ["imageRotate", { angle: 90, ...t }] },
          { name: `Rotate ${L} 90° to the Left`, icon: "rotateCcw", hint: "", does: ["imageRotate", { angle: -90, ...t }] },
          { name: `Rotate ${L} 180°`, icon: "rotate3d", hint: "", does: ["imageRotate", { angle: 180, ...t }] },
        ],
      },
      { name: `Shear ${L}...`, icon: "reshape", hint: "Slanted by angles", does: ["imageShear", { ask: true, ...t }] },
      ...(all ? [] : [{ name: "Offset Layers...", icon: "move", hint: "Moved round: what leaves comes back", does: ["imageOffset", { ask: true, ...t }] } as PaintMenuRow]),
    ];
  }
  function opRows(): PaintMenuRow[] {
    const p = c.painting();
    const n = p?.find(p.active)?.node;
    const isMask = n?.kind === "mask";
    const groupish = n?.kind === "group" || !!n?.masks?.length;
    const modes = (["replace", "add", "subtract", "intersect"] as const).map((m) => ({ name: { replace: "Replace", add: "Add", subtract: "Subtract", intersect: "Intersect" }[m], icon: "wandSparkles", hint: { replace: "The selection is where it has paint", add: "Added to the selection", subtract: "Taken from the selection", intersect: "Where both are" }[m], does: ["selectOpaque", { mode: m }] as const }));
    return [
      { name: "Properties…", icon: "slidersHorizontal", hint: "Its name, settings, opacity and blend (F3)", does: ["layerProperties"] },
      { name: "Edit metadata…", icon: "info", hint: "Its creator, rights, title and more", does: ["layerInfo", { ask: true }] },
      // (as the original's: on a layer, Layer Style; Copy when it has one; Paste when one was copied)
      ...(isMask ? [] : [{ name: "Layer style…", icon: "sparkles", hint: "Shadows, glows and overlays from its shape", does: ["layerStyle", { ask: true }] } as PaintMenuRow]),
      ...(!isMask && n?.style ? [{ name: "Copy layer style", icon: "clipboardCopy", hint: "To paste on another layer", does: ["layerStyleCopy"] } as PaintMenuRow] : []),
      ...(!isMask && c.styleCopied() ? [{ name: "Paste layer style", icon: "clipboardPaste", hint: "The copied style on this layer", does: ["layerStylePaste"] } as PaintMenuRow] : []),
      { name: "Cut layer", icon: "scissors", hint: "To paste elsewhere", does: ["layerClipCut"], sep: true },
      { name: "Copy layer", icon: "clipboardCopy", hint: "To paste", does: ["layerClipCopy"] },
      { name: "Paste layer", icon: "clipboardPaste", hint: "Above the active layer", does: ["layerClipPaste"] },
      { name: "Remove layer", icon: "trash", hint: "With what is in it (Shift+Delete)", does: ["layerDelete"] },
      { name: "Duplicate layer or mask", icon: "copyPlus", hint: "A copy above it (Ctrl+J)", does: ["layerDuplicate"] },
      { name: "Merge with layer below", icon: "merge", hint: "Into the layer under it (Ctrl+E)", does: ["layerMerge"] },
      { name: "New layer from visible", icon: "copyPlus", hint: "What shows, as one new layer", does: ["newFromVisible"] },
      groupish ? { name: "Flatten layer", icon: "layers", hint: "As one paint layer", does: ["flattenLayer"] } : { name: "Flatten image", icon: "layers", hint: "All layers into one (Ctrl+Shift+E)", does: ["flatten"] },
      {
        name: "Select", icon: "listChecks", hint: "Pick several layers", sep: true,
        sub: (["all", "visible", "invisible", "locked", "unlocked"] as const).map((w) => ({ name: { all: "All layers", visible: "Visible layers", invisible: "Invisible layers", locked: "Locked layers", unlocked: "Unlocked layers" }[w], icon: "listChecks", hint: "Picked in the list", does: ["layersPick", { which: w }] as const })),
      },
      {
        name: "Group", icon: "group", hint: "Groups of layers",
        sub: [
          { name: "Quick group", icon: "group", hint: "The picked layers in a new group (Ctrl+G)", does: ["layerGroup"] },
          { name: "Quick clipping group", icon: "group", hint: "With a layer clipped to it (Ctrl+Shift+G)", does: ["clippingGroup"] },
          { name: "Quick ungroup", icon: "ungroup", hint: "Its layers where it was (Ctrl+Alt+G)", does: ["layerUngroup"] },
        ],
      },
      {
        name: "Toggle locks and visibility", icon: "lock", hint: "On every picked layer",
        sub: [
          { name: "Toggle layer visibility", icon: "eye", hint: "Shown or hidden", does: ["layersToggle", { what: "visible" }] },
          { name: "Toggle layer lock", icon: "lock", hint: "Locked or not", does: ["layersToggle", { what: "locked" }] },
          { name: "Toggle layer inherit alpha", icon: "layers", hint: "Shown only on what is under it", does: ["layersToggle", { what: "inherit" }] },
          { name: "Toggle layer alpha lock", icon: "droplet", hint: "Paint only where it has paint", does: ["layersToggle", { what: "alphaLock" }] },
        ],
      },
      {
        name: "Add", icon: "squarePlus", hint: "A mask on it, or a clone of it",
        sub: isMask ? [{ name: "Clone layer", icon: "copy", hint: "Shows what it shows", does: ["layerKind", { kind: "clone", source: p?.active }] }] : [...addRows().slice(6), { name: "Clone layer", icon: "copy", hint: "Shows what it shows", does: ["layerKind", { kind: "clone", source: p?.active }], sep: true }],
      },
      {
        name: "Convert", icon: "replace", hint: "To another kind",
        sub: [
          { name: "To paint layer", icon: "penBrush", hint: "What it shows, kept as pixels", does: ["layerConvert", { to: "paint" }], ...(n?.kind === "paint" ? { off: "It is a paint layer" } : {}) },
          { name: "To transparency mask", icon: "droplets", hint: "A mask of the layer under it", does: ["layerConvert", { to: "transparency" }], ...(n?.kind !== "paint" ? { off: "Pick a paint layer" } : {}) },
          { name: "To filter mask", icon: "slidersHorizontal", hint: "A filter mask of the layer under it", does: ["layerConvert", { to: "filter", filter: filt("levels") }], ...(n?.kind !== "paint" ? { off: "Pick a paint layer" } : {}) },
          { name: "To selection mask", icon: "boxSelect", hint: "A selection of the layer under it", does: ["layerConvert", { to: "selection" }], ...(n?.kind !== "paint" ? { off: "Pick a paint layer" } : {}) },
          { name: "To file layer", icon: "fileImage", hint: "Saved as a picture it then shows", does: ["layerToFile"], ...(!n || isMask ? { off: "Pick a layer" } : n.kind === "file" ? { off: "It is a file layer already" } : {}) },
        ],
      },
      {
        name: "Transform", icon: "scaling", hint: "The picked layers turned, mirrored, scaled",
        sub: transformRows(false),
      },
      {
        name: "Transform All Layers", icon: "scaling", hint: "Every layer; the image's size kept",
        sub: transformRows(true),
      },
      {
        name: "Split alpha", icon: "droplets", hint: "Its transparency and a mask",
        sub: [
          { name: "Alpha into mask", icon: "droplets", hint: "Transparency moved into a mask", does: ["splitAlpha", { how: "intoMask" }], ...(n?.kind !== "paint" ? { off: "Pick a paint layer" } : {}) },
          { name: "Write as alpha", icon: "droplet", hint: "The mask into the layer's transparency", does: ["splitAlpha", { how: "write" }], ...(n?.mask !== "transparency" ? { off: "Pick a transparency mask" } : {}) },
          { name: "Save merged…", icon: "save", hint: "The layer with the mask as alpha, a PNG", does: ["splitAlphaSave"], ...(n?.mask !== "transparency" ? { off: "Pick a transparency mask" } : {}) },
        ],
      },
      {
        name: "Import/Export", icon: "imagePlus", hint: "Pictures of the Library, in or out",
        sub: [
          { name: "Save Layer/Mask…", icon: "save", hint: "As a PNG picture in the Library", does: ["layerSaveImage"] },
          { name: "Save Vector Layer as SVG…", icon: "save", hint: "Its shapes as an SVG in the Library", does: ["vectorSaveSvg"], ...(n?.kind === "vector" ? {} : { off: "Pick a vector layer" }) },
          { name: "Save Group Layers…", icon: "save", hint: "Each group as a PNG in the Library", does: ["groupsSave", { ask: true }] },
          { name: "Import Layer…", icon: "imagePlus", hint: "A picture as a new paint layer", does: ["layerImport", { as: "paint" }], sep: true },
          { name: "as Transparency Mask…", icon: "droplets", hint: "Its lightness hides or shows", does: ["layerImport", { as: "transparency" }] },
          { name: "as Filter Mask…", icon: "slidersHorizontal", hint: "Where Levels works", does: ["layerImport", { as: "filter" }] },
          { name: "as Selection Mask…", icon: "boxSelect", hint: "Its lightness as a selection", does: ["layerImport", { as: "selection" }] },
        ],
      },
      { name: "Split layer…", icon: "layers", hint: "A layer or mask for each colour", does: ["layerSplit", { ask: true }], ...(isMask ? { off: "Pick a layer" } : {}) },
      { name: "Clones array…", icon: "copy", hint: "Clones of the layer in a grid", does: ["clonesArray", { ask: true }], ...(isMask ? { off: "Pick a layer" } : {}) },
      { name: "Isolate active layer", icon: "scanEye", hint: "Only it shows, until turned off", does: ["isolate", { group: false }], checked: c.isolated(), sep: true },
      { name: "Isolate active group", icon: "scanEye", hint: "Only its group shows, until turned off", does: ["isolate", { group: true }] },
      { name: "Select opaque", icon: "wandSparkles", hint: "Where it has paint (Ctrl+click its picture)", sub: modes },
    ];
  }

  // ---- the panel's clicks
  const layerOf = (t: HTMLElement): string | undefined => t.closest<HTMLElement>("[data-layer]")?.dataset["layer"];
  const order = (): string[] => [...c.el.querySelectorAll<HTMLElement>("[data-layer]")].map((r) => r.dataset["layer"]!);
  // (painting.layerSet, painting.layerPick, painting.selectOpaque, and the action bar's: a layer's buttons, picked layers, its picture Ctrl+clicked)
  const onClick = (e: MouseEvent): void => {
    const t = e.target as HTMLElement, p = c.painting();
    if (!p) return;
    const run = t.closest<HTMLElement>("[data-run]");
    if (run) return c.run(run.dataset["run"] as PaintingAction);
    if (t.closest("[data-add-menu]")) return c.menu(t.closest<HTMLElement>("[data-add-menu]")!, "Add", addRows());
    if (t.closest("[data-op-menu]")) return c.menu(t.closest<HTMLElement>("[data-op-menu]")!, "Layer", opRows());
    if (t.closest("[data-config-menu]")) return c.menu(t.closest<HTMLElement>("[data-config-menu]")!, "Panel settings", lookRows(), lookRows);
    if (t.closest("[data-layer-checkpoints]")) return c.run("layersView", { checkpoints: !look.checkpoints });
    if (t.closest("[data-layer-filter]")) {
      showFilter = !showFilter;
      if (!showFilter) {
        find = "";
        labels = new Set();
      }
      return draw();
    }
    const chip = t.closest<HTMLElement>("[data-label-chip]");
    if (chip) {
      const i = Number(chip.dataset["labelChip"]);
      if (labels.has(i)) labels.delete(i);
      else labels.add(i);
      return draw();
    }
    if (t.closest("[data-gsel]")) return p.onSelection ? undefined : c.run("selectMaskEdit");
    const id = layerOf(t);
    // (a group folds or opens from its arrow, the gap after it or its picture, as one target; Ctrl on the picture still selects its paint)
    const groupPic = !!t.closest("[data-thumb]") && !(e.ctrlKey || e.metaKey) && !!id && p.find(id)?.node.kind === "group";
    if ((t.closest("[data-fold]") || groupPic) && id) {
      if (shut.has(id)) shut.delete(id);
      else shut.add(id);
      return draw();
    }
    if (!id) return;
    const n = p.find(id)?.node;
    if (!n) return;
    if (t.closest("[data-vis]")) return c.run("layerSet", { layer: id, visible: !n.visible });
    if (t.closest("[data-lock]")) return c.run("layerSet", { layer: id, locked: !n.locked });
    if (t.closest("[data-alpha]")) return c.run("layerSet", { layer: id, alphaLock: !n.alphaLock });
    if (t.closest("[data-inherit]")) return c.run("layerSet", { layer: id, inherit: !n.inherit });
    if (t.closest("[data-pass]")) return c.run("layerSet", { layer: id, passThrough: !n.passThrough });
    if (t.closest("[data-rename]")) return;
    // (its box: one more picked, or one less, as Ctrl+click)
    const tick = !!t.closest("[data-tick]");
    if ((e.ctrlKey || e.metaKey) && t.closest("[data-thumb]")) return c.run("selectOpaque", { layer: id, mode: e.shiftKey && e.altKey ? "intersect" : e.shiftKey ? "add" : e.altKey ? "subtract" : "replace" });
    // (Ctrl+click: one more picked, or one less; Shift+click: the run from the last one clicked)
    if (tick || e.ctrlKey || e.metaKey) {
      if (picked.has(id) && picked.size > 1) {
        picked.delete(id);
        if (id === p.active) c.run("layerPick", { layer: [...picked][0] });
        else draw();
        return;
      }
      picked.add(id);
    } else if (e.shiftKey && anchor) {
      const o = order(), a = o.indexOf(anchor), b = o.indexOf(id);
      if (a >= 0 && b >= 0) for (const x of o.slice(Math.min(a, b), Math.max(a, b) + 1)) picked.add(x);
    } else {
      picked.clear();
      picked.add(id);
      anchor = id;
    }
    if (id !== p.active || p.onSelection) c.run("layerPick", { layer: id });
    else draw();
  };
  // commands: (as above: the list's clicks)
  c.el.addEventListener("click", onClick);
  // commands: (as above: the action bar's buttons)
  c.bar.addEventListener("click", onClick);
  // commands: painting.layersView (the title bar's filter and settings: the list's own)
  c.tools.addEventListener("click", onClick);
  // view-state: (a right-click on a layer: the menu of what can be done to it, the layer picked first)
  c.el.addEventListener("contextmenu", (e) => {
    const t = e.target as HTMLElement, id = layerOf(t), p = c.painting();
    if (!id || !p) return;
    e.preventDefault();
    if (!picked.has(id)) {
      picked.clear();
      picked.add(id);
    }
    if (id !== p.active) c.run("layerPick", { layer: id });
    const rowEl = c.el.querySelector<HTMLElement>(`[data-layer="${CSS.escape(id)}"]`) ?? t;
    c.menu(rowEl, "Layer", opRows());
  });
  // (a double-click on a layer's name opens its name for typing; elsewhere on it, its properties. Counted here by layer, as the first click
  // picks the layer and draws its row again, so the browser sees the second land on another element and sends no dblclick)
  let lastClick = { id: "", at: -Infinity };
  // commands: painting.layerProperties (the name's field is typing, kept with painting.layerSet)
  c.el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, id = layerOf(t);
    if (!id || t.closest("button, input")) return void (lastClick = { id: "", at: -Infinity });
    const two = lastClick.id === id && e.timeStamp - lastClick.at < DOUBLE_MS;
    lastClick = two ? { id: "", at: -Infinity } : { id, at: e.timeStamp };
    if (!two) return;
    if (t.closest(".pt-layer-name")) {
      renaming = id;
      return draw();
    }
    c.run("layerProperties", { layer: id });
  });
  // typing: (a layer's new name: Enter keeps it with painting.layerSet, Escape leaves it as it was; the filter's words)
  c.el.addEventListener("keydown", (e) => {
    const inp = (e.target as HTMLElement).closest<HTMLInputElement>("[data-rename]");
    if (!inp) return;
    e.stopPropagation();
    if (e.key === "Enter") {
      const id = renaming;
      renaming = null;
      if (id && inp.value.trim()) c.run("layerSet", { layer: id, name: inp.value });
      else draw();
    } else if (e.key === "Escape") {
      renaming = null;
      draw();
    }
  });
  // view-state: (leaving the name field without Enter leaves it as it was)
  c.el.addEventListener("focusout", (e) => {
    if ((e.target as HTMLElement).closest("[data-rename]") && renaming) {
      renaming = null;
      setTimeout(draw);
    }
  });
  // view-state: (the filter: layers found by the words typed)
  c.el.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.matches("[data-layer-find]")) return;
    find = t.value;
    const at = t.selectionStart ?? find.length;
    draw();
    const f = c.el.querySelector<HTMLInputElement>("[data-layer-find]");
    f?.focus();
    f?.setSelectionRange(at, at);
  });

  // ---- dragging layers to another place: above or below a row, or into a group (its middle)
  let drag: { ids: string[]; x0: number; y0: number; on: boolean; ghost?: HTMLElement } | null = null;
  // view-state: (a layer pressed: dragged once it moves, to another place in the tree)
  c.el.addEventListener("pointerdown", (e) => {
    const t = e.target as HTMLElement, id = layerOf(t);
    if (!id || e.button !== 0 || t.closest("button, input, select")) return;
    drag = { ids: picked.has(id) ? [...picked] : [id], x0: e.clientX, y0: e.clientY, on: false };
  });
  // view-state: (the drop place shown under the pointer)
  document.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.on && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
    drag.on = true;
    c.el.classList.add("is-dragging");
    for (const r of c.el.querySelectorAll(".is-drop-above, .is-drop-below, .is-drop-into")) r.classList.remove("is-drop-above", "is-drop-below", "is-drop-into");
    const hit = dropAt(e.clientX, e.clientY, drag.ids);
    hit?.row.classList.add(`is-drop-${hit.where}`);
  });
  // view-state: (let go: moved there with painting.layersMove)
  document.addEventListener("pointerup", (e) => {
    const d = drag;
    drag = null;
    if (!d?.on) return;
    c.el.classList.remove("is-dragging");
    for (const r of c.el.querySelectorAll(".is-drop-above, .is-drop-below, .is-drop-into")) r.classList.remove("is-drop-above", "is-drop-below", "is-drop-into");
    const hit = dropAt(e.clientX, e.clientY, d.ids);
    if (hit && !d.ids.includes(hit.id)) c.run("layersMove", { ids: d.ids, target: hit.id, where: hit.where });
  });
  /** Where dragged layers would go: above, below or into a group; dragged masks onto a layer (into) or above or below another mask. */
  function dropAt(x: number, y: number, ids: readonly string[]): { row: HTMLElement; id: string; where: "above" | "below" | "into" } | null {
    const p = c.painting();
    const row = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>("[data-layer]");
    if (!row || !p || !c.el.contains(row)) return null;
    const masks = ids.some((id) => p.find(id)?.node.kind === "mask"), onMask = row.classList.contains("is-mask");
    if (onMask && !masks) return null;
    const r = row.getBoundingClientRect(), k = (y - r.top) / r.height, id = row.dataset["layer"]!;
    if (masks && !onMask) return { row, id, where: "into" };
    const isGroup = p.find(id)?.node.kind === "group";
    return { row, id, where: isGroup && k > 0.3 && k < 0.7 ? "into" : k < 0.5 ? "above" : "below" };
  }

  // ---- the properties of a layer or mask (F3): what it is, and its kind's own settings, in the app's own dialog and rows; previewed as they
  // change, kept with OK
  function properties(id: string, made = false): void {
    const p = c.painting();
    const f = p?.find(id);
    if (!p || !f) return;
    document.querySelector<HTMLDialogElement>("dialog.pt-props-dlg")?.close();
    const n = f.node, was = JSON.stringify({ fill: n.fill, gen: n.gen, filter: n.filter, transform: n.transform, opacity: n.opacity, blend: n.blend, source: n.source, channels: n.channels });
    const draft: LayerMeta = { ...n, ...(n.filter ? { filter: { ...n.filter, values: { ...n.filter.values } } } : {}), ...(n.transform ? { transform: { ...n.transform } } : {}) };
    // (a filter layer or mask whose filter could not be read, as one an older file names that the release has not: Levels, to choose another)
    if (!(draft.filter && (FILTERS[draft.filter.id] || draft.filter.raw)) && (n.kind === "filter" || n.mask === "filter")) draft.filter = { id: "levels", values: defaultValues("levels") };
    const others = p.all().filter((x) => x.id !== n.id && x.kind !== "group");
    const dlg = c.dialog({
      className: "confirm pt-props-dlg",
      testid: "painting-layer-props",
      titleId: "pt-props-title",
      html: `<h2 id="pt-props-title">${esc(kindTitle(n))}</h2>
        <div class="adj-row pt-props-name"><label class="adj-label" for="pt-p-name">Name</label><input type="text" id="pt-p-name" class="prompt-input" data-p-name maxlength="120" autocomplete="off" spellcheck="false" value="${esc(draft.name)}"></div>
        <div data-p-rows></div>
        ${n.kind === "file" ? `<div class="adj-row pg-line"><span class="adj-label">Picture</span><button type="button" data-p-file>Choose…</button></div>` : ""}
        ${n.kind === "fill" ? `<div data-p-gen></div>` : ""}
        <div data-p-filter></div>
        <div class="confirm-actions"><button type="button" value="cancel" data-p-cancel>Cancel</button><button type="button" class="is-primary" value="ok" data-p-ok>OK</button></div>`,
    });
    dlg.setAttribute("aria-label", `Properties of ${n.name}`);
    const T_NAMES = { dx: "Move right", dy: "Move down", sx: "Scale across", sy: "Scale up and down", angle: "Turn" } as const;
    /** Its rows: its colour label, blending and opacity (a mask has neither label nor blending), then its kind's own. */
    const items = (): PaintSetting[] => {
      const out: PaintSetting[] = [];
      if (n.kind !== "mask") {
        out.push({ k: "label", t: "choice", label: "Colour label", opts: LABEL_COLOURS.map((_x, i) => [String(i), i ? `Label ${i}` : "None"] as const), def: "0", dropdown: true });
        out.push({ k: "blend", t: "choice", label: "Blending Mode", opts: LAYER_BLEND_OPTS, def: "normal", dropdown: true });
      }
      out.push({ k: "opacity", t: "range", label: "Opacity", min: 0, max: 100, step: 1, def: 100, usual: [0, 100] });
      if (n.kind === "group") out.push({ k: "pass", t: "toggle", label: "Pass through", def: false });
      // (the original's Active Channels, for a layer: red, green, blue and alpha, in its order)
      if (n.kind !== "mask") CHANNEL_NAMES.forEach((name, i) => out.push({ k: `ch:${i}`, t: "toggle", label: name, def: true }));
      // (a fill layer's generator, as the original's list: Color, or one that paints the layer; its settings follow, as a filter layer's)
      if (n.kind === "fill") out.push({ k: "gen", t: "choice", label: "Generator", opts: [["", "Colour"], ...GENERATOR_IDS.map((id) => [id, GENERATOR_DEFS[id]!.name] as const)], def: "", dropdown: true });
      if (n.kind === "clone" && others.length) out.push({ k: "source", t: "choice", label: "Shows", opts: others.map((x) => [x.id, x.name] as const), def: others[0]!.id, dropdown: true });
      if (draft.filter) {
        const fl = draft.filter;
        out.push({ k: "filter", t: "choice", label: "Filter", opts: [...(FILTERS[fl.id] ? [] : [[fl.id, `${fl.id} (kept)`] as const]), ...FILTER_IDS.map((x) => [x, FILTERS[x]!.name] as const)], def: fl.id, dropdown: true });
      }
      if (draft.transform)
        for (const k of ["dx", "dy", "sx", "sy", "angle"] as const)
          out.push(k === "sx" || k === "sy" ? { k: `t:${k}`, t: "range", label: T_NAMES[k], min: 0.05, max: 10, step: 0.05, def: 1, usual: [0.05, 10] } : k === "angle" ? { k: "t:angle", t: "range", label: T_NAMES[k], min: -360, max: 360, step: 1, def: 0, usual: [-360, 360] } : { k: `t:${k}`, t: "range", label: T_NAMES[k], min: -4000, max: 4000, step: 1, def: 0, usual: [-4000, 4000] });
      return out;
    };
    const rows = c.rows(dlg.querySelector<HTMLElement>("[data-p-rows]")!, {
      sections: () => [{ title: kindTitle(n), items: items() }],
      noHeads: true,
      get: (k) => {
        if (k === "label") return String(draft.label ?? 0);
        if (k === "blend") return draft.blend;
        if (k === "opacity") return Math.round(draft.opacity * 100);
        if (k === "pass") return !!draft.passThrough;
        if (k.startsWith("ch:")) return draft.channels?.[Number(k.slice(3))] !== false;
        if (k === "source") return draft.source ?? others[0]?.id ?? "";
        if (k === "gen") return draft.gen?.id ?? "";
        if (k === "filter") return draft.filter?.id ?? "levels";
        if (k.startsWith("t:")) return draft.transform?.[k.slice(2) as "dx"] ?? 0;
        return 0;
      },
      // (the draft follows its rows; the painting previews it)
      set: (k, v) => {
        if (k === "label") draft.label = Number(v);
        else if (k === "blend") draft.blend = v as LayerMeta["blend"];
        else if (k === "opacity") draft.opacity = Number(v) / 100;
        else if (k === "pass") draft.passThrough = v === true;
        else if (k.startsWith("ch:")) setChannel(Number(k.slice(3)), v === true);
        else if (k === "source") draft.source = String(v);
        else if (k === "gen") setGen(String(v));
        else if (k === "filter") {
          const fid = String(v);
          draft.filter = { id: fid, values: defaultValues(fid) };
          rows.build();
          fields?.build();
        }
        else if (k.startsWith("t:") && draft.transform) draft.transform[k.slice(2) as "dx"] = Number(v);
        preview();
      },
      reset: (keys) => {
        for (const st of keys) if (st.k !== "filter") rowsSet(st.k, st.def);
        preview();
      },
      // (a fill layer's or an overlay mask's colour: the app's swatch beside its name)
      extra: (st) => (st.k === "opacity" && ((n.kind === "fill" && !draft.gen) || n.mask === "overlay") ? ` <button type="button" class="pg-swatch" data-p-fill aria-label="Colour" style="background:${esc(draft.fill ?? "#000000")}"></button>` : ""),
    });
    const rowsSet = (k: string, v: number | string | boolean): void => {
      if (k === "label") draft.label = Number(v);
      else if (k === "blend") draft.blend = v as LayerMeta["blend"];
      else if (k === "opacity") draft.opacity = Number(v) / 100;
      else if (k === "pass") draft.passThrough = v === true;
      else if (k.startsWith("ch:")) setChannel(Number(k.slice(3)), v === true);
      else if (k === "gen") setGen(String(v));
      else if (k.startsWith("t:") && draft.transform) draft.transform[k.slice(2) as "dx"] = Number(v);
    };
    /** Another generator: its own settings, a pattern's the Patterns panel's pattern (none: Color, the layer's colour). */
    function setGen(id: string): void {
      if (GENERATOR_DEFS[id]) {
        const values = defaultValues(id);
        for (const w of GENERATOR_DEFS[id]!.widgets ?? []) if (w.kind === "pattern") values[w.key] = c.pattern();
        draft.gen = { id, values };
      } else delete draft.gen;
      rows.build();
      genFields();
    }
    /** The generator's settings, as the filter window shows them. */
    const genFields = (): void => {
      const el = dlg.querySelector<HTMLElement>("[data-p-gen]");
      if (!el) return;
      el.replaceChildren();
      if (draft.gen) mountFilterFields(el, c.filterFields, () => ({ filter: draft.gen!.id, values: draft.gen!.values }), () => preview()).build();
    };
    function setChannel(i: number, on: boolean): void {
      const c = [...(draft.channels ?? [true, true, true, true])];
      c[i] = on;
      draft.channels = c;
    }
    rows.build();
    genFields();
    // (a filter layer's or mask's own settings: the filter window's, on the draft's filter)
    const fields = draft.filter && FILTERS[draft.filter.id] ? mountFilterFields(dlg.querySelector<HTMLElement>("[data-p-filter]")!, c.filterFields, () => ({ filter: draft.filter!.id, values: draft.filter!.values }), () => preview()) : null;
    fields?.build();
    // (the painting shows the draft: its pixels are not changed until OK)
    const preview = (): void => {
      Object.assign(n, { fill: draft.fill, gen: draft.gen, filter: draft.filter, transform: draft.transform, opacity: draft.opacity, blend: draft.blend, source: draft.source, channels: draft.channels });
      for (const k of ["fill", "gen", "filter", "transform", "source", "channels"] as const) if (n[k] === undefined) delete n[k];
      p.recompose(null);
    };
    const restore = (): void => {
      const w = JSON.parse(was) as Partial<LayerMeta>;
      for (const k of ["fill", "gen", "filter", "transform", "source", "channels"] as const) {
        if (w[k] === undefined) delete n[k];
        else (n as unknown as Record<string, unknown>)[k] = w[k];
      }
      n.opacity = w.opacity ?? n.opacity;
      n.blend = w.blend ?? n.blend;
      p.recompose(null);
    };
    let settled = false;
    const close = (): void => {
      settled = true;
      dlg.close();
    };
    // view-state: (the name of the draft, as it is typed)
    dlg.querySelector("[data-p-name]")!.addEventListener("input", (e) => void (draft.name = (e.target as HTMLInputElement).value));
    const cancel = (): void => {
      restore();
      close();
      if (made) c.run("undo");
    };
    const ok = (): void => {
      restore();
      close();
      const set: Record<string, unknown> = { layer: id };
      if (draft.name.trim() && draft.name !== n.name) set["name"] = draft.name;
      if ((draft.label ?? 0) !== (n.label ?? 0)) set["label"] = draft.label ?? 0;
      if (draft.blend !== n.blend) set["blend"] = draft.blend;
      if (draft.opacity !== n.opacity) set["opacity"] = draft.opacity;
      if (draft.fill !== n.fill && draft.fill) set["fill"] = draft.fill;
      if (JSON.stringify(draft.gen ?? null) !== JSON.stringify(n.gen ?? null)) set["gen"] = draft.gen ?? null;
      if (draft.filter && JSON.stringify(draft.filter) !== JSON.stringify(n.filter)) set["filter"] = draft.filter;
      if (draft.source && draft.source !== n.source) set["source"] = draft.source;
      if (draft.file && draft.file !== n.file) set["file"] = draft.file;
      if (!!draft.passThrough !== !!n.passThrough) set["passThrough"] = !!draft.passThrough;
      if (draft.transform && JSON.stringify(draft.transform) !== JSON.stringify(n.transform)) set["transform"] = draft.transform;
      if (JSON.stringify(draft.channels ?? [true, true, true, true]) !== JSON.stringify(n.channels ?? [true, true, true, true])) set["channels"] = draft.channels;
      if (Object.keys(set).length > 1) c.run("layerSet", set);
    };
    // commands: painting.layerSet (OK keeps the draft as one step), painting.undo (Cancel on a layer just made takes it away)
    dlg.addEventListener("click", (e) => {
      const el = e.target as HTMLElement;
      if (el.closest("[data-p-fill]")) {
        const b = el.closest<HTMLElement>("[data-p-fill]")!;
        c.chooseColour(b, "Colour", draft.fill ?? "#000000", (hex) => {
          draft.fill = hex;
          b.style.background = hex;
          preview();
        });
      } else if (el.closest("[data-p-file]")) {
        void c.pickPicture(el.closest<HTMLElement>("[data-p-file]")!).then((pic) => {
          if (pic) draft.file = pic.hash;
        });
      } else if (el.closest("[data-p-cancel]")) cancel();
      else if (el.closest("[data-p-ok]")) ok();
    });
    // commands: (as the buttons: Escape cancels, Enter keeps)
    dlg.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      } else if (e.key === "Enter" && !(e.target as HTMLElement).closest("select, button")) {
        e.preventDefault();
        ok();
      }
    });
    // view-state: (closed by other means: as Cancel)
    dlg.addEventListener("close", () => {
      if (!settled) cancel();
    });
    dlg.querySelector<HTMLInputElement>("[data-p-name]")?.focus();
  }

  return {
    draw,
    thumbs,
    tip(id, box) {
      const n = c.painting()?.find(id)?.node;
      if (!n) return false;
      const isMask = n.kind === "mask", isGroup = n.kind === "group", yes = (b: boolean | undefined): string => (b ? "Yes" : "No");
      // (the original's rows: its properties as the model lists them, each a name and Yes, No or its value)
      const rows: Array<[string, string]> = [["Opacity", `${Math.round(n.opacity * 100)}%`]];
      if (!isMask) rows.push(["Blending", layerBlendName(n.blend)]);
      rows.push(["Visible", yes(n.visible)]);
      if (!isMask) rows.push(["Locked", yes(n.locked)]);
      if (isGroup) rows.push(["Pass through", yes(n.passThrough)]);
      else if (!isMask) rows.push(["Inherit alpha", yes(n.inherit)]);
      if (n.kind === "paint") rows.push(["Alpha locked", yes(n.alphaLock)]);
      box.innerHTML = `<p class="pt-tip-name">${esc(n.name)}</p><div class="pt-tip-body"><span class="pt-tip-pic"></span><table class="pt-tip-rows">${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${esc(v)}</td></tr>`).join("")}</table></div><p class="pt-tip-hint">Ctrl+click: select opaque (Shift adds, Alt takes away)</p>`;
      const dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1, pic = c.shot(id, Math.round(250 * dpr)), slot = box.querySelector<HTMLElement>(".pt-tip-pic")!;
      if (pic) {
        pic.style.width = `${pic.width / dpr}px`;
        slot.append(pic);
      } else slot.remove();
      return true;
    },
    picked: () => {
      // (the layer picked since the list was last drawn, as the list then shows it: picking another lets the others go)
      const p = c.painting();
      if (p && !picked.has(p.active)) return [p.active];
      const o = order();
      return [...picked].sort((a, b) => o.indexOf(a) - o.indexOf(b));
    },
    pick(ids) {
      picked.clear();
      for (const id of ids) picked.add(id);
      draw();
    },
    properties,
    opRows,
    addRows,
    isOpen: (id) => !shut.has(id),
    setOpen(id, on) {
      if (on) shut.delete(id);
      else shut.add(id);
    },
    setLook(l) {
      look = { ...l };
      draw();
    },
  };
}
