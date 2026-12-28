// The Markdown editor: one CodeMirror view for live and source mode, a rendered page for preview mode, a toolbar, and the hooks a host fills in
// (pictures, links, tags, files, saving). It knows nothing of the app it is in.
import { moveBlock } from "./behaviors/block-drag";
import { deletePicture, duplicatePicture, setPictureWidth } from "./behaviors/picture-select";
import { mountOutline, type Outline, type OutlineSide } from "./outline";
import { footnoteClick, footnoteHover } from "./footnotes";
import { autocompletion, completionStatus, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab, moveLineDown, moveLineUp, redo, undo } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { SyntaxNode } from "@lezer/common";
import { SearchQuery, getSearchQuery, openSearchPanel, replaceAll, replaceNext, search, searchKeymap, setSearchQuery } from "@codemirror/search";
import { findBar, previewFind, type FindWords } from "./search-panel";
import { openLightbox } from "./lightbox";
import { Compartment, EditorSelection, EditorState, Prec, StateEffect, StateField, Transaction, type Extension } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder as placeholderExt, type DecorationSet } from "@codemirror/view";
import { codeColours, type CodeSpans } from "./code";
import { COMMANDS, calloutOf, toggleComment, type FormatName } from "./commands";
import { behaviorExtensions, blockHandle, hopMarker, pictureSelect, insertBlockMarkdown, linkFollow, pasteRules, reflowParagraph, toggleCheckbox, toggleTask, type BehaviorId } from "./behaviors";
import { foldAtCursor, folding, initialFolds } from "./fold";
import { HIGHLIGHTS, highlightItems, openContextMenu } from "./context-menu";
import { clearFormat } from "./behaviors/clear-format";
import { linkTargetAt, replaceLinkAt } from "./behaviors/replace-link";
import { CALLOUT_TYPES, calloutLook } from "./callouts";
import { linkPopover, type LinkTarget } from "./link-popover";
import { closePopover, openPopover, setMenuHost, type MenuHost, type PopItem } from "./popover";
import { taskStateItems } from "./task-states";
import { Vim, vim } from "@replit/codemirror-vim";
import { commands as helixCommands, helix } from "codemirror-helix";
import { DEFAULT_ICONS, type IconName } from "./icons";
import { markdownLook } from "./highlight";
import { codeBlockOf, codeFlair, copyButton, livePreview, refresh, setCodeNumbers, type CellEditor, type CellEvents, type LiveContext } from "./live";

/** The toolbar formats that act on words (so on a table cell's too). */
const INLINE_FORMATS = new Set(["bold", "italic", "strike", "highlight", "code", "link", "math"]);
/** What a table cell's lines can be (what a cell draws as blocks): Turn into offers these there. */
const CELL_BLOCKS: FormatName[] = ["paragraph", "bulletList", "orderedList", "taskList", "quote", "callout"];
/** A list's line in a cell. */
const CELL_LIST = /^\s*(?:[-*+]|\d{1,9}[.)])\s/;
import { selectionBar } from "./selection-bar";
import { actOnCells, type CellsAction } from "./table";
import { renderMarkdown } from "./render";
import { cleanHtml } from "./clean";
export { cleanHtml };
import { EXTENSIONS } from "./syntax";
import { CM_THEME, injectStyles } from "./style";

export type EditorMode = "live" | "source" | "preview";

/** A link the person followed: as written in the text. */
export interface FollowedLink {
  /** The address (`cat.png`, `https://…`) or the wiki target (`Plan`, `Folder/Plan#Part`). */
  link: string;
  /** `[[…]]` (true) or a Markdown link or address (false). */
  wiki: boolean;
  /** A picture's or embed's link rather than a link's. */
  media: boolean;
}

/** One row of the `[[` list. */
export interface LinkChoice {
  /** What the link writes (`Plan`, `Folder/Plan`). */
  target: string;
  /** What the list shows; the target when absent. */
  label?: string;
  /** Smaller text beside it. */
  detail?: string;
}

/** A row of the `/` menu that the host adds (a template, a picture from its library). */
export interface SlashItem {
  label: string;
  detail?: string;
  /** Words the menu also finds it by. */
  keywords?: string;
  /** Chosen: what it does (it writes into the editor through `insert`). */
  pick(editor: MarkdownEditor): void | Promise<void>;
}

/** What the editor asks of the page it is in. Every member is optional. */
export interface EditorHost {
  /** A picture, video or sound for a link as written, or an embed's target: an address the page can show, and its type. */
  media?(link: string, embed: boolean): Promise<{ url: string; type: string } | null>;
  /** Play a video (in \`box\`) with the host's own player; without one the browser's controls show. */
  player?(video: HTMLVideoElement, box: HTMLElement, url: string): void;
  /** Ctrl+click (⌘ on a Mac) on a link in live or source mode, a click in preview mode. */
  open?(link: FollowedLink): void;
  /** One more button on a picture's tools, the page's own (an icon as SVG text): shown where \`applies\`, pressed it does \`run\`. */
  pictureAction?: { title: string; icon: string; applies(link: string, embed: boolean): boolean; press(link: string, embed: boolean): void };
  /** The rows of `[[`. */
  links?(): Promise<readonly LinkChoice[]>;
  /** The tags `#` offers (without `#`). */
  tags?(): Promise<readonly string[]>;
  /** Files dropped or pasted: what to write for them (Markdown), or null to leave them. */
  files?(files: File[]): Promise<string | null>;
  /** Markdown about to be pasted (the plain text, or a page read as Markdown): what to paste instead. */
  pasting?(markdown: string): string;
  /** The toolbar's Picture button and `/picture`: Markdown for a chosen picture, or null. */
  choosePicture?(): Promise<string | null>;
  /** Insert > Video, Audio, File: Markdown for a chosen library item of that kind (an embed to play, or a link to the file), or null. */
  chooseItem?(kind: "image" | "video" | "audio" | "file" | "any"): Promise<string | null>;
  /** More rows of the `/` menu. */
  slash?(): Promise<readonly SlashItem[]>;
  /** Colours for code in a language. */
  codeSpans?: CodeSpans;
  /** Ctrl+S and the Save button. */
  save?(): void;
  /** Preview mode drew its page (to colour its code, say). */
  rendered?(page: HTMLElement): void;
  /** Whether a `[[target]]` reaches anything: one that does not is drawn muted, dashed. Undefined: not known. */
  wikiExists?(target: string): boolean | undefined;
  /** The languages a code block's label offers. */
  languages?: readonly string[];
  /** Math as HTML (`display`: a block of its own). Absent: math stays as written. */
  renderMath?(tex: string, display: boolean): string;
  /** A ```mermaid diagram as SVG. Absent: it stays code. */
  renderDiagram?(code: string): Promise<string>;
  /** What a `[[target]]` names, for the link popover: a note (to read and write in), a picture, or nothing. */
  linkTarget?(target: string): Promise<LinkTarget | null>;
  /** Make the note a link names (the popover's Create). Whether it was made. */
  createNote?(target: string): Promise<boolean>;
  /** `/Page`: a new note, opened. */
  newNote?(): void;
  /** The page's own menu: every list of choices (the right-click menu, a table's, a code block's language) opens there. */
  menu?: MenuHost;
}

export interface EditorLabels {
  live: string; source: string; preview: string; modes: string;
  bold: string; italic: string; strike: string; highlight: string; code: string; link: string;
  heading1: string; heading2: string; heading3: string; paragraph: string;
  bulletList: string; orderedList: string; taskList: string; toggleTask: string; quote: string; codeBlock: string; table: string; rule: string;
  picture: string; find: string; save: string; task: string; placeholder: string; toolbar: string; format: string; insert: string; heading: string; list: string; mode: string; video: string; audio: string; file: string; diagram: string; taskState: string; todo: string; codeNumbers: string;
  /** The menu after an address pasted alone: make it a link, or keep it as text. */
  pasteLink: string; pasteText: string; pasteMenu: string;
  turnInto: string; copyCode: string; copied: string; codeLanguage: string; addRow: string; addColumn: string;
  heading4: string; callout: string; mathBlock: string; math: string; image: string; plainText: string; resize: string; zoomPicture: string; editPicture: string; duplicatePicture: string; removePicture: string; replaceLink: string; zoomIn: string; zoomOut: string; fit: string; actualSize: string; tableActions: string; moveTable: string; moveBlock: string; outline: string; outlineOff: string; outlineLeft: string; outlineRight: string; noHeadings: string; outlineResize: string; missingEmbed: string; openEmbed: string; findField: string; replaceField: string; findNext: string; findPrevious: string; matchCase: string; regexp: string; wholeWord: string; showReplace: string; replaceOne: string; replaceAll: string; findCount: string; findNone: string;
  today: string; yesterday: string; tomorrow: string; now: string;
  rowGroup: string; colGroup: string; alignGroup: string; sortGroup: string; turnGroup: string; deleteTable: string;
  rowAbove: string; rowBelow: string; colBefore: string; colAfter: string; rowUp: string; rowDown: string; colLeft: string; colRight: string;
  dupRow: string; dupCol: string; alignLeft: string; alignCenter: string; alignRight: string; sortUp: string; sortDown: string;
  delRow: string; delCol: string; copyTable: string; duplicateTable: string; tableToList: string; tableToNumbered: string; tableToTasks: string; tableToLines: string; calloutTypes: string;
  page: string; pickDate: string; dateLabel: string; insertDate: string;
  open: string; openNote: string; copyLink: string; highlightIn: string; removeHighlight: string; cut: string; copy: string; paste: string;
  toCallout: string; calloutType: string; removeCallout: string; selectAll: string; undo: string; redo: string; history: string; menu: string;
  create: string; missing: string; close: string; detected: string;
  default: string; yellow: string; orange: string; red: string; pink: string; purple: string; blue: string; green: string; gray: string; clearFormat: string;
}

