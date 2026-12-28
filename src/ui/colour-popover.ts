import { MITER_LIMIT } from "../doc/path";
import { setSetting } from "../commands/settings-commands";
import { internal } from "../commands/guard";
import { formRows } from "./bar-sections";
import { popHost } from "./modal";
import type { AlignChoice, CapChoice, DashChoice, JoinChoice } from "../doc/stroke-look";
import { NOTE_CARD, NOTE_COLOURS } from "../text/text-style";
import type { Arrow } from "../doc/path";
import { createColourPicker, type Axis, type ColourPicker, type Model, type SamplerSettings, type SquareKind, type SwatchGroup, type View } from "../colour-picker/picker";
import { pagePicture, type ScreenPicture } from "../colour-picker/eyedropper";
import { desktopBridge } from "../storage/desktop-bridge";
import { copyToClipboard, flashCopied, onLongPress } from "../colour-picker/press";
import { cssOfPaint } from "../app/css-paint";
import { createGradientEditor, type GradientValue } from "../colour-picker/gradient";
import type { Gradient, Paint } from "../doc/paint";
import { angleOf, asKind, gradientFrom, isGradient, linearAt, solidOf } from "../doc/paint";
import { isTexture, newTexture, withSource } from "../doc/texture";
import { groupHeadHtml } from "./setting-rows";
import type { TexturePaint } from "../doc/texture";
import { createTextureEditor, textureHooks } from "./texture-editor";
import { esc } from "./format";
import { gradientCss } from "../assets/styles";
import { ICONS } from "./icons";
import { liveNumber } from "./live";
import { scrubNumbers } from "../colour-picker/scrub";
import { ADJUSTMENTS, BLUR_TYPES, MAX_CURVE_POINTS, MAX_LAYERS, SHADOW_START, SURFACES, type SurfaceKind, cleanAdjust, curveFn, layersOf } from "../doc/adjust";
import type { BlurType } from "../doc/adjust";
import type { Adjust, AdjustKey, Channel } from "../doc/adjust";
import type { GradientStop } from "../doc/paint";
import type { LayoutTrack } from "../doc/model";
import { swatchBackground } from "../render/ink";
import type { SettingsStore } from "../settings/settings";
import { clearRect, MENU_GAP, menuAvoid, placeMenu } from "./more-menu";
import { pickerSettingsUi } from "./setting-rows";

/**
 * The app's one colour picker (ADR 0098): the standalone picker in `src/colour-picker/`, in a popover under the button that opened it.
 * The picker itself knows nothing of the app; this file adds what is the app's: where the popover goes and how it closes, the colour
 * model and layout it opens in (device settings), the colours picked lately, and the default ink that follows the theme.
 */
const RECENT_MAX = 6;

let store: SettingsStore | null = null;
/** Give the picker the settings it keeps its model, layout and recent colours in (once, at start-up). */
export function initColourPopover(settings: SettingsStore): void {
  store = settings;
}

/** The colours picked lately, newest first (starts with the four pen colours). */
export function recentColours(): string[] {
  const text = store?.get("colour.recent") ?? "";
  return text ? text.split(",") : [];
}

/** Put a colour first in the recent list. */
export function rememberColour(hex: string): void {
  if (!store) return;
  const h = hex.toLowerCase();
  internal("the recent colours, kept as one is used", () => store!.set("colour.recent", [h, ...recentColours().filter((c) => c !== h)].slice(0, RECENT_MAX).join(",")));
}

export interface ColourPopoverOptions {
  /** Names the popover for a screen reader ("Pen colour"). */
  name: string;
  value: string;
  /** Every step of a drag or key press. */
  onInput(hex: string): void;
  /** Once, when a gesture ends or a swatch is chosen (the colour is also added to the recent list). */
  onChange?(hex: string): void;
  /** Offer transparency (the colour may be "#rrggbbaa"). */
  alpha?: boolean;
  /** A toggle above the picker for "no colour" (no fill, no outline): choosing any colour switches it off. */
  none?: { label: string; active: boolean; set(on: boolean): void };
  /** The popover closed (Escape, a press elsewhere, another popover). */
  onClose?(): void;
}

/**
 * The picker is shown whole, and covers nothing it should not: the selected things, the bar of its button, and the rest of the interface
 * (the dock, the tools, the Actions bar, the chips). It may cover the popover its button is in (a chip's): that is its parent, and the
 * room keeps the selection in view. The places tried, in order: under its button or above it (as every menu), over its parent popover,
 * beside the bar of its button, then beside the selection. It is never put over the selection; of the places that keep the selection clear,
 * the one that covers the least of the interface wins (whole matters more than a bar kept in view). When every place is over the selection it
 * stays under the bar, with a scroll. A window shorter than the picker always gives it a scroll.
 */
function place(pop: HTMLElement, anchor: HTMLElement): void {
  const edge = 8;
  pop.style.maxHeight = "";
  const room = window.innerHeight - 2 * edge;
  if (pop.offsetHeight > room) pop.style.maxHeight = `${room}px`;
  placeMenu(pop, anchor);
  const a = clearRect(anchor);
  const m = pop.getBoundingClientRect();
  type Box = { left: number; top: number; right: number; bottom: number };
  // (the popover its button is in may be covered: it is the picker's parent, and the room it frees keeps the selection in view)
  const parent = anchor.closest<HTMLElement>(".vchip-pop");
  // (the panel its button is in is kept clear too, as its bar: the picker never hides the row it was opened from)
  const home = parent ? null : anchor.closest<HTMLElement>(".dock-item, aside, dialog");
  const hud: Box[] = [...(parent ? [] : [a]), ...(home ? [home.getBoundingClientRect()] : []), ...[...document.querySelectorAll<HTMLElement>(`.rail, .dock, .ctx-wrap, #nav, .hud-controls${parent ? "" : ", .props-near"}`)].filter((el) => el.getClientRects().length > 0).map((el) => el.getBoundingClientRect())];
  const sel = menuAvoid();
  const over = (b: Box, l: number, t: number): number => Math.max(0, Math.min(l + m.width, b.right) - Math.max(l, b.left)) * Math.max(0, Math.min(t + m.height, b.bottom) - Math.max(t, b.top));
  const covers = (l: number, t: number): number => hud.reduce((sum, b) => sum + over(b, l, t), 0);
  const onSelection = (l: number, t: number): boolean => !!sel && over(sel, l, t) > 0;
  // (where every menu goes, under or over its button, is kept when it is clear of the selection and of the button's own bar: the picker
  // then stands where it always does, by what opened it)
  if (!onSelection(m.left, m.top) && (parent || over(a, m.left, m.top) === 0)) return;
  const fitY = (t: number): number => Math.max(edge, Math.min(window.innerHeight - edge - m.height, t));
  const inX = (l: number): boolean => l >= edge && l + m.width <= window.innerWidth - edge;
  const tries: Array<[number, number]> = [[m.left, m.top]];
  if (parent) {
    const pr = parent.getBoundingClientRect(); // (over its parent popover, from its corner: the selection stays clear)
    for (const l of [pr.left, pr.right - m.width]) if (inX(l)) tries.push([l, fitY(pr.top)]);
  }
  for (const l of [a.right + MENU_GAP, a.left - MENU_GAP - m.width]) if (inX(l)) tries.push([l, fitY(a.top)]);
  if (sel) for (const l of [sel.right + MENU_GAP, sel.left - MENU_GAP - m.width]) if (inX(l)) tries.push([l, fitY(sel.top)]);
  // (never over the selection; of the rest, the place that covers the least of the interface: whole is worth more than a bar kept in view)
  const fair = tries.filter(([l, t]) => !onSelection(l, t));
  const clear = fair.length ? fair.reduce((best, p) => (covers(p[0], p[1]) < covers(best[0], best[1]) ? p : best)) : undefined;
  if (!clear) {
    const top = a.bottom + MENU_GAP; // (no clear place: under the bar, with a scroll)
    pop.style.top = `${parseFloat(pop.style.top) + (top - m.top)}px`;
    pop.style.maxHeight = `${window.innerHeight - top - edge}px`;
    return;
  }
  pop.style.left = `${parseFloat(pop.style.left) + (clear[0] - m.left)}px`;
  pop.style.top = `${parseFloat(pop.style.top) + (clear[1] - m.top)}px`;
}

/** A texture's source is being picked on the canvas (ADR 0154): a press there is the pick, not a press outside, so the chooser stays. */
let picking = false;
export const holdColourPopover = (on: boolean): void => {
  // (released a moment later: the press that ended the pick is still on its way to the document, and is not a press outside)
  document.body.classList.toggle("is-choosing-source", on); // (the chooser and the bars of the shape step aside: the canvas is free)
  if (on) picking = true;
  else setTimeout(() => (picking = false));
};

let open: { pop: HTMLElement; anchor: HTMLElement; picker: { destroy(): void }; onClose: (() => void) | undefined } | null = null;

/** A second picker panel that floats beside the open one (the gradient editor of the Adjust panel's gradient map): it closes with it. */
let child: { pop: HTMLElement; destroy(): void } | null = null;

function closeChild(): void {
  if (!child) return;
  const { pop, destroy } = child;
  child = null;
  destroy();
  pop.remove();
}

/** Close the floating gradient editor of the Adjust panel (the panel was rebuilt or closed). */
export const closeAdjustChild = (): void => closeChild();

export function closeColourPopover(refocus = false): void {
  closeChild();
  if (!open) return;
  const { pop, anchor, picker, onClose } = open;
  open = null;
  picker.destroy();
  pop.remove();
  anchor.setAttribute("aria-expanded", "false");
  onClose?.();
  if (refocus && anchor.isConnected) anchor.focus();
}

/** The saved colours of the library's Styles (ADR 0120): the colours now, and saving one. Set by the app. */
export interface ColourStyleHooks {
  colours(): string[];
  save(hex: string): Promise<void>;
  gradients(): Array<{ name: string; gradient: Gradient }>;
  saveGradient(g: Gradient): Promise<void>;
  /** Open the Gradients of the Styles panel (all the saved ones, with their names). */
  showGradients(): void;
}
let styleHooks: ColourStyleHooks | null = null;
export function setColourStyles(h: ColourStyleHooks | null): void {
  styleHooks = h;
}

/** The swatches under a picker: the colours picked lately (unless its place shows its own) and the saved ones (when there are any); nothing
 *  made up. */
function swatchGroups(recent = true): SwatchGroup[] {
  const saved = styleHooks?.colours() ?? [];
  return [...(recent ? [{ label: "Recent colours", colours: recentColours() }] : []), ...(saved.length ? [{ label: "Saved colours", colours: saved }] : [])];
}

/** A small "Save colour" button: the colour as it is now goes to the Styles of the library. */
function saveColourButton(hex: () => string, after: () => void): HTMLButtonElement | null {
  if (!styleHooks) return null;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "colour-save";
  b.textContent = "Save colour";
  b.title = "Keep this colour in the Styles of the library";
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  b.addEventListener("click", () => {
    void Promise.resolve(styleHooks?.save(hex())).then(after); // (the list is drawn again once the colour is in it)
  });
  return b;
}

/** Under a gradient editor: the saved gradients as bars to pick one, and a button to save this one (Styles, ADR 0122). */
function gradientStyles(now: () => Gradient, use: (g: Gradient) => void, stop: () => string, after?: () => void): HTMLElement {
  const box = document.createElement("div");
  box.className = "gradient-styles";
  let saved = styleHooks?.gradients() ?? [];
  const render = (): void => {
    saved = styleHooks?.gradients() ?? [];
    box.innerHTML = `${saved.length ? `<div class="cp-group"><div class="cp-group-h">Saved gradients<button type="button" class="gradient-show" data-show-gradients title="Open the Gradients of the Styles panel">Show all</button></div><div class="gradient-chips" role="group" aria-label="Saved gradients">${saved.map((s, i) => `<button type="button" class="gradient-chip" data-saved="${i}" title="${esc(s.name)}" aria-label="Use the gradient ${esc(s.name)}" style="background-image:${gradientCss(s.gradient)}"></button>`).join("")}</div></div>` : ""}<button type="button" class="colour-save" data-save-gradient title="Keep this gradient in the Styles">Save gradient</button><button type="button" class="colour-save" data-save-stop title="Save this colour to Styles" aria-label="Save colour of this stop">Save stop colour</button>`;
  };
  render();
  // A saved gradient is copied as CSS by a long press, a right click or Ctrl/Cmd+C, and is not used.
  onLongPress(box, "[data-saved]", (chip) => {
    const g = saved[Number(chip.dataset["saved"])]?.gradient;
    const css = g ? cssOfPaint(g) : null;
    if (css) void copyToClipboard(css).then((ok) => ok && flashCopied(chip));
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  box.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const chip = t.closest<HTMLElement>("[data-saved]");
    if (t.closest("[data-save-stop]")) {
      void Promise.resolve(styleHooks?.save(stop().slice(0, 7))).then(() => {
        render();
        box.querySelector<HTMLElement>("[data-save-stop]")!.textContent = "Saved";
        after?.();
      });
    } else if (t.closest("[data-show-gradients]")) styleHooks?.showGradients();
    else if (chip) {
      const g = saved[Number(chip.dataset["saved"])]?.gradient;
      if (g) use(g);
    } else if (t.closest("[data-save-gradient]")) {
      void Promise.resolve(styleHooks?.saveGradient(now())).then(() => {
        render(); // (the new one is in the list of saved gradients, at its end: shown)
        box.querySelector<HTMLElement>("[data-save-gradient]")!.textContent = "Saved";
        const list = box.querySelector<HTMLElement>(".gradient-chips");
        if (list) list.scrollTop = list.scrollHeight;
        after?.();
      });
    }
  });
  return box;
}

