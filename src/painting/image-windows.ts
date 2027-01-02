/**
 * The Image menu's windows, with the original's fields, limits and links: Rotate Image, Shear Image, Offset Image, Resize Canvas and
 * Scale To New Size. They are drawn with the app's own rows and dialog; OK runs the menu's command with what was set.
 */
import { AUTHOR_FIELDS, type DocInfo, type Painting } from "./engine";
import { attachPad, type Scratchpad } from "./scratchpad";
import { SpeedSmoother } from "./smoothing";
import { drawCurve, editCurve } from "./curve-view";
import type { Curve } from "./curve";
import type { PaintingAction } from "./actions";
import type { PaintSection, PaintSetting, SettingRowsOptions } from "./tool-options";
import { FILTERS, autoFilter } from "./resample";

export interface ImageWindowCtx {
  dialog(o: { className: string; testid: string; titleId: string; html: string; /** Left open beside the work (painting goes on under it); else it holds the rest until it is closed. */ free?: true }): HTMLDialogElement;
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  run(a: PaintingAction, o?: Record<string, unknown>): void;
  icon(name: string): string;
}

/** The painting the window is about: its size and resolution (pixels per inch). */
export interface ImageFacts {
  w: number;
  h: number;
  res: number;
}

type Values = Record<string, number | string | boolean>;

// ---- units, as the original's unit managers list and convert them

/** Lengths (the original's document-aware list): its units of length, %, then px and the view's width and height in %. */
export const LENGTH_UNITS = ["mm", "pt", "in", "cm", "dm", "pi", "cc", "%", "px", "vw", "vh"] as const;
/** Image lengths: px, %, and the view's width and height in %. */
export const IMLENGTH_UNITS = ["px", "%", "vw", "vh"] as const;
/** Points in each unit (KoUnit's factors). */
const PER_POINT: Record<string, number> = { mm: 0.352777167, pt: 1, in: 0.01388888888889, cm: 0.0352777167, dm: 0.00352777167, pi: 0.083333333, cc: 0.077880997 };

/** px as a value in `unit` along an axis (`y`: the height's), for a painting of these facts. */
export function toUnit(px: number, unit: string, f: ImageFacts, y = false): number {
  if (unit === "px") return px;
  if (unit === "%") return (px * 100) / (y ? f.h : f.w);
  if (unit === "vw") return (px * 100) / f.w;
  if (unit === "vh") return (px * 100) / f.h;
  return ((px * 72) / f.res) * (PER_POINT[unit] ?? 1);
}
export const fromUnit = (v: number, unit: string, f: ImageFacts, y = false): number => v / toUnit(1, unit, f, y);
const unitOpts = (list: readonly string[]): ReadonlyArray<readonly [string, string]> => list.map((u) => [u, u] as const);
const decimals = (unit: string, n = 4): number => (unit === "px" ? 0 : n);
/** A size as it is printed (New Document's fields and cards alike): paper to a tenth (A6 is 105 mm), inches, points and picas to a hundredth. */
const printedDecimals = (unit: string): number => (unit === "px" ? 0 : unit === "mm" || unit === "cm" ? 1 : 2);
const rounded = (v: number, d: number): number => Math.round(v * 10 ** d) / 10 ** d;
const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// ---- one window

interface Form {
  title: string;
  testid: string;
  /** One width step wider (what sits side by side needs it). */
  wide?: boolean;
  /** Nothing to keep: one Close button in place of Cancel and OK. */
  closeOnly?: boolean;
  /** Its OK button's name (Create). */
  okLabel?: string;
  /** Its Cancel button's name (Close). */
  cancelLabel?: string;
  /** Rows that stay above the others while those scroll (with `side`). */
  head?(v: Values): readonly PaintSection[];
  /** A fold under the rows (Advanced Options): its name, facts read at a glance in it, and its own rows. */
  more?: { label: string; facts?: string; sections(v: Values): readonly PaintSection[] };
  /** Its rows without their groups' headings (the window gives its own). */
  noHeads?: boolean;
  /** OK or Cancel taken by a step inside the window (naming a preset): true keeps it open, its rows drawn again. */
  step?(button: "ok" | "cancel", values: Values): boolean;
  /** A list down its left side (the original's kinds of new document), the rows beside it; its clicks go to `clicked`. */
  side?: string;
  /** Left open beside the work, painting going on under it (the Tablet Tester, Color Range). */
  free?: true;
  values: Values;
  sections(v: Values): readonly PaintSection[];
  /** A change: may change other values (the rows are drawn again). */
  set?(k: string, v: number | string | boolean, values: Values): void;
  extra?(s: PaintSetting, values: Values): string;
  /** A change shown on the painting at once (the rows stay as they are, so a slider keeps its drag). */
  live?(values: Values): void;
  /** Markup over the rows (facts read at a glance). */
  above?: string;
  /** Markup under the rows (a preview), and what it does once shown. */
  below?: string;
  shown?(dlg: HTMLDialogElement, values: Values, redraw: () => void): void;
  /** A click on something of its own (a lock, a link, an anchor). */
  clicked?(el: HTMLElement, values: Values): boolean;
  ok(values: Values): void;
  /** Cancel or Escape: what it did while open taken back. */
  cancel?(): void;
}

function openForm(ctx: ImageWindowCtx, f: Form): HTMLDialogElement {
  document.querySelector<HTMLDialogElement>("dialog.pt-image-dlg")?.close();
  const v = f.values;
  const dlg = ctx.dialog({
    ...(f.free ? { free: true as const } : {}),
    className: `confirm pt-selop-dlg pt-image-dlg${f.wide ? " is-wide" : ""}${f.side ? " has-side" : ""}`,
    testid: f.testid,
    titleId: "pt-image-title",
    html: `<h2 id="pt-image-title">${f.title}</h2>${f.side ? `<div class="pt-image-split">${f.side}<div class="pt-image-main">` : ""}${f.above ?? ""}${f.head ? `<div data-i-head></div>` : ""}${f.side ? `<div class="pt-image-scroll">` : ""}<div data-i-rows></div>${f.below ?? ""}${f.more ? `<button type="button" class="ex-more" data-i-more data-view-state aria-expanded="false" aria-controls="pt-image-more">${ctx.icon("chevronDown")}<span>${f.more.label}</span></button><div class="ex-more-box" id="pt-image-more" data-i-more-box hidden>${f.more.facts ?? ""}<div data-i-more-rows></div></div>` : ""}${f.side ? "</div></div></div>" : ""}
      <div class="confirm-actions">${f.closeOnly ? `<button type="button" class="is-primary" value="cancel" data-i-cancel>Close</button>` : `<button type="button" value="cancel" data-i-cancel>${f.cancelLabel ?? "Cancel"}</button><button type="button" class="is-primary" value="ok" data-i-ok>${f.okLabel ?? "OK"}</button>`}</div>`,
  });
  const defs = new Map<string, number | string | boolean>(Object.entries(v));
  const rowsOf = (sections: (v: Values) => readonly PaintSection[]): SettingRowsOptions => ({
    sections: () => sections(v),
    namesOver: false,
    get: (k) => v[k] ?? 0,
    set: (k, x) => {
      v[k] = x;
      f.live?.(v);
      if (f.set) {
        f.set(k, x, v);
        redraw();
      }
    },
    reset: (keys) => {
      for (const s of keys) v[s.k] = defs.get(s.k) ?? s.def;
      redraw();
    },
    ...(f.extra ? { extra: (s: PaintSetting) => f.extra!(s, v) } : {}),
  });
  const rows = ctx.rows(dlg.querySelector<HTMLElement>("[data-i-rows]")!, { ...rowsOf(f.sections), ...(f.noHeads ? { noHeads: true } : {}) });
  const headRows = f.head ? ctx.rows(dlg.querySelector<HTMLElement>("[data-i-head]")!, { ...rowsOf(f.head), noHeads: true }) : null;
  // (the fold's name is its heading)
  const moreRows = f.more ? ctx.rows(dlg.querySelector<HTMLElement>("[data-i-more-rows]")!, { ...rowsOf(f.more.sections), noHeads: true }) : null;
  let shownOnce = false;
  // (built again after a change that moves other values: the rows wait while a field in them is typed in, and are made again when it is settled)
  const redraw = (): void => {
    for (const r of [headRows, rows, moreRows]) r?.build();
    if (shownOnce) f.shown?.(dlg, v, redraw);
  };
  headRows?.build();
  rows.build();
  moreRows?.build();
  f.shown?.(dlg, v, redraw);
  shownOnce = true;
  const close = (): void => dlg.close();
  const cancel = (): void => {
    if (f.step?.("cancel", v)) return redraw();
    close();
    f.cancel?.();
  };
  const ok = (): void => {
    if ((dlg.querySelector<HTMLButtonElement>("[data-i-ok]")?.disabled ?? false) || f.step?.("ok", v)) return redraw();
    close();
    f.ok(v);
  };
  // commands: painting.imageRotate, painting.imageShear, painting.imageOffset, painting.imageCanvasSize, painting.imageScale, painting.layerSplit, painting.clonesArray, painting.groupsSave, painting.docExport, painting.selectColorRange, painting.undo, painting.new, painting.newPresets (OK runs one with its settings; Color Range's Select and Deselect)
  dlg.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    if (el.closest("[data-i-cancel]")) return cancel();
    if (el.closest("[data-i-ok]")) return ok();
    const fold = el.closest<HTMLElement>("[data-i-more]");
    if (fold) {
      // (a fold: only what is shown changes)
      const open = fold.getAttribute("aria-expanded") !== "true";
      fold.setAttribute("aria-expanded", String(open));
      dlg.querySelector<HTMLElement>("[data-i-more-box]")!.hidden = !open;
      return;
    }
    if (f.clicked?.(el, v)) redraw();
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
  dlg.querySelector<HTMLInputElement>("input[type=number]")?.focus();
  return dlg;
}

const linkBtn = (ctx: ImageWindowCtx, attr: string, on: boolean, off = false): string =>
  ` <button type="button" class="layer-btn" ${attr} aria-pressed="${on}" aria-label="Keep aspect ratio" title="Keep aspect ratio"${off ? " disabled" : ""}>${ctx.icon(on ? "textLink" : "unlink")}</button>`;
const lockBtn = (ctx: ImageWindowCtx, attr: string, on: boolean, what: string): string =>
  ` <button type="button" class="layer-btn" ${attr} aria-pressed="${on}" aria-label="Lock ${what}" title="Lock ${what}">${ctx.icon(on ? "lock" : "lockOpen")}</button>`;

/** The Layer menu's Transform (`target` layers, `count` of them) or Transform All Layers, opening the Image window under its own title. */
export interface LayerWindow {
  target: string;
  all: boolean;
  count: number;
  /** Its own title and command (Scale Selection), in place of the layer ones. */
  caption?: string;
  command?: PaintingAction;
}
/** The original's title for a layer window: "Rotate Layer", "Rotate 2 Layers" (all of them: the painting's root, one). */
const layerCaption = (verb: string, l: LayerWindow): string => l.caption ?? (!l.all && l.count > 1 ? `${verb} ${l.count} Layers` : `${verb} Layer`);
const targetOf = (l?: LayerWindow): Record<string, unknown> => (l && !l.command ? { target: l.target } : {});

// ---- Rotate Image

/** Rotate Image (or Rotate Layer): Right or Left; 90, 180 or 270 degrees, or a custom angle (moving it picks Custom). */
export function openRotateImage(ctx: ImageWindowCtx, layer?: LayerWindow): void {
  openForm(ctx, {
    title: layer ? layerCaption("Rotate", layer) : "Rotate Image",
    testid: "painting-rotate-image",
    values: { direction: "right", angle: "custom", custom: 0 },
    sections: () => [
      { title: "Orientation", items: [{ k: "direction", t: "choice", label: "Orientation", opts: [["right", "Right"], ["left", "Left"]], def: "right" }] },
      { title: "Angle", items: [
        { k: "angle", t: "choice", label: "Angle", opts: [["90", "90 degrees"], ["180", "180 degrees"], ["270", "270 degrees"], ["custom", "Custom"]], def: "custom" },
        { k: "custom", t: "range", label: "Custom", min: 0, max: 360, step: 0.01, def: 0, usual: [0, 360] },
      ] },
    ],
    set: (k, _x, v) => void (k === "custom" && (v["angle"] = "custom")),
    ok: (v) => {
      const deg = v["angle"] === "custom" ? Number(v["custom"]) : Number(v["angle"]);
      ctx.run("imageRotate", { angle: v["direction"] === "left" ? -deg : deg, ...targetOf(layer) });
    },
  });
}

// ---- Export Advanced

/** What Export Advanced last kept (this session): its type and Also save, as the original keeps "AlsoSaveAsKra". */
const exportKept: Values = { type: "png", alsoSave: false };

