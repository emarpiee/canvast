/**
 * What a pie of actions can hold: every action of the original's action pies that the painting has (each by the original's name, in the
 * original's groups, so a pie made from its list finds them), then every other command of the painting that runs without being told
 * more. Each runs one command, `painting.<run>` with `opts`; a value kept in a pie is its `id` (the command's id alone when it takes no
 * options, or the id it had before this list, so the pies kept before it keep their values).
 *
 * Data only: the host (app.ts) adds the few that read the painting first (the layer's own switches) and runs them.
 */

import { PAINTING_ACTIONS, type PaintingAction } from "./actions";

export interface PieActionDef {
  id: string;
  name: string;
  group: string;
  icon: string;
  run: PaintingAction;
  opts?: Record<string, unknown>;
  /** More words a search finds it by (the command's own title). */
  words: string;
}

type Row = readonly [name: string, run: PaintingAction, opts?: Record<string, unknown>, id?: string];

/** A value's id: the command, then its options in a fixed order (`imageRotate:angle=90,target=layers`). */
export function pieActionId(run: string, opts?: Record<string, unknown>): string {
  const keys = Object.keys(opts ?? {}).sort();
  return keys.length ? `${run}:${keys.map((k) => `${k}=${String(opts![k])}`).join(",")}` : run;
}

const ASK = { ask: true } as const;

