/**
 * The brush editor, as the original's: the brush's picture, its name and engine, Reload and the sign that it was changed; the list of
 * its engine's options (each with its tick where it can be turned off, under its category) and the page of the one picked. An option
 * that follows the pen has its strength, Enable Pen Settings, its sensors (each turned on by its tick, the one picked showing its curve
 * and its own settings), the curve with the original's shapes to start from, Curves calculation mode and Share curve across all
 * settings. Each change is one command (painting.brushSettings), kept as the brush's settings are kept in its file.
 */
import type { PaintingAction } from "./actions";
import { tagLabel, type Brush } from "./brushes";
import { type Curve, parseCurve } from "./curve";
import { drawCurve } from "./curve-view";
import { editCurve } from "./curve-view";
import type { Canvas } from "./engine";
import { TEXT_TIP_FONT, TEXT_TIP_TEXT, TIP_APPLICATIONS, autoTip, hasTipPicture, tipHasColour, tipPicture, tipPictureNames } from "./tip";
import { colourWays } from "./brush-file";
import { CURVE_PRESETS, ENGINE_NAMES, ENGINE_PAGES, SENSOR_LENGTH, SENSOR_RANGE, TICK_CHOICES, type BrushPage } from "./brush-pages";
import { SENSORS, bool, curveText, num, readCurveOption, writeCurveOption, writeTip, yes, type CurveOption, type PresetSettings, type SensorState } from "./preset";
import type { PaintSection, PaintSetting, SettingRowsOptions } from "./tool-options";
import type { Painting } from "./engine";
import { attachPad, type Scratchpad } from "./scratchpad";
import { MYPAINT_DEFAULT_JSON, myPaintBase, myPaintSetBase } from "./mypaint";
import { FILTERS, cleanValues } from "./filters";
import { paramsOf } from "./brush-file";
import { paramsXml } from "./preset";

