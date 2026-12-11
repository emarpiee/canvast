// What is dragged, as a picture of its own (FigCraft's drag sprite, crates/ui-egui/src/canvas/drag_sprite.rs): the things are drawn once, and
// each frame only lays that picture where they are now, over the kept picture of the view made without them. Drawn again in it at every step of
// a drag, a sheet of long texts took a tenth of a second a frame.
import type { DocumentStore } from "../doc/document-store";
import type { EditorState } from "../app/editor-state";
import type { AssetLibrary } from "../assets/asset-library";
import { isBackdrop } from "../doc/model";
import type { CanvasObject, ObjectId } from "../doc/model";
import { screenToWorld, worldToScreen, type Camera, type Viewport, type WorldPoint } from "../core/camera";
import { cameraIn, type FrameIndex } from "../scene/frame-index";
import { addFillPath } from "../render/draw-objects";
import { projectObject, shownBox, type ProjectedObject } from "../render/projection";
import { drawObjects, type SceneTheme } from "../render/scene-renderer";
import { visibleObjects, type previewChanges } from "../render/scene-view";
import type { ViewState } from "../app/view-state";

type Fc = ViewState["frameCamera"];
interface Box { minX: number; minY: number; maxX: number; maxY: number }
interface Pt { x: number; y: number }

/** What the picture is of, and where it was made. */
interface Sprite {
  /** The ids of the drag (one list for the whole of it). */
  gesture: readonly ObjectId[];
  skip: ReadonlySet<ObjectId>;
  canvas: HTMLCanvasElement;
  /** Its place on the view when made (CSS px), and its size. */
  at: Pt; w: number; h: number;
  /** A thing of it, and where that was then: where it is now says how far the picture has gone. */
  ref: ObjectId; refAt: Pt;
  /** A place of the view then: where it is now says how far the view has gone. */
  origin: WorldPoint;
  z: number; frame: number; dpr: number; revision: number;
  /** All of the things are in it, none cut off far outside the view. */
  whole: boolean;
  /** The sheets that cut it, which are not dragged. */
  clips: readonly ObjectId[];
  boxes: readonly Box[];
  /** What is drawn above it (its place then): where it meets one, that is laid over it again (`lid`); one among the dragged things: not a sprite. */
  above: readonly { box: Box; z: number; plain: boolean }[];
  minZ: number; maxZ: number;
  lid: { canvas: HTMLCanvasElement; gone: Pt } | null;
  pending: boolean;
}

/** How a frame is seen. */
export interface SpriteView { fc: Fc; cam: Camera; vp: Viewport; dpr: number; theme: SceneTheme; assets: AssetLibrary; moving: boolean }

/** Past this many dragged things, where they meet what is above them is told by the box of them all. */
const MAX_BOXES = 60;
const shifted = (b: Box, x: number, y: number): Box => ({ minX: b.minX + x, minY: b.minY + y, maxX: b.maxX + x, maxY: b.maxY + y });
const meet = (a: Box, b: Box): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
const union = (list: readonly Box[]): Box => list.reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }));

export class DragSprite {
  private now: Sprite | null = null;
  /** A drag it cannot show: drawn as before until it ends. */
  private declined: readonly ObjectId[] | null = null;
  private shown: SpriteView | null = null;
  /** The drag is over: it stays, where the things are now, until the kept picture holds them again (as FigCraft's). */
  private ending = false;
  /** How many were made (tests). */
  made = 0;

  constructor(private readonly doc: DocumentStore, private readonly index: FrameIndex, private readonly reach: (po: ProjectedObject) => number) {}

  /** A picture it drew was not ready and is now, or everything looks different: made again. */
  clear(): void {
    this.end();
  }
  ready(): void {
    if (this.now?.pending) this.now = null;
  }

  /** The things left out of the kept picture, as they are in this one; null: this drag has none. */
  sync(editor: EditorState, live: ReturnType<typeof previewChanges> | null, v: SpriteView, alone: boolean): ReadonlySet<ObjectId> | null {
    const p = editor.preview;
    this.shown = null;
    if (p.kind !== "move" || !live) {
      this.declined = null;
      if (this.ending && this.now) this.shown = v;
      else this.now = null;
      return null;
    }
    this.ending = false;
    if (this.declined === p.ids) return null;
    let s = this.now;
    if (s && ((s.gesture !== p.ids && s.gesture.join() !== p.ids.join()) || s.revision !== this.doc.revision || s.frame !== v.fc.f.id || s.dpr !== v.dpr || (s.z !== v.cam.zi + v.cam.zf && !v.moving))) s = null;
    if (s && !s.whole) {
      const go = this.place(s, editor, v);
      if (!go || Math.abs(go.x - s.at.x) > v.vp.width * 0.4 || Math.abs(go.y - s.at.y) > v.vp.height * 0.4) s = null;
    }
    s ??= this.make(editor, live, v, alone, p.ids);
    if (s && !this.over(s, editor, v)) s = null;
    this.now = s;
    if (!s) this.declined = p.ids;
    else this.shown = v;
    return s?.skip ?? null;
  }

