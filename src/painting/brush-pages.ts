/**
 * The brush editor's pages, as the original lists them for each engine: their names, categories and what each holds. An option that
 * follows the pen has its strength's range and its curve's labels; its own settings beside it (Spacing's Isotropic Spacing, Mirror's
 * two ways, Scatter's axes, Sharpness's two) are rows with the original's names. Only what the app paints is listed.
 */
import type { CurveOptionDef } from "./preset";
import type { PaintSetting } from "./tool-options";
import { MYPAINT_DEFAULT_JSON, MYPAINT_SETTINGS } from "./mypaint";
import { FILTER_BRUSH_IDS } from "./brushes";
import { FILTERS } from "./filters";

export type PageCategory = "General" | "Colour" | "Texture" | "Masked Brush";
export interface CurvePage extends CurveOptionDef {
  /** The curve's labels at no input and full (the original's: Transparent and Opaque for opacity…). */
  lo: string;
  hi: string;
  /** How the strength is shown: its range shown as %, times this. */
  shown: number;
}
export interface BrushPage {
  id: string;
  label: string;
  category: PageCategory;
  kind: "tip" | "blend" | "curve" | "mode" | "pattern";
  curve?: CurvePage;
  /** Its own rows (keys are the settings' keys: a tick is a true or false key, a choice a number). */
  rows?: readonly PaintSetting[];
  /** A curve of its own, kept as text under `key` (the bristle brush's ink depletion), drawn under its rows. */
  plainCurve?: { key: string; label: string };
  /** The key that turns a page that is not an option that follows the pen on or off. */
  enabledKey?: string;
  /** The original's words under its settings. */
  note?: string;
  /** A tip page's brush definition key (the masked brush keeps its own under its prefix). */
  tipKey?: string;
}

const curve = (key: string, o: Partial<CurvePage> = {}): CurvePage => ({ key, checkable: true, lo: "0%", hi: "100%", shown: 100, min: 0, max: 1, ...o });

