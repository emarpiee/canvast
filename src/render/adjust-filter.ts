/**
 * Adjustments for a picture that plays (a video or a GIF; ADR 0119): a playing picture cannot be repainted pixel by pixel, so it is
 * shown through an SVG filter (and the canvas draws its paused frame through the same one, so they look alike). The filter does what
 * `adjustPixel` does to a still, in the same order: exposure, highlights and shadows, temperature and tint, contrast, saturation and
 * vibrance, sharpen, grain; blur is a CSS blur after it. The filters live in one hidden SVG in the page and are made as they are needed.
 */
import type { Adjust } from "../doc/adjust";
import { adjustKey, curveFn, isNeutral, layersOf, shadowOf } from "../doc/adjust";
import type { CurvePoints, Levels } from "../doc/adjust";
import { stopsAt } from "../doc/paint";

const NS = "http://www.w3.org/2000/svg";
const MAX_FILTERS = 40;
const made = new Map<string, string>();
let host: SVGDefsElement | null = null;

const n = (v: number): string => String(Math.round(v * 10000) / 10000);

/** Samples of a curve for a transfer table: lifts the shadows and pulls down the highlights as `adjustPixel` does. */
function toneTable(shadows: number, highlights: number): string {
  const out: string[] = [];
  for (let i = 0; i <= 16; i++) {
    const v = i / 16;
    out.push(n(Math.max(0, Math.min(1, v + shadows * 0.5 * (1 - v) ** 2 - highlights * 0.5 * v ** 2))));
  }
  return out.join(" ");
}

/** The 33 samples of levels then curves for one channel, for a transfer table (null: nothing to do). */
function channelTable(levels: Array<Levels | undefined>, curves: Array<CurvePoints | undefined>): string | null {
  const ls = levels.filter((l) => l && ((l.black ?? 0) || (l.white ?? 255) !== 255 || (l.gamma ?? 1) !== 1));
  const cs = curves.filter((c) => c && c.some(([x, y]) => x !== y)).map((c) => curveFn(c!));
  if (!ls.length && !cs.length) return null;
  return Array.from({ length: 33 }, (_, i) => {
    let v = i / 32;
    for (const l of ls) v = Math.max(0, Math.min(1, (v - (l!.black ?? 0) / 255) / ((l!.white ?? 255) / 255 - (l!.black ?? 0) / 255))) ** (1 / (l!.gamma ?? 1));
    for (const c of cs) v = c(v * 255) / 255;
    return n(v);
  }).join(" ");
}

