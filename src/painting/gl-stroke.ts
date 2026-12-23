/**
 * Strokes painted on the graphics card: each dab's coverage piles up in a float texture as the processor's `Coverage` piles it (the
 * same tip shapes, flow, washing and build-up, sharpness, texture and noise), the layer with the stroke on it is drawn straight into
 * the layer's own texture, and the coverage is read back once when the pen lifts, so the layer gets exactly what was shown. Only the
 * dab's own box is worked on, whatever the brush's size, so a large soft brush costs the processor nothing while it paints.
 */
import type { Box, GpuStroke, GpuStrokes, GpuTexture, Painting } from "./engine";
import { flowMode, type StampLook } from "./raster";
import type { GpuShape, Shape, TipPicture } from "./tip";
import { BLEND_GLSL, FULL_VS, type GlLayers, type Tex, program } from "./gl-view";

/** One dab added to the coverage under it, for each pixel of the dab's box (drawn into a scratch sheet, then copied over). */
const DAB_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_cov;
uniform sampler2D u_lut;
uniform sampler2D u_pic;
uniform sampler2D u_tex;
uniform ivec2 u_o;
uniform vec2 u_c;
uniform vec2 u_rot;      // cos, sin of the shape's turn
uniform vec2 u_flip;
uniform int u_n;         // samples a side in each pixel
uniform int u_mode;
uniform float u_u[8];
uniform int u_spikes;
uniform float u_flow;
uniform float u_cap;
uniform float u_avg;
uniform int u_wash;
uniform int u_hard;
uniform float u_thr;     // < 0: no sharpness
uniform float u_soft;    // Soften edge, 0 to 100
uniform float u_rand;    // the tip's noise
uniform float u_dens;
uniform uint u_seed;
uniform int u_texMode;   // 0 none, 1 multiply, 2 subtract
uniform float u_texK;
uniform ivec2 u_texOff;
uniform ivec2 u_texSize;
out vec4 o;