const TIP: BrushPage = { id: "tip", label: "Brush Tip", category: "General", kind: "tip" };
const BLEND: BrushPage = { id: "blend", label: "Blending Mode", category: "General", kind: "blend" };
const OPACITY: BrushPage = { id: "opacity", label: "Opacity", category: "General", kind: "curve", curve: curve("Opacity", { checkable: false, lo: "Transparent", hi: "Opaque" }) };
const FLOW: BrushPage = { id: "flow", label: "Flow", category: "General", kind: "curve", curve: curve("Flow", { checkable: false }) };
const SIZE: BrushPage = { id: "size", label: "Size", category: "General", kind: "curve", curve: curve("Size") };
const RATIO: BrushPage = { id: "ratio", label: "Ratio", category: "General", kind: "curve", curve: curve("Ratio") };
const SPACING: BrushPage = {
  id: "spacing", label: "Spacing", category: "General", kind: "curve", curve: curve("Spacing"),
  rows: [{ k: "Spacing/Isotropic", t: "toggle", label: "Isotropic Spacing", def: false }, { k: "PaintOpSettings/updateSpacingBetweenDabs", t: "toggle", label: "Update Between Dabs", def: false }],
};
const MIRROR: BrushPage = {
  id: "mirror", label: "Mirror", category: "General", kind: "curve", curve: curve("Mirror"),
  rows: [{ k: "HorizontalMirrorEnabled", t: "toggle", label: "Horizontally", def: false }, { k: "VerticalMirrorEnabled", t: "toggle", label: "Vertically", def: false }],
};
const SOFTNESS: BrushPage = { id: "softness", label: "Softness", category: "General", kind: "curve", curve: curve("Softness", { min: 0.1, max: 1, lo: "Soft", hi: "Hard" }) };
const ROTATION: BrushPage = { id: "rotation", label: "Rotation", category: "General", kind: "curve", curve: curve("Rotation", { lo: "-180°", hi: "180°" }) };
const SHARPNESS: BrushPage = {
  id: "sharpness", label: "Sharpness", category: "General", kind: "curve", curve: curve("Sharpness", { oldStrength: "Sharpness/factor" }),
  rows: [
    { k: "Sharpness/alignoutline", t: "toggle", label: "Align the brush preview outline to the pixel grid", def: false },
    { k: "Sharpness/softness", t: "range", label: "Soften edge", min: 0, max: 100, step: 1, def: 0, usual: [0, 100] },
  ],
};
const SCATTER: BrushPage = {
  id: "scatter", label: "Scatter", category: "General", kind: "curve", curve: curve("Scatter", { max: 5, oldStrength: "Scattering/Amount" }),
  rows: [{ k: "Scattering/AxisX", t: "toggle", label: "Axis X", def: true }, { k: "Scattering/AxisY", t: "toggle", label: "Axis Y", def: true }],
};
const MODE: BrushPage = {
  id: "mode", label: "Painting Mode", category: "Colour", kind: "mode",
  rows: [{ k: "PaintOpAction", t: "choice", label: "Painting mode", def: "2", opts: [["1", "Build up"], ["2", "Wash"]] }],
};
// (the pixel brush's colour options: where each dab's colour comes from, then mixed, darkened and turned)
const SOURCE: BrushPage = {
  id: "source", label: "Source", category: "Colour", kind: "mode",
  rows: [{ k: "ColorSource/Type", t: "choice", label: "Source", def: "plain", opts: [["plain", "Plain colour"], ["gradient", "Gradient"], ["uniform_random", "Uniform random"], ["total_random", "Total random"], ["pattern", "Pattern"], ["lockedpattern", "Locked pattern"]] }],
};
const DARKEN: BrushPage = { id: "darken", label: "Darken", category: "Colour", kind: "curve", curve: curve("Darken", { lo: "0.0", hi: "1.0" }) };
const MIX: BrushPage = { id: "mix", label: "Mix", category: "Colour", kind: "curve", curve: curve("Mix", { lo: "Background", hi: "Foreground" }) };
// (the airbrush: dabs by time too, at its rate a second; Override Spacing places them by time alone)
const AIRBRUSH: BrushPage = {
  id: "airbrush", label: "Airbrush", category: "Colour", kind: "mode", enabledKey: "PaintOpSettings/isAirbrushing",
  rows: [
    { k: "PaintOpSettings/rate", t: "range", label: "Rate", min: 1, max: 1000, step: 0.01, def: 20, usual: [1, 200], exp: 2 },
    { k: "PaintOpSettings/ignoreSpacing", t: "toggle", label: "Override Spacing", def: false },
  ],
};
const RATE: BrushPage = { id: "rate", label: "Rate", category: "Colour", kind: "curve", curve: curve("Rate") };
const PATTERN: BrushPage = { id: "pattern", label: "Pattern", category: "Texture", kind: "pattern", enabledKey: "Texture/Pattern/Enabled" };
const STRENGTH: BrushPage = { id: "strength", label: "Strength", category: "Texture", kind: "curve", curve: curve("Texture/Strength/") };
// (the colour smudge engine's own: its smudge length with its mode and two ticks, its radius, colour rate and overlay mode)
const SMUDGE_LENGTH: BrushPage = {
  id: "smudgeLength", label: "Smudge Length", category: "General", kind: "curve", curve: curve("SmudgeRate"),
  rows: [
    { k: "SmudgeRateMode", t: "choice", label: "Smudge mode", def: "0", opts: [["0", "Smearing"], ["1", "Dulling"]], dropdown: true },
    { k: "SmudgeRateSmearAlpha", t: "toggle", label: "Smear alpha", def: true },
    { k: "SmudgeRateUseNewEngine", t: "toggle", label: "Use new smudge algorithm", def: false },
  ],
};
/** (its strength reaches 3 in the older way of mixing, 1 in the new one) */
const SMUDGE_RADIUS: BrushPage = { id: "smudgeRadius", label: "Smudge Radius", category: "General", kind: "curve", curve: curve("SmudgeRadius", { max: 3 }) };
const COLOR_RATE: BrushPage = { id: "colorRate", label: "Colour Rate", category: "General", kind: "curve", curve: curve("ColorRate") };
// (a lightness tip's paint thickness, with how it meets thick paint already there)
const PAINT_THICKNESS: BrushPage = {
  id: "paintThickness", label: "Paint Thickness", category: "General", kind: "curve", curve: curve("PaintThickness"),
  rows: [{ k: "PaintThicknessThicknessMode", t: "choice", label: "Thickness mode", def: "2", opts: [["1", "Overwrite existing thickness"], ["2", "Paint over thickness"]], dropdown: true }],
  note: "Describes how the brush's paint thickness interacts with existing thick paint, especially at low values. Works only with a brush tip in Lightness mode.",
};
// (a lightness tip's greys made weaker, toward middle grey, where the pen says: the pixel brush's, as the original's)
const LIGHTNESS_STRENGTH: BrushPage = {
  id: "lightnessStrength", label: "Lightness Strength", category: "General", kind: "curve", curve: curve("LightnessStrength"),
  note: "How strongly a brush tip in Lightness mode makes the paint lighter and darker. Works only with a brush tip in Lightness mode.",
};
// (the paint colour taken from the gradient, where the pen says)
const GRADIENT: BrushPage = { id: "gradient", label: "Gradient", category: "Colour", kind: "curve", curve: curve("Gradient") };
// (Hue, Saturation and Value: the paint colour turned at each dab, with the original's labels under their curves)
const HUE: BrushPage = { id: "hue", label: "Hue", category: "Colour", kind: "curve", curve: curve("h", { lo: "-180° CCW hue", hi: "+180° CW hue" }) };
const SATURATION: BrushPage = { id: "saturation", label: "Saturation", category: "Colour", kind: "curve", curve: curve("s", { lo: "-100% Less saturation", hi: "+100% More saturation" }) };
const VALUE: BrushPage = { id: "value", label: "Value", category: "Colour", kind: "curve", curve: curve("v", { lo: "-100% Lower value", hi: "+100% Higher value" }) };
const OVERLAY: BrushPage = {
  id: "overlay", label: "Overlay Mode", category: "General", kind: "mode", enabledKey: "MergedPaint",
  note: "Paints on the current layer but uses all layers that are currently visible for smudge input. This mode is only able to work correctly with a fully opaque background.",
};

// (the sketch engine's own page, named Brush size as the original's, with its rows in its order, and its three options that follow the pen)
const SKETCH: BrushPage = {
  id: "sketch", label: "Brush size", category: "General", kind: "mode",
  rows: [
    { k: "Sketch/lineWidth", t: "range", label: "Line width", min: 1, max: 100, step: 1, def: 1, usual: [1, 100] },
    { k: "Sketch/offset", t: "range", label: "Offset scale", min: 0, max: 200, step: 1, def: 30, usual: [0, 200] },
    { k: "%Sketch/probability", t: "range", label: "Density", min: 0, max: 100, step: 1, def: 50, usual: [0, 100] },
    { k: "Sketch/distanceDensity", t: "toggle", label: "Use distance density", def: true },
    { k: "Sketch/simpleMode", t: "toggle", label: "Simple mode", def: false },
    { k: "Sketch/magnetify", t: "toggle", label: "Magnetify", def: true },
    { k: "Sketch/makeConnection", t: "toggle", label: "Paint connection line", def: true },
    { k: "Sketch/randomOpacity", t: "toggle", label: "Random opacity", def: false },
    { k: "Sketch/randomRGB", t: "toggle", label: "Random RGB", def: false },
    { k: "Sketch/distanceOpacity", t: "toggle", label: "Distance opacity", def: false },
    { k: "Sketch/antiAliasing", t: "toggle", label: "Anti-aliasing", def: false },
  ],
};
const LINE_WIDTH: BrushPage = { id: "lineWidth", label: "Line width", category: "General", kind: "curve", curve: curve("Line width") };
const OFFSET_SCALE: BrushPage = { id: "offsetScale", label: "Offset scale", category: "General", kind: "curve", curve: curve("Offset scale") };
const DENSITY: BrushPage = { id: "density", label: "Density", category: "General", kind: "curve", curve: curve("Density") };
const SKETCH_MODE: BrushPage = { ...MODE, rows: [{ k: "PaintOpAction", t: "choice", label: "Painting mode", def: "1", opts: [["1", "Build up"], ["2", "Wash"]] }] };