export const DEFAULT_LABELS: EditorLabels = {
  live: "Live", source: "Source", preview: "Preview", modes: "View",
  bold: "Bold", italic: "Italic", strike: "Strikethrough", highlight: "Highlight", code: "Code", link: "Link",
  heading1: "Heading 1", heading2: "Heading 2", heading3: "Heading 3", paragraph: "Text",
  bulletList: "Bulleted list", orderedList: "Numbered list", taskList: "Task list", toggleTask: "Tick task", quote: "Quote", codeBlock: "Code block", table: "Table", rule: "Divider",
  picture: "Picture", find: "Find", save: "Save", task: "Done", placeholder: "Write, or press / for blocks", toolbar: "Formatting", format: "Format", insert: "Insert", heading: "Heading", list: "List", mode: "Mode", video: "Video", audio: "Audio", file: "File", diagram: "Diagram", taskState: "Task state", todo: "To do", codeNumbers: "Line numbers",
  pasteLink: "Link", pasteText: "Keep as text", pasteMenu: "Pasted address",
  turnInto: "Turn into", copyCode: "Copy code", copied: "Copied", codeLanguage: "Choose a language", addRow: "Add a row", addColumn: "Add a column",
  heading4: "Heading 4", callout: "Callout", mathBlock: "Math block", math: "Math", image: "Image", plainText: "text", resize: "Drag to resize", zoomPicture: "View full size", editPicture: "Edit its Markdown", duplicatePicture: "Duplicate", removePicture: "Remove from the note", replaceLink: "Replace…", zoomIn: "Zoom in", zoomOut: "Zoom out", fit: "Fit to view", actualSize: "Actual size", tableActions: "Table", moveTable: "Drag to move the table", moveBlock: "Drag to move this block", outline: "Outline", outlineOff: "Outline: off (click: on the left)", outlineLeft: "Outline: on the left (click: on the right)", outlineRight: "Outline: on the right (click: off)", noHeadings: "No headings", outlineResize: "Drag to change its height", missingEmbed: "“{name}” could not be found.", openEmbed: "Show the file", findField: "Find", replaceField: "Replace with", findNext: "Next (Enter)", findPrevious: "Previous (Shift+Enter)", matchCase: "Match case", regexp: "Regular expression", wholeWord: "Whole words", showReplace: "Replace", replaceOne: "Replace this one", replaceAll: "Replace all", findCount: "{n} of {m}", findNone: "No results",
  today: "Today", yesterday: "Yesterday", tomorrow: "Tomorrow", now: "Now",
  rowGroup: "Row", colGroup: "Column", alignGroup: "Align", sortGroup: "Sort", turnGroup: "Turn into", deleteTable: "Delete table",
  rowAbove: "Add row above", rowBelow: "Add row below", colBefore: "Add column before", colAfter: "Add column after", rowUp: "Move row up", rowDown: "Move row down",
  colLeft: "Move column left", colRight: "Move column right", dupRow: "Duplicate row", dupCol: "Duplicate column", alignLeft: "Align left", alignCenter: "Align centre",
  alignRight: "Align right", sortUp: "Sort column (A → Z)", sortDown: "Sort column (Z → A)", delRow: "Delete row", delCol: "Delete column", copyTable: "Copy table as Markdown",
  duplicateTable: "Duplicate table", tableToList: "Turn into bulleted list", tableToNumbered: "Turn into numbered list", tableToTasks: "Turn into task list", tableToLines: "Turn into text", calloutTypes: "Callout type",
  page: "Page", pickDate: "Date…", dateLabel: "Pick any date", insertDate: "Insert",
  open: "Open link", openNote: "Open note", copyLink: "Copy link", highlightIn: "Highlight:", removeHighlight: "Remove highlight", cut: "Cut", copy: "Copy", paste: "Paste",
  toCallout: "Turn into callout…", calloutType: "Change callout type…", removeCallout: "Remove callout", selectAll: "Select all", undo: "Undo", redo: "Redo", history: "Undo and redo", menu: "Edit",
  create: "Create note", missing: "No note is named “{name}” yet.", close: "Close", detected: "detected",
  default: "Default", yellow: "Yellow", orange: "Orange", red: "Red", pink: "Pink", purple: "Purple", blue: "Blue", green: "Green", gray: "Grey", clearFormat: "Clear formatting",
};

/** The callout types `> [!` offers (callouts.ts: one table for the editor), with what each is for. */
const CALLOUTS = CALLOUT_TYPES;
/** The languages a code block offers when the host gives none. */
const LANGUAGES = ["bash", "c", "cpp", "csharp", "css", "go", "html", "java", "javascript", "json", "kotlin", "markdown", "php", "python", "ruby", "rust", "sql", "swift", "typescript", "xml", "yaml"];

/**
 * What the editor does, by name: every edit made by a key or a button of its own (not the typing of words). With `runCommand` in the
 * options each goes to the host first (canvast runs its commands, ADR 0205, and they call `act` back); alone, the editor does it itself.
 */
export const EDITOR_ACTIONS = [
  "bold", "italic", "strike", "highlight", "code", "math", "link", "heading1", "heading2", "heading3", "heading4", "paragraph",
  "bulletList", "orderedList", "taskList", "toggleTask", "quote", "codeBlock", "table", "rule", "callout", "mathBlock",
  "comment", "clearFormat", "reflow", "moveLineUp", "moveLineDown", "undo", "redo", "save",
  "picture", "video", "audio", "file", "diagram", "replaceLink", "replaceNext", "replaceAll", "toggleTaskAt", "cells",
  "change", "moveBlock", "pictureWidth", "duplicatePicture", "removePicture", "copyCode",
] as const;
export type EditorAction = (typeof EDITOR_ACTIONS)[number];
/** What an action takes: where (`toggleTaskAt`: the task's place in the text), what (`cells`: what to do to a table's selected cells). */
export interface ActionOptions {
  at?: number;
  cells?: CellsAction;
  /** `change`, `moveBlock`, a picture's and a code block's: the part of the text it is about. */
  from?: number;
  to?: number;
  /** `change`: the words put in its place, and the undo step's name. */
  insert?: string;
  label?: string;
  /** `moveBlock`: whether the block is a list item. `pictureWidth`: its new width in pixels (none: its own). */
  item?: boolean;
  width?: number | null;
}

export interface EditorOptions {
  /** The element the editor fills. */
  parent: HTMLElement;
  /** The text to start with. */
  value?: string;
  /** Default `"live"`. */
  mode?: EditorMode;
  /** Plain text, not Markdown: no live or preview mode, no formatting. */
  plain?: boolean;
  host?: EditorHost;
  labels?: Partial<EditorLabels>;
  icons?: Partial<Record<IconName, string>>;
  /** Code cards show line numbers (one switch for every note on the page); told when the person switches it, to keep it. */
  codeNumbers?: boolean;
  onCodeNumbers?: (on: boolean) => void;
  /** Show the toolbar. Default true. */
  toolbar?: boolean;
  /** An element of the host's shown at the top of the note, above its first line, in every mode (a note's properties, as notes apps
   *  show them): it is the host's, the editor only places it. */
  top?: HTMLElement;
  /** The keys that switch modes (CodeMirror's names): live or preview (default Mod-e), the source or live (default Mod-Shift-e). */
  modeKeys?: { liveOrPreview?: string; source?: string };
  /** How the host's bindings of those keys read, for the toolbar's tooltips ("Ctrl+E"). */
  keyNames?: { liveOrPreview?: string; source?: string };
  /** A modal editor's keys: Vim's (`@replit/codemirror-vim`) or Helix's (`codemirror-helix`), with their mode shown under the note and
   *  :w (save), :q (`onQuit`), :wq and :x. Escape is then the editor's: the editor's root carries `data-keys` so a host leaves it alone.
   *  Default: the usual keys. */
  keys?: "vim" | "helix";
  /** :q, or :wq and :x (`save`): the host closes the note, saving it first for `save`. */
  onQuit?(save: boolean): void;
  /** Behaviours turned off by their id (behaviors/index.ts): every one is on unless set to false here. */
  behaviors?: Partial<Record<BehaviorId, boolean>>;
  /** A sign typed over selected words goes round them (`*`, `` ` ``, brackets, quotes). Default true. */
  wrapSelection?: boolean;
  /** Add the stylesheet to the page (once). Default true; else include `EDITOR_CSS` yourself. */
  injectStyles?: boolean;
  /** The text changed (typed, pasted, undone, a box ticked). */
  onChange?(value: string): void;
  /** The person switched the mode. */
  onMode?(mode: EditorMode): void;
  /** Every action of the editor's keys, buttons and drags, to the host's commands: whether it ran (the host calls `act` back). */
  runCommand?(action: EditorAction, options?: ActionOptions): boolean;
  /** The text was changed, how (CodeMirror's user event: `input.type` is typing): for a host that checks every change is a command's. */
  onEdit?(userEvent: string | undefined): void;
  /** Where the note's outline floats at first ("off": not shown), and where the person put it (to keep it from note to note). */
  outline?: OutlineSide;
  onOutline?(side: OutlineSide): void;
}

export interface MarkdownEditor {
  readonly el: HTMLElement;
  readonly view: EditorView;
  /** The text now. */
  readonly value: string;
  /** Replace the whole text (not an undo step when `fresh`: a file loaded again). Fires no `onChange`. */
  setValue(text: string, fresh?: boolean): void;
  readonly mode: EditorMode;
  setMode(mode: EditorMode): void;
  /** Run a format or insert command; whether it did something. */
  run(name: FormatName): boolean;
  /** Do one of the editor's actions (what `runCommand` sends to the host), on the table cell being written in or the note; one that asks
   *  the person first (a picture chosen) gives a promise, kept until it is done. */
  act(action: EditorAction, options?: ActionOptions): boolean | Promise<boolean>;
  /** Put Markdown in at the cursor (replacing the selection). */
  insert(markdown: string): void;
  /** The selected text, as written. */
  selection(): string;
  /** Put the cursor just after the first place `text` is written, in view (a footnote's definition from an outline). */
  reveal(text: string): boolean;
  /** Whether all of the text is selected. */
  allSelected(): boolean;
  /** Open the find bar (not in preview mode). */
  find(): void;
  /** Undo or redo a step of the text (the keys do it in the text; this is for the host, when the focus is elsewhere in it). */
  undo(): boolean;
  redo(): boolean;
  /** Ask the host for its pictures again (one may have arrived). */
  refresh(): void;
  focus(): void;
  destroy(): void;
}

/** The commands of each toolbar group, in order. */
type ToolName = FormatName & IconName;
/** On the bar itself; the rest of the formats and every block are in its Format and Insert lists (a quiet bar). */
const BAR_FORMATS: ToolName[] = ["bold", "italic"];
const MORE_FORMATS: ToolName[] = ["strike", "highlight", "code", "link"];
const HEADINGS: ToolName[] = ["heading1", "heading2", "heading3"];
const LISTS: ToolName[] = ["bulletList", "orderedList", "taskList"];
const BLOCKS: ToolName[] = ["quote", "callout", "codeBlock", "mathBlock", "table", "rule"];

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const isMac = typeof navigator !== "undefined" && /Mac|iP(hone|ad)/.test(navigator.platform);