/**
 * File › Export Advanced, as the original's export window: the file type (here in the window: there is no file dialog before it), what
 * the picture will lose in a flat file (as its warning: the layers merged, assistants, reference images, the grid) with Also save the
 * painting, the type's Options (transparency kept or filled, quality) and Resize (pixel size, linked; resolution; filter), the picture
 * flattened before it is scaled, as the original does for a one-layer file. The file goes into the library.
 */
export function openExportAdvanced(ctx: ImageWindowCtx, name: string, f: ImageFacts, loses: readonly string[]): void {
  const aspect = f.w / f.h;
  const filterOpts = (w: number, h: number): ReadonlyArray<readonly [string, string]> => [["auto", `Auto (${autoFilter({ w: f.w, h: f.h }, { w, h }).name})`], ...[...FILTERS].sort((a, b) => a.name.localeCompare(b.name)).map((x) => [x.id, x.name] as const)];
  const TYPES: ReadonlyArray<readonly [string, string]> = [["png", "PNG"], ["jpeg", "JPEG"], ["webp", "WebP"]];
  const EXT: Record<string, string> = { png: ".png", jpeg: ".jpg", webp: ".webp" };
  // (the file it makes, named as it will be: its extension follows the type chosen)
  const file = `<p class="pt-export-file"><span>${esc(name)}</span><span data-ext></span></p>`;
  const lost = loses.length ? `<div class="pt-loses-note"><b>A flat picture loses:</b><ul class="pt-loses">${loses.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></div>` : "";
  openForm(ctx, {
    title: "Export Advanced",
    testid: "painting-export",
    values: { ...exportKept, quality: 80, alpha: true, background: "#ffffff", w: f.w, h: f.h, keep: true, res: rounded(f.res, 2), filter: "auto" },
    above: file + lost,
    sections: (v) => {
      const type = String(v["type"]), fill = type === "jpeg" || v["alpha"] === false;
      return [
        { title: "File", items: [
          { k: "type", t: "choice", label: "Type", opts: TYPES, def: "png" } as PaintSetting,
          ...(loses.length ? [{ k: "alsoSave", t: "toggle", label: "Also save painting", def: false, tip: "The painting saved too, with its layers" } as PaintSetting] : []),
        ] },
        { title: "Picture", items: [
          ...(type === "jpeg" ? [] : [{ k: "alpha", t: "toggle", label: "Keep transparency", def: true, tip: "Store alpha channel; off: filled with the colour below" } as PaintSetting]),
          ...(type === "png" ? [] : [{ k: "quality", t: "range", label: "Quality", min: 0, max: 100, step: 1, def: 80, usual: [0, 100] } as PaintSetting]),
          ...(fill ? [{ k: "background", t: "colour", label: "Fill colour", def: "#ffffff", tip: "Transparent pixel fill colour" } as PaintSetting] : []),
        ] },
        { title: "Size", items: [
          { k: "w", t: "range", label: "Width", min: 1, max: 90000, step: 1, def: f.w, usual: [1, f.w * 2], field: true, tip: "Pixels" } as PaintSetting,
          { k: "h", t: "range", label: "Height", min: 1, max: 90000, step: 1, def: f.h, usual: [1, f.h * 2], field: true, tip: "Pixels" } as PaintSetting,
          ...(type === "png" ? [{ k: "res", t: "range", label: "Resolution", min: 1, max: 10000, step: 0.01, def: rounded(f.res, 2), usual: [72, 600], field: true, tip: "Pixels per inch, kept in the PNG file" } as PaintSetting] : []),
          { k: "filter", t: "choice", label: "Filter", opts: filterOpts(Number(v["w"]), Number(v["h"])), def: "auto", dropdown: true, tip: "How the picture is resized" } as PaintSetting,
        ] },
      ];
    },
    // (width and height linked as the other image windows link them: the link beside Width)
    extra: (s, v) => (s.k === "w" ? linkBtn(ctx, "data-ex-link", v["keep"] === true) : ""),
    set: (k, x, v) => {
      if (!v["keep"]) return;
      if (k === "w") v["h"] = Math.max(1, Math.round(Number(x) / aspect));
      if (k === "h") v["w"] = Math.max(1, Math.round(Number(x) * aspect));
    },
    shown: (dlg, v) => void (dlg.querySelector("[data-ext]")!.textContent = EXT[String(v["type"])] ?? ""),
    clicked: (el, v) => {
      if (!el.closest("[data-ex-link]")) return false;
      v["keep"] = v["keep"] !== true;
      if (v["keep"]) v["h"] = Math.max(1, Math.round(Number(v["w"]) / aspect));
      return true;
    },
    ok: (v) => {
      exportKept["type"] = v["type"]!;
      exportKept["alsoSave"] = v["alsoSave"] === true;
      const w = Math.round(Number(v["w"])), h = Math.round(Number(v["h"]));
      const filter = v["filter"] === "auto" ? autoFilter({ w: f.w, h: f.h }, { w, h }).id : String(v["filter"]);
      ctx.run("docExport", { name, type: v["type"], quality: v["quality"], background: v["background"], alpha: v["type"] === "jpeg" ? false : v["alpha"] !== false, width: w, height: h, filter, ...(v["type"] === "png" ? { resolution: Number(v["res"]) } : {}), alsoSave: loses.length > 0 && v["alsoSave"] === true });
    },
  });
}

// ---- Save Group Layers

/** Layer › Import/Export › Save Group Layers, as the original's window: its two switches (the files go into the library). */
export function openSaveGroups(ctx: ImageWindowCtx, name: string): void {
  openForm(ctx, {
    title: "Save Group Layers",
    testid: "painting-save-groups",
    values: { invisible: false, topOnly: true },
    sections: () => [{ title: `Files named ${name}_<group>.png`, items: [{ k: "invisible", t: "toggle", label: "Convert Invisible Groups", def: false }, { k: "topOnly", t: "toggle", label: "Export Only Toplevel Groups", def: true }] }],
    ok: (v) => ctx.run("groupsSave", { name, invisible: v["invisible"] === true, topOnly: v["topOnly"] !== false }),
  });
}

/** Export Layers, as the original's script: each layer as a file of its own, its options as the original's window has them. */
export function openExportLayers(ctx: ImageWindowCtx, name: string): void {
  openForm(ctx, {
    title: "Export Layers",
    testid: "painting-export-layers",
    values: { type: "jpeg", filters: false, groupAsLayer: false, ignoreInvisible: false, trim: false, prefix: false },
    sections: () => [{ title: `Files named ${name} - <group> - <layer>`, items: [
      { k: "filters", t: "toggle", label: "Export filter layers", def: false },
      { k: "groupAsLayer", t: "toggle", label: "Group as layer", def: false },
      { k: "ignoreInvisible", t: "toggle", label: "Ignore invisible layers", def: false },
      { k: "trim", t: "toggle", label: "Adjust to content", def: false, tip: "Adjust export size to layer content" },
      { k: "prefix", t: "toggle", label: "Incrementing prefix", def: false, tip: "Add incrementing prefix" },
      { k: "type", t: "choice", label: "Images extensions", opts: [["jpeg", "JPEG"], ["png", "PNG"]], def: "jpeg" },
    ] }],
    ok: (v) => ctx.run("layersExport", { type: v["type"] === "png" ? "png" : "jpeg", filters: v["filters"] === true, groupAsLayer: v["groupAsLayer"] === true, ignoreInvisible: v["ignoreInvisible"] === true, trim: v["trim"] === true, prefix: v["prefix"] === true }),
  });
}

// ---- Save New Brush Preset

/**
 * The brush editor's Save New Brush Preset, as the original's: the name, and its thumbnail painted in the area with the brush in use (the
 * middle button moves it, the right one picks a colour), or loaded from the brush's own picture, the scratchpad's marked square or an
 * image file, or cleared to white. (The original's icon library is its own pictures, not offered here.)
 */
export function openSavePreset(ctx: ImageWindowCtx, o: { name: string; existing: CanvasImageSource & { width: number; height: number }; scratchpad(): CanvasImageSource & { width: number; height: number }; pad: Scratchpad; style(): Parameters<Painting["begin"]>[0]; pick(hex: string): void }): void {
  const T = 200, sp = o.pad;
  sp.panX = sp.panY = 0;
  sp.scale = 1;
  sp.fillColour("#ffffff");
  sp.fillWhole(o.existing, T, T);
  let view: HTMLCanvasElement | null = null;
  const draw = (): void => void (view && sp.draw(view, false));
  openForm(ctx, {
    title: "Save New Brush Preset",
    testid: "painting-save-preset",
    wide: true,
    values: { name: o.name },
    sections: () => [{ title: "", items: [{ k: "name", t: "text", label: "Brush Name", def: o.name, max: 120 }] }],
    below: `<div class="pt-thumb-edit"><canvas class="pt-brush-pad is-checker" data-thumb width="${T}" height="${T}" aria-label="Paint in this area" title="Paint in this area"></canvas>
      <div class="pt-thumb-btns"><button type="button" data-thumb-existing>Load Existing Thumbnail</button>
      <button type="button" data-thumb-scratch>Load Scratchpad Thumbnail</button><button type="button" data-thumb-file>Load Image</button>
      <button type="button" data-thumb-clear>Clear Thumbnail</button><input type="file" accept="image/*" data-thumb-input hidden></div></div>`,
    shown: (dlg) => {
      if (view) return;
      view = dlg.querySelector<HTMLCanvasElement>("[data-thumb]")!;
      attachPad(view, { pad: () => sp, style: o.style, pick: o.pick, drawn: draw });
      const input = dlg.querySelector<HTMLInputElement>("[data-thumb-input]")!;
      // view-state: (an image file read into the thumbnail area; nothing is kept until Save)
      input.addEventListener("change", () => {
        const f = input.files?.[0];
        if (!f) return;
        void createImageBitmap(f).then((bmp) => (sp.fillWhole(bmp, T, T), bmp.close(), draw())).catch(() => undefined);
        input.value = "";
      });
      draw();
    },
    clicked: (el) => {
      if (el.closest("[data-thumb-existing]")) sp.fillWhole(o.existing, T, T);
      else if (el.closest("[data-thumb-scratch]")) sp.fillWhole(o.scratchpad(), T, T);
      else if (el.closest("[data-thumb-clear]")) sp.fillColour("#ffffff");
      else if (el.closest("[data-thumb-file]")) el.closest(".pt-thumb-edit")!.querySelector<HTMLInputElement>("[data-thumb-input]")!.click();
      else return false;
      draw();
      return false;
    },
    ok: (v) => {
      const out = document.createElement("canvas");
      out.width = out.height = T;
      out.getContext("2d")!.drawImage(sp.p.comp as CanvasImageSource, 0, 0, T, T, 0, 0, T, T);
      ctx.run("brushSave", { name: String(v["name"] ?? "").trim() || o.name, icon: out.toDataURL("image/png") });
    },
  });
}

// ---- Tablet Tester

/**
 * Settings › Tablet Tester, as the original's: a grid to draw on, the mouse's line red and the pen's blue, and a log of what each
 * reports (place, buttons, pressure, tilt and the pen speed the brushes see).
 */
/**
 * Tablet Settings, as the original's page of that name: the pressure curve every brush's pressure goes through first (each brush's own
 * curves are in the brush editor). Its points are kept as they are let go (`keep`), Reset puts the straight line back.
 */
/**
 * The timelapse's Export window, as the original's Recorder export: a video or a GIF, its pictures a second, the finished painting shown
 * first and held at the end, its longest side (0: as recorded) and the Library folder it goes to. The film's length is shown as it is set.
 */
export function openTimelapseExport(ctx: ImageWindowCtx, kept: { format: string; fps: number; first: number; last: number; size: number; folder: string }, pictures: number): void {
  const length = (v: Values): string => `${pictures} ${pictures === 1 ? "picture" : "pictures"}: a film of ${(pictures / Number(v["fps"]) + Number(v["first"]) + Number(v["last"])).toFixed(1)} s`;
  openForm(ctx, {
    title: "Export timelapse",
    testid: "painting-timelapse-export",
    values: { ...kept },
    sections: (v) => [
      { title: length(v), items: [
        { k: "format", t: "choice", label: "Format", opts: [["video", "Video"], ["gif", "GIF"]], def: "video" } as PaintSetting,
        { k: "fps", t: "range", label: "Frame rate", min: 1, max: 60, step: 1, def: 30, usual: [1, 60], tip: "Pictures a second" } as PaintSetting,
        { k: "first", t: "range", label: "Result first", min: 0, max: 20, step: 0.5, def: 2, usual: [0, 10], tip: "Seconds the finished painting is shown first" } as PaintSetting,
        { k: "last", t: "range", label: "Hold the end", min: 0, max: 20, step: 0.5, def: 5, usual: [0, 10], tip: "Seconds the finished painting stays at the end" } as PaintSetting,
        { k: "size", t: "range", label: "Longest side", min: 0, max: 4096, step: 1, def: 0, usual: [0, 1920], tip: "In px; 0: as recorded (a GIF without it: under 2 MB)" } as PaintSetting,
        { k: "folder", t: "text", label: "Library folder", def: kept.folder, max: 60 } as PaintSetting,
      ] },
    ],
    // (the length in the heading follows the values)
    set: () => undefined,
    ok: (v) => ctx.run("exportTimelapse", { format: v["format"], fps: Number(v["fps"]), first: Number(v["first"]), last: Number(v["last"]), size: Number(v["size"]), folder: String(v["folder"]) }),
  });
}