float c01(float v) { return clamp(v, 0.0, 1.0); }
float sq(float v) { return v * v; }
float erf(float x) {
  float s = x < 0.0 ? -1.0 : 1.0, a = abs(x), t = 1.0 / (1.0 + 0.3275911 * a);
  return s * (1.0 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-a * a));
}
float lut(int i) { return texelFetch(u_lut, ivec2(i, 0), 0).r; }
float rectBase(vec2 p) {
  if (u_mode == 4) {
    float kx = u_u[0], ky = u_u[1], hwx = u_u[2], hhy = u_u[3], af = u_u[4];
    return c01(af * (erf((hwx + p.x) * kx) + erf((hwx - p.x) * kx)) * (erf((hhy + p.y) * ky) + erf((hhy - p.y) * ky)));
  }
  float res = u_u[2];
  int s = int(floor(abs(p.x) * u_u[0] * res + 0.5)), t = int(floor(abs(p.y) * u_u[1] * res + 0.5)), r = int(res);
  if (s > r || t > r) return 0.0;
  return c01(lut(s) * (1.0 - lut(r - s)) * lut(t) * (1.0 - lut(r - t)));
}
float edge2d(vec2 p, float hw, float hh, bool aa) {
  float x = abs(p.x), y = abs(p.y);
  if (x > hw || y > hh) return 0.0;
  if (!aa) return rectBase(vec2(x, y));
  float xs = hw - 1.0, ys = hh - 1.0;
  if (x > xs || y > ys) {
    float v = 1.0 - rectBase(vec2(x, y));
    if (x > xs) v += (1.0 - v) * (x - xs);
    if (y > ys && v < 1.0) v += (1.0 - v) * (y - ys);
    return 1.0 - c01(v);
  }
  return rectBase(vec2(x, y));
}
float picAt(vec2 q) {
  float w = u_u[0], h = u_u[1], k = u_u[2];
  int pw = int(u_u[3]), ph = int(u_u[4]);
  float u = (q.x + w / 2.0) * k - 0.5, v = (q.y + h / 2.0) * k - 0.5;
  if (u < -1.0 || v < -1.0 || u > float(pw) || v > float(ph)) return 0.0;
  int i = int(floor(u)), j = int(floor(v));
  float fu = u - float(i), fv = v - float(j);
  float a[4];
  for (int n = 0; n < 4; n++) {
    int ix = i + (n & 1), iy = j + (n >> 1);
    a[n] = ix < 0 || iy < 0 || ix >= pw || iy >= ph ? 0.0 : texelFetch(u_pic, ivec2(ix, iy), 0).r;
  }
  return (a[0] * (1.0 - fu) + a[1] * fu) * (1.0 - fv) + (a[2] * (1.0 - fu) + a[3] * fu) * fv;
}
float value(float xr, float yr) {
  if (u_mode == 1) {
    float n = sq(xr * u_u[0]) + sq(yr * u_u[1]);
    if (n > 1.0) return 0.0;
    float ax = abs(xr) + u_u[4], ay = abs(yr) + u_u[4], nf = sq(ax * u_u[2]) + sq(ay * u_u[3]);
    if (nf < 1.0) return 1.0;
    return 1.0 - (n * (nf - 1.0)) / (nf - n);
  }
  if (u_mode == 2) {
    float ax = abs(xr), ay = abs(yr), nx = ax * u_u[0], ny = ay * u_u[1];
    if (nx > 1.0 || ny > 1.0) return 0.0;
    ax += u_u[4];
    ay += u_u[4];
    float fxr = ax * u_u[2], fyr = ay * u_u[3], fxn = (nx * (fxr - 1.0)) / (fxr - nx), fyn = (ny * (fyr - 1.0)) / (fyr - ny), r = 0.0;
    if (fxr > 1.0) r = fxn;
    if (fxn < fyn && fyr > 1.0) r = fyn;
    return 1.0 - c01(r);
  }
  if (u_mode == 3) {
    float hw = u_u[0], d = sqrt(xr * xr + sq(yr * u_u[1]));
    if (d > hw) return 0.0;
    if (u_u[7] > 0.5 && d > u_u[2]) return 1.0 - c01(u_u[3] + (d - u_u[2]) * u_u[4]);
    float f = d * u_u[5];
    int i = int(f), n = int(u_u[6]);
    return i + 1 < n ? lut(i) + (lut(i + 1) - lut(i)) * (f - float(i)) : 0.0;
  }
  if (u_mode == 4) return edge2d(vec2(xr, yr), u_u[5], u_u[6], u_u[7] > 0.5);
  if (u_mode == 5) {
    float d = sq(xr * u_u[0]) + sq(yr * u_u[1]);
    if (d > 1.0) return 0.0;
    if (u_u[6] > 0.5 && d > u_u[3]) return c01(u_u[4] - (d - u_u[3]) * u_u[5]);
    float res = u_u[2], f = d * res;
    int i = min(int(res), int(f));
    float t = f - float(i);
    return c01((1.0 - t) * lut(i) + t * lut(i + 1));
  }
  if (u_mode == 6) return edge2d(vec2(xr, yr), u_u[3], u_u[4], u_u[5] > 0.5);
  return 0.0;
}
float shapeAt(float x, float y) {
  if (u_mode == 7) return picAt(vec2(x, y));
  float xr = x, yr = abs(y);
  if (u_spikes > 2) {
    // (turned back into the first spike's sector, as many turns as it takes)
    float sector = 3.14159265358979 / float(u_spikes), a = atan(yr, xr);
    if (a > sector) {
      float k = ceil((a - sector) / (2.0 * sector)), t = -2.0 * sector * k, c = cos(t), s = sin(t);
      vec2 r = vec2(c * xr - s * yr, s * xr + c * yr);
      xr = r.x;
      yr = r.y;
    }
  }
  return value(xr, yr);
}
uint hash(uint x) {
  x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16;
  return x;
}
float rnd(ivec2 p, uint k) { return float(hash(uint(p.x) * 73856093u ^ uint(p.y) * 19349663u ^ hash(u_seed + k))) / 4294967295.0; }
void main() {
  ivec2 px = u_o + ivec2(gl_FragCoord.xy);
  float dst = texelFetch(u_cov, px, 0).r;
  o = vec4(dst, 0.0, 0.0, 1.0);
  float step = 1.0 / float(u_n), a = 0.0;
  for (int sy = 0; sy < u_n; sy++) {
    float dy = float(px.y) + (float(sy) + 0.5) * step - u_c.y;
    for (int sx = 0; sx < u_n; sx++) {
      float dx = float(px.x) + (float(sx) + 0.5) * step - u_c.x;
      a += shapeAt((dx * u_rot.x + dy * u_rot.y) * u_flip.x, (-dx * u_rot.y + dy * u_rot.x) * u_flip.y);
    }
  }
  a /= float(u_n * u_n);
  if (a <= 0.0) return;
  if (u_rand > 0.0) a *= 1.0 - u_rand + u_rand * rnd(px, 1u);
  if (u_dens < 1.0 && rnd(px, 2u) > u_dens) return;
  if (u_thr >= 0.0) {
    float a8 = a * 255.0, tol = floor(255.0 - u_thr * 255.0);
    a = a8 > tol ? 1.0 : a8 <= floor((100.0 - u_soft) * tol / 100.0) ? 0.0 : a;
  }
  if (u_texMode > 0) {
    ivec2 d = px - u_texOff, q = d - u_texSize * ivec2(floor(vec2(d) / vec2(u_texSize)));
    float t = texelFetch(u_tex, q, 0).r;
    a = u_texMode == 2 ? max(0.0, a - (t + 1.0 - u_texK)) : a * t * u_texK;
  }
  if (a <= 0.0) return;
  float v;
  if (u_wash == 0) v = dst + (1.0 - dst) * a * u_cap * u_flow;
  else {
    float full, cap = u_hard == 1 ? u_cap * u_flow : u_cap, avg = u_hard == 1 ? u_avg * u_flow : u_avg;
    if (avg > cap) full = avg > dst ? a * cap + (avg - a * cap) * (dst / avg) : dst;
    else full = cap > dst ? dst + (cap - dst) * a : dst;
    float z = u_hard == 1 ? a * cap + dst - a * cap * dst : dst;
    v = z + (full - z) * u_flow;
  }
  o = vec4(v, 0.0, 0.0, 1.0);
}`;

/** The layer as it was under the stroke, with the stroke laid on it as the processor lays it (into the layer's texture, premultiplied). */
const SHOW_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D u_orig;
uniform sampler2D u_cov;
uniform sampler2D u_sel;
uniform int u_hasSel;
uniform vec3 u_colour;
uniform float u_opacity;
uniform int u_erase;
uniform int u_lock;
uniform int u_mode;
out vec4 o;
${BLEND_GLSL}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec4 b = texelFetch(u_orig, px, 0);
  float a = texelFetch(u_cov, px, 0).r;
  if (u_hasSel == 1) a *= texelFetch(u_sel, px, 0).r;
  a = clamp(a, 0.0, 1.0) * u_opacity;
  if (u_erase == 1) { o = b * (1.0 - a); return; }
  if (u_lock == 1 && u_mode == 0) { o = vec4(u_colour * a * b.a + b.rgb * (1.0 - a), b.a); return; }
  if (u_lock == 1) a *= b.a;
  if (u_mode == 16) { o = vec4(min(vec3(1.0), u_colour * a + b.rgb), min(1.0, a + b.a)); return; }
  vec3 cb = b.a > 0.0 ? b.rgb / b.a : vec3(0.0);
  vec3 cs = (1.0 - b.a) * u_colour + b.a * blend(cb, u_colour, u_mode);
  o = vec4(a * cs + b.rgb * (1.0 - a), a + b.a * (1.0 - a));
}`;

