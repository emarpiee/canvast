// What is dragged, as a picture of its own (FigCraft's drag sprite, crates/ui-egui/src/canvas/drag_sprite.rs): the things are drawn once, and
// each frame only lays that picture where they are now, over the kept picture of the view made without them. Drawn again in it at every step of
// a drag, a sheet of long texts took a tenth of a second a frame.
import type { DocumentStore } from "../doc/document-store";
import type { EditorState } from "../app/editor-state";
import type { AssetLibrary } from "../assets/asset-library";
import { adjustsContents, isContainer } from "../doc/containers";
import { isBackdrop } from "../doc/model";
import type { CanvasObject, ObjectId } from "../doc/model";
import { screenToWorld, worldToScreen, type Camera, type Viewport, type WorldPoint } from "../core/camera";
import { cameraIn, type FrameIndex } from "../scene/frame-index";
import { addFillPath } from "../render/draw-objects";
import { projectObject, shownBox, type ProjectedObject } from "../render/projection";
import { drawObjects, type SceneTheme } from "../render/scene-renderer";
import { visibleObjects, previewChanges } from "../render/scene-view";
import type { ViewState } from "../app/view-state";

type Fc = ViewState["frameCamera"];
interface Box { minX: number; minY: number; maxX: number; maxY: number }
interface Pt { x: number; y: number }

/** What the picture is of, and where it was made. */
interface Sprite {
  /** The ids of the drag (one list for the whole of it). */
  gesture: readonly ObjectId[];
  skip: ReadonlySet<ObjectId>;
  /** The picture, in bands one under the other (CSS px down from its top). */
  bands: { canvas: HTMLCanvasElement; y: number; h: number }[];
  /** Its place on the view when made (CSS px), and its size. */
  at: Pt; w: number; h: number;
  /** A thing of it, and where that was then: where it is now says how far the picture has gone. */
  ref: ObjectId; refAt: Pt;
  /** A place of the view then: where it is now says how far the view has gone. */
  origin: WorldPoint;
  z: number; frame: number; dpr: number; revision: number;
  /** All of the things are in it, none cut off far outside the view. */
  whole: boolean;
  /** The sheets that cut it, which are not dragged (let go: those it was put on). */
  clips: readonly ObjectId[];
  boxes: readonly Box[];
  /** What is drawn above it (its place then): where it meets one, that is laid over it again (`lid`); one among the dragged things: not a sprite. */
  above: readonly { id: ObjectId; box: Box; z: number; plain: boolean }[];
  minZ: number; maxZ: number;
  lid: { canvas: HTMLCanvasElement; gone: Pt; ids: ReadonlySet<ObjectId> } | null;
  pending: boolean;
  /** Shown as a grey shape: the things themselves, from the kept picture, for when they are let go. */
  look: HTMLCanvasElement | null;
  grey: boolean;
}

/** How a frame is seen. */
export interface SpriteView { fc: Fc; cam: Camera; vp: Viewport; dpr: number; theme: SceneTheme; assets: AssetLibrary; moving: boolean }

/** A picture being drawn a band at a time: the rest of its bands. */
interface Draft { s: Sprite; cam: Camera; rest: (() => void)[] }
/** How many of the things above it are drawn over it at a time, ahead. */
const LID_STEP = 8;
/** The device rows of a band. */
const BAND_ROWS = 64;

/** Past this many dragged things, the picture is shown through the whole drag, over everything: what lies above some of them, a mask or a blend
 * among them, and what comes into view from far outside it are right once let go. Drawn at every step instead, they were a second a frame. */
export const MANY = 300;
/** Past this many dragged things, where they meet what is above them is told by the box of them all. */
const MAX_BOXES = 60;
/** The grey of the shape shown for very many dragged things (B62): the same in both themes, neither of the canvas's own. */
const STAND_IN = "#8c8c8c";
/** Past this many things on no dragged sheet, what is seen of them once let go is not looked for. */
const MAX_LOOK = 600;
/** The time a frame gives a picture drawn ahead (ms). */
const AHEAD_MS = 5;
const least = (list: readonly number[]): number => list.reduce((a, b) => Math.min(a, b), Infinity);
const flush = document.createElement("canvas").getContext("2d")!;
const shifted = (b: Box, x: number, y: number): Box => ({ minX: b.minX + x, minY: b.minY + y, maxX: b.maxX + x, maxY: b.maxY + y });
const meet = (a: Box, b: Box): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
const union = (list: readonly Box[]): Box => list.reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }));

