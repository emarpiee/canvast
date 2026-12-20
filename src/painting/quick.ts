/**
 * Quick keys: the pies, the keys that cycle through values, the keys that change a value while the pointer moves (trackers), the keys
 * that switch something on while held, the previews, the rotation dial, and the panels that open under the pointer. Every one is held on
 * a key the person chooses (Settings > Shortcuts), works while the key is down, and acts when it comes up.
 *
 * A pie opens under the pointer while its key is held: moving toward a value lights its part of the ring, and letting go of the key picks
 * it; in the middle (the dead zone) letting go does what the pie is set to (nothing, the top value, or the value picked before). Its
 * settings button (bottom right) turns on edit mode: the pie stays, its values can be dragged around, out (removed) or in from the list
 * beside it, and the tick in the middle keeps the changes. The person can make pies of their own from any pie.
 *
 * It owns no state of the painting: what it reads and changes goes through `QuickHost`. What it keeps (the pies as edited) goes to the
 * host as one JSON (the workspace's setting).
 */

export type PieKind = "brush" | "tool" | "blend" | "layerBlend" | "action" | "colour" | "opacity" | "size";
type Deadzone = "nothing" | "top" | "previous";

export interface Pie {
  id: string;
  name: string;
  kind: PieKind;
  values: string[];
  deadzone: Deadzone;
  /** Its own size and icon size, times the global ones. */
  scale: number;
  iconScale: number;
  /** Its colours: one of three tints, or the global ones. */
  tint?: "red" | "green" | "blue";
  /** A pie the person made (it can be renamed and deleted). */
  made?: boolean;
}

/** One value a pie can hold, as it shows. */
export interface QuickItem {
  value: string;
  label: string;
  icon?: string;
  pic?: () => HTMLCanvasElement;
  swatch?: string;
  text?: string;
}

export type QuickNumber = "size" | "opacity" | "zoom" | "angle" | "brushAngle";

export interface QuickHost {
  /** Where the pies and dials are shown (positioned; their places are in its own px). */
  root: HTMLElement;
  icon(name: string): string;
  /** A global setting (pieScale, quickPress, trackerSensitivity…). */
  setting(name: string): unknown;
  catalogue(kind: PieKind): QuickItem[];
  current(kind: PieKind): string;
  pick(kind: PieKind, value: string): void;
  get(n: QuickNumber): number;
  set(n: QuickNumber, v: number, done: boolean): void;
  /** Undo `steps` (redo when negative). */
  undo(steps: number): void;
  /** The paint layers, top first, and the active one. */
  layers(): string[];
  activeLayer(): string;
  pickLayer(id: string): void;
  isolate(on: boolean): void;
  flag(f: "eraser" | "alphaLock"): boolean;
  setFlag(f: "eraser" | "alphaLock", on: boolean): void;
  preview(what: "active" | "above", on: boolean): void;
  /** A panel floating in a box of its own (placed here, client px), put back where it was, and whether it shows in its place. */
  panelUnder(id: string): HTMLElement | null;
  panelBack(id: string): void;
  panelShown(id: string): boolean;
  stored(): string;
  keep(json: string): void;
  /** The pies the person made changed: their keys are listed again. */
  piesChanged(): void;
  say(text: string): void;
}

/** A quick key that is not a pie: what it is and what it changes. */
type Fixed =
  | { id: string; name: string; type: "cycle"; what: "opacity" | "tool" | "brush"; values: string[]; first: string }
  | { id: string; name: string; type: "tracker"; x?: Axis; y?: Axis; press?: "undo" | "isolate" }
  | { id: string; name: string; type: "temporary"; flag: "eraser" | "alphaLock" }
  | { id: string; name: string; type: "preview"; what: "active" | "above" }
  | { id: string; name: string; type: "rotation"; what: "angle" | "brushAngle"; ccw: boolean; offset: number; divisions: number }
  | { id: string; name: string; type: "under"; panel: string };

interface Axis {
  what: QuickNumber | "undo" | "layers";
  /** Px per step for undo and layers; for numbers, how fast they change. */
  rate: number;
  min?: number;
  max?: number;
  /** Changes by multiplying (size, zoom), not by adding. */
  times?: boolean;
  /** Px moved before it starts (on top of the global setting). */
  deadzone?: number;
}

const NUMS = (list: number[]): string[] => list.map(String);

/** The pies as they come, before the person changes them. */
export function defaultPies(brushes: readonly string[]): Pie[] {
  const p = (id: string, name: string, kind: PieKind, values: string[], deadzone: Deadzone = "nothing", tint?: Pie["tint"]): Pie => ({ id, name, kind, values, deadzone, scale: 1, iconScale: 1, ...(tint ? { tint } : {}) });
  return [
    p("pie.brushes", "Pick brush presets", "brush", brushes.slice(0, 8), "previous"),
    p("pie.brushes2", "Pick brush presets (second)", "brush", brushes.slice(8, 16), "previous"),
    p("pie.tools", "Pick tools", "tool", ["brush", "picker", "pan", "rect", "ellipse", "lasso"]),
    p("pie.blends", "Pick painting blending modes", "blend", ["normal", "overlay", "color", "multiply", "add", "screen", "darken", "lighten"], "top"),
    p("pie.layerBlends", "Create painting layer with blending mode", "layerBlend", ["normal", "erase", "overlay", "color", "multiply", "add", "screen", "darken", "lighten"]),
    p("pie.actions", "Activate action (red)", "action", ["mirror", "eraser", "alphaLock", "rotateReset", "fit"], "nothing", "red"),
    p("pie.actions2", "Activate action (green)", "action", ["checkpoint", "record", "save", "selectAll", "selectNone"], "nothing", "green"),
    p("pie.actions3", "Activate action (blue)", "action", ["layerNew", "layerVisible", "layerInherit", "alphaLock", "layerLock"], "nothing", "blue"),
    p("pie.colours", "Pick foreground colour", "colour", ["#000000", "#ffffff", "#c8553d", "#e9b44c", "#4f9d69", "#3c6e9e", "#7c5295", "#8a8a8a"]),
    p("pie.opacity", "Pick opacity", "opacity", NUMS([100, 80, 60, 50, 40, 30, 20, 10]), "top"),
    p("pie.size", "Pick brush size", "size", NUMS([3, 5, 10, 20, 40, 80, 160, 300])),
  ];
}

