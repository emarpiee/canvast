/**
 * Whether this computer draws with a graphics chip of its own, not one imitated by the processor (a machine without one, as the test
 * machines): decided once, at the first ask. With one, curves are drawn by the chip and the painter off the page stays off: both put the
 * drawing on the processor, which on such a computer is the part every other program needs (a whole computer held for seconds).
 */
let real: boolean | undefined;
export function realGpu(): boolean {
  if (real !== undefined) return real;
  real = false;
  try {
    if (typeof document === "undefined") return real;
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return real;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    real = !!name && !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    real = false;
  }
  return real;
}
