/**
 * Every blend mode the original's blend-mode list offers an 8-bit RGBA layer, with its id, English name and category, and its maths for one pixel,
 * as the original's 8-bit RGB colour space composites an opaque source colour over a pixel with alpha locked (how Fast Color Overlay runs it:
 * colour channels on, alpha off).
 *
 * Which maths each family follows, as the original's 8-bit path does:
 * - separable modes: integer maths on 0..255 (its multiply, divide, blend and clamp helpers); the ones whose formula is written with reals turn
 *   each value into a 0..1 float, work in double, and round back with int(x × 255 + 0.5);
 * - hue / saturation / lightness modes (and the normal-map and lighting ones): float (32-bit) maths on 0..1, then back to 8 bits and blended
 *   with the integer blend;
 * - Normal, Alpha Darken and Copy: the original's optimized float path (round to nearest even, as its SSE rounding does);
 * - Erase and Alpha Darken change the alpha even with alpha locked (the original's ignore the lock); Dissolve uses a random number per pixel.
 * Modes the 8-bit RGB colour space does not have (the four HDR ones) run as Normal, as the original falls back when asked for a missing mode.
 */

import { nativeHslLayer, nativeSepLayer } from "./native-dab";
const F = Math.fround;
/** float epsilon (the original's std::numeric_limits<float>::epsilon()). */
const FEPS = 1.1920928955078125e-7;
/** double epsilon, as its real-number modulo uses. */
const DEPS = 2.220446049250313e-16;
const F255 = F(1 / 255);

// ---- the original's 8-bit helpers

/** a × b / 255 rounded (its UINT8_MULT). */
const mul = (a: number, b: number): number => {
  const c = a * b + 0x80;
  return ((c >> 8) + c) >> 8;
};
/** a × b × c / 65025 rounded (its UINT8_MULT3). */
const mul3 = (a: number, b: number, c: number): number => {
  const t = a * b * c + 0x7f5b;
  return ((t >>> 7) + t) >>> 16;
};
/** a × 255 / b rounded, may pass 255 (its UINT8_DIVIDE). */
const div = (a: number, b: number): number => Math.trunc((a * 255 + (b >>> 1)) / b);
/** From a toward b by t of 255 (its lerp, UINT8_BLEND underneath), kept to a byte as the original stores it. */
const lerp = (a: number, b: number, t: number): number => {
  let c = (b - a) * t + 0x80;
  c = ((c >> 8) + c) >> 8;
  return (c + a) & 255;
};
const clamp8 = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v);
const union = (a: number, b: number): number => a + b - mul(a, b);
/** 8 bits to the 0..1 float the original's lookup table gives. */
const toF = (v: number): number => F(v / 255);
/** A double 0..1 to 8 bits (× 255, clamped, int(x + 0.5)). */
const u8d = (v: number): number => {
  const x = v * 255;
  return x <= 0 ? 0 : x >= 255 ? 255 : Math.trunc(x + 0.5);
};
/** A float 0..1 to 8 bits, in float. NaN goes to 0. */
const u8f = (v: number): number => {
  const x = F(F(v) * 255);
  return x > 0 ? (x >= 255 ? 255 : Math.trunc(F(x + 0.5))) : 0;
};
/** Round to nearest, ties to even (the original's SSE rounding in its optimized modes), kept in 0..255. */
const roundEven = (x: number): number => {
  const r = Math.round(x);
  const v = r - x === 0.5 && r % 2 !== 0 ? r - 1 : r;
  return v < 0 ? 0 : v > 255 ? 255 : v;
};
/** The original's real-number modulo (b nudged by epsilon so b itself wraps). */
const dmod = (a: number, b: number): number => a - Math.floor(a / (b + DEPS)) * (b + DEPS);

// ---- separable modes: f(src, dst) on 0..255

type Sep = (s: number, d: number) => number;

const dodge: Sep = (s, d) => (s === 255 ? (d === 0 ? 0 : 255) : clamp8(div(d, 255 - s)));
const burn: Sep = (s, d) => (d === 255 ? 255 : s === 0 ? 0 : 255 - clamp8(div(255 - d, s)));
const hardLight: Sep = (s, d) => {
  if (s === 127) return d;
  const s2 = s + s;
  return s > 127 ? union(s2 - 255, d) : mul(s2, d);
};
const hardMixPs: Sep = (s, d) => (s + d > 255 ? 255 : 0);
const glow: Sep = (s, d) => (d === 255 ? 255 : clamp8(div(mul(s, s), 255 - d)));
const reflect: Sep = (s, d) => glow(d, s);
const heat: Sep = (s, d) => (s === 255 ? 255 : d === 0 ? 0 : 255 - clamp8(div(mul(255 - s, 255 - s), d)));
const freeze: Sep = (s, d) => heat(d, s);
const helow: Sep = (s, d) => (hardMixPs(s, d) === 255 ? heat(s, d) : s === 0 ? 0 : glow(s, d));
const frect: Sep = (s, d) => (hardMixPs(s, d) === 255 ? freeze(s, d) : d === 0 ? 0 : reflect(s, d));
const gleat: Sep = (s, d) => (d === 255 ? 255 : hardMixPs(s, d) === 255 ? glow(s, d) : heat(s, d));
const allanon: Sep = (s, d) => Math.trunc(((s + d) * 127) / 255);
const arcTangent: Sep = (s, d) => u8d((2 * Math.atan2(toF(s), toF(d))) / Math.PI);
const penumbraB: Sep = (s, d) => (d === 255 ? 255 : d + s < 255 ? dodge(d, s) >> 1 : s === 0 ? 0 : 255 - clamp8(Math.trunc(div(255 - d, s) / 2)));
const penumbraD: Sep = (s, d) => (d === 255 ? 255 : arcTangent(s, 255 - d));
const interpolation: Sep = (s, d) => (s === 0 && d === 0 ? 0 : u8d(0.5 - 0.25 * Math.cos(Math.PI * toF(s)) - 0.25 * Math.cos(Math.PI * toF(d))));
const gammaDark: Sep = (s, d) => {
  const fd = toF(d);
  if (Math.abs(fd) <= 1e-12) return 0;
  if (fd === 1) return 255;
  const e = 1 / toF(s);
  return Number.isFinite(e) ? u8d(Math.min(fd ** e, 255)) : 0;
};
/** Real-number modulo shift on 0..1 values (the original runs it on reals inside the continuous one). */
const moduloShiftR = (fs: number, fd: number): number => (fs === 1 && fd === 0 ? 0 : dmod(fd + fs, 1));
/** Divisive modulo on 0..1 values, with a zero source dividing by the real epsilon. */
const divModR = (fs: number, fd: number): number => dmod((fs === 0 ? 1 / DEPS : 1 / fs) * fd, 1);
const divModCont: Sep = (s, d) => {
  const fs = toF(s), fd = toF(d);
  if (fd === 0) return 0;
  // the original hands the real result back as a byte here, so it truncates
  if (fs === 0) return Math.trunc(divModR(fs, fd)) & 255;
  const m = divModR(fs, fd);
  return u8d(Math.trunc(Math.ceil(fd / fs)) % 2 !== 0 ? m : 1 - m);
};

