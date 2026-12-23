/**
 * Layer styles, as the original's: effects made from a layer's own shape (its alpha) and drawn with it. Drop Shadow and Outer Glow go
 * under and over it; Inner Shadow, Inner Glow and Color Overlay are drawn over the layer and then kept only where the layer has paint.
 * Each shadow-like effect is the layer's alpha made into a selection, spread and blurred (the original's gaussian), its range and contour
 * applied, moved by its distance and angle, then filled with the effect's colour and blended at its opacity times the layer's.
 */
import type { BlendMode } from "./engine";
import { gaussianBlur, gaussReach } from "./filter-convolve";
import type { FilterIO } from "./filter-kit";

/** The effects that work as a shadow (the original's shadow base and its four kinds). */
export interface ShadowFx {
  on: boolean;
  blend: BlendMode;
  /** #rrggbb */
  colour: string;
  /** 0 to 100 */
  opacity: number;
  /** Degrees; with `globalLight` the style's own angle is used. */
  angle: number;
  globalLight: boolean;
  /** px */
  distance: number;
  /** Spread (or Choke for the inner ones), 0 to 100, % of the size. */
  spread: number;
  /** px, 0 to 250 */
  size: number;
  noise: number;
  antiAliased: boolean;
  /** Layer knocks out drop shadow (glows always do). */
  knocksOut: boolean;
  /** Glows: Softer or Precise. */
  technique: "softer" | "precise";
  /** Glows: 1 to 100 */
  range: number;
  /** Inner Glow: from the Edge or the Center. */
  source: "edge" | "center";
}
export interface OverlayFx {
  on: boolean;
  blend: BlendMode;
  colour: string;
  opacity: number;
}
export interface LayerStyle {
  /** Enable Effects */
  on: boolean;
  /** The angle of the effects that use the global light. */
  globalAngle: number;
  dropShadow: ShadowFx;
  innerShadow: ShadowFx;
  outerGlow: ShadowFx;
  innerGlow: ShadowFx;
  colorOverlay: OverlayFx;
}
export type ShadowKind = "dropShadow" | "innerShadow" | "outerGlow" | "innerGlow";

/** The original's defaults for each kind (its shadow base, then what each kind sets). */
const shadowBase: ShadowFx = { on: false, blend: "multiply", colour: "#000000", opacity: 75, angle: 120, globalLight: true, distance: 21, spread: 0, size: 21, noise: 0, antiAliased: false, knocksOut: false, technique: "softer", range: 100, source: "edge" };
const glow: Partial<ShadowFx> = { knocksOut: true, distance: 0, blend: "add", colour: "#ffffff" };
export const defaultStyle = (): LayerStyle => ({
  on: true,
  globalAngle: 120,
  dropShadow: { ...shadowBase },
  innerShadow: { ...shadowBase },
  outerGlow: { ...shadowBase, ...glow },
  innerGlow: { ...shadowBase, ...glow, knocksOut: false },
  colorOverlay: { on: false, blend: "multiply", colour: "#ffffff", opacity: 75 },
});

/** How each kind uses its selection (the original's: inner ones invert it and show the edge plainly; outer ones knock it out). */
const KIND: Record<ShadowKind, { inverts: boolean; edgeHidden: boolean; knocksOut?: boolean }> = {
  dropShadow: { inverts: false, edgeHidden: true },
  innerShadow: { inverts: true, edgeHidden: false, knocksOut: false },
  outerGlow: { inverts: false, edgeHidden: true, knocksOut: true },
  innerGlow: { inverts: true, edgeHidden: false, knocksOut: false },
};

export const hasEffects = (s: LayerStyle | undefined): boolean => !!s?.on && (s.dropShadow.on || s.innerShadow.on || s.outerGlow.on || s.innerGlow.on || s.colorOverlay.on);
const reachOf = (f: ShadowFx): number => {
  const sp = Math.trunc((f.spread * f.size + 50) / 100), bl = f.size - sp;
  return (sp ? gaussReach(sp) : 0) + (bl ? gaussReach(bl) : 0) + f.distance + 9;
};
/** How far the effects reach past the layer's paint, px. */
export const styleReach = (s: LayerStyle): number => (["dropShadow", "innerShadow", "outerGlow", "innerGlow"] as const).reduce((m, k) => (s[k].on ? Math.max(m, reachOf(s[k])) : m), 0);

// ---- the selection's steps, on alpha (a byte a pixel)

