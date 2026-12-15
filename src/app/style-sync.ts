import type { DocumentStore } from "../doc/document-store";
import type { CanvasObject, ImageObject } from "../doc/model";
import { cleanAdjust } from "../doc/adjust";
import type { Adjust } from "../doc/adjust";
import type { Gradient, Paint } from "../doc/paint";
import { isGradient } from "../doc/paint";
import { isTexture, type TexturePaint } from "../doc/texture";
import { isContainer } from "../doc/containers";
import { linkTo, withStyleLinks } from "../doc/style-links";
import type { PaletteData, PenStyle, StyleItem } from "../assets/styles";
import { paintedWithRaw } from "./actions";
import { withPen } from "../doc/pen-edit";

type Painted = Extract<CanvasObject, { kind: "path" | "text" | "stroke" | "image" }>;

type StyleOf = (id: string) => StyleItem | undefined;
/** A style's value in a mode: its own there, else as it is. */
export const inMode = (s: StyleItem, mode: string | undefined): unknown => (mode !== undefined && s.modes && mode in s.modes ? s.modes[mode] : s.data);

/** The paint a link gives in a mode: a saved colour, a gradient, or a colour of a palette; undefined: it names none (any more). */
export function paintOfLink(link: string, style: StyleOf, mode?: string): Paint | undefined {
  const { style: id, colour } = linkTo(link), s = style(id);
  if (s?.kind === "palette") {
    const at = (d: unknown): string | undefined => (d as PaletteData).colours.find((c) => c.id !== undefined && c.id === colour)?.c;
    return at(inMode(s, mode)) ?? at(s.data);
  }
  return s && (s.kind === "colour" || s.kind === "gradient") ? (inMode(s, mode) as Paint) : undefined;
}

/** A paint with the saved colours inside it as they are now: a gradient's stops, an objects fill's background and colours. A colour that is gone is followed no more. */
export function withColours<T extends Paint | null>(p: T, style: StyleOf, mode?: string): T {
  const now = (link: string): string | undefined => { const c = paintOfLink(link, style, mode); return typeof c === "string" ? c : undefined; };
  if (isGradient(p as Paint)) {
    const g = p as Gradient;
    if (!g.stops.some((s) => s.link)) return p;
    return { ...g, stops: g.stops.map((s) => { if (!s.link) return s; const c = now(s.link), { link: _l, ...bare } = s; return c ? { ...s, c } : bare; }) } as Paint as T;
  }
  if (!isTexture(p) || !p.links) return p;
  const colours = { ...(p.links.colours ?? {}) }, list = [...(p.vary?.colours ?? [])], ground = p.links.background && now(p.links.background);
  for (const [i, link] of Object.entries(colours)) { const c = now(link); if (c && list[Number(i)]) list[Number(i)] = c.slice(0, 7); else delete colours[i]; }
  const links = { ...(ground ? { background: p.links.background! } : {}), ...(Object.keys(colours).length ? { colours } : {}) }, { links: _l, ...bare } = p as TexturePaint;
  return { ...bare, ...(ground ? { background: ground.slice(0, 7) } : {}), ...(p.vary && list.length ? { vary: { ...p.vary, colours: list } } : {}), ...(Object.keys(links).length ? { links } : {}) } as Paint as T;
}

/** Colours inside a paint given as saved styles ({ style, index? } in the place of a colour), as colours with their links; a sentence when one is none. */
export function coloursGiven(p: Readonly<Record<string, unknown>>, link: (v: unknown) => { c: string; link: string } | string | null): Record<string, unknown> | string {
  const out: Record<string, unknown> = { ...p };
  let wrong = "";
  const take = (v: unknown): { c: string; link: string } | null => { const r = link(v); if (typeof r === "string") wrong = r; return typeof r === "string" ? null : r; };
  if (Array.isArray(p["stops"])) out["stops"] = (p["stops"] as Array<Record<string, unknown> | null>).map((s) => { const r = s && take(s["c"]); return r ? { ...s, c: r.c, link: r.link } : s; });
  const links: { background?: string; colours?: Record<string, string> } = {}, ground = take(p["background"]), vary = p["vary"] as Record<string, unknown> | undefined;
  if (ground) (out["background"] = ground.c.slice(0, 7)), (links.background = ground.link);
  if (vary && Array.isArray(vary["colours"])) out["vary"] = { ...vary, colours: (vary["colours"] as unknown[]).map((v, i) => { const r = take(v); if (r) (links.colours ??= {})[i] = r.link; return r ? r.c.slice(0, 7) : v; }) };
  if (links.background || links.colours) out["links"] = links;
  return wrong || out;
}

