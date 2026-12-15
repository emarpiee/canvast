/**
 * Export (ADR 0147): what leaves the canvas as a picture of a chosen size. A target is a region of the canvas, its shape being the ratio:
 * a sheet (its own box, with what is on it), or the things picked (their box). The size is only chosen here. The picture is drawn by the
 * same code as the canvas, on a canvas of its own with the camera fitted so the region fills it, so any size is sharp and nothing of the
 * screen (zoom, panels, other objects) is in it.
 */
import type { Viewport } from "../core/camera";
import { lookAt, ZOOM_QUANTUM } from "../core/camera";
import * as D from "../core/dyadic";
import type { Frame } from "../core/frames";
import { fromLocal, normalize } from "../core/frames";
import type { WorldPoint } from "../core/camera";
import type { AssetLibrary } from "../assets/asset-library";
import type { DocumentStore } from "../doc/document-store";
import type { CanvasObject, ObjectId, PathObject } from "../doc/model";
import { drawObjects } from "../render/scene-renderer";
import type { EditorState } from "./editor-state";
import type { SceneTheme } from "../render/scene-renderer";
import { projectObject, projectedAs } from "../render/projection";
import type { ProjectedObject } from "../render/projection";
import { visibleObjects } from "../render/scene-view";
import type { FrameIndex } from "../scene/frame-index";
import { cameraIn } from "../scene/frame-index";
import { MAX_AREA, MAX_SIDE } from "./export-size";

export interface ExportTarget {
  /** A sheet (its own box) or the things picked (their box). */
  readonly kind: "sheet" | "selection";
  /** What the file is called: the sheet's name, or what was picked. */
  readonly name: string;
  readonly frame: Frame;
  readonly min: WorldPoint;
  readonly max: WorldPoint;
  /** What is drawn: the picked objects and everything on them. */
  readonly ids: ReadonlySet<ObjectId>;
  /** Width ÷ height of the box. */
  readonly ratio: number;
  /** All of it is vector paths: it can leave as an SVG too. */
  readonly vectors: readonly PathObject[] | null;
  /** One picture, whole: the pixels it has. */
  readonly original: { readonly w: number; readonly h: number } | null;
  /** Its size on the canvas, in canvas units (what 1× is for a scale). */
  readonly world?: { readonly w: number; readonly h: number };
}

/** Transparent, white, black, or any colour as `#rrggbb`. */
export type Background = "transparent" | "white" | "black" | `#${string}`;

/** The colour a background fills with (null: none). */
export const backgroundFill = (bg: Background): string | null => (bg === "transparent" ? null : bg === "white" ? "#ffffff" : bg === "black" ? "#000000" : bg);

/**
 * The target with room around it: `frac` of its box's longer side on every side, in its own frame (exact), so the picture, the SVG and the
 * PDF all leave the room with nothing else to know. Its ratio follows; a picture's own pixels no longer apply.
 */
export function paddedTarget(t: ExportTarget, frac: number): ExportTarget {
  if (!(frac > 0) || !Number.isFinite(frac)) return t;
  const w = D.sub(t.max.x, t.min.x), h = D.sub(t.max.y, t.min.y);
  const long = D.cmp(w, h) >= 0 ? w : h;
  const room = D.mul(long, D.fromNumber(frac));
  const lw = 1 + 2 * frac * Math.max(t.ratio, 1) / t.ratio, lh = 1 + 2 * frac * Math.max(t.ratio, 1);
  return { ...t, min: { x: D.sub(t.min.x, room), y: D.sub(t.min.y, room) }, max: { x: D.add(t.max.x, room), y: D.add(t.max.y, room) }, ratio: (t.ratio * lw) / lh, original: null, ...(t.world ? { world: { w: t.world.w + 2 * frac * Math.max(t.world.w, t.world.h), h: t.world.h + 2 * frac * Math.max(t.world.w, t.world.h) } } : {}) };
}

export interface RenderDeps {
  readonly doc: DocumentStore;
  readonly index: FrameIndex;
  readonly assets: AssetLibrary;
  readonly theme: SceneTheme;
  /** Draw the objects as a gesture shows them before it is committed (a texture's tile following a drag); absent: as stored. */
  readonly editor?: EditorState | null;
  /** Each object drawn as this makes it (a motif in another colour). */
  /** Where each drawing runs (a canvas that is not on the screen: its patterns are made of its own objects). */
  readonly within?: <T>(fn: () => T) => T;
  readonly swap?: ((o: CanvasObject) => CanvasObject) | null;
}

