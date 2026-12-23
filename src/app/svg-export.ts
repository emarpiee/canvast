/**
 * Export vector paths as an SVG file (ADR 0107). The paths are put in the units of the first one, exactly (their anchors differ by an exact
 * amount, then one rounding), turned as they are drawn, and the drawing is scaled to a 1000-unit box so any depth of zoom comes out in
 * readable numbers. Kept: fill and outline colour with transparency, linear and radial gradients, width, corners, ends, dashes, the fill
 * rule, opacity and blend mode, names, and an outline inside or outside its edge (a clip path or a mask). SVG has no angular (sweep) gradient: one
 * is written as a picture of the gradient inside the shape (`angularCount` tells the caller, who warns), and as a linear stand-in without a page.
 */
import { outlineOf } from "../doc/outline-stroke";
import type { FrameSpace } from "../core/frames";
import * as D from "../core/dyadic";
import type { CanvasObject, PathObject } from "../doc/model";
import { adjustsContents } from "../doc/containers";
import { alignOf, expressObjectIn, inkStyle, isBackdrop, pathSubs } from "../doc/model";
import type { Gradient, Paint } from "../doc/paint";
import { isGradient, solidOf } from "../doc/paint";
import { eachCopy, isLaid, isTexture, isVaried, varyOf } from "../doc/texture";
import { recoloured } from "../doc/motif-colours";
import { svgTexture, textureUnits } from "../render/texture";
import { svgAdjustFilter, svgAdjustReach } from "../render/adjust-filter";
import { isNeutral, layersOf } from "../doc/adjust";
import { type Mesh, meshPixels } from "../doc/mesh";
import { surfacePx, surfaceTile } from "../render/surface";
import { radiansFromAngle } from "../core/angle";
import { regionSplit } from "../doc/network";
import { ARROW_LEN, NODE, geometryBounds, mapSubs, miterLimitOf, paintBounds } from "../doc/path";
import type { Arrow } from "../doc/path";
import type { SubPath } from "../doc/path";
import { boxToLocal, localGradient } from "../render/gradient";

const SIZE = 1000;

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const num = (v: number): string => String(Math.round(v * 1000) / 1000);

/** "#rrggbbaa" as an SVG colour and its opacity. */
function colour(c: string): { rgb: string; a: number } {
  return { rgb: c.slice(0, 7), a: c.length === 9 ? Math.round((parseInt(c.slice(7, 9), 16) / 255) * 1000) / 1000 : 1 };
}

/** The `d` of sub-paths: a cubic for every segment, a line where both handles lie on their nodes. */
export function pathData(subs: readonly SubPath[]): string {
  const out: string[] = [];
  for (const s of subs) {
    const n = s.n;
    const count = n.length / NODE;
    out.push(`M${num(n[0]!)} ${num(n[1]!)}`);
    const seg = (a: number, b: number): void => {
      const o = a * NODE, p = b * NODE;
      const straight = n[o + 4] === n[o] && n[o + 5] === n[o + 1] && n[p + 2] === n[p] && n[p + 3] === n[p + 1];
      out.push(straight ? `L${num(n[p]!)} ${num(n[p + 1]!)}` : `C${num(n[o + 4]!)} ${num(n[o + 5]!)} ${num(n[p + 2]!)} ${num(n[p + 3]!)} ${num(n[p]!)} ${num(n[p + 1]!)}`);
    };
    for (let k = 0; k + 1 < count; k++) seg(k, k + 1);
    if (s.closed) {
      if (count > 1) seg(count - 1, 0);
      out.push("Z");
    }
  }
  return out.join("");
}

export interface Placed {
  o: PathObject;
  subs: SubPath[];
  k: number;
  at: (x: number, y: number) => [number, number];
}

/** The sheets that cut a path (those it is on that clip what lies outside them, innermost first); empty = nothing cuts it. */
export type ClipOf = (o: PathObject) => readonly PathObject[];

export interface PathLayout {
  /** The paths in the units of the first, and how to put another path in them. A path wholly outside the sheet that cuts it is left out. */
  readonly placed: Placed[];
  /** The sheets that cut a placed path, in the same units: what lies outside them is not drawn, and does not count in the box. */
  readonly clips: (p: Placed) => readonly Placed[];
  readonly place: (src: PathObject) => Placed | null;
  /** The top left of the box (in those units) and the scale to the 1000-unit box; `w` × `h` is the box after scaling. */
  readonly minX: number;
  readonly minY: number;
  readonly sc: number;
  readonly w: number;
  readonly h: number;
}

/**
 * The paths (hidden ones left out) put in the units of the first, with their box and its scale to 1000 units; null when there is nothing
 * to draw or they are too far apart to be placed together. `evenPad`: every side gets half the widest outline (as Export… frames a pick),
 * else each path adds its own half.
 */
