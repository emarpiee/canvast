import { createAgentSessions } from "./agent-sessions";
import type { AskPerson } from "./agent-canvases";
import type { StrokeObject } from "../doc/model";
import { HAND_WIDTH } from "../interaction/pens";
import { penChanged, withPen } from "../doc/pen-edit";
import { withStyleLinks } from "../doc/style-links";
import type { PenStyle } from "../assets/styles";
import type { Taper } from "../doc/pen-line";
import { installDoubleReset } from "../ui/double-reset";
import { installRangeDrag } from "../ui/range-drag";
import { typingIn } from "../ui/typing";
import { calmly } from "../ui/redraw";
import { finishReset } from "../storage/reset";
import { resizeEdges, resized } from "../ui/resize-edges";
import { noteStyleVars } from "../notes/note-styles";
import { setNoteKeyNames } from "../ui/note-editor";
import { setCodeNumbers } from "../markdown-editor";
import { moodboardsToCanvases } from "../pins/migrate";
import { createCanvasView } from "../canvas/canvas-view";
import { LIBRARY_DRAG } from "../ui/assets-view";
import { addCanvasView, type CanvasView, docInUse, holdStage, editorInUse, focusCanvasView, focusedCanvasView, keepStage, mainOrStaged, onStage, partsInUse, routedActions, routedBarActions, setBarActions, setViewActions, staged } from "../canvas/focus";
import { PINS_MENU_ROWS, mountPins } from "../pins/pins";
import { FrameIndex } from "../scene/frame-index";
import type { Choice } from "../canvas/canvas-view";
import { validComicStyle } from "../doc/comic";
import { applyComicStyle, comicStyleOf, chosenGutter, mergeSelectedPanels, pagePer, panelCount, selectedComicPage, setComicOption, splitSelectedPanels } from "./comic";
import { useMediaAddress } from "../assets/thumb";
import { setSnapPx } from "../interaction/snap";
import { followHost, sendView } from "./follow";
import { readOnlyLine, readOnlyWhy } from "../storage/guest-page";
import { guestBridge } from "./guest";
import { installShareAsk, installShareFolder } from "../ui/share-panel";
import { deleteEverywhere } from "../ui/delete-everywhere";
import type { CatalogEntry } from "../assets/asset-catalog";
import { copyFrame, copyItemsAsFiles, copyItemsToClipboard, filesOf, hiddenFine, sayingProgress, type CopyDeps } from "./copy-items";
import { clipboardFor } from "../assets/clipboard-kinds";
import { externalFolder } from "../storage/external-folder";
import { askHiddenPassword } from "../ui/hidden-access";
import { noteKindOf, tooBigForNote } from "../notes/note-file";
import { AUTO_NOTE_SETTINGS, setAutoDates } from "../notes/note-dates";
import { setPropTypes } from "../notes/prop-types";
import { CARD_SCALE, notePageHeight, setNoteItemMeta, setNoteLook, setNotePictures, setNoteStyles, setShownProps } from "../notes/note-preview";
import { anyNoteDirty, leaveAllNotes } from "../ui/note-session";
import { mountFilePanel } from "../ui/file-panel";
import { installPlanner, planner } from "../planner";
import type { FilePanelDeps } from "../ui/file-panel";
import { viewKindNamed } from "../ui/file-views";
import type { CardActions } from "../ui/file-views";
import { ViewState } from "./view-state";
import { mountAgentPresence } from "./agent-presence";
import { classWhen } from "../ui/class-when";
import { mountDesktopSession } from "./desktop-session";
import { openWelcomeScreen, welcomeBridge } from "../ui/welcome-screen";
import { makeTakeScreenshot } from "./take-screenshot";
import { newNoteFile } from "../notes/note-file";
import { cleanFileName } from "../doc/rename-rules";
import { fileInLibrary } from "./library-filing";
import { newNoteName, storeFrame } from "./frames";
import { rasterKey } from "../doc/model";
import type { CanvasObject, ImageObject, ObjectId, TextObject } from "../doc/model";
import { screenToWorld, type ScreenPoint } from "../core/camera";
import type { AssetRecord } from "../assets/asset-library";
import type { Gradient, Paint } from "../doc/paint";
import type { PathObject } from "../doc/model";
import type { JoinChoice } from "../doc/stroke-look";
import { nameWords, shotTags } from "./screenshot";
import { isCard, isFontFile, isPdfFile } from "../assets/file-kind";
import { FILE_CARD_H, FILE_CARD_W } from "../assets/card";
import { pdfCardShape } from "../assets/pdf-engine";
import { setFontCardLook } from "../assets/adapters";
import { fileActionsOf, openOriginalInTab } from "../ui/file-actions";
import { FrameStats } from "./frame-stats";
import { mountHud } from "./hud";
import { installDebugHook } from "./debug-hook";
import { EditorState, copyToolOptions } from "./editor-state";
import type { LayoutCommand } from "./actions";
import { flattenSelection, linkedCopy, seamlessTile } from "./actions";
import { applyBalloonStyle, balloonStyle, balloonsToPaths, canConnectBalloons, connectBalloons, selectedBalloon, selectedLink, selectedShapeText, setBalloonLink, setShapeText } from "./actions";
import { copiedPictureHashes, backdropState, setBackdrop, canSplitPaths, splitPaths, placeCardViews, placeLinesBeside, imageAt, pasteCssPaint, copiedText, setCopiedText, renderedStill, isPlaceholderText, markCopiedPicture, isCopiedPicture, forgetCopiedPicture, applyRotation, showReplaced, arrangeSelection, copySelection, cutSelection, duplicateSelection, pasteObjects, layoutSelection, clearFlag, deleteSelection, groupSelection, importImages, moveAbove, moveLayers, setStackOrder, tagObjects, resetRotation, resetProportions, resettable, resetSize, sizeResets, recolourOldInk, svgWarningOfTargets, svgWarningOfSelection, extractFrame, placePictureBeside, applyLayoutStyle, canTakeLayoutStyle, laidOutSheetOfSelection, arrangeAsLayout, pruneSelection, redo, setFlag, setMedia, setFlagOn, setOpacityOn, setBlendOn, setLookAsOne, renameLayer, ungroupSelection, undo, selectedPaint, sheetWithContents, previewPaint, commitPaint, combineSelection, canCombine, selectedOutline, commitOutline, setStroke, selectedDashNumbers, commitDashNumbers, selectedArrows, commitArrows, selectedMiterAngle, commitMiterAngle, selectedShape, commitShape, selectedCorners, commitCorners, selectedSmoothing, commitSmoothing, selectionPaints, recolour, initialShapeState, setInitialShape, resetToInitialShape, groupJoinMode, addToBooleanGroup, takeOutOfBooleanGroup, convertTextToPath, simplifySelection, canSimplify, outlineStroke, setWidthProfile, canOutlineStroke, makeMask, makeClippingMask, canMakeMask, changeMask, selectTheMask, canReleaseMask, selectedMask, startBrushMask, paintMask, divide, startShapeBuilder, finishShapeBuilder, canDivide, canFillGaps, fillAllGaps, startGapFill, finishGapFill, makeNetwork, releaseNetwork, canMakeNetwork, canReleaseNetwork, strokeToPath, canStrokeToPath, setTextOnPath, canSetOnPath, canSetInShape, setTextInShape, takeTextOffPath, canTakeOffPath, canOutline, booleanSelection, releaseBoolean, flattenBoolean, canExportSvg, exportTarget, buildTarget, exportTargets, exportEachTargets, canSheetEach, sheetEach, svgOfTarget, pdfVectorOfTarget, svgOfSelection, importSvg, vectorisePictures, setSheetClip, sheetSelection, releaseSheets, selectedPin, setPin, canFitSheet, fitSheet, autoLayoutOf, autoLayoutState, setAutoLayout, autoLayoutShortcut, patchAutoLayout, setSheetLayout, selectedInLayout, setInLayout, sheetRatio, ratioOfSheet, setSheetRatio, sheetScalesContents, setSheetScale, boxOnSheet, moveOnSheet, resizeOnSheet, fitOnSheet, canFitOnSheet, canDetach, detachSelection, selectedTextStyle, setTextStyle, croppablePicture, isCropped, uncropPicture, selectedFlip, flipSelection, unflipPictures, selectedAdjust, pictureCount, applyGradientMap, paintTargetCount, selectionColours, previewAdjust, commitAdjust, copyAdjustments, pasteAdjustments, canPasteAdjustments, copyRenderedPicture, bakePicture, sizeResetBlock, matchSize, sizable } from "./actions";
import { attachNavigation } from "../interaction/navigation";
import { attachTools, selectCopies, selectEverything } from "../interaction/tools";
import type { MakeShape, ToolHooks } from "../interaction/tools";
import type { ItemLabel } from "../render/item-label";
import { createFocusCycle, focusObjects, stepToNeighbour } from "../interaction/item-navigation";
import { gridStep, setGridLook } from "../render/canvas2d-renderer";
import type { Theme } from "../render/canvas2d-renderer";
import { projectObject, type ScreenBox } from "../render/projection";
import type { SceneTheme } from "../render/scene-renderer";
import { hiddenInView, visibleObjects } from "../render/scene-view";
import { type TextureHost, setTextureHost } from "../render/texture";
import { isTexture } from "../doc/texture";
import { createTextureHost } from "./texture-host";
import { pickAll } from "../render/hit-test";
import { dimHits, revealHits, scrollReveal, type RevealWhy } from "../interaction/reveal";
import { ownerOf } from "../doc/belongs";
import { syncScroll } from "../ui/bar";
import { parseHex, rgbToOklch } from "../colour-picker/colour";
import { canvasItems, installNoBrowserMenu, mountContextMenu, showContextMenu } from "../ui/context-menu";
import { openBatchRename } from "../ui/batch-rename";
import { HIDDEN_LOCKED, askCurrentPassword, forgetHiddenPassword, hiddenModeOn, hiddenRemembered, lockHidden, onHiddenRemembered } from "../ui/hidden-access";
import { typeOfName } from "../storage/workspace-names";
import { openLockScreen } from "../ui/lock-screen";
import { renderedPicture } from "../render/adjust-image";
import { freeNameIn } from "../doc/file-names";
import { MAX_COPIED_SVG, namePasted, onHiddenCopyNotice, onePerPicture, setHiddenCopySeconds, svgCopy, writeSystemClipboard, type ClipboardFiles } from "./system-clipboard";
import { DocumentStore } from "../doc/document-store";
import { cameraIn, isCoarse } from "../scene/frame-index";
import { depthOf } from "../core/frames";
import { AssetLibrary, MAX_IMPORT_BYTES } from "../assets/asset-library";
import { openBrowserStorage } from "../storage/idb-storage";
import { startLocalCopy } from "../settings/local-copy";
import { openDesktopStorage } from "../storage/desktop-storage";
import { desktopBridge } from "../storage/desktop-bridge";
import { folderPath, meta, visibleFolders } from "../assets/asset-catalog";
import type { FolderFile, OpenHooks, Storage, TidyPreview } from "../storage/store";
import type { SaveState } from "../storage/canvas-persistence";
import { Session } from "./session";
import { mountNavigator } from "../ui/navigator";
import { checkLock } from "../assets/hidden-lock";
import { onStartStep, startStep } from "./startup-log";
import { mountLibraryFolderCard } from "../ui/library-folder-card";
import { confirmReset } from "../ui/reset-dialog";
import { beginProgress, type Progress } from "./progress";
import { be, plural } from "../doc/plural";
import { installAutoIndex } from "../storage/auto-index";
import { fmtBytes } from "../ui/format";
import { runSaveLibraryFile } from "../ui/archive-ui";
import { type ToolbarActions, mountToolbar, toolIcon } from "../ui/toolbar";
import type { FontChoice } from "../ui/font-choice";
import { initColourPopover, openColourPopover } from "../ui/colour-popover";
import { iconCursor, toolCursor } from "../ui/tool-cursor";
import { groupLabel, labelOf, mountLayersPanel } from "../ui/layers-panel";
import { mountMediaPlayer } from "../ui/media-player";
import { mountBookmarksPanel } from "../ui/bookmarks-panel";
import { DPR_CAP, QualityGovernor } from "./quality";
import type { QualityLevel } from "./quality";
import { startErrorLog } from "./diagnostics";
import { BookmarkList, captureThumb } from "./bookmarks";
import { updateThumbs } from "./bookmark-thumbs";
import { mountDevPanel } from "../ui/dev-panel";
import { mountAssetsView } from "../ui/assets-view";
import { SETTINGS_TABS, mountSettingsView } from "../ui/settings-view";
import { goHome, panStep, zoomByStep } from "../interaction/navigation";
import { mountHintLine } from "../ui/hint-line";
import { closeMoreMenu, openMoreMenu, setMenuAvoid } from "../ui/more-menu";
import type { MenuItem } from "../ui/more-menu";
import { ICONS } from "../ui/icons";
import { mountContextBar } from "../ui/context-bar";
import type { ContextActions } from "../ui/context-bar";
import { mountPropertiesLayout } from "../ui/properties-layout";
import { setHintKeys, setPropsWhere } from "../ui/tool-hint";
import { installCombobox } from "../ui/combobox";
import { installTooltips } from "../ui/tooltip";
import { installMenuKeys } from "../ui/more-menu";
import { chooseDialog, confirmDialog, promptDialog, promptFields } from "../ui/confirm";
import { currentBusy, openBusyScreen, openStartScreen } from "../ui/busy-screen";
import { canSwitchWorkspace, openWorkspaceSwitcher } from "../ui/workspace-switch";
import type { BusyScreen } from "../ui/busy-screen";
import { extractPalette } from "../assets/extract-palette";
import { meshFrom } from "../doc/mesh";
import { contentOf } from "../assets/library-match";
import { mountTagsPanel } from "../ui/tags-panel";
import { mountStylesPanel } from "../ui/styles-panel";
import { modelViewInFront } from "../ui/model-front";
import { columnsOf, layoutNow, layoutOverflow } from "../doc/auto-layout";
import type { ModelLook } from "../assets/model-look";
import { nameOfLink } from "./style-sync";
import { followMerged, followModes, styleCommands, stylePaint, stylesTold, withStyles } from "./style-commands";
import { PanelDock } from "../ui/panel-dock";
import { mountAdjustPanel } from "../ui/adjust-panel";
import { mountPatternPanel } from "../ui/pattern-panel";
import { balloonLook, rememberBalloonLook, validLook } from "../doc/balloon-geometry";
import type { BalloonActions } from "../ui/balloon-bar";
import { makePattern, makePatternEach, newPatternSession, patternBox, patternTargetLabel, patternTargets, foundPattern, sessionPattern } from "./pattern";
import { cleanValues, generatorById } from "../gen";
import { mountCanvasSearch } from "../ui/canvas-search";
import { mountNotices } from "../ui/notices";
import { FIXED_SHORTCUTS, TOOL_COMMAND, TOOL_NAME, TOOL_ORDER, navForKey, toolForKey } from "../settings/shortcuts";
import { KEY_COMMANDS, Keymap, comboOfEvent, displayCombo, installKeymap } from "../settings/keymap";
import { randomEmptyView, viewIsEmpty } from "../interaction/random-view";
import { renderExport } from "./export-render";
import type { Background, ExportTarget } from "./export-render";
import { type DrawHost, drawCommands } from "./draw-commands";
import { type FontRow, fontNamed, fontRows, noFont } from "./draw-words";
import { type Drawing, boxIn, fillTold, sheetView, CANVAS, boxRow, freeBeside, putBeside } from "./draw-items";
import * as D from "../core/dyadic";
import { translate } from "../doc/edit-ops";
import { openExportDialog, exportAgain, setExportChoices, exportedBefore, exportPresetSummary, type ExportPreset } from "../ui/export-dialog";
import { mountViewSwitch } from "../ui/view-switch";
import { followFrameSetting, mountWindowRow } from "../ui/window-frame";
import { followScrolling } from "../ui/scrollbars";
import type { AppView } from "../ui/view-switch";
import { entriesOfDrop, fileByFolders, filesOfEntries, hasFolder } from "./directory";
import { isArchiveFile, runExport, runExportChanges, runAdvancedExport, runExportFiles, runImport, takeAfterReload, takeStayUnlocked } from "../ui/archive-ui";
import { addText, copyText, mountTextEditor } from "../ui/text-editor";
import { createOtherCanvases } from "../canvas/other-canvases";
import { createAgentCanvases } from "./agent-canvases";
import { syncIndex } from "../scene/spatial-index";
import { FontLoader, whyNotFont } from "./font-loader";
import { fontFor, onFontsChange } from "../text/fonts";
import { isArtFile } from "../assets/art-preview";
import { PHOTOCRAFT_FEATURES, createPhotoCraft } from "../artcraft/photocraft/app";
import { mountPaintingHost } from "../ui/painting-host";
import { vectorLayers } from "./vector-layer";
import { describeFile } from "../assets/file-kind";
import { styleOf, toolLook } from "../text/text-style";
import { installTextFont } from "../text/inter";
import { keepSpaces, plainText } from "../text/markdown";
import { descendantsOf, isContainer, rootsOf, withDescendants } from "../doc/containers";
import { textureFrom } from "../doc/texture";
import { isResult } from "../doc/boolean-group";
import { CameraHistory } from "./camera-history";
import { mountTour } from "./tour";
import { EXPORT_KIND, EXPORT_NAME_KIND, LAYOUT_STYLE_KIND, RATIO_KIND, type StyleItem } from "../assets/styles";
import type { SheetLayout } from "../doc/model";
import { formatRatio, parseRatio } from "./export-size";
import { setColourStyles } from "../ui/colour-popover";
import { setTextureHooks, textureHooks } from "../ui/texture-editor";
import { createTextureHooks } from "./texture-actions";
import type { Brush } from "../doc/brush";
import type { Adjust } from "../doc/adjust";
import { downloadSelection, pickedFiles } from "./download";
import { mountCommandPalette } from "../ui/command-palette";
import { commands, pressCommand } from "../commands/registry";
import { commandGuard, internal } from "../commands/guard";
import { guardStorage } from "../storage/guarded";
import { REASON } from "../commands/types";
import type { Options } from "../commands/types";
import { canvasCommands, ITEMS_MAX, OLD_CANVAS_IDS, type CanvasActions, type ItemRow } from "./canvas-commands";
import type { ShapeKind } from "../doc/path";
import { answer } from "./agent-link";
import { mountMacroPanel } from "../ui/macro-panel";
import { mountActivity } from "../ui/activity-panel";
import { Macros, forgetDeviceMacros, loadMacros, type Macro, type MacroStore } from "../commands/macros";
import { barCommands } from "../commands/from-bars";
import { setSetting, settingCommands, settingsCore } from "../commands/settings-commands";
import type { Command } from "../ui/command-palette";
import { AssetNames } from "./asset-names";
import { PRIVACY_KEYS, SETTINGS, SettingsStore, refusedToAgents } from "../settings/settings";
import { DEFAULT_INK, newInk, setCanvasInk } from "../render/ink";
import { isGradient, paintFromText, paintToText } from "../doc/paint";

/** How long the canvas rests (no frame drawn) before the decoded pictures not on the screen are let go (B125). */
const REST_RELEASE_MS = 30_000;


declare const __CANVAST_VERSION__: string;

function readTheme(el: HTMLElement): Theme & SceneTheme & { ink: string } {
  // A token may hold var() and calc() (the hue and colourfulness dials); a probe element resolves it to the plain colour the canvas can draw with.
  const probe = document.createElement("span");
  probe.style.display = "none";
  el.appendChild(probe);
  const v = (name: string): string => {
    probe.style.color = "";
    probe.style.color = `var(${name})`;
    return getComputedStyle(probe).color;
  };
  const theme = {
    background: v("--canvas-bg"),
    grid: v("--canvas-grid"),
    axis: v("--canvas-axis"),
    landmark: v("--canvas-landmark"),
    landmarkLabel: v("--canvas-landmark-label"),
    selection: v("--canvas-selection"),
    handleFill: v("--canvas-handle-fill"),
    sharp: el.dataset["corners"] === "sharp",
    lasso: v("--canvas-lasso"),
    imagePlaceholder: v("--canvas-image-placeholder"),
    imageLocked: v("--canvas-image-locked"),
    ink: v("--canvas-ink"),
    danger: v("--canvas-danger"),
    dangerWash: v("--canvas-danger-wash"),
    builderOn: v("--canvas-builder-on"),
    builderSoft: v("--canvas-builder-soft"),
    builderOff: v("--canvas-builder-off"),
    guide: v("--canvas-guide"),
  };
  probe.remove();
  return theme;
}

const SAVE_TEXT: Record<SaveState, string> = {
  verified: "Saved (verified)",
  committed: "Saved",
  queued: "Unsaved changes…",
  saving: "Saving…",
  readonly: `Read-only (${readOnlyWhy()})`,
  conflict: "Not saved — changed in another tab; reload to continue",
  error: "Save failed — changes are only in memory",
  unavailable: "Storage unavailable — changes are only in memory",
};

