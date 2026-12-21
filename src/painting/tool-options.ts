import type { PaintingAction } from "./actions";
import type { SelectMode } from "./engine";
import { DEFAULT_SMOOTHING, type SmoothingOptions } from "./smoothing";

/**
 * The Tool Options panel: the options of the tool in use, as the original shows them. The freehand brush: its smoothing (None, Basic,
 * Weighted, Stabilizer, Pixel) and each kind's own settings. The selection tools: what a new selection does to the one there (replace, add,
 * subtract, intersect; Shift and Alt still change it for one drag). The other tools have none.
 */
export interface ToolOptionsCtx {
  el: HTMLElement;
  /** The tool in use, and its name. */
  tool(): { id: string; name: string };
  smoothing(): SmoothingOptions;
  selectAction(): SelectMode;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  icon(name: string): string;
}

const SMOOTHING_NAMES: Record<SmoothingOptions["type"], string> = { none: "None", basic: "Basic", weighted: "Weighted", stabilizer: "Stabilizer", pixel: "Pixel" };
const ACTION_NAMES: Record<SelectMode, string> = { replace: "Replace", add: "Add", subtract: "Subtract", intersect: "Intersect" };
const SELECTION_TOOLS = new Set(["rect", "ellipse", "lasso"]);

/** The original's distance and count sliders give small values more room: the value grows as the cube of the slider's place (0 to 1000). */
const STEPS = 1000;
const toPlace = (v: number, min: number, max: number): number => Math.round(Math.cbrt((v - min) / (max - min)) * STEPS);
const fromPlace = (t: number, min: number, max: number): number => min + (max - min) * (t / STEPS) ** 3;
/** Each slider: its range, whether it grows by the cube, its unit and how its value is written. */
const SLIDERS: Partial<Record<keyof SmoothingOptions, { min: number; max: number; cube: boolean; unit: string; digits: number }>> = {
  distanceMin: { min: 3, max: 1000, cube: true, unit: " px", digits: 1 },
  distanceMax: { min: 3, max: 1000, cube: true, unit: " px", digits: 1 },
  delayDistance: { min: 0, max: 500, cube: true, unit: " px", digits: 1 },
  tail: { min: 0, max: 1, cube: false, unit: "", digits: 2 },
};
/** A slider's value as it is written: the stabilizer's counts as whole numbers, with no unit. */
const shown = (key: keyof SmoothingOptions, v: number, count = false): string => {
  const d = SLIDERS[key]!;
  return count ? String(Math.round(v)) : `${v.toFixed(d.digits)}${d.unit}`;
};