export interface BrushEditorCtx {
  /** The brush in use (without the pen switches of the Brushes panel) and its settings now (with what was changed). */
  brush(): Brush;
  settings(): PresetSettings;
  /** Whether its settings were changed since it was read. */
  dirty(): boolean;
  /** Why the brush in use cannot be deleted (it comes with the app), or null. */
  kept(): string | null;
  /** The brush's size, opacity and blending, as the bar shows them (the tip's diameter, the opacity option's strength, the mode). */
  size(): number;
  opacity(): number;
  blend(): string;
  blendNames: Readonly<Record<string, string>>;
  /** The editor's three switches (workspace wide): the eraser's own size, its own opacity, keeping a brush's changes. */
  switches(): { eraserSize: boolean; eraserOpacity: boolean; tweaks: boolean };
  /** The scratchpad (kept while the app runs), the brush's stroke style on it, and whether it is shown (workspace wide). */
  scratchpad(): Scratchpad;
  padStyle(): Parameters<Painting["begin"]>[0];
  padShown(): boolean;
  /** The presets panel: shown or not, its engine filter (all or an engine's id); the brush tag (shared with the Brushes panel). */
  panels(): { presets: boolean; engine: string };
  tag(): string;
  tags(): string[];
  /** The presets drawn into a list, as the Brushes panel shows them. */
  presets(grid: HTMLElement): void;
  /** A menu by a button (the shared one). */
  menu(anchor: HTMLElement, title: string, rows: readonly { name: string; icon?: string; hint?: string; checked?: boolean; does: readonly [PaintingAction, Record<string, unknown>?] }[]): void;
  /** The Brushes panel's list menu (thumbnails or details). */
  listMenu(anchor: HTMLElement): void;
  /** Patterns a texture can use. */
  patterns(): readonly string[];
  /** The tip pictures of the resource folder, by name (read when one is chosen: `loadTip`, false when it cannot be). */
  tips(): readonly string[];
  loadTip(name: string): Promise<boolean>;
  preview(b: Brush, w: number, h: number): Canvas;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  icon(name: string): string;
  dialog(o: { className: string; testid: string; titleId: string; html: string; /** Left open beside the work (painting goes on under it); else it holds the rest until it is closed. */ free?: true }): HTMLDialogElement;
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  treeGuides(depth: number, last: boolean, conts: readonly boolean[]): string;
  treeSlot(at: { hasKids: boolean; open: boolean }, attrs: string): string;
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const MODES: ReadonlyArray<readonly [string, string]> = [["0", "multiply"], ["1", "addition"], ["2", "maximum"], ["3", "minimum"], ["4", "difference"]];

/** The page picked last and the sensor picked on each page (for this session, as the original keeps them while it runs). */
let lastPage = "tip";
const pickedSensor = new Map<string, string>();

export function openBrushEditor(ctx: BrushEditorCtx): { refresh(): void; close(): void; isOpen(): boolean } {
  const dlg = ctx.dialog({
    free: true,
    className: "confirm list-dialog pt-brush-dlg",
    testid: "painting-brush-editor",
    titleId: "pt-brush-title",
    html: `<h2 id="pt-brush-title">Brush Editor</h2>
      <div class="pt-brush-head">
        <span class="pt-brush-pic" data-b-pic></span>
        <span class="pt-brush-who"><strong data-b-name></strong><span class="pt-brush-rename" data-b-renaming hidden><input type="text" class="prompt-input" data-b-new-name aria-label="Brush name" maxlength="120" autocomplete="off" spellcheck="false"><button type="button" data-b-name-save>${ctx.icon("save")}<span>Save</span></button><button type="button" data-b-name-cancel>Cancel</button></span><small data-b-engine></small></span>
        <button type="button" class="layer-btn" data-b-rename aria-label="Rename the brush preset" title="Rename the brush preset">${ctx.icon("pencil")}</button>
        <button type="button" class="layer-btn" data-b-dirty hidden aria-label="Changed" title="The settings for this preset have changed from their default.">${ctx.icon("circleAlert")}</button>
        <button type="button" class="layer-btn" data-b-reload hidden aria-label="Reload the brush preset" title="Reload the brush preset">${ctx.icon("refresh")}</button>
      </div>
      <div class="pt-brush-main">
        <section class="pt-brush-side pt-brush-presets" data-b-presets-side>
          <div class="pt-brush-side-head"><button type="button" class="layer-btn" data-b-presets-toggle aria-label="Toggle showing presets" title="Toggle showing presets"></button><span data-b-presets-part>Presets</span></div>
          <label class="pt-brush-engine" data-b-presets-part><span>Engine:</span><select data-b-engine-filter aria-label="Engine"><option value="all">All</option>${Object.entries(ENGINE_NAMES).sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("")}</select></label>
          <div class="pt-brush-head" data-b-presets-part><select data-b-tag aria-label="Brush tag"></select><button type="button" class="pt-btn" data-b-list-menu aria-haspopup="menu" aria-label="Brush list settings" title="Brush list settings: thumbnails or details">${ctx.icon("list")}</button></div>
          <div class="pt-brush-grid" role="listbox" aria-label="Presets" data-b-presets data-b-presets-part></div>
          <div class="pt-brush-pad-btns pt-brush-presets-foot" data-b-presets-part><button type="button" class="layer-btn" data-b-new aria-haspopup="menu" aria-label="New preset from an engine" title="New preset from an engine">${ctx.icon("plus")}</button><button type="button" class="layer-btn" data-b-remove aria-label="Delete the brush preset" title="Delete the brush preset">${ctx.icon("trash")}</button></div>
        </section>
        <div class="pt-filter-body pt-brush-body" data-list-body><div class="choice-list pt-filter-list" data-b-list></div><div class="pt-filter-fields pt-brush-page" data-b-body></div></div>
        <section class="pt-brush-side" data-b-pad-side>
          <div class="pt-brush-side-head"><button type="button" class="layer-btn" data-b-pad-toggle aria-label="Toggle showing scratchpad" title="Toggle showing scratchpad"></button><span data-b-pad-part>Scratchpad</span></div>
          <canvas class="pt-brush-pad is-checker" data-b-pad data-b-pad-part width="250" height="300" aria-label="Scratchpad"></canvas>
          <div class="pt-brush-pad-btns" data-b-pad-part>
            <button type="button" class="layer-btn" data-b-fill="icon" aria-label="Fill area with brush preset icon" title="Fill area with brush preset icon">${ctx.icon("penBrush")}</button>
            <button type="button" class="layer-btn" data-b-fill="image" aria-label="Fill area with current image" title="Fill area with current image">${ctx.icon("fileImage")}</button>
            <button type="button" class="layer-btn" data-b-fill="gradient" aria-label="Fill area with gradient" title="Fill area with gradient">${ctx.icon("paintLinear")}</button>
            <button type="button" class="layer-btn" data-b-fill="background" aria-label="Fill area with background colour" title="Fill area with background colour">${ctx.icon("paintBucket")}</button>
            <button type="button" class="layer-btn" data-b-fill="white" aria-label="Reset area to white" title="Reset area to white">${ctx.icon("trash")}</button>
          </div>
        </section>
      </div>
      <div class="confirm-actions"><div class="confirm-start">
        <label class="pg-check" title="Erase mode will use a separate brush size"><input type="checkbox" data-b-switch="eraserSize"> <span>Eraser switch size</span></label>
        <label class="pg-check" title="Erase mode will use a separate brush opacity"><input type="checkbox" data-b-switch="eraserOpacity"> <span>Eraser switch opacity</span></label>
        <label class="pg-check"><input type="checkbox" data-b-switch="tweaks"> <span>Temporarily Save Tweaks To Presets</span></label>
      </div><button type="button" data-b-save title="Save New Brush Preset: the brush as it is now, by a new name">Save new preset…</button><button type="button" data-b-overwrite disabled title="Overwrite Brush Preset: its preset saved as it is now">Overwrite brush preset</button><button type="button" class="is-primary" data-b-close>Close</button></div>`,
  });
  const q = <T extends HTMLElement>(sel: string): T => dlg.querySelector<T>(sel)!;
  const pad = (): HTMLCanvasElement => q<HTMLCanvasElement>("[data-b-pad]");
  let padFrame = 0;
  const drawPad = (): void => {
    if (padFrame) return;
    padFrame = requestAnimationFrame(() => {
      padFrame = 0;
      if (ctx.padShown()) ctx.scratchpad().draw(pad());
    });
  };
  /** Renaming (as the original's: the name field with Save and Cancel in place of the name, the save buttons hidden meanwhile). */
  let renaming = false, renamingId = "";
  const showRename = (on: boolean): void => {
    renaming = on;
    renamingId = ctx.brush().id;
    q("[data-b-renaming]").hidden = !on;
    q("[data-b-name]").hidden = on;
    q("[data-b-rename]").hidden = on;
    q("[data-b-save]").hidden = on;
    q("[data-b-overwrite]").hidden = on;
    if (on) {
      const f = q<HTMLInputElement>("[data-b-new-name]");
      f.value = ctx.brush().name;
      f.focus();
      f.select();
    }
  };
  const saveName = (): void => {
    const v = q<HTMLInputElement>("[data-b-new-name]").value.trim();
    showRename(false);
    if (v) ctx.run("brushRename", { name: v });
  };
  const pages = (): readonly BrushPage[] => ENGINE_PAGES[ctx.settings().engine] ?? ENGINE_PAGES["paintbrush"]!;
  const page = (): BrushPage => pages().find((p) => p.id === lastPage) ?? pages()[0]!;
  const params = (): Map<string, string> => ctx.settings().params;
  /** Settings changed: one command with every key that changed. */
  const put = (set: Record<string, string>): void => ctx.run("brushSettings", { set });
  /** The most an option's strength reaches (the smudge radius: 3 in the older way of mixing, 1 in the new). */
  const maxOf = (pg: BrushPage): number => (pg.id === "smudgeRadius" && yes(params().get("SmudgeRateUseNewEngine")) ? 1 : (pg.curve!.max ?? 1));
  const optionOf = (pg: BrushPage): CurveOption => {
    const o = readCurveOption(params(), pg.curve!);
    // (an older file keeps the smudge radius in hundredths, as the original reads it)
    if (pg.id === "smudgeRadius") o.strength = Math.min(maxOf(pg), num(params().get("SmudgeRadiusVersion"), 1) < 2 ? o.strength / 100 : o.strength);
    return o;
  };
  const putOption = (pg: BrushPage, o: CurveOption): void => {
    const p = new Map<string, string>();
    writeCurveOption(p, pg.curve!, o);
    if (pg.id === "smudgeRadius") p.set("SmudgeRadiusVersion", "2");
    put(Object.fromEntries(p));
  };
  /** Whether a page is on (its tick in the list), or null when it has none. */
  const onOf = (pg: BrushPage): boolean | null => {
    if (pg.curve && pg.curve.checkable) return optionOf(pg).checked;
    if (pg.enabledKey) return yes(params().get(pg.enabledKey));
    return null;
  };

  // ---- the list
  const list = (): string => {
    const cats = [...new Set(pages().map((p) => p.category))];
    return `<ul class="choice-tree" role="tree" aria-label="Brush options">${cats
      .map((c, ci) => {
        const items = pages().filter((p) => p.category === c);
        const head = `<li class="tree-row choice-row" role="treeitem" aria-expanded="true" style="--depth:0">${ctx.treeSlot({ hasKids: true, open: true }, "")}<span class="choice-name is-group"><span>${esc(c)}</span></span></li>`;
        return (
          head +
          items
            .map((pg, i) => {
              const on = onOf(pg);
              const tick = on === null ? "" : `<input type="checkbox" data-b-on="${pg.id}"${on ? " checked" : ""} aria-label="Use ${esc(pg.label)}">`;
              return `<li class="tree-row choice-row" role="treeitem" aria-selected="${pg.id === page().id}" style="--depth:1">${ctx.treeGuides(1, i === items.length - 1, [ci < cats.length - 1])}${ctx.treeSlot({ hasKids: false, open: false }, "")}<span class="choice-name">${tick}<button type="button" class="pt-brush-opt" data-b-page="${pg.id}" aria-pressed="${pg.id === page().id}">${esc(pg.label)}</button></span></li>`;
            })
            .join("")
        );
      })
      .join("")}</ul>`;
  };

  // ---- a page's rows (the app's rows of settings)
  let rows: { build(): void; sync(): void } | null = null;
  /** The Filter brush's filter and its settings as they are now (each at its default when the preset leaves it out). */
  const filterNow = (): { id: string; values: Record<string, string | number | boolean> } => {
    const p = params(), id = p.get("Filter/id") ?? "blur";
    return { id, values: cleanValues(id, Object.fromEntries(paramsOf(p.get("Filter/configuration") ?? ""))) };
  };
  const valueOf = (pg: BrushPage, k: string): number | string | boolean => {
    const p = params();
    if (k.startsWith("#flt.")) return filterNow().values[k.slice(5)] ?? "";
    if (k === "#strength") {
      if (pg.id === "opacity") return Math.round(ctx.opacity() * 100);
      return Math.round(optionOf(pg).strength * pg.curve!.shown * 100) / 100;
    }
    if (k === "#useCurve") return optionOf(pg).useCurve;
    if (k === "#same") return optionOf(pg).useSameCurve;
    if (k === "#mode") return String(optionOf(pg).mode);
    if (k.startsWith("#sensor.")) {
      const s = sensorNow(pg), f = k.slice(8) as keyof SensorState;
      const v = s[f];
      return typeof v === "boolean" || typeof v === "number" ? v : 0;
    }
    if (k.startsWith("#tip.")) return tipValue(k.slice(5));
    if (k === "#blend") return ctx.blend();
    if (k === "EraserMode") return yes(p.get(k));
    if (k.startsWith("#mp.")) return myPaintBase(p.get("MyPaint/json") ?? MYPAINT_DEFAULT_JSON, k.slice(4));
    const s = pg.rows?.find((r) => r.k === k) ?? (k.startsWith("Texture/") ? patternRows().find((r) => r.k === k) : undefined);
    if (s?.t === "toggle") return p.has(k) ? yes(p.get(k)) : s.def;
    // (a key written "%Key": shown in %, kept as 0 to 1, as the original's Density)
    if (s?.t === "range") return k.startsWith("%") ? Math.round(num(p.get(k.slice(1)), s.def / 100) * 100) : num(p.get(k), s.def);
    const ticks = TICK_CHOICES[k];
    if (s?.t === "choice" && ticks) return String(Math.max(0, ticks.findIndex((t, i) => (p.has(t) ? yes(p.get(t)) : i === 0))));
    if (s?.t === "choice") return p.get(k) ?? s.def;
    return "";
  };
  const setValue = (pg: BrushPage, k: string, v: number | string | boolean): void => {
    if (k === "#strength") {
      if (pg.id === "opacity") return ctx.run("opacity", { value: Math.max(0.01, Number(v) / 100) });
      const o = optionOf(pg);
      o.strength = Number(v) / pg.curve!.shown;
      return putOption(pg, o);
    }
    if (k === "#useCurve" || k === "#same" || k === "#mode") {
      const o = optionOf(pg);
      if (k === "#useCurve") o.useCurve = v === true;
      else if (k === "#same") {
        o.useSameCurve = v === true;
        // (shared from now on: the sensor picked gives its curve to all, as the original's)
        if (o.useSameCurve) o.commonCurve = sensorNow(pg).curve;
      } else o.mode = Number(v);
      return putOption(pg, o);
    }
    if (k.startsWith("#sensor.")) {
      const o = optionOf(pg), s = o.sensors.find((x) => x.id === sensorNow(pg).id)!;
      (s as unknown as Record<string, unknown>)[k.slice(8)] = typeof s[k.slice(8) as keyof SensorState] === "boolean" ? v === true : Number(v);
      return putOption(pg, o);
    }
    if (k.startsWith("#tip.")) return setTip(k.slice(5), v);
    if (k === "#blend") return ctx.run("blend", { mode: String(v) });
    if (k === "EraserMode") return put({ EraserMode: bool(v === true) });
    if (k.startsWith("#flt.")) {
      const f = filterNow();
      return put({ "Filter/configuration": paramsXml({ ...f.values, [k.slice(5)]: v }) });
    }
    if (k.startsWith("#mp.")) return put({ "MyPaint/json": myPaintSetBase(params().get("MyPaint/json") ?? MYPAINT_DEFAULT_JSON, k.slice(4), Number(v)) });
    if (k.startsWith("Texture/")) {
      const r = patternRows().find((x) => x.k === k);
      return put({ [k]: r?.t === "toggle" ? bool(v === true) : String(v) });
    }
    const s = pg.rows?.find((r) => r.k === k);
    if (!s) return;
    const ticks = TICK_CHOICES[k];
    if (ticks) return put(Object.fromEntries(ticks.map((t, i) => [t, bool(String(i) === String(v))])));
    if (s.t === "range" && k.startsWith("%")) return put({ [k.slice(1)]: String(Math.round(Number(v)) / 100) });
    // (a range kept to its step: whole numbers for most, hundredths for the spray's ratios and weights)
    put({ [k]: s.t === "toggle" ? bool(v === true) : String(s.t === "range" ? +(Math.round(Number(v) / s.step) * s.step).toFixed(6) : v) });
  };
  /** The sensor whose curve and settings a page shows: the one picked, else its first that is on. */
  const sensorNow = (pg: BrushPage): SensorState => {
    const o = optionOf(pg), id = pickedSensor.get(pg.id);
    return o.sensors.find((s) => s.id === id) ?? o.sensors.find((s) => s.active) ?? o.sensors[0]!;
  };

  // ---- the brush tip (the auto tip's shape, or a picture's scale and turn), from its brush definition
  /** The tip page's brush definition key: the brush's own, or the masked brush's under its prefix. */
  const tipKey = (): string => page().tipKey ?? "brush_definition";
  /** Every tip picture to choose from: the resource folder's and any read already, by name. */
  const pictureNames = (): string[] => [...new Set([...ctx.tips(), ...tipPictureNames()])].sort((a, b) => a.localeCompare(b));
  const tipAttrs = (): { brush: Record<string, string>; mask: Record<string, string> } => {
    const def = params().get(tipKey()) ?? "";
    const attrs = (tag: string): Record<string, string> => Object.fromEntries([...tag.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1]!, m[2]!.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")]));
    return { brush: attrs(/<Brush\b([^>]*)>/.exec(def)?.[1] ?? ""), mask: attrs(/<MaskGenerator\b([^>]*)\/?>/.exec(def)?.[1] ?? "") };
  };
  const isAuto = (): boolean => tipAttrs().brush["type"] === "auto_brush";
  /** The tip's kind, as the original's tabs: Auto, Predefined (a picture) or Text. */
  const tipKind = (): "auto" | "predefined" | "text" => (isAuto() ? "auto" : tipAttrs().brush["type"] === "kis_text_brush" ? "text" : "predefined");
  const fontParts = (): string[] => (tipAttrs().brush["font"] || TEXT_TIP_FONT).split(",");
  const tipValue = (k: string): number | string | boolean => {
    const { brush, mask } = tipAttrs();
    switch (k) {
      case "diameter": return tipKey() === "brush_definition" ? Math.round(ctx.size() * 100) / 100 : num(mask["diameter"], 42);
      case "ratio": return num(mask["ratio"], 1);
      case "hfade": return num(mask["hfade"], 0.5);
      case "vfade": return num(mask["vfade"], 0.5);
      case "angle": return Math.round(num(brush["angle"], 0) * (180 / Math.PI));
      case "spikes": return num(mask["spikes"], 2);
      case "randomness": return Math.round(num(brush["randomness"], 0) * 100);
      case "density": return Math.round(num(brush["density"], 1) * 100);
      case "spacing": return num(brush["spacing"], 0.1);
      case "auto": return brush["useAutoSpacing"] === "1" || brush["useAutoSpacing"] === "true";
      case "aa": return mask["antialiasEdges"] === "1" || mask["antialiasEdges"] === "true";
      case "mask": return mask["id"] ?? "default";
      case "shape": return mask["type"] ?? "circle";
      case "scale": return num(brush["scale"], 1);
      case "rotation": return Math.round(num(brush["angle"], 0) * (180 / Math.PI));
      case "kind": return tipKind();
      case "file": return brush["filename"] ?? "";
      // (a picture's way of painting and its adjustments, as the original reads them, older files' too)
      case "application": return colourWays(brush).application ?? (tipHasColour(tipPicture(brush["filename"] ?? "")) ? "stamp" : "mask");
      case "brightness": return Math.round((colourWays(brush).brightness ?? 0) * 100);
      case "contrast": return Math.round((colourWays(brush).contrast ?? 0) * 100);
      case "mid": return Math.round(colourWays(brush).midPoint ?? 127);
      case "autoMid": return colourWays(brush).autoMid === true;
      case "text": return brush["text"] ?? "";
      case "font": return fontParts()[0] ?? "";
      case "fontSize": return Math.max(1, num(fontParts()[1], 10));
      case "pipe": return yes(brush["pipe"]);
      default: return 0;
    }
  };
  const setTip = (k: string, v: number | string | boolean): void => {
    if (k === "diameter" && tipKey() === "brush_definition") return ctx.run("size", { px: Math.max(1, Math.min(1000, Number(v))) });
    const { brush, mask } = tipAttrs();
    const n = Number(v);
    // (another kind: its own tip as the original starts it, keeping the spacing)
    // (a picture not read yet is read first, then chosen)
    const pic = k === "file" ? String(v) : k === "kind" && v === "predefined" ? pictureNames()[0] : undefined;
    if (pic && !hasTipPicture(pic)) return void ctx.loadTip(pic).then((ok) => (ok ? setTip(k, v) : undefined));
    if (k === "kind") {
      if (v === tipKind()) return;
      const first = pictureNames()[0];
      if (v === "predefined" && !first) return;
      const keep = `spacing="${esc(brush["spacing"] ?? "0.1")}" useAutoSpacing="${esc(brush["useAutoSpacing"] ?? "0")}" autoSpacingCoeff="${esc(brush["autoSpacingCoeff"] ?? "1")}" BrushVersion="2"`;
      return put({ [tipKey()]: v === "predefined"
        ? `<Brush type="png_brush" ${keep} filename="${esc(first!)}" scale="1" angle="0"/>`
        : v === "text"
        ? `<Brush type="kis_text_brush" ${keep} text="${esc(TEXT_TIP_TEXT)}" font="${esc(TEXT_TIP_FONT)}" pipe="false" scale="1" angle="0"/>`
        : `<Brush type="auto_brush" ${keep} angle="0" randomness="0" density="1"><MaskGenerator diameter="${Math.round(ctx.size())}" ratio="1" hfade="1" vfade="1" spikes="2" type="circle" id="default" antialiasEdges="1"/></Brush>` });
    }
    if (k === "font" || k === "fontSize") {
      const f = fontParts();
      if (k === "font") f[0] = String(v).replace(/,/g, " ").trim() || "Sans Serif";
      else f[1] = String(Math.max(1, Math.min(500, Math.round(n))));
      brush["font"] = f.join(",");
    } else if (k === "text") brush["text"] = String(v);
    else if (k === "pipe") brush["pipe"] = v === true ? "true" : "false";
    if (k === "diameter") mask["diameter"] = String(Math.max(1, Math.min(1000, n)));
    else if (k === "ratio") mask["ratio"] = String(n);
    else if (k === "hfade") mask["hfade"] = String(n);
    else if (k === "vfade") mask["vfade"] = String(n);
    else if (k === "angle" || k === "rotation") brush["angle"] = String((n * Math.PI) / 180);
    else if (k === "spikes") mask["spikes"] = String(Math.round(n));
    else if (k === "randomness") brush["randomness"] = String(n / 100);
    else if (k === "density") brush["density"] = String(n / 100);
    else if (k === "spacing") brush["spacing"] = String(n);
    else if (k === "auto") brush["useAutoSpacing"] = v === true ? "1" : "0";
    else if (k === "aa") mask["antialiasEdges"] = v === true ? "1" : "0";
    else if (k === "mask") mask["id"] = String(v);
    else if (k === "shape") mask["type"] = String(v);
    else if (k === "scale") brush["scale"] = String(n);
    else if (k === "file") brush["filename"] = String(v);
    else if (k === "application" || k === "brightness" || k === "contrast" || k === "mid" || k === "autoMid") {
      // (written in the original's current form, the others kept at what they mean now)
      const w = colourWays(brush), app = k === "application" ? String(v) : String(tipValue("application"));
      brush["brushApplication"] = String(Math.max(0, TIP_APPLICATIONS.indexOf(app as (typeof TIP_APPLICATIONS)[number])));
      brush["ColorAsMask"] = app === "stamp" ? "0" : "1";
      delete brush["preserveLightness"];
      brush["BrightnessAdjustment"] = String(k === "brightness" ? n / 100 : (w.brightness ?? 0));
      brush["ContrastAdjustment"] = String(k === "contrast" ? n / 100 : (w.contrast ?? 0));
      brush["AdjustmentMidPoint"] = String(Math.round(k === "mid" ? n : (w.midPoint ?? 127)));
      brush["AutoAdjustMidPoint"] = (k === "autoMid" ? v === true : w.autoMid === true) ? "1" : "0";
      brush["AdjustmentVersion"] = "2";
    }
    const tag = (name: string, a: Record<string, string>, inner = ""): string => `<${name}${Object.entries(a).map(([kk, vv]) => ` ${kk}="${esc(vv)}"`).join("")}${inner ? `>${inner}</${name}>` : "/>"}`;
    put({ [tipKey()]: isAuto() ? tag("Brush", brush, tag("MaskGenerator", mask)) : tag("Brush", brush) });
  };
  const tipRows = (): PaintSetting[] => {
    const range = (k: string, label: string, min: number, max: number, step: number, def: number, exp?: number): PaintSetting => ({ k: `#tip.${k}`, t: "range", label, min, max, step, def, usual: [min, max], ...(exp ? { exp } : {}) });
    const pics = pictureNames();
    const kind: PaintSetting = { k: "#tip.kind", t: "choice", label: "Brush Tip", def: "auto", opts: [["auto", "Auto"], ...(tipKind() === "predefined" || pics.length ? [["predefined", "Predefined"] as const] : []), ["text", "Text"]] };
    if (tipKind() === "text")
      return [kind, range("diameter", "Brush Size", 1, 1000, 1, 40, 3), { k: "#tip.font", t: "text", label: "Font", def: "Sans Serif", max: 100 }, range("fontSize", "Font size", 1, 500, 1, 10, 3),
        { k: "#tip.text", t: "text", label: "Text", def: TEXT_TIP_TEXT, max: 500 }, range("spacing", "Spacing", 0, 10, 0.01, 0.1, 3), { k: "#tip.pipe", t: "toggle", label: "Pipe mode", def: false, tip: "use only one letter at a time" }];
    if (!isAuto()) {
      // (the original's Predefined page: the picture, its size, turn and spacing, and for a colour picture how it paints, with the
      // brightness, contrast and neutral point of the Lightness and Gradient Map ways)
      const file = String(tipValue("file")), colour = !!tipPicture(file)?.rgba, app = String(tipValue("application"));
      const mapped = colour && (app === "lightness" || app === "gradient");
      return [
        kind,
        { k: "#tip.file", t: "choice", label: "Tip picture", def: file, opts: (pics.includes(file) ? pics : [file, ...pics]).map((n) => [n, n.replace(/\.[^.]+$/, "")] as const), dropdown: true },
        range("diameter", "Brush Size", 1, 1000, 1, 40, 3),
        range("rotation", "Rotation", 0, 360, 1, 0),
        range("spacing", "Spacing", 0.02, 10, 0.01, 0.1, 3),
        { k: "#tip.auto", t: "toggle", label: "Auto", def: false },
        ...(colour ? [{ k: "#tip.application", t: "choice", label: "Brush mode", def: "stamp", opts: [["mask", "Alpha Mask"], ["stamp", "Colour Image"], ["lightness", "Lightness Map"], ["gradient", "Gradient Map"]], dropdown: true } as PaintSetting] : []),
        ...(mapped
          ? [range("brightness", "Brightness", -100, 100, 1, 0), range("contrast", "Contrast", -100, 100, 1, 0), range("mid", "Neutral Point", 0, 255, 1, 127), { k: "#tip.autoMid", t: "toggle", label: "Auto neutral point", def: false, tip: "The picture's own average grey as the neutral point" } as PaintSetting]
          : []),
      ];
    }
    return [
      kind,
      { k: "#tip.mask", t: "choice", label: "Mask Type", def: "default", opts: [["default", "Default"], ["soft", "Soft"], ["gauss", "Gaussian"]], dropdown: true },
      { k: "#tip.shape", t: "choice", label: "Shape", def: "circle", opts: [["circle", "Circle"], ["rect", "Square"]] },
      { k: "#tip.aa", t: "toggle", label: "Anti-alias", def: true, tip: "The border of the brush will be smoothed to avoid aliasing" },
      range("diameter", "Diameter", 1, 1000, 0.01, 5, 3),
      range("ratio", "Ratio", 0.01, 1, 0.01, 1),
      range("hfade", "Horizontal", 0, 1, 0.01, 0.5),
      range("vfade", "Vertical", 0, 1, 0.01, 0.5),
      range("angle", "Angle", 0, 360, 1, 0),
      range("spikes", "Spikes", 2, 20, 1, 2),
      range("randomness", "Randomness", 0, 100, 1, 0),
      range("density", "Density", 0, 100, 1, 100),
      range("spacing", "Spacing", 0.02, 10, 0.01, 0.1, 3),
      { k: "#tip.auto", t: "toggle", label: "Auto", def: false },
    ];
  };

  // ---- the pattern (texture), as far as the app paints it
  const patternRows = (): PaintSetting[] => {
    const names = ctx.patterns();
    return [
      { k: "Texture/Pattern/Name", t: "choice", label: "Texture", def: names[0] ?? "", opts: names.map((n) => [n, n] as const), dropdown: true },
      { k: "Texture/Pattern/Scale", t: "range", label: "Scale", min: 0, max: 10, step: 0.01, def: 1, usual: [0, 2] },
      { k: "Texture/Pattern/Brightness", t: "range", label: "Brightness", min: -1, max: 1, step: 0.01, def: 0, usual: [-1, 1] },
      { k: "Texture/Pattern/Contrast", t: "range", label: "Contrast", min: 0, max: 2, step: 0.01, def: 1, usual: [0, 2] },
      { k: "Texture/Pattern/NeutralPoint", t: "range", label: "Neutral Point", min: 0, max: 1, step: 0.01, def: 0.5, usual: [0, 1], tip: "The grey that stays as it is (for Lightness Map mode)" },
      { k: "Texture/Pattern/OffsetX", t: "range", label: "Horizontal Offset", min: 0, max: 1000, step: 1, def: 0, usual: [0, 512] },
      { k: "Texture/Pattern/isRandomOffsetX", t: "toggle", label: "Random Offset", def: false },
      { k: "Texture/Pattern/OffsetY", t: "range", label: "Vertical Offset", min: 0, max: 1000, step: 1, def: 0, usual: [0, 512] },
      { k: "Texture/Pattern/isRandomOffsetY", t: "toggle", label: "Random Offset", def: false },
      {
        k: "Texture/Pattern/TexturingMode", t: "choice", label: "Texturing Mode", def: "0", dropdown: true,
        opts: [["0", "Multiply"], ["1", "Subtract"], ...(ctx.settings().engine === "paintbrush" ? ([["2", "Lightness Map"], ["3", "Gradient Map"]] as const) : []), ["4", "Darken"], ["5", "Overlay"], ["6", "Colour Dodge"], ["7", "Colour Burn"], ["8", "Linear Dodge"], ["9", "Linear Burn"], ["10", "Hard Mix (Photoshop)"], ["11", "Hard Mix Softer (Photoshop)"], ["12", "Height"], ["13", "Linear Height"], ["14", "Height (Photoshop)"], ["15", "Linear Height (Photoshop)"]],
      },
      { k: "Texture/Pattern/UseSoftTexturing", t: "toggle", label: "Soft texturing", def: false, tip: "Apply less texture when the strength is lower" },
      { k: "Texture/Pattern/CutoffPolicy", t: "choice", label: "Cutoff Policy", def: "0", opts: [["0", "Cut Off Disabled"], ["1", "Cut Off Brush"], ["2", "Cut Off Pattern"]], dropdown: true },
      { k: "Texture/Pattern/Invert", t: "toggle", label: "Invert Pattern", def: false },
      { k: "Texture/Pattern/AutoInvertOnErase", t: "toggle", label: "Auto Invert For Eraser", def: false },
    ];
  };

  /** A page's sections for the app's rows. */
  const sectionsOf = (pg: BrushPage): PaintSection[] => {
    if (pg.kind === "tip") return [{ title: tipKind() === "auto" ? "Auto" : tipKind() === "text" ? "Text" : "Predefined", items: tipRows() }];
    if (pg.kind === "blend") {
      const opts = Object.entries(ctx.blendNames).map(([k, n]) => [k, n] as const);
      return [{ title: pg.label, items: [{ k: "#blend", t: "choice", label: "Selected", def: "normal", opts, dropdown: true }, { k: "EraserMode", t: "toggle", label: "Eraser", def: false, tip: "Turn the preset into an Eraser preset (overrides the blending mode)" }] }];
    }
    if (pg.kind === "pattern") return [{ title: pg.label, items: patternRows() }];
    const out: PaintSection[] = [];
    if (pg.rows) out.push({ title: pg.label, items: pg.rows });
    if (pg.id === "filter") {
      // (the chosen filter's own settings, as the original shows its settings under the list)
      const d = FILTERS[filterNow().id];
      if (d?.rows?.length) out.push({ title: d.name.replace(/…$|\.\.\.$/, ""), items: d.rows.map((r) => ({ ...r, k: `#flt.${r.k}`, ...(r.when ? { when: [`#flt.${r.when[0]}`, ...r.when.slice(1)] } : {}) }) as PaintSetting) });
    }
    if (pg.curve) {
      const c = pg.curve;
      const lo = Math.round((c.min ?? 0) * c.shown), hi = Math.round(maxOf(pg) * c.shown);
      out.push({ title: "Strength", items: [{ k: "#strength", t: "range", label: "Strength", min: lo, max: hi, step: 1, def: hi, usual: [lo, hi] }, { k: "#useCurve", t: "toggle", label: "Enable Pen Settings", def: true }] });
    }
    return out;
  };

  /** The sensors, the picked one's settings and curve, the shapes to start from, the mode and the share. */
  const curveBox = (pg: BrushPage): string => {
    const o = optionOf(pg);
    if (!o.useCurve) return "";
    const now = sensorNow(pg), range = SENSOR_RANGE[now.id] ?? { lo: "", hi: "" };
    const curve = parseCurve(o.useSameCurve ? o.commonCurve : now.curve) ?? [[0, 0], [1, 1]];
    const sensorsHtml = SENSORS.map((s) => {
      const st = o.sensors.find((x) => x.id === s.id)!;
      return `<li class="choice-row"><span class="choice-name"><input type="checkbox" data-b-sensor-on="${s.id}"${st.active ? " checked" : ""} aria-label="Use ${esc(s.name)}"><button type="button" class="pt-brush-opt" data-b-sensor="${s.id}" aria-pressed="${s.id === now.id}">${esc(s.name)}</button></span></li>`;
    }).join("");
    const presets = CURVE_PRESETS.map((p) => {
      const pts = parseCurve(p.curve)!;
      return `<button type="button" class="layer-btn" data-b-preset="${esc(p.curve)}" aria-label="${esc(p.name)}" title="${esc(p.name)}"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><polyline points="${pts.map(([x, y]) => `${1 + x * 14},${15 - y * 14}`).join(" ")}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button>`;
    }).join("");
    return `<div class="pt-brush-curve">
      <ul class="choice-list pt-brush-sensors" aria-label="Sensors">${sensorsHtml}</ul>
      <div class="pt-brush-graph">
        <div class="pt-brush-shapes" role="group" aria-label="Curve shapes">${presets}</div>
        <span class="pt-brush-y"><small>${esc(pg.curve!.hi)}</small><small>${esc(pg.curve!.lo)}</small></span>
        <canvas class="pt-curve" data-b-curve width="200" height="200" aria-label="${esc(SENSORS.find((s) => s.id === now.id)!.name)} curve: drag a point" data-points="${esc(JSON.stringify(curve))}"></canvas>
        <span class="pt-brush-x"><small>${esc(range.lo)}</small><small>${esc(range.hi)}</small></span>
      </div>
    </div><div data-b-curve-rows></div>`;
  };
  const curveRowsOf = (pg: BrushPage): PaintSection[] => {
    const now = sensorNow(pg), items: PaintSetting[] = [];
    const len = SENSOR_LENGTH[now.id];
    if (len) items.push({ k: "#sensor.length", t: "range", label: len.label, min: len.min, max: len.max, step: 1, def: now.id === "fade" ? 1000 : 30, usual: [len.min, Math.min(len.max, 3000)], exp: 3 }, { k: "#sensor.periodic", t: "toggle", label: "repeat", def: false });
    if (now.id === "drawingangle")
      items.push(
        { k: "#sensor.locked", t: "toggle", label: "Lock", def: false },
        { k: "#sensor.fanCorners", t: "toggle", label: "Fan Corners", def: false },
        { k: "#sensor.fanStep", t: "range", label: "Fan step", min: 5, max: 90, step: 1, def: 30, usual: [5, 90] },
        { k: "#sensor.offset", t: "range", label: "Angle Offset", min: -180, max: 180, step: 1, def: 0, usual: [-180, 180] },
      );
    items.push({ k: "#mode", t: "choice", label: "Curves calculation mode", def: "0", opts: MODES, dropdown: true }, { k: "#same", t: "toggle", label: "Share curve across all settings", def: true });
    return [{ title: "Curve", items }];
  };

  let curveRows: { build(): void; sync(): void } | null = null;
  /** What the page is made of now: when only values change, the rows follow them (a slider being dragged keeps going). */
  let shapeNow = "";
  const shapeOf = (): string => {
    const pg = page(), o = pg.curve ? optionOf(pg) : null;
    return JSON.stringify([ctx.brush().id, ctx.settings().engine, pg.id, onOf(pg), tipKind(), o?.useCurve, o ? sensorNow(pg).id : "", o?.sensors.map((x) => x.active), ctx.patterns().length, ...(pg.kind === "tip" ? [tipValue("file"), tipValue("application"), ctx.tips().length] : [])]);
  };
  const render = (): void => {
    const b = ctx.brush(), s = ctx.settings(), pg = page();
    q("[data-b-dirty]").hidden = !ctx.dirty();
    q<HTMLButtonElement>("[data-b-overwrite]").disabled = !ctx.dirty();
    q("[data-b-reload]").hidden = !ctx.dirty();
    const del = q<HTMLButtonElement>("[data-b-remove]"), kept = ctx.kept();
    del.disabled = !!kept;
    del.title = kept ?? "Delete the brush preset";
    // (the presets panel, as the original's: hidden, only its toggle stays; its arrow pointing right while shown)
    const pp = ctx.panels(), pshown = pp.presets;
    for (const el of dlg.querySelectorAll<HTMLElement>("[data-b-presets-part]")) el.hidden = !pshown;
    dlg.classList.toggle("has-presets", pshown);
    const ptg = q("[data-b-presets-toggle]");
    if (ptg.dataset["shown"] !== String(pshown)) (ptg.innerHTML = ctx.icon(pshown ? "arrowRight" : "arrowLeft")), (ptg.dataset["shown"] = String(pshown));
    if (pshown) {
      q<HTMLSelectElement>("[data-b-engine-filter]").value = pp.engine;
      const tagSel = q<HTMLSelectElement>("[data-b-tag]"), tags = ctx.tags(), tagKey = JSON.stringify([tags, ctx.tag()]);
      if (tagSel.dataset["key"] !== tagKey) {
        tagSel.innerHTML = `<option value="">All brushes</option>${tags.map((t) => `<option value="${esc(t)}"${t === ctx.tag() ? " selected" : ""}>${esc(tagLabel(t))}</option>`).join("")}`;
        tagSel.dataset["key"] = tagKey;
      }
      const grid = q("[data-b-presets]"), gridKey = JSON.stringify([ctx.brush().id, pp.engine, ctx.tag(), tags.length, ctx.brush().name]);
      if (grid.dataset["key"] !== gridKey) (ctx.presets(grid), (grid.dataset["key"] = gridKey));
    }
    const shown = ctx.padShown();
    for (const el of dlg.querySelectorAll<HTMLElement>("[data-b-pad-part]")) el.hidden = !shown;
    dlg.classList.toggle("has-pad", shown);
    // (the toggle's arrow, as the original's: pointing left while shown, right while hidden)
    const tg = q("[data-b-pad-toggle]");
    if (tg.dataset["shown"] !== String(shown)) (tg.innerHTML = ctx.icon(shown ? "arrowLeft" : "arrowRight")), (tg.dataset["shown"] = String(shown));
    drawPad();
    const sw = ctx.switches();
    for (const el of dlg.querySelectorAll<HTMLInputElement>("[data-b-switch]")) el.checked = sw[el.dataset["bSwitch"] as keyof typeof sw];
    const pic = q("[data-b-pic]");
    pic.replaceChildren();
    const c = ctx.preview(b, 120, 40);
    if (c instanceof HTMLCanvasElement) pic.append(c);
    // (the name follows the brush, renamed too)
    q("[data-b-name]").textContent = b.name;
    const shape = shapeOf();
    if (shape === shapeNow && rows) {
      rows.sync();
      curveRows?.sync();
      const cv = dlg.querySelector<HTMLCanvasElement>("[data-b-curve]");
      if (cv) drawCurve(cv, curveNow());
      return;
    }
    shapeNow = shape;
    // (another brush picked: renaming stops, as the original's)
    if (renaming && b.id !== renamingId) showRename(false);
    q("[data-b-engine]").textContent = `${ENGINE_NAMES[s.engine] ?? s.engine} Engine`;
    q("[data-b-list]").innerHTML = list();
    const box = q("[data-b-body]");
    box.innerHTML = `<div data-b-rows></div>${pg.note ? `<p class="adj-note">${esc(pg.note)}</p>` : ""}${pg.curve ? curveBox(pg) : ""}${pg.plainCurve ? `<div class="pt-brush-graph"><canvas class="pt-curve" data-b-plain width="200" height="200" aria-label="${esc(pg.plainCurve.label)}: drag a point"></canvas></div>` : ""}`;
    rows = ctx.rows(q("[data-b-rows]"), {
      sections: () => sectionsOf(page()),
      noHeads: true,
      get: (k) => valueOf(page(), k),
      set: (k, v) => setValue(page(), k, v),
      reset: (keys) => {
        for (const r of keys) setValue(page(), r.k, r.def);
      },
    });
    rows.build();
    const cr = dlg.querySelector<HTMLElement>("[data-b-curve-rows]");
    curveRows = cr ? ctx.rows(cr, { sections: () => curveRowsOf(page()), noHeads: true, get: (k) => valueOf(page(), k), set: (k, v) => setValue(page(), k, v), reset: (keys) => keys.forEach((r) => setValue(page(), r.k, r.def)) }) : null;
    curveRows?.build();
    // (an option that is off: its page shown, not changed until it is on, as the original's)
    // (Painting Mode is the original's wash while a masked brush is on)
    box.inert = onOf(pg) === false || (pg.id === "mode" && yes(params().get("MaskingBrush/Enabled")));
    box.classList.toggle("is-off", box.inert);
    for (const cv of dlg.querySelectorAll<HTMLCanvasElement>("[data-b-curve]")) drawCurve(cv, JSON.parse(cv.dataset["points"] ?? "null") ?? [[0, 0], [1, 1]]);
    for (const cv of dlg.querySelectorAll<HTMLCanvasElement>("[data-b-plain]")) drawCurve(cv, plainNow());
  };
  /** A page's own curve (not one that follows the pen), as kept. */
  const plainNow = (): Curve => parseCurve(params().get(page().plainCurve?.key ?? "") ?? "") ?? [[0, 0], [1, 1]];
  editCurve(dlg, "[data-b-plain]", plainNow, (c, cur) => drawCurve(c, cur), (cur) => page().plainCurve && put({ [page().plainCurve!.key]: curveText(cur) }));

  /** A curve kept: the shared one, or the picked sensor's own. */
  const keepCurve = (cur: Curve): void => {
    const pg = page(), o = optionOf(pg), t = curveText(cur);
    if (o.useSameCurve) o.commonCurve = t;
    else o.sensors.find((s) => s.id === sensorNow(pg).id)!.curve = t;
    putOption(pg, o);
  };
  const curveNow = (): Curve => {
    const pg = page(), o = optionOf(pg);
    return parseCurve(o.useSameCurve ? o.commonCurve : sensorNow(pg).curve) ?? [[0, 0], [1, 1]];
  };
  editCurve(dlg, "[data-b-curve]", curveNow, (c, cur) => drawCurve(c, cur), keepCurve);

  // view-state: (a page picked, a sensor picked, renaming shown or not); commands: painting.brushSettings (a curve's shape), painting.brushReload, painting.brushSave, painting.brushOverwrite, painting.brushRename, painting.brushEditorPanels, painting.scratchpadFill, painting.brush (a preset picked), painting.brushNew, painting.brushRemove
  dlg.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const pb = t.closest<HTMLElement>("[data-b-page]");
    if (pb) {
      lastPage = pb.dataset["bPage"]!;
      return render();
    }
    const sb = t.closest<HTMLElement>("[data-b-sensor]");
    if (sb) {
      pickedSensor.set(page().id, sb.dataset["bSensor"]!);
      return render();
    }
    const pr = t.closest<HTMLElement>("[data-b-preset]");
    if (pr) return keepCurve(parseCurve(pr.dataset["bPreset"]!)!);
    if (t.closest("[data-b-presets-toggle]")) return ctx.run("brushEditorPanels", { presets: !ctx.panels().presets });
    const card = t.closest<HTMLElement>("[data-b-presets] [data-brush]");
    if (card) return ctx.run("brush", { id: card.dataset["brush"] });
    const lm = t.closest<HTMLElement>("[data-b-list-menu]");
    if (lm) return ctx.listMenu(lm);
    const nb = t.closest<HTMLElement>("[data-b-new]");
    if (nb) return ctx.menu(nb, "New preset", Object.entries(ENGINE_NAMES).sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => ({ name: n, does: ["brushNew", { engine: k }] as const })));
    if (t.closest("[data-b-remove]")) return ctx.run("brushRemove");
    if (t.closest("[data-b-pad-toggle]")) return ctx.run("brushEditorPanels", { scratchpad: !ctx.padShown() });
    const fb = t.closest<HTMLElement>("[data-b-fill]");
    if (fb) return ctx.run("scratchpadFill", { with: fb.dataset["bFill"] });
    if (t.closest("[data-b-rename]")) return showRename(true);
    if (t.closest("[data-b-name-cancel]")) return showRename(false);
    if (t.closest("[data-b-name-save]")) return saveName();
    if (t.closest("[data-b-reload]")) return ctx.run("brushReload");
    if (t.closest("[data-b-save]")) return ctx.run("brushSave");
    if (t.closest("[data-b-overwrite]")) return ctx.run("brushOverwrite");
    if (t.closest("[data-b-close]")) return close();
  });
  // commands: painting.brushSettings (an option's tick in the list, a sensor's tick), painting.brushSwitches, painting.brushEditorPanels (the engine filter), painting.brushTag
  dlg.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.matches("[data-b-engine-filter]")) return ctx.run("brushEditorPanels", { engine: (el as unknown as HTMLSelectElement).value });
    if (el.matches("[data-b-tag]")) return ctx.run("brushTag", { tag: (el as unknown as HTMLSelectElement).value });
    if (el.matches("[data-b-switch]")) return ctx.run("brushSwitches", { [el.dataset["bSwitch"]!]: el.checked });
    if (el.matches("[data-b-on]")) {
      const pg = pages().find((p) => p.id === el.dataset["bOn"])!;
      if (pg.curve) {
        const o = optionOf(pg);
        o.checked = el.checked;
        putOption(pg, o);
      } else if (pg.enabledKey) {
        const set: Record<string, string> = { [pg.enabledKey]: bool(el.checked) };
        // (a masked brush turned on for the first time: the original's default round tip)
        if (pg.tipKey && el.checked && !params().has(pg.tipKey)) set[pg.tipKey] = writeTip({ tip: autoTip(), diameter: 42, spacing: 0.05, autoSpacing: false, autoSpacingCoeff: 1, brushAttrs: {}, maskAttrs: {} });
        put(set);
      }
    } else if (el.matches("[data-b-sensor-on]")) {
      const pg = page(), o = optionOf(pg), s = o.sensors.find((x) => x.id === el.dataset["bSensorOn"])!;
      s.active = el.checked;
      // (at least one sensor stays on, as the original's)
      if (!o.sensors.some((x) => x.active)) s.active = true;
      pickedSensor.set(pg.id, s.id);
      putOption(pg, o);
    }
  });
  attachPad(pad(), { pad: () => ctx.scratchpad(), style: () => ctx.padStyle(), pick: (hex) => ctx.run("colour", { hex }), drawn: () => drawPad() });
  // typing: (Escape closes it; in the name field Enter keeps the new name with painting.brushRename, Escape leaves it as it was)
  dlg.addEventListener("keydown", (e) => {
    // (in the name field: Enter saves the new name, Escape leaves it as it was)
    if (renaming && (e.target as HTMLElement).matches("[data-b-new-name]") && (e.key === "Enter" || e.key === "Escape")) {
      e.preventDefault();
      e.stopPropagation();
      return e.key === "Enter" ? saveName() : showRename(false);
    }
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    close();
  });
  const close = (): void => {
    if (dlg.open) dlg.close();
  };
  render();
  return { refresh: () => dlg.isConnected && dlg.open && render(), close, isOpen: () => dlg.isConnected && dlg.open };
}