function build(top: Adjust, id: string, blurPx = 0, ref = 0): string {
  const f: string[] = [];
  layersOf(top).forEach((a, layer) => layerPrimitives(a, `${id}-${layer}`, f));
  if (blurPx) f.push(`<feGaussianBlur stdDeviation="${n(blurPx)}"/>`);
  const inner = shadowOf(top, "inner"), drop = shadowOf(top, "drop");
  if (ref && (inner || drop)) {
    f.push(`<feMerge result="${id}-main"><feMergeNode/></feMerge>`);
    const alphaOut = `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0`;
    const shade = (s: NonNullable<typeof inner>, from0: string, tag: string): string => {
      const grow = s.spread ? `<feMorphology in="${from0}" operator="${s.spread > 0 ? "dilate" : "erode"}" radius="${n(Math.abs(s.spread) * 0.05 * ref)}" result="${id}-${tag}m"/>` : "";
      const from = s.spread ? `${id}-${tag}m` : from0;
      return grow +
      `<feOffset in="${from}" dx="${n(s.x * 0.1 * ref)}" dy="${n(s.y * 0.1 * ref)}" result="${id}-${tag}o"/>` +
      `<feGaussianBlur in="${id}-${tag}o" stdDeviation="${n(s.blur * 0.05 * ref)}" result="${id}-${tag}b"/>` +
      `<feFlood flood-color="${s.colour.slice(0, 7)}" flood-opacity="${n(s.opacity)}" result="${id}-${tag}f"/>` +
      `<feComposite in="${id}-${tag}f" in2="${id}-${tag}b" operator="in" result="${id}-${tag}"/>`;
    };
    if (inner) {
      f.push(`<feColorMatrix in="${id}-main" type="matrix" values="${alphaOut}  0 0 0 -1 1" result="${id}-inv"/>` + shade(inner, `${id}-inv`, "i") + `<feComposite in="${id}-i" in2="${id}-main" operator="in" result="${id}-in"/><feMerge result="${id}-main2"><feMergeNode in="${id}-main"/><feMergeNode in="${id}-in"/></feMerge>`);
    }
    const mainName = inner ? `${id}-main2` : `${id}-main`;
    if (drop) f.push(`<feColorMatrix in="${mainName}" type="matrix" values="${alphaOut}  0 0 0 1 0" result="${id}-al"/>` + shade(drop, `${id}-al`, "d") + `<feMerge><feMergeNode in="${id}-d"/><feMergeNode in="${mainName}"/></feMerge>`);
  }
  if (!f.length) f.push(`<feOffset dx="0" dy="0"/>`); // (nothing a filter can say, a surface alone: the shape as it is, or an empty filter would hide it)
  // (room round the object, in percent of it, for what a shadow and a blur spread: three standard deviations)
  const r = Math.max(ref && (inner || drop) ? 60 : 0, blurPx ? Math.max(30, ref ? Math.ceil((300 * blurPx) / ref) : 0) : 0);
  const room = r ? ` x="-${r}%" y="-${r}%" width="${100 + 2 * r}%" height="${100 + 2 * r}%"` : ' x="0" y="0" width="100%" height="100%"';
  return `<filter id="${id}" color-interpolation-filters="sRGB"${room}>${f.join("")}</filter>`;
}

/** An SVG `<filter>` of these adjustments for a file, for an object whose longer side is `ref` units; "" when they change nothing. */
export const svgAdjustFilter = (a: Adjust, id: string, ref: number): string => (isNeutral(a) ? "" : build(a, id, (Math.max(0, ...layersOf(a).map((l) => l.blur ?? 0)) / 100) * 0.02 * ref, ref));

/** How far past the object (in its units) the filter paints: a blur and a drop shadow spread, so the file's box has to leave room. */
export function svgAdjustReach(a: Adjust, ref: number): number {
  const d = shadowOf(a, "drop");
  const blur = (Math.max(0, ...layersOf(a).map((l) => l.blur ?? 0)) / 100) * 0.02 * ref;
  return Math.max(3 * blur, d ? (Math.max(Math.abs(d.x), Math.abs(d.y)) * 0.1 + 3 * d.blur * 0.05 + Math.max(0, d.spread) * 0.05) * ref : 0);
}

/** A sharpening's radius (px) for its Radius (0 to 100), and a grain's size (px) for its Size: one pixel at 0 (ADR 0190). */
export const sharpenRadiusPx = (v: number): number => 1 + (v / 100) * 9;
export const grainSizePx = (v: number): number => 1 + (v / 100) * 7;

