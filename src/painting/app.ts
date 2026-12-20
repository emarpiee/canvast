import { PAINTING_ACTIONS, type PaintingAction } from "./actions";
import { STARTER_BRUSHES, brushById, type Brush } from "./brushes";
import { edgePath, outline } from "./raster";
import { DEFAULT_CURVE, cleanCurve, curveAt, movePoint, type Curve } from "./curve";
import { BLEND_MODES, BLEND_NAMES, Painting, ctxOf, makeCanvas, type BlendMode, type Box, type Canvas, type LayerMeta, type SelectMode, type StrokeSession } from "./engine";
import * as ops from "./ops";
import { Recorder } from "./recorder";
import { Stabilizer, cleanPoints, type StrokePoint } from "./stroke";
import { type Done } from "./ops";

/**
 * The painting tool's view and panels. It knows nothing of the app around it: what it needs of its host is in `PaintingHost` (icons,
 * the colour picker, where its settings are kept, and running its actions). Every button, key, pie slice and stroke sends an action to
 * the host (`runCommand`), which runs it as the command `painting.<action>` and calls `act` back: so what the person does and what a
 * macro or an outside caller does is the same thing.
 */
export type PanelId = "brushes" | "colour" | "layers" | "versions" | "recorder";
export const PANELS: ReadonlyArray<{ id: PanelId; title: string; side: "left" | "right" }> = [
  { id: "brushes", title: "Brushes", side: "left" },
  { id: "colour", title: "Colour", side: "left" },
  { id: "layers", title: "Layers", side: "right" },
  { id: "versions", title: "Versions", side: "right" },
  { id: "recorder", title: "Timelapse", side: "right" },
];

export interface PaintingHost {
  /** Run an action as its command (`painting.<action>`); it comes back to `act`. */
  runCommand(action: PaintingAction, options?: Record<string, unknown>): void;
  /** An icon's markup, by its name. */
  icon(name: string): string;
  /** The colour picker, in `el`, showing `value`; `pick` is told the colour chosen. Gives back a way to show another colour in it. */
  colourPicker(el: HTMLElement, value: string, pick: (hex: string) => void): (hex: string) => void;
  /** A panel shown under the pointer for a moment (from the panel pie). */
  panelHere(id: PanelId, x: number, y: number): void;
  /** What the tool keeps between sessions (its brushes, colours, curve), and keeping it. */
  prefs(): string;
  keepPrefs(json: string): void;
  /** A line for the person (a notice). */
  say(text: string): void;
}

/** The view's own choices, kept with the host's settings. */
interface Prefs {
  /** 2: the stabilizer off and the curve straight by default (the first version's were 15 % and a bent curve). */
  v: number;
  brush: string;
  sizes: Record<string, number>;
  opacities: Record<string, number>;
  colour: string;
  second: string;
  recent: string[];
  curve: Curve;
  stabilizer: number;
  every: number;
}
const DEFAULT_PREFS: Prefs = { v: 2, brush: "round-hard", sizes: {}, opacities: {}, colour: "#24242a", second: "#f2efe8", recent: [], curve: DEFAULT_CURVE, stabilizer: 0, every: 4 };
const HEX = /^#[0-9a-f]{6}$/i;

