/**
 * The painting tool's keys: one list, each a command its host puts in Settings > Shortcuts (where any of them can be given other keys).
 * `key` is the key the view listens for (and the key it has until the person changes it, unless `none`): when the person gives a command
 * other keys, the host's keymap sends them on as this one. Keys with no key of their own (`none`) listen for one nobody presses.
 */
import type { PaintingAction } from "./actions";
import { FIXED, defaultPies, readOwnKeys, readPies } from "./quick";
import { FILTERS, FILTER_IDS, asks } from "./filters";

export type PanelId = "touch" | "tools" | "brushes" | "colour" | "layers" | "versions" | "recorder" | "history" | "presetHistory" | "patterns" | "gridGuides" | "overview" | "compositions" | "histogram" | "channels" | "palette" | "snapshot" | "mixer" | "artistic" | "gamut" | "brushHud" | "taskSets";
export const PANELS: ReadonlyArray<{ id: PanelId; title: string; side: "left" | "right"; strip?: boolean }> = [
  { id: "tools", title: "Toolbox", side: "left", strip: true },
  { id: "brushes", title: "Brushes", side: "left" },
  { id: "colour", title: "Colour", side: "left" },
  { id: "layers", title: "Layers", side: "right" },
  { id: "recorder", title: "Timelapse", side: "right" },
  { id: "history", title: "Undo History", side: "right" },
  { id: "presetHistory", title: "Brush Preset History", side: "right" },
  { id: "patterns", title: "Patterns", side: "right" },
  { id: "gridGuides", title: "Grid and Guides", side: "right" },
  { id: "overview", title: "Overview", side: "right" },
  { id: "compositions", title: "Compositions", side: "right" },
  { id: "snapshot", title: "Snapshot", side: "right" },
  { id: "histogram", title: "Histogram", side: "right" },
  { id: "channels", title: "Channels", side: "right" },
  { id: "palette", title: "Palette", side: "right" },
  { id: "mixer", title: "Digital Colours Mixer", side: "right" },
  { id: "artistic", title: "Artistic Colour Selector", side: "right" },
  { id: "brushHud", title: "On-Canvas Brush Editor", side: "right" },
  { id: "gamut", title: "Gamut Masks", side: "right" },
  { id: "taskSets", title: "Task Sets", side: "right" },
  { id: "touch", title: "Touch", side: "right" },
];

export interface PaintKey {
  /** The command's id, without "painting.". */
  id: string;
  name: string;
  group: string;
  /** What the view listens for. */
  key: string;
  /** No key until the person gives it one. */
  none?: boolean;
  /** The action it runs (with `options`), when it is one action; quick keys (pies and the rest) and the held keys say what they do in the view. */
  action?: PaintingAction;
  options?: Record<string, unknown>;
}

export const KEY_GROUPS = {
  tools: "Painting: tools",
  brush: "Painting: brush and colour",
  view: "Painting: view",
  layers: "Painting: layers",
  selection: "Painting: selection",
  filters: "Painting: filters",
  edit: "Painting: edit",
  image: "Painting: image",
  file: "Painting: file",
  pies: "Painting: pies",
  quick: "Painting: quick keys",
  under: "Painting: panels under the pointer",
} as const;

/** Keys nobody presses, for commands with none of their own: one each. */
const SPARE: string[] = [];
// (and F13 to F24 alone: without them the last panels under the pointer had none, so a key given to them did nothing)
for (const mods of ["Ctrl+Alt+Shift", "Alt+Shift", "Ctrl+Shift", "Ctrl+Alt", "Shift", "Alt", "Ctrl", ""]) for (let f = 13; f <= 24; f++) SPARE.push(mods ? `${mods}+F${f}` : `F${f}`);
let spare = 0;
const free = (): string => SPARE[spare++]!;

const k = (id: string, name: string, group: string, key: string | null, action?: PaintingAction, options?: Record<string, unknown>): PaintKey =>
  ({ id, name, group, key: key ?? free(), ...(key ? {} : { none: true }), ...(action ? { action } : {}), ...(options ? { options } : {}) });

const G = KEY_GROUPS;

