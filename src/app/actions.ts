import { plural } from "../doc/plural";
import { biggestClosed, fittedInShape, fittedOnPath, parentOf, subArea, textsInShapes } from "../doc/text-in-shape";
import { desktopBridge } from "../storage/desktop-bridge";
import { levelsBetween } from "../core/frames";
import { isArtFile } from "../assets/art-preview";
import { beginProgress } from "./progress";
import { withStyleLinks } from "../doc/style-links";
import { balloonLook, tailsOffBox, tailsOnBox, withBalloonLook, type BalloonLook, type BalloonSpec, type Box } from "../doc/balloon-geometry";
import { newLinkObject, withBalloonLinks, type BalloonLink } from "../doc/balloon-link";
import { hasCorners, paramsOf, withRadius, withShapeParams, type ShapePatch } from "../doc/shape-params";
import { rectSubs, DEFAULT_INNER, type Radius } from "../doc/path";
import { canRound, nodesIn, roundCorners } from "../doc/rounding";
import type { AlignChoice, CapChoice, JoinChoice } from "../doc/stroke-look";
import { alignChoice, capChoice, dashChoice, joinChoice, lookFromChoices } from "../doc/stroke-look";
import type { DashChoice, StrokeLook } from "../doc/stroke-look";
import { normalizeTags } from "../assets/asset-catalog";
import { renamedTag, tagFormatNote, tagIsOrUnder } from "../doc/tags";
import { isCard } from "../assets/file-kind";
import * as D from "../core/dyadic";
import { screenToWorld } from "../core/camera";
import type { DocumentStore } from "../doc/document-store";
import type { BlendMode, CanvasObject, ImageObject, InitialPaint, InitialShape, MediaState, PathObject, StrokeObject, TextObject } from "../doc/model";
import { fitWidth, withLook, lookOf, overflowsShape, sameLook } from "../text/text-style";
import type { TextLook } from "../text/text-style";
import { textOutline } from "../text/outline";
import type { GradientStop, Paint } from "../doc/paint";
import { isGradient, solidOf } from "../doc/paint";
import { allEmphasised, plainText } from "../text/markdown";
import { kindName } from "../search/kind-name";
import type { BoolOp } from "../doc/boolean";
import { boolGroupsOf, isBoolMember, isResult, operandOf, resultOf } from "../doc/boolean-group";
import { ancestorsOf, descendantsOf, isContainer, isMaskSheet, rootsOf, withDescendants } from "../doc/containers";
import { MAX_SCALE, MAX_SOURCE_OBJECTS, MIN_SCALE, isTexture, newTexture, repeats, texturesOf, varyOf } from "../doc/texture";
import type { Frame } from "../core/frames";
import { repeatOf } from "../render/texture";
import { planLayerMove, type LayerPlace } from "../doc/layer-move";
import { cleanAdjust, cropOf, isNeutral, reachFraction } from "../doc/adjust";
import type { Adjust } from "../doc/adjust";
import { uncrop } from "../doc/crop";
import { renderedPicture, setAdjustPreviewing } from "../render/adjust-image";
import { DEFAULT_INK, newInk } from "../render/ink";
import { MITER_LIMIT, NODE, type Arrow, drawnParams, drawnSubs, geometryBounds, type SubPath } from "../doc/path";
import { fitPolyline, simplifySub } from "../doc/fit-curve";
import { penShape } from "../doc/pen-line";
import { alignedOutlineOf, joinedOutline, outlineOf } from "../doc/outline-stroke";
import { divideShapes, pathLookOf } from "../doc/divide";
import { remadePatterns } from "./pattern";
import { buildNetwork, regionFillAt, withRegionFill } from "../doc/network";
import { regionIn } from "../doc/boolean-group";
import type { WidthProfile } from "../doc/stroker";
import { angularCount, meshCount, exportSvg } from "./svg-export";
import { pdfVectorOf } from "./pdf-vector";
import type { PdfVector } from "./pdf-vector";
import type { ExportTarget } from "./export-render";
import type { ObjectId } from "../doc/model";
import { isMaskObject, maskMembers } from "../doc/masks";
import { parseCssPaint } from "./css-paint";
import { type SvgShape, parseSvg } from "./svg-import";
import { piecesOf } from "../doc/path-pieces";
import { NOTE_PAGE_PIXEL_W, backdropOffered, pivotOf } from "../doc/model";
import { MAX_NAME_LENGTH, editSubs, inkStyle, expressObjectIn, homeObject, localBounds, newObjectId, pathSubs, strokePoints } from "../doc/model";
import { worldBounds, scaleAbout, layoutTimes } from "../doc/edit-ops";
import { planSheetScale } from "../doc/constraints";
import { DEFAULT_LAYOUT, guessLayout, isLaidOut, layOutSheet, layoutNow, type LaidOutSheet } from "../doc/auto-layout";
import { ownerOf } from "../doc/belongs";
import type { LayoutPatch, SheetLayout } from "../doc/model";
import { localToWorld, mirrored, normalizeUnit, placeAbove, unionBounds, restack, rotateAbout, translate } from "../doc/edit-ops";
import { expandToUnits, groupObjects, ungroupObjects, unitKey } from "../doc/groups";
import type { AlignKey, GapKey, SortKey, Unit } from "../doc/arrange";
import { buildPayload, copyInPlace, ClipboardError, instantiate, parsePayload } from "../doc/clipboard";
import { isOwnWriting, writeSystemClipboard } from "./system-clipboard";
import type { ClipboardPayload } from "../doc/clipboard";
import { depthOf } from "../core/frames";
import { GAP_FRACTION, alignUnits, arrangeGrid, distributeUnits, gridCells, gridShape } from "../doc/arrange";
import type { AssetLibrary, AssetRecord } from "../assets/asset-library";
import { duplicateNotice } from "../assets/asset-library";
import { selectionKey, type EditorState } from "./editor-state";
import type { ViewState } from "./view-state";
import { dividable, selected } from "./actions/shared";
import { releaseSheets } from "./actions/masks";
import { asOne, outOfOne } from "../doc/one-group";
// (groups of actions in modules of their own, B34: what they export is the app's as before)
export * from "./actions/masks";
export * from "./actions/gaps";

/** User-level commands shared by keyboard shortcuts, toolbar and tests. */

export function undo(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  if (editor.perspective?.past.length) return editor.perspective.back(); // (nothing of it is stored yet: its own drags are taken back first)
  const tx = doc.undo();
  // Undoing a delete brings the items back selected (every kind), so they can be moved or deleted again at once.
  const back = tx ? [...tx.after].flatMap(([id, o]) => (o === null && tx.before.get(id) && doc.get(id) ? [id] : [])) : [];
  if (back.length) editor.select(back);
  else pruneSelection(doc, editor);
}

export function redo(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  doc.redo();
  pruneSelection(doc, editor);
}

export function pruneSelection(doc: DocumentStore, editor: EditorState): void {
  for (const id of [...editor.selection]) if (!doc.get(id)) editor.selection.delete(id);
  editor.changed();
}

export function deleteSelection(doc: DocumentStore, editor: EditorState): string | null {
  if (editor.selection.size && editor.blockEdit()) return null;
  const ids = [...editor.selection].filter((id) => doc.get(id));
  if (!ids.length) return null;
  // (all that an objects fill which stays is made of, deleted: hidden instead, or it would be gone, as it draws hidden
  // sources. A part of it goes, and the fill is made of the rest; what is hidden already is deleted)
  const going = new Set(ids), used = new Set<ObjectId>();
  for (const o of doc.all()) {
    for (const t of going.has(o.id) ? [] : texturesOf(o)) {
      const src = t.src.kind === "objects" ? t.src.ids : [];
      if (src.length && !src.some((id) => doc.get(id) && !going.has(id))) for (const id of src) if (going.has(id)) used.add(id);
    }
  }
  const kept = [...used].map((id) => doc.get(id)!).filter((o) => !o.hidden);
  for (const o of kept) going.delete(o.id);
  for (const o of kept) for (const a of ancestorsOf((id) => doc.get(id), o)) going.delete(a.id);
  const put = kept.map((o) => ({ ...o, hidden: true }) as CanvasObject);
  if (!going.size && !put.length) return null;
  doc.commit(doc.transaction(ids.length === 1 ? "Delete object" : `Delete ${ids.length} objects`, put, [...going]));
  editor.select([]);
  if (!put.length) return null;
  const say = `${put.length === 1 ? "One item is" : `${put.length} items are`} what an objects fill is made of: hidden, not deleted, so the fill stays. Delete ${put.length === 1 ? "it" : "them"} from Layers to remove the fill too.`;
  editor.message = say;
  editor.changed();
  return say;
}

/** Group the selection (at least two units) into one group at the level the user is working at. */
export function groupSelection(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  // (a sheet with what is on it is one thing: the sheets are grouped, and what is on them goes with them as it is)
  const objs = rootsOf(selected(doc, editor));
  const level = editor.entered.length;
  if (new Set(objs.map((o) => o.groups?.[level] ?? o.id)).size < 2) return;
  // (as design tools: the group goes where its topmost thing is, on the same sheet, all of it together in the stacking order)
  const all = doc.ordered();
  const parent = objs.at(-1)!.parent;
  const whole = new Set([...objs.map((o) => o.id), ...descendantsOf(all, new Set(objs.map((o) => o.id)))]);
  const at = all.flatMap((o, i) => (whole.has(o.id) ? [i] : []));
  let under = at.at(-1)!;
  while (under >= 0 && whole.has(all[under]!.id)) under--;
  const below = all[under];
  const apart = !!below && at[0]! < under;
  const placed = new Map((apart ? placeAbove(all, all.filter((o) => whole.has(o.id)), below) : []).map((o) => [o.id, o]));
  for (const o of groupObjects(objs, level)) {
    const { parent: _p, ...rest } = o;
    placed.set(o.id, { ...rest, z: placed.get(o.id)?.z ?? o.z, ...(parent !== undefined ? { parent } : {}) } as CanvasObject);
  }
  doc.commit(doc.transaction(`Group ${plural(objs.length, "object")}`, [...placed.values()]));
  editor.changed();
}

/** Dissolve the selected groups (one level): the members stay selected. */
export function ungroupSelection(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  // (the groups of the sheets selected, not those of what is on them)
  const changed = ungroupObjects(rootsOf(selected(doc, editor)), editor.entered.length);
  if (!changed.length) return releaseSheets(doc, editor); // (no group: a sheet is taken away from under what is on it, as design tools ungroup a frame)
  doc.commit(doc.transaction("Ungroup", changed));
  editor.changed();
}

/** Bring the selection to the front, or send it to the back, of the paint order. */
export function arrangeSelection(doc: DocumentStore, editor: EditorState, to: "front" | "back"): void {
  if (editor.blockEdit()) return;
  const objs = selected(doc, editor);
  if (!objs.length) return;
  doc.commit(doc.transaction(to === "front" ? "Bring to front" : "Send to back", restack(objs, doc.ordered(), to)));
  editor.changed();
}

export type LayoutCommand = { grid: SortKey; gap?: GapKey } | { align: AlignKey } | { distribute: "x" | "y" };

const LABELS: Record<SortKey, string> = { "name-asc": "A to Z", "name-desc": "Z to A", date: "by date added", size: "by size", type: "by type", stack: "in stacking order" };

/**
 * The selection as units (a group at the level being worked at, else one object) in one frame, without locked ones. Items in different frames
 * are put in the first one's frame exactly (`homed` says they were, so the results go back to the frames that suit them). `within`: the box of
 * the group the unit is in (the one being worked in, or the boolean group the picked shapes are shapes of), which a single unit is lined up with.
 */
function layoutUnits(doc: DocumentStore, editor: EditorState, names: ReadonlyMap<string, { name: string; date: number }>): { units: Unit[]; within: ReturnType<typeof unionBounds>; homed: boolean } | string {
  // (a boolean group's result is derived from its shapes and never moves by itself)
  const chosen = selected(doc, editor);
  const picked = chosen.filter((o) => !o.locked && !isResult(o));
  let level = editor.entered.length;
  // Shapes picked inside one boolean group (in the Layers list, say, without entering it) are lined up with each other, not as the one unit the group is.
  // A boolean group picked as a whole (its result is picked with its shapes) is one unit: it is lined up with what else is picked, or not at all alone.
  const gid = picked[0]?.groups?.[level];
  if (gid && picked.length >= 1 && picked.every((o) => o.groups?.[level] === gid && o.boolOps?.[gid]) && !chosen.some((o) => isResult(o) && o.result === gid)) level += 1;
  const container = level > 0 ? picked[0]?.groups?.[level - 1] : undefined;
  const f0 = picked[0]?.frame ?? doc.space.world;
  const homed = new Set(picked.map((o) => o.frame?.id ?? 0)).size > 1;
  let objs: CanvasObject[];
  let around: CanvasObject[] = [];
  try {
    objs = homed ? picked.map((o) => expressObjectIn(o, f0)) : picked;
    if (container) around = [...doc.all()].filter((o) => o.groups?.includes(container) && !isResult(o) && !o.hidden).map((o) => (homed || (o.frame ?? doc.space.world) !== f0 ? expressObjectIn(o, f0) : o));
  } catch {
    return "These objects are too far apart in size to arrange together.";
  }
  const byUnit = new Map<string, CanvasObject[]>();
  for (const o of objs) {
    const k = unitKey(o, level);
    (byUnit.get(k) ?? byUnit.set(k, []).get(k)!).push(o);
  }
  const nameOf = (o: CanvasObject): string => (o.kind === "image" ? (names.get(o.assetId)?.name ?? "") : o.kind === "text" ? plainText(o.md, 40).trim() : "");
  const units = [...byUnit.values()].map((objects) => {
    const first = objects[0]!;
    const date = first.kind === "image" ? names.get(first.assetId)?.date : undefined;
    return { objects, name: nameOf(first), ...(date !== undefined ? { date } : {}) };
  });
  // One item with no group around it but on a sheet is lined up with the sheet (its parent, whatever it holds).
  let within = around.length ? unionBounds(around) : null;
  const parent = units.length === 1 ? objs[0]?.parent : undefined;
  const sheet = parent !== undefined ? doc.get(parent) : undefined;
  if (!within && sheet) {
    try {
      within = worldBounds(expressObjectIn(sheet, f0));
    } catch {
      return "That object is too far from its sheet in size to line it up with it.";
    }
  }
  return { units, within, homed };
}

/**
 * Arrange the selection in a grid, or align or distribute it, as one undoable step of exact translations. `names`
 * maps an image's content hash to its file name and when it was added (for sorting by name or date).
 */
export function layoutSelection(doc: DocumentStore, editor: EditorState, cmd: LayoutCommand, names: ReadonlyMap<string, { name: string; date: number }> = new Map()): void {
  if (editor.blockEdit()) return;
  // Things a sheet lays out are placed by it (ADR 0194): an order becomes its rule; lining them up by hand would be undone at once.
  const onSheet = laidOutSheetOfSelection(doc, editor);
  if (onSheet) {
    if ("grid" in cmd) return orderLaidOutSheet(doc, editor, onSheet, cmd.grid, new Map([...names].map(([h, v]) => [h, v.date])));
    editor.message = "Their sheet places them: change its alignment in the bar, or keep one out of the layout.";
    editor.changed();
    return;
  }
  const laid = layoutUnits(doc, editor, names);
  if (typeof laid === "string") {
    editor.message = laid;
    editor.changed();
    return;
  }
  const { units, within, homed } = laid;
  const need = "distribute" in cmd ? 3 : 2;
  // One item can still be aligned: with what holds it (the group being worked in, the boolean group it is a shape of, or its sheet).
  const alone = "align" in cmd && units.length === 1 && within !== null;
  if (units.length < need && !alone) {
    editor.message = `Select at least ${need} items to ${"distribute" in cmd ? "distribute" : "grid" in cmd ? "arrange" : "align"}${"align" in cmd ? ", or one inside a group or on a sheet to line it up with it" : ""}.`;
    editor.changed();
    return;
  }
  const out = "grid" in cmd ? arrangeGrid(units, cmd.grid, cmd.gap) : "align" in cmd ? alignUnits(units, cmd.align, alone ? (within ?? undefined) : undefined) : distributeUnits(units, cmd.distribute);
  if (!out.length) return; // already in place
  const moved = homed ? out.map((o) => homeObject(o, doc.space)) : out;
  const label = "grid" in cmd ? `Arrange ${units.length} objects in a grid ${LABELS[cmd.grid]}` : "align" in cmd ? `Align ${cmd.align}` : `Distribute ${cmd.distribute === "x" ? "horizontally" : "vertically"}`;
  doc.commit(doc.transaction(label, moved));
  editor.changed();
}

// ---- copy, cut, paste, duplicate (ADR 0038) ------------------------------------------------
const CLIP_KEY = "canvast.clipboard";
let inMemory: { payload: ClipboardPayload; text: string } | null = null;
/** The library files of the pictures copied on the canvas last (the reference window pastes them, ADR 0207). */
export const copiedPictureHashes = (): string[] => (inMemory?.payload.objects ?? []).flatMap((o) => (o["kind"] === "image" && typeof o["assetId"] === "string" ? [o["assetId"] as string] : []));
let pastes = 0;
/** CSS px each repeated paste (or duplicate) is moved down and right, so copies do not hide each other. */
const PASTE_STEP_PX = 24;

/** What other apps see on the clipboard as text: the Markdown of copied texts, the SVG of copied shapes (given to copySelection), else a short description. */
const clipboardText = (objs: readonly CanvasObject[]): string => {
  const md = objs.flatMap((o) => (o.kind === "text" ? [o.md] : []));
  return md.length ? md.join("\n\n") : `canvast: ${objs.length} object${objs.length === 1 ? "" : "s"}`;
};

/**
 * What a copy of the selection takes: the selected objects (not locked ones), the words in a shape or along a path that is taken too, and
 * the connectors whose two balloons are both taken. A connector without both its balloons stays behind, and the piece that covers a
 * neck is always made again from its connector.
 */
function copiedObjects(doc: DocumentStore, editor: EditorState): CanvasObject[] {
  const picked = selected(doc, editor).filter((o) => !o.locked).map((o) => o.id), ids = new Set(picked.some((id) => isContainer(doc.get(id))) ? withDescendants(doc.all(), picked) : picked); // (a sheet is copied with what is on it)
  if (!ids.size) return [];
  const linkOf = (o: CanvasObject) => (o.kind === "path" ? o.params?.link : undefined);
  for (const o of doc.all()) {
    if (o.kind === "text" && !o.hidden && parentOf(o) !== undefined && ids.has(parentOf(o)!)) ids.add(o.id);
    const l = linkOf(o);
    if (l && l.cover === undefined && ids.has(l.a) && ids.has(l.b)) ids.add(o.id);
  }
  return doc.ordered().filter((o) => {
    if (!ids.has(o.id)) return false;
    const l = linkOf(o);
    return !l || (l.cover === undefined && ids.has(l.a) && ids.has(l.b));
  });
}

/** Put the selection on the clipboard (the event's, when copying from a copy or cut event). Returns false when nothing is selected. */
export function copySelection(doc: DocumentStore, editor: EditorState, view: ViewState, e?: ClipboardEvent, plain?: string, cutting = false): boolean {
  const objs = copiedObjects(doc, editor);
  if (!objs.length) return false;
  const depth = depthOf(view.frameCamera);
  const payload = buildPayload(objs, view.frame, Number(depth.levels) + depth.frac, view.frameCamera.z);
  const text = plain ?? clipboardText(objs);
  inMemory = { payload, text };
  ownClipboard = true;
  pastes = 0;
  try {
    // Another tab of the same browser profile can paste it too (the system clipboard only carries the text).
    localStorage.setItem(CLIP_KEY, JSON.stringify({ payload, text }));
  } catch {
    // too large or storage unavailable: this tab still has it
  }
  // (the desktop app's real copy follows at once; a line saying how many objects would be what an early paste gets. A browser's paste here needs it, to know its own.
  // A cut has no copy following it: its text always goes, or the clipboard keeps what was there before and a paste takes that.)
  if (cutting || !desktopBridge() || !isPlaceholderText(text)) e?.clipboardData?.setData("text/plain", text);
  editor.message = `${cutting ? "Cut" : "Copied"} ${plural(objs.length, "object")}`;
  editor.changed();
  return true;
}

/** The text copySelection put on the system clipboard (what a paste must find there to know the copy is still ours). */
export const copiedText = (): string | null => inMemory?.text ?? null;

/** What a copy put on the system clipboard turned out to be (a note's words, read after the copy event): a paste here still knows its objects by it. */
export function setCopiedText(text: string): void {
  if (!inMemory) return;
  inMemory = { ...inMemory, text };
  try {
    localStorage.setItem(CLIP_KEY, JSON.stringify(inMemory));
  } catch {
    // too large or storage unavailable: this tab still has it
  }
}

/** Copy the selection and delete it, as one undo step for the delete. */
export function cutSelection(doc: DocumentStore, editor: EditorState, view: ViewState, e?: ClipboardEvent, plain?: string): boolean {
  if (editor.blockEdit()) return false;
  // (what was copied goes, the words of a balloon too: left behind, they would be there twice after the paste; its connectors go with it)
  const taken = copiedObjects(doc, editor).map((o) => o.id);
  if (!copySelection(doc, editor, view, e, plain, true)) return false;
  doc.commit(doc.transaction(taken.length === 1 ? "Cut object" : `Cut ${taken.length} objects`, [], taken));
  editor.select([]);
  return true;
}

/** The clipboard this tab can paste, if the system clipboard's text is still what was copied (or is not text at all). */
function readClipboard(systemText: string | null): ClipboardPayload | null {
  let own = inMemory;
  if (!own) {
    try {
      const s = JSON.parse(localStorage.getItem(CLIP_KEY) ?? "null") as { payload: unknown; text: string } | null;
      const payload = s && parsePayload(JSON.stringify(s.payload));
      if (payload) own = { payload, text: s.text };
    } catch {
      own = null;
    }
  }
  if (!own) return null;
  if (ownClipboard && own === inMemory) return own.payload; // (copied here, and nothing else since)
  // Something else was copied since (outside canvast, or another tab's text): that is not ours to paste.
  const lines = (s: string): string => s.replace(/\r\n?/g, "\n"); // (a system may write line ends its own way)
  return systemText !== null && systemText !== "" && lines(systemText) !== lines(own.text) ? null : own.payload;
}

/** Whether canvast has objects to paste for this paste event's system clipboard text. */
export const canPaste = (systemText: string | null): boolean => readClipboard(systemText) !== null;

/**
 * Paste the copied objects centred under the pointer (on the middle of the view when the pointer has not been over it yet, each repeat
 * shifting them a little), as big as they are (as one undo step). They become the selection. Returns false if there is nothing to paste.
 */
export function pasteObjects(doc: DocumentStore, editor: EditorState, view: ViewState, systemText: string | null = null, inPlaceOffset = true): boolean {
  if (editor.blockEdit()) return false;
  const payload = readClipboard(systemText);
  if (!payload) return false;
  const cam = view.camera;
  const vp = view.viewport;
  const shift = PASTE_STEP_PX * pastes;
  const p = editor.pointerAt;
  const to = p ?? { x: vp.width / 2 + (inPlaceOffset ? shift : 0), y: vp.height / 2 + (inPlaceOffset ? shift : 0) };
  const at = screenToWorld(cam, vp, to);
  const depth = depthOf(view.frameCamera);
  try {
    // (on the sheet under the pointer, as what is dragged there goes on it, never still on the one it came from: that cut it off, or its auto
    // layout moved it back into its row. Not on a sheet that was copied itself: its copy goes beside it)
    const onto = editor.sheetUnder?.(to, new Set(payload.objects.map((o) => String(o["id"])))) ?? null;
    const { objects, moved } = instantiate(payload, doc.space, doc.topZ(), { frame: view.frame, at, depth: Number(depth.levels) + depth.frac, zoom: view.frameCamera.z, view: Math.max(vp.width, vp.height), onto });
    doc.commit(doc.transaction(`Paste ${plural(objects.length, "object")}`, objects));
    editor.select(objects.map((o) => o.id));
    editor.message = moved ? "" : "Pasted in place (copied from a different space)";
    pastes++;
  } catch (e) {
    if (!(e instanceof ClipboardError)) throw e;
    editor.message = e.message;
  }
  editor.changed();
  return true;
}

/** Copy and paste the selection in one step (Ctrl+D): the copy lands a little down and right of the original. */
export function duplicateSelection(doc: DocumentStore, editor: EditorState, view: ViewState, stepPx = PASTE_STEP_PX): void {
  if (editor.blockEdit()) return;
  const objs = copiedObjects(doc, editor);
  if (!objs.length) return;
  // (exactly on the originals, an Alt-drag's: nothing to place)
  if (stepPx === 0) {
    const copies = copyInPlace(objs, doc.space, doc.topZ()), was = doc.revision;
    editor.copying = true;
    try {
      doc.commit(doc.transaction(`Duplicate ${copies.length} object${copies.length === 1 ? "" : "s"}`, copies));
    } finally {
      editor.copying = false;
    }
    editor.copiedFrom = { of: new Map(copies.map((o, i) => [o.id, objs[i]!.id])), was, revision: doc.revision };
    editor.select(copies.map((o) => o.id));
    return editor.changed();
  }
  // Not through the clipboard, which keeps what was copied: the copy lands where the original is, a little offset.
  const depth = depthOf(view.frameCamera);
  const payload = buildPayload(objs, view.frame, Number(depth.levels) + depth.frac, view.frameCamera.z);
  const cam = view.camera;
  const centre = payload.centre;
  const at = centre
    ? { x: D.add(D.parse(centre[0]), D.shift(D.fromNumber(stepPx / 2 ** cam.zf), -cam.zi)), y: D.add(D.parse(centre[1]), D.shift(D.fromNumber(stepPx / 2 ** cam.zf), -cam.zi)) }
    : screenToWorld(cam, view.viewport, { x: view.viewport.width / 2, y: view.viewport.height / 2 });
  try {
    const { objects } = instantiate(payload, doc.space, doc.topZ(), { frame: view.frame, at, depth: Number(depth.levels) + depth.frac });
    doc.commit(doc.transaction(`Duplicate ${objects.length} object${objects.length === 1 ? "" : "s"}`, objects));
    editor.select(objects.map((o) => o.id));
  } catch (e) {
    if (!(e instanceof ClipboardError)) throw e;
    editor.message = e.message;
  }
  editor.changed();
}

/** Hide or lock the selected objects (they leave the selection: hidden ones cannot be seen, locked ones cannot be picked). */
export function setFlag(doc: DocumentStore, editor: EditorState, flag: "hidden" | "locked"): void {
  if (editor.blockEdit()) return;
  const objs = selected(doc, editor);
  if (!objs.length) return;
  doc.commit(doc.transaction(flag === "hidden" ? "Hide" : "Lock", objs.map((o) => ({ ...o, [flag]: true }) as CanvasObject)));
  editor.select([]);
}

/** Set or clear a flag on specific objects (the Layers panel's eye and lock). */
export function setFlagOn(doc: DocumentStore, editor: EditorState, ids: readonly string[], flag: "hidden" | "locked", on: boolean): void {
  if (editor.blockEdit()) return;
  const objs = ids.map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o && !!o[flag] !== on);
  if (!objs.length) return;
  const label = flag === "hidden" ? (on ? "Hide" : "Show") : on ? "Lock" : "Unlock";
  doc.commit(
    doc.transaction(
      label,
      objs.map((o) => {
        const { [flag]: _old, ...rest } = o;
        return (on ? { ...rest, [flag]: true } : rest) as CanvasObject;
      }),
    ),
  );
  if (on && flag === "hidden") for (const o of objs) editor.selection.delete(o.id);
  editor.changed();
}