  /** The things it shows (null: it shows nothing). */
  get holds(): ReadonlySet<ObjectId> | null {
    return this.now?.skip ?? null;
  }
  /** The drag ended, the kept picture still without the things: it stays (true) until `end`. */
  linger(): boolean {
    return (this.ending = !!this.now);
  }
  get lingers(): boolean {
    return this.ending;
  }
  end(): void {
    this.ending = false;
    this.now = null;
  }

  /** Lay it (in CSS px), in the last view `sync` said it shows in. */
  draw(ctx: CanvasRenderingContext2D, editor: EditorState): void {
    const s = this.now, v = this.shown;
    const at = s && v ? this.place(s, editor, v) : null;
    if (!s || !v || !at) return;
    const k = 2 ** (v.cam.zi + v.cam.zf - s.z), px = (n: number): number => Math.round(n * v.dpr) / v.dpr;
    ctx.save();
    for (const id of s.clips) {
      const o = this.doc.get(id), cam = o && cameraIn(v.fc, o.frame ?? this.doc.space.world);
      const po = cam && projectObject(o.kind === "path" && o.fill === null ? { ...o, fill: "#000000" } : o, cam, v.vp, { keepTiny: true });
      if (!po) return ctx.restore(); // (the sheet is out of the view)
      if (po.cover) continue;
      ctx.beginPath();
      addFillPath(ctx, po, v.vp);
      ctx.clip(po.obj.kind === "path" && po.obj.evenodd ? "evenodd" : "nonzero");
    }
    const x = k === 1 ? px(at.x) : at.x, y = k === 1 ? px(at.y) : at.y;
    ctx.drawImage(s.canvas, x, y, s.w * k, s.h * k);
    if (s.lid && k === 1) {
      const gone = this.gone(s, v);
      ctx.beginPath();
      ctx.rect(x, y, s.w, s.h);
      ctx.clip();
      ctx.drawImage(s.lid.canvas, px(gone.x - s.lid.gone.x), px(gone.y - s.lid.gone.y), s.lid.canvas.width / s.dpr, s.lid.canvas.height / s.dpr);
    }
    ctx.restore();
  }

  /** Where a thing's anchor is on the view. */
  private anchor(o: CanvasObject, v: SpriteView): Pt | null {
    const cam = cameraIn(v.fc, o.frame ?? this.doc.space.world);
    return cam ? worldToScreen(cam, v.vp, o.anchor) : null;
  }
  /** Where its top-left corner is now. */
  private place(s: Sprite, editor: EditorState, v: SpriteView): Pt | null {
    const o = this.doc.get(s.ref), m = o && editor.previewed(o), r = m && this.anchor(m, v);
    const k = 2 ** (v.cam.zi + v.cam.zf - s.z);
    return r ? { x: r.x + (s.at.x - s.refAt.x) * k, y: r.y + (s.at.y - s.refAt.y) * k } : null;
  }
  /** How far the view has gone since it was made. */
  private gone(s: Sprite, v: SpriteView): Pt {
    return worldToScreen(v.cam, v.vp, s.origin);
  }

