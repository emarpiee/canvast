import type { PaintingAction } from "./actions";
import type { SelectMode } from "./engine";
import { DEFAULT_SMOOTHING, type SmoothingOptions } from "./smoothing";

/**
 * The Tool Options panel: the options of the tool in use, as the original shows them, in the app's own rows of settings. The freehand
 * brush: its smoothing (None, Basic, Weighted, Stabilizer, Pixel) and each kind's own settings. The selection tools: what a new selection
 * does to the one there (replace, add, subtract, intersect; Shift and Alt still change it for one drag). The other tools have none.
 */

/** A row of settings as the app's rows draw them (a range, a tick, a choice), and their groups. */
export type PaintSetting = { readonly k: string; readonly label: string; readonly tip?: string; readonly when?: readonly string[] } & (
  | { readonly t: "range"; readonly min: number; readonly max: number; readonly step: number; readonly def: number; readonly usual: readonly [number, number]; readonly exp?: number }
  | { readonly t: "choice"; readonly opts: readonly (readonly [string, string])[]; readonly def: string; readonly dropdown?: true }
  | { readonly t: "toggle"; readonly def: boolean }
);
export interface PaintSection {
  readonly title: string;
  readonly items: readonly PaintSetting[];
}
/** The app's rows of settings in `el`: what they show, what a change or a reset does, and what goes beside a name. */
export interface SettingRowsOptions {
  sections(): readonly PaintSection[];
  get(k: string): number | string | boolean;
  set(k: string, v: number | string | boolean): void;
  reset(keys: readonly PaintSetting[]): void;
  extra?(s: PaintSetting): string;
  /** After a row is made (to turn a control off). */
  bound?(r: HTMLElement, s: PaintSetting): void;
  namesOver?: boolean;
  noHeads?: boolean;
}

export interface ToolOptionsCtx {
  el: HTMLElement;
  /** The tool in use, and its name. */
  tool(): { id: string; name: string };
  smoothing(): SmoothingOptions;
  selectAction(): SelectMode;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  icon(name: string): string;
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
}

const SMOOTHING_NAMES: ReadonlyArray<readonly [SmoothingOptions["type"], string]> = [["none", "None"], ["basic", "Basic"], ["weighted", "Weighted"], ["stabilizer", "Stabilizer"], ["pixel", "Pixel"]];
const ACTION_NAMES: ReadonlyArray<readonly [SelectMode, string]> = [["replace", "Replace"], ["add", "Add"], ["subtract", "Subtract"], ["intersect", "Intersect"]];
const SELECTION_TOOLS = new Set(["rect", "ellipse", "lasso"]);