/** The quick keys that are not pies. */
export const FIXED: readonly Fixed[] = [
  { id: "cycle.opacity", name: "Cycle painting opacity", type: "cycle", what: "opacity", values: NUMS([70, 50, 30, 100]), first: "100" },
  { id: "cycle.selection", name: "Cycle selection tools", type: "cycle", what: "tool", values: ["lasso", "rect", "ellipse"], first: "brush" },
  { id: "cycle.brushes", name: "Cycle brush presets", type: "cycle", what: "brush", values: ["round-soft", "airbrush", "pencil"], first: "round-hard" },
  { id: "track.undo", name: "Scroll undo stack", type: "tracker", press: "undo", x: { what: "undo", rate: 40, deadzone: 100 } },
  { id: "track.layers", name: "Scroll isolated layers", type: "tracker", press: "isolate", y: { what: "layers", rate: 40 } },
  { id: "track.sizeOpacity", name: "Scroll brush size or opacity", type: "tracker", x: { what: "size", rate: 2, min: 1, max: 1000, times: true }, y: { what: "opacity", rate: 0.5, min: 0.1, max: 1 } },
  { id: "track.zoomRotate", name: "Scroll canvas zoom or rotation", type: "tracker", x: { what: "angle", rate: 0.5 }, y: { what: "zoom", rate: 0.7, min: 0.02, max: 32, times: true } },
  { id: "preview.active", name: "Preview current layer visibility", type: "preview", what: "active" },
  { id: "preview.below", name: "Preview projection below", type: "preview", what: "above" },
  { id: "temp.eraser", name: "Temporary eraser", type: "temporary", flag: "eraser" },
  { id: "temp.alpha", name: "Temporary preserve alpha", type: "temporary", flag: "alphaLock" },
  { id: "rot.canvas", name: "Rotate canvas", type: "rotation", what: "angle", ccw: false, offset: 0, divisions: 24 },
  { id: "rot.brush", name: "Rotate brush", type: "rotation", what: "brushAngle", ccw: true, offset: 90, divisions: 24 },
];

const TINTS: Record<NonNullable<Pie["tint"]>, { bg: string; active: string }> = {
  red: { bg: "rgb(95 65 65 / 0.75)", active: "rgb(200 70 70)" },
  green: { bg: "rgb(65 95 65 / 0.75)", active: "rgb(70 200 70)" },
  blue: { bg: "rgb(70 70 105 / 0.75)", active: "rgb(110 160 235)" },
};

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const KINDS: readonly PieKind[] = ["brush", "tool", "blend", "layerBlend", "action", "colour", "opacity", "size"];

/** The pies kept, checked (a broken or old list gives the defaults back for what is missing). */
export function readPies(raw: string, defaults: Pie[]): Pie[] {
  let list: unknown;
  try {
    list = JSON.parse(raw || "{}");
  } catch {
    list = {};
  }
  const kept = new Map<string, Pie>();
  const arr = (list as { pies?: unknown }).pies;
  if (Array.isArray(arr)) {
    for (const o of arr as Array<Record<string, unknown>>) {
      if (!o || typeof o.id !== "string" || !KINDS.includes(o.kind as PieKind) || !Array.isArray(o.values)) continue;
      kept.set(o.id, {
        id: o.id,
        name: typeof o.name === "string" ? o.name.slice(0, 60) : o.id,
        kind: o.kind as PieKind,
        values: (o.values as unknown[]).filter((v): v is string => typeof v === "string").slice(0, 24),
        deadzone: o.deadzone === "top" || o.deadzone === "previous" ? o.deadzone : "nothing",
        scale: typeof o.scale === "number" ? clamp(o.scale, 0.5, 2) : 1,
        iconScale: typeof o.iconScale === "number" ? clamp(o.iconScale, 0.5, 2) : 1,
        ...(o.tint === "red" || o.tint === "green" || o.tint === "blue" ? { tint: o.tint } : {}),
        ...(o.made === true ? { made: true } : {}),
      });
    }
  }
  const out = defaults.map((d) => kept.get(d.id) ?? d);
  for (const p of kept.values()) if (p.made && out.length < 40) out.push(p);
  return out;
}

export interface Quick {
  readonly pies: readonly Pie[];
  readonly fixed: readonly Fixed[];
  /** A quick key was pressed (`down`) or let go, with the pointer at x, y (client px). Answers whether it was one. */
  key(id: string, down: boolean, x: number, y: number): boolean;
  /** The right button (or a long press) opens a pie at the pointer; letting go picks. */
  openPie(id: string, x: number, y: number): void;
  release(): void;
  /** What is shown: a pie's id, "rotation", "tracker", a panel's id… or "". */
  showing(): string;
  close(): void;
  /** For tests: the pie shown, its values and the one under the pointer. */
  state(): Record<string, unknown>;
}

