import * as D from "../core/dyadic";
import { lookAt } from "../core/camera";
import { DocumentStore } from "../doc/document-store";
import { deserializeObject, serializeWorld, type CanvasObject, type SerializedObject } from "../doc/model";
import { FrameIndex } from "../scene/frame-index";
import { syncIndex } from "../scene/spatial-index";
import type { AssetLibrary } from "../assets/asset-library";
import type { SceneTheme } from "../render/scene-renderer";
import type { ItemLabel } from "../render/item-label";
import type { CanvasActions } from "./canvas-commands";
import { EditorState } from "./editor-state";
import { renderExport } from "./export-render";
import { svgOfPage, svgShapes } from "./actions";
import { outlines } from "../assets/trace-colours";
import { normalizeUnit } from "../doc/edit-ops";
import { newObjectId, type ImageObject, type PathObject } from "../doc/model";
import { ViewState } from "./view-state";
import { type ViewBars, addCanvasView, dropBarActions, focusCanvasView, focusedCanvasView, setBarActions } from "../canvas/focus";
import { createFocusCycle } from "../interaction/item-navigation";
import type { TextEditor } from "../ui/text-editor";
import { pressCommand } from "../commands/registry";
import { KEY_COMMANDS, comboOfEvent } from "../settings/keymap";
import { boundsIn } from "../interaction/tool-geometry";

/** Whether one of the canvas's tools listens for a key (the combo its handlers hear, after the keymap). */
const canvasTakes = (e: KeyboardEvent): boolean => {
  const c = comboOfEvent(e);
  return !!c && KEY_COMMANDS.some((k) => k.scope === "canvas" && k.internal.includes(c));
};

/**
 * The Actions bar on a vector layer: only what works on a painting's shapes. Left out, as the canvas's own: Files (the library, exports
 * and notes: the layer has Save Vector Layer as SVG), Adjust (its panel is the canvas view's), Attach (to other things of a canvas); and
 * of the groups kept, View in library, Tag (the library's tags), Sheets (no sheets on a painting) and Hide (no hidden items there).
 */
const BAR_GROUPS = ["Objects", "Fill with", "Regions", "Edit shapes", "Arrange", "Selection", "Find"] as const;
const BAR_OFF = ["library", "tag", "sheetmenu", "hide"] as const;

/** Where a painting is seen (the painting's own words, src/painting/app.ts `ViewPose`; not imported: only its host reaches into it). */
interface ViewPose { cx: number; cy: number; zoom: number; angle: number; mirror: boolean }
interface VectorEditOptions { stage: HTMLElement; tools: HTMLElement; items: string; width: number; height: number; pose: ViewPose; commit(items: unknown[], title: string): void; undo(): void; redo(): void; picked(hex: string): void; snapBoxes(): ReadonlyArray<{ x0: number; y0: number; x1: number; y1: number }>; posed(p: ViewPose): void }
interface VectorEditor { pose(p: ViewPose): void; items(json: string): void; keys(e?: KeyboardEvent): boolean; fill(hex: string): boolean; info(): { tool: string; items: number; box: { x0: number; y0: number; x1: number; y1: number } | null }; close(): void }

/** A view of a canvas's parts, as the canvas's wiring takes them (app/main.ts `ViewParts`). */
export interface VectorViewParts { doc: DocumentStore; view: ViewState; editor: EditorState; index: FrameIndex; focus: { tap(): void }; labels: () => ItemLabel[]; active: () => boolean }

export interface VectorLayerDeps {
  assets(): AssetLibrary;
  theme(): SceneTheme;
  dpr(): number;
  /** The canvas engine for a view, drawn on a clear background (the painting shows through it). */
  engine(o: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; doc: DocumentStore; view: ViewState; editor: EditorState; shown(): boolean }): { index: FrameIndex; invalidate(): void; renderNow(): unknown; follow(editor: EditorState): () => void; labels(): ItemLabel[] };
  /** The canvas's own wiring of a surface (tools, keys, menu), with its own text editor. */
  wire(el: HTMLCanvasElement, now: () => VectorViewParts | null, editText: TextEditor["open"]): (p: VectorViewParts) => () => void;
  textEditor(host: HTMLElement, view: ViewState, doc: DocumentStore, editor: EditorState): TextEditor;
  actionsFor(doc: DocumentStore, editor: EditorState, view: ViewState, index: FrameIndex, focus: ReturnType<typeof createFocusCycle>): CanvasActions;
  barActionsFor(doc: DocumentStore, editor: EditorState, view: ViewState): object;
  /** The view every command and the floating toolbar act on until let go (the canvas's toolbar is the main view's otherwise). */
  hold(p: VectorViewParts, actions: CanvasActions, bars: ViewBars): () => void;
  /** The floating toolbar (`#toolbar`): shown over the painting while its vector layer is edited, then put back. */
  toolbar: HTMLElement;
}

