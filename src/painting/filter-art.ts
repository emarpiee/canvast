/**
 * The Filter menu's Artistic group (Index Colors, Oilpaint, Pixelize, Posterize, Raindrops) and the filters this file adds to its Other
 * group (Random Noise, Random Pick, Wave, Reset Transparent), each ported from the original's own maths for 8-bit sRGB RGBA.
 * Pixels outside the layer read as transparent black, as the original's empty pixels.
 */
import { type FilterDef, type FilterIO, type FilterValues, bool, clamp, num, rgbOf, str, u16To8, u8To16 } from "./filter-kit";
import { Random2D, SeededRandom } from "./filter-random";
import { lab16Into, rgb8OfLab16Into } from "./lab";
import { nativeIndexPicker, nativeOilpaint } from "./native-dab";

/** The index in `io.src` of the painting's pixel (X, Y), or -1 outside what the filter was given. */
function srcAt(io: FilterIO, X: number, Y: number): number {
  const sx = X - io.x0 + io.ox, sy = Y - io.y0 + io.oy;
  return sx < 0 || sy < 0 || sx >= io.sw || sy >= io.sh ? -1 : (sy * io.sw + sx) * 4;
}

// ---- the original's colour mixing for 8-bit RGBA (its mix op): colours weighted by alpha × weight, divided with rounding.
const MIX_I = new Int32Array(4);
const MIX_W = new Int32Array(4);
/** Mixes `n` pixels of `src` (MIX_I: their index, -1 = transparent; MIX_W: their weights adding up to `sum`) into `out` at `oi`. */
function mixInto(src: Uint8ClampedArray, n: number, sum: number, out: Uint8ClampedArray, oi: number): void {
  let tr = 0, tg = 0, tb = 0, ta = 0;
  for (let k = 0; k < n; k++) {
    const i = MIX_I[k]!;
    if (i < 0) continue;
    const aw = src[i + 3]! * MIX_W[k]!;
    tr += src[i]! * aw;
    tg += src[i + 1]! * aw;
    tb += src[i + 2]! * aw;
    ta += aw;
  }
  if (ta <= 0) {
    out[oi] = out[oi + 1] = out[oi + 2] = out[oi + 3] = 0;
    return;
  }
  const h = Math.floor(ta / 2);
  out[oi] = Math.floor((tr + h) / ta);
  out[oi + 1] = Math.floor((tg + h) / ta);
  out[oi + 2] = Math.floor((tb + h) / ta);
  out[oi + 3] = Math.min(255, Math.floor((ta + Math.floor(sum / 2)) / sum));
}

// ---- Oilpaint: each pixel takes the average colour of the commonest brightness band round it (the original's most-frequent-colour
// search: bands of intensity × Smooth / 255, averaged as 32-bit floats and truncated back to 8 bits).
const N8 = Float32Array.from({ length: 256 }, (_, i) => i / 255);
function oilpaint(io: FilterIO): void {
  const { src, sw, sh, ox, oy, w, h, out, v } = io;
  const R = Math.trunc(num(v, "brushSize")), smooth = Math.trunc(num(v, "smooth")), scale = smooth / 255;
  const band = new Int16Array(sw * sh);
  for (let p = 0, i = 0; p < band.length; p++, i += 4) {
    band[p] = src[i + 3] === 0 ? -1 : Math.trunc(Math.floor((src[i]! * 30 + src[i + 1]! * 59 + src[i + 2]! * 11 + 50) / 100) * scale);
  }
  // (in the compiled code when it is ready: the same bytes)
  if (nativeOilpaint(src, band, sw, sh, ox, oy, w, h, R, smooth, out)) return;
  const count = new Uint8Array(smooth + 1), sums = new Float32Array((smooth + 1) * 4), touched = new Int32Array((2 * R + 1) ** 2);
  for (let by = 0; by < h; by++) {
    const cy = oy + by, y0 = Math.max(0, cy - R), y1 = Math.min(sh - 1, cy + R);
    for (let bx = 0; bx < w; bx++) {
      const cx = ox + bx, o = (by * w + bx) * 4, ca = src[(cy * sw + cx) * 4 + 3]!;
      if (ca === 0) {
        out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
        continue;
      }
      let nt = 0;
      const x0 = Math.max(0, cx - R), x1 = Math.min(sw - 1, cx + R);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const p = y * sw + x, b = band[p]!;
          if (b < 0) continue;
          const i = p * 4, s = b * 4, c = ++count[b]!;
          if (c === 1) {
            touched[nt++] = b;
            sums[s] = N8[src[i]!]!;
            sums[s + 1] = N8[src[i + 1]!]!;
            sums[s + 2] = N8[src[i + 2]!]!;
            sums[s + 3] = N8[src[i + 3]!]!;
          } else {
            sums[s] = sums[s]! + N8[src[i]!]!;
            sums[s + 1] = sums[s + 1]! + N8[src[i + 1]!]!;
            sums[s + 2] = sums[s + 2]! + N8[src[i + 2]!]!;
            sums[s + 3] = sums[s + 3]! + N8[src[i + 3]!]!;
          }
        }
      }
      let best = 0, most = 0;
      for (let t = 0; t < nt; t++) {
        const b = touched[t]!, c = count[b]!;
        if (c > most || (c === most && b < best)) (best = b), (most = c);
      }
      if (most === 0) out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
      else for (let k = 0; k < 4; k++) out[o + k] = Math.trunc(Math.fround(255 * Math.fround(sums[best * 4 + k]! / most)));
      // the original then sets full opacity on as many pixels as the centre's opacity (0..1) truncates to: only an opaque centre
      if (ca === 255) out[o + 3] = 255;
      for (let t = 0; t < nt; t++) count[touched[t]!] = 0;
    }
  }
}

