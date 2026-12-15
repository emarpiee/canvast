import type { StyleItem, StyleLibrary } from "../assets/styles";
import { kindById } from "../assets/styles";
import type { Command, Options, OptionSpec, Result } from "../commands/types";
import { REASON } from "../commands/types";
import type { DocumentStore } from "../doc/document-store";
import type { CanvasObject } from "../doc/model";
import type { Paint } from "../doc/paint";
import { plural } from "../doc/plural";
import { linkTo, linksOf, withStyleLinks, type StylePart } from "../doc/style-links";
import type { EditorState } from "./editor-state";
import { coloursGiven, linkedUpdates, nameOfLink, paintOfLink } from "./style-sync";
import { isContainer, withDescendants } from "../doc/containers";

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
export const followersOf = (doc: DocumentStore, style: string): CanvasObject[] => [...doc.all()].filter((o) => linksOf(o).some((l) => linkTo(l).style === style));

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

/** A paint as a caller gives it, with saved styles in the place of any colour in it ({ style, index? }): those as colours that follow them; a sentence when one is none. The same paint when there is none. */
export async function withStyles(v: unknown, styles: StyleLibrary): Promise<unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  const found: unknown[] = [], p = v as Record<string, unknown>;
  for (const s of Array.isArray(p["stops"]) ? (p["stops"] as Array<Record<string, unknown> | null>) : []) found.push(s?.["c"]);
  found.push(p["background"], ...(Array.isArray((p["vary"] as Record<string, unknown> | undefined)?.["colours"]) ? ((p["vary"] as Record<string, unknown>)["colours"] as unknown[]) : []));
  const asked = found.filter((c) => c && typeof c === "object");
  if (!asked.length) return v;
  const got = new Map<unknown, { c: string; link: string } | string>();
  for (const c of asked) {
    const r = await stylePaint(c, styles);
    got.set(c, !r ? "A colour is #rrggbb or a saved colour, { style }." : typeof r === "string" ? r : typeof r.paint === "string" ? { c: r.paint, link: r.link } : "A gradient cannot be one colour of a paint: name a saved colour.");
  }
  return coloursGiven(p, (c) => got.get(c) ?? null);
}

/**
 * What a change puts on the canvas, in the mode of the sheet it comes to be on, and what is on a sheet that changes its mode: their styles
 * as they are there. Nothing to do while no style has a mode.
 */
export function followModes(doc: DocumentStore, next: readonly CanvasObject[], styles: StyleLibrary): readonly CanvasObject[] {
  if (!next.length || !styles.items.some((s) => s.modes)) return next;
  const after = new Map(next.map((o) => [o.id, o])), get = (id: string): CanvasObject | undefined => after.get(id) ?? doc.get(id);
  const sheets = next.filter((o) => isContainer(o) && o.container.mode !== (doc.get(o.id) as typeof o | undefined)?.container?.mode).map((o) => o.id);
  const moved = next.filter((o) => linksOf(o).length && (o.parent !== doc.get(o.id)?.parent || linksOf(o).join() !== linksOf(doc.get(o.id) ?? {}).join())).map((o) => o.id);
  if (!sheets.length && !moved.length) return next;
  const all = [...new Set([...doc.all()].map((o) => o.id).concat([...after.keys()]))].map((id) => get(id)!), ids = new Set([...moved, ...(sheets.length ? withDescendants(all, sheets) : [])]);
  for (const o of linkedUpdates({ all: () => all.filter((x) => ids.has(x.id)).values() }, styles.items, get)) after.set(o.id, o);
  return [...after.values()];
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
        return { ok: true, value: { styles: list.map((s) => ({ id: s.id, kind: s.kind, name: s.name, ...(READ_WHOLE.has(s.kind) ? { value: s.data, ...(s.modes ? { modes: s.modes } : {}) } : { summary: kindById(s.kind)?.summary(s.data) }), items: uses.get(s.id)?.items ?? 0, canvases: uses.get(s.id)?.canvases ?? 0 })), total: list.length },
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
    { id: "style.setMode", group: "Styles", kind: "styles", title: "Set a mode", hint: "What a style is in a mode, such as Night", risk: "edit", why: () => (h.readOnly() ? REASON.readOnly : null),
      options: [STYLE, { name: "mode", type: "text", doc: "the mode's name (Day, Night…): one set of values across your styles", required: true }, { name: "value", type: "json", doc: "what the style is there, as style.set takes it; null: as it is without a mode", required: true }],
      exec: async (o) => {
        const item = find(o);
        if (!item) return none(o);
        return (await h.styles.setMode(item.id, String(o["mode"]), o["value"])) ? { ok: true, value: { modes: h.styles.modes() }, note: "A sheet shows its styles in a mode with sheet.setMode." } : fail(`That is not a value for a ${item.kind} style, or the mode has no name.`);
      } },
    { id: "sheet.setMode", group: "Styles", kind: "selection", title: "Set sheet mode", hint: "What is on it shows its styles in that mode", risk: "edit", why: canvas,
      options: [{ name: "mode", type: "text", doc: "a mode styles have values for (read.styles); none or left out: as the styles are" }],
      exec: (o) => {
        const { doc, editor } = h.parts(), mode = String(o["mode"] ?? "").trim();
        if (editor.blockEdit()) return fail("The canvas cannot be changed now.");
        if (mode && mode.toLowerCase() !== "none" && !h.styles.modes().includes(mode)) return fail(`No saved style has a value for "${mode}": ${h.styles.modes().length ? `there is ${h.styles.modes().join(", ")}` : "style.setMode gives one"}.`);
        const sheets = [...editor.selection].map((id) => doc.get(id)).filter((x): x is CanvasObject & { kind: "path" } => isContainer(x) && !x.locked);
        if (!sheets.length) return fail("Select a sheet.");
        const put = sheets.map((s) => { const { mode: _m, ...rest } = s.container!; return { ...s, container: mode && mode.toLowerCase() !== "none" ? { ...rest, mode } : rest }; });
        doc.commit(doc.transaction("Set the sheet's mode", put));
        editor.changed();
        return { ok: true, changed: put.map((x) => x.id) };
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
  for (const o of linkedUpdates({ all: () => [...doc.all()].map((x) => moved.get(x.id) ?? x).values() }, styles.items, (id) => moved.get(id) ?? doc.get(id))) out.set(o.id, o);
  return [...out.values()];
};
