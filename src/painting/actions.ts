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

const MODE: ActionOption = { name: "mode", type: "choice", doc: "replace, add (Shift), subtract (Alt) or intersect (Shift+Alt)", choices: ["replace", "add", "subtract", "intersect"] };
const LAYER: ActionOption = { name: "layer", type: "text", doc: "the layer's id (default: the active layer)" };

export const PAINTING_ACTIONS = {
  // the painting
  new: { title: "New painting", hint: "A blank painting, ready to paint", kind: "file", icon: "squarePlus", options: [{ name: "width", type: "number", doc: "px (default: as Settings say)", min: 16, max: 8192 }, { name: "height", type: "number", doc: "px", min: 16, max: 8192 }] },
  open: { title: "Open painting", hint: "A painting from the Library", kind: "file", icon: "folderOpen", options: [{ name: "hash", type: "text", doc: "the Library item (default: choose one)" }] },
  save: { title: "Save painting", hint: "Into the Library, as OpenRaster", kind: "file", icon: "save", keys: "Ctrl+S" },
  place: { title: "Place on canvas", hint: "Saved, then on the open canvas", kind: "file", icon: "imagePlus" },
  photocraft: { title: "Open in PhotoCraft", hint: "Saved, then in the photo editor", kind: "file", icon: "photoCraft" },
  info: { title: "Painting info", hint: "Its size, layers and memory", kind: "read", icon: "info" },
  // strokes
  stroke: {
    title: "Paint stroke", hint: "A brush stroke along points", kind: "paint", icon: "penBrush",
    options: [
      { name: "points", type: "json", doc: "[[x, y, pressure], …] in the painting's px, pressure 0 to 1", required: true },
      { name: "brush", type: "text", doc: "a brush's id (default: the current one)" },
      { name: "size", type: "number", doc: "px", min: 1, max: 1000 },
      { name: "opacity", type: "number", doc: "0 to 1", min: 0, max: 1 },
      { name: "colour", type: "colour", doc: "#rrggbb" },
      { name: "erase", type: "boolean", doc: "erase with the brush's tip" },
      { name: "token", type: "text", doc: "(the view's own stroke)" },
    ],
  },
  fill: { title: "Fill", hint: "The selection, or the layer, in the colour", kind: "paint", icon: "paintBucket", keys: "Shift+Backspace", options: [LAYER, { name: "colour", type: "colour", doc: "#rrggbb (default: the current colour)" }] },
  clear: { title: "Clear", hint: "The selection, or the whole layer", kind: "paint", icon: "eraser", keys: "Delete", options: [LAYER] },
  undo: { title: "Undo", hint: "The last stroke or change", kind: "edit", icon: "undo", keys: "Ctrl+Z" },
  redo: { title: "Redo", hint: "What was undone", kind: "edit", icon: "redo", keys: "Ctrl+Shift+Z" },
  // the brush
  brush: { title: "Choose brush", hint: "One of the brushes", kind: "view", icon: "penBrush", options: [{ name: "id", type: "text", doc: "the brush's id", required: true }] },
  size: { title: "Brush size", hint: "In the painting's px", kind: "view", icon: "rulerDimension", keys: "[ and ]", options: [{ name: "px", type: "number", doc: "1 to 1000", min: 1, max: 1000, required: true }] },
  opacity: { title: "Brush opacity", hint: "How much a stroke covers", kind: "view", icon: "windowOpacity", options: [{ name: "value", type: "number", doc: "0 to 1", min: 0.01, max: 1, required: true }] },
  opacityCycle: { title: "Next opacity", hint: "100, 70, 50, 30 %; held: back to 100", kind: "view", icon: "windowOpacity", keys: "O" },
  colour: { title: "Paint colour", hint: "The colour brushes paint", kind: "view", icon: "palette", options: [{ name: "hex", type: "colour", doc: "#rrggbb", required: true }] },
  swap: { title: "Swap colours", hint: "The paint colour and the second one", kind: "view", icon: "arrowLeftRight", keys: "X" },
  pickColour: { title: "Pick colour", hint: "From the painting, at a point", kind: "view", icon: "pipette", keys: "Alt+click", options: [{ name: "x", type: "number", doc: "px", required: true }, { name: "y", type: "number", doc: "px", required: true }] },
  eraser: { title: "Eraser mode", hint: "Any brush erases with its tip", kind: "view", icon: "eraser", keys: "E (held: while held)", options: [{ name: "on", type: "boolean", doc: "on or off (default: the other)" }] },
  curve: { title: "Pressure curve", hint: "How pressure becomes size and paint", kind: "view", icon: "chartSpline", options: [{ name: "points", type: "json", doc: "[[pressure, value], …], 2 to 8 points, 0 to 1 (empty: the default)" }] },
  stabilizer: { title: "Stabilizer", hint: "Calm lines: the line follows on a string", kind: "view", icon: "lineSquiggle", options: [{ name: "value", type: "number", doc: "0 (off) to 1", min: 0, max: 1, required: true }] },
  tool: { title: "Painting tool", hint: "Brush, or a way to select", kind: "view", icon: "penBrush", options: [{ name: "tool", type: "choice", doc: "brush, rect, ellipse or lasso", choices: ["brush", "rect", "ellipse", "lasso"], required: true }] },
  // layers
  layerNew: { title: "New layer", hint: "Above the active one", kind: "edit", icon: "squarePlus", keys: "Ctrl+Shift+N", options: [{ name: "name", type: "text", doc: "its name" }] },
  layerGroup: { title: "Group layer", hint: "The layer in a new group", kind: "edit", icon: "group", keys: "Ctrl+G", options: [LAYER] },
  layerUngroup: { title: "Ungroup", hint: "Its layers stay where it was", kind: "edit", icon: "ungroup", options: [LAYER] },
  layerDuplicate: { title: "Duplicate layer", hint: "A copy above it", kind: "edit", icon: "copyPlus", keys: "Ctrl+J", options: [LAYER] },
  layerMerge: { title: "Merge down", hint: "Into the layer under it", kind: "edit", icon: "merge", keys: "Ctrl+E", options: [LAYER] },
  layerDelete: { title: "Delete layer", hint: "With what is in it (undo puts it back)", kind: "edit", icon: "trash", options: [LAYER] },
  layerUp: { title: "Layer up", hint: "One place up (into or out of a group)", kind: "edit", icon: "arrowUp", keys: "Ctrl+]", options: [LAYER] },
  layerDown: { title: "Layer down", hint: "One place down", kind: "edit", icon: "arrowDown", keys: "Ctrl+[", options: [LAYER] },
  layerPick: { title: "Pick layer", hint: "The layer to paint on", kind: "view", icon: "layers", options: [{ ...LAYER, required: true }] },
  layerSet: {
    title: "Layer settings", hint: "Name, shown, locks, opacity, blend", kind: "edit", icon: "slidersHorizontal",
    options: [LAYER, { name: "name", type: "text", doc: "its name" }, { name: "visible", type: "boolean", doc: "shown" }, { name: "locked", type: "boolean", doc: "locked" }, { name: "alphaLock", type: "boolean", doc: "paint only where it has paint" }, { name: "opacity", type: "number", doc: "0 to 1", min: 0, max: 1 }, { name: "blend", type: "text", doc: "normal, multiply, screen, overlay…" }],
  },
  // the selection
  select: {
    title: "Select shape", hint: "A rectangle, ellipse or freehand shape", kind: "edit", icon: "boxSelect",
    options: [{ name: "shape", type: "json", doc: '{"kind":"rect"|"ellipse","x","y","w","h"} or {"kind":"lasso","points":[[x,y],…]}', required: true }, MODE],
  },
  selectOpaque: { title: "Select opaque", hint: "Where the layer has paint", kind: "edit", icon: "wandSparkles", keys: "Ctrl+click a layer", options: [LAYER, MODE] },
  selectAll: { title: "Select all", hint: "The whole painting", kind: "edit", icon: "selectAll", keys: "Ctrl+A" },
  selectNone: { title: "Deselect", hint: "Paint anywhere again", kind: "edit", icon: "circleSlash", keys: "Ctrl+Shift+A" },
  selectInvert: { title: "Invert selection", hint: "What was not selected", kind: "edit", icon: "arrowLeftRight", keys: "Ctrl+I" },
  // the view
  rotateLeft: { title: "Turn view left", hint: "15° (the painting is not changed)", kind: "view", icon: "rotateCcw", keys: "4" },
  rotateRight: { title: "Turn view right", hint: "15° (the painting is not changed)", kind: "view", icon: "rotateCwSquare", keys: "6" },
  rotateReset: { title: "Straighten view", hint: "Back to upright", kind: "view", icon: "straighten", keys: "5" },
  mirror: { title: "Mirror view", hint: "To check the drawing with fresh eyes", kind: "view", icon: "mirrorView", keys: "M" },
  fit: { title: "Fit to window", hint: "The whole painting in view", kind: "view", icon: "maximize", keys: "0" },
  actualSize: { title: "Actual pixels", hint: "100 %: one pixel each", kind: "view", icon: "imageUpscale", keys: "1" },
  zoomIn: { title: "Zoom in", hint: "Closer", kind: "view", icon: "plus", keys: "+" },
  zoomOut: { title: "Zoom out", hint: "Further", kind: "view", icon: "minus", keys: "-" },
  palette: { title: "Pop-up palette", hint: "Brushes, colours and the view, at the pen", kind: "view", icon: "palette", keys: "Right-click" },
  panel: { title: "Panel here", hint: "A panel under the pointer", kind: "view", icon: "pictureInPicture", keys: "W (held: choose)", options: [{ name: "panel", type: "choice", doc: "brushes, colour, layers, versions or recorder", choices: ["brushes", "colour", "layers", "versions", "recorder"], required: true }] },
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
