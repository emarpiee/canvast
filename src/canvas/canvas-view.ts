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
import { EditorState } from "../app/editor-state";
import { renderFrame } from "../render/canvas2d-renderer";
import type { Theme } from "../render/canvas2d-renderer";
import { batchRuns, drawObjects, drawOverlays, drawCropGhost } from "../render/scene-renderer";
import { strokeLineWidth } from "../render/draw-objects";
import type { ProjectedObject } from "../render/projection";
import { coverObject, projectObject } from "../render/projection";
import { TileCache } from "../render/tile-cache";
import { adjustReach } from "../render/adjust-shape";
import { DensityLayer } from "../render/density";
import type { SceneTheme } from "../render/scene-renderer";
import { hiddenInView, previewState, visibleObjects } from "../render/scene-view";
import { ScenePicture, dragShift } from "../render/scene-worker-client";
import * as D from "../core/dyadic";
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
import { descendantsOf, isContainer } from "../doc/containers";
import { hasShadow, needsNeighbours } from "../doc/adjust";
import { AssetNames } from "../app/asset-names";
import { isLabelled, itemLabels, labelCandidates } from "../render/item-label";
import { drawReveal, drawRevealBox, drawRevealOutlines, revealWords } from "../render/reveal";
import type { ItemLabel } from "../render/item-label";
import { SettingsStore } from "../settings/settings";