/** Set the opacity of specific objects (the Layers panel's slider); one undo step. */
export function setOpacityOn(doc: DocumentStore, editor: EditorState, ids: readonly string[], opacity: number, final = true): void {
  if (editor.blockEdit()) return;
  const objs = outOfOne((id) => doc.get(id), ids).map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o && o.opacity !== opacity);
  if (!final) return showReplaced(editor, objs.map((o) => ({ ...o, opacity })));
  editor.preview = { kind: "none" };
  if (objs.length) doc.commit(doc.transaction("Set opacity", objs.map((o) => ({ ...o, opacity }))));
  editor.changed();
}

/** Items faded or blended as one picture, not each by itself: one undo step. The sheet that holds them, or why not. */
export function setLookAsOne(doc: DocumentStore, editor: EditorState, ids: readonly string[], look: { opacity?: number; blend?: BlendMode | null }): { holder: string } | string {
  if (editor.blockEdit()) return "The canvas cannot be changed now.";
  const one = asOne(doc, ids);
  if (typeof one === "string") return one;
  const { blend: was, ...bare } = one.holder, blend = look.blend === undefined ? was : look.blend;
  doc.commit(doc.transaction("Set the look of a group", [{ ...bare, ...(blend ? { blend } : {}), ...(look.opacity !== undefined ? { opacity: Math.max(0.01, look.opacity) } : {}) } as PathObject, ...one.kids]));
  editor.changed();
  return { holder: one.holder.id };
}

/** Set the blend mode of specific objects (null = normal); one undo step (ADR 0047). */
export function setBlendOn(doc: DocumentStore, editor: EditorState, ids: readonly string[], blend: BlendMode | null): void {
  if (editor.blockEdit()) return;
  const objs = outOfOne((id) => doc.get(id), ids).map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o && (o.blend ?? null) !== blend);
  if (!objs.length) return;
  doc.commit(
    doc.transaction(
      "Set blend mode",
      objs.map((o) => {
        const { blend: _b, ...rest } = o;
        return (blend ? { ...rest, blend } : rest) as CanvasObject;
      }),
    ),
  );
}

/** Name a layer (an object id) or a group (a group id); an empty name goes back to the automatic label. One undo step (ADR 0047). */
export function renameLayer(doc: DocumentStore, editor: EditorState, key: string, name: string): void {
  if (editor.blockEdit()) return;
  const clean = name.trim().slice(0, MAX_NAME_LENGTH);
  const one = doc.get(key);
  if (one) {
    if ((one.name ?? "") === clean) return;
    const { name: _n, autoName: _a, ...rest } = one;
    doc.commit(doc.transaction("Rename layer", [(clean ? { ...rest, name: clean } : rest) as CanvasObject]));
    return;
  }
  const members = doc.ordered().filter((o) => o.groups?.includes(key));
  if (!members.length || members.every((o) => (o.groupNames?.[key] ?? "") === clean)) return;
  doc.commit(
    doc.transaction(
      "Rename group",
      members.map((o) => {
        const { groupNames, ...rest } = o;
        const { [key]: _old, ...others } = groupNames ?? {};
        const next = clean ? { ...others, [key]: clean } : others;
        return (Object.keys(next).length ? { ...rest, groupNames: next } : rest) as CanvasObject;
      }),
    ),
  );
}

/** Change a media instance's paused position or repeat mode (one undo step); a no-op when nothing changes. */
export function setMedia(doc: DocumentStore, editor: EditorState, id: string, patch: Partial<Pick<MediaState, "t" | "repeat">> & { range?: readonly [number, number] | null; speed?: number }, label = "Media"): void {
  if (editor.blockEdit()) return;
  const o = doc.get(id);
  if (!o || o.kind !== "image" || !o.media) return;
  const { range, speed, ...rest } = patch;
  const { range: oldRange, speed: oldSpeed, ...kept } = o.media;
  const next = range === undefined ? oldRange : (range ?? undefined);
  const rate = speed === undefined ? oldSpeed : speed === 1 ? undefined : Math.max(0.25, Math.min(4, speed));
  const media: MediaState = { ...kept, ...rest, ...(next ? { range: next } : {}), ...(rate ? { speed: rate } : {}) };
  const same = (a?: readonly [number, number], b?: readonly [number, number]): boolean => a?.[0] === b?.[0] && a?.[1] === b?.[1];
  if (media.t === o.media.t && media.repeat === o.media.repeat && same(next, oldRange) && media.speed === o.media.speed) return;
  doc.commit(doc.transaction(label, [{ ...o, media }]));
}

/** Move objects in front of `above` in the paint order (the Layers panel's drag). */
export function moveAbove(doc: DocumentStore, editor: EditorState, ids: readonly string[], aboveId: string): void {
  if (editor.blockEdit()) return;
  const moving = ids.map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o);
  const above = doc.get(aboveId);
  if (!moving.length || !above || moving.some((o) => o.id === aboveId)) return;
  const changed = placeAbove(doc.ordered(), moving, above);
  if (changed.length) doc.commit(doc.transaction("Reorder", changed));
  editor.changed();
}

/** Move Layers rows before, after or inside another row (doc/layer-move.ts): one undo step, or a message saying why not. */
export function moveLayers(doc: DocumentStore, editor: EditorState, keys: readonly string[], target: string, place: LayerPlace): void {
  if (editor.blockEdit()) return;
  const plan = planLayerMove(doc.ordered(), keys, target, place);
  if ("problem" in plan) {
    editor.message = plan.problem;
    editor.changed();
    return;
  }
  if (plan.next.length) doc.commit(doc.transaction(place === "inside" ? "Move into" : "Move in the layers", plan.next));
  editor.changed();
}

/**
 * Put the whole stacking order in the given order (front to back), e.g. a name sort from the Layers panel. Only `z` changes: no
 * position, size or group is touched. One undo step.
 */
export function setStackOrder(doc: DocumentStore, editor: EditorState, order: readonly string[], label: string): void {
  if (editor.blockEdit()) return;
  const byId = new Map(doc.ordered().map((o) => [o.id, o] as const));
  const back = [...order].reverse().filter((id) => byId.has(id));
  const changed: CanvasObject[] = [];
  back.forEach((id, z) => {
    const o = byId.get(id)!;
    if (o.z !== z) changed.push({ ...o, z });
  });
  if (!changed.length) {
    editor.message = "Already in that order";
    editor.changed();
    return;
  }
  doc.commit(doc.transaction(label, changed));
  editor.message = `${label} (${changed.length} changed)`;
  editor.changed();
}

/**
 * Add or remove in-canvas tags (ADR 0062) on objects: one undo step. Tags are tidied the same way as library tags (spaces collapsed,
 * a leading # dropped, case-insensitive duplicates merged). Returns how many objects changed.
 */
