/**
 * The On-Canvas Brush Editor docker, as the original's: the brush preset's icon and name, Reload Original Preset and a button to choose
 * the properties shown, then a slider, a switch or a list for each property chosen of the brush's engine (by default the original's
 * choice per engine). A change is the brush's own until Reload, as the brush editor's.
 */
import type { PaintingAction } from "./actions";
import type { PaintMenuRow } from "./layers-panel";
import type { PaintSetting, SettingRowsOptions } from "./tool-options";

/** One property of an engine: where its value lives (a command of the app, or a preset setting by its key) and how it is shown. */
export type HudProp = { id: string; label: string; key?: string; scale?: number } & (
  | { t: "range"; min: number; max: number; step: number; def: number; exp?: number }
  | { t: "toggle"; def: boolean }
  | { t: "choice"; opts: readonly (readonly [string, string])[]; def: string }
);

const SIZE: HudProp = { id: "size", label: "Size", t: "range", min: 1, max: 1000, step: 1, def: 40, exp: 3 };
const OPACITY: HudProp = { id: "opacity", label: "Opacity", t: "range", min: 0, max: 100, step: 1, def: 100 };
const FLOW: HudProp = { id: "flow", label: "Flow", key: "FlowValue", scale: 100, t: "range", min: 0, max: 100, step: 1, def: 100 };
const ANGLE: HudProp = { id: "angle", label: "Angle", t: "range", min: 0, max: 360, step: 1, def: 0 };
const BASE = [SIZE, OPACITY, FLOW];
const BRUSH_BASED = [...BASE, ANGLE];
const tick = (id: string, label: string, key: string, def = false): HudProp => ({ id, label, key, t: "toggle", def });
const range = (id: string, label: string, key: string, min: number, max: number, step: number, def: number, scale?: number): HudProp => ({ id, label, key, t: "range", min, max, step, def, ...(scale ? { scale } : {}) });

/** Every engine's properties, as the original lists them (the ones this app paints). */
export const HUD_PROPS: Record<string, readonly HudProp[]> = {
  paintbrush: BRUSH_BASED,
  filter: BRUSH_BASED,
  tangentnormal: BRUSH_BASED,
  colorsmudge: [
    ...BRUSH_BASED,
    { id: "smudge_mode", label: "Smudge Mode", key: "SmudgeRateMode", t: "choice", opts: [["0", "Smearing"], ["1", "Dulling"]], def: "0" },
    range("smudge_length", "Smudge Length", "SmudgeRateValue", 0, 100, 1, 50, 100),
    range("smudge_color_rate", "Colour Rate", "ColorRateValue", 0, 100, 1, 50, 100),
    tick("smudge_smear_alpha", "Smear Alpha", "SmudgeRateSmearAlpha", true),
  ],
  duplicate: [...BRUSH_BASED, tick("clone_healing", "Healing", "Duplicateop/Healing"), tick("clone_movesource", "Move Source", "Duplicateop/MoveSourcePoint", true)],
  hatchingbrush: [...BRUSH_BASED, range("hatching_angle", "Hatching Angle", "Hatching/angle", -90, 90, 0.01, -60), range("hatching_separation", "Separation", "Hatching/separation", 1, 30, 0.01, 6), range("hatching_thickness", "Thickness", "Hatching/thickness", 1, 30, 0.01, 1)],
  curvebrush: [...BASE, range("curve_linewidth", "Line Width", "Curve/lineWidth", 1, 100, 1, 1), range("curve_historysize", "History Size", "Curve/strokeHistorySize", 2, 300, 1, 30), range("curve_lineopacity", "Line Opacity", "Curve/curvesOpacity", 0, 100, 1, 100, 100), tick("curve_connectionline", "Connection Line", "Curve/makeConnection")],
  deformbrush: [
    ...BASE,
    range("deform_amount", "Amount", "Deform/deformAmount", 0.01, 1, 0.01, 0.2),
    { id: "deform_mode", label: "Deform Mode", key: "Deform/deformAction", t: "choice", opts: [["1", "Grow"], ["2", "Shrink"], ["3", "Swirl CW"], ["4", "Swirl CCW"], ["5", "Move"], ["6", "Lens Zoom In"], ["7", "Lens Zoom Out"], ["8", "Colour Deformation"]], def: "1" },
  ],
  experimentbrush: [...BASE, range("shape_speed", "Speed", "Experiment/speed", 0, 100, 1, 30), range("shape_smooth", "Smooth", "Experiment/smoothingValue", 0, 100, 1, 20), range("shape_displace", "Displace", "Experiment/displacement", 0, 100, 1, 30), tick("shape_windingfill", "Winding Fill", "Experiment/windingFill", true), tick("shape_hardedge", "Hard Edge", "Experiment/hardEdge")],
  gridbrush: [...BASE, range("grid_divisionlevel", "Division Level", "Grid/divisionLevel", 1, 25, 1, 2)],
  particlebrush: [...BASE, range("particle_particles", "Particles", "Particle/count", 1, 500, 1, 50), range("particle_opecityweight", "Opacity Weight", "Particle/weight", 0.01, 1, 0.01, 0.2), range("particle_dx_scale", "dx scale", "Particle/scaleX", -2, 2, 0.01, 0.3), range("particle_dy_scale", "dy scale", "Particle/scaleY", -2, 2, 0.01, 0.3), range("particle_gravity", "Gravity", "Particle/gravity", 0.01, 1, 0.01, 0.989), range("particle_iterations", "Iterations", "Particle/iterations", 1, 300, 1, 10)],
  spraybrush: [...BASE, range("spacing", "Spacing", "Spray/spacing", 0.01, 10, 0.01, 0.5), range("spray_particlecount", "Particle Count", "Spray/particleCount", 0, 1000, 1, 12), range("spray_density", "Density", "Spray/coverage", 0.1, 100, 0.01, 30)],
  sketchbrush: BASE,
  hairybrush: BASE,
  roundmarker: BASE,
  mypaintbrush: BASE,
};

