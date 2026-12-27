/**
 * The Levels window's own settings, as the original's: Modify lightness only or Modify all channels independently (then the channel),
 * Reset channel; the input levels with the histogram (linear or logarithmic, scaled to fit or to cut long peaks; dragging it up or down
 * scales it, a double-click toggles), Auto levels and Reset; the input slider (black, gamma, white) and its numbers; the output slider
 * (black, white) and its numbers; with all channels, Auto levels and Reset for all of them. Auto levels opens its own window, whose
 * changes show at once and Cancel takes back.
 */
import { CURVE_CHANNELS, LEVELS_CH_MAX } from "./filter-adjust";
import type { FilterValues } from "./filter-kit";
import { lightnessOf } from "./lab";
import type { PaintSection, PaintSetting, SettingRowsOptions } from "./tool-options";

const CH_ALL = 0, CH_ALPHA = 4, CH_LIGHT = 7;
const HANDLE = 11, MIN_SPACE = 0.001, STEP = 0.01, SLOW_STEP = 0.001;

// ---- the histogram (the original's histogram painter) ------------------------------------------------------------------------------

/** The bins a channel's histogram shows (256 each), as the original: Lab lightness; red, green and blue together for RGB (in the order
 *  blue, green, red); one channel's own; none for hue and saturation. Fully clear pixels are not counted. */
export function levelsBins(px: ArrayLike<number>, ch: "lightness" | number): Uint32Array[] {
  const light = ch === "lightness" || ch === CH_LIGHT;
  const which = light ? [-1] : ch === CH_ALL ? [2, 1, 0] : ch >= 1 && ch <= CH_ALPHA ? [ch - 1] : [];
  const bins = which.map(() => new Uint32Array(256));
  if (!bins.length) return bins;
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    for (let k = 0; k < which.length; k++) {
      const c = which[k]!;
      // (lightness as the original's 16-bit Lab, a bin each 256 of its words)
      bins[k]![c < 0 ? Math.min(255, Math.floor(Math.max(0, Math.floor((lightnessOf(px[i]!, px[i + 1]!, px[i + 2]!) / 100) * 65535 + 0.5)) / 256)) : px[i + c]!]!++;
    }
  }
  return bins;
}

interface Shape { lin: number[]; log: number[]; highest: number; linCut: number; logCut: number }
/** A channel's shape as the original computes it: each bin's height over the highest (and its log), its 98th-percentile height (the best
 *  place to cut long peaks), then smoothed. */
export function histogramShape(bins: Uint32Array): Shape {
  const highest = Math.max(1, ...bins);
  const lin = [...bins].map((v) => v / highest), log = [...bins].map((v) => Math.log(v + 1) / Math.log(highest + 1));
  const cut = (ys: number[]): number => {
    const p = [...ys].sort((a, b) => b - a)[Math.round((1 - 0.98) * (ys.length - 1))]!;
    return Math.abs(p) < 1e-12 ? 1 : p;
  };
  const smooth = (ys: number[]): number[] => {
    const out = [...ys];
    // (each point against its neighbours as the original, on the points already smoothed to its left)
    for (let i = 0; i < out.length; i++) {
      const l = i > 0 ? out[i - 1]! : 0, c = out[i]!, r = i < out.length - 1 ? out[i + 1]! : 0;
      const lw = 0.33 * Math.exp(-((10 * Math.abs(c - l)) ** 2)), rw = 0.33 * Math.exp(-((10 * Math.abs(c - r)) ** 2));
      out[i] = l * lw + c * (1 - lw - rw) + r * rw;
    }
    return out;
  };
  return { lin: smooth(lin), log: smooth(log), highest, linCut: cut(lin), logCut: cut(log) };
}
/** The scale that cuts long peaks, as the original's: the busiest channel's 98th percentile to the top, when that is below 80%. */
export function cutPeaksScale(shapes: readonly Shape[], log: boolean): number {
  let overall = 0, fitted = 0, best = 0;
  for (const s of shapes) {
    const c = log ? s.logCut : s.linCut;
    if (c * s.highest > best * fitted) (best = c), (fitted = s.highest);
    overall = Math.max(overall, s.highest);
  }
  const at = overall ? (best * fitted) / overall : 1;
  return at < 0.8 ? 1 / at : 1;
}
const SHAPE_COLOURS = ["#0000ff", "#00ff00", "#ff0000"] as const;
function drawHistogram(c: HTMLCanvasElement, shapes: readonly Shape[], rgb: boolean, log: boolean, scale: number): void {
  const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return;
  (c.width = Math.round(w * dpr)), (c.height = Math.round(h * dpr));
  const x = c.getContext("2d")!;
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!shapes.length) {
    // (no histogram for this channel: the original's sign of none)
    const r = Math.min(w, h) * 0.3;
    x.strokeStyle = getComputedStyle(c).getPropertyValue("--pt-grid");
    x.lineWidth = Math.round(r / 8);
    x.beginPath();
    x.arc(w / 2, h / 2, r, 0, Math.PI * 2);
    x.moveTo(w / 2 + r, h / 2 - r), x.lineTo(w / 2 - r, h / 2 + r);
    x.stroke();
    return;
  }
  const overall = Math.max(...shapes.map((s) => s.highest)), maxH = h * 0.9;
  shapes.forEach((s, k) => {
    const ys = log ? s.log : s.lin, k2 = log ? Math.log(s.highest + 1) / Math.log(overall + 1) : s.highest / overall;
    const colour = rgb ? SHAPE_COLOURS[k]! : "#808080";
    x.globalCompositeOperation = rgb ? "lighter" : "source-over";
    x.beginPath();
    x.moveTo(0, h + 0.1 * maxH * scale * k2);
    x.lineTo(0, h);
    ys.forEach((y, i) => x.lineTo(((i + 0.5) / ys.length) * w, h - y * maxH * scale * k2));
    x.lineTo(w, h), x.lineTo(w, h + 0.1 * maxH * scale * k2);
    x.closePath();
    x.fillStyle = colour + "c8";
    x.strokeStyle = colour;
    x.lineWidth = 2;
    x.fill(), x.stroke();
  });
  // (the shadow along the top, on the shape only)
  const g = x.createLinearGradient(0, 0, 0, h * 0.2);
  [[0, 64], [0.25, 36], [0.5, 16], [0.75, 4], [1, 0]].forEach(([at, a]) => g.addColorStop(at!, `rgba(0,0,0,${a! / 255})`));
  x.globalCompositeOperation = "source-atop";
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = "source-over";
}

