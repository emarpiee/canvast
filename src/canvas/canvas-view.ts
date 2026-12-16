// The canvas engine (ADR 0009, 0010, 0028, 0047): the spatial index of a document, its kept picture and density preview, the drawing of a frame
// and the frame loop. Made once for each view of a canvas: the main view, and a pinned one (Pins). Moved out of app/main.ts as it was.
import { comicHandles } from "../interaction/comic-handles";
import { isComicPage, selectedComicPage } from "../app/comic";
import { ViewState } from "../app/view-state";
import { isBackdrop, localBounds, rasterKey } from "../doc/model";
import type { CanvasObject, ImageObject, ObjectId, TextObject } from "../doc/model";
import { serializeCamera, fitRect, worldToScreen, type ScreenPoint, type WorldPoint } from "../core/camera";
import { drawAgentPointer } from "../render/agent-mark";
import type { PathObject } from "../doc/model";
import { FrameStats } from "../app/frame-stats";
import type { FrameBreakdown } from "../app/frame-stats";
import { EditorState, selectionKey } from "../app/editor-state";
import { renderFrame } from "../render/canvas2d-renderer";
import type { Theme } from "../render/canvas2d-renderer";
import { batchRuns, drawObjects, drawOverlays, drawCropGhost } from "../render/scene-renderer";
import { lettersDrawn } from "../render/draw-text";
import { strokeLineWidth } from "../render/draw-objects";
import type { ProjectedObject } from "../render/projection";
import { coverObject, exactX, exactY, projectionFor, projectObject, projectedAs } from "../render/projection";
import { RetainedView, type Parts } from "../render/retained";
import { DragSprite, MANY } from "./drag-sprite";
import { adjustReach, dropKeptLayers } from "../render/adjust-shape";
import { DensityLayer } from "../render/density";
import type { SceneTheme, WholeGroup } from "../render/scene-renderer";
import { hiddenInView, previewChanges, visibleObjects } from "../render/scene-view";
import { sourceIds, texturesOf } from "../doc/texture";
import { dimHits, revealHits, type RevealWhy } from "../interaction/reveal";
import { LANDMARKS } from "../scene/landmarks";
import { DocumentStore } from "../doc/document-store";
import { syncIndex } from "../scene/spatial-index";
import { FrameIndex, cameraIn, isCoarse, worldBackdrop } from "../scene/frame-index";
import type { Frame } from "../core/frames";
import { fromLocal, localCamera, normalize } from "../core/frames";
import * as D from "../core/dyadic";
import { cmp, ZERO, type Dyadic } from "../core/dyadic";
import { worldBounds } from "../doc/edit-ops";
import { AssetLibrary } from "../assets/asset-library";
import { be } from "../doc/plural";
import { labelOf } from "../ui/layers-panel";
import { layoutHandles } from "../interaction/layout-handles";
import { adjustsContents, descendantsOf, isContainer } from "../doc/containers";
import { isInside } from "../doc/groups";
import { hasShadow, needsNeighbours, reachFraction } from "../doc/adjust";
import { AssetNames } from "../app/asset-names";
import { isLabelled, itemLabels, labelCandidates } from "../render/item-label";
import { drawReveal, drawRevealBox, drawRevealOutlines, revealWords } from "../render/reveal";
import type { ItemLabel } from "../render/item-label";
import { SettingsStore } from "../settings/settings";

/** Isolate selection: how much of the rest the veil of the paper hides. */
const ISOLATE_VEIL = 0.85;

/** A row of the list a click over the selection's box opens (main.ts `choicesAt`). */
export interface Choice { /** The row's own key: a group's id, else its thing's. */ key?: string; /** How deep under a group of the selection (0: the selection's own items). */ depth?: number; ids: ObjectId[]; enter: string[]; label: string; icon: string; why?: RevealWhy; from: "here" | "selection"; sep?: boolean }

export interface CanvasViewDeps {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  doc: DocumentStore;
  view: ViewState;
  stats: FrameStats;
  editor(): EditorState;
  settings(): SettingsStore;
  assets(): AssetLibrary;
  assetNames(): AssetNames;
  theme(): Theme & SceneTheme;
  dpr(): number;
  /** The rows of the list a click over the selection's box opens (the reveal list). */
  choicesAt(at: ScreenPoint): Choice[];
  hintRefresh(): void;
  /** The view is shown (another view covering it: nothing is drawn, the frame waiters still go on). */
  shown(): boolean;
  /** A frame was drawn, in this many ms. */
  drawn(ms: number): void;
  /** Which canvas it shows. */
  canvasId?(): string | null;
}