/** The properties shown by default, as the original's choice per engine. */
export const HUD_DEFAULTS: Record<string, readonly string[]> = {
  paintbrush: ["size", "opacity", "angle"],
  colorsmudge: ["size", "opacity", "smudge_mode", "smudge_length", "smudge_color_rate"],
  sketchbrush: ["opacity", "size"],
  hairybrush: ["size", "opacity"],
  experimentbrush: ["opacity", "shape_windingfill"],
  spraybrush: ["size", "opacity", "spray_particlecount", "spray_density"],
  hatchingbrush: ["size", "opacity", "hatching_angle", "hatching_thickness", "hatching_separation"],
  gridbrush: ["size", "opacity", "grid_divisionlevel"],
  curvebrush: ["opacity", "curve_historysize", "curve_linewidth", "curve_lineopacity", "curve_connectionline"],
  particlebrush: ["opacity", "particle_particles", "particle_opecityweight", "particle_iterations"],
  duplicate: ["size", "opacity", "clone_healing", "clone_movesource"],
  deformbrush: ["size", "opacity", "deform_amount", "deform_mode"],
  tangentnormal: ["size", "opacity"],
  filter: ["size", "opacity"],
  roundmarker: ["opacity", "size"],
  mypaintbrush: ["size", "opacity"],
};

/** The properties chosen for an engine (its own choice kept, else the default), in their order. */
export function hudShown(engine: string, chosen: Record<string, string[]>): HudProp[] {
  const all = HUD_PROPS[engine] ?? BASE, ids = chosen[engine] ?? HUD_DEFAULTS[engine] ?? ["size", "opacity"];
  return ids.map((id) => all.find((p) => p.id === id)).filter((p): p is HudProp => !!p);
}

/** The kept choice, cleaned: per known engine, known property ids once each. */
export function cleanHud(v: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!v || typeof v !== "object") return out;
  for (const [e, ids] of Object.entries(v as Record<string, unknown>)) {
    const all = HUD_PROPS[e];
    if (all && Array.isArray(ids)) out[e] = [...new Set(ids.filter((i): i is string => typeof i === "string" && all.some((p) => p.id === i)))];
  }
  return out;
}

/** A property as a settings row. */
export const hudRow = (p: HudProp): PaintSetting =>
  p.t === "range" ? { k: p.id, label: p.label, t: "range", min: p.min, max: p.max, step: p.step, def: p.def, usual: [p.min, p.max], ...(p.exp ? { exp: p.exp } : {}) } : p.t === "toggle" ? { k: p.id, label: p.label, t: "toggle", def: p.def } : { k: p.id, label: p.label, t: "choice", opts: p.opts, def: p.def, dropdown: true };

export interface BrushHudCtx {
  el: HTMLElement;
  bar: HTMLElement;
  /** The brush now: its id, name, engine, and its preset settings. */
  brush(): { id: string; name: string; engine: string; params: ReadonlyMap<string, string>; size: number; opacity: number; angle: number; edited: boolean };
  chosen(): Record<string, string[]>;
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  run(a: PaintingAction, o?: Record<string, unknown>): void;
  menu(at: HTMLElement, title: string, rows: () => readonly PaintMenuRow[]): void;
  pic(el: HTMLElement): void;
  icon(n: string): string;
}

