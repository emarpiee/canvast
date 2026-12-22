/**
 * Where a texture fill (ADR 0154) gets its pictures and objects: the app's asset library for a picture, and Export's own drawing
 * (`paintExport`) for objects, so a tile of objects is drawn by the same code as everything else. Told to `render/texture.ts` once.
 */
import type { MotifIds } from "../doc/texture";
import { isContainer, withDescendants } from "../doc/containers";
import { isBoolMember } from "../doc/boolean-group";
import type { AssetLibrary } from "../assets/asset-library";
import type { DocumentStore } from "../doc/document-store";
import type { EditorState } from "./editor-state";
import type { CanvasObject } from "../doc/model";
import type { TextureHost } from "../render/texture";
import type { FrameIndex } from "../scene/frame-index";
import type { SceneTheme } from "../render/scene-renderer";
import * as D from "../core/dyadic";
import { recoloured } from "../doc/motif-colours";
import { buildTarget } from "./actions";
import type { ExportTarget } from "./export-render";
import { paintExport } from "./export-render";

const KEEP = 16;
/** The tiles kept are at most this many px together (128 MB): a pattern of many motifs in many colours has all of its own at hand. */
const KEEP_PX = 32_000_000;

/**
 * The motifs of a pattern's objects: as it was said what each is, else as they are put together: what is on a sheet that is one of them goes with the sheet, and what is grouped together is one; a
 * group that holds nothing but the whole source is looked into, when it is made of groups itself.
 */
export function motifsOf(doc: Pick<DocumentStore, "get">, { ids, motifs }: MotifIds): ReadonlyArray<readonly string[]> {
  if (motifs) { let at = 0; return motifs.map((n) => ids.slice(at, (at += n))); }
  const set = new Set(ids);
  const root = (o: CanvasObject): CanvasObject => {
    let r = o;
    for (let n = 0; n < 64 && r.parent !== undefined && set.has(r.parent); n++) r = doc.get(r.parent) ?? r;
    return r;
  };
  // (inside one group around all of them, what is in no smaller group is a motif of its own, as it is when nothing is round them)
  const by = (level: number): string[][] => {
    const out = new Map<string, string[]>();
    for (const id of set) {
      const o = doc.get(id), r = o && root(o), key = r ? (r.groups?.[level] ?? r.id) : id;
      (out.get(key) ?? out.set(key, []).get(key)!).push(id);
    }
    return [...out.values()];
  };
  const top = by(0);
  if (top.length > 1) return top;
  return ids.some((id) => { const o = doc.get(id); return !!o && (root(o).groups?.length ?? 0) > 1; }) ? by(1) : top;
}

/** Every shape among these objects, on the sheets and in the groups of them too, each on its own (a sheet itself, a mask and what a boolean group is made of are none). */
export function shapesOf(doc: Pick<DocumentStore, "get" | "all">, ids: readonly string[]): string[] {
  return withDescendants(doc.all(), ids).filter((id) => { const o = doc.get(id); return !!o && !isContainer(o) && !o.isMask && !isBoolMember(o); });
}