// ---- Pixelize: cells of Pixel width × Pixel height from the image's top left, each the mix of its pixels inside the image.
function pixelize(io: FilterIO): void {
  const { src, w, h, out, v, x0, y0 } = io;
  const pw = Math.max(1, Math.trunc(num(v, "pixelWidth"))), ph = Math.max(1, Math.trunc(num(v, "pixelHeight")));
  const c0 = Math.floor(x0 / pw), c1 = Math.floor((x0 + w - 1) / pw), r0 = Math.floor(y0 / ph), r1 = Math.floor((y0 + h - 1) / ph);
  for (let i = r0; i <= r1; i++) {
    const ya = Math.max(i * ph, 0), yb = Math.min(i * ph + ph, io.height);
    for (let j = c0; j <= c1; j++) {
      const xa = Math.max(j * pw, 0), xb = Math.min(j * pw + pw, io.width), n = (xb - xa) * (yb - ya);
      if (xb <= xa || yb <= ya) continue;
      let tr = 0, tg = 0, tb = 0, ta = 0;
      for (let Y = ya; Y < yb; Y++) {
        for (let X = xa; X < xb; X++) {
          const s = srcAt(io, X, Y);
          if (s < 0) continue;
          const a = src[s + 3]!;
          tr += src[s]! * a;
          tg += src[s + 1]! * a;
          tb += src[s + 2]! * a;
          ta += a;
        }
      }
      let r = 0, g = 0, b = 0, a = 0;
      if (ta > 0) {
        const half = Math.floor(ta / 2);
        r = Math.floor((tr + half) / ta);
        g = Math.floor((tg + half) / ta);
        b = Math.floor((tb + half) / ta);
        a = Math.min(255, Math.floor((ta + Math.floor(n / 2)) / n));
      }
      const wx0 = Math.max(xa, x0) - x0, wx1 = Math.min(xb, x0 + w) - x0, wy0 = Math.max(ya, y0) - y0, wy1 = Math.min(yb, y0 + h) - y0;
      for (let y = wy0; y < wy1; y++) {
        for (let x = wx0, o = (y * w + wx0) * 4; x < wx1; x++, o += 4) (out[o] = r), (out[o + 1] = g), (out[o + 2] = b), (out[o + 3] = a);
      }
    }
  }
}

// ---- Posterize: every channel, alpha too, rounded to the nearest of Steps levels in 16 bits (the original goes through 16-bit sRGB).
function posterize(io: FilterIO): void {
  const step = Math.floor(65535 / Math.trunc(num(io.v, "steps"))), half = Math.floor(step / 2), lut = new Uint8Array(256);
  for (let c = 0; c < 256; c++) {
    const v16 = u8To16(c), m = v16 % step;
    lut[c] = u16To8(v16 + (m > half ? step - m : -m));
  }
  boxDo(io, (s, o) => {
    for (let k = 0; k < 4; k++) io.out[o + k] = lut[io.src[s + k]!]!;
  });
}

/** Calls `f` with each box pixel's index in `src` and in `out`. */
function boxDo(io: FilterIO, f: (s: number, o: number) => void): void {
  for (let by = 0, o = 0; by < io.h; by++) for (let bx = 0, s = ((io.oy + by) * io.sw + io.ox) * 4; bx < io.w; bx++, s += 4, o += 4) f(s, o);
}