/** Each separable mode by id. The bitwise modes work on the bytes' bits, as the original's integer maths leaves them. */
const SEP: Record<string, Sep> = {
  add: (s, d) => clamp8(s + d),
  subtract: (s, d) => clamp8(d - s),
  multiply: mul,
  divide: (s, d) => (d === 0 ? 0 : s === 0 ? 255 : Math.min(div(d, s), 255)),
  inverse_subtract: (s, d) => clamp8(d - (255 - s)),
  xor: (s, d) => s ^ d,
  or: (s, d) => s | d,
  and: (s, d) => s & d,
  nand: (s, d) => ~(s & d) & 255,
  nor: (s, d) => ~(s | d) & 255,
  xnor: (s, d) => ~(s ^ d) & 255,
  implication: (s, d) => s | (255 - d),
  not_implication: (s, d) => (255 - s) & d,
  converse: (s, d) => (255 - s) | d,
  not_converse: (s, d) => s & (255 - d),
  burn,
  linear_burn: (s, d) => Math.max(0, s + d - 255),
  darken: Math.min,
  gamma_dark: gammaDark,
  shade_ifs_illusions: (s, d) => {
    const fs = toF(s), fd = toF(d);
    return u8d(1 - ((1 - fd) * fs + Math.sqrt(1 - fs)));
  },
  fog_darken_ifs_illusions: (s, d) => {
    const fs = toF(s), fd = toF(d);
    return u8d(fs < 0.5 ? (1 - fs) * fs + fs * fd : fs * fd + fs - fs ** 2);
  },
  "easy burn": (s, d) => {
    const fs = toF(s), fd = toF(d);
    return u8d(1 - (1 - (fs !== 1 ? fs : 0.999999999999)) ** (fd * 1.039999999));
  },
  dodge,
  linear_dodge: (s, d) => clamp8(s + d),
  lighten: Math.max,
  "linear light": (s, d) => clamp8(s + s + d - 255),
  screen: union,
  pin_light: (s, d) => {
    const s2 = s + s;
    return Math.max(s2 - 255, Math.min(d, s2));
  },
  vivid_light: (s, d) => {
    if (s < 127) {
      if (s === 0) return d === 255 ? 255 : 0;
      return clamp8(255 - Math.trunc(((255 - d) * 255) / (s + s)));
    }
    if (s === 255) return d === 0 ? 0 : 255;
    return clamp8(Math.trunc((d * 255) / (2 * (255 - s))));
  },
  flat_light: (s, d) => (s === 0 ? 0 : hardMixPs(255 - s, d) === 255 ? penumbraB(s, d) : penumbraB(d, s)),
  hard_light: hardLight,
  soft_light_ifs_illusions: (s, d) => u8d(toF(d) ** (2 ** (2 * (0.5 - toF(s))))),
  soft_light_pegtop_delphi: (s, d) => clamp8(mul(d, union(s, d)) + mul(mul(s, d), 255 - d)),
  soft_light: (s, d) => {
    const fs = toF(s), fd = toF(d);
    return u8d(fs > 0.5 ? fd + (2 * fs - 1) * (Math.sqrt(fd) - fd) : fd - (1 - 2 * fs) * fd * (1 - fd));
  },
  soft_light_svg: (s, d) => {
    const fs = toF(s), fd = toF(d);
    if (fs > 0.5) {
      const D = fd > 0.25 ? Math.sqrt(fd) : ((16 * fd - 12) * fd + 4) * fd;
      return u8d(fd + (2 * fs - 1) * (D - fd));
    }
    return u8d(fd - (1 - 2 * fs) * fd * (1 - fd));
  },
  gamma_light: (s, d) => {
    const fd = toF(d);
    return Math.abs(fd) <= 1e-12 ? 0 : fd === 1 ? 255 : u8d(fd ** toF(s));
  },
  gamma_illumination: (s, d) => 255 - gammaDark(255 - s, 255 - d),
  pnorm_a: (s, d) => clamp8(Math.trunc((d ** 2.3333333333333333 + s ** 2.3333333333333333) ** 0.428571428571434)),
  pnorm_b: (s, d) => clamp8(Math.trunc((d ** 4 + s ** 4) ** 0.25)),
  super_light: (s, d) => {
    const fs = toF(s), fd = toF(d);
    return fs < 0.5 ? u8d(1 - ((1 - fd) ** 2.875 + (1 - 2 * fs) ** 2.875) ** (1 / 2.875)) : u8d((fd ** 2.875 + (2 * fs - 1) ** 2.875) ** (1 / 2.875));
  },
  tint_ifs_illusions: (s, d) => {
    const fs = toF(s), fd = toF(d);
    return u8d(fs * (1 - fd) + Math.sqrt(fd));
  },
  fog_lighten_ifs_illusions: (s, d) => {
    const fs = toF(s), fd = toF(d);
    return u8d(fs < 0.5 ? 1 - (1 - fs) * fs - (1 - fd) * (1 - fs) : fs - (1 - fd) * (1 - fs) + (1 - fs) ** 2);
  },
  "easy dodge": (s, d) => {
    const fs = toF(s), fd = toF(d);
    return fs === 1 ? 255 : u8d(fd ** ((1 - fs) * 1.039999999));
  },
  modulo: (s, d) => d % (s + 1),
  modulo_continuous: (s, d) => mul(divModCont(s, d), s),
  divisive_modulo: (s, d) => {
    const fs = toF(s), fd = toF(d);
    return u8d(dmod((fs === 0 ? 1 : 1 / fs) * fd, 1));
  },
  divisive_modulo_continuous: divModCont,
  modulo_shift: (s, d) => u8d(moduloShiftR(toF(s), toF(d))),
  modulo_shift_continuous: (s, d) => {
    const fs = toF(s), fd = toF(d);
    if (fs === 1 && fd === 0) return 255;
    const m = moduloShiftR(fs, fd);
    return u8d(Math.trunc(Math.ceil(fd + fs)) % 2 !== 0 || fd === 0 ? m : 1 - m);
  },
  diff: (s, d) => Math.abs(s - d),
  equivalence: (s, d) => Math.abs(d - s),
  additive_subtractive: (s, d) => u8d(Math.abs(Math.sqrt(toF(d)) - Math.sqrt(toF(s)))),
  exclusion: (s, d) => clamp8(d + s - 2 * mul(s, d)),
  arc_tangent: arcTangent,
  negation: (s, d) => 255 - Math.abs(255 - s - d),
  overlay: (s, d) => hardLight(d, s),
  "hard mix": (s, d) => (d > 127 ? dodge(s, d) : burn(s, d)),
  hard_mix_photoshop: hardMixPs,
  hard_mix_softer_photoshop: (s, d) => clamp8(3 * d - 2 * (255 - s)),
  grain_merge: (s, d) => clamp8(d + s - 127),
  grain_extract: (s, d) => clamp8(d - s + 127),
  parallel: (s, d) => (s === 0 || d === 0 ? 0 : clamp8(Math.trunc((510 * 255) / (div(255, d) + div(255, s))))),
  allanon,
  geometric_mean: (s, d) => (s === 255 && d === 255 ? 255 : u8d(Math.sqrt(toF(d) * toF(s)))),
  "hard overlay": (s, d) => {
    if (d === 0) return 0;
    if (s === 255) return 255;
    return s >= 127 ? clamp8(Math.trunc((d * 255) / (2 * (255 - s)))) : clamp8(Math.trunc((d * 2 * s) / 255));
  },
  interpolation,
  "interpolation 2x": (s, d) => {
    const x = interpolation(s, d);
    return interpolation(x, x);
  },
  "penumbra a": (s, d) => penumbraB(d, s),
  "penumbra b": penumbraB,
  "penumbra c": (s, d) => penumbraD(d, s),
  "penumbra d": penumbraD,
  reflect,
  glow,
  freeze,
  heat,
  glow_heat: gleat,
  heat_glow: helow,
  reflect_freeze: (s, d) => gleat(d, s),
  freeze_reflect: frect,
  heat_glow_freeze_reflect_hybrid: (s, d) => allanon(frect(s, d), helow(s, d)),
};

