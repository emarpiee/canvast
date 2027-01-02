/**
 * The Overview panel, as the original's: the whole painting small, fitted to the panel, with the view's outline over it; a press outside
 * the outline brings the view there, a drag moves it, the wheel zooms in and out a level. Under it the view's zoom and angle and the
 * Mirror button, and a pin: unpinned, they show only while the pointer is over the panel (the original's Pin navigation controls).
 * The small picture is drawn again a moment after the painting changes, not at each dab.
 */
import type { Painting } from "./engine";
import type { PaintingAction } from "./actions";
import type { SettingRowsOptions } from "./tool-options";

type Pt = [number, number];
export interface OverviewCtx {
  el: HTMLElement;
  bar: HTMLElement;
  painting(): Painting | null;
  /** Painting px → the stage's CSS px, and the stage's size. */
  matrix(): DOMMatrix;
  stage(): { width: number; height: number };
  pose(): { zoom: number; angle: number; mirror: boolean };
  /** The view moved by painting px (a drag), or its middle put at a point. */
  panBy(dx: number, dy: number): void;
  centre(at: Pt): void;
  run(a: PaintingAction, o?: Record<string, unknown>): void;
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  icon(name: string): string;
  pinned(): boolean;
  zoomLimits(): [number, number];
}

export function createOverview(c: OverviewCtx): { draw(): void; changed(): void } {
  c.el.innerHTML = `<div class="pt-overview" data-overview><canvas class="pt-overview-pic" data-overview-pic role="img" aria-label="The whole painting and the view's outline: press or drag to move the view, the wheel zooms"></canvas></div><div class="pt-overview-rows" data-overview-rows role="group" aria-label="View"></div>`;
  const box = c.el.querySelector<HTMLElement>("[data-overview]")!, pic = c.el.querySelector<HTMLCanvasElement>("[data-overview-pic]")!, rowsEl = c.el.querySelector<HTMLElement>("[data-overview-rows]")!;
  /** The small picture, made again a moment after a change. */
  let small: HTMLCanvasElement | null = null, smallOf: Painting | null = null, timer = 0;
  let drag: { last: Pt; pointer: number } | null = null, hover = false;

  /** The painting fitted in the panel: its scale and top left, as the original's preview. */
  const fitOf = (p: Painting, w = pic.clientWidth, h = pic.clientHeight): { k: number; x: number; y: number } => {
    const k = Math.min(w / p.width, h / p.height);
    return { k, x: (w - p.width * k) / 2, y: (h - p.height * k) / 2 };
  };
  const toPainting = (e: { clientX: number; clientY: number }, p: Painting): Pt => {
    // (fitted in the box as measured, the same box the press is read in: its whole-pixel size can be a fraction off)
    const r = pic.getBoundingClientRect(), f = fitOf(p, r.width, r.height);
    return [(e.clientX - r.left - f.x) / f.k, (e.clientY - r.top - f.y) / f.k];
  };
  /** The view's outline in painting px: the stage's corners through the view. */
  const outline = (): Pt[] => {
    const s = c.stage(), inv = c.matrix().inverse();
    return [[0, 0], [s.width, 0], [s.width, s.height], [0, s.height]].map(([a, b]) => {
      const q = inv.transformPoint(new DOMPoint(a, b));
      return [q.x, q.y] as Pt;
    });
  };
  const inside = (q: Pt, poly: Pt[]): boolean => {
    let on = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
      if (yi > q[1] !== yj > q[1] && q[0] < ((xj - xi) * (q[1] - yi)) / (yj - yi) + xi) on = !on;
    }
    return on;
  };

  function remake(p: Painting): void {
    const dpr = window.devicePixelRatio || 1, f = fitOf(p), w = Math.max(1, Math.round(p.width * f.k * dpr)), h = Math.max(1, Math.round(p.height * f.k * dpr));
    small = small ?? document.createElement("canvas");
    small.width = w;
    small.height = h;
    const x = small.getContext("2d")!;
    // (a painting shown bigger than it is keeps its pixels sharp, as the original's pixel art preview)
    x.imageSmoothingEnabled = f.k < 1;
    x.imageSmoothingQuality = "high";
    x.drawImage(p.shownComp, 0, 0, w, h);
    smallOf = p;
  }
  function draw(): void {
    const p = c.painting();
    const shown = !!p && (c.pinned() || hover);
    rowsEl.hidden = !shown && !!p;
    c.bar.classList.toggle("is-tucked", !shown && !!p);
    const dpr = window.devicePixelRatio || 1, w = pic.clientWidth, h = pic.clientHeight;
    if (!w || !h) return;
    if (pic.width !== Math.round(w * dpr) || pic.height !== Math.round(h * dpr)) (pic.width = Math.round(w * dpr)), (pic.height = Math.round(h * dpr)), (smallOf = null);
    const x = pic.getContext("2d")!;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    if (!p) return;
    if (!built) (built = true), rows.build();
    if (smallOf !== p) remake(p);
    const f = fitOf(p);
    x.imageSmoothingEnabled = f.k < 1;
    if (small) x.drawImage(small, f.x, f.y, p.width * f.k, p.height * f.k);
    // the view's outline, in the panel's accent colour
    x.strokeStyle = getComputedStyle(pic).color;
    x.lineWidth = 1;
    x.beginPath();
    outline().forEach(([a, b], i) => (i ? x.lineTo(f.x + a * f.k, f.y + b * f.k) : x.moveTo(f.x + a * f.k, f.y + b * f.k)));
    x.closePath();
    x.stroke();
    if (built) rows.sync();
  }

  // view-state: (a press outside the outline brings the view there; a drag moves it)
  pic.addEventListener("pointerdown", (e) => {
    const p = c.painting();
    if (!p || e.button !== 0) return;
    pic.setPointerCapture(e.pointerId);
    const q = toPainting(e, p);
    if (!inside(q, outline())) c.centre(q);
    drag = { last: toPainting(e, p), pointer: e.pointerId };
  });
  // view-state: (the view follows the drag)
  pic.addEventListener("pointermove", (e) => {
    const p = c.painting();
    if (!p || !drag || drag.pointer !== e.pointerId) return;
    const q = toPainting(e, p);
    c.panBy(q[0] - drag.last[0], q[1] - drag.last[1]);
    drag.last = q;
  });
  // view-state: (let go)
  pic.addEventListener("pointerup", () => void (drag = null));
  // view-state: (the pointer lost)
  pic.addEventListener("pointercancel", () => void (drag = null));
  // commands: painting.zoomIn, painting.zoomOut (the wheel over the small picture, a level at a time)
  pic.addEventListener("wheel", (e) => {
    if (!c.painting()) return;
    e.preventDefault();
    c.run(e.deltaY < 0 ? "zoomIn" : "zoomOut");
  }, { passive: false });
  // (the panel and its bar of buttons count as one: the pointer over either shows the controls)
  const over = new Set<Element>();
  for (const el of [c.el, c.bar]) {
    // view-state: (unpinned: the controls show while the pointer is over the panel)
    el.addEventListener("pointerenter", () => void (over.add(el), (hover = true), draw()));
    // view-state: (and go when it leaves)
    el.addEventListener("pointerleave", () => void (over.delete(el), setTimeout(() => void ((hover = over.size > 0), draw()))));
  }
  new ResizeObserver(() => draw()).observe(box);

  // the zoom and the angle, in the app's own rows
  const rows = c.rows(rowsEl, {
    sections: () => {
      const [lo, hi] = c.zoomLimits();
      return [{ title: "", items: [
        { k: "zoom", t: "range", label: "Zoom", min: Math.round(lo * 100), max: Math.round(hi * 100), step: 1, def: 100, usual: [Math.round(lo * 100), Math.min(Math.round(hi * 100), 1600)], exp: 3, tip: "The view's zoom, %" },
        { k: "angle", t: "range", label: "Angle", min: -360, max: 360, step: 0.01, def: 0, usual: [-180, 180], tip: "The view's turn, degrees clockwise" },
      ] }];
    },
    get: (k) => {
      const v = c.pose();
      if (k === "zoom") return Math.round(v.zoom * 100);
      const a = ((v.angle % 360) + 360) % 360;
      return Math.round((a > 180 ? a - 360 : a) * 100) / 100;
    },
    // commands: painting.viewZoom, painting.viewAngle (the panel's rows)
    set: (k, v) => c.run(k === "zoom" ? "viewZoom" : "viewAngle", k === "zoom" ? { percent: Number(v) } : { degrees: Number(v) }),
    reset: (keys) => keys.forEach((s) => c.run(s.k === "zoom" ? "viewZoom" : "viewAngle", s.k === "zoom" ? { percent: 100 } : { degrees: 0 })),
    noHeads: true,
  });
  // (built at the first draw: the view's zoom limits are known only once the view is made)
  let built = false;
  const barHtml = (): string => {
    const m = c.pose().mirror, pin = c.pinned();
    return `<button type="button" class="pt-btn" data-overview-mirror aria-pressed="${m}" aria-label="Mirror view" title="Mirror view (M)">${c.icon("mirrorView")}</button><button type="button" class="pt-btn" data-overview-pin aria-pressed="${pin}" aria-label="Pin navigation controls" title="Pin navigation controls">${c.icon("pin")}</button>`;
  };
  c.bar.innerHTML = barHtml();
  // commands: painting.mirror, painting.overview (the Mirror and pin buttons)
  c.bar.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-overview-mirror]")) c.run("mirror");
    if (t.closest("[data-overview-pin]")) c.run("overview", { pin: !c.pinned() });
  });

  return {
    draw() {
      const b = c.bar.querySelector("[data-overview-mirror]"), pin = c.bar.querySelector("[data-overview-pin]");
      b?.setAttribute("aria-pressed", String(c.pose().mirror));
      pin?.setAttribute("aria-pressed", String(c.pinned()));
      draw();
    },
    changed() {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        smallOf = null;
        draw();
      }, 300);
    },
  };
}