// ---- Raindrops: lens-like drops placed at random without overlapping, each magnifying what is under it with a fish-eye curve,
// shaded light and dark round its rim, then softened by a small box blur (the original's raindrops; the drops come out opaque).
function raindrops(io: FilterIO): void {
  const { src, sw, ox, oy, out, v } = io, Width = io.w, Height = io.h;
  if (Width <= 0 || Height <= 0) return;
  // As the original's: it reads the drop size under a name its window never writes, so the size is always its default, 80.
  const DropSize = 80;
  const number = Math.trunc(num(v, "number"));
  const fishEyes = clamp(Math.trunc(num(v, "fishEyes")), 1, 100), fe = fishEyes * 0.01;
  const rng = new SeededRandom(Math.trunc(num(v, "seed")));
  const taken = new Uint8Array(Width * Height); // [column][row]
  const inside = (row: number, col: number): boolean => row >= 0 && row < Height && col >= 0 && col < Width;
  const oi = (row: number, col: number): number => (row * Width + col) * 4;
  for (let drop = 0; drop <= number; drop++) {
    const NewSize = 5 + Math.trunc(rng.bounded(1.0) * (DropSize - 5)), halfSize = Math.trunc(NewSize / 2), Radius = halfSize;
    const s = Radius / Math.log(fe * Radius + 1);
    let x = 0, y = 0, counter = 0, again: boolean;
    do {
      again = false;
      y = Math.trunc(rng.bounded(Width - 1));
      x = Math.trunc(rng.bounded(Height - 1));
      if (taken[y * Height + x]) again = true;
      else {
        for (let i = x - halfSize; i <= x + halfSize && !again; i++) {
          for (let j = y - halfSize; j <= y + halfSize; j++) {
            if (inside(i, j) && taken[j * Height + i]) {
              again = true;
              break;
            }
          }
        }
      }
      counter++;
    } while (again && counter < 10000);
    if (counter >= 10000) break;
    for (let i = -halfSize; i < NewSize - halfSize; i++) {
      for (let j = -halfSize; j < NewSize - halfSize; j++) {
        let r = Math.sqrt(i * i + j * j);
        const a = Math.atan2(i, j);
        if (r > Radius) continue;
        const old = r;
        r = (Math.exp(r / s) - 1) / fe;
        const k = x + Math.trunc(r * Math.sin(a)), l = y + Math.trunc(r * Math.cos(a)), m = x + i, n = y + j;
        if (!inside(k, l) || !inside(m, n)) continue;
        let bright = 0;
        if (old >= 0.9 * Radius) {
          if (a <= 0 && a > -2.25) bright = -80;
          else if (a <= -2.25 && a > -2.5) bright = -40;
          else if (a <= 0.25 && a > 0) bright = -40;
        } else if (old >= 0.8 * Radius) {
          if (a <= -0.75 && a > -1.5) bright = -40;
          else if (a <= 0.1 && a > -0.75) bright = -30;
          else if (a <= -1.5 && a > -2.35) bright = -30;
        } else if (old >= 0.7 * Radius) {
          if (a <= -0.1 && a > -2.0) bright = -20;
          else if (a <= 2.5 && a > 1.9) bright = 60;
        } else if (old >= 0.6 * Radius) {
          if (a <= -0.5 && a > -1.75) bright = -20;
          else if (a <= 0 && a > -0.25) bright = 20;
          else if (a <= -2.0 && a > -2.25) bright = 20;
        } else if (old >= 0.5 * Radius) {
          if (a <= -0.25 && a > -0.5) bright = 30;
          else if (a <= -1.75 && a > -2.0) bright = 30;
        } else if (old >= 0.4 * Radius) {
          if (a <= -0.5 && a > -1.75) bright = 40;
        } else if (old >= 0.3 * Radius) {
          if (a <= 0 && a > -2.25) bright = 30;
        } else if (old >= 0.2 * Radius) {
          if (a <= -0.5 && a > -1.75) bright = 20;
        }
        taken[n * Height + m] = 1;
        const si = ((oy + k) * sw + ox + l) * 4, d = oi(m, n);
        out[d] = clamp(src[si]! + bright, 0, 255);
        out[d + 1] = clamp(src[si + 1]! + bright, 0, 255);
        out[d + 2] = clamp(src[si + 2]! + bright, 0, 255);
        out[d + 3] = 255;
      }
    }
    // the blur works in place, so later pixels already see the blurred ones, as the original's
    const BR = Math.trunc(NewSize / 25) + 1;
    for (let i = -halfSize - BR; i < NewSize - halfSize + BR; i++) {
      for (let j = -halfSize - BR; j < NewSize - halfSize + BR; j++) {
        if (Math.sqrt(i * i + j * j) > Radius * 1.1) continue;
        let R = 0, G = 0, B = 0, px = 0;
        for (let k = -BR; k < BR + 1; k++) {
          for (let l = -BR; l < BR + 1; l++) {
            const m = x + i + k, n = y + j + l;
            if (!inside(m, n)) continue;
            const q = oi(m, n);
            R += out[q]!;
            G += out[q + 1]!;
            B += out[q + 2]!;
            px++;
          }
        }
        const m = x + i, n = y + j;
        if (!inside(m, n)) continue;
        if (px === 0) px = 1;
        const q = oi(m, n);
        out[q] = Math.trunc(R / px);
        out[q + 1] = Math.trunc(G / px);
        out[q + 2] = Math.trunc(B / px);
        out[q + 3] = 255;
      }
    }
  }
}