/** The original's gaussian over an alpha (border ignored: what is past the buffer is clear). */
function blur(a: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const src = new Uint8ClampedArray(w * h * 4), out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < a.length; i++) src[i * 4 + 3] = a[i]!;
  const io: FilterIO = { src, sw: w, sh: h, ox: 0, oy: 0, w, h, out, x0: 0, y0: 0, width: w, height: h, v: {}, res: {} };
  gaussianBlur(io, r, r, out);
  const o = new Uint8Array(w * h);
  for (let i = 0; i < o.length; i++) o[i] = out[i * 4 + 3]!;
  return o;
}
const findEdge = (a: Uint8Array, hidden: boolean): void => {
  for (let i = 0; i < a.length; i++) a[i] = hidden ? (a[i]! < 24 ? a[i]! * 10 : 255) : 255;
};
const adjustRange = (a: Uint8Array, range: number): void => {
  const t = new Uint8Array(256);
  for (let i = 0; i < 256; i++) t[i] = Math.min(255, Math.trunc((i * 100) / range) & 255);
  for (let i = 0; i < a.length; i++) a[i] = t[a[i]!]!;
};
/** The original's fixed curve for a hidden edge. */
const EDGE = (() => {
  const head = [0x00, 0x0b, 0x16, 0x21, 0x2c, 0x37, 0x42, 0x4d, 0x58, 0x63, 0x6e, 0x79, 0x84, 0x8f, 0x9a, 0xa5, 0xb0, 0xbb, 0xc6, 0xd1, 0xdc, 0xf2, 0xfd];
  return Uint8Array.from({ length: 256 }, (_, i) => head[i] ?? 0xff);
})();
/** Contour correction with the Linear contour (its table is i). */
function contour(a: Uint8Array, antiAliased: boolean, edgeHidden: boolean): void {
  const lut = (i: number): number => (antiAliased ? i : Math.trunc(Math.trunc(i / 2.55) * 2.55 + 0.5));
  const t = Uint8Array.from({ length: 256 }, (_, i) => (edgeHidden ? (EDGE[i]! * lut(i)) >> 8 : lut(i)));
  for (let i = 0; i < a.length; i++) a[i] = t[a[i]!]!;
}
/** boost's mt11213b with its default seed: the original's noise source. */
function mt11213b(): () => number {
  const n = 351, m = 175, st = new Uint32Array(n);
  st[0] = 5489;
  for (let i = 1; i < n; i++) st[i] = (Math.imul(1812433253, st[i - 1]! ^ (st[i - 1]! >>> 30)) + i) >>> 0;
  let i = n;
  return () => {
    if (i >= n) {
      for (let k = 0; k < n; k++) {
        const y = (st[k]! & 0xfff80000) | (st[(k + 1) % n]! & 0x7ffff);
        st[k] = (st[(k + m) % n]! ^ (y >>> 1) ^ (y & 1 ? 0xccab8ee7 : 0)) >>> 0;
      }
      i = 0;
    }
    let y = st[i++]!;
    y ^= y >>> 11;
    y = (y ^ ((y << 7) & 0x31b6ab00)) >>> 0;
    y = (y ^ ((y << 15) & 0xffe50000)) >>> 0;
    return (y ^ (y >>> 17)) >>> 0;
  };
}
/** Noise, as the original's: each pixel's alpha added at a place nudged by a random byte, laid over the selection at the noise %. */
function noise(a: Uint8Array, w: number, h: number, amount: number): void {
  const rnd = mt11213b(), r = new Uint8Array(w * h);
  for (let i = 0; i < r.length; ) {
    let v = rnd();
    for (let k = 0; k < 3 && i < r.length; k++, v >>>= 8) r[i++] = v & 255;
  }
  const over = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const nv = r[y * w + x]!;
      const tx = (x + (x + (nv >> 4) - 8)) >> 1, ty = (y + (y + (nv & 15) - 8)) >> 1;
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
      const j = ty * w + tx;
      over[j] = Math.min(255, over[j]! + a[y * w + x]!);
    }
  const k = amount / 100;
  for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i]! + (over[i]! - a[i]!) * k);
}

