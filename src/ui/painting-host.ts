import { OPENS_PICTURE, opensInPainting } from "../assets/painting-kinds";
import { followChip, openChipPopover, syncChips } from "./value-chips";
import { createBar, hoverNames } from "./bar";
import { extractPalette } from "../assets/extract-palette";
import { commands } from "../commands/registry";
import { internal } from "../commands/guard";
import type { CatalogEntry, CatalogListing } from "../assets/asset-catalog";
import type { Command, OptionSpec, Result, RunContext } from "../commands/types";
import { resetSetting, setSetting } from "../commands/settings-commands";
import { SETTINGS, type SettingsStore } from "../settings/settings";
import { packageOn } from "../app/packages";
import type { Session } from "../app/session";
import type { AssetLibrary } from "../assets/asset-library";
import { meta } from "../assets/asset-catalog";
import { zipEntry } from "../assets/art-preview";
import { recordStart, writeZip, zipDirectory, type ZipInput } from "../storage/zip";
import { fileInLibrary } from "../app/library-filing";
import { pngWithDpi } from "../app/export-files";
import { openArchive } from "../assets/archive";
import { listedFolders } from "../assets/asset-catalog";
import { newObjectId } from "../doc/model";
import { cleanName, freeNameIn, splitName } from "../doc/file-names";
import { plural } from "../doc/plural";
import { ICONS } from "./icons";
import { mountSettings } from "./setting-rows";
import { makeModal } from "./modal";
import { treeGuides, treeSlot } from "./tree";
import { askDialog, chooseDialog, confirmDialog, listDialog, promptDialog, promptFields } from "./confirm";
import { errorsDialog, PICK_KEYS } from "./settings-view";
import { esc, fmtBytes } from "./format";
import type { Progress, ProgressCancel } from "../app/progress";
import { downloadOriginal } from "./file-actions";
import { panelHtml } from "./panel";
import { resizeEdges, resized } from "./resize-edges";
import { openMoreMenu, type MenuItem } from "./more-menu";
import { openLibraryPicker } from "./library-picker";
import { openColourPopover, pickerPrefs, windowPicture } from "./colour-popover";
import { classWhen } from "./class-when";
import { blendSample, copySwatches, createColourPicker, swatchHtml } from "../colour-picker";
import { readClipboardPictures, writeSystemClipboard } from "../app/system-clipboard";
import { PAINTING_ACTIONS, ACTION_IDS, keyList, type BundleReader, type Dock, type Layout, type ResourceIndex, type ResourceSource, type PaintingAction, type PaintingApp, type PanelId, type PaintMenuRow, type ResourceFile, type VectorEditOptions, type VectorEditor, type NewImageKept, type NewDocSettings, MOST_RECENT, MOST_SAVED, sameDoc } from "../painting";
import { keyCommand, registerKeyCommands } from "../settings/keymap";
import { addTipBody } from "./tooltip";
import { paintingGaps, paintingGizmo } from "./painting-gizmo";

/**
 * The painting tool in canvast (src/painting/, a package that knows nothing of the app): this file is its one link. It gives the package
 * what it asks of a host (icons, the colour picker, where its settings are kept), docks its panels in a dock of its own view, runs each
 * of its actions as the command `painting.<action>`, and keeps paintings in the library as OpenRaster files.
 *
 * Settings > Painting > Painting tool switches it as a whole: off, its tab, view, panels and commands are gone and its code is never
 * read (it is read the first time the view opens). Paintings stay in the library and on canvases as pictures.
 *
 * AI agents and other outside callers may make, open, save, place and arrange paintings, but not paint strokes, fill or clear: those are
 * refused to them, except in a test setup (canvast opened with #debug, as the automated tests and test builds are).
 */
/** The painting's Tip of the Day: this app's own tips, each on something the painting does. */
const PAINT_TIPS = [
  "Hold Shift and drag on the painting to change the brush size.",
  "Press Tab to hide the painting's bars and panels and paint in the whole window.",
  "Hold Ctrl and click the painting to take its colour for the brush.",
  "Press M to mirror the view: a fresh look shows what went wrong in the proportions.",
  "The Snapshot panel keeps a copy of the painting to come back to while you try something.",
  "Alpha lock on a layer keeps its clear parts clear: you paint over its shapes only.",
  "Ctrl+Shift+G puts the layer in a clipping group: it shows only where the layer under it has paint.",
  "Ctrl+click a layer's picture in the Layers panel to select what it holds.",
  "Wrap Around Mode (Shift+W) repeats the painting on every side, for patterns that tile.",
  "Ctrl+F applies the last filter again, with the same settings.",
];

export interface PaintingDeps {
  settings: SettingsStore;
  session: Session;
  assets: AssetLibrary;
  /** A line for the person (the app's notices). */
  say(text: string): void;
  /** A progress notice that stays until the work ends (app/progress.ts), with a Cancel button when `cancel` is given. */
  progress?(label: string, cancel?: ProgressCancel): Progress;
  /** Show the Painting view (the app's view switch then calls `show`). */
  enterView(): void;
  /** Show the canvas. */
  toCanvas(): void;
  /** Whether the Painting view is the one shown. */
  inView(): boolean;
  /** Vector layers: the canvas's own items, drawn and edited by the canvas's own renderer, tools and floating toolbar (app/vector-layer.ts). */
  vector?: { picture(items: string, width: number, height: number): Promise<HTMLCanvasElement | null>; svg(items: string, width: number, height: number): string | null; fromSvg(svg: string, width: number, height: number): string | null; shape(items: string, alpha: Uint8Array, width: number, height: number, colour: string): string | null; edit(o: VectorEditOptions): VectorEditor | null };
}

export interface PaintingHostApi {
  /** Whether the tool is switched on (Settings > Painting). */
  enabled(): boolean;
  show(): void;
  hide(): void;
  /** For the debug hook: the tool's state (null until its view opened once). */
  state(): Record<string, unknown> | null;
  /** Save what is open, if it has changes (leaving, closing the app). */
  saveIfChanged(): Promise<void>;
  /** For tests: a pixel of a layer or of the picture, and how much is selected. */
  pixel(x: number, y: number, layer?: string): number[] | null;
  strokePieces(points: number[][], brush: string, size: number, helpers?: boolean): number | null;
  previewLook(points: number[][], brush: string, size: number, before?: number[][][]): { diff: number; preview: string; full: string } | null;
  shownPixel(x: number, y: number): number[] | null;
  staleness(): { pixels: number; box: { x0: number; y0: number; x1: number; y1: number } | null } | null;
  selected(): number;
  /** For tests: a part of a library file (a ZIP, as a painting's file) as text. */
  filePart(hash: string, name: string): Promise<string | null>;
}

const TEST_SETUP = (): boolean => typeof location !== "undefined" && location.hash.includes("debug");
/** What Reset All Settings keeps: where paintings and resources are, the shortcuts (the original keeps those in a file of their own), the workspaces and the panels' places, the painting last open. Its own settings (painting.prefs) are reset by the package. */
const KEPT_BY_RESET = new Set(["painting.prefs", "painting.folder", "painting.resources", "painting.keys", "painting.workspaces", "painting.workspacesOff", "painting.dock", "painting.last", "painting.recent", "painting.sessions", "painting.quick"]);
const RISK = { paint: "refused", edit: "edit", file: "edit", view: "edit", read: "read" } as const;
// (the package's panels, named here so the commands list them before the package is read)
const PANEL_IDS: readonly PanelId[] = ["tools", "brushes", "colour", "layers", "recorder", "history", "presetHistory", "patterns", "gridGuides", "overview", "compositions", "histogram", "channels", "palette", "snapshot", "mixer", "artistic", "gamut", "brushHud", "taskSets", "touch"];
const PANEL_TITLES: Record<PanelId, string> = { tools: "Toolbox", brushes: "Brushes", colour: "Colour", layers: "Layers", versions: "Checkpoints", recorder: "Timelapse", history: "Undo History", presetHistory: "Brush Preset History", patterns: "Patterns", gridGuides: "Grid and Guides", overview: "Overview", compositions: "Compositions", histogram: "Histogram", channels: "Channels", palette: "Palette", snapshot: "Snapshot", mixer: "Digital Colours Mixer", artistic: "Artistic Colour Selector", gamut: "Gamut Masks", brushHud: "On-Canvas Brush Editor", taskSets: "Task Sets", touch: "Touch" };
/** Each panel's icon and what it is for, in the Panels menu (the icon of the same thing elsewhere in the app). */
const PANEL_HELP: Record<PanelId, readonly [keyof typeof ICONS, string]> = {
  tools: ["blocks", "Every tool, by its icon"], brushes: ["penBrush", "Brushes, size and pressure"], colour: ["rainbow", "The colour you paint with"],
  layers: ["layers", "Layers, groups and masks"], versions: ["folderClock", "Saved versions to go back to"],
  recorder: ["film", "Records the painting as it grows"], history: ["history", "Every step, to go back to"], presetHistory: ["galleryThumbnails", "Brushes used lately"],
  patterns: ["layoutGrid", "Patterns to paint and fill with"], gridGuides: ["rulerIcon", "Grid, guides and snapping"], overview: ["scanEye", "The whole painting, small"],
  compositions: ["squareStack", "Saved sets of shown layers"], histogram: ["activity", "How light and dark it is"], channels: ["blend", "Red, green and blue apart"],
  palette: ["palette", "Saved colour sets"], snapshot: ["snapshot", "Copies of the painting now"], mixer: ["colourMixer", "Mix colours as paint"],
  artistic: ["swatchBook", "Hue rings, as painters mix"], gamut: ["gamutMask", "Limit the colours you choose"], brushHud: ["sliders", "Brush settings by the cursor"],
  taskSets: ["taskSet", "Recorded steps, run again"], touch: ["hand", "Big buttons for touch"],
};
/** Where the panels are the first time: the toolbox on the left; colour, brushes, and the layers with their versions and timelapse as tabs, on the right.
 *  The tool's options are in the options bar over the painting, not in a panel. */
const DEFAULT_LAYOUT: Layout = {
  v: 1,
  areas: {
    left: { size: 0, groups: [{ panels: ["tools"], active: "tools", size: 0 }] },
    right: { size: 300, groups: [{ panels: ["colour"], active: "colour", size: 0 }, { panels: ["brushes"], active: "brushes", size: 0 }, { panels: ["layers", "recorder", "history", "presetHistory", "patterns", "gridGuides", "overview", "compositions", "histogram", "channels", "palette", "snapshot", "mixer", "artistic", "gamut", "brushHud", "taskSets", "touch"], active: "layers", size: 0 }] },
    top: { size: 240, groups: [] },
    bottom: { size: 240, groups: [] },
  },
  floats: [],
  hidden: ["history", "presetHistory", "patterns", "gridGuides", "overview", "compositions", "histogram", "channels", "palette", "snapshot", "mixer", "artistic", "gamut", "brushHud", "taskSets", "touch"],
  sized: true,
};

/** The pictures a painting opens from (what a browser reads), and the types it saves as. */
const SAVES_AS = ["kra", "ora", "psd", "png", "jpg", "jpeg", "webp"];
/** The picture type a file name is saved as, or null (a painting's file, or a picture no browser writes). */
const pictureType = (name: string): "png" | "jpeg" | "webp" | null => {
  const ext = splitName(name).ext.slice(1).toLowerCase();
  return ext === "png" ? "png" : ext === "jpg" || ext === "jpeg" ? "jpeg" : ext === "webp" ? "webp" : null;
};
/** A picture written as a file of that type (quality 0 to 100), or null when the browser cannot write it. */
async function pictureBlob(pic: HTMLCanvasElement | OffscreenCanvas, type: "png" | "jpeg" | "webp", quality?: number): Promise<Blob | null> {
  const mime = `image/${type}`, q = quality === undefined ? undefined : quality / 100;
  const blob = pic instanceof HTMLCanvasElement ? await new Promise<Blob | null>((ok) => pic.toBlob(ok, mime, q)) : await (pic as OffscreenCanvas).convertToBlob({ type: mime, ...(q === undefined ? {} : { quality: q }) });
  return blob && blob.type === mime ? blob : null;
}
/** A picture over a colour (a JPEG has no transparency). */
function onColour(pic: HTMLCanvasElement | OffscreenCanvas, colour: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = pic.width;
  c.height = pic.height;
  const g = c.getContext("2d")!;
  g.fillStyle = colour;
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(pic, 0, 0);
  return c;
}