// ---- Random Noise: pixels picked by a per-pixel random threshold (Level) get a random colour (or grey), mixed in by Opacity.
function noise(io: FilterIO): void {
  const { src, out, v, x0, y0 } = io;
  const level = Math.trunc(num(v, "level")), opacity = Math.trunc(num(v, "opacity")), grey = bool(v, "grayscale");
  const threshold = (100.0 - level) * 0.01, w0 = Math.trunc((255 * opacity) / 100);
  const rt = new Random2D(num(v, "seedThreshold")), rr = new Random2D(num(v, "seedRed")), rg = new Random2D(num(v, "seedGreen")), rb = new Random2D(num(v, "seedBlue"));
  const one = new Uint8ClampedArray(4);
  one[3] = 255;
  for (let by = 0, o = 0; by < io.h; by++) {
    const Y = y0 + by;
    for (let bx = 0; bx < io.w; bx++, o += 4) {
      const X = x0 + bx;
      if (rt.at(X, Y) <= threshold) continue;
      const r = Math.trunc(rr.at(X, Y) * 255);
      one[0] = r;
      one[1] = grey ? r : Math.trunc(rg.at(X, Y) * 255);
      one[2] = grey ? r : Math.trunc(rb.at(X, Y) * 255);
      if (opacity === 100) {
        out[o] = one[0]!;
        out[o + 1] = one[1]!;
        out[o + 2] = one[2]!;
        out[o + 3] = 255;
      } else {
        mix2(one, 0, src, srcAt(io, X, Y), w0, out, o);
      }
    }
  }
}
/** The original's two-colour mix: the pixel of `a` at `ai` weighted `w0`, the layer's pixel at `s` weighted 255 − `w0` (-1: transparent). */
function mix2(a: Uint8ClampedArray, ai: number, src: Uint8ClampedArray, s: number, w0: number, out: Uint8ClampedArray, o: number): void {
  const aw = ai < 0 ? 0 : a[ai + 3]! * w0, bw = s < 0 ? 0 : src[s + 3]! * (255 - w0), ta = aw + bw;
  if (ta <= 0) {
    out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
    return;
  }
  const half = Math.floor(ta / 2);
  for (let k = 0; k < 3; k++) out[o + k] = Math.floor(((ai < 0 ? 0 : a[ai + k]! * aw) + (s < 0 ? 0 : src[s + k]! * bw) + half) / ta);
  out[o + 3] = Math.min(255, Math.floor((ta + 127) / 255));
}

// ---- Random Pick: pixels picked by a random threshold (Level) take a random neighbour's colour within Size of the window.
function randomPick(io: FilterIO): void {
  const { src, out, v, x0, y0 } = io;
  const level = Math.trunc(num(v, "level")), opacity = Math.trunc(num(v, "opacity")), ws = num(v, "windowsize");
  const rt = new Random2D(num(v, "seedThreshold")), rh = new Random2D(num(v, "seedH")), rv = new Random2D(num(v, "seedV"));
  const threshold = (100 - level) / 100.0, w0 = Math.trunc((255 * opacity) / 100);
  for (let by = 0, o = 0; by < io.h; by++) {
    const Y = y0 + by;
    for (let bx = 0; bx < io.w; bx++, o += 4) {
      const X = x0 + bx;
      if (rt.at(X, Y) <= threshold) continue;
      const p = srcAt(io, Math.trunc(X + ws * (rh.at(X, Y) - 0.5)), Math.trunc(Y + ws * (rv.at(X, Y) - 0.5)));
      mix2(src, p, src, srcAt(io, X, Y), w0, out, o);
    }
  }
}