/** The keys of the tools, the brush, the view, the layers and the selection, as the painting apps artists know have them. */
export const PAINT_KEYS: readonly PaintKey[] = [
  k("tool.brush", "Freehand brush tool", G.tools, "B", "tool", { tool: "brush" }),
  k("tool.line", "Line tool", G.tools, null, "tool", { tool: "line" }),
  k("tool.rectangle", "Rectangle tool", G.tools, null, "tool", { tool: "rectangle" }),
  k("tool.oval", "Ellipse tool", G.tools, null, "tool", { tool: "oval" }),
  k("tool.polygon", "Polygon tool", G.tools, null, "tool", { tool: "polygon" }),
  k("tool.polyline", "Polyline tool", G.tools, null, "tool", { tool: "polyline" }),
  k("tool.bezier", "Bezier curve tool", G.tools, null, "tool", { tool: "bezier" }),
  k("tool.path", "Freehand path tool", G.tools, null, "tool", { tool: "path" }),
  k("tool.dyna", "Dynamic brush tool", G.tools, null, "tool", { tool: "dyna" }),
  k("tool.multibrush", "Multibrush tool", G.tools, "Q", "tool", { tool: "multibrush" }),
  k("tool.gradient", "Gradient tool", G.tools, "G", "tool", { tool: "gradient" }),
  k("tool.zoom", "Zoom tool", G.tools, null, "tool", { tool: "zoom" }),
  k("tool.fill", "Fill tool", G.tools, "F", "tool", { tool: "fill" }),
  k("tool.enclose", "Enclose and fill tool", G.tools, null, "tool", { tool: "enclose" }),
  k("tool.smartPatch", "Smart patch tool", G.tools, null, "tool", { tool: "smartPatch" }),
  k("tool.colorize", "Colourize mask tool", G.tools, null, "tool", { tool: "colorize" }),
  k("tool.pan", "Pan tool", G.tools, null, "tool", { tool: "pan" }),
  k("tool.assistant", "Assistant tool", G.tools, null, "tool", { tool: "assistant" }),
  k("tool.refImages", "Reference Images tool", G.tools, null, "tool", { tool: "refImages" }),
  k("tool.measure", "Measure tool", G.tools, null, "tool", { tool: "measure" }),
  k("tool.transform", "Transform tool", G.tools, "Ctrl+T", "tool", { tool: "transform" }),
  k("tool.move", "Move tool", G.tools, "T", "tool", { tool: "move" }),
  k("tool.crop", "Crop tool", G.tools, "C", "tool", { tool: "crop" }),
  k("tool.rect", "Rectangular selection tool", G.tools, "Ctrl+R", "tool", { tool: "rect" }),
  k("tool.ellipse", "Elliptical selection tool", G.tools, "J", "tool", { tool: "ellipse" }),
  k("tool.polygonal", "Polygonal selection tool", G.tools, null, "tool", { tool: "polygonal" }),
  k("tool.lasso", "Freehand selection tool", G.tools, null, "tool", { tool: "lasso" }),
  k("tool.contiguous", "Contiguous selection tool", G.tools, null, "tool", { tool: "contiguous" }),
  k("tool.similar", "Similar colour selection tool", G.tools, null, "tool", { tool: "similar" }),
  k("tool.magnetic", "Magnetic selection tool", G.tools, null, "tool", { tool: "magnetic" }),
  k("tool.bezierSelect", "Bezier curve selection tool", G.tools, null, "tool", { tool: "bezierSelect" }),
  k("brushEditor", "Edit brush settings", G.brush, "F5", "brushEditor"),
  k("eraser", "Set eraser mode", G.brush, "E", "eraser"),
  k("sizeDown", "Decrease brush size", G.brush, "[", "sizeStep", { by: -1 }),
  k("sizeUp", "Increase brush size", G.brush, "]", "sizeStep", { by: 1 }),
  k("opacityUp", "Increase opacity", G.brush, "O", "opacityStep", { by: 1 }),
  k("opacityDown", "Decrease opacity", G.brush, "I", "opacityStep", { by: -1 }),
  k("darker", "Make brush colour darker", G.brush, "K", "shade", { by: -1 }),
  k("lighter", "Make brush colour lighter", G.brush, "L", "shade", { by: 1 }),
  k("swap", "Swap foreground and background colours", G.brush, "X", "swap"),
  k("resetColours", "Set foreground and background colours to black and white", G.brush, "D", "resetColours"),
  k("presetNext", "Next favourite preset", G.brush, ",", "presetStep", { by: 1 }),
  k("presetPrevious", "Previous favourite preset", G.brush, ".", "presetStep", { by: -1 }),
  k("presetLast", "Switch to previous preset", G.brush, "/", "presetStep", { by: 0 }),
  k("blendNext", "Next blending mode", G.brush, "Alt++", "blendStep", { by: 1 }),
  k("blendPrevious", "Previous blending mode", G.brush, "Alt+_", "blendStep", { by: -1 }),
  k("blend.normal", "Select Normal blending mode", G.brush, "Alt+Shift+N", "blend", { mode: "normal" }),
  k("blend.darken", "Select Darken blending mode", G.brush, "Alt+Shift+K", "blend", { mode: "darken" }),
  k("blend.multiply", "Select Multiply blending mode", G.brush, "Alt+Shift+M", "blend", { mode: "multiply" }),
  k("blend.colorBurn", "Select Colour Burn blending mode", G.brush, "Alt+Shift+B", "blend", { mode: "color-burn" }),
  k("blend.lighten", "Select Lighten blending mode", G.brush, "Alt+Shift+G", "blend", { mode: "lighten" }),
  k("blend.screen", "Select Screen blending mode", G.brush, "Alt+Shift+S", "blend", { mode: "screen" }),
  k("blend.colorDodge", "Select Colour Dodge blending mode", G.brush, "Alt+Shift+D", "blend", { mode: "color-dodge" }),
  k("blend.add", "Select Linear Dodge blending mode", G.brush, "Alt+Shift+W", "blend", { mode: "add" }),
  k("blend.overlay", "Select Overlay blending mode", G.brush, "Alt+Shift+O", "blend", { mode: "overlay" }),
  k("blend.softLight", "Select Soft Light blending mode", G.brush, "Alt+Shift+F", "blend", { mode: "soft-light" }),
  k("blend.hardLight", "Select Hard Light blending mode", G.brush, "Alt+Shift+H", "blend", { mode: "hard-light" }),
  k("blend.difference", "Select Difference blending mode", G.brush, "Alt+Shift+E", "blend", { mode: "difference" }),
  k("blend.exclusion", "Select Exclusion blending mode", G.brush, "Alt+Shift+X", "blend", { mode: "exclusion" }),
  k("blend.hue", "Select Hue blending mode", G.brush, "Alt+Shift+U", "blend", { mode: "hue" }),
  k("blend.saturation", "Select Saturation blending mode", G.brush, "Alt+Shift+T", "blend", { mode: "saturation" }),
  k("blend.color", "Select Colour blending mode", G.brush, "Alt+Shift+C", "blend", { mode: "color" }),
  k("blend.luminosity", "Select Luminosity blending mode", G.brush, "Alt+Shift+Y", "blend", { mode: "luminosity" }),
  k("rotateLeft", "Rotate canvas left", G.view, "4", "rotateLeft"),
  k("rotateRight", "Rotate canvas right", G.view, "6", "rotateRight"),
  k("rotateReset", "Reset canvas rotation", G.view, "5", "rotateReset"),
  k("mirror", "Mirror view", G.view, "M", "mirror"),
  k("mirrorCursor", "Mirror view around cursor", G.view, "Alt+M", "mirror", { around: "cursor" }),
  k("wrapAround", "Wrap Around Mode", G.view, "Shift+W", "wrapAround"),
  k("canvasOnly", "Show Canvas Only", G.view, "Tab", "canvasOnly"),
  k("fullScreen", "Full Screen Mode", G.view, "Ctrl+Shift+F", "fullScreen"),
  k("selectDisplay", "Display Selection", G.view, "Ctrl+H", "selectDisplay"),
  k("helpWhatsThis", "What's This?", G.view, "Shift+F1", "helpWhatsThis"),
  k("docCloseAll", "Close All", G.file, "Ctrl+Shift+W", "docCloseAll"),
  k("quit", "Quit", G.file, "Ctrl+Q", "quit"),
  k("assistantSnap", "Toggle Snap To Assistants", G.brush, "Ctrl+Shift+L", "assistantSnap"),
  k("fit", "Fit to window", G.view, "0", "fit"),
  k("actualSize", "Zoom to 100%", G.view, "1", "actualSize"),
  k("zoomIn", "Zoom in", G.view, "+", "zoomIn"),
  k("zoomInEq", "Zoom in (=)", G.view, "=", "zoomIn"),
  k("zoomOut", "Zoom out", G.view, "-", "zoomOut"),
  k("layerNew", "Add paint layer", G.layers, "Insert", "layerNew"),
  k("updateComposition", "Update Composition", G.layers, null, "composition", { do: "update" }),
  k("renameComposition", "Rename Composition...", G.layers, null, "composition", { do: "rename", ask: true }),
  k("viewRulers", "Show Rulers", G.view, null, "rulers", { flip: "show" }),
  k("rulersTrack", "Rulers Track Pointer", G.view, null, "rulers", { flip: "track" }),
  k("viewGuides", "Show Guides", G.view, null, "guides", { flip: "show" }),
  k("lockGuides", "Lock Guides", G.view, null, "guides", { flip: "lock" }),
  k("viewGrid", "Show Grid", G.view, "Ctrl+Shift+'", "grid", { flip: "show" }),
  k("viewPixelGrid", "Show Pixel Grid", G.view, null, "rulers", { flip: "pixelGrid" }),
  k("snapGuides", "Snap to Guides", G.view, null, "guides", { flip: "snap" }),
  k("snapGrid", "Snap To Grid", G.view, "Ctrl+Shift+;", "grid", { flip: "snap" }),
  k("snapPixel", "Snap Pixel", G.view, null, "snapTo", { flip: "pixel" }),
  k("snapImageBounds", "Snap Image Bounds", G.view, null, "snapTo", { flip: "imageBounds" }),
  k("snapImageCenter", "Snap Image Centre", G.view, null, "snapTo", { flip: "imageCenter" }),
  k("vectorLayerNew", "Add vector layer", G.layers, "Shift+Insert", "vectorLayerNew"),
  k("layerDuplicate", "Duplicate layer or mask", G.layers, "Ctrl+J", "layerDuplicate"),
  k("layerCut", "Cut selection to new layer", G.layers, "Ctrl+Shift+J", "layerFromSelection", { cut: true }),
  k("layerCopy", "Copy selection to new layer", G.layers, "Ctrl+Alt+J", "layerFromSelection", { cut: false }),
  k("layerGroup", "Quick group", G.layers, "Ctrl+G", "layerGroup"),
  k("layerUngroup", "Quick ungroup", G.layers, "Ctrl+Alt+G", "layerUngroup"),
  k("clippingGroup", "Quick clipping group", G.layers, "Ctrl+Shift+G", "clippingGroup"),
  k("layerProperties", "Layer properties", G.layers, "F3", "layerProperties"),
  k("layerMerge", "Merge with layer below", G.layers, "Ctrl+E", "layerMerge"),
  k("flatten", "Flatten image", G.layers, "Ctrl+Shift+E", "flatten"),
  k("layerDelete", "Remove layer", G.layers, "Shift+Delete", "layerDelete"),
  k("layerUp", "Move layer or mask up", G.layers, "Ctrl+PageUp", "layerUp"),
  k("layerDown", "Move layer or mask down", G.layers, "Ctrl+PageDown", "layerDown"),
  k("layerNext", "Activate next layer", G.layers, "PageUp", "layerStep", { by: 1 }),
  k("layerPrevious", "Activate previous layer", G.layers, "PageDown", "layerStep", { by: -1 }),
  k("layerBack", "Activate previously selected layer", G.layers, ";", "layerStep", { by: 0 }),
  k("selectAll", "Select all", G.selection, "Ctrl+A", "selectAll"),
  k("selectNone", "Deselect", G.selection, "Ctrl+Shift+A", "selectNone"),
  k("reselect", "Reselect", G.selection, "Ctrl+Shift+D", "reselect"),
  k("shapeUndoPoint", "Undo last point", G.selection, "Shift+Z", "shapeUndoPoint"),
  k("selectInvert", "Invert selection", G.selection, "Ctrl+Shift+I", "selectInvert"),
  k("selectFeather", "Feather selection", G.selection, "Shift+F6", "selectFeather", { ask: true }),
  k("selectGrow", "Grow selection", G.selection, null, "selectGrow", { ask: true }),
  k("selectShrink", "Shrink selection", G.selection, null, "selectShrink", { ask: true }),
  k("selectBorder", "Border selection", G.selection, null, "selectBorder", { ask: true }),
  k("selectSmooth", "Smooth", G.selection, null, "selectSmooth"),
  k("clear", "Clear", G.selection, "Delete", "clear"),
  k("fill", "Fill with foreground colour", G.selection, "Shift+Backspace", "fill"),
  k("fillBack", "Fill with background colour", G.selection, "Backspace", "fill", { second: true }),
  k("filterAgain", "Apply Filter Again", G.filters, "Ctrl+F", "filterAgain"),
  k("filterAgainAsk", "Apply Filter Again (Reprompt)", G.filters, null, "filterAgain", { ask: true }),
  // (the filters the original gives a key of their own; shortcut: the others have none to set here, as the spare internal keys would run out)
  ...FILTER_IDS.filter((id) => FILTERS[id]!.keys).map((id) => k(`filter.${id}`, FILTERS[id]!.menu, G.filters, FILTERS[id]!.keys!, "filter", { filter: id, ...(asks(id) ? { ask: true } : {}) })),
  // (the view's own Undo and Redo, set here apart from the canvas's; Ctrl+Y redoes too)
  k("undo", "Undo", G.edit, "Ctrl+Z", "undo"),
  k("redo", "Redo", G.edit, "Ctrl+Shift+Z", "redo"),
  k("editCut", "Cut", G.edit, "Ctrl+X", "editCut"),
  k("editCopy", "Copy", G.edit, "Ctrl+C", "editCopy"),
  k("editCopyMerged", "Copy merged", G.edit, "Ctrl+Shift+C", "editCopyMerged"),
  k("editPaste", "Paste", G.edit, "Ctrl+V", "editPaste"),
  k("editPasteAt", "Paste at Cursor", G.edit, "Ctrl+Alt+V", "editPaste", { at: true }),
  k("editPasteInto", "Paste into Active Layer", G.edit, "Ctrl+Shift+V", "editPasteInto"),
  k("editPasteNew", "Paste into New Image", G.edit, "Ctrl+Shift+N", "editPasteNew"),
  k("editPasteRef", "Paste as Reference Image", G.edit, "Ctrl+Shift+R", "referenceAdd", { from: "clipboard", tool: true }),
  k("fillOpacity", "Fill with Foreground Colour (Opacity)", G.selection, "Ctrl+Shift+Backspace", "fill", { opacity: true }),
  k("fillBackOpacity", "Fill with Background Colour (Opacity)", G.selection, "Ctrl+Backspace", "fill", { second: true, opacity: true }),
  k("imageScale", "Scale Image To New Size", G.image, "Ctrl+Alt+I", "imageScale", { ask: true }),
  k("imageCanvasSize", "Resize Canvas", G.image, "Ctrl+Alt+C", "imageCanvasSize", { ask: true }),
];