/** Open the picker under `anchor`; a second press on the same button closes it. */
/** The eyedropper's picture: on the desktop build the whole window (its bars and panels too), else the page's canvases and pictures. */
export const windowPicture = async (): Promise<ScreenPicture> => {
  const take = desktopBridge()?.windowPicture;
  return take ? createImageBitmap(new Blob([await take()], { type: "image/png" })) : pagePicture();
};

export function openColourPopover(anchor: HTMLElement, o: ColourPopoverOptions): void {
  if (open && open.anchor === anchor) return closeColourPopover(true);
  closeColourPopover();
  installCloseRules();
  const groups = swatchGroups;
  let lastHex = o.value;
  const picker = createColourPicker({
    ...pickerPrefs(() => place(pop, anchor)), // (the layouts differ in height)
    screen: windowPicture,
    value: o.value,
    alpha: o.alpha === true,
    onInput: (hex) => {
      lastHex = hex;
      if (none?.classList.contains("is-on")) {
        o.none!.set(false);
        none.classList.remove("is-on");
        none.setAttribute("aria-pressed", "false");
      }
      o.onInput(hex);
    },
    onChange: (hex) => {
      rememberColour(hex);
      o.onChange?.(hex);
      picker.setGroups(groups());
    },
  });
  const pop = document.createElement("div");
  pop.className = "colour-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", o.name);
  // "No colour": a toggle above the picker (a fill or an outline can be left off).
  let none: HTMLButtonElement | null = null;
  if (o.none) {
    none = document.createElement("button");
    none.type = "button";
    none.className = "colour-none";
    none.textContent = o.none.label;
    none.setAttribute("aria-pressed", String(o.none.active));
    none.classList.toggle("is-on", o.none.active);
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    none.addEventListener("click", () => {
      const on = !none!.classList.contains("is-on");
      none!.classList.toggle("is-on", on);
      none!.setAttribute("aria-pressed", String(on));
      o.none!.set(on);
    });
    pop.append(none);
  }
  pop.append(picker.el);
  const saveBtn = saveColourButton(() => lastHex, () => picker.setGroups(groups()));
  if (saveBtn) pop.append(saveBtn);
  popHost().appendChild(pop);
  place(pop, anchor);
  anchor.setAttribute("aria-expanded", "true");
  open = { pop, anchor, picker, onClose: o.onClose };
  picker.el.querySelector<HTMLElement>("[role=radio][aria-checked=true]")?.focus();
}

let installed = false;
function installCloseRules(): void {
  if (installed) return;
  installed = true;
  // view-state: (a press outside closes the colour chooser)
  document.addEventListener("pointerdown", (e) => {
    const t = e.target as HTMLElement;
    if (open && !picking && !t.closest(".colour-pop") && !open.anchor.contains(t)) closeColourPopover();
  });
  // view-state: (Escape closes the colour chooser)
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && picking) return; // (the pick takes it: it ends the pick, not the chooser)
      if (e.key === "Escape" && child) {
        e.preventDefault();
        e.stopPropagation();
        closeChild();
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        e.stopPropagation();
        closeColourPopover(true);
      }
    },
    true,
  );
  window.addEventListener("resize", () => closeColourPopover());
}


// ---- Fill and outline: none, a colour, or a gradient (ADR 0100) --------------------------------------------------------------------

/** The gradient as the editor of the package takes it: an angle, or a centre and radius. */
export function gradientToValue(g: Gradient): GradientValue {
  const stops = g.stops.map((s) => ({ offset: s.o, colour: s.c }));
  return g.type === "linear" ? { type: "linear", angle: angleOf(g), cx: 0.5, cy: 0.5, r: 0.5, stops } : g.type === "angular" ? { type: "angular", angle: g.angle, cx: g.cx, cy: g.cy, r: 0.5, stops } : { type: "radial", angle: 0, cx: g.cx, cy: g.cy, r: g.r, stops };
}

/**
 * The gradient for an edited value. The shape of the gradient the person placed on the canvas is kept (an end dragged off the middle, a
 * radial centre) unless the editor changed it; the stops always follow the editor.
 */
export function gradientFromValue(prev: Gradient, v: GradientValue): Gradient {
  const stops = v.stops.map((s) => ({ o: s.offset, c: s.colour }));
  if (v.type === "linear") {
    const kept = prev.type === "linear" && Math.abs(angleOf(prev) - v.angle) < 0.5 ? prev : null;
    return kept ? { ...kept, stops } : linearAt(v.angle, stops);
  }
  if (v.type === "angular") {
    const kept = prev.type === "angular" && Math.abs(prev.cx - v.cx) < 0.005 && Math.abs(prev.cy - v.cy) < 0.005 && Math.abs(prev.angle - v.angle) < 0.5 ? prev : null;
    return kept ? { ...kept, stops } : { type: "angular", cx: v.cx, cy: v.cy, angle: v.angle % 360, stops };
  }
  const kept = prev.type === "radial" && Math.abs(prev.cx - v.cx) < 0.005 && Math.abs(prev.cy - v.cy) < 0.005 && Math.abs(prev.r - v.r) < 0.005 ? prev : null;
  // (an oval stays one, as much wider than high as it was)
  return kept ? { ...kept, stops } : { type: "radial", cx: v.cx, cy: v.cy, r: v.r, ...(prev.type === "radial" && prev.ry !== undefined ? { ry: (prev.ry * v.r) / prev.r, ...(prev.turn ? { turn: prev.turn } : {}) } : {}), stops };
}

/**
 * What every colour picker of the app keeps as the person left it: its model, layout, Sliders switch, turns and text format (settings),
 * and how it shows colours. `relayout` places it again when its height changes (another layout, the sliders shown).
 */
export function pickerPrefs(relayout: () => void, o: { recent?: boolean } = {}) {
  return {
    model: store?.get("colour.model") ?? "okhsv",
    view: store?.get("colour.view") ?? "wheel",
    sliders: store?.get("colour.sliders") ?? false,
    axis: store?.get("colour.axis") ?? 0,
    onAxis: (k: Axis) => void (store && setSetting("colour.axis", k)),
    square: store?.get("colour.square") ?? "sv",
    onSquare: (q: SquareKind) => void (store && setSetting("colour.square", q)),
    turn: { shape: store?.get("colour.turnShape") ?? 0, hue: store?.get("colour.turnHue") ?? 0 },
    format: store?.get("colour.format") ?? "hex",
    settingsUi: pickerSettingsUi,
    groups: swatchGroups(o.recent),
    display: swatchBackground,
    sampler: { radius: store?.get("colour.sampleRadius") ?? 1, blend: store?.get("colour.sampleBlend") ?? 100, update: store?.get("colour.sampleUpdate") ?? true },
    onSampler: (o: SamplerSettings) => {
      if (!store) return;
      void setSetting("colour.sampleRadius", o.radius);
      void setSetting("colour.sampleBlend", o.blend);
      void setSetting("colour.sampleUpdate", o.update);
    },
    onModel: (m: Model) => void (store && setSetting("colour.model", m)),
    onFormat: (f: "hex" | "rgb" | "oklch") => void (store && setSetting("colour.format", f)),
    onView: (v: View) => {
      void (store && setSetting("colour.view", v));
      relayout();
    },
    onSliders: (on: boolean) => {
      void (store && setSetting("colour.sliders", on));
      relayout();
    },
    onTurn: (t: { shape: number; hue: number }) => {
      if (!store) return;
      void setSetting("colour.turnShape", t.shape);
      void setSetting("colour.turnHue", t.hue);
    },
  } as const;
}

export interface GradientPopoverOptions {
  name: string;
  gradient: Gradient;
  /** Once, when a gesture ends (a stop moved, a colour chosen, the kind changed). */
  onChange(g: Gradient): void;
  onClose?(): void;
}

/** A gradient editor of its own under `anchor` (to edit a saved gradient): stops, colours, angle, Linear or Radial. */
export function openGradientPopover(anchor: HTMLElement, o: GradientPopoverOptions): void {
  if (open && open.anchor === anchor) return closeColourPopover(true);
  closeColourPopover();
  installCloseRules();
  let g = o.gradient;
  const pop = document.createElement("div");
  pop.className = "colour-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", o.name);
  const ed = createGradientEditor({
    value: gradientToValue(g),
    picker: pickerPrefs(() => place(pop, anchor)),
    typeSwitch: true,
    onInput: (v) => (g = gradientFromValue(g, v)),
    onChange: (v) => o.onChange((g = gradientFromValue(g, v))),
  });
  pop.append(ed.el);
  popHost().appendChild(pop);
  place(pop, anchor);
  anchor.setAttribute("aria-expanded", "true");
  open = { pop, anchor, picker: ed, onClose: o.onClose };
}

export interface ChildGradientOptions {
  name: string;
  stops: readonly GradientStop[];
  onInput(stops: readonly GradientStop[]): void;
  onChange(stops: readonly GradientStop[]): void;
  /** A gradient or a colour was saved to the Styles from the editor (the lists that show the saved gradients are made again). */
  onSaved?(): void;
}

/** The floating gradient editor beside the open popover `parent`: the same picker panel as everywhere, not a copy inside another panel. */
function openChildGradient(parent: HTMLElement, o: ChildGradientOptions): void {
  closeChild();
  installCloseRules(); // (Escape closes it, also where no main chooser was opened first: the Adjust panel's shadow colour)
  let g: Gradient = { type: "linear", x0: 0, y0: 0.5, x1: 1, y1: 0.5, stops: o.stops };
  const pop = document.createElement("div");
  pop.className = "colour-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", o.name);
  const ed = createGradientEditor({
    value: gradientToValue(g),
    picker: pickerPrefs(() => put()),
    typeSwitch: false,
    onInput: (v) => {
      g = gradientFromValue(g, v);
      o.onInput(g.stops);
    },
    onChange: (v) => {
      g = gradientFromValue(g, v);
      o.onChange(g.stops);
    },
  });
  // the same saved gradients, "Show all", Save gradient and Save colour of this stop as the chooser of a fill has
  const gradientNow = (): Gradient => ({ ...g, stops: g.stops });
  pop.append(
    ed.el,
    gradientStyles(
      gradientNow,
      (chosen) => {
        g = { ...g, stops: chosen.stops };
        ed.setValue(gradientToValue(g));
        o.onInput(g.stops);
        o.onChange(g.stops);
      },
      () => ed.selectedColour,
      () => o.onSaved?.(),
    ),
  );
  popHost().appendChild(pop);
  const put = (): void => putBeside(pop, parent);
  put();
  child = { pop, destroy: () => ed.destroy() };
}

/** A child panel beside its parent, on the side with room, always whole in the window (over the parent when neither side has room). */
function putBeside(pop: HTMLElement, parent: HTMLElement): void {
  const edge = 8;
  pop.style.position = "fixed";
  pop.style.maxHeight = `${window.innerHeight - 2 * edge}px`;
  const p = parent.getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  const right = p.right + MENU_GAP, left = p.left - MENU_GAP - w;
  const x = right + w <= window.innerWidth - edge ? right : left >= edge ? left : window.innerWidth - edge - w;
  pop.style.left = `${Math.round(Math.max(edge, x))}px`;
  pop.style.top = `${Math.round(Math.max(edge, Math.min(p.top, window.innerHeight - h - edge)))}px`;
}

