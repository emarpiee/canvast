import { finishScrub, scrubNumbers, scrubbing } from "../colour-picker/scrub";
import type { PathObject } from "../doc/model";
import { flowOf } from "../text/shape-flow";
import { copyPlainText } from "../app/system-clipboard";
import * as D from "../core/dyadic";
import { syncScroll } from "./bar";
import { newInk } from "../render/ink";
import type { WorldPoint } from "../core/camera";
import { lookAt, worldToScreen } from "../core/camera";
import { fromLocal } from "../core/frames";
import { cameraIn } from "../scene/frame-index";
import type { ViewState } from "../app/view-state";
import type { EditorState } from "../app/editor-state";
import type { DocumentStore } from "../doc/document-store";
import type { TextObject } from "../doc/model";
import { homeObject, newObjectId, pivotOf } from "../doc/model";
import { radiansFromAngle } from "../core/angle";
import { normalizeUnit } from "../doc/edit-ops";
import type { Block, BlockType, Span } from "../text/markdown";
import { SCALE_RANGE, MAX_MARKDOWN_LENGTH, decorated, isLinkUrl, linkUrlOf, listed, parse, serialize } from "../text/markdown";
import { BLOCK_GAP, BLOCK_SCALE, BULLETS, ITEM_GAP, LINE_HEIGHT, LIST_INDENT, MARK_AT, TASK_BOX, layoutOf } from "../text/layout";
import { contrastRatio, parseHex, prefersDarkText } from "../colour-picker/colour";
import { paintCss, isGradient } from "../doc/paint";
import { NEW_TEXT_PX, fitWidth, lookOf, withLook } from "../text/text-style";
import type { TextLook } from "../text/text-style";
import { FALLBACK_FAMILY, faceStyleOf, familyFor, hashOfFamily } from "../text/fonts";
import { ICONS } from "./icons";
import { openMoreMenu } from "./more-menu";
import type { MenuItem } from "./more-menu";
import { esc } from "./format";
import { FONT_LIST, fontOption, fontSample, type FontChoice } from "./font-choice";
import { refreshCombobox } from "./combobox";
import { openColourPopover } from "./colour-popover";
import { promptDialog } from "./confirm";
import { boxOfElementIn, placeAbove } from "./near-selection";
import { commands, pressCommand } from "../commands/registry";
import { liveNumber } from "./live";

/**
 * WYSIWYG text editing with a native contenteditable overlay placed exactly
 * over the text object, in the same font, size, wrap width, line height and
 * block spacing (ADR 0013). The overlay is only an editing surface: on
 * commit its DOM is read back into blocks and stored as canonical Markdown,
 * never as HTML. While it is open the object is hidden on the canvas.
 */

/** Size of new text, in CSS px at the zoom where it is created. */
/**
 * Editing happens at a readable size: a text too small to read (under MIN_EDIT_PX) is zoomed to NEW_TEXT_PX first. One that is already big is
 * left where it is: a person who zoomed in to read it should not be zoomed out by a double-click. Only a size the browser cannot lay out as
 * text (MAX_EDIT_PX, thousands of px) brings the view back.
 */
const MIN_EDIT_PX = 9;
const MAX_EDIT_PX = 4000;

let lastCopied = "";

/** Text most recently put on the clipboard by canvast (tests read it; browsers may not allow reading the clipboard). */
export function lastCopiedText(): string {
  return lastCopied;
}

export async function copyText(s: string): Promise<void> {
  lastCopied = s;
  await copyPlainText(s);
}

/** A command of the text format bar: a button of its own, or a row of one of its menus (the label is also its name to tests and screen readers). */
interface FormatCmd { cmd: string; icon: string; label: string; hint: string }
const F = (cmd: string, icon: string, label: string, hint: string): FormatCmd => ({ cmd, icon, label, hint });
/**
 * The text format bar (ADR 0198), made as the Actions bar is: groups of buttons with a line between them, no names; what is used less sits in
 * a menu of its group (the shared one, `openMoreMenu`), as the Actions bar's Align or Shapes. A group is its buttons, then its menus.
 */
const FORMAT_GROUPS: Array<{ name: string; buttons: FormatCmd[]; menus: Array<{ id: string; icon: string; label: string; items: FormatCmd[] }> }> = [
  { name: "Style", buttons: [F("bold", ICONS.bold, "Bold (Ctrl+B)", ""), F("italic", ICONS.italic, "Italic (Ctrl+I)", ""), F("underline", ICONS.underline, "Underline (Ctrl+U)", ""), F("strike", ICONS.strikethrough, "Strikethrough (Ctrl+Shift+X)", "")], menus: [] },
  {
    name: "Text",
    buttons: [F("link", ICONS.textLink, "Selected text link", ""), F("colour", ICONS.textColour, "Selected text colour", "")],
    menus: [{ id: "size", icon: ICONS.textBigger, label: "Size of the selected text", items: [F("bigger", ICONS.textBigger, "Bigger", "A quarter more"), F("smaller", ICONS.textSmaller, "Smaller", "A fifth less"), F("resetSize", ICONS.listRestart, "Reset size", "The text's own")] }],
  },
  {
    name: "Paragraph",
    buttons: [],
    menus: [
      { id: "block", icon: ICONS.pilcrow, label: "Paragraph: heading or body text", items: [F("h1", ICONS.heading1, "Heading 1", "The biggest title"), F("h2", ICONS.heading2, "Heading 2", "A section's title"), F("h3", ICONS.heading3, "Heading 3", "A small title"), F("h4", ICONS.heading4, "Heading 4", "A smaller title"), F("h5", ICONS.heading5, "Heading 5", "A label"), F("h6", ICONS.heading6, "Heading 6", "The smallest label"), F("p", ICONS.pilcrow, "Body text", "Plain paragraph")] },
      { id: "list", icon: ICONS.list, label: "List: bulleted or numbered", items: [F("ul", ICONS.list, "Bulleted list", "A dot before each line"), F("ol", ICONS.listOrdered, "Numbered list", "1, 2, 3 before the lines"), F("task", ICONS.listChecks, "Task list", "Lines to tick"), F("nolist", ICONS.listMinus, "No list", "Plain lines again")] },
    ],
  },
  { name: "Finish", buttons: [F("copy", ICONS.markdown, "Copy Markdown", ""), F("done", ICONS.check, "Done (Esc)", "")], menus: [] },
];
const FORMAT_MENUS = new Map(FORMAT_GROUPS.flatMap((g) => g.menus.map((m) => [m.id, m] as const)));

export interface TextEditor {
  /** Edit `target`, or a new text: at the point `at` (the middle of its first line), as wide as its words, or (`widthPx`, dragged out) as wide as that, from its top-left corner. */
  open(target: TextObject | null, at: WorldPoint, box?: { widthPx: number }): void;
  commit(): void;
  readonly isOpen: boolean;
  /** The text whose words are being typed (null: none, or a new one). */
  readonly editing: string | null;
  /** The look of the text being edited at the zoom now (null: none is open). */
  look(): ReturnType<typeof lookOf> | null;
  /** Change the look of the text being edited (stored when the edit is finished). */
  restyle(look: TextLook): void;
  /** Keep the format bar where the Properties bar is (ADR 0198): above the words being typed when it is by the selection; called every frame. */
  follow(): void;
}