export class DragSprite {
  private now: Sprite | null = null;
  /** A drag it cannot show: drawn as before until it ends. */
  private declined: readonly ObjectId[] | null = null;
  /** The picture of what may be dragged next, drawn ahead while the pointer rests over it (drawn as the drag begins, it held the first frame
   * up a third of a second with many words); null `s`: that cannot be shown so. */
  private early: { ids: readonly ObjectId[]; cam: Camera; revision: number; draft: Draft | null } | null = null;
  private shown: SpriteView | null = null;
  /** The drag is over: it stays, where the things are now, until the kept picture holds them again (as FigCraft's). */
  private ending = false;
  /** How many were made (tests). */
  made = 0;

  /** `standInFrom`: from this many dragged things, the picture is one grey shape of their boxes, not the things (B62, Settings). */
  constructor(private readonly doc: DocumentStore, private readonly index: FrameIndex, private readonly reach: (po: ProjectedObject) => number, private readonly standInFrom: () => number = () => Infinity,
    /** Lay what the kept pictures show of the part `box` of the view `vp` onto a canvas of that size; false: none of `ids` is in them. */
    private readonly kept: (into: CanvasRenderingContext2D, v: SpriteView, box: Box, vp: Viewport, ids: Iterable<ObjectId>) => boolean = () => false) {}

  /** A picture it drew was not ready and is now, or everything looks different: made again. */
  clear(): void {
    this.end();
    this.early = null;
  }
  ready(): void {
    if (this.now?.pending) this.now = null;
    if (this.early?.draft?.s.pending) this.early = null;
  }

  /** Draw some of the picture of what would be dragged (`ids`; null: nothing), for a few ms; true while there is more to draw. `going`: the editor as that drag begins. */
  prepare(ids: readonly ObjectId[] | null, going: () => EditorState, v: SpriteView, alone: boolean): boolean {
    if (!ids?.length || this.now) return (this.early = null), false;
    const e = this.early;
    if (!e || e.ids !== ids || e.cam !== v.cam || e.revision !== this.doc.revision || (e.draft && e.draft.s.dpr !== v.dpr)) {
      const then = going();
      const draft = this.plan(then, previewChanges(this.doc, then), v, alone, ids);
      draft?.rest.push(() => void this.over(draft.s, then, v, draft.rest)); // (what lies over it now)
      this.early = { ids, cam: v.cam, revision: this.doc.revision, draft };
      return !!this.early.draft;
    }
    if (!e.draft) return false;
    const t0 = performance.now();
    while (e.draft.rest.length && performance.now() - t0 < AHEAD_MS) e.draft.rest.shift()!();
    return e.draft.rest.length > 0;
  }