/** The original's groups of actions, with the painting's command for each. */
const GROUPS: ReadonlyArray<readonly [group: string, rows: readonly Row[]]> = [
  ["File", [
    ["New", "new"], ["Open", "open"], ["Quit", "quit"], ["Save", "save"], ["Save As", "saveAs"], ["Undo", "undo"], ["Redo", "redo"], ["Full Screen Mode", "fullScreen"],
    ["Close All", "docCloseAll"], ["Open Existing Document As Untitled Document", "docOpenCopy"], ["Export", "docExport"], ["Export Advanced", "docExport", ASK],
    ["Document Information", "docInfo", ASK], ["Save Incremental Version", "saveVersion"], ["Save Incremental Backup", "saveBackup"], ["Create Template From Image", "docTemplate"],
    ["Create Copy From Current Image", "docCopy"],
  ]],
  ["Canvas navigation", [
    ["Rotate Canvas Right", "rotateRight"], ["Rotate Canvas Left", "rotateLeft"], ["Reset Canvas Rotation", "rotateReset"], ["Show Status Bar", "statusBar"],
    ["Show Canvas Only", "canvasOnly"], ["Rulers Track Pointer", "rulers", { flip: "track" }], ["Reset Zoom", "actualSize"], ["Zoom In", "zoomIn"], ["Zoom Out", "zoomOut"],
    ["Toggle Zoom Fit To Page", "fit", { toggle: true }], ["Mirror View Around Cursor", "mirror", { around: "cursor" }], ["Instant Preview Mode", "instantPreview"],
  ]],
  ["Canvas toggles", [
    ["Show Guides", "guides", { flip: "show" }], ["Lock Guides", "guides", { flip: "lock" }], ["Show Pixel Grid", "rulers", { flip: "pixelGrid" }], ["Snap To Guides", "guides", { flip: "snap" }],
    ["Snap Image Bounds", "snapTo", { flip: "imageBounds" }], ["Snap Image Centre", "snapTo", { flip: "imageCenter" }], ["Snap Pixel", "snapTo", { flip: "pixel" }],
    ["Toggle Brush Outline", "brushOutline"],
  ]],
  ["Filters shortcuts", [
    ["Apply Filter Again", "filterAgain"], ["Apply Filter Again Reprompt", "filterAgain", ASK],
    ...([
      ["Filter Asc Cdl", "asc-cdl"], ["Auto Contrast", "autocontrast"], ["Blur", "blur"], ["Burn", "burn"], ["Colour Balance", "colorbalance"], ["Colour To Alpha", "colortoalpha"],
      ["Colour Transfer", "colortransfer"], ["Cross Channel Adjustment Curves", "crosschannel"], ["Desaturate", "desaturate"], ["Dodge", "dodge"], ["Edge Detection", "edge detection"],
      ["Emboss With Variable Depth", "emboss"], ["Emboss In All Directions", "emboss all directions"], ["Emboss Horizontal Vertical", "emboss horizontal and vertical"],
      ["Emboss Horizontal Only", "emboss horizontal only"], ["Emboss Laplacian", "emboss laplascian"], ["Emboss Vertical Only", "emboss vertical only"],
      ["Fast Color Overlay", "fastcoloroverlay"], ["Gaussian Blur", "gaussian blur"], ["Gaussian High Pass", "gaussianhighpass"], ["Gaussian Noise Reduction", "gaussiannoisereducer"],
      ["Gradient Map", "gradientmap"], ["Halftone", "halftone"], ["Height To Normal Map", "height to normal"], ["Hsv Adjustment", "hsvadjustment"], ["Index Colours", "indexcolors"],
      ["Invert", "invert"], ["Lens Blur", "lens blur"], ["Levels", "levels"], ["Maximise Channel", "maximize"], ["Mean Removal", "mean removal"], ["Minimise Channel", "minimize"],
      ["Motion Blur", "motion blur"], ["Random Noise", "noise"], ["Normalise", "normalize"], ["Oilpaint", "oilpaint"], ["Palettise", "palettize"], ["Colour Adjustment Curves", "perchannel"],
      ["Phong Bumpmap", "phongbumpmap"], ["Pixelise", "pixelize"], ["Posterise", "posterize"], ["Propagate Colors", "propagatecolors"], ["Raindrops", "raindrops"],
      ["Random Pick", "randompick"], ["Round Corners", "roundcorners"], ["Sharpen", "sharpen"], ["Small Tiles", "smalltiles"], ["Threshold", "threshold"], ["Unsharp Mask", "unsharp"],
      ["Wave", "wave"], ["Wavelet Noise Reducer", "waveletnoisereducer"],
    ] as const).map(([name, filter]): Row => [name, "filter", { filter, ask: true }]),
  ]],
  ["Edit document", [
    ["Cut", "editCut"], ["Copy", "editCopy"], ["Paste", "editPaste"], ["Copy Sharp", "editCopy", { sharp: true }], ["Cut Sharp", "editCut", { sharp: true }],
    ["Paste Into New Image", "editPasteNew"], ["Paste At Cursor", "editPaste", { at: true }], ["Paste Into Active Layer", "editPasteInto"],
    ["Paste As Reference Image", "referenceAdd", { from: "clipboard" }], ["Copy Merged", "editCopyMerged"], ["Flatten Image", "flatten"], ["Merge With Layer Below", "layerMerge"],
    ["Flatten Layer", "flattenLayer"], ["Reference From Active Layer", "referenceAdd", { from: "layer" }], ["Reference From Canvas", "referenceAdd", { from: "visible" }],
  ]],
  ["Filling", [
    ["Fill With Foreground Colour", "fill"], ["Fill With Background Colour", "fill", { second: true }], ["Fill With Pattern", "fill", { pattern: true }],
    ["Fill With Foreground Colour Opacity", "fill", { opacity: true }], ["Fill With Background Colour Opacity", "fill", { second: true, opacity: true }],
    ["Fill With Pattern Opacity", "fill", { pattern: true, opacity: true }],
  ]],
  ["Selection", [
    ["Select All", "selectAll"], ["Deselect", "selectNone"], ["Clear", "clear"], ["Reselect", "reselect"], ["Invert Selection", "selectInvert"],
    ["Selection Mode Add", "selectAction", { mode: "add" }], ["Selection Mode Replace", "selectAction", { mode: "replace" }], ["Selection Mode Subtract", "selectAction", { mode: "subtract" }],
    ["Selection Mode Intersect", "selectAction", { mode: "intersect" }], ["Display Selection", "selectDisplay"], ["Toggle Selection Display Mode", "selectDisplayMode"],
    ["Trim To Selection", "cropToSelection"], ["Edit Selection", "selectMaskEdit"], ["Convert To Shape", "selectToShape"], ["Stroke Selection", "strokeSelection", ASK],
    ["Copy Selection To New Layer", "layerFromSelection"], ["Cut Selection To New Layer", "layerFromSelection", { cut: true }], ["Select From Colour Range", "selectColorRange", ASK],
    ["Select Opaque Replace", "selectOpaque"], ["Select Opaque Add", "selectOpaque", { mode: "add" }], ["Select Opaque Subtract", "selectOpaque", { mode: "subtract" }],
    ["Select Opaque Intersect", "selectOpaque", { mode: "intersect" }], ["Grow Selection", "selectGrow", ASK], ["Shrink Selection", "selectShrink", ASK],
    ["Border Selection", "selectBorder", ASK], ["Feather Selection", "selectFeather", ASK], ["Smooth", "selectSmooth"],
  ]],
  ["Layer stack", [
    ["Layer Properties", "layerProperties"], ["Copy Layer", "layerClipCopy"], ["Cut Layer", "layerClipCut"], ["Paste Layer", "layerClipPaste"], ["Duplicate Layer Or Mask", "layerDuplicate"],
    ["Rename Current Layer", "layerRename"], ["Remove Layer", "layerDelete"], ["Quick Group", "layerGroup"], ["Quick Clipping Group", "clippingGroup"], ["Quick Ungroup", "layerUngroup"],
    ["Mirror Layer Horizontally", "imageMirror", { axis: "horizontal", target: "layers" }], ["Mirror Layer Vertically", "imageMirror", { axis: "vertical", target: "layers" }],
    ["Mirror All Layers Horizontally", "imageMirror", { axis: "horizontal", target: "all" }], ["Mirror All Layers Vertically", "imageMirror", { axis: "vertical", target: "all" }],
    ["Save Group Layers", "groupsSave", ASK], ["Move Layer Or Mask Up", "layerUp"], ["Move Layer Or Mask Down", "layerDown"],
    ["Select All Layers", "layersPick", { which: "all" }], ["Select Visible Layers", "layersPick", { which: "visible" }], ["Select Locked Layers", "layersPick", { which: "locked" }],
    ["Select Invisible Layers", "layersPick", { which: "invisible" }], ["Select Unlocked Layers", "layersPick", { which: "unlocked" }],
    ["Activate Next Layer", "layerStep", { by: 1 }], ["Activate Previous Layer", "layerStep", { by: -1 }], ["Activate Next Sibling Layer", "layerStep", { by: 1, sibling: true }],
    ["Activate Previous Sibling Layer", "layerStep", { by: -1, sibling: true }], ["Activate Previously Selected Layer", "layerStep", { by: 0 }], ["Trim To Current Layer", "imageTrimLayer"],
    ["Layer Style", "layerStyle", ASK], ["Copy Layer Style", "layerStyleCopy"], ["Paste Layer Style", "layerStylePaste"], ["Save Layer Mask", "layerSaveImage"],
    ["Save Vector Layer As Svg", "vectorSaveSvg"], ["To File Layer", "layerToFile"], ["Toggle Layer Soloing", "layerSolo"],
  ]],
  ["Layer creation", [
    ["Add Paint Layer", "layerNew"], ["Add Group Layer", "layerGroupNew"], ["Add Clone Layer", "layerKind", { kind: "clone" }], ["Add Vector Layer", "vectorLayerNew"],
    ["Add Filter Layer", "layerKind", { kind: "filter", props: true }], ["Add Fill Layer", "layerKind", { kind: "fill", props: true }], ["Add File Layer", "layerKind", { kind: "file", props: true }],
    ["Add Transparency Mask", "maskNew", { mask: "transparency" }], ["Add Filter Mask", "maskNew", { mask: "filter", props: true }], ["Add Fast Color Overlay Mask", "maskNew", { mask: "overlay" }],
    ["Add Colourise Mask", "maskNew", { mask: "colorize" }], ["Add Transform Mask", "maskNew", { mask: "transform" }], ["Add Local Selection", "maskNew", { mask: "selection" }],
    ["Convert To Paint Layer", "layerConvert", { to: "paint" }], ["Convert To Selection Mask", "layerConvert", { to: "selection" }], ["Convert To Filter Mask", "layerConvert", { to: "filter" }],
    ["Convert To Transparency Mask", "layerConvert", { to: "transparency" }], ["Import Layer", "layerImport"], ["As Paint Layer", "layerImport", { as: "paint" }],
    ["As Transparency Mask", "layerImport", { as: "transparency" }], ["As Filter Mask", "layerImport", { as: "filter" }], ["As Selection Mask", "layerImport", { as: "selection" }],
    ["New Layer From Visible", "newFromVisible"],
  ]],
  ["Layer handling", [
    ["Isolate Active Group", "isolate", { group: true }], ["Toggle Layer Visibility", "layersToggle", { what: "visible" }, "layerVisible"], ["Toggle Layer Lock", "layersToggle", { what: "locked" }, "layerLock"],
    ["Toggle Layer Alpha Inheritance", "layersToggle", { what: "inherit" }, "layerInherit"], ["Toggle Layer Alpha", "layersToggle", { what: "alphaLock" }, "alphaLock"],
    ["Alpha Into Mask", "splitAlpha", { how: "intoMask" }], ["Write As Alpha", "splitAlpha", { how: "write" }],
    ["Move Into Previous Group", "groupSwitch", { by: -1 }], ["Move Into Next Group", "groupSwitch", { by: 1 }],
  ]],
  ["Brush property editing", [
    ["Next Favourite Preset", "presetStep", { by: 1 }], ["Previous Favourite Preset", "presetStep", { by: -1 }], ["Switch To Previous Preset", "presetStep", { by: 0 }],
    ["Reload Original Preset", "brushReload"], ["Increase Brush Size", "sizeStep", { by: 1 }], ["Decrease Brush Size", "sizeStep", { by: -1 }],
    ["Make Brush Colour Lighter", "colourStep", { what: "lightness", by: 1 }], ["Make Brush Colour Darker", "colourStep", { what: "lightness", by: -1 }],
    ["Make Brush Colour More Saturated", "colourStep", { what: "saturation", by: 1 }], ["Make Brush Colour More Desaturated", "colourStep", { what: "saturation", by: -1 }],
    ["Shift Brush Colour Hue Clockwise", "colourStep", { what: "hue", by: 1 }], ["Shift Brush Colour Hue Counter Clockwise", "colourStep", { what: "hue", by: -1 }],
    ["Make Brush Colour More Red", "colourStep", { what: "red", by: 1 }], ["Make Brush Colour More Green", "colourStep", { what: "red", by: -1 }],
    ["Make Brush Colour More Blue", "colourStep", { what: "blue", by: 1 }], ["Make Brush Colour More Yellow", "colourStep", { what: "blue", by: -1 }],
    ["Increase Opacity", "opacityStep", { by: 1 }], ["Decrease Opacity", "opacityStep", { by: -1 }], ["Increase Flow", "brushStep", { what: "flow", by: 1 }],
    ["Decrease Flow", "brushStep", { what: "flow", by: -1 }], ["Increase Fade", "brushStep", { what: "fade", by: 1 }], ["Decrease Fade", "brushStep", { what: "fade", by: -1 }],
    ["Increase Scatter", "brushStep", { what: "scatter", by: 1 }], ["Decrease Scatter", "brushStep", { what: "scatter", by: -1 }],
    ["Brush Smoothing Disabled", "smoothing", { type: "none" }], ["Brush Smoothing Basic", "smoothing", { type: "basic" }], ["Brush Smoothing Weighted", "smoothing", { type: "weighted" }],
    ["Brush Smoothing Stabiliser", "smoothing", { type: "stabilizer" }], ["Brush Smoothing Pixel Perfect", "smoothing", { type: "pixel" }],
  ]],
  ["Opening menus", [
    ["Configure", "settingsOpen"], ["Show Brush Editor", "brushEditor"], ["Configure Toolbars", "toolbars"], ["Manage Resource Libraries", "bundles"], ["Manage Resources", "resources"],
    ["Themes", "theme", { menu: true }], ["Show Dockers", "dockersShow"], ["Reset All Settings", "prefsReset"], ["Patterns", "dockerBox", { panel: "patterns" }], ["Gradients", "gradientPick"],
    ["Properties", "imageProperties"], ["Open Resources Folder", "resourceFolder"], ["Choose Foreground And Background Colours", "colourWindow", { which: "both" }],
    ["Show Snap Options Popup", "snapPopup"], ["Show Brush Presets", "dockerBox", { panel: "brushes" }],
  ]],
  ["Tool bars", [
    ["Hide Mirror X Line", "mirrorX", { flip: "hide" }], ["Lock X Line", "mirrorX", { flip: "lock" }], ["Move To Canvas Centre X", "mirrorX", { center: true }],
    ["Hide Mirror Y Line", "mirrorY", { flip: "hide" }], ["Lock Y Line", "mirrorY", { flip: "lock" }], ["Move To Canvas Centre Y", "mirrorY", { center: true }],
    ["Horizontal Mirror Tool", "mirrorX"], ["Vertical Mirror Tool", "mirrorY"], ["Next Blending Mode", "blendStep", { by: 1 }], ["Previous Blending Mode", "blendStep", { by: -1 }],
    ["Show Global Selection Mask", "selectGlobalMask"], ["Wrap Around Mode", "wrapAround"], ["Use Pen Pressure", "brushPressure", { what: "all" }],
    ["Swap Foreground And Background Colours", "swap"], ["Set Foreground And Background Colours To Black And White", "resetColours"],
    ["Brush Option Slider 1", "brushSlider", { index: 1 }], ["Brush Option Slider 2", "brushSlider", { index: 2 }], ["Brush Option Slider 3", "brushSlider", { index: 3 }],
    ["Brush Option Slider 4", "brushSlider", { index: 4 }], ["Brush Option Slider 5", "brushSlider", { index: 5 }],
    ["Open Foreground Colour Selector", "colourWindow", { which: "foreground" }], ["Open Background Colour Selector", "colourWindow", { which: "background" }],
  ]],
  ["Image operations", [
    ["Scale Image To New Size", "imageScale", ASK], ["Resize Canvas", "imageCanvasSize", ASK], ["Rotate Image", "imageRotate", ASK], ["Rotate Image 90 To The Right", "imageRotate", { angle: 90 }],
    ["Rotate Image 180", "imageRotate", { angle: 180 }], ["Rotate Image 90 To The Left", "imageRotate", { angle: -90 }], ["Mirror Image Horizontally", "imageMirror", { axis: "horizontal" }],
    ["Mirror Image Vertically", "imageMirror", { axis: "vertical" }], ["Image Background Colour And Transparency", "imageBackground", ASK], ["Separate Image", "imageSeparate", ASK],
    ["Shear Image", "imageShear", ASK], ["Offset Image", "imageOffset", ASK], ["Image Split", "imageSplit", ASK], ["Wavelet Decompose", "imageWavelet", ASK],
  ]],
  ["Layer operations", [
    ["Scale Layer To New Size", "imageScale", { target: "layers", ask: true }], ["Scale All Layers To New Size", "imageScale", { target: "all", ask: true }],
    ["Shear Layer", "imageShear", { target: "layers", ask: true }], ["Shear All Layers", "imageShear", { target: "all", ask: true }], ["Split Layer", "layerSplit", ASK],
    ["Rotate Layer", "imageRotate", { target: "layers", ask: true }], ["Rotate Layer 180", "imageRotate", { target: "layers", angle: 180 }],
    ["Rotate Layer 90 To The Right", "imageRotate", { target: "layers", angle: 90 }], ["Rotate Layer 90 To The Left", "imageRotate", { target: "layers", angle: -90 }],
    ["Rotate All Layers", "imageRotate", { target: "all", ask: true }], ["Rotate All Layers 90 To The Right", "imageRotate", { target: "all", angle: 90 }],
    ["Rotate All Layers 90 To The Left", "imageRotate", { target: "all", angle: -90 }], ["Rotate All Layers 180", "imageRotate", { target: "all", angle: 180 }],
    ["Offset Layer", "imageOffset", { target: "layers", ask: true }], ["Export Layers", "layersExport", ASK],
  ]],
  ["Tool specific actions", [
    ["Move Up", "layerShift", { dx: 0, dy: -1 }], ["Move Down", "layerShift", { dx: 0, dy: 1 }], ["Move Left", "layerShift", { dx: -1, dy: 0 }], ["Move Right", "layerShift", { dx: 1, dy: 0 }],
    ["Move Up More", "layerShift", { dx: 0, dy: -10 }], ["Move Down More", "layerShift", { dx: 0, dy: 10 }], ["Move Left More", "layerShift", { dx: -10, dy: 0 }],
    ["Move Right More", "layerShift", { dx: 10, dy: 0 }], ["Show Coordinates", "moveCoordinates"], ["Scale", "selectScale", ASK], ["Undo Polygon Selection Points", "shapeUndoPoint"],
    ["Set Copy From", "cloneSource", { here: true }],
  ]],
  ["Window", [
    ["Dockers", "dockersShow"], ["Next", "docStep", { by: 1 }], ["Previous", "docStep", { by: -1 }], ["New Window", "docNewView"], ["Close", "docClose"], ["Sessions", "sessions"],
    ["Search Actions", "commandPalette"], ["Show Docker Titlebars", "panelTitles"], ["Docker Box", "dockerBox"],
  ]],
  ["Scripts", [
    ["Record Timelapse", "record"], ["Export Timelapse", "exportTimelapse", ASK], ["Custom Tool Bar 1", "toolbars"], ["Zoom", "viewZoom", ASK], ["Show Common Colours", "commonColours"],
    ["Update Composition", "composition", { do: "update" }], ["Rename Composition", "composition", { do: "rename", ask: true }], ["Hide File Toolbar", "barShow", { bar: "file" }],
    ["Hide Brushes And Stuff Toolbar", "barShow", { bar: "brush" }], ["Show Colour Selector", "dockerBox", { panel: "colour" }],
    ["Show My Paint Shade Selector", "colourPopup", { what: "mypaint" }], ["Show Minimal Shade Selector", "colourPopup", { what: "minimal" }],
    ["Show Colour History", "colourPopup", { what: "history" }],
  ]],
  ["Toggles", [
    ["Eraser", "eraser"], ["Preserve Alpha", "layersToggle", { what: "alphaLock" }, "alphaLock"], ["Mirror Canvas", "mirror"], ["Isolate Layer", "isolate"],
    ["View Reference Images", "assistantView", { flip: "references" }], ["View Assistants", "assistantView", { flip: "assistants" }],
    ["View Assistants Previews", "assistantView", { flip: "previews" }], ["View Grid", "grid", { flip: "show" }], ["View Ruler", "rulers", { flip: "show" }],
    ["Snap Assistant", "assistantSnap"], ["Snap To Grid", "grid", { flip: "snap" }], ["Eraser Preset", "eraserPreset"], ["Eraser Select Preset", "eraserPreset", { pick: "eraser" }],
    ["Brush Select Preset", "eraserPreset", { pick: "brush" }], ["Force Palette Colors", "forcePalette"],
  ]],
  ["Other", [
    ["Create Snapshot", "snapshot", { do: "create" }], ["Switch To Selected Snapshot", "snapshot", { do: "switch" }], ["Remove Selected Snapshot", "snapshot", { do: "remove" }],
  ]],
];