// ---- hue / saturation / lightness modes: float maths on 0..1 (r, g, b in D changed in place, S the source)

type Hsx = 0 | 1 | 2 | 3; // HSY, HSI, HSL, HSV
const HSY = 0, HSI = 1, HSL = 2, HSV = 3;
const max3 = (a: number, b: number, c: number): number => Math.max(a, b, c);
const min3 = (a: number, b: number, c: number): number => Math.min(a, b, c);

function lightOf(t: Hsx, r: number, g: number, b: number): number {
  if (t === HSY) return F(F(F(F(0.299) * r) + F(F(0.587) * g)) + F(F(0.114) * b));
  if (t === HSI) return F(F(F(r + g) + b) * F(0.33333333333333333333));
  if (t === HSL) return F(F(max3(r, g, b) + min3(r, g, b)) * 0.5);
  return max3(r, g, b);
}
function satOf(t: Hsx, r: number, g: number, b: number): number {
  const mx = max3(r, g, b), mn = min3(r, g, b), chroma = F(mx - mn);
  if (t === HSY) return chroma;
  if (t === HSI) return chroma > FEPS ? F(1 - F(mn / lightOf(HSI, r, g, b))) : 0;
  if (t === HSL) {
    const dv = F(1 - Math.abs(F(F(2 * F(F(mx + mn) * 0.5)) - 1)));
    return dv > FEPS ? F(chroma / dv) : 0;
  }
  return mx > FEPS ? F(chroma / mx) : 0;
}
/** Brings an out-of-range colour back keeping its lightness, as the original's tone mapping. */
function toneMap(t: Hsx, D: Float64Array): void {
  let r = D[0]!, g = D[1]!, b = D[2]!;
  const l = lightOf(t, r, g, b), n = min3(r, g, b), x = max3(r, g, b);
  if (n < 0) {
    const stretch = F(l - n);
    if (l <= F(0.00001) || stretch < FEPS) r = g = b = 0;
    else {
      const iln = F(1 / stretch);
      r = F(l + F(F(F(r - l) * l) * iln));
      g = F(l + F(F(F(g - l) * l) * iln));
      b = F(l + F(F(F(b - l) * l) * iln));
    }
  }
  if (x > 1) {
    const stretch = F(x - l);
    if (l > 1 || stretch < FEPS) {
      if (t !== HSV) r = g = b = 1;
      else {
        r = Math.min(r, 1);
        g = Math.min(g, 1);
        b = Math.min(b, 1);
      }
    } else {
      const il = F(1 - l), ixl = F(1 / stretch);
      r = F(l + F(F(F(r - l) * il) * ixl));
      g = F(l + F(F(F(g - l) * il) * ixl));
      b = F(l + F(F(F(b - l) * il) * ixl));
    }
  }
  D[0] = r;
  D[1] = g;
  D[2] = b;
}
function addLight(t: Hsx, D: Float64Array, light: number): void {
  D[0] = F(D[0]! + light);
  D[1] = F(D[1]! + light);
  D[2] = F(D[2]! + light);
  toneMap(t, D);
}
const setLight = (t: Hsx, D: Float64Array, light: number): void => addLight(t, D, F(light - lightOf(t, D[0]!, D[1]!, D[2]!)));
function setSat(D: Float64Array, sat: number): void {
  let mn = 0, md = 1, mx = 2;
  let k: number;
  if (D[md]! < D[mn]!) {
    k = mn;
    mn = md;
    md = k;
  }
  if (D[mx]! < D[md]!) {
    k = md;
    md = mx;
    mx = k;
  }
  if (D[md]! < D[mn]!) {
    k = mn;
    mn = md;
    md = k;
  }
  if (F(D[mx]! - D[mn]!) > FEPS) {
    D[md] = F(F(F(D[md]! - D[mn]!) * sat) / F(D[mx]! - D[mn]!));
    D[mx] = sat;
    D[mn] = 0;
  } else D[0] = D[1] = D[2] = 0;
}

type Hsl = (S: Float64Array, D: Float64Array) => void;
const lightD = (t: Hsx, D: Float64Array): number => lightOf(t, D[0]!, D[1]!, D[2]!);
const lightS = lightD;
const satD = (t: Hsx, D: Float64Array): number => satOf(t, D[0]!, D[1]!, D[2]!);
const copyIn = (S: Float64Array, D: Float64Array): void => {
  D[0] = S[0]!;
  D[1] = S[1]!;
  D[2] = S[2]!;
};
/** The colour, hue, saturation and lightness modes of one model, by the original's id suffix. */
function hsxModes(t: Hsx, ids: readonly [string, string, string, string, string, string, string, string]): Record<string, Hsl> {
  const [color, hue, sat, light, incSat, decSat, incLight, decLight] = ids;
  return {
    [color]: (S, D) => {
      const lum = lightD(t, D);
      copyIn(S, D);
      setLight(t, D, lum);
    },
    [hue]: (S, D) => {
      const s = satD(t, D), lum = lightD(t, D);
      copyIn(S, D);
      setSat(D, s);
      setLight(t, D, lum);
    },
    [sat]: (S, D) => {
      const s = satD(t, S), lum = lightD(t, D);
      setSat(D, s);
      setLight(t, D, lum);
    },
    [light]: (S, D) => setLight(t, D, lightS(t, S)),
    [incSat]: (S, D) => {
      const sd = satD(t, D), s = F(sd + F(F(1 - sd) * satD(t, S))), lum = lightD(t, D);
      setSat(D, s);
      setLight(t, D, lum);
    },
    [decSat]: (S, D) => {
      const s = F(satD(t, D) * satD(t, S)), lum = lightD(t, D);
      setSat(D, s);
      setLight(t, D, lum);
    },
    [incLight]: (S, D) => addLight(t, D, lightS(t, S)),
    [decLight]: (S, D) => addLight(t, D, F(lightS(t, S) - 1)),
  };
}
/** The two lighting modes: the product brightened past 1 softly, then tone-mapped (HSI). */
const lambert = (k: number, knee: number): Hsl => (S, D) => {
  for (let c = 0; c < 3; c++) {
    const t = F(F(S[c]! * D[c]!) * k);
    D[c] = t > 1 ? F(1 + (t - 1) * (t - 1) * knee) : t;
  }
  toneMap(HSI, D);
};