export function tagObjects(doc: DocumentStore, editor: EditorState, ids: readonly string[], change: { add?: readonly string[]; remove?: readonly string[] }): number {
  if (editor.blockEdit()) return 0;
  const note = tagFormatNote(change.add ?? []);
  if (note) {
    editor.message = note;
    editor.changed();
  }
  const add = normalizeTags(change.add ?? []);
  const drop = new Set((change.remove ?? []).map((t) => t.replace(/^#+/, "").trim().toLowerCase()));
  const changed: CanvasObject[] = [];
  for (const id of ids) {
    const o = doc.get(id);
    if (!o) continue;
    const next = normalizeTags([...(o.tags ?? []).filter((t) => !drop.has(t.toLowerCase())), ...add]);
    if (next.length === (o.tags ?? []).length && next.every((t, i) => t === o.tags![i])) continue;
    const { tags: _old, ...rest } = o;
    changed.push((next.length ? { ...rest, tags: next } : rest) as CanvasObject);
  }
  if (!changed.length) return 0;
  doc.commit(doc.transaction(add.length ? "Add tags" : "Remove tag", changed));
  editor.changed();
  return changed.length;
}

/** Rename (`target`) or remove (null) the in-canvas tag `key` (lower-cased) on every object of the open canvas, as one undo step (ADR 0070). */
export function changeTagOnCanvas(doc: DocumentStore, editor: EditorState, key: string, target: string | null): number {
  if (editor.blockEdit()) return 0;
  const changed: CanvasObject[] = [];
  for (const o of doc.ordered()) {
    if (!(o.tags ?? []).some((t) => tagIsOrUnder(t, key))) continue;
    const next = normalizeTags((o.tags ?? []).flatMap((t) => (tagIsOrUnder(t, key) ? (target ? [renamedTag(t, key, target)!] : []) : [t])));
    const { tags: _old, ...rest } = o;
    changed.push((next.length ? { ...rest, tags: next } : rest) as CanvasObject);
  }
  if (!changed.length) return 0;
  doc.commit(doc.transaction(target ? "Rename tag" : "Remove tag", changed));
  editor.changed();
  return changed.length;
}

/**
 * Take the turn off the selected items (each about its own middle, so none moves) and, separately, give stretched pictures their
 * own proportions back (the same width and middle, the height of the original). One undo step each. Return how many changed.
 */
export function resetRotation(doc: DocumentStore, editor: EditorState): number {
  if (editor.blockEdit()) return 0;
  const turned = selected(doc, editor).filter((o) => !o.locked && o.rot);
  if (!turned.length) return 0;
  const next = turned.map((o) => {
    const pv = pivotOf(o);
    return rotateAbout(o, localToWorld(o, pv.x, pv.y), -(o.rot ?? 0));
  });
  doc.commit(doc.transaction(next.length === 1 ? "Reset rotation" : `Reset rotation of ${next.length} items`, next));
  editor.changed();
  return next.length;
}

const distorted = (o: CanvasObject): o is ImageObject => o.kind === "image" && !o.rot && !o.locked && Math.abs(o.w / o.h / (o.pixelW / o.pixelH) - 1) > 0.002;

export function resetProportions(doc: DocumentStore, editor: EditorState): number {
  if (editor.blockEdit()) return 0;
  const stretched = selected(doc, editor).filter(distorted);
  if (!stretched.length) return 0;
  const next = stretched.map((o): CanvasObject => {
    const h = (o.w * o.pixelH) / o.pixelW;
    // The middle stays where it is: the top moves by half of what the height changes by.
    const anchor = { x: o.anchor.x, y: D.add(o.anchor.y, D.shift(D.fromNumber((o.h - h) / 2), o.unit)) };
    return normalizeUnit({ ...o, h, anchor });
  });
  doc.commit(doc.transaction(next.length === 1 ? "Reset proportions" : `Reset proportions of ${next.length} pictures`, next));
  editor.changed();
  return next.length;
}

/**
 * The selected pictures (stills, video, GIF, sound, note cards) at the size they are placed at, at the current zoom: one pixel of the file (of
 * its crop) for one pixel of the screen, a note card `noteWidth` px wide (Settings > Notes, Note card size). The middle and the turn stay; what is
 * already that size is left out. In the view's frame only (a picture in another frame keeps its size).
 */
export function sizeResets(doc: DocumentStore, editor: EditorState, view: ViewState, noteWidth: (o: ImageObject) => number | null): CanvasObject[] {
  const cam = view.camera;
  const f = 2 ** cam.zf; // (CSS px per local unit at `unit`, as imageAt places)
  const plans = selected(doc, editor).flatMap((o): SizePlan[] => {
    if (o.kind !== "image" || o.locked) return [];
    const unit = -(cam.zi + levelsBetween(o.frame ?? doc.space.world, view.frame)); // (it stays in its own frame: this zoom, as that frame counts it)
    const c = cropOf(o);
    const nw = noteWidth(o);
    const w = (nw ?? c.w) / f;
    // (a note's card: its page back to the width it was placed with, so its words are their first size; as tall as it is laid out)
    const page = nw && o.page ? { pixelW: NOTE_PAGE_PIXEL_W } : {};
    const h = (nw && o.page ? (nw * o.pixelH) / NOTE_PAGE_PIXEL_W : nw ? (nw * c.h) / c.w : c.h) / f;
    const k = 2 ** (o.unit - unit); // (the old size in the new unit)
    const same = Math.abs((o.w * k) / w - 1) < 0.002 && Math.abs((o.h * k) / h - 1) < 0.002 && (!o.page || !nw || o.pixelW === NOTE_PAGE_PIXEL_W);
    return [{ o, same, was: { w: o.w * 2 ** o.unit, h: o.h * 2 ** o.unit }, now: { w: w * 2 ** unit, h: h * 2 ** unit }, mx: middleOf(o.anchor.x, o.w, o.unit), my: middleOf(o.anchor.y, o.h, o.unit), at: (x, y) => normalizeUnit({ ...o, ...page, unit, w, h, anchor: { x: D.sub(x, D.shift(D.fromNumber(w / 2), unit)), y: D.sub(y, D.shift(D.fromNumber(h / 2), unit)) } }) }];
  });
  return plans.every((p) => p.same) ? [] : keptLayout(doc, plans);
}

/** One selected item: its size now and to come (in its frame's units), its middle now, and the item at its new size with its middle at a place of its frame. */
interface SizePlan {
  o: CanvasObject;
  was: { w: number; h: number };
  now: { w: number; h: number };
  same: boolean;
  mx: D.Dyadic;
  my: D.Dyadic;
  at(x: D.Dyadic, y: D.Dyadic): CanvasObject;
}
const middleOf = (a: D.Dyadic, size: number, unit: number): D.Dyadic => D.add(a, D.shift(D.fromNumber(size / 2), unit));

/**
 * The new objects. Several together keep their layout: the middles spread from the group's middle by the least that keeps each pair as far apart as it was, on the
 * side it is apart on. What overlapped may still; nothing is drawn closer. One keeps its own middle.
 */
function keptLayout(doc: DocumentStore, plans: readonly SizePlan[]): CanvasObject[] {
  const inFrame = new Map<unknown, SizePlan[]>();
  for (const p of plans) inFrame.set(p.o.frame ?? doc.space.world, [...(inFrame.get(p.o.frame ?? doc.space.world) ?? []), p]);
  const centreOf = (values: D.Dyadic[]): D.Dyadic => {
    const sorted = [...values].sort(D.cmp);
    return D.shift(D.add(sorted[0]!, sorted[sorted.length - 1]!), -1);
  };
  return [...inFrame.values()].flatMap((group) => {
    const by = D.fromNumber(spreadFor(group));
    const spread = (at: D.Dyadic, centre: D.Dyadic): D.Dyadic => D.add(centre, D.mul(D.sub(at, centre), by));
    const cx = centreOf(group.map((p) => p.mx));
    const cy = centreOf(group.map((p) => p.my));
    return group.map(({ at, mx, my }) => at(spread(mx, cx), spread(my, cy)));
  });
}

/** The least spread (at least 1) that keeps every pair apart by the gap it had, on the side where that takes least. */
export function spreadFor(group: ReadonlyArray<Pick<SizePlan, "was" | "now" | "mx" | "my">>): number {
  let spread = 1;
  for (let i = 0; i < group.length; i++) {
    for (let j = i + 1; j < group.length; j++) {
      const [a, b] = [group[i]!, group[j]!];
      const dx = Math.abs(D.toNumber(D.sub(a.mx, b.mx)));
      const dy = Math.abs(D.toNumber(D.sub(a.my, b.my)));
      const gapX = dx - (a.was.w + b.was.w) / 2;
      const gapY = dy - (a.was.h + b.was.h) / 2;
      if (gapX < 0 && gapY < 0) continue; // (they overlapped: nothing to keep)
      const needX = gapX >= 0 && dx > 0 ? (gapX + (a.now.w + b.now.w) / 2) / dx : Infinity;
      const needY = gapY >= 0 && dy > 0 ? (gapY + (a.now.h + b.now.h) / 2) / dy : Infinity;
      const need = Math.min(needX, needY);
      if (Number.isFinite(need)) spread = Math.max(spread, need);
    }
  }
  return spread;
}

export type SizeAxis = "w" | "h";
export type SizePick = "smallest" | "medium" | "largest";

/** What can take the size of another of the selection: pictures, note cards, shapes, strokes and text. */
export const sizable = (o: CanvasObject): boolean => !o.locked && !isContainer(o) && (o.kind === "image" || o.kind === "path" || o.kind === "stroke" || o.kind === "text");

/** The selected with the width or height of the smallest, the middle or the largest of them, keeping each one's proportions and their layout. */
export function sizeMatches(doc: DocumentStore, editor: EditorState, view: ViewState, axis: SizeAxis, pick: SizePick): CanvasObject[] {
  // (sizes compared as log2 in the camera's frame: items can be at any depth; a flat line has no height to compare)
  const items = selected(doc, editor).filter(sizable).flatMap((o) => {
    const b = worldBounds(o);
    const was = { w: D.toNumber(D.sub(b.max.x, b.min.x)), h: D.toNumber(D.sub(b.max.y, b.min.y)) };
    const size = axis === "w" ? was.w : was.h;
    return size > 0 ? [{ o, b, was, log: Math.log2(size) + levelsBetween(o.frame ?? doc.space.world, view.frame) }] : [];
  });
  if (items.length < 2) return [];
  const logs = items.map((i) => i.log).sort((x, y) => x - y);
  const target = logs[pick === "smallest" ? 0 : pick === "largest" ? logs.length - 1 : Math.floor((logs.length - 1) / 2)]!;
  const plans = items.map(({ o, b, was, log }): SizePlan => {
    const grows = target - log;
    const mx = D.shift(D.add(b.min.x, b.max.x), -1);
    const my = D.shift(D.add(b.min.y, b.max.y), -1);
    const k = 2 ** grows;
    return { o, was, now: { w: was.w * k, h: was.h * k }, same: Math.abs(grows) < 0.003, mx, my, at: (x, y) => translate(scaleAbout(o, { x: mx, y: my }, k, k), D.sub(x, mx), D.sub(y, my)) };
  });
  return plans.every((p) => p.same) ? [] : keptLayout(doc, plans);
}

/** Give the selected the same width or height (`sizeMatches`): one undo step. */
export function matchSize(doc: DocumentStore, editor: EditorState, view: ViewState, axis: SizeAxis, pick: SizePick): void {
  if (editor.blockEdit()) return;
  const next = sizeMatches(doc, editor, view, axis, pick);
  if (!next.length) return;
  doc.commit(doc.transaction(axis === "w" ? `Width of the ${pick}` : `Height of the ${pick}`, next));
  editor.changed();
}

/** Why Reset size has nothing to do: its button says so. */
export function sizeResetBlock(doc: DocumentStore, editor: EditorState, view: ViewState): string {
  const pics = selected(doc, editor).filter((o) => o.kind === "image");
  if (pics.some((o) => o.locked)) return "it is locked";
  return "it already has that size at this zoom";
}

/** Give the selected pictures their placed size back (`sizeResets`): one undo step. Returns how many changed. */
export function resetSize(doc: DocumentStore, editor: EditorState, view: ViewState, noteWidth: (o: ImageObject) => number | null): number {
  if (editor.blockEdit()) return 0;
  const next = sizeResets(doc, editor, view, noteWidth);
  if (!next.length) return 0;
  doc.commit(doc.transaction(next.length === 1 ? "Reset size" : `Reset size of ${next.length} pictures`, next));
  editor.changed();
  return next.length;
}

/** Whether any selected item is turned, or any selected picture stretched (the selection bar shows the reset buttons then). */
export function resettable(doc: DocumentStore, editor: EditorState): { turned: boolean; stretched: boolean; bakeable: boolean } {
  const sel = selected(doc, editor);
  return { turned: sel.some((o) => !o.locked && !!o.rot), stretched: sel.some(distorted), bakeable: sel.some(canApplyRotation) };
}

/** A turned shape whose paint does not depend on its box: its points can take the turn (a gradient or an objects fill is laid out in the box it is turned with). */
const canApplyRotation = (o: CanvasObject): o is PathObject => o.kind === "path" && !o.locked && !!o.rot && o.result === undefined && (o.fill === null || typeof o.fill === "string") && (o.stroke === null || typeof o.stroke === "string");

/**
 * Make the turn of the selected shapes their own: the points are turned and the turn is set to nothing, so a shape looks the same, is "not turned"
 * (its box fits it, and Reset rotation has nothing to undo) and a later turn starts from here. A polygon or star becomes an ordinary path (its numbers
 * were made for the unturned shape). One undo step. Returns how many changed.
 */
export function applyRotation(doc: DocumentStore, editor: EditorState): number {
  if (editor.blockEdit()) return 0;
  const next = selected(doc, editor).filter(canApplyRotation).map((o) => {
    const { rot: _rot, params: _params, ...rest } = o;
    return { ...rest, sub: pathSubs(o), ...(o.base ? { base: editSubs(o) } : {}) } as PathObject;
  });
  if (!next.length) return 0;
  doc.commit(doc.transaction(next.length === 1 ? "Apply rotation" : `Apply rotation of ${next.length} shapes`, next));
  editor.changed();
  return next.length;
}

/** Show every hidden object, or unlock every locked one. */
export function clearFlag(doc: DocumentStore, editor: EditorState, flag: "hidden" | "locked"): void {
  if (editor.blockEdit()) return;
  const flagged = doc.ordered().filter((o) => o[flag]);
  if (!flagged.length) return;
  doc.commit(
    doc.transaction(
      flag === "hidden" ? "Show all" : "Unlock all",
      flagged.map((o) => {
        const { [flag]: _gone, ...rest } = o;
        return rest as CanvasObject;
      }),
    ),
  );
  editor.message = `${flag === "hidden" ? "Showed" : "Unlocked"} ${flagged.length} object${flagged.length === 1 ? "" : "s"}`;
  editor.changed();
}

/** Largest fraction of the viewport a newly placed image may cover. */
const PLACE_MAX_VIEWPORT_FRACTION = 0.6;
/** Largest fraction of the viewport a batch of imported images may cover together. */
const GRID_VIEWPORT_FRACTION = 0.9;
/** Gap between grid cells, as a fraction of the larger cell side. */
const GRID_GAP = 0.08;

/** What kind of media a stored original is when placed; undefined for a plain image (a still GIF is one). */
function mediaKindOf(rec: Pick<AssetRecord, "type" | "frames">): MediaState["kind"] | undefined {
  if (rec.type?.startsWith("video/")) return "video";
  if (rec.type?.startsWith("audio/")) return "audio";
  return rec.type === "image/gif" && (rec.frames ?? 0) > 1 ? "gif" : undefined;
}

/** The image object for `rec` with its top-left corner at screen (x, y) and a size of wPx by hPx CSS px. */
export function imageAt(rec: Pick<AssetRecord, "hash" | "pixelW" | "pixelH" | "type" | "frames"> & { /** Its name in the library now: the layer keeps it from here on. */ placedName?: string; /** When it came into the library: kept, for a layout's date order. */ importedAt?: number }, doc: DocumentStore, view: ViewState, x: number, y: number, wPx: number, hPx: number, z: number): ImageObject {
  const cam = view.camera;
  const f = 2 ** cam.zf; // local unit = 2^-zi world = f CSS px
  const c = screenToWorld(cam, view.viewport, { x, y });
  const unit = -cam.zi;
  const img: ImageObject = {
    id: newObjectId(),
    kind: "image",
    // `c` is in the camera frame's coordinates (ADR 0014).
    ...(view.frame === doc.space.world ? {} : { frame: view.frame }),
    anchor: c,
    unit,
    z,
    opacity: 1,
    attachmentTargetId: null,
    ...(rec.placedName && rec.placedName.length <= MAX_NAME_LENGTH ? { name: rec.placedName, autoName: true as const } : {}),
    ...(rec.importedAt !== undefined && Number.isFinite(rec.importedAt) && rec.importedAt >= 0 ? { added: rec.importedAt } : {}),
    assetId: rec.hash,
    w: wPx / f,
    h: hPx / f,
    pixelW: rec.pixelW,
    pixelH: rec.pixelH,
    // A video is placed paused at its start (never autoplaying), ADR 0041.
    ...(mediaKindOf(rec) ? { media: { kind: mediaKindOf(rec)!, t: 0, repeat: false } } : {}),
  };
  return homeObject(normalizeUnit(img), doc.space) as ImageObject;
}

/** A drawing as paths beside a card: as wide as it, one step of undo. */
export function placeLinesBeside(doc: DocumentStore, editor: EditorState, view: ViewState, from: ImageObject, svg: string, size: { w: number; h: number }): void {
  const gap = from.w * 0.08;
  const where = translate({ ...from, pixelW: size.w, pixelH: size.h, h: (from.w * size.h) / size.w }, D.shift(D.fromNumber(from.w + gap), from.unit), D.ZERO) as ImageObject;
  const { crop: _crop, ...at } = where;
  importSvg(doc, editor, view, svg, at);
}

/** New cards of a file, each showing its own page or view, in rows beside `from` (their width its width); one step of undo. */
export function placeCardViews(doc: DocumentStore, from: ImageObject, items: ReadonlyArray<{ preview: string; size: { w: number; h: number } }>): ImageObject[] {
  const { crop: _crop, name: _name, ...rest } = from;
  const across = Math.ceil(Math.sqrt(items.length));
  const gap = from.w * 0.08;
  const rowH = (row: number): number => Math.max(...items.slice(row * across, (row + 1) * across).map((i) => (from.w * i.size.h) / i.size.w));
  let top = 0;
  const made = items.map((it, i) => {
    const row = Math.floor(i / across);
    if (i > 0 && i % across === 0) top += rowH(row - 1) + gap;
    const dx = (from.w + gap) * (1 + i % across);
    const moved = translate({ ...rest, id: newObjectId(), z: doc.topZ() + 1 + i, preview: it.preview, pixelW: it.size.w, pixelH: it.size.h, h: (from.w * it.size.h) / it.size.w } as ImageObject, D.shift(D.fromNumber(dx), from.unit), D.shift(D.fromNumber(top), from.unit));
    return homeObject(moved, doc.space) as ImageObject;
  });
  doc.commit(doc.transaction(items.length === 1 ? "Place a card" : `Place ${items.length} cards`, made));
  return made;
}

/**
 * Place one new instance of a stored asset at the viewport centre (shifted by
 * `offsetPx`), at the current scale: 1 source pixel = 1 CSS px, shrunk to fit.
 * Placing does not select it or touch any existing object.
 */
export function placeImage(
  rec: Pick<AssetRecord, "hash" | "pixelW" | "pixelH" | "type" | "frames"> & { placedName?: string },
  doc: DocumentStore,
  view: ViewState,
  offsetPx: number,
  label: string,
  tags: readonly string[] = [],
  /** What the card shows of its file (a page, a view), when not its first. */
  preview?: string,
): ImageObject {
  const vp = view.viewport;
  const fit = Math.min(1, (PLACE_MAX_VIEWPORT_FRACTION * vp.width) / rec.pixelW, (PLACE_MAX_VIEWPORT_FRACTION * vp.height) / rec.pixelH);
  const w = rec.pixelW * fit;
  const h = rec.pixelH * fit;
  const placed = imageAt(rec, doc, view, vp.width / 2 + offsetPx - w / 2, vp.height / 2 + offsetPx - h / 2, w, h, doc.topZ() + 1);
  const obj = { ...placed, ...(tags.length && { tags: normalizeTags(tags) }), ...(preview && { preview }) } as ImageObject;
  doc.commit(doc.transaction(label, [obj]));
  return obj;
}

/**
 * Lay a batch of images out in a roughly square grid, centred on the viewport (ADR 0030). Cells are as large as the
 * largest image, each image is centred in its cell, rows fill left to right in the given order, and the columns are
 * chosen so the whole grid is about as wide as it is tall (cols = round(sqrt(n x cellH / cellW))). The grid is then
 * scaled down, never up, to fit 90% of the viewport; every image keeps its own aspect ratio. Sizes and the result are
 * in CSS px, results from the viewport's top-left.
 */
export function gridLayout(sizes: ReadonlyArray<{ w: number; h: number }>, vp: { width: number; height: number }): Array<{ x: number; y: number; w: number; h: number }> {
  const n = sizes.length;
  if (!n) return [];
  const g = gridCells(sizes, GRID_GAP);
  const gridW = g.w;
  const gridH = g.h;
  const k = Math.min(1, (GRID_VIEWPORT_FRACTION * vp.width) / gridW, (GRID_VIEWPORT_FRACTION * vp.height) / gridH);
  const x0 = vp.width / 2 - (gridW * k) / 2;
  const y0 = vp.height / 2 - (gridH * k) / 2;
  return sizes.map((s, i) => ({ x: x0 + g.cells[i]!.x * k, y: y0 + g.cells[i]!.y * k, w: s.w * k, h: s.h * k }));
}

/** Place a batch of images in a grid as one undoable step (see gridLayout). */
export function placeImages(
  recs: ReadonlyArray<Pick<AssetRecord, "hash" | "pixelW" | "pixelH" | "type" | "frames">>,
  doc: DocumentStore,
  view: ViewState,
  label: string,
  /** In-canvas tags to put on each placed instance, by the original's hash. */
  tagsOf: ReadonlyMap<string, readonly string[]> = new Map(),
): ImageObject[] {
  const cells = gridLayout(recs.map((r) => ({ w: r.pixelW, h: r.pixelH })), view.viewport);
  const z = doc.topZ();
  const objs = recs.map((r, i) => {
    const o = imageAt(r, doc, view, cells[i]!.x, cells[i]!.y, cells[i]!.w, cells[i]!.h, z + 1 + i);
    const tags = tagsOf.get(r.hash) ?? [];
    return tags.length ? ({ ...o, tags: normalizeTags(tags) } as ImageObject) : o;
  });
  doc.commit(doc.transaction(label, objs));
  return objs;
}

/**
 * Extract Frame (ADR 0043): the picture a video or GIF instance shows now becomes a new PNG original in the library
 * and a plain image placed just right of the instance, at its size. The source is never changed.
 */
export async function extractFrame(
  doc: DocumentStore,
  editor: EditorState,
  assets: AssetLibrary,
  sourceId: string,
  png: Blob,
  label: string,
  store: (shot: { png: Blob; label: string; sourceName: string; sourceHash: string }) => Promise<AssetRecord>,
): Promise<void> {
  if (editor.blockEdit()) return;
  const src = doc.get(sourceId);
  if (!src || src.kind !== "image" || !src.media) return;
  const sourceName = (await assets.record(src.assetId).catch(() => undefined))?.name ?? "";
  placePictureBeside(doc, editor, src, await store({ png, label, sourceName, sourceHash: src.assetId }), "Extract frame");
}

/** A picture from a card (a video's frame, a PDF's page) placed just right of it, as wide as it, selected; one step of undo. */
export function placePictureBeside(doc: DocumentStore, editor: EditorState, from: ImageObject, record: Pick<AssetRecord, "hash" | "pixelW" | "pixelH">, label: string): void {
  const { media: _m, groups: _g, hidden: _h, locked: _l, preview: _p, crop: _c, rot, ...rest } = from;
  const picture: ImageObject = { ...rest, ...(rot ? { rot } : {}), id: newObjectId(), assetId: record.hash, pixelW: record.pixelW, pixelH: record.pixelH, h: (from.w * record.pixelH) / record.pixelW, z: doc.topZ() + 1 };
  const placed = translate(picture, D.shift(D.fromNumber(from.w * 1.05), from.unit), D.ZERO) as ImageObject;
  doc.commit(doc.transaction(label, [placed]));
  editor.select([placed.id]);
}

/** Import files (any type: pictures, video and audio show as themselves, anything else as a card, ADR 0078) and place one instance of each (see placeImage). */
export async function importImages(
  files: Iterable<File>,
  assets: AssetLibrary,
  doc: DocumentStore,
  view: ViewState,
  editor: EditorState,
): Promise<ImageObject[]> {
  if (editor.blockEdit()) return [];
  const list = [...files];
  const records: AssetRecord[] = [];
  const seen: Array<{ name: string; duplicate: "present" | "restored" }> = [];
  let done = 0;
  const progress = beginProgress(editor, "import", list.length > 1 ? "Importing files" : "Importing");
  for (const file of list) {
    // Say so at once, for one file as for many: reading a big video takes a while.
    progress.update(list.length > 1 ? done / list.length : null, list.length > 1 ? `${done + 1} of ${list.length}, ${file.name || "file"}` : file.name || "file");
    done++;
    try {
      const { record, duplicate } = await assets.importFileDetailed(file, list.length <= 3);
      if (duplicate) seen.push({ name: record.name || file.name, duplicate });
      records.push(record);
    } catch (e) {
      editor.message = `Could not import ${file.name || "file"}: ${(e as Error).message}`;
      editor.changed();
    }
  }
  // One image goes in the middle as before; several go in a grid. Either way, one undo step.
  const placed = records.length === 1 ? [placeImage(records[0]!, doc, view, 0, "Import file")] : records.length ? placeImages(records, doc, view, `Import ${records.length} files`) : [];
  const notice = duplicateNotice(seen, list.length);
  progress.done();
  // A file the app cannot show is kept as a card: say so once, and what to do.
  const cards = records.filter((r) => isCard(r) && !isArtFile(r.name)); // (an art file shows the picture it keeps)
  const cardNote = !cards.length ? "" : cards.length === 1 ? `“${cards[0]!.name || "File"}” has no preview here, so it shows as a card. Select it to download it.` : `${cards.length} files have no preview here and show as cards. Select one to download it.`;
  editor.message = notice ?? (cardNote || (list.length > 3 ? `Imported ${records.length} files.` : ""));
  editor.changed();
  return placed;
}

// ---- Fill and outline of paths (ADR 0099) --------------------------------------------------------

/** The selected paths that can be edited (not locked), in paint order. */
const editablePaths = (doc: DocumentStore, editor: EditorState): PathObject[] =>
  // (the shapes inside a boolean group take no paint from outside it: the group's result has the look; they are painted when it is entered)
  selected(doc, editor).filter((o): o is PathObject => o.kind === "path" && !o.locked && boolGroupsOf(o).every((g) => g.own || editor.entered.includes(g.gid)));

/** The picked pictures (not locked): they take an outline and rounded corners as shapes do (ADR 0148), by the same controls. */
const outlinedPictures = (doc: DocumentStore, editor: EditorState): ImageObject[] => selected(doc, editor).filter((o): o is ImageObject => o.kind === "image" && !o.locked);
/** What takes an outline: the picked paths and pictures, in the order they are picked. */
const lined = (doc: DocumentStore, editor: EditorState): Array<PathObject | ImageObject> => selected(doc, editor).filter((o): o is PathObject | ImageObject => !o.locked && (o.kind === "image" || (o.kind === "path" && boolGroupsOf(o).every((g) => g.own || editor.entered.includes(g.gid)))));

/** What a saved colour or gradient can be put on: the picked shapes, texts (the letters' fill and outline) and pen strokes (one colour). */
const paintTargets = (doc: DocumentStore, editor: EditorState): Array<PathObject | TextObject | StrokeObject | ImageObject> => [
  ...editablePaths(doc, editor),
  ...selected(doc, editor).filter((o): o is TextObject | StrokeObject => (o.kind === "text" || o.kind === "stroke") && !o.locked),
  ...outlinedPictures(doc, editor),
];

/** How many selected things a colour or gradient can be put on. */
export const paintTargetCount = (doc: DocumentStore, editor: EditorState): number => paintTargets(doc, editor).length;

/** The solid colours the selected shapes, texts and strokes use, without transparency, each once, in the order they are met. */
export function selectionColours(doc: DocumentStore, editor: EditorState): string[] {
  const out: string[] = [];
  for (const o of paintTargets(doc, editor)) {
    const paints: Array<Paint | null | undefined> = o.kind === "path" ? [o.fill, o.stroke] : o.kind === "text" ? [o.color, o.outline?.c] : o.kind === "image" ? [o.stroke] : [o.color];
    for (const p of paints) if (typeof p === "string" && !out.includes(p.slice(0, 7).toLowerCase())) out.push(p.slice(0, 7).toLowerCase());
  }
  return out;
}

/** The first colour of a paint: a gradient on a thing that has one colour only (a pen stroke) gives its start. */
const firstColour = solidOf;

/** `o` with a fill and outline patch applied the way its kind takes it: a shape has both; a text fills its letters and outlines them; a stroke has one colour. */
export function paintedWith(o: PathObject | TextObject | StrokeObject | ImageObject, patch: PaintPatch, link?: { fill?: string; stroke?: string }): PathObject | TextObject | StrokeObject | ImageObject {
  // The parts the patch changes follow the style it came from (`link`), or none: changing a part by hand unlinks it.
  return withStyleLinks(paintedWithRaw(o, patch), { ...(patch.fill !== undefined && o.kind !== "image" ? { fill: link?.fill ?? null } : {}), ...(patch.stroke !== undefined ? { stroke: link?.stroke ?? null } : {}) }); // (a picture has no fill to follow a style)
}

/** The paint of the patch put on `o`, its links to saved styles untouched (what keeps them in step with a style that changed). */
export function paintedWithRaw(o: PathObject | TextObject | StrokeObject | ImageObject, patch: PaintPatch): PathObject | TextObject | StrokeObject | ImageObject {
  if (o.kind === "image") {
    // a picture has an outline only, a colour or a gradient; none takes the outline away (its width is kept for when it is turned on)
    if (patch.stroke === undefined) return o;
    const { stroke: _s, ...rest } = o;
    return patch.stroke === null ? rest : { ...rest, stroke: patch.stroke, width: o.width ?? Math.max(Math.min(o.w, o.h) / 50, Number.MIN_VALUE) };
  }
  if (o.kind === "path") return { ...o, ...(patch.fill !== undefined ? { fill: patch.fill } : {}), ...(patch.stroke !== undefined ? { stroke: patch.stroke } : {}) };
  if (o.kind === "stroke") {
    const p = patch.fill ?? patch.stroke;
    if (!p) return o;
    const { ramp: _r, ...pen } = o.pen ?? { kind: "fine" as const }; // (one colour for all of it: no more those along it)
    return { ...o, color: firstColour(p), ...(o.pen?.ramp ? { pen } : {}) };
  }
  let t: TextObject = o;
  if (patch.fill) {
    const { gradient: _g, ...rest } = t;
    t = typeof patch.fill === "string" ? { ...rest, color: patch.fill } : isGradient(patch.fill) || patch.fill.src.kind === "objects" ? { ...t, gradient: patch.fill } : t; // (letters take no picture of the library)
  }
  if (patch.stroke === null) {
    const { outline: _o, ...rest } = t;
    t = rest;
  } else if (patch.stroke) t = { ...t, outline: { c: firstColour(patch.stroke), w: t.outline?.w ?? 0.05 } };
  return t;
}

/** The fill and outline of the first selected path, or null when none is selected. */
export function selectedPaint(doc: DocumentStore, editor: EditorState): { fill: Paint | null; stroke: Paint | null } | null {
  const o = lined(doc, editor)[0];
  const sheet = o && sheetWithContents(doc, editor);
  if (sheet) return { fill: sheet.fill, stroke: sheet.stroke };
  if (o?.kind === "path" && o.net && editor.region?.id === o.id) return { fill: regionFillAt(o, editor.region.at), stroke: o.stroke };
  return o ? (o.kind === "image" ? { fill: null, stroke: o.stroke ?? null } : { fill: o.fill, stroke: o.stroke }) : null;
}

/** The one sheet selected with what is on it (a click on a sheet takes both): its fill is what Fill changes, not what is on it. Null: anything else. */
export function sheetWithContents(doc: DocumentStore, editor: EditorState): PathObject | null {
  if (editor.selection.size < 2) return null;
  const roots = rootsOf(selected(doc, editor));
  const r = roots.length === 1 ? roots[0] : undefined;
  return r && isContainer(r) && !r.locked ? r : null;
}

export interface PaintPatch {
  fill?: Paint | null;
  stroke?: Paint | null;
}

/** Show a new fill or outline on the selected paths without storing it (the picker is still being dragged). */
export function previewPaint(doc: DocumentStore, editor: EditorState, patch: PaintPatch, /** From a field or the colour picker, not a drag on the canvas. */ field = false): void {
  const sheet = field && patch.fill !== undefined ? sheetWithContents(doc, editor) : null;
  const ids = sheet ? [sheet.id] : lined(doc, editor).map((o) => o.id);
  if (!ids.length || editor.blockEdit()) return;
  if (editor.region && patch.fill !== undefined) return; // (a picked region is coloured when the picker lets go)
  editor.preview = { kind: "paint", ids, ...patch, ...(field ? { field: true as const } : {}) };
  editor.changed();
}

/** Store a new fill or outline on the selected paths: one undo step. */
export function commitPaint(doc: DocumentStore, editor: EditorState, patch: PaintPatch, link?: { fill?: string; stroke?: string }, /** From the Fill button: of a sheet selected with what is on it, the sheet alone. */ field = false): void {
  editor.preview = { kind: "none" };
  const r = editor.region;
  const net = r ? doc.get(r.id) : undefined;
  if (r && net?.kind === "path" && net.net && patch.fill !== undefined && editor.selection.size === 1 && editor.selection.has(r.id) && !net.locked) {
    // a region of a network is picked: its fill is the one that changes (ADR 0150)
    const regions = withRegionFill(net, r.at, patch.fill);
    if (!editor.blockEdit() && JSON.stringify(regions) !== JSON.stringify(net.regions)) {
      const { regions: _r, ...rest } = net;
      doc.commit(doc.transaction("Change region fill", [regions.fills.length ? { ...rest, regions } : rest]));
    }
    if (patch.stroke === undefined) { editor.changed(); return; }
    patch = { stroke: patch.stroke };
  }
  const sheet = field && patch.fill !== undefined ? sheetWithContents(doc, editor) : null;
  const next = (sheet ? [sheet] : paintTargets(doc, editor)).map((o) => [o, paintedWith(o, patch, link)] as const).filter(([o, n]) => JSON.stringify(paintsOf(o)) !== JSON.stringify(paintsOf(n)) || JSON.stringify(o.styles) !== JSON.stringify(n.styles)); // (the paints only: an object holds big numbers JSON cannot write)
  if (next.length && !editor.blockEdit()) {
    const what = patch.fill !== undefined && patch.stroke !== undefined ? "fill and outline" : patch.fill !== undefined ? "fill" : "outline";
    doc.commit(doc.transaction(next.length === 1 ? `Change ${what}` : `Change ${what} of ${next.length} objects`, next.map(([, n]) => n)));
  }
  editor.changed();
}

/** The corners, ends and place on the edge of the first selected path's outline (null: no path is selected). `closed`: every sub-path is closed, so the outline can be inside or outside. */
export function selectedOutline(doc: DocumentStore, editor: EditorState): { join: JoinChoice; cap: CapChoice; align: AlignChoice; dash: DashChoice; closed: boolean } | null {
  const o = lined(doc, editor)[0];
  return o ? { join: joinChoice(o as PathObject), cap: capChoice(o as PathObject), align: alignChoice(o as PathObject), dash: dashChoice(o as PathObject), closed: o.kind === "image" || (o.sub.length > 0 && o.sub.every((s) => s.closed)) } : null;
}

/** Dash length, gap and start, in widths of the outline, of the first selected path (null: it has no dashes). */
export function selectedDashNumbers(doc: DocumentStore, editor: EditorState): { len: number; gap: number; offset: number } | null {
  const o = lined(doc, editor)[0];
  return o?.dash ? { len: o.dash[0], gap: o.dash[1], offset: o.dashOffset ?? 0 } : null;
}

/** Set the dash numbers of the selected dashed paths: one undo step. A pattern of no length and no gap is refused. */
export function commitDashNumbers(doc: DocumentStore, editor: EditorState, n: { len?: number; gap?: number; offset?: number }): void {
  const paths = lined(doc, editor).filter((o) => o.dash);
  if (!paths.length || editor.blockEdit()) return;
  const next = paths.map((o): PathObject | ImageObject => {
    const len = n.len ?? o.dash![0];
    const gap = n.gap ?? o.dash![1];
    const { dashOffset: _o, cap: _c, ...rest } = o;
    const off = n.offset ?? o.dashOffset ?? 0;
    if (!(len + gap > 0)) return o;
    const look: StrokeLook = { dash: [len, gap], ...(off ? { dashOffset: off } : {}), ...(len !== 0 && o.cap ? { cap: o.cap } : {}) }; // (a dot needs round ends, which is no cap)
    return { ...rest, ...look };
  });
  doc.commit(doc.transaction(paths.length === 1 ? "Dash pattern" : `Dash pattern of ${paths.length} paths`, next));
  editor.changed();
}

/** The angle below which a sharp corner of the first picked path is cut (degrees; the default when none was set). */
export function selectedMiterAngle(doc: DocumentStore, editor: EditorState): number | null {
  const o = lined(doc, editor)[0];
  return o ? Math.round(o.miterAngle ?? (2 * Math.asin(1 / MITER_LIMIT) * 180) / Math.PI) : null;
}

/** Set the angle below which sharp corners are cut on the picked paths (null: the default again): one undo step. */
export function commitMiterAngle(doc: DocumentStore, editor: EditorState, deg: number | null): void {
  const paths = lined(doc, editor);
  if (!paths.length || editor.blockEdit()) return;
  const next = paths.map((o): PathObject | ImageObject => {
    const { miterAngle: _m, ...rest } = o;
    return deg === null ? rest : { ...rest, miterAngle: Math.min(90, Math.max(1, deg)) };
  });
  doc.commit(doc.transaction(paths.length === 1 ? "Sharp corner limit" : `Sharp corner limit of ${paths.length} paths`, next));
  editor.changed();
}

const ARROW_NONE = "none";
/** The arrow heads of the first picked path that has an open outline (null: there is none). */
export function selectedArrows(doc: DocumentStore, editor: EditorState): { start: Arrow | "none"; end: Arrow | "none" } | null {
  const o = editablePaths(doc, editor).find((p) => p.sub.some((s) => !s.closed));
  return o ? { start: o.arrowStart ?? ARROW_NONE, end: o.arrowEnd ?? ARROW_NONE } : null;
}

/** Set or take away the arrow head at the start or the end of the picked open paths: one undo step. */
export function commitArrows(doc: DocumentStore, editor: EditorState, patch: { start?: Arrow | "none"; end?: Arrow | "none" }): void {
  const paths = editablePaths(doc, editor).filter((p) => p.sub.some((s) => !s.closed));
  if (!paths.length || editor.blockEdit()) return;
  const next = paths.map((o): PathObject => {
    const { arrowStart: _s, arrowEnd: _e, ...rest } = o;
    const start = patch.start ?? o.arrowStart ?? ARROW_NONE;
    const end = patch.end ?? o.arrowEnd ?? ARROW_NONE;
    return { ...rest, ...(start !== ARROW_NONE ? { arrowStart: start } : {}), ...(end !== ARROW_NONE ? { arrowEnd: end } : {}) };
  });
  doc.commit(doc.transaction(paths.length === 1 ? "Arrow heads" : `Arrow heads of ${paths.length} paths`, next));
  editor.changed();
}

export interface OutlinePatch {
  join?: JoinChoice;
  cap?: CapChoice;
  align?: AlignChoice;
  dash?: DashChoice;
}

/** Change the corners, ends or place on the edge of the selected paths' outlines: one undo step. */
export function commitOutline(doc: DocumentStore, editor: EditorState, patch: OutlinePatch): void {
  const paths = lined(doc, editor);
  if (!paths.length || editor.blockEdit()) return;
  const next = paths.map((o): PathObject | ImageObject => {
    const { join: _j, cap: _c, align: _a, dash: _d, dashOffset: _o, ...rest } = o;
    const dash = patch.dash ?? dashChoice(o as PathObject);
    const look = lookFromChoices(patch.join ?? joinChoice(o as PathObject), patch.dash === "dotted" ? "round" : patch.cap ?? capChoice(o as PathObject), patch.align ?? alignChoice(o as PathObject), undefined, dash);
    // a changed preset starts its own pattern at 0; any other change keeps the numbers the user typed
    const keep: StrokeLook = {};
    if (patch.dash === undefined && o.dash) {
      keep.dash = o.dash;
      if (o.dashOffset) keep.dashOffset = o.dashOffset;
    }
    return { ...rest, ...look, ...keep } as PathObject | ImageObject;
  });
  const label = patch.align !== undefined ? "Outline position" : patch.dash !== undefined ? "Outline dashes" : patch.join !== undefined ? "Outline corners" : "Outline ends";
  doc.commit(doc.transaction(paths.length === 1 ? label : `${label} of ${paths.length} paths`, next));
  editor.changed();
}

/**
 * An outline's width, ends, corners, dashes and place at once, lengths in px of which `ppuOf` gives how many one of an item's units is: one
 * undo step, for the picked shapes that have an outline (or are given a width). Why not, or null.
 */
export function setStroke(doc: DocumentStore, editor: EditorState, p: OutlinePatch & { widthPx?: number; dashPx?: readonly [number, number]; colour?: string }, ppuOf: (id: string) => number): { error?: string; note?: string } {
  if (editor.blockEdit()) return { error: "The canvas cannot be changed now." };
  const paths = lined(doc, editor).filter((o) => (p.widthPx ?? 0) > 0 || (o.stroke !== null && o.stroke !== undefined));
  if (!paths.length) return { error: "None of those has an outline: give a width, or paint.set one (a pen's stroke: stroke.setPen)." };
  const ink = p.colour ?? newInk("#1f2329"), bare = paths.filter((o) => o.stroke === null || o.stroke === undefined).length;
  const next = paths.map((o): PathObject | ImageObject => {
    const { join: _j, cap: _c, align: _a, dash: had, dashOffset: _o, ...rest } = o, width = p.widthPx !== undefined ? p.widthPx / ppuOf(o.id) : (o.width ?? 0);
    const dash = p.dash ?? (p.dashPx ? "dashed" : dashChoice(o as PathObject)), dots = p.dash === "dotted";
    const look = lookFromChoices(p.join ?? joinChoice(o as PathObject), dots ? "round" : p.cap ?? capChoice(o as PathObject), p.align ?? alignChoice(o as PathObject), undefined, dash);
    const own: StrokeLook = p.dashPx ? { dash: [p.dashPx[0] / ppuOf(o.id) / width, p.dashPx[1] / ppuOf(o.id) / width] } : p.dash === undefined && had ? { dash: had, ...(o.dashOffset ? { dashOffset: o.dashOffset } : {}) } : {};
    return { ...rest, ...(p.widthPx !== undefined ? { width } : {}), ...look, ...own, stroke: p.colour ?? o.stroke ?? ink } as PathObject | ImageObject;
  });
  doc.commit(doc.transaction(paths.length === 1 ? "Line style" : `Line style of ${paths.length} lines`, next));
  editor.changed();
  return bare ? { note: `${bare === 1 ? "One of them had no outline: it got one" : `${bare} of them had no outline: they got one`} in ${ink}.` } : {};
}

const paintKey = (p: Paint | null): string => JSON.stringify(p);

/** The paints of one picked thing, by part: a shape's fill and outline, a text's fill (its gradient, else its colour) and outline, a stroke's colour. */
function paintsOf(o: PathObject | TextObject | StrokeObject | ImageObject): Array<{ part: "fill" | "stroke"; paint: Paint }> {
  const out: Array<{ part: "fill" | "stroke"; paint: Paint }> = [];
  if (o.kind === "image") {
    if (o.stroke !== undefined) out.push({ part: "stroke", paint: o.stroke });
  } else if (o.kind === "path") {
    if (o.fill !== null) out.push({ part: "fill", paint: o.fill });
    if (o.stroke !== null) out.push({ part: "stroke", paint: o.stroke });
  } else if (o.kind === "text") {
    out.push({ part: "fill", paint: o.gradient ?? o.color });
    if (o.outline) out.push({ part: "stroke", paint: o.outline.c });
  } else out.push({ part: "fill", paint: o.color });
  return out;
}

/** The paints the picked shapes, texts and strokes use, each once (a gradient counts as one paint, equal ones together), in the order they first appear, with how many fills and outlines use it; `count`: how many things. */
export function selectionPaints(doc: DocumentStore, editor: EditorState): { count: number; items: Array<{ paint: Paint; fills: number; strokes: number; ids: string[] }> } {
  // (asked by the bars after every frame, the pointer's moves too: worked out again only when the canvas, the selection or a preview changed;
  // with thousands selected it took most of each frame)
  const key = `${doc.revision} ${selectionKey(editor.selection)}`;
  const memo = paintsMemo.get(doc);
  if (memo && memo.key === key && memo.preview === editor.preview) return memo.value;
  const value = selectionPaintsNow(doc, editor);
  paintsMemo.set(doc, { key, preview: editor.preview, value });
  return value;
}
const paintsMemo = new WeakMap<DocumentStore, { key: string; preview: unknown; value: ReturnType<typeof selectionPaintsNow> }>();
function selectionPaintsNow(doc: DocumentStore, editor: EditorState): { count: number; items: Array<{ paint: Paint; fills: number; strokes: number; ids: string[] }> } {
  const targets = paintTargets(doc, editor);
  const seen = new Map<string, { paint: Paint; fills: number; strokes: number; ids: string[] }>();
  for (const o of targets) {
    for (const { part, paint: v } of paintsOf(o)) {
      const k = paintKey(v);
      const e = seen.get(k) ?? { paint: v, fills: 0, strokes: 0, ids: [] };
      if (e.ids.at(-1) !== o.id) e.ids.push(o.id); // (a thing's paints come together: a search of the whole list was slow with thousands)
      if (part === "fill") e.fills++;
      else e.strokes++;
      seen.set(k, e);
    }
  }
  // The most used first, then in the order they first appear.
  return { count: targets.length, items: [...seen.values()].map((e, i) => ({ e, i })).sort((a, b) => b.e.fills + b.e.strokes - (a.e.fills + a.e.strokes) || a.i - b.i).map((x) => x.e) };
}

/** Change one paint to another everywhere the picked shapes, texts and strokes use it (fills and outlines): a colour, a gradient (each shape keeps its own box; a stroke takes the first colour of it), or none (a text and a stroke keep their colour). Shown while a picker is dragged, stored once. */
export function recolour(doc: DocumentStore, editor: EditorState, from: Paint, to: Paint | null, final: boolean): void {
  if (editor.blockEdit()) return;
  const key = paintKey(from);
  const next: Array<PathObject | TextObject | StrokeObject | ImageObject> = [];
  for (const o of paintTargets(doc, editor)) {
    const hit = paintsOf(o).filter((x) => paintKey(x.paint) === key).map((x) => x.part);
    if (!hit.length) continue;
    const patch: PaintPatch = { ...(hit.includes("fill") ? { fill: to } : {}), ...(hit.includes("stroke") ? { stroke: to } : {}) };
    if (o.kind !== "path" && to === null) {
      // nothing to take away from a text's letters or a stroke: only a text's (or a picture's) outline can go
      if ((o.kind === "text" || o.kind === "image") && hit.includes("stroke")) next.push(paintedWith(o, { stroke: null }));
      continue;
    }
    next.push(paintedWith(o, patch));
  }
  if (!final) return showReplaced(editor, next);
  editor.preview = { kind: "none" };
  if (next.length) doc.commit(doc.transaction(next.length === 1 ? "Change colour" : `Change colour of ${next.length} objects`, next));
  editor.changed();
}

/** The objects as a change would leave them, boolean results included (the transaction derives them without storing anything), for a live preview. */
function derivedPreview(doc: DocumentStore, next: readonly PathObject[]): PathObject[] {
  const tx = doc.transaction("preview", next);
  return [...tx.after.values()].filter((o): o is PathObject => !!o && o.kind === "path");
}

/** Show these objects as they would be (a number being changed), without storing them: the live look of every field, until it is committed. */
export function showReplaced(editor: EditorState, next: readonly CanvasObject[]): void {
  editor.preview = next.length ? { kind: "replace", ids: next.map((o) => o.id), objs: new Map(next.map((o) => [o.id, o] as const)) } : { kind: "none" };
  editor.changed();
}

/** What the first selected shape whose numbers can still be changed (a polygon or star made from them) is made of. */
export function selectedShape(doc: DocumentStore, editor: EditorState): { id: string; shape: "polygon" | "star"; sides: number; tips: number; inner: number } | null {
  for (const o of editablePaths(doc, editor)) {
    const p = o.shape === "polygon" || o.shape === "star" ? paramsOf(o) : null;
    if (p && (o.shape === "polygon" || o.shape === "star")) return { id: o.id, shape: o.shape, sides: p.sides ?? 6, tips: p.tips ?? 5, inner: p.inner ?? DEFAULT_INNER };
  }
  return null;
}

export interface ShapeChange {
  sides?: number;
  tips?: number;
  inner?: number;
  /** A speech balloon's numbers, worked out for each selected balloon. */
  balloon?: (s: BalloonSpec, box: Box) => BalloonSpec;
  /** The body moved, the tails staying where they are. */
  balloonBox?: (box: Box) => Box;
}

/** The selected balloons, and the balloons whose words are selected: a balloon can be set from either. */
function balloonTargets(doc: DocumentStore, editor: EditorState): PathObject[] {
  const out = new Map<string, PathObject>();
  for (const o of selected(doc, editor)) {
    const p = o.kind === "text" && o.inShape?.shape !== undefined ? doc.get(o.inShape.shape) : o;
    if (p?.kind === "path" && p.params?.balloon && !p.locked) out.set(p.id, p);
  }
  return [...out.values()];
}

/** The first selected speech balloon: its box and numbers. */
export function selectedBalloon(doc: DocumentStore, editor: EditorState): { box: Box; spec: BalloonSpec } | null {
  const o = balloonTargets(doc, editor)[0];
  return o ? { box: o.params!.box as Box, spec: o.params!.balloon! } : null;
}

/** The words in the selected shapes, and the selected words that are in a shape. */
function shapeTexts(doc: DocumentStore, editor: EditorState): TextObject[] {
  const sel = selected(doc, editor);
  const ids = new Set(sel.map((o) => o.id));
  const out = new Map<string, TextObject>();
  for (const o of sel) if (o.kind === "text" && o.inShape && !o.locked) out.set(o.id, o);
  if (sel.some((o) => o.kind === "path")) for (const o of textsInShapes(doc)) if (!o.locked && o.inShape && ids.has(o.inShape.shape!)) out.set(o.id, o);
  return [...out.values()];
}

export function selectedShapeText(doc: DocumentStore, editor: EditorState): { padX: number; padY: number; padR: number; padB: number; hide: boolean; align: string; valign: string; overflow: boolean } | null {
  const t = shapeTexts(doc, editor)[0];
  if (!t) return null;
  const { padX = 0.4, padY = 0, padR, padB, hide } = t.inShape!;
  return { padX, padY, padR: padR ?? padX, padB: padB ?? padY, hide: hide === true, align: t.align ?? "left", valign: t.valign ?? "top", overflow: overflowsShape(t) };
}

/** Change how the words sit in their shapes: one undo step when `final`. */
export function setShapeText(doc: DocumentStore, editor: EditorState, look: TextLook, final: boolean): void {
  if (editor.blockEdit()) return;
  const next = shapeTexts(doc, editor).map((t) => withLook(t, look));
  if (!final) return showReplaced(editor, next);
  editor.preview = { kind: "none" };
  if (next.length) doc.commit(doc.transaction("Text in shape", next));
  editor.changed();
}

/** New words for a balloon, placed in its body (not yet in the document). */
function newBalloonWords(doc: DocumentStore, path: PathObject, md: string): TextObject | null {
  const [, , w, h] = path.params!.box;
  return fittedInShape({ id: newObjectId(), kind: "text", ...(path.frame ? { frame: path.frame } : {}), anchor: path.anchor, unit: path.unit, z: doc.topZ() + 1, opacity: 1, attachmentTargetId: null, md, w: Math.abs(w), size: Math.min(Math.abs(w), Math.abs(h)) / 9, color: "#1f2329", ...(path.parent ? { parent: path.parent } : {}) } as TextObject, path);
}

const wordsOf = (doc: DocumentStore, path: PathObject): TextObject | undefined => textsInShapes(doc).find((t) => t.inShape?.shape === path.id);

/** The words of a balloon, made when it has none yet (a double-click on it, to type them). */
export function balloonText(doc: DocumentStore, path: PathObject): TextObject | null {
  const had = wordsOf(doc, path);
  if (had) return had;
  const made = newBalloonWords(doc, path, "Text");
  if (made) doc.commit(doc.transaction("Add text to balloon", [made]));
  return made;
}

/** The whole look of the first selected balloon, for a saved style: lengths with the units they are in. */
export function balloonStyle(doc: DocumentStore, editor: EditorState): BalloonLook | null {
  const o = balloonTargets(doc, editor)[0];
  if (!o) return null;
  const box = o.params!.box as Box, spec = o.params!.balloon!;
  const t = wordsOf(doc, o);
  const { pathOpts: _p, ...look } = t ? lookOf(t, 2 ** t.unit) : ({} as ReturnType<typeof lookOf>);
  return {
    ...balloonLook(spec),
    full: {
      unit: o.unit,
      w: Math.abs(box[2]),
      h: Math.abs(box[3]),
      tails: tailsOffBox(spec, box),
      paint: { ...paintOf(o), opacity: o.opacity, ...(o.blend ? { blend: o.blend } : {}), ...(o.adjust ? { adjust: o.adjust } : {}) },
      ...(t ? { text: { md: t.md, look } } : {}),
    },
  };
}

/** The connector selected (its covering piece counts as it). */
function selectedLinkObject(doc: DocumentStore, editor: EditorState): PathObject | null {
  for (const o of selected(doc, editor)) {
    if (o.kind !== "path" || !o.params?.link) continue;
    const under = o.params.link.cover !== undefined ? doc.get(o.params.link.cover) : o;
    if (under?.kind === "path") return under;
  }
  return null;
}
export const selectedLink = (doc: DocumentStore, editor: EditorState): BalloonLink | null => selectedLinkObject(doc, editor)?.params?.link ?? null;

export function setBalloonLink(doc: DocumentStore, editor: EditorState, patch: Partial<BalloonLink>, final = true): void {
  const o = selectedLinkObject(doc, editor);
  if (!o || editor.blockEdit()) return;
  const next: PathObject = { ...o, params: { ...o.params!, link: { ...o.params!.link!, ...patch } } };
  if (!final) return showReplaced(editor, withBalloonLinks(doc, [next], []).next);
  editor.preview = { kind: "none" };
  doc.commit(doc.transaction("Balloon connector", [next]));
  editor.changed();
}

const balloonsToJoin = (doc: DocumentStore, editor: EditorState): PathObject[] => {
  const b = selected(doc, editor).filter((o): o is PathObject => o.kind === "path" && !!o.params?.balloon);
  // (on one sheet, or none: a connector sits where its balloons both are)
  return b.length >= 2 && b.every((o) => o.frame === b[0]!.frame && o.parent === b[0]!.parent) ? b : [];
};
export const canConnectBalloons = (doc: DocumentStore, editor: EditorState): boolean => balloonsToJoin(doc, editor).length >= 2;

/** Join the selected balloons, each to the next from left to right: the connectors then follow them, and go when one of them goes. */
export function connectBalloons(doc: DocumentStore, editor: EditorState): void {
  const b = [...balloonsToJoin(doc, editor)].sort((p, q) => D.cmp(p.anchor.x, q.anchor.x));
  if (!b.length || editor.blockEdit()) return;
  doc.commit(doc.transaction("Connect balloons", b.slice(1).map((o, i) => newLinkObject(b[i]!, o))));
  editor.changed();
}

/** A saved style goes on every selected balloon: its size from the same top-left corner, its tails, paint and the look of its words; its words only where there are none. One undo step. */
export function applyBalloonStyle(doc: DocumentStore, editor: EditorState, style: BalloonLook): void {
  if (editor.blockEdit()) return;
  const next: CanvasObject[] = [];
  for (const o of balloonTargets(doc, editor)) {
    const f = style.full;
    if (!f) {
      const made = withShapeParams(o, { balloon: withBalloonLook(o.params!.balloon!, style) });
      if (made) next.push(made);
      continue;
    }
    const k = 2 ** (f.unit - o.unit);
    const b = o.params!.box as Box;
    const box: Box = [b[0], b[1], f.w * k, f.h * k];
    const made = withShapeParams(o, { box, balloon: { ...withBalloonLook(o.params!.balloon!, style), tails: tailsOnBox(f, box) } });
    if (!made) continue;
    const p = f.paint as Partial<PathObject>;
    const painted = { ...made, ...p, width: (p.width ?? o.width) * k, ...(p.dash ? { dash: p.dash.map((v) => v * k) } : {}), ...(p.dashOffset ? { dashOffset: p.dashOffset * k } : {}) } as PathObject;
    next.push(painted);
    if (f.text) {
      const words = wordsOf(doc, o) ?? newBalloonWords(doc, o, f.text.md);
      if (words) next.push(withLook(words, f.text.look as TextLook, 2 ** words.unit));
    }
  }
  if (!next.length) return;
  try {
    doc.commit(doc.transaction("Apply balloon style", next));
  } catch {
    editor.message = "That balloon style could not be applied.";
  }
  editor.changed();
}

/** The selected balloons become ordinary paths, for editing their nodes: their numbers are given up. */
export function balloonsToPaths(doc: DocumentStore, editor: EditorState): void {
  const next = balloonTargets(doc, editor).map((o) => { const { params: _p, shape: _s, ...rest } = o; return rest as PathObject; }); // (an adjustment balloon stays one: a path can be)
  if (!next.length || editor.blockEdit()) return;
  doc.commit(doc.transaction(next.length === 1 ? "Convert balloon to path" : `Convert ${next.length} balloons to paths`, next));
  editor.changed();
}

/** Change the sides, points or ratio of the selected polygons and stars: one undo step. */
export function commitShape(doc: DocumentStore, editor: EditorState, change: ShapeChange, final = true): void {
  if (editor.blockEdit()) return;
  const next: PathObject[] = [];
  for (const o of change.balloon || change.balloonBox ? balloonTargets(doc, editor) : editablePaths(doc, editor)) {
    const patch: ShapePatch = {};
    if (change.balloonBox && o.params?.balloon) patch.box = change.balloonBox(o.params.box as Box);
    if (change.sides !== undefined && o.shape === "polygon") patch.sides = change.sides;
    if (change.tips !== undefined && o.shape === "star") patch.tips = change.tips;
    if (change.inner !== undefined && o.shape === "star") patch.inner = change.inner;
    if (change.balloon && o.params?.balloon) patch.balloon = change.balloon(o.params.balloon, o.params.box as Box);
    if (!Object.keys(patch).length) continue;
    const made = withShapeParams(o, patch);
    if (made) next.push(made);
  }
  if (!final) return showReplaced(editor, next);
  editor.preview = { kind: "none" };
  if (!next.length) return editor.changed();
  const what = change.balloon || change.balloonBox ? "Speech balloon" : change.sides !== undefined ? "Sides" : change.tips !== undefined ? "Points" : "Star ratio";
  doc.commit(doc.transaction(next.length === 1 ? what : `${what} of ${next.length} shapes`, next));
  editor.changed();
}

/**
 * The corner radius of the first selected path that has corners to round (a rectangle, polygon, star, any path with sharp nodes between
 * straight lines, a boolean group's result): in local units, with whether it takes one radius per corner (a rectangle made as one).
 */
export function selectedCorners(doc: DocumentStore, editor: EditorState): { id: string; radius: Radius; nodes: number; mixed: boolean } | null {
  for (const o of lined(doc, editor)) {
    if (o.kind === "image") {
      // a picture has four corners, like a rectangle
      const r = o.radius ?? 0;
      return { id: o.id, radius: r, nodes: 4, mixed: typeof r !== "number" && new Set(r).size > 1 };
    }
    if (!(hasCorners(o) || (o.result !== undefined && canRound(o.sub)))) continue;
    const r = o.radius ?? 0;
    return { id: o.id, radius: r, nodes: o.result !== undefined ? 0 : nodesIn(o.base ?? o.sub), mixed: typeof r !== "number" && new Set(r).size > 1 };
  }
  return null;
}

/** Set the radius of one corner (its place among the nodes of the sharp outline) of one path, the others as they are: one undo step. */
export function commitCornerAt(doc: DocumentStore, editor: EditorState, id: string, index: number, px: number, ppu: number, final = true): void {
  commitCornerSet(doc, editor, id, new Map([[index, px]]), ppu, final);
}

/** Set the radius of several corners (place among the nodes of the sharp outline, and px at this zoom) of one path at once, the others as they are: one undo step. */
export function commitCornerSet(doc: DocumentStore, editor: EditorState, id: string, changes: ReadonlyMap<number, number>, ppu: number, final = true): void {
  const o = doc.get(id);
  if (editor.blockEdit() || !o || (o.kind !== "path" && o.kind !== "image") || o.locked || !(ppu > 0 && ppu < Infinity)) return;
  if (o.kind === "image") {
    // a picture has four corners (top left, top right, bottom right, bottom left), none rounder than half its shorter side
    const now = o.radius === undefined ? [0, 0, 0, 0] : typeof o.radius === "number" ? [o.radius, o.radius, o.radius, o.radius] : [...o.radius];
    for (const [index, px] of changes) now[index] = Math.min(Math.max(0, px / ppu), Math.min(o.w, o.h) / 2);
    const { radius: _r, ...rest } = o;
    const made: ImageObject = now.every((v) => v === 0) ? rest : { ...rest, radius: now };
    if (!final) return showReplaced(editor, [made]);
    editor.preview = { kind: "none" };
    doc.commit(doc.transaction("Corner radius", [made]));
    editor.changed();
    return;
  }
  const nodes = nodesIn(o.base ?? o.sub);
  const now = o.radius === undefined ? new Array<number>(nodes).fill(0) : typeof o.radius === "number" ? new Array<number>(nodes).fill(o.radius) : [...o.radius];
  for (const [index, px] of changes) now[index] = Math.max(0, px / ppu);
  const made = withRadius(o, now);
  if (!final) return showReplaced(editor, [made]);
  editor.preview = { kind: "none" };
  doc.commit(doc.transaction("Corner radius", [made]));
  editor.changed();
}

/** Round the corners of the selected paths (px at this zoom: one value, or four for a rectangle: top left, top right, bottom right, bottom left): one undo step. */
export function commitCorners(doc: DocumentStore, editor: EditorState, px: readonly number[], ppuOf: (id: string) => number, final = true): void {
  if (editor.blockEdit() || !px.length) return;
  const next: Array<PathObject | ImageObject> = [];
  for (const o of lined(doc, editor)) {
    if (o.kind === "image") {
      const ppuI = ppuOf(o.id);
      if (!(ppuI > 0 && ppuI < Infinity)) continue;
      const cap = Math.min(o.w, o.h) / 2;
      const local = px.map((v) => Math.min(Math.max(0, v / ppuI), cap));
      const { radius: _r, ...rest } = o;
      const radius = px.length > 1 && px.length === 4 ? local : local[0]!;
      next.push(typeof radius === "number" && radius === 0 ? rest : { ...rest, radius });
      continue;
    }
    if (!(hasCorners(o) || (o.result !== undefined && canRound(o.sub)))) continue;
    const ppu = ppuOf(o.id);
    if (!(ppu > 0 && ppu < Infinity)) continue;
    const each = o.result === undefined && px.length > 1 && px.length === nodesIn(o.base ?? o.sub); // one for every corner (a rectangle: four)
    next.push(withRadius(o, each ? px.map((v) => v / ppu) : px[0]! / ppu));
  }
  if (!final) return showReplaced(editor, next.some((o) => o.kind === "path" && o.result !== undefined) ? derivedPreview(doc, next.filter((o): o is PathObject => o.kind === "path")) : next);
  editor.preview = { kind: "none" };
  if (!next.length) return editor.changed();
  doc.commit(doc.transaction(next.length === 1 ? "Corner radius" : `Corner radius of ${next.length} shapes`, next));
  editor.changed();
}

/** The corner smoothing (0 to 100, a share) of the first picked rounded shape, or null when none is rounded (a boolean group's result is not smoothed). */
export function selectedSmoothing(doc: DocumentStore, editor: EditorState): number | null {
  const o = editablePaths(doc, editor).find((p) => p.base && p.radius !== undefined && p.result === undefined);
  return o ? Math.round((o.smoothing ?? 0) * 100) : null;
}

/** Smooth the corners of the picked rounded shapes (ADR 0143): the rounding is made again with the curve blending into the line. One undo step. */
export function commitSmoothing(doc: DocumentStore, editor: EditorState, pct: number, final = true): void {
  if (editor.blockEdit()) return;
  const s = Math.min(1, Math.max(0, pct / 100));
  const next = editablePaths(doc, editor)
    .filter((p) => p.base && p.radius !== undefined && p.result === undefined)
    .map((o): PathObject => {
      const { smoothing: _s, ...rest } = o;
      return { ...rest, ...(s > 0 ? { smoothing: s } : {}), sub: roundCorners(o.base!, o.radius!, s) };
    });
  if (!final) return showReplaced(editor, next);
  editor.preview = { kind: "none" };
  if (!next.length) return editor.changed();
  doc.commit(doc.transaction(next.length === 1 ? "Corner smoothing" : `Corner smoothing of ${next.length} shapes`, next));
  editor.changed();
}

// ---- The initial state (ADR 0106) -----------------------------------------------------------------------------------

/** The boolean group picked whole (its result and every object in it, nested groups too), if the selection is one. */
function pickedGroup(doc: DocumentStore, editor: EditorState): { top: PathObject; objs: PathObject[] } | null {
  const b = booleanSelection(doc, editor);
  const top = b ? resultOf(doc.all(), b.gid) : undefined;
  if (!b || !top) return null;
  return { top, objs: [...doc.all()].filter((o): o is PathObject => o.kind === "path" && !!o.groups?.includes(b.gid)) };
}

/** Where the middle of an object's box is, in frame `f` (exactly). */
function centreIn(o: CanvasObject, f: ReturnType<typeof expressObjectIn>["frame"]): { x: D.Dyadic; y: D.Dyadic } {
  const e = expressObjectIn(o, f ?? o.frame!.space.world);
  const b = localBounds(e);
  return { x: D.add(e.anchor.x, D.shift(D.fromNumber((b.minX + b.maxX) / 2), e.unit)), y: D.add(e.anchor.y, D.shift(D.fromNumber((b.minY + b.maxY) / 2), e.unit)) };
}

/** The shape an object is saved as: its geometry in its own unit. */
const paintOf = (o: PathObject): InitialPaint => ({ fill: o.fill, stroke: o.stroke, width: o.width, ...(o.join ? { join: o.join } : {}), ...(o.cap ? { cap: o.cap } : {}), ...(o.dash ? { dash: o.dash } : {}), ...(o.dashOffset ? { dashOffset: o.dashOffset } : {}), ...(o.miterAngle !== undefined ? { miterAngle: o.miterAngle } : {}), ...(o.align ? { align: o.align } : {}), ...(o.arrowStart ? { arrowStart: o.arrowStart } : {}), ...(o.arrowEnd ? { arrowEnd: o.arrowEnd } : {}), opacity: o.opacity, ...(o.blend ? { blend: o.blend } : {}), ...(o.evenodd ? { evenodd: true as const } : {}), ...(o.profile ? { profile: o.profile } : {}) });
const snapshotOf = (o: PathObject, withPaint = false): InitialShape => ({ ...(withPaint ? { paint: paintOf(o) } : {}), sub: o.base ?? o.sub, ...(o.base ? { base: o.base, sub: o.sub } : {}), ...(o.radius !== undefined ? { radius: o.radius } : {}), ...(o.smoothing !== undefined ? { smoothing: o.smoothing } : {}), ...(o.params ? { params: o.params } : {}), ...(o.rot ? { rot: o.rot } : {}), unit: o.unit });

/** The object with its saved shape put back, its middle at `centre` (the same frame as the object). */
function shapeBack(o: PathObject, init: InitialShape, centre: { x: D.Dyadic; y: D.Dyadic }): PathObject {
  const { rot: _r, radius: _rad, smoothing: _sm, base: _b, params: _p, ...bare } = o;
  // a saved look replaces the current one whole (an option it did not have is cleared)
  const { join: _j, cap: _c, dash: _d, dashOffset: _do, miterAngle: _m, align: _al, arrowStart: _as, arrowEnd: _ae, blend: _bl, evenodd: _eo, profile: _pr, ...unpainted } = bare;
  const rest: typeof bare = init.paint ? { ...unpainted, ...init.paint } : bare;
  const back: PathObject = { ...rest, sub: init.sub, unit: init.unit, ...(init.base ? { base: init.base } : {}), ...(init.radius !== undefined ? { radius: init.radius } : {}), ...(init.smoothing !== undefined ? { smoothing: init.smoothing } : {}), ...(init.params ? { params: init.params } : {}), ...(init.rot ? { rot: init.rot } : {}) };
  const then = localBounds(back);
  return { ...back, anchor: { x: D.sub(centre.x, D.shift(D.fromNumber((then.minX + then.maxX) / 2), init.unit)), y: D.sub(centre.y, D.shift(D.fromNumber((then.minY + then.maxY) / 2), init.unit)) } };
}

/**
 * What can be saved and brought back for the picked items: each picked vector shape's own shape; or, with a boolean group picked whole, the
 * group: its shapes, where each is in the group, its operation and its radius (the result is derived, so it is these that are saved).
 */
export function initialShapeState(doc: DocumentStore, editor: EditorState): { count: number; saved: number; group: boolean } | null {
  const g = pickedGroup(doc, editor);
  if (g) return { count: 1, saved: g.top.initial ? 1 : 0, group: true };
  const paths = editablePaths(doc, editor).filter((o) => o.result === undefined);
  return paths.length ? { count: paths.length, saved: paths.filter((o) => o.initial).length, group: false } : null;
}

/** Save the picked shapes' shape (or the picked boolean group, as a whole) as their initial one ("Set" where there is none, "Update" to replace it): kept with the objects. One undo step. */
export function setInitialShape(doc: DocumentStore, editor: EditorState, onlyMissing = false, withPaint = false): void {
  if (editor.blockEdit()) return;
  const g = pickedGroup(doc, editor);
  if (g) {
    if (onlyMissing && g.top.initial) return;
    const f0 = g.top.frame ?? doc.space.world;
    const centre = centreIn(g.top, f0);
    const next = g.objs.map((o): PathObject => {
      if (o.result !== undefined) return { ...o, initial: { ...snapshotOf(o, withPaint), op: o.boolOps?.[o.result] ?? "union" } };
      const e = expressObjectIn(o, f0) as PathObject;
      const c = centreIn(o, f0);
      return { ...o, initial: { ...snapshotOf(o, withPaint), offset: { x: D.toNumber(D.shift(D.sub(c.x, centre.x), -e.unit)), y: D.toNumber(D.shift(D.sub(c.y, centre.y), -e.unit)) } } };
    });
    doc.commit(doc.transaction(g.top.initial ? "Update initial state of the group" : "Set initial state of the group", next));
    editor.changed();
    return;
  }
  const paths = editablePaths(doc, editor).filter((o) => o.result === undefined && !(onlyMissing && o.initial));
  if (!paths.length) return;
  const next = paths.map((o): PathObject => ({ ...o, initial: snapshotOf(o, withPaint) }));
  const updating = paths.every((o) => o.initial);
  doc.commit(doc.transaction(updating ? (paths.length === 1 ? "Update initial state" : `Update initial state of ${paths.length} shapes`) : paths.length === 1 ? "Set initial state" : `Set initial state of ${paths.length} shapes`, next));
  editor.changed();
}

/**
 * Put the picked shapes back to their initial state, about where their middle is now (paint, place and layer are as they are); or, with a
 * boolean group picked whole, the group back as it was saved: each shape of it as saved and where it was in the group (about the group's
 * middle now), its operation and its radius. Shapes added to the group since, or taken from it, are not touched. One undo step.
 */
export function resetToInitialShape(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const g = pickedGroup(doc, editor);
  if (g) {
    if (!g.top.initial) return;
    const f0 = g.top.frame ?? doc.space.world;
    const centre = centreIn(g.top, f0);
    const out = new Map<string, CanvasObject>();
    for (const o of g.objs) {
      if (o.result !== undefined) {
        const init = o.initial;
        if (!init) continue;
        const { radius: _r, ...rest } = o;
        out.set(o.id, init.radius !== undefined ? { ...rest, radius: init.radius } : (rest as PathObject));
      } else if (o.initial?.offset) {
        const e = expressObjectIn(o, f0) as PathObject;
        const init = e.initial!;
        const at = { x: D.add(centre.x, D.shift(D.fromNumber(init.offset!.x), init.unit)), y: D.add(centre.y, D.shift(D.fromNumber(init.offset!.y), init.unit)) };
        out.set(o.id, homeObject(normalizeUnit(shapeBack(e, init, at)), doc.space));
      }
    }
    // the operation of each group as saved, on every object that is in it
    for (const r of g.objs) {
      const op = r.result !== undefined ? r.initial?.op : undefined;
      if (!op) continue;
      for (const o of g.objs) if (o.groups?.includes(r.result!)) {
        const cur = out.get(o.id) ?? o;
        out.set(o.id, { ...cur, boolOps: { ...(cur.boolOps ?? {}), [r.result!]: op } } as CanvasObject);
      }
    }
    if (!out.size) return;
    doc.commit(doc.transaction("Reset to initial of the group", [...out.values()]));
    editor.changed();
    return;
  }
  const next: PathObject[] = [];
  for (const o of editablePaths(doc, editor)) {
    if (!o.initial || o.result !== undefined) continue;
    next.push(homeObject(normalizeUnit(shapeBack(o, o.initial, centreIn(o, o.frame ?? doc.space.world))), doc.space) as PathObject);
  }
  if (!next.length) return;
  doc.commit(doc.transaction(next.length === 1 ? "Reset to initial" : `Reset ${next.length} shapes to their initial state`, next));
  editor.changed();
}

// ---- Combining shapes (ADR 0101, 0103) ------------------------------------------------------------------------------

const COMBINE_LABEL: Record<BoolOp, string> = { union: "Union", intersect: "Intersect", subtract: "Subtract", exclude: "Exclude" };

/** The units (at the level being worked at) of the selection: each a plain path, or a boolean group; null when something else is selected. */
function combineUnits(doc: DocumentStore, editor: EditorState): { objs: CanvasObject[]; units: number } | { problem: string } {
  const level = editor.entered.length;
  const objs = selected(doc, editor).filter((o) => !o.locked);
  const keys = new Set<string>();
  for (const o of objs) {
    const key = o.groups?.[level] ?? o.id;
    // a unit is a plain path or a boolean group (whose members and result are all selected with it)
    if (key !== o.id && !o.boolOps?.[key]) return { problem: "Ungroup those first: only shapes, and boolean groups, can be combined." };
    if (o.kind !== "path") return { problem: o.kind === "text" ? "Only shapes can be combined. Turn the text into a path first (Ctrl+E)." : "Only shapes can be combined." };
    keys.add(key);
  }
  return { objs, units: keys.size };
}

/** The boolean group that is the whole selection (its members and result), if it is: its id and operation. */
export function booleanSelection(doc: DocumentStore, editor: EditorState): { gid: string; op: BoolOp } | null {
  const level = editor.entered.length;
  const objs = selected(doc, editor);
  const gid = objs[0]?.groups?.[level];
  if (!gid || !objs.every((o) => o.groups?.[level] === gid && o.boolOps?.[gid])) return null;
  const op = objs[0]!.boolOps![gid]!;
  return resultOf(doc.all(), gid) ? { gid, op } : null;
}

export const canCombine = (doc: DocumentStore, editor: EditorState): boolean => {
  const u = combineUnits(doc, editor);
  return ("units" in u && u.units >= 2) || booleanSelection(doc, editor) !== null;
};
/** (the Combine button is also there to take shapes out of the group being worked in: see `groupJoinMode`) */

/**
 * How the picked shapes can join or leave a boolean group: "add" when one boolean group is picked with plain shapes beside it (they can
 * become shapes of it, as well as being combined with it as a whole); "out" when shapes of the group being worked in are picked (they can
 * be taken out of it); null otherwise.
 */
export function groupJoinMode(doc: DocumentStore, editor: EditorState): "add" | "out" | null {
  const level = editor.entered.length;
  const objs = selected(doc, editor).filter((o) => !o.locked);
  if (!objs.length) return null;
  const inner = editor.entered[level - 1];
  if (inner && objs.every((o) => o.boolOps?.[inner] && operandOf(o) === inner && !(isResult(o) && o.result === inner))) return "out";
  const keys = new Map<string, CanvasObject[]>();
  for (const o of objs) {
    const k = o.groups?.[level] ?? o.id;
    keys.set(k, [...(keys.get(k) ?? []), o]);
  }
  const groups = [...keys.entries()].filter(([k, list]) => list.some((o) => k !== o.id && o.boolOps?.[k]));
  const plain = [...keys.entries()].filter(([k, list]) => list.length === 1 && list[0]!.id === k && list[0]!.kind === "path");
  return groups.length === 1 && plain.length >= 1 && groups.length + plain.length === keys.size ? "add" : null;
}

/** Make the plain shapes picked beside a boolean group shapes of it (as the group's own operation). One undo step: the result follows. */
export function addToBooleanGroup(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit() || groupJoinMode(doc, editor) !== "add") return;
  const level = editor.entered.length;
  const objs = selected(doc, editor).filter((o) => !o.locked);
  const gid = objs.map((o) => o.groups?.[level]).find((k): k is string => !!k && objs.some((x) => x.boolOps?.[k] && x.groups?.[level] === k))!;
  const op = objs.find((o) => o.boolOps?.[gid])!.boolOps![gid]!;
  const plain = objs.filter((o) => o.groups?.[level] === undefined && o.kind === "path");
  const next = plain.map((o) => ({ ...o, groups: [...(o.groups ?? []), gid], boolOps: { ...(o.boolOps ?? {}), [gid]: op } }) as CanvasObject);
  doc.commit(doc.transaction(next.length === 1 ? "Add to group" : `Add ${next.length} shapes to the group`, next));
  editor.select(expandToUnits(doc.ordered(), [resultOf(doc.all(), gid)!], editor.entered));
}

/** Take the shapes picked inside a boolean group out of it (they stay where they are, as plain shapes of the level above). One undo step: the result follows. */
export function takeOutOfBooleanGroup(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit() || groupJoinMode(doc, editor) !== "out") return;
  const gid = editor.entered[editor.entered.length - 1]!;
  const objs = selected(doc, editor).filter((o) => !o.locked);
  const next = objs.map((o): CanvasObject => {
    const { [gid]: _op, ...ops } = o.boolOps ?? {};
    const { [gid]: _name, ...names } = o.groupNames ?? {};
    const chain = (o.groups ?? []).filter((g) => g !== gid);
    const { boolOps: _b, groups: _g, groupNames: _gn, ...rest } = o;
    return { ...rest, ...(chain.length ? { groups: chain } : {}), ...(Object.keys(ops).length ? { boolOps: ops } : {}), ...(Object.keys(names).length ? { groupNames: names } : {}) } as CanvasObject;
  });
  doc.commit(doc.transaction(next.length === 1 ? "Remove from group" : `Take ${next.length} shapes out of the group`, next));
  editor.entered = editor.entered.slice(0, -1);
  editor.select(next.map((o) => o.id));
}

/**
 * Combine the selected shapes with a Boolean operation (union, intersect, subtract the front ones from the back one, exclude where they
 * overlap), without destroying them (ADR 0103): they become a group with an operation, stay editable inside it, and
 * the group's result, made in the same transaction, is what is drawn. One undo step. On a boolean group, it changes the operation instead.
 */
export function combineSelection(doc: DocumentStore, editor: EditorState, op: BoolOp): void {
  if (editor.blockEdit()) return;
  const say = (m: string): void => {
    editor.message = m;
    editor.changed();
  };
  const current = booleanSelection(doc, editor);
  if (current) return setBooleanOp(doc, editor, current.gid, op);
  const u = combineUnits(doc, editor);
  if ("problem" in u) return say(u.problem);
  if (u.units < 2) return say("Select two or more shapes to combine them.");
  const gid = newObjectId();
  const next = groupObjects(u.objs, editor.entered.length, gid).map((o) => ({ ...o, boolOps: { ...(o.boolOps ?? {}), [gid]: op } }) as CanvasObject);
  const tx = doc.transaction(u.units === 2 ? COMBINE_LABEL[op] : `${COMBINE_LABEL[op]} of ${u.units} shapes`, next);
  const made = tx.after.get([...tx.after.keys()].find((id) => { const o = tx.after.get(id); return o && isResult(o) && o.result === gid; }) ?? "");
  if (!made) return say("Those shapes could not be combined: their outlines meet in a way that cannot be told apart. Move one a little and try again.");
  doc.commit(tx);
  editor.select(expandToUnits(doc.ordered(), [made], editor.entered));
}

/** Change the operation of a boolean group (its members and its result carry it); the result follows. */
export function setBooleanOp(doc: DocumentStore, editor: EditorState, gid: string, op: BoolOp): void {
  if (editor.blockEdit()) return;
  const members = [...doc.all()].filter((o) => o.boolOps?.[gid] && o.boolOps[gid] !== op);
  if (!members.length) return;
  doc.commit(doc.transaction(`Change to ${COMBINE_LABEL[op].toLowerCase()}`, members.map((o) => ({ ...o, boolOps: { ...o.boolOps, [gid]: op } }) as CanvasObject)));
  editor.changed();
}

/** Take a boolean group apart: its shapes come back as they were (still where they are), and its result goes. */
export function releaseBoolean(doc: DocumentStore, editor: EditorState, gid: string): void {
  if (editor.blockEdit()) return;
  const all = [...doc.all()].filter((o) => o.groups?.includes(gid));
  const result = all.find((o) => isResult(o) && o.result === gid);
  const members = all.filter((o) => o !== result).map((o): CanvasObject => {
    const { boolOps, groupNames, groups, ...rest } = o;
    const { [gid]: _op, ...ops } = boolOps ?? {};
    const { [gid]: _name, ...names } = groupNames ?? {};
    const chain = (groups ?? []).filter((g) => g !== gid);
    return { ...rest, ...(chain.length ? { groups: chain } : {}), ...(Object.keys(ops).length ? { boolOps: ops } : {}), ...(Object.keys(names).length ? { groupNames: names } : {}) } as CanvasObject;
  });
  doc.commit(doc.transaction("Release the shapes", members, result ? [result.id] : []));
  editor.select(members.map((o) => o.id));
}

/** Make a boolean group one plain path: its result stays (with its look), the shapes inside it go. One undo step brings them back. */
export function flattenBoolean(doc: DocumentStore, editor: EditorState, gid: string): void {
  if (editor.blockEdit()) return;
  const all = [...doc.all()].filter((o) => o.groups?.includes(gid));
  const result = all.find((o) => isResult(o) && o.result === gid) as PathObject | undefined;
  if (!result) return;
  const { boolOps, groupNames, groups, result: _r, radius: _rad, base: _base, ...rest } = result;
  const { [gid]: _op, ...ops } = boolOps ?? {};
  const { [gid]: _name, ...names } = groupNames ?? {};
  const chain = (groups ?? []).filter((g) => g !== gid);
  const flat = { ...rest, ...(chain.length ? { groups: chain } : {}), ...(Object.keys(ops).length ? { boolOps: ops } : {}), ...(Object.keys(names).length ? { groupNames: names } : {}) } as PathObject;
  doc.commit(doc.transaction("Flatten", [flat], all.filter((o) => o !== result).map((o) => o.id)));
  editor.select([flat.id]);
}

/** Flatten what is selected (Ctrl+E): a boolean group becomes one path, text becomes paths. */
export function flattenSelection(doc: DocumentStore, editor: EditorState): void {
  const b = booleanSelection(doc, editor);
  if (b) flattenBoolean(doc, editor, b.gid);
  else convertTextToPath(doc, editor);
}

// ---- Text to path (ADR 0102) ----------------------------------------------------------------------------------------

/** The selected text objects that can be turned into paths (not locked). */
const outlinable = (doc: DocumentStore, editor: EditorState): TextObject[] => selected(doc, editor).filter((o): o is TextObject => o.kind === "text" && !o.locked);

export const canOutline = (doc: DocumentStore, editor: EditorState): boolean => outlinable(doc, editor).length > 0;

/** A text as the filled path of its letters, the same object otherwise (null: it has none), and how many letters have no outline. */
export function textAsPath(o: TextObject): { path: PathObject | null; missing: number } {
  const { sub, missing } = textOutline(o);
  if (!sub.length) return { path: null, missing };
  const { kind: _k, md, w: _w, size, color, gradient, rot: _r, lineHeight: _l, tracking: _t, align: _a, autoWidth: _f, ...base } = o;
  const plain = plainText(md, MAX_NAME_LENGTH).replace(/\s+/g, " ").trim(); // (the words, not the Markdown: no tags, no marks)
  return { path: { ...base, kind: "path", sub, fill: gradient ?? color, stroke: null, width: Math.max(size * 0.05, Number.MIN_VALUE), ...(!base.name && plain ? { name: plain } : {}) } as PathObject, missing };
}

/**
 * Turn the selected text into paths, in place: the same object (its id, so a mention of it still finds it, its layer name, group, tags,
 * place in the stacking order and opacity), now a filled compound path of the letters' own outlines. One undo step. Characters the
 * bundled font lacks (drawn by the system font) have no outline and are left out, which is said.
 */
export function convertTextToPath(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const texts = outlinable(doc, editor);
  if (!texts.length) return;
  let missing = 0;
  const made: CanvasObject[] = [];
  for (const o of texts) {
    const t = textAsPath(o);
    missing += t.missing;
    if (t.path) made.push(homeObject(normalizeUnit(t.path), doc.space));
  }
  if (!made.length) {
    editor.message = "There is nothing in that text to turn into a path.";
    editor.changed();
    return;
  }
  doc.commit(doc.transaction(made.length === 1 ? "Convert text to path" : `Convert ${made.length} texts to paths`, made));
  editor.message = missing ? `${missing} character${missing === 1 ? "" : "s"} in a system font could not be turned into a path and ${missing === 1 ? "was" : "were"} left out.` : "";
  editor.changed();
}

/** A pen stroke as an open path of the same colour and width, with round ends (curve fitting within a quarter of the width). */
function lineOfStroke(o: StrokeObject, doc: DocumentStore): PathObject {
  const { kind: _k, points: _pts, color, rot: _r, pen: _pen, ...base } = o;
  return homeObject(normalizeUnit({ ...base, kind: "path", sub: [fitPolyline(strokePoints(o), Math.max(o.width / 4, Number.MIN_VALUE))], fill: null, stroke: color, width: o.width } as PathObject), doc.space) as PathObject;
}
/** The selected lines whose outline can be made a shape or given a width profile: paths, and pen strokes as paths. */
const strokable = (doc: DocumentStore, editor: EditorState): PathObject[] => selected(doc, editor).flatMap((o) => (o.kind === "path" && o.stroke !== null && !o.result && !o.container && o.sub.length > 0 ? [o] : o.kind === "stroke" && !o.locked && o.points.length >= 4 ? [lineOfStroke(o, doc)] : []));
export const canOutlineStroke = (doc: DocumentStore, editor: EditorState): boolean => selected(doc, editor).some((o) => (o.kind === "path" && o.stroke !== null && !o.result && !o.container && o.sub.length > 0) || (o.kind === "stroke" && !o.locked && o.points.length >= 4));

/**
 * Make the stroke of the picked paths a shape (ADR 0143), with a width profile when one is given (a taper). A path with no fill becomes
 * the shape in place (the same object, the stroke's paint as its fill); one with a fill keeps it and gets the shape as a new object above.
 * Width, corners, ends, dashes and arrow heads are in the shape. One undo step.
 */
export function outlineStroke(doc: DocumentStore, editor: EditorState, given?: WidthProfile): void {
  if (editor.blockEdit()) return;
  const paths = strokable(doc, editor);
  const changed: CanvasObject[] = [];
  const picked: string[] = [];
  const all = doc.ordered();
  let profile = given;
  for (const o of paths) {
    // (a pen's line whose width changes is a shape already: that one, as few nodes as keep it)
    const pen = doc.get(o.id), laid = !given && pen?.kind === "stroke" ? penShape(pen) : null;
    if (laid?.fill) {
      const { grain: _g, stroke: _st, ...shape } = laid;
      changed.push(homeObject(normalizeUnit({ ...shape, stroke: null, sub: joinedOutline(laid.sub, pen!.kind === "stroke" ? pen!.width : 1) }), doc.space));
      picked.push(o.id);
      continue;
    }
    profile = given ?? o.profile; // (a live width profile goes into the shape)
    const { rot: _r0, base: _b0, ...flat } = o;
    const turned: PathObject = o.rot ? { ...flat, sub: pathSubs(o) } : o;
    const aligned = alignedOutlineOf(turned, profile);
    if (!aligned) editor.message = "That outline could not be made inside or outside the edge; it is centred.";
    const sub = joinedOutline(aligned ?? outlineOf(turned, profile), o.width);
    if (!sub.length) continue;
    const { profile: _pf, net: _nt, regions: _rg, join: _j, cap: _c, align: _a, dash: _d, dashOffset: _do, arrowStart: _as, arrowEnd: _ae, miterAngle: _m, shape: _s, params: _p, radius: _r, base: _b, initial: _i, evenodd: _e, rot: _rot, sub: _sub, fill, stroke, ...keep } = o;
    const shape: PathObject = { ...keep, kind: "path", sub, fill: stroke, stroke: null, width: o.width };
    if (fill !== null) {
      const bare: PathObject = { ...keep, kind: "path", sub: o.sub, fill, stroke: null, width: o.width, ...(o.rot ? { rot: o.rot } : {}), ...(o.shape ? { shape: o.shape } : {}), ...(o.params ? { params: o.params } : {}), ...(o.radius !== undefined ? { radius: o.radius } : {}), ...(o.base ? { base: o.base } : {}), ...(o.evenodd ? { evenodd: true as const } : {}) };
      const made = normalizeUnit({ ...shape, id: newObjectId(), name: `${o.name ?? "Path"} outline`.slice(0, MAX_NAME_LENGTH) }) as PathObject;
      const placed = placeAbove(all, [made], o)[0] ?? made;
      changed.push(bare, placed);
      picked.push(placed.id);
    } else {
      changed.push(shape);
      picked.push(o.id);
    }
  }
  if (!changed.length) {
    editor.message = "There is no stroke to turn into a shape.";
    editor.changed();
    return;
  }
  doc.commit(doc.transaction(profile ? `Width: ${profile}` : paths.length === 1 ? "Outline stroke" : `Outline stroke of ${paths.length} paths`, changed));
  editor.select(picked);
  editor.changed();
}

/** Give the picked lines a width profile that stays live (a taper, ADR 0150), or take it away with null; asking for the one they have takes it away. One undo step. */
export function setWidthProfile(doc: DocumentStore, editor: EditorState, profile: WidthProfile | null): void {
  if (editor.blockEdit()) return;
  const paths = strokable(doc, editor).filter((o) => !o.net);
  const next = paths.map((o) => {
    const { profile: _p, ...rest } = o;
    return profile && o.profile !== profile ? { ...rest, profile } : rest;
  });
  if (!next.length) return;
  doc.commit(doc.transaction(profile ? `Width: ${profile}` : "Width: even", next));
  editor.changed();
}

const simplifiable = (doc: DocumentStore, editor: EditorState): PathObject[] => selected(doc, editor).filter((o): o is PathObject => o.kind === "path" && !o.result && !o.container && o.sub.some((s) => s.n.length / NODE > 2));
export const canSimplify = (doc: DocumentStore, editor: EditorState): boolean => simplifiable(doc, editor).length > 0;
/** The selected paths made of several separate pieces. */
const splittable = (doc: DocumentStore, editor: EditorState): PathObject[] => simplifiable(doc, editor).filter((o) => !o.net && piecesOf(o.sub).length > 1);
export const canSplitPaths = (doc: DocumentStore, editor: EditorState): boolean => splittable(doc, editor).length > 0;
/** Each separate piece of a path (an outline and its holes) an object of its own, in the same place and look; one step of undo. */
export function splitPaths(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const paths = splittable(doc, editor);
  if (!paths.length) return;
  const made = paths.flatMap((o) => {
    const { shape: _s, backdrop: _bd, params: _p, radius: _r, base: _b, initial: _i, gen: _g, ...rest } = o; // (pieces are paths: no adjustment shape)
    const pieces = piecesOf(o.sub);
    return pieces.map((subs, i): PathObject => ({ ...rest, id: newObjectId(), z: o.z + (i / pieces.length) * 1e-3, sub: subs.map((k) => o.sub[k]!) }));
  });
  doc.commit(doc.transaction(`Split into ${made.length} pieces`, made, paths.map((o) => o.id)));
  editor.select(made.map((o) => o.id));
  editor.changed();
}
const penStrokes = (doc: DocumentStore, editor: EditorState): StrokeObject[] => selected(doc, editor).filter((o): o is StrokeObject => o.kind === "stroke" && o.points.length >= 4);
export const canStrokeToPath = (doc: DocumentStore, editor: EditorState): boolean => penStrokes(doc, editor).length > 0;

/**
 * Fewer nodes for the same shape (curve fitting within a fiftieth of the shape's longer side, but never finer than half its outline). A
 * shape made by a tool (rectangle, polygon, rounded corners) is no longer that shape afterwards, so it loses its parameters. One undo step.
 */
export function simplifySelection(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const paths = simplifiable(doc, editor);
  let before = 0;
  let after = 0;
  const next = paths.flatMap((o): PathObject[] => {
    const b = geometryBounds(o.sub);
    const tol = Math.max(Math.max(b.maxX - b.minX, b.maxY - b.minY) / 400, o.width / 8, Number.MIN_VALUE);
    const sub = o.sub.map((s) => simplifySub(s, tol));
    const count = (subs: readonly SubPath[]): number => subs.reduce((a, s) => a + s.n.length / NODE, 0);
    if (count(sub) >= count(o.sub)) return [];
    before += count(o.sub);
    after += count(sub);
    const { shape: _s, params: _p, radius: _r, base: _b, initial: _i, ...rest } = o; // (a path now; an adjustment shape stays one)
    return [{ ...rest, sub }];
  });
  if (!next.length) {
    editor.message = "Those paths cannot be simplified further.";
    editor.changed();
    return;
  }
  doc.commit(doc.transaction(next.length === 1 ? "Simplify path" : `Simplify ${next.length} paths`, next));
  editor.message = `${before} nodes became ${after}.`;
  editor.changed();
}

/** Pen strokes as open paths of the same colour and width, with round ends (curve fitting within a quarter of the width): editable with Edit nodes. One undo step. */
export function strokeToPath(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const made = penStrokes(doc, editor).map((o) => lineOfStroke(o, doc));
  if (!made.length) return;
  doc.commit(doc.transaction(made.length === 1 ? "Stroke to path" : `${made.length} pen strokes to paths`, made));
  editor.changed();
}

/**
 * What Export… would send out (ADR 0147), or null when nothing is picked: a sheet (its own box, with what is on it) when one sheet is
 * picked, otherwise the picked things (their box, with half the widest outline added). Only these are drawn, not what lies behind them.
 */
export function exportTarget(doc: DocumentStore, editor: EditorState): ExportTarget | null {
  // (the bars ask several times after each change whether there is anything to export: worked out once per document and selection)
  const key = `${doc.revision}|${[...editor.selection].join(",")}`;
  if (lastTarget?.doc === doc && lastTarget.key === key) return lastTarget.target;
  const target = exportTargetNow(doc, editor);
  lastTarget = { doc, key, target };
  return target;
}
let lastTarget: { doc: DocumentStore; key: string; target: ExportTarget | null } | null = null;

function exportTargetNow(doc: DocumentStore, editor: EditorState): ExportTarget | null {
  const sel = selected(doc, editor).filter((o) => !o.hidden && !isMaskObject(o));
  if (!sel.length) return null;
  const ids = new Set<ObjectId>([...sel.map((o) => o.id)]);
  for (const id of descendantsOf(doc.all(), new Set(ids))) ids.add(id);
  const sheets = sel.filter((o) => isContainer(o) && !o.rot);
  const sheet = sheets.length === 1 && sel.every((o) => o.id === sheets[0]!.id || ids.has(o.id) && descendantsOf(doc.all(), new Set([sheets[0]!.id])).includes(o.id)) ? sheets[0]! : null;
  return buildTarget(doc, sel, sheet);
}

/**
 * Everything Export… would send out: one target, or one for each sheet when several sheets are picked (and nothing but them and what is on
 * them), in reading order, so they can leave together (a ZIP, or the pages of one PDF).
 */
export function exportTargets(doc: DocumentStore, editor: EditorState): ExportTarget[] {
  const sel = selected(doc, editor).filter((o) => !o.hidden && !isMaskObject(o));
  const plainSheet = (o: CanvasObject): boolean => isContainer(o) && !o.rot && !isMaskSheet(o);
  const sheets: CanvasObject[] = sel.filter(plainSheet);
  if (sheets.length >= 2) {
    const within = new Set<ObjectId>(sheets.map((o) => o.id));
    for (const id of descendantsOf(doc.all(), new Set(within))) within.add(id);
    if (sel.every((o) => within.has(o.id))) {
      const rows = [...sheets].sort((a, b) => {
        const ba = worldBounds(a), bb = worldBounds(b);
        return D.cmp(ba.min.y, bb.min.y) || D.cmp(ba.min.x, bb.min.x);
      });
      return rows.map((sh) => buildTarget(doc, [sh], sh)).filter((t): t is ExportTarget => t !== null);
    }
  }
  const one = exportTarget(doc, editor);
  return one ? [one] : [];
}

/** The selected things, each on its own: what is on a selected sheet goes with the sheet, and a group is one thing. Top to bottom, then left to right. */
function selectedUnits(doc: DocumentStore, editor: EditorState): CanvasObject[][] {
  const units = new Map<string, CanvasObject[]>();
  const picked = rootsOf(selected(doc, editor).filter((x) => !x.hidden && !isMaskObject(x) && !(x.kind === "path" && x.params?.link))); // (a connector belongs to its balloons)
  const ids = new Set(picked.map((o) => o.id));
  const unitOf = (o: CanvasObject): string => o.groups?.[0] ?? o.id;
  for (const o of picked) {
    // (the words in a shape or along a path that is selected too are one thing with it)
    const parent = o.kind === "text" ? parentOf(o) : undefined;
    const key = parent !== undefined && ids.has(parent) ? unitOf(doc.get(parent)!) : unitOf(o);
    (units.get(key) ?? units.set(key, []).get(key)!).push(o);
  }
  const top = (u: readonly CanvasObject[]) => worldBounds(u[0]!);
  return [...units.values()].sort((a, b) => D.cmp(top(a).min.y, top(b).min.y) || D.cmp(top(a).min.x, top(b).min.x));
}

/** Each selected thing as an export of its own (a page of a PDF, a file of a ZIP); none when there are not several. */
export function exportEachTargets(doc: DocumentStore, editor: EditorState): ExportTarget[] {
  const units = selectedUnits(doc, editor);
  if (units.length < 2) return [];
  return units.map((u) => buildTarget(doc, u, u.length === 1 && isContainer(u[0]!) && !u[0]!.rot ? u[0]! : null)).filter((t): t is ExportTarget => t !== null);
}

/**
 * A linked copy of what is selected, beside it: a box of its size that shows it live (a fill of those objects, once), so a change to the
 * original shows in every copy. Why not, when it cannot be made.
 */
export function linkedCopy(doc: DocumentStore, editor: EditorState, avg: (ids: readonly string[]) => string): string | null {
  if (editor.blockEdit()) return "The canvas cannot be changed now.";
  const roots = rootsOf(selected(doc, editor).filter((o) => !o.hidden && !isMaskObject(o)));
  const t = roots.length ? buildTarget(doc, roots, null) : null;
  if (!t) return "Nothing that can be seen is selected.";
  const unit = roots[0]!.unit, long = (a: D.Dyadic, b: D.Dyadic): number => D.toNumber(D.shift(D.sub(b, a), -unit)), w = long(t.min.x, t.max.x), h = long(t.min.y, t.max.y);
  if (!(w > 0 && h > 0)) return "What is selected has no size to copy.";
  const ids = withDescendants(doc.all(), roots.map((o) => o.id)), parent = roots.every((o) => o.parent === roots[0]!.parent) ? roots[0]!.parent : undefined;
  if (ids.length > MAX_SOURCE_OBJECTS) return `A linked copy is of at most ${MAX_SOURCE_OBJECTS.toLocaleString()} items.`;
  const obj: PathObject = {
    id: newObjectId(), kind: "path", ...(t.frame === doc.space.world ? {} : { frame: t.frame }), anchor: parent === undefined ? freeRight(doc, t.frame, { x: t.max.x, y: t.min.y }, w, h, unit) : { x: D.add(t.max.x, D.shift(D.fromNumber(w * 0.1), unit)), y: t.min.y }, unit, z: doc.topZ() + 1, opacity: 1, attachmentTargetId: null,
    sub: rectSubs(0, 0, w, h), fill: { ...newTexture({ kind: "objects", ids }, avg(ids)), mode: "fit" }, stroke: null, width: Math.max(w, h) / 200, shape: "rect", name: `Copy of ${t.name}`.slice(0, 200), ...(parent !== undefined ? { parent } : {}),
  };
  const made = homeObject(normalizeUnit(obj), doc.space);
  doc.commit(doc.transaction("Linked copy", [made]));
  editor.select([made.id]);
  editor.changed();
  return null;
}

/** The nearest place to the right of `at` where `w` × `h` (units of 2^`unit`) covers nothing on the canvas. */
function freeRight(doc: DocumentStore, frame: Frame, at: { x: D.Dyadic; y: D.Dyadic }, w: number, h: number, unit: number): { x: D.Dyadic; y: D.Dyadic } {
  const long = (n: number): D.Dyadic => D.shift(D.fromNumber(n), unit), gap = long(Math.max(w, h) * 0.05), bottom = D.add(at.y, long(h));
  const there = [...doc.all()].filter((o) => !o.hidden && (o.frame ?? doc.space.world) === frame).map(worldBounds).filter((b) => D.cmp(b.min.y, bottom) < 0 && D.cmp(b.max.y, at.y) > 0).sort((a, b) => D.cmp(a.min.x, b.min.x));
  let x = D.add(at.x, gap);
  for (const b of there) if (D.cmp(b.max.x, x) > 0 && D.cmp(b.min.x, D.add(x, long(w))) < 0) x = D.add(b.max.x, gap); // (leftmost first: what was passed is never met again)
  return { x, y: at.y };
}

/**
 * The selected shape's pattern as one seamless tile, a rectangle in the free room beside it: exported, it repeats edge to edge. `cells`: it
 * comes round after this many motifs across and down, a smaller tile of a pattern that needs many. `at`: its top left corner, and the sheet it is on. Why not, when it cannot be.
 */
export function seamlessTile(doc: DocumentStore, editor: EditorState, cells?: number, at?: { x: D.Dyadic; y: D.Dyadic; frame: Frame; sheet?: ObjectId }): string | null {
  if (editor.blockEdit()) return "The canvas cannot be changed now.";
  const o = selected(doc, editor).find((x): x is PathObject => x.kind === "path" && isTexture(x.fill) && x.fill.mode === "tile");
  if (!o || !isTexture(o.fill)) return "Select a shape with a repeated objects fill.";
  if (!repeats(o.fill)) return o.fill.across ? "A pattern that changes across its shape does not repeat: set that to none for a seamless tile." : "Rings, a kaleidoscope and a border do not repeat: choose another grid for a seamless tile.";
  const r = repeatOf(o, cells ? { ...o.fill, vary: { ...varyOf(o.fill), repeat: cells } } : o.fill);
  if (!r) return "Its objects cannot be drawn now.";
  if (!(r.fill.scale >= MIN_SCALE && r.fill.scale <= MAX_SCALE)) return "Its tiles are too small or too large for that.";
  const b = worldBounds(o), { rot: _r, groups: _g, groupNames: _n, parent: _p, shape: _s, params: _pa, radius: _ra, base: _b, initial: _i, backdrop: _bd, adjust: _a, boolOps: _bo, result: _re, gen: _ge, evenodd: _e, styles: _st, ...rest } = o;
  const frame = o.frame ?? doc.space.world, put = at ?? freeRight(doc, frame, { x: b.max.x, y: b.min.y }, r.w, r.h, o.unit), home = at?.frame ?? frame;
  const { frame: _f, ...plain } = rest;
  const made = homeObject(normalizeUnit({ ...plain, ...(home === doc.space.world ? {} : { frame: home }), ...(at?.sheet !== undefined ? { parent: at.sheet } : {}), id: newObjectId(), anchor: { x: put.x, y: put.y }, z: doc.topZ() + 1, opacity: 1, sub: rectSubs(0, 0, r.w, r.h), shape: "rect", fill: r.fill, stroke: null, name: "Seamless tile" } as PathObject), doc.space);
  doc.commit(doc.transaction("Make a seamless tile", [made]));
  editor.select([made.id]);
  editor.message = "A seamless tile, beside the shape: export it, and it repeats edge to edge.";
  editor.changed();
  return null;
}

/** The sheets that cut an object: those it is on that hide what lies outside them, innermost first (what the canvas does when it draws it). */
const clipSheetsOf = (doc: DocumentStore) => (o: CanvasObject): PathObject[] => ancestorsOf((id) => doc.get(id), o).filter((a) => a.container.clip);

export function buildTarget(doc: DocumentStore, sel: readonly CanvasObject[], sheet: CanvasObject | null): ExportTarget | null {
  const ids = new Set<ObjectId>([...sel.map((o) => o.id)]);
  for (const id of descendantsOf(doc.all(), new Set(ids))) ids.add(id);
  const all = [...ids].map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o && !o.hidden && !isMaskObject(o));
  const first = sheet ?? sel[0]!;
  const frame = first.frame ?? doc.space.world;
  let bounds: { min: { x: D.Dyadic; y: D.Dyadic }; max: { x: D.Dyadic; y: D.Dyadic } } | null = null;
  if (sheet) bounds = worldBounds(sheet);
  else {
    // the outlines are part of what is seen: add half the widest to every side; what a clipping sheet holds counts only where the sheet lets it
    // through (a pattern that runs past its sheet is framed by the sheet), and what lies wholly outside it not at all
    const half = Math.max(0, ...sel.map((o) => (o.kind === "path" ? (inkStyle(o)?.width ?? 0) / 2 : o.kind === "stroke" ? o.width / 2 : 0) * 2 ** (o.unit - first.unit)));
    const pad = D.shift(D.fromNumber(half), first.unit);
    const clips = clipSheetsOf(doc);
    for (const o of sel) {
      const b = worldBounds(expressObjectIn(o, frame));
      // a blur or a drop shadow spreads past the object: the picture leaves room for it, so it is not cut (a share of the object's own size, as on the canvas)
      const spread = reachFraction(o.adjust, o.kind === "image");
      const room = spread ? D.shift(D.fromNumber(spread * Math.max(D.toNumber(D.shift(D.sub(b.max.x, b.min.x), -first.unit)), D.toNumber(D.shift(D.sub(b.max.y, b.min.y), -first.unit)))), first.unit) : null;
      const pad2 = room ? D.add(pad, room) : pad;
      let [x0, y0, x1, y1] = [D.sub(b.min.x, pad2), D.sub(b.min.y, pad2), D.add(b.max.x, pad2), D.add(b.max.y, pad2)];
      const cuts = clips(o);
      for (const c of cuts) {
        const cb = worldBounds(expressObjectIn(c, frame));
        if (D.cmp(cb.min.x, x0) > 0) x0 = cb.min.x;
        if (D.cmp(cb.min.y, y0) > 0) y0 = cb.min.y;
        if (D.cmp(cb.max.x, x1) < 0) x1 = cb.max.x;
        if (D.cmp(cb.max.y, y1) < 0) y1 = cb.max.y;
      }
      if (cuts.length && (D.cmp(x0, x1) >= 0 || D.cmp(y0, y1) >= 0)) continue;
      if (!bounds) bounds = { min: { x: x0, y: y0 }, max: { x: x1, y: y1 } };
      else {
        if (D.cmp(x0, bounds.min.x) < 0) bounds.min.x = x0;
        if (D.cmp(y0, bounds.min.y) < 0) bounds.min.y = y0;
        if (D.cmp(x1, bounds.max.x) > 0) bounds.max.x = x1;
        if (D.cmp(y1, bounds.max.y) > 0) bounds.max.y = y1;
      }
    }
  }
  if (!bounds) return null;
  const { min, max } = bounds;
  const lw = D.toNumber(D.shift(D.sub(max.x, min.x), -first.unit)), lh = D.toNumber(D.shift(D.sub(max.y, min.y), -first.unit));
  if (!(lw > 0 && lh > 0) || !Number.isFinite(lw + lh)) return null;
  const paths = all.filter((o): o is PathObject => o.kind === "path" && !isBoolMember(o));
  const vectors = all.every((o) => o.kind === "path") && paths.length ? paths : null;
  const only = sel.length === 1 ? sel[0]! : null;
  const original = only && only.kind === "image" && !only.crop ? { w: only.pixelW, h: only.pixelH } : null;
  const name = sheet?.name ?? selectionName(doc, sel);
  return { kind: sheet ? "sheet" : "selection", name, frame, min, max, ids, ratio: lw / lh, vectors, original, world: { w: lw, h: lh } };
}

