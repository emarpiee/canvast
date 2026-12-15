import type { StyleItem, StyleLibrary } from "../assets/styles";
import { kindById } from "../assets/styles";
import type { Command, Options, OptionSpec, Result } from "../commands/types";
import { REASON } from "../commands/types";
import type { DocumentStore } from "../doc/document-store";
import type { CanvasObject } from "../doc/model";
import type { Paint } from "../doc/paint";
import { plural } from "../doc/plural";
import { linkTo, withStyleLinks, type StylePart } from "../doc/style-links";
import type { EditorState } from "./editor-state";
import { linkedUpdates, nameOfLink, paintOfLink } from "./style-sync";

/**
 * Saved styles by what follows them (ADR 0157, ADR 0205): the list with where each is used, the items that follow one, taking items off
 * their styles, two styles made one. They work on any canvas, as drawing does; what they keep belongs to the whole workspace.
 */
export interface StyleHost {
  readonly styles: StyleLibrary;
  /** How many items follow each style, on every canvas. */
  uses(): Promise<ReadonlyMap<string, StyleUse>>;
  /** The canvas in use. */
  parts(): { doc: DocumentStore; editor: EditorState };
  onCanvas(): boolean;
  readOnly(): boolean;
}
export interface StyleUse { readonly items: number; readonly canvases: number }

/** "9 items on 2 canvases". */
export const useSaid = (u: StyleUse | undefined): string => (u?.items ? `${plural(u.items, "item")}${u.canvases > 1 ? ` on ${u.canvases} canvases` : ""}` : "Not used");

/** The items of a canvas that follow a style (any colour of it, when it is a palette). */
export const followersOf = (doc: DocumentStore, style: string): CanvasObject[] => [...doc.all()].filter((o) => Object.values(o.styles ?? {}).some((l) => linkTo(l).style === style));

/** What an item follows, by name, as `read.item` gives it. */
export function stylesTold(o: CanvasObject, styles: StyleLibrary): { styles?: Record<string, unknown> } {
  const own = Object.entries(o.styles ?? {}).flatMap(([part, link]) => { const n = nameOfLink(link, (id) => styles.items.find((s) => s.id === id)); return n ? [[part, n] as const] : []; });
  return own.length ? { styles: Object.fromEntries(own) } : {};
}

/** A paint given as a saved style ({ style, index? }): the paint, and the link to it; a sentence when it is none; null when it was not given so. */
export async function stylePaint(v: unknown, styles: StyleLibrary): Promise<{ paint: Paint; link: string } | string | null> {
  if (!v || typeof v !== "object" || typeof (v as { style?: unknown }).style !== "string") return null;
  const { style: id, index } = v as { style: string; index?: unknown };
  const item = styles.items.find((s) => s.id === linkTo(id).style);
  if (!item) return `There is no saved style "${id}" (read.styles lists them).`;
  if (item.kind === "palette" && !linkTo(id).colour) {
    const c = typeof index === "number" ? await styles.colourOf(item.id, index) : null;
    return c ? { paint: c.c, link: c.link } : `"${item.name}" is a palette: say which colour of it, "index" from 0.`;
  }
  const paint = paintOfLink(id, (x) => styles.items.find((s) => s.id === x));
  return paint === undefined ? `"${item.name}" is not a colour or a gradient.` : { paint, link: id };
}

/** The kinds whose value is short enough to read in a list. */
const READ_WHOLE = new Set(["colour", "gradient", "palette", "ratio", "text", "pen"]);