/** The hue, saturation and lightness modes in the compiled code's order (`mode` of `native/dab/src/hsl.rs`): each model's eight, then the rest. */
const HSL_ORDER: readonly string[] = [
  "color", "hue", "saturation", "luminize", "inc_saturation", "dec_saturation", "inc_luminosity", "dec_luminosity",
  "color_hsi", "hue_hsi", "saturation_hsi", "intensity", "inc_saturation_hsi", "dec_saturation_hsi", "inc_intensity", "dec_intensity",
  "color_hsl", "hue_hsl", "saturation_hsl", "lightness", "inc_saturation_hsl", "dec_saturation_hsl", "inc_lightness", "dec_lightness",
  "color_hsv", "hue_hsv", "saturation_hsv", "value", "inc_saturation_hsv", "dec_saturation_hsv", "inc_value", "dec_value",
  "tint", "darker color", "lighter color", "lambert_lighting", "lambert_lighting_gamma2.2", "tangent_normalmap", "combine_normal",
];
const HSL_MODES: Record<string, Hsl> = {
  ...hsxModes(HSY, ["color", "hue", "saturation", "luminize", "inc_saturation", "dec_saturation", "inc_luminosity", "dec_luminosity"]),
  ...hsxModes(HSI, ["color_hsi", "hue_hsi", "saturation_hsi", "intensity", "inc_saturation_hsi", "dec_saturation_hsi", "inc_intensity", "dec_intensity"]),
  ...hsxModes(HSL, ["color_hsl", "hue_hsl", "saturation_hsl", "lightness", "inc_saturation_hsl", "dec_saturation_hsl", "inc_lightness", "dec_lightness"]),
  ...hsxModes(HSV, ["color_hsv", "hue_hsv", "saturation_hsv", "value", "inc_saturation_hsv", "dec_saturation_hsv", "inc_value", "dec_value"]),
  tint: (S, D) => {
    const l = lightD(HSY, D), dark = F(1 - l);
    for (let c = 0; c < 3; c++) D[c] = F(l + F(S[c]! * dark));
  },
  "darker color": (S, D) => {
    if (lightD(HSY, D) > lightS(HSY, S)) copyIn(S, D);
  },
  "lighter color": (S, D) => {
    if (lightD(HSY, D) < lightS(HSY, S)) copyIn(S, D);
  },
  lambert_lighting: lambert(1 / 0.215686, 0.01925),
  "lambert_lighting_gamma2.2": lambert(2, 0.4),
  tangent_normalmap: (S, D) => {
    D[0] = F(S[0]! + F(D[0]! - 0.5));
    D[1] = F(S[1]! + F(D[1]! - 0.5));
    D[2] = F(S[2]! + F(D[2]! - 1));
  },
  combine_normal: (S, D) => {
    // two normal maps combined by rotating one onto the other (reoriented normal mapping)
    if (Math.abs(S[2]!) <= 1e-5) return;
    const tx = F(F(2 * S[0]!) - 1), ty = F(F(2 * S[1]!) - 1), tz = F(2 * S[2]!);
    const ux = F(F(-2 * D[0]!) + 1), uy = F(F(-2 * D[1]!) + 1), uz = F(F(2 * D[2]!) - 1);
    let k = F(F(F(F(tx * ux) + F(ty * uy)) + F(tz * uz)) / tz);
    let rx = F(F(tx * k) - ux), ry = F(F(ty * k) - uy), rz = F(F(tz * k) - uz);
    const len = F(F(F(rx * rx) + F(ry * ry)) + F(rz * rz));
    if (len === 0) return;
    k = F(1 / F(Math.sqrt(len)));
    rx = F(rx * k);
    ry = F(ry * k);
    rz = F(rz * k);
    D[0] = F(rx * 0.5 + 0.5);
    D[1] = F(ry * 0.5 + 0.5);
    D[2] = F(rz * 0.5 + 0.5);
  },
};

// ---- one pixel

/** Composites the source colour (r, g, b, alpha a, all 0..255) at `opacity` (0..1, a float as the original's) onto d[i..i+3], alpha locked. */
export type PixelOp = (d: Uint8ClampedArray, i: number, r: number, g: number, b: number, a: number, opacity: number) => void;

/** The general modes clear a pixel with no alpha before they work (the original's when not every channel is on). */
const cleared = (d: Uint8ClampedArray, i: number): boolean => {
  if (d[i + 3]) return false;
  d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
  return true;
};

function sepOp(f: Sep): PixelOp {
  return (d, i, r, g, b, a, opacity) => {
    if (cleared(d, i)) return;
    const sa = mul3(a, 255, u8f(opacity));
    if (!sa) return;
    d[i] = lerp(d[i]!, f(r, d[i]!), sa);
    d[i + 1] = lerp(d[i + 1]!, f(g, d[i + 1]!), sa);
    d[i + 2] = lerp(d[i + 2]!, f(b, d[i + 2]!), sa);
  };
}

const S3 = new Float64Array(3), D3 = new Float64Array(3);
function hslOp(f: Hsl): PixelOp {
  return (d, i, r, g, b, a, opacity) => {
    if (cleared(d, i)) return;
    const sa = mul3(a, 255, u8f(opacity));
    S3[0] = toF(r);
    S3[1] = toF(g);
    S3[2] = toF(b);
    D3[0] = toF(d[i]!);
    D3[1] = toF(d[i + 1]!);
    D3[2] = toF(d[i + 2]!);
    f(S3, D3);
    d[i] = lerp(d[i]!, u8f(D3[0]!), sa);
    d[i + 1] = lerp(d[i + 1]!, u8f(D3[1]!), sa);
    d[i + 2] = lerp(d[i + 2]!, u8f(D3[2]!), sa);
  };
}

/** Normal: each colour moved toward the source by alpha × opacity in float, as the original's optimized path (no clearing). */
const over: PixelOp = (d, i, r, g, b, a, opacity) => {
  const sa = F(a * opacity);
  if (!sa) return;
  const t = F(sa * F255);
  if (t === 1) {
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
    return;
  }
  d[i] = roundEven(F(F((r - d[i]!) * t) + d[i]!));
  d[i + 1] = roundEven(F(F((g - d[i + 1]!) * t) + d[i + 1]!));
  d[i + 2] = roundEven(F(F((b - d[i + 2]!) * t) + d[i + 2]!));
};

