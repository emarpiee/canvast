import { TILE, TileBank, tileDiff, tileOf, tilesIn, type TileMap } from "./tiles";
import { type Brush, dabFlow, dabSize } from "./brushes";
import { type Curve, curveAt } from "./curve";
import { type Dab, type StrokePoint, dabBox, placeDabs } from "./stroke";
import { Coverage, rgbOf } from "./raster";

/**
 * A painting: layers of pixels, a selection, and the history of what was done. Pixels are drawn with the browser's 2D canvas, which the
 * graphics card runs when there is a usable one and the processor otherwise, so the same painting looks the same everywhere. Every change
 * goes through `change()`, which keeps the squares it touched as new versions (tiles.ts): undo, redo and checkpoints hold versions, never
 * copies of whole layers.
 */
export type Canvas = HTMLCanvasElement;
export type Ctx = CanvasRenderingContext2D;

export const BLEND_MODES = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity", "add", "erase"] as const;
export type BlendMode = (typeof BLEND_MODES)[number];
export const BLEND_NAMES: Record<BlendMode, string> = {
  normal: "Normal", multiply: "Multiply", screen: "Screen", overlay: "Overlay", darken: "Darken", lighten: "Lighten", "color-dodge": "Colour dodge",
  "color-burn": "Colour burn", "hard-light": "Hard light", "soft-light": "Soft light", difference: "Difference", exclusion: "Exclusion", hue: "Hue",
  saturation: "Saturation", color: "Colour", luminosity: "Luminosity", add: "Addition", erase: "Erase",
};
export const gco = (b: BlendMode): GlobalCompositeOperation => (b === "normal" ? "source-over" : b === "add" ? "lighter" : b === "erase" ? "destination-out" : b);

/** The largest side of a painting, in px (one 8192 × 8192 layer is about 256 MB). */
export const MAX_SIDE = 8192;

export interface LayerMeta {
  id: string;
  name: string;
  kind: "paint" | "group";
  visible: boolean;
  locked: boolean;
  /** Paint only where the layer has paint already. */
  alphaLock: boolean;
  /** Shown only where the layers under it (in its group) have paint: a clipping layer. */
  inherit?: boolean;
  /** A colour label, 1 to 8 (none: 0 or absent), to find layers by. */
  label?: number;
  opacity: number;
  blend: BlendMode;
  /** A paint layer's squares (their versions). */
  tiles?: TileMap;
  /** A group's layers, the lowest first. */
  children?: LayerMeta[];
}

/** The state of a painting at one moment: what undo and redo go back to. */
interface Snapshot {
  nodes: LayerMeta[];
  active: string;
  selection: number | null;
  refs: number;
}

interface Step {
  title: string;
  before: Snapshot;
  after: Snapshot;
  /** Strokes it painted (the recorder counts them). */
  strokes: number;
}

export interface Checkpoint {
  id: string;
  name: string;
  at: number;
  tiles: TileMap;
}

export type SelectMode = "replace" | "add" | "subtract" | "intersect";
export const SELECT_MODES: readonly SelectMode[] = ["replace", "add", "subtract", "intersect"];

/** What a stroke paints with. */
export interface StrokeStyle {
  brush: Brush;
  size: number;
  opacity: number;
  colour: string;
  erase: boolean;
  curve: Curve;
  /** How the stroke mixes with the layer (normal when left out). */
  blend?: BlendMode;
  /** A turn of the tip in degrees, counter-clockwise, added to the stroke's own direction. */
  angle?: number;
}

/** How many undo steps a painting keeps unless told otherwise (`undoKept`). */
const UNDO_KEPT = 200;

export const makeCanvas = (w: number, h: number): Canvas => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};
export const ctxOf = (c: Canvas): Ctx => c.getContext("2d", { willReadFrequently: false })!;

const cloneMeta = (n: LayerMeta): LayerMeta => ({ ...n, ...(n.tiles ? { tiles: new Map(n.tiles) } : {}), ...(n.children ? { children: n.children.map(cloneMeta) } : {}) });
function* walk(nodes: readonly LayerMeta[]): Generator<LayerMeta> {
  for (const n of nodes) {
    yield n;
    if (n.children) yield* walk(n.children);
  }
}

let idCounter = 0;
export const newId = (prefix: string): string => `${prefix}${Date.now().toString(36)}${(idCounter++).toString(36)}`;

