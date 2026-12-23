/**
 * Everything the painting tool does, as a list: each button, key, pie slice and stroke sends one of these to its host, which runs it as
 * a command named `painting.<id>` (so the command list, macros, keys and outside callers reach the same thing). The list is data only:
 * what each is called, what it takes, and what it may touch.
 *
 * `kind`: `paint` changes pixels by hand (strokes, fill, clear): outside callers are refused it except in a test setup; `edit` changes the
 * painting (one undo step); `file` saves or places; `view` only changes what is shown; `read` tells.
 */
export type ActionKind = "paint" | "edit" | "file" | "view" | "read";

export interface ActionOption {
  name: string;
  type: "text" | "number" | "boolean" | "colour" | "choice" | "json";
  doc: string;
  required?: boolean;
  choices?: readonly string[];
  min?: number;
  max?: number;
}

export interface ActionSpec {
  title: string;
  hint: string;
  kind: ActionKind;
  /** The icon's name, from the host's set. */
  icon: string;
  keys?: string;
  options?: readonly ActionOption[];
  words?: string;
}

/** A Select menu operation's size, px, and whether its window is shown first. */
const RADIUS = (doc: string): ActionOption => ({ name: "radius", type: "number", doc: `${doc}, px: 1 to 100000 (default: 1)`, min: 1, max: 100000 });
const ASK: ActionOption = { name: "ask", type: "boolean", doc: "its window first" };
/** What the Image menu's turn, shear, mirror, offset and scale change: the image, the picked layers (the Layer menu's Transform) or every layer (Transform All Layers, the painting's size kept). */
const TARGET: ActionOption = { name: "target", type: "choice", doc: "image (default), layers (the picked ones, round what they hold) or all (every layer, the painting's size kept)", choices: ["image", "layers", "all"] };
const MODE: ActionOption = { name: "mode", type: "choice", doc: "replace (Ctrl), add (Shift), subtract (Alt), intersect (Shift+Alt) or xor: symmetric difference (Ctrl+Alt)", choices: ["replace", "add", "subtract", "intersect", "xor"] };
const LAYER: ActionOption = { name: "layer", type: "text", doc: "the layer's id (default: the active layer)" };