/** The filter primitives of one layer of a stack (the blur of a layer is a CSS blur, taken from the first layer only). */
function layerPrimitives(a: Adjust, id: string, f: string[]): void {
  const e = (a.exposure ?? 0) / 100, c = (a.contrast ?? 0) / 100, t = (a.temperature ?? 0) / 100, ti = (a.tint ?? 0) / 100;
  const sh = (a.shadows ?? 0) / 100, hi = (a.highlights ?? 0) / 100;
  const transfer = (attrs: (ch: string) => string): string => ["R", "G", "B"].map((ch) => `<feFunc${ch} ${attrs(ch)}/>`).join("");
  if (e) f.push(`<feComponentTransfer>${transfer(() => `type="linear" slope="${n(2 ** (e * 1.5))}"`)}</feComponentTransfer>`);
  if (sh || hi) f.push(`<feComponentTransfer>${transfer(() => `type="table" tableValues="${toneTable(sh, hi)}"`)}</feComponentTransfer>`);
  if (t || ti || a.red || a.green || a.blue) {
    const gain = (v: number | undefined): number => 2 ** ((v ?? 0) / 100);
    const r = (1 + 0.25 * t + 0.06 * ti) * gain(a.red), g = (1 - 0.18 * ti) * gain(a.green), b = (1 - 0.25 * t + 0.06 * ti) * gain(a.blue);
    f.push(`<feColorMatrix type="matrix" values="${n(r)} 0 0 0 0  0 ${n(g)} 0 0 0  0 0 ${n(b)} 0 0  0 0 0 1 0"/>`);
  }
  if (c) f.push(`<feComponentTransfer>${transfer(() => `type="linear" slope="${n(1 + c)}" intercept="${n(0.5 - 0.5 * (1 + c))}"`)}</feComponentTransfer>`);
  // (in linear light: the grey of a colour is as light as the colour, the nearest a filter comes to the canvas, which keeps its OKLab lightness)
  if (a.saturation || a.vibrance) f.push(`<feColorMatrix type="saturate" color-interpolation-filters="linearRGB" values="${n(Math.max(0, 1 + (a.saturation ?? 0) / 100 + ((a.vibrance ?? 0) / 100) * 0.5))}"/>`);
  if (a.map) {
    // the gradient map: brightness, looked up in a table of the gradient, mixed back with the picture by the amount
    const k = a.map.amount / 100;
    const at = (t: number): readonly number[] => stopsAt(a.map!.stops, t);
    // (its place on the map: the luminance, in linear light, read as the value of the grey of that luminance; the table, worked in linear
    // light too, gives the gradient's colour there in linear light. The canvas places by OKLab lightness: for a grey both are its value.)
    const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const srgb = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
    const table = (ch: 0 | 1 | 2): string => Array.from({ length: 65 }, (_, i) => n(lin(at(srgb(i / 64))[ch]! / 255))).join(" ");
    f.push(
      `<feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="pre-${id}"/>` +
        `<feColorMatrix in="pre-${id}" type="matrix" color-interpolation-filters="linearRGB" values="0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0 0 0 1 0" result="y-${id}"/>` +
        `<feComponentTransfer in="y-${id}" color-interpolation-filters="linearRGB" result="map-${id}"><feFuncR type="table" tableValues="${table(0)}"/><feFuncG type="table" tableValues="${table(1)}"/><feFuncB type="table" tableValues="${table(2)}"/></feComponentTransfer>` +
        `<feComposite in="map-${id}" in2="pre-${id}" operator="arithmetic" k1="0" k2="${n(k)}" k3="${n(1 - k)}" k4="0"/>`,
    );
  }
  if (a.sharpen && a.sharpenRadius) {
    // a wider sharpening (ADR 0190): the picture plus `amount` times its difference from a blurred copy of itself (an unsharp mask)
    const amt = (a.sharpen / 100) * 1.5;
    f.push(
      `<feColorMatrix type="identity" result="sp-${id}"/><feGaussianBlur in="sp-${id}" stdDeviation="${n(sharpenRadiusPx(a.sharpenRadius) / 2)}" edgeMode="duplicate" result="sb-${id}"/>` +
        `<feComposite in="sp-${id}" in2="sb-${id}" operator="arithmetic" k1="0" k2="${n(1 + amt)}" k3="${n(-amt)}" k4="0"/>`,
    );
  } else if (a.sharpen) {
    const k = (a.sharpen / 100) * 1.5 * 0.25 * 4; // the unsharp mask of the stills: the pixel plus `amount` times its difference from its four neighbours
    const m = k / 4;
    f.push(`<feConvolveMatrix order="3" kernelMatrix="0 ${n(-m)} 0 ${n(-m)} ${n(1 + k)} ${n(-m)} 0 ${n(-m)} 0" preserveAlpha="true" edgeMode="duplicate"/>`);
  }
  if (a.grain) {
    const amt = (a.grain / 100) * 0.24;
    // (Size: a lower frequency is a coarser grain; Colour: each channel its own noise instead of one grey, ADR 0190)
    const k = (a.grainColour ?? 0) / 100;
    f.push(
      `<feTurbulence type="fractalNoise" baseFrequency="${n(0.9 / grainSizePx(a.grainSize ?? 0))}" numOctaves="1" seed="3" result="n-${id}"/>` +
        `<feColorMatrix in="n-${id}" type="matrix" values="1 0 0 0 0  ${n(1 - k)} ${n(k)} 0 0 0  ${n(1 - k)} 0 ${n(k)} 0 0  0 0 0 0 1" result="g-${id}"/>` +
        `<feComposite in="SourceGraphic" in2="g-${id}" operator="arithmetic" k1="0" k2="1" k3="${n(amt)}" k4="${n(-amt / 2)}"/>`,
    );
  }
  const tabs = (["r", "g", "b"] as const).map((ch) => channelTable([a.levels?.master, a.levels?.[ch]], [a.curves?.master, a.curves?.[ch]]));
  if (tabs.some(Boolean)) f.push(`<feComponentTransfer>${(["R", "G", "B"] as const).map((ch, k) => (tabs[k] ? `<feFunc${ch} type="table" tableValues="${tabs[k]}"/>` : "")).join("")}</feComponentTransfer>`);
}