/** The first words of a text (its Markdown marks left out), for a name. */
const firstWords = (md: string, n = 5): string => md.replace(/[#*_`>\[\]()!~|-]+/g, " ").split(/\s+/).filter(Boolean).slice(0, n).join(" ");

/**
 * What an export of these objects is called: its own name; a group's name when they are one group; a shape with its words (a balloon) by
 * its name or its words; a text by its first words; else what it is (picture, shape...). Several things: the first one's, and how many more.
 */
function selectionName(doc: DocumentStore, sel: readonly CanvasObject[]): string {
  const g = sel[0]?.groups?.[0];
  if (g && sel.every((o) => o.groups?.[0] === g)) {
    const named = sel.find((o) => o.groupNames?.[g])?.groupNames?.[g];
    if (named) return named;
  }
  const ids = new Set(sel.map((o) => o.id));
  // (words in a picked shape, and connectors, go with what holds them)
  const units = sel.filter((o) => !(o.kind === "text" && parentOf(o) !== undefined && ids.has(parentOf(o)!)) && !(o.kind === "path" && o.params?.link));
  const nameOf = (o: CanvasObject): string => {
    if (o.name) return o.name;
    if (o.kind === "text") return firstWords(o.md) || "text";
    const words = sel.find((w): w is TextObject => w.kind === "text" && parentOf(w) === o.id);
    if (words && firstWords(words.md)) return firstWords(words.md);
    // (what it is, in words a file name can say: a rectangle, a star, a speech balloon …)
    return o.kind === "stroke" ? "drawing" : kindName(o).toLowerCase();
  };
  const first = units[0] ?? sel[0];
  if (!first) return "selection";
  return units.length > 1 ? `${nameOf(first)} and ${units.length - 1} more` : nameOf(first);
}

/** The shapes an objects fill repeats, hidden ones too (hiding the source is the usual way to use it), for the SVG; null when any is not a shape. */
const sourceShapes = (doc: DocumentStore) => (ids: readonly string[]): PathObject[] | null => {
  const os = ids.map((id) => doc.get(id));
  return os.length && os.every((o): o is PathObject => o?.kind === "path") ? os.map((o) => ({ ...o, hidden: false })) : null;
};

/** The picked vectors as SVG text with the width and height the export asks for (any unit SVG knows), or null when it cannot. */
export function svgOfTarget(doc: DocumentStore, t: ExportTarget, size: { w: string; h: string }): string | null {
  return t.vectors ? exportSvg(t.vectors, doc.space, (by) => maskMembers(doc.all(), by).filter((o): o is PathObject => o.kind === "path"), size, sourceShapes(doc), false, 0, clipSheetsOf(doc)) : null;
}

/** The picked vectors as a PDF page of this size in points (ADR 0153), or null when the target is not all plain vectors or needs a picture. */
export const pdfVectorOfTarget = (doc: DocumentStore, t: ExportTarget, wPt: number, hPt: number): PdfVector | null => (t.vectors ? pdfVectorOf(t.vectors, doc.space, wPt, hPt, clipSheetsOf(doc)) : null);

/** Every shape of a document as SVG on a page of 0 to w and 0 to h (a painting's vector layer), or null when it has none. */
/**
 * A page's items as SVG over its area (a painting's vector layer as the original's shape layer): paths as they are, texts as the outlines
 * of their letters and pen strokes as lines. Null when something cannot go so (a picture, a letter in a system font), so the caller
 * keeps the layer as its picture instead of losing it.
 */
export function svgOfPage(doc: DocumentStore, area: { w: number; h: number }): string | null {
  const paths: PathObject[] = [];
  for (const o of doc.all()) {
    if (o.kind === "path") paths.push(o);
    else if (o.kind === "stroke") paths.push(lineOfStroke(o, doc));
    else if (o.kind === "text") {
      const t = textAsPath(o);
      if (t.missing) return null;
      if (t.path) paths.push(homeObject(normalizeUnit(t.path), doc.space) as PathObject);
    } else return null;
  }
  return exportSvg(paths.filter((o) => !isBoolMember(o) && !isMaskObject(o)), doc.space, (by) => maskMembers(doc.all(), by).filter((o): o is PathObject => o.kind === "path"), { w: String(area.w), h: String(area.h) }, sourceShapes(doc), false, 0, clipSheetsOf(doc), area);
}

/** The paths Export as SVG takes: the picked paths, a boolean group by its result (its shapes are not drawn on their own). */
const svgPaths = (doc: DocumentStore, editor: EditorState): PathObject[] => selected(doc, editor).filter((o): o is PathObject => o.kind === "path" && !isBoolMember(o) && !isMaskObject(o));

/** The words that warn that an SVG holds a picture of an angular gradient (SVG has none), or null when none of the shapes has one. */
export const angularWarning = (shapes: number): string | null => (shapes ? `${shapes === 1 ? "The angular gradient of 1 shape is" : `The angular gradients of ${shapes} shapes are`} saved as a picture inside the SVG: SVG has no angular gradient.` : null);

const meshWarning = (shapes: number): string | null => (shapes ? `${shapes === 1 ? "The gradient mesh of 1 shape is" : `The gradient meshes of ${shapes} shapes are`} saved as a picture inside the SVG: SVG has no gradient mesh.` : null);
const svgWarning = (paths: readonly PathObject[]): string | null => [angularWarning(angularCount(paths)), meshWarning(meshCount(paths))].filter(Boolean).join(" ") || null;
/** The warning for the SVG of these export targets (see `angularWarning`). */
export const svgWarningOfTargets = (ts: readonly ExportTarget[]): string | null => svgWarning(ts.flatMap((t) => t.vectors ?? []));

/** The warning for the SVG of the picked paths (Save as SVG, Copy as SVG, Save to library as SVG). */
export const svgWarningOfSelection = (doc: DocumentStore, editor: EditorState): string | null => svgWarning(svgPaths(doc, editor));

export const canExportSvg = (doc: DocumentStore, editor: EditorState): boolean => svgPaths(doc, editor).length > 0;

/** The picked paths as SVG text (ADR 0107), or null when none is picked or they cannot be placed together. */
export const svgOfSelection = (doc: DocumentStore, editor: EditorState): string | null => exportSvg(svgPaths(doc, editor), doc.space, (by) => maskMembers(doc.all(), by).filter((o): o is PathObject => o.kind === "path"), undefined, sourceShapes(doc), false, 0, clipSheetsOf(doc));

/** Pasted CSS text (a gradient such as `linear-gradient(...)`, or a colour such as `#71ddd3` or `oklch(...)`) becomes the fill of what is picked; false when it is not one or nothing can take it. */
export function pasteCssPaint(doc: DocumentStore, editor: EditorState, text: string): boolean {
  const g = parseCssPaint(text);
  if (!g || paintTargetCount(doc, editor) === 0 || editor.blockEdit()) return false;
  commitPaint(doc, editor, { fill: g });
  editor.message = typeof g === "string" ? "Pasted the colour as the fill." : `Pasted the ${(g as { type: string }).type} gradient as the fill.`;
  editor.changed();
  return true;
}

/**
 * Put the shapes of SVG text on the canvas (ADR 0107): centred in the view, the longer side half of the shorter side of the view, grouped
 * when there are several, picked. False (with a message) when the text is not a drawing the app can read.
 */
/**
 * SVG text as editable shapes. Pasted, it lands under the pointer at half the view; `over`: where that picture is, at its size, turn,
 * layer, sheet and group (beside a card, its place is worked out by the caller).
 */
export function importSvg(doc: DocumentStore, editor: EditorState, view: ViewState, text: string, over?: ImageObject): boolean {
  if (editor.blockEdit()) return false;
  const objs = svgShapes(doc, editor, view, text, over);
  if (!objs) {
    editor.message = "That is not an SVG drawing this app can read.";
    editor.changed();
    return false;
  }
  doc.commit(doc.transaction(`Import SVG (${plural(objs.length, "shape")})`, objs));
  editor.select(objs.map((o) => o.id));
  editor.changed();
  return true;
}

/**
 * Make vector copy: each SVG picture replaced by its shapes where it is, at its size, turn, layer, sheet and group, all in one undo step (the
 * files stay in the library). `texts`: each picture's SVG by its file; a picture whose file cannot be read stays as it is.
 */
export function vectorisePictures(doc: DocumentStore, editor: EditorState, view: ViewState, ids: readonly ObjectId[], texts: ReadonlyMap<string, string>): void {
  if (editor.blockEdit()) return;
  const made: CanvasObject[] = [], gone: ObjectId[] = [];
  let unread = 0;
  for (const id of ids) {
    const o = doc.get(id);
    if (o?.kind !== "image") continue;
    const text = texts.get(o.assetId);
    const objs = text === undefined ? null : svgShapes(doc, editor, view, text, o);
    if (!objs) unread++;
    else made.push(...objs), gone.push(id);
  }
  if (unread) editor.message = `${unread === 1 ? "One SVG picture" : `${unread} SVG pictures`} could not be read as a drawing.`;
  if (gone.length) {
    doc.commit(doc.transaction(`Make vector copy (${plural(made.length, "shape")})`, made, gone));
    editor.select(made.map((o) => o.id));
  }
  editor.changed();
}

/** The shapes of SVG text, placed (see `importSvg`), not in the document yet; null when it is not a drawing the app can read. */
export function svgShapes(doc: DocumentStore, editor: EditorState, view: ViewState, text: string, over?: ImageObject, /** Its top left corner in px of the view, and the box it is fitted in (default: its own size). */ place?: { x: number; y: number; w?: number; h?: number; /** Fit what is drawn, not its page. */ content?: boolean; /** Filled with what the file has that did not come in. */ left?: string[] }): CanvasObject[] | null {
  const svg = parseSvg(text);
  if (!svg) return null;
  const cam = view.camera;
  const vp = view.viewport;
  const at = screenToWorld(cam, vp, place ?? editor.pointerAt ?? { x: vp.width / 2, y: vp.height / 2 }); // (under the pointer, else the middle)
  let k = (0.5 * Math.min(vp.width, vp.height)) / 2 ** cam.zf / Math.max(svg.box.w, svg.box.h);
  // An SVG point → local units about the anchor: (v − c) · k.
  let cx = svg.box.x + svg.box.w / 2, cy = svg.box.y + svg.box.h / 2;
  if (place) {
    if (place.content) {
      const b = geometryBounds(svg.shapes.flatMap((s) => s.sub));
      svg.box = { x: b.minX, y: b.minY, w: Math.max(b.maxX - b.minX, 1e-9), h: Math.max(b.maxY - b.minY, 1e-9) };
    }
    const fit = Math.min(place.w !== undefined ? place.w / svg.box.w : Infinity, place.h !== undefined ? place.h / svg.box.h : Infinity);
    k = (Number.isFinite(fit) ? fit : 1) / 2 ** cam.zf;
    cx = svg.box.x;
    cy = svg.box.y;
  }
  let z0 = doc.topZ();
  let step = 1;
  let base: Pick<PathObject, "frame" | "anchor" | "unit" | "attachmentTargetId" | "parent" | "groups" | "groupNames"> = { ...(view.frame === doc.space.world ? {} : { frame: view.frame }), anchor: at, unit: -cam.zi, attachmentTargetId: null };
  if (over) {
    // The picture shows the whole drawing (or a crop of it) over pixelW × pixelH, the viewBox fitted in the middle (as `meet` does); anchor = its top left.
    const fx = over.w / (over.crop?.w ?? over.pixelW), fy = over.h / (over.crop?.h ?? over.pixelH);
    k = Math.min((over.pixelW * fx) / svg.box.w, (over.pixelH * fy) / svg.box.h);
    const left = -(over.crop?.x ?? 0) * fx + (over.pixelW * fx - svg.box.w * k) / 2, top = -(over.crop?.y ?? 0) * fy + (over.pixelH * fy - svg.box.h * k) / 2;
    cx = svg.box.x - left / k;
    cy = svg.box.y - top / k;
    z0 = over.z;
    step = 1 / (svg.shapes.length + 2); // between the picture's place and the next thing up
    base = {
      ...(over.frame ? { frame: over.frame } : {}), anchor: over.anchor, unit: over.unit, attachmentTargetId: over.attachmentTargetId,
      ...(over.parent ? { parent: over.parent } : {}), ...(over.groups ? { groups: over.groups } : {}), ...(over.groupNames ? { groupNames: over.groupNames } : {}),
    };
  }
  const toLocal = (sub: readonly SubPath[]): SubPath[] => sub.map((p) => ({ n: p.n.map((v, j) => (v - (j % 2 === 0 ? cx : cy)) * k), closed: p.closed }));
  // A turned picture turns its shapes about its own centre.
  const centre = over && { x: D.add(over.anchor.x, D.shift(D.fromNumber(over.w / 2), over.unit)), y: D.add(over.anchor.y, D.shift(D.fromNumber(over.h / 2), over.unit)) };
  const placed = (o: PathObject): PathObject => homeObject(normalizeUnit(over?.rot && centre ? rotateAbout(o, centre, over.rot) : o), doc.space) as PathObject;
  const used = new Set(svg.shapes.flatMap((s) => (s.mask !== undefined ? [s.mask] : []))), skip = (s: SvgShape): boolean => s.maskOf !== undefined && !used.has(s.maskOf);
  svg.shapes = svg.shapes.filter((s) => !skip(s));
  // A clip path of the drawing is a clipping mask (a sheet of the clip's shape, ADR 0108, 0144) that holds what it cuts, behind it; a group whose
  // look is one picture's, a sheet with no paint round it (doc/one-group.ts). One inside another is on it.
  const inside = (s: SvgShape, h: number): boolean => { for (let i = s.holder; i !== undefined; i = svg.holders[i]!.up) if (i === h) return true; return false; };
  const depth = (h: number): number => { let n = 0; for (let i = svg.holders[h]!.up; i !== undefined; i = svg.holders[i]!.up) n++; return n; };
  const soft = (sigma: number | undefined, b: { minX: number; minY: number; maxX: number; maxY: number }): { adjust?: Adjust } => { const a = sigma ? cleanAdjust({ blur: Math.min(1600, (sigma / (0.02 * Math.max(b.maxX - b.minX, b.maxY - b.minY, 1e-9))) * 100) }) : undefined; return a ? { adjust: a } : {}; };
  const holdIds = svg.holders.map(() => newObjectId());
  const holds = svg.holders.map((h, hi) => {
    const own = svg.shapes.filter((s) => inside(s, hi)), first = svg.shapes.findIndex((s) => inside(s, hi)), b = geometryBounds(own.flatMap((s) => s.sub)), blend = !h.clip && h.blend;
    return first < 0 ? null : placed({
      ...base, id: holdIds[hi]!, kind: "path", z: z0 + (first + 0.1 + 0.8 * (depth(hi) / 34)) * step, opacity: Math.max(0.01, h.opacity), sub: toLocal(h.clip ?? rectSubs(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY)), fill: null, stroke: null, width: 1e-9,
      container: h.clip ? { clip: true, mask: true, was: { fill: null, stroke: null } } : { clip: false, mask: true, one: true }, name: place || !h.clip ? h.name : `Clip ${hi + 1}`,
      ...(h.up !== undefined ? { parent: holdIds[h.up]! } : {}), ...(blend ? { blend } : {}), ...(h.clip ? {} : soft(h.blur, b)),
    } as PathObject);
  });
  const maskGroup = svg.masks.map(() => newObjectId());
  let objs: CanvasObject[] = svg.shapes.map((s, i): PathObject => placed({
    ...base,
    id: newObjectId(),
    kind: "path",
    z: z0 + (1 + i) * step,
    opacity: s.opacity,
    ...(s.holder !== undefined ? { parent: holdIds[s.holder]! } : {}),
    ...(s.blend ? { blend: s.blend } : {}), ...soft(s.blur, geometryBounds(s.sub)),
    ...(s.mask !== undefined ? { mask: { by: maskGroup[s.mask]!, ...svg.masks[s.mask]! } } : {}), ...(s.maskOf !== undefined ? { isMask: true as const, groups: [maskGroup[s.maskOf]!], groupNames: { [maskGroup[s.maskOf]!]: "Mask" } } : {}),
    sub: toLocal(s.sub),
    fill: s.fill,
    stroke: s.stroke,
    width: s.width * k,
    ...(s.join ? { join: s.join } : {}),
    ...(s.cap ? { cap: s.cap } : {}),
    ...(s.dash ? { dash: s.dash } : {}),
    ...(s.evenodd ? { evenodd: true as const } : {}),
    ...(s.adjust ? { adjust: s.adjust } : {}),
    ...(s.name ? { name: s.name } : {}),
  } as PathObject));
  // (put in by a command: each copy and each named part a group of its own, so it can be taken as one; pasted, the drawing is one group, as ever)
  if (place) {
    const ids = new Map<number, string>(), size = new Map<number, number>();
    for (const s of svg.shapes) for (const [n] of s.within ?? []) size.set(n, (size.get(n) ?? 0) + 1);
    // (a group with no name is one too, unless it only goes round all that is in another, or round the whole drawing)
    const part = (parts: ReadonlyArray<readonly [number, string]>, k: number): boolean => !!parts[k]![1] || size.get(parts[k]![0])! < (k ? size.get(parts[k - 1]![0])! : svg.shapes.length);
    objs = objs.map((o, i) => {
      const parts = svg.shapes[i]!.within ?? [], of = svg.shapes[i]!.maskOf !== undefined ? [] : parts.filter(([n], k) => size.get(n)! > 1 && part(parts, k)).slice(0, 12);
      const alone = parts.find(([n, name]) => name && size.get(n) === 1)?.[1]; // (a named part of one shape is that shape, by that name)
      if (alone) o = { ...o, name: alone };
      if (!of.length) return o;
      const groups = of.map(([n]) => ids.get(n) ?? ids.set(n, newObjectId()).get(n)!);
      return { ...o, groups, groupNames: Object.fromEntries(of.map(([, name], k) => [groups[k]!, name || "Group"])) } as CanvasObject;
    });
  }
  objs = [...holds.filter((m): m is PathObject => m !== null), ...objs];
  place?.left?.push(...svg.left);
  return objs.length > 1 ? groupObjects(objs, over?.groups?.length ?? 0) : objs;
}

/** Whether a sheet hides what lies outside it (ADR 0108): one undo step. */
export function setSheetClip(doc: DocumentStore, editor: EditorState, id: string, clip: boolean): void {
  const f = doc.get(id);
  if (editor.blockEdit() || !isContainer(f) || f.container.clip === clip) return;
  doc.commit(doc.transaction(clip ? "Clip content" : "Show content outside the sheet", [{ ...f, container: { ...f.container, clip } }]));
  editor.changed();
}

/** The next free "Sheet n" name. */
export const nextSheetName = (all: Iterable<CanvasObject>): string => {
  let n = 0;
  for (const o of all) if (isContainer(o)) n = Math.max(n, Number(/^Sheet (\d+)$/.exec(o.name ?? "")?.[1] ?? 0));
  return `Sheet ${n + 1}`;
};

/**
 * A sheet just drawn over objects takes the ones that lie wholly inside it (ADR 0108): they go on the sheet (`roots`: the ones not already on
 * another of them; what is on a sheet or in a group goes with it), the sheet goes just behind them so they stay in sight, in one step.
 */
export function drawSheetOver(doc: DocumentStore, editor: EditorState, sheet: PathObject, roots: readonly CanvasObject[]): void {
  const all = doc.ordered();
  const lowest = Math.min(...roots.map((o) => o.z));
  const below = [...all].filter((o) => o.z < lowest).pop();
  const body = { ...sheet, z: lowest - 1 };
  const placed = below ? (placeAbove(all, [body], below)[0] ?? body) : body;
  doc.commit(doc.transaction("Draw sheet", [placed, ...roots.map((o) => ({ ...o, parent: sheet.id }) as CanvasObject)]));
  editor.selectMade([placed.id]);
  editor.message = `${sheet.name ?? "The sheet"} holds ${roots.length === 1 ? "1 object" : `${roots.length} objects`} it was drawn over.`;
  editor.changed();
}

/**
 * Put the picked objects on a sheet (ADR 0108): a sheet exactly the size of the objects, put behind them, which holds them. What is inside another
 * sheet goes on the new one, which is itself on that sheet. The picked objects must be in one space.
 */
export function sheetSelection(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const picked = selected(doc, editor).filter((o) => !o.locked);
  const roots = rootsOf(picked);
  if (!roots.length) return;
  const made = sheetAround(doc, roots, doc.ordered(), "#ffffff");
  if (!made) {
    editor.message = "Those objects have no size to put on a sheet.";
    editor.changed();
    return;
  }
  doc.commit(doc.transaction("Put on sheet", [made.sheet, ...made.inside]));
  editor.select([made.sheet.id, ...picked.map((o) => o.id)]);
  editor.changed();
}

/** A new sheet exactly round these objects, and the objects on it (nothing is committed); null when they have no size. */
function sheetAround(doc: DocumentStore, roots: readonly CanvasObject[], all: readonly CanvasObject[], fill: string | null): { sheet: PathObject; inside: CanvasObject[] } | null {
  const f0 = roots[0]!.frame ?? doc.space.world;
  // (deep in a zoom, near objects can be filed in different frames: the box is taken in the first one's, and they stay where they are filed)
  const b = unionBounds(roots.map((o) => expressObjectIn(o, f0)))!;
  const unit = roots[0]!.unit;
  const w = D.toNumber(D.shift(D.sub(b.max.x, b.min.x), -unit));
  const h = D.toNumber(D.shift(D.sub(b.max.y, b.min.y), -unit));
  if (!(w > 0 && h > 0 && Number.isFinite(w + h))) return null;
  const parents = new Set(roots.map((o) => o.parent));
  const parent = parents.size === 1 ? [...parents][0] : undefined;
  const lowest = Math.min(...roots.map((o) => o.z));
  const below = [...all].filter((o) => o.z < lowest).pop();
  const body0: PathObject = {
    id: newObjectId(),
    kind: "path",
    ...(f0 === doc.space.world ? {} : { frame: f0 }),
    anchor: b.min,
    unit,
    z: lowest - 1,
    opacity: 1,
    attachmentTargetId: null,
    sub: drawnSubs("rect", 0, 0, w, h, 6, 5),
    fill,
    stroke: null,
    width: Math.max(Math.min(w, h) / 100, Number.MIN_VALUE),
    shape: "rect",
    container: { clip: true },
    name: nextSheetName(all),
    ...(parent !== undefined ? { parent } : {}),
  };
  const params = drawnParams("rect", 0, 0, w, h, 6, 5);
  const body = homeObject(normalizeUnit(params ? { ...body0, params } : body0), doc.space) as PathObject;
  const sheet = (below ? (placeAbove(all, [body], below)[0] ?? body) : body) as PathObject;
  return { sheet, inside: roots.map((o) => ({ ...o, parent: sheet.id }) as CanvasObject) };
}

const unitsForSheets = (doc: DocumentStore, editor: EditorState): CanvasObject[][] => selectedUnits(doc, editor).filter((u) => !u.some((o) => o.locked || isContainer(o)));
export const canSheetEach = (doc: DocumentStore, editor: EditorState): boolean => unitsForSheets(doc, editor).length >= 2;

/** Each selected thing on a sheet of its own, exactly its size: one undo step. A picture's sheet has no fill, so nothing of the sheet can show at its edge. */
export function sheetEach(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const made: Array<{ sheet: PathObject; inside: CanvasObject[] }> = [];
  for (const u of unitsForSheets(doc, editor)) {
    const m = sheetAround(doc, u, [...doc.ordered(), ...made.map((x) => x.sheet)], u.every((o) => o.kind === "image") ? null : "#ffffff");
    if (m) made.push(m);
  }
  if (!made.length) return;
  doc.commit(doc.transaction(`Put ${plural(made.length, "object")} on a sheet each`, made.flatMap((m) => [m.sheet, ...m.inside])));
  editor.select(made.map((m) => m.sheet.id));
  editor.changed();
}

// ---- Vector networks (ADR 0146) --------------------------------------------------------------------------------------------

const networkable = (doc: DocumentStore, editor: EditorState): PathObject[] => selected(doc, editor).filter((o): o is PathObject => o.kind === "path" && !o.container && !o.result && !o.locked);
export const canMakeNetwork = (doc: DocumentStore, editor: EditorState): boolean => networkable(doc, editor).some((o) => !o.net);
export const canReleaseNetwork = (doc: DocumentStore, editor: EditorState): boolean => networkable(doc, editor).some((o) => o.net);

/**
 * The picked paths become one vector network: their sub-paths are its edges, ends close together become one vertex, an end on another
 * edge splits it there, and the regions the edges enclose are filled. It has the look of the top path (and the first fill any has).
 */
export function makeNetwork(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const paths = networkable(doc, editor);
  if (!paths.length) return;
  const back = [...paths].sort((a, b) => a.z - b.z)[0]!;
  const regions = paths.map((o) => regionIn(o, back, doc.space));
  if (regions.some((r) => !r)) {
    editor.message = "Those paths cannot be placed together.";
    editor.changed();
    return;
  }
  const subs = regions.map((r) => r!.subs);
  const box = geometryBounds(subs.flat());
  const tol = Math.max(Math.hypot(box.maxX - box.minX, box.maxY - box.minY) * 0.003, 1e-9);
  const edges = buildNetwork(subs, tol);
  if (!edges.length) {
    editor.message = "There is nothing to make a network of.";
    editor.changed();
    return;
  }
  const top = [...paths].sort((a, b) => b.z - a.z)[0]!;
  const fill = [...paths].sort((a, b) => b.z - a.z).find((o) => o.fill !== null)?.fill ?? null;
  const made: PathObject = { ...pathLookOf(top), id: newObjectId(), kind: "path", anchor: back.anchor, unit: back.unit, ...(back.frame ? { frame: back.frame } : {}), z: top.z, sub: edges, net: true, fill, name: "Network" };
  doc.commit(doc.transaction(paths.length === 1 ? "Vector network" : `Vector network of ${paths.length} paths`, [homeObject(normalizeUnit(made), doc.space)], paths.map((o) => o.id)));
  editor.select([made.id]);
  editor.changed();
}

/** A network goes back to an ordinary path (its edges are its sub-paths): one undo step. */
export function releaseNetwork(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const nets = networkable(doc, editor).filter((o) => o.net);
  if (!nets.length) return;
  doc.commit(doc.transaction("Release the network", nets.map((o) => { const { net: _n, regions: _rg, ...rest } = o; return rest as PathObject; })));
  editor.changed();
}

// ---- Divide and the Shape builder (ADR 0145) -------------------------------------------------------------------------------

export const canDivide = (doc: DocumentStore, editor: EditorState): boolean => dividable(doc, editor).length >= 2;

/** Cut the picked shapes into the regions they overlap in: each region a shape of its own with the look of the one on top. One undo step. */
export function divide(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const shapes = dividable(doc, editor);
  const made = divideShapes(shapes, doc.space);
  if (typeof made === "string") {
    editor.message = made;
    editor.changed();
    return;
  }
  const top = [...shapes].sort((a, b) => b.z - a.z)[0]!;
  const placed = placeAbove(doc.ordered(), made.map((r) => homeObject(normalizeUnit(r.obj), doc.space)), top);
  doc.commit(doc.transaction(`Divide into ${made.length} regions`, placed, shapes.map((o) => o.id)));
  editor.select(placed.map((o) => o.id));
  editor.changed();
}

// ---- Auto layout (ADR 0186) ----------------------------------------------------------------------

/** The one picked sheet that has auto layout, with its layout (null: none, or several). */
export function autoLayoutOf(doc: DocumentStore, editor: EditorState): { sheet: LaidOutSheet; layout: SheetLayout } | null {
  const s = pickedSheet(doc, editor);
  return isLaidOut(s) ? { sheet: s, layout: s.container.layout } : null;
}

/** Whether the picked sheets have auto layout: every one (true), not every one (false), or no sheet is picked (null). */
export function autoLayoutState(doc: DocumentStore, editor: EditorState): boolean | null {
  const sheets = selected(doc, editor).filter((o) => isContainer(o) && !o.rot);
  return sheets.length ? sheets.every((s) => isLaidOut(s)) : null;
}

/**
 * Auto layout on or off for the picked sheets: one undo step. Turned on, the layout is read from where the things on the sheet are (a row, a
 * column, a grid or a wrap, with their gap and the room to the edge), so they stay about where they are; the sheet keeps its size.
 */
export function setAutoLayout(doc: DocumentStore, editor: EditorState, on: boolean): void {
  if (editor.blockEdit()) return;
  const sheets = selected(doc, editor).filter((o): o is PathObject & { container: { clip: boolean } } => isContainer(o) && !o.rot && !o.locked && isLaidOut(o) !== on);
  if (!sheets.length) return;
  const all = doc.ordered();
  const next = sheets.map((s): CanvasObject => {
    const { layout: _l, ...rest } = s.container;
    return { ...s, container: on ? { ...rest, layout: guessLayout(s, all, doc.space) } : rest };
  });
  doc.commit(doc.transaction(`Auto layout ${on ? "on" : "off"}${next.length > 1 ? ` (${next.length} sheets)` : ""}`, next));
  editor.changed();
}

/** Shift+A: auto layout on the picked sheets (off when every one has it); for other picked things, a new sheet round them that lays them out and hugs them. */
export function autoLayoutShortcut(doc: DocumentStore, editor: EditorState): void {
  const state = autoLayoutState(doc, editor);
  if (state !== null) return setAutoLayout(doc, editor, !state);
  if (editor.blockEdit()) return;
  laidOutAround(doc, editor, "Auto layout", (sheet, all) => guessLayout(sheet, all, doc.space, [true, true]));
}

/** A new sheet round the picked things (no fill: it is there to place them, as other tools make it), laid out by `layoutOf`, and picked: one undo step. False when nothing can go on one. */
function laidOutAround(doc: DocumentStore, editor: EditorState, label: string, layoutOf: (sheet: PathObject & { container: { clip: boolean } }, all: readonly CanvasObject[]) => SheetLayout, dates: ReadonlyMap<string, number> = new Map()): boolean {
  const roots = rootsOf(selected(doc, editor).filter((o) => !o.locked));
  const made = roots.length ? sheetAround(doc, roots, doc.ordered(), null) : null;
  if (!made) {
    editor.message = "Select objects to lay out, or a sheet.";
    editor.changed();
    return false;
  }
  const insideList = withDates(made.inside, dates);
  const inside = new Map(insideList.map((o) => [o.id, o] as const));
  const all = [...doc.ordered().map((o) => inside.get(o.id) ?? o), made.sheet];
  const sheet = { ...made.sheet, container: { ...made.sheet.container!, layout: layoutOf(made.sheet as PathObject & { container: { clip: boolean } }, all) } } as LaidOutSheet;
  doc.commit(doc.transaction(label, [sheet, ...insideList]));
  editor.select([sheet.id]);
  editor.changed();
  return true;
}

/** Pictures given when their files came into the library (`dates`, by file), where they do not know it yet: placed before they kept it. */
function withDates<T extends CanvasObject>(objs: readonly T[], dates: ReadonlyMap<string, number>): T[] {
  return objs.map((o) => (o.kind === "image" && o.added === undefined && dates.has(o.assetId) ? ({ ...o, added: dates.get(o.assetId)! } as T) : o));
}

/** The one sheet with auto layout that every picked thing is on (null when some are not, or on different ones): such things are placed by it, not by hand (ADR 0194). */
export function laidOutSheetOfSelection(doc: DocumentStore, editor: EditorState): LaidOutSheet | null {
  const picked = selected(doc, editor).filter((o) => ownerOf(o) === undefined);
  const parent = picked[0]?.parent;
  const sheet = parent === undefined ? undefined : doc.get(parent);
  return isLaidOut(sheet) && !sheet.locked && picked.every((o) => o.parent === parent) ? sheet : null;
}

/** An Arrange order on things a sheet lays out: the sheet's own Order rule (a lasting one), pictures given their dates for a date order. One undo step. */
export function orderLaidOutSheet(doc: DocumentStore, editor: EditorState, sheet: LaidOutSheet, key: SortKey, dates: ReadonlyMap<string, number> = new Map()): void {
  if (editor.blockEdit()) return;
  const { sort: _s, ...rest } = sheet.container.layout;
  const layout: SheetLayout = key === "stack" ? rest : { ...rest, sort: key };
  const items = doc.ordered().filter((o) => o.parent === sheet.id);
  const dated = key === "date" ? withDates(items, dates).filter((o, i) => o !== items[i]) : [];
  doc.commit(doc.transaction("Order of the layout", [{ ...sheet, container: { ...sheet.container, layout } } as CanvasObject, ...dated]));
  editor.message = key === "stack" ? "The sheet orders its objects by their stacking again." : "The sheet keeps this order as objects are added.";
  editor.changed();
}

/** Arrange in a grid and keep it tidy (ADR 0194): a new sheet round the picked things, laid out as the grid Arrange makes (its space, about as wide as tall), its order kept as a rule. */
export function arrangeAsLayout(doc: DocumentStore, editor: EditorState, key: SortKey, gap: GapKey, dates: ReadonlyMap<string, number> = new Map()): void {
  if (editor.blockEdit()) return;
  laidOutAround(doc, editor, "Arrange and keep tidy", (sheet, all) => {
    const base = { ...sheet, container: { ...sheet.container, layout: DEFAULT_LAYOUT } } as LaidOutSheet;
    // (the space Arrange would put; the columns by the items' shapes, as Arrange's grid has them, now kept as things are added: ADR 0195)
    const g = gridShape(layoutNow(base, all, doc.space).items, GAP_FRACTION[gap]);
    return { ...DEFAULT_LAYOUT, flow: "grid", columnsBy: "shape", gap: [g.gap, g.gap], hug: [true, true], ...(key === "stack" ? {} : { sort: key }) };
  }, dates);
}

/** Change the picked sheet's auto layout (its flow, gap, padding, alignment, hugging, columns): one undo step; not final, only shown. */
export function patchAutoLayout(doc: DocumentStore, editor: EditorState, patch: LayoutPatch, final = true, /** For a date order: when the pictures' files came into the library, for those placed before they kept it. */ dates: ReadonlyMap<string, number> = new Map()): void {
  const got = autoLayoutOf(doc, editor);
  if (!got || editor.blockEdit() || got.sheet.locked) return;
  const layoutMut: Record<string, unknown> = { ...got.layout, ...patch };
  for (const k of Object.keys(patch)) if (layoutMut[k] === undefined) delete layoutMut[k];
  let layout = layoutMut as unknown as SheetLayout;
  // (a wrap or justified rows need a width to fill: a sheet that hugged its width keeps the width it has)
  if ((patch.flow === "wrap" || patch.flow === "justified") && got.layout.flow !== patch.flow && layout.hug[0]) layout = { ...layout, hug: [false, layout.hug[1]] };
  // (justified rows aim at a height: the items' usual one now, kept, so laying out again does not change it)
  if (patch.flow === "justified" && layout.rowHeight === undefined) {
    const hs = layoutNow(got.sheet, doc.ordered(), doc.space).items.map((c) => c.h).filter((h) => h > 0).sort((a, b) => a - b);
    if (hs.length) layout = { ...layout, rowHeight: hs[Math.floor((hs.length - 1) / 2)]! };
  }
  // (a number of columns set: the tracks follow it, new ones hugging)
  if (patch.columns !== undefined && layout.cols) layout = { ...layout, cols: Array.from({ length: patch.columns }, (_, i) => layout.cols![i] ?? { size: "hug" as const }) };
  const sheet = { ...got.sheet, container: { ...got.sheet.container, layout } } as LaidOutSheet;
  if (!final) return showReplaced(editor, [sheet, ...layOutSheet(sheet, doc.ordered().map((o) => (o.id === sheet.id ? sheet : o)), doc.space)]);
  editor.preview = { kind: "none" };
  const items = dates.size ? doc.ordered().filter((o) => o.parent === sheet.id) : [];
  const dated = withDates(items, dates).filter((o, i) => o !== items[i]);
  doc.commit(doc.transaction("Change auto layout", [sheet, ...dated]));
  editor.changed();
}

/**
 * A saved layout style (ADR 0193) on the one picked sheet, with or without a layout before: its lengths, kept in px as seen when saved, given
 * in px as seen now (`ppu`: screen px per unit of the sheet). One undo step.
 */
export function applyLayoutStyle(doc: DocumentStore, editor: EditorState, layoutPx: SheetLayout, ppu: (id: string) => number, name: string): void {
  const s = pickedSheet(doc, editor);
  const k = s ? ppu(s.id) : 0;
  if (!s || s.locked || editor.blockEdit() || !(k > 0 && k < Infinity)) return;
  doc.commit(doc.transaction(`Layout style ${name}`, [{ ...s, container: { ...s.container!, layout: layoutTimes(layoutPx, 1 / k, 1 / k) } } as CanvasObject]));
  editor.changed();
}
/** Whether one sheet is picked that a layout style can go on. */
export const canTakeLayoutStyle = (doc: DocumentStore, editor: EditorState): boolean => { const s = pickedSheet(doc, editor); return !!s && !s.locked; };

/** The layout a sheet gets when turned on from the Layers panel (no selection needed): read from what is on it. */
export function setSheetLayout(doc: DocumentStore, editor: EditorState, id: string, on: boolean): void {
  const s = doc.get(id);
  if (editor.blockEdit() || !isContainer(s) || s.rot || s.locked || isLaidOut(s) === on) return;
  const { layout: _l, ...rest } = s.container;
  doc.commit(doc.transaction(`Auto layout ${on ? "on" : "off"}`, [{ ...s, container: on ? { ...rest, layout: guessLayout(s, doc.ordered(), doc.space) } : rest } as CanvasObject]));
  editor.changed();
}

/** How the first picked thing on a sheet with auto layout takes part in it (null: none is on one); `stretch`: whether it can fill (a pen stroke and a turned thing cannot). */
export function selectedInLayout(doc: DocumentStore, editor: EditorState): InLayoutState | null {
  const on = selected(doc, editor).find((o) => o.parent !== undefined && isLaidOut(doc.get(o.parent)) && ownerOf(o) === undefined);
  const flow = on ? (doc.get(on.parent!) as LaidOutSheet).container.layout.flow : null;
  return on ? { fill: on.inLayout?.fill ?? "none", free: on.inLayout?.free === true, stretch: on.kind !== "stroke" && !on.rot, keepShape: on.kind === "image", grid: flow === "grid", span: on.inLayout?.span ?? [1, 1], min: on.inLayout?.min ?? [0, 0], max: on.inLayout?.max ?? [0, 0] } : null;
}
/** How a thing takes part in its sheet's auto layout, as the bar shows it: `grid` when the sheet is a grid (it may span); limits as shares, 0 = none. */
export interface InLayoutState { fill: "none" | "x" | "y" | "both"; free: boolean; stretch: boolean; /** A picture: a fill keeps its shape. */ keepShape: boolean; grid: boolean; span: readonly [number, number]; min: readonly [number, number]; max: readonly [number, number] }
export type InLayoutPatch = { fill?: "none" | "x" | "y" | "both"; free?: boolean; span?: readonly [number, number]; min?: readonly [number, number]; max?: readonly [number, number] };

/** Change how the picked things on sheets with auto layout take part in it: fill the room along an axis, or stay out of the layout where they are. One undo step. */
export function setInLayout(doc: DocumentStore, editor: EditorState, patch: InLayoutPatch): void {
  const on = selected(doc, editor).filter((o) => o.parent !== undefined && isLaidOut(doc.get(o.parent)) && !o.locked && ownerOf(o) === undefined);
  if (!on.length || editor.blockEdit()) return;
  const next = on.map((o): CanvasObject => {
    const il = o.inLayout ?? {};
    const fill = patch.fill ?? il.fill ?? "none";
    const free = patch.free ?? il.free === true;
    const span = patch.span ?? il.span ?? [1, 1];
    const min = patch.min ?? il.min ?? [0, 0], max = patch.max ?? il.max ?? [0, 0];
    const { inLayout: _i, ...rest } = o;
    // (only what differs from the usual is kept)
    const v = { ...(fill !== "none" ? { fill } : {}), ...(free ? { free: true as const } : {}), ...(span[0] > 1 || span[1] > 1 ? { span } : {}), ...(min[0] || min[1] ? { min } : {}), ...(max[0] || max[1] ? { max } : {}) };
    return (Object.keys(v).length ? { ...rest, inLayout: v } : rest) as CanvasObject;
  });
  doc.commit(doc.transaction(patch.free !== undefined ? (patch.free ? "Keep out of the layout" : "Back into the layout") : patch.span ? "Span in the grid" : patch.min || patch.max ? "Limits in the layout" : "Fill in the layout", next));
  editor.changed();
}

export { DEFAULT_LAYOUT };

/** The sheets picked, but for those on another that is (a picked sheet is picked with all that is on it). */
const pickedSheets = (doc: DocumentStore, editor: EditorState) => rootsOf(selected(doc, editor)).filter(isContainer);
/** The one picked sheet (upright), when exactly one is picked. */
const pickedSheet = (doc: DocumentStore, editor: EditorState) => {
  const sheets = pickedSheets(doc, editor);
  return sheets.length === 1 && !sheets[0]!.rot ? sheets[0]! : null;
};

/** Whether the picked sheets scale what is on them when they are resized (ADR 0133). */
export const sheetScalesContents = (doc: DocumentStore, editor: EditorState): boolean => { const all = pickedSheets(doc, editor); return all.length > 0 && all.every((s) => s.container.scale === true); };

/** Turn Scale contents on or off for the picked sheets (a property of the sheet, so it is kept, copied and undone with it). */
export function setSheetScale(doc: DocumentStore, editor: EditorState, on: boolean): void {
  const change = pickedSheets(doc, editor).filter((s) => (s.container.scale === true) !== on);
  if (editor.blockEdit() || !change.length) return;
  doc.commit(doc.transaction(on ? "Scale contents with the sheet" : "Keep what is on the sheet as it is", change.map((s) => {
    const { scale: _old, ...rest } = s.container;
    return { ...s, container: on ? { ...rest, scale: true as const } : rest };
  })));
  editor.changed();
}

/** The one picked upright sheet or shape that has a width and a height (a line has none): what the Ratio field changes. */
const pickedBox = (doc: DocumentStore, editor: EditorState): CanvasObject | null => {
  const sel = selected(doc, editor);
  const o = sel.length === 1 ? sel[0]! : (pickedSheet(doc, editor) ?? null);
  return o && !o.rot && !o.locked && (isContainer(o) || (o.kind === "path" && o.shape !== undefined && o.shape !== "line")) ? o : null;
};

/** Whether the Ratio field's one is a sheet. */
export const ratioOfSheet = (doc: DocumentStore, editor: EditorState): boolean => isContainer(pickedBox(doc, editor));

/** The shape of the one picked sheet or shape: its width ÷ height (ADR 0147: a sheet has a shape, and gets a size only when it is exported), or null. */
export function sheetRatio(doc: DocumentStore, editor: EditorState): number | null {
  const s = pickedBox(doc, editor);
  const sz = s && sheetLocalSize(s);
  return sz ? sz.w / sz.h : null;
}

/** Scale the picked sheet by (kx, ky) about its top-left corner: what is on it follows its pin, or all of it scales (`container.scale`). One undo step. */
function scaleSheet(doc: DocumentStore, editor: EditorState, s: CanvasObject, kx: number, ky: number, final: boolean, label: string): void {
  if (Math.abs(kx - 1) < 1e-9 && Math.abs(ky - 1) < 1e-9) {
    if (final && editor.preview.kind !== "none") {
      editor.preview = { kind: "none" };
      editor.changed();
    }
    return;
  }
  const group = [s, ...descendantsOf(doc.all(), new Set([s.id])).map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o)];
  const plan = planSheetScale(group, worldBounds(s).min, kx, ky, false, false);
  if (!final) return showReplaced(editor, [...plan.values()]);
  editor.preview = { kind: "none" };
  const made = remadePatterns(doc, [...plan.values()]);
  doc.commit(doc.transaction(label, made.next, made.removed));
  editor.changed();
}

/**
 * Give the picked sheet another shape (width ÷ height), keeping its area and its top-left corner: dragging a ratio, picking a preset or
 * turning it on its side. Only the sheet changes: what is on it follows its own pin (left/top by default, so it stays as it is; "Scale"
 * makes it grow with the sheet), unless the sheet has Scale contents. One undo step (shown only while `final` is false).
 */
export function setSheetRatio(doc: DocumentStore, editor: EditorState, ratio: number, final = true): void {
  const s = pickedBox(doc, editor);
  const sz = s && sheetLocalSize(s);
  if (editor.blockEdit() || !s || !sz || !(ratio > 0.01 && ratio < 100) || !Number.isFinite(ratio)) return;
  const area = sz.w * sz.h;
  scaleSheet(doc, editor, s, Math.sqrt(area * ratio) / sz.w, Math.sqrt(area / ratio) / sz.h, final, isContainer(s) ? "Sheet shape" : "Shape ratio");
}

/** Make each picked sheet exactly as large as what is directly on it (ADR 0108): one undo step. */
export function fitSheet(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const next: CanvasObject[] = [];
  for (const s of selected(doc, editor).filter(isContainer)) {
    if (s.rot || s.radius !== undefined) continue;
    const kids = [...doc.all()].filter((k) => k.parent === s.id && !k.hidden).map((k) => expressObjectIn(k, s.frame ?? doc.space.world));
    const b = kids.length ? unionBounds(kids) : null;
    if (!b) continue;
    const w = D.toNumber(D.shift(D.sub(b.max.x, b.min.x), -s.unit));
    const h = D.toNumber(D.shift(D.sub(b.max.y, b.min.y), -s.unit));
    if (!(w > 0 && h > 0 && Number.isFinite(w + h))) continue;
    const params = drawnParams("rect", 0, 0, w, h, 6, 5);
    next.push(homeObject(normalizeUnit({ ...s, anchor: b.min, sub: drawnSubs("rect", 0, 0, w, h, 6, 5), ...(params ? { params } : {}) }), doc.space));
  }
  if (!next.length) return;
  doc.commit(doc.transaction(next.length === 1 ? "Fit sheet to its contents" : `Fit ${next.length} sheets to their contents`, next));
  editor.changed();
}

/**
 * Attach the picked objects to `targetId` (ADR 0109): they follow it from now on when it moves (a move, turn or stretch of the target
 * takes them along, as one picks them with it). The target itself and anything it already follows (which would make a loop) are left out.
 */
export function attachSelection(doc: DocumentStore, editor: EditorState, targetId: string): boolean {
  const target = doc.get(targetId);
  if (editor.blockEdit() || !target) return false;
  // everything that follows the target, directly or not, would make a loop
  const following = new Set(descendantsOf(doc.all(), new Set([targetId])));
  const next = selected(doc, editor)
    .filter((o) => o.id !== targetId && !following.has(o.id) && !o.locked && o.attachmentTargetId !== targetId)
    .map((o) => ({ ...o, attachmentTargetId: targetId }) as CanvasObject);
  if (!next.length) {
    editor.message = "Nothing to attach: the selected objects already follow it, or it follows them.";
    editor.changed();
    return false;
  }
  doc.commit(doc.transaction(next.length === 1 ? "Attach" : `Attach ${next.length} objects`, next));
  editor.select([targetId, ...next.map((o) => o.id)]);
  editor.changed();
  return true;
}

/** Whether a picked object is attached to another. */
export const canDetach = (doc: DocumentStore, editor: EditorState): boolean => selected(doc, editor).some((o) => o.attachmentTargetId !== null);

/** Let the picked objects go: they stay where they are and no longer follow anything. */
export function detachSelection(doc: DocumentStore, editor: EditorState): void {
  if (editor.blockEdit()) return;
  const next = selected(doc, editor).filter((o) => o.attachmentTargetId !== null).map((o) => ({ ...o, attachmentTargetId: null }) as CanvasObject);
  if (!next.length) return;
  doc.commit(doc.transaction(next.length === 1 ? "Detach" : `Detach ${next.length} objects`, next));
  editor.changed();
}

/** The look (text/text-style.ts) of the first picked text, at the zoom `ppuOf` says (null: no text is picked). */
export function selectedTextStyle(doc: DocumentStore, editor: EditorState, ppuOf: (id: string) => number): ReturnType<typeof lookOf> | null {
  const t = selected(doc, editor).find((o): o is TextObject => o.kind === "text");
  return t ? lookOf(t, ppuOf(t.id)) : null;
}

/** Change the look of the picked texts (ADR 0126: size, line height, letter spacing, alignment, width mode, colour): one undo step; `final` false only shows it. */
export function setTextStyle(doc: DocumentStore, editor: EditorState, look: TextLook, ppuOf: (id: string) => number, final = true): void {
  const texts = selected(doc, editor).filter((o): o is TextObject => o.kind === "text" && !o.locked);
  if (!texts.length || editor.blockEdit()) return;
  // (Ctrl+B and the like on several texts: all of them on, or all off when every one has it)
  if (look.emphasis && look.emphasis.on === undefined) look = { ...look, emphasis: { k: look.emphasis.k, on: !texts.every((t) => allEmphasised(t.md, look.emphasis!.k)) } };
  const next = texts.map((t) => withLook(t, look, ppuOf(t.id)));
  const changed = next.filter((n, i) => !sameLook(n, texts[i]!));
  if (!final) return showReplaced(editor, changed);
  editor.preview = { kind: "none" };
  if (changed.length) doc.commit(doc.transaction(changed.length === 1 ? "Change text" : `Change ${changed.length} texts`, changed));
  editor.changed();
}

// ---- pictures: crop and adjustments (ADR 0118) ----------------------------------------------------------------------------------------

/** The picked pictures (stills, video and GIF; audio has no picture). */
const pictures = (doc: DocumentStore, editor: EditorState): ImageObject[] => selected(doc, editor).filter((o): o is ImageObject => o.kind === "image" && o.media?.kind !== "audio" && !o.locked);

/** The one picked picture that can be cropped: a still, upright (null otherwise). */
export function croppablePicture(doc: DocumentStore, editor: EditorState): ImageObject | null {
  const sel = selected(doc, editor);
  const o = sel.length === 1 ? sel[0]! : null;
  return o && o.kind === "image" && o.media?.kind !== "audio" && !o.rot && !o.locked ? o : null; // (a video and a GIF too: the window of each frame)
}

/** Whether the picked picture is cropped (so it can be shown whole again). */
export const isCropped = (doc: DocumentStore, editor: EditorState): boolean => !!croppablePicture(doc, editor)?.crop;

/** Show the whole source of the picked picture again, at the same scale and place: one undo step. */
export function uncropPicture(doc: DocumentStore, editor: EditorState): void {
  const o = croppablePicture(doc, editor);
  if (!o?.crop || editor.blockEdit()) return;
  doc.commit(doc.transaction("Show the whole picture", [uncrop(o)]));
  editor.changed();
}

/** What Flip mirrors: the selected pictures (not sound), shapes and paths, unlocked; a boolean group's result through its members; not a sheet. */
function flippables(doc: DocumentStore, editor: EditorState): (ImageObject | PathObject)[] {
  const sel = selected(doc, editor).filter((o): o is ImageObject | PathObject => !o.locked && ((o.kind === "image" && o.media?.kind !== "audio") || (o.kind === "path" && !isContainer(o))));
  const ids = new Set(sel.map((o) => o.id));
  const out: (ImageObject | PathObject)[] = sel.filter((o) => !isResult(o));
  for (const r of sel) if (isResult(r)) for (const m of doc.all()) if (m.kind === "path" && m.result === undefined && m.groups?.includes((r as PathObject).result!) && !m.locked && !ids.has(m.id)) { ids.add(m.id); out.push(m); }
  return out;
}

/** Which way the selected pictures are flipped: `x` / `y` when the selection is pictures that all are (null: nothing to flip). */
export function selectedFlip(doc: DocumentStore, editor: EditorState): { x: boolean; y: boolean } | null {
  const fs = flippables(doc, editor);
  if (!fs.length) return null;
  const ps = fs.every((o) => o.kind === "image") ? (fs as ImageObject[]) : [];
  return { x: ps.length > 0 && ps.every((o) => o.flipX), y: ps.length > 0 && ps.every((o) => o.flipY) };
}

/**
 * Mirror the selection left to right (`x`) or top to bottom, as one (ADR 0203): each object is mirrored across its own middle and moved
 * to the mirrored place across the middle of the whole selection; one undo step.
 */
export function flipSelection(doc: DocumentStore, editor: EditorState, axis: "x" | "y"): void {
  const fs = flippables(doc, editor);
  if (!fs.length || editor.blockEdit()) return;
  const f0 = fs[0]!.frame ?? doc.space.world;
  const b = unionBounds(fs.map((o) => expressObjectIn(o, f0)))!;
  const mid = axis === "x" ? D.shift(D.add(b.min.x, b.max.x), -1) : D.shift(D.add(b.min.y, b.max.y), -1);
  const out = fs.map((o) => {
    const m = mirrored(o, axis);
    if (fs.length === 1) return m;
    // (its middle, in the first one's frame, goes to the other side of the selection's middle)
    const e = expressObjectIn(o, f0), pv = pivotOf(e), at = localToWorld(e, pv.x, pv.y);
    const d = D.shift(D.sub(mid, axis === "x" ? at.x : at.y), 1);
    const L = levelsBetween(o.frame ?? doc.space.world, f0);
    return axis === "x" ? translate(m, D.shift(d, -L), D.ZERO) : translate(m, D.ZERO, D.shift(d, -L));
  });
  doc.commit(doc.transaction(axis === "x" ? "Flip horizontally" : "Flip vertically", out));
  editor.changed();
}

/** Show the picked pictures the right way round again: one undo step. */
export function unflipPictures(doc: DocumentStore, editor: EditorState): void {
  const ps = pictures(doc, editor).filter((o) => o.flipX || o.flipY);
  if (!ps.length || editor.blockEdit()) return;
  doc.commit(doc.transaction("Reset flip", ps.map((o) => { const { flipX: _x, flipY: _y, ...rest } = o; return rest; })));
  editor.changed();
}

/** What can be adjusted: pictures (stills, video, GIF), and shapes, pen strokes and texts (adjusted as they look once drawn). */
const adjustables = (doc: DocumentStore, editor: EditorState): CanvasObject[] =>
  selected(doc, editor).filter((o) => !o.locked && (o.kind === "path" || o.kind === "stroke" || o.kind === "text" || (o.kind === "image" && o.media?.kind !== "audio")));

/** The adjustments of the first picked object, and whether every picked picture is a still (video and GIF show only some of them). */
export function selectedAdjust(doc: DocumentStore, editor: EditorState): { adjust: Adjust; stills: boolean; count: number } | null {
  const ps = adjustables(doc, editor);
  return ps.length ? { adjust: ps[0]!.adjust ?? {}, stills: ps.every((p) => p.kind !== "image" || !p.media), count: ps.length } : null;
}

/** Show the adjustments on the picked pictures without storing them (a slider being dragged). */
export function previewAdjust(doc: DocumentStore, editor: EditorState, adjust: Adjust): void {
  const ps = adjustables(doc, editor);
  if (!ps.length || editor.blockEdit()) return;
  const clean = cleanAdjust(adjust);
  setAdjustPreviewing(true);
  const next = new Map(ps.map((p): [string, CanvasObject] => {
    const { adjust: _a, ...rest } = p;
    return [p.id, clean ? { ...rest, adjust: clean } : rest];
  }));
  editor.preview = { kind: "replace", ids: [...next.keys()], objs: next };
  editor.changed();
}

/** Store the adjustments on the picked pictures: one undo step. */
export function commitAdjust(doc: DocumentStore, editor: EditorState, adjust: Adjust | undefined | ((was: Adjust) => Adjust), label = "Adjust picture", styleId?: string): void {
  const ps = adjustables(doc, editor);
  editor.preview = { kind: "none" };
  setAdjustPreviewing(false);
  if (!ps.length || editor.blockEdit()) return editor.changed();
  const cleanFor = (p: CanvasObject): Adjust | undefined => { const a = typeof adjust === "function" ? adjust(p.adjust ?? {}) : adjust; return a ? cleanAdjust(a) : undefined; };
  // The pictures follow the saved adjustment it came from (`styleId`); any other way of changing them unlinks them (ADR 0157).
  const next = ps
    .map((p): CanvasObject => {
      const { adjust: _a, ...rest } = p, clean = cleanFor(p);
      return withStyleLinks(clean ? { ...rest, adjust: clean } : rest, { adjust: styleId ?? null });
    })
    .filter((n, i) => JSON.stringify(ps[i]!.adjust ?? null) !== JSON.stringify(n.adjust ?? null) || JSON.stringify(ps[i]!.styles) !== JSON.stringify(n.styles));
  if (next.length) doc.commit(doc.transaction(next.length === 1 ? label : `${label} (${next.length} pictures)`, next));
  editor.changed();
}

/** The selected shapes and closed paths that can be adjustment shapes (ADR 0188), when every selected object is one; null otherwise. */
function backdropTargets(doc: DocumentStore, editor: EditorState): PathObject[] | null {
  const sel = [...editor.selection].map((id) => doc.get(id));
  if (!sel.length || !sel.every((o) => o?.kind === "path" && backdropOffered(o))) return null;
  return sel as PathObject[];
}

/** Whether the selected shapes adjust what is under them: on for all, on for some (mixed), or null when the selection is not only such shapes. */
export function backdropState(doc: DocumentStore, editor: EditorState): { on: boolean; mixed: boolean } | null {
  const t = backdropTargets(doc, editor);
  if (!t) return null;
  const on = t.filter((o) => o.backdrop === true).length;
  return { on: on === t.length, mixed: on > 0 && on < t.length };
}

/** The selected shapes adjust what is under them (or stop): one undo step (ADR 0188). */
export function setBackdrop(doc: DocumentStore, editor: EditorState, on: boolean): void {
  const t = backdropTargets(doc, editor);
  if (!t || editor.blockEdit()) return;
  const next = t.filter((o) => (o.backdrop === true) !== on).map((o): PathObject => {
    const { backdrop: _b, ...rest } = o;
    return on ? { ...rest, backdrop: true } : rest;
  });
  if (next.length) doc.commit(doc.transaction(on ? (next.length === 1 ? "Adjust what is under the shape" : `Adjust what is under ${next.length} shapes`) : next.length === 1 ? "Adjust the shape itself" : `Adjust ${next.length} shapes themselves`, next));
  editor.changed();
}

/** How many pictures (still, video, GIF) are picked: a gradient from the Styles goes on them as a gradient map (ADR 0122). */
export const pictureCount = (doc: DocumentStore, editor: EditorState): number => adjustables(doc, editor).length;

/** Put a gradient map made of `stops` on the picked pictures, keeping their other adjustments (and the amount, when they had a map): one undo step. */
export function applyGradientMap(doc: DocumentStore, editor: EditorState, stops: readonly GradientStop[], label: string): void {
  const ps = adjustables(doc, editor);
  if (!ps.length || editor.blockEdit()) return;
  const next = ps.map((p): CanvasObject => {
    const { adjust: _a, ...rest } = p;
    const clean = cleanAdjust({ ...p.adjust, map: { stops, amount: p.adjust?.map?.amount ?? 100 } });
    return withStyleLinks(clean ? { ...rest, adjust: clean } : rest, { adjust: null }); // (changed by hand: no longer follows a saved adjustment)
  });
  doc.commit(doc.transaction(next.length === 1 ? label : `${label} (${next.length} pictures)`, next));
  editor.changed();
}

let copiedAdjust: Adjust | null = null;
/** Remember the adjustments of the first picked picture, to paste on others. */
export function copyAdjustments(doc: DocumentStore, editor: EditorState): boolean {
  const ps = adjustables(doc, editor);
  if (!ps.length) return false;
  copiedAdjust = ps[0]!.adjust ?? {};
  editor.message = isNeutral(ps[0]!.adjust) ? "That picture has no adjustments to copy." : "Adjustments copied: paste them on other pictures, video or GIFs.";
  editor.changed();
  return true;
}
export const canPasteAdjustments = (): boolean => copiedAdjust !== null;
export function pasteAdjustments(doc: DocumentStore, editor: EditorState): void {
  if (copiedAdjust) commitAdjust(doc, editor, copiedAdjust, "Paste adjustments");
}

/** The picked still as a PNG with its crop and adjustments baked in (null for a GIF or video, or when no still is picked). */
export async function renderedStill(doc: DocumentStore, editor: EditorState, assets: AssetLibrary): Promise<Blob | null> {
  const o = croppablePicture(doc, editor) ?? pictures(doc, editor).find((p) => !p.media);
  const rec = o && (await assets.record(o.assetId).catch(() => undefined));
  return o && rec ? await renderedPicture(rec.blob, o) : null;
}

/** The picked still as a PNG with its crop and adjustments baked in, on the system clipboard. */
export async function copyRenderedPicture(doc: DocumentStore, editor: EditorState, assets: AssetLibrary, hidden = false): Promise<void> {
  const png = await renderedStill(doc, editor, assets);
  if (png && (await writeSystemClipboard({ image: png, hidden })) === "image") {
    forgetCopiedPicture();
    editor.message = "Copied the picture as it looks now (crop and adjustments baked in).";
  } else editor.message = "Could not copy the picture to the clipboard.";
  editor.changed();
}

/** The "N objects" line copySelection writes when there is nothing better to say as text (a picture then goes alone, so an app that prefers text still gets the picture). */
export const isPlaceholderText = (s: string): boolean => /^canvast: \d+ objects?$/.test(s);

/**
 * Whether the picture on the system clipboard is still the one copySelection put there. A browser may re-encode a copied picture, so it cannot be
 * recognised by its bytes: it counts while nothing else could have been copied (this window kept the focus and the app copied nothing else).
 */
let pictureIsOurs = false;
export const markCopiedPicture = (): void => { pictureIsOurs = true; };
export const forgetCopiedPicture = (): void => { pictureIsOurs = false; };
/** What a paste here would find (for the debug hook): whether objects were copied in this tab, and whether the system clipboard still counts as this copy. */
export const clipboardState = (): { copied: boolean; ours: boolean; picture: boolean } => ({ copied: inMemory !== null, ours: ownClipboard, picture: pictureIsOurs });
/** The system clipboard is what this window copied last (its objects, or their picture): see `ownClipboard`. */
export const isCopiedPicture = (): boolean => pictureIsOurs || ownClipboard;
/**
 * The objects copied here are still what the clipboard holds: set by a copy of objects, gone when the window loses the focus (another program
 * may copy) and at any other copy or cut (a field's words). A browser may write the clipboard its own way (Firefox), so the text it then
 * holds cannot tell it; this can. One rule with the picture above.
 */
let ownClipboard = false;
if (typeof window !== "undefined") {
  window.addEventListener("blur", () => { forgetCopiedPicture(); ownClipboard = false; });
  // (before the copy of objects marks it again; not for the field the system clipboard's older way writes through: that is this copy still)
  for (const kind of ["copy", "cut"]) window.addEventListener(kind, (e) => { if (!isOwnWriting(e)) ownClipboard = false; }, true);
}

/** Make a new picture of the picked still as it looks now (crop and adjustments baked in), beside it, in the library too. */
export async function bakePicture(
  doc: DocumentStore,
  editor: EditorState,
  assets: AssetLibrary,
  store: (shot: { png: Blob; label: string; sourceName: string; sourceHash: string; kind?: "edit" }) => Promise<AssetRecord>,
): Promise<void> {
  const o = pictures(doc, editor).find((p) => !p.media);
  if (!o || editor.blockEdit()) return;
  const rec = await assets.record(o.assetId).catch(() => undefined);
  const png = rec ? await renderedPicture(rec.blob, o) : null;
  if (!rec || !png) {
    editor.message = "Could not make the picture.";
    return editor.changed();
  }
  const record = await store({ png, label: "Edited", sourceName: rec.name, sourceHash: o.assetId, kind: "edit" });
  const { crop: _c, flipX: _fx, flipY: _fy, adjust: _a, groups: _g, hidden: _h, locked: _l, parent: _p, ...rest } = o;
  const copy: ImageObject = { ...rest, id: newObjectId(), assetId: record.hash, pixelW: record.pixelW, pixelH: record.pixelH, z: doc.topZ() + 1 };
  const placed = translate(copy, D.shift(D.fromNumber(o.w * 1.05), o.unit), D.ZERO) as ImageObject;
  doc.commit(doc.transaction("Make a new picture of it as it looks", [placed]));
  editor.select([placed.id]);
  editor.changed();
}

// ---- Text on a path (ADR 0131) ----------------------------------------------------------------------------------------------------


/** The one picked text and the one picked path a text can be put on, when exactly those two are picked (and neither is turned or in another frame). */
function textAndPath(doc: DocumentStore, editor: EditorState): { text: TextObject; path: PathObject } | null {
  const sel = selected(doc, editor);
  const texts = sel.filter((o): o is TextObject => o.kind === "text" && !o.locked);
  if (texts.length !== 1 || sel.some((o) => o.kind !== "text" && o.kind !== "path")) return null;
  const text = texts[0]!;
  // What is drawn: a boolean group's result, not its hidden members; of one group of shapes, its biggest (on a tie the one on top).
  const shapes = sel.filter((o): o is PathObject => o.kind === "path" && !isBoolMember(o) && o.sub.some((s) => s.n.length >= 12));
  if (!shapes.length || (shapes.length > 1 && !shapes.every((o) => o.groups?.[0] !== undefined && o.groups[0] === shapes[0]!.groups![0]))) return null;
  const areaOf = (o: PathObject): number => Math.max(...pathSubs(o).map((s) => subArea(s.n)));
  const path = shapes.reduce((best, o) => (areaOf(o) >= areaOf(best) ? o : best));
  return text && path && text.frame === path.frame && !text.rot ? { text, path } : null;
}

/** Whether a text and a path are picked: the text can be set along the path. */
export const canSetOnPath = (doc: DocumentStore, editor: EditorState): boolean => textAndPath(doc, editor) !== null;

/** Whether a picked text runs along a curve: it can be taken off. */
export const canTakeOffPath = (doc: DocumentStore, editor: EditorState): boolean => selected(doc, editor).some((o) => o.kind === "text" && (o.onPath !== undefined || o.inShape !== undefined) && !o.locked);

/** Whether a text and a closed shape are picked: the words can flow inside it. */
export const canSetInShape = (doc: DocumentStore, editor: EditorState): boolean => {
  const tp = textAndPath(doc, editor);
  return !!tp && biggestClosed(tp.path) !== null;
};

/** Flow the picked text inside the picked closed shape: it keeps a copy of the outline, moves to the shape's box and is centred, one undo step. The shape stays where it is. */
export function setTextInShape(doc: DocumentStore, editor: EditorState): void {
  const tp = textAndPath(doc, editor);
  if (!tp || editor.blockEdit()) return;
  const { text, path } = tp;
  const next = fittedInShape(text, path);
  if (!next) {
    editor.message = "That shape is too far from the text's scale to put it inside.";
    editor.changed();
    return;
  }
  doc.commit(doc.transaction("Put text in shape", [next]));
  editor.changed();
}

/** Set the picked text along the picked path: the text keeps a copy of the path's first sub-path (in its own units), one undo step. The path stays where it is. */
export function setTextOnPath(doc: DocumentStore, editor: EditorState): void {
  const tp = textAndPath(doc, editor);
  if (!tp || editor.blockEdit()) return;
  const { text, path } = tp;
  const next = fittedOnPath(text, path);
  if (!next) {
    editor.message = "The path is too far from the text to set it along.";
    editor.changed();
    return;
  }
  doc.commit(doc.transaction("Set text on path", [next]));
  editor.changed();
}

/** Take the picked texts off their curves: they are set straight again, as wide as they were. */
export function takeTextOffPath(doc: DocumentStore, editor: EditorState): void {
  const next = selected(doc, editor).filter((o): o is TextObject => o.kind === "text" && (o.onPath !== undefined || o.inShape !== undefined) && !o.locked).map((o) => {
    const { onPath: _p, inShape: _s, ...rest } = o;
    return fitWidth(rest);
  });
  if (!next.length || editor.blockEdit()) return;
  doc.commit(doc.transaction(next.length === 1 ? "Take text off path" : `Take ${next.length} texts off paths`, next));
  editor.changed();
}

// ---- Position and size on a sheet (ADR 0133) ------------------------------------------------------------------------------------

/** The one picked object that sits on a sheet, with its sheet (null when none or several are picked). */
function pickedOnSheet(doc: DocumentStore, editor: EditorState): { o: CanvasObject; sheet: CanvasObject } | null {
  const sel = selected(doc, editor);
  if (sel.length !== 1) return null;
  const o = sel[0]!;
  const sheet = o.parent !== undefined ? doc.get(o.parent) : undefined;
  return sheet && isContainer(sheet) && !o.locked ? { o, sheet } : null;
}

/** The size of a sheet in its own units (so it is a plain number at any depth), or null. */
function sheetLocalSize(sheet: CanvasObject): { w: number; h: number } | null {
  const b = worldBounds(sheet);
  const w = D.toNumber(D.shift(D.sub(b.max.x, b.min.x), -sheet.unit)), h = D.toNumber(D.shift(D.sub(b.max.y, b.min.y), -sheet.unit));
  return Number.isFinite(w + h) && w > 0 && h > 0 ? { w, h } : null;
}

export type SheetFit = "fill" | "fit" | "stretch";

/** Whether the one picked object on a sheet can be fitted to it (`stretch`: given the sheet's own width and height, which a stroke or text cannot). */
export function canFitOnSheet(doc: DocumentStore, editor: EditorState, mode: SheetFit): boolean {
  const b = boxOnSheet(doc, editor);
  const t = pickedOnSheet(doc, editor);
  return !!b && !!t && !t.o.rot && b.w > 0 && b.h > 0 && (mode !== "stretch" || b.resizable);
}

/**
 * The one picked object on a sheet fitted to it, centred, as a picture fill's modes in design tools: `fill` covers the sheet keeping its shape
 * (what passes the edge is cut by a sheet that clips), `fit` shows all of it inside, `stretch` takes the sheet's width and height. One undo step.
 */
export function fitOnSheet(doc: DocumentStore, editor: EditorState, mode: SheetFit): void {
  const now = boxOnSheet(doc, editor);
  const t = pickedOnSheet(doc, editor);
  const sz = t && sheetLocalSize(t.sheet);
  if (!now || !t || !sz || editor.blockEdit() || !canFitOnSheet(doc, editor, mode)) return;
  const u = mode === "fill" ? Math.max(100 / now.w, 100 / now.h) : Math.min(100 / now.w, 100 / now.h);
  const kx = mode === "stretch" ? 100 / now.w : u, ky = mode === "stretch" ? 100 / now.h : u;
  const group = [t.o, ...descendantsOf(doc.all(), new Set([t.o.id])).map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o)];
  const plan = Math.abs(kx - 1) < 1e-9 && Math.abs(ky - 1) < 1e-9 ? new Map(group.map((o) => [o.id, o])) : planSheetScale(group, worldBounds(t.o).min, kx, ky, false, false);
  // (scaled from its top-left corner, then moved to the middle of the sheet)
  const x = (100 - now.w * kx) / 2, y = (100 - now.h * ky) / 2;
  const dx = D.shift(D.fromNumber(((x - now.x) / 100) * sz.w), t.sheet.unit), dy = D.shift(D.fromNumber(((y - now.y) / 100) * sz.h), t.sheet.unit);
  const made = remadePatterns(doc, [...plan.values()].map((o) => homeObject(translate(o, dx, dy), doc.space)));
  editor.preview = { kind: "none" };
  doc.commit(doc.transaction(mode === "fill" ? "Fill the sheet" : mode === "fit" ? "Fit in sheet" : "Stretch to sheet", made.next, made.removed));
  editor.changed();
}