// (the curve engine's page, named Value as the original's, and its two options that follow the pen)
const CURVE_VALUE: BrushPage = {
  id: "curveValue", label: "Value", category: "General", kind: "mode",
  rows: [
    { k: "Curve/lineWidth", t: "range", label: "Line width", min: 1, max: 100, step: 1, def: 1, usual: [1, 100] },
    { k: "Curve/strokeHistorySize", t: "range", label: "History size", min: 2, max: 300, step: 1, def: 30, usual: [2, 300] },
    { k: "Curve/curvesOpacity", t: "range", label: "Curves opacity", min: 0, max: 1, step: 0.01, def: 1, usual: [0, 1] },
    { k: "Curve/makeConnection", t: "toggle", label: "Paint connection line", def: false },
    { k: "Curve/smoothing", t: "toggle", label: "Smoothing", def: false },
  ],
};
const CURVES_OPACITY: BrushPage = { id: "curvesOpacity", label: "Curves opacity", category: "General", kind: "curve", curve: curve("Curves opacity") };

// (the spray engine's own pages, with the original's names, rows and ranges)
const range = (k: string, label: string, min: number, max: number, step: number, def: number): PaintSetting => ({ k, t: "range", label, min, max, step, def, usual: [min, max] });
const tick = (k: string, label: string, def = false): PaintSetting => ({ k, t: "toggle", label, def });
const SPRAY_AREA: BrushPage = {
  id: "sprayArea", label: "Spray Area", category: "General", kind: "mode",
  rows: [
    range("Spray/diameter", "Diameter", 1, 1000, 1, 100), range("Spray/aspect", "Aspect ratio", 0, 2, 0.01, 1), range("Spray/rotation", "Angle", -180, 180, 1, 0),
    range("Spray/scale", "Scale", 0, 10, 0.01, 1), range("Spray/spacing", "Spacing", 0, 5, 0.01, 0.5),
    tick("Spray/jitterMovement", "Jitter Movement"), range("Spray/jitterMoveAmount", "Jitter amount", 0, 5, 0.1, 1),
    { k: "Spray/useDensity", t: "choice", label: "Particles", def: "false", opts: [["false", "Count"], ["true", "Density"]] },
    range("Spray/particleCount", "Count", 1, 1000, 1, 12), range("Spray/coverage", "Density", 0.1, 2, 0.1, 0.3),
    { k: "Spray/angularDistributionType", t: "choice", label: "Angular distribution", def: "uniform", opts: [["uniform", "Uniform"], ["curveBased", "Curve"]], dropdown: true },
    range("Spray/angularDistributionCurveRepeat", "Angular repeat", 1, 10, 1, 1),
    { k: "Spray/radialDistributionType", t: "choice", label: "Radial distribution", def: "uniform", opts: [["uniform", "Uniform"], ["gaussian", "Gaussian"], ["clusterBased", "Cluster"], ["curveBased", "Curve"]], dropdown: true },
    range("Spray/radialDistributionStdDeviation", "Standard deviation", 0.01, 1, 0.01, 0.5), range("Spray/radialDistributionClusteringAmount", "Clustering amount", -100, 100, 0.01, 0),
    range("Spray/radialDistributionCurveRepeat", "Radial repeat", 1, 10, 1, 1), tick("Spray/radialDistributionCenterBiased", "Center-biased spread (legacy)"),
  ],
};
const SPRAY_SHAPE: BrushPage = {
  id: "sprayShape", label: "Spray Shape", category: "General", kind: "mode", enabledKey: "SprayShape/enabled",
  rows: [
    { k: "SprayShape/shape", t: "choice", label: "Shape", def: "0", opts: [["0", "Ellipse"], ["1", "Rectangle"], ["2", "Anti-aliased pixel"], ["3", "Pixel"]], dropdown: true },
    range("SprayShape/width", "Width", 1, 1000, 1, 6), range("SprayShape/height", "Height", 1, 1000, 1, 6), tick("SprayShape/proportional", "Proportional"),
  ],
};
const SHAPE_DYNAMICS: BrushPage = {
  id: "shapeDynamics", label: "Shape dynamics", category: "General", kind: "mode", enabledKey: "ShapeDynamics/enabled",
  rows: [
    tick("ShapeDynamics/randomSize", "Random size"), tick("ShapeDynamics/fixedRotation", "Fixed rotation"), range("ShapeDynamics/fixedAngle", "Fixed angle", 0, 360, 1, 0),
    tick("ShapeDynamics/randomRotation", "Randomize rotation"), range("ShapeDynamics/randomRotationWeight", "Rotation weight", 0, 1, 0.01, 0),
    tick("ShapeDynamics/followCursor", "Follow cursor"), range("ShapeDynamics/followCursorWeigth", "Follow cursor weight", 0, 1, 0.01, 0),
    tick("ShapeDynamics/followDrawingAngle", "Drawing angle"), range("ShapeDynamics/followDrawingAngleWeigth", "Angle weight", 0, 1, 0.01, 0),
  ],
};
const COLOR_OPTIONS: BrushPage = {
  id: "colorOptions", label: "Colour options", category: "Colour", kind: "mode",
  rows: [
    tick("ColorOption/useRandomHSV", "Random HSV"), range("ColorOption/hue", "Hue", -180, 180, 1, 0), range("ColorOption/saturation", "Saturation", -100, 100, 1, 0), range("ColorOption/value", "Value", -100, 100, 1, 0),
    tick("ColorOption/useRandomOpacity", "Random opacity"), tick("ColorOption/colorPerParticle", "Colour per particle"), tick("ColorOption/fillBackground", "Fill background"),
    tick("ColorOption/sampleInputColor", "Sample Input layer"), tick("ColorOption/mixBgColor", "Mix with background colour"),
  ],
};