const copyChannel = (c: number): PixelOp => (d, i, r, g, b, a, opacity) => {
  cleared(d, i);
  d[i + c] = lerp(d[i + c]!, c === 0 ? r : c === 1 ? g : b, mul(a, mul(u8f(opacity), 255)));
};

const SPECIAL: Record<string, PixelOp> = {
  normal: over,
  // Erase lowers the alpha, lock or not, as the original's
  erase: (d, i, _r, _g, _b, a, opacity) => {
    d[i + 3] = mul(255 - mul(a, u8f(opacity)), d[i + 3]!);
  },
  // Alpha Darken: the colour moved by alpha × opacity, the alpha raised to the opacity (the original's ignores the lock), flow 1
  alphadarken: (d, i, r, g, b, a, opacity) => {
    const da = d[i + 3]!, dan = da ? F(da * F255) : 0, msk = F(a * F255), san = F(msk * opacity);
    if (da) {
      d[i] = roundEven(F(F((r - d[i]!) * san) + d[i]!));
      d[i + 1] = roundEven(F(F((g - d[i + 1]!) * san) + d[i + 1]!));
      d[i + 2] = roundEven(F(F((b - d[i + 2]!) * san) + d[i + 2]!));
    } else {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
    }
    const full = opacity > dan ? F(F(F(opacity - dan) * msk) + dan) : dan;
    d[i + 3] = roundEven(F(full * 255));
  },
  copy: (d, i, r, g, b, a, opacity) => {
    if (!a || opacity === 0) return;
    if (opacity === 1) {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      return;
    }
    const sA = F(a * F255), dA = F(d[i + 3]! * F255), nA = F(dA + F(opacity * F(sA - dA)));
    if (nA === 0) {
      d[i] = d[i + 1] = d[i + 2] = 0;
      return;
    }
    for (let c = 0; c < 3; c++) {
      const sc = F((c === 0 ? r : c === 1 ? g : b) * sA);
      let dc = F(d[i + c]! * dA);
      dc = F(dc + F(opacity * F(sc - dc)));
      if (nA !== 1) {
        dc = F(dc / nA);
        if (Number.isNaN(dc)) dc = 255;
        dc = Math.min(dc, 255);
      }
      d[i + c] = roundEven(dc);
    }
  },
  behind: (d, i, r, g, b, a, opacity) => {
    if (cleared(d, i)) {
      // the original copies the colour under the (locked) zero alpha
      const ap = mul3(255, a, u8f(opacity));
      if (ap) (d[i] = r), (d[i + 1] = g), (d[i + 2] = b);
      return;
    }
    const da = d[i + 3]!;
    if (da === 255) return;
    const ap = mul3(255, a, u8f(opacity));
    if (!ap) return;
    const na = union(da, ap);
    d[i] = div(lerp(mul(r, ap), d[i]!, da), na) & 255;
    d[i + 1] = div(lerp(mul(g, ap), d[i + 1]!, da), na) & 255;
    d[i + 2] = div(lerp(mul(b, ap), d[i + 2]!, da), na) & 255;
  },
  // Destination In only changes the alpha, which is locked: the colours stay
  "destination-in": (d, i) => void cleared(d, i),
  "destination-atop": (d, i, r, g, b, a) => {
    const empty = cleared(d, i);
    if (!a) return;
    const da = d[i + 3]!;
    d[i] = empty ? r : lerp(r, d[i]!, da);
    d[i + 1] = empty ? g : lerp(g, d[i + 1]!, da);
    d[i + 2] = empty ? b : lerp(b, d[i + 2]!, da);
  },
  greater: (d, i, r, g, b, a, opacity) => {
    const empty = cleared(d, i), da = d[i + 3]!;
    if (da === 255) return;
    const ap = mul3(255, a, u8f(opacity));
    if (!ap) return;
    const dA = toF(da), aA = toF(ap);
    const w = F(1 / (1 + Math.exp(-40 * F(dA - aA))));
    let al = F(F(dA * w) + aA * (1 - w));
    if (al < 0) al = 0;
    if (al > 1) al = 1;
    if (al < dA) al = dA;
    const fake = F(1 - F(F(1 - al) / F(F(1 - dA) + F(1e-16))));
    const na = u8f(al);
    if (!na) return;
    if (empty) {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      return;
    }
    const t = u8f(fake);
    d[i] = Math.min(div(lerp(mul(d[i]!, da), mul(r, 255), t), na), 255);
    d[i + 1] = Math.min(div(lerp(mul(d[i + 1]!, da), mul(g, 255), t), na), 255);
    d[i + 2] = Math.min(div(lerp(mul(d[i + 2]!, da), mul(b, 255), t), na), 255);
  },
  marker: (d, i, r, g, b, a, opacity) => {
    const sa = mul(a, u8f(opacity)), da = d[i + 3]!;
    if (!da) {
      d[i + 3] = 0;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      return;
    }
    const t = Math.min(255, div(sa, da));
    d[i] = lerp(d[i]!, r, t);
    d[i + 1] = lerp(d[i + 1]!, g, t);
    d[i + 2] = lerp(d[i + 2]!, b, t);
  },
  // Dissolve: each pixel takes the colour whole or not at all, by a random number against alpha × opacity (the original's random source
  // is not tied to the pixel, so the pattern differs from run to run there too)
  dissolve: (d, i, r, g, b, a, opacity) => {
    const bl = mul(u8f(opacity), a);
    if (bl && Math.floor(Math.random() * 256) <= bl) {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
    }
  },
  copy_red: copyChannel(0),
  copy_green: copyChannel(1),
  copy_blue: copyChannel(2),
  // Bumpmap: the pixel darkened by the source's brightness, blended by the pixel's own alpha × opacity
  bumpmap: (d, i, r, g, b, _a, opacity) => {
    const op8 = u8f(opacity);
    let sa = Math.min(_a, d[i + 3]!);
    if (op8 !== 255) sa = mul(sa, op8);
    if (!sa) return;
    const k = (306 * r + 601 * g + 117 * b) / 1024;
    for (let c = 0; c < 3; c++) d[i + c] = lerp(d[i + c]!, Math.trunc((k * d[i + c]!) / 255 + 0.5) & 255, sa);
  },
  // Luminosity/Shine (SAI): the source times its alpha added on, with no blend afterwards
  luminosity_sai: (d, i, r, g, b, a, opacity) => {
    if (cleared(d, i)) return;
    const sa = toF(mul3(a, 255, u8f(opacity)));
    d[i] = u8f(F(toF(r) * sa) + toF(d[i]!));
    d[i + 1] = u8f(F(toF(g) * sa) + toF(d[i + 1]!));
    d[i + 2] = u8f(F(toF(b) * sa) + toF(d[i + 2]!));
  },
};

// ---- the list, as the original's blend-mode box shows it