/** The value of a property on the brush, as shown. */
export function hudValue(p: HudProp, b: ReturnType<BrushHudCtx["brush"]>): number | string | boolean {
  if (p.id === "size") return Math.round(b.size);
  if (p.id === "opacity") return Math.round(b.opacity * 100);
  if (p.id === "angle") return Math.round(b.angle);
  const raw = p.key ? b.params.get(p.key) : undefined;
  if (p.t === "toggle") return raw === undefined ? p.def : raw === "true" || raw === "1";
  if (p.t === "choice") return raw ?? p.def;
  const n = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(n) ? Math.round(n * (p.scale ?? 1) * 100) / 100 : p.def;
}

/** The command that sets a property to a value (as shown). */
export function hudSet(p: HudProp, v: number | string | boolean): [PaintingAction, Record<string, unknown>] {
  if (p.id === "size") return ["size", { px: Number(v) }];
  if (p.id === "opacity") return ["opacity", { value: Number(v) / 100 }];
  if (p.id === "angle") return ["brushAngle", { degrees: Number(v) }];
  const s = p.t === "toggle" ? (v === true ? "true" : "false") : p.t === "choice" ? String(v) : String(Number(v) / (p.scale ?? 1));
  return ["brushSettings", { set: { [p.key!]: s } }];
}

export function createBrushHud(c: BrushHudCtx): { draw(): void } {
  c.bar.innerHTML = `<span class="pt-brush-pic pt-hud-pic" data-hud-pic></span><span class="pt-hud-name" data-hud-name></span><button type="button" class="pt-btn" data-hud-reload aria-label="Reload Original Preset" title="Reload Original Preset">${c.icon("refresh")}</button><button type="button" class="pt-btn" data-hud-config aria-haspopup="menu" aria-label="Configure the on-canvas brush editor" title="Configure the on-canvas brush editor">${c.icon("settings")}</button>`;
  c.el.innerHTML = `<div class="pt-hud-rows" data-hud-rows></div>`;
  const rowsEl = c.el.querySelector<HTMLElement>("[data-hud-rows]")!;
  let key = "", rows: { build(): void; sync(): void } | null = null;
  const shown = (): HudProp[] => hudShown(c.brush().engine, c.chosen());
  function draw(): void {
    const b = c.brush(), pic = c.bar.querySelector<HTMLElement>("[data-hud-pic]")!;
    c.bar.querySelector<HTMLElement>("[data-hud-name]")!.textContent = b.name;
    c.bar.querySelector<HTMLButtonElement>("[data-hud-reload]")!.disabled = !b.edited;
    if (pic.dataset["pic"] !== b.id) {
      pic.dataset["pic"] = b.id;
      pic.innerHTML = "";
      c.pic(pic);
    }
    const props = shown(), k = `${b.engine}|${props.map((p) => p.id).join(",")}`;
    if (rows && k === key) return rows.sync();
    key = k;
    rows = c.rows(rowsEl, {
      sections: () => [{ title: "", items: shown().map(hudRow) }],
      get: (id) => {
        const p = shown().find((x) => x.id === id);
        return p ? hudValue(p, c.brush()) : 0;
      },
      // commands: painting.size, painting.opacity, painting.brushAngle, painting.brushSettings (a property changed)
      set: (id, v) => {
        const p = shown().find((x) => x.id === id);
        if (p) c.run(...hudSet(p, v));
      },
      reset: (keys) => {
        for (const s of keys) {
          const p = shown().find((x) => x.id === s.k);
          if (p) c.run(...hudSet(p, p.def));
        }
      },
      noHeads: true,
    });
    rows.build();
  }
  // commands: painting.brushReload, painting.brushHud (Reload Original Preset; the properties shown, from the menu)
  c.bar.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, cfg = t.closest<HTMLElement>("[data-hud-config]");
    if (t.closest("[data-hud-reload]")) c.run("brushReload");
    if (cfg)
      c.menu(cfg, "Brush HUD configuration", () => {
        const e2 = c.brush().engine, on = shown().map((p) => p.id);
        return (HUD_PROPS[e2] ?? BASE).map((p): PaintMenuRow => ({ name: p.label, icon: "slidersHorizontal", hint: on.includes(p.id) ? "Shown: press to hide it" : "Hidden: press to show it", checked: on.includes(p.id), does: ["brushHud", { engine: e2, props: on.includes(p.id) ? on.filter((x) => x !== p.id) : [...on, p.id] }] as const }));
      });
  });
  return { draw };
}
