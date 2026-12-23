/**
 * The Artistic Color Selector panel, as the original's: rings of hues, one a saturation step, cut into hue steps (or smooth), and a
 * value strip at the left, in one of four colour models (HSY by default, with its luma weights and gamma); the colour under them is the
 * foreground, the corner the background. A click on a piece takes it; a press or a drag on the strip, or on a smooth ring, takes what is
 * under it; the colour is kept when let go (left button: foreground, right: background).
 */
import type { PaintingAction } from "./actions";
import { type GamutMask, type MaskShape, MASK_CLEAR, MASK_FILL, drawMask, maskClear } from "./gamut-mask";
import type { PaintMenuRow } from "./layers-panel";

export type ArtModel = "hsy" | "hsv" | "hsl" | "hsi";
export interface ArtisticState {
  model: ArtModel;
  /** Hue steps (1: smooth), saturation rings, value steps (1: smooth). */
  pieces: number;
  rings: number;
  lights: number;
  inverse: boolean;
  showBg: boolean;
  numbers: boolean;
  /** HSY's luma weights and gamma. */
  luma: [number, number, number, number];
  /** The steps Reset to default puts back (1: smooth). */
  defaults: [number, number, number];
  /** Gamut Mask Behavior: only colours inside the mask can be taken (off: its shapes are only shown). */
  enforce: boolean;
}

const LUMA: [number, number, number, number] = [0.2126, 0.7152, 0.0722, 2.2];
export const artisticStart = (): ArtisticState => ({ model: "hsy", pieces: 12, rings: 7, lights: 11, inverse: false, showBg: true, numbers: false, luma: [...LUMA], defaults: [12, 7, 11], enforce: false });

/** Kept settings as read back (the start's where one is missing or wrong). */
export function cleanArtistic(v: unknown): ArtisticState {
  const s = artisticStart(), o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const int = (x: unknown, lo: number, hi: number, d: number): number => (typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : d);
  if (o["model"] === "hsv" || o["model"] === "hsl" || o["model"] === "hsi" || o["model"] === "hsy") s.model = o["model"];
  s.pieces = int(o["pieces"], 1, 48, s.pieces);
  s.rings = int(o["rings"], 1, 20, s.rings);
  s.lights = int(o["lights"], 1, 30, s.lights);
  s.inverse = o["inverse"] === true;
  s.showBg = o["showBg"] !== false;
  s.numbers = o["numbers"] === true;
  s.enforce = o["enforce"] === true;
  if (Array.isArray(o["luma"])) (o["luma"] as unknown[]).slice(0, 4).forEach((n, i) => typeof n === "number" && n >= 0 && n <= (i === 3 ? 10 : 1) && (s.luma[i] = n));
  if (Array.isArray(o["defaults"])) (o["defaults"] as unknown[]).slice(0, 3).forEach((n, i) => (s.defaults[i] = int(n, 1, [48, 20, 30][i]!, s.defaults[i]!)));
  return s;
}

// ---- the colour models, as the original's colour converter: HSV and HSL as the toolkit's, HSI and HSY its own weighted HSL

