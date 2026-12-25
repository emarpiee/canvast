/**
 * The grid, the guides and the rulers on the view, as the original's decorations: the grid's lines inside the painting, the guides across
 * the whole view, the pixel grid from 2400 %; rulers along the top and the left (in painting px) that a guide is dragged out of, the top
 * one making a guide across, the left one a guide down; a guide taken hold of within 16 screen px (shown, not locked) in any tool and
 * moved, snapping as a point does and back to where it was, a let go outside the painting removing it. Each change of the guides' places
 * is one undo step, by its command.
 */
import type { Painting } from "./engine";
import { GUIDE_REACH_PX, SNAP_PX, stageMid, dashOf, gridLines, guideAt, snapPoint, type GridLook, type GuidesLook, type Pt, type SnapConfig } from "./guides";

export interface GuidesViewCtx {
  stage: HTMLElement;
  painting(): Painting | null;
  /** Painting px → the stage's CSS px. */
  matrix(): DOMMatrix;
  pose(): { cx: number; cy: number; zoom: number; mirror: boolean };
  /** `pixelFrom`: the zoom (1 is 100 %) from which the pixel grid shows; `pixelColour` its colour (drawn at half opacity). */
  look(): { grid: GridLook; guides: GuidesLook; snap: SnapConfig; rulers: boolean; track: boolean; pixelGrid: boolean; pixelFrom: number; pixelColour: string };
  /** The guides' places kept, as one undo step (their command); `show`: Show guides turned on with it. */
  commit(h: number[], v: number[], show: boolean): void;
  redrawOver(): void;
  say(text: string): void;
  placeCursor(): void;
}