// ---- the sliders (the original's levels sliders) ------------------------------------------------------------------------------------

const LOG_HALF = Math.log(0.5);
/** Where the gamma handle stands between black and white (0 to 1), as the original maps gamma 0.1 to 10 onto it. */
export function gammaToPosition(gamma: number): number {
  if (gamma > 1) {
    const m = Math.exp(10 * LOG_HALF);
    return (Math.exp(gamma * LOG_HALF) - m) / (1 - m * 2);
  }
  const m = Math.exp(0.1 * LOG_HALF);
  return (Math.exp(gamma * LOG_HALF) + m - 1) / (m * 2 - 1);
}
/** The gamma of the handle at `t` between black and white (the inverse of `gammaToPosition`). */
export function positionToGamma(t: number): number {
  if (t < 0.5) {
    const m = Math.exp(10 * LOG_HALF);
    return Math.log(m + t - t * m * 2) / LOG_HALF;
  }
  const m = Math.exp(0.1 * LOG_HALF);
  return Math.log(1 - (m + t) + t * m * 2) / LOG_HALF;
}
const mix = (a: number[], b: number[], t: number): string => `rgb(${a.map((v, i) => Math.round(v * t + b[i]! * (1 - t))).join(",")})`;
const RGB_OF: Record<string, number[]> = { black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 255, 0], blue: [0, 0, 255] };

interface SliderState { pos: number[]; colours: number[][]; gamma?: number; selected: number; hovered: number; /** One handle for both points (Threshold's). */ single?: boolean }
function drawSlider(c: HTMLCanvasElement, s: SliderState, focused: boolean): void {
  const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return;
  (c.width = Math.round(w * dpr)), (c.height = Math.round(h * dpr));
  const x = c.getContext("2d")!, css = getComputedStyle(c);
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  const gx = Math.floor(HANDLE / 2), gw = w - HANDLE + 1, gh = h - HANDLE, half = Math.floor(gh / 2);
  const left = s.colours[0]!, right = s.colours[s.colours.length - 1]!;
  const first = s.pos[0]!, last = s.pos[s.pos.length - 1]!;
  for (let i = 0; i < gw; i++) {
    const t = i / (gw - 1);
    // the top half: left to right; the bottom half: the left colour to the black point, then (bent by gamma) to the white point
    x.fillStyle = mix(right, left, t);
    x.fillRect(gx + i, 0, 1, gh - half);
    const a = Math.round(first * (gw - 1)), b = Math.round(last * (gw - 1)) + 1;
    const u = i < a ? 0 : i >= b ? 1 : (i - a) / (b - a);
    x.fillStyle = s.single ? `rgb(${(i < a + 1 ? left : right).join(",")})` : mix(right, left, s.gamma === undefined ? u : Math.pow(u, 1 / s.gamma));
    x.fillRect(gx + i, gh - half, 1, half);
  }
  x.strokeStyle = css.getPropertyValue("--pt-grid");
  x.lineWidth = 1;
  x.strokeRect(gx + 0.5, 0.5, gw - 1, gh - 1);
  const order = s.pos.map((p, i) => ({ p, i })).sort((u, v) => (Math.abs(u.p - v.p) < 1e-12 ? u.i - v.i : u.p - v.p));
  for (const { p, i } of order) {
    if (s.single && i) continue;
    const hx = Math.round(p * (gw - 1)), top = gh, hw = Math.floor(HANDLE / 2);
    const path = new Path2D();
    path.moveTo(hx + hw + 0.5, top + 0.5), path.lineTo(hx + HANDLE - 0.5, top + hw + 0.5), path.lineTo(hx + HANDLE - 0.5, top + HANDLE - 0.5);
    path.lineTo(hx + 0.5, top + HANDLE - 0.5), path.lineTo(hx + 0.5, top + hw + 0.5), path.closePath();
    const col = s.colours[i]!;
    x.fillStyle = `rgb(${col.join(",")})`;
    x.fill(path);
    x.strokeStyle = i === s.hovered || (focused && i === s.selected) ? css.color : css.getPropertyValue("--pt-grid");
    x.stroke(path);
  }
}