/** Make an editor in `opts.parent`. */
/** What Vim's :w, :q, :wq and :x do in each editor (Vim's ex commands are global: each finds its editor by its view). */
const vimQuit = new WeakMap<EditorView, (what: "write" | "quit" | "wq") => void>();
let vimExDefined = false;
function defineVimEx(): void {
  if (vimExDefined) return;
  vimExDefined = true;
  const on = (what: "write" | "quit" | "wq") => (cm: { cm6?: EditorView }): void => void (cm.cm6 && vimQuit.get(cm.cm6)?.(what));
  Vim.defineEx("write", "w", on("write"));
  Vim.defineEx("quit", "q", on("quit"));
  Vim.defineEx("wq", "wq", on("wq"));
  Vim.defineEx("xit", "x", on("wq"));
}

export function createMarkdownEditor(opts: EditorOptions): MarkdownEditor {
  if (opts.injectStyles !== false) injectStyles(opts.parent.ownerDocument);
  const host: EditorHost = opts.host ?? {};
  if (host.menu) setMenuHost(host.menu);
  const labels: EditorLabels = { ...DEFAULT_LABELS, ...opts.labels };
  const icons = { ...DEFAULT_ICONS, ...opts.icons };
  const plain = !!opts.plain;
  if (opts.codeNumbers !== undefined) setCodeNumbers(opts.codeNumbers);
  /** Whether a behaviour is on (all are, unless the options turn one off; Auto-surround also follows `wrapSelection`). */
  const on = (id: BehaviorId): boolean => opts.behaviors?.[id] !== false && (id !== "wrap-selection" || opts.wrapSelection !== false);
  // (a plain text file has two modes: Preview, which it opens in, and Source; Live is Markdown's)
  let mode: EditorMode = plain ? (opts.mode === "source" ? "source" : "preview") : (opts.mode ?? "live");
  let silent = false;

  const el = document.createElement("div");
  el.className = `me${plain ? " me-plain" : ""}`;
  const bar = document.createElement("div");
  bar.className = "me-toolbar";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", labels.toolbar);
  const body = document.createElement("div");
  body.className = "me-body";
  const findWords: FindWords = { find: labels.findField, replace: labels.replaceField, next: labels.findNext, previous: labels.findPrevious, matchCase: labels.matchCase, regexp: labels.regexp, wholeWord: labels.wholeWord, showReplace: labels.showReplace, replaceOne: labels.replaceOne, replaceAll: labels.replaceAll, close: labels.close, count: labels.findCount, none: labels.findNone };
  const preview = document.createElement("div");
  preview.className = "me-preview";
  preview.hidden = true;
  preview.tabIndex = -1;
  footnoteHover(preview); // (focusable: in preview mode the note's keys are pressed there)
  const page = document.createElement("div");
  page.className = "me-page me-doc";
  preview.append(page);
  // Find in the preview's page (Ctrl+F there): the note's query, kept for when writing again
  const pageFind = previewFind(page, findWords, () => getSearchQuery(view.state), (q) => view.dispatch({ effects: setSearchQuery.of(new SearchQuery(q)) }));
  if (opts.toolbar !== false) el.append(bar);
  el.append(body);
  opts.parent.append(el);

  const liveLayer = new Compartment();
  /** Line numbers: a plain text file always, a note in source mode (its words as written, line by line). */
  const gutterLayer = new Compartment();
  const gutterExt = (): Extension => (plain || mode === "source" ? [lineNumbers(), highlightActiveLineGutter()] : []);
  const lightboxWords = { close: labels.close, zoomIn: labels.zoomIn, zoomOut: labels.zoomOut, fit: labels.fit, actualSize: labels.actualSize };
  /** What live mode draws with (the note's and its tables' cells alike). */
  const liveCtx: LiveContext = {
    runCommand: (a, o) => runCommand(a, o),
    ...(host.media ? { media: host.media.bind(host) } : {}),
    ...(host.wikiExists ? { exists: host.wikiExists.bind(host) } : {}),
    ...(host.renderMath ? { renderMath: host.renderMath.bind(host) } : {}),
    ...(host.player ? { player: host.player.bind(host) } : {}),
    wrapSelection: opts.wrapSelection !== false,
    cellEditor: (parent: HTMLElement, text: string, events: CellEvents) => cellEditor(parent, text, events),
    ...(host.renderDiagram ? { renderDiagram: host.renderDiagram.bind(host) } : {}),
    taskLabel: labels.task, copyLabel: labels.copyCode, codeNumbersLabel: labels.codeNumbers, ...(opts.onCodeNumbers ? { onCodeNumbers: opts.onCodeNumbers } : {}), copiedLabel: labels.copied, languageLabel: labels.codeLanguage, addRowLabel: labels.addRow, addColumnLabel: labels.addColumn,
    tableLabel: labels.tableActions, moveTableLabel: labels.moveTable, languages: host.languages ?? LANGUAGES, resizeLabel: labels.resize, missingLabel: labels.missingEmbed, ...(host.open ? { openMedia: (link: string, embed: boolean) => host.open!({ link, wiki: embed, media: true }) } : {}), ...(host.pictureAction ? { pictureAction: host.pictureAction } : {}), pictureWords: { open: labels.openEmbed, duplicate: labels.duplicatePicture, remove: labels.removePicture, replace: labels.replaceLink }, ...(host.chooseItem ? { replaceAt: (v: EditorView, pos: number) => void replaceLinkAt(v, pos, (k) => host.chooseItem!(k)) } : {}), zoomLabel: labels.zoomPicture, editPictureLabel: labels.editPicture, lightboxWords, diagramLabel: labels.diagram, plainLabel: labels.plainText, detectedLabel: labels.detected,
    tableWords: { rowGroup: labels.rowGroup, colGroup: labels.colGroup, alignGroup: labels.alignGroup, sortGroup: labels.sortGroup, turnGroup: labels.turnGroup, deleteTable: labels.deleteTable, rowAbove: labels.rowAbove, rowBelow: labels.rowBelow, colBefore: labels.colBefore, colAfter: labels.colAfter, rowUp: labels.rowUp, rowDown: labels.rowDown, colLeft: labels.colLeft, colRight: labels.colRight, dupRow: labels.dupRow, dupCol: labels.dupCol, alignLeft: labels.alignLeft, alignCenter: labels.alignCenter, alignRight: labels.alignRight, sortUp: labels.sortUp, sortDown: labels.sortDown, delRow: labels.delRow, delCol: labels.delCol, copy: labels.copyTable, duplicate: labels.duplicateTable, toList: labels.tableToList, toNumbered: labels.tableToNumbered, toTasks: labels.tableToTasks, toLines: labels.tableToLines },
  };
  const liveExt = (): Extension => (mode === "live" ? [livePreview(liveCtx), on("block-drag") ? blockHandle(labels.moveBlock, (a, o) => runCommand(a, o)) : []] : []);

  // `[[` → links, `#` → tags, `/` at a line's start or after a space → blocks.
  const complete = async (cx: CompletionContext): Promise<CompletionResult | null> => {
    const wiki = cx.matchBefore(/!?\[\[[^\[\]\n|]*$/);
    if (wiki && host.links) {
      const open = wiki.text.indexOf("[[") + 2;
      const list = await host.links();
      // (matched by what the name contains, as notes apps do: \`[[.png\` lists the pictures; names starting with it first, then the rest)
      const q = wiki.text.slice(open).toLowerCase();
      const hits = q ? list.filter((l) => l.target.toLowerCase().includes(q) || (l.label ?? "").toLowerCase().includes(q)) : list;
      const starts = (l: (typeof list)[number]): number => (l.target.toLowerCase().startsWith(q) || (l.label ?? "").toLowerCase().startsWith(q) ? 0 : 1);
      return {
        from: wiki.from + open,
        filter: false,
        options: [...hits].sort((x, y) => starts(x) - starts(y)).slice(0, 200).map((l): Completion => ({ label: l.target, displayLabel: l.label ?? l.target, ...(l.detail ? { detail: l.detail } : {}), apply: (view, _c, from, to) => {
          const close = view.state.sliceDoc(to, to + 2) === "]]" ? "" : "]]";
          view.dispatch({ changes: { from, to, insert: `${l.target}${close}` }, selection: { anchor: from + l.target.length + 2 }, userEvent: "input.complete" });
        } })),
      };
    }
    const tag = cx.matchBefore(/(?:^|[\s(])#[\p{L}\p{N}_\-/]*$/u);
    if (tag && host.tags && !inCode(cx)) {
      const at = tag.text.indexOf("#");
      const list = await host.tags();
      return { from: tag.from + at + 1, options: list.map((t) => ({ label: t.replace(/\s+/g, "-"), type: "keyword" })), validFor: /^[\p{L}\p{N}_\-/]*$/u };
    }
    // `> [!` in a quote: the callout types.
    const callout = cx.matchBefore(/^\s*>\s?\[!\w*$/);
    if (callout) {
      const at = callout.text.indexOf("[!") + 2;
      return {
        from: callout.from + at,
        options: CALLOUTS.map(([type, what]): Completion => ({ label: type, displayLabel: type.charAt(0).toUpperCase() + type.slice(1), detail: what, type: "keyword", apply: (view, _c, from, to) => {
          const close = view.state.sliceDoc(to, to + 1) === "]" ? 1 : 0;
          view.dispatch({ changes: { from, to: to + close, insert: `${type}] ` }, selection: { anchor: from + type.length + 2 }, userEvent: "input.complete" });
        } })),
        validFor: /^\w*$/,
      };
    }
    // `@`: today's date, yesterday's, tomorrow's, the time now.
    const date = cx.matchBefore(/(?:^|[\s([{}])@[^\s@]*$/);
    if (date && !inCode(cx)) {
      const at = date.text.lastIndexOf("@");
      const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const day = (n: number): Date => new Date(Date.now() + n * 86_400_000);
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      const rows: Array<[string, string, string]> = [[labels.today, iso(day(0)), "today"], [labels.yesterday, iso(day(-1)), "yesterday"], [labels.tomorrow, iso(day(1)), "tomorrow"], [labels.now, time, "now time"], [labels.pickDate, labels.dateLabel, "date pick any"]];
      const query = date.text.slice(at + 1).toLowerCase();
      const options = rows.filter(([l, v, k]) => !query || `${l} ${v} ${k}`.toLowerCase().includes(query)).map(([l, v]): Completion => ({ label: l, detail: v, type: "text", apply: (view, _c, _from, to) => {
        const from = date.from + at;
        if (l === labels.pickDate) return void (view.dispatch({ changes: { from, to }, selection: { anchor: from }, userEvent: "input.complete" }), pickDate(view, from));
        view.dispatch({ changes: { from, to, insert: v }, selection: { anchor: from + v.length }, userEvent: "input.complete" });
      } }));
      if (options.length) return { from: date.from + at + 1, options, filter: false };
    }
    // `/` at a line's start or after a space: blocks, then the host's rows (templates, a picture of its library).
    const slash = cx.matchBefore(/(?:^|\s)\/[^\s]*$/);
    if (slash && !inCode(cx)) {
      const at = slash.text.indexOf("/");
      const start = slash.from + at;
      const block = (label: string, detail: string, insert: string, back = 0, keywords = "", boost = 0, pad = false): Completion => ({
        label: keywords ? `${label} ${keywords}` : label, displayLabel: label, detail, type: "text", ...(boost ? { boost } : {}),
        apply: (view, _c, _from, to) => {
          // (a table stands apart from the words round it, as a table must)
          const before = pad && view.state.sliceDoc(view.state.doc.lineAt(start).from, start).trim() ? "\n\n" : pad && view.state.doc.lineAt(start).number > 1 && view.state.doc.line(view.state.doc.lineAt(start).number - 1).text.trim() ? "\n" : "";
          const after = pad && view.state.sliceDoc(to, view.state.doc.lineAt(to).to).trim() ? "\n\n" : pad ? "\n" : "";
          const text = before + insert + after;
          view.dispatch({ changes: { from: start, to, insert: text }, selection: { anchor: start + text.length - back - (pad ? 0 : 0) }, userEvent: "input.complete" });
        },
      });
      const own: Completion[] = [
        block(labels.heading1, "#", "# "), block(labels.heading2, "##", "## "), block(labels.heading3, "###", "### "), block(labels.heading4, "####", "#### "),
        block(labels.taskList, "[ ]", "- [ ] ", 0, "todo to-do checkbox check task list", 99),
        block(labels.bulletList, "-", "- "), block(labels.orderedList, "1.", "1. "), block(labels.quote, ">", "> "),
        block(labels.codeBlock, "```", "```\n\n```", 4), block(labels.rule, "---", "---\n"),
        block(labels.table, "|", "| Column 1 | Column 2 |\n| --- | --- |\n|  |  |", 0, "", 0, true),
        block(labels.mathBlock, "$$", "$$\n\n$$", 3), block(labels.callout, ">", "> [!note]\n> "),
        block(labels.link, "[]", "[]()", 3), block(labels.image, "![]", "![]()", 3),
      ];
      if (host.newNote) own.push({ label: `${labels.page} new note`, displayLabel: labels.page, detail: "new note", type: "text", apply: (view, _c, _from, to) => {
        view.dispatch({ changes: { from: start, to }, userEvent: "input.complete" });
        host.newNote!();
      } });
      if (host.choosePicture) own.push({ label: labels.picture, detail: "", type: "text", apply: (view, _c, _from, to) => {
        view.dispatch({ changes: { from: start, to }, userEvent: "input.complete" });
        runCommand("picture");
      } });
      if (host.chooseItem) for (const k of ["video", "audio", "file"] as const) own.push({ label: labels[k], detail: "", type: "text", apply: (view, _c, _from, to) => {
        view.dispatch({ changes: { from: start, to }, userEvent: "input.complete" });
        runCommand(k);
      } });
      own.push({ label: labels.diagram, detail: "```mermaid", type: "text", apply: (view, _c, _from, to) => {
        view.dispatch({ changes: { from: start, to }, userEvent: "input.complete" });
        runCommand("diagram");
      } });
      const extra = host.slash ? await host.slash() : [];
      for (const item of extra) own.push({ label: item.label, ...(item.detail ? { detail: item.detail } : {}), type: "text", apply: (view, _c, _from, to) => {
        view.dispatch({ changes: { from: start, to }, userEvent: "input.complete" });
        void item.pick(self);
      } });
      return { from: start + 1, options: own, validFor: /^[^\s]*$/ };
    }
    return null;
  };
  const inCode = (cx: CompletionContext): boolean => {
    for (let n: ReturnType<typeof syntaxTree>["topNode"] | null = syntaxTree(cx.state).resolveInner(cx.pos, -1); n; n = n.parent) if (/Code/.test(n.name)) return true;
    return false;
  };

  // (undo, redo and moving a line: the note's own, as its commands, before CodeMirror's keys for them; a table cell keeps its own)
  const historyKeys = [
    { key: "Mod-z", run: (v: EditorView) => runCommand("undo", undefined, v) },
    { key: "Mod-y", mac: "Mod-Shift-z", run: (v: EditorView) => runCommand("redo", undefined, v) },
    { key: "Shift-Mod-z", run: (v: EditorView) => runCommand("redo", undefined, v) },
    { key: "Alt-ArrowUp", run: (v: EditorView) => runCommand("moveLineUp", undefined, v) },
    { key: "Alt-ArrowDown", run: (v: EditorView) => runCommand("moveLineDown", undefined, v) },
  ];
  // (each key runs its action as a command: runCommand; what only moves, folds or opens a list is marked view-state)
  const formatKeys = [
    { key: "Mod-b", run: (v: EditorView) => runCommand("bold", undefined, v) },
    { key: "Mod-/", run: (v: EditorView) => runCommand("comment", undefined, v) },
    { key: "Mod-i", run: (v: EditorView) => runCommand("italic", undefined, v) },
    { key: "Shift-Mod-s", run: (v: EditorView) => runCommand("strike", undefined, v) },
    { key: "Shift-Mod-h", run: (v: EditorView) => runCommand("highlight", undefined, v) },
    { key: "Shift-Mod-m", run: (v: EditorView) => runCommand("math", undefined, v) },
    { key: "Mod-k", run: (v: EditorView) => runCommand("link", undefined, v) },
    ...(on("task-toggle") ? [{ key: "Mod-l", run: (v: EditorView) => runCommand("toggleTask", undefined, v) }] : []),
    // view-state: (the cursor steps over the marks)
    ...(on("marker-hop") ? [{ key: "Alt-]", mac: "Ctrl-.", run: hopMarker(1) }, { key: "Alt-[", mac: "Ctrl-,", run: hopMarker(-1) }] : []),
    // view-state: (a fold: what is shown)
    { key: "Mod-Alt-f", run: foldAtCursor(true) },
    // view-state: (a fold: what is shown)
    { key: "Mod-Alt-u", run: foldAtCursor(false) },
    ...(on("reflow") ? [{ key: "Alt-q", mac: "Ctrl-q", run: (v: EditorView) => runCommand("reflow", undefined, v) }] : []),
    // view-state: (opens the link's popover)
    { key: "Shift-Mod-k", run: () => popover?.atCursor() ?? false },
    // view-state: (opens the right-click menu: each of its rows is a command)
    { key: "Shift-F10", run: (v: EditorView) => (menuAtCursor(v), true) },
    // view-state: (opens the right-click menu: each of its rows is a command)
    { key: "ContextMenu", run: (v: EditorView) => (menuAtCursor(v), true) },
  ];
  const appKeys = keymap.of([
    { key: "Mod-s", preventDefault: true, run: (v: EditorView) => runCommand("save", undefined, v) },
    // (live editing and preview, one then the other; the source, or back to live: as notes apps switch them; a host may rebind them)
    // view-state: (the mode: how the note is shown)
    { key: opts.modeKeys?.liveOrPreview ?? "Mod-e", preventDefault: true, run: () => (setModeBy(mode === "preview" ? (plain ? "source" : "live") : "preview"), true) },
    // view-state: (the mode: how the note is shown)
    { key: opts.modeKeys?.source ?? "Mod-Shift-e", preventDefault: true, run: () => (plain ? false : (setModeBy(mode === "source" ? "live" : "source"), true)) },
    // view-state: (the mode: how the note is shown)
    { key: "Mod-4", preventDefault: true, run: () => (plain ? false : (setModeBy("live"), true)) },
    // view-state: (the mode: how the note is shown)
    { key: "Mod-5", preventDefault: true, run: () => (setModeBy("source"), true) },
    // view-state: (the mode: how the note is shown)
    { key: "Mod-6", preventDefault: true, run: () => (setModeBy("preview"), true) },
  ]);

  /**
   * How the editor reads, looks and acts: keys, behaviours, the format bar, completion, pastes, links. The note and each table cell it is
   * editing are built from this one list, so whatever the note does a cell does too; a cell leaves out only what has no meaning on a cell's
   * one line (its own history, search, folds, the drawing of blocks) and the right-click menu, which is the table's there.
   */
  const editorSetup = (cell: boolean): Extension[] => {
    const out: Extension[] = [
      drawSelection(),
      EditorView.theme(CM_THEME),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ spellcheck: "true", autocorrect: "on", autocapitalize: "sentences" }),
      // (a cell's own editor brings only its cell into view, the least scroll that shows it: never the note's scroll moved by the cell's
      // measure of itself, which jumped the note when a format or a menu choice was applied in a cell)
      ...(cell ? [EditorView.scrollHandler.of((v) => (v.dom.closest("td, th")?.scrollIntoView({ block: "nearest", inline: "nearest" }), true))] : []),
      appKeys,
      keymap.of([...(plain ? [] : formatKeys), ...(cell ? [] : searchKeymap), ...(cell ? [] : historyKeys), ...historyKeymap, ...defaultKeymap, ...(cell ? [] : [indentWithTab])]),
      ...behaviorExtensions(on, plain, (a) => runCommand(a)),
      ...(on("paste-rules") ? [pasteRules(host, plain, { link: labels.pasteLink, text: labels.pasteText, menu: labels.pasteMenu })] : []),
      ...(on("link-follow") ? [linkFollow((t) => (host.open ? (host.open(followed(t)), true) : false), () => mode === "live")] : []),
    ];
    // shortcut: no Vim or Helix keys in a table cell (its Escape and Enter move between cells); give cells the modes if their users ask.
    if (opts.keys && !plain && !cell) {
      const quit = (what: "write" | "quit" | "wq"): void => void (what === "write" ? runCommand("save") : opts.onQuit?.(what === "wq"));
      out.unshift(
        // (a key the modal editor acts on in the words is typing, whatever it changes: an undo, an indent, a line deleted; marked for onEdit)
        Prec.highest(EditorView.domEventHandlers({ keydown: () => void ((modalKey = true), window.setTimeout(() => (modalKey = false))) })),
        EditorView.editorAttributes.of({ "data-keys": opts.keys }),
        ...(opts.keys === "vim"
          ? [Prec.highest(vim({ status: true }))]
          : [Prec.highest(helix()), helixCommands.of([
              { name: "write", aliases: ["w"], help: "Save the note", handler: () => quit("write") },
              { name: "quit", aliases: ["q"], help: "Close the note", handler: () => quit("quit") },
              { name: "write-quit", aliases: ["wq", "x"], help: "Save the note and close it", handler: () => quit("wq") },
            ])]),
      );
      if (opts.keys === "vim") defineVimEx();
    }
    if (!plain) {
      out.push(markdown({ base: markdownLanguage, extensions: EXTENSIONS, addKeymap: !cell }), markdownLook, selectionBar({ icons, labels: labels as unknown as Record<string, string>, runCommand: (a) => runCommand(a), ...(cell ? { turnInto: CELL_BLOCKS } : {}), ...(host.chooseItem ? { replace: (v: EditorView, pos: number) => void replaceLinkAt(v, pos, (k) => host.chooseItem!(k)) } : {}) }), autocompletion({ override: [complete], icons: false, activateOnTyping: true }));
      if (host.codeSpans) out.push(codeColours(host.codeSpans));
      // (pictures: in a table cell's editor too, so a picture in a cell is selected, sized and opened as in the note)
      if (on("picture-select")) out.push(pictureSelect(lightboxWords, () => mode === "live", (p, width) => void runCommand("pictureWidth", { from: p.from, to: p.to, width })));
    }
    return out;
  };
  /** A key of Vim or Helix is being handled now (its edits are typing: onEdit). */
  let modalKey = false;
  /** The note's outline (outline.ts): made with the view, below. */
  let outline: Outline | null = null;
  let outlineTimer = 0;
  const outlineSoon = (): void => void (outline?.side !== "off" && (window.clearTimeout(outlineTimer), (outlineTimer = window.setTimeout(() => outline?.update(), 120))));
  const extensions: Extension[] = [
    history(),
    search({ top: true, createPanel: findBar(findWords, (a) => runCommand(a)) }),
    placeholderExt(labels.placeholder),
    EditorView.updateListener.of((u) => {
      if (u.docChanged && !silent) opts.onChange?.(u.state.sliceDoc());
      if (u.docChanged && !silent) for (const tr of u.transactions) if (tr.docChanged) opts.onEdit?.(modalKey ? "input.modal" : tr.annotation(Transaction.userEvent));
      // (the outline follows the headings and the cursor; its place follows the find bar and the editor's size)
      if (u.docChanged || u.selectionSet) outlineSoon();
      if (u.geometryChanged) outline?.place();
      // (preview shows the text as it is now, whatever changed it: undo, redo, a box ticked, a state chosen, a save from elsewhere)
      if (u.docChanged && mode === "preview") previewSoon();
    }),
    ...editorSetup(false),
    EditorView.domEventHandlers({
      contextmenu: (e, v) => {
        if (plain) return false;
        e.preventDefault();
        // (a right click outside the selection moves the cursor there first, as an editor does)
        const pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
        const sel = v.state.selection.main;
        if (pos !== null && (pos < sel.from || pos > sel.to)) v.dispatch({ selection: { anchor: pos } });
        openContextMenu(v, { x: e.clientX, y: e.clientY }, menuWords, CALLOUTS.map(([t]) => t), (link, wiki) => host.open?.({ link, wiki, media: false }), host.chooseItem ? (pos) => void replaceLinkAt(v, pos, (k) => host.chooseItem!(k)) : undefined);
        return true;
      },
    }),
  ];
  // (the line the cursor is in, tinted while the note has the focus: where you are, as the first notes editor showed it; not on hover)
  if (!plain) extensions.push(folding, liveLayer.of(liveExt()), highlightActiveLine());
  extensions.push(gutterLayer.of(gutterExt()));
  if (opts.top) extensions.push(topBlock(opts.top));

  /** The table cell being edited, if any: the toolbar's formats act on it. */
  let activeCell: EditorView | null = null;
  /**
   * A table cell's editor: a window onto the cell's text in the note. It is built from the note's own setup (above), and every change in it
   * is written straight into the note at the cell's place, so there is one document and one history: Ctrl+Z in a cell is the note's undo.
   * Only moving is the table's: Tab and Shift+Tab to the next or previous cell, Enter down a row, Escape out; Shift+Enter a line break.
   */
  const cellEditor = (parent: HTMLElement, text: string, events: CellEvents): CellEditor => {
    let syncing = false;
    const cellView: EditorView = new EditorView({
      parent,
      state: EditorState.create({
        doc: text,
        extensions: [
          Prec.highest(keymap.of([
            // typing: (Tab and Shift+Tab: the next or previous cell)
            { key: "Tab", run: () => (events.move("next"), true) },
            // typing: (Tab and Shift+Tab: the next or previous cell)
            { key: "Shift-Tab", run: () => (events.move("prev"), true) },
            // (Enter on a list's line adds the next item, as in the note; elsewhere it goes down a row. Shift+Enter: a new line in the cell)
            // (with suggestions open, Enter and Escape are theirs: a [[ link chosen, or the list closed)
            // typing: (Enter: a row down, or the next item of a list)
            { key: "Enter", run: (v) => (completionStatus(v.state) === "active" || CELL_LIST.test(v.state.doc.lineAt(v.state.selection.main.head).text) ? false : (events.move("down"), true)) },
            // typing: (a new line in the cell)
            { key: "Shift-Enter", run: (v) => (v.dispatch(v.state.replaceSelection("\n"), { scrollIntoView: true, userEvent: "input" }), true) },
            // view-state: (Escape: out of the cell)
            { key: "Escape", run: (v) => (completionStatus(v.state) ? false : (events.move("out"), true)) },
            { key: "Mod-z", preventDefault: true, run: (v) => (runCommand("undo", undefined, v), true) },
            { key: "Mod-y", preventDefault: true, run: (v) => (runCommand("redo", undefined, v), true) },
            { key: "Mod-Shift-z", preventDefault: true, run: (v) => (runCommand("redo", undefined, v), true) },
          ])),
          ...editorSetup(true),
          mode === "live" ? livePreview({ ...liveCtx, inline: true }) : [],
          EditorView.theme({ ".cm-content": { padding: "0", maxWidth: "none" }, ".cm-scroller": { padding: "0" }, "&": { background: "transparent" } }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !syncing) events.change(u.state.doc.toString(), u.transactions.map((t) => t.annotation(Transaction.userEvent)).find(Boolean) ?? "input");
            if (u.focusChanged) activeCell = u.view.hasFocus ? u.view : activeCell === u.view ? null : activeCell;
          }),
          EditorView.domEventHandlers({ blur: () => void setTimeout(() => !cellView.dom.isConnected || cellView.hasFocus || events.blur()) }),
        ],
      }),
    });
    let anchor = 0;
    return {
      focus(at) {
        cellView.focus();
        const pos = at ? cellView.posAtCoords(at) : null;
        anchor = pos ?? cellView.state.doc.length;
        cellView.dispatch({ selection: { anchor } });
      },
      extend(to) {
        const head = cellView.posAtCoords(to);
        if (head !== null) cellView.dispatch({ selection: { anchor, head } });
      },
      text: () => cellView.state.doc.toString(),
      refocus: () => cellView.focus(),
      setText(next) {
        // (the note changed under the cell, an undo or another view: the smallest change, the cursor kept where it can be)
        const cur = cellView.state.doc.toString();
        if (cur === next) return;
        let a = 0;
        while (a < cur.length && a < next.length && cur[a] === next[a]) a++;
        let b = 0;
        while (b < cur.length - a && b < next.length - a && cur[cur.length - 1 - b] === next[next.length - 1 - b]) b++;
        syncing = true;
        try {
          cellView.dispatch({ changes: { from: a, to: cur.length - b, insert: next.slice(a, next.length - b) } });
        } finally {
          syncing = false;
        }
      },
      destroy() {
        if (activeCell === cellView) activeCell = null;
        cellView.destroy();
      },
    };
  };
  // (a file's own line ends are kept: one written with CR LF throughout is saved so)
  const lineEnds = (text: string): Extension => (/\r\n/.test(text) && !/(^|[^\r])\n/.test(text) ? EditorState.lineSeparator.of("\r\n") : []);
  const stateOf = (text: string): EditorState => EditorState.create({ doc: text, extensions: [extensions, lineEnds(text)] });
  const view = new EditorView({ state: stateOf(opts.value ?? ""), parent: body });
  if (opts.keys === "vim") vimQuit.set(view, (what) => void (what === "write" ? runCommand("save", undefined, view) : opts.onQuit?.(what === "wq")));
  if (!plain) initialFolds(view);
  outline = plain ? null : mountOutline(body, view, { previewing: () => mode === "preview", page, labels: { outline: labels.outline, noHeadings: labels.noHeadings, resize: labels.outlineResize } });
  outline?.set(opts.outline ?? "off");
  // The link popover: a wiki link's note in a small editor, to read and write in.
  const popover = !plain && host.linkTarget
    ? linkPopover(view, {
        find: (t) => host.linkTarget!(t),
        ...(host.createNote ? { create: (t: string) => host.createNote!(t) } : {}),
        open: (t) => host.open?.({ link: t, wiki: true, media: false }),
        editor: (parent, text, onChange) => {
          const mini = createMarkdownEditor({ parent, value: text, mode: "live", toolbar: false, host: { ...host, linkTarget: undefined as never, save: undefined as never }, labels, icons, onChange });
          return { focus: () => mini.focus(), destroy: () => mini.destroy() };
        },
        words: { open: labels.openNote, create: labels.create, missing: labels.missing, close: labels.close },
      })
    : null;
  body.append(preview);

  const followed = (t: HTMLElement): FollowedLink => {
    if (t.hasAttribute("data-wiki")) return { link: t.getAttribute("data-wiki")!, wiki: true, media: false };
    if (t.hasAttribute("data-embed")) return { link: t.getAttribute("data-embed")!, wiki: true, media: true };
    if (t.hasAttribute("data-src")) return { link: t.getAttribute("data-src")!, wiki: false, media: true };
    return { link: t.getAttribute("data-href") ?? t.getAttribute("href") ?? "", wiki: false, media: false };
  };

  const insertAt = (v: EditorView, md: string): void => {
    v.dispatch(v.state.replaceSelection(md), { scrollIntoView: true, userEvent: "input.paste" });
  };
  const menuWords = {
    open: labels.open, openNote: labels.openNote, copyLink: labels.copyLink, highlight: labels.highlight, highlightIn: labels.highlightIn, removeHighlight: labels.removeHighlight,
    cut: labels.cut, copy: labels.copy, paste: labels.paste, toCallout: labels.toCallout, calloutType: labels.calloutType, removeCallout: labels.removeCallout,
    selectAll: labels.selectAll, undo: labels.undo, redo: labels.redo, menu: labels.menu, clearFormat: labels.clearFormat, taskState: labels.taskState, todo: labels.todo, done: labels.task, replaceLink: labels.replaceLink,
    colours: Object.fromEntries(HIGHLIGHTS.map((c) => [c, labels[c]])),
  };
  /** The right-click menu opened from the keyboard, at the cursor. */
  const menuAtCursor = (v: EditorView): void => {
    const r = v.coordsAtPos(v.state.selection.main.head);
    openContextMenu(v, { x: r?.left ?? 0, y: r?.bottom ?? 0 }, menuWords, CALLOUTS.map(([t]) => t), (link, wiki) => host.open?.({ link, wiki, media: false }), host.chooseItem ? (pos) => void replaceLinkAt(v, pos, (k) => host.chooseItem!(k)) : undefined);
  };
  /** `@` → Date…: a date chosen in a small calendar, written where the `@` was. */
  const pickDate = (v: EditorView, at: number): void => {
    const r = v.coordsAtPos(at);
    const box = document.createElement("div");
    box.className = "me-pop me-date";
    box.style.left = `${r?.left ?? 0}px`;
    box.style.top = `${(r?.bottom ?? 0) + 4}px`;
    const input = document.createElement("input");
    input.type = "date";
    input.setAttribute("aria-label", labels.dateLabel);
    input.value = new Date().toISOString().slice(0, 10);
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "me-pop-item";
    ok.textContent = labels.insertDate;
    const done = (put: boolean): void => {
      if (put && input.value) v.dispatch({ changes: { from: Math.min(at, v.state.doc.length), insert: input.value }, selection: { anchor: Math.min(at, v.state.doc.length) + input.value.length } });
      box.remove();
      v.focus();
    };
    // view-state: (the @ date's own Insert: it ends the completion being typed, written as the typing is, as a [[ link chosen is)
    ok.addEventListener("click", () => done(true));
    // typing: (Enter and Escape of the @ date's box, as its Insert)
    input.addEventListener("keydown", (e) => (e.key === "Enter" ? (e.preventDefault(), done(true)) : e.key === "Escape" ? (e.preventDefault(), done(false)) : undefined));
    box.append(input, ok);
    document.body.append(box);
    input.focus({ preventScroll: true }); // (in a box over the words: the note never scrolls for it)
  };
  const pickPicture = async (): Promise<void> => {
    const md = await host.choosePicture?.();
    if (md) insertBlockMarkdown(view, md);
  };
  /** A video or sound as a block to play; a file as a link where the cursor is. */
  const pickItem = async (kind: "video" | "audio" | "file"): Promise<void> => {
    const md = await host.chooseItem?.(kind);
    if (!md) return;
    if (kind === "file") insertAt(view, md);
    else insertBlockMarkdown(view, md);
    view.focus();
  };

  // Preview mode: the text drawn as a page. A click on a link follows it; a click on a task's box ticks it in the text.
  let previewQueued = false;
  /** Preview drawn again on the next frame (several changes at once: drawn once). */
  function previewSoon(): void {
    if (previewQueued) return;
    previewQueued = true;
    requestAnimationFrame(() => {
      previewQueued = false;
      if (mode === "preview") drawPreview();
    });
  }
  /** A plain text file's page: JSON laid out and coloured as code, any other text as written, its lines wrapped. */
  const plainPage = (text: string): string => {
    const t = text.trim();
    if (/^[[{]/.test(t)) {
      try {
        return renderMarkdown("```json\n" + JSON.stringify(JSON.parse(t), null, 2) + "\n```");
      } catch {
        /* (not JSON: shown as text) */
      }
    }
    return `<div class="me-plain-page">${esc(text)}</div>`;
  };
  const drawPreview = (): void => {
    page.innerHTML = cleanHtml(plain ? plainPage(view.state.sliceDoc()) : renderMarkdown(view.state.sliceDoc(), { html: true, taskOffsets: true, blockOffsets: true, taskLabel: labels.task, wikiHref: () => "#" }));
    if (opts.top) page.prepend(opts.top);
    queueMicrotask(() => pageFind.redo());
    for (const img of page.querySelectorAll<HTMLImageElement>("img")) {
      const embed = img.getAttribute("data-embed");
      const link = embed ?? img.getAttribute("src") ?? "";
      img.setAttribute(embed ? "data-embed" : "data-src", link);
      img.removeAttribute("src");
      void host.media?.(link, embed !== null).then((got) => {
        if (!got || !img.isConnected) return;
        const kind = got.type.split("/")[0];
        if (kind === "video" || kind === "audio") {
          const m = document.createElement(kind);
          m.controls = true;
          m.src = got.url;
          img.replaceWith(m);
        } else img.src = got.url;
      });
    }
    for (const m of page.querySelectorAll<HTMLElement>(".math[data-tex]")) {
      if (!host.renderMath) break;
      try {
        m.innerHTML = host.renderMath(m.dataset["tex"]!, m.classList.contains("math-block"));
      } catch {
        /* (left as written) */
      }
    }
    // (each line of a code block in an element of its own, so the line numbers' switch numbers them here as in live mode; the words are the
    // same text nodes, so finding, copying and the code's colours are unchanged)
    // (the note's structure read to its end: the editor reads it only as far as it has been shown, and a note that opens in preview, or a
    // long one, has not been; read once, when a code block asks)
    let whole: ReturnType<typeof syntaxTree> | null = null;
    const tree = (): ReturnType<typeof syntaxTree> => (whole ??= ensureSyntaxTree(view.state, view.state.doc.length, 1000) ?? syntaxTree(view.state));
    for (const code of page.querySelectorAll<HTMLElement>("pre:not(.language-mermaid) > code")) {
      const lines = (code.textContent ?? "").replace(/\n$/, "").split("\n");
      // (its corner as in live mode: the language list, the line numbers' switch, Copy; a block the page cannot place in the text, Copy alone)
      const pre = code.parentElement!;
      let fenced: SyntaxNode | null = null;
      const from = pre.dataset["from"];
      if (from !== undefined) for (let n: SyntaxNode | null = tree().resolveInner(Number(from) + 1, 1); n; n = n.parent) if (n.name === "FencedCode") { fenced = n; break; }
      if (fenced) {
        const b = codeBlockOf(view.state, fenced, labels.plainText);
        pre.append(codeFlair(view, b.language, b.fenceEnd, b.from, b.to, liveCtx, b.detected));
      } else {
        const flair = document.createElement("span");
        flair.className = "me-code-flair";
        flair.append(copyButton(() => lines.join("\n"), { copy: labels.copyCode, copied: labels.copied }, () => runCommand("copyCode", { insert: lines.join("\n") })));
        pre.append(flair);
      }
      code.replaceChildren(...lines.flatMap((line, i) => {
        const el = document.createElement("span");
        el.className = "me-code-line";
        el.textContent = line;
        return i < lines.length - 1 ? [el, "\n"] : [el];
      }));
    }
    for (const pre of page.querySelectorAll<HTMLElement>("pre.language-mermaid")) {
      if (!host.renderDiagram) break;
      const code = pre.textContent ?? "";
      void host.renderDiagram(code).then((svg) => {
        const d = document.createElement("div");
        d.className = "me-diagram";
        d.innerHTML = svg;
        pre.replaceWith(d);
      }, () => undefined);
    }
    host.rendered?.(page);
  };
  // (undo and redo in preview: the note's own history, the page drawn again by the change)
  preview.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    const way = k === "z" ? (e.shiftKey ? "redo" : "undo") : k === "y" && !e.shiftKey ? "redo" : null;
    if (!way) return;
    e.preventDefault();
    e.stopPropagation();
    runCommand(way);
  });
  /** Where in the note's text a point of the page stands: the page's words up to it, found in order in the block's Markdown (its signs,
   *  `**`, a link's address, skipped over); null when they cannot be followed. */
  const sourceAt = (block: HTMLElement, x: number, y: number): number | null => {
    const d = document as Document & { caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null };
    const cp = d.caretPositionFromPoint?.(x, y);
    const cr = cp ? null : document.caretRangeFromPoint?.(x, y);
    const node = cp?.offsetNode ?? cr?.startContainer, offset = cp?.offset ?? cr?.startOffset;
    if (!node || offset === undefined || !block.contains(node)) return null;
    const r = document.createRange();
    r.setStart(block, 0);
    r.setEnd(node, offset);
    const words = r.toString();
    const from = Number(block.dataset["from"]);
    let to = view.state.doc.length;
    for (const b of page.querySelectorAll<HTMLElement>("[data-from]")) { const f = Number(b.dataset["from"]); if (f > from && f < to) to = f; }
    const src = view.state.sliceDoc(from, to);
    let j = 0;
    for (const ch of words) {
      const space = /\s/.test(ch);
      while (j < src.length && !(space ? /\s/.test(src[j]!) : src[j] === ch)) j++;
      if (j >= src.length) return null;
      j++;
    }
    return from + j;
  };
  /** The second press of a double-click (a drag from it selects words: no switch). */
  let secondPress: { x: number; y: number } | null = null;
  // view-state: (only where a double-click started: whether it became a drag)
  preview.addEventListener("mousedown", (e) => void (secondPress = e.detail === 2 ? { x: e.clientX, y: e.clientY } : null));
  // (a double-click on the page's words writes there: live mode, the cursor where it was, the block where it stood on screen; what has its
  // own press — a link, a box, a picture, a diagram, a button — keeps it, and a double-click dragged to select words stays a selection)
  // view-state: (only the mode changes, as with the mode keys: the note's words are untouched)
  preview.addEventListener("dblclick", (e) => {
    const t = e.target as HTMLElement;
    if (plain || t.closest("a, button, input, img, video, audio, .task-state, .me-diagram, [data-wiki], [data-embed]")) return;
    if (secondPress && Math.hypot(e.clientX - secondPress.x, e.clientY - secondPress.y) > 4) return;
    if (/\s/.test((getSelection()?.toString() ?? "").trim())) return; // (more than a word selected: a selection being made)
    // (anywhere in the note, its empty room too: on its words, there; beside or between them, the nearest block's line; below them, its end)
    const hit = t.closest<HTMLElement>("[data-from]");
    const blocks = hit ? [] : [...page.querySelectorAll<HTMLElement>(":scope > [data-from]")];
    const below = !hit && blocks.length > 0 && e.clientY > blocks[blocks.length - 1]!.getBoundingClientRect().bottom;
    const away = (b: HTMLElement): number => {
      const r = b.getBoundingClientRect();
      return Math.max(r.top - e.clientY, e.clientY - r.bottom, 0);
    };
    const block = hit ?? (below ? null : blocks.reduce<HTMLElement | null>((best, b) => (!best || away(b) < away(best) ? b : best), null));
    const pos = below ? view.state.doc.length : Math.min((block ? sourceAt(block, e.clientX, e.clientY) : null) ?? Number(block?.dataset["from"] ?? view.state.selection.main.head), view.state.doc.length);
    const y = block ? block.getBoundingClientRect().top - preview.getBoundingClientRect().top : 0;
    e.preventDefault();
    getSelection()?.removeAllRanges(); // (the word the double-click selected on the page)
    view.dispatch({ selection: { anchor: pos } });
    setModeBy("live");
    view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: "start", yMargin: Math.max(0, y) }) });
  });
  // commands: toggleTaskAt (a task ticked); a link followed or a picture shown is what the view shows
  preview.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    // (a task in another state: its icon lists the states, as in live mode; the page is drawn again with the one picked)
    const state = t.closest<HTMLElement>(".task-state[data-task]");
    if (state) {
      e.preventDefault();
      const items = taskStateItems(view, Number(state.getAttribute("data-task")), { todo: labels.todo, done: labels.task });
      return openPopover(state.getBoundingClientRect(), items.map((i) => ({ ...i, pick: () => (i.pick(), drawPreview(), preview.focus({ preventScroll: true })) })), labels.taskState);
    }
    const box = t.closest<HTMLInputElement>("input[data-task]");
    if (box) {
      e.preventDefault();
      runCommand("toggleTaskAt", { at: Number(box.getAttribute("data-task")) });
      drawPreview();
      preview.focus({ preventScroll: true }); // (the box clicked is gone with the page drawn again: the keys stay the note's)
      return;
    }
    // (a picture, not inside a link: shown full size, as notes apps do, with the page's other pictures to go through)
    if (t instanceof HTMLImageElement && t.src && !t.closest("a[href]")) {
      e.preventDefault();
      const all = [...page.querySelectorAll<HTMLImageElement>("img")].filter((i) => i.src);
      return openLightbox(all.map((i) => ({ src: i.src, alt: i.alt })), Math.max(0, all.indexOf(t)), lightboxWords);
    }
    // (a diagram: full size too, zoomed and panned, with the page's other diagrams)
    const drawn = t.closest(".me-diagram")?.querySelector(":scope > svg");
    if (drawn) {
      e.preventDefault();
      const all = [...page.querySelectorAll(".me-diagram > svg")];
      return openLightbox(all.map((node) => ({ node, alt: labels.diagram })), Math.max(0, all.indexOf(drawn)), lightboxWords);
    }
    const a = t.closest<HTMLElement>("a[href], [data-wiki], img[data-embed], img[data-src]");
    if (!a) return;
    e.preventDefault();
    if (footnoteClick(preview, a)) return; // (a footnote's reference or its way back: the other end, on this page)
    if (a.tagName === "A" && !a.hasAttribute("data-wiki")) host.open?.({ link: a.getAttribute("href") ?? "", wiki: false, media: false });
    else host.open?.(followed(a));
  });

  // The toolbar: the modes, then the formats and blocks, then the host's buttons.
  const btn = (name: string, icon: string, label: string, keys = ""): string =>
    `<button type="button" class="me-btn" data-me="${name}" aria-label="${esc(label)}" title="${esc(keys ? `${label} (${keys})` : label)}">${icon}</button>`;
  const mod = isMac ? "⌘" : "Ctrl+";
  /** A toolbar button that opens a list (Format, Insert): its icon, its name and the arrow. */
  const drop = (name: string, icon: string, label: string): string =>
    `<button type="button" class="me-btn me-drop" data-me="${name}" aria-haspopup="menu" aria-label="${esc(label)}" title="${esc(label)}">${icon}<span>${esc(label)}</span></button>`;
  const KEYS: Partial<Record<string, string>> = { bold: `${mod}B`, italic: `${mod}I`, strike: `${mod}Shift+S`, highlight: `${mod}Shift+H`, link: `${mod}K`, taskList: `${mod}L`, find: `${mod}F`, save: `${mod}S`, live: opts.keyNames?.liveOrPreview ?? `${mod}E`, source: opts.keyNames?.source ?? `${mod}Shift+E`, preview: opts.keyNames?.liveOrPreview ?? `${mod}E` };
  const drawBar = (): void => {
    const groups: string[] = [];
    const modes = `<div class="me-group" role="group" aria-label="${esc(labels.modes)}"><button type="button" class="me-btn me-drop" data-me="modes" aria-haspopup="menu" aria-label="${esc(labels.mode)}: ${esc(labels[mode])}" title="${esc(labels.mode)}">${icons[mode]}<span>${esc(labels[mode])}</span></button></div>`;
    if (plain) groups.push(modes);
    if (!plain) {
      groups.push(`<div class="me-group" role="group" aria-label="${esc(labels.history)}">${btn("undo", icons.undo, labels.undo, `${mod}Z`)}${btn("redo", icons.redo, labels.redo, isMac ? "⇧⌘Z" : "Ctrl+Y")}</div>`);
      // (the mode: one list showing the current one; the formats used most on the bar, the others and the blocks in two lists)
      groups.push(modes);
      groups.push(`<div class="me-group" role="group" aria-label="${esc(labels.format)}">${BAR_FORMATS.map((n) => btn(n, icons[n], labels[n], KEYS[n])).join("")}${drop("formats", icons.format, labels.format)}${drop("blocks", icons.insert, labels.insert)}</div>`);
    }
    groups.push(`<div class="me-group">${plain ? "" : btn("outline", icons.outline, labels.outline)}${btn("find", icons.find, labels.find, KEYS["find"])}${host.save ? btn("save", icons.save, labels.save, KEYS["save"]) : ""}</div>`);
    bar.innerHTML = groups.join("");
    syncBar();
  };
  const syncBar = (): void => {
    for (const b of bar.querySelectorAll<HTMLButtonElement>("[data-me]")) {
      const name = b.dataset["me"]!;
      if (name === "modes") {
        // (the current mode's icon and name on the list's button)
        b.setAttribute("aria-label", `${labels.mode}: ${labels[mode]}`);
        b.dataset["mode"] = mode; // (its colour: the view the note is in, at a glance)
        b.innerHTML = `${icons[mode]}<span>${esc(labels[mode])}</span>`;
        continue;
      }
      else if (name === "outline") {
        const side = outline?.side ?? "off";
        b.setAttribute("aria-pressed", String(side !== "off"));
        b.dataset["side"] = side;
        b.title = side === "left" ? labels.outlineLeft : side === "right" ? labels.outlineRight : labels.outlineOff;
      }
      // (preview changes the text too, a box ticked or a task's state: undo and redo work there as anywhere)
      else if (name !== "save" && name !== "find" && name !== "undo" && name !== "redo") b.disabled = mode === "preview";
    }
  };
  /**
   * One of the editor's actions: on the table cell being written in (its words' formats), or on the note. What the host's commands run
   * (`act`), and what the editor does by itself without a host.
   */
  const act = (name: EditorAction, o: ActionOptions = {}): boolean | Promise<boolean> => {
    const target = keyView ?? activeCell ?? view;
    switch (name) {
      case "save": return host.save ? (host.save(), true) : false;
      case "undo": return undo(view);
      case "redo": return redo(view);
      case "comment": return toggleComment(target);
      case "reflow": return reflowParagraph(target);
      case "moveLineUp": return moveLineUp(target);
      case "moveLineDown": return moveLineDown(target);
      case "replaceNext": return replaceNext(view);
      case "replaceAll": return replaceAll(view);
      case "toggleTaskAt": return o.at === undefined ? false : toggleTask(view, o.at);
      case "cells": return o.cells ? actOnCells(o.cells) : false;
      case "replaceLink": return host.chooseItem ? replaceLinkAt(target, target.state.selection.main.from, (k) => host.chooseItem!(k)) : false;
      case "picture": return host.choosePicture ? pickPicture().then(() => true) : false;
      case "video": case "audio": case "file": return host.chooseItem ? pickItem(name).then(() => true) : false;
      case "change": {
        if (o.from === undefined || o.to === undefined || o.from < 0 || o.to < o.from || o.to > view.state.doc.length) return false;
        view.dispatch({ changes: { from: o.from, to: o.to, insert: o.insert ?? "" }, userEvent: `input.${o.label ?? "change"}` });
        return true;
      }
      case "moveBlock": return o.from === undefined || o.to === undefined || o.at === undefined ? false : moveBlock(view, { from: o.from, to: o.to, item: !!o.item }, o.at);
      case "pictureWidth": return o.from === undefined || o.to === undefined ? false : (setPictureWidth(target, { from: o.from, to: o.to }, o.width ?? null), true);
      case "duplicatePicture": return o.from === undefined || o.to === undefined ? false : (duplicatePicture(target, { from: o.from, to: o.to }), true);
      case "removePicture": return o.from === undefined || o.to === undefined ? false : (deletePicture(target, { from: o.from, to: o.to }), true);
      // (a code block's words, or words given: a block the page cannot place in the text)
      case "copyCode": {
        const text = o.insert ?? (o.from !== undefined && o.to !== undefined ? view.state.sliceDoc(o.from, o.to) : null);
        return text === null ? false : (void navigator.clipboard?.writeText(text).catch(() => undefined), true);
      }
      case "diagram": return mode === "preview" || plain ? false : (insertBlockMarkdown(view, "```mermaid\n\n```"), view.focus(), true);
      case "clearFormat": return mode === "preview" || plain ? false : (clearFormat(target), target.focus(), true);
      default: {
        if (mode === "preview" || plain) return false;
        // (in a table cell the words' own formats act on the cell; a block's have no place on a cell's line)
        const cell = keyView && keyView !== view ? keyView : activeCell;
        const v = cell && INLINE_FORMATS.has(name) ? cell : view;
        const done = COMMANDS[name](v);
        v.focus();
        return done;
      }
    }
  };
  /** The view a key was pressed in (the note's, or a table cell's), while its action runs: what the action acts on. */
  let keyView: EditorView | null = null;
  /** An action as a command: the host's (canvast's registry), which calls `act` back; with no host, done here. */
  const runCommand = (name: EditorAction, o?: ActionOptions, from?: EditorView): boolean => {
    keyView = from ?? null;
    try {
      if (opts.runCommand) return opts.runCommand(name, o);
      const r = act(name, o);
      return r instanceof Promise ? (void r, true) : r;
    } finally {
      keyView = null;
    }
  };
  /** A choice of the bar's lists: its action (the list's row is the host's command already, so it acts here). */
  const runTool = (name: string): boolean | Promise<boolean> => act(name as EditorAction); // (a promise while a choice is asked: its command waits)
  const toolItem = (n: string): PopItem => ({ id: `tool.${n}`, label: (labels as unknown as Record<string, string>)[n] ?? n, ...(KEYS[n] ? { detail: KEYS[n] } : {}), pick: () => runTool(n) });
  /** The Mode, Format and Insert lists. The note keeps its selection while one is open (the bar never takes the focus), so what is chosen acts on the words selected. */
  const openToolList = (anchor: HTMLElement, name: "modes" | "formats" | "blocks"): void => {
    const target = activeCell ?? view;
    const items: PopItem[] =
      name === "modes"
        ? (plain ? (["preview", "source"] as const) : (["live", "source", "preview"] as const)).map((m) => ({ id: `tool.${m}`, label: labels[m], on: m === mode, ...(KEYS[m] ? { detail: KEYS[m] } : {}), pick: () => setModeBy(m) }))
        : name === "formats"
          ? [
              ...MORE_FORMATS.map((n): PopItem => (n === "highlight" ? { ...toolItem(n), sub: highlightItems(target, menuWords).map((it) => ({ ...it, pick: () => (it.pick(), target.focus()) })) } : toolItem(n))),
              { ...toolItem("clearFormat"), sep: true },
            ]
          : [
              { id: "tool.headingGroup", label: labels.heading, pick: () => undefined, sub: [...HEADINGS.map(toolItem), toolItem("paragraph")] },
              { id: "tool.listGroup", label: labels.list, pick: () => undefined, sub: LISTS.map(toolItem) },
              ...BLOCKS.map((n, i): PopItem => ({
                ...toolItem(n),
                ...(i === 0 ? { sep: true } : {}),
                // (Callout: its types, each with its own icon, as Highlight has its colours)
                ...(n === "callout" ? { sub: CALLOUT_TYPES.map(([t, what]): PopItem => ({ id: `callout.${t}`, label: t.charAt(0).toUpperCase() + t.slice(1), detail: what, icon: calloutLook(t).icon, pick: () => (calloutOf(t)(view), view.focus()) })) } : {}),
              })),
              toolItem("diagram"),
              ...(host.choosePicture ? [{ ...toolItem("picture"), sep: true }] : []),
              ...(host.chooseItem ? (["video", "audio", "file"] as const).map((n, i) => ({ ...toolItem(n), ...(i === 0 && !host.choosePicture ? { sep: true } : {}) })) : []),
            ];
    openPopover(anchor, items, name === "modes" ? labels.mode : name === "formats" ? labels.format : labels.insert);
  };
  // commands: (the toolbar's buttons run their actions, runCommand; the mode buttons, its lists, find and the outline only change what is shown)
  bar.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-me]");
    if (!b || b.disabled) return;
    const name = b.dataset["me"]!;
    if (name.startsWith("mode:")) return setModeBy(name.slice(5) as EditorMode);
    if (name === "modes" || name === "formats" || name === "blocks") return openToolList(b, name);
    if (name === "undo" || name === "redo") return void (runCommand(name), mode === "preview" ? preview.focus({ preventScroll: true }) : view.focus());
    if (name === "find") return void (mode === "preview" ? pageFind.open() : openSearchPanel(view));
    if (name === "outline" && outline) {
      // (off, at the left, at the right, off again)
      const next: OutlineSide = outline.side === "off" ? "left" : outline.side === "left" ? "right" : "off";
      outline.set(next);
      opts.onOutline?.(next);
      return syncBar();
    }
    if ((EDITOR_ACTIONS as readonly string[]).includes(name)) runCommand(name as EditorAction);
  });
  // (pressing a button keeps the focus, and the selection, in the text)
  // view-state: (only keeps the focus where it was)
  bar.addEventListener("mousedown", (e) => {
    if ((e.target as HTMLElement).closest(".me-btn")) e.preventDefault();
  });

  const applyMode = (): void => {
    // (where the cursor is on screen, read while the words are still shown)
    const was = mode === "preview" && !view.dom.hidden ? view.coordsAtPos(view.state.selection.main.head)?.top : undefined;
    // (leaving the preview: the block at its top and how far down it stands, for the words to open at the same place)
    let fromPage: { pos: number; y: number } | null = null;
    if (mode !== "preview" && !preview.hidden) {
      const top = preview.getBoundingClientRect().top;
      for (const b of page.querySelectorAll<HTMLElement>("[data-from]")) {
        const r = b.getBoundingClientRect();
        if (r.bottom > top) {
          fromPage = { pos: Math.min(Number(b.dataset["from"]), view.state.doc.length), y: r.top - top };
          break;
        }
      }
    }
    el.classList.toggle("me-source", mode === "source");
    el.classList.toggle("me-previewing", mode === "preview");
    view.dispatch({ effects: [liveLayer.reconfigure(liveExt()), gutterLayer.reconfigure(gutterExt())] });
    const showPreview = mode === "preview";
    view.dom.hidden = showPreview;
    preview.hidden = !showPreview;
    if (!showPreview) (pageFind.close(), unhold?.());
    if (showPreview) {
      // (the page opens at the block the cursor was in, at the place it had on screen, not at the top)
      const head = view.state.selection.main.head;
      drawPreview();
      let at: HTMLElement | null = null;
      for (const b of page.querySelectorAll<HTMLElement>("[data-from]")) if (Number(b.dataset["from"]) <= head) at = b;
      if (at) holdAt(at, was ?? preview.getBoundingClientRect().top);
    }
    else if (opts.top && !view.contentDOM.contains(opts.top)) view.dispatch({ effects: placeTop.of(null) });
    // (the words at the place the page was read at: that block's first line where it stood)
    if (fromPage && !showPreview) view.dispatch({ effects: EditorView.scrollIntoView(fromPage.pos, { y: "start", yMargin: Math.max(0, fromPage.y) }) });
    outline?.update();
    outline?.place();
    syncBar();
  };
  /**
   * Keep the preview's block `at` at `y` on the screen: only the preview's own box scrolls (never the boxes round the note), and again
   * as its pictures and diagrams load and push it down, until the person scrolls, presses a key or 2 seconds pass.
   */
  let unhold: (() => void) | null = null;
  const holdAt = (at: HTMLElement, y: number): void => {
    unhold?.();
    const put = (): void => void (preview.scrollTop += at.getBoundingClientRect().top - y);
    put();
    const ro = new ResizeObserver(() => at.isConnected && put());
    ro.observe(page);
    const stop = (): void => {
      ro.disconnect();
      clearTimeout(timer);
      for (const t of ["wheel", "pointerdown", "keydown", "touchstart"]) preview.removeEventListener(t, stop);
      unhold = null;
    };
    const timer = setTimeout(stop, 2000);
    // view-state: (the person moves the page: it is theirs, no longer held)
    for (const t of ["wheel", "pointerdown", "keydown", "touchstart"]) preview.addEventListener(t, stop, { passive: true });
    unhold = stop;
  };
  const setModeBy = (m: EditorMode): void => {
    if (m === mode || (plain && m === "live")) return;
    mode = m;
    applyMode();
    opts.onMode?.(m);
    // (the focus stays in the note: the words, or the preview's page, so its keys go on working, a mode key pressed again too)
    if (m !== "preview") view.focus();
    else preview.focus({ preventScroll: true });
  };

  // Ctrl+4 and Ctrl+5 from preview mode, where the text (and its keys) are hidden.
  // view-state: (switches how the note is shown)
  el.addEventListener("keydown", (e) => {
    if (mode !== "preview" || e.altKey || e.shiftKey || !(isMac ? e.metaKey : e.ctrlKey) || (e.key !== "4" && e.key !== "5") || (plain && e.key === "4")) return;
    e.preventDefault();
    e.stopPropagation();
    setModeBy(e.key === "4" ? "live" : "source");
  }, true);
  preview.tabIndex = -1;

  drawBar();
  applyMode();

  const self: MarkdownEditor = {
    el,
    view,
    get value() {
      return view.state.sliceDoc(); // (with the file's own line ends)
    },
    setValue(text, fresh = false) {
      silent = true;
      try {
        if (fresh) {
          view.setState(stateOf(text));
          view.dispatch({ effects: liveLayer.reconfigure(liveExt()) });
        } else view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: EditorSelection.cursor(Math.min(view.state.selection.main.head, text.length)) });
      } finally {
        silent = false;
      }
      if (mode === "preview") drawPreview();
    },
    get mode() {
      return mode;
    },
    setMode(m) {
      if (m === mode || (plain && m === "live")) return;
      // (the focus in the note, as after a mode key sent as a command: it stays there, on what is shown now, never on the hidden page)
      if (el.contains(document.activeElement)) return setModeBy(m);
      mode = m;
      applyMode();
    },
    run(name) {
      if (mode === "preview" || plain) return false;
      return COMMANDS[name](view);
    },
    act,
    insert(md) {
      insertAt(view, md);
    },
    reveal(text) {
      const at = view.state.doc.toString().indexOf(text);
      if (at < 0) return false;
      if (mode === "preview") setModeBy("live");
      view.dispatch({ selection: { anchor: at + text.length }, scrollIntoView: true });
      view.focus();
      return true;
    },
    selection() {
      return view.state.selection.ranges.map((r) => view.state.sliceDoc(r.from, r.to)).join("\n");
    },
    allSelected() {
      const r = view.state.selection.main;
      return view.state.doc.length > 0 && r.from === 0 && r.to === view.state.doc.length;
    },
    undo: () => undo(view),
    redo: () => redo(view),
    find() {
      if (mode === "preview") return pageFind.open();
      view.focus();
      openSearchPanel(view);
    },
    refresh() {
      view.dispatch({ effects: refresh.of(null) });
      if (mode === "preview") drawPreview();
    },
    focus() {
      if (mode === "preview") preview.focus();
      else view.focus();
    },
    destroy() {
      outline?.destroy();
      popover?.destroy();
      closePopover();
      view.destroy();
      el.remove();
    },
  };
  return self;
}



/** Places the host's top element again (after the preview had it). */
const placeTop = StateEffect.define<null>();
/** The host's element at the top of the note: a block before its first line (its own events, never the editor's). */
function topBlock(el: HTMLElement): Extension {
  class Top extends WidgetType {
    constructor(readonly n: number) {
      super();
    }
    override eq(o: Top): boolean {
      return o.n === this.n;
    }
    override toDOM(): HTMLElement {
      return el;
    }
    override ignoreEvent(): boolean {
      return true;
    }
    override destroy(): void {
      // (the element is the host's: kept for the next time it is placed)
    }
  }
  let n = 0;
  const make = (): DecorationSet => Decoration.set([Decoration.widget({ widget: new Top(n++), block: true, side: -1 }).range(0)]);
  return StateField.define<DecorationSet>({
    create: make,
    update: (d, tr) => (tr.effects.some((e) => e.is(placeTop)) ? make() : d.map(tr.changes)),
    provide: (f) => EditorView.decorations.from(f),
  });
}