// ---- Wave: each pixel is read from a place moved by a sine or triangle wave across the other direction, sampled between pixels.
function waveCurve(amp: number, wavelength: number, shift: number, shape: number): (t: number) => number {
  const wl = wavelength === 0 ? 1 : wavelength;
  if (shape === 1) return (t) => amp * (Math.trunc((shift + t) / wl) % 2 === 0 ? 1 : -1) * (0.5 - ((shift + t) % wl) / wl);
  return (t) => amp * Math.cos((shift + t) / wl);
}
function wave(io: FilterIO): void {
  const { src, w, h, out, v, x0, y0 } = io;
  const H = waveCurve(Math.trunc(num(v, "horizontalamplitude")), Math.trunc(num(v, "horizontalwavelength")), Math.trunc(num(v, "horizontalshift")), Math.trunc(num(v, "horizontalshape")));
  const V = waveCurve(Math.trunc(num(v, "verticalamplitude")), Math.trunc(num(v, "verticalwavelength")), Math.trunc(num(v, "verticalshift")), Math.trunc(num(v, "verticalshape")));
  const byRow = Float64Array.from({ length: h }, (_, by) => H(y0 + by)), byCol = Float64Array.from({ length: w }, (_, bx) => V(x0 + bx));
  for (let by = 0, o = 0; by < h; by++) {
    const Y = y0 + by;
    for (let bx = 0; bx < w; bx++, o += 4) {
      const X = x0 + bx, xv = X + byRow[by]!, yv = Y + byCol[bx]!;
      const x = Math.floor(xv), y = Math.floor(yv), hs = xv - x, vs = yv - y;
      MIX_W[0] = Math.floor((1.0 - hs) * (1.0 - vs) * 255 + 0.5);
      MIX_W[1] = Math.floor((1.0 - vs) * hs * 255 + 0.5);
      MIX_W[2] = Math.floor(vs * (1.0 - hs) * 255 + 0.5);
      MIX_W[3] = Math.floor(hs * vs * 255 + 0.5);
      MIX_I[0] = srcAt(io, x, y);
      MIX_I[1] = srcAt(io, x + 1, y);
      MIX_I[2] = srcAt(io, x, y + 1);
      MIX_I[3] = srcAt(io, x + 1, y + 1);
      mixInto(src, 4, MIX_W[0]! + MIX_W[1]! + MIX_W[2]! + MIX_W[3]!, out, o);
    }
  }
}