// ---- auto levels (the original's) ---------------------------------------------------------------------------------------------------

/** The input black and white points (0 to 1) that clip these shares of the samples, as the original. */
export function autoInputPoints(bins: Uint32Array, shadows: number, highlights: number): [number, number] {
  const n = bins.length, total = bins.reduce((a, v) => a + v, 0) || 1;
  let black = 0, white = n - 1, acc = 0;
  for (let i = 0; i < n; i++) {
    acc += bins[i]! / total;
    if (acc > shadows) break;
    black = i;
  }
  acc = 0;
  for (let i = n - 1; i >= 0; i--) {
    acc += bins[i]! / total;
    if (acc > highlights) break;
    white = i;
  }
  if (white <= black) {
    if (black + 1 === n) (white = black), black--;
    else white = black + 1;
  }
  return [black / n, white / n];
}
function meanAndMedian(bins: Uint32Array, begin: number, end: number): [number, number] {
  const n = bins.length, b0 = Math.trunc(begin * n), b1 = Math.trunc(end * n) + 1;
  let count = 0, sum = 0;
  for (let i = b0; i < b1; i++) (count += bins[i] ?? 0), (sum += (bins[i] ?? 0) * i);
  let acc = 0, median = 0;
  for (let i = b0; i < b1; i++) {
    acc += (bins[i] ?? 0) / count;
    if (acc >= 0.5) {
      median = i / n;
      break;
    }
  }
  return [sum / (count * n), median];
}
function autoGamma(black: number, white: number, input: number, output: number): number {
  if (Math.abs(output) < 1e-12) return 0.01;
  if (Math.abs(output - 1) < 1e-12) return 10;
  return Math.min(10, Math.max(0.01, Math.log((input - black) / (white - black)) / Math.log(output)));
}
export interface AutoParams { method: "mono" | "each"; shadows: number; highlights: number; offset: number; mid: "none" | "median" | "mean"; amount: number }
export interface Levels { inBlack: number; inWhite: number; gamma: number; outBlack: number; outWhite: number }
/** One channel's levels by auto levels (the original's monochromatic contrast), its values 0 to 1; `out` the output shadows, highlights
 *  and midtones. */
export function autoLevelsOf(bins: Uint32Array, a: AutoParams, out: readonly [number, number, number]): Levels {
  const [b, w] = autoInputPoints(bins, a.shadows / 100, a.highlights / 100);
  const inBlack = Math.min(a.offset / 100, b), inWhite = Math.max(1 - a.offset / 100, w), centre = (inBlack + inWhite) / 2;
  let gamma = 1;
  if (a.mid !== "none") {
    const mm = meanAndMedian(bins, inBlack, inWhite), at = a.mid === "mean" ? mm[0] : mm[1];
    gamma = autoGamma(inBlack, inWhite, centre + (at - centre) * (a.amount / 100), out[2]);
  }
  return { inBlack, inWhite, gamma, outBlack: out[0], outWhite: out[1] };
}

// ---- the window's part --------------------------------------------------------------------------------------------------------------

export interface LevelsCtx {
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  icon(name: string): string;
  dialog(o: { className: string; testid: string; titleId: string; html: string; /** Left open beside the work (painting goes on under it); else it holds the rest until it is closed. */ free?: true }): HTMLDialogElement;
  /** The pixels the filter works on (its histogram's), or null. */
  source(): ImageData | null;
}
/** The view's own choices, kept while the window is open (as the original's buttons). */
interface View { log: boolean; scale: number; lastCh: number }
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const KEYS = ["inBlack", "gamma", "inWhite", "outBlack", "outWhite"] as const;