/** One shadow-like effect's alpha from the layer's (`w` × `h`, the layer padded): the original's drop shadow steps. */
export function shadowAlpha(kind: ShadowKind, f: ShadowFx, globalAngle: number, src: Uint8Array, w: number, h: number): Uint8Array {
  const k = KIND[kind], knocks = k.knocksOut ?? f.knocksOut;
  let a: Uint8Array = Uint8Array.from(src);
  if (k.inverts) for (let i = 0; i < a.length; i++) a[i] = 255 - a[i]!;
  const knock = knocks ? Uint8Array.from(a) : null;
  if (f.technique === "precise" && (kind === "outerGlow" || kind === "innerGlow")) findEdge(a, true);
  const spread = Math.trunc((f.spread * f.size + 50) / 100), size = f.size - spread;
  if (spread) {
    a = blur(a, w, h, spread);
    findEdge(a, true);
  }
  if (size) a = blur(a, w, h, size);
  if (f.range !== 100 && (kind === "outerGlow" || kind === "innerGlow")) adjustRange(a, f.range);
  if (kind === "innerGlow" && f.source === "center") for (let i = 0; i < a.length; i++) a[i] = 255 - a[i]!;
  contour(a, f.antiAliased, k.edgeHidden);
  if (f.noise > 0) noise(a, w, h, f.noise);
  // (moved by the distance at the angle: left as it goes up the angle's cosine, down by its sine, as the original's)
  const ang = ((f.globalLight ? globalAngle : f.angle) * Math.PI) / 180;
  const dx = -qRound(f.distance * Math.cos(ang)), dy = qRound(f.distance * Math.sin(ang));
  if (dx || dy) {
    const m = new Uint8Array(w * h);
    for (let y = Math.max(0, dy); y < Math.min(h, h + dy); y++) m.set(a.subarray((y - dy) * w + Math.max(0, -dx), (y - dy) * w + Math.min(w, w - dx)), y * w + Math.max(0, dx));
    a = m;
  }
  if (knock) for (let i = 0; i < a.length; i++) a[i] = Math.round((a[i]! * (255 - knock[i]!)) / 255);
  return a;
}
const qRound = (v: number): number => (v >= 0 ? Math.floor(v + 0.5) : -Math.floor(-v + 0.5));

// ---- drawing a styled layer

type Ctx = CanvasRenderingContext2D;
/** A canvas filled with `colour` where `a` says (the effect's plane). */
function plane(a: Uint8Array, w: number, h: number, colour: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  (c.width = w), (c.height = h);
  const img = new ImageData(w, h), d = img.data, r = parseInt(colour.slice(1, 3), 16), g = parseInt(colour.slice(3, 5), 16), b = parseInt(colour.slice(5, 7), 16);
  for (let i = 0; i < a.length; i++) (d[i * 4] = r), (d[i * 4 + 1] = g), (d[i * 4 + 2] = b), (d[i * 4 + 3] = a[i]!);
  c.getContext("2d")!.putImageData(img, 0, 0);
  return c;
}
/** The original's effect opacity: its % as a byte, times the layer's opacity. */
const opacityOf = (pct: number, layer: number): number => (Math.round((255 / 100) * pct) / 255) * layer;

/**
 * The layer `img` (the painting's size, its masks applied) drawn onto `x` with its style, as the original's projection plane: Drop Shadow
 * under it; the layer with Color Overlay, Inner Glow and Inner Shadow over it, kept only where the layer has paint; Outer Glow over all.
 * `gco` turns a blending mode into the canvas's. `draw` draws the layer itself as it is drawn without a style.
 */