export function createGuidesView(c: GuidesViewCtx): {
  draw(ox: CanvasRenderingContext2D, dpr: number): void;
  /** A press on the painting: true when it took hold of a guide. */
  press(e: PointerEvent): boolean;
  move(e: PointerEvent): boolean;
  up(e: PointerEvent): boolean;
  cancel(): void;
  /** The cursor over a guide (null: none). */
  cursor(): string | null;
  /** The rulers drawn again (their size, the view, where the pointer is). */
  rulers(pointer: { x: number; y: number } | null): void;
  /** A point as a tool that snaps takes it (Shift: as it is). */
  snap(p: Pt, shift: boolean): Pt;
} {
  const top = document.createElement("canvas"), left = document.createElement("canvas"), corner = document.createElement("div");
  top.className = "pt-ruler pt-ruler-top";
  left.className = "pt-ruler pt-ruler-left";
  corner.className = "pt-ruler-corner";
  for (const [el, label] of [[top, "Ruler across the top: drag a guide out of it"], [left, "Ruler down the left: drag a guide out of it"]] as const) {
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", label);
  }
  top.dataset["testid"] = "painting-ruler-top";
  left.dataset["testid"] = "painting-ruler-left";
  top.hidden = left.hidden = corner.hidden = true;
  c.stage.append(top, left, corner);

  /** A guide being moved: which, where it began, where the press began. */
  let drag: { dir: "h" | "v"; i: number; start: number; from: Pt; before: { h: number[]; v: number[] }; made: boolean; pointer: number } | null = null;
  let hover: "h" | "v" | null = null;

  const toPainting = (e: { clientX: number; clientY: number }): Pt => {
    const r = c.stage.getBoundingClientRect(), q = c.matrix().inverse().transformPoint(new DOMPoint(e.clientX - r.left, e.clientY - r.top));
    // (as the original's: the pointer's place taken to the pixel it is on)
    return [Math.round(q.x), Math.round(q.y)];
  };
  const sources = (p: Painting, extra?: { across: number[]; down: number[] }) => ({ grid: p.grid, guides: p.guides, snap: c.look().snap, width: p.width, height: p.height, reach: SNAP_PX / c.pose().zoom, ...(extra ? { extra } : {}) });
  const grabbable = (p: Painting): boolean => p.guides.show && !p.guides.lock && p.guides.h.length + p.guides.v.length > 0;

  function begin(p: Painting, dir: "h" | "v", i: number, at: Pt, made: boolean, pointer: number, before: { h: number[]; v: number[] }): void {
    drag = { dir, i, start: (dir === "h" ? p.guides.h : p.guides.v)[i]!, from: at, before, made, pointer };
  }
  function moveTo(e: PointerEvent): void {
    const p = c.painting();
    if (!p || !drag) return;
    const at = toPainting(e);
    // (it snaps as a point does, and back to the line it began on when it was taken hold of)
    const back = drag.made ? undefined : drag.dir === "h" ? { across: [drag.start], down: [] } : { across: [], down: [drag.start] };
    const off: Pt = drag.dir === "h" ? [0, drag.start - drag.from[1]] : [drag.start - drag.from[0], 0];
    const s = snapPoint([at[0] + off[0], at[1] + off[1]], sources(p, back), e.shiftKey);
    const list = drag.dir === "h" ? p.guides.h : p.guides.v;
    list[drag.i] = drag.dir === "h" ? s[1] : s[0];
    c.say(drag.dir === "h" ? `Y: ${at[1]} px` : `X: ${at[0]} px`);
    c.redrawOver();
  }
  function end(e: PointerEvent | null): void {
    const p = c.painting(), d = drag;
    drag = null;
    if (!p || !d) return;
    const list = d.dir === "h" ? p.guides.h : p.guides.v;
    // (let go outside the painting: the guide is removed)
    if (e) {
      const at = toPainting(e);
      if (at[0] < 0 || at[1] < 0 || at[0] > p.width || at[1] > p.height) list.splice(d.i, 1);
    }
    const h = [...p.guides.h], v = [...p.guides.v];
    // (the places as they were until the command keeps them, so its step goes from there)
    p.guides.h = d.before.h;
    p.guides.v = d.before.v;
    if (h.join() !== d.before.h.join() || v.join() !== d.before.v.join() || (d.made && !p.guides.show)) c.commit(h, v, d.made);
    c.redrawOver();
    c.placeCursor();
  }

  // ---- the rulers
  const rulerPress = (dir: "h" | "v") => (e: PointerEvent): void => {
    const p = c.painting();
    if (!p || e.button !== 0 || p.guides.lock) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    // (a new guide where the pointer is, and Show guides on, as the original's; it follows the pointer until let go)
    const before = { h: [...p.guides.h], v: [...p.guides.v] }, at = toPainting(e);
    p.guides.show = true;
    (dir === "h" ? p.guides.h : p.guides.v).push(dir === "h" ? at[1] : at[0]);
    begin(p, dir, (dir === "h" ? p.guides.h : p.guides.v).length - 1, at, true, e.pointerId, before);
    c.redrawOver();
  };
  // commands: painting.guides (a guide dragged out of the top ruler: one across)
  top.addEventListener("pointerdown", rulerPress("h"));
  // commands: painting.guides (a guide dragged out of the left ruler: one down)
  left.addEventListener("pointerdown", rulerPress("v"));
  for (const el of [top, left]) {
    // view-state: (the new guide follows the pointer)
    el.addEventListener("pointermove", (e) => void (drag?.pointer === e.pointerId && moveTo(e)));
    // commands: painting.guides (let go: kept, or removed outside the painting)
    el.addEventListener("pointerup", (e) => void (drag?.pointer === e.pointerId && end(e)));
    // commands: painting.guides (the pointer lost: kept where it was)
    el.addEventListener("pointercancel", (e) => void (drag?.pointer === e.pointerId && end(null)));
  }

  function drawRuler(el: HTMLCanvasElement, across: boolean, pointer: { x: number; y: number } | null, dpr: number): void {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) (el.width = Math.round(w * dpr)), (el.height = Math.round(h * dpr));
    const x = el.getContext("2d")!, cs = getComputedStyle(el), r = c.stage.getBoundingClientRect(), pose = c.pose();
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    x.strokeStyle = x.fillStyle = cs.color;
    x.font = `${cs.fontSize} ${cs.fontFamily}`;
    x.lineWidth = 1;
    // (painting px along it from the view as it is, unturned: across the top, x; down the left, y)
    const k = pose.zoom * (across && pose.mirror ? -1 : 1), mid = stageMid(r, dpr)[across ? 0 : 1], c0 = across ? pose.cx : pose.cy, off = across ? el.offsetLeft : el.offsetTop;
    const toScreen = (v: number): number => mid + (v - c0) * k - off, fromScreen = (s: number): number => (s + off - mid) / k + c0;
    const len = across ? w : h, thick = across ? h : w;
    let step = 1;
    for (const m of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]) if ((step = m) * pose.zoom >= 50) break;
    const minor = step / (step * pose.zoom >= 100 ? 10 : step >= 5 ? 5 : 2);
    const a = Math.min(fromScreen(0), fromScreen(len)), b = Math.max(fromScreen(0), fromScreen(len));
    x.beginPath();
    for (let v = Math.floor(a / minor) * minor, n = 0; v <= b && n < 2000; v += minor, n++) {
      const s = Math.round(toScreen(v)) + 0.5, major = Math.abs(v / step - Math.round(v / step)) < 1e-6, t = major ? thick : thick / 3;
      if (across) x.moveTo(s, thick), x.lineTo(s, thick - t);
      else x.moveTo(thick, s), x.lineTo(thick - t, s);
      if (!major) continue;
      const text = String(Math.round(v));
      if (across) x.fillText(text, s + 3, thick / 2);
      else {
        x.save();
        x.translate(thick / 2, s + 3);
        x.rotate(-Math.PI / 2);
        x.textAlign = "right";
        x.fillText(text, 0, 0);
        x.restore();
      }
    }
    x.stroke();
    // (Rulers Track Pointer: where the pointer is, on each ruler)
    if (pointer && c.look().track) {
      const s = Math.round(across ? pointer.x - off : pointer.y - off) + 0.5;
      x.beginPath();
      if (across) x.moveTo(s, 0), x.lineTo(s, thick);
      else x.moveTo(0, s), x.lineTo(thick, s);
      x.stroke();
    }
  }

  return {
    draw(ox, dpr) {
      const p = c.painting();
      if (!p) return;
      const look = c.look(), m = c.matrix(), z = c.pose().zoom, r = c.stage.getBoundingClientRect();
      ox.save();
      ox.setTransform(new DOMMatrix().scale(dpr, dpr).multiply(m));
      ox.lineWidth = 1 / z;
      // (the pixel grid, from the zoom Settings › Painting › Display says (2400 % at first): a line between every two pixels, in its colour at half opacity)
      if (look.pixelGrid && z >= look.pixelFrom) {
        const inv = m.inverse(), pts = [[0, 0], [r.width, 0], [0, r.height], [r.width, r.height]].map(([a, b]) => inv.transformPoint(new DOMPoint(a, b)));
        const x0 = Math.max(0, Math.floor(Math.min(...pts.map((q) => q.x)))), x1 = Math.min(p.width, Math.ceil(Math.max(...pts.map((q) => q.x))));
        const y0 = Math.max(0, Math.floor(Math.min(...pts.map((q) => q.y)))), y1 = Math.min(p.height, Math.ceil(Math.max(...pts.map((q) => q.y))));
        ox.strokeStyle = look.pixelColour;
        ox.globalAlpha = 0.5;
        ox.beginPath();
        for (let x = x0; x <= x1; x++) ox.moveTo(x, y0), ox.lineTo(x, y1);
        for (let y = y0; y <= y1; y++) ox.moveTo(x0, y), ox.lineTo(x1, y);
        ox.stroke();
        ox.globalAlpha = 1;
      }
      // (the grid, inside the painting, in its look's colours and lines)
      if (p.grid.show) {
        const inv = m.inverse(), pts = [[0, 0], [r.width, 0], [0, r.height], [r.width, r.height]].map(([a, b]) => inv.transformPoint(new DOMPoint(a, b)));
        const box = { x0: Math.min(...pts.map((q) => q.x)), y0: Math.min(...pts.map((q) => q.y)), x1: Math.max(...pts.map((q) => q.x)), y1: Math.max(...pts.map((q) => q.y)) };
        const lines = gridLines(p.grid, p.width, p.height, z, box);
        ox.save();
        ox.beginPath();
        ox.rect(0, 0, p.width, p.height);
        ox.clip();
        for (const kind of ["sub", "main", "vertical"] as const) {
          const l = look.grid[kind];
          if (l.type === "none") continue;
          ox.strokeStyle = l.colour;
          ox.setLineDash(dashOf(l.type).map((d) => d / z));
          ox.beginPath();
          for (const g of lines) if (g.kind === kind) ox.moveTo(g.a[0], g.a[1]), ox.lineTo(g.b[0], g.b[1]);
          ox.stroke();
        }
        ox.restore();
      }
      // (the guides, across the whole view)
      if (p.guides.show && p.guides.h.length + p.guides.v.length) {
        const inv = m.inverse(), pts = [[0, 0], [r.width, 0], [0, r.height], [r.width, r.height]].map(([a, b]) => inv.transformPoint(new DOMPoint(a, b)));
        const lo = Math.min(...pts.flatMap((q) => [q.x, q.y])), hi = Math.max(...pts.flatMap((q) => [q.x, q.y]));
        ox.strokeStyle = look.guides.colour;
        ox.setLineDash(dashOf(look.guides.type, true).map((d) => d / z));
        ox.beginPath();
        for (const y of p.guides.h) ox.moveTo(lo, y), ox.lineTo(hi, y);
        for (const x of p.guides.v) ox.moveTo(x, lo), ox.lineTo(x, hi);
        ox.stroke();
      }
      ox.restore();
    },
    press(e) {
      const p = c.painting();
      if (!p || e.button !== 0 || !grabbable(p)) return false;
      const at = toPainting(e), g = guideAt(p.guides, at, GUIDE_REACH_PX / c.pose().zoom);
      if (!g) return false;
      begin(p, g.dir, g.i, at, false, e.pointerId, { h: [...p.guides.h], v: [...p.guides.v] });
      return true;
    },
    move(e) {
      const p = c.painting();
      if (drag && drag.pointer === e.pointerId) return moveTo(e), true;
      // (over a guide that can be taken hold of: the cursor that moves it)
      const was = hover;
      hover = p && grabbable(p) ? (guideAt(p.guides, toPainting(e), GUIDE_REACH_PX / c.pose().zoom)?.dir ?? null) : null;
      if (hover !== was) c.placeCursor();
      return false;
    },
    up(e) {
      if (!drag || drag.pointer !== e.pointerId) return false;
      end(e);
      return true;
    },
    cancel() {
      if (drag) end(null);
    },
    cursor: () => (drag ? (drag.dir === "h" ? "ns-resize" : "ew-resize") : hover === "h" ? "ns-resize" : hover === "v" ? "ew-resize" : null),
    rulers(pointer) {
      const on = c.look().rulers && !!c.painting();
      top.hidden = left.hidden = corner.hidden = !on;
      if (!on) return;
      const dpr = window.devicePixelRatio || 1;
      drawRuler(top, true, pointer, dpr);
      drawRuler(left, false, pointer, dpr);
    },
    snap(q, shift) {
      const p = c.painting();
      return p ? snapPoint(q, sources(p), shift) : q;
    },
  };
}
