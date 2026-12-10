// The canvas engine (ADR 0009, 0010, 0028, 0047): the spatial index of a document, its tile cache and density preview, the drawing of a frame
// and the frame loop. Made once for each view of a canvas: the main view, and a pinned one (Pins). Moved out of app/main.ts as it was.
import { comicHandles } from "../interaction/comic-handles";
import { isComicPage, selectedComicPage } from "../app/comic";
import { ViewState } from "../app/view-state";
import { isBackdrop, rasterKey } from "../doc/model";
import type { CanvasObject, ImageObject, ObjectId, TextObject } from "../doc/model";
import { worldToScreen, type ScreenPoint } from "../core/camera";
import { drawAgentPointer } from "../render/agent-mark";
import type { PathObject } from "../doc/model";
import { FrameStats } from "../app/frame-stats";
import type { FrameBreakdown } from "../app/frame-stats";
import { EditorState, selectionKey } from "../app/editor-state";
import { renderFrame } from "../render/canvas2d-renderer";
import type { Theme } from "../render/canvas2d-renderer";
import { batchRuns, drawObjects, drawOverlays, drawCropGhost } from "../render/scene-renderer";
import { strokeLineWidth } from "../render/draw-objects";
import type { ProjectedObject } from "../render/projection";
import { coverObject, projectObject } from "../render/projection";
import { TileCache } from "../render/tile-cache";
import { RetainedView } from "../render/retained";
import { adjustReach } from "../render/adjust-shape";
import { DensityLayer } from "../render/density";
import type { SceneTheme } from "../render/scene-renderer";
import { hiddenInView, visibleObjects } from "../render/scene-view";
import { isTexture } from "../doc/texture";
import { dimHits, revealHits, type RevealWhy } from "../interaction/reveal";
import { LANDMARKS } from "../scene/landmarks";
import { DocumentStore } from "../doc/document-store";
import { syncIndex } from "../scene/spatial-index";
import { FrameIndex, cameraIn, isCoarse, worldBackdrop } from "../scene/frame-index";
import type { Frame } from "../core/frames";
import { localCamera, normalize } from "../core/frames";
import { AssetLibrary } from "../assets/asset-library";
import { be } from "../doc/plural";
import { labelOf } from "../ui/layers-panel";
import { layoutHandles } from "../interaction/layout-handles";
import { adjustsContents, isContainer } from "../doc/containers";
import { hasShadow, needsNeighbours } from "../doc/adjust";
import { AssetNames } from "../app/asset-names";
import { isLabelled, itemLabels, labelCandidates } from "../render/item-label";
import { drawReveal, drawRevealBox, drawRevealOutlines, revealWords } from "../render/reveal";
import type { ItemLabel } from "../render/item-label";
import { SettingsStore } from "../settings/settings";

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
}