/** Levels' part of the window in `box`, on the run's values; `changed` after each change. */
export function mountLevels(box: HTMLElement, ctx: LevelsCtx, values: () => FilterValues, changed: () => void, view: View = { log: false, scale: 1, lastCh: 0 }): void {
  const v = values;
  const light = (): boolean => v()["mode"] === "lightness";
  const ch = (): number => (light() ? -1 : Math.max(0, Math.min(7, Math.trunc(Number(v()["mode"])) || 0)));
  const prefix = (): string => (light() ? "" : `ch${ch()}`);
  const max = (): number => (light() ? 255 : LEVELS_CH_MAX[ch()]!);
  const get = (k: (typeof KEYS)[number]): number => Number(v()[prefix() + k] ?? (k === "gamma" ? 1 : k.endsWith("White") ? max() : 0));
  const put = (k: (typeof KEYS)[number], x: number): void => void (v()[prefix() + k] = x);
  const def = (k: (typeof KEYS)[number]): number => (k === "gamma" ? 1 : k.endsWith("White") ? max() : 0);
  let cache: { src: ImageData | null; bins: Map<string, Uint32Array[]> } | null = null;
  const binsOf = (c: "lightness" | number): Uint32Array[] => {
    cache ??= { src: ctx.source(), bins: new Map() };
    const key = String(c);
    if (!cache.bins.has(key)) cache.bins.set(key, cache.src ? levelsBins(cache.src.data, c) : []);
    return cache.bins.get(key)!;
  };
  const shownBins = (): Uint32Array[] => binsOf(light() ? "lightness" : ch());
  /** The handles' colours: black to white, or to the channel's own colour for red, green and blue (as the original). */
  const ends = (): [number[], number[]] => {
    const c = ch();
    return [RGB_OF["black"]!, c >= 1 && c <= 3 ? RGB_OF[["red", "green", "blue"][c - 1]!]! : RGB_OF["white"]!];
  };
  const chOpts = CURVE_CHANNELS.map(([, name], i) => `<option value="${i}">${esc(name)}</option>`).join("");
  const btn = (attr: string, icon: string, name: string, pressed?: boolean): string =>
    `<button type="button" class="layer-btn" ${attr} aria-label="${esc(name)}" title="${esc(name)}"${pressed === undefined ? "" : ` aria-pressed="${pressed}"`}>${ctx.icon(icon)}</button>`;
  box.innerHTML = `<div class="pt-levels">
    <div class="pt-levels-line"><div class="pt-levels-btns">${btn('data-l-mode="lightness"', "contrast", "Modify lightness only", light())}${btn('data-l-mode="all"', "rainbow", "Modify all channels independently", !light())}</div>
      <select data-l-ch aria-label="Channel"${light() ? " hidden" : ""}>${chOpts}</select><span class="pt-levels-gap"></span>${btn("data-l-reset-ch", "stateReset", "Reset channel")}</div>
    <div class="pt-levels-line"><strong>Input Levels</strong><span class="pt-levels-gap"></span><div class="pt-levels-btns">${btn("data-l-lin", "activity", "Show linear histogram", !view.log)}${btn("data-l-log", "chartSpline", "Show logarithmic histogram", view.log)}</div>
      ${btn("data-l-fit", "maximize", "Scale the histogram to fit")}${btn("data-l-cut", "shrink", "Scale the histogram to cut long peaks")}${btn("data-l-auto", "wandSparkles", "Apply auto levels to this channel")}${btn("data-l-reset-in", "stateReset", "Reset input levels")}</div>
    <canvas class="pt-levels-hist" data-l-hist role="img" aria-label="Histogram of the channel"></canvas>
    <canvas class="pt-levels-slider" data-l-in tabindex="0" role="group" aria-label="Input levels: black point, gamma and white point"></canvas>
    <div data-l-in-rows></div>
    <div class="pt-levels-line"><strong>Output Levels</strong><span class="pt-levels-gap"></span>${btn("data-l-reset-out", "stateReset", "Reset output levels")}</div>
    <canvas class="pt-levels-slider" data-l-out tabindex="0" role="group" aria-label="Output levels: black point and white point"></canvas>
    <div data-l-out-rows></div>
    <div class="pt-levels-line" data-l-all${light() ? " hidden" : ""}><strong>All Channels</strong><span class="pt-levels-gap"></span>${btn("data-l-auto-all", "wandSparkles", "Apply auto levels to all the channels")}${btn("data-l-reset-all", "stateReset", "Reset all channels")}</div>
  </div>`;
  const q = <T extends HTMLElement>(s: string): T => box.querySelector<T>(s)!;
  const hist = q<HTMLCanvasElement>("[data-l-hist]"), sIn = q<HTMLCanvasElement>("[data-l-in]"), sOut = q<HTMLCanvasElement>("[data-l-out]");
  const chSel = q<HTMLSelectElement>("[data-l-ch]");
  chSel.value = String(light() ? view.lastCh : ch());
  const inState: SliderState = { pos: [0, 0.5, 1], colours: [], gamma: 1, selected: 0, hovered: -1 };
  const outState: SliderState = { pos: [0, 1], colours: [], selected: 0, hovered: -1 };
  const row = (k: (typeof KEYS)[number], label: string): PaintSetting =>
    k === "gamma"
      ? { k, t: "range", label, min: 0.001, max: 10, step: 0.01, def: 1, usual: [0.1, 3] }
      : { k, t: "range", label, min: 0, max: max(), step: 1, def: def(k), usual: [0, max()] };
  const rowsOf = (el: HTMLElement, items: () => PaintSetting[]) =>
    ctx.rows(el, {
      sections: (): PaintSection[] => [{ title: "Levels", items: items() }],
      noHeads: true,
      get: (k) => Math.round(get(k as (typeof KEYS)[number]) * (k === "gamma" ? 1000 : 1)) / (k === "gamma" ? 1000 : 1),
      set: (k, x) => {
        const key = k as (typeof KEYS)[number], n = Number(x);
        // (a black point at or past its white point goes one below it, and the white one above the black, as the original's)
        if (key === "inBlack") put(key, n >= get("inWhite") ? get("inWhite") - 1 : n);
        else if (key === "inWhite") put(key, n <= get("inBlack") ? get("inBlack") + 1 : n);
        else put(key, n);
        update();
      },
      reset: (keys) => {
        for (const s of keys) put(s.k as (typeof KEYS)[number], def(s.k as (typeof KEYS)[number]));
        update();
      },
    });
  const inRows = rowsOf(q("[data-l-in-rows]"), () => [row("inBlack", "Input black point"), row("gamma", "Input gamma"), row("inWhite", "Input white point")]);
  const outRows = rowsOf(q("[data-l-out-rows]"), () => [row("outBlack", "Output black point"), row("outWhite", "Output white point")]);
  inRows.build(), outRows.build();
  let shapes: Shape[] = [];
  const paint = (): void => {
    const m = max(), [l, r] = ends();
    inState.pos = [get("inBlack") / m, 0, get("inWhite") / m];
    inState.gamma = get("gamma");
    const g = Math.min(10, Math.max(0.1, inState.gamma));
    inState.pos[1] = inState.pos[0]! + gammaToPosition(g) * (inState.pos[2]! - inState.pos[0]!);
    inState.colours = [l, l.map((a, i) => Math.round((a + r[i]!) / 2)), r];
    outState.pos = [get("outBlack") / m, get("outWhite") / m];
    outState.colours = [l, r];
    drawSlider(sIn, inState, document.activeElement === sIn);
    drawSlider(sOut, outState, document.activeElement === sOut);
    drawHistogram(hist, shapes, !light() && ch() === CH_ALL, view.log, view.scale);
    q<HTMLButtonElement>("[data-l-auto]").disabled = !shownBins().length || (!light() && (ch() === CH_ALL || ch() > CH_ALPHA) && ch() !== CH_LIGHT);
  };
  const reshape = (): void => {
    shapes = shownBins().map(histogramShape);
  };
  /** After a change of the values: the numbers, the sliders, the preview. */
  const update = (): void => {
    inRows.sync(), outRows.sync();
    paint();
    changed();
  };
  /** The mode or channel changed: everything again (the numbers' ranges too). */
  const rebuild = (): void => {
    reshape();
    inRows.build(), outRows.build();
    chSel.hidden = light();
    q("[data-l-all]").hidden = light();
    for (const b of box.querySelectorAll<HTMLElement>("[data-l-mode]")) b.setAttribute("aria-pressed", String((b.dataset["lMode"] === "lightness") === light()));
    paint();
  };
  reshape();
  paint();
  new ResizeObserver(() => paint()).observe(hist);

  // ---- the sliders' input
  /** A slider's handle moved to `p` (0 to 1), kept as the original keeps it. */
  const moveIn = (i: number, p: number): void => {
    const m = max(), b = get("inBlack") / m, w = get("inWhite") / m;
    if (i === 1) put("gamma", positionToGamma((Math.min(w, Math.max(b, p)) - b) / (w - b)));
    else if (i === 0) put("inBlack", Math.max(0, Math.min(w - MIN_SPACE, p)) * m);
    else put("inWhite", Math.max(b + MIN_SPACE, Math.min(1, p)) * m);
    update();
  };
  const moveOut = (i: number, p: number): void => {
    put(i === 0 ? "outBlack" : "outWhite", Math.max(0, Math.min(1, p)) * max());
    update();
  };
  const closest = (s: SliderState, p: number): number => {
    const order = s.pos.map((q2, i) => ({ q: q2, i })).sort((a, b) => a.q - b.q || a.i - b.i);
    if (p <= order[0]!.q) return order[0]!.i;
    if (p >= order[order.length - 1]!.q) return order[order.length - 1]!.i;
    for (let k = 0; k < order.length - 1; k++) if (p < order[k + 1]!.q) return p <= (order[k]!.q + order[k + 1]!.q) / 2 ? order[k]!.i : order[k + 1]!.i;
    return order[order.length - 1]!.i;
  };
  const wire = (c: HTMLCanvasElement, s: SliderState, move: (i: number, p: number) => void): void => {
    const at = (e: PointerEvent): number => (e.clientX - c.getBoundingClientRect().left - Math.floor(HANDLE / 2)) / (c.clientWidth - HANDLE + 1);
    // view-state: (a handle dragged: the run's values only; the window's OK runs the filter's command)
    c.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const p = at(e), i = closest(s, p);
      s.selected = i;
      c.setPointerCapture(e.pointerId);
      if (Math.abs(s.pos[i]! - p) * (c.clientWidth - HANDLE + 1) > HANDLE) move(i, p);
      else paint();
    });
    // view-state: (the handle under the pointer lights; one held follows it)
    c.addEventListener("pointermove", (e) => {
      if (c.hasPointerCapture(e.pointerId)) return move(s.selected, at(e));
      s.hovered = closest(s, at(e));
      paint();
    });
    // view-state: (the light on a handle goes with the pointer)
    c.addEventListener("pointerleave", () => {
      s.hovered = -1;
      paint();
    });
    const step = (dir: number, e: KeyboardEvent | WheelEvent): void => {
      if (e.ctrlKey) s.selected = Math.max(0, Math.min(s.pos.length - 1, s.selected + dir)), paint();
      else move(s.selected, s.pos[s.selected]! + dir * (e.shiftKey ? SLOW_STEP : STEP));
    };
    // view-state: (the arrows move the handle picked, Ctrl+arrows pick another, Shift moves it finely: the run's values only)
    c.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      step(e.key === "ArrowLeft" ? -1 : 1, e);
    });
    // view-state: (the wheel moves the handle picked, as the arrows)
    c.addEventListener("wheel", (e) => {
      if (!e.deltaY) return;
      e.preventDefault();
      step(e.deltaY < 0 ? 1 : -1, e);
    }, { passive: false });
    // view-state: (the handle picked shows while the slider has the focus)
    c.addEventListener("focus", paint);
    // view-state: (as focus)
    c.addEventListener("blur", paint);
  };
  wire(sIn, inState, moveIn);
  wire(sOut, outState, moveOut);

  // ---- the histogram's scale: dragged up or down, a double-click between fit and cut
  let drag: { y: number; scale: number; on: boolean } | null = null;
  // view-state: (the histogram's scale, the view only)
  hist.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !shapes.length) return;
    drag = { y: e.offsetY, scale: view.scale, on: false };
    hist.setPointerCapture(e.pointerId);
  });
  // view-state: (as pointerdown)
  hist.addEventListener("pointermove", (e) => {
    if (!drag || !hist.hasPointerCapture(e.pointerId)) return;
    if (!drag.on && Math.abs(e.offsetY - drag.y) > 4) drag.on = true;
    if (drag.on) (view.scale = Math.max(1, (drag.scale * (hist.clientHeight - e.offsetY)) / (hist.clientHeight - drag.y))), paint();
  });
  // view-state: (as pointerdown)
  hist.addEventListener("dblclick", () => {
    if (!shapes.length) return;
    view.scale = Math.abs(view.scale - 1) < 1e-9 ? cutPeaksScale(shapes, view.log) : 1;
    paint();
  });

  // ---- the buttons
  const resetKeys = (keys: readonly (typeof KEYS)[number][], all = false): void => {
    const prefixes = all ? CURVE_CHANNELS.map((_c, i) => `ch${i}`) : [prefix()];
    for (const pf of prefixes) {
      const m = pf ? LEVELS_CH_MAX[Number(pf.slice(2))]! : 255;
      for (const k of keys) v()[pf + k] = k === "gamma" ? 1 : k.endsWith("White") ? m : 0;
    }
    update();
  };
  // view-state: (the mode, the channel and the histogram's look; the resets and auto levels change the run's values only: OK runs the filter)
  box.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!t || !box.contains(t)) return;
    const mode = t.dataset["lMode"];
    if (mode) {
      if (!light()) view.lastCh = ch();
      v()["mode"] = mode === "lightness" ? "lightness" : String(view.lastCh);
      chSel.value = String(view.lastCh);
      rebuild();
      changed();
    } else if (t.matches("[data-l-lin], [data-l-log]")) {
      view.log = t.matches("[data-l-log]");
      q("[data-l-lin]").setAttribute("aria-pressed", String(!view.log));
      q("[data-l-log]").setAttribute("aria-pressed", String(view.log));
      paint();
    } else if (t.matches("[data-l-fit]")) (view.scale = 1), paint();
    else if (t.matches("[data-l-cut]")) (view.scale = cutPeaksScale(shapes, view.log)), paint();
    else if (t.matches("[data-l-reset-ch]")) resetKeys(KEYS);
    else if (t.matches("[data-l-reset-in]")) resetKeys(["inBlack", "gamma", "inWhite"]);
    else if (t.matches("[data-l-reset-out]")) resetKeys(["outBlack", "outWhite"]);
    else if (t.matches("[data-l-reset-all]")) resetKeys(KEYS, true);
    else if (t.matches("[data-l-auto]")) openAuto(false);
    else if (t.matches("[data-l-auto-all]")) openAuto(true);
  });
  // view-state: (the channel shown: its levels, as the original's list)
  chSel.addEventListener("change", () => {
    view.lastCh = Number(chSel.value);
    v()["mode"] = chSel.value;
    rebuild();
  });

  /** The Auto Levels window, on this channel or on all of them: each change shows at once, Cancel puts the levels back. */
  const openAuto = (all: boolean): void => {
    const was = { ...v() };
    const lightCh = light() || ch() === CH_LIGHT;
    const a: Record<string, number | string> = {
      method: "mono", shadows: 0.1, highlights: 0.1, offset: lightCh && !all ? 10 : 100, mid: lightCh && !all ? "median" : "none", amount: lightCh && !all ? 25 : 50,
      dark: "#000000", bright: "#ffffff", midColour: "#808080",
    };
    let midTouched = false;
    const dlg = ctx.dialog({
      className: "confirm pt-selop-dlg",
      testid: "painting-auto-levels",
      titleId: "pt-auto-levels-title",
      html: `<h2 id="pt-auto-levels-title">Auto Levels</h2><div data-a-rows></div>
        <div class="confirm-actions"><button type="button" value="cancel" data-a-cancel>Cancel</button><button type="button" class="is-primary" value="ok" data-a-ok>OK</button></div>`,
    });
    box.inert = true;
    const sections = (): PaintSection[] => [
      {
        title: "Shadows and Highlights",
        items: [
          { k: "method", t: "choice", label: "Method", opts: [["mono", "Adjust monochromatic contrast"], ["each", "Adjust per channel contrast"]], def: "mono", dropdown: true },
          { k: "shadows", t: "range", label: "Shadows clipping", min: 0, max: 10, step: 0.1, def: 0.1, usual: [0, 10] },
          { k: "highlights", t: "range", label: "Highlights clipping", min: 0, max: 10, step: 0.1, def: 0.1, usual: [0, 10] },
          { k: "offset", t: "range", label: "Maximum offset", min: 0, max: 100, step: 1, def: 100, usual: [0, 100] },
          { k: "dark", t: "colour", label: "Shadows colour", def: "#000000" },
          { k: "bright", t: "colour", label: "Highlights colour", def: "#ffffff" },
        ],
      },
      {
        title: "Midtones",
        items: [
          { k: "mid", t: "choice", label: "Midtones method", opts: [["none", "Don't adjust the midtones"], ["median", "Use the median to adjust the midtones"], ["mean", "Use the mean value to adjust the midtones"]], def: "none", dropdown: true },
          { k: "midColour", t: "colour", label: "Midtones colour", def: "#808080" },
          { k: "amount", t: "range", label: "Amount", min: 0, max: 100, step: 1, def: 50, usual: [0, 100] },
        ],
      },
    ];
    const hex = (s: string): number[] => [1, 3, 5].map((i) => parseInt(String(s).slice(i, i + 2), 16) || 0);
    const apply = (): void => {
      const p: AutoParams = { method: a["method"] as AutoParams["method"], shadows: Number(a["shadows"]), highlights: Number(a["highlights"]), offset: Number(a["offset"]), mid: a["mid"] as AutoParams["mid"], amount: Number(a["amount"]) };
      const set = (pf: string, m: number, l: Levels): void => {
        v()[pf + "inBlack"] = l.inBlack * m, v()[pf + "inWhite"] = l.inWhite * m, v()[pf + "gamma"] = l.gamma;
        v()[pf + "outBlack"] = l.outBlack * m, v()[pf + "outWhite"] = l.outWhite * m;
      };
      if (!all) {
        // (one channel: the colours as greys, the untouched midtone at exactly half, as the original)
        const grey = (s: string): number => lightnessOf(...(hex(s) as [number, number, number])) / 100;
        const out: [number, number, number] = [grey(String(a["dark"])), grey(String(a["bright"])), midTouched ? grey(String(a["midColour"])) : 0.5];
        set(prefix(), max(), autoLevelsOf(shownBins()[0]!, { ...p, method: "mono" }, out));
      } else {
        // (each of red, green and blue on its own histogram, its own part of the colours; monochromatic: one black and white point for all)
        const bins = binsOf(CH_ALL), d = hex(String(a["dark"])), b = hex(String(a["bright"])), mc = hex(String(a["midColour"]));
        const each = [0, 1, 2].map((k) => autoLevelsOf(bins[2 - k]!, p, [d[k]! / 255, b[k]! / 255, midTouched ? mc[k]! / 255 : 0.5]));
        if (p.method === "mono") {
          const lo = Math.min(...each.map((l) => l.inBlack)), hi = Math.max(...each.map((l) => l.inWhite));
          for (const l of each) (l.inBlack = lo), (l.inWhite = hi);
        }
        each.forEach((l, k) => set(`ch${k + 1}`, 255, l));
      }
      update();
    };
    const rows = ctx.rows(dlg.querySelector<HTMLElement>("[data-a-rows]")!, {
      sections,
      get: (k) => a[k] ?? 0,
      set: (k, x) => {
        a[k] = typeof x === "boolean" ? String(x) : x;
        if (k === "midColour") midTouched = true;
        apply();
      },
      reset: (keys) => {
        for (const s of keys) a[s.k] = s.def as number | string;
        rows.build();
        apply();
      },
      // (one channel: monochromatic contrast only, as the original locks it)
      bound: (r, s) => {
        if (!all && s.k === "method") for (const c of r.querySelectorAll<HTMLSelectElement | HTMLButtonElement>("select, button")) c.disabled = true;
      },
    });
    rows.build();
    apply();
    const close = (keep: boolean): void => {
      if (!keep) {
        for (const k of Object.keys(v())) if (!(k in was)) delete v()[k];
        Object.assign(v(), was);
        update();
      }
      box.inert = false;
      dlg.close();
    };
    // commands: (the run's values only; the Levels window's OK runs the filter's command)
    dlg.addEventListener("click", (e) => {
      const el = e.target as HTMLElement;
      if (el.closest("[data-a-cancel]")) close(false);
      else if (el.closest("[data-a-ok]")) close(true);
    });
    // commands: (as the buttons: Escape cancels)
    dlg.addEventListener("cancel", (e) => {
      e.preventDefault();
      close(false);
    });
  };
}