// ---- Index Colors: every colour replaced by the nearest of a palette built from up to 16 picked colours, the steps between them
// and optional merging down to a limit; nearness measured in 16-bit Lab with a weight per axis; alpha cut to Alpha Steps levels.
type Lab16 = [number, number, number];
const toLab16 = (r: number, g: number, b: number): Lab16 => {
  const o: Lab16 = [0, 0, 0];
  lab16Into(r, g, b, o, 0);
  return o;
};
function rgbOfLab16(c: Lab16): [number, number, number] {
  const o: [number, number, number] = [0, 0, 0];
  rgb8OfLab16Into(c[0], c[1], c[2], o, 0);
  return o;
}
const FLT_MIN = 1.1754943508222875e-38;
/** The original's palette similarity: 1 − the weighted Lab distance, worked in 32-bit floats. */
function similarity(c0: Lab16, c1: Lab16, f: Lab16): number {
  const f32 = Math.fround;
  const vL = f32((Math.abs(c0[0] - c1[0]) / 65535) * f[0]), va = f32((Math.abs(c0[1] - c1[1]) / 65535) * f[1]), vb = f32((Math.abs(c0[2] - c1[2]) / 65535) * f[2]);
  return f32(1 - f32(Math.sqrt(f32(f32(f32(vL * vL) + f32(va * va)) + f32(vb * vb)))));
}
/** Adds `shades` colours stepping from `a` towards `b` in whole 16-bit Lab steps, as the original's. */
function insertShades(pal: Lab16[], a: Lab16, b: Lab16, shades: number): void {
  if (shades === 0) return;
  const st = [0, 1, 2].map((k) => (Math.trunc((b[k]! - a[k]!) / (shades + 1)) << 16) >> 16);
  const c: Lab16 = [a[0], a[1], a[2]];
  for (let i = 0; i < shades; i++) {
    for (let k = 0; k < 3; k++) c[k] = (c[k]! + st[k]!) & 0xffff;
    pal.push([c[0], c[1], c[2]]);
  }
}
/** The ramp colours as the window keeps them: 16, Bright to Shadow, four to a row; a "-" before one means its tick is off. */
export const INDEX_COLOURS_DEFAULT = ["#ffffff", "#ffff00", "#a0a0a4", "#000000"].map((c) => [c, "-" + c, "-" + c, "-" + c].join(",")).join(",");
/** The palette Index Colors uses (the original's generator, then merging down to Limit to). */
export function indexPalette(v: FilterValues): Lab16[] {
  const cells = str(v, "colors").split(",").map((s) => s.trim());
  const col: Lab16[][] = [], on: boolean[][] = [];
  for (let y = 0; y < 4; y++) {
    col.push([]), on.push([]);
    for (let x = 0; x < 4; x++) {
      const s = cells[y * 4 + x] ?? "-#000000";
      on[y]!.push(!s.startsWith("-"));
      col[y]!.push(toLab16(...rgbOf(s.replace(/^-/, ""))));
    }
  }
  const steps = [num(v, "steps0"), num(v, "steps1"), num(v, "steps2")].map(Math.trunc), between = Math.trunc(num(v, "inbetween"));
  const pal: Lab16[] = [];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (on[y]![x]) pal.push(col[y]![x]!);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) if (on[y]![x] && on[y + 1]![x]) insertShades(pal, col[y]![x]!, col[y + 1]![x]!, steps[y]!);
  if (between) for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) if (on[y]![x] && on[y]![x + 1]) insertShades(pal, col[y]![x]!, col[y]![x + 1]!, between);
  if (bool(v, "diag")) {
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 4; x++) {
        if (x + 1 < 4 && on[y]![x + 1] && on[y + 1]![x]) insertShades(pal, col[y]![x + 1]!, col[y + 1]![x]!, steps[y]!);
        if (x - 1 >= 0 && on[y]![x - 1] && on[y + 1]![x]) insertShades(pal, col[y]![x - 1]!, col[y + 1]![x]!, steps[y]!);
      }
    }
  }
  if (bool(v, "reduce")) {
    const limit = Math.trunc(num(v, "colorLimit")), one: Lab16 = [1, 1, 1];
    while (pal.length > limit) mergeMostRedundant(pal, one);
  }
  return pal;
}
/** The original's merge step (its similarities use factors of 1: the palette is merged before the window's factors are set). */
function mergeMostRedundant(pal: Lab16[], f: Lab16): void {
  const n = pal.length, nb: [number, number][] = [], simil = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let dark = 0, bright = 0;
    const d = pal.map((c) => similarity(c, pal[i]!, f));
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      if (pal[k]![0] < pal[i]![0]) {
        if (d[k]! > d[dark]!) dark = k;
      } else if (d[k]! > d[bright]!) bright = k;
    }
    nb.push([dark, bright]);
    simil[i] = Math.fround(Math.fround(similarity(pal[dark]!, pal[i]!, f) + similarity(pal[bright]!, pal[i]!, f)) / 2);
  }
  let most = 0;
  for (let i = 0; i < n; i++) if (simil[i]! > simil[most]!) most = i;
  const a = pal[nb[most]![0]]!, b = pal[most]!;
  pal.splice(nb[most]![0], 1);
  // shortcut: the original removes this second index from the already shortened list without a check; past its end it would read
  // outside the list, so here nothing is removed then
  if (most < pal.length) pal.splice(most, 1);
  insertShades(pal, a, b, 1);
}
function indexColors(io: FilterIO): void {
  const { v } = io, pal = indexPalette(v);
  if (pal.length === 0) return;
  const f: Lab16 = [Math.fround(num(v, "LFactor") / 100), Math.fround(num(v, "aFactor") / 100), Math.fround(num(v, "bFactor") / 100)];
  const rgb = pal.map(rgbOfLab16), steps = Math.trunc(num(v, "alphaSteps"));
  const astep = steps > 0 ? Math.trunc(65535 / steps) : 0, ahalf = Math.trunc(astep / 2);
  let last = -1, pick = 0;
  // (the palette searched in the compiled code when it is ready, a row's new colours at a time: the same picks)
  const picker = nativeIndexPicker(pal, f);
  if (picker) {
    const labs = new Float64Array(io.w * 3), run = new Int32Array(io.w), keys = new Int32Array(io.w);
    // (the picks of colours already seen, by colour: a pick depends on the colour alone)
    const seenKey = new Int32Array(4096).fill(-1), seenPick = new Int32Array(4096);
    let rows = true;
    for (let by = 0, o = 0; by < io.h && rows; by++) {
      const s0 = ((io.oy + by) * io.sw + io.ox) * 4;
      let n = 0;
      for (let bx = 0, s = s0; bx < io.w; bx++, s += 4) {
        const key = (io.src[s]! << 16) | (io.src[s + 1]! << 8) | io.src[s + 2]!;
        if (key !== last) {
          last = key;
          const h = (key ^ (key >>> 12)) & 4095;
          if (seenKey[h] === key) {
            // (-2 - pick: a pick known)
            run[bx] = -2 - seenPick[h]!;
            continue;
          }
          keys[n] = key;
          lab16Into(io.src[s]!, io.src[s + 1]!, io.src[s + 2]!, labs, 3 * n++);
          run[bx] = n - 1;
        } else run[bx] = bx ? run[bx - 1]! : -1;
        // (-1: the colour of the row before's last pixel, as the one loop of the original carries it)
      }
      const picks = n ? picker(labs, n) : null;
      if (n && !picks) {
        rows = false;
        break;
      }
      for (let k = 0; k < n; k++) {
        const h = (keys[k]! ^ (keys[k]! >>> 12)) & 4095;
        seenKey[h] = keys[k]!;
        seenPick[h] = picks![k]!;
      }
      for (let bx = 0, s = s0; bx < io.w; bx++, s += 4, o += 4) {
        const r = run[bx]!;
        if (r >= 0) pick = picks![r]!;
        else if (r <= -2) pick = -2 - r;
        const c = rgb[pick]!;
        io.out[o] = c[0];
        io.out[o + 1] = c[1];
        io.out[o + 2] = c[2];
        let a16 = u8To16(io.src[s + 3]!);
        if (astep) {
          const m = a16 % astep;
          a16 += m > ahalf ? astep - m : -m;
        }
        io.out[o + 3] = u16To8(a16);
      }
    }
    if (rows) return;
    last = -1;
  }
  boxDo(io, (s, o) => {
    const key = (io.src[s]! << 16) | (io.src[s + 1]! << 8) | io.src[s + 2]!;
    if (key !== last) {
      const lab = toLab16(io.src[s]!, io.src[s + 1]!, io.src[s + 2]!);
      let best = FLT_MIN;
      pick = 0;
      for (let i = 0; i < pal.length; i++) {
        const d = similarity(pal[i]!, lab, f);
        if (d > best) (best = d), (pick = i);
      }
      last = key;
    }
    const c = rgb[pick]!;
    io.out[o] = c[0];
    io.out[o + 1] = c[1];
    io.out[o + 2] = c[2];
    let a16 = u8To16(io.src[s + 3]!);
    if (astep) {
      const m = a16 % astep;
      a16 += m > ahalf ? astep - m : -m;
    }
    io.out[o + 3] = u16To8(a16);
  });
}

