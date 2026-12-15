import type { DocumentStore } from "../doc/document-store";
import type { CanvasObject, ImageObject } from "../doc/model";
import { cleanAdjust } from "../doc/adjust";
import type { Adjust } from "../doc/adjust";
import type { Paint } from "../doc/paint";
import { linkTo, withStyleLinks } from "../doc/style-links";
import type { PaletteData, PenStyle, StyleItem } from "../assets/styles";
import { paintedWithRaw } from "./actions";
import { withPen } from "../doc/pen-edit";

type Painted = Extract<CanvasObject, { kind: "path" | "text" | "stroke" | "image" }>;

/** The paint a link gives: a saved colour, a gradient, or a colour of a palette; undefined: it names none (any more). */
export function paintOfLink(link: string, style: (id: string) => StyleItem | undefined): Paint | undefined {
  const { style: id, colour } = linkTo(link), s = style(id);
  if (s?.kind === "palette") return (s.data as PaletteData).colours.find((c) => c.id !== undefined && c.id === colour)?.c;
  return s && (s.kind === "colour" || s.kind === "gradient") ? (s.data as Paint) : undefined;
}
/** A link by name, as the person and an agent read it: "Night/Sky", or "Autumn: Rust" for a colour of a palette; null: the style is gone. */
export function nameOfLink(link: string, style: (id: string) => StyleItem | undefined): { id: string; name: string; kind: string; colour?: string } | null {
  const { style: id, colour } = linkTo(link), s = style(id);
  if (!s) return null;
  const c = s.kind === "palette" ? (s.data as PaletteData).colours.find((x) => x.id === colour) : undefined;
  return { id, kind: s.kind, name: c ? `${s.name}: ${c.name ?? c.c.toUpperCase()}` : s.name, ...(c ? { colour: c.c } : {}) };
}

/** What a paint edit can change on an object, as text (the position holds exact numbers that JSON cannot write). */
const looks = (o: Painted): string => JSON.stringify([o.adjust, o.styles, "fill" in o ? o.fill : 0, "stroke" in o ? o.stroke : 0, "color" in o ? o.color : 0, "gradient" in o ? o.gradient : 0, "outline" in o ? o.outline : 0, "pen" in o ? o.pen : 0, o.kind === "stroke" ? o.width : 0]);

/**
 * The objects whose paint no longer matches the saved style they follow (ADR 0157), with the paint of the style put on them. A style that
 * is gone (deleted) leaves its objects as they are and unlinks them.
 */
export function linkedUpdates(doc: Pick<DocumentStore, "all">, styles: readonly StyleItem[]): CanvasObject[] {
  const byId = new Map(styles.map((s) => [s.id, s]));
  const out: CanvasObject[] = [];
  for (const o of doc.all()) {
    if (!o.styles || (o.kind !== "path" && o.kind !== "text" && o.kind !== "stroke" && o.kind !== "image")) continue;
    let n: Painted = o;
    if (o.styles["adjust"] !== undefined) {
      // an object that follows a saved adjustment
      const style = byId.get(o.styles["adjust"]);
      const clean = style?.kind === "adjustment" ? cleanAdjust(style.data as Adjust) : undefined;
      if (!style || style.kind !== "adjustment") n = withStyleLinks(n, { adjust: null });
      else if (JSON.stringify(o.adjust ?? null) !== JSON.stringify(clean ?? null)) {
        const { adjust: _a, ...rest } = n;
        n = (clean ? { ...rest, adjust: clean } : rest) as Painted;
      }
    }
    for (const part of ["fill", "stroke"] as const) {
      const id = o.styles[part];
      if (id === undefined) continue;
      const paint = paintOfLink(id, (x) => byId.get(x));
      if (paint === undefined) n = withStyleLinks(n, { [part]: null });
      else n = paintedWithRaw(n, { [part]: paint }) as Painted;
    }
    if (o.styles["pen"] !== undefined && n.kind === "stroke") {
      const s = byId.get(o.styles["pen"]);
      n = s?.kind === "pen" ? withPen(n, s.data as PenStyle) : withStyleLinks(n, { pen: null });
    }
    if (looks(n) !== looks(o)) out.push(n);
  }
  return out;
}
