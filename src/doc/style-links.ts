import type { CanvasObject } from "./model";

/** Which part of an object a saved style is on: its fill (a text's letters, a pen stroke's colour), its outline, the adjustments of a picture, or the pen of a stroke. */
export type StylePart = "fill" | "stroke" | "adjust" | "pen";

/** The saved style a link names, and, for a colour of a palette, which one (`palette id:colour id`). */
export const linkTo = (link: string): { style: string; colour?: string } => {
  const [style, colour] = link.split(":");
  return { style: style!, ...(colour ? { colour } : {}) };
};

/**
 * `o` with the links to saved styles of some parts set (a style id) or taken away (null); the others are kept. No link left: no field.
 * A link says "this part follows that style": the paint itself is stored on the object as ever, so a canvas without the style still draws.
 */
export function withStyleLinks<T extends CanvasObject>(o: T, parts: Partial<Record<StylePart, string | null>>): T {
  const next: Record<string, string> = { ...(o.styles ?? {}) };
  for (const part of ["fill", "stroke", "adjust", "pen"] as const) {
    const v = parts[part];
    if (v === undefined) continue;
    if (v === null) delete next[part];
    else next[part] = v;
  }
  if (JSON.stringify(next) === JSON.stringify(o.styles ?? {})) return o;
  const { styles: _s, ...rest } = o;
  return (Object.keys(next).length ? { ...rest, styles: next } : rest) as T;
}

/** Every link of an object to a saved style: its parts', and those of the colours inside its paints. */
export function linksOf(o: { styles?: Readonly<Record<string, string>>; fill?: unknown; stroke?: unknown; gradient?: unknown }): string[] {
  const out = Object.values(o.styles ?? {});
  for (const p of [o.fill, o.stroke, o.gradient] as Array<{ stops?: Array<{ link?: string }>; links?: { background?: string; colours?: Record<string, string> } } | string | null | undefined>) {
    if (!p || typeof p !== "object") continue;
    for (const s of p.stops ?? []) if (s.link) out.push(s.link);
    if (p.links?.background) out.push(p.links.background);
    out.push(...Object.values(p.links?.colours ?? {}));
  }
  return out;
}
