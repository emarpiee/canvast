/**
 * Vector paths drawn by the graphics card (B56). A path's outlines for a zoom level (`ProjectedObject.step`) go to the card once, as
 * buffers; each frame then only says where they go, so a frame costs about the same however many curves a drawing has, and copies of a
 * drawing share one set of buffers. Canvas 2D sends every point of every path again on every frame it cannot take from its tiles.
 *
 * A fill is drawn as the card is told to by "stencil, then cover": the triangles fanned from each outline's first point count, in the
 * stencil, how often each pixel is wound round (or flip it, even-odd), and a box over the shape paints where the count is not zero. That is
 * exact for any outline, crossing itself or with holes, with no triangulation. Edges are smoothed by multisampling.
 *
 * Runs of such paths, one after the other in paint order and cut by the same sheets, are drawn here and then put on the 2D canvas in their
 * place (`drawImage`), so what is under and over them, and the sheets' cuts, are as before. Everything else stays with Canvas 2D.
 */
import type { PathObject } from "../doc/model";
import type { FlatPath } from "../doc/path";
import type { ProjectedObject } from "./projection";

interface Mesh {
  vao: WebGLVertexArrayObject;
  buffers: WebGLBuffer[];
  /** Index count of the fans; the cover box's six follow them. */
  fan: number;
  bytes: number;
}

interface Gl {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  program: WebGLProgram;
  uM: WebGLUniformLocation;
  uColor: WebGLUniformLocation;
  max: number;
}

/** Most the card holds for paths (bytes): past it, the least recently drawn shapes give theirs back. */
const MESH_BYTES = 256 * 2 ** 20;

let state: Gl | null | undefined;
// shortcut: off by default: put into the 2D canvas run by run and tile by tile, the card waited on every copy and a large drawing in many
// sheets went from 30 to 1 fps on a real machine (1.2.18); the card has to draw the whole view itself, in a canvas of its own, before this is on.
let enabled = false;
let without = 0;
const meshes = new Map<readonly FlatPath[], Mesh>();
let meshBytes = 0;
const stats = { runs: 0, objects: 0, meshes: 0 };

/** Turn the card's drawing off (exports draw with Canvas 2D, as before; tests compare the two). */
export function setGlPaths(on: boolean): void {
  enabled = on;
}
/** Run `fn` with Canvas 2D only: an export is drawn exactly as before, whatever size it is. */
export function withoutGl<T>(fn: () => T): T {
  without++;
  try {
    return fn();
  } finally {
    without--;
  }
}
export const glPathStats = (): { runs: number; objects: number; meshes: number; bytes: number; on: boolean } => ({ ...stats, meshes: meshes.size, bytes: meshBytes, on: enabled && !!state });

function init(): Gl | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { antialias: true, stencil: true, depth: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false });
  if (!gl) return null;
  const shader = (type: number, src: string): WebGLShader | null => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = shader(gl.VERTEX_SHADER, "#version 300 es\nin vec2 p;uniform float m[6];void main(){gl_Position=vec4(m[0]*p.x+m[2]*p.y+m[4],m[1]*p.x+m[3]*p.y+m[5],0.0,1.0);}");
  const fs = shader(gl.FRAGMENT_SHADER, "#version 300 es\nprecision mediump float;uniform vec4 c;out vec4 o;void main(){o=c;}");
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.bindAttribLocation(program, 0, "p");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  const uM = gl.getUniformLocation(program, "m");
  const uColor = gl.getUniformLocation(program, "c");
  if (!uM || !uColor) return null;
  // (a lost card, a driver reset: the shapes go back to Canvas 2D for the rest of the session)
  canvas.addEventListener("webglcontextlost", () => {
    state = null;
    meshes.clear();
    meshBytes = 0;
  });
  const max = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 8192);
  return { gl, canvas, program, uM, uColor, max };
}

