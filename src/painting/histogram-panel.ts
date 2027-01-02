/**
 * The Histogram panel, as the original's: how many pixels of the whole painting have each value, 0 to 255, for blue, green and red, drawn
 * in their colours added together over a dark ground with a 4 × 4 grid, scaled to the 98th percentile of the busiest channel so one spike
 * does not flatten the rest. It counts about a million pixels (every nth on bigger paintings), a moment after the painting changes.
 */
import { ctxOf, type Painting } from "./engine";

export interface HistogramCtx {
  el: HTMLElement;
  painting(): Painting | null;
}
/** The four channels' 256 bins, in the original's order: blue, green, red, alpha. */
export type Bins = [Uint32Array, Uint32Array, Uint32Array, Uint32Array];

/** The bins of RGBA pixels, counting every nth so about 1M pixels are read, as the original's (1 + size / 2^20). */
export function histogramOf(px: Uint8ClampedArray, w: number, h: number): Bins {
  return histogramBands(w, h, (y0, rows) => px.subarray(y0 * w * 4, (y0 + rows) * w * 4));
}
/**
 * The same bins, the picture read a band of `band` rows at a time (`read(y0, rows)`: those rows' RGBA), so a big painting is never
 * read whole at once: the very pixels `histogramOf` counts, as each band holds its share of every nth pixel.
 */
export function histogramBands(w: number, h: number, read: (y0: number, rows: number) => Uint8ClampedArray, band = Math.max(1, Math.floor(2 ** 20 / Math.max(1, w)))): Bins {
  const bins: Bins = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  const step = 1 + ((w * h) >> 20);
  let j = step - 1; // (the next pixel counted, from the picture's first)
  for (let y0 = 0; y0 < h; y0 += band) {
    const rows = Math.min(band, h - y0), base = y0 * w, end = base + rows * w;
    if (j >= end) continue;
    const px = read(y0, rows);
    for (; j < end; j += step) {
      const i = (j - base) * 4;
      bins[0][px[i + 2]!]!++;
      bins[1][px[i + 1]!]!++;
      bins[2][px[i]!]!++;
      bins[3][px[i + 3]!]!++;
    }
  }
  return bins;
}
/** The height the graph is scaled to: the colour channels' highest 98th percentile bin (the original's nth_element at 2% of 256). */
export function histogramTop(bins: Bins): number {
  let top = 0;
  for (const b of bins.slice(0, 3)) top = Math.max(top, [...b].sort((x, y) => y - x)[Math.trunc((2 * b.length) / 100)]!);
  return top;
}
const COLOURS = ["#0000ff", "#00ff00", "#ff0000"] as const;

export function createHistogram(c: HistogramCtx): { changed(): void; draw(): void; peaks(): { fullest: number[]; counted: number } | null } {
  c.el.innerHTML = `<div class="pt-histogram"><canvas class="pt-histogram-pic" data-histogram role="img" aria-label="Histogram: how many pixels have each value, for blue, green and red"></canvas></div>`;
  const pic = c.el.querySelector<HTMLCanvasElement>("[data-histogram]")!;
  let bins: Bins | null = null, of: Painting | null = null, timer = 0;
  const count = (p: Painting): void => {
    const x = ctxOf(p.shownComp);
    bins = histogramBands(p.width, p.height, (y0, rows) => x.getImageData(0, y0, p.width, rows).data);
    of = p;
  };
  function draw(): void {
    const p = c.painting(), dpr = window.devicePixelRatio || 1, w = pic.clientWidth, h = pic.clientHeight;
    if (!w || !h) return; // (not shown: counted when it is)
    if (pic.width !== Math.round(w * dpr) || pic.height !== Math.round(h * dpr)) (pic.width = Math.round(w * dpr)), (pic.height = Math.round(h * dpr));
    const x = pic.getContext("2d")!;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.globalCompositeOperation = "source-over";
    x.clearRect(0, 0, w, h);
    if (!p) return;
    if (of !== p || !bins) count(p);
    if (!bins) return;
    // the grid, 4 × 4, then each channel's bins added on (blue, green and red together are white)
    x.strokeStyle = getComputedStyle(pic).color;
    x.lineWidth = 1;
    x.beginPath();
    for (let i = 0; i <= 4; i++) {
      const gx = Math.min(w - 0.5, Math.round((w * i) / 4) + 0.5), gy = Math.min(h - 0.5, Math.round((h * i) / 4) + 0.5);
      x.moveTo(gx, 0), x.lineTo(gx, h), x.moveTo(0, gy), x.lineTo(w, gy);
    }
    x.stroke();
    const top = histogramTop(bins);
    if (!top) return;
    // (the original's window: -1 to 256 across, 0 to the top down; a bin is a line one bin wide)
    const bw = w / 258, ky = h / top;
    x.globalCompositeOperation = "lighter";
    for (let ch = 0; ch < 3; ch++) {
      x.fillStyle = COLOURS[ch]!;
      const b = bins[ch]!;
      for (let i = 0; i < 256; i++) {
        const v = Math.min(top, b[i]!) * ky;
        if (v > 0) x.fillRect((i + 1) * bw - bw / 2, h - v, bw, v);
      }
    }
  }
  // (shown at last, or resized: drawn at its size)
  new ResizeObserver(() => draw()).observe(pic);
  return {
    draw,
    /** For the tests: each colour channel's fullest bin (blue, green, red) and how many pixels were counted. */
    peaks: () => (bins ? { fullest: bins.slice(0, 3).map((b) => b.indexOf(Math.max(...b))), counted: bins[3].reduce((a, v) => a + v, 0) } : null),
    changed() {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        of = null;
        draw();
      }, 300);
    },
  };
}