interface Target { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number }

export class GlStrokes implements GpuStrokes {
  private readonly dabProg: WebGLProgram;
  private readonly showProg: WebGLProgram;
  private readonly quad: WebGLVertexArrayObject;
  /** The coverage (one float a pixel, the painting's size), the layer as it was, and a scratch sheet for a dab's box. */
  private cov: Target | null = null;
  private orig: Target | null = null;
  private scratch: Target | null = null;
  private readonly layerFb: WebGLFramebuffer;
  private readonly sel: WebGLTexture;
  private readonly lut: WebGLTexture;
  private readonly tex: WebGLTexture;
  private readonly pics = new WeakMap<TipPicture, WebGLTexture>();
  private lutOf: Float32Array | null = null;
  private texOf: Float32Array | null = null;
  private readonly max: number;
  private readonly uDab = new Map<string, WebGLUniformLocation | null>();
  private readonly uShow = new Map<string, WebGLUniformLocation | null>();

  private constructor(private readonly gl: WebGL2RenderingContext, private readonly layers: GlLayers) {
    this.dabProg = program(gl, FULL_VS, DAB_FS);
    this.showProg = program(gl, FULL_VS, SHOW_FS);
    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.layerFb = gl.createFramebuffer()!;
    this.sel = this.blank();
    this.lut = this.blank();
    this.tex = this.blank();
    this.max = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
  }

