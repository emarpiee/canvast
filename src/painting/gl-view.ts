/**
 * The painting shown through the graphics card (WebGL2): the composed painting is one texture, updated only in the squares a stroke or a
 * change touched, and drawn to the view as one quad at the view's turn, zoom and mirror, with the checkerboard under it and its thin edge,
 * all in one pass at the screen's size. The view's frames then cost the graphics card a few microseconds, whatever the painting's size,
 * even where the browser draws its 2D canvases without the graphics card. When WebGL2 is not there, the view draws as before (null).
 */
import { hasEffects } from "./layer-style";
import { BLEND_MODES, isNativeBlend, type BlendMode, type Box, type Canvas, type LayerMeta, type Painting } from "./engine";

/**
 * Which channels the view shows (the Channels panel, as the original's canvas): only one colour channel ticked shows it in grey, its alpha
 * kept; else the channels not ticked are shown as 0 (no alpha: clear). The painting itself is not changed. Set before each frame.
 */
export const channelShow: { mask: [number, number, number, number]; one: number } = { mask: [1, 1, 1, 1], one: -1 };
/** The same on straight colour, for a shader: `u_chan` the mask (r, g, b, a), `u_one` the one channel shown in grey (0 r, 1 g, 2 b) or -1. */
const CHANNELS_GLSL = `uniform vec4 u_chan;
uniform int u_one;
vec4 channels(vec4 c) {
  if (u_one >= 0) return vec4(vec3(u_one == 0 ? c.r : u_one == 1 ? c.g : c.b), c.a);
  return c * u_chan;
}`;
const setChannels = (gl: WebGL2RenderingContext, prog: WebGLProgram): void => {
  gl.uniform4fv(gl.getUniformLocation(prog, "u_chan"), channelShow.mask);
  gl.uniform1i(gl.getUniformLocation(prog, "u_one"), channelShow.one);
};

/**
 * The checkerboard under see-through paint, as Settings › Painting › Display sets it (the original's): squares of `size` screen px in two
 * colours, fixed to the screen, or moving with the painting when it is scrolled (`scroll`). Set before each frame.
 */
export const checkLook: { size: number; c1: [number, number, number]; c2: [number, number, number]; scroll: boolean } = { size: 32, c1: [220 / 255, 220 / 255, 220 / 255], c2: [1, 1, 1], scroll: false };
/** The same for a shader: `checks()` is the checkerboard's colour at this fragment. */
const CHECKS_GLSL = `uniform vec3 u_ck;
uniform vec3 u_c1;
uniform vec3 u_c2;
vec3 checks() {
  // (counted down from the top, as the 2D view's pattern: u_ck.yz is where they start, y up)
  vec2 cell = floor(vec2(gl_FragCoord.x - u_ck.y, u_ck.z - gl_FragCoord.y) / u_ck.x);
  return mod(cell.x + cell.y, 2.0) < 0.5 ? u_c1 : u_c2;
}`;
/** `m` takes painting px to device px (y down), on a view `vh` device px tall: the squares start at the painting's corner when they scroll. */
const setChecks = (gl: WebGL2RenderingContext, prog: WebGLProgram, m: DOMMatrix, vh: number): void => {
  const L = checkLook;
  gl.uniform3f(gl.getUniformLocation(prog, "u_ck"), Math.max(1, Math.round(L.size * (window.devicePixelRatio || 1))), L.scroll ? m.e : 0, L.scroll ? vh - m.f : vh);
  gl.uniform3fv(gl.getUniformLocation(prog, "u_c1"), L.c1);
  gl.uniform3fv(gl.getUniformLocation(prog, "u_c2"), L.c2);
};

const VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
uniform mat3 u_toClip;
uniform vec2 u_size;
out vec2 v_px;
void main() {
  // (a quad a little larger than the painting, so its edge line is drawn too)
  vec2 px = mix(vec2(-2.0), u_size + 2.0, a_pos);
  v_px = px;
  vec3 c = u_toClip * vec3(px, 1.0);
  gl_Position = vec4(c.xy, 0.0, 1.0);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 v_px;
uniform sampler2D u_tex;
uniform vec2 u_size;
uniform float u_zoom;
uniform float u_nearest;
out vec4 o;
${CHANNELS_GLSL}
${CHECKS_GLSL}
void main() {
  // the painting's edge: a thin line one screen pixel wide, as the 2D view draws it
  float edge = 1.0 / u_zoom;
  bool inside = v_px.x >= 0.0 && v_px.y >= 0.0 && v_px.x <= u_size.x && v_px.y <= u_size.y;
  if (!inside) {
    bool line = v_px.x >= -edge && v_px.y >= -edge && v_px.x <= u_size.x + edge && v_px.y <= u_size.y + edge;
    o = line ? vec4(0.0, 0.0, 0.0, 0.35) : vec4(0.0);
    return;
  }
  // the checkerboard under transparent paint
  vec3 check = checks();
  vec2 uv = v_px / u_size;
  if (u_nearest > 0.5) uv = (floor(v_px) + 0.5) / u_size;
  vec4 c = channels(texture(u_tex, uv));
  // (the texture holds straight colour; over the checks)
  o = vec4(mix(check, c.rgb, c.a), 1.0);
}`;

export class GlView {
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private tex: WebGLTexture;
  private w = 0;
  private h = 0;
  private mipsStale = true;
  private readonly vao: WebGLVertexArrayObject;
  /** The layers put together here, when it can (else the composed picture is shown). */
  readonly layers: GlLayers;
  private readonly u: Record<"toClip" | "size" | "zoom" | "nearest" | "tex", WebGLUniformLocation | null>;

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const sh = (type: number, src: string): WebGLShader => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "program");
    this.prog = p;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const vao = gl.createVertexArray()!;
    this.vao = vao;
    gl.bindVertexArray(vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.tex = gl.createTexture()!;
    this.layers = new GlLayers(gl, vao);
    this.u = { toClip: gl.getUniformLocation(p, "u_toClip"), size: gl.getUniformLocation(p, "u_size"), zoom: gl.getUniformLocation(p, "u_zoom"), nearest: gl.getUniformLocation(p, "u_nearest"), tex: gl.getUniformLocation(p, "u_tex") };
  }

  /** A view on `canvas`, or null when the browser has no WebGL2 (or it fails). */
  static on(canvas: HTMLCanvasElement): GlView | null {
    try {
      const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
      return gl ? new GlView(gl) : null;
    } catch {
      return null;
    }
  }

  /** A pixel of what was just drawn (device px, from the top), straight colour: for the tests. */
  pixel(x: number, y: number, vh: number): number[] {
    const gl = this.gl, out = new Uint8Array(4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(x, vh - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return [...out];
  }

  /** Its WebGL2 context (for the strokes painted here too). */
  get context(): WebGL2RenderingContext {
    return this.gl;
  }

  get lost(): boolean {
    return this.gl.isContextLost();
  }

  /** The painting's composed picture, all of it (a new painting, a crop, the graphics card's memory given back). */
  setAll(src: Canvas): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (src.width !== this.w || src.height !== this.h) {
      this.w = src.width;
      this.h = src.height;
      this.allocate();
    }
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src as TexImageSource);
    this.mipsStale = true;
  }
  private allocate(): void {
    const gl = this.gl;
    // (a texture can be stored only once: a new one for a new size)
    gl.deleteTexture(this.tex);
    this.tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    const levels = 1 + Math.floor(Math.log2(Math.max(this.w, this.h)));
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, this.w, this.h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  /** Only a box of it changed (a stroke's dabs): that part sent again. */
  setBox(src: Canvas, b: Box): void {
    const gl = this.gl;
    if (src.width !== this.w || src.height !== this.h) return this.setAll(src);
    const x0 = Math.max(0, Math.floor(b.x0)), y0 = Math.max(0, Math.floor(b.y0)), x1 = Math.min(this.w, Math.ceil(b.x1)), y1 = Math.min(this.h, Math.ceil(b.y1));
    if (x1 <= x0 || y1 <= y0) return;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, this.w);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x1 - x0, y1 - y0, gl.RGBA, gl.UNSIGNED_BYTE, src as TexImageSource);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    this.mipsStale = true;
  }

  /**
   * Draw it: `m` takes painting px to the view's device px; the view is `vw` × `vh` device px. Smaller than 100 %, it is drawn from
   * smaller copies made by the graphics card (made again only after a change, and not while the pen is down); past 600 % each pixel shows
   * as a square.
   */
  draw(m: DOMMatrix, vw: number, vh: number, zoom: number, painting: boolean): void {
    const gl = this.gl;
    if (!this.w) return;
    gl.viewport(0, 0, vw, vh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    const small = zoom < 1;
    if (small && this.mipsStale && !painting) {
      gl.generateMipmap(gl.TEXTURE_2D);
      this.mipsStale = false;
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small && !this.mipsStale ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, zoom >= 6 ? gl.NEAREST : gl.LINEAR);
    // painting px → device px → clip space (y down to y up)
    const c = new DOMMatrix().translate(-1, 1).scale(2 / vw, -2 / vh).multiply(m);
    gl.uniformMatrix3fv(this.u.toClip, false, [c.a, c.b, 0, c.c, c.d, 0, c.e, c.f, 1]);
    gl.uniform2f(this.u.size, this.w, this.h);
    gl.uniform1f(this.u.zoom, Math.max(1e-3, Math.hypot(m.a, m.b)));
    gl.uniform1f(this.u.nearest, zoom >= 6 ? 1 : 0);
    gl.uniform1i(this.u.tex, 0);
    setChannels(gl, this.prog);
    setChecks(gl, this.prog, m, vh);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

// ---- the layers put together on the graphics card

/** The blend modes, as the W3C's compositing rules give them: `blend(under, over, mode)` in straight colour (mode: its place in BLEND_MODES). */
export const BLEND_GLSL = `float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
vec3 clipColor(vec3 c) {
  float l = lum(c), n = min(min(c.r, c.g), c.b), x = max(max(c.r, c.g), c.b);
  if (n < 0.0) c = l + (c - l) * l / (l - n);
  if (x > 1.0) c = l + (c - l) * (1.0 - l) / (x - l);
  return c;
}
vec3 setLum(vec3 c, float l) { return clipColor(c + (l - lum(c))); }
float sat(vec3 c) { return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b); }
vec3 setSat(vec3 c, float s) {
  float mx = max(max(c.r, c.g), c.b), mn = min(min(c.r, c.g), c.b);
  if (mx <= mn) return vec3(0.0);
  return (c - mn) * s / (mx - mn);
}
float dodge(float b, float s) { return b == 0.0 ? 0.0 : s >= 1.0 ? 1.0 : min(1.0, b / (1.0 - s)); }
float burn(float b, float s) { return b >= 1.0 ? 1.0 : s <= 0.0 ? 0.0 : 1.0 - min(1.0, (1.0 - b) / s); }
float hard(float b, float s) { return s <= 0.5 ? b * 2.0 * s : 1.0 - (1.0 - b) * (1.0 - (2.0 * s - 1.0)); }
float soft(float b, float s) {
  float d = b <= 0.25 ? ((16.0 * b - 12.0) * b + 4.0) * b : sqrt(b);
  return s <= 0.5 ? b - (1.0 - 2.0 * s) * b * (1.0 - b) : b + (2.0 * s - 1.0) * (d - b);
}
vec3 blend(vec3 b, vec3 s, int m) {
  if (m == 1) return b * s;
  if (m == 2) return b + s - b * s;
  if (m == 3) return vec3(hard(s.r, b.r), hard(s.g, b.g), hard(s.b, b.b));
  if (m == 4) return min(b, s);
  if (m == 5) return max(b, s);
  if (m == 6) return vec3(dodge(b.r, s.r), dodge(b.g, s.g), dodge(b.b, s.b));
  if (m == 7) return vec3(burn(b.r, s.r), burn(b.g, s.g), burn(b.b, s.b));
  if (m == 8) return vec3(hard(b.r, s.r), hard(b.g, s.g), hard(b.b, s.b));
  if (m == 9) return vec3(soft(b.r, s.r), soft(b.g, s.g), soft(b.b, s.b));
  if (m == 10) return abs(b - s);
  if (m == 11) return b + s - 2.0 * b * s;
  if (m == 12) return setLum(setSat(s, sat(b)), lum(b));
  if (m == 13) return setLum(setSat(b, sat(s)), lum(b));
  if (m == 14) return setLum(s, lum(b));
  if (m == 15) return setLum(b, lum(s));
  return s;
}`;

/** Where the screen's pixel is on the painting, and the blend of one layer (or group) over what is under it so far. */
const LAYER_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D u_src;
uniform sampler2D u_back;
uniform sampler2D u_m0;
uniform sampler2D u_m1;
uniform mat3 u_toPaint;
uniform vec2 u_size;
uniform vec2 u_srcSize;
uniform float u_vh;
uniform int u_kind;      // 0: a texture in painting px; 1: one colour; 2: a group's sheet, in screen px
uniform vec4 u_fill;
uniform int u_mode;      // the blend mode's place in BLEND_MODES
uniform float u_opacity;
uniform int u_inherit;   // shown only where what is under it has paint
uniform int u_mk0;       // a mask: 0 none, 1 transparency, 2 colour overlay
uniform int u_mk1;
uniform float u_mo0;
uniform float u_mo1;
uniform vec3 u_mc0;
uniform vec3 u_mc1;
out vec4 o;

${BLEND_GLSL}
vec4 straight(vec4 p) { return p.a > 0.0 ? vec4(p.rgb / p.a, p.a) : vec4(0.0); }
vec4 applyMask(vec4 s, int kind, sampler2D tex, vec2 uv, float k, vec3 colour) {
  if (kind == 1) {
    vec4 m = straight(texture(tex, uv));
    float v = dot(m.rgb, vec3(0.299, 0.587, 0.114)) * m.a;
    s.a *= 1.0 - k * (1.0 - v);
  } else if (kind == 2) {
    s.rgb = mix(s.rgb, colour, k);
  }
  return s;
}
void main() {
  vec2 fc = gl_FragCoord.xy;
  vec4 back = texelFetch(u_back, ivec2(fc), 0);
  vec2 p = (u_toPaint * vec3(fc.x, u_vh - fc.y, 1.0)).xy;
  vec4 s = vec4(0.0);
  bool on = p.x >= 0.0 && p.y >= 0.0 && p.x < u_size.x && p.y < u_size.y;
  if (u_kind == 2) s = straight(texelFetch(u_src, ivec2(fc), 0));
  else if (on && u_kind == 1) s = u_fill;
  else if (u_kind == 0 && p.x >= 0.0 && p.y >= 0.0 && p.x < u_srcSize.x && p.y < u_srcSize.y) s = straight(texture(u_src, p / u_srcSize));
  if (on) {
    s = applyMask(s, u_mk0, u_m0, p / u_size, u_mo0, u_mc0);
    s = applyMask(s, u_mk1, u_m1, p / u_size, u_mo1, u_mc1);
  } else if (u_kind != 2) s = vec4(0.0);
  float as = s.a * u_opacity, ab = back.a;
  vec3 cb = ab > 0.0 ? back.rgb / ab : vec3(0.0);
  if (u_inherit == 1 && u_mode == 0) {
    // (normal, on what is under it only: its colour over it, the alpha left as it was)
    o = vec4(s.rgb * as * ab + back.rgb * (1.0 - as), ab);
    return;
  }
  if (u_inherit == 1) as *= ab;
  if (u_mode == 16) { o = vec4(min(vec3(1.0), s.rgb * as + back.rgb), min(1.0, as + ab)); return; }
  if (u_mode == 17) { o = back * (1.0 - as); return; }
  vec3 cs = (1.0 - ab) * s.rgb + ab * blend(cb, s.rgb, u_mode);
  o = vec4(as * cs + back.rgb * (1.0 - as), as + ab * (1.0 - as));
}`;