// (the grid engine's pages: its cells, named Brush size as the original's, and the shape drawn in each)
const GRID_SIZE: BrushPage = {
  id: "gridSize", label: "Brush size", category: "General", kind: "mode",
  rows: [
    range("Grid/diameter", "Diameter", 1, 999, 1, 25), range("Grid/gridWidth", "Grid width", 1, 999, 1, 25), range("Grid/gridHeight", "Grid height", 1, 999, 1, 25),
    range("Grid/horizontalOffset", "Horizontal offset", -50, 50, 0.01, 0), range("Grid/verticalOffset", "Vertical offset", -50, 50, 0.01, 0),
    range("Grid/divisionLevel", "Division level", 0, 25, 1, 2), tick("Grid/pressureDivision", "Division by pressure"), range("Grid/scale", "Scale", 0.1, 10, 0.01, 1),
    range("Grid/verticalBorder", "Vertical border", 0, 100, 0.01, 0), range("Grid/horizontalBorder", "Horizontal border", 0, 100, 0.01, 0), tick("Grid/randomBorder", "Jitter borders"),
  ],
};
const PARTICLE_TYPE: BrushPage = {
  id: "particleType", label: "Particle type", category: "General", kind: "mode",
  rows: [{ k: "GridShape/shape", t: "choice", label: "Shape", def: "0", opts: [["0", "Ellipse"], ["1", "Rectangle"], ["2", "Line"], ["3", "Pixel"], ["4", "Anti-aliased pixel"]], dropdown: true }],
};

// (the particle engine's page, named Brush size as the original's)
const PARTICLE: BrushPage = {
  id: "particle", label: "Brush size", category: "General", kind: "mode",
  rows: [
    range("Particle/count", "Particles", 1, 500, 1, 50), range("Particle/weight", "Opacity weight", 0.01, 1, 0.01, 0.2), range("Particle/scaleX", "dx scale", -10, 10, 0.01, 0.3),
    range("Particle/gravity", "Gravity", -1, 1, 0.001, 0.989), range("Particle/scaleY", "dy scale", -10, 10, 0.01, 0.3), range("Particle/iterations", "Iterations", 1, 200, 1, 10),
  ],
};

// (the hatching engine's pages: its lines and their crossing, its preferences, and the four options that follow the pen)
const HATCHING_OPTIONS: BrushPage = {
  id: "hatchingOptions", label: "Hatching options", category: "General", kind: "mode",
  rows: [
    range("Hatching/angle", "Angle", -90, 90, 1, -60), range("Hatching/separation", "Separation", 1, 30, 0.1, 6), range("Hatching/thickness", "Thickness", 1, 30, 0.1, 1),
    range("Hatching/origin_x", "Origin X", -300, 300, 1, 50), range("Hatching/origin_y", "Origin Y", -300, 300, 1, 50),
    { k: "Hatching/style", t: "choice", label: "Crosshatching style", def: "0", opts: [["0", "No crosshatching"], ["1", "Perpendicular plane only"], ["2", "-45° plane then +45° plane"], ["3", "+45° plane then -45° plane"], ["4", "Moiré pattern"]], dropdown: true },
    range("Hatching/separationintervals", "Input-based intervals", 1, 7, 1, 2),
  ],
};
const HATCHING_PREFERENCES: BrushPage = {
  id: "hatchingPreferences", label: "Hatching preferences", category: "General", kind: "mode",
  rows: [tick("Hatching/bool_antialias", "Antialiased lines"), tick("Hatching/bool_subpixelprecision", "Subpixel precision"), tick("Hatching/bool_opaquebackground", "Colour background")],
};
/** A choice a brush file keeps as one tick per answer (the first that is on is the one), by the choice's own key. */
export const TICK_CHOICES: Readonly<Record<string, readonly string[]>> = {
  "Hatching/style": ["Hatching/bool_nocrosshatching", "Hatching/bool_perpendicular", "Hatching/bool_minusthenplus", "Hatching/bool_plusthenminus", "Hatching/bool_moirepattern"],
};
const SEPARATION: BrushPage = { id: "separation", label: "Separation", category: "General", kind: "curve", curve: curve("Separation", { lo: "0.0", hi: "1.0" }) };
const THICKNESS: BrushPage = { id: "thickness", label: "Thickness", category: "General", kind: "curve", curve: curve("Thickness", { lo: "0.0", hi: "1.0" }) };
const HATCH_ANGLE: BrushPage = { id: "hatchAngle", label: "Angle", category: "General", kind: "curve", curve: curve("Angle", { lo: "0.0", hi: "1.0" }) };
const CROSSHATCHING: BrushPage = { id: "crosshatching", label: "Crosshatching", category: "General", kind: "curve", curve: curve("Crosshatching", { lo: "0.0", hi: "1.0" }) };

// (the deform engine's pages: its brush, named Brush size as the original's, and how it moves the paint; its Use counter is left out,
// as the original's does nothing that can be relied on)
const DEFORM_SIZE: BrushPage = {
  id: "deformSize", label: "Brush size", category: "General", kind: "mode",
  rows: [
    range("Brush/diameter", "Diameter", 1, 1000, 1, 20), range("Brush/aspect", "Aspect ratio", 0.01, 2, 0.01, 1), range("Brush/rotation", "Angle", -180, 180, 1, 0),
    range("Brush/scale", "Scale", 0.01, 10, 0.01, 1), range("Brush/spacing", "Spacing", 0.01, 5, 0.01, 0.3), range("%Brush/density", "Density", 0, 100, 1, 100),
    tick("Brush/jitterMovementEnabled", "Jitter Movement"), range("Brush/jitterMovement", "Jitter amount", 0, 5, 0.01, 0),
  ],
};
const DEFORM_OPTIONS: BrushPage = {
  id: "deformOptions", label: "Deform Options", category: "Colour", kind: "mode",
  rows: [
    { k: "Deform/deformAction", t: "choice", label: "Deform Mode", def: "1", opts: [["1", "Grow"], ["2", "Shrink"], ["4", "Swirl CCW"], ["3", "Swirl CW"], ["5", "Move"], ["8", "Colour deformation"], ["6", "Lens zoom out"], ["7", "Lens zoom in"]], dropdown: true },
    range("Deform/deformAmount", "Deform amount", 0, 1, 0.01, 0.2), tick("Deform/bilinear", "Bilinear interpolation"), tick("Deform/useOldData", "Use undeformed image"),
  ],
};