export function createToolOptions(c: ToolOptionsCtx): { draw(): void } {
  // (a tooltip only where the original gives one)
  const tip = (title: string | undefined): string => (title ? ` title="${title}"` : "");
  const range = (key: keyof SmoothingOptions, label: string, value: number, count = false, title?: string, disabled = false): string => {
    const d = SLIDERS[key]!, place = (v: number): number => (d.cube ? toPlace(v, d.min, d.max) : Math.round(((v - d.min) / (d.max - d.min)) * STEPS));
    return `<label class="pt-row"${tip(title)}><span>${label}</span><input type="range" data-smooth="${key}"${count ? " data-count" : ""} min="0" max="${STEPS}" step="1" value="${place(value)}" data-default="${place(DEFAULT_SMOOTHING[key] as number)}" aria-label="${label}"${disabled ? " disabled" : ""}><output>${shown(key, value, count)}</output></label>`;
  };
  const check = (key: keyof SmoothingOptions, label: string, on: boolean, title?: string): string =>
    `<label class="pt-row is-check"${tip(title)}><span>${label}</span><input type="checkbox" data-smooth="${key}"${on ? " checked" : ""} aria-label="${label}"></label>`;
  const valueOf = (key: keyof SmoothingOptions, place: number): number => {
    const d = SLIDERS[key]!;
    return d.cube ? fromPlace(place, d.min, d.max) : d.min + ((d.max - d.min) * place) / STEPS;
  };

  function draw(): void {
    const t = c.tool();
    if (t.id === "brush") {
      const s = c.smoothing();
      const rows: string[] = [`<label class="pt-row"><span>Brush smoothing</span><select data-smooth="type" aria-label="Brush smoothing">${(Object.keys(SMOOTHING_NAMES) as Array<SmoothingOptions["type"]>).map((k) => `<option value="${k}"${s.type === k ? " selected" : ""}>${SMOOTHING_NAMES[k]}</option>`).join("")}</select><span></span></label>`];
      if (s.type === "weighted" || s.type === "stabilizer") {
        // (one pair for both kinds, as in the original: distances for Weighted, sample counts for Stabilizer; the link beside them keeps
        // their ratio)
        const st = s.type === "stabilizer", what = st ? "Sample count" : "Distance";
        const link = `<button type="button" class="pt-btn pt-link" data-smooth-link aria-pressed="${s.linked}" aria-label="Keep aspect ratio" title="Keep aspect ratio">${c.icon(s.linked ? "textLink" : "unlink")}</button>`;
        rows.push(`<div class="pt-linked">${range("distanceMin", `${what} at max speed`, s.distanceMin, st)}${range("distanceMax", `${what} at min speed`, s.distanceMax, st)}${link}</div>`);
      }
      if (s.type === "weighted") {
        rows.push(
          range("tail", "Stroke ending", s.tail),
          check("smoothPressure", "Smooth pressure", s.smoothPressure),
          check("scalable", "Scalable distance", s.scalable, "Scalable distance takes zoom level into account and makes the distance be visually constant whatever zoom level is chosen"),
        );
      } else if (s.type === "stabilizer") {
        rows.push(
          // (as the original: the box that turns it on, and the radius beside it, on one row)
          range("delayDistance", "Delay", s.delayDistance, false, "Radius where the brush is blocked", !s.delay).replace("<span>Delay</span>", `<span>Delay</span><span class="pt-pair" title="Delay the brush stroke to make the line smoother"><input type="checkbox" data-smooth="delay"${s.delay ? " checked" : ""} aria-label="Delay">`).replace("<output>", "</span><output>").replace("<label ", "<div ").replace("</label>", "</div>"),
          check("finish", "Finish line", s.finish),
          check("sensors", "Stabilize sensors", s.sensors),
        );
      }
      c.el.innerHTML = `<div class="pt-rows is-wide" role="group" aria-label="${t.name} options">${rows.join("")}</div>`;
      return;
    }
    if (SELECTION_TOOLS.has(t.id)) {
      const a = c.selectAction();
      c.el.innerHTML = `<div class="pt-rows is-wide" role="group" aria-label="${t.name} options"><div class="pt-row"><span>Action</span><div class="seg pt-seg" role="radiogroup" aria-label="Selection action">${(Object.keys(ACTION_NAMES) as SelectMode[]).map((m) => `<button type="button" role="radio" data-sel-action="${m}" aria-checked="${a === m}" title="${ACTION_NAMES[m]}${m === "add" ? " (Shift for one drag)" : m === "subtract" ? " (Alt for one drag)" : m === "intersect" ? " (Shift+Alt for one drag)" : ""}">${ACTION_NAMES[m]}</button>`).join("")}</div><span></span></div></div>`;
      return;
    }
    c.el.innerHTML = `<p class="op-note">${t.name} has no options.</p>`;
  }

  // commands: painting.smoothing (a smoothing setting, as it is set)
  c.el.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement, key = t.dataset["smooth"] as keyof SmoothingOptions | undefined;
    if (!key) return;
    const v = t instanceof HTMLInputElement && t.type === "checkbox" ? t.checked : t instanceof HTMLInputElement ? (t.hasAttribute("data-count") ? Math.round(valueOf(key, Number(t.value))) : valueOf(key, Number(t.value))) : t.value;
    c.run("smoothing", { [key]: v });
  });
  // commands: painting.smoothing (a slider's value shown as it moves, its linked one with it; kept when let go)
  c.el.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement, key = t.dataset["smooth"] as keyof SmoothingOptions | undefined;
    if (t.type !== "range" || !key) return;
    const row = t.closest(".pt-row"), out = row?.querySelector("output"), v = valueOf(key, Number(t.value));
    const count = t.hasAttribute("data-count");
    if (out) out.textContent = shown(key, v, count);
    // (linked: the other distance follows as it moves, keeping their ratio)
    const s = c.smoothing(), other = key === "distanceMin" ? "distanceMax" : key === "distanceMax" ? "distanceMin" : null;
    if (other && s.linked && s.distanceMin > 0) {
      const k = s.distanceMax / s.distanceMin, w = Math.max(3, Math.min(1000, key === "distanceMin" ? v * k : v / k));
      const o = c.el.querySelector<HTMLInputElement>(`[data-smooth="${other}"]`);
      if (o) {
        o.value = String(toPlace(w, 3, 1000));
        const oo = o.closest(".pt-row")?.querySelector("output");
        if (oo) oo.textContent = shown(other, w, count);
      }
    }
  });
  // commands: painting.smoothing (the link between the two weighted distances)
  c.el.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("[data-smooth-link]")) c.run("smoothing", { linked: !c.smoothing().linked });
  });
  // commands: painting.selectAction (the selection tools' action)
  c.el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-sel-action]");
    if (b) c.run("selectAction", { mode: b.dataset["selAction"] });
  });
  draw();
  return { draw };
}