export interface ChildColourOptions {
  name: string;
  value: string;
  onInput(hex: string): void;
  onChange(hex: string): void;
  onClose?(): void;
}

/** The colour picker beside the open panel `parent` (a shadow's colour in the Adjust panel): the app's picker, never the browser's. */
function openChildColour(parent: HTMLElement, o: ChildColourOptions): void {
  closeChild();
  installCloseRules(); // (Escape closes it, also where no main chooser was opened first: the Adjust panel's shadow colour)
  const pop = document.createElement("div");
  pop.className = "colour-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", o.name);
  const picker = createColourPicker({
    screen: windowPicture,
    ...pickerPrefs(() => putBeside(pop, parent)),
    value: o.value,
    alpha: false,
    onInput: o.onInput,
    onChange: (hex) => {
      rememberColour(hex);
      o.onChange(hex);
    },
  });
  pop.append(picker.el);
  popHost().appendChild(pop);
  putBeside(pop, parent);
  child = { pop, destroy: () => (picker.destroy(), o.onClose?.()) };
}

export interface PaintPopoverOptions {
  /** Names the popover for a screen reader ("Fill"). */
  name: string;
  paint: Paint | null;
  /** The label of the "none" choice ("No fill", "No outline"). */
  noneLabel: string;
  /** Every step while a colour or a stop is dragged, and when the kind of paint is changed. */
  onInput(paint: Paint | null): void;
  /** Once, when a gesture ends or the kind changes. */
  onChange(paint: Paint | null): void;
  onClose?(): void;
  /** The saved style it follows now: named at the top, with a button that takes it off. */
  style?: { name: string; detach(): void } | null;
  /** The kinds of paint offered (default: all four). A text's fill has no None; a text's outline has only None and Colour. */
  modes?: ReadonlyArray<Mode>;
}

/** `image` and `objects` are the textures of a fill (ADR 0154); offered only where the list says so. */
type Mode = "none" | "solid" | "linear" | "radial" | "angular" | "image" | "objects";

/** Open the paint chooser under `anchor`: None, Solid, Linear or Radial, with the colour picker or the gradient editor below. */
export function openPaintPopover(anchor: HTMLElement, o: PaintPopoverOptions): void {
  if (open && open.anchor === anchor) return closeColourPopover(true);
  closeColourPopover();
  installCloseRules();
  let paint = o.paint;
  let committed = JSON.stringify(paint);
  const settle = (p: Paint | null): void => {
    committed = JSON.stringify(p);
    pop.querySelector("[data-paint-style]")?.remove();
    o.onChange(p);
  };
  let solid = paint === null ? "#2563eb" : solidOf(paint);
  /** Image or Objects chosen before a source is: the controls show, the paint stays what it was until there is a source. */
  let draft: "image" | "objects" | null = null;
  const modeOf = (): Mode => (draft ? draft : paint === null ? "none" : isTexture(paint) ? (paint.src.kind === "asset" ? "image" : "objects") : isGradient(paint) ? paint.type : "solid");
  const groups = swatchGroups;
  const pickerOptions = pickerPrefs(() => place(pop, anchor));

  const pop = document.createElement("div");
  pop.className = "colour-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", o.name);
  const modes = document.createElement("div");
  modes.className = "seg paint-modes";
  modes.setAttribute("role", "radiogroup");
  modes.setAttribute("aria-label", `${o.name}: kind of paint`);
  const offered = (o.modes ?? (["none", "solid", "linear", "radial", "angular"] as const)).filter((m) => (m !== "image" && m !== "objects") || textureHooks());
  const ICON: Record<Mode, string> = { none: ICONS.paintNone, solid: ICONS.paintSolid, linear: ICONS.paintLinear, radial: ICONS.paintRadial, angular: ICONS.paintAngular, image: ICONS.paintImage, objects: ICONS.paintObjects };
  const NAME: Record<Mode, string> = { none: o.noneLabel, solid: "Colour", linear: "Linear gradient", radial: "Radial gradient", angular: "Angular gradient", image: "Image", objects: "Objects" };
  // icons, not words (the name is the tooltip and the accessible name); the row scrolls when there are more kinds than room
  modes.innerHTML = offered.map((m) => `<button type="button" role="radio" data-mode="${m}"${m === "none" ? ' class="colour-none"' : ""} aria-label="${esc(NAME[m])}" title="${esc(NAME[m])}">${ICON[m]}</button>`).join("");
  const body = document.createElement("div");
  body.className = "paint-body";
  if (o.style) {
    // (a change of the paint takes it off its style too: the row goes then)
    const row = document.createElement("div");
    row.className = "paint-style";
    row.dataset["paintStyle"] = "";
    row.innerHTML = `<span class="pg-name" title="${esc(o.style.name)}">${esc(o.style.name)}</span><button type="button" class="colour-save" data-detach-style data-command="style.detach" title="Keep the look, follow the style no more">Detach</button>`;
    // commands: style.detach (by the one who opened it)
    row.querySelector("button")!.addEventListener("click", () => (o.style!.detach(), row.remove(), place(pop, anchor)));
    pop.append(row);
  }
  if (offered.length === 1) pop.append(body);
  else pop.append(modes, body);

  let current: { destroy(): void } | null = null;
  const mount = (): void => {
    current?.destroy();
    current = null;
    body.replaceChildren();
    for (const b of modes.querySelectorAll<HTMLElement>("[data-mode]")) b.setAttribute("aria-checked", String(b.dataset["mode"] === modeOf()));
    if (draft || isTexture(paint)) {
      const kind = draft ?? (modeOf() as "image" | "objects");
      const ed = createTextureEditor({
        kind,
        value: isTexture(paint) && (paint.src.kind === "asset") === (kind === "image") ? paint : null,
        onSource: (src, avg) => {
          const tex = isTexture(paint) && (paint.src.kind === "asset") === (kind === "image") ? withSource(paint, src, avg) : newTexture(src, avg);
          draft = null;
          o.onInput((paint = tex));
          settle(paint);
          mount();
          place(pop, anchor);
        },
        onInput: (t: TexturePaint) => o.onInput((paint = t)),
        onChange: (t: TexturePaint) => settle((paint = t)),
        pickColour: (b, c) => {
          if (child && b.getAttribute("aria-expanded") === "true") return closeChild();
          openChildColour(pop, { ...c, onClose: () => b.setAttribute("aria-expanded", "false") });
          b.setAttribute("aria-expanded", "true");
        },
        onResize: () => place(pop, anchor),
      });
      body.append(ed.el);
      current = ed;
    } else if (paint === null) {
      const note = document.createElement("div");
      note.className = "paint-none";
      note.textContent = o.noneLabel;
      body.append(note);
    } else if (isGradient(paint)) {
      const g = paint;
      const ed = createGradientEditor({
        value: gradientToValue(g),
        picker: pickerOptions,
        typeSwitch: false, // the chooser above already has Linear and Radial
        onInput: (v) => o.onInput((paint = gradientFromValue(paint as Gradient, v))),
        onChange: (v) => settle((paint = gradientFromValue(paint as Gradient, v))),
      });
      body.append(ed.el);
      body.append(gradientStyles(() => paint as Gradient, (g) => {
        o.onInput((paint = g));
        settle(paint);
        mount();
        place(pop, anchor);
      }, () => ed.selectedColour));
      current = ed;
    } else {
      const picker = createColourPicker({
    screen: windowPicture,
        ...pickerOptions,
        value: solid,
        alpha: true,
        onInput: (hex) => o.onInput((paint = solid = hex)),
        onChange: (hex) => {
          rememberColour(hex);
          settle((paint = solid = hex));
          picker.setGroups(groups());
        },
      });
      body.append(picker.el);
      const saveBtn = saveColourButton(() => solid, () => picker.setGroups(groups()));
      if (saveBtn) body.append(saveBtn);
      current = picker;
    }
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  modes.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-mode]");
    if (!b || b.dataset["mode"] === modeOf()) return;
    const m = b.dataset["mode"] as Mode;
    if (m === "image" || m === "objects") {
      // (no source yet: the controls show, and the paint is what it was until one is chosen)
      draft = m;
      mount();
      place(pop, anchor);
      return;
    }
    draft = null;
    if (paint !== null) solid = solidOf(paint);
    paint = m === "none" ? null : m === "solid" ? solid : isGradient(paint) ? asKind(paint, m) : gradientFrom(solid, m);
    mount();
    place(pop, anchor);
    o.onInput(paint);
    settle(paint);
  });
  mount();
  popHost().appendChild(pop);
  place(pop, anchor);
  anchor.setAttribute("aria-expanded", "true");
  // Closing keeps what was last shown: a number typed in a field is only "changed" on Enter or leaving it.
  const onClose = (): void => {
    if (JSON.stringify(paint) !== committed) o.onChange(paint);
    o.onClose?.();
  };
  open = { pop, anchor, picker: { destroy: () => current?.destroy() }, onClose };
  modes.querySelector<HTMLElement>("[aria-checked=true]")?.focus();
}


// ---- Outline options: width, position, corners, ends (ADR 0104) ---------------------------------------------------------------------

export interface OutlineOptions {
  /** Width in screen px at this zoom (null: the object cannot be measured now, the field is left empty). */
  widthPx: number | null;
  join: JoinChoice;
  cap: CapChoice;
  align: AlignChoice;
  dash: DashChoice;
  /** Every sub-path is closed: the outline can sit inside or outside the edge, and corners matter more than ends. */
  closed: boolean;
  /** The width changed: `final` false while it is being typed or dragged (show it), true once it is settled (store it). */
  onWidth(px: number, final: boolean): void;
  onStyle(patch: { join?: JoinChoice; cap?: CapChoice; align?: AlignChoice; dash?: DashChoice }): void;
  /** Dash length, gap and start in widths of the outline (null: not a dashed selection, the fields are left out). */
  dashNumbers?: { len: number; gap: number; offset: number } | null;
  onDashNumbers?(n: { len?: number; gap?: number; offset?: number }): void;
  /** The angle (degrees) below which a sharp corner is cut to a bevel; null: not offered. */
  miterAngle?: number | null;
  onMiterAngle?(deg: number | null): void;
  /** The arrow heads at the two ends of an open path (null: nothing picked that has an open outline). */
  arrows?: { start: Arrow | "none"; end: Arrow | "none" } | null;
  onArrows?(patch: { start?: Arrow | "none"; end?: Arrow | "none" }): void;
  onClose?(): void;
}