/** The original's HSY to RGB (a weighted HSL: the luma at which the hue is most saturated stands for one half). */
function hsyToRgb(h: number, s: number, y: number, R: number, G: number, B: number): [number, number, number] {
  const hue = h > 1 || h < 0 ? h % 1 : h, sat = Math.max(0, s), luma = Math.max(0, y), seg = 0.166667;
  const k = Math.trunc(hue / seg);
  const maxSat = [R + G * hue * 6, G + R - R * (hue - seg) * 6, G + B * (hue - 2 * seg) * 6, G + B - G * (hue - 3 * seg) * 6, B + R * (hue - 4 * seg) * 6, B + R - B * (hue - 5 * seg) * 6][Math.min(k, 5)]!;
  if (!(hue >= 0 && hue <= 1)) return [0, 0, 0];
  // (the first sixth takes the luma at its most saturated as the lower side; the others below it, as the original's < and <=)
  const low = k === 0 ? luma <= maxSat : luma < maxSat;
  const lumaA = low ? (luma / maxSat) * 0.5 : ((luma - maxSat) / (1 - maxSat)) * 0.5 + 0.5;
  const chroma = low ? sat * 2 * lumaA : sat * (2 - 2 * lumaA);
  const x = (1 - Math.abs(((hue * 6) % 2) - 1)) * chroma;
  const [r, g, b] = ([[chroma, x, 0], [x, chroma, 0], [0, chroma, x], [0, x, chroma], [x, 0, chroma], [chroma, 0, x]] as const)[Math.min(k, 5)]!;
  const m = luma - (R * r + B * b + G * g);
  return [Math.max(0, r + m), Math.max(0, g + m), Math.max(0, b + m)];
}
/** The original's RGB to HSY. */
function rgbToHsy(r: number, g: number, b: number, R: number, G: number, B: number): [number, number, number] {
  const red = Math.max(0, r), green = Math.max(0, g), blue = Math.max(0, b), min = Math.min(r, g, b), max = Math.max(r, g, b);
  const luma = R * red + G * green + B * blue, chroma = max - min;
  if (chroma === 0) return [0, 0, Math.max(0, luma)];
  let hue = max === r ? (min === b ? (g - b) / chroma : (g - b) / chroma + 6) : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  hue /= 6;
  if (hue > 1 || hue < 0) hue %= 1;
  const seg = 0.166667, k = Math.trunc(hue / seg);
  let maxSat = [R + G * hue * 6, G + R - R * (hue - seg) * 6, G + B * (hue - 2 * seg) * 6, B + G - G * (hue - 3 * seg) * 6, B + R * (hue - 4 * seg) * 6, R + B - B * (hue - 5 * seg) * 6][Math.min(k, 5)] ?? 0.5;
  if (maxSat > 1 || maxSat < 0) maxSat %= 1;
  const lumaA = luma <= maxSat ? (luma / maxSat) * 0.5 : ((luma - maxSat) / (1 - maxSat)) * 0.5 + 0.5;
  const sat = luma <= maxSat ? chroma / (2 * lumaA) : chroma / (2 - 2 * lumaA);
  return [hue, Math.max(0, sat), Math.max(0, luma)];
}
const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
/** The toolkit's HSV and HSL (a hue below 0: no hue, a grey). */
function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  if (h < 0 || s === 0) return [v, v, v];
  const t = (h % 1) * 6, i = Math.floor(t), f = t - i, p = v * (1 - s), q = v * (1 - s * f), u = v * (1 - s * (1 - f));
  return ([[v, u, p], [q, v, p], [p, v, u], [p, q, v], [u, p, v], [v, p, q]] as const)[i % 6]!.slice() as [number, number, number];
}
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (h < 0 || s === 0) return [l, l, l];
  const c = (1 - Math.abs(2 * l - 1)) * s, t = (h % 1) * 6, x = c * (1 - Math.abs((t % 2) - 1)), m = l - c / 2;
  const [r, g, b] = ([[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]] as const)[Math.floor(t) % 6]!;
  return [r + m, g + m, b + m];
}
function rgbToHsvl(r: number, g: number, b: number, hsl: boolean): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const h = d === 0 ? -1 : (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
  if (!hsl) return [h, max === 0 ? 0 : d / max, max];
  const l = (max + min) / 2;
  return [h, d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), l];
}

const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
const hexOf = (c: readonly number[]): string => `#${c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("")}`;