/**
 * Where the one picked object on a sheet is and how big it is, as percentages of the sheet (X and Y from its top-left corner, W and H of
 * its width and height; ADR 0147: a sheet has a shape, not a size); `resizable`: it may be given another width and height of its own
 * (strokes and text only scale as a whole).
 */
export function boxOnSheet(doc: DocumentStore, editor: EditorState): { x: number; y: number; w: number; h: number; resizable: boolean; /** The sheet, in px at 100%. */ sheet: { w: number; h: number } } | null {
  const t = pickedOnSheet(doc, editor);
  const sz = t && sheetLocalSize(t.sheet);
  if (!t || !sz) return null;
  const b = worldBounds(expressObjectIn(t.o, t.sheet.frame ?? doc.space.world)), sb = worldBounds(t.sheet); // (the object may be filed in another frame than its sheet)
  const loc = (d: D.Dyadic): number => D.toNumber(D.shift(d, -t.sheet.unit));
  const x = (loc(D.sub(b.min.x, sb.min.x)) / sz.w) * 100, y = (loc(D.sub(b.min.y, sb.min.y)) / sz.h) * 100;
  const w = (loc(D.sub(b.max.x, b.min.x)) / sz.w) * 100, h = (loc(D.sub(b.max.y, b.min.y)) / sz.h) * 100;
  return Number.isFinite(x + y + w + h) ? { x, y, w, h, resizable: !t.o.rot && (t.o.kind === "path" || t.o.kind === "image"), sheet: { w: sz.w * 2 ** t.sheet.unit, h: sz.h * 2 ** t.sheet.unit } } : null;
}