  /** Where it has met what is drawn above it, that is laid over it again. False: what it meets lies among the dragged things, or mixes with what is under it. */
  private over(s: Sprite, editor: EditorState, v: SpriteView): boolean {
    if (!s.above.length || s.z !== v.cam.zi + v.cam.zf) return true;
    const at = this.place(s, editor, v), gone = this.gone(s, v);
    if (!at) return false;
    const dx = at.x - s.at.x - gone.x, dy = at.y - s.at.y - gone.y;
    const hit = s.above.filter((a) => s.boxes.some((b) => meet(shifted(b, dx, dy), a.box)));
    if (!hit.length) return true;
    if (hit.some((a) => a.z < s.maxZ || !a.plain)) return false;
    if (!s.lid || Math.abs(s.lid.gone.x - gone.x) > v.vp.width / 8 || Math.abs(s.lid.gone.y - gone.y) > v.vp.height / 8) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(v.vp.width * v.dpr);
      canvas.height = Math.ceil(v.vp.height * v.dpr);
      const c = canvas.getContext("2d")!;
      c.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
      const list = visibleObjects(this.doc, this.index, null, v.fc, v.vp).filter((po) => !s.skip.has(po.obj.id) && po.obj.z > s.maxZ);
      if (drawObjects(c, list, v.assets, v.vp, v.dpr, v.theme, undefined, true)) s.pending = true;
      s.lid = { canvas, gone };
    }
    return true;
  }

  /** `alone`: only when nothing but the dragged things changes (an effect is in view, which would have to be drawn again). */
  private make(editor: EditorState, live: ReturnType<typeof previewChanges>, v: SpriteView, alone: boolean, gesture: readonly ObjectId[]): Sprite | null {
    const { doc } = this, { vp, dpr, fc } = v;
    const skip = new Set<ObjectId>();
    for (const id of live.ids) {
      if (live.derived.has(id) && !live.rigid.has(id)) {
        if (alone) return null;
        continue;
      }
      const o = doc.get(id);
      if (!o || o.blend || o.isMask || o.mask || isBackdrop(o)) return null;
      skip.add(id);
    }
    // (drawn for a view twice as wide and tall, on the same middle: what comes into view as it is dragged is in it)
    const wide = { width: vp.width * 2, height: vp.height * 2 };
    const list = visibleObjects(doc, this.index, editor, fc, wide, undefined, undefined, skip).filter((po) => skip.has(po.obj.id));
    const ref = list[0] && (editor.previewed(list[0].obj) ? list[0].obj.id : null);
    const first = ref ? doc.get(gesture.find((id) => skip.has(id))!) : undefined;
    const refAt = first && this.anchor(editor.previewed(first) ?? first, v);
    if (!first || !refAt || list.some((po) => po.cover)) return null;
    let clips: string | null = null, clipIds: ObjectId[] = [];
    for (const po of list) {
      const out = (po.clip ?? []).filter((c) => !skip.has(c.obj.id)).map((c) => c.obj.id);
      if (clips !== null && clips !== out.join()) return null; // (on different sheets, each cut by its own)
      [clips, clipIds] = [out.join(), out];
      const own = po.clip?.filter((c) => skip.has(c.obj.id));
      if (own?.length) po.clip = own;
      else delete po.clip;
    }
    const boxes = list.map((po) => { const e = this.reach(po); return { minX: po.box.minX - e, minY: po.box.minY - e, maxX: po.box.maxX + e, maxY: po.box.maxY + e }; });
    const all = union(boxes);
    const x0 = Math.floor(Math.max(0, all.minX) * dpr) / dpr, y0 = Math.floor(Math.max(0, all.minY) * dpr) / dpr;
    const cw = Math.ceil((Math.min(wide.width, all.maxX) - x0) * dpr), ch = Math.ceil((Math.min(wide.height, all.maxY) - y0) * dpr);
    if (!(cw > 0 && ch > 0)) return null;
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const c = canvas.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, -x0 * dpr, -y0 * dpr);
    const pending = drawObjects(c, list, v.assets, wide, dpr, v.theme, undefined, true);
    // (from the wide view's places to the view's)
    const ox = -vp.width / 2, oy = -vp.height / 2;
    const minZ = Math.min(...list.map((po) => po.obj.z)), maxZ = Math.max(...list.map((po) => po.obj.z));
    const above = visibleObjects(doc, this.index, null, fc, wide)
      .filter((po) => !skip.has(po.obj.id) && po.obj.z > minZ && !live.derived.has(po.obj.id))
      .flatMap((po) => { const b = shownBox(po); return b ? [{ box: shifted(b, ox, oy), z: po.obj.z, plain: !isBackdrop(po.obj) && !po.obj.blend }] : []; });
    this.made++;
    return {
      gesture, skip, canvas, at: { x: x0 + ox, y: y0 + oy }, w: cw / dpr, h: ch / dpr, ref: first.id, refAt,
      origin: screenToWorld(v.cam, vp, { x: 0, y: 0 }), z: v.cam.zi + v.cam.zf, frame: fc.f.id, dpr, revision: doc.revision,
      whole: all.minX >= 0 && all.minY >= 0 && all.maxX <= wide.width && all.maxY <= wide.height,
      clips: clipIds, boxes: (boxes.length > MAX_BOXES ? [all] : boxes).map((b) => shifted(b, ox, oy)), above, minZ, maxZ, lid: null, pending,
    };
  }
}