/** Every key of the tool, from the quick keys kept (`stored`): the fixed ones, then each pie (the person's too), the other quick keys
 *  and the panels under the pointer, in that order (so each has the same spare key whenever the list is made from the same pies). */
export function keyList(stored: string): PaintKey[] {
  const list: PaintKey[] = [...PAINT_KEYS];
  // (no quick key has a key of its own until the person gives it one)
  const pies = readPies(stored, defaultPies());
  const left = spareKeys();
  let i = 0;
  for (const pie of pies) list.push(quickKey(pie.id, pie.name, KEY_GROUPS.pies, left[i++]!, true));
  for (const f of FIXED) list.push(quickKey(f.id, f.name, KEY_GROUPS.quick, left[i++]!, true));
  for (const p of PANELS) list.push(quickKey(`dock.${p.id}`, `${p.title} under the pointer`, KEY_GROUPS.under, left[i++]!, true));
  list.push(quickKey("dock.pin", "Pin or unpin the panel under the pointer", KEY_GROUPS.under, "Ctrl+`", false));
  // (the keys the person made, after every other: a spare key each until they give it one)
  for (const k of readOwnKeys(stored)) list.push(quickKey(k.id, k.name, KEY_GROUPS.quick, left[i++] ?? "", true));
  return list;
}

/** One quick key's command: its id is the quick key's (pie.brushes, cycle.opacity, dock.layers…). */
export const quickKey = (id: string, name: string, group: string, key: string, none: boolean): PaintKey => ({ id, name, group, key, ...(none ? { none: true } : {}) });

/** The spare keys that are left, for quick keys made by the person (one each, in the order they are made). */
export const spareKeys = (): readonly string[] => SPARE.slice(spare);