export function createTextureHost(deps: { doc: DocumentStore; index: FrameIndex; assets: AssetLibrary; theme: () => SceneTheme; editor: EditorState }): TextureHost & { live(on: boolean): void } {
  const targets = new Map<string, ExportTarget | null>();
  const tiles = new Map<string, HTMLCanvasElement>();
  const parts = new Map<string, HTMLCanvasElement>();
  const units = new Map<string, ReadonlyArray<readonly string[]>>();
  let tilesPx = 0;
  const swaps = new Map<string, (o: CanvasObject) => CanvasObject>();
  /** The objects of a motif as they are in another colour. */
  const inColour = (ids: readonly string[], colour: string | undefined): ((o: CanvasObject) => CanvasObject) | null => {
    if (!colour) return null;
    const key = `${ids.join(",")}|${colour}`;
    return swaps.get(key) ?? swaps.set(key, recoloured(ids.map((i) => deps.doc.get(i)).filter((o): o is CanvasObject => !!o), colour)).get(key)!;
  };
  let rev = -1;
  // While a gesture changes a source (live), tiles show it as the gesture does, drawn again at each step of it.
  let live = false;
  let step = 0;
  let drawnStep = 0;
  const fresh = (): void => {
    if (rev === deps.doc.revision && drawnStep === step) return;
    rev = deps.doc.revision;
    drawnStep = step;
    targets.clear();
    units.clear();
    tiles.clear();
    tilesPx = 0;
    swaps.clear();
    parts.clear();
  };
  const shown = (o: CanvasObject): CanvasObject => (live ? (deps.editor.previewed(o) ?? o) : o);
  const targetOf = (ids: readonly string[]): ExportTarget | null => {
    fresh();
    const key = ids.join(",");
    if (!targets.has(key)) {
      const sel = ids.map((i) => deps.doc.get(i)).filter((o): o is CanvasObject => !!o).map(shown); // (a source may be hidden: the fill still shows it)
      targets.set(key, sel.length ? buildTarget(deps.doc, sel, null) : null);
    }
    return targets.get(key)!;
  };
  return {
    /** A gesture changed a source (on), or ended (off): the tiles are drawn again. */
    live(on) {
      live = on;
      step++;
    },
    picture(hash, shownPx) {
      const src = deps.assets.get(hash, shownPx * Math.max(1, globalThis.devicePixelRatio || 1)); // (CSS px here, device px there)
      if (!src) return null;
      const s = src.source as { width?: number; height?: number };
      const k = src.scale ?? 1;
      return { source: src.source, w: s.width ?? src.pixelW * k, h: s.height ?? src.pixelH * k };
    },
    units(of) {
      fresh();
      const key = `${of.parts ? "each:" : ""}${of.ids.join(",")}|${of.motifs ?? ""}`;
      let u = units.get(key);
      if (!u) units.set(key, (u = of.parts ? shapesOf(deps.doc, of.ids).map((id) => [id]) : motifsOf(deps.doc, of)));
      return u;
    },
    longSide(ids) {
      const t = targetOf(ids);
      return t ? Math.max(D.log2Abs(D.sub(t.max.x, t.min.x)), D.log2Abs(D.sub(t.max.y, t.min.y))) : 0;
    },
    aspect(ids) {
      return targetOf(ids)?.ratio ?? null;
    },
    objects(ids, px, colour) {
      const t = targetOf(ids);
      if (!t) return null;
      const key = `${ids.join(",")}|${px}|${colour ?? ""}`;
      const hit = tiles.get(key);
      if (hit) return { canvas: hit, version: `${rev}.${step}` };
      const [w, h] = t.ratio >= 1 ? [px, Math.max(1, Math.round(px / t.ratio))] : [Math.max(1, Math.round(px * t.ratio)), px];
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      const pending = paintExport({ doc: deps.doc, index: deps.index, assets: deps.assets, theme: deps.theme(), editor: live ? deps.editor : null, swap: inColour(ids, colour) }, t, ctx, w, h, "transparent", true);
      if (!pending) {
        tiles.set(key, canvas);
        tilesPx += w * h;
        while (tilesPx > KEEP_PX && tiles.size > 1) {
          const [old, c] = tiles.entries().next().value!;
          tilesPx -= c.width * c.height;
          tiles.delete(old);
        }
      }
      return { canvas, version: `${rev}.${step}${pending ? "p" : ""}` };
    },
    objectsPart(ids, u0, v0, u1, v1, w, h, colour) {
      const t = targetOf(ids);
      if (!t || !(w >= 1 && h >= 1)) return null;
      const key = `${ids.join(",")}|${u0}|${v0}|${u1}|${v1}|${w}|${h}|${colour ?? ""}`;
      const hit = parts.get(key);
      if (hit) return { canvas: hit, pending: false };
      // the part's own box, exact: shares of the objects' box (at any depth, the numbers say exactly where)
      const at = (a: D.Dyadic, b: D.Dyadic, f: number): D.Dyadic => D.add(a, D.mul(D.sub(b, a), D.fromNumber(f)));
      const sub: ExportTarget = { ...t, min: { x: at(t.min.x, t.max.x, u0), y: at(t.min.y, t.max.y, v0) }, max: { x: at(t.min.x, t.max.x, u1), y: at(t.min.y, t.max.y, v1) }, ratio: (t.ratio * (u1 - u0)) / (v1 - v0) };
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      const pending = paintExport({ doc: deps.doc, index: deps.index, assets: deps.assets, theme: deps.theme(), editor: live ? deps.editor : null, swap: inColour(ids, colour) }, sub, ctx, w, h, "transparent", true);
      if (!pending) {
        parts.set(key, canvas);
        if (parts.size > KEEP) parts.delete(parts.keys().next().value!);
      }
      return { canvas, pending };
    },
  };
}
