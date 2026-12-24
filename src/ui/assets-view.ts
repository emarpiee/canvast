import { packageOn } from "../app/packages";
import { internal } from "../commands/guard";
import { localWrote } from "../settings/local-copy";
import { setSetting } from "../commands/settings-commands";
import { EXPORT_WORDS } from "./export-words";
import { navButtonsHtml } from "./file-history";
import { readOnlyWhy } from "../storage/guest-page";
import { sectionOrder, sortableSections } from "./sortable-sections";
import { fileInLibrary } from "../app/library-filing";
import { beginProgress } from "../app/progress";
import { searchHelpLineHtml, searchKeysHtml, searchWaysHtml } from "./search-parts";
import { boardFilterHtml, boardFilterState, canvasPickHtml, wireBoardFilter } from "./board-filter";
import { desktopBridge } from "../storage/desktop-bridge";
import { startStep } from "../app/startup-log";
import { fileByFolders, filesOfPicker, folderPathOf } from "../app/directory";
import { readMetadata } from "../assets/metadata";
import type { MetaRow } from "../assets/metadata";
import type { Session, AssetPlace } from "../app/session";
import { plural } from "../doc/plural";
import { openBatchRename, type RenameItem } from "./batch-rename";
import type { RenameMode } from "../doc/rename-rules";
import { askHiddenPassword, readyForHidden, setHiddenMode } from "./hidden-access";
import { renamedTag, tagFormatNote, tagIsOrUnder } from "../doc/tags";
import { mountSuggest } from "./search-suggest";
import type { SuggestSources } from "../search/suggest";
import { itemsIn, justifiedLayout, listLayout, nearestInRow, rowOf, squaresLayout, type GridLayout } from "./library-layout";
import { newNoteName } from "../app/frames";
import { isArtFile } from "../assets/art-preview";
import { externalFolder } from "../storage/external-folder";
import { drawnFromBytes } from "../assets/adapters";
import { isArchiveFile, isPdfFile, AUTO_COPY_NOTE, cardRatio, chipOf, describeFile, hasThumb, isAutoCopy, isCard, isFontFile } from "../assets/file-kind";
import { FILE_CARD_NOTE } from "../assets/card";
import { FONT_SAMPLES, fontSampleHtml, showFont } from "./font-specimen";
import { downloadOriginal, fileActionsOf, openOriginalInTab } from "./file-actions";
import { LIBRARY_ROWS, searchHelpButton, wireSearchHelp } from "./search-help";
import { ASSETS_RECENT, rememberSearch } from "../search/history";
import type { SearchWay } from "../search/history";
import { forget as forgetSaved, moved, parseSaved, renamed, sameSearch, withLook, type SavedLook, type SavedSearch } from "../search/saved";
import { paintRecent, paintSaveToggle, saveToggleHtml, wireRecent, wireSaveToggle, type SavedStore } from "./search-recent";
import { parseQuery, type Query } from "../search/query";
import { EMPTY_CONTENT, asksMissing, concealedUnder, contentOf, countSide as countSideOf, folderScope, inScope as inScopeOf, libraryPaging, matcher, pickedKeys, propValue, propValues, scopeFolders, sortListed, toggleFolder, togglePicked, type LibraryQuery, type SideCounts, type SortKey, type UsageFilter } from "../assets/library-match";
import { LOOK_SIZE, lookOf, similarGroups, type Look } from "../assets/look";
import type { AssetLibrary } from "../assets/asset-library";
import { duplicateNotice } from "../assets/asset-library";
import type { AssetField, AssetFolder, CatalogEntry, CatalogListing, MetaChange } from "../assets/asset-catalog";
import type { CatalogStore, LibraryPages } from "../storage/store";
import { MAX_FIELD_KEY, MAX_FIELD_VALUE, MAX_NOTE, MAX_TAG_TEXT, folderClash, folderName, folderPath, folderSubtree, hiddenModeFolders, inHiddenFolder, meta, usageOf, visibleFolders } from "../assets/asset-catalog";
import { artTile, THUMB_PX, makeThumb, shrinkPicture } from "../assets/thumb";
import { typeOfName } from "../storage/workspace-names";
import type { AssetRecord } from "../assets/asset-library";
import { newObjectId } from "../doc/model";
import { ICONS } from "./icons";
import { editableInPhotoCraft } from "../artcraft/photocraft/app";
import { clearRect, MENU_GAP, moreButton, openMoreMenu, pressAs } from "./more-menu";
import type { MenuItem } from "./more-menu";
import { commands, pressCommand } from "../commands/registry";
import { markCommands } from "../commands/from-bars";
import { REASON } from "../commands/types";
import type { Command, Options, OptionSpec, Result, Risk } from "../commands/types";
import { bindContextMenu, grouped as groupedMenu } from "./context-menu";
import { openTreeChooser } from "./tree-chooser";
import type { ChoiceNode, ChoiceState, ChoiceTab, ChooserView } from "./tree-chooser";
import { capList, showMoreButton } from "./show-more";
import { pathNodes, treeGuides, treeSearch, treeSlot, walkTree } from "./tree";
import { formatTags } from "../doc/tags";
import { cleanFileName, splitName } from "../doc/rename-rules";
import { copyBytes, copyItemsAsFiles, copyItemsToClipboard, sayingProgress, type CopyDeps } from "../app/copy-items";
import { namePasted, readClipboardPictures } from "../app/system-clipboard";
import { nameWords } from "../app/screenshot";
import { forgetCopiedPicture } from "../app/actions";
import { esc, fmtBytes } from "./format";
import { confirmDialog } from "./confirm";
import { runExport, runExportFiles, runExportFolder } from "./archive-ui";
import { openLibraryPicker } from "./library-picker";
import { type OpenView, viewKindNamed } from "./file-views";
import { FILE_CARD_H, FILE_CARD_W } from "../assets/card";
import { PDF_CARD_EDGE, pageFit } from "../assets/pdf-engine";
import { keepViewState, markActions, viewStateOf } from "./view-state";
import type { MarksChange } from "./view-state";

import { noteKindOf, newNoteFile } from "../notes/note-file";
/** The Notes view's sidebar: a choice of the other kind's notes (hidden ones out of hidden mode, the others in it). */
const OTHER = "other:";
import { forgetNotePages, noteFaceKey } from "../notes/note-preview";
import { nameWarnings, refusedElsewhere } from "../doc/file-names";
import { AUTO_NOTE_SETTINGS, autoDates, formatNoteDate, isAutoDate, isAutoKey } from "../notes/note-dates";
import { asWritten, hasPropType, pickerShows, PROP_TYPES, propType, typeWarning, withPropType, type PropType } from "../notes/prop-types";
import { hasAlpha } from "./alpha";
import { chooseDialog, promptDialog } from "./confirm";
import { askTagName } from "./tag-name-dialog";
import { TRASH_WORD, mountTrashView } from "./trash-view";
import type { FolderSync } from "../storage/store";
import { askFolderClash } from "./folder-clash";
import { deleteEverywhere } from "./delete-everywhere";
import { freeFolderName, mergeFolderInto } from "../app/folder-merge";
import type { SettingsStore } from "../settings/settings";
import { mountLibraryViewer } from "./library-viewer";
import { viewStatusBarHtml } from "./status-bar";
import { classWhen } from "./class-when";
import { MAX_IMPORT_BYTES } from "../storage/disk-file";

/**
 * Assets view: the full-window library of the workspace's shared originals
 * (ADR 0007). It reads the one authoritative catalog. Nothing here copies
 * bytes: placing an asset creates a new canvas instance that references the
 * same original.
 *
 * Shows each asset's identity, usage (instances and canvases), storage size
 * and whether its original is stored; lists every canvas where it is used
 * with a Show action that opens that canvas, selects the instances and frames
 * them; places new instances; and deletes unused assets from the library.
 * Originals referenced by instances whose bytes are gone are listed as
 * missing, with how to restore them.
 *
 * Organization (ADR 0011): a sidebar scopes the grid to all assets,
 * favourites, unfiled assets, a folder (with its subfolders) or a tag. The
 * inspector edits an asset's favourite flag, tags and folders; an asset can
 * be in any number of folders without being copied.
 */
/** A file open in a view of its own (the Notes view, a panel beside a canvas) whose details are shown beside it (detailsIn). */
export interface ElsewhereView extends Partial<Pick<OpenView, "goTo" | "toggleMark" | "here" | "changeMarks" | "goToText">> {
  readonly hash: string;
  show?(hash: string): Promise<unknown>;
  leave?(): Promise<boolean>;
  /** The top of its note, where its Properties show when Settings say so (OpenView.propsSlot). */
  readonly propsSlot?: HTMLElement | undefined;
}

export interface AssetsView {
  /** Thumbnails held for cards seen lately (Information shown: Technical). */
  thumbsHeld(): number;
  /** How long the library took to be read and drawn the last time, and its slowest steps (Information shown: Technical); "" before it is. */
  lastOpen(): string;
  show(): void;
  hide(): void;
  /** Put the cursor in the library's search box (closing the viewer if it is open). */
  focusSearch(): void;
  /** Show these originals: leave the viewer, clear the search and filters, pick them and scroll to the first (ADR 0077). */
  reveal(hashes: readonly string[]): Promise<void>;
  /** Import files into the library only (no placement): the hashes of those taken in (or already there). `here`: new ones go into the folder, tag or favourites open in the sidebar. */
  importFiles(files: File[], here?: boolean): Promise<string[]>;
  /** A new note into the library, filed by the one rule for every way a note is made: `here` (made in the library) into the folder open in the sidebar, else (and when none is open) into the Notes folder of Settings > Notes. Its hash. */
  fileNote(file: File, here: boolean): Promise<string | undefined>;
  /** Draw the notes' cards again (the preview look changed). */
  redrawNotes(): void;
  /**
   * The details panel of one item shown in `host` (a file open on a canvas: its panel's Properties), the panel itself moved there, not a
   * copy; `view` is that open file, for what the details go to in it (a footnote). `null`: the panel goes back to the library.
   */
  /**
   * The sidebar shown in `host` (the Notes view: its notes by the same folders, tags, properties and saved searches, with the same menus);
   * null: back in the library. While lent the library follows its changes as when it is shown.
   */
  lendSide(host: HTMLElement | null): void;
  /** The items of the sidebar's choice (a folder, a tag, a property, favourites…), in the library's order, without its search words; null before the library is read. */
  scopeEntries(): CatalogListing["entries"] | null;
  /** The sidebar's choice now ("all", "folder:<id>", "tag:<name>"…). */
  sideScope(): string;
  /** Whether the sidebar's choice is of hidden notes (a note made there is hidden). */
  sideHidden(): boolean;
  /** The hidden items shown or not any more: the lent sidebar's part for them follows (a choice in it is let go once they are locked). */
  hiddenShown(): void;
  /** Called when the sidebar's choice or the library's items change: its unsubscribe. */
  onScope(fn: () => void): () => void;
  detailsIn(host: HTMLElement | null, hash?: string, view?: ElsewhereView): Promise<void>;
  /** A Pins window's Library (embedded): the grid of the pictures of a folder ("folder:<id>") or of all ("all"); a card opens the viewer. */
  viewIn(scope: string): Promise<void>;
}

/**
 * A library card (one markup for every list of library items: the Library's grid and a Pins gallery): its cell, its button, its picture's slot
 * and what it says under it. `thumb` is the slot's inside (the picture, or a file's tile); `info` the words (the Library's columns, or a name).
 */
export function libraryCardHtml(o: { hash: string; /** Its file name, as `data-name` (the title is held aside while a tooltip shows). */ name: string; label: string; title: string; draggable: boolean; missing?: boolean; testid?: string; thumb: string; info: string; attrs?: string }): string {
  return `<div class="asset-cell" role="listitem"${o.attrs ?? ""}>
        <button type="button" class="asset-card${o.missing ? " is-missing" : ""}"${o.testid ? ` data-testid="${o.testid}"` : ""} data-hash="${esc(o.hash)}" data-name="${esc(o.name)}" draggable="${o.draggable ? "true" : "false"}"
          aria-pressed="false" aria-label="${esc(o.label)}" title="${esc(o.title)}">
        <span class="asset-thumb thumb-slot">${o.thumb}</span>
        ${o.info}
      </button>
      </div>`;
}

/**
 * The pictures of the thumbnail slots under `root` (library cards, wherever they are: the Library, a Pins gallery): each shows once it has
 * loaded (its place shimmers until then), and one that cannot be shown leaves its place plain, never the browser's broken-picture mark.
 */
export function thumbSlots(root: HTMLElement): void {
  root.addEventListener("load", (e) => {
    if (e.target instanceof HTMLImageElement && e.target.parentElement?.classList.contains("thumb-slot")) slotState(e.target, "loaded");
  }, true);
  root.addEventListener("error", (e) => {
    if (e.target instanceof HTMLImageElement && e.target.parentElement?.classList.contains("thumb-slot")) slotState(e.target, "broken");
  }, true);
}

/**
 * A thumbnail's picture: waiting (its slot shimmers), loaded or broken. The slot carries `is-waiting` itself, so the shimmer is a plain
 * class (a selector asking each slot whether its picture had loaded was checked again on every card each time the grid changed).
 */
export function slotState(img: HTMLImageElement, state: "waiting" | "loaded" | "broken"): void {
  img.classList.toggle("is-loaded", state === "loaded");
  img.classList.toggle("is-broken", state === "broken");
  const slot = img.parentElement;
  if (slot?.classList.contains("thumb-slot")) slot.classList.toggle("is-waiting", state === "waiting");
}

/** What a dragged library item carries: its hashes, as JSON (the canvas, a Pins canvas and a sidebar row take it). */
export const LIBRARY_DRAG = "application/x-canvast-assets";

/** The columns of the list layout: each can be shown or hidden and moved (Name always shows). */
/** How wide the library panel (left) and the details panel (right) can be made on a wide screen, in pixels. */
/** The most names "View in library" puts in the search; a longer selection is picked in the whole list instead. */
const REVEAL_NAMES_MAX = 20;
/** How many renames the offer of new names lists (it says how many there are in all). */
const NEW_NAMES_SHOWN = 50;
/** How long typing in the search box pauses before the results are drawn again. */
const SEARCH_PAUSE_MS = 250;
/**
 * Cards kept beyond the view on each side, in screens (the grid) and in items (the filmstrip): scrolling back a little finds them still
 * there, their pictures shown, instead of new cards waiting for their pictures to be decoded again.
 */
const GRID_OVERSCAN = 3;
/**
 * Make `parent`'s children exactly `els`, in order, moving as few as possible (a kept element stays in the page, so its picture is not
 * loaded again). A focused element that had to move gets its focus back.
 */
export function syncChildren(parent: HTMLElement, els: readonly HTMLElement[]): void {
  const focused = document.activeElement instanceof HTMLElement && parent.contains(document.activeElement) ? document.activeElement : null;
  // Those leaving go first: else, scrolling down, the first card kept was put before the row that left, and so was every card after it,
  // each step: all the cards in the page moved, styled and laid out again (at the smallest thumbnails, under 30 frames a second).
  const wanted = new Set<Element>(els);
  for (let c = parent.firstElementChild; c; ) {
    const next = c.nextElementSibling;
    if (!wanted.has(c)) c.remove();
    c = next;
  }
  let ref = parent.firstElementChild;
  for (const el of els) {
    if (el === ref) ref = ref.nextElementSibling;
    else parent.insertBefore(el, ref);
  }
  while (ref) {
    const next = ref.nextElementSibling;
    ref.remove();
    ref = next;
  }
  if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
}
/** Thumbnails made at once: one per core, 2 to 6 (an older computer with two cores decoded six big pictures at once: B42). */
const THUMB_MAKERS = Math.min(6, Math.max(2, (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 4));
/**
 * What the thumbnails being made at once may take together: each reads its whole file and unpacks its picture, so a few scans or finished
 * paintings at once took hundreds of MB more than the Library needs. One bigger than this is made alone.
 */
const THUMB_ROOM = 256 * 2 ** 20;
/** Thumbnails made ahead, on each side of the view, as fast as the page is quiet; the rest of the library is made slowly (`FILL_REST`). */
const FILL_NEAR = 250;
/** Far from the view, the pause after each thumbnail: this many times what it took, within these bounds (ms). */
const FILL_REST = { times: 5, min: 100, max: 1500 };
/** The thumbnail queue as it stands, for the debug hook (`thumbQueue`, B42): read by the library bench, never by the app. */
export const thumbQueueStats = { makers: THUMB_MAKERS, making: 0, mostMaking: 0, waiting: 0, urgentWaiting: 0, made: 0, readMs: 0, makeMs: 0 };
/** "Where it is used" lists this many canvases, then a button for the rest. */
const PLACES_SHOWN = 5;
/** How many tags, properties and notes linking to it the details panel lists before Show more. */
const DETAIL_TAGS_SHOWN = 12;
const DETAIL_FIELDS_SHOWN = 8;
export const DETAIL_LINKS_SHOWN = 5;
/** A list of the sidebar (folders, file types, tags) shows this many rows before a "Show more" button. */
/** What a sidebar list's sort button goes through, in order. */
/** The orders of the sidebar's lists (each list's sort button goes through them): the first is the one it starts in. */
export const SIDE_SORTS = { folders: ["az", "za", "new", "old"], tag: ["az", "za"], ctag: ["az", "za"], types: ["many", "az", "za"], saved: ["own", "az", "za", "many"] } as const;
export type SideSort = (typeof SIDE_SORTS)[keyof typeof SIDE_SORTS][number];
const SIDE_SORT_LOOK: Record<SideSort, { word: string; icon: string }> = {
  az: { word: "A to Z", icon: ICONS.arrowDownAZ },
  za: { word: "Z to A", icon: ICONS.arrowDownZA },
  new: { word: "newest first", icon: ICONS.calendarDays },
  old: { word: "oldest first", icon: ICONS.calendarArrowUp },
  many: { word: "the most first", icon: ICONS.sortMost },
  own: { word: "in your order", icon: ICONS.sortOwn },
};
/** The most items dragged out of the app at once (each is looked up when the pointer goes down). */
const MAX_DRAG_OUT = 1000;
const SIDE_SHOWN = { folders: 8, types: 8, tags: 12, ctags: 12, saved: 8, otherFolders: 8, otherTags: 12 } as const;
/** How many loaded thumbnails are kept ready to show again. */
// (each address holds its thumbnail's bytes: enough for a few screens of cards to come back at once, not a whole session's browsing)
const THUMB_URLS_KEPT = 600;
/** How often the library is drawn again while the looks of the pictures are being read. */
const LOOKS_REDRAW_MS = 400;
/** A thumbnail not made because nothing wanted it any more by its turn. */
class ThumbSkipped extends Error {}
const SIDE_W = { min: 180, max: 420, def: 232 };
const INSP_W = { min: 260, max: 560, def: 308 };

const COLUMNS = [
  { id: "name", label: "Name", min: 140, grow: 2 },
  { id: "pixels", label: "Pixels", min: 100, grow: 0 },
  { id: "type", label: "Type", min: 70, grow: 0 },
  { id: "size", label: "Size", min: 80, grow: 0 },
  { id: "used", label: "Used", min: 120, grow: 1.2 },
  { id: "tags", label: "Tags", min: 100, grow: 1 },
  { id: "added", label: "Added", min: 110, grow: 0 },
  { id: "folder", label: "Folder", min: 110, grow: 1 },
  { id: "favourite", label: "Favourite", min: 80, grow: 0 },
  { id: "width", label: "Width", min: 76, grow: 0 },
  { id: "height", label: "Height", min: 76, grow: 0 },
  { id: "canvases", label: "Canvases", min: 90, grow: 0 },
] as const;
type StaticColumn = (typeof COLUMNS)[number]["id"];
/** A column that shows a property of the items (`prop:status`): chosen in the List columns panel, also a sort (the same words). */
type PropColumn = `prop:${string}`;
export type ColumnId = StaticColumn | PropColumn;
const isPropColumn = (c: string): c is PropColumn => c.startsWith("prop:");
const colOf = (id: ColumnId): { id: ColumnId; label: string; min: number; grow: number } => (isPropColumn(id) ? { id, label: id.slice(5), min: 100, grow: 0.8 } : COLUMNS.find((c) => c.id === id)!);
const DEFAULT_COLUMN_ORDER: readonly StaticColumn[] = COLUMNS.map((c) => c.id);
const DEFAULT_HIDDEN: readonly ColumnId[] = ["added", "folder", "favourite", "width", "height", "canvases"];
/** A column's track in the list's grid: a fixed width, or a share of the room left over (never narrower than its minimum). */
const trackOf = (c: ReturnType<typeof colOf>): string => (c.grow ? `minmax(${c.min}px, ${c.grow}fr)` : `${c.min}px`);



/** The order a column header sorts by (a click), and whether that order is high to low or A to Z, newest first and so on when not reversed. */
const SORT_OF: Record<StaticColumn, { key: SortKey; desc: boolean }> = {
  name: { key: "name", desc: false },
  pixels: { key: "pixels", desc: true },
  type: { key: "type", desc: false },
  size: { key: "size", desc: true },
  used: { key: "uses", desc: true },
  tags: { key: "tags", desc: false },
  added: { key: "newest", desc: true },
  folder: { key: "folder", desc: false },
  favourite: { key: "favourite", desc: true },
  width: { key: "width", desc: true },
  height: { key: "height", desc: true },
  canvases: { key: "canvases", desc: true },
};
/** A column's head in the list. */
const headCell = (c: { id: string; label: string }): string =>
  `<span data-col="${esc(c.id)}" draggable="true" role="columnheader" aria-sort="none" title="Click to sort by ${esc(c.label.toLowerCase())}; drag to move this column">${esc(c.label)}<i class="col-sort" aria-hidden="true"></i><i class="col-resize" data-resize="${esc(c.id)}" title="Drag to resize this column (double-click: its usual width)" aria-hidden="true"></i></span>`;
const sortOfCol = (id: ColumnId): { key: SortKey; desc: boolean } => (isPropColumn(id) ? { key: id, desc: false } : SORT_OF[id]);


export const TYPING = 'input:not([type="checkbox"]):not([type="range"]), textarea, select, [contenteditable="true"]';

/** How many thumbnails a drag from the library shows, stacked. */
const DRAG_STACK = 5;

/** The library sidebar's sections, in their default order (the order can be changed by dragging them). */
const SIDE_SECTIONS = ["folders", "types", "tags", "ctags", "saved"] as const;
/** The details panel's sections, in their default order (moved the same way). */
const DETAIL_SECTIONS = ["file", "organize", "notes", "links", "where"] as const;

/** The library's filters as they are before any is chosen (the reset button goes back to these). */
const NO_FILTERS = { usage: "all", sort: "newest", reversed: false, scope: "all" } as const;

/** The widest a list column can be made by dragging its header's edge. */
const COL_W_MAX = 900;

/** The Libraries embedded in Pins windows, and where the last press was: which Library takes the keys (ADR 0208). */
const libraryRoots = new Set<HTMLElement>();
let lastPress: Element | null = null;
// (a press in a menu or dialog leaves it: a row of a Pins window's menu acts for that window's Library)
// view-state: (which Library the last press was in)
if (typeof window !== "undefined") window.addEventListener("pointerdown", (e) => { const t = e.target as Element | null; if (!t?.closest?.(".pop-menu, dialog")) lastPress = t; }, { capture: true });
/** The Library in use: an embedded one the last press was in, else the main one. */
const libraryInUse = (root: HTMLElement): boolean => (libraryRoots.has(root) ? !!lastPress && root.contains(lastPress) : ![...libraryRoots].some((r) => !!lastPress && r.contains(lastPress)));
/** Whether the Library asks about names other systems refuse by itself (tests turn it on where they check it: `#debug` starts with it off). */
export const nameCheckTesting = { auto: typeof location === "undefined" || !location.hash.includes("debug") };
/** The names left as they are in the name check (`id\nname`): the app does not ask about them again (the command lists them). */
function namesLeft(settings: SettingsStore): string[] {
  try {
    const v = JSON.parse(settings.get("library.namesLeft")) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
/**
 * The Library's commands (ADR 0205), by name: each Library (the Library view, and each Pins window's) gives its own, and the registry has those
 * of the Library in use, under the same ids. So a command acts with the state of the Library it was given from, whichever is in use.
 */
const libraryProviders = new Map<string, Map<HTMLElement, () => Command[]>>();
function provideLibraryCommands(root: HTMLElement, name: string, make: () => Command[]): void {
  let byRoot = libraryProviders.get(name);
  if (!byRoot) {
    const all = (byRoot = new Map());
    libraryProviders.set(name, all);
    commands.setProvider(name, () => {
      const roots = [...all.keys()].filter((r) => r.isConnected);
      const now = roots.find((r) => libraryInUse(r)) ?? roots.find((r) => !libraryRoots.has(r));
      return now ? all.get(now)!() : [];
    });
  }
  byRoot.set(root, make);
}

export function mountAssetsView(root: HTMLElement, session: Session, assets: AssetLibrary, showCanvas: () => void, notices: { subscribe(fn: (text: string) => void): void }, settings: SettingsStore, /** Edit in PhotoCraft (Settings > ArtCraft > PhotoCraft); absent where it is not offered. */ editInPhotoCraft?: (hash: string) => void, /** A second Library in a Pins window (ADR 0208): no details panel, no commands of its own (the main Library's are the app's), its keys only while it is in use. */ opts: { embedded?: boolean } = {}): AssetsView {
  root.innerHTML = `
    <div class="assets-place-zone drop-zone" data-testid="assets-place-zone" hidden>${ICONS.mapPin}<span></span></div>
    <div class="assets-bar" role="toolbar" aria-label="Library">
      <div class="assets-searchbox">
              <input type="search" class="assets-search" data-testid="assets-search" placeholder="Search" title="Search: name, #tag, .png, width>1000…" aria-label="Search the library">
        <button type="button" class="cs-clear" aria-label="Clear the search" title="Clear the search" hidden>${ICONS.x}</button>
        ${saveToggleHtml()}
        ${searchHelpButton()}
        <div class="assets-search-pop" data-testid="assets-search-pop">
          ${searchWaysHtml(["all", "name", "tag"])}
          ${searchHelpLineHtml("Type a name, tag or file type to search the library. / # narrow it to one.")}
          <div class="search-suggest" data-testid="search-suggest" hidden></div>
          <div class="cs-recent" data-testid="search-recent" hidden></div>
          ${searchKeysHtml([["↓", "go to the items"], ["Esc", "close"]])}
        </div>
      </div>
      <span class="assets-sep" role="separator"></span>
      <select data-testid="assets-usage" aria-label="Show">
        <option value="all">All</option><option value="used">In use</option><option value="unused">Unused</option>
      </select>
      <select data-testid="assets-sort" aria-label="Sort by">
        <option value="newest">Newest</option><option value="name">Name A–Z</option><option value="size">Largest</option><option value="uses">Most used</option>
        <option value="pixels">Most pixels</option><option value="type">Type A–Z</option><option value="tags">Tags A–Z</option><option value="folder">Folder A–Z</option><option value="favourite">Favourites</option><option value="width">Widest</option><option value="height">Tallest</option><option value="canvases">Most canvases</option>
      </select>
      <button type="button" class="assets-btn is-icon" data-action="sort-dir" data-testid="assets-sort-dir" aria-pressed="false">${ICONS.arrowUpDown}</button>
      <button type="button" class="assets-btn is-icon is-primary" data-action="reset-filters" data-testid="assets-reset-filters" aria-label="Reset all filters" title="Reset all filters" hidden>${ICONS.funnelX}</button>
      <span class="assets-sep" role="separator"></span>
      <span class="split assets-import"><button type="button" class="assets-btn" data-action="import" data-testid="assets-import">${ICONS.arrowDownToLine}<span>Import</span></button><button type="button" class="assets-btn is-icon" data-action="import-menu" data-testid="assets-import-menu" data-arrow-only aria-haspopup="menu" aria-label="Files or a folder" title="Bring in files, or a folder">${ICONS.chevronDown}</button></span>
      <span class="assets-sep" role="separator"></span>
      <button type="button" class="assets-btn is-icon" data-action="slideshow" data-testid="assets-slideshow" aria-label="Slideshow" title="Play the library, or the items you selected, as a slideshow">${ICONS.play}</button>
      <span class="assets-sep" role="separator"></span>
      <button type="button" class="assets-btn is-icon" data-action="details" aria-pressed="true" aria-label="Details panel" title="Show or hide the details (I)">${ICONS.info}</button>
      <input type="file" multiple hidden data-testid="assets-import-input">
      <input type="file" multiple hidden webkitdirectory data-testid="assets-import-folder-input">
    </div>
    <div class="assets-columns" role="dialog" aria-label="List columns" data-testid="columns-panel" hidden></div>
    <p class="assets-status" role="status" data-testid="assets-status"></p>
    <div class="assets-body">
      <nav class="assets-side" data-testid="assets-side" aria-label="Library"></nav>
      <div class="col-grip" data-grip="side" data-testid="side-grip" role="separator" aria-orientation="vertical" aria-label="Resize the library panel" title="Drag to resize the library panel (double-click to reset)" tabindex="0"></div>
      <div class="assets-main">
        <div class="assets-scroll"><div class="assets-list-head"><span></span>${COLUMNS.map(headCell).join("")}</div><div class="assets-grid" role="list" data-testid="assets-grid"></div></div><div class="assets-trash" data-testid="assets-trash" hidden></div>
        <div class="assets-floats">
        <div class="assets-filtered" data-testid="assets-filtered" role="status" hidden>${ICONS.funnelX}<span class="assets-filtered-text"></span><button type="button" data-action="show-all" data-testid="assets-show-all">Show all items</button><button type="button" data-testid="assets-find-moved" data-command="library.findMoved" title="Reconnect items to files moved outside the app" hidden>Find moved files</button><button type="button" data-testid="assets-remove-missing" data-command="library.removeMissing" title="Remove items whose file is gone" hidden>Remove missing items</button></div>
        <button type="button" class="assets-to-top" data-action="to-top" data-testid="assets-to-top" title="Back to top (Home)" hidden>${ICONS.arrowUpToLine}Back to top</button>
        </div>
        <div class="viewer" data-testid="slide-view" role="region" aria-label="Viewer" tabindex="-1" hidden>
          <div class="viewer-head" data-testid="viewer-head"><button type="button" class="vbtn viewer-back" data-act="close" aria-label="Back to the library" title="Back to the library (Esc)">${ICONS.images}<span>Library</span></button>${opts.embedded ? "" : navButtonsHtml("viewer")}<span class="viewer-crumb" data-testid="viewer-crumb"></span>
          <button type="button" class="vbtn viewer-hide" data-act="bar" aria-label="Hide the controls" title="Hide the controls (F)">${ICONS.chevronsDown}</button>
          <button type="button" class="vbtn viewer-details" data-act="details" aria-pressed="true" aria-label="Details panel" title="Show or hide the details (I)">${ICONS.info}</button></div>
          <div class="viewer-stage"><div class="viewer-picture-tools"><button type="button" class="vbtn viewer-grey" data-act="grey" data-testid="viewer-grey" aria-pressed="false" aria-label="See it in greyscale" title="See it in greyscale, for now: the file stays as it is">${ICONS.eclipse}</button><button type="button" class="vbtn viewer-sample" data-act="sample" data-testid="viewer-sample" aria-label="Sample text" title="Sample text">${ICONS.wholeWord}</button><button type="button" class="vbtn viewer-ground" data-act="ground" aria-label="Background of see-through pictures" title="Background of see-through pictures">${ICONS.sunMoon}</button></div><span class="viewer-progress" hidden></span><div class="viewer-edge is-prev" data-edge="prev" aria-hidden="true"></div><div class="viewer-edge is-next" data-edge="next" aria-hidden="true"></div>
            <figure><div class="viewer-checker" hidden><i></i></div><canvas class="viewer-vec" hidden></canvas><img alt="" draggable="false"><video hidden></video><canvas class="viewer-gif" hidden></canvas><figcaption></figcaption></figure></div>
          <div class="viewer-bar" role="toolbar" aria-label="Viewer controls">
            <div class="viewer-nav">
              <button type="button" class="vbtn" data-act="prev" aria-label="Previous" title="Previous (Left arrow)">${ICONS.chevronLeft}</button>
              <button type="button" class="vbtn" data-act="play" aria-pressed="false" aria-label="Start the slideshow" title="Start the slideshow">${ICONS.presentation}</button>
              <button type="button" class="vbtn" data-act="next" aria-label="Next" title="Next (Right arrow)">${ICONS.chevronRight}</button>
              <span class="viewer-pos"></span>
            </div>
            <div class="viewer-film" role="listbox" aria-label="Library, in this order"></div>
            <div class="viewer-tools">
            <div class="viewer-zoom" role="group" aria-label="Zoom">
              <button type="button" data-zoom="out" aria-label="Zoom out" title="Zoom out (-)">${ICONS.minus}</button>
              <button type="button" data-zoom="reset" class="viewer-zoom-pct" aria-label="Zoom level" title="Fit or 100% (double-click)">Fit</button>
              <button type="button" data-zoom="in" aria-label="Zoom in" title="Zoom in (+)">${ICONS.plus}</button>
            </div>
              <button type="button" class="vbtn" data-act="fullscreen" aria-label="Full screen" title="Full screen">${ICONS.maximize}</button>
              <span class="viewer-quick"><button type="button" class="vbtn" data-act="favorite" aria-pressed="false" aria-label="Favourite" title="Favourite">${ICONS.star}</button>
              <button type="button" class="vbtn is-primary" data-act="place" title="Place on the open canvas">${ICONS.mapPin}<span>Place</span></button></span>
            </div>
          </div>
          <div class="viewer-handle" hidden>
            <button type="button" class="vbtn" data-act="play" aria-label="Pause the slideshow" title="Pause the slideshow">${ICONS.pause}</button>
          </div>
        </div>
      </div>
      <div class="col-grip" data-grip="insp" data-testid="insp-grip" role="separator" aria-orientation="vertical" aria-label="Resize the details panel" title="Drag to resize the details panel (double-click to reset)" tabindex="0"></div>
      <div class="sheet-grip" data-testid="sheet-grip" role="separator" aria-orientation="horizontal" aria-label="Resize the details panel" title="Drag to resize the details (double-click to reset)" tabindex="0"><span></span></div>
      <aside class="asset-inspector" data-testid="asset-inspector" aria-label="Details" hidden></aside>
      <datalist id="field-value-suggest" data-testid="field-value-suggest"></datalist>
    </div>
    ${viewStatusBarHtml({ label: "View of the library", testid: "assets-statusbar", cls: "assets-statusbar", readoutCls: "assets-readout", controlsCls: "assets-controls", readout: `
        <span class="assets-hidden-bar" data-testid="hidden-mode-bar" role="status" title="Hidden mode" hidden>${ICONS.eyeClosed}<span class="assets-hidden-label">Hidden mode</span><button type="button" data-action="hidden-stay" data-testid="hidden-mode-stay" aria-pressed="false" aria-label="Stay hidden outside" title="Stay in hidden mode">${ICONS.pin}</button><button type="button" data-action="exit-hidden" data-testid="hidden-mode-exit" aria-label="Exit hidden mode" title="Exit hidden mode (stays unlocked)">${ICONS.logOut}Exit</button><button type="button" data-action="lock-hidden" data-testid="hidden-mode-lock" aria-label="Lock the hidden items" title="Lock hidden items" hidden>${ICONS.lockKeyhole}Lock</button></span>
        <span class="assets-count" data-testid="assets-count"></span>
        <span class="assets-picked" data-testid="assets-picked" hidden></span>
        <span class="assets-total" data-testid="assets-total"></span>
`, controls: `
        <button type="button" data-action="columns" data-testid="assets-columns" aria-haspopup="dialog" aria-expanded="false" aria-label="List columns" title="Choose and arrange the columns of the list">${ICONS.columns3}</button>
        <button type="button" data-layout="grid" aria-pressed="true" aria-label="Thumbnails" title="Thumbnails">${ICONS.layoutGrid}</button>
        <button type="button" data-layout="list" aria-pressed="false" aria-label="List" title="List">${ICONS.layoutList}</button>
        <span class="hud-sep assets-size-sep" role="separator"></span>
        <label class="assets-size" title="Thumbnail size">${ICONS.moveDiagonal}<input type="range" min="96" max="240" step="24" value="144" aria-label="Thumbnail size"></label>
        <span class="hud-sep" role="separator"></span>
        <button type="button" data-action="reload-library" data-testid="assets-reload" aria-label="Reload the library" title="Reload the library">${ICONS.reloadLibrary}</button>
` })}
    <div class="place-menu" role="menu" aria-label="Place on" data-testid="place-menu" hidden></div>`;
  const body = root.querySelector<HTMLElement>(".assets-body")!;
  const viewer = root.querySelector<HTMLElement>(".viewer")!;
  const film = root.querySelector<HTMLElement>(".viewer-film")!;
  const grid = root.querySelector<HTMLElement>(".assets-grid")!;
  const trashBox = root.querySelector<HTMLElement>(".assets-trash")!;
  let trashCount = 0;
  const trashSync = (): FolderSync | undefined => session.storage?.folderSync ?? undefined;
  const trashView = mountTrashView({
    box: trashBox,
    details: root.querySelector<HTMLElement>(".asset-inspector")!,
    list: () => trashSync()?.trashList(hiddenMode) ?? Promise.resolve([]),
    read: (path) => trashSync()?.trashRead(path) ?? Promise.resolve(null),
    // (the library's own thumbnail of the file, as for an item: the same code for every kind; a picture it cannot shrink, an SVG, as it is)
    picture: async (path, name) => {
      const blob = await (trashSync()?.trashRead(path) ?? Promise.resolve(null));
      if (!blob) return null;
      const rec = { hash: path, name, type: typeOfName(name), blob, size: blob.size, pixelW: 0, pixelH: 0 } as unknown as AssetRecord;
      const t = await makeThumb(rec).catch(() => null);
      return t?.blob ?? (/\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(name) ? blob : null);
    },
    restore: (path) => trashSync()!.trashRestore(path),
    erase: (path) => trashSync()!.trashErase(path),
    say: (m) => {
      session.editor.message = m;
      session.editor.changed();
    },
    counted: (n, bytes) => {
      if (TRASH_WORD.test(search.value)) {
        count.textContent = `${plural(n, "file")} in the trash`;
        total.textContent = `${fmtBytes(bytes)} in all`;
        totalOf = null;
      }
      if (n === trashCount) return;
      trashCount = n;
      renderSide();
    },
    readOnly: () => session.readOnly,
    tile: (name) => fileTile({ name, type: "" }),
  });
  const inspector = root.querySelector<HTMLElement>(".asset-inspector")!;
  const inspectorHome = { parent: inspector.parentElement!, next: inspector.nextSibling };
  /** The file open on a canvas whose panel holds the details now (detailsIn), else null. */
  /**
   * Before items leave what is shown (hidden, a folder hidden): what shows one of them now, the viewer or its file's panel on a canvas,
   * is left first, as its × does: an open note asks about its changes, so nothing unsaved stays on screen editing a hidden file. Whether
   * it was left (Cancel keeps it, and the items stay as they are).
   */
  const leaveOpen = async (shows: (hash: string) => boolean): Promise<boolean> => {
    if (elsewhere?.leave && shows(elsewhere.hash) && !(await elsewhere.leave())) return false;
    if (!viewer.hidden && vw.slideHash && shows(vw.slideHash)) {
      if (!(await vw.leaveNote())) return false;
      vw.closeSlide();
    }
    return true;
  };
  /** An item's newest version: a note left by leaveOpen may have been saved meanwhile, a new version under a new hash. */
  const latest = (hash: string): string => {
    let h = hash;
    for (let i = 0; i < 20 && vw.versionOf.has(h); i++) h = vw.versionOf.get(h)!;
    return h;
  };
  let elsewhere: ElsewhereView | null = null;
  // view-state: (the body says whether the details panel shows, `has-inspector`, for its rules: a class, kept with the panel's own
  // hidden attribute whatever shows or hides it, where a selector asking the body about the panel restyled the whole grid at each change)
  const markInspector = (): void => void body.classList.toggle("has-inspector", !inspector.hidden);
  new MutationObserver(markInspector).observe(inspector, { attributes: true, attributeFilter: ["hidden"] });
  markInspector();
  // view-state: (a details section whose parts are all hidden, or that has none, is marked `is-empty` and leaves no gap: the details panel is
  // a small tree, watched for what is shown or hidden in it, as its parts arrive one by one)
  const markSections = (): void => { for (const sec of pqa<HTMLElement>(".asset-dsec")) sec.classList.toggle("is-empty", ![...sec.children].some((c) => !(c as HTMLElement).hidden)); };
  new MutationObserver(markSections).observe(inspector, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
  // The Details fold stays open (or closed) as you left it when you go to another item; only you close it.
  let detailsOpen = false;
  // Read from the fold itself just before the panel is drawn again (its `toggle` event comes a task later, after a quick pick of another item has already replaced it).
  // The details panel, and its Properties when they are shown at the top of the open note (Settings: notes.propertiesInNote): the
  // section is the panel's own, moved there, so its listeners and look-ups reach it in both places (one form, not a copy).
  // (the note the details are beside: one open in another view, else the library's viewer's)
  /** The file open now with this hash, where the details' actions (bookmarks, footnotes) reach it: in another view, else the library's viewer. */
  const openOf = (hash: string | undefined): ElsewhereView | null => (!hash ? null : elsewhere?.hash === hash ? elsewhere : vw.note?.hash === hash ? vw.note : null);
  const noteTop = (): { hash: string; slot: HTMLElement } | null => {
    const o = elsewhere ?? vw.note;
    return o?.propsSlot ? { hash: o.hash, slot: o.propsSlot } : null;
  };
  const propsSlot = (): HTMLElement | null => (settings.get("notes.propertiesInNote") ? (noteTop()?.slot ?? null) : null);
  const panelRoots = (): HTMLElement[] => {
    const slot = propsSlot();
    return slot?.isConnected && slot.firstElementChild ? [inspector, slot] : [inspector];
  };
  function pq<T extends Element>(sel: string): T | null {
    for (const r of panelRoots()) {
      const x = r.querySelector<T>(sel);
      if (x) return x;
    }
    return null;
  }
  const pqa = <T extends Element>(sel: string): T[] => panelRoots().flatMap((r) => [...r.querySelectorAll<T>(sel)]);
  const pcontains = (n: Node | null): boolean => panelRoots().some((r) => r.contains(n));
  const panelListeners: Array<[string, EventListener]> = [];
  const boundSlots = new WeakSet<HTMLElement>();
  const onPanel = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void): void => {
    // commands: (the helper that adds the details' listeners: each one given, onPanel(…), says what it runs where it is written)
    inspector.addEventListener(type, fn);
    panelListeners.push([type, fn as EventListener]);
  };
  /** The Properties section into the open note's top, or back (an empty top), after each drawing of the details. */
  const placeProps = (hash: string | null): void => {
    const top = noteTop();
    if (!top) return;
    const slot = top.slot;
    const sec = settings.get("notes.propertiesInNote") && hash && top.hash === hash ? inspector.querySelector<HTMLElement>('[data-dsec="notes"]') : null;
    if (sec && !boundSlots.has(slot)) {
      boundSlots.add(slot);
      // commands: (the same listeners again, on the note's top: onPanel)
      for (const [type, fn] of panelListeners) slot.addEventListener(type, fn);
    }
    slot.replaceChildren(...(sec ? [sec] : []));
  };
  const keepDetails = (): void => {
    const d = pq<HTMLDetailsElement>("details[data-metadata]");
    if (d) detailsOpen = d.open;
  };
  const status = root.querySelector<HTMLElement>(".assets-status")!;
  const count = root.querySelector<HTMLElement>(".assets-count")!;
  const total = root.querySelector<HTMLElement>(".assets-total")!;
  const pickedOut = root.querySelector<HTMLElement>(".assets-picked")!;
  /** The listing (or the page-at-a-time list) whose total size the status bar shows (worked out again only for a new one). */
  let totalOf: { of: unknown; n: number; bytes: number } | null = null;
  /** The status bar: how many are picked and their size. */
  const showPicked = (): void => {
    pickedOut.hidden = picked.size === 0;
    if (!picked.size) return;
    // (listed a page at a time, a big selection says how many only: its sizes would be fetched first)
    if (pagesNow() && picked.size > 5000) return void (pickedOut.textContent = `${picked.size} selected`);
    if (pagesNow()) want(picked);
    const bytes = [...picked].reduce((n, h) => n + (entryOf(h)?.size ?? 0), 0);
    pickedOut.textContent = `${picked.size} selected, ${fmtBytes(bytes)}`;
  };
  const search = root.querySelector<HTMLInputElement>(".assets-search")!;
  wireSearchHelp(root.querySelector<HTMLElement>(".search-help-btn")!, search, "Type the operators in capitals.", LIBRARY_ROWS);
  const usageSel = root.querySelector<HTMLSelectElement>('[data-testid="assets-usage"]')!;
  const sortSel = root.querySelector<HTMLSelectElement>('[data-testid="assets-sort"]')!;
  const sortDirBtn = root.querySelector<HTMLButtonElement>('[data-testid="assets-sort-dir"]')!;
  const resetFiltersBtn = root.querySelector<HTMLButtonElement>('[data-testid="assets-reset-filters"]')!;
  const filteredChip = root.querySelector<HTMLElement>('[data-testid="assets-filtered"]')!;
  const filteredText = filteredChip.querySelector<HTMLElement>(".assets-filtered-text")!;
  const removeMissingBtn = filteredChip.querySelector<HTMLButtonElement>('[data-testid="assets-remove-missing"]')!;
  const findMovedBtn = filteredChip.querySelector<HTMLButtonElement>('[data-testid="assets-find-moved"]')!;
  /** Sort order reversed from its usual one (newest, A to Z, largest and most used first). */
  let reversed = false;
  const SORT_LABEL: Record<Exclude<SortKey, PropColumn>, [usual: string, reversed: string]> = {
    newest: ["Newest", "Oldest"],
    name: ["Name A–Z", "Name Z–A"],
    size: ["Largest", "Smallest"],
    uses: ["Most used", "Least used"],
    pixels: ["Most pixels", "Fewest pixels"],
    type: ["Type A–Z", "Type Z–A"],
    tags: ["Tags A–Z", "Tags Z–A"],
    folder: ["Folder A–Z", "Folder Z–A"],
    favourite: ["Favourites", "Favourites last"],
    width: ["Widest", "Narrowest"],
    height: ["Tallest", "Shortest"],
    canvases: ["Most canvases", "Fewest canvases"],
  };
  /** The order named in words, on the choice and on the button, so the direction is never a guess. */
  const sortLabel = (key: string): [string, string] => (isPropColumn(key) ? [`${key.slice(5)}: low to high`, `${key.slice(5)}: high to low`] : SORT_LABEL[key as keyof typeof SORT_LABEL]);
  const showSort = (): void => {
    for (const o of sortSel.options) o.textContent = sortLabel(o.value)[reversed ? 1 : 0];
    const now = sortLabel(sortSel.value)[reversed ? 1 : 0];
    const other = sortLabel(sortSel.value)[reversed ? 0 : 1];
    sortDirBtn.setAttribute("aria-pressed", String(reversed));
    sortDirBtn.setAttribute("aria-label", `Sorted: ${now}. Reverse the order`);
    sortDirBtn.title = `Sorted: ${now}. Click for ${other}.`;
    // The list's headers show the sorted column and its direction, like a table's.
    for (const h of root.querySelectorAll<HTMLElement>(".assets-list-head [data-col]")) {
      const o = sortOfCol(h.dataset["col"] as ColumnId);
      const on = o.key === sortSel.value;
      const down = o.desc !== reversed;
      h.setAttribute("aria-sort", on ? (down ? "descending" : "ascending") : "none");
      h.classList.toggle("is-sorted", on);
      h.querySelector<HTMLElement>(".col-sort")!.textContent = on ? (down ? "↓" : "↑") : "";
    }
  };
  showSort();
  const sizeInput = root.querySelector<HTMLInputElement>(".assets-size input")!;
  /** One slider for both layouts, each with its own size: the grid's row height, or the list's rows and thumbnails (at its left end, the list's usual rows). */
  const applyThumbSize = (): void => {
    sizeInput.value = String(ui.layout === "list" ? ui.listThumb : (ui.thumb ?? 144));
    if (ui.thumb) grid.style.setProperty("--thumb", `${ui.thumb}px`);
    const row = Math.round(ui.listThumb * 0.48);
    grid.style.setProperty("--list-row", `${row}px`);
    body.style.setProperty("--list-thumb-h", `${row - 8}px`);
    body.style.setProperty("--list-thumb-w", `${Math.round(row * 1.22)}px`);
  };
  const fileInput = root.querySelector<HTMLInputElement>('[data-testid="assets-import-input"]')!;
  const importBtn = root.querySelector<HTMLButtonElement>('[data-action="import"]')!;
  // The Library bar's buttons and the command each runs (ADR 0205); sorting, the layout and the sidebar's sections only change what is shown.
  markCommands(root, [['[data-action="import"]', "library.import"], ['[data-action="slideshow"]', "library.slideshowShown"], ['.assets-bar [data-action="details"]', "library.details"], ['[data-action="reload-library"]', "library.reload"], ['[data-action="exit-hidden"]', "hidden.exit"], ['[data-action="lock-hidden"]', "hidden.lock"], ['[data-action="hidden-stay"]', "hidden.stay"]]);
  for (const el of root.querySelectorAll<HTMLElement>('[data-action="sort-dir"], [data-action="reset-filters"], [data-action="show-all"], [data-action="to-top"], [data-action="columns"], .assets-controls [data-layout]')) el.dataset["viewState"] = "";
  const side = root.querySelector<HTMLElement>(".assets-side")!;
  // view-state: (a row the pointer or the keys come to places its Pin and More just before its marks, branch and count: their width,
  // measured once as it is entered, `--end-w`)
  const placeRowActions = (e: Event): void => {
    const row = (e.target as Element | null)?.closest?.<HTMLElement>(".side-row.tree-row.has-more");
    const end = row?.querySelector(".side-item")?.querySelector(":scope > :is(.side-pinned, .side-kids, .side-n)");
    if (row) row.style.setProperty("--end-w", `${end ? Math.round(row.getBoundingClientRect().right - end.getBoundingClientRect().left) : 0}px`);
  };
  side.addEventListener("pointerover", placeRowActions);
  side.addEventListener("focusin", placeRowActions);

  // What the user chose to hide (the details panel, the viewer's controls) is remembered on this device.
  const UI_KEY = "canvast.assets.ui";
  /** The sidebar lent to another view (lendSide): the Notes view's. */
  let sideLent = false;
  /** The sidebar's own look (its sections folded, folders and tags opened, sorts, lists shown whole, order): the library's, and a second one for the Notes view, apart. */
  type SideUi = { closed: string[]; folded: string[]; opened: string[]; expanded: string[]; tagsInline: boolean; sideSort: Record<keyof typeof SIDE_SORTS, SideSort>; sections: string[] };
  function freshSideUi(): SideUi {
    return { closed: [], folded: [], opened: [], expanded: [], tagsInline: false, sideSort: { folders: "az", tag: "az", ctag: "az", types: "many", saved: "own" }, sections: [...SIDE_SECTIONS] };
  }
  /** What was stored of a sidebar's look, checked, onto it. */
  const takeSideUi = (saved: Partial<SideUi>, into: SideUi): void => {
    if (Array.isArray(saved.closed)) into.closed = saved.closed.filter((c) => typeof c === "string").slice(0, 8);
    if (Array.isArray(saved.folded)) into.folded = saved.folded.filter((c) => typeof c === "string").slice(0, 20000);
    if (Array.isArray(saved.opened)) into.opened = saved.opened.filter((c) => typeof c === "string").slice(0, 20000);
    if (typeof saved.tagsInline === "boolean") into.tagsInline = saved.tagsInline;
    for (const id of Object.keys(SIDE_SORTS) as Array<keyof typeof SIDE_SORTS>) {
      const way = saved.sideSort?.[id];
      if (way && (SIDE_SORTS[id] as readonly SideSort[]).includes(way)) into.sideSort[id] = way;
    }
    if (Array.isArray(saved.expanded)) into.expanded = saved.expanded.filter((c) => typeof c === "string").slice(0, 8);
    if (Array.isArray(saved.sections)) into.sections = sectionOrder(saved.sections, SIDE_SECTIONS);
  };
  const ui: { details: boolean; bar: boolean; layout: "grid" | "list"; order: ColumnId[]; hidden: ColumnId[]; closed: string[]; folded: string[]; opened: string[]; chooser: ChooserView; tagsInline: boolean; sideSort: Record<keyof typeof SIDE_SORTS, SideSort>; pinned: string[]; expanded: string[]; sections: string[]; detailSections: string[]; views: Record<string, SavedLook>; filters: { usage: string; sort: string; reversed: boolean; scope: string }; colW: Partial<Record<ColumnId, number>>; thumb: number | null; listThumb: number; fontSample: number; fontTry: string; sheetH: number | null; sideW: number | null; inspW: number | null; notesSide: SideUi } = { details: true, bar: true, layout: "grid", order: [...DEFAULT_COLUMN_ORDER], hidden: [...DEFAULT_HIDDEN], closed: [], folded: [], opened: [], chooser: "tree", tagsInline: false, sideSort: { folders: "az", tag: "az", ctag: "az", types: "many", saved: "own" }, pinned: [], expanded: [], sections: [...SIDE_SECTIONS], detailSections: [...DETAIL_SECTIONS], views: {}, filters: { ...NO_FILTERS }, colW: {}, thumb: null, listThumb: 96, fontSample: 0, fontTry: "", sheetH: null, sideW: null, inspW: null, notesSide: freshSideUi() };
  /** What was stored, checked, onto `ui`: only the keys it has (at the start, all; later, what another page changed: see the storage listener). */
  const takeSaved = (saved: Partial<typeof ui>): void => {
    if (typeof saved.details === "boolean") ui.details = saved.details;
    if (typeof saved.bar === "boolean") ui.bar = saved.bar;
    if (saved.layout === "grid" || saved.layout === "list") ui.layout = saved.layout;
    // The combined "Type and size" column became two (Type, Size): where it was, they are, shown if it was shown.
    const hadKind = Array.isArray(saved.order) && (saved.order as string[]).includes("kind");
    if (hadKind) {
      (saved as { order: string[] }).order = (saved.order as string[]).flatMap((c) => (c === "kind" ? ["type", "size"] : [c]));
      if (Array.isArray(saved.hidden)) {
        const kindHidden = (saved.hidden as string[]).includes("kind");
        (saved as { hidden: string[] }).hidden = (saved.hidden as string[]).filter((c) => c !== "kind" && c !== "type" && c !== "size").concat(kindHidden ? ["type", "size"] : []);
      }
    }
    const known = new Set<string>(DEFAULT_COLUMN_ORDER);
    if (Array.isArray(saved.order)) {
      const order = saved.order.filter((c, i, a) => (known.has(c) || isPropColumn(c)) && a.indexOf(c) === i);
      ui.order = [...order, ...DEFAULT_COLUMN_ORDER.filter((c) => !order.includes(c))];
    }
    if (typeof saved.sideW === "number" && saved.sideW >= SIDE_W.min && saved.sideW <= SIDE_W.max) ui.sideW = saved.sideW;
    if (typeof saved.inspW === "number" && saved.inspW >= INSP_W.min && saved.inspW <= INSP_W.max) ui.inspW = saved.inspW;
    if (typeof saved.sheetH === "number" && saved.sheetH >= 120 && saved.sheetH <= 2000) ui.sheetH = saved.sheetH;
    takeSideUi(saved, ui);
    if (saved.notesSide && typeof saved.notesSide === "object") takeSideUi(saved.notesSide, ui.notesSide);
    if (saved.chooser === "inline" || saved.chooser === "tree") ui.chooser = saved.chooser;
    if (Array.isArray(saved.pinned)) ui.pinned = saved.pinned.filter((c) => typeof c === "string").slice(0, 2000); // (where pins were kept before 0.54.47: taken once, below)
    if (saved.colW && typeof saved.colW === "object") {
      for (const c of ui.order.map(colOf)) {
        const w = (saved.colW as Record<string, unknown>)[c.id];
        if (typeof w === "number" && w >= c.min && w <= COL_W_MAX) ui.colW[c.id] = Math.round(w);
      }
    }
    if (typeof saved.thumb === "number" && saved.thumb >= 96 && saved.thumb <= 240) ui.thumb = saved.thumb;
    if (typeof saved.fontSample === "number" && FONT_SAMPLES[saved.fontSample]) ui.fontSample = saved.fontSample;
    if (typeof saved.fontTry === "string") ui.fontTry = saved.fontTry;
    if (typeof saved.listThumb === "number" && saved.listThumb >= 96 && saved.listThumb <= 240) ui.listThumb = saved.listThumb;
    if (saved.filters && typeof saved.filters === "object") {
      const f = saved.filters as Partial<typeof ui.filters>;
      ui.filters = { usage: typeof f.usage === "string" ? f.usage : "all", sort: typeof f.sort === "string" ? f.sort : "newest", reversed: f.reversed === true, scope: typeof f.scope === "string" ? f.scope : "all" };
    }
    if (saved.views && typeof saved.views === "object") ui.views = saved.views;
    if (Array.isArray(saved.detailSections)) ui.detailSections = sectionOrder(saved.detailSections, DETAIL_SECTIONS);
    if (Array.isArray(saved.hidden)) {
      ui.hidden = saved.hidden.filter((c) => known.has(c) && c !== "name");
      // Columns added after these choices were saved start hidden.
      const had = new Set(Array.isArray(saved.order) ? saved.order : DEFAULT_COLUMN_ORDER);
      for (const c of DEFAULT_HIDDEN) if (!had.has(c) && !ui.hidden.includes(c)) ui.hidden.push(c);
    }
  };
  try {
    takeSaved(JSON.parse(localStorage.getItem(UI_KEY) ?? "{}") as Partial<typeof ui>);
  } catch {
    // unreadable: shown
  }
  // (a Pins window's Library is a small grid of a folder's pictures: cards, the smallest, no details; whatever the Library view uses)
  if (opts.embedded) Object.assign(ui, { layout: "grid", details: false, thumb: 96, filters: { ...ui.filters, usage: "all" } });
  /**
   * Whether a tree's row is open. Folders start folded and open as you open them, remembered (`ui.opened`, B35: a library of many
   * subfolders opened slowly with all of them open); a tag tree's rows start open and fold as you fold them (`ui.folded`).
   */
  const isTagKey = (k: string): boolean => /^c?tag:/.test(k);
  /** The sidebar's look in use: the Notes view's own while it is lent there. */
  const su = (): SideUi => (sideLent ? ui.notesSide : ui);
  const isOpen = (k: string): boolean => (isTagKey(k) ? !su().folded.includes(k) : su().opened.includes(k));
  const setOpen = (k: string, open: boolean): void => {
    if (isTagKey(k)) su().folded = open ? su().folded.filter((x) => x !== k) : [...su().folded.filter((x) => x !== k), k];
    else su().opened = open ? [...su().opened.filter((x) => x !== k), k] : su().opened.filter((x) => x !== k);
  };
  // (the kept filters: an option the menus do not have any more is not taken)
  if ([...usageSel.options].some((o) => o.value === ui.filters.usage)) usageSel.value = ui.filters.usage;
  /** The sort menu's properties: those in the library, those shown as columns, and the one sorted by. */
  const sortProps = (keys: readonly string[]): void => {
    const wanted = [...new Set([...keys.map((k) => `prop:${k}`), ...ui.order.filter(isPropColumn), ...(isPropColumn(sortSel.value) ? [sortSel.value] : []), ...(isPropColumn(ui.filters.sort) ? [ui.filters.sort] : [])])];
    let group = sortSel.querySelector("optgroup");
    if (!wanted.length) return void group?.remove();
    if (!group) {
      group = document.createElement("optgroup");
      group.label = "Properties";
      sortSel.append(group);
    }
    const now = sortSel.value;
    group.replaceChildren(...wanted.map((v) => Object.assign(document.createElement("option"), { value: v, textContent: sortLabel(v)[reversed ? 1 : 0] })));
    sortSel.value = now;
  };
  sortProps([]);
  if ([...sortSel.options].some((o) => o.value === ui.filters.sort)) sortSel.value = ui.filters.sort;
  reversed = ui.filters.reversed;
  showSort();
  const saveUi = (): void => {
    if (opts.embedded) return; // (a Pins window's Library keeps its folder and its look to itself: the Library view's stay as they are)
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(ui));
      localWrote("canvast.assets.ui"); // (and a copy in the workspace's database: local-copy.ts)
    } catch {
      // blocked: kept for this session
    }
  };
  /** With the viewer open the page is only the picture and its own bar: the view tabs, the workspace menu and the Settings button are away (styles.css). */
  const syncViewing = (): void => {
    if (opts.embedded) return; // (a Pins window's viewer is in its window: the page's tabs and Settings stay)
    document.body.toggleAttribute("data-viewing", visible && !viewer.hidden);
  };
  const listHead = root.querySelector<HTMLElement>(".assets-list-head")!;
  /** Lays the grid out again (set once the grid is made, below). */
  let onLayoutChange = (): void => undefined;
  const applyUi = (): void => {
    body.classList.toggle("no-details", !ui.details);
    viewer.classList.toggle("no-bar", !ui.bar);
    root.classList.toggle("no-controls", !ui.bar);
    syncViewing();
    body.classList.toggle("is-list", ui.layout === "list");
    applyThumbSize();
    root.classList.toggle("is-list", ui.layout === "list");
    for (const b of root.querySelectorAll<HTMLElement>("[data-layout]")) b.setAttribute("aria-pressed", String(b.dataset["layout"] === ui.layout));
    // The list's columns: their order (CSS `order`), which are shown, and the grid they sit on.
    const shown = ui.order.filter((c) => !ui.hidden.includes(c));
    ui.order.forEach((c, i) => body.style.setProperty(`--o-${c}`, String(i + 1)));
    for (const c of DEFAULT_COLUMN_ORDER) body.classList.toggle(`hide-${c}`, ui.hidden.includes(c));
    // (a column of a property has no name in the style sheet: its head and its cells take their place from a number)
    const props = ui.order.filter(isPropColumn);
    for (const h of listHead.querySelectorAll<HTMLElement>('[data-col^="prop:"]')) if (!props.includes(h.dataset["col"] as PropColumn)) h.remove();
    props.forEach((c, i) => {
      body.style.setProperty(`--o-p${i}`, String(ui.order.indexOf(c) + 1));
      let h = [...listHead.querySelectorAll<HTMLElement>('[data-col^="prop:"]')].find((x) => x.dataset["col"] === c);
      if (!h) {
        listHead.insertAdjacentHTML("beforeend", headCell(colOf(c)));
        h = listHead.lastElementChild as HTMLElement;
      }
      h.style.order = `var(--o-p${i})`;
    });
    // (a column resized by its header's edge keeps that width; the others share the room as usual)
    body.style.setProperty("--cols", ["var(--list-thumb-w, 56px)", ...shown.map((c) => (ui.colW[c] ? `${ui.colW[c]}px` : trackOf(colOf(c))))].join(" "));
    // The list never squeezes a column below its minimum: when the window is narrower it scrolls sideways instead.
    // (every track as it is drawn, with the row's gaps and paddings: anything less and the last column is cut with empty room after the row)
    body.style.setProperty("--list-min", `calc(var(--list-thumb-w, 56px) + ${shown.reduce((n, c) => n + (ui.colW[c] ?? colOf(c).min), 0)}px + ${shown.length} * var(--s-6) + var(--s-13) + var(--s-4))`);
    if (ui.sheetH) body.style.setProperty("--sheet-h", `${ui.sheetH}px`);
    else body.style.removeProperty("--sheet-h");
    for (const [cls, prop, w] of [["has-side-w", "--side-w", ui.sideW], ["has-insp-w", "--insp-w", ui.inspW]] as const) {
      body.classList.toggle(cls, w !== null);
      if (w !== null) body.style.setProperty(prop, `${w}px`);
      else body.style.removeProperty(prop);
    }
    viewer.querySelector<HTMLElement>(".viewer-handle")!.hidden = ui.bar;
    // One button hides and shows the controls (beside the details button): it says which it does now.
    const barBtn = viewer.querySelector<HTMLElement>(".viewer-hide")!;
    const barWord = ui.bar ? "Hide the controls" : "Show the controls";
    barBtn.setAttribute("aria-label", barWord);
    barBtn.title = `${barWord} (F)`;
    barBtn.innerHTML = ui.bar ? ICONS.chevronsDown : ICONS.chevronsUp;
    for (const b of root.querySelectorAll<HTMLElement>('[data-act="details"], [data-action="details"]')) b.setAttribute("aria-pressed", String(ui.details));
    onLayoutChange();
  };
  let visible = false;
  const embedded = !!opts.embedded;
  root.classList.add("library-view"); // (its look: the Library view's and a Pins window's, one set of rules)
  root.classList.toggle("is-embedded", embedded);
  if (embedded) libraryRoots.add(root);
  /** This Library is the one in use: the last press was in it (an embedded one), or in no embedded one (the main Library). Its keys only then. */
  const mine = (): boolean => libraryInUse(root);
  applyUi();
  let listing: CatalogListing | null = null;
  /** How many times the library was read (a light reading changes the listing in place: what is worked out from it is worked out again). */
  let listingRead = 0;
  // ---- the desktop app lists a page at a time (`CatalogStore.pages`): the library is never in the page whole. `listing.entries` is
  // then empty; what is listed is the last query's order, and an item's details are fetched when it is drawn (or acted on).
  type Listed = CatalogListing["entries"][number];
  let paged: { key: string; hashes: string; ratios: Float32Array; total: number; bytes: number } | null = null;
  let pagedCounts: Awaited<ReturnType<LibraryPages["counts"]>> | null = null;
  let pagedFieldKeys: string[] = [];
  let usageMap = new Map<string, { instances: number; canvases: Set<string> }>();
  const pagedCache = new Map<string, Listed>();
  /** Whether this library is listed a page at a time: a big one, in the desktop app (decided at each read of the library). */
  let pagedMode = false;
  /** The property names the library uses. */
  const fieldKeysNow = (): string[] => (pagesNow() ? pagedFieldKeys : [...new Set((listing?.entries ?? []).filter((x) => meta(x).hidden === hiddenMode).flatMap((x) => meta(x).fields.map((f) => f.key)))].filter(Boolean).sort((a, b) => a.localeCompare(b)));
  const pagesNow = (): LibraryPages | null => (pagedMode ? (session.catalog?.pages ?? null) : null);
  const withUsage = (e: CatalogEntry & { present: boolean }): Listed => {
    const u = usageMap.get(e.hash);
    return { ...e, instances: u?.instances ?? 0, canvases: u?.canvases.size ?? 0, canvasIds: u ? [...u.canvases] : [] };
  };
  /** Fetch the details of these items (the ones not fetched yet), then draw again what shows them. */
  let wanted = new Set<string>();
  let wantTimer = 0;
  const want = (hashes: Iterable<string>): void => {
    for (const h of hashes) if (!pagedCache.has(h)) wanted.add(h);
    if (wanted.size && !wantTimer) wantTimer = window.setTimeout(() => void fetchWanted(), 0);
  };
  const fetchWanted = async (): Promise<void> => {
    wantTimer = 0;
    const pages = pagesNow();
    const ask = [...wanted];
    wanted = new Set();
    if (!pages || !ask.length) return;
    for (let at = 0; at < ask.length; at += 2000) for (const e of await pages.listed(ask.slice(at, at + 2000))) pagedCache.set(e.hash, withUsage(e));
    windowGrid(true);
    vw.windowFilm(true);
    showPicked();
    if (selected && ask.includes(selected)) renderInspector();
  };
  /** The details of these items, fetched first where needed (before acting on many picked ones). */
  const ensure = async (hashes: readonly string[]): Promise<void> => {
    const pages = pagesNow();
    const ask = pages ? hashes.filter((h) => !pagedCache.has(h)) : [];
    for (let at = 0; at < ask.length; at += 2000) for (const e of await pages!.listed(ask.slice(at, at + 2000))) pagedCache.set(e.hash, withUsage(e));
  };
  /** The asset the details describe (the last one picked), and every asset picked: a click picks one, Ctrl or Cmd adds or removes, Shift takes a range, a checkbox adds or removes. */
  let selected: string | null = null;
  const picked = new Set<string>();
  let anchor: string | null = null;
  /** Picking several: once a checkbox, Ctrl, Shift or Ctrl+A started it, a tap adds or removes (a plain mouse click picks one alone). */
  let selecting = false;
  /** Select several (a card's menu): every tap or click adds a card or takes it away, until nothing is selected or Esc. */
  let severalOn = false;
  let places: AssetPlace[] = [];
  let generation = 0;
  /** What being put in a place of the sidebar changes on an item. */
  const scopeChange = (k: string, label: string): MetaChange => (k.startsWith("folder:") ? { addFolders: scopeFolders(k).slice(0, 1) } : k === "unfiled" ? { clearFolder: true } : k === "favorites" ? { favorite: true } : { addTags: [label] });
  /** Sidebar scope: "all", "favorites", "unfiled", "missing", "folder:<id>" or "tag:<lowercased tag>". */
  let scope = ui.filters.scope === "hidden" ? "all" : ui.filters.scope; // (the filters are kept with the library's layout: a restart opens the library as it was left)
  /** The folder clicked last in the sidebar, where a Shift+click's run of folders starts. */
  let lastFolder = "";
  /** Every folder the scope shows: each folder chosen and every folder under it. */
  const scopeSubtree = (folders: readonly AssetFolder[]): Set<string> => {
    const out = new Set<string>();
    for (const id of scopeFolders(scope)) for (const f of folderSubtree(folders, id)) out.add(f);
    return out;
  };
  /**
   * Custom thumbnail of `hashes` (their own category: uploaded once, chosen again from Thumbnails; or a picture of the library; or their
   * own again). Normal mode sees and makes normal ones only; hidden mode sees both, and what it uploads is kept as a hidden one.
   */
  const chooseThumbnail = async (anchor: HTMLElement, hashes: readonly string[]): Promise<void> => {
    const store = session.storage?.customThumbs;
    if (!hashes.length || !store) return;
    // A picture pasted while the dialog is open (Ctrl+V) is taken at once, as an upload.
    let pasted: File | null = null;
    const onPaste = (e: ClipboardEvent): void => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      e.stopPropagation(); // (not also imported into the library, as a paste elsewhere is)
      pasted = file;
      document.querySelector<HTMLDialogElement>('dialog[data-testid="choose-dialog"]')?.close();
    };
    // view-state: (a dialog's own: its answer goes to the command that opened it)
    document.addEventListener("paste", onPaste, true);
    const how = await chooseDialog({
      title: hashes.length === 1 ? "Choose a thumbnail" : `Choose a thumbnail for ${hashes.length} items`,
      lines: [`The picture shown for ${hashes.length === 1 ? "this item" : "them"} in the Library and on canvases, instead of ${hashes.length === 1 ? "its" : "their"} own (also for a file with no preview). You can also paste a picture now (Ctrl+V).`],
      choices: [
        { value: "existing", label: "Uploaded thumbnails", help: "Reuse a picture you uploaded or pasted before." },
        { value: "library", label: "From the library", help: "Use the picture of another item." },
        { value: "upload", label: "Upload a picture", help: "Choose one from your computer. It is saved small, not added to the library." },
        { value: "paste", label: "Paste a picture", help: "Use the picture you copied." },
        { value: "auto", label: "Original", help: `Show ${hashes.length === 1 ? "the item's" : "the items'"} own picture again.` },
        { value: "delete", label: "Delete uploaded thumbnail…", help: "Items that use it show their own picture again." },
      ],
      confirmLabel: "Choose",
    }).finally(() => document.removeEventListener("paste", onPaste, true));
    if (!how && !pasted) return;
    let thumb: string | null = null;
    /** An uploaded or pasted picture, kept small as a custom thumbnail (a hidden one in hidden mode). */
    const keep = async (file: Blob): Promise<boolean> => {
      try {
        thumb = await (hiddenMode ? store.putHidden(await shrinkPicture(file)) : store.put(await shrinkPicture(file)));
        return true;
      } catch (e) {
        status.textContent = `That picture could not be used: ${(e as Error).message}.`;
        return false;
      }
    };
    if (pasted) {
      if (!(await keep(pasted))) return;
    } else if (how === "existing" || how === "delete") {
      const all = await thumbChoices();
      const picked = await openLibraryPicker(anchor, all);
      if (!picked) return;
      if (how === "delete") return void deleteThumbnail(picked);
      thumb = picked;
    } else if (how === "library") {
      const hush = concealedNow();
      const pics = (await session.catalog!.list().catch(() => null))?.entries.filter((e) => e.type.startsWith("image/") && !e.card && e.present && (hiddenMode || !meta(e).hidden) && !(hush && meta(e).folderIds.some((id) => hush.has(id)))) ?? [];
      thumb = await openLibraryPicker(anchor, pics.sort((a, b) => b.importedAt - a.importedAt).map((e) => ({ hash: e.hash, name: e.name, thumb: async () => (await session.catalog?.thumb(e.hash).catch(() => undefined))?.blob })));
      if (!thumb) return;
    } else if (how === "upload") {
      const file = await new Promise<File | null>((ok) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*";
        input.addEventListener("change", () => ok(input.files?.[0] ?? null)); // view-state: (a file picker: it gives the file chosen to what asked)
        input.addEventListener("cancel", () => ok(null));
        input.click();
      });
      if (!file || !(await keep(file))) return;
    } else if (how === "paste") {
      let picture: Blob | null = null;
      try {
        picture = (await readClipboardPictures())[0]?.blob ?? null;
      } catch {
        picture = null;
      }
      if (!picture) {
        status.textContent = "There is no picture to paste: copy one first.";
        return;
      }
      if (!(await keep(picture))) return;
    }
    if (await session.organize((c) => c.updateMetaEach(hashes.map((h) => ({ hash: h, change: { thumb } }))), "Thumbnail")) redrawCards(hashes);
  };
  /** Their pictures are made again (with the custom thumbnail, or without it): the Library's cards and filmstrip, and their file cards on canvases. */
  const redrawCards = (hashes: readonly string[]): void => {
    for (const h of hashes) {
      assets.forget(h);
      const job = thumbs.get(h);
      const url = thumbUrls.get(h);
      thumbs.delete(h);
      thumbUrls.delete(h);
      if (url) revokeUnused(url); // (once no picture shows it any more)
      if (job) void job.p.then((u) => u !== url && revokeUnused(u), () => undefined);
      // (a card on the screen keeps its picture until asked again: its markup is the same)
      for (const img of root.querySelectorAll<HTMLImageElement>(`.asset-thumb img[data-hash="${h}"], .film-item img[data-hash="${h}"]`)) {
        loadThumb(img); // (waiting again: its slot shimmers until the new one is here)
      }
    }
    assets.retryAll();
  };
  /** The custom thumbnails the mode may use, each with how many listed items use it. */
  const thumbChoices = async (): Promise<Array<{ hash: string; name: string; thumb(): Promise<Blob | undefined> }>> => {
    const store = session.storage!.customThumbs;
    const normal = await store.list();
    const hidden = hiddenMode ? (await store.listHidden()).filter((h) => !normal.includes(h)) : [];
    const hashes = [...normal, ...hidden];
    const uses = new Map<string, number>();
    for (const e of (await session.catalog!.list().catch(() => null))?.entries ?? []) {
      const t = meta(e).thumb;
      if (t && meta(e).hidden === hiddenMode) uses.set(t, (uses.get(t) ?? 0) + 1);
    }
    return hashes.map((h, i) => ({ hash: h, name: `${hidden.includes(h) ? "Hidden thumbnail" : "Thumbnail"} ${i + 1} · used by ${plural(uses.get(h) ?? 0, "item")}`, thumb: async () => (await store.get(h)) ?? (await store.getHidden(h)) ?? undefined }));
  };
  /**
   * After hiding or showing items: an uploaded thumbnail of theirs follows them. Hidden: sealed, when no shown item uses it (it would
   * stay readable for those). Shown again: a hidden one becomes normal.
   */
  const moveThumbs = async (hashes: readonly string[], hidden: boolean): Promise<void> => {
    const store = session.storage?.customThumbs;
    const list = (await session.catalog?.list().catch(() => null))?.entries ?? [];
    if (!store) return;
    const byHash = new Map(list.map((e) => [e.hash, e]));
    for (const t of new Set(hashes.flatMap((h) => (byHash.get(h) && meta(byHash.get(h)!).thumb ? [meta(byHash.get(h)!).thumb!] : [])))) {
      if (hidden && !list.some((e) => !meta(e).hidden && meta(e).thumb === t)) await store.toHidden(t).catch(() => undefined);
      else if (!hidden) await store.toNormal(t).catch(() => undefined);
    }
  };
  const deleteThumbnail = async (hash: string): Promise<void> => {
    const store = session.storage!.customThumbs;
    const users = ((await session.catalog!.list().catch(() => null))?.entries ?? []).filter((e) => meta(e).thumb === hash && meta(e).hidden === hiddenMode);
    if (!(await confirmDialog({ title: "Delete this custom thumbnail?", lines: [users.length ? `${plural(users.length, "item")} use it; ${users.length === 1 ? "it shows" : "they show"} its own picture again.` : "No item uses it."], confirmLabel: "Delete" }))) return;
    // (items that still name it show their own picture: a hidden one is cleared in hidden mode, so nothing outside says it had one)
    if (users.length && (await session.organize((c) => c.updateMetaEach(users.map((e) => ({ hash: e.hash, change: { thumb: null } }))), "Thumbnail"))) redrawCards(users.map((e) => e.hash));
    await store.remove(hash);
    if (hiddenMode) await store.removeHidden(hash);
    refreshSoon(true);
  };
  /** Whether opening a hidden item in the system's app was confirmed this session (a readable copy is written for it). */
  let openCopyAsked = false;
  /** Hidden mode (the word that opens the hidden items, then their password): the same view, listing the hidden items only. */
  let hiddenMode = false;
  /** Where the saved searches are: with the Hidden items open, a list of this device only (their words may name hidden things), never in the workspace. */
  const savedKey = (): "search.saved.hidden" | "search.saved.library" => (hiddenMode ? "search.saved.hidden" : "search.saved.library");
  /** The view as it was before hidden mode, put back when it ends. */
  let beforeHidden: { scope: string; search: string; way: "all" | "name" | "tag"; top: number } | null = null;
  /** Every folder, the hidden ones too (a listing's `folders` are those the mode shows). */
  let allFolders: AssetFolder[] = [];
  /** Concealed folders (setting `library.concealed`, the workspace's): a view filter, their items listed only when one of them is opened. */
  let concealedIds: string[] = [];
  const concealedNow = (): Set<string> | null => concealedUnder(listing?.folders.length ? listing.folders : allFolders, concealedIds);
  /** The folders the mode shows: in hidden mode the hidden ones and those holding hidden items (`holding`), else those not hidden. */
  const modeFolders = (holding: Iterable<string>): AssetFolder[] => (hiddenMode ? hiddenModeFolders(allFolders, holding) : visibleFolders(allFolders)).sort((a, b) => a.name.localeCompare(b.name));
  /** Inline name input in the sidebar: a new folder (under `parent`) or a rename. */
  /** In-canvas tags across the workspace (ADR 0062), and those carried by instances of the open asset. */
  let canvasTags = new Map<string, { label: string; objects: number; canvases: Set<string>; assets: Set<string> }>();
  let assetCanvasTags: Array<{ tag: string; canvases: string[] }> = [];
  /** The row whose "more" menu is open in the sidebar. */
  type SideKind = "folder" | "tag" | "ctag" | "style" | "saved";
  interface SideRow { attr: string; value: string; label: string; hint: string; icon: string; aria: string; danger?: boolean }
  const sideRows = new Map<string, { label: string; items: MenuItem[] }>();
  /** The tags of the sidebar's tree as they are spelled, by key (a row shows only the last part of a path), and those with tags nested under them. */
  const sideTagLabels = new Map<string, string>();
  /** What a canvas tag finds: its items' library items, and those of the tags nested under it. */
  const canvasTagAssets = (key: string): Set<string> => {
    const out = new Set<string>();
    for (const [k, c] of canvasTags) if (k === key || k.startsWith(`${key}/`)) for (const h of c.assets) out.add(h);
    return out;
  };
  const sideTagParents = new Map<string, string[]>();
  /** On a narrow screen the sidebar is a strip that opens on demand. */
  const narrow = window.matchMedia("(max-width: 900px)");
  let sideOpen = !narrow.matches;
  let naming: { kind: "new"; parent: string | null } | { kind: "rename"; id: string } | null = null;
  /** The work a sidebar row's action started (its dialog and what it writes), taken by its command (library.sideAction, sideDelete). */
  let sideWork: Promise<unknown> | undefined;
  /** What is typed in the sidebar's search boxes, for this sitting only. */
  const sideFind = { folders: "", tag: "", ctag: "" };
  type SideFind = keyof typeof sideFind;
  let sideFindHidden = false;
  const scroller = root.querySelector<HTMLElement>(".assets-scroll")!;
  /** When the view last scrolled: a card that comes in while it scrolls does not hold the frame for its picture (B2). */
  let scrolledAt = -Infinity;
  /**
   * After an action that took away the focused card (a delete): the keyboard stays in the list, on the first card in view, or the list
   * itself, never the search box (focusing it opens its menu, as if the person had asked to search).
   */
  const focusList = (): void => {
    const first = [...scroller.querySelectorAll<HTMLElement>('[data-testid="asset-card"]')].find((c) => c.getBoundingClientRect().bottom > scroller.getBoundingClientRect().top);
    if (first) return first.focus({ preventScroll: true });
    if (scroller.tabIndex < 0) scroller.tabIndex = -1;
    scroller.focus({ preventScroll: true });
  };
  /** A thumbnail being read or made: who still wants it (a card that scrolled away does not), and whether it is for the screen or the background. */
  type ThumbJob = { p: Promise<string>; wants: Array<() => boolean>; urgent: boolean; shared?: boolean; failed?: boolean; custom: string | null };
  const thumbs = new Map<string, ThumbJob>();
  const thumbUrls = new Map<string, string>(); // the ones already loaded, oldest first: a redrawn grid shows them at once instead of blank cards
  /** A file the browser cannot show gets no picture at all (ADR 0089): a fixed tile with the file icon, the extension and one general message. */
  const fileTile = (e: { name: string; type: string }, note = true): string =>
    `<span class="file-tile" aria-hidden="true">${ICONS.fileIcon}<span class="file-tile-ext">${esc(chipOf(e.name, e.type))}</span>${note ? `<span class="file-tile-note">${FILE_CARD_NOTE}</span>` : ""}</span>`;

  // ---- thumbnails: generated lazily from the stored original, kept in memory only
  // Making one reads and decodes the whole original, so only a few are made at once: the latest asked for by the screen first,
  // the background ones (what pictures look like) after, and one nobody wants any more (its card scrolled away) is not made at all.
  const waiting: Array<{ job: ThumbJob; cost: number; go: () => void; drop: () => void }> = [];
  let making = 0, makingBytes = 0;
  /** About what making an item's thumbnail takes: its file (read, and handed over) and its pixels unpacked. */
  const thumbCost = (hash: string): number => { const e = entryOf(hash); return e ? Math.min(e.size, MAX_IMPORT_BYTES) * 2 + e.pixelW * e.pixelH * 4 : 0; };
  let quietTurn = false, quietWait = false;
  const tally = (): void => {
    const q = thumbQueueStats;
    q.making = making;
    q.mostMaking = Math.max(q.mostMaking, making);
    q.waiting = waiting.length;
    q.urgentWaiting = waiting.filter((w) => w.job.urgent).length;
  };
  const pump = (): void => {
    queueMicrotask(tally);
    while (making < THUMB_MAKERS && waiting.length) {
      let i = waiting.length - 1;
      while (i >= 0 && !waiting[i]!.job.urgent) i--;
      // What no card waits for is made one at a time, in the library, when the page is quiet: it must not take a machine from what is being done.
      if (i < 0 && (!visible || making > 0)) return;
      if (i < 0 && !quietTurn) {
        if (quietWait) return;
        quietWait = true;
        const go = (): void => {
          quietWait = false;
          quietTurn = true;
          pump();
          quietTurn = false;
        };
        if (typeof requestIdleCallback === "function") requestIdleCallback(go, { timeout: 2000 });
        else setTimeout(go, 200);
        return;
      }
      const next = waiting[i < 0 ? waiting.length - 1 : i]!;
      if (making > 0 && makingBytes + next.cost > THUMB_ROOM && next.job.wants.some((f) => f())) return; // (its turn comes when one being made is done)
      const [w] = waiting.splice(i < 0 ? waiting.length - 1 : i, 1);
      if (!w!.job.wants.some((f) => f())) {
        w!.drop();
        continue;
      }
      making++;
      makingBytes += w!.cost;
      w!.go();
    }
  };
  const always = (): boolean => true;
  const thumbFor = (hash: string, wanted: () => boolean = always, urgent = true): Promise<string> => {
    const had = thumbs.get(hash);
    if (had) {
      had.wants.push(wanted);
      had.shared = true;
      // Already waiting in the background queue (made one at a time) and now in view: the queue is told, so it is made at once beside the
      // others in view; before, it waited its turn, and a screen of big pictures took one after another (B42: 15 in 38 s, slowed 4 times).
      if (urgent && !had.urgent) (had.urgent = true), pump();
      return had.p;
    }
    const custom = (entryOf(hash) && meta(entryOf(hash)!).thumb) || null;
    const job = { wants: [wanted], urgent, custom } as ThumbJob;
    job.p = (async () => {
      // A custom thumbnail: a library item's thumbnail, or an uploaded one (their own category); its own when neither is found.
      // Outside hidden mode nothing hidden stands for an item: not a hidden library item, not a hidden custom thumbnail.
      if (custom) {
        const target = entryOf(custom);
        const store = session.storage?.customThumbs;
        const b =
          (target && (hiddenMode || !meta(target).hidden) ? (await session.catalog?.thumb(custom).catch(() => undefined))?.blob : undefined) ??
          (await store?.get(custom).catch(() => null)) ??
          (hiddenMode ? await store?.getHidden(custom).catch(() => null) : null);
        if (b) return URL.createObjectURL(b);
      }
      // A thumbnail stored earlier: the original is not read at all (and a lost original keeps its face).
      // (a note's is kept with the look it was drawn in: Settings > Notes may have changed it since)
      const face = noteKindOf(entryOf(hash)?.name ?? "") ? await noteFaceKey(hash) : undefined;
      const kept = await session.catalog?.thumb(hash).catch(() => undefined);
      const stored = kept && kept.face === face ? kept : undefined;
      // A card that scrolled away while this was read gets no address (making one for each of thousands of passing cards was slow).
      if (!job.wants.some((f) => f())) throw new ThumbSkipped();
      if (stored) return URL.createObjectURL(stored.blob);
      const cost = thumbCost(hash);
      await new Promise<void>((go, drop) => {
        waiting.push({ job, cost, go, drop: () => drop(new ThumbSkipped()) });
        pump();
      });
      try {
        const readAt = performance.now();
        const rec = await assets.record(hash);
        thumbQueueStats.readMs += performance.now() - readAt;
        if (!rec) throw new Error("missing");
        const makeAt = performance.now();
        const made = await makeThumb(rec);
        thumbQueueStats.makeMs += performance.now() - makeAt;
        thumbQueueStats.made++;
        if (made) {
          // A PDF or a comic book imported before its pages were drawn: its item takes its first page's shape.
          if (!made.notKept && (isPdfFile(rec) || isArchiveFile(rec.name)) && rec.pixelW === FILE_CARD_W && rec.pixelH === FILE_CARD_H && !session.readOnly) {
            const fit = pageFit({ w: made.w, h: made.h }, PDF_CARD_EDGE);
            void session.catalog?.updateMeta(hash, { cardSize: fit }).catch(() => undefined);
          }
          if (!made.notKept) void session.catalog?.putThumb(face === undefined ? made : { ...made, face }).catch(() => undefined);
          return URL.createObjectURL(made.blob);
        }
        const tile = isArtFile(rec.name) ? await artTile(rec) : null;
        return URL.createObjectURL(tile ?? rec.blob);
      } finally {
        making--;
        makingBytes -= cost;
        pump();
      }
    })();
    job.p.then(
      () => ((job.wants = []), tries.delete(hash)),
      (e) => {
        if (e instanceof ThumbSkipped && thumbs.get(hash) === job) thumbs.delete(hash); // asked again later, it is made then
        else {
          job.failed = true; // tried again when the library is read again (the file may have been mid-move, or the hidden items locked)
          retryLater(hash, job);
        }
      },
    );
    thumbs.set(hash, job);
    return job.p;
  };
  /**
   * Let a thumbnail's address go once no picture of the page shows it any more (a picture given a revoked one fails to load, and says so
   * in the console); looked at again a moment later while one does.
   */
  const revokeUnused = (url: string): void => {
    const check = (): void => {
      if ([...document.images].some((i) => i.src === url)) window.setTimeout(check, 2000);
      else URL.revokeObjectURL(url);
    };
    window.setTimeout(check, 0);
  };
  /** Keep the addresses of the thumbnails seen most recently; older ones not on screen are let go (a long session would keep them all). */
  const keepThumbUrl = (hash: string, url: string): void => {
    thumbUrls.delete(hash);
    thumbUrls.set(hash, url);
    if (thumbUrls.size <= THUMB_URLS_KEPT) return;
    for (const [h, u] of thumbUrls) {
      if (thumbUrls.size <= THUMB_URLS_KEPT) break;
      if (mounted.has(h) || vw.filmMounted.has(h) || h === selected || h === vw.slideHash || looking.has(h)) continue;
      thumbUrls.delete(h);
      thumbs.delete(h);
      revokeUnused(u);
    }
  };
  // ---- what pictures look like (ADR 0114): read from the thumbnails, a few at a time, kept in memory
  const looks = new Map<string, Look | null>();
  const looking = new Set<string>();
  /** Counts the looks read, so what depends on them (the filter, the Similar groups) is worked out again only when there are new ones. */
  let looksGen = 0;
  let lookTimer = 0;
  const ensureLooks = (hashes: readonly string[]): void => {
    const todo = hashes.filter((h) => !looks.has(h) && !looking.has(h));
    for (const h of todo) looking.add(h);
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < todo.length) {
        // Reading looks is only for the Similar list and the look filters: it stops when neither is in use (and starts again when one is).
        if (!visible || !wantsLooks) {
          for (let k = next; k < todo.length; k++) looking.delete(todo[k]!);
          next = todo.length;
          break;
        }
        const hash = todo[next++]!;
        try {
          const img = new Image();
          img.src = await thumbFor(hash, always, false);
          await img.decode();
          const c = document.createElement("canvas");
          c.width = c.height = LOOK_SIZE;
          const g = c.getContext("2d", { willReadFrequently: true })!;
          g.drawImage(img, 0, 0, LOOK_SIZE, LOOK_SIZE);
          looks.set(hash, lookOf(g.getImageData(0, 0, LOOK_SIZE, LOOK_SIZE).data));
        } catch {
          looks.set(hash, null); // a file with no picture (a card, a missing original)
        }
        looking.delete(hash);
        looksGen++;
        if (!lookTimer) lookTimer = window.setTimeout(() => ((lookTimer = 0), render()), LOOKS_REDRAW_MS);
      }
    };
    for (let i = 0; i < Math.min(3, todo.length); i++) void worker();
  };
  let wantsLooks = false;
  // ---- the words of the notes: the search (All) finds an item by them too; read once per version (its words never change), while searching
  const noteWords = new Map<string, string>();
  let readingWords = false;
  const ensureNoteWords = (entries: readonly CatalogListing["entries"][number][]): void => {
    const readable = (e: CatalogListing["entries"][number]): boolean => { const k = viewKindNamed(e.name); return !!k?.words && !k.tooBig?.(e.name, e.size); };
    const todo = readingWords ? [] : entries.filter((e) => e.present && readable(e) && !noteWords.has(e.hash) && meta(e).hidden === hiddenMode);
    if (!todo.length) return;
    readingWords = true;
    void (async () => {
      for (const e of todo) {
        // (a search given up leaves the rest for the next one; a PDF is read when the page is quiet, one at a time)
        if (!search.value.trim()) break;
        const rec = await assets.record(e.hash).catch(() => undefined);
        const text = rec ? await viewKindNamed(e.name)!.words!(rec.blob, e.name).catch(() => "") : "";
        noteWords.set(e.hash, text.toLowerCase());
        if (isPdfFile(e)) {
          render();
          await new Promise((go) => (typeof requestIdleCallback === "function" ? requestIdleCallback(go, { timeout: 1000 }) : setTimeout(go, 100)));
        }
      }
      readingWords = false;
      render();
    })();
  };
  // ---- what the library keywords read besides the entry: canvas names (on:) and lengths of media files (duration>), the latter read on demand
  let namesMemo: { of: unknown; names: Map<string, string[]> } | null = null;
  const canvasNamesOf = (ids: readonly string[]): string[] => {
    if (namesMemo?.of !== session.tree) {
      const names = new Map<string, string[]>();
      for (const { board, canvases } of session.tree?.boards ?? []) for (const c of canvases) names.set(c.id, [c.name.toLowerCase(), board.name.toLowerCase()]);
      namesMemo = { of: session.tree, names };
    }
    return ids.flatMap((id) => namesMemo!.names.get(id) ?? []);
  };
  const durations = new Map<string, number | null>();
  let durationsGen = 0;
  let wantsDurations = false;
  let readingDurations = false;
  const readDurations = async (): Promise<void> => {
    if (readingDurations || !listing || pagesNow()) return; // (not over a whole library listed a page at a time)
    readingDurations = true;
    const todo: string[] = [];
    for (const e of listing.entries) {
      if (durations.has(e.hash)) continue;
      if (/^(video|audio)\/|^image\/gif$/.test(e.type)) todo.push(e.hash);
      else durations.set(e.hash, null); // a still picture or a file has no length
    }
    for (const h of todo) durations.set(h, (await assets.record(h).catch(() => undefined))?.duration ?? null);
    readingDurations = false;
    durationsGen++;
    render();
  };
  /** The groups of look-alikes among the pictures read so far. */
  let similarMemo: { of: CatalogListing | null; gen: number; groups: string[][] } | null = null;
  const similar = (): string[][] => {
    if (similarMemo?.of === listing && similarMemo.gen === looksGen) return similarMemo.groups;
    const hidden = new Set(listing?.entries.flatMap((x) => (meta(x).hidden ? [x.hash] : [])));
    const groups = similarGroups([...looks].flatMap(([id, l]) => (l && hidden.has(id) === hiddenMode ? [{ id, dhash: l.dhash }] : [])));
    similarMemo = { of: listing, gen: looksGen, groups };
    return groups;
  };
  /** Show a card's picture: at once when it was loaded before, else once it is read or made (if the card is still in the page then). */
  /** Show a card's picture: at once when known, else asked for (`urgent`: before the cards outside the view). */
  const loadThumb = (img: HTMLImageElement, urgent = true): void => {
    const hash = img.dataset["hash"]!;
    const known = thumbUrls.get(hash);
    if (!known) slotState(img, "waiting"); // (a known one shows at once: no shimmer)
    if (known) {
      // Loaded before: decoded before the card is painted, so it shows at once (no blank card, no shimmer, while it decodes). Not while the
      // view scrolls: at the smallest size a fast scroll brings in a row of ten cards a frame, and waiting for each picture held the frames
      // (about 30 a second); then the picture shows as soon as it is decoded, a frame or so after its card (B2).
      img.decoding = performance.now() - scrolledAt < 200 ? "async" : "sync";
      img.src = known;
      if (img.parentElement?.classList.contains("thumb-slot")) slotState(img, "loaded");
      return;
    }
    thumbFor(hash, () => img.isConnected, urgent).then(
      (url) => {
        keepThumbUrl(hash, url);
        img.src = url;
      },
      (e) => {
        if (!(e instanceof ThumbSkipped)) slotState(img, "broken");
      },
    );
  };
  /**
   * A thumbnail whose file could not be read (still arriving in a synced folder, a slow disk, moved meanwhile) is asked for again a few
   * times while its card is on the screen (after 10 s, 30 s and 90 s): before, it stayed broken until the library was read again (B42).
   */
  const RETRY_MS = [10_000, 30_000, 90_000];
  const tries = new Map<string, number>();
  const retryLater = (hash: string, job: ThumbJob): void => {
    const n = tries.get(hash) ?? 0;
    if (n >= RETRY_MS.length) return;
    tries.set(hash, n + 1);
    window.setTimeout(() => {
      if (thumbs.get(hash) !== job) return; // (asked again meanwhile)
      const img = mounted.get(hash)?.el.querySelector<HTMLImageElement>("img.is-broken");
      if (!img) return void tries.delete(hash); // (off the screen: asked again, from the start, when it is back)
      thumbs.delete(hash);
      loadThumb(img);
    }, RETRY_MS[n]);
  };
  const dropStaleThumbs = (): void => {
    const live = pagesNow() ? null : new Set(listing?.entries.map((e) => e.hash)); // (listed a page at a time: only failed ones are made again)
    for (const [hash, job] of thumbs) {
      if ((!live || live.has(hash)) && !job.failed && job.custom === ((entryOf(hash) && meta(entryOf(hash)!).thumb) || null)) continue;
      thumbs.delete(hash);
      thumbUrls.delete(hash);
      void job.p.then(revokeUnused, () => undefined);
      // A card kept on the screen with no picture asks again.
      const img = job.failed ? mounted.get(hash)?.el.querySelector<HTMLImageElement>("img.is-broken") : null;
      if (img) {
        loadThumb(img);
      }
    }
  };

  // ---- viewer: in ui/library-viewer.ts (B34); what it reads of the Library goes through these getters (and setters where it writes)
  const vw = mountLibraryViewer({
    navPlace: opts.embedded ? undefined : "viewer", // (a Pins window's viewer keeps no history: the Library's does)
    folderNameOf: (h: string) => {
      const e = entryOf(h), id = e ? meta(e).folderIds[0] : undefined;
      return id && listing ? folderPath(listing.folders, id).join(" › ") : null;
    },
    get anchor() { return anchor; }, set anchor(v) { anchor = v; },
    get applyUi() { return applyUi; },
    get assets() { return assets; },
    get body() { return body; },
    get ensure() { return ensure; },
    get entryOf() { return entryOf; },
    get fileTile() { return fileTile; },
    get film() { return film; },
    get filmOf() { return filmOf; }, set filmOf(v) { filmOf = v; },
    get filtered() { return filtered; },
    get hiddenMode() { return hiddenMode; },
    get inspector() { return inspector; },
    get loadThumb() { return loadThumb; },
    get markPicked() { return markPicked; },
    get mine() { return mine; },
    get openLists() { return openLists; },
    get picked() { return picked; },
    get places() { return places; }, set places(v) { places = v; },
    get refresh() { return refresh; },
    get renderInspector() { return renderInspector; },
    get revealHash() { return revealHash; },
    get root() { return root; },
    get saveUi() { return saveUi; },
    get selected() { return selected; }, set selected(v) { selected = v; },
    get session() { return session; },
    get settings() { return settings; },
    get showCanvas() { return showCanvas; },
    get syncViewing() { return syncViewing; },
    get thumbFor() { return thumbFor; },
    get ui() { return ui; },
    get view() { return view; },
    get viewer() { return viewer; },
    get visible() { return visible; },
    get want() { return want; },
  });
  // ---- data
  /**
   * The desktop app's listing: the folders, the sidebar's counts and where items are used, not the items (`entries` stays empty: the
   * Library lists them a page at a time). `metaOnly` keeps the usage read before. Null when a newer read began meanwhile.
   */
  const pagedListing = async (pages: LibraryPages, metaOnly: boolean): Promise<CatalogListing | null> => {
    const gen = generation;
    const [folders, counts, usage, keys] = await Promise.all([pages.folders(), pages.counts(hiddenMode, concealedIds), metaOnly ? Promise.resolve(usageMap) : pages.usage(), pages.fieldKeys(hiddenMode)]);
    if (gen !== generation) return null;
    allFolders = folders;
    usageMap = usage;
    pagedCounts = counts;
    pagedFieldKeys = keys;
    sortProps(keys);
    pagedCache.clear();
    paged = null; // (listed again for what changed)
    querying = ""; // (a query still running was asked of the old data: its answer is dropped, and the next draw asks again)
    queryNo++;
    // The cards on the screen (and the one described) are fetched again before the list is drawn: none goes blank for a moment.
    const onScreen = [...mounted.keys(), ...(selected ? [selected] : [])];
    for (const e of await pages.listed(onScreen.slice(0, 2000))) pagedCache.set(e.hash, withUsage(e));
    // What canvases use that the library does not have: their originals are missing.
    const used = [...usage.keys()];
    const have = new Set<string>();
    for (let at = 0; at < used.length; at += 2000) for (const e of await pages.listed(used.slice(at, at + 2000))) (have.add(e.hash), pagedCache.set(e.hash, withUsage(e)));
    if (gen !== generation) return null;
    return {
      entries: [],
      missing: used.filter((h) => !have.has(h)).map((hash) => ({ hash, ...usageOf(usage, hash) })),
      pendingDeletion: 0,
      folders: modeFolders(counts.folders.map(([id]) => id)),
      folderOrder: allFolders.map((f) => f.id),
    };
  };
  // ---- data
  /** Read the library again; `metaOnly` after a change to its organization only, which keeps the usage and the canvas tags read before. */
  /** Reload (the button at the end of the status bar): the listing is taken as new, so everything is counted, laid out and drawn again. */
  let relistAll = false;
  /** Whether two listings hold the same items, folders and missing files, in the same order, each the same in every field. */
  const sameListing = (a: CatalogListing, b: CatalogListing): boolean => {
    if (a.entries.length !== b.entries.length || a.missing.length !== b.missing.length || a.folders.length !== b.folders.length) return false;
    if (JSON.stringify(a.folders) !== JSON.stringify(b.folders) || JSON.stringify(a.missing) !== JSON.stringify(b.missing) || JSON.stringify(a.hiddenFolders ?? null) !== JSON.stringify(b.hiddenFolders ?? null)) return false;
    for (let i = 0; i < a.entries.length; i++) if (JSON.stringify(a.entries[i]) !== JSON.stringify(b.entries[i])) return false;
    return a.pendingDeletion === b.pendingDeletion;
  };
  // How long the last reading and drawing of the library took, step by step (Information shown: Technical), to find what makes it stop.
  const laps: Array<[string, number]> = [];
  let lapAt = 0, lapStart = 0, lapTotal = 0, filterMs = 0;
  const lap = (name: string): void => {
    const now = performance.now();
    laps.push([name, now - lapAt]);
    lapAt = now;
  };
  const refresh = async (metaOnly = false): Promise<void> => {
    if (desktopBridge()) void trashView.refresh();
    if (!visible && !sideLent) return;
    const gen = ++generation;
    laps.length = 0;
    lapAt = lapStart = performance.now();
    if (!session.catalog) {
      grid.innerHTML = `<p class="assets-empty">Storage is unavailable, so there is no library in this tab.</p>`;
      return;
    }
    const can = session.catalog.pages;
    if (can) {
      const c = await can.counts().catch(() => null);
      if (gen !== generation) return;
      const was = pagedMode;
      pagedMode = !!c && c.hidden + c.shown >= libraryPaging.from;
      if (was !== pagedMode) (listing = null), (paged = null), (shownRows = null), (hashesMemo = null);
    }
    const pages = pagesNow();
    const light = !pages && metaOnly && listing ? await session.catalog.relist(listing) : null;
    if (gen !== generation) return;
    // The canvas's last edits are saved beside it, not before it: the library shows at once, and when the save had something to write
    // (which can change how often a file is used), it is read again then (kept as it is when nothing changed).
    const unsaved = !light && !(pages && metaOnly) && session.persistence.pendingCount > 0;
    if (unsaved) void session.persistence.flush().then(() => { if (visible && gen === generation) void refresh(metaOnly); }, () => undefined);
    lap("canvas saved");
    let l = pages ? await pagedListing(pages, metaOnly) : (light ?? (await session.catalog.list()));
    lap("list read");
    if (!l) return;
    // Nothing changed since the last time (the library opened again after looking at a canvas): the same listing is kept, so nothing is
    // laid out, counted or drawn again (that took seconds in a large library, before it could scroll).
    if (!pages && listing && !relistAll && sameListing(listing, l)) l = listing;
    relistAll = false;
    lap("compared");
    if (!pages) {
      allFolders = [...l.folders, ...(l.hiddenFolders ?? [])];
      if (hiddenMode) l = { ...l, folders: modeFolders(countSideOf(l.entries, allFolders, true).folders.keys()) };
    }
    startStep("library listed");
    if (gen !== generation) return;
    listing = l;
    listingRead++;
    dropStaleThumbs();
    if (scope.startsWith("folder:")) scope = folderScope(scopeFolders(scope).filter((id) => l.folders.some((f) => f.id === id)));
    if (pages && scope === "similar") scope = "all"; // (look-alikes are not grouped over a library listed a page at a time)
    if (!pages) {
      const known = new Set([...l.entries.map((e) => e.hash), ...l.missing.map((m) => m.hash)]);
      for (const h of [...picked]) if (!known.has(h)) picked.delete(h);
      if (selected && !known.has(selected)) selected = [...picked].pop() ?? null;
    }
    if (!light) {
      places = selected && picked.size === 1 ? await session.assetPlaces(selected) : [];
      canvasTags = await session.canvasTagIndex().catch(() => canvasTags);
      assetCanvasTags = selected && picked.size <= 1 ? await session.canvasTagsOfAsset(selected).catch(() => []) : [];
    } else if (!selected || picked.size !== 1) places = [];
    lap("canvas tags");
    if (gen !== generation) return;
    if (scope.startsWith("ctag:") && ![...canvasTags.keys()].some((k) => tagIsOrUnder(k, scope.slice(5)))) scope = "all";
    filterMs = 0;
    // (only its sidebar is on show, lent to another view: the grid and its thumbnails wait until the library is opened, which reads it again)
    if (!visible) return void renderSide();
    render();
    lap("drawn");
    // (the name check asks about new names once the Library is listed: never in a second Library, nor over another dialog)
    if (nameCheckTesting.auto && !opts.embedded && !pages && !hiddenMode && !session.readOnly && !checking && !document.querySelector("dialog[open]")) {
      const odd = [...visibleFolders(l.folders).filter((f) => refusedElsewhere(f.name)).map((f) => `folder:${f.id}\n${f.name}`), ...l.entries.filter((e) => !meta(e).hidden && refusedElsewhere(e.name)).map((e) => `${e.hash}\n${e.name}`)];
      if (odd.length) {
        const skipped = new Set(namesLeft(settings));
        if (odd.some((k) => !skipped.has(k))) pressCommand("library.checkNames", { auto: true });
      }
    }
    laps.push(["filtered", filterMs]);
    lapTotal = performance.now() - lapStart;
    startStep("library shown");
    void fillThumbs();
  };
  // Every item's thumbnail is made once, ahead of being seen: made only when a card scrolled into view, a big library imported at once
  // stayed blank for seconds wherever one scrolled. The cards on the screen go first, then those around the view, and the rest slowly,
  // with rests between them and never while the view scrolls: a library of thousands made in one go kept two cores busy for minutes.
  let filling = false;
  const fillThumbs = async (): Promise<void> => {
    if (filling || !listing || !session.catalog || pagesNow()) return; // (a library listed a page at a time: each picture as it is drawn)
    filling = true;
    const have = new Set(await session.catalog.thumbHashes().catch(() => []));
    // (a PDF, a model, an archive, a note: each takes reading and drawing a file, made when its card comes into view, then kept)
    const due = (e: Listed | undefined): e is Listed =>
      !!e && !have.has(e.hash) && e.present && hasThumb(e) && !meta(e).hidden && !thumbUrls.has(e.hash) && !thumbs.has(e.hash) && !(drawnFromBytes(e.name) && !isFontFile(e));
    /** The nearest card to the view that has none yet, a side at a time. */
    const nextNear = (): Listed | undefined => {
      const [a, b] = gridRange;
      for (let d = 0; d < FILL_NEAR; d++)
        for (const i of [b + d, a - 1 - d]) {
          const e = shown[i] && entryOf(shown[i]!.hash);
          if (due(e)) return e;
        }
      return undefined;
    };
    const pause = (ms: number): Promise<void> => new Promise((go) => window.setTimeout(go, ms));
    let walked: CatalogListing | null = null, at = 0;
    while (listing && !pagesNow()) {
      if (!visible || performance.now() - scrolledAt < 500) {
        await pause(visible ? 500 : 2000);
        continue;
      }
      const near = nextNear();
      if (walked !== listing) (walked = listing), (at = 0);
      while (!near && at < listing.entries.length && !due(listing.entries[at])) at++;
      const e = near ?? listing.entries[at];
      if (!e) break;
      have.add(e.hash); // (tried once: one that fails is made when its card is seen)
      const from = performance.now();
      const made = thumbFor(e.hash, always, false), job = thumbs.get(e.hash);
      const url = await made.catch(() => null);
      if (near) {
        if (url) keepThumbUrl(e.hash, url);
        continue;
      }
      // (far from the view it is only stored: its address would push out those of the cards being looked at)
      if (url && job && !job.shared && !mounted.has(e.hash) && thumbs.get(e.hash) === job) thumbs.delete(e.hash), revokeUnused(url);
      else if (url) keepThumbUrl(e.hash, url);
      await pause(Math.min(FILL_REST.max, Math.max(FILL_REST.min, (performance.now() - from) * FILL_REST.times)));
    }
  };

  const usesText = (instances: number, canvases: number): string =>
    instances === 0 ? "Unused" : `Used ${instances} time${instances === 1 ? "" : "s"} on ${canvases} canvas${canvases === 1 ? "" : "es"}`;

  type Way = "all" | "name" | "tag";
  let way: Way = "all";
  const searchWords = (q: string): Query | null => parseQuery(q).query;
  /**
   * The search (ADR 0069, 0071): a word matches the name, type, start of the hash or a tag (All), only the name (Name) or only the tags (Tag);
   * `#tag` is an exact tag and `.png` an exact file type, in every way. AND, OR, XOR, NOT and brackets combine words. Then the usage filter.
   */
  /** The search's matcher, made once per listing (it keeps each item's lower-case forms). */
  let matchMemo: { of: CatalogListing | null; fn: ReturnType<typeof matcher> } | null = null;
  const matchesQuery = (e: CatalogListing["entries"][number], query: Query | null, usage: UsageFilter, how: Way = way): boolean => {
    if (matchMemo?.of !== listing) {
      matchMemo = {
        of: listing,
        fn: matcher({
          folders: listing?.folders ?? [],
          canvasNames: canvasNamesOf,
          duration: (h) => durations.get(h),
          look: (h) => looks.get(h),
          words: (h) => noteWords.get(h),
          all: () => listing?.entries ?? [],
          unknown: (f) => {
            if (f.needsLook) wantsLooks = true;
            if (f.needsDuration) wantsDurations = true;
          },
        }),
      };
    }
    return matchMemo.fn(e, query, usage, how);
  };
  /** The listing by hash (looked up instead of searched for each time). */
  let byHash = new Map<string, CatalogListing["entries"][number]>();
  let byHashOf: CatalogListing | null = null;
  const entryOf = (hash: string): CatalogListing["entries"][number] | undefined => {
    if (pagesNow()) return pagedCache.get(hash);
    if (byHashOf !== listing) {
      byHash = new Map(listing?.entries.map((e) => [e.hash, e]));
      byHashOf = listing;
    }
    return byHash.get(hash);
  };
  const collator = new Intl.Collator();
  /** One formatter for every card's date (making one per card was most of the time it took to draw a card). */
  const addedDate = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" });
  /** What is listed, worked out again only when the listing, the search, the scope, the sort or (for the look filters) the looks changed. */
  let filterMemo: { key: string; of: CatalogListing; tags: typeof canvasTags; wantsLooks: boolean; looksGen: number; durationsGen: number; tree: unknown; rows: CatalogListing["entries"] } | null = null;
  const filteredEntries = (): CatalogListing["entries"] => {
    if (!listing) return [];
    const memoKey = [search.value, way, usageSel.value, sortSel.value, reversed, scope, hiddenMode, concealedIds.join(",")].join("\u0001");
    const m = filterMemo;
    if (m && m.key === memoKey && m.of === listing && m.tags === canvasTags && m.tree === session.tree && m.durationsGen === durationsGen && (!m.wantsLooks || m.looksGen === looksGen)) {
      wantsLooks = m.wantsLooks;
      return m.rows;
    }
    const rows = filterNow();
    filterMemo = { key: memoKey, of: listing, tags: canvasTags, wantsLooks, looksGen, durationsGen, tree: session.tree, rows };
    return rows;
  };
  /** What is listed, in order (hashes): the last query's (listed a page at a time), else the filtered entries'. */
  let hashesMemo: { of: unknown; hashes: string[] } | null = null;
  const filtered = (): string[] => {
    const of: unknown = pagesNow() ? paged : filteredEntries();
    if (hashesMemo?.of !== of) hashesMemo = { of, hashes: of === paged ? (paged?.hashes.match(/.{64}/g) ?? []) : (of as CatalogListing["entries"]).map((e) => e.hash) };
    return hashesMemo!.hashes;
  };
  let sortMemo: { of: CatalogListing; key: SortKey; reversed: boolean; rows: CatalogListing["entries"] } | null = null;
  /** Every item of the library in the order chosen, made once per library and sort. */
  const sortedAll = (): CatalogListing["entries"] => {
    const key = sortSel.value as SortKey;
    if (sortMemo && sortMemo.of === listing && sortMemo.key === key && sortMemo.reversed === reversed) return sortMemo.rows;
    const sorted = sortListed([...listing!.entries], key, reversed, listing!.folders, collator);
    sortMemo = { of: listing!, key, reversed, rows: sorted };
    return sorted;
  };
  /** Whether an item is in the sidebar's choice (`similar`: the look-alike groups; `text`: the search, which may ask for missing items). */
  const scopeTest = (similar: Map<string, number>, text: string): ((e: CatalogListing["entries"][number]) => boolean) => {
    // (lent to the Notes view with the hidden items open: `other:` is a choice of the other kind's notes, hidden ones in the library's normal
    // mode, the not hidden in hidden mode, from the sidebar's second part)
    const other = sideLent && scope.startsWith(OTHER);
    const sc = other ? scope.slice(OTHER.length) : scope;
    const inFolders = sc.startsWith("folder:") ? new Set(scopeFolders(sc).flatMap((id) => [...folderSubtree(other ? allFolders : listing!.folders, id)])) : null;
    const sets = { inFolders, canvasTagged: sc.startsWith("ctag:") ? canvasTagAssets(sc.slice(5)) : null, similar, concealed: concealedNow(), missing: asksMissing({ scope: sc, text }) };
    return (e) => inScopeOf(e, sc, sets, other ? !hiddenMode : hiddenMode);
  };
  const filterNow = (): CatalogListing["entries"] => {
    if (!listing) return [];
    // shortcut: a linear filter over the in-memory listing; add a tag/name index if libraries reach tens of thousands.
    const words = searchWords(search.value);
    wantsLooks = scope === "similar";
    wantsDurations = false;
    const usage = usageSel.value as UsageFilter;
    const group = new Map<string, number>();
    if (scope === "similar") similar().forEach((g, i) => g.forEach((h) => group.set(h, i)));
    const inScope = scopeTest(group, search.value);
    // The library sorted once for this sort (kept until the library or the sort changes); a search or a filter only keeps rows of it, in
    // that order: sorting again on every keystroke cost most of the time with tens of thousands of items.
    const base = scope === "similar" ? listing.entries : sortedAll();
    const rows = base.filter((e) => inScope(e) && matchesQuery(e, words, usage));
    // (hidden items only in hidden mode: they are in no Similar group outside it, and their files may be locked)
    if (wantsDurations) void readDurations();
    if (wantsLooks) ensureLooks(listing.entries.filter((e) => !isCard(e) && meta(e).hidden === hiddenMode).map((e) => e.hash));
    if (words && way === "all") ensureNoteWords(listing.entries);
    // Look-alikes are listed together, the biggest group first, whatever the sort (the point is to see them side by side).
    if (scope === "similar") return rows.sort((a, b) => group.get(a.hash)! - group.get(b.hash)! || collator.compare(a.name, b.name));
    return rows;
  };

  // ---- rendering
  // Only the cards near the view are in the page (a library of many thousands would otherwise be laid out, styled and kept in memory
  // whole): where every card goes is worked out in code (library-layout.ts), and the grid is as tall as all of them.
  type Shown = { hash: string; ar: number; html: () => string };
  let shown: Shown[] = [];
  /** Where each card is (null for a list a page at a time: looked up when asked, a million entries are not kept twice). */
  let shownAt: Map<string, number> | null = new Map<string, number>();
  const shownIndex = (hash: string): number | undefined => {
    if (shownAt) return shownAt.get(hash);
    const i = shown.findIndex((x) => x.hash === hash);
    return i < 0 ? undefined : i;
  };
  let shownRows: string[] | null = null;
  let shownMissing: CatalogListing["missing"] | null = null;
  let layout: GridLayout = { boxes: [], rows: [], height: 0 };
  let layoutW = 0;
  /** The cards changed while the grid could not be laid out (the library was not on screen): it is laid out when it can be. */
  let layoutDirty = false;
  /** The cards in the page: their element, the markup it was made from, and the place last written on it. */
  const mounted = new Map<string, { el: HTMLElement; html: string; box?: GridLayout["boxes"][number]; at?: number; of?: number }>();
  let dragCell: string | null = null;
  let gridRange: [number, number] = [0, 0];
  let gridEmpty = "";
  const phone = window.matchMedia("(max-width: 640px)");
  grid.classList.add("is-virtual");
  // A card's markup is made once per listing (dates and folder paths are slow to format), and only for cards that are drawn.
  let cardHtml = new WeakMap<object, string>();
  let cardsOf: CatalogListing | null = null;
  let cardsReadOnly = false;
  /** The cards are made again at the next drawing (another set of columns of properties). */
  const cardsAgain = (): void => {
    cardHtml = new WeakMap();
    shownRows = null;
  };
  const entryHtml = (e: CatalogListing["entries"][number]): string => {
    const cached = cardHtml.get(e);
    if (cached) return cached;
    const small = Math.max(e.pixelW, e.pixelH) < THUMB_PX ? " is-pixelated" : "";
    const name = e.name || "Untitled";
    const html = libraryCardHtml({
      hash: e.hash, name, testid: "asset-card", draggable: !session.readOnly, missing: !e.present,
      label: `${name}, ${e.pixelW} × ${e.pixelH} px`, title: `${name}${isAutoCopy(e.name) ? `. ${AUTO_COPY_NOTE}` : ""}`,
      thumb: `${!hasThumb(e) && !meta(e).thumb ? fileTile(e) : `<img alt="" draggable="false" class="${small.trim()}${isFontFile(e) ? " is-font-thumb" : ""}" data-hash="${e.hash}"><span class="ext-chip">${esc(chipOf(e.name, e.type))}${isAutoCopy(e.name) ? " backup" : ""}</span>`}`,
      info: `        ${e.present ? "" : `<span class="asset-missing-label">File missing</span>`}
        <span class="asset-info">
          <span class="asset-name">${esc(name)}</span>
          <span class="asset-meta">${e.pixelW} × ${e.pixelH} px</span>
          <span class="asset-type">${esc(chipOf(e.name, e.type))}</span>
          <span class="asset-size">${fmtBytes(e.size)}</span>
          <span class="asset-folder">${esc(meta(e).folderIds[0] ? folderPath(listing!.folders, meta(e).folderIds[0]!).join(" › ") : "")}</span>
          <span class="asset-fav">${meta(e).favorite ? "★ Favourite" : ""}</span>
          <span class="asset-width">${e.pixelW} px</span>
          <span class="asset-height">${e.pixelH} px</span>
          <span class="asset-canvases">${e.canvases}</span>
          ${ui.order.filter(isPropColumn).map((c, i) => {
            const v = propValue(e, c.slice(5));
            return `<span class="asset-prop" data-testid="asset-prop" style="order: var(--o-p${i})" title="${esc(v)}">${esc(v.replace(/\s*\n\s*/g, " "))}</span>`;
          }).join("")}
          <span class="asset-added">${addedDate.format(e.importedAt)}</span>
          <span class="asset-uses" data-testid="asset-uses">${usesText(e.instances, e.canvases)}</span>
          ${meta(e).tags.length ? `<span class="asset-tags" data-testid="asset-card-tags">${meta(e).tags.map((t) => `<span class="tag-pill">#${esc(t)}</span>`).join(" ")}</span>` : `<span class="asset-tags"></span>`}
        </span>`,
    });
    cardHtml.set(e, html);
    return html;
  };
  const missingHtml = (m: CatalogListing["missing"][number]): string => `<div class="asset-cell" role="listitem">
            <button type="button" class="asset-card is-missing" data-testid="asset-missing" data-hash="${m.hash}" aria-pressed="false" aria-label="Missing original">
              <span class="asset-thumb"></span>
              <span class="asset-missing-label">File missing</span>
              <span class="asset-info">
                <span class="asset-name">Missing original</span>
                <span class="asset-meta">${m.hash.slice(0, 12)}…</span>
                <span class="asset-added"></span>
                <span class="asset-uses" data-testid="asset-uses">${usesText(m.instances, m.canvases)}</span>
                <span class="asset-tags"></span>
              </span>
            </button>
          </div>`;
  /** Show whether a drawn card is picked. */
  const markCell = (el: HTMLElement): void => {
    const card = el.querySelector<HTMLElement>(".asset-card")!;
    const on = picked.has(card.dataset["hash"]!);
    card.setAttribute("aria-pressed", String(on));
  };
  const makeCell = (html: string): HTMLElement => {
    const t = document.createElement("template");
    t.innerHTML = html;
    const el = t.content.firstElementChild as HTMLElement;
    markCell(el);
    return el;
  };
  /** Work out where every card goes for the grid's width, the thumbnail size and the layout (gallery, squares on a phone, or list). */
  const layoutNow = (): void => {
    layoutDirty = false;
    const list = ui.layout === "list";
    const cs = getComputedStyle(grid);
    layoutW = grid.clientWidth;
    const gap = parseFloat(list ? cs.rowGap : cs.columnGap) || 0;
    const size = Number(sizeInput.value);
    layout = list
      ? listLayout(shown.length, layoutW, parseFloat(cs.getPropertyValue("--list-row")) || size, gap)
      : phone.matches
        ? squaresLayout(shown.length, layoutW, size, gap)
        : justifiedLayout(shown.map((x) => x.ar), layoutW, size, gap);
    grid.style.setProperty("--grid-h", `${layout.height}px`);
  };
  /** Put the cards near the view in the page (and take the others out); `force` places them again after the layout changed. */
  const windowGrid = (force = false): void => {
    if (gridEmpty || layoutDirty) return;
    const vh = scroller.clientHeight;
    const top = scroller.scrollTop - grid.offsetTop;
    const [a, b] = vh > 0 ? itemsIn(layout, top - vh * GRID_OVERSCAN, top + vh * (1 + GRID_OVERSCAN)) : [0, 0];
    if (!force && a === gridRange[0] && b === gridRange[1]) return;
    gridRange = [a, b];
    const ae = document.activeElement as HTMLElement | null;
    const focused = ae && grid.contains(ae) ? { el: ae, hash: ae.dataset["hash"] } : null;
    const els: HTMLElement[] = [];
    const keep = new Map<string, { el: HTMLElement; html: string; box?: GridLayout["boxes"][number]; at?: number; of?: number }>();
    const made: HTMLElement[] = [];
    for (let i = a; i < b; i++) {
      const it = shown[i]!;
      const html = it.html();
      let m = mounted.get(it.hash);
      if (!m || m.html !== html) {
        m = { el: makeCell(html), html };
        made.push(m.el);
      }
      // (a card already in its place is not touched: a scroll writes only the cards it brings)
      const box = layout.boxes[i]!;
      if (m.box !== box || m.at !== i || m.of !== shown.length) {
        const st = m.el.style;
        st.setProperty("--x", `${box.x}px`);
        st.setProperty("--y", `${box.y}px`);
        st.setProperty("--w", `${box.w}px`);
        st.setProperty("--h", `${box.h}px`);
        m.el.classList.toggle("is-even", i % 2 === 1);
        m.el.setAttribute("aria-posinset", String(i + 1));
        m.el.setAttribute("aria-setsize", String(shown.length));
        m.box = box;
        m.at = i;
        m.of = shown.length;
      }
      keep.set(it.hash, m);
      els.push(m.el);
    }
    // (the card being dragged stays in the page though the grid scrolls past it: a drag whose source has gone can leave the window taking no clicks until it ends)
    const dragged = dragCell ? mounted.get(dragCell) : undefined;
    if (dragged && !keep.has(dragCell!)) {
      keep.set(dragCell!, dragged);
      els.push(dragged.el);
    }
    syncChildren(grid, els);
    mounted.clear();
    for (const [h, m] of keep) mounted.set(h, m);
    // (the new cards ask for their pictures nearest the middle of the view first, and only those in the view as urgent: the cards kept
    // beyond it wait behind them, so what is seen fills in first while scrolling)
    const mid = top + vh / 2;
    const dist = (el: HTMLElement): number => Math.abs((parseFloat(el.style.getPropertyValue("--y")) || 0) + (parseFloat(el.style.getPropertyValue("--h")) || 0) / 2 - mid);
    // (in view: any part of it, a card cut by the view's edge too; by its middle, such a card waited behind the whole background queue: B42)
    const seen = (el: HTMLElement): boolean => dist(el) <= (vh + (parseFloat(el.style.getPropertyValue("--h")) || 0)) / 2;
    for (const el of made.sort((p, q) => dist(p) - dist(q))) {
      const img = el.querySelector<HTMLImageElement>("img[data-hash]");
      if (img) loadThumb(img, seen(el));
    }
    // A card kept from before (made beyond the view, its picture asked for as not urgent) that is now in view: its picture is hurried, so
    // it is made beside the others in view and not one at a time in the background queue (B42: a screen of big pictures took 40 s).
    for (const [h, m] of keep) {
      const job = thumbs.get(h);
      if (job && !job.urgent && !made.includes(m.el) && seen(m.el)) (job.urgent = true), pump();
    }
    // A card drawn again (its tags changed, say) keeps the keyboard.
    if (focused?.hash && !focused.el.isConnected) mounted.get(focused.hash)?.el.querySelector<HTMLElement>(".asset-card")?.focus({ preventScroll: true });
  };
  /** Lay the grid out again (its width, the thumbnail size or the cards changed), keeping the remembered card where it was on the screen. */
  const relayout = (): void => {
    if (gridEmpty || !grid.clientWidth) return;
    layoutNow();
    const i = keepAt && visible ? shownIndex(keepAt.hash) : undefined;
    if (keepAt && i !== undefined) {
      const want = grid.offsetTop + layout.boxes[i]!.y - keepAt.top;
      if (Math.abs(want - scroller.scrollTop) >= 1) scroller.scrollTop = want;
    }
    windowGrid(true);
  };
  onLayoutChange = relayout;
  /** Scroll an item into view (nearest edge, or the middle) and return its card. */
  const revealIndex = (i: number, block: "nearest" | "center"): HTMLElement | null => {
    const b = layout.boxes[i];
    if (!b) return null;
    const head = ui.layout === "list" ? listHead.offsetHeight : 0; // (the list's header stays over the top of it)
    const y = grid.offsetTop + b.y;
    const vh = scroller.clientHeight;
    let st = scroller.scrollTop;
    if (block === "center") st = y - (vh - b.h) / 2;
    else if (y - head < st) st = y - head;
    else if (y + b.h > st + vh) st = y + b.h - vh;
    if (Math.abs(st - scroller.scrollTop) >= 1) scroller.scrollTop = st;
    windowGrid();
    return mounted.get(shown[i]!.hash)?.el.querySelector<HTMLElement>(".asset-card") ?? null;
  };
  const revealHash = (hash: string, block: "nearest" | "center"): HTMLElement | null => {
    const i = shownIndex(hash);
    return i === undefined ? null : revealIndex(i, block);
  };
  let filmOf: string[] | null = null;
  /** What the side panel shows now, in words (its title). */
  const scopeNameOf = (tagCounts?: ReadonlyMap<string, { label: string }>): string => {
    if (scope === "all") return hiddenMode ? "All hidden items" : "All items";
    if (scope === "favorites") return "Favourites";
    if (scope === "unfiled") return "Unfiled";
    if (scope === "missing") return "Missing";
    if (scope === "similar") return "Similar pictures";
    if (scope.startsWith("folder:")) return scopeFolders(scope).map((id) => listing!.folders.find((f) => f.id === id)?.name ?? "Folder").join(", ");
    if (/^(ext|tag):/.test(scope) && /[|&]/.test(scope)) return [...pickedKeys(scope)].map((k) => (k.startsWith("ext:") ? `.${k.slice(4).toUpperCase()}` : `#${tagCounts?.get(k.slice(4))?.label ?? k.slice(4)}`)).join(", ");
    if (scope.startsWith("ext:")) return `File type .${scope.slice(4).toUpperCase()}`;
    if (scope.startsWith("tag:")) return `#${tagCounts?.get(scope.slice(4))?.label ?? scope.slice(4)}`;
    if (scope.startsWith("ctag:")) return `Canvas tag #${canvasTags.get(scope.slice(5))?.label ?? scope.slice(5)}`;
    return "Library";
  };
  /** Keep the filters (not the search) with the layout, and show the reset button only when one is not its default, or a search narrows the list (it filters too). */
  const keepFilters = (): void => {
    const f = { usage: usageSel.value, sort: sortSel.value, reversed, scope: sideLent ? libScope : (beforeHidden?.scope ?? scope) }; // (the Notes view's choice is not the library's) // (hidden mode's scope is not kept)
    // The button says what is on screen: in hidden mode its own scope, never the one kept for when it ends (that one, which the button cannot reset from here, left it shown and doing nothing).
    resetFiltersBtn.hidden = f.usage === NO_FILTERS.usage && f.sort === NO_FILTERS.sort && !f.reversed && scope === NO_FILTERS.scope && !search.value.trim();
    if (JSON.stringify(f) === JSON.stringify(ui.filters)) return;
    ui.filters = f;
    saveUi();
  };
  /** What the page-at-a-time list depends on: the scope, the search and how, the usage filter, the sort. */
  const queryKey = (): string => [search.value, way, usageSel.value, sortSel.value, reversed, scope, durationsGen, hiddenMode, concealedIds.join(",")].join("\u0001");
  let querying = "";
  /** Counts the queries asked: an answer to an older one (or to one asked before the data changed) is dropped. */
  let queryNo = 0;
  const requery = async (pages: LibraryPages): Promise<void> => {
    const key = queryKey();
    if (querying === key) return;
    querying = key;
    const ask = ++queryNo;
    const used: LibraryQuery["used"] = {};
    for (const [h, u] of usageMap) used[h] = [u.instances, u.canvases.size, [...u.canvases]];
    const canvasNames: LibraryQuery["canvasNames"] = {};
    for (const { board, canvases } of session.tree?.boards ?? []) for (const c of canvases) canvasNames[c.id] = [c.name.toLowerCase(), board.name.toLowerCase()];
    const q: LibraryQuery = {
      scope,
      text: search.value,
      way,
      usage: usageSel.value as UsageFilter,
      sort: sortSel.value as SortKey,
      reversed,
      used,
      canvasNames,
      ...(scope.startsWith("folder:") && listing ? { inFolders: [...scopeSubtree(listing.folders)] } : {}),
      ...(scope.startsWith("ctag:") ? { canvasTagged: [...canvasTagAssets(scope.slice(5))] } : {}),
      ...(hiddenMode ? { hidden: true } : {}),
      ...(concealedIds.length ? { concealed: concealedIds } : {}),
    };
    const r = await pages.query(q).catch(() => null);
    if (queryNo !== ask) return; // (another was asked for meanwhile, or the data changed)
    querying = "";
    if (!r) return;
    paged = { key, ...r };
    render();
  };
  /** A card listed a page at a time: drawn from its details once fetched (asked for now), a blank card until then. */
  const pagedHtml = (hash: string): string => {
    const e = pagedCache.get(hash);
    if (e) return entryHtml(e);
    want([hash]);
    return `<div class="asset-cell" role="listitem"><button type="button" class="asset-card" data-testid="asset-card" data-hash="${hash}" aria-pressed="false" aria-label="Loading"><span class="asset-thumb thumb-slot"></span><span class="asset-info"><span class="asset-name"></span></span></button></div>`;
  };
  const render = (): void => {
    keepFilters();
    root.querySelector<HTMLElement>(".assets-searchbox .cs-clear")!.hidden = !search.value;
    // The Trash: a state of this view, as the viewer is (see trash-view.ts).
    const inTrash = TRASH_WORD.test(search.value);
    const turned = inTrash === trashBox.hidden;
    trashBox.hidden = !inTrash;
    body.classList.toggle("is-trash", inTrash);
    if (turned) {
      if (inTrash) void select(null);
      else trashView.clear();
      renderSide();
      renderInspector();
    }
    if (inTrash) {
      filteredChip.hidden = true;
      void trashView.show(search.value);
      return;
    }
    if (!listing) return;
    const pages = pagesNow();
    // Listed a page at a time: a scope, search or sort not listed yet is asked for (drawn again when it comes); until then, the last list.
    if (pages && paged?.key !== queryKey()) {
      void requery(pages);
      if (!paged) return;
    }
    const filterAt = performance.now();
    const rows = filtered();
    filterMs += performance.now() - filterAt;
    const usageAll = usageSel.value === "all" && !search.value.trim() && scope === "all";
    // (the items of the mode: hidden ones are counted in hidden mode only, and only they are)
    if (totalOf?.of !== (paged ?? listing)) {
      const hush = concealedNow();
      const mine = paged ? null : listing.entries.filter((e) => meta(e).hidden === hiddenMode && !(hush && meta(e).folderIds.some((id) => hush.has(id))));
      totalOf = { of: paged ?? listing, n: paged ? paged.total : mine!.length, bytes: paged ? paged.bytes : mine!.reduce((n, e) => n + e.size, 0) };
      total.textContent = `${fmtBytes(totalOf.bytes)} in all`;
    }
    const all = totalOf.n;
    // (a concealed folder opened: its items are not among all the others, so it says what it shows on its own)
    const hushHere = scopeFolders(scope).some((id) => !!concealedNow()?.has(id));
    count.textContent = hushHere ? `${plural(rows.length, "item")} in a concealed folder` : `${rows.length === all ? "" : `${rows.length} of `}${all} item${all === 1 ? "" : "s"}`;
    // What hides items is said over the grid, with a way back to all of them (a filter left on looked like lost files).
    const why = [usageSel.value !== "all" ? usageSel.selectedOptions[0]?.text ?? "" : "", scope !== "all" ? scopeNameOf() : "", hushHere ? "concealed: listed only here" : "", search.value.trim() ? `“${search.value.trim()}”` : ""].filter(Boolean);
    filteredChip.hidden = !why.length || (rows.length >= all && !hushHere);
    removeMissingBtn.hidden = scope !== "missing" || !rows.length || session.readOnly;
    findMovedBtn.hidden = removeMissingBtn.hidden || !session.storage?.folderSync;
    if (!filteredChip.hidden) filteredText.textContent = hushHere ? `Showing ${plural(rows.length, "item")}: ${why.join(" · ")}` : `Showing ${rows.length} of ${plural(all, "item")}: ${why.join(" · ")}`;
    showPicked();
    const timed = (name: string, at: number): void => void (laps.length < 40 && laps.push([name, performance.now() - at])); // (a redraw after the opening adds its own, a few)
    let at = performance.now();
    if (cardsOf !== listing || cardsReadOnly !== session.readOnly) {
      if (!pagesNow() && cardsOf !== listing) sortProps(fieldKeysNow());
      cardHtml = new WeakMap();
      cardsOf = listing;
      cardsReadOnly = session.readOnly;
      shownRows = null;
    }
    const missing = usageAll ? listing.missing : [];
    // The cards are only laid out again when what is listed changed: picking, opening and typing leave them (and the pictures) alone.
    if (rows !== shownRows || (missing.length ? missing !== shownMissing : shownMissing?.length)) {
      shownRows = rows;
      shownMissing = missing;
      shown = [
        ...(paged
          ? rows.map((h, i) => ({ hash: h, ar: paged!.ratios[i]!, html: () => pagedHtml(h) }))
          : filteredEntries().map((e) => ({ hash: e.hash, ar: cardRatio(e), html: () => entryHtml(e) }))),
        ...missing.map((m) => ({ hash: m.hash, ar: 1.4, html: () => missingHtml(m) })),
      ];
      shownAt = paged ? null : new Map(shown.map((x, i) => [x.hash, i]));
      layoutDirty = true;
      const empty = shown.length
        ? ""
        : all
          ? `<p class="assets-empty">Nothing in the library matches.</p>`
          : `<p class="assets-empty">The library is empty. Import files here (any type), or drop them on a canvas.</p>`;
      if (empty) {
        if (empty !== gridEmpty) {
          grid.classList.remove("is-virtual");
          grid.innerHTML = empty;
          mounted.clear();
          gridEmpty = empty;
        }
      } else {
        if (gridEmpty) {
          grid.replaceChildren();
          grid.classList.add("is-virtual");
          gridEmpty = "";
        }
        timed("cards listed", at);
        at = performance.now();
        relayout();
        timed("laid out", at);
      }
    }
    at = performance.now();
    markPicked();
    renderSide();
    timed("sidebar", at);
    at = performance.now();
    renderInspector();
    timed("details", at);
    if (vw.slideHash && !viewer.hidden) {
      if (!entryOf(vw.slideHash) && !vw.note?.busy) {
        // Not in the listing: closed only once the library says it is gone. A new version of an open note (its properties written into its
        // file, saved here or elsewhere) may be listed a moment after this redraw: closing on that alone shut the editor under the person.
        const h = vw.slideHash;
        const was = filmOf ?? []; // (the list as it was shown, with the item still in it: where its neighbours were)
        void (async () => {
          await ensure([h]).catch(() => undefined);
          if (vw.slideHash !== h || viewer.hidden) return;
          if (entryOf(h)) return vw.renderFilm();
          const e = await session.catalog?.entry(h).catch(() => undefined);
          if (vw.slideHash === h && !viewer.hidden && (!e || e.state !== "active")) {
            const next = vw.versionOf.get(h);
            if (next) return void vw.showSlide(next); // (saved again, by PhotoCraft or another program: its new version, in its place)
            // Deleted (here or elsewhere): the viewer stays open on the item before it in the list, else the one after; closed only when none is left.
            const now = vw.viewList().at;
            const i = was.indexOf(h);
            const then = i < 0 ? undefined : [...was.slice(0, i).reverse(), ...was.slice(i + 1)].find((x) => now.has(x));
            vw.goneAt = { hash: h, at: performance.now(), ...(then ? { then } : {}) };
            if (then) return void vw.showSlide(then);
            vw.closeSlide();
          }
        })();
      } else if (vw.viewList().list !== filmOf) vw.renderFilm();
    }
    importBtn.disabled = session.readOnly;
  };

  /** The sidebar's counts, made once per listing (not on every redraw: they go over the whole library). */
  let sideCounts: { of: CatalogListing; counts: SideCounts } | null = null;
  const countSide = (l: CatalogListing): SideCounts => {
    if (sideCounts?.of !== l) {
      const p = pagesNow() ? pagedCounts : null; // (listed a page at a time: counted where the library is)
      sideCounts = {
        of: l,
        counts: p
          ? { hidden: p.hidden, shown: p.shown, favourites: p.favourites, missing: p.missing, unfiled: p.unfiled, tags: new Map(p.tags.map(([k, label, n]) => [k, { label, n }])), tagsUnder: new Map(p.tagsUnder), types: new Map(p.types), folders: new Map(p.folders) }
          : countSideOf(l.entries, allFolders, hiddenMode, concealedIds),
      };
    }
    return sideCounts.counts;
  };
  /** How many items a saved search finds now (null when the library is listed a page at a time: counted only on its own page). */
  let savedCounts: { of: CatalogListing | null; hidden: boolean; n: Map<string, number> } | null = null;
  const savedCount = (q: string, m: SearchWay): number | null => {
    if (!listing || pagesNow()) return null;
    if (savedCounts?.of !== listing || savedCounts.hidden !== hiddenMode) savedCounts = { of: listing, hidden: hiddenMode, n: new Map() };
    const key = `${m}|${q}`;
    let n = savedCounts.n.get(key);
    if (n === undefined) {
      const words = searchWords(q);
      n = 0;
      const concealed = concealedNow();
      for (const e of listing.entries) if (inScopeOf(withUsage(e), "all", { concealed }, hiddenMode) && matchesQuery(e, words, "all", m === "bookmark" ? "all" : m)) n++;
      savedCounts.n.set(key, n);
    }
    return n;
  };
  let lastSideHtml = "";
  /** The sidebar: its rows filter what is listed (view state); New folder is a command (ADR 0205). */
  /** The sidebar lent to another view (lendSide), and who follows its choice (onScope). */
  /** While lent, the sidebar has a choice of its own (notes only): the library's is kept for when it comes back. */
  let libScope = "all", notesScope = "all";
  const sideHome = { parent: side.parentElement!, next: side.nextSibling };
  const scopeFns = new Set<() => void>();
  const markSide = (): void => {
    for (const el of side.querySelectorAll<HTMLElement>(".side-item, .side-sec-toggle, [data-side-sort]")) el.dataset["viewState"] = "";
    markCommands(side, [['[data-folder-action="new"]', "folder.new"], ["[data-folder-action=rename]", "folder.rename"], ["[data-folder-action=move]", "folder.move"]]);
  };
  /**
   * The library as the Notes view's sidebar sees it: its notes, and the folders that hold one, with the folders above them; the
   * others apart (listed after a line). Read again for a new listing.
   */
  let notesMemo: { of: CatalogListing; read: number; l: CatalogListing; counts: SideCounts; others: AssetFolder[] } | null = null;
  const notesListing = (l: CatalogListing): { l: CatalogListing; counts: SideCounts; others: AssetFolder[] } => {
    // (read again when the library was: a light reading changes the listing it had in place)
    if (notesMemo?.of === l && notesMemo.read === listingRead) return notesMemo;
    const entries = l.entries.filter((e) => noteKindOf(e.name));
    // shortcut: a library listed a page at a time (20,000 items or more) is counted from the notes read so far; count them where the library is when it matters
    const counts = countSideOf(entries, allFolders, hiddenMode, concealedIds);
    const notes = counts.folders;
    const byId = new Map(l.folders.map((f) => [f.id, f]));
    const keep = new Set<string>();
    for (const f of l.folders) {
      // (no note in it: listed after the line, with the others)
      if (!(notes.get(f.id) ?? 0)) continue;
      for (let x: AssetFolder | undefined = f; x && !keep.has(x.id); x = x.parentId ? byId.get(x.parentId) : undefined) keep.add(x.id);
    }
    notesMemo = { of: l, read: listingRead, l: { ...l, entries, folders: l.folders.filter((f) => keep.has(f.id)) }, counts, others: l.folders.filter((f) => !keep.has(f.id)) };
    return notesMemo;
  };
  const listingNow = (): CatalogListing | null => listing;
  const renderSide = (): void => {
    requestAnimationFrame(markSide);
    if (scopeFns.size) queueMicrotask(() => { for (const fn of [...scopeFns]) fn(); });
    const whole = listingNow();
    if (!whole) return;
    const notesOnly = sideLent;
    // (lent to the Notes view, the sidebar is of the notes: what it lists, counts and offers is read from the library's notes alone)
    const notes = notesOnly ? notesListing(whole) : null;
    const listing = notes?.l ?? whole;
    // (a hidden folder's name typed in the box does not outlast the Hidden items; a folder being named is not searched away)
    if (sideFindHidden !== hiddenMode) {
      sideFindHidden = hiddenMode;
      sideFind.folders = sideFind.tag = sideFind.ctag = "";
    }
    if (naming) sideFind.folders = "";
    const counts = notes?.counts ?? countSide(listing);
    // The Notes view with the hidden items open: the other kind's notes (hidden ones out of hidden mode, the others in it) in the same
    // cards, after a line of their own in each: their row among the views, their folders under the folders, their tags under the tags.
    const otherNotes = notesOnly && (hiddenMode || assets.revealing) ? whole.entries.filter((e) => noteKindOf(e.name) && meta(e).hidden === !hiddenMode && e.present !== false) : [];
    const oc = otherNotes.length ? countSideOf(otherNotes, allFolders, !hiddenMode, concealedIds) : null;
    const otherPool = oc ? allFolders.filter((f) => (oc.folders.get(f.id) ?? 0) > 0) : [];
    const otherWord = hiddenMode ? "Not hidden" : "Hidden";
    /** The line in a card before the other kind's rows: its name and count; a click folds them away (remembered on this device). */
    const kindLine = (id: string, n: number, what: string): { html: string; open: boolean } => {
      const open = !su().expanded.includes(`kind-fold:${id}`);
      return { open, html: `<li class="side-sep is-kind"><button type="button" class="side-sep-btn" data-show-all="kind-fold:${id}" data-view-state data-testid="kind-line-${id}" aria-expanded="${open}" aria-label="${otherWord} ${what}" title="${open ? "Fold" : "Show"} the ${otherWord.toLowerCase()} ${what}">${open ? ICONS.chevronDown : ICONS.chevronRight}${hiddenMode ? ICONS.eye : ICONS.eyeClosed}<span class="side-label">${otherWord}</span><span class="side-n">${n}</span></button></li>` };
    };
    const tagCounts = counts.tags;
    const typeCounts = counts.types;
    const ro = session.readOnly;
    const kindWord = { folder: "folder", tag: "tag", ctag: "canvas tag", style: "style", saved: "saved search" } as const;
    /** A row's "more" button: it opens the shared menu with these rows, and a right click on the row does too. */
    const more = (kind: SideKind, id: string, name: string, items: SideRow[]): string => {
      if (ro) return "";
      sideRows.set(`${kind}:${id}`, { label: `Actions for ${kindWord[kind]} ${name}`, items: items.map((i) => ({ label: i.label, hint: i.hint, icon: i.icon, aria: i.aria, ...(i.danger ? { danger: true } : {}), command: i.attr === "data-folder-action" ? (FOLDER_COMMANDS[i.value]?.[0] ?? "library.sideAction") : i.value === "delete" ? "library.sideDelete" : "library.sideAction", run: () => (i.attr === "data-folder-action" ? pressAs(side, { [i.attr]: i.value, "data-id": id, "data-key": id }) : void pressCommand(i.value === "delete" ? "library.sideDelete" : "library.sideAction", { kind, id, ...(i.value === "delete" ? {} : { action: i.value }) })) })) });
      return `<button type="button" class="side-more" data-side-more data-kind="${kind}" data-id="${esc(id)}" aria-haspopup="menu" aria-expanded="false" aria-label="More actions for ${kindWord[kind]} ${esc(name)}" title="More">${ICONS.ellipsis}</button>`;
    };
    const picked = pickedKeys(scope);
    const item = (key: string, label: string, n: number | null, opts: { depth?: number; icon?: string; /** Before the count (a pinned folder's pin). */ mark?: string; extra?: string; cls?: string; before?: string; title?: string; /** What the row does, in place of choosing a scope. */ attrs?: string; /** A row with rows under it: open or not (a click opens or closes it). */ expanded?: boolean; /** It can be dragged (a folder, into another). */ drag?: boolean } = {}): string => {
      const current = TRASH_WORD.test(search.value) ? key === "trash" : scope === key || picked.has(key);
      // (what the row holds, for its look: a More button, a pin)
      const holds = `${opts.extra?.includes("side-more") ? " has-more" : ""}${opts.extra?.includes("side-pin") ? " has-pin" : ""}`;
      return `<li class="side-row ${opts.cls ?? ""}${holds}${current ? " is-current" : ""}" style="--depth:${opts.depth ?? 0}">${opts.before ?? ""}<button type="button" class="side-item${current ? " is-active" : ""}" ${opts.attrs ?? `data-scope="${esc(key)}" aria-current="${scope === key || picked.has(key)}"`}${opts.drag ? ' draggable="true"' : ""}${opts.expanded === undefined ? "" : ` aria-expanded="${opts.expanded}"`} title="${opts.title ?? label.replace(/<[^>]*>/g, "")}">
        ${opts.icon ?? ""}<span class="side-label">${label}</span>${opts.mark ?? ""}${opts.expanded === undefined ? "" : `<span class="side-kids" aria-hidden="true"></span>`}${n === null ? "" : `<span class="side-n${opts.before !== undefined ? " layer-count" : ""}">${n}</span>`}</button>${opts.extra ?? ""}</li>`;
    };
    const nameInput = (value: string, label: string): string =>
      `<li class="side-row"><input class="side-name" data-testid="folder-name-input" value="${esc(value)}" aria-label="${label}" maxlength="120"></li>`;
    const subtreeCount = (id: string): number => counts.folders.get(id) ?? 0;
    const findBox = (id: SideFind, noun: string): string => `<input type="search" class="side-find" data-side-find="${id}" data-testid="side-find-${id}" value="${esc(sideFind[id])}" placeholder="Search ${noun}" aria-label="Search ${noun}" maxlength="120">`;
    const sortBtn = (id: keyof typeof SIDE_SORTS): string => {
      const ways: readonly SideSort[] = SIDE_SORTS[id];
      const now = su().sideSort[id];
      const next = ways[(ways.indexOf(now) + 1) % ways.length]!;
      const word = `Sorted ${SIDE_SORT_LOOK[now].word}. Change to ${SIDE_SORT_LOOK[next].word}`;
      return `<button type="button" class="side-add" data-side-sort="${id}" data-testid="side-sort-${id}" aria-label="${word}" title="${word}">${SIDE_SORT_LOOK[now].icon}</button>`;
    };
    // (the listing's folders are by name; the order the library holds them in says which is newer)
    const folderAge = new Map((listing.folderOrder ?? []).map((id, i) => [id, i]));
    const ageOf = (f: AssetFolder): number => folderAge.get(f.id) ?? folderAge.size; // (not in the listing yet: just made)
    const folderSorted = (list: AssetFolder[]): AssetFolder[] => {
      const way = su().sideSort.folders;
      return way === "az" ? list : list.sort((a, b) => (way === "za" ? b.name.localeCompare(a.name) : way === "new" ? ageOf(b) - ageOf(a) : ageOf(a) - ageOf(b)) || a.name.localeCompare(b.name));
    };
    const findingFolders = sideFind.folders.trim() !== "";
    // Pinned folders lead the list, a subfolder too (a search shows every folder in its place, with what leads to it).
    const pinnedNow = new Set(findingFolders ? [] : ui.pinned);
    // (the folder in view is never hidden in a folded one: the folders that lead to it open, as a file manager shows the path)
    if (scope.startsWith("folder:")) {
      let at = listing.folders.find((f) => f.id === scope.slice(7))?.parentId ?? null;
      for (let n = 0; at && n < 64; n++, at = listing.folders.find((f) => f.id === at)?.parentId ?? null) if (!isOpen(at)) setOpen(at, true);
    }
    const allListed = notes ? [...listing.folders, ...notes.others] : listing.folders;
    const searched = otherPool.length ? [...new Map([...allListed, ...otherPool].map((f) => [f.id, f])).values()] : allListed;
    const foldersKept = findingFolders ? treeSearch(searched, (f) => f.parentId, (f) => folderPath(searched, f.id).join("/"), sideFind.folders).keep : null;
    const kidsIn = (pool: readonly AssetFolder[], id: string, pins = true): AssetFolder[] => folderSorted(pool.filter((f) => f.parentId === id && !(pins && pinnedNow.has(f.id)) && (!foldersKept || foldersKept.has(f.id))));
    const folderKids = (id: string): AssetFolder[] => kidsIn(listing!.folders, id);
    // (the Notes view: the folders with no note, after a line, so a note can still be filed or made in one)
    const others = notes?.others ?? [];
    const ownIds = new Set(others.map((f) => f.id));
    // (folded at first; open while one of them is the folder in use, as a folded folder opens to it)
    const othersOpen = findingFolders || su().expanded.includes("other-folders") || scopeFolders(scope).some((id) => ownIds.has(id));
    // (shown as the library shows them, from the roots down: a folder with no note under a parent with notes keeps that parent above it)
    const byId = new Map(allListed.map((f) => [f.id, f]));
    const belowIds = new Set<string>();
    for (const f of others) for (let at: AssetFolder | undefined = f; at && !belowIds.has(at.id); at = at.parentId ? byId.get(at.parentId) : undefined) belowIds.add(at.id);
    const below = allListed.filter((f) => belowIds.has(f.id));
    const otherFolders = folderSorted(below.filter((f) => !(f.parentId && belowIds.has(f.parentId)) && !pinnedNow.has(f.id) && (!foldersKept || foldersKept.has(f.id))));
    /** A folder's row, then its subfolders' rows (of `pool`: the listed folders, or the Notes view's folders with no note), in the app's one tree. */
    // (`other`: the other kind's folders, under their line: their own keys and counts, their pins in place, hidden or shown by their kind)
    const treeOf = (root: AssetFolder, pool: readonly AssetFolder[] = listing!.folders, other = false): string =>
      walkTree([root], (f) => kidsIn(pool, f.id, !other), (f) => findingFolders || isOpen(f.id), (f, at) =>
        (naming?.kind === "rename" && naming.id === f.id
          ? nameInput(f.name, `New name for folder ${f.name}`)
          : item(`${other ? OTHER : ""}folder:${f.id}`, esc(f.name), other ? (oc?.folders.get(f.id) ?? 0) : subtreeCount(f.id), {
              depth: at.depth,
              cls: `tree-row${!other && pinnedNow.has(f.id) ? " is-pinned" : ""}`,
              drag: !ro && !other, // (a folder is moved among its own kind: one of the other kind is moved in the Library)
              // (a pinned folder says so before its count, and a concealed one, which it leaves out of every list but its own)
              ...(ui.pinned.includes(f.id) || concealedIds.includes(f.id) ? { mark: `${concealedIds.includes(f.id) ? `<span class="side-pinned side-concealed" aria-hidden="true">${ICONS.conceal}</span>` : ""}${ui.pinned.includes(f.id) ? `<span class="side-pinned" aria-hidden="true">${ICONS.pin}</span>` : ""}` } : {}),
              before: treeGuides(at.depth, at.last, at.conts), // (no arrow: a folder with subfolders opens and closes on its own row)
              ...(at.hasKids && !findingFolders ? { expanded: at.open } : {}),
              icon: pinnedNow.has(f.id) ? ICONS.folderUp : at.open ? ICONS.folderOpen : ICONS.folder,
              ...(pinnedNow.has(f.id) || concealedIds.includes(f.id) ? { title: `${esc(folderPath(listing!.folders, f.id).join(" › "))} (${[pinnedNow.has(f.id) ? "pinned" : "", concealedIds.includes(f.id) ? "concealed: its items are listed only here" : ""].filter(Boolean).join(", ")})` } : {}),
              extra: (ro ? "" : `<button type="button" class="side-more side-pin" data-folder-action="pin" data-id="${esc(f.id)}" aria-pressed="${ui.pinned.includes(f.id)}" aria-label="${ui.pinned.includes(f.id) ? "Unpin" : "Pin"} folder ${esc(f.name)}" title="${ui.pinned.includes(f.id) ? "Unpin" : "Pin to top"}">${ICONS.pin}</button>`) + more("folder", f.id, f.name, [
                { attr: "data-folder-action", value: "new", label: "New subfolder", hint: "A folder inside this one", icon: ICONS.folderPlus, aria: `New folder inside ${f.name}` },
                { attr: "data-folder-action", value: "rename", label: "Rename", hint: "Give it a new name", icon: ICONS.textCursorInput, aria: `Rename folder ${f.name}` },
                { attr: "data-folder-action", value: "move", label: "Move to…", hint: "Into another folder, or the top", icon: ICONS.folderTree, aria: `Move folder ${f.name}` },
                ui.pinned.includes(f.id)
                  ? { attr: "data-folder-action", value: "pin", label: "Unpin", hint: "Back in its place in the list", icon: ICONS.pinOff, aria: `Unpin folder ${f.name}` }
                  : { attr: "data-folder-action", value: "pin", label: "Pin to top", hint: "First in the list, on this device", icon: ICONS.pin, aria: `Pin folder ${f.name}` },
                ...(hiddenMode !== other ? [] : [concealedIds.includes(f.id)
                  ? { attr: "data-folder-action", value: "conceal", label: "Reveal folder", hint: "Its items in every list again", icon: ICONS.reveal, aria: `Reveal folder ${f.name}: its items are listed everywhere again` }
                  : { attr: "data-folder-action", value: "conceal", label: "Conceal folder", hint: "Its items listed only in it", icon: ICONS.conceal, aria: `Conceal folder ${f.name}: its items are listed only when it is opened` }]),
                hiddenMode !== other
                  ? { attr: "data-folder-action", value: "show", label: "Unhide folder", hint: "And everything in it", icon: ICONS.eye, aria: `Unhide folder ${f.name} and everything in it` }
                  : { attr: "data-folder-action", value: "hide", label: "Hide folder", hint: "And everything in it", icon: ICONS.eyeClosed, aria: `Hide folder ${f.name} and everything in it` },
                // (the other kind's files are exported from the Library, in their own mode: hidden ones only in hidden mode)
                // (nothing to tidy in an empty folder: the row is not there)
                ...(other || ro || !subtreeCount(f.id) ? [] : [{ attr: "data-folder-action", value: "tidy", label: "Tidy names…", hint: "Its items' names, with a preview", icon: ICONS.textCursorInput, aria: `Tidy the names in folder ${f.name}` }]),
                ...(other ? [] : [{ attr: "data-folder-action", value: "export", label: EXPORT_WORDS.folderFiles.label, hint: EXPORT_WORDS.folderFiles.hint, icon: ICONS.fileArchive, aria: `Export the files of folder ${f.name}` }]),
                { attr: "data-folder-action", value: "delete", label: "Delete", hint: "The items stay in the library", icon: ICONS.trash2, aria: `Delete folder ${f.name}`, danger: true },
              ]),
            })) + (naming?.kind === "new" && naming.parent === f.id ? nameInput("", `Name of the new folder inside ${f.name}`) : ""),
      );
    /** A section with a header that folds it away (remembered on this device) and an optional add button. */
    const section = (id: string, title: string, add: string, body: string): string => {
      const closed = su().closed.includes(id);
      return `<section class="side-sec${closed ? " is-closed" : ""}" data-sec="${id}">
        <div class="side-head" draggable="true" title="Drag to move (Alt+Up/Down)"><button type="button" class="side-sec-toggle" data-sec-toggle="${id}" aria-expanded="${!closed}" aria-label="${title}">${closed ? ICONS.chevronRight : ICONS.chevronDown}<h2>${title}</h2></button>${add}</div>
        ${closed ? "" : body}</section>`;
    };
    /** A long list shows its first rows and a full-width button for the rest (remembered on this device); the row in use always shows. */
    const capped = (id: keyof typeof SIDE_SHOWN, rows: Array<{ html: string; active: boolean }>, finding = false): string => {
      const limit = SIDE_SHOWN[id];
      if (finding || !capList(rows, limit, false).long) return rows.map((r) => r.html).join("");
      const open = su().expanded.includes(id);
      const shown = open ? rows : rows.filter((r, i) => i < limit || r.active); // (the row in use always shows)
      return `${shown.map((r) => r.html).join("")}<li class="side-show-row">${showMoreButton({ open, hidden: rows.length - shown.length, attrs: `data-show-all="${id}" data-testid="side-show-all"` })}</li>`;
    };
    const addBtn = (attr: string, label: string, extra = ""): string => (ro ? "" : `<button type="button" class="side-add" ${attr} aria-label="${label}" title="${label}"${extra}>${ICONS.folderPlus}</button>`);
    /** A header's button that folds or opens all of a tree. */
    const foldAllBtn = (attr: string, what: string, keys: readonly string[]): string => {
      if (!keys.length) return "";
      const open = keys.some((k) => isOpen(k));
      const word = `${open ? "Collapse" : "Expand"} all ${what}`;
      return `<button type="button" class="side-add" ${attr} aria-label="${word}" title="${word}">${open ? ICONS.chevronsDownUp : ICONS.chevronsUpDown}</button>`;
    };
    const foldAll = findingFolders ? "" : foldAllBtn("data-folders-fold", "folders", listing.folders.filter((f) => folderKids(f.id).length).map((f) => f.id));
    // The tags and the canvas tags: a tree on `/`, or all in a row with their whole names.
    sideTagLabels.clear();
    const tagList = (o: { scope: "tag" | "ctag"; labels: readonly string[]; shown: keyof typeof SIDE_SHOWN; word: string; cls: string; n: (id: string) => number; active: (id: string) => boolean; title?: (id: string) => string | undefined; /** The other kind's tags (under their line): their own keys. */ prefix?: string; menu: (id: string, own: boolean, nested: boolean, label: string) => string }): { rows: string; head: string; find: string; empty: string | null } => {
      const nodes = pathNodes([...o.labels].sort((a, b) => (su().sideSort[o.scope] === "za" ? b.localeCompare(a) : a.localeCompare(b))).map((l) => ({ id: l, name: l, value: l })));
      const kids = new Map<string | null, typeof nodes>();
      for (const t of nodes) kids.set(t.parent, [...(kids.get(t.parent) ?? []), t]);
      const full = (id: string): string => sideTagLabels.get(`${o.scope}:${id}`) ?? id;
      for (const t of nodes) sideTagLabels.set(`${o.scope}:${t.id}`, t.value ?? (t.parent ? `${full(t.parent)}/${t.name}` : t.name));
      const pre = o.prefix ?? "";
      const parents = nodes.filter((t) => kids.has(t.id)).map((t) => `${pre}${o.scope}:${t.id}`);
      sideTagParents.set(`${pre}${o.scope}`, parents);
      const words = sideFind[o.scope].trim().replace(/^#/, ""); // (the rows show a tag as #name)
      const finding = words !== "";
      const found = treeSearch(nodes, (t) => t.parent, (t) => t.id, words);
      const hit = new Set(found.hits.map((t) => t.id));
      const row = (t: (typeof nodes)[number], label: string, opts: { depth?: number; cls: string; before?: string }): string => {
        const title = o.title?.(t.id);
        return item(`${pre}${o.scope}:${t.id}`, `#${esc(label)}`, o.n(t.id), { ...opts, ...(title || opts.before !== undefined ? { title: title ?? `#${esc(full(t.id))}` } : {}), extra: o.menu(t.id, t.value !== null, kids.has(t.id), full(t.id)) });
      };
      const tree = (root: (typeof nodes)[number]): string =>
        walkTree([root], (t) => (kids.get(t.id) ?? []).filter((k) => found.keep.has(k.id)), (t) => finding || isOpen(`${pre}${o.scope}:${t.id}`), (t, at) =>
          row(t, t.name, { depth: at.depth, cls: "tree-row", before: treeGuides(at.depth, at.last, at.conts) + treeSlot(at, `data-tag-twist="${pre}${o.scope}:${esc(t.id)}"`) }),
        );
      const rows = su().tagsInline
        ? capped(o.shown, nodes.filter((t) => t.value !== null && hit.has(t.id)).map((t) => ({ active: o.active(t.id), html: row(t, t.value!, { cls: o.cls }) })), finding)
        : capped(o.shown, (kids.get(null) ?? []).filter((t) => found.keep.has(t.id)).map((t) => ({ active: nodes.some((x) => (x.id === t.id || x.id.startsWith(`${t.id}/`)) && o.active(x.id)), html: tree(t) })), finding);
      const view = su().tagsInline ? "Show as a tree" : "Show in a row";
      const head = (nodes.length ? `<button type="button" class="side-add" data-tags-view aria-label="${view}" title="${view}">${su().tagsInline ? ICONS.listTree : ICONS.wrapText}</button>` : "") + (o.labels.length > 1 ? sortBtn(o.scope) : "") + (su().tagsInline || finding ? "" : foldAllBtn(`data-tags-fold="${o.scope}"`, o.word, parents));
      return { rows, head, find: nodes.length ? findBox(o.scope, o.word) : "", empty: finding ? `No ${o.word} match.` : null };
    };
    const tagMenu = (id: string, own: boolean, nested: boolean, label: string): string =>
        more("tag", id, label, [
          { attr: "data-tag-action", value: "rename", label: "Rename", hint: nested ? "With the tags nested under it" : "On every item that has it", icon: ICONS.textCursorInput, aria: `Rename tag ${label}` },
          ...(own ? [{ attr: "data-tag-action", value: "delete", label: "Delete", hint: nested ? "Items and nested tags stay" : "The items stay", icon: ICONS.trash2, aria: `Delete tag ${label}`, danger: true }] : []),
        ]);
    const tagSection = tagList({
      scope: "tag",
      labels: [...tagCounts.values()].map((c) => c.label),
      shown: "tags",
      word: "tags",
      cls: "is-tag",
      n: (id) => counts.tagsUnder.get(id) ?? 0,
      active: (id) => picked.has(`tag:${id}`),
      menu: tagMenu,
    });
    // (the other kind's tags: the same list, under their line)
    const otherTags = oc && oc.tags.size ? tagList({ scope: "tag", labels: [...oc.tags.values()].map((c) => c.label), shown: "otherTags", word: "tags", cls: "is-tag", n: (id) => oc.tagsUnder.get(id) ?? 0, active: (id) => scope === `${OTHER}tag:${id}`, prefix: OTHER, menu: tagMenu }) : null;
    const canvasTagSection = tagList({
      scope: "ctag",
      labels: [...canvasTags.values()].map((c) => c.label),
      shown: "ctags",
      word: "canvas tags",
      cls: "is-tag is-canvas-tag",
      n: (id) => canvasTagAssets(id).size,
      active: (id) => scope === `ctag:${id}`,
      title: (id) => {
        const c = canvasTags.get(id);
        return c && `On ${plural(c.objects, "item")}. Canvases: ${esc([...c.canvases].slice(0, 6).map(crumbOf).join("; "))}${c.canvases.size > 6 ? ` and ${c.canvases.size - 6} more` : ""}. ${c.assets.size} from the library`;
      },
      menu: (id, own, nested, label) =>
        more("ctag", id, label, [
          { attr: "data-ctag-action", value: "rename", label: "Rename", hint: nested ? "With the tags nested under it" : "On every canvas that has it", icon: ICONS.textCursorInput, aria: `Rename canvas tag ${label}` },
          ...(own ? [{ attr: "data-ctag-action", value: "delete", label: "Delete", hint: nested ? "Canvases and nested tags stay" : "The canvases stay", icon: ICONS.trash2, aria: `Delete canvas tag ${label}`, danger: true }] : []),
        ]),
    });
    // Saved searches, one click away, each with the look it was saved with: in the person's order, with a name of their own and how many each finds.
    const savedList = parseSaved(settings.get(savedKey())) ?? [];
    const savedWay = su().sideSort.saved;
    const savedShown = savedWay === "own" ? savedList : [...savedList].sort((a, b) => savedWay === "many" ? (savedCount(b.q, b.m) ?? 0) - (savedCount(a.q, a.m) ?? 0) || (a.n || a.q).localeCompare(b.n || b.q) : savedWay === "za" ? (b.n || b.q).localeCompare(a.n || a.q) : (a.n || a.q).localeCompare(b.n || b.q));
    const savedRows = savedShown.map((s) => {
      const at = savedList.indexOf(s);
      const label = s.n || s.q;
      const id = `${s.m}|${s.q}`;
      const rows: SideRow[] = [
        { attr: "data-saved-action", value: "rename", label: "Rename", hint: "A name of its own; its words stay its search", icon: ICONS.textCursorInput, aria: `Rename saved search ${label}` },
        { attr: "data-saved-action", value: "look", label: "Update", hint: "To the layout, columns and sort shown now", icon: ICONS.refresh, aria: `Update ${label} to the layout shown now` },
        // (moved only in your order: in another order its place is not where it shows)
        ...(savedWay === "own" && at > 0 ? [{ attr: "data-saved-action", value: "up", label: "Move up", hint: "Earlier in the list", icon: ICONS.arrowUp, aria: `Move ${label} up` }] : []),
        ...(savedWay === "own" && at < savedList.length - 1 ? [{ attr: "data-saved-action", value: "down", label: "Move down", hint: "Later in the list", icon: ICONS.arrowDown, aria: `Move ${label} down` }] : []),
        { attr: "data-saved-action", value: "delete", label: "Delete", hint: "Not saved any more; nothing else changes", icon: ICONS.trash2, aria: `Delete saved search ${label}`, danger: true },
      ];
      // A row as every list of the sidebar has one (the folders' own): its icon, its name, how many it finds, its ⋯ when the pointer is on it.
      const look = s.look ? ` · opens as ${s.look.layout === "list" ? "a list" : "thumbnails"}` : "";
      return {
        active: false,
        html: item(`saved:${id}`, esc(label), savedCount(s.q, s.m), { icon: ICONS.savedSearch, cls: "tree-row", drag: savedWay === "own" && savedList.length > 1, attrs: `data-saved-search="${esc(s.q)}" data-saved-way="${s.m}"`, title: `${s.n ? `${esc(s.n)}: ` : ""}Search for ${esc(s.q)}${look}`, extra: more("saved", id, label, rows) }),
      };
    });
    const scopeName = scopeNameOf(tagCounts);
    side.dataset["open"] = String(sideOpen);
    const html = `
      <button type="button" class="side-collapse" data-side-toggle aria-expanded="${sideOpen}">${ICONS.panelLeft}<span class="side-label">${notesOnly ? "Notes" : "Library"}: ${esc(scopeName)}</span>${sideOpen ? ICONS.chevronUp : ICONS.chevronDown}</button>
      <div class="side-body">
        <ul class="side-list side-views">
          ${item("all", notesOnly ? "All notes" : hiddenMode ? "All hidden items" : "All items", hiddenMode ? counts.hidden : counts.shown, { icon: ICONS.images })}
          ${item("favorites", "Favourites", counts.favourites, { icon: ICONS.star })}
          ${item("unfiled", "Unfiled", counts.unfiled, { icon: ICONS.folderX })}
          ${oc ? ((l) => l.html + (l.open ? item(`${OTHER}all`, "All notes", otherNotes.length, { icon: hiddenMode ? ICONS.eye : ICONS.eyeClosed, title: hiddenMode ? "Every note that is not hidden" : "Every hidden note, beside the others" }) : ""))(kindLine("views", otherNotes.length, "notes")) : ""}
          ${notesOnly || pagesNow() ? "" : item("similar", "Similar pictures", similar().reduce((n, g) => n + g.length, 0), { icon: ICONS.copyCheck })}
          ${!notesOnly && (counts.missing || scope === "missing") ? item("missing", "Missing", counts.missing, { icon: ICONS.fileMissing }) : ""}
          ${!notesOnly && desktopBridge() ? item("trash", "Trash", trashCount, { icon: ICONS.trashBin }) : ""}
        </ul>
        ${section(
          "folders",
          "Folders",
          (listing.folders.length > 1 ? sortBtn("folders") : "") + foldAll + addBtn('data-folder-action="new" data-id="" data-testid="folder-new"', "New folder"),
          `${listing.folders.length ? findBox("folders", "folders") : ""}<ul class="side-list" data-testid="folder-tree">
            ${naming?.kind === "new" && naming.parent === null ? nameInput("", "Name of the new folder") : ""}
            ${capped("folders", [...folderSorted(listing.folders.filter((f) => pinnedNow.has(f.id))), ...folderSorted(listing.folders.filter((f) => f.parentId === null && !pinnedNow.has(f.id) && (!foldersKept || foldersKept.has(f.id))))].map((f) => ({ html: `<li class="folder-group${folderKids(f.id).length && (findingFolders || !su().folded.includes(f.id)) ? " is-open" : ""}"><ul class="folder-group-list">${treeOf(f)}</ul></li>`, active: pinnedNow.has(f.id) || [...scopeFolders(scope), naming?.kind === "rename" ? naming.id : "", naming?.kind === "new" ? (naming.parent ?? "") : ""].some((id) => id && folderSubtree(listing!.folders, f.id).has(id)) })), findingFolders) || (naming || otherFolders.length ? "" : `<li class="side-empty">${findingFolders ? "No folders match." : "No folders yet."}</li>`)}
            ${otherFolders.length ? `<li class="side-sep"><button type="button" class="side-sep-btn" data-show-all="other-folders" data-view-state data-testid="other-folders" aria-expanded="${othersOpen}" aria-label="Other folders" title="${othersOpen ? "Fold" : "Show"} the folders with no note">${othersOpen ? ICONS.chevronDown : ICONS.chevronRight}<span class="side-n">${others.length}</span></button></li>${othersOpen ? otherFolders.map((f) => `<li class="folder-group${kidsIn(below, f.id).length && (findingFolders || !su().folded.includes(f.id)) ? " is-open" : ""}"><ul class="folder-group-list">${treeOf(f, below)}</ul></li>`).join("") : ""}` : ""}
            ${otherPool.length ? ((l) => l.html + (l.open ? capped("otherFolders", folderSorted(otherPool.filter((f) => !(f.parentId && otherPool.some((x) => x.id === f.parentId)) && (!foldersKept || foldersKept.has(f.id)))).map((f) => ({ html: `<li class="folder-group${kidsIn(otherPool, f.id, false).length && (findingFolders || !su().folded.includes(f.id)) ? " is-open" : ""}"><ul class="folder-group-list">${treeOf(f, otherPool, true)}</ul></li>`, active: scope === `${OTHER}folder:${f.id}` })), findingFolders) : ""))(kindLine("folders", otherNotes.length, "folders")) : ""}
          </ul>`,
        )}
        ${notesOnly ? "" : section(
          "types",
          "File types",
          typeCounts.size > 1 ? sortBtn("types") : "",
          `<ul class="tag-cloud type-cloud" data-testid="type-list">
            ${
              capped("types", [...typeCounts]
                .sort((a, b) => (su().sideSort.types === "many" ? b[1] - a[1] : 0) || (su().sideSort.types === "za" ? b[0].localeCompare(a[0]) : a[0].localeCompare(b[0])))
                .map(([k, n]) => ({ html: item(`ext:${k}`, `.${esc(k.toUpperCase())}`, n, { cls: "is-tag is-type" }).replace("<button ", `<button title="Files ending in .${esc(k)}" `), active: picked.has(`ext:${k}`) }))) || `<li class="side-empty">No files yet.</li>`
            }
          </ul>`,
        )}
        ${section(
          "tags",
          "Tags",
          tagSection.head,
          `${tagSection.find}<ul class="${su().tagsInline ? "tag-cloud" : "side-list"}" data-testid="tag-list">
            ${tagSection.rows || `<li class="side-empty">${tagSection.empty ?? "No tags yet. Add them in the details."}</li>`}
            ${otherTags ? ((l) => l.html + (l.open ? otherTags.rows : ""))(kindLine("tags", oc!.tags.size, "tags")) : ""}
          </ul>`,
        )}
        ${notesOnly ? "" : section(
          "ctags",
          "Canvas tags",
          canvasTagSection.head,
          `${canvasTagSection.find}<ul class="${su().tagsInline ? "tag-cloud" : "side-list"}" data-testid="canvas-tag-list">
            ${canvasTagSection.rows || `<li class="side-empty">${canvasTagSection.empty ?? "No tags on canvases yet. Tag items on a canvas (Layers panel)."}</li>`}
          </ul>`,
        )}
        ${!notesOnly && savedRows.length ? section("saved", "Saved searches", savedRows.length > 1 ? sortBtn("saved") : "", `<ul class="side-list" data-testid="side-saved">${capped("saved", savedRows)}</ul>`) : ""}
      </div>`;
    // Drawn again only when something in it changed (a redraw for a pick or a look read leaves it, its scroll and its input alone).
    if (html + su().sections.join() === lastSideHtml && side.firstElementChild) return;
    lastSideHtml = html + su().sections.join();
    // (the box being typed in is drawn again: the keyboard stays in it, at the same place)
    const typing = document.activeElement instanceof HTMLInputElement && side.contains(document.activeElement) && document.activeElement.dataset["sideFind"] ? { id: document.activeElement.dataset["sideFind"], at: document.activeElement.selectionStart } : null;
    side.innerHTML = html;
    // The sections in the order chosen (dragged by their heads), kept with the library's layout.
    const secs = new Map([...side.querySelectorAll<HTMLElement>("[data-sec]")].map((s) => [s.dataset["sec"]!, s]));
    const last = [...secs.values()].at(-1);
    const after = last?.nextSibling ?? null;
    for (const id of su().sections) {
      const s = secs.get(id);
      if (s && last?.parentNode) last.parentNode.insertBefore(s, after);
    }
    const box = typing && side.querySelector<HTMLInputElement>(`[data-side-find="${typing.id}"]`);
    if (box) {
      box.focus();
      box.setSelectionRange(typing!.at, typing!.at);
    }
    const input = side.querySelector<HTMLInputElement>(".side-name");
    if (input) {
      input.focus();
      input.select();
    }
  };

  /** The details of several picked assets: what can be done to all of them at once. */
  const renderBulk = (): void => {
    const hashes = [...picked];
    const ents = hashes.map(entryOf).filter((x): x is CatalogListing["entries"][number] => !!x);
    const n = hashes.length;
    const allFav = ents.length > 0 && ents.every((e) => meta(e).favorite);
    const allHidden = ents.length > 0 && ents.every((e) => meta(e).hidden);
    const unused = ents.filter((e) => e.instances === 0).length;
    const placeable = ents.filter((e) => e.present).length;
    const dis = session.readOnly ? " disabled" : "";
    const bytes = ents.reduce((t, e) => t + e.size, 0);
    inspector.dataset["hash"] = "";
    keepDetails();
    inspector.innerHTML = `
      <div class="asset-insp-head">
        <h2>${n} selected</h2>
        <button type="button" class="assets-btn is-icon" data-action="clear" aria-label="Clear the selection" title="Clear the selection (Esc)">${ICONS.x}</button>
      </div>
      <div class="asset-quick">
        <button type="button" class="assets-btn is-icon" data-action="favorite-all" data-testid="bulk-favorite" aria-pressed="${allFav}" aria-label="${allFav ? "Remove all from favourites" : "Add all to favourites"}" title="${allFav ? "Remove all from favourites" : "Add all to favourites"}"${dis}>${ICONS.star}</button>
        <button type="button" class="assets-btn is-icon" data-action="hide-all" data-testid="bulk-hide" aria-pressed="${allHidden}" aria-label="${allHidden ? "Show them again in the library" : "Hide them from the library"}" title="${allHidden ? "Show them again in the library" : "Hide them from the library (they stay in the Hidden list)"}"${dis}>${ICONS.eyeClosed}</button>
        <span class="split"><button type="button" class="assets-btn is-primary" data-action="place-all" data-testid="bulk-place"${placeable ? "" : " disabled"}${dis} title="Place them on the open canvas, in a grid">${ICONS.mapPin}<span>Place ${placeable}</span></button><button type="button" class="assets-btn is-primary is-icon" data-action="place-all-menu" data-testid="bulk-place-menu" data-arrow-only${placeable ? "" : " disabled"}${dis} aria-haspopup="menu" aria-label="Place them on another canvas or a new one" title="Place them on another canvas or a new one">${ICONS.chevronDown}</button></span>
      </div>
      <div class="asset-facts"><span>${fmtBytes(bytes)} in all</span><span>${unused} of ${n} not used on any canvas</span>${(() => {
        // picked items a search or filter now hides still count (and what is done here is done to them): said here, with a button to drop them
        const shown = new Set(filtered());
        const hidden = hashes.filter((h) => !shown.has(h)).length;
        return hidden ? `<span>${hidden} of ${n} not shown by the search or filter</span><button type="button" class="assets-btn" data-action="drop-hidden" data-testid="bulk-hidden" title="What is done here is done to them too">Keep ${n - hidden} shown</button>` : "";
      })()}</div>
      ${tagsAndFolderHtml(ents, true)}
      <div class="asset-actions">
        <button type="button" class="assets-btn" data-action="rename-all" data-testid="bulk-rename" title="Rename together (F2)"${dis}>${ICONS.textCursorInput}<span>Rename ${n}…</span></button>
        ${session.readOnly ? "" : `<button type="button" class="assets-btn" data-action="thumb-all" data-testid="bulk-thumb" aria-haspopup="dialog" title="Custom thumbnail">${ICONS.fileImage}<span>Thumbnail…</span></button>`}
        <button type="button" class="assets-btn" data-action="slideshow-all" data-testid="bulk-slideshow" title="Play the selected items as a slideshow">${ICONS.presentation}<span>Slideshow of these</span></button>
        <button type="button" class="assets-btn" data-action="export-files-all" data-testid="bulk-export-files" title="${EXPORT_WORDS.zip("items").hint}: a plain ZIP that any tool opens"${placeable ? "" : " disabled"}>${ICONS.fileArchive}<span>${EXPORT_WORDS.zip("items").label}</span></button>
        <button type="button" class="assets-btn" data-action="export-all" data-testid="bulk-export" title="The selected items with their tags, notes and folders: ${EXPORT_WORDS.canvast("items").hint}"${placeable ? "" : " disabled"}>${ICONS.fileOutput}<span>${EXPORT_WORDS.canvast("items").label}</span></button>
        <button type="button" class="assets-btn is-danger" data-action="delete-all" data-testid="bulk-delete" title="Delete those on no canvas"${unused ? "" : " disabled"}${dis}>${ICONS.trash2}<span>Delete ${unused} unused</span></button>
        ${unused < n ? `<p class="asset-note">${n - unused} in use ${n - unused === 1 ? "is" : "are"} kept: remove their instances from the canvases first, or delete them everywhere.</p>
          <button type="button" class="assets-btn is-danger" data-action="delete-everywhere" data-testid="bulk-delete-everywhere"${dis}>${ICONS.trash2}<span>Delete ${n} everywhere…</span></button>` : ""}
      </div>`;
  };

  const renderInspector = (): void => {
    if (TRASH_WORD.test(search.value)) return trashView.drawDetails();
    if (picked.size > 1) {
      inspector.hidden = false;
      renderBulk();
      return;
    }
    const e = selected ? entryOf(selected) : undefined;
    const m = listing?.missing.find((x) => x.hash === selected);
    if (!e && !m) {
      // the panel keeps its place with nothing picked (so the grid does not change width when a pick ends)
      inspector.hidden = narrow.matches;
      inspector.dataset["hash"] = "";
      keepDetails();
      inspector.innerHTML = `<p class="asset-note asset-insp-empty" data-testid="inspector-empty">Select an item to see its details. Several selected: their tags and folder together.</p>`;
      placeProps(null);
      return;
    }
    inspector.hidden = false;
    // Keep a half-typed tag (and its focus) when the inspector re-renders for the same asset.
    const typing = inspector.dataset["hash"] === selected ? pq<HTMLInputElement>(".tag-input") : null;
    const draft = typing?.value ?? "";
    const hadFocus = !!typing && document.activeElement === typing;
    // The same for the note or a field being typed in: its text, caret and scroll stay.
    const act = document.activeElement;
    const editing = inspector.dataset["hash"] === selected && act instanceof HTMLElement && pcontains(act) && act.dataset["prop"] ? (act as HTMLInputElement | HTMLTextAreaElement) : null;
    const kept = editing && { prop: editing.dataset["prop"]!, value: editing.value, start: editing.selectionStart, end: editing.selectionEnd, top: editing.scrollTop };
    const itemBox = inspector.dataset["hash"] === selected && act instanceof HTMLInputElement && act.classList.contains("field-item-input") ? { prop: act.closest<HTMLElement>(".field-list")!.dataset["prop"]!, value: act.value } : null;
    if (blankField !== selected) blankField = null; // (the new row of another item goes; this item's stays, also when it was added before the details had caught up with it)
    inspector.dataset["hash"] = selected!;
    const instances = e?.instances ?? m!.instances;
    const where = session.current && session.tree ? crumbOf(session.current.canvasId) : "the open canvas";
    // A long list shows its first canvases and a button for the rest.
    if (placesOf !== selected) {
      placesOf = selected;
      openLists.clear();
    }
    const placesAll = openLists.has("places");
    const placesCap = capList(places, PLACES_SHOWN, placesAll, 1);
    const placesShown = placesCap.shown;
    const placeRows = placesShown
      .map(
        (p) => `<li><span class="asset-place-name" title="${esc(p.boardName)} › ${esc(p.canvasName)}"><span class="asset-place-board">${esc(p.boardName)} ›</span> ${esc(p.canvasName)}</span><span class="asset-place-n layer-count" title="${plural(p.ids.length, "time")} on this canvas">${p.ids.length}</span>
          <button type="button" class="assets-btn is-icon" data-action="show" data-canvas="${p.canvasId}" data-testid="asset-show"
            aria-label="Show ${plural(p.ids.length, "instance")} on ${esc(p.boardName)} › ${esc(p.canvasName)}" title="Show it on this canvas">${ICONS.locate}</button></li>`,
      )
      .join("");
    const ro = session.readOnly ? ` disabled title="Read-only: ${readOnlyWhy()}"` : "";
    const fav = e ? meta(e).favorite : false;
    const hid = e ? meta(e).hidden : false;
    keepDetails();
    // (in the order they were put in: `sortableSections`)
    const detail: Record<(typeof DETAIL_SECTIONS)[number], () => string> = {
      file: () => `${e ? marksHtml(e) : ""}${e && noteKindOf(e.name) ? `<section class="asset-sec asset-file" data-testid="asset-file-info"><h3>A note</h3><p class="asset-note">Open it (double-click) to read and write it in the notes editor. Its file stays plain text other apps read. Tag it <em>template</em> to offer it in the / menu of every note.</p></section>` : e && viewKindNamed(e.name) ? `<section class="asset-sec asset-file" data-testid="asset-file-info"><h3>${esc(describeFile(e.name, e.type).category)}</h3><p class="asset-note">Open it (double-click) to see it here. It is kept exactly as it is. If it cannot be read, its card is shown.</p></section>` : e && isCard(e) && !isFontFile(e) ? (() => { const d = describeFile(e.name, e.type); return `<section class="asset-sec asset-file" data-testid="asset-file-info"><h3>${isArtFile(e.name) ? "An art file" : "No preview for this file"}</h3><p class="asset-note">${isAutoCopy(e.name) ? `${AUTO_COPY_NOTE} ` : ""}${esc(d.category)} (${esc(d.chip)}). It is kept exactly as it is and shown as ${isArtFile(e.name) ? "the picture it keeps, when it keeps one" : "a card"}. ${esc(d.todo)}</p></section>`; })() : ""}`,
      organize: () => (e ? organizeHtml(e) : ""),
      notes: () => (e ? notesHtml(e) : ""),
      links: () => `<section class="asset-sec" data-testid="asset-backlinks" hidden><h3>Linked from <span class="layer-count" data-count></span></h3><ul class="asset-places"></ul></section><section class="asset-sec" data-testid="asset-outlinks" hidden><h3>Links <span class="layer-count" data-count></span></h3><ul class="asset-places"></ul></section><section class="asset-sec" data-testid="asset-footnotes" hidden><h3>Footnotes <span class="layer-count" data-count></span></h3><ul class="asset-places"></ul></section>`,
      where: () => `${copiesHtml(e)}<section class="asset-sec asset-where">
        <h3 data-testid="asset-usage">${instances ? `Used on ${plural(places.length || (e?.canvases ?? m!.canvases), "canvas", "canvases")} <span class="asset-place-total">(${plural(instances, "time")})</span>` : "Where it is used"}</h3>
        ${instances ? `<ul class="asset-places" data-testid="asset-places">${placeRows}</ul>
          ${placesCap.long ? showMoreButton({ open: placesAll, hidden: placesCap.hidden, attrs: `data-action="show-more" data-list="places" data-testid="asset-places-more"` }) : ""}` : `<p class="asset-note">Not used on any canvas.</p>`}
      </section>`,
    };
    inspector.innerHTML = `
      <div class="asset-insp-head">
        <h2 title="${esc(e ? `${e.name || "Untitled"} (double-click to rename)` : "Missing original")}">${esc(e ? e.name || "Untitled" : "Missing original")}</h2>
      </div>
      ${e ? `<div class="asset-preview-box"><button type="button" class="asset-preview thumb-slot" data-action="slide" data-testid="asset-preview" aria-label="Open slide view" title="Open in the viewer (double-click a card, or Enter)">${isFontFile(e) && !meta(e).thumb ? fontSampleHtml(e.name, false, FONT_SAMPLES[ui.fontSample]) : !hasThumb(e) && !meta(e).thumb ? fileTile(e) : `<img alt="Preview of ${esc(e.name)}" draggable="false" data-hash="${e.hash}" class="${Math.max(e.pixelW, e.pixelH) < THUMB_PX ? "is-pixelated" : ""}">`}</button></div>` : ""}
      ${
        e
          ? `<div class="asset-quick">
               <button type="button" class="assets-btn is-icon" data-action="favorite" data-testid="asset-favorite" aria-pressed="${fav}" aria-label="${fav ? "Remove from favourites" : "Add to favourites"}" title="${fav ? "Remove from favourites" : "Add to favourites"}"${session.readOnly ? " disabled" : ""}>${ICONS.star}</button>
               <button type="button" class="assets-btn is-icon" data-action="hide" data-testid="asset-hide" aria-pressed="${hid}" aria-label="${hid ? "Show it again in the library" : "Hide it from the library"}" title="${hid ? "Show it again in the library" : "Hide it from the library (it stays in the Hidden list)"}"${session.readOnly ? " disabled" : ""}>${ICONS.eyeClosed}</button>
               ${session.readOnly ? "" : `<button type="button" class="assets-btn is-icon" data-action="thumb" data-testid="asset-thumb" aria-haspopup="dialog" aria-label="Custom thumbnail" title="Custom thumbnail">${ICONS.fileImage}</button>`}
               ${e.present ? `<span class="split"><button type="button" class="assets-btn is-primary" data-action="place" data-testid="asset-place"${ro} title="Place on ${esc(where)}" aria-label="Place on canvas">${ICONS.mapPin}<span>Place</span></button><button type="button" class="assets-btn is-primary is-icon" data-action="place-menu" data-testid="asset-place-menu" data-arrow-only${ro} aria-haspopup="menu" aria-label="Place on another canvas or a new one" title="Place on another canvas or a new one">${ICONS.chevronDown}</button></span>` : ""}
             </div>`
          : ""
      }
      <details class="asset-facts asset-more" data-testid="asset-metadata" data-metadata${detailsOpen ? " open" : ""}>
        <summary title="The file's details">${ICONS.info}${e ? `<span class="ext-chip">${esc(chipOf(e.name, e.type))}</span>${!isCard(e) ? `<span>${e.pixelW} × ${e.pixelH} px</span>` : ""}<span>${fmtBytes(e.size)}</span>` : "<span>Details</span>"}</summary>
        <div data-metadata-body></div>
        <h4>File</h4>
        <dl>
          ${e ? `<dt>Type</dt><dd>${esc(e.type || "Unknown")}</dd><dt>Size</dt><dd>${fmtBytes(e.size)}</dd>` : ""}
          ${e && !isCard(e) ? `<dt>Pixels</dt><dd>${e.pixelW} × ${e.pixelH}</dd>` : ""}
          ${e ? `<dt>Imported</dt><dd>${new Date(e.importedAt).toLocaleString()}</dd>` : ""}
          <dt data-file-place hidden>In</dt><dd data-file-place hidden></dd>
          <dt>Hash</dt><dd class="asset-hash">${selected}</dd>
        </dl>
      </details>
      ${e && !e.present ? `<p class="asset-warn" data-testid="asset-gone">${session.storage?.folderSync ? "Its file is not in the workspace folder. Put it back, or use Find moved files under Missing." : "The file is missing from storage. Import the same file again to restore it everywhere."}</p>` : ""}
      ${m ? `<p class="asset-warn" data-testid="asset-missing-help">Instances use a file that is not stored. Import the same file again to restore all ${instances} of them.</p>` : ""}
      ${ui.detailSections.map((id) => `<div class="asset-dsec" data-dsec="${id}">${detail[id as (typeof DETAIL_SECTIONS)[number]]()}</div>`).join("")}
      <div class="asset-actions">
        ${e ? `<button type="button" class="assets-btn" data-action="rename" data-testid="asset-rename" title="Rename it, or change its extension (F2)"${ro}>${ICONS.textCursorInput}<span>Rename</span></button>` : ""}
        ${e?.present ? `<button type="button" class="assets-btn" data-action="download" data-testid="asset-download" title="Save a copy of the file">${ICONS.download}<span>Download</span></button>` : ""}
        ${
          !e?.present ? ""
          : desktopBridge() ? (meta(e).hidden ? (session.storage?.hidden?.isOpen() ? `<button type="button" class="assets-btn" data-action="open-app" data-testid="asset-open-app" title="Open in the system's app">${ICONS.externalLink}<span>Open externally</span></button>` : "") : `<button type="button" class="assets-btn" data-action="open-app" data-testid="asset-open-app" title="Open it in the app your system uses for this kind of file">${ICONS.externalLink}<span>Open externally</span></button><button type="button" class="assets-btn" data-action="show-file" data-testid="asset-show-file" title="Show in the file manager">${ICONS.folderSearch}<span>Show in folder</span></button>`)
          : fileActionsOf(e.name, e.type).canOpen ? `<button type="button" class="assets-btn" data-action="open-tab" data-testid="asset-open-tab" title="Show it in a new browser tab">${ICONS.externalLink}<span>Open in tab</span></button>`
          : ""
        }
        ${e?.present && editInPhotoCraft && !meta(e).hidden && editableInPhotoCraft(e.name, e.type) ? `<button type="button" class="assets-btn" data-action="photocraft" data-testid="asset-photocraft" title="Edit in PhotoCraft (saves a copy)">${ICONS.photoCraft}<span>Edit in PhotoCraft</span></button>` : ""}
        ${e?.present ? `<button type="button" class="assets-btn" data-action="export" data-testid="asset-export" title="With its tags, notes and folder: ${EXPORT_WORDS.canvast("item").hint}">${ICONS.fileOutput}<span>${EXPORT_WORDS.canvast("item").label}</span></button>` : ""}
        ${e ? `<button type="button" class="assets-btn is-danger" data-action="${instances > 0 ? "delete-everywhere" : "delete"}" data-testid="asset-delete" title="${instances > 0 ? "Delete it from the library and from every canvas it is on" : "Delete it from the library"}"${ro}>${ICONS.trash2}<span>Delete…</span></button>` : ""}
      </div>`;
    for (const h of pqa<HTMLElement>("[data-dsec] h3")) {
      h.draggable = true;
      h.tabIndex = 0;
      h.title = "Drag to move this section (or Alt+Up and Alt+Down on its name)";
    }
    placeProps(e?.hash ?? null);
    if (e?.present && !isCard(e)) void fillMetadata(e.hash, e.type);
    // (where its file is, in the desktop app; a hidden item's name on disk is encrypted, and says nothing)
    if (e && desktopBridge() && !meta(e).hidden) {
      const hash = e.hash;
      void session.storage?.originals.fileOf(hash).then((path: string | null) => {
        if (!path || inspector.dataset["hash"] !== hash) return;
        for (const el of pqa<HTMLElement>("[data-file-place]")) el.hidden = false;
        pq<HTMLElement>("dd[data-file-place]")!.textContent = path;
      }, () => undefined);
    }
    if (e) void vw.fillLinks(e.hash);
    const prev = pq<HTMLImageElement>(".asset-preview img");
    if (prev) loadThumb(prev);
    const sample = pq<HTMLElement>(".asset-preview .font-sample");
    if (sample && e) void showFont(sample, e.hash, async () => (await assets.record(e.hash))?.blob);
    const tagInput = pq<HTMLInputElement>(".tag-input");
    if (tagInput && draft) tagInput.value = draft;
    if (tagInput && hadFocus) tagInput.focus();
    if (itemBox) {
      const box = pq<HTMLInputElement>(`[data-prop="${itemBox.prop}"] .field-item-input`);
      if (box) {
        box.value = itemBox.value;
        box.focus();
      }
    }
    const back = kept && pq<HTMLInputElement | HTMLTextAreaElement>(`[data-prop="${kept.prop}"]`);
    if (kept && back) {
      back.value = kept.value;
      back.focus();
      back.setSelectionRange(kept.start, kept.end);
      back.scrollTop = kept.top;
    }
    if (focusGrip !== null) pq<HTMLElement>(`.field-grip[data-index="${focusGrip}"]`)?.focus();
    focusGrip = null;
    // The viewer's favourite button follows the stored state.
    if (e && vw.slideHash === e.hash) viewer.querySelector<HTMLElement>('[data-act="favorite"]')!.setAttribute("aria-pressed", String(fav));
  };

  /** What the file says about itself, put in the details panel when it has read it (ADR 0138). */
  const fillMetadata = async (hash: string, type: string): Promise<void> => {
    const video = /^(video|audio)\//.test(type);
    if (video && (entryOf(hash)?.size ?? 0) > 100 * 2 ** 20) return; // (known from its entry: a long film is not read whole only to be left alone)
    const rec = await assets.record(hash).catch(() => undefined);
    if (!rec) return;
    if (video && rec.blob.size > 100 * 2 ** 20) return;
    const bytes = new Uint8Array(await (video ? rec.blob : rec.blob.slice(0, 2 * 2 ** 20)).arrayBuffer());
    const { rows } = await readMetadata(bytes, type);
    const box = pq<HTMLElement>("[data-metadata]");
    if (!box || inspector.dataset["hash"] !== hash || !rows.length) return;
    const groups = new Map<string, MetaRow[]>();
    for (const r of rows) (groups.get(r.group) ?? groups.set(r.group, []).get(r.group)!).push(r);
    box.querySelector("[data-metadata-body]")!.innerHTML = [...groups].map(([g, rs]) => `<h4>${esc(g)}</h4><dl>${rs.map((r) => `<dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd>`).join("")}</dl>`).join("");
  };

  /**
   * The tags and the folder of one asset or of several picked ones, the same for both: each tag on any of them, with (for several) how
   * many have it, × to take it off all of them and + to put it on the rest; a field that suggests the library's tags; where they are, and
   * Organize, which moves them to a folder and makes one.
   */
  const tagsAndFolderHtml = (ents: ReadonlyArray<CatalogListing["entries"][number]>, bulk: boolean): string => {
    const n = ents.length;
    const dis = session.readOnly ? " disabled" : "";
    const on = new Map<string, { label: string; k: number }>();
    for (const e of ents) for (const t of meta(e).tags) {
      const c = on.get(t.toLowerCase());
      if (c) c.k++;
      else on.set(t.toLowerCase(), { label: t, k: 1 });
    }
    const chips = [...on.values()].sort((a, b) => b.k - a.k || a.label.localeCompare(b.label)).map(({ label: t, k }) => {
      const some = bulk && k < n;
      return `<span class="tag-chip${some ? " is-partial" : ""}" data-tag-label="${esc(t)}"${session.readOnly ? "" : ' title="Double-click to rename this tag"'}>#${esc(t)}${
        some ? `<span class="tag-count" title="On ${k} of ${n}">${k}/${n}</span><button type="button" data-action="tag-all" data-tag="${esc(t)}" aria-label="Add tag ${esc(t)} to all ${n}" title="Add to all ${n}"${dis}>+</button>` : ""
      }<button type="button" data-action="untag" data-tag="${esc(t)}" aria-label="Remove tag ${esc(t)}${bulk ? ` from all ${n}` : ""}" title="Remove${bulk ? ` from all ${n}` : ""}"${dis}>×</button></span>`;
    });
    const chipsCap = capList(chips, DETAIL_TAGS_SHOWN, openLists.has("tags"));
    const known = (pagesNow() ? [...countSide(listing!).tags.values()].map((t) => t.label) : [...new Set(listing!.entries.flatMap((e) => meta(e).tags))]).filter((t) => !on.has(t.toLowerCase())).sort((a, b) => a.localeCompare(b));
    const folders = listing!.folders;
    // (where they are: the one folder, or each with how many, the fullest first)
    const inFolder = new Map<string, number>();
    for (const e of ents) inFolder.set(meta(e).folderIds[0] ?? "", (inFolder.get(meta(e).folderIds[0] ?? "") ?? 0) + 1);
    const whereName = (id: string): string => (id ? folderPath(folders, id).join(" › ") : UNFILED_CHOICE.name);
    const where = inFolder.size === 1 ? whereName([...inFolder.keys()][0]!) : "";
    // (several folders: a row each, the fullest first, and the long list folded as every other)
    const folderRows = [...inFolder].sort((x, y) => y[1] - x[1]).map(([id, k]) => `<li title="${esc(whereName(id))}: ${k} of ${n}"><span class="asset-place-name">${esc(whereName(id))}</span><span class="layer-count">${k}</span></li>`);
    const foldersCap = capList(folderRows, DETAIL_LINKS_SHOWN, openLists.has("folders"));
    return `
      <section class="asset-sec">
        <h3>${bulk ? "Tags of these" : "Tags"}</h3>
        <div class="tag-chips" data-testid="${bulk ? "bulk-tags" : "asset-tags"}">
          ${chipsCap.shown.join("")}
          <input class="tag-input${bulk ? " bulk-tag-input" : ""}" data-testid="${bulk ? "bulk-tag-input" : "asset-tag-input"}" list="tag-suggest" placeholder="${bulk ? `Add a tag to all ${n}` : "Add a tag"}" aria-label="${bulk ? "Add a tag to all selected" : "Add a tag"}" title="Type a tag (or several, with commas) and press Enter" maxlength="${MAX_TAG_TEXT}"${dis}>
          <datalist id="tag-suggest">${known.map((t) => `<option value="${esc(t)}"></option>`).join("")}</datalist>
        </div>
        ${chipsCap.long ? showMoreButton({ open: openLists.has("tags"), hidden: chipsCap.hidden, attrs: `data-action="show-more" data-list="tags" data-testid="asset-tags-more"` }) : ""}
        <h3 class="asset-sub">${bulk ? "Folder of these" : "Folder"}</h3>
        ${where ? `<p class="asset-where" data-testid="${bulk ? "bulk-folder-now" : "asset-folder-now"}">${esc(where)}</p>` : `<ul class="asset-places" data-testid="bulk-folder-now">${foldersCap.shown.join("")}</ul>${foldersCap.long ? showMoreButton({ open: openLists.has("folders"), hidden: foldersCap.hidden, attrs: `data-action="show-more" data-list="folders" data-testid="bulk-folders-more"` }) : ""}`}
        <button type="button" class="assets-btn" data-action="organize" data-testid="${bulk ? "bulk-organize" : "asset-organize"}" title="Move to a folder and add tags, from one list"${dis}>${ICONS.folderTree}<span>Organize…</span></button>
      </section>`;
  };

  /**
   * Organize: the tree chooser with a tab for the folder (an item is in one folder) and a tab for the tags (any number; `art/ink` is `ink` under `art`).
   * Nothing changes until Apply; then one change, which undo takes back as one.
   */
  const organizeItems = async (hashes: readonly string[]): Promise<void> => {
    if (!hashes.length || !listing) return;
    await ensure(hashes);
    const ents = hashes.flatMap((h) => { const e = entryOf(h); return e ? [e] : []; });
    const n = ents.length;
    if (!n) return;
    const stateOf = (k: number): ChoiceState => (k === 0 ? "off" : k === n ? "on" : "some");
    const counts = countSide(listing);
    const tagLabels = new Map<string, string>([...counts.tags.values()].map((t) => [t.label.toLowerCase(), t.label]));
    for (const e of ents) for (const t of meta(e).tags) if (!tagLabels.has(t.toLowerCase())) tagLabels.set(t.toLowerCase(), t);
    const tagNode = (label: string, on: number, used: number): { id: string; name: string; value: { on: number; used: number } } => ({ id: label.toLowerCase(), name: label, value: { on, used } });
    const tagNodes = (labels: ReadonlyArray<{ id: string; name: string; value: { on: number; used: number } }>): ChoiceNode[] =>
      pathNodes(labels).map((t) => ({ id: t.id, name: t.name, parent: t.parent, ...(t.value ? { state: stateOf(t.value.on), n: t.value.used } : { state: "off" as const, group: true }) }));
    const tagsOn = (key: string): number => ents.filter((e) => meta(e).tags.some((t) => t.toLowerCase() === key)).length;
    const done = await openTreeChooser({
      title: n === 1 ? `Organize “${ents[0]!.name || "Untitled"}”` : `Organize ${plural(n, "item")}`,
      applyLabel: "Apply",
      view: ui.chooser,
      onView: (v) => {
        ui.chooser = v;
        saveUi();
      },
      tabs: [
        folderTab({ ...UNFILED_CHOICE, state: stateOf(ents.filter((e) => !meta(e).folderIds.length).length) }, (f) => stateOf(ents.filter((e) => meta(e).folderIds[0] === f.id).length)),
        {
          id: "tags",
          title: "Tags",
          icon: ICONS.tag,
          one: false,
          noun: "tags",
          nodes: tagNodes([...tagLabels.entries()].map(([key, label]) => tagNode(label, tagsOn(key), counts.tags.get(key)?.n ?? 0))),
          make: (words) => {
            const label = formatTags([words])[0];
            if (!label) return null;
            tagLabels.set(label.toLowerCase(), label);
            return tagNodes([tagNode(label, 0, 0)]).map((t) => (t.id === label.toLowerCase() ? { ...t, state: "on" as const } : t));
          },
        },
      ],
    });
    const folder = done?.get("folder");
    const tags = done?.get("tags");
    if (!folder && !tags) return;
    const made = folder?.made[0]?.slice(4);
    const addTags = (tags?.on ?? []).map((k) => tagLabels.get(k) ?? k);
    const removeTags = (tags?.off ?? []).map((k) => tagLabels.get(k) ?? k);
    const moving = !!folder?.on.length;
    const work = (): Promise<boolean> =>
      session.organize(async (c) => {
        const into = made ? await madeFolder(c, made) : folder?.on[0];
        await c.updateMetaEach(ents.map((e) => ({ hash: e.hash, change: { ...(into ? { addFolders: [into] } : folder?.on[0] === "" ? { clearFolder: true } : {}), ...(addTags.length ? { addTags } : {}), ...(removeTags.length ? { removeTags } : {}) } })));
      }, "Organized");
    // (a move puts their files in another folder: shown as it goes)
    if (moving) await withFileProgress(`Moving ${plural(n, "item")}`, work, (ok) => (ok ? `Moved ${plural(n, "item")}.` : undefined));
    else await work();
  };

  /** The top choice of the Folder tab: out of every folder. For items, Unfiled (the sidebar's word); for a folder, the top of the list. */
  const UNFILED_CHOICE = { name: "Unfiled", hint: "In no folder, with its kind", icon: ICONS.folderX } as const;
  const TOP_CHOICE = { name: "Top level", hint: "Inside no other folder", icon: ICONS.folderRoot } as const;
  /**
   * The Folder tab of the tree chooser, one for items (Organize) and folders (Move to): the top choice, every folder listed but those in
   * `except` (a folder moved, and the ones inside it), and a new folder from the words typed.
   */
  const folderTab = (top: { name: string; hint: string; icon: string; state: ChoiceState }, stateOf: (f: AssetFolder) => ChoiceState, except: ReadonlySet<string> = new Set()): ChoiceTab => {
    const counts = countSide(listing!);
    const folders = listing!.folders;
    return {
      id: "folder",
      title: "Folder",
      icon: ICONS.folder,
      openIcon: ICONS.folderOpen,
      one: true,
      noun: "folders",
      nodes: [{ id: "", parent: null, ...top }, ...folders.filter((f) => !except.has(f.id)).map((f): ChoiceNode => ({ id: f.id, name: f.name, parent: f.parentId, n: counts.folders.get(f.id) ?? 0, state: stateOf(f) }))],
      make: (words) => {
        try {
          const name = folderName(words);
          return !hiddenMode && folderClash(folders, null, name) ? null : [{ id: `new:${name}`, name, parent: null, state: "on" }];
        } catch {
          return null;
        }
      },
    };
  };
  /** A folder typed in the chooser, made at the top (hidden in hidden mode): its id. */
  const madeFolder = async (c: CatalogStore, name: string): Promise<string> => {
    const id = newObjectId();
    await c.createFolder(name, null, id);
    if (hiddenMode) await c.hideFolder(id); // (a folder made in hidden mode is hidden)
    return id;
  };
  /**
   * Work that renames or moves files (a rename, a move to a folder): a notice with a bar from the start, which follows the files as the
   * workspace folder is written (the desktop app), and says `result` once they are all in place.
   */
  const withFileProgress = async <T,>(label: string, work: () => Promise<T>, result: (r: T) => string | undefined): Promise<T> => {
    const p = beginProgress(session.editor, "library-files", label);
    const off = session.storage?.folderWriting?.subscribe((done, total) => void (total && p.update(done / total, `${done} of ${plural(total, "file")}`)));
    try {
      const r = await work();
      await session.storage?.flush().catch(() => undefined);
      p.done(result(r));
      return r;
    } catch (e) {
      p.fail(`It stopped: ${(e as Error).message}`);
      throw e;
    } finally {
      off?.();
    }
  };
  /** Folder Move to: the same chooser as Organize, its own folder and those in it left out, the top of the list first. */
  const moveFolderDialog = async (id: string): Promise<void> => {
    const f = listing?.folders.find((x) => x.id === id);
    if (!f || !listing || session.readOnly) return;
    const done = await openTreeChooser({
      title: `Move folder “${f.name}”`,
      applyLabel: "Move",
      view: ui.chooser,
      onView: (v) => {
        ui.chooser = v;
        saveUi();
      },
      tabs: [folderTab({ ...TOP_CHOICE, state: f.parentId ? "off" : "on" }, (x) => (x.id === f.parentId ? "on" : "off"), folderSubtree(listing.folders, id))],
    });
    const to = done?.get("folder");
    if (!to?.on.length) return; // (cancelled, or where it was)
    const made = to.made[0]?.slice(4);
    await moveFolderInto(id, made ? { make: made } : to.on[0] || null);
  };
  /** A folder, with what is in it, put inside another (null: at the top; `make`: a new one at the top). */
  const moveFolderInto = async (id: string, to: string | null | { make: string }): Promise<void> => {
    const f = listing?.folders.find((x) => x.id === id);
    if (!f || (typeof to === "string" || to === null ? (f.parentId ?? null) === to : false)) return;
    let where = "";
    await withFileProgress(
      `Moving folder “${f.name}”`,
      () =>
        session.organize(async (c) => {
          const into = to && typeof to === "object" ? await madeFolder(c, to.make) : to;
          where = to && typeof to === "object" ? to.make : into ? folderPath((await c.list()).folders, into).join(" › ") : TOP_CHOICE.name;
          await c.moveFolder(id, into);
        }, "Moved folder"),
      (ok) => (ok ? `Moved “${f.name}” to ${where}.` : undefined),
    );
  };

  /** Tags and folders of an entry (inspector). */
  const organizeHtml = (e: CatalogListing["entries"][number]): string => {
    const m = meta(e);
    const dis = session.readOnly ? " disabled" : "";
    return `
      ${tagsAndFolderHtml([e], false)}
      ${(() => {
        // Tags put on this picture's instances on canvases (in-canvas tags) that the asset itself does not have yet.
        const extra = assetCanvasTags.filter((t) => !m.tags.some((x) => x.toLowerCase() === t.tag.toLowerCase()));
        return extra.length
          ? `<section class="asset-sec"><h3>Tags used on canvases</h3>
              <p class="asset-note">Added to this picture on a canvas, not in the library. Each says which canvas it is on; choose one to add it to the library tags.</p>
              <ul class="asset-ctags" data-testid="asset-canvas-tags">${extra.map((t) => `<li><button type="button" class="tag-chip is-suggest" data-action="adopt-tag" data-tag="${esc(t.tag)}" aria-label="Add the tag ${esc(t.tag)} to this asset" title="Add the tag ${esc(t.tag)} to this item"${dis}>+ #${esc(t.tag)}</button><span class="tag-where" title="${esc(t.canvases.map(crumbOf).join("; "))}">on ${esc(t.canvases.slice(0, 2).map(crumbOf).join(", "))}${t.canvases.length > 2 ? ` and ${t.canvases.length - 2} more` : ""}</span></li>`).join("")}</ul>
            </section>`
          : "";
      })()}`;
  };

  /** The asset whose details show a field added with + and not filled in yet (a field with no name and no value is not stored). */
  let blankField: string | null = null;
  /** The note and fields being stored: shown until the library has them, so a redraw meanwhile never shows (and then stores) the old ones. */
  let savingNotes: { hash: string; note: string; fields: AssetField[] } | null = null;

  /** A value longer than this wraps in a box that grows, instead of being cut in a line. */
  const FIELD_LINE = 24;
  const PROP_ICON: Record<PropType, string> = { text: ICONS.propText, list: ICONS.propList, number: ICONS.propNumber, checkbox: ICONS.propCheckbox, date: ICONS.propDate, datetime: ICONS.propDatetime };
  /** One item of a list property: moved by dragging it. */
  const itemHtml = (t: string): string => `<span class="tag-chip field-item" data-item="${esc(t)}" draggable="true"><span>${esc(t)}</span><button type="button" data-action="item-remove" aria-label="Remove the item ${esc(t)}" title="Remove this item">×</button></span>`;
  /** A property's value, by its type: a checkbox, a date or a date and time picker while the value fits one; else a box that shows the value as it is. */
  const fieldValueHtml = (f: AssetField, i: number, dis: string, auto = false): string => {
    if (auto) return `<input class="field-value" readonly data-prop="value-${i}" value="${esc(f.value)}" placeholder="Set at the next save" aria-label="Value of ${esc(f.key)}" title="Set automatically when the note is saved (Settings > Notes)">`;
    const type = propType(f.key, f.value, f.items);
    const bad = !!typeWarning(type, f.value);
    const named = `data-prop="value-${i}" aria-label="${f.key ? `Value of ${esc(f.key)}` : `Value of property ${i + 1}`}"${dis}`;
    const picker = bad ? null : type === "checkbox" ? "checkbox" : type === "date" ? "date" : type === "datetime" && (!f.value || pickerShows(f.value)) ? "datetime-local" : null;
    if (type === "list") {
      const items = f.items ?? (f.value ? f.value.split(/,\s*/).filter(Boolean) : []);
      return `<div class="field-value field-list tag-chips" role="group" aria-label="Value of ${esc(f.key || `property ${i + 1}`)}" data-prop="value-${i}" data-raw="${esc(f.value)}" data-was="${esc(JSON.stringify(items))}"${f.items ? " data-whole" : ""}>${items.map(itemHtml).join("")}<input class="field-item-input" list="field-value-suggest" placeholder="Add an item" aria-label="Add an item to ${esc(f.key || `property ${i + 1}`)}" title="Enter adds; Backspace removes" maxlength="${MAX_FIELD_VALUE}"${dis}></div>`;
    }
    if (picker === "checkbox") return `<input type="checkbox" class="field-value" data-written="${esc(f.value)}" ${named}${/^true$/i.test(f.value.trim()) ? " checked" : ""}>`;
    if (picker) return `<input type="${picker}"${picker === "datetime-local" && f.value.length > 16 ? ' step="1"' : ""} class="field-value" data-written="${esc(f.value)}" value="${esc(f.value)}" ${named}>`;
    const marks = `${bad ? ' aria-invalid="true"' : ""} placeholder="Value" maxlength="${MAX_FIELD_VALUE}"`;
    if (f.value.includes("\n") || f.value.length > FIELD_LINE) return `<textarea class="field-value"${f.value.includes("\n") ? "" : " data-one-line"} rows="${Math.min(8, f.value.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / FIELD_LINE)), 0))}" ${named}${marks}>${esc(f.value)}</textarea>`;
    return `<input class="field-value" list="field-value-suggest" value="${esc(f.value)}"${type === "number" ? ' inputmode="decimal"' : ""} ${named}${marks}>`;
  };
  /** A row of the panel as a field; a list untouched stays as it is stored. */
  const fieldOfRow = (li: HTMLElement): AssetField => {
    const key = li.querySelector<HTMLInputElement>(".field-key")!.value;
    const box = li.querySelector<HTMLInputElement>(".field-value")!;
    if (!box.classList.contains("field-list")) return { key, value: fieldValueOf(box) };
    const items = [...box.querySelectorAll<HTMLElement>(".field-item")].map((b) => b.dataset["item"]!);
    if (JSON.stringify(items) === box.dataset["was"]) return { key, value: box.dataset["raw"]!, ...(box.dataset["whole"] !== undefined ? { items } : {}) };
    return { key, value: items.join(", "), items };
  };
  /** What a value's control holds, as the file wrote it while it means the same. */
  const fieldValueOf = (box: HTMLInputElement): string => {
    const written = box.dataset["written"];
    if (box.type === "checkbox") return box.checked ? asWritten(written ?? "", "true") : written ? asWritten(written, "false") : "";
    return written === undefined ? box.value : asWritten(written, box.value);
  };
  /** One property's row in the details. `missing`: an automatic one the note does not have yet (shown, not stored). */
  const fieldRowHtml = (e: CatalogEntry, f: AssetField, i: number, dis: string, missing = false): string => {
    const kind = noteKindOf(e.name);
    const auto = isAutoKey(kind, f.key);
    return `<li class="asset-field" data-type="${auto ? "text" : propType(f.key, f.value, f.items)}"${missing ? " data-auto-missing" : ""}>
            <button type="button" class="field-grip" data-index="${i}" aria-label="Move the property ${esc(f.key || String(i + 1))}" title="Drag to move this property (or the Up and Down arrows)"${dis || (missing ? " disabled" : "")}>${ICONS.gripVertical}</button>
            <button type="button" class="field-type" data-action="field-type" data-index="${i}" aria-haspopup="menu" aria-label="Type of ${esc(f.key || "this property")}: ${PROP_TYPES.find((t) => t.id === propType(f.key, f.value, f.items))!.label}" title="${f.key ? `Type: ${PROP_TYPES.find((t) => t.id === propType(f.key, f.value, f.items))!.label}. A type belongs to the name, for every item` : "Name it to choose its type"}"${dis || (f.key && !auto ? "" : " disabled")}>${auto ? (isAutoDate(kind, f.key) ? PROP_ICON.datetime : PROP_ICON.text) : PROP_ICON[propType(f.key, f.value, f.items)]}</button>
            <input class="field-key"${auto ? " readonly" : ""} data-prop="key-${i}" list="field-key-suggest" value="${esc(f.key)}" placeholder="Name" aria-label="Name of property ${i + 1}" maxlength="${MAX_FIELD_KEY}"${dis}>
            ${fieldValueHtml(f, i, dis, auto)}
            <p class="field-warn" data-testid="field-warn" role="status"${!auto && typeWarning(propType(f.key, f.value, f.items), f.value) ? "" : " hidden"}>${ICONS.triangleAlert}<span>${auto ? "" : esc(typeWarning(propType(f.key, f.value, f.items), f.value))}</span></p>
            ${auto ? "" : `<button type="button" class="assets-btn is-icon" data-action="field-remove" data-index="${i}" aria-label="Remove the property ${esc(f.key || String(i + 1))}" title="Remove this property"${dis}>${ICONS.x}</button>`}
          </li>`;
  };

  /** The bookmarks of a file whose view has them (a PDF's pages). */
  /** The other items with this one's content (copies of its file elsewhere in the library, any name): each a row that shows it. */
  const copiesHtml = (e: CatalogEntry | null | undefined): string => {
    if (!e || !listing || pagesNow()) return "";
    const c = contentOf(e.hash);
    // (empty files all have one content, and are no copies of each other, B146)
    if (c === EMPTY_CONTENT) return "";
    const others = listing.entries.filter((x) => x.hash !== e.hash && x.state === "active" && contentOf(x.hash) === c && meta(x).hidden === meta(e).hidden);
    if (!others.length) return "";
    const where = (x: CatalogEntry): string => {
      const id = meta(x).folderIds[0];
      return id ? folderPath(listing!.folders, id).join(" › ") : "Unfiled";
    };
    const rows = others.map((x) => `<li><button type="button" class="asset-link-row assets-link" data-action="go-copy" data-hash="${x.hash}" title="Show ${esc(x.name)}">${ICONS.fileCopies}<span class="asset-place-name">${esc(x.name)}</span><span class="asset-place-total">${x.present ? esc(where(x)) : "Missing"}</span></button></li>`);
    return `<section class="asset-sec" data-testid="asset-copies"><h3>Same file as ${plural(others.length, "other item")}</h3><ul class="asset-places">${rows.join("")}</ul></section>`;
  };
  const marksHtml = (e: CatalogEntry): string => {
    const what = viewKindNamed(e.name)?.marks;
    if (!what) return "";
    const { marks } = viewStateOf(e);
    // (one label, not the page in view: the details are not drawn again for each page turned)
    const here = openOf(e.hash)?.here?.();
    const rows = marks.map((m) => `<li><button type="button" class="asset-link-row assets-link" data-action="go-mark" data-at="${esc(m.at)}" title="Go to ${esc(m.label)}">${ICONS.bookmark}<span class="asset-place-name">${esc(m.label)}</span></button>${moreButton(`More actions for bookmark ${m.label}`, `data-action="mark-more" data-at="${esc(m.at)}"`)}</li>`);
    const list = rows.length ? `<ul class="asset-places asset-marks">${rows.join("")}</ul>` : `<p class="asset-note">No bookmarks yet.</p>`;
    return `<section class="asset-sec" data-testid="asset-bookmarks"><h3>Bookmarks <span class="layer-count">${marks.length}</span></h3>${list}${here ? `<button type="button" class="assets-btn" data-action="add-mark" data-testid="asset-add-bookmark">${ICONS.bookmarkPlus}<span>Bookmark current ${what}</span></button>` : ""}</section>`;
  };
  /** The note (plain text) and the fields the user names (a link, a source, an author...) of one asset. */
  const notesHtml = (e: CatalogListing["entries"][number]): string => {
    const stored = meta(e);
    if (savingNotes?.hash === e.hash && JSON.stringify([savingNotes.note, savingNotes.fields]) === JSON.stringify([stored.note, stored.fields])) savingNotes = null;
    const m = savingNotes?.hash === e.hash ? savingNotes : stored;
    const dis = session.readOnly ? " disabled" : "";
    const rows = blankField === e.hash ? [...m.fields, { key: "", value: "" }] : m.fields;
    // (a property being added shows, at the end of them)
    const fieldsOpen = openLists.has("fields") || blankField === e.hash;
    const fieldsCap = capList(rows, DETAIL_FIELDS_SHOWN, fieldsOpen);
    const keys = fieldKeysNow();
    const has = (k: string): boolean => m.fields.some((f) => f.key.toLowerCase() === k.toLowerCase());
    const dates = autoDates();
    const kind = noteKindOf(e.name);
    const autoMissing: AssetField[] = [
      ...(isAutoKey(kind, dates.title) && !has(dates.title) ? [{ key: dates.title, value: "" }] : []),
      ...(isAutoDate(kind, dates.created) && !has(dates.created) ? [{ key: dates.created, value: formatNoteDate(new Date(e.importedAt), dates.format) }] : []),
      ...(isAutoDate(kind, dates.modified) && !has(dates.modified) ? [{ key: dates.modified, value: "" }] : []),
    ];
    return `
      <section class="asset-sec asset-notes" data-testid="asset-notes">
        <h3>Properties${kind === "md" ? `<button type="button" class="layer-btn" data-action="props-in-note" data-testid="asset-props-in-note" aria-pressed="${settings.get("notes.propertiesInNote")}" aria-label="Show the properties in the note" title="Show at the top of the note">${ICONS.panelTop}</button>` : ""}</h3>
        <label class="asset-note-label" for="asset-note-box">Description</label>
        <textarea id="asset-note-box" class="asset-note-box" data-prop="note" data-testid="asset-note" rows="4" maxlength="${MAX_NOTE}" placeholder="Anything about it, in plain text"${dis}>${esc(m.note)}</textarea>
        ${autoMissing.length ? `<ul class="asset-fields" data-testid="asset-auto-fields">${autoMissing.map((f, i) => fieldRowHtml(e, f, i, dis, true)).join("")}</ul>` : ""}
        ${rows.length ? `<ul class="asset-fields" data-testid="asset-fields">${fieldsCap.shown.map((f, i) => fieldRowHtml(e, f, i, dis)).join("")}</ul>` : ""}
        ${fieldsCap.long ? showMoreButton({ open: fieldsOpen, hidden: fieldsCap.hidden, attrs: `data-action="show-more" data-list="fields" data-testid="asset-fields-more"` }) : ""}
        <datalist id="field-key-suggest">${keys.map((k) => `<option value="${esc(k)}"></option>`).join("")}</datalist>
        <button type="button" class="assets-btn" data-action="field-add" data-testid="asset-field-add" title="Add a property"${dis}>${ICONS.fieldAdd}<span>Add a property</span></button>
      </section>`;
  };

  /** Whether every canvas of "Where it is used" is listed (for the item `placesOf`; another item starts with the first ones). */
  /** The details panel's lists opened with Show more, for the item selected. */
  const openLists = new Set<string>();
  let placesOf: string | null = null;
  /** The grip to focus once the details are drawn again (a field moved with the keyboard). */
  let focusGrip: number | null = null;
  /** After the rows were moved on the screen: each row's parts take its new place's number (a field being typed in stays its own when redrawn), then the order is stored. */
  const fieldsMoved = (hash: string, ul: HTMLElement): void => {
    [...ul.children].forEach((li, i) => {
      li.querySelector<HTMLElement>(".field-key")!.dataset["prop"] = `key-${i}`;
      li.querySelector<HTMLElement>(".field-value")!.dataset["prop"] = `value-${i}`;
      li.querySelector<HTMLElement>(".field-grip")!.dataset["index"] = String(i);
      const remove = li.querySelector<HTMLElement>("[data-action=field-remove]"); // (an automatic one has none)
      if (remove) remove.dataset["index"] = String(i);
      li.querySelector<HTMLElement>(".field-type")!.dataset["index"] = String(i);
    });
    saveNotes(hash, notesNow(), "Moved a property");
  };
  const DRAG_EDGE = 32;
  const DRAG_STEP = 8;
  // A field is moved by dragging its grip (the order is stored), or with the Up and Down arrows on it.
  onPanel("pointerdown", (e) => {
    const grip = (e.target as HTMLElement).closest<HTMLButtonElement>(".field-grip");
    const hash = inspector.dataset["hash"];
    if (!grip || grip.disabled || e.button !== 0 || !hash) return;
    e.preventDefault(); // (a field being typed in keeps the focus)
    const li = grip.closest<HTMLElement>(".asset-field")!;
    const ul = li.parentElement!;
    const was = [...ul.children].indexOf(li);
    li.classList.add("is-moving");
    // (followed on the window: the row moves in the page under the pointer, and a move takes the pointer's capture away from its grip)
    let scroller: HTMLElement | null = ul.parentElement;
    while (scroller && scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement;
    const move = (ev: PointerEvent): void => {
      if (!ul.isConnected) return end();
      // (near an edge of a long list, it scrolls)
      const edge = scroller?.getBoundingClientRect();
      if (scroller && edge) scroller.scrollTop += ev.clientY < edge.top + DRAG_EDGE ? -DRAG_STEP : ev.clientY > edge.bottom - DRAG_EDGE ? DRAG_STEP : 0;
      const other = [...ul.children].find((x) => x !== li && ev.clientY < x.getBoundingClientRect().top + x.getBoundingClientRect().height / 2);
      if (other ? li.nextElementSibling !== other : ul.lastElementChild !== li) ul.insertBefore(li, other ?? null);
    };
    function end(): void {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      li.classList.remove("is-moving");
      const now = [...ul.children].indexOf(li);
      if (!ul.isConnected || now === was) return;
      // (the row back where it was: the command moves it, as a key or an outside caller does)
      ul.insertBefore(li, ul.children[was + (was > now ? 1 : 0)] ?? null);
      pressCommand("library.moveProperty", { hash: hash!, from: was, to: now });
    }
    window.addEventListener("pointermove", move);
    // commands: library.moveProperty (end presses it)
    window.addEventListener("pointerup", end);
    // view-state: (a drag let go of by the browser: nothing moves)
    window.addEventListener("pointercancel", end);
  });
  onPanel("keydown", (e) => {
    const grip = (e.target as HTMLElement).closest<HTMLButtonElement>(".field-grip");
    const hash = inspector.dataset["hash"];
    if (!grip || grip.disabled || !hash || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    e.stopPropagation();
    const li = grip.closest<HTMLElement>(".asset-field")!;
    const ul = li.parentElement!;
    const from = [...ul.children].indexOf(li), to = from + (e.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= ul.children.length) return;
    pressCommand("library.moveProperty", { hash, from, to }, "key");
    focusGrip = to;
    ul.children[to]?.querySelector<HTMLElement>(".field-grip")?.focus();
  });
  provideLibraryCommands(root, "library-properties", () => [{
    id: "library.moveProperty", group: "Library", kind: "library", title: "Move a property", hint: "Up or down in a file's properties", risk: "edit",
    options: [{ name: "hash", type: "id", doc: "the file (default: the one in the details)" }, { name: "from", type: "number", doc: "its place now, from 0", required: true, min: 0 }, { name: "to", type: "number", doc: "its new place", required: true, min: 0 }],
    why: () => (!visible && !elsewhere ? "This works in the Library." : session.readOnly ? REASON.readOnly : inspector.dataset["hash"] ? null : REASON.noSelection),
    exec: (o) => {
      const hash = (o["hash"] as string | undefined) ?? inspector.dataset["hash"]!;
      const ul = pq<HTMLElement>('[data-testid="asset-fields"]');
      const from = Number(o["from"]), to = Number(o["to"]);
      if (hash !== inspector.dataset["hash"] || !ul || from >= ul.children.length || to >= ul.children.length) return { ok: false, error: "That file's properties are not in the details now." };
      if (from === to) return { ok: true, note: "Nothing changed." };
      const li = ul.children[from]!;
      ul.insertBefore(li, ul.children[to + (to > from ? 1 : 0)] ?? null);
      fieldsMoved(hash, ul);
      return { ok: true };
    },
  }]);

  /** The note and the fields as they are in the details now (typed but maybe not stored yet). */
  const notesNow = (): { note: string; fields: AssetField[] } => ({
    note: pq<HTMLTextAreaElement>(".asset-note-box")?.value ?? "",
    fields: [...pqa<HTMLElement>(".asset-field:not([data-auto-missing])")].map(fieldOfRow),
  });

  /** A name's type, for every item with that name. Values stay as they are; those that do not fit say so. */
  settings.subscribe((key) => (AUTO_NOTE_SETTINGS.includes(key) || key === "notes.propertiesInNote") && queueMicrotask(renderInspector));
  const pinType = (key: string, type: PropType): void => {
    setSetting("library.propTypes", withPropType(settings.get("library.propTypes"), key, type));
    renderInspector();
  };

  /** Store the note and the fields of the asset in the details (one write, one undo step), if they changed. */
  /** A file's note and properties as the details show them now, saved: the command library.saveProperties (ADR 0205). */
  const saveNotes = (hash: string, now = notesNow(), label = "Changed the properties"): void => void pressCommand("library.saveProperties", { hash, note: now.note, fields: now.fields, label });
  const storeNotes = (hash: string, now: { note: string; fields: AssetField[] }, label: string): Promise<void> | void => {
    const e = entryOf(hash);
    if (!e) return;
    // a field still empty stays on screen (it is not stored)
    const hadBlank = blankField === hash;
    blankField = now.fields.some((f) => !f.key.trim() && !f.value.trim()) ? hash : null;
    // as the library will store them (see normalizeNote, normalizeFields)
    const next = { hash, note: now.note.trim(), fields: now.fields.map((f) => ({ key: f.key.replace(/\s+/g, " ").trim(), value: f.value.trim(), ...(f.items ? { items: f.items } : {}) })).filter((f) => f.key || f.value) };
    const m = savingNotes?.hash === hash ? savingNotes : meta(e);
    if (JSON.stringify([next.note, next.fields]) === JSON.stringify([m.note, m.fields])) {
      if (hadBlank !== (blankField === hash)) renderInspector(); // only the empty field went
      return;
    }
    savingNotes = next;
    return session.organize((c) => c.updateMeta(hash, now), label).then((ok) => {
      if (ok || savingNotes !== next) return;
      savingNotes = null; // refused: show what is stored
      renderInspector();
    });
  };
  provideLibraryCommands(root, "library-notes", () => [{
    id: "library.saveProperties", group: "Library", kind: "library", title: "Save a file's note and properties", hint: "Its note and its properties, as given", risk: "edit",
    options: [{ name: "hash", type: "id", doc: "the file", required: true }, { name: "note", type: "text", doc: "its note" }, { name: "fields", type: "json", doc: "its properties: [{ key, value }]", required: true }, { name: "label", type: "text", doc: "the undo step's name" }],
    why: () => (session.readOnly ? REASON.readOnly : session.catalog ? null : REASON.noWorkspace),
    exec: async (o) => {
      const hash = String(o["hash"]);
      if (!entryOf(hash)) return { ok: false, error: "There is no such file in the library." };
      const fields = o["fields"];
      if (!Array.isArray(fields) || !fields.every((f) => f && typeof f === "object" && typeof (f as AssetField).key === "string" && typeof (f as AssetField).value === "string")) return { ok: false, error: '"fields" is a list of { key, value } (text).' };
      await storeNotes(hash, { note: String(o["note"] ?? meta(entryOf(hash)!).note ?? ""), fields: fields as AssetField[] }, String(o["label"] ?? "Changed the properties"));
    },
  }]);

  const crumbOf = (canvasId: string): string => {
    for (const b of session.tree?.boards ?? []) {
      const c = b.canvases.find((x) => x.id === canvasId);
      if (c) return `${b.board.name} › ${c.name}`;
    }
    return "the open canvas";
  };

  /** Show which cards are picked without redrawing the library. */
  const markPicked = (): void => {
    for (const { el } of mounted.values()) markCell(el);
    showPicked();
    // Every card shows its checkbox only once several are being picked; one plain click just opens that item's details.
    grid.classList.toggle("has-picks", picked.size > 1 || (selecting && picked.size > 0));
  };
  /** Pick: one (a plain click), add or remove one (Ctrl, Cmd or the checkbox), or a range from the last pick (Shift). */
  const select = async (hash: string | null, how: "one" | "toggle" | "range" | "add-range" = "one"): Promise<void> => {
    // Picking never opens the details panel on a wide window (that would narrow the grid and move the picture away from under the pointer):
    // the panel is opened and closed with its button or I, and once open it shows what is picked. On a narrow one it is a sheet below.
    if (hash !== null && !ui.details && viewer.hidden && narrow.matches) {
      ui.details = true;
      vw.autoShown = true;
      saveUi();
      applyUi();
    }
    if (hash === null) {
      picked.clear();
      selected = null;
      anchor = null;
    } else if (how === "toggle") {
      if (picked.has(hash)) {
        picked.delete(hash);
        selected = [...picked].pop() ?? null;
      } else {
        picked.add(hash);
        selected = hash;
      }
      anchor = hash;
    } else if (how === "range" || how === "add-range") {
      const order = [...filtered(), ...(listing?.missing.map((m) => m.hash) ?? [])];
      const a = order.indexOf(anchor ?? selected ?? hash);
      const b = order.indexOf(hash);
      if (how === "range") picked.clear();
      for (const h of order.slice(Math.min(a < 0 ? b : a, b), Math.max(a < 0 ? b : a, b) + 1)) picked.add(h);
      selected = hash;
    } else {
      picked.clear();
      picked.add(hash);
      selected = hash;
      anchor = hash;
    }
    selecting = picked.size > 0 && (how !== "one" || selecting);
    if (!picked.size) severalOn = false;
    if (how === "one" && picked.size <= 1) selecting = false;
    places = selected && picked.size === 1 ? await session.assetPlaces(selected) : [];
    assetCanvasTags = selected && picked.size === 1 ? await session.canvasTagsOfAsset(selected).catch(() => []) : [];
    markPicked();
    renderInspector();
  };
  const selectAll = (): void => {
    const rows = filtered();
    for (const h of rows) picked.add(h);
    selected = rows[rows.length - 1] ?? selected;
    selecting = true;
    places = [];
    assetCanvasTags = [];
    markPicked();
    renderInspector();
  };

  // ---- events
  // view-state: (picking cards: what is selected)
  grid.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const card = t.closest<HTMLElement>(".asset-card");
    if (!card) return;
    const hash = card.dataset["hash"]!;
    if (e.shiftKey) void select(hash, e.ctrlKey || e.metaKey ? "add-range" : "range");
    // (picking several: once begun (Select several in a card's menu, Ctrl, Shift, Ctrl+A), a tap adds or removes, as on a phone; a plain
    // click with a mouse picks that one alone, Ctrl adds or removes)
    else if (e.ctrlKey || e.metaKey || (selecting && (e as PointerEvent).pointerType === "touch") || severalOn) void select(hash, "toggle");
    else {
      // A click picks it and shows its details; the viewer opens from a double-click or from the picture in the details.
      if (ui.details && e.detail <= 1) vw.autoShown = false;
      void select(hash);
    }
  });
  const openFromCard = (card: HTMLElement): void => {
    // The first click of this double-click showed the hidden details; opening the viewer puts them back as they were.
    if (vw.autoShown) {
      vw.autoShown = false;
      ui.details = false;
      saveUi();
      applyUi();
    }
    // Any file: a missing original shows its thumbnail, a kind without a preview a plain file picture.
    vw.slideSet = null;
    void vw.showSlide(card.dataset["hash"]!);
  };
  // view-state: (opens the item in the viewer)
  grid.addEventListener("dblclick", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(".asset-card");
    if (!card || e.shiftKey || e.ctrlKey || e.metaKey) return;
    openFromCard(card);
  });
  // A phone sends no double-click for a double tap (and the first tap moves the page under the finger, with the details sheet): two taps on one card in a short time open the viewer.
  let lastTap: { hash: string; at: number } | null = null;
  // view-state: (two taps open the viewer)
  grid.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "touch") return;
    const card = (e.target as HTMLElement).closest<HTMLElement>(".asset-card");
    if (!card) return;
    const hash = card.dataset["hash"]!;
    if (lastTap && lastTap.hash === hash && e.timeStamp - lastTap.at < 450) {
      lastTap = null;
      openFromCard(card);
    } else lastTap = { hash, at: e.timeStamp };
  });
  /** Move the keyboard (and the pick) through the cards: left and right, up and down (rows in the list), Home and End. */
  /** Where the arrow keys last went: the pick itself lands a moment later, and a quick second key must start from here. */
  let cursor: string | null = null;
  const moveBy = (e: KeyboardEvent): boolean => {
    const n = shown.length;
    if (!n) return false;
    const active = document.activeElement as HTMLElement | null;
    const focusedHash = active && grid.contains(active) ? active.closest<HTMLElement>(".asset-cell")?.querySelector<HTMLElement>(".asset-card")?.dataset["hash"] : undefined;
    const cur = [focusedHash, cursor, selected].map((h) => (h ? shownIndex(h) : undefined)).find((i) => i !== undefined);
    const list = ui.layout === "list";
    let next: number;
    if (cur === undefined) next = e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "End" ? n - 1 : 0;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else if (e.key === "ArrowLeft" || (list && e.key === "ArrowUp")) next = Math.max(0, cur - 1);
    else if (e.key === "ArrowRight" || (list && e.key === "ArrowDown")) next = Math.min(n - 1, cur + 1);
    else {
      // Up and down in a gallery: the nearest card in the row above or below, by horizontal position.
      const row = rowOf(layout, cur) + (e.key === "ArrowDown" ? 1 : -1);
      const b = layout.boxes[cur]!;
      next = row < 0 || row >= layout.rows.length ? cur : nearestInRow(layout, row, b.x + b.w / 2);
    }
    const card = revealIndex(next, "nearest");
    if (!card) return false;
    card.focus({ preventScroll: true });
    const hash = card.dataset["hash"]!;
    if (e.shiftKey) void select(hash, "range");
    else if (!e.ctrlKey && !e.metaKey && !selecting) void select(hash);
    return true;
  };

  sortableSections(inspector, {
    key: "dsec",
    head: "h3",
    order: () => ui.detailSections,
    set: (order) => {
      ui.detailSections = order;
      saveUi();
      renderInspector();
    },
    headOf: (id) => pq<HTMLElement>(`[data-dsec="${id}"] h3`),
  });
  // A double-click on its name renames it.
  /** Rename a tag on every item that has it: the one way to, from the sidebar and from the details. A name another tag has joins the two. */
  const renameTagDialog = async (label: string): Promise<void> => {
    const name = await askTagName(label, "library");
    if (name === null) return;
    const ok = await session.organize((c) => c.renameTag(label, name));
    if (ok && scope === `tag:${label.toLowerCase()}`) scope = `tag:${name.replace(/\s+/g, " ").trim().replace(/^#+/, "").toLowerCase()}`;
    renderSide();
  };
  // commands: library.sideAction (a tag's rename), library.rename
  onPanel("dblclick", (e) => {
    const target = e.target as HTMLElement;
    const chip = target.closest<HTMLElement>(".tag-chip[data-tag-label]");
    if (chip && !target.closest("button") && !session.readOnly) return void pressCommand("library.sideAction", { kind: "tag", action: "rename", id: chip.dataset["tagLabel"]! });
    if (selected && !session.readOnly && (e.target as HTMLElement).closest(".asset-insp-head h2") && entryOf(selected)) void pressCommand("library.rename", { hash: selected });
  });
  /** What a button of the details panel works on (ADR 0205): the same whether it is clicked or run by id. */
  interface PanelCtx { hash: string; group: string[]; data: Readonly<Record<string, string | undefined>>; pressed: boolean; anchor: HTMLElement }
  const panelAct = (action: string, c: PanelCtx): Promise<unknown> | void => {
    const { hash, group } = c;
    const b = c.anchor; // (the button, or the panel when it runs by id: where a menu or a dialog opens)
    /** What the panel is about: every picked asset, or the one shown. */
    const pickedGroup = (): string[] => (picked.size > 1 ? group : [hash]);
    switch (action) {
      case "clear":
        return select(null);
        break;
      case "place-all-menu":
        openPlaceMenu(b, group.filter((h) => entryOf(h)?.present === true));
        break;
      case "place-all": {
        const ok = group.filter((h) => entryOf(h)?.present === true);
        return askPlaceTags(ok).then((withTags) => {
          if (withTags === null) return;
          showCanvas();
          return session.placeAssets(ok, withTags);
        });
        break;
      }
      case "favorite-all": {
        const on = !c.pressed;
        return session.organize((c) => c.updateMetaEach(group.map((hash) => ({ hash, change: { favorite: on } }))), on ? "Favourites" : "Not favourites");
        break;
      }
      case "export-files-all":
        return runExportFiles(session, { kind: "assets", hashes: group.filter((h) => entryOf(h)?.present === true) });
        break;
      case "export-all":
        return runExport(session, { kind: "assets", hashes: group.filter((h) => entryOf(h)?.present === true) });
        break;
      case "slideshow-all": {
        const order = filtered().filter((h) => picked.has(h));
        if (order[0]) vw.startShow(order[0], new Set(order));
        break;
      }
      case "delete-all": {
        const gone = group.filter((h) => entryOf(h)?.instances === 0);
        return confirmDialog({
          title: `Delete ${gone.length} item${gone.length === 1 ? "" : "s"} from the library?`,
          lines: [desktopBridge() ? "Their files go to the workspace's .trash once nothing can use them any more. Items in use are kept." : "Their files are erased from this browser's storage once nothing can use them any more. Items in use are kept."],
          confirmLabel: `Delete ${gone.length}`,
        }).then(async (ok) => {
          if (ok) await session.deleteAssets(gone);
          await refresh();
          focusList();
        });
        break;
      }
      case "slide":
        return vw.showSlide(hash);
        break;
      case "show": {
        const p = places.find((x) => x.canvasId === c.data["canvas"]);
        if (p) {
          showCanvas();
          return session.reveal(p.canvasId, p.ids);
        }
        break;
      }
      case "place": {
        const card = vw.cardInView(hash);
        return askPlaceTags([hash]).then((withTags) => {
          if (withTags === null) return;
          showCanvas();
          return session.placeAsset(hash, withTags, card);
        });
        break;
      }
      case "place-menu":
        openPlaceMenu(b, [hash]);
        break;
      case "hide-all": {
        const on = !c.pressed;
        return readyForHidden(session, on).then(async (ready) => !ready || (on && !(await leaveOpen((h) => group.includes(h)))) ? undefined : session.organize((c) => c.updateMetaEach(group.map((h) => ({ hash: latest(h), change: { hidden: on } }))), on ? "Hidden" : "Not hidden").then((ok) => {
          if (ok) void select(null); // (they leave the list, hidden or shown: nothing stays picked)
          return ok ? moveThumbs(group.map(latest), on) : undefined;
        }));
        break;
      }
      case "hide": {
        const on = !c.pressed;
        return readyForHidden(session, on).then(async (ready) => !ready || (on && !(await leaveOpen((h) => h === hash))) ? undefined : session.organize((c) => c.updateMeta(latest(hash), { hidden: on }), on ? "Hidden" : "Not hidden").then((ok) => {
          if (ok) void select(null);
          return ok ? moveThumbs([latest(hash)], on) : undefined;
        }));
        break;
      }
      case "props-in-note":
        // (a setting of this device: every note's properties at its top, or in the details)
        settings.set("notes.propertiesInNote", !c.pressed);
        break;
      case "favorite": {
        // The button shows the stored state it would change; set the opposite explicitly.
        const on = !c.pressed;
        return session.organize((c) => c.updateMeta(hash, { favorite: on }));
        break;
      }
      case "field-add": {
        // a new empty row under the others, its name field ready to type in (one at a time: + again goes back to it)
        blankField = hash;
        renderInspector();
        const keys = pqa<HTMLInputElement>(".field-key");
        keys[keys.length - 1]?.focus();
        break;
      }
      case "go-copy":
        return view.reveal([c.data["hash"]!]);
        break;
      case "go-footnote": {
        // (a footnote of the open note: its words, in the editor; a note not open opens first)
        const hash = inspector.dataset["hash"], label = c.data["fn"]!;
        if (!hash) break;
        const o = openOf(hash);
        if (o) o.goToText?.(`[^${label}]:`);
        else void vw.showSlide(hash).then(() => window.setTimeout(() => vw.note?.goToText?.(`[^${label}]:`), 300));
        break;
      }
      case "go-mark": {
        // Opens at it, when it is not open.
        const hash = inspector.dataset["hash"], at = c.data["at"]!;
        if (!hash) break;
        const o = openOf(hash);
        if (o?.goTo) (o.goTo(at), o === vw.note && viewer.focus());
        else void keepViewState(session, hash, { ...viewStateOf(entryOf(hash)), at }).then(() => vw.showSlide(hash));
        break;
      }
      case "mark-more": {
        const hash = inspector.dataset["hash"], at = c.data["at"]!, e = hash ? entryOf(hash) : undefined;
        const mark = e && viewStateOf(e).marks.find((m) => m.at === at);
        if (!hash || !mark) break;
        // (an open view holds the list; else it is written here)
        const change: MarksChange = openOf(hash)?.changeMarks ?? ((f) => {
          const s = viewStateOf(entryOf(hash));
          void keepViewState(session, hash, { ...s, marks: f(s.marks) }).then(() => refresh());
        });
        openMoreMenu(b, markActions(mark, change), `What to do with ${mark.label}`);
        break;
      }
      case "add-mark":
        return openOf(inspector.dataset["hash"])?.toggleMark?.();
        break;
      case "field-type": {
        const now = notesNow().fields[Number(c.data["index"])];
        if (!now?.key.trim()) break;
        const type = propType(now.key, now.value);
        openMoreMenu(b, PROP_TYPES.map((t) => ({ label: t.label, hint: t.expects, icon: PROP_ICON[t.id], checked: t.id === type, id: `prop-type-${t.id}`, command: "library.propertyType", run: () => void pressCommand("library.propertyType", { key: now.key, type: t.id }) })), "Property type");
        break;
      }
      case "item-remove": {
        const group = b.closest<HTMLElement>(".field-list")!;
        b.closest(".field-item")!.remove();
        keepTypeOf(group);
        saveNotes(hash);
        break;
      }
      case "field-remove": {
        const now = notesNow();
        now.fields.splice(Number(c.data["index"]), 1);
        saveNotes(hash, now, "Removed a property");
        break;
      }
      case "adopt-tag": {
        const tag = c.data["tag"]!;
        return session.organize((c) => c.updateMeta(hash, { addTags: [tag] }));
        break;
      }
      case "untag":
      case "tag-all": {
        // one asset, or every picked one (the panel is about all of them), in one write
        const tag = c.data["tag"]!;
        const change = action === "untag" ? { removeTags: [tag] } : { addTags: [tag] };
        return session.organize((c) => c.updateMetaEach(pickedGroup().map((h) => ({ hash: h, change }))), `${action === "untag" ? "Removed" : "Added"} #${tag}`);
        break;
      }
      case "drop-hidden": {
        const shown = new Set(filtered());
        for (const h of [...picked]) if (!shown.has(h)) picked.delete(h);
        if (selected && !picked.has(selected)) selected = [...picked].pop() ?? null;
        markPicked();
        renderInspector();
        break;
      }
      case "organize":
        return organizeItems(pickedGroup());
        break;
      case "download":
        return downloadOriginal(assets, hash);
        break;
      case "rename":
        return renameAssetsDialog([hash]);
        break;
      case "rename-all":
        return renameAssetsDialog(filtered().filter((h) => picked.has(h)));
        break;
      case "open-linked":
        // (beside a file on a canvas, a linked item opens there, in its panel or window: never in the library's viewer, out of sight)
        if (elsewhere?.show) void elsewhere.show(c.data["hash"]!);
        else void vw.showSlide(c.data["hash"]!);
        break;
      case "open-tab":
        return openOriginalInTab(assets, hash);
        break;
      case "photocraft":
        return editInPhotoCraft?.(hash);
      case "thumb":
      case "thumb-all":
        return chooseThumbnail(b, action === "thumb-all" ? pickedGroup() : [hash]);
        break;
      case "open-app":
        // The desktop app: the item's file in the workspace folder, in the system's app for it (a file canvast cannot play or show, too).
        return (async () => {
          const e = entryOf(hash);
          let problem: string;
          if (e && meta(e).hidden) {
            // A hidden item's file is encrypted: a readable copy goes to the app's own temporary folder, after asking once per session.
            if (!openCopyAsked && !(await confirmDialog({ title: "Open a hidden item", lines: ["A readable copy of it is written to this app's own temporary folder, readable by your user only, for the other app to open.", "It is deleted when the hidden items are locked or canvast closes. The other app may keep copies of its own (recent files, previews)."], confirmLabel: "Open it", danger: false }))) return;
            openCopyAsked = true;
            const rec = await session.storage?.originals.get(hash).catch(() => null);
            problem = rec ? await desktopBridge()!.openCopy(e.name, await copyBytes(desktopBridge()!, e.name, await externalFolder.fileOf(rec))) : "it could not be read (are the hidden items locked?)";
          } else {
            const file = await session.storage?.originals.fileOf(hash).catch(() => null);
            problem = file ? await desktopBridge()!.openFile(file) : "its file is not in the workspace folder yet; try again in a moment";
          }
          if (problem && visible) status.textContent = `Could not open it: ${problem}.`;
        })();
        break;
      case "show-file":
        // The desktop app: the item's file, selected in its folder in the system's file manager (never a hidden item's: no button).
        return (async () => {
          const file = await session.storage?.originals.fileOf(hash).catch(() => null);
          if (file) await desktopBridge()!.showFile(file);
          else if (visible) status.textContent = "Could not show it: its file is not in the workspace folder yet; try again in a moment.";
        })();
        break;
      case "export":
        return runExport(session, { kind: "assets", hashes: [hash] });
        break;
      case "show-more": {
        const list = c.data["list"]!;
        if (!openLists.delete(list)) openLists.add(list);
        renderInspector();
        break;
      }
      case "delete-everywhere": {
        // in use: their instances go too, everywhere, after a confirmation that says what and where
        const hashes = pickedGroup();
        const ents = hashes.map(entryOf).filter((x): x is CatalogListing["entries"][number] => !!x);
        const canvases = new Set(hashes.length === 1 ? places.map((pl) => pl.canvasId) : []).size || ents.reduce((t, x) => Math.max(t, x.canvases), 0);
        return deleteEverywhere(session, { hashes, name: ents[0]?.name, uses: ents.reduce((t, x) => t + x.instances, 0), canvases, places: places.map((pl) => `${pl.boardName} › ${pl.canvasName}`) }).then(async () => {
          await refresh();
          focusList();
        });
        break;
      }
      case "delete": {
        const e = entryOf(hash);
        return confirmDialog({
          title: `Delete “${e?.name || "Untitled"}” from the library?`,
          lines: [desktopBridge() ? `Its file (${fmtBytes(e?.size ?? 0)}) goes to the workspace's .trash once nothing can use it any more.` : `Its file (${fmtBytes(e?.size ?? 0)}) is erased from this browser's storage once nothing can use it any more.`],
          confirmLabel: "Delete item",
        }).then(async (ok) => {
          if (ok) await session.deleteAsset(hash);
          await refresh();
          focusList();
        });
        break;
      }
    }
  };
  /** The details panel's buttons that are commands (the others only show something, or edit the form in place). */
  const PANEL_COMMANDS: Readonly<Record<string, readonly [id: string, title: string, hint: string, risk: Risk]>> = {
    "place": ["library.place", "Place on canvas", "The item, on the open canvas", "edit"],
    "place-all": ["library.placeAll", "Place selected items", "The selected items, in a grid", "edit"],
    "favorite": ["library.favorite", "Favourite", "Add it to the favourites, or take it out", "edit"],
    "favorite-all": ["library.favoriteAll", "Favourites", "Add them to the favourites, or take them out", "edit"],
    "hide": ["library.hide", "Hide", "Into the hidden items, or back out", "confirm"],
    "hide-all": ["library.hideAll", "Hide them", "Into the hidden items, or back out", "confirm"],
    "export-files-all": ["library.exportFiles", EXPORT_WORDS.zip("items").title, EXPORT_WORDS.zip("items").hint, "confirm"],
    "export-all": ["library.exportArchive", EXPORT_WORDS.canvast("items").title, EXPORT_WORDS.canvast("items").hint, "confirm"],
    "export": ["library.export", EXPORT_WORDS.canvast("item").title, EXPORT_WORDS.canvast("item").hint, "confirm"],
    "slideshow-all": ["library.slideshow", "Slideshow of these", "The selected items one after another", "edit"],
    "delete-all": ["library.deleteUnused", "Delete the unused", "The selected that no canvas uses", "confirm"],
    "delete-everywhere": ["library.deleteEverywhere", "Delete everywhere", "The items and every use of them", "confirm"],
    "delete": ["library.delete", "Delete the item", "From the library, when nothing uses it", "confirm"],
    "show": ["library.showOnCanvas", "Show on canvas", "The canvas with it, at it", "edit"],
    "adopt-tag": ["library.adoptTag", "Add suggested tag", "A tag it has on a canvas, on the item", "edit"],
    "tag-all": ["library.tag", "Tag them", "One tag on every selected item", "edit"],
    "untag": ["library.untag", "Remove the tag", "From every selected item", "edit"],
    "field-remove": ["library.removeProperty", "Remove the property", "One property of its note", "edit"],
    "organize": ["library.organize", "Organize", "Folders and tags of the selected items", "edit"],
    "download": ["library.download", "Download the file", "Its file, to this device", "confirm"],
    "rename": ["library.rename", "Rename the item", "Give it a new name", "edit"],
    "rename-all": ["library.renameAll", "Rename them", "Enumerate, replace or add text", "edit"],
    "open-tab": ["library.openTab", "Open in tab", "The file, as the browser shows it", "edit"],
    "photocraft": ["library.photocraft", "Edit in PhotoCraft", "The picture in the photo editor", "edit"],
    "thumb": ["library.thumbnail", "Choose a thumbnail", "A picture of your own for its card", "edit"],
    "thumb-all": ["library.thumbnailAll", "Choose thumbnails", "One picture for every selected card", "edit"],
    "open-app": ["library.openApp", "Open externally", "The file, in this computer's app for it", "confirm"],
    "show-file": ["library.showFile", "Show the file", "In this computer's file manager", "edit"],
    "add-mark": ["library.addBookmark", "Bookmark this view", "In the file's view", "edit"],
    "props-in-note": ["library.propertiesInNote", "Properties in note", "A note's properties at the top of the note, or in the details", "edit"],
  };
  /** The details' commands that show the person their own dialog first (ADR 0205: an agent's run is asked there, once). */
  const ASKS = new Set(["delete", "delete-all", "delete-everywhere"]);
  const panelData: OptionSpec = { name: "data", type: "json", doc: "what the button carries: canvas (an id), tag, index" };
  provideLibraryCommands(root, "library-panel", () => Object.entries(PANEL_COMMANDS).filter(([action]) => action !== "photocraft" || !!editInPhotoCraft).map(([action, [id, title, hint, risk]]): Command => ({
    id, group: "Library", kind: "library", title, hint, risk, ...(ASKS.has(action) ? { asks: true } : {}),
    options: [{ name: "hash", type: "id", doc: "the item (default: the one shown in the details)" }, { name: "hashes", type: "ids", doc: "the items (default: the selected)" }, panelData, { name: "on", type: "boolean", doc: "on or off (default: the other of what it is now)" }],
    // (the details lent to another view, the Notes view's beside its note: they work there as in the Library)
    why: () => (!visible && !elsewhere ? "This works in the Library." : session.readOnly && risk !== "read" && action !== "download" && action !== "show" ? REASON.readOnly : !selected ? REASON.noSelection : null),
    exec: (o) => {
      const hash = (o["hash"] as string | undefined) ?? selected!;
      const anchor = pq<HTMLElement>(`[data-action="${action}"]`) ?? inspector;
      const pressed = o["on"] === undefined ? anchor.getAttribute("aria-pressed") === "true" : o["on"] !== true;
      return panelAct(action, { hash, group: (o["hashes"] as string[] | undefined) ?? [...picked], data: { ...anchor.dataset, ...((o["data"] as Record<string, string>) ?? {}) }, pressed, anchor })?.then(() => undefined);
    },
  })));
  onPanel("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !selected) return;
    const hash = selected;
    const group = [...picked];
    // (listed a page at a time: the details of picked items not drawn yet are fetched first, then the button does what it does)
    if (pagesNow() && [hash, ...group].some((h) => !pagedCache.has(h))) return void ensure([hash, ...group]).then(() => b.isConnected && b.click());
    const action = b.dataset["action"] ?? "";
    const id = PANEL_COMMANDS[action]?.[0];
    if (id) return void pressCommand(id, { hash, hashes: group, data: { ...b.dataset } as Record<string, string>, on: b.getAttribute("aria-pressed") !== "true" });
    panelAct(action, { hash, group, data: { ...b.dataset }, pressed: b.getAttribute("aria-pressed") === "true", anchor: b }); // view-state: (what only shows something or edits the form in place)
  });
  /** Counts presses and clicks anywhere: a field that would take the focus back after a write first checks that none came in between. */
  let inputs = 0;
  // view-state: (counts the presses and keys, to tell a suggestion chosen)
  for (const type of ["pointerdown", "keydown"] as const) window.addEventListener(type, () => void inputs++, { capture: true });
  // commands: library.saveProperties (a list's item added: saveNotes presses it)
  onPanel("keydown", (e) => {
    const input = e.target as HTMLInputElement;
    if (input.classList.contains("field-item-input")) {
      if (e.key === "Enter") {
        e.preventDefault();
        addItem(input);
      } else if (e.key === "Backspace" && !input.value) {
        const last = input.previousElementSibling;
        const hash = inspector.dataset["hash"];
        if (last && hash) {
          last.remove();
          saveNotes(hash);
        }
      }
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && input.dataset["oneLine"] !== undefined) {
      e.preventDefault(); // (a long value on one line stays one: Enter ends it, as in a short one)
      input.blur();
      return;
    }
    if (!input.classList.contains("tag-input") || e.key !== "Enter" || !selected) return;
    e.preventDefault();
    const add = input.value.split(",");
    input.value = ""; // consumed; the re-render must not restore it
    if (!add.join("").trim()) return;
    const note = tagFormatNote(add);
    if (note) {
      session.editor.message = note;
      session.editor.changed();
    }
    const seq = ++inputs;
    // One asset, or every picked one.
    const group = input.classList.contains("bulk-tag-input") ? [...picked] : [selected];
    void commands.execute("library.addTags", { hashes: group, tags: add }).then(() => {
      // back to the field for the next tag, unless something else was clicked or pressed meanwhile (the focus is not taken from it)
      if (inputs === seq) pq<HTMLInputElement>(".tag-input")?.focus();
    });
  });
  // Tags typed in the details (one item, or every picked one): a command, as every change is (ADR 0205).
  provideLibraryCommands(root, "library-tags", () => [
    { id: "library.addTags", group: "Library", kind: "library", title: "Add tags", hint: "To the items, as typed", risk: "edit",
      options: [{ name: "hashes", type: "ids", doc: "the items", required: true }, { name: "tags", type: "json", doc: "the tags, a list of words", required: true }],
      why: () => (session.readOnly ? REASON.readOnly : null),
      exec: async (o) => {
        const add = o["tags"];
        if (!Array.isArray(add) || !add.every((t) => typeof t === "string")) return { ok: false, error: '"tags" is a list of words.' };
        const hashes = o["hashes"] as string[];
        await session.organize((c) => c.updateMetaEach(hashes.map((hash) => ({ hash, change: { addTags: add } }))), `Added ${add.map((t) => `#${t.trim()}`).join(", ")}`);
      } },
  ]);
  // A property's value suggests what the others of that name say.
  onPanel("focusin", (e) => {
    const box = e.target as HTMLElement;
    if (!box.matches?.("input[list='field-value-suggest']")) return;
    const key = box.closest(".asset-field")?.querySelector<HTMLInputElement>(".field-key")?.value.trim();
    const list = root.querySelector<HTMLDataListElement>("#field-value-suggest"); // (outside the panel: a redraw of the panel keeps what it offers)
    if (!key || !list) return;
    const pages = pagesNow();
    void (pages ? pages.fieldValues(key, hiddenMode).catch(() => []) : Promise.resolve(propValues(listing?.entries ?? [], key, 50, hiddenMode))).then((values) => {
      if (document.activeElement === box || !box.isConnected) list.replaceChildren(...values.map((v) => Object.assign(document.createElement("option"), { value: v })));
    });
  });
  /** What is typed in a list's box becomes its next item. */
  const addItem = (input: HTMLInputElement): void => {
    const words = input.value.trim();
    const hash = inspector.dataset["hash"];
    input.value = "";
    if (!words || !hash) return;
    input.insertAdjacentHTML("beforebegin", itemHtml(words));
    keepTypeOf(input.closest<HTMLElement>(".field-list")!);
    saveNotes(hash);
  };
  // A list's items are moved by dragging them.
  let draggedItem: HTMLElement | null = null;
  onPanel("dragstart", (e) => {
    draggedItem = (e.target as HTMLElement).closest?.<HTMLElement>(".field-item") ?? null;
    if (draggedItem) e.dataTransfer?.setData("text/plain", draggedItem.dataset["item"]!);
  });
  onPanel("dragover", (e) => {
    const over = (e.target as HTMLElement).closest?.<HTMLElement>(".field-item");
    if (!draggedItem || !over || over === draggedItem || over.parentElement !== draggedItem.parentElement) return;
    e.preventDefault();
    const box = over.getBoundingClientRect();
    over.parentElement!.insertBefore(draggedItem, e.clientX < box.left + box.width / 2 ? over : over.nextElementSibling);
  });
  // commands: library.saveProperties (an item of a list dragged: saveNotes presses it)
  onPanel("dragend", () => {
    const hash = inspector.dataset["hash"];
    if (draggedItem && hash) saveNotes(hash);
    draggedItem = null;
  });
  // A value that does not fit its type says so while it is typed.
  // typing: (the note's properties, written as they are typed)
  // commands: library.saveProperties (saveNotes presses it as a property is typed)
  onPanel("input", (e) => {
    const box = e.target as HTMLInputElement;
    // (a suggestion chosen is an item at once)
    if (box.classList.contains("field-item-input") && !(e as InputEvent).inputType && box.value) return addItem(box);
    const li = box.closest<HTMLElement>(".asset-field");
    if (!li || !box.classList.contains("field-value") || box.dataset["written"] !== undefined) return; // (a checkbox and a picker can only hold what fits)
    const warn = typeWarning(li.dataset["type"] as PropType, box.value);
    box.toggleAttribute("aria-invalid", !!warn);
    const line = li.querySelector<HTMLElement>(".field-warn")!;
    line.hidden = !warn;
    line.lastElementChild!.textContent = warn;
  });
  /** A value of a type read from it, edited: the name keeps that type, so what is typed next is checked against it. */
  const keepTypeOf = (box: HTMLElement): void => {
    const li = box.closest<HTMLElement>(".asset-field");
    const key = li?.querySelector<HTMLInputElement>(".field-key")?.value.trim();
    const type = li?.dataset["type"] as PropType | undefined;
    if (key && type && type !== "text" && box.classList.contains("field-value") && !hasPropType(key)) setSetting("library.propTypes", withPropType(settings.get("library.propTypes"), key, type));
  };
  // (a date is typed part by part, each one a change: stored only when it is left)
  const isPicker = (box: HTMLInputElement): boolean => box.type === "date" || box.type === "datetime-local";
  // commands: library.saveProperties (saveNotes presses it when a field is left)
  onPanel("focusout", (e) => {
    const box = e.target as HTMLInputElement;
    const hash = inspector.dataset["hash"];
    if (box.classList?.contains("field-item-input")) return addItem(box); // (words left in a list's box are an item)
    if (box.dataset?.["prop"] === undefined || !hash) return;
    if (isPicker(box) && fieldValueOf(box) !== box.dataset["written"]) keepTypeOf(box); // (only passed through: nothing to keep)
    // Stored when left, change event or not: a box drawn again while it was typed in holds the words but has no change to tell. (After this event: a box being taken away by a redraw is not read.)
    window.setTimeout(() => {
      if (box.isConnected && inspector.dataset["hash"] === hash) saveNotes(hash);
    }, 0);
  });
  // typing: (the note's properties, written as they are typed)
  // commands: library.saveProperties (saveNotes presses it on a change)
  onPanel("change", (e) => {
    const box = e.target as HTMLInputElement;
    if (box.classList.contains("field-item-input")) return;
    // the note or a field: stored when it is left (or Enter in a field)
    if (box.dataset["prop"] !== undefined) {
      const hash = inspector.dataset["hash"];
      if (isPicker(box)) return;
      keepTypeOf(box);
      if (hash) saveNotes(hash);
      return;
    }
  });

  thumbSlots(root);
  // A thumbnail with see-through pixels gets a chequered ground (cards, filmstrip and the details picture) so it reads as transparent.
  const alphaOf = new Map<string, boolean>();
  root.addEventListener(
    "load",
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || img === vw.slideImg) return;
      const host = img.closest<HTMLElement>(".asset-card, .film-item, .asset-preview");
      if (!host) return;
      const key = img.dataset["hash"] ?? img.src;
      let a = alphaOf.get(key);
      if (a === undefined) {
        a = hasAlpha(img);
        if (alphaOf.size > 4000) alphaOf.clear();
        alphaOf.set(key, a);
      }
      host.classList.toggle("has-alpha", a && !img.classList.contains("is-font-thumb")); // (a font's letters stand on the card itself, no chequered ground)
    },
    true,
  );

  /**
   * Before placing pictures that have library tags: ask whether the placed items should carry those tags as in-canvas tags
   * (ADR 0062). Returns true (with tags), false (without), or null when cancelled; false at once when none has tags.
   */
  const askPlaceTags = async (hashes: readonly string[]): Promise<boolean | null> => {
    const tagged = hashes.map(entryOf).filter((e): e is CatalogListing["entries"][number] => !!e && meta(e).tags.length > 0);
    if (!tagged.length) return false;
    const names = [...new Set(tagged.flatMap((e) => meta(e).tags))].slice(0, 6).map((t) => `#${t}`).join(" ");
    const answer = await chooseDialog({
      title: "Put their tags on the canvas too?",
      lines: [`${tagged.length === 1 ? "This picture has" : `${tagged.length} of these pictures have`} library tags (${names}). In-canvas tags label the placed items on the canvas and are separate from the library's tags.`],
      choices: [
        { value: "with", label: "Place with their tags", help: "Each placed item gets its picture's tags as in-canvas tags." },
        { value: "without", label: "Place without tags", help: "The items are placed untagged." },
      ],
      confirmLabel: "Place",
    });
    return answer === null ? null : answer === "with";
  };

  // ---- the details panel's height on small screens: drag the grip (or use the arrow keys); double-click goes back to the default
  const grip = root.querySelector<HTMLElement>(".sheet-grip")!;
  const sheetRange = (): { min: number; max: number } => ({ min: 120, max: Math.round(window.innerHeight * 0.88) });
  const setSheet = (h: number | null, save: boolean): void => {
    const { min, max } = sheetRange();
    ui.sheetH = h === null ? null : Math.max(min, Math.min(max, Math.round(h)));
    if (ui.sheetH) body.style.setProperty("--sheet-h", `${ui.sheetH}px`);
    else body.style.removeProperty("--sheet-h");
    grip.setAttribute("aria-valuenow", String(ui.sheetH ?? inspector.offsetHeight));
    if (save) saveUi();
  };
  // view-state: (the details sheet's height)
  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = inspector.offsetHeight;
    grip.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent): void => setSheet(startH + (startY - ev.clientY), false);
    const up = (): void => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
      saveUi();
    };
    grip.addEventListener("pointermove", move);
    // view-state: (the details sheet's height)
    grip.addEventListener("pointerup", up);
    // view-state: (the details sheet's height)
    grip.addEventListener("pointercancel", up);
  });
  grip.addEventListener("dblclick", () => setSheet(null, true)); // view-state: (the panel's size)
  // On a phone the sheet sits on the bottom edge and the grip on its top: keep the grip where the sheet really is, whatever its content.
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => body.style.setProperty("--sheet-now", `${inspector.offsetHeight}px`)).observe(inspector);
  // view-state: (the details sheet's height)
  grip.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    setSheet(inspector.offsetHeight + (e.key === "ArrowUp" ? 48 : -48), true);
    e.preventDefault();
    e.stopPropagation();
  });

  // ---- the library and details panels' widths on a wide screen: drag the edge (or use the arrow keys); double-click goes back to the default.
  // While an edge is dragged only the panel follows the pointer (once a frame), over the grid or away from it: the grid keeps its place and
  // size, so nothing but the panel is laid out or painted again; it takes its new place once, when the edge is let go (moving it with every
  // pixel repainted every thumbnail, and the drag crawled).
  let resizing = false;
  for (const g of root.querySelectorAll<HTMLElement>(".col-grip")) {
    const isSide = g.dataset["grip"] === "side";
    const range = isSide ? SIDE_W : INSP_W;
    const panel = isSide ? side : inspector;
    const set = (w: number | null, save: boolean): void => {
      const v = w === null ? null : Math.max(range.min, Math.min(range.max, Math.round(w)));
      if (isSide) ui.sideW = v;
      else ui.inspW = v;
      applyUi();
      g.setAttribute("aria-valuenow", String(v ?? panel.offsetWidth));
      if (save) saveUi();
    };
    g.setAttribute("aria-valuemin", String(range.min));
    g.setAttribute("aria-valuemax", String(range.max));
    // view-state: (a panel's width)
    g.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startW = panel.offsetWidth;
      g.setPointerCapture(e.pointerId);
      g.classList.add("is-dragging");
      resizing = true;
      let want = startW;
      let frame = 0;
      const drag = isSide ? "is-resizing-side" : "is-resizing-insp";
      // (the panel's own width and margin, set on it: a value set on the Library's body would be inherited by every card, each restyled every frame)
      const place = (w: number): void => {
        panel.style.flex = `0 0 ${w}px`;
        panel.style.setProperty(isSide ? "margin-right" : "margin-left", `${startW - w}px`);
      };
      place(startW);
      body.classList.add(drag);
      const move = (ev: PointerEvent): void => {
        want = Math.max(range.min, Math.min(range.max, Math.round(startW + (isSide ? ev.clientX - startX : startX - ev.clientX))));
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          place(want);
          g.style.transform = `translateX(${(want - startW) * (isSide ? 1 : -1)}px)`;
        });
      };
      const up = (): void => {
        g.classList.remove("is-dragging");
        g.removeEventListener("pointermove", move);
        g.removeEventListener("pointerup", up);
        g.removeEventListener("pointercancel", up);
        cancelAnimationFrame(frame);
        resizing = false;
        body.classList.remove(drag);
        panel.style.removeProperty("flex");
        panel.style.removeProperty(isSide ? "margin-right" : "margin-left");
        g.style.transform = "";
        set(want, true);
        relayout();
      };
      g.addEventListener("pointermove", move);
      // view-state: (a panel's width)
      g.addEventListener("pointerup", up);
      // view-state: (a panel's width)
      g.addEventListener("pointercancel", up);
    });
    g.addEventListener("dblclick", () => set(null, true)); // view-state: (a panel's width)
    g.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      set(panel.offsetWidth + (e.key === "ArrowRight" ? 1 : -1) * (isSide ? 1 : -1) * 16, true);
      e.preventDefault();
      e.stopPropagation();
    });
  }

  // ---- "Place on…": an existing canvas, a new canvas in a board, or a new board
  const placeMenu = root.querySelector<HTMLElement>(".place-menu")!;
  let placing: string[] = [];
  const closePlaceMenu = (): void => {
    placeMenu.hidden = true;
    placing = [];
  };
  const placeFilter = boardFilterState();
  const openPlaceMenu = (anchor: HTMLElement, hashes: string[]): void => {
    const tree = session.tree;
    if (!tree || !hashes.length) return;
    placing = hashes;
    const cur = session.current;
    const n = hashes.length;
    placeMenu.innerHTML =
      `<p class="pm-title">Place ${n === 1 ? "it" : `these ${n}`} on</p>` +
      boardFilterHtml(placeFilter, "place-find") +
      // (the board and canvas switcher's own rows and styles: the one list to pick a canvas from)
      canvasPickHtml(tree, cur?.canvasId ?? null, { attr: "pm", newRows: true });
    wireBoardFilter(placeMenu, { board: ".nav-board", head: ".nav-board-head", row: ".nav-canvas-row", current: (s) => !!s.querySelector(".nav-canvas.is-active") }, placeFilter);
    placeMenu.hidden = false;
    const r = anchor.getBoundingClientRect();
    const w = placeMenu.offsetWidth;
    const h = placeMenu.offsetHeight;
    placeMenu.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
    placeMenu.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, r.bottom + MENU_GAP))}px`;
    placeMenu.querySelector<HTMLElement>("button")?.focus();
  };
  // commands: (each choice runs library.placeOn)
  placeMenu.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-pm]");
    if (!b) return;
    const hashes = [...placing]; // (closing the menu forgets what it was for)
    closePlaceMenu();
    pressCommand("library.placeOn", { hashes, where: b.dataset["pm"]!, id: b.dataset["id"] ?? "" });
  });
  const placeOn = (hashes: string[], kind: string, id: string): Promise<unknown> => {
    const card = hashes.length === 1 ? vw.cardInView(hashes[0]!) : undefined;
    const target = kind === "canvas" ? { canvasId: id } : kind === "new-canvas" ? { newCanvasIn: id } : ({ newBoard: true } as const);
    return askPlaceTags(hashes).then((withTags) => {
      if (withTags === null) return;
      showCanvas();
      return session.placeAssetsOn(hashes, target, withTags, card);
    });
  };
  // view-state: (a press outside closes the Place menu)
  document.addEventListener("pointerdown", (e) => {
    if (!placeMenu.hidden && !(e.target as HTMLElement).closest?.(".place-menu, [data-action$='-menu']")) closePlaceMenu();
  });
  // view-state: (Escape closes the Place menu)
  placeMenu.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closePlaceMenu();
      e.stopPropagation();
    }
  });

  // ---- sidebar: scope, folders
  // ---- dragging items onto the sidebar: a folder moves them into it, Unfiled out of theirs, a tag adds it, Favourites marks them
  const DRAG_TYPE = LIBRARY_DRAG;
  // Dragging out of the app (desktop, with Alt): a drag starts at once, so what its files are is read when the pointer goes down. Hidden items stay in: their files are
  // encrypted, and a drag cannot stop to ask, as Copy file does, before a readable copy leaves the app.
  const outPaths = new Map<string, string>();
  let outFolder = "";
  const dragPick = (hash: string): string[] => (picked.has(hash) ? [...picked] : [hash]); // (a picked one carries the whole pick)
  const outFiles = (hashes: readonly string[]): string[] | null => {
    const shown = hashes.filter((h) => { const en = entryOf(h); return !!en && !meta(en).hidden; });
    const rels = shown.map((h) => outPaths.get(h)).filter((p): p is string => !!p && !p.startsWith(".hidden/"));
    return shown.length && rels.length === shown.length ? rels : null;
  };
  // view-state: (the files' paths read ahead, for a drag out of the window)
  grid.addEventListener("pointerdown", (e) => {
    const bridge = desktopBridge();
    const hash = (e.target as HTMLElement).closest<HTMLElement>(".asset-card")?.dataset["hash"];
    if (!bridge || !hash || hiddenMode) return;
    void bridge.workspace().then((w) => void (outFolder = w?.path ?? ""));
    for (const h of dragPick(hash).slice(0, MAX_DRAG_OUT)) {
      const en = entryOf(h);
      if (en && !meta(en).hidden && !outPaths.has(h)) void session.storage?.originals.fileOf(h).then((p: string | null) => void (p && outPaths.set(h, p)), () => undefined);
    }
  });
  grid.addEventListener("dragstart", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(".asset-card");
    if (!card || !e.dataTransfer) return;
    const hash = card.dataset["hash"]!;
    const hashes = dragPick(hash);
    const bridge = desktopBridge();
    const rels = bridge && !hiddenMode && hashes.length <= MAX_DRAG_OUT ? outFiles(hashes) : null;
    // With Alt: a real file drag, for what will not take the plain one. It is that drag alone: nothing here receives it.
    if (bridge && e.altKey) {
      e.preventDefault();
      if (rels) bridge.startDrag(rels);
      session.editor.message = rels ? "" : hashes.some((h) => { const en = entryOf(h); return !en || meta(en).hidden; }) ? "Hidden items cannot be dragged out of the app: use Copy file." : "Their files are not ready yet: try again.";
      if (!rels) session.editor.changed();
      return;
    }
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(hashes));
    // (and their addresses, for a program that takes them; inside the app DRAG_TYPE decides)
    if (rels && outFolder) e.dataTransfer.setData("text/uri-list", `${rels.map((r) => encodeURI(`file://${outFolder}/${r}`).replace(/[?#]/g, encodeURIComponent)).join("\r\n")}\r\n`);
    dragCell = hash;
    e.dataTransfer.setData("text/plain", hashes.length > 1 ? `${hashes.length} items` : (entryOf(hash)?.name ?? ""));
    e.dataTransfer.effectAllowed = "copy"; // (never a move: a file manager must not be able to take a file out of the library)
    // What is dragged: up to DRAG_STACK of their thumbnails stacked, with how many there are.
    const stack = document.createElement("div");
    stack.className = "drag-stack";
    const urls = hashes.map((h) => thumbUrls.get(h)).filter((u): u is string => !!u).slice(0, DRAG_STACK);
    // (the first on top: drawn last)
    stack.innerHTML = `${urls.map((u, i) => `<img src="${u}" alt="" style="--i:${i}">`).reverse().join("")}${hashes.length > 1 ? `<span class="drag-count">${hashes.length}</span>` : ""}`;
    document.body.appendChild(stack);
    const box = stack.getBoundingClientRect();
    e.dataTransfer.setDragImage(stack, box.width / 2, box.height / 2);
    setTimeout(() => stack.remove());
    // The strip at the top: drop them there to place them on the open canvas (the library stays open).
    if (!session.readOnly && hashes.some((h) => entryOf(h)?.present === true)) {
      placeZone.querySelector("span")!.textContent = `Drop here to place ${hashes.length === 1 ? "it" : `these ${hashes.length}`} on ${session.current && session.tree ? crumbOf(session.current.canvasId) : "the open canvas"}`;
      showPlaceZone(true);
    }
    // Every place they can be dropped shows it, as the strip does.
    for (const t of side.querySelectorAll<HTMLElement>("[data-scope]")) if (takesDrop(t)) t.classList.add("drop-zone");
  });
  // (on the document: the card dragged may be gone from the grid by then, which is drawn as it scrolls, and its end would not reach the grid)
  const dragOver = (): void => {
    dragCell = null;
    showPlaceZone(false);
    for (const t of root.querySelectorAll<HTMLElement>(".drop-zone")) t.classList.remove("is-drop-target");
    for (const t of side.querySelectorAll<HTMLElement>(".drop-zone")) t.classList.remove("drop-zone");
  };
  // view-state: (a drag ends: the Place strip goes)
  document.addEventListener("dragend", dragOver, true);
  // view-state: (a drop ends the drag: the Place strip goes)
  document.addEventListener("drop", () => queueMicrotask(dragOver), true);
  const placeZone = root.querySelector<HTMLElement>(".assets-place-zone")!;
  /** The strip shown while items are dragged; the page's top bars step aside for it (`body.is-placing`, a class: a selector asking the whole page whether the strip showed restyled all of it at every drag). */
  function showPlaceZone(on: boolean): void {
    placeZone.hidden = !on;
    document.body.classList.toggle("is-placing", on);
  }
  placeZone.addEventListener("dragover", (e) => {
    if (!e.dataTransfer?.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    placeZone.classList.add("is-drop-target");
  });
  placeZone.addEventListener("dragleave", () => placeZone.classList.remove("is-drop-target"));
  placeZone.addEventListener("drop", (e) => {
    e.preventDefault();
    showPlaceZone(false);
    placeZone.classList.remove("is-drop-target");
    const hashes = (JSON.parse(e.dataTransfer?.getData(DRAG_TYPE) || "[]") as string[]).filter((h) => entryOf(h)?.present === true);
    if (hashes.length) pressCommand("library.placeDragged", { hashes });
  });
  /** Whether a row of the sidebar takes dropped items (a folder, a tag, Unfiled, Favourites). */
  const takesDrop = (t: HTMLElement): boolean => {
    const k = t.dataset["scope"] ?? "";
    return !session.readOnly && (k.startsWith("folder:") || k.startsWith("tag:") || k === "unfiled" || k === "favorites");
  };
  /** The sidebar row a drag is over: anywhere on it, its pin and its ⋯ too (shown over the row's right end while the pointer is on it). */
  const sideRowAt = (el: HTMLElement): HTMLElement | null => el.closest<HTMLElement>("[data-scope]") ?? el.closest(".side-row")?.querySelector<HTMLElement>(":scope > [data-scope]") ?? null;
  const dropTarget = (e: DragEvent): HTMLElement | null => {
    const t = sideRowAt(e.target as HTMLElement);
    return t && e.dataTransfer?.types.includes(DRAG_TYPE) && takesDrop(t) ? t : null;
  };
  let over: HTMLElement | null = null;
  const lightDrop = (t: HTMLElement | null): void => {
    if (over === t) return;
    over?.classList.remove("is-drop-target");
    over = t;
    over?.classList.add("is-drop-target");
  };
  // ---- the sidebar's sections are put in another order by dragging their heads (or Alt+Up and Alt+Down on one): kept with the layout
  sortableSections(side, {
    key: "sec",
    head: ".side-head",
    keyHead: "[data-sec-toggle]",
    order: () => su().sections,
    set: (order) => {
      su().sections = order;
      saveUi();
      renderSide();
    },
    headOf: (id) => side.querySelector<HTMLElement>(`[data-sec-toggle="${id}"]`),
  });
  side.addEventListener("dragover", (e) => {
    const t = dropTarget(e);
    lightDrop(t);
    if (!t) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = "copy";
  });
  side.addEventListener("dragleave", (e) => {
    if (!side.contains(e.relatedTarget as Node | null)) lightDrop(null);
  });
  side.addEventListener("drop", (e) => {
    const t = dropTarget(e);
    lightDrop(null);
    if (!t) return;
    e.preventDefault();
    const hashes = (JSON.parse(e.dataTransfer!.getData(DRAG_TYPE) || "[]") as string[]).filter((h) => !!entryOf(h));
    if (!hashes.length) return;
    pressCommand("library.dropOn", { hashes, scope: t.dataset["scope"]! });
  });
  // The drops of the Library (ADR 0205): items onto the Place strip, onto a folder, a tag, Unfiled or Favourites, a folder onto another.
  provideLibraryCommands(root, "library-drops", () => [
    { id: "library.placeDragged", group: "Library", kind: "library", title: "Place dragged items", hint: "On the open canvas, tags asked for first", risk: "edit",
      options: [{ name: "hashes", type: "ids", doc: "the items", required: true }],
      why: () => (session.readOnly ? REASON.readOnly : session.current ? null : REASON.noCanvas),
      exec: async (o) => {
        const hashes = (o["hashes"] as string[]).filter((h) => entryOf(h)?.present === true);
        const withTags = await askPlaceTags(hashes);
        if (withTags === null) return { ok: true, note: "Nothing placed." };
        const n = await session.placeAssets(hashes, withTags);
        if (!n) return;
        session.editor.message = `Placed ${plural(n, "item")} on ${session.current && session.tree ? crumbOf(session.current.canvasId) : "the open canvas"}.`;
        session.editor.changed();
      } },
    { id: "library.dropOn", group: "Library", kind: "library", title: "Drop items on the sidebar", hint: "Into a folder, a tag or the favourites", risk: "edit",
      options: [{ name: "hashes", type: "ids", doc: "the items", required: true }, { name: "scope", type: "text", doc: "the sidebar's row: folder:<id>, tag:<name>, unfiled or favorites", required: true }],
      why: () => (session.readOnly ? REASON.readOnly : null),
      exec: async (o) => {
        const hashes = (o["hashes"] as string[]).filter((h) => !!entryOf(h));
        if (!hashes.length) return { ok: false, error: "None of those items is in the library." };
        const k = String(o["scope"]);
        if (!/^(folder:|tag:)./.test(k) && k !== "unfiled" && k !== "favorites") return { ok: false, error: '"scope" is folder:<id>, tag:<name>, unfiled or favorites.' };
        const t = side.querySelector<HTMLElement>(`[data-scope="${CSS.escape(k)}"]`);
        const label = k.startsWith("tag:") ? (sideTagLabels.get(k) ?? k.slice(4)) : (t?.querySelector(".side-label")?.textContent ?? k);
        const change = scopeChange(k, label);
        const what = k.startsWith("folder:") ? `Moved to ${label}` : k === "unfiled" ? "Taken out of their folders" : k === "favorites" ? "Added to the favourites" : `Tagged #${label}`;
        const work = (): Promise<boolean> => session.organize((c) => c.updateMetaEach(hashes.map((hash) => ({ hash, change }))), `${what}: ${plural(hashes.length, "item")}`);
        const said = (ok: boolean): string | undefined => (ok ? `${what}: ${plural(hashes.length, "item")}.` : undefined);
        // (into a folder or out of one: their files move, shown as they go)
        if (k.startsWith("folder:") || k === "unfiled") return void (await withFileProgress(`Moving ${plural(hashes.length, "item")}`, work, said));
        else
          await work().then((ok) => {
            const text = said(ok);
            if (!text) return;
            session.editor.message = text;
            session.editor.changed();
          });
      } },
    { id: "library.moveFolderInto", group: "Library", kind: "library", title: "Move a folder into another", hint: "Or to the top: as Move to… does", risk: "edit",
      options: [{ name: "id", type: "id", doc: "the folder", required: true }, { name: "to", type: "id", doc: "the folder it goes into (none: the top)" }],
      why: () => (session.readOnly ? REASON.readOnly : null),
      exec: (o) => moveFolderInto(String(o["id"]), (o["to"] as string | undefined) ?? null),
    },
  ]);

  // ---- a folder dragged onto another goes into it, onto the Folders heading to the top (as Move to… in its menu)
  const FOLDER_DRAG = "application/x-canvast-folder";
  let draggedFolder: string | null = null;
  const folderDrop = (el: HTMLElement): { el: HTMLElement; to: string | null } | null => {
    if (!draggedFolder || !listing) return null;
    const at = sideRowAt(el);
    const row = at?.dataset["scope"]?.startsWith("folder:") ? at : null;
    if (row) {
      const to = row.dataset["scope"]!.slice(7);
      return folderSubtree(listing.folders, draggedFolder).has(to) ? null : { el: row, to };
    }
    const head = el.closest<HTMLElement>('[data-sec="folders"] > .side-head');
    return head ? { el: head, to: null } : null;
  };
  side.addEventListener("dragstart", (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.side-item[data-scope^="folder:"]');
    if (!row || session.readOnly || !e.dataTransfer) return;
    draggedFolder = row.dataset["scope"]!.slice(7);
    e.dataTransfer.setData(FOLDER_DRAG, draggedFolder);
    e.dataTransfer.setData("text/plain", row.querySelector(".side-label")?.textContent ?? "");
    e.dataTransfer.effectAllowed = "move";
    for (const t of side.querySelectorAll<HTMLElement>('[data-scope^="folder:"], [data-sec="folders"] > .side-head')) if (folderDrop(t)) t.classList.add("drop-zone");
  });
  // view-state: (a folder's drag ends)
  document.addEventListener("dragend", () => void (draggedFolder = null), true);
  side.addEventListener("dragover", (e) => {
    const t = e.dataTransfer?.types.includes(FOLDER_DRAG) ? folderDrop(e.target as HTMLElement) : null;
    if (!t) return;
    lightDrop(t.el);
    e.preventDefault();
    e.dataTransfer!.dropEffect = "move";
  });
  side.addEventListener("drop", (e) => {
    const t = e.dataTransfer?.types.includes(FOLDER_DRAG) ? folderDrop(e.target as HTMLElement) : null;
    const id = draggedFolder;
    draggedFolder = null;
    if (!t || !id) return;
    e.preventDefault();
    lightDrop(null);
    pressCommand("library.moveFolderInto", { id, ...(t.to ? { to: t.to } : {}) });
  });
  // ---- in your order, a saved search is dragged to its place among the others: above a row's middle before it, below after it
  const SAVED_DRAG = "application/x-canvast-saved-search";
  let draggedSaved: { q: string; m: SearchWay } | null = null;
  const savedRowAt = (el: HTMLElement): HTMLElement | null => (draggedSaved ? el.closest<HTMLElement>(".side-item[data-saved-search]") : null);
  side.addEventListener("dragstart", (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.side-item[data-saved-search][draggable="true"]');
    if (!row || !e.dataTransfer) return;
    draggedSaved = { q: row.dataset["savedSearch"]!, m: (row.dataset["savedWay"] ?? "all") as SearchWay };
    e.dataTransfer.setData(SAVED_DRAG, draggedSaved.q);
    e.dataTransfer.setData("text/plain", row.querySelector(".side-label")?.textContent ?? "");
    e.dataTransfer.effectAllowed = "move";
    for (const t of side.querySelectorAll<HTMLElement>(".side-item[data-saved-search]")) if (t !== row) t.classList.add("drop-zone");
  });
  // view-state: (a saved search's drag ends)
  document.addEventListener("dragend", () => void (draggedSaved = null), true);
  side.addEventListener("dragover", (e) => {
    const t = e.dataTransfer?.types.includes(SAVED_DRAG) ? savedRowAt(e.target as HTMLElement) : null;
    if (!t) return;
    lightDrop(t);
    e.preventDefault();
    e.dataTransfer!.dropEffect = "move";
  });
  // commands: settings.set (the saved searches' new order: savedSearches.set runs it)
  side.addEventListener("drop", (e) => {
    const t = e.dataTransfer?.types.includes(SAVED_DRAG) ? savedRowAt(e.target as HTMLElement) : null;
    const from = draggedSaved;
    draggedSaved = null;
    if (!t || !from) return;
    e.preventDefault();
    lightDrop(null);
    const list = parseSaved(savedSearches.get()) ?? [];
    const it = list.find((x) => sameSearch(x, from.q, from.m));
    const rest = list.filter((x) => x !== it);
    const onto = rest.findIndex((x) => sameSearch(x, t.dataset["savedSearch"]!, (t.dataset["savedWay"] ?? "all") as SearchWay));
    if (!it || onto < 0) return;
    const box = t.getBoundingClientRect();
    rest.splice(onto + (e.clientY > box.top + box.height / 2 ? 1 : 0), 0, it);
    savedSearches.set(JSON.stringify(rest));
  });

  // commands: (the sidebar: what it lists is a filter of the view; its rows' menus are commands)
  side.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset["savedAction"]) return void savedAction(b.dataset["savedAction"], b.dataset["id"] ?? "");
    if (b.dataset["savedSearch"] !== undefined) return useSearch(b.dataset["savedWay"] ?? "all", b.dataset["savedSearch"]);
    if (b.hasAttribute("data-side-toggle")) {
      sideOpen = !sideOpen;
      renderSide();
      return;
    }
    if (b.dataset["showAll"]) {
      const id = b.dataset["showAll"];
      su().expanded = su().expanded.includes(id) ? su().expanded.filter((x) => x !== id) : [...su().expanded, id];
      saveUi();
      renderSide();
      return;
    }
    if (b.dataset["secToggle"]) {
      const id = b.dataset["secToggle"];
      su().closed = su().closed.includes(id) ? su().closed.filter((x) => x !== id) : [...su().closed, id];
      saveUi();
      renderSide();
      return;
    }
    if (b.dataset["tagTwist"] !== undefined) {
      const id = b.dataset["tagTwist"];
      setOpen(id, !isOpen(id));
      saveUi();
      renderSide();
      return;
    }
    if (b.hasAttribute("data-folders-fold") || b.dataset["tagsFold"]) {
      // (each tree folds on its own: what another has folded stays)
      const tree = b.dataset["tagsFold"];
      const parents = tree ? (sideTagParents.get(tree) ?? []) : (listing?.folders ?? []).filter((f) => listing!.folders.some((k) => k.parentId === f.id)).map((f) => f.id);
      const open = parents.some((id) => isOpen(id)); // (any open: all fold; none: all open)
      for (const id of parents) setOpen(id, !open);
      saveUi();
      renderSide();
      return;
    }
    if (b.dataset["sideSort"]) {
      const id = b.dataset["sideSort"] as keyof typeof SIDE_SORTS;
      const ways: readonly SideSort[] = SIDE_SORTS[id];
      su().sideSort[id] = ways[(ways.indexOf(su().sideSort[id]) + 1) % ways.length]!;
      saveUi();
      renderSide();
      return;
    }
    if (b.hasAttribute("data-tags-view")) {
      su().tagsInline = !su().tagsInline;
      saveUi();
      renderSide();
      return;
    }
    if (b.hasAttribute("data-side-more")) {
      const row = sideRows.get(`${b.dataset["kind"]}:${b.dataset["id"]}`);
      if (row) openMoreMenu(b, row.items, row.label);
      return;
    }
    if (b.dataset["tagAction"]) {
      const key = b.dataset["key"] ?? b.dataset["id"]!;
      const label = sideTagLabels.get(`tag:${key}`) ?? key;
      if (b.dataset["tagAction"] === "rename") {
        sideWork = renameTagDialog(label);
      } else {
        sideWork = confirmDialog({
          title: `Delete the tag “${label}”?`,
          lines: ["It is taken off every item that has it. The items stay in the library."],
          confirmLabel: "Delete tag",
        }).then(async (ok) => {
          if (ok && (await session.organize((c) => c.deleteTag(label))) && scope === `tag:${key}`) scope = "all";
        });
      }
      return;
    }
    if (b.dataset["ctagAction"]) {
      const key = b.dataset["key"] ?? b.dataset["id"]!;
      const label = sideTagLabels.get(`ctag:${key}`) ?? key;
      if (b.dataset["ctagAction"] === "rename") {
        sideWork = askTagName(label, "canvases").then(async (name) => {
          if (name === null) return;
          // (with the tags nested under it, as a library tag)
          let changed = 0;
          for (const c of [...canvasTags.values()].filter((t) => tagIsOrUnder(t.label, key))) changed += await session.changeCanvasTag(c.label, renamedTag(c.label, key, name)!);
          if (changed && scope === `ctag:${key}`) scope = `ctag:${name.replace(/\s+/g, " ").trim().replace(/^#+/, "").toLowerCase()}`;
          renderSide();
        });
      } else {
        const c = canvasTags.get(key);
        sideWork = confirmDialog({
          title: `Delete the canvas tag “${label}”?`,
          lines: [`It is taken off ${plural(c?.objects ?? 0, "item")} on ${plural(c?.canvases.size ?? 0, "canvas", "canvases")}. The items stay. On the open canvas Undo brings it back; on the others it cannot be undone.`],
          confirmLabel: "Delete tag",
        }).then(async (ok) => {
          if (ok) await session.changeCanvasTag(label, null);
        });
      }
      return;
    }
    if (b.dataset["scope"] === "trash") {
      // (a filter in the search box: the way out is to clear it, as for any search, this again, or anything else of the sidebar)
      setWay("all");
      search.value = TRASH_WORD.test(search.value) ? "" : "is:trash";
      scope = "all";
      root.querySelector<HTMLElement>(".assets-scroll")!.scrollTop = 0;
      return searchChanged();
    }
    if (b.dataset["scope"]) leaveTrash();
    if (b.dataset["scope"]) {
      // Choosing the one already chosen lets go of it (back to all assets).
      let next = b.dataset["scope"];
      // Several folders at once: Ctrl (or ⌘) adds a folder to those shown or takes it out, Shift shows every folder from the last one
      // clicked to this one, as the sidebar lists them.
      if (next.startsWith("folder:") && (e.ctrlKey || e.metaKey || (e.shiftKey && lastFolder))) {
        const id = next.slice(7);
        if (e.shiftKey && lastFolder) {
          const order = [...new Set([...side.querySelectorAll<HTMLElement>('[data-scope^="folder:"]')].map((x) => x.dataset["scope"]!.slice(7)))];
          const [a, z] = [order.indexOf(lastFolder), order.indexOf(id)].sort((x, y) => x - y);
          const run = a! < 0 ? [id] : order.slice(a, z! + 1);
          scope = folderScope(e.ctrlKey || e.metaKey ? [...scopeFolders(scope), ...run] : run);
        } else {
          scope = toggleFolder(scope, id);
          lastFolder = id;
        }
        render();
        return;
      }
      if (next.startsWith("folder:")) lastFolder = next.slice(7);
      // A folder with subfolders opens on a click and is the one chosen; a click on the one already chosen closes it (folders as in a file
      // manager): coming back to an open folder from another keeps it open.
      if (next.startsWith("folder:") && b.hasAttribute("aria-expanded")) {
        const id = next.slice(7);
        setOpen(id, scope !== next || b.getAttribute("aria-expanded") !== "true");
        saveUi();
        scope = next;
        render();
        return;
      }
      // Ctrl (or ⌘) on a file type or a tag adds it to the filter, or takes it out: several types, several tags, or both.
      if ((e.ctrlKey || e.metaKey) && /^(ext|tag):/.test(next)) next = togglePicked(scope, next);
      else if (next === scope && next !== "all") {
        scope = "all";
        render();
        return;
      }
      scope = next;
      if (narrow.matches) sideOpen = false; // a choice on a small screen folds the list away
      render();
      return;
    }
    const action = b.dataset["folderAction"];
    if (action && FOLDER_COMMANDS[action]) pressCommand(FOLDER_COMMANDS[action]![0], { id: b.dataset["id"] ?? "" });
  });
  /** A folder's actions (ADR 0205): its menu's rows, the palette and an outside caller run them by id. "" is the top, for a new folder. */
  /** A folder made or renamed with the name typed; two side by side that a disk would take for one: the person chooses (outside hidden mode). */
  const nameFolder = async (name: string, kind: "new" | "rename", at: string | null): Promise<void> => {
    warnName(name);
    const folders = listing?.folders ?? [];
    const parent = kind === "new" ? at : (allFolders.find((f) => f.id === at)?.parentId ?? null);
    const except = kind === "rename" ? (at ?? undefined) : undefined;
    // (hidden: made or named in hidden mode, or in a hidden folder, which the Notes view lists outside it while the hidden items are open;
    // a hidden one's name is never compared with the others', so no hidden folder is told of)
    const near = kind === "new" ? at : except;
    const hid = hiddenMode || (!!near && inHiddenFolder(allFolders, near));
    const clash = !hid && name.trim() ? folderClash(visibleFolders(allFolders), parent, name, except) : undefined;
    const way = clash ? await askFolderClash(clash.name, name, kind === "new" ? "Continue" : "Rename") : null;
    if (clash && way !== "separate" && !(way === "merge" && kind === "rename")) return renderSide();
    if (clash && way === "merge") {
      await session.organize((c) => mergeFolderInto(c, at!, clash.id), "Merged folders");
      if (scope === `folder:${at}`) scope = `folder:${clash.id}`;
      return renderSide();
    }
    const named = clash ? freeFolderName(folders, parent, name, except) : name;
    if (kind === "rename") {
      await session.organize((c) => c.renameFolder(at!, named));
      return renderSide();
    }
    const id = newObjectId();
    const ok = await session.organize(async (c) => {
      await c.createFolder(named, parent, id);
      if (hiddenMode) await c.hideFolder(id); // (a folder made in hidden mode is hidden; one made in a hidden folder is, by being in it)
    });
    if (!ok || clash) renderSide();
  };
  // (its work's promise, a dialog's answer too: what it writes is the command's, which runs until it is done)
  const folderAct = (action: string, id: string, name?: string): Promise<unknown> | void => {
    // (a folder of either kind: the Notes view lists the other kind's too while the hidden items are open)
    const f = allFolders.find((x) => x.id === id);
    switch (action) {
      case "conceal":
        // (only the list of concealed folders changes: the folder and its items are left as they are)
        settings.set("library.concealed", JSON.stringify(concealedIds.includes(id) ? concealedIds.filter((x) => x !== id) : [...concealedIds, id]));
        break;
      case "pin":
        settings.set("library.pinned", JSON.stringify(ui.pinned.includes(id) ? ui.pinned.filter((x) => x !== id) : [...ui.pinned, id]));
        break;
      case "new":
        if (name !== undefined) return nameFolder(name, "new", id || null);
        naming = { kind: "new", parent: id || null };
        if (id) setOpen(id, true); // (where the new one will show)
        renderSide();
        break;
      case "rename":
        if (name !== undefined) return nameFolder(name, "rename", id);
        naming = { kind: "rename", id };
        renderSide();
        break;
      case "move":
        return moveFolderDialog(id);
      case "hide":
        if (!f) break;
        return confirmDialog({
          title: `Hide folder “${f.name}”?`,
          lines: [
            "The folder, its subfolders and every item in them are hidden: they leave every list and are listed only in hidden mode.",
            "An item put in it later is hidden too. Unhide folder (in hidden mode) shows them all again.",
          ],
          confirmLabel: "Hide folder",
          danger: false,
        }).then(async (ok) => {
          if (!ok || !(await readyForHidden(session, true))) return;
          // (a file of the folder open in the viewer or on a canvas is left first: it is about to be hidden)
          const inside = folderSubtree(allFolders, id);
          if (!(await leaveOpen((h) => { const e = entryOf(h); return !!e && meta(e).folderIds.some((x) => inside.has(x)); }))) return;
          if ((await session.organize((c) => c.hideFolder(id), "Hidden")) && scope.startsWith("folder:")) scope = "all";
        });
        break;
      case "export":
        if (f) return folderHashes(f.id).then((hashes) => runExportFolder(session, f, hashes, hiddenMode));
        break;
      case "tidy":
        // (its items' names, those of its subfolders too, tidied as the person ticks them in the preview: nothing changes before Rename)
        if (f) return folderHashes(f.id).then((hashes) => renameAssetsDialog(hashes, "tidy"));
        break;
      case "show":
        if (!f) break;
        return confirmDialog({
          title: `Unhide folder “${f.name}”?`,
          lines: ["The folder, its subfolders and every item in them are shown again, also the items in it you hid one by one. The folders above it are shown too."],
          confirmLabel: "Unhide folder",
          danger: false,
        }).then(async (ok) => {
          if (!ok || !(await readyForHidden(session, false))) return;
          // (shown beside a shown folder a disk would take for it: the person chooses. Only here, in hidden mode, so no hidden folder is told of elsewhere.)
          const folders = allFolders;
          const parent = f.parentId ?? null;
          const same = folderClash(folders, parent, f.name, id);
          const way = same ? await askFolderClash(same.name, f.name, "Unhide") : null;
          if (same && !way) return;
          const done = await session.organize(async (c) => {
            if (way === "separate") await c.renameFolder(id, freeFolderName(folders, parent, f.name, id));
            await c.showFolder(id);
            if (way === "merge") await mergeFolderInto(c, id, same!.id);
          }, "Not hidden");
          if (done && scope.startsWith("folder:")) scope = "all";
        });
        break;
      case "delete":
        if (!f) break;
        return confirmDialog({
          title: `Delete folder “${f.name}”?`,
          lines: ["Its subfolders are deleted too. The items in them stay in the library; they are only taken out of these folders."],
          confirmLabel: "Delete folder",
        }).then(async (ok) => {
          if (ok && (await session.organize((c) => c.deleteFolder(id))) && scope === `folder:${id}`) scope = "all";
        });
        break;
    }
  };
  const FOLDER_COMMANDS: Readonly<Record<string, readonly [id: string, title: string, hint: string, risk: Risk]>> = {
    conceal: ["folder.conceal", "Conceal the folder", "Out of the lists of this view, or back", "edit"],
    pin: ["folder.pin", "Pin the folder", "At the top of the folders, or not", "edit"],
    new: ["folder.new", "New folder", "Inside this one (\"\": at the top)", "edit"],
    rename: ["folder.rename", "Rename the folder", "Type its new name", "edit"],
    move: ["folder.move", "Move the folder", "Into another folder, or to the top", "edit"],
    hide: ["folder.hide", "Hide the folder", "It and all in it, into the hidden items", "confirm"],
    show: ["folder.unhide", "Unhide the folder", "It and everything in it, shown again", "confirm"],
    export: ["folder.export", EXPORT_WORDS.folderFiles.title, EXPORT_WORDS.folderFiles.hint, "confirm"],
    tidy: ["folder.tidy", "Tidy the names", "Its items' names, with a preview first", "edit"],
    delete: ["folder.delete", "Delete the folder", "Its items stay in the library", "confirm"],
  };
  provideLibraryCommands(root, "library-folders", () => Object.entries(FOLDER_COMMANDS).map(([action, [id, title, hint, risk]]): Command => ({
    id, group: "Library", kind: "library", title, hint, risk, ...(action === "hide" || action === "show" || action === "delete" ? { asks: true } : {}),
    options: [{ name: "id", type: "id", doc: "the folder", required: action !== "new" }, ...(action === "new" || action === "rename" ? [{ name: "name", type: "text" as const, doc: "its name (none: type it in the list)" }] : [])],
    why: () => (!listing ? "The Library is not open yet." : session.readOnly && action !== "conceal" && action !== "pin" && action !== "export" ? REASON.readOnly : null),
    exec: (o) => {
      const fid = String(o["id"] ?? "");
      if (fid && !(listing?.folders.some((x) => x.id === fid) || (sideLent && (hiddenMode || assets.revealing) && allFolders.some((x) => x.id === fid)))) return { ok: false, error: `There is no folder "${fid}".` };
      const work = folderAct(action, fid, o["name"] === undefined ? undefined : String(o["name"]));
      return work ? work.then(() => ({ ok: true })) : { ok: true };
    },
  })));
  // view-state: (the sidebar's filter)
  narrow.addEventListener("change", () => {
    sideOpen = !narrow.matches;
    renderSide();
  });
  const findTyped = (e: Event): void => {
    const box = e.target as HTMLInputElement;
    const id = box.dataset["sideFind"] as SideFind | undefined;
    if (!id || (e as InputEvent).isComposing) return; // (a word still being composed is drawn when it is done)
    sideFind[id] = box.value;
    renderSide();
  };
  side.addEventListener("input", findTyped); // view-state: (typing a filter)
  side.addEventListener("compositionend", findTyped);
  // view-state: (Escape empties the sidebar's filter)
  side.addEventListener("keydown", (e) => {
    const input = e.target as HTMLInputElement;
    if (input.dataset["sideFind"] && input.value && e.key === "Escape") {
      // (Escape empties the box first; the selection stays)
      input.value = "";
      sideFind[input.dataset["sideFind"] as SideFind] = "";
      renderSide();
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!input.classList.contains("side-name") || !naming) return;
    if (e.key === "Escape") {
      naming = null;
      renderSide();
      e.preventDefault();
      e.stopPropagation();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const n = naming;
      naming = null;
      // (the name typed: the folder is made or renamed by its command, which asks about a clash)
      void (n.kind === "new" ? pressCommand("folder.new", { id: n.parent ?? "", name: input.value }) : pressCommand("folder.rename", { id: n.id, name: input.value }));
    }
  });

  /** A name that works here but can bite elsewhere: said, not refused. */
  const warnName = (name: string): void => {
    const said = nameWarnings(name);
    if (!said.length) return;
    session.editor.message = `“${name}”: ${said.join("; ")}.`;
    session.editor.changed();
  };
  /** Rename one or many assets with the shared rename dialog (ADR 0085); names keep the order given. */
  /**
   * Files imported again that the library already holds under another name (the same bytes): offered their new names, listed first (a
   * name cut short earlier comes back from the original). Only items of the mode shown: hidden ones in hidden mode, none of them outside it.
   */
  const offerNewNames = async (incoming: ReadonlyArray<{ hash: string; name: string }>): Promise<void> => {
    if (session.readOnly || !session.catalog || !incoming.length) return;
    const changes: Array<{ hash: string; name: string; was: string }> = [];
    const done = new Set<string>();
    for (const c of incoming) {
      const e = done.has(c.hash) ? undefined : await session.catalog.entry(c.hash).catch(() => undefined);
      const name = cleanFileName(c.name);
      if (!e || e.state !== "active" || meta(e).hidden !== hiddenMode || !name || e.name === name) continue;
      done.add(c.hash);
      changes.push({ hash: c.hash, name, was: e.name });
    }
    if (!changes.length) return;
    const shown = changes.slice(0, NEW_NAMES_SHOWN);
    const ok = await confirmDialog({
      title: changes.length === 1 ? "Use the new name?" : `Use the ${changes.length} new names?`,
      lines: [`${changes.length === 1 ? "This file is" : `${changes.length} of the files are`} already in the library under another name. Rename ${changes.length === 1 ? "it" : "them"} to the name${changes.length === 1 ? "" : "s"} you imported? Nothing is stored twice; Undo puts the old names back.`],
      list: { title: changes.length > shown.length ? `The first ${shown.length}` : changes.length === 1 ? "The file" : "The files", items: shown.map((c) => ({ name: c.name, text: `was ${c.was}` })) },
      confirmLabel: changes.length === 1 ? "Rename" : "Rename all",
      danger: false,
    });
    if (!ok) return;
    const n = await session.renameAssets(changes);
    session.editor.message = `Renamed ${plural(n, "item")} to the imported names.`;
    session.editor.changed();
    await refresh(true);
  };
  const renameAssetsDialog = async (hashes: readonly string[], mode?: RenameMode): Promise<void> => {
    if (session.readOnly) return;
    const items = hashes.flatMap((h) => {
      const en = entryOf(h);
      return en ? [{ id: h, name: en.name, date: en.importedAt }] : [];
    });
    if (!items.length) return;
    const result = await openBatchRename(items, { noun: items.length === 1 ? "item" : "items", ...(mode ? { mode } : {}) });
    if (!result) return;
    const n = await withFileProgress(`Renaming ${plural(result.length, "item")}`, () => session.renameAssets(result.map((r) => ({ hash: r.id, name: r.name }))), (k) => (k ? (k === 1 ? `Renamed to “${result[0]!.name}”.` : `Renamed ${k} items.`) : undefined));
    if (n) for (const r of result.slice(0, 1)) warnName(r.name);
    await refresh(true);
    // Keep the keyboard where it was: on the first renamed card (F2 works again).
    mounted.get(items[0]!.id)?.el.querySelector<HTMLElement>(".asset-card")?.focus({ preventScroll: true });
  };
  /**
   * The name check: items and folders whose names hold characters other systems refuse (`\\ : * ? " < > |`, which a Linux disk takes),
   * in one dialog with a tick on each and a choice of what stands in for them. Nothing is renamed until Rename, and then through the
   * same renames as any other (undo, note links, files on disk). `auto`: opened by the app when the Library is listed, about names not
   * offered before; by hand, every one. A name left as it is (Not now, or unticked) is not asked about again by the app.
   */
  let checking = false;
  const checkNames = async (auto: boolean): Promise<Result> => {
    if (checking || session.readOnly || !session.catalog) return { ok: false, error: session.readOnly ? REASON.readOnly : "The name check is open already." };
    const l = listing && !pagesNow() ? listing : await session.catalog.list().catch(() => null);
    if (!l) return { ok: false, error: REASON.noWorkspace };
    const skipped = new Set(namesLeft(settings));
    const key = (id: string, name: string): string => `${id}\n${name}`;
    const folders = visibleFolders(l.folders);
    const files = l.entries.filter((e) => !meta(e).hidden);
    const items: RenameItem[] = [
      ...folders.filter((f) => refusedElsewhere(f.name)).map((f) => ({ id: `folder:${f.id}`, name: f.name, place: `in:${f.parentId ?? ""}`, whole: true })),
      ...files.filter((e) => refusedElsewhere(e.name)).map((e) => ({ id: e.hash, name: e.name, date: e.importedAt, place: `at:${e.folderIds?.[0] ?? ""}` })),
    ].filter((it) => !auto || !skipped.has(key(it.id, it.name)));
    if (!items.length) {
      if (!auto) session.tell("No name holds a character other systems refuse.");
      return { ok: true };
    }
    const listed = new Set(items.map((it) => it.id));
    const taken = new Map<string, string[]>();
    const add = (place: string, name: string): void => void (taken.get(place) ?? taken.set(place, []).get(place)!).push(name);
    for (const f of folders) if (!listed.has(`folder:${f.id}`)) add(`in:${f.parentId ?? ""}`, f.name);
    for (const e of files) if (!listed.has(e.hash)) add(`at:${e.folderIds?.[0] ?? ""}`, e.name);
    checking = true;
    try {
      const result = await openBatchRename(items, {
        mode: "safe",
        noun: "names",
        taken,
        title: items.length === 1 ? "Fix this name?" : `Fix ${items.length} names?`,
        intro: `${items.length === 1 ? "This name holds" : "These names hold"} \\ : * ? " < > |, which other systems refuse. Nothing changes until you press Rename.`,
        cancel: "Not now",
        swap: settings.get("library.nameSwap"),
        onSwap: (v) => void settings.set("library.nameSwap", v),
      });
      // (every name offered is not asked about again by the app: the unticked ones kept, and a rename that did not take never asks in a loop)
      // shortcut: the newest kept within the setting's limits (2000 names, 200,000 characters), enough for any one library's odd names
      const left = [...new Set([...namesLeft(settings), ...items.map((it) => key(it.id, it.name))])].slice(-2000);
      while (left.length && JSON.stringify(left).length > 200_000) left.shift();
      settings.set("library.namesLeft", JSON.stringify(left));
      if (!result) {
        if (auto) {
          session.editor.message = "Nothing renamed. Check file names, in the commands, lists them again.";
          session.editor.changed();
        }
        return { ok: true };
      }
      const toFolders = result.filter((r) => r.id.startsWith("folder:"));
      const toItems = result.filter((r) => !r.id.startsWith("folder:"));
      if (toFolders.length) await session.organize(async (c) => { for (const r of toFolders) await c.renameFolder(r.id.slice("folder:".length), r.name); }, toFolders.length === 1 ? "Renamed a folder" : "Renamed folders");
      if (toItems.length) await withFileProgress(`Renaming ${plural(toItems.length, "item")}`, () => session.renameAssets(toItems.map((r) => ({ hash: r.id, name: r.name }))), (k) => (k ? `Renamed ${plural(k, "item")}.` : undefined));
      await refresh(true);
      return { ok: true };
    } finally {
      checking = false;
    }
  };
  root.addEventListener("keydown", (e) => {
    // (Escape in the viewer is the viewer's: it closes, and what is selected stays selected)
    if (e.key === "Escape" && (selected || picked.size) && viewer.hidden) {
      void select(null);
      e.stopPropagation();
    } else if (e.key === "F2" && !(e.target as HTMLElement).closest(TYPING) && (picked.size || selected)) {
      pressCommand(picked.size ? "library.renameAll" : "library.rename", {}, "key");
      e.preventDefault();
    } else if ((e.key === "o" || e.key === "O") && !(e.target as HTMLElement).closest(TYPING) && !e.ctrlKey && !e.metaKey && !e.altKey && !session.readOnly && viewer.hidden && (picked.size || selected)) {
      pressCommand("library.organize", {}, "key");
      e.preventDefault();
    } else if ((e.key === "i" || e.key === "I") && !(e.target as HTMLElement).closest(TYPING) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      vw.toggleDetails();
      e.preventDefault();
    }
  });
  root.querySelector<HTMLElement>('.assets-bar [data-action="details"]')!.addEventListener("click", () => vw.toggleDetails()); // view-state: (shows or hides the details panel)
  // Keys that work anywhere in the library while it is open, whatever has the focus (a click can leave it on the page, not in the library):
  // Esc clears the selection, Ctrl+A picks everything shown, Enter opens the one selected item in the viewer, the arrow keys, Home and End
  // move through the items in either layout.
  window.addEventListener("keydown", (e) => {
    if (!visible || !mine() || !viewer.hidden) return;
    const target = e.target as HTMLElement | null;
    if (document.querySelector("dialog[open]")) return;
    // From the search box, Down steps into the items (the box keeps its other keys).
    if (target?.closest?.('[data-testid="assets-search"]') && e.key === "ArrowDown" && !e.altKey) {
      (target as HTMLElement).blur();
      if (moveBy(e)) e.preventDefault();
      return;
    }
    if (target?.closest?.("dialog, " + TYPING)) return;
    if (e.altKey) return;
    // view-state: (Ctrl+= and Ctrl+-: the size of the cards)
    if ((e.ctrlKey || e.metaKey) && (e.key === "=" || e.key === "+" || e.key === "-" || e.key === "_")) {
      stepThumb(e.key === "-" || e.key === "_" ? -1 : 1);
      e.preventDefault();
      return;
    }
    if (TRASH_WORD.test(search.value)) {
      if (e.key === "Escape") trashView.clear();
      else if ((e.ctrlKey || e.metaKey) && (e.key === "a" || e.key === "A")) (trashView.selectAll(), e.preventDefault());
      return;
    }
    if (e.key === "Escape") {
      if (!colPop.hidden) return void closeColumns();
      cursor = null;
      if (!(selected || picked.size)) return;
      void select(null);
      selecting = severalOn = false;
    } else if ((e.ctrlKey || e.metaKey) && (e.key === "a" || e.key === "A")) {
      selectAll();
      e.preventDefault();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === "z" || e.key === "Z" || e.key === "y" || e.key === "Y")) {
      // the library's own undo: tags, favourites, folders and names (Ctrl+Shift+Z or Ctrl+Y: redo)
      e.preventDefault();
      pressCommand(e.key === "y" || e.key === "Y" || e.shiftKey ? "library.redo" : "library.undo", {}, "key");
    } else if (e.key === "Enter" && selected && picked.size <= 1 && !target?.closest?.(".assets-bar, .assets-side, .asset-inspector")) {
      // One item selected: Enter opens it in the viewer (as a double-click does).
      e.preventDefault();
      void vw.showSlide(selected);
    } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
      if (target?.closest?.("select, .assets-bar, .assets-side")) return; // arrows belong to a menu, the bar and the sidebar
      if (moveBy(e)) e.preventDefault();
    }
  });
  // ---- the context menu (right click, menu key, long touch): on an item the actions of the details panel, on empty ground the library's own.
  // The item rows are read from the panel's buttons (their words, icon and state) and press them, so the menu and the panel can never disagree.
  const PANEL_GROUPS: ReadonlyArray<ReadonlyArray<readonly [action: string, hint: string, icon: string, label?: string]>> = [
    [["slide", "See it large", ICONS.maximize, "Open in the viewer"], ["place", "On the canvas in view", ICONS.imagePlus], ["place-all", "On the canvas in view", ICONS.imagePlus], ["slideshow-all", "One after another", ICONS.play], ["favorite", "Find it under Favourites", ICONS.star], ["favorite-all", "Find them under Favourites", ICONS.star], ["organize", "Move to a folder, add tags", ICONS.folderTree], ["hide", "Only with the password", ICONS.eyeClosed], ["hide-all", "Only with the password", ICONS.eyeClosed]],
    [["rename", "Give it a new name", ICONS.textCursorInput, "Rename…"], ["rename-all", "Give them new names", ICONS.textCursorInput], ["download", "Save a copy", ICONS.download, "Download"], ["photocraft", "The photo editor; saves a new item", ICONS.photoCraft], ["open-tab", "In a new browser tab", ICONS.externalLink], ["open-app", "In your usual program", ICONS.externalLink], ["show-file", "In your file manager", ICONS.folderOpen], ["export", EXPORT_WORDS.canvast("item").hint, ICONS.fileOutput], ["export-all", EXPORT_WORDS.canvast("items").hint, ICONS.fileOutput], ["export-files-all", EXPORT_WORDS.zip("items").hint, ICONS.fileArchive]],
    [["delete", "From the library", ICONS.trash2], ["delete-all", "From the library", ICONS.trash2], ["delete-everywhere", "Library and every canvas", ICONS.trash2]],
  ];
  /** The item rows a Pins window's viewer keeps (ADR 0208): favourite, copy, and open it in another program. */
  const PINNED_ROWS = new Set(["favorite", "copy", "copy-name", "copy-file", "photocraft", "open-app", "open-tab", "show-file"]);
  /** A Pins window's Library is for looking: of an item's rows it keeps those (what changes the library or places is left to the Library). */
  const pinnedRows = (items: MenuItem[]): MenuItem[] => (opts.embedded ? items.filter((i) => PINNED_ROWS.has(i.id ?? "")) : items);
  /** Open in painting, first, for one painting (.kra, .ora) or picture the painting view reads, when the painting view is on. */
  const withPainting = (g: MenuItem[][], hash: string | undefined): MenuItem[][] => {
    const name = hash && picked.size <= 1 ? entryOf(hash)?.name : undefined;
    if (!name || !/\.(kra|ora|psd|psb|clip|png|jpe?g|webp|gif|bmp|avif)$/i.test(name) || !packageOn("painting")) return g;
    const open: MenuItem = { id: "open-painting", label: "Open in painting", hint: "Edit it with layers and brushes", icon: ICONS.painting, command: "painting.open", run: () => void pressCommand("painting.open", { hash, show: true }) };
    return [[open, ...g[0]!], ...g.slice(1)];
  };
  const panelGroups = (): MenuItem[][] =>
    PANEL_GROUPS.map((g) =>
      g.flatMap(([action, hint, icon, label]): MenuItem[] => {
        const b = pq<HTMLButtonElement>(`[data-action="${action}"]`);
        if (!b || b.hidden) return [];
        const text = label ?? (b.getAttribute("aria-label") || b.textContent?.trim() || action);
        return [{ id: action, label: text, hint, icon: b.querySelector("svg")?.outerHTML ?? icon, danger: b.classList.contains("is-danger"), disabled: b.disabled, command: PANEL_COMMANDS[action]?.[0] ?? "library.details", run: () => b.click() }]; // (the details' button, which runs its command)
      }),
    );
  // Copy and paste with the system clipboard. Copy puts the picture (as PNG, the one picture type every program takes) alone, because a program that is offered a
  // picture and text takes the text; Copy file name puts the name as text. An item that is not a picture goes as its name. Paste brings in a picture from the
  // clipboard, named by the text beside it when that is a file name, else "image".
  const MIME_EXT: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif", "image/svg+xml": ".svg", "image/bmp": ".bmp", "image/avif": ".avif" };
  /** Copy the first picture alone, or the names as text (what is not a picture goes as its name). */
  const copyDeps: CopyDeps = {
    file: async (h) => {
      const rec = await assets.record(h).catch(() => undefined);
      return rec && externalFolder.fileOf(rec);
    },
    thumb: async (h) => (await session.catalog?.thumb(h).catch(() => undefined))?.blob,
    fileOf: (h) => session.storage?.originals.fileOf(h) ?? Promise.resolve(null),
    say: (m) => {
      session.editor.message = m;
      session.editor.changed();
    },
  };
  const entriesOf = async (hashes: readonly string[]): Promise<CatalogEntry[]> => {
    await ensure(hashes);
    return hashes.flatMap((h) => (entryOf(h)?.present ? [entryOf(h)!] : []));
  };
  const copyItems = async (hashes: readonly string[], what: "picture" | "name" = "picture"): Promise<void> => {
    forgetCopiedPicture(); // (what is on the clipboard now is not a canvas's copy)
    await sayingProgress(copyDeps.say, async () => void (await copyItemsToClipboard(copyDeps, await entriesOf(hashes), what)));
  };
  const pasteFromClipboard = async (): Promise<void> => {
    const say = (m: string): void => { session.editor.message = m; session.editor.changed(); };
    try {
      const files: File[] = [];
      for (const it of await readClipboardPictures(true)) {
        const type = it.type;
        const text = it.text.split(/\r?\n/)[0]!.trim();
        const named = text.length > 0 && text.length <= 120 ? cleanFileName(text) : "";
        const name = named ? (splitName(named).ext ? named : named + (MIME_EXT[type] ?? "")) : `image${MIME_EXT[type] ?? ""}`;
        files.push(new File([it.blob], name, { type }));
      }
      if (!files.length) return say("No picture on the clipboard.");
      await view.importFiles(namePasted(files, [], settings.get("library.pasteName"), nameWords(session)), true);
    } catch {
      say("The browser did not let canvast read the clipboard: press Ctrl+V to paste.");
    }
  };
  /** What Ctrl+C copies here: the items picked, or the one shown in the viewer. Nothing when words are selected or typed in (a note's, a box's). */
  const copyTargets = (target: EventTarget | null): string[] => {
    if (!visible || !(picked.size || selected) || document.querySelector("dialog[open]")) return [];
    if ((target as HTMLElement | null)?.closest?.(`${TYPING}, [contenteditable="true"]`)) return [];
    if (!getSelection()?.isCollapsed) return [];
    return viewer.hidden && picked.size ? filtered().filter((h) => picked.has(h)) : selected ? [selected] : [];
  };
  // (the key itself as well: a page with nothing selected does not always get a copy event)
  let copyKeyAt = -Infinity;
  const copyShortcut = (e: Event): void => {
    const hashes = copyTargets(e.target);
    if (!hashes.length) return;
    e.preventDefault();
    // (one press is both a key and, usually, a copy event: it copies once)
    if (e.type === "copy" && performance.now() - copyKeyAt < 500) return;
    if (e.type === "keydown") copyKeyAt = performance.now();
    pressCommand("library.copy", { hashes }, "key");
  };
  // commands: library.copy (copyShortcut presses it)
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === "c" || e.key === "C") && mine()) copyShortcut(e);
  });
  // commands: library.copy (copyShortcut presses it)
  document.addEventListener("copy", (e) => void (mine() && copyShortcut(e)));
  const clipboardGroup = (hashes: readonly string[]): MenuItem[] => [
    ...(hashes.length
      ? [
          { id: "copy", label: "Copy", hint: "To paste elsewhere", icon: ICONS.clipboardCopy, command: "library.copy", run: () => void pressCommand("library.copy", { hashes: [...hashes] }) },
          { id: "copy-name", label: hashes.length > 1 ? "Copy names" : "Copy file name", hint: "As text", icon: ICONS.fileText, command: "library.copyNames", run: () => void pressCommand("library.copyNames", { hashes: [...hashes] }) },
          ...(desktopBridge() ? [{ id: "copy-file", label: hashes.length > 1 ? "Copy files" : "Copy file", hint: "The real file, to paste in a file manager", icon: ICONS.files, command: "library.copyFiles", run: () => void pressCommand("library.copyFiles", { hashes: [...hashes] }) }] : []),
        ]
      : []),
    { id: "paste", label: "Paste", hint: "From the clipboard", icon: ICONS.paste, command: "library.paste", run: () => void pressCommand("library.paste") },
  ];
  const emptyItems = (): MenuItem[] => {
    const row = (id: string, command: string, label: string, hint: string, icon: string, options: Options = {}): MenuItem => ({ id, label, hint, icon, command, run: () => void pressCommand(command, options) });
    return groupedMenu([
      [row("select-all", "library.selectAll", "Select everything", "All that is listed", ICONS.selectAll), ...clipboardGroup([])],
      [
        row("import-files", "library.import", "Import files", "From this device", ICONS.arrowDownToLine),
        row("import-folder", "library.importFolder", "Import a folder", "With its subfolders", ICONS.arrowDownToLine),
        row("new-folder", "folder.new", "New folder", "To file items in", ICONS.folderPlus, { id: "" }),
      ],
      [
        row("slideshow", "library.slideshowShown", "Slideshow", "One after another", ICONS.play),
        row("details", "library.details", "Details panel", "Show or hide it", ICONS.info),
      ],
    ]);
  };
  bindContextMenu(root.querySelector<HTMLElement>(".assets-scroll")!, {
    label: "Library actions",
    active: () => visible && viewer.hidden === true,
    build: async ({ target }) => {
      const card = target.closest<HTMLElement>(".asset-card");
      if (!card) return opts.embedded ? [] : emptyItems(); // (a Pins window's grid has no menu of its own ground: importing is the Library's)
      const hash = card.dataset["hash"];
      if (hash && !picked.has(hash)) await select(hash); // (a card outside the pick is picked alone; one inside it keeps the whole pick)
      const g = withPainting(panelGroups(), hash);
      // Select several: from now on a tap (or a click) adds a card or takes it away, the way to pick several on a touch screen.
      const several: MenuItem = { id: "select-several", label: "Select several", hint: "Tap to add or remove", icon: ICONS.squareCheckBig, command: "library.selectSeveral", run: () => void pressCommand("library.selectSeveral") };
      if (opts.embedded) return groupedMenu([pinnedRows(g[0]!), pinnedRows(clipboardGroup(hash ? [hash] : [])), pinnedRows(g[1]!), pinnedRows(g[2]!)]);
      return groupedMenu([[...(severalOn ? [] : [several]), ...g[0]!], clipboardGroup(picked.size ? [...picked] : hash ? [hash] : []), g[1]!, g[2]!]);
    },
  });
  // A row of the sidebar (a folder, a tag): what its ⋯ button offers.
  bindContextMenu(side, {
    label: "Sidebar actions",
    active: () => visible || !!sideLent, // (lent to the Notes view too: the same rows, the same menu)
    build: ({ target }) => {
      const b = target.closest<HTMLElement>(".side-row")?.querySelector<HTMLElement>("[data-side-more]");
      return b ? (sideRows.get(`${b.dataset["kind"]}:${b.dataset["id"]}`)?.items ?? null) : null;
    },
  });
  // The viewer: the same menu for the item it shows (a right click, or a long touch on a phone), from the picture or the filmstrip.
  bindContextMenu(viewer, {
    label: "Item actions",
    active: () => visible && !viewer.hidden && !!vw.slideHash,
    build: async ({ target }) => {
      const hash = target.closest<HTMLElement>(".film-item")?.dataset["hash"] ?? vw.slideHash;
      if (!hash) return [];
      if (!picked.has(hash) || picked.size > 1) await select(hash); // (the menu is about the item on show)
      const g = withPainting(panelGroups(), hash);
      return groupedMenu([pinnedRows(g[0]!), pinnedRows(clipboardGroup([hash])), pinnedRows(g[1]!), pinnedRows(g[2]!)]);
    },
  });
  // ---- the list's columns: drag a header onto another to move it
  let dragCol: ColumnId | null = null;
  // A click on a header sorts by it; another click reverses it, as in a table.
  // view-state: (sorting by a column)
  listHead.addEventListener("click", (e) => {
    const h = (e.target as HTMLElement).closest<HTMLElement>("[data-col]");
    if (!h || (e.target as HTMLElement).closest("[data-resize]") || performance.now() - resizedAt < 300) return; // (a resize is not a sort)
    const key = sortOfCol(h.dataset["col"] as ColumnId).key;
    if (sortSel.value === key) reversed = !reversed;
    else {
      sortSel.value = key;
      reversed = false;
    }
    showSort();
    render();
  });
  listHead.addEventListener("dragstart", (e) => {
    const h = (e.target as HTMLElement).closest<HTMLElement>("[data-col]");
    if ((e.target as HTMLElement).closest?.("[data-resize]")) return void e.preventDefault();
    if (!h) return;
    dragCol = h.dataset["col"] as ColumnId;
    h.classList.add("is-dragging");
    e.dataTransfer?.setData("text/plain", dragCol);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  });
  listHead.addEventListener("dragover", (e) => {
    const h = (e.target as HTMLElement).closest<HTMLElement>("[data-col]");
    if (!dragCol || !h || h.dataset["col"] === dragCol) return;
    e.preventDefault();
    for (const x of listHead.querySelectorAll(".is-drop")) x.classList.remove("is-drop");
    h.classList.add("is-drop");
  });
  // view-state: (a column's drag ends)
  listHead.addEventListener("dragend", () => {
    dragCol = null;
    for (const x of listHead.querySelectorAll(".is-drop, .is-dragging")) x.classList.remove("is-drop", "is-dragging");
  });
  // view-state: (the list's columns in another order: how the Library shows)
  listHead.addEventListener("drop", (e) => {
    const h = (e.target as HTMLElement).closest<HTMLElement>("[data-col]");
    const from = dragCol;
    dragCol = null;
    for (const x of listHead.querySelectorAll(".is-drop, .is-dragging")) x.classList.remove("is-drop", "is-dragging");
    if (!h || !from || h.dataset["col"] === from) return;
    e.preventDefault();
    const to = h.dataset["col"] as ColumnId;
    const order = ui.order.filter((c) => c !== from);
    order.splice(order.indexOf(to) + (ui.order.indexOf(from) < ui.order.indexOf(to) ? 1 : 0), 0, from); // lands where the target was
    ui.order = order;
    saveUi();
    applyUi();
    if (!colPop.hidden) renderColumns();
  });

  // ---- the list's columns: which are shown and in what order (remembered on this device)
  const colPop = root.querySelector<HTMLElement>(".assets-columns")!;
  const colBtn = root.querySelector<HTMLButtonElement>('[data-action="columns"]')!;
  const renderColumns = (): void => {
    const last = ui.order.length - 1;
    colPop.innerHTML = `<h2>List columns</h2><p>Choose what each row shows and use the arrows to move a column. Name always shows.</p>
      <ul>${ui.order
        .map((id, i) => {
          const c = colOf(id);
          return `<li><label><input type="checkbox" data-col-show="${id}"${ui.hidden.includes(id) ? "" : " checked"}${id === "name" ? " disabled" : ""}><span>${c.label}</span></label>
            <span class="cols-move"><button type="button" data-col-move="up" data-col="${id}" aria-label="Move ${c.label} earlier"${i === 0 ? " disabled" : ""}>${ICONS.chevronUp}</button><button type="button" data-col-move="down" data-col="${id}" aria-label="Move ${c.label} later"${i === last ? " disabled" : ""}>${ICONS.chevronDown}</button></span></li>`;
        })
        .join("")}</ul>
      <div class="cols-add"><input data-col-prop data-testid="columns-add-input" list="cols-prop-suggest" placeholder="A property, such as status" aria-label="A property to show as a column"><button type="button" class="assets-btn" data-col-add data-testid="columns-add">Add</button>
        <datalist id="cols-prop-suggest">${fieldKeysNow().filter((k) => !ui.order.includes(`prop:${k}`)).map((k) => `<option value="${esc(k)}"></option>`).join("")}</datalist></div>
      <button type="button" class="assets-btn" data-col-reset>Reset the columns</button>`;
  };
  const closeColumns = (): void => {
    colPop.hidden = true;
    colBtn.setAttribute("aria-expanded", "false");
  };
  const openColumns = (): void => {
    renderColumns();
    const r = colBtn.getBoundingClientRect();
    // (the button is in the status bar: the panel opens above it)
    const below = r.top < window.innerHeight / 2;
    colPop.style.top = below ? `${Math.round(clearRect(colBtn).bottom + MENU_GAP)}px` : "";
    colPop.style.bottom = below ? "" : `${Math.round(window.innerHeight - r.top + MENU_GAP)}px`;
    colPop.style.right = `${Math.max(8, Math.round(window.innerWidth - r.right))}px`;
    colPop.hidden = false;
    colBtn.setAttribute("aria-expanded", "true");
    colPop.querySelector<HTMLElement>("input:not(:disabled), button")?.focus();
  };
  colBtn.addEventListener("click", () => (colPop.hidden ? openColumns() : closeColumns())); // view-state: (the list's columns)
  /** The cards were made for other columns of properties, or another sort is offered. */
  const columnsChanged = (): void => {
    cardsAgain();
    sortProps(fieldKeysNow());
    showSort();
    render();
  };
  const addPropColumn = (): void => {
    const box = colPop.querySelector<HTMLInputElement>("[data-col-prop]")!;
    const key = box.value.trim();
    box.value = "";
    if (!key) return void box.focus();
    const known = fieldKeysNow().find((k) => k.toLowerCase() === key.toLowerCase()) ?? key; // (as the library writes it)
    if (!ui.order.includes(`prop:${known}`)) ui.order = [...ui.order, `prop:${known}`];
    saveUi();
    applyUi();
    columnsChanged();
    renderColumns();
    colPop.querySelector<HTMLElement>("[data-col-prop]")?.focus();
  };
  // view-state: (the list's columns)
  colPop.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.hasAttribute("data-col-add")) return addPropColumn();
    if (b.hasAttribute("data-col-reset")) {
      ui.order = [...DEFAULT_COLUMN_ORDER];
      ui.hidden = [...DEFAULT_HIDDEN];
      columnsChanged();
    } else if (b.dataset["colMove"]) {
      const id = b.dataset["col"] as ColumnId;
      const i = ui.order.indexOf(id);
      const j = b.dataset["colMove"] === "up" ? i - 1 : i + 1;
      if (i < 0 || j < 0 || j >= ui.order.length) return;
      [ui.order[i], ui.order[j]] = [ui.order[j]!, ui.order[i]!];
    } else return;
    saveUi();
    applyUi();
    renderColumns();
    colPop.querySelector<HTMLElement>(`[data-col="${b.dataset["col"]}"][data-col-move="${b.dataset["colMove"]}"]:not(:disabled)`)?.focus();
  });
  // view-state: (the list's columns)
  colPop.addEventListener("change", (e) => {
    const box = e.target as HTMLInputElement;
    const id = box.dataset["colShow"] as ColumnId | undefined;
    if (!id || id === "name") return;
    // (a property's column unticked is gone from the list: it is added again by its name)
    if (isPropColumn(id)) {
      ui.order = ui.order.filter((c) => c !== id);
      delete ui.colW[id];
    } else ui.hidden = box.checked ? ui.hidden.filter((c) => c !== id) : [...ui.hidden, id];
    saveUi();
    applyUi();
    if (isPropColumn(id)) {
      columnsChanged();
      renderColumns();
    }
  });
  // view-state: the Library's look as the page before a reload stored it last: that write can reach the browser's storage after this page read
  // it (Chromium), and the columns or the tags' row came back as they were (B24). Only the keys that page changed are taken, checked as at the start.
  if (!opts.embedded) window.addEventListener("storage", (e) => {
    if (e.key !== UI_KEY || e.storageArea !== localStorage || e.newValue === null) return;
    const parse = (t: string | null): Record<string, unknown> => { try { const v: unknown = JSON.parse(t ?? "{}"); return v && typeof v === "object" ? (v as Record<string, unknown>) : {}; } catch { return {}; } };
    const was = parse(e.oldValue), now = parse(e.newValue);
    const changed = Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(was[k]) !== JSON.stringify(v)));
    if (!Object.keys(changed).length) return;
    takeSaved(changed as Partial<typeof ui>);
    applyUi();
    columnsChanged();
    renderColumns();
    renderSide();
  });
  // view-state: (a press outside closes the columns)
  document.addEventListener("pointerdown", (e) => {
    if (!colPop.hidden && !colPop.contains(e.target as Node) && !colBtn.contains(e.target as Node)) closeColumns();
  });
  // view-state: (the list's columns: Enter adds a property's column, Escape closes)
  colPop.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.target as HTMLElement).hasAttribute("data-col-prop")) {
      e.preventDefault();
      addPropColumn();
      return;
    }
    if (e.key === "Escape") {
      closeColumns();
      colBtn.focus();
      e.stopPropagation();
    }
  });
  for (const b of root.querySelectorAll<HTMLElement>(".assets-controls [data-layout]")) {
    // view-state: (cards or a list)
    b.addEventListener("click", () => {
      ui.layout = b.dataset["layout"] === "list" ? "list" : "grid";
      saveUi();
      applyUi();
      closeColumns();
    });
  }
  // Slideshow from the library: the picked assets if several are picked, else everything shown, from the selected one (or the first).
  const slideshow = (): void => {
    const list = filtered();
    if (!list.length) return;
    const group = picked.size > 1 ? list.filter((h) => picked.has(h)) : list;
    const first = group.find((h) => h === selected) ?? group[0]!;
    vw.startShow(first, picked.size > 1 ? new Set(group) : undefined);
  };
  root.querySelector<HTMLElement>('.assets-bar [data-action="slideshow"]')!.addEventListener("click", () => void pressCommand("library.slideshowShown"));
  // (Show all items over the grid and the reset button are one action: the search goes too)
  filteredChip.querySelector("button")!.addEventListener("click", () => resetFiltersBtn.click()); // view-state: (the filters)
  removeMissingBtn.addEventListener("click", () => pressCommand("library.removeMissing"));
  findMovedBtn.addEventListener("click", () => pressCommand("library.findMoved"));
  // view-state: (the filters)
  resetFiltersBtn.addEventListener("click", () => {
    search.value = "";
    paintSearchUi();
    usageSel.value = NO_FILTERS.usage;
    sortSel.value = NO_FILTERS.sort;
    reversed = false;
    scope = NO_FILTERS.scope;
    showSort();
    renderSide();
    render();
  });
  // view-state: (the order)
  sortSel.addEventListener("change", () => {
    reversed = false; // a new order starts from its usual direction
    showSort();
    render();
  });
  // view-state: (the order)
  sortDirBtn.addEventListener("click", () => {
    reversed = !reversed;
    showSort();
    render();
  });
  // The search box, the same as the canvas search (ADR 0071): ways (All, Name, Tag), a clear button, recent searches that found something.
  const pop = root.querySelector<HTMLElement>(".assets-search-pop")!;
  const clearBtn = root.querySelector<HTMLButtonElement>(".assets-searchbox .cs-clear")!;
  const recentBox = pop.querySelector<HTMLElement>(".cs-recent")!;
  const PLACE: Record<Way, string> = { all: "Search", name: "Name", tag: "Tag" };
  const setWay = (w: Way): void => {
    way = w;
    search.placeholder = PLACE[w];
    for (const t of pop.querySelectorAll<HTMLElement>("[data-m]")) t.setAttribute("aria-selected", String(t.dataset["m"] === w));
  };
  const searchHelpLine = pop.querySelector<HTMLElement>("[data-search-help]")!;
  // Esc leaves the search box (its panel closes; what was typed stays), as Esc closes the canvas search.
  // view-state: (Escape leaves the search box)
  search.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    search.blur();
  });
  const savedSearches: SavedStore = { get: () => settings.get(savedKey()), set: (v) => setSetting(savedKey(), v) };
  const saveBtn = root.querySelector<HTMLButtonElement>(".assets-searchbox .cs-save")!;
  const paintSearchUi = (): void => {
    clearBtn.hidden = !search.value;
    keepFilters(); // (a search filters too: the reset button shows while there is one)
    searchHelpLine.hidden = !!search.value; // (what to type: only while nothing is typed)
    paintRecent(recentBox, ASSETS_RECENT, search.value, savedSearches);
    paintSaveToggle(saveBtn, search.value, way, savedSearches);
  };
  const viewKey = (m: string, q: string): string => `${m}|${q.trim()}`;
  const savedNow = (): SavedSearch[] => parseSaved(savedSearches.get()) ?? [];
  /** The look of the library now (its layout, columns and sort): kept with a saved search in the settings, so it travels with it. */
  const keepLook = (m: SearchWay, q: string): void => savedSearches.set(JSON.stringify(withLook(savedNow(), q, m, { layout: ui.layout, order: [...ui.order], hidden: [...ui.hidden], sort: sortSel.value, reversed })));
  /** Saved or unsaved: a saved search keeps the look of the library now, which comes back with it. */
  const searchSavedChanged = (): void => {
    delete ui.views[viewKey(way, search.value)]; // (a look kept on this device before looks went with the search)
    keepLook(way, search.value.trim());
    saveUi();
    paintSearchUi();
    renderSide();
  };
  /** A saved search takes the look shown now. */
  /** A saved search's ⋯: rename, update its look, move it, delete it (`id` is `<way>|<words>`). */
  const savedAction = async (action: string, id: string): Promise<void> => {
    const bar = id.indexOf("|");
    const m = id.slice(0, bar) as SearchWay, q = id.slice(bar + 1);
    const list = parseSaved(savedSearches.get()) ?? [];
    const s = list.find((x) => sameSearch(x, q, m));
    if (!s) return;
    if (action === "look") return lookSaved(m, q);
    if (action === "rename") {
      const name = await promptDialog({ title: "Rename saved search", lines: [`It still searches for “${q}”. Leave it empty to show those words again.`], value: s.n ?? q, confirmLabel: "Rename" });
      if (name !== null) savedSearches.set(JSON.stringify(renamed(parseSaved(savedSearches.get()) ?? [], q, m, name)));
      return;
    }
    if (action === "up" || action === "down") return void savedSearches.set(JSON.stringify(moved(list, q, m, action === "up" ? -1 : 1)));
    if (action === "delete") {
      savedSearches.set(JSON.stringify(forgetSaved(list, q, m)));
      session.editor.message = `“${s.n || q}” is not saved any more.`;
      session.editor.changed();
    }
  };
  const lookSaved = (m: string, q: string): void => {
    keepLook(m as SearchWay, q);
    delete ui.views[viewKey(m, q)];
    saveUi();
    session.editor.message = `“${q}” comes back with this layout, these columns and this sort now.`;
    session.editor.changed();
  };
  /** Out of the Trash, for what lists the library's items: its word leaves the search box, what else was typed stays. */
  const leaveTrash = (): void => {
    if (!TRASH_WORD.test(search.value)) return;
    search.value = search.value.replace(TRASH_WORD, " ").trim();
    paintSearchUi();
  };
  for (const menu of [usageSel, sortSel]) menu.addEventListener("change", () => (leaveTrash(), render())); // view-state: (the filters)
  /** Search again, as it was saved; its look with it. */
  const useSearch = (m: string, q: string): void => {
    const view = savedNow().find((s) => sameSearch(s, q, m as SearchWay))?.look ?? ui.views[viewKey(m, q)];
    if (view) {
      ui.layout = view.layout;
      ui.order = (view.order as ColumnId[]).filter((c) => isPropColumn(c) || (DEFAULT_COLUMN_ORDER as readonly string[]).includes(c));
      for (const c of DEFAULT_COLUMN_ORDER) if (!ui.order.includes(c)) ui.order.push(c);
      ui.hidden = view.hidden as ColumnId[];
      sortProps([...fieldKeysNow(), ...(isPropColumn(view.sort) ? [view.sort.slice(5)] : [])]);
      if ([...sortSel.options].some((o) => o.value === view.sort)) sortSel.value = view.sort;
      reversed = view.reversed;
      saveUi();
      applyUi();
      cardsAgain();
      showSort();
    }
    setWay(m === "name" || m === "tag" ? m : "all");
    search.value = q;
    searchChanged();
  };
  wireSaveToggle(saveBtn, search, () => way, savedSearches, searchSavedChanged);
  /** A search that found something and was used (Enter, or a card chosen) goes to the recent list. */
  const rememberNow = (): void => {
    if (search.value.trim() && filtered().length) rememberSearch(ASSETS_RECENT, search.value, way);
  };
  const searchChanged = (): void => {
    paintSearchUi();
    render();
  };
  /** The items of a folder and its subfolders that the mode lists (shown ones, or hidden ones in hidden mode) and whose file is there. */
  const folderHashes = async (id: string): Promise<string[]> => {
    const inFolders = listing ? folderSubtree(listing.folders, id) : new Set([id]);
    const pages = pagesNow();
    if (!pages) return (listing?.entries ?? []).filter((e) => e.present && inScopeOf(e, `folder:${id}`, { inFolders }, hiddenMode)).map((e) => e.hash);
    const q: LibraryQuery = { scope: `folder:${id}`, text: "", way: "all", usage: "all", sort: "name", reversed: false, used: {}, canvasNames: {}, inFolders: [...inFolders], ...(hiddenMode ? { hidden: true } : {}) };
    const r = await pages.query(q);
    return r.hashes.match(/.{64}/g) ?? [];
  };
  // ---- hidden mode: the same view over the hidden items. It begins with the word and the password, and ends with Exit, the word
  // deleted, locking, or leaving the library; the view is then as it was before, and no hidden item's picture is kept.
  const hiddenBar = root.querySelector<HTMLElement>(".assets-hidden-bar")!;
  const hiddenReadout = hiddenBar.closest(".hud-readout");
  if (hiddenReadout) classWhen(hiddenReadout, "has-hidden-bar", () => !hiddenBar.hidden, [hiddenBar], ["hidden"]);
  const stayBtn = hiddenBar.querySelector<HTMLButtonElement>('[data-action="hidden-stay"]')!;
  const paintHiddenMode = (): void => {
    hiddenBar.hidden = !hiddenMode;
    hiddenBar.querySelector<HTMLElement>('[data-action="lock-hidden"]')!.hidden = !session.storage?.hidden; // (a key to lock: desktop)
    stayBtn.setAttribute("aria-pressed", String(settings.get("library.hiddenStay")));
    root.classList.toggle("is-hidden-mode", hiddenMode);
  };
  const leaveSelection = (): void => {
    picked.clear();
    selected = null;
    if (!viewer.hidden) vw.closeSlide();
  };
  const enterHidden = (): void => {
    if (!hiddenMode) beforeHidden = { scope, search: search.value, way, top: scroller.scrollTop };
    hiddenMode = true;
    setHiddenMode(true);
    scope = "all";
    search.value = "";
    search.blur(); // (its panel would cover the first items)
    leaveSelection();
    paintHiddenMode();
    paintSearchUi();
    listing = null;
    void refresh();
  };
  const exitHidden = (): Promise<void> | void => {
    if (!hiddenMode) return;
    // Every hidden item's picture and look goes now (they were made from its file, opened with the key).
    for (const h of [...thumbs.keys(), ...looks.keys()]) {
      const e = entryOf(h);
      if (!e || !meta(e).hidden) continue;
      const job = thumbs.get(h);
      thumbs.delete(h);
      thumbUrls.delete(h);
      looks.delete(h);
      if (job) void job.p.then(revokeUnused, () => undefined);
    }
    looksGen++;
    pagedCache.clear();
    hiddenMode = false;
    setHiddenMode(false);
    const was = beforeHidden;
    beforeHidden = null;
    leaveSelection();
    if (was) {
      scope = was.scope;
      search.value = was.search;
      setWay(was.way);
    }
    paintHiddenMode();
    paintSearchUi();
    listing = null;
    return refresh().then(() => void (was && visible && (scroller.scrollTop = was.top)));
  };
  hiddenBar.querySelector('[data-action="exit-hidden"]')!.addEventListener("click", () => void pressCommand("hidden.exit"));
  hiddenBar.querySelector('[data-action="lock-hidden"]')!.addEventListener("click", () => void pressCommand("hidden.lock")); // (hidden mode ends with it: below)
  stayBtn.addEventListener("click", () => void pressCommand("hidden.stay"));
  // The Library's own commands (ADR 0205): its bar, its menus, the palette and an outside caller run them by id.
  const inLibrary = (): string | null => (visible ? null : "This works in the Library.");
  const writable = (): string | null => inLibrary() ?? (session.readOnly ? REASON.readOnly : null);
  const HASHES: OptionSpec = { name: "hashes", type: "ids", doc: "the items (default: the selected)" };
  const itemsOf = (o: Options): string[] => (o["hashes"] as string[] | undefined) ?? (picked.size ? [...picked] : selected ? [selected] : []);
  /** The files a picker gave (in the page): imported; none given, the picker opens (and gives them to the same command). */
  const CHOSEN: OptionSpec[] = [{ name: "files", type: "json", doc: "the files chosen (in the page); none: the picker opens" }];
  const importChosen = async (o: Options, pick: () => void, take: (files: File[]) => Promise<unknown>): Promise<Result | void> => {
    if (o["files"] === undefined) return void pick();
    const files = o["files"];
    if (!Array.isArray(files) || !files.every((f) => f instanceof File)) return { ok: false, error: '"files" is a list of files (in the page).' };
    await take(files);
  };
  /** A sidebar row's action, done by the sidebar's own handler: the work it started (a dialog, then a write), for its command to wait on. */
  const sideRow = (kind: string, action: string, id: string): Promise<Result> | Result => {
    sideWork = undefined;
    pressAs(side, { [`data-${kind}-action`]: action, "data-id": id, "data-key": id });
    const w = sideWork as Promise<unknown> | undefined;
    sideWork = undefined;
    return w ? w.then(() => ({ ok: true })) : { ok: true };
  };
  const lib = (id: string, title: string, hint: string, risk: Risk, exec: NonNullable<Command["exec"]>, why: () => string | null = inLibrary, extra: Partial<Command> = {}): Command => ({ id, group: "Library", kind: "library", title, hint, risk, why, exec, ...extra });
  provideLibraryCommands(root, "library", () => [
    lib("library.import", "Import files", "Pictures, video, audio and other files", "edit", (o) => importChosen(o, () => fileInput.click(), (files) => view.importFiles(files, true)), writable, { options: CHOSEN }),
    lib("library.importFolder", "Import a folder", "With its subfolders", "edit", (o) => importChosen(o, () => folderInput.click(), (files) => view.importFiles(files)), writable, { options: CHOSEN }),
    lib("library.newNote", "New note", "A markdown note, opened to write in", "edit", () => newNote(), writable),
    lib("library.slideshowShown", "Slideshow", "The selected items, or everything listed", "edit", () => slideshow(), () => inLibrary() ?? (filtered().length ? null : "Nothing is listed.")),
    lib("library.search", "Search the library", "Files whose name, tags or words match, as the search box finds them", "read", async (o) => {
      const all = listing && !pagesNow() ? listing : await session.catalog?.list().catch(() => null);
      if (!all) return { ok: false, error: REASON.noWorkspace };
      const words = searchWords(String(o["query"] ?? ""));
      const concealed = concealedNow();
      const max = typeof o["limit"] === "number" ? Math.floor(o["limit"]) : 50;
      const found = all.entries.filter((e) => inScopeOf(withUsage(e), "all", { concealed }, hiddenMode) && matchesQuery(e, words, "all", "all"));
      return { ok: true, value: { total: found.length, items: found.slice(0, max).map((e) => ({ hash: e.hash, name: e.name, type: e.type, size: e.size, tags: meta(e).tags })) } };
    }, () => (session.catalog ? null : REASON.noWorkspace), { options: [{ name: "query", type: "text", doc: "words, #tag or a property, as typed in the Library's search", required: true }, { name: "limit", type: "number", doc: "at most this many (default 50)", min: 1, max: 500 }] }),
    ...(["undo", "redo"] as const).map((way) => lib(`library.${way}`, way === "undo" ? "Undo in the library" : "Redo in the library", "Tags, favourites, folders and names", "edit", async () => {
      const label = await session.undoLibrary(way === "redo");
      session.editor.message = label ? `${way === "redo" ? "Redone" : "Undone"}: ${label}.` : `Nothing to ${way} in the library.`;
      session.editor.changed();
    }, writable)),
    lib("library.reload", "Reload the library", "Read it again and draw every card anew", "read", () => { relistAll = true; void refresh(); }),
    lib("library.placeOn", "Place on a canvas", "On a canvas, or a new canvas or board", "edit", (o) => {
      const hashes = itemsOf(o);
      if (!hashes.length) return { ok: false, error: REASON.noSelection };
      return placeOn(hashes, String(o["where"]), String(o["id"] ?? "")).then(() => ({ ok: true }));
    }, writable, { options: [HASHES, { name: "where", type: "choice", doc: "a canvas, a new canvas on a board, or a new board", required: true, choices: ["canvas", "new-canvas", "new-board"] }, { name: "id", type: "id", doc: "the canvas, or the board of the new canvas" }] }),
    lib("library.copy", "Copy", "To paste elsewhere", "edit", (o) => copyItems(itemsOf(o)), () => inLibrary() ?? (picked.size || selected ? null : REASON.noSelection), { options: [HASHES]}),
    lib("library.copyNames", "Copy names", "The file names, as text", "read", (o) => copyItems(itemsOf(o), "name"), () => inLibrary() ?? (picked.size || selected ? null : REASON.noSelection), { options: [HASHES] }),
    ...(desktopBridge() ? [lib("library.copyFiles", "Copy files", "The real files, to paste in a file manager", "edit", (o) => entriesOf(itemsOf(o)).then((ents) => copyItemsAsFiles(copyDeps, ents)), () => inLibrary() ?? (picked.size || selected ? null : REASON.noSelection), { options: [HASHES]})] : []),
    lib("library.paste", "Paste", "From the clipboard, into the library", "edit", () => pasteFromClipboard(), writable),
    lib("library.selectAll", "Select everything", "All that is listed", "edit", () => selectAll(), inLibrary),
    lib("library.removeMissing", "Remove missing items", "Whose file is gone; those in use stay", "confirm", async () => {
      const n = listing ? countSide(listing).missing : 0;
      if (!n) return { ok: false, error: "No item is missing its file." };
      if (!(await confirmDialog({ title: `Remove ${plural(n, "missing item")} from the library?`, lines: ["Their files are gone from the workspace folder (moved out of it or deleted outside the app). Items a canvas uses stay."], confirmLabel: "Remove" }))) return { ok: false, error: "Cancelled." };
      await session.removeMissing();
      await refresh();
    }, () => inLibrary() ?? (session.readOnly ? REASON.readOnly : null), { asks: true }),
    lib("library.findMoved", "Find moved files", "Reconnect items to their moved files", "confirm", async () => {
      const sync = session.storage?.folderSync;
      if (!sync) return { ok: false, error: "Only the desktop app finds moved files." };
      const p = beginProgress(session.editor, "library-files", "Looking for moved files");
      try {
        const found = await sync.findMoved((done, total) => p.update(total ? done / total : 0, `${done} of ${plural(total, "file")}`));
        let joined = 0;
        if (found.pairs.length) {
          p.done();
          const n = found.pairs.length;
          const sure = await confirmDialog({
            title: `Join ${plural(n, "missing item")} with ${n === 1 ? "its copy" : "their copies"}?`,
            lines: [
              `${n === 1 ? "Its file is" : "Their files are"} in the library as a second item already: when the file was moved, an older version took it in as a new item.`,
              "Joining keeps one item per file, with the tags, notes, properties and places on canvases of both. No file is moved, renamed or deleted.",
              ...found.pairs.slice(0, 3).map((x) => `• ${x.name}`),
            ],
            confirmLabel: "Join them",
          });
          if (sure) {
            for (const x of found.pairs) {
              await session.followAsset(x.drop, x.keep, { w: x.w, h: x.h });
              if (await sync.joinCopy(x.keep, x.drop)) joined++;
            }
          }
        }
        await refresh();
        const left = found.left + (found.pairs.length - joined);
        const parts = [found.relinked.length ? `${plural(found.relinked.length, "item")} reconnected to ${found.relinked.length === 1 ? "its file" : "their files"} where ${found.relinked.length === 1 ? "it is" : "they are"} now` : "", joined ? `${plural(joined, "item")} joined with ${joined === 1 ? "its copy" : "their copies"}` : ""].filter(Boolean);
        const text = `${parts.length ? `${parts.join(", ")}.` : "No moved file was found."}${left ? ` ${plural(left, "item")} still ${left === 1 ? "has" : "have"} no file in the workspace folder.` : ""}`;
        if (found.pairs.length) session.tell(text);
        else p.done(text);
        return { ok: true };
      } catch (e) {
        p.fail(`It stopped: ${(e as Error).message}`);
        return { ok: false, error: (e as Error).message };
      }
    }, () => inLibrary() ?? (session.readOnly ? REASON.readOnly : !session.storage?.folderSync ? "Only the desktop app finds moved files." : null), { asks: true }),
    lib("library.checkNames", "Check file names", "Names other systems refuse, to fix", "edit", (o) => checkNames(o["auto"] === true), writable,
      { options: [{ name: "auto", type: "boolean", doc: "only names not offered before (as the Library asks by itself)" }] }),
    lib("library.selectSeveral", "Select several", "Tap to add or remove", "edit", () => {
      selecting = severalOn = true;
      markPicked();
      session.editor.message = "Selecting several: tap or click items to add or remove them. Esc ends it.";
      session.editor.changed();
    }, inLibrary),
    lib("library.details", "Details panel", "Show or hide it", "edit", () => vw.toggleDetails(), inLibrary),
    // (a row of the sidebar: a tag, a canvas tag or a saved search: what its ⋯ menu offers, run as its own button does)
    lib("library.sideAction", "A sidebar row's action", "Rename, move or look at a tag, canvas tag or saved search", "edit", (o) => {
      if (o["action"] === "delete") return { ok: false, error: "Deleting is library.sideDelete." };
      return sideRow(String(o["kind"]), String(o["action"]), String(o["id"]));
    }, inLibrary, { options: [{ name: "kind", type: "choice", doc: "tag, ctag (a canvas tag) or saved (a saved search)", required: true, choices: ["tag", "ctag", "saved"] }, { name: "action", type: "choice", doc: "what to do", required: true, choices: ["rename", "look", "up", "down"] }, { name: "id", type: "text", doc: "the row's id", required: true }] }),
    lib("library.sideDelete", "Delete a sidebar row", "A tag, a canvas tag or a saved search", "confirm", (o) => sideRow(String(o["kind"]), "delete", String(o["id"])), writable,
      { asks: true, options: [{ name: "kind", type: "choice", doc: "tag, ctag (a canvas tag) or saved (a saved search)", required: true, choices: ["tag", "ctag", "saved"] }, { name: "id", type: "text", doc: "the row's id", required: true }] }),
    lib("library.propertyType", "Set a property's type", "How a note's property is read", "edit", (o) => void pinType(String(o["key"]), o["type"] as never), writable,
      { options: [{ name: "key", type: "text", doc: "the property's name", required: true }, { name: "type", type: "choice", doc: "its type", required: true, choices: PROP_TYPES.map((t) => t.id) }] }),
    lib("hidden.exit", "Exit hidden mode", "They leave the screen, still unlocked", "edit", () => exitHidden(), () => (hiddenMode ? null : "Hidden mode is not on.")),
    lib("hidden.stay", "Stay in hidden mode", "When leaving the library, or not", "edit", () => { settings.set("library.hiddenStay", !settings.get("library.hiddenStay")); paintHiddenMode(); }, () => (hiddenMode ? null : "Hidden mode is not on.")),
  ]);
  setWay("all");
  let suggestFor: CatalogListing | null = null;
  let suggestSources: SuggestSources = { tags: [], types: [] };
  mountSuggest(pop.querySelector<HTMLElement>(".search-suggest")!, search, () => {
    if (suggestFor === listing && listing) return suggestSources;
    if (pagesNow() && listing) {
      const c = countSide(listing); // (listed a page at a time: the counts of what is not hidden)
      suggestFor = listing;
      return (suggestSources = { tags: [...c.tags.values()], types: [...c.types].map(([ext, n]) => ({ ext, n })) });
    }
    const tags = new Map<string, { label: string; n: number }>();
    const types = new Map<string, number>();
    for (const e of listing?.entries ?? []) {
      if (meta(e).hidden !== hiddenMode) continue; // (what is hidden is suggested in hidden mode only, and only it is)
      for (const t of meta(e).tags) {
        const c = tags.get(t.toLowerCase());
        if (c) c.n++;
        else tags.set(t.toLowerCase(), { label: t, n: 1 });
      }
      const k = chipOf(e.name, e.type).toLowerCase();
      types.set(k, (types.get(k) ?? 0) + 1);
    }
    suggestFor = listing;
    return (suggestSources = { tags: [...tags.values()], types: [...types].map(([ext, n]) => ({ ext, n })) });
  });
  // view-state: (typing the search)
  search.addEventListener("input", () => {
    // A first "/" chooses Name and is not part of the search; a "#" stays (it is a search word).
    if (search.value[0] === "/") {
      setWay("name");
      search.value = search.value.slice(1);
    }
    paintSearchUi();
    // The word that opens the Hidden items (Settings > Privacy): the list is nowhere in the sidebar until it is typed here and, if set, the password is given.
    const word = settings.get("library.hiddenWord").trim().toLowerCase();
    if (word && search.value.trim().toLowerCase() === word) {
      search.value = "";
      paintSearchUi();
      void askHiddenPassword(session, "Enter the password to open the Hidden items.", settings.get("library.hiddenRemember")).then((ok) => (ok ? enterHidden() : searchChanged()));
    }
  });
  // view-state: (Enter keeps the search among the recent ones; Backspace on an empty box searches everything)
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter") rememberNow();
    else if (e.key === "Backspace" && !search.value && way !== "all") {
      setWay("all"); // nothing left to delete: back to searching everything
      searchChanged();
    }
  });
  // view-state: (how the search looks)
  pop.querySelector(".cs-modes")!.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-m]");
    if (!t) return;
    setWay(t.dataset["m"] as Way);
    searchChanged();
    search.focus();
  });
  // view-state: (clears the search)
  clearBtn.addEventListener("click", () => {
    search.value = "";
    searchChanged();
    search.focus();
  });
  search.addEventListener("focus", paintSearchUi);
  wireRecent(
    recentBox,
    ASSETS_RECENT,
    (r) => {
      useSearch(r.m, r.q);
      search.focus();
    },
    () => {
      paintSearchUi();
      renderSide();
      search.focus();
    },
    savedSearches,
  );
  grid.addEventListener("click", rememberNow); // view-state: (where the list is)
  for (const el of [usageSel, sortSel]) el.addEventListener("input", () => render()); // view-state: (the filters)
  // Typing redraws the results once the typing pauses, not on every letter (a large library would make each key wait for the whole grid).
  let typingTimer = 0;
  // view-state: (typing the search)
  search.addEventListener("input", () => {
    clearTimeout(typingTimer);
    typingTimer = window.setTimeout(render, SEARCH_PAUSE_MS);
  });
  // view-state: (the size of the cards)
  sizeInput.addEventListener("input", () => {
    if (ui.layout === "list") ui.listThumb = Number(sizeInput.value);
    else ui.thumb = Number(sizeInput.value);
    applyThumbSize();
    saveUi();
    relayout();
  });
  // The thumbnail size, as it was left.
  applyThumbSize();
  /** One step of the size slider up (1) or down (-1), as dragging it does, in the grid and in the list alike. */
  const stepThumb = (dir: 1 | -1): void => {
    const v = Math.max(Number(sizeInput.min), Math.min(Number(sizeInput.max), Number(sizeInput.value) + dir * Number(sizeInput.step || 24)));
    if (v === Number(sizeInput.value)) return;
    sizeInput.value = String(v);
    sizeInput.dispatchEvent(new Event("input"));
  };
  let wheelAt = 0;
  // view-state: (Ctrl+wheel over the items: the size of the cards, not the page's zoom)
  grid.addEventListener("wheel", (e) => {
    if (!(e.ctrlKey || e.metaKey) || !e.deltaY) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelAt < 80) return; // (one step a notch; a touchpad's many small events are one)
    wheelAt = now;
    stepThumb(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  // A column of the list is resized by dragging its header's right edge (double-click: back to its usual width); kept with the layout.
  let resizedAt = 0;
  // view-state: (a column's width)
  listHead.addEventListener("pointerdown", (e) => {
    const grip = (e.target as HTMLElement).closest<HTMLElement>("[data-resize]");
    if (!grip || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const id = grip.dataset["resize"] as ColumnId;
    const col = colOf(id);
    const startX = e.clientX;
    const startW = grip.parentElement!.getBoundingClientRect().width;
    let frame = 0;
    grip.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent): void => {
      ui.colW[id] = Math.round(Math.max(col.min, Math.min(COL_W_MAX, startW + ev.clientX - startX)));
      frame ||= requestAnimationFrame(() => ((frame = 0), applyUi()));
    };
    const up = (): void => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
      resizedAt = performance.now();
      applyUi();
      onLayoutChange(); // (the rows' width comes from the grid's, which the column just changed; the window did not resize)
      saveUi();
    };
    grip.addEventListener("pointermove", move);
    // view-state: (a column's width)
    grip.addEventListener("pointerup", up);
    // view-state: (a column's width)
    grip.addEventListener("pointercancel", up);
  });
  // view-state: (a column's width)
  listHead.addEventListener("dblclick", (e) => {
    const grip = (e.target as HTMLElement).closest<HTMLElement>("[data-resize]");
    if (!grip) return;
    delete ui.colW[grip.dataset["resize"] as ColumnId];
    applyUi();
    saveUi();
  });
  // The picture you are looking at stays where it is on the screen when the grid is laid out again (the details panel opened or closed, the
  // window or the thumbnails resized, items added above): the picked one if it is in view, else the one a third of the way down.
  let keepAt: { hash: string; top: number } | null = null;
  const remember = (): void => {
    keepAt = null;
    if (!shown.length || gridEmpty) return;
    const top = scroller.scrollTop - grid.offsetTop;
    const vh = scroller.clientHeight;
    let i = selected ? shownIndex(selected) : undefined;
    const box = i === undefined ? undefined : layout.boxes[i];
    if (!box || box.y + box.h <= top || box.y >= top + vh) {
      const y = top + vh / 3;
      const [a, b] = itemsIn(layout, y, y);
      i = a < b ? nearestInRow(layout, rowOf(layout, a), layoutW / 2) : undefined;
    }
    if (i !== undefined) keepAt = { hash: shown[i]!.hash, top: grid.offsetTop + layout.boxes[i]!.y - scroller.scrollTop };
  };
  let scrollFrame = 0;
  scroller.addEventListener(
    "scroll",
    () =>
      ((scrolledAt = performance.now()), scrollFrame ||= requestAnimationFrame(() => {
        scrollFrame = 0;
        remember(); // (first: it only reads, so the page is not laid out twice)
        windowGrid();
        showToTop();
      })),
    { passive: true },
  );
  grid.addEventListener("click", () => requestAnimationFrame(remember)); // view-state: (where the list is)
  // Back to top: shown once the list has been scrolled a screen down, in grid and list alike.
  const toTop = root.querySelector<HTMLButtonElement>('[data-testid="assets-to-top"]')!;
  function showToTop(): void {
    toTop.hidden = scroller.scrollTop < scroller.clientHeight;
  }
  root.querySelector<HTMLButtonElement>('[data-testid="assets-reload"]')!.addEventListener("click", () => void pressCommand("library.reload"));
  // view-state: (back to the top of the list)
  toTop.addEventListener("click", () => {
    scroller.scrollTop = 0;
    showToTop();
  });
  if (typeof ResizeObserver !== "undefined") {
    // A new width lays the cards out again; a new height only draws the ones now in view.
    let lastH = 0;
    new ResizeObserver(() => {
      if (!visible || resizing) return; // (a panel edge being dragged lays the cards out itself, less often)
      if (grid.clientWidth !== layoutW || layoutDirty) relayout();
      else if (scroller.clientHeight !== lastH) windowGrid();
      lastH = scroller.clientHeight;
    }).observe(scroller);
  }
  // Pins and saved searches changed elsewhere (another device, a tab, an import).
  settings.subscribe((key) => {
    if (key === "library.pinned") {
      ui.pinned = JSON.parse(settings.get("library.pinned")) as string[];
      renderSide();
    }
    if (key === "library.concealed") {
      concealedIds = JSON.parse(settings.get("library.concealed")) as string[];
      sideCounts = null; // (counted again without, or with, what they hold)
      savedCounts = null;
      totalOf = null;
      void refresh(true); // (listed again: a page at a time, the counts come from where the library is)
    }
    if (key === "search.saved.library" || key === "search.saved.hidden") renderSide(); // (another device or tab saved one)
  });
  // Pinned folders are the workspace's (0.54.47): this device's, from before, go there once.
  concealedIds = JSON.parse(settings.get("library.concealed")) as string[];
  if (settings.isSet("library.pinned")) ui.pinned = JSON.parse(settings.get("library.pinned")) as string[];
  else if (ui.pinned.length) internal("this device's pinned folders, the workspace's once", () => settings.set("library.pinned", JSON.stringify(ui.pinned)));
  // The gaps between cards follow the density setting.
  settings.subscribe(() => relayout());
  importBtn.addEventListener("click", () => void pressCommand("library.import"));
  const folderInput = root.querySelector<HTMLInputElement>('[data-testid="assets-import-folder-input"]')!;
  const importMenu = root.querySelector<HTMLElement>('[data-action="import-menu"]')!;
  // view-state: (opens the import menu; its rows are commands)
  importMenu.addEventListener("click", () =>
    openMoreMenu(importMenu, [
      { label: "Import files", icon: ICONS.arrowDownToLine, hint: "Pictures, video, audio and other files", command: "library.import", run: () => void pressCommand("library.import") },
      { label: "A folder", icon: ICONS.folderInput, hint: "With its subfolders", command: "library.importFolder", run: () => void pressCommand("library.importFolder") },
    ], "Import"),
  );
  /** A new markdown note (its first line says when it was made, so no two are the same file), in the folder open in the sidebar. */
  const newNote = async (): Promise<void> => {
    const hash = await view.fileNote(newNoteFile(await newNoteName(session, settings)), true);
    if (hash) await vw.showSlide(hash);
  };
  // (the pickers of library.import and library.importFolder: what is chosen is imported by the same commands)
  folderInput.addEventListener("change", () => {
    const files = filesOfPicker(folderInput.files);
    folderInput.value = "";
    if (files.length) pressCommand("library.importFolder", { files });
  });
  fileInput.addEventListener("change", () => {
    const files = [...(fileInput.files ?? [])];
    fileInput.value = "";
    if (files.length) pressCommand("library.import", { files });
  });

  // Notices are shown by the notice stack over every view; the view keeps the last one as text for screen readers and tests.
  notices.subscribe((text) => {
    if (visible) status.textContent = text;
  });
  // A burst of changes (an import filing hundreds of files) reads and draws the library once more after the read in flight, not once per change.
  let refreshing = false;
  let refreshAgain = false;
  let wantFull = false;
  const refreshSoon = (metaOnly = false): void => {
    if (!metaOnly) wantFull = true; // (any change that is not only organization makes the next read a whole one)
    if (refreshing) return void (refreshAgain = true);
    refreshing = true;
    const full = wantFull;
    wantFull = false;
    void refresh(!full).finally(() => {
      refreshing = false;
      if (refreshAgain) {
        refreshAgain = false;
        refreshSoon(true); // (whole or not, as the changes that came meanwhile asked)
      }
    });
  };
  session.subscribeAssets(refreshSoon);
  session.subscribe(() => refreshSoon()); // tree renamed, role changed
  // A picture changed outside the app (a new version of it): the notes that show it draw their thumbnails again, the stored ones too,
  // which are marked out of date (their face no longer the look's), so a restart does not bring back the old picture (B95).
  session.onVersion((from, to) => void (async () => {
    // (by the old version while the links still know it, and the new one once they know it)
    const found = new Map<string, CatalogEntry>();
    for (const h of [from, to]) for (const e of await session.backlinks(h, true).catch(() => [])) if (noteKindOf(e.name) && e.hash !== from && e.hash !== to) found.set(e.hash, e);
    const notes = [...found.values()];
    if (!notes.length) return;
    forgetNotePages();
    for (const e of notes) {
      const kept = await session.catalog?.thumb(e.hash).catch(() => undefined);
      if (kept) await session.catalog?.putThumb({ ...kept, face: "out of date" }).catch(() => undefined);
    }
    redrawCards(notes.map((e) => e.hash));
  })());
  session.storage?.hidden?.subscribe(() => {
    if (hiddenMode && !session.storage?.hidden?.isOpen()) exitHidden(); // (locked: hidden mode ends at once)
    refreshSoon(true); // hidden items opened or locked: pictures that could not be read are tried again
  });

  session.fontSample = FONT_SAMPLES[ui.fontSample]!;
  // view-state: (the viewer's own controls)
  viewer.addEventListener("input", (e) => {
    const box = e.target as HTMLElement;
    if (!box.matches(".font-sample-try")) return;
    // (what is typed to try a font stays, for the next font and the next start)
    ui.fontTry = (box as HTMLTextAreaElement).value;
    saveUi();
  });
  const view: AssetsView = {
    thumbsHeld: () => thumbUrls.size,
    // ("drawn" holds the filtering too: it is said apart)
    lastOpen: () => (laps.length ? `library read and drawn in ${Math.round(lapTotal)} ms: ${[...laps].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, ms]) => `${n} ${Math.round(ms)}`).join(" · ")}` : ""),
    lendSide(host) {
      if (!host) {
        if (!sideLent) return;
        sideLent = false;
        (notesScope = scope), (scope = libScope);
        side.classList.remove("is-lent");
        // (its place by the element after it, when that is still there: else at the end of its place, never an error that leaves it lent)
        if (sideHome.next?.parentNode === sideHome.parent) sideHome.parent.insertBefore(side, sideHome.next);
        else sideHome.parent.append(side);
        if (listing) renderSide(); // (drawn as the Library's at once: never the Notes view's list for a moment)
        return;
      }
      if (visible) return; // (the Library open has its own sidebar: never lent away from under it)
      if (!sideLent) (libScope = scope), (scope = notesScope);
      sideLent = true;
      side.classList.add("is-lent");
      host.append(side);
      if (listing) renderSide(); // (drawn as the Notes view's at once, from the listing it has)
      else void refresh();
    },
    scopeEntries() {
      if (!listing) return null; // (not read yet)
      const inScope = scopeTest(new Map(), "");
      return sortedAll().filter(inScope);
    },
    sideScope: () => scope,
    sideHidden: () => (sideLent && scope.startsWith(OTHER) ? !hiddenMode : hiddenMode),
    hiddenShown() {
      if (sideLent && scope.startsWith(OTHER) && !hiddenMode && !assets.revealing) scope = "all";
      if (listing) renderSide();
    },
    onScope(fn) {
      scopeFns.add(fn);
      return () => void scopeFns.delete(fn);
    },
    async detailsIn(host, hash, view) {
      if (!host || !hash) {
        if (!elsewhere) return;
        elsewhere.propsSlot?.replaceChildren(); // (its Properties at the top of that note go back with the details)
        elsewhere = null;
        inspector.classList.remove("is-elsewhere");
        if (inspectorHome.next?.parentNode === inspectorHome.parent) inspectorHome.parent.insertBefore(inspector, inspectorHome.next);
        else inspectorHome.parent.append(inspector);
        return renderInspector();
      }
      // (read now, the library closed or not: its listing may not hold the file yet, or an old name of it)
      const was = visible;
      visible = true;
      await refresh().finally(() => void (visible = was));
      pagedCache.delete(hash);
      await ensure([hash]);
      picked.clear();
      picked.add(hash);
      selected = anchor = hash;
      places = await session.assetPlaces(hash).catch(() => []);
      if (elsewhere && elsewhere.propsSlot !== view?.propsSlot) elsewhere.propsSlot?.replaceChildren();
      elsewhere = view ?? null;
      inspector.classList.add("is-elsewhere");
      host.append(inspector);
      markPicked();
      renderInspector();
    },
    show() {
      if (elsewhere) void this.detailsIn(null); // (the details back in the library, where it is opened)
      this.lendSide(null);
      visible = true;
      pump();
      vw.labelGround();
      root.hidden = false;
      status.textContent = "";
      syncViewing();
      void refresh();
      // The search box takes the focus only on Ctrl+Shift+F (focusSearch); opening the library leaves the focus where it is.
      if (!viewer.hidden) viewer.focus();
    },
    async reveal(hashes) {
      if (!viewer.hidden) vw.closeSlide();
      // Show everything, so the originals are in the list whatever was searched or filtered before.
      search.value = "";
      usageSel.value = "all";
      setWay("all");
      scope = "all";
      paintSearchUi();
      await refresh();
      await ensure(hashes);
      const known = new Set(pagesNow() ? hashes.filter((h) => entryOf(h)?.state === "active") : listing?.entries.map((e) => e.hash));
      const have = hashes.filter((h) => known.has(h));
      picked.clear();
      for (const h of have) picked.add(h);
      selected = have[have.length - 1] ?? null;
      anchor = selected;
      places = selected && picked.size === 1 ? await session.assetPlaces(selected) : [];
      // The names go into the search (by name), so the rest of the library is filtered out and these are what is listed; with a very long
      // selection the search would be unreadable, so then the whole library stays listed with these picked.
      const names = [...new Set([...picked].flatMap((h) => (entryOf(h) ? [entryOf(h)!.name.replace(/"/g, "").trim()] : [])).filter(Boolean))];
      if (names.length > 0 && names.length <= REVEAL_NAMES_MAX) {
        search.value = names.map((n) => `"${n}"`).join(" OR ");
        setWay("name");
        paintSearchUi();
      }
      render();
      markPicked();
      renderInspector();
      if (have[0]) revealHash(have[0], "center");
      if (have.length < hashes.length) status.textContent = `${hashes.length - have.length} of the selected items are not in the library any more.`;
    },
    focusSearch() {
      if (!viewer.hidden) vw.closeSlide();
      search.focus();
      search.select();
    },
    hide() {
      visible = false;
      if (!settings.get("library.hiddenStay")) exitHidden(); // (leaving the library ends hidden mode, unless it is to stay)
      // The viewer stays as it is for when the library is opened again (after placing an asset, say); only sound and the show stop.
      vw.eng?.pause();
      vw.stopShow();
      root.hidden = true;
      syncViewing();
    },
    viewIn: async (to) => {
      if (vw.slideHash) vw.closeSlide();
      scope = to;
      await refresh();
    },
    redrawNotes() {
      redrawCards((listing?.entries ?? []).filter((e) => noteKindOf(e.name)).map((e) => e.hash));
    },
    async importFiles(files, here = false) {
      const hashes: string[] = [];
      const fresh: string[] = [];
      const hiding = hiddenMode; // (what comes in while the Hidden items are shown is hidden, wherever it comes from: a paste, a drop, Import, a new note)
      if (session.editor.blockEdit()) return hashes;
      let n = 0;
      const seen: Array<{ name: string; duplicate: "present" | "restored" }> = [];
      const renamed: Array<{ hash: string; name: string }> = [];
      let done = 0;
      const progress = beginProgress(session.editor, "import", files.length > 1 ? "Importing files" : "Importing");
      for (const f of files) {
        progress.update(files.length > 1 ? done / files.length : null, files.length > 1 ? `${done + 1} of ${files.length}, ${f.name || "file"}` : f.name || "file");
        done++;
        try {
          const { record, duplicate } = await assets.importFileDetailed(f, false); // nothing is placed, so a big batch keeps no decoded pictures
          hashes.push(record.hash);
          // (a file the library had stays where it is; one from a dropped folder goes to a folder of that name)
          if (duplicate !== "present" && !folderPathOf(f).length) fresh.push(record.hash);
          if (noteKindOf(record.name || f.name || "")) await session.adoptNoteProps(record.hash); // (its YAML: its tags, note and fields)
          if (duplicate) seen.push({ name: record.name || f.name, duplicate });
          if (duplicate && f.name) renamed.push({ hash: record.hash, name: f.name });
          n++;
        } catch (e) {
          session.editor.message = `Could not import ${f.name || "file"}: ${(e as Error).message}`;
          session.editor.changed();
        }
      }
      progress.done();
      // Where new files land, one rule for every way in: into the folder (tag, favourites) open in the sidebar when they came here, hidden
      // in hidden mode; a dropped folder's files into folders of their names (hidden ones in hidden mode).
      const into = here && (scope.startsWith("folder:") || scope.startsWith("tag:") || scope === "favorites") ? scopeChange(scope, sideTagLabels.get(scope) ?? scope.slice(4)) : {};
      const change: MetaChange = { ...into, ...(hiding ? { hidden: true } : {}) };
      if (fresh.length && Object.keys(change).length) await session.organize((c) => c.updateMetaEach(fresh.map((hash) => ({ hash, change }))), `Import ${plural(fresh.length, "file")}`);
      await fileByFolders(session, files, hiding);
      if (hiding) await moveThumbs(fresh, true);
      if (n) {
        const notice = duplicateNotice(seen, n);
        session.editor.message = !notice ? `Imported ${plural(n, "file")} into the library.` : seen.length === n ? notice : `${plural(n - seen.length, "new file")} imported. ${notice}`;
        session.editor.changed();
      }
      await refresh();
      await offerNewNames(renamed);
      return hashes;
    },
    async fileNote(file, here) {
      const [hash] = await view.importFiles([file]);
      if (!hash) return undefined;
      if (here && scope.startsWith("folder:")) await session.organize((c) => c.updateMeta(hash, { addFolders: scopeFolders(scope).slice(0, 1) }), "File a note");
      else await fileInLibrary(session, hash, settings.get("notes.folder"), []);
      await refresh();
      return hash;
    },
  };
  return view;
}