// (the bristle brush's pages, named as the original's: its hairs, and their ink (a page turned on or off, with its own curve))
const BRISTLES: BrushPage = {
  id: "bristles", label: "Bristle options", category: "General", kind: "mode",
  rows: [
    tick("HairyBristle/useMousePressure", "Mouse pressure"), tick("HairyBristle/threshold", "Threshold"), tick("HairyBristle/isConnected", "Connect hairs"), tick("HairyBristle/antialias", "Anti-aliasing"), tick("HairyBristle/useCompositing", "Composite bristles"),
    range("HairyBristle/density", "Density", 0, 100, 1, 100), range("HairyBristle/random", "Random offset", -10, 10, 0.01, 2), range("HairyBristle/shear", "Shear", -2, 2, 0.01, 0), range("HairyBristle/scale", "Scale", -10, 10, 0.01, 2),
  ],
};
const INK: BrushPage = {
  id: "ink", label: "Ink depletion", category: "Colour", kind: "mode", enabledKey: "HairyInk/enabled", plainCurve: { key: "HairyInk/inkDepletionCurve", label: "Ink Depletion Curve" },
  rows: [
    range("HairyInk/inkAmount", "Ink Amount", 1, 10000, 1, 1024), tick("HairyInk/useOpacity", "Opacity", true), tick("HairyInk/useSaturation", "Saturation"), tick("HairyInk/soak", "Soak ink"),
    tick("HairyInk/useWeights", "weighted saturation"), range("HairyInk/pressureWeights", "Pressure Weight", 0, 100, 1, 50), range("HairyInk/bristleLengthWeights", "Bristle Length Weight", 0, 100, 1, 50),
    range("HairyInk/bristleInkAmountWeight", "Bristle Ink Weight", 0, 100, 1, 50), range("HairyInk/inkDepletionWeight", "Ink Depletion Curve Weight", 0, 100, 1, 50),
  ],
};

// (the tangent normal brush's page, named Tangent Tilt as the original's: each channel's axis, and where the normal comes from)
const AXES: [string, string][] = [["0", "+ X"], ["1", "- X"], ["2", "+ Y"], ["3", "- Y"], ["4", "+ Z"], ["5", "- Z"]];
const TANGENT: BrushPage = {
  id: "tangent", label: "Tangent Tilt", category: "General", kind: "mode",
  rows: [
    { k: "Tangent/swizzleRed", t: "choice", label: "Red", def: "0", opts: AXES, dropdown: true },
    { k: "Tangent/swizzleGreen", t: "choice", label: "Green", def: "2", opts: AXES, dropdown: true },
    { k: "Tangent/swizzleBlue", t: "choice", label: "Blue", def: "4", opts: AXES, dropdown: true },
    { k: "Tangent/directionType", t: "choice", label: "Tilt Options", def: "0", opts: [["0", "Tilt"], ["1", "Direction"], ["2", "Rotation"], ["3", "Direction/Tilt Mix"]], dropdown: true },
    range("Tangent/elevationSensitivity", "Elevation Sensitivity", 0, 100, 1, 100), range("Tangent/mixValue", "Direction/Tilt Mix Value", 0, 100, 1, 50),
  ],
};

// (the clone brush's page, named Painting Mode as the original's; its Correct the perspective is left out)
const CLONE: BrushPage = {
  id: "cloneMode", label: "Painting Mode", category: "Colour", kind: "mode",
  rows: [
    tick("Duplicateop/Healing", "Healing"), tick("Duplicateop/MoveSourcePoint", "Source point move", true),
    tick("Duplicateop/ResetSourcePoint", "Source point reset before a new stroke"), tick("Duplicateop/CloneFromProjection", "Clone From All Visible Layers"),
  ],
};

// (the filter brush's page, as the original's: the filters that can paint, Smudge mode, then the chosen filter's own settings, which the
// editor adds under it)
const FILTER: BrushPage = {
  id: "filter", label: "Filter", category: "Colour", kind: "mode",
  rows: [
    { k: "Filter/id", t: "choice", label: "Filter", def: "blur", opts: FILTER_BRUSH_IDS.map((id) => [id, FILTERS[id]?.name.replace(/…$|\.\.\.$/, "") ?? id] as const), dropdown: true },
    tick("Filter/smudgeMode", "Smudge mode"),
  ],
};

// (the shape brush's page, named as the original's: how the outline is made and filled; its Global Pattern fill is left out)
const SHAPE: BrushPage = {
  id: "shape", label: "Experiment Option", category: "General", kind: "mode",
  rows: [
    tick("Experiment/speedEnabled", "Speed"), range("Experiment/speed", "Speed amount", 0, 100, 1, 50),
    tick("Experiment/smoothing", "Smooth", true), range("Experiment/smoothingValue", "Smooth threshold", 0, 100, 1, 20),
    tick("Experiment/displacementEnabled", "Displace"), range("Experiment/displacement", "Displace strength", 0, 100, 1, 50),
    tick("Experiment/windingFill", "Winding fill", true), tick("Experiment/hardEdge", "Hard edge"),
  ],
};