export function createCanvasView(d: CanvasViewDeps) {
  const { canvas, ctx, doc, view, stats } = d;
  void canvas;
  // The spatial index mirrors the document incrementally (changed ids only).
  const index = new FrameIndex(() => doc.space);
  /** How many builds of the index in slices have ended: what was found in it before may be short of things. */
  let indexed = 0;
  const indexSync = syncIndex(doc, index, {
    budgetMs: 24, // (nothing is worth drawing until it is done: more of each frame than a still view's)
    onProgress: (done, total) => {
      const editor = d.editor();
      if (done >= total) {
        editor.progressDone.add("index");
        // (pictures drawn from a part of the index held a part of the things, and stayed)
        indexed++;
        dropKept(null, true);
      }
      editor.message = done < total ? `Indexing ${total.toLocaleString()} objects… ${Math.round((100 * done) / total)}%` : "";
      editor.changed();
      invalidate();
    },
  });
  // The canvas's things are drawn into a kept picture of the view (FigCraft's retained rendering).
  const retained = new RetainedView<typeof view.frameCamera>();
  /** Extra CSS px round an object's box for antialiasing, line width and adjustments. */
  // (a picture's outline lies past its box, all of it when outside the edge: a shape's is in its box)
  const reach = (po: ProjectedObject): number => (po.obj.kind === "stroke" ? strokeLineWidth(po) / 2 + 2 : po.obj.kind === "image" && po.obj.stroke !== undefined && !po.cover ? (po.obj.width ?? 0) * po.proj.ppu + 2 : 2) + adjustReach(po);
  /** What is being dragged, as a picture of its own over the kept one. */
  const sprite = new DragSprite(doc, index, reach, () => d.settings().get("drag.standInFrom"), (into, v, box, vp, ids) => retained.lay(into, v.fc.f.id, v.cam, box, vp, v.dpr, ids));
  /** The things `what` look different from now on (null: all of it). Where each is now is asked of the document, with the preview going on. */
  const dropKept = (what: Iterable<string> | null, renewed = false): void => {
    const fc = view.frameCamera, vp = view.viewport, editor = d.editor();
    const live = editor.preview.kind === "none" ? null : previewChanges(doc, editor);
    retained.changed(what, (id) => {
      const base = doc.get(id);
      const o = base && live?.ids.has(id) ? (live.derived.get(id) ?? editor.previewed(base)) : base;
      if (!o || o.hidden) return null;
      if (isCoarse(fc, o.frame ?? doc.space.world)) return { minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 };
      const oc = cameraIn(fc, o.frame ?? doc.space.world);
      const po = oc && projectObject(o, oc, vp, { keepTiny: true });
      if (!po) return null;
      const e = reach(po);
      return { minX: po.box.minX - e, minY: po.box.minY - e, maxX: po.box.maxX + e, maxY: po.box.maxY + e };
    }, view.camera, vp, (id) => doc.get(id)?.parent, renewed);
  };
  /** The kept picture, for what is outside it: `enabled` off draws the view directly (the picture check of the tests). */
  const picture = {
    enabled: true,
    /** Everything looks different (the theme, a font, hidden things shown or not): nothing kept of it is laid again, not even soft (a capture must
     * never hold a hidden picture), and the next frame draws it whole. */
    clear: (): void => {
      dropKeptLayers();
      retained.clear();
      sprite.clear();
      left.clear();
      invalidate();
    },
    /** These things do. */
    changed: (ids: Iterable<string>): void => {
      // (copies right on what they were made from, about to be dragged: nothing looks different)
      if (d.editor().copying) return;
      // (what was dragged, let go: its own picture stays over the kept one until that holds it again, drawn over the next frames)
      const held = spriteOn ? sprite.holds : null;
      if (!held) return dropKept(ids);
      const all = [...ids], rest = all.filter((id) => !held.has(id));
      if (rest.length === all.length || !sprite.linger()) return dropKept(all);
      lingerSince = retained.made;
      dropKept(all.filter((id) => held.has(id)), true);
      if (rest.length) dropKept(rest);
    },
    /** A picture that was not ready when drawn is now. */
    ready: (): void => (sprite.ready(), retained.refresh()),
  };
  /**
   * A big canvas just opened (its index built in slices): nothing of it is shown until its first picture is whole, or it was seen in pieces.
   * Until then, the canvas as it was when last left, if it opens on the same view (the last few canvases left); else the paper.
   */
  let holding = false, shows: { space: unknown; id: string } | null = null;
  const left = new Map<string, { image: HTMLCanvasElement; at: string }>(), LEFT_MOST = 3;
  const viewKey = (): string => JSON.stringify([serializeCamera(view.worldCamera()), view.viewport.width, view.viewport.height, d.dpr()]);
  doc.subscribe((_source, changed) => {
    if (changed) return;
    // (the view and its picture are still those of the canvas left; a small one is drawn at once when opened)
    if (shows && !holding && retained.used && retained.count > 2000) {
      const image = document.createElement("canvas");
      (image.width = base.width), (image.height = base.height);
      image.getContext("2d")!.drawImage(base, 0, 0);
      left.delete(shows.id);
      left.set(shows.id, { image, at: viewKey() });
      if (left.size > LEFT_MOST) left.delete(left.keys().next().value!);
    }
    shows = null;
    holding = indexSync.building();
  });
  const layLeft = (into: CanvasRenderingContext2D): void => {
    const was = shows && left.get(shows.id);
    if (!was || was.at !== viewKey()) return;
    into.save();
    into.setTransform(1, 0, 0, 1, 0, 0);
    into.drawImage(was.image, 0, 0);
    into.restore();
  };
  /** The preview the kept picture shows, and what it changes. */
  let keptPreview: { of: EditorState["preview"]; ids: ReadonlySet<string>; /** Those left out of it: shown by the drag's own picture. */ out: ReadonlySet<string> | null } = { of: { kind: "none" }, ids: new Set(), out: null };
  /** Where the canvas's things lie (in the world frame, those on no sheet): grown as things are added or moved, for the picture of it all. */
  const lo = (a: Dyadic, b: Dyadic): Dyadic => (cmp(a, b) < 0 ? a : b), hi = (a: Dyadic, b: Dyadic): Dyadic => (cmp(a, b) > 0 ? a : b);
  let content: { min: WorldPoint; max: WorldPoint } | null = null;
  doc.subscribe((_source, changed) => {
    if (!changed) content = null;
    const list = changed ? [...changed].map((id) => doc.get(id)) : doc.all();
    for (const o of list) {
      if (!o || o.hidden || o.parent !== undefined || (o.frame ?? doc.space.world) !== doc.space.world) continue;
      const b = worldBounds(o);
      content = content ? { min: { x: lo(content.min.x, b.min.x), y: lo(content.min.y, b.min.y) }, max: { x: hi(content.max.x, b.max.x), y: hi(content.max.y, b.max.y) } } : b;
    }
  });
  // Content too small to draw individually is shown as a density preview (ADR 0010).
  const density = new DensityLayer();
  /** Which objects are sheets (kept up to date from the changes), and the names drawn above them as last painted. */
  const labelIds = new Set<string>(); // the items that can carry a name above them (item-label.ts)
  let labels: ItemLabel[] = [];
  doc.subscribe((_source, changed) => {
    if (!changed) {
      labelIds.clear();
      for (const o of doc.all()) if (isLabelled(o)) labelIds.add(o.id);
    } else for (const id of changed) {
      const o = doc.get(id);
      if (o && isLabelled(o)) labelIds.add(id);
      else labelIds.delete(id);
    }
  });
  // Shapes filled with objects of the canvas (ADR 0154) look different when those objects change.
  const objectsUsers = new Map<string, readonly string[]>();
  const sourcesOf = (o: CanvasObject | undefined): readonly string[] | null => { const ids = texturesOf(o).flatMap(sourceIds); return ids.length ? ids : null; };
  doc.subscribe((_source, changed) => {
    if (!changed) {
      objectsUsers.clear();
      for (const o of doc.all()) if (sourcesOf(o)) objectsUsers.set(o.id, sourcesOf(o)!);
    } else for (const id of changed) {
      const ids = sourcesOf(doc.get(id));
      if (ids) objectsUsers.set(id, ids);
      else objectsUsers.delete(id);
    }
  });
  /** The sheet each thing was on before the last change. */
  const onSheet = new Map<string, string>();
  /**
   * The shapes whose objects fill shows any of `ids`, as a source or on a sheet that is one (an objects fill of an objects fill too, down the
   * chain; a cycle ends because an id is added once).
   */
  const fillUsersOf = (ids: ReadonlySet<string>): string[] => {
    if (!objectsUsers.size) return [];
    const hit = new Set<string>(), users = new Set<string>();
    const add = (id: string | undefined): void => {
      if (id === undefined || hit.has(id)) return;
      hit.add(id);
      add(doc.get(id)?.parent);
      add(onSheet.get(id)); // (the sheet it was on: one deleted, or taken off it)
    };
    for (const id of ids) add(id);
    for (let grew = true; grew; ) {
      grew = false;
      for (const [id, src] of objectsUsers) if (!users.has(id) && src.some((i) => hit.has(i))) (users.add(id), add(id), (grew = true));
    }
    return [...users].filter((id) => !ids.has(id));
  };
  doc.subscribe((_source, changed) => {
    // What a sheet holds is cut by it: when a sheet changes, so does the look of everything on it (ADR 0108).
    const sheets = changed ? [...changed].filter((id) => isContainer(doc.get(id))) : [];
    const more = changed ? fillUsersOf(changed) : [];
    // (only those: everything dropped, a board nudged by a click drew the whole canvas again in one frame, and a zoom just after showed bare paper)
    if (sheets.length) more.push(...descendantsOf(doc.all(), new Set(sheets)));
    if (changed) picture.changed(new Set([...changed, ...more]));
    else dropKeptLayers(), retained.clear(), sprite.clear(), invalidate(); // (another canvas: what the last ones looked like is kept, `left`)
    if (!changed) onSheet.clear();
    for (const id of changed ?? [...doc.all()].map((o) => o.id)) {
      const parent = doc.get(id)?.parent;
      if (parent !== undefined) onSheet.set(id, parent);
      else onSheet.delete(id);
    }
  });
  // Objects whose look needs what lies round or under them: a blend mode (ADR 0047), which draws the view directly, as the kept picture holds
  // paint without its backdrop; a blur, sharpen, grain or shadow, whose reach a strip or band takes in.
  const needsDirect = (o: CanvasObject | undefined): boolean => !!o && (!!o.blend || (o.kind !== "image" && needsNeighbours(o.adjust)) || hasShadow(o.adjust));
  /** Whether all that a thing's blend mode mixes with is on a sheet it is cut by, which hides the paper wholly. */
  const onSolidSheet = (o: CanvasObject): boolean => {
    for (let p = o.parent === undefined ? undefined : doc.get(o.parent), n = 0; p && n < 32; p = p.parent === undefined ? undefined : doc.get(p.parent), n++) {
      if (isContainer(p) && p.container.clip && !p.container.mask && p.opacity === 1 && !p.blend && !p.mask && typeof p.fill === "string" && /^#[0-9a-f]{6}(ff)?$/i.test(p.fill)) return true;
    }
    return false;
  };
  /** How far (CSS px) a band or strip of the kept picture looks past itself for effects that spread into it, at most; and past how many
   * objects with effects in view it stops looking and takes the most. */
  /**
   * The canvas's sheets and loose things, each to be kept as a picture of its own (`Parts`): only on a canvas with many effects, the ones that take
   * long to draw. The bigger a thing's drawing, the sharper its picture, within a budget for them all (about 170 MB).
   */
  const PARTS_FROM = 24, PARTS_MOST = 400, PARTS_PX = 42_000_000;
  interface Placed { id: string; sig: string; min: WorldPoint; max: WorldPoint; size: { width: number; height: number } }
  let placedAt = -1, placed: Placed[] | null = null;
  const placeParts = (): Placed[] | null => {
    if (blended.size < PARTS_FROM) return null;
    if (placedAt === doc.revision) return placed;
    (placedAt = doc.revision), (placed = null);
    const tops: CanvasObject[] = [], many = new Map<string, number>(), all = doc.ordered();
    for (const o of all) if (!o.hidden && !o.isMask && (o.parent === undefined || !doc.get(o.parent))) tops.push(o);
    if (!tops.length || tops.length > PARTS_MOST) return null;
    for (const o of all) { let p = o; for (let k = 0; p.parent !== undefined && k < 32; k++) { const up = doc.get(p.parent); if (!up) break; p = up; } many.set(p.id, (many.get(p.id) ?? 0) + (o.adjust ? 25 : 1)); }
    const boxes: { o: CanvasObject; min: WorldPoint; max: WorldPoint; w: number; h: number; long: number }[] = [];
    for (const o of tops) {
      // (one whose things reach past it, or in another frame of the canvas, has no box of its own to frame: then none are kept so)
      if ((o.frame ?? doc.space.world) !== doc.space.world || isBackdrop(o) || (isContainer(o) && !o.container?.clip)) return null;
      const b = worldBounds(o), w = D.toNumber(D.sub(b.max.x, b.min.x)), h = D.toNumber(D.sub(b.max.y, b.min.y));
      if (!(w > 0 || h > 0) || !Number.isFinite(w) || !Number.isFinite(h)) return null;
      // (what it draws past its box: its effects, its outline)
      const side = Math.max(w, h), m = side * (0.01 + reachFraction(o.adjust, false)) + ("width" in o && typeof o.width === "number" && "stroke" in o ? Math.abs(D.toNumber(D.shift(D.fromNumber(o.width), o.unit))) : 0) + (o.kind === "stroke" ? Math.abs(D.toNumber(D.shift(D.fromNumber(o.width), o.unit))) : 0);
      const M = D.fromNumber(m), n = many.get(o.id) ?? 1, long = n > 400 ? 2048 : n > 20 ? 1024 : 512;
      const min = { x: D.sub(b.min.x, M), y: D.sub(b.min.y, M) }, max = { x: D.add(b.max.x, M), y: D.add(b.max.y, M) };
      boxes.push({ o, min, max, w: w + 2 * m, h: h + 2 * m, long });
    }
    // (over the budget, as with a few copies of a full canvas: all of them half as sharp, and half again)
    for (let less = 1; less <= 4; less *= 2) {
      const out = boxes.map(({ o, min, max, w, h, long }): Placed => {
        const k = long / less / Math.max(w, h);
        return { id: o.id, sig: [w, h, D.toNumber(min.x), D.toNumber(min.y)].join(), min, max, size: { width: Math.max(16, Math.ceil(w * k)), height: Math.max(16, Math.ceil(h * k)) } };
      });
      if (out.reduce((n, p) => n + p.size.width * p.size.height, 0) <= PARTS_PX) return (placed = out);
    }
    return null;
  };
  const partsOf = (fc: typeof view.frameCamera, vp: typeof view.viewport, strips: boolean): Parts<typeof view.frameCamera> | null => {
    const list = picture.enabled ? placeParts() : null;
    if (!list) return null;
    const c = cameraIn(fc, doc.space.world);
    return { strips, list: list.map((p) => ({
      id: p.id, sig: p.sig, size: p.size,
      rect: () => { if (!c) return null; const a = worldToScreen(c, vp, p.min), b = worldToScreen(c, vp, p.max); return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y }; },
      at: () => {
        const fc2 = normalize(fc.f.space, fromLocal(doc.space.world, fitRect(p.min, p.max, p.size, 1, 0)));
        if (fc2.f === fc.f) return { view: fc2, cam: localCamera(fc2) };
        const cam2 = cameraIn(fc2, fc.f);
        return cam2 ? { view: fc2, cam: cam2 } : null;
      },
    })) };
  };
  /**
   * The sheets with effects drawn as one picture whose picture may be kept: nothing but plain strokes and shapes on them, all inside their box
   * (so the blur is as wide as ever: a share of that box). Looked at again only for one whose things changed. `rev`: never the same for two states.
   */
  interface KeptGroup { readonly group: CanvasObject; readonly on: readonly CanvasObject[]; readonly ids: ReadonlySet<string>; readonly fits: boolean; readonly rev: number; /** The zoom its picture was too large at. */ bigAt: number }
  let groupsAt = -1, groupRev = 0, groupInfo = new Map<string, KeptGroup>();
  const keptGroups = (): ReadonlyMap<string, KeptGroup> => {
    if (groupsAt === doc.revision) return groupInfo;
    groupsAt = doc.revision;
    const all = doc.ordered(), on = new Map<string, CanvasObject[]>(), held = new Set<string>(), was = groupInfo;
    groupInfo = new Map();
    for (const o of all) if (isContainer(o) && adjustsContents(o) && o.fill === null && o.stroke === null && !o.mask && !o.rot) on.set(o.id, []);
    if (!on.size) return groupInfo;
    for (const o of all) {
      if (o.parent !== undefined) on.get(o.parent)?.push(o);
      if (o.attachmentTargetId !== null) held.add(o.attachmentTargetId);
    }
    for (const [id, things] of on) {
      const group = doc.get(id)!, old = was.get(id);
      const same = old && old.group === group && old.on.length === things.length && things.every((o, k) => o === old.on[k] && !held.has(o.id)) && !held.has(id);
      const fits = same ? old.fits : things.length > 0 && things.length <= 4000 && !held.has(id) && things.every((o) => !held.has(o.id) && plainThing(o)) && allInside(group, things);
      groupInfo.set(id, same ? old : { group, on: things, ids: new Set(things.map((o) => o.id)), fits, rev: ++groupRev, bigAt: NaN });
    }
    return groupInfo;
  };
  const plainThing = (o: CanvasObject): boolean => {
    const colour = (p: unknown): boolean => p === null || p === undefined || typeof p === "string";
    return !o.hidden && !o.adjust && !o.mask && !o.isMask && !o.blend && !isContainer(o) && (o.kind === "stroke" || (o.kind === "path" && !o.along && !o.grain && !o.net && colour(o.fill) && colour(o.stroke)));
  };
  /** Whether every box lies in the group's, give or take a three-hundredth of it (at one zoom, whatever the view's is). */
  const allInside = (g: CanvasObject, things: readonly CanvasObject[]): boolean => {
    const cam = { center: g.anchor, zi: -g.unit, zf: 0, pz: 0 }, at0 = { width: 0, height: 0 };
    const boxOf = (o: CanvasObject): { x0: number; y0: number; x1: number; y1: number } => {
      const p = projectionFor(cam, at0, o.anchor, o.unit), b = localBounds(o);
      return { x0: exactX(p, b.minX), y0: exactY(p, b.minY), x1: exactX(p, b.maxX), y1: exactY(p, b.maxY) };
    };
    const b = boxOf(g), e = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 300;
    return things.every((o) => { const k = o.frame === g.frame ? boxOf(o) : null; return !!k && k.x0 >= b.x0 - e && k.y0 >= b.y0 - e && k.x1 <= b.x1 + e && k.y1 <= b.y1 + e; });
  };
  const MAX_EFFECT_REACH = 256, MAX_EFFECTS_LOOKED = 64;
  /** The objects drawn on their own while an adjustment shape is in view and the view is drawn directly (ADR 0188). */
  let objectsLayer: HTMLCanvasElement | null = null;
  const blended = new Set<string>();
  doc.subscribe((_source, changed) => {
    if (changed === null) {
      blended.clear();
      for (const o of doc.all()) if (needsDirect(o)) blended.add(o.id);
      return;
    }
    for (const id of changed) {
      if (needsDirect(doc.get(id))) blended.add(id);
      else blended.delete(id);
    }
  });

  // Masks in the document: a selected one is drawn see-through in the picture (scene-view), so the selected masks are part of what the picture shows.
  const masks = new Set<string>();
  doc.subscribe((_source, changed) => {
    if (changed === null) {
      masks.clear();
      for (const o of doc.all()) if (o.isMask) masks.add(o.id);
      return;
    }
    for (const id of changed) {
      if (doc.get(id)?.isMask) masks.add(id);
      else masks.delete(id);
    }
  });

  // The kept picture (as FigCraft keeps its last render: crates/render/src/retained.rs): the canvas's things drawn once, then laid on the canvas each
  // frame with the overlays (hover, selection, handles, names) drawn over it. Hovering or selecting draws the overlays only, never the things again.
  const base = document.createElement("canvas");
  const baseCtx = base.getContext("2d")!;
  /** What the kept picture was drawn from; null: draw it again. */
  let baseKey: unknown[] | null = null;
  let scheduled = false;
  /** How long the view rests after a pan or zoom before the hover outline shows again (ms). */
  const HOVER_REST_MS = 150;
  let frameWaiters: Array<() => void> = [];

  /** Draw again, the things too: anything outside the overlays may have changed (the document, the view, pictures decoded, settings…). */
  /** Something asked for the overlays again since they were drawn (not a frame that only goes on with the kept picture); with very many things
   * selected they are kept as a picture, or their outlines, drawn on each of those frames, took the time the picture needed. */
  let overlaysOld = true, overlaysKept: HTMLCanvasElement | null = null;
  const invalidate = (): void => {
    baseKey = null;
    invalidateOverlays();
  };
  /** Draw the overlays again over the kept picture (the picture is drawn again only if what it shows changed: see `baseKey` in renderNow). */
  const invalidateOverlays = (): void => {
    overlaysOld = true;
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(draw);
  };

  // (the hover outline waits while the view pans or zooms, so the picture moves clean; cameras are replaced, never changed, on a move)
  let lastCam: unknown = null, movedAt = -Infinity, hoverTimer: ReturnType<typeof setTimeout> | null = null;
  /** The selected things as last projected, and what they were projected for. */
  let groupCache: { key: string; of: (o: CanvasObject) => { id: string; name: string } | null } | null = null;
  let selCache: { key: unknown[]; list: ProjectedObject[] } | null = null;
  /** The things whose names are shown, likewise. */
  let nameCache: { key: unknown[]; list: ProjectedObject[] } | null = null;
  /** The frame of the canvas the kept picture was last drawn in (its pictures are carried into the next one the view moves into). */
  let keptFrame: Frame | null = null;
  /** What is dragged is laid on the frame from its own picture. */
  let spriteOn = false;
  /** How often the kept picture had been made anew when a drag ended. */
  let lingerSince = -1;
  /** An effect was in view at the last frame drawn. */
  let effectsShown = false;
  /** What a drag of the selection moves: it, and what is on its sheets (one list until either changes). */
  let dragged: { key: string; ids: string[] } | null = null;
  const dragIds = (editor: EditorState): readonly string[] => {
    const key = `${doc.revision}:${selectionKey(editor.selection)}`;
    if (dragged?.key !== key) {
      const picked = [...editor.selection].filter((id) => doc.get(id));
      dragged = { key, ids: [...new Set([...picked, ...descendantsOf(doc.all(), new Set(picked.filter((id) => isContainer(doc.get(id)))))])] };
    }
    return dragged.ids;
  };
  /** The outlines, names and handles of many things dragged, drawn once for a view twice as wide and tall. */
  let slide: { key: unknown[]; canvas: HTMLCanvasElement; ref: string; refAt: ScreenPoint; box: EditorState["selectionBoxOnScreen"]; /** The names of the rest. */ names: ItemLabel[] } | null = null;
  const makeSlide = (key: unknown[], editor: EditorState, ids: readonly string[], fc: typeof view.frameCamera, vp: typeof view.viewport, dpr: number, theme: Theme & SceneTheme, show: "all" | "picked" | "off", fileName: (h: string) => string | undefined, groupOf: (o: CanvasObject) => { id: string; name: string } | null): NonNullable<typeof slide> => {
    const wide = { width: vp.width * 2, height: vp.height * 2 }, picked = editor.selection, none = new Set<string>();
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(wide.width * dpr);
    canvas.height = Math.ceil(wide.height * dpr);
    const c = canvas.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const list = visibleObjects(doc, index, null, fc, wide, undefined, undefined, picked).filter((po) => picked.has(po.obj.id));
    // (as they were before the drag: nothing of it, a guide or a number, is drawn with them)
    const then = Object.create(editor, { preview: { value: { kind: "none" } }, guides: { value: null }, handleLabel: { value: null }, selectionBoxOnScreen: { value: null, writable: true }, drawnHandles: { value: [], writable: true } }) as EditorState;
    drawOverlays(c, list, then, fc, wide, theme, [], itemLabels(list, picked, wide, fileName, show, groupOf));
    const ref = ids[0]!, o = doc.get(ref)!, oc = cameraIn(fc, o.frame ?? doc.space.world);
    const rest = show === "all" ? labelCandidates(labelIds, (id) => doc.get(id), none, show) : none;
    for (const id of picked) rest.delete(id);
    return { key, canvas, ref, refAt: oc ? worldToScreen(oc, vp, o.anchor) : { x: 0, y: 0 }, box: then.selectionBoxOnScreen, names: rest.size ? itemLabels(visibleObjects(doc, index, null, fc, vp, undefined, undefined, rest), none, vp, fileName, show) : [] };
  };
  let backdrop: ({ f: Frame } & ReturnType<typeof worldBackdrop>) | null = null;
  /** Where the AI agent's pointer was last drawn (its next move glides from there). */
  let agentPointerAt: { x: number; y: number } | null = null;
  /** The canvas's things (the paper, the dots of what is too small, the things) onto `into`: the kept picture, or a screenshot. */
  const drawScene = (into: CanvasRenderingContext2D, editor: EditorState, settings: SettingsStore, assets: AssetLibrary, theme: Theme & SceneTheme, dpr: number, cam: typeof view.camera, fc: typeof view.frameCamera, vp: typeof view.viewport, shot: { pattern: boolean; overlays: boolean; transparent: boolean } | undefined, still: boolean) => {
    // Axes and landmarks are world-frame content, re-expressed in the camera frame (once per frame change).
    if (backdrop?.f !== fc.f) backdrop = { f: fc.f, ...worldBackdrop(fc.f, LANDMARKS) };
    renderFrame(into, cam, vp, dpr, theme, backdrop!.landmarks, backdrop!.origin, shot && !shot.pattern ? "none" : settings.get("ui.pattern"), !shot?.transparent);
    const id = d.canvasId?.();
    if (id && shows?.space !== doc.space) shows = { space: doc.space, id };
    if (!shot && holding && indexSync.building()) {
      layLeft(into);
      const t = performance.now();
      return { visible: [], t1: t, t2: t, retained: false };
    }
    density.draw(into, index.views(fc), index.dots(fc), vp, doc.revision + indexed * 2 ** 32);
    const t1 = performance.now();
    // (the view's own picture is drawn approximately where too small to see, as FigCraft's previews; a screenshot is exact, as its exports)
    const lod = !shot;
    let blendShown = false;
    // (a blend mode mixes with the paper under it, which the kept picture does not hold: such a view is drawn directly, unless it lies on a sheet
    // that covers the paper, which is in the picture with it: `onSolidSheet`. Other effects, a blur,
    // a shadow, a sheet's adjustments, are drawn in the kept picture, its bands and strips taking in what lies within their reach, as FigCraft's
    // bands overlap by what blurs read: `effectReach`, the farthest an effect in view spreads)
    let blendMode = false, effectReach = 0, looked = 0;
    for (const id of blended) {
      const o = doc.get(id);
      if (!o || o.hidden) continue;
      const oc = cameraIn(fc, o.frame ?? doc.space.world);
      const coarse = isCoarse(fc, o.frame ?? doc.space.world);
      const po = coarse ? null : oc && projectObject(o, oc, vp, { keepTiny: true });
      if (!coarse && !po) continue;
      blendShown = true;
      if (o.blend && !onSolidSheet(o)) blendMode = true;
      effectReach = Math.max(effectReach, coarse || ++looked > MAX_EFFECTS_LOOKED ? MAX_EFFECT_REACH : Math.min(MAX_EFFECT_REACH, adjustReach(po!)));
      if (blendMode || effectReach >= MAX_EFFECT_REACH) break;
    }
    effectsShown = blendShown;
    // (an adjustment shape makes again what lies round it: then all of that is drawn)
    let readsRound = false;
    if (effectReach) for (const id of blended) { const o = doc.get(id); if (o && !o.hidden && isBackdrop(o)) { readsRound = true; break; } }
    // The kept picture (FigCraft's retained rendering): a pan draws the strips it uncovers, an edit its areas, a zoom
    // shows the picture scaled while the new one is drawn a band at a time. (`picture.enabled` off: drawn directly, as the picture check compares.)
    // (what is being moved, resized, written or coloured is drawn in it too, its areas drawn again at each step, as an edit's: the whole view
    // drawn on each frame was a few frames a second on a full canvas, and so was a zoom while a text was open. A fill made of it is said to
    // change too, by what follows the preview. Not with an effect in view or a mask in hand, whose look goes past the things changed)
    const live = editor.preview.kind === "none" ? null : previewChanges(doc, editor);
    const masked = !!live && live.ids.size <= MANY && [...masks].some((id) => live.ids.has(id) || editor.selection.has(id));
    // (what is dragged, in a picture of its own: the kept one is the view without it, whatever the effects in it)
    const out = live && !masked && !blendMode && picture.enabled && !shot ? sprite.sync(editor, live, { fc, cam, vp, dpr, theme, assets, moving: !still }, blendShown) : null;
    // (let go, or given up: the things are drawn in the kept picture again)
    if (!out && !live && spriteOn && !sprite.lingers && sprite.holds && sprite.linger()) (lingerSince = retained.made), dropKept(sprite.holds, true);
    if (!live) sprite.sync(editor, null, { fc, cam, vp, dpr, theme, assets, moving: !still }, false);
    if (sprite.lingers && retained.made !== lingerSince) sprite.end();
    spriteOn = !!out || sprite.lingers;
    if ((!live || out || (!masked && (!blendShown || editor.preview.kind === "edit"))) && !blendMode && picture.enabled && !shot) {
      // (another canvas: nothing kept of the last one is shown, whatever its frames' numbers)
      if (keptFrame && keptFrame.space !== fc.f.space) retained.clear();
      if (out && live && out === keptPreview.out && live.ids === keptPreview.ids && out.size === live.ids.size) keptPreview.of = editor.preview; // (a step of a drag shown by its own picture: nothing else looks different)
      if (keptPreview.of !== editor.preview || keptPreview.out !== out) {
        const now = live?.ids ?? new Set<string>();
        const drop = new Set([...keptPreview.ids, ...now]);
        // (what its own picture shows: left out of the kept one already, or it is made anew without it, or with it again, over the next frames)
        for (const id of out ?? (sprite.lingers ? (sprite.holds ?? []) : [])) drop.delete(id);
        if (out && keptPreview.out !== out && ![...out].every((id) => keptPreview.out?.has(id)) && retained.holdsAny(out)) dropKept(out, true); // (copies just made for the drag are in no picture yet)
        if (drop.size) dropKept(drop);
        keptPreview = { of: editor.preview, ids: now, out };
      }
      /** What reaches `area` of a picture (and what lies within an effect's reach of it), projected into the picture's own viewport: a
       * preview's is wider than the view, at a quarter of its pixels. Each thing's place is noted for an edit's areas. */
      /** Draws, telling the picture the smallest text it drew in letters (a shrunk picture with letters where the view has bars is laid last). */
      const lettered = (draw: () => boolean): boolean => {
        lettersDrawn.min = Infinity;
        const pending = draw();
        if (lettersDrawn.min < Infinity) retained.letters(lettersDrawn.min);
        return pending;
      };
      /** Whether it is on a sheet drawn as one picture with its effects: all of it makes that picture, wherever it lies. */
      const adjustedSheet = new Map<string, boolean>();
      const onAdjusted = (o: CanvasObject): boolean => {
        if (o.parent === undefined) return false;
        let yes = adjustedSheet.get(o.parent);
        if (yes === undefined) {
          const p = doc.get(o.parent);
          adjustedSheet.set(o.parent, false); // (a loop in a hand-edited file ends here)
          adjustedSheet.set(o.parent, (yes = !!p && (adjustsContents(p) || onAdjusted(p))));
        }
        return yes;
      };
      /** Whether what a thing's effects spread comes into `area`: its layer ends at its reach (`drawAdjusted`), so past that it draws nothing. */
      const reaches = (po: ProjectedObject, area: { minX: number; minY: number; maxX: number; maxY: number }): boolean => {
        if (!po.obj.adjust || po.cover || po.rotated || adjustsContents(po.obj) || onAdjusted(po.obj)) return true;
        const r = reach(po) + 8, b = po.box;
        return !(b.minX - r > area.maxX || b.maxX + r < area.minX || b.minY - r > area.maxY || b.maxY + r < area.minY);
      };
      /** All that is on a group whose picture may be kept (`keptGroups`), nothing being changed: gathered as the view gathers things, in a view wide enough for all of it. */
      const wholeGroup = (at: typeof fc, seenIn: typeof vp) => (po: ProjectedObject): WholeGroup | null => {
        const b = po.box, info = live || po.cover || po.exact || po.rotated ? undefined : keptGroups().get(po.obj.id);
        if (!info?.fits || onAdjusted(po.obj)) return null; // (one on another such sheet is drawn with that one)
        const off = 64 * Math.ceil((64 + Math.max(0, -b.minX, -b.minY, b.maxX - seenIn.width, b.maxY - seenIn.height)) / 64);
        if (!(off <= 4096)) return null;
        const wide = { width: seenIn.width + 2 * off, height: seenIn.height + 2 * off }, box = { minX: b.minX + off, minY: b.minY + off, maxX: b.maxX + off, maxY: b.maxY + off };
        return { revision: info.rev, kids: () => ({ kids: visibleObjects(doc, index, null, at, wide, undefined, undefined, info.ids, box, true), vp: wide, off }) };
      };
      const listArea = (area: { minX: number; minY: number; maxX: number; maxY: number }, at: typeof fc, drawn: { vp: typeof vp }): ProjectedObject[] => {
        const near = effectReach ? { minX: area.minX - effectReach, minY: area.minY - effectReach, maxX: area.maxX + effectReach, maxY: area.maxY + effectReach } : area;
        const listed = (skip?: (o: CanvasObject) => boolean): ProjectedObject[] => visibleObjects(doc, index, live && !(out && out.size === live.ids.size) ? editor : null, at, drawn.vp, undefined, undefined, undefined, near, true, effectReach && !readsRound ? { area, whole: onAdjusted, skip } : undefined);
        // (what is on a group whose picture is kept is drawn from that picture: it is not listed, only where it is recorded, as the group's place)
        const whole = wholeGroup(at, drawn.vp), kept = new Set(effectReach && !readsRound && !live ? [...keptGroups().values()].filter((g) => g.fits && g.bigAt !== at.z).map((g) => g.group.id) : []);
        let seen = listed(kept.size ? (o) => o.parent !== undefined && kept.has(o.parent) : undefined);
        const groups = kept.size ? seen.filter((po) => kept.has(po.obj.id)) : [];
        const not = groups.filter((po) => !whole(po));
        for (const po of not) keptGroups().get(po.obj.id)!.bigAt = at.z;
        if (not.length) seen = listed(), (groups.length = 0);
        const shows = effectReach && !readsRound ? seen.filter((po) => reaches(po, area)) : seen;
        const list = out ? shows.filter((po) => !out.has(po.obj.id)) : shows;
        for (const po of list) {
          if (po.cover) retained.cover(po.obj.id);
          const e = reach(po);
          retained.record(po.obj.id, { minX: po.box.minX - e, minY: po.box.minY - e, maxX: po.box.maxX + e, maxY: po.box.maxY + e }, po.obj.parent);
        }
        for (const po of groups) {
          const e = reach(po), box = { minX: po.box.minX - e, minY: po.box.minY - e, maxX: po.box.maxX + e, maxY: po.box.maxY + e };
          for (const id of keptGroups().get(po.obj.id)!.ids) retained.record(id, box, po.obj.id);
        }
        return list;
      };
      retained.draw(into, fc, cam, fc.f.id, vp, dpr, (c, area, at, drawn) => lettered(() => drawObjects(c, listArea(area, at, drawn), assets, drawn.vp, drawn.px, theme, undefined, lod, area, wholeGroup(at, drawn.vp))), (area, at, drawn) => {
        let n = 0;
        for (const { cam: vc, index: ix } of index.views(at)) n += ix.query(vc, drawn.vp, 8, area).candidates;
        return n;
      }, {
        // (a crowded band drawn some things a frame: never cut between a sheet drawn as one picture, with adjustments, and what is on it)
        list: (area, at, drawn) => {
          const objs = listArea(area, at, drawn);
          const adjusted = new Set(objs.filter((po) => adjustsContents(po.obj)).map((po) => po.obj.id));
          const onAdjusted = objs.map((po) => {
            if (!adjusted.size) return false;
            for (let p = po.obj.parent, k = 0; p !== undefined && k < 32; p = doc.get(p)?.parent, k++) if (adjusted.has(p)) return true;
            return false;
          });
          return { objs, runs: batchRuns(objs), onAdjusted, area, at };
        },
        size: (l) => (l as { objs: ProjectedObject[] }).objs.length,
        draw: (c, l, from, to, drawn) => {
          const { objs, runs, area, at } = l as { objs: ProjectedObject[]; runs: ReturnType<typeof batchRuns>; at: typeof fc; area: { minX: number; minY: number; maxX: number; maxY: number } };
          return lettered(() => drawObjects(c, objs.slice(from, to), assets, drawn.vp, drawn.px, theme, runs, lod, area, wholeGroup(at, drawn.vp)));
        },
        end: (l, at) => {
          const { onAdjusted } = l as { onAdjusted: boolean[] };
          while (at < onAdjusted.length && onAdjusted[at]) at++;
          return at;
        },
      }, (dz) => {
        // (the view dz levels out: what is round the view. Out in a coarser frame of the canvas, its camera is that view in this frame's
        // numbers, so the picture lies with the others; its things are drawn from that frame as any view draws them)
        // (-Infinity: all of the canvas)
        if (dz === -Infinity && !content) return null;
        const fc2 = normalize(fc.f.space, dz === -Infinity ? fromLocal(doc.space.world, fitRect(content!.min, content!.max, vp, 0.9, 0)) : { ...fc, z: fc.z + dz });
        if (fc2.f === fc.f) return { view: fc2, cam: localCamera(fc2) };
        const cam2 = cameraIn(fc2, fc.f);
        return cam2 ? { view: fc2, cam: cam2 } : null;
      }, (id) => (keptFrame && keptFrame.id === id && keptFrame.space === fc.f.space ? cameraIn(fc, keptFrame) : null), (id) => {
        const o = doc.get(id);
        return !!o && isCoarse(fc, o.frame ?? doc.space.world);
      }, still && !live && !indexSync.building(), indexSync.building() ? null : partsOf(fc, vp, effectReach > 0), holding); // (while something is changed, nothing round the view is drawn: it took a third of a drag, and was old at the next step)
      keptFrame = fc.f;
      retained.used = true;
      if (retained.held) {
        layLeft(into);
        return { visible: [], t1, t2: t1, retained: true };
      }
      holding = false;
      return { visible: null, t1, t2: t1, retained: true };
    }
    if (!shot) retained.used = holding = false;
    if (!shot && sprite.lingers) sprite.end(), (spriteOn = false); // (drawn directly: the things are there)
    const visible = visibleObjects(doc, index, editor, fc, vp);
    const t2 = performance.now();
    if (visible.some((po) => isBackdrop(po.obj))) {
      // (on a layer of their own: an adjustment shape adjusts objects only, not the grid under them)
      const own = (objectsLayer ??= document.createElement("canvas"));
      own.width = into.canvas.width; // (also clears it)
      own.height = into.canvas.height;
      const oc = own.getContext("2d")!;
      oc.setTransform(into.getTransform());
      drawObjects(oc, visible, assets, vp, dpr, theme, undefined, lod);
      into.save();
      into.setTransform(1, 0, 0, 1, 0, 0);
      into.drawImage(own, 0, 0);
      into.restore();
    } else drawObjects(into, visible, assets, vp, dpr, theme, undefined, lod);
    return { visible, t1, t2, retained: false };
  };
  /** Render synchronously and return the timing breakdown. */
  const renderNow = (shot?: { pattern: boolean; overlays: boolean; transparent: boolean }): FrameBreakdown => {
    const editor = d.editor(), settings = d.settings(), assets = d.assets(), theme = d.theme(), dpr = d.dpr();
    // (the names only when a name is wanted, as before: read later, they may not exist yet at the first frame)
    const assetNames = { get: (h: string) => d.assetNames().get(h), get map() { return d.assetNames().map; } };
    const t0 = performance.now();
    const cam = view.camera;
    const fc = view.frameCamera;
    if (cam !== lastCam) {
      if (lastCam !== null) movedAt = t0;
      lastCam = cam;
    }
    const moving = t0 - movedAt < HOVER_REST_MS;
    // (at rest the kept picture is made exact too: a pan by part of a pixel, a picture that was not ready)
    // (timed from the last move, not the first: fired while the view still counted as moving, the frame at rest never came, and with it
    // neither the exact picture nor what is round the view)
    const rest = (): void => {
      const left = movedAt + HOVER_REST_MS - performance.now();
      hoverTimer = left > 0 ? setTimeout(rest, left + 1) : null;
      if (!hoverTimer) invalidate();
    };
    if (moving && !hoverTimer) hoverTimer = setTimeout(rest, HOVER_REST_MS - (t0 - movedAt) + 1);
    // (the bars by the selection hide while the view moves, the owner's ask: they read it after each frame (`drawn`), and the frame at rest
    // comes from the timer above. Never `editor.changed()` here: it drew every panel again, and a name being typed in one was lost)
    editor.viewMoving = moving;
    const vp = view.viewport;
    // Everything the kept picture shows; when none of it changed (a hover, a selection, a handle) the picture is laid down as it is.
    const selectedMasks = masks.size ? [...masks].filter((id) => editor.selection.has(id)).join() : "";
    const key = [cam, fc, vp.width, vp.height, ctx.canvas.width, ctx.canvas.height, dpr, theme, settings.get("ui.pattern"), doc.revision, editor.preview, selectedMasks, picture.enabled];
    const reuse = !shot && baseKey !== null && key.length === baseKey.length && key.every((v, i) => v === baseKey![i]);
    let visible: ReturnType<typeof visibleObjects> | null = null;
    let t1 = t0, t2 = t0;
    if (reuse) {
      t1 = t2 = performance.now();
    } else {
      // (a screenshot is drawn straight onto the canvas, its own way: the next frame draws the kept picture again)
      const into = shot ? ctx : baseCtx;
      if (!shot) {
        if (base.width !== ctx.canvas.width || base.height !== ctx.canvas.height) (base.width = ctx.canvas.width), (base.height = ctx.canvas.height);
      }
      baseKey = shot ? null : key;
      let kept = false;
      ({ visible, t1, t2, retained: kept } = drawScene(into, editor, settings, assets, theme, dpr, cam, fc, vp, shot, !moving));
      // (a new picture being drawn a band at a time: the next frame goes on with it)
      if (kept && retained.busy) { const was = overlaysOld; invalidate(); overlaysOld = was; }
    }
    // (at rest, the pointer on what is selected: the picture a drag of it would show is drawn ahead, some each frame)
    if (!shot && editor.preview.kind === "none" && !sprite.lingers) {
      const ids = editor.mayDrag && !moving && !retained.busy && retained.used && !editor.readOnly && editor.selection.size <= 10 * MANY ? dragIds(editor) : null;
      const going = (): EditorState => Object.create(editor, { preview: { value: { kind: "move", ids, frame: fc.f, dx: ZERO, dy: ZERO } } }) as EditorState;
      if (sprite.prepare(ids, going, { fc, cam, vp, dpr, theme, assets, moving: false }, effectsShown)) invalidateOverlays();
    }
    if (!shot) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "copy"; // (the picture replaces what was there, its see-through parts too)
      ctx.drawImage(base, 0, 0);
      ctx.restore();
      // (the outlines, handles and names next are in CSS px: the canvas is drawn by way of `base`, so nothing else sets its scale. Left out, they
      // lay in the wrong place, at the wrong size, on every screen scaled other than 100%)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (spriteOn) sprite.draw(ctx, editor);
      // Isolate selection: the rest faded under a veil of the paper, the isolated things drawn again over it as they are.
      if (editor.isolated) {
        ctx.save();
        ctx.globalAlpha = ISOLATE_VEIL;
        ctx.fillStyle = theme.background;
        ctx.fillRect(0, 0, vp.width, vp.height);
        ctx.restore();
        drawObjects(ctx, visibleObjects(doc, index, editor, fc, vp, undefined, undefined, editor.isolated), assets, vp, dpr, theme, undefined, true);
      }
    }
    // (the selection, hover and names below are only looked up when wanted: the drawn things' list is not kept with the picture)
    if (reuse) visible = null;
    // Selection outlines need the visible selected objects; query only when something is selected.
    // Inside a boolean group (ADR 0103) its members are drawn as outlines over its result, and are what can be selected.
    // The names above the items (ADR 0108, 0125): only looked for when the canvas has an item that can carry one.
    // (each overlay projects only the things it draws: the whole view's curves are in the kept picture, not worked out again on every frame, B55)
    // (hidden while the view pans or zooms, as the hover outline: back once it rests, HOVER_REST_MS)
    // (of the selected, only what can carry a name: all of a selection of thousands was projected on every frame, the pointer's moves too)
    const labelledIn = (sel: ReadonlySet<string>): Set<string> => {
      const out = new Set<string>();
      if (sel.size < labelIds.size) { for (const id of sel) if (labelIds.has(id)) out.add(id); }
      else for (const id of labelIds) if (sel.has(id)) out.add(id);
      return out;
    };
    /** The groups selected whole, by the things in them (and on the sheets in them). Kept while the canvas and the selection stay. */
    const wholeGroups = (): ((o: CanvasObject) => { id: string; name: string } | null) => {
      const key = editor.selection.size ? `${doc.revision} ${selectionKey(editor.selection)} ${editor.entered.join()}` : "";
      if (groupCache?.key !== key) {
        const parts = new Map<string, { name: string; whole: boolean }>();
        const level = editor.entered.length;
        const of = (o: CanvasObject): string | undefined => (isInside(o, editor.entered) ? o.groups?.[level] : undefined);
        if (key && [...editor.selection].some((id) => doc.get(id)?.groups?.length)) for (const o of doc.all()) {
          const gid = of(o);
          if (gid === undefined || o.hidden) continue;
          parts.set(gid, { name: o.groupNames?.[gid] ?? parts.get(gid)?.name ?? "Group", whole: (parts.get(gid)?.whole ?? true) && editor.selection.has(o.id) });
        }
        groupCache = { key, of: (o) => {
          for (let p: CanvasObject | undefined = o, n = 0; p && n < 32; p = p.parent === undefined ? undefined : doc.get(p.parent), n++) {
            const gid = of(p), g = gid === undefined ? undefined : parts.get(gid);
            if (g?.whole) return { id: gid!, name: g.name };
          }
          return null;
        } };
      }
      return groupCache!.of;
    };
    // Many things dragged: their outlines and names are drawn once and laid where they are now (as FigCraft's selection cache): worked out
    // again for each of them at each step, thousands were a second a frame.
    const p = editor.preview;
    const sliding = !shot && spriteOn && !sprite.lingers && p.kind === "move" && editor.selection.size > MANY && !editor.entered.length && !moving;
    if (!sliding) slide = null;
    else {
      const key = [fc, vp.width, vp.height, dpr, theme, doc.revision, p.ids, settings.get("ui.names")];
      if (!slide || !key.every((v, i) => v === slide!.key[i])) slide = makeSlide(key, editor, p.ids, fc, vp, dpr, theme, settings.get("ui.names"), (h) => assetNames.get(h), wholeGroups());
      const o = doc.get(slide.ref), oc = o && cameraIn(fc, o.frame ?? doc.space.world);
      if (o && oc) {
        const at = worldToScreen(oc, vp, (editor.previewed(o) ?? o).anchor), dx = at.x - slide.refAt.x, dy = at.y - slide.refAt.y;
        ctx.drawImage(slide.canvas, dx - vp.width / 2, dy - vp.height / 2, vp.width * 2, vp.height * 2);
        const by = (q: readonly [number, number]): [number, number] => [q[0] + dx - vp.width / 2, q[1] + dy - vp.height / 2];
        const b = slide.box;
        editor.selectionBoxOnScreen = b && { ...b, handle: by(b.handle), frame: { ...b.frame, centre: by(b.frame.centre as [number, number]), corners: b.frame.corners.map((c) => by(c as [number, number])) as unknown as typeof b.frame.corners } };
      }
      labels = slide.names;
      drawOverlays(ctx, [], editor, fc, vp, theme, [], labels);
    }
    const namesKey = !sliding && !moving && labelIds.size && settings.get("ui.names") !== "off" ? [fc, vp.width, vp.height, doc.revision, indexed, selectionKey(editor.selection), editor.preview, settings.get("ui.names"), visible] : null;
    if (namesKey && !(nameCache && nameCache.key.every((v, i) => v === namesKey[i]))) nameCache = { key: namesKey, list: visible ?? visibleObjects(doc, index, editor, fc, vp, undefined, undefined, labelCandidates(labelIds, (id) => doc.get(id), labelledIn(editor.selection), settings.get("ui.names"))) };
    const labelList = namesKey ? nameCache!.list : [];
    if (!sliding) labels = itemLabels(labelList, editor.selection, vp, (h) => assetNames.get(h), settings.get("ui.names"), wholeGroups());
    const members = editor.entered.length ? visibleObjects(doc, index, editor, fc, vp, undefined, { entered: editor.entered, mode: "members" }) : [];
    // (the selection's outlines and handles hide while the view moves too, as the hover outline and the names)
    // (kept while the view, the canvas, the selection and the preview stay: a pointer's move over thousands selected worked out every one of
    // them again, at 20 frames a second)
    const selKey = editor.selection.size && !moving && !sliding ? [fc, vp.width, vp.height, doc.revision, indexed, selectionKey(editor.selection), editor.preview, editor.entered, visible] : null;
    const selected = !selKey
      ? []
      : selCache && selCache.key.length === selKey.length && selCache.key.every((v, i) => v === selKey[i])
        ? selCache.list
        : (selCache = { key: selKey, list: [...(visible ?? visibleObjects(doc, index, editor, fc, vp, undefined, undefined, editor.selection)).filter((po) => editor.selection.has(po.obj.id)), ...members.filter((po) => editor.selection.has(po.obj.id))] }).list;
    const cropping = editor.cropId ? selected.find((po) => po.obj.id === editor.cropId && po.obj.kind === "image") : undefined;
    if (cropping && (!shot || shot.overlays)) drawCropGhost(ctx, cropping, assets.get(rasterKey(cropping.obj as ImageObject)), vp);
    if (!sliding && (!shot || shot.overlays)) {
      const words = selected.length === 1 && selected[0]!.obj.kind === "text" ? (selected[0]!.obj as TextObject).inShape?.shape : undefined;
      const owner = words !== undefined && (doc.get(words) as PathObject | undefined)?.params?.balloon ? visibleObjects(doc, index, null, fc, vp, undefined, undefined, new Set([words])).find((p) => p.obj.id === words) : undefined;
      // (a picked sheet with auto layout: its gap and padding handles, not while it or something on it is being changed)
      const lh = editor.preview.kind === "none" || editor.preview.kind === "replace" ? layoutHandles(doc, selected) : null;
      // (a comic page or its panels selected: its gutter and corner handles, ADR 0206)
      // (only with something selected and a tool that shows them: nothing more is worked out on every frame of a pan or a zoom)
      let comicPage: PathObject | null = null;
      const ch = editor.selection.size && (editor.tool === "select" || editor.tool === "panel") && editor.preview.kind === "none" && !editor.comicKnife ? (comicPage = selectedComicPage(doc, editor)) ? comicHandles(doc, editor, selected.some((po) => isComicPage(po.obj)) ? selected : (visible ?? visibleObjects(doc, index, editor, fc, vp, undefined, undefined, new Set([comicPage.id])))) : null : null; // (only the selected page is worked out: the whole view on every frame made zooming with anything selected slow)
const over = (to: CanvasRenderingContext2D): void => drawOverlays(to, selected, editor, fc, vp, theme, members, labels, owner, lh && { handles: lh.handles, flow: lh.sheet.container.layout.flow }, ch?.handles);
      if (shot || selected.length <= MANY) (overlaysKept = null), over(ctx);
      else {
        const c = (overlaysKept ??= document.createElement("canvas"));
        if (overlaysOld || c.width !== ctx.canvas.width || c.height !== ctx.canvas.height) {
          (c.width = ctx.canvas.width), (c.height = ctx.canvas.height);
          const to = c.getContext("2d")!;
          to.setTransform(dpr, 0, 0, dpr, 0, 0);
          over(to);
        }
        ctx.drawImage(c, 0, 0, c.width / dpr, c.height / dpr);
      }
      if (!shot) overlaysOld = false;
    }
    // What a click would pick, outlined under the pointer (a thing on a sheet: its whole outline, cut part too).
    const hoverCam = editor.hoverBox ? cameraIn(fc, editor.hoverBox.frame ?? doc.space.world) : null;
    if (moving) {
      // (no hover outline while the view moves)
    } else if (editor.hoverBox && hoverCam && !editor.revealIds && !editor.revealAt && (!shot || shot.overlays)) {
      const a = worldToScreen(hoverCam, vp, editor.hoverBox.min), b = worldToScreen(hoverCam, vp, editor.hoverBox.max);
      drawRevealBox(ctx, { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) }, theme);
    } else if (editor.hoverIds && !editor.revealIds && !editor.revealAt && (!shot || shot.overlays)) {
      const all = visible ?? visibleObjects(doc, index, editor, fc, vp, undefined, undefined, editor.hoverIds);
      drawRevealOutlines(ctx, all.filter((po) => editor.hoverIds!.has(po.obj.id)), theme, true);
    }
    if ((editor.revealAt || editor.revealIds) && (!shot || shot.overlays)) {
      const all = (visible ??= visibleObjects(doc, index, editor, fc, vp));
      if (editor.revealIds) drawRevealOutlines(ctx, all.filter((po) => editor.revealIds!.has(po.obj.id)), theme, true);
    }
    // Where an AI agent works (ADR 0205): what it made or changed outlined, and its pointer there gliding from where it was, then fading.
    const mark = editor.agentMark;
    if (mark && (!shot || shot.overlays)) {
      const now = performance.now();
      const all = mark.ids.length ? (visible ?? visibleObjects(doc, index, editor, fc, vp, undefined, undefined, new Set(mark.ids))) : [];
      const shown = all.filter((po) => mark.ids.includes(po.obj.id));
      const fade = Math.min(1, (mark.until - now) / 600);
      if (shown.length) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, fade);
        drawRevealOutlines(ctx, shown, theme, true);
        ctx.restore();
      }
      let to: { x: number; y: number } | null = null;
      if (shown.length) {
        const minX = Math.min(...shown.map((po) => po.box.minX));
        const maxX = Math.max(...shown.map((po) => po.box.maxX));
        const minY = Math.min(...shown.map((po) => po.box.minY));
        const maxY = Math.max(...shown.map((po) => po.box.maxY));
        to = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
      } else {
        // shortcut: off the view, only an item of the canvas's own space is pointed at (one inside a nested frame is not), from its anchor
        const o = view.frame === doc.space.world ? mark.ids.map((id) => doc.get(id)).find((x) => x && !x.frame) : undefined;
        if (o) to = worldToScreen(view.camera, vp, o.anchor);
      }
      if (to && Number.isFinite(to.x) && Number.isFinite(to.y)) {
        const t = mark.from ? Math.min(1, (now - mark.at) / 350) : 1;
        const ease = 1 - (1 - t) ** 3;
        const at = mark.from ? { x: mark.from.x + (to.x - mark.from.x) * ease, y: mark.from.y + (to.y - mark.from.y) * ease } : to;
        agentPointerAt = at;
        mark.off = drawAgentPointer(ctx, at, vp, `AI agent: ${mark.title}`, theme, fade, view.glideMs ? now : 0); // (reduced motion: a still ring)
        if (mark.off) mark.until = Math.max(mark.until, mark.at + 8000); // (off the view it waits longer: it is easy to miss at the edge)
      }
    }
    if (editor.revealAt && (!shot || shot.overlays)) {
      const all = (visible ??= visibleObjects(doc, index, editor, fc, vp));
      const name0 = (po: ProjectedObject): string => labelOf(po.obj, assetNames.map).text; // (as Layers names it)
      let hits = revealHits(all, editor.revealAt.x, editor.revealAt.y);
      // Over nothing inside the selection's box: what the selection holds, the very rows of the list a click opens (choicesAt): a nested group
      // is one row, by its name, outlined whole, and picked whole.
      // Every item, nested groups' items indented under them, in the small list beside the pointer, which scrolls (the wheel, while Ctrl is held).
      const rows: Choice[] = hits.length ? [] : d.choicesAt(editor.revealAt).filter((c) => c.from === "selection");
      // (each row by its own key, a group's id for a group: shown by its first thing, so two rows never share one)
      const keyOf = (c: Choice): string => c.key ?? c.ids[0]!;
      if (rows.length) hits = rows.flatMap((c) => all.filter((po) => po.obj.id === c.ids[0]).map((po) => (keyOf(c) === po.obj.id ? po : projectedAs(po, { ...po.obj, id: keyOf(c) } as CanvasObject))));
      editor.revealRows = rows.length ? new Map(rows.map((c) => [keyOf(c), { ids: c.ids, enter: c.enter }])) : null;
      const rowName = new Map(rows.map((c) => [keyOf(c), c.label]));
      const name = (po: ProjectedObject): string => rowName.get(po.obj.id) ?? name0(po);
      // (the row under the pointer outlines all it stands for, strongly; the other rows only by the one thing that shows them)
      const hotRow = rows.find((c) => keyOf(c) === editor.revealHot);
      if (hotRow) drawRevealOutlines(ctx, all.filter((po) => hotRow.ids.includes(po.obj.id)), theme, true);
      const dim = dimHits(all, hiddenInView(doc, fc, vp), editor.revealAt.x, editor.revealAt.y);
      const shownPicked = rows.length ? new Set([...editor.selection, ...rows.filter((c) => c.ids.every((id) => editor.selection.has(id))).map(keyOf)]) : editor.selection;
      const rowDepth = new Map(rows.map((c) => [keyOf(c), c.depth ?? 0]));
      editor.revealList = drawReveal(ctx, hits, editor.revealAt, theme, name, dim, shownPicked, editor.revealHot, { ...(rows.length ? { depth: (id: string) => rowDepth.get(id) ?? 0 } : {}), scroll: editor.revealScroll });
      // (a screen reader hears the same words through the hint line, once for each change)
      const said = hits.length || dim.length ? `Under the pointer: ${[...hits.map((po) => revealWords(name(po))), ...dim.map((d) => revealWords(name(d.po), d.why))].join(", ")}` : null;
      if (said !== editor.revealText) {
        editor.revealText = said;
        d.hintRefresh();
      }
    } else if (editor.revealText !== null) {
      editor.revealText = null;
      d.hintRefresh();
    }
    const t3 = performance.now();
    const b: FrameBreakdown = {
      totalMs: t3 - t0,
      baseMs: t1 - t0,
      visibleMs: t2 - t1,
      drawMs: t3 - t2,
      visibleCount: visible?.length ?? (retained.used ? retained.count : 0),
    };
    stats.last = b;
    return b;
  };

  // view-state: (a press right after a pan or zoom: the selection's box, hidden while the view moves, is drawn first, or the press meant for it drew a marquee)
  ctx.canvas.addEventListener("pointerdown", () => {
    const editor = d.editor();
    if (!editor.viewMoving || editor.tool !== "select" || !editor.selection.size) return;
    movedAt = -Infinity;
    renderNow();
  }, true);

  let drawCount = 0;
  const draw = (): void => {
    drawCount++;
    scheduled = false;
    // Assets view covers the canvas: rendering is suspended (frame waiters still resolve).
    if (d.shown()) d.drawn(renderNow().totalMs);
    const waiters = frameWaiters;
    frameWaiters = [];
    for (const w of waiters) w();
  };

  /** Draw again whenever what it shows changes: its document, its camera, and its editor (a change, or a redraw a drag asks for at each step). Every view of a canvas follows the same ones. */
  const follow = (editor: EditorState): (() => void) => {
    // (an editor change or redraw draws the overlays; the kept picture follows by itself when what it shows changed: a preview, a selected mask)
    const off = [doc.subscribe(() => invalidate()), view.subscribe(() => invalidate()), editor.subscribe(() => invalidateOverlays()), editor.subscribeRedraw(() => invalidateOverlays())];
    return () => off.forEach((f) => f());
  };
  return {
    follow,
    index, indexSync, picture, retained, density, objectsUsers, fillUsersOf, invalidate, renderNow, draw,
    labels: (): ItemLabel[] => labels,
    agentPointerAt: () => agentPointerAt,
    draws: () => drawCount,
    /** After the next frame is drawn. */
    nextFrame: (): Promise<void> => new Promise((resolve) => frameWaiters.push(resolve)),
  };
}
