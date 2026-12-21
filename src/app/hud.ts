import * as D from "../core/dyadic";
import { readOnlyWhy } from "../storage/guest-page";
import { LOG10_2 } from "../core/dyadic";
import { approxIn, depthOf } from "../core/frames";
import type { ViewState } from "./view-state";
import { MAX_JUMP_LEVELS, TURN_STEP, goHome, parseZoomLevel, viewLevel, zoomByStep, zoomTo } from "../interaction/navigation";
import type { FrameStats } from "./frame-stats";
import { FpsMeter } from "./fps-meter";
import { ICONS } from "../ui/icons";
import { syncScroll } from "../ui/bar";
import { openColourPopover } from "../ui/colour-popover";
import { hexOfCss } from "../ui/text-editor";
import { commands, pressCommand, runCommand } from "../commands/registry";
import { markCommands } from "../commands/from-bars";
import type { Command } from "../commands/types";
import { type MenuItem, commandRows, openMoreMenu } from "../ui/more-menu";
import { classWhen } from "../ui/class-when";
import { plural } from "../doc/plural";

/** Simple: zoom and whether it is saved, in plain words. More: adds position, objects and how smoothly it runs. Technical: the numbers. Hidden: nothing. */
export type InfoMode = "simple" | "more" | "technical" | "hidden";
const MODES: readonly InfoMode[] = ["simple", "more", "technical", "hidden"];
const MODE_LABEL: Record<InfoMode, string> = { simple: "Simple", more: "More", technical: "Technical", hidden: "Hidden" };
/** The small number in the corner of the button (1 to 3: how much is shown; 0: nothing), where the corner mark of a menu button sits. */
const MODE_LEVEL: Record<InfoMode, string> = { simple: "1", more: "2", technical: "3", hidden: "0" };

/** The zoom as a magnification a person reads: 1.33×, 250×, 10^300× (and 0.25× when zoomed out). */
export function friendlyZoom(levels: bigint, frac: number): string {
  const z = Number(levels) + frac;
  if (Math.abs(z) <= 36) {
    const f = 2 ** z;
    const text = f >= 100 ? Math.round(f).toLocaleString("en") : f >= 10 ? f.toFixed(1) : f >= 0.1 ? f.toFixed(2) : f.toPrecision(2);
    return `${text.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")}×`;
  }
  return `10^${Math.round(z * LOG10_2).toLocaleString("en")}×`;
}

/** The save state in plain words (the technical view keeps the exact one). */
function plainSave(state: string): string {
  switch (state) {
    case "verified":
    case "committed":
      return "Saved";
    case "queued":
    case "saving":
      return "Saving…";
    case "readonly":
      return `View only: ${readOnlyWhy()}`;
    case "conflict":
      return "Not saved: changed in another tab";
    case "unavailable":
      return "Not saved: storage unavailable";
    default:
      return "Not saved";
  }
}

export type CanvasPattern = "grid" | "dots" | "scale" | "none";
/** How long the background button is held to reset the colour (ms). */
const BACKGROUND_HOLD_MS = 600;
const PATTERNS: readonly CanvasPattern[] = ["grid", "dots", "scale", "none"];
const PATTERN_LABEL: Record<CanvasPattern, string> = { grid: "Grid", dots: "Dots", scale: "Multi-scale grid", none: "None" };
const PATTERN_ICON: Record<CanvasPattern, string> = { grid: ICONS.grid3x3, dots: ICONS.gripIcon, scale: ICONS.grid2x2, none: ICONS.squareIcon };

export type ItemNames = "all" | "picked" | "off";
const NAMES: readonly ItemNames[] = ["all", "picked", "off"];
const NAMES_LABEL: Record<ItemNames, string> = { all: "shown on every object", picked: "shown on the selected objects", off: "hidden" };
const NAMES_ICON: Record<ItemNames, string> = { all: ICONS.captions, picked: ICONS.scanText, off: ICONS.captionsOff };