export function openTabletSettings(ctx: ImageWindowCtx, curve: { get(): Curve; keep(points: Curve): void; reset(): void }): void {
  const dlg = openForm(ctx, {
    title: "Tablet Settings",
    testid: "painting-tablet-settings",
    closeOnly: true,
    values: {},
    sections: () => [],
    above: `<div class="pt-curve-box"><div class="pt-curve-head"><span>Input pressure global curve</span><button type="button" class="pt-btn" data-curve-reset aria-label="Reset the pressure curve" title="Reset the pressure curve">${ctx.icon("rotateCcw")}</button></div>
      <canvas class="pt-curve" data-curve width="240" height="160" aria-label="Pressure curve: drag a point. Light pressure on the left, full on the right; up is more size and paint."></canvas></div>`,
    clicked: (el) => {
      if (el.closest("[data-curve-reset]")) {
        curve.reset();
        show();
      }
      return false;
    },
    ok: () => undefined,
  });
  const c = dlg.querySelector<HTMLCanvasElement>("[data-curve]")!;
  const show = (): void => drawCurve(c, curve.get());
  editCurve(dlg, "[data-curve]", () => curve.get(), drawCurve, (points) => curve.keep(points));
  // (drawn again at its shown size: once laid out, and as the window is sized)
  new ResizeObserver(show).observe(c);
}

export function openTabletTester(ctx: ImageWindowCtx): void {
  const W = 500, H = 200;
  const dlg = openForm(ctx, {
    title: "Tablet Tester",
    testid: "painting-tablet-tester",
    wide: true,
    closeOnly: true,
    free: true,
    values: {},
    sections: () => [],
    above: `<div class="pt-tablet-test"><canvas width="${W}" height="${H}" data-tt-pad aria-label="Draw here"></canvas>
      <textarea readonly rows="8" data-tt-log aria-label="What the pen reports"></textarea>
      <div class="pt-thumb-btns"><button type="button" data-tt-clear>Clear</button></div></div>`,
    clicked: (el) => {
      if (el.closest("[data-tt-clear]")) {
        log.value = "";
        lines.length = 0;
        mouse = [];
        pen = [];
        draw();
      }
      return false;
    },
    ok: () => undefined,
  });
  const pad = dlg.querySelector<HTMLCanvasElement>("[data-tt-pad]")!, g = pad.getContext("2d")!;
  const log = dlg.querySelector<HTMLTextAreaElement>("[data-tt-log]")!;
  const lines = ["## Legend:", "# X,Y - event coordinate", "# B - buttons pressed", "# P - pressure", "# TX,TY - tilt", "# S - speed", ""];
  let mouse: Array<[number, number]> = [], pen: Array<[number, number]> = [];
  const speed = new SpeedSmoother();
  const line = (pts: Array<[number, number]>, colour: string, width: number): void => {
    if (pts.length < 2) return;
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };
  const draw = (): void => {
    g.fillStyle = "rgb(200,200,200)";
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgb(128,128,128)";
    g.lineWidth = 1;
    g.beginPath();
    for (let i = W / 8; i < W; i += W / 8) g.moveTo(Math.round(i) + 0.5, 0), g.lineTo(Math.round(i) + 0.5, H);
    for (let i = H / 8; i < H; i += H / 8) g.moveTo(0, Math.round(i) + 0.5), g.lineTo(W, Math.round(i) + 0.5);
    g.stroke();
    line(mouse, "red", 3);
    line(pen, "blue", 2);
  };
  const report = (t: string): void => {
    lines.push(t);
    if (lines.length > 500) lines.splice(0, lines.length - 500);
    log.value = lines.join("\n");
    log.scrollTop = log.scrollHeight;
  };
  const at = (e: PointerEvent): [number, number] => {
    const r = pad.getBoundingClientRect();
    return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height];
  };
  const seen = (e: PointerEvent): void => {
    const [x, y] = at(e), down = e.buttons !== 0, kind = e.type === "pointerdown" ? "press" : e.type === "pointerup" ? "release" : "move";
    if (e.type === "pointerdown") {
      pad.setPointerCapture(e.pointerId);
      speed.clear();
      if (e.pointerType === "pen") pen = [];
      else mouse = [];
    }
    const s = speed.next(x, y, e.timeStamp);
    if (e.pointerType === "pen") {
      report(`Stylus ${kind} X=${x.toFixed(2)} Y=${y.toFixed(2)} B=${e.buttons} P=${(e.pressure * 100).toFixed(1)}% TX=${e.tiltX} TY=${e.tiltY} S=${s.toFixed(1)}${kind === "move" ? (down ? " (DRAW)" : " (HOVER)") : ""} ID=${e.pointerId} HELD=${pad.hasPointerCapture(e.pointerId) ? "yes" : "no"}`);
      if (kind === "move" && down) pen.push([x, y]);
    } else if (kind === "release") report(`${e.pointerType === "touch" ? "Touch" : "Mouse"} release`);
    else if (down) {
      report(`${e.pointerType === "touch" ? "Touch" : "Mouse"} ${kind} X=${Math.round(x)} Y=${Math.round(y)} B=${e.buttons} S=${s.toFixed(1)} ID=${e.pointerId} HELD=${pad.hasPointerCapture(e.pointerId) ? "yes" : "no"}`);
      if (kind === "move") mouse.push([x, y]);
    }
    if (kind !== "release" || e.pointerType === "pen") draw();
  };
  // view-state: the tester only draws its own lines and writes its log (nothing of the painting changes)
  for (const t of ["pointerdown", "pointermove", "pointerup"]) pad.addEventListener(t, seen as EventListener);
  // view-state: a pen brought near or taken away is written in the log, as the original's
  pad.addEventListener("pointerover", (e) => e.pointerType === "pen" && report("Pen tip brought near"));
  // view-state: (as above)
  pad.addEventListener("pointerout", (e) => e.pointerType === "pen" && report("Pen tip taken away"));
  log.value = lines.join("\n");
  draw();
}

// ---- Configure Cumulative Undo

/** The Undo History panel's Configure Cumulative Undo, as the original's: when older strokes are merged (times in seconds here, ms kept). */
export function openCumulativeUndo(ctx: ImageWindowCtx, now: { timeout: number; exclude: number; separation: number; duration: number }): void {
  openForm(ctx, {
    title: "Configure Cumulative Undo",
    testid: "painting-cumulative-undo",
    values: { wait: now.timeout / 1000, exclude: now.exclude, interval: now.separation / 1000, duration: now.duration / 1000 },
    sections: () => [
      {
        title: "",
        items: [
          { k: "wait", t: "range", label: "Wait to merge", tip: "Wait before merging strokes: strokes older than this may be merged (seconds)", min: 3, max: 600, step: 0.1, def: 5, usual: [3, 60] },
          { k: "exclude", t: "range", label: "Keep newest", tip: "Exclude last strokes from merge: the newest strokes always stay steps of their own", min: 1, max: 1000, step: 1, def: 10, usual: [1, 100] },
          { k: "interval", t: "range", label: "Group gap", tip: "Max interval of grouped strokes: strokes further apart than this are never merged (seconds)", min: 0.3, max: 60, step: 0.1, def: 1, usual: [0.3, 10] },
          { k: "duration", t: "range", label: "Group length", tip: "Max group duration: a merged step lasts no longer than this (seconds)", min: 0.3, max: 600, step: 0.1, def: 5, usual: [0.3, 60] },
        ],
      },
    ],
    ok: (v) => ctx.run("cumulativeUndo", { wait: v["wait"], exclude: v["exclude"], interval: v["interval"], duration: v["duration"] }),
  });
}

// ---- Create Clones Array

/**
 * Layer › Split › Clones Array, as the original's: columns and rows before and after the layer, each step's offset as X and Y or as a
 * distance and angle (one follows the other), and Column Preference (offered only when there are some before).
 */
export function openClonesArray(ctx: ImageWindowCtx, size: { w: number; h: number }): void {
  const polar = (x: number, y: number): [number, number] => [Math.round(Math.hypot(x, y) * 100) / 100, Math.round((Math.atan2(y, x) * 180) / Math.PI * 100) / 100];
  const [cd, ca] = polar(size.w, 0), [rd, ra] = polar(0, size.h);
  const count = (k: string, label: string, def: number, min: number): PaintSetting => ({ k, t: "range", label, min, max: 99, step: 1, def, usual: [min, 10] });
  const px = (k: string, label: string, def: number): PaintSetting => ({ k, t: "range", label, min: -10000, max: 10000, step: 1, def, usual: [-500, 500], exp: 3 });
  openForm(ctx, {
    title: "Create Clones Array",
    testid: "painting-clones-array",
    values: { negCols: 0, posCols: 2, colX: size.w, colY: 0, colDist: cd, colAngle: ca, negRows: 0, posRows: 2, rowX: 0, rowY: size.h, rowDist: rd, rowAngle: ra, columnsFirst: false },
    sections: (v) => [
      { title: "Columns", items: [count("negCols", "Columns: - Elements", 0, 0), count("posCols", "Columns: + Elements", 2, 1), px("colX", "Column X offset", size.w), px("colY", "Column Y offset", 0), { k: "colDist", t: "range", label: "Column distance", min: 0, max: 10000, step: 0.01, def: cd, usual: [0, 500], exp: 3 }, { k: "colAngle", t: "range", label: "Column angle", min: -360, max: 360, step: 0.01, def: ca, usual: [-180, 180] }] },
      { title: "Rows", items: [count("negRows", "Rows: - Elements", 0, 0), count("posRows", "Rows: + Elements", 2, 1), px("rowX", "Row X offset", 0), px("rowY", "Row Y offset", size.h), { k: "rowDist", t: "range", label: "Row distance", min: 0, max: 10000, step: 0.01, def: rd, usual: [0, 500], exp: 3 }, { k: "rowAngle", t: "range", label: "Row angle", min: -360, max: 360, step: 0.01, def: ra, usual: [-180, 180] }] },
      ...(Number(v["negCols"]) > 0 || Number(v["negRows"]) > 0 ? [{ title: "Order", items: [{ k: "columnsFirst", t: "toggle", label: "Column Preference", def: false } as PaintSetting] }] : []),
    ],
    // (X and Y set the distance and angle, and the other way round, as the original's)
    set: (k, _x, v) => {
      for (const s of ["col", "row"] as const) {
        if (k === `${s}X` || k === `${s}Y`) [v[`${s}Dist`], v[`${s}Angle`]] = polar(Number(v[`${s}X`]), Number(v[`${s}Y`]));
        if (k === `${s}Dist` || k === `${s}Angle`) {
          const d = Number(v[`${s}Dist`]), a = (Number(v[`${s}Angle`]) * Math.PI) / 180;
          v[`${s}X`] = Math.round(d * Math.cos(a));
          v[`${s}Y`] = Math.round(d * Math.sin(a));
        }
      }
    },
    ok: (v) => ctx.run("clonesArray", { negCols: v["negCols"], posCols: v["posCols"], negRows: v["negRows"], posRows: v["posRows"], colX: v["colX"], colY: v["colY"], rowX: v["rowX"], rowY: v["rowY"], columnsFirst: v["columnsFirst"] === true }),
  });
}

// ---- Split Layer

/** What Split Layer last kept (this session), as the original keeps its window's state; its defaults the original's. */
const splitKept: Values = { mode: "layers", fuzziness: 20, group: true, separate: false, alphaLock: true, hideOriginal: false, sort: true, disregardOpacity: true };

/** Layer › Split › Split Layer: into layers or local selection masks, the layer options shown only for layers. */
export function openSplitLayer(ctx: ImageWindowCtx): void {
  openForm(ctx, {
    title: "Split Layer",
    testid: "painting-split-layer",
    values: { ...splitKept },
    above: `<p>Creates a new layer for every colour in the active layer. Names come from the Palette panel's palette.</p>`,
    sections: (v) => [{ title: "Split Layer", items: [
      { k: "mode", t: "choice", label: "Mode", opts: [["layers", "Split Into Layers"], ["masks", "Split Into Local Selection Masks"]], def: "layers", dropdown: true },
      ...(v["mode"] === "masks" ? [] : [
        { k: "group", t: "toggle", label: "Put all new layers in a group layer", def: true },
        { k: "separate", t: "toggle", label: "Put every layer in its own, separate group layer", def: false },
        { k: "alphaLock", t: "toggle", label: "Alpha-lock every new layer", def: true },
        { k: "hideOriginal", t: "toggle", label: "Hide the original layer", def: false },
      ] as PaintSetting[]),
      { k: "sort", t: "toggle", label: "Sort layers by amount of non-transparent pixels", def: true },
      { k: "disregardOpacity", t: "toggle", label: "Disregard opacity", def: true },
      { k: "fuzziness", t: "range", label: "Fuzziness", min: 0, max: 200, step: 1, def: 20, usual: [0, 200] },
    ] }],
    set: () => undefined,
    ok: (v) => {
      Object.assign(splitKept, v);
      const { mode, ...rest } = v;
      ctx.run("layerSplit", { ...rest, masks: mode === "masks", fuzziness: Math.round(Number(v["fuzziness"])) });
    },
  });
}