export function layoutPaths(paths: readonly PathObject[], space: FrameSpace, evenPad = false, clipOf?: ClipOf, area?: { w: number; h: number }): PathLayout | null {
  const objs = paths.filter((o) => !o.hidden && o.sub.length > 0);
  if (!objs.length) return null;
  const base = objs[0]!;
  const f0 = base.frame ?? space.world;
  const place = (src: PathObject): Placed | null => {
    const e = expressObjectIn(src, f0) as PathObject;
    const k = 2 ** (e.unit - base.unit);
    const dx = D.toNumber(D.shift(D.sub(e.anchor.x, base.anchor.x), -base.unit));
    const dy = D.toNumber(D.shift(D.sub(e.anchor.y, base.anchor.y), -base.unit));
    if (!(k > 0 && Number.isFinite(k + dx + dy))) return null;
    const at = (x: number, y: number): [number, number] => [x * k + dx, y * k + dy];
    return { o: e, subs: mapSubs(pathSubs(e), at), k, at };
  };
  const all: Placed[] = [];
  for (const src of objs) {
    const p = place(src);
    if (!p) return null;
    all.push(p);
  }
  // The box of everything, with half the widest outline around it, scaled to SIZE. What a sheet cuts counts only where the sheet lets it through
  // (the box of a pattern that runs far past its sheet is the sheet's), and a path wholly outside its sheet is not drawn at all.
  const reach = (p: Placed): number => ((inkStyle(p.o)?.width ?? 0) * p.k) / 2; // (an outline outside the edge reaches its whole width past it, one inside nothing)
  const widest = evenPad ? Math.max(0, ...all.map(reach)) : 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const placed: Placed[] = [];
  const cut = new Map<Placed, Placed[]>();
  for (const p of all) {
    // the box of what is drawn: the curves, the outline round them (inside, centred or outside) and the tips of mitered corners
    const g = geometryBounds(p.subs);
    const st = inkStyle(p.o);
    const ink = st ? paintBounds(p.subs, { ...st, width: st.width * p.k }) : g;
    const h = evenPad ? widest : 0;
    let [x0, y0, x1, y1] = [Math.min(g.minX - h, ink.minX), Math.min(g.minY - h, ink.minY), Math.max(g.maxX + h, ink.maxX), Math.max(g.maxY + h, ink.maxY)];
    const clips = (clipOf?.(p.o) ?? []).map(place).filter((c): c is Placed => c !== null); // (a sheet that cannot be placed with the rest cuts nothing)
    for (const c of clips) {
      const cb = geometryBounds(c.subs);
      [x0, y0, x1, y1] = [Math.max(x0, cb.minX), Math.max(y0, cb.minY), Math.min(x1, cb.maxX), Math.min(y1, cb.maxY)];
    }
    if (clips.length && !(x0 < x1 && y0 < y1)) continue;
    placed.push(p);
    cut.set(p, clips);
    minX = Math.min(minX, x0);
    minY = Math.min(minY, y0);
    maxX = Math.max(maxX, x1);
    maxY = Math.max(maxY, y1);
  }
  if (area && placed.length) {
    // (a fixed page instead of the paths' box: 0 to w and 0 to h of the first path's frame, as a painting's vector layer is saved)
    const at = (v: number, a: D.Dyadic): number => D.toNumber(D.shift(D.sub(D.fromNumber(v), a), -base.unit));
    [minX, minY, maxX, maxY] = [at(0, base.anchor.x), at(0, base.anchor.y), at(area.w, base.anchor.x), at(area.h, base.anchor.y)];
  }
  const span = Math.max(maxX - minX, maxY - minY);
  if (!placed.length || !(span > 0) || !Number.isFinite(span)) return null;
  const sc = SIZE / span;
  return { placed, clips: (p) => cut.get(p) ?? [], place, minX, minY, sc, w: (maxX - minX) * sc, h: (maxY - minY) * sc };
}

/** The SVG text for these paths (hidden ones left out), or null when there is nothing to draw or they are too far apart to be placed together. */
/** How many of these paths have an angular gradient as a fill or an outline: SVG cannot say one, so the file holds a picture of it (the caller says so). */
export function angularCount(paths: readonly PathObject[]): number {
  const angular = (p: unknown): boolean => isGradient(p as Paint) && (p as Gradient).type === "angular";
  return paths.filter((o) => !o.hidden && (angular(o.fill) || angular(o.stroke))).length;
}

/** The mesh of a paint, or null. */
const meshOf = (p: Paint | null): Mesh | null => (p && isGradient(p) && p.type === "linear" && p.mesh ? p.mesh : null);
/** A grid of pixels as a PNG's data URL, or null without a page to make it on. */
function pictureOf(px: Uint8ClampedArray<ArrayBuffer>, w: number, h: number): string | null {
  if (typeof document === "undefined") return null;
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d");
  if (!g) return null;
  g.putImageData(new ImageData(px, w, h), 0, 0);
  return c.toDataURL("image/png");
}
/** How many of these paths have a gradient mesh, which an SVG holds a picture of too. */
export const meshCount = (paths: readonly PathObject[]): number => paths.filter((o) => !o.hidden && (meshOf(o.fill) || meshOf(o.stroke))).length;

/** The longest side, in pixels, of the picture an angular gradient is written as. */
const ANGULAR_PX = 384;