/** A drag of more things than this is drawn once into a picture and slid, not drawn again every frame. */
const SLIDE_MIN = 200;
/** How far (CSS px) a slid picture is carried before it is drawn again at the drag's place (what came in past the view's edge shows then). */
const SLIDE_PX = 160;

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
  // A large canvas is drawn off the page (ADR 0210): the page shows its picture, and draws only what changes now.
  const picture = new ScenePicture(doc, () => invalidate());
  // Content too small to draw individually is shown as a density preview (ADR 0010).
  const density = new DensityLayer();
  /** Which objects are sheets (kept up to date from the changes), and the names drawn above them as last painted. */
  const labelIds = new Set<string>(); // the items that can carry a name above them (item-label.ts)
  let labels: ItemLabel[] = [];
  let framesSeen: Frame[] = [];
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
    const wide = changed !== null && (sheets.length > 0 || [...changed].some((id) => doc.get(id)?.gen !== undefined));
    // (unless whatever is on the changed sheets, and the sheets of the changed pattern pieces, changed with them: a sheet copied or moved
    // whole, as an Alt-drag of the guidelines, needs only the tiles it was and is in; redrawn all, 900 copies froze the drop for 190 ms)
    const whole = (): boolean => {
      const ups = new Set([...sheets, ...[...changed!].flatMap((id) => { const o = doc.get(id); return o?.gen !== undefined && o.parent !== undefined ? [o.parent] : []; })]);
      return [...ups].every((id) => changed!.has(id)) && descendantsOf(doc.all(), new Set(sheets)).every((id) => changed!.has(id));
    };
    const pattern = wide && !whole();
    tiles.invalidate(pattern ? null : more.length ? new Set([...changed!, ...more]) : changed);
  });
  // Objects with a blend mode (ADR 0047): tiles hold paint without its backdrop, so a view that shows one is drawn directly.
  // So is one with a blur, sharpen or grain on a shape or text: it needs what lies beyond a tile's edge, so a tile would show seams.
  const needsDirect = (o: CanvasObject | undefined): boolean => !!o && (!!o.blend || (o.kind !== "image" && needsNeighbours(o.adjust)) || hasShadow(o.adjust));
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

  let scheduled = false;
  /** How long the view rests after a pan or zoom before the hover outline shows again (ms). */
  const HOVER_REST_MS = 150;
  let frameWaiters: Array<() => void> = [];

  const invalidate = (): void => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(draw);
  };

  // (the hover outline waits while the view pans or zooms, so the picture moves clean; cameras are replaced, never changed, on a move)
  /** What a gesture lifts off the tiles (drawn directly over them until it ends). */
  let lifted: ReadonlySet<ObjectId> | null = null;
  /** A drag of many things drawn once and slid (see SLIDE_MIN). */
  let liftPic: { key: string; ids: ReadonlySet<ObjectId> | null; sx: number; sy: number; canvas: HTMLCanvasElement; at: [number, number] } | null = null;
  let lastCam: unknown = null, movedAt = -Infinity, hoverTimer: ReturnType<typeof setTimeout> | null = null;
  let backdrop: ({ f: Frame } & ReturnType<typeof worldBackdrop>) | null = null;
  /** Where the AI agent's pointer was last drawn (its next move glides from there). */
  let agentPointerAt: { x: number; y: number } | null = null;
  /** Render synchronously and return the timing breakdown. */
  /** The selection's outlines as measured at a drag's first frame, and how far the drag had gone then (CSS px). */
  let selCache: { key: string; list: ProjectedObject[]; labels: ItemLabel[]; at: [number, number] } | null = null;
  let selRest: { key: unknown[]; list: ProjectedObject[] } | null = null;
  let hoverRest: { key: unknown[]; list: ProjectedObject[] } | null = null;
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
    if (moving && !hoverTimer) hoverTimer = setTimeout(() => ((hoverTimer = null), invalidate()), HOVER_REST_MS);
    // (the bars by the selection hide while the view moves, the owner's ask: they read it after each frame (`drawn`), and the frame at rest
    // comes from the timer above. Never `editor.changed()` here: it drew every panel again, and a name being typed in one was lost)
    editor.viewMoving = moving;
    const vp = view.viewport;
    // Axes and landmarks are world-frame content, re-expressed in the camera frame (once per frame change).
    if (backdrop?.f !== fc.f) backdrop = { f: fc.f, ...worldBackdrop(fc.f, LANDMARKS) };
    renderFrame(ctx, cam, vp, dpr, theme, backdrop!.landmarks, backdrop!.origin, shot && !shot.pattern ? "none" : settings.get("ui.pattern"), !shot?.transparent);
    density.draw(ctx, index.views(fc), index.dots(fc), vp, doc.revision);
    const t1 = performance.now();
    // Previews (move/resize in progress) change committed objects' appearance: draw directly.
    let runs: Map<ProjectedObject, number> | undefined;
    let runsOf: readonly ProjectedObject[] | null = null; // (the list `runs` was made from: tiles built from another query get their own)
    let blendShown = false;
    for (const id of blended) {
      const o = doc.get(id);
      if (!o || o.hidden) continue;
      const oc = cameraIn(fc, o.frame ?? doc.space.world);
      if (isCoarse(fc, o.frame ?? doc.space.world) || (oc && projectObject(o, oc, vp, { keepTiny: true }))) {
        blendShown = true;
        break;
      }
    }
    /** Extra CSS px round an object's box for antialiasing, line width and adjustments. */
    // (the last frames the view was in: a tile set made in one is still shown scaled once a zoom crosses into the next)
    if (framesSeen[0] !== fc.f) framesSeen = [fc.f, ...framesSeen.filter((f) => f !== fc.f)].slice(0, 32);
    const reach = (po: ProjectedObject): number => (po.obj.kind === "stroke" ? strokeLineWidth(po) / 2 + 2 : 2) + adjustReach(po);
    // (drawn off the page: the picture, and over it what a gesture changes and what changed since it was asked for, from the document now)
    const ps = !shot && !blendShown && picture.active ? previewState(doc, editor) : null;
    // (a drag that only moves things: they are drawn once off the page and moved there; anything else that changes is drawn here. What follows
    // a dragged thing (the words in a shape) moves with it when it is dragged too)
    const mv = editor.preview.kind === "move" ? editor.preview : null;
    const dragged = editor.previewIds();
    const drag = ps && mv && [...ps.derived.keys()].every((id) => dragged.has(id)) ? mv : null;
    const off = ps ? picture.show(ctx, fc, vp, dpr, theme, ps.previewIds, drag) : null;
    if (!ps) picture.rest();
    if (off) tiles.free(); // (drawn off the page: the page's tiles are not used, and given back)
    if (off?.live.size) drawObjects(ctx, visibleObjects(doc, index, editor, fc, vp, undefined, undefined, off.live), assets, vp, dpr, theme);
    // While something is dragged, turned or stretched (drawn directly here), the rest still comes from the tiles: they are made once without
    // what is lifted, and given it back when the gesture ends. Drawing everything on each frame of a drag of a few things on a canvas of
    // thousands took 300 ms a frame. (What is lifted is drawn over the rest until it is let go.)
    // (not with the painter: it slides its own picture of a drag)
    const lift = !off && !picture.active && !blendShown && editor.preview.kind !== "none" ? previewState(doc, editor) : null;
    const liftIds: ReadonlySet<ObjectId> | null = lift ? new Set([...lift.previewIds, ...lift.derived.keys()]) : null;
    if ((liftIds?.size ?? 0) !== (lifted?.size ?? 0) || (liftIds && lifted && [...liftIds].some((id) => !lifted!.has(id)))) {
      // (let go: their tiles are kept while the new ones are built, and they are drawn over them meanwhile, below)
      tiles.settle(lifted && !liftIds?.size ? lifted : new Set());
      tiles.invalidate(new Set([...(lifted ?? []), ...(liftIds ?? [])]));
      lifted = liftIds?.size ? liftIds : null;
    }
    tiles.leftOut = (id) => !!lifted?.has(id);
    const tiled =
      !off && (editor.preview.kind === "none" || !!liftIds?.size) && !blendShown
        ? tiles.draw(
            ctx,
            cam,
            fc.f.id,
            vp,
            dpr,
            (infl, within) => {
              const l = visibleObjects(doc, index, null, fc, infl, undefined, undefined, undefined, within);
              return lifted ? l.filter((po) => !lifted!.has(po.obj.id)) : l;
            },
            (c, list, all, infl) => drawObjects(c, list, assets, infl, dpr, theme, all === runsOf ? runs : ((runsOf = all), (runs = batchRuns(all)))),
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
                  return drawObjects(c, list, assets, infl, dpr, theme, lastRuns);
                },
              };
            },
            // Zooming out with no set that covers the view: what lies outside the scaled tiles is drawn directly, clipped to that border.
            (layer, hole) => {
              // (only what reaches past the hole is projected: projecting all the view flattened every curve again at each step of a zoom out)
              const all = visibleObjects(doc, index, null, fc, vp, undefined, undefined, undefined, { minX: 0, minY: 0, maxX: vp.width, maxY: vp.height, hole: { minX: hole.l, minY: hole.t, maxX: hole.r, maxY: hole.b } });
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
              drawObjects(c, out, assets, vp, dpr, theme, batchRuns(all));
              c.restore();
            },
            (id) => {
              const g = framesSeen.find((f) => f.id === id);
              return g ? cameraIn(fc, g) : null;
            },
          )
        : null;
    if (tiled && liftIds?.size) {
      // A drag that only moves many things: drawn once into a picture and slid with the drag (drawn again when the view moves, or the drag
      // has carried it SLIDE_PX: what came in from past the edge then shows), not drawn again on every frame.
      const slide = liftIds.size > SLIDE_MIN && mv && [...lift!.derived.keys()].every((id) => dragged.has(id)) ? mv : null;
      if (slide) {
        const [sx, sy] = dragShift(fc, slide);
        const key = `${fc.f.id}|${D.toString(fc.x)}|${D.toString(fc.y)}|${fc.z}|${vp.width}x${vp.height}|${dpr}`;
        if (!liftPic || liftPic.key !== key || liftPic.ids !== lifted || Math.hypot(sx - liftPic.sx, sy - liftPic.sy) > SLIDE_PX) {
          const c = liftPic?.canvas ?? document.createElement("canvas");
          c.width = ctx.canvas.width; // (also clears it)
          c.height = ctx.canvas.height;
          const g = c.getContext("2d")!;
          g.setTransform(ctx.getTransform());
          drawObjects(g, visibleObjects(doc, index, editor, fc, vp, undefined, undefined, liftIds), assets, vp, dpr, theme);
          liftPic = { key, ids: lifted, sx, sy, canvas: c, at: [0, 0] };
        }
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        liftPic.at = [Math.round((sx - liftPic.sx) * dpr), Math.round((sy - liftPic.sy) * dpr)];
        ctx.drawImage(liftPic.canvas, ...liftPic.at);
        ctx.restore();
      } else drawObjects(ctx, visibleObjects(doc, index, editor, fc, vp, undefined, undefined, liftIds), assets, vp, dpr, theme);
    }
    // Just let go: over the tiles kept until theirs are built (they never held them), the things are drawn where they landed, from the
    // drag's own picture when it slid them (it is where the drop put them), else directly; only there, so nothing shows twice.
    const st = tiled && !liftIds?.size ? tiles.settling : null;
    if (st?.ids.size) {
      ctx.save();
      const t0 = ctx.getTransform();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.beginPath();
      for (const [x, y, w, h] of st.rects) ctx.rect(x, y, w, h);
      ctx.clip();
      if (liftPic?.ids === st.ids && liftPic.key === `${fc.f.id}|${D.toString(fc.x)}|${D.toString(fc.y)}|${fc.z}|${vp.width}x${vp.height}|${dpr}`) ctx.drawImage(liftPic.canvas, ...liftPic.at);
      else {
        ctx.setTransform(t0);
        drawObjects(ctx, visibleObjects(doc, index, editor, fc, vp, undefined, undefined, st.ids), assets, vp, dpr, theme);
      }
      ctx.restore();
    } else if (liftPic && !(tiled && liftIds?.size)) liftPic = null;
    let visible: ReturnType<typeof visibleObjects> | null = null;
    let t2 = performance.now();
    if (!tiled && !off) {
      const direct0 = performance.now();
      visible = visibleObjects(doc, index, editor, fc, vp);
      t2 = performance.now();
      const heavy = tiles.heavy;
      if (visible.length && (heavy || visible.some((po) => isBackdrop(po.obj)))) {
        // (on a layer of their own: an adjustment shape adjusts objects only, not the grid under them; a view heavy in curves is drawn there by
        // the processor, as its tiles are, B55. One canvas per kind: a canvas keeps the kind it was first given)
        const own = heavy ? (objectsSoft ??= document.createElement("canvas")) : (objectsLayer ??= document.createElement("canvas"));
        own.width = ctx.canvas.width; // (also clears it)
        own.height = ctx.canvas.height;
        const oc = own.getContext("2d", heavy ? { willReadFrequently: true } : undefined)!;
        oc.setTransform(ctx.getTransform());
        drawObjects(oc, visible, assets, vp, dpr, theme);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(own, 0, 0);
        ctx.restore();
      } else drawObjects(ctx, visible, assets, vp, dpr, theme);
      tiles.directMs = performance.now() - direct0; // (a view slow to draw directly zooms over its scaled tiles instead)
    }
    // Selection outlines need the visible selected objects; query only when something is selected.
    // Inside a boolean group (ADR 0103) its members are drawn as outlines over its result, and are what can be selected.
    // The names above the items (ADR 0108, 0125): only looked for when the canvas has an item that can carry one.
    // (each overlay projects only the things it draws: the whole view's curves are in the tiles, not worked out again on every frame, B55)
    // (hidden while the view pans or zooms, as the hover outline: back once it rests, HOVER_REST_MS)
    const members = editor.entered.length ? visibleObjects(doc, index, editor, fc, vp, undefined, { entered: editor.entered, mode: "members" }) : [];
    // (the selection's outlines and handles hide while the view moves too, as the hover outline and the names)
    // (a drag that only moves things: its outlines and names measured once, at its first frame, and moved by it after: as its things, drawn off
    // the page)
    const selKey = drag ? `${doc.revision}|${fc.f.id},${D.toString(fc.x)},${D.toString(fc.y)},${fc.z}|${vp.width}x${vp.height}|${[...editor.selection].join(",")}` : "";
    const reuse = !!drag && !moving && !members.length && selCache?.key === selKey;
    const shift = drag ? dragShift(fc, drag) : null;
    // (at rest, the selected things' places are kept until the document, the view or the editor changes: a hover redraws the frame,
    // and each frame projected everything in view to find them)
    const restKey = !drag && editor.selection.size && !moving && !members.length ? [doc.revision, fc, vp, editor.rev, editor.preview, editor.selection.size] : null;
    const selected = reuse
      ? selCache!.list
      : restKey && selRest && selRest.key.every((k, i) => k === restKey[i])
        ? selRest.list
        : editor.selection.size && !moving
          ? [...(visible ?? visibleObjects(doc, index, editor, fc, vp, undefined, undefined, editor.selection)).filter((po) => editor.selection.has(po.obj.id)), ...members.filter((po) => editor.selection.has(po.obj.id))]
          : [];
    if (restKey) selRest = { key: restKey, list: selected };
    const selShift: [number, number] = reuse && shift ? [shift[0] - selCache!.at[0], shift[1] - selCache!.at[1]] : [0, 0];
    if (reuse) labels = selCache!.labels.map((l) => (dragged.has(l.id) ? { ...l, x: l.x + selShift[0], y: l.y + selShift[1] } : l));
    else {
      const labelList = !moving && labelIds.size && settings.get("ui.names") !== "off" ? (visible ?? visibleObjects(doc, index, editor, fc, vp, undefined, undefined, labelCandidates(labelIds, (id) => doc.get(id), editor.selection, settings.get("ui.names")))) : [];
      labels = itemLabels(labelList, editor.selection, vp, (h) => assetNames.get(h), settings.get("ui.names"));
    }
    if (!drag) selCache = null;
    else if (!reuse) selCache = { key: selKey, list: selected, labels, at: shift! };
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
      drawOverlays(ctx, selected, editor, fc, vp, theme, members, labels, owner, lh && { handles: lh.handles, flow: lh.sheet.container.layout.flow }, ch?.handles, selShift);
    }
    // What a click would pick, outlined under the pointer (a thing on a sheet: its whole outline, cut part too).
    const hoverCam = editor.hoverBox ? cameraIn(fc, editor.hoverBox.frame ?? doc.space.world) : null;
    if (moving) {
      // (no hover outline while the view moves)
    } else if (editor.hoverBox && hoverCam && !editor.revealIds && !editor.revealAt && (!shot || shot.overlays)) {
      const a = worldToScreen(hoverCam, vp, editor.hoverBox.min), b = worldToScreen(hoverCam, vp, editor.hoverBox.max);
      drawRevealBox(ctx, { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) }, theme);
    } else if (editor.hoverIds && !editor.revealIds && !editor.revealAt && (!shot || shot.overlays)) {
      // (kept while the same things are under the pointer and nothing else changes: each hover frame projected everything in view)
      const hk = [doc.revision, fc, vp, editor.preview, editor.hoverIds];
      if (!hoverRest || !hoverRest.key.every((k, i) => k === hk[i])) {
        const all = visible ?? visibleObjects(doc, index, editor, fc, vp, undefined, undefined, editor.hoverIds);
        hoverRest = { key: hk, list: all.filter((po) => editor.hoverIds!.has(po.obj.id)) };
      }
      drawRevealOutlines(ctx, hoverRest.list, theme, true);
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
      visibleCount: tiled ? tiled.visible : visible?.length ?? 0,
      tiles: tiled,
    };
    stats.last = b;
    if (!off && !shot) picture.counted(b.visibleCount); // (drawn here: how busy the view is decides who draws the next)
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
    const off = [doc.subscribe(() => invalidate()), view.subscribe(() => invalidate()), editor.subscribe(() => invalidate()), editor.subscribeRedraw(() => invalidate())];
    return () => off.forEach((f) => f());
  };
  return {
    follow,
    index, indexSync, tiles, picture, density, objectsUsers, fillUsersOf, invalidate, renderNow, draw,
    labels: (): ItemLabel[] => labels,
    agentPointerAt: () => agentPointerAt,
    draws: () => drawCount,
    /** After the next frame is drawn. */
    nextFrame: (): Promise<void> => new Promise((resolve) => frameWaiters.push(resolve)),
  };
}