// ---- Color Range

/**
 * Select › Color Range, as the original's: the range, its fuzziness (0 to 200), Invert, Add or Subtract; **Select** adds a step at
 * once and **Deselect** takes the last back; Cancel takes them all back, OK keeps them (and selects once when nothing was).
 */
export function openColorRange(ctx: ImageWindowCtx, names: ReadonlyArray<readonly [string, string]>): void {
  let made = 0;
  const pick = (v: Values): void => {
    made++;
    ctx.run("selectColorRange", { range: v["range"], fuzziness: Math.round(Number(v["fuzziness"])), invert: v["invert"] === true, mode: v["mode"] });
  };
  let deselect: HTMLButtonElement | null = null;
  openForm(ctx, {
    title: "Colour Range",
    testid: "painting-color-range",
    free: true,
    values: { range: "reds", fuzziness: 100, invert: false, mode: "add" },
    sections: () => [{ title: "Colour Range", items: [
      { k: "range", t: "choice", label: "Select", opts: names, def: "reds", dropdown: true },
      { k: "fuzziness", t: "range", label: "Fuzziness", min: 0, max: 200, step: 10, def: 100, usual: [0, 200] },
      { k: "mode", t: "choice", label: "Selection mode", opts: [["add", "Add"], ["subtract", "Subtract"]], def: "add" },
      { k: "invert", t: "toggle", label: "Invert", def: false },
    ] }],
    below: `<div class="confirm-actions pt-image-more"><button type="button" data-i-select>Select</button><button type="button" data-i-deselect disabled title="Take back the last Select">Deselect</button></div>`,
    shown: (dlg) => void (deselect = dlg.querySelector<HTMLButtonElement>("[data-i-deselect]")),
    clicked: (el, v) => {
      if (el.closest("[data-i-select]")) pick(v);
      else if (el.closest("[data-i-deselect]") && made > 0) (made--, ctx.run("undo"));
      else return false;
      if (deselect) deselect.disabled = made === 0;
      return false;
    },
    ok: (v) => void (made === 0 && pick(v)),
    cancel: () => {
      for (; made > 0; made--) ctx.run("undo");
    },
  });
}

// ---- Shear Image

export function openShearImage(ctx: ImageWindowCtx, layer?: LayerWindow): void {
  openForm(ctx, {
    title: layer ? layerCaption("Shear", layer) : "Shear Image",
    testid: "painting-shear-image",
    values: { x: 0, y: 0 },
    sections: () => [{ title: "Shear Image", items: [
      { k: "x", t: "range", label: "Shear angle X", min: -45, max: 45, step: 1, def: 0, usual: [-45, 45] },
      { k: "y", t: "range", label: "Shear angle Y", min: -45, max: 45, step: 1, def: 0, usual: [-45, 45] },
    ] }],
    ok: (v) => ctx.run("imageShear", { x: Math.trunc(Number(v["x"])), y: Math.trunc(Number(v["y"])), ...targetOf(layer) }),
  });
}

// ---- Offset Image

/** Units kept between openings, as the original keeps them in its settings. */
const keptUnits: Record<string, string> = {};

/** Offset Image: X and Y (from 0, in a unit), opening at half the box's size; "Offset by x/2, y/2" puts them back there. */
export function openOffsetImage(ctx: ImageWindowCtx, f: ImageFacts, box: { w: number; h: number }, layer?: LayerWindow): void {
  const half = (): Values => ({ x: Math.trunc(box.w / 2), y: Math.trunc(box.h / 2) });
  const v: Values = { ...half(), xUnit: keptUnits["offX"] ?? "px", yUnit: keptUnits["offY"] ?? "px" };
  // (values are kept in px: shown in their units)
  const px = { x: Number(v["x"]), y: Number(v["y"]) };
  const shownIn = (): void => {
    v["x"] = rounded(toUnit(px.x, String(v["xUnit"]), f), decimals(String(v["xUnit"])));
    v["y"] = rounded(toUnit(px.y, String(v["yUnit"]), f, true), decimals(String(v["yUnit"])));
  };
  openForm(ctx, {
    title: layer ? layerCaption("Offset", layer) : "Offset Image",
    testid: "painting-offset-image",
    values: v,
    sections: (vv) => [{ title: "Offset", items: [
      { k: "x", t: "range", label: "X", min: 0, max: Math.max(1, toUnit(100000, String(vv["xUnit"]), f)), step: vv["xUnit"] === "px" ? 1 : 0.0001, def: toUnit(Math.trunc(box.w / 2), String(vv["xUnit"]), f), usual: [0, toUnit(box.w, String(vv["xUnit"]), f)] },
      { k: "xUnit", t: "choice", label: "X unit", opts: unitOpts(LENGTH_UNITS), def: "px", dropdown: true },
      { k: "y", t: "range", label: "Y", min: 0, max: Math.max(1, toUnit(100000, String(vv["yUnit"]), f, true)), step: vv["yUnit"] === "px" ? 1 : 0.0001, def: toUnit(Math.trunc(box.h / 2), String(vv["yUnit"]), f, true), usual: [0, toUnit(box.h, String(vv["yUnit"]), f, true)] },
      { k: "yUnit", t: "choice", label: "Y unit", opts: unitOpts(LENGTH_UNITS), def: "px", dropdown: true },
    ] }],
    set: (k, x, vv) => {
      if (k === "x") px.x = fromUnit(Number(x), String(vv["xUnit"]), f);
      else if (k === "y") px.y = fromUnit(Number(x), String(vv["yUnit"]), f, true);
      else shownIn();
    },
    below: `<div class="confirm-actions pt-image-more"><button type="button" data-i-middle title="Offset by x/2, y/2">Half the size</button></div>`,
    clicked: (el) => {
      if (!el.closest("[data-i-middle]")) return false;
      Object.assign(px, half());
      shownIn();
      return true;
    },
    ok: (vv) => {
      keptUnits["offX"] = String(vv["xUnit"]);
      keptUnits["offY"] = String(vv["yUnit"]);
      ctx.run("imageOffset", { x: Math.round(px.x), y: Math.round(px.y), ...targetOf(layer) });
    },
  });
}

// ---- Resize Canvas

/** The anchors, numbered as the original's (north-west 0 … south-east 8). */
const ANCHORS = ["Top left", "Top", "Top right", "Left", "Centre", "Right", "Bottom left", "Bottom", "Bottom right"];

/**
 * Resize Canvas: the new width and height (kept in proportion when Constrain proportions is on), the offset of what is there (each
 * can be locked), an anchor that places it, and a picture of the canvas and the painting in it that can be dragged.
 */
export function openResizeCanvas(ctx: ImageWindowCtx, f: ImageFacts): void {
  const st = { w: f.w, h: f.h, x: 0, y: 0, anchor: 4 as number | -1, keep: keptUnits["canvasKeep"] === "1", lockX: false, lockY: false };
  const aspect = f.w / f.h;
  const v: Values = { wUnit: keptUnits["cvW"] ?? "px", hUnit: keptUnits["cvH"] ?? "px", xUnit: keptUnits["cvX"] ?? "px", yUnit: keptUnits["cvY"] ?? "px", constrain: st.keep };
  const expected = (id: number): [number, number] => [(st.w - f.w) * (id % 3) * 0.5, (st.h - f.h) * Math.trunc(id / 3) * 0.5];
  const anchorFits = (): void => {
    if (st.anchor < 0) return;
    const [ex, ey] = expected(st.anchor);
    if (Math.round(ex) !== st.x || Math.round(ey) !== st.y) st.anchor = -1;
  };
  const place = (id: number): void => {
    st.anchor = id;
    const [ex, ey] = expected(id);
    st.x = Math.round(ex);
    st.y = Math.round(ey);
  };
  const shown = (): void => {
    const d = (u: string): number => decimals(u);
    v["w"] = rounded(toUnit(st.w, String(v["wUnit"]), f), d(String(v["wUnit"])));
    v["h"] = rounded(toUnit(st.h, String(v["hUnit"]), f, true), d(String(v["hUnit"])));
    v["x"] = rounded(toUnit(st.x, String(v["xUnit"]), f), d(String(v["xUnit"])));
    v["y"] = rounded(toUnit(st.y, String(v["yUnit"]), f, true), d(String(v["yUnit"])));
    v["constrain"] = st.keep;
  };
  shown();
  const big = 100000;
  const range = (k: string, label: string, unit: string, y: boolean, min: number): PaintSetting => ({ k, t: "range", label, min: toUnit(min, unit, f, y), max: toUnit(big, unit, f, y), step: unit === "px" ? 1 : 0.0001, def: Number(v[k]), usual: [toUnit(min, unit, f, y), toUnit((y ? f.h : f.w) * 2, unit, f, y)] });
  const unit = (k: string, label: string): PaintSetting => ({ k, t: "choice", label, opts: unitOpts(LENGTH_UNITS), def: "px", dropdown: true });
  openForm(ctx, {
    title: "Resize Canvas",
    testid: "painting-resize-canvas",
    values: v,
    sections: (vv) => [
      { title: "New Size", items: [range("w", "Width", String(vv["wUnit"]), false, 1), unit("wUnit", "Width unit"), range("h", "Height", String(vv["hUnit"]), true, 1), unit("hUnit", "Height unit"), { k: "constrain", t: "toggle", label: "Constrain proportions", def: false, tip: "Constrain aspect ratio" }] },
      { title: "Offset", items: [range("x", "X", String(vv["xUnit"]), false, -big), unit("xUnit", "X unit"), range("y", "Y", String(vv["yUnit"]), true, -big), unit("yUnit", "Y unit")] },
    ],
    extra: (s) => (s.k === "w" ? linkBtn(ctx, "data-cv-link", st.keep) : s.k === "x" ? lockBtn(ctx, "data-cv-lock=x", st.lockX, "the X offset") : s.k === "y" ? lockBtn(ctx, "data-cv-lock=y", st.lockY, "the Y offset") : ""),
    set: (k, x, vv) => {
      const n = Number(x);
      if (k === "w") {
        st.w = Math.round(fromUnit(n, String(vv["wUnit"]), f));
        if (st.keep) st.h = Math.round(st.w / aspect);
        if (st.anchor >= 0) place(st.anchor);
      } else if (k === "h") {
        st.h = Math.round(fromUnit(n, String(vv["hUnit"]), f, true));
        if (st.keep) st.w = Math.round(st.h * aspect);
        if (st.anchor >= 0) place(st.anchor);
      } else if (k === "x") {
        if (!st.lockX) st.x = Math.round(fromUnit(n, String(vv["xUnit"]), f));
        anchorFits();
      } else if (k === "y") {
        if (!st.lockY) st.y = Math.round(fromUnit(n, String(vv["yUnit"]), f, true));
        anchorFits();
      } else if (k === "constrain") keepAspect(x === true);
      shown();
    },
    below: `<div class="pt-canvas-size"><div class="pt-anchors" role="group" aria-label="Anchor">${ANCHORS.map((a, i) => `<button type="button" class="layer-btn" data-cv-anchor="${i}" aria-label="${a}" title="${a}"></button>`).join("")}</div><canvas class="pt-canvas-preview" data-cv-preview width="200" height="150" aria-label="The canvas and the painting in it: drag to place the painting"></canvas></div>`,
    shown: (dlg, _vv, redraw) => {
      for (const b of dlg.querySelectorAll<HTMLButtonElement>("[data-cv-anchor]")) b.setAttribute("aria-pressed", String(Number(b.dataset["cvAnchor"]) === st.anchor));
      const cv = dlg.querySelector<HTMLCanvasElement>("[data-cv-preview]")!;
      drawPreview(cv);
      if (cv.dataset["wired"]) return;
      cv.dataset["wired"] = "1";
      // view-state: the preview's drag sets the offset fields (OK runs the command)
      cv.addEventListener("pointerdown", (e) => {
        const k = scaleOf(cv), from = { x: e.clientX, y: e.clientY, sx: st.x, sy: st.y };
        cv.setPointerCapture(e.pointerId);
        const move = (m: PointerEvent): void => {
          if (!st.lockX) st.x = Math.round(from.sx + (m.clientX - from.x) / k);
          if (!st.lockY) st.y = Math.round(from.sy + (m.clientY - from.y) / k);
          anchorFits();
          shown();
          redraw();
        };
        const up = (): void => void (cv.removeEventListener("pointermove", move), cv.removeEventListener("pointerup", up));
        // view-state: (the drag moves the fields; nothing runs until OK)
        cv.addEventListener("pointermove", move);
        // view-state: (the drag ends)
        cv.addEventListener("pointerup", up);
      });
    },
    clicked: (el) => {
      const a = el.closest<HTMLElement>("[data-cv-anchor]");
      if (a) return place(Number(a.dataset["cvAnchor"])), shown(), true;
      if (el.closest("[data-cv-link]")) return keepAspect(!st.keep), shown(), true;
      const l = el.closest<HTMLElement>("[data-cv-lock]");
      if (l) return l.dataset["cvLock"] === "x" ? (st.lockX = !st.lockX) : (st.lockY = !st.lockY), true;
      return false;
    },
    ok: (vv) => {
      for (const [k, u] of [["cvW", "wUnit"], ["cvH", "hUnit"], ["cvX", "xUnit"], ["cvY", "yUnit"]] as const) keptUnits[k] = String(vv[u]);
      keptUnits["canvasKeep"] = st.keep ? "1" : "0";
      ctx.run("imageCanvasSize", { width: st.w, height: st.h, x: st.x, y: st.y });
    },
  });
  function keepAspect(on: boolean): void {
    st.keep = on;
    // (turned on: the offset goes back to the centre, as the original's)
    if (on) place(4);
  }
  function scaleOf(cv: HTMLCanvasElement): number {
    const W = Math.max(st.w, f.w + Math.abs(st.x)), H = Math.max(st.h, f.h + Math.abs(st.y));
    return Math.min((cv.width - 20) / W, (cv.height - 20) / H);
  }
  function drawPreview(cv: HTMLCanvasElement): void {
    const x = cv.getContext("2d")!, k = scaleOf(cv), css = getComputedStyle(cv);
    x.clearRect(0, 0, cv.width, cv.height);
    const ox = cv.width / 2 - (st.w * k) / 2, oy = cv.height / 2 - (st.h * k) / 2;
    x.fillStyle = css.getPropertyValue("--hud-edge-soft") || "#8884";
    x.fillRect(ox + st.x * k, oy + st.y * k, f.w * k, f.h * k);
    x.strokeStyle = css.getPropertyValue("--hud-accent") || "#38f";
    x.lineWidth = 1;
    x.strokeRect(Math.round(ox) + 0.5, Math.round(oy) + 0.5, Math.round(st.w * k), Math.round(st.h * k));
  }
}