/** The mode an item's styles are in: the nearest sheet it is on that has one (a sheet's own for itself). */
export function modeOf(get: (id: string) => CanvasObject | undefined, o: CanvasObject): string | undefined {
  for (let x: CanvasObject | undefined = o, n = 0; x && n < 64; x = x.parent === undefined ? undefined : get(x.parent), n++) if (isContainer(x) && x.container.mode !== undefined) return x.container.mode;
  return undefined;
}

/** A link by name, as the person and an agent read it: "Night/Sky", or "Autumn: Rust" for a colour of a palette; null: the style is gone. */
export function nameOfLink(link: string, style: (id: string) => StyleItem | undefined): { id: string; name: string; kind: string; colour?: string } | null {
  const { style: id, colour } = linkTo(link), s = style(id);
  if (!s) return null;
  const c = s.kind === "palette" ? (s.data as PaletteData).colours.find((x) => x.id === colour) : undefined;
  return { id, kind: s.kind, name: c ? `${s.name}: ${c.name ?? c.c.toUpperCase()}` : s.name, ...(c ? { colour: c.c } : {}) };
}

/** Whether a paint of it has saved colours inside. */
const inside = (p: Paint | null | undefined): boolean => (isTexture(p) ? !!p.links : !!p && isGradient(p) && p.stops.some((s) => s.link));
const hasColours = (o: CanvasObject): boolean => (o.kind === "path" ? inside(o.fill) || inside(o.stroke) : o.kind === "text" ? inside(o.gradient) : o.kind === "image" ? inside(o.stroke) : false);
/** What a paint edit can change on an object, as text (the position holds exact numbers that JSON cannot write). */
const looks = (o: Painted): string => JSON.stringify([o.adjust, o.styles, "fill" in o ? o.fill : 0, "stroke" in o ? o.stroke : 0, "color" in o ? o.color : 0, "gradient" in o ? o.gradient : 0, "outline" in o ? o.outline : 0, "pen" in o ? o.pen : 0, o.kind === "stroke" ? o.width : 0]);

/**
 * The objects whose paint no longer matches the saved style they follow (ADR 0157), with the paint of the style put on them. A style that
 * is gone (deleted) leaves its objects as they are and unlinks them.
 */
export function linkedUpdates(doc: Pick<DocumentStore, "all">, styles: readonly StyleItem[], /** An item by its id, for the sheets they are on (default: among these). */ get?: (id: string) => CanvasObject | undefined): CanvasObject[] {
  const byId = new Map(styles.map((s) => [s.id, s])), style: StyleOf = (x) => byId.get(x), modal = styles.some((s) => s.modes);
  const there = get ?? ((): ((id: string) => CanvasObject | undefined) => { const m = modal ? new Map([...doc.all()].map((o) => [o.id, o])) : null; return (id) => m?.get(id); })();
  const out: CanvasObject[] = [];
  for (const o of doc.all()) {
    if ((!o.styles && !hasColours(o)) || (o.kind !== "path" && o.kind !== "text" && o.kind !== "stroke" && o.kind !== "image")) continue;
    let n: Painted = o;
    const mode = modal ? modeOf(there, o) : undefined, links = o.styles ?? {};
    if (links["adjust"] !== undefined) {
      // an object that follows a saved adjustment
      const style = byId.get(links["adjust"]);
      const clean = style?.kind === "adjustment" ? cleanAdjust(inMode(style, mode) as Adjust) : undefined;
      if (!style || style.kind !== "adjustment") n = withStyleLinks(n, { adjust: null });
      else if (JSON.stringify(o.adjust ?? null) !== JSON.stringify(clean ?? null)) {
        const { adjust: _a, ...rest } = n;
        n = (clean ? { ...rest, adjust: clean } : rest) as Painted;
      }
    }
    for (const part of ["fill", "stroke"] as const) {
      const id = links[part];
      if (id === undefined) continue;
      const paint = paintOfLink(id, style, mode);
      if (paint === undefined) n = withStyleLinks(n, { [part]: null });
      else n = paintedWithRaw(n, { [part]: paint }) as Painted;
    }
    if (links["pen"] !== undefined && n.kind === "stroke") {
      const s = byId.get(links["pen"]);
      n = s?.kind === "pen" ? withPen(n, inMode(s, mode) as PenStyle) : withStyleLinks(n, { pen: null });
    }
    // (the saved colours inside a gradient or an objects fill, its own or one a style gave it)
    if (n.kind === "path") n = { ...n, fill: withColours(n.fill, style, mode), stroke: withColours(n.stroke, style, mode) };
    else if (n.kind === "text" && n.gradient) n = { ...n, gradient: withColours(n.gradient, style, mode) };
    else if (n.kind === "image" && n.stroke) n = { ...n, stroke: withColours(n.stroke, style, mode) };
    if (looks(n) !== looks(o)) out.push(n);
  }
  return out;
}