/** A colour of the model (hue, saturation and its value, each 0 to 1) as #rrggbb. */
export function artHex(m: ArtModel, h: number, s: number, x: number, luma: readonly number[] = LUMA): string {
  if (m === "hsv") return hexOf(hsvToRgb(h, s, x));
  if (m === "hsl") return hexOf(hslToRgb(h, s, x));
  if (m === "hsi") return hexOf(hsyToRgb(h, s, x, 1 / 3, 1 / 3, 1 / 3));
  return hexOf(hsyToRgb(h, s, x ** luma[3]!, luma[0]!, luma[1]!, luma[2]!).map(toSrgb));
}
/** #rrggbb as the model's hue, saturation and value. */
export function artOf(m: ArtModel, hex: string, luma: readonly number[] = LUMA): [number, number, number] {
  const [r, g, b] = rgbOf(hex);
  if (m === "hsv" || m === "hsl") return rgbToHsvl(r, g, b, m === "hsl");
  if (m === "hsi") return rgbToHsy(r, g, b, 1 / 3, 1 / 3, 1 / 3);
  const [h, s, y] = rgbToHsy(toLinear(r), toLinear(g), toLinear(b), luma[0]!, luma[1]!, luma[2]!);
  return [h, s, y ** (1 / luma[3]!)];
}

// ---- the panel

export interface ArtisticCtx {
  el: HTMLElement;
  bar: HTMLElement;
  state(): ArtisticState;
  colours(): { fg: string; bg: string };
  run(a: PaintingAction, o?: Record<string, unknown>): void;
  menu(anchor: HTMLElement, title: string, rows: () => readonly PaintMenuRow[]): void;
  icon(name: string): string;
  /** The gamut mask picked in the Gamut Masks panel (null: none), whether it is on, its turn, and its shapes being edited (a preview). */
  gamut(): { mask: GamutMask | null; on: boolean; rotation: number; preview?: MaskShape[] };
}

const GREY = "#808080", DARK = "#323232", LIGHT = "#c8c8c8", SEL_DARK = "#1e1e1e", SEL_LIGHT = "#dcdcdc";
/** The toolkit's own grey (the numbered value scale's column): (160, 160, 164). */
const QT_GRAY = "#a0a0a4";