// ---- Scale To New Size

let lastFilter = "";

/**
 * Scale To New Size: Pixel Dimensions (width, height in px, %, vw or vh, linked; the filter, Auto naming the one it picks) and Print
 * Size (width, height, resolution in pixels per inch or per centimetre); Constrain proportions; Adjust print size separately.
 */
export function openScaleImage(ctx: ImageWindowCtx, f: ImageFacts, layer?: LayerWindow): void {
  const st = { w: f.w, h: f.h, res: f.res, keep: keptUnits["scaleKeep"] !== "0", separate: keptUnits["scaleSeparate"] === "1", printW: f.w / f.res, printH: f.h / f.res };
  const aspect = f.w / f.h, printAspect = aspect;
  const v: Values = { pxUnit: keptUnits["scalePx"] ?? "px", printUnit: keptUnits["scalePrint"] ?? "cm", resUnit: keptUnits["scaleRes"] ?? "in", filter: lastFilter || "auto" };
  const IN_PER_UNIT: Record<string, number> = { mm: 1 / 25.399956, pt: 1 / 72, in: 1, cm: 1 / 2.5399956, dm: 1 / 0.25399956, pi: 12 / 72, cc: 12.840103 / 72 };
  const shown = (): void => {
    const pu = String(v["pxUnit"]), pr = String(v["printUnit"]);
    v["w"] = rounded(toUnit(st.w, pu, f), 4);
    v["h"] = rounded(toUnit(st.h, pu, f, true), 4);
    v["pw"] = rounded(st.printW / (IN_PER_UNIT[pr] ?? 1), 4);
    v["ph"] = rounded(st.printH / (IN_PER_UNIT[pr] ?? 1), 4);
    v["res"] = rounded(v["resUnit"] === "in" ? st.res : st.res / 2.5399956, 2);
    v["keep"] = st.keep;
    v["separate"] = st.separate;
  };
  const syncPrint = (): void => {
    if (st.res) (st.printW = st.w / st.res), (st.printH = st.h / st.res);
  };
  shown();
  const auto = (): string => autoFilter({ w: f.w, h: f.h }, { w: st.w, h: st.h }).name;
  const filterOpts = (): ReadonlyArray<readonly [string, string]> => [["auto", `Auto (${auto()})`], ...[...FILTERS].sort((a, b) => a.name.localeCompare(b.name)).map((x) => [x.id, x.name] as const)];
  const maxPx = 100000000;
  openForm(ctx, {
    title: layer ? layerCaption("Resize", layer) : "Scale To New Size",
    testid: "painting-scale-image",
    values: v,
    sections: (vv) => {
      const pu = String(vv["pxUnit"]), pr = String(vv["printUnit"]);
      return [
        { title: "Pixel Dimensions", items: [
          { k: "w", t: "range", label: "Width", min: 0.0001, max: toUnit(90000, pu, f), step: 0.0001, def: Number(vv["w"]), usual: [1, toUnit(f.w * 2, pu, f)] },
          { k: "h", t: "range", label: "Height", min: 0.0001, max: toUnit(90000, pu, f, true), step: 0.0001, def: Number(vv["h"]), usual: [1, toUnit(f.h * 2, pu, f, true)] },
          { k: "pxUnit", t: "choice", label: "Pixel unit", opts: unitOpts(IMLENGTH_UNITS), def: "px", dropdown: true },
          { k: "filter", t: "choice", label: "Filter", opts: filterOpts(), def: "auto", dropdown: true, tip: FILTERS.filter((x) => x.description).map((x) => `${x.name}: ${x.description}`).join("\n") },
        ] },
        ...(layer ? [] : [{ title: "Print Size", items: [
          { k: "pw", t: "range", label: "Width", min: 0.0001, max: maxPx / st.res / (IN_PER_UNIT[pr] ?? 1), step: 0.0001, def: Number(vv["pw"]), usual: [0.0001, (f.w * 2) / f.res / (IN_PER_UNIT[pr] ?? 1)] },
          { k: "ph", t: "range", label: "Height", min: 0.0001, max: maxPx / st.res / (IN_PER_UNIT[pr] ?? 1), step: 0.0001, def: Number(vv["ph"]), usual: [0.0001, (f.h * 2) / f.res / (IN_PER_UNIT[pr] ?? 1)] },
          { k: "printUnit", t: "choice", label: "Print unit", opts: unitOpts(LENGTH_UNITS.slice(0, 7)), def: "cm", dropdown: true },
          { k: "res", t: "range", label: "Resolution", min: 0.01, max: 10000, step: 0.01, def: Number(vv["res"]), usual: [72, 600] },
          { k: "resUnit", t: "choice", label: "Resolution unit", opts: [["in", "Pixels/Inch"], ["cm", "Pixels/Centimeter"]], def: "in", dropdown: true },
          { k: "keep", t: "toggle", label: "Constrain proportions", def: true, tip: "Constrain aspect ratio" },
          { k: "separate", t: "toggle", label: "Adjust print size separately", def: false },
        ] }] as PaintSection[]),
      ];
    },
    extra: (s) => (s.k === "w" ? linkBtn(ctx, "data-sc-link=px", st.keep) : s.k === "pw" ? linkBtn(ctx, "data-sc-link=print", st.separate ? true : st.keep, st.separate) : ""),
    set: (k, x, vv) => {
      const n = Number(x), pu = String(vv["pxUnit"]), inch = IN_PER_UNIT[String(vv["printUnit"])] ?? 1;
      if (k === "w" || k === "h") {
        if (k === "w") st.w = Math.max(1, fromUnit(n, pu, f));
        else st.h = Math.max(1, fromUnit(n, pu, f, true));
        if (st.keep) k === "w" ? (st.h = st.w / aspect) : (st.w = st.h * aspect);
        if (!st.separate) syncPrint();
        else st.res = Math.max(0.001, st.w / st.printW);
      } else if (k === "pw" || k === "ph") {
        if (k === "pw") st.printW = n * inch;
        else st.printH = n * inch;
        if (st.keep || st.separate) k === "pw" ? (st.printH = st.printW / printAspect) : (st.printW = st.printH * printAspect);
        if (!st.separate) (st.w = st.printW * st.res), (st.h = st.printH * st.res);
        else st.res = Math.max(0.001, st.w / st.printW);
      } else if (k === "res") {
        st.res = vv["resUnit"] === "in" ? n : n * 2.5399956;
        if (st.separate) syncPrint();
        else (st.w = st.printW * st.res), (st.h = st.printH * st.res);
      } else if (k === "keep") st.keep = x === true;
      else if (k === "separate") st.separate = x === true;
      shown();
    },
    clicked: (el) => {
      const l = el.closest<HTMLElement>("[data-sc-link]");
      if (!l || (l as HTMLButtonElement).disabled) return false;
      st.keep = !st.keep;
      shown();
      return true;
    },
    ok: (vv) => {
      keptUnits["scalePx"] = String(vv["pxUnit"]);
      keptUnits["scalePrint"] = String(vv["printUnit"]);
      keptUnits["scaleRes"] = String(vv["resUnit"]);
      keptUnits["scaleKeep"] = st.keep ? "1" : "0";
      keptUnits["scaleSeparate"] = st.separate ? "1" : "0";
      // (a filter picked by name is remembered for the next time; Auto is not, as the original's)
      if (vv["filter"] !== "auto") lastFilter = String(vv["filter"]);
      const w = Math.round(st.w), h = Math.round(st.h);
      const filter = vv["filter"] === "auto" ? autoFilter({ w: f.w, h: f.h }, { w, h }).id : String(vv["filter"]);
      // (a layer's size has no print size: its resolution is the painting's)
      ctx.run(layer?.command ?? "imageScale", layer ? { width: w, height: h, filter, ...targetOf(layer) } : { width: w, height: h, resolution: st.res, filter });
    },
  });
}

// ---- Image Properties and the background colour

/** The image's background colour: the colour (shown opaque) and its opacity, 0 to 1. */
export interface Background {
  hex: string;
  opacity: number;
}

/** The one colour space a painting has here (the original's model, depth and profile, which offer more). */
const COLOR_SPACE = "RGB/Alpha, 8-bit integer/channel, sRGB";

const backgroundRows = (): PaintSection["items"] => [
  { k: "colour", t: "colour", label: "Background Colour", def: "#000000" },
  { k: "opacity", t: "range", label: "Background Opacity", min: 0, max: 1, step: 0.05, def: 0, usual: [0, 1] },
];

/**
 * Properties, as the original's: the width, height, resolution and number of layers read at a glance, the image's colour space, and the
 * background colour and opacity, which change the painting while the window is open (kept on Cancel too, as there).
 */
export function openImageProperties(ctx: ImageWindowCtx, f: ImageFacts & { layers: number; background: Background }): void {
  const res = f.res.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const facts: Array<[string, string]> = [["Width", `${f.w}`], ["Height", `${f.h}`], ["Resolution", `${res} ppi`], ["Number of Layers", `${f.layers}`], ["Image Colour Space", COLOR_SPACE]];
  const v: Values = { colour: f.background.hex, opacity: f.background.opacity };
  openForm(ctx, {
    title: "Image Properties",
    testid: "painting-image-properties",
    values: v,
    above: `<dl class="confirm-facts">${facts.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join("")}</dl>`,
    sections: () => [{ title: "Dimensions", items: backgroundRows() }],
    live: (values) => ctx.run("imageBackground", { colour: values["colour"], opacity: Number(values["opacity"]) }),
    ok: () => undefined,
  });
}

// ---- New Document

/** A new document's settings as Create made them or a preset keeps them (a size in px, its resolution, how it is shown, its background). */
export interface NewDocSettings {
  w: number;
  h: number;
  /** Pixels per inch. */
  res: number;
  /** The unit the width and height are shown in. */
  unit: string;
  /** The resolution's unit: pixels per inch or per centimetre. */
  resUnit: "in" | "cm";
  /** Background Contents: white, black, the background colour, transparent or a colour of one's own. */
  contents: "white" | "black" | "second" | "transparent" | "custom";
  /** The colour of `custom`. */
  colour: string;
}
/** A preset saved by its name (the Saved tab). */
export type SavedDocPreset = NewDocSettings & { name: string };

