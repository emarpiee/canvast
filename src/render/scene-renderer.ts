import { drawPerspective } from "./perspective-overlay";
import { gridOf } from "../doc/warp";
import { worldToScreen } from "../core/camera";
import { copiesOf, matrixOf } from "../doc/symmetry";
import { adjustsContents, isContainer } from "../doc/containers";
import { newInk } from "./ink";
import { lookFromChoices } from "../doc/stroke-look";
import type { Viewport } from "../core/camera";
import type { FrameCamera } from "../core/frames";
import { cameraIn } from "../scene/frame-index";
import type { EditorState } from "../app/editor-state";
import type { AssetLibrary } from "../assets/asset-library";
import type { LayoutHandle } from "../interaction/layout-handles";
import { handleLies } from "../interaction/layout-handles";
import type { ComicHandle } from "../interaction/comic-handles";
import type { ProjectedObject, ScreenBox, SeenFar } from "./projection";
import { projectObject, projectedAs, projectedWith, projectionFor, shownBox } from "./projection";
import type { RasterSource } from "./draw-objects";
import { drawMasked } from "./mask";
import { addFillPath, batchable, drawCover, drawImageObject, drawLockMark, drawPath, drawStroke, strokeBatch, strokeLineWidth } from "./draw-objects";
import type { PathObject, SheetLayout, StrokeObject } from "../doc/model";
import { NODE, drawnSubs } from "../doc/path";
import { shapeHandles, gradientHandles, nodesOnScreen } from "../interaction/path-edit";
import { takeTexturePending } from "./texture";
import { isBackdrop, rasterKey } from "../doc/model";
import { drawText } from "./draw-text";
import type { Pt, SelectionFrame } from "./selection-frame";
import { drawnBy, tapered } from "../interaction/pen-strokes";
import { LABEL_FONT } from "./item-label";
import type { ItemLabel } from "./item-label";
import { cropOf, hasShadow, isNeutral } from "../doc/adjust";
import { drawAdjusted, drawBackdrop, drawOneColour } from "./adjust-shape";
import { frameIsSmall, itemCorners, rotateHandleAt, rotateStemFrom, selectionFrame } from "./selection-frame";

export interface SceneTheme {
  selection: string;
  /** The names of sheets, and of landmarks. */
  landmarkLabel: string;
  handleFill: string;
  /** Sharp corners (Settings > Appearance): the round handles are drawn square. */
  sharp: boolean;
  lasso: string;
  imagePlaceholder: string;
  /** The padlock on a hidden picture while the Hidden items are locked. */
  imageLocked: string;
  /** Eraser brush and its touched boxes. */
  danger: string;
  dangerWash: string;
  builderOn: string;
  builderSoft: string;
  builderOff: string;
  /** Snap guide lines. */
  guide: string;
}

export const HANDLE_SIZE_PX = 9;