export function styleCommands(h: StyleHost): Command[] {
  const fail = (error: string): Result => ({ ok: false, error });
  const STYLE: OptionSpec = { name: "style", type: "id", doc: "the saved style (read.styles)", required: true };
  const canvas = (): string | null => (h.onCanvas() ? null : REASON.notOnCanvas);
  const find = (o: Options, k = "style"): StyleItem | undefined => h.styles.items.find((s) => s.id === o[k]);
  const none = (o: Options, k = "style"): Result => fail(`There is no saved style "${String(o[k])}" (read.styles lists them).`);
  return [
    { id: "read.styles", group: "Read", kind: "styles", title: "List saved styles", hint: "Their ids, values and where they are used", risk: "read", unlisted: true, why: () => null, words: "colours gradients palettes looks swatches themes",
      options: [{ name: "kind", type: "text", doc: "one kind only (colour, gradient, palette, text, adjustment, pattern…)" }, { name: "filter", type: "text", doc: "part of a name; a folder is the part before a /" }],
      exec: async (o) => {
        const uses = await h.uses(), q = String(o["filter"] ?? "").trim().toLowerCase();
        const list = h.styles.items.filter((s) => (!o["kind"] || s.kind === o["kind"]) && (!q || s.name.toLowerCase().includes(q)));
        return { ok: true, value: { styles: list.map((s) => ({ id: s.id, kind: s.kind, name: s.name, ...(READ_WHOLE.has(s.kind) ? { value: s.data } : { summary: kindById(s.kind)?.summary(s.data) }), items: uses.get(s.id)?.items ?? 0, canvases: uses.get(s.id)?.canvases ?? 0 })), total: list.length },
          note: "Styles belong to the whole workspace, not to one canvas: changing one changes every item that follows it, on every canvas. Colours, gradients, palette colours, adjustments and pens are followed; the other kinds give their look once." };
      } },
    { id: "style.select", group: "Styles", kind: "styles", title: "Select its items", hint: "All on this canvas that follow the style", risk: "edit", why: canvas, options: [STYLE],
      exec: (o) => {
        const { doc, editor } = h.parts(), item = find(o);
        if (!item) return none(o);
        const ids = followersOf(doc, item.id).filter((x) => !x.hidden && !x.locked).map((x) => x.id);
        if (!ids.length) return fail(`Nothing on this canvas follows "${item.name}".`);
        editor.select(ids);
        return { ok: true, value: { ids } };
      } },
    { id: "style.detach", group: "Styles", kind: "selection", title: "Detach from style", hint: "The look stays, and follows it no more", risk: "edit", why: canvas,
      options: [{ name: "part", type: "choice", doc: "fill, stroke (the outline), adjust or pen; every one by default", choices: ["fill", "stroke", "adjust", "pen"] }],
      exec: (o) => {
        const { doc, editor } = h.parts();
        if (editor.blockEdit()) return fail("The canvas cannot be changed now.");
        const parts = (o["part"] ? [o["part"]] : ["fill", "stroke", "adjust", "pen"]) as StylePart[];
        const next = [...editor.selection].map((id) => doc.get(id)).filter((x): x is CanvasObject => !!x?.styles && !x.locked && parts.some((p) => x.styles![p])).map((x) => withStyleLinks(x, Object.fromEntries(parts.map((p) => [p, null]))));
        if (!next.length) return fail(editor.selection.size ? "None of them follows a saved style." : REASON.noSelection);
        doc.commit(doc.transaction("Detach from style", next));
        editor.changed();
        return { ok: true, changed: next.map((x) => x.id) };
      } },
    { id: "style.merge", group: "Styles", kind: "styles", title: "Merge two styles", hint: "What followed one follows the other", risk: "confirm", why: () => (h.readOnly() ? REASON.readOnly : null),
      options: [{ ...STYLE, doc: "the style that stays" }, { name: "from", type: "id", doc: "the one that goes: of the same kind; what follows it on every canvas follows the other from then on", required: true }],
      exec: async (o) => {
        const to = find(o), from = find(o, "from");
        if (!to || !from) return none(o, to ? "from" : "style");
        if (to.id === from.id || to.kind !== from.kind || from.kind === "palette") return fail("Merge two different styles of one kind (palettes cannot be merged).");
        return (await h.styles.merge(from.id, to.id)) ? { ok: true, note: `“${from.name}” is now “${to.name}”.` } : fail("They could not be merged.");
      } },
  ];
}

/** Items that follow a style merged into another follow that one, with its look; `styles` as they are after. */
export const followMerged = (doc: DocumentStore, styles: StyleLibrary): CanvasObject[] => {
  const moved = new Map<string, CanvasObject>();
  for (const o of doc.all()) {
    const next = Object.fromEntries(Object.entries(o.styles ?? {}).flatMap(([part, link]) => { const to = styles.mergedInto(link); return to ? [[part, to]] : []; }));
    if (Object.keys(next).length) moved.set(o.id, withStyleLinks(o, next));
  }
  const out = new Map(moved);
  for (const o of linkedUpdates({ all: () => [...doc.all()].map((x) => moved.get(x.id) ?? x).values() }, styles.items)) out.set(o.id, o);
  return [...out.values()];
};