/** What the New Document window shows when it opens: as Create last left it, with the recent sizes, the saved presets and the clipboard's picture. */
export interface NewImageKept extends NewDocSettings {
  /** Where the background goes: a first layer, or the colour under every layer (the canvas colour). */
  place: "layer" | "canvas";
  layers: number;
  /** The painting's background colour (Background Contents' Background Color); the app gives it. */
  second?: string;
  /** The documents made last, newest first. */
  recent: readonly NewDocSettings[];
  saved: readonly SavedDocPreset[];
  /** The size of the picture on the clipboard, when there is one. */
  clipboard?: { w: number; h: number };
}

/** A built-in preset: its id, its name, width and height (px), pixels per inch and the unit it is shown in. */
type DocPreset = readonly [string, string, number, number, number, string];
/** The kinds of preset, as the tabs between Saved and the end list them, with their presets (the original's sizes). */
const DOC_TABS: ReadonlyArray<{ id: string; name: string; presets: readonly DocPreset[] }> = [
  { id: "photo", name: "Photo", presets: [
    ["default", "Default Size", 2100, 1500, 300, "px"], ["landscape-3x2", "Landscape, 3 x 2", 900, 600, 300, "in"], ["landscape-6x4", "Landscape, 6 x 4", 1800, 1200, 300, "in"],
    ["landscape-7x5", "Landscape, 7 x 5", 2100, 1500, 300, "in"], ["landscape-10x8", "Landscape, 10 x 8", 3000, 2400, 300, "in"], ["portrait-2x3", "Portrait, 2 x 3", 600, 900, 300, "in"],
    ["portrait-4x6", "Portrait, 4 x 6", 1200, 1800, 300, "in"], ["portrait-5x7", "Portrait, 5 x 7", 1500, 2100, 300, "in"], ["portrait-8x10", "Portrait, 8 x 10", 2400, 3000, 300, "in"],
  ] },
  { id: "print", name: "Print", presets: [
    ["letter", "Letter", 2550, 3300, 300, "in"], ["legal", "Legal", 2550, 4200, 300, "in"], ["tabloid", "Tabloid", 3300, 5100, 300, "in"], ["a4", "A4", 2480, 3508, 300, "mm"],
    ["a6", "A6", 1240, 1748, 300, "mm"], ["a5", "A5", 1748, 2480, 300, "mm"], ["a3", "A3", 3508, 4961, 300, "mm"], ["b5", "B5", 2079, 2953, 300, "mm"], ["b4", "B4", 2953, 4169, 300, "mm"],
    ["b3", "B3", 4169, 5906, 300, "mm"], ["c4", "C4", 2705, 3827, 300, "mm"], ["c5", "C5", 1913, 2705, 300, "mm"], ["c6", "C6", 1346, 1913, 300, "mm"], ["dl", "DL", 1299, 2598, 300, "mm"],
  ] },
  { id: "art", name: "Art & Illustration", presets: [
    ["grid-1000", "1000 pixel grid", 1000, 1000, 300, "px"], ["grid-2000", "2000 pixel grid", 2000, 2000, 300, "px"], ["poster", "Poster", 5400, 7200, 300, "px"],
    ["postcard", "Postcard", 1200, 1800, 300, "px"], ["video-1080p", "1080p", 1920, 1080, 72, "px"], ["video-720p", "720p", 1280, 720, 72, "px"],
  ] },
  { id: "web", name: "Web", presets: [
    ["web-most-common", "Web Most Common", 1366, 768, 72, "px"], ["web-minimum", "Web Minimum", 1024, 768, 72, "px"], ["web-large", "Web Large", 1920, 1080, 72, "px"],
    ["laptop-16", "Laptop 16 in", 3456, 2234, 72, "px"], ["desktop-24", "Desktop 24 in", 4480, 2520, 72, "px"],
  ] },
  { id: "mobile", name: "Mobile", presets: [
    ["phone", "Phone", 1179, 2556, 72, "px"], ["phone-large", "Phone, large", 1320, 2868, 72, "px"], ["tablet-13", "Tablet 13 in", 2064, 2752, 72, "px"],
    ["android-1080p", "Android 1080p", 1080, 1920, 72, "px"], ["watch-45", "Watch 45 mm", 396, 484, 72, "px"],
  ] },
  { id: "film", name: "Film & Video", presets: [
    ["hdtv-1080p", "HDTV 1080p", 1920, 1080, 72, "px"], ["hdtv-720p", "HDTV 720p", 1280, 720, 72, "px"], ["uhd-4k", "UHD 4K", 3840, 2160, 72, "px"],
    ["dci-4k", "DCI 4K", 4096, 2160, 72, "px"], ["uhd-8k", "UHD 8K", 7680, 4320, 72, "px"],
  ] },
];
/** What Recent shows when nothing was made yet: the default size and HDTV 1080p. */
const DEFAULT_RECENT: readonly DocPreset[] = [DOC_TABS[0]!.presets[0]!, DOC_TABS[5]!.presets[0]!];
const SIZE_UNITS: ReadonlyArray<readonly [string, string]> = [["px", "Pixels"], ["in", "Inches"], ["cm", "Centimeters"], ["mm", "Millimeters"], ["pt", "Points"], ["pi", "Picas"]];
const CONTENTS: ReadonlyArray<readonly [NewDocSettings["contents"], string]> = [["white", "White"], ["black", "Black"], ["second", "Background Colour"], ["transparent", "Transparent"], ["custom", "Custom…"]];
const MOST_PX = 8192;
/** The most presets the Saved tab keeps. */
export const MOST_SAVED = 100;
/** The most documents Recent remembers. */
export const MOST_RECENT = 20;
const CM_PER_IN = 2.54;

/** One card of the grid: its id, what it is called and what it sets. */
interface DocCard {
  id: string;
  name: string;
  s: NewDocSettings;
}

/** Whether two settings make the same document (one card in Recent). */
export const sameDoc = (a: NewDocSettings, b: NewDocSettings): boolean =>
  a.w === b.w && a.h === b.h && a.res === b.res && a.unit === b.unit && a.resUnit === b.resUnit && a.contents === b.contents && (a.contents !== "custom" || a.colour === b.colour);

/** A page drawn at the shape of `w` × `h`, its corner folded, as the cards of the original's New Document show it. */
function pageSvg(w: number, h: number): string {
  const k = 40 / Math.max(w, h), pw = Math.max(8, Math.round(w * k)), ph = Math.max(8, Math.round(h * k)), f = Math.min(10, Math.round(Math.min(pw, ph) / 3));
  const x = (44 - pw) / 2, y = (44 - ph) / 2;
  return `<svg viewBox="0 0 44 44" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M${x} ${y}H${x + pw - f}L${x + pw} ${y + f}V${y + ph}H${x}Z"/><path d="M${x + pw - f} ${y}V${y + f}H${x + pw}"/></svg>`;
}

/**
 * New Document, as the original's: the kinds of preset in tabs (Recent: the documents made last and the clipboard's picture; Saved; Photo,
 * Print, Art & Illustration, Web, Mobile, Film & Video) over a grid of cards, each a page of its shape, its name and its size; beside them
 * the Preset Details (the name and Save Preset, width, height and resolution with their units, orientation, the colour mode and depth this
 * has, Background Contents with its colour) and Advanced Options (the colour profile, layers, where the background goes, a description).
 * Create runs New painting with them; Save Preset keeps them by a name in Saved.
 */