function readPrefs(raw: string): Prefs {
  try {
    const o = JSON.parse(raw || "{}") as Partial<Prefs>;
    const nums = (r: unknown, lo: number, hi: number): Record<string, number> => Object.fromEntries(Object.entries(typeof r === "object" && r ? r : {}).filter(([k, v]) => brushById(k) && typeof v === "number" && v >= lo && v <= hi)) as Record<string, number>;
    const old = o.v !== 2; // (kept by the first version: its stabilizer and curve made short strokes late and light ones thin)
    return {
      v: 2,
      brush: typeof o.brush === "string" && brushById(o.brush) ? o.brush : DEFAULT_PREFS.brush,
      sizes: nums(o.sizes, 1, 1000),
      opacities: nums(o.opacities, 0.01, 1),
      colour: typeof o.colour === "string" && HEX.test(o.colour) ? o.colour : DEFAULT_PREFS.colour,
      second: typeof o.second === "string" && HEX.test(o.second) ? o.second : DEFAULT_PREFS.second,
      recent: Array.isArray(o.recent) ? o.recent.filter((c): c is string => typeof c === "string" && HEX.test(c)).slice(0, 12) : [],
      curve: (old ? null : cleanCurve(o.curve)) ?? DEFAULT_CURVE,
      stabilizer: !old && typeof o.stabilizer === "number" && o.stabilizer >= 0 && o.stabilizer <= 1 ? o.stabilizer : DEFAULT_PREFS.stabilizer,
      every: typeof o.every === "number" && o.every >= 1 && o.every <= 64 ? Math.round(o.every) : DEFAULT_PREFS.every,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export type Tool = "brush" | "rect" | "ellipse" | "lasso";
const TOOLS: ReadonlyArray<{ id: Tool; name: string; icon: string; key: string }> = [
  { id: "brush", name: "Brush", icon: "penBrush", key: "B" },
  { id: "rect", name: "Rectangle select", icon: "boxSelect", key: "R" },
  { id: "ellipse", name: "Ellipse select", icon: "circleDashed", key: "J" },
  { id: "lasso", name: "Freehand select", icon: "lassoSelect", key: "L" },
];
/** The brushes on the brush pie, the first eight. */
const PIE_BRUSHES = ["round-hard", "round-soft", "pencil", "ink", "airbrush", "wet", "smear", "blur"];
const OPACITY_STEPS = [1, 0.7, 0.5, 0.3];

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const fail = (error: string): Done => ({ ok: false, error });
const ok: Done = { ok: true };

/** Where the painting is on the screen: the painting's point at the stage's centre, the zoom, the turn and whether it is mirrored. */
interface ViewPose {
  cx: number;
  cy: number;
  zoom: number;
  angle: number;
  mirror: boolean;
}

export interface PaintingApp {
  readonly root: HTMLElement;
  readonly panels: Readonly<Record<PanelId, HTMLElement>>;
  readonly painting: Painting | null;
  readonly recorder: Recorder;
  /** Whether it has changes not saved. */
  readonly unsaved: boolean;
  /** Run an action (the command's `exec`). File actions are the host's: this answers false for them. */
  act(action: PaintingAction, options: Record<string, unknown>, allowPaint: boolean): Done;
  /** Show this painting (it takes the place of the one shown, which is let go). */
  show(p: Painting, name: string): void;
  /** The painting was saved (as `name`). */
  saved(name: string): void;
  /** Its view is shown or hidden (pointer and keys are its own while shown). */
  visible(on: boolean): void;
  /** For tests and the debug hook. */
  state(): Record<string, unknown>;
  /** A small picture of a brush's stroke. */
  brushPreview(b: Brush, w: number, h: number): Canvas;
  readonly name: string;
  /** For tests: the RGBA of a pixel of a layer (or of the whole picture), and how much of the painting is selected (0 to 1). */
  pixel(x: number, y: number, layer?: string): number[] | null;
  selected(): number;
}

export function createPainting(host: PaintingHost): PaintingApp {
  const prefs = readPrefs(host.prefs());
  let kept = JSON.stringify(prefs);
  /** The preferences kept, only when they changed (not at every stroke: keeping them tells the whole app). */
  const keep = (): void => {
    const json = JSON.stringify(prefs);
    if (json === kept) return;
    kept = json;
    host.keepPrefs(json);
  };
  const I = (n: string): string => host.icon(n);
  const recorder = new Recorder();
  recorder.every = prefs.every;

  let painting: Painting | null = null;
  let name = "";
  let unsaved = false;
  let tool: Tool = "brush";
  let eraser = false;
  let selectMode: SelectMode = "replace";
  let pose: ViewPose = { cx: 0, cy: 0, zoom: 1, angle: 0, mirror: false };
  let shown = false;

  const brush = (): Brush => brushById(prefs.brush) ?? STARTER_BRUSHES[0]!;
  const sizeOf = (b: Brush): number => prefs.sizes[b.id] ?? b.size;
  const opacityOf = (b: Brush): number => prefs.opacities[b.id] ?? b.opacity;

  // ---- the view's parts
  const root = document.createElement("div");
  root.className = "pt-view";
  root.dataset["testid"] = "painting-view";
  root.tabIndex = -1;
  const toolBtn = (t: (typeof TOOLS)[number]): string => `<button type="button" class="pt-btn" data-tool="${t.id}" aria-pressed="false" aria-label="${t.name} (${t.key})" title="${t.name} (${t.key})">${I(t.icon)}</button>`;
  const actBtn = (a: PaintingAction, extra = ""): string => {
    const s = PAINTING_ACTIONS[a];
    const tip = `${s.title}${"keys" in s && s.keys ? ` (${s.keys})` : ""}`;
    return `<button type="button" class="pt-btn" data-act="${a}" ${extra} aria-label="${esc(tip)}" title="${esc(tip)}">${I(s.icon)}</button>`;
  };
  root.innerHTML = `
    <div class="pt-bar" role="toolbar" aria-label="Painting">
      <div class="pt-group pt-file">${actBtn("new")}${actBtn("open")}${actBtn("save")}${actBtn("place")}<span class="pt-name" data-name></span></div>
      <div class="pt-group" role="group" aria-label="Tools">${TOOLS.map(toolBtn).join("")}${actBtn("eraser", 'data-eraser aria-pressed="false"')}</div>
      <div class="pt-group pt-values">
        <label class="pt-value" title="Brush size ([ and ], or Shift and drag)"><span>Size</span><input type="range" data-size min="0" max="1000" step="1" aria-label="Brush size"><output data-size-out></output></label>
        <label class="pt-value" title="Brush opacity (O)"><span>Opacity</span><input type="range" data-opacity min="1" max="100" step="1" aria-label="Brush opacity"><output data-opacity-out></output></label>
      </div>
      <div class="pt-group" role="group" aria-label="Selection">${actBtn("selectNone")}${actBtn("selectInvert")}${actBtn("fill")}${actBtn("clear")}</div>
      <div class="pt-group" role="group" aria-label="History">${actBtn("undo")}${actBtn("redo")}</div>
      <div class="pt-group" role="group" aria-label="View">${actBtn("rotateLeft")}${actBtn("mirror", 'aria-pressed="false"')}${actBtn("rotateRight")}${actBtn("fit")}</div>
    </div>
    <div class="pt-stage" data-stage>
      <canvas class="pt-surface" data-surface tabindex="0" aria-label="Painting. Paint with the pen or the mouse; Space and drag to move, the wheel to zoom, right-click for a pie."></canvas>
      <canvas class="pt-over" data-over aria-hidden="true"></canvas>
      <div class="pt-mode" data-mode hidden></div>
    </div>
    <div class="pt-touch" role="toolbar" aria-label="Touch controls">
      ${actBtn("undo")}${actBtn("redo")}
      <button type="button" class="pt-btn" data-hold-erase aria-label="Hold to erase" title="Hold to erase">${I("eraser")}</button>
      <label class="pt-value"><span>Size</span><input type="range" data-size min="0" max="1000" step="1" aria-label="Brush size"></label>
      <label class="pt-value"><span>Opacity</span><input type="range" data-opacity min="1" max="100" step="1" aria-label="Brush opacity"></label>
      ${actBtn("palette")}
    </div>`;
  const surface = root.querySelector<HTMLCanvasElement>("[data-surface]")!;
  const stage = root.querySelector<HTMLElement>("[data-stage]")!;
  const modeLine = root.querySelector<HTMLElement>("[data-mode]")!;
  const sx = surface.getContext("2d")!;
  /** What moves without the painting changing (the brush outline, the selection's edge, a shape being drawn) is drawn on a sheet of its
   *  own over it, so a move of the pointer never draws the painting again. */
  const over = root.querySelector<HTMLCanvasElement>("[data-over]")!;
  const ox = over.getContext("2d")!;

  // ---- the size slider: even steps to the eye (1 px to 1000 px on a curve)
  const toSlider = (px: number): number => Math.round((Math.log(px) / Math.log(1000)) * 1000);
  const fromSlider = (v: number): number => Math.max(1, Math.round(1000 ** (v / 1000) * 10) / 10);

  // ---- panels
  const panel = (id: PanelId): HTMLElement => {
    const el = document.createElement("div");
    el.className = `pt-panel pt-panel-${id}`;
    el.dataset["testid"] = `painting-${id}`;
    return el;
  };
  const panels: Record<PanelId, HTMLElement> = { brushes: panel("brushes"), colour: panel("colour"), layers: panel("layers"), versions: panel("versions"), recorder: panel("recorder") };

  // brushes
  const previews = new Map<string, Canvas>();
  function brushPreview(b: Brush, w: number, h: number): Canvas {
    const key = `${b.id}|${w}|${h}|${prefs.colour}`;
    const had = previews.get(key);
    if (had) return had;
    const p = Painting.blank(w, h, "#00000000");
    // (a smudge or blur brush needs paint to push: two strokes of colour under it)
    if (b.kind !== "paint") {
      const under = p.begin({ brush: brushById("round-hard")!, size: h * 0.35, opacity: 1, colour: prefs.colour, erase: false, curve: DEFAULT_CURVE });
      if (typeof under !== "string") p.change("", () => (under.add([[w * 0.2, h * 0.35, 1], [w * 0.5, h * 0.35, 1]]), under.add([[w * 0.5, h * 0.7, 1], [w * 0.85, h * 0.6, 1]]), under.end()));
      const more = p.begin({ brush: brushById("round-hard")!, size: h * 0.3, opacity: 1, colour: prefs.second === "#f2efe8" ? "#c8553d" : prefs.second, erase: false, curve: DEFAULT_CURVE });
      if (typeof more !== "string") p.change("", () => (more.add([[w * 0.55, h * 0.3, 1], [w * 0.8, h * 0.45, 1]]), more.end()));
    }
    const s = p.begin({ brush: b, size: Math.min(b.size, h * 0.55), opacity: b.opacity, colour: prefs.colour, erase: false, curve: DEFAULT_CURVE });
    if (typeof s !== "string") {
      const pts: StrokePoint[] = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        pts.push([w * (0.08 + 0.84 * t), h * (0.5 + 0.28 * Math.sin(t * Math.PI * 2)), Math.sin(t * Math.PI) * 0.9 + 0.1]);
      }
      p.change("", () => (s.add(pts), s.end()));
    }
    const out = makeCanvas(w, h);
    ctxOf(out).drawImage(p.comp, 0, 0);
    p.dispose();
    previews.set(key, out);
    return out;
  }

  function drawBrushes(): void {
    const b = brush();
    const el = panels.brushes;
    el.innerHTML = `
      <div class="pt-brush-grid" role="listbox" aria-label="Brushes">${STARTER_BRUSHES.map((x) => `<button type="button" role="option" class="pt-brush" data-brush="${x.id}" aria-selected="${x.id === b.id}" title="${esc(x.name)}"><span class="pt-brush-pic" data-pic="${x.id}"></span><span class="pt-brush-name">${esc(x.name)}</span></button>`).join("")}</div>
      <div class="pt-rows">
        <label class="pt-row"><span>Size</span><input type="range" data-size min="0" max="1000" step="1" aria-label="Brush size"><output data-size-out></output></label>
        <label class="pt-row"><span>Opacity</span><input type="range" data-opacity min="1" max="100" step="1" aria-label="Brush opacity"><output data-opacity-out></output></label>
        <label class="pt-row"><span>Stabilizer</span><input type="range" data-stab min="0" max="100" step="1" aria-label="Stabilizer" value="${Math.round(prefs.stabilizer * 100)}"><output>${Math.round(prefs.stabilizer * 100)} %</output></label>
      </div>
      <div class="pt-curve-box"><div class="pt-curve-head"><span>Pressure</span><button type="button" class="pt-btn" data-curve-reset aria-label="Reset the pressure curve" title="Reset the pressure curve">${I("rotateCcw")}</button></div>
        <canvas class="pt-curve" data-curve width="200" height="120" aria-label="Pressure curve: drag a point. Light pressure on the left, full on the right; up is more size and paint."></canvas></div>`;
    for (const c of el.querySelectorAll<HTMLElement>("[data-pic]")) {
      const x = brushById(c.dataset["pic"]!)!;
      const pic = brushPreview(x, 120, 40);
      pic.className = "pt-brush-canvas";
      c.append(pic);
    }
    drawCurve();
    syncValues();
  }

  // the pressure curve's editor
  let dragPoint = -1;
  let liveCurve: Curve | null = null;
  function drawCurve(): void {
    const c = panels.brushes.querySelector<HTMLCanvasElement>("[data-curve]");
    if (!c) return;
    const x = c.getContext("2d")!, w = c.width, h = c.height, cur = liveCurve ?? prefs.curve;
    const css = getComputedStyle(c);
    x.clearRect(0, 0, w, h);
    x.strokeStyle = css.getPropertyValue("--pt-grid") || "rgba(128,128,128,.35)";
    x.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      x.beginPath();
      x.moveTo((w * i) / 4, 0);
      x.lineTo((w * i) / 4, h);
      x.moveTo(0, (h * i) / 4);
      x.lineTo(w, (h * i) / 4);
      x.stroke();
    }
    x.strokeStyle = css.color || "#888";
    x.lineWidth = 2;
    x.beginPath();
    for (let i = 0; i <= 50; i++) {
      const t = i / 50, y = curveAt(cur, t);
      if (i) x.lineTo(t * w, h - y * h);
      else x.moveTo(0, h - y * h);
    }
    x.stroke();
    x.fillStyle = css.color || "#888";
    for (const [px, py] of cur) {
      x.beginPath();
      x.arc(px * w, h - py * h, 5, 0, Math.PI * 2);
      x.fill();
    }
  }
  const curvePoint = (c: HTMLCanvasElement, e: PointerEvent): [number, number] => {
    const r = c.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp(1 - (e.clientY - r.top) / r.height, 0, 1)];
  };
  // view-state: (a point of the curve dragged: shown as it moves; the curve is kept by the command painting.curve when it is let go)
  panels.brushes.addEventListener("pointerdown", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLCanvasElement>("[data-curve]");
    if (!c) return;
    const [x, y] = curvePoint(c, e);
    const cur = prefs.curve;
    let best = -1, bd = 0.08;
    cur.forEach(([px, py], i) => {
      const d = Math.hypot(px - x, py - y);
      if (d < bd) (bd = d), (best = i);
    });
    if (best < 0 && cur.length < 8) {
      // (a press on the line adds a point there)
      const next = [...cur, [x, y] as const].sort((a, b) => a[0] - b[0]);
      liveCurve = next;
      best = next.findIndex((p) => p[0] === x && p[1] === y);
    }
    dragPoint = best;
    c.setPointerCapture(e.pointerId);
  });
  // view-state: (the curve follows the point being dragged)
  panels.brushes.addEventListener("pointermove", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLCanvasElement>("[data-curve]");
    if (!c || dragPoint < 0) return;
    const [x, y] = curvePoint(c, e);
    liveCurve = movePoint(liveCurve ?? prefs.curve, dragPoint, x, y);
    drawCurve();
  });
  // commands: painting.curve (the curve, kept when the point is let go)
  panels.brushes.addEventListener("pointerup", () => {
    if (dragPoint < 0) return;
    dragPoint = -1;
    const c = liveCurve;
    liveCurve = null;
    if (c) host.runCommand("curve", { points: c });
  });
  // commands: painting.brush, painting.curve (a brush picked, the curve reset)
  panels.brushes.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const b = t.closest<HTMLElement>("[data-brush]");
    if (b) host.runCommand("brush", { id: b.dataset["brush"] });
    if (t.closest("[data-curve-reset]")) host.runCommand("curve", { points: [] });
  });

  // colour
  panels.colour.innerHTML = `<div class="pt-colours"><button type="button" class="pt-swatch is-main" data-swatch="main" aria-label="Paint colour" title="Paint colour"></button><button type="button" class="pt-swatch is-second" data-swatch="second" aria-label="Second colour: swap (X)" title="Second colour: swap (X)"></button>${actBtn("swap")}</div><div class="pt-picker" data-picker></div><div class="pt-recent" data-recent aria-label="Colours used lately"></div>`;
  const showPicked = host.colourPicker(panels.colour.querySelector<HTMLElement>("[data-picker]")!, prefs.colour, (hex) => host.runCommand("colour", { hex }));
  // commands: painting.swap, painting.colour (the second colour, a colour used lately)
  panels.colour.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-swatch="second"]')) host.runCommand("swap");
    const r = t.closest<HTMLElement>("[data-hex]");
    if (r) host.runCommand("colour", { hex: r.dataset["hex"] });
  });
  function drawColours(): void {
    const m = panels.colour.querySelector<HTMLElement>('[data-swatch="main"]')!, s = panels.colour.querySelector<HTMLElement>('[data-swatch="second"]')!;
    m.style.setProperty("--pt-swatch", prefs.colour);
    s.style.setProperty("--pt-swatch", prefs.second);
    panels.colour.querySelector<HTMLElement>("[data-recent]")!.innerHTML = prefs.recent.map((c) => `<button type="button" class="pt-chip" data-hex="${c}" style="--pt-swatch:${c}" aria-label="${c}" title="${c}"></button>`).join("");
  }
  const used = (hex: string): void => {
    prefs.recent = [hex, ...prefs.recent.filter((c) => c !== hex)].slice(0, 12);
  };

  // layers
  const open = new Set<string>();
  let renaming: string | null = null;
  const thumbs = new Map<string, Canvas>();
  function drawLayers(): void {
    const el = panels.layers, p = painting;
    if (!p) {
      el.innerHTML = "";
      return;
    }
    const act = p.find(p.active)?.node;
    const row = (n: LayerMeta, depth: number): string => {
      const isGroup = n.kind === "group", folded = isGroup && !open.has(n.id) && !n.children?.some((c) => c.id === p.active);
      const head = `<li class="pt-layer${n.id === p.active ? " is-active" : ""}${n.visible ? "" : " is-hidden"}" data-layer="${n.id}" style="--pt-depth:${depth}" role="treeitem" aria-selected="${n.id === p.active}"${isGroup ? ` aria-expanded="${!folded}"` : ""}>
        <button type="button" class="pt-btn pt-eye" data-vis aria-pressed="${n.visible}" aria-label="${n.visible ? "Hide" : "Show"} ${esc(n.name)}" title="${n.visible ? "Hide" : "Show"}">${I(n.visible ? "eye" : "eyeOff")}</button>
        ${isGroup ? `<button type="button" class="pt-btn pt-fold" data-fold aria-label="${folded ? "Open" : "Fold"} ${esc(n.name)}" title="${folded ? "Open" : "Fold"}">${I(folded ? "chevronRight" : "chevronDown")}</button>` : `<span class="pt-thumb" data-thumb="${n.id}" title="Ctrl+click: select opaque (Shift adds, Alt takes away)"></span>`}
        ${renaming === n.id ? `<input class="pt-rename" data-rename value="${esc(n.name)}" maxlength="120" aria-label="Layer name">` : `<span class="pt-layer-name" data-name-of="${n.id}" title="Double-click to rename">${esc(n.name)}</span>`}
        <span class="pt-layer-marks">${n.blend !== "normal" ? `<span class="pt-mark">${esc(BLEND_NAMES[n.blend])}</span>` : ""}${n.opacity < 1 ? `<span class="pt-mark">${Math.round(n.opacity * 100)} %</span>` : ""}</span>
        ${isGroup ? "" : `<button type="button" class="pt-btn" data-alpha aria-pressed="${n.alphaLock}" aria-label="Lock transparency of ${esc(n.name)}" title="Lock transparency: paint only where it has paint">${I("droplet")}</button>`}
        <button type="button" class="pt-btn" data-lock aria-pressed="${n.locked}" aria-label="${n.locked ? "Unlock" : "Lock"} ${esc(n.name)}" title="${n.locked ? "Unlock" : "Lock"}">${I(n.locked ? "lockKeyhole" : "lockKeyholeOpen")}</button>
      </li>`;
      return head + (isGroup && !folded ? [...(n.children ?? [])].reverse().map((c) => row(c, depth + 1)).join("") : "");
    };
    el.innerHTML = `
      <div class="pt-layer-props">
        <label class="pt-row"><span>Blend</span><select data-blend aria-label="Blend mode">${BLEND_MODES.map((b) => `<option value="${b}"${act?.blend === b ? " selected" : ""}>${BLEND_NAMES[b]}</option>`).join("")}</select></label>
        <label class="pt-row"><span>Opacity</span><input type="range" data-layer-opacity min="0" max="100" step="1" value="${Math.round((act?.opacity ?? 1) * 100)}" aria-label="Layer opacity"><output>${Math.round((act?.opacity ?? 1) * 100)} %</output></label>
      </div>
      <ul class="pt-layers" role="tree" aria-label="Layers, the top one first">${[...p.nodes].reverse().map((n) => row(n, 0)).join("")}</ul>
      <div class="pt-layer-do" role="group" aria-label="Layer actions">${actBtn("layerNew")}${actBtn("layerGroup")}${actBtn("layerDuplicate")}${actBtn("layerMerge")}${actBtn("layerUp")}${actBtn("layerDown")}${actBtn("selectOpaque")}${actBtn("layerDelete")}</div>`;
    drawThumbs();
    el.querySelector<HTMLInputElement>("[data-rename]")?.focus();
    el.querySelector<HTMLInputElement>("[data-rename]")?.select();
  }
  function drawThumbs(): void {
    const p = painting;
    if (!p) return;
    const k = Math.min(1, 40 / Math.max(p.width, p.height));
    for (const slot of panels.layers.querySelectorAll<HTMLElement>("[data-thumb]")) {
      const id = slot.dataset["thumb"]!, c = p.canvases.get(id);
      if (!c) continue;
      let t = thumbs.get(id);
      if (!t) thumbs.set(id, (t = makeCanvas(Math.max(1, p.width * k), Math.max(1, p.height * k))));
      const x = ctxOf(t);
      x.clearRect(0, 0, t.width, t.height);
      x.drawImage(c, 0, 0, t.width, t.height);
      if (t.parentElement !== slot) slot.replaceChildren(t);
    }
  }
  const layerOf = (t: HTMLElement): string | undefined => t.closest<HTMLElement>("[data-layer]")?.dataset["layer"];
  const modeOf = (e: MouseEvent): SelectMode => (e.shiftKey && e.altKey ? "intersect" : e.shiftKey ? "add" : e.altKey ? "subtract" : "replace");
  // commands: painting.layerSet, painting.layerPick, painting.selectOpaque (a layer's buttons, the layer picked, Ctrl+click its picture)
  panels.layers.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, id = layerOf(t);
    if (t.closest("[data-fold]") && id) {
      if (open.has(id)) open.delete(id);
      else open.add(id);
      return drawLayers();
    }
    if (!id || !painting) return;
    const n = painting.find(id)?.node;
    if (!n) return;
    if (t.closest("[data-vis]")) host.runCommand("layerSet", { layer: id, visible: !n.visible });
    else if (t.closest("[data-lock]")) host.runCommand("layerSet", { layer: id, locked: !n.locked });
    else if (t.closest("[data-alpha]")) host.runCommand("layerSet", { layer: id, alphaLock: !n.alphaLock });
    else if (t.closest("[data-rename]")) return;
    else if ((e.ctrlKey || e.metaKey) && t.closest("[data-thumb], .pt-layer-name")) host.runCommand("selectOpaque", { layer: id, mode: modeOf(e) });
    else if (id !== painting.active) host.runCommand("layerPick", { layer: id });
  });
  // view-state: (a double-click on a layer's name opens its name for typing; Enter keeps it with painting.layerSet)
  panels.layers.addEventListener("dblclick", (e) => {
    const id = layerOf(e.target as HTMLElement);
    if (!id || !(e.target as HTMLElement).closest(".pt-layer-name")) return;
    renaming = id;
    drawLayers();
  });
  // typing: (a layer's new name: Enter keeps it with painting.layerSet, Escape leaves it as it was)
  panels.layers.addEventListener("keydown", (e) => {
    const inp = (e.target as HTMLElement).closest<HTMLInputElement>("[data-rename]");
    if (!inp) return;
    e.stopPropagation();
    if (e.key === "Enter") {
      const id = renaming;
      renaming = null;
      if (id && inp.value.trim()) host.runCommand("layerSet", { layer: id, name: inp.value });
      else drawLayers();
    } else if (e.key === "Escape") {
      renaming = null;
      drawLayers();
    }
  });
  // view-state: (leaving the name field without Enter leaves it as it was)
  panels.layers.addEventListener("focusout", (e) => {
    if ((e.target as HTMLElement).closest("[data-rename]") && renaming) {
      renaming = null;
      setTimeout(drawLayers);
    }
  });
  // commands: painting.layerSet (blend mode, opacity once let go)
  panels.layers.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (!painting) return;
    if (t.matches("[data-blend]")) host.runCommand("layerSet", { layer: painting.active, blend: t.value });
    if (t.matches("[data-layer-opacity]")) host.runCommand("layerSet", { layer: painting.active, opacity: Number(t.value) / 100 });
  });
  // view-state: (the layer's opacity shown as it is dragged; kept on change)
  panels.layers.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.matches("[data-layer-opacity]") || !painting) return;
    const out = t.parentElement?.querySelector("output");
    if (out) out.textContent = `${t.value} %`;
    const n = painting.find(painting.active)?.node;
    if (n) {
      n.opacity = Number(t.value) / 100;
      painting.recompose(null);
      n.opacity = Number(t.defaultValue) / 100;
    }
  });

  // versions
  function drawVersions(): void {
    const el = panels.versions, p = painting;
    if (!p) return void (el.innerHTML = "");
    const n = p.find(p.active)?.node, list = (p.checkpoints.get(p.active) ?? []).slice().reverse();
    el.innerHTML = `<div class="pt-ver-head"><span>${n ? esc(n.name) : ""}</span>${actBtn("checkpoint")}</div>
      ${list.length ? `<ul class="pt-versions">${list.map((c) => `<li class="pt-version" data-cp="${c.id}"><span class="pt-ver-pic" data-cp-pic="${c.id}"></span><span class="pt-ver-name">${esc(c.name)}<small>${new Date(c.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small></span><button type="button" class="pt-btn" data-cp-back aria-label="Back to ${esc(c.name)}" title="Back to this checkpoint (undo comes back)">${I("history")}</button><button type="button" class="pt-btn" data-cp-del aria-label="Delete ${esc(c.name)}" title="Delete the checkpoint">${I("trash")}</button></li>`).join("")}</ul>` : `<p class="pt-empty">Save a checkpoint of the layer to come back to it later. Checkpoints share what has not changed, so they cost little.</p>`}`;
    for (const slot of el.querySelectorAll<HTMLElement>("[data-cp-pic]")) {
      const c = list.find((x) => x.id === slot.dataset["cpPic"]);
      if (c) slot.append(p.checkpointPicture(c, 56));
    }
  }
  // commands: painting.checkpointBack, painting.checkpointDelete
  panels.versions.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, id = t.closest<HTMLElement>("[data-cp]")?.dataset["cp"];
    if (!id) return;
    if (t.closest("[data-cp-back]")) host.runCommand("checkpointBack", { id });
    if (t.closest("[data-cp-del]")) host.runCommand("checkpointDelete", { id });
  });

  // the recorder
  let playTimer = 0, playAt = 0;
  function drawRecorder(): void {
    const el = panels.recorder, n = recorder.count;
    el.innerHTML = `<div class="pt-rows">
        <label class="pt-row"><span>Record</span><input type="checkbox" data-rec ${recorder.on ? "checked" : ""} aria-label="Record a timelapse"></label>
        <label class="pt-row"><span>Every</span><select data-every aria-label="Strokes between pictures">${[1, 2, 4, 8, 16].map((k) => `<option value="${k}"${recorder.every === k ? " selected" : ""}>${k === 1 ? "Stroke" : `${k} strokes`}</option>`).join("")}</select></label>
      </div>
      <div class="pt-film"><canvas data-film width="240" height="150" aria-label="The timelapse"></canvas>
        <p class="pt-film-line" data-film-line>${n ? `${n} ${n === 1 ? "picture" : "pictures"}, ${(n / 10).toFixed(1)} s` : recorder.on ? "Paint: a picture is taken every few strokes." : "Off. Turn it on to keep a picture every few strokes."}</p></div>
      <div class="pt-layer-do">${`<button type="button" class="pt-btn" data-play aria-label="Play the timelapse" title="Play">${I(playTimer ? "pause" : "play")}</button>`}${actBtn("exportGif", n ? "" : "disabled")}${actBtn("exportVideo", n ? "" : "disabled")}${actBtn("recordClear", n ? "" : "disabled")}</div>`;
    void showFilm(Math.max(0, n - 1));
  }
  async function showFilm(i: number): Promise<void> {
    const c = panels.recorder.querySelector<HTMLCanvasElement>("[data-film]");
    if (!c) return;
    const x = c.getContext("2d")!;
    x.clearRect(0, 0, c.width, c.height);
    const pic = recorder.count ? await recorder.picture(i) : null;
    if (!pic) return;
    const w = (pic as ImageBitmap).width, h = (pic as ImageBitmap).height, k = Math.min(c.width / w, c.height / h);
    x.drawImage(pic, (c.width - w * k) / 2, (c.height - h * k) / 2, w * k, h * k);
  }
  // commands: painting.record (on and off, how often)
  panels.recorder.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.matches("[data-rec]")) host.runCommand("record", { on: t.checked });
    if (t.matches("[data-every]")) host.runCommand("record", { every: Number(t.value) });
  });
  // view-state: (Play shows the timelapse in its panel)
  panels.recorder.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest("[data-play]")) return;
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = 0;
      return drawRecorder();
    }
    const idx = recorder.pick(300);
    playAt = 0;
    playTimer = window.setInterval(() => {
      if (playAt >= idx.length) {
        clearInterval(playTimer);
        playTimer = 0;
        return drawRecorder();
      }
      void showFilm(idx[playAt++]!);
    }, 100);
    drawRecorder();
  });
  recorder.onFrames = () => {
    if (!playTimer) drawRecorder();
  };

  // ---- the bar and the touch bar
  // commands: painting.<action> (every button of the bars and panels that names one), painting.tool
  root.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const a = t.closest<HTMLElement>("[data-act]");
    if (a && !a.closest(".pt-panel")) host.runCommand(a.dataset["act"] as PaintingAction);
    const tl = t.closest<HTMLElement>("[data-tool]");
    if (tl) host.runCommand("tool", { tool: tl.dataset["tool"] });
  });
  for (const el of Object.values(panels)) {
    // commands: painting.<action> (a panel's buttons that name one)
    el.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
      if (!a) return;
      const act = a.dataset["act"] as PaintingAction;
      host.runCommand(act, act === "selectOpaque" ? { mode: modeOf(e) } : {});
    });
  }
  const valueInputs = (): HTMLInputElement[] => [...root.querySelectorAll<HTMLInputElement>("[data-size], [data-opacity]"), ...panels.brushes.querySelectorAll<HTMLInputElement>("[data-size], [data-opacity], [data-stab]")];
  const onValueInput = (e: Event): void => {
    const t = e.target as HTMLInputElement;
    const out = t.parentElement?.querySelector("output");
    if (!out) return;
    out.textContent = t.matches("[data-size]") ? `${fromSlider(Number(t.value))} px` : `${t.value} %`;
  };
  const onValueChange = (e: Event): void => {
    const t = e.target as HTMLInputElement;
    if (t.matches("[data-size]")) host.runCommand("size", { px: fromSlider(Number(t.value)) });
    else if (t.matches("[data-opacity]")) host.runCommand("opacity", { value: Number(t.value) / 100 });
    else if (t.matches("[data-stab]")) host.runCommand("stabilizer", { value: Number(t.value) / 100 });
  };
  for (const box of [root, panels.brushes]) {
    // view-state: (a value shown as it is dragged; it is kept on change)
    box.addEventListener("input", onValueInput);
    // commands: painting.size, painting.opacity, painting.stabilizer (onValueChange)
    box.addEventListener("change", onValueChange);
  }
  function syncValues(): void {
    const b = brush();
    for (const i of valueInputs()) {
      if (i.matches("[data-size]")) i.value = String(toSlider(sizeOf(b)));
      if (i.matches("[data-opacity]")) i.value = String(Math.round(opacityOf(b) * 100));
      const out = i.parentElement?.querySelector("output");
      if (out) out.textContent = i.matches("[data-size]") ? `${sizeOf(b)} px` : i.matches("[data-opacity]") ? `${Math.round(opacityOf(b) * 100)} %` : `${i.value} %`;
    }
    for (const x of root.querySelectorAll<HTMLElement>("[data-tool]")) x.setAttribute("aria-pressed", String(x.dataset["tool"] === tool));
    root.querySelector("[data-eraser]")?.setAttribute("aria-pressed", String(eraser));
    root.querySelector('[data-act="mirror"]')?.setAttribute("aria-pressed", String(pose.mirror));
    for (const x of panels.brushes.querySelectorAll<HTMLElement>("[data-brush]")) x.setAttribute("aria-selected", String(x.dataset["brush"] === b.id));
    const p = painting;
    for (const [a, can] of [["undo", p?.canUndo], ["redo", p?.canRedo]] as const) {
      for (const x of root.querySelectorAll<HTMLButtonElement>(`[data-act="${a}"]`)) {
        x.disabled = !can;
        x.title = can ? `${a === "undo" ? "Undo" : "Redo"} ${can}` : `Nothing to ${a}`;
      }
    }
    root.querySelector<HTMLElement>("[data-name]")!.textContent = p ? `${name}${unsaved ? " •" : ""}` : "";
    for (const x of root.querySelectorAll<HTMLButtonElement>('[data-act="selectNone"], [data-act="selectInvert"]')) x.disabled = !p?.selection && x.dataset["act"] === "selectNone";
    modeLine.hidden = !(eraser || p?.selection || tool !== "brush");
    modeLine.textContent = [eraser ? "Eraser" : "", tool !== "brush" ? `${TOOLS.find((t) => t.id === tool)!.name}${selectMode !== "replace" ? `, ${selectMode}` : ""}` : "", p?.selection ? "Painting inside the selection" : ""].filter(Boolean).join(" · ");
  }

  // ---- drawing the view
  let frame = 0;
  let cursor: { x: number; y: number } | null = null;
  let shape: { kind: Tool; pts: Array<[number, number]> } | null = null;
  let ants: { of: Uint8Array; path: Path2D } | null = null;
  /** What the next frame draws: the painting (all of it, or the box that changed) and the sheet over it. */
  let need: { base: "all" | Box | null; over: boolean } = { base: null, over: false };
  /** The time spent drawing, for the speed test: frames, and the milliseconds they took. */
  const drawn = { frames: 0, ms: 0, overs: 0, overMs: 0 };
  const schedule = (): void => {
    if (frame || !shown) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const n = need;
      need = { base: null, over: false };
      if (n.base) {
        const t0 = performance.now();
        paint(n.base === "all" ? null : n.base);
        drawn.frames++;
        drawn.ms += performance.now() - t0;
      }
      if (n.over || n.base === "all") {
        const t0 = performance.now();
        paintOver();
        drawn.overs++;
        drawn.overMs += performance.now() - t0;
      }
    });
  };
  /** Draw the whole view again (the pose or the painting changed). */
  const redraw = (): void => {
    need = { base: "all", over: true };
    schedule();
  };
  /** Draw only what is over the painting again (the pointer moved, the ants march). */
  const redrawOver = (): void => {
    need.over = true;
    schedule();
  };
  /** Draw again the part of the painting in a box (a stroke's dabs). */
  const redrawBox = (b: Box): void => {
    if (need.base !== "all") need.base = need.base ? { x0: Math.min(need.base.x0, b.x0), y0: Math.min(need.base.y0, b.y0), x1: Math.max(need.base.x1, b.x1), y1: Math.max(need.base.y1, b.y1) } : b;
    schedule();
  };
  const fitSurface = (): void => {
    const dpr = window.devicePixelRatio || 1, r = stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (surface.width !== w || surface.height !== h) {
      surface.width = w;
      surface.height = h;
      need.base = "all";
    }
    if (over.width !== w || over.height !== h) {
      over.width = w;
      over.height = h;
    }
  };
  /** Painting px → the stage's CSS px. */
  const matrix = (): DOMMatrix => {
    const r = stage.getBoundingClientRect();
    return new DOMMatrix().translate(r.width / 2, r.height / 2).rotate(pose.angle).scale(pose.zoom * (pose.mirror ? -1 : 1), pose.zoom).translate(-pose.cx, -pose.cy);
  };
  const toPainting = (clientX: number, clientY: number): [number, number] => {
    const r = stage.getBoundingClientRect();
    const q = matrix().inverse().transformPoint(new DOMPoint(clientX - r.left, clientY - r.top));
    return [q.x, q.y];
  };
  /** The pose the painting was last drawn at in full: a box is drawn again on its own only while it holds. */
  let drawnAt = "";
  function paint(box: Box | null): void {
    fitSurface();
    const dpr = window.devicePixelRatio || 1, p = painting;
    const at = `${pose.cx},${pose.cy},${pose.zoom},${pose.angle},${pose.mirror},${surface.width},${surface.height},${p?.width},${p?.height}`;
    if (at !== drawnAt) box = null;
    sx.setTransform(1, 0, 0, 1, 0, 0);
    if (!p) {
      sx.clearRect(0, 0, surface.width, surface.height);
      drawnAt = "";
      return;
    }
    const m = matrix();
    sx.save();
    if (box) {
      // only the box's place on the screen (its corners through the view's turn and zoom), a pixel wider
      const v = new DOMMatrix().scale(dpr, dpr).multiply(m);
      const c = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]].map(([x, y]) => v.transformPoint(new DOMPoint(x, y)));
      const l = Math.floor(Math.min(...c.map((q) => q.x))) - 2, t = Math.floor(Math.min(...c.map((q) => q.y))) - 2;
      const r = Math.ceil(Math.max(...c.map((q) => q.x))) + 2, b = Math.ceil(Math.max(...c.map((q) => q.y))) + 2;
      sx.beginPath();
      sx.rect(l, t, r - l, b - t);
      sx.clip();
      sx.clearRect(l, t, r - l, b - t);
    } else sx.clearRect(0, 0, surface.width, surface.height);
    sx.setTransform(new DOMMatrix().scale(dpr, dpr).multiply(m));
    sx.imageSmoothingEnabled = pose.zoom < 6; // (smooth when zoomed in; past 600 % each pixel shows as a square, to work on single pixels)
    sx.imageSmoothingQuality = pose.zoom < 1 ? "medium" : "low";
    if (!box) {
      // the painting's edge: a thin line, not a blurred shadow (a shadow is blurred again at every frame, and that is what made the
      // computer work hard while painting)
      sx.lineWidth = 1 / pose.zoom;
      sx.strokeStyle = "rgba(0,0,0,.35)";
      sx.strokeRect(-0.5 / pose.zoom, -0.5 / pose.zoom, p.width + 1 / pose.zoom, p.height + 1 / pose.zoom);
    }
    drawChecks(p);
    sx.drawImage(p.comp, 0, 0);
    sx.restore();
    drawnAt = at;
  }
  /** The sheet over the painting: the selection's edge, the shape being drawn, the brush outline. */
  function paintOver(): void {
    const dpr = window.devicePixelRatio || 1, p = painting;
    ox.setTransform(1, 0, 0, 1, 0, 0);
    ox.clearRect(0, 0, over.width, over.height);
    if (!p) return;
    ox.setTransform(new DOMMatrix().scale(dpr, dpr).multiply(matrix()));
    if (p.selection) {
      // the edge as marching ants, a screen pixel wide at any zoom, made again when the selection changes
      const a = p.selectionAlpha()!;
      if (!ants || ants.of !== a) ants = { of: a, path: edgePath(outline(a, p.width, p.height)) };
      const z = pose.zoom, phase = (performance.now() / 120) % 8;
      ox.save();
      ox.lineWidth = 1 / z;
      ox.setLineDash([4 / z, 4 / z]);
      ox.strokeStyle = "#1b1b1f";
      ox.lineDashOffset = -phase / z;
      ox.stroke(ants.path);
      ox.strokeStyle = "#ffffff";
      ox.lineDashOffset = (4 - phase) / z;
      ox.stroke(ants.path);
      ox.restore();
    }
    if (shape && shape.pts.length) {
      ox.save();
      ox.lineWidth = 1.5 / pose.zoom;
      ox.setLineDash([6 / pose.zoom, 4 / pose.zoom]);
      ox.strokeStyle = "#ffffff";
      tracePath(shape);
      ox.stroke();
      ox.lineDashOffset = 6 / pose.zoom;
      ox.strokeStyle = "#1b1b1f";
      ox.stroke();
      ox.restore();
    }
    ox.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (cursor && tool === "brush") {
      const d = Math.max(4, sizeOf(brush()) * pose.zoom);
      ox.lineWidth = 1;
      ox.strokeStyle = "rgba(255,255,255,.9)";
      ox.beginPath();
      ox.arc(cursor.x, cursor.y, d / 2, 0, Math.PI * 2);
      ox.stroke();
      ox.strokeStyle = "rgba(0,0,0,.7)";
      ox.beginPath();
      ox.arc(cursor.x, cursor.y, d / 2 + 1, 0, Math.PI * 2);
      ox.stroke();
    }
  }
  let checks: CanvasPattern | null = null;
  function drawChecks(p: Painting): void {
    if (!checks) {
      const c = makeCanvas(16, 16), x = ctxOf(c);
      x.fillStyle = "#e6e6e6";
      x.fillRect(0, 0, 16, 16);
      x.fillStyle = "#cfcfcf";
      x.fillRect(0, 0, 8, 8);
      x.fillRect(8, 8, 8, 8);
      checks = sx.createPattern(c, "repeat");
    }
    if (checks) {
      sx.fillStyle = checks;
      sx.fillRect(0, 0, p.width, p.height);
    }
  }
  function tracePath(s: { kind: Tool; pts: Array<[number, number]> }): void {
    const sx = ox;
    sx.beginPath();
    const [a, b] = [s.pts[0]!, s.pts[s.pts.length - 1]!];
    if (s.kind === "rect") sx.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    else if (s.kind === "ellipse") sx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, Math.PI * 2);
    else {
      sx.moveTo(a[0], a[1]);
      for (const q of s.pts) sx.lineTo(q[0], q[1]);
      sx.closePath();
    }
  }
  let fitted = false;
  function fit(): void {
    const p = painting;
    if (!p) return;
    const r = stage.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return; // (not on the screen yet: fitted when it is)
    fitted = true;
    // the room the panels leave: the painting is fitted between the side stacks (not under them)
    let left = r.left, right = r.right;
    for (const el of stage.querySelectorAll<HTMLElement>(".pt-side > *")) {
      const b = el.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) continue;
      if (el.parentElement!.classList.contains("is-left")) left = Math.max(left, b.right);
      else right = Math.min(right, b.left);
    }
    if (right - left < r.width * 0.4) [left, right] = [r.left, r.right]; // (a small screen's panels are a sheet over the stage)
    const k = Math.min((right - left - 48) / p.width, (r.height - 48) / p.height);
    pose = { ...pose, cx: p.width / 2, cy: p.height / 2, zoom: clamp(Number.isFinite(k) && k > 0 ? k : 1, 0.02, 32) };
    const d = (left + right) / 2 - (r.left + r.width / 2);
    if (Math.abs(d) > 1) [pose.cx, pose.cy] = toPainting(r.left + r.width / 2 - d, r.top + r.height / 2);
    redraw();
  }
  const zoomAt = (k: number, clientX?: number, clientY?: number): void => {
    const r = stage.getBoundingClientRect();
    const cx = clientX ?? r.left + r.width / 2, cy = clientY ?? r.top + r.height / 2;
    const [bx, by] = toPainting(cx, cy);
    pose.zoom = clamp(pose.zoom * k, 0.02, 32);
    const [ax, ay] = toPainting(cx, cy);
    pose.cx += bx - ax;
    pose.cy += by - ay;
    redraw();
  };
  new ResizeObserver(() => (fitted ? redraw() : fit())).observe(stage);
  // view-state: (the marching ants march while there is a selection, as long as nothing is being drawn)
  window.setInterval(() => shown && painting?.selection && !live && redrawOver(), 125);

  // ---- painting with the pen
  let live: { s: StrokeSession; stab: Stabilizer; token: string; pointer: number; last: StrokePoint } | null = null;
  let strokeCount = 0;
  let penSeen = 0;
  const pressureOf = (e: PointerEvent): number => (e.pointerType === "pen" ? clamp(e.pressure, 0, 1) : 1);
  const styleNow = (): Parameters<Painting["begin"]>[0] => ({ brush: brush(), size: sizeOf(brush()), opacity: opacityOf(brush()), colour: prefs.colour, erase: eraser, curve: prefs.curve });

  function startStroke(e: PointerEvent): void {
    const p = painting;
    if (!p) return;
    const s = p.begin(styleNow());
    if (typeof s === "string") {
      host.say(s);
      return;
    }
    const stab = new Stabilizer(prefs.stabilizer, 1.5);
    const [x, y] = toPainting(e.clientX, e.clientY);
    const pt = stab.push(x, y, pressureOf(e));
    live = { s, stab, token: `s${++strokeCount}${Date.now().toString(36)}`, pointer: e.pointerId, last: pt };
    s.add([pt]);
    redraw();
  }
  function moveStroke(e: PointerEvent): void {
    if (!live || e.pointerId !== live.pointer) return;
    const evs = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    const pts: StrokePoint[] = [];
    for (const ev of evs.length ? evs : [e]) {
      const [x, y] = toPainting(ev.clientX, ev.clientY);
      pts.push(live.stab.push(x, y, pressureOf(ev)));
    }
    live.last = pts[pts.length - 1] ?? live.last;
    live.s.add(pts); // (its box is drawn again when the painting says it changed)
  }
  /** How long the last lift took, in ms: the command reaching the view, the stroke kept, the preferences, the panels (for the speed test). */
  let lift = { sent: 0, stroke: 0, prefs: 0, panels: 0 };
  let liftAt = 0;
  function endStroke(e: PointerEvent | null): void {
    if (!live) return;
    const l = live;
    if (e) {
      const [x, y] = toPainting(e.clientX, e.clientY);
      l.s.add(l.stab.finish(x, y, l.last[2]));
    }
    liftAt = performance.now();
    // the stroke is kept by its command: its points, and the token that says this view painted it already
    host.runCommand("stroke", { points: l.s.points.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100, Math.round(q[2] * 1000) / 1000]), token: l.token });
    if (live === l) {
      // (the command did not take it: thrown away)
      l.s.cancel();
      live = null;
    }
  }
  function cancelStroke(): void {
    if (!live) return;
    live.s.cancel();
    live = null;
    redraw();
  }

  // ---- pointers
  let pan: { x: number; y: number; cx: number; cy: number; rotate?: { a0: number; start: number } } | null = null;
  let sizing: { x: number; size: number } | null = null;
  let space = false;
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; a: number; mx: number; my: number; zoom: number; angle: number; cx: number; cy: number; at: number; moved: boolean } | null = null;
  let hold = 0;

  // commands: painting.stroke, painting.select, painting.pickColour, painting.size (each at the end of its gesture)
  surface.addEventListener("pointerdown", (e) => {
    surface.focus({ preventScroll: true });
    if (e.pointerType === "pen") penSeen = Date.now();
    if (e.pointerType === "touch") {
      if (Date.now() - penSeen < 3000) return touchNav(e); // (the palm, while a pen is used)
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        cancelStroke();
        clearTimeout(hold);
        startPinch();
        return;
      }
      if (touches.size > 2) return;
      // a long press with one finger: the brush pie
      hold = window.setTimeout(() => {
        if (live && live.s.points.length < 4) {
          cancelStroke();
          openPie("brushes", e.clientX, e.clientY, true);
        }
      }, 550);
    }
    if (e.button === 2) return;
    if (e.button === 1 || space) {
      const r = space && e.shiftKey ? { a0: Math.atan2(e.clientY - stageMid().y, e.clientX - stageMid().x), start: pose.angle } : undefined;
      pan = { x: e.clientX, y: e.clientY, cx: pose.cx, cy: pose.cy, ...(r ? { rotate: r } : {}) };
      capture(e.pointerId);
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    capture(e.pointerId);
    if (tool === "brush" && e.altKey && !e.shiftKey) {
      const [x, y] = toPainting(e.clientX, e.clientY);
      host.runCommand("pickColour", { x, y });
      return;
    }
    if (tool === "brush" && e.shiftKey) {
      sizing = { x: e.clientX, size: sizeOf(brush()) };
      surface.classList.add("is-sizing");
      return;
    }
    if (tool === "brush") return startStroke(e);
    selectMode = e.shiftKey && e.altKey ? "intersect" : e.shiftKey ? "add" : e.altKey ? "subtract" : "replace";
    shape = { kind: tool, pts: [toPainting(e.clientX, e.clientY)] };
    syncValues();
  });
  /** Keep the pointer's moves while it is down (a pointer the browser does not know, as a test's, is followed without). */
  const capture = (id: number): void => {
    try {
      surface.setPointerCapture(id);
    } catch {
      // (nothing to capture)
    }
  };
  const stageMid = (): { x: number; y: number } => {
    const r = stage.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  surface.addEventListener("pointermove", (e) => {
    const r = stage.getBoundingClientRect();
    // (while Shift and a drag change the size, the brush outline stays where the drag began and grows or shrinks there)
    if (!sizing) cursor = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (e.pointerType === "touch" && touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch) return movePinch();
      if (live && Math.hypot(e.movementX, e.movementY) > 2) clearTimeout(hold);
    }
    if (pan) {
      if (pan.rotate) {
        const m = stageMid(), a = Math.atan2(e.clientY - m.y, e.clientX - m.x);
        let deg = pan.rotate.start + ((a - pan.rotate.a0) * 180) / Math.PI;
        if (e.ctrlKey) deg = Math.round(deg / 15) * 15;
        pose.angle = ((deg % 360) + 360) % 360;
      } else {
        const k = new DOMMatrix().rotate(pose.angle).scale(pose.zoom * (pose.mirror ? -1 : 1), pose.zoom).inverse();
        const d = k.transformPoint(new DOMPoint(e.clientX - pan.x, e.clientY - pan.y));
        const o = k.transformPoint(new DOMPoint(0, 0));
        pose.cx = pan.cx - (d.x - o.x);
        pose.cy = pan.cy - (d.y - o.y);
      }
      return redraw();
    }
    if (sizing) {
      const px = clamp(Math.round((sizing.size + (e.clientX - sizing.x) / Math.max(0.05, pose.zoom)) * 10) / 10, 1, 1000);
      prefs.sizes[prefs.brush] = px; // (shown as it is dragged; kept by painting.size when let go)
      syncValues();
      return redrawOver();
    }
    if (shape) {
      const q = toPainting(e.clientX, e.clientY);
      if (shape.kind === "lasso") shape.pts.push(q);
      else shape.pts[1] = q;
      return redrawOver();
    }
    redrawOver();
    if (live) moveStroke(e);
  });
  const up = (e: PointerEvent): void => {
    clearTimeout(hold);
    if (e.pointerType === "touch") {
      const wasPinch = pinch;
      touches.delete(e.pointerId);
      if (wasPinch) {
        if (touches.size < 2) {
          pinch = null;
          // a quick tap with two fingers: undo
          if (!wasPinch.moved && Date.now() - wasPinch.at < 300) host.runCommand("undo");
        }
        return;
      }
    }
    if (pan) {
      pan = null;
      return;
    }
    if (sizing) {
      sizing = null;
      surface.classList.remove("is-sizing");
      host.runCommand("size", { px: sizeOf(brush()) });
      return;
    }
    if (shape) {
      const s = shape;
      shape = null;
      const [a, b] = [s.pts[0]!, s.pts[s.pts.length - 1]!];
      const geo = s.kind === "lasso" ? { kind: "lasso", points: s.pts.map((q) => [Math.round(q[0]), Math.round(q[1])]) } : { kind: s.kind, x: Math.round(Math.min(a[0], b[0])), y: Math.round(Math.min(a[1], b[1])), w: Math.round(Math.abs(b[0] - a[0])), h: Math.round(Math.abs(b[1] - a[1])) };
      if (s.kind === "lasso" ? s.pts.length > 2 : geo.w! > 1 && geo.h! > 1) host.runCommand("select", { shape: geo, mode: selectMode });
      else if (selectMode === "replace" && painting?.selection) host.runCommand("selectNone");
      selectMode = "replace";
      redraw();
      return;
    }
    endStroke(e);
  };
  // commands: painting.stroke, painting.select, painting.size, painting.undo (the gesture's end: `up`)
  surface.addEventListener("pointerup", up);
  // view-state: (a stroke the system took away, a palm or a gesture of its own, is thrown away)
  surface.addEventListener("pointercancel", (e) => {
    touches.delete(e.pointerId);
    pinch = null;
    pan = null;
    sizing = null;
    surface.classList.remove("is-sizing");
    shape = null;
    cancelStroke();
  });
  surface.addEventListener("pointerleave", () => {
    cursor = null;
    redrawOver();
  });
  function touchNav(e: PointerEvent): void {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) startPinch();
  }
  function startPinch(): void {
    const [a, b] = [...touches.values()];
    if (!a || !b) return;
    pinch = { d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, zoom: pose.zoom, angle: pose.angle, cx: pose.cx, cy: pose.cy, at: Date.now(), moved: false };
  }
  function movePinch(): void {
    const [a, b] = [...touches.values()];
    if (!a || !b || !pinch) return;
    const d = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (Math.abs(d - pinch.d) > 6 || Math.hypot(mx - pinch.mx, my - pinch.my) > 6) pinch.moved = true;
    const start = { ...pose, cx: pinch.cx, cy: pinch.cy, zoom: pinch.zoom, angle: pinch.angle };
    pose = start;
    const [px, py] = toPainting(pinch.mx, pinch.my);
    pose = { ...start, zoom: clamp(pinch.zoom * (d / Math.max(1, pinch.d)), 0.02, 32), angle: pinch.angle + ((ang - pinch.a) * 180) / Math.PI };
    const [qx, qy] = toPainting(mx, my);
    pose.cx += px - qx;
    pose.cy += py - qy;
    redraw();
  }
  // view-state: (the wheel zooms the view at the pointer; Shift turns it)
  surface.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (e.shiftKey && !e.ctrlKey) {
      pose.angle = (((pose.angle + Math.sign(e.deltaY || e.deltaX) * 5) % 360) + 360) % 360;
      return redraw();
    }
    zoomAt(Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.01 : 0.0025)), e.clientX, e.clientY);
  }, { passive: false });
  // commands: painting.palette (right-click opens the pop-up palette at the pen)
  surface.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    lastPointer = { x: e.clientX, y: e.clientY };
    host.runCommand("palette");
  });
  let lastPointer = { x: 0, y: 0 };
  // view-state: (where the pointer is, for what opens at it)
  root.addEventListener("pointermove", (e) => (lastPointer = { x: e.clientX, y: e.clientY }));

  // ---- the touch bar's hold-to-erase
  const holdErase = root.querySelector<HTMLElement>("[data-hold-erase]")!;
  // commands: painting.eraser (on while held)
  holdErase.addEventListener("pointerdown", () => host.runCommand("eraser", { on: true }));
  // commands: painting.eraser (off when let go)
  holdErase.addEventListener("pointerup", () => host.runCommand("eraser", { on: false }));

  // ---- pies and the pop-up palette
  const ring = document.createElement("div");
  ring.className = "pt-ring";
  ring.hidden = true;
  ring.dataset["testid"] = "painting-ring";
  root.append(ring);
  type Slice = { label: string; icon?: string; pic?: Canvas; swatch?: string; bare?: boolean; run: () => void; command: string };
  let slices: Slice[] = [];
  let pieAt = { x: 0, y: 0 };
  let pieKind = "";
  let chosen = -1;
  function openRing(kind: string, x: number, y: number, list: Slice[], centre = ""): void {
    slices = list;
    pieKind = kind;
    chosen = -1;
    const r = root.getBoundingClientRect();
    pieAt = { x: clamp(x, r.left + 165, r.right - 165), y: clamp(y, r.top + 165, r.bottom - 165) };
    const radius = kind === "palette" ? 122 : Math.max(100, list.length * 14);
    ring.style.left = `${pieAt.x - r.left}px`;
    ring.style.top = `${pieAt.y - r.top}px`;
    ring.dataset["kind"] = kind;
    ring.innerHTML = `<div class="pt-ring-centre">${centre}</div>${list.map((s, i) => {
      const a = (i / list.length) * Math.PI * 2 - Math.PI / 2;
      return `<button type="button" class="pt-slice${s.bare ? " is-bare" : ""}" data-slice="${i}" style="--pt-x:${(Math.cos(a) * radius).toFixed(1)}px;--pt-y:${(Math.sin(a) * radius).toFixed(1)}px${s.swatch ? `;--pt-swatch:${s.swatch}` : ""}" aria-label="${esc(s.label)}" title="${esc(s.label)}">${s.icon ? I(s.icon) : ""}${s.bare ? "" : `<span>${esc(s.label)}</span>`}</button>`;
    }).join("")}`;
    list.forEach((s, i) => s.pic && ring.querySelector(`[data-slice="${i}"]`)?.prepend(s.pic));
    ring.hidden = false;
  }
  const closeRing = (): void => {
    const had = ring.contains(document.activeElement);
    ring.hidden = true;
    pieKind = "";
    if (had && shown) surface.focus({ preventScroll: true });
  };
  function pieHover(x: number, y: number): void {
    const dx = x - pieAt.x, dy = y - pieAt.y;
    chosen = Math.hypot(dx, dy) < 30 ? -1 : Math.round((((Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI * 2)) * slices.length + slices.length) % slices.length) % slices.length;
    for (const b of ring.querySelectorAll<HTMLElement>("[data-slice]")) b.classList.toggle("is-chosen", Number(b.dataset["slice"]) === chosen);
  }
  const brushSlices = (): Slice[] => PIE_BRUSHES.map((id) => brushById(id)!).map((b) => ({ label: b.name, pic: brushPreview(b, 72, 24), run: () => host.runCommand("brush", { id: b.id }), command: "painting.brush" }));
  const panelSlices = (): Slice[] => PANELS.map((p) => ({ label: p.title, icon: ({ brushes: "penBrush", colour: "palette", layers: "layers", versions: "history", recorder: "film" } as const)[p.id], run: () => host.runCommand("panel", { panel: p.id }), command: "painting.panel" }));
  function openPie(kind: "brushes" | "panels", x: number, y: number, touch = false): void {
    openRing(kind, x, y, kind === "brushes" ? brushSlices() : panelSlices(), touch ? "Slide and lift" : "");
  }
  function openPalette(x: number, y: number): void {
    const list = STARTER_BRUSHES.map((b) => ({ label: b.name, pic: brushPreview(b, 56, 22), bare: true, run: () => host.runCommand("brush", { id: b.id }), command: "painting.brush" }));
    const recent = prefs.recent.slice(0, 8);
    const view = ([["rotateLeft", "rotateCcw", "Turn left"], ["mirror", "mirrorView", "Mirror"], ["rotateRight", "rotateCwSquare", "Turn right"], ["fit", "maximize", "Fit"]] as const)
      .map(([act, icon, label]) => `<button type="button" class="pt-btn" data-ring-act="${act}" aria-label="${label}" title="${label}">${I(icon)}</button>`).join("");
    openRing("palette", x, y, list, `<div class="pt-ring-colours"><span class="pt-swatch is-main" style="--pt-swatch:${prefs.colour}"></span>${recent.map((c) => `<button type="button" class="pt-chip" data-ring-hex="${c}" style="--pt-swatch:${c}" aria-label="${c}" title="${c}"></button>`).join("")}</div><div class="pt-ring-view">${view}</div>`);
    ring.querySelector(`[data-slice="${STARTER_BRUSHES.findIndex((b) => b.id === prefs.brush)}"]`)?.classList.add("is-current");
  }
  // commands: the chosen slice's command, painting.colour (a colour of the palette)
  ring.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const act = t.closest<HTMLElement>("[data-ring-act]")?.dataset["ringAct"];
    if (act) {
      host.runCommand(act as PaintingAction);
      return closeRing();
    }
    const hex = t.closest<HTMLElement>("[data-ring-hex]")?.dataset["ringHex"];
    if (hex) {
      host.runCommand("colour", { hex });
      return closeRing();
    }
    const i = t.closest<HTMLElement>("[data-slice]")?.dataset["slice"];
    if (i === undefined) return;
    const s = slices[Number(i)];
    closeRing();
    s?.run();
  });
  // view-state: (a press outside the palette closes it)
  document.addEventListener("pointerdown", (e) => {
    if (!ring.hidden && !ring.contains(e.target as Node) && pieKind === "palette") closeRing();
  }, true);
  // view-state: (a slice is chosen by moving toward it while the key or the finger is held)
  document.addEventListener("pointermove", (e) => {
    if (!ring.hidden && pieKind !== "palette") pieHover(e.clientX, e.clientY);
  });
  // commands: the slice moved to, when the finger is lifted (a long press's pie)
  document.addEventListener("pointerup", () => {
    if (ring.hidden || pieKind === "palette" || heldKey) return;
    const s = slices[chosen];
    closeRing();
    s?.run();
  });

  // ---- keys
  let heldKey = "";
  let eDown = 0;
  let oDown = 0;
  const KEY_ACTS: Record<string, PaintingAction> = { "4": "rotateLeft", "6": "rotateRight", "5": "rotateReset", m: "mirror", "0": "fit", "1": "actualSize", "+": "zoomIn", "=": "zoomIn", "-": "zoomOut", x: "swap", delete: "clear", backspace: "clear" };
  /** Whether a key is the view's: while it is shown, wherever the focus is but in a field, a dialog or a menu of the page's. */
  const ours = (e: KeyboardEvent): boolean => {
    const t = e.target as HTMLElement | null;
    if (!shown || !t) return false;
    // (a field typed in keeps its keys; a slider or a list keeps its arrows and letters, but Ctrl+Z and the other Ctrl keys are the view's,
    // so undo works whatever was touched last)
    if (t.closest?.('textarea, [contenteditable]:not([contenteditable="false"]), input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=color])')) return false;
    if (!(e.ctrlKey || e.metaKey) && t.closest?.("select, input, button")) return false;
    if (t.closest?.("dialog, .pop-menu, .lib-pick")) return false;
    return root.contains(t) || t === document.body || !t.closest?.("#nav, .layers-panel, #notices, [role=dialog]");
  };
  // commands: painting.<action> (each key runs its action), the pies' commands when their key is let go
  document.addEventListener("keydown", (e) => {
    if (!ours(e)) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    e.stopPropagation();
    if (k === " ") {
      space = true;
      e.preventDefault();
      return;
    }
    if (k === "escape") {
      // view-state: (Escape closes the palette or a pie, and drops a selection being drawn)
      if (!ring.hidden) closeRing();
      if (shape) {
        shape = null;
        redraw();
      }
      return;
    }
    if (mod && k === "z") host.runCommand(e.shiftKey ? "redo" : "undo");
    else if (mod && k === "y") host.runCommand("redo");
    else if (mod && k === "s") host.runCommand(e.altKey ? "checkpoint" : "save");
    else if (mod && k === "a") host.runCommand(e.shiftKey ? "selectNone" : "selectAll");
    else if (mod && k === "i") host.runCommand("selectInvert");
    else if (mod && k === "j") host.runCommand("layerDuplicate");
    else if (mod && k === "e") host.runCommand("layerMerge");
    else if (mod && k === "g") host.runCommand("layerGroup");
    else if (mod && e.shiftKey && k === "n") host.runCommand("layerNew");
    else if (mod && k === "]") host.runCommand("layerUp");
    else if (mod && k === "[") host.runCommand("layerDown");
    else if (mod) return;
    else if (e.repeat) {
      /* held keys act once */
    } else if (k === "e") {
      eDown = Date.now();
      host.runCommand("eraser", {});
    } else if (k === "o") oDown = Date.now();
    else if (k === "q" || k === "w") {
      heldKey = k;
      openPie(k === "q" ? "brushes" : "panels", lastPointer.x, lastPointer.y);
    } else if (k === "h") {
      // Peek: the painting without the active layer while held
      if (painting) {
        painting.peek = new Set([painting.active]);
        painting.recompose(null);
      }
    } else if (k === "[" || k === "]") host.runCommand("size", { px: clamp(Math.round(sizeOf(brush()) * (k === "]" ? 1.15 : 1 / 1.15) * 10) / 10, 1, 1000) });
    else if (k === "b" || k === "r" || k === "j" || k === "l") host.runCommand("tool", { tool: { b: "brush", r: "rect", j: "ellipse", l: "lasso" }[k] });
    else if (k === "backspace" && e.shiftKey) host.runCommand("fill");
    else if (KEY_ACTS[k]) host.runCommand(KEY_ACTS[k]!);
    else return;
    e.preventDefault();
  });
  // commands: painting.eraser (E held: back when let go), painting.opacityCycle (O tapped), the pie's slice (its key let go)
  document.addEventListener("keyup", (e) => {
    if (!shown) return;
    const k = e.key.toLowerCase();
    if (k === " ") space = false;
    if (k === "e" && eDown && Date.now() - eDown > 300) host.runCommand("eraser", {});
    if (k === "e") eDown = 0;
    if (k === "o" && oDown) {
      host.runCommand("opacityCycle", Date.now() - oDown > 500 ? { first: true } : {});
      oDown = 0;
    }
    if (k === "h" && painting?.peek.size) {
      painting.peek = new Set();
      painting.recompose(null);
    }
    if (heldKey === k) {
      heldKey = "";
      const s = slices[chosen];
      closeRing();
      s?.run();
    }
  });
  // view-state: (keys held when the window loses focus are let go)
  window.addEventListener("blur", () => {
    space = false;
    heldKey = "";
    if (!ring.hidden && pieKind !== "palette") closeRing();
  });

  // ---- drawing the parts when the painting changes
  let thumbTimer = 0;
  function onPainting(box: Box | null): void {
    if (box === null) {
      ants = null;
      redraw();
    } else redrawBox(box);
    clearTimeout(thumbTimer);
    thumbTimer = window.setTimeout(drawThumbs, 250);
  }
  function refresh(): void {
    syncValues();
    drawLayers();
    drawVersions();
    drawColours();
    redraw();
  }

  // ---- actions
  const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
  const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const layerArg = (o: Record<string, unknown>): string => str(o["layer"]) ?? painting?.active ?? "";
  const changed = (): void => {
    unsaved = true;
    recorder.afterStroke(painting!);
    refresh();
  };

  function act(a: PaintingAction, o: Record<string, unknown>, allowPaint: boolean): Done {
    const p = painting;
    const needs = (): Done | null => (p ? null : fail("No painting is open."));
    switch (a) {
      case "stroke": {
        if (!allowPaint) return fail("Painting strokes is for people; AI agents may paint only in a test setup.");
        const n = needs();
        if (n) return n;
        const pts = cleanPoints(o["points"]);
        if (!pts) return fail('"points" is a list of [x, y, pressure] in the painting\'s px.');
        const token = str(o["token"]);
        const t0 = performance.now();
        if (token && live?.token === token) {
          const l = live;
          live = null;
          p!.change("Stroke", () => l.s.end(), 1);
        } else {
          const b = str(o["brush"]) ? brushById(str(o["brush"])!) : brush();
          if (!b) return fail(`There is no brush “${str(o["brush"])}”. The brushes: ${STARTER_BRUSHES.map((x) => x.id).join(", ")}.`);
          const colour = str(o["colour"]);
          if (colour !== undefined && !HEX.test(colour)) return fail('"colour" is #rrggbb.');
          const s = p!.begin({ brush: b, size: clamp(num(o["size"]) ?? sizeOf(b), 1, 1000), opacity: clamp(num(o["opacity"]) ?? opacityOf(b), 0, 1), colour: colour ?? prefs.colour, erase: o["erase"] === undefined ? eraser : o["erase"] === true, curve: prefs.curve });
          if (typeof s === "string") return fail(s);
          p!.change("Stroke", () => (s.add(pts), s.end()), 1);
        }
        const t1 = performance.now();
        if (!eraser) used(prefs.colour);
        keep();
        const t2 = performance.now();
        changed();
        lift = { stroke: Math.round(t1 - t0), prefs: Math.round(t2 - t1), panels: Math.round(performance.now() - t2), sent: Math.round(t0 - liftAt) };
        return ok;
      }
      case "fill":
      case "clear": {
        if (!allowPaint) return fail("Fill and clear are for people; AI agents may change pixels only in a test setup.");
        const n = needs();
        if (n) return n;
        const colour = str(o["colour"]) ?? prefs.colour;
        if (!HEX.test(colour)) return fail('"colour" is #rrggbb.');
        const r = a === "fill" ? ops.fill(p!, layerArg(o), colour) : ops.clear(p!, layerArg(o));
        if (r.ok) changed();
        return r;
      }
      case "undo":
      case "redo": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const t = a === "undo" ? p!.undo() : p!.redo();
        if (!t) return fail(a === "undo" ? "Nothing to undo." : "Nothing to redo.");
        unsaved = true;
        refresh();
        return { ok: true, what: t };
      }
      case "brush": {
        const b = brushById(str(o["id"]) ?? "");
        if (!b) return fail(`There is no such brush. The brushes: ${STARTER_BRUSHES.map((x) => x.id).join(", ")}.`);
        prefs.brush = b.id;
        if (tool !== "brush") tool = "brush";
        keep();
        syncValues();
        redraw();
        return { ok: true, what: b.name };
      }
      case "size": {
        const px = num(o["px"]);
        if (px === undefined) return fail('"px" is a number.');
        prefs.sizes[prefs.brush] = clamp(Math.round(px * 10) / 10, 1, 1000);
        keep();
        syncValues();
        redraw();
        return ok;
      }
      case "opacity": {
        const v = num(o["value"]);
        if (v === undefined) return fail('"value" is from 0 to 1.');
        prefs.opacities[prefs.brush] = clamp(v, 0.01, 1);
        keep();
        syncValues();
        return ok;
      }
      case "opacityCycle": {
        const now = opacityOf(brush());
        const i = OPACITY_STEPS.findIndex((v) => Math.abs(v - now) < 0.02);
        prefs.opacities[prefs.brush] = o["first"] === true ? 1 : OPACITY_STEPS[(i + 1) % OPACITY_STEPS.length]!;
        keep();
        syncValues();
        host.say(`Opacity ${Math.round(opacityOf(brush()) * 100)} %`);
        return ok;
      }
      case "colour": {
        const hex = str(o["hex"])?.toLowerCase();
        if (!hex || !HEX.test(hex)) return fail('"hex" is #rrggbb.');
        prefs.colour = hex;
        showPicked(hex);
        previews.clear();
        keep();
        drawColours();
        return ok;
      }
      case "swap": {
        [prefs.colour, prefs.second] = [prefs.second, prefs.colour];
        showPicked(prefs.colour);
        keep();
        drawColours();
        return ok;
      }
      case "pickColour": {
        const n = needs();
        if (n) return n;
        const x = num(o["x"]), y = num(o["y"]);
        if (x === undefined || y === undefined) return fail('"x" and "y" are numbers.');
        const hex = p!.colourAt(x, y);
        if (!hex) return fail("There is no colour there.");
        prefs.colour = hex;
        showPicked(hex);
        keep();
        drawColours();
        return { ok: true, what: hex };
      }
      case "eraser": {
        eraser = typeof o["on"] === "boolean" ? o["on"] : !eraser;
        if (tool !== "brush") tool = "brush";
        syncValues();
        return ok;
      }
      case "curve": {
        const raw = o["points"];
        const c = Array.isArray(raw) && raw.length === 0 ? DEFAULT_CURVE : cleanCurve(raw);
        if (!c) return fail('"points" is a list of 2 to 8 [pressure, value] pairs from 0 to 1.');
        prefs.curve = c;
        keep();
        drawCurve();
        return ok;
      }
      case "stabilizer": {
        const v = num(o["value"]);
        if (v === undefined) return fail('"value" is from 0 to 1.');
        prefs.stabilizer = clamp(v, 0, 1);
        keep();
        drawBrushes();
        return ok;
      }
      case "tool": {
        const t = str(o["tool"]) as Tool | undefined;
        if (!t || !TOOLS.some((x) => x.id === t)) return fail('"tool" is brush, rect, ellipse or lasso.');
        tool = t;
        syncValues();
        redraw();
        return ok;
      }
      case "layerNew":
      case "layerGroup":
      case "layerUngroup":
      case "layerDuplicate":
      case "layerMerge":
      case "layerDelete":
      case "layerUp":
      case "layerDown":
      case "layerSet":
      case "select":
      case "selectOpaque":
      case "selectAll":
      case "selectNone":
      case "selectInvert": {
        const n = needs();
        if (n) return n;
        const id = layerArg(o), mode = (str(o["mode"]) ?? "replace") as SelectMode;
        if (!["replace", "add", "subtract", "intersect"].includes(mode)) return fail('"mode" is replace, add, subtract or intersect.');
        let r: Done;
        if (a === "layerNew") r = ops.addLayer(p!, str(o["name"]));
        else if (a === "layerGroup") {
          const f = p!.find(id);
          r = f?.node.kind === "group" ? ops.ungroup(p!, id) : ops.groupLayer(p!, id);
        } else if (a === "layerUngroup") r = ops.ungroup(p!, p!.find(id)?.node.kind === "group" ? id : (p!.find(id)?.parent?.id ?? id));
        else if (a === "layerDuplicate") r = ops.duplicateLayer(p!, id);
        else if (a === "layerMerge") r = ops.mergeDown(p!, id);
        else if (a === "layerDelete") r = ops.deleteLayer(p!, id);
        else if (a === "layerUp" || a === "layerDown") r = ops.moveLayer(p!, id, a === "layerUp" ? "up" : "down");
        else if (a === "layerSet") {
          const blend = str(o["blend"]);
          r = ops.setLayer(p!, id, {
            ...(str(o["name"]) !== undefined ? { name: str(o["name"])! } : {}),
            ...(typeof o["visible"] === "boolean" ? { visible: o["visible"] } : {}),
            ...(typeof o["locked"] === "boolean" ? { locked: o["locked"] } : {}),
            ...(typeof o["alphaLock"] === "boolean" ? { alphaLock: o["alphaLock"] } : {}),
            ...(num(o["opacity"]) !== undefined ? { opacity: num(o["opacity"])! } : {}),
            ...(blend !== undefined ? { blend: blend as BlendMode } : {}),
          });
        } else if (a === "select") {
          const s = o["shape"] as Record<string, unknown> | undefined;
          const kind = str(s?.["kind"]);
          if (kind === "lasso") {
            const pts = Array.isArray(s?.["points"]) ? (s!["points"] as unknown[]).filter((q): q is [number, number] => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])) : [];
            r = ops.selectShape(p!, { kind: "lasso", points: pts.slice(0, 20000) }, mode);
          } else if (kind === "rect" || kind === "ellipse") {
            const [x, y, w, h] = ["x", "y", "w", "h"].map((k) => num(s?.[k]));
            if (x === undefined || y === undefined || w === undefined || h === undefined) return fail('A rectangle or ellipse has "x", "y", "w" and "h".');
            r = ops.selectShape(p!, { kind, x, y, w, h }, mode);
          } else return fail('"shape" has a "kind": rect, ellipse or lasso.');
        } else if (a === "selectOpaque") r = ops.selectOpaque(p!, id, mode);
        else if (a === "selectAll") r = ops.selectAll(p!);
        else if (a === "selectNone") r = ops.selectNone(p!);
        else r = ops.invertSelection(p!);
        if (r.ok) {
          unsaved = true;
          refresh();
        }
        return r;
      }
      case "layerPick": {
        const n = needs();
        if (n) return n;
        const r = ops.pick(p!, layerArg(o));
        if (r.ok) refresh();
        return r;
      }
      case "rotateLeft":
      case "rotateRight":
        pose.angle = (((pose.angle + (a === "rotateLeft" ? -15 : 15)) % 360) + 360) % 360;
        redraw();
        return ok;
      case "rotateReset":
        pose.angle = 0;
        redraw();
        return ok;
      case "mirror":
        pose.mirror = !pose.mirror;
        syncValues();
        redraw();
        return ok;
      case "fit":
        fit();
        return ok;
      case "actualSize":
        zoomAt(1 / pose.zoom);
        return ok;
      case "zoomIn":
      case "zoomOut":
        zoomAt(a === "zoomIn" ? 1.25 : 0.8);
        return ok;
      case "palette":
        openPalette(lastPointer.x || stageMid().x, lastPointer.y || stageMid().y);
        return ok;
      case "panel": {
        const id = str(o["panel"]) as PanelId | undefined;
        if (!id || !(id in panels)) return fail('"panel" is brushes, colour, layers, versions or recorder.');
        host.panelHere(id, lastPointer.x || stageMid().x, lastPointer.y || stageMid().y);
        return ok;
      }
      case "checkpoint": {
        const n = needs();
        if (n) return n;
        const id = layerArg(o), node = p!.find(id)?.node;
        if (!node || node.kind !== "paint") return fail("Pick a paint layer.");
        const list = p!.checkpoints.get(id) ?? [];
        const cp = p!.checkpoint(id, str(o["name"])?.trim().slice(0, 80) || `Checkpoint ${list.length + 1}`);
        if (!cp) return fail("The layer could not be kept.");
        drawVersions();
        host.say(`Checkpoint of “${node.name}” saved`);
        return { ok: true, id: cp.id };
      }
      case "checkpointBack":
      case "checkpointDelete": {
        const n = needs();
        if (n) return n;
        const id = layerArg(o), cp = str(o["id"]) ?? "";
        const done = a === "checkpointBack" ? p!.restoreCheckpoint(id, cp) : p!.dropCheckpoint(id, cp);
        if (!done) return fail("There is no such checkpoint on that layer.");
        if (a === "checkpointBack") unsaved = true;
        refresh();
        return ok;
      }
      case "record": {
        const every = num(o["every"]);
        if (every !== undefined) {
          recorder.every = clamp(Math.round(every), 1, 64);
          prefs.every = recorder.every;
          keep();
        }
        if (typeof o["on"] === "boolean" || every === undefined) {
          recorder.on = typeof o["on"] === "boolean" ? o["on"] : !recorder.on;
          if (recorder.on && p) {
            recorder.reset(p);
            if (!recorder.count) recorder.take(p);
          }
        }
        drawRecorder();
        return { ok: true, what: recorder.on ? "on" : "off" };
      }
      case "recordClear":
        recorder.clear();
        drawRecorder();
        return ok;
      case "info": {
        const n = needs();
        if (n) return n;
        const layers = p!.all();
        const mb = Math.round(((layers.filter((l) => l.kind === "paint").length + 2) * p!.width * p!.height * 4 + p!.kept * 256 * 256 * 4) / 1e6);
        return { ok: true, what: `${p!.width} × ${p!.height} px, ${layers.length} ${layers.length === 1 ? "layer" : "layers"}, about ${mb} MB in memory` };
      }
      default:
        return fail("That is done by the app.");
    }
  }

  return {
    root,
    panels,
    recorder,
    get painting() {
      return painting;
    },
    get unsaved() {
      return unsaved;
    },
    get name() {
      return name;
    },
    act,
    show(p, n) {
      cancelStroke();
      painting?.dispose();
      painting = p;
      name = n;
      unsaved = false;
      thumbs.clear();
      ants = null;
      p.onChange = onPainting;
      fitted = false;
      recorder.reset(p);
      drawBrushes();
      drawRecorder();
      refresh();
      requestAnimationFrame(fit);
    },
    saved(n) {
      name = n;
      unsaved = false;
      syncValues();
    },
    visible(on) {
      shown = on;
      if (!on) {
        cancelStroke();
        closeRing();
      } else {
        if (!fitted) requestAnimationFrame(fit);
        redraw();
        surface.focus({ preventScroll: true });
      }
    },
    brushPreview,
    pixel(x, y, layer) {
      const p = painting, c = layer ? p?.canvases.get(layer) : p?.comp;
      if (!p || !c || x < 0 || y < 0 || x >= p.width || y >= p.height) return null;
      const t = makeCanvas(1, 1), tx = t.getContext("2d", { willReadFrequently: true })!;
      tx.drawImage(c, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1);
      return [...tx.getImageData(0, 0, 1, 1).data];
    },
    selected() {
      const p = painting;
      if (!p) return 0;
      if (!p.selection) return 1;
      const t = makeCanvas(64, 64), tx = t.getContext("2d", { willReadFrequently: true })!;
      tx.drawImage(p.selection, 0, 0, 64, 64);
      const d = tx.getImageData(0, 0, 64, 64).data;
      let a = 0;
      for (let i = 3; i < d.length; i += 4) a += d[i]!;
      return a / (64 * 64 * 255);
    },
    state() {
      const p = painting;
      return {
        open: !!p,
        name,
        unsaved,
        width: p?.width ?? 0,
        height: p?.height ?? 0,
        layers: p?.all().map((n) => ({ id: n.id, name: n.name, kind: n.kind, visible: n.visible, locked: n.locked, alphaLock: n.alphaLock, opacity: n.opacity, blend: n.blend })) ?? [],
        active: p?.active ?? "",
        selection: !!p?.selection,
        undo: p?.canUndo ?? null,
        redo: p?.canRedo ?? null,
        strokes: p?.strokes ?? 0,
        lift,
        brush: prefs.brush,
        size: sizeOf(brush()),
        opacity: opacityOf(brush()),
        colour: prefs.colour,
        eraser,
        tool,
        pose: { ...pose },
        recording: recorder.on,
        frames: recorder.count,
        checkpoints: p ? (p.checkpoints.get(p.active) ?? []).map((c) => ({ id: c.id, name: c.name })) : [],
        kept: p?.kept ?? 0,
        drawn: { ...drawn },
        ring: ring.hidden ? "" : pieKind,
      };
    },
  };
}