/** The items of a vector layer from its JSON (what cannot be read is left out). */
function itemsOf(json: string): CanvasObject[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  const out: CanvasObject[] = [];
  for (const s of Array.isArray(raw) ? raw : []) {
    try {
      out.push(deserializeObject(s as SerializedObject));
    } catch {
      /* (an item of another frame, or not one: left out) */
    }
  }
  return out;
}
const docOf = (json: string): DocumentStore => {
  const doc = new DocumentStore();
  doc.load(itemsOf(json));
  return doc;
};

/**
 * A painting's vector layers (src/painting/: kind "vector"): the canvas's own items, in the painting's pixels (one canvas unit a pixel, the
 * painting's top left at the origin). Drawn by the canvas's renderer, and edited by the canvas's own view, tools, menu and floating toolbar,
 * laid over the painting and seen as it is; each change is one undo step of the painting.
 */
export function vectorLayers(d: VectorLayerDeps): { picture(items: string, width: number, height: number): Promise<HTMLCanvasElement | null>; svg(items: string, width: number, height: number): string | null; fromSvg(svg: string, width: number, height: number): string | null; shape(items: string, alpha: Uint8Array, width: number, height: number, colour: string): string | null; edit(o: VectorEditOptions): VectorEditor | null } {
  let count = 0;
  return {
    // (a selection's outline, at half its coverage as its marching ants, as a path with a 1 px outline of the colour and no fill, on top of the items)
    shape(items, alpha, width, height, colour) {
      const sub = outlines((x, y) => x >= 0 && y >= 0 && x < width && y < height && alpha[y * width + x]! > 127, width, height, 0, 0.5);
      if (!sub.length) return null;
      const doc = docOf(items), all = [...doc.all()];
      const o = normalizeUnit({ id: newObjectId(), kind: "path", anchor: { x: D.ZERO, y: D.ZERO }, unit: 0, z: Math.max(0, ...all.map((x) => x.z)) + 1, opacity: 1, attachmentTargetId: null, sub, fill: null, stroke: colour, width: 1, name: "Selection" } as PathObject);
      return JSON.stringify([...all, o].map(serializeWorld));
    },
    svg: (items, width, height) => svgOfPage(docOf(items), { w: width, h: height }),
    // (an SVG over the whole painting as a vector layer's items: placed as the canvas's Make vector copy places a picture's, over the painting's box)
    fromSvg(svg, width, height) {
      const doc = new DocumentStore(), view = new ViewState(() => doc.space), editor = new EditorState();
      const over = { id: newObjectId(), kind: "image", anchor: { x: D.ZERO, y: D.ZERO }, unit: 0, z: 0, opacity: 1, attachmentTargetId: null, w: width, h: height, pixelW: width, pixelH: height } as unknown as ImageObject;
      const objs = svgShapes(doc, editor, view, svg, over);
      return objs?.length ? JSON.stringify(objs.map(serializeWorld)) : null;
    },
    async picture(items, width, height) {
      const doc = docOf(items), index = new FrameIndex(() => doc.space), off = syncIndex(doc, index);
      try {
        const ids = new Set([...doc.all()].map((o) => o.id));
        const world = doc.space.world;
        return await renderExport({ doc, index, assets: d.assets(), theme: d.theme() }, { kind: "selection", name: "Vector layer", frame: world, min: { x: D.ZERO, y: D.ZERO }, max: { x: D.fromNumber(width), y: D.fromNumber(height) }, ids, ratio: width / height, vectors: null, original: null }, width, height, "transparent");
      } catch {
        return null;
      } finally {
        off();
      }
    },
    edit(o) {
      const id = `vector:${++count}`;
      const box = document.createElement("div");
      box.className = "pt-vector";
      box.dataset["testid"] = "painting-vector";
      const canvas = document.createElement("canvas");
      canvas.className = "pt-vector-canvas";
      canvas.tabIndex = 0;
      canvas.setAttribute("aria-label", "Vector layer: the canvas's tools, keys and menu");
      box.append(canvas);
      o.stage.append(box);
      const ctx = canvas.getContext("2d")!;
      const doc = docOf(o.items);
      const view = new ViewState(() => doc.space);
      const editor = new EditorState();
      editor.setTool("select");
      // (the canvas's magnet catches on the painting's edges and its other layers too, in its pixels: one canvas unit a pixel)
      editor.snapBoxes = () => o.snapBoxes().map((b) => ({ min: { x: D.fromNumber(b.x0), y: D.fromNumber(b.y0) }, max: { x: D.fromNumber(b.x1), y: D.fromNumber(b.y1) } }));
      const engine = d.engine({ canvas, ctx, doc, view, editor, shown: () => box.isConnected });
      const focus = createFocusCycle(doc, view, editor, () => true);
      const text = d.textEditor(box, view, doc, editor);
      const parts: VectorViewParts = { doc, view, editor, index: engine.index, focus, labels: engine.labels, active: () => focusedCanvasView() === id };
      const offTools = d.wire(canvas, () => parts, (t, at, b) => text.open(t, at, b))(parts);
      // (its history is the painting's: undo and redo there; each change here is one step of it)
      const actions = d.actionsFor(doc, editor, view, engine.index, focus);
      const own: CanvasActions = { ...actions, undo: o.undo, redo: o.redo, canUndo: () => true, canRedo: () => true };
      const offView = addCanvasView(id, own, editor, doc);
      setBarActions(id, d.barActionsFor(doc, editor, view));
      // (the Actions bar and the chips by the selection stand over the painting, as on the canvas, with what works on its shapes)
      const offStage = d.hold(parts, own, { host: box, groups: BAR_GROUPS, off: BAR_OFF });
      let loading = false;
      const offDoc = doc.subscribe((source) => {
        if (source !== "do" || loading) return;
        o.commit([...doc.all()].map(serializeWorld), doc.lastLabel ?? "Edit shapes");
      });
      // (the floating toolbar comes with it, its tools in the painting's toolbox (one set of tools there), and both go back where they were)
      const home = d.toolbar.parentElement, next = d.toolbar.nextSibling;
      box.append(d.toolbar);
      const rail = d.toolbar.querySelector<HTMLElement>(":scope > .rail"), railNext = rail?.nextSibling ?? null;
      if (rail) o.tools.append(rail);
      o.tools.classList.add("pt-vector-tools");
      // ---- seen as the painting is: its pixel at the stage's middle, its zoom, its turn and mirror; and the other way when the canvas's keys or wheel move it
      let posed = "";
      // (the turn read as 0 to 360 on both sides: the canvas keeps it from -180 to 180, the painting from 0 to 360)
      const keyOf = (p: ViewPose): string => `${p.cx.toFixed(3)},${p.cy.toFixed(3)},${p.zoom.toPrecision(5)},${(((p.angle % 360) + 360) % 360).toFixed(2)},${p.mirror}`;
      const size = (): void => {
        const room = box.getBoundingClientRect(), r = view.surfaceFor({ width: room.width, height: room.height }), { deg, mirror } = view.turn, dpr = d.dpr();
        const cw = Math.max(1, Math.round(r.width * dpr)), ch = Math.max(1, Math.round(r.height * dpr)), resized = canvas.width !== cw || canvas.height !== ch;
        // (a new size clears the canvas: only when it changes, and then drawn again at once, before the screen shows it: a panel dragged
        // wider showed the shapes gone until the next frame, frame after frame)
        if (resized) (canvas.width = cw), (canvas.height = ch);
        canvas.style.cssText = `width:${r.width}px;height:${r.height}px;left:${(room.width - r.width) / 2}px;top:${(room.height - r.height) / 2}px;${deg || mirror ? `transform:rotate(${deg}deg) scaleX(${mirror ? -1 : 1})` : ""}`;
        view.setViewport({ width: r.width, height: r.height });
        engine.invalidate();
        if (resized) engine.renderNow();
      };
      const pose = (p: ViewPose): void => {
        const key = keyOf(p);
        if (key === posed) return;
        posed = key;
        view.setTurn(p.angle, p.mirror);
        const level = Math.log2(p.zoom), zi = Math.floor(level);
        view.setWorldCamera(lookAt({ x: D.fromNumber(p.cx), y: D.fromNumber(p.cy) }, zi, level - zi));
      };
      view.onTurn = size;
      const ro = new ResizeObserver(size);
      ro.observe(box);
      size();
      pose(o.pose);
      const offPose = view.subscribe(() => {
        const cam = view.worldCamera(), p: ViewPose = { cx: D.toNumber(cam.center.x), cy: D.toNumber(cam.center.y), zoom: 2 ** (cam.zi + cam.zf), angle: view.turn.deg, mirror: view.turn.mirror };
        const key = keyOf(p);
        if (key === posed) return;
        posed = key;
        o.posed(p);
      });
      const offFollow = engine.follow(editor);
      // (the painting's Colour panel shows the first selected shape's plain fill, read when the selection changes)
      const fillOf = (k: string): unknown => (doc.get(k) as { fill?: unknown } | undefined)?.fill;
      let picked = "";
      const offPicked = editor.subscribe(() => {
        const sel = [...editor.selection], key = sel.join(" ");
        if (key === picked) return;
        picked = key;
        const f = sel.map(fillOf).find((x) => x !== undefined);
        if (typeof f === "string" && /^#[0-9a-f]{6}/i.test(f)) o.picked(f.slice(0, 7).toLowerCase());
      });
      // (its keys stay the painting's once something of the painting's own is pressed, and come back with a press here, or in a menu or popover opened from here)
      let here = false;
      const away = (e: PointerEvent): void => {
        const t = e.target as Element | null;
        if (!box.contains(t) && !o.tools.contains(t) && !t?.closest?.(".colour-pop, [role=menu], [role=listbox], dialog")) here = false;
      };
      const press = (): void => void ((here = true), focusCanvasView(id));
      // view-state: (pressed: the canvas's commands, keys and floating toolbar act on the vector layer)
      box.addEventListener("pointerdown", press, true);
      // view-state: (its tools, in the painting's toolbox, are the vector layer's too)
      o.tools.addEventListener("pointerdown", press, true);
      // view-state: (something else pressed: the painting's keys again)
      window.addEventListener("pointerdown", away, true);
      focusCanvasView(id);
      return {
        pose,
        items(json) {
          const keep = [...editor.selection];
          loading = true;
          try {
            doc.load(itemsOf(json));
          } finally {
            loading = false;
          }
          editor.select(keep.filter((k) => doc.get(k)));
          engine.invalidate();
        },
        // (a key none of the canvas's tools listens for, Tab among them, is the painting's view's, but not while text is typed here)
        keys: (e) => here && focusedCanvasView() === id && (!e || text.isOpen || canvasTakes(e)),
        fill(hex) {
          const sel = [...editor.selection].filter((k) => fillOf(k) !== undefined);
          if (!sel.length) return false;
          // (already that colour: no step to undo)
          if (sel.every((k) => String(fillOf(k)).toLowerCase() === hex.toLowerCase())) return true;
          focusCanvasView(id);
          return pressCommand("paint.set", { which: "fill", paint: hex });
        },
        // (box: round all its items, in the painting's px, as the tests read where a shape went)
        info: () => {
          let box: { x0: number; y0: number; x1: number; y1: number } | null = null;
          for (const it of doc.all()) {
            const b = boundsIn(it, doc.space.world), [x0, y0, x1, y1] = [D.toNumber(b.min.x), D.toNumber(b.min.y), D.toNumber(b.max.x), D.toNumber(b.max.y)];
            box = box ? { x0: Math.min(box.x0, x0), y0: Math.min(box.y0, y0), x1: Math.max(box.x1, x1), y1: Math.max(box.y1, y1) } : { x0, y0, x1, y1 };
          }
          return { tool: editor.tool, items: [...doc.all()].length, box };
        },
        close() {
          if (text.isOpen) text.commit();
          window.removeEventListener("pointerdown", away, true);
          o.tools.removeEventListener("pointerdown", press, true);
          o.tools.classList.remove("pt-vector-tools");
          if (rail) d.toolbar.insertBefore(rail, railNext);
          ro.disconnect();
          offPose();
          offFollow();
          offPicked();
          offDoc();
          offTools();
          offStage();
          offView();
          dropBarActions(id);
          if (home) home.insertBefore(d.toolbar, next);
          if (focusedCanvasView() === id) focusCanvasView("main");
          box.remove();
        },
      };
    },
  };
}