/** A new text with no words yet: where a click is (as wide as its words), or a box `drawn` from there, in the Text tool's look. */
function newText(doc: DocumentStore, editor: EditorState, view: ViewState, at: WorldPoint, drawn?: { widthPx: number; own?: Partial<TextObject> }): TextObject {
  const cam = view.camera;
  const f = 2 ** cam.zf;
  const unit = -cam.zi;
  const look = editor.textLook;
  const size = (look.sizePx ?? NEW_TEXT_PX) / f;
  const pad = look.card?.pad ?? 0;
  // A click: the point is the middle of the first line (inside the card's space). A drag: the top-left corner of the box that was drawn.
  const anchor = drawn ? at : { x: D.sub(at.x, D.shift(D.fromNumber(size * pad), unit)), y: D.sub(at.y, D.shift(D.fromNumber(size * (0.65 + pad)), unit)) };
  // `at` is in the camera frame's coordinates: the new text starts there.
  const frame = view.frame === doc.space.world ? {} : { frame: view.frame };
  const base: TextObject = { id: newObjectId(), kind: "text", ...frame, anchor, unit, z: 0, opacity: 1, attachmentTargetId: null, md: "", w: drawn ? drawn.widthPx / f : size, size, color: look.color ?? newInk(editor.penColor) };
  return { ...withLook(base, { ...look, autoWidth: !drawn }), ...drawn?.own };
}
/** A text put on a canvas in one step, selected; nothing is opened and what is being typed goes on. False: it could not be. */
export function addText(on: { doc: DocumentStore; editor: EditorState; view: ViewState }, words: string, at: WorldPoint, drawn?: { widthPx: number; own?: Partial<TextObject> }): boolean {
  const { doc, editor, view } = on, md = serialize(parse(words));
  if (editor.blockEdit() || !md || md.length > MAX_MARKDOWN_LENGTH) return false;
  const o = homeObject(normalizeUnit(fitWidth({ ...newText(doc, editor, view, at, drawn), md, z: doc.topZ() + 1 })), doc.space);
  doc.commit(doc.transaction("Add text", [o]));
  editor.select([o.id]);
  editor.changed();
  return true;
}

