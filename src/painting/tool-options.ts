import type { PaintingAction } from "./actions";
import type { SelectMode } from "./engine";
import { DEFAULT_SMOOTHING, type SmoothingOptions } from "./smoothing";

/**
 * The Tool Options panel: the options of the tool in use, as the original shows them. The freehand brush: its smoothing (None, Basic,
 * Weighted, Stabilizer) and each kind's own settings. The selection tools: what a new selection does to the one there (replace, add,
 * subtract, intersect; Shift and Alt still change it for one drag). The other tools have none.
 */
export interface ToolOptionsCtx {
  el: HTMLElement;
  /** The tool in use, and its name. */
  tool(): { id: string; name: string };
  smoothing(): SmoothingOptions;
  selectAction(): SelectMode;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
}

const SMOOTHING_NAMES: Record<SmoothingOptions["type"], string> = { none: "None", basic: "Basic", weighted: "Weighted", stabilizer: "Stabilizer" };
const ACTION_NAMES: Record<SelectMode, string> = { replace: "Replace", add: "Add", subtract: "Subtract", intersect: "Intersect" };
const SELECTION_TOOLS = new Set(["rect", "ellipse", "lasso"]);

export function createToolOptions(c: ToolOptionsCtx): { draw(): void } {
  const range = (key: keyof SmoothingOptions, label: string, min: number, max: number, step: number, value: number, unit: string, title: string): string =>
    `<label class="pt-row" title="${title}"><span>${label}</span><input type="range" data-smooth="${key}" min="${min}" max="${max}" step="${step}" value="${value}" data-default="${DEFAULT_SMOOTHING[key] as number}" aria-label="${label}"><output>${value}${unit}</output></label>`;
  const check = (key: keyof SmoothingOptions, label: string, on: boolean, title: string): string =>
    `<label class="pt-row is-check" title="${title}"><span>${label}</span><input type="checkbox" data-smooth="${key}"${on ? " checked" : ""} aria-label="${label}"></label>`;

  function draw(): void {
    const t = c.tool();
    if (t.id === "brush") {
      const s = c.smoothing();
      const rows: string[] = [`<label class="pt-row"><span>Brush smoothing</span><select data-smooth="type" aria-label="Brush smoothing">${(Object.keys(SMOOTHING_NAMES) as Array<SmoothingOptions["type"]>).map((k) => `<option value="${k}"${s.type === k ? " selected" : ""}>${SMOOTHING_NAMES[k]}</option>`).join("")}</select><span></span></label>`];
      if (s.type === "weighted") {
        rows.push(
          range("distanceMin", "Distance at max speed", 3, 1000, 1, Math.round(s.distanceMin), " px", "How far back the line is pulled when the pen is fast"),
          range("distanceMax", "Distance at min speed", 3, 1000, 1, Math.round(s.distanceMax), " px", "How far back the line is pulled when the pen is slow"),
          range("tail", "Stroke ending", 0, 1, 0.01, Math.round(s.tail * 100) / 100, "", "How much a lifting pen bends the line's end less"),
          check("smoothPressure", "Smooth pressure", s.smoothPressure, "The pressure smoothed with the line"),
          check("scalable", "Scalable distance", s.scalable, "The distance is on the screen: it follows the zoom"),
        );
      } else if (s.type === "stabilizer") {
        rows.push(
          range("samples", "Sample count", 3, 1000, 1, s.samples, "", "How many of the pen's last places the line averages"),
          check("delay", "Delay", s.delay, "Delay the brush stroke to make the line smoother"),
          range("delayDistance", "Delay distance", 0, 500, 1, Math.round(s.delayDistance), " px", "Radius where the brush is blocked"),
          check("finish", "Finish line", s.finish, "When the pen lifts, the line goes the rest of the way to it"),
          check("sensors", "Stabilize sensors", s.sensors, "Pressure, tilt and the rest averaged with the place"),
          check("scalable", "Scalable distance", s.scalable, "The delay is on the screen: it follows the zoom"),
        );
      }
      c.el.innerHTML = `<div class="pt-rows is-wide" role="group" aria-label="${t.name} options">${rows.join("")}</div>`;
      const d = c.el.querySelector<HTMLInputElement>('[data-smooth="delayDistance"]');
      if (d) d.disabled = !s.delay;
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
    const t = e.target as HTMLInputElement | HTMLSelectElement, key = t.dataset["smooth"];
    if (!key) return;
    const v = t instanceof HTMLInputElement && t.type === "checkbox" ? t.checked : t instanceof HTMLInputElement ? Number(t.value) : t.value;
    c.run("smoothing", { [key]: v });
  });
  // commands: painting.smoothing (a slider's value shown as it moves; kept when let go)
  c.el.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.type !== "range" || !t.dataset["smooth"]) return;
    const out = t.parentElement?.querySelector("output");
    if (out) out.textContent = `${t.value}${out.textContent?.replace(/^[\d.]+/, "") ?? ""}`;
  });
  // commands: painting.selectAction (the selection tools' action)
  c.el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-sel-action]");
    if (b) c.run("selectAction", { mode: b.dataset["selAction"] });
  });
  draw();
  return { draw };
}
