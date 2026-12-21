/**
 * The Gradient tool's options, as the original's: its shape, how it repeats, the width over which a repeat's hard edge is softened, and
 * whether it is reversed or dithered; and which gradient is in use (one of the two the app always has, or one from the resource folder).
 * Kept for the workspace.
 */
import { GRADIENT_REPEATS, GRADIENT_SHAPES, type GradientRepeat, type GradientShape } from "./gradient";
import type { PaintSetting } from "./tool-options";

export interface GradientOptions {
  shape: GradientShape;
  repeat: GradientRepeat;
  antiAlias: number;
  reverse: boolean;
  dither: boolean;
  /** The gradient in use: "builtin:0", "builtin:1", or a resource's id. */
  gradient: string;
}

export const GRADIENT_DEFAULTS: GradientOptions = { shape: "linear", repeat: "none", antiAlias: 0.2, reverse: false, dither: false, gradient: "builtin:0" };

export function cleanGradientOptions(o: Partial<Record<keyof GradientOptions, unknown>> | undefined): GradientOptions {
  const d = GRADIENT_DEFAULTS, v = o ?? {};
  return {
    shape: (GRADIENT_SHAPES as readonly unknown[]).includes(v.shape) ? (v.shape as GradientShape) : d.shape,
    repeat: (GRADIENT_REPEATS as readonly unknown[]).includes(v.repeat) ? (v.repeat as GradientRepeat) : d.repeat,
    antiAlias: typeof v.antiAlias === "number" && Number.isFinite(v.antiAlias) ? Math.max(0, Math.min(1, Math.round(v.antiAlias * 1000) / 1000)) : d.antiAlias,
    reverse: v.reverse === true,
    dither: v.dither === true,
    gradient: typeof v.gradient === "string" && v.gradient.length < 400 ? v.gradient : d.gradient,
  };
}

/** Its rows in Tool Options, with the original's names. */
export const GRADIENT_ROWS: readonly PaintSetting[] = [
  {
    k: "shape", t: "choice", label: "Shape", def: "linear", dropdown: true,
    opts: [["linear", "Linear"], ["bilinear", "Bi-linear"], ["radial", "Radial"], ["square", "Square"], ["conical", "Conical"], ["conicalSymmetric", "Conical symmetric"], ["spiral", "Spiral"], ["reverseSpiral", "Reverse spiral"], ["shaped", "Shaped"]],
  },
  { k: "repeat", t: "choice", label: "Repeat", def: "none", opts: [["none", "None"], ["forwards", "Forwards"], ["alternate", "Alternating"]] },
  { k: "antiAlias", t: "range", label: "Anti-alias threshold", min: 0, max: 1, step: 0.001, def: 0.2, usual: [0, 1] },
  { k: "reverse", t: "toggle", label: "Reverse", def: false },
  { k: "dither", t: "toggle", label: "Dither", def: false },
];