export class Painting {
  readonly width: number;
  readonly height: number;
  /** The layers, the lowest first. */
  nodes: LayerMeta[] = [];
  active = "";
  readonly canvases = new Map<string, Canvas>();
  /** What is selected (its alpha), or null: everything. */
  selection: Canvas | null = null;
  private readonly bank = new TileBank<Canvas>();
  private readonly selBank = new TileBank<Canvas>();
  private selVersion: number | null = null;
  private head: Snapshot;
  private readonly undoSteps: Step[] = [];
  private readonly redoSteps: Step[] = [];
  readonly checkpoints = new Map<string, Checkpoint[]>();
  /** The picture of every visible layer together (what is shown and saved). */
  readonly comp: Canvas;
  /** Strokes painted and not undone (the recorder's count). */
  strokes = 0;
  /** Called after every change with the box that changed (null: all of it). */
  onChange: (box: Box | null) => void = () => undefined;
  /** How many undo steps are kept (Settings > Painting). */
  undoKept = UNDO_KEPT;
  /** A layer shown in place of a layer's own pixels while a stroke is painted. */
  private stand: { id: string; canvas: Canvas } | null = null;
  /** Layers hidden for a moment (Peek). */
  peek: ReadonlySet<string> = new Set();
  private readonly dirty = new Map<string, Set<string>>();
  private groupPool: Canvas[] = [];
  private scratchPair: [Canvas, Canvas] | null = null;
  /** The selection before the last Select none, for Reselect (Ctrl+Shift+D). */
  lastSel: Canvas | null = null;
  private selAlphaCache: { canvas: Canvas; version: number | null; data: Uint8Array } | null = null;
  /** The selection's alpha, a byte a pixel (null: no selection), read from its sheet once for each selection. */
  selectionAlpha(): Uint8Array | null {
    const s = this.selection;
    if (!s) return null;
    const c = this.selAlphaCache;
    if (c && c.canvas === s && c.version === this.selVersion) return c.data;
    const data = new Uint8Array(this.width * this.height), x = ctxOf(s);
    for (let y0 = 0; y0 < this.height; y0 += 256) {
      const h = Math.min(256, this.height - y0), px = x.getImageData(0, y0, this.width, h).data;
      for (let i = 3, j = y0 * this.width; i < px.length; i += 4, j++) data[j] = px[i]!;
    }
    this.selAlphaCache = { canvas: s, version: this.selVersion, data };
    return data;
  }
  /** Two sheets of the painting's size a stroke paints on (made once, cleared where a stroke used them). */
  scratch(): [Canvas, Canvas] {
    return (this.scratchPair ??= [makeCanvas(this.width, this.height), makeCanvas(this.width, this.height)]);
  }

  constructor(width: number, height: number, init?: (p: Painting) => void) {
    this.width = Math.max(1, Math.min(MAX_SIDE, Math.round(width)));
    this.height = Math.max(1, Math.min(MAX_SIDE, Math.round(height)));
    this.comp = makeCanvas(this.width, this.height);
    init?.(this);
    if (!this.active) this.active = [...walk(this.nodes)].reverse().find((n) => n.kind === "paint")?.id ?? "";
    // (only the squares that have paint are kept: an empty layer costs nothing but its canvas)
    for (const n of walk(this.nodes)) if (n.kind === "paint" && this.dirty.has(n.id)) this.commitTiles(n);
    this.head = this.snapshot();
    this.recompose(null);
  }