/** The original's categories and their modes in the order it registers them (id, English name). */
const REGISTRY: readonly (readonly [string, readonly (readonly [string, string])[]])[] = [
  ["Arithmetic", [["add", "Addition"], ["subtract", "Subtract"], ["multiply", "Multiply"], ["divide", "Divide"], ["inverse_subtract", "Inverse Subtract"]]],
  ["Binary", [["xor", "XOR"], ["or", "OR"], ["and", "AND"], ["nand", "NAND"], ["nor", "NOR"], ["xnor", "XNOR"], ["implication", "IMPLICATION"], ["not_implication", "NOT IMPLICATION"], ["converse", "CONVERSE"], ["not_converse", "NOT CONVERSE"]]],
  ["Darken", [["burn", "Burn"], ["linear_burn", "Linear Burn"], ["darken", "Darken"], ["gamma_dark", "Gamma Dark"], ["darker color", "Darker Colour"], ["shade_ifs_illusions", "Shade (IFS Illusions)"], ["fog_darken_ifs_illusions", "Fog Darken (IFS Illusions)"], ["easy burn", "Easy Burn"]]],
  ["Lighten", [
    ["dodge", "Colour Dodge"], ["dodge_hdr", "Colour Dodge HDR"], ["linear_dodge", "Linear Dodge"], ["lighten", "Lighten"], ["linear light", "Linear Light"], ["screen", "Screen"], ["pin_light", "Pin Light"],
    ["vivid_light", "Vivid Light"], ["vivid_light_hdr", "Vivid Light HDR"], ["flat_light", "Flat Light"], ["hard_light", "Hard Light"], ["soft_light_ifs_illusions", "Soft Light (IFS Illusions)"],
    ["soft_light_pegtop_delphi", "Soft Light (Pegtop-Delphi)"], ["soft_light", "Soft Light (Photoshop)"], ["soft_light_svg", "Soft Light (SVG)"], ["gamma_light", "Gamma Light"],
    ["gamma_illumination", "Gamma Illumination"], ["lighter color", "Lighter Colour"], ["pnorm_a", "P-Norm A"], ["pnorm_b", "P-Norm B"], ["super_light", "Super Light"],
    ["tint_ifs_illusions", "Tint (IFS Illusions)"], ["fog_lighten_ifs_illusions", "Fog Lighten (IFS Illusions)"], ["easy dodge", "Easy Dodge"], ["luminosity_sai", "Luminosity/Shine (SAI)"],
  ]],
  ["Modulo", [["modulo", "Modulo"], ["modulo_continuous", "Modulo - Continuous"], ["divisive_modulo", "Divisive Modulo"], ["divisive_modulo_continuous", "Divisive Modulo - Continuous"], ["modulo_shift", "Modulo Shift"], ["modulo_shift_continuous", "Modulo Shift - Continuous"]]],
  ["Negative", [["diff", "Difference"], ["equivalence", "Equivalence"], ["additive_subtractive", "Additive Subtractive"], ["exclusion", "Exclusion"], ["arc_tangent", "Arcus Tangent"], ["negation", "Negation"]]],
  ["Mix", [
    ["normal", "Normal"], ["behind", "Behind"], ["greater", "Greater"], ["overlay", "Overlay"], ["lambert_lighting", "Lambert Lighting (Linear)"], ["lambert_lighting_gamma2.2", "Lambert Lighting (Gamma 2.2)"],
    ["erase", "Erase"], ["alphadarken", "Alpha Darken"], ["marker", "Marker"], ["hard mix", "Hard Mix"], ["hard_mix_hdr", "Hard Mix HDR"], ["hard_mix_photoshop", "Hard Mix (Photoshop)"],
    ["hard_mix_softer_photoshop", "Hard Mix Softer (Photoshop)"], ["grain_merge", "Grain Merge"], ["grain_extract", "Grain Extract"], ["parallel", "Parallel"], ["allanon", "Allanon"],
    ["geometric_mean", "Geometric Mean"], ["destination-atop", "Destination Atop"], ["destination-in", "Destination In"], ["hard overlay", "Hard Overlay"], ["hard_overlay_hdr", "Hard Overlay HDR"],
    ["interpolation", "Interpolation"], ["interpolation 2x", "Interpolation - 2X"], ["penumbra a", "Penumbra A"], ["penumbra b", "Penumbra B"], ["penumbra c", "Penumbra C"], ["penumbra d", "Penumbra D"],
  ]],
  ["Misc", [["bumpmap", "Bumpmap"], ["combine_normal", "Combine Normal Map"], ["dissolve", "Dissolve"], ["copy_red", "Copy Red"], ["copy_green", "Copy Green"], ["copy_blue", "Copy Blue"], ["copy", "Copy"], ["tangent_normalmap", "Tangent Normalmap"]]],
  ["HSY", [["color", "Colour"], ["hue", "Hue"], ["tint", "Tint"], ["saturation", "Saturation"], ["luminize", "Luminosity"], ["dec_saturation", "Decrease Saturation"], ["inc_saturation", "Increase Saturation"], ["dec_luminosity", "Decrease Luminosity"], ["inc_luminosity", "Increase Luminosity"]]],
  ["HSI", [["color_hsi", "Colour HSI"], ["hue_hsi", "Hue HSI"], ["saturation_hsi", "Saturation HSI"], ["intensity", "Intensity"], ["dec_saturation_hsi", "Decrease Saturation HSI"], ["inc_saturation_hsi", "Increase Saturation HSI"], ["dec_intensity", "Decrease Intensity"], ["inc_intensity", "Increase Intensity"]]],
  ["HSL", [["color_hsl", "Colour HSL"], ["hue_hsl", "Hue HSL"], ["saturation_hsl", "Saturation HSL"], ["lightness", "Lightness"], ["dec_saturation_hsl", "Decrease Saturation HSL"], ["inc_saturation_hsl", "Increase Saturation HSL"], ["dec_lightness", "Decrease Lightness"], ["inc_lightness", "Increase Lightness"]]],
  ["HSV", [["color_hsv", "Colour HSV"], ["hue_hsv", "Hue HSV"], ["saturation_hsv", "Saturation HSV"], ["value", "Value"], ["dec_saturation_hsv", "Decrease Saturation HSV"], ["inc_saturation_hsv", "Increase Saturation HSV"], ["dec_value", "Decrease Value"], ["inc_value", "Increase Value"]]],
  ["Quadratic", [["reflect", "Reflect"], ["glow", "Glow"], ["freeze", "Freeze"], ["heat", "Heat"], ["glow_heat", "Glow-Heat"], ["heat_glow", "Heat-Glow"], ["reflect_freeze", "Reflect-Freeze"], ["freeze_reflect", "Freeze-Reflect"], ["heat_glow_freeze_reflect_hybrid", "Heat-Glow & Freeze-Reflect Hybrid"]]],
];

/** UTF-16 code-unit order, as the original's list sorts its text (capitals before small letters). */
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The groups as the original's box shows them: categories by name, each one's modes by name (its "Favorites" group, a user setting, left out). */
export const COMPOSITE_GROUPS: readonly { name: string; ops: readonly { id: string; name: string }[] }[] = [...REGISTRY]
  .sort((a, b) => byCode(a[0], b[0]))
  .map(([name, ops]) => ({ name, ops: [...ops].sort((a, b) => byCode(name + a[1], name + b[1])).map(([id, n]) => ({ id, name: n })) }));