/** Put the picked object on a sheet at (x, y) per cent of the sheet from its corner: one undo step (shown only while `final` is false). */
export function moveOnSheet(doc: DocumentStore, editor: EditorState, x: number, y: number, final = true): void {
  const now = boxOnSheet(doc, editor);
  const t = pickedOnSheet(doc, editor);
  const sz = t && sheetLocalSize(t.sheet);
  if (!now || !t || !sz || editor.blockEdit() || !Number.isFinite(x + y)) return;
  const dx = D.shift(D.fromNumber(((x - now.x) / 100) * sz.w), t.sheet.unit), dy = D.shift(D.fromNumber(((y - now.y) / 100) * sz.h), t.sheet.unit);
  if (dx.m === 0n && dy.m === 0n) {
    if (final) {
      editor.preview = { kind: "none" };
      editor.changed();
    }
    return;
  }
  editor.preview = { kind: "move", ids: [t.o.id], frame: doc.space.world, dx, dy };
  if (!final) return editor.changed();
  const n = editor.previewed(t.o);
  editor.preview = { kind: "none" };
  if (n) doc.commit(doc.transaction("Move", [homeObject(n, doc.space)]));
  editor.changed();
}

/** Give the picked object on a sheet this width and height in per cent of the sheet (its top-left corner stays): one undo step (shown only while `final` is false). */
export function resizeOnSheet(doc: DocumentStore, editor: EditorState, w: number, h: number, final = true): void {
  const now = boxOnSheet(doc, editor);
  const t = pickedOnSheet(doc, editor);
  if (!now || !t || !now.resizable || editor.blockEdit() || !(w > 0 && h > 0 && Number.isFinite(w + h))) return;
  const kx = w / now.w, ky = h / now.h;
  if (Math.abs(kx - 1) < 1e-9 && Math.abs(ky - 1) < 1e-9) return;
  const group = [t.o, ...descendantsOf(doc.all(), new Set([t.o.id])).map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o)];
  const plan = planSheetScale(group, worldBounds(t.o).min, kx, ky, false, false);
  if (!final) return showReplaced(editor, [...plan.values()]);
  editor.preview = { kind: "none" };
  const made = remadePatterns(doc, [...plan.values()]);
  doc.commit(doc.transaction("Resize", made.next, made.removed));
  editor.changed();
}