  /**
   * Strokes on this graphics card, where it can keep float coverage (else null: they stay on the processor). A graphics card the browser
   * only imitates on the processor paints dabs slower than the processor itself, so it is left out unless `anyCard` (for the tests).
   */
  static on(gl: WebGL2RenderingContext, layers: GlLayers, anyCard = false): GlStrokes | null {
    if (!gl.getExtension("EXT_color_buffer_float")) return null;
    if (!anyCard && imitated(gl)) return null;
    try {
      return new GlStrokes(gl, layers);
    } catch {
      return null;
    }
  }

  private texture(): WebGLTexture {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  }
  /** A texture with one empty pixel until it is sent (a sampler never reads nothing). */
  private blank(): WebGLTexture {
    const t = this.texture();
    this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.R32F, 1, 1, 0, this.gl.RED, this.gl.FLOAT, new Float32Array(1));
    return t;
  }
  private target(had: Target | null, w: number, h: number, format: number): Target {
    const gl = this.gl;
    if (had && had.w === w && had.h === h) return had;
    if (had) (gl.deleteTexture(had.tex), gl.deleteFramebuffer(had.fb));
    const tex = this.texture();
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }
  private bind(prog: WebGLProgram, cache: Map<string, WebGLUniformLocation | null>, unit: number, tex: WebGLTexture, name: string): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(this.loc(prog, cache, name), unit);
  }
  private loc(prog: WebGLProgram, cache: Map<string, WebGLUniformLocation | null>, name: string): WebGLUniformLocation | null {
    if (!cache.has(name)) cache.set(name, this.gl.getUniformLocation(prog, name));
    return cache.get(name)!;
  }
  /** A float table or mask sent once while it is the same. */
  private send(tex: WebGLTexture, v: Float32Array, w: number, h: number): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, v);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }

  begin(p: Painting, layer: string, how: Parameters<GpuStrokes["begin"]>[2]): GpuStroke | null {
    const gl = this.gl;
    if (gl.isContextLost() || p.width * p.height > 4e7) return null;
    const lt = this.layers.hold(p, layer);
    if (!lt || lt.w !== p.width || lt.h !== p.height) {
      if (lt) this.layers.release(layer, null);
      return null;
    }
    const cov = (this.cov = this.target(this.cov, p.width, p.height, gl.R32F));
    const orig = (this.orig = this.target(this.orig, p.width, p.height, gl.RGBA8));
    gl.bindFramebuffer(gl.FRAMEBUFFER, cov.fb);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // the layer as it is, kept for the stroke to be laid on again each time
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.layerFb);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, lt.tex, 0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, orig.fb);
    gl.blitFramebuffer(0, 0, p.width, p.height, 0, 0, p.width, p.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    if (how.selection) {
      gl.bindTexture(gl.TEXTURE_2D, this.sel);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, p.width, p.height, 0, gl.RED, gl.UNSIGNED_BYTE, how.selection);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    }
    let ended = false;
    return {
      stamp: (cx, cy, shape, look, texture, seed) => !ended && this.stamp(p, cx, cy, shape, look, texture, seed),
      show: (box) => !ended && this.show(lt, box, how),
      coverage: (box) => (ended ? null : this.read(box)),
      end: (box) => {
        if (ended) return;
        ended = true;
        this.layers.release(layer, box);
      },
    };
  }

  private stamp(p: Painting, cx: number, cy: number, shape: Shape, look: StampLook, texture: GpuTexture | null, seed: number): void {
    const gl = this.gl, g = shape.gpu, cov = this.cov;
    if (!g || !cov || look.flow <= 0 || gl.isContextLost()) return;
    const reach = shape.round ? shape.hw : Math.hypot(shape.hw, shape.hh);
    const x0 = Math.max(0, Math.floor(cx - reach)), y0 = Math.max(0, Math.floor(cy - reach));
    const x1 = Math.min(p.width, Math.ceil(cx + reach)), y1 = Math.min(p.height, Math.ceil(cy + reach));
    if (x0 >= x1 || y0 >= y1) return;
    const pr = this.dabProg, c = this.uDab, u = (n: string): WebGLUniformLocation | null => this.loc(pr, c, n);
    // (every texture made and sent first: making one binds it where another is bound, and a scratch sheet bound to be read while it is
    // drawn on would leave the dab out)
    this.shapeOn(g);
    const pic = g.pic ? this.picture(g.pic) : this.lut;
    if (texture && this.texOf !== texture.mask.v) (this.send(this.tex, texture.mask.v, texture.mask.w, texture.mask.h), (this.texOf = texture.mask.v));
    this.room(Math.min(this.max, x1 - x0), Math.min(this.max, y1 - y0));
    gl.useProgram(pr);
    gl.bindVertexArray(this.quad);
    gl.disable(gl.BLEND);
    this.bind(pr, c, 0, cov.tex, "u_cov");
    this.bind(pr, c, 1, this.lut, "u_lut");
    this.bind(pr, c, 2, pic, "u_pic");
    gl.uniform2f(u("u_c"), cx, cy);
    gl.uniform2f(u("u_rot"), Math.cos(look.angle), Math.sin(look.angle));
    gl.uniform2f(u("u_flip"), look.flipX ? -1 : 1, look.flipY ? -1 : 1);
    gl.uniform1i(u("u_n"), shape.samples);
    gl.uniform1i(u("u_mode"), g.mode);
    const uu = new Float32Array(8);
    uu.set(g.u.slice(0, 8));
    gl.uniform1fv(u("u_u"), uu);
    gl.uniform1i(u("u_spikes"), g.spikes);
    gl.uniform1f(u("u_flow"), look.flow);
    gl.uniform1f(u("u_cap"), look.cap);
    gl.uniform1f(u("u_avg"), Math.max(look.cap, look.average));
    gl.uniform1i(u("u_wash"), look.wash ? 1 : 0);
    gl.uniform1i(u("u_hard"), flowMode.hard ? 1 : 0);
    gl.uniform1f(u("u_thr"), look.threshold ?? -1);
    gl.uniform1f(u("u_soft"), look.soften);
    gl.uniform1f(u("u_rand"), look.randomness);
    gl.uniform1f(u("u_dens"), look.density);
    gl.uniform1ui(u("u_seed"), seed >>> 0);
    gl.uniform1i(u("u_texMode"), texture ? (texture.mode === "subtract" ? 2 : 1) : 0);
    if (texture) {
      gl.uniform1f(u("u_texK"), texture.strength);
      gl.uniform2i(u("u_texOff"), texture.ox, texture.oy);
      gl.uniform2i(u("u_texSize"), texture.mask.w, texture.mask.h);
    }
    this.bind(pr, c, 3, this.tex, "u_tex");
    // the dab's box, a scratch sheet at a time: worked out from the coverage under it, then copied back over it
    for (let by = y0; by < y1; by += this.max)
      for (let bx = x0; bx < x1; bx += this.max) {
        const w = Math.min(this.max, x1 - bx), h = Math.min(this.max, y1 - by);
        const s = this.room(w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
        gl.viewport(0, 0, w, h);
        gl.uniform2i(u("u_o"), bx, by);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.fb);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, cov.fb);
        gl.blitFramebuffer(0, 0, w, h, bx, by, bx + w, by + h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      }
  }
  /** A scratch sheet at least `w` × `h` (grown in steps, kept). */
  private room(w: number, h: number): Target {
    const s = this.scratch;
    if (s && s.w >= w && s.h >= h) return s;
    const up = (v: number): number => Math.min(this.max, 2 ** Math.ceil(Math.log2(Math.max(64, v))));
    return (this.scratch = this.target(s, Math.max(up(w), s?.w ?? 0), Math.max(up(h), s?.h ?? 0), this.gl.R32F));
  }
  private shapeOn(g: GpuShape): void {
    if (g.lut && g.lut !== this.lutOf) {
      this.send(this.lut, g.lut, g.lut.length, 1);
      this.lutOf = g.lut;
    }
  }
  private picture(pic: TipPicture): WebGLTexture {
    let t = this.pics.get(pic);
    if (!t) {
      t = this.texture();
      this.send(t, pic.a, pic.w, pic.h);
      this.pics.set(pic, t);
    }
    return t;
  }

  private show(lt: Tex, b: Box, how: Parameters<GpuStrokes["begin"]>[2]): void {
    const gl = this.gl, cov = this.cov, orig = this.orig;
    if (!cov || !orig || gl.isContextLost()) return;
    const pr = this.showProg, c = this.uShow, u = (n: string): WebGLUniformLocation | null => this.loc(pr, c, n);
    gl.useProgram(pr);
    gl.bindVertexArray(this.quad);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layerFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, lt.tex, 0);
    gl.viewport(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    this.bind(pr, c, 0, orig.tex, "u_orig");
    this.bind(pr, c, 1, cov.tex, "u_cov");
    this.bind(pr, c, 2, this.sel, "u_sel");
    gl.uniform1i(u("u_hasSel"), how.selection ? 1 : 0);
    gl.uniform3f(u("u_colour"), how.colour[0] / 255, how.colour[1] / 255, how.colour[2] / 255);
    gl.uniform1f(u("u_opacity"), how.opacity);
    gl.uniform1i(u("u_erase"), how.erase ? 1 : 0);
    gl.uniform1i(u("u_lock"), how.alphaLock ? 1 : 0);
    gl.uniform1i(u("u_mode"), how.blend);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    lt.mipsStale = true;
  }

  /** Whether the coverage can be read as its one channel (asked once, of the coverage sheet). */
  private redRead: boolean | undefined;
  private read(b: Box): Float32Array | null {
    const gl = this.gl, cov = this.cov;
    if (!cov || gl.isContextLost()) return null;
    const w = b.x1 - b.x0, h = b.y1 - b.y0, out = new Float32Array(w * h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, cov.fb);
    // (the one channel alone where the card allows it: a quarter of what crosses back)
    this.redRead ??= gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT) === gl.RED && gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE) === gl.FLOAT;
    if (this.redRead) gl.readPixels(b.x0, b.y0, w, h, gl.RED, gl.FLOAT, out);
    else {
      const all = new Float32Array(w * h * 4);
      gl.readPixels(b.x0, b.y0, w, h, gl.RGBA, gl.FLOAT, all);
      for (let i = 0; i < out.length; i++) out[i] = all[i * 4]!;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }
}

/** Whether the graphics card is one the browser imitates on the processor (its name says so). */
function imitated(gl: WebGL2RenderingContext): boolean {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}