/** Every mode in the box's order, as [id, name]. */
export const COMPOSITE_LIST: readonly (readonly [string, string])[] = COMPOSITE_GROUPS.flatMap((g) => g.ops.map((o) => [o.id, o.name] as const));

/** The original's default mode (Normal). */
export const COMPOSITE_DEFAULT = "normal";

/** The canvas's own name for a mode it draws itself, where canvast kept that name (the rest have the original's id). */
const NATIVE_IDS: Record<string, string> = { dodge: "color-dodge", burn: "color-burn", hard_light: "hard-light", soft_light_svg: "soft-light", diff: "difference", luminize: "luminosity" };
/** The groups a layer's mode is picked from: the modes this 8-bit space has (the HDR ones left out, as the original lists them only for
 *  float colour), each by the id a layer keeps. */
export const LAYER_BLEND_GROUPS: readonly { name: string; ops: readonly { id: string; name: string }[] }[] = COMPOSITE_GROUPS.map((g) => ({
  name: g.name,
  ops: g.ops.filter((o) => SEP[o.id] || HSL_MODES[o.id] || SPECIAL[o.id]).map((o) => ({ id: NATIVE_IDS[o.id] ?? o.id, name: o.name })),
})).filter((g) => g.ops.length);
/** A mode id as a layer keeps it: the canvas's name where canvast has one (an id of the original's list, as another program writes it, read too). */
export const layerBlendId = (id: string): string => NATIVE_IDS[id] ?? id;
/**
 * A brush's mode as a preset file writes it (the original's id: dodge, burn, linear_burn, …) as canvast keeps it: the canvas's name where
 * it has the mode, else the original's id (painted pixel by pixel). Older canvast files wrote the canvas's names with an underscore.
 */
export const brushBlendId = (id: string): string => {
  const t = id.trim();
  if (t === "erase" || t === "normal" || t === "copy") return t;
  // (canvas names as canvast keeps them, and as older canvast files wrote two of them, which the original has under other ids)
  if (t.includes("-")) return t;
  if (t === "color_dodge" || t === "color_burn") return t.replace("_", "-");
  return NATIVE_IDS[t] ?? t;
};
/** A brush's kept mode as a preset file writes it: the original's id. */
export const brushBlendFileId = (blend: string): string => OLD_IDS[blend] ?? blend;
export const LAYER_BLEND_NAMES: ReadonlyMap<string, string> = new Map(LAYER_BLEND_GROUPS.flatMap((g) => g.ops.map((o) => [o.id, o.name] as const)));

/** canvast's own older blend ids, as the overlay kept them, to the original's. */
const OLD_IDS: Record<string, string> = {
  "color-dodge": "dodge", "color-burn": "burn", "hard-light": "hard_light", "soft-light": "soft_light_svg", difference: "diff", luminosity: "luminize",
};
/** The id whose maths runs for a kept id: an older canvast id moved to the original's; an unknown one, or one the 8-bit space lacks (the HDR
 *  modes), is Normal, as the original falls back. */
export const compositeId = (id: string): string => {
  const o = OLD_IDS[id] ?? id;
  return SEP[o] || HSL_MODES[o] || SPECIAL[o] ? o : COMPOSITE_DEFAULT;
};

const CACHE = new Map<string, PixelOp>();
/** The one-pixel function for a mode id (cached; an id the 8-bit space lacks, as the HDR modes, gives Normal). */
export function pixelOp(id: string): PixelOp {
  let op = CACHE.get(id);
  if (!op) {
    const k = compositeId(id), s = SEP[k], h = HSL_MODES[k];
    op = s ? sepOp(s) : h ? hslOp(h) : SPECIAL[k]!;
    CACHE.set(id, op);
  }
  return op;
}

/** Composites one pixel: the colour (r, g, b, a, 0..255) at `opacity` (0..1) onto d[i..i+3] by mode `id`, alpha locked as the overlay runs it. */
export const compositePixel = (id: string, d: Uint8ClampedArray, i: number, r: number, g: number, b: number, a: number, opacity: number): void =>
  pixelOp(id)(d, i, r, g, b, a, opacity);

// ---- a whole layer over what is under it, as the original composites a layer (alpha not locked)