export function drawStyled(x: Ctx, img: CanvasImageSource & { width: number; height: number }, s: LayerStyle, layer: { opacity: number; blend: BlendMode }, gco: (b: BlendMode) => GlobalCompositeOperation, draw: (to: Ctx) => void): void {
  const W = img.width, H = img.height, pad = styleReach(s), w = W + 2 * pad, h = H + 2 * pad;
  const src = document.createElement("canvas");
  (src.width = W), (src.height = H);
  const sx = src.getContext("2d")!;
  sx.drawImage(img, 0, 0);
  const px = sx.getImageData(0, 0, W, H).data, alpha = new Uint8Array(w * h), own = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) (alpha[(y + pad) * w + i + pad] = px[(y * W + i) * 4 + 3]!), (own[y * W + i] = px[(y * W + i) * 4 + 3]!);
  const put = (to: Ctx, kind: ShadowKind): void => {
    const f = s[kind];
    if (!f.on) return;
    const a = shadowAlpha(kind, f, s.globalAngle, alpha, w, h);
    to.save();
    to.globalAlpha = opacityOf(f.opacity, layer.opacity);
    to.globalCompositeOperation = gco(f.blend);
    to.drawImage(plane(a, w, h, f.colour), -pad, -pad);
    to.restore();
  };
  put(x, "dropShadow");
  const overlays = s.colorOverlay.on || s.innerGlow.on || s.innerShadow.on;
  if (!overlays) draw(x);
  else {
    // (what is under, with the layer drawn on it fully opaque, then the overlays; that kept only where the layer has paint)
    const t = document.createElement("canvas");
    (t.width = W), (t.height = H);
    const tx = t.getContext("2d")!;
    tx.drawImage(x.canvas, 0, 0);
    const solid = document.createElement("canvas");
    (solid.width = W), (solid.height = H);
    const so = solid.getContext("2d")!, sd = new ImageData(W, H);
    for (let i = 0; i < W * H; i++) (sd.data[i * 4] = px[i * 4]!), (sd.data[i * 4 + 1] = px[i * 4 + 1]!), (sd.data[i * 4 + 2] = px[i * 4 + 2]!), (sd.data[i * 4 + 3] = 255);
    so.putImageData(sd, 0, 0);
    tx.globalAlpha = layer.opacity;
    tx.globalCompositeOperation = gco(layer.blend);
    tx.drawImage(solid, 0, 0);
    tx.globalAlpha = 1;
    tx.globalCompositeOperation = "source-over";
    if (s.colorOverlay.on) {
      tx.save();
      tx.globalAlpha = opacityOf(s.colorOverlay.opacity, layer.opacity);
      tx.globalCompositeOperation = gco(s.colorOverlay.blend);
      tx.fillStyle = s.colorOverlay.colour;
      tx.fillRect(0, 0, W, H);
      tx.restore();
    }
    put(tx, "innerGlow");
    put(tx, "innerShadow");
    // (kept through the layer's alpha: the original's knockout, a copy through a selection)
    const mask = plane(own, W, H, "#000000");
    tx.globalCompositeOperation = "destination-in";
    tx.drawImage(mask, 0, 0);
    x.save();
    x.globalCompositeOperation = "destination-out";
    x.drawImage(mask, 0, 0);
    x.globalCompositeOperation = "lighter";
    x.drawImage(t, 0, 0);
    x.restore();
  }
  put(x, "outerGlow");
}
// ---- a style read from a file or a command: each value checked, anything else its default

const BLENDS = new Set(["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity", "add"]);
const HEXC = /^#[0-9a-f]{6}$/i;
export function cleanStyle(raw: unknown): LayerStyle | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>, d = defaultStyle();
  const num = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def);
  const shadow = (v: unknown, def: ShadowFx): ShadowFx => {
    const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    return {
      on: o["on"] === true,
      blend: BLENDS.has(o["blend"] as string) ? (o["blend"] as BlendMode) : def.blend,
      colour: typeof o["colour"] === "string" && HEXC.test(o["colour"]) ? o["colour"] : def.colour,
      opacity: num(o["opacity"], 0, 100, def.opacity),
      angle: num(o["angle"], -179, 180, def.angle),
      globalLight: typeof o["globalLight"] === "boolean" ? o["globalLight"] : def.globalLight,
      distance: num(o["distance"], 0, 500, def.distance),
      spread: num(o["spread"], 0, 100, def.spread),
      size: num(o["size"], 0, 250, def.size),
      noise: num(o["noise"], 0, 100, def.noise),
      antiAliased: o["antiAliased"] === true,
      knocksOut: typeof o["knocksOut"] === "boolean" ? o["knocksOut"] : def.knocksOut,
      technique: o["technique"] === "precise" ? "precise" : "softer",
      range: num(o["range"], 1, 100, def.range),
      source: o["source"] === "center" ? "center" : "edge",
    };
  };
  const co = (r["colorOverlay"] && typeof r["colorOverlay"] === "object" ? r["colorOverlay"] : {}) as Record<string, unknown>;
  return {
    on: r["on"] !== false,
    globalAngle: num(r["globalAngle"], -179, 180, 120),
    dropShadow: shadow(r["dropShadow"], d.dropShadow),
    innerShadow: shadow(r["innerShadow"], d.innerShadow),
    outerGlow: shadow(r["outerGlow"], d.outerGlow),
    innerGlow: shadow(r["innerGlow"], d.innerGlow),
    colorOverlay: {
      on: co["on"] === true,
      blend: BLENDS.has(co["blend"] as string) ? (co["blend"] as BlendMode) : d.colorOverlay.blend,
      colour: typeof co["colour"] === "string" && HEXC.test(co["colour"]) ? co["colour"] : d.colorOverlay.colour,
      opacity: num(co["opacity"], 0, 100, d.colorOverlay.opacity),
    },
  };
}
