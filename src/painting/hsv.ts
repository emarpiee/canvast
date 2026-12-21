/**
 * The paint colour turned by a brush's Hue, Saturation and Value options, as the original's HSV adjustment does it (in its HSV model,
 * not its older compatibility one): the hue turned by up to half a turn each way, the chroma scaled (up to 4 times), and the value
 * moved toward white or black taking the chroma with it.
 */
const EPS = 1e-9;

/** `rgb` (0 to 1) changed in place by dh, ds, dv (each -1 to 1). */
export function hsvAdjust(rgb: Float32Array | number[], dh: number, ds: number, dv: number): void {
  const r = rgb[0]!, g = rgb[1]!, b = rgb[2]!;
  const M = Math.max(r, g, b), m = Math.min(r, g, b);
  let chroma = M - m, v = M, h = 0;
  if (!(v > EPS)) {
    chroma = 0;
    v = dv < 0 ? v * (dv + 1) : v + dv * (1 - v);
  } else {
    if (chroma > EPS) {
      h = r === M ? (g - b) / chroma : g === M ? 2 + (b - r) / chroma : 4 + (r - g) / chroma;
      h = h * 60 + dh * 180;
      h = ((h % 360) + 360) % 360;
      chroma = ds > 0 ? Math.min(1, chroma * (1 + ds + 2 * ds * ds)) : chroma * (ds + 1);
    }
    const move = Math.abs(dv);
    v += move * ((dv > 0 ? 1 : 0) - v);
    chroma += move * (0 - chroma);
    v = Math.max(0, Math.min(1, v));
    chroma = Math.min(v, chroma);
  }
  if (v <= EPS) {
    rgb[0] = rgb[1] = rgb[2] = 0;
    return;
  }
  h /= 60;
  const sextant = Math.trunc(h), fract = h - sextant;
  const x = sextant & 1 ? chroma - chroma * fract : chroma * fract, lo = v - chroma;
  const out = [
    [v, x + lo, lo], [x + lo, v, lo], [lo, v, x + lo], [lo, x + lo, v], [x + lo, lo, v], [v, lo, x + lo],
  ][sextant] ?? [v, x + lo, lo];
  for (let k = 0; k < 3; k++) rgb[k] = Math.max(0, Math.min(1, out[k]!));
}