/** The original's three-way blend of a channel: the part only under, the part only over, and the mode's colour where both are. */
const blend3 = (s: number, sa: number, d: number, da: number, cf: number): number => mul3(255 - sa, da, d) + mul3(255 - da, sa, s) + mul3(sa, da, cf);
const divC = (a: number, b: number): number => Math.min(255, div(a, b));
type LayerOp = (d: Uint8ClampedArray, s: Uint8ClampedArray, i: number, op8: number) => void;
/** A separable mode over a layer pixel, as the original's generic one with alpha unlocked (its four cases). */
const sepLayer = (f: Sep): LayerOp => (d, s, i, op8) => {
  const sa = mul3(s[i + 3]!, 255, op8), da = d[i + 3]!;
  if (!sa) return;
  if (!da) {
    (d[i] = s[i]!), (d[i + 1] = s[i + 1]!), (d[i + 2] = s[i + 2]!), (d[i + 3] = sa);
    return;
  }
  for (let c = 0; c < 3; c++) {
    const sc = s[i + c]!, dc = d[i + c]!, cf = f(sc, dc);
    d[i + c] = da === 255 ? lerp(dc, cf, sa) : sa === 255 ? lerp(sc, cf, da) : divC(blend3(sc, sa, dc, da, cf), union(sa, da));
  }
  d[i + 3] = da === 255 || sa === 255 ? 255 : union(sa, da);
};
const hslLayer = (f: Hsl): LayerOp => (d, s, i, op8) => {
  const sa = mul3(s[i + 3]!, 255, op8), da = d[i + 3]!, na = union(sa, da);
  if (!na) return;
  for (let c = 0; c < 3; c++) (S3[c] = toF(s[i + c]!)), (D3[c] = toF(d[i + c]!));
  f(S3, D3);
  for (let c = 0; c < 3; c++) d[i + c] = divC(blend3(s[i + c]!, sa, d[i + c]!, da, u8f(D3[c]!)), na);
  d[i + 3] = na;
};
/** The modes whose alpha is their own (the original's special ones), over a layer pixel. */
const SPECIAL_LAYER: Record<string, LayerOp> = {
  normal: (d, s, i, op8) => {
    const sa = mul3(s[i + 3]!, 255, op8), da = d[i + 3]!;
    if (!sa) return;
    if (!da || sa === 255) return void ((d[i] = s[i]!), (d[i + 1] = s[i + 1]!), (d[i + 2] = s[i + 2]!), (d[i + 3] = sa));
    const na = union(sa, da), t = divC(sa, na);
    for (let c = 0; c < 3; c++) d[i + c] = lerp(d[i + c]!, s[i + c]!, t);
    d[i + 3] = na;
  },
  behind: (d, s, i, op8) => {
    const da = d[i + 3]!, sa = mul3(s[i + 3]!, 255, op8);
    if (da === 255 || !sa) return;
    const na = union(da, sa);
    for (let c = 0; c < 3; c++) d[i + c] = da ? divC(lerp(mul(s[i + c]!, sa), d[i + c]!, da), na) : s[i + c]!;
    d[i + 3] = na;
  },
  greater: (d, s, i, op8) => {
    const da = d[i + 3]!, sa = mul3(s[i + 3]!, 255, op8);
    if (da === 255 || !sa) return;
    const dA = toF(da), w = 1 / (1 + Math.exp(-40 * (dA - toF(sa))));
    let a = Math.min(1, Math.max(0, dA * w + toF(sa) * (1 - w)));
    if (a < dA) a = dA;
    const fake = 1 - (1 - a) / (1 - dA + 1e-16), na = u8f(a);
    if (!na) return void (d[i + 3] = 0);
    for (let c = 0; c < 3; c++) d[i + c] = da ? divC(lerp(mul(d[i + c]!, da), s[i + c]!, u8f(fake)), na) : s[i + c]!;
    d[i + 3] = na;
  },
  erase: (d, s, i, op8) => void (d[i + 3] = mul(255 - mul(s[i + 3]!, op8), d[i + 3]!)),
  copy: (d, s, i, op8) => {
    const sa = s[i + 3]!, da = d[i + 3]!;
    if (op8 === 255) return void ((d[i] = s[i]!), (d[i + 1] = s[i + 1]!), (d[i + 2] = s[i + 2]!), (d[i + 3] = sa));
    if (!op8) return;
    const na = lerp(da, sa, op8);
    if (na) for (let c = 0; c < 3; c++) d[i + c] = divC(lerp(mul(d[i + c]!, da), mul(s[i + c]!, sa), op8), na);
    d[i + 3] = na;
  },
  "destination-in": (d, s, i, op8) => void (d[i + 3] = mul(d[i + 3]!, mul3(s[i + 3]!, 255, op8))),
  "destination-atop": (d, s, i, op8) => {
    const sa = s[i + 3]!, da = d[i + 3]!;
    if (da && sa) for (let c = 0; c < 3; c++) d[i + c] = lerp(s[i + c]!, d[i + c]!, da);
    else if (sa) (d[i] = s[i]!), (d[i + 1] = s[i + 1]!), (d[i + 2] = s[i + 2]!);
    d[i + 3] = mul3(sa, 255, op8);
  },
  // (Alpha Darken and Marker with full flow, as a layer is composited: the colour toward the layer's, the alpha up to its opacity)
  alphadarken: (d, s, i, op8) => {
    const m = s[i + 3]!, sa = mul(m, op8), da = d[i + 3]!;
    for (let c = 0; c < 3; c++) d[i + c] = da ? lerp(d[i + c]!, s[i + c]!, sa) : s[i + c]!;
    d[i + 3] = op8 > da ? lerp(da, op8, m) : da;
  },
  marker: (d, s, i, op8) => {
    const m = s[i + 3]!, sa = mul(m, op8), da = d[i + 3]!, t = da ? Math.min(255, div(sa, da)) : 255;
    for (let c = 0; c < 3; c++) d[i + c] = da ? lerp(d[i + c]!, s[i + c]!, t) : s[i + c]!;
    d[i + 3] = op8 > da ? lerp(da, op8, m) : da;
  },
  dissolve: (d, s, i, op8) => {
    const bl = mul(op8, s[i + 3]!);
    if (bl && Math.floor(Math.random() * 256) <= bl) (d[i] = s[i]!), (d[i + 1] = s[i + 1]!), (d[i + 2] = s[i + 2]!), (d[i + 3] = 255);
  },
};
/** The alpha-locked one-pixel op run on a layer pixel (the modes that keep what is under's alpha anyway: copy a channel, Bumpmap). */
const lockedLayer = (op: PixelOp): LayerOp => (d, s, i, op8) => op(d, i, s[i]!, s[i + 1]!, s[i + 2]!, s[i + 3]!, op8 / 255);
const LAYER_CACHE = new Map<string, LayerOp>();
function layerOp(id: string): LayerOp {
  let op = LAYER_CACHE.get(id);
  if (!op) {
    const k = compositeId(id), s = SEP[k], h = HSL_MODES[k];
    op = s ? sepLayer(s) : h ? hslLayer(h) : (SPECIAL_LAYER[k] ?? lockedLayer(SPECIAL[k]!));
    LAYER_CACHE.set(id, op);
  }
  return op;
}
/**
 * A layer's pixels `src` composited onto `dst` (both RGBA, the same size) by mode `id` at `opacity` (0..1), as the original composites a
 * layer onto what is under it: the mode's colour where both have paint, each one's own where only it has, the alpha joined.
 */
/** Whether a layer mode changes what is under even where the layer is clear (it takes it away there). */
export const changesUnderClear = (id: string): boolean => {
  const k = compositeId(id);
  return k === "copy" || k === "destination-in" || k === "destination-atop";
};
/** A separable mode as a table of every pair of bytes (`[s × 256 + d]`), made from its own function; null when a value is not a byte. */
const SEP_TABLES = new Map<string, Uint8Array | null>();
function sepTable(k: string): Uint8Array | null {
  if (SEP_TABLES.has(k)) return SEP_TABLES.get(k)!;
  const f = SEP[k];
  let t: Uint8Array | null = f ? new Uint8Array(65536) : null;
  if (f && t)
    for (let s = 0; s < 256 && t; s++)
      for (let d = 0; d < 256; d++) {
        const v = f(s, d);
        if (!(Number.isInteger(v) && v >= 0 && v <= 255)) {
          t = null;
          break;
        }
        t[s * 256 + d] = v;
      }
  SEP_TABLES.set(k, t);
  return t;
}
export function blendLayer(dst: Uint8ClampedArray, src: Uint8ClampedArray, id: string, opacity: number): void {
  // (a separable mode, from its table, or a hue, saturation or lightness one, in the compiled code: the same bytes)
  const k = compositeId(id), h = HSL_MODES[k] ? HSL_ORDER.indexOf(k) : -1, lut = SEP[k] && h < 0 ? sepTable(k) : null;
  if (lut && nativeSepLayer(dst, src, lut, u8f(opacity))) return;
  if (h >= 0 && nativeHslLayer(dst, src, h, u8f(opacity))) return;
  // (the modes that take what is under away where the layer is clear run on every pixel; the rest only where the layer has paint)
  const op = layerOp(id), op8 = u8f(opacity), every = changesUnderClear(id);
  for (let i = 0; i < dst.length; i += 4) if (every || src[i + 3]) op(dst, src, i, op8);
}

/** The layer modes as a dropdown's options: [id, name, group]. */
export const LAYER_BLEND_OPTS: readonly (readonly [string, string, string])[] = LAYER_BLEND_GROUPS.flatMap((g) => g.ops.map((o) => [o.id, o.name, g.name] as const));