export interface HudStatus {
  /** The names above items (Settings > Appearance > Object names), and a way to change them. */
  itemNames(): ItemNames;
  setItemNames(mode: ItemNames): void;
  subscribeItemNames(fn: () => void): void;
  /** Show a short message to the user. */
  notify(message: string): void;
  /** Short save-state text, e.g. "Saved". */
  saveText(): string;
  saveState(): string;
  subscribe(fn: () => void): void;
  /** The pattern behind the canvas (Settings > Appearance > Canvas pattern), and a way to change it. */
  pattern(): CanvasPattern;
  setPattern(pattern: CanvasPattern): void;
  subscribePattern(fn: () => void): void;
  /** The colour behind the canvas (#rrggbb; empty: the app's own), and a way to change it. */
  background(): string;
  setBackground(hex: string): void;
  subscribeBackground(fn: () => void): void;
  /** What the readout shows (Settings > Appearance > Information shown), and a way to change it. */
  infoMode(): InfoMode;
  setInfoMode(mode: InfoMode): void;
  subscribeInfo(fn: () => void): void;
  /** How much is on the canvas and how much of it is drawn now. */
  scene(): { objects: number; drawn: number; indexing: boolean };
  /** Adaptive quality level now (app/quality.ts). */
  quality(): number;
  /** Bring the selection, or everything visible at this zoom, into view (the buttons beside zoom in and out). */
  fit(kind: "selection" | "all"): void;
  hasSelection(): boolean;
  /** How many objects are selected (the info bar says it). */
  selectedCount(): number;
  /** Previous view and next view (ADR 0116): whether each is there, going, and a way to hear that they changed. */
  canCameraBack(): boolean;
  canCameraForward(): boolean;
  cameraBack(): void;
  cameraForward(): void;
  subscribeCamera(fn: () => void): void;
  /** Zen mode (ADR 0075): the floating bars and panels fade out until the pointer is over them. */
  toggleZen(): void;
  /** Random empty view, far from everything on the canvas (the dice). */
  randomView(): void;
  subscribeSelection(fn: () => void): void;
  /** Lines of internal state shown under the frame-rate readout (memory, queues, index). */
  diagnostics(): string[];
}

/**
 * Minimal navigation overlay: zoom read-out, center position, zoom buttons
 * and a Home button. The debug panel is shown only in debug mode.
 */
/** How long after the canvas's last frame the frame meter keeps counting before it rests (B125). */
const METER_REST_MS = 1000;

