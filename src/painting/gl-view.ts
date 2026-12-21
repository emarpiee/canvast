/**
 * The painting shown through the graphics card (WebGL2): the composed painting is one texture, updated only in the squares a stroke or a
 * change touched, and drawn to the view as one quad at the view's turn, zoom and mirror, with the checkerboard under it and its thin edge,
 * all in one pass at the screen's size. The view's frames then cost the graphics card a few microseconds, whatever the painting's size,
 * even where the browser draws its 2D canvases without the graphics card. When WebGL2 is not there, the view draws as before (null).
 */
import type { Box, Canvas } from "./engine";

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
void main() {
  // the painting's edge: a thin line one screen pixel wide, as the 2D view draws it
  float edge = 1.0 / u_zoom;
  bool inside = v_px.x >= 0.0 && v_px.y >= 0.0 && v_px.x <= u_size.x && v_px.y <= u_size.y;
  if (!inside) {
    bool line = v_px.x >= -edge && v_px.y >= -edge && v_px.x <= u_size.x + edge && v_px.y <= u_size.y + edge;
    o = line ? vec4(0.0, 0.0, 0.0, 0.35) : vec4(0.0);
    return;
  }
  // the checkerboard under transparent paint: 8 painting px squares
  vec2 cell = floor(v_px / 8.0);
  float dark = mod(cell.x + cell.y, 2.0) < 0.5 ? 1.0 : 0.0;
  vec3 check = mix(vec3(230.0), vec3(207.0), dark) / 255.0;
  vec2 uv = v_px / u_size;
  if (u_nearest > 0.5) uv = (floor(v_px) + 0.5) / u_size;
  vec4 c = texture(u_tex, uv);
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
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.tex = gl.createTexture()!;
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
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
