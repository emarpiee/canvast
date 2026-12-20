/**
 * The starter brushes: a set a painter can use at once, each a few numbers. `paint` brushes put down colour; `smudge` brushes push the
 * paint that is there (smear: drag it along; blend: soften it into the colour around it; wet: mix the colour held with the one under it);
 * `blur` softens what is under it. Any of them erases with its tip when the eraser is on (E).
 */
export type BrushKind = "paint" | "smudge" | "blur";
export type SmudgeKind = "smear" | "blend" | "wet";

export interface Brush {
  id: string;
  name: string;
  kind: BrushKind;
  smudge?: SmudgeKind;
  /** Size in painting px at full pressure. */
  size: number;
  /** 1: a sharp edge; 0: soft all the way from the centre. */
  hardness: number;
  /** How far apart dabs are, as a part of the size. */
  spacing: number;
  /** How much each dab puts down (0 to 1); dabs build up to the opacity. */
  flow: number;
  /** The most a stroke covers (0 to 1). */
  opacity: number;
  /** Pressure changes the size; at no pressure it is this part of it. */
  sizePressure: number | null;
  /** Pressure changes how much paint goes down. */
  flowPressure: boolean;
  /** Pressure changes the opacity; at no pressure it is this part of it (null: pressure leaves the opacity as it is). */
  opacityPressure: number | null;
  /** Round (1) or flat (down to 0.2): a flat tip turns with the stroke. */
  roundness: number;
  /** Grain in the tip (0 none, 1 rough), as pencil or chalk on paper. */
  grain: number;
  /** For smudge and blur: how strongly (0 to 1). */
  strength: number;
  tags: readonly string[];
}

const B = (b: Partial<Brush> & Pick<Brush, "id" | "name">): Brush => ({
  kind: "paint", size: 24, hardness: 0.8, spacing: 0.12, flow: 1, opacity: 1, sizePressure: 0.15, flowPressure: false, opacityPressure: null, roundness: 1, grain: 0, strength: 0.6, tags: [], ...b,
});

export const STARTER_BRUSHES: readonly Brush[] = [
  B({ id: "round-hard", name: "Hard round", hardness: 0.92, size: 18, tags: ["paint"] }),
  B({ id: "round-soft", name: "Soft round", hardness: 0, size: 60, flow: 0.35, spacing: 0.08, sizePressure: 0.5, flowPressure: true, tags: ["paint"] }),
  B({ id: "pencil", name: "Pencil", hardness: 0.7, size: 5, flow: 0.8, opacity: 0.9, sizePressure: 0.45, flowPressure: true, grain: 0.7, spacing: 0.1, tags: ["sketch"] }),
  B({ id: "ink", name: "Ink pen", hardness: 1, size: 7, sizePressure: 0.05, spacing: 0.06, tags: ["sketch", "ink"] }),
  B({ id: "airbrush", name: "Airbrush", hardness: 0, size: 120, flow: 0.08, opacity: 1, sizePressure: null, flowPressure: true, spacing: 0.05, tags: ["paint"] }),
  B({ id: "marker", name: "Marker", hardness: 0.85, size: 26, flow: 0.5, opacity: 0.6, sizePressure: null, spacing: 0.05, tags: ["paint"] }),
  B({ id: "flat", name: "Flat brush", hardness: 0.85, size: 40, roundness: 0.3, sizePressure: 0.4, spacing: 0.06, tags: ["paint"] }),
  B({ id: "chalk", name: "Chalk", hardness: 0.6, size: 36, flow: 0.7, grain: 1, sizePressure: 0.4, flowPressure: true, spacing: 0.1, tags: ["paint", "sketch"] }),
  B({ id: "wet", name: "Wet paint", kind: "smudge", smudge: "wet", hardness: 0.6, size: 40, strength: 0.7, sizePressure: 0.4, spacing: 0.1, tags: ["smudge", "paint"] }),
  B({ id: "smear", name: "Smear", kind: "smudge", smudge: "smear", hardness: 0.4, size: 50, strength: 0.75, sizePressure: 0.4, spacing: 0.1, tags: ["smudge"] }),
  B({ id: "blend", name: "Blend", kind: "smudge", smudge: "blend", hardness: 0.2, size: 60, strength: 0.4, sizePressure: 0.5, spacing: 0.1, tags: ["smudge"] }),
  B({ id: "blur", name: "Blur", kind: "blur", hardness: 0.3, size: 70, strength: 0.6, sizePressure: 0.5, spacing: 0.15, tags: ["blur"] }),
];

export const brushById = (id: string): Brush | undefined => STARTER_BRUSHES.find((b) => b.id === id);

/** The size of a dab at pressure `p` (after the curve), in px. */
export function dabSize(b: Brush, size: number, p: number): number {
  if (b.sizePressure === null) return size;
  return size * (b.sizePressure + (1 - b.sizePressure) * p);
}

/** The most a dab may cover at pressure `p` (after the curve), 0 to 1: its opacity. */
export function dabOpacity(b: Brush, p: number): number {
  if (b.opacityPressure === null) return 1;
  return b.opacityPressure + (1 - b.opacityPressure) * p;
}

/** How much a dab puts down at pressure `p` (after the curve), 0 to 1. */
export const dabFlow = (b: Brush, p: number): number => (b.flowPressure ? b.flow * p : b.flow);