export function mountPaintingHost(d: PaintingDeps): PaintingHostApi {
  const { settings, session, assets } = d;
  const on = (): boolean => packageOn("painting"); // (the developer's switch: src/app/packages.ts)
  let app: PaintingApp | null = null;
  let loading: Promise<PaintingApp> | null = null;
  let dock: Dock | null = null;
  let section: HTMLElement | null = null;
  let autoTimer = 0;
  // (a layer's small picture: the tip is its picture and its switches, as the original's; the rest of its row shows its name alone)
  addTipBody((el, box) => {
    const id = el.matches("li.pt-layer[data-layer] [data-thumb]") ? el.dataset["thumb"] : undefined;
    return !!id && !!app?.root.contains(el) && app.layerTip(id, box);
  });

  /** The tool's keys in Settings > Shortcuts (kept with the workspace): listed now, and again when the person makes or deletes a pie. */
  const listKeys = (): void => {
    if (!on()) return registerKeyCommands("painting.", []);
    registerKeyCommands("painting.", keyList(settings.get("painting.quick")).map((k) => keyCommand(`painting.${k.id}`, k.name, k.group, k.key, k.none ? [] : k.key, "painting")));
  };
  listKeys();

  /** The view, made the first time it is needed: the package is read then. */
  function ensure(): Promise<PaintingApp> {
    if (app) return Promise.resolve(app);
    loading ??= (async () => {
      const pkg = await import("../painting");
      section = document.createElement("section");
      section.id = "painting-view";
      section.className = "painting-view";
      section.setAttribute("aria-label", "Painting");
      section.hidden = true;
      document.body.append(section);
      const made = pkg.createPainting({
        runCommand: (a, o) => void commands.press(`painting.${a}`, { ...o }),
        icon: (n) => (ICONS as Record<string, string>)[n] ?? "",
        settingRows: (el, o) => mountSettings(el, { ...o, idPrefix: "pt-n-" }),
        chips: {
          // (the canvas view's chips bar: its look, its groups' names under, over, on hover or hidden as Settings say)
          bar: (label) => {
            const t = createBar(label, label);
            delete t.el.dataset["cmdGroup"]; // (the chips are not commands: the controls they open are)
            t.el.classList.add("props-chips");
            t.row.classList.add("props-row");
            const names = hoverNames(t.row, t.el);
            return { el: t.el, sync: (c) => (syncChips(t.row, c), names.place()) };
          },
          open: openChipPopover,
          follow: followChip,
        },
        dialog: (o) => {
          // (the painting's windows sit over it as the original's: moved by their title, sized from their edges; one asking OK or Cancel
          // holds the rest until it is answered, one meant to stay open beside the work (`free`) does not)
          const { free, ...rest } = o;
          const dlg = makeModal({ ...rest, movable: true, within: () => section!.getBoundingClientRect() });
          dlg.addEventListener("close", () => dlg.remove());
          if (free) dlg.show();
          else dlg.showModal();
          return dlg;
        },
        treeGuides: (d, l, c) => treeGuides(d, l, c),
        treeSlot: (at, attrs) => treeSlot(at, attrs),
        chooseColour: (anchor, name, value, pick) => openColourPopover(anchor, { name, value, onInput: pick }),
        gizmo: paintingGizmo,
        gaps: paintingGaps,
        colourPicker: (el, value, pick, eye, tools) => {
          // (as the original's colour selector, the wheel takes the panel's room, laid out again as the panel is sized; its eyedropper is
          // the painting's colour sampler, with the painting's settings)
          const p = createColourPicker({
            // (no recent colours of its own: the panel's colour history beside it is that list)
            ...pickerPrefs(() => undefined, { recent: false }), screen: windowPicture, value, alpha: false, onChange: pick, sliders: false, fit: () => el.closest<HTMLElement>(".pt-panel") ?? el,
            tools, toolClass: "layer-btn", bar: el.closest<HTMLElement>(".pt-panel")?.querySelector<HTMLElement>(".pt-colours") ?? null,
            sampler: eye.sampler(), onSampler: (s) => eye.onSampler(s), sample: (x, y, r) => eye.sample(x, y, r), onSample: (hex) => eye.onSample(hex), settings: eye.rows(),
          });
          el.append(p.el);
          // (the panel says when its selector is the disc: the gamut mask's toolbar is shown with the disc only, as the original's with its wheel)
          const panel = el.closest<HTMLElement>(".pt-panel");
          if (panel) classWhen(panel, "is-disc", () => p.el.dataset["view"] === "circle", [p.el], ["data-view"]);
          return { show: (hex) => p.setValue(hex), refresh: () => (p.setSampler(eye.sampler()), p.setSettings(eye.rows())), limit: (l) => p.setDiscLimit(l) };
        },
        blendSample: (current, c, blend) => blendSample(current, c, blend),
        mainColours: (rgba, count) => extractPalette(rgba, count),
        swatchHtml: (hex) => swatchHtml(hex),
        copySwatches: (area) => void copySwatches(area),
        menu: (anchor, title, rows, again) => openMoreMenu(anchor, menuItems(rows), title, again ? { keepOpen: true, refresh: () => menuItems(again()) } : {}),
        pickPicture: async (anchor) => {
          const list = (await session.catalog?.list().catch(() => undefined))?.entries ?? [];
          const items = list.filter((e) => e.present && !meta(e).hidden && /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(e.name)).sort((x, y) => y.importedAt - x.importedAt).map((e) => ({ hash: e.hash, name: e.name, thumb: async () => (await session.catalog?.thumb(e.hash).catch(() => undefined))?.blob }));
          const h = await openLibraryPicker(anchor, items, { noun: ["picture", "pictures"] });
          return h ? { hash: h, name: items.find((i) => i.hash === h)?.name ?? "" } : null;
        },
        loadPicture: async (h) => {
          const rec = await assets.record(h).catch(() => undefined);
          return rec ? await createImageBitmap(rec.blob).catch(() => null) : null;
        },
        askNumber: async (title, label, value, min, max) => {
          const v = await promptDialog({ title, lines: [label], value: String(value), confirmLabel: "OK" });
          const n = v === null ? NaN : Math.round(Number(v));
          return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null;
        },
        askText: (title, label, value) => promptDialog({ title, lines: [label], value, confirmLabel: "OK" }),
        panelHere: (id) => panelHere(id),
        findCommand: () => void commands.press("find.palette", {}, "key"),
        panelTitles: (on) => void commands.press("painting.workspace", { titles: on ?? !dock?.titles }),
        panelTo: (id, left, top) => dock?.floatTo(id, left, top),
        panelWindow: (id) => (dock?.isBorrowed(id) ? dock.windowOf(id) : null),
        panelMark: (id, pin) => dock?.mark(id, pin),
        putBack: (id) => putBack(id),
        panelShown: (id) => panelShown(id),
        setting: (n) => settings.get(`painting.${n}` as never),
        recentPaintings: () => recentPaintings(),
        theme: () => settings.get("ui.theme"),
        workspaceFiles: async () => {
          const off = workspacesOff();
          return (await workspaceFiles()).map((f) => ({ name: f.name, file: f.file, off: off.includes(f.name) }));
        },
        workspaceActive: (name, on) => void commands.press("painting.workspace", on ? { undelete: name } : { delete: name }),
        onSetting: (fn) => void settings.subscribe((k) => String(k).startsWith("painting.") && fn(String(k).slice(9))),
        keysChanged: () => listKeys(),
        keepQuick: (json) => setSetting("painting.quick", json),
        keepSetting: (n, v) => setSetting(`painting.${n}` as never, v as never),
        prefs: () => settings.get("painting.prefs"),
        keepPrefs: (json) => setSetting("painting.prefs", json),
        loadBrush: (id) => loadBrush(id),
        builtIns: async () => {
          // (what comes with the app, its default bundle: kept in every list, never deleted, as the original's own resources)
          const pkg = await import("../painting"), mine = (src: { hash: string }): boolean => src.hash.startsWith("default-brushes:");
          if (!index) return { presets: [], patterns: [], gradients: [], palettes: [], gamutmasks: [] };
          return {
            presets: pkg.indexedPresets(index).filter((x) => mine(x.src)).map((x) => x.id),
            patterns: pkg.indexedPatterns(index).filter((x) => mine(x.src)).map((x) => x.name),
            gradients: pkg.indexedGradients(index).filter((x) => mine(x.src)).map((x) => x.id),
            palettes: pkg.indexedPalettes(index).filter((x) => mine(x.src)).map((x) => x.name),
            gamutmasks: pkg.indexedGamutMasks(index).filter((x) => mine(x.src)).map((x) => x.file),
          };
        },
        gradientFiles: async () => {
          const pkg = await import("../painting");
          return index ? pkg.indexedGradients(index).map((g) => ({ id: g.id, name: g.name, file: g.file, bytes: () => readSource(g.src) })) : [];
        },
        tipFiles: async () => {
          const pkg = await import("../painting");
          return index ? pkg.indexedTips(index).map((t) => ({ name: t.name, bytes: () => readSource(t.src) })) : [];
        },
        patternFiles: async () => {
          const pkg = await import("../painting");
          return index ? pkg.indexedPatterns(index).map((g) => ({ id: g.id, name: g.name, bytes: () => readSource(g.src) })) : [];
        },
        paletteFiles: async () => {
          const pkg = await import("../painting");
          return index
            ? pkg.indexedPalettes(index).map((g) => ({
                id: g.id,
                name: g.name,
                file: g.file,
                own: !g.src.path,
                read: async () => { const b = await readSource(g.src); return b ? pkg.readPaletteFile(g.file, b, openBundle) : null; },
                doc: async () => { const b = await readSource(g.src); return b ? pkg.readPaletteDoc(g.file, b, openBundle) : null; },
              }))
            : [];
        },
        gamutMaskFiles: async () => {
          const pkg = await import("../painting");
          return index ? pkg.indexedGamutMasks(index).map((g) => ({ file: g.file, name: g.name, svg: async () => { const b = await readSource(g.src); return b ? pkg.maskSvgOf(b, openBundle) : null; } })) : [];
        },
        savePalette: async (file, parts) => {
          // (as the original's new palette version: its own file in the palettes folder saved again; one from a bundle gets one there)
          const ext = /\.gpl$/i.test(file) ? ".gpl" : ".kpl", name = `${cleanName(file.replace(/\.(kpl|gpl)$/i, ""), "kept", "palette").replace(/\s+/g, "_")}${ext}`;
          const blob = ext === ".gpl" ? new File([parts[0]![1]], name, { type: "text/plain" }) : new File([await writeZip(parts.map(([n, t]) => ({ name: n, data: new Blob([t]) })))], name, { type: "application/zip" });
          return saveResource("palettes", blob, "Save palette");
        },
        styleFiles: async () => {
          const pkg = await import("../painting");
          return index ? pkg.indexedStyleFiles(index).map((g) => ({ file: g.file, own: !g.src.path, bytes: () => readSource(g.src) })) : [];
        },
        saveStyles: async (file, bytes) => saveResource("asl", new File([bytes as BlobPart], file, { type: "application/octet-stream" }), "Save layer styles"),
        download: (file, bytes) => download(`${cleanName(file.replace(/\.[^.]+$/, ""), "kept", "file")}${/\.[^.]+$/.exec(file)?.[0] ?? ""}`, bytes),
        bundleFiles: async () => {
          const where = await resourceFolders(false), folder = where?.get("bundles");
          if (!folder) return [];
          const pkg = await import("../painting");
          return ((await session.catalog?.list().catch(() => undefined))?.entries ?? [])
            .filter((e) => e.present && !e.deletedAt && !meta(e).hidden && (e.folderIds ?? []).includes(folder) && /\.bundle$/i.test(e.name))
            .map((e) => ({ file: e.name, info: async () => { const b = await bytesOf(e.hash); return b ? pkg.bundleInfo(b, openBundle) : null; } }));
        },
        rereadResources: async () => {
          if (app) await readResources(app);
        },
        showResources: async (kind) => {
          // (as the original's Open Resource Folder: the kind's subfolder of the resource folder, its files shown in the Library)
          const where = await resourceFolders(true);
          const folder = where?.get(kind) ?? where?.get("");
          if (!folder) return "Settings > Painting > Resource folder is empty: give it a folder name first.";
          const hashes = ((await session.catalog?.list().catch(() => undefined))?.entries ?? []).filter((e) => e.present && !e.deletedAt && (e.folderIds ?? []).includes(folder)).map((e) => e.hash);
          if (!hashes.length) return "That folder of the resource folder has no files yet.";
          void commands.press("library.reveal", { hashes });
          return null;
        },
        saveGamutMask: async (file, parts) => {
          // (as the original's: a mask saved into the gamutmasks folder, a new version of its own file there when it has one)
          const name = `${cleanName(file.replace(/\.kgm$/i, ""), "kept", "mask").replace(/\s+/g, "_")}.kgm`;
          return saveResource("gamutmasks", new File([await writeZip(parts.map(([n, b]) => ({ name: n, data: b })))], name, { type: "application/zip" }), "Save gamut mask");
        },
        exportPalette: async (file) => {
          const pkg = await import("../painting");
          const g = index ? pkg.indexedPalettes(index).find((x) => x.file === file) : undefined;
          if (!g) return false;
          if (!g.src.path) return downloadOriginal(assets, g.src.hash);
          const b = await readSource(g.src);
          return b ? download(file, b) : false;
        },
        pickResource: (anchor, items, noun) => openLibraryPicker(anchor, items.map((i) => ({ hash: i.id, name: i.name, thumb: i.thumb })), { noun }),
        say: d.say,
        writeClipboard: (png) => writeRefClipboard(png),
        ...(d.vector ? { vectorPicture: d.vector.picture, vectorEdit: d.vector.edit, vectorShape: d.vector.shape, vectorSvg: d.vector.svg } : {}),
      });
      section.append(made.root);
      // the panels' areas round the painting (left, right, above, below), each rows of groups of tabs side by side; windows float over the view
      const stage = made.root.querySelector<HTMLElement>(".pt-stage")!;
      const work = document.createElement("div"), left = document.createElement("div"), right = document.createElement("div"), top = document.createElement("div"), bottom = document.createElement("div");
      work.className = "pt-work";
      left.className = "pt-area is-left";
      right.className = "pt-area is-right";
      top.className = "pt-area is-top";
      bottom.className = "pt-area is-bottom";
      left.dataset["testid"] = "painting-area-left";
      right.dataset["testid"] = "painting-area-right";
      top.dataset["testid"] = "painting-area-top";
      bottom.dataset["testid"] = "painting-area-bottom";
      stage.replaceWith(work);
      work.append(left, stage, right);
      work.before(top);
      work.after(bottom);
      dock = new pkg.Dock({
        root: made.root, left, right, top, bottom,
        panels: pkg.PANELS.map((p) => ({ id: p.id, title: p.title, el: made.panels[p.id], ...(made.bars[p.id] ? { bar: made.bars[p.id]! } : {}), ...(made.tools[p.id] ? { tools: made.tools[p.id]! } : {}), ...(made.extras[p.id] ? { extra: made.extras[p.id]! } : {}), ...(made.mins[p.id] ? { min: made.mins[p.id]! } : {}), ...(p.strip ? { strip: true, min: (across: boolean) => made.toolbox.min(across), fit: (across: boolean) => made.toolbox.fit(across) } : {}) })),
        defaults: DEFAULT_LAYOUT,
        icon: (n) => (ICONS as Record<string, string>)[n] ?? "",
        narrow: () => matchMedia("(max-width: 640px)").matches,
        changed: (json) => setSetting("painting.dock", json),
        // (a floating window sizes from every side and corner, as the app's own floating panels do)
        edges: (box, o) => {
          let from = o.get();
          resizeEdges(box, { start: () => void (from = o.get()), move: (dx, dy, edge) => o.set(resized(from, edge, dx, dy, o.min)), end: o.end });
        },
      }, settings.get("painting.dock"));
      let resizing = 0;
      // view-state: (the panels' layout redrawn for a small or a large screen)
      addEventListener("resize", () => {
        cancelAnimationFrame(resizing);
        resizing = requestAnimationFrame(() => dock?.render());
      });
      // view-state: (a tab, a group's bar, a splitter or a window's corner pressed: the dock moves it; kept by painting.dock)
      made.root.addEventListener("pointerdown", (e) => {
        if (!dock || !(e.target as HTMLElement).closest(".pt-area, .pt-floats")) return;
        if (!dock.down(e)) return;
        e.preventDefault();
        const move = (m: PointerEvent): void => dock?.pointerMove(m);
        const stop = (): void => {
          removeEventListener("pointermove", move);
          removeEventListener("pointerup", up);
          removeEventListener("pointercancel", up);
          removeEventListener("keydown", esc, true);
        };
        const up = (u: PointerEvent): void => {
          stop();
          dock?.up(u);
        };
        // view-state: (Escape puts the panel being moved, or the splitter, back where it was)
        const esc = (k: KeyboardEvent): void => {
          if (k.key !== "Escape" || !dock?.cancel()) return;
          k.preventDefault();
          k.stopPropagation();
          stop();
        };
        // view-state: (Escape puts the panel being moved back; kept by painting.dock as before)
        addEventListener("keydown", esc, true);
        addEventListener("pointermove", move);
        // view-state: (the press ends)
        addEventListener("pointerup", up);
        // view-state: (the press ends)
        addEventListener("pointercancel", up);
      });
      // view-state: (a double-click on a tab or a group's bar floats it, or docks it again)
      made.root.addEventListener("dblclick", (e) => void dock?.dblclick(e));
      // commands: painting.showPanel, painting.dockPanel (a title bar's × closes its panel, Panels on the bar shows it again; its float button floats or docks it; its lock keeps it in place)
      made.root.addEventListener("click", (e) => {
        const t = e.target as HTMLElement, x = t.closest<HTMLElement>("[data-close-tab]"), f = t.closest<HTMLElement>("[data-dock-float]"), l = t.closest<HTMLElement>("[data-dock-lock]");
        if (x) void commands.press("painting.showPanel", { panel: x.dataset["closeTab"], on: false });
        else if (f) void commands.press("painting.dockPanel", { panel: f.dataset["dockFloat"], float: !dock?.isFloating(f.dataset["dockFloat"]!) });
        else if (l) void commands.press("painting.dockPanel", { panel: l.dataset["dockLock"], lock: !dock?.isFixed(l.dataset["dockLock"]!) });
      });
      addPanelsButton(made);
      app = made;
      // (the resource folder's brushes read while the last painting opens, not after it: a brush brought in paints at once even when a
      // big painting takes long to open; one listing of the library for both; and again when the folder named in Settings changes)
      const listing = session.catalog?.list().catch(() => undefined);
      const opening = openFirst(made, listing);
      // (begun once the open has the listing: the painting's own first step before the brushes')
      void Promise.resolve(listing).then(() => readResources(made, listing)).catch(() => null);
      await opening;
      settings.subscribe((k) => k === "painting.resources" && void readResources(made).catch(() => null));
      // (and again when the library changes, as the original watches its resource folder: a bundle, brush, gradient or pattern put
      // in the resource folder by hand, outside the app, is read within a few seconds, no Reload resources needed; only new or
      // changed files are read, by the index)
      let rereadSoon: ReturnType<typeof setTimeout> | undefined, rereading: Promise<unknown> = Promise.resolve();
      session.subscribeAssets((metaOnly, usageOnly) => {
        if (metaOnly || usageOnly) return;
        clearTimeout(rereadSoon);
        // (one reading at a time: its own index file, saved, is a library change too, and reads nothing new the second time)
        rereadSoon = setTimeout(() => void (rereading = rereading.then(() => readResources(made)).catch(() => null)), 1500);
      });
      // commands: painting.showPanel (Tool options location, as the original's: in the toolbar, the Tool Options panel leaves its dock and opens from the bar's button)
      return made;
    })();
    return loading;
  }
  const ids = (): PanelId[] => PANEL_IDS.slice();
  const titleOf = (id: PanelId): string => PANEL_TITLES[id] ?? id;

  /** Workspaces: layouts of the panels saved by name, kept with the workspace. */
  const workspaces = (): Record<string, string> => {
    try {
      const o = JSON.parse(settings.get("painting.workspaces") || "{}") as Record<string, unknown>;
      return Object.fromEntries(Object.entries(o).filter((e): e is [string, string] => typeof e[1] === "string"));
    } catch {
      return {};
    }
  };

  /** Workspace files deleted from the lists (the files kept, as the original's Delete Resources). */
  const workspacesOff = (): string[] => {
    try {
      const o = JSON.parse(settings.get("painting.workspacesOff") || "[]") as unknown;
      return Array.isArray(o) ? o.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  };
  const WS_EXT = ".paintingworkspace";
  /** The workspace files of the resource folder (our own format: a name and the panels' layout), by name. */
  async function workspaceFiles(): Promise<Array<{ name: string; file: string; hash: string }>> {
    const folder = (await resourceFolders(false))?.get("workspaces");
    if (!folder) return [];
    const list = (await session.catalog?.list().catch(() => undefined))?.entries ?? [];
    return list
      .filter((e) => e.present && !e.deletedAt && !meta(e).hidden && (e.folderIds ?? []).includes(folder) && e.name.toLowerCase().endsWith(WS_EXT))
      .map((e) => ({ name: e.name.slice(0, -WS_EXT.length), file: e.name, hash: e.hash }));
  }
  /** A workspace file's layout (null: not one of ours). */
  async function workspaceLayout(hash: string): Promise<string | null> {
    const b = await bytesOf(hash);
    try {
      const o = b ? (JSON.parse(new TextDecoder().decode(b)) as { format?: unknown; layout?: unknown }) : null;
      return o?.format === "canvast-painting-workspace" && typeof o.layout === "string" ? o.layout : null;
    } catch {
      return null;
    }
  }
  /** Every workspace by name: those saved here and the files of the resource folder not deleted from the lists. */
  async function workspaceNames(): Promise<string[]> {
    const off = workspacesOff();
    return [...new Set([...Object.keys(workspaces()), ...(await workspaceFiles()).map((f) => f.name).filter((n) => !off.includes(n))])].sort((x, y) => x.localeCompare(y));
  }

  /** The bar's Panels and Workspaces buttons: which panels show; the layouts saved, a new one, the title bars. */
  function addPanelsButton(a: PaintingApp): void {
    const bar = a.root.querySelector(".pt-bar");
    if (!bar) return;
    const b = document.createElement("div");
    b.className = "pt-group";
    b.innerHTML = `<button type="button" class="pt-btn" data-panels aria-haspopup="menu" aria-label="Panels" title="Panels: show or hide">${ICONS.panelRight}</button><button type="button" class="pt-btn" data-workspaces aria-haspopup="menu" aria-label="Workspaces" title="Workspaces: layouts of the panels">${ICONS.panelRight}</button>`;
    bar.append(b);
    // view-state: (which panels show, and the workspaces: a menu of each; every row runs its command)
    b.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const btn = t.closest<HTMLElement>("[data-panels]");
      if (btn) {
        // (as the original's Settings › Dockers: every panel by its name, in the order of the alphabet, ticked when shown; a press shows or
        // hides it and the menu closes)
        const rows = ids().map((id) => ({ id, title: titleOf(id) })).sort((x, y) => x.title.localeCompare(y.title));
        openMoreMenu(btn, rows.map(({ id, title }) => ({ label: title, icon: ICONS[PANEL_HELP[id][0]], hint: PANEL_HELP[id][1], checked: !!dock?.isShown(id), disabled: !!dock?.isFixed(id), command: "painting.showPanel", run: () => void commands.press("painting.showPanel", { panel: id }) })), "Panels");
        return;
      }
      const ws = t.closest<HTMLElement>("[data-workspaces]");
      if (!ws) return;
      void workspaceNames().then((saved) => openMoreMenu(ws, [
        { label: "Default", icon: ICONS.panelRight, hint: "The panels as they first were", command: "painting.workspace", run: () => void commands.press("painting.workspace", { load: "Default" }) },
        ...saved.map((n) => ({ label: n, icon: ICONS.panelRight, hint: "A layout you saved", command: "painting.workspace", run: () => void commands.press("painting.workspace", { load: n }) })),
        { label: "Save workspace…", icon: ICONS.save, hint: "The panels as they are now, by a name", sep: true, command: "painting.workspace", run: () => void saveWorkspace() },
        ...(saved.length ? [{ label: "Delete workspace", icon: ICONS.trash, hint: "A layout you saved", command: "painting.workspace", sub: saved.map((n) => ({ label: n, icon: ICONS.trash, hint: "Deleted", command: "painting.workspace", run: () => void commands.press("painting.workspace", { delete: n }) })), run: () => undefined }] : []),
        { label: "Docker title bars", icon: ICONS.panelTop, hint: "Each panel's name, lock, float and close", checked: dock?.titles !== false, command: "painting.workspace", run: () => void commands.press("painting.workspace", { titles: !dock?.titles }) },
      ], "Workspaces"));
    });
  }
  async function saveWorkspace(): Promise<void> {
    const name = await promptDialog({ title: "Save workspace", lines: ["The panels as they are now, saved by a name to come back to."], value: "", confirmLabel: "Save" });
    if (name?.trim()) await commands.press("painting.workspace", { save: name.trim() });
  }

  /**
   * A panel shown at the pointer (its quick key): the dock's own floating window, moved, sized, docked and stacked as any other, until it
   * is put back as it was (hidden, docked, or its window where it was). Several can float at once; where each goes, the package decides.
   */
  function panelHere(id: PanelId): HTMLElement | null {
    return app && dock ? dock.borrow(id) : null;
  }
  /** A panel floated at the pointer put back as it was (every one: no id). */
  function putBack(id?: PanelId): void {
    for (const k of id ? [id] : PANEL_IDS) dock?.giveBack(k);
  }
  /** The package's menu rows as the app's menu: each runs its action as its command (a group of rows, its first row's). */
  const menuItems = (rows: readonly PaintMenuRow[]): MenuItem[] =>
    rows.map((r) => {
      const sub = r.sub ? menuItems(r.sub) : undefined;
      const command = r.does ? `painting.${r.does[0]}` : (sub?.[0]?.command ?? "painting.layerProperties");
      const range = r.range && { ...r.range, set: (v: number) => void commands.press(command, { ...(r.does?.[1] ?? {}), [r.range!.option]: v }) };
      return { label: r.name, icon: (ICONS as Record<string, string>)[r.icon] ?? "", hint: r.off ? `Not now: ${r.off}` : r.hint, ...(r.sep ? { sep: true } : {}), ...(r.heading ? { heading: true } : {}), ...(r.checked !== undefined ? { checked: r.checked } : {}), ...(r.off ? { disabled: true } : {}), ...(sub ? { sub } : {}), ...(range ? { range } : {}), command, run: () => void (r.does && commands.press(command, { ...(r.does[1] ?? {}) })) };
    });
  /** Whether a panel shows in its place (not hidden, not floating). */
  const panelShown = (id: PanelId): boolean => !!dock && !dock.isBorrowed(id) && dock.isShown(id);

  // ---- files
  const stamp = (): string => {
    const t = new Date(), p = (n: number): string => String(n).padStart(2, "0");
    return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}`;
  };
  /** The New Document window's kept values (JSON): the last made, the recent documents and the saved presets. */
  type NewImageJson = Partial<Omit<NewImageKept, "recent" | "saved">> & { custom?: string; recent?: unknown; saved?: unknown };
  const newImageJson = (): NewImageJson => {
    try {
      const o = JSON.parse(settings.get("painting.newImage") || "{}") as unknown;
      return o && typeof o === "object" ? (o as NewImageJson) : {};
    } catch {
      return {}; // (unreadable: the window's own first values)
    }
  };
  const HEX6 = /^#[0-9a-f]{6}$/i;
  const CONTENTS = ["white", "black", "second", "transparent", "custom"] as const;
  /** One kept document's settings, or null when it is not one. */
  const docSettings = (x: unknown): NewDocSettings | null => {
    const o = x as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return null;
    const n = (k: string, lo: number, hi: number): number | null => (typeof o[k] === "number" && (o[k] as number) >= lo && (o[k] as number) <= hi ? (o[k] as number) : null);
    const w = n("w", 16, 8192), h = n("h", 16, 8192), res = n("res", 0.01, 10000);
    if (w === null || h === null || res === null) return null;
    const contents = CONTENTS.find((c) => c === o["contents"]) ?? "white";
    return { w, h, res, unit: typeof o["unit"] === "string" ? o["unit"] : "px", resUnit: o["resUnit"] === "cm" ? "cm" : "in", contents, colour: typeof o["colour"] === "string" && HEX6.test(o["colour"]) ? o["colour"] : "#ffffff" };
  };
  /** What the New Document window shows: as Create last left it (the size and paper colour are Settings' own rows), with the recent and saved ones. */
  function newKept(): NewImageKept {
    const dpr = Math.min(2, window.devicePixelRatio || 1), k = newImageJson(), paper = settings.get("painting.paper");
    const num = (x: unknown, lo: number, hi: number, def: number): number => (typeof x === "number" && x >= lo && x <= hi ? x : def);
    const list = <T,>(x: unknown, f: (y: unknown) => T | null): T[] => (Array.isArray(x) ? x.map(f).filter((y): y is T => y !== null) : []);
    const contents = CONTENTS.find((c) => c === k.contents) ?? (paper.toLowerCase() === "#ffffff" ? "white" : "custom");
    return {
      w: Math.round(settings.get("painting.width") || Math.min(4096, screen.width * dpr)), h: Math.round(settings.get("painting.height") || Math.min(4096, screen.height * dpr)),
      res: num(k.res, 0.01, 10000, 300), unit: typeof k.unit === "string" ? k.unit : "px", resUnit: k.resUnit === "cm" ? "cm" : "in", contents,
      colour: typeof k.custom === "string" && HEX6.test(k.custom) ? k.custom : paper, place: k.place === "canvas" ? "canvas" : "layer", layers: num(k.layers, 1, 64, 2),
      recent: list(k.recent, docSettings).slice(0, MOST_RECENT),
      saved: list(k.saved, (x) => {
        const d = docSettings(x), name = (x as { name?: unknown } | null)?.name;
        return d && typeof name === "string" && name ? { ...d, name: name.slice(0, 200) } : null;
      }).slice(0, MOST_SAVED),
    };
  }
  /** The window's kept values changed (the last made, the recent list, the saved presets). */
  const keepNewImage = (o: NewImageJson): void => void setSetting("painting.newImage", JSON.stringify({ ...newImageJson(), ...o }));
  /** The size of the picture on the clipboard: the last cut or copy here, else a picture another program copied (none: undefined). */
  async function clipboardSize(a: PaintingApp): Promise<{ w: number; h: number } | undefined> {
    const own = a.clipPicture();
    if (own) return { w: own.width, h: own.height };
    const read = (async () => {
      const pic = (await readClipboardPictures().catch(() => []))[0];
      const bmp = pic ? await createImageBitmap(pic.blob).catch(() => null) : null;
      const size = bmp ? { w: bmp.width, h: bmp.height } : undefined;
      bmp?.close();
      return size;
    })();
    // (a browser that asks first, or is slow to answer, does not hold the window)
    const size = await Promise.race([read, new Promise<undefined>((ok) => setTimeout(ok, 300))]);
    return size && size.w >= 1 && size.h >= 1 ? { w: Math.min(8192, Math.max(16, size.w)), h: Math.min(8192, Math.max(16, size.h)) } : undefined;
  }
  /**
   * A new painting, as New painting's options say. What is not given: the size and paper colour as Settings say, the rest as a painting
   * made without the window always was (72 ppi, a paper layer and one to paint on); only the window shows what Create last made.
   */
  async function blank(a: PaintingApp, o: Record<string, unknown> = {}): Promise<void> {
    const pkg = await import("../painting"), k = newKept();
    const n = (key: string, def: number): number => (typeof o[key] === "number" ? (o[key] as number) : def);
    const colour = typeof o["colour"] === "string" && /^#[0-9a-f]{6}$/i.test(o["colour"]) ? o["colour"] : k.colour;
    const background = o["background"] === "canvas" ? "canvas" : "layer";
    const W = Math.round(n("width", k.w)), H = Math.round(n("height", k.h)), res = n("resolution", 72), opacity = n("opacity", 1), layers = Math.round(n("layers", 2));
    const p = pkg.Painting.blank(W, H, colour, { layers, opacity, asCanvas: background === "canvas", resolution: res });
    const name = typeof o["name"] === "string" ? o["name"].trim() : "";
    p.info.title = name;
    if (typeof o["description"] === "string") p.info.description = o["description"];
    if (o["keep"] === true) {
      // (as the original's window: what Create made is what it shows next time, first in Recent)
      setSetting("painting.width", W);
      setSetting("painting.height", H);
      setSetting("painting.paper", colour);
      const made: NewDocSettings = {
        w: W, h: H, res, unit: typeof o["unit"] === "string" ? o["unit"] : k.unit, resUnit: o["resUnit"] === "cm" ? "cm" : "in",
        contents: CONTENTS.find((c) => c === o["contents"]) ?? k.contents, colour: typeof o["custom"] === "string" && HEX6.test(o["custom"]) ? o["custom"] : k.colour,
      };
      keepNewImage({ res, unit: made.unit, resUnit: made.resUnit, contents: made.contents, custom: made.colour, place: background, layers, recent: [made, ...k.recent.filter((r) => !sameDoc(r, made))].slice(0, MOST_RECENT) });
    }
    a.show(p, `${name ? cleanName(name, "kept", "Painting") : `Painting ${stamp()}`}.ora`);
    a.recorder.clear();
  }
  async function openFirst(a: PaintingApp, listing: Promise<CatalogListing | undefined> | undefined): Promise<void> {
    // (as the original's recovery at start: the autosave copies of paintings never saved are offered back)
    const list = (await listing)?.entries ?? [];
    const names = new Set(list.filter((e) => e.present && !e.deletedAt).map((e) => `${e.folderIds?.[0] ?? ""}/${e.name}`));
    const orphans = list.filter((e) => e.present && !e.deletedAt && !meta(e).hidden && /-autosave\.kra$/.test(e.name) && !names.has(`${e.folderIds?.[0] ?? ""}/${e.name.replace(/-autosave\.kra$/, "")}`));
    let opened = false;
    if (orphans.length) {
      const how = await chooseDialog({ title: "Recover paintings?", lines: [`${plural(orphans.length, "painting")} never saved ${orphans.length === 1 ? "has" : "have"} an autosave copy: ${orphans.slice(0, 5).map((e) => `“${e.name.replace(/-autosave\.kra$/, "")}”`).join(", ")}${orphans.length > 5 ? "…" : ""}`], choices: [{ value: "open", label: "Open them", help: "Each in a tab, with changes to save" }, { value: "delete", label: "Delete them", help: "Their autosave copies are deleted" }, { value: "later", label: "Not now", help: "Asked again next time" }], confirmLabel: "Go on" });
      if (how === "delete") await internal("the autosave copies the person chose to delete at start", () => session.deleteAssets(orphans.map((e) => e.hash), true));
      if (how === "open") {
        const pkg = await import("../painting");
        for (const e of orphans) {
          const rec = await assets.record(e.hash).catch(() => undefined), p = rec ? await pkg.fromKra((n) => zipEntry(rec.blob, [n]), await kraRead(e.folderIds?.[0])) : "gone";
          if (typeof p === "string") continue;
          a.show(p, e.name.replace(/-autosave\.kra$/, ""));
          a.tag = null;
          a.unsavedNow();
          a.recorder.clear();
          opened = true;
        }
      }
    }
    // (as the original's choice of what shows when it starts: the painting open last, or the start page with none open)
    if (!settings.get("painting.reopenLast")) return a.showHome();
    const last = settings.get("painting.last");
    const e = last ? await session.catalog?.entry(last).catch(() => undefined) : undefined;
    if (e && !e.deletedAt && !meta(e).hidden && (await load(a, last, true).catch(() => false))) return;
    // (nothing to open again: the start page, never a blank painting made by itself)
    if (!opened) a.showHome();
  }
  /** A picture opened as a painting of one layer, or why it could not be. */
  async function pictureOf(blob: Blob): Promise<import("../painting").Painting | string> {
    const pkg = await import("../painting"), pic = await createImageBitmap(blob).catch(() => null);
    if (!pic) return "this browser cannot read that picture.";
    const p = pkg.Painting.fromPicture(pic);
    pic.close();
    return p;
  }
  /**
   * Saving as a picture keeps only what the layers make: asked first when the painting has more than one layer or anything else a picture
   * cannot keep (as the original warns); the layers stay open. An AI agent's save goes on.
   */
  async function flatOk(a: PaintingApp, name: string, caller: string): Promise<boolean> {
    const p = a.painting, pt = pictureType(name) ?? (OPENS_PICTURE.test(name) ? "png" : null);
    if (!p || !pt || caller === "agent" || (p.nodes.length === 1 && p.nodes[0]!.kind === "paint" && !p.nodes[0]!.masks?.length)) return true;
    return confirmDialog({ title: "Save as one picture?", lines: [`A ${pt.toUpperCase()} file keeps only the picture the layers make. The layers stay open here; save as .kra or .ora to keep them.`], confirmLabel: "Save picture", danger: false });
  }
  /** The painting's library item when its file is a flat picture, which is written over only when the person says so. */
  async function keptPicture(a: PaintingApp): Promise<CatalogEntry | null> {
    if (!a.tag || !OPENS_PICTURE.test(a.name)) return null;
    const e = await session.catalog?.entry(a.tag).catch(() => undefined);
    return e && !e.deletedAt ? e : null;
  }
  /**
   * Save for whatever saves over the painting's file (Save, F4, closing, placing). An opened picture asks every time: a copy beside
   * it, or written over (an AI agent's `picture`, a copy unless said). The hash, null when not saved, undefined when cancelled.
   */
  async function savePainting(a: PaintingApp, caller: string, picture?: unknown, backup?: string): Promise<string | null | undefined> {
    if (!(await keptPicture(a))) return (await flatOk(a, a.name, caller)) ? save(a, undefined, backup) : undefined;
    const writable = !!pictureType(a.name), p = a.painting;
    let how = picture === "replace" && writable ? "replace" : "copy";
    if (caller !== "agent") {
      const layered = writable && !!p && !(p.nodes.length === 1 && p.nodes[0]!.kind === "paint" && !p.nodes[0]!.masks?.length);
      const answer = await askDialog({ title: `Save “${a.name}”?`, lines: ["A copy keeps the original as it is.", ...(layered ? ["Replacing the file makes the layers one picture."] : [])], confirmLabel: "Save a copy", danger: false, focusOk: true, ...(writable ? { otherLabel: "Replace file" } : {}) });
      if (!answer) return undefined;
      how = answer === "ok" ? "copy" : "replace";
    }
    // (a copy leaves the original as it is: no backup of it to keep)
    return how === "replace" ? save(a, undefined, backup, true) : save(a);
  }
  /** The painting being opened now, if any (Cancel on its notice stops it), and whether the last open was cancelled. */
  let openingNow: { stop: boolean; progress: Progress | null } | null = null, cancelledOpen = false;
  async function load(a: PaintingApp, h: string, ask = false): Promise<boolean> {
    cancelledOpen = false;
    let rec = await assets.record(h).catch(() => undefined);
    if (!rec) return false;
    const pkg = await import("../painting");
    // (as the original's: a file with an autosave copy beside it asks which to open; the copy opened is saved as the file, the file opened
    // throws the copy away)
    const name = rec.name, fid = (await session.catalog?.entry(h).catch(() => undefined))?.folderIds?.[0], auto = ask ? await itemIn(fid, autoName(name)) : undefined;
    let recovered = false;
    if (auto) {
      const how = await chooseDialog({ title: "Autosave found", lines: [`“${name}” has an autosave copy, made while it had changes that were not saved.`], choices: [{ value: "auto", label: "Open autosave", help: "With those changes; saving writes the file" }, { value: "file", label: "Open file", help: "As last saved; the autosave is deleted" }], confirmLabel: "Open" });
      if (!how) return false;
      if (how === "file") await session.deleteAssets([auto.hash], true);
      else {
        const copy = await assets.record(auto.hash).catch(() => undefined);
        if (copy) (rec = { ...copy, name }), (recovered = true);
      }
    }
    // (a picture, as one layer; else the original's own file, or OpenRaster)
    const kra = recovered || /\.kra$/i.test(rec.name), psd = !recovered && /\.ps[db]$/i.test(rec.name), clip = !recovered && /\.clip$/i.test(rec.name), pic = !recovered && OPENS_PICTURE.test(rec.name);
    // (a notice from the start: the file's name, the step in words and how far it is from the layers and bands counted, the time after a
    // few seconds; Cancel where the reading can stop between two layers, a .kra or .ora, nothing made or changed yet)
    const stoppable = !psd && !clip && !pic, opening = { stop: false, progress: null as Progress | null };
    opening.progress = d.progress?.(`Opening “${name}”`, stoppable ? { label: "Cancel", command: "painting.cancelOpen", run: () => void commands.press("painting.cancelOpen", {}, "ui") } : undefined) ?? null;
    openingNow = opening;
    const clock = stepClock(opening.progress, `reading the file (${fmtBytes(rec.blob.size)})`);
    const steps = {
      layer: (n: number, total: number) => clock.step(`layer ${n} of ${total}`, 0.8 * ((n - 1) / Math.max(1, total))),
      picture: (n: number, total: number) => clock.step("drawing the picture", 0.8 + 0.2 * (n / Math.max(1, total))),
      cancelled: () => opening.stop,
    };
    let p: import("../painting").Painting | string;
    try {
      const reading = kra ? { ...(await kraRead(fid)), ...steps } : steps;
      const blob = rec.blob;
      p = pic ? await pictureOf(blob) : psd ? await pkg.fromPsd(new Uint8Array(await blob.arrayBuffer()), steps) : clip ? await pkg.fromClip(new Uint8Array(await blob.arrayBuffer())) : await (kra ? pkg.fromKra((n) => zipEntry(blob, [n]), reading) : pkg.fromOra((n) => zipEntry(blob, [n]), steps));
      if (typeof p !== "string" && !opening.stop) {
        a.show(p, rec.name);
        // (closed once the painting is on the screen: two frames, the view fitted and drawn)
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
    } catch (e) {
      p = e instanceof Error ? e.message : String(e);
    } finally {
      clock.stop();
      if (openingNow === opening) openingNow = null;
      if (!opening.stop) opening.progress?.done();
    }
    if (opening.stop) {
      if (typeof p !== "string") p.dispose();
      cancelledOpen = true;
      return false;
    }
    if (typeof p === "string") {
      d.say(`“${rec.name}” could not be opened: ${p}`);
      return false;
    }
    a.tag = h;
    if (recovered) a.unsavedNow();
    a.recorder.clear();
    // its timelapse, kept beside its layers
    const list = await zipEntry(rec.blob, ["canvast/timelapse.json"]);
    try {
      const info = list ? (JSON.parse(await list.text()) as { frames?: unknown; every?: unknown; on?: unknown }) : null;
      const n = typeof info?.frames === "number" ? Math.min(5000, info.frames) : 0;
      for (let i = 0; i < n; i++) {
        const f = await zipEntry(rec.blob, [`canvast/timelapse/${String(i).padStart(5, "0")}.webp`]);
        if (f) a.recorder.frames.push(new Blob([f], { type: "image/webp" }));
      }
      if (typeof info?.every === "number") a.recorder.every = info.every;
      a.recorder.on = info?.on === true;
    } catch {
      // (a timelapse that cannot be read is left out; the painting opens)
    }
    // its own pies' values (local pies), kept beside its layers
    try {
      const pies = await zipEntry(rec.blob, ["canvast/pies.json"]);
      const m = pies ? (JSON.parse(await pies.text()) as unknown) : null;
      if (m && typeof m === "object" && !Array.isArray(m)) a.localPies = Object.fromEntries(Object.entries(m as Record<string, unknown>).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k.slice(0, 40), (v as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 24)]));
    } catch {
      // (left out when it cannot be read)
    }
    setSetting("painting.last", h);
    await remember(h);
    return true;
  }
  /** File › Open Recent, as the original's: the last ten paintings opened or saved, newest first, by their library items only (their names
   *  are read when the list is shown; a hidden item is never listed). `was`: the item it replaces (a new version saved). */
  async function remember(h: string, was?: string): Promise<void> {
    const e = await session.catalog?.entry(h).catch(() => undefined);
    let list: string[] = [];
    try {
      list = JSON.parse(settings.get("painting.recent")) as string[];
    } catch {
      /* (unreadable: started again) */
    }
    list = list.filter((x) => x !== h && x !== was);
    if (e && !meta(e).hidden) list.unshift(h);
    setSetting("painting.recent", JSON.stringify(list.slice(0, 10)));
  }
  /** File › Sessions: sets of open paintings kept under a name (their library items). */
  const sessionsKept = (): Array<{ name: string; items: string[] }> => {
    try {
      return JSON.parse(settings.get("painting.sessions")) as Array<{ name: string; items: string[] }>;
    } catch {
      return [];
    }
  };
  const keepSessions = (all: Array<{ name: string; items: string[] }>): void => setSetting("painting.sessions", JSON.stringify(all.slice(0, 100)));
  /** The recent paintings still in the library, with their names now. */
  async function recentPaintings(): Promise<Array<{ hash: string; name: string }>> {
    let list: string[] = [];
    try {
      list = JSON.parse(settings.get("painting.recent")) as string[];
    } catch {
      return [];
    }
    const out: Array<{ hash: string; name: string }> = [];
    for (const h of list) {
      const e = await session.catalog?.entry(h).catch(() => undefined);
      if (e && !e.deletedAt && !meta(e).hidden) out.push({ hash: h, name: e.name });
    }
    return out;
  }
  let saving: Promise<string | null> = Promise.resolve(null);
  /** Save the painting into the library (a new version of its item, or a new item in the paintings' folder). Its hash, or null. */
  function save(a: PaintingApp, as?: string, backup?: string, replace?: boolean): Promise<string | null> {
    const next = saving.then(() => saveNow(a, as, backup, replace));
    saving = next.catch(() => null);
    return next;
  }
  /** The open painting's library folder (its first), or undefined when it has none or was never saved. */
  async function folderOf(a: PaintingApp): Promise<string | undefined> {
    const e = a.tag ? await session.catalog?.entry(a.tag).catch(() => undefined) : undefined;
    return e && !e.deletedAt ? e.folderIds?.[0] : undefined;
  }
  /** Whether a file of that name is already in the painting's folder (Save Incremental's names step past it). */
  async function takenIn(a: PaintingApp): Promise<(n: string) => boolean> {
    const fid = await folderOf(a);
    const list = (await session.catalog?.list().catch(() => undefined))?.entries ?? [];
    const names = new Set(list.filter((e) => e.present && !e.deletedAt && e.folderIds?.[0] === fid).map((e) => e.name.toLowerCase()));
    return (n) => names.has(n.toLowerCase());
  }
  /** A vector layer as the original's shape layer (texts as their letters' outlines); null when it holds a picture: its picture then. */
  const shapesSvg = (items: string, w: number, h: number): string | null => {
    try {
      const all = JSON.parse(items) as Array<{ kind?: string }>;
      return d.vector && all.length ? d.vector.svg(items, w, h) : null;
    } catch {
      return null;
    }
  };
  /** The library's folders as their paths of names from the top, by id. */
  async function folderPaths(): Promise<Map<string, string[]>> {
    const list = (await session.catalog?.list().catch(() => undefined))?.folders ?? [], by = new Map(list.map((f) => [f.id, f])), out = new Map<string, string[]>();
    const path = (id: string, depth: number): string[] => {
      const known = out.get(id), f = by.get(id);
      if (known) return known;
      const got = !f || depth > 64 ? [] : [...(f.parentId ? path(f.parentId, depth + 1) : []), f.name];
      out.set(id, got);
      return got;
    };
    for (const f of list) path(f.id, 0);
    return out;
  }
  const libraryNow = async (): Promise<CatalogEntry[]> => ((await session.catalog?.list().catch(() => undefined))?.entries ?? []).filter((e) => e.present && !e.deletedAt);
  /**
   * What a .kra saved now needs from the app: vector layers as SVG, and each file layer's path from the painting's folder, as the original
   * keeps it. A painting not in the Library yet goes where its first save files it (Settings › Painting's folder, at the top), so its
   * paths start from there.
   */
  async function kraWrite(a: PaintingApp): Promise<{ svg: typeof shapesSvg; source: (file: string) => string | null }> {
    const paths = await folderPaths(), fid = await folderOf(a), byHash = new Map((await libraryNow()).map((e) => [e.hash, e]));
    const filed = String(settings.get("painting.folder") ?? "").trim();
    const top = [...paths.values()].find((segs) => segs.length === 1 && segs[0]!.toLowerCase() === filed.toLowerCase());
    const here = fid ? (paths.get(fid) ?? []) : filed ? (top ?? [filed]) : [];
    return {
      svg: shapesSvg,
      source: (file) => {
        const e = byHash.get(file);
        if (!e) return null;
        const there = paths.get(e.folderIds?.[0] ?? "") ?? [];
        let k = 0;
        while (k < here.length && k < there.length && here[k] === there[k]) k++;
        return [...here.slice(k).map(() => ".."), ...there.slice(k), e.name].join("/");
      },
    };
  }
  /** What reading a .kra needs from the app: shape layers as vector items, and a file layer's library file by its path from the folder `fid`. */
  async function kraRead(fid: string | undefined): Promise<{ vector?: (svg: string, w: number, h: number) => string | null; file: (source: string) => string | null }> {
    const paths = await folderPaths(), here = paths.get(fid ?? "") ?? [], key = (segs: readonly string[]): string => segs.join("/").toLowerCase();
    const index = new Map((await libraryNow()).map((e) => [key([...(paths.get(e.folderIds?.[0] ?? "") ?? []), e.name]), e.hash]));
    return {
      ...(d.vector ? { vector: d.vector.fromSvg } : {}),
      file: (source) => {
        const segs = [...here];
        for (const s of source.replace(/\\/g, "/").split("/")) {
          if (s === "..") segs.pop();
          else if (s && s !== ".") segs.push(s);
        }
        return index.get(key(segs)) ?? null;
      },
    };
  }
  /**
   * A .kra or .ora with its name inside (canvast/file-name.txt), so the library keeps it as a file of its own though its bytes are another
   * item's. Its files are read as opening a painting reads them, stored or deflated (the original's own .kra is deflated), and written
   * again in their order (mimetype first, stored).
   */
  async function nameInside(file: File): Promise<File> {
    // (a file all stored, as canvast writes them (an autosave copy just made, a backup of the file as saved): its parts taken as slices
    // of it with their checksums from its directory, nothing read or checked again; the whole file was read twice over for it)
    const { records } = await zipDirectory(file, "any");
    const own = records.filter((r) => !r.name.endsWith("/") && r.name !== "canvast/file-name.txt").sort((x, y) => x.localOffset - y.localOffset);
    if (own.length && own.every((r) => r.method === 0 && !(r.flags & 1) && r.csize === r.usize)) {
      const parts: ZipInput[] = [];
      for (const r of own) {
        const at = await recordStart(file, r);
        parts.push({ name: r.name, data: file.slice(at, at + r.csize), crc: r.crc });
      }
      parts.push({ name: "canvast/file-name.txt", data: new Blob([file.name], { type: "text/plain" }) });
      return new File([await writeZip(parts)], file.name, { type: file.type });
    }
    const ar = await openArchive(file);
    const files = ar.entries.filter((e) => !e.dir && e.record && e.path !== "canvast/file-name.txt").sort((x, y) => x.record!.localOffset - y.record!.localOffset);
    const parts: Array<{ name: string; data: Blob }> = [];
    for (const e of files) parts.push({ name: e.path, data: await ar.read(e) });
    parts.push({ name: "canvast/file-name.txt", data: new Blob([file.name], { type: "text/plain" }) });
    return new File([await writeZip(parts)], file.name, { type: file.type });
  }
  /**
   * Hidden items: what the painting writes into the library from a hidden item's painting is hidden too (a save, a version, a backup,
   * an autosave copy, an export, a timelapse). Every file written from the open painting goes through `hideAlike`, before `a.tag` moves
   * to the new item. A painting with no item of its own (a copy of a hidden one) is remembered.
   */
  const fromHidden = new WeakSet<object>();
  async function isFromHidden(a: PaintingApp): Promise<boolean> {
    const p = a.painting, e = a.tag ? await session.catalog?.entry(a.tag).catch(() => undefined) : undefined;
    // (an item still there says it, shown again too; with no item, what the painting was made from)
    const yes = e ? !!meta(e).hidden : !!p && fromHidden.has(p);
    if (p) yes ? fromHidden.add(p) : fromHidden.delete(p);
    return yes;
  }
  async function hideAlike(a: PaintingApp, hash: string): Promise<void> {
    if (await isFromHidden(a)) await internal("a hidden painting's file is hidden too", () => session.organize((c) => c.updateMeta(hash, { hidden: true }), "Save painting"));
  }
  /** A new file saved as `name` beside the painting (its folder, or the paintings' folder); its hash. */
  async function keepBeside(a: PaintingApp, file: File): Promise<string> {
    const fid = await folderOf(a);
    let { record, duplicate } = await assets.importFileDetailed(file, true);
    // (the library keeps one item per content: a file the same as one there, under another name, gets its name inside to be a file of its own)
    if (duplicate && record.name !== file.name && /\.(kra|ora)$/i.test(file.name)) {
      ({ record } = await assets.importFileDetailed(await nameInside(file), true));
    }
    await hideAlike(a, record.hash);
    if (fid) await session.organize((c) => c.updateMeta(record.hash, { addFolders: [fid] }), "Save painting");
    else d.say(`“${file.name}” saved to ${await fileInLibrary(session, record.hash, settings.get("painting.folder"), ["painting"])}`);
    return record.hash;
  }
  /**
   * Save the painting: as a new version of its library item; with `as`, as a new file of that name beside it, which the painting is
   * from then on (Save As, Save Incremental Version); with `backup`, the file as it was kept first under that name (Save Incremental Backup).
   * An opened picture is written over only with `replace`: else the painting is saved beside it as an OpenRaster file.
   */
  async function saveNow(a: PaintingApp, as?: string, backup?: string, replace?: boolean): Promise<string | null> {
    if (!a.painting) return null;
    // (a notice while it saves, as the original shows its saving: the step and, after a few seconds, the time; gone when saved, or it says why not)
    const name = as ?? a.name, progress = d.progress?.(`Saving “${name}”`) ?? null, clock = stepClock(progress, "packing the layers");
    try {
      const p = a.painting, h = await p.whileSaving(() => saveSteps(a, clock.step, as, backup, replace));
      if (h) progress?.done();
      else progress?.fail(`“${name}” was not saved.`);
      return h;
    } catch (e) {
      progress?.fail(`“${name}” was not saved: ${e instanceof Error ? e.message : String(e)}`);
      throw e;
    } finally {
      clock.stop();
    }
  }
  async function saveSteps(a: PaintingApp, step: (what: string) => void, as?: string, backup?: string, replace?: boolean): Promise<string | null> {
    const p = a.painting;
    if (!p) return null;
    const pkg = await import("../painting");
    await a.recorder.pack();
    const frames = a.recorder.frames.map((data, i) => ({ name: `canvast/timelapse/${String(i).padStart(5, "0")}.webp`, data }));
    const extras = [
      ...frames,
      { name: "canvast/timelapse.json", data: new Blob([JSON.stringify({ frames: frames.length, every: a.recorder.every, on: a.recorder.on })], { type: "application/json" }) },
      ...(Object.keys(a.localPies).length ? [{ name: "canvast/pies.json", data: new Blob([JSON.stringify(a.localPies)], { type: "application/json" }) }] : []),
    ];
    // (its Document Information: one more revision, the date and editing time, the active author profile, as the original's on saving)
    const author: Record<string, string> = {};
    if (settings.get("painting.authorActive") === "profile") for (const [k] of pkg.AUTHOR_FIELDS) {
      const v = String(settings.get(`painting.author${k[0]!.toUpperCase()}${k.slice(1)}` as "painting.authorNickname") ?? "").trim();
      if (v) author[k] = v;
    }
    p.infoSaved(author);
    // (never over an opened picture unless said: beside it, by the next free name of its .ora)
    const kept = as || replace ? null : await keptPicture(a), was = a.name;
    if (kept) {
      const fid = await folderOf(a), names = new Set((await libraryNow()).filter((e) => e.folderIds?.[0] === fid).map((e) => e.name.toLowerCase()));
      as = freeNameIn(names, `${splitName(a.name).stem}.ora`);
    }
    // (in the file's own format: a picture (the layers' picture: a JPEG on white), the original's .kra, or OpenRaster; a picture of a type
    // no browser writes (GIF, BMP…) is saved beside it as a PNG, which the painting is from then on)
    if (!as && OPENS_PICTURE.test(a.name) && !pictureType(a.name)) as = `${splitName(a.name).stem}.png`;
    // (a big picture file (.psb) is saved beside it as a .psd; a .clip, which is not written, as the original's .kra)
    if (!as && /\.psb$/i.test(a.name)) as = `${splitName(a.name).stem}.psd`;
    if (!as && /\.clip$/i.test(a.name)) as = `${splitName(a.name).stem}.kra`;
    const target = as ?? a.name, pt = pictureType(target), kra = /\.kra$/i.test(target), psd = /\.psd$/i.test(target);
    const mime = pt ? `image/${pt}` : psd ? pkg.PSD_MIME : kra ? pkg.KRA_MIME : pkg.ORA_MIME;
    let blob: Blob | null;
    if (pt) blob = await pictureBlob(pt === "jpeg" ? onColour(p.comp, "#ffffff") : p.comp, pt, pt === "png" ? undefined : 92);
    else if (psd) blob = await pkg.psdBytes(p);
    else blob = await writeZip((await (kra ? pkg.kraParts(p, extras, await kraWrite(a)) : pkg.oraParts(p, extras))).map((x) => ({ name: x.name, data: x.data, crc: pkg.packedCrc(x.data) })));
    if (!blob) {
      d.say(`This browser cannot write ${pt?.toUpperCase()} pictures: save it as .kra or .ora.`);
      return null;
    }
    step(`keeping it (${fmtBytes(blob.size)})`);
    const file = new File([blob], target, { type: mime });
    let h: string | null;
    const hash = a.tag;
    const had = hash ? await session.catalog?.entry(hash).catch(() => undefined) : undefined;
    if (backup && hash && had && !had.deletedAt) {
      const old = await assets.record(hash).catch(() => undefined);
      if (old) await keepBeside(a, new File([old.blob], backup, { type: mime }));
    }
    // (Backup on saving, as the original's: the file as it was kept beside it first, under its suffix, or numbered with .1 the newest)
    if (!as && hash && had && !had.deletedAt && settings.get("painting.backupOnSave") && /\.(kra|ora)$/i.test(a.name)) await backupOf(a, hash);
    const autos = [autoName(a.name), autoName(target)];
    if (as) h = await keepBeside(a, file);
    else if (hash && had && !had.deletedAt) h = await session.saveVersion(hash, file);
    else {
      const { record } = await assets.importFileDetailed(file, true);
      h = record.hash;
      await hideAlike(a, h);
      const where = await fileInLibrary(session, h, settings.get("painting.folder"), ["painting"]);
      d.say(`“${a.name}” saved to ${where}`);
    }
    if (!h) return null;
    if (kept) {
      d.say(`“${was}” kept as it was; saved as “${as}”`);
    }
    if (a.painting === p) {
      a.tag = h;
      a.saved(as ?? a.name);
    }
    setSetting("painting.last", h);
    await remember(h, as ? undefined : (hash ?? undefined));
    // (saved: its autosave copies are no longer needed, as the original's)
    const gone: string[] = [];
    for (const n of new Set(autos)) {
      const e = await itemBeside(a, n);
      if (e) gone.push(e.hash);
    }
    if (gone.length) await session.deleteAssets(gone, true);
    return h;
  }
  /**
   * A progress notice's words kept current: the step, and after a few seconds the time it has taken (m:ss), each second; `step` names
   * the next one (with how far it is, when known); `stop` ends the clock (the notice is closed by its own `done` or `fail`).
   */
  function stepClock(progress: Progress | null, first: string): { step(what: string, fraction?: number | null): void; stop(): void } {
    const began = performance.now();
    let what = first, fraction: number | null = null;
    const tell = (): void => {
      const s = Math.floor((performance.now() - began) / 1000);
      progress?.update(fraction, s >= 3 ? `${what}, ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : what);
    };
    tell();
    const timer = setInterval(tell, 1000);
    return {
      step: (w, f = null) => ((what = w), (fraction = f), tell()),
      stop: () => clearInterval(timer),
    };
  }
  /** An autosave shows its notice only when it takes longer than this. */
  const AUTOSAVE_QUIET_MS = 3000;
  /** A painting's autosave copy's name, as the original's: its file's name and "-autosave.kra". */
  const autoName = (name: string): string => `${name}-autosave.kra`;
  /** The library item of that name in a folder (none: anywhere), or undefined. */
  async function itemIn(fid: string | undefined, name: string): Promise<CatalogEntry | undefined> {
    const list = (await session.catalog?.list().catch(() => undefined))?.entries ?? [];
    return list.find((e) => e.present && !e.deletedAt && e.name === name && (!fid || e.folderIds?.[0] === fid));
  }
  const itemBeside = async (a: PaintingApp, name: string): Promise<CatalogEntry | undefined> => itemIn(await folderOf(a), name);
  /**
   * A file kept beside the painting over the item of its name there (an autosave copy, a backup); a file of the same bytes as another
   * item gets its name inside, as keepBeside does. Its hash.
   */
  async function keepCopy(a: PaintingApp, file: File): Promise<string | null> {
    const named = await nameInside(file), had = await itemBeside(a, file.name);
    if (had) {
      const h = await session.saveVersion(had.hash, named);
      if (h) await hideAlike(a, h);
      return h;
    }
    const fid = await folderOf(a), { record } = await assets.importFileDetailed(named, true);
    await hideAlike(a, record.hash);
    if (fid) await session.organize((c) => c.updateMeta(record.hash, { addFolders: [fid] }), "Save painting");
    else await fileInLibrary(session, record.hash, settings.get("painting.folder"), ["painting"]);
    return record.hash;
  }
  /** Backup on saving: the painting's file as it is now kept as "name~" (the suffix set), or as "name.1~" with the older ones numbered on. */
  async function backupOf(a: PaintingApp, hash: string): Promise<void> {
    const old = await assets.record(hash).catch(() => undefined);
    if (!old) return;
    const sfx = settings.get("painting.backupSuffix"), n = settings.get("painting.backupCount");
    if (n > 1) {
      const at = (i: number): string => `${a.name}.${i}${sfx}`;
      const last = await itemBeside(a, at(n));
      if (last) await session.deleteAssets([last.hash], true);
      const moves: Array<{ hash: string; name: string }> = [];
      for (let i = n - 1; i >= 1; i--) {
        const e = await itemBeside(a, at(i));
        if (e) moves.push({ hash: e.hash, name: at(i + 1) });
      }
      if (moves.length) await session.renameAssets(moves);
    }
    await keepCopy(a, new File([old.blob], n > 1 ? `${a.name}.1${sfx}` : `${a.name}${sfx}`, { type: old.type }));
  }
  /** Autosave, as the original's: a copy of the painting beside its file (name-autosave.kra) while it has changes; the file is not touched. */
  const autoAt = new WeakMap<object, object>();
  async function autosave(): Promise<void> {
    const a = app, p = a?.painting;
    if (!a || !p || !a.unsaved || autoAt.get(p) === p.revision) return;
    const rev = p.revision, pkg = await import("../painting");
    // (quiet, as the original's, unless it takes long: then its notice, gone when it is kept)
    let shown: Progress | null = null;
    const slow = setTimeout(() => (shown = d.progress?.(`Autosaving “${a.name}”`) ?? null), AUTOSAVE_QUIET_MS);
    try {
      const file = new File([await writeZip((await pkg.kraParts(p, [], await kraWrite(a))).map((x) => ({ name: x.name, data: x.data, crc: pkg.packedCrc(x.data) })))], autoName(a.name), { type: pkg.KRA_MIME });
      await internal("the painting's autosave copy (Settings > Painting > Autosave every)", () => keepCopy(a, file));
      autoAt.set(p, rev);
      (shown as Progress | null)?.done();
    } catch (e) {
      (shown as Progress | null)?.fail(`The autosave copy of “${a.name}” was not kept: ${e instanceof Error ? e.message : String(e)}`);
      throw e;
    } finally {
      clearTimeout(slow);
    }
  }
  /** A picture of the painting as a file in the library (by `name`, cleaned, with the type's extension), tagged; its item, or null when it could not be made. */
  async function keepPicture(a: PaintingApp, pic: HTMLCanvasElement | OffscreenCanvas, name: string, tag: string, type: "png" | "jpeg" | "webp" = "png", quality?: number, dpi?: number): Promise<{ hash: string; name: string; where: string } | null> {
    const mime = `image/${type}`, blob = await pictureBlob(pic, type, quality);
    if (!blob) return null;
    const { record } = await assets.importFileDetailed(new File([dpi ? await pngWithDpi(blob, dpi) : blob], `${cleanName(name, "kept", "picture")}.${type === "jpeg" ? "jpg" : type}`, { type: mime }), true);
    await hideAlike(a, record.hash);
    return { hash: record.hash, name: record.name, where: await fileInLibrary(session, record.hash, settings.get("painting.folder"), [tag]) };
  }
  /**
   * Export and Export Advanced, as the original's: the picture as its layers make it, as a PNG (Export) or as the type and options its
   * window gives (Export Advanced): here into the library. A JPEG has no transparency: it is filled with the colour given, white at first.
   */
  async function exportPicture(ap: PaintingApp, o: Record<string, unknown>): Promise<Result> {
    const p = ap.painting;
    if (!p) return { ok: false, error: "Open a painting first." };
    const type = o["type"] === "jpeg" || o["type"] === "webp" ? o["type"] : "png";
    const quality = typeof o["quality"] === "number" ? Math.min(100, Math.max(0, Math.round(o["quality"]))) : undefined;
    // (Export Advanced's Resize: the picture flattened, then scaled by its filter)
    const size = (k: string, was: number): number => (typeof o[k] === "number" && Number.isFinite(o[k]) ? Math.min(90000, Math.max(1, Math.round(o[k] as number))) : was);
    const w = size("width", p.width), h = size("height", p.height);
    let pic: HTMLCanvasElement | OffscreenCanvas = w === p.width && h === p.height ? p.comp : ap.exportPicture(w, h, typeof o["filter"] === "string" ? o["filter"] : "Bicubic");
    // (a JPEG has no transparency; a PNG or WebP without its alpha channel is filled too)
    if (type === "jpeg" || o["alpha"] === false) pic = onColour(pic, typeof o["background"] === "string" && /^#[0-9a-f]{6}$/i.test(o["background"]) ? o["background"] : "#ffffff");
    const res = typeof o["resolution"] === "number" && o["resolution"] > 0 && type === "png" ? o["resolution"] : undefined;
    const name = typeof o["name"] === "string" && o["name"].trim() ? o["name"].trim() : baseName(ap);
    const progress = d.progress?.(`Exporting “${name}”`) ?? null, clock = stepClock(progress, `making the ${type.toUpperCase()} picture`);
    let kept: Awaited<ReturnType<typeof keepPicture>>;
    try {
      kept = await keepPicture(ap, pic, name, "painting", type, type === "png" ? undefined : quality ?? 80, res);
    } catch (e) {
      progress?.fail(`“${name}” was not exported: ${e instanceof Error ? e.message : String(e)}`);
      throw e;
    } finally {
      clock.stop();
    }
    if (!kept) {
      progress?.fail(`This browser cannot write ${type.toUpperCase()} pictures.`);
      return { ok: false, error: `This browser cannot write ${type.toUpperCase()} pictures.` };
    }
    progress?.done();
    // (Also save: the painting kept too, with its layers, as the original's "Also save your image as" its own file)
    if (o["alsoSave"] === true) await commands.press("painting.save");
    d.say(`“${kept.name}” saved to ${kept.where}`);
    return { ok: true, made: [kept.hash], what: kept.name };
  }
  /**
   * Save Group Layers, as the original's: each group layer (only the top ones unless asked; invisible ones only when asked) as a
   * picture of the painting's size, named "<name>_<group name, spaces as _>": here PNG files into the library. The original stops
   * looking inside a group at its first child that is not a group; here every group inside is saved.
   */
  async function saveGroups(ap: PaintingApp, o: Record<string, unknown>): Promise<Result> {
    const p = ap.painting;
    if (!p) return { ok: false, error: "Open a painting first." };
    const invisible = o["invisible"] === true, topOnly = o["topOnly"] !== false;
    const base = typeof o["name"] === "string" && o["name"].trim() ? o["name"].trim() : splitName(ap.name).stem;
    const groups: Array<{ id: string; name: string }> = [];
    const walk = (list: readonly { id: string; name: string; kind: string; visible: boolean; children?: unknown }[], top: boolean): void => {
      for (const n of [...list].reverse()) {
        if (n.kind !== "group" || (!n.visible && !invisible)) continue;
        groups.push({ id: n.id, name: n.name });
        if (!topOnly || !top) walk((n.children ?? []) as typeof list, false);
      }
    };
    walk(p.nodes, true);
    if (!groups.length) return { ok: false, error: invisible ? "The painting has no group layers." : "The painting has no visible group layers." };
    const made: string[] = [];
    for (const g of groups) {
      const kept = await keepPicture(ap, p.layerPicture(g.id), `${base}_${g.name.replace(/ /g, "_")}`, "layer");
      if (!kept) return { ok: false, error: "The picture could not be made here." };
      made.push(kept.hash);
    }
    d.say(`${made.length === 1 ? "1 group" : `${made.length} groups`} saved to the library`);
    return { ok: true, made, what: made.length === 1 ? "1 group saved" : `${made.length} groups saved` };
  }
  /**
   * Export Layers, as the original's script: every layer a picture of its own, the top one first, named after the painting, its groups and
   * itself (the original's folders: here the Library's paintings folder). A group is gone into (or, Group as layer, one picture); filter
   * layers are left out unless asked, hidden ones only when asked; each is the painting's size unless cut to its pixels. A JPEG has no
   * transparency: white behind it, as Export's. Masks are left out.
   */
  async function exportLayers(ap: PaintingApp, o: Record<string, unknown>): Promise<Result> {
    const p = ap.painting;
    if (!p) return { ok: false, error: "Open a painting first." };
    const type = o["type"] === "png" ? "png" : "jpeg", filters = o["filters"] === true, ignoreHidden = o["ignoreInvisible"] === true, asOne = o["groupAsLayer"] === true;
    const trim = o["trim"] === true, prefix = o["prefix"] === true, base = splitName(ap.name).stem;
    type Node = { id: string; name: string; kind: string; visible: boolean; children?: Node[] };
    const jobs: Array<{ id: string; name: string }> = [];
    const walk = (list: readonly Node[], path: string): void => {
      let k = 0;
      for (const n of [...list].reverse()) {
        const name = prefix ? `${k}-${n.name}` : n.name;
        if (n.kind === "group" && !asOne) {
          k++;
          walk(n.children ?? [], `${path} - ${name}`);
          continue;
        }
        if (!filters && n.kind === "filter") continue;
        if (ignoreHidden && !n.visible) continue;
        jobs.push({ id: n.id, name: `${path} - ${name}` });
        k++;
      }
    };
    walk(p.nodes as unknown as Node[], base);
    if (!jobs.length) return { ok: false, error: "The painting has no layers to export." };
    const made: string[] = [];
    for (const j of jobs) {
      let pic: HTMLCanvasElement | OffscreenCanvas = p.layerPicture(j.id) as HTMLCanvasElement | OffscreenCanvas;
      if (trim) pic = trimmed(pic) ?? pic;
      if (type === "jpeg") pic = onWhite(pic);
      const kept = await keepPicture(ap, pic, j.name, "layer", type);
      if (!kept) return { ok: false, error: "The picture could not be made here." };
      made.push(kept.hash);
    }
    d.say(`${made.length === 1 ? "1 layer" : `${made.length} layers`} exported to the library`);
    return { ok: true, made, what: made.length === 1 ? "1 layer exported" : `${made.length} layers exported` };
  }
  /** A picture cut to its pixels (null: it has none). */
  function trimmed(pic: HTMLCanvasElement | OffscreenCanvas): HTMLCanvasElement | null {
    const g = pic.getContext("2d") as CanvasRenderingContext2D | null;
    if (!g) return null;
    const { width: w, height: h } = pic, a = g.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3]) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
    if (x1 < 0) return null;
    const c = document.createElement("canvas");
    c.width = x1 - x0 + 1;
    c.height = y1 - y0 + 1;
    c.getContext("2d")!.drawImage(pic, -x0, -y0);
    return c;
  }
  /** A picture over white (a JPEG keeps no transparency). */
  function onWhite(pic: HTMLCanvasElement | OffscreenCanvas): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = pic.width;
    c.height = pic.height;
    const g = c.getContext("2d")!;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(pic, 0, 0);
    return c;
  }
  async function keepFile(a: PaintingApp, blob: Blob | null, name: string, what: string, folder = ""): Promise<Result> {
    if (!blob) return { ok: false, error: `The ${what} could not be made here.` };
    const { record } = await assets.importFileDetailed(new File([blob], name, { type: blob.type }), true);
    await hideAlike(a, record.hash);
    const where = await fileInLibrary(session, record.hash, folder || settings.get("painting.folder"), ["timelapse"]);
    d.say(`The ${what} “${record.name}” is in ${where}`);
    return { ok: true, made: [record.hash], what: record.name };
  }
  const baseName = (a: PaintingApp): string => splitName(a.name).stem;
  /** The timelapse made as a GIF or a video with its export options, into its Library folder. */
  async function exportFilm(ap: PaintingApp, f: ReturnType<PaintingApp["filmOptions"]>): Promise<Result> {
    const r = ap.recorder;
    if (!r.count) return { ok: false, error: "The timelapse has no pictures yet." };
    if (f.format === "gif") {
      d.say("Making the GIF…");
      return keepFile(ap, await r.gif(f), `${baseName(ap)} timelapse.gif`, "timelapse GIF", f.folder);
    }
    d.say(`Making the video: it takes ${Math.max(1, Math.round(r.count / f.fps + f.first + f.last))} s`);
    return keepFile(ap, await r.video(f), `${baseName(ap)} timelapse.${MediaRecorder.isTypeSupported("video/mp4;codecs=avc1") ? "mp4" : "webm"}`, "timelapse video", f.folder);
  }

  // ---- the painting resource folder: a library folder with a folder of its own for each kind (bundles, brushes, paintoppresets…)
  /** The resource folder's own folders by kind ("" the folder itself), made when missing if `make`; null when there is none. */
  async function resourceFolders(make: boolean): Promise<Map<string, string> | null> {
    const catalog = session.catalog;
    const name = settings.get("painting.resources").trim();
    if (!catalog || !name) return null;
    const pkg = await import("../painting");
    const folders = listedFolders(await catalog.allFolders()).folders;
    let root = folders.find((f) => f.parentId === null && f.name.toLowerCase() === name.toLowerCase());
    if (!root) {
      if (!make) return null;
      const id = newObjectId();
      await session.organize((c) => c.createFolder(name, null, id), "New folder");
      root = { id, name, parentId: null };
    }
    const out = new Map<string, string>([["", root.id]]);
    for (const k of pkg.RESOURCE_KINDS) {
      let f = folders.find((x) => x.parentId === root.id && x.name.toLowerCase() === k);
      if (!f && make) {
        const id = newObjectId();
        await session.organize((c) => c.createFolder(k, root.id, id), "New folder");
        f = { id, name: k, parentId: root.id };
      }
      if (f) out.set(k, f.id);
    }
    return out;
  }
  /** A bundle's files, read from its zip. */
  const openBundle = (bytes: Uint8Array): Promise<BundleReader | null> => openBundleFile(new Blob([bytes as BlobPart]));
  /** A bundle's files, read from its zip where it is stored: only the files asked for are read, the bundle never whole. */
  async function openBundleFile(file: Blob): Promise<BundleReader | null> {
    try {
      const ar = await openArchive(file);
      const files = ar.entries.filter((e) => !e.dir && !e.locked && !e.unsupported);
      return {
        names: files.map((e) => e.path),
        read: async (n) => {
          const e = files.find((x) => x.path === n);
          return e ? new Uint8Array(await (await ar.read(e)).arrayBuffer()) : null;
        },
      };
    } catch {
      return null;
    }
  }
  // The resource index, as the original keeps one beside its resources: each preset's name, tags and picture, read once when its
  // file first comes; kept in the resource folder as resourcecache.json and checked at each start. A brush is read from its file
  // (or its bundle, which stays packed) only when it is picked.
  const INDEX_FILE = "resourcecache.json";
  let index: ResourceIndex | null = null;
  const openBundles = new Map<string, Promise<BundleReader | null>>();
  type Report = { listed: number; left: Array<{ name: string; why: string }> };
  /** The default brushes (the original's own default presets, CC0), carried in the app: a bundle read as one in the library is. */
  const DEFAULT_BRUSHES = "Default brushes.bundle";
  let defaults: Promise<{ hash: string; bytes: Uint8Array }> | null = null;
  const defaultBrushes = (): Promise<{ hash: string; bytes: Uint8Array }> =>
    (defaults ??= import("../painting/default-bundle").then((m) => ({ hash: `default-brushes:${m.DEFAULT_BUNDLE.length}`, bytes: m.DEFAULT_BUNDLE })));
  async function bytesOf(hash: string): Promise<Uint8Array | null> {
    if (hash.startsWith("default-brushes:")) return (await defaultBrushes()).bytes;
    const r = await assets.record(hash).catch(() => undefined);
    return r ? new Uint8Array(await r.blob.arrayBuffer()) : null;
  }
  /** A stored file as it is stored (never copied whole into the page's memory). */
  async function fileOf(hash: string): Promise<Blob | null> {
    if (hash.startsWith("default-brushes:")) return new Blob([(await defaultBrushes()).bytes as BlobPart]);
    return (await assets.record(hash).catch(() => undefined))?.blob ?? null;
  }
  /** A resource's bytes: a library file, or a file inside a library bundle (each bundle opened once while the app runs). */
  async function readSource(src: ResourceSource): Promise<Uint8Array | null> {
    if (!src.path) return bytesOf(src.hash);
    let b = openBundles.get(src.hash);
    if (!b) openBundles.set(src.hash, (b = fileOf(src.hash).then((x) => (x ? openBundleFile(x) : null))));
    return (await b)?.read(src.path) ?? null;
  }
  /** The resource folder's presets listed from the index (read once per new file), each read when it is picked. */
  async function readResources(a: PaintingApp, listing?: Promise<CatalogListing | undefined>): Promise<Report | null> {
    const pkg = await import("../painting");
    const where = await resourceFolders(false);
    const files: ResourceFile[] = [];
    // (the default brushes first, read as any bundle; Manage Resource Libraries turns them off as one)
    const dflt = await defaultBrushes();
    if (!a.bundlesOff().includes(DEFAULT_BRUSHES)) files.push({ hash: dflt.hash, name: DEFAULT_BRUSHES, kind: "bundles", tags: [], bytes: async () => dflt.bytes });
    let kept: { hash: string } | undefined;
    if (where) {
      const kindOf = new Map([...where].filter(([k]) => k === "bundles" || k === "brushes" || k === "paintoppresets" || k === "patterns" || k === "gradients" || k === "palettes" || k === "gamutmasks" || k === "asl").map(([k, id]) => [id, k as ResourceFile["kind"]]));
      const list = (await (listing ?? session.catalog?.list().catch(() => undefined)))?.entries ?? [];
      for (const e of list) {
        if (!e.present || meta(e).hidden || e.deletedAt) continue;
        if (e.name === INDEX_FILE && (e.folderIds ?? []).includes(where.get("")!)) kept = e;
        const kind = (e.folderIds ?? []).map((id) => kindOf.get(id)).find((k) => !!k);
        // (a bundle turned off in Manage Resource Libraries is not read, as the original's deactivated storage)
        if (kind && !(kind === "bundles" && a.bundlesOff().includes(e.name))) files.push({ hash: e.hash, name: e.name, kind, tags: e.tags ?? [], bytes: () => bytesOf(e.hash) });
      }
      if (!index && kept) {
        const raw = await bytesOf(kept.hash);
        try {
          const o = raw ? (JSON.parse(new TextDecoder().decode(raw)) as ResourceIndex) : null;
          if (o?.v === 5 && o.files) index = o;
        } catch {
          /* (unreadable: made again) */
        }
      }
    }
    const got = await pkg.indexResources(files, openBundle, index ?? pkg.emptyIndex());
    index = got.index;
    // (each preset listed by its picture and name; one read already stays as it is; listed before the index is kept, so the brush
    // chosen is read at once)
    const stubs = pkg.indexedPresets(index).map((p) => pkg.extraBrushes().find((b) => b.id === p.id && !b.stub) ?? pkg.makeBrush({ id: p.id, name: p.name, tags: p.tags, stub: true, ...(p.icon ? { icon: p.icon } : {}) }));
    pkg.addBrushes(stubs, true);
    a.brushesChanged();
    if (got.changed && where) {
      const file = new File([JSON.stringify(index)], INDEX_FILE, { type: "application/json" });
      if (kept) await session.saveVersion(kept.hash, file);
      else {
        const { record } = await assets.importFileDetailed(file, true);
        await session.organize((c) => c.updateMeta(record.hash, { addFolders: [where.get("")!] }), "Resource index").catch(() => undefined);
      }
    }
    return { listed: stubs.length, left: got.left };
  }
  /** Read a listed preset now (it was picked); the error, or null. */
  async function loadBrush(id: string): Promise<string | null> {
    const pkg = await import("../painting");
    if (!index) return "The resource folder is not read yet.";
    const r = await pkg.loadIndexedBrush(id, index, readSource);
    if (!r.brush) return `That brush could not be read: ${r.why.join("; ")}.`;
    pkg.addBrushes([r.brush]);
    if (r.why.length) d.say(`${r.brush.name}: ${r.why.join("; ")}`);
    return null;
  }
  /** What a reading came to, in words. */
  const reportWords = (r: Report | null): string => {
    if (!r) return `There is no resource folder yet: import brushes, or make the library folder “${settings.get("painting.resources")}”.`;
    const parts = [`${r.listed} ${r.listed === 1 ? "brush" : "brushes"} from the resource folder`];
    if (r.left.length) parts.push(`${r.left.length} left out: ${r.left.slice(0, 3).map((x) => `${x.name} (${x.why})`).join(", ")}${r.left.length > 3 ? "…" : ""}`);
    return parts.join("; ");
  };
  /** A file saved into a kind's folder of the resource folder: a new version of its own file there when it has one; an error, or null. */
  async function saveResource(kind: string, blob: File, label: string): Promise<string | null> {
    const where = await resourceFolders(true);
    const folder = where?.get(kind);
    if (!folder) return "Settings > Painting > Resource folder is empty: give it a folder name first.";
    const own = ((await session.catalog?.list().catch(() => undefined))?.entries ?? []).find((e) => e.present && !e.deletedAt && e.name === blob.name && (e.folderIds ?? []).includes(folder));
    if (own) await session.saveVersion(own.hash, blob);
    else {
      const { record } = await assets.importFileDetailed(blob, false);
      await session.organize((c) => c.updateMeta(record.hash, { addFolders: [folder] }), label);
    }
    if (app) await readResources(app);
    return null;
  }
  /** Bytes downloaded to the device as a file. */
  function download(file: string, bytes: Uint8Array): boolean {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes as BlobPart]));
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return true;
  }
  /** Files chosen on this device (none when the chooser is closed). */
  const chooseFiles = (accept: string): Promise<File[]> =>
    new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = true;
      input.accept = accept;
      input.addEventListener("cancel", () => resolve([]));
      // view-state: (the chooser's own control: what it gives goes back to the command that opened it)
      input.addEventListener("change", () => resolve([...(input.files ?? [])]));
      input.click();
    });


  // ---- autosave: while it has changes, every few minutes; never while a stroke is painted
  settings.subscribe((k) => k === "painting.autosave" && arm());
  function arm(): void {
    clearInterval(autoTimer);
    const m = settings.get("painting.autosave");
    // (an autosave copy, never the file itself: the file changes only when the person saves)
    if (m > 0) autoTimer = window.setInterval(() => void autosave().catch(() => undefined), m * 60_000);
  }
  arm();

  // ---- commands
  const optionsOf = (a: PaintingAction): OptionSpec[] => ("options" in PAINTING_ACTIONS[a] ? (PAINTING_ACTIONS[a].options as readonly OptionSpec[]) : []).map((o) => ({ ...o }));
  /** Cuts and copies made in a hidden painting: a new painting made from one is hidden too. */
  const hiddenClips = new WeakSet<object>();
  /** The size of the picture a hidden painting put on the system clipboard last (null: the last one put there was not from a hidden one). */
  let hiddenPicture: string | null = null;
  const sizeOf = (p: { width: number; height: number }): string => `${p.width}x${p.height}`;
  /** A reference image copied: on the system clipboard, marked as a cut or copy is. */
  function writeRefClipboard(png: Blob): Promise<boolean> {
    const hidden = app ? isFromHidden(app) : Promise.resolve(false);
    const done = (async () => {
      const wrote = writeSystemClipboard({ image: png });
      const bmp = await createImageBitmap(png);
      hiddenPicture = (await hidden) ? sizeOf(bmp) : null;
      bmp.close();
      return (await wrote) !== "failed";
    })();
    copying = done.then(() => undefined, () => undefined);
    return done;
  }
  /** The size of the PNG the last cut or copy put on the system clipboard: a paste of that same picture is the cut or copy itself. */
  let lastCopySize = -1;
  /** The last cut or copy's writing: a paste waits for it, so that it reads what was just copied. */
  let copying: Promise<void> = Promise.resolve();
  async function copyToSystem(ap: PaintingApp): Promise<void> {
    // (the painting copied from is read at once, before another can be shown)
    const c = ap.clipPicture(), key = ap.clipKey(), hidden = await isFromHidden(ap);
    if (key && hidden) hiddenClips.add(key);
    if (!c) return;
    hiddenPicture = hidden ? sizeOf(c) : null;
    const png = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
    if (!png) return;
    lastCopySize = png.size;
    if ((await writeSystemClipboard({ image: png })) === "failed") lastCopySize = -1;
  }
  async function exec(a: PaintingAction, o: Record<string, unknown>, ctx: RunContext): Promise<Result> {
    // (at once when the painting is loaded: a stroke lifted is kept by its command before anything else, so a stroke begun at once after
    // it never finds it unkept, throws it away and paints it again from its points, which held the app and left squares unshown)
    const ap = app ?? (await ensure());
    const allowPaint = ctx.caller !== "agent" || TEST_SETUP();
    // (the pies of the person's own, from Settings or an agent: made, renamed, deleted and listed by the pies' own code)
    if (a === "pieList") {
      const { PIE_KINDS } = await import("../painting");
      return { ok: true, value: ap.quick.pies.map((p) => ({ id: p.id, name: p.name, kind: p.kind, kindName: PIE_KINDS.find(([k]) => k === p.kind)?.[1] ?? p.kind, made: !!p.made })) };
    }
    if (a === "pieNew") {
      let kind = typeof o["kind"] === "string" ? o["kind"] : null, name = typeof o["name"] === "string" ? o["name"] : undefined;
      if (o["ask"] === true && ctx.caller !== "agent") {
        const { PIE_KINDS } = await import("../painting");
        // (its kind first, each a catalogue of its own, as the original plugin's pies; then its name)
        kind = await chooseDialog({ title: "New pie", lines: ["What the pie holds. Its values are chosen in the pie itself (its settings, at its corner)."], choices: PIE_KINDS.map(([v, l]) => ({ value: v, label: l, help: "" })), confirmLabel: "Next" });
        if (!kind) return { ok: true, unseen: true };
        const n = await promptDialog({ title: "New pie", lines: ["Its name, as Settings > Shortcuts shows it."], value: "", confirmLabel: "Make" });
        if (n === null) return { ok: true, unseen: true };
        name = n;
      }
      if (!kind) return { ok: false, error: '"kind" is brush, tool, blend, layerBlend, action, colour, opacity or size.' };
      const made = ap.quick.makePie(kind as Parameters<typeof ap.quick.makePie>[0], name);
      return typeof made === "string" ? { ok: false, error: made } : { ok: true, value: made.id, note: `“${made.name}” made: give it a key in Settings > Shortcuts.` };
    }
    // (the keys of your own, as the original's templates: made, edited, renamed, deleted and listed by the keys' own code)
    if (a === "keyList") return { ok: true, value: ap.quick.fixed.map((k) => ({ id: k.id, name: k.name, type: k.type, made: !!k.made })) };
    if (a === "keyNew") {
      let type = typeof o["type"] === "string" ? o["type"] : null, kind = typeof o["kind"] === "string" ? o["kind"] : null, name = typeof o["name"] === "string" ? o["name"] : undefined;
      if (o["ask"] === true && ctx.caller !== "agent") {
        const { KEY_TYPES, PIE_KINDS, QUICK_TOGGLES, TRACK_KINDS } = await import("../painting");
        type = await chooseDialog({ title: "New quick key", lines: ["What the key does while it is held."], choices: KEY_TYPES.map(([v, l, help]) => ({ value: v, label: l, help })), confirmLabel: "Next" });
        if (!type) return { ok: true, unseen: true };
        const kinds: ReadonlyArray<readonly [string, string]> = type === "held" ? [...QUICK_TOGGLES, ...PIE_KINDS] : type === "cycle" ? PIE_KINDS : type === "tracker" ? TRACK_KINDS : [["angle", "Canvas rotation"], ["brushAngle", "Brush rotation"]];
        kind = await chooseDialog({ title: "New quick key", lines: ["What it changes."], choices: kinds.map(([v, l]) => ({ value: v, label: l, help: "" })), confirmLabel: "Next" });
        if (!kind) return { ok: true, unseen: true };
        const n = await promptDialog({ title: "New quick key", lines: ["Its name, as Settings > Shortcuts shows it."], value: "", confirmLabel: "Make" });
        if (n === null) return { ok: true, unseen: true };
        name = n;
      }
      if (!type || !kind) return { ok: false, error: '"type" is held, cycle, tracker or rotation, with its "kind".' };
      const made = ap.quick.makeKey(type as Parameters<typeof ap.quick.makeKey>[0], kind, name);
      if (typeof made === "string") return { ok: false, error: made };
      // (its settings open in the painting view, where the key works)
      if (o["ask"] === true && ctx.caller !== "agent") {
        d.enterView();
        ap.quick.editKey(made.id);
      }
      return { ok: true, value: made.id, note: `“${made.name}” made: give it a key in Settings > Shortcuts.` };
    }
    if (a === "keyEdit" && ctx.caller !== "agent") d.enterView();
    if (a === "keyEdit") return ap.quick.editKey(String(o["id"] ?? "")) ? { ok: true } : { ok: false, error: "Only a key of your own has settings here." };
    if (a === "keyRename") return ap.quick.renameKey(String(o["id"] ?? ""), String(o["name"] ?? "")) ? { ok: true } : { ok: false, error: "Only a key of your own is renamed, with a name." };
    if (a === "keyDelete") return ap.quick.removeKey(String(o["id"] ?? "")) ? { ok: true } : { ok: false, error: "Only a key of your own is deleted." };
    if (a === "pieRename") return ap.quick.renamePie(String(o["id"] ?? ""), String(o["name"] ?? "")) ? { ok: true } : { ok: false, error: "Only a pie of your own is renamed, with a name." };
    if (a === "pieDelete") return ap.quick.removePie(String(o["id"] ?? "")) ? { ok: true } : { ok: false, error: "Only a pie of your own is deleted." };
    // (Save Group Layers' window is the painting's own; it then comes back here without "ask")
    if (a === "groupsSave" && o["ask"] !== true) return saveGroups(ap, o);
    if (a === "layersExport" && o["ask"] !== true) return exportLayers(ap, o);
    if (a === "docExport" && o["ask"] !== true) return exportPicture(ap, o);
    if (a === "layerToFile" && typeof o["file"] !== "string") {
      // (as the original's Convert to File Layer: the layer saved as "<painting>_<layer>.png", here into the library, then shown by a file layer)
      const p = ap.painting, node = p?.find(typeof o["layer"] === "string" ? o["layer"] : p.active)?.node;
      if (!p || !node || node.kind === "mask") return { ok: false, error: "Pick a layer to convert." };
      const kept = await keepPicture(ap, p.layerPicture(node.id), `${baseName(ap)}_${node.name}`, "layer");
      if (!kept) return { ok: false, error: "The picture could not be made here." };
      return ap.act("layerToFile", { layer: node.id, file: kept.hash }, allowPaint);
    }
    if (a === "layerInfo" && o["ask"] === true) {
      // (the original's Dublin Core page; its Exif and List pages left out: a layer made here has nothing else)
      const p = ap.painting, node = p?.find(typeof o["layer"] === "string" ? o["layer"] : p.active)?.node;
      if (!p || !node) return { ok: false, error: "Pick a layer." };
      const keys = ["creator", "publisher", "rights", "date", "title", "description"] as const;
      const labels = { creator: "Creator name", publisher: "Publisher", rights: "Rights", date: "Date", title: "Title", description: "Description" };
      const got = await promptFields({ title: `Metadata of “${node.name}”`, lines: [], fields: keys.map((k) => ({ label: labels[k], value: node.info?.[k] ?? "" })), confirmLabel: "Save" });
      if (!got) return { ok: true, unseen: true };
      return ap.act("layerInfo", { layer: node.id, ...Object.fromEntries(keys.map((k, i) => [k, got[i] ?? ""])) }, allowPaint);
    }
    switch (a) {
      case "new": {
        // (a new painting opens in a tab of its own; the others stay open as they are)
        // (as the original's File › New: with no size given, the Create New Document window, whose Create runs this again with what it shows)
        if (typeof o["width"] !== "number" && typeof o["height"] !== "number" && ctx.caller !== "agent") {
          ap.openNewImage({ ...newKept(), ...((c) => (c ? { clipboard: c } : {}))(await clipboardSize(ap)) });
          return { ok: true, unseen: true };
        }
        await blank(ap, o);
        return { ok: true, what: ap.name };
      }
      case "newPresets": {
        // (New Document's Saved tab: a preset kept by its name, or deleted; its Recent tab: one size or all taken off)
        if (o["do"] === "forget" || o["do"] === "forgetAll") {
          const recent = newKept().recent, i = o["index"];
          if (o["do"] === "forget" && !(typeof i === "number" && recent[i])) return { ok: false, error: '"index" is a Recent size, 0 the newest.' };
          keepNewImage({ recent: o["do"] === "forget" ? recent.filter((_, j) => j !== i) : [] });
          return { ok: true, what: "Recent" };
        }
        const name = typeof o["name"] === "string" ? o["name"].trim().slice(0, 200) : "";
        if (!name) return { ok: false, error: '"name" names the preset.' };
        const saved = newKept().saved.filter((p) => p.name !== name);
        if (o["do"] === "delete") {
          keepNewImage({ saved });
          return { ok: true, what: name };
        }
        const d = docSettings({ w: o["width"], h: o["height"], res: o["resolution"], unit: o["unit"], resUnit: o["resUnit"], contents: o["contents"], colour: o["colour"] });
        if (!d) return { ok: false, error: '"width" and "height" are 16 to 8192 px, "resolution" pixels per inch.' };
        keepNewImage({ saved: [...saved, { ...d, name }].slice(-MOST_SAVED) });
        return { ok: true, what: name };
      }
      case "open": {
        let h = typeof o["hash"] === "string" ? o["hash"] : null;
        if (!h) {
          if (ctx.caller === "agent") return { ok: false, error: '"hash" names the library item to open.' };
          const list = (await session.catalog?.list().catch(() => undefined))?.entries ?? [];
          const items = list.filter((e) => e.present && !meta(e).hidden && opensInPainting(e.name)).sort((x, y) => y.importedAt - x.importedAt).map((e) => ({ hash: e.hash, name: e.name, thumb: async () => (await session.catalog?.thumb(e.hash).catch(() => undefined))?.blob }));
          h = await openLibraryPicker(null, items, { noun: ["painting", "paintings"] });
          if (!h) return { ok: true, unseen: true };
        }
        if (o["show"] === true) d.enterView();
        if (ap.showTag(h)) return { ok: true, what: ap.name };
        return (await load(ap, h, ctx.caller !== "agent")) ? { ok: true, what: ap.name } : cancelledOpen ? { ok: true, unseen: true } : { ok: false, error: "That item is not a painting or picture this can open (.ora, .kra, .psd, .psb, .clip, PNG, JPEG, WebP, GIF, BMP, AVIF)." };
      }
      case "docClose": {
        // (changes not saved: asked, as the original asks: save them, throw them away, or keep the painting open)
        const i = typeof o["index"] === "number" ? o["index"] : -1;
        if (o["discard"] !== true && i >= 0) {
          // (its tab picked first: it is the painting asked about)
          const picked = ap.act("docPick", { index: i }, allowPaint);
          if (!picked.ok) return { ok: false, error: picked.error };
        }
        if (o["discard"] !== true && ap.unsaved && !ap.otherView) {
          if (ctx.caller === "agent") return { ok: false, error: `“${ap.name}” has changes not saved: save it first, or close it with "discard".` };
          const how = await chooseDialog({ title: `Close “${ap.name}”?`, lines: ["It has changes that are not saved."], choices: [{ value: "save", label: "Save", help: "Saved into the library, then closed" }, { value: "discard", label: "Discard", help: "Closed without its changes" }], confirmLabel: "Close" });
          if (!how) return { ok: true, unseen: true };
          if (how === "save") {
            const h = await savePainting(ap, ctx.caller);
            if (h === undefined) return { ok: true, unseen: true };
            if (!h) return { ok: false, error: "The painting was not saved, so it stays open." };
          }
        }
        const r = ap.act("docClose", { ...(i >= 0 && o["discard"] === true ? { index: i } : {}), discard: true }, allowPaint);
        // (the last painting closed: the start page shows, nothing new is made by itself)
        return r.ok ? { ok: true, ...(r.what ? { what: r.what } : {}) } : { ok: false, error: r.error };
      }
      case "splitAlphaSave":
      case "layerSaveImage": {
        // (as the original's Save Layer/Mask: the layer as it shows, the painting's size, as a picture file: here into the library;
        // and its Split Alpha › Save Merged: the mask's layer with the mask as its opacity, named after the layer)
        const p = ap.painting;
        if (!p) return { ok: false, error: "Open a painting first." };
        const id = typeof o["layer"] === "string" ? o["layer"] : p.active, found = p.find(id)?.node;
        if (!found) return { ok: false, error: "There is no such layer." };
        const pkg = await import("../painting");
        const merged = a === "splitAlphaSave" ? pkg.alphaMerged(p, id) : null;
        if (typeof merged === "string") return { ok: false, error: merged };
        const kept = await keepPicture(ap, merged?.pic ?? p.layerPicture(id), merged?.name ?? found.name, "layer");
        if (!kept) return { ok: false, error: "The picture could not be made here." };
        d.say(`“${kept.name}” saved to ${kept.where}`);
        return { ok: true, made: [kept.hash], what: kept.name };
      }
      case "assistantsLoad":
      case "referencesLoad": {
        // (as the original's Load of the Assistant and Reference Images tools: a file of theirs, here from the library)
        if (!ap.painting) return { ok: false, error: "Open a painting first." };
        const ext = a === "assistantsLoad" ? /\.paintingassistant$/i : /\.krf$/i, noun: [string, string] = a === "assistantsLoad" ? ["assistants file", "assistants files"] : ["reference images file", "reference images files"];
        let h = typeof o["file"] === "string" ? o["file"] : null;
        if (!h && a === "assistantsLoad" && typeof o["xml"] === "string") {
          const r = ap.act("assistantsLoad", { xml: o["xml"] }, allowPaint);
          return r.ok ? { ok: true, ...(r.what ? { what: r.what } : {}) } : { ok: false, error: r.error };
        }
        if (!h) {
          if (ctx.caller === "agent") return { ok: false, error: '"file" names the library item to load.' };
          const list = (await session.catalog?.list().catch(() => undefined))?.entries ?? [];
          const items = list.filter((e) => e.present && !meta(e).hidden && ext.test(e.name)).sort((x, y) => y.importedAt - x.importedAt).map((e) => ({ hash: e.hash, name: e.name, thumb: async () => (await session.catalog?.thumb(e.hash).catch(() => undefined))?.blob }));
          h = await openLibraryPicker(null, items, { noun });
          if (!h) return { ok: true, unseen: true };
        }
        const rec = await assets.record(h).catch(() => undefined);
        if (!rec) return { ok: false, error: "There is no such library item." };
        if (a === "assistantsLoad") {
          const r = ap.act("assistantsLoad", { xml: await rec.blob.text() }, allowPaint);
          return r.ok ? { ok: true, ...(r.what ? { what: r.what } : {}) } : { ok: false, error: r.error };
        }
        const xml = await zipEntry(rec.blob, ["reference_images.xml"]);
        if (!xml) return { ok: false, error: `“${rec.name}” is not a reference images file.` };
        const text = await xml.text(), pictures: Record<string, { pic: ImageBitmap; png: Blob }> = {};
        for (const src of new Set(Array.from(text.matchAll(/src="([^"]+)"/g), (m) => m[1]!))) {
          const png = await zipEntry(rec.blob, [src]);
          const pic = png ? await createImageBitmap(png).catch(() => null) : null;
          if (png && pic) pictures[src] = { pic, png };
        }
        const r = ap.act("referencesLoad", { xml: text, pictures }, allowPaint);
        return r.ok ? { ok: true, ...(r.what ? { what: r.what } : {}) } : { ok: false, error: r.error };
      }
      case "referencesSave": {
        // (as the original's Save of the Reference Images tool: a zip of reference_images.xml and the pictures; here into the library)
        if (!ap.painting) return { ok: false, error: "Open a painting first." };
        const got = await ap.referencesFile();
        if (!got) return { ok: false, error: "There are no reference images to save." };
        const zip = await writeZip([{ name: "reference_images.xml", data: new Blob([got.xml]) }, ...got.parts.map(([name, data]) => ({ name, data }))]);
        const { record } = await assets.importFileDetailed(new File([zip], `${cleanName(ap.name, "kept", "references")}.krf`, { type: "application/zip" }), true);
        await hideAlike(ap, record.hash);
        const where = await fileInLibrary(session, record.hash, settings.get("painting.folder"), ["references"]);
        d.say(`“${record.name}” saved to ${where}`);
        return { ok: true, made: [record.hash], what: record.name };
      }
      case "assistantsSave": {
        // (as the original's Save of the Assistant tool: the assistants as its file; here into the library, named after the painting)
        if (!ap.painting) return { ok: false, error: "Open a painting first." };
        const xml = ap.assistantsXml();
        if (!xml) return { ok: false, error: "There are no assistants to save." };
        const { record } = await assets.importFileDetailed(new File([xml], `${cleanName(ap.name, "kept", "assistants")}.paintingassistant`, { type: "application/xml" }), true);
        await hideAlike(ap, record.hash);
        const where = await fileInLibrary(session, record.hash, settings.get("painting.folder"), ["assistants"]);
        d.say(`“${record.name}” saved to ${where}`);
        return { ok: true, made: [record.hash], what: record.name };
      }
      case "vectorSaveSvg": {
        // (as the original's Save Vector Layer as SVG: the layer's shapes on a page of the painting's size; here into the library)
        const p = ap.painting;
        if (!p) return { ok: false, error: "Open a painting first." };
        const id = typeof o["layer"] === "string" ? o["layer"] : p.active, node = p.find(id)?.node;
        if (node?.kind !== "vector") return { ok: false, error: "Pick a vector layer." };
        const svg = d.vector?.svg(node.vector ?? "[]", p.width, p.height) ?? null;
        if (!svg) return { ok: false, error: "The layer has no shapes to save as SVG." };
        const { record } = await assets.importFileDetailed(new File([svg], `${cleanName(node.name, "kept", "layer")}.svg`, { type: "image/svg+xml" }), true);
        await hideAlike(ap, record.hash);
        const where = await fileInLibrary(session, record.hash, settings.get("painting.folder"), ["layer"]);
        d.say(`“${record.name}” saved to ${where}`);
        return { ok: true, made: [record.hash], what: record.name };
      }
      case "theme": {
        // (as the original's Settings › Themes: here the app's own themes, the same as Settings › Appearance)
        const t = o["theme"];
        if (t !== "system" && t !== "light" && t !== "dark") return { ok: false, error: '"theme" is system, light or dark.' };
        setSetting("ui.theme", t);
        return { ok: true, what: t };
      }
      case "settingsOpen":
        // (the original's Configure: here the Painting page of Settings)
        return commands.press("settings.tab:painting", {}, ctx.caller) ? { ok: true } : { ok: false, error: "Settings cannot open now." };
      case "prefsReset": {
        // (the original's Reset All Settings: asked, then its settings file cleared; here the painting's own settings, and its page of Settings)
        if (ctx.caller !== "agent" && o["sure"] !== true && !(await confirmDialog({ title: "Reset all settings?", lines: ["The painting's settings go back to how they were at first: tools, brushes' sizes, panels' choices, the mixer, task sets, and its page of Settings. Paintings and resources stay."], confirmLabel: "Reset" }))) return { ok: true, unseen: true };
        const r = ap.act("prefsReset", { sure: true }, allowPaint);
        if (!r.ok) return { ok: false, error: r.error };
        for (const k of Object.keys(SETTINGS)) if (k.startsWith("painting.") && !KEPT_BY_RESET.has(k)) resetSetting(k);
        return { ok: true, what: "Reset" };
      }
      case "helpTip": {
        // (the original's Tip of the Day: a tip at a time, Previous and Next; the tips are this app's own)
        let at = Math.floor(Math.random() * PAINT_TIPS.length);
        listDialog({
          title: "Tip of the day", testid: "painting-tip",
          body: () => `<p data-tip-text>${esc(PAINT_TIPS[at]!)}</p><div class="confirm-actions"><button type="button" data-tip="-1" data-view-state>Previous</button><button type="button" data-tip="1" data-view-state>Next</button></div>`,
          // view-state: (another tip shown)
          onClick: (t, refresh) => {
            const b = t.closest<HTMLElement>("[data-tip]");
            if (b) (at = (at + Number(b.dataset["tip"]) + PAINT_TIPS.length) % PAINT_TIPS.length), refresh();
          },
        });
        return { ok: true };
      }
      case "helpLog":
        // (the original's Show log for bug reports: here the session's errors, as the About page lists them)
        errorsDialog();
        return { ok: true };
      case "helpColour": {
        // (the original's colour management information: here what the app keeps and what the screen can show)
        const wide = typeof matchMedia === "function" && matchMedia("(color-gamut: p3)").matches;
        listDialog({ title: "Colour management", testid: "painting-colour-info", lines: ["Paintings are kept as 8-bit sRGB: every layer, mask and saved file.", `This screen ${wide ? "can show wider colours than sRGB (Display P3); sRGB is shown as the browser maps it" : "shows sRGB"}.`, "There are no colour profiles, soft proofing or other colour spaces."], body: () => "" });
        return { ok: true };
      }
      case "helpAbout":
        // (the original's Help menu: About, and the system's information for a bug report, are the app's About and diagnostics page)
        return commands.press("settings.tab:about", {}, ctx.caller) ? { ok: true } : { ok: false, error: "The About page cannot open now." };
      case "sessions": {
        // (as the original's Session Manager: the sessions listed; New keeps the open paintings under a name, Switch To closes the
        // paintings and opens the session's, Rename and Delete)
        let picked = sessionsKept()[0]?.name ?? "";
        const run = async (id: string, opts: Record<string, unknown>): Promise<void> => void (await commands.press(`painting.${id}`, opts, ctx.caller));
        const sessionButton = async (act: string, refresh: () => void, close: () => void): Promise<void> => {
          if (act === "new") {
            const n = (await promptDialog({ title: "New session", lines: ["Its name: the open paintings are kept under it."], value: `Session ${sessionsKept().length + 1}`, confirmLabel: "OK" }))?.trim();
            if (n) await run("sessionSave", { name: n }), (picked = n);
          } else if (act === "rename" && picked) {
            const n = (await promptDialog({ title: "Rename session", lines: ["Its new name."], value: picked, confirmLabel: "OK" }))?.trim();
            if (n) await run("sessionRename", { name: picked, to: n }), (picked = n);
          } else if (act === "delete" && picked) {
            if (await confirmDialog({ title: `Delete “${picked}”?`, lines: ["Only the session goes: its paintings stay in the library."], confirmLabel: "Delete" })) await run("sessionDelete", { name: picked });
          } else if (act === "open" && picked) {
            await run("sessionOpen", { name: picked });
            return close();
          }
          refresh();
        };
        listDialog({
          title: "Session Manager", testid: "painting-sessions",
          body: () => {
            const all = sessionsKept();
            if (!all.some((s) => s.name === picked)) picked = all[0]?.name ?? "";
            const rows = all.map((s) => `<li class="tree-row choice-row" role="option" tabindex="0" aria-selected="${s.name === picked}" data-session="${esc(s.name)}" data-view-state><span class="choice-name"><span>${esc(s.name)}</span></span><span class="choice-hint">${plural(s.items.length, "painting")}</span></li>`).join("");
            const none = picked ? "" : " disabled";
            return `<ul class="choice-list choice-tree" role="listbox" aria-label="Sessions">${rows || `<li class="choice-empty">No session yet: New keeps the open paintings as one.</li>`}</ul>
              <div class="confirm-actions"><button type="button" data-ses="new">New…</button><button type="button" data-ses="rename"${none}>Rename…</button><button type="button" data-ses="delete"${none}>Delete…</button><button type="button" data-ses="open"${none}>Switch To</button></div>`;
          },
          // commands: painting.sessionSave, painting.sessionOpen, painting.sessionRename, painting.sessionDelete (picking a row is only shown)
          onClick: (t, refresh, close) => {
            const row = t.closest<HTMLElement>("[data-session]");
            if (row) return void ((picked = row.dataset["session"]!), refresh());
            const act = t.closest<HTMLElement>("[data-ses]")?.dataset["ses"];
            if (act) void sessionButton(act, refresh, close);
          },
        });
        return { ok: true };
      }
      case "sessionSave": {
        const name = typeof o["name"] === "string" ? o["name"].trim().slice(0, 200) : "";
        if (!name) return { ok: false, error: '"name" is the session\'s name.' };
        // (a hidden item is never kept in a session: its name would show in the list)
        const items: string[] = [];
        for (const h of ap.openTags()) {
          const e = await session.catalog?.entry(h).catch(() => undefined);
          if (e && !e.deletedAt && !meta(e).hidden) items.push(h);
        }
        if (!items.length) return { ok: false, error: "No saved painting is open: save one first." };
        keepSessions([...sessionsKept().filter((s) => s.name !== name), { name, items }]);
        return { ok: true, what: `${name}: ${plural(items.length, "painting")}` };
      }
      case "sessionOpen": {
        const s = sessionsKept().find((x) => x.name === o["name"]);
        if (!s) return { ok: false, error: "There is no session of that name." };
        // (the open paintings closed first, each asked about when it has changes; Cancel keeps them and stops)
        const closed = await exec("docCloseAll", {}, ctx);
        if (!closed.ok || closed.unseen) return closed;
        let n = 0;
        for (const h of s.items) if ((await exec("open", { hash: h }, ctx)).ok) n++;
        return n ? { ok: true, what: `${s.name}: ${plural(n, "painting")} opened` } : { ok: false, error: "None of its paintings is in the library now." };
      }
      case "sessionRename": {
        const all = sessionsKept(), s = all.find((x) => x.name === o["name"]), to = typeof o["to"] === "string" ? o["to"].trim().slice(0, 200) : "";
        if (!s || !to) return { ok: false, error: '"name" is a session\'s name and "to" its new one.' };
        if (all.some((x) => x.name === to && x !== s)) return { ok: false, error: "A session has that name already." };
        keepSessions(all.map((x) => (x === s ? { ...x, name: to } : x)));
        return { ok: true };
      }
      case "sessionDelete": {
        const all = sessionsKept();
        if (!all.some((x) => x.name === o["name"])) return { ok: false, error: "There is no session of that name." };
        keepSessions(all.filter((x) => x.name !== o["name"]));
        return { ok: true };
      }
      case "quit": {
        // (as the original's Quit: every painting closed, each asked about when it has changes (Cancel stays); here the app stays open,
        // and the canvas is shown)
        const closed = await exec("docCloseAll", {}, ctx);
        if (!closed.ok || closed.unseen) return closed;
        return commands.press("go.canvas", {}, ctx.caller) ? { ok: true } : { ok: false, error: "The canvas cannot open now." };
      }
      case "recentClear":
        // (File › Open Recent › Clear, as the original's)
        setSetting("painting.recent", "[]");
        return { ok: true };
      case "docRename": {
        // (its file in the library renamed, as the Library's Rename does: undo, note links and the file on disk with it; its type kept)
        let name = typeof o["name"] === "string" ? o["name"] : "";
        if (!name.trim()) {
          if (ctx.caller === "agent") return { ok: false, error: '"name" is the new name.' };
          name = (await promptDialog({ title: "Rename", lines: ["File name:"], value: ap.name, confirmLabel: "Rename" })) ?? "";
          if (!name.trim()) return { ok: true, unseen: true };
        }
        const own = splitName(ap.name).ext, typed = splitName(name.trim());
        const next = `${cleanName(typed.ext.toLowerCase() === own.toLowerCase() ? typed.stem : name.trim(), "kept", "painting")}${own}`;
        if (next === ap.name) return { ok: true, unseen: true };
        const h = ap.tag && (await session.catalog?.entry(ap.tag).catch(() => undefined)) ? ap.tag : null;
        if (h) {
          if (session.readOnly) return { ok: false, error: "This workspace is read-only." };
          if (!(await session.renameAssets([{ hash: h, name: next }]))) return { ok: false, error: "It could not be renamed." };
        }
        ap.retitle(next);
        return { ok: true, what: next, ...(h ? { changed: [h] } : {}) };
      }
      case "docReload": {
        // (as the original's Reload: the painting as last saved, its changes dropped after asking)
        const h = ap.tag;
        if (!h || !(await session.catalog?.entry(h).catch(() => undefined))) return { ok: false, error: "It was never saved: there is nothing to reload." };
        if (ap.unsaved && ctx.caller !== "agent" && o["discard"] !== true && !(await confirmDialog({ title: `Reload “${ap.name}”?`, lines: ["Its changes since it was saved are lost."], confirmLabel: "Reload" }))) return { ok: true, unseen: true };
        const closed = ap.act("docClose", { discard: true }, allowPaint);
        if (!closed.ok) return { ok: false, error: closed.error };
        return (await load(ap, h)) ? { ok: true, what: ap.name } : { ok: false, error: "It could not be read again." };
      }
      case "docOpenCopy": {
        // (as the original's Open existing Document as Untitled Document: opened, not tied to its file: Save makes a new one)
        let h = typeof o["hash"] === "string" ? o["hash"] : null;
        if (!h) {
          if (ctx.caller === "agent") return { ok: false, error: '"hash" names the library item to open.' };
          const list = (await session.catalog?.list().catch(() => undefined))?.entries ?? [];
          // (New From Template: only the paintings Create Template made, by their tag)
          const templates = o["templates"] === true;
          const items = list.filter((e) => e.present && !meta(e).hidden && /\.ora$/i.test(e.name) && (!templates || meta(e).tags.includes("template"))).sort((x, y) => y.importedAt - x.importedAt).map((e) => ({ hash: e.hash, name: e.name, thumb: async () => (await session.catalog?.thumb(e.hash).catch(() => undefined))?.blob }));
          if (templates && !items.length) return { ok: false, error: "There are no templates yet: make one with Create Template From Image." };
          h = await openLibraryPicker(null, items, { noun: templates ? ["template", "templates"] : ["painting", "paintings"] });
          if (!h) return { ok: true, unseen: true };
        }
        if (!(await load(ap, h))) return { ok: false, error: "That item is not a painting this can open (OpenRaster, .ora)." };
        ap.tag = null;
        return { ok: true, what: ap.name };
      }
      case "docCloseAll": {
        // (as the original's Close All: each painting closed in turn, its changes asked about; Cancel keeps the rest open)
        // (as many as were open: with the last one closed, the start page shows)
        const open = (ap.state()["docs"] as string[]).length;
        let n = 0;
        while (n < open) {
          const r = await exec("docClose", { index: 0, ...(o["discard"] === true ? { discard: true } : {}) }, ctx);
          if (!r.ok || r.unseen) return n ? { ok: true, what: `Closed ${plural(n, "painting")}` } : r;
          n++;
        }
        return { ok: true, what: `Closed ${plural(n, "painting")}` };
      }
      case "docTemplate": {
        // (as the original's Create Template From Image: the painting kept as a template, which New From Template opens a copy of;
        // here an OpenRaster file in the library tagged "template")
        const p = ap.painting;
        if (!p) return { ok: false, error: "Open a painting first." };
        let name = typeof o["name"] === "string" ? o["name"].trim() : "";
        if (!name) {
          if (ctx.caller === "agent") return { ok: false, error: '"name" names the template.' };
          name = (await promptDialog({ title: "Create Template", lines: [], value: baseName(ap), confirmLabel: "Create" }))?.trim() ?? "";
          if (!name) return { ok: true, unseen: true };
        }
        const pkg = await import("../painting");
        const zip = await writeZip((await pkg.oraParts(p, [])).map((x) => ({ name: x.name, data: x.data })));
        const { record } = await assets.importFileDetailed(new File([zip], `${cleanName(name, "kept", "painting")}.ora`, { type: pkg.ORA_MIME }), true);
        await hideAlike(ap, record.hash);
        const where = await fileInLibrary(session, record.hash, settings.get("painting.folder"), ["template"]);
        d.say(`Template “${record.name}” saved to ${where}`);
        return { ok: true, made: [record.hash], what: record.name };
      }
      case "docCopy": {
        // (as the original's Create Copy From Current Image: the painting as it is now, layers and all, in a new tab, "(Copy)" after its name, not saved)
        const p = ap.painting;
        if (!p) return { ok: false, error: "Open a painting first." };
        const pkg = await import("../painting");
        const zip = await writeZip((await pkg.oraParts(p, [])).map((x) => ({ name: x.name, data: x.data })));
        const copy = await pkg.fromOra((name) => zipEntry(zip, [name]));
        if (typeof copy === "string") return { ok: false, error: copy };
        const name = `${baseName(ap)} (Copy).ora`;
        if (await isFromHidden(ap)) fromHidden.add(copy);
        ap.show(copy, name, true);
        return { ok: true, what: name };
      }
      case "save": {
        if (o["picture"] === "replace" && (await keptPicture(ap)) && !pictureType(ap.name)) return { ok: false, error: `“${ap.name}” cannot be written as that kind of picture: save a copy.` };
        const h = await savePainting(ap, ctx.caller, o["picture"]);
        if (h === undefined) return { ok: true, unseen: true };
        return h ? { ok: true, changed: [h], what: ap.name } : { ok: false, error: "The painting was not saved." };
      }
      case "saveAs":
      case "saveVersion":
      case "saveBackup": {
        // (as the original's: a painting never saved is saved as a new file first, its name asked)
        const fresh = !ap.tag || !(await session.catalog?.entry(ap.tag).catch(() => undefined));
        if (a === "saveAs" || fresh) {
          let name = typeof o["name"] === "string" ? o["name"] : "";
          if (!name.trim()) {
            if (ctx.caller === "agent") return { ok: false, error: '"name" is the new file\'s name.' };
            name = (await promptDialog({ title: "Save As", lines: ["File name:"], value: ap.name, confirmLabel: "Save" })) ?? "";
            if (!name.trim()) return { ok: true, unseen: true };
          }
          // (its type from the name typed: .kra, .ora, .psd or a picture's; none typed: the painting's own)
          const typed = splitName(name.trim()).ext.slice(1).toLowerCase(), known = SAVES_AS.includes(typed), own = splitName(ap.name).ext.slice(1).toLowerCase();
          const ext = known ? typed : SAVES_AS.includes(own) ? own : "ora";
          const stem = cleanName(known ? splitName(name.trim()).stem : name.trim(), "kept", "painting");
          // (the opened picture's own name typed: written over only when the person says so; an agent's goes beside it)
          const replace = ctx.caller !== "agent" && `${stem}.${ext}`.toLowerCase() === ap.name.toLowerCase() && !!(await keptPicture(ap));
          if (replace) {
            if (!(await confirmDialog({ title: `Replace “${ap.name}”?`, lines: ["It is written over with the picture the layers make; as it was, it goes to the trash."], confirmLabel: "Replace file" }))) return { ok: true, unseen: true };
          } else if (!(await flatOk(ap, `${stem}.${ext}`, ctx.caller))) return { ok: true, unseen: true };
          const h = replace ? await save(ap, undefined, undefined, true) : await save(ap, `${stem}.${ext}`);
          return h ? { ok: true, made: [h], what: ap.name } : { ok: false, error: "The painting was not saved." };
        }
        const pkg = await import("../painting"), taken = await takenIn(ap);
        const next = a === "saveVersion" ? pkg.versionName(ap.name, taken) : pkg.backupName(ap.name, taken);
        if (!next) return { ok: false, error: "Every name of that number is taken: save it with a higher number by Save As." };
        const h = a === "saveVersion" ? await save(ap, next) : await savePainting(ap, ctx.caller, undefined, next);
        if (h === undefined) return { ok: true, unseen: true };
        return h ? { ok: true, changed: [h], what: a === "saveVersion" ? next : `${ap.name}, its backup ${next}` } : { ok: false, error: "The painting was not saved." };
      }
      case "place": {
        // (an opened picture not painted on is placed as it is)
        const h = !ap.unsaved && (await keptPicture(ap)) ? ap.tag : await savePainting(ap, ctx.caller);
        if (h === undefined) return { ok: true, unseen: true };
        if (!h) return { ok: false, error: "The painting was not saved, so it was not placed." };
        d.toCanvas();
        const n = await session.placeAssets([h]);
        return n ? { ok: true, made: [h] } : { ok: false, error: "It could not be placed: open a canvas first." };
      }
      case "patternsImport":
      case "layerStylesImport":
      case "palettesImport":
      case "brushesImport": {
        const pkg = await import("../painting");
        const patternsOnly = a === "patternsImport";
        if (ctx.caller === "agent") return { ok: false, error: "Resource files are chosen on the device in the Painting view; or put them in the resource folder in the library and reload." };
        // (the Patterns panel's Import takes the original's pattern files: its own .pat and pictures)
        // (and the Palette panel's Import its palettes: the original's .kpl and GIMP's .gpl)
        const files = await chooseFiles(patternsOnly ? ".pat,.png,.jpg,.jpeg,.gif,.bmp,.webp" : a === "palettesImport" ? ".kpl,.gpl" : a === "layerStylesImport" ? ".asl" : ".kpp,.myb,.bundle,.gbr,.gih,.png,.svg,.pat,.kgm,.paintingworkspace");
        if (!files.length) return { ok: true, unseen: true };
        const where = await resourceFolders(true);
        if (!where) return { ok: false, error: "Settings > Painting > Resource folder is empty: give it a folder name first." };
        const skipped: string[] = [];
        for (const f of files) {
          // (our own workspace files go into the workspaces folder: the index reads none of them)
          const kind = patternsOnly ? "patterns" : f.name.toLowerCase().endsWith(WS_EXT) ? "workspaces" : pkg.resourceKindOf(f.name);
          const folder = kind ? where.get(kind) : undefined;
          if (!folder) {
            skipped.push(f.name);
            continue;
          }
          const { record } = await assets.importFileDetailed(f, false);
          await session.organize((c) => c.updateMeta(record.hash, { addFolders: [folder] }), "Import brushes");
        }
        const report = await readResources(ap);
        const counted = patternsOnly && index ? `${pkg.indexedPatterns(index).length} patterns in the resource folder` : reportWords(report);
        const words = counted + (skipped.length ? `; not ${patternsOnly ? "pattern" : "brush"} files: ${skipped.join(", ")}` : "");
        d.say(words);
        return { ok: true, what: words };
      }
      case "brushSave":
      case "brushOverwrite": {
        // (as the original's Save New Brush Preset: the brush as it is now, by a new name, its picture its own preview; and its Overwrite
        // Brush Preset: the same name and picture, its preset file saved again; a brush with no file of its own in the presets folder
        // gets one there by its name, as the original keeps a new version among the user's own presets)
        const pkg = await import("../painting");
        const now = ap.presetNow(), over = a === "brushOverwrite";
        if (over && !ap.state().brushEdited) return { ok: true, what: "Not changed" };
        let name = over ? now.brush.name : typeof o["name"] === "string" ? o["name"].trim() : "";
        if (!name) {
          if (ctx.caller === "agent") return { ok: false, error: '"name" is the new preset\'s name.' };
          // (asked in the original's Save window, with its thumbnail: its OK runs this again with both)
          ap.openSavePreset(now.brush.name);
          return { ok: true, unseen: true };
        }
        const icon = !over && typeof o["icon"] === "string" ? o["icon"] : "";
        if (icon && (!icon.startsWith("data:image/png;base64,") || icon.length > 4_000_000)) return { ok: false, error: '"icon" is a PNG data URL (data:image/png;base64,…), at most about 3 MB.' };
        const where = await resourceFolders(true);
        const folder = where?.get("paintoppresets");
        if (!folder) return { ok: false, error: "Settings > Painting > Resource folder is empty: give it a folder name first." };
        // (the picture: kept when overwriting a brush that has one, else its preview)
        let png: Blob | null = icon ? new Blob([Uint8Array.from(atob(icon.slice(22)), (ch) => ch.charCodeAt(0))], { type: "image/png" }) : null;
        if (!png && over && now.brush.icon?.startsWith("data:image/png;base64,")) png = new Blob([Uint8Array.from(atob(now.brush.icon.slice(22)), (ch) => ch.charCodeAt(0))], { type: "image/png" });
        if (!png) {
          const pic = ap.brushPreview(now.brush, 200, 200);
          png = pic instanceof HTMLCanvasElement ? await new Promise<Blob | null>((res) => pic.toBlob(res, "image/png")) : await (pic as OffscreenCanvas).convertToBlob({ type: "image/png" });
        }
        if (!png) return { ok: false, error: "The preset's picture could not be made." };
        const params = new Map(now.settings.params);
        params.set("paintop", now.settings.engine);
        const bytes = pkg.pngWithText(new Uint8Array(await png.arrayBuffer()), [["version", "5.0"], ["preset", pkg.presetXml({ ...now.settings, name, params })]]);
        const own = over && now.brush.from ? ((await session.catalog?.list().catch(() => undefined))?.entries ?? []).find((e) => e.present && !e.deletedAt && e.name === now.brush.from && (e.folderIds ?? []).includes(folder)) : undefined;
        const file = own?.name ?? `${cleanName(name, "kept", "preset").replace(/\s+/g, "_")}.kpp`;
        const blob = new File([bytes as BlobPart], file, { type: "image/png" });
        if (own) await session.saveVersion(own.hash, blob);
        else {
          const { record } = await assets.importFileDetailed(blob, false);
          await session.organize((c) => c.updateMeta(record.hash, { addFolders: [folder] }), "Save brush preset");
        }
        await readResources(ap);
        if (over) {
          // (the brush read again from its file as now saved; its changes are its own now)
          if (own) await loadBrush(now.brush.id);
          ap.act("brushReload", { brush: now.brush.id }, allowPaint);
        }
        ap.act("brush", { id: `file:${file}` }, allowPaint);
        d.say(`Brush preset “${name}” saved in ${settings.get("painting.resources")}`);
        return { ok: true, what: name };
      }
      case "brushRename": {
        // (as the original's Rename the brush preset: its preset as read, saved again by the new name; its changes kept; a brush with
        // no file of its own in the presets folder gets one there, as the original keeps a new version among the user's own presets)
        const pkg = await import("../painting");
        const name = typeof o["name"] === "string" ? o["name"].trim() : "";
        if (!name) return { ok: false, error: '"name" is the preset\'s new name.' };
        const clean = ap.presetClean();
        if (name === clean.brush.name) return { ok: true, what: "Not changed" };
        const where = await resourceFolders(true);
        const folder = where?.get("paintoppresets");
        if (!folder) return { ok: false, error: "Settings > Painting > Resource folder is empty: give it a folder name first." };
        let png: Blob | null = null;
        if (clean.brush.icon?.startsWith("data:image/png;base64,")) png = new Blob([Uint8Array.from(atob(clean.brush.icon.slice(22)), (ch) => ch.charCodeAt(0))], { type: "image/png" });
        if (!png) {
          const pic = ap.brushPreview(clean.brush, 200, 200);
          png = pic instanceof HTMLCanvasElement ? await new Promise<Blob | null>((res) => pic.toBlob(res, "image/png")) : await (pic as OffscreenCanvas).convertToBlob({ type: "image/png" });
        }
        if (!png) return { ok: false, error: "The preset's picture could not be made." };
        const params = new Map(clean.settings.params);
        params.set("paintop", clean.settings.engine);
        const bytes = pkg.pngWithText(new Uint8Array(await png.arrayBuffer()), [["version", "5.0"], ["preset", pkg.presetXml({ ...clean.settings, name, params })]]);
        const own = clean.brush.from ? ((await session.catalog?.list().catch(() => undefined))?.entries ?? []).find((e) => e.present && !e.deletedAt && e.name === clean.brush.from && (e.folderIds ?? []).includes(folder)) : undefined;
        const file = own?.name ?? `${cleanName(name, "kept", "preset").replace(/\s+/g, "_")}.kpp`;
        const blob = new File([bytes as BlobPart], file, { type: "image/png" });
        if (own) await session.saveVersion(own.hash, blob);
        else {
          const { record } = await assets.importFileDetailed(blob, false);
          await session.organize((c) => c.updateMeta(record.hash, { addFolders: [folder] }), "Rename brush preset");
        }
        await readResources(ap);
        const to = own ? clean.brush.id : `file:${file}`;
        if (own) await loadBrush(to);
        ap.renamed(clean.brush.id, to, name);
        if (!own) ap.act("brush", { id: to }, allowPaint);
        d.say(`Brush preset renamed “${name}”`);
        return { ok: true, what: name };
      }
      case "brushesReload": {
        const words = reportWords(await readResources(ap));
        d.say(words);
        return { ok: true, what: words };
      }
      case "compositionsExport": {
        // Export Images: a PNG of each composition whose export tick is on, in the library, named after the painting and the composition
        const shots = ap.compositionPictures();
        if (!shots) return { ok: false, error: "Open a painting first." };
        const made: string[] = [];
        for (const s of shots) {
          const blob = await new Promise<Blob | null>((ok) => s.canvas.toBlob(ok, "image/png"));
          if (!blob) continue;
          const { record } = await assets.importFileDetailed(new File([blob], `${baseName(ap)}_${s.name}.png`, { type: "image/png" }), true);
          await hideAlike(ap, record.hash);
          await fileInLibrary(session, record.hash, settings.get("painting.folder"), ["composition"]);
          made.push(record.hash);
        }
        d.say(made.length ? `${made.length} ${made.length === 1 ? "picture" : "pictures"} saved to the library` : "No composition is ticked for export");
        return { ok: true, made, what: `${made.length} pictures` };
      }
      case "exportTimelapse": {
        // (the Export window asked first, by the painting; else made with the options given, kept for next time)
        if (o["ask"] === true) {
          const r = ap.act(a, o, allowPaint);
          return r.ok ? { ok: true, ...(r.what ? { what: r.what } : {}) } : { ok: false, error: r.error };
        }
        return exportFilm(ap, ap.filmOptions(o));
      }
      case "exportGif":
        return exportFilm(ap, { ...ap.filmOptions({}), format: "gif" });
      case "exportVideo":
        return exportFilm(ap, { ...ap.filmOptions({}), format: "video" });
      case "imageSplit": {
        if (o["ask"] === true || !ap.painting) {
          const r = ap.act(a, o, allowPaint);
          return r.ok ? { ok: true, ...(r.what ? { what: r.what } : {}) } : { ok: false, error: r.error };
        }
        // Image Split: each piece of what shows as a file of its own, in the library (numbered from 1); without Autosave each asks its name
        const pkg = await import("../painting");
        const p = ap.painting, n = (k: string): number => Math.max(0, Math.min(99, Math.trunc(Number(o[k]) || 0)));
        const type = pkg.SPLIT_TYPES.find(([t]) => t === o["type"])?.[0] ?? "ora", ext = type === "jpeg" ? ".jpg" : `.${type}`;
        const prefix = typeof o["prefix"] === "string" ? o["prefix"] : baseName(ap);
        const rects = pkg.splitRects(p.width, p.height, n("horizontal"), n("vertical"), o["sort"] === "horizontal", { ...(o["guidesH"] === true ? { h: p.guides.h } : {}), ...(o["guidesV"] === true ? { v: p.guides.v } : {}) });
        const made: string[] = [];
        for (const [i, r] of rects.entries()) {
          let file = `${prefix}_${i + 1}${ext}`;
          if (o["autosave"] !== true) {
            const asked = ctx.caller === "agent" ? file : await promptDialog({ title: "Save Image on Split", lines: [`Piece ${i + 1} of ${rects.length}, ${r.w} × ${r.h} px`], value: file, confirmLabel: "Save" });
            if (asked === null) break;
            file = /\.(jpe?g|ora|png)$/i.test(asked) ? asked : `${asked}${ext}`;
          }
          const kind = /\.jpe?g$/i.test(file) ? "jpeg" : /\.png$/i.test(file) ? "png" : "ora";
          let blob: Blob | null;
          if (kind === "ora") {
            const q = new pkg.Painting(r.w, r.h, (np) => {
              const l = np.addPaintNode("Layer 1");
              np.canvases.get(l.id)!.getContext("2d")!.drawImage(p.comp, -r.x, -r.y);
              np.touched(l.id, { x0: 0, y0: 0, x1: r.w, y1: r.h });
              np.active = l.id;
            });
            q.resolution = p.resolution;
            blob = await writeZip((await pkg.oraParts(q)).map((x) => ({ name: x.name, data: x.data })));
            blob = new Blob([blob], { type: pkg.ORA_MIME });
          } else {
            const c = document.createElement("canvas");
            (c.width = r.w), (c.height = r.h);
            const x = c.getContext("2d")!;
            // (JPEG keeps no clear pixels: over white)
            if (kind === "jpeg") (x.fillStyle = "#fff"), x.fillRect(0, 0, r.w, r.h);
            x.drawImage(p.comp, -r.x, -r.y);
            blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, `image/${kind}`, 0.8));
          }
          if (!blob) return { ok: false, error: `Piece ${i + 1} could not be made.` };
          const { record } = await assets.importFileDetailed(new File([blob], file, { type: blob.type }), true);
          await hideAlike(ap, record.hash);
          await fileInLibrary(session, record.hash, settings.get("painting.folder"), ["split"]);
          made.push(record.hash);
        }
        d.say(made.length ? `${made.length} pieces saved to the library` : "Nothing saved");
        return { ok: true, made, what: `${made.length} pieces` };
      }
      case "referenceAdd": {
        // (from the clipboard: read here, as Paste reads it, and handed over as a picture)
        if (o["from"] === "clipboard" && !(o["picture"] instanceof ImageBitmap)) {
          const pic = (await readClipboardPictures().catch(() => []))[0];
          const bmp = pic ? await createImageBitmap(pic.blob).catch(() => null) : null;
          if (bmp) o = { ...o, picture: bmp, ...(pic!.type === "image/png" ? { png: pic!.blob } : {}) };
        }
        const r = ap.act(a, o, allowPaint);
        return r.ok ? { ok: true, ...(r.what ? { what: r.what } : {}) } : { ok: false, error: r.error };
      }
      case "editPaste":
      case "editPasteInto":
      case "editPasteNew": {
        // (a picture copied in another program is pasted as one; the one written by the last cut or copy here is that cut or copy, with its layers)
        if (!(o["picture"] instanceof ImageBitmap)) {
          await copying;
          const got = await readClipboardPictures().catch(() => []);
          const pic = got[0];
          if (pic && !(pic.type === "image/png" && pic.blob.size === lastCopySize)) {
            const bmp = await createImageBitmap(pic.blob).catch(() => null);
            if (bmp) o = { ...o, picture: bmp };
          }
        }
        // (a picture from the system clipboard is told apart by its size only, since a system may write it again in other bytes:
        // one the size of a hidden painting's copy counts as it, hidden rather than shown)
        const pic = o["picture"] as ImageBitmap | undefined, key = ap.clipKey();
        const hidden = a === "editPasteNew" && (pic ? sizeOf(pic) === hiddenPicture : !!key && hiddenClips.has(key));
        const r = ap.act(a, o, allowPaint);
        if (r.ok && hidden && ap.painting) fromHidden.add(ap.painting);
        return r.ok ? { ok: true, ...(r.what ? { what: r.what } : {}) } : { ok: false, error: r.error };
      }
      default: {
        let r = ap.act(a, o, allowPaint);
        if (r.ok && r.wait) r = await r.wait;
        // (a cut or copy also goes on the system clipboard, as a picture, for other programs)
        if (r.ok && (a === "editCut" || a === "editCopy" || a === "editCopyMerged" || a === "layerClipCut" || a === "layerClipCopy")) copying = copyToSystem(ap).catch(() => undefined);
        return r.ok ? { ok: true, ...(r.what ? { what: r.what } : {}), ...(r.id ? { made: [r.id] } : {}) } : { ok: false, error: r.error };
      }
    }
  }
  /** The quick colour pick's keys as Settings › Painting sets them (Pick colour, Pick from layer), for its command's hint. */
  const pickKeys = (): { keys?: string } => {
    const name = (k: unknown): string | undefined => (k === "none" ? undefined : PICK_KEYS.find(([v]) => v === k)?.[1]);
    const merged = name(settings.get("painting.pickMerged")), layer = name(settings.get("painting.pickLayer"));
    const keys = [merged && merged !== layer && `${merged}+click`, layer && `${layer}+click: the current layer`].filter(Boolean).join("; ");
    return keys ? { keys } : {};
  };
  commands.setProvider("painting", (): Command[] => {
    if (!on()) return [];
    return [...ACTION_IDS.map((a): Command => {
      const s = PAINTING_ACTIONS[a];
      const risk = s.kind === "paint" ? (TEST_SETUP() ? "edit" : "refused") : a === "recordClear" || a === "layerDelete" || a === "checkpointDelete" || a === "brushRemove" || a === "referenceRemove" || a === "paletteDelete" || a === "brushTagDelete" || a === "sessionDelete" || a === "resourceActive" || a === "pieDelete" || a === "keyDelete" ? "confirm" : RISK[s.kind];
      return {
        id: `painting.${a}`, title: s.title, group: "Painting", kind: "painting", hint: s.hint, icon: (ICONS as Record<string, string>)[s.icon] ?? ICONS.painting, risk,
        ...(a === "pickColour" ? pickKeys() : "keys" in s && s.keys ? { keys: s.keys } : {}),
        ...(optionsOf(a).length ? { options: optionsOf(a) } : {}),
        // (outside the Painting view they are found only with @painting: the canvas's own Undo, Fill or Ungroup come first)
        ...(d.inView() ? {} : { quiet: true }),
        // (a stroke's points are many: no macro records them; the view's own runs are the person's)
        ...(a === "stroke" ? { record: false, unlisted: true } : {}),
        ...(a === "layerPick" || a === "layerSet" || a === "checkpointBack" || a === "checkpointDelete" || a === "pickColour" ? { unlisted: true } : {}),
        why: () => null,
        // (a command used from the interface is told to the painting: its Task Sets panel keeps it while Record is on)
        exec: async (o, ctx) => {
          const r = await exec(a, { ...o }, ctx);
          if (r.ok && ctx.caller === "ui") app?.taskSeen(a, o);
          return r;
        },
      };
    }), ...paletteEntries()];
  });
  /**
   * Every action in the palette, as the original's action search: each menu row of the bar (by its name), each value of a command that
   * needs one choice (each tool, brush, blending mode: "Painting tool: Fill"), and a command that needs one typed value asks for it.
   * They are the palette's ways to the painting's commands (`paletteOf`), not commands of their own: an outside caller runs those.
   */
  function paletteEntries(): Command[] {
    if (!app) return [];
    const quiet = d.inView() ? {} : { quiet: true };
    const out: Command[] = [];
    const words = (v: string): string => v.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
    // (through the command itself: its risk, its question before deleting and its checks are the same from the palette)
    const runs = (a: PaintingAction, o: Record<string, unknown>) => (_: unknown, ctx: RunContext): Promise<Result> => commands.execute(`painting.${a}`, { ...o }, { caller: ctx.caller });
    const UNLISTED: ReadonlySet<string> = new Set(["stroke", "layerPick", "layerSet", "checkpointBack", "checkpointDelete", "pickColour"]);
    for (const row of app.paletteRows()) {
      const [a, o = {}] = row.does, same = Object.keys(o).length === 0;
      out.push({
        id: `painting.menu:${(row.path + " " + row.title).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, title: row.title, group: "Painting", kind: "painting", hint: row.hint,
        icon: (ICONS as Record<string, string>)[row.icon] ?? ICONS.painting, risk: "edit", paletteOnly: true, paletteOf: `painting.${a}`,
        // (a row that runs its command as it is joins that command's entry; one with its own options is listed beside it)
        ...(same ? {} : { paletteShows: true }), words: row.path, ...quiet,
        why: () => row.off ?? null, exec: runs(a, o),
      });
    }
    for (const a of ACTION_IDS) {
      const s = PAINTING_ACTIONS[a], need = optionsOf(a).filter((o) => o.required);
      if (need.length !== 1 || s.kind === "paint" || UNLISTED.has(a)) continue;
      const opt = need[0]!, list = app.choicesOf(a, opt.name) ?? (opt.type === "choice" && opt.choices ? opt.choices.map((v) => ({ value: v, label: words(v) })) : null);
      const base = { group: "Painting", kind: "painting" as const, hint: s.hint, icon: (ICONS as Record<string, string>)[s.icon] ?? ICONS.painting, risk: "edit" as const, paletteOnly: true, paletteOf: `painting.${a}`, paletteShows: true, ...quiet };
      if (list) {
        for (const c of list) out.push({ ...base, id: `painting.${a}:${c.value}`, title: `${s.title}: ${c.label}`, words: c.value, why: () => null, exec: runs(a, { [opt.name]: c.value }) });
      } else if (opt.type === "number" || opt.type === "text") {
        // (a point on the painting is given by the pointer, not typed: those are left to the tools)
        out.push({ ...base, id: `painting.${a}:ask`, title: s.title, why: () => null, takes: { prompt: `${s.title}: ${opt.doc ?? opt.name}.`, option: opt.name, run: (v) => void commands.press(`painting.${a}`, { [opt.name]: opt.type === "number" ? Number(v) : v }, "palette") } });
      }
    }
    return out;
  }
  commands.setProvider("painting-view", (): Command[] => (!on() ? [] : [
    { id: "go.painting", group: "Navigate", kind: "navigate", title: "Painting view", hint: "Paint with pixels, brushes and layers", icon: ICONS.painting, risk: "edit", why: () => null, exec: () => (d.enterView(), { ok: true }) },
    {
      id: "painting.cancelOpen", group: "Painting", kind: "painting", title: "Cancel opening", hint: "Stop opening the painting; nothing changes", icon: ICONS.x, risk: "edit", quiet: true,
      why: () => (openingNow ? null : "No painting is opening"),
      exec: () => {
        const o = openingNow;
        if (!o) return { ok: false, error: "No painting is opening." };
        o.stop = true;
        o.progress?.done("Opening cancelled");
        return { ok: true };
      },
    },
    {
      id: "painting.showPanel", group: "Painting", kind: "painting", title: "Painting panel", hint: "Show or hide a panel of the Painting view", icon: ICONS.panelRight, risk: "edit", why: () => null, ...(d.inView() ? {} : { quiet: true }),
      options: [{ name: "panel", type: "choice", doc: PANEL_IDS.join(", "), choices: [...PANEL_IDS], required: true }, { name: "on", type: "boolean", doc: "shown (default: the other)" }],
      exec: async (o) => {
        await ensure();
        const id = o["panel"] as PanelId;
        if (!dock || !PANEL_IDS.includes(id)) return { ok: false, error: `"panel" is one of ${PANEL_IDS.join(", ")}.` };
        putBack(id); // (one floating at the pointer goes back first)
        const on = typeof o["on"] === "boolean" ? o["on"] : !dock.isShown(id);
        // (as the original: a panel locked by its own lock cannot be closed; its row in the Panels menu is off)
        if (!on && dock.isFixed(id)) return { ok: false, error: `${titleOf(id)} is locked in place (the lock on its title bar).` };
        dock.show(id, on);
        setSetting("painting.dock", dock.json);
        return { ok: true, what: on ? "shown" : "hidden" };
      },
    },
    {
      id: "painting.dockPanel", group: "Painting", kind: "painting", title: "Dock panel", hint: "Docked at a side, below, or floating", icon: ICONS.panelRight, risk: "edit", why: () => null, ...(d.inView() ? {} : { quiet: true }),
      options: [{ name: "panel", type: "choice", doc: PANEL_IDS.join(", "), choices: [...PANEL_IDS], required: true }, { name: "area", type: "choice", doc: "left, right, top or bottom", choices: ["left", "right", "top", "bottom"] }, { name: "group", type: "number", doc: "a group of that area to join as a tab (0 the first; default: a new group)", min: 0 }, { name: "float", type: "boolean", doc: "in a window of its own; false: docked again where it floated from" }, { name: "lock", type: "boolean", doc: "locked in place by its own lock (it does not move, float or close)" }],
      exec: async (o) => {
        await ensure();
        const id = o["panel"] as PanelId;
        if (!dock || !PANEL_IDS.includes(id)) return { ok: false, error: `"panel" is one of ${PANEL_IDS.join(", ")}.` };
        if (typeof o["lock"] === "boolean") {
          dock.fix(id, o["lock"]);
          setSetting("painting.dock", dock.json);
          return { ok: true, what: o["lock"] ? `${titleOf(id)} locked in place` : `${titleOf(id)} unlocked` };
        }
        if (dock.isFixed(id)) return { ok: false, error: `${titleOf(id)} is locked in place (the lock on its title bar).` };
        putBack(id);
        const area = o["area"] as "left" | "right" | "top" | "bottom" | undefined;
        dock.move(id, { ...(area ? { area } : {}), ...(typeof o["group"] === "number" ? { group: o["group"] } : {}), ...(typeof o["float"] === "boolean" ? { float: o["float"] } : {}) });
        setSetting("painting.dock", dock.json);
        return { ok: true, what: dock.where(id) };
      },
    },
    {
      id: "painting.workspace", group: "Painting", kind: "painting", title: "Painting workspace", hint: "Layouts of the panels; docks locked", icon: ICONS.panelRight, risk: "edit", why: () => null, ...(d.inView() ? {} : { quiet: true }),
      options: [{ name: "load", type: "text", doc: "a saved layout's name, or Default" }, { name: "save", type: "text", doc: "the name to save the layout as it is now" }, { name: "delete", type: "text", doc: "a saved layout's name (its file kept, out of the lists)" }, { name: "undelete", type: "text", doc: "a workspace file deleted from the lists" }, { name: "titles", type: "boolean", doc: "each panel's title bar shown" }],
      exec: async (o) => {
        await ensure();
        if (!dock) return { ok: false, error: "The Painting view is not ready." };
        const all = workspaces(), keepAll = (m: Record<string, string>): void => setSetting("painting.workspaces", JSON.stringify(m));
        const off = workspacesOff(), keepOff = (l: string[]): void => setSetting("painting.workspacesOff", JSON.stringify(l));
        if (typeof o["save"] === "string" && o["save"].trim()) {
          const n = o["save"].trim().slice(0, 60);
          if (n === "Default") return { ok: false, error: "Default is the layout the view starts with; save it by another name." };
          keepAll({ ...all, [n]: dock.json });
          if (off.includes(n)) keepOff(off.filter((x) => x !== n));
          // (also a file of the resource folder, when there is one: a resource to share or keep, in our own format)
          // shortcut: the file's name is the workspace's cleaned name; a name with symbols a file name can't hold lists twice
          const file = `${cleanName(n, "kept", "workspace")}${WS_EXT}`;
          const body = JSON.stringify({ format: "canvast-painting-workspace", v: 1, name: n, layout: dock.json });
          const no = await saveResource("workspaces", new File([body], file, { type: "application/json" }), "Save workspace");
          return { ok: true, what: no ? `Saved “${n}”` : `Saved “${n}” and its file` };
        }
        if (typeof o["delete"] === "string") {
          const n = o["delete"], hasFile = (await workspaceFiles()).some((f) => f.name === n);
          if (!(n in all) && !hasFile) return { ok: false, error: `There is no workspace “${n}”.` };
          delete all[n];
          keepAll(all);
          // (its file is kept, out of the lists, as the original's Delete Resources)
          if (hasFile && !off.includes(n)) keepOff([...off, n]);
          return { ok: true, what: "Deleted" };
        }
        if (typeof o["undelete"] === "string") {
          if (!off.includes(o["undelete"])) return { ok: false, error: `“${o["undelete"]}” is not deleted.` };
          keepOff(off.filter((x) => x !== o["undelete"]));
          return { ok: true, what: "Undeleted" };
        }
        if (typeof o["load"] === "string") {
          putBack();
          const n = o["load"], f = n in all || off.includes(n) ? undefined : (await workspaceFiles()).find((x) => x.name === n);
          const layout = all[n] ?? (f ? await workspaceLayout(f.hash) : null);
          if (n === "Default") dock.reset();
          else if (!layout || !dock.setLayout(layout)) return { ok: false, error: `There is no workspace “${n}”.` };
          setSetting("painting.dock", dock.json);
          return { ok: true, what: `Workspace “${o["load"]}”` };
        }
        if (typeof o["titles"] === "boolean") {
          dock.showTitles(o["titles"]);
          setSetting("painting.dock", dock.json);
          return { ok: true, what: o["titles"] ? "Title bars shown" : "Title bars hidden" };
        }
        return { ok: false, error: 'Give "load", "save", "delete" or "titles".' };
      },
    },
  ]));

  /** Leaving or closing with changes: an autosave copy of them (with autosave on), never the file itself. */
  async function saveIfChanged(): Promise<void> {
    if (settings.get("painting.autosave") > 0) await autosave().catch(() => undefined);
  }

  return {
    enabled: on,
    show() {
      void ensure().then((a) => {
        if (!d.inView()) return;
        section!.hidden = false;
        a.visible(true);
      });
    },
    hide() {
      putBack();
      if (section) section.hidden = true;
      app?.visible(false); // (still open: switching views writes nothing)
    },
    state: () => (app ? { ...app.state(), hash: app.tag, panels: Object.fromEntries(PANEL_IDS.map((id) => [id, !!dock?.isShown(id)])), dock: Object.fromEntries(PANEL_IDS.map((id) => [id, dock?.where(id) ?? ""])), dockOrder: dock?.order() ?? [], fixed: PANEL_IDS.filter((id) => dock?.isFixed(id)), titles: dock?.titles ?? true } : null),
    saveIfChanged,
    pixel: (x, y, layer) => app?.pixel(x, y, layer) ?? null,
    strokePieces: (points, brush, size, helpers) => app?.strokePieces(points, brush, size, helpers) ?? null,
    previewLook: (points, brush, size, before) => app?.previewLook(points, brush, size, before) ?? null,
    shownPixel: (x, y) => app?.shownPixel(x, y) ?? null,
    staleness: () => app?.staleness() ?? null,
    selected: () => app?.selected() ?? 0,
    filePart: async (hash, name) => {
      const rec = await assets.record(hash).catch(() => undefined);
      return rec ? ((await zipEntry(rec.blob, [name]))?.text() ?? null) : null;
    },
  };
}