/** Commands never put in a pie: the pie key itself, and what only answers a caller. */
const NOT_IN_PIES: ReadonlySet<string> = new Set(["quick", "pieList", "pieNew", "pieRename", "pieDelete", "keyNew", "keyList", "keyEdit", "keyRename", "keyDelete"]);

/** Every action a pie of actions can hold, the original's groups first, then the rest of the painting's commands. */
export function pieActions(): PieActionDef[] {
  const out: PieActionDef[] = [];
  const seen = new Set<string>();
  const specs = PAINTING_ACTIONS as Record<string, { title: string; icon: string; options?: ReadonlyArray<{ required?: boolean }> }>;
  for (const [group, rows] of GROUPS)
    for (const [name, run, opts, own] of rows) {
      const spec = specs[run];
      if (!spec) continue;
      const id = own ?? pieActionId(run, opts);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, name, group, icon: spec.icon, run, ...(opts ? { opts } : {}), words: spec.title });
    }
  for (const [run, spec] of Object.entries(specs)) {
    if (seen.has(run) || NOT_IN_PIES.has(run) || spec.options?.some((o) => o.required)) continue;
    seen.add(run);
    out.push({ id: run, name: spec.title, group: "More commands", icon: spec.icon, run: run as PaintingAction, words: "" });
  }
  return out;
}