export function openNewImage(ctx: ImageWindowCtx, kept: NewImageKept): void {
  let saved = [...kept.saved];
  let recent = [...kept.recent];
  const second = kept.second ?? "#ffffff";
  const st = { w: kept.w, h: kept.h, tab: "recent", card: "", naming: false, keep: false, aspect: kept.w / Math.max(1, kept.h) };
  const v: Values = {
    name: "", unit: SIZE_UNITS.some(([u]) => u === kept.unit) ? kept.unit : "px", resUnit: kept.resUnit === "cm" ? "cm" : "in", res: 0, contents: kept.contents, colour: kept.colour,
    layers: kept.layers, place: kept.place, description: "", presetName: "",
  };
  let ppi = kept.res;
  const facts = (): ImageFacts => ({ w: st.w, h: st.h, res: Math.max(1, ppi) });
  const colourOf = (): string => (v["contents"] === "white" ? "#ffffff" : v["contents"] === "black" ? "#000000" : v["contents"] === "second" ? second : String(v["colour"]));
  const shown = (): void => {
    const u = String(v["unit"]);
    v["w"] = rounded(toUnit(st.w, u, facts()), printedDecimals(u));
    v["h"] = rounded(toUnit(st.h, u, facts(), true), printedDecimals(u));
    v["res"] = rounded(v["resUnit"] === "cm" ? ppi / CM_PER_IN : ppi, 2);
    v["orient"] = st.w > st.h ? "landscape" : "portrait";
    v["shownColour"] = colourOf();
  };
  const now = (): NewDocSettings => ({ w: st.w, h: st.h, res: ppi, unit: String(v["unit"]), resUnit: v["resUnit"] === "cm" ? "cm" : "in", contents: v["contents"] as NewDocSettings["contents"], colour: String(v["colour"]) });
  const presetCard = ([id, name, w, h, res, unit]: DocPreset): DocCard => ({ id, name, s: { w, h, res, unit, resUnit: "in", contents: "white", colour: "#ffffff" } });
  const named = (s: NewDocSettings): string => DOC_TABS.flatMap((t) => t.presets).find((p) => p[2] === s.w && p[3] === s.h && p[4] === s.res)?.[1] ?? "Custom";
  const cards = (): DocCard[] => {
    if (st.tab === "saved") return saved.map((p, i) => ({ id: `saved-${i}`, name: p.name, s: p }));
    if (st.tab !== "recent") return (DOC_TABS.find((t) => t.id === st.tab)?.presets ?? []).map(presetCard);
    const clip = kept.clipboard ? [{ id: "clipboard", name: "Clipboard", s: { ...now(), w: kept.clipboard.w, h: kept.clipboard.h, res: 72, unit: "px", resUnit: "in" as const } }] : [];
    const made = recent.length ? recent.map((s, i) => ({ id: `recent-${i}`, name: named(s), s })) : DEFAULT_RECENT.map(presetCard);
    return [...clip, ...made];
  };
  // (a card sets the size, its resolution and units; one of Recent or Saved also its background, as it was made or kept)
  const take = (c: DocCard): void => {
    st.card = c.id;
    st.w = c.s.w;
    st.h = c.s.h;
    ppi = c.s.res;
    v["unit"] = c.s.unit;
    v["resUnit"] = c.s.resUnit;
    if (c.id.startsWith("recent-") || c.id.startsWith("saved-")) (v["contents"] = c.s.contents), (v["colour"] = c.s.colour);
    shown();
  };
  // (it opens on the clipboard's picture when there is one, as the original's; else on what was made last)
  if (kept.clipboard) take(cards()[0]!);
  else {
    st.card = recent.length && sameDoc(recent[0]!, kept) ? "recent-0" : "";
    shown();
  }
  const sizeLine = (s: NewDocSettings): string => {
    // (lengths of paper to a tenth, as they are printed: A4 is 210 × 297 mm; inches, points and picas to a hundredth)
    const f = { w: s.w, h: s.h, res: s.res }, u = SIZE_UNITS.some(([x]) => x === s.unit) ? s.unit : "px", n = (x: number, d = printedDecimals(u)): string => String(rounded(x, d));
    return `${n(toUnit(s.w, u, f))} × ${n(toUnit(s.h, u, f, true))} ${u} @ ${n(s.resUnit === "cm" ? s.res / CM_PER_IN : s.res, 2)} ${s.resUnit === "cm" ? "ppcm" : "ppi"}`;
  };
  const tabs: ReadonlyArray<readonly [string, string]> = [["recent", "Recent"], ["saved", "Saved"], ...DOC_TABS.map((t) => [t.id, t.name] as const)];
  const browse = (): string => {
    const list = cards(), heading = st.tab === "recent" ? `Your Recent Items (${list.length})` : st.tab === "saved" ? "Saved Presets" : `Blank Document Presets (${list.length})`;
    const grid = list.length
      ? `<div class="lib-grid pt-new-cards" role="listbox" aria-label="${esc(heading)}">${list.map((c) => `<button type="button" class="lib-item" role="option" data-n-card="${c.id}" aria-selected="${c.id === st.card}" title="${esc(`${c.name}: ${sizeLine(c.s)}`)}"><span class="lib-thumb pt-new-page">${pageSvg(c.s.w, c.s.h)}</span><span class="lib-name pt-new-name">${esc(c.name)}</span><span class="lib-name pt-new-size">${esc(sizeLine(c.s))}</span></button>`).join("")}</div>`
      : `<p class="op-note">No saved presets yet.</p>`;
    const delBtn = (on: boolean, why: string): string => `<button type="button" data-n-delete${on ? "" : ` disabled title="${why}"`}>${ctx.icon("trash")}<span>Delete</span></button>`;
    // (Recent is cleared by hand: the size picked, or all of them; the clipboard's picture and the two first sizes are not kept ones)
    const del = st.tab === "saved" && list.length ? `<div class="confirm-actions">${delBtn(st.card.startsWith("saved-"), "Pick a preset first")}</div>`
      : st.tab === "recent" ? `<div class="confirm-actions">${delBtn(st.card.startsWith("recent-"), "Pick a recent size first")}<button type="button" data-n-clear${recent.length ? "" : ' disabled title="Nothing made yet"'}>${ctx.icon("listX")}<span>Clear</span></button></div>` : "";
    return `<h3 class="dlg-label">${esc(heading)}</h3>${grid}${del}`;
  };
  openForm(ctx, {
    title: "New Document",
    testid: "painting-new-image",
    okLabel: "Create",
    cancelLabel: "Close",
    noHeads: true,
    values: v,
    // view-state: (the kind of preset the grid shows; a card picked sets the details, Create makes the painting)
    side: `<div class="pt-new-browse"><div class="seg pg-tabs pt-new-tabs" role="tablist" aria-label="Preset Categories" data-view-state>${tabs.map(([id, name]) => `<button type="button" role="tab" data-n-tab="${id}" aria-selected="${id === st.tab}">${esc(name)}</button>`).join("")}</div><div data-n-browse></div></div>`,
    above: `<h3 class="dlg-label" data-n-heading>Preset Details</h3>`,
    below: `<dl class="confirm-facts" data-n-facts></dl>`,
    head: () => (st.naming ? [] : [{ title: "Preset Name", items: [
      { k: "name", t: "text", label: "Name", tip: "The painting's name (none: Painting and the time)", def: "", max: 200, act: { label: "Save Preset", icon: "save" } },
    ] }]),
    sections: () =>
      st.naming
        ? [{ title: "Save Document Preset", items: [{ k: "presetName", t: "text", label: "Preset Name", def: "", max: 200 }] }]
        : [{ title: "Preset Details", items: [
          { k: "w", t: "range", label: "Width", min: rounded(toUnit(16, String(v["unit"]), facts()), 2), max: toUnit(MOST_PX, String(v["unit"]), facts()), step: v["unit"] === "px" ? 1 : 0.01, def: Number(v["w"]), usual: [1, MOST_PX], field: true },
          { k: "h", t: "range", label: "Height", min: rounded(toUnit(16, String(v["unit"]), facts(), true), 2), max: toUnit(MOST_PX, String(v["unit"]), facts(), true), step: v["unit"] === "px" ? 1 : 0.01, def: Number(v["h"]), usual: [1, MOST_PX], field: true },
          { k: "unit", t: "choice", label: "Size unit", opts: SIZE_UNITS, def: "px", dropdown: true },
          { k: "orient", t: "choice", label: "Orientation", opts: [["portrait", "Portrait"], ["landscape", "Landscape"]], def: "portrait" },
          { k: "res", t: "range", label: "Resolution", min: 0.01, max: 10000, step: 0.01, def: Number(v["res"]), usual: [72, 600], field: true },
          { k: "resUnit", t: "choice", label: "Resolution unit", opts: [["in", "Pixels/Inch"], ["cm", "Pixels/Centimeter"]], def: "in", dropdown: true },
          { k: "contents", t: "choice", label: "Background Contents", opts: CONTENTS, def: "white", dropdown: true },
          { k: "shownColour", t: "colour", label: "Background swatch", def: "#ffffff", when: ["contents", "white", "black", "second", "custom"] },
        ] }],
    more: {
      label: "Advanced Options",
      facts: `<dl class="confirm-facts"><dt>Colour Profile</dt><dd>sRGB</dd></dl>`,
      sections: () => (st.naming ? [] : [{ title: "Advanced Options", items: [
        { k: "layers", t: "range", label: "Layers", tip: "How many, the background layer counted", min: 1, max: 64, step: 1, def: 2, usual: [1, 10], field: true },
        { k: "place", t: "choice", label: "Background", opts: [["layer", "As first layer"], ["canvas", "As canvas colour"]], def: "layer" },
        { k: "description", t: "text", label: "Description", def: "", max: 2000 },
      ] }]),
    },
    set: (k, x, vv) => {
      const u = String(vv["unit"]);
      // (with the link held down, as the original's: the other side follows, the ratio it had when linked)
      const side = (n: number): number => Math.max(16, Math.min(MOST_PX, Math.round(n)));
      if (k === "w") (st.w = side(fromUnit(Number(x), u, facts()))), st.keep && (st.h = side(st.w / st.aspect));
      else if (k === "h") (st.h = side(fromUnit(Number(x), u, facts(), true))), st.keep && (st.w = side(st.h * st.aspect));
      else if (k === "res") ppi = Math.max(1, Math.min(10000, vv["resUnit"] === "cm" ? Number(x) * CM_PER_IN : Number(x)));
      else if (k === "orient" && (x === "landscape") !== st.w > st.h) ([st.w, st.h] = [st.h, st.w]), (st.aspect = st.w / st.h);
      else if (k === "shownColour") (vv["colour"] = x), (vv["contents"] = "custom");
      if (k === "w" || k === "h" || k === "res" || k === "orient") st.card = "";
      shown();
    },
    shown: (dlg) => {
      dlg.querySelector<HTMLElement>("[data-n-browse]")!.innerHTML = browse();
      dlg.querySelector<HTMLElement>("[data-n-heading]")!.textContent = st.naming ? "Save Document Preset" : "Preset Details";
      for (const b of dlg.querySelectorAll<HTMLElement>("[data-n-tab]")) b.setAttribute("aria-selected", String(b.dataset["nTab"] === st.tab));
      const mb = Math.max(1, Math.round((st.w * st.h * 4 * Math.max(1, Number(v["layers"]))) / 1048576));
      dlg.querySelector("[data-n-facts]")!.innerHTML = st.naming ? "" : `<dt>Colour Mode</dt><dd>RGB Colour</dd><dt>Depth</dt><dd>8 bit</dd><dt>Size</dt><dd>${st.w} × ${st.h} px, about ${mb} MB</dd>`;
      const ok = dlg.querySelector<HTMLButtonElement>("[data-i-ok]")!, empty = st.tab === "saved" && !saved.length;
      ok.textContent = st.naming ? "Save Preset" : "Create";
      dlg.querySelector<HTMLButtonElement>("[data-i-cancel]")!.textContent = st.naming ? "Cancel" : "Close";
      // (as the original's: Create is greyed while Saved holds no presets)
      ok.disabled = !st.naming && empty;
      ok.title = ok.disabled ? "No saved presets yet" : "";
    },
    extra: (s) => (s.k === "w" ? linkBtn(ctx, "data-n-link", st.keep) : ""),
    clicked: (el, vv) => {
      if (el.closest("[data-n-link]")) {
        st.keep = !st.keep;
        st.aspect = st.w / st.h;
        return true;
      }
      const tab = el.closest<HTMLElement>("[data-n-tab]"), card = el.closest<HTMLElement>("[data-n-card]");
      if (tab) {
        st.tab = tab.dataset["nTab"]!;
        st.naming = false;
        return true;
      }
      if (card) {
        const c = cards().find((x) => x.id === card.dataset["nCard"]);
        if (c) take(c);
        return true;
      }
      if (el.closest('[data-row-act="name"]')) {
        st.naming = true;
        let n = 1;
        while (saved.some((p) => p.name === `Saved ${n}`)) n++;
        vv["presetName"] = `Saved ${n}`;
        return true;
      }
      if (el.closest("[data-n-delete]") && st.card.startsWith("saved-")) {
        const gone = saved[Number(st.card.slice(6))];
        if (!gone) return false;
        saved = saved.filter((p) => p !== gone);
        st.card = "";
        ctx.run("newPresets", { do: "delete", name: gone.name });
        return true;
      }
      if (el.closest("[data-n-delete]") && st.card.startsWith("recent-")) {
        const i = Number(st.card.slice(7));
        if (!recent[i]) return false;
        recent = recent.filter((_, j) => j !== i);
        st.card = "";
        ctx.run("newPresets", { do: "forget", index: i });
        return true;
      }
      if (el.closest("[data-n-clear]")) {
        recent = [];
        st.card = "";
        ctx.run("newPresets", { do: "forgetAll" });
        return true;
      }
      return false;
    },
    // (Save Preset's naming stands in for the details: its Save Preset and Cancel go back to them, the window stays open)
    step: (button, vv) => {
      if (!st.naming) return false;
      st.naming = false;
      const name = String(vv["presetName"]).trim();
      if (button === "ok" && name) {
        const p: SavedDocPreset = { ...now(), name };
        saved = [...saved.filter((x) => x.name !== name), p].slice(-MOST_SAVED);
        ctx.run("newPresets", { do: "save", name, width: p.w, height: p.h, resolution: p.res, unit: p.unit, resUnit: p.resUnit, contents: p.contents, colour: p.colour });
        st.tab = "saved";
        st.card = `saved-${saved.indexOf(p)}`;
      }
      return true;
    },
    ok: (vv) => {
      // (the rows as they show: a row reset by a double-click is taken as it reads)
      const u = String(vv["unit"]);
      st.w = Math.max(16, Math.min(MOST_PX, Math.round(fromUnit(Number(vv["w"]), u, facts()))));
      st.h = Math.max(16, Math.min(MOST_PX, Math.round(fromUnit(Number(vv["h"]), u, facts(), true))));
      const s = now();
      ctx.run("new", {
        width: s.w, height: s.h, resolution: s.res, background: vv["place"], colour: colourOf(), opacity: vv["contents"] === "transparent" ? 0 : 1,
        layers: Math.max(1, Math.round(Number(vv["layers"]))), name: String(vv["name"]).trim(), description: String(vv["description"]).trim(),
        unit: s.unit, resUnit: s.resUnit, contents: s.contents, custom: s.colour, keep: true,
      });
    },
  });
}

// ---- Document Information

/** Seconds as the original's dialog says them: the largest unit and the next ("2 hours and 5 minutes"), or seconds alone. */
export function editingTime(secs: number): string {
  const n = (v: number, one: string): string => `${v} ${one}${v === 1 ? "" : "s"}`;
  const d = Math.floor(secs / 86400), h = Math.floor(secs / 3600) % 24, m = Math.floor(secs / 60) % 60, sec = secs % 60;
  if (d) return `${n(d, "day")} and ${n(h, "hour")}`;
  if (h) return `${n(h, "hour")} and ${n(m, "minute")}`;
  if (m) return `${n(m, "minute")} and ${n(sec, "second")}`;
  return n(sec, "second");
}

/** Document Information, as the original's: About (its title, subject, keywords, licence and description to edit; its dates, saves
 *  and editing time, Reset starting those again) and Author (who saved it last, from the active author profile). */
export function openDocInfo(ctx: ImageWindowCtx, info: DocInfo): void {
  const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const date = (iso: string): string => (iso ? new Date(iso).toLocaleString() : "Unknown");
  const v: Values = { title: info.title, subject: info.subject, keywords: info.keywords, license: info.license, description: info.description };
  let reset = false;
  const field = (k: string, label: string): string => `<div class="adj-row has-select"><label class="adj-label" for="pt-di-${k}">${label}</label><input type="text" class="prompt-input" id="pt-di-${k}" data-di="${k}" autocomplete="off" value="${esc(String(v[k]))}"></div>`;
  const facts = (rows: Array<[string, string]>): string => `<dl class="confirm-facts">${rows.map(([k, x]) => `<dt>${esc(k)}</dt><dd data-di-fact="${esc(k)}">${esc(x)}</dd>`).join("")}</dl>`;
  const about = (): Array<[string, string]> => (reset ? [["Created", date(new Date().toISOString())], ["Modified", date(info.modified)], ["Revision number", "0"], ["Total editing time", editingTime(0)]] : [["Created", date(info.created)], ["Modified", date(info.modified)], ["Revision number", `${info.revision}`], ["Total editing time", editingTime(info.editSecs)]]);
  const who = AUTHOR_FIELDS.filter(([k]) => info.author[k]).map(([k, label]): [string, string] => [label, info.author[k]!]);
  openForm(ctx, {
    title: "Document Information",
    testid: "painting-doc-info",
    values: v,
    above: `<h3 class="confirm-sub">About</h3>${field("title", "Title")}${field("subject", "Subject")}${field("keywords", "Keywords")}${field("license", "Licence/Rights")}<div class="adj-row has-select"><label class="adj-label" for="pt-di-description">Description</label><textarea class="prompt-input" id="pt-di-description" data-di="description" rows="3">${esc(String(v["description"]))}</textarea></div><div data-di-about>${facts(about())}</div><div class="confirm-actions pt-image-more"><button type="button" data-di-reset title="Start the revision number, creation date and editing time again">Reset</button></div>
      <h3 class="confirm-sub">Author</h3>${who.length ? facts(who) : `<p class="confirm-facts">Anonymous: no author was saved with it.</p>`}`,
    sections: () => [],
    shown: (dlg) => {
      // view-state: (the about fields are held in the window; OK runs painting.docInfo with them)
      dlg.addEventListener("input", (e) => {
        const el = (e.target as HTMLElement).closest<HTMLInputElement | HTMLTextAreaElement>("[data-di]");
        if (el) v[el.dataset["di"]!] = el.value;
      });
    },
    clicked: (el) => {
      if (!el.closest("[data-di-reset]")) return false;
      reset = true;
      el.closest("dialog")!.querySelector("[data-di-about]")!.innerHTML = facts(about());
      return false;
    },
    ok: (x) => ctx.run("docInfo", { title: x["title"], subject: x["subject"], keywords: x["keywords"], license: x["license"], description: x["description"], reset }),
  });
}