/** The outline of a round handle (a square one in sharp corners) of radius `r` about (x, y), to fill or stroke. */
/** A handle that says what it does: `n` points round (x, y), the first at angle `a` from straight up; with `waist` (a share of `r`) a star. Filled and outlined as the context is set. */
function handleGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, n: number, a: number, waist?: number): void {
  const count = waist === undefined ? n : n * 2;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const t = a + (i * 2 * Math.PI) / count;
    const rr = waist !== undefined && i % 2 ? r * waist : r;
    const px = x + Math.sin(t) * rr, py = y - Math.cos(t) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** The small rounded corner drawn on a handle that sets a rounding. */
function cornerMark(ctx: CanvasRenderingContext2D, x: number, y: number, c: number): void {
  ctx.beginPath();
  ctx.moveTo(x - c, y + c);
  ctx.lineTo(x - c, y);
  ctx.arc(x, y, c, Math.PI, 1.5 * Math.PI);
  ctx.lineTo(x + c, y - c);
}

const dot = (ctx: CanvasRenderingContext2D, theme: SceneTheme, x: number, y: number, r: number): void => {
  if (theme.sharp) ctx.rect(x - r, y - r, 2 * r, 2 * r);
  else ctx.arc(x, y, r, 0, Math.PI * 2);
};

/**
 * Batch runs over a whole paint-ordered list: consecutive opaque fast-path
 * strokes of one colour and width (within 1/64 px) share a run number;
 * everything else gets a run of its own. A tile draws a subset of the list
 * and keeps these runs, so it batches exactly as a full frame does.
 */
export function batchRuns(list: readonly ProjectedObject[]): Map<ProjectedObject, number> {
  const runs = new Map<ProjectedObject, number>();
  let id = 0;
  let color = "";
  let width = 0;
  let open = false;
  for (const po of list) {
    if (batchable(po)) {
      const w = strokeLineWidth(po);
      const c = (po.obj as StrokeObject).color;
      if (!open || c !== color || Math.abs(w - width) > 1 / 64) {
        id++;
        color = c;
        width = w;
        open = true;
      }
    } else {
      id++;
      open = false;
    }
    runs.set(po, id);
  }
  return runs;
}

/**
 * Draw objects in paint order. Runs of identical opaque strokes share a
 * call (`runs` from batchRuns over the full frame list; computed here when
 * omitted). Returns true if an image was drawn as a placeholder because its
 * original is still loading (or missing).
 */
/** How many CSS px the longer side of a projected image takes on screen. */
export const shownEdge = (po: ProjectedObject): number => {
  if (po.obj.kind !== "image") return Infinity;
  // (what the whole source would take on screen: a crop shows only a window of it)
  const c = cropOf(po.obj);
  return po.proj.ppu * Math.max((po.obj.w * po.obj.pixelW) / c.w, (po.obj.h * po.obj.pixelH) / c.h);
};

/** What is on a sheet, all of it, seen in a view `off` px wider on every side (`vp`), as of a revision of the canvas. */
export interface WholeGroup { readonly revision: number; readonly kids: () => { kids: readonly ProjectedObject[]; vp: Viewport; off: number } }

/** A sheet that covers the view, without its adjustments: `drawCover` makes them on its colour, and they are made on it with all that is on it. */
const unadjusted = (po: ProjectedObject): ProjectedObject => (po.cover && po.obj.adjust ? projectedAs(po, { ...po.obj, adjust: undefined } as unknown as ProjectedObject["obj"]) : po);

/** Whether it covers the whole view in one colour: all of it inside a shape, or inside one pixel of a picture. */
const oneColour = (po: ProjectedObject, vp: Viewport): boolean => {
  const r = po.cover?.rects, one = r?.length === 1 ? r[0]! : null;
  return !!po.cover && !po.obj.mask && !po.clip?.length && (r ? !!one && one.x0 <= 0 && one.y0 <= 0 && one.x1 >= vp.width && one.y1 >= vp.height : true);
};

export function drawObjects(
  ctx: CanvasRenderingContext2D,
  list: readonly ProjectedObject[],
  assets: AssetLibrary,
  vp: Viewport,
  dpr: number,
  theme: SceneTheme,
  runs: ReadonlyMap<ProjectedObject, number> = batchRuns(list),
  /** The canvas view's own picture (never an export or a screenshot): what is too small to see in detail is drawn approximately, as FigCraft does
   * (crates/render/src/lod.rs): letters too small to read as bars, shapes under TINY_PX each way as their colour over their box. */
  lod = false,
  /** The only part of the view that shows (CSS px): the letters outside it are left out (a long text reaches far past a strip of it). */
  area?: { minX: number; minY: number; maxX: number; maxY: number },
  /** All that is on a sheet drawn as one picture, past the edges of the view too, so that the picture can be kept; null: it cannot. */
  wholeGroup?: (po: ProjectedObject) => WholeGroup | null,
): boolean {
  const view = vp;
  let pending = false;
  let run: ProjectedObject[] = [];
  let runId = -1;
  const flush = (): void => {
    if (run.length) strokeBatch(ctx, run, strokeLineWidth(run[0]!), vp);
    run = [];
  };
  // On a clipping sheet (ADR 0108): cut by the sheet's shape (rounded corners, turned, exact at depth, as it is drawn itself).
  const clipTo = (c: CanvasRenderingContext2D, po: ProjectedObject): void => {
    c.save();
    for (const cl of po.clip!) {
      c.beginPath();
      addFillPath(c, cl, vp);
      c.clip(cl.obj.kind === "path" && cl.obj.evenodd ? "evenodd" : "nonzero");
    }
  };
  /** One object as it is drawn; `cut`: cut by its sheets here (false: the caller cuts it, after what spreads past it: a blur, a shadow). */
  const paintOne = (c: CanvasRenderingContext2D, po: ProjectedObject, cut = true, vp: Viewport = view): void => {
    const clipped = cut && !!po.clip;
    if (clipped) clipTo(c, po);
    if (po.rotated) {
      // A turned image or text: draw the unturned one into the widened viewport, with the canvas turned.
      const t = po.rotated;
      c.save();
      c.translate(t.cx, t.cy);
      c.rotate(Math.atan2(t.s, t.c));
      c.translate(-t.vvp.width / 2, -t.vvp.height / 2);
      if (po.obj.kind === "text") drawText(c, t.inner, t.vvp, dpr, lod);
      else if (po.obj.kind === "image") {
        const shown = shownEdge(t.inner) * dpr; // (in the pixels drawn: a coarse preview's are few)
        const edge = po.obj.media ? 0 : Math.max(po.obj.pixelW, po.obj.pixelH);
        const key = rasterKey(po.obj);
        const src = assets.get(key, shown, edge);
        if (!assets.isLocked(key) && (!src || !assets.wantedReady(key, shown, edge))) pending = true; // (a padlock is all there will be: nothing to wait for)
        drawImageObject(c, t.inner, t.vvp, dpr, src, theme.imagePlaceholder, 0.5);
        if (!src && assets.isLocked(key)) drawLockMark(c, t.inner, dpr, theme.imageLocked);
      }
      c.restore();
    } else if (po.cover) {
      const src = po.obj.kind === "image" ? assets.get(rasterKey(po.obj)) : null;
      if (po.obj.kind === "image" && !src && !assets.isLocked(rasterKey(po.obj))) pending = true;
      drawCover(c, po, vp, src, theme.imagePlaceholder);
    } else if (po.obj.kind === "stroke") drawStroke(c, po, vp);
    else if (po.obj.kind === "text") drawText(c, po, vp, dpr, lod, c === ctx && !po.obj.adjust ? area : undefined);
    else if (po.obj.kind === "path") {
      if (!(lod && splatTiny(c, po, dpr))) drawPath(c, po, vp);
      if (takeTexturePending()) pending = true; // (a texture fill whose picture was not decoded yet)
    } else {
      const shown = shownEdge(po) * dpr;
      const edge = po.obj.media ? 0 : Math.max(po.obj.pixelW, po.obj.pixelH);
      const key = rasterKey(po.obj);
      const src = assets.get(key, shown, edge);
      if (!assets.isLocked(key) && (!src || !assets.wantedReady(key, shown, edge))) pending = true; // (a padlock is all there will be: nothing to wait for)
      drawImageObject(c, po, vp, dpr, src, theme.imagePlaceholder);
      if (!src && assets.isLocked(key)) drawLockMark(c, po, dpr, theme.imageLocked);
    }
    if (clipped) c.restore();
  };
  // A sheet with adjustments (`adjustsContents`): the sheet and everything on it are drawn as one picture, then adjusted (its inner shadow falls
  // over the pictures in it, its colours change theirs); what is on it is drawn there, not again in its own place in the list.
  const groups = new Map<ProjectedObject, ProjectedObject[]>();
  const taken = new Set<ProjectedObject>();
  if (list.some((po) => adjustsContents(po.obj))) {
    const byId = new Map(list.map((p) => [p.obj.id, p]));
    const onSheet = (k: ProjectedObject, id: string): boolean => {
      for (let p = k.obj.parent; p !== undefined; p = byId.get(p)?.obj.parent) if (p === id) return true;
      return false;
    };
    list.forEach((po, i) => {
      if (taken.has(po) || !adjustsContents(po.obj)) return;
      const kids = list.slice(i + 1).filter((k) => !taken.has(k) && onSheet(k, po.obj.id));
      for (const k of kids) taken.add(k);
      groups.set(po, kids);
    });
  }
  for (const po of list) {
    if (taken.has(po)) continue;
    if (batchable(po)) {
      const r = runs.get(po) ?? -1;
      if (run.length && r !== runId) flush();
      runId = r;
      run.push(po);
      continue;
    }
    flush();
    const mask = po.obj.mask && po.maskPos?.length ? po.maskPos : null;
    // (a shape, stroke or text with adjustments is drawn on a scratch layer and adjusted there; a picture is adjusted in its pixels)
    // (what a blur or a shadow spreads past the object is cut by its sheets too: the cut goes round the whole of it, adjusted and masked)
    const paintAdj = (c: CanvasRenderingContext2D, a = po.obj.adjust, whole = false): void => {
      const kids = groups.get(po);
      if (!whole && a && oneColour(po, vp) && !isBackdrop(po.obj) && (kids ?? []).every((k) => oneColour(k, vp)) && drawOneColour(c, po, a, (g, flat) => paintAdj(g, flat, true))) return;
      if (kids) {
        // (the box takes in what shows of the things on it: a sheet that does not cut them is adjusted as far as they go; one that covers the
        // view as far as the view goes)
        let box = po.box;
        for (const k of kids) {
          const b = shownBox(k);
          if (b) box = { minX: Math.min(box.minX, b.minX), minY: Math.min(box.minY, b.minY), maxX: Math.max(box.maxX, b.maxX), maxY: Math.max(box.maxY, b.maxY) };
        }
        if (po.cover) box = { minX: 0, minY: 0, maxX: vp.width, maxY: vp.height };
        const all = po.cover ? null : wholeGroup?.(po);
        if (all) {
          drawAdjusted(c, po, a ?? {}, (g) => {
            const { kids: every, vp: wide, off } = all.kids();
            g.translate(-off, -off);
            drawObjects(g, every, assets, wide, dpr, theme, undefined, lod);
          }, true, (po.obj as PathObject).container?.one ? po.obj.opacity : 1, undefined, all.revision);
          return;
        }
        drawAdjusted(c, projectedWith(po, { box }), a ?? {}, (g, far) => {
          const own = far ? far.po : unadjusted(po);
          if (own) paintOne(g, own, false, far?.vp);
          if (drawObjects(g, far?.kids ?? kids, assets, far?.vp ?? vp, dpr, theme, undefined, lod)) pending = true;
        }, true, (po.obj as PathObject).container?.one ? po.obj.opacity : 1);
        return;
      }
      if (isBackdrop(po.obj)) {
        // An adjustment shape (ADR 0188): what is under it is adjusted inside its outline, then its own fill and outline go over that, plain.
        const ev = !!po.obj.evenodd;
        if (a && !isNeutral(a)) drawBackdrop(c, po, a, (g) => (po.cover ? g.rect(0, 0, vp.width, vp.height) : addFillPath(g, po, vp)), ev && !po.cover, area);
        paintOne(c, po, false);
        return;
      }
      // (a picture is adjusted in its own pixels: only its shadows are made here)
      // (one that covers the view: only where it is known how it looks from farther out, else its colour alone)
      const own = (g: CanvasRenderingContext2D, far?: SeenFar): void => {
        const seen = far ? far.po : po;
        if (seen) paintOne(g, seen, false, far?.vp);
      };
      if (a && po.obj.kind !== "image" && (!po.cover || po.far?.()) && !isNeutral(a)) drawAdjusted(c, po, a, own, true, 1, undefined, true);
      else if (a && po.obj.kind === "image" && (!po.cover || po.far?.()) && hasShadow(a)) drawAdjusted(c, po, a, own, false);
      else paintOne(c, po, false);
    };
    if (po.clip) clipTo(ctx, po);
    if (mask) drawMasked(ctx, (c) => paintAdj(c), (c) => { for (const m of mask) paintOne(c, m); }, po.obj.mask!.mode, po.obj.mask!.invert === true);
    else paintAdj(ctx);
    if (po.clip) ctx.restore();
  }
  flush();
  return pending;
}

/** Shapes smaller than this on screen (device pixels, each way) are drawn as their colour over their box (FigCraft's TINY_PX, lod.rs). */
const TINY_PX = 2;
/**
 * A tiny plain shape drawn as FigCraft splats it (lod.rs `splat_local`): its fill's colour over its box, thinned by how much of the box its outline
 * covers, so it neither vanishes nor jumps as the view moves. Only a solid fill with no outline, regions or adjustments; false: draw it exactly.
 */
function splatTiny(c: CanvasRenderingContext2D, po: ProjectedObject, dpr: number): boolean {
  const o = po.obj as PathObject;
  const w = po.box.maxX - po.box.minX, h = po.box.maxY - po.box.minY;
  // shortcut: an outlined tiny shape is drawn exactly, as are gradients and textures; splat their colours too if zoomed-out views still lag
  if (!(w * dpr < TINY_PX && h * dpr < TINY_PX) || typeof o.fill !== "string" || o.stroke !== null || o.adjust || po.regionFills || po.fillPath || !po.path?.length || !(w > 0 && h > 0)) return false;
  let area = 0;
  for (const f of po.path) {
    if (!f.closed) continue;
    const q = f.pts;
    for (let i = 0, n = q.length; i < n; i += 2) {
      const j = (i + 2) % n;
      area += q[i]! * q[j + 1]! - q[j]! * q[i + 1]!;
    }
  }
  const share = Math.min(1, Math.abs(area) / 2 / (w * h));
  if (!(share > 0)) return true;
  const a = c.globalAlpha;
  c.globalAlpha = a * o.opacity * share;
  c.fillStyle = o.fill;
  c.fillRect(po.box.minX, po.box.minY, w, h);
  c.globalAlpha = a;
  return true;
}

/**
 * Everything drawn on top of committed objects, never cached: the stroke
 * being drawn, selection outlines and handles (`selected` holds the visible
 * selected objects), lasso and marquee.
 */
export function drawOverlays(
  ctx: CanvasRenderingContext2D,
  selected: readonly ProjectedObject[],
  editor: EditorState,
  fc: FrameCamera,
  vp: Viewport,
  theme: SceneTheme,
  members: readonly ProjectedObject[] = [],
  labels: readonly ItemLabel[] = [],
  /** The balloon whose words are the selection. */
  owner?: ProjectedObject,
  /** The picked sheet's auto layout handles (ADR 0193). */
  layout?: { handles: readonly LayoutHandle[]; flow: SheetLayout["flow"] } | null,
  /** A comic page's gutter and corner handles (ADR 0206). */
  comic?: readonly ComicHandle[] | null,
): void {
  if (editor.builder) drawBuilder(ctx, editor.builder, fc, vp, theme);
  if (editor.gapFill) drawGaps(ctx, editor.gapFill, fc, vp, theme);
  // The names above the items (ADR 0108, 0125).
  if (labels.length) {
    ctx.save();
    ctx.font = LABEL_FONT;
    ctx.textBaseline = "middle";
    for (const l of labels) {
      ctx.fillStyle = editor.selection.has(l.id) ? theme.selection : theme.landmarkLabel;
      ctx.save();
      ctx.beginPath();
      ctx.rect(l.x, l.y, l.w, l.h);
      ctx.clip();
      ctx.fillText(l.text, l.x + 4, l.y + l.h / 2);
      ctx.restore();
    }
    ctx.restore();
  }
  // The members of the boolean group that has been entered, as outlines over its result (ADR 0103).
  if (members.length) {
    ctx.save();
    ctx.strokeStyle = theme.selection;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.85;
    for (const po of members) {
      if (po.cover || !po.path) continue;
      ctx.beginPath();
      for (const f of po.path) {
        const p = f.pts;
        if (p.length < 4) continue;
        ctx.moveTo(p[0]!, p[1]!);
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
        if (f.closed) ctx.closePath();
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  if (editor.tool === "reshape" && editor.perspective) drawPerspective(ctx, editor.perspective, fc, vp, theme.selection, theme.handleFill);
  // The Reshape tool: its brush, or the grid over the selection with its points to drag.
  if (editor.tool === "reshape" && editor.reshape) {
    const { at, grid } = editor.reshape;
    ctx.save();
    ctx.strokeStyle = theme.selection;
    ctx.lineWidth = 1.25;
    if (at) { ctx.beginPath(); ctx.arc(at.x, at.y, editor.reshapePx / 2, 0, Math.PI * 2); ctx.stroke(); }
    if (grid) {
      const rows = grid.points.length / grid.cols, to = gridOf({ minX: 0, minY: 0, maxX: grid.cols - 1, maxY: rows - 1 }, grid.cols, grid.points);
      ctx.beginPath();
      for (const [lines, long, across] of [[rows, grid.cols, true], [grid.cols, rows, false]] as const) for (let j = 0; j < lines; j++) for (let i = 0; i <= (long - 1) * 8; i++) { const [x, y] = across ? to(i / 8, j) : to(j, i / 8); ctx[i ? "lineTo" : "moveTo"](x, y); }
      ctx.globalAlpha = 0.6;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = theme.handleFill;
      for (const [x, y] of grid.points as Array<[number, number]>) { ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    }
    ctx.restore();
  }
  // Object eraser: the brush, and what the swipe has touched so far (it is removed when the pointer is released).
  if (editor.tool === "eraser" && editor.eraser) {
    ctx.save();
    for (const b of editor.eraser.boxes) {
      ctx.fillStyle = theme.dangerWash;
      ctx.strokeStyle = theme.danger;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      ctx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    }
    if (editor.eraser.at) {
      ctx.setLineDash([]);
      ctx.strokeStyle = theme.danger;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(editor.eraser.at.x, editor.eraser.at.y, editor.eraserPx / 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  // Snap guides: where the moving selection lines up with another object.
  if (editor.guides) {
    ctx.save();
    ctx.strokeStyle = theme.guide;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    if (editor.guides.x !== undefined) {
      ctx.moveTo(Math.round(editor.guides.x) + 0.5, 0);
      ctx.lineTo(Math.round(editor.guides.x) + 0.5, vp.height);
    }
    if (editor.guides.y !== undefined) {
      ctx.moveTo(0, Math.round(editor.guides.y) + 0.5);
      ctx.lineTo(vp.width, Math.round(editor.guides.y) + 0.5);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    const { pt, seg } = editor.guides;
    if (seg) {
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(seg[0], seg[1]);
      ctx.lineTo(seg[2], seg[3]);
      ctx.stroke();
    }
    if (pt) {
      // a small cross in a ring: the corner it went to
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pt[0], pt[1], 5, 0, 2 * Math.PI);
      ctx.moveTo(pt[0] - 3, pt[1] - 3);
      ctx.lineTo(pt[0] + 3, pt[1] + 3);
      ctx.moveTo(pt[0] + 3, pt[1] - 3);
      ctx.lineTo(pt[0] - 3, pt[1] + 3);
      ctx.stroke();
    }
    ctx.restore();
  }
  // With symmetry on, what is being drawn is seen in each of its places, and the lines between them.
  const sym = editor.symmetry, symCam = sym && cameraIn(fc, sym.frame), mid = symCam ? worldToScreen(symCam, vp, sym.at) : null, copies = sym && mid ? copiesOf(sym, mid.x, mid.y).map(matrixOf) : [];
  const again = (draw: () => void): void => { draw(); for (const m of copies) { ctx.save(); ctx.transform(...m); draw(); ctx.restore(); } };
  if (sym && mid) {
    const far = vp.width + vp.height, lines = sym.mirror ? sym.parts * 2 : sym.parts;
    ctx.save();
    ctx.strokeStyle = theme.guide;
    ctx.globalAlpha = 0.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    for (let i = 0; i < lines; i++) { const a = (i * 2 * Math.PI) / lines - Math.PI / 2; ctx.moveTo(mid.x, mid.y); ctx.lineTo(mid.x + Math.cos(a) * far, mid.y + Math.sin(a) * far); }
    ctx.stroke();
    ctx.restore();
  }
  // In-progress stroke, drawn through the same projection as committed ones (with the camera in its frame).
  const pieces = [...editor.draftDone, ...(editor.draft ? [editor.draft] : [])];
  for (const [i, d] of pieces.entries()) {
    const cam = cameraIn(fc, d.frame);
    if (!cam || d.points.length < 2) continue;
    // The pen's own stroke, so what is drawn while drawing is what is committed.
    const made = drawnBy(tapered(d, i, pieces.length));
    const po = made && projectObject({ id: DRAFT_ID, kind: "stroke", anchor: d.anchor, unit: d.unit, z: Infinity, attachmentTargetId: null, color: d.color, ...made }, cam, vp, { keepTiny: true });
    if (po) again(() => (po.obj.kind === "path" ? drawPath : drawStroke)(ctx, po, vp));
  }

  // The shape being dragged out and the path being drawn, through the same projection as committed paths.
  const sd = editor.shapeDraft;
  if (sd && (sd.bw || sd.bh)) {
    const cam = cameraIn(fc, sd.frame);
    const draft: PathObject = {
      id: DRAFT_ID,
      kind: "path",
      anchor: sd.anchor,
      unit: sd.unit,
      z: Infinity,
      opacity: 1,
      attachmentTargetId: null,
      sub: drawnSubs(sd.kind, sd.bx, sd.by, sd.bw, sd.bh, sd.sides, sd.tips),
      fill: sd.fill,
      stroke: sd.stroke,
      width: sd.width,
      ...lookFromChoices(editor.shapeJoin, editor.shapeCap, editor.shapeAlign, sd.kind === "rect" || sd.kind === "polygon" || sd.kind === "star" ? "miter" : undefined, editor.shapeDash),
    };
    const po = cam && projectObject(draft, cam, vp, { keepTiny: true });
    if (po) again(() => drawPath(ctx, po, vp));
  }
  const pd = editor.pathDraft;
  if (pd && pd.n.length) {
    const cam = cameraIn(fc, pd.frame);
    // The nodes so far, and a last segment running to the pointer.
    const n = pd.cursor ? [...pd.n, pd.cursor.x, pd.cursor.y, pd.cursor.x, pd.cursor.y, pd.cursor.x, pd.cursor.y] : pd.n;
    const draft: PathObject = {
      id: DRAFT_ID,
      kind: "path",
      anchor: pd.anchor,
      unit: pd.unit,
      z: Infinity,
      opacity: 1,
      attachmentTargetId: null,
      sub: [{ n, closed: false }],
      fill: null,
      stroke: pd.stroke ?? newInk("#1f2329"),
      width: pd.width,
      ...lookFromChoices(editor.shapeJoin, editor.shapeCap, "centre", undefined, editor.shapeDash),
    };
    const po = cam && projectObject(draft, cam, vp, { keepTiny: true });
    if (po && !po.cover) {
      again(() => drawPath(ctx, po, vp));
      ctx.save();
      ctx.strokeStyle = theme.selection;
      ctx.fillStyle = theme.handleFill;
      ctx.lineWidth = 1.25;
      const nodes = nodesOnScreen(po);
      nodes.slice(0, pd.n.length / NODE).forEach((m, i) => {
        const h = i === 0 ? HANDLE_SIZE_PX + 2 : HANDLE_SIZE_PX - 2; // the first is larger: pressing it closes the path
        ctx.fillRect(m.p[0] - h / 2, m.p[1] - h / 2, h, h);
        ctx.strokeRect(m.p[0] - h / 2, m.p[1] - h / 2, h, h);
      });
      ctx.restore();
    }
  }

  drawSelection(ctx, selected, editor, theme, vp);
  if (editor.tool === "node") drawNodes(ctx, selected, editor, theme);
  if (editor.tool === "select") drawCornerHandles(ctx, selected, editor, theme, owner);
  if (editor.tool === "select" && layout) drawLayoutHandles(ctx, layout.handles, layout.flow, theme);
  if (comic?.length) drawComicHandles(ctx, comic, theme);
  if (editor.comicKnife) drawKnife(ctx, editor.comicKnife, theme);
  drawHandleLabel(ctx, editor, theme); // (whatever the tool: a resize, a handle, or a box being drawn says its value)
  // (not while the nodes are edited or a shape's corners are opened out one by one: those handles are what is being worked on)
  if (editor.tool === "select" && !(selected.length === 1 && editor.cornersOpen === selected[0]!.obj.id)) drawGradientHandles(ctx, selected, theme, editor.gradientFocus);

  if (editor.lasso && editor.lasso.length >= 4) {
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = theme.lasso;
    ctx.beginPath();
    ctx.moveTo(editor.lasso[0]!, editor.lasso[1]!);
    for (let i = 2; i < editor.lasso.length; i += 2) ctx.lineTo(editor.lasso[i]!, editor.lasso[i + 1]!);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
  if (editor.marquee) {
    const m = editor.marquee;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = theme.lasso;
    ctx.strokeRect(Math.min(m.x0, m.x1) + 0.5, Math.min(m.y0, m.y1) + 0.5, Math.abs(m.x1 - m.x0), Math.abs(m.y1 - m.y0));
    ctx.restore();
  }
}

/** Nodes and handles of the one selected path, for the Edit nodes tool: squares for nodes, circles for the handles of the selected one. */
function drawNodes(ctx: CanvasRenderingContext2D, selected: readonly ProjectedObject[], editor: EditorState, theme: SceneTheme): void {
  // Every picked path shows its nodes (ADR 0145); the handles of a node are shown when one path is picked and one node is being edited.
  for (const po of selected) if (po.obj.kind === "path" && !po.cover) drawPathNodes(ctx, po, editor, theme, selected.length === 1 ? editor.nodeSel : null, editor.nodeMulti.get(po.obj.id));
}

function drawPathNodes(ctx: CanvasRenderingContext2D, po: ProjectedObject, editor: EditorState, theme: SceneTheme, sel: { s: number; k: number } | null, picked: ReadonlySet<string> | undefined): void {
  void editor;
  const half = HANDLE_SIZE_PX / 2;
  ctx.save();
  ctx.strokeStyle = theme.selection;
  ctx.lineWidth = 1.25;
  const nodes = nodesOnScreen(po);
  for (const n of nodes) {
    if (!sel || n.s !== sel.s || n.k !== sel.k) continue;
    // The handles of the selected node, each on a line from it.
    ctx.fillStyle = theme.handleFill;
    for (const [on, h] of [[n.hasIn, n.i], [n.hasOut, n.o]] as const) {
      if (!on) continue;
      ctx.beginPath();
      ctx.moveTo(n.p[0], n.p[1]);
      ctx.lineTo(h[0], h[1]);
      ctx.stroke();
      ctx.beginPath();
      dot(ctx, theme, h[0], h[1], half - 1);
      ctx.fill();
      ctx.stroke();
    }
  }
  for (const n of nodes) {
    const on = (!!sel && n.s === sel.s && n.k === sel.k) || (picked?.has(`${n.s}:${n.k}`) ?? false);
    ctx.fillStyle = on ? theme.selection : theme.handleFill;
    ctx.fillRect(n.p[0] - half + 1, n.p[1] - half + 1, HANDLE_SIZE_PX - 2, HANDLE_SIZE_PX - 2);
    ctx.strokeRect(n.p[0] - half + 1, n.p[1] - half + 1, HANDLE_SIZE_PX - 2, HANDLE_SIZE_PX - 2);
  }
  ctx.restore();
}

/**
 * A comic page's handles (ADR 0206): a bar along the middle of each gutter (it moves the gutter; the auto layout's gap handle's look), a
 * round one at each end (it turns the gutter), and a square at each corner of the selected panel, with the gutter's line faint between.
 */
function drawComicHandles(ctx: CanvasRenderingContext2D, handles: readonly ComicHandle[], theme: SceneTheme): void {
  ctx.save();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = theme.selection;
  const ends = new Map<number, Array<{ x: number; y: number }>>();
  for (const h of handles) if (h.what === "end") ends.set(h.gutter, [...(ends.get(h.gutter) ?? []), h]);
  const chosen = new Set(handles.filter((h) => h.what === "width").map((h) => h.gutter));
  for (const [g, [a, b]] of ends) {
    if (!a || !b) continue;
    // (the chosen gutter's line solid and wider: what the Gutter field and its grips change)
    ctx.setLineDash(chosen.has(g) ? [] : [3, 3]);
    ctx.lineWidth = chosen.has(g) ? 2.5 : 1.25;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.lineWidth = 1.25;
  for (const h of handles) {
    ctx.fillStyle = theme.handleFill;
    ctx.strokeStyle = theme.selection;
    ctx.beginPath();
    if (h.what === "move") {
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(h.a);
      ctx.fillStyle = theme.selection;
      ctx.strokeStyle = theme.handleFill;
      ctx.roundRect(-8, -3, 16, 6, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (h.what === "end") {
      dot(ctx, theme, h.x, h.y, HANDLE_SIZE_PX / 2);
      ctx.fill();
      ctx.stroke();
    } else if (h.what === "width") {
      // the chosen gutter's width: a triangle each side pointing away from it (a balloon's width handle's look)
      ctx.fillStyle = theme.selection;
      handleGlyph(ctx, h.x, h.y, HANDLE_SIZE_PX / 2 + 1, 3, h.a + Math.PI / 2);
    } else {
      const s = HANDLE_SIZE_PX - 2;
      ctx.fillRect(h.x - s / 2, h.y - s / 2, s, s);
      ctx.strokeRect(h.x - s / 2, h.y - s / 2, s, s);
    }
  }
  ctx.restore();
}

/** A cut being drawn with the Panel tool: its line, dashed, and the two edges of the gutter it will leave, until it is let go. */
function drawKnife(ctx: CanvasRenderingContext2D, k: NonNullable<EditorState["comicKnife"]>, theme: SceneTheme): void {
  const [ax, ay] = k.a, [bx, by] = k.b;
  const len = Math.hypot(bx - ax, by - ay);
  if (!(len > 0)) return;
  const nx = -(by - ay) / len, ny = (bx - ax) / len;
  ctx.save();
  ctx.strokeStyle = theme.selection;
  ctx.lineWidth = 1.25;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(ax + nx * k.half * s, ay + ny * k.half * s);
    ctx.lineTo(bx + nx * k.half * s, by + ny * k.half * s);
    ctx.stroke();
  }
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
  ctx.restore();
}

/** A sheet's auto layout handles: a short bar along each edge's padding, one across each gap (ADR 0193). */
function drawLayoutHandles(ctx: CanvasRenderingContext2D, handles: readonly LayoutHandle[], flow: SheetLayout["flow"], theme: SceneTheme): void {
  ctx.save();
  ctx.lineWidth = 1.25;
  for (const h of handles) {
    const across = handleLies(h, flow);
    const [w, ht] = across ? [14, 5] : [5, 14];
    ctx.fillStyle = h.what === "gap" ? theme.selection : theme.handleFill;
    ctx.strokeStyle = h.what === "gap" ? theme.handleFill : theme.selection;
    ctx.beginPath();
    ctx.roundRect(h.x - w / 2, h.y - ht / 2, w, ht, 2.5);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** The main corner radius dot (large, filled), one small dot per corner when the corners are opened out, and a star's ratio handle (ADR 0105). */
function drawCornerHandles(ctx: CanvasRenderingContext2D, picked: readonly ProjectedObject[], editor: EditorState, theme: SceneTheme, owner?: ProjectedObject): void {
  const selected = owner ? [owner] : picked; // (a balloon's words selected: its handles still show)
  if (selected.length !== 1 || (selected[0]!.obj.kind !== "path" && selected[0]!.obj.kind !== "image" && !(selected[0]!.obj.kind === "text" && selected[0]!.obj.onPath && !selected[0]!.obj.locked))) return;
  const po = selected[0]!;
  if (po.obj.kind === "image" && (editor.selection.size !== 1 || po.obj.locked)) return;
  if (editor.selection.size !== 1 && (po.obj as PathObject).result === undefined) return; // (a group picked whole is its result alone on screen)
  const open = editor.cornersOpen === po.obj.id;
  const h = shapeHandles(po, open, editor);
  if (!h) return;
  ctx.save();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = theme.selection;
  if (open) {
    // One corner's own radius: a small ring with a dot in it.
    for (const d of h.corners) {
      const picked = editor.cornerSel?.id === po.obj.id && editor.cornerSel.idx.has(d.index); // (taken with a lasso, to be moved together)
      ctx.fillStyle = picked ? theme.selection : theme.handleFill;
      ctx.beginPath();
      dot(ctx, theme, d.x, d.y, HANDLE_SIZE_PX / 2 - 1);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = picked ? theme.handleFill : theme.selection;
      // (a small rounded corner in it, as on the main dot: this one sets this corner's radius alone)
      const c = 2.2;
      ctx.lineWidth = 1.2;
      cornerMark(ctx, d.x, d.y, c);
      ctx.stroke();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = theme.selection;
    }
  }
  if (h.main) {
    // The one that sets them all: bigger than the rest, filled, with a ring round it.
    ctx.fillStyle = theme.selection;
    ctx.beginPath();
    dot(ctx, theme, h.main.x, h.main.y, HANDLE_SIZE_PX / 2 + 3);
    ctx.fill();
    ctx.strokeStyle = theme.handleFill;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = theme.selection;
    ctx.lineWidth = 1;
    ctx.beginPath();
    dot(ctx, theme, h.main.x, h.main.y, HANDLE_SIZE_PX / 2 + 6);
    ctx.stroke();
    // What it sets, drawn on it: a rounded corner.
    const [mx, my, c] = [h.main.x, h.main.y, 3.5];
    ctx.strokeStyle = theme.handleFill;
    ctx.lineWidth = 1.5;
    ctx.lineCap = "round";
    cornerMark(ctx, mx, my, c);
    ctx.stroke();
    ctx.lineCap = "butt";
    ctx.strokeStyle = theme.selection;
  }
  const r = HANDLE_SIZE_PX / 2 + 1;
  // (a text along a path's handles look as a balloon's of the same kind: a diamond slides along an outline, two triangles set a distance)
  for (const b of [...(h.balloon ?? []), ...(h.pathText ?? []).map((t) => ({ ...t, part: t.part === "along" ? ("base" as const) : ("width" as const) }))]) {
    ctx.fillStyle = theme.handleFill;
    ctx.strokeStyle = theme.selection;
    ctx.lineWidth = 1.5;
    if (b.part === "tip") {
      // Where the tail points: the triangle of the handles that go somewhere, filled, as it is the one that matters most.
      ctx.fillStyle = theme.selection;
      handleGlyph(ctx, b.x, b.y, r + 3, 3, b.a + Math.PI / 2);
    } else if (b.part === "size") handleGlyph(ctx, b.x, b.y, r + 1, 4, Math.PI / 4);
    else if (b.part === "move") {
      ctx.fillStyle = theme.selection; // (a filled square on its corner, in the middle of the body)
      handleGlyph(ctx, b.x, b.y, r + 1, 4, Math.PI / 4);
    } else if (b.part === "base" || b.part === "linkA" || b.part === "linkB") handleGlyph(ctx, b.x, b.y, r + 1, 4, 0); // (a diamond: it slides round the body)
    else if (b.part === "bend" || b.part === "linkBend") handleGlyph(ctx, b.x, b.y, r + 3, 4, 0, 0.42); // (the star of a ratio)
    else if (b.part === "body") {
      ctx.beginPath();
      dot(ctx, theme, b.x, b.y, HANDLE_SIZE_PX / 2 - 1);
      ctx.fill();
      ctx.stroke();
      cornerMark(ctx, b.x, b.y, 2.2);
      ctx.stroke();
    } else {
      // A width: two small triangles pointing apart, along the way it is dragged.
      const dx = Math.cos(b.a) * 4.5, dy = Math.sin(b.a) * 4.5;
      handleGlyph(ctx, b.x + dx, b.y + dy, r - 1, 3, b.a + Math.PI / 2);
      handleGlyph(ctx, b.x - dx, b.y - dy, r - 1, 3, b.a - Math.PI / 2);
    }
  }
  if (h.ratio) {
    // The ratio of a star: a small four-pointed star, its points against its waist (the inner radius against the outer).
    ctx.fillStyle = theme.handleFill;
    ctx.strokeStyle = theme.selection;
    ctx.lineWidth = 1.5;
    handleGlyph(ctx, h.ratio.x, h.ratio.y, r + 3, 4, 0, 0.42);
  }
  if (h.count) {
    // How many corners: a triangle pointing the way round the middle that it is dragged.
    const k = h.count;
    ctx.fillStyle = theme.handleFill;
    ctx.strokeStyle = theme.selection;
    ctx.lineWidth = 1.5;
    handleGlyph(ctx, k.x, k.y, r + 2, 3, Math.atan2(k.y - k.cy, k.x - k.cx) + Math.PI / 2);
  }
  ctx.restore();
}

/** The line a handle slides along and the few words beside the pointer (Radius 12, Count 8, what the keys do over a node, the ratio of a box being drawn or resized). */
function drawHandleLabel(ctx: CanvasRenderingContext2D, editor: EditorState, theme: SceneTheme): void {
  if (!editor.handleLabel) return;
  ctx.save();
  if (editor.handleLabel?.guide) {
    // The line the handle slides along, with an arrowhead at each end: the way it moves is shown before and while it is dragged.
    const { x0, y0, x1, y1, arc } = editor.handleLabel.guide;
    const len = arc ? arc.r * (arc.a1 - arc.a0) : Math.hypot(x1 - x0, y1 - y0);
    if (len > 4) {
      // (the way it points at each end: along the line, or along the circle)
      const u0 = arc ? [-Math.sin(arc.a0), Math.cos(arc.a0)] : [(x1 - x0) / len, (y1 - y0) / len];
      const u1 = arc ? [-Math.sin(arc.a1), Math.cos(arc.a1)] : u0;
      ctx.strokeStyle = theme.selection;
      ctx.fillStyle = theme.selection;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      if (arc) ctx.arc(arc.cx, arc.cy, arc.r, arc.a0, arc.a1);
      else {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      for (const [x, y, d, u] of [[x0, y0, -1, u0], [x1, y1, 1, u1]] as const) {
        const [ux, uy] = u as [number, number];
        const tx = x + ux * 5 * d, ty = y + uy * 5 * d;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(x - uy * 4, y + ux * 4);
        ctx.lineTo(x + uy * 4, y - ux * 4);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  if (editor.handleLabel) {
    // What is being changed, and to what, beside the handle.
    const { x, y, text } = editor.handleLabel;
    ctx.font = "600 12px system-ui, sans-serif";
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = theme.selection;
    ctx.beginPath();
    ctx.roundRect(x + 14, y - 26, w, 20, 5);
    ctx.fill();
    ctx.fillStyle = theme.handleFill;
    ctx.textBaseline = "middle";
    ctx.fillText(text, x + 20, y - 16);
  }
  ctx.restore();
}

/** The regions of the open Shape builder (ADR 0145) as they will look, the ones being crossed or merged washed with colour (red when they are being deleted). */
function drawBuilder(ctx: CanvasRenderingContext2D, b: NonNullable<EditorState["builder"]>, fc: FrameCamera, vp: Viewport, theme: SceneTheme): void {
  b.faces.forEach((f, i) => {
    if (b.deleted.has(i)) return;
    const cam = cameraIn(fc, f.obj.frame ?? b.world);
    const po = cam && projectObject(f.obj, cam, vp, { keepTiny: true });
    if (!cam || !po || po.cover) return;
    drawPath(ctx, po, vp);
    const on = b.touched.includes(i) || b.hover === i;
    if (!on && !b.merged.some((grp) => grp.includes(i))) return;
    const wash = projectObject({ ...f.obj, fill: on ? (b.removing ? theme.builderOff : theme.builderOn) : theme.builderSoft, stroke: null }, cam, vp, { keepTiny: true });
    if (wash && !wash.cover) drawPath(ctx, wash, vp);
  });
}

/** Fill a gap (ADR 0172): every gap found outlined, the one under the pointer washed with the fill it would get. */
function drawGaps(ctx: CanvasRenderingContext2D, f: NonNullable<EditorState["gapFill"]>, fc: FrameCamera, vp: Viewport, theme: SceneTheme): void {
  f.gaps.forEach((o, i) => {
    const cam = cameraIn(fc, o.frame ?? f.world);
    if (!cam) return;
    const on = f.hover === i;
    const po = projectObject({ ...o, ...(on ? {} : { fill: null }), stroke: theme.selection, width: 1.5 / projectionFor(cam, vp, o.anchor, o.unit).ppu, dash: [4, 3] }, cam, vp, { keepTiny: true });
    if (po && !po.cover) drawPath(ctx, po, vp);
  });
}

/** The axis or the rings of the gradient of the one selected path, with handles to drag (ADR 0100). */
function drawGradientHandles(ctx: CanvasRenderingContext2D, selected: readonly ProjectedObject[], theme: SceneTheme, focus: "fill" | "stroke" | null): void {
  if (selected.length !== 1 || (selected[0]!.obj.kind !== "path" && selected[0]!.obj.kind !== "image" && !(selected[0]!.obj.kind === "text" && selected[0]!.obj.onPath && !selected[0]!.obj.locked))) return;
  const h = gradientHandles(selected[0]!, focus);
  if (!h) return;
  ctx.save();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = theme.selection;
  ctx.fillStyle = theme.handleFill;
  if (h.ring) {
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.ellipse(h.ring.x, h.ring.y, Math.min(h.ring.r, 1e5), Math.min(h.ring.r * (h.ring.k ?? 1), 1e5), h.ring.a ?? 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (h.ray) {
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(h.pts[0]!.x, h.pts[0]!.y);
    ctx.lineTo(h.pts[1]!.x, h.pts[1]!.y);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.beginPath();
    ctx.moveTo(h.pts[0]!.x, h.pts[0]!.y);
    ctx.lineTo(h.pts[1]!.x, h.pts[1]!.y);
    ctx.stroke();
    for (const s of h.stops) {
      // a stop on the axis, in its own colour
      ctx.fillStyle = s.c;
      ctx.beginPath();
      dot(ctx, theme, s.x, s.y, HANDLE_SIZE_PX / 3);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = theme.handleFill;
  }
  for (const q of h.pts) {
    ctx.beginPath();
    dot(ctx, theme, q.x, q.y, HANDLE_SIZE_PX / 2 + 1);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** Placeholder id for the in-progress stroke; never stored. */
const DRAFT_ID = "0".repeat(32);

function clampBox(b: ScreenBox, vp: Viewport): ScreenBox {
  const m = 4;
  return {
    minX: Math.max(b.minX, -m),
    minY: Math.max(b.minY, -m),
    maxX: Math.min(b.maxX, vp.width + m),
    maxY: Math.min(b.maxY, vp.height + m),
  };
}

/**
 * What a picked clipping mask or sheet cuts is part of it: the box is the mask's or the sheet's own (as a frame's in design tools), not one
 * stretched over a picture far past its edges, so the cut things get none of their own.
 */
const underPickedMask = (po: ProjectedObject, editor: EditorState): boolean => !!po.clip?.some((c) => editor.selection.has(c.obj.id));

/** A comic page's panel (ADR 0206): a sheet on a page; it has its own handles (corners and gutters), not a sheet's box. */
export const isPanelPo = (po: ProjectedObject): boolean => isContainer(po.obj) && !!po.clip?.some((c) => c.obj.id === po.obj.parent && !!(c.obj as PathObject).container?.comic);

/** The box of the visible selected objects (turned with them when they share a rotation, see selection-frame.ts). */
export function selectedFrame(visible: readonly ProjectedObject[], editor: EditorState, vp: Viewport): { frame: SelectionFrame; handle: Pt } | null {
  const picked = visible.filter((po) => editor.selection.has(po.obj.id) && !underPickedMask(po, editor));
  if (picked.length && picked.every(isPanelPo)) return null; // (panels are shaped by their corners and gutters)
  const frame = selectionFrame(picked, editor.alignBox);
  return frame ? { frame, handle: rotateHandleAt(frame, vp) } : null;
}

/** Rotation is offered when something selected is visible and not a covering approximation. */
export function canRotate(visible: readonly ProjectedObject[], editor: EditorState): boolean {
  let any = false;
  for (const po of visible) {
    if (!editor.selection.has(po.obj.id)) continue;
    if (po.cover) return false;
    any = true;
  }
  return any;
}

const finite = (p: Pt): boolean => Math.abs(p[0]) < 1e6 && Math.abs(p[1]) < 1e6;

function drawSelection(
  ctx: CanvasRenderingContext2D,
  visible: readonly ProjectedObject[],
  editor: EditorState,
  theme: SceneTheme,
  vp: Viewport,
): void {
  if (editor.selection.size === 0) {
    editor.selectionBoxOnScreen = null;
    return;
  }
  ctx.save();
  ctx.strokeStyle = theme.selection;
  ctx.lineWidth = 1;
  // Each selected object is outlined by the rectangle it occupies, turned with it.
  for (const po of visible) {
    if (!editor.selection.has(po.obj.id) || underPickedMask(po, editor)) continue;
    // (a panel is outlined by its own shape, a slanted one too)
    const c = isPanelPo(po) ? nodesOnScreen(po).map((n) => [n.p[0], n.p[1]] as Pt) : itemCorners(po);
    if (!c.every(finite)) continue;
    ctx.beginPath();
    ctx.moveTo(c[0]![0], c[0]![1]);
    for (let i = 1; i < c.length; i++) ctx.lineTo(c[i]![0], c[i]![1]);
    ctx.closePath();
    ctx.stroke();
    if (editor.highlight?.has(po.obj.id)) {
      // Lit up: the shapes that use the colour the pointer is on.
      ctx.save();
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
  }
  // Editing nodes: the nodes are the handles; the selection's own handles would sit on top of them.
  // (choosing for a fill: what is chosen is outlined, with nothing to drag)
  const bare = editor.tool === "node" || !!editor.sourcePick;
  const sel = bare ? null : selectedFrame(visible, editor, vp);
  if (bare) editor.selectionBoxOnScreen = null;
  if (sel && sel.frame.corners.every(finite)) {
    const { frame, handle } = sel;
    // The box the handles sit on, always drawn: for one object in an axis-aligned box it is not the object's own outline.
    ctx.beginPath();
    ctx.moveTo(frame.corners[0][0], frame.corners[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(frame.corners[i]![0], frame.corners[i]![1]);
    ctx.closePath();
    ctx.stroke();
    const turnable = canRotate(visible, editor) && !frameIsSmall(frame); // (a small box only resizes)
    editor.selectionBoxOnScreen = { frame, handle, rotatable: turnable };
    ctx.fillStyle = theme.handleFill;
    ctx.lineWidth = 1.25;
    const handles: Array<[number, number]> = [...frame.corners.map((c) => [c[0], c[1]] as [number, number])];
    {
      // The middle of each side, turned box or not, when the side is long enough to hold a handle beside the corners (tools.ts resizeHandles).
      const [c0, c1, c2, c3] = frame.corners;
      if (Math.hypot(c1![0] - c0![0], c1![1] - c0![1]) >= 3 * HANDLE_SIZE_PX && Math.hypot(c3![0] - c0![0], c3![1] - c0![1]) >= 3 * HANDLE_SIZE_PX) {
        const mid = (a: readonly number[], b: readonly number[]): [number, number] => [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2];
        handles.push(mid(c0!, c1!), mid(c3!, c2!), mid(c1!, c2!), mid(c0!, c3!));
      }
    }
    editor.drawnHandles = handles;
    const cropping = editor.cropId !== null && editor.selection.size === 1 && editor.selection.has(editor.cropId);
    if (cropping) drawCropBrackets(ctx, frame.corners, theme);
    else
      for (const [x, y] of handles) {
        const h = HANDLE_SIZE_PX;
        ctx.fillRect(x - h / 2, y - h / 2, h, h);
        ctx.strokeRect(x - h / 2, y - h / 2, h, h);
      }
    if (turnable) {
      const from = rotateStemFrom(frame, handle);
      ctx.beginPath();
      ctx.moveTo(handle[0], handle[1]);
      ctx.lineTo(from[0], from[1]);
      ctx.stroke();
      ctx.beginPath();
      dot(ctx, theme, handle[0], handle[1], HANDLE_SIZE_PX / 2 + 1);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Crop mode looks unlike resizing (ADR 0118): the corners are thick L brackets and the sides short bars (not squares), the part of the picture
 * that is cut away shows faintly around the window (`drawCropGhost`), and a "Crop" tag sits above it.
 */
function drawCropBrackets(ctx: CanvasRenderingContext2D, corners: readonly (readonly number[])[], theme: SceneTheme): void {
  const [a, b, c, d] = corners as [number[], number[], number[], number[]];
  const left = Math.min(a[0]!, c[0]!), right = Math.max(a[0]!, c[0]!), top = Math.min(a[1]!, c[1]!), bottom = Math.max(a[1]!, c[1]!);
  const arm = Math.min(CROP_ARM_PX, (right - left) / 3, (bottom - top) / 3);
  if (!(arm > 2)) return;
  const mx = (left + right) / 2, my = (top + bottom) / 2;
  const path = (): void => {
    ctx.beginPath();
    for (const [x, y, dx, dy] of [[left, top, 1, 1], [right, top, -1, 1], [right, bottom, -1, -1], [left, bottom, 1, -1]] as const) {
      ctx.moveTo(x + dx * arm, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + dy * arm);
    }
    const half = arm / 2;
    ctx.moveTo(mx - half, top); ctx.lineTo(mx + half, top);
    ctx.moveTo(mx - half, bottom); ctx.lineTo(mx + half, bottom);
    ctx.moveTo(left, my - half); ctx.lineTo(left, my + half);
    ctx.moveTo(right, my - half); ctx.lineTo(right, my + half);
  };
  ctx.save();
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";
  path();
  ctx.strokeStyle = theme.handleFill;
  ctx.lineWidth = CROP_BRACKET_PX + 2;
  ctx.stroke();
  path();
  ctx.strokeStyle = theme.selection;
  ctx.lineWidth = CROP_BRACKET_PX;
  ctx.stroke();
  // The tag.
  ctx.font = LABEL_FONT;
  ctx.textBaseline = "middle";
  const text = "Crop";
  const w = ctx.measureText(text).width + 14;
  const x = left, y = top - 26; // (the turn handle is above the middle)
  ctx.fillStyle = theme.selection;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 18, 9);
  ctx.fill();
  ctx.fillStyle = theme.handleFill;
  ctx.fillText(text, x + 7, y + 9);
  ctx.restore();
  void b; void d;
}

const CROP_ARM_PX = 16;
const CROP_BRACKET_PX = 3;

/** Around the crop window: the canvas is dimmed and what the crop cuts away of the picture shows faintly (ADR 0118); drag outward to bring it back. */
export function drawCropGhost(ctx: CanvasRenderingContext2D, po: ProjectedObject, src: RasterSource | null, vp: Viewport): void {
  const o = po.obj;
  if (o.kind !== "image" || !src || o.rot) return;
  const [l, t, r, b] = po.q as unknown as [number, number, number, number];
  const crop = cropOf(o);
  const sx = (r - l) / crop.w, sy = (b - t) / crop.h;
  const x = l - crop.x * sx, y = t - crop.y * sy, w = o.pixelW * sx, h = o.pixelH * sy;
  if (![l, t, r, b].every(Number.isFinite)) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, vp.width, vp.height);
  ctx.rect(l, t, r - l, b - t);
  ctx.clip("evenodd");
  // Everything outside the window is dimmed, so the window stands out; the cut-away part of the picture shows through that dimness.
  ctx.fillStyle = "oklch(0 0 0 / 0.45)";
  ctx.fillRect(0, 0, vp.width, vp.height);
  if ([x, y, w, h].every(Number.isFinite) && w < 1e5 && h < 1e5) {
    ctx.globalAlpha = 0.55;
    // (a flipped picture: the whole source mirrored about the window's centre, as the window itself is drawn)
    ctx.translate(o.flipX ? l + r : 0, o.flipY ? t + b : 0);
    ctx.scale(o.flipX ? -1 : 1, o.flipY ? -1 : 1);
    ctx.drawImage(src.source, x, y, w, h);
  }
  ctx.restore();
}