export const PAINTING_ACTIONS = {
  // the painting
  new: { title: "New painting", hint: "A blank painting, ready to paint", kind: "file", icon: "squarePlus", options: [{ name: "width", type: "number", doc: "px (default: as Settings say)", min: 16, max: 8192 }, { name: "height", type: "number", doc: "px", min: 16, max: 8192 }] },
  open: { title: "Open painting", hint: "A painting from the Library", kind: "file", icon: "folderOpen", options: [{ name: "hash", type: "text", doc: "the Library item (default: choose one)" }] },
  docPick: { title: "Show painting", hint: "One of the paintings open, by its tab", kind: "view", icon: "panelTop", options: [{ name: "index", type: "number", doc: "0 for the first tab, left to right", min: 0, required: true }] },
  quit: { title: "Quit painting", hint: "Close every painting, back to the canvas", kind: "file", icon: "quit", keys: "Ctrl+Q", options: [] },
  docCloseAll: { title: "Close all", hint: "Every painting open (changes asked about)", kind: "file", icon: "x", keys: "Ctrl+Shift+W", options: [{ name: "discard", type: "boolean", doc: "closed without changes not saved" }] },
  docCopy: { title: "Create copy", hint: "A copy of the painting, in a new tab", kind: "file", icon: "copyPlus" },
  docNewView: { title: "New View", hint: "Another tab of this painting", kind: "view", icon: "newView" },
  docClose: { title: "Close painting", hint: "Its tab (changes not saved are asked about)", kind: "file", icon: "x", options: [{ name: "index", type: "number", doc: "0 for the first tab (default: the one shown)", min: 0 }, { name: "discard", type: "boolean", doc: "close it without saving its changes" }] },
  save: { title: "Save painting", hint: "Into the Library, as OpenRaster", kind: "file", icon: "save", keys: "Ctrl+S" },
  saveAs: { title: "Save as", hint: "As a new file, by a new name", kind: "file", icon: "save", keys: "Ctrl+Shift+S", options: [{ name: "name", type: "text", doc: "the new file's name (.ora added)" }] },
  saveVersion: { title: "Save incremental version", hint: "As the next numbered file: name_001", kind: "file", icon: "save" },
  saveBackup: { title: "Save incremental backup", hint: "Saved; the old file kept as name~000", kind: "file", icon: "save", keys: "F4" },
  place: { title: "Place on canvas", hint: "Saved, then on the open canvas", kind: "file", icon: "imagePlus" },
  photocraft: { title: "Open in PhotoCraft", hint: "Saved, then in the photo editor", kind: "file", icon: "photoCraft" },
  info: { title: "Painting info", hint: "Its size, layers and memory", kind: "read", icon: "info" },
  pattern: { title: "Choose pattern", hint: "The current pattern, for pattern fills", kind: "view", icon: "grid3x3", options: [{ name: "name", type: "text", doc: "the pattern's file name (grain: the app's own)", required: true }] },
  patternsImport: { title: "Import patterns", hint: "Pattern files into resources", kind: "file", icon: "arrowDownToLine", words: "pat pattern texture resources load" },
  brushesImport: { title: "Import brushes", hint: "Brush files and bundles into resources", kind: "file", icon: "arrowDownToLine", words: "kpp bundle presets resources load" },
  palettesImport: { title: "Import palettes", hint: "Palette files into resources", kind: "file", icon: "arrowDownToLine", words: "kpl gpl palette colours swatches resources load" },
  paletteLoad: { title: "Load palette", hint: "The palette the Palette panel shows", kind: "view", icon: "palette", words: "palette swatches colours choose", options: [{ name: "name", type: "text", doc: "the palette's name (default: choose one)" }] },
  paletteNew: { title: "New palette", hint: "An empty palette in the resource folder", kind: "file", icon: "squarePlus", options: [{ name: "name", type: "text", doc: "its name (default: asked)" }, { name: "type", type: "choice", doc: "kpl or gpl (a GIMP palette)", choices: ["kpl", "gpl"] }] },
  paletteDelete: { title: "Remove palette", hint: "Out of the lists (its file is kept)", kind: "edit", icon: "x", options: [{ name: "name", type: "text", doc: "the palette's name (default: the one shown)" }] },
  paletteExport: { title: "Export palette", hint: "Its file, downloaded", kind: "file", icon: "download", options: [{ name: "name", type: "text", doc: "the palette's name (default: the one shown)" }] },
  paletteSwatch: { title: "Pick swatch", hint: "Its colour as the foreground; empty: filled", kind: "edit", icon: "droplets", options: [{ name: "group", type: "text", doc: "the group's name (\"\": the palette's own)" }, { name: "column", type: "number", doc: "its column, from 0 (-1 with row -1: the group itself)", min: -1, max: 4095 }, { name: "row", type: "number", doc: "its row, from 0", min: -1, max: 100000 }, { name: "pick", type: "boolean", doc: "false: only picked, no colour taken or put" }] },
  paletteAdd: { title: "Add swatch", hint: "The foreground colour, as a new swatch", kind: "edit", icon: "plus", options: [{ name: "group", type: "text", doc: "the group it goes in (default: asked)" }, { name: "colour", type: "colour", doc: "#rrggbb (default: the foreground)" }, { name: "name", type: "text", doc: "its name" }, { name: "id", type: "text", doc: "its id" }, { name: "spot", type: "boolean", doc: "a spot colour" }] },
  paletteRemove: { title: "Remove swatch", hint: "The swatch or group picked", kind: "edit", icon: "x", options: [{ name: "group", type: "text", doc: "the group's name (\"\": the palette's own)" }, { name: "column", type: "number", doc: "its column, from 0 (-1 with row -1: the group itself)", min: -1, max: 4095 }, { name: "row", type: "number", doc: "its row, from 0", min: -1, max: 100000 }, { name: "keep", type: "boolean", doc: "a group's colours kept in the palette's own (default: asked)" }] },
  paletteModify: { title: "Edit swatch", hint: "A swatch's name and colour, or a group's", kind: "edit", icon: "pencil", options: [{ name: "group", type: "text", doc: "the group's name (\"\": the palette's own)" }, { name: "column", type: "number", doc: "its column, from 0 (-1 with row -1: the group itself)", min: -1, max: 4095 }, { name: "row", type: "number", doc: "its row, from 0", min: -1, max: 100000 }, { name: "colour", type: "colour", doc: "#rrggbb" }, { name: "name", type: "text", doc: "its name (a group's new name)" }, { name: "id", type: "text", doc: "its id" }, { name: "spot", type: "boolean", doc: "a spot colour" }] },
  paletteUndo: { title: "Undo palette", hint: "The palette's last change taken back", kind: "edit", icon: "undo" },
  paletteRedo: { title: "Redo palette", hint: "The palette's change taken back made again", kind: "edit", icon: "redo" },
  paletteLock: { title: "Lock palette", hint: "Lock the current palette", kind: "view", icon: "lock", options: [{ name: "on", type: "boolean", doc: "locked or not (default: the other)" }] },
  paletteSave: { title: "Save palette", hint: "Its changes into its file", kind: "file", icon: "save" },
  paletteEdit: { title: "Edit palette", hint: "Its name, columns and groups", kind: "edit", icon: "slidersHorizontal", options: [{ name: "name", type: "text", doc: "its new name" }, { name: "columns", type: "number", doc: "columns of swatches, 1 to 4096", min: 1, max: 4096 }, { name: "group", type: "text", doc: "a new group's name" }, { name: "rows", type: "number", doc: "the new group's rows", min: 0, max: 100000 }, { name: "doc", type: "json", doc: 'the whole palette as the Palette Editor leaves it: {"name","columns","comment","groups":[{"name","rows","cells":{"col,row":{"hex","name","id","spot"}}}]}' }] },
  brushesReload: { title: "Reload resources", hint: "Read the resource folder again", kind: "file", icon: "refresh", words: "brushes patterns bundles resource folder" },
  brushEditor: { title: "Edit brush settings", hint: "The brush's options, as its file keeps them", kind: "view", icon: "slidersHorizontal", keys: "F5", options: [{ name: "open", type: "boolean", doc: "open (true) or close (false); default: the other" }] },
  brushSettings: {
    title: "Brush settings", hint: "Its settings, as brush files keep them", kind: "edit", icon: "slidersHorizontal",
    options: [{ name: "set", type: "json", doc: 'the settings to change, by their keys in brush files: {"PressureSize":"true","SizeValue":"0.8"}', required: true }, { name: "brush", type: "text", doc: "the brush's id (default: the brush in use)" }],
  },
  brushHud: { title: "Brush HUD properties", hint: "What the On-Canvas Brush Editor shows", kind: "view", icon: "slidersHorizontal", options: [{ name: "engine", type: "text", doc: "the brush engine (default: the brush's)" }, { name: "props", type: "json", doc: "the property ids to show, in order: [\"size\",\"opacity\"]", required: true }] },
  brushSwitches: { title: "Brush editor switches", hint: "Eraser size and opacity; keeping tweaks", kind: "edit", icon: "slidersHorizontal", options: [{ name: "eraserSize", type: "boolean", doc: "the eraser keeps a size of its own" }, { name: "eraserOpacity", type: "boolean", doc: "the eraser keeps an opacity of its own" }, { name: "tweaks", type: "boolean", doc: "a brush's changes are kept while another is used" }] },
  brushEditorPanels: { title: "Brush editor panels", hint: "Presets and scratchpad; the engine filter", kind: "view", icon: "panelRight", options: [{ name: "presets", type: "boolean", doc: "the presets shown (true) or hidden (false)" }, { name: "scratchpad", type: "boolean", doc: "the scratchpad shown (true) or hidden (false)" }, { name: "engine", type: "choice", doc: "the presets of one engine, or all", choices: ["all", "paintbrush", "colorsmudge", "filter", "sketchbrush", "spraybrush", "curvebrush", "gridbrush", "particlebrush", "hatchingbrush", "deformbrush", "roundmarker", "experimentbrush", "duplicate", "tangentnormal", "hairybrush", "mypaintbrush"] }] },
  brushNew: { title: "New engine preset", hint: "An engine's own preset, to change and save", kind: "edit", icon: "plus", options: [{ name: "engine", type: "choice", doc: "the engine", choices: ["paintbrush", "colorsmudge", "filter", "sketchbrush", "spraybrush", "curvebrush", "gridbrush", "particlebrush", "hatchingbrush", "deformbrush", "roundmarker", "experimentbrush", "duplicate", "tangentnormal", "hairybrush", "mypaintbrush"], required: true }] },
  brushRemove: { title: "Delete brush preset", hint: "Out of the lists (its file is kept)", kind: "edit", icon: "trash", options: [{ name: "brush", type: "text", doc: "the brush's id (default: the brush in use)" }] },
  scratchpadFill: { title: "Fill scratchpad", hint: "Its icon, the image, gradient or a colour", kind: "edit", icon: "paintBucket", options: [{ name: "with", type: "choice", doc: "what fills it", choices: ["icon", "image", "gradient", "background", "white"], required: true }] },
  brushRename: { title: "Rename brush preset", hint: "The brush's preset, by a new name", kind: "file", icon: "pencil", options: [{ name: "name", type: "text", doc: "the preset's new name", required: true }] },
  brushOverwrite: { title: "Overwrite brush preset", hint: "Its preset file saved again, as it is now", kind: "file", icon: "save" },
  brushSave: { title: "Save new preset", hint: "The brush as it is now, by a new name", kind: "file", icon: "save", options: [{ name: "name", type: "text", doc: "its name (default: asked, with its thumbnail, in the Save window)" }, { name: "icon", type: "text", doc: "its thumbnail, a PNG data URL (default: its preview)" }] },
  brushReload: { title: "Reload brush preset", hint: "Its settings as they were read", kind: "edit", icon: "refresh", options: [{ name: "brush", type: "text", doc: "the brush's id (default: the brush in use)" }] },
  brushView: { title: "Brush view", hint: "Brushes as pictures, or with names", kind: "view", icon: "layoutGrid", options: [{ name: "view", type: "choice", doc: "thumbnails or details", choices: ["thumbnails", "details"], required: true }] },
  brushTag: { title: "Brush tag", hint: "The brushes of one tag", kind: "view", icon: "tag", options: [{ name: "tag", type: "text", doc: "a tag's name (empty: all brushes)" }] },
  // strokes
  stroke: {
    title: "Paint stroke", hint: "A brush stroke along points", kind: "paint", icon: "penBrush",
    options: [
      { name: "points", type: "json", doc: "[[x, y, pressure], …] in the painting's px, pressure 0 to 1", required: true },
      { name: "brush", type: "text", doc: "a brush's id (default: the current one)" },
      { name: "size", type: "number", doc: "px (at most Settings › Painting's Maximum brush size)", min: 1, max: 10000 },
      { name: "opacity", type: "number", doc: "0 to 1", min: 0, max: 1 },
      { name: "colour", type: "colour", doc: "#rrggbb" },
      { name: "erase", type: "boolean", doc: "erase with the brush's tip" },
      { name: "token", type: "text", doc: "(the view's own stroke)" },
      { name: "dynamic", type: "boolean", doc: "painted with the Dynamic Brush tool (its undo step's name)" },
      { name: "hands", type: "json", doc: "the Multibrush tool's copies: [[a, b, c, d, e, f], …], each point painted through each" },
    ],
  },
  floodFill: {
    title: "Fill tool", hint: "Fill where you click, as Tool Options say", kind: "paint", icon: "paintBucket",
    options: [{ name: "x", type: "number", doc: "px from the left", required: true }, { name: "y", type: "number", doc: "px from the top", required: true }, { name: "mode", type: "choice", doc: "this once: selection, contiguous or similar (Shift and Alt change it)", choices: ["selection", "contiguous", "similar"] }, { name: "drag", type: "boolean", doc: "a later point of the same drag: one undo step with it" }],
  },
  fillOptions: {
    title: "Fill tool options", hint: "What, with what, how far", kind: "view", icon: "slidersHorizontal",
    options: [{ name: "mode", type: "choice", doc: "selection, contiguous or similar", choices: ["selection", "contiguous", "similar"] }, { name: "source", type: "choice", doc: "fg or bg colour, or the current pattern", choices: ["fg", "bg", "pattern"] }, { name: "patternScale", type: "number", doc: "the pattern's scale, % (0 to 10000)", min: 0, max: 10000 }, { name: "patternRotate", type: "number", doc: "the pattern's turn, degrees clockwise (-180 to 180)", min: -180, max: 180 }, { name: "customBlend", type: "boolean", doc: "its own opacity and blending (not the brush's)" }, { name: "opacity", type: "number", doc: "0 to 100", min: 0, max: 100 }, { name: "blend", type: "text", doc: "normal, multiply…" }, { name: "reference", type: "choice", doc: "current, all or labeled", choices: ["current", "all", "labeled"] }, { name: "labels", type: "json", doc: "colour labels 1 to 8" }, { name: "useActive", type: "boolean", doc: "labeled: the active layer too" }, { name: "region", type: "choice", doc: "flood or boundary", choices: ["flood", "boundary"] }, { name: "boundary", type: "colour", doc: "the boundary colour" }, { name: "threshold", type: "number", doc: "1 to 100", min: 1, max: 100 }, { name: "spread", type: "number", doc: "0 to 100", min: 0, max: 100 }, { name: "closeGap", type: "number", doc: "0 to 32 px", min: 0, max: 32 }, { name: "selectionBoundary", type: "boolean", doc: "the selection as a boundary" }, { name: "antiAlias", type: "boolean", doc: "smooth edges" }, { name: "grow", type: "number", doc: "-400 to 400 px", min: -400, max: 400 }, { name: "stopAtDarkest", type: "boolean", doc: "grow only to the darkest pixels" }, { name: "feather", type: "number", doc: "0 to 400 px", min: 0, max: 400 }, { name: "drag", type: "choice", doc: "off, any or similar", choices: ["off", "any", "similar"] }],
  },
  colorizeMask: { title: "Colorize mask", hint: "The layer's colorize mask, made if needed", kind: "edit", icon: "colorize" },
  colorizeUpdate: { title: "Update", hint: "The colours flow again from the key strokes", kind: "paint", icon: "refresh", keys: "Enter" },
  colorizeOptions: {
    title: "Colorize mask options", hint: "Key strokes, output, edges, gaps, clean up", kind: "view", icon: "slidersHorizontal",
    options: [{ name: "edit", type: "boolean", doc: "Edit key strokes" }, { name: "showColoring", type: "boolean", doc: "Show output" }, { name: "limit", type: "boolean", doc: "Limit to layer bounds" }, { name: "edgeDetection", type: "boolean", doc: "edge detection on" }, { name: "edgeSize", type: "number", doc: "0 to 100 px: the thinnest lines' width", min: 0, max: 100 }, { name: "gapClose", type: "number", doc: "0 to 1000 px: gaps it closes", min: 0, max: 1000 }, { name: "cleanUp", type: "number", doc: "0 to 100 %", min: 0, max: 100 }],
  },
  colorizeKeyStroke: {
    title: "Key stroke", hint: "Make a key stroke transparent, or remove it", kind: "edit", icon: "colorize",
    options: [{ name: "colour", type: "colour", doc: "its colour (default: the foreground colour)" }, { name: "transparent", type: "boolean", doc: "the transparent one (or not)" }, { name: "remove", type: "boolean", doc: "take it away, with its pixels" }],
  },
  smartPatch: {
    title: "Smart patch", hint: "Fill what the brush covers from around it", kind: "paint", icon: "smartPatch",
    options: [{ name: "points", type: "json", doc: "where the brush went: [[x, y], …], a disc at each", required: true }, { name: "size", type: "number", doc: "the discs' size, px (default: the brush's)", min: 1, max: 1000 }],
  },
  smartPatchOptions: {
    title: "Smart patch options", hint: "How far round it looks, its patch size", kind: "view", icon: "slidersHorizontal",
    options: [{ name: "accuracy", type: "number", doc: "0 to 99: low is fast, high is slow", min: 0, max: 99 }, { name: "patchRadius", type: "number", doc: "2 to 8 px", min: 2, max: 8 }],
  },
  encloseFill: {
    title: "Enclose and fill", hint: "Fill the regions inside a drawn area", kind: "paint", icon: "encloseFill",
    options: [{ name: "shape", type: "json", doc: '{"kind": "rect"|"ellipse", "x", "y", "w", "h", "angle"} or {"kind": "lasso", "points": [[x, y], …]} or {"kind": "bezier", "nodes": […]}' }, { name: "brush", type: "json", doc: "the brush area's points [[x, y, pressure], …], at the brush's size" }],
  },
  encloseOptions: {
    title: "Enclose fill options", hint: "Its area, regions and fill", kind: "view", icon: "slidersHorizontal",
    options: [{ name: "method", type: "choice", doc: "rect, ellipse, path, lasso or brush", choices: ["rect", "ellipse", "path", "lasso", "brush"] }, { name: "target", type: "choice", doc: "which regions inside it", choices: ["all", "colour", "transparent", "colourOrTransparent", "allExceptColour", "allExceptTransparent", "allExceptColourOrTransparent", "surroundedColour", "surroundedTransparent", "surroundedColourOrTransparent"] }, { name: "colour", type: "colour", doc: "the region colour" }, { name: "invert", type: "boolean", doc: "fill the other regions" }, { name: "includeContour", type: "boolean", doc: "the regions touching the edge too" }, { name: "source", type: "choice", doc: "fg or bg colour, or the current pattern", choices: ["fg", "bg", "pattern"] }, { name: "patternScale", type: "number", doc: "the pattern's scale, % (0 to 10000)", min: 0, max: 10000 }, { name: "patternRotate", type: "number", doc: "the pattern's turn, degrees clockwise (-180 to 180)", min: -180, max: 180 }, { name: "customBlend", type: "boolean", doc: "its own opacity and blending (not the brush's)" }, { name: "opacity", type: "number", doc: "0 to 100", min: 0, max: 100 }, { name: "blend", type: "text", doc: "normal, multiply…" }, { name: "reference", type: "choice", doc: "current, all or labeled", choices: ["current", "all", "labeled"] }, { name: "labels", type: "json", doc: "colour labels 1 to 8" }, { name: "useActive", type: "boolean", doc: "labeled: the active layer too" }, { name: "threshold", type: "number", doc: "1 to 100", min: 1, max: 100 }, { name: "spread", type: "number", doc: "0 to 100", min: 0, max: 100 }, { name: "closeGap", type: "number", doc: "0 to 32 px", min: 0, max: 32 }, { name: "selectionBoundary", type: "boolean", doc: "the selection as a boundary" }, { name: "antiAlias", type: "boolean", doc: "smooth edges" }, { name: "grow", type: "number", doc: "-400 to 400 px", min: -400, max: 400 }, { name: "stopAtDarkest", type: "boolean", doc: "grow only to the darkest pixels" }, { name: "feather", type: "number", doc: "0 to 400 px", min: 0, max: 400 }],
  },
  fill: { title: "Fill", hint: "The selection, or the layer, in the colour", kind: "paint", icon: "paintBucket", keys: "Shift+Backspace", options: [LAYER, { name: "colour", type: "colour", doc: "#rrggbb (default: the foreground colour)" }, { name: "second", type: "boolean", doc: "the background colour" }, { name: "pattern", type: "boolean", doc: "the current pattern (Fill with Pattern)" }, { name: "opacity", type: "boolean", doc: "at the brush's opacity (Fill Special); otherwise opaque" }] },
  clear: { title: "Clear", hint: "The selection, or the whole layer", kind: "paint", icon: "eraser", keys: "Delete", options: [LAYER] },
  undo: { title: "Undo", hint: "The last stroke or change", kind: "edit", icon: "undo", keys: "Ctrl+Z" },
  redo: { title: "Redo", hint: "What was undone", kind: "edit", icon: "redo", keys: "Ctrl+Shift+Z" },
  // the brush
  brush: { title: "Choose brush", hint: "One of the brushes", kind: "view", icon: "penBrush", options: [{ name: "id", type: "text", doc: "the brush's id", required: true }] },
  size: { title: "Brush size", hint: "In the painting's px", kind: "view", icon: "rulerDimension", keys: "[ and ]", options: [{ name: "px", type: "number", doc: "1 to Settings › Painting's Maximum brush size (1000 at first)", min: 1, max: 10000, required: true }] },
  opacity: { title: "Brush opacity", hint: "How much a stroke covers", kind: "view", icon: "windowOpacity", options: [{ name: "value", type: "number", doc: "0 to 1", min: 0.01, max: 1, required: true }] },
  sizeStep: { title: "Size step", hint: "A step bigger or smaller", kind: "view", icon: "rulerDimension", keys: "[ and ]", options: [{ name: "by", type: "number", doc: "1: bigger, -1: smaller", required: true }] },
  opacityStep: { title: "Opacity step", hint: "10 % more or less", kind: "view", icon: "windowOpacity", keys: "O and I", options: [{ name: "by", type: "number", doc: "1: more, -1: less", required: true }] },
  blend: { title: "Brush blending", hint: "How the brush mixes with the layer", kind: "view", icon: "blend", options: [{ name: "mode", type: "text", doc: "normal, multiply, screen, overlay, add…", required: true }] },
  blendStep: { title: "Next blending", hint: "The next or previous mode", kind: "view", icon: "blend", options: [{ name: "by", type: "number", doc: "1: next, -1: previous", required: true }] },
  brushAngle: { title: "Brush rotation", hint: "A turn of the tip", kind: "view", icon: "rotateCcw", options: [{ name: "degrees", type: "number", doc: "0 to 360, counter-clockwise", min: 0, max: 360, required: true }] },
  presetStep: { title: "Next preset", hint: "The next, previous or last brush", kind: "view", icon: "penBrush", keys: ", . /", options: [{ name: "by", type: "number", doc: "1: next, -1: previous, 0: the one before", required: true }] },
  colour: { title: "Paint colour", hint: "The colour brushes paint", kind: "view", icon: "palette", options: [{ name: "hex", type: "colour", doc: "#rrggbb", required: true }, { name: "second", type: "boolean", doc: "the second (background) colour instead" }] },
  shade: { title: "Colour shade", hint: "The colour a step darker or lighter", kind: "view", icon: "sunMoon", keys: "K and L", options: [{ name: "by", type: "number", doc: "1: lighter, -1: darker", required: true }] },
  resetColours: { title: "Reset colours", hint: "Black, and white behind it", kind: "view", icon: "palette", keys: "D" },
  swap: { title: "Swap colours", hint: "The paint colour and the second one", kind: "view", icon: "arrowLeftRight", keys: "X" },
  pickColour: { title: "Pick colour", hint: "From the painting, at a point", kind: "view", icon: "pipette", keys: "Alt+click", options: [{ name: "x", type: "number", doc: "px", required: true }, { name: "y", type: "number", doc: "px", required: true }, { name: "radius", type: "number", doc: "the area mixed, px (1: the pixel; default: the tool's)", min: 1, max: 900 }, { name: "blend", type: "number", doc: "how much of the sample is taken into the foreground, % (default: the tool's)", min: 0, max: 100 }, { name: "from", type: "choice", doc: "merged: all visible layers, layer: the current one (default: the tool's)", choices: ["merged", "layer"] }, { name: "update", type: "boolean", doc: "the foreground set (default: the tool's)" }, { name: "palette", type: "boolean", doc: "added to the Palette panel's palette (default: the tool's)" }] },
  referencesLoad: { title: "Load references", hint: "Add a reference images file's images", kind: "edit", icon: "folderOpen", options: [{ name: "file", type: "text", doc: "the Library item (default: choose one)" }] },
  referencesSave: { title: "Save references", hint: "Into the Library, as a reference images file", kind: "file", icon: "save" },
  assistantsLoad: { title: "Load assistants", hint: "Add an assistants file's assistants", kind: "edit", icon: "folderOpen", options: [{ name: "file", type: "text", doc: "the Library item (default: choose one)" }, { name: "xml", type: "text", doc: "the file's text, in place of an item" }] },
  assistantsSave: { title: "Save assistants", hint: "Into the Library, as an assistants file", kind: "file", icon: "save" },
  measureUnit: { title: "Measure unit", hint: "The unit the Measure tool gives lengths in", kind: "view", icon: "rulerIcon", options: [{ name: "unit", type: "choice", doc: "mm, cm, dm, in, pi, cc, pt or px", choices: ["mm", "cm", "dm", "in", "pi", "cc", "pt", "px"], required: true }] },
  samplerOptions: { title: "Sampler options", hint: "Where it samples, its radius and blend", kind: "view", icon: "pipette", options: [{ name: "from", type: "choice", doc: "merged or layer", choices: ["merged", "layer"] }, { name: "radius", type: "number", doc: "px, 1 to 900", min: 1, max: 900 }, { name: "blend", type: "number", doc: "%, 0 to 100", min: 0, max: 100 }, { name: "update", type: "boolean", doc: "the foreground set" }, { name: "palette", type: "boolean", doc: "each sample added to the palette" }] },
  cloneSource: { title: "Clone source", hint: "The clone brush's source point", kind: "view", icon: "copy", keys: "Ctrl+click", options: [{ name: "x", type: "number", doc: "px", required: true }, { name: "y", type: "number", doc: "px", required: true }, { name: "keepLayer", type: "boolean", doc: "keep the layer picked before (Ctrl+Alt+click)" }] },
  dockersShow: { title: "Show dockers", hint: "Every panel shown or hidden", kind: "view", icon: "tabPanels", options: [{ name: "on", type: "boolean", doc: "shown or hidden (default: the other)" }] },
  canvasOnly: { title: "Show Canvas Only", hint: "Bars and panels hidden, full screen", kind: "view", icon: "canvasOnly", keys: "Tab", options: [{ name: "on", type: "boolean", doc: "on or off (default: the other)" }] },
  fullScreen: { title: "Full Screen Mode", hint: "The window over the whole screen", kind: "view", icon: "maximize", keys: "Ctrl+Shift+F", options: [{ name: "on", type: "boolean", doc: "on or off (default: the other)" }] },
  wrapAround: {
    title: "Wrap Around Mode", hint: "The painting repeats round itself", kind: "view", icon: "wrapAround", keys: "Shift+W", words: "wrap around tile seamless pattern repeat",
    options: [{ name: "on", type: "boolean", doc: "on or off (default: the other, when no direction is given)" }, { name: "direction", type: "choice", doc: "both, horizontal or vertical (Wrap Around Mode Direction)", choices: ["both", "horizontal", "vertical"] }],
  },
  mirrorX: {
    title: "Horizontal Mirror Tool", hint: "Strokes mirrored across a line down", kind: "view", icon: "mirrorPaintX", words: "mirror painting symmetry horizontal",
    options: [
      { name: "on", type: "boolean", doc: "on or off (default: the other, when nothing else is given)" }, { name: "lock", type: "boolean", doc: "Lock X Line: its handle hidden, it stays" },
      { name: "hide", type: "boolean", doc: "Hide Mirror X Line: it still mirrors" }, { name: "center", type: "boolean", doc: "Move to Canvas Center X" }, { name: "at", type: "number", doc: "the line's place across, in painting px", min: -1e6, max: 1e6 },
    ],
  },
  mirrorY: {
    title: "Vertical Mirror Tool", hint: "Strokes mirrored across a line across", kind: "view", icon: "mirrorPaintY", words: "mirror painting symmetry vertical",
    options: [
      { name: "on", type: "boolean", doc: "on or off (default: the other, when nothing else is given)" }, { name: "lock", type: "boolean", doc: "Lock Y Line: its handle hidden, it stays" },
      { name: "hide", type: "boolean", doc: "Hide Mirror Y Line: it still mirrors" }, { name: "center", type: "boolean", doc: "Move to Canvas Center Y" }, { name: "at", type: "number", doc: "the line's place down, in painting px", min: -1e6, max: 1e6 },
    ],
  },
  eraser: { title: "Eraser mode", hint: "Any brush erases with its tip", kind: "view", icon: "eraser", keys: "E (held: while held)", options: [{ name: "on", type: "boolean", doc: "on or off (default: the other)" }] },
  curve: { title: "Pressure curve", hint: "How pressure becomes size and paint", kind: "view", icon: "chartSpline", options: [{ name: "points", type: "json", doc: "[[pressure, value], …], 2 to 8 points, 0 to 1 (empty: the default)" }] },
  brushPressure: { title: "Brush pressure", hint: "Pressure for size or opacity, per brush", kind: "view", icon: "chartSpline", options: [{ name: "what", type: "choice", doc: "size or opacity", choices: ["size", "opacity"], required: true }, { name: "on", type: "boolean", doc: "on or off (default: the other)" }, { name: "min", type: "number", doc: "at the lightest pressure, this part of it (0 to 1)", min: 0, max: 1 }] },
  smoothing: { title: "Brush smoothing", hint: "None, basic, weighted, stabilizer or pixel", kind: "view", icon: "lineSquiggle", options: [{ name: "type", type: "choice", doc: "none, basic (a curve through the points), weighted, stabilizer or pixel (lines one pixel wide with no L corners)", choices: ["none", "basic", "weighted", "stabilizer", "pixel"] }, { name: "distanceMin", type: "number", doc: "weighted: px back at the fastest; stabilizer: samples averaged at the fastest", min: 3, max: 1000 }, { name: "distanceMax", type: "number", doc: "weighted: px back at the slowest; stabilizer: samples averaged at the slowest", min: 3, max: 1000 }, { name: "linked", type: "boolean", doc: "the two linked (one moved, the other keeps their ratio)" }, { name: "tail", type: "number", doc: "weighted: stroke ending, 0 to 1", min: 0, max: 1 }, { name: "smoothPressure", type: "boolean", doc: "weighted: pressure smoothed too" }, { name: "scalable", type: "boolean", doc: "distances on the screen (they follow the zoom)" }, { name: "delay", type: "boolean", doc: "stabilizer: the line waits until the pen is a distance away" }, { name: "delayDistance", type: "number", doc: "stabilizer: that distance, px", min: 0, max: 500 }, { name: "finish", type: "boolean", doc: "stabilizer: the line reaches the pen when it lifts" }, { name: "sensors", type: "boolean", doc: "stabilizer: pressure and tilt averaged too" }] },
  selectAction: { title: "Selection action", hint: "Replace, add, subtract, intersect or xor", kind: "view", icon: "boxSelect", options: [{ name: "mode", type: "choice", doc: "what a new selection does to the one there (xor: symmetric difference)", choices: ["replace", "add", "subtract", "intersect", "xor"], required: true }] },
  toolbox: { title: "Toolbox layout", hint: "The toolbox's icon size and layout", kind: "view", icon: "panelLeft", options: [{ name: "icon", type: "number", doc: "the icons' size, px: 12, 14, 16, 22, 32, 48 or 64; 0 picks the one the screen's width gives", min: 0, max: 64 }, { name: "dir", type: "choice", doc: "how its rows fill: auto (from the side it is docked on), ltr (from the left) or rtl (from the right)", choices: ["auto", "ltr", "rtl"] }] },
  presetHistory: { title: "Preset history", hint: "Pick, forget or order the brushes used last", kind: "view", icon: "history", options: [{ name: "pick", type: "text", doc: "a brush's id: picked, the list ordered as its behaviour says" }, { name: "forget", type: "text", doc: "a brush's id: taken off the list" }, { name: "clear", type: "boolean", doc: "true: the list emptied" }, { name: "order", type: "choice", doc: "static (stays), top (to the top on use) or bubble (up on repeated use)", choices: ["static", "top", "bubble"] }, { name: "limit", type: "number", doc: "how many brushes it keeps, 1 to 100", min: 1, max: 100 }, { name: "askLimit", type: "boolean", doc: "true: asks how many brushes it keeps" }] },
  toolOptionsPop: { title: "Tool options", hint: "The tool's options, under the bar's button", kind: "view", icon: "toolOptions", options: [] },
  tabletTester: { title: "Tablet tester", hint: "Draw in a box and read what the pen reports", kind: "read", icon: "tabletTest", options: [] },
  cumulativeUndo: { title: "Cumulative undo", hint: "Merge older strokes into fewer undo steps", kind: "edit", icon: "history", options: [{ name: "on", type: "boolean", doc: "true: older strokes are merged; false: every stroke is its own step" }, { name: "wait", type: "number", doc: "seconds before a stroke may be merged, 3 to 600", min: 3, max: 600 }, { name: "exclude", type: "number", doc: "the newest strokes never merged, 1 to 1000", min: 1, max: 1000 }, { name: "interval", type: "number", doc: "the most seconds between two strokes of one group, 0.3 to 60", min: 0.3, max: 60 }, { name: "duration", type: "number", doc: "the longest a group lasts, in seconds, 0.3 to 600", min: 0.3, max: 600 }, { name: "ask", type: "boolean", doc: "true: opens its settings window" }] },
  historyStep: { title: "Go to step", hint: "Undo or redo to a step of the history", kind: "edit", icon: "history", options: [{ name: "step", type: "number", doc: "0 the painting as it was opened, 1 the first step…", min: 0, required: true }] },
  tool: { title: "Painting tool", hint: "Brush, shape, fill, move, selection", kind: "view", icon: "penBrush", options: [{ name: "tool", type: "choice", doc: "brush, line, rectangle, oval, polygon, polyline, bezier, path, dyna, multibrush, gradient, fill, enclose, smartPatch, colorize, picker, zoom, pan, measure, assistant, refImages, move, transform, crop, rect, ellipse, polygonal, lasso, contiguous, similar, bezierSelect or magnetic", choices: ["brush", "line", "rectangle", "oval", "polygon", "polyline", "bezier", "path", "dyna", "multibrush", "gradient", "fill", "enclose", "smartPatch", "colorize", "zoom", "pan", "measure", "assistant", "refImages", "move", "transform", "crop", "rect", "ellipse", "polygonal", "lasso", "contiguous", "similar", "bezierSelect", "magnetic"], required: true }] },
  assistants: {
    title: "Painting assistants", hint: "Rulers, ellipses, curves strokes snap to", kind: "edit", icon: "draftingCompass",
    options: [{ name: "assistants", type: "json", doc: '{"points": [[x, y], …], "list": [{"kind": "twoPoint"|"ruler"|"infiniteRuler"|"parallelRuler"|"vanishingPoint"|"ellipse"|"concentricEllipse"|"fisheyePoint"|"spline"|"perspective"|"perspectiveEllipse"|"curvilinear", "h": [point indices], "side": […], "local", "snap", "locked", "subdivisions", "minorSubdivisions", "fixed", "fixedLength", "density", "gridDensity", "vertical", …}, …]}; {"points": [], "list": []} removes them all', required: true }, { name: "title", type: "text", doc: "its undo step's name: Add Assistant, Remove Assistant or Edit Assistants (the default)" }],
  },
  assistantOptions: {
    title: "Assistant options", hint: "Kind to add, colours, one assistant's values", kind: "view", icon: "slidersHorizontal",
    options: [{ name: "type", type: "choice", doc: "the kind a click adds", choices: ["twoPoint", "concentricEllipse", "curvilinear", "ellipse", "fisheyePoint", "infiniteRuler", "parallelRuler", "perspective", "perspectiveEllipse", "ruler", "spline", "vanishingPoint"] }, { name: "local", type: "boolean", doc: "Limit assistant to area (a vanishing point, a parallel ruler, a 2 point perspective)" }, { name: "colour", type: "colour", doc: "the assistants' colour" }, { name: "opacity", type: "number", doc: "their opacity, 0 to 100 %", min: 0, max: 100 }, { name: "id", type: "text", doc: "the assistant the rest change (default: the one picked)" }, { name: "snap", type: "boolean", doc: "strokes snap to it" }, { name: "locked", type: "boolean", doc: "its handles cannot move" }, { name: "custom", type: "boolean", doc: "a colour of its own" }, { name: "customColour", type: "colour", doc: "its own colour" }, { name: "customOpacity", type: "number", doc: "its own colour's opacity, 0 to 100 %", min: 0, max: 100 }, { name: "density", type: "number", doc: "vanishing point: degrees between its lines, 1 to 180", min: 1, max: 180 }, { name: "gridDensity", type: "number", doc: "2 point perspective: how close its grid lines are, 0.1 to 4", min: 0.1, max: 4 }, { name: "vertical", type: "boolean", doc: "2 point perspective: Enable vertical ruler" }, { name: "subdivisions", type: "number", doc: "ruler: marks along it, 0 to 100; perspective: its grid lines each way, 1 to 100", min: 0, max: 100 }, { name: "minorSubdivisions", type: "number", doc: "ruler: marks between them, 1 to 5", min: 1, max: 5 }, { name: "fixed", type: "boolean", doc: "ruler: its length kept" }, { name: "fixedLength", type: "number", doc: "ruler: that length, px", min: 0 }, { name: "offset", type: "json", doc: "its editor's place from its usual one, [x, y] px" }, { name: "showMove", type: "boolean", doc: "the editors' Move button" }, { name: "showSnap", type: "boolean", doc: "their Snapping button" }, { name: "showLock", type: "boolean", doc: "their Lock button" }, { name: "showDuplicate", type: "boolean", doc: "their Duplicate button" }, { name: "showDelete", type: "boolean", doc: "their Delete button" }],
  },
  assistantSnap: {
    title: "Snap to assistants", hint: "Strokes follow the assistants (on or off)", kind: "view", icon: "draftingCompass", keys: "Ctrl+Shift+L",
    options: [{ name: "on", type: "boolean", doc: "Snap to Assistants" }, { name: "magnetism", type: "number", doc: "how strongly, 0 to 1000", min: 0, max: 1000 }, { name: "singleLine", type: "boolean", doc: "Snap to Single Line: one assistant's line a stroke" }, { name: "eraser", type: "boolean", doc: "Snap Eraser: erasing snaps too" }],
  },
  assistantView: {
    title: "Show assistants", hint: "Assistants and their previews, shown or not", kind: "view", icon: "eye",
    options: [{ name: "assistants", type: "boolean", doc: "Show Painting Assistants" }, { name: "previews", type: "boolean", doc: "Show Assistant Previews" }, { name: "references", type: "boolean", doc: "Show Reference Images" }],
  },
  grid: {
    title: "Grid", hint: "Grid shown, snapped to, its spacing", kind: "view", icon: "grid3x3", keys: "Ctrl+Shift+' and Ctrl+Shift+;",
    words: "grid docker isometric spacing subdivision snap",
    options: [
      { name: "flip", type: "choice", doc: "show or snap turned the other way (the keys' Show Grid and Snap To Grid)", choices: ["show", "snap"] },
      { name: "show", type: "boolean", doc: "Show grid" }, { name: "snap", type: "boolean", doc: "Snap to grid (a rectangular grid only)" },
      { name: "type", type: "choice", doc: "Rectangle, Isometric (Legacy) or Isometric", choices: ["rectangle", "isoLegacy", "iso"] },
      { name: "x", type: "number", doc: "X spacing, px", min: 1, max: 10000 }, { name: "y", type: "number", doc: "Y spacing, px", min: 1, max: 10000 },
      { name: "xActive", type: "boolean", doc: "lines down drawn" }, { name: "yActive", type: "boolean", doc: "lines across drawn" }, { name: "spacingLocked", type: "boolean", doc: "X and Y spacing kept the same" },
      { name: "subdivision", type: "number", doc: "Subdivision, 1 to 10", min: 1, max: 10 },
      { name: "angleLeft", type: "number", doc: "Left Angle, 0 to 89°", min: 0, max: 89 }, { name: "angleRight", type: "number", doc: "Right Angle, 0 to 89°", min: 0, max: 89 },
      { name: "angleLeftActive", type: "boolean", doc: "left lines drawn" }, { name: "angleRightActive", type: "boolean", doc: "right lines drawn" }, { name: "angleLocked", type: "boolean", doc: "both angles kept the same" },
      { name: "cellSpacing", type: "number", doc: "Cell Spacing (Isometric Legacy), 10 to 1000 px", min: 10, max: 1000 }, { name: "cellSize", type: "number", doc: "Cell Size (Isometric), 1 to 500 px", min: 1, max: 500 },
      { name: "offsetActive", type: "boolean", doc: "Grid Offset" }, { name: "offsetX", type: "number", doc: "its X, px", min: -10000, max: 10000 }, { name: "offsetY", type: "number", doc: "its Y, px", min: -10000, max: 10000 }, { name: "offsetLocked", type: "boolean", doc: "X and Y offset kept the same" },
      { name: "mainColour", type: "colour", doc: "Main Style's colour (the workspace's)" }, { name: "mainType", type: "choice", doc: "Main Style: Lines, Dashed or Dots", choices: ["solid", "dashed", "dotted"] },
      { name: "subColour", type: "colour", doc: "Subdivision Style's colour" }, { name: "subType", type: "choice", doc: "Subdivision Style", choices: ["solid", "dashed", "dotted"] },
      { name: "verticalColour", type: "colour", doc: "Vertical Style's colour (Isometric)" }, { name: "verticalType", type: "choice", doc: "Vertical Style, or none", choices: ["solid", "dashed", "dotted", "none"] },
    ],
  },
  guides: {
    title: "Guides", hint: "Guides shown, locked, snapped to", kind: "edit", icon: "rulerIcon", words: "guides guide lines snap lock rulers",
    options: [
      { name: "h", type: "json", doc: "the guides across, their y px: [120, 300]; their places are one undo step (Add Guide, Remove Guide or Edit Guides)" }, { name: "v", type: "json", doc: "the guides down, their x px" },
      { name: "flip", type: "choice", doc: "show, snap or lock turned the other way", choices: ["show", "snap", "lock"] },
      { name: "show", type: "boolean", doc: "Show guides" }, { name: "snap", type: "boolean", doc: "Snap to guides" }, { name: "lock", type: "boolean", doc: "Lock guides" },
      { name: "colour", type: "colour", doc: "their colour (the workspace's)" }, { name: "type", type: "choice", doc: "their line: Lines, Dashed or Dots", choices: ["solid", "dashed", "dotted"] },
    ],
  },
  channels: {
    title: "Show channels", hint: "Blue, green, red or alpha on the view", kind: "view", icon: "eye", words: "channel red green blue alpha",
    options: [
      { name: "channel", type: "choice", doc: "blue, green, red or alpha", choices: ["blue", "green", "red", "alpha"], required: true },
      { name: "on", type: "boolean", doc: "shown or hidden (its tick)" },
      { name: "only", type: "boolean", doc: "that colour channel alone, alpha left as it is (a double-click on its row)" },
    ],
  },
  overview: { title: "Overview panel", hint: "Its zoom and angle always shown, or on hover", kind: "view", icon: "pin", options: [{ name: "pin", type: "boolean", doc: "Pin navigation controls", required: true }] },
  composition: {
    title: "Composition", hint: "Saved sets of which layers show", kind: "view", icon: "layers", words: "compositions layer visibility sets",
    options: [
      { name: "do", type: "choice", doc: "new (from the layers as they show), apply, update, rename, delete, up, down, or export (its tick)", choices: ["new", "apply", "update", "rename", "delete", "up", "down", "export"], required: true },
      { name: "index", type: "number", doc: "which, 0 for the first (default: the one picked in the panel)", min: 0, max: 998 }, { name: "name", type: "text", doc: "new, rename: its name (new: 001, 002 … when none)" },
      { name: "on", type: "boolean", doc: "export: its tick" }, { name: "ask", type: "boolean", doc: "rename: ask for the name" },
    ],
  },
  resources: { title: "Manage Resources", hint: "List, delete and bring in resources", kind: "view", icon: "library", options: [{ name: "type", type: "choice", doc: "the type shown first", choices: ["presets", "patterns", "gradients", "palettes", "gamutmasks"] }] },
  toolbars: { title: "Configure Toolbars", hint: "Actions on the painting's bar", kind: "view", icon: "layoutGrid" },
  toolbarSet: { title: "Set toolbar", hint: "The bar's actions, in order", kind: "view", icon: "layoutGrid", options: [{ name: "items", type: "json", doc: 'the bar\'s items in order: groups ("g:file", "g:history", "g:menus", "g:brush", "g:mirror", "g:values"), actions ("a:<action>") and "sep"; null: as it comes' }] },
  bundles: { title: "Resource libraries", hint: "Bundles: their facts, on or off", kind: "view", icon: "library" },
  bundleActive: { title: "Turn bundle off", hint: "Its resources out of the lists or back", kind: "edit", icon: "library", options: [{ name: "file", type: "text", doc: "the bundle's file name, as Manage Resource Libraries lists it", required: true }, { name: "active", type: "boolean", doc: "true: on, its resources read; false (default): off" }] },
  resourceActive: { title: "Delete resource", hint: "Out of the lists, or back in", kind: "edit", icon: "trash", options: [{ name: "type", type: "choice", doc: "its type", choices: ["presets", "patterns", "gradients", "palettes", "gamutmasks"], required: true }, { name: "id", type: "text", doc: "its id, as Manage Resources shows it", required: true }, { name: "active", type: "boolean", doc: "true: undeleted, back in the lists; false (default): deleted (its file kept)" }] },
  resourceFolder: { title: "Resource folder", hint: "Its files of a type in the Library", kind: "view", icon: "folderOpen", options: [{ name: "type", type: "choice", doc: "the resource type", choices: ["presets", "patterns", "gradients", "palettes", "gamutmasks"] }] },
  settingsOpen: { title: "Painting settings", hint: "Its page of Settings", kind: "view", icon: "settings" },
  prefsReset: { title: "Reset all settings", hint: "The painting's settings as at first", kind: "edit", icon: "settingReset", options: [{ name: "sure", type: "boolean", doc: "without asking first" }] },
  helpWhatsThis: { title: "What's This?", hint: "A press on a control says what it does", kind: "view", icon: "circleHelp", keys: "Shift+F1", options: [{ name: "on", type: "boolean", doc: "on or off (default: the other)" }] },
  helpTip: { title: "Daily tip", hint: "A tip on painting here", kind: "view", icon: "graduationCap" },
  helpLog: { title: "Error log", hint: "This session's errors, for a bug report", kind: "view", icon: "circleAlert" },
  helpColour: { title: "Colour information", hint: "How colours are kept and shown", kind: "view", icon: "info" },
  helpAbout: { title: "About canvast", hint: "Its version, this system, its errors", kind: "view", icon: "tabAbout" },
  taskRecord: { title: "Record tasks", hint: "Keep each command used in the list", kind: "view", icon: "recordTasks", options: [{ name: "on", type: "boolean", doc: "on or off (default: the other)" }] },
  taskClear: { title: "Clear tasks", hint: "The Task Sets list emptied", kind: "view", icon: "trash" },
  taskRun: { title: "Run task", hint: "A command of the list, again", kind: "view", icon: "taskSet", options: [{ name: "index", type: "number", doc: "its place in the list, from 0", required: true, min: 0, max: 499 }] },
  taskSave: { title: "Save task set", hint: "The list kept under a name", kind: "view", icon: "save", options: [{ name: "name", type: "text", doc: "its name (default: asked)" }] },
  taskLoad: { title: "Task sets", hint: "A kept task set in the list", kind: "view", icon: "taskSet", options: [{ name: "name", type: "text", doc: "the set (default: chosen in a list)" }] },
  artistic: {
    title: "Artistic selector", hint: "The Artistic Color Selector's wheel", kind: "view", icon: "target",
    options: [
      { name: "model", type: "choice", doc: "its colour model", choices: ["hsy", "hsv", "hsl", "hsi"] },
      { name: "pieces", type: "number", doc: "hue steps (1: continuous)", min: 1, max: 48 },
      { name: "rings", type: "number", doc: "saturation rings", min: 1, max: 20 },
      { name: "lights", type: "number", doc: "value scale steps (1: continuous)", min: 1, max: 30 },
      { name: "inverse", type: "boolean", doc: "grey on the outside" },
      { name: "showBg", type: "boolean", doc: "the background colour's corner" },
      { name: "numbers", type: "boolean", doc: "a numbered grey scale by the strip" },
      { name: "lumaR", type: "number", doc: "HSY's red weight", min: 0, max: 1 },
      { name: "lumaG", type: "number", doc: "HSY's green weight", min: 0, max: 1 },
      { name: "lumaB", type: "number", doc: "HSY's blue weight", min: 0, max: 1 },
      { name: "gamma", type: "number", doc: "HSY's gamma", min: 0.1, max: 10 },
      { name: "defHue", type: "number", doc: "default hue steps", min: 1, max: 48 },
      { name: "defSat", type: "number", doc: "default saturation rings", min: 1, max: 20 },
      { name: "defValue", type: "number", doc: "default value scale steps", min: 1, max: 30 },
      { name: "reset", type: "boolean", doc: "the default steps back" },
      { name: "enforce", type: "boolean", doc: "only the colours inside the gamut mask can be taken (off: the mask's shapes are only shown)" },
    ],
  },
  gamutMaskEdit: {
    title: "Mask editor", hint: "Make, edit or copy a gamut mask", kind: "view", icon: "gamutMask",
    options: [
      { name: "do", type: "choice", doc: "new, edit (the mask picked), duplicate (it, as a new one); then preview, save or cancel", choices: ["new", "edit", "duplicate", "preview", "save", "cancel"], required: true },
      { name: "title", type: "text", doc: "with save: the mask's title (letters, numbers, spaces, - _ ( ))" },
      { name: "description", type: "text", doc: "with save: its description" },
      { name: "discard", type: "boolean", doc: "with cancel: its changes thrown away without asking" },
    ],
  },
  gamutMask: {
    title: "Gamut mask", hint: "Pick, switch on, turn or delete a mask", kind: "view", icon: "gamutMask",
    options: [
      { name: "file", type: "text", doc: "the mask to use, by its file name" },
      { name: "on", type: "boolean", doc: "the mask used by the Artistic Color Selector" },
      { name: "rotation", type: "number", doc: "its turn in degrees, clockwise", min: 0, max: 360 },
      { name: "remove", type: "text", doc: "a mask taken out of the list, by its file name (the file is kept)" },
      { name: "ask", type: "boolean", doc: "with remove: asked first" },
    ],
  },
  mixer: {
    title: "Colour mixer", hint: "The Digital Colors Mixer's mixes", kind: "view", icon: "colourMixer",
    options: [
      { name: "do", type: "choice", doc: "take (that mix as the foreground colour), value (a slider), colour (a column's colour), from or to (the gradient's), reset", choices: ["take", "value", "colour", "from", "to", "reset"], required: true },
      { name: "index", type: "number", doc: "0 to 5 a column, 6 the gradient", min: 0, max: 6 },
      { name: "value", type: "number", doc: "the slider, 0 to 255", min: 0, max: 255 },
      { name: "hex", type: "text", doc: "a colour, #rrggbb" },
    ],
  },
  snapshot: {
    title: "Snapshot", hint: "Copies of the painting to go back to", kind: "edit", icon: "snapshot", words: "snapshots copy state switch back",
    options: [
      { name: "do", type: "choice", doc: "create (a copy of the painting as it is now), switch (the painting made as it was, one undo step), remove, rename", choices: ["create", "switch", "remove", "rename"], required: true },
      { name: "index", type: "number", doc: "which, 0 for the first (default: the one selected in the panel)", min: 0, max: 9999 }, { name: "name", type: "text", doc: "rename: its new name" },
      { name: "ask", type: "boolean", doc: "rename: ask for the name" },
    ],
  },
  compositionsExport: { title: "Export compositions", hint: "A picture of each ticked composition", kind: "file", icon: "imageDown" },
  snapTo: {
    title: "Snap to", hint: "What else a shape, line or gradient snaps to", kind: "view", icon: "magnet",
    options: [{ name: "flip", type: "choice", doc: "one turned the other way", choices: ["pixel", "imageBounds", "imageCenter"] }, { name: "pixel", type: "boolean", doc: "Snap Pixel" }, { name: "imageBounds", type: "boolean", doc: "Snap Image Bounds" }, { name: "imageCenter", type: "boolean", doc: "Snap Image Center" }],
  },
  statusBar: { title: "Show Status Bar", hint: "The bar under the painting", kind: "view", icon: "info", options: [{ name: "on", type: "boolean", doc: "shown (default: the other way)" }] },
  rulers: {
    title: "Rulers", hint: "Rulers on the view, and the pixel grid", kind: "view", icon: "rulerDimension",
    options: [{ name: "flip", type: "choice", doc: "one turned the other way", choices: ["show", "track", "pixelGrid"] }, { name: "show", type: "boolean", doc: "Show Rulers" }, { name: "track", type: "boolean", doc: "Rulers Track Pointer" }, { name: "pixelGrid", type: "boolean", doc: "Show Pixel Grid (from 2400 %)" }],
  },
  references: {
    title: "Reference images", hint: "Pictures over the painting, not part of it", kind: "edit", icon: "images",
    options: [{ name: "references", type: "json", doc: '[{"id", "key": a picture kept with the painting, "w", "h", "m": [a, b, c, d, e, f], "opacity": 0 to 1, "saturation": 0 to 1, "keepAspect", "link", "file"}, …] (the last on top); [] removes them all', required: true }, { name: "title", type: "text", doc: "its undo step's name (default: Move shapes)" }],
  },
  referenceAdd: {
    title: "Add reference image", hint: "From the library, clipboard, layer or view", kind: "edit", icon: "imagePlus",
    options: [{ name: "from", type: "choice", doc: "file (a library picture), clipboard, layer (the active layer) or visible (what shows)", choices: ["file", "clipboard", "layer", "visible"], required: true }, { name: "file", type: "text", doc: "file: the library picture's hash (default: chosen in a list)" }, { name: "tool", type: "boolean", doc: "then the Reference Images tool (as Paste as Reference Image)" }],
  },
  referenceRemove: {
    title: "Delete reference images", hint: "The picked ones, or all of them", kind: "edit", icon: "trash",
    options: [{ name: "which", type: "choice", doc: "selected or all", choices: ["selected", "all"], required: true }],
  },
  referenceOptions: {
    title: "Reference image options", hint: "Opacity, saturation, shape, how it is saved", kind: "edit", icon: "slidersHorizontal",
    options: [{ name: "pick", type: "json", doc: "the ids to pick ([] picks none)" }, { name: "opacity", type: "number", doc: "0 to 1", min: 0, max: 1 }, { name: "saturation", type: "number", doc: "0 to 1", min: 0, max: 1 }, { name: "keepAspect", type: "boolean", doc: "Keep aspect ratio" }, { name: "link", type: "boolean", doc: "saved as a link to its library picture (only one from the library)" }],
  },
  referenceTransform: {
    title: "Transform reference images", hint: "Turn, mirror or reset the picked ones", kind: "edit", icon: "rotate3d",
    options: [{ name: "act", type: "choice", doc: "cw, ccw, half, mirrorX, mirrorY or reset", choices: ["cw", "ccw", "half", "mirrorX", "mirrorY", "reset"], required: true }],
  },
  referenceOrder: {
    title: "Order reference images", hint: "The picked ones to the front or back", kind: "edit", icon: "bringToFront",
    options: [{ name: "act", type: "choice", doc: "front, raise, lower or back", choices: ["front", "raise", "lower", "back"], required: true }],
  },
  referenceClipboard: {
    title: "Copy reference image", hint: "The picked image to the clipboard", kind: "edit", icon: "copy",
    options: [{ name: "act", type: "choice", doc: "copy, or cut (copied, then removed)", choices: ["copy", "cut"], required: true }],
  },
  shape: {
    title: "Draw shape", hint: "Lines, boxes, ellipses, polygons, curves", kind: "paint", icon: "shapeTool",
    options: [
      { name: "kind", type: "choice", doc: "line, rectangle, oval, polygon, polyline, bezier or path (a freehand path's curves)", choices: ["line", "rectangle", "oval", "polygon", "polyline", "bezier", "path"], required: true },
      { name: "points", type: "json", doc: "line, polygon, polyline: [[x,y],…] (a line: [x,y,pressure])" },
      { name: "box", type: "json", doc: 'rectangle, oval: {"x","y","w","h","angle"} (angle in radians)' },
      { name: "nodes", type: "json", doc: 'bezier, path: [[x,y] or {"p":[x,y],"c1":[x,y],"c2":[x,y]},…], a node\'s handles before and after it' },
      { name: "closed", type: "boolean", doc: "bezier, path: back to the first node" },
    ],
  },
  gradient: {
    title: "Gradient tool", hint: "A gradient from one point to another", kind: "paint", icon: "paintLinear",
    options: [{ name: "x0", type: "number", doc: "where it starts, px from the left", required: true }, { name: "y0", type: "number", doc: "where it starts, px from the top", required: true }, { name: "x1", type: "number", doc: "where it ends", required: true }, { name: "y1", type: "number", doc: "where it ends", required: true }],
  },
  gradientOptions: {
    title: "Gradient options", hint: "Shape, repeat, reverse, dither", kind: "view", icon: "slidersHorizontal",
    options: [{ name: "shape", type: "choice", doc: "the gradient's shape", choices: ["linear", "bilinear", "radial", "square", "conical", "conicalSymmetric", "spiral", "reverseSpiral", "shaped"] }, { name: "repeat", type: "choice", doc: "none, forwards or alternate", choices: ["none", "forwards", "alternate"] }, { name: "antiAlias", type: "number", doc: "a repeat's hard edge softened, 0 to 1 px", min: 0, max: 1 }, { name: "reverse", type: "boolean", doc: "its colours the other way round" }, { name: "dither", type: "boolean", doc: "dithered, so it shows no bands" }],
  },
  gradientPick: {
    title: "Choose gradient", hint: "The gradient the Gradient tool paints", kind: "view", icon: "paintLinear",
    options: [{ name: "id", type: "text", doc: "builtin:0 (foreground to background), builtin:1 (to transparent), or a gradient's id from the resource folder" }, { name: "pick", type: "boolean", doc: "choose it from the list, by its picture" }],
  },
  shapeUndoPoint: { title: "Undo last point", hint: "A polygon's or polyline's last point", kind: "view", icon: "undo", keys: "Shift+Z" },
  shapeOptions: {
    title: "Shape tool options", hint: "Fill, outline, size, line options", kind: "view", icon: "slidersHorizontal",
    options: [{ name: "tool", type: "choice", doc: "the shape or selection tool", choices: ["line", "rectangle", "oval", "polygon", "polyline", "bezier", "path", "rect", "ellipse"], required: true }, { name: "fill", type: "choice", doc: "none, fg or bg colour", choices: ["none", "fg", "bg"] }, { name: "outline", type: "choice", doc: "none, the brush, or the brush in the bg colour", choices: ["none", "brush", "bg"] }, { name: "lockWidth", type: "boolean", doc: "a fixed width" }, { name: "width", type: "number", doc: "px", min: 0, max: 99999 }, { name: "lockHeight", type: "boolean", doc: "a fixed height" }, { name: "height", type: "number", doc: "px", min: 0, max: 99999 }, { name: "lockRatio", type: "boolean", doc: "a fixed ratio" }, { name: "ratio", type: "number", doc: "width over height", min: 0, max: 10000 }, { name: "roundX", type: "number", doc: "corners' rounding across, px", min: 0, max: 99999 }, { name: "roundY", type: "number", doc: "corners' rounding down, px", min: 0, max: 99999 }, { name: "roundLinked", type: "boolean", doc: "the two roundings kept the same" }, { name: "sensors", type: "boolean", doc: "line: the pen's pressure along it" }, { name: "preview", type: "boolean", doc: "line: painted as it is dragged" }, { name: "guideline", type: "boolean", doc: "line: a guide while it is dragged" }, { name: "snap", type: "boolean", doc: "line: Snap to Assistants" }, { name: "snapEraser", type: "boolean", doc: "line: Snap Eraser" }, { name: "autosmooth", type: "boolean", doc: "bezier: a corner's handles made from its neighbours" }, { name: "angleSnap", type: "boolean", doc: "bezier: the line from the last point snapped to angle steps" }, { name: "angleDelta", type: "number", doc: "bezier: the step, 1 to 360°", min: 1, max: 360 }, { name: "precision", type: "choice", doc: "path: raw, curve or straight", choices: ["raw", "curve", "straight"] }, { name: "optimizeRaw", type: "boolean", doc: "path, raw: straight runs joined" }, { name: "optimizeCurve", type: "boolean", doc: "path, curve: straight runs joined first" }, { name: "exactness", type: "number", doc: "path, curve: the most it strays, 0 to 400 px", min: 0, max: 400 }, { name: "combineAngle", type: "number", doc: "path, straight: runs within this many degrees joined", min: 0, max: 360 }],
  },
  // layers
  layerNew: { title: "New layer", hint: "Above the active one", kind: "edit", icon: "squarePlus", keys: "Insert", options: [{ name: "name", type: "text", doc: "its name" }] },
  layerGroup: { title: "Group layer", hint: "The layer in a new group", kind: "edit", icon: "group", keys: "Ctrl+G", options: [LAYER] },
  layerUngroup: { title: "Ungroup", hint: "Its layers stay where it was", kind: "edit", icon: "ungroup", options: [LAYER] },
  layerDuplicate: { title: "Duplicate layer", hint: "A copy above it", kind: "edit", icon: "copyPlus", keys: "Ctrl+J", options: [LAYER] },
  layerMerge: { title: "Merge down", hint: "Into the layer under it", kind: "edit", icon: "merge", keys: "Ctrl+E", options: [LAYER] },
  layerDelete: { title: "Delete layer", hint: "With what is in it (undo puts it back)", kind: "edit", icon: "trash", keys: "Shift+Delete", options: [LAYER] },
  layerUp: { title: "Layer up", hint: "One place up (into or out of a group)", kind: "edit", icon: "arrowUp", keys: "Ctrl+PgUp", options: [LAYER] },
  layerDown: { title: "Layer down", hint: "One place down", kind: "edit", icon: "arrowDown", keys: "Ctrl+PgDown", options: [LAYER] },
  layerStep: { title: "Next layer", hint: "The layer above, below or before", kind: "view", icon: "layers", keys: "PgUp, PgDown, ;", options: [{ name: "by", type: "number", doc: "1: above, -1: below, 0: the one active before", required: true }] },
  layerFromSelection: { title: "Selection to layer", hint: "Copied or cut to a new layer", kind: "edit", icon: "copyPlus", keys: "Ctrl+Alt+J, Ctrl+Shift+J", options: [{ name: "cut", type: "boolean", doc: "cut (default: copy)" }] },
  flatten: { title: "Flatten image", hint: "All layers into one", kind: "edit", icon: "layers", keys: "Ctrl+Shift+E" },
  layerBlendNew: { title: "Layer with blending", hint: "A new layer in a mode", kind: "edit", icon: "squarePlus", options: [{ name: "blend", type: "text", doc: "normal, multiply, erase…", required: true }] },
  transform: {
    title: "Transform layer", hint: "Its pixels, or the selected ones, reshaped", kind: "edit", icon: "scaling", keys: "Ctrl+T, then drag",
    options: [LAYER, { name: "matrix", type: "json", doc: "[a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f (default: the Transform tool's)" }],
  },
  transformOptions: {
    title: "Transform tool options", hint: "Mode, place, turn, scale, shear, flips", kind: "view", icon: "scaling",
    options: [
      { name: "mode", type: "choice", doc: "free, perspective (the free transform so far becomes its start), warp, cage, liquify or mesh (these start again)", choices: ["free", "perspective", "warp", "cage", "liquify", "mesh"] },
      { name: "meshColumns", type: "number", doc: "the mesh's patches across (its shape kept)", min: 1, max: 999 }, { name: "meshRows", type: "number", doc: "the mesh's patches down (its shape kept)", min: 1, max: 999 },
      { name: "meshShowHandles", type: "boolean", doc: "the mesh's handles shown and draggable" }, { name: "meshSymmetrical", type: "boolean", doc: "a mesh handle turns its opposite with it" },
      { name: "meshScaleHandles", type: "boolean", doc: "a moved mesh node scales its curves' handles" },
      { name: "liquifyMode", type: "choice", doc: "what the Liquify brush does", choices: ["move", "rotate", "scale", "offset", "undo"] },
      { name: "size", type: "number", doc: "the Liquify brush's size, px", min: 5, max: 1000 }, { name: "amount", type: "number", doc: "the Liquify brush's amount (Undo: at most 1)", min: 0, max: 5 },
      { name: "spacing", type: "number", doc: "between the Liquify brush's dabs, times a third of its size", min: 0, max: 3 }, { name: "flow", type: "number", doc: "Wash: how fast it reaches its limit", min: 0, max: 1 },
      { name: "sizePressure", type: "boolean", doc: "the Liquify size follows pen pressure" }, { name: "amountPressure", type: "boolean", doc: "the Liquify amount follows pen pressure" },
      { name: "reverse", type: "boolean", doc: "the Liquify brush works the other way" }, { name: "wash", type: "boolean", doc: "Wash, not Build Up" },
      { name: "cageEdit", type: "boolean", doc: "true: place the cage's points; false: bend with them (three points first)" },
      { name: "granularity", type: "number", doc: "the cage's grid step when kept: 4, 8, 16 or 32 px" }, { name: "previewGranularity", type: "number", doc: "the cage's grid step while dragging: 4, 8, 16 or 32 px" },
      { name: "warpType", type: "choice", doc: "how warp points pull", choices: ["affine", "rigid", "similitude"] }, { name: "alpha", type: "number", doc: "Anchor Strength", min: 0, max: 10 },
      { name: "custom", type: "boolean", doc: "warp points placed by clicking, not a grid" }, { name: "density", type: "number", doc: "warp grid points per side", min: 2, max: 30 },
      { name: "x", type: "number", doc: "the pivot's place across, px" }, { name: "y", type: "number", doc: "the pivot's place down, px" },
      { name: "rotation", type: "number", doc: "degrees, clockwise" }, { name: "rotationX", type: "number", doc: "turn about X, degrees" }, { name: "rotationY", type: "number", doc: "turn about Y, degrees" }, { name: "camera", type: "number", doc: "the camera's height over the picture, px (the turns about X and Y)", min: 1, max: 20000 }, { name: "width", type: "number", doc: "horizontal scale, %" }, { name: "height", type: "number", doc: "vertical scale, %" },
      { name: "shearX", type: "number", doc: "horizontal shear, %", min: -500, max: 500 }, { name: "shearY", type: "number", doc: "vertical shear, %", min: -500, max: 500 },
      { name: "keepAspect", type: "boolean", doc: "scale keeps its ratio" }, { name: "aroundPivot", type: "boolean", doc: "transform around the pivot point (Alt)" },
      { name: "pivot", type: "number", doc: "the pivot on the box: 0 right, then anticlockwise to 7, 8 the centre", min: 0, max: 8 },
      { name: "flip", type: "choice", doc: "mirror horizontally or vertically", choices: ["x", "y"] }, { name: "turn", type: "choice", doc: "a quarter turn", choices: ["cw", "ccw"] },
    ],
  },
  transformApply: { title: "Apply transform", hint: "The Transform tool's change kept", kind: "edit", icon: "check", keys: "Enter" },
  transformReset: { title: "Reset transform", hint: "Back to how it was", kind: "view", icon: "rotateCcw", keys: "Esc" },
  transformWarpClear: { title: "Clear Points", hint: "Warp points removed, to place again", kind: "view", icon: "trash" },
  transformWarpLock: { title: "Lock Points", hint: "Placed warp points kept, or placed again", kind: "view", icon: "lock" },
  layerShift: { title: "Move layer", hint: "Its pixels, or the selected ones", kind: "edit", icon: "move", keys: "T, then drag", options: [LAYER, { name: "dx", type: "number", doc: "px to the right", required: true }, { name: "dy", type: "number", doc: "px down", required: true }] },
  layerKind: {
    title: "Layer of kind", hint: "Fill, filter, clone, file or vector layer", kind: "edit", icon: "squarePlus",
    options: [{ name: "kind", type: "choice", doc: "fill, filter, clone, file or vector", choices: ["fill", "filter", "clone", "file", "vector"], required: true }, { name: "fill", type: "colour", doc: "a fill layer's colour" }, { name: "gen", type: "json", doc: "a fill layer's generator: {id: \"gen:gradient\", \"gen:multigrid\", \"gen:pattern\", \"gen:screentone\" or \"gen:simplex_noise\", values: its settings, as the generator's rows name them}" }, { name: "filter", type: "json", doc: 'a filter layer\'s filter: {"id":"levels","values":{…}}' }, { name: "source", type: "text", doc: "the layer a clone layer shows" }, { name: "file", type: "text", doc: "a file layer's picture (its library item)" }, { name: "name", type: "text", doc: "its name" }, { name: "props", type: "boolean", doc: "open its properties once made (Cancel takes it away)" }, { name: "pick", type: "boolean", doc: "a file layer: choose its picture first" }],
  },
  layersMove: { title: "Move layers", hint: "To another place, or into a group", kind: "edit", icon: "arrowUpDown", options: [{ name: "ids", type: "json", doc: "the layers' ids", required: true }, { name: "target", type: "text", doc: "the layer they go next to, or the group they go into", required: true }, { name: "where", type: "choice", doc: "above, below or into", choices: ["above", "below", "into"], required: true }] },
  layersView: { title: "Layers panel view", hint: "Picture size, indent, blending info, boxes", kind: "view", icon: "slidersHorizontal", options: [{ name: "thumb", type: "number", doc: "the layers' pictures, px", min: 20, max: 80 }, { name: "indent", type: "number", doc: "a group's indent, % of a row's picture", min: 20, max: 100 }, { name: "info", type: "choice", doc: "a layer's opacity and mode beside its name: none, simple (what changed), balanced (both when either changed), detailed (always)", choices: ["none", "simple", "balanced", "detailed"] }, { name: "infoOpacity", type: "number", doc: "that text's opacity, %", min: 55, max: 100 }, { name: "inline", type: "boolean", doc: "that text on the name's line" }, { name: "checkboxes", type: "boolean", doc: "a box on each row that picks it" }] },
  vectorLayerNew: { title: "Add Vector Layer", hint: "Its items made with the app's own tools", kind: "edit", icon: "shapes", keys: "Shift+Insert", options: [{ name: "name", type: "text", doc: "its name" }] },
  vectorItems: {
    title: "Vector items", hint: "The items as the tools left them", kind: "edit", icon: "shapes",
    options: [LAYER, { name: "items", type: "json", doc: "the items, as the app keeps them (a list)", required: true }, { name: "title", type: "text", doc: "the undo step's name" }],
  },
  layerGroupNew: { title: "New group", hint: "An empty group above the active layer", kind: "edit", icon: "group" },
  maskNew: {
    title: "New mask", hint: "On the active layer", kind: "edit", icon: "squareStack",
    options: [{ name: "mask", type: "choice", doc: "transparency, filter, colorize, overlay, transform or selection", choices: ["transparency", "filter", "colorize", "overlay", "transform", "selection"], required: true }, { name: "fill", type: "colour", doc: "a colour overlay's colour" }, { name: "filter", type: "json", doc: "a filter mask's filter" }, { name: "name", type: "text", doc: "its name" }, { name: "transform", type: "json", doc: '{"dx","dy","sx","sy","angle"}' }, { name: "props", type: "boolean", doc: "open its properties once made (Cancel takes it away)" }],
  },
  layerConvert: { title: "Convert layer", hint: "To a paint layer, or a mask", kind: "edit", icon: "replace", options: [LAYER, { name: "to", type: "choice", doc: "paint, transparency, filter or selection", choices: ["paint", "transparency", "filter", "selection"], required: true }, { name: "filter", type: "json", doc: "the filter mask's filter" }] },
  splitAlpha: { title: "Split alpha", hint: "Transparency into a mask, or back", kind: "edit", icon: "droplets", options: [LAYER, { name: "how", type: "choice", doc: "intoMask or write", choices: ["intoMask", "write"], required: true }] },
  clippingGroup: { title: "Quick clipping group", hint: "Grouped with a layer that paints only on it", kind: "edit", icon: "group", keys: "Ctrl+Shift+G", options: [LAYER] },
  layerClipCut: { title: "Cut layer", hint: "The picked layers, to paste", kind: "edit", icon: "scissors" },
  layerClipCopy: { title: "Copy layer", hint: "The picked layers, to paste", kind: "view", icon: "clipboardCopy" },
  layerClipPaste: { title: "Paste layer", hint: "The cut or copied layers, above", kind: "edit", icon: "clipboardPaste" },
  newFromVisible: { title: "Layer from visible", hint: "What shows, as one new layer", kind: "edit", icon: "copyPlus" },
  flattenLayer: { title: "Flatten layer", hint: "A group or masked layer, as one", kind: "edit", icon: "layers", options: [LAYER] },
  layersPick: { title: "Select layers", hint: "All, shown, hidden, locked or unlocked", kind: "view", icon: "listChecks", options: [{ name: "which", type: "choice", doc: "all, visible, invisible, locked or unlocked", choices: ["all", "visible", "invisible", "locked", "unlocked"], required: true }] },
  layersToggle: { title: "Toggle picked layers", hint: "Shown, locked, inherit alpha or alpha lock", kind: "edit", icon: "eye", options: [{ name: "what", type: "choice", doc: "visible, locked, inherit or alphaLock", choices: ["visible", "locked", "inherit", "alphaLock"], required: true }] },
  isolate: { title: "Isolate layer", hint: "Only the active layer or group shows", kind: "view", icon: "scanEye", options: [{ name: "group", type: "boolean", doc: "its group (default: the layer)" }, { name: "on", type: "boolean", doc: "on or off (default: the other)" }] },
  layerProperties: { title: "Layer properties", hint: "Its name, kind's settings, opacity and blend", kind: "view", icon: "slidersHorizontal", keys: "F3", options: [LAYER] },
  layerStyle: {
    title: "Layer style", hint: "Shadows, glows and overlays from its shape", kind: "edit", icon: "sparkles",
    options: [LAYER, { name: "style", type: "json", doc: 'the style: {"on":true,"dropShadow":{"on":true,"distance":21,…},…} (each effect\'s values, any left out at their defaults)' }, { name: "ask", type: "boolean", doc: "open the Layer Styles window instead" }],
  },
  layerStyleNew: { title: "New style", hint: "This style kept among the saved styles", kind: "file", icon: "bookmarkPlus", options: [{ name: "name", type: "text", doc: "its name (asked when left out)" }, { name: "style", type: "json", doc: "the style (default: the active layer's)" }] },
  layerStylesImport: { title: "Import styles", hint: "Layer style libraries into resources", kind: "file", icon: "arrowDownToLine", words: "asl layer styles library resources load" },
  layerStyleExport: { title: "Export style", hint: "This style as a library file", kind: "file", icon: "download", options: [{ name: "name", type: "text", doc: "its name and the file's (asked when left out)" }, { name: "style", type: "json", doc: "the style (default: the active layer's)" }] },
  layerStyleCopy: { title: "Copy layer style", hint: "Its style, to paste on another layer", kind: "view", icon: "clipboardCopy" },
  layerStylePaste: { title: "Paste layer style", hint: "The copied style on the active layer", kind: "edit", icon: "clipboardPaste", options: [LAYER] },
  layerPick: { title: "Pick layer", hint: "The layer to paint on", kind: "view", icon: "layers", options: [{ ...LAYER, required: true }] },
  layerSet: {
    title: "Layer settings", hint: "Name, shown, locks, opacity, blend", kind: "edit", icon: "slidersHorizontal",
    options: [LAYER, { name: "name", type: "text", doc: "its name" }, { name: "visible", type: "boolean", doc: "shown" }, { name: "locked", type: "boolean", doc: "locked" }, { name: "alphaLock", type: "boolean", doc: "paint only where it has paint" }, { name: "opacity", type: "number", doc: "0 to 1", min: 0, max: 1 }, { name: "blend", type: "text", doc: "normal, multiply, screen, overlay…" }, { name: "inherit", type: "boolean", doc: "inherit alpha: shown only where the layers under it have paint" }, { name: "label", type: "number", doc: "colour label 0 (none) to 8", min: 0, max: 8 }, { name: "fill", type: "colour", doc: "a fill layer's or colour overlay's colour" }, { name: "gen", type: "json", doc: "a fill layer's generator: {id: \"gen:gradient\", \"gen:multigrid\", \"gen:pattern\", \"gen:screentone\" or \"gen:simplex_noise\", values: its settings, as the generator's rows name them}; null: its colour again" }, { name: "filter", type: "json", doc: "a filter layer's or mask's filter" }, { name: "source", type: "text", doc: "the layer a clone shows" }, { name: "file", type: "text", doc: "a file layer's picture" }, { name: "passThrough", type: "boolean", doc: "a group drawn with what is under it" }, { name: "channels", type: "json", doc: "its active channels, [red, green, blue, alpha], each true or false (a channel off keeps what is under it)" }, { name: "transform", type: "json", doc: "a transform mask's move, scale and turn" }],
  },
  // the selection
  select: {
    title: "Select shape", hint: "A rectangle, ellipse, polygon or freehand", kind: "edit", icon: "boxSelect",
    options: [{ name: "shape", type: "json", doc: '{"kind":"rect"|"ellipse","x","y","w","h","angle","rx","ry"} or {"kind":"lasso"|"polygon","points":[[x,y],…]} or {"kind":"bezier","nodes":[…]} or {"kind":"magnetic","points":[[x,y],…]}', required: true }, MODE],
  },
  selectOpaque: { title: "Select opaque", hint: "Where the layer has paint", kind: "edit", icon: "wandSparkles", keys: "Ctrl+click a layer", options: [LAYER, MODE] },
  selectAll: { title: "Select all", hint: "The whole painting", kind: "edit", icon: "selectAll", keys: "Ctrl+A" },
  selectNone: { title: "Deselect", hint: "Paint anywhere again", kind: "edit", icon: "circleSlash", keys: "Ctrl+Shift+A" },
  selectInvert: { title: "Invert selection", hint: "What was not selected", kind: "edit", icon: "arrowLeftRight", keys: "Ctrl+Shift+I" },
  selectContiguous: { title: "Contiguous selection", hint: "The region like the clicked pixel", kind: "edit", icon: "wandSparkles", options: [{ name: "x", type: "number", doc: "px from the left", required: true }, { name: "y", type: "number", doc: "px from the top", required: true }, MODE] },
  selectSimilar: { title: "Similar colour selection", hint: "Every pixel of the clicked colour", kind: "edit", icon: "droplets", options: [{ name: "x", type: "number", doc: "px from the left", required: true }, { name: "y", type: "number", doc: "px from the top", required: true }, MODE] },
  selectOptions: {
    title: "Selection tool options", hint: "Adjustments, reference, threshold", kind: "view", icon: "slidersHorizontal",
    options: [{ name: "tool", type: "choice", doc: "the selection tool", choices: ["rect", "ellipse", "polygonal", "lasso", "contiguous", "similar", "bezierSelect", "magnetic"], required: true }, { name: "antiAlias", type: "boolean", doc: "smooth edges" }, { name: "grow", type: "number", doc: "grow (or shrink, below 0) px", min: -400, max: 400 }, { name: "stopAtDarkest", type: "boolean", doc: "grow only to the darkest and most opaque pixels" }, { name: "feather", type: "number", doc: "px", min: 0, max: 400 }, { name: "reference", type: "choice", doc: "regions from the active layer, all layers or colour-labeled layers", choices: ["current", "all", "labeled"] }, { name: "labels", type: "json", doc: "colour labels 1 to 8: [1,3]" }, { name: "region", type: "choice", doc: "contiguous: like the clicked pixel, or up to a boundary colour", choices: ["flood", "boundary"] }, { name: "boundary", type: "colour", doc: "the boundary colour" }, { name: "threshold", type: "number", doc: "1 to 100", min: 1, max: 100 }, { name: "spread", type: "number", doc: "0 to 100", min: 0, max: 100 }, { name: "closeGap", type: "number", doc: "px, 0 to 32", min: 0, max: 32 }, { name: "selectionBoundary", type: "boolean", doc: "the selection there as a boundary" }],
  },
  splitAlphaSave: { title: "Save merged", hint: "Its layer with the mask as alpha, as a PNG", kind: "file", icon: "save", options: [LAYER] },
  layerSaveImage: { title: "Save layer", hint: "As a PNG picture in the Library", kind: "file", icon: "save", options: [LAYER] },
  layerImport: {
    title: "Import layer", hint: "A library picture as a layer or mask", kind: "edit", icon: "imagePlus",
    options: [
      { name: "as", type: "choice", doc: "paint (default), transparency, filter or selection: a paint layer or a mask of the active layer", choices: ["paint", "transparency", "filter", "selection"] },
      { name: "file", type: "text", doc: "the library picture's hash (default: chosen in a list)" },
      { name: "name", type: "text", doc: "the new layer's name (default: the file's name)" },
    ],
  },
  docExport: {
    title: "Export", hint: "The picture as a PNG, JPEG or WebP file", kind: "file", icon: "imageDown",
    options: [
      { name: "type", type: "choice", doc: "the file type (default png)", choices: ["png", "jpeg", "webp"] },
      { name: "quality", type: "number", doc: "JPEG and WebP quality, 0 to 100 (default 80)", min: 0, max: 100 },
      { name: "background", type: "text", doc: "what transparency is filled with (a JPEG, or alpha false), #rrggbb (default white)" },
      { name: "name", type: "text", doc: "the file's name (default: the painting's)" },
      { name: "alpha", type: "boolean", doc: "PNG and WebP: keep the transparency (default true); false fills it with the background" },
      { name: "width", type: "number", doc: "the picture's width in px, scaled after it is flattened (default the painting's)", min: 1, max: 90000 },
      { name: "height", type: "number", doc: "the picture's height in px (default the painting's)", min: 1, max: 90000 },
      { name: "filter", type: "text", doc: "the scaling filter's id, as Scale Image's (default Bicubic)" },
      { name: "resolution", type: "number", doc: "PNG: pixels per inch kept in the file", min: 1, max: 10000 },
      { name: "alsoSave", type: "boolean", doc: "the painting saved too, with its layers" },
      ASK,
    ],
  },
  selectToShape: { title: "Convert to shape", hint: "The selection's outline as a vector shape", kind: "edit", icon: "shapes" },
  layerToFile: { title: "To file layer", hint: "Saved as a picture it then shows", kind: "edit", icon: "fileImage", options: [LAYER, { name: "file", type: "text", doc: "the library picture it shows (default: the layer saved as a PNG first)" }] },
  layerInfo: {
    title: "Edit metadata", hint: "The layer's creator, rights, title and more", kind: "edit", icon: "info",
    options: [LAYER, ...(["creator", "publisher", "rights", "date", "title", "description"] as const).map((name) => ({ name, type: "text" as const, doc: `its ${name} (empty: none)` })), ASK],
  },
  vectorSaveSvg: { title: "Save as SVG", hint: "A vector layer's shapes as an SVG", kind: "file", icon: "save", options: [LAYER] },
  groupsSave: {
    title: "Save group layers", hint: "Each group as a picture file", kind: "file", icon: "save",
    options: [
      { name: "name", type: "text", doc: "the files' first part (default: the painting's name)" },
      { name: "invisible", type: "boolean", doc: "Convert Invisible Groups (default false)" },
      { name: "topOnly", type: "boolean", doc: "Export Only Toplevel Groups (default true)" },
      ASK,
    ],
  },
  clonesArray: {
    title: "Clones array", hint: "Clones of the layer in a grid", kind: "edit", icon: "copy",
    options: [
      LAYER,
      { name: "negCols", type: "number", doc: "columns before it (default 0)", min: 0, max: 99 },
      { name: "posCols", type: "number", doc: "columns, it included (default 2)", min: 1, max: 99 },
      { name: "negRows", type: "number", doc: "rows before it (default 0)", min: 0, max: 99 },
      { name: "posRows", type: "number", doc: "rows, it included (default 2)", min: 1, max: 99 },
      { name: "colX", type: "number", doc: "a column's step, px across (default: the layer's width)", min: -10000, max: 10000 },
      { name: "colY", type: "number", doc: "a column's step, px down", min: -10000, max: 10000 },
      { name: "rowX", type: "number", doc: "a row's step, px across", min: -10000, max: 10000 },
      { name: "rowY", type: "number", doc: "a row's step, px down (default: the layer's height)", min: -10000, max: 10000 },
      { name: "columnsFirst", type: "boolean", doc: "Column Preference: which clones go in the + group" },
      ASK,
    ],
  },
  layerSplit: {
    title: "Split layer", hint: "A layer or mask for each colour", kind: "edit", icon: "layers",
    options: [
      LAYER,
      { name: "masks", type: "boolean", doc: "local selection masks on it, not layers" },
      { name: "fuzziness", type: "number", doc: "how near a colour counts as the same, 0 to 200 (default 20)", min: 0, max: 200 },
      { name: "group", type: "boolean", doc: "the new layers in a group (default true)" },
      { name: "separate", type: "boolean", doc: "each new layer in a group of its own" },
      { name: "alphaLock", type: "boolean", doc: "each new layer alpha-locked (default true)" },
      { name: "hideOriginal", type: "boolean", doc: "the layer hidden" },
      { name: "sort", type: "boolean", doc: "fewest pixels on top (default true)" },
      { name: "disregardOpacity", type: "boolean", doc: "opacity left out of the match (default true)" },
      ASK,
    ],
  },
  selectColorRange: {
    title: "Color range", hint: "Where the layer has a kind of colour", kind: "edit", icon: "droplets",
    options: [
      { name: "range", type: "choice", doc: "reds, yellows, greens, cyans, blues, magentas, highlights, midtones or shadows (default: reds)", choices: ["reds", "yellows", "greens", "cyans", "blues", "magentas", "highlights", "midtones", "shadows"] },
      { name: "fuzziness", type: "number", doc: "how near, 0 to 200 (default 100)", min: 0, max: 200 },
      { name: "invert", type: "boolean", doc: "what does not match" },
      { name: "mode", type: "choice", doc: "add (default) or subtract", choices: ["add", "subtract"] },
      ASK,
    ],
  },
  selectGlobalMask: { title: "Global selection mask", hint: "The selection as a row in Layers", kind: "view", icon: "boxSelect", options: [{ name: "on", type: "boolean", doc: "shown or hidden (default: the other)" }] },
  selectMaskEdit: { title: "Paint the selection", hint: "Brush strokes paint the selection", kind: "view", icon: "boxSelect", options: [] },
  selectDisplay: { title: "Display selection", hint: "The selection's outline shown or hidden", kind: "view", icon: "eye", keys: "Ctrl+H", options: [{ name: "on", type: "boolean", doc: "shown or hidden (default: the other)" }] },
  selectScale: {
    title: "Scale selection", hint: "Its box to a new size", kind: "edit", icon: "imageUpscale",
    options: [{ name: "width", type: "number", doc: "px", min: 1, max: 100000 }, { name: "height", type: "number", doc: "px", min: 1, max: 100000 }, { name: "filter", type: "choice", doc: "how pixels are made (default: Bicubic)", choices: ["NearestNeighbor", "Hermite", "Bicubic", "Bilinear", "Bell", "BSpline", "Lanczos3", "Mitchell"] }, ASK],
  },
  selectFeather: { title: "Feather selection", hint: "Its edge softened", kind: "edit", icon: "feather", keys: "Shift+F6", options: [RADIUS("feather radius"), ASK] },
  selectGrow: { title: "Grow selection", hint: "Wider all round", kind: "edit", icon: "scaling", options: [RADIUS("grow by"), ASK] },
  selectShrink: { title: "Shrink selection", hint: "Narrower all round", kind: "edit", icon: "shrink", options: [RADIUS("shrink by"), { name: "fromBorder", type: "boolean", doc: "shrink from the painting's edge too (default: true)" }, ASK] },
  selectBorder: { title: "Border selection", hint: "A band round its edge", kind: "edit", icon: "frame", options: [RADIUS("border width"), { name: "antialiasing", type: "boolean", doc: "its outer side softened (widths over 1)" }, ASK] },
  selectSmooth: { title: "Smooth selection", hint: "Its edge smoothed", kind: "edit", icon: "waves" },
  filter: {
    title: "Apply filter", hint: "On the active layer, or what is selected", kind: "edit", icon: "slidersHorizontal",
    words: "adjust invert desaturate hue saturation value levels curves colour balance brightness contrast threshold posterize blur unsharp sharpen",
    options: [LAYER, { name: "filter", type: "text", doc: "the filter, by the original's id (levels, hsvadjustment, perchannel, gaussian blur…)", required: true }, { name: "values", type: "json", doc: 'its settings by key, as the original keeps them (default: its defaults)' }, { name: "ask", type: "boolean", doc: "its window first, with a preview (a filter with nothing to set runs at once)" }],
  },
  filterAgain: { title: "Apply filter again", hint: "The last filter again, or with its window", kind: "edit", icon: "repeat", keys: "Ctrl+F", options: [{ name: "ask", type: "boolean", doc: "its window first, with the last settings" }] },
  crop: {
    title: "Crop", hint: "The image or the layer cut to the rectangle", kind: "edit", icon: "crop",
    options: [{ name: "x", type: "number", doc: "the rectangle's left, px (default: the Crop tool's rectangle)" }, { name: "y", type: "number", doc: "its top, px" }, { name: "width", type: "number", doc: "px", min: 1, max: 8192 }, { name: "height", type: "number", doc: "px", min: 1, max: 8192 }, { name: "type", type: "choice", doc: "image or the active layer (default: Applies to)", choices: ["image", "layer"] }],
  },
  cropOptions: {
    title: "Crop tool options", hint: "Rectangle, locks, center, grow, decoration", kind: "view", icon: "crop",
    options: [{ name: "x", type: "number", doc: "the rectangle's left, px", min: -30000, max: 30000 }, { name: "y", type: "number", doc: "its top, px", min: -30000, max: 30000 }, { name: "width", type: "number", doc: "px", min: 0, max: 30000 }, { name: "height", type: "number", doc: "px", min: 0, max: 30000 }, { name: "ratio", type: "number", doc: "width over height", min: 0, max: 99.99 }, { name: "lockWidth", type: "boolean", doc: "a fixed width" }, { name: "lockHeight", type: "boolean", doc: "a fixed height" }, { name: "lockRatio", type: "boolean", doc: "a fixed ratio" }, { name: "center", type: "boolean", doc: "resized about its middle" }, { name: "grow", type: "boolean", doc: "may go past the image's edges" }, { name: "type", type: "choice", doc: "what a crop applies to", choices: ["image", "layer"] }, { name: "decoration", type: "choice", doc: "the guides over it", choices: ["none", "thirds", "fifths", "passport", "crosshair"] }, { name: "resume", type: "boolean", doc: "the last crop undone to change it (else the whole image)" }],
  },
  cropToSelection: { title: "Crop to selection", hint: "The painting cut to the selection's box", kind: "edit", icon: "crop" },
  selectionBar: { title: "Selection bar", hint: "Buttons by the selection, or at the bottom", kind: "view", icon: "boxSelect", options: [{ name: "on", type: "boolean", doc: "shown while there is a selection" }, { name: "pin", type: "boolean", doc: "kept at the bottom of the view" }, { name: "dx", type: "number", doc: "moved right of its place, px" }, { name: "dy", type: "number", doc: "moved down from its place, px" }] },
  reselect: { title: "Reselect", hint: "The selection let go last", kind: "edit", icon: "boxSelect", keys: "Ctrl+Shift+D" },
  // the view
  rotateLeft: { title: "Turn view left", hint: "15° (the painting is not changed)", kind: "view", icon: "rotateCcw", keys: "4" },
  rotateRight: { title: "Turn view right", hint: "15° (the painting is not changed)", kind: "view", icon: "rotateCwSquare", keys: "6" },
  rotateReset: { title: "Straighten view", hint: "Back to upright", kind: "view", icon: "straighten", keys: "5" },
  mirror: {
    title: "Mirror view", hint: "To check the drawing with fresh eyes", kind: "view", icon: "mirrorView", keys: "M (Alt+M: around the cursor)",
    options: [{ name: "around", type: "choice", doc: "what stays in place: view (its middle), cursor (the point under it) or canvas (the painting's middle)", choices: ["view", "cursor", "canvas"] }],
  },
  printSize: { title: "View print size", hint: "Zoom 100% is its printed size", kind: "view", icon: "printSize", options: [{ name: "on", type: "boolean", doc: "on or off (default: the other)" }] },
  refreshCanvas: { title: "Refresh canvas", hint: "The painting drawn again in full", kind: "view", icon: "refreshView" },
  sessions: { title: "Session manager", hint: "Sets of open paintings, by name", kind: "file", icon: "sessions", options: [] },
  sessionSave: { title: "Save session", hint: "The open paintings under a name", kind: "file", icon: "sessions", options: [{ name: "name", type: "text", doc: "the session's name (one of that name is replaced)", required: true }] },
  sessionOpen: { title: "Switch session", hint: "Close the paintings, open the session's", kind: "file", icon: "sessions", options: [{ name: "name", type: "text", doc: "the session's name", required: true }] },
  sessionRename: { title: "Rename session", hint: "A session's new name", kind: "file", icon: "rename", options: [{ name: "name", type: "text", doc: "its name now", required: true }, { name: "to", type: "text", doc: "its new name", required: true }] },
  sessionDelete: { title: "Delete session", hint: "The list only: paintings stay", kind: "file", icon: "trash", options: [{ name: "name", type: "text", doc: "the session's name", required: true }] },
  recentClear: { title: "Clear recent", hint: "Empty File › Open Recent", kind: "file", icon: "listX", options: [] },
  docReload: { title: "Reload painting", hint: "As last saved; changes dropped", kind: "file", icon: "reloadFile", options: [{ name: "discard", type: "boolean", doc: "its changes dropped without asking" }] },
  docOpenCopy: { title: "Open as untitled", hint: "A saved painting as a new one", kind: "file", icon: "openAsNew", options: [{ name: "hash", type: "text", doc: "the library item (default: chosen in a list)" }, { name: "templates", type: "boolean", doc: "the list shows only templates (New From Template)" }] },
  docTemplate: { title: "Create template", hint: "The painting kept as a starting point", kind: "file", icon: "templateFile", options: [{ name: "name", type: "text", doc: "the template's name (default: asked)" }] },
  viewReset: { title: "Reset display", hint: "Upright, not mirrored, all in view", kind: "view", icon: "straighten" },
  fit: { title: "Fit to window", hint: "The whole painting in view", kind: "view", icon: "maximize", keys: "0" },
  viewAngle: { title: "View angle", hint: "The view turned to an angle, or flipped", kind: "view", icon: "rotateCcw", options: [{ name: "degrees", type: "number", doc: "-360 to 360, clockwise", min: -360, max: 360 }, { name: "flip", type: "choice", doc: "horizontal, vertical or both: the angle flipped", choices: ["horizontal", "vertical", "both"] }] },
  viewZoom: { title: "View zoom", hint: "A zoom level, or the painting fitted", kind: "view", icon: "search", options: [{ name: "percent", type: "number", doc: "1 to 3200", min: 1, max: 3200 }, { name: "fit", type: "choice", doc: "page, width or height", choices: ["page", "width", "height"] }] },
  actualSize: { title: "Actual pixels", hint: "100 %: one pixel each", kind: "view", icon: "imageUpscale", keys: "1" },
  zoomIn: { title: "Zoom in", hint: "Closer", kind: "view", icon: "plus", keys: "+" },
  zoomOut: { title: "Zoom out", hint: "Further", kind: "view", icon: "minus", keys: "-" },
  magneticOptions: {
    title: "Magnetic options", hint: "How it finds the edges", kind: "view", icon: "magnet",
    options: [{ name: "filterRadius", type: "number", doc: "2.5 to 100: how blurred the edges it looks for", min: 2.5, max: 100 }, { name: "threshold", type: "number", doc: "1 to 255: how strong an edge an anchor needs", min: 1, max: 255 }, { name: "searchRadius", type: "number", doc: "20 to 200 px searched round the line", min: 20, max: 200 }, { name: "anchorGap", type: "number", doc: "20 to 200 px between anchors laid while dragging", min: 20, max: 200 }],
  },
  magneticComplete: { title: "Complete selection", hint: "The magnetic path selected", kind: "edit", icon: "check", keys: "Enter" },
  magneticDiscard: { title: "Discard selection", hint: "The magnetic path let go", kind: "view", icon: "x", keys: "Esc" },
  dynaOptions: {
    title: "Dynamic brush options", hint: "How heavy its weight is, and its drag", kind: "view", icon: "spline",
    options: [{ name: "mass", type: "number", doc: "0 to 1", min: 0, max: 1 }, { name: "drag", type: "number", doc: "0 to 1", min: 0, max: 1 }],
  },
  multibrushOptions: {
    title: "Multibrush options", hint: "How its copies of a stroke are laid", kind: "view", icon: "snowflake",
    options: [
      { name: "type", type: "choice", doc: "symmetry, mirror, translate, snowflake, copy (Copy Translate) or intervals (Copy Translate at Intervals)", choices: ["symmetry", "mirror", "translate", "snowflake", "copy", "intervals"] },
      { name: "count", type: "number", doc: "brushes, 1 to 50", min: 1, max: 50 },
      { name: "angle", type: "number", doc: "the axes' turn, 0 to 90°", min: 0, max: 90 },
      { name: "horizontal", type: "boolean", doc: "mirror across the up-down axis" },
      { name: "vertical", type: "boolean", doc: "mirror across the left-right axis" },
      { name: "radius", type: "number", doc: "translate's radius, px", min: 0, max: 200 },
      { name: "intervalX", type: "number", doc: "px", min: 0, max: 2000 },
      { name: "intervalY", type: "number", doc: "px", min: 0, max: 2000 },
      { name: "intervalLinked", type: "boolean", doc: "the two intervals kept in proportion" },
      { name: "showOrigin", type: "boolean", doc: "the origin and its axes shown" },
    ],
  },
  multibrushOrigin: {
    title: "Move origin", hint: "Its copies laid round another point", kind: "view", icon: "move",
    options: [{ name: "x", type: "number", doc: "painting px" }, { name: "y", type: "number", doc: "painting px" }, { name: "pick", type: "boolean", doc: "the next press places it (default: on or off in turn)" }],
  },
  multibrushOriginReset: { title: "Reset origin", hint: "The origin back to the middle", kind: "view", icon: "rotateCcw" },
  multibrushAdd: {
    title: "Add subbrushes", hint: "Copy Translate: a copy at each point clicked", kind: "view", icon: "plus",
    options: [{ name: "x", type: "number", doc: "a point, painting px" }, { name: "y", type: "number", doc: "a point, painting px" }, { name: "on", type: "boolean", doc: "clicks add points (default: on or off in turn)" }],
  },
  multibrushRemoveAll: { title: "Remove all subbrushes", hint: "Copy Translate's points let go", kind: "view", icon: "trash" },
  measure: {
    title: "Measure", hint: "A line's length and its angle", kind: "view", icon: "rulerIcon",
    options: [{ name: "x0", type: "number", doc: "where the line starts, painting px", required: true }, { name: "y0", type: "number", doc: "where it starts", required: true }, { name: "x1", type: "number", doc: "where it ends", required: true }, { name: "y1", type: "number", doc: "where it ends", required: true }, { name: "base", type: "json", doc: "[x, y]: the line the angle is measured from (across, at first)" }],
  },
  zoomTool: {
    title: "Zoom tool", hint: "In on a box dragged, or a level in or out", kind: "view", icon: "zoomIn",
    options: [{ name: "x0", type: "number", doc: "where the drag began, painting px", required: true }, { name: "y0", type: "number", doc: "where the drag began", required: true }, { name: "x1", type: "number", doc: "where it ended" }, { name: "y1", type: "number", doc: "where it ended" }, { name: "out", type: "boolean", doc: "a level out at the box's middle" }],
  },
  zoomMode: { title: "Zoom tool mode", hint: "The Zoom tool zooms in or out", kind: "view", icon: "zoomIn", options: [{ name: "mode", type: "choice", doc: "in or out", choices: ["in", "out"], required: true }] },
  quick: { title: "Quick key", hint: "A pie, dial or held key, pressed or let go", kind: "view", icon: "tabShortcuts", keys: "Settings > Shortcuts", options: [{ name: "id", type: "text", doc: "its id: pie.brushes, cycle.opacity, track.sizeOpacity, dock.layers…", required: true }, { name: "down", type: "boolean", doc: "pressed (true) or let go (false); default: pressed and let go" }] },
  // the Edit menu
  editCut: { title: "Cut", hint: "The selected pixels, or the picked layers", kind: "paint", icon: "scissors", keys: "Ctrl+X", options: [{ name: "sharp", type: "boolean", doc: "sharp: laid back over its place it leaves no seam (only with a selection)" }] },
  editCopy: { title: "Copy", hint: "The selected pixels, or the picked layers", kind: "view", icon: "clipboardCopy", keys: "Ctrl+C", options: [{ name: "sharp", type: "boolean", doc: "sharp (only with a selection)" }] },
  editCopyMerged: { title: "Copy merged", hint: "What shows, within the selection", kind: "view", icon: "copyPlus", keys: "Ctrl+Shift+C" },
  editPasteInto: { title: "Paste into layer", hint: "Placed with the Transform tool, then kept", kind: "edit", icon: "clipboardPaste", keys: "Ctrl+Shift+V" },
  editPaste: { title: "Paste", hint: "What was cut or copied, or a picture", kind: "edit", icon: "clipboardPaste", keys: "Ctrl+V", options: [{ name: "at", type: "boolean", doc: "centred on the pointer (Paste at Cursor)" }] },
  editPasteNew: { title: "Paste new image", hint: "What was cut or copied, as a new painting", kind: "edit", icon: "imagePlus", keys: "Ctrl+Shift+N" },
  sampleScreen: { title: "Sample screen colour", hint: "Foreground colour from the screen", kind: "view", icon: "pipette" },
  // the Image menu
  imageRotate: { title: "Rotate image", hint: "Turned by an angle; it grows to hold it", kind: "edit", icon: "iterationCw", options: [{ name: "angle", type: "number", doc: "degrees: right (clockwise) when more than 0, left when less", min: -360, max: 360 }, TARGET, ASK] },
  imageShear: { title: "Shear image", hint: "Slanted across, up and down, or both", kind: "edit", icon: "reshape", options: [{ name: "x", type: "number", doc: "shear angle X, whole degrees", min: -45, max: 45 }, { name: "y", type: "number", doc: "shear angle Y, whole degrees", min: -45, max: 45 }, TARGET, ASK] },
  imageMirror: { title: "Mirror image", hint: "Flipped across or up and down", kind: "edit", icon: "flipHorizontal", options: [{ name: "axis", type: "choice", doc: "horizontal (left and right swap) or vertical", choices: ["horizontal", "vertical"], required: true }, TARGET] },
  imageOffset: { title: "Offset image", hint: "Moved round: what leaves one edge comes back", kind: "edit", icon: "move", options: [{ name: "x", type: "number", doc: "px", min: -100000, max: 100000 }, { name: "y", type: "number", doc: "px", min: -100000, max: 100000 }, TARGET, ASK] },
  imageCanvasSize: { title: "Resize canvas", hint: "More or less room round the painting", kind: "edit", icon: "maximize", keys: "Ctrl+Alt+C", options: [{ name: "width", type: "number", doc: "px", min: 1, max: 8192 }, { name: "height", type: "number", doc: "px", min: 1, max: 8192 }, { name: "x", type: "number", doc: "where what is there goes, px from the left" }, { name: "y", type: "number", doc: "px from the top" }, ASK] },
  imageScale: { title: "Scale image", hint: "Every layer to a new size", kind: "edit", icon: "imageUpscale", keys: "Ctrl+Alt+I", options: [{ name: "width", type: "number", doc: "px", min: 1, max: 8192 }, { name: "height", type: "number", doc: "px", min: 1, max: 8192 }, { name: "resolution", type: "number", doc: "pixels per inch (default: as it is)", min: 0.01, max: 100000 }, { name: "filter", type: "choice", doc: "how pixels are made (default: as Auto picks)", choices: ["NearestNeighbor", "Hermite", "Bicubic", "Bilinear", "Bell", "BSpline", "Lanczos3", "Mitchell"] }, TARGET, ASK] },
  strokeSelection: {
    title: "Stroke selection", hint: "Its edge painted on the layer", kind: "paint", icon: "penLine",
    options: [{ name: "brush", type: "boolean", doc: "with the current brush (else a solid line)" }, { name: "colour", type: "colour", doc: "#rrggbb (default: the foreground colour)" }, { name: "width", type: "number", doc: "solid line: px, 1 or more", min: 1, max: 1000000 }, { name: "fill", type: "colour", doc: "solid line: the inside filled with this #rrggbb" }, { name: "ask", type: "boolean", doc: "open its window" }],
  },
  docInfo: {
    title: "Document information", hint: "Its title, description, dates and author", kind: "edit", icon: "info",
    options: [
      { name: "title", type: "text", doc: "its title" },
      { name: "subject", type: "text", doc: "its subject" },
      { name: "keywords", type: "text", doc: "its keywords" },
      { name: "license", type: "text", doc: "its licence or rights" },
      { name: "description", type: "text", doc: "its description" },
      { name: "reset", type: "boolean", doc: "start its revision count, creation date and editing time again" },
      { name: "ask", type: "boolean", doc: "open its window" },
    ],
  },
  authorProfile: { title: "Author profile", hint: "Saved into paintings as their author", kind: "view", icon: "userPen", options: [{ name: "profile", type: "text", doc: "anonymous, or profile (the one in Settings)", required: true }] },
  imageProperties: { title: "Image properties", hint: "Its size, resolution, background and layers", kind: "view", icon: "fileCog" },
  imageBackground: {
    title: "Background colour", hint: "The colour under every layer, and how opaque", kind: "edit", icon: "paintRoller",
    options: [{ name: "colour", type: "colour", doc: "#rrggbb (default: as it is)" }, { name: "opacity", type: "number", doc: "0 (clear) to 1", min: 0, max: 1 }, { name: "ask", type: "boolean", doc: "open its window" }],
  },
  imageSplit: {
    title: "Image split", hint: "Pieces of what shows, saved as files", kind: "file", icon: "grid3x3",
    options: [{ name: "horizontal", type: "number", doc: "lines across, 0 to 99", min: 0, max: 99 }, { name: "vertical", type: "number", doc: "lines down, 0 to 99", min: 0, max: 99 }, { name: "guidesH", type: "boolean", doc: "the horizontal guides cut the rows (not the lines across)" }, { name: "guidesV", type: "boolean", doc: "the vertical guides cut the columns (not the lines down)" }, { name: "sort", type: "choice", doc: "numbered row by row (horizontal) or column by column", choices: ["horizontal", "vertical"] }, { name: "autosave", type: "boolean", doc: "all saved by the prefix (else each asks its name)" }, { name: "prefix", type: "text", doc: "the files' names before _1, _2…" }, { name: "type", type: "choice", doc: "jpeg, ora or png", choices: ["jpeg", "ora", "png"] }, { name: "ask", type: "boolean", doc: "open its window" }],
  },
  imageWavelet: { title: "Wavelet decompose", hint: "What shows, split into detail layers", kind: "edit", icon: "layers", options: [{ name: "scales", type: "number", doc: "1 to 10 (5)" }, { name: "ask", type: "boolean", doc: "open its window" }] },
  imageSeparate: {
    title: "Separate image", hint: "Each colour channel as a layer of its own", kind: "edit", icon: "layers",
    options: [{ name: "source", type: "choice", doc: "layer (the active one) or all (what shows)", choices: ["layer", "all"] }, { name: "alpha", type: "choice", doc: "copy (to each), discard or separate (a layer of its own)", choices: ["copy", "discard", "separate"] }, { name: "toColor", type: "boolean", doc: "in the channel's colour, not grey" }, { name: "ask", type: "boolean", doc: "open its window" }],
  },
  imageTrimLayer: { title: "Trim to layer", hint: "The painting cut to the active layer's paint", kind: "edit", icon: "crop", options: [LAYER] },
  // versions
  checkpoint: { title: "Save checkpoint", hint: "The layer as it is now, to go back to", kind: "edit", icon: "bookmarkPlus", keys: "Ctrl+Alt+S", options: [LAYER, { name: "name", type: "text", doc: "its name" }] },
  checkpointBack: { title: "Back to checkpoint", hint: "The layer as it was then", kind: "edit", icon: "history", options: [LAYER, { name: "id", type: "text", doc: "the checkpoint's id", required: true }] },
  checkpointDelete: { title: "Delete checkpoint", hint: "Its layer is not changed", kind: "edit", icon: "trash", options: [LAYER, { name: "id", type: "text", doc: "the checkpoint's id", required: true }] },
  // the recorder
  record: { title: "Timelapse", hint: "A small picture every few strokes", kind: "view", icon: "film", options: [{ name: "on", type: "boolean", doc: "on or off (default: the other)" }, { name: "every", type: "number", doc: "strokes between pictures", min: 1, max: 64 }] },
  recordClear: { title: "Clear timelapse", hint: "Its pictures go; the painting stays", kind: "edit", icon: "trash" },
  exportGif: { title: "Timelapse GIF", hint: "Short and small, to share", kind: "file", icon: "film" },
  exportVideo: { title: "Timelapse video", hint: "Every picture, as a video", kind: "file", icon: "fileVideo" },
} as const satisfies Record<string, ActionSpec>;

export type PaintingAction = keyof typeof PAINTING_ACTIONS;
export const ACTION_IDS = Object.keys(PAINTING_ACTIONS) as PaintingAction[];