async function start(): Promise<void> {
  // (the page read to its end first: PhotoCraft's data block comes after this script, and a slow load could reach the PhotoCraft tab's
  // check before it, leaving the tab out until the next start)
  if (document.readyState === "loading") await new Promise((ok) => document.addEventListener("DOMContentLoaded", ok, { once: true }));
  installCombobox(); // (every dropdown of the app opens the one list: ui/combobox.ts, ADR 0198)
  installDoubleReset(); // (a double-click on a value's name puts it back: before the tooltips, so a name says so in its tip)
  installRangeDrag(); // (a slider held with a pen follows it outside the slider, as with a mouse)
  installTooltips(() => settings.get("ui.hints") === "all"); // (every title shows as the app's own tip, whole inside the window: ui/tooltip.ts, B45)
  const host = document.getElementById("canvas-host")!;
  const canvas = document.getElementById("canvas") as HTMLCanvasElement;
  // (the canvas and what lies on it, the words being typed and the videos: turned and mirrored as one, view.turn)
  const stage = document.createElement("div");
  stage.className = "canvas-stage";
  canvas.replaceWith(stage);
  stage.append(canvas);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) {
    host.textContent = "canvast could not create a 2D drawing surface in this browser.";
    return;
  }

  const doc = new DocumentStore();
  const view = new ViewState(() => doc.space);
  const stats = new FrameStats();
  /** A startup mark (read by the startup benchmark, `startupMarks` in the debug hook): defined first, the frame loop may run before the canvas is loaded. */
  const mark = (name: string): void => void performance.mark(`canvast:${name}`);
  // The canvas engine (src/canvas/canvas-view.ts): the index, the kept picture, the drawing and its frame loop, made once for each view of a canvas.
  let openCanvasId = (): string | null => null; // (the session comes later than the first frame may)
  const engine = createCanvasView({
    canvas, ctx, doc, view, stats,
    editor: () => editor, settings: () => settings, assets: () => assets, assetNames: () => assetNames, theme: () => theme, dpr: () => dpr,
    choicesAt: (at) => choicesAt(at), hintRefresh: () => hintLine.current?.refresh(),
    shown: () => appView === "canvas",
    canvasId: () => openCanvasId(),
    drawn: (ms) => {
      if (!performance.getEntriesByName("canvast:first-frame").length) mark("first-frame");
      stats.record(ms);
      quality.record(ms);
      contextUpdate(false); // (placed again: worked out again only when something else changed)
      propsFollow();
      textFollow(); // (the format bar of the words being typed where the Properties bar is)
    },
  });
  const { index, indexSync, picture, density, objectsUsers, fillUsersOf, invalidate, renderNow } = engine;
  const editor = new EditorState();
  engine.follow(editor); // (drawn again on every change, as every view of a canvas is)
  addCanvasView("main", null, editor, doc); // (the main view, from its start: what follows the view in use reads it; its actions come later)
  /** The main view's parts, by names a function made for any view can default to (its own parameters take the short names). */
  const mainDoc = doc, mainEditor = editor, mainView = view, mainIndex = index;
  const notices = mountNotices(document.body, editor);
  // Device settings (ADR 0017): pen and select options come back after a reload.
  const wiped = finishReset();
  const settings = new SettingsStore();
  settings.wiped = wiped;
  // (any setting by its key, a command from the start: every part of the app writes a setting through it, setSetting)
  // Keep file names turned off renames the files in the workspace folder at once: it is asked first, saying how many and showing two of them
  // (the desktop build; nothing to rename, nothing asked). Whatever turns it off (its switch, the palette, an agent) goes through settings.set.
  let tidyPreview: (() => Promise<TidyPreview>) | null = null;
  const askSetting = (key: string, value: unknown): Promise<boolean> | null => {
    if (key !== "library.keepFileNames" || value !== false || settings.get("library.keepFileNames") === false || !tidyPreview) return null;
    return tidyPreview().then((p) => {
      if (!p.files && !p.folders) return true;
      const what = [p.files ? plural(p.files, "file") : "", p.folders ? plural(p.folders, "folder") : ""].filter(Boolean).join(" and ");
      return confirmDialog({
        title: `Rename ${what}?`,
        lines: [
          `With Keep file names off, files and folders in the workspace folder get tidy names (lowercase, an underscore between words). ${what[0]!.toUpperCase()}${what.slice(1)} will be renamed now.`,
          ...p.examples.map((x) => `“${x.from}” becomes “${x.to}”`),
          "Links in your notes follow the new names. Turning it back on later does not rename them back.",
        ],
        confirmLabel: "Rename them",
        danger: false,
      });
    }, () => true);
  };
  commands.setProvider("settings-core", () => settingsCore(settings, (k) => k in SETTINGS, refusedToAgents, askSetting));
  // The places of the bars are the app's own now, not settings (ADR 0198): the Properties bar near the selection, the Actions bar at the bottom,
  // its group names over its buttons. Their rows are hidden, so a value saved before is put to these, once (the debug hook can still change
  // them: the tests do).
  if (settings.get("ui.barPlaces") < 1 && !settings.fresh) { // (a fresh start has them there already, and writes nothing)
    settings.set("ui.properties", "near");
    settings.set("ui.actions", "bottom");
    settings.set("ui.groupNames", "top");
    settings.set("ui.barPlaces", 1);
  }
  initColourPopover(settings);
  // Every shortcut is a command of the keymap (ADR 0158): the layer that turns the keys the person chose into the keys the handlers hear goes in before any handler.
  const keymap = new Keymap(settings);
  installKeymap(keymap);
  setNoteKeyNames(() => ({ liveOrPreview: keymap.display("notes.liveOrPreview"), source: keymap.display("notes.source") })); // (the notes toolbar's tooltips say the person's keys)
  // Developer tools (the panel, the diagnostics, the test hook): on for a session with #debug at the end of the address (the tests use
  // this), or always once switched on in Settings > Develop (applies after a reload). There is no separate debug build.
  const debug = location.hash.includes("debug") || settings.get("dev.tools");
  // (the tests' build: every change of the person's data made outside a command is reported, and fails the test: commands/guard.ts)
  if (location.hash.includes("debug")) commandGuard.enable();
  /**
   * A change the bars, chips and panels make to what is selected (an outline, corners, a fill, an adjustment): the command edit.property
   * (ADR 0205), when it is final; a live preview while a value is dragged changes nothing kept. Its options are the change itself, in the page:
   * the person's own (an outside caller sets the same with item.* and style.* commands), and no macro records it.
   */
  const asChange = (what: string, run: () => void, final = true): void => void (final ? pressCommand("edit.property", { what, run }) : run());
  commands.setProvider("edit-property", () => [{
    id: "edit.property", group: "Edit", kind: "edit", title: "Change a property", hint: "Of what is selected, from a bar or a panel", risk: "refused", record: false, why: () => null,
    options: [{ name: "what", type: "text", doc: "the property", required: true }, { name: "run", type: "json", doc: "the change (in the page)", required: true }],
    exec: (o) => (typeof o["run"] === "function" ? void (o["run"] as () => void)() : { ok: false, error: "A property is changed from its control in the app." }),
  }]);
  /** The views of a canvas that take drops, by a key of their own: what `canvas.drop` places on (takeDrops, a function used early: here first). */
  const dropViews = new Map<string, () => { doc: DocumentStore; view: ViewState; editor: EditorState; el: HTMLElement } | null>();
  let dropKeys = 0;
  editor.penColor = settings.get("pen.color");
  editor.penWidthPx = settings.get("pen.widthPx");
  editor.penKind = settings.get("pen.kind");
  editor.penTaper = settings.get("pen.taper") === "none" ? null : (settings.get("pen.taper") as Taper);
  editor.penWobble = settings.get("pen.wobble");
  editor.shapeKind = settings.get("shape.kind");
  editor.shapeFill = paintFromText(settings.get("shape.fill")) ?? null;
  editor.otherPaint = { fill: paintFromText(settings.get("balloon.fill")) ?? null, stroke: paintFromText(settings.get("balloon.stroke")) ?? null }; // (the app starts with Select: the Balloon's colours wait here)
  editor.shapeWidthPx = settings.get("shape.widthPx");
  editor.shapeJoin = settings.get("shape.join") === "default" ? null : settings.get("shape.join") as JoinChoice;
  editor.shapeCap = settings.get("shape.cap");
  editor.shapeAlign = settings.get("shape.align");
  editor.shapeDash = settings.get("shape.dash");
  editor.lockRadius = settings.get("shape.lockRadius");
  editor.shapeSides = settings.get("shape.sides");
  editor.shapeTips = settings.get("shape.tips");
  editor.stabilizer = { on: settings.get("pen.stabilizer.on"), strength: settings.get("pen.stabilizer.strength") };
  editor.followZoom = settings.get("pen.followZoom");
  editor.ignoreFilling = settings.get("select.ignoreFilling");
  editor.lassoFilter = settings.get("lasso.filter");
  editor.snap = settings.get("snap.enabled");
  editor.gridStep = (cam) => (settings.get("snap.grid") ? gridStep(cam, settings.get("ui.pattern")) : null);
  const applyGridLook = (): void => setGridLook({ min: { fine: 16, normal: 32, coarse: 64 }[settings.get("grid.size")], major: { none: 0, "2": 1, "4": 2, "8": 3 }[settings.get("grid.major")], opacity: settings.get("grid.opacity") / 100 });
  applyGridLook();
  setSnapPx(settings.get("snap.reachPx"));
  setHiddenCopySeconds(settings.get("library.hiddenCopySeconds"));
  onHiddenCopyNotice((text) => {
    editor.message = text;
    editor.changed();
  });
  editor.alignBox = settings.get("select.alignBox");
  editor.layersOpen = settings.get("ui.layersOpen");
  editor.bookmarksOpen = settings.get("ui.bookmarksOpen");
  editor.tagsOpen = settings.get("ui.tagsOpen");
  editor.stylesOpen = settings.get("ui.stylesOpen");
  editor.eraserPx = settings.get("eraser.diameterPx");
  editor.eraseWholeGroups = settings.get("eraser.wholeGroups");
  editor.eraseParts = settings.get("eraser.parts");
  // (the tools' options and the panels open, kept for next time as they change: the app's own record, the action that changed them is checked itself)
  let missingTimer: ReturnType<typeof setTimeout> | undefined;
  editor.subscribe(() => internal("the tools' options kept", () => {
    settings.set("pen.color", editor.penColor);
    settings.set("pen.widthPx", editor.penWidthPx);
    settings.set("pen.kind", editor.penKind);
    settings.set("pen.taper", editor.penTaper ?? "none");
    settings.set("pen.wobble", editor.penWobble);
    settings.set("shape.kind", editor.shapeKind);
    // (the Shape tool's fill and the Balloon's colours, whichever is swapped in now: EditorState.otherPaint)
    const balloon = editor.tool === "balloon" ? { fill: editor.shapeFill, stroke: editor.shapeStroke } : editor.otherPaint;
    settings.set("shape.fill", paintToText(editor.tool === "balloon" ? editor.otherPaint.fill : editor.shapeFill));
    settings.set("balloon.fill", paintToText(balloon.fill));
    settings.set("balloon.stroke", paintToText(balloon.stroke));
    settings.set("shape.widthPx", editor.shapeWidthPx);
    settings.set("shape.join", editor.shapeJoin ?? "default");
    settings.set("shape.cap", editor.shapeCap);
    settings.set("shape.align", editor.shapeAlign);
    settings.set("shape.dash", editor.shapeDash);
    settings.set("shape.lockRadius", editor.lockRadius);
    settings.set("shape.sides", editor.shapeSides);
    settings.set("shape.tips", editor.shapeTips);
    settings.set("pen.stabilizer.on", editor.stabilizer.on);
    settings.set("pen.stabilizer.strength", editor.stabilizer.strength);
    settings.set("pen.followZoom", editor.followZoom);
    settings.set("select.ignoreFilling", editor.ignoreFilling);
    settings.set("lasso.filter", editor.lassoFilter);
    settings.set("snap.enabled", editor.snap);
    settings.set("select.alignBox", editor.alignBox);
    settings.set("ui.layersOpen", editor.layersOpen);
    settings.set("ui.bookmarksOpen", editor.bookmarksOpen);
    settings.set("ui.tagsOpen", editor.tagsOpen);
    settings.set("ui.stylesOpen", editor.stylesOpen);
    settings.set("eraser.diameterPx", editor.eraserPx);
    settings.set("eraser.wholeGroups", editor.eraseWholeGroups);
    settings.set("eraser.parts", editor.eraseParts);
  }));
  // Theme chosen in Settings (ui.theme): "system" leaves the attribute off so the operating system decides.
  const applyThemeAttribute = (): void => {
    const t = settings.get("ui.theme");
    if (t === "system") {
      delete document.documentElement.dataset["theme"];
      delete document.documentElement.dataset["cpTheme"];
    } else {
      document.documentElement.dataset["theme"] = t;
      document.documentElement.dataset["cpTheme"] = t; // (the colour picker's own theme switch: its native controls and colours follow the app, not the system)
    }
  };
  // Appearance (Settings > Appearance): attributes and variables on the root, read by the stylesheet.
  // Zen mode (ui.zen): an attribute on the root, read by the stylesheet, and the pressed state of the button beside Home.
  const applyZen = (): void => {
    const on = settings.get("ui.zen");
    if (on) document.documentElement.dataset["zen"] = "on";
    else delete document.documentElement.dataset["zen"];
    document.querySelector('[data-action="zen"]')?.setAttribute("aria-pressed", String(on));
  };
  const applyAppearance = (): void => {
    const root = document.documentElement;
    const bg = settings.get("ui.background");
    // Adaptive theme colour: the hue of the canvas background colour (a grey one has none: the hue set by hand stays). --hue-adaptive is that hue
    // whether or not it is on, for the chip in Settings.
    const bgLch = bg ? rgbToOklch(parseHex(bg) ?? [0, 0, 0]) : null;
    const adaptive = bgLch && bgLch.C > 0.01 ? Math.round(bgLch.h) : settings.get("ui.hue");
    root.style.setProperty("--hue-adaptive", String(adaptive));
    root.style.setProperty("--hue", String(settings.get("ui.hueAdaptive") ? adaptive : settings.get("ui.hue")));
    if (bg) {
      root.style.setProperty("--canvas-bg", bg);
      root.dataset["customBg"] = ""; // the lines and marks on it are made from it (styles.css)
    } else {
      root.style.removeProperty("--canvas-bg"); // the app's own, from the theme
      delete root.dataset["customBg"];
    }
    root.style.setProperty("--vivid", String(settings.get("ui.vivid") / 100));
    if (settings.get("ui.corners") === "sharp") root.dataset["corners"] = "sharp";
    else delete root.dataset["corners"]; // round is the default
    // Where the names of the Actions bar's groups show (under the buttons is the default)
    const names = settings.get("ui.groupNames");
    if (names !== "bottom") root.dataset["groupNames"] = names;
    else delete root.dataset["groupNames"];
    const density = settings.get("ui.density");
    if (density !== "compact") root.dataset["density"] = density;
    else delete root.dataset["density"]; // compact is the default
    const m = settings.get("ui.motion");
    if (m === "system") delete root.dataset["motion"];
    else root.dataset["motion"] = m;
    // How long animations take: the speed choice, and shorter again for "subtle".
    const speed = { slow: 1.6, normal: 1, fast: 0.6 }[settings.get("ui.animSpeed")];
    root.style.setProperty("--anim-speed", String(m === "subtle" ? speed * 0.6 : speed));
    // Gliding between views (ADR 0116): off for reduced motion, and in the test session (a test reads the camera the moment it asks).
    const still = m === "reduce" || (m === "system" && settings.get("nav.respectMotion") && matchMedia("(prefers-reduced-motion: reduce)").matches);
    view.glideMs = debug || still ? 0 : Math.round(settings.get("nav.baseSeconds") * 1000);
    // Said once, when a trip cuts only because of the motion settings (so a cut is never a mystery).
    view.cutReason = debug || !still ? "" : m === "reduce" ? "Animation is set to None" : "your system asks for reduced motion";
    view.travel = settings.get("nav.travel");
    view.distanceAware = settings.get("nav.speed") === "distance";
    view.maxGlideMs = settings.get("nav.maxSeconds") * 1000;
    view.ease = settings.get("nav.ease");
    view.fade = settings.get("nav.fade") ? (o) => void (canvas.style.opacity = o >= 1 ? "" : String(o)) : null;
  };
  let cutTold = false;
  view.onCut = (why) => {
    if (cutTold) return;
    cutTold = true;
    editor.message = `The view jumped because ${why}. Settings → Navigation (Camera travel) and Performance (Animation) change it.`;
    editor.changed();
  };
  applyAppearance();
  applyZen();
  applyThemeAttribute();
  let theme = readTheme(document.documentElement);
  setCanvasInk(theme.ink);
  let dpr = window.devicePixelRatio || 1;
  // Adaptive quality (ADR 0028): slow frames lower the canvas resolution.
  const quality = new QualityGovernor(() => {
    resize();
  });
  // In debug mode (the tests) the level changes only when asked to, so a slow machine cannot change what a test measures.
  quality.pinned = !settings.get("quality.auto") || debug;
  const heldLevel = (): QualityLevel => ({ full: 0, balanced: 1, fast: 2 })[settings.get("quality.level")] as QualityLevel;
  const applyHeldQuality = (): void => {
    if (!debug && !settings.get("quality.auto")) quality.force(heldLevel()); // (off: held at the level asked for)
  };
  const effectiveDpr = (): number => Math.min(window.devicePixelRatio || 1, DPR_CAP[quality.level]);

  let storage: Storage | null = null;
  let storageError = "";
  // Until the workspace is open, a start screen stands in front of the app (nothing can be used half-loaded); it says each step.
  let opening: BusyScreen | null = openStartScreen("");
  void mountWindowRow(); // (in front of the start and lock screens too)
  const NEXT: Record<string, string> = {
    "storage opened": "Reading the workspace",
    "writer lease": "Reading the workspace",
    "tags checked": "Reading the workspace folder",
    "workspace read (and its folder)": "Loading the canvas",
    "canvas loaded": "Checking the library",
    "library checked": "Tidying up unused files",
  };
  const stopSteps = onStartStep((step) => NEXT[step] && opening?.update(null, NEXT[step]));
  try {
    const desktop = desktopBridge();
    const opts: OpenHooks = {
      onBlocked: () => {
        editor.message = "Upgrading storage: close other canvast tabs to continue.";
        editor.changed();
      },
      onVersionChange: () => {
        editor.message = "canvast was upgraded in another tab. Reload this tab to keep working.";
        editor.readOnly = true;
        editor.changed();
      },
      onNotice: (text) => {
        editor.message = text;
        editor.changed();
      },
      onOpening: (detail, fraction) => opening?.update(fraction, detail),
      deleteTo: () => settings.get("storage.deleteTo"),
      hiddenNamesOff: () => settings.get("library.hiddenNamesOff"),
      trashDays: () => Number(settings.get("storage.trashDays")),
      keepFileNames: () => settings.get("library.keepFileNames"),
      sortFiles: () => settings.get("library.sortFiles"),
      noteFileKeep: () => (settings.get("notes.renameOnSave") ? settings.get("notes.nameStyle") === "kept" : null),
      onFileRules: (changed) => void settings.subscribe((key) => (key === "library.keepFileNames" || key === "library.sortFiles") && changed()),
      tidyPreview: (preview) => void (tidyPreview = preview),
    };
    // (a page a host serves reads the host's workspace through it: ADR 0184)
    const guest = desktop ? null : await guestBridge();
    storage = guardStorage(desktop ? await openDesktopStorage(desktop, opts) : guest ? await openDesktopStorage(guest, opts) : await openBrowserStorage(opts));
    startStep("storage opened");
    // (this device's settings and the Library's look, copied in the database too: a newer copy than localStorage's is taken back, B24)
    // (awaited, B59: one read before anything is drawn, so a choice made just before a reload is there from the first frame, not taken back late)
    if (!guest) await startLocalCopy(storage.workspace);
    // (the library folder's link is loaded too, before anything is drawn: an await later in this function lets a frame run early)
  } catch (e) {
    storageError = (e as Error).message;
  }

  // Before any document loads: text bounds come from the bundled font's metrics.
  installTextFont(() => {
    picture.clear(); // text drawn before the font was ready used the interim fallback
    invalidate();
  });
  /** The other views of canvases (Pins), drawn again too when a picture finished loading. */
  const assetsReady = new Set<() => void>();
  const assets = new AssetLibrary(storage?.originals ?? null, () => {
    picture.ready(); // an original finished loading: draw again what showed its placeholder
    invalidate();
    for (const fn of assetsReady) fn();
  });
  // The library folder (ADR 0159): a restart asks permission again, which needs a click in the storage panel.
  externalFolder.subscribe(() => assets.retryAll());
  // Encrypted hidden items (desktop build, ADR 0177): opened, their pictures are read again; locked, they leave memory, every tile
  // that may show one is drawn again (with a padlock), and the Hidden list asks for the password again.
  storage?.hidden?.subscribe(() => {
    if (storage.hidden!.isOpen()) return assets.retryAll();
    forgetHiddenPassword();
    void desktopBridge()?.dropOpened(); // (readable copies of hidden items opened in other apps)
    void assets.dropLocked().then(() => {
      picture.clear();
      invalidate();
    });
  });
  if (storage?.libraryFolder && externalFolder.state === "needs-permission") {
    void storage.libraryFolder.keptHashes().then((h) => {
      if (!h.length) return;
      editor.message = "The library folder needs your permission again: open the storage panel and click Reconnect folder.";
      editor.changed();
    });
  }
  assets.onNotice = (text) => { editor.message = text; editor.changed(); };
  // How much of a long note its card shows (Settings > Notes), for the cards made from now on.
  // Notes' previews on light or dark paper (Settings > Notes > Preview look; Auto follows the app's theme): a change draws their cards again.
  const darkNow = (): boolean => (settings.get("ui.theme") === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : settings.get("ui.theme") === "dark");
  const noteLookNow = () => (settings.get("notes.look") === "auto" ? (darkNow() ? "dark" : "light") : settings.get("notes.look") as "light" | "dark");
  setNoteLook(noteLookNow());
  let redrawNoteCards = (): void => undefined; // (set once the canvas and the library are there)
  const applyNoteLook = (): void => void (setNoteLook(noteLookNow()) && redrawNoteCards());
  settings.subscribe((key) => (key === "notes.look" || key === "ui.theme") && applyNoteLook());
  // Note styles (Settings > Notes): set on every notes editor and drawn page (one style element), and on notes' cards.
  const noteStyleSheet = document.head.appendChild(document.createElement("style"));
  const applyNoteStyles = (): void => {
    const vars = noteStyleVars((k) => settings.get(k));
    noteStyleSheet.textContent = `.me, .me-doc { ${vars} }`;
    if (setNoteStyles(vars)) redrawNoteCards();
  };
  applyNoteStyles();
  settings.subscribe((key) => key.startsWith("notes.style.") && applyNoteStyles());
  // Code blocks' line numbers: one switch for every note (the button in a block's corner, or Settings)
  setCodeNumbers(settings.get("notes.codeNumbers"));
  settings.subscribe((key) => key === "notes.codeNumbers" && setCodeNumbers(settings.get("notes.codeNumbers")));
  setShownProps(settings.get("notes.cardProps"));
  settings.subscribe((key) => {
    if (key === "notes.cardProps" && setShownProps(settings.get("notes.cardProps"))) redrawNoteCards();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyNoteLook); // view-state: (the system's light or dark)
  const autoDatesNow = (): void => setAutoDates({ on: settings.get("notes.autoDates"), created: settings.get("notes.createdKey"), modified: settings.get("notes.modifiedKey"), format: settings.get("notes.dateFormat"), title: settings.get("notes.titleKey"), titleFrom: settings.get("notes.titleFrom"), rename: settings.get("notes.renameOnSave"), nameFrom: settings.get("notes.nameFrom"), nameStyle: settings.get("notes.nameStyle"), renameDays: settings.get("notes.renameDays") });
  autoDatesNow();
  settings.subscribe((key) => AUTO_NOTE_SETTINGS.includes(key) && autoDatesNow());
  setPropTypes(settings.get("library.propTypes"));
  settings.subscribe((key) => key === "library.propTypes" && setPropTypes(settings.get("library.propTypes")));
  // A card's labels say what the details panel says, written into the note's file or not.
  setNoteItemMeta(async (hash) => {
    const e = await session.catalog?.entry(hash).catch(() => undefined);
    return e ? { tags: e.tags ?? [], note: e.note ?? "", fields: e.fields ?? [] } : null;
  });
  // A note's preview (its card, its thumbnail) shows the pictures, videos and sounds it links to: a picture's own file, else the
  // item's library thumbnail (a video's picture, a sound's waveform). Never a hidden item's (a preview is kept as a thumbnail).
  setNotePictures(async (noteHash, link) => {
    const e = await session.linkedItem(noteHash, link);
    if (!e || e.hidden || !(e as { present?: boolean }).present) return null;
    const still = e.type.startsWith("image/") && e.type !== "image/gif" && !e.card;
    const blob = still ? (await assets.record(e.hash).catch(() => undefined))?.blob : (await session.catalog?.thumb(e.hash).catch(() => undefined))?.blob;
    return blob ? { blob, type: e.type } : null;
  });
  // The desktop build: files that appear in library/ outside the app are imported where they lie (ADR 0177).
  if (storage?.folderSync) assets.bigImport = (file) => storage!.folderSync!.importBig(file);
  // (a single file saved again says its result only: a bar is for a batch)
  const OUTSIDE_BATCH = 10;
  let lookingAt: Progress | null = null;
  /** Files added or saved again in the workspace folder outside the app, taken into the library where they lie. */
  const takeInFiles = async (files: FolderFile[]): Promise<void> => {
    let n = 0;
    const followed: string[] = [];
    const adding = files.length >= OUTSIDE_BATCH ? beginProgress(editor, "outside-add", "Adding new files to the library") : null;
    for (const [i, f] of files.entries()) {
      adding?.update(i / files.length, `${i} of ${files.length}`);
      try {
        // Too big to read into the page: taken in from its hash alone, as a card.
        const hash = f.size !== undefined && f.size > MAX_IMPORT_BYTES && f.hash ? await f.hash() : null;
        const blob = hash ? null : await f.read();
        if (!hash && !blob) continue;
        const { record } = hash ? await assets.importLargeFound(f.name, typeOfName(f.name), f.size!, hash, f.path) : await assets.importFileDetailed(new File([blob!], f.name, { type: typeOfName(f.name) }), false, f.path);
        if (f.folderId) await storage!.catalog.updateMeta(record.hash, { addFolders: [f.folderId] });
        if (f.hidden) await storage!.catalog.updateMeta(record.hash, { hidden: true });
        if (f.meta) await storage!.catalog.updateMeta(record.hash, { addTags: f.meta.tags, favorite: f.meta.favorite, note: f.meta.note, fields: f.meta.fields });
        // (an item's file saved again by the program it is worked on in: what was placed of it follows the new version)
        if (!f.follows && noteKindOf(f.name)) await session.adoptNoteProps(record.hash); // (a note's YAML: its tags, note and fields)
        if (f.follows) {
          await session.followAsset(f.follows, record.hash, { w: record.pixelW, h: record.pixelH });
          if (!f.savedInApp) followed.push(f.name);
          continue;
        }
        n++;
      } catch (e) {
        console.warn(`canvast: ${f.path} could not be taken into the library: ${(e as Error).message}`); // (left where it is)
      }
    }
    adding?.done();
    if (followed.length) {
      editor.message = followed.length === 1 ? `“${followed[0]}” was changed outside the app: the library and the canvases show the new version.` : `${plural(followed.length, "file")} were changed outside the app: the library and the canvases show the new versions.`;
      editor.changed();
    }
    if (!n) return;
    editor.message = `${n === 1 ? "A new file" : `${n} new files`} in the workspace folder ${n === 1 ? "was" : "were"} added to the library.`;
    editor.changed();
  };
  storage?.folderSync?.start({
    looking: (done, total) => {
      if (total < OUTSIDE_BATCH) return;
      lookingAt ??= beginProgress(editor, "outside-look", "Looking at new files in the workspace folder");
      lookingAt.update(done / total, `${done} of ${total}`);
      if (done < total) return;
      lookingAt.done();
      lookingAt = null;
    },
    // (the app taking in what changed in the folder outside it: its own work, never a command of the person's, ADR 0205)
    importFiles: (files) => internal("files added or changed in the workspace folder outside the app", () => takeInFiles(files)),
    libraryChanged: () => {
      assets.retryAll(); // (a relinked file: its pictures are read again)
      session.libraryChanged();
      // (Settings: Remove missing items: after a look through the folder, the items whose file is gone leave the library; off by default)
      if (settings.get("library.removeMissing")) {
        clearTimeout(missingTimer);
        missingTimer = setTimeout(() => void internal("missing items removed by the setting", () => session.removeMissing(true)).catch(() => undefined), 2000);
      }
    },
    itemMoved: (m) => internal("a file moved in the workspace folder outside the app", () => session.movedOutside(m)),
    beforeCheck: () => session.persistence.flush(),
    // A readable file put in .hidden/ while the hidden items are locked: their password is asked at once, and the file is encrypted then.
    hiddenNeedsKey: (names) => {
      if (document.querySelector("dialog[open]")) return; // (another question is open: the next change asks)
      void askHiddenPassword(session, `${names.length === 1 ? `“${names[0]}” was` : `${names.length} files were`} put in the hidden folder (.hidden/) and ${names.length === 1 ? "is" : "are"} still readable there. Enter the password of the Hidden items to encrypt ${names.length === 1 ? "it" : "them"} now.`);
    },
    canvasesChanged: (ids) => internal("canvases changed in the workspace folder outside the app", () => session.outsideChanged(ids)),
  });
  assets.setBudget(Number(settings.get("cache.decodedMb")) * 2 ** 20);
  /** The library for what makes a file or a copy: hidden items always a padlock there (see `syncReveal`). */
  const filesAssets = assets.forFiles();
  const textureHost = createTextureHost({ doc, index, assets: filesAssets, theme: () => theme, editor });
  // (a pattern is made of its own canvas's objects: another canvas's while an AI agent works on that one)
  const textures = mainOrStaged<TextureHost>(textureHost, (v) => v.texture);
  setTextureHost(textures); // (texture fills, ADR 0154)
  // A gesture on a source of an objects fill (moving, turning, resizing, recolouring it): the fill follows at each step, not on release.
  let livePreview: EditorState["preview"] | null = null;
  let liveUsers: string[] = [];
  // (also at each step of a move, which only redraws: a texture made of the moved things follows it)
  const followPreview = (): void => {
    const p = editor.preview;
    if (p === livePreview) return;
    livePreview = p;
    const users = p.kind === "none" || p.kind === "edit" || !objectsUsers.size ? [] : fillUsersOf(editor.previewIds());
    if (users.length) textureHost.live(true);
    else if (liveUsers.length) textureHost.live(false);
    if (users.length || liveUsers.length) picture.changed(new Set([...users, ...liveUsers]));
    liveUsers = users;
  };
  editor.subscribe(followPreview);
  editor.subscribeRedraw(followPreview);
  applyHeldQuality();
  // The fonts texts are set in (ADR 0127): read from the library when a text names one; when one arrives, text made without it is drawn and measured again.
  const fontLoader = new FontLoader(async (hash) => (await assets.record(hash))?.blob);
  const wantFonts = (objs: Iterable<CanvasObject | undefined>): void => {
    for (const o of objs) {
      if (o?.kind !== "text") continue;
      if (o.assetId && fontLoader.state(o.assetId) === undefined) void fontLoader.ensure(o.assetId);
      for (const m of o.md.matchAll(/font-family:([0-9a-f]{64})/gi)) if (fontLoader.state(m[1]!.toLowerCase()) === undefined) void fontLoader.ensure(m[1]!.toLowerCase());
    }
  };
  doc.subscribe((_source, changed) => wantFonts(changed ? [...changed].map((id) => doc.get(id)) : doc.all()));
  onFontsChange(() => {
    doc.refresh(new Set([...doc.all()].filter((o) => o.kind === "text" && (o.assetId || o.md.includes("font-family:"))).map((o) => o.id)));
    picture.clear();
    invalidate();
  });
  // Decoded images nothing has asked for lately are released when over budget, even if nothing is drawn (ADR 0027): a moment after the
  // canvas draws (a timer that ran for ever woke the page every 2 s at rest). At rest a while, the pictures not on the screen go too, so a
  // canvas left open does not hold every picture it showed earlier (B125, B68).
  let evictTimer = 0, restTimer = 0;
  const atRest = (): void => {
    if (appView === "canvas") assets.releaseExcept(engine.shownAssets());
  };
  const evictSoon = (): void => {
    // (looked at again while it is over the budget with pictures just used, until they are idle and can go)
    evictTimer ||= window.setTimeout(() => ((evictTimer = 0), assets.evict() && evictSoon()), 2000);
  };
  stats.onDrawn(() => {
    evictSoon();
    window.clearTimeout(restTimer);
    restTimer = window.setTimeout(atRest, REST_RELEASE_MS);
  });

  /** The tools' way to make a shape or a sheet without a drag (`item.create`). */
  interface ViewTools { make: MakeShape | null; mover: { move(ids: readonly ObjectId[], dx: number, dy: number): boolean; scale(ids: readonly ObjectId[], fixed: ScreenPoint, kx: number, ky: number): boolean; scaleAll(ids: readonly ObjectId[], fixed: ScreenPoint, k: number): boolean; rotate(ids: readonly ObjectId[], degrees: number, to: boolean): boolean; nodes(id: ObjectId, sub: PathObject["sub"]): boolean } | null }
  const toolsByView = new WeakMap<EditorState, ViewTools>();
  /** Of one view of a canvas, by its editor. */
  const toolsOf = (e: EditorState): ViewTools => toolsByView.get(e) ?? toolsByView.set(e, { make: null, mover: null }).get(e)!;

  let appView: AppView = "canvas";
  let contextUpdate: (full?: boolean) => void = () => undefined;
  let propsFollow: () => void = () => undefined;
  let textFollow: () => void = () => undefined; // (set once the text editor is made: a frame can come before)
  const drawCount = (): number => engine.draws();

  const session = new Session(storage, doc, view, editor, assets);
  openCanvasId = () => session.current?.canvasId ?? null;
  session.settingsHook = { snapshot: (withPrivacy) => Object.fromEntries(Object.entries(settings.snapshot()).filter(([k]) => (withPrivacy || !PRIVACY_KEYS.includes(k)))), privacySet: () => PRIVACY_KEYS.some((k) => settings.isSet(k as never)), restore: (s) => settings.restore(s), restorable: (s) => settings.restorable(s), getAuto: () => settings.get("storage.autoIndex"), setAuto: (on) => void settings.set("storage.autoIndex", on), workspace: () => settings.workspaceValues(), adopt: (from) => void settings.adoptWorkspace(from), localAt: () => settings.workspaceAt() };
  // A workspace setting changed here (not one just taken from the workspace) is kept in the workspace: once for many at a time (an import).
  let wsSettingsDue = false;
  settings.subscribe((key) => {
    if (SETTINGS[key].scope !== "workspace" || settings.adopting || wsSettingsDue) return;
    wsSettingsDue = true;
    queueMicrotask(() => {
      wsSettingsDue = false;
      void session.saveWorkspaceSettings(settings.workspaceValues());
    });
  });
  // A file card on a canvas shows its custom thumbnail (a shown library item's, or an uploaded normal one): never a hidden one.
  assets.customPicture = async (hash) => {
    const e = await session.catalog?.entry(hash);
    const t = e && !meta(e).hidden ? meta(e).thumb : null;
    if (!t) return null;
    const target = await session.catalog?.entry(t);
    const own = target && !meta(target).hidden ? (await session.catalog?.thumb(t).catch(() => undefined))?.blob : undefined;
    return own ?? (await storage?.customThumbs.get(t).catch(() => null)) ?? null;
  };
  // (desktop only: the browser has no trash to send a file to, so the setting does nothing there even when a backup brought it)
  session.writeNoteFiles = () => settings.get("notes.writeProps");
  session.deleteAtOnce = () => !!desktopBridge(); // (the desktop app: a deleted item's file goes into .trash at once, the trash being the way back)
  let opened = false; // (the workspace is open: past the lock screen, its session started)
  // The desktop build's session: sharing, hidden media, closing, long writes (src/app/desktop-session.ts)
  mountDesktopSession({ view, session, storage, opened: () => opened });
  // Objects that follow a saved colour or gradient (ADR 0157) are brought in step when the style changes and when a canvas is opened: one undo
  // step while there is history; right after opening there is none, so the change is quiet.
  const followStyles = (): void => {
    const next = followMerged(doc, session.styles);
    if (!next.length || editor.blockEdit()) return;
    doc.refit("Update from the saved style", next);
  };
  DocumentStore.follow = (d, next) => followModes(d, next, session.styles);
  session.styles.subscribe(followStyles);
  doc.subscribe((source, changed) => {
    if (source === "load" && changed === null) followStyles();
  });
  // Hidden library items are drawn as a padlock on every canvas, whatever the password state, until they are shown again.
  const namesForgotten = new Set<string>();
  const syncHidden = async (): Promise<void> => {
    const hidden = await session.catalog?.hiddenHashes().catch(() => null);
    if (hidden) {
      // (newly hidden: at the start every hidden item, a batch at a time, for an item hidden on another device)
      const fresh = [...hidden].filter((h) => !namesForgotten.has(h));
      for (const h of fresh) namesForgotten.add(h);
      // (what follows an item hidden, here or on another device: the app's own)
      for (let at = 0; at < fresh.length; at += 1000) void internal("hidden items keep no name on a canvas", () => session.forgetPlacedNames(fresh.slice(at, at + 1000))).catch(() => undefined);
    }
    if (hidden && assets.setHidden(hidden)) {
      assetNames.clear();
      picture.clear();
      invalidate();
    }
  };
  session.subscribeAssets((_meta, usageOnly) => void (usageOnly || syncHidden()));
  // Hidden items' pictures on the canvas (the screen only): while Settings > Privacy remembers the Hidden password and it was given
  // here, or while hidden mode is on outside the library (Stay in hidden mode); and, in the desktop app, while their key is open. What makes a file uses `filesAssets`, and a capture of the screen is drawn with
  // padlocks first (`padlocked`), so nothing readable of them leaves the app.
  // The file panel (file-panel.ts): made once the library view is, which it imports through.
  let pinsWindows: ReturnType<typeof mountPins> | null = null;
  let notePanel: { open(hash: string, card?: CardActions): Promise<boolean>; close(): Promise<boolean>; closeHidden(): void } = { open: async () => false, close: async () => true, closeHidden: () => undefined };
  const syncReveal = (): void => {
    const on = ((settings.get("library.hiddenRemember") && hiddenRemembered()) || hiddenModeOn()) && (storage?.hidden ? storage.hidden.isOpen() : true);
    if (on === assets.revealing) return;
    if (!on) notePanel.closeHidden(); // (nothing hidden stays open on a canvas once hidden items are no longer shown)
    void planner()?.hiddenChanged(on); // (nor in the Notes view; its lists show them or not)
    pinsWindows?.refresh(); // (Pins' galleries show hidden pictures only while they show here)
    assets.reveal(on);
    assetNames.clear();
    picture.clear();
    invalidate();
  };
  onHiddenRemembered(syncReveal);
  /** Run a capture of the screen with hidden items drawn as padlocks (the picture is drawn again before and after). */
  const padlocked = <T>(capture: () => T): T => {
    if (!assets.revealing) return capture();
    assets.revealing = false;
    picture.clear();
    try {
      return capture();
    } finally {
      assets.revealing = true;
      picture.clear();
      invalidate();
    }
  };
  storage?.hidden?.subscribe(syncReveal);
  settings.subscribe((key) => key === "library.hiddenRemember" && syncReveal());
  // A hidden item drawn as a padlock is named "Hidden item" on canvases (its label, the Layers panel): its name is shown only with its picture.
  const assetNames = new AssetNames(async (hash) => {
    const e = await session.catalog?.entry(hash).catch(() => undefined);
    if (!e) return "";
    return e.hidden && !assets.revealing ? `Hidden item${/\.[A-Za-z0-9]{1,8}$/.exec(e.name)?.[0] ?? ""}` : e.name;
  });
  assetNames.subscribe(() => invalidate());
  if (storage) {
    try {
      // A workspace password: nothing of the workspace is read or drawn until it is given.
      const lock = await session.catalog?.lock("workspace").catch(() => null);
      // (checked against the password read here, so the check never waits for the storage, busy right after an import)
      startStep("lock read");
      // (not on the start right after an import: the password was given before it, in this same window)
      const afterImport = takeStayUnlocked(); // (taken in any case, so it never outlives this start)
      if (lock && !afterImport) {
        opening?.close(); // (the lock screen in its place)
        await openLockScreen((typed) => checkLock(lock, typed));
        opening = openStartScreen("");
      }
      await syncHidden(); // (before the first canvas is drawn)
      await session.start();
      opened = true;
      if (session.startup?.kind === "migrated") {
        const m = session.startup.migration;
        editor.message = m.verified
          ? `Upgraded your canvas to the new storage format (${m.copied} objects, verified). The old data was kept.`
          : `Upgrade could not be verified (${m.verifyError ?? "unknown"}). The old data was kept unchanged.`;
      }
      const after = takeAfterReload(); // (an import's result, from before the app started again)
      if (after) editor.message = after;
    } catch (e) {
      editor.message = `Could not open the workspace: ${(e as Error).message}`;
    }
  } else {
    editor.message = `Storage unavailable (${storageError}); work will not be saved.`;
  }
  stopSteps();
  opening?.close();
  opening = null;
  // The desktop app with no workspace to open: this page is its welcome window, the app on an empty canvas with the welcome over it
  const welcome = welcomeBridge();
  if (welcome) void openWelcomeScreen(welcome);
  const persistence = session.persistence;
  // Startup marks (docs/testing/phase-8.md): the canvas is loaded, the index is complete (the first frame is marked where it is drawn).
  mark("loaded");
  void indexSync.ready().then(() => mark("indexed"));
  const selectedPictures = (): ImageObject[] => [...editor.selection].flatMap((id) => { const o = doc.get(id); return o?.kind === "image" ? [o] : []; });
  /** Rename the file of the picked pictures in the library with the library's own dialog; a layer with a name of its own takes the new name too. */
  const renamePictures = async (): Promise<void> => {
    const pics = selectedPictures();
    const hashes = [...new Set(pics.map((o) => o.assetId))];
    const items = (await Promise.all(hashes.map(async (h) => {
      const en = await session.catalog?.entry(h).catch(() => undefined);
      return { id: h, name: en?.name ?? "", ...(en ? { date: en.importedAt } : {}) };
    }))).filter((i) => i.name);
    if (!items.length) return;
    const result = await openBatchRename(items, { noun: items.length === 1 ? "item" : "items" });
    if (!result) return;
    if (!(await session.renameAssets(result.map((r) => ({ hash: r.id, name: r.name }))))) return;
    for (const r of result) assetNames.set(r.id, r.name);
    const newName = new Map(result.map((r) => [r.id, r.name]));
    for (const o of pics) if (o.name && newName.has(o.assetId)) renameLayer(doc, editor, o.id, newName.get(o.assetId)!);
    editor.message = result.length === 1 ? `Renamed to “${result[0]!.name}”.` : `Renamed ${result.length} items.`;
  };
  session.onAssetsRenamed = () => {
    picture.clear(); // cards drawn with the old name
    invalidate();
  };

  const resize = (): void => {
    const room = host.getBoundingClientRect(), r = view.surfaceFor({ width: room.width, height: room.height }), { deg, mirror } = view.turn;
    dpr = effectiveDpr();
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    stage.style.cssText = deg || mirror ? `inset:auto;width:${r.width}px;height:${r.height}px;left:${(room.width - r.width) / 2}px;top:${(room.height - r.height) / 2}px;transform:rotate(${deg}deg) scaleX(${mirror ? -1 : 1})` : "";
    stage.style.filter = view.greys ? "grayscale(1)" : "";
    view.setViewport({ width: r.width, height: r.height });
    invalidate();
  };
  new ResizeObserver(resize).observe(host);
  view.onTurn = () => { resize(); editor.changed(); };
  editor.toWindow = (x, y) => view.toWindow(x, y);
  // view-state: (the system's light or dark)
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    theme = readTheme(document.documentElement);
    setCanvasInk(theme.ink);
    picture.clear();
    invalidate();
  });

  // Backend recovery (ADR 0023): if the browser takes the 2D drawing surface away (a GPU reset, memory pressure), keep the
  // document and the camera, drop every cached raster (they are canvases of their own and may be lost with it), and redraw.
  canvas.addEventListener("contextlost", (e) => {
    e.preventDefault(); // allows the browser to restore the context
    // (a lost surface is drawn black, and the view seemed to blink: the paper shows until it is drawn again)
    stage.style.backgroundColor = canvasHex();
    canvas.style.opacity = "0";
    editor.message = "The browser reset the drawing surface; redrawing.";
    editor.changed();
  });
  canvas.addEventListener("contextrestored", () => {
    picture.clear();
    editor.message = "";
    editor.changed();
    invalidate();
    requestAnimationFrame(() => requestAnimationFrame(() => void ((canvas.style.opacity = ""), (stage.style.backgroundColor = ""))));
  });

  const importFiles = (files: File[]): Promise<unknown> => importImages(files, assets, doc, view, editor);
  /** The fonts in the library, loaded: for the font choices of the toolbar and of the words selected in a text. */
  // (each named as the font names itself, its family and style, "Regular" left out; the file name when the font cannot be read)
  const libraryFonts = async (): Promise<FontChoice[]> => {
    const list = (await session.catalog?.list())?.entries ?? [];
    const fonts = list.filter((e) => e.present && !e.hidden && describeFile(e.name, e.type).category === "Font");
    await Promise.all(fonts.map((e) => fontLoader.ensure(e.hash)));
    return fonts.map((e) => {
      const file = e.name.replace(/\.[A-Za-z0-9]{1,5}$/, "");
      const failed = fontLoader.state(e.hash) === "failed";
      const n = failed ? null : fontFor(e.hash).names;
      const name = n?.family ? (/^(regular|normal|book|roman)$/i.test(n.style) || !n.style ? n.family : `${n.family} ${n.style}`) : file;
      return { hash: e.hash, name, file, unusable: failed ? fontLoader.reason(e.hash) : "" };
    }).sort((a, b) => a.name.localeCompare(b.name) || a.file.localeCompare(b.file));
  };
  /** A pattern fill as a command gives it, made whole (textureFrom): its items, whatever group or sheet they were named by. */
  const patternFrom = (v: Readonly<Record<string, unknown>>, on?: DocumentStore): Paint | { error: string } => {
    if (v["type"] === "mesh") { const m = meshFrom(v); return typeof m === "string" ? { error: m } : m; }
    const doc = on ?? staged()?.doc ?? mainDoc;
    const t = textureFrom(v, (ids) => {
      const objs = commands.expandIds(ids).map((id) => ({ id, o: doc.get(id) }));
      const gone = objs.filter((x) => !x.o);
      return gone.length ? `No item, sheet or group ${gone.slice(0, 3).map((x) => `"${x.id}"`).join(", ")} on this canvas.` : withDescendants(doc.all(), objs.map((x) => x.id));
    }, (src) => textureHooks()?.avg(src) ?? "#808080", (src) => textureHooks()?.mains(src) ?? []);
    return typeof t === "string" ? { error: t } : t;
  };
  /** A fill and a stroke given as saved styles, as their paints with the links to those. */
  const styledPaints = async (o: Options): Promise<{ options: Options; links?: Record<string, string> } | string> => {
    const options: Record<string, unknown> = { ...o }, links: Record<string, string> = {};
    for (const k of ["fill", "stroke"]) {
      const got = await stylePaint(o[k], session.styles);
      if (typeof got === "string") return got;
      if (!got && o[k] && typeof o[k] === "object") {
        const inner = await withStyles(o[k], session.styles);
        if (typeof inner === "string") return inner;
        options[k] = inner;
      }
      if (got) (options[k] = got.paint), (links[k] = got.link);
    }
    return { options, ...(Object.keys(links).length ? { links } : {}) };
  };
  /** The fonts a text can be set in, as a command names them. */
  const drawFonts = async (): Promise<FontRow[]> => fontRows(await libraryFonts(), (h) => fontFor(h).names);
  // PhotoCraft (src/artcraft/photocraft/): ArtCraft's photo editor, its released build, a view of its own; closing it goes back where it came from.
  let viewBeforePhotoCraft: AppView = "canvas";
  const photoCraft = createPhotoCraft({
    doc,
    editor,
    assets,
    session,
    settings,
    fonts: async () => (await libraryFonts()).filter((f) => !f.unusable).map((f) => {
      const n = fontFor(f.hash).names;
      return { hash: f.hash, family: n.family, style: n.style, ext: (/\.(ttf|otf|ttc)$/i.exec(assetNames.get(f.hash) ?? "")?.[1] ?? "ttf").toLowerCase() };
    }),
    renderDeps: () => ({ doc, index, assets: filesAssets, theme }),
    nameOf: (hash) => assetNames.get(hash),
    enterView: () => setView("photocraft"),
    leaveView: () => setView(viewBeforePhotoCraft),
    runningChanged: (on) => {
      const x = document.querySelector<HTMLButtonElement>("[data-photocraft-close]");
      if (x) x.hidden = !on;
    },
  });
  document.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest?.("[data-photocraft-close]")) pressCommand("artcraft.photocraft.close");
  });
  const textEditor = mountTextEditor(host, view, doc, editor, libraryFonts, () => settings.get("ui.properties"));
  textFollow = textEditor.follow;
  const copySelectedMarkdown = (): void => {
    const md = doc.ordered().flatMap((o) => (o.kind === "text" && editor.selection.has(o.id) ? [o.md] : []));
    if (!md.length) return;
    void copyText(md.join("\n\n")).then(() => {
      editor.message = "Copied Markdown";
      editor.changed();
    });
  };
  /** Screen px per local unit of an object at this view (0 when it is not on screen). */
  // (that object alone, projected as the view does: not every object in view, which a large selection asks for on each change)
  /** Px of a sheet at 100% (and of the canvas there) in one of an item's own units, whatever the view shows. */
  const fullPpu = (id: string): number => { const { doc } = staged() ?? { doc: mainDoc }, o = doc.get(id); return o ? 2 ** o.unit : 0; };
  const textPpu = (id: string): number => {
    const { doc, view } = staged() ?? { doc: mainDoc, view: mainView };
    const o = doc.get(id);
    const frame = o && (o.frame ?? doc.space.world);
    const cam = frame && !isCoarse(view.frameCamera, frame) ? cameraIn(view.frameCamera, frame) : null;
    const po = o && cam ? projectObject(o, cam, view.viewport) : null;
    return po && !po.cover ? po.proj.ppu : 0;
  };
  const bookmarkList = new BookmarkList(session, view, doc);
  installMenuKeys();
  const focusCycle = createFocusCycle(doc, view, editor, () => true);
  const canvasSearch = mountCanvasSearch(host, {
    doc,
    editor,
    bookmarks: bookmarkList,
    entry: async (hash) => {
      const e = await session.catalog?.entry(hash);
      return e ? { name: e.name, tags: e.tags ?? [] } : undefined;
    },
    focus: (ids) => focusObjects(doc, view, ids, settings.get("nav.arrive") === "focus"),
    saved: { get: () => settings.get("search.saved.canvas"), set: (v) => setSetting("search.saved.canvas", v) },
    onScreen: (o) => {
      const fc = view.frameCamera;
      const oc = cameraIn(fc, o.frame ?? doc.space.world);
      return isCoarse(fc, o.frame ?? doc.space.world) || !!(oc && projectObject(o, oc, view.viewport, { keepTiny: true }));
    },
  });
  // (a panel of the dock: floating at first, as wide as a page, its own width also when docked)
  const notePanelEl = document.createElement("section");
  notePanelEl.className = "layers-panel note-dock"; // (a dock panel like the others: their look, header and width)
  notePanelEl.dataset["testid"] = "note-panel";
  notePanelEl.hidden = true;
  // The other host (Settings > Notes > Note editor on a canvas: Window): the same panel, centred over a scrim; a press on the scrim closes it.
  const noteWindow = document.createElement("div");
  noteWindow.className = "note-window";
  const noteWindowEl = document.createElement("section");
  noteWindowEl.className = "layers-panel note-dock";
  noteWindowEl.dataset["testid"] = "note-window";
  noteWindowEl.setAttribute("role", "dialog");
  noteWindowEl.hidden = true;
  noteWindow.append(noteWindowEl);
  document.body.append(noteWindow);
  classWhen(noteWindow, "is-empty", () => !!noteWindowEl.hidden, [noteWindowEl], ["hidden"]); // (no scrim while its panel is closed)
  // view-state: (a press beside the note's window closes it)
  noteWindow.addEventListener("pointerdown", (e) => void (e.target === noteWindow && notePanel.close()));
  // The window sizes from every side and corner, staying centred (as the floating panels do: ui/resize-edges.ts)
  let windowSize = { w: 0, h: 0 };
  resizeEdges(noteWindowEl, {
    start: () => void (windowSize = { w: noteWindowEl.offsetWidth, h: noteWindowEl.offsetHeight }),
    move: (dx, dy, edge) => {
      const r = resized({ x: 0, y: 0, ...windowSize }, edge, edge.includes("w") ? 2 * dx : edge.includes("e") ? 2 * dx : 0, edge.includes("n") || edge.includes("s") ? 2 * dy : 0, { w: 320, h: 200 });
      noteWindowEl.style.width = `${Math.min(r.w, innerWidth - 16)}px`;
      noteWindowEl.style.height = `${Math.min(r.h, innerHeight - 16)}px`;
    },
  });
  const notePanelReady = (d: FilePanelDeps): void => void (notePanel = mountFilePanel({ panel: notePanelEl, window: noteWindowEl }, d, () => settings.get("notes.panelMode")));
  let newNoteAt: (at: ScreenPoint, widthPx?: number) => Promise<void> = async () => undefined;
  let makeNoteFiles: () => Promise<void> = async () => undefined;
  /**
   * What the list to choose from holds at a point (one rule for Ctrl+click and a long press): what is under it, top first, with the hidden,
   * locked and mask parts there; then, when it is inside the selection's box, what the selection holds: a lone group's items one level in,
   * or each selected thing (a group or a sheet as one row). Words and connectors say whose they are.
   */
  const choicesAt = (at: ScreenPoint): Choice[] => {
    const fc = view.frameCamera, vp = view.viewport;
    const all = visibleObjects(doc, index, editor, fc, vp);
    const named = (o: CanvasObject): { label: string; icon: string } => {
      const l = labelOf(o, assetNames.map);
      const owner = ownerOf(o);
      const of = owner !== undefined ? doc.get(owner) : undefined;
      return { icon: l.icon, label: of ? `${o.kind === "text" ? "Text" : "Connector"} of ${labelOf(of, assetNames.map).text}` : l.text };
    };
    const one = (o: CanvasObject, from: Choice["from"], why?: RevealWhy): Choice => ({ ids: [o.id], enter: [...(o.groups ?? [])], ...named(o), from, ...(why ? { why } : {}) });
    const out: Choice[] = [
      ...revealHits(all, at.x, at.y).map((po) => one(po.obj, "here")),
      ...dimHits(all, hiddenInView(doc, fc, vp), at.x, at.y).map((d) => one(d.po.obj, "here", d.why)),
    ];
    // (the selection's box from where its things are on screen: the drawn box is not there while Ctrl is held)
    const boxes = all.filter((po) => editor.selection.has(po.obj.id)).map((po) => po.box);
    const inBox = boxes.length > 0 && at.x >= Math.min(...boxes.map((b) => b.minX)) && at.x <= Math.max(...boxes.map((b) => b.maxX)) && at.y >= Math.min(...boxes.map((b) => b.minY)) && at.y <= Math.max(...boxes.map((b) => b.maxY));
    if (!inBox) return out;
    const level = editor.entered.length;
    const sel = rootsOf(doc.ordered().filter((o) => editor.selection.has(o.id) && ownerOf(o) === undefined && !isResult(o))).reverse();
    const unitsAt = (lv: number): Map<string, CanvasObject[]> => {
      const m = new Map<string, CanvasObject[]>();
      for (const o of sel) (m.get(o.groups?.[lv] ?? o.id) ?? m.set(o.groups?.[lv] ?? o.id, []).get(o.groups?.[lv] ?? o.id)!).push(o);
      return m;
    };
    let lv = level;
    let units = unitsAt(lv);
    if (units.size === 1 && sel[0]?.groups?.[lv] !== undefined) units = unitsAt(++lv); // (a lone group: its items)
    const listed = new Set(out.map((c) => c.ids.join()));
    let first = true;
    // A row for each item, and under a group its own items, indented (as deep as groups go): any one of them can be picked from the list.
    const addRows = (objs: readonly CanvasObject[], at: number, depth: number): void => {
      const m = new Map<string, CanvasObject[]>();
      for (const o of objs) (m.get(o.groups?.[at] ?? o.id) ?? m.set(o.groups?.[at] ?? o.id, []).get(o.groups?.[at] ?? o.id)!).push(o);
      for (const [key, items] of m) {
        const head = items[0]!;
        const group = key !== head.id;
        const ids = items.map((o) => o.id);
        if (depth === 0 && listed.has(ids.join())) continue;
        // (the names Layers shows: groupLabel and labelOf, never a list's own)
        const g = group ? groupLabel(head, key, ids.length) : null;
        out.push({ key, depth, ids, enter: [...(head.groups ?? []).slice(0, at)], icon: g ? g.icon : named(head).icon, label: g ? g.text : named(head).label, from: "selection", ...(first && out.length ? { sep: true } : {}) });
        first = false;
        if (group) addRows(items, at + 1, depth + 1);
      }
    };
    addRows([...units.values()].flat(), lv, 0);
    return out;
  };
  const openChoiceList = (at: ScreenPoint, pick: (ids: readonly ObjectId[], enter: readonly string[], additive: boolean) => void, opts: { onlyIfChoice: boolean; onOpen(): void; add?: boolean; touch?: boolean }): boolean => {
      const rows = choicesAt(at);
      // (Ctrl+click on something that can be picked picks it at once, as ever: the list is for where nothing pickable is under the pointer)
      if (!rows.length || (opts.onlyIfChoice && rows.some((r) => r.from === "here" && !r.why))) return false;
      opts.onOpen();
      const box = host.getBoundingClientRect(), on = view.toWindow(at.x, at.y);
      const anchor = document.createElement("div");
      anchor.style.cssText = `position:fixed;left:${box.left + on.x}px;top:${box.top + on.y}px;width:0;height:0;pointer-events:none`;
      document.body.appendChild(anchor);
      let add = opts.add ?? false;
      const HINT: Record<RevealWhy, string> = { hidden: "Hidden: click to show it", locked: "Locked: click to unlock it", mask: "Part of a mask" };
      const items = (): MenuItem[] => [
        { id: "reveal-add", label: "Add to selection", hint: "Click to add or remove; click outside to end", icon: ICONS.listChecks, checked: add, command: "select.items", run: () => { add = !add; } }, // (how the rows below select: they run select.items)
        ...rows.map((r, i): MenuItem => {
          const on = r.ids.every((id) => editor.selection.has(id));
          return { command: r.why === "hidden" ? "item.unhide" : r.why === "locked" ? "item.unlock" : "select.items", id: `reveal:${r.key ?? r.ids[0]}`, label: `${"\u2003".repeat(r.depth ?? 0)}${r.label}`, hint: r.why ? HINT[r.why] : r.from === "selection" ? "In the selection: select this one" : "Select this one", icon: r.icon, checked: on, disabled: r.why === "mask", ...(r.sep && i > 0 ? { sep: true } : {}), run: () => {
            if (r.why === "hidden" || r.why === "locked") {
              pressCommand(r.why === "hidden" ? "item.unhide" : "item.unlock", { ids: r.ids });
              return void closeMoreMenu();
            }
            if (add && on) pressCommand("select.items", { ids: [...editor.selection].filter((x) => !r.ids.includes(x)) });
            else pick(r.ids, r.enter, add);
            if (!add) closeMoreMenu();
          } };
        }),
        ...(opts.touch ? canvasItems(registry, true).map((it, i): MenuItem => ({ ...it, ...(i === 0 ? { sep: true } : {}), run: () => { closeMoreMenu(); it.run(); } })) : []), // (canvasItems' rows carry their command)
      ];
      openMoreMenu(anchor, items(), opts.touch ? "Under your finger" : "Choose what to select", {
        keepOpen: true,
        consumeOutside: true,
        needPress: true,
        refresh: items,
        onActive: (i) => { const r = i === null || i < 1 ? undefined : rows[i - 1]; editor.revealIds = r ? new Set(r.ids) : null; editor.redraw(); },
        onClose: () => { anchor.remove(); editor.revealIds = null; editor.redraw(); },
      });
      // (once: what the list is, for whoever meets it for the first time)
      try {
        if (!localStorage.getItem("canvast.hint.pickList")) {
          localStorage.setItem("canvast.hint.pickList", "1");
          editor.message = "Choose what to select: what is here, hidden and locked objects too, and what the selection holds. Shift adds; Alt goes on to the one below.";
          editor.changed();
        }
      } catch { /* (a browser that keeps nothing says it each time it would: nothing) */ }
      return true;
  };
  // The wheel scrolls the list beside the pointer while it is open and longer than it shows (Ctrl+wheel zooms again once Ctrl is let go).
  // view-state: (the wheel scrolls the list beside the pointer)
  window.addEventListener("wheel", (e) => {
    if (e.target !== canvas || !scrollReveal(editor, Math.sign(e.deltaY) * (Math.abs(e.deltaY) > 150 ? 3 : 1))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, { capture: true, passive: false });
  // The tools' hooks for a view of a canvas (its document, editor, camera, focus key and names): the main view's, and a pinned one's (Pins)
  const toolHooksFor = (doc: DocumentStore, editor: EditorState, view: ViewState, focusCycle: { tap(): void }, labels: () => ItemLabel[], index: FrameIndex): ToolHooks => ({ autoLayout: () => autoLayoutShortcut(doc, editor), listAutoScroll: () => settings.get("select.listAutoScroll"), edgePanSpeed: () => (settings.get("nav.edgePanOn") ? settings.get("nav.edgePan") / 100 : 0), editText: (t, at, box) => textEditor.open(t, at, box), openItem: (h, id) => {
        const o = doc.get(id);
        void notePanel.open(h, o?.kind === "image" ? cardActions(o) : undefined);
      }, newNote: (at, w) => void pressCommand("canvas.newNoteAt", { x: at.x, y: at.y, ...(w === undefined ? {} : { width: w }) }), toolForKey: (k) => toolForKey(k), navForKey: (k) => navForKey(k),
    navigate: (dir) =>
      void stepToNeighbour(doc, view, editor, dir, settings.get("nav.mode"), settings.get("nav.arrive") === "focus", (o, unit) => {
        // the name the Layers list shows: a group's own, else the item's
        const gid = unit.length > 1 ? o.groups?.[editor.entered.length] : undefined;
        return gid ? (o.groupNames?.[gid] ?? "Group") : labelOf(o, assetNames.map).text;
      }),
    focusSelection: () => focusCycle.tap(),
    labels: () => engine.labels(),
    picture: (t, w, h) => renderExport({ doc, index, assets: filesAssets, theme }, t, w, h, "transparent"),
    openSearch: (prefix) => canvasSearch.open(prefix),
    // The list to choose from (ADR 0151), one for a long press and Ctrl+click: what is under the pointer (hidden and locked objects too, which a
    // press shows or unlocks), then, inside the selection's box, what the selection holds (a group's items, or each selected thing). A row
    // outlines its thing while touched and picks it when pressed; "Add to selection" keeps what is picked; on touch the right-click menu follows.
    revealList: (at, pick, opts) => openChoiceList(at, pick, opts),
  });
  /** The parts of a view of a canvas: its document, camera, editor, index, focus key and names, and whether it is the view in use. */
  type ViewParts = { doc: DocumentStore; view: ViewState; editor: EditorState; index: FrameIndex; focus: { tap(): void }; labels: () => ItemLabel[]; active: () => boolean };
  /**
   * A drawing surface wired as a view of a canvas (ADR 0208): the main view's and every Pins window's go through here, so whatever the canvas
   * gains, every view of it gains. Once per surface: the canvas's look (its class), the right-click menu and drops of library items and files,
   * on the canvas it shows now (`now`). Then, for each canvas it shows (`attach`): the tools and their keys, the wheel and the keys to zoom and
   * pan, the tool's cursor, and (a pinned view) the tools as the toolbar sets them.
   */
  function wireCanvasView(el: HTMLCanvasElement, now: () => ViewParts | null, main: boolean, own: Partial<ToolHooks> = {}, ownTools = false): (p: ViewParts) => () => void {
    el.classList.add("canvas-surface");
    const only = main ? undefined : PINS_MENU_ROWS;
    const pickAt = (clientX: number, clientY: number): boolean => {
      const p = now();
      if (!p) return false;
      const { x, y } = p.view.pointOn(el, { clientX, clientY });
      const hit = pickAll(visibleObjects(p.doc, p.index, null, p.view.frameCamera, p.view.viewport).filter((po) => !po.obj.hidden && !po.obj.locked), x, y)[0]?.obj;
      if (hit && !p.editor.selection.has(hit.id)) p.editor.select([hit.id]);
      return !!hit; // (empty canvas: the menu of the canvas, whatever is picked)
    };
    mountContextMenu(el, commands, {
      ...(only ? { only } : {}),
      active: () => { const p = now(); return !!p && (!main || appView === "canvas") && !textEditor.isOpen && performance.now() - p.editor.fingerListAt > 1500; },
      pickAt,
    });
    // (a pinned view lists nothing under a finger held still: it opens its short menu there, the one of a right click)
    // (a pinned view arranges only: move, size, turn; a double-click opens or edits nothing there, whatever it is on)
    if (!main && own.noDoubleClick === undefined) own = { ...own, noDoubleClick: true }; // (a painting's vector layer edits: it says false)
    if (!main) own = { ...own, revealList: (at, _pick, o) => {
      if (!o.touch) return false;
      const r = el.getBoundingClientRect();
      showContextMenu(r.left + at.x, r.top + at.y, canvasItems(commands, pickAt(r.left + at.x, r.top + at.y), only), "Canvas actions");
      o.onOpen();
      return true;
    } };
    // (the main canvas's files from other apps have their own import, which places them as it reads them)
    takeDrops(el, () => { const p = now(); return p && { doc: p.doc, view: p.view, editor: p.editor, el }; }, !main);
    return (p) => {
      const off: Array<() => void> = [];
      off.push(attachTools(el, p.view, p.doc, p.index, p.editor, { ...toolHooksFor(p.doc, p.editor, p.view, p.focus, p.labels, p.index), setMaker: (fn) => void (toolsOf(p.editor).make = fn), setMover: (m) => void (toolsOf(p.editor).mover = m), active: p.active, ...own }));
      off.push(attachNavigation(el, p.view, p.active));
      // the cursor of the tool in use: its own icon beside a crosshair (ui/tool-cursor.ts), made again only when the tool or its kind changes
      let cursorFor = "";
      el.style.setProperty("--hand-cursor", iconCursor(ICONS.hand, "grab"));
      el.style.setProperty("--grab-cursor", iconCursor(ICONS.handGrab, "grabbing"));
      const showTool = (): void => {
        el.dataset["tool"] = p.editor.tool;
        // (the Panel tool on a comic page: a drag cuts, the Actions bar's Cut icon; on a gutter it moves it, the move cursor from CSS)
        const comic = p.editor.tool === "panel" ? p.editor.comicPointer : "page";
        const key = `${p.editor.tool}|${p.editor.shapeKind}|${p.editor.penKind}|${comic}`;
        if (key === cursorFor) return;
        cursorFor = key;
        el.dataset["toolCursor"] = comic === "page" ? p.editor.tool : comic;
        const icon = comic === "cut" ? ICONS.cutAcross : toolIcon(p.editor.tool, p.editor.shapeKind, p.editor.penKind);
        if (icon) el.style.setProperty("--tool-cursor", toolCursor(icon));
        else el.style.removeProperty("--tool-cursor");
      };
      off.push(p.editor.subscribe(showTool));
      showTool();
      // a pinned view's tools are the ones the toolbar and the Properties bar set (the main view's editor holds them); a painting's vector
      // layer keeps its own: the toolbar is staged on it and sets them there, and the main view's would put its tool back over them
      if (!main && !ownTools) {
        copyToolOptions(editor, p.editor);
        off.push(editor.subscribe(() => void (copyToolOptions(editor, p.editor) && p.editor.changed())));
      }
      return () => off.forEach((f) => f());
    };
  }
  const mainParts: ViewParts = { doc, view, editor, index, focus: focusCycle, labels: () => engine.labels(), active: () => focusedCanvasView() === "main" };
  wireCanvasView(canvas, () => mainParts, true, {
    // canvas pictures dragged onto a pinned canvas (Pins) are placed there too, and stay where they were (ADR 0208)
    droppedOff: (ids, cx, cy) => {
      const under = document.elementFromPoint(cx, cy);
      const pinned = !!under?.closest(".pins-canvas");
      // (what the last drop off the canvas found, for a test or a bug report to read)
      document.body.dataset["droppedOff"] = pinned ? "a pinned canvas" : `${under?.tagName}.${under?.className} at ${Math.round(cx)},${Math.round(cy)}`;
      if (!pinned) return false;
      const hashes = ids.flatMap((id) => { const o = doc.get(id); return o?.kind === "image" ? [o.assetId] : []; });
      if (!hashes.length) return void (document.body.dataset["droppedOff"] = "no pictures among what was dragged"), false;
      return !!pinsWindows?.dropAt(cx, cy, hashes);
    },
  })(mainParts);
  const side = document.createElement("div");
  side.id = "side-panels";
  host.appendChild(side);
  // The panels that are not the Layers go to a second stack on the left (beside the tools), so the right side is not crowded;
  // on a narrow screen they all share the one stack.
  const sideLeft = document.createElement("div");
  sideLeft.id = "side-panels-left";
  host.appendChild(sideLeft);
  const narrow = window.matchMedia("(max-width: 640px)");
  const dock = new PanelDock(sideLeft, side, { initial: settings.get("ui.dock"), persist: (json) => setSetting("ui.dock", json), narrow: () => narrow.matches, autoFold: () => ({ mode: settings.get("panel.autoFold"), keep: settings.get("panel.keep") }) });
  settings.subscribe((key) => {
    if (key === "panel.autoFold" || key === "panel.keep") dock.apply();
  });
  const bookmarkTour = mountTour(document.body, view, bookmarkList, settings);
  mountBookmarksPanel(side, editor, bookmarkList, () => (assets.revealing ? padlocked(() => (renderNow(), captureThumb(canvas))) : captureThumb(canvas)), () => bookmarkTour.start(), { update: (ids) => refreshThumbs(ids) }, () => void bookmarkPicked());
  mountMediaPlayer(host, view, doc, editor, assets, settings, { setMedia: (id, patch, label) => setMedia(doc, editor, id, patch, label), extract: (id, png, label) => extractFrame(doc, editor, assets, id, png, label, (shot) => storeFrame(assets, session, settings, shot)), copy: async (id, png) => {
    const o = doc.get(id);
    const ent = o?.kind === "image" ? await session.catalog?.entry(o.assetId).catch(() => undefined) : undefined;
    await copyFrame(png, ent, copyOnCanvas.say);
  }, repaint: (id) => { picture.changed([id]); invalidate(); }, mediaUrl: (h) => session.storage?.originals.mediaUrl(h) ?? Promise.resolve(null) });
  /** A bar's or panel's actions on the main view, or on an AI agent's while its command runs there (`onStage`): made once for each. */
  const byView = <T extends object>(make: (doc: DocumentStore, editor: EditorState, view: ViewState, index: FrameIndex) => T): T => {
    const main = make(doc, editor, view, index), made = new WeakMap<CanvasView, T>();
    return new Proxy(main, { get: (_t, k) => {
      const v = staged();
      return ((!v || v.id === "main" ? main : (made.get(v) ?? made.set(v, make(v.doc, v.editor, v.view, v.index)).get(v)!)) as Record<string | symbol, unknown>)[k];
    } });
  };
  const stagedEditor = mainOrStaged(editor, (v) => v.editor), stagedDoc = mainOrStaged(doc, (v) => v.doc);
  mountLayersPanel(side, stagedEditor, stagedDoc, byView((doc, editor) => ({
    setFlagOn: (ids, flag, on) => setFlagOn(doc, editor, ids, flag, on),
    setClip: (id, clip) => setSheetClip(doc, editor, id, clip),
    setLayout: (id, on) => setSheetLayout(doc, editor, id, on),
    moveAbove: (ids, above) => moveAbove(doc, editor, ids, above),
    moveLayers: (keys, target, place) => moveLayers(doc, editor, keys, target, place),
    setOrder: (order, label) => setStackOrder(doc, editor, order, label),
    setOpacity: (ids, opacity, final) => setOpacityOn(doc, editor, ids, opacity, final),
    setBlend: (ids, blend) => setBlendOn(doc, editor, ids, blend),
    setLookAsOne: (ids, look) => setLookAsOne(doc, editor, ids, look),
    rename: (key, name) => renameLayer(doc, editor, key, name),
    names: assetNames,
  })));
  /** A ratio typed (16:9, 1.5, A4) or a size in px (1920 x 1080), as the Ratio field reads it; null when cancelled or not a ratio (said). */
  const askRatio = async (title: string, value: number | null): Promise<{ ratio: number; typed: string } | null> => {
    const typed = await promptDialog({ title, lines: ["A ratio (16:9, 3/2, 1.5, A4) or a size in px (1920 x 1080), which becomes its ratio."], value: value === null ? "" : formatRatio(value), confirmLabel: "OK" });
    if (typed === null || !typed.trim()) return null;
    const ratio = parseRatio(typed);
    if (ratio === null || !(ratio > 0.01 && ratio < 100)) {
      editor.message = `“${typed}” is not a shape. Try 16:9, 3/2, 1.5, A4 or 1920 x 1080.`;
      editor.changed();
      return null;
    }
    return { ratio, typed: typed.trim() };
  };
  /** Save a custom ratio (a saved style of its own kind, so it is kept in the workspace and goes with every backup), then its name. */
  const saveCustomRatio = async (): Promise<void> => {
    // (one dialog, its name and its ratio side by side: the ratio is the sheet's, the name is first to type)
    const now = sheetRatio(doc, editor);
    const got = await promptFields({
      title: "Save a custom ratio",
      lines: ["It is listed under Custom in the Shapes… list, and in Styles."],
      fields: [
        { label: "Name", value: "", placeholder: session.styles.nextName(RATIO_KIND.id) },
        { label: "Ratio: 16:9, 3/2, 1.5, A4, or a size in px (1920 x 1080)", value: now === null ? "" : formatRatio(now) },
      ],
      confirmLabel: "Save",
    });
    if (!got) return;
    const [name = "", typed = ""] = got;
    const ratio = parseRatio(typed);
    if (ratio === null || !(ratio > 0.01 && ratio < 100)) {
      editor.message = `“${typed}” is not a ratio. Try 16:9, 3/2, 1.5, A4 or 1920 x 1080.`;
      editor.changed();
      return;
    }
    const made = await saveStyle(RATIO_KIND.id, name, ratio);
    editor.message = made ? `Saved the ratio “${made.name}”.` : "Could not save the ratio.";
    editor.changed();
  };
  /** One px of the view in use, in an object's own units. */
  const pxOf = (o: { unit: number }): number => { const { camera } = (staged()?.view ?? view); return 2 ** -(camera.zi + o.unit + camera.zf); };
  mountStylesPanel(side, editor, session.styles, {
    ratio: {
      say: (text) => { editor.message = text; editor.changed(); },
      current: () => sheetRatio(doc, editor),
      apply: (r, label) => {
        setSheetRatio(doc, editor, r, true);
        editor.message = `Gave it the ratio “${label}”.`;
        editor.changed();
      },
      ask: async (title, value) => (await askRatio(title, value))?.ratio ?? null,
    },
    balloon: { can: () => selectedBalloon(doc, editor) !== null, apply: (look) => applyBalloonStyle(doc, editor, look) },
    comic: { can: () => selectedComicPage(doc, editor) !== null, apply: (st) => void applyComicStyle(doc, editor, st) },
    lines3d: { can: () => modelViewInFront() !== null, apply: (d, name) => modelViewInFront()?.useLineStyle(d as ModelLook, name) },
    layout: { can: () => canTakeLayoutStyle(doc, editor), apply: (d, name) => applyLayoutStyle(doc, editor, d, textPpu, name) },
    pattern: {
      current: () => patternPanel.current(),
      apply: (d, label) => {
        editor.patternOpen = true;
        editor.changed();
        patternPanel.use(d.id, d.v, d.seed);
        // Several sheets or shapes picked: the pattern is made on each of them (one undo step each), the panel holding its settings
        const g = generatorById(d.id);
        if (!g || makePatternEach(doc, editor, view, g, cleanValues(g, d.v), d.seed) === null) editor.message = `Pattern style “${label}”.`;
        editor.changed();
      },
    },
    text: {
      count: () => [...editor.selection].filter((id) => doc.get(id)?.kind === "text").length,
      current: () => {
        const l = selectedTextStyle(doc, editor, textPpu);
        return l ? styleOf(l) : null;
      },
      apply: (look, label) => {
        setTextStyle(doc, editor, { gradient: null, outline: null, caps: null, maxLines: null, kerning: false, trim: false, features: [], axes: null, ...look }, textPpu); // (a style without a gradient or an outline takes them away)
        editor.message = `Applied the text style “${label}”.`;
        editor.changed();
      },
    },
    adjustment: {
      can: () => { const { doc, editor } = partsInUse(); return !!selectedAdjust(doc, editor); },
      apply: (s) => { const { doc, editor } = partsInUse(); asChange(`Apply the adjustment “${s.name}”`, () => commitAdjust(doc, editor, s.data as Adjust, `Apply the adjustment “${s.name}”`, s.id)); },
      current: () => selectedAdjust(doc, editor)?.adjust ?? null,
    },
    paint: {
      count: () => { const { doc, editor } = partsInUse(); return paintTargetCount(doc, editor); },
      apply: (paint, label, target, ask, styleId) =>
        void (async () => {
          const { doc, editor } = partsInUse();
          let where: "fill" | "stroke" | "both" = target;
          const n = paintTargetCount(doc, editor);
          if (ask && n > 1) {
            const all = [
              { value: "fill", label: "Fill", help: "The inside of each shape" },
              { value: "stroke", label: "Outline", help: "The line round each shape" },
              { value: "both", label: "Fill and outline", help: "Both parts" },
            ];
            const choice = await chooseDialog({
              title: `Apply “${label}” to ${n} shapes`,
              lines: ["Which part of the selected shapes should take it?"],
              choices: [...all.filter((c) => c.value === target), ...all.filter((c) => c.value !== target)],
              confirmLabel: "Apply",
            });
            if (!choice) return;
            where = choice as typeof where;
          }
          const link = styleId === undefined ? undefined : where === "both" ? { fill: styleId, stroke: styleId } : where === "stroke" ? { stroke: styleId } : { fill: styleId };
          asChange("Apply a style", () => commitPaint(doc, editor, where === "both" ? { fill: paint, stroke: paint } : where === "stroke" ? { stroke: paint } : { fill: paint }, link));
        })(),
    },
    brush: (item) => {
      const { parts: _p, colours: _c, ...set } = item.data as Brush, { editor } = partsInUse();
      editor.ownBrush = { id: item.id, name: item.name, set };
      if (editor.tool !== "pen") editor.setTool("pen");
      editor.message = `Drawing with “${item.name}”. Choose a pen to go back.`;
      editor.changed();
    },
    pen: {
      can: () => { const { doc, editor } = partsInUse(); return editor.tool === "pen" || [...editor.selection].some((id) => doc.get(id)?.kind === "stroke"); },
      current: () => {
        const { doc, editor } = partsInUse();
        if (editor.tool === "pen") return { kind: editor.penKind, widthPx: Math.round(editor.penWidthPx * HAND_WIDTH[editor.penKind] * 100) / 100, color: editor.penColor, ...(editor.penTaper ? { taper: editor.penTaper } : {}), ...(editor.penWobble ? { wobble: editor.penWobble } : {}) };
        const o = [...editor.selection].map((id) => doc.get(id)).find((x): x is StrokeObject => x?.kind === "stroke"), px = o && (o.pen?.px ?? pxOf(o));
        return o && px ? { kind: o.pen?.kind ?? "fine", widthPx: Math.round((o.width / px) * 100) / 100, color: o.color, ...(o.pen?.taper ? { taper: o.pen.taper } : {}), ...(o.pen?.wobble ? { wobble: o.pen.wobble } : {}), ...(o.pen?.flat ? { flat: true as const } : {}) } : null;
      },
      apply: (item) => {
        const { doc, editor } = partsInUse(), s = item.data as PenStyle;
        if (editor.tool === "pen") {
          editor.ownBrush = null;
          (editor.penKind = s.kind), (editor.penTaper = s.taper ?? null), (editor.penWobble = s.wobble ?? 0), (editor.penWidthPx = Math.min(128, Math.max(0.5, s.widthPx / HAND_WIDTH[s.kind])));
          if (s.color) editor.penColor = s.color;
          return editor.changed();
        }
        const strokes = [...editor.selection].map((id) => doc.get(id)).filter((x): x is StrokeObject => x?.kind === "stroke" && !x.locked);
        if (!strokes.length || editor.blockEdit()) return;
        asChange("Apply a pen", () => doc.commit(doc.transaction("Apply a pen", strokes.map((o) => withStyleLinks(withPen(penChanged(o, {}, pxOf(o)), s), { pen: item.id })))));
        editor.changed();
      },
    },
    map: { count: () => pictureCount(doc, editor), apply: (stops, label) => applyGradientMap(doc, editor, stops, `Gradient map “${label}”`) },
    selectionColours: () => selectionColours(doc, editor),
    picturePalette: async () => {
      const pics = pickedFiles(doc, editor);
      const src = pics.length === 1 ? assets.get(rasterKey(pics[0]!)) : null;
      if (!src) return null;
      const c = document.createElement("canvas");
      const k = Math.min(1, 96 / Math.max(src.pixelW, src.pixelH));
      c.width = Math.max(1, Math.round(src.pixelW * k));
      c.height = Math.max(1, Math.round(src.pixelH * k));
      const x = c.getContext("2d");
      if (!x) return null;
      x.drawImage(src.source, 0, 0, c.width, c.height);
      return extractPalette(x.getImageData(0, 0, c.width, c.height).data, 6);
    },
    uses: () => session.styleUses(),
    /** Of a style's change: asked first when it would reach items the one who asks did not mean (another's, for an agent). */
    agentAsks: async (style, agent) => styleMaker.get(style) !== agent && ((await session.styleUses()).get(style)?.items ?? 0) > 0,
    notify: (text) => {
      editor.message = text;
      editor.changed();
    },
  });
  const tagsPanel = mountTagsPanel(side, editor, doc, {
    tag: async (ids, change) => void (await tagObjects(doc, editor, ids, change)),
    renameTag: async (from, to) => void (await session.changeCanvasTag(from, to)),
    deleteTag: (tag) =>
      confirmDialog({
        title: `Delete the tag “${tag}” from every canvas?`,
        lines: ["The items stay. On this canvas Undo brings it back; on the other canvases it cannot be undone."],
        confirmLabel: "Delete tag",
      }).then(async (ok) => void (ok && (await session.changeCanvasTag(tag, null)))),
  });
  /** The AI agent that saved each style since the app started: it may change its own as it likes, and asks before it changes another's that is used. */
  const styleMaker = new Map<string, string>();
  commands.setProvider("style-items", () => styleCommands({ styles: session.styles, uses: () => session.styleUses(), parts: partsInUse, onCanvas: () => appView === "canvas" || !!staged(), readOnly: () => session.readOnly }));
  // Saving a style is a command (ADR 0205), from whichever panel or dialog it is saved: what it made comes back as its value.
  commands.setProvider("style-save", () => [
    { id: "style.save", group: "Styles", kind: "styles", title: "Save a style", hint: "For every canvas; a / in its name: a folder", risk: "edit", why: () => (session.readOnly ? readOnlyLine() : null),
      options: [{ name: "kind", type: "text", doc: "its kind (colour, gradient, palette, adjustment, ratio, pattern, balloon, comic…)", required: true }, { name: "name", type: "text", doc: "its name (none: the next free one)" }, { name: "value", type: "json", doc: "what it keeps, as that kind keeps it", required: true }],
      exec: async (o, ctx) => {
        const twin = session.styles.sameAs(String(o["kind"]), o["value"]);
        const made = await session.styles.add(String(o["kind"]), String(o["name"] ?? ""), o["value"]);
        if (made && ctx.agent) styleMaker.set(made.id, ctx.agent);
        return made ? { ok: true, value: made, note: `Saved “${made.name}” in Styles.${twin ? ` “${twin.name}” keeps the same already${ctx.caller === "agent" ? ` (${twin.id})` : ""}.` : ""}` } : { ok: false, error: "It could not be saved as that kind of style." };
      } },
  ]);
  const saveStyle = (kind: string, name: string, value: unknown): Promise<StyleItem | null> => commands.execute("style.save", { kind, name, value }).then((r) => (r.ok ? (r.value as StyleItem) : null));
  const adjustStylesApi = () => ({
      gradients: () => session.styles.of("gradient").map((s) => ({ name: s.name, stops: (s.data as Gradient).stops })),
      save: async (name: string, a: Adjust) => {
        if (!(await saveStyle("adjustment", name, a))) {
          editor.message = session.readOnly ? readOnlyLine() : "Nothing to save: no adjustment is set.";
          editor.changed();
        }
      },
  });
  // Every floating panel lives in the dock (ADR 0123): stacked on a side, or floating, folded by its title bar.
  const panelEl = (testid: string): HTMLElement => side.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!;
  dock.add(panelEl("layers-panel"), { id: "layers", title: "Layers", side: "right" });
  side.append(notePanelEl);
  dock.add(notePanelEl, { id: "note", title: "File", side: "float", width: 760, ownWidth: true, maxWidth: 1400, noFold: true });
  dock.add(panelEl("bookmarks-panel"), { id: "bookmarks", title: "Bookmarks", side: "left" });
  dock.add(panelEl("styles-panel"), { id: "styles", title: "Styles", side: "left" });
  dock.add(panelEl("tags-panel"), { id: "tags", title: "Tags", side: "left" });
  // (the Adjust panel follows the view in use, as the Actions bar's Adjust does: a pinned view's pictures are adjusted there too)
  mountAdjustPanel(side, editorInUse, {
    selectedAdjust: () => selectedAdjust(docInUse, editorInUse),
    previewAdjust: (a) => previewAdjust(docInUse, editorInUse, a),
    commitAdjust: (a, label) => asChange(label ?? "Adjust", () => commitAdjust(docInUse, editorInUse, a, label)),
    adjustStyles: adjustStylesApi,
    backdropState: () => backdropState(docInUse, editorInUse),
    setBackdrop: (on) => setBackdrop(docInUse, editorInUse, on),
  });
  dock.add(panelEl("adjust-panel"), { id: "adjust", title: "Adjust", side: "right" });
  const patternSession = newPatternSession();
  const patternPanel = mountPatternPanel(side, editor, {
    make: (g, values, seed) => (makePatternEach(doc, editor, view, g, values, seed) === null ? makePattern(doc, editor, view, patternSession, g, values, seed) : false),
    box: () => patternBox(doc, editor, patternSession),
    tab: () => settings.get("ui.patternTab"),
    setTab: (t) => setSetting("ui.patternTab", t),
    history: (forward) => (forward ? redo : undo)(doc, editor),
    live: () => (patternSession.top !== null && doc.lastTransaction === patternSession.top) || foundPattern(doc, editor) !== null || sessionPattern(doc, editor, patternSession) !== null,
    found: () => { const f = foundPattern(doc, editor)?.info ?? sessionPattern(doc, editor, patternSession); return f ? { id: f.id, gid: f.gid, seed: f.seed, v: f.v } : null; },
    end: () => { patternSession.top = null; patternSession.sheet = null; patternSession.gid = null; },
    target: () => patternTargetLabel(doc, editor, patternSession),
    hasTarget: () => patternTargetLabel(doc, editor, patternSession) !== "A new sheet" && patternTargets(doc, editor).length < 2,
    saveStyle: (g, values, seed) => {
      void saveStyle("pattern", "", { id: g.id, seed, v: values }).then((made) => {
        editor.message = made ? `Saved the pattern style “${made.name}”. It is in the Styles panel.` : session.readOnly ? readOnlyLine() : "The pattern could not be saved as a style.";
        editor.changed();
      });
    },
  });
  dock.add(panelEl("pattern-panel"), { id: "pattern", title: "Pattern", side: "right" });
  // A speech balloon's options and a text in a shape's: groups of the Properties bar, chips by the selection (ADR 0198; once a panel).
  const balloonActions: BalloonActions = {
    selected: () => selectedBalloon(doc, editor),
    change: (f, final) => {
      asChange("Speech balloon", () => commitShape(doc, editor, { balloon: f }, final), final);
      const cur = final ? selectedBalloon(doc, editor) : null;
      if (cur) {
        const look = balloonLook(cur.spec);
        rememberBalloonLook(look);
        setSetting("balloon.look", JSON.stringify(look));
      }
    },
    saveStyle: () => {
      const look = balloonStyle(doc, editor);
      if (look) void saveStyle("balloon", "", look).then((made) => {
        editor.message = made ? `Saved the balloon style “${made.name}”. It is in the Styles panel.` : "The balloon could not be saved as a style.";
        editor.changed();
      });
    },
    text: () => selectedShapeText(doc, editor),
    setText: (look, final) => setShapeText(doc, editor, look, final),
    link: () => selectedLink(doc, editor),
    setLink: (p) => setBalloonLink(doc, editor, p),
    canConnect: () => canConnectBalloons(doc, editor),
    connect: () => connectBalloons(doc, editor),
    toPath: () => {
      void confirmDialog({ title: "Convert to path?", lines: ["The balloon becomes an ordinary path: its nodes can be edited, and its body, tails and connectors can no longer be set."], confirmLabel: "Convert" }).then((yes) => { if (yes) balloonsToPaths(doc, editor); });
    },
  };
  try {
    rememberBalloonLook(validLook(JSON.parse(settings.get("balloon.look") || "null")));
  } catch { /* (an old or broken value: the usual balloon) */ }
/** When the files of these pictures came into the library, for those that do not know it yet (by file). */
  const libraryDates = async (objs: readonly CanvasObject[]): Promise<Map<string, number>> => {
    const out = new Map<string, number>();
    for (const o of objs) {
      if (o.kind !== "image" || o.added !== undefined || out.has(o.assetId) || !session.catalog) continue;
      const e = await session.catalog.entry(o.assetId).catch(() => undefined);
      if (e?.importedAt !== undefined) out.set(o.assetId, e.importedAt);
    }
    return out;
  };
  const runLayout = async (cmd: LayoutCommand, on: { doc: DocumentStore; editor: EditorState; view: ViewState } = { doc: mainDoc, editor: mainEditor, view: mainView }): Promise<void> => {
    const { doc, editor, view } = on; // (the view of a canvas it lays out: the main one, or a pinned one's)
    // Sorting by name needs the file names of the selected images (the document only has their hashes).
    const names = new Map<string, { name: string; date: number }>();
    if ("grid" in cmd && (cmd.grid.startsWith("name") || cmd.grid === "date") && session.catalog) {
      // (the things a sheet lays out: all of them, as its order covers them all)
      const sheet = laidOutSheetOfSelection(doc, editor);
      for (const o of doc.ordered()) {
        if (o.kind !== "image" || !(editor.selection.has(o.id) || (sheet && o.parent === sheet.id)) || names.has(o.assetId)) continue;
        const e = await session.catalog.entry(o.assetId).catch(() => undefined);
        names.set(o.assetId, { name: e?.name ?? "", date: e?.importedAt ?? 0 });
      }
    }
    // Kept tidy (ADR 0194): the grid as a sheet with auto layout, unless the things are on one already (then their sheet's order is set).
    if ("grid" in cmd && on.view === mainView && settings.get("arrange.keepTidy") && !laidOutSheetOfSelection(doc, editor)) { // (a Pins window arranges plainly)
      lastGrid = null;
      return arrangeAsLayout(doc, editor, cmd.grid, settings.get("arrange.gap"), new Map([...names].map(([h, v]) => [h, v.date])));
    }
    // The grid is laid out with the chosen space between items; the last grid is kept so a new spacing can lay it out again.
    const full: LayoutCommand = "grid" in cmd ? { grid: cmd.grid, gap: settings.get("arrange.gap") } : cmd;
    if ("grid" in full) lastGrid = { cmd: full, ids: [...editor.selection].sort().join() };
    layoutSelection(doc, editor, full, names);
  };
  let lastGrid: { cmd: Extract<LayoutCommand, { grid: unknown }>; ids: string } | null = null;
  const hintLine = { current: null as null | { refresh(): void } };
  // (its commands, an AI agent's too, work on the canvas that agent is on)
  const propsBar = mountToolbar(document.getElementById("toolbar")!, stagedEditor, stagedDoc, byView((doc, editor, view, index): ToolbarActions => ({
    importFiles,
    comic: {
      options: () => editor.comic,
      selected: () => selectedComicPage(doc, editor) !== null,
      setOption: (name, value) => {
        // a saved comic page style chosen as the layout: the next page is made of it, and a selected page laid out by it
        if (name === "layout" && typeof value === "string" && value.startsWith("style:")) {
          const st = session.styles.of("comic").find((x) => `style:${x.id}` === value);
          const data = st ? validComicStyle(st.data) : null;
          if (!data) return false;
          editor.comic = { ...editor.comic, layout: value };
          editor.comicStyle = data;
          if (selectedComicPage(doc, editor)) applyComicStyle(doc, editor, data);
          editor.changed();
          return true;
        }
        if (name === "layout") editor.comicStyle = null;
        return setComicOption(doc, editor, name, value);
      },
      styles: () => session.styles.of("comic").map((x) => [x.id, x.name] as [string, string]),
      saveStyle: () => {
        const st = comicStyleOf(doc, editor);
        if (!st) return;
        void saveStyle("comic", "", st).then((made) => {
          editor.message = made ? `Saved the comic page style “${made.name}”. It is in the Styles panel and the Panel tool's Layout.` : "The page could not be saved as a style.";
          editor.changed();
        });
      },
      // (the gutter chosen on the selected page: its width is what the Gutter field shows)
      chosenGutter: () => {
        const page = selectedComicPage(doc, editor);
        const c = page && chosenGutter(doc, editor, page);
        return c && page ? Math.round((c.g.width / pagePer(page, 1)) * 10) / 10 : null;
      },
    },
    openSearch: (prefix) => canvasSearch.open(prefix),
    screenshot: () => void takeScreenshot(),
    undo: () => void pressCommand("edit.undo"),
    redo: () => void pressCommand("edit.redo"),
    clearFlag: (flag) => clearFlag(doc, editor, flag),
    depth: () => depthOf(view.frameCamera),
    setSelectedWidth: (px, final = true, full = false) => {
      // Width in the stroke's own units: screen px / (screen px per local unit). Strokes and paths out of double range are skipped.
      const those = full ? [...editor.selection].map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o).map((obj) => ({ obj, ppu: fullPpu(obj.id) })) : visibleObjects(doc, index, null, view.frameCamera, view.viewport).map((po) => ({ obj: po.obj, ppu: po.cover ? 0 : po.proj.ppu }));
      const next = those.flatMap((po): CanvasObject[] => {
        const { ppu } = po, pen = doc.get(po.obj.id);
        // (a pen's line by itself: what is drawn of it may be the shape the pen makes)
        if (pen?.kind === "stroke") return editor.selection.has(pen.id) && !pen.locked && ppu > 0 && ppu < Infinity && px > 0 ? [{ ...pen, width: px / ppu }] : [];
        if (!((po.obj.kind === "path" || po.obj.kind === "image") && editor.selection.has(po.obj.id) && !po.obj.locked && ppu > 0 && ppu < Infinity)) return [];
        // A picture's outline works as a shape's: 0 takes it away (the width is kept), a width turns one on (white, as a first outline).
        if (po.obj.kind === "image") {
          const { stroke: _s, ...bare } = po.obj;
          return px > 0 ? [{ ...bare, stroke: po.obj.stroke ?? "#ffffff", width: px / ppu }] : po.obj.stroke === undefined ? [] : [bare];
        }
        // A shape's outline of 0 is no outline (its width is kept for when it is turned on again); a width on one without an outline turns one on.
        return px > 0 ? [{ ...po.obj, width: px / ppu, ...(po.obj.stroke === null ? { stroke: newInk("#1f2329") } : {}) }] : po.obj.stroke === null ? [] : [{ ...po.obj, stroke: null }];
      });
      if (!final) return showReplaced(editor, next);
      editor.preview = { kind: "none" };
      if (next.length) asChange("Line thickness", () => doc.commit(doc.transaction(next.length === 1 ? "Line thickness" : `Thickness of ${next.length} lines`, next)));
      editor.changed();
    },
    selectedPaint: () => selectedPaint(doc, editor),
    sheetWithContents: () => sheetWithContents(doc, editor) !== null,
    selectedOutline: () => {
      const o = selectedOutline(doc, editor);
      if (!o) return null;
      const first = [...editor.selection].map((id) => doc.get(id)).find((x) => x?.kind === "path" || x?.kind === "image") as PathObject | ImageObject | undefined;
      const po = first && visibleObjects(doc, index, null, view.frameCamera, view.viewport, undefined, undefined, new Set([first.id])).find((p) => p.obj.id === first.id); // (only it: the whole view was projected to find one)
      const ppu = po && !po.cover ? po.proj.ppu : 0;
      // No outline reads 0 (what typing 0 does), not the width kept for when one is turned on.
      const wLocal = first?.kind === "image" ? (first.stroke === undefined ? 0 : (first.width ?? 0)) : first && (first.stroke === null ? 0 : first.width);
      return { ...o, widthPx: ppu > 0 && ppu < Infinity && wLocal !== undefined ? wLocal * ppu : null };
    },
    outlineSelected: (patch) => asChange("Outline", () => commitOutline(doc, editor, patch)),
    placeOnCanvas: (x, y) => ({ frame: view.frame, at: screenToWorld(view.camera, view.viewport, { x: x ?? view.viewport.width / 2, y: y ?? view.viewport.height / 2 }) }),
    strokeSelected: (patch) => { let r: ReturnType<typeof setStroke> = {}; asChange("Outline", () => void (r = setStroke(doc, editor, patch, fullPpu))); return r; },
    selectedDashNumbers: () => selectedDashNumbers(doc, editor),
    setDashNumbers: (n) => asChange("Dash pattern", () => commitDashNumbers(doc, editor, n)),
    paintMask: (ink) => paintMask(editor, ink),
    selectedMiterAngle: () => selectedMiterAngle(doc, editor),
    setMiterAngle: (deg) => asChange("Miter angle", () => commitMiterAngle(doc, editor, deg)),
    selectedArrows: () => selectedArrows(doc, editor),
    setArrows: (patch) => asChange("Arrows", () => commitArrows(doc, editor, patch)),
    selectionPaints: () => selectionPaints(doc, editor),
    recolourSelected: (from, to, final) => recolour(doc, editor, from, to, final),
    balloon: balloonActions,
    selectedPin: () => selectedPin(doc, editor),
    fonts: libraryFonts,
    fontNames: () => drawFonts(),
    pattern: (v) => patternFrom(v),
    importFont: async (file) => {
      const why = await whyNotFont(new Uint8Array(await file.arrayBuffer()));
      if (why) {
        editor.message = `Could not use “${file.name}”: ${why}`;
        editor.changed();
        return null;
      }
      const { record } = await assets.importFileDetailed(file, false);
      await fontLoader.ensure(record.hash);
      return record.hash;
    },
    selectedTextWords: () => {
      const t = [...editor.selection].map((id) => doc.get(id)).find((o): o is TextObject => o?.kind === "text");
      return t ? plainText(t.md) : "";
    },
    selectedTextStyle: () => (textEditor.isOpen ? textEditor.look() : editor.tool === "text" ? toolLook(editor.textLook, newInk(editor.penColor)) : selectedTextStyle(doc, editor, textPpu)),
    setTextStyle: (look, final = true, full = false) => {
      if (editor.tool === "text") editor.textLook = { ...editor.textLook, ...look };
      if (textEditor.isOpen) textEditor.restyle(look);
      else if (editor.tool !== "text") setTextStyle(doc, editor, look, full ? fullPpu : textPpu, final);
      else editor.changed();
    },
    setPin: (patch) => setPin(doc, editor, patch as { h?: "left"; v?: "top" }),
    sheetRatio: () => sheetRatio(doc, editor),
    sheetMode: () => {
      const s = [...editor.selection].map((id) => doc.get(id)).find((o) => isContainer(o));
      return isContainer(s) ? { now: s.container.mode ?? null, modes: session.styles.modes() } : null;
    },
    customRatios: () => session.styles.of(RATIO_KIND.id).map((c) => ({ name: c.name, ratio: c.data as number })),
    saveRatio: () => void saveCustomRatio(),
    manageRatios: () => {
      editor.stylesTab = RATIO_KIND.id;
      editor.stylesOpen = true;
      editor.changed();
    },
    ratioOfSheet: () => ratioOfSheet(doc, editor),
    setSheetRatio: (r, final) => setSheetRatio(doc, editor, r, final),
    boxOnSheet: () => boxOnSheet(doc, editor),
    moveOnSheet: (x, y, final) => moveOnSheet(doc, editor, x, y, final),
    placeOnSheet: (x, y, percent) => {
      const ids = [...editor.selection], on = new Set(rootsOf(ids.map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o)).map((o) => o.parent)), sheet = [...on][0], v = on.size === 1 && sheet !== undefined ? sheetView({ doc, editor, view, index }, sheet) : null;
      return v ? view.through(v.camera, () => (staged()?.actions ?? routedActions()).moveItems(ids, percent ? { x: (x / 100) * v.width, y: (y / 100) * v.height } : { x, y })) : "They are not all on one sheet (item.move places them on the view).";
    },
    resizeOnSheet: (w, h, final) => resizeOnSheet(doc, editor, w, h, final),
    sheetScale: () => sheetScalesContents(doc, editor),
    setSheetScale: (on) => setSheetScale(doc, editor, on),
    autoLayout: () => {
      const got = autoLayoutOf(doc, editor);
      if (!got) return null;
      const now = layoutNow(got.sheet, doc.ordered(), doc.space);
      return { layout: got.layout, ppu: textPpu(got.sheet.id), items: now.items.length, columns: columnsOf(got.layout, now.items, now.W, now.H), overflow: layoutOverflow(got.sheet, doc.ordered(), doc.space) };
    },
    setAutoLayout: (patch, final) => {
      // (a date order: the pictures on the sheet placed before they kept their library date get it now, in the same step)
      const got = patch.sort === "date" ? autoLayoutOf(doc, editor) : null;
      if (!got) return patchAutoLayout(doc, editor, patch, final);
      const here = keepStage();
      void libraryDates(doc.ordered().filter((o) => o.parent === got.sheet.id)).then((dates) => here(() => patchAutoLayout(doc, editor, patch, final, dates)));
    },
    layoutStyles: () => session.styles.of(LAYOUT_STYLE_KIND.id).map((st) => ({ name: st.name, summary: LAYOUT_STYLE_KIND.summary(st.data), data: st.data as SheetLayout })),
    saveLayoutStyle: (l) => void saveStyle(LAYOUT_STYLE_KIND.id, "", l).then((made) => { editor.message = made ? `Saved the layout “${made.name}” in Styles.` : "The layout could not be saved."; editor.changed(); }),
    inLayout: () => selectedInLayout(doc, editor),
    setInLayout: (patch) => setInLayout(doc, editor, patch),
    croppable: () => croppablePicture(doc, editor) !== null,
    cropped: () => isCropped(doc, editor),
    uncrop: () => uncropPicture(doc, editor),
    selectedFlip: () => selectedFlip(doc, editor),
    flip: (axis) => flipSelection(doc, editor, axis),
    unflip: () => unflipPictures(doc, editor),
    selectedAdjust: () => selectedAdjust(doc, editor),
    adjustStyles: adjustStylesApi,
    previewAdjust: (a) => previewAdjust(doc, editor, a),
    commitAdjust: (a, label) => asChange(label ?? "Adjust", () => commitAdjust(doc, editor, a, label)),
    copyAdjust: () => void copyAdjustments(doc, editor),
    pasteAdjust: () => pasteAdjustments(doc, editor),
    canPasteAdjust: () => canPasteAdjustments(),
    copyRendered: () => void copyAsShown(),
    bake: () => bakePicture(doc, editor, filesAssets, (shot) => storeFrame(assets, session, settings, shot)),
    selectedShape: () => {
      const o = selectedShape(doc, editor);
      return o ? { shape: o.shape, sides: o.sides, tips: o.tips, inner: o.inner } : null;
    },
    shapeSelected: (change, final = true) => asChange("Shape", () => commitShape(doc, editor, change, final), final),
    selectedSmoothing: () => selectedSmoothing(doc, editor),
    setSmoothing: (pct, final = true) => asChange("Smoothing", () => commitSmoothing(doc, editor, pct, final), final),
    selectedCorners: () => {
      const o = selectedCorners(doc, editor);
      if (!o) return null;
      const po = visibleObjects(doc, index, null, view.frameCamera, view.viewport, undefined, undefined, new Set([o.id])).find((p) => p.obj.id === o.id);
      const ppu = po && !po.cover ? po.proj.ppu : 0;
      if (!(ppu > 0 && ppu < Infinity)) return { radiusPx: [0], nodes: o.nodes, mixed: false };
      return { radiusPx: typeof o.radius === "number" ? [o.radius * ppu] : o.radius.map((v) => v * ppu), nodes: o.nodes, mixed: o.mixed };
    },
    cornersSelected: (px, final = true, full = false) => {
      const visible = visibleObjects(doc, index, null, view.frameCamera, view.viewport);
      asChange("Corner radius", () => commitCorners(doc, editor, px, (id) => {
        if (full) return fullPpu(id);
        const po = visible.find((p) => p.obj.id === id);
        return po && !po.cover ? po.proj.ppu : 0;
      }, final), final);
    },
    styleName: (link) => nameOfLink(link, (id) => session.styles.items.find((s) => s.id === id))?.name ?? null,
    stylePaint: (v) => stylePaint(v, session.styles),
    withStyles: (v) => withStyles(v, session.styles),
    paintSelected: (patch, final, link) => (final ? asChange("Fill and outline", () => commitPaint(doc, editor, patch, link === undefined ? undefined : patch.fill !== undefined ? { fill: link } : { stroke: link }, true)) : previewPaint(doc, editor, patch, true)),
  })));
  // How the Properties bar shows (ADR 0198): the bar at the top, or value chips just above the selection.
  const PROPS_WHERE = { bar: "under Appearance in the bar above", near: "under Appearance, just above the selection" } as const;
  const propsLayout = mountPropertiesLayout(document.getElementById("toolbar")!, host, editor, propsBar, () => settings.get("ui.properties"), { get: () => settings.get("ui.chipsGap"), set: (px) => setSetting("ui.chipsGap", px) });
  propsFollow = propsLayout.follow;
  const placeProps = (): void => {
    setPropsWhere(PROPS_WHERE[settings.get("ui.properties")]);
    propsBar.refresh();
  };
  placeProps();
  // File something just saved in the library in the folder and with the tags the settings give for its kind (what is saved from the canvas has its own).
  const fileInLibraryAs = (hash: string, kind: "export" | "pattern" | "svg"): Promise<string> =>
    fileInLibrary(session, hash, settings.get(`${kind}.folder`).trim(), shotTags({ screenshot: false, board: false, canvas: false, items: false, custom: settings.get(`${kind}.tags`) }, "", "", []));
  /** Whether these objects include a pattern made by the Pattern panel (its shapes keep how it was made). */
  const holdsPattern = (ids: Iterable<string>): boolean => [...ids].some((id) => doc.get(id)?.gen !== undefined);
  // Export… (ui/export-dialog.ts, ADR 0147): the picked sheet, picture or shapes as a picture file whose size is chosen there, from its shape.
  /** How big a target is on screen now, in CSS px: from an object of it in its frame, as the renderer projects it. */
  const screenSizeOf = (t: ExportTarget): { w: number; h: number } | null => {
    const po = visibleObjects(doc, index, null, view.frameCamera, view.viewport).find((p) => t.ids.has(p.obj.id) && (p.obj.frame ?? doc.space.world) === t.frame && !p.cover);
    if (!po || !(po.proj.ppu > 0)) return null;
    const w = D.toNumber(D.shift(D.sub(t.max.x, t.min.x), -po.obj.unit)) * po.proj.ppu;
    return Number.isFinite(w) && w > 0 ? { w, h: w / t.ratio } : null;
  };
  /** The canvas's background as #rrggbb, whatever notation the theme writes it in. */
  const canvasHex = (): string => {
    const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    c.fillStyle = theme.background;
    c.fillRect(0, 0, 1, 1);
    const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((v) => v!.toString(16).padStart(2, "0")).join("")}`;
  };
  const openExport = (again = false): void => {
    const targets = exportTargets(doc, editor);
    if (!targets.length || appView !== "canvas") {
      editor.message = "Select a sheet, a picture or some shapes to export.";
      editor.changed();
      return;
    }
    const each = targets.length === 1 && !again ? exportEachTargets(doc, editor) : [];
    (again ? exportAgain : openExportDialog)({
      screenSize: screenSizeOf,
      canvasColour: canvasHex,
      pickColour: (anchor, value, onInput) => openColourPopover(anchor, { name: "Background", value, onInput }),
      presets: {
        list: () => session.styles.of(EXPORT_KIND.id).map((s) => ({ id: s.id, name: s.name, data: s.data as ExportPreset })),
        save: async (data) => {
          const name = await promptDialog({ title: "Name the export preset", lines: [exportPresetSummary(data)], value: "", confirmLabel: "Save" });
          if (name === null) return null;
          const made = await saveStyle(EXPORT_KIND.id, name, data);
          return made && { id: made.id, name: made.name };
        },
        update: (id, data) => session.styles.update(id, data),
        manage: () => {
          editor.stylesTab = EXPORT_KIND.id;
          editor.stylesOpen = true;
          editor.changed();
        },
      },
      // Name formats (saved styles of the kind "exportname"): offered beside the name, saved from it, managed in the Styles panel.
      names: {
        list: () => session.styles.of(EXPORT_NAME_KIND.id).map((s) => ({ id: s.id, name: s.name, pattern: (s.data as { pattern: string }).pattern })),
        save: async (pattern) => {
          const name = await promptDialog({ title: "Name the name format", lines: [pattern], value: pattern, confirmLabel: "Save" });
          if (name === null) return null;
          const made = await saveStyle(EXPORT_NAME_KIND.id, name, { pattern });
          return made && { id: made.id, name: made.name };
        },
        manage: () => {
          editor.stylesTab = EXPORT_NAME_KIND.id;
          editor.stylesOpen = true;
          editor.changed();
        },
      },
      defaults: () => ({ pattern: settings.get("export.namePattern"), sizeRule: settings.get("export.sizeRule") }),
      canvasName: () => {
        const cur = session.current;
        return session.tree?.boards.find((b) => b.board.id === cur?.boardId)?.canvases.find((c) => c.id === cur?.canvasId)?.name ?? "canvas";
      },
      targets,
      ...(each.length ? { each } : {}),
      render: (t, w, h, bg) => renderExport({ doc, index, assets: filesAssets, theme }, t, w, h, bg),
      svg: (t, size) => svgOfTarget(doc, t, size),
      svgWarning: (ts) => svgWarningOfTargets(ts),
      pdfVector: (t, wPt, hPt) => pdfVectorOfTarget(doc, t, wPt, hPt),
      say: (text) => { editor.message = text; editor.changed(); },
      toLibrary: async (file, targets) => {
        if (!session.catalog) throw new Error("the library is not available in this tab");
        const { record } = await assets.importFileDetailed(file, false);
        const where = await fileInLibraryAs(record.hash, targets.some((t) => holdsPattern(t.ids)) ? "pattern" : "export");
        editor.message = `Exported “${file.name}” in ${where}.`;
        editor.messageAction = { label: "View", command: "library.reveal", run: () => void pressCommand("library.reveal", { hashes: [record.hash] }) };
        editor.changed();
      },
    });
  };
  // The dice (interaction/random-view.ts): the camera goes to a random place and zoom with nothing of the canvas near.
  const goRandomView = (): void => {
    const fc = randomEmptyView(doc.space, viewIsEmpty(index, view.viewport));
    if (fc) view.flyTo(fc);
    else {
      editor.message = "No empty view turned up: the canvas fills every place the dice may choose.";
      editor.changed();
    }
  };
  // Screenshot (ADR 0080, src/app/take-screenshot.ts)
  const takeScreenshot = makeTakeScreenshot({ session, settings, assets, doc, editor, view, index, canvas, host, appView: () => appView, dpr: () => dpr, renderNow, invalidate, padlocked });
  // Texture fills (ADR 0154): the chooser's Image and Objects take their source from the canvas or a file.
  setTextureHooks(createTextureHooks({
    doc,
    names: () => assetNames.map,
    editor,
    host: textures,
    nameOf: (hash) => assetNames.get(hash),
    libraryPictures: async () => {
      const list = await session.catalog?.list().catch(() => undefined);
      return (list?.entries ?? [])
        .filter((e) => e.type.startsWith("image/") && !e.card && e.present && !e.hidden)
        .sort((a, b) => b.importedAt - a.importedAt)
        .map((e) => ({ hash: e.hash, name: e.name, thumb: async () => (await session.catalog?.thumb(e.hash).catch(() => undefined))?.blob }));
    },
    importPicture: async (file) => {
      try {
        const { record } = await assets.importFileDetailed(file, false);
        if (!record.type.startsWith("image/") || record.card) {
          editor.message = "That file is not a picture.";
          editor.changed();
          return null;
        }
        if (session.catalog) await fileInLibrary(session, record.hash, "Fills", ["fill"]);
        return record.hash;
      } catch (err) {
        editor.message = `Could not take that picture: ${err instanceof Error ? err.message : String(err)}`;
        editor.changed();
        return null;
      }
    },
  }));
  setColourStyles({
    gradients: () => session.styles.of("gradient").map((s) => ({ name: s.name, gradient: s.data as Gradient })),
    saveGradient: (g) => saveStyle("gradient", "", g).then((made) => { if (made) { editor.message = "Saved the gradient to the Styles."; editor.changed(); } }),
    showGradients: () => {
      editor.stylesTab = "gradient";
      editor.stylesOpen = true;
      editor.changed();
    },
    colours: () => session.styles.of("colour").map((s) => String(s.data)),
    save: (hex) => saveStyle("colour", "", hex).then((made) => { if (made) { editor.message = `Saved ${hex.toUpperCase()} to the Styles of the library.`; editor.changed(); } }),
  });
  const history = new CameraHistory(view);
  // A bookmark of the picked things: the view that brings them into the window, saved while the camera stays where it is; its picture follows.
  const bookmarkPicked = (): Promise<void> | void => {
    if (!editor.selection.size) return;
    const before = view.frameCamera;
    focusObjects(doc, view, [...editor.selection], true);
    const saved = bookmarkList.add();
    view.setFrameCamera(before);
    return saved.then((b) => {
      if (!b) return void (editor.message = "The bookmark limit is reached.", editor.changed());
      return refreshThumbs([b.id]);
    });
  };
  // Fresh pictures for the bookmarks (ADR 0124): the canvas visits each place, one at a time, and comes back.
  let thumbsRunning = false;
  const refreshThumbs = async (ids?: readonly string[]): Promise<void> => {
    const list = ids ? bookmarkList.items.filter((b) => ids.includes(b.id)) : bookmarkList.items;
    if (thumbsRunning || !list.length || appView !== "canvas") return;
    thumbsRunning = true;
    const revealed = assets.revealing; // (the bookmarks' pictures are kept in the canvas files: drawn with padlocks)
    if (revealed) (assets.revealing = false), picture.clear();
    try {
      await updateThumbs({
        bookmarks: list,
        space: doc.space,
        canvas,
        getCamera: () => view.frameCamera,
        setCamera: (fc) => view.setFrameCamera(fc),
        renderClean: () => void renderNow({ pattern: true, overlays: false, transparent: false }),
        assetsIdle: () => {
          const q = assets.decodeLoad();
          return q.running + q.queued === 0;
        },
        hold: (on) => history.hold(on),
        save: (thumbs) => bookmarkList.setThumbs(thumbs),
        say: (text) => {
          editor.message = text;
          editor.changed();
        },
        redraw: () => invalidate(),
      });
    } finally {
      thumbsRunning = false;
      if (revealed) (assets.revealing = true), picture.clear(), invalidate(), syncReveal();
    }
  };
  editor.subscribe(() => {
    if (editor.cropId && !(editor.selection.size === 1 && editor.selection.has(editor.cropId))) editor.cropId = null; // (cropping ends when the picture is let go)
    document.body.classList.toggle("is-cropping", editor.cropId !== null); // (the floating bars and panels step aside, ADR 0118)
  });
  mountHud(document.getElementById("hud")!, view, stats, debug, {
    fit: (kind) => focusCycle.fit(kind),
    canCameraBack: () => history.canBack(),
    canCameraForward: () => history.canForward(),
    cameraBack: () => history.back(),
    cameraForward: () => history.forward(),
    subscribeCamera: (fn) => history.subscribe(fn),
    hasSelection: () => editor.selection.size > 0,
    selectedCount: () => editor.selection.size,
    toggleZen: () => setSetting("ui.zen", !settings.get("ui.zen")),
    randomView: () => goRandomView(),
    subscribeSelection: (fn) => void editor.subscribe(fn),
    saveText: () => SAVE_TEXT[persistence.state] + (persistence.state === "error" && persistence.lastError ? ` (${persistence.lastError})` : ""),
    saveState: () => persistence.state,
    subscribe: (fn) => void persistence.subscribe(fn),
    itemNames: () => settings.get("ui.names"),
    setItemNames: (m) => setSetting("ui.names", m),
    subscribeItemNames: (fn) => void settings.subscribe((key) => key === "ui.names" && fn()),
    pattern: () => settings.get("ui.pattern"),
    setPattern: (p) => setSetting("ui.pattern", p),
    subscribePattern: (fn) => void settings.subscribe((key) => key === "ui.pattern" && fn()),
    background: () => settings.get("ui.background"),
    setBackground: (hex) => setSetting("ui.background", hex),
    subscribeBackground: (fn) => void settings.subscribe((key) => key === "ui.background" && fn()),
    infoMode: () => settings.get("ui.info"),
    setInfoMode: (m) => setSetting("ui.info", m),
    subscribeInfo: (fn) => void settings.subscribe((key) => key === "ui.info" && fn()),
    scene: () => ({ objects: doc.size, drawn: stats.last?.visibleCount ?? 0, indexing: indexSync.building() }),
    quality: () => quality.level,
    diagnostics: () => {
      void pollProcesses();
      const mem = assets.stats();
      const q = assets.decodeLoad();
      const keptMem = engine.keptMemory();
      const heap = (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory; // (Chromium and the desktop app only)
      const mib = (b: number): string => (b / 2 ** 20).toFixed(0);
      return [
        `objects ${doc.size.toLocaleString()} · drawn ${stats.last?.visibleCount.toLocaleString() ?? 0}${indexSync.building() ? " · indexing…" : ""}`,
        `decoded ${mem.count} images · ${mib(mem.bytes)} / ${mib(mem.budget)} MiB · decoding ${q.running} · waiting ${q.queued}`,
        `pictures ${keptMem.pictures} · ${mib(keptMem.bytes)} MiB · undo ${doc.historySteps} steps · ${mib(doc.historyBytes())} MiB · library thumbnails ${assetsView.thumbsHeld()}${heap ? ` · JS ${mib(heap.usedJSHeapSize)} / ${mib(heap.jsHeapSizeLimit)} MiB` : ""}`,
        ...(processes ? [processes] : []),
        ...(freeze ? [`longest stop ${Math.round(freeze.ms)} ms, ${Math.round((performance.now() - freeze.at) / 1000)} s ago`] : []),
        ...(assetsView.lastOpen() ? [assetsView.lastOpen()] : []),
      ];
    },
    notify: (message) => {
      editor.message = message;
      editor.changed();
    },
  });
  applyZen(); // the button beside Home exists now
  // Information shown: Technical also says what each of the desktop app's processes holds (what the system's list shows), and the longest
  // time the page could not answer in the last minute (a stop), to find what makes it stop.
  let processes = "";
  let polledAt = 0;
  const pollProcesses = async (): Promise<void> => {
    const bridge = desktopBridge();
    if (!bridge?.memory || performance.now() - polledAt < 2000) return;
    polledAt = performance.now();
    const list = await bridge.memory().catch(() => []);
    const by = new Map<string, number>();
    for (const m of list) by.set(m.type, (by.get(m.type) ?? 0) + m.mb);
    processes = list.length ? `processes ${[...by].map(([t, mb]) => `${t === "Tab" ? "page" : t === "Browser" ? "app" : t.toLowerCase()} ${mb} MB`).join(" · ")} · all ${[...by.values()].reduce((a, b) => a + b, 0)} MB` : "";
  };
  let freeze: { ms: number; at: number } | null = null;
  try {
    new PerformanceObserver((l) => {
      const now = performance.now();
      if (freeze && now - freeze.at > 60_000) freeze = null; // (a minute later it is not news)
      for (const t of l.getEntries()) if (!freeze || t.duration > freeze.ms) freeze = { ms: t.duration, at: t.startTime };
    }).observe({ type: "longtask", buffered: false });
  } catch { /* (a browser that does not tell long tasks, Firefox: no line) */ }
  if (debug) mountDevPanel(document.getElementById("hud")!, view, doc, () => pruneSelection(doc, editor), (n) => notices.push(n));
  /** The AI agents that work on a canvas (theirs are told of later in the start). */
  let agentsOn: (canvas: string) => ReadonlyArray<{ id: string; name: string }> = () => [];
  const markNav = mountNavigator(document.getElementById("workspace")!, session, () => setView("canvas"), (c) => agentsOn(c));
  const followButton = document.querySelector<HTMLButtonElement>('[data-testid="follow-host"]');
  if (followButton) followHost(view, session, canvas, followButton);

  /** Save the picked paths as an SVG picture in the library (the same file "Save as SVG" writes). */
  const saveSvgToLibrary = async (): Promise<void> => {
    const text = svgOfSelection(doc, editor);
    if (text === null) {
      editor.message = "These shapes cannot be put in one drawing (too far apart in size).";
      editor.changed();
      return;
    }
    try {
      const name = "canvast-shapes.svg";
      const { record } = await assets.importFileDetailed(new File([text], name, { type: "image/svg+xml" }), false);
      const where = await fileInLibraryAs(record.hash, holdsPattern([...editor.selection, ...descendantsOf(doc.all(), editor.selection)]) ? "pattern" : "svg");
      editor.message = `Saved “${name}” in ${where}.${svgWarningOfSelection(doc, editor) ? ` ${svgWarningOfSelection(doc, editor)}` : ""}`;
      editor.messageAction = { label: "View", command: "library.reveal", run: () => void pressCommand("library.reveal", { hashes: [record.hash] }) };
    } catch (e) {
      editor.message = `Could not save to the library: ${(e as Error).message}`;
    }
    editor.changed();
  };
  /** Shows what is in a file's view on one card (doc/model.ts `preview`): its width kept, its height following the new picture; one step of undo. */
  function cardActions(from: ImageObject): CardActions {
    return {
      startAt: from.preview ?? "",
      setPreview: (preview, size) => {
        const o = doc.get(from.id);
        if (o?.kind !== "image" || editor.blockEdit()) return;
        const { crop: _crop, preview: _was, ...rest } = o;
        doc.commit(doc.transaction("Card preview", [{ ...rest, ...(preview && { preview }), pixelW: size.w, pixelH: size.h, h: (o.w * size.h) / size.w }])); // (none: its first page or view)
        editor.changed();
      },
      placeViews: (items) => {
        const o = doc.get(from.id);
        if (o?.kind !== "image" || editor.blockEdit()) return;
        editor.select(placeCardViews(doc, o, items).map((c) => c.id));
        editor.changed();
      },
      placeLines: (svg, size) => {
        const o = doc.get(from.id);
        if (o?.kind === "image") placeLinesBeside(doc, editor, view, o, svg, size);
      },
      pictureBeside: (record) => {
        const o = doc.get(from.id);
        if (o?.kind === "image" && !editor.blockEdit()) placePictureBeside(doc, editor, o, record, "Extract page");
      },
    };
  }
  const fileKinds = new Map<string, { card: boolean; open: boolean; svg: boolean; note: boolean; view: boolean }>();
  // (what the library says of an asset, read once: until it is read, nothing)
  const fileKindOf = (hash: string): { card: boolean; open: boolean; svg: boolean; note: boolean; view: boolean } => {
    if (!fileKinds.has(hash)) {
      fileKinds.set(hash, { card: false, open: false, svg: false, note: false, view: false });
      void session.catalog?.entry(hash).then((e) => {
        if (!e) return void fileKinds.delete(hash); // (not in the library yet, a picture just placed: asked again)
        fileKinds.set(hash, { card: isCard(e), open: desktopBridge() ? !meta(e).hidden : fileActionsOf(e.name, e.type).canOpen, svg: e.type === "image/svg+xml", note: !!noteKindOf(e.name), view: !!viewKindNamed(e.name) });
        contextBar.update();
      });
    }
    return fileKinds.get(hash)!;
  };
  /** The SVG pictures selected, those among anything else selected too. */
  const svgPictures = (): ImageObject[] => [...editor.selection].map((id) => doc.get(id)).filter((o): o is ImageObject => o?.kind === "image" && fileKindOf(o.assetId).svg);
  /** A note card's size when placed (Settings > Notes, Note card size); null for any other picture. */
  const noteWidth = (o: ImageObject): number | null => (fileKindOf(o.assetId).note ? settings.get("notes.cardWidth") : null);
  // The selection action bar follows the selection box (updated after each drawn frame).
  // Menus and pickers keep off the selected items.
  setMenuAvoid(() => {
    // (while words are typed, they are what a menu of the format bar must not cover: the change it makes is seen there)
    const typed = textEditor.isOpen && appView === "canvas" ? document.querySelector<HTMLElement>(".text-editor:not([hidden])") : null;
    if (typed) {
      const [r, c] = [typed.getBoundingClientRect(), host.getBoundingClientRect()];
      return { left: r.left - c.left, top: r.top - c.top, right: r.right - c.left, bottom: r.bottom - c.top };
    }
    const b = editor.selectionCorners();
    if (!b || editor.selection.size === 0 || appView !== "canvas") return null; // (the canvas's selection is not on the screen in another view)
    const xs = b.map((c) => c[0]);
    const ys = b.map((c) => c[1]);
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
  });
  hintLine.current = mountHintLine(editor, doc, () => settings.get("ui.hints"));
  // The Actions bar's actions for a view of a canvas (its document, editor and camera): the main view's, and a pinned one's (Pins, ADR 0208)
  const barActionsFor = (doc: DocumentStore, editor: EditorState, view: ViewState): ContextActions => ({
      duplicate: () => duplicateSelection(doc, editor, view),
      outline: () => convertTextToPath(doc, editor),
      setOnPath: () => setTextOnPath(doc, editor),
      canSetOnPath: () => canSetOnPath(doc, editor),
      setInShape: () => setTextInShape(doc, editor),
      canSetInShape: () => canSetInShape(doc, editor),
      takeOffPath: () => takeTextOffPath(doc, editor),
      canTakeOffPath: () => canTakeOffPath(doc, editor),
      canOutline: () => canOutline(doc, editor),
      splitPaths: () => splitPaths(doc, editor),
      canSplitPaths: () => canSplitPaths(doc, editor),
      simplify: () => simplifySelection(doc, editor),
      canSimplify: () => canSimplify(doc, editor),
      strokeToPath: () => strokeToPath(doc, editor),
      outlineStroke: (profile) => outlineStroke(doc, editor, profile),
      setWidthProfile: (profile) => setWidthProfile(doc, editor, profile),
      makeNetwork: () => makeNetwork(doc, editor),
      releaseNetwork: () => releaseNetwork(doc, editor),
      canMakeNetwork: () => canMakeNetwork(doc, editor),
      canReleaseNetwork: () => canReleaseNetwork(doc, editor),
      divide: () => divide(doc, editor),
      shapeBuilder: () => startShapeBuilder(doc, editor),
      finishBuilder: (apply) => (editor.gapFill ? finishGapFill(editor) : finishShapeBuilder(doc, editor, apply)),
      canFillGaps: () => canFillGaps(doc, editor),
      fillGaps: () => fillAllGaps(doc, editor, view, settings.get("shape.gapClosePx")),
      fillGap: () => startGapFill(doc, editor, view, settings.get("shape.gapClosePx")),
      canDivide: () => canDivide(doc, editor),
      makeMask: (mode) => makeMask(doc, editor, mode),
      makeClippingMask: () => makeClippingMask(doc, editor),
      canMakeMask: () => canMakeMask(doc, editor),
      changeMask: (change) => changeMask(doc, editor, change),
      selectMask: () => selectTheMask(doc, editor),
      canReleaseMask: () => canReleaseMask(doc, editor),
      selectedMask: () => selectedMask(doc, editor),
      canOutlineStroke: () => canOutlineStroke(doc, editor),
      canStrokeToPath: () => canStrokeToPath(doc, editor),
      combine: (op) => combineSelection(doc, editor, op),
      booleanState: () => booleanSelection(doc, editor)?.op ?? null,
      booleanGroup: () => {
        const b = booleanSelection(doc, editor);
        return b && { group: b.gid, shape: [...editor.selection].find((id) => { const o = doc.get(id); return o?.kind === "path" && o.result === b.gid; }) ?? null };
      },
      groupJoin: () => groupJoinMode(doc, editor),
      addToGroup: () => addToBooleanGroup(doc, editor),
      takeOutOfGroup: () => takeOutOfBooleanGroup(doc, editor),
      releaseBoolean: () => {
        const b = booleanSelection(doc, editor);
        if (b) releaseBoolean(doc, editor, b.gid);
      },
      flattenBoolean: () => {
        const b = booleanSelection(doc, editor);
        if (b) flattenBoolean(doc, editor, b.gid);
      },
      canCombine: () => canCombine(doc, editor),
      resetRotation: () => void resetRotation(doc, editor),
      applyRotation: () => void applyRotation(doc, editor),
      resetProportions: () => void resetProportions(doc, editor),
      resettable: () => resettable(doc, editor),
      resetSize: () => void resetSize(doc, editor, view, noteWidth),
      canResetSize: () => sizeResets(doc, editor, view, noteWidth).length > 0,
      resetSizeBlock: () => sizeResetBlock(doc, editor, view),
      matchSize: (axis, pick) => matchSize(doc, editor, view, axis, pick),
      isPicture: (id) => doc.get(id)?.kind === "image",
      isSizable: (id) => { const o = doc.get(id); return !!o && sizable(o); },
      tag: () => {
        editor.tagsOpen = true;
        editor.changed();
        requestAnimationFrame(() => tagsPanel.focusAdd());
      },
      fileSelection: () => {
        const ids = [...editor.selection];
        const o = ids.length === 1 ? doc.get(ids[0]!) : undefined;
        if (o?.kind !== "image") return null;
        const k = fileKindOf(o.assetId);
        return k.card ? { hash: o.assetId, open: k.open, note: k.note, view: k.view } : null;
      },
      pictureTools: () => {
        const sa = selectedAdjust(doc, editor);
        return sa ? { still: sa.stills && [...editor.selection].some((id) => doc.get(id)?.kind === "image"), canPaste: canPasteAdjustments() } : null;
      },
      adjustState: () => {
        const a = editor.selection.size && !editor.gesturing ? selectedAdjust(doc, editor) : null;
        return a ? { adjusted: Object.keys(a.adjust).length > 0 } : null;
      },
      toggleAdjust: () => {
        if (!selectedAdjust(doc, editor) && !editor.adjustOpen) return;
        editor.adjustOpen = !editor.adjustOpen; // the Adjust panel (ui/adjust-panel.ts, ADR 0123)
        editor.changed();
      },
      resetAdjust: () => asChange("Reset adjustments", () => commitAdjust(doc, editor, {}, "Reset adjustments")),
      copyAdjust: () => void copyAdjustments(doc, editor),
      pasteAdjust: () => pasteAdjustments(doc, editor),
      copyRendered: () => void copyAsShown(),
      bake: () => bakePicture(doc, editor, filesAssets, (shot) => storeFrame(assets, session, settings, shot)),
      photoCraft: PHOTOCRAFT_FEATURES.entry.canvasPictures && photoCraft.available ? { run: (anchor, how) => photoCraft.editSelection(anchor, how), offered: () => photoCraft.offered() } : null,
      svgPicture: () => svgPictures().length > 0,
      palettes: () => session.styles.of("palette").map((x) => ({ id: x.id, name: x.name })),
      vectorise: async () => {
        const pics = svgPictures(), texts = new Map<string, string>();
        for (const hash of new Set(pics.map((o) => o.assetId))) {
          const rec = await assets.record(hash);
          if (rec) texts.set(hash, await rec.blob.text());
        }
        vectorisePictures(doc, editor, view, pics.map((o) => o.id), texts);
      },
      canExportSvg: () => canExportSvg(doc, editor),
      saveSvgToLibrary: () => void saveSvgToLibrary(),
      initialState: () => initialShapeState(doc, editor),
      setInitialState: (onlyMissing) => setInitialShape(doc, editor, onlyMissing, settings.get("shape.initialPaint")),
      resetInitialState: () => resetToInitialShape(doc, editor),
      canExport: () => exportTarget(doc, editor) !== null,
      exportPicture: () => openExport(),
      canExportAgain: () => exportedBefore(exportTargets(doc, editor)),
      exportAgain: () => openExport(true),
      canDownload: () => pickedFiles(doc, editor).length > 0,
      downloadFile: () => void downloadSelection(doc, editor, assets, session, settings),
      canMakeNoteFiles: () => [...editor.selection].some((id) => { const o = doc.get(id); return o?.kind === "text" && !!o.card; }),
      makeNoteFiles: () => makeNoteFiles(),
      editNote: () => {
        const o = doc.get([...editor.selection][0] ?? "");
        if (o?.kind === "image") void notePanel.open(o.assetId, cardActions(o));
      },
      openFile: () => {
        const o = [...editor.selection].map((id) => doc.get(id)).find((x) => x?.kind === "image");
        if (o?.kind !== "image") return;
        const desktop = desktopBridge();
        if (!desktop) return void openOriginalInTab(assets, o.assetId);
        // The desktop app: the file in the workspace folder, in the system's app for its kind.
        void (async () => {
          const file = await session.storage?.originals.fileOf(o.assetId).catch(() => null);
          const problem = file ? await desktop.openFile(file) : "its file is not in the workspace folder yet; try again in a moment";
          if (problem) {
            editor.message = `Could not open it: ${problem}.`;
            editor.changed();
          }
        })();
      },
      hasLibraryItems: () => [...editor.selection].some((id) => doc.get(id)?.kind === "image"),
      showInLibrary: () => {
        const hashes = [...new Set([...editor.selection].map((id) => doc.get(id)).flatMap((o) => (o?.kind === "image" ? [o.assetId] : [])))];
        if (!hashes.length) return;
        setView("assets");
        void assetsView.reveal(hashes);
      },
      group: () => groupSelection(doc, editor),
      putOnSheet: () => sheetSelection(doc, editor),
      canSheetEach: () => canSheetEach(doc, editor),
      sheetEach: () => sheetEach(doc, editor),
      fitSheet: () => fitSheet(doc, editor),
      canFitSheet: () => canFitSheet(doc, editor),
      fitOnSheet: (m) => fitOnSheet(doc, editor, m),
      canFitOnSheet: (m) => canFitOnSheet(doc, editor, m),
      comicPanels: () => panelCount(doc, editor),
      cutPanels: (dir) => void splitSelectedPanels(doc, editor, dir),
      mergePanels: () => void mergeSelectedPanels(doc, editor),
      autoLayout: () => autoLayoutState(doc, editor),
      setAutoLayout: (on) => setAutoLayout(doc, editor, on),
      layoutOnSheet: () => autoLayoutShortcut(doc, editor),
      attach: () => {
        editor.attachMode = !editor.attachMode;
        editor.changed();
      },
      detach: () => detachSelection(doc, editor),
      canDetach: () => canDetach(doc, editor),
      copyMarkdown: () => copySelectedMarkdown(),
      releaseSheet: () => releaseSheets(doc, editor),
      canReleaseSheet: () => [...editor.selection].some((id) => isContainer(doc.get(id))),
      ungroup: () => ungroupSelection(doc, editor),
      arrange: (to) => arrangeSelection(doc, editor, to),
      layout: (cmd) => runLayout(cmd, { doc, editor, view }),
      gap: () => settings.get("arrange.gap"),
      laidOutOrder: () => { const s = laidOutSheetOfSelection(doc, editor); return s ? (s.container.layout.sort ?? "stack") : null; },
      keepTidy: () => view === mainView && settings.get("arrange.keepTidy"),
      ...(view === mainView ? { setKeepTidy: (on: boolean) => setSetting("arrange.keepTidy", on) } : {}), // (no Keep it tidy in a Pins window)
      setGap: (gap) => {
        setSetting("arrange.gap", gap);
        // Choosing another space right after arranging the same items lays them out again with it (one more undo step).
        return lastGrid && lastGrid.ids === [...editor.selection].sort().join() ? runLayout({ grid: lastGrid.cmd.grid }, { doc, editor, view }) : undefined;
      },
      setFlag: (flag) => setFlag(doc, editor, flag),
      deleteSelection: () => deleteSelection(doc, editor),
      findCommand: () => palette.open(),
  });
  setBarActions("main", barActionsFor(doc, editor, view));
  // The Actions bar follows the view in use (the main view, or a Pins window pressed last): in a pinned view it has its Arrange only
  const contextBar = mountContextBar(
    host,
    editorInUse,
    docInUse,
    routedBarActions(),
    () => (focusedCanvasView() === "main" ? appView !== "canvas" : false) || textEditor.isOpen,
    () => (focusedCanvasView() === "main" ? settings.get("ui.actions") : "bottom"),
    () => (focusedCanvasView() === "main" ? null : ["Arrange"]),
  );
  // (the one Actions bar goes where the view in use is: along the bottom of a Pins window while its canvas is, so it shows over any view)
  editorInUse.subscribe(() => {
    const v = focusedCanvasView();
    const into = v === "main" ? host : (pinsWindows?.barHost(v) ?? host);
    if (contextBar.wrap.parentElement !== into) into.appendChild(contextBar.wrap);
  });
  contextUpdate = contextBar.update;
  // (a picture's file name comes a moment after it is placed: what the bar offers for it, Edit in PhotoCraft, depends on its kind)
  assetNames.subscribe(calmly(() => contextBar.update(), () => true));
  // (where the Actions bar stands is no longer a row of Settings: a change by a command or the debug hook takes effect at once, not at the next frame)
  settings.subscribe((key) => key === "ui.actions" && contextUpdate());

  // The tools start where the view tabs and the workspace menu end (stylesheet: --nav-w).
  const navBox = document.getElementById("nav")!;
  const barBox = document.getElementById("toolbar")!;
  /** The lowest bottom of the bars seen, by window width and settings (`measureNav`). */
  const barBottoms = new Map<string, number>();
  const measureNav = (): void => {
    const root = document.documentElement.style;
    root.setProperty("--nav-w", `${Math.ceil(navBox.getBoundingClientRect().right)}px`);
    // The panels' buttons are a column at the right edge: the panels docked on the right open beside it (stylesheet: --dock-w).
    const dock = barBox.querySelector<HTMLElement>(".dock")?.getBoundingClientRect();
    root.setProperty("--dock-w", `${Math.ceil(dock ? dock.width : 0)}px`);
    // Side panels start below the toolbar, however many rows it wraps to: the Properties bar, or its chips at the top (ADR 0198).
    // The options' row (the Properties bar, or its chips at the top) comes and goes with the tool and the selection (none for the Hand):
    // the panels, the rail of a small window and what else starts under the bars keep their place, at the lowest that row has reached for
    // this window and these settings. A row under it that shows only now and then (the colours of a selection) moves them only on a small
    // window, where the rows stack, and only while shown.
    const shownOpts = [...barBox.querySelectorAll<HTMLElement>(".toolbar")].filter((t) => !t.hidden && !t.closest(".props-park"));
    const extra = (t: HTMLElement): boolean => t.dataset["cmdGroup"] === "Colours";
    const mainRows = shownOpts.filter((t) => !extra(t));
    const extraRows = shownOpts.filter(extra);
    // On a phone the three bars stack in rows. Their places come from measured heights (never from a guessed row height), so the gap between
    // the rows is the same everywhere: the rows are positioned by these (stylesheet: --nav-bottom, --dock-h), and the bottom of the last row follows.
    const near = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--near")) || 6;
    const navBottom = navBox.getBoundingClientRect().bottom;
    const dockH = dock?.height ?? 0;
    root.setProperty("--nav-bottom", `${Math.ceil(navBottom)}px`);
    root.setProperty("--rail-right", `${Math.ceil(barBox.querySelector<HTMLElement>(".rail")?.getBoundingClientRect().right ?? 0)}px`);
    root.setProperty("--dock-h", `${Math.ceil(dockH)}px`);
    const heightOf = (rows: HTMLElement[]): number => rows.reduce((t, r) => t + r.getBoundingClientRect().height, 0);
    let main: number;
    let below: number;
    if (window.matchMedia("(max-width: 640px)").matches) {
      // (the rows' own places are not final until the stylesheet has used the numbers above: only these sums count)
      const mainH = heightOf(mainRows), extraH = heightOf(extraRows);
      main = navBottom + (mainH ? near + mainH : 0); // (the panels' buttons are a column on the right, not a row)
      below = extraH ? near + extraH : 0;
    } else {
      main = Math.max(navBottom, ...mainRows.map((t) => t.getBoundingClientRect().bottom)); // (the panels' buttons are a column at the right edge)
      below = 0; // (a wide window: the colours row is in the middle, between the panels at the sides; they stay where they are)
    }
    const html = document.documentElement;
    const key = `${appView}|${innerWidth}|${barBox.querySelector(".props-park .toolbar") ? "near" : "bar"}|${html.dataset["groupNames"] ?? ""}|${html.dataset["density"] ?? ""}|${getComputedStyle(html).getPropertyValue("--ui-scale")}`;
    const kept = Math.max(Math.ceil(main), barBottoms.get(key) ?? 0);
    barBottoms.set(key, kept);
    root.setProperty("--bar-bottom", `${Math.ceil(kept + below)}px`);
    for (const el of [barBox.querySelector<HTMLElement>(".dock"), document.querySelector<HTMLElement>(".hud-controls")]) if (el) syncScroll(el);
    // The hint line takes all the room the bottom-right controls leave (it was given a fixed width that they outgrew).
    const hc = document.querySelector<HTMLElement>(".hud-controls");
    root.setProperty("--controls-w", `${Math.ceil(hc?.getBoundingClientRect().width ?? 0)}px`);
    const hudBottom = document.querySelector<HTMLElement>(".hud-bottom");
    root.setProperty("--hud-bottom-h", `${Math.ceil(hudBottom?.getBoundingClientRect().height ?? 0)}px`);
    if (hc && !watchedControls) {
      watchedControls = true;
      new ResizeObserver(measureNav).observe(hc);
      if (hudBottom) new ResizeObserver(measureNav).observe(hudBottom);
    }
  };
  let watchedControls = false;
  new ResizeObserver(measureNav).observe(navBox);
  new ResizeObserver(measureNav).observe(barBox);
  const dockEl = barBox.querySelector<HTMLElement>(".dock");
  if (dockEl) new ResizeObserver(measureNav).observe(dockEl);
  const railEl = barBox.querySelector<HTMLElement>(".rail");
  if (railEl) new ResizeObserver(measureNav).observe(railEl);
  const optsEl = barBox.querySelector<HTMLElement>(".toolbar");
  if (optsEl) new ResizeObserver(measureNav).observe(optsEl);
  window.addEventListener("resize", measureNav);
  const controlsEl = document.querySelector<HTMLElement>(".hud-controls");
  if (controlsEl) new ResizeObserver(measureNav).observe(controlsEl);
  measureNav();

  // Top-level views. The canvas keeps its camera, selection and history while hidden.
  const assetsRoot = document.getElementById("assets-view")!;
  const setView = (v: AppView): void => {
    if (v === appView) return;
    const was = appView;
    appView = v;
    document.body.dataset["view"] = v;
    markTab(v);
    markNav(v);
    host.inert = v !== "canvas";
    closeMoreMenu(); // (a menu opened on the canvas, e.g. the long-press list, does not follow to another view)
    // (the view left is put away; one that fails to is reported, never a switch left half done: the next view always shows)
    const away = (what: string, fn: () => unknown): void => {
      try {
        fn();
      } catch (e) {
        console.error(`Leaving ${what}:`, e);
      }
    };
    if (was === "assets") away("the Library", () => assetsView.hide());
    // Leaving the canvas: its kept picture and the pictures it decoded are let go (made again when it is back), so the Library does not run on top of them.
    if (was === "canvas") {
      picture.clear();
      assets.releaseIdle();
    }
    if (was === "settings") away("Settings", () => settingsView.hide());
    // (at once: the view left never draws, nor takes back the sidebar it lent, under the next one; hidden whatever the view left, so it can never stay over another one)
    if (v !== "notes") away("the Notes view", () => planner()?.made()?.hide());
    if (was === "photocraft") photoCraft.hide();
    else if (v === "photocraft") viewBeforePhotoCraft = was;
    if (was === "painting") away("the Painting view", () => painting.hide());
    if (v === "assets") assetsView.show();
    else if (v === "settings") settingsView.show();
    else if (v === "notes") void planner()?.view().then((p) => (appView === "notes" ? p.show() : undefined), () => undefined); // (a failure is said by the planner) // (made after a switch away: not shown over that view)
    else if (v === "photocraft") photoCraft.show();
    else if (v === "painting") painting.show();
    else {
      invalidate();
      canvas.focus();
    }
    // The Settings view is not remembered: a reload opens the canvas or the Assets view.
    if (v === "canvas" || v === "assets" || v === "notes" || v === "painting") setSetting("ui.view", v);
  };
  const markTab = mountViewSwitch(document.getElementById("view-switch")!, setView, PHOTOCRAFT_FEATURES.entry.view && photoCraft.available);
  // The painting tool (src/painting/): a view of its own beside Library and Notes; switched off in src/app/packages.ts, none of it shows.
  const painting = mountPaintingHost({
    settings,
    session,
    assets,
    say: (text) => {
      editor.message = text;
      editor.changed();
    },
    enterView: () => setView("painting"),
    toCanvas: () => setView("canvas"),
    inView: () => appView === "painting",
    ...(PHOTOCRAFT_FEATURES.entry.libraryItems && photoCraft.available ? { photoCraft: (hash: string) => void photoCraft.editItem(hash) } : {}),
    // a painting's vector layers: this canvas's own renderer, view, tools, menu and floating toolbar (app/vector-layer.ts)
    vector: vectorLayers({
      assets: () => assets, theme: () => theme, dpr: () => dpr, toolbar: document.getElementById("toolbar")!,
      engine: (o) => {
        const e = createCanvasView({
          canvas: o.canvas, ctx: o.ctx, doc: o.doc, view: o.view, stats: new FrameStats(), clear: true,
          editor: () => o.editor, settings: () => settings, assets: () => assets, assetNames: () => assetNames, theme: () => theme, dpr: () => dpr,
          choicesAt: () => [], hintRefresh: () => undefined, shown: o.shown, drawn: () => undefined,
        });
        const ready = (): void => { e.picture.ready(); e.invalidate(); };
        return { ...e, follow: (ed: EditorState) => { const off = e.follow(ed); assetsReady.add(ready); return () => { off(); assetsReady.delete(ready); }; } };
      },
      wire: (el, now, editText) => wireCanvasView(el, now, false, { editText, noDoubleClick: false, openSearch: () => undefined }, true),
      textEditor: (host, v, dc, ed) => mountTextEditor(host, v, dc, ed, libraryFonts, () => "bar"),
      actionsFor: (...a) => canvasActionsFor(...a),
      barActionsFor,
      hold: (v, actions) => {
        const it: CanvasView = {
          id: "painting-vector", doc: v.doc, editor: v.editor, view: v.view, index: v.index, actions, bar: barActionsFor(v.doc, v.editor, v.view),
          draw: drawHostFor(v.doc, v.editor, v.view, v.index, (fn) => onStage(it, fn)), texture: createTextureHost({ doc: v.doc, index: v.index, assets: filesAssets, theme: () => theme, editor: v.editor }),
        };
        return holdStage(it);
      },
    }),
  });
  const paintingTab = (): void => {
    const tab = document.querySelector<HTMLElement>('[data-testid="view-painting"]');
    if (tab) tab.hidden = !painting.enabled();
  };
  paintingTab();
  // (a painting with changes is saved when the page goes: the browser waits for nothing, so the save is started at once)
  window.addEventListener("pagehide", () => void painting.saveIfChanged());
  void followFrameSetting(settings);
  followScrolling();
  markTab("canvas");
  markNav("canvas");
  /** A Library view in `root` (the Library view, and a Pins window's: ADR 0208, embedded, without its details panel). */
  const libraryIn = (root: HTMLElement, embedded = false) => mountAssetsView(root, session, assets, () => setView("canvas"), notices, settings, PHOTOCRAFT_FEATURES.entry.libraryItems && photoCraft.available ? (hash) => void photoCraft.editItem(hash) : undefined, { embedded });
  const assetsView = libraryIn(assetsRoot);
  // A font's card on a canvas: the viewer's sample sentence, on its ground (a ground that follows the theme is drawn again with it).
  const fontCardsLook = (): void => {
    setFontCardLook({ sample: session.fontSample, ground: session.viewGround });
    for (const [h, n] of assetNames.map) if (isFontFile({ type: "", name: n })) assets.forget(h);
    picture.clear();
    invalidate();
  };
  session.onFontLook = fontCardsLook;
  // Art files' cards: from the small picture each keeps, or its whole merged one (Settings > Performance); drawn again when it changes.
  assets.artFullSize = () => settings.get("quality.artCards") === "full";
  settings.subscribe((key) => {
    if (key !== "quality.artCards") return;
    for (const [h, n] of assetNames.map) if (isArtFile(n)) assets.forget(h);
    picture.clear();
    invalidate();
  });
  fontCardsLook();
  settings.subscribe((key) => key === "ui.theme" && fontCardsLook());
  // A note's card on a canvas opens in the note panel (a double-click, Edit note): the same editor and saving as in the library.
  /** Into the library as a note, filed in the Notes folder (Settings > Notes): its record, or undefined. */
  const storeNote = async (file: File): Promise<AssetRecord | undefined> => {
    const hash = await assetsView.fileNote(file, false);
    return hash ? await assets.record(hash).catch(() => undefined) : undefined;
  };
  // The Note tool's click or box (ADR 0205: a command, which waits for the note's file).
  // A command of the selection given ids works on those items, and the selection is put back after (B28: an agent changes any item by its id).
  commands.setExpander((ids) => {
    const { doc } = partsInUse();
    if (ids.every((id) => doc.get(id))) return ids;
    const inGroup = new Map<string, string[]>();
    for (const o of doc.all()) for (const g of o.groups ?? []) (inGroup.get(g) ?? inGroup.set(g, []).get(g)!).push(o.id);
    return [...new Set(ids.flatMap((id) => (doc.get(id) ? [id] : (inGroup.get(id) ?? [id]))))];
  });
  commands.setTargeter((ids, run) => {
    const { doc, editor } = partsInUse();
    const missing = ids.filter((id) => !doc.get(id));
    if (missing.length) return { ok: false, error: `No item has the id ${missing.slice(0, 3).map((id) => `"${id}"`).join(", ")}${missing.length > 3 ? ` (and ${plural(missing.length - 3, "more")})` : ""}.` };
    if (!ids.length) return { ok: false, error: "ids is empty: name at least one item." };
    const was = [...editor.selection];
    const back = (): void => editor.select(was.filter((id) => doc.get(id)));
    editor.select(ids);
    try {
      const r = run();
      if (r instanceof Promise) return r.finally(back);
      back();
      return r;
    } catch (e) {
      back();
      throw e;
    }
  });
  commands.setProvider("note-tool", () => [
    { id: "canvas.newNoteAt", group: "Canvas", kind: "canvas", title: "New canvas note", hint: "A note file, its card where you click", risk: "edit", why: () => null,
      options: [{ name: "x", type: "number", doc: "where, in px from the canvas's left", required: true }, { name: "y", type: "number", doc: "where, in px from its top", required: true }, { name: "width", type: "number", doc: "its card's width in px", min: 1, max: 100000 }],
      exec: (o) => newNoteAt({ x: Number(o["x"]), y: Number(o["y"]) }, o["width"] === undefined ? undefined : Number(o["width"])) },
  ]);
  // The Note tool (M): a new markdown note, its card placed where the canvas was clicked (as wide as a box dragged), opened in the note panel.
  newNoteAt = async (at, widthPx = settings.get("notes.cardWidth")) => {
    if (editor.blockEdit() || !session.catalog) return;
    const rec = await storeNote(newNoteFile(await newNoteName(session, settings)));
    if (!rec) return;
    const o = imageAt(rec, doc, view, at.x, at.y, widthPx, (widthPx * rec.pixelH) / rec.pixelW, doc.topZ() + 1);
    doc.commit(doc.transaction("New note", [o]));
    // (back to Select, the card selected: each note is a file, so a second click must not make another one by accident; the owner's ask,
    // the one tool that does not stay after making something)
    editor.setTool("select");
    editor.select([o.id]);
    editor.changed();
    void notePanel.open(rec.hash);
  };
  // Note cards, whatever placed them and whenever: each is laid out at its own size (one stretched before keeps its look, on a page of that shape), and
  // with "Whole note" as tall as its note. No undo step: `remap` keeps the undo history in step, as for a new version of a file.
  const noteTexts = new Map<string, { name: string; text: string }>(); // (by hash, so what is read is the version's own)
  const otherAssets = new Set<string>();
  const pageHeights = new Map<string, number>();
  let notesSyncing = false;
  let notesAgain = false;
  let notesTimer = 0;
  const syncNoteCards = async (): Promise<void> => {
    if (notesSyncing) return void (notesAgain = true);
    if (session.readOnly || !session.catalog) return;
    notesSyncing = true;
    try {
      const whole = settings.get("notes.cardShows") === "whole";
      for (const o of [...doc.all()]) {
        if (o.kind !== "image" || o.media || otherAssets.has(o.assetId)) continue;
        if (!noteTexts.has(o.assetId)) {
          const e = await session.catalog.entry(o.assetId).catch(() => undefined);
          if (!e) continue; // (not listed yet, or gone: looked at again on the next pass)
          if (!noteKindOf(e.name) || tooBigForNote(e.name, e.size)) {
            otherAssets.add(o.assetId);
            continue;
          }
          const rec = await assets.record(o.assetId).catch(() => undefined);
          if (!rec) continue; // (a hidden note while locked)
          noteTexts.set(o.assetId, { name: e.name, text: await rec.blob.text() });
        }
        const key = `${o.assetId}|${o.pixelW}`;
        if (whole && !pageHeights.has(key)) {
          const n = noteTexts.get(o.assetId)!;
          pageHeights.set(key, Math.max(8, Math.ceil(((await notePageHeight(n.name, n.text, o.pixelW / CARD_SCALE, o.assetId)) * CARD_SCALE) / 8) * 8));
        }
      }
      let changed = false;
      doc.remap((o) => {
        if (o.kind !== "image" || !noteTexts.has(o.assetId)) return o;
        const pixelH = (whole && pageHeights.get(`${o.assetId}|${o.pixelW}`)) || (o.page ? o.pixelH : Math.max(8, Math.round((o.pixelW * o.h) / o.w / 8) * 8));
        if (o.page && pixelH === o.pixelH) return o;
        changed = true;
        const { crop: _crop, ...rest } = o; // shortcut: a turned card grows from its top left, not its middle; compensate if turned notes matter.
        return { ...rest, page: true, pixelH, h: (o.w / o.pixelW) * pixelH };
      });
      if (changed) editor.changed();
    } finally {
      notesSyncing = false;
      if (notesAgain) (notesAgain = false, wantNoteSync());
    }
  };
  const wantNoteSync = (): void => {
    clearTimeout(notesTimer);
    notesTimer = window.setTimeout(() => void (syncNoteCards(), syncOldPdfCards()), 120);
  };
  // A PDF imported before its pages were drawn has a card of the plain card's shape: its cards on a canvas take the shape of the first page. No undo step (as above).
  const pdfShapes = new Map<string, { w: number; h: number } | null>();
  let pdfSyncing = false;
  const syncOldPdfCards = async (): Promise<void> => {
    if (!session.catalog || session.readOnly || pdfSyncing) return;
    pdfSyncing = true;
    try {
      await syncPdfCardsNow();
    } finally {
      pdfSyncing = false;
    }
  };
  const syncPdfCardsNow = async (): Promise<void> => {
    if (!session.catalog) return;
    let changed = false;
    for (const o of [...doc.all()]) {
      if (o.kind !== "image" || o.preview || o.pixelW !== FILE_CARD_W || o.pixelH !== FILE_CARD_H) continue;
      if (!pdfShapes.has(o.assetId)) {
        const e = await session.catalog.entry(o.assetId).catch(() => undefined);
        if (!e) continue;
        const rec = isPdfFile(e) ? await assets.record(o.assetId).catch(() => undefined) : undefined;
        pdfShapes.set(o.assetId, rec ? await pdfCardShape(new Uint8Array(await rec.blob.arrayBuffer())) : null);
      }
      changed ||= !!pdfShapes.get(o.assetId);
    }
    if (!changed) return;
    doc.remap((o) => {
      const z = o.kind === "image" && !o.preview && o.pixelW === FILE_CARD_W && o.pixelH === FILE_CARD_H ? pdfShapes.get(o.assetId) : null;
      if (!z || o.kind !== "image") return o;
      const { crop: _crop, ...rest } = o;
      return { ...rest, preview: "1", pixelW: z.w, pixelH: z.h, h: (o.w * z.h) / z.w };
    });
    editor.changed();
  };
  doc.subscribe((_source, changed) => {
    if (!changed || [...changed].some((id) => doc.get(id)?.kind === "image")) wantNoteSync();
  });
  settings.subscribe((key) => {
    if (key === "notes.cardProps") pageHeights.clear(); // (labels take a line of the page)
    if (key === "notes.cardShows" || key === "notes.cardProps") wantNoteSync();
  });
  wantNoteSync();
  // Make note files: texts on a card (what the Note tool made before notes were files) become notes in the library, their cards in the same place, as wide.
  makeNoteFiles = async () => {
    const texts = [...editor.selection].map((id) => doc.get(id)).filter((o): o is TextObject => o?.kind === "text" && !!o.card);
    if (!texts.length || editor.blockEdit() || !session.catalog) return;
    const next: ImageObject[] = [];
    for (const t of texts) {
      const title = t.md.replace(/&nbsp;|&#9;/g, " ").split("\n").find((l) => l.trim())?.replace(/^[#>*\-\s]+/, "").trim().slice(0, 60);
      const rec = await storeNote(new File([t.md.endsWith("\n") ? t.md : `${t.md}\n`], `${cleanFileName(title || "Note") || "Note"}.md`, { type: "text/markdown" }));
      if (!rec || doc.get(t.id) !== t) continue; // (changed meanwhile: left as it is)
      const { id, frame, anchor, unit, z, opacity, attachmentTargetId, rot, constraint, parent, groups, name, groupNames, blend, tags } = t;
      next.push({ ...{ id, frame, anchor, unit, z, opacity, attachmentTargetId, rot, constraint, parent, groups, name, groupNames, blend, tags }, kind: "image", assetId: rec.hash, w: t.w, h: (t.w * rec.pixelH) / rec.pixelW, pixelW: rec.pixelW, pixelH: rec.pixelH } as ImageObject);
    }
    if (!next.length) return;
    doc.commit(doc.transaction(next.length === 1 ? "Make note file" : `Make ${plural(next.length, "note file")}`, next));
    editor.message = next.length === 1 ? "The note is a note file in the library now: double-click its card to edit it." : `${plural(next.length, "note")} ${be(next.length)} note files in the library now.`;
    editor.changed();
  };
  redrawNoteCards = () => {
    for (const [h, n] of assetNames.map) if (noteKindOf(n)) assets.forget(h);
    picture.clear();
    invalidate();
    assetsView.redrawNotes();
  };
  // A property changed in the panel: the labels of the notes it touched, at once.
  session.onMetaChanged = async (items) => {
    if (!settings.get("notes.cardProps").trim()) return;
    const names = items.has("*") ? [] : await Promise.all([...items].map(async (h) => (await session.catalog?.entry(h).catch(() => undefined))?.name ?? ""));
    if (!items.has("*") && !names.some((n) => noteKindOf(n))) return;
    pageHeights.clear();
    redrawNoteCards();
    wantNoteSync();
  };
  // (the library changed: a picture renamed, hidden, filed or deleted shows so in Pins' galleries; usage counts alone change nothing there)
  session.subscribeAssets((_meta, usageOnly) => void (!usageOnly && pinsWindows?.refresh()));
  // (the button by Settings and Shift+R: a Pins window of the canvas open)
  document.querySelector('[data-testid="reference-open"]')?.addEventListener("click", () => void pressCommand("pins.open", {}));
  // (from any view: the Library, where the new note opens to write in)
  // (the button by Settings: what you and AI agents did)
  document.querySelector('[data-testid="activity-open"]')?.addEventListener("click", () => void pressCommand("activity.show"));
  window.addEventListener("keydown", (e) => {
    if (e.repeat || typing(e.target) || (e.target as HTMLElement | null)?.closest?.("dialog") || comboOfEvent(e) !== "Shift+R") return;
    e.preventDefault();
    pressCommand("pins.open", {}, "key");
  });
  installNoBrowserMenu(commands); // (no right click anywhere opens the browser's own menu: a view's, the text menu on a field, or none)
  notePanelReady({ session, assets, settings, importFiles: (files) => assetsView.importFiles(files), newNote: (file) => assetsView.fileNote(file, false), showInLibrary: (h) => (setView("assets"), void assetsView.reveal([h])), hidden: hiddenModeOn, details: (host, hash, v) => assetsView.detailsIn(host, hash, v) });
  // The Notes view (notes, tasks, boards, calendars, alarms): one part, turned off in one place (Settings > Notes > Notes view).
  installPlanner({ session, assets, settings, notices, root: document.getElementById("notes-view")!, enter: () => setView("notes"), inView: () => appView === "notes", importFiles: (files) => assetsView.importFiles(files), fileNote: (file) => assetsView.fileNote(file, false), showInLibrary: (h) => (setView("assets"), void assetsView.reveal([h])), showCanvas: () => setView("canvas"), library: assetsView });
  // Alt+Shift+Left and Alt+Shift+Right: previous and next view (ADR 0116), on the canvas. (Alt with an arrow alone pans, as ever.)
  window.addEventListener("keydown", (e) => {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    if (document.body.dataset["view"] !== "canvas" || focusedCanvasView() !== "main" || typing(e.target) || (e.target as HTMLElement | null)?.closest?.("dialog")) return;
    e.preventDefault(); // (not the browser's Back and Forward)
    pressCommand(e.key === "ArrowLeft" ? "view.back" : "view.forward", {}, "key");
  });
  // Bookmark keys (Settings > Shortcuts): previous and next, and the first nine by number.
  window.addEventListener("keydown", (e) => {
    if (e.repeat || document.body.dataset["view"] !== "canvas" || focusedCanvasView() !== "main" || typing(e.target) || (e.target as HTMLElement | null)?.closest?.("dialog")) return;
    const c = comboOfEvent(e);
    const n = c === "[" ? -1 : c === "]" ? 1 : /^Alt\+[1-9]$/.test(c ?? "") ? 0 : null;
    if (n === null) return;
    e.preventDefault();
    if (n !== 0) {
      if (!pressCommand(n < 0 ? "bookmark.prev" : "bookmark.next", {}, "key")) { editor.message = "No bookmarks yet."; editor.changed(); }
      return;
    }
    if (!pressCommand(`bookmark.${c!.slice(4)}`, {}, "key")) { editor.message = bookmarkList.items.length ? "That bookmark's place no longer exists." : "No bookmarks yet."; editor.changed(); }
  });
  // The Zen key (Settings > Shortcuts, Z at first) fades the floating bars and panels out and back, on the canvas.
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.key.toLowerCase() !== "z") return;
    if (document.body.dataset["view"] !== "canvas" || focusedCanvasView() !== "main" || typing(e.target) || (e.target as HTMLElement | null)?.closest?.("dialog")) return;
    e.preventDefault();
    pressCommand("view.zen", {}, "key");
  });
  // Ctrl+F searches what you are looking at (the canvas, or the library in the Assets view); Ctrl+Shift+F goes to the library's search
  // from anywhere. The browser's own find is not used for these.
  window.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "f") return;
    // (taken already by a note's editor: its own find keeps the focus. Only there: the app's keys are kept from the browser before this runs)
    if (e.defaultPrevented && !e.shiftKey && (e.target as Element | null)?.closest?.(".me")) return;
    if (document.querySelector("dialog[open]") || appView === "settings" || focusedCanvasView() !== "main") return; // (a Pins window in use keeps its keys)
    e.preventDefault();
    pressCommand(e.shiftKey || appView === "assets" ? "find.library" : "find.canvas", {}, "key");
  });
  // Tool buttons say which key picks them (the keys can be changed in Settings).
  const updateToolTitles = (): void => {
    for (const t of TOOL_ORDER) {
      const k = keymap.display(TOOL_COMMAND[t]);
      document.querySelector<HTMLElement>(`button[data-tool="${t}"]`)?.setAttribute("title", k ? `${TOOL_NAME[t]} (${k})` : TOOL_NAME[t]);
    }
    const k = keymap.display("tool.scale");
    document.querySelector("button[data-scale-tool]")?.setAttribute("title", `Scale${k ? ` (${k})` : ""}: resizing scales everything in the selection together, what is on a sheet too`);
  };
  updateToolTitles();
  // The buttons that name a key name the one in use now (Settings > Shortcuts): the words are fixed here, the keys are the keymap's.
  const updateKeyTitles = (): void => {
    const k = (id: string): string => keymap.display(id);
    const keyed = (text: string, id: string, more = ""): string => (k(id) ? `${text} (${k(id)}${more})` : text);
    const title = (action: string, text: string): void => document.querySelector<HTMLElement>(`[data-action="${action}"]`)?.setAttribute("title", text);
    title("undo", keyed("Undo", "edit.undo"));
    title("redo", keyed("Redo", "edit.redo"));
    title("search", `Search the canvas (${[k("find.canvas"), k("find.tag") && `${k("find.tag")} tag`, k("find.bookmark") && `${k("find.bookmark")} bookmark`].filter(Boolean).join("; ") || "no key"})`.replace(" (no key)", ""));
    title("zen", keyed("Zen mode: fade the bars and panels out; each shows while the pointer is over it", "view.zen"));
    title("zoom-out", keyed("Zoom out", "view.zoomOut"));
    title("zoom-in", keyed("Zoom in", "view.zoomIn"));
    title("cam-back", keyed("Previous view", "view.back"));
    title("cam-fwd", keyed("Next view", "view.forward"));
    title("fit-selection", keyed("Fit selection", "view.focus"));
    title("fit-all", keyed("Fit everything visible at this zoom in view", "view.focus", " again"));
    title("home", keyed("Return to origin", "view.home"));
  };
  updateKeyTitles();
  keymap.subscribe(() => {
    updateToolTitles();
    updateKeyTitles();
  });
  document.documentElement.dataset["version"] = __CANVAST_VERSION__; // before Settings is built: its Develop tab shows it
  // The library index in the library folder follows the workspace by itself (ADR 0159): a change pokes it, it writes a little later.
  // (not in the desktop build: its workspace folder has library.json, so this browser-format index would be a stale copy)
  if (!storage?.workspaceFolder) session.autoIndex = installAutoIndex({
    enabled: () => settings.get("storage.autoIndex"),
    readOnly: () => session.readOnly,
    build: (scope, progress) => session.exportArchive(scope, progress),
    say: (text) => { editor.message = text; editor.changed(); },
  });
  session.subscribeAssets(() => session.autoIndex?.poke()); // (commits, imports, catalog changes)
  settings.subscribe(() => session.autoIndex?.poke());
  externalFolder.subscribe(() => session.autoIndex?.poke()); // (a folder was chosen or came back)
  const settingsView = mountSettingsView(document.getElementById("settings-view")!, settings, keymap, () => setView("canvas"), {
    last: async () => {
      const r = await session.lastBackup();
      return r ? { at: r.at, kind: r.kind ?? "full", fileName: r.fileName, bytes: r.bytes } : null;
    },
    exportFull: async () => void (await runExport(session, { kind: "workspace" })),
    exportChanges: () => runExportChanges(session),
    exportAdvanced: async () => void (await runAdvancedExport(session)),
    // (the library's folders at the top, none hidden: what a folder setting files into, by name)
    folders: async () => {
      const l = await session.catalog?.list().catch(() => null);
      return l ? visibleFolders(l.folders).filter((f) => f.parentId === null).map((f) => f.name).sort((a, b) => a.localeCompare(b)) : [];
    },
    exportFiles: async () => void (await runExportFiles(session, { kind: "workspace" })),
    importFiles: (files) => runImport(session, files),
    readOnly: () => session.readOnly,
    saving: () => {
      const p = session.persistence;
      return {
        state: p.state,
        error: p.lastError ?? "",
        lastVerified: p.lastVerifiedAt ? `${new Date(p.lastVerifiedAt).toLocaleTimeString()}${p.lastCommit ? ` (revision ${p.revision}, ${p.lastCommit.puts} written, ${p.lastCommit.deletes} deleted)` : ""}` : "not yet",
        role: `${session.readOnly ? "read-only (another tab is editing)" : "editing (writer)"} · lease via ${session.lease.mechanism}`,
      };
    },
    onSaving: (fn) => void session.persistence.subscribe(fn),
    folder: (() => {
      let draw: (() => Promise<void>) | null = null;
      return (host: HTMLElement) => (draw ??= mountLibraryFolderCard(host, session))();
    })(),
    persist: async () => void (await navigator.storage?.persist?.().catch(() => false)),
    repairNoteLinks: () => session.repairNoteLinks(hiddenModeOn()),
    concealedFolders: async () => {
      const ids = JSON.parse(settings.get("library.concealed")) as string[];
      const cat = session.catalog;
      const folders = (cat ? await (cat.pages ? cat.pages.folders() : cat.list().then((l) => l.folders)).catch(() => null) : null) ?? [];
      return ids.flatMap((id) => (folders.some((f) => f.id === id) ? [folderPath(folders, id).join(" › ")] : [])).sort((a, b) => a.localeCompare(b));
    },
    ...(storage?.folderSync
      ? {
          librarySplit: {
            get: () => storage.folderSync!.partSplit(),
            set: async (split: 1 | 2 | 3) => {
              const files = 16 ** split;
              const sure = await confirmDialog({
                title: `Split the library into ${files.toLocaleString()} files?`,
                lines: ["Every file of .canvast/library/ is written again once (a sync tool uploads them all once), and the old ones are removed. Nothing in the library changes.", "Update the app on every device that opens this workspace first: versions before 0.52.4 read only 256 files."],
                confirmLabel: "Split it",
                danger: false,
              });
              if (sure) await storage.folderSync!.setPartSplit(split);
              return sure;
            },
          },
        }
      : {}),
    password: async (kind, action) => {
      /** New key: asked for, then the files sealed again in the background, with its progress; what to say on the card. */
      const newHiddenKey = async (): Promise<string> => {
        const hidden = storage?.hidden;
        if (!hidden?.newKey) return "";
        if (session.readOnly) return "Another tab is editing, so the key cannot change here.";
        const go = await confirmDialog({
          title: "A new key for the hidden items?",
          lines: [
            "Every hidden file is encrypted again with a new key, one at a time, each checked before the old one goes. It takes about as long as hiding them did, and runs in the background; you can keep working.",
            "Afterwards, copies of .canvast/hidden.json from before (backups, a sync tool's history) and the old password with them open nothing. Make a new backup once it is done.",
            "Your password stays the same. Stopped half-way (the app closed), it goes on the next time the hidden items are opened.",
          ],
          confirmLabel: "Continue",
          danger: false,
        });
        if (!go) return "Not changed.";
        const password = await promptDialog({ title: "New key: your Hidden password", lines: ["The new key is locked with it."], value: "", confirmLabel: "Make new key", secret: true });
        if (!password) return "Not changed.";
        const p = beginProgress(editor, "newkey", "Encrypting the hidden items with the new key");
        hidden.onSealAgain = (done, all) => {
          p.update(all ? done / all : null, `${done} of ${all}`);
          if (done === all) {
            hidden.onSealAgain = null;
            p.done("Every hidden item is encrypted with the new key.");
          }
        };
        try {
          if (!(await hidden.newKey(password))) {
            hidden.onSealAgain = null;
            p.fail("That is not the Hidden password, so nothing changed.");
            return "That is not the Hidden password, so nothing changed.";
          }
        } catch (e) {
          hidden.onSealAgain = null;
          p.fail(`No new key: ${(e as Error).message}`);
          return `No new key: ${(e as Error).message}`;
        }
        return "A new key is made: the hidden files are being encrypted with it (see the progress at the bottom).";
      };
      const what = kind === "workspace" ? "workspace" : "Hidden items";
      const state = async (note = "", only = false): Promise<{ has: boolean; text: string; open: boolean; rekey: boolean }> => {
        const has = await session.hasPassword(kind);
        return { has, open: kind === "hidden" && !!storage?.hidden?.isOpen(), rekey: kind === "hidden" && has && !!storage?.hidden?.newKey, text: only && note ? note : `${note ? `${note} ` : ""}${has ? "A password is set." : kind === "workspace" ? "No password is set: the app opens without asking." : "No password is set: anyone can open the Hidden items."}` };
      };
      if (action === "status") return state();
      if (action === "lock") return state((await lockHidden(session)) ? HIDDEN_LOCKED : "", true);
      if (action === "newkey") return state(await newHiddenKey(), true);
      if (session.readOnly) return state("Another tab is editing, so the password cannot change here.");
      const current = await askCurrentPassword(session, kind, "Enter the current password.");
      if (current === null) return state("Not changed.");
      if (kind === "hidden") forgetHiddenPassword();
      if (action === "remove") return (await session.setPassword(kind, null)) ? state("The password was removed.", true) : state();
      // (changing the Hidden password locks the same key again: older copies of hidden.json still open with the old one, as in other tools of this kind)
      const changing = kind === "hidden" && !!storage?.hidden && (await session.hasPassword("hidden"));
      const lines = ["It cannot be recovered. Keep it somewhere safe.", ...(changing ? ["Copies of .canvast/hidden.json from before (in backups, or a sync tool's history) still open your hidden items with the old password. Delete them, or use New key in Settings > Privacy afterwards: then they open nothing."] : [])];
      const first = await promptDialog({ title: `New password for the ${what}`, lines, value: "", confirmLabel: "Next", secret: true });
      if (!first) return state("Not changed.");
      const again = await promptDialog({ title: `New password for the ${what}`, lines: ["Type it again."], value: "", confirmLabel: "Set the password", secret: true });
      if (again !== first) return state("The two did not match, so nothing changed.");
      return (await session.setPassword(kind, first, current)) ? state("The password was set.", true) : state();
    },
    reset: async () => {
      if (session.storage?.workspaceFolder) {
        // The desktop build: the folder is the workspace; this only clears the working copy of this device and reads it again.
        const sure = await confirmDialog({ title: "Rebuild from the workspace folder?", lines: ["This device's working copy is cleared and the workspace is read again from its folder. Edits not in the folder yet are written to it first.", "Nothing in the folder is deleted, and your settings stay."], confirmLabel: "Rebuild", danger: false });
        if (!sure) return;
        const p = beginProgress(editor, "reset", "Rebuilding from the workspace folder");
        p.update(null, "the app reloads when it is done");
        await session.storage.resetAll().catch((e) => p.fail(`Could not rebuild: ${(e as Error).message}`));
        return;
      }
      const folderStore = session.storage?.libraryFolder ?? null;
      const tree = session.tree;
      const boards = tree?.boards.length ?? 0;
      const canvases = tree?.boards.reduce((n, b) => n + b.canvases.length, 0) ?? 0;
      const items = (await session.catalog?.list().catch(() => null))?.entries.length ?? 0;
      const est = await navigator.storage?.estimate?.().catch(() => undefined);
      const last = await session.lastBackup();
      const folder = externalFolder.ready && folderStore ? (await folderStore.counts()).inFolder : null;
      const sure = await confirmReset({
        summary: [
          `${plural(boards, "board")} with ${plural(canvases, "canvas", "canvases")}`,
          `${plural(items, "library item")}${est?.usage ? `, ${fmtBytes(est.usage)} of browser storage` : ""}`,
          "the saved styles, bookmarks, tags, folders and every setting of this device",
          folder !== null ? "the link to the library folder (its files stay on your disk)" : "",
        ].filter(Boolean),
        lastBackup: last ? `${new Date(last.at).toLocaleString()} (${last.fileName})` : "never",
        folderFiles: folder,
        exportFull: () => runExport(session, { kind: "workspace" }),
        exportFiles: () => runExportFiles(session, { kind: "workspace" }),
        saveLibrary: folder !== null ? () => runSaveLibraryFile(session) : null,
      });
      if (!sure) return;
      const p = beginProgress(editor, "reset", "Deleting all data");
      p.update(null, "the page reloads when it is done");
      await (session.storage?.resetAll(() => p.update(null, "waiting for the other canvast tabs to close")) ?? Promise.reject(new Error("storage is unavailable"))).catch((e) => p.fail(`Could not delete all data: ${(e as Error).message}`));
    },
  });
  // A setting changed in the Settings view reaches the tools and the drawing (the toolbars write to the store the other way).
  settings.subscribe((key) => {
    switch (key) {
      case "pen.color": editor.penColor = settings.get(key); break;
      case "pen.widthPx": editor.penWidthPx = settings.get(key); break;
      case "ui.properties":
        placeProps();
        break;
      case "pen.kind": editor.penKind = settings.get(key); break;
      case "pen.taper": editor.penTaper = settings.get(key) === "none" ? null : (settings.get(key) as Taper); break;
      case "pen.wobble": editor.penWobble = settings.get(key); break;
      case "pen.stabilizer.on":
      case "pen.stabilizer.strength": editor.stabilizer = { on: settings.get("pen.stabilizer.on"), strength: settings.get("pen.stabilizer.strength") }; break;
      case "pen.followZoom": editor.followZoom = settings.get(key); break;
      case "select.ignoreFilling": editor.ignoreFilling = settings.get(key); break;
      case "lasso.filter": editor.lassoFilter = settings.get(key); break;
      case "snap.enabled": editor.snap = settings.get(key); break;
      case "select.alignBox": editor.alignBox = settings.get(key); break;
      case "eraser.diameterPx": editor.eraserPx = settings.get(key); break;
      case "eraser.wholeGroups": editor.eraseWholeGroups = settings.get(key); break;
      case "eraser.parts": editor.eraseParts = settings.get(key); break;
      // (also what another page of canvast stored, or the database copy taken back after a reload: B24)
      case "ui.layersOpen": editor.layersOpen = settings.get(key); break;
      case "ui.bookmarksOpen": editor.bookmarksOpen = settings.get(key); break;
      case "ui.tagsOpen": editor.tagsOpen = settings.get(key); break;
      case "ui.stylesOpen": editor.stylesOpen = settings.get(key); break;
      case "shape.kind": editor.shapeKind = settings.get(key); break;
      case "shape.widthPx": editor.shapeWidthPx = settings.get(key); break;
      case "shape.join": editor.shapeJoin = settings.get(key) === "default" ? null : settings.get(key) as JoinChoice; break;
      case "shape.cap": editor.shapeCap = settings.get(key); break;
      case "shape.align": editor.shapeAlign = settings.get(key); break;
      case "shape.dash": editor.shapeDash = settings.get(key); break;
      case "shape.lockRadius": editor.lockRadius = settings.get(key); break;
      case "shape.sides": editor.shapeSides = settings.get(key); break;
      case "shape.tips": editor.shapeTips = settings.get(key); break;
      case "quality.auto": quality.pinned = !settings.get("quality.auto") || debug; if (settings.get("quality.auto")) quality.force(0); else applyHeldQuality(); break;
      case "quality.level": applyHeldQuality(); break;
      case "cache.decodedMb": assets?.setBudget(Number(settings.get("cache.decodedMb")) * 2 ** 20); break;
      case "ui.density":
      case "ui.groupNames":
      case "ui.motion":
      case "ui.animSpeed":
      case "nav.travel":
      case "nav.speed":
      case "nav.maxSeconds":
      case "nav.ease":
      case "nav.fade":
      case "nav.baseSeconds":
      case "nav.respectMotion":
        applyAppearance();
        return;
      case "ui.zen":
        applyZen();
        return;
      case "ui.hints":
        hintLine.current?.refresh();
        return;
      case "grid.size":
      case "grid.major":
      case "grid.opacity":
        applyGridLook();
        invalidate();
        return;
      case "snap.reachPx":
        setSnapPx(settings.get(key));
        return;
      case "library.hiddenCopySeconds":
        setHiddenCopySeconds(settings.get(key));
        return;
      case "ui.pattern":
      case "ui.names":
        invalidate();
        return;
      case "ui.corners": // (the round handles drawn on the canvas turn square too)
      case "ui.hue":
      case "ui.hueAdaptive":
      case "ui.background":
      case "ui.vivid":
        // The canvas colours follow the dials too: read them again and redraw.
        applyAppearance();
        theme = readTheme(document.documentElement);
        setCanvasInk(theme.ink);
        picture.clear();
        invalidate();
        return;
      case "ui.theme":
        applyThemeAttribute();
        theme = readTheme(document.documentElement);
        setCanvasInk(theme.ink);
        picture.clear();
        invalidate();
        return;
      default:
        if (key.startsWith("key.")) updateToolTitles();
        return;
    }
    editor.changed();
  });
  // The save indicator opens Settings > Storage, the one place for space, the library folder, saving and backups.
  document.querySelector<HTMLElement>('[data-testid="save-status"]')!.addEventListener("click", () => void pressCommand("settings.tab:storage"));

  // The command palette (ADR 0117, 0129): / finds any command by words, and `@kind` narrows it to a kind. The commands come
  // from the registry (src/commands): each part of the app adds its own, so a new feature or a macro has one place to put them.
  const registry = commands;
  /** Settings of the two checks of the library's files (desktop): the full one reads every file, the quick one looks at sizes. */
  const checkLibraryFiles = (quick: boolean): void => {
    // (only reads: a notice with its bar, the app used meanwhile)
    const p = beginProgress(editor, "library-check", quick ? "Checking file sizes" : "Checking the library files");
    void storage!.folderSync!.checkFiles((done, total) => p.update(done / total, `${done} of ${plural(total, "file")}`), quick).then(
      (r) => {
        const list = (names: string[]) => names.slice(0, 5).map((n) => `“${n}”`).join(", ") + (names.length > 5 ? ` and ${names.length - 5} more` : "");
        const found = [r.damaged.length ? `${r.damaged.length} changed or damaged (${list(r.damaged)})` : "", r.missing.length ? `${r.missing.length} missing (${list(r.missing)})` : ""].filter(Boolean).join("; ");
        const what = quick ? "Quick check of" : "Checked";
        p.done(found ? `${what} ${r.checked} library files: ${found}. Put good copies back from a backup.` : quick ? `All ${r.checked} library files are there with the sizes the library knows.` : `All ${r.checked} library files are as the library knows them.`);
      },
      (e: unknown) => p.fail(`The check stopped: ${(e as Error).message}`),
    );
  };
  // The canvas's own commands (src/app/canvas-commands.ts): what each does is reached through these actions, so the commands draw nothing.
  const keysOf = (id: string): string => keymap.bindings(id).map(displayCombo).join(", ");
  setHintKeys(keysOf);
  // The canvas's actions for a view of a canvas (its document, editor, camera and focus key): the main view's, and a pinned one's (Pins)
  /** An item's box in px of the view, off the screen too; a text's by its lines, without the room its ink may take past them. */
  const itemBox = (c: Drawing, o: CanvasObject, seen: ReadonlyMap<ObjectId, ScreenBox>): ScreenBox | null => (o.kind === "text" ? null : seen.get(o.id)) ?? boxIn(c, o) ?? seen.get(o.id) ?? null;
  /** The box on the view of these items together (`item.move`, `item.size`), or why there is none. */
  const boxOnViewOf = (doc: DocumentStore, editor: EditorState, view: ViewState, index: FrameIndex, ids: readonly string[]): ScreenBox | string => {
    const gone = ids.filter((id) => !doc.get(id));
    if (gone.length) return `No item ${gone.slice(0, 3).map((g) => `"${g}"`).join(", ")} on this canvas.`;
    const seen = new Map(visibleObjects(doc, index, editor, view.frameCamera, view.viewport).map((po) => [po.obj.id, po.box]));
    const boxes = new Map(ids.map((id) => [id, itemBox({ doc, editor, view, index }, doc.get(id)!, seen)]));
    const off = ids.filter((id) => !boxes.get(id));
    if (off.length) return `Too far from the view to place by px: ${off.slice(0, 3).map((g) => `"${g}"`).join(", ")}. Move the view to them first.`;
    const bs = ids.map((id) => boxes.get(id)!);
    return { minX: Math.min(...bs.map((b) => b.minX)), minY: Math.min(...bs.map((b) => b.minY)), maxX: Math.max(...bs.map((b) => b.maxX)), maxY: Math.max(...bs.map((b) => b.maxY)) };
  };
  const canvasActionsFor = (doc: DocumentStore, editor: EditorState, view: ViewState, index: FrameIndex, focusCycle: ReturnType<typeof createFocusCycle>): CanvasActions => ({
    onCanvas: () => editor !== mainEditor || appView === "canvas" || !!staged(), // (a Pins window is on its canvas over any view; so is an AI agent)
    selectionSize: () => editor.selection.size,
    selectedIds: () => [...editor.selection],
    readOnly: () => session.readOnly,
    select: (ids) => editor.select([...ids]),
    selectItems: (ids, add) => editor.select(add ? [...new Set([...editor.selection, ...ids])] : [...ids]),
    clearFlagOn: (ids, flag) => setFlagOn(doc, editor, [...ids], flag, false),
    revealInLibrary: (hashes) => { setView("assets"); void assetsView.reveal([...hashes]); },
    itemIds: () => new Set([...doc.all()].map((o) => o.id)),
    items: (which, only = {}) => {
      const vis = visibleObjects(doc, index, editor, view.frameCamera, view.viewport);
      const boxes = new Map(vis.map((po) => [po.obj.id, po.box]));
      const every = which === "view" ? vis.map((po) => po.obj) : which === "selection" ? [...editor.selection].map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o) : doc.ordered();
      const r = (n: number): number => Math.round(n * 10) / 10;
      const kindOf = (o: CanvasObject): string => (o.kind === "path" ? (o.container ? "sheet" : (o.shape ?? "path")) : o.kind), nameOf = (o: CanvasObject): string => labelOf(o, assetNames.map).text;
      const onCanvas = only["sheet"] === CANVAS, within = onCanvas ? new Set(doc.ordered().filter((o) => o.parent === undefined).map((o) => o.id)) : typeof only["sheet"] === "string" ? new Set(descendantsOf(doc.all(), new Set([only["sheet"]]))) : null, kind = String(only["kind"] ?? "").trim().toLowerCase(), words = String(only["filter"] ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const src = within || kind || words.length ? every.filter((o) => (!within || within.has(o.id)) && (!kind || kindOf(o) === kind || o.kind === kind) && (!words.length || words.every((w) => nameOf(o).toLowerCase().includes(w)))) : every;
      const from = Math.round(Number(only["offset"] ?? 0));
      const rows = src.slice(from, from + Math.min(ITEMS_MAX, Math.round(Number(only["limit"] ?? ITEMS_MAX)))).map((o): ItemRow => {
        const b = itemBox({ doc, editor, view, index }, o, boxes);
        const path = o.kind === "path" ? (o as PathObject) : null;
        return {
          id: o.id, kind: kindOf(o), name: nameOf(o),
          box: b ? { x: r(b.minX), y: r(b.minY), w: r(b.maxX - b.minX), h: r(b.maxY - b.minY) } : null, ...(onCanvas ? { boxOnCanvas: view.through(sheetView({ doc, editor, view, index }, CANVAS)!.camera, () => boxRow(boxIn({ doc, editor, view, index }, o))) } : {}), selected: editor.selection.has(o.id),
          ...(o.hidden ? { hidden: true } : {}), ...(o.locked ? { locked: true } : {}), ...(isContainer(o.parent !== undefined ? doc.get(o.parent) : undefined) ? { sheet: o.parent! } : {}),
          ...(path ? { fill: fillTold(doc, path.fill), stroke: fillTold(doc, path.stroke) } : {}), ...stylesTold(o, session.styles),
          // (one unit of a pattern's settings on the view: its unit level against the camera's)
          ...(o.gen ? { pattern: { generator: o.gen.id, settings: o.gen.v, unitPx: r(2 ** (view.camera.zi + o.unit + view.camera.zf)) } } : {}),
        };
      });
      return { rows, total: src.length };
    },
    viewSize: () => ({ width: view.viewport.width, height: view.viewport.height }),
    moveItems: (ids, to) => {
      const box = boxOnViewOf(doc, editor, view, index, ids);
      if (typeof box === "string") return box;
      const dx = to.x !== undefined ? to.x - box.minX : (to.dx ?? 0);
      const dy = to.y !== undefined ? to.y - box.minY : (to.dy ?? 0);
      return toolsOf(editor).mover?.move(ids, dx, dy) ? null : "They could not be moved now (a tool is in use, or the canvas cannot be changed).";
    },
    sizeItems: (ids, w, h) => {
      const box = boxOnViewOf(doc, editor, view, index, ids);
      if (typeof box === "string") return box;
      const bw = box.maxX - box.minX, bh = box.maxY - box.minY;
      if (!(bw > 0 && bh > 0)) return "They have no size on the view to change.";
      const kx = w !== undefined ? w / bw : h! / bh;
      const ky = h !== undefined ? h / bh : kx;
      return toolsOf(editor).mover?.scale(ids, { x: box.minX, y: box.minY }, kx, ky) ? null : "They could not be sized now (a tool is in use, or the canvas cannot be changed).";
    },
    scaleSelected: (k) => {
      const ids = rootsOf([...editor.selection].map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o)).map((o) => o.id);
      const box = boxOnViewOf(doc, editor, view, index, ids);
      if (typeof box === "string") return box;
      return toolsOf(editor).mover?.scaleAll(ids, { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }, k) ? null : "They could not be scaled now (a tool is in use, or the canvas cannot be changed).";
    },
    pattern: (v) => patternFrom(v, doc),
    styledPaints,
    scale: () => 2 ** (view.camera.zi + view.camera.zf),
    onSheet: (id, fn) => {
      const v = sheetView({ doc, editor, view, index }, id);
      return v ? view.through(v.camera, () => fn({ width: v.width, height: v.height })) : null;
    },
    placedSo: (make, so) => {
      const mark = doc.lastTransaction, r = make();
      if (!r.ok || !r.made?.length) return r;
      const c = { doc, editor, view, index }, near = so.above ? { id: so.above, over: true } : so.below ? { id: so.below, over: false } : so.clipTo ? { id: "", over: true } : null;
      const why = near && putBeside(c, r.made, { ...near, ...(so.clipTo ? { clipTo: so.clipTo } : {}) });
      const turned = why || !so.rotation || toolsOf(editor).mover?.rotate(r.made, so.rotation, true) ? null : "It could not be turned now.";
      if (why || turned) return doc.dropSince(mark), editor.select([]), { ok: false, error: (why || turned)! };
      doc.joinSince(mark, "Make an item");
      editor.selectMade(r.made);
      return r;
    },
    freePlace: (near, side, gap, w, h) => {
      const c = { doc, editor, view, index }, v = sheetView(c, CANVAS)!, all = doc.ordered().filter((o) => !o.hidden), of = all.filter((o) => o.id === near || o.groups?.includes(near));
      if (!of.length) return null;
      return view.through(v.camera, () => {
        // (beside the sheet that holds it, when it is on one: what is on sheets takes no room of its own)
        const top = (o: CanvasObject): CanvasObject => { let t = o; for (let n = 0; n < 32 && t.parent !== undefined; n++) t = doc.get(t.parent) ?? t; return t; };
        const by = new Set(of.map(top)), box = (o: CanvasObject): ScreenBox | null => boxIn(c, o), own = [...by].map(box).filter((b): b is ScreenBox => !!b), there = all.filter((o) => o.parent === undefined).map(box).filter((b): b is ScreenBox => !!b);
        if (!own.length) return null;
        return freeBeside({ minX: Math.min(...own.map((b) => b.minX)), minY: Math.min(...own.map((b) => b.minY)), maxX: Math.max(...own.map((b) => b.maxX)), maxY: Math.max(...own.map((b) => b.maxY)) }, there, side, gap, w, h);
      });
    },
    sheetSize: (id) => {
      const v = sheetView({ doc, editor, view, index }, id);
      return v && { w: Math.round(v.width * 100) / 100, h: Math.round(v.height * 100) / 100 };
    },
    fontId: async (name) => {
      const fonts = await drawFonts();
      const f = fontNamed(fonts, name);
      return f ? { id: f.id } : { error: noFont(name, fonts) };
    },
    make: (kind, b, text, paint, outline, own = {}) => {
      const mine = { ...(own.styles ? { styles: own.styles } : {}), ...(own.name ? { name: own.name } : {}), ...(own.opacity !== undefined ? { opacity: own.opacity } : {}) };
      if (kind === "text") {
        // (its colour, font and size are the Text tool's for this one only)
        const was = editor.textLook;
        const { card: _card, heightPx: _h, ...plain } = was;
        editor.textLook = { ...plain, ...(typeof paint.fill === "string" ? { color: paint.fill, gradient: null } : paint.fill ? { gradient: paint.fill } : {}), ...(own.assetId !== undefined ? { assetId: own.assetId } : {}), ...(own.sizePx !== undefined ? { sizePx: own.sizePx } : {}) };
        try {
          return addText({ doc, editor, view }, text, screenToWorld(view.camera, view.viewport, { x: b.x, y: b.y }), { widthPx: Math.max(40, Math.abs(b.w)), own: { ...mine, ...(own.autoWidth ? { autoWidth: true as const } : {}), ...(own.sheet !== undefined && own.sheet !== CANVAS ? { parent: own.sheet } : {}) } });
        } finally {
          editor.textLook = was;
        }
      }
      // (the paint asked for is the tool's for this one shape only: the person's own choice comes back after)
      const was = { fill: editor.shapeFill, stroke: editor.shapeStroke, widthPx: editor.shapeWidthPx, dash: editor.shapeDash };
      if (paint.fill !== undefined) editor.shapeFill = paint.fill;
      if (paint.stroke !== undefined) editor.shapeStroke = paint.stroke;
      if (outline?.widthPx !== undefined) editor.shapeWidthPx = outline.widthPx;
      if (outline?.dash !== undefined) editor.shapeDash = outline.dash;
      try {
        return toolsOf(editor).make?.(kind === "sheet" ? "sheet" : "shape", kind === "sheet" ? "rect" : kind, { x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { ...(own.sheet !== undefined ? { sheet: own.sheet } : {}), look: { ...mine, ...(kind === "sheet" && paint.fill !== undefined ? { fill: paint.fill } : {}), ...(kind === "sheet" && paint.stroke !== undefined ? { stroke: paint.stroke } : {}) } }) ?? false;
      } finally {
        editor.shapeFill = was.fill;
        editor.shapeStroke = was.stroke;
        editor.shapeWidthPx = was.widthPx;
        editor.shapeDash = was.dash;
      }
    },
    keys: keysOf,
    tools: [...TOOL_ORDER.map((t) => ({ id: TOOL_COMMAND[t], title: TOOL_NAME[t], use: () => editor.setTool(t) })), { id: "tool.scale", title: "Scale", use: () => { editor.setTool("select"); editor.scaling = true; editor.changed(); } }],
    canUndo: () => doc.canUndo || !!editor.perspective?.past.length,
    canRedo: () => doc.canRedo,
    undo: () => undo(doc, editor),
    redo: () => redo(doc, editor),
    // (as the keys do: the copy event below puts it on the system clipboard too; that event's own run is given it)
    copy: (e?: ClipboardEvent) => { if (e) return void (copyOrCut("copy", e) && e.preventDefault()); if (!document.execCommand("copy")) copyOrCut("copy"); },
    copyFile: desktopBridge() ? () => selectedFiles().then((ents) => (forgetCopiedPicture(), copyItemsAsFiles(copyOnCanvas, ents))) : null,
    canCopyFile: () => selectedHashes().length > 0,
    cut: (e?: ClipboardEvent) => { if (e) return void (copyOrCut("cut", e) && e.preventDefault()); if (!document.execCommand("cut")) copyOrCut("cut"); }, // (as Copy)
    paste: async () => void (await pasteObjects(doc, editor, view, null)),
    duplicate: () => duplicateSelection(doc, editor, view),
    linkedCopy: () => linkedCopy(doc, editor, (ids) => textureHooks()?.avg({ kind: "objects", ids }) ?? "#808080"),
    seamlessTile: (cells, at) => seamlessTile(doc, editor, cells, at && { ...screenToWorld(view.camera, view.viewport, at), frame: view.frame, ...(at.sheet !== undefined ? { sheet: at.sheet } : {}) }),
    canRename: () => selectedPictures().length > 0,
    rename: () => renamePictures(),
    canDeleteEverywhere: () => selectedHashes().length > 0,
    deleteEverywhere: () => deleteSelectedEverywhere(),
    deleteSelection: () => deleteSelection(doc, editor),
    anyHidden: () => [...doc.all()].some((o) => o.hidden),
    showHidden: () => clearFlag(doc, editor, "hidden"),
    anyLocked: () => [...doc.all()].some((o) => o.locked),
    unlockAll: () => clearFlag(doc, editor, "locked"),
    selectAll: () => selectEverything(doc, editor),
    isolated: () => !!editor.isolated,
    isolate: () => {
      if (editor.isolated) editor.isolated = null;
      else {
        // (a sheet with what is on it, however deep)
        editor.isolated = new Set([...editor.selection, ...descendantsOf(doc.all(), editor.selection)]);
      }
      editor.changed();
      editor.redraw(); // (the veil is on the picture, not among the overlays)
    },
    selectCopies: () => {
      const n = selectCopies(doc, editor);
      notices.push({ kind: n ? "info" : "success", text: n ? `${plural(n, "hidden copy", "hidden copies")} selected: Delete removes ${n === 1 ? "it" : "them"}` : "No hidden copies on this canvas" });
    },
    canRecolour: () => newInk(DEFAULT_INK) !== DEFAULT_INK,
    recolour: async () => void (await recolourOldInk(doc, editor)),
    group: () => groupSelection(doc, editor),
    ungroup: () => ungroupSelection(doc, editor),
    sheet: () => sheetSelection(doc, editor),
    autoLayout: () => autoLayoutShortcut(doc, editor),
    canReleaseSheet: () => [...editor.selection].some((id) => isContainer(doc.get(id))),
    releaseSheet: () => { editor.message = ""; releaseSheets(doc, editor); return editor.message || null; },
    canFlip: () => !!selectedFlip(doc, editor),
    flip: (axis) => flipSelection(doc, editor, axis),
    arrange: (to) => arrangeSelection(doc, editor, to),
    canDetach: () => canDetach(doc, editor),
    detach: () => detachSelection(doc, editor),
    canNetwork: () => canMakeNetwork(doc, editor),
    network: () => makeNetwork(doc, editor),
    canReleaseNetwork: () => canReleaseNetwork(doc, editor),
    releaseNetwork: () => releaseNetwork(doc, editor),
    canDivide: () => canDivide(doc, editor) && !editor.builder,
    divide: () => divide(doc, editor),
    shapeBuilder: () => startShapeBuilder(doc, editor),
    canFillGaps: () => canFillGaps(doc, editor) && !editor.builder && !editor.gapFill,
    fillGaps: () => fillAllGaps(doc, editor, view, settings.get("shape.gapClosePx")),
    fillGap: () => startGapFill(doc, editor, view, settings.get("shape.gapClosePx")),
    canMask: () => canMakeMask(doc, editor),
    clippingMask: () => makeClippingMask(doc, editor),
    mask: (kind) => makeMask(doc, editor, kind),
    maskEditing: () => editor.maskEdit !== null,
    perspective: (near) => { editor.reshapeMode = "perspective"; editor.perspectiveNear = near ?? null; editor.setTool("reshape"); },
    inPerspective: () => editor.perspective !== null,
    perspectiveEnd: (apply) => {
      if (!apply && editor.perspective) (editor.perspective = null), (editor.preview = { kind: "none" });
      editor.setTool("select"); // (leaving the tool applies what is in hand)
    },
    startPaintedMask: (showAll) => startBrushMask(doc, editor, showAll),
    paintMask: (mode) => paintMask(editor, mode),
    canReleaseMask: () => canReleaseMask(doc, editor),
    selectMask: () => selectTheMask(doc, editor),
    invertMask: () => changeMask(doc, editor, { invert: !(selectedMask(doc, editor)?.invert ?? false) }),
    releaseMask: () => changeMask(doc, editor, { release: true }),
    canOutline: () => canOutlineStroke(doc, editor),
    outline: () => outlineStroke(doc, editor),
    widthProfile: (profile) => setWidthProfile(doc, editor, profile),
    canSvg: () => canExportSvg(doc, editor),
    copySvg: async () => {
      const t = svgOfSelection(doc, editor);
      if (!t) return;
      await copyText(t);
      const warn = svgWarningOfSelection(doc, editor);
      editor.message = `Copied the shapes as SVG text.${warn ? ` ${warn}` : ""}`;
      editor.changed();
    },
    canExport: () => exportTarget(doc, editor) !== null,
    openExport: () => openExport(),
    exportNow: (change, ids) => {
      setExportChoices(change);
      // (what to export is read at once: the person's selection is put back before the picture is made)
      const was = [...editor.selection];
      if (ids) editor.select(ids);
      try { openExport(true); } finally { if (ids) editor.select(was); }
    },
    svgToLibrary: () => saveSvgToLibrary(),
    zoom: (levels) => zoomByStep(view, levels),
    pan: (dir, far) => panStep(view, dir, far),
    step: (dir) =>
      void stepToNeighbour(doc, view, editor, dir, settings.get("nav.mode"), settings.get("nav.arrive") === "focus", (o, unit) => {
        const gid = unit.length > 1 ? o.groups?.[editor.entered.length] : undefined;
        return gid ? (o.groupNames?.[gid] ?? "Group") : labelOf(o, assetNames.map).text;
      }),
    focus: () => focusCycle.tap(),
    flatten: () => flattenSelection(doc, editor),
    search: (prefix) => canvasSearch.open(prefix),
    searchLibrary: () => { setView("assets"); assetsView.focusSearch(); },
    palette: () => palette.open(),
    bookmarkStep: (by) => bookmarkList.step(by),
    bookmarkGo: (i) => bookmarkList.goTo(i),
    home: () => goHome(view),
    fit: (what) => focusCycle.fit(what),
    canBack: () => history.canBack(),
    back: () => history.back(),
    canForward: () => history.canForward(),
    forward: () => history.forward(),
    randomView: () => goRandomView(),
    toggleZen: () => setSetting("ui.zen", !settings.get("ui.zen")),
    screenshot: () => takeScreenshot(),
    bookmarkCount: () => bookmarkList.items.length,
    tour: () => bookmarkTour.start(),
    bookmarkSelection: () => bookmarkPicked(),
    togglePanel: (p) => {
      const key = `${p}Open` as "adjustOpen" | "layersOpen" | "bookmarksOpen" | "patternOpen" | "stylesOpen" | "tagsOpen";
      editor[key] = !editor[key];
      editor.changed();
    },
    goTo: (v) => setView(v),
    showShortcuts: () => { setView("settings"); settingsView.show("shortcuts"); },
    canvasOpen: () => !!session.current,
    newCanvas: async () => { const b = session.current?.boardId; if (b) await session.newCanvas(b); },
    newBoard: async () => void (await session.newBoard()),
    backup: async () => void (await runExport(session, { kind: "workspace" })),
    switchWorkspace: canSwitchWorkspace() ? () => void openWorkspaceSwitcher(document.querySelector<HTMLElement>('[data-testid="workspace-chevron"]') ?? document.body) : null,
    checkLibraryFiles: storage?.folderSync ? (quick) => checkLibraryFiles(quick) : null,
    hidden: storage?.hidden ? { isOpen: () => !!storage.hidden?.isOpen(), lock: () => lockHidden(session).then(() => { editor.message = HIDDEN_LOCKED; editor.changed(); }) } : null,
  });
  setViewActions("main", canvasActionsFor(doc, editor, view, index, focusCycle));
  const otherCanvases = createOtherCanvases(session, doc, (d) => {
    const next = followMerged(d, session.styles);
    if (next.length && !session.readOnly) internal("items follow their saved style", () => d.refit("Update from the saved style", next));
  });
  registry.setProvider("app", () => canvasCommands(staged()?.actions ?? routedActions()));
  // Drawing by numbers (strokes, paths, SVG, nodes, pictures of the canvas): what an AI agent or a macro draws with (src/app/draw-commands.ts)
  const drawHostFor = (doc: DocumentStore, editor: EditorState, view: ViewState, index: FrameIndex, within?: <T>(fn: () => T) => T): DrawHost => ({
    onCanvas: () => doc !== mainDoc || appView === "canvas" || !!staged(),
    readOnly: () => session.readOnly,
    canvas: () => ({ doc, editor, view, index }),
    rotate: (ids, degrees, to) => toolsOf(editor).mover?.rotate(ids, degrees, to) ?? false,
    setNodes: (id, sub) => toolsOf(editor).mover?.nodes(id, sub) ?? false,
    fonts: drawFonts,
    pattern: (v) => patternFrom(v, doc),
    styledPaints,
    stylesOf: (o) => stylesTold(o, session.styles),
    picture: (t, w, h, bg) => renderExport({ doc, index, assets: filesAssets, theme, ...(within ? { within } : {}) }, t, w, h, bg === "canvas" ? (theme.background as Background) : bg),
    keepFile: async (file) => {
      if (!session.catalog || session.readOnly) return { error: "Nothing can be kept in the library now." };
      const { record } = await assets.importFileDetailed(file, false);
      await fileInLibraryAs(record.hash, "export");
      return { hash: record.hash };
    },
    palette: (id) => { const p = session.styles.items.find((x) => x.id === id && x.kind === "palette"); return p ? (p.data as { colours: Array<{ c: string }> }).colours.map((x) => x.c) : null; },
    brushes: {
      of: (id) => session.styles.of("brush").find((x) => x.id === id) ?? null,
      save: async (name, b) => (session.readOnly ? null : saveStyle("brush", name, b)),
    },
    placePicture: async (file, at, sheet, own) => {
      if (editor.blockEdit()) return { error: "The canvas cannot be changed now." };
      const at0 = session.current?.canvasId;
      const kept = typeof file === "string" ? (assets.isHidden(file) ? undefined : await assets.record(file)) : (await assets.importFileDetailed(file)).record;
      if (!kept) return { error: `No picture "${String(file)}" in the library (library.search gives each file's hash).` };
      if (!kept.type.startsWith("image/") || kept.card) return { error: `“${kept.name}” is not a picture this command places: library.place does.` };
      const record = { ...kept, hash: contentOf(kept.hash) };
      if (doc === mainDoc && session.current?.canvasId !== at0) return { error: "The person opened another canvas meanwhile. The picture is in the library: run it again with your canvas." };
      const k = Math.min(at.w !== undefined ? at.w / record.pixelW : Infinity, at.h !== undefined ? at.h / record.pixelH : Infinity);
      const s = Number.isFinite(k) ? k : 1;
      const c = { doc, editor, view, index }, inside = sheet !== undefined ? sheetView(c, sheet) : null;
      const place = (): ImageObject => imageAt(record, doc, view, at.x, at.y, record.pixelW * s, record.pixelH * s, doc.topZ() + 1);
      const o: ImageObject = { ...(inside ? view.through(inside.camera, place) : place()), ...(sheet !== undefined && sheet !== CANVAS ? { parent: sheet } : {}), ...own };
      doc.commit(doc.transaction("Insert a picture", [o]));
      editor.selectMade([o.id]);
      return { id: o.id };
    },
  });
  const drawHost = drawHostFor(doc, editor, view, index);
  registry.setProvider("draw", () => drawCommands(staged()?.draw ?? drawHost));
  // AI agents work on any canvas, open or not (src/app/agent-canvases.ts): a view of one with no surface has its tools on an element of its own
  // (what the person's hand is doing: pressing, or typing a moment ago)
  let pressing = false, typedAt = -1e9;
  // view-state: (only told to the agents, who wait)
  for (const [type, on] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false]] as const) window.addEventListener(type, () => void (pressing = on), { capture: true, passive: true });
  // view-state: (only told to the agents, who wait)
  window.addEventListener("keydown", () => void (typedAt = performance.now()), { capture: true, passive: true });
  const agentSessions = createAgentSessions({ busy: () => pressing || performance.now() - typedAt < 250, store: localStorage });
  agentsOn = (canvas) => agentSessions.list().filter((s) => s.canvas === canvas && s.state !== "stopped");
  const agentCanvases = (ask: AskPerson) => createAgentCanvases({
    sessions: agentSessions, ask, allowed: () => settings.get("agents.canvases"),
    held: () => new Set([...("ids" in editor.preview ? editor.preview.ids : []), ...(textEditor.isOpen && textEditor.editing ? [textEditor.editing] : [])]),
    session, others: otherCanvases, appView: () => appView,
    main: { editor, view: { id: "main", doc, editor, view, index, actions: canvasActionsFor(doc, editor, view, index, focusCycle), bar: barActionsFor(doc, editor, view), draw: drawHost, texture: textureHost } },
    make: (id, by, doc, view, editor) => {
      // (on the canvas that is open, its index is there already)
      const shared = doc === mainDoc, index = shared ? mainIndex : new FrameIndex(() => doc.space), offIndex = shared ? () => undefined : syncIndex(doc, index), focus = createFocusCycle(doc, view, editor, () => true);
      const tools = toolsOf(editor);
      const offTools = attachTools(document.createElement("div"), view, doc, index, editor, { ...toolHooksFor(doc, editor, view, focus, () => [], index), active: () => false, setMaker: (fn) => void (tools.make = fn), setMover: (m) => void (tools.mover = m) });
      const it: CanvasView = {
        id, by, doc, editor, view, index, actions: canvasActionsFor(doc, editor, view, index, focus), bar: barActionsFor(doc, editor, view),
        draw: drawHostFor(doc, editor, view, index, (fn) => onStage(it, fn)), texture: createTextureHost({ doc, index, assets: filesAssets, theme: () => theme, editor }),
      };
      return { view: it, close: () => (offTools(), offIndex()) };
    },
  });
  for (const [old, now] of Object.entries(OLD_CANVAS_IDS)) registry.alias(old, now);
  registry.onFail((_c, error) => { editor.message = error; editor.changed(); });
  // The link to AI agents as the person sees it (src/app/agent-presence.ts)
  const { agentCall, showAgentChip, agentState } = mountAgentPresence({ registry, sessions: agentSessions, canvases: agentCanvases, openCanvas: () => session.current?.canvasId ?? null, settings, doc, editor, view, appView: () => appView, setView, agentPointerAt: () => engine.agentPointerAt() });
  // Activity: what you and AI agents did, in a window over everything (ui/activity-panel.ts)
  const activity = mountActivity({
    dock,
    agentsOn: () => settings.get("agents.on"),
    agentState,
    canGo: (ids) => ids.some((id) => doc.get(id)),
    goTo: (ids) => {
      const there = ids.filter((id) => doc.get(id));
      if (!there.length) return false;
      setView("canvas");
      void pressCommand("select.items", { ids: there });
      void pressCommand("view.fitSelection");
      return true;
    },
    keepFor: () => ({ session: null, hour: 3_600_000, day: 86_400_000, week: 604_800_000 })[settings.get("activity.keep")],
  });
  settings.subscribe((key) => void (key === "agents.on" && activity.refresh()));
  // The context menu (right click, or the menu key): the commands that fit what is under the pointer and what is picked, from the same registry.
  registry.setProvider("panels", () => dock.commands().map((c): Command => ({ ...c, why: () => (appView === "canvas" ? (c.why?.() ?? null) : REASON.notOnCanvas) })));
  registry.setProvider("settings", () => [
    ...SETTINGS_TABS.map((t): Command => ({ id: `settings.tab:${t.id}`, group: "Settings", kind: "settings", title: t.label, hint: "Open this page of Settings", risk: "read", words: "preferences options", exec: () => { setView("settings"); settingsView.show(t.id); } })),
    ...settingCommands(SETTINGS_TABS, settings, (tab) => { setView("settings"); settingsView.show(tab); }, refusedToAgents, askSetting),
  ]);
  registry.setProvider("bars", () => (appView === "canvas" ? barCommands() : []));
  registry.setProvider("artcraft", () => [
    ...(PHOTOCRAFT_FEATURES.entry.newDocument && photoCraft.available ? [{ id: "artcraft.photocraft.open", group: "ArtCraft", kind: "artcraft", title: "Open PhotoCraft", hint: "A new document in the photo editor", risk: "edit" as const, words: "photo editor new document image edit layers", exec: () => photoCraft.openBlank() }] : []),
    ...(!photoCraft.available ? [] : [{ id: "artcraft.photocraft.close", group: "ArtCraft", kind: "artcraft", title: "Close PhotoCraft", hint: "It asks first when something is not saved", risk: "edit" as const, words: "photo editor quit", why: () => null, exec: () => photoCraft.close() }]),
  ]);
  // Boards and canvases of the navigator, and the fixed shortcuts of Settings > Shortcuts (choosing one opens that list).
  registry.setProvider("navigator", () => {
    const tree = session.tree;
    if (!tree) return [];
    const out: Command[] = [];
    for (const { board, canvases } of tree.boards) {
      for (const c of canvases) registry.alias(`canvas:${c.id}`, `canvas.open:${c.id}`); // (the id old macros have)
      for (const c of canvases) out.push({ id: `canvas.open:${c.id}`, group: "Canvas", kind: "canvas", title: `${board.name} / ${c.name}`, hint: "Open this canvas", risk: "edit", record: false, words: "open go switch board", why: () => (session.current?.canvasId !== c.id ? null : "It is open."), exec: async () => { setView("canvas"); await session.openCanvas(c.id); } });
    }
    const named = { name: "name", type: "text", doc: "the new name", required: true } as const;
    out.push({ id: "canvas.rename", group: "Canvas", kind: "canvas", title: "Rename this canvas", hint: "Give the open canvas a new name", risk: "edit", words: "name", why: () => (session.current ? null : REASON.noCanvas), options: [named], takes: { prompt: "New name of the canvas", option: "name", run: (n) => void session.renameCanvas(session.current!.canvasId, n) } });
    out.push({ id: "board.rename", group: "Canvas", kind: "canvas", title: "Rename this board", hint: "Give the open board a new name", risk: "edit", words: "name", why: () => (session.current ? null : REASON.noCanvas), options: [named], takes: { prompt: "New name of the board", option: "name", run: (n) => void session.renameBoard(session.current!.boardId, n) } });
    return out;
  });
  // (a shortcut row is where to read and change a key: choosing one opens the shortcut list)
  const showKeys = (): void => { setView("settings"); settingsView.show("shortcuts"); };
  registry.setProvider("shortcuts", () => [
    ...KEY_COMMANDS.map((c): Command => ({ id: `shortcut.show:${c.id}`, group: "Shortcut", kind: "shortcut", quiet: true, title: c.name, hint: "See or change its key", risk: "read", record: false, keys: keymap.bindings(c.id).map(displayCombo).join(", ") || "none", words: c.group, exec: showKeys })),
    ...FIXED_SHORTCUTS.flatMap((g, gi) => g.items.map((i, ii): Command => ({ id: `shortcut.fixed:${gi}.${ii}`, group: "Shortcut", kind: "shortcut", quiet: true, title: i.does, hint: "A key that is always this one", risk: "read", record: false, keys: i.keys, words: g.group, exec: showKeys }))),
  ]);
  // Macros are the workspace's (a setting of its own: they move with it and its archives); this device's of before go there once.
  const workspaceMacros: MacroStore = {
    load: () => {
      try {
        const a = JSON.parse(settings.get("macros.list")) as unknown;
        return Array.isArray(a) ? (a as Macro[]) : [];
      } catch {
        return [];
      }
    },
    save: (list) => setSetting("macros.list", JSON.stringify(list)),
  };
  const macros = new Macros(registry, (text) => { editor.message = text; editor.changed(); }, workspaceMacros);
  const olderMacros = loadMacros();
  if (olderMacros.length && !macros.macros.length) internal("this device's macros of before, the workspace's once", () => { for (const m of olderMacros) macros.put(m); });
  if (olderMacros.length) forgetDeviceMacros();
  settings.subscribe((key) => void (key === "macros.list" && macros.reload()));
  mountMacroPanel(macros);
  const palette = mountCommandPalette(registry);
  // "/" opens the command palette, its one key, anywhere in the app (not while typing, nor in a dialog).
  window.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || (e.target as HTMLElement | null)?.closest?.("dialog")) return;
    e.preventDefault();
    pressCommand("find.palette", {}, "key");
  });

  // "?" opens the shortcut list (not while typing).
  window.addEventListener("keydown", (e) => {
    if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || (e.target as HTMLElement | null)?.closest?.("dialog")) return;
    e.preventDefault();
    pressCommand("find.help", {}, "key");
  });

  // Drag-and-drop and paste import.
  window.addEventListener("dragover", (e) => {
    if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
  });
  // In Assets view, files go into the library only; in Canvas view they are also placed.
  /** Whether a clipboard event belongs to a text field (or the text editor) rather than to the canvas. */
  const typing = typingIn;
  /** Where a copy, cut or paste belongs: the element that has the keys (the page itself when none does), else the event's target. */
  // (a field that is no longer shown has not the keys: a dialog just closed keeps its focused button until it leaves the page, the palette
  // its box until the next frame. A paste then is the page's, not lost.)
  const clipTarget = (e: Event): EventTarget | null => {
    const a = document.activeElement;
    return a instanceof HTMLElement && a !== document.body && !a.checkVisibility() ? document.body : (a ?? e.target);
  };
  const receive = async (all: File[]): Promise<void> => {
    // Archives are imported (after confirmation); everything else is a media import.
    const archives = all.filter(isArchiveFile).map((f) => runImport(session, f));
    const files = all.filter((f) => !isArchiveFile(f));
    // (files that came from a folder are then put in library folders of the same names)
    if (files.length) await (appView === "assets" ? assetsView.importFiles(files, true) : importFiles(files).then(() => fileByFolders(session, files))); // (the library files them itself)
    await Promise.all(archives);
  };
  /**
   * Library pictures placed on the open canvas (a reference window's, ADR 0207): each where it is let go (else in the middle of the view), one
   * after another a little apart. How many.
   */
  /** Library items placed on a view of a canvas (the main one, or a Pins window's), where they were let go or in its middle. */
  const placeIn = async (t: { doc: DocumentStore; view: ViewState; editor: EditorState; el: HTMLElement }, hashes: readonly string[], at?: { x: number; y: number }): Promise<number> => {
    if (t.editor.blockEdit()) return 0;
    const { doc, view, editor } = t;
    const on = at && view.pointOn(t.el, { clientX: at.x, clientY: at.y });
    let n = 0;
    for (const h of hashes) {
      const id = await session.placeAsset(h, false, undefined, doc === session.doc ? undefined : { doc, view });
      const o = id ? doc.get(id) : undefined;
      if (!o) continue;
      if (on) {
        // (placed in the middle of the view: moved to where it was let go, in the same frame)
        const cam = view.camera, vp = view.viewport;
        const from = screenToWorld(cam, vp, { x: vp.width / 2, y: vp.height / 2 }), to = screenToWorld(cam, vp, { x: on.x + n * 24, y: on.y + n * 24 });
        doc.commit(doc.transaction("Place item", [translate(o, D.sub(to.x, from.x), D.sub(to.y, from.y))]));
      }
      n++;
    }
    editor.changed();
    return n;
  };
  const placeOnCanvas = async (hashes: readonly string[], at?: { x: number; y: number }): Promise<number> => {
    // (from another view, Place on the canvas goes to the canvas first: a drop is only ever on it)
    if (appView !== "canvas" && !at) {
      setView("canvas");
      await new Promise((r) => requestAnimationFrame(r));
    }
    if (appView !== "canvas") return 0;
    return placeIn({ doc, view, editor, el: canvas }, hashes, at);
  };
  // Library items (a Library card, a Pins gallery's) dropped on a view of a canvas: placed where they are let go; files from another app go into the library first
  commands.setProvider("canvas-drops", () => [{
    id: "canvas.drop", group: "Canvas", kind: "canvas", title: "Canvas drop", hint: "Files placed where they are let go", risk: "refused", why: () => null,
    options: [{ name: "view", type: "text", doc: "the canvas view's key", required: true }, { name: "x", type: "number", doc: "where, on the screen", required: true }, { name: "y", type: "number", doc: "where, on the screen", required: true }, { name: "hashes", type: "ids", doc: "library files" }, { name: "files", type: "json", doc: "files from another app (in the page)" }],
    exec: async (o) => {
      const t = dropViews.get(String(o["view"]))?.();
      if (!t) return { ok: false, error: "That canvas view is gone." };
      const at = { x: Number(o["x"]), y: Number(o["y"]) };
      const files = o["files"] ?? [];
      if (!Array.isArray(files) || !files.every((f) => f instanceof File)) return { ok: false, error: '"files" is a list of files (in the page).' };
      const hashes = files.length ? await assetsView.importFiles(files) : ((o["hashes"] ?? []) as string[]);
      await placeIn(t, hashes, at);
    },
  }]);
  function takeDrops(el: HTMLElement, now: () => { doc: DocumentStore; view: ViewState; editor: EditorState; el: HTMLElement } | null, files: boolean): void {
    const dropKey = `drop-${++dropKeys}`;
    dropViews.set(dropKey, now);
    el.addEventListener("dragover", (e) => {
      const types = e.dataTransfer?.types ?? [];
      if (!types.includes(LIBRARY_DRAG) && !(files && types.includes("Files"))) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = "copy";
    });
    el.addEventListener("drop", (e) => {
      const t = now();
      if (!t) return;
      const lib = e.dataTransfer?.getData(LIBRARY_DRAG);
      const dropped = files && !lib ? [...(e.dataTransfer?.files ?? [])] : [];
      if (!lib && !dropped.length) return;
      e.preventDefault();
      e.stopPropagation();
      internalDrag = false;
      if (dropped.length) return void pressCommand("canvas.drop", { view: dropKey, x: e.clientX, y: e.clientY, files: dropped });
      try {
        pressCommand("canvas.drop", { view: dropKey, x: e.clientX, y: e.clientY, hashes: (JSON.parse(lib!) as unknown[]).filter((h): h is string => typeof h === "string") });
      } catch {
        /* (not a list of library files) */
      }
    });
  }
  // Pins (ADR 0208, src/pins/): windows above every view that show a canvas, from the canvas's own engine, tools and actions
  pinsWindows = mountPins({
    dock, session, main: { doc }, others: otherCanvases,
    engine: (o) => {
      const e = createCanvasView({
        canvas: o.canvas, ctx: o.ctx, doc: o.doc, view: o.view, stats: new FrameStats(),
        editor: () => o.editor, settings: () => settings, assets: () => assets, assetNames: () => assetNames, theme: () => theme, dpr: () => dpr,
        choicesAt: () => [], hintRefresh: () => undefined, shown: o.shown, drawn: () => undefined,
      });
      const ready = (): void => { e.picture.ready(); e.invalidate(); };
      // (followed while the window shows it: its pictures that finish loading are drawn too, over any view)
      return { ...e, follow: (ed: EditorState) => { const off = e.follow(ed); assetsReady.add(ready); return () => { off(); assetsReady.delete(ready); }; } };
    },
    // (a Pins window's surface wired as the main view's is: one function, so it has whatever the canvas has)
    // (Pins is a simple reference view: text is edited, the list under the pointer opened and the canvas searched in the main view, by design)
    wire: (el, now) => wireCanvasView(el, now, false, { editText: () => undefined, revealList: () => false, openSearch: () => undefined }),
    actionsFor: canvasActionsFor,
    barActionsFor,
    library: (host) => libraryIn(host, true),
    hidden: () => assets.revealing,
    dpr: () => dpr,
    read: () => { try { return JSON.parse(settings.get("pins.windows")) as Array<{ c: string; o?: number; t?: boolean }>; } catch { return []; } },
    write: (ws) => setSetting("pins.windows", JSON.stringify(ws)),
    place: (t, hashes, at) => placeIn(t, hashes, at),
    ...(desktopBridge()?.floatWindow ? { float: (title: string, html: string) => desktopBridge()!.floatWindow!(title, html), floatFrame: (id: string, picture: string) => desktopBridge()!.floatFrame?.(id, picture) ?? Promise.resolve(false) } : {}),
  });
  session.subscribe(() => pinsWindows?.refresh());
  // The moodboards of the old reference windows become canvases of a board "Pins", once (nothing is lost)
  void moodboardsToCanvases({ session, assets, read: () => settings.get("reference.boards"), clear: () => void internal("an old version's mood boards, made canvases once", () => settings.set("reference.boards", "[]")) }).then((n) => {
    if (!n) return;
    editor.message = `Your ${n === 1 ? "moodboard is now a canvas" : `${n} moodboards are now canvases`} of the board Pins: pin ${n === 1 ? "it" : "one"} with Shift+R.`;
    editor.changed();
  }).catch(() => undefined);
  // view-state: (the main view pressed: the commands, keys and menus act on it again)
  canvas.addEventListener("pointerdown", () => focusCanvasView("main"), true);
  // A drag that starts inside the app (a picture dragged out of the library, a layer row) is never a file import: the browser would hand
  // the dragged thumbnail over as a new file and store it as an asset of its own.
  let internalDrag = false;
  window.addEventListener("dragstart", () => (internalDrag = true));
  // view-state: (a drag from the page ends)
  window.addEventListener("dragend", () => (internalDrag = false));
  window.addEventListener("drop", (e) => {
    const entries = entriesOfDrop(e.dataTransfer);
    if (!internalDrag && hasFolder(entries)) {
      // a folder: every file in it comes in, in the library folders it had
      e.preventDefault();
      pressCommand("library.receive", { entries });
      return;
    }
    const files = [...(e.dataTransfer?.files ?? [])];
    if (internalDrag) {
      if (files.length) e.preventDefault();
      internalDrag = false;
      return;
    }
    if (!files.length) return;
    e.preventDefault();
    pressCommand("library.receive", { files });
  });
  // Files and folders from another app, dropped on the window (or pasted): archives imported, the rest into the library (ADR 0205: a command).
  commands.setProvider("library-receive", () => [{
    id: "library.receive", group: "Library", kind: "library", title: "Take in files", hint: "Files or folders from another app", risk: "refused",
    why: () => (session.readOnly ? REASON.readOnly : null),
    options: [{ name: "files", type: "json", doc: "files (in the page)" }, { name: "entries", type: "json", doc: "a dropped folder's entries (in the page)" }],
    exec: async (o) => {
      if (o["entries"] !== undefined && !Array.isArray(o["entries"])) return { ok: false, error: '"entries" is a dropped folder\'s entries (in the page).' };
      const files = o["entries"] ? await filesOfEntries(o["entries"] as Parameters<typeof filesOfEntries>[0]) : o["files"];
      if (!Array.isArray(files) || !files.every((f) => f instanceof File)) return { ok: false, error: '"files" is a list of files (in the page).' };
      await receive(files);
    },
  }]);
  // Where the pointer last was over the view: what is pasted lands under it, whatever floats over the canvas there, and after the pointer has left the
  // window (the middle of the view only before it has been over the view at all).
  const trackPointer = (e: PointerEvent): void => {
    const r = host.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientY >= r.top && e.clientX <= r.right && e.clientY <= r.bottom) editor.pointerAt = view.pointOn(canvas, e);
  };
  window.addEventListener("pointermove", trackPointer, true);
  // view-state: (where the pointer is, for what is pasted or dropped there)
  window.addEventListener("pointerdown", trackPointer, true);
  /** How long after the paste keys a paste event is waited for before what was copied here is pasted without one (see the keydown below). */
  const PASTE_EVENT_WAIT_MS = 250;
  // On Linux a middle click is also a paste, of what is selected in any app: here the middle button pans, or opens a note in a
  // tab, so what it ends is no paste, not into the field the keys happen to be in either. (Clicked in a field it stays one.)
  let middleUpAt = -Infinity, middleInField = false;
  // view-state: (a middle click is a pan, not the system's paste)
  for (const type of ["pointerdown", "pointerup", "auxclick"]) window.addEventListener(type, (e) => void ((e as MouseEvent).button === 1 && ((middleUpAt = performance.now()), (middleInField = typing(e.target)))), true);
  let pasteKeyAt = -Infinity;
  let pasteEventAt = -Infinity;
  window.addEventListener("keydown", (e) => {
    if (!(((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") || (e.shiftKey && e.key === "Insert"))) return;
    pasteKeyAt = performance.now();
    const at = pasteKeyAt;
    // A browser may send no paste event for the keys when the system clipboard holds only a picture and nothing on the page takes text
    // (Firefox, after a copy here put the copied things' picture there): what was copied here is pasted all the same, once.
    const inPins = focusedCanvasView() !== "main"; // (a Pins window in use, over any view: its canvas takes it)
    if (typing(e.target) || (appView !== "canvas" && !inPins) || textEditor.isOpen || !isCopiedPicture()) return;
    setTimeout(() => {
      if (pasteEventAt >= at || pasteKeyAt !== at || document.querySelector("dialog:modal")) return;
      pasteEventAt = at; // (a paste event that comes later still is this one: not a second paste)
      if (inPins) void pressCommand("edit.paste", {}, "key");
      else pressCommand("edit.pasted", { copied: true }, "key");
    }, PASTE_EVENT_WAIT_MS);
  }, true);
  // (first, before anything on the page: Firefox sends the paste to a hidden editable box that holds a selection, whose own handler would take it)
  const onPaste = (e: ClipboardEvent): Promise<void> | void => {
    // (PhotoCraft's view is shown: what is pasted is PhotoCraft's, never put on the canvas behind it)
    if (appView === "photocraft") {
      // (a field or dialog of the app's own, the library chooser's search, keeps its paste)
      if (typing(clipTarget(e)) || document.querySelector("dialog:modal, .lib-pick")) return;
      if (e.clipboardData) photoCraft.paste(e.clipboardData);
      return void e.preventDefault();
    }
    // (the Painting view is shown: its own Paste reads the clipboard; nothing goes into the library behind it)
    if (appView === "painting" && !typing(clipTarget(e)) && !document.querySelector("dialog:modal")) {
      e.preventDefault();
      return void pressCommand("painting.editPaste", {}, "key");
    }
    // (the fallback above already pasted for these keys: the late event is the same paste)
    if (pasteEventAt >= pasteKeyAt && performance.now() - pasteKeyAt > PASTE_EVENT_WAIT_MS && performance.now() - pasteKeyAt < 3000) return void e.preventDefault();
    pasteEventAt = performance.now();
    // A paste into a field, an editor (the notes editor takes a picture in itself), a dialog or a menu is theirs: nothing is imported or placed.
    // (by where the keys are: Firefox names a hidden editable box that holds a selection as the target, while the keys are on the page)
    const at = clipTarget(e);
    // (the system's paste of a middle click can come a good while after the button, on a busy machine; a paste key pressed since is a real paste)
    if (!middleInField && performance.now() - middleUpAt < 3000 && middleUpAt > pasteKeyAt) return void e.preventDefault();
    if (typing(at) || (at as HTMLElement | null)?.closest?.("dialog, [popover], .note-dock") || document.querySelector("dialog:modal")) return;
    const files = namePasted(onePerPicture([...(e.clipboardData?.files ?? [])]), [...(e.clipboardData?.types ?? [])], settings.get("library.pasteName"), nameWords(session));
    // What canvast copied comes back as the objects, even though the clipboard also holds its picture and SVG for other apps.
    const own = e.clipboardData?.getData("text/plain") ?? "";
    if (appView === "canvas" && !textEditor.isOpen && (!files.length || own !== "" || isCopiedPicture()) && pasteObjects(doc, editor, view, own || null)) {
      e.preventDefault();
      return;
    }
    if (files.length) {
      e.preventDefault();
      return receive(files);
    } else if (appView === "canvas" && !textEditor.isOpen && /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(e.clipboardData?.getData("text/plain") ?? "") && importSvg(doc, editor, view, e.clipboardData!.getData("text/plain"))) e.preventDefault();
    else if (appView === "canvas" && !textEditor.isOpen && pasteCssPaint(doc, editor, e.clipboardData?.getData("text/plain") ?? "")) e.preventDefault();
    else if (appView === "canvas" && !textEditor.isOpen && pasteObjects(doc, editor, view, e.clipboardData?.getData("text/plain") ?? null)) e.preventDefault();
    else if (appView === "canvas" && !textEditor.isOpen && pasteWords(e.clipboardData?.getData("text/plain") ?? "")) e.preventDefault();
  };
  /** A paste (its event: what is on the clipboard), as a command (ADR 0205): on a Pins window's canvas, PhotoCraft's view or the canvas;
   *  `copied`: what was copied here, when the browser sent no event for the keys. */
  const pasted = (e: ClipboardEvent): Promise<void> | void => {
    // (a paste in a Pins window is its own, over any view, PhotoCraft's too: what was copied in the app goes on its canvas, and pictures copied in
    // another app are taken into the library and placed in its middle; never also on the main one. This listener runs first, in capture.)
    const pin = typing(clipTarget(e)) || document.querySelector("dialog:modal") ? null : pinsWindows.inUse(e.target);
    if (pin) {
      e.preventDefault();
      pasteEventAt = performance.now(); // (the keys' fallback does not paste it again)
      if (!pin.canvas) return; // (pictures of the library: nothing is pasted there)
      const files = namePasted(onePerPicture([...(e.clipboardData?.files ?? [])]), [...(e.clipboardData?.types ?? [])], settings.get("library.pasteName"), nameWords(session));
      const own = e.clipboardData?.getData("text/plain") ?? "";
      if (files.length && own === "" && !isCopiedPicture()) {
        const r = pin.canvas.el.getBoundingClientRect(), t = pin.canvas;
        return assetsView.importFiles(files).then((hs) => placeIn(t, hs, { x: r.left + r.width / 2, y: r.top + r.height / 2 })).then(() => undefined);
      } else void pressCommand("edit.paste", {}, "key");
      return;
    }
    return onPaste(e);
  };
  commands.setProvider("paste-event", () => [{
    id: "edit.pasted", unlisted: true, group: "Edit", kind: "edit", title: "Paste clipboard", hint: "Objects, pictures, words or a colour", risk: "refused", why: () => null,
    options: [{ name: "event", type: "json", doc: "the paste (in the page)" }, { name: "copied", type: "boolean", doc: "what was copied here" }],
    exec: (o) => {
      if (o["copied"] === true) return void pasteObjects(doc, editor, view, null);
      if (!(o["event"] instanceof ClipboardEvent)) return { ok: false, error: "A paste comes from the paste keys; run edit.paste instead." };
      return pasted(o["event"]);
    },
  }]);
  window.addEventListener("paste", (e) => {
    pressCommand("edit.pasted", { event: e }, "key");
    // (taken here, and sent to something that does not have the keys, Firefox's hidden editable box: it does not paste it a second time)
    if (e.defaultPrevented && typing(e.target) && e.target !== document.activeElement) e.stopPropagation();
  }, true);
  /** Words copied in another program: a new text under the pointer (in the middle of the view before the pointer has been over it), a long one wrapped. */
  const PASTED_TEXT_WRAP_PX = 480;
  const pasteWords = (text: string): boolean => {
    const words = text.replace(/\r\n?/g, "\n").trim();
    if (!words || isPlaceholderText(words)) return false;
    const vp = view.viewport;
    const at = screenToWorld(view.camera, vp, editor.pointerAt ?? { x: vp.width / 2, y: vp.height / 2 });
    return addText({ doc, editor, view }, keepSpaces(words), at, words.length > 60 || words.includes("\n") ? { widthPx: PASTED_TEXT_WRAP_PX } : undefined);
  };
  // A picture of the copied things (PNG: one still at full size with its crop and adjustments, else at most 1024 px) next to the text (alone when the text would only say "N objects"), for other apps; the text stays what copySelection set,
  // which is how a paste here knows the objects are still ours. Best effort: a browser without the clipboard picture API keeps the text.
  const copySize = (t: ExportTarget, long: number): { w: number; h: number } => ({ w: Math.max(1, Math.round(t.ratio >= 1 ? long : long * t.ratio)), h: Math.max(1, Math.round(t.ratio >= 1 ? long / t.ratio : long)) });
  const copyPicture = async (t: ExportTarget, withText: boolean, svg?: string, svgFile?: string, files?: ClipboardFiles, hidden = false): Promise<void> => {
    const text = copiedText();
    if (text === null) return;
    const { w, h } = copySize(t, t.original ? Math.min(4096, Math.max(t.original.w, t.original.h)) : 1024);
    // one still picture goes as it looks with its crop and adjustments at full size; a GIF or video as the frame shown; the rest as drawn
    // (not a hidden one out of reach: what makes a file shows that as a padlock. One that cannot be made is drawn instead.)
    const lockedOut = hiddenOutOfReach();
    const still = t.original && !lockedOut ? renderedStill(doc, editor, filesAssets).catch(() => null) : Promise.resolve(null);
    const png = still
      .then((b) => b ?? renderExport({ doc, index, assets: filesAssets, theme }, t, w, h, "transparent").then((c) => new Promise<Blob>((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Error("no picture"))), "image/png"))))
      .then((b) => (markCopiedPicture(), b));
    // (the words go beside the picture only for copied texts: otherwise a program that takes text would paste the SVG or a count and not the picture)
    // (a line saying how many objects is for a paste here: it never takes the place of a picture that failed)
    const words = isPlaceholderText(text) ? {} : { text, withText };
    const done = await writeSystemClipboard({ image: png, ...words, ...(svg ? { svg } : {}), ...(svgFile ? { svgFile } : {}), ...(files ? { files } : {}), hidden });
    if (done === "failed") copyOnCanvas.say("Could not copy to the clipboard.");
    else if (lockedOut) copyOnCanvas.say("A hidden item copies as a padlock outside hidden mode.");
  };
  /** A hidden item is a padlock outside hidden mode: no file action reaches it there, whatever the password state. */
  const hiddenInReach = (): boolean => hiddenModeOn() && (storage?.hidden ? storage.hidden.isOpen() : true);
  const hiddenOutOfReach = (): boolean => !hiddenInReach() && [...editor.selection].some((id) => assets.isHidden((doc.get(id) as { assetId?: string } | undefined)?.assetId ?? ""));
  /** Copy as picture: as it looks now. A hidden one out of reach is a padlock, as any copy of it is; one in reach asks first, as any copy of it does. */
  const copyAsShown = async (): Promise<void> => {
    const t = exportTargets(doc, editor)[0];
    if (hiddenOutOfReach() && t) {
      const { w, h } = copySize(t, 1024);
      const png = renderExport({ doc, index, assets: filesAssets, theme }, t, w, h, "transparent").then((c) => new Promise<Blob>((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Error("no picture"))), "image/png")));
      const done = await writeSystemClipboard({ image: png });
      forgetCopiedPicture();
      return copyOnCanvas.say(done === "failed" ? "Could not copy to the clipboard." : "A hidden item copies as a padlock outside hidden mode.");
    }
    const chosen = await selectedFiles();
    if (await hiddenFine(chosen)) await copyRenderedPicture(doc, editor, filesAssets, chosen.some((e) => meta(e).hidden));
  };
  /** The library files of the things selected that file actions may reach: not a text's font, not a padlock. */
  const selectedHashes = (): string[] =>
    [...new Set([...editor.selection].flatMap((id) => {
      const o = doc.get(id) as { assetId?: string; kind?: string } | undefined;
      return o?.assetId && o.kind !== "text" && (hiddenInReach() || !assets.isHidden(o.assetId)) ? [o.assetId] : [];
    }))];
  const selectedFiles = async (): Promise<CatalogEntry[]> => {
    const found = await Promise.all(selectedHashes().map((h) => session.catalog?.entry(h).catch(() => undefined)));
    return found.filter((e): e is NonNullable<typeof e> => !!e && (hiddenInReach() || !meta(e).hidden));
  };
  const deleteSelectedEverywhere = async (): Promise<void> => {
    const ents = await selectedFiles();
    if (!ents.length) return;
    const found = await Promise.all(ents.map((e) => session.assetPlaces(e.hash)));
    const places = found.flat();
    await deleteEverywhere(session, {
      hashes: ents.map((e) => e.hash),
      name: ents[0]!.name,
      uses: places.reduce((t, pl) => t + pl.ids.length, 0),
      canvases: new Set(places.map((pl) => pl.canvasId)).size,
      places: places.map((pl) => `${pl.boardName} › ${pl.canvasName}`),
    });
  };
  const copyOnCanvas: CopyDeps = {
    file: async (h) => {
      const rec = await assets.record(h).catch(() => undefined);
      return rec && externalFolder.fileOf(rec);
    },
    thumb: async (h) => (await session.catalog?.thumb(h).catch(() => undefined))?.blob,
    fileOf: (h) => session.storage?.originals.fileOf(h) ?? Promise.resolve(null),
    say: (m) => {
      editor.message = m;
      editor.changed();
    },
  };
  /** What a copy on the canvas puts out: one note card is its words, so it pastes into a note elsewhere (and still as the card here); the rest a picture. */
  /** Past this, shapes go as one file rather than a file each (temporary files, written at each copy). */
  const MAX_SVG_FILES = 500;
  const copyOut = async (t: ExportTarget | null, withText: boolean, svg?: string): Promise<void> => {
    const one = editor.selection.size === 1 ? await selectedFiles() : [];
    if (one[0] && noteKindOf(one[0].name)) {
      const text = await copyItemsToClipboard(copyOnCanvas, one);
      if (text !== null) {
        forgetCopiedPicture();
        setCopiedText(text);
        return;
      }
    }
    // A picture as it was imported can go as its file: cropped, flipped or adjusted, only the PNG shows that. (A hidden one asks first, and one out of reach is not found.)
    const asImported = (o: CanvasObject | undefined): boolean => o?.kind !== "image" || (!o.crop && !o.flipX && !o.flipY && !o.adjust);
    const objs = [...editor.selection].map((id) => doc.get(id));
    const bridge = desktopBridge();
    const found = bridge ? await selectedFiles() : one;
    const whole = found.filter((e) => objs.some((o) => (o as { assetId?: string } | undefined)?.assetId === e.hash && asImported(o)));
    const fine = await hiddenFine(found);
    const anyHidden = fine && found.some((e) => meta(e).hidden);
    const ents = fine ? whole : whole.filter((e) => !meta(e).hidden);
    const real = bridge && ents.length ? await filesOf(copyOnCanvas, bridge, ents) : undefined;
    // Pictures with their edits: among several, each as a new file as it looks now, since its own file does not show them. (A video's or a GIF's edits stay out.)
    const edited: Array<{ name: string; bytes: Uint8Array }> = [];
    // (no two files that go together of one name: pasted into one folder, they would meet)
    const taken = new Set(ents.map((e) => e.name));
    if (bridge && objs.length > 1) {
      for (const o of objs) {
        if (o?.kind !== "image" || o.media || asImported(o)) continue;
        const e = found.find((x) => x.hash === o.assetId);
        if (!e || (meta(e).hidden && !fine)) continue;
        const rec = await assets.record(o.assetId).catch(() => undefined);
        const png = rec && (await renderedPicture(rec.blob, o).catch(() => null));
        if (png) edited.push({ name: freeNameIn(taken, `${e.name.replace(/\.[^.]*$/, "")}-edited.png`), bytes: new Uint8Array(await png.arrayBuffer()) });
      }
    }
    const files = real || edited.length ? { files: real?.files ?? [], copies: [...(real?.copies ?? []), ...edited], n: (real?.n ?? 0) + edited.length } : undefined;
    const lone = one[0] && ents[0]?.hash === one[0].hash && clipboardFor(one[0].name, one[0].type) === "vector" ? one[0] : undefined;
    const own = lone ? await (await copyOnCanvas.file(lone.hash))?.text().catch(() => undefined) : undefined;
    // Shapes: a file for each, or for each group, at its own proportions. (What is on a sheet stays with the sheet.)
    const loose = bridge && !objs.some((o) => isContainer(o)) ? objs.filter((o): o is PathObject => o?.kind === "path" && !o.hidden && !o.locked && !isTexture(o.fill) && !isTexture(o.stroke)) : [];
    const units = new Map<string, PathObject[]>();
    for (const o of loose) {
      const key = o.groups?.[0] ?? o.id; // (its outermost group)
      units.set(key, [...(units.get(key) ?? []), o]);
    }
    const tooMany = units.size > MAX_SVG_FILES;
    const parts = tooMany ? [loose] : [...units.values()];
    const svgs = parts.flatMap((part) => {
      const theirs = part.length ? buildTarget(doc, part, null) : null;
      const text = theirs && svgOfTarget(doc, theirs, { w: String(copySize(theirs, 1000).w), h: String(copySize(theirs, 1000).h) });
      return text && text.length <= MAX_COPIED_SVG ? [{ name: tooMany ? "selection" : part.length > 1 ? "group" : (part[0]!.name ?? "shape"), text }] : [];
    });
    const made = svgs.length > 1 ? undefined : (svgs[0]?.text ?? svg ?? undefined);
    markCopiedPicture(); // (from now: a paste here is the objects, even before the copy is on the clipboard)
    if (tooMany) copyOnCanvas.say(`More than ${MAX_SVG_FILES} shapes go as one file.`);
    // Several real files: those alone, as Copy file gives them, for a program given one picture would take that and leave the rest.
    if ((files?.n ?? 0) + (svgs.length > 1 ? svgs.length : made ? 1 : 0) > 1 || !t) {
      if (!files?.n && !made && !svgs.length) return;
      const shapeFiles = made ? [{ name: svgs[0]?.name ?? t?.name ?? "selection", text: made }] : svgs;
      const all = { files: files?.files ?? [], copies: [...(files?.copies ?? []), ...shapeFiles.map((f) => svgCopy(freeNameIn(taken, `${f.name}.svg`), f.text))] };
      if ((await writeSystemClipboard({ files: all, hidden: anyHidden })) === "failed") copyOnCanvas.say("Could not copy to the clipboard.");
      return;
    }
    await copyPicture(t, withText, made ?? own, made ? (svgs[0]?.name ?? t.name) : undefined, files, anyHidden);
  };
  // Copy and cut take the selected objects (text fields and the text editor keep their own).
  /** The copy or the cut of the selected objects (`e`: the browser's event, whose clipboard takes the text; none when the browser sent none). */
  const copyOrCut = (kind: "copy" | "cut", e?: ClipboardEvent): boolean => {
    // Shapes leave as SVG text and a copy also puts a picture of what was copied on the system clipboard (see copyPicture); a paste into canvast still finds the objects.
    const ts = exportTargets(doc, editor);
    const t = ts.length === 1 ? ts[0]! : null;
    // (a picture or objects fill is written into an SVG as embedded images, which would be megabytes of text: those shapes go as a picture only)
    const svg0 = t?.vectors && !t.vectors.some((o) => isTexture(o.fill) || isTexture(o.stroke)) ? svgOfTarget(doc, t, { w: String(copySize(t, 1000).w), h: String(copySize(t, 1000).h) }) : null;
    const svg = svg0 && svg0.length <= MAX_COPIED_SVG ? svg0 : null;
    if (!(kind === "copy" ? copySelection : cutSelection)(doc, editor, view, e, svg ?? undefined)) return false;
    if (kind === "copy") void sayingProgress(copyOnCanvas.say, () => copyOut(t, !svg, svg ?? undefined));
    return true;
  };
  let clipEventAt = -Infinity;
  /** What is in a file open beside the canvas (a note, its table) copies and cuts as itself: never the canvas's selected objects too. */
  const inFilePanel = (t: EventTarget | null): boolean => t instanceof Element && !!t.closest('.note-dock, [data-testid="note-editor"]');
  for (const kind of ["copy", "cut"] as const) {
    document.addEventListener(kind, (e) => {
      clipEventAt = performance.now();
      // (by where the keys are, not the event's target: Firefox names a hidden editable box that holds a selection, while the keys are on the page)
      if (typing(clipTarget(e)) || inFilePanel(clipTarget(e)) || inFilePanel(document.activeElement) || appView !== "canvas" || textEditor.isOpen) return;
      pressCommand(kind === "copy" ? "edit.copy" : "edit.cut", { event: e }, "key");
    });
  }
  // A browser may send no copy or cut event for the keys when nothing on the page is selected as text (Firefox): the selected objects are
  // copied or cut all the same, right after the keys, when no event came.
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (k !== "c" && k !== "x") || typing(e.target) || inFilePanel(e.target) || appView !== "canvas" || focusedCanvasView() !== "main" || textEditor.isOpen || !editor.selection.size) return;
    const at = performance.now();
    setTimeout(() => { if (clipEventAt < at && !document.querySelector("dialog:modal")) pressCommand(k === "c" ? "edit.copy" : "edit.cut", {}, "key"); }, 0);
  }, true);
  // Best-effort flush when the page is hidden; saves are already debounced to 150 ms.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      void persistence.flush();
      void persistence.saveCamera();
    }
  });

  if (debug) {
    installDebugHook(
      view,
      stats,
      canvas,
      () => {
        invalidate();
        return engine.nextFrame();
      },
      { doc, editor, session, renderNow, index, draws: drawCount, pictureLocked: (hash) => assets.isLocked(hash), appView: () => appView, painting, setSetting: (k, v) => void (settings as unknown as { set(k: string, v: unknown): Promise<void> }).set(k, v), getSetting: (k) => settings.get(k as never), setView, picture, retained: engine.retained, density, quality, indexReady: () => indexSync.ready(), labels: () => engine.labels(),
        // (an AI agent's run as the link makes it, for tests and pictures: its answer, its pointer, the button's dot and the list)
        agentRun: (id, options, canvas, session) => agentCall(id === "batch" ? "batch" : "run", { ...(id === "batch" ? options : { id, options }), pictures: true, ...(canvas ? { canvas } : {}), ...(session ? { session, agent: "Tester" } : {}) }, settings.get("agents.readOnly")),
        agentShown: (connected) => showAgentChip(connected), restNow: atRest },
    );
  }
  resize();
  canvas.focus();
  editor.changed();
  if (settings.get("ui.view") === "assets") setView("assets");
  else if (settings.get("ui.view") === "notes" && planner()) setView("notes");
  else if (settings.get("ui.view") === "painting" && painting.enabled()) setView("painting");
}

startErrorLog();
void start();