/** The Outline options under `anchor`: how wide, on which side of the edge, how its corners and ends look. */
export function openOutlinePopover(anchor: HTMLElement, o: OutlineOptions): void {
  if (open && open.anchor === anchor) return closeColourPopover(true);
  closeColourPopover();
  installCloseRules();
  const pop = document.createElement("div");
  pop.className = "colour-pop outline-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "Outline options");
  // (each row's usual choice is marked: a double-click on its name goes back to it, ui/double-reset.ts)
  const choices = <T extends string>(key: string, label: string, items: ReadonlyArray<[T, string, string]>, value: T, disabled = false, def?: T): string =>
    `<div class="op-row"><span class="op-label" id="op-${key}">${label}</span><div class="seg paint-modes op-choices" role="radiogroup" aria-labelledby="op-${key}">${items
      .map(([v, text, tip]) => `<button type="button" role="radio" data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${v}" aria-checked="${v === value}" title="${tip}"${disabled ? " disabled" : ""}${v === def ? " data-default" : ""}>${text}</button>`)
      .join("")}</div></div>`;
  pop.innerHTML =
    `<div class="op-row"><label class="op-label" for="op-width">Width</label><input id="op-width" class="op-width" type="number" data-default="0" min="0" step="0.5" inputmode="decimal" value="${o.widthPx === null ? "" : String(Math.round(o.widthPx * 100) / 100)}"><span class="op-unit">px</span></div>` +
    choices("align", "Position", [["inside", "Inside", "Inside: the whole width is inside the edge"], ["centre", "Centre", "Centre: half on each side of the edge"], ["outside", "Outside", "Outside: the whole width is outside the edge"]] as const, o.align, !o.closed, "centre") +
    choices("join", "Corners", [["miter", "Sharp", "Sharp corners"], ["round", "Round", "Round corners"], ["bevel", "Cut", "Cut (bevelled) corners"]] as const, o.join, false, "miter") +
    (o.miterAngle != null ? `<div class="op-row" data-miter-row${o.join === "miter" ? "" : " hidden"}><label class="op-label" for="op-miter">Cut below</label><input id="op-miter" class="op-num" data-miter data-default="${Math.round((2 * Math.asin(1 / MITER_LIMIT) * 180) / Math.PI)}" type="number" min="1" max="90" step="1" inputmode="decimal" value="${o.miterAngle}"><span class="op-unit">° corners</span></div>` : "") +
    choices("dash", "Line", [["solid", "Solid", "A solid line"], ["dashed", "Dashed", "Dashes (three widths long, two apart)"], ["dotted", "Dotted", "Dots (round ends)"]] as const, o.dash, false, "solid") +
    (o.dashNumbers ? [["len", "Dash", o.dashNumbers.len, "0"], ["gap", "Gap", o.dashNumbers.gap, "0"], ["offset", "Start", o.dashNumbers.offset, ""]].map(([k, l, v, min]) => `<div class="op-row" data-dash-row${o.dash === "solid" ? " hidden" : ""}><label class="op-label" for="op-d-${k}">${l}</label><input id="op-d-${k}" class="op-num" data-dash="${k}" data-default="${k === "len" ? (o.dash === "dotted" ? 0 : 3) : k === "gap" ? 2 : 0}" type="number"${min !== "" ? ` min="${min}"` : ""} step="0.25" inputmode="decimal" value="${Math.round(Number(v) * 1000) / 1000}"><span class="op-unit">widths</span></div>`).join("") : "") +
    choices("cap", "Ends", [["butt", "Flat", "Flat ends, cut at the last node"], ["round", "Round", "Round ends"], ["square", "Square", "Square ends, reaching half the width past the last node"]] as const, o.cap, false, "round") +
    (o.arrows ? (["start", "end"] as const).map((k) => choices(`arrow-${k}`, k === "start" ? "Start" : "End", [["none", "None", "No arrow head"], ["triangle", "Solid", "A solid triangle"], ["open", "Open", "Two lines"], ["dot", "Dot", "A dot"]] as const, o.arrows![k], false, "none")).join("") : "") +
    (o.closed ? "" : `<p class="op-note">An open line is always centred on its path.</p>`);
  scrubNumbers(pop);
  const width = pop.querySelector<HTMLInputElement>(".op-width")!;
  // What does nothing now is greyed out, saying why: every choice with no line (width 0), the ends of a closed solid line (it has none)
  let dash: string = o.dash;
  const sync = (): void => {
    const none = width.value.trim() !== "" && !(Number(width.value) > 0); // (empty: several outlines, mixed)
    const off: Record<string, string | null> = {
      align: !o.closed ? "An open line is always centred" : none ? "Set a width first" : null,
      join: none ? "Set a width first" : null,
      dash: none ? "Set a width first" : null,
      cap: none ? "Set a width first" : o.closed && dash === "solid" ? "A closed solid line has no ends" : null,
      "arrow-start": none ? "Set a width first" : null,
      "arrow-end": none ? "Set a width first" : null,
    };
    for (const [key, why] of Object.entries(off)) {
      const g = pop.querySelector<HTMLElement>(`[aria-labelledby="op-${key}"]`);
      if (!g) continue;
      for (const b of g.querySelectorAll<HTMLButtonElement>("button")) {
        b.disabled = why !== null;
        b.dataset["tip"] ??= b.title;
        b.title = why ?? b.dataset["tip"]!;
      }
    }
  };
  sync();
  liveNumber(width, (v, final) => { sync(); return v >= 0 && o.onWidth(v, final); });
  const miter = pop.querySelector<HTMLInputElement>("[data-miter]");
  if (miter) liveNumber(miter, (v, final) => final && v >= 1 && v <= 90 && o.onMiterAngle?.(v));
  for (const f of pop.querySelectorAll<HTMLInputElement>("[data-dash]")) liveNumber(f, (v, final) => final && o.onDashNumbers?.({ [f.dataset["dash"]!]: v }));
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  pop.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[role=radio]");
    if (!b || b.disabled) return;
    const group = b.closest("[role=radiogroup]")!;
    for (const x of group.querySelectorAll("button")) x.setAttribute("aria-checked", String(x === b));
    const d = b.dataset;
    if (d["arrowStart"] !== undefined) o.onArrows?.({ start: d["arrowStart"] as Arrow | "none" });
    else if (d["arrowEnd"] !== undefined) o.onArrows?.({ end: d["arrowEnd"] as Arrow | "none" });
    else if (d["align"]) o.onStyle({ align: d["align"] as AlignChoice });
    else if (d["join"]) {
      o.onStyle({ join: d["join"] as JoinChoice });
      for (const r of pop.querySelectorAll<HTMLElement>("[data-miter-row]")) r.hidden = d["join"] !== "miter";
    }
    else if (d["cap"]) o.onStyle({ cap: d["cap"] as CapChoice });
    else if (d["dash"]) {
      o.onStyle({ dash: d["dash"] as DashChoice });
      dash = d["dash"];
      sync();
      const preset = d["dash"] === "dotted" ? [0, 2] : [3, 2];
      for (const r of pop.querySelectorAll<HTMLElement>("[data-dash-row]")) r.hidden = d["dash"] === "solid";
      for (const [i, k] of ["len", "gap", "offset"].entries()) {
        const f = pop.querySelector<HTMLInputElement>(`[data-dash="${k}"]`);
        if (f) f.value = String(preset[i] ?? 0);
      }
    }
  });
  formRows(pop); // (the rows of every chip's form, ADR 0201)
  popHost().appendChild(pop);
  place(pop, anchor);
  anchor.setAttribute("aria-expanded", "true");
  open = { pop, anchor, picker: { destroy() {} }, onClose: o.onClose };
  (pop.querySelector<HTMLElement>("[role=radio][aria-checked=true]:not(:disabled)") ?? width).focus();
}

// ---- Paragraph and box options of a text (ADR 0130) ----------------------------------------------------------------------------

export interface TextBoxOptions {
  /** The set height in px at this zoom, or null for as tall as the words. */
  heightPx: number | null;
  valign: "top" | "middle" | "bottom";
  /** The card behind the words (a note): colour, space round the words and rounding in em; null = none. */
  card: { fill: string; pad: number; radius: number } | null;
  /** A text on a path: its options (null: it is not on one). */
  pathOpts: { start: number; align: "start" | "center" | "end"; flip: boolean; lift: number } | null;
  /** A text in a shape: its options (null: it is not in one). */
  shapeOpts: { padX: number; padY: number; hide: boolean } | null;
  /** `final` false while a number is being typed or dragged (show it), true once it is settled (store it). */
  onChange(patch: { heightPx?: number | null; valign?: TextBoxOptions["valign"]; card?: TextBoxOptions["card"]; pathOpts?: Partial<NonNullable<TextBoxOptions["pathOpts"]>>; shapeOpts?: Partial<NonNullable<TextBoxOptions["shapeOpts"]>>; fitShape?: boolean }, final: boolean): void;
  onClose?(): void;
}

/** A row of a bar's popover with a number: its name, the field (`data-field`) and its unit. */
const opNum = (id: string, field: string, label: string, value: string, unit: string, min: number, step: string): string =>
  `<div class="op-row"><label class="op-label" for="${id}">${label}</label><input id="${id}" class="op-width" data-field="${field}" type="number" min="${min}" step="${step}" inputmode="decimal" value="${value}"><span class="op-unit">${unit}</span></div>`;
/** A row of a bar's popover with choices side by side (`data-<attr>` on each, the one chosen checked). */
const opChoices = (id: string, attr: string, label: string, items: ReadonlyArray<readonly [string, string, string]>, value: string): string =>
  `<div class="op-row"><span class="op-label" id="${id}">${label}</span><div class="seg paint-modes op-choices" role="radiogroup" aria-labelledby="${id}">${items
    .map(([v, text, tip]) => `<button type="button" role="radio" data-${attr}="${v}" aria-checked="${v === value}" title="${tip}">${text}</button>`)
    .join("")}</div></div>`;

/** Space between paragraphs, first-line indent, case, a line limit, and a set height with where the words sit in it. */
export function openTextBoxPopover(anchor: HTMLElement, o: TextBoxOptions): void {
  if (open && open.anchor === anchor) return closeColourPopover(true);
  closeColourPopover();
  installCloseRules();
  const pop = document.createElement("div");
  pop.className = "colour-pop outline-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "Paragraph and box options");
  const num = (key: string, label: string, value: string, unit: string, min: number, step: string): string => opNum(`tb-${key}`, key, label, value, unit, min, step);
  const choices = (key: string, label: string, items: ReadonlyArray<[string, string, string]>, value: string): string => opChoices(`tb-${key}`, key, label, items, value);
  const round = (v: number): string => String(Math.round(v * 100) / 100);
  const along = o.pathOpts
    ? num("pathStart", "Start at", round(o.pathOpts.start * 100), "%", -100, "1") +
      choices("path-align", "Along the path", [["start", "Start", "From the start point"], ["center", "Middle", "In the middle of the path"], ["end", "End", "Up to the end of the path"]], o.pathOpts.align) +
      choices("path-side", "Side", [["a", "This", "On this side of the path"], ["b", "Other", "On the other side, read the other way"]], o.pathOpts.flip ? "b" : "a") +
      num("pathLift", "Off the path", round(o.pathOpts.lift), "em", 0, "0.05")
    : "";
  pop.innerHTML =
    along +
    (o.shapeOpts ? "" : num("heightPx", "Height", o.heightPx === null ? "0" : String(Math.round(o.heightPx * 100) / 100), "px, 0 = auto", 0, "any") +
      choices("valign", "Text sits", [["top", "Top", "At the top of the height"], ["middle", "Middle", "In the middle of the height"], ["bottom", "Bottom", "At the bottom of the height"]], o.valign)) +
    `<div class="op-row"><span class="op-label" id="tb-card">Card</span><div class="seg paint-modes op-choices note-colours" role="radiogroup" aria-labelledby="tb-card"><button type="button" role="radio" data-card="none" aria-checked="${o.card === null}" title="No card behind the text">None</button>${NOTE_COLOURS.map((c) => `<button type="button" role="radio" class="note-colour" data-card="${c.fill}" aria-checked="${o.card?.fill === c.fill}" aria-label="${c.name} card" title="${c.name} card" style="background:${c.fill}"></button>`).join("")}${((own) => `<button type="button" role="radio" class="note-colour card-own" data-card-own aria-checked="${!!own}" aria-label="A colour of your own" title="A colour of your own"${own ? ` style="background:${own}"` : ""}>${own ? "" : ICONS.palette}</button>`)(o.card && !NOTE_COLOURS.some((c) => c.fill === o.card!.fill) ? o.card.fill : "")}</div></div>` +
    num("cardPad", "Card space", String(Math.round((o.card?.pad ?? NOTE_CARD.pad) * 100) / 100), "em", 0, "0.05") +
    num("cardRadius", "Card rounding", String(Math.round((o.card?.radius ?? NOTE_CARD.radius) * 100) / 100), "em", 0, "0.05");
  let card = o.card;
  // (the card's space and rounding do nothing without a card: greyed out until one is chosen)
  const cardRows = (): void => {
    for (const k of ["cardPad", "cardRadius"]) {
      const f = pop.querySelector<HTMLInputElement>(`[data-field="${k}"]`);
      if (f) { f.disabled = !card; f.title = card ? "" : "Choose a card first"; }
    }
  };
  // (where the words sit means something only in a set height: as tall as the words, there is nowhere to move them)
  const sits = (on: boolean): void => {
    for (const b of pop.querySelectorAll<HTMLButtonElement>("button[data-valign]")) b.disabled = !on;
    const row = pop.querySelector<HTMLElement>("button[data-valign]")?.closest<HTMLElement>(".op-row");
    if (row) row.title = on ? "" : "Set a height first";
  };
  sits(o.heightPx !== null);
  scrubNumbers(pop);
  for (const input of pop.querySelectorAll<HTMLInputElement>("input[data-field]")) {
    const key = input.dataset["field"]!;
    liveNumber(input, (v, final) => {
      if (!(v >= 0)) return;
      if (key === "pathStart") return o.onChange({ pathOpts: { start: Math.max(-1, Math.min(1, v / 100)) } }, final);
      if (key === "pathLift") return o.onChange({ pathOpts: { lift: v } }, final);
      if (key === "cardPad" || key === "cardRadius") {
        if (!card) return;
        card = { ...card, [key === "cardPad" ? "pad" : "radius"]: v };
        o.onChange({ card }, final);
      } else if (key === "heightPx") {
        o.onChange({ heightPx: v > 0 ? v : null }, final);
        sits(v > 0);
      }
    });
  }
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  pop.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[role=radio]");
    if (!b) return;
    for (const x of b.closest("[role=radiogroup]")!.querySelectorAll("button")) x.setAttribute("aria-checked", String(x === b));
    if (b.dataset["cardOwn"] !== undefined) {
      // a card of any colour: the app's picker beside this popover
      const field = (k: string): number => Number(pop.querySelector<HTMLInputElement>(`[data-field="${k}"]`)?.value) || 0;
      const put = (hex: string, final: boolean): void => {
        card = { fill: hex.slice(0, 7), pad: field("cardPad"), radius: field("cardRadius") };
        b.style.background = card.fill;
        cardRows();
        b.replaceChildren();
        o.onChange({ card }, final);
      };
      openChildColour(pop, { name: "Card colour", value: card?.fill ?? "#ffffff", onInput: (hex) => put(hex, false), onChange: (hex) => put(hex, true) });
      return;
    }
    // (data-path-align and data-path-side: an attribute's name has no capitals in HTML, so `dataset` finds them only written with a hyphen)
    if (b.dataset["pathAlign"]) o.onChange({ pathOpts: { align: b.dataset["pathAlign"] as "start" | "center" | "end" } }, true);
    else if (b.dataset["pathSide"]) o.onChange({ pathOpts: { flip: b.dataset["pathSide"] === "b" } }, true);
    else if (b.dataset["card"]) {
      const fill = b.dataset["card"];
      const field = (k: string): number => Number(pop.querySelector<HTMLInputElement>(`[data-field="${k}"]`)?.value) || 0;
      card = fill === "none" ? null : { fill, pad: field("cardPad"), radius: field("cardRadius") };
      cardRows();
      o.onChange({ card }, true);
    } else o.onChange({ valign: b.dataset["valign"] as TextBoxOptions["valign"] }, true);
  });
  cardRows();
  formRows(pop); // (the rows of every chip's form, ADR 0201)
  popHost().appendChild(pop);
  place(pop, anchor);
  anchor.setAttribute("aria-expanded", "true");
  open = { pop, anchor, picker: { destroy() {} }, onClose: o.onClose };
  pop.querySelector<HTMLElement>("input")!.focus();
}

// ---- A grid's columns and rows (ADR 0193) ------------------------------------------------------------------------------------------

export interface TracksOptions {
  cols: readonly LayoutTrack[];
  rows: readonly LayoutTrack[];
  /** Screen px per unit of the sheet: a fixed size is typed in px as seen now. */
  ppu: number;
  onChange(cols: LayoutTrack[], rows: LayoutTrack[], final: boolean): void;
  onClose?(): void;
}

/** How many columns and rows, and each one's size: as large as what is in it (Hug), a set size (Fixed, px), or a share of the room left (Share). */
export function openTracksPopover(anchor: HTMLElement, o: TracksOptions): void {
  if (open && open.anchor === anchor) return closeColourPopover(true);
  closeColourPopover();
  installCloseRules();
  const pop = document.createElement("div");
  pop.className = "colour-pop outline-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "Columns and rows");
  let cols = [...o.cols], rows = [...o.rows];
  const SIZES = [["hug", "Hug", "As large as what is in it"], ["fixed", "Fixed", "A set size"], ["fr", "Share", "A share of the room left (a sheet that hugs has none: then it hugs)"]] as const;
  const round = (v: number): string => String(Math.round(v * 10) / 10);
  const trackRows = (which: "c" | "r", list: readonly LayoutTrack[], word: string): string =>
    list
      .map((t, i) => {
        const value = t.size === "fixed" ? opNum(`tr-${which}${i}-v`, `${which}:${i}`, `${word} ${i + 1} size`, round((t.v ?? 0) * o.ppu), "px", 0, "any") : t.size === "fr" ? opNum(`tr-${which}${i}-v`, `${which}:${i}`, `${word} ${i + 1} share`, round(t.v ?? 1), "parts", 0, "0.1") : "";
        return opChoices(`tr-${which}${i}`, "track", `${word} ${i + 1}`, SIZES.map(([v, text, tip]) => [`${which}:${i}:${v}`, text, tip] as const), `${which}:${i}:${t.size}`) + value;
      })
      .join("");
  const render = (): void => {
    pop.innerHTML = opNum("tr-cols", "cols", "Columns", String(cols.length), "", 1, "1") + trackRows("c", cols, "Column") + opNum("tr-rows", "rows", "Rows set", String(rows.length), "the rest hug", 0, "1") + trackRows("r", rows, "Row");
    formRows(pop, { keepOrder: true }); // (a column's kind, then its size: in the order made)
    scrubNumbers(pop);
    for (const input of pop.querySelectorAll<HTMLInputElement>("input[data-field]")) {
      const key = input.dataset["field"]!;
      liveNumber(input, (v, final) => {
        if (!(v >= 0)) return;
        if (key === "cols" || key === "rows") {
          if (!final) return;
          const n = Math.max(key === "cols" ? 1 : 0, Math.min(1024, Math.round(v)));
          const grow = (list: LayoutTrack[]): LayoutTrack[] => Array.from({ length: n }, (_, i) => list[i] ?? { size: "hug" as const });
          if (key === "cols") cols = grow(cols);
          else rows = grow(rows);
          o.onChange(cols, rows, true);
          return render();
        }
        const [which, at] = key.split(":") as ["c" | "r", string];
        const list = which === "c" ? cols : rows, i = Number(at), t = list[i]!;
        list[i] = { ...t, v: t.size === "fixed" ? v / (o.ppu || 1) : v };
        o.onChange(cols, rows, final);
      });
    }
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  pop.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-track]");
    if (!b) return;
    const [which, at, size] = b.dataset["track"]!.split(":") as ["c" | "r", string, LayoutTrack["size"]];
    const list = which === "c" ? cols : rows, i = Number(at);
    list[i] = size === "hug" ? { size } : { size, v: size === "fixed" ? (list[i]?.size === "fixed" ? list[i]!.v ?? 0 : 100 / (o.ppu || 1)) : 1 };
    o.onChange(cols, rows, true);
    render();
  });
  render();
  popHost().appendChild(pop);
  place(pop, anchor);
  anchor.setAttribute("aria-expanded", "true");
  open = { pop, anchor, picker: { destroy() {} }, onClose: o.onClose };
  pop.querySelector<HTMLElement>("input")!.focus();
}

// ---- Font options of a text (ADR 0132) --------------------------------------------------------------------------------------------

export interface FontOptions {
  /** Basics: what is set for all the words and lines (null: they differ). */
  decoration: "none" | "underline" | "strike" | null;
  caps: "upper" | "lower" | "title" | "small" | null;
  list: "none" | "bullet" | "number" | null;
  paraGap: number;
  indent: number;
  maxLines: number | null;
  /** The box hugs the letters (TextObject.trim). */
  trim: boolean;
  /** The font's name and style, for the heading. */
  family: string;
  style: string;
  kerning: boolean;
  /** The features of the font that can be offered, with the words that name them, and which are on. */
  features: ReadonlyArray<{ tag: string; label: string; on: boolean }>;
  /** The axes of a variable font, each with its value now. */
  axes: ReadonlyArray<{ tag: string; name: string; min: number; def: number; max: number; value: number }>;
  onChange(patch: { trim?: boolean; kerning?: boolean; features?: string[]; axes?: Record<string, number> | null; decoration?: "none" | "underline" | "strike"; caps?: FontOptions["caps"]; list?: "none" | "bullet" | "number"; paraGap?: number; indent?: number; maxLines?: number | null }, final: boolean): void;
  onClose?(): void;
}

/** The order a font's features are listed in: letters, then numbers, then the font's sets and variants by number. */
const FEATURE_ORDER = ["liga", "calt", "dlig", "salt", "swsh", "titl", "smcp", "c2sc", "case", "lnum", "onum", "pnum", "tnum", "frac", "ordn", "zero"];
const featureRank = (tag: string): number => {
  const i = FEATURE_ORDER.indexOf(tag);
  return i >= 0 ? i : (tag.startsWith("ss") ? 100 : 200) + Number(tag.slice(2));
};
/** Superscript and subscript: one choice, Position, rather than two switches that could both be on. */
const POSITION = ["sups", "subs"];

/** The Font options tab last used (Basics or Details), kept while the app runs. */
let fontTab: "basics" | "details" = "basics";

/** Basics (decoration, case, list, paragraphs, a line limit) and Details (position, kerning, OpenType features, the axes of a variable font). */
export function openFontOptionsPopover(anchor: HTMLElement, o: FontOptions): void {
  if (open && open.anchor === anchor) return closeColourPopover(true);
  closeColourPopover();
  installCloseRules();
  const pop = document.createElement("div");
  pop.className = "colour-pop outline-pop font-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "Font options");
  const on = new Set(o.features.filter((f) => f.on).map((f) => f.tag));
  const values = Object.fromEntries(o.axes.map((a) => [a.tag, a.value]));
  const has = new Set(o.features.map((f) => f.tag));
  const listed = o.features.filter((f) => !POSITION.includes(f.tag)).sort((a, b) => featureRank(a.tag) - featureRank(b.tag));
  const position = POSITION.some((t) => has.has(t))
    ? opChoices("fo-pos", "fopos", "Position", [["", "—", "Normal"], ...(has.has("sups") ? [["sups", "X²", "Superscript"] as const] : []), ...(has.has("subs") ? [["subs", "X₂", "Subscript"] as const] : [])], POSITION.find((t) => on.has(t)) ?? "")
    : "";
  const round = (v: number): string => String(Math.round(v * 100) / 100);
  const basics =
    opChoices("fo-deco", "fodeco", "Decoration", [["none", "—", "No line"], ["underline", "<u>U</u>", "Underline"], ["strike", "<s>S</s>", "Strikethrough"]], o.decoration ?? "") +
    opChoices("fo-caps", "focaps", "Letter case", [["none", "—", "As typed"], ["upper", "AG", "UPPER CASE"], ["lower", "ag", "lower case"], ["title", "Ag", "Title Case: every word starts with a capital"], ["small", "Aɢ", "Small caps: lower case letters as smaller capitals"]], o.caps ?? "none") +
    opChoices("fo-list", "folist", "List style", [["none", "—", "Plain lines"], ["bullet", "•", "Bulleted list"], ["number", "1.", "Numbered list"]], o.list ?? "") +
    opNum("fo-paraGap", "paraGap", "Paragraph space", round(o.paraGap), "em", 0, "0.05") +
    opNum("fo-indent", "indent", "First line in", round(o.indent), "em", -20, "0.1") +
    opNum("fo-maxLines", "maxLines", "Most lines", o.maxLines === null ? "0" : String(o.maxLines), "0 = all", 0, "1") +
    `<button type="button" class="op-row font-switch" data-row="switch" role="switch" data-trim aria-checked="${o.trim}" aria-pressed="${o.trim}" aria-label="Trim space: the box hugs the letters, from the capitals' top to the baseline and from the first letter"><span class="pf-name">Trim space</span></button>`;
  pop.innerHTML =
    `<div class="seg pg-tabs fo-tabs" role="tablist" aria-label="Font options">${(["basics", "details"] as const).map((t) => `<button type="button" role="tab" data-fo-tab="${t}" aria-selected="${t === fontTab}">${t === "basics" ? "Basics" : "Details"}</button>`).join("")}</div>` +
    `<div class="fo-page" data-fo-page="basics"${fontTab === "basics" ? "" : " hidden"}>${basics}</div>` +
    `<div class="fo-page" data-fo-page="details"${fontTab === "details" ? "" : " hidden"}>` +
    `<p class="op-note">${esc(o.family)} ${esc(o.style)}</p>` +
    position +
    `<button type="button" class="op-row font-switch" data-row="switch" role="switch" data-kerning aria-checked="${o.kerning}" aria-pressed="${o.kerning}" aria-label="Kerning: the font's own spacing of letter pairs"><span class="pf-name">Kerning</span></button>` +
    listed.map((f) => `<button type="button" class="op-row font-switch" data-row="switch" role="switch" data-feature="${esc(f.tag)}" aria-checked="${f.on}" aria-pressed="${f.on}" aria-label="${esc(f.label)}"><span class="pf-name">${esc(f.label)}</span><span class="op-tag">${esc(f.tag)}</span></button>`).join("") +
    o.axes.map((a) => `<div class="op-row"><label class="op-label" for="fo-${esc(a.tag)}">${esc(a.name)}</label><input id="fo-${esc(a.tag)}" class="op-width" data-axis="${esc(a.tag)}" type="number" min="${a.min}" max="${a.max}" step="any" inputmode="decimal" value="${Math.round(a.value * 100) / 100}"><input type="range" data-axis-range="${esc(a.tag)}" min="${a.min}" max="${a.max}" step="any" value="${a.value}" aria-label="${esc(a.name)} slider"></div>`).join("") +
    (o.axes.length === 0 && o.features.length === 0 ? `<p class="op-note">This font has no features or axes to set beyond kerning.</p>` : "") +
    `</div>`;
  const axesNow = (): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const a of o.axes) if (values[a.tag] !== a.def) out[a.tag] = values[a.tag]!;
    return out;
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  pop.addEventListener("click", (e) => {
    const tab = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-fo-tab]");
    if (tab) {
      fontTab = tab.dataset["foTab"] as typeof fontTab;
      for (const b of pop.querySelectorAll<HTMLElement>("button[data-fo-tab]")) b.setAttribute("aria-selected", String(b === tab));
      for (const pg of pop.querySelectorAll<HTMLElement>("[data-fo-page]")) pg.hidden = pg.dataset["foPage"] !== fontTab;
      place(pop, anchor); // (the other page is another size: placed again, inside the window)
      return;
    }
    const basic = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-fodeco], button[data-focaps], button[data-folist]");
    if (basic) {
      for (const x of basic.closest("[role=radiogroup]")!.querySelectorAll("button")) x.setAttribute("aria-checked", String(x === basic));
      const { fodeco, focaps, folist } = basic.dataset;
      if (fodeco) o.onChange({ decoration: fodeco as "none" | "underline" | "strike" }, true);
      else if (focaps) o.onChange({ caps: focaps === "none" ? null : (focaps as FontOptions["caps"]) }, true);
      else if (folist) o.onChange({ list: folist as "none" | "bullet" | "number" }, true);
      return;
    }
    const p = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-fopos]");
    if (p) {
      for (const b of pop.querySelectorAll<HTMLElement>("button[data-fopos]")) b.setAttribute("aria-checked", String(b === p));
      for (const t of POSITION) on.delete(t);
      if (p.dataset["fopos"]) on.add(p.dataset["fopos"]);
      o.onChange({ features: [...on] }, true);
      return;
    }
    const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button[role="switch"]');
    if (!t) return;
    const now = t.getAttribute("aria-pressed") !== "true";
    t.setAttribute("aria-pressed", String(now));
    t.setAttribute("aria-checked", String(now));
    if (t.dataset["kerning"] !== undefined) o.onChange({ kerning: now }, true);
    else if (t.dataset["trim"] !== undefined) o.onChange({ trim: now }, true);
    else if (t.dataset["feature"]) {
      if (now) on.add(t.dataset["feature"]);
      else on.delete(t.dataset["feature"]);
      o.onChange({ features: [...on] }, true);
    }
  });
  for (const input of pop.querySelectorAll<HTMLInputElement>("input[data-field]")) {
    const key = input.dataset["field"]!;
    liveNumber(input, (v, final) => {
      if (key === "maxLines") o.onChange({ maxLines: v >= 1 ? Math.round(v) : null }, final);
      else if (key === "paraGap") v >= 0 && o.onChange({ paraGap: v }, final);
      else o.onChange({ indent: v }, final); // (less than 0: a hanging indent)
    });
  }
  scrubNumbers(pop);
  for (const a of o.axes) {
    const num = pop.querySelector<HTMLInputElement>(`input[data-axis="${a.tag}"]`)!;
    const range = pop.querySelector<HTMLInputElement>(`input[data-axis-range="${a.tag}"]`)!;
    const set = (v: number, final: boolean): void => {
      values[a.tag] = Math.min(a.max, Math.max(a.min, v));
      range.value = String(values[a.tag]);
      o.onChange({ axes: axesNow() }, final);
    };
    liveNumber(num, (v, final) => set(v, final));
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    range.addEventListener("input", () => {
      num.value = String(Math.round(Number(range.value) * 100) / 100);
      set(Number(range.value), false);
    });
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    range.addEventListener("change", () => set(Number(range.value), true));
    const name = pop.querySelector<HTMLElement>(`label[for="fo-${a.tag}"]`)!;
    name.title = "Double-click to reset";
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    name.addEventListener("dblclick", () => {
      num.value = String(a.def);
      set(a.def, true);
    });
  }
  formRows(pop); // (the rows of every chip's form, ADR 0201)
  popHost().appendChild(pop);
  place(pop, anchor);
  anchor.setAttribute("aria-expanded", "true");
  open = { pop, anchor, picker: { destroy() {} }, onClose: o.onClose };
  pop.querySelector<HTMLElement>('button[role="tab"][aria-selected="true"]')?.focus(); // (the tab: the arrows and Tab go on from there)
}

// ---- Adjust: the non-destructive adjustments of a picture (ADR 0118) -------------------------------------------------------------

export interface AdjustOptions {
  /** Where the layer tabs and the save row go when the panel keeps them in place above and below the numbers (ui/panel.ts); without them they stay in the list. */
  subHost?: HTMLElement;
  footHost?: HTMLElement;
  /** The numbers now (those of the first picked picture). */
  adjust: Adjust;
  /** Stills are adjusted pixel by pixel; video and GIF through a filter (every adjustment too, but sharpen and grain can slow playback of a big video). */
  stills: boolean;
  count: number;
  /** Every step of a slider: the adjustments to show now (not stored). */
  onInput(a: Adjust): void;
  /** The saved adjustments (Styles in the library, ADR 0120): the list now, and saving the numbers as a new one. */
  styles: { save(name: string, a: Adjust): Promise<void>; gradients(): Array<{ name: string; stops: readonly GradientStop[] }> };
  /** Open the Styles panel, where saved adjustments are applied. */
  onStyles(): void;
  /** A slider is let go, a number typed, or Reset pressed: store them. */
  onChange(a: Adjust, label: string): void;
  onClose?(): void;
}

const DEFAULT_MAP: readonly GradientStop[] = [{ o: 0, c: "#1e1b4b" }, { o: 1, c: "#f59e0b" }];

/** Fill `host` (the body of the Adjust panel) with the adjustment controls for the picked pictures (ADR 0118; a dock panel, ADR 0123). Call again to show other pictures. */
/** Which adjustments have their advanced controls open (ADR 0190), remembered on this device. */
const ADV_KEY = "canvast.adjust.open";
const advOpen: Set<string> = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(ADV_KEY) ?? "[]") as unknown;
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 20) : []);
  } catch {
    return new Set<string>();
  }
})();
const saveAdvOpen = (): void => {
  try {
    localStorage.setItem(ADV_KEY, JSON.stringify([...advOpen]));
  } catch { /* (no storage: open for this session only) */ }
};

export function buildAdjustPanel(host: HTMLElement, o: AdjustOptions): { current(): Adjust; reset(): void } {
  // The panel works on one layer of a stack at a time; changing layer builds it again for that layer.
  let inner: { current(): Adjust; reset(): void } = buildAdjustLayer(host, o, 0, (adjust, layer) => {
    inner = buildAdjustLayer(host, { ...o, adjust }, layer, go);
  });
  const go = (adjust: Adjust, layer: number): void => {
    inner = buildAdjustLayer(host, { ...o, adjust }, layer, go);
  };
  return { current: () => inner.current(), reset: () => inner.reset() };
}

function buildAdjustLayer(host: HTMLElement, o: AdjustOptions, layerAt: number, go: (adjust: Adjust, layer: number) => void): { current(): Adjust; reset(): void } {
  closeChild();
  const layers = layersOf(o.adjust).map((l) => {
    const { next: _n, ...one } = l;
    return one as Adjust;
  });
  if (!layers.length) layers.push({});
  const idx = Math.max(0, Math.min(layerAt, layers.length - 1));
  /** The whole stack with the layer being edited as it is now. */
  const compose = (cur: Adjust): Adjust => layers.reduceRight<Adjust | undefined>((next, l, i) => ({ ...(i === idx ? cur : l), ...(next ? { next } : {}) }), undefined)!;
  const pop = document.createElement("div");
  pop.className = "adjust-pop";
  host.replaceChildren(pop);
  const rows = ADJUSTMENTS;
  let cur: Adjust = { ...layers[idx]! };
  const emitInput = (): void => {
    syncResets();
    o.onInput(compose(cur));
  };
  const emitChange = (label: string): void => {
    syncResets();
    o.onChange(compose(cur), label);
  };
  /** What each adjustment with advanced controls holds under its fold (ADR 0190): a choice first, then numbers. */
  const ADVANCED: Partial<Record<AdjustKey, { keys: readonly AdjustKey[]; lead?: () => string }>> = {
    blur: { keys: ["blurAngle", "blurNear", "blurOffset", "blurCenterX", "blurCenterY", "blurQuality"], lead: () => blurTypeRow() },
    sharpen: { keys: ["sharpenRadius"] },
    grain: { keys: ["grainSize", "grainColour"] },
    surfaceStrength: { keys: ["surfaceSize", "surfaceSeed"], lead: () => surfaceRow() },
    pixelate: { keys: [], lead: () => pixelShapeRow() },
  };
  const GROUPS: Array<[string, readonly AdjustKey[]]> = [
    ["Light", ["exposure", "contrast", "highlights", "shadows"]],
    ["Colour", ["temperature", "tint", "saturation", "vibrance", "red", "green", "blue"]],
    ["Detail", ["blur", "sharpen", "grain", "surfaceStrength", "pixelate"]],
    ["Drop shadow", ["dropOpacity", "dropX", "dropY", "dropBlur", "dropSpread"]],
    ["Inner shadow", ["innerOpacity", "innerX", "innerY", "innerBlur", "innerSpread"]],
  ];
  /** The colour of a shadow: a row under its numbers. */
  const SHADOW_COLOUR: Record<string, "dropColor" | "innerColor"> = { "Drop shadow": "dropColor", "Inner shadow": "innerColor" };
  const colourRow = (name: string): string => {
    const k = SHADOW_COLOUR[name];
    return k ? `<div class="adj-row"><label class="adj-label" for="adj-${k}">Colour</label><button type="button" class="set-colour" id="adj-${k}" data-adj-colour="${k}" data-name="${name} colour" aria-haspopup="dialog" aria-expanded="false" aria-label="${name} colour" title="${name} colour: open the colour picker"><span class="set-colour-dot" style="background:${esc((cur[k] ?? "#000000").slice(0, 7))}"></span><span class="set-colour-hex">${esc((cur[k] ?? "#000000").slice(0, 7))}</span></button></div>` : "";
  };
  /** What each group holds, so its Reset can take it all off (a shadow's colour with it). */
  const GROUP_FIELDS: Record<string, readonly (keyof Adjust)[]> = {
    ...Object.fromEntries(GROUPS.map(([name, keys]) => [name, [...keys, ...keys.flatMap((k) => ADVANCED[k]?.keys ?? []), ...(SHADOW_COLOUR[name] ? [SHADOW_COLOUR[name]!] : []), ...(name === "Detail" ? (["blurType", "pixelShape", "surface"] as const) : [])]])),
    "Gradient map": ["map"],
    Levels: ["levels"],
    Curves: ["curves"],
  };
  const groupChanged = (name: string): boolean => GROUP_FIELDS[name]!.some((k) => (typeof cur[k] === "number" ? cur[k] !== 0 : k === "dropColor" || k === "innerColor" ? false : !!cur[k]));
  /** The heading of a group, with the button that puts the whole group back. */
  const head = (name: string): string => groupHeadHtml(name, groupChanged(name));
  const syncResets = (): void => {
    for (const b of pop.querySelectorAll<HTMLButtonElement>("[data-group-reset]")) b.disabled = !groupChanged(b.dataset["groupReset"]!);
  };
  /** The cells of pixelate: squares or round dots (ADR 0190). */
  const pixelShapeRow = (): string =>
    `<div class="adj-row has-select"><label class="adj-label" for="adj-pixel-shape">Shape</label><select id="adj-pixel-shape" data-adj-pixel-shape aria-label="Pixelate shape"><option value=""${cur.pixelShape ? "" : " selected"}>Squares</option><option value="dots"${cur.pixelShape === "dots" ? " selected" : ""}>Dots</option></select></div>`;
  /** Which material a surface is of. */
  const surfaceRow = (): string =>
    `<div class="adj-row has-select"><label class="adj-label" for="adj-surface">Material</label><select id="adj-surface" data-adj-surface aria-label="Surface material">${SURFACES.map(([v, l]) => `<option value="${v}"${(cur.surface ?? "noise") === v ? " selected" : ""}>${l}</option>`).join("")}</select></div>`;
  /** How a blur spreads (ADR 0189): soft, along a line, out from the middle, round it; the angle row only for a line. */
  const blurTypeRow = (): string =>
    `<div class="adj-row has-select"><label class="adj-label" for="adj-blur-type">Type</label><select id="adj-blur-type" data-adj-blur-type aria-label="Blur type">${BLUR_TYPES.map(([v, l]) => `<option value="${v}"${(cur.blurType ?? "") === v ? " selected" : ""}>${l}</option>`).join("")}</select></div>`;
  /** Which advanced rows a blur of this type shows (ADR 0190). */
  const advShown = (k: AdjustKey): boolean =>
    k === "blurAngle" ? cur.blurType === "motion" || cur.blurType === "side" : k === "blurNear" ? cur.blurType === "side" : k === "blurOffset" ? cur.blurType === "motion" : k === "blurCenterX" || k === "blurCenterY" ? cur.blurType === "zoom" || cur.blurType === "spin" : k === "blurQuality" ? !!cur.blurType && cur.blurType !== "side" : true;
  /** An adjustment's advanced controls, folded under its row (open where they were left open, on this device). */
  const advanced = (k: AdjustKey): string => {
    const adv = ADVANCED[k];
    if (!adv) return "";
    const open = advOpen.has(k);
    return `<div class="adj-adv" data-adv-of="${k}"${open ? "" : " hidden"}>${adv.lead?.() ?? ""}${adv.keys.map((a) => row(rows.find((r) => r.key === a)!, !advShown(a))).join("")}</div>`;
  };
  const row = (s: (typeof rows)[number], hide = false): string =>
    `<div class="adj-row${cur[s.key] ? " is-changed" : ""}"${hide ? " hidden" : ""} data-adj-row="${s.key}">${ADVANCED[s.key] ? `<span class="adj-label adj-fold"><button type="button" class="adj-more" data-adj-more="${s.key}" aria-expanded="${advOpen.has(s.key)}" aria-label="More ${s.label.toLowerCase()} settings" title="More ${s.label.toLowerCase()} settings">${ICONS.chevronDown}</button><label for="adj-num-${s.key}" title="Double-click to reset ${s.label}">${s.label}</label></span>` : `<label class="adj-label" for="adj-num-${s.key}" title="Double-click to reset ${s.label}">${s.label}</label>`}<input type="range" id="adj-${s.key}" data-adj="${s.key}" min="${s.min}" max="${s.slide ?? s.max}" step="1" value="${cur[s.key] ?? 0}" aria-label="${s.label}"><input type="number" class="adj-num" id="adj-num-${s.key}" data-adj-num="${s.key}" min="${s.min}" max="${s.max}" step="1" value="${cur[s.key] ?? 0}" aria-label="${s.label} (number)"></div>`;
  let saved = o.styles.gradients();
  const sameStops = (a: readonly GradientStop[], b: readonly GradientStop[]): boolean => JSON.stringify(a) === JSON.stringify(b);
  const mapIndex = (): string => (!cur.map ? "" : String(saved.findIndex((g) => sameStops(g.stops, cur.map!.stops)))).replace("-1", "keep");
  const mapOptions = (): string => saved.map((g, i) => `<option value="${i}">${esc(g.name)}</option>`).join("");
  const mapSection = (): string =>
    `<section class="adj-group" aria-label="Gradient map">${head("Gradient map")}<div class="adj-map"><select data-adj-map aria-label="Gradient map: a saved gradient that the brightness of the picture is mapped onto"><option value="">None</option><option value="custom">Make a custom gradient…</option><option value="keep" hidden>Custom gradient</option>${mapOptions()}</select><span class="adj-map-bar" data-map-bar></span><button type="button" class="adj-map-edit" data-map-edit hidden>Edit the gradient</button></div><div class="adj-row" data-map-amount-row${cur.map ? "" : " hidden"}><label class="adj-label" for="adj-map-amount">Amount</label><input type="range" id="adj-map-amount" data-map-amount min="1" max="100" step="1" value="${cur.map?.amount ?? 100}" aria-label="Gradient map amount"><output class="adj-map-out" data-map-out>${cur.map?.amount ?? 100}</output></div>${saved.length ? "" : `<p class="op-note">Save a gradient from the fill or outline picker to use it here.</p>`}</section>`;
  const CH: Array<[Channel, string]> = [["master", "All"], ["r", "Red"], ["g", "Green"], ["b", "Blue"]];
  const chSelect = (name: string): string => `<select data-${name} aria-label="${name === "lv-ch" ? "Levels" : "Curve"}: which channel">${CH.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>`;
  const layerTabs = `<div class="adj-layers" role="group" aria-label="Layers of adjustments">${layers.map((_, i) => `<button type="button" data-layer="${i}" aria-pressed="${i === idx}">${i + 1}</button>`).join("")}${layers.length < MAX_LAYERS ? `<button type="button" data-layer-add aria-label="Add a layer of adjustments after this one" title="Add a layer">+</button>` : ""}${layers.length > 1 ? `<button type="button" data-layer-del aria-label="Remove this layer" title="Remove this layer">${ICONS.x}</button>` : ""}</div>`;
  const levelsSection = `<section class="adj-group" aria-label="Levels">${head("Levels")}<div class="adj-row has-select">${chSelect("lv-ch")}</div><div class="adj-row" data-lv-row><label class="adj-label" for="adj-lv-black">Black point</label><input type="number" class="adj-num" id="adj-lv-black" data-lv="black" min="0" max="254" step="1" aria-label="Levels: black point"><label class="adj-label" for="adj-lv-white">White point</label><input type="number" class="adj-num" id="adj-lv-white" data-lv="white" min="1" max="255" step="1" aria-label="Levels: white point"><label class="adj-label" for="adj-lv-gamma">Gamma</label><input type="number" class="adj-num" id="adj-lv-gamma" data-lv="gamma" min="0.1" max="5" step="0.05" aria-label="Levels: gamma"></div></section>`;
  const curvesSection = `<section class="adj-group" aria-label="Curves">${head("Curves")}<div class="adj-row has-select">${chSelect("cv-ch")}<button type="button" data-cv-reset>Reset curve</button></div><canvas class="adj-curve" data-curve width="192" height="192" tabindex="0" role="application" aria-label="Curve: drag a point, click to add one, double-click a point to remove it. With the keyboard: [ and ] choose a point, arrows move it, Delete removes it"></canvas></section>`;
  pop.innerHTML =
    layerTabs +
    `<header class="adj-head"><span class="adj-note">${o.count > 1 ? `Shows the first of ${o.count} pictures; applies to all.` : "The file is not changed."}</span></header>` +
    GROUPS.map(([name, keys]) => `<section class="adj-group" aria-label="${name}">${head(name)}${keys.map((k) => row(rows.find((r) => r.key === k)!) + advanced(k)).join("")}${colourRow(name)}</section>`).join("") +
    mapSection() +
    levelsSection +
    curvesSection +
    (o.stills ? "" : `<p class="op-note">Sharpen and grain can slow the playback of a big video.</p>`) +
    `<footer class="adj-foot"><div class="adj-save"><input type="text" class="adj-name" data-adj-name maxlength="60" placeholder="Name to save these as" autocomplete="off" spellcheck="false" aria-label="Name of the adjustment to save"><button type="button" class="layer-btn" data-adj-save aria-label="Save" title="Save these adjustments in the Styles panel">${ICONS.save}</button></div><button type="button" class="adj-open" data-adj-open>${ICONS.swatchBook}<span>Saved adjustments</span></button></footer>`;
  scrubNumbers(pop);
  if (o.subHost) o.subHost.replaceChildren(pop.querySelector(".adj-layers")!);
  if (o.footHost) o.footHost.replaceChildren(pop.querySelector(".adj-foot")!);
  const mapSelect = pop.querySelector<HTMLSelectElement>("[data-adj-map]")!;
  const mapBar = pop.querySelector<HTMLElement>("[data-map-bar]")!;
  const mapRow = pop.querySelector<HTMLElement>("[data-map-amount-row]")!;
  const closeEditor = (): void => closeChild();
  const openEditor = (): void => {
    if (!cur.map) return;
    openChildGradient(pop, {
      name: "Gradient map: gradient",
      stops: cur.map.stops,
      onInput: (stops) => {
        cur = { ...cur, map: { stops, amount: cur.map?.amount ?? 100 } };
        mapBar.style.backgroundImage = gradientCss({ type: "linear", x0: 0, y0: 0, x1: 1, y1: 0, stops });
        schedulePreview();
      },
      onChange: (stops) => {
        cur = { ...cur, map: { stops, amount: cur.map?.amount ?? 100 } };
        mapSelect.value = mapIndex();
        cancelPreview();
        emitChange("Adjust picture");
      },
      onSaved: () => {
        // a gradient was saved from the floating editor: the list of this select has it too (and the map is that gradient)
        saved = o.styles.gradients();
        for (const opt of [...mapSelect.options].filter((x) => /^\d+$/.test(x.value))) opt.remove();
        mapSelect.insertAdjacentHTML("beforeend", mapOptions());
        mapSelect.value = mapIndex();
      },
    });
  };
  const syncMap = (): void => {
    mapSelect.value = mapIndex();
    mapBar.style.backgroundImage = cur.map ? gradientCss({ type: "linear", x0: 0, y0: 0, x1: 1, y1: 0, stops: cur.map.stops }) : "";
    mapBar.hidden = !cur.map;
    mapRow.hidden = !cur.map;
    mapEdit.hidden = !cur.map;
    if (!cur.map) closeEditor();
  };
  const mapEdit = pop.querySelector<HTMLElement>("[data-map-edit]")!;
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  mapEdit.addEventListener("click", openEditor);
  syncMap();
  let frame = 0;
  let pending = false;
  /** Preview the numbers now (the first change of a burst must not wait: a panel built again in that frame would lose it), then at most once a frame with the latest. */
  const schedulePreview = (): void => {
    if (frame) {
      pending = true;
      return;
    }
    emitInput();
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (pending) {
        pending = false;
        emitInput();
      }
    });
  };
  const cancelPreview = (): void => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    pending = false;
  };
  const set = (key: AdjustKey, v: number): void => {
    cur = { ...cur, [key]: v };
    const r = pop.querySelector<HTMLInputElement>(`[data-adj="${key}"]`)!, n = pop.querySelector<HTMLInputElement>(`[data-adj-num="${key}"]`)!;
    r.value = String(v);
    n.value = String(v);
    r.closest(".adj-row")!.classList.toggle("is-changed", v !== 0);
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  pop.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    const key = (t.dataset["adj"] ?? t.dataset["adjNum"]) as AdjustKey | undefined;
    if (!key || t.value === "" || !Number.isFinite(Number(t.value))) return;
    const first = (key === "dropOpacity" || key === "innerOpacity") && !cur[key] && Number(t.value) > 0 && !cur[key.replace("Opacity", "X") as AdjustKey] && !cur[key.replace("Opacity", "Y") as AdjustKey] && !cur[key.replace("Opacity", "Blur") as AdjustKey];
    set(key, Number(t.value));
    // a shadow turned on for the first time starts as a soft one a little below, not a hard one right behind
    if (first) for (const [part, v] of Object.entries(SHADOW_START)) if (v) set(key.replace("Opacity", part) as AdjustKey, v);
    // one preview a frame, the latest numbers (a fast drag makes many more input events than a screen can show)
    schedulePreview();
  });
  const setMap = (m: Adjust["map"]): void => {
    const { map: _m, ...rest } = cur;
    cur = m ? { ...rest, map: m } : rest;
    syncMap();
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  mapSelect.addEventListener("change", () => {
    const v = mapSelect.value;
    if (v === "keep") return;
    closeEditor();
    const g = v === "" ? undefined : v === "custom" ? { stops: cur.map?.stops ?? DEFAULT_MAP } : saved[Number(v)];
    setMap(g ? { stops: g.stops, amount: cur.map?.amount ?? 100 } : undefined);
    if (v === "custom") {
      mapSelect.value = "keep";
      requestAnimationFrame(openEditor); // (after the panel has taken its place, so the editor floats beside it)
    }
    mapOut.textContent = String(cur.map?.amount ?? 100);
    emitChange("Adjust picture");
  });
  const mapAmount = pop.querySelector<HTMLInputElement>("[data-map-amount]")!;
  const mapOut = pop.querySelector<HTMLElement>("[data-map-out]")!;
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  mapAmount.addEventListener("input", () => {
    if (!cur.map) return;
    setMap({ stops: cur.map.stops, amount: Number(mapAmount.value) });
    mapOut.textContent = mapAmount.value;
    schedulePreview();
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  mapAmount.addEventListener("change", () => {
    cancelPreview();
    emitChange("Adjust picture");
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  pop.addEventListener("dblclick", (e) => {
    const key = (e.target as HTMLElement).closest<HTMLElement>("[data-adj-row]")?.dataset["adjRow"] as AdjustKey | undefined;
    if (!key || !cur[key]) return;
    set(key, 0);
    const { [key]: _gone, ...rest } = cur;
    cur = rest;
    emitChange("Adjust picture");
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  pop.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.hasAttribute("data-adj-blur-type")) {
      const { blurType: _t, ...rest } = cur;
      cur = t.value ? { ...rest, blurType: t.value as BlurType } : rest;
      for (const k of ADVANCED.blur!.keys) pop.querySelector<HTMLElement>(`[data-adj-row="${k}"]`)!.hidden = !advShown(k);
      cancelPreview();
      emitChange("Blur type");
      return;
    }
    if (t.hasAttribute("data-adj-surface")) {
      const { surface: _s, ...rest } = cur;
      cur = t.value === "noise" ? rest : { ...rest, surface: t.value as SurfaceKind };
      cancelPreview();
      emitChange("Surface material");
      return;
    }
    if (t.hasAttribute("data-adj-pixel-shape")) {
      const { pixelShape: _s, ...rest } = cur;
      cur = t.value === "dots" ? { ...rest, pixelShape: "dots" } : rest;
      cancelPreview();
      emitChange("Pixelate shape");
      return;
    }
    if (t.dataset["adj"] || t.dataset["adjNum"]) {
      cancelPreview();
      emitChange("Adjust picture");
    }
  });
  const onClick = (e: Event): void => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset["adjMore"]) {
      // (an adjustment's advanced controls fold out and in; remembered on this device)
      const k = b.dataset["adjMore"] as AdjustKey;
      const open = !advOpen.has(k);
      if (open) advOpen.add(k);
      else advOpen.delete(k);
      saveAdvOpen();
      b.setAttribute("aria-expanded", String(open));
      pop.querySelector<HTMLElement>(`[data-adv-of="${k}"]`)!.hidden = !open;
      return;
    }
    if (b.dataset["adjColour"]) {
      // a shadow's colour: the app's picker beside the panel (a second press closes it)
      const k = b.dataset["adjColour"] as "dropColor" | "innerColor";
      if (child && b.getAttribute("aria-expanded") === "true") return closeChild();
      const chip = b.querySelector<HTMLElement>(".set-colour-dot")!;
      const hexText = b.querySelector<HTMLElement>(".set-colour-hex")!;
      openChildColour(pop, {
        name: b.dataset["name"]!,
        value: (cur[k] ?? "#000000").slice(0, 7),
        onInput: (hex) => {
          cur = { ...cur, [k]: hex };
          chip.style.background = hex;
          hexText.textContent = hex;
          schedulePreview();
        },
        onChange: (hex) => {
          cur = { ...cur, [k]: hex };
          cancelPreview();
          emitChange("Adjust picture");
        },
        onClose: () => b.setAttribute("aria-expanded", "false"),
      });
      b.setAttribute("aria-expanded", "true");
      return;
    }
    if (b.dataset["groupReset"]) {
      const name = b.dataset["groupReset"];
      const gone = new Set<string>(GROUP_FIELDS[name]!);
      cur = Object.fromEntries(Object.entries(cur).filter(([k]) => !gone.has(k))) as Adjust;
      o.onChange(compose(cur), `Reset ${name.toLowerCase()}`);
      go(compose(cur), idx); // (the panel is built again, so every slider, curve and gradient shows it)
    } else if (b.hasAttribute("data-adj-open")) {
      o.onStyles();
    } else if (b.hasAttribute("data-adj-save")) {
      const name = (o.footHost ?? pop).querySelector<HTMLInputElement>("[data-adj-name]")!;
      void o.styles.save(name.value, cur).then(() => {
        name.value = "";
        name.placeholder = "Saved. See it in Styles";
      });
    } else if (b.dataset["layer"] !== undefined) go(compose(cur), Number(b.dataset["layer"]));
    else if (b.hasAttribute("data-layer-add")) {
      // a new, empty layer after the last (kept only once it changes something)
      const withNew = (a: Adjust): Adjust => (a.next ? { ...a, next: withNew(a.next) } : { ...a, next: {} });
      go(withNew(compose(cur)), layers.length);
    }
    else if (b.hasAttribute("data-layer-del")) {
      const rest = layers.filter((_, i) => i !== idx);
      const whole = rest.reduceRight<Adjust | undefined>((next, l) => ({ ...l, ...(next ? { next } : {}) }), undefined) ?? {};
      o.onChange(whole, "Remove adjustment layer");
      go(whole, Math.max(0, idx - 1));
    }
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  for (const h of [pop, o.subHost, o.footHost]) if (h) h.onclick = onClick; // (replaced, not added, each time the layer is built again)

  // ---- levels (ADR 0136) -------------------------------------------------------------------------------------------------------
  let lvCh: Channel = "master";
  const lvInput = (k: "black" | "white" | "gamma"): HTMLInputElement => pop.querySelector<HTMLInputElement>(`[data-lv="${k}"]`)!;
  const syncLevels = (): void => {
    const l = cur.levels?.[lvCh];
    lvInput("black").value = String(l?.black ?? 0);
    lvInput("white").value = String(l?.white ?? 255);
    lvInput("gamma").value = String(l?.gamma ?? 1);
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  pop.querySelector<HTMLSelectElement>("[data-lv-ch]")!.addEventListener("change", (e) => {
    lvCh = (e.target as HTMLSelectElement).value as Channel;
    syncLevels();
  });
  for (const k of ["black", "white", "gamma"] as const) {
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    lvInput(k).addEventListener("input", () => {
      const v = Number(lvInput(k).value);
      if (!Number.isFinite(v) || lvInput(k).value === "") return;
      cur = { ...cur, levels: { ...cur.levels, [lvCh]: { ...cur.levels?.[lvCh], [k]: v } } };
      schedulePreview();
    });
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    lvInput(k).addEventListener("change", () => {
      cancelPreview();
      emitChange("Adjust picture");
      const clean = cleanAdjust(cur);
      cur = { ...cur, ...(clean?.levels ? { levels: clean.levels } : { levels: undefined }) } as Adjust;
      syncLevels();
    });
  }
  syncLevels();

  // ---- curves (ADR 0136) -------------------------------------------------------------------------------------------------------
  let cvCh: Channel = "master";
  let picked = -1;
  const cv = pop.querySelector<HTMLCanvasElement>("[data-curve]")!;
  const SIZE = 192, PAD = 6;
  const toXY = (x: number, y: number): [number, number] => [PAD + (x / 255) * (SIZE - 2 * PAD), SIZE - PAD - (y / 255) * (SIZE - 2 * PAD)];
  const fromXY = (px: number, py: number): [number, number] => [Math.max(0, Math.min(255, Math.round(((px - PAD) / (SIZE - 2 * PAD)) * 255))), Math.max(0, Math.min(255, Math.round(((SIZE - PAD - py) / (SIZE - 2 * PAD)) * 255)))];
  const points = (): Array<[number, number]> => (cur.curves?.[cvCh] ? cur.curves[cvCh]!.map((p) => [p[0], p[1]] as [number, number]) : [[0, 0], [255, 255]]);
  const setPoints = (pts: Array<[number, number]>): void => {
    pts.sort((a, b) => a[0] - b[0]);
    cur = { ...cur, curves: { ...cur.curves, [cvCh]: pts } };
  };
  const drawCurve = (): void => {
    const g = cv.getContext("2d")!;
    const css = getComputedStyle(cv);
    g.clearRect(0, 0, SIZE, SIZE);
    g.strokeStyle = css.getPropertyValue("--hud-border");
    g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const [x, y] = toXY((i * 255) / 4, (i * 255) / 4);
      g.beginPath();
      g.moveTo(x, PAD);
      g.lineTo(x, SIZE - PAD);
      g.moveTo(PAD, y);
      g.lineTo(SIZE - PAD, y);
      g.stroke();
    }
    const pts = points();
    const f = curveFn(pts);
    g.strokeStyle = css.getPropertyValue("--hud-accent");
    g.lineWidth = 2;
    g.beginPath();
    for (let x = 0; x <= 255; x += 3) {
      const [px, py] = toXY(x, f(x));
      if (x === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
    g.fillStyle = css.getPropertyValue("--hud-fg");
    pts.forEach(([x, y], i) => {
      const [px, py] = toXY(x, y);
      g.beginPath();
      g.arc(px, py, i === picked ? 5 : 3.5, 0, 7);
      g.fill();
    });
  };
  const hit = (px: number, py: number): number => points().findIndex(([x, y]) => Math.hypot(toXY(x, y)[0] - px, toXY(x, y)[1] - py) <= 8);
  const local = (e: PointerEvent): [number, number] => {
    const r = cv.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE];
  };
  const curveInput = (): void => {
    schedulePreview();
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  cv.addEventListener("pointerdown", (e) => {
    const [px, py] = local(e);
    let i = hit(px, py);
    if (i < 0) {
      const pts = points();
      if (pts.length >= MAX_CURVE_POINTS) return;
      pts.push(fromXY(px, py));
      setPoints(pts);
      i = points().findIndex(([x, y]) => (x === fromXY(px, py)[0] && y === fromXY(px, py)[1]));
      curveInput();
    }
    picked = i;
    cv.setPointerCapture(e.pointerId);
    cv.focus();
    drawCurve();
  });
  cv.addEventListener("pointermove", (e) => {
    if (picked < 0 || !(e.buttons & 1)) return;
    const pts = points();
    const [x, y] = fromXY(...local(e));
    // between its neighbours (points stay in order) and anywhere up and down
    const lo = picked > 0 ? pts[picked - 1]![0] + 1 : 0, hi = picked < pts.length - 1 ? pts[picked + 1]![0] - 1 : 255;
    pts[picked] = [Math.max(lo, Math.min(hi, x)), y];
    setPoints(pts);
    drawCurve();
    curveInput();
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  cv.addEventListener("pointerup", () => {
    if (picked < 0) return;
    cancelPreview();
    emitChange("Adjust picture");
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  cv.addEventListener("dblclick", (e) => {
    const i = hit(...local(e as unknown as PointerEvent));
    const pts = points();
    if (i < 0 || pts.length <= 2) return;
    pts.splice(i, 1);
    picked = -1;
    setPoints(pts);
    drawCurve();
    emitChange("Adjust picture");
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  cv.addEventListener("keydown", (e) => {
    const pts = points();
    if (e.key === "[" || e.key === "]") {
      picked = (picked + (e.key === "]" ? 1 : -1) + pts.length) % pts.length;
    } else if (picked >= 0 && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      const step = e.shiftKey ? 10 : 1;
      const [x, y] = pts[picked]!;
      pts[picked] = [Math.max(0, Math.min(255, x + (e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0))), Math.max(0, Math.min(255, y + (e.key === "ArrowUp" ? step : e.key === "ArrowDown" ? -step : 0)))];
      setPoints(pts);
      emitChange("Adjust picture");
    } else if ((e.key === "Delete" || e.key === "Backspace") && picked >= 0 && pts.length > 2) {
      pts.splice(picked, 1);
      picked = -1;
      setPoints(pts);
      emitChange("Adjust picture");
    } else return;
    e.preventDefault();
    drawCurve();
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  pop.querySelector<HTMLSelectElement>("[data-cv-ch]")!.addEventListener("change", (e) => {
    cvCh = (e.target as HTMLSelectElement).value as Channel;
    picked = -1;
    drawCurve();
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  pop.querySelector<HTMLElement>("[data-cv-reset]")!.addEventListener("click", () => {
    const { [cvCh]: _gone, ...rest } = cur.curves ?? {};
    cur = { ...cur, curves: Object.keys(rest).length ? rest : undefined } as Adjust;
    picked = -1;
    drawCurve();
    emitChange("Adjust picture");
  });
  drawCurve();
  /** Every slider, the gradient map, the levels and the curves of this layer back to nothing (the panel's Reset button). */
  const reset = (): void => {
    for (const s of rows) set(s.key, 0);
    cur = {};
    syncMap();
    syncLevels();
    drawCurve();
    emitChange("Reset adjustments");
  };
  return { current: () => compose(cur), reset };
}