export function mountHud(root: HTMLElement, view: ViewState, stats: FrameStats, debug: boolean, status: HudStatus): () => void {
  root.innerHTML = `
    <div class="hud-bottom">
    <div class="hud-readout" aria-live="off">
      <button type="button" class="hud-zoom" data-testid="zoom-readout" title="Click to type a zoom level (e.g. 3000, 2^-500, 10^900)"></button>
      <input class="hud-zoom-input" data-testid="zoom-input" aria-label="Zoom level (log2), e.g. 3000, 2^-500 or 10^900" hidden spellcheck="false" autocomplete="off">
      <button type="button" class="hud-save" data-testid="save-status" aria-haspopup="dialog" aria-expanded="false" title="Storage status"></button>
      <span class="hud-sel" data-testid="selection-readout" hidden></span>
      <span class="hud-pos" data-testid="position-readout"></span>
      <span class="hud-objects" data-testid="objects-readout" hidden></span>
      <span class="hud-fps" data-testid="fps-readout" aria-live="off" hidden></span>
      <div class="hud-fps hud-diag" data-testid="diagnostics" aria-live="off" hidden></div>
    </div>
    <div class="hud-controls" data-cmd-group="View controls" role="toolbar" aria-label="Navigation">
      <button type="button" data-action="pattern" aria-label="Canvas pattern" title="Canvas pattern"></button>
      <button type="button" data-action="background" aria-haspopup="dialog" aria-label="Canvas background colour" title="Canvas background colour. Hold to go back to the app's own.">${ICONS.paintBucket}</button>
      <button type="button" data-action="info" aria-label="Information shown" title="Information shown"></button>
      <button type="button" data-action="names" aria-label="Object names" title="Object names"></button>
      <button type="button" data-action="turn" data-view-state aria-haspopup="menu" aria-expanded="false" aria-pressed="false" aria-label="Turn and mirror" title="Turn, mirror or grey the view">${ICONS.iterationCw}</button>
      <button type="button" data-action="zen" aria-pressed="false" aria-label="Zen mode" title="Zen mode (Z)">${ICONS.leaf}</button>
      <span class="hud-sep" role="separator"></span>
      <button type="button" data-action="zoom-out" aria-label="Zoom out" title="Zoom out (−)">${ICONS.minus}</button>
      <button type="button" data-action="zoom-in" aria-label="Zoom in" title="Zoom in (+)">${ICONS.plus}</button>
      <span class="hud-sep" role="separator"></span>
      <button type="button" data-action="cam-back" aria-label="Previous view" title="Previous view (Alt+Shift+Left)">${ICONS.cornerUpLeft}</button>
      <button type="button" data-action="random-view" aria-label="Random empty view" title="Random empty view">${ICONS.dice5}</button>
      <button type="button" data-action="cam-fwd" aria-label="Next view" title="Next view (Alt+Shift+Right)">${ICONS.cornerUpRight}</button>
      <span class="hud-sep" role="separator"></span>
      <button type="button" data-action="fit-selection" aria-label="Fit selection" title="Fit selection (Alt)">${ICONS.focus}</button>
      <button type="button" data-action="fit-all" aria-label="Fit all" title="Fit everything visible at this zoom in view (Alt again)">${ICONS.frame}</button>
      <button type="button" data-action="home" aria-label="Return to origin" title="Return to origin (0)">${ICONS.house}</button>
    </div>
    </div>
    <pre class="hud-debug" data-testid="debug-panel" ${debug ? "" : "hidden"}></pre>
  `;
  const zoomEl = root.querySelector<HTMLElement>(".hud-zoom")!;
  const zoomInput = root.querySelector<HTMLInputElement>(".hud-zoom-input")!;
  const posEl = root.querySelector<HTMLElement>(".hud-pos")!;
  const debugEl = root.querySelector<HTMLElement>(".hud-debug")!;
  const saveEl = root.querySelector<HTMLElement>(".hud-save")!;
  let lastProblem = "";
  const updateSave = (): void => {
    const state = status.saveState();
    const mode = status.infoMode();
    saveEl.textContent = mode === "technical" ? status.saveText() : plainSave(state);
    saveEl.dataset["state"] = state;
    // With the readout hidden a problem must still be seen: say it once, as a notice.
    const problem = ["readonly", "conflict", "error", "unavailable"].includes(state) ? state : "";
    if (mode === "hidden" && problem && problem !== lastProblem) status.notify(plainSave(state) + ".");
    lastProblem = problem;
  };
  status.subscribe(updateSave);

  const fitSelectionButton = root.querySelector<HTMLButtonElement>('[data-action="fit-selection"]')!;
  const selEl = root.querySelector<HTMLElement>(".hud-sel")!;
  const syncFit = (): void => {
    fitSelectionButton.disabled = !status.hasSelection();
    // (selected out of all on the canvas, NN/NN; nothing on an empty canvas)
    const n = status.selectedCount();
    const all = status.scene().objects;
    selEl.textContent = all ? `${n.toLocaleString("en")}/${all.toLocaleString("en")}` : "";
    selEl.title = `${n.toLocaleString("en")} of ${plural(all, "object")} selected`;
    selEl.hidden = all === 0;
  };
  status.subscribeSelection(syncFit);
  status.subscribe(syncFit);
  syncFit();
  const camBack = root.querySelector<HTMLButtonElement>('[data-action="cam-back"]')!;
  const camFwd = root.querySelector<HTMLButtonElement>('[data-action="cam-fwd"]')!;
  const syncCam = (): void => {
    camBack.disabled = !status.canCameraBack();
    camFwd.disabled = !status.canCameraForward();
  };
  status.subscribeCamera(syncCam);
  view.subscribe(syncCam);
  syncCam();
  // The view controls' commands (ADR 0205): the canvas's pattern and background, the names on items, what the info bar shows.
  const hc = (id: string, title: string, hint: string, name: string, choices: readonly string[], exec: (v: string) => void): Command => ({
    id, group: "View", kind: "view", title, hint, risk: "edit", why: () => null,
    options: [{ name, type: "choice", doc: choices.join(", "), required: true, choices }],
    exec: (o) => exec(String(o[name])),
  });
  const turned = (): string | null => (view.turn.deg || view.turn.mirror ? null : "The view is straight.");
  commands.setProvider("view-controls", () => [
    // (the person's own view alone: how the paper lies on the desk, nothing of the canvas)
    { id: "view.turnLeft", group: "View", kind: "view", title: "Turn left", hint: "The view alone, 15 degrees", icon: ICONS.iterationCcw, words: "rotate view canvas", risk: "edit", why: () => null, exec: () => view.setTurn(view.turn.deg - TURN_STEP) },
    { id: "view.turnRight", group: "View", kind: "view", title: "Turn right", hint: "The view alone, 15 degrees", icon: ICONS.iterationCw, words: "rotate view canvas", risk: "edit", why: () => null, options: [{ name: "degrees", type: "number", doc: "how far, clockwise (default 15)", min: -360, max: 360 }], exec: (o) => view.setTurn(view.turn.deg + (o["degrees"] === undefined ? TURN_STEP : Number(o["degrees"]))) },
    { id: "view.mirror", group: "View", kind: "view", title: "Mirror the view", hint: "To check a drawing; nothing changes", icon: ICONS.mirrorView, words: "flip horizontal check proportions", risk: "edit", why: () => null, exec: () => view.setTurn(-view.turn.deg, !view.turn.mirror) },
    { id: "view.straighten", group: "View", kind: "view", title: "Straighten the view", hint: "Not turned, not mirrored", icon: ICONS.straighten, words: "reset rotation upright", risk: "edit", why: turned, exec: () => view.setTurn(0, false) },
    { id: "view.greys", group: "View", kind: "view", title: "View in greys", hint: "To judge light and dark", icon: ICONS.contrast, words: "value study black white grayscale luminance", risk: "edit", why: () => null, exec: () => { view.greys = !view.greys; view.onTurn?.(); } },
    { id: "view.zoomTo", group: "View", kind: "view", title: "Zoom to level", hint: "3000, 2^-500 or 10^900", risk: "edit", why: () => null,
      options: [{ name: "level", type: "text", doc: "the zoom level: a number, 2^n or 10^n", required: true }],
      exec: (o) => {
        const level = parseZoomLevel(String(o["level"]));
        if (level === null) return { ok: false, error: `"${String(o["level"])}" is not a zoom level. Try 3000, 2^-500 or 10^900.` };
        if (!(Math.abs(level - viewLevel(view)) <= MAX_JUMP_LEVELS)) return { ok: false, error: "Jumps are limited to 2^50 (about 10^15) levels at a time; jump again to go further." };
        zoomTo(view, level);
        return { ok: true };
      } },
    hc("canvas.setPattern", "The canvas pattern", "A grid, dots, a scale or none", "pattern", PATTERNS, (v) => status.setPattern(v as CanvasPattern)),
    hc("view.setNames", "Names on items", "On all, on the selected, or off", "names", NAMES, (v) => status.setItemNames(v as ItemNames)),
    hc("view.setInfo", "The info bar", "Simple, more, technical or hidden", "mode", MODES, (v) => status.setInfoMode(v as InfoMode)),
    { id: "canvas.setBackground", group: "View", kind: "view", title: "Canvas background colour", hint: "A colour, or empty for the theme's", risk: "edit", why: () => null,
      options: [{ name: "colour", type: "text", doc: "#rrggbb, or empty for the theme's", required: true }],
      exec: (o) => {
        const c = String(o["colour"]).toLowerCase();
        if (c !== "" && !/^#[0-9a-f]{6}$/.test(c)) return { ok: false, error: '"colour" is #rrggbb, or empty.' };
        status.setBackground(c);
        return { ok: true };
      } },
  ]);
  const HUD_COMMAND: Readonly<Record<string, string>> = { "zoom-in": "view.zoomIn", "zoom-out": "view.zoomOut", "fit-selection": "view.fitSelection", "fit-all": "view.fitAll", "random-view": "view.random", "cam-back": "view.back", "cam-fwd": "view.forward", home: "view.home", zen: "view.zen" };
  markCommands(root, [['[data-testid="zoom-readout"]', "view.zoomTo"], ...Object.entries(HUD_COMMAND).map(([a, id]) => [`[data-action="${a}"]`, id] as const), ['[data-action="pattern"]', "canvas.setPattern"], ['[data-action="names"]', "view.setNames"], ['[data-action="info"]', "view.setInfo"], ['[data-action="background"]', "canvas.setBackground"]]);
  root.querySelector(".hud-controls")!.addEventListener("click", (e) => {
    const action = (e.target as HTMLElement).closest("button")?.dataset["action"] ?? "";
    if (HUD_COMMAND[action]) pressCommand(HUD_COMMAND[action]!);
    else if (action === "turn") {
      // view-state: (opens the list of them; each row is a command)
      const rows = (): MenuItem[] => commandRows(["view.turnLeft", "view.turnRight", ["view.mirror", { checked: view.turn.mirror }], ["view.greys", { checked: view.greys }], "view.straighten"]);
      openMoreMenu((e.target as HTMLElement).closest("button")!, rows(), "Turn and mirror", { keepOpen: true, refresh: rows });
    }
    else if (action === "pattern") pressCommand("canvas.setPattern", { pattern: PATTERNS[(PATTERNS.indexOf(status.pattern()) + 1) % PATTERNS.length]! });
    else if (action === "names") pressCommand("view.setNames", { names: NAMES[(NAMES.indexOf(status.itemNames()) + 1) % NAMES.length]! });
    else if (action === "info") pressCommand("view.setInfo", { mode: MODES[(MODES.indexOf(status.infoMode()) + 1) % MODES.length]! });
  });

  // Frames per second (app/fps-meter.ts): the display's frame rate, counted only while a view that shows it is on.
  const fpsEl = root.querySelector<HTMLElement>(".hud-fps")!;
  const diagEl = root.querySelector<HTMLElement>(".hud-diag")!;
  const objEl = root.querySelector<HTMLElement>(".hud-objects")!;
  const readout = root.querySelector<HTMLElement>(".hud-readout")!;
  // (classes for the stylesheet: a saving problem keeps the readout seen in Zen mode; with the readout hidden the controls take its place by the edge)
  classWhen(readout, "has-save-problem", () => ["error", "unavailable", "conflict", "readonly"].includes(saveEl.dataset["state"] ?? ""), [saveEl], ["data-state"]);
  classWhen(root.querySelector(".hud-bottom")!, "no-readout", () => !!readout.hidden, [readout], ["hidden"]);
  const infoButton = root.querySelector<HTMLElement>('[data-action="info"]')!;
  const meter = new FpsMeter();
  let fpsRaf = 0;
  let fpsShownAt = 0;
  /** When the canvas last drew a frame. The meter counts the display's frames only while the canvas draws and stops a moment after its last
   * one: counting at rest asked the screen for a new frame 60 times a second or more for ever, which kept the page and the graphics process
   * busy (and a computer's fans loud) with nothing on the screen changing. */
  let drewAt = -Infinity;
  const diagText = (): string =>
    [`frame draw p50 ${stats.percentile(50).toFixed(1)} · p95 ${stats.percentile(95).toFixed(1)} · p99 ${stats.percentile(99).toFixed(1)} ms`, ...status.diagnostics()].join("\n");
  // (the #debug panel: the camera's own numbers, then everything the Technical info bar shows, one line each)
  let debugCore = "";
  const showDebug = (): void => {
    // (the info bar's numbers come from parts made after the HUD while the app starts: shown from the next refresh)
    let more = "";
    try { more = `${fpsText()}\n${diagText()}`; } catch { /* not ready yet */ }
    debugEl.textContent = more ? `${debugCore}\n${more}` : debugCore;
  };
  const fpsText = (): string => {
    const r = meter.read();
    const q = status.quality();
    if (!r) return fpsRaf ? "… FPS" : `At rest · draw ${stats.recent(50).toFixed(1)} ms${q ? ` · quality ${q}` : ""}`;
    return `${Math.round(r.fps)} FPS · ${r.avgMs.toFixed(1)} ms · worst ${r.worstMs.toFixed(0)} ms · draw ${stats.recent(50).toFixed(1)} ms${q ? ` · quality ${q}` : ""}`;
  };
  /** How the canvas is running, said only when it is not fine (nothing is said while it runs smoothly): from the same frame meter. */
  const speedText = (): string => {
    const r = meter.read();
    if (!r) return "";
    return r.fps >= 50 ? "" : r.fps >= 30 ? "A little slow" : "Slow";
  };
  const sceneText = (): string => {
    const sc = status.scene();
    if (sc.indexing) return "Preparing the canvas…";
    if (sc.objects === 0) return "Nothing on the canvas yet";
    return `${sc.objects.toLocaleString("en")} object${sc.objects === 1 ? "" : "s"}, ${sc.drawn.toLocaleString("en")} in view`;
  };
  /** Write what the chosen mode shows from the meter and the scene. */
  const showReadout = (): void => {
    const mode = status.infoMode();
    if (debug) showDebug();
    if (mode === "technical") {
      fpsEl.textContent = fpsText();
      // One segment a line, side by side in the bar; the line breaks stay between them for anything that reads the text.
      diagEl.innerHTML = diagText().split("\n").map((l) => `<span>${l.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</span>`).join("\n");
      syncScroll(readout); // (Technical is one row that scrolls sideways when it is longer than the bar: its fade shows there is more)
    } else if (mode === "more") {
      fpsEl.textContent = speedText();
      objEl.textContent = sceneText();
    }
  };
  const loop = (now: number): void => {
    if (now - drewAt > METER_REST_MS) {
      // (nothing drawn for a moment: the meter stops, and the readout says the canvas is at rest)
      fpsRaf = 0;
      meter.reset();
      showReadout();
      return;
    }
    meter.tick(now);
    if (now - fpsShownAt >= 250) {
      fpsShownAt = now;
      showReadout();
    }
    fpsRaf = requestAnimationFrame(loop);
  };
  const metered = (): boolean => status.infoMode() === "more" || status.infoMode() === "technical";
  /** A frame was drawn: the meter runs (again) while the modes that show it are on. */
  const wake = (): void => {
    drewAt = performance.now();
    if (!fpsRaf && metered()) fpsRaf = requestAnimationFrame(loop);
  };
  stats.onDrawn(wake);
  /** Show what the chosen mode shows; the frame meter runs only for the modes that use it. */
  const applyMode = (): void => {
    const mode = status.infoMode();
    const next = MODES[(MODES.indexOf(mode) + 1) % MODES.length]!;
    readout.hidden = mode === "hidden";
    readout.dataset["mode"] = mode;
    posEl.hidden = mode === "simple" || mode === "hidden";
    objEl.hidden = mode !== "more";
    fpsEl.hidden = mode !== "more" && mode !== "technical";
    diagEl.hidden = mode !== "technical";
    syncScroll(readout); // (the cue of a scrolled Technical row goes with it)
    infoButton.innerHTML = ICONS.info; // (one icon: the number says how much is shown)
    infoButton.dataset["mode"] = mode;
    infoButton.dataset["level"] = MODE_LEVEL[mode];
    infoButton.setAttribute("aria-label", `Information shown: ${MODE_LABEL[mode]}`);
    infoButton.title = `Information shown: ${MODE_LABEL[mode]}. Click for ${MODE_LABEL[next]}.`;
    cancelAnimationFrame(fpsRaf);
    fpsRaf = 0;
    meter.reset();
    if (mode === "more" || mode === "technical") {
      fpsEl.textContent = mode === "technical" ? "… FPS" : "";
      objEl.textContent = sceneText();
      wake(); // (measured for a moment, then at rest until the canvas draws again)
    }
    updateSave();
    update();
  };
  status.subscribeInfo(applyMode);
  // The pattern button: its icon, name and the next one.
  const patternButton = root.querySelector<HTMLElement>('[data-action="pattern"]')!;
  const applyPattern = (): void => {
    const p = status.pattern();
    const next = PATTERNS[(PATTERNS.indexOf(p) + 1) % PATTERNS.length]!;
    patternButton.innerHTML = PATTERN_ICON[p];
    patternButton.dataset["pattern"] = p;
    patternButton.setAttribute("aria-label", `Canvas pattern: ${PATTERN_LABEL[p]}`);
    patternButton.title = `Canvas pattern: ${PATTERN_LABEL[p]}. Click for ${PATTERN_LABEL[next]}.`;
  };
  status.subscribePattern(applyPattern);
  applyPattern();
  // The background button: a click opens the picker; holding it (any mouse button, or a long touch) goes back to the app's own colour.
  const bgButton = root.querySelector<HTMLElement>('[data-action="background"]')!;
  let holdTimer = 0;
  let held = false;
  const applyBackground = (): void => {
    bgButton.dataset["custom"] = status.background() ? "true" : "false";
  };
  status.subscribeBackground(applyBackground);
  applyBackground();
  bgButton.addEventListener("pointerdown", () => {
    held = false;
    window.clearTimeout(holdTimer);
    holdTimer = window.setTimeout(() => {
      held = true;
      if (status.background()) pressCommand("canvas.setBackground", { colour: "" });
      status.notify("Canvas background: the app's own colour");
    }, BACKGROUND_HOLD_MS);
  });
  // view-state: (the hold on the button ends)
  for (const ev of ["pointerup", "pointerleave", "pointercancel"]) bgButton.addEventListener(ev, () => window.clearTimeout(holdTimer));
  bgButton.addEventListener("contextmenu", (e) => e.preventDefault()); // view-state: (a long touch and a right click: the hold above is what they do)
  // view-state: (opens the colour chooser; what it picks runs canvas.setBackground)
  bgButton.addEventListener("click", (e) => {
    e.stopPropagation();
    if (held) { held = false; return; }
    openColourPopover(bgButton, {
      name: "Canvas background colour",
      value: status.background() || hexOfCss(getComputedStyle(document.body).backgroundColor),
      onInput: (hex) => void pressCommand("canvas.setBackground", { colour: hex.slice(0, 7).toLowerCase() }),
    });
  });
  // The names button: its icon, what it does now and what the next click does.
  const namesButton = root.querySelector<HTMLElement>('[data-action="names"]')!;
  const applyNames = (): void => {
    const m = status.itemNames();
    const next = NAMES[(NAMES.indexOf(m) + 1) % NAMES.length]!;
    namesButton.innerHTML = NAMES_ICON[m];
    namesButton.dataset["names"] = m;
    namesButton.setAttribute("aria-label", `Object names: ${NAMES_LABEL[m]}`);
    namesButton.title = `Object names: ${NAMES_LABEL[m]}. Click for ${NAMES_LABEL[next]}.`;
  };
  status.subscribeItemNames(applyNames);
  applyNames();

  // Click the read-out to type an absolute zoom level (anchored at the centre).
  const closeInput = (): void => {
    zoomInput.hidden = true;
    zoomEl.hidden = false;
  };
  // view-state: (a field to type a zoom level in)
  zoomEl.addEventListener("click", () => {
    zoomInput.value = viewLevel(view).toFixed(2);
    zoomEl.hidden = true;
    zoomInput.hidden = false;
    zoomInput.focus();
    zoomInput.select();
  });
  zoomInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeInput();
      e.preventDefault();
    } else if (e.key === "Enter") {
      e.preventDefault();
      void runCommand("view.zoomTo", { level: zoomInput.value }).then((r) => {
        if (!r.ok) return status.notify(r.error);
        closeInput();
        document.getElementById("canvas")?.focus();
      });
    }
  });
  // view-state: (the zoom field closes; Enter runs view.zoomTo)
  zoomInput.addEventListener("blur", closeInput);

  const turnButton = root.querySelector<HTMLElement>('[data-action="turn"]')!;
  const update = (): void => {
    const cam = view.camera;
    turnButton.setAttribute("aria-pressed", String(!!view.turn.deg || view.turn.mirror || view.greys));
    const fc = view.frameCamera;
    const d = depthOf(fc);
    // Depth is a BigInt (unbounded); a double shows it exactly up to 2^53 levels.
    const z = Number(d.levels) + d.frac;
    const levels = d.levels <= 2n ** 53n && d.levels >= -(2n ** 53n) ? z.toFixed(2) : `${d.levels}`;
    const mode = status.infoMode();
    const w = approxIn(fc.f.space, fc.f, { x: fc.x, y: fc.y }, fc.f.space.world);
    if (mode === "technical") {
      zoomEl.textContent = `zoom 2^${levels} (≈10^${(z * LOG10_2).toFixed(1)})`;
      posEl.textContent = `x ${D.toDisplay(w.x)}  y ${D.toDisplay(w.y)}`;
    } else {
      zoomEl.textContent = `Zoom ${friendlyZoom(d.levels, d.frac)}`;
      const near = (v: string): string => (v.length > 9 ? v : String(Math.round(Number(v))));
      posEl.textContent = `Position ${near(D.toDisplay(w.x))}, ${near(D.toDisplay(w.y))}`;
    }
    if (debug) {
      debugCore = [
        `frame #${fc.f.id} level ${fc.f.level}${fc.f.n > 1n ? ` (dive of ${fc.f.n} steps)` : ""}`,
        `zi ${cam.zi}  zf ${cam.zf.toFixed(6)}  (in frame)`,
        `cx ${D.toString(cam.center.x).slice(0, 48)}`,
        `cy ${D.toString(cam.center.y).slice(0, 48)}`,
        `center bits x ${D.bitLength(cam.center.x.m)} y ${D.bitLength(cam.center.y.m)}`,
        `frame ms p50 ${stats.percentile(50).toFixed(2)} p95 ${stats.percentile(95).toFixed(2)}`,
        `frames ${stats.count}`,
      ].join("\n");
      showDebug();
    }
  };
  const unsubscribe = view.subscribe(update);
  applyMode();
  return unsubscribe;
}