/** A picture (a PNG as a data URL) of an angular gradient over a box of the drawing, or null without a page to draw it on. */
function angularPicture(g: Gradient & { type: "angular" }, box: { x: number; y: number; w: number; h: number }, cx: number, cy: number, a0: number): string | null {
  if (typeof document === "undefined" || !(box.w > 0 && box.h > 0)) return null;
  const k = Math.min(1, ANGULAR_PX / Math.max(box.w, box.h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(box.w * k));
  c.height = Math.max(1, Math.round(box.h * k));
  const ctx = c.getContext("2d");
  if (!ctx || typeof ctx.createConicGradient !== "function") return null;
  const cg = ctx.createConicGradient(a0, (cx - box.x) * k, (cy - box.y) * k);
  for (const s of g.stops) cg.addColorStop(Math.min(1, Math.max(0, s.o)), s.c);
  ctx.fillStyle = cg;
  ctx.fillRect(0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

/** More tile images than this in one fill: a <pattern> instead (the file would be very long). */
const MAX_TILE_USES = 2500;

export function exportSvg(
  paths: readonly PathObject[],
  space: FrameSpace,
  maskOf: (by: string) => readonly PathObject[] = () => [],
  size?: { w: string; h: string },
  /** The shapes an objects fill repeats (null: not all shapes, a picture of the tile is written instead). */
  sourceOf?: (ids: readonly string[]) => readonly PathObject[] | null,
  evenPad = false,
  depth = 0,
  /** The sheets that cut each path: what lies outside them is cut in the SVG too, as on the canvas. */
  clipOf?: ClipOf,
  /** A fixed page (see `layoutPaths`) instead of the paths' box. */
  area?: { w: number; h: number },
): string | null {
  const lay = layoutPaths(paths, space, evenPad, clipOf, area);
  if (!lay) return null;
  const { placed, place, minX, minY, sc, w, h } = lay;
  const defs: string[] = [];
  let usesXlink = false;
  let cover = ""; // (what a path's fill needs drawn before it: the images of an objects fill)
  let coverLine = ""; // (what its outline needs drawn after it: the picture of an angular gradient, or the images of an objects fill, cut to the line)
  // An angular gradient is written as a picture (SVG has none), and its real definition rides on the element (`data-canvast-fill`, `data-canvast-stroke`):
  // other programs show the picture, and this app reads the attribute back, so the file can be made editable again (svg-import.ts).
  const paintAttr = (p: Placed, which: "fill" | "stroke", paint: Paint | null, d?: string): string =>
    paintAttrOf(p, which, paint, d) + (isGradient(paint) && (paint.type === "angular" || meshOf(paint)) ? ` data-canvast-${which}="${esc(JSON.stringify(paint))}"` : "");
  /** How far the outline of a path can reach past its edge. */
  const lineReach = (p: Placed): number => p.o.width * p.k * sc * ((alignOf(p.o) ? 1 : 0.5) + (p.o.miterAngle !== undefined || p.o.join === "miter" ? 2 : 0));
  /** What an outline that is not one colour is cut to: a mask of the stroked path, put in the file as `id`. */
  const lineMask = (p: Placed, id: string, d: string): void => {
    const bb = geometryBounds(mapSubs(p.subs, (x, y) => [(x - minX) * sc, (y - minY) * sc])), r = lineReach(p), w = p.o.width * p.k * sc;
    const line = ` stroke="#fff" stroke-width="${num(w)}" stroke-linejoin="${p.o.join ?? "round"}" stroke-linecap="${p.o.dash && p.o.dash[0] === 0 ? "round" : (p.o.cap ?? "round")}"${p.o.dash ? ` stroke-dasharray="${num(p.o.dash[0] * w)} ${num(p.o.dash[1] * w)}"` : ""}`;
    defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="${num(bb.minX - r)}" y="${num(bb.minY - r)}" width="${num(bb.maxX - bb.minX + 2 * r)}" height="${num(bb.maxY - bb.minY + 2 * r)}"><path d="${d}" fill="none"${line}/></mask>`);
  };
  const paintAttrOf = (p: Placed, which: "fill" | "stroke", paint: Paint | null, d?: string): string => {
    if (paint === null) return ` ${which}="none"`;
    if (isTexture(paint)) {
      // an objects fill: the tile as a picture, put where the canvas puts it, one image for each tile in view, cut to the shape (a <pattern> is
      // left for very many tiles: viewers that read Qt's SVG or import into design tools leave a <pattern> empty); a picture is one image of it, the same way
      // the shapes of the source as vectors: all of them as one tile, or (varied, each object) one piece for each object
      const vector = (ids: readonly string[], colour?: string): { svg: string; w: number; h: number } | null => {
        const all = sourceOf && depth < 2 ? sourceOf(ids) : null, swap = all && colour ? recoloured(all, colour) : null;
        const src = swap ? all!.map((o) => swap(o) as PathObject) : all;
        const svg = src?.length ? exportSvg(src, space, maskOf, undefined, sourceOf, true, depth + 1) : null;
        const vb = svg ? /viewBox="0 0 ([\d.e+-]+) ([\d.e+-]+)"/.exec(svg) : null;
        return svg && vb ? { svg, w: Number(vb[1]), h: Number(vb[2]) } : null;
      };
      /** The tiles in view, cut to the shape (drawn before it) or to its line (after it). */
      const covered = (id: string, uses: string): string => {
        if (which === "stroke") {
          lineMask(p, `${id}c`, d!);
          coverLine += `  <g${p.o.opacity < 1 ? ` opacity="${num(p.o.opacity)}"` : ""}${p.o.blend ? ` style="mix-blend-mode:${p.o.blend}"` : ""} mask="url(#${id}c)">${under(w, h)}${uses}</g>\n`;
          return ` stroke="none"`;
        }
        defs.push(`<clipPath id="${id}c"><path d="${d}"${p.o.evenodd ? ' clip-rule="evenodd"' : ""}/></clipPath>`);
        cover += `  <g clip-path="url(#${id}c)">${under(w, h)}${uses}</g>\n`;
        return ` fill="none"`;
      };
      /** The colour under the tiles, over this much. */
      const under = (w: number, h: number): string => (paint.background && paint.mode === "tile" ? `<rect width="${num(w)}" height="${num(h)}" fill="${paint.background}"/>` : "");
      const varied = isVaried(paint) ? varyOf(paint) : null, colours = varied?.colours?.length ? varied.colours : [undefined];
      const pieces = paint.src.kind !== "objects" ? null : (varied?.each ? textureUnits(paint.src) : [paint.src.ids]).flatMap((ids) => colours.map((c) => vector(ids, c)));
      const fillers = varied && paint.filler ? textureUnits(paint.filler).map((ids) => vector(ids)) : [];
      const allVector = !!pieces?.length && pieces.every((x) => x !== null) && fillers.every((x) => x !== null);
      const inner = !varied && allVector ? pieces![0]!.svg : null;
      const box = inner ? ([inner, String(pieces![0]!.w), String(pieces![0]!.h)] as const) : null;
      let tex = svgTexture(p.o, paint, (x, y) => { const [px, py] = p.at(x, y); return [(px - minX) * sc, (py - minY) * sc]; }, !inner && !(varied && allVector));
      if (tex) {
        usesXlink = true;
        const id = `t${defs.length}`;
        const pre = (k: string) => (t: string): string => t.replace(/\bid="([^"]+)"/g, `id="${k}$1"`).replace(/url\(#([^)]+)\)/g, `url(#${k}$1)`).replace(/href="#([^"]+)"/g, `href="#${k}$1"`);
        const body = (svg: string): { defs: string; content: string } => ({ defs: /<defs>([\s\S]*?)<\/defs>/.exec(svg)?.[1] ?? "", content: svg.slice(svg.indexOf(">") + 1, svg.lastIndexOf("</svg>")).replace(/<defs>[\s\S]*?<\/defs>/, "") });
        if (tex.vary && allVector && d !== undefined) {
          // varied copies as vectors (ADR 0173): each piece written once, and a <use> of it for each copy in view, moved, turned, scaled and mirrored as on the canvas
          const vt = tex;
          const m = new DOMMatrix([...vt.matrix]).inverse();
          const cs = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => m.transformPoint(new DOMPoint(x, y)));
          const l = vt.vary!.layout, M = paint.tile === "scatter" ? 3 : 2;
          const [i0, i1] = [Math.floor(Math.min(...cs.map((c) => c.x)) / vt.cw) - M, Math.ceil(Math.max(...cs.map((c) => c.x)) / vt.cw) + M];
          const [j0, j1] = [Math.floor(Math.min(...cs.map((c) => c.y)) / vt.ch) - M, Math.ceil(Math.max(...cs.map((c) => c.y)) / vt.ch) + M];
          if (isLaid(paint.tile) || (i1 - i0 + 1) * (j1 - j0 + 1) * vt.tiles.length <= MAX_TILE_USES) {
            const every = [...pieces!, ...fillers];
            every.forEach((pc, k) => {
              const b = body(pc!.svg);
              const r = pre(`${id}p${k}_`);
              defs.push(r(b.defs), `<g id="${id}p${k}">${r(b.content)}</g>`);
            });
            const mat = `matrix(${vt.matrix.map(num).join(" ")})`;
            const uses: string[] = [];
            eachCopy(paint, l, vt.vary!.sizes, [i0, i1, j0, j1], (c) => {
              const at = c.filler ? pieces!.length + c.src : c.src * colours.length + (colours.length > 1 ? c.colour : 0), pc = every[at];
              if (!pc) return;
              uses.push(`<use xlink:href="#${id}p${at}" transform="${mat} translate(${num(c.x)} ${num(c.y)}) rotate(${num(c.rot)}) scale(${num(c.k * (c.flip ? -1 : 1) * (c.w / pc.w))} ${num(c.k * (c.h / pc.h))}) translate(${num(-pc.w / 2)} ${num(-pc.h / 2)})"${c.alpha === undefined ? "" : ` opacity="${num(c.alpha)}"`}/>`);
            });
            return covered(id, uses.join(""));
          }
          tex = svgTexture(p.o, paint, (x, y) => { const [px, py] = p.at(x, y); return [(px - minX) * sc, (py - minY) * sc]; }, true) ?? tex;
        }
        // varied, as a picture: the block of cells the copies repeat after is the tile
        if (tex.vary) tex = { ...tex, cw: tex.vary.period * tex.cw, ch: tex.vary.period * tex.ch, tw: tex.vary.period * tex.cw, th: tex.vary.period * tex.ch, tiles: [[0, 0]] };
        // the shapes of the source, written once (their own gradients and masks with them) and scaled to the tile; a picture of the tile when they are not all shapes
        let img = `<image id="${id}i" xlink:href="${tex.href}" width="${num(tex.tw)}" height="${num(tex.th)}" preserveAspectRatio="none"/>`;
        if (inner && box) {
          const rename = pre(`${id}_`);
          const b = body(inner);
          if (inner.includes("xmlns:xlink")) usesXlink = true;
          img = rename(b.defs) + `<g id="${id}i" transform="scale(${num(tex.tw / Number(box[1]))} ${num(tex.th / Number(box[2]))})">${rename(b.content)}</g>`;
        }
        const m = new DOMMatrix([...tex.matrix]);
        const inv = m.inverse();
        const corners = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => inv.transformPoint(new DOMPoint(x, y)));
        const [u0, u1] = [Math.min(...corners.map((c) => c.x)), Math.max(...corners.map((c) => c.x))];
        const [v0, v1] = [Math.min(...corners.map((c) => c.y)), Math.max(...corners.map((c) => c.y))];
        const [i0, i1, j0, j1] = tex.repeat ? [Math.floor(u0 / tex.cw) - 1, Math.ceil(u1 / tex.cw), Math.floor(v0 / tex.ch) - 1, Math.ceil(v1 / tex.ch)] : [0, 0, 0, 0];
        const count = (i1 - i0 + 1) * (j1 - j0 + 1) * tex.tiles.length;
        if (d !== undefined && count <= MAX_TILE_USES) {
          const mat = `matrix(${tex.matrix.map(num).join(" ")})`;
          const uses: string[] = [];
          for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const [tx, ty] of tex.tiles) uses.push(`<use xlink:href="#${id}i" transform="${mat} translate(${num(tx + i * tex.cw)} ${num(ty + j * tex.ch)})"/>`);
          defs.push(img);
          return covered(id, uses.join(""));
        }
        const [cellW, cellH] = [tex.cw, tex.ch];
        const cells = tex.tiles.flatMap(([tx, ty]) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => `<use xlink:href="#${id}i" x="${num(tx + i * cellW)}" y="${num(ty + j * cellH)}"/>`)));
        defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="${num(tex.cw)}" height="${num(tex.ch)}" patternTransform="matrix(${tex.matrix.map(num).join(" ")})">${under(tex.cw, tex.ch)}${img}${cells.join("")}</pattern>`);
        return ` ${which}="url(#${id})"`;
      }
    }
    const mesh = meshOf(paint);
    if (mesh && d !== undefined) {
      // a gradient mesh: a picture of it over the shape's box, turned with it, cut to the shape or to the line
      const b = geometryBounds(p.o.base ?? p.o.sub), r = Math.min(8, Math.max(1 / 8, (b.maxX - b.minX) / (b.maxY - b.minY) || 1)), pw = Math.round(ANGULAR_PX * Math.min(1, r)), ph = Math.round(ANGULAR_PX * Math.min(1, 1 / r)), href = pictureOf(meshPixels(mesh, pw, ph), pw, ph);
      if (href) {
        usesXlink = true;
        const at = (u: number, v: number): [number, number] => { const [x, y] = p.at(...boxToLocal(p.o, u, v)); return [(x - minX) * sc, (y - minY) * sc]; }, [x0, y0] = at(0, 0), [x1, y1] = at(1, 0), [x2, y2] = at(0, 1);
        const id = `v${defs.length}`, image = `<image xlink:href="${href}" width="${pw}" height="${ph}" preserveAspectRatio="none" transform="matrix(${[(x1 - x0) / pw, (y1 - y0) / pw, (x2 - x0) / ph, (y2 - y0) / ph, x0, y0].map(num).join(" ")})"/>`, grp = `${p.o.opacity < 1 ? ` opacity="${num(p.o.opacity)}"` : ""}${p.o.blend ? ` style="mix-blend-mode:${p.o.blend}"` : ""}`;
        if (which === "fill") {
          defs.push(`<clipPath id="${id}"><path d="${d}"${p.o.evenodd ? ' clip-rule="evenodd"' : ""}/></clipPath>`);
          cover += `  <g${grp} clip-path="url(#${id})">${image}</g>\n`;
          return ` fill="none"`;
        }
        lineMask(p, id, d);
        coverLine += `  <g${grp} mask="url(#${id})">${image}</g>\n`;
        return ` stroke="none"`;
      }
    }
    if (isGradient(paint) && paint.type === "angular" && d !== undefined) {
      // an angular gradient: a picture of it, cut to the shape (the fill) or to the line (the outline: a mask of the stroked path)
      const lg = localGradient(p.o, paint);
      if (lg.type === "angular") {
        const [gx, gy] = [(p.at(lg.cx, lg.cy)[0] - minX) * sc, (p.at(lg.cx, lg.cy)[1] - minY) * sc];
        const bb = geometryBounds(mapSubs(p.subs, (x, y) => [(x - minX) * sc, (y - minY) * sc]));
        const reach = which === "stroke" ? lineReach(p) : 0;
        const box = { x: bb.minX - reach, y: bb.minY - reach, w: bb.maxX - bb.minX + 2 * reach, h: bb.maxY - bb.minY + 2 * reach };
        const href = angularPicture(paint as Gradient & { type: "angular" }, box, gx, gy, lg.a0);
        if (href) {
          usesXlink = true;
          const id = `v${defs.length}`;
          const image = `<image xlink:href="${href}" x="${num(box.x)}" y="${num(box.y)}" width="${num(box.w)}" height="${num(box.h)}" preserveAspectRatio="none"/>`;
          const grp = `${p.o.opacity < 1 ? ` opacity="${num(p.o.opacity)}"` : ""}${p.o.blend ? ` style="mix-blend-mode:${p.o.blend}"` : ""}`;
          if (which === "fill") {
            defs.push(`<clipPath id="${id}"><path d="${d}"${p.o.evenodd ? ' clip-rule="evenodd"' : ""}/></clipPath>`);
            cover += `  <g${grp} clip-path="url(#${id})">${image}</g>\n`;
            return ` fill="none"`;
          }
          lineMask(p, id, d);
          coverLine += `  <g${grp} mask="url(#${id})">${image}</g>\n`;
          return ` stroke="none"`;
        }
      }
    }
    if (!isGradient(paint)) {
      const c = colour(solidOf(paint)); // (a picture still being decoded, or an objects fill not ready: its average colour)
      return ` ${which}="${c.rgb}"${c.a < 1 ? ` ${which}-opacity="${c.a}"` : ""}`;
    }
    const id = `g${defs.length}`;
    defs.push(gradientDef(id, p, paint));
    return ` ${which}="url(#${id})"`;
  };
  const gradientDef = (id: string, p: Placed, g: Gradient): string => {
    const lg = localGradient(p.o, g);
    const to = (x: number, y: number): string => {
      const [px, py] = p.at(x, y);
      return `${num((px - minX) * sc)}`.concat(" ", num((py - minY) * sc));
    };
    const stops = g.stops.map((s) => {
      const c = colour(s.c);
      return `<stop offset="${num(s.o)}" stop-color="${c.rgb}"${c.a < 1 ? ` stop-opacity="${c.a}"` : ""}/>`;
    }).join("");
    if (lg.type === "linear") {
      const [x0, y0] = to(lg.x0, lg.y0).split(" ");
      const [x1, y1] = to(lg.x1, lg.y1).split(" ");
      return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}">${stops}</linearGradient>`;
    }
    if (lg.type === "angular") {
      // (SVG has no sweep: a linear gradient from the centre along the first edge stands in, over the shape's size)
      const b = geometryBounds(p.o.base ?? p.o.sub);
      const reach = Math.max(b.maxX - b.minX, b.maxY - b.minY);
      const [x0, y0] = to(lg.cx, lg.cy).split(" ");
      const [x1, y1] = to(lg.cx + Math.cos(lg.a0) * reach, lg.cy + Math.sin(lg.a0) * reach).split(" ");
      return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}">${stops}</linearGradient>`;
    }
    const [cx, cy] = to(lg.cx, lg.cy).split(" ");
    const oval = lg.oval ? ` gradientTransform="translate(${cx} ${cy}) rotate(${num((lg.oval.a * 180) / Math.PI)}) scale(1 ${num(lg.oval.R2 / lg.R)}) translate(${-Number(cx)} ${-Number(cy)})"` : "";
    return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${num(lg.R * p.k * sc)}"${oval}>${stops}</radialGradient>`;
  };
  /** The arrow heads of an open path as shapes of the outline's paint, turned along the line at its ends (ADR 0142). */
  const arrowsSvg = (p: Placed, subs: readonly SubPath[], width: number): string => {
    const o = p.o;
    if ((!o.arrowStart && !o.arrowEnd) || o.stroke === null) return "";
    const L = ARROW_LEN * width;
    let out = "";
    const head = (kind: Arrow, x: number, y: number, ux: number, uy: number): void => {
      const wx = -uy * L * 0.5, wy = ux * L * 0.5;
      const bx = x - ux * L, by = y - uy * L;
      const pts = `${num(bx + wx)} ${num(by + wy)} ${num(x)} ${num(y)} ${num(bx - wx)} ${num(by - wy)}`;
      if (kind === "dot") out += `\n  <circle cx="${num(x)}" cy="${num(y)}" r="${num(L * 0.4)}"${paintAttr(p, "fill", o.stroke)}/>`;
      else if (kind === "triangle") out += `\n  <polygon points="${pts}"${paintAttr(p, "fill", o.stroke)}/>`;
      else out += `\n  <polyline points="${pts}" fill="none"${paintAttr(p, "stroke", o.stroke)} stroke-width="${num(width)}" stroke-linejoin="miter"/>`;
    };
    for (const s of subs) {
      const c = s.n.length / NODE;
      if (s.closed || c < 2) continue;
      const dir = (i: number, j: number, hin: number, hout: number): [number, number] => {
        // out of the line at node i: from the nearest control point (or neighbouring node) that is not the node itself
        for (const [x, y] of [[s.n[i * NODE + hin]!, s.n[i * NODE + hin + 1]!], [s.n[j * NODE + hout]!, s.n[j * NODE + hout + 1]!], [s.n[j * NODE]!, s.n[j * NODE + 1]!]] as const) {
          const dx = s.n[i * NODE]! - x, dy = s.n[i * NODE + 1]! - y, d = Math.hypot(dx, dy);
          if (d > 1e-9) return [dx / d, dy / d];
        }
        return [1, 0];
      };
      if (o.arrowEnd) {
        const [ux, uy] = dir(c - 1, c - 2, 2, 4);
        head(o.arrowEnd, s.n[(c - 1) * NODE]!, s.n[(c - 1) * NODE + 1]!, ux, uy);
      }
      if (o.arrowStart) {
        const [ux, uy] = dir(0, 1, 4, 2);
        head(o.arrowStart, s.n[0]!, s.n[1]!, ux, uy);
      }
    }
    return out;
  };
  const render = (p: Placed): string => {
    const o = p.o;
    const subs = mapSubs(p.subs, (x, y) => [(x - minX) * sc, (y - minY) * sc]);
    const width = o.width * p.k * sc;
    const map = (xs: readonly SubPath[]): SubPath[] => mapSubs(xs, (x, y) => [(x - minX) * sc, (y - minY) * sc]);
    // A vector network (ADR 0146): the regions its edges enclose are filled, the edges are stroked.
    // A live width profile (ADR 0150): the outline's shape is filled with the outline's paint, and the line itself is not stroked.
    const live = !!o.profile && !o.net && o.stroke !== null;
    const split = o.net ? regionSplit({ sub: p.subs, regions: o.regions }) : null;
    const regions = split ? map(split.base) : null;
    cover = "";
    coverLine = "";
    const d = pathData(subs);
    // An outline inside or outside its edge (as the canvas draws it): the centred line of twice the width, cut to the inside of the shape (a clip
    // path) or to what is outside it (a mask), over the fill. The fill and the outline are one group, so opacity and blend mode apply to both.
    const side = !split && !live && o.stroke !== null ? alignOf(o) : undefined;
    if (side) {
      const lineW = width * 2;
      const id = `a${defs.length}`;
      const big = Math.max(w, h) * 2 + lineW;
      const rule = o.evenodd ? ' fill-rule="evenodd"' : "";
      defs.push(side === "inside"
        ? `<clipPath id="${id}"><path d="${d}"${o.evenodd ? ' clip-rule="evenodd"' : ""}/></clipPath>`
        : `<mask id="${id}" maskUnits="userSpaceOnUse" x="${num(-big)}" y="${num(-big)}" width="${num(w + 2 * big)}" height="${num(h + 2 * big)}"><rect x="${num(-big)}" y="${num(-big)}" width="${num(w + 2 * big)}" height="${num(h + 2 * big)}" fill="#fff"/><path d="${d}" fill="#000"${rule}/></mask>`);
      const cap = o.dash && o.dash[0] === 0 ? "round" : (o.cap ?? "round");
      let st = ` d="${d}" fill="none"${paintAttr(p, "stroke", o.stroke)} stroke-width="${num(lineW)}" stroke-linejoin="${o.join ?? "round"}" stroke-linecap="${cap}"`;
      if (o.miterAngle !== undefined && o.join === "miter") st += ` stroke-miterlimit="${num(miterLimitOf(o.miterAngle))}"`;
      if (o.dash) {
        // (twice as wide, so the caps reach twice as far past a dash: the dash is cut shorter and the gap longer by as much, as the canvas does)
        const dash = Math.max(0, o.dash[0] * width - (cap === "butt" ? 0 : width));
        st += ` stroke-dasharray="${num(dash)} ${num((o.dash[0] + o.dash[1]) * width - dash)}"`;
        if (o.dashOffset) st += ` stroke-dashoffset="${num(o.dashOffset * width)}"`;
      }
      const fillEl = o.fill !== null ? `  <path d="${d}"${paintAttr(p, "fill", o.fill, d)}${rule}/>\n` : "";
      const inner = `${cover}${fillEl}  <g ${side === "inside" ? "clip-path" : "mask"}="url(#${id})"><path${st}/></g>`;
      const wrap = `${o.opacity < 1 ? ` opacity="${num(o.opacity)}"` : ""}${o.blend ? ` style="mix-blend-mode:${o.blend}"` : ""}${o.name ? ` id="${esc(o.name.replace(/\s+/g, "-"))}"` : ""}`;
      return wrap ? `  <g${wrap}>\n${inner}\n  </g>` : inner;
    }
    let a = ` d="${d}"` + (split ? ' fill="none"' : paintAttr(p, "fill", o.fill, live ? undefined : d)) + (live ? "" : paintAttr(p, "stroke", o.stroke, d));
    if (!split && o.fill !== null && o.evenodd) a += ` fill-rule="evenodd"`;
    if (o.stroke !== null && !live) {
      a += ` stroke-width="${num(width)}"`;
      if (o.join) a += ` stroke-linejoin="${o.join}"`;
      else a += ` stroke-linejoin="round"`;
      if (o.miterAngle !== undefined && o.join === "miter") a += ` stroke-miterlimit="${num(miterLimitOf(o.miterAngle))}"`;
      a += ` stroke-linecap="${o.dash && o.dash[0] === 0 ? "round" : (o.cap ?? "round")}"`;
      if (o.dash) a += ` stroke-dasharray="${num(o.dash[0] * width)} ${num(o.dash[1] * width)}"`;
      if (o.dash && o.dashOffset) a += ` stroke-dashoffset="${num(o.dashOffset * width)}"`;
    }
    if (o.opacity < 1) a += ` opacity="${num(o.opacity)}"`;
    if (o.blend) a += ` style="mix-blend-mode:${o.blend}"`;
    if (o.name) a += ` id="${esc(o.name.replace(/\s+/g, "-"))}"`;
    const common = `${o.opacity < 1 ? ` opacity="${num(o.opacity)}"` : ""}${o.blend ? ` style="mix-blend-mode:${o.blend}"` : ""}`;
    const fillPart = split
      ? [...(o.fill !== null && regions!.length ? [`  <path d="${pathData(regions!)}"${paintAttr(p, "fill", o.fill, pathData(regions!))}${o.evenodd ? ' fill-rule="evenodd"' : ""}${common}/>\n`] : []),
        ...split.own.filter((r) => r.paint !== null).map((r) => `  <path d="${pathData(map([r.sub]))}"${paintAttr(p, "fill", r.paint, pathData(map([r.sub])))}${common}/>\n`)].join("")
      : "";
    if (live) {
      const { rot: _r, base: _b, ...flat } = o;
      const shape = outlineOf({ ...flat, sub: subs, width }, o.profile);
      const common2 = `${o.opacity < 1 ? ` opacity="${num(o.opacity)}"` : ""}${o.blend ? ` style="mix-blend-mode:${o.blend}"` : ""}`;
      return (o.fill !== null ? `  <path${a}/>\n` : "") + `  <path d="${pathData(shape)}"${paintAttr(p, "fill", o.stroke)}${common2}/>`;
    }
    return fillPart + (cover ? cover.replace(/<g clip-path/, `<g${common} clip-path`) : "") + `  <path${a}/>` + (coverLine ? `\n${coverLine.trimEnd()}` : "") + arrowsSvg(p, subs, width);
  };
  // Masks (ADR 0144): the mask group's paths become an SVG <mask>; an inverted one is turned by a filter. A mask that cannot be placed is left out.
  const maskIds = new Map<string, string | null>();
  const maskFor = (by: string, mode: "alpha" | "luminance", invert: boolean): string | null => {
    const key = `${by}/${mode}/${invert}`;
    if (maskIds.has(key)) return maskIds.get(key)!;
    const members = maskOf(by).filter((m) => !m.hidden && m.sub.length > 0).map(place);
    const id = `m${maskIds.size}`;
    if (!members.length || members.includes(null)) { maskIds.set(key, null); return null; }
    const inner = members.map((m) => render(m!)).join("\n");
    // luminance counts transparent as black, so a black sheet goes under the shapes; the invert filters flip what they let through
    const sheet = mode === "luminance" ? `<rect width="${num(w)}" height="${num(h)}" fill="#000"/>` : "";
    let content = sheet + inner;
    if (invert) {
      const fid = `i${maskIds.size}`;
      defs.push(mode === "alpha"
        ? `<filter id="${fid}"><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1 1"/></filter>`
        : `<filter id="${fid}"><feComponentTransfer><feFuncR type="linear" slope="-1" intercept="1"/><feFuncG type="linear" slope="-1" intercept="1"/><feFuncB type="linear" slope="-1" intercept="1"/></feComponentTransfer></filter>`);
      content = `<g filter="url(#${fid})">${content}</g>`;
    }
    defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${num(w)}" height="${num(h)}">${content}</mask>`);
    maskIds.set(key, id);
    return id;
  };
  // The sheets that cut paths (a sheet's own shape, whatever it is, is the clip): one <clipPath> for each, used by every path on it.
  const clipIds = new Map<string, string>();
  const clipFor = (c: Placed): string => {
    let id = clipIds.get(c.o.id);
    if (!id) {
      id = `c${clipIds.size}`;
      clipIds.set(c.o.id, id);
      defs.push(`<clipPath id="${id}"><path d="${pathData(mapSubs(c.subs, (x, y) => [(x - minX) * sc, (y - minY) * sc]))}"${c.o.evenodd ? ' clip-rule="evenodd"' : ""}/></clipPath>`);
    }
    return id;
  };
  let pad = 0; // room round the drawing for a blur, which spreads past the shapes (the file's box would cut it)
  const body: string[] = [];
  // A sheet with adjustments (`adjustsContents`, as on the canvas): it and what is on it in one group, through its filter (closed at the first
  // object not on it).
  const parentOf = new Map(placed.map((p) => [p.o.id, p.o.parent]));
  const onSheet = (o: CanvasObject, id: string): boolean => {
    for (let q = o.parent; q !== undefined; q = parentOf.get(q)) if (q === id) return true;
    return false;
  };
  // (one group per adjusted sheet, a sheet on one inside its group, as the canvas draws them; each cut by the sheets around it, as it is there)
  const groups: Array<{ sheet: string; start: number; look: string; clips: string[] }> = [];
  const closeGroup = (): void => {
    const g = groups.pop()!;
    let out = `  <g${g.look}>\n${body.splice(g.start).join("\n")}\n  </g>`;
    for (const c of g.clips) out = `  <g clip-path="url(#${c})">\n${out}\n  </g>`;
    body.push(out);
  };
  for (const p of placed) {
    while (groups.length && !onSheet(p.o, groups[groups.length - 1]!.sheet)) closeGroup();
    const m = p.o.mask ? maskFor(p.o.mask.by, p.o.mask.mode, p.o.mask.invert === true) : null;
    let out = render(p);
    const adj = p.o.adjust;
    if (adjustsContents(p.o)) {
      const bb = geometryBounds(mapSubs(p.subs, (x, y) => [(x - minX) * sc, (y - minY) * sc]));
      const id = `a${defs.length}`;
      const ref = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY);
      const one = p.o.container?.one ? `${p.o.opacity < 1 ? ` opacity="${num(p.o.opacity)}"` : ""}${p.o.blend ? ` style="mix-blend-mode:${p.o.blend}"` : ""}` : "", has = adj && !isNeutral(adj);
      if (has) pad = Math.max(pad, svgAdjustReach(adj, ref));
      if (has) defs.push(svgAdjustFilter(adj, id, ref));
      groups.push({ sheet: p.o.id, start: body.length, look: `${has ? ` filter="url(#${id})"` : ""}${one}`, clips: lay.clips(p).map((c) => clipFor(c)) });
      // (the sheet itself goes in its group plain: the group is cut by the sheets around it)
      body.push(m ? `  <g mask="url(#${m})">\n${out}\n  </g>` : out);
      continue;
    } else if (adj && !isNeutral(adj) && isBackdrop(p.o)) {
      // An adjustment shape (ADR 0188): SVG cannot read what is behind, so what is drawn before it is written again, through its adjustments,
      // cut by its outline (marked derived: this app does not read it back as shapes); then the shape itself, plain.
      if (body.length) {
        const bb = geometryBounds(mapSubs(p.subs, (x, y) => [(x - minX) * sc, (y - minY) * sc]));
        const id = `a${defs.length}`;
        defs.push(svgAdjustFilter({ ...adj, dropOpacity: 0, innerOpacity: 0 }, id, Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY)));
        out = `  <g clip-path="url(#${clipFor(p)})" data-canvast-derived="backdrop"><g filter="url(#${id})">\n${body.join("\n")}\n  </g></g>\n${out}`;
      }
    } else if (adj && !isNeutral(adj)) {
      // (a surface is a picture of its tile, repeated over what the shape covers, cut to it)
      for (const l of layersOf(adj)) {
        if (!l.surfaceStrength) continue;
        const bb = geometryBounds(mapSubs(p.subs, (x, y) => [(x - minX) * sc, (y - minY) * sc])), long = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY), href = surfaceTile(l), id = `s${defs.length}`;
        if (!href) continue;
        usesXlink = true;
        defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="256" height="256" patternTransform="translate(${num(bb.minX)} ${num(bb.minY)}) rotate(${num((radiansFromAngle(p.o.rot ?? 0) * 180) / Math.PI)}) scale(${num(surfacePx(l.surfaceSize, long) / 256)})"><image xlink:href="${href}" width="256" height="256"/></pattern>`);
        if (p.o.fill !== null) out += `\n  <path d="${pathData(mapSubs(p.subs, (x, y) => [(x - minX) * sc, (y - minY) * sc]))}"${p.o.evenodd ? ' fill-rule="evenodd"' : ""} fill="url(#${id})" opacity="${num(Math.min(1, l.surfaceStrength / 100) * 0.7 * p.o.opacity)}" data-canvast-derived="surface"/>`;
      }
      // the adjustments of a shape as an SVG filter (the same one the canvas draws it through)
      const bb = geometryBounds(mapSubs(p.subs, (x, y) => [(x - minX) * sc, (y - minY) * sc]));
      const id = `a${defs.length}`;
      const ref = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY);
      pad = Math.max(pad, svgAdjustReach(adj, ref));
      defs.push(svgAdjustFilter(adj, id, ref));
      // (the numbers ride on the group, so this app reads them back as adjustments when the file is made into shapes again)
      out = `  <g filter="url(#${id})" data-canvast-adjust="${esc(JSON.stringify(adj))}">\n${out}\n  </g>`;
    }
    if (m) out = `  <g mask="url(#${m})">\n${out}\n  </g>`;
    // (inside an adjusted sheet's group, what the group is already cut by is not cut again)
    const inGroup = new Set(groups.flatMap((g) => g.clips));
    for (const c of lay.clips(p)) if (!inGroup.has(clipFor(c))) out = `  <g clip-path="url(#${clipFor(c)})">\n${out}\n  </g>`;
    body.push(out);
  }
  while (groups.length) closeGroup();
  return `<svg xmlns="http://www.w3.org/2000/svg"${usesXlink ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : ""} viewBox="0 0 ${num(w + 2 * pad)} ${num(h + 2 * pad)}" width="${size ? esc(size.w) : num(w + 2 * pad)}" height="${size ? esc(size.h) : num(h + 2 * pad)}">\n${defs.length ? `  <defs>${defs.join("")}</defs>\n` : ""}${pad ? `  <g transform="translate(${num(pad)} ${num(pad)})">\n` : ""}${body.join("\n")}${pad ? "\n  </g>" : ""}\n</svg>\n`;
}