/** Colours as the card takes them (premultiplied), read the way the 2D canvas reads them; null for what is not a plain sRGB colour. */
const colours = new Map<string, readonly [number, number, number, number] | null>();
let colourCtx: CanvasRenderingContext2D | null = null;
function colourOf(css: string): readonly [number, number, number, number] | null {
  let c = colours.get(css);
  if (c !== undefined) return c;
  colourCtx ??= document.createElement("canvas").getContext("2d");
  c = null;
  if (colourCtx) {
    colourCtx.fillStyle = "#000000";
    colourCtx.fillStyle = css;
    const v = String(colourCtx.fillStyle);
    const hex = /^#([0-9a-f]{6})$/i.exec(v);
    const rgba = /^rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\s*\)$/.exec(v);
    if (hex) {
      const n = parseInt(hex[1]!, 16);
      c = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
    } else if (rgba) c = [+rgba[1]! / 255, +rgba[2]! / 255, +rgba[3]! / 255, rgba[4] === undefined ? 1 : +rgba[4]];
  }
  colours.set(css, c);
  return c;
}

/**
 * A path the card can draw here: at a steady zoom level, filled with a plain colour, no outline, drawn as it is (no blend, mask, adjustment,
 * texture). What is not is drawn by Canvas 2D in its place.
 */
export function glDrawable(po: ProjectedObject): boolean {
  const o = po.obj;
  if (o.kind !== "path" || !po.step || po.cover || po.rotated || po.regionFills || po.strokePolys) return false;
  const p = o as PathObject;
  return p.stroke === null && typeof p.fill === "string" && !p.blend && !p.mask && !p.adjust && !p.backdrop && !p.net && !p.profile && colourOf(p.fill) !== null;
}

/** The card can draw on this 2D canvas as it stands (plain painting, a size it can hold). */
export function glReady(ctx: CanvasRenderingContext2D): boolean {
  if (!enabled || without) return false;
  if (state === undefined) state = init();
  if (!state) return false;
  const filter = (ctx as { filter?: string }).filter;
  return ctx.globalAlpha === 1 && ctx.globalCompositeOperation === "source-over" && (filter === undefined || filter === "none") && ctx.canvas.width <= state.max && ctx.canvas.height <= state.max;
}