/**
 * Threshold's part of its window, as the original's: Logarithmic, the lightness histogram (grey lines, to 80% of its height), and the
 * slider whose one handle is the level (black below it, white above). `changed` after the level moves; the returned function draws it
 * again after the level was typed.
 */
export function mountThreshold(box: HTMLElement, ctx: Pick<LevelsCtx, "source">, values: () => FilterValues, changed: () => void): () => void {
  box.innerHTML = `<div class="pt-levels">
    <label><input type="checkbox" data-t-log>Logarithmic</label>
    <canvas class="pt-levels-hist" data-t-hist role="img" aria-label="Histogram of the lightness"></canvas>
    <canvas class="pt-levels-slider" data-t-slider tabindex="0" role="slider" aria-label="Threshold" aria-valuemin="0" aria-valuemax="255"></canvas>
  </div>`;
  const hist = box.querySelector<HTMLCanvasElement>("[data-t-hist]")!, sl = box.querySelector<HTMLCanvasElement>("[data-t-slider]")!;
  const logBox = box.querySelector<HTMLInputElement>("[data-t-log]")!;
  const src = ctx.source(), bins = src ? levelsBins(src.data, "lightness")[0]! : null;
  const st: SliderState = { pos: [0.5, 0.5], colours: [RGB_OF["black"]!, RGB_OF["white"]!], selected: 0, hovered: -1, single: true };
  const level = (): number => Number(values()["threshold"] ?? 128);
  const paint = (): void => {
    st.pos = [level() / 255, level() / 255];
    sl.setAttribute("aria-valuenow", String(level()));
    drawSlider(sl, st, document.activeElement === sl);
    const dpr = window.devicePixelRatio || 1, w = hist.clientWidth, h = hist.clientHeight;
    if (!w || !h || !bins) return;
    (hist.width = Math.round(w * dpr)), (hist.height = Math.round(h * dpr));
    const x = hist.getContext("2d")!;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    // (nearest bin per column, as the original)
    const top = Math.max(...bins), log = logBox.checked, f = (h - h / 5) / (log ? Math.log(top) : top);
    x.fillStyle = "#808080";
    for (let i = 0; i < w; i++) {
      const v = bins[Math.round((i / w) * 255)]!;
      if (v) x.fillRect(i, h - 1 - (log ? Math.log(v) : v) * f, 1, (log ? Math.log(v) : v) * f + 1);
    }
  };
  const set = (p: number): void => {
    const n = Math.round(Math.max(0, Math.min(1, p)) * 255);
    if (n === level()) return;
    values()["threshold"] = n;
    paint();
    changed();
  };
  const at = (e: PointerEvent): number => (e.clientX - sl.getBoundingClientRect().left - Math.floor(HANDLE / 2)) / (sl.clientWidth - HANDLE + 1);
  // view-state: (the level dragged: the run's value only; the window's OK runs the filter's command)
  sl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    sl.setPointerCapture(e.pointerId);
    set(at(e));
  });
  // view-state: (as pointerdown)
  sl.addEventListener("pointermove", (e) => {
    if (sl.hasPointerCapture(e.pointerId)) set(at(e));
  });
  // view-state: (the arrows move the level, Shift finely: the run's value only)
  sl.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const d = (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? SLOW_STEP : STEP);
    set(level() / 255 + d);
  });
  // view-state: (the histogram linear or logarithmic: the view only)
  logBox.addEventListener("change", paint);
  new ResizeObserver(() => paint()).observe(hist);
  paint();
  return paint;
}