export function createArtistic(c: ArtisticCtx): { draw(): void; picked(): { h: number; s: number; x: number; piece: number; ring: number; light: number } } {
  c.bar.innerHTML = `<button type="button" class="pt-btn" data-art-mask aria-label="Gamut mask">${c.icon("gamutMask")}</button><span class="pt-art-mask-note" data-art-mask-note></span><input type="number" class="adj-num" data-art-rot min="0" max="359" step="1" aria-label="Mask rotation" title="The mask's turn, in degrees clockwise"><button type="button" class="pt-btn" data-art-wheel data-view-state aria-haspopup="menu" aria-label="Color wheel preferences" title="Color wheel preferences">${c.icon("target")}</button><button type="button" class="pt-btn" data-art-dock data-view-state aria-haspopup="menu" aria-label="Docker settings" title="Docker settings">${c.icon("settings")}</button>`;
  c.el.innerHTML = `<canvas class="pt-artistic" data-artistic aria-label="Artistic color selector: a click on a piece takes its colour, the strip at the left its value; the right button sets the background colour"></canvas>`;
  const cv = c.el.querySelector<HTMLCanvasElement>("[data-artistic]")!;
  // (the colour shown, its piece, ring and value step, as the original keeps them while it is used)
  let sel = { h: 0, s: 0, x: 0.5 }, piece = -1, ring = -1, light = -1, own = false, fgSeen = "";
  let press: { pos: [number, number]; ring: number; moved: boolean; second: boolean } | null = null;

  const st = c.state;
  const lightIndex = (x: number): number => Math.round((1 - Math.max(0, Math.min(1, x))) * (st().lights - 1));
  const ringSat = (i: number): number => {
    const n = st().rings, s = n > 1 ? i / (n - 1) : 1;
    return st().inverse ? 1 - s : s;
  };
  /** The areas, as the original lays them: the strip at the left, the wheel the largest square beside it. */
  const areas = (): { w: number; h: number; strip: number; wheel: { x: number; y: number; size: number } } => {
    const w = cv.clientWidth, h = cv.clientHeight, size0 = Math.min(w, h), strip = Math.trunc(size0 * (st().numbers ? 0.25 : 0.075));
    const ww = w - strip, size = Math.min(ww, h);
    return { w, h, strip, wheel: { x: Math.trunc((ww - size) / 2) + strip, y: Math.trunc((h - size) / 2), size } };
  };
  const hex = (h: number, s: number, x: number): string => artHex(st().model, h, s, x, st().luma);
  /** Whether a colour (hue, saturation) is inside the gamut mask, as the original's: its place on the wheel by its saturation alone. */
  const clear = (h: number, sat: number): boolean => {
    const gm = c.gamut();
    if (!gm.on || !gm.mask) return true;
    const a = h * Math.PI * 2 - Math.PI;
    return maskClear(gm.mask, gm.rotation, Math.cos(a) * sat, Math.sin(a) * sat, gm.preview);
  };
  /** Enforce gamut mask: a colour outside it cannot be taken. */
  const allowed = (h: number, sat: number): boolean => !st().enforce || clear(h, sat);
  /** The mask's switch and turn on the bar, as the original's mask toolbar. */
  function syncBar(): void {
    const gm = c.gamut(), on = gm.on && !!gm.mask, b = c.bar.querySelector<HTMLButtonElement>("[data-art-mask]")!, rot = c.bar.querySelector<HTMLInputElement>("[data-art-rot]")!;
    b.disabled = !gm.mask;
    b.setAttribute("aria-pressed", String(on));
    b.title = gm.mask ? (on ? "Gamut mask on" : "Gamut mask off") : "Select a mask in \u201cGamut Masks\u201d docker";
    c.bar.querySelector<HTMLElement>("[data-art-mask-note]")!.textContent = gm.mask && !on ? "Mask is disabled" : "";
    rot.hidden = !on;
    if (rot !== document.activeElement) rot.value = String(gm.rotation);
  }

  function syncFg(): void {
    const { fg } = c.colours();
    if (own || fg === fgSeen) return;
    fgSeen = fg;
    const [h, s, x] = artOf(st().model, fg, st().luma);
    sel = { h, s, x };
  }

  function draw(): void {
    syncBar();
    if (!cv.isConnected || cv.clientWidth === 0) return;
    syncFg();
    const gm = c.gamut(), maskOn = gm.on && !!gm.mask;
    const dpr = window.devicePixelRatio || 1, A = areas();
    if (cv.width !== Math.round(A.w * dpr) || cv.height !== Math.round(A.h * dpr)) (cv.width = Math.round(A.w * dpr)), (cv.height = Math.round(A.h * dpr));
    const g = cv.getContext("2d")!, s = st(), { fg, bg } = c.colours();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, A.w, A.h);
    // the foreground behind, the background a corner at the bottom right
    g.fillStyle = press ? hex(sel.h, sel.s, sel.x) : fg;
    g.fillRect(0, 0, A.w, A.h);
    if (s.showBg) {
      const side = Math.trunc(Math.min(A.w * 0.15, A.h * 0.15));
      g.fillStyle = bg;
      g.beginPath();
      g.moveTo(A.w, A.h);
      g.lineTo(A.w - side, A.h);
      g.lineTo(A.w, A.h - side);
      g.closePath();
      g.fill();
    }
    // the rings: a piece each hue step (the first hue, red, at the left, going round by the top), or a smooth turn of hues
    const { x: wx, y: wy, size } = A.wheel, R = size / 2, cx = wx + R, cy = wy + R, unit = R;
    for (let i = 0; i < s.rings; i++) {
      const r0 = (i / s.rings) * unit, r1 = ((i + 1) / s.rings + 0.001) * unit, sat = ringSat(i);
      if (s.pieces > 1) {
        g.lineWidth = 0.005 * unit;
        for (let k = 0; k < s.pieces; k++) {
          const a0 = ((k - 0.5) / s.pieces) * Math.PI * 2 - Math.PI, a1 = ((k + 0.5) / s.pieces) * Math.PI * 2 - Math.PI;
          // (enforced, a piece outside the mask is grey and one inside has a light line, as the original's)
          const inside = clear(k / s.pieces, sat);
          g.strokeStyle = maskOn && s.enforce && inside ? MASK_CLEAR : GREY;
          g.beginPath();
          g.arc(cx, cy, r1, a0, a1);
          g.arc(cx, cy, r0, a1, a0, true);
          g.closePath();
          g.fillStyle = s.enforce && !inside ? MASK_FILL : hex(k / s.pieces, sat, sel.x);
          g.fill();
          g.stroke();
        }
      } else {
        // (the original's seven stops: cyan at the right, then green, yellow, red at the left, magenta and blue, the other way round)
        const grad = g.createConicGradient(0, cx, cy);
        ["#00ffff", "#00ff00", "#ffff00", "#ff0000", "#ff00ff", "#0000ff", "#00ffff"].forEach((base, t) => {
          const [h] = artOf(s.model, base, s.luma);
          grad.addColorStop(1 - t / 6, hex(h, sat, sel.x));
        });
        g.beginPath();
        g.arc(cx, cy, r1, 0, Math.PI * 2);
        if (r0 > 0) g.arc(cx, cy, r0, Math.PI * 2, 0, true);
        g.fillStyle = grad;
        g.fill("evenodd");
      }
    }
    // the mask over the wheel: with smooth hues, or when it is not enforced (enforced pieces show it themselves)
    if (maskOn && (s.pieces === 1 || !s.enforce)) drawMask(g, gm.mask!, gm.rotation, cx, cy, unit, gm.preview);
    // the outline: the piece taken, or with smooth hues every ring's edge and the taken ring with a line at its hue
    g.lineWidth = 0.005 * unit;
    const selPen = sel.x < 0.55 ? SEL_LIGHT : SEL_DARK;
    if (s.pieces > 1) {
      if (ring >= 0 && piece >= 0 && ring < s.rings) {
        const r0 = (ring / s.rings) * unit, r1 = ((ring + 1) / s.rings + 0.001) * unit;
        const a0 = ((piece - 0.5) / s.pieces) * Math.PI * 2 - Math.PI, a1 = ((piece + 0.5) / s.pieces) * Math.PI * 2 - Math.PI;
        g.lineWidth = 0.007 * unit;
        g.strokeStyle = selPen;
        g.beginPath();
        g.arc(cx, cy, r1, a0, a1);
        g.arc(cx, cy, r0, a1, a0, true);
        g.closePath();
        g.stroke();
      }
    } else {
      g.strokeStyle = GREY;
      for (let i = 0; i < s.rings; i++) {
        g.beginPath();
        g.arc(cx, cy, ((i + 1) / s.rings + 0.001) * unit, 0, Math.PI * 2);
        g.stroke();
      }
      if (ring >= 0 && ring < s.rings) {
        const r0 = (ring / s.rings) * unit, r1 = ((ring + 1) / s.rings + 0.001) * unit, a = sel.h * Math.PI * 2 - Math.PI;
        g.strokeStyle = selPen;
        for (const r of [r0, r1]) {
          g.beginPath();
          g.arc(cx, cy, r, 0, Math.PI * 2);
          g.stroke();
        }
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        g.stroke();
      }
    }
    drawStrip(g, A.strip, A.h);
    // the blip: where the foreground is on the wheel
    const [fh, fs] = artOf(s.model, fg, s.luma), rad = s.inverse ? 1 - fs : fs, ba = (fh < 0 ? 0 : fh) * Math.PI * 2 - Math.PI;
    const bx = cx + Math.cos(ba) * rad * unit, by = cy + Math.sin(ba) * rad * unit;
    g.lineWidth = 0.01 * unit;
    for (const [r, col] of [[0.05, SEL_DARK], [0.04, SEL_LIGHT]] as const) {
      g.strokeStyle = col;
      g.beginPath();
      g.arc(bx, by, r * unit, 0, Math.PI * 2);
      g.stroke();
    }
  }

  /** The value strip: the colour at each value step (or smooth), the step taken outlined, the foreground's value marked; with numbers,
   *  a grey scale with each step's darkness in % beside it. */
  function drawStrip(g: CanvasRenderingContext2D, w: number, h: number): void {
    const s = st(), pen = Math.min(cv.clientWidth, cv.clientHeight) / 200, penSmall = pen / 1.2, left = s.numbers ? 0.6 * w : 0, cw = s.numbers ? 0.4 * w : w;
    if (s.lights > 1) {
      for (let i = 0; i < s.lights; i++) {
        const t1 = (i / s.lights) * h, t2 = ((i + 1) / s.lights) * h, l = 1 - i / (s.lights - 1);
        g.fillStyle = hex(sel.h, sel.s, l);
        g.fillRect(left, t1, cw, t2 - t1);
        if (i === light) {
          g.lineWidth = pen;
          g.strokeStyle = l < 0.55 ? SEL_LIGHT : SEL_DARK;
          g.strokeRect(left, t1, cw, t2 - t1);
        }
      }
    } else {
      for (let i = 0; i < h; i++) {
        g.fillStyle = hex(sel.h, sel.s, 1 - i / Math.max(1, h - 1));
        g.fillRect(0, i, w, 1);
      }
    }
    const fgX = artOf(s.model, c.colours().fg, s.luma)[2], y = Math.trunc(h * (1 - fgX));
    g.lineWidth = penSmall;
    for (const [dy, col] of [[0, SEL_LIGHT], [2 * penSmall, SEL_DARK]] as const) {
      g.strokeStyle = col;
      g.beginPath();
      g.moveTo(0, y + dy);
      g.lineTo(w, y + dy);
      g.stroke();
    }
    if (!s.numbers) return;
    const n = s.lights > 1 ? s.lights : 11, [gh, gs] = artOf(s.model, QT_GRAY, s.luma);
    let px = 13;
    g.font = `${px}px sans-serif`;
    for (let tries = 10; tries > 0 && g.measureText("100%").width > left; tries--) g.font = `${(px -= Math.trunc(px / 11) + 1)}px sans-serif`;
    const fits = g.measureText("100%").width <= left;
    g.textAlign = "right";
    g.textBaseline = "bottom";
    for (let i = 0; i < n; i++) {
      const t1 = (i / n) * h, t2 = ((i + 1) / n) * h, l = 1 - i / (n - 1);
      g.fillStyle = hex(gh, gs, l);
      g.fillRect(0, t1, left, t2 - t1);
      if (!fits) continue;
      const v = s.model === "hsy" ? 100 - Math.round((l ** s.luma[3]!) ** (1 / 2.2) * 100) : 100 - Math.trunc(l * 100);
      g.fillStyle = v < 55 ? DARK : LIGHT;
      g.fillText(`${v}%`, left, t2);
    }
  }

  // ---- input, as the original's: a press on the strip or a smooth ring takes what is under it at once, a click on a piece when let go
  const unitAt = (e: PointerEvent): [number, number] => {
    const r = cv.getBoundingClientRect(), A = areas(), half = A.wheel.size / 2;
    return [(e.clientX - r.left - (A.wheel.x + half)) / half, (e.clientY - r.top - (A.wheel.y + half)) / half];
  };
  const ringAt = (p: [number, number]): number => {
    const len = Math.hypot(p[0], p[1]), n = st().rings;
    for (let i = 0; i < n; i++) if (len >= i / n && len < (i + 1) / n + 0.001) return i;
    return -1;
  };
  const hueAt = (p: [number, number]): number => {
    const a = Math.atan2(-p[1], -p[0]);
    return (((a / (Math.PI * 2)) % 1) + 1) % 1;
  };
  /** The value under the pointer on the strip, and its step; null off the strip. */
  const stripAt = (e: PointerEvent): { l: number; i: number } | null => {
    const r = cv.getBoundingClientRect(), A = areas(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (x < 0 || x >= A.strip || y < 0 || y >= A.h) return null;
    const n = st().lights, i = Math.trunc((y / A.h) * n);
    return { l: n > 1 ? 1 - i / (n - 1) : 1 - y / A.h, i };
  };
  const take = (e: PointerEvent): boolean => {
    const sp = stripAt(e);
    if (sp) {
      sel.x = Math.max(0, Math.min(1, sp.l));
      light = lightIndex(sel.x);
      return true;
    }
    if (press && press.ring >= 0 && st().pieces === 1) {
      const h = hueAt(unitAt(e));
      if (!allowed(h, ringSat(press.ring))) return false;
      sel = { h, s: ringSat(press.ring), x: sel.x };
      ring = press.ring;
      return true;
    }
    return false;
  };
  const keep = (second: boolean): void => {
    own = true;
    c.run("colour", { hex: hex(sel.h, sel.s, sel.x), ...(second ? { second: true } : {}) });
    fgSeen = c.colours().fg;
    own = false;
  };
  // commands: painting.colour (when let go: the piece clicked, or what the press and drag took; the right button the background)
  cv.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    const pos = unitAt(e);
    press = { pos, ring: ringAt(pos), moved: false, second: e.button === 2 };
    if (take(e)) press.moved = true;
    draw();
  });
  // view-state: (the colour under a drag is shown on the panel; it is kept when let go)
  cv.addEventListener("pointermove", (e) => {
    if (!press) return;
    if (take(e)) press.moved = true;
    draw();
  });
  // commands: painting.colour (as the press above)
  cv.addEventListener("pointerup", () => {
    if (!press) return;
    const p = press;
    press = null;
    const s = st();
    if (!p.moved && p.ring >= 0) {
      const a = hueAt(p.pos), k = Math.round(a * s.pieces) % s.pieces, h = s.pieces > 1 ? k / s.pieces : a;
      if (!allowed(h, ringSat(p.ring))) return draw();
      sel = { h, s: ringSat(p.ring), x: sel.x };
      piece = k;
      ring = p.ring;
      keep(p.second);
    } else if (p.moved) keep(p.second);
    draw();
  });
  // view-state: (a press let go outside, or taken by the system: nothing kept)
  cv.addEventListener("pointercancel", () => ((press = null), draw()));
  // view-state: (the right button picks the background colour here, not a menu)
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  new ResizeObserver(() => draw()).observe(cv);

  // ---- the two settings menus, as the original's popups
  const wheelRows = (): PaintMenuRow[] => {
    const s = st();
    return [
      { name: "Hue Steps", icon: "target", hint: "Pieces round each ring", does: ["artistic"], range: { min: 2, max: 48, step: 1, value: Math.max(2, s.pieces), default: 12, option: "pieces" }, ...(s.pieces === 1 ? { off: "Continuous mode is on" } : {}) },
      { name: "Continuous Mode", icon: "infinity", hint: "Smooth hues, no pieces", checked: s.pieces === 1, does: ["artistic", { pieces: s.pieces === 1 ? Math.max(2, s.defaults[0]) : 1 }] },
      { name: "Saturation Rings", icon: "target", hint: "Rings from grey to full", does: ["artistic"], range: { min: 1, max: 20, step: 1, value: s.rings, default: 7, option: "rings" }, sep: true },
      { name: "Value Scale Steps", icon: "target", hint: "Steps of the strip", does: ["artistic"], range: { min: 2, max: 30, step: 1, value: Math.max(2, s.lights), default: 11, option: "lights" }, sep: true, ...(s.lights === 1 ? { off: "Continuous mode is on" } : {}) },
      { name: "Continuous Mode", icon: "infinity", hint: "A smooth strip, no steps", checked: s.lights === 1, does: ["artistic", { lights: s.lights === 1 ? Math.max(2, s.defaults[2]) : 1 }] },
      { name: "Invert Saturation", icon: "target", hint: "Grey on the outside", checked: s.inverse, does: ["artistic", { inverse: !s.inverse }], sep: true },
      { name: "Reset to default", icon: "settingReset", hint: "The default steps", does: ["artistic", { reset: true }] },
    ];
  };
  const dockRows = (): PaintMenuRow[] => {
    const s = st(), notHsy = s.model !== "hsy" ? { off: "Only for HSY" } : {};
    const MODELS: Array<[ArtModel, string]> = [["hsy", "HSY"], ["hsv", "HSV"], ["hsl", "HSL"], ["hsi", "HSI"]];
    return [
      { name: "Show background color indicator", icon: "settings", hint: "The corner at the bottom right", checked: s.showBg, does: ["artistic", { showBg: !s.showBg }] },
      { name: "Show numbered value scale", icon: "settings", hint: "A grey scale in % by the strip", checked: s.numbers, does: ["artistic", { numbers: !s.numbers }] },
      { name: "Color Space", icon: "settings", hint: "", heading: true, sep: true },
      ...MODELS.map(([m, n]): PaintMenuRow => ({ name: n, icon: "settings", hint: m === "hsy" ? "Value as perceived brightness" : m === "hsi" ? "Value as the channels' mean" : m === "hsv" ? "Value as the brightest channel" : "Value as lightness", checked: s.model === m, does: ["artistic", { model: m }] })),
      { name: "Luma Coefficients", icon: "settings", hint: "", heading: true, sep: true },
      ...(["Red'", "Green'", "Blue'"] as const).map((n, i): PaintMenuRow => ({ name: n, icon: "settings", hint: "Its weight in the luma", does: ["artistic"], range: { min: 0, max: 1, step: 0.0001, value: s.luma[i]!, default: LUMA[i]!, option: ["lumaR", "lumaG", "lumaB"][i]! }, ...notHsy })),
      { name: "Gamma", icon: "settings", hint: "The luma's gamma", does: ["artistic"], range: { min: 0.1, max: 10, step: 0.01, value: s.luma[3], default: 2.2, option: "gamma" }, ...notHsy },
      { name: "Gamut Mask Behavior", icon: "settings", hint: "", heading: true, sep: true },
      { name: "Enforce gamut mask", icon: "gamutMask", hint: "Only colours inside it", checked: s.enforce, does: ["artistic", { enforce: true }] },
      { name: "Just show the shapes", icon: "gamutMask", hint: "Its shapes over the wheel", checked: !s.enforce, does: ["artistic", { enforce: false }] },
      { name: "Default Selector Steps Settings", icon: "settings", hint: "", heading: true, sep: true },
      { name: "Hue Steps", icon: "target", hint: "1: continuous", does: ["artistic"], range: { min: 1, max: 48, step: 1, value: s.defaults[0], default: 12, option: "defHue" } },
      { name: "Saturation Rings", icon: "target", hint: "Rings from grey to full", does: ["artistic"], range: { min: 1, max: 20, step: 1, value: s.defaults[1], default: 7, option: "defSat" } },
      { name: "Value Scale Steps", icon: "target", hint: "1: continuous", does: ["artistic"], range: { min: 1, max: 30, step: 1, value: s.defaults[2], default: 11, option: "defValue" } },
    ];
  };
  // commands: painting.gamutMask (the mask switched on or off)
  c.bar.querySelector("[data-art-mask]")!.addEventListener("click", () => c.run("gamutMask", { on: !c.gamut().on }));
  // commands: painting.gamutMask (the mask's turn)
  c.bar.querySelector("[data-art-rot]")!.addEventListener("change", (e) => {
    const v = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(v)) c.run("gamutMask", { rotation: ((Math.round(v) % 360) + 360) % 360 });
  });
  // view-state: (opens the panel's menus; their rows run painting.artistic)
  c.bar.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, w = t.closest<HTMLElement>("[data-art-wheel]"), d = t.closest<HTMLElement>("[data-art-dock]");
    if (w) c.menu(w, "Color wheel preferences", wheelRows);
    if (d) c.menu(d, "Docker settings", dockRows);
  });

  return {
    draw: () => {
      // (steps changed: the step taken found again for the new count, as the original's)
      if (piece >= st().pieces) piece = -1;
      if (ring >= st().rings) ring = -1;
      light = light >= 0 ? lightIndex(sel.x) : -1;
      draw();
    },
    picked: () => ({ ...sel, piece, ring, light }),
  };
}
