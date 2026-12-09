/**
 * The canvas's picture drawn off the page (ADR 0210): a copy of the document, its index and its fonts, and the same drawing code as the
 * page, so a large drawing never holds the page (its pointer, its keys, its frames) while it is drawn. The page asks for the view it shows;
 * only the latest ask is drawn, and its picture is sent back. Only kinds drawn without the page are sent here (`drawnOffPage`).
 */
import { DocumentStore } from "../doc/document-store";
import { FrameSpace, deserializeFrameCamera } from "../core/frames";
import type { FrameRecord, StoredFrameView } from "../core/frames";
import { deserializeObject, serializeObject } from "../doc/model";
import type { SerializedObject } from "../doc/model";
import { FrameIndex } from "../scene/frame-index";
import { syncIndex } from "../scene/spatial-index";
import { visibleObjects } from "./scene-view";
import { drawObjects } from "./scene-renderer";
import type { SceneTheme } from "./scene-renderer";

import type { AssetLibrary } from "../assets/asset-library";
import { parseFont } from "../text/font";
import { setFallbackMeasure, setFont } from "../text/layout";
import { FALLBACK_FAMILY, registerFont, BUNDLED_FAMILY } from "../text/fonts";
import type { Viewport } from "../core/camera";

export type ToWorker =
  | { t: "load"; frames: FrameRecord[]; objects: SerializedObject[] }
  | { t: "change"; frames: FrameRecord[]; next: SerializedObject[]; removed: string[] }
  | { t: "font"; hash: string | null; sfnt: Uint8Array; family: string; how: FontFaceDescriptors }
  | { t: "theme"; theme: SceneTheme }
  /** `skip`: drawn without these; `only`: drawn with only these (the things being dragged); `layer`: those drawn too, sent with it. */
  | { t: "view"; id: number; rev: number; frames: FrameRecord[]; fc: StoredFrameView; vp: Viewport; dpr: number; skip: string[]; only?: string[]; layer?: { fc: StoredFrameView; only: string[] }; now?: boolean };

export type FromWorker =
  | { t: "picture"; id: number; rev: number; bitmap: ImageBitmap; layer: ImageBitmap | null; ms: number; whole: boolean; drawn: number; held: number; frame: string }
  | { t: "failed"; id: number; error: string };

const post = (m: FromWorker, transfer: Transferable[] = []): void => (self as unknown as Worker).postMessage(m, transfer);

const records = new Map<string, FrameRecord>();
let doc = new DocumentStore();
let index = new FrameIndex(() => doc.space);
let unsync = syncIndex(doc, index);
let theme: SceneTheme | null = null;
const noAssets = { get: () => undefined, isLocked: () => false, awaited: () => false, wantedReady: () => false } as unknown as AssetLibrary;

/** The copy built again (`objects`, or else the ones it holds) in a space of all the frames it has: on a load, and when the page names frames
 * it lacks or changed (rare: a zoom far out puts a new root above the others). */
function rebuild(objects: readonly SerializedObject[] = [...doc.all()].map(serializeObject)): void {
  const space = new FrameSpace();
  space.restore([...records.values()]);
  unsync();
  doc = new DocumentStore();
  index = new FrameIndex(() => doc.space);
  doc.load(objects.map((s) => deserializeObject(s, space)), space);
  unsync = syncIndex(doc, index);
}

/** Takes the frames this copy lacks, in place (a zoom into a new level of detail, or a new root above the others); built again from all of
 * them only when one it has changed (rare): rebuilding the whole copy on every new level held a core and left its old copy as garbage. */
function takeFrames(frames: readonly FrameRecord[]): void {
  const same = (a: FrameRecord, b: FrameRecord): boolean => a.parent === b.parent && a.n === b.n && a.ox === b.ox && a.oy === b.oy && a.level === b.level;
  const fresh = frames.filter((r) => !records.has(r.id) || !same(records.get(r.id)!, r)); // (a frame that gained a parent: a new root above it)
  for (const r of fresh) records.set(r.id, r);
  if (fresh.length && !fresh.every((r) => doc.space.adopt(r))) rebuild();
}