/** Image Background Color and Transparency: the colour and its opacity, shown on the painting as they change; Cancel puts back the one before. */
export function openImageBackground(ctx: ImageWindowCtx, was: Background): void {
  const v: Values = { colour: was.hex, opacity: was.opacity };
  let changed = false;
  const dlg = openForm(ctx, {
    title: "Image Background Colour and Transparency",
    testid: "painting-image-background",
    values: v,
    sections: () => [{ title: "Background", items: backgroundRows() }],
    live: (values) => {
      changed = true;
      ctx.run("imageBackground", { colour: values["colour"], opacity: Number(values["opacity"]) });
    },
    ok: () => void (changed = false),
  });
  dlg.addEventListener("close", () => {
    // (OK has run first: the close event comes after it)
    if (changed) ctx.run("imageBackground", { colour: was.hex, opacity: was.opacity });
  });
}

// ---- Separate Image

/** The window's choices, kept between openings as the original keeps them. */
const separateKept: Values = { source: "layer", alpha: "discard", toColor: false };

/** Separate Image, as the original's: the source, what becomes of the alpha channel, and grey or colour layers. */
export function openSeparateImage(ctx: ImageWindowCtx): void {
  const v: Values = { ...separateKept };
  openForm(ctx, {
    title: "Separate Image",
    testid: "painting-separate-image",
    values: v,
    above: `<dl class="confirm-facts"><dt>Current colour model</dt><dd>RGB/Alpha (8-bit integer/channel)</dd></dl>`,
    sections: () => [
      { title: "Source", items: [{ k: "source", t: "choice", label: "Source", dropdown: true, def: "layer", opts: [["layer", "Current layer"], ["all", "Flatten all layers before separation"]] }] },
      { title: "Alpha Options", items: [{ k: "alpha", t: "choice", label: "Alpha Options", dropdown: true, def: "discard", opts: [["copy", "Copy alpha channel to each separated channel as an alpha channel"], ["discard", "Discard alpha channel"], ["separate", "Create separate separation from alpha channel"]] }] },
      { title: "Output", items: [{ k: "toColor", t: "toggle", label: "Output to colour, not greyscale", def: false }] },
    ],
    ok: (x) => {
      Object.assign(separateKept, x);
      ctx.run("imageSeparate", { source: x["source"], alpha: x["alpha"], toColor: x["toColor"] === true });
    },
  });
}

// ---- Wavelet Decompose

const waveletKept: Values = { scales: 5 };

/** Wavelet Decompose, as the original's: how many scales. */
export function openWaveletDecompose(ctx: ImageWindowCtx): void {
  openForm(ctx, {
    title: "Wavelet Decompose",
    testid: "painting-wavelet",
    values: { ...waveletKept },
    sections: () => [{ title: "Wavelet Decompose", items: [{ k: "scales", t: "range", label: "Wavelet scales", min: 1, max: 10, step: 1, def: 5, usual: [1, 10] }] }],
    ok: (x) => {
      Object.assign(waveletKept, x);
      ctx.run("imageWavelet", { scales: Number(x["scales"]) });
    },
  });
}

// ---- Image Split

/** The file types a piece can be saved as here, as the original lists them (by their type's name). */
export const SPLIT_TYPES = [["jpeg", "JPEG image"], ["ora", "OpenRaster Image"], ["png", "PNG image"]] as const;

/** Image Split, as the original's: lines across and down shown over a small picture, the order pieces are numbered in, and saving them all under a prefix. */
export function openImageSplit(ctx: ImageWindowCtx, prefix: string, thumb: HTMLCanvasElement, guides: { h: readonly number[]; v: readonly number[] }): void {
  const v: Values = { horizontal: 0, vertical: 0, guidesH: false, guidesV: false, sort: "vertical", autosave: false };
  const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const field = (dlg: HTMLDialogElement): { pre: HTMLInputElement; type: HTMLSelectElement } => ({ pre: dlg.querySelector<HTMLInputElement>("[data-split-prefix]")!, type: dlg.querySelector<HTMLSelectElement>("[data-split-type]")! });
  const draw = (dlg: HTMLDialogElement): void => {
    const c = dlg.querySelector<HTMLCanvasElement>("[data-split-preview]")!, x = c.getContext("2d")!, k = 200 / Math.max(thumb.width, thumb.height);
    const tw = Math.round(thumb.width * k), th = Math.round(thumb.height * k), px = Math.trunc((200 - tw) / 2), py = Math.trunc((200 - th) / 2);
    x.clearRect(0, 0, 200, 200);
    x.globalAlpha = 0.5;
    x.drawImage(thumb, px, py, tw, th);
    x.globalAlpha = 1;
    x.strokeStyle = getComputedStyle(c).color;
    x.lineWidth = 1;
    x.beginPath();
    const rh = Math.trunc(th / (Number(v["horizontal"]) + 1)), cw = Math.trunc(tw / (Number(v["vertical"]) + 1));
    // (with Use guides, the guides' lines instead of the even ones, as the original's preview)
    const ys = v["guidesH"] === true ? guides.h.map((g) => Math.trunc(g * k)) : Array.from({ length: Number(v["horizontal"]) }, (_, i) => rh * (i + 1));
    const xs = v["guidesV"] === true ? guides.v.map((g) => Math.trunc(g * k)) : Array.from({ length: Number(v["vertical"]) }, (_, i) => cw * (i + 1));
    for (const y of ys) (x.moveTo(px, py + y + 0.5), x.lineTo(px + tw, py + y + 0.5));
    for (const xx of xs) (x.moveTo(px + xx + 0.5, py), x.lineTo(px + xx + 0.5, py + th));
    x.stroke();
    // (Use guides greys out its line count, as the original's)
    for (const [k2, g] of [["horizontal", "guidesH"], ["vertical", "guidesV"]] as const)
      for (const el of dlg.querySelectorAll<HTMLInputElement>(`[data-k="${k2}"] input`)) el.disabled = v[g] === true;
    const f = field(dlg);
    f.pre.disabled = f.type.disabled = v["autosave"] !== true;
  };
  let shown: HTMLDialogElement | null = null;
  openForm(ctx, {
    title: "Image Split",
    testid: "painting-image-split",
    values: v,
    sections: () => [
      { title: "Image Size", items: [
        { k: "horizontal", t: "range", label: "Horizontal Lines", min: 0, max: 99, step: 1, def: 0, usual: [0, 10] },
        { k: "guidesH", t: "toggle", label: "Use horizontal guides", def: false },
        { k: "vertical", t: "range", label: "Vertical Lines", min: 0, max: 99, step: 1, def: 0, usual: [0, 10] },
        { k: "guidesV", t: "toggle", label: "Use vertical guides", def: false },
        { k: "sort", t: "choice", label: "Sort Direction", def: "vertical", opts: [["horizontal", "Horizontal"], ["vertical", "Vertical"]] },
        { k: "autosave", t: "toggle", label: "Autosave on Split", def: false },
      ] },
    ],
    live: () => shown && draw(shown),
    below: `<div class="adj-row has-select"><label class="adj-label" for="pt-split-prefix">Prefix</label><input type="text" class="prompt-input" id="pt-split-prefix" data-split-prefix autocomplete="off" spellcheck="false" value="${esc(prefix)}"></div>
      <div class="adj-row has-select"><label class="adj-label" for="pt-split-type">File Type</label><select id="pt-split-type" data-split-type>${SPLIT_TYPES.map(([id, name]) => `<option value="${id}"${id === "ora" ? " selected" : ""}>${name}</option>`).join("")}</select></div>
      <canvas class="pt-canvas-preview pt-split-preview" data-split-preview width="200" height="200" aria-label="The painting with the lines it is split along"></canvas>`,
    shown: (dlg) => {
      shown = dlg;
      dlg.querySelector<HTMLButtonElement>("[data-i-ok]")!.textContent = "Apply";
      dlg.querySelector<HTMLButtonElement>("[data-i-cancel]")!.textContent = "Close";
      draw(dlg);
    },
    ok: (x) => {
      const f = field(shown!);
      ctx.run("imageSplit", { horizontal: Number(x["horizontal"]), vertical: Number(x["vertical"]), guidesH: x["guidesH"] === true, guidesV: x["guidesV"] === true, sort: x["sort"], autosave: x["autosave"] === true, prefix: f.pre.value, type: f.type.value });
    },
  });
}

// ---- Stroke Selection

/** The window's last settings, as the original keeps them (its defaults: a solid line one px wide in the foreground colour, no fill). */
const strokeKept: Values = { type: "line", line: "fg", colour: "#000000", width: 1, unit: "px", fill: "none", fillColour: "#000000" };

/**
 * Stroke Selection Properties, as the original's: Current Brush or a solid line; the line's colour (Foreground, Background or Custom: a
 * colour picked that is one of the two names it); for a solid line its width in px, mm or inches and a fill of the inside.
 */
export function openStrokeSelection(ctx: ImageWindowCtx, fg: string, bg: string): void {
  const v: Values = { ...strokeKept };
  const lineHex = (): string => (v["line"] === "fg" ? fg : v["line"] === "bg" ? bg : String(v["colour"]));
  const fillHex = (): string => ({ paint: lineHex(), bg, fg, custom: String(v["fillColour"]) })[String(v["fill"])] ?? String(v["fillColour"]);
  v["colour"] = lineHex();
  if (v["fill"] !== "none") v["fillColour"] = fillHex();
  openForm(ctx, {
    title: "Stroke Selection Properties",
    testid: "painting-stroke-selection",
    values: v,
    sections: (x) => [
      { title: "Stroke", items: [
        { k: "type", t: "choice", label: "Type", def: "line", opts: [["brush", "Current Brush"], ["line", "Solid line"]] },
        { k: "line", t: "choice", label: "Line", dropdown: true, def: "fg", opts: [["fg", "Foreground colour"], ["bg", "Background colour"], ["custom", "Custom colour"]] },
        { k: "colour", t: "colour", label: "Colour", def: "#000000" },
        ...(x["type"] === "line" ? [
          { k: "width", t: "range", label: "Width", min: 1, max: 1000000, step: 1, def: 1, usual: [1, 100], exp: 3 },
          { k: "unit", t: "choice", label: "Unit", def: "px", opts: [["px", "px"], ["mm", "mm"], ["inch", "inch"]] },
          { k: "fill", t: "choice", label: "Fill", dropdown: true, def: "none", opts: [["none", "None"], ["paint", "Line colour"], ["bg", "Background colour"], ["custom", "Custom colour"], ["fg", "Foreground colour"]] },
          ...(x["fill"] !== "none" ? [{ k: "fillColour", t: "colour", label: "Colour", def: "#000000" }] : []),
        ] as PaintSection["items"] : []),
      ] },
    ],
    set: (k, x) => {
      // (a source picked shows its colour; a colour picked that is the foreground or background names that source, as there)
      const same = (a: unknown, b: string): boolean => String(a).toLowerCase() === b.toLowerCase();
      if (k === "line") v["colour"] = lineHex();
      if (k === "colour") v["line"] = same(x, fg) ? "fg" : same(x, bg) ? "bg" : "custom";
      if (k === "line" || k === "colour" || k === "fill") v["fillColour"] = fillHex();
      if (k === "fillColour") v["fill"] = same(x, fg) ? "fg" : same(x, bg) ? "bg" : same(x, lineHex()) ? String(v["fill"]) : "custom";
    },
    ok: (x) => {
      Object.assign(strokeKept, x);
      const px = Math.trunc(Number(x["width"]) * (x["unit"] === "mm" ? 1 / 0.352777167 : x["unit"] === "inch" ? 72 : 1));
      ctx.run("strokeSelection", { brush: x["type"] === "brush", colour: lineHex(), width: Math.max(1, px), ...(x["type"] === "line" && x["fill"] !== "none" ? { fill: fillHex() } : {}) });
    },
  });
}

/** A question asked before something is done (OK does it), as the original's message boxes. */
export function openAsk(ctx: ImageWindowCtx, title: string, text: string, ok: () => void): void {
  openForm(ctx, { title, testid: "painting-ask", values: {}, sections: () => [], above: `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`, ok });
}