const resetTransparent = (io: FilterIO): void =>
  boxDo(io, (s, o) => {
    if (io.src[s + 3] === 0) io.out[o] = io.out[o + 1] = io.out[o + 2] = io.out[o + 3] = 0;
  });

const pct = (k: string, label: string, def: number) => ({ k, t: "range", label, min: 0, max: 100, step: 1, def, usual: [0, 100] }) as const;
const SHAPES = [["0", "Sinusoidal"], ["1", "Triangle"]] as const;
const waveRows = (side: "horizontal" | "vertical") => {
  const section = side === "horizontal" ? "Horizontal Wave" : "Vertical Wave";
  return [
    { ...pct(`${side}wavelength`, "Wavelength", 50), section },
    { ...pct(`${side}shift`, "Shift", 50), section },
    { ...pct(`${side}amplitude`, "Amplitude", 4), section },
    { k: `${side}shape`, t: "choice", label: "Shape", opts: SHAPES, def: "0", dropdown: true, section },
  ] as const;
};
// The original's default seeds are fresh random numbers each time; these are the C library's first unseeded draws.
const SEEDS = [1804289383, 846930886, 1681692777, 1714636915];

export const ART_FILTERS: readonly FilterDef[] = [
  {
    id: "indexcolors", name: "Index Colours", menu: "Index Colours", group: "artistic",
    widgets: [{ kind: "colours", key: "colors", grid: { rows: ["Bright", "Light", "Base", "Shadow"], cols: 4 } }],
    hidden: { colors: INDEX_COLOURS_DEFAULT },
    rows: [
      { k: "diag", t: "toggle", label: "Diagonal Gradients", def: false },
      { k: "inbetween", t: "range", label: "In-between ramps", min: 0, max: 8, step: 1, def: 2, usual: [0, 8] },
      { k: "steps0", t: "range", label: "Light ↔ Bright", min: 0, max: 32, step: 1, def: 4, usual: [0, 32] },
      { k: "steps1", t: "range", label: "Base ↔ Light", min: 0, max: 32, step: 1, def: 4, usual: [0, 32] },
      { k: "steps2", t: "range", label: "Shadow ↔ Base", min: 0, max: 32, step: 1, def: 4, usual: [0, 32] },
      { k: "reduce", t: "toggle", label: "Limit to", def: false },
      { k: "colorLimit", t: "range", label: "Colours", min: 3, max: 256, step: 1, def: 32, usual: [3, 256], when: ["reduce", "true"] },
      { k: "LFactor", t: "range", label: "L*", min: 0, max: 200, step: 1, def: 100, usual: [0, 200] },
      { k: "aFactor", t: "range", label: "a*", min: 0, max: 200, step: 1, def: 100, usual: [0, 200] },
      { k: "bFactor", t: "range", label: "b*", min: 0, max: 200, step: 1, def: 100, usual: [0, 200] },
      { k: "alphaSteps", t: "range", label: "Alpha Steps", min: 0, max: 32, step: 1, def: 1, usual: [0, 32] },
    ],
    run: indexColors,
  },
  {
    id: "oilpaint", name: "Oilpaint", menu: "Oilpaint", group: "artistic",
    rows: [
      { k: "brushSize", t: "range", label: "Brush size", min: 1, max: 5, step: 1, def: 1, usual: [1, 5] },
      { k: "smooth", t: "range", label: "Smooth", min: 10, max: 255, step: 1, def: 30, usual: [10, 255] },
    ],
    margin: (v) => 2 * Math.trunc(num(v, "brushSize")),
    run: oilpaint,
  },
  {
    id: "pixelize", lod: ["pixelWidth", "pixelHeight"], name: "Pixelize", menu: "Pixelize", group: "artistic",
    rows: [
      { k: "pixelWidth", t: "range", label: "Pixel width", min: 2, max: 512, step: 1, def: 10, usual: [2, 100], exp: 2 },
      { k: "pixelHeight", t: "range", label: "Pixel height", min: 2, max: 512, step: 1, def: 10, usual: [2, 100], exp: 2 },
    ],
    // the original links the two sizes with a chain button beside them (on by default)
    hidden: { keepAspect: true },
    links: [{ key: "keepAspect", a: "pixelWidth", b: "pixelHeight", ratio: true }],
    margin: (v) => 2 * Math.max(1, Math.trunc(num(v, "pixelWidth")), Math.trunc(num(v, "pixelHeight"))),
    run: pixelize,
  },
  {
    id: "posterize", lod: [], name: "Posterize", menu: "Posterize", group: "artistic",
    rows: [{ k: "steps", t: "range", label: "Steps", min: 2, max: 128, step: 1, def: 16, usual: [2, 128] }],
    run: posterize,
  },
  {
    id: "raindrops", name: "Raindrops", menu: "Raindrops", group: "artistic",
    rows: [
      { k: "dropsize", t: "range", label: "Drop size", min: 1, max: 200, step: 1, def: 80, usual: [1, 200] },
      { k: "number", t: "range", label: "Number of drops", min: 1, max: 500, step: 1, def: 80, usual: [1, 500] },
      { k: "fishEyes", t: "range", label: "Fish eyes", min: 1, max: 100, step: 1, def: 30, usual: [1, 100] },
    ],
    hidden: { seed: 0 },
    run: raindrops,
  },
  {
    id: "noise", name: "Random Noise", menu: "Random Noise", group: "other",
    rows: [pct("level", "Level", 50), pct("opacity", "Opacity", 100), { k: "grayscale", t: "toggle", label: "Greyscale", def: false }],
    hidden: { seedThreshold: SEEDS[0]!, seedRed: SEEDS[1]!, seedGreen: SEEDS[2]!, seedBlue: SEEDS[3]! },
    run: noise,
  },
  {
    id: "randompick", name: "Random Pick", menu: "Random Pick", group: "other",
    rows: [pct("level", "Level", 50), pct("windowsize", "Size of the window", 2), pct("opacity", "Opacity", 100)],
    hidden: { seedThreshold: SEEDS[0]!, seedH: SEEDS[1]!, seedV: SEEDS[2]! },
    margin: (v) => Math.ceil(num(v, "windowsize")),
    run: randomPick,
  },
  {
    id: "wave", name: "Wave", menu: "Wave", group: "other",
    rows: [...waveRows("horizontal"), ...waveRows("vertical")],
    // the original reads as far as the amplitude; its sampling between pixels reads one pixel further
    margin: (v) => Math.max(Math.abs(num(v, "horizontalamplitude")), Math.abs(num(v, "verticalamplitude"))) + 1,
    run: wave,
  },
  { id: "resettransparent", name: "Reset Transparent", menu: "Reset Transparent", group: "other", run: resetTransparent },
];