export function mountTextEditor(
  host: HTMLElement,
  view: ViewState,
  doc: DocumentStore,
  editor: EditorState,
  fonts: () => Promise<FontChoice[]> = async () => [],
  /** Where the Properties bar is (the setting): the format bar of the words being typed stands there too. */
  place: () => "bar" | "near" = () => "bar",
): TextEditor {
  const box = document.createElement("div");
  box.className = "text-editor";
  box.contentEditable = "true";
  box.spellcheck = false;
  box.hidden = true;
  box.dataset["testid"] = "text-editor";
  box.setAttribute("role", "textbox");
  box.setAttribute("aria-multiline", "true");
  box.setAttribute("aria-label", "Text");
  const bar = document.createElement("div");
  bar.className = "toolbar text-format";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "Text format");
  bar.hidden = true;
  const button = (f: { cmd?: string; menu?: string; icon: string; label: string }): string =>
    // (the colour is a fill dot, as every colour of the bars: the colour of the words where the selection starts)
    f.cmd === "colour" ? `<button type="button" class="swatch swatch-paint" data-cmd="colour" aria-haspopup="dialog" aria-expanded="false" aria-label="${f.label}" title="${f.label}"><span data-paint-chip></span></button>` :
    `<button type="button" ${f.menu ? `data-format-menu="${f.menu}" aria-haspopup="menu" aria-expanded="false"` : `data-cmd="${f.cmd}"`} aria-label="${f.label}" title="${f.label}">${f.icon}</button>`;
  // (groups with a line between them, as every bar's, but no names: the owner's choice for this bar, whose tools say what they do)
  bar.innerHTML = FORMAT_GROUPS.map((g) => `<div class="tb-group" role="group" aria-label="${g.name}">${[...g.buttons.map(button), ...g.menus.map((m) => button({ menu: m.id, icon: m.icon, label: m.label }))].join("")}</div>`).join("");
  const fontSelect = document.createElement("select");
  fontSelect.dataset["fontOfWords"] = "";
  fontSelect.dataset["search"] = FONT_LIST.search;
  fontSelect.dataset["keepOpen"] = FONT_LIST.keepOpen;
  fontSelect.setAttribute("aria-label", "Font of the selected text");
  fontSelect.title = "Font of the selected text";
  bar.querySelector('[aria-label="Text"]')!.append(fontSelect);
  // The selected words' size, in px at this zoom (as the Text size field): typed or dragged; the words keep their place in it
  const sizeLabel = document.createElement("label");
  sizeLabel.className = "tb-count";
  sizeLabel.title = "Size of the selected text, in px at this zoom. Drag the field to change it.";
  sizeLabel.innerHTML = `<input type="number" data-words-size min="1" max="4000" step="any" inputmode="decimal" aria-label="Size of the selected text (px at this zoom)">`;
  const sizeField = sizeLabel.querySelector<HTMLInputElement>("input")!;
  const colourChip = bar.querySelector<HTMLElement>('[data-cmd="colour"] [data-paint-chip]')!;
  bar.querySelector('[aria-label="Text"] [data-format-menu="size"]')!.after(sizeLabel);
  scrubNumbers(bar, sizeLabel.title); // (dragged as every number is: shown on the words at once, set as one change on release)
  (host.querySelector(".canvas-stage") ?? host).append(box);
  host.append(bar);

  let target: TextObject | null = null;
  let isNew = false;
  /** The look was changed while editing: the edited object (not the stored one) carries it. */
  let restyled = false;
  const ppuNow = (): number => {
    if (!target) return 0;
    const cam = cameraIn(view.frameCamera, target.frame ?? doc.space.world) ?? view.camera;
    return 2 ** (target.unit + cam.zi + cam.zf);
  };

  const position = (): void => {
    if (!target) return;
    // The camera in the text's frame (ADR 0014); the text is near the view, so this is cheap.
    const cam = cameraIn(view.frameCamera, target.frame ?? doc.space.world) ?? view.camera;
    const s = worldToScreen(cam, view.viewport, target.anchor);
    const ppu = 2 ** (target.unit + cam.zi + cam.zf);
    const em = target.size * ppu;
    box.style.left = `${s.x}px`;
    box.style.top = `${s.y}px`;
    box.style.width = target.autoWidth || target.onPath ? "max-content" : `${target.w * ppu}px`;
    box.style.minWidth = target.autoWidth ? `${em * 0.5}px` : "";
    box.style.textAlign = target.align ?? "left";
    box.style.fontSize = `${em}px`;
    box.style.setProperty("--em", `${em}px`);
    // A turned text is edited turned, about the same pivot it is drawn about.
    if (target.rot) {
      const pv = pivotOf(target);
      box.style.transformOrigin = `${pv.x * ppu}px ${pv.y * ppu}px`;
      box.style.transform = `rotate(${radiansFromAngle(target.rot)}rad)`;
    } else {
      box.style.transform = "";
    }
    box.style.color = target.color;
    // Everything the canvas draws, drawn here too (its outline, its gradient) by the layout's own numbers, never a fixed style of the editor's
    for (const [k, v] of Object.entries(BLOCK_SCALE)) if (k[0] === "h") box.style.setProperty(`--${k}`, String(v));
    box.style.setProperty("--list-in", String(LIST_INDENT));
    box.style.setProperty("--item-gap", String(ITEM_GAP));
    box.style.setProperty("--task", String(TASK_BOX));
    box.style.setProperty("--mark-at", String(MARK_AT));
    BULLETS.forEach((b, i) => box.style.setProperty(`--b${i + 1}`, JSON.stringify(b)));
    // (the outline as the canvas strokes it: twice its width, the letters over its inner half)
    box.style.setProperty("-webkit-text-stroke", target.outline ? `${2 * target.outline.w * em}px ${target.outline.c}` : "");
    box.style.setProperty("paint-order", target.outline ? "stroke fill" : "");
    // (a gradient fills the words that have no colour of their own, as on the canvas; on a card the card's colour is the box's background)
    // shortcut: a gradient text on a card shows its first colour while typed, until the card is drawn by its own layer
    const grad = isGradient(target.gradient) && !target.card; // (objects repeated over the letters: their plain colour while typed)
    box.style.background = target.card ? target.card.fill : ""; // (before the gradient, which it would take away)
    box.style.backgroundImage = grad ? paintCss(target.gradient!) : "";
    box.style.setProperty("background-clip", grad ? "text" : "");
    box.style.setProperty("-webkit-background-clip", grad ? "text" : "");
    if (grad) box.style.color = "transparent";
    box.style.caretColor = grad ? target.color : "";
    // A card (a note): the space round the words, its colour and its rounding, inside the box.
    box.style.boxSizing = target.card ? "border-box" : "";
    box.style.padding = target.card ? `${target.card.pad * em}px` : "";
    box.style.borderRadius = target.card ? `${target.card.radius * em}px` : "";
    box.style.setProperty("--gap", String(target.paraGap ?? BLOCK_GAP));
    box.style.setProperty("--indent", String(target.indent ?? 0));
    // Case as set (the words stay as typed); a set height with where the words sit in it.
    box.style.textTransform = target.caps === "upper" ? "uppercase" : target.caps === "lower" ? "lowercase" : target.caps === "title" ? "capitalize" : "";
    box.style.fontVariantCaps = target.caps === "small" ? "small-caps" : "";
    box.style.height = target.h !== undefined ? `${target.h * ppu}px` : "";
    box.style.display = target.h !== undefined ? "flex" : "";
    box.style.flexDirection = target.h !== undefined ? "column" : "";
    box.style.justifyContent = target.valign === "middle" ? "center" : target.valign === "bottom" ? "flex-end" : "";
    box.style.fontFamily = `${familyFor(target.assetId)}, ${FALLBACK_FAMILY}`;
    // The face the text is set in (its weight and slant), the axes, the features and the kerning: the browser then draws what the layout sets.
    const face = faceStyleOf(target.assetId);
    box.style.fontWeight = String(face.weight);
    box.style.fontStyle = face.italic ? "italic" : "normal";
    box.style.fontVariationSettings = target.axes ? Object.entries(target.axes).map(([k, v]) => `"${k}" ${v}`).join(", ") : "";
    box.style.fontFeatureSettings = (target.features ?? []).map((t) => `"${t}" 1`).concat(['"calt" 0', '"liga" 0'].filter((x) => !(target!.features ?? []).includes(x.slice(1, 5)))).join(", ");
    box.style.fontKerning = target.kerning ? "normal" : "none";
    box.style.lineHeight = String(target.lineHeight ?? LINE_HEIGHT);
    box.style.letterSpacing = `${target.tracking ?? 0}em`;
    // (Trim space: the words are moved as the layout moves them, by its first line, so they stay where the canvas draws them)
    const lt = target.trim ? layoutOf(target).lines[0] : undefined, lo = lt ? layoutOf((({ trim: _t, ...loose }) => loose)(target)).lines[0] : undefined;
    box.style.translate = lt && lo ? `${((lt.glyphs[0]?.x ?? 0) - (lo.glyphs[0]?.x ?? 0)) * em}px ${(lt.baseline - lo.baseline) * em}px` : "";
    if (target.inShape) {
      // Words in a shape are typed in the shape: on the body's middle, as wide as its widest part less the padding, the shape itself behind them (readable).
      const flow = flowOf(target.inShape, target.size);
      let x0 = 0, x1 = target.w / target.size;
      let widest = 0;
      for (let y = 0; y < flow.height; y += 0.5) {
        const band = flow.span(y, y + 1.3);
        if (band && band.x1 - band.x0 > widest) ({ x0, x1 } = band), (widest = band.x1 - band.x0);
      }
      box.style.left = `${s.x + x0 * em}px`;
      box.style.width = `${(x1 - x0) * em}px`;
      box.style.minWidth = "";
      box.style.top = `${s.y + (flow.height * em) / 2}px`;
      box.style.transformOrigin = "";
      box.style.transform = "translateY(-50%)";
      box.style.borderRadius = `${0.3 * em}px`;
      readable();
    }
  };
  /** Words in a shape of nearly their own colour (white ones in a white balloon) could not be seen while typed: they get a shade behind them. */
  const readable = (): void => {
    if (!target?.inShape || target.gradient) return;
    const fill = (doc.get(target.inShape.shape ?? "") as PathObject | undefined)?.fill;
    const back = typeof fill === "string" && !(fill.length === 9 && parseInt(fill.slice(7), 16) < 128) ? parseHex(fill.slice(0, 7)) : null; // (see-through or a pattern: what shows through it is not known)
    const unseen = back && [box, ...box.querySelectorAll<HTMLElement>("[style]")].map((e) => parseHex(hexOfCss(getComputedStyle(e).color).slice(0, 7))).find((c) => c && contrastRatio(c, back) < 1.5);
    box.style.background = !unseen ? "" : prefersDarkText(unseen) ? "rgb(0 0 0 / 0.65)" : "rgb(255 255 255 / 0.8)";
  };

  /** Zoom so the text is at a readable size, with its top-left corner in view. */
  const zoomToEdit = (o: TextObject): void => {
    const of = o.frame ?? doc.space.world;
    const cam = cameraIn(view.frameCamera, of) ?? { zi: -Infinity, zf: 0 };
    const px = Math.log2(o.size) + o.unit + cam.zi + cam.zf;
    if (px >= Math.log2(MIN_EDIT_PX) && px <= Math.log2(MAX_EDIT_PX)) return;
    const level = Math.log2(NEW_TEXT_PX / o.size) - o.unit;
    const zi = Math.floor(level);
    const zf = level - zi;
    const vp = view.viewport;
    const l = layoutOf(o);
    const dx = Math.min((o.w / o.size) * NEW_TEXT_PX, vp.width - 64) / 2;
    const dy = Math.min(l.height * NEW_TEXT_PX, vp.height - 160) / 2;
    const off = (px: number): D.Dyadic => D.shift(D.fromNumber(px / 2 ** zf), -zi);
    view.setFrameCamera(fromLocal(of, lookAt({ x: D.add(o.anchor.x, off(dx)), y: D.add(o.anchor.y, off(dy)) }, zi, zf)));
  };

  const close = (): void => {
    target = null; // first: hiding the focused box fires focusout (and commit) synchronously
    box.hidden = bar.hidden = true;
    editor.editingText = false;
    box.innerHTML = "";
    if (editor.preview.kind === "edit") editor.preview = { kind: "none" };
    editor.changed();
  };

  const commit = (): void => {
    if (!target) return;
    finishScrub(); // (a size still counting lands, and is applied to the words, before they are saved)
    if (!target) return;
    const md = serialize(domToBlocks(box));
    if (md.length > MAX_MARKDOWN_LENGTH) {
      editor.message = `Text is too long to save (${md.length.toLocaleString()} of ${MAX_MARKDOWN_LENGTH.toLocaleString()} characters).`;
      editor.changed();
      return;
    }
    const o = target;
    const wasNew = isNew;
    const wasRestyled = restyled;
    close();
    const cur = doc.get(o.id);
    if (wasNew || !cur || cur.kind !== "text") {
      if (md) doc.commit(doc.transaction("Add text", [homeObject(normalizeUnit(fitWidth({ ...o, md, z: doc.topZ() + 1 })), doc.space)]));
    } else if (!md) {
      doc.commit(doc.transaction("Delete text", [], [o.id]));
      editor.selection.delete(o.id);
    } else if (md !== cur.md || wasRestyled) {
      doc.commit(doc.transaction("Edit text", [fitWidth(wasRestyled ? { ...o, md } : { ...cur, md })]));
    }
  };

  const open = (t: TextObject | null, at: WorldPoint, drawn?: { widthPx: number; own?: Partial<TextObject> }): void => {
    fillFonts();
    commit();
    if (editor.blockEdit()) return;
    restyled = false;
    const cam = view.camera;
    if (t) {
      zoomToEdit(t);
      target = t;
      isNew = false;
      editor.preview = { kind: "edit", ids: [t.id] };
    } else {
      target = newText(doc, editor, view, at, drawn);
      isNew = true;
    }
    box.innerHTML = blocksToHtml(parse(target.md));
    box.hidden = bar.hidden = false;
    editor.editingText = true;
    position();
    syncScroll(bar); // (a narrow window: the bar scrolls, by wheel too, with the other bars' cue)
    box.focus({ preventScroll: true });
    if (t?.inShape?.shape !== undefined && t.md === "Text") queueMicrotask(() => { const all = document.createRange(); all.selectNodeContents(box); const pick = getSelection(); pick?.removeAllRanges(); pick?.addRange(all); }); // (a new balloon's words: typing replaces them)
    // Caret at the end of the last text, inside its block (formatting applies to that block).
    let end: Node = box;
    while (end.lastChild) end = end.lastChild;
    const r = document.createRange();
    r.selectNodeContents(end === box || end.nodeType === Node.TEXT_NODE ? end : end.parentNode!);
    r.collapse(false);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(r);
    editor.changed();
  };

  /** The words selected in the box (null: none, or the caret only). */
  const selectedRange = (): Range | null => {
    const sel = getSelection();
    const r = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
    return r && !r.collapsed && box.contains(r.commonAncestorContainer) ? r : null;
  };
  const needWords = (): void => {
    editor.message = "Select some text first.";
    editor.changed();
  };
  /**
   * Make the selected words `factor` times their size: each run of selected text is put in a span with a size relative to what it sits in,
   * so a second press makes it bigger still, and a run that was already sized keeps the size it had.
   */
  /** How much bigger than the text's own size a run of words is now (the product of the sizes of the spans round it). */
  const scaleOf = (n: Node): number => {
    const el = n instanceof HTMLElement ? n : n.parentElement;
    return el && box.contains(el) ? parseFloat(getComputedStyle(el).fontSize) / parseFloat(getComputedStyle(box).fontSize) || 1 : 1;
  };
  /** The selected words' size, each run set to `percent(run)` of the size round it (125: a quarter bigger). */
  const resizeSelection = (percent: (t: Text) => number): void =>
    void (styleWords((t) => ({ fontSize: `${Math.round(percent(t) * 10) / 10}%` })) || needWords()); // (to a tenth of a percent: a size typed from the rounded field lands on it)
  /**
   * A style of its own on the selected words (a span round each run of them): their size, colour or font, from the format bar or the
   * Properties chips. With a chip's field in use the words are those last selected, and the focus stays in the field. False: no words.
   */
  const styleWords = (style: (t: Text) => Partial<Pick<CSSStyleDeclaration, "fontSize" | "color" | "fontFamily">>): boolean => {
    const r = selectedRange() ?? (wordsRange && !wordsRange.collapsed && box.contains(wordsRange.commonAncestorContainer) ? wordsRange : null);
    if (!r) return false;
    const root = r.commonAncestorContainer.nodeType === Node.TEXT_NODE ? r.commonAncestorContainer.parentNode! : r.commonAncestorContainer;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const runs: Text[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (r.intersectsNode(n) && (n as Text).data.length) runs.push(n as Text);
    if (!runs.length) return false;
    const { startContainer, startOffset, endContainer, endOffset } = r;
    // Cut the first and last run where the selection begins and ends (the end first, so the start offset still holds).
    const last = runs[runs.length - 1]!;
    if (last === endContainer && endOffset < last.data.length) last.splitText(endOffset);
    if (runs[0] === startContainer && startOffset > 0) runs[0] = runs[0]!.splitText(startOffset);
    const spans = runs.filter((t) => t.data.length).map((t) => {
      const st = style(t);
      // (words already alone in a span of their own: that span is changed, so a size scrubbed or pressed again does not nest spans)
      const own = t.parentElement;
      if (own && own !== box && own.tagName === "SPAN" && own.childNodes.length === 1 && own.style.length) {
        if (st.fontSize && own.style.fontSize) st.fontSize = `${Math.round(((parseFloat(st.fontSize) * parseFloat(own.style.fontSize)) / 100) * 1e4) / 1e4}%`; // (exact as nested spans were: 125% twice is 156.25%)
        Object.assign(own.style, st);
        return own;
      }
      const span = document.createElement("span");
      t.replaceWith(span);
      Object.assign(span.style, st);
      span.append(t);
      return span;
    });
    // Keep the words selected, so that bigger and smaller can be pressed again (in the text only while it has the focus: a chip's field keeps it).
    const sel = document.createRange();
    sel.setStartBefore(spans[0]!);
    sel.setEndAfter(spans[spans.length - 1]!);
    wordsRange = sel.cloneRange();
    if (document.activeElement === box) {
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(sel);
    }
    return true;
  };
  /** A link for the selected words: asks for the address (http, https or mailto; empty takes the link away). */
  const linkSelection = (): void => {
    const r = selectedRange();
    if (!r) return needWords();
    const saved = r.cloneRange();
    const at = r.startContainer.nodeType === Node.TEXT_NODE ? r.startContainer.parentElement : (r.startContainer as HTMLElement);
    const now = at?.closest("a")?.getAttribute("href") ?? "";
    void promptDialog({ title: "Link", lines: ["Where does the selected text go? A web address (https://…) or an email (mailto:…). Leave it empty to take the link away. Ctrl+click on the linked text opens it."], value: now, confirmLabel: "Set link" }).then((url) => {
      if (url === null) return;
      box.focus({ preventScroll: true });
      const sel = getSelection();
      sel?.removeAllRanges();
      sel?.addRange(saved);
      const clean = url.trim();
      if (!clean) document.execCommand("unlink");
      else if (isLinkUrl(linkUrlOf(clean))) document.execCommand("createLink", false, linkUrlOf(clean));
      else {
        editor.message = "A link must be a web address (https://…) or an email (mailto:…).";
        editor.changed();
      }
    });
  };
  /** The colour of the selected words, chosen in the colour picker (the selection is kept while the picker has the focus). */
  const pickSelectionColour = (anchor: HTMLElement): void => {
    const r = selectedRange();
    if (!r) return needWords();
    const saved = r.cloneRange();
    const first = r.startContainer.nodeType === Node.TEXT_NODE ? r.startContainer.parentElement : (r.startContainer as HTMLElement);
    const now = first ? hexOfCss(getComputedStyle(first).color) : "#000000";
    openColourPopover(anchor.closest("button") ?? anchor, {
      name: "Selected text colour",
      value: now,
      alpha: true,
      onInput: (hex) => {
        const sel = getSelection();
        sel?.removeAllRanges();
        sel?.addRange(saved);
        document.execCommand("styleWithCSS", false, "true");
        document.execCommand("foreColor", false, cssOfHex(hex));
        if (sel && sel.rangeCount) saved.setStart(sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset), saved.setEnd(sel.getRangeAt(0).endContainer, sel.getRangeAt(0).endOffset);
      },
    });
  };

  /** The fonts of the library for the words selected: read when an edit starts and again when the list is opened (a font added meanwhile). */
  let fontList: FontChoice[] = [];
  let fontsRead = false;
  const fillFonts = (): void => {
    void fonts().then((list) => {
      fontList = list;
      fontsRead = true;
      fontSelect.hidden = list.every((f) => f.unusable) && !target?.assetId;
      paintFont(true);
    });
  };
  fontSelect.addEventListener("pointerdown", fillFonts); // view-state: (the fonts are read again as the list opens)
  fontSelect.addEventListener("focus", fillFonts); // view-state: (the same, from the keys)
  /**
   * The select says the font the caret (or the selected words) is set in, by name: the text's own font is the first choice (choosing it puts the
   * words back in it), then the other fonts of the library. It is a list to choose from and a readout in one, so it never says "font of the text".
   */
  const paintFont = (read = false): void => {
    // (each font is shown in the words being written: the selected ones, else the whole text)
    const sel = getSelection();
    const picked = sel && !sel.isCollapsed && box.contains(sel.anchorNode) ? sel.toString() : "";
    fontSelect.dataset["sample"] = fontSample(picked || box.innerText);
    if (!target || (!read && document.activeElement === fontSelect)) return; // (a list being used is not rebuilt under the pointer, unless fonts were just read)
    const own = target.assetId;
    const ownFont = own ? fontList.find((f) => f.hash === own) : undefined;
    const ownName = own && !ownFont ? { name: fontsRead ? "A font that is not in this library" : "Reading the fonts…", file: "" } : (ownFont ?? null);
    const html = fontOption("", ownName, false, own ?? "") + fontList.filter((f) => !f.unusable && f.hash !== own).map((f) => fontOption(f.hash, f)).join("");
    if (fontSelect.dataset["html"] !== html) {
      fontSelect.dataset["html"] = html;
      fontSelect.innerHTML = html;
      refreshCombobox(fontSelect);
    }
    const a = getSelection()?.anchorNode ?? null;
    const el = a instanceof HTMLElement ? a : (a?.parentElement ?? null);
    const hash = el && box.contains(el) ? hashOfFamily((getComputedStyle(el).fontFamily.split(",")[0] ?? "").trim().replace(/^["']|["']$/g, "")) : undefined;
    fontSelect.value = hash && hash !== own && fontList.some((f) => f.hash === hash) ? hash : "";
  };
  let wordsRange: Range | null = null;
  /** The size field says the size of the words at the caret (or where the selection starts). */
  const paintSize = (): void => {
    if (!target || document.activeElement === sizeField || scrubbing()) return; // (never over a number being scrubbed)
    // (the first word the selection starts at: an anchor on a paragraph, as after a change of size, is the word inside it, not the paragraph's size)
    const sel = getSelection();
    let a: Node | null = sel?.rangeCount ? sel.getRangeAt(0).startContainer : null;
    if (a && !(a instanceof Text)) {
      const at = a.childNodes[sel!.getRangeAt(0).startOffset] ?? a;
      a = document.createTreeWalker(at, NodeFilter.SHOW_TEXT).nextNode() ?? at;
    }
    const own = lookOf(target, ppuNow()).sizePx;
    // (the words can be 10% to 1000% of the text's own size: the field stops where they do, never saying a size they cannot have)
    if (own) { sizeField.min = String(Math.round(own * SCALE_RANGE[0] * 100) / 100); sizeField.max = String(Math.round(own * SCALE_RANGE[1] * 100) / 100); }
    sizeField.value = own ? String(Math.round(own * (a && box.contains(a) ? scaleOf(a) : 1) * 100) / 100) : "";
    const at = a instanceof HTMLElement ? a : (a?.parentElement ?? null);
    const c = at && box.contains(at) ? getComputedStyle(at).color : getComputedStyle(box).color;
    colourChip.style.setProperty("--paint", `linear-gradient(${c}, ${c})`);
  };
  liveNumber(sizeField, (v, final) => {
    if (!(v > 0)) return;
    if (final) return void pressCommand("text.format", { format: "size", px: v });
    // view-state: (scrubbed or typed: the words show the size at once; the release or Enter runs text.format, the one step to undo)
    const own = target && lookOf(target, ppuNow()).sizePx;
    if (own) resizeSelection((t) => (100 * v) / (own * scaleOf(t)));
  });
  document.addEventListener("selectionchange", () => {
    const r = selectedRange();
    const had = wordsRange;
    if (r) wordsRange = r.cloneRange(); // (the list takes the focus: the words are found again from here)
    else if (box.contains(getSelection()?.anchorNode ?? null)) wordsRange = null; // a caret in the box: no words are selected
    if (target && (had !== null || wordsRange !== null)) editor.changed(); // (the Properties chips show the selected words' colour and size)
    paintFont();
    paintSize();
    // (each list item's number or dot in its first word's colour, as the canvas draws it; a custom property, so no word takes it)
    for (const li of box.querySelectorAll<HTMLElement>("li")) {
      const w = document.createTreeWalker(li, NodeFilter.SHOW_TEXT, { acceptNode: (n) => ((n as Text).data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) }).nextNode();
      const c = w?.parentElement ? getComputedStyle(w.parentElement).color : "";
      if (li.style.getPropertyValue("--marker") !== c) li.style.setProperty("--marker", c);
      if (!w && li.dataset["check"] === "true") li.dataset["check"] = "false"; // (a new task, made with Enter from a ticked one, starts unticked)
    }
  });
  // typing: (formatting the text being typed)
  fontSelect.addEventListener("change", () => {
    const hash = fontSelect.value;
    const r = selectedRange()?.cloneRange() ?? wordsRange; // (the selection as it is now, else the last one seen)
    if (!r) {
      paintFont();
      return needWords();
    }
    box.focus({ preventScroll: true });
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    document.execCommand("styleWithCSS", false, "true");
    document.execCommand("fontName", false, hash ? familyFor(hash) : (getComputedStyle(box).fontFamily.split(",")[0] ?? "").trim().replace(/^["']|["']$/g, ""));
    wordsRange = selectedRange()?.cloneRange() ?? r; // (the list stays open for the next font: the same words take it)
  });
  view.subscribe(position);
  // The text being typed: its format as a command (ADR 0205), for the bar's menus, a macro and an outside caller while a text is open.
  commands.setProvider("text-editor", () => (!target ? [] : [{ id: "text.format", group: "Text", kind: "text", title: "Format typed text", hint: "Bold, a heading, a list and more", risk: "edit", why: () => null,
    options: [{ name: "format", type: "text", doc: "what to do (bold, italic, h1, ul and the rest of the bar's; size: the selected words to `px`; done: the text is written)", required: true }, { name: "px", type: "number", doc: "with size: the selected words' size, in px at this zoom", min: 1, max: 4000 }],
    exec: (o) => {
      const f = String(o["format"]);
      if (f !== "done") return void run(f, bar, Number(o["px"]) || 0);
      // (done: listed by what it did, Add, Edit or Delete text; nothing changed, not listed)
      const rev = doc.revision;
      run(f, bar);
      return doc.revision === rev ? { ok: true, unseen: true } : { ok: true, title: doc.lastTransaction?.label ?? "Write the text" };
    } }]));
  // view-state: (keeps the text selection)
  bar.addEventListener("mousedown", (e) => {
    if (!(e.target as HTMLElement).closest("select, input")) e.preventDefault(); // keep the text selection (a field takes the press: the words are kept in `wordsRange`)
  });
  // typing: (formatting the text being typed)
  bar.addEventListener("click", (e) => {
    const menuBtn = (e.target as HTMLElement).closest<HTMLElement>("[data-format-menu]");
    const menu = menuBtn && FORMAT_MENUS.get(menuBtn.dataset["formatMenu"]!);
    if (menuBtn && menu) {
      // (a choice of the menu runs on the words still selected in the text: the text takes the focus back first; the menu stays open, as
      // every group menu of a bar, with the choice now made ticked, until Escape or a press outside)
      const items = (): MenuItem[] => menu.items.map((f): MenuItem => ({ id: f.cmd, label: f.label, hint: f.hint, icon: f.icon, ...(isOn(f.cmd) === null ? {} : { checked: isOn(f.cmd)! }), command: "text.format", run: () => void pressCommand("text.format", { format: f.cmd }) }));
      openMoreMenu(menuBtn, items(), menu.label, { keepOpen: true, refresh: items, keepFocus: true }); // (the keys go on into the text)
      return;
    }
    const cmd = (e.target as HTMLElement).closest<HTMLElement>("[data-cmd]")?.dataset["cmd"];
    if (cmd) run(cmd, e.target as HTMLElement);
  });
  /** The list item the caret is in, and the items the selection reaches (else the caret's). */
  const caretItem = (): HTMLLIElement | null => {
    const a = getSelection()?.anchorNode ?? null;
    const li = (a instanceof Element ? a : a?.parentElement)?.closest("li") ?? null;
    return li && box.contains(li) ? li : null;
  };
  const items = (): HTMLLIElement[] => {
    const r = getSelection()?.rangeCount ? getSelection()!.getRangeAt(0) : null;
    const lis = r && !r.collapsed ? [...box.querySelectorAll("li")].filter((li) => r.intersectsNode(li) && !li.querySelector("li")) : [];
    const own = caretItem();
    return lis.length ? lis : own ? [own] : [];
  };
  // A press on a task's box ticks it (the caret goes into that item, so the command finds it)
  box.addEventListener("pointerdown", (e) => { // commands: text.format
    const li = (e.target as HTMLElement).closest?.("li[data-check]");
    if (!(li instanceof HTMLLIElement) || e.clientX >= li.getBoundingClientRect().left) return;
    e.preventDefault();
    const r = document.createRange();
    r.selectNodeContents(li);
    r.collapse(true);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(r);
    pressCommand("text.format", { format: "tick" });
  });
  /** Whether a menu's choice is what the words where the caret is have (a heading level, a kind of list); null: not a choice of that kind. */
  const isOn = (cmd: string): boolean | null => {
    const block = (document.queryCommandValue("formatBlock") || "p").toLowerCase().replace(/[<>]/g, "");
    if (/^h[1-6]$/.test(cmd)) return block === cmd;
    if (cmd === "p") return !/^h[1-6]$/.test(block);
    if (cmd === "ul") return document.queryCommandState("insertUnorderedList") && !caretItem()?.hasAttribute("data-check");
    if (cmd === "task") return !!caretItem()?.hasAttribute("data-check");
    if (cmd === "nolist") return !document.queryCommandState("insertUnorderedList") && !document.queryCommandState("insertOrderedList");
    if (cmd === "ol") return document.queryCommandState("insertOrderedList");
    return null;
  };
  const run = (cmd: string, from: HTMLElement, px = 0): void => {
    if (cmd === "done") return commit(); // (ends the edit: from a press elsewhere too, so the focus is left where it went)
    box.focus({ preventScroll: true });
    if (cmd === "copy") {
      void copyText(serialize(domToBlocks(box))).then(() => {
        editor.message = "Copied Markdown";
        editor.changed();
      });
    } else if (cmd === "ul" && items().some((li) => li.hasAttribute("data-check"))) {
      for (const li of items()) li.removeAttribute("data-check"); // (a task list back to bullets)
    } else if (cmd === "ul") document.execCommand("insertUnorderedList");
    else if (cmd === "task") {
      const now = items();
      if (!now.length || !now.every((li) => li.parentElement?.tagName === "UL")) document.execCommand("insertUnorderedList"); // (with the whole text selected the anchor is the box itself, not an item: ask the items)
      const lis = items();
      const all = lis.length > 0 && lis.every((li) => li.hasAttribute("data-check"));
      for (const li of lis) {
        if (all) li.removeAttribute("data-check");
        else if (!li.hasAttribute("data-check")) li.dataset["check"] = "false";
      }
    } else if (cmd === "tick") {
      for (const li of items()) if (li.hasAttribute("data-check")) li.dataset["check"] = String(li.dataset["check"] !== "true");
    }
    else if (cmd === "ol") document.execCommand("insertOrderedList");
    else if (cmd === "nolist") {
      // (the list the caret is in, pressed again, gives plain lines back)
      if (document.queryCommandState("insertUnorderedList")) document.execCommand("insertUnorderedList");
      else if (document.queryCommandState("insertOrderedList")) document.execCommand("insertOrderedList");
    }
    else if (cmd === "bold" || cmd === "italic" || cmd === "underline") document.execCommand(cmd);
    else if (cmd === "strike") document.execCommand("strikeThrough");
    else if (cmd === "bigger" || cmd === "smaller") resizeSelection(() => (cmd === "bigger" ? 125 : 80));
    else if (cmd === "resetSize") resizeSelection((t) => 100 / scaleOf(t));
    else if (cmd === "size" && px > 0 && target) {
      const own = lookOf(target, ppuNow()).sizePx;
      if (own) resizeSelection((t) => (100 * px) / (own * scaleOf(t)));
    }
    else if (cmd === "colour") pickSelectionColour(from);
    else if (cmd === "link") linkSelection();
    else document.execCommand("formatBlock", false, `<${cmd === "p" ? "div" : cmd}>`);
  };
  box.addEventListener("keydown", (e) => {
    // A key that belongs to an input method (choosing or cancelling a candidate) is the method's, not a command of the editor.
    if (e.isComposing || e.keyCode === 229) return;
    const k = e.key.toLowerCase();
    // Handled here: not every browser binds these in editable content.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (k === "b" || k === "i" || k === "u")) {
      e.preventDefault();
      pressCommand("text.format", { format: k === "b" ? "bold" : k === "i" ? "italic" : "underline" }, "key");
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.shiftKey && k === "x") {
      e.preventDefault();
      pressCommand("text.format", { format: "strike" }, "key");
      return;
    }
    // (typing: Tab in a list is a level deeper, as a word processor's)
    if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // In a list, Tab makes the item a level deeper and Shift+Tab a level shallower; elsewhere Tab types a tab, and Shift+Tab leaves the box as usual.
      const at = getSelection()?.anchorNode;
      const inList = !!(at && (at.nodeType === Node.TEXT_NODE ? at.parentElement : (at as HTMLElement))?.closest("li"));
      if (inList) {
        e.preventDefault();
        document.execCommand(e.shiftKey ? "outdent" : "indent");
      } else if (!e.shiftKey) {
        e.preventDefault();
        document.execCommand("insertText", false, "\t");
      }
      return;
    }
    if (e.key === "Escape") { // (Ctrl+Enter is the command palette's, everywhere)
      e.preventDefault();
      pressCommand("text.format", { format: "done" }, "key");
      host.querySelector<HTMLElement>("canvas")?.focus({ preventScroll: true });
    }
  });
  // Pasting keeps only the plain text (a Markdown note is the place for formatted content).
  // typing: (a paste in the text being typed: its words, as typed)
  box.addEventListener("paste", (e) => {
    e.preventDefault();
    document.execCommand("insertText", false, e.clipboardData?.getData("text/plain") ?? "");
  });
  // The options bar and its pop-ups (size, font, colour...) change the text while it is open: using them does not end the edit.
  const OPTIONS = ".toolbar, .colour-pop, .pop-menu, dialog.confirm";
  const inside = (n: EventTarget | null): boolean => n instanceof Element && (box.contains(n) || bar.contains(n) || n.closest(OPTIONS) !== null);
  box.addEventListener("focusout", (e) => {
    // (into a field of the bar right after the words are selected: `selectionchange` comes a moment later, and the field acted on the words before)
    const r = selectedRange();
    if (r) wordsRange = r.cloneRange();
    if (inside(e.relatedTarget)) return;
    pressCommand("text.format", { format: "done" });
  });
  // ...so what ends it is a press anywhere else, or Escape from the options bar.
  document.addEventListener("pointerdown", (e) => {
    if (target && !inside(e.target)) pressCommand("text.format", { format: "done" });
  }, true);
  document.addEventListener("keydown", (e) => {
    if (!target || e.key !== "Escape" || box.contains(e.target as Node)) return;
    pressCommand("text.format", { format: "done" }, "key");
    host.querySelector<HTMLElement>("canvas")?.focus({ preventScroll: true });
  });

  /** The format bar where the Properties bar is: under the bars at the top (the stylesheet), or just above the words being typed. */
  const follow = (): void => {
    const near = !bar.hidden && place() === "near";
    bar.classList.toggle("is-near", near);
    if (near) placeAbove(bar, boxOfElementIn(host, box));
    else if (bar.style.left || bar.style.top) bar.style.left = bar.style.top = "";
  };

  return {
    follow,
    open,
    commit,
    get isOpen() {
      return target !== null;
    },
    get editing() {
      return target?.id ?? null;
    },
    look: () => {
      if (!target) return null;
      const l = lookOf(target, ppuNow());
      // (with words selected, the chips show theirs: the colour and size where they begin)
      const r = selectedRange() ?? (wordsRange && !wordsRange.collapsed && box.contains(wordsRange.commonAncestorContainer) ? wordsRange : null);
      const at = r?.startContainer;
      const el = at instanceof HTMLElement ? at : at?.parentElement;
      if (!el || !box.contains(el)) return l;
      return { ...l, color: hexOfCss(getComputedStyle(el).color), ...(l.sizePx ? { sizePx: Math.round(l.sizePx * scaleOf(el) * 100) / 100 } : {}) };
    },
    restyle: (look) => {
      if (!target) return;
      // With words selected, what a letter can have of its own goes to them alone (as in a design tool): their colour, size and font; the rest is the whole text's
      // (a decoration or a list for all the words: the box being typed in holds them, so it is what is rewritten, by the same rule)
      const { decoration, list, ...kept } = look;
      if (decoration || list) {
        let md = serialize(domToBlocks(box));
        if (decoration) md = decorated(md, decoration);
        if (list) md = listed(md, list);
        box.innerHTML = blocksToHtml(parse(md));
        look = kept;
        if (!Object.keys(kept).length) return void position();
      }
      const { color, sizePx, assetId, ...whole } = look;
      const own = target;
      const done = [
        color !== undefined && styleWords(() => ({ color: cssOfHex(color) })),
        sizePx !== undefined && sizePx > 0 && styleWords((t) => ({ fontSize: `${Math.round(((100 * sizePx) / ((lookOf(own, ppuNow()).sizePx ?? sizePx) * scaleOf(t))) * 10) / 10}%` })),
        assetId !== undefined && styleWords(() => ({ fontFamily: assetId ? familyFor(assetId) : getComputedStyle(box).fontFamily })),
      ];
      const words = done.some(Boolean);
      if (words) {
        readable();
        paintFont();
        paintSize();
        look = whole;
        if (!Object.keys(whole).length) return;
      }
      target = withLook(target, look, ppuNow());
      restyled = true;
      position();
    },
  };
}

function blocksToHtml(blocks: readonly Block[]): string {
  let html = "";
  let list: "ul" | "ol" | null = null;
  const spans = (ss: readonly Span[]): string =>
    ss.map((s) => {
      let h = esc(s.text);
      if (s.italic) h = `<i>${h}</i>`;
      if (s.bold) h = `<b>${h}</b>`;
      if (s.link) h = `<a href="${esc(s.link)}">${h}</a>`;
      if (s.strike) h = `<s>${h}</s>`;
      if (s.underline) h = `<u>${h}</u>`;
      const css = [s.color ? `color:${cssOfHex(s.color)}` : "", s.scale && s.scale !== 1 ? `font-size:${s.scale * 100}%` : "", s.font ? `font-family:${familyFor(s.font)}` : ""].filter(Boolean).join(";");
      return css ? `<span style="${css}">${h}</span>` : h;
    }).join("");
  // Lists nest: a stack of the open lists; an item stays open until the next one (it may hold a deeper list).
  const stack: Array<"ul" | "ol"> = [];
  const closeTo = (depth: number): void => {
    while (stack.length > depth) html += `</li></${stack.pop()}>`;
  };
  for (const b of blocks) {
    const l = b.type === "ul" || b.type === "ol" ? b.type : null;
    if (!l) {
      closeTo(0);
      const tag = b.type === "p" ? "div" : b.type;
      html += `<${tag}>${spans(b.spans) || "<br>"}</${tag}>`;
      continue;
    }
    const depth = (b.level ?? 0) + 1;
    closeTo(depth);
    if (stack.length === depth) {
      html += "</li>";
      if (stack[depth - 1] !== l) {
        html += `</${stack.pop()}>`;
        stack.push(l);
        html += `<${l}>`;
      }
    }
    while (stack.length < depth) {
      stack.push(l);
      html += `<${l}>`;
    }
    html += `<li${b.check === undefined ? "" : ` data-check="${b.check}"`}>${spans(b.spans)}`;
  }
  closeTo(0);
  return html;
}

const HEADING: Record<string, BlockType> = { H1: "h1", H2: "h2", H3: "h3", H4: "h4", H5: "h5", H6: "h6" };

/** Read the editing surface back into blocks; styles come from the computed style of each text run. */
export function domToBlocks(root: HTMLElement): Block[] {
  const blocks: Block[] = [];
  let cur: { type: BlockType; spans: Span[]; level?: number; check?: boolean } | null = null;
  const end = (): void => {
    if (cur?.spans.length) blocks.push(cur);
    cur = null;
  };
  const start = (type: BlockType, level = 0, check?: boolean): void => {
    end();
    cur = { type, spans: [], ...(level ? { level } : {}), ...(type === "ul" && check !== undefined ? { check } : {}) };
  };
  /** The address of the link an element sits in (a browser may have made one of its own: only a safe one is kept). */
  const linkOf = (el: HTMLElement): string | undefined => {
    const href = el.closest("a")?.getAttribute("href") ?? "";
    return isLinkUrl(href) ? href : undefined;
  };
  const rootColor = getComputedStyle(root).color;
  const rootWeight = Number(getComputedStyle(root).fontWeight);
  const rootStyle = getComputedStyle(root).fontStyle;
  const firstFamily = (css: string): string => (css.split(",")[0] ?? "").trim().replace(/^["']|["']$/g, "");
  const rootFamily = firstFamily(getComputedStyle(root).fontFamily);
  /** The library font the words are set in when it is not the text's own (the editor draws it by its CSS family). */
  const fontOf = (css: string): string | undefined => (firstFamily(css) === rootFamily ? undefined : hashOfFamily(firstFamily(css)));
  const rootPx = parseFloat(getComputedStyle(root).fontSize);
  /** Whether an element, or one it sits in (up to the box), is decorated with `line` (underline, line-through). */
  const decorated = (el: HTMLElement | null, line: string): boolean => {
    // (a link is underlined by being a link: that is not an underline of the words)
    for (; el && el !== root; el = el.parentElement) if (el.tagName !== "A" && getComputedStyle(el).textDecorationLine.includes(line)) return true;
    return false;
  };
  const blank = (): void => {
    end();
    blocks.push({ type: "p", spans: [] });
  };
  /** A line ends here: with nothing on it, it is a blank line. */
  const lineBreak = (type: BlockType): void => (type === "ul" || type === "ol" || (cur && (cur as { spans: Span[] }).spans.length) ? end() : blank());
  const walk = (n: Node, type: BlockType, blockPx = rootPx, level = 0): void => {
    if (n.nodeType === Node.TEXT_NODE) {
      // (Shift+Enter: Chromium types a line break into the words themselves)
      (n as Text).data.split(/\r?\n/).forEach((line, i) => {
        if (i) lineBreak(type);
        words(n, line.replace(/[\u00a0\r]/g, " "), type, blockPx, level);
      });
      return;
    }
    if (!(n instanceof HTMLElement)) return;
    const tag = n.tagName;
    if (tag === "BR") return lineBreak(type);
    if (tag === "UL" || tag === "OL") {
      end();
      // (a list inside an item is one level deeper)
      for (const c of n.childNodes) walk(c, tag === "UL" ? "ul" : "ol", blockPx, type === "ul" || type === "ol" ? level + 1 : 0);
      return end();
    }
    const block = HEADING[tag] ?? (tag === "LI" || tag === "DIV" || tag === "P" ? type : null);
    // (a line with nothing on it: kept, as one typed between two others is)
    if (block && block !== "ul" && block !== "ol" && !/\S/.test(n.textContent ?? "") && !n.querySelector("div, p, ul, ol, h1, h2, h3, h4, h5, h6")) return blank();
    if (block) {
      start(block, level, tag === "LI" && (n as HTMLElement).hasAttribute("data-check") ? (n as HTMLElement).dataset["check"] === "true" : undefined);
      const px = parseFloat(getComputedStyle(n).fontSize) || blockPx;
      for (const c of n.childNodes) walk(c, block, px, level);
      return end();
    }
    for (const c of n.childNodes) walk(c, type, blockPx, level);
  };
  const words = (n: Node, text: string, type: BlockType, blockPx: number, level: number): void => {
    if (!text) return;
    if (!cur) start(type, level);
    const el = n.parentElement!;
    const cs = getComputedStyle(el);
    const scale = Math.round((parseFloat(cs.fontSize) / blockPx) * 10000) / 10000;
    const link = linkOf(el);
    cur!.spans.push({
      text,
      bold: Number(cs.fontWeight) >= 600 && Number(cs.fontWeight) > rootWeight,
      italic: cs.fontStyle !== rootStyle,
      ...(decorated(el, "underline") ? { underline: true } : {}),
      ...(decorated(el, "line-through") ? { strike: true } : {}),
      ...(cs.color !== rootColor ? { color: hexOfCss(cs.color) } : {}),
      ...(Math.abs(scale - 1) > 0.004 ? { scale } : {}),
      ...(fontOf(cs.fontFamily) ? { font: fontOf(cs.fontFamily)! } : {}),
      ...(link ? { link } : {}),
    });
  };
  for (const c of root.childNodes) walk(c, "p");
  end();
  return blocks;
}

/** "#rrggbb" or "#rrggbbaa" from a computed `rgb()` or `rgba()` colour. */
export function hexOfCss(css: string): string {
  const m = /rgba?\(([^)]+)\)/.exec(css);
  if (!m) return "#000000";
  const [r = 0, g = 0, b = 0, a = 1] = m[1]!.split(/[,/\s]+/).filter(Boolean).map(Number);
  const h = (v: number): string => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}${a < 1 ? h(a * 255) : ""}`;
}

/** A CSS colour from "#rrggbb" or "#rrggbbaa". */
export function cssOfHex(hex: string): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const a = hex.length === 9 ? Math.round((parseInt(hex.slice(7), 16) / 255) * 1000) / 1000 : 1;
  return a < 1 ? `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})` : `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}