/** Put a filter in the page's hidden SVG (made once per `key`, the oldest dropped past MAX_FILTERS) and return its id. */
function register(key: string, prefix: string, markup: (id: string) => string): string {
  const have = made.get(key);
  if (have) return have;
  if (!host) {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.setAttribute("aria-hidden", "true");
    svg.style.position = "absolute";
    host = document.createElementNS(NS, "defs");
    svg.appendChild(host);
    document.body.appendChild(svg);
  }
  const id = `${prefix}-${made.size}-${Math.abs([...key].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7))}`;
  if (made.size >= MAX_FILTERS) {
    const [oldKey, oldId] = made.entries().next().value as [string, string];
    host.querySelector(`#${oldId}`)?.remove();
    made.delete(oldKey);
  }
  host.insertAdjacentHTML("beforeend", markup(id));
  made.set(key, id);
  return id;
}

/** The CSS `filter` that grows (`dilate`) or shrinks (`erode`) what is drawn by `px` (a whole number of pixels, at least 1): the spread of a shadow. */
export function morphFilter(op: "dilate" | "erode", px: number): string {
  const r = Math.max(1, Math.round(px));
  return `url(#${register(`m|${op}|${r}`, "morph", (id) => `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feMorphology operator="${op}" radius="${r}"/></filter>`)})`;
}

/** The CSS `filter` for these adjustments: "" when there are none. */
/** `blurRef`: when given, a blur of 100 % is 2 % of it (px), as for stills; otherwise the fixed size a player uses. */
export function playingFilter(a: Adjust | undefined, blurRef?: number): string {
  if (isNeutral(a) || !a) return "";
  const key = adjustKey(a);
  let id = made.get(key);
  const needsSvg = layersOf(a).some((l) => !!(l.exposure || l.contrast || l.highlights || l.shadows || l.temperature || l.tint || l.saturation || l.vibrance || l.red || l.green || l.blue || l.sharpen || l.grain || l.map || l.levels || l.curves));
  if (needsSvg && !id) id = register(key, "adj", (i) => build(a, i));
  return [needsSvg && id ? `url(#${id})` : "", a.blur ? `blur(${(blurRef === undefined ? (a.blur / 100) * 8 : (a.blur / 100) * 0.02 * blurRef).toFixed(2)}px)` : ""].filter(Boolean).join(" ");
}