export function createQuick(h: QuickHost, brushes: readonly string[]): Quick {
  const defaults = defaultPies(brushes);
  let pies = readPies(h.stored(), defaults);
  const keep = (): void => h.keep(JSON.stringify({ v: 1, pies }));
  const num = (n: string, d: number): number => {
    const v = h.setting(n);
    return typeof v === "number" && Number.isFinite(v) ? v : d;
  };
  const base = (): number => Math.max(0.6, Math.max(screen.width || 1920, screen.height || 1080) / 2560);
  const pressTime = (): number => num("quickPress", 0.3) * 1000;
  /** The value each pie picked last, for "the value picked before". */
  const previous = new Map<string, string>();

  // ---- the pie on the screen
  let open: {
    pie: Pie;
    x: number;
    y: number;
    el: HTMLElement;
    R: number;
    W: number;
    dead: number;
    hover: number;
    edit: boolean;
    items: QuickItem[];
  } | null = null;
  let held: { id: string; at: number } | null = null;

  const rootXY = (x: number, y: number): [number, number] => {
    const r = h.root.getBoundingClientRect();
    return [x - r.left, y - r.top];
  };
  const itemOf = (pie: Pie, v: string): QuickItem => h.catalogue(pie.kind).find((i) => i.value === v) ?? { value: v, label: v, text: v };

  function geometry(pie: Pie): { R: number; iconR: number; W: number; dead: number; area: number; border: number } {
    const b = base(), n = Math.max(1, pie.values.length);
    const R = Math.round(165 * b * num("pieScale", 1) * pie.scale);
    const want = Math.round(50 * b * num("pieIconScale", 1) * pie.iconScale);
    const iconR = Math.min(want, Math.round((R * Math.PI) / n));
    const border = Math.max(1, Math.round(50 * b * num("pieIconScale", 1) * 0.05));
    return { R, iconR, W: R + want + border * 2, dead: Math.round(40 * b * num("pieDeadzoneScale", 1)), area: Math.round(R * 0.4), border };
  }
  /** The ring's part for one value: from the inner edge to the outside, `span` degrees round its angle (0 at the top, clockwise). */
  function wedge(cx: number, cy: number, r0: number, r1: number, mid: number, span: number): string {
    const a = ((mid - span / 2 - 90) * Math.PI) / 180, b = ((mid + span / 2 - 90) * Math.PI) / 180;
    const big = span > 180 ? 1 : 0, f = (r: number, t: number): string => `${(cx + r * Math.cos(t)).toFixed(2)} ${(cy + r * Math.sin(t)).toFixed(2)}`;
    if (span >= 359.9) return `M${f(r1, 0)}A${r1} ${r1} 0 1 1 ${f(r1, Math.PI)}A${r1} ${r1} 0 1 1 ${f(r1, 0)}ZM${f(r0, 0)}A${r0} ${r0} 0 1 0 ${f(r0, Math.PI)}A${r0} ${r0} 0 1 0 ${f(r0, 0)}Z`;
    return `M${f(r1, a)}A${r1} ${r1} 0 ${big} 1 ${f(r1, b)}L${f(r0, b)}A${r0} ${r0} 0 ${big} 0 ${f(r0, a)}Z`;
  }

  function drawPie(): void {
    if (!open) return;
    const { pie } = open;
    const g = geometry(pie), n = pie.values.length, W = g.W, span = n ? 360 / n : 360;
    open.R = g.R;
    open.W = W;
    open.dead = g.dead;
    open.items = pie.values.map((v) => itemOf(pie, v));
    const el = open.el;
    const tint = pie.tint ? TINTS[pie.tint] : null;
    const bgSet = String(h.setting("pieBackground") ?? "");
    el.style.setProperty("--pie-opacity", String(num("pieOpacity", 75) / 100));
    el.style.setProperty("--pie-active", tint?.active ?? String(h.setting("pieActive") ?? "") ?? "");
    if (tint) el.style.setProperty("--pie-bg", tint.bg);
    else if (bgSet) el.style.setProperty("--pie-bg", bgSet);
    else el.style.removeProperty("--pie-bg");
    el.style.width = el.style.height = `${W * 2}px`;
    el.style.setProperty("--pie-border", `${g.border}px`);
    const cur = h.current(pie.kind);
    const hov = open.hover;
    const inner = g.R - g.area;
    el.innerHTML = `<svg class="pt-pie-wheel" viewBox="0 0 ${W * 2} ${W * 2}" aria-hidden="true">
        <circle class="pt-pie-base" cx="${W}" cy="${W}" r="${g.R - g.area / 2}" stroke-width="${g.area + g.border / 2}"></circle>
        <circle class="pt-pie-edge" cx="${W}" cy="${W}" r="${inner}" stroke-width="${g.border}"></circle>
        <circle class="pt-pie-deco" cx="${W}" cy="${W}" r="${inner + g.border * 2}" stroke-width="${g.border * 4}"></circle>
        ${hov >= 0 && n ? `<path class="pt-pie-on" d="${wedge(W, W, inner, g.R + g.area * 0.15, hov * span, span)}"></path>
          <path class="pt-pie-on-edge" d="${wedge(W, W, g.R + g.area * 0.15 - g.border, g.R + g.area * 0.15, hov * span, span)}"></path>` : ""}
        ${open.edit ? "" : `<circle class="pt-pie-dead-a" cx="${W}" cy="${W}" r="${g.dead}"></circle><circle class="pt-pie-dead-b" cx="${W}" cy="${W}" r="${g.dead - 1}"></circle>`}
      </svg>
      ${open.items.map((it, i) => {
        const a = ((i * span - 90) * Math.PI) / 180, x = W + g.R * Math.cos(a), y = W + g.R * Math.sin(a);
        return `<div class="pt-pie-tile${it.value === cur ? " is-current" : ""}${i === hov ? " is-hover" : ""}" data-pie-i="${i}" title="${esc(it.label)}" aria-label="${esc(it.label)}" style="left:${(x - g.iconR).toFixed(1)}px;top:${(y - g.iconR).toFixed(1)}px;width:${g.iconR * 2}px;height:${g.iconR * 2}px">${it.icon ? h.icon(it.icon) : it.swatch ? `<span class="pt-pie-swatch" style="--pt-swatch:${it.swatch}"></span>` : it.pic ? "" : `<span class="pt-pie-text">${esc((it.text ?? it.label).slice(0, pie.kind === "blend" || pie.kind === "layerBlend" ? 3 : 8))}</span>`}</div>`;
      }).join("")}
      ${open.edit
        ? `<button type="button" class="pt-pie-accept" data-pie-accept aria-label="Keep the changes" title="Keep the changes" style="left:${W - g.dead}px;top:${W - g.dead}px;width:${g.dead * 2}px;height:${g.dead * 2}px">${h.icon("check")}</button>`
        : `<button type="button" class="pt-pie-gear" data-pie-gear aria-label="Edit the pie" title="Edit the pie">${h.icon("settings")}</button>`}`;
    open.items.forEach((it, i) => {
      if (!it.pic) return;
      const c = it.pic();
      c.classList.add("pt-pie-pic");
      el.querySelector(`[data-pie-i="${i}"]`)?.append(c);
    });
    const gear = el.querySelector<HTMLElement>("[data-pie-gear]");
    if (gear) {
      const s = Math.round(30 * base() * num("pieScale", 1) * pie.scale) * 2;
      Object.assign(gear.style, { width: `${s}px`, height: `${s}px`, left: `${W * 2 - s}px`, top: `${W * 2 - s}px` });
    }
    if (open.edit) drawSettings();
  }

  function openPieAt(id: string, x: number, y: number): void {
    const pie = pies.find((p) => p.id === id);
    if (!pie) return;
    closeAll();
    const el = document.createElement("div");
    el.className = "pt-pie";
    el.dataset["testid"] = "painting-pie";
    el.dataset["pie"] = id;
    el.style.setProperty("--pie-fade", `${num("pieAnimation", 0.2)}s`);
    h.root.append(el);
    const [rx, ry] = rootXY(x, y);
    open = { pie, x, y, el, R: 0, W: 0, dead: 0, hover: -1, edit: false, items: [] };
    drawPie();
    el.style.left = `${rx - open.W}px`;
    el.style.top = `${ry - open.W}px`;
    requestAnimationFrame(() => el.classList.add("is-shown"));
  }
  function hoverAt(x: number, y: number): void {
    if (!open || open.edit) return;
    const dx = x - open.x, dy = y - open.y, n = open.pie.values.length;
    let i = -1;
    if (n && Math.hypot(dx, dy) >= open.dead) {
      const deg = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
      i = Math.round(deg / (360 / n)) % n;
    }
    if (i !== open.hover) {
      open.hover = i;
      drawPie();
    }
  }
  /** Let go of the key: the value under the pointer, or what the dead zone does. Edit mode keeps the pie. */
  function pickNow(): void {
    if (!open || open.edit) return;
    const { pie, hover } = open;
    let v: string | undefined;
    if (hover >= 0) v = pie.values[hover];
    else if (pie.deadzone === "top") v = pie.values[0];
    else if (pie.deadzone === "previous") v = previous.get(pie.id);
    const now = h.current(pie.kind);
    closePie();
    if (v === undefined) return;
    if (now && now !== v) previous.set(pie.id, now);
    h.pick(pie.kind, v);
  }
  function closePie(): void {
    open?.el.remove();
    open = null;
  }

  // ---- edit mode: the pie's own settings beside it, values dragged in, out and round
  let tab: "values" | "prefs" = "values";
  let find = "";
  function drawSettings(): void {
    if (!open) return;
    const { pie } = open;
    let set = open.el.querySelector<HTMLElement>(".pt-pie-set");
    if (!set) {
      set = document.createElement("div");
      set.className = "pt-pie-set";
      set.dataset["testid"] = "painting-pie-settings";
      open.el.append(set);
    }
    const all = h.catalogue(pie.kind).filter((i) => !find || i.label.toLowerCase().includes(find.toLowerCase()));
    set.innerHTML = `<div class="seg" role="tablist"><button type="button" role="tab" data-pie-tab="values" aria-selected="${tab === "values"}">Values</button><button type="button" role="tab" data-pie-tab="prefs" aria-selected="${tab === "prefs"}">Preferences</button></div>
      ${tab === "values"
        ? `<input type="search" class="pt-pie-find" data-pie-find placeholder="Search" aria-label="Search the values" value="${esc(find)}">
           <div class="pt-pie-list">${all.map((it) => `<div class="pt-pie-tile is-small${pie.values.includes(it.value) ? " is-used" : ""}" data-pie-add="${esc(it.value)}" title="${esc(it.label)}" aria-label="${esc(it.label)}">${it.icon ? h.icon(it.icon) : it.swatch ? `<span class="pt-pie-swatch" style="--pt-swatch:${it.swatch}"></span>` : it.pic ? "" : `<span class="pt-pie-text">${esc((it.text ?? it.label).slice(0, 8))}</span>`}</div>`).join("")}</div>
           <p class="pt-hint">Drag a value into the pie; drag one out of it to take it away.</p>`
        : `${pie.made ? `<label class="pt-row"><span>Name</span><input type="text" data-pie-name maxlength="60" value="${esc(pie.name)}"></label>` : `<p class="pt-pie-name">${esc(pie.name)}</p>`}
           <label class="pt-row"><span>Pie size</span><input type="range" data-pie-scale min="0.5" max="2" step="0.05" value="${pie.scale}"></label>
           <label class="pt-row"><span>Icon size</span><input type="range" data-pie-icons min="0.5" max="2" step="0.05" value="${pie.iconScale}"></label>
           <label class="pt-row"><span>Middle</span><select data-pie-dead aria-label="What letting go in the middle does"><option value="nothing"${pie.deadzone === "nothing" ? " selected" : ""}>Do nothing</option><option value="top"${pie.deadzone === "top" ? " selected" : ""}>Pick the top value</option><option value="previous"${pie.deadzone === "previous" ? " selected" : ""}>Pick the one before</option></select></label>
           <div class="pt-pie-btns"><button type="button" data-pie-reset${pie.made ? " disabled" : ""}>Reset values</button><button type="button" data-pie-new>New pie</button>${pie.made ? `<button type="button" data-pie-delete>Delete pie</button>` : ""}</div>`}`;
    if (tab === "values") all.forEach((it) => it.pic && set!.querySelector(`[data-pie-add="${CSS.escape(it.value)}"]`)?.append(Object.assign(it.pic(), { className: "pt-pie-pic" })));
    const r = open.el.getBoundingClientRect(), room = h.root.getBoundingClientRect();
    const right = r.right + 300 < room.right;
    set.style.left = right ? `${open.W * 2 + 8}px` : "";
    set.style.right = right ? "" : `${open.W * 2 + 8}px`;
  }
  function editOn(): void {
    if (!open) return;
    open.edit = true;
    open.hover = -1;
    open.el.classList.add("is-edit");
    drawPie();
  }
  function accept(): void {
    keep();
    closePie();
  }
  /** Where a value dropped at (x, y) goes in the pie: its place by angle, or -1 outside it (taken away). */
  function slotAt(x: number, y: number): number {
    if (!open) return -1;
    const r = open.el.getBoundingClientRect(), cx = r.left + open.W, cy = r.top + open.W, d = Math.hypot(x - cx, y - cy);
    if (d > open.W) return -1;
    const n = open.pie.values.length;
    if (!n) return 0;
    const deg = ((Math.atan2(x - cx, -(y - cy)) * 180) / Math.PI + 360) % 360;
    return Math.round(deg / (360 / n)) % n;
  }
  let drag: { value: string; from: number; ghost: HTMLElement; moved: boolean; x0: number; y0: number } | null = null;
  // view-state: (edit mode: buttons, tabs, and the start of a drag of a value)
  h.root.addEventListener("pointerdown", (e) => {
    if (!open) return;
    const t = e.target as HTMLElement;
    if (!open.el.contains(t)) {
      if (open.edit && !t.closest(".pt-pie")) accept();
      return;
    }
    if (t.closest("[data-pie-gear]")) {
      e.preventDefault();
      return editOn();
    }
    if (t.closest("[data-pie-accept]")) {
      e.preventDefault();
      return accept();
    }
    if (!open.edit) return;
    const tabBtn = t.closest<HTMLElement>("[data-pie-tab]");
    if (tabBtn) {
      tab = tabBtn.dataset["pieTab"] as typeof tab;
      return drawSettings();
    }
    const tile = t.closest<HTMLElement>("[data-pie-i], [data-pie-add]");
    if (!tile) return;
    const from = tile.dataset["pieI"] !== undefined ? Number(tile.dataset["pieI"]) : -1;
    const value = from >= 0 ? open.pie.values[from]! : tile.dataset["pieAdd"]!;
    if (from < 0 && open.pie.values.includes(value)) return;
    const ghost = tile.cloneNode(true) as HTMLElement;
    ghost.classList.add("pt-pie-ghost");
    const b = tile.getBoundingClientRect(), [gx, gy] = rootXY(b.left, b.top);
    Object.assign(ghost.style, { left: `${gx}px`, top: `${gy}px`, width: `${b.width}px`, height: `${b.height}px` });
    ghost.hidden = true;
    h.root.append(ghost);
    drag = { value, from, ghost, moved: false, x0: e.clientX, y0: e.clientY };
    e.preventDefault();
  });
  // view-state: (a value dragged in edit mode follows the pointer)
  document.addEventListener("pointermove", (e) => {
    if (drag) {
      if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return;
      drag.moved = true;
      drag.ghost.hidden = false;
      const [gx, gy] = rootXY(e.clientX, e.clientY), w = drag.ghost.offsetWidth;
      Object.assign(drag.ghost.style, { left: `${gx - w / 2}px`, top: `${gy - w / 2}px` });
      return;
    }
    hoverAt(e.clientX, e.clientY);
    if (tracking) track(e.clientX, e.clientY);
    if (dial) turnDial(e.clientX, e.clientY);
  });
  // view-state: (a dragged value dropped: into its place, or out of the pie)
  document.addEventListener("pointerup", (e) => {
    if (!drag || !open) return;
    const d = drag;
    drag = null;
    d.ghost.remove();
    if (!d.moved) return;
    const vals = open.pie.values, at = slotAt(e.clientX, e.clientY);
    if (d.from >= 0) vals.splice(d.from, 1);
    if (at >= 0) vals.splice(Math.min(at, vals.length), 0, d.value);
    drawPie();
  });
  // view-state: (edit mode's fields)
  h.root.addEventListener("input", (e) => {
    if (!open?.edit) return;
    const t = e.target as HTMLInputElement;
    if (t.matches("[data-pie-find]")) {
      find = t.value;
      drawSettings();
      const f = open.el.querySelector<HTMLInputElement>("[data-pie-find]");
      f?.focus();
      f?.setSelectionRange(find.length, find.length);
    } else if (t.matches("[data-pie-scale]")) {
      open.pie.scale = Number(t.value);
      drawPie();
    } else if (t.matches("[data-pie-icons]")) {
      open.pie.iconScale = Number(t.value);
      drawPie();
    } else if (t.matches("[data-pie-name]")) open.pie.name = t.value.slice(0, 60) || open.pie.name;
  });
  // view-state: (edit mode's choices and buttons)
  h.root.addEventListener("change", (e) => {
    const t = e.target as HTMLSelectElement;
    if (open?.edit && t.matches("[data-pie-dead]")) open.pie.deadzone = t.value as Deadzone;
    if (open?.edit && t.matches("[data-pie-name]")) h.piesChanged();
  });
  // view-state: (edit mode's buttons: reset, a new pie like this one, delete a pie the person made)
  h.root.addEventListener("click", (e) => {
    if (!open?.edit) return;
    const t = e.target as HTMLElement;
    const pie = open.pie;
    if (t.closest("[data-pie-reset]")) {
      const d = defaults.find((x) => x.id === pie.id);
      if (d) pie.values = d.values.slice();
      drawPie();
    } else if (t.closest("[data-pie-new]")) {
      let i = 1;
      while (pies.some((p) => p.id === `pie.made${i}`)) i++;
      if (i > 24) return h.say("There are already 24 pies of your own.");
      const made: Pie = { ...pie, id: `pie.made${i}`, name: `My pie ${i}`, values: pie.values.slice(), made: true };
      delete made.tint;
      pies.push(made);
      keep();
      h.piesChanged();
      const { x, y } = open;
      closePie();
      openPieAt(made.id, x, y);
      editOn();
      tab = "prefs";
      drawSettings();
      h.say(`“${made.name}” made: give it a key in Settings > Shortcuts.`);
    } else if (t.closest("[data-pie-delete]") && pie.made) {
      pies = pies.filter((p) => p !== pie);
      keep();
      h.piesChanged();
      closePie();
      h.say(`“${pie.name}” deleted.`);
    }
  });

  // ---- cursor trackers
  let tracking: { def: Extract<Fixed, { type: "tracker" }>; x: number; y: number; start: Partial<Record<QuickNumber, number>>; steps: number; layer: number; layers: string[]; on: boolean } | null = null;
  function track(x: number, y: number): void {
    const t = tracking!;
    const sens = num("trackerSensitivity", 1), dz = num("trackerDeadzone", 0);
    const axis = (a: Axis | undefined, d: number): void => {
      if (!a) return;
      const over = Math.abs(d) - dz - (a.deadzone ?? 0);
      if (over <= 0 && !t.on) return;
      t.on = true;
      const dd = Math.sign(d) * Math.max(0, over);
      if (a.what === "undo") {
        const steps = Math.trunc(dd / (a.rate / sens));
        if (steps !== t.steps) {
          // (left undoes, right redoes)
          h.undo(t.steps - steps);
          t.steps = steps;
        }
      } else if (a.what === "layers") {
        if (!t.layers.length) return;
        const i = clamp(t.layer + Math.trunc(dd / (a.rate / sens)), 0, t.layers.length - 1);
        if (t.layers[i] !== h.activeLayer()) {
          h.pickLayer(t.layers[i]!);
          h.isolate(true);
        }
      } else {
        const s0 = t.start[a.what] ?? h.get(a.what);
        let v = a.times ? s0 * Math.pow(2, (dd * a.rate * sens) / 100) : a.what === "opacity" ? s0 + (dd * a.rate * sens) / 100 : s0 + dd * a.rate * sens;
        if (a.min !== undefined) v = Math.max(a.min, v);
        if (a.max !== undefined) v = Math.min(a.max, v);
        if (a.what === "angle") v = ((v % 360) + 360) % 360;
        h.set(a.what, v, false);
      }
    };
    axis(t.def.x, x - t.x);
    // (up is more for a vertical value: the screen's y grows downward)
    axis(t.def.y, t.def.y?.what === "layers" ? y - t.y : t.y - y);
  }

  // ---- the rotation dial
  let dial: { def: Extract<Fixed, { type: "rotation" }>; x: number; y: number; el: HTMLElement; start: number; R: number; dead: number; inner: number; value: number } | null = null;
  function drawDial(): void {
    if (!dial) return;
    const { R, dead, inner, el, def } = dial, W = R + 4;
    const toScreen = (v: number): number => (def.ccw ? def.offset - v : v + def.offset);
    const ticks = Array.from({ length: def.divisions }, (_, i) => {
      const a = (((i * 360) / def.divisions - 90) * Math.PI) / 180, r0 = inner - 6, r1 = inner;
      return `<line class="pt-dial-tick" x1="${W + r0 * Math.cos(a)}" y1="${W + r0 * Math.sin(a)}" x2="${W + r1 * Math.cos(a)}" y2="${W + r1 * Math.sin(a)}"></line>`;
    }).join("");
    const a = ((toScreen(dial.value) - 90) * Math.PI) / 180;
    el.style.width = el.style.height = `${W * 2}px`;
    el.innerHTML = `<svg viewBox="0 0 ${W * 2} ${W * 2}" aria-hidden="true">
      <circle class="pt-dial-base" cx="${W}" cy="${W}" r="${R}"></circle>
      <circle class="pt-dial-zone" cx="${W}" cy="${W}" r="${inner}"></circle>
      <circle class="pt-dial-dead" cx="${W}" cy="${W}" r="${dead}"></circle>
      ${ticks}
      <line class="pt-dial-hand" x1="${W + dead * Math.cos(a)}" y1="${W + dead * Math.sin(a)}" x2="${W + R * Math.cos(a)}" y2="${W + R * Math.sin(a)}"></line>
      <text class="pt-dial-value" x="${W}" y="${W}" text-anchor="middle" dominant-baseline="central">${Math.round(dial.value)}°</text>
    </svg>`;
  }
  function turnDial(x: number, y: number): void {
    const d = dial!, dx = x - d.x, dy = y - d.y, dist = Math.hypot(dx, dy);
    if (dist < d.dead) return; // (in the middle the value stays as it was changed)
    const screenDeg = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    let v = d.def.ccw ? d.def.offset - screenDeg : screenDeg - d.def.offset;
    v = ((v % 360) + 360) % 360;
    // between the middle and the ring: in steps; past the ring: exactly where the pointer is
    if (dist < d.inner) v = (Math.round(v / (360 / d.def.divisions)) * (360 / d.def.divisions)) % 360;
    if (Math.abs(v - d.value) < 0.01) return;
    d.value = v;
    h.set(d.def.what, v, false);
    drawDial();
  }

  // ---- panels under the pointer
  // Each panel's key floats it at the pointer: a hidden panel is shown there, a docked one taken out of its place. The same key again
  // puts it back as it was (hidden, or docked). Held for longer than a moment, letting go of the key puts it back too. A pinned panel
  // (the pin key, the pointer over it) stays where it is: its key brings it to the pointer and takes it back to its pinned place.
  // Three settings: the pointer's place in the panel remembered for the next time; the panel kept inside the window; the panel put
  // back (or back to its pinned place) when the pointer leaves it.
  interface Floating { id: string; el: HTMLElement; pinned: boolean; away: boolean; pinAt: { x: number; y: number } | null }
  const floats = new Map<string, Floating>();
  /** The pointer's place in each panel, when it is remembered. */
  const offsets = new Map<string, { x: number; y: number }>();
  /** The panel key held now, and since when (a hold longer than HOLD_MS puts the panel back when the key is let go). */
  let dockHeld: { id: string; at: number } | null = null;
  const HOLD_MS = 300;
  const on = (n: string): boolean => h.setting(n) === true;
  const live = (id: string): Floating | undefined => {
    const f = floats.get(id);
    if (f && !f.el.isConnected) floats.delete(id); // (put back some other way: its × or the Panels menu; a pin ends with it)
    return floats.get(id);
  };
  const inside = (f: Floating, x: number, y: number): boolean => {
    const r = f.el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  const place = (f: Floating, left: number, top: number): void => {
    if (on("panelKeepInside")) {
      const r = f.el.getBoundingClientRect();
      left = Math.max(0, Math.min(innerWidth - r.width, left));
      top = Math.max(0, Math.min(innerHeight - r.height, top));
    }
    f.el.style.left = `${Math.round(left)}px`;
    f.el.style.top = `${Math.round(top)}px`;
  };
  const toPointer = (f: Floating, x: number, y: number): void => {
    const off = offsets.get(f.id);
    const r = f.el.getBoundingClientRect();
    place(f, off ? x - off.x : x - r.width / 2, off ? y - off.y : y - r.height / 2);
  };
  const remember = (f: Floating, x: number, y: number): void => {
    if (!on("panelRemember")) return;
    if (inside(f, x, y)) {
      const r = f.el.getBoundingClientRect();
      offsets.set(f.id, { x: x - r.left, y: y - r.top });
    } else if (!on("panelPutBack")) offsets.delete(f.id);
  };
  const marks = (f: Floating): void => {
    if (f.pinned) f.el.dataset["pin"] = f.away ? "away" : "on";
    else delete f.el.dataset["pin"];
  };
  function putBack(f: Floating, x: number, y: number): void {
    remember(f, x, y);
    floats.delete(f.id);
    h.panelBack(f.id);
  }
  /** A pinned panel to the pointer, or back to its pinned place. */
  function swapPinned(f: Floating, x: number, y: number): void {
    if (f.away) {
      remember(f, x, y);
      if (f.pinAt) place(f, f.pinAt.x, f.pinAt.y);
      f.away = false;
    } else {
      const r = f.el.getBoundingClientRect();
      f.pinAt = { x: r.left, y: r.top };
      f.away = true;
      toPointer(f, x, y);
    }
    marks(f);
  }
  function toggleUnder(id: string, x: number, y: number): void {
    const f = live(id);
    if (f) return f.pinned ? swapPinned(f, x, y) : putBack(f, x, y);
    const el = h.panelUnder(id);
    if (!el) return;
    const g: Floating = { id, el, pinned: false, away: false, pinAt: null };
    floats.set(id, g);
    toPointer(g, x, y);
    // view-state: (with the setting on, the panel goes back once the pointer leaves it, but not while a button is held: a drag)
    el.addEventListener("pointerleave", (e) => {
      const now = live(id);
      if (!now || now.el !== el || !on("panelPutBack") || e.buttons !== 0 || inside(now, e.clientX, e.clientY)) return;
      if (!now.pinned) putBack(now, e.clientX, e.clientY);
      else if (now.away) swapPinned(now, e.clientX, e.clientY);
    });
  }
  /** The pin key: the floating panel under the pointer pinned where it is, or unpinned. */
  function pinUnder(x: number, y: number): void {
    for (const id of [...floats.keys()]) {
      const f = live(id);
      if (!f || !inside(f, x, y)) continue;
      if (f.pinned) Object.assign(f, { pinned: false, away: false, pinAt: null });
      else {
        const r = f.el.getBoundingClientRect();
        Object.assign(f, { pinned: true, away: false, pinAt: { x: r.left, y: r.top } });
      }
      marks(f);
      return;
    }
  }

  // ---- held keys
  const holds = new Map<string, { at: number; was?: boolean }>();
  function closeAll(): void {
    closePie();
    if (dial) {
      dial.el.remove();
      dial = null;
    }
    if (tracking) endTracking();
  }
  function endTracking(): void {
    if (tracking?.def.press === "isolate") h.isolate(false);
    if (tracking) for (const n of ["size", "opacity", "zoom", "angle"] as QuickNumber[]) if (tracking.start[n] !== undefined && h.get(n) !== tracking.start[n]) h.set(n, h.get(n), true);
    tracking = null;
  }

  function key(id: string, down: boolean, x: number, y: number): boolean {
    const pie = pies.find((p) => p.id === id);
    if (pie) {
      if (down) {
        if (open?.pie.id === id) return true;
        held = { id, at: Date.now() };
        openPieAt(id, x, y);
      } else if (held?.id === id) {
        held = null;
        pickNow();
      }
      return true;
    }
    if (id === "dock.pin") {
      if (down) pinUnder(x, y);
      return true;
    }
    if (id.startsWith("dock.")) {
      const panel = id.slice(5);
      if (down) {
        if (dockHeld) return true; // (the key repeating while held, or another panel's key during the hold)
        dockHeld = { id, at: Date.now() };
        toggleUnder(panel, x, y);
      } else if (dockHeld?.id === id) {
        const long = Date.now() - dockHeld.at > HOLD_MS;
        dockHeld = null;
        if (long) toggleUnder(panel, x, y);
      }
      return true;
    }
    const f = FIXED.find((q) => q.id === id);
    if (!f) return false;
    if (down) {
      if (holds.has(id)) return true;
      holds.set(id, { at: Date.now() });
      if (f.type === "cycle") {
        const cur = f.what === "opacity" ? String(Math.round(h.get("opacity") * 100)) : h.current(f.what === "tool" ? "tool" : "brush");
        const i = f.values.indexOf(cur);
        const next = f.values[(i + 1) % f.values.length]!;
        applyCycle(f, next);
      } else if (f.type === "temporary") {
        holds.get(id)!.was = h.flag(f.flag);
        h.setFlag(f.flag, !holds.get(id)!.was);
      } else if (f.type === "preview") h.preview(f.what, true);
      else if (f.type === "tracker") {
        closeAll();
        const start: Partial<Record<QuickNumber, number>> = {};
        for (const a of [f.x, f.y]) if (a && a.what !== "undo" && a.what !== "layers") start[a.what] = h.get(a.what);
        const layers = h.layers();
        tracking = { def: f, x, y, start, steps: 0, layer: Math.max(0, layers.indexOf(h.activeLayer())), layers, on: false };
        if (f.press === "undo") h.undo(1);
        if (f.press === "isolate") h.isolate(true);
      } else if (f.type === "rotation") {
        closeAll();
        const el = document.createElement("div");
        el.className = "pt-dial";
        el.dataset["testid"] = "painting-dial";
        h.root.append(el);
        const b = base(), R = Math.round(165 * b * num("pieScale", 1));
        const v = h.get(f.what);
        dial = { def: f, x, y, el, start: v, R, dead: Math.round(40 * b * num("pieDeadzoneScale", 1)), inner: Math.round(R * 0.62), value: v };
        drawDial();
        const [rx, ry] = rootXY(x, y);
        el.style.left = `${rx - R - 4}px`;
        el.style.top = `${ry - R - 4}px`;
      }
      return true;
    }
    const hold = holds.get(id);
    holds.delete(id);
    const long = !!hold && Date.now() - hold.at > pressTime();
    if (f.type === "cycle" && long) applyCycle(f, f.first);
    else if (f.type === "temporary" && long) h.setFlag(f.flag, !!hold?.was);
    else if (f.type === "preview") h.preview(f.what, false);
    else if (f.type === "tracker" && tracking?.def.id === id) endTracking();
    else if (f.type === "rotation" && dial?.def.id === id) {
      h.set(f.what, dial.value, true);
      dial.el.remove();
      dial = null;
    }
    return true;
  }
  function applyCycle(f: Extract<Fixed, { type: "cycle" }>, v: string): void {
    if (f.what === "opacity") h.set("opacity", Number(v) / 100, true);
    else h.pick(f.what === "tool" ? "tool" : "brush", v);
  }
  // view-state: (keys held when the window loses the focus are let go: nothing stays switched on)
  window.addEventListener("blur", () => {
    for (const id of [...holds.keys()]) key(id, false, 0, 0);
    if (held) {
      held = null;
      closePie();
    }
  });

  return {
    get pies() {
      return pies;
    },
    fixed: FIXED,
    key,
    openPie(id, x, y) {
      held = { id, at: Date.now() };
      openPieAt(id, x, y);
    },
    release() {
      dockHeld = null;
      if (held) {
        held = null;
        pickNow();
      }
    },
    showing() {
      return open ? open.pie.id : dial ? "rotation" : tracking ? "tracker" : [...floats.keys()].filter((id) => live(id)).join(" ");
    },
    close() {
      if (open?.edit) accept();
      closeAll(); // (floating panels stay: only their keys put them back)
    },
    state() {
      return open ? { pie: open.pie.id, values: open.pie.values.slice(), hover: open.hover, edit: open.edit } : { pie: "", under: [...floats.keys()].filter((id) => live(id)).join(" "), pinned: [...floats.values()].filter((f) => f.pinned).map((f) => `${f.id}${f.away ? "*" : ""}`).join(" "), dial: dial ? Math.round(dial.value) : null };
    },
  };
}