  /** A new painting: a paper layer of `paper`, and an empty layer to paint on. */
  static blank(width: number, height: number, paper = "#ffffff"): Painting {
    return new Painting(width, height, (p) => {
      const bg = p.addPaintNode("Paper");
      const c = ctxOf(p.canvases.get(bg.id)!);
      c.fillStyle = paper;
      c.fillRect(0, 0, p.width, p.height);
      p.touched(bg.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
      p.active = p.addPaintNode("Layer 1").id;
    });
  }

  // ---- layers

  /** A new paint layer on top (used while building a painting: no history). */
  addPaintNode(name: string, into: LayerMeta[] = this.nodes, id = newId("l")): LayerMeta {
    const n: LayerMeta = { id, name, kind: "paint", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() };
    into.push(n);
    this.canvases.set(n.id, makeCanvas(this.width, this.height));
    return n;
  }

  find(id: string): { node: LayerMeta; list: LayerMeta[]; index: number; parent: LayerMeta | null } | null {
    const look = (list: LayerMeta[], parent: LayerMeta | null): ReturnType<Painting["find"]> => {
      for (let i = 0; i < list.length; i++) {
        const n = list[i]!;
        if (n.id === id) return { node: n, list, index: i, parent };
        if (n.children) {
          const r = look(n.children, n);
          if (r) return r;
        }
      }
      return null;
    };
    return look(this.nodes, null);
  }

  all(): LayerMeta[] {
    return [...walk(this.nodes)];
  }

  /** Whether a layer and every group around it are shown. */
  shown(id: string): boolean {
    for (let f = this.find(id); f; f = f.parent ? this.find(f.parent.id) : null) if (!f.node.visible) return false;
    return true;
  }

  /** Why the layer cannot be painted on, or null. */
  whyNotPaint(id = this.active): string | null {
    const f = this.find(id);
    if (!f) return "Pick a layer to paint on.";
    if (f.node.kind === "group") return "A group holds layers; pick a layer in it to paint.";
    if (f.node.locked) return `“${f.node.name}” is locked.`;
    if (!this.shown(id)) return `“${f.node.name}” is hidden.`;
    return null;
  }

  // ---- history

  private snapshot(): Snapshot {
    const nodes = this.nodes.map(cloneMeta);
    for (const n of walk(nodes)) if (n.tiles) this.bank.holdAll(n.tiles);
    this.selBank.hold(this.selVersion ?? undefined);
    return { nodes, active: this.active, selection: this.selVersion, refs: 1 };
  }
  private drop(s: Snapshot): void {
    if (--s.refs > 0) return;
    for (const n of walk(s.nodes)) if (n.tiles) this.bank.releaseAll(n.tiles);
    this.selBank.release(s.selection ?? undefined);
  }

  /** Mark where a change painted on a layer (its squares become new versions when the change ends). */
  touched(id: string, box: Box): void {
    const set = this.dirty.get(id) ?? new Set<string>();
    for (const k of tilesIn(box.x0, box.y0, box.x1, box.y1, this.width, this.height)) set.add(k);
    this.dirty.set(id, set);
  }

  /** The layer's touched squares kept as new versions in its tile map. */
  private commitTiles(n: LayerMeta): void {
    const c = this.canvases.get(n.id);
    if (!c || !n.tiles) return;
    const keys = [...(this.dirty.get(n.id) ?? [])];
    for (const k of keys) {
      const [tx, ty] = tileOf(k);
      const w = Math.min(TILE, this.width - tx * TILE), h = Math.min(TILE, this.height - ty * TILE);
      const t = makeCanvas(w, h);
      ctxOf(t).drawImage(c, tx * TILE, ty * TILE, w, h, 0, 0, w, h);
      const was = n.tiles.get(k);
      n.tiles.set(k, this.bank.add(t));
      this.bank.release(was);
    }
    this.dirty.delete(n.id);
  }

  /**
   * One change, as one undo step: `fn` changes the layers, their pixels (with `touched`) or the selection; afterwards what it touched is
   * kept. Returns what `fn` returned.
   */
  change<T>(title: string, fn: () => T, strokes = 0): T {
    const was = this.look();
    const out = fn();
    const box = this.dirtyBox();
    for (const n of walk(this.nodes)) if (n.kind === "paint" && this.dirty.has(n.id)) this.commitTiles(n);
    for (const id of this.dirty.keys()) this.dirty.delete(id);
    const after = this.snapshot();
    this.undoSteps.push({ title, before: this.head, after, strokes });
    after.refs++;
    this.drop(this.head);
    this.head = after;
    for (const s of this.redoSteps.splice(0)) this.dropStep(s);
    while (this.undoSteps.length > this.undoKept) this.dropStep(this.undoSteps.shift()!);
    this.strokes += strokes;
    // (only pixels changed: only their squares are composed again; a layer's look or the selection changed: all of it)
    if (this.look() !== was) this.recompose(null);
    else if (box) this.recompose(box);
    return out;
  }
  /** What the layers look like but their pixels (and the selection's version): when it is the same, only the squares painted on change. */
  private look(): string {
    return JSON.stringify([this.nodes, this.selVersion], (k, v: unknown) => (k === "tiles" ? undefined : v));
  }
  /** The squares touched since the last change, as one box (null: none). */
  private dirtyBox(): Box | null {
    let b: Box | null = null;
    for (const set of this.dirty.values())
      for (const k of set) {
        const [tx, ty] = tileOf(k);
        const t = { x0: tx * TILE, y0: ty * TILE, x1: Math.min(this.width, (tx + 1) * TILE), y1: Math.min(this.height, (ty + 1) * TILE) };
        b = b ? { x0: Math.min(b.x0, t.x0), y0: Math.min(b.y0, t.y0), x1: Math.max(b.x1, t.x1), y1: Math.max(b.y1, t.y1) } : t;
      }
    return b;
  }
  private dropStep(s: Step): void {
    this.drop(s.before);
    this.drop(s.after);
  }

  get canUndo(): string | null {
    return this.undoSteps.at(-1)?.title ?? null;
  }
  get canRedo(): string | null {
    return this.redoSteps.at(-1)?.title ?? null;
  }
  undo(): string | null {
    const s = this.undoSteps.pop();
    if (!s) return null;
    this.restore(s.before);
    this.redoSteps.push(s);
    this.strokes -= s.strokes;
    return s.title;
  }
  redo(): string | null {
    const s = this.redoSteps.pop();
    if (!s) return null;
    this.restore(s.after);
    this.undoSteps.push(s);
    this.strokes += s.strokes;
    return s.title;
  }

  /** Make the painting as `s` holds it, redrawing only the squares that differ. */
  private restore(s: Snapshot): void {
    const looked = this.look();
    let box: Box | null = null;
    const was = new Map(this.all().filter((n) => n.tiles).map((n) => [n.id, n.tiles!]));
    for (const t of was.values()) this.bank.releaseAll(t);
    this.nodes = s.nodes.map(cloneMeta);
    for (const n of walk(this.nodes)) if (n.tiles) this.bank.holdAll(n.tiles);
    const live = new Set<string>();
    for (const n of walk(this.nodes)) {
      if (n.kind !== "paint" || !n.tiles) continue;
      live.add(n.id);
      let c = this.canvases.get(n.id);
      const from = c ? (was.get(n.id) ?? new Map()) : new Map<string, number>();
      if (!c) this.canvases.set(n.id, (c = makeCanvas(this.width, this.height)));
      const diff = tileDiff(from, n.tiles);
      this.drawTiles(c, diff);
      for (const d of diff) {
        const [tx, ty] = tileOf(d.key);
        const t = { x0: tx * TILE, y0: ty * TILE, x1: Math.min(this.width, (tx + 1) * TILE), y1: Math.min(this.height, (ty + 1) * TILE) };
        box = box ? { x0: Math.min(box.x0, t.x0), y0: Math.min(box.y0, t.y0), x1: Math.max(box.x1, t.x1), y1: Math.max(box.y1, t.y1) } : t;
      }
    }
    for (const id of [...this.canvases.keys()]) if (!live.has(id)) this.canvases.delete(id);
    this.active = s.active;
    this.selBank.release(this.selVersion ?? undefined);
    this.selBank.hold(s.selection ?? undefined);
    this.selVersion = s.selection;
    this.selection = s.selection === null ? null : this.copyOf(this.selBank.get(s.selection)!);
    this.drop(this.head);
    s.refs++;
    this.head = s;
    if (this.look() !== looked) this.recompose(null);
    else if (box) this.recompose(box);
  }

  private drawTiles(c: Canvas, diff: ReturnType<typeof tileDiff>): void {
    const x = ctxOf(c);
    for (const d of diff) {
      const [tx, ty] = tileOf(d.key);
      x.clearRect(tx * TILE, ty * TILE, TILE, TILE);
      const t = d.to === undefined ? undefined : this.bank.get(d.to);
      if (t) x.drawImage(t, tx * TILE, ty * TILE);
    }
  }

  private copyOf(c: Canvas): Canvas {
    const out = makeCanvas(c.width, c.height);
    ctxOf(out).drawImage(c, 0, 0);
    return out;
  }

  /** The selection as it is now, kept as a version (call inside `change` after changing `selection`). The painting holds its version
   * as a layer holds its squares; a snapshot holds it again. */
  keepSelection(): void {
    if (!this.selection && this.selVersion !== null) {
      // (the selection that went, for Reselect)
      this.lastSel = this.copyOf(this.selBank.get(this.selVersion)!);
    }
    this.selBank.release(this.selVersion ?? undefined);
    this.selVersion = this.selection ? this.selBank.add(this.copyOf(this.selection)) : null;
  }

  /** Put back the squares of a layer painted since the last change (a stroke thrown away). */
  revert(id: string): void {
    const n = this.find(id)?.node, c = this.canvases.get(id), keys = this.dirty.get(id);
    if (!n?.tiles || !c || !keys) return;
    this.drawTiles(c, [...keys].map((key) => ({ key, from: -1, to: n.tiles!.get(key) })));
    this.dirty.delete(id);
    this.recompose(null);
  }

  /** Take a layer (and what is in it) out of the painting: its squares are let go. */
  remove(id: string): LayerMeta | null {
    const f = this.find(id);
    if (!f) return null;
    f.list.splice(f.index, 1);
    for (const n of walk([f.node])) {
      if (n.tiles) this.bank.releaseAll(n.tiles);
      this.canvases.delete(n.id);
      this.dirty.delete(n.id);
    }
    return f.node;
  }

  /** A copy of a layer (and what is in it), with new ids, holding the same squares. */
  copyNode(n: LayerMeta, name = n.name): LayerMeta {
    const out = cloneMeta(n);
    out.name = name;
    for (const m of walk([out])) {
      const old = m.id;
      m.id = newId(m.kind === "group" ? "g" : "l");
      if (m.tiles) {
        this.bank.holdAll(m.tiles);
        const c = makeCanvas(this.width, this.height), from = this.canvases.get(old);
        if (from) ctxOf(c).drawImage(from, 0, 0);
        this.canvases.set(m.id, c);
      }
    }
    return out;
  }

  // ---- checkpoints

  /** Keep the layer as it is now (no undo step: a checkpoint is a bookmark of the layer). */
  checkpoint(id: string, name: string): Checkpoint | null {
    const f = this.find(id);
    if (!f?.node.tiles) return null;
    const cp: Checkpoint = { id: newId("c"), name, at: Date.now(), tiles: new Map(f.node.tiles) };
    this.bank.holdAll(cp.tiles);
    const list = this.checkpoints.get(id) ?? [];
    list.push(cp);
    this.checkpoints.set(id, list);
    return cp;
  }
  /** Put a layer back as a checkpoint kept it (one undo step). */
  restoreCheckpoint(layer: string, cp: string): boolean {
    const f = this.find(layer), c = this.checkpoints.get(layer)?.find((x) => x.id === cp), canvas = this.canvases.get(layer);
    if (!f?.node.tiles || !c || !canvas) return false;
    let box: Box | null = null;
    this.change(`Back to “${c.name}”`, () => {
      const diff = tileDiff(f.node.tiles!, c.tiles);
      this.drawTiles(canvas, diff);
      for (const d of diff) {
        this.bank.hold(d.to);
        this.bank.release(d.from);
        if (d.to === undefined) f.node.tiles!.delete(d.key);
        else f.node.tiles!.set(d.key, d.to);
        const [tx, ty] = tileOf(d.key);
        const t = { x0: tx * TILE, y0: ty * TILE, x1: Math.min(this.width, (tx + 1) * TILE), y1: Math.min(this.height, (ty + 1) * TILE) };
        box = box ? { x0: Math.min(box.x0, t.x0), y0: Math.min(box.y0, t.y0), x1: Math.max(box.x1, t.x1), y1: Math.max(box.y1, t.y1) } : t;
      }
    });
    // (its squares were put back as versions, not painted: the picture is composed again where they are)
    if (box) this.recompose(box);
    return true;
  }
  dropCheckpoint(layer: string, cp: string): boolean {
    const list = this.checkpoints.get(layer), i = list?.findIndex((x) => x.id === cp) ?? -1;
    if (!list || i < 0) return false;
    this.bank.releaseAll(list[i]!.tiles);
    list.splice(i, 1);
    return true;
  }
  /** A checkpoint's picture, at most `max` px a side. */
  checkpointPicture(cp: Checkpoint, max: number): Canvas {
    const k = Math.min(1, max / Math.max(this.width, this.height));
    const out = makeCanvas(this.width * k, this.height * k), x = ctxOf(out);
    x.scale(k, k);
    for (const [key, v] of cp.tiles) {
      const [tx, ty] = tileOf(key), t = this.bank.get(v);
      if (t) x.drawImage(t, tx * TILE, ty * TILE);
    }
    return out;
  }

  // ---- drawing the painting

  /** Draw the layers into `comp` (all of it, or the box). */
  recompose(box: Box | null): void {
    const b = box ?? { x0: 0, y0: 0, x1: this.width, y1: this.height };
    const x = ctxOf(this.comp);
    x.save();
    x.beginPath();
    x.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    x.clip();
    x.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    this.drawStack(x, this.nodes, b);
    x.restore();
    this.onChange(box);
  }

  private drawStack(x: Ctx, nodes: readonly LayerMeta[], b: Box): void {
    for (const n of nodes) {
      if (!n.visible || this.peek.has(n.id) || n.opacity <= 0) continue;
      x.globalAlpha = n.opacity;
      x.globalCompositeOperation = gco(n.blend);
      if (n.kind === "paint") {
        const c = this.stand?.id === n.id ? this.stand.canvas : this.canvases.get(n.id);
        const w = b.x1 - b.x0, h = b.y1 - b.y0;
        if (c && n.inherit) {
          // (inherit alpha: only where what is under it has paint, then blended as the layer says)
          if (n.blend === "normal") {
            x.globalCompositeOperation = "source-atop";
            x.drawImage(c, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
          } else {
            const g = this.groupPool.pop() ?? makeCanvas(this.width, this.height), gx = ctxOf(g);
            gx.globalCompositeOperation = "copy";
            gx.globalAlpha = 1;
            gx.drawImage(c, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
            gx.globalCompositeOperation = "destination-in";
            gx.drawImage(x.canvas as CanvasImageSource, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
            gx.globalCompositeOperation = "source-over";
            x.drawImage(g, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
            this.groupPool.push(g);
          }
        } else if (c) x.drawImage(c, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
      } else if (n.children) {
        if (n.blend === "normal" && n.opacity === 1) {
          this.drawStack(x, n.children, b); // (passes through: the group adds nothing of its own)
        } else {
          const g = this.groupPool.pop() ?? makeCanvas(this.width, this.height), gx = ctxOf(g);
          gx.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
          this.drawStack(gx, n.children, b);
          gx.globalAlpha = 1;
          gx.globalCompositeOperation = "source-over";
          x.globalAlpha = n.opacity;
          x.globalCompositeOperation = gco(n.blend);
          x.drawImage(g, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
          this.groupPool.push(g);
        }
      }
      x.globalAlpha = 1;
      x.globalCompositeOperation = "source-over";
    }
  }

  /** The colour of the picture at a point ("#rrggbb"), or null outside it. */
  colourAt(px: number, py: number): string | null {
    const x = Math.floor(px), y = Math.floor(py);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return null;
    const d = this.comp.getContext("2d", { willReadFrequently: true })!.getImageData(x, y, 1, 1).data;
    if (d[3] === 0) return null;
    return `#${[d[0]!, d[1]!, d[2]!].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }

  /** A small picture of the whole painting, `max` px on its long side. */
  picture(max: number): Canvas {
    const k = Math.min(1, max / Math.max(this.width, this.height));
    const out = makeCanvas(this.width * k, this.height * k), x = ctxOf(out);
    x.imageSmoothingQuality = "high";
    x.drawImage(this.comp, 0, 0, out.width, out.height);
    return out;
  }

  // ---- strokes

  /** Start a stroke on the active layer (null and why when it cannot). */
  begin(style: StrokeStyle): StrokeSession | string {
    const why = this.whyNotPaint();
    if (why) return why;
    return new StrokeSession(this, this.find(this.active)!.node, this.canvases.get(this.active)!, style);
  }

  /** The stroke shows its layer in place of the layer's own pixels (null: stop). */
  standIn(s: { id: string; canvas: Canvas } | null): void {
    this.stand = s;
  }

  /** Free what is not needed after closing. */
  dispose(): void {
    for (const s of [...this.undoSteps, ...this.redoSteps]) this.dropStep(s);
    this.undoSteps.length = 0;
    this.redoSteps.length = 0;
    for (const list of this.checkpoints.values()) for (const c of list) this.bank.releaseAll(c.tiles);
    this.checkpoints.clear();
    this.drop(this.head);
    for (const n of walk(this.nodes)) if (n.tiles) this.bank.releaseAll(n.tiles);
    this.selBank.release(this.selVersion ?? undefined);
    this.canvases.clear();
    this.groupPool = [];
    this.scratchPair = null;
  }

  /** How many versions of squares are kept (for the tests and the memory figure). */
  get kept(): number {
    return this.bank.size;
  }
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const unite = (a: Box | null, b: Box): Box => (a ? { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) } : { ...b });
const clampBox = (b: Box, w: number, h: number): Box | null => {
  const r = { x0: Math.max(0, b.x0), y0: Math.max(0, b.y0), x1: Math.min(w, b.x1), y1: Math.min(h, b.y1) };
  return r.x1 > r.x0 && r.y1 > r.y0 ? r : null;
};

// ---- dabs

/** A brush tip for smudge and blur dabs: white where it reaches (alpha is how much), `d` px across, the same mask as paint dabs. */
const tips = new Map<string, Canvas>();
function tip(d: number, hardness: number, roundness: number, grain: number): Canvas {
  const size = d < 48 ? Math.max(1, Math.round(d)) : Math.round(d / 4) * 4;
  const key = `${size}|${hardness.toFixed(2)}|${roundness.toFixed(2)}|${grain.toFixed(2)}`;
  const had = tips.get(key);
  if (had) return had;
  const cov = new Coverage(size, size);
  cov.dab(size / 2, size / 2, { size, hardness, roundness, angle: 0 }, 1, grain);
  const c = makeCanvas(size, size);
  ctxOf(c).putImageData(cov.pixels({ x0: 0, y0: 0, x1: size, y1: size }, [255, 255, 255], null), 0, 0);
  if (tips.size > 96) tips.delete(tips.keys().next().value!);
  tips.set(key, c);
  return c;
}

let blurWorks: boolean | null = null;
/** Whether the 2D canvas blurs with `filter` here (else blur is made by scaling down and up). */
function canBlur(): boolean {
  if (blurWorks !== null) return blurWorks;
  const c = makeCanvas(8, 1), x = c.getContext("2d", { willReadFrequently: true })!;
  x.filter = "blur(2px)";
  x.fillStyle = "#fff";
  x.fillRect(0, 0, 1, 1);
  blurWorks = x.getImageData(3, 0, 1, 1).data[3]! > 0;
  return blurWorks;
}

/**
 * One stroke being painted. Paint brushes draw their dabs on a sheet of their own, shown over the layer as it will be (`standIn`), and
 * put on the layer once when the pen lifts, so a stroke never builds up past its opacity. Smudge and blur brushes work on the layer
 * itself, dab by dab, as wet paint is pushed.
 */
export class StrokeSession {
  private readonly buf: Canvas | null;
  private readonly shown: Canvas | null;
  private box: Box | null = null;
  private carry = 0;
  private last: StrokePoint | null = null;
  private held: Canvas | null = null;
  private heldSize = 0;
  private readonly tmp: Canvas;
  private readonly src = makeCanvas(4, 4);
  private readonly four = makeCanvas(4, 4);
  private readonly one = makeCanvas(1, 1);
  private readonly tipMask = makeCanvas(4, 4);
  private readonly onLayer: boolean;
  readonly points: StrokePoint[] = [];

  constructor(private readonly p: Painting, private readonly layer: LayerMeta, private readonly canvas: Canvas, private readonly style: StrokeStyle) {
    this.onLayer = style.brush.kind !== "paint" && !style.erase;
    const [buf, shown] = this.onLayer ? [null, null] : p.scratch();
    this.buf = buf;
    this.shown = shown;
    this.tmp = makeCanvas(4, 4);
    if (this.shown) p.standIn({ id: layer.id, canvas: this.shown });
  }

  private spacing = (pr: number): number => Math.max(0.5, dabSize(this.style.brush, this.style.size, curveAt(this.style.curve, pr)) * this.style.brush.spacing);

  /** More points of the stroke: painted at once. Returns the box that changed. */
  add(points: readonly StrokePoint[]): Box | null {
    if (!points.length) return null;
    const going = this.last !== null;
    const from = going ? [this.last!, ...points] : points;
    this.points.push(...points);
    this.last = points[points.length - 1]!;
    const r = placeDabs(from, this.spacing, this.carry, !going);
    this.carry = r.carry;
    if (!r.dabs.length) return null;
    const reach = this.style.size / 2 + 2;
    const raw = dabBox(r.dabs, reach);
    const box = raw && clampBox(raw, this.p.width, this.p.height);
    if (!box) return null;
    if (this.onLayer) this.smudgeDabs(r.dabs);
    else this.paintDabs(r.dabs, box);
    this.box = unite(this.box, box);
    this.p.touched(this.layer.id, box);
    this.p.recompose(box);
    return box;
  }

  /**
   * Paint dabs: each one's coverage added up exactly (`Coverage`), then the box drawn on the stroke's sheet as 8-bit pixels, inside the
   * selection where there is one, and shown over the layer.
   */
  private paintDabs(dabs: readonly Dab[], box: Box): void {
    const { brush, colour, erase, curve } = this.style;
    const cov = (this.cover ??= new Coverage(this.p.width, this.p.height));
    for (const d of dabs) {
      const pr = curveAt(curve, d.p), size = dabSize(brush, this.style.size, pr);
      const flow = dabFlow(brush, pr);
      if (flow <= 0 || size <= 0) continue;
      cov.dab(d.x, d.y, { size, hardness: brush.hardness, roundness: brush.roundness, angle: d.angle + Math.PI / 2 - ((this.style.angle ?? 0) * Math.PI) / 180 }, flow, brush.grain);
    }
    ctxOf(this.buf!).putImageData(cov.pixels(box, rgbOf(erase ? "#000000" : colour), this.p.selectionAlpha()), box.x0, box.y0);
    this.showOver(box);
  }
  private cover: Coverage | null = null;
  private locked: Canvas | null = null;

  /** The layer with the stroke on it, in the box (what is shown, and what the layer becomes). */
  private showOver(b: Box): void {
    const x = ctxOf(this.shown!), w = b.x1 - b.x0, h = b.y1 - b.y0;
    x.clearRect(b.x0, b.y0, w, h);
    x.drawImage(this.canvas, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
    this.putStroke(x, b);
  }
  private putStroke(x: Ctx, b: Box): void {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const blend = this.style.blend ?? "normal";
    x.save();
    x.globalAlpha = this.style.opacity;
    if (!this.style.erase && blend !== "normal") {
      // a mode other than normal: the stroke (inside the layer's paint when its alpha is locked) mixed in by that mode
      let src: Canvas = this.buf!;
      if (this.layer.alphaLock) {
        const t = (this.locked ??= makeCanvas(this.p.width, this.p.height)), tx = ctxOf(t);
        tx.globalCompositeOperation = "copy";
        tx.drawImage(this.buf!, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
        tx.globalCompositeOperation = "destination-in";
        tx.drawImage(this.canvas, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
        tx.globalCompositeOperation = "source-over";
        src = t;
      }
      x.globalCompositeOperation = gco(blend);
      x.drawImage(src, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
    } else {
      x.globalCompositeOperation = this.style.erase ? "destination-out" : this.layer.alphaLock ? "source-atop" : "source-over";
      x.drawImage(this.buf!, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
    }
    x.restore();
  }

  private smudgeDabs(dabs: readonly Dab[]): void {
    const { brush, curve, colour } = this.style;
    const lx = ctxOf(this.canvas);
    for (const d of dabs) {
      const pr = curveAt(curve, d.p), size = Math.max(2, dabSize(brush, this.style.size, pr));
      const s = Math.ceil(size), x0 = d.x - size / 2, y0 = d.y - size / 2;
      const strength = brush.strength * (brush.flowPressure ? pr : 1) * this.style.opacity;
      const shape = tip(size, brush.hardness, brush.roundness, brush.grain);
      if (this.tmp.width !== s) {
        this.tmp.width = s;
        this.tmp.height = s;
      }
      const tx = ctxOf(this.tmp);
      tx.globalAlpha = 1;
      tx.globalCompositeOperation = "copy";
      if (brush.kind === "blur") {
        const pad = Math.ceil(size * 0.3);
        const src = this.src;
        if (src.width !== s + pad * 2) src.width = src.height = s + pad * 2;
        const sx = ctxOf(src);
        sx.globalCompositeOperation = "copy";
        sx.drawImage(this.canvas, x0 - pad, y0 - pad, s + pad * 2, s + pad * 2, 0, 0, s + pad * 2, s + pad * 2);
        const radius = Math.max(0.6, size * 0.06 * (0.4 + brush.strength));
        if (canBlur()) {
          tx.filter = `blur(${radius.toFixed(2)}px)`;
          tx.drawImage(src, pad, pad, s, s, 0, 0, s, s);
          tx.filter = "none";
        } else {
          const k = Math.max(1, Math.round(s / Math.max(2, radius))), small = makeCanvas(k, k);
          ctxOf(small).drawImage(src, pad, pad, s, s, 0, 0, k, k);
          tx.imageSmoothingQuality = "high";
          tx.drawImage(small, 0, 0, s, s);
        }
      } else if (brush.smudge === "blend") {
        // the colour round the brush, averaged (taken twice smaller, so every pixel counts)
        const fx = ctxOf(this.four), ox = ctxOf(this.one);
        fx.imageSmoothingQuality = "high";
        ox.imageSmoothingQuality = "high";
        fx.globalCompositeOperation = "copy";
        ox.globalCompositeOperation = "copy";
        fx.drawImage(this.canvas, x0, y0, s, s, 0, 0, 4, 4);
        ox.drawImage(this.four, 0, 0, 4, 4, 0, 0, 1, 1);
        tx.drawImage(this.one, 0, 0, s, s);
      } else {
        // smear and wet paint: what the brush holds, picked up along the way
        if (!this.held) {
          // (the first dab only picks up what is under it)
          this.held = makeCanvas(s, s);
          this.heldSize = s;
          ctxOf(this.held).drawImage(this.canvas, x0, y0, s, s, 0, 0, s, s);
          continue;
        }
        if (this.heldSize !== s) {
          const h = makeCanvas(s, s);
          ctxOf(h).drawImage(this.held, 0, 0, s, s);
          this.held = h;
          this.heldSize = s;
        }
        const hx = ctxOf(this.held);
        if (brush.smudge === "wet") {
          hx.globalAlpha = 0.12 + 0.25 * pr;
          hx.fillStyle = colour;
          hx.fillRect(0, 0, s, s);
          hx.globalAlpha = 1;
        }
        tx.drawImage(this.held, 0, 0);
        // (it takes up some of what is under it for the next dab)
        hx.globalAlpha = 1 - brush.strength * 0.85;
        hx.drawImage(this.canvas, x0, y0, s, s, 0, 0, s, s);
        hx.globalAlpha = 1;
      }
      // where the dab reaches: its tip, inside the selection
      if (this.tipMask.width !== s) this.tipMask.width = this.tipMask.height = s;
      const mx = ctxOf(this.tipMask);
      mx.globalCompositeOperation = "copy";
      mx.drawImage(shape, 0, 0, s, s);
      if (this.p.selection) {
        mx.globalCompositeOperation = "destination-in";
        mx.drawImage(this.p.selection, x0, y0, s, s, 0, 0, s, s);
      }
      tx.globalCompositeOperation = "destination-in";
      tx.drawImage(this.tipMask, 0, 0);
      const k = Math.max(0, Math.min(1, strength));
      if (this.layer.alphaLock) {
        lx.globalAlpha = k;
        lx.globalCompositeOperation = "source-atop";
        lx.drawImage(this.tmp, x0, y0, s, s);
      } else {
        // the paint under the dab becomes the new paint, by k (in place, so it can thin paint out too):
        // what is there loses k of itself where the tip is, and k of the new paint is added
        lx.globalAlpha = k;
        lx.globalCompositeOperation = "destination-out";
        lx.drawImage(this.tipMask, x0, y0, s, s);
        lx.globalCompositeOperation = "lighter";
        lx.drawImage(this.tmp, x0, y0, s, s);
      }
      lx.globalAlpha = 1;
      lx.globalCompositeOperation = "source-over";
    }
  }

  /** The pen lifted: the stroke goes onto the layer. Returns the box it changed (null: it painted nothing). */
  end(): Box | null {
    if (this.buf && this.box) this.putStroke(ctxOf(this.canvas), this.box);
    this.p.standIn(null);
    this.wipe();
    return this.box;
  }
  /** The stroke's sheets cleared where it used them, for the next stroke. */
  private wipe(): void {
    this.cover?.clear();
    const b = this.box;
    if (!b) return;
    for (const c of [this.buf, this.shown]) if (c) ctxOf(c).clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  }

  /** Throw the stroke away: the layer as it was. */
  cancel(): void {
    this.p.standIn(null);
    this.wipe();
    this.p.revert(this.layer.id);
  }

  get changesLayer(): boolean {
    return this.onLayer;
  }
}