/** The freehand brush's rows for this kind of smoothing, with the original's names, ranges and tooltips. */
function smoothingRows(s: SmoothingOptions): PaintSetting[] {
  const rows: PaintSetting[] = [{ k: "type", t: "choice", label: "Brush smoothing", opts: SMOOTHING_NAMES, def: DEFAULT_SMOOTHING.type, dropdown: true }];
  if (s.type === "weighted" || s.type === "stabilizer") {
    // (one pair for both kinds, as in the original: distances for Weighted (to a tenth), sample counts for Stabilizer (whole); the slider
    // gives small values more room, the value growing as the cube of its place)
    const st = s.type === "stabilizer", what = st ? "Sample count" : "Distance", step = st ? 1 : 0.1;
    const pair = (k: "distanceMin" | "distanceMax", speed: string): PaintSetting => ({ k, t: "range", label: `${what} at ${speed} speed`, min: 3, max: 1000, step, def: DEFAULT_SMOOTHING[k], usual: [3, 1000], exp: 3 });
    rows.push(pair("distanceMin", "max"), pair("distanceMax", "min"));
  }
  if (s.type === "weighted")
    rows.push(
      { k: "tail", t: "range", label: "Stroke ending", min: 0, max: 1, step: 0.01, def: DEFAULT_SMOOTHING.tail, usual: [0, 1] },
      { k: "smoothPressure", t: "toggle", label: "Smooth pressure", def: DEFAULT_SMOOTHING.smoothPressure },
      { k: "scalable", t: "toggle", label: "Scalable distance", def: DEFAULT_SMOOTHING.scalable, tip: "Scalable distance takes zoom level into account and makes the distance be visually constant whatever zoom level is chosen" },
    );
  else if (s.type === "stabilizer")
    rows.push(
      // (the original's box and its radius beside it: here the radius under the box while it is on)
      { k: "delay", t: "toggle", label: "Delay", def: DEFAULT_SMOOTHING.delay, tip: "Delay the brush stroke to make the line smoother" },
      { k: "delayDistance", t: "range", label: "Delay radius", min: 0, max: 500, step: 0.1, def: DEFAULT_SMOOTHING.delayDistance, usual: [0, 500], exp: 3, tip: "Radius where the brush is blocked", when: ["delay", "true"] },
      { k: "finish", t: "toggle", label: "Finish line", def: DEFAULT_SMOOTHING.finish },
      { k: "sensors", t: "toggle", label: "Stabilize sensors", def: DEFAULT_SMOOTHING.sensors },
    );
  return rows;
}

export function createToolOptions(c: ToolOptionsCtx): { draw(): void } {
  let showing = "";
  const sections = (): PaintSection[] => {
    const t = c.tool();
    if (t.id === "brush") return [{ title: t.name, items: smoothingRows(c.smoothing()) }];
    if (SELECTION_TOOLS.has(t.id)) return [{ title: t.name, items: [{ k: "selectAction", t: "choice", label: "Action", opts: ACTION_NAMES, def: "replace" }] }];
    return [];
  };
  const box = document.createElement("div");
  const rows = c.rows(box, {
    sections,
    namesOver: true,
    noHeads: true,
    get: (k) => (k === "selectAction" ? c.selectAction() : (c.smoothing()[k as keyof SmoothingOptions] as number | string | boolean)),
    // commands: painting.smoothing, painting.selectAction (a row changed)
    set: (k, v) => (k === "selectAction" ? c.run("selectAction", { mode: v }) : c.run("smoothing", { [k]: v })),
    reset: (keys) => {
      const back = Object.fromEntries(keys.filter((s) => s.k !== "selectAction").map((s) => [s.k, s.def]));
      if (Object.keys(back).length) c.run("smoothing", back);
      if (keys.some((s) => s.k === "selectAction")) c.run("selectAction", { mode: "replace" });
    },
    // (the link that keeps the two speed values' ratio, as the original's chain button beside them)
    extra: (s) => (s.k === "distanceMin" ? `<button type="button" class="layer-btn" data-smooth-link aria-pressed="${c.smoothing().linked}" aria-label="Keep aspect ratio" title="Keep aspect ratio">${c.icon(c.smoothing().linked ? "textLink" : "unlink")}</button>` : ""),
  });

  function draw(): void {
    const t = c.tool(), list = sections();
    if (!list.length) {
      showing = "";
      c.el.innerHTML = `<p class="op-note">${t.name} has no options.</p>`;
      return;
    }
    // (made again when the tool, its kind of smoothing or the link changes; otherwise only the values follow, so a slider in use keeps following the pointer)
    const what = `${t.id}|${c.smoothing().type}|${c.smoothing().linked}`;
    if (!box.isConnected || what !== showing) {
      showing = what;
      box.className = "pt-rows";
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", `${t.name} options`);
      c.el.replaceChildren(box);
      rows.build();
    } else rows.sync();
  }

  // commands: painting.smoothing (the link between the two speed values)
  c.el.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest("[data-smooth-link]")) return;
    e.preventDefault();
    c.run("smoothing", { linked: !c.smoothing().linked });
  });
  draw();
  return { draw };
}