// (the quick brush's page, named Brush as the original's: its diameter and spacing, kept as its own keys)
const QUICK: BrushPage = {
  id: "quick", label: "Brush", category: "General", kind: "mode",
  rows: [
    range("diameter", "Diameter", 0.01, 1000, 0.01, 30), range("spacing", "Spacing", 0.01, 10, 0.01, 0.02),
    tick("useAutoSpacing", "Auto spacing"), range("autoSpacingCoeff", "Auto spacing factor", 0.1, 10, 0.01, 1),
  ],
};

// (the masked brush: a pixel brush of its own under its prefix, its tip with the mode it masks the stroke by, and its own options)
const MP = "MaskingBrush/Preset/";
const MASK_TIP: BrushPage = {
  id: "maskTip", label: "Brush Tip", category: "Masked Brush", kind: "tip", enabledKey: "MaskingBrush/Enabled", tipKey: `${MP}brush_definition`,
  rows: [
    {
      k: "MaskingBrush/MaskingCompositeOp", t: "choice", label: "Blending Mode", def: "multiply", dropdown: true,
      opts: [["multiply", "Multiply"], ["darken", "Darken"], ["overlay", "Overlay"], ["dodge", "Colour Dodge"], ["burn", "Colour Burn"], ["linear_burn", "Linear Burn"], ["linear_dodge", "Linear Dodge"], ["hard_mix_photoshop", "Hard Mix (Photoshop)"], ["hard_mix_softer_photoshop", "Hard Mix Softer (Photoshop)"], ["subtract", "Subtract"]],
    },
  ],
};
const masked = (id: string, label: string, c: CurvePage, rows?: readonly PaintSetting[]): BrushPage => ({ id, label, category: "Masked Brush", kind: "curve", curve: { ...c, prefix: MP, ...(c.oldStrength ? { oldStrength: MP + c.oldStrength } : {}) }, ...(rows ? { rows: rows.map((r) => ({ ...r, k: MP + r.k })) } : {}) });
const MASK_PAGES: readonly BrushPage[] = [
  MASK_TIP,
  masked("maskOpacity", "Opacity", curve("Opacity", { checkable: false, lo: "Transparent", hi: "Opaque" })),
  masked("maskFlow", "Flow", curve("Flow", { checkable: false })),
  masked("maskSize", "Size", curve("Size")),
  masked("maskRatio", "Ratio", curve("Ratio")),
  masked("maskRotation", "Rotation", curve("Rotation", { lo: "-180°", hi: "180°" })),
  masked("maskMirror", "Mirror", curve("Mirror"), MIRROR.rows),
  masked("maskScatter", "Scatter", curve("Scatter", { max: 5, oldStrength: "Scattering/Amount" }), SCATTER.rows),
];

// (the MyPaint brush's pages, grouped and named as the original's: one row per setting, its base value; what follows the pen is kept from the file)
const mp = (id: string, label: string, step = 0.01): PaintSetting => {
  const d = MYPAINT_SETTINGS.find((x) => x[0] === id)!;
  return range(`#mp.${id}`, label, d[2], d[3], step, d[1]);
};
const MP_BASIC: BrushPage = {
  id: "mpBasic", label: "Basic", category: "General", kind: "mode",
  rows: [
    tick("EraserMode", "Erase mode"), mp("radius_logarithmic", "Radius Logarithmic"), mp("radius_by_random", "Radius by Random"), mp("hardness", "Hardness"), mp("anti_aliasing", "Anti Aliasing"),
    mp("elliptical_dab_angle", "Elliptical Dab Angle", 1), mp("elliptical_dab_ratio", "Elliptical Dab Ratio"), mp("direction_filter", "Direction Filter"), mp("snap_to_pixel", "Snap To Pixel"), mp("pressure_gain_log", "Pressure Gain"),
  ],
};
const MP_COLOR: BrushPage = {
  id: "mpColor", label: "Colour", category: "Colour", kind: "mode",
  rows: [mp("change_color_h", "Change Colour H"), mp("change_color_l", "Change Colour L"), mp("change_color_v", "Change Colour V"), mp("change_color_hsl_s", "Change Colour HSL S"), mp("change_color_hsv_s", "Change Colour HSV S"), mp("colorize", "Colourize")],
};
const MP_SPEED: BrushPage = {
  id: "mpSpeed", label: "Speed", category: "General", kind: "mode",
  rows: [
    mp("speed1_gamma", "Fine Speed Gamma"), mp("speed2_gamma", "Gross Speed Gamma"), mp("speed1_slowness", "Fine Speed Slowness", 0.001), mp("speed2_slowness", "Gross Speed Slowness"),
    mp("offset_by_speed", "Offset By Speed"), mp("offset_by_speed_slowness", "Offset by Speed Filter"), mp("offset_by_random", "Offset By Random"),
  ],
};
const MP_DABS: BrushPage = { id: "mpDabs", label: "Dabs", category: "General", kind: "mode", rows: [mp("dabs_per_basic_radius", "Dabs Per Basic Radius", 0.1), mp("dabs_per_actual_radius", "Dabs Per Actual Radius", 0.1), mp("dabs_per_second", "Dabs per Second", 0.1)] };
const MP_OPACITY: BrushPage = { id: "mpOpacity", label: "Opacity", category: "Colour", kind: "mode", rows: [mp("opaque", "Opaque"), mp("opaque_linearize", "Opaque Linearize"), mp("opaque_multiply", "Opaque Multiply")] };
const MP_TRACKING: BrushPage = { id: "mpTracking", label: "Tracking", category: "General", kind: "mode", rows: [mp("slow_tracking_per_dab", "Slow tracking per dab"), mp("slow_tracking", "Slow Tracking"), mp("tracking_noise", "Tracking Noise")] };
const MP_SMUDGE: BrushPage = {
  id: "mpSmudge", label: "Smudge", category: "Colour", kind: "mode",
  rows: [mp("smudge", "Smudge"), mp("smudge_length", "Smudge Length"), mp("smudge_length_log", "Smudge Length Multiplier"), mp("smudge_radius_log", "Smudge Radius Log"), mp("smudge_transparency", "Smudge Transparency")],
};
const MP_STROKE: BrushPage = { id: "mpStroke", label: "Stroke", category: "General", kind: "mode", rows: [mp("stroke_duration_logarithmic", "Stroke Duration log"), mp("stroke_holdtime", "Stroke Holdtime"), mp("stroke_threshold", "Stroke Threshold")] };
const MP_CUSTOM: BrushPage = { id: "mpCustom", label: "Custom", category: "General", kind: "mode", rows: [mp("custom_input", "Custom Input"), mp("custom_input_slowness", "Custom Input Slowness")] };