function meshOf(g: Gl, flats: readonly FlatPath[]): Mesh {
  let m = meshes.get(flats);
  if (m) {
    // (the most recently drawn last: the first are given back first)
    meshes.delete(flats);
    meshes.set(flats, m);
    return m;
  }
  const gl = g.gl;
  let points = 0, fan = 0;
  for (const f of flats) {
    const n = f.pts.length / 2;
    points += n;
    if (n >= 3) fan += 3 * (n - 2);
  }
  const v = new Float32Array(2 * (points + 4));
  const idx = new Uint32Array(fan + 6);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let at = 0, i = 0;
  for (const f of flats) {
    const p = f.pts, n = p.length / 2, base = at;
    for (let j = 0; j < p.length; j += 2) {
      const x = p[j]!, y = p[j + 1]!;
      v[2 * at] = x;
      v[2 * at + 1] = y;
      at++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    for (let j = 1; j + 1 < n; j++) {
      idx[i++] = base;
      idx[i++] = base + j;
      idx[i++] = base + j + 1;
    }
  }
  // The cover box (a pixel wider each way, for the smoothed edge).
  v.set([minX - 1, minY - 1, maxX + 1, minY - 1, maxX + 1, maxY + 1, minX - 1, maxY + 1], 2 * at);
  idx.set([at, at + 1, at + 2, at, at + 2, at + 3], fan);
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  const vb = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const ib = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  m = { vao, buffers: [vb, ib], fan, bytes: v.byteLength + idx.byteLength };
  meshes.set(flats, m);
  meshBytes += m.bytes;
  for (const [k, old] of meshes) {
    if (meshBytes <= MESH_BYTES || old === m) break;
    gl.deleteVertexArray(old.vao);
    for (const b of old.buffers) gl.deleteBuffer(b);
    meshBytes -= old.bytes;
    meshes.delete(k);
  }
  return m;
}

/**
 * Draw a run of `glDrawable` paths (in paint order) onto `ctx` with the card, in the 2D canvas's current transform and cut. False when it
 * cannot (no card): the caller draws them with Canvas 2D.
 */
export function drawGlRun(ctx: CanvasRenderingContext2D, run: readonly ProjectedObject[]): boolean {
  const g = state;
  if (!g || !run.length) return false;
  const gl = g.gl;
  const w = ctx.canvas.width, h = ctx.canvas.height;
  if (g.canvas.width < w || g.canvas.height < h) {
    g.canvas.width = Math.max(g.canvas.width, w);
    g.canvas.height = Math.max(g.canvas.height, h);
  }
  const H = g.canvas.height;
  const t = ctx.getTransform();
  // Only the part of the canvas the run covers is cleared, drawn and put on (a drawing in many sheets is many runs a frame).
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const po of run) {
    const b = po.box;
    for (const [x, y] of [[b.minX, b.minY], [b.maxX, b.minY], [b.minX, b.maxY], [b.maxX, b.maxY]] as const) {
      const dx = t.a * x + t.c * y + t.e, dy = t.b * x + t.d * y + t.f;
      if (dx < x0) x0 = dx;
      if (dx > x1) x1 = dx;
      if (dy < y0) y0 = dy;
      if (dy > y1) y1 = dy;
    }
  }
  const rx = Math.max(0, Math.floor(x0) - 2), ry = Math.max(0, Math.floor(y0) - 2);
  const rw = Math.min(w, Math.ceil(x1) + 2) - rx, rh = Math.min(h, Math.ceil(y1) + 2) - ry;
  if (!(rw > 0 && rh > 0)) return true; // (nothing of it on this canvas)
  gl.viewport(0, H - h, w, h); // (the top left w × h of the card's canvas: what is put on the 2D canvas)
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(rx, H - ry - rh, rw, rh);
  gl.clearColor(0, 0, 0, 0);
  gl.clearStencil(0);
  gl.stencilMask(0xff);
  gl.colorMask(true, true, true, true);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  gl.useProgram(g.program);
  gl.enable(gl.STENCIL_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.CULL_FACE);
  const sx = 2 / w, sy = -2 / h;
  const m = new Float32Array(6);
  for (const po of run) {
    const o = po.obj as PathObject;
    const st = po.step!;
    const mesh = meshOf(g, st.flats);
    // step units → css px (k, ox, oy) → device px (the 2D canvas's transform) → the card's -1..1
    const a = t.a * st.k, b = t.b * st.k, c = t.c * st.k, d = t.d * st.k;
    const e = t.a * st.ox + t.c * st.oy + t.e, f = t.b * st.ox + t.d * st.oy + t.f;
    m[0] = a * sx; m[1] = b * sy; m[2] = c * sx; m[3] = d * sy; m[4] = e * sx - 1; m[5] = f * sy + 1;
    gl.uniform1fv(g.uM, m);
    gl.bindVertexArray(mesh.vao);
    // 1. wind the stencil
    gl.colorMask(false, false, false, false);
    gl.stencilFunc(gl.ALWAYS, 0, 0xff);
    if (o.evenodd) gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
    else {
      gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.INCR_WRAP);
      gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.DECR_WRAP);
    }
    if (mesh.fan) gl.drawElements(gl.TRIANGLES, mesh.fan, gl.UNSIGNED_INT, 0);
    // 2. cover where it is wound, and clear the stencil for the next shape
    const col = colourOf(o.fill as string)!;
    const al = col[3] * o.opacity;
    gl.colorMask(true, true, true, true);
    gl.stencilFunc(gl.NOTEQUAL, 0, 0xff);
    gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO);
    gl.uniform4f(g.uColor, col[0] * al, col[1] * al, col[2] * al, al);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, mesh.fan * 4);
  }
  gl.bindVertexArray(null);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(g.canvas, rx, ry, rw, rh, rx, ry, rw, rh);
  ctx.restore();
  stats.runs++;
  stats.objects += run.length;
  return true;
}