/** The camera that makes the target's box cover a canvas of `w` × `h` (to within a hundredth of a pixel), centred on it. */
export function exportCamera(t: ExportTarget, w: number, h: number): ReturnType<typeof fromLocal> {
  const lw = D.log2Abs(D.sub(t.max.x, t.min.x)), lh = D.log2Abs(D.sub(t.max.y, t.min.y));
  const level = Math.max(Math.log2(w) - lw, Math.log2(h) - lh);
  const zi = Math.floor(level);
  const zf = Math.ceil((level - zi) / ZOOM_QUANTUM) * ZOOM_QUANTUM; // (rounded up: the box covers the canvas, never leaves a line of it bare)
  const centre = { x: D.shift(D.add(t.min.x, t.max.x), -1), y: D.shift(D.add(t.min.y, t.max.y), -1) };
  // (normalized as the view is: a box far smaller than its frame, a part of a texture's copy shown large, is looked at from a frame deep enough)
  return normalize(t.frame.space, fromLocal(t.frame, lookAt(centre, zi, zf)));
}

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * One drawing of the target on `ctx` (`w` × `h` px, the camera fitted to its box). True while something is still being decoded, so the
 * drawing is not final. The one place a target is drawn: Export waits for it (`renderExport`), a texture tile (`render/texture.ts`) takes it once.
 */
export function paintExport(deps: RenderDeps, t: ExportTarget, ctx: CanvasRenderingContext2D, w: number, h: number, bg: Background, withHidden = false): boolean {
  const fc = exportCamera(t, w, h);
  const vp: Viewport = { width: w, height: h };
  ctx.clearRect(0, 0, w, h);
  if (bg !== "transparent") {
    ctx.fillStyle = backgroundFill(bg)!;
    ctx.fillRect(0, 0, w, h);
  }
  let list = visibleObjects(deps.doc, deps.index, deps.editor ?? null, fc, vp).filter((po) => t.ids.has(po.obj.id) && !po.obj.hidden);
  if (deps.editor) {
    // (the canvas shows a selection being moved see-through; a picture of it shows the objects as they will be)
    const moving = deps.editor.previewIds();
    list = list.map((po) => (moving.has(po.obj.id) ? projectedAs(po, { ...po.obj, opacity: deps.doc.get(po.obj.id)?.opacity ?? po.obj.opacity } as CanvasObject) : po));
  }
  if (withHidden) {
    // (a texture's tile may be made of objects that are hidden: they are in no index, so they are projected on their own, and put in paint order)
    const extra: ProjectedObject[] = [];
    for (const id of t.ids) {
      const o = deps.doc.get(id);
      const cam = o?.hidden && !o.isMask ? cameraIn(fc, o.frame ?? deps.doc.space.world) : null;
      const po = o && cam ? projectObject(o, cam, vp, { keepTiny: true }) : null;
      if (po) extra.push(po);
    }
    if (extra.length) list = [...list, ...extra].sort((a, b) => a.obj.z - b.obj.z);
  }
  if (deps.swap) list = list.map((po) => projectedAs(po, deps.swap!(po.obj)));
  return drawObjects(ctx, list, deps.assets, vp, 1, deps.theme);
}

/**
 * The target drawn on a new canvas of `w` × `h` px (more than the limits is refused). Pictures that are still being decoded are waited
 * for (up to about three seconds), so the file is not left with a blurry stand-in.
 */
export async function renderExport(deps: RenderDeps, t: ExportTarget, w: number, h: number, bg: Background): Promise<HTMLCanvasElement> {
  w = Math.round(w);
  h = Math.round(h);
  if (!(w >= 1 && h >= 1) || w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_AREA) throw new RangeError("that size is more than a picture can be");
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("the browser could not make a picture this size");
  // (about three seconds: a window in the background waits longer between two tries, so the time counts too)
  const within = deps.within ?? ((fn) => fn()), until = performance.now() + 5000;
  for (let i = 0; i < 60 && (i < 2 || performance.now() < until); i++) {
    if (!within(() => paintExport(deps, t, ctx, w, h, bg))) break;
    await pause(50);
  }
  return canvas;
}