export function createCanvasView(d: CanvasViewDeps) {
  const { canvas, ctx, doc, view, stats } = d;
  void canvas;
  // The spatial index mirrors the document incrementally (changed ids only).
  const index = new FrameIndex(() => doc.space);
  const indexSync = syncIndex(doc, index, {
    onProgress: (done, total) => {
      const editor = d.editor();
      if (done >= total) editor.progressDone.add("index");
      editor.message = done < total ? `Indexing ${total.toLocaleString()} objects… ${Math.round((100 * done) / total)}%` : "";
      editor.changed();
      invalidate();
    },
  });
  // Committed objects are drawn through a raster tile cache (ADR 0009).
  const tiles = new TileCache(
    (id) => doc.get(id),
    () => invalidate(),
  );
  // The kept picture of the view (FigCraft's retained rendering): drawn in place of the tiles; it drops what they drop.
  const retained = new RetainedView<typeof view.frameCamera>();
  /** Extra CSS px round an object's box for antialiasing, line width and adjustments. */
  const reach = (po: ProjectedObject): number => (po.obj.kind === "stroke" ? strokeLineWidth(po) / 2 + 2 : 2) + adjustReach(po);
  tiles.onDrop = (what) => {
    if (what === "pending") return retained.refresh();
    const fc = view.frameCamera, vp = view.viewport;
    retained.changed(what, (id) => {
      const o = doc.get(id);
      if (!o || o.hidden) return null;
      if (isCoarse(fc, o.frame ?? doc.space.world)) return { minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 };
      const oc = cameraIn(fc, o.frame ?? doc.space.world);
      const po = oc && projectObject(o, oc, vp, { keepTiny: true });
      if (!po) return null;
      const e = reach(po);
      return { minX: po.box.minX - e, minY: po.box.minY - e, maxX: po.box.maxX + e, maxY: po.box.maxY + e };
    }, view.camera, vp, (id) => doc.get(id)?.parent);
  };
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
  const sourcesOf = (o: CanvasObject | undefined): readonly string[] | null => (o?.kind === "path" && isTexture(o.fill) && o.fill.src.kind === "objects" ? o.fill.src.ids : null);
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
  /** The shapes whose objects fill shows any of `ids` (an objects fill of an objects fill too, down the chain; a cycle ends because an id is added once). */
  const fillUsersOf = (ids: ReadonlySet<string>): string[] => {
    const hit = new Set(ids);
    for (let grew = objectsUsers.size > 0; grew; ) {
      grew = false;
      for (const [id, src] of objectsUsers) if (!hit.has(id) && src.some((i) => hit.has(i))) (hit.add(id), (grew = true));
    }
    return [...hit].filter((id) => !ids.has(id));
  };
  doc.subscribe((_source, changed) => {
    // What a sheet holds is cut by it: when a sheet changes, so does the look of everything on it (ADR 0108).
    const sheets = changed ? [...changed].filter((id) => isContainer(doc.get(id))) : [];
    const more = changed ? fillUsersOf(changed) : [];
    // (a pattern is replaced in one step, its pieces and sheet together: every tile is drawn again, so none keeps a piece of what was there)
    const pattern = changed !== null && (sheets.length > 0 || [...changed].some((id) => doc.get(id)?.gen !== undefined));
    tiles.invalidate(pattern ? null : more.length ? new Set([...changed!, ...more]) : changed);
  });
  // Objects with a blend mode (ADR 0047): tiles hold paint without its backdrop, so a view that shows one is drawn directly.
  // So is one with a blur, sharpen or grain on a shape or text: it needs what lies beyond a tile's edge, so a tile would show seams.
  const needsDirect = (o: CanvasObject | undefined): boolean => !!o && (!!o.blend || (o.kind !== "image" && needsNeighbours(o.adjust)) || hasShadow(o.adjust));
  /** How far (CSS px) a band or strip of the kept picture looks past itself for effects that spread into it, at most; and past how many
   * objects with effects in view it stops looking and takes the most. */
  const MAX_EFFECT_REACH = 256, MAX_EFFECTS_LOOKED = 64;
  /** The objects drawn on their own while an adjustment shape is in view and the view is drawn directly (ADR 0188). */
  let objectsLayer: HTMLCanvasElement | null = null;
  let objectsSoft: HTMLCanvasElement | null = null;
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
  const invalidate = (): void => {
    baseKey = null;
    invalidateOverlays();
  };
  /** Draw the overlays again over the kept picture (the picture is drawn again only if what it shows changed: see `baseKey` in renderNow). */
  const invalidateOverlays = (): void => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(draw);
  };

  // (the hover outline waits while the view pans or zooms, so the picture moves clean; cameras are replaced, never changed, on a move)
  let lastCam: unknown = null, movedAt = -Infinity, hoverTimer: ReturnType<typeof setTimeout> | null = null;
  /** The selected things as last projected, and what they were projected for. */
  let selCache: { key: unknown[]; list: ProjectedObject[] } | null = null;
  /** The frame of the canvas the kept picture was last drawn in (its pictures are carried into the next one the view moves into). */
  let keptFrame: Frame | null = null;
  let backdrop: ({ f: Frame } & ReturnType<typeof worldBackdrop>) | null = null;
  /** Where the AI agent's pointer was last drawn (its next move glides from there). */
  let agentPointerAt: { x: number; y: number } | null = null;
  /** The canvas's things (the paper, the dots of what is too small, the tiles or the things drawn directly) onto `into`: the kept picture, or a screenshot. */
  const drawScene = (into: CanvasRenderingContext2D, editor: EditorState, settings: SettingsStore, assets: AssetLibrary, theme: Theme & SceneTheme, dpr: number, cam: typeof view.camera, fc: typeof view.frameCamera, vp: typeof view.viewport, shot: { pattern: boolean; overlays: boolean; transparent: boolean } | undefined, still: boolean) => {
    // Axes and landmarks are world-frame content, re-expressed in the camera frame (once per frame change).
    if (backdrop?.f !== fc.f) backdrop = { f: fc.f, ...worldBackdrop(fc.f, LANDMARKS) };
    renderFrame(into, cam, vp, dpr, theme, backdrop!.landmarks, backdrop!.origin, shot && !shot.pattern ? "none" : settings.get("ui.pattern"), !shot?.transparent);
    density.draw(into, index.views(fc), index.dots(fc), vp, doc.revision);
    const t1 = performance.now();
    // (the view's own picture is drawn approximately where too small to see, as FigCraft's previews; a screenshot is exact, as its exports)
    const lod = !shot;
    // Previews (move/resize in progress) change committed objects' appearance: draw directly.
    let runs: Map<ProjectedObject, number> | undefined;
    let runsOf: readonly ProjectedObject[] | null = null; // (the list `runs` was made from: tiles built from another query get their own)
    let blendShown = false;
    let tiled: ReturnType<TileCache["draw"]> = null;
    let visible: ReturnType<typeof visibleObjects> | null = null;
    let t2 = t1;
    // (a blend mode mixes with the paper under it, which the kept picture does not hold: such a view is drawn directly. Other effects, a blur,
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
      if (o.blend) blendMode = true;
      effectReach = Math.max(effectReach, coarse || ++looked > MAX_EFFECTS_LOOKED ? MAX_EFFECT_REACH : Math.min(MAX_EFFECT_REACH, adjustReach(po!)));
      if (blendMode || effectReach >= MAX_EFFECT_REACH) break;
    }
    // The kept picture (FigCraft's retained rendering) in place of the tiles: a pan draws the strips it uncovers, an edit its areas, a zoom
    // shows the picture scaled while the new one is drawn a band at a time. (`tiles.enabled` off: drawn directly, as the picture check compares.)
    if (editor.preview.kind === "none" && !blendMode && tiles.enabled && !shot) {
      // (another canvas: nothing kept of the last one is shown, whatever its frames' numbers)
      if (keptFrame && keptFrame.space !== fc.f.space) retained.clear();
      /** What reaches `area` of a picture (and what lies within an effect's reach of it), projected into the picture's own viewport: a
       * preview's is wider than the view, at a quarter of its pixels. Each thing's place is noted for an edit's areas. */
      const listArea = (area: { minX: number; minY: number; maxX: number; maxY: number }, at: typeof fc, drawn: { vp: typeof vp }): ProjectedObject[] => {
        const near = effectReach ? { minX: area.minX - effectReach, minY: area.minY - effectReach, maxX: area.maxX + effectReach, maxY: area.maxY + effectReach } : area;
        const list = visibleObjects(doc, index, null, at, drawn.vp, undefined, undefined, undefined, near, true);
        for (const po of list) {
          if (po.cover) retained.cover(po.obj.id);
          const e = reach(po);
          retained.record(po.obj.id, { minX: po.box.minX - e, minY: po.box.minY - e, maxX: po.box.maxX + e, maxY: po.box.maxY + e }, po.obj.parent);
        }
        return list;
      };
      retained.draw(into, fc, cam, fc.f.id, vp, dpr, (c, area, at, drawn) => drawObjects(c, listArea(area, at, drawn), assets, drawn.vp, drawn.px, theme, undefined, lod), (area, at, drawn) => {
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
          return { objs, runs: batchRuns(objs), onAdjusted };
        },
        size: (l) => (l as { objs: ProjectedObject[] }).objs.length,
        draw: (c, l, from, to, drawn) => {
          const { objs, runs } = l as { objs: ProjectedObject[]; runs: ReturnType<typeof batchRuns> };
          return drawObjects(c, objs.slice(from, to), assets, drawn.vp, drawn.px, theme, runs, lod);
        },
        end: (l, at) => {
          const { onAdjusted } = l as { onAdjusted: boolean[] };
          while (at < onAdjusted.length && onAdjusted[at]) at++;
          return at;
        },
      }, (dz) => {
        // (the view dz levels out: what is round the view. Out in a coarser frame of the canvas, its camera is that view in this frame's
        // numbers, so the picture lies with the others; its things are drawn from that frame as any view draws them)
        const fc2 = normalize(fc.f.space, { ...fc, z: fc.z + dz });
        if (fc2.f === fc.f) return { view: fc2, cam: localCamera(fc2) };
        const cam2 = cameraIn(fc2, fc.f);
        return cam2 ? { view: fc2, cam: cam2 } : null;
      }, (id) => (keptFrame && keptFrame.id === id && keptFrame.space === fc.f.space ? cameraIn(fc, keptFrame) : null), (id) => {
        const o = doc.get(id);
        return !!o && isCoarse(fc, o.frame ?? doc.space.world);
      }, still);
      keptFrame = fc.f;
      return { tiled: null, visible: null, t1, t2: performance.now(), retained: true };
    }
    tiled =
      editor.preview.kind === "none" && !blendShown
        ? tiles.draw(
            into,
            cam,
            fc.f.id,
            vp,
            dpr,
            (infl, within) => visibleObjects(doc, index, null, fc, infl, undefined, undefined, undefined, within),
            (c, list, all, infl) => drawObjects(c, list, assets, infl, dpr, theme, all === runsOf ? runs : ((runsOf = all), (runs = batchRuns(all))), lod),
            reach,
            (o, infl) => {
              // A changed coarse object may cover any tile: drop them all.
              if (isCoarse(fc, o.frame ?? doc.space.world)) return coverObject(o, infl, {});
              const oc = cameraIn(fc, o.frame ?? doc.space.world);
              return oc && projectObject(o, oc, infl, { keepTiny: true });
            },
            // Idle-time prebuild of the zoom levels around this one (ADR 0033), in the same frame.
            (dz) => {
              const fc2 = normalize(fc.f.space, { ...fc, z: fc.z + dz });
              if (fc2.f !== fc.f) return null;
              let lastAll: readonly ProjectedObject[] | null = null;
              let lastRuns: Map<ProjectedObject, number> | undefined;
              return {
                cam: localCamera(fc2),
                query: (infl) => visibleObjects(doc, index, null, fc2, infl),
                draw: (c, list, all, infl) => {
                  if (all !== lastAll) lastRuns = batchRuns((lastAll = all));
                  return drawObjects(c, list, assets, infl, dpr, theme, lastRuns, lod);
                },
              };
            },
            // Zooming out with no set that covers the view: what lies outside the scaled tiles is drawn directly, clipped to that border.
            (layer, hole) => {
              const all = visibleObjects(doc, index, null, fc, vp);
              const out = all.filter((po) => {
                const e = reach(po);
                return po.box.minX - e < hole.l || po.box.minY - e < hole.t || po.box.maxX + e > hole.r || po.box.maxY + e > hole.b;
              });
              if (!out.length) return;
              const c = layer();
              c.save();
              c.beginPath();
              c.rect(0, 0, vp.width, vp.height);
              c.rect(hole.l, hole.t, hole.r - hole.l, hole.b - hole.t);
              c.clip("evenodd");
              drawObjects(c, out, assets, vp, dpr, theme, batchRuns(all), lod);
              c.restore();
            },
          )
        : null;
    t2 = performance.now();
    if (!tiled) {
      const direct0 = performance.now();
      visible = visibleObjects(doc, index, editor, fc, vp);
      t2 = performance.now();
      const heavy = tiles.heavy;
      if (visible.length && (heavy || visible.some((po) => isBackdrop(po.obj)))) {
        // (on a layer of their own: an adjustment shape adjusts objects only, not the grid under them; a view heavy in curves is drawn there by
        // the processor, as its tiles are, B55. One canvas per kind: a canvas keeps the kind it was first given)
        const own = heavy ? (objectsSoft ??= document.createElement("canvas")) : (objectsLayer ??= document.createElement("canvas"));
        own.width = into.canvas.width; // (also clears it)
        own.height = into.canvas.height;
        const oc = own.getContext("2d", heavy ? { willReadFrequently: true } : undefined)!;
        oc.setTransform(into.getTransform());
        drawObjects(oc, visible, assets, vp, dpr, theme, undefined, lod);
        into.save();
        into.setTransform(1, 0, 0, 1, 0, 0);
        into.drawImage(own, 0, 0);
        into.restore();
      } else drawObjects(into, visible, assets, vp, dpr, theme, undefined, lod);
      tiles.directMs = performance.now() - direct0; // (a view slow to draw directly zooms over its scaled tiles instead)
    }
    return { tiled, visible, t1, t2, retained: false };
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
    const key = [cam, fc, vp.width, vp.height, ctx.canvas.width, ctx.canvas.height, dpr, theme, settings.get("ui.pattern"), doc.revision, editor.preview, selectedMasks, tiles.enabled];
    const reuse = !shot && baseKey !== null && key.length === baseKey.length && key.every((v, i) => v === baseKey![i]);
    let tiled: ReturnType<TileCache["draw"]> = null;
    let visible: ReturnType<typeof visibleObjects> | null = null;
    let t1 = t0, t2 = t0;
    if (reuse) {
      t1 = t2 = performance.now();
      tiled = stats.last?.tiles ?? null;
    } else {
      // (a screenshot is drawn straight onto the canvas, its own way: the next frame draws the kept picture again)
      const into = shot ? ctx : baseCtx;
      if (!shot) {
        if (base.width !== ctx.canvas.width || base.height !== ctx.canvas.height) (base.width = ctx.canvas.width), (base.height = ctx.canvas.height);
        baseCtx.setTransform(ctx.getTransform());
      }
      baseKey = shot ? null : key;
      let kept = false;
      ({ tiled, visible, t1, t2, retained: kept } = drawScene(into, editor, settings, assets, theme, dpr, cam, fc, vp, shot, !moving));
      // (a new picture being drawn a band at a time: the next frame goes on with it)
      if (kept && retained.busy) invalidate();
    }
    if (!shot) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "copy"; // (the picture replaces what was there, its see-through parts too)
      ctx.drawImage(base, 0, 0);
      ctx.restore();
    }
    // (the selection, hover and names below are only looked up when wanted: the drawn things' list is not kept with the picture)
    if (reuse) visible = null;
    // Selection outlines need the visible selected objects; query only when something is selected.
    // Inside a boolean group (ADR 0103) its members are drawn as outlines over its result, and are what can be selected.
    // The names above the items (ADR 0108, 0125): only looked for when the canvas has an item that can carry one.
    // (each overlay projects only the things it draws: the whole view's curves are in the tiles, not worked out again on every frame, B55)
    // (hidden while the view pans or zooms, as the hover outline: back once it rests, HOVER_REST_MS)
    // (of the selected, only what can carry a name: all of a selection of thousands was projected on every frame, the pointer's moves too)
    const labelledIn = (sel: ReadonlySet<string>): Set<string> => {
      const out = new Set<string>();
      if (sel.size < labelIds.size) { for (const id of sel) if (labelIds.has(id)) out.add(id); }
      else for (const id of labelIds) if (sel.has(id)) out.add(id);
      return out;
    };
    const labelList = !moving && labelIds.size && settings.get("ui.names") !== "off" ? (visible ?? visibleObjects(doc, index, editor, fc, vp, undefined, undefined, labelCandidates(labelIds, (id) => doc.get(id), labelledIn(editor.selection), settings.get("ui.names")))) : [];
    labels = itemLabels(labelList, editor.selection, vp, (h) => assetNames.get(h), settings.get("ui.names"));
    const members = editor.entered.length ? visibleObjects(doc, index, editor, fc, vp, undefined, { entered: editor.entered, mode: "members" }) : [];
    // (the selection's outlines and handles hide while the view moves too, as the hover outline and the names)
    // (kept while the view, the canvas, the selection and the preview stay: a pointer's move over thousands selected worked out every one of
    // them again, at 20 frames a second)
    const selKey = editor.selection.size && !moving ? [fc, vp.width, vp.height, doc.revision, selectionKey(editor.selection), editor.preview, editor.entered, visible] : null;
    const selected = !selKey
      ? []
      : selCache && selCache.key.length === selKey.length && selCache.key.every((v, i) => v === selKey[i])
        ? selCache.list
        : (selCache = { key: selKey, list: [...(visible ?? visibleObjects(doc, index, editor, fc, vp, undefined, undefined, editor.selection)).filter((po) => editor.selection.has(po.obj.id)), ...members.filter((po) => editor.selection.has(po.obj.id))] }).list;
    const cropping = editor.cropId ? selected.find((po) => po.obj.id === editor.cropId && po.obj.kind === "image") : undefined;
    if (cropping && (!shot || shot.overlays)) drawCropGhost(ctx, cropping, assets.get(rasterKey(cropping.obj as ImageObject)), vp);
    if (!shot || shot.overlays) {
      const words = selected.length === 1 && selected[0]!.obj.kind === "text" ? (selected[0]!.obj as TextObject).inShape?.shape : undefined;
      const owner = words !== undefined && (doc.get(words) as PathObject | undefined)?.params?.balloon ? visibleObjects(doc, index, null, fc, vp).find((p) => p.obj.id === words) : undefined;
      // (a picked sheet with auto layout: its gap and padding handles, not while it or something on it is being changed)
      const lh = editor.preview.kind === "none" || editor.preview.kind === "replace" ? layoutHandles(doc, selected) : null;
      // (a comic page or its panels selected: its gutter and corner handles, ADR 0206)
      // (only with something selected and a tool that shows them: nothing more is worked out on every frame of a pan or a zoom)
      let comicPage: PathObject | null = null;
      const ch = editor.selection.size && (editor.tool === "select" || editor.tool === "panel") && editor.preview.kind === "none" && !editor.comicKnife ? (comicPage = selectedComicPage(doc, editor)) ? comicHandles(doc, editor, selected.some((po) => isComicPage(po.obj)) ? selected : (visible ?? visibleObjects(doc, index, editor, fc, vp, undefined, undefined, new Set([comicPage.id])))) : null : null; // (only the selected page is worked out: the whole view on every frame made zooming with anything selected slow)
      drawOverlays(ctx, selected, editor, fc, vp, theme, members, labels, owner, lh && { handles: lh.handles, flow: lh.sheet.container.layout.flow }, ch?.handles);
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
      if (rows.length) hits = rows.flatMap((c) => all.filter((po) => po.obj.id === c.ids[0]).map((po) => (keyOf(c) === po.obj.id ? po : { ...po, obj: { ...po.obj, id: keyOf(c) } as CanvasObject })));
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
      visibleMs: tiled ? 0 : t2 - t1,
      drawMs: tiled ? t3 - t1 : t3 - t2,
      visibleCount: tiled ? tiled.visible : (visible?.length ?? 0),
      tiles: tiled,
    };
    stats.last = b;
    return b;
  };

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
    index, indexSync, tiles, retained, density, objectsUsers, fillUsersOf, invalidate, renderNow, draw,
    labels: (): ItemLabel[] => labels,
    agentPointerAt: () => agentPointerAt,
    draws: () => drawCount,
    /** After the next frame is drawn. */
    nextFrame: (): Promise<void> => new Promise((resolve) => frameWaiters.push(resolve)),
  };
}
