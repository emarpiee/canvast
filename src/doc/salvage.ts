/**
 * An object of a file or of storage that this version does not know whole (made by a newer one, or changed by hand): kept without the part it
 * does not know rather than left out, and what was given up is said. Only what cannot be an object at all (no place, no shape) is refused.
 */
import type { FrameSpace } from "../core/frames";
import { type CanvasObject, InvalidObjectError, type SerializedObject, deserializeObject } from "./model";

/** What an object cannot be without. */
const CORE = new Set(["id", "kind", "ax", "ay", "unit", "z", "frame", "sub", "points", "md", "w", "h", "size", "width", "color", "assetId", "pixelW", "pixelH"]);
/** The parts given up first, the ones newer versions add to, and what the person calls them. */
const NAMES: Readonly<Record<string, string>> = { adjust: "effects", fill: "fill", stroke: "outline", gradient: "gradient", pen: "pen", params: "shape settings", shape: "shape settings", container: "sheet settings", gen: "pattern settings", mask: "mask", blend: "blend mode", styles: "saved styles", dash: "dashes", media: "player settings" };

/** A colour in the place of a paint that is not known: one it has in it, or a grey. */
function plainPaint(v: unknown): string {
  const found = /"(#[0-9a-f]{6})(?:[0-9a-f]{2})?"/i.exec(JSON.stringify((v as { avg?: unknown } | null)?.avg ?? v) ?? "");
  return found ? found[1]!.toLowerCase() : "#808080";
}
/** The object without one of its parts (a paint as a plain colour, a sheet as a plain sheet, adjustments without the numbers that are not known). */
function without(s: SerializedObject, k: string): SerializedObject {
  const { [k]: v, ...rest } = s as Record<string, unknown>;
  if ((k === "fill" || k === "stroke") && v !== null && typeof v === "object" && s["kind"] !== "image") return { ...rest, [k]: plainPaint(v) } as unknown as SerializedObject;
  if (k === "container" && v !== null && typeof v === "object") return { ...rest, container: { clip: (v as { clip?: unknown }).clip === true } } as unknown as SerializedObject;
  if (k === "opacity") return { ...rest, opacity: Math.min(1, Math.max(0.01, Number(v) || 1)) } as unknown as SerializedObject;
  return rest as unknown as SerializedObject;
}

/** The object, and what it was kept without ("effects", "fill"): nothing when it is known whole. Throws as `deserializeObject` when nothing helps. */
export function salvageObject(s: SerializedObject, space?: FrameSpace): { object: CanvasObject; lost: string[] } {
  try {
    return { object: deserializeObject(s, space), lost: [] };
  } catch (first) {
    if (!s || typeof s !== "object" || !(first instanceof InvalidObjectError)) throw first;
    const keys = [...Object.keys(NAMES), ...Object.keys(s).filter((k) => !CORE.has(k) && !NAMES[k])].filter((k) => s[k] !== undefined);
    const attempt = (o: SerializedObject): CanvasObject | null => { try { return deserializeObject(o, space); } catch { return null; } };
    for (const k of keys) { const object = attempt(without(s, k)); if (object) return { object, lost: [NAMES[k] ?? k] }; }
    // (more than one part: all of them given up, then each taken back that does no harm)
    let gone = keys;
    const left = (): CanvasObject | null => attempt(gone.reduce(without, s));
    if (!left()) throw first;
    for (const k of keys) { const was = gone; gone = gone.filter((x) => x !== k); if (!left()) gone = was; }
    return { object: left()!, lost: [...new Set(gone.map((k) => NAMES[k] ?? k))] };
  }
}

/** The line that says what was given up: "3 objects on “Canvas 1” use something this version does not know, and were kept without it: effects (2), fill (1)." */
export function salvageLine(name: string, lost: readonly (readonly string[])[]): string | null {
  if (!lost.length) return null;
  const n = new Map<string, number>();
  for (const l of lost) for (const k of l) n.set(k, (n.get(k) ?? 0) + 1);
  return `${lost.length === 1 ? "1 object" : `${lost.length.toLocaleString()} objects`} on “${name}” ${lost.length === 1 ? "has" : "have"} something this version does not know, and ${lost.length === 1 ? "was" : "were"} kept without it: ${[...n].map(([k, c]) => `${k} (${c.toLocaleString()})`).join(", ")}. A newer canvast may show ${lost.length === 1 ? "it" : "them"} whole.`;
}