let ask: Extract<ToWorker, { t: "view" }> | null = null;
let busy = false;
/** When the next picture may start: after each one the painter rests as long as it drew, so it takes at most half of one core and never
 * the whole computer on a machine with few cores and no graphics card (its pictures are only stand-ins while the view moves). */
let restUntil = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const canvas = new OffscreenCanvas(1, 1);
// (drawn by the processor: many curves drawn by the graphics card shared with the page held the page's frames, B55)
const ctx = canvas.getContext("2d", { willReadFrequently: true }) as unknown as CanvasRenderingContext2D;

/** One picture of the view `stored`: without `skip`, or with only `only`. */
function draw(stored: StoredFrameView, vp: Viewport, dpr: number, skip: ReadonlySet<string>, only: ReadonlySet<string> | null): { bitmap: ImageBitmap; whole: boolean; drawn: number; frame: string } {
  const fc = deserializeFrameCamera(doc.space, stored);
  const w = Math.max(1, Math.round(vp.width * dpr));
  const h = Math.max(1, Math.round(vp.height * dpr));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  // (see-through: the page's own paper and pattern stay live under it, sharp at every step of a zoom)
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const list = visibleObjects(doc, index, null, fc, vp).filter((po) => (only ? only.has(po.obj.id) : !skip.has(po.obj.id)));
  const pending = drawObjects(ctx, list, noAssets, vp, dpr, theme!);
  return { bitmap: canvas.transferToImageBitmap(), whole: !pending, drawn: list.length, frame: `${stored.frame}→${doc.space.uidOf(fc.f)}` };
}

function drawAsked(): void {
  busy = false;
  const a = ask;
  ask = null;
  if (!a || !theme) return;
  const t0 = performance.now();
  try {
    takeFrames(a.frames);
    const main = draw(a.fc, a.vp, a.dpr, new Set(a.skip), a.only ? new Set(a.only) : null);
    // (the dragged things drawn with the view without them, and sent in one message: both come to the page in the same frame)
    const layer = a.layer ? draw(a.layer.fc, a.vp, a.dpr, new Set(), new Set(a.layer.only)) : null;
    const bitmaps = [main.bitmap, ...(layer ? [layer.bitmap] : [])];
    restUntil = performance.now() + (performance.now() - t0);
    post({ t: "picture", id: a.id, rev: a.rev, bitmap: main.bitmap, layer: layer?.bitmap ?? null, ms: performance.now() - t0, whole: main.whole && (layer?.whole ?? true), drawn: main.drawn, held: doc.size, frame: main.frame }, bitmaps);
  } catch (e) {
    post({ t: "failed", id: a.id, error: e instanceof Error ? e.message : String(e) });
  }
  next();
}

const next = (): void => {
  if (ask && !busy) {
    busy = true;
    // (after the messages already waiting: the newest ask wins; the view at rest is drawn without the rest, its sharp picture never waits)
    timer = setTimeout(drawAsked, ask.now ? 0 : Math.max(0, restUntil - performance.now()));
  }
};

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  switch (m.t) {
    case "load":
      records.clear();
      for (const r of m.frames) records.set(r.id, r);
      rebuild(m.objects);
      break;
    case "change":
      takeFrames(m.frames);
      doc.mirror(m.next.map((s) => deserializeObject(s, doc.space)), m.removed);
      break;
    case "font": {
      const font = parseFont(m.sfnt);
      if (m.hash === null) {
        setFont(font);
        const g = new OffscreenCanvas(1, 1).getContext("2d")!;
        g.font = `100px ${FALLBACK_FAMILY}`;
        const widths = new Map<number, number>();
        setFallbackMeasure((cp) => {
          let w = widths.get(cp);
          if (w === undefined) widths.set(cp, (w = g.measureText(String.fromCodePoint(cp)).width / 100));
          return w;
        });
      }
      const face = new FontFace(m.hash === null ? BUNDLED_FAMILY : m.family, m.sfnt as BufferSource, m.how);
      (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
      void face.load().then(() => {
        if (m.hash !== null) registerFont(m.hash, font, m.family, true);
      }, () => undefined);
      break;
    }
    case "theme":
      theme = m.theme;
      break;
    case "view":
      ask = m;
      if (m.now && busy) {
        busy = false; // (a wait for the rest ends: the view came to rest)
        clearTimeout(timer);
      }
      next();
      break;
  }
};