/**
 * Drawings made before v0.25.3 keep the default near-black ink, which a dark canvas used to draw light; it is drawn as stored now. Give every
 * such colour (outline, fill, a pen stroke's, a text's and its outline's) the canvas's readable ink: one undo step. Locked objects are left.
 * Returns how many objects changed.
 */
export function recolourOldInk(doc: DocumentStore, editor: EditorState): number {
  if (editor.blockEdit()) return 0;
  const to = newInk(DEFAULT_INK);
  if (to === DEFAULT_INK) {
    editor.message = "This canvas is light: the near-black ink can be read as it is.";
    editor.changed();
    return 0;
  }
  const old = (c: unknown): boolean => typeof c === "string" && c.toLowerCase() === DEFAULT_INK;
  const next: CanvasObject[] = [];
  for (const o of doc.all()) {
    if (o.locked) continue;
    if (o.kind === "stroke" && old(o.color)) next.push({ ...o, color: to });
    else if (o.kind === "path" && (old(o.fill) || old(o.stroke))) next.push({ ...o, ...(old(o.fill) ? { fill: to } : {}), ...(old(o.stroke) ? { stroke: to } : {}) });
    else if (o.kind === "text" && (old(o.color) || old(o.outline?.c))) next.push({ ...o, ...(old(o.color) ? { color: to } : {}), ...(o.outline && old(o.outline.c) ? { outline: { ...o.outline, c: to } } : {}) });
  }
  if (!next.length) {
    editor.message = "Nothing on this canvas has the old default ink.";
    editor.changed();
    return 0;
  }
  doc.commit(doc.transaction(`Change the old default ink (${next.length} ${next.length === 1 ? "object" : "objects"})`, next));
  editor.message = `Changed the old default ink of ${next.length} ${next.length === 1 ? "object" : "objects"} to the canvas's ink.`;
  editor.changed();
  return next.length;
}