/** The finished picture on the screen, over the checkerboard, with the painting's thin edge (as the single-texture view). */
const FINAL_FS = `#version 300 es
precision highp float;
uniform sampler2D u_pic;
uniform mat3 u_toPaint;
uniform vec2 u_size;
uniform float u_vh;
uniform float u_zoom;
out vec4 o;
${CHANNELS_GLSL}
${CHECKS_GLSL}
void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 p = (u_toPaint * vec3(fc.x, u_vh - fc.y, 1.0)).xy;
  float edge = 1.0 / u_zoom;
  bool inside = p.x >= 0.0 && p.y >= 0.0 && p.x <= u_size.x && p.y <= u_size.y;
  if (!inside) {
    bool line = p.x >= -edge && p.y >= -edge && p.x <= u_size.x + edge && p.y <= u_size.y + edge;
    o = line ? vec4(0.0, 0.0, 0.0, 0.35) : vec4(0.0);
    return;
  }
  vec3 check = checks();
  vec4 c = texelFetch(u_pic, ivec2(fc), 0);
  // (premultiplied here: the channels are picked on straight colour)
  if (u_one >= 0 || u_chan != vec4(1.0)) {
    vec4 s = channels(c.a > 0.0 ? vec4(c.rgb / c.a, c.a) : vec4(0.0));
    c = vec4(s.rgb * s.a, s.a);
  }
  o = vec4(check * (1.0 - c.a) + c.rgb, 1.0);
}`;
export const FULL_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
void main() { gl_Position = vec4(a_pos * 2.0 - 1.0, 0.0, 1.0); }`;

export interface Tex { tex: WebGLTexture; w: number; h: number; from: Canvas | null; rev: number; mipsStale: boolean }
interface Sheet { tex: WebGLTexture; fb: WebGLFramebuffer }

/**
 * The layers put together on the graphics card at the screen's size, every frame: each pixel layer, mask and picture is a texture, sent
 * again only where the painting changed; groups are put together on a sheet of their own first (a pass-through group straight onto what
 * is under it), with every blend mode, opacity, clipping (inherit alpha), transparency and colour overlay masks. What it cannot do (filter
 * layers and masks, clone layers, transform masks, more than two masks on a layer, or more than it can hold) leaves the painting to the
 * one-picture view.
 */
export class GlLayers {
  private readonly layerProg: WebGLProgram;
  private readonly finalProg: WebGLProgram;
  private readonly texs = new Map<string, Tex>();
  private readonly pool: Sheet[] = [];
  private sw = 0;
  private sh = 0;
  private dirty: { x0: number; y0: number; x1: number; y1: number } | "all" | null = "all";
  private readonly empty: WebGLTexture;
  private of: Painting | null = null;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly quad: WebGLVertexArrayObject) {
    this.layerProg = program(gl, FULL_VS, LAYER_FS);
    this.finalProg = program(gl, FULL_VS, FINAL_FS);
    this.empty = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.empty);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** A layer whose texture a stroke on the graphics card is painting: not sent from its pixels until it lets go. */
  private held: string | null = null;
  /** A pixel layer's texture as the painting is now (null: another painting's, or none), held for a stroke painting on it. */
  hold(p: Painting, id: string): Tex | null {
    if (this.of !== p) return null;
    this.sync(p, true, 1);
    const t = this.texs.get(id) ?? null;
    if (t) this.held = id;
    return t;
  }
  /** The stroke let go: the layer's texture is sent again from its pixels in the box. */
  release(id: string, box: { x0: number; y0: number; x1: number; y1: number } | null): void {
    if (this.held !== id) return;
    this.held = null;
    const t = this.texs.get(id);
    if (t) t.rev = -1;
    if (box) this.changed(box);
  }

  /** Whether it can show this painting as it is now (else the one-picture view shows it). */
  static can(p: Painting): boolean {
    let bytes = 0;
    const ok = (list: readonly LayerMeta[]): boolean =>
      list.every((n) => {
        if (n.kind === "filter" || n.kind === "clone") return !n.visible;
        // (a layer style is drawn by the one-picture view, which draws its effects)
        if (n.visible && hasEffects(n.style)) return false;
        // (a mode the canvas does not have is composited pixel by pixel by the one-picture view)
        if (n.visible && !isNativeBlend(n.blend)) return false;
        // (active channels are kept by the one-picture view's compositing)
        if (n.visible && n.channels?.some((on) => !on)) return false;
        const masks = (n.masks ?? []).filter((m) => m.visible && m.mask !== "selection");
        if (masks.length > 2 || masks.some((m) => m.mask !== "transparency" && m.mask !== "overlay")) return false;
        if (n.kind === "paint" || n.kind === "file" || n.kind === "vector") bytes += p.width * p.height * 4;
        return n.kind !== "group" || ok(n.children ?? []);
      });
    // (as much as a graphics card can be asked to hold for one painting: else the one-picture view)
    return ok(p.tree) && bytes <= 1.5e9;
  }

  /** The painting changed: in a box, or all of it (`null`). */
  changed(box: { x0: number; y0: number; x1: number; y1: number } | null): void {
    if (!box || this.dirty === "all") this.dirty = "all";
    else this.dirty = this.dirty ? { x0: Math.min(this.dirty.x0, box.x0), y0: Math.min(this.dirty.y0, box.y0), x1: Math.max(this.dirty.x1, box.x1), y1: Math.max(this.dirty.y1, box.y1) } : box;
  }

  /** Put the layers together and show them: `m` takes painting px to device px; the view is `vw` × `vh`. */
  draw(p: Painting, m: DOMMatrix, vw: number, vh: number, zoom: number, painting: boolean): void {
    const gl = this.gl;
    if (this.of !== p) {
      for (const t of this.texs.values()) gl.deleteTexture(t.tex);
      this.texs.clear();
      this.of = p;
      this.dirty = "all";
    }
    this.sync(p, painting, zoom);
    if (vw !== this.sw || vh !== this.sh) {
      for (const s of this.pool) (gl.deleteTexture(s.tex), gl.deleteFramebuffer(s.fb));
      this.pool.length = 0;
      this.sw = vw;
      this.sh = vh;
    }
    const inv = m.inverse(), toPaint = [inv.a, inv.b, 0, inv.c, inv.d, 0, inv.e, inv.f, 1];
    gl.viewport(0, 0, vw, vh);
    gl.bindVertexArray(this.quad);
    gl.disable(gl.BLEND);
    // (the layers over the painting's background colour, premultiplied as the sheets are)
    const root = this.take(), [br, bg, bb, ba] = p.background, k = ba / 255 / 255;
    if (ba > 0) {
      gl.clearColor(br * k, bg * k, bb * k, ba / 255);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    const pic = this.stack(p, p.tree, toPaint, vh, root);
    // the picture over the checkerboard, on the screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.finalProg);
    const u = (n: string): WebGLUniformLocation | null => gl.getUniformLocation(this.finalProg, n);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, pic.tex);
    gl.uniform1i(u("u_pic"), 0);
    gl.uniformMatrix3fv(u("u_toPaint"), false, toPaint);
    gl.uniform2f(u("u_size"), p.width, p.height);
    gl.uniform1f(u("u_vh"), vh);
    gl.uniform1f(u("u_zoom"), Math.max(1e-3, Math.hypot(m.a, m.b)));
    setChannels(gl, this.finalProg);
    setChecks(gl, this.finalProg, m, vh);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.give(pic);
  }

  /** Every texture as the painting is now: new ones made, the changed box sent again, the ones of layers gone let go. */
  private sync(p: Painting, painting: boolean, zoom: number): void {
    const gl = this.gl, seen = new Set<string>(), d = this.dirty;
    this.dirty = null;
    const need = (id: string, src: Canvas | null, w: number, h: number): void => {
      if (!src) return;
      seen.add(id);
      let t = this.texs.get(id);
      const fresh = !t || t.w !== w || t.h !== h;
      if (fresh) {
        if (t) gl.deleteTexture(t.tex);
        t = { tex: gl.createTexture()!, w, h, from: null, rev: -1, mipsStale: true };
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(Math.max(w, h))), gl.RGBA8, w, h);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.texs.set(id, t);
      }
      // (a stroke's sheet holds the layer only where the stroke went, and the layer gets just that at its end: the box is enough)
      const all = fresh || d === "all" || (t!.from !== src && !p.isScratch(src) && !p.isScratch(t!.from));
      const rev = p.revOf(id);
      t!.from = src;
      if (id === this.held) return;
      if (!all && (!d || t!.rev === rev)) return;
      t!.rev = rev;
      gl.bindTexture(gl.TEXTURE_2D, t!.tex);
      // (sent premultiplied, so the graphics card's smoothing does not bleed colour from see-through pixels)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      if (all) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src as TexImageSource);
      else {
        const b = d as { x0: number; y0: number; x1: number; y1: number };
        const x0 = Math.max(0, Math.floor(b.x0)), y0 = Math.max(0, Math.floor(b.y0)), x1 = Math.min(w, Math.ceil(b.x1)), y1 = Math.min(h, Math.ceil(b.y1));
        if (x1 > x0 && y1 > y0) {
          gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0);
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0);
          gl.pixelStorei(gl.UNPACK_ROW_LENGTH, w);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x1 - x0, y1 - y0, gl.RGBA, gl.UNSIGNED_BYTE, src as TexImageSource);
          gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
          gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
        }
      }
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      t!.from = src;
      t!.mipsStale = true;
    };
    const walk = (list: readonly LayerMeta[]): void => {
      for (const n of list) {
        if (n.kind === "paint") need(n.id, p.sourceOf(n.id), p.width, p.height);
        else if (n.kind === "file" || n.kind === "vector" || (n.kind === "fill" && n.gen)) {
          const img = n.kind === "fill" ? p.fillPicture(n) : n.id === p.vectorEditing ? null : (p.images.get(n.id) ?? null);
          if (img) need(n.id, img, img.width, img.height);
        }
        for (const mk of n.masks ?? []) if (mk.mask === "transparency") need(mk.id, p.sourceOf(mk.id), p.width, p.height);
        if (n.children) walk(n.children);
      }
    };
    walk(p.tree);
    for (const [id, t] of [...this.texs]) if (!seen.has(id)) (gl.deleteTexture(t.tex), this.texs.delete(id));
    // (smaller copies for a view smaller than 100 %, made again after a change once the pen is up)
    if (zoom < 1 && !painting) for (const t of this.texs.values()) if (t.mipsStale) (gl.bindTexture(gl.TEXTURE_2D, t.tex), gl.generateMipmap(gl.TEXTURE_2D), (t.mipsStale = false));
    for (const t of this.texs.values()) {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, zoom < 1 && !t.mipsStale ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, zoom >= 6 ? gl.NEAREST : gl.LINEAR);
    }
  }

  /** A sheet of the screen's size (given back with `give`), cleared. */
  private take(): Sheet {
    const gl = this.gl;
    let s = this.pool.pop();
    if (!s) {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.sw, this.sh);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const fb = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      s = { tex, fb };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return s;
  }
  private give(s: Sheet): void {
    this.pool.push(s);
  }

  /** The layers of a list put together on a sheet (each over the one before, as the 2D view does). */
  private stack(p: Painting, list: readonly LayerMeta[], toPaint: number[], vh: number, onto?: Sheet): Sheet {
    let cur = onto ?? this.take();
    for (const n of list) {
      if (!n.visible || p.peeked(n.id) || n.opacity <= 0 || n.kind === "mask") continue;
      if (n.kind === "filter" || n.kind === "clone") continue;
      if (n.kind === "group" && n.passThrough && !n.masks?.some((mk) => mk.visible)) {
        cur = this.stack(p, n.children ?? [], toPaint, vh, cur);
        continue;
      }
      let group: Sheet | null = null;
      if (n.kind === "group") group = this.stack(p, n.children ?? [], toPaint, vh);
      const next = this.take();
      this.layer(p, n, group, cur, toPaint, vh);
      if (group) this.give(group);
      this.give(cur);
      cur = next;
    }
    return cur;
  }

  /** One layer over `back`, drawn into the sheet bound now. */
  private layer(p: Painting, n: LayerMeta, group: Sheet | null, back: Sheet, toPaint: number[], vh: number): void {
    const gl = this.gl, pr = this.layerProg;
    gl.useProgram(pr);
    const u = (k: string): WebGLUniformLocation | null => gl.getUniformLocation(pr, k);
    const bind = (unit: number, tex: WebGLTexture, name: string): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(u(name), unit);
    };
    const t = n.kind === "paint" || (n.kind === "fill" && n.gen) || ((n.kind === "file" || n.kind === "vector") && n.id !== p.vectorEditing) ? this.texs.get(n.id) : undefined;
    bind(0, group ? group.tex : (t?.tex ?? this.empty), "u_src");
    bind(1, back.tex, "u_back");
    const masks = (n.masks ?? []).filter((mk) => mk.visible && mk.opacity > 0 && mk.mask !== "selection" && !p.peeked(mk.id));
    for (const [i, mk] of [masks[0], masks[1]].entries()) {
      const kind = !mk ? 0 : mk.mask === "transparency" ? 1 : 2;
      bind(2 + i, (mk && this.texs.get(mk.id)?.tex) || this.empty, `u_m${i}`);
      gl.uniform1i(u(`u_mk${i}`), kind);
      gl.uniform1f(u(`u_mo${i}`), mk?.opacity ?? 0);
      const c = mk?.fill ? rgb(mk.fill) : [1, 0, 0];
      gl.uniform3f(u(`u_mc${i}`), c[0]!, c[1]!, c[2]!);
    }
    gl.uniformMatrix3fv(u("u_toPaint"), false, toPaint);
    gl.uniform2f(u("u_size"), p.width, p.height);
    gl.uniform2f(u("u_srcSize"), t?.w ?? p.width, t?.h ?? p.height);
    gl.uniform1f(u("u_vh"), vh);
    gl.uniform1i(u("u_kind"), group ? 2 : n.kind === "fill" && !n.gen ? 1 : 0);
    const f = rgb(n.fill ?? "#000000");
    gl.uniform4f(u("u_fill"), f[0]!, f[1]!, f[2]!, 1);
    gl.uniform1i(u("u_mode"), BLEND_MODES.indexOf(n.blend as BlendMode));
    gl.uniform1f(u("u_opacity"), n.opacity);
    gl.uniform1i(u("u_inherit"), n.inherit ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

export function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const sh = (type: number, src: string): WebGLShader => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "program");
  return p;
}
export const rgb = (hex: string): number[] => {
  const n = parseInt(hex.slice(1, 7), 16) || 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