/** Each engine's pages, in the original's order. */
export const ENGINE_PAGES: Readonly<Record<string, readonly BrushPage[]>> = {
  paintbrush: [TIP, BLEND, OPACITY, FLOW, SIZE, RATIO, SPACING, MIRROR, SOFTNESS, ROTATION, SHARPNESS, LIGHTNESS_STRENGTH, SCATTER, SOURCE, DARKEN, MIX, HUE, SATURATION, VALUE, AIRBRUSH, RATE, MODE, PATTERN, STRENGTH, ...MASK_PAGES],
  colorsmudge: [TIP, BLEND, OPACITY, SIZE, RATIO, SPACING, MIRROR, SMUDGE_LENGTH, SMUDGE_RADIUS, COLOR_RATE, PAINT_THICKNESS, ROTATION, SCATTER, OVERLAY, GRADIENT, HUE, SATURATION, VALUE, AIRBRUSH, RATE, PATTERN, STRENGTH],
  filter: [TIP, OPACITY, SIZE, RATIO, SPACING, MIRROR, ROTATION, SCATTER, FILTER],
  spraybrush: [SPRAY_AREA, SPRAY_SHAPE, TIP, OPACITY, SIZE, BLEND, SHAPE_DYNAMICS, COLOR_OPTIONS, ROTATION, AIRBRUSH, RATE, MODE],
  experimentbrush: [SHAPE, BLEND],
  hairybrush: [TIP, BRISTLES, INK, BLEND, OPACITY, SIZE, ROTATION, MODE],
  mypaintbrush: [MP_BASIC, MP_COLOR, MP_SPEED, MP_DABS, MP_OPACITY, MP_TRACKING, MP_SMUDGE, MP_STROKE, MP_CUSTOM],
  tangentnormal: [TIP, BLEND, OPACITY, FLOW, SIZE, TANGENT, SPACING, MIRROR, SOFTNESS, SHARPNESS, SCATTER, ROTATION, AIRBRUSH, RATE, MODE],
  duplicate: [TIP, BLEND, OPACITY, SIZE, ROTATION, MIRROR, CLONE],
  roundmarker: [QUICK, BLEND, SIZE, SPACING],
  deformbrush: [DEFORM_SIZE, DEFORM_OPTIONS, BLEND, OPACITY, SIZE, ROTATION, AIRBRUSH, RATE],
  hatchingbrush: [TIP, HATCHING_OPTIONS, HATCHING_PREFERENCES, BLEND, SEPARATION, THICKNESS, HATCH_ANGLE, CROSSHATCHING, OPACITY, SIZE, MIRROR, SKETCH_MODE],
  particlebrush: [PARTICLE, BLEND, AIRBRUSH, RATE, SKETCH_MODE],
  gridbrush: [GRID_SIZE, PARTICLE_TYPE, BLEND, COLOR_OPTIONS, SKETCH_MODE],
  curvebrush: [CURVE_VALUE, OPACITY, LINE_WIDTH, CURVES_OPACITY, BLEND, SKETCH_MODE],
  sketchbrush: [TIP, SKETCH, BLEND, OPACITY, SIZE, ROTATION, LINE_WIDTH, OFFSET_SCALE, DENSITY, AIRBRUSH, RATE, SKETCH_MODE],
};
/** The engines' names, as the original shows them (with the app's spelling). */
export const ENGINE_NAMES: Readonly<Record<string, string>> = { paintbrush: "Pixel", colorsmudge: "Colour Smudge", filter: "Filter", sketchbrush: "Sketch", spraybrush: "Spray", curvebrush: "Curve", gridbrush: "Grid", particlebrush: "Particle", hatchingbrush: "Hatching", deformbrush: "Deform", roundmarker: "Quick", experimentbrush: "Shape", duplicate: "Clone", tangentnormal: "Tangent Normal", hairybrush: "Bristle", mypaintbrush: "MyPaint" };

/** The settings each engine's new preset starts from, as the original's own default presets have them (its name, its tip, the options
 * it turns on; every other setting at the option's default). */