  /** The picture drawn ahead, if it is of what is dragged now, or of what it was copied from. */
  private take(ids: readonly ObjectId[], v: SpriteView, copied: EditorState["copiedFrom"]): Sprite | null {
    const e = this.early;
    this.early = null;
    if (!e?.draft || e.cam !== v.cam || e.draft.s.dpr !== v.dpr) return null;
    const s = e.draft.s, same = (of: (id: ObjectId) => ObjectId | undefined): boolean => ids.length === e.ids.length && ((all) => ids.every((id) => all.has(of(id)!)))(new Set(e.ids));
    if (e.revision === this.doc.revision && same((id) => id)) s.gesture = ids;
    else if (copied && copied.revision === this.doc.revision && e.revision === copied.was && same((id) => copied.of.get(id))) {
      // (copies lie exactly on what they were made from, over everything)
      const to = new Map([...copied.of].map(([copy, from]) => [from, copy]));
      const skip = [...s.skip].map((id) => to.get(id));
      if (!skip.every((id) => id !== undefined)) return null;
      const z = skip.map((id) => this.doc.get(id)?.z ?? 0);
      Object.assign(s, { gesture: ids, skip: new Set(skip), ref: to.get(s.ref)!, above: [], lid: null, minZ: least(z), maxZ: -least(z.map((n) => -n)), revision: this.doc.revision });
    } else return null;
    for (let draw = e.draft.rest.shift(); draw; draw = e.draft.rest.shift()) draw();
    return s;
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
    if (s && !s.whole && s.skip.size <= MANY) {
      const go = this.place(s, editor, v);
      if (!go || Math.abs(go.x - s.at.x) > v.vp.width * 0.4 || Math.abs(go.y - s.at.y) > v.vp.height * 0.4) s = null;
    }
    s ??= this.take(p.ids, v, editor.copiedFrom) ?? this.make(editor, live, v, alone, p.ids);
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
  /** It shows a grey shape, not the things. */
  get grey(): boolean {
    return !!this.now?.grey;
  }
  /** The drag ended, the kept picture still without the things: it stays (true) until `end`. */
  linger(): boolean {
    // (the grey shape was for the drag: let go, the things are seen, as the view showed them, until they are drawn)
    if (this.now?.look) (this.now.bands = [{ canvas: this.now.look, y: 0, h: this.now.h }]), (this.now.look = null);
    if (this.now) this.now.clips = this.cutBy(this.now.skip) ?? this.now.clips;
    return (this.ending = !!this.now);
  }
  /** The sheets that cut all of these things, as they are now (null: not all the same). */
  private cutBy(skip: ReadonlySet<ObjectId>): ObjectId[] | null {
    const on = new Set<ObjectId | undefined>(), out: ObjectId[] = [];
    for (const id of skip) { const up = this.doc.get(id)?.parent; if (up === undefined || !skip.has(up)) on.add(up); }
    if (on.size !== 1) return null;
    for (let o = this.doc.get([...on][0] ?? ""), n = 0; o && n < 32; o = this.doc.get(o.parent ?? ""), n++) if (isContainer(o) && o.container?.clip) out.push(o.id);
    return out;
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
    for (const b of s.bands) ctx.drawImage(b.canvas, x, y + b.y * k, s.w * k, b.h * k);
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
  private over(s: Sprite, editor: EditorState, v: SpriteView, /** (drawn ahead) the steps its drawing is put off to. */ later?: (() => void)[]): boolean {
    if (!s.above.length || s.skip.size > MANY || s.z !== v.cam.zi + v.cam.zf) return true;
    const at = this.place(s, editor, v), gone = this.gone(s, v);
    if (!at) return false;
    const dx = at.x - s.at.x - gone.x, dy = at.y - s.at.y - gone.y;
    const hit = s.above.filter((a) => s.boxes.some((b) => meet(shifted(b, dx, dy), a.box)));
    if (!hit.length) return true;
    if (hit.some((a) => a.z < s.maxZ || !a.plain)) return false;
    // (only what it meets, and has met: the whole of a full canvas took a tenth of a second as a drag began)
    const ids = hit.every((a) => s.lid?.ids.has(a.id)) ? s.lid!.ids : new Set([...(s.lid?.ids ?? []), ...hit.map((a) => a.id)]);
    if (!s.lid || ids !== s.lid.ids || Math.abs(s.lid.gone.x - gone.x) > v.vp.width / 8 || Math.abs(s.lid.gone.y - gone.y) > v.vp.height / 8) {
      const canvas = s.lid?.canvas ?? document.createElement("canvas");
      canvas.width = Math.ceil(v.vp.width * v.dpr);
      canvas.height = Math.ceil(v.vp.height * v.dpr);
      const c = canvas.getContext("2d")!;
      c.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
      const all = [...ids].some((id) => { const o = this.doc.get(id); return !!o && adjustsContents(o); }); // (drawn as one picture with what is on it)
      const list = visibleObjects(this.doc, this.index, null, v.fc, v.vp).filter((po) => !s.skip.has(po.obj.id) && po.obj.z > s.maxZ && (all || ids.has(po.obj.id)));
      const size = later && !all ? LID_STEP : Math.max(1, list.length);
      for (let i = 0; i < list.length; i += size) {
        const some = list.slice(i, i + size), draw = (): void => { if (drawObjects(c, some, v.assets, v.vp, v.dpr, v.theme, undefined, true)) s.pending = true; };
        if (later) later.push(draw);
        else draw();
      }
      s.lid = { canvas, gone, ids };
    }
    return true;
  }

  /** `alone`: only when nothing but the dragged things changes (an effect is in view, which would have to be drawn again). */
  private make(editor: EditorState, live: ReturnType<typeof previewChanges>, v: SpriteView, alone: boolean, gesture: readonly ObjectId[]): Sprite | null {
    const d = this.plan(editor, live, v, alone, gesture);
    for (const draw of d?.rest ?? []) draw();
    return d?.s ?? null;
  }
  private plan(editor: EditorState, live: ReturnType<typeof previewChanges>, v: SpriteView, alone: boolean, gesture: readonly ObjectId[]): Draft | null {
    const { doc } = this, { vp, dpr, fc } = v;
    const skip = new Set<ObjectId>(), many = live.ids.size > MANY, grey = live.ids.size >= this.standInFrom();
    for (const id of live.ids) {
      if (live.derived.has(id) && !live.rigid.has(id)) {
        if (alone) return null;
        continue;
      }
      const o = doc.get(id);
      if (!o) continue;
      if (!many && (o.blend || o.isMask || o.mask || isBackdrop(o))) return null;
      skip.add(id);
    }
    // (drawn for a view twice as wide and tall, on the same middle: what comes into view as it is dragged is in it)
    const wide = { width: vp.width * 2, height: vp.height * 2 };
    // (many: as they are in the document, found as the view's things are; each worked out as moved took a third of a second)
    const list = visibleObjects(doc, this.index, many ? null : editor, fc, wide, undefined, undefined, skip).filter((po) => skip.has(po.obj.id));
    const ref = list[0] && (editor.previewed(list[0].obj) ? list[0].obj.id : null);
    const first = ref ? doc.get(gesture.find((id) => skip.has(id))!) : undefined;
    const refAt = first && this.anchor((many ? null : editor.previewed(first)) ?? first, v);
    if (!first || !refAt || list.some((po) => po.cover)) return null;
    let clips: string | null = null, clipIds: ObjectId[] = [];
    for (const po of list) {
      const out = (po.clip ?? []).filter((c) => !skip.has(c.obj.id)).map((c) => c.obj.id);
      const differ: boolean = clips !== null && clips !== out.join();
      if (differ && !many) return null; // (on different sheets, each cut by its own)
      [clips, clipIds] = differ ? ["", []] : [out.join(), out];
      const own = po.clip?.filter((c) => skip.has(c.obj.id));
      if (own?.length) po.clip = own;
      else delete po.clip;
    }
    const boxes = list.map((po) => { const e = this.reach(po); return { minX: po.box.minX - e, minY: po.box.minY - e, maxX: po.box.maxX + e, maxY: po.box.maxY + e }; });
    const all = union(boxes);
    const x0 = Math.floor(Math.max(0, all.minX) * dpr) / dpr, y0 = Math.floor(Math.max(0, all.minY) * dpr) / dpr;
    const cw = Math.ceil((Math.min(wide.width, all.maxX) - x0) * dpr), ch = Math.ceil((Math.min(wide.height, all.maxY) - y0) * dpr);
    if (!(cw > 0 && ch > 0)) return null;
    // (from the wide view's places to the view's)
    const ox = -vp.width / 2, oy = -vp.height / 2;
    const minZ = least(list.map((po) => po.obj.z)), maxZ = -least(list.map((po) => -po.obj.z));
    const above = many ? [] : visibleObjects(doc, this.index, null, fc, wide)
      .filter((po) => !skip.has(po.obj.id) && po.obj.z > minZ && !live.derived.has(po.obj.id))
      .flatMap((po) => { const b = shownBox(po); return b ? [{ id: po.obj.id, box: shifted(b, ox, oy), z: po.obj.z, plain: !isBackdrop(po.obj) && !po.obj.blend }] : []; });
    this.made++;
    const s: Sprite = {
      gesture, skip, bands: [], at: { x: x0 + ox, y: y0 + oy }, w: cw / dpr, h: ch / dpr, ref: first.id, refAt,
      origin: screenToWorld(v.cam, vp, { x: 0, y: 0 }), z: v.cam.zi + v.cam.zf, frame: fc.f.id, dpr, revision: doc.revision,
      whole: all.minX >= 0 && all.minY >= 0 && all.maxX <= wide.width && all.maxY <= wide.height,
      clips: clipIds, boxes: (boxes.length > MAX_BOXES ? [all] : boxes).map((b) => shifted(b, ox, oy)), above, minZ, maxZ, lid: null, pending: false, look: null, grey,
    };
    // (a sheet drawn as one picture with what is on it is never cut between bands)
    const rows = list.some((po) => adjustsContents(po.obj)) ? ch : many ? BAND_ROWS * 4 : BAND_ROWS;
    const rest: (() => void)[] = [];
    if (grey) {
      // (copies lie exactly on what they were made from, which is what the kept picture holds)
      const copied = editor.copiedFrom?.revision === doc.revision ? editor.copiedFrom.of : null, of = (id: ObjectId): ObjectId => copied?.get(id) ?? id;
      const tops = new Set(list.filter((po) => po.obj.parent === undefined || !skip.has(po.obj.parent)).map((po) => po.obj.id));
      const look = document.createElement("canvas"), c = (look.width = cw, look.height = ch, look.getContext("2d")!);
      c.setTransform(dpr, 0, 0, dpr, -x0 * dpr, -y0 * dpr);
      c.beginPath();
      for (const [i, po] of list.entries()) if (tops.has(po.obj.id)) { const b = boxes[i]!; c.rect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY); }
      c.clip();
      if (tops.size <= MAX_LOOK && this.kept(c, v, { minX: x0, minY: y0, maxX: x0 + cw / dpr, maxY: y0 + ch / dpr }, wide, [...tops].map(of))) s.look = look;
    }
    for (let top = 0; top < ch; top += rows) rest.push(() => {
      const canvas = document.createElement("canvas"), tall = Math.min(rows, ch - top);
      canvas.width = cw;
      canvas.height = tall;
      const c = canvas.getContext("2d")!;
      c.setTransform(dpr, 0, 0, dpr, -x0 * dpr, -y0 * dpr - top);
      const area = { minX: x0, minY: y0 + top / dpr, maxX: x0 + cw / dpr, maxY: y0 + (top + tall) / dpr };
      if (grey) {
        // (one grey rectangle: the box round all they show, a sheet's cut kept, so what is hidden stays hidden; drawing tens of thousands held
        // a grab up half a second)
        const r = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
        for (const po of list) {
          let { minX, minY, maxX, maxY } = po.box;
          for (const k of po.clip ?? []) ({ minX, minY, maxX, maxY } = { minX: Math.max(minX, k.box.minX), minY: Math.max(minY, k.box.minY), maxX: Math.min(maxX, k.box.maxX), maxY: Math.min(maxY, k.box.maxY) });
          if (maxX <= minX || maxY <= minY) continue;
          r.minX = Math.min(r.minX, minX); r.minY = Math.min(r.minY, minY); r.maxX = Math.max(r.maxX, maxX); r.maxY = Math.max(r.maxY, maxY);
        }
        c.beginPath();
        if (r.maxX > r.minX && meet(r, area)) c.rect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
        c.fillStyle = STAND_IN;
        c.fill();
      } else {
        const here = tall === ch ? list : list.filter((_po, i) => meet(boxes[i]!, area));
        if (here.length && drawObjects(c, here, v.assets, wide, dpr, v.theme, undefined, true, area)) s.pending = true;
      }
      // (drawn now, not all at once when the picture is first laid)
      flush.drawImage(canvas, 0, 0, 1, 1, 0, 0, 1, 1);
      s.bands.push({ canvas, y: top / dpr, h: tall / dpr });
    });
    return { s, cam: v.cam, rest };
  }
}