export const ENGINE_DEFAULTS: Readonly<Record<string, { name: string; params: Readonly<Record<string, string>> }>> = {
  paintbrush: { name: "defaultPreset", params: { CompositeOp: "normal", PressureSize: "true", PressureOpacity: "true", brush_definition: autoTipXml(5, 0.5) } },
  colorsmudge: { name: "defaultSmudge", params: { CompositeOp: "normal", PressureOpacity: "true", PressureSmudgeRate: "true", PressureColorRate: "true", SmudgeRateMode: "0", SmudgeRateValue: "0.5", ColorRateValue: "0.5", brush_definition: autoTipXml(10, 0.9) } },
  spraybrush: { name: "Spray", params: { CompositeOp: "normal", PressureOpacity: "true", ShapeDynamicsVersion: "2.3", "SprayShape/enabled": "true", "SprayShape/width": "6", "SprayShape/height": "6", "Spray/diameter": "100", "Spray/particleCount": "12", "Spray/spacing": "0.5", "Spray/radialDistributionCenterBiased": "false", brush_definition: autoTipXml(5, 0.5) } },
  hairybrush: { name: "Bristle", params: { CompositeOp: "normal", "HairyBristle/scale": "2", "HairyBristle/random": "2", "HairyBristle/density": "100", "HairyInk/useOpacity": "true", "HairyInk/inkAmount": "1024", "HairyInk/inkDepletionCurve": "0,0;1,1;", brush_definition: autoTipXml(20, 0.5) } },
  tangentnormal: { name: "Tangent Normal", params: { CompositeOp: "normal", "Tangent/swizzleRed": "0", "Tangent/swizzleGreen": "2", "Tangent/swizzleBlue": "4", "Tangent/directionType": "0", "Tangent/elevationSensitivity": "100", "Tangent/mixValue": "50", brush_definition: autoTipXml(20, 0.5) } },
  mypaintbrush: { name: "MyPaint", params: { "MyPaint/json": MYPAINT_DEFAULT_JSON } },
  duplicate: { name: "Clone", params: { CompositeOp: "normal", "Duplicateop/MoveSourcePoint": "true", brush_definition: autoTipXml(40, 0.5) } },
  experimentbrush: { name: "Shape", params: { CompositeOp: "normal", "Experiment/smoothing": "true", "Experiment/smoothingValue": "20", "Experiment/windingFill": "true", "Experiment/fillType": "0" } },
  roundmarker: { name: "Quick", params: { CompositeOp: "normal", diameter: "30", spacing: "0.02", useAutoSpacing: "false", autoSpacingCoeff: "1" } },
  deformbrush: { name: "Deform", params: { CompositeOp: "normal", "Brush/diameter": "20", "Brush/spacing": "0.3", "Brush/density": "1", "Deform/deformAction": "1", "Deform/deformAmount": "0.2", brush_definition: autoTipXml(5, 0.5) } },
  hatchingbrush: { name: "Hatching", params: { CompositeOp: "normal", PressureOpacity: "true", PaintOpAction: "1", PressureSeparation: "true", "Hatching/angle": "-60", "Hatching/separation": "6", "Hatching/thickness": "1", "Hatching/origin_x": "50", "Hatching/origin_y": "50", "Hatching/bool_nocrosshatching": "true", "Hatching/separationintervals": "2", brush_definition: autoTipXml(40, 0.5) } },
  particlebrush: { name: "Particle", params: { CompositeOp: "normal", PaintOpAction: "1", "Particle/count": "50", "Particle/iterations": "10", "Particle/gravity": "0.989", "Particle/weight": "0.2", "Particle/scaleX": "0.3", "Particle/scaleY": "0.3", brush_definition: autoTipXml(5, 0.5) } },
  gridbrush: { name: "Grid", params: { CompositeOp: "normal", PaintOpAction: "1", "Grid/diameter": "25", "Grid/gridWidth": "25", "Grid/gridHeight": "25", "Grid/divisionLevel": "2", "Grid/scale": "1", brush_definition: autoTipXml(5, 0.5) } },
  curvebrush: { name: "Curve", params: { CompositeOp: "normal", PressureOpacity: "true", PaintOpAction: "1", "Curve/strokeHistorySize": "30", "Curve/lineWidth": "1", "Curve/curvesOpacity": "1", brush_definition: autoTipXml(5, 0.5) } },
  sketchbrush: { name: "Sketch", params: { CompositeOp: "normal", PressureOpacity: "true", PaintOpAction: "1", brush_definition: autoTipXml(40, 0.5) } },
  filter: { name: "DFP", params: { CompositeOp: "copy", PressureSize: "true", brush_definition: autoTipXml(5, 0.5) } },
};
function autoTipXml(diameter: number, fade: number): string {
  return `<Brush type="auto_brush" randomness="0" density="1" BrushVersion="2" spacing="0.1" angle="0"><MaskGenerator ratio="1" type="circle" vfade="${fade}" id="default" spikes="2" hfade="${fade}" diameter="${diameter}"/></Brush>`;
}

/** The original's curve shapes, as its buttons over a curve set them. */
export const CURVE_PRESETS: ReadonlyArray<{ name: string; curve: string }> = [
  { name: "Linear", curve: "0,0;1,1;" },
  { name: "Reverse linear", curve: "0,1;1,0;" },
  { name: "S-shape", curve: "0,0;0.25,0.1;0.75,0.9;1,1;" },
  { name: "Reverse S-shape", curve: "0,1;0.25,0.9;0.75,0.1;1,0;" },
  { name: "J-shape", curve: "0,0;0.35,0.1;1,1;" },
  { name: "L-shape", curve: "0,1;0.25,0.48;1,0;" },
  { name: "U-shape", curve: "0,1;0.5,0;1,1;" },
  { name: "Arch-shape", curve: "0,0;0.5,1;1,0;" },
];
/** The curve's labels along its bottom for each sensor, as the original's. */
export const SENSOR_RANGE: Readonly<Record<string, { lo: string; hi: string }>> = {
  pressure: { lo: "0.0", hi: "1.0" }, pressurein: { lo: "Low", hi: "High" }, speed: { lo: "Slow", hi: "Fast" }, perspective: { lo: "Far", hi: "Near" },
  tangentialpressure: { lo: "Low", hi: "High" }, rotation: { lo: "0°", hi: "360°" }, xtilt: { lo: "-60°", hi: "0°" }, ytilt: { lo: "-60°", hi: "0°" },
  tiltdirection: { lo: "0°", hi: "360°" }, tiltelevation: { lo: "90°", hi: "0°" }, drawingangle: { lo: "0°", hi: "360°" }, fuzzy: { lo: "", hi: "" }, fuzzystroke: { lo: "", hi: "" },
  distance: { lo: "0", hi: "" }, time: { lo: "0", hi: "" }, fade: { lo: "0", hi: "" },
};
/** A length sensor's own setting: its name, range and unit. */
export const SENSOR_LENGTH: Readonly<Record<string, { label: string; min: number; max: number; unit: string }>> = {
  distance: { label: "Length", min: 1, max: 9999, unit: " px" },
  fade: { label: "Length", min: 1, max: 5000, unit: "" },
  time: { label: "Duration", min: 0, max: 10000, unit: " ms" },
};
