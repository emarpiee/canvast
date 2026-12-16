import type { BalloonLook } from "../doc/balloon-geometry";
import type { ComicStyle } from "../doc/comic";
import { copyPlainText } from "../app/system-clipboard";
import { cleanName, freeNameIn } from "../doc/file-names";
import type { Adjust } from "../doc/adjust";
import type { SheetLayout } from "../doc/model";
import { plural } from "../doc/plural";
import type { EditorState } from "../app/editor-state";
import type { StyleItem, StyleLibrary, PaletteData, PatternData, PenStyle } from "../assets/styles";
import { styleThumbSvg } from "./pattern-thumb";
import { PEN_STYLE_KIND, STYLE_KINDS, gradientCss } from "../assets/styles";
import { type StyleUse, followersOf, useSaid } from "../app/style-commands";
import type { TextLook } from "../text/text-style";
import { parseGgr, serializeGgr } from "../assets/ggr";
import { MAX_PALETTE, parseGpl, serializeGpl } from "../assets/gpl";
import { parseAse, serializeAse } from "../assets/ase";
import { parseAco, serializeAco } from "../assets/aco";
import type { PaletteColour } from "../assets/gpl";
import { harmonies, onLongPress, parseHex, rgbToHex } from "../colour-picker/index";
import type { Harmony } from "../colour-picker/colour";
import { cssOfPaint, parseCssPaint } from "../app/css-paint";
import type { Gradient, Paint } from "../doc/paint";
import { writeZip } from "../storage/zip";
import { openColourPopover, openGradientPopover } from "./colour-popover";
import { chooseDialog, confirmDialog, promptDialog } from "./confirm";
import { saveFile } from "./file-actions";
import { esc } from "./format";
import { ICONS } from "./icons";
import { panelHtml } from "./panel";
import { moreButton, openMoreMenu } from "./more-menu";
import type { MenuItem } from "./more-menu";
import { keepStage, partsInUse } from "../canvas/focus";
import { commands, pressCommand, runCommand } from "../commands/registry";
import type { Command, Options, OptionSpec, Result, Risk, RunContext } from "../commands/types";

/**
 * Floating Styles panel (ADR 0120, 0122): everything the person saves to use again, in one place. One folding section per kind, a search box,
 * and a card per style: an adjustment says what it does, a gradient shows its bar, a colour its swatch, a palette its row of colours (open it
 * to use a single colour, or edit it: change a colour, name it, add or remove). Pick items on the canvas, then press a card to apply it; a
 * style that fits shapes asks whether it is for the fill or the outline when several are picked. Gradients are read and written as GIMP
 * `.ggr` files and palettes as `.gpl` (several at once: a ZIP). A kind is listed only when the app can apply it, so a new kind is one entry
 * in `STYLE_KINDS` and one handler here. Hidden by default, like the other panels.
 */
export interface StylesDeps {
  /** Whether the selection can take an adjustment, and applying one. */
  adjustment: { can(): boolean; apply(item: StyleItem): void; /** The adjustments of the first picked picture (null: none picked). */ current(): Adjust | null };
  paint: {
    /** How many shapes are picked that a colour or gradient can go on. */
    count(): number;
    /** Put a colour or gradient on them: on `target` (the person's choice in the panel); with `ask`, and several shapes picked, the app asks which part first. */
    /** `styleId`: the saved colour or gradient it comes from; what is painted then follows it when it changes (ADR 0157). */
    apply(paint: Paint, label: string, target: "fill" | "stroke" | "both", ask: boolean, styleId?: string): void;
  };
  /** Pictures take a gradient as a gradient map: how many are picked, and putting one on them. */
  map: { count(): number; apply(stops: Gradient["stops"], label: string): void };
  /** Text styles: how many texts are picked (or are being edited), the look of the first one, and putting a saved look on them. */
  text: { count(): number; current(): TextLook | null; apply(look: TextLook, label: string): void };
  /** Pattern styles: putting one into the Pattern panel (and making it on what is picked). */
  balloon: { can(): boolean; apply(look: BalloonLook): void };
  /** Saved pens: given to the selected strokes, which follow it, or to the Pen tool; `current`: the tool's, or the first selected stroke's. */
  /** Draw with it. */
  brush(item: StyleItem): void;
  pen: { can(): boolean; current(): PenStyle | null; apply(item: StyleItem): void };
  /** Comic page styles (ADR 0206): a comic page selected to lay out. */
  comic: { can(): boolean; apply(style: ComicStyle): void };
  /** Layout styles: given to the one picked sheet. */
  layout: { can(): boolean; apply(data: SheetLayout, name: string): void };
  /** 3D line styles: given to the 3D view in front. */
  lines3d: { can(): boolean; apply(data: unknown, name: string): void };
  /** Custom ratios: given to the one selected sheet or shape; `current` is its ratio (null: none selected); `ask` asks for a ratio or a size in px. */
  ratio: { say(text: string): void; current(): number | null; apply(ratio: number, label: string): void; ask(title: string, value: number | null): Promise<number | null> };
  pattern: { apply(data: PatternData, label: string): void; /** What the Pattern panel holds now (to update a style from it). */ current(): PatternData };
  /** The solid colours of the picked shapes, and the main colours of the one picked picture (null: none is picked). */
  selectionColours(): string[];
  picturePalette(): Promise<string[] | null>;
  notify(text: string): void;
  /** How many items follow each style, and on how many canvases. */
  uses(): Promise<ReadonlyMap<string, StyleUse>>;
  /** Whether an agent's change of this style is asked about first. */
  agentAsks(style: string, agent: string): Promise<boolean>;
}

const MAX_NAME = 40;
const slug = (s: string, fallback: string): string => cleanName(s, "clean", fallback).slice(0, 60);
const dataOf = <T>(item: StyleItem): T => item.data as T;
const hueLightness = (hex: string): [number, number] => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, (max + min) / 2];
};

export function mountStylesPanel(host: HTMLElement, editor: EditorState, styles: StyleLibrary, deps: StylesDeps): void {
  const panel = document.createElement("aside");
  panel.className = "layers-panel styles-panel";
  panel.setAttribute("aria-label", "Styles");
  panel.dataset["testid"] = "styles-panel";
  host.appendChild(panel);
  let filter = "";
  let scheduled = false;
  /** The tab shown (a kind), and which part of a shape a colour or gradient goes on. */
  let tab = "adjustment";
  let target: "fill" | "stroke" | "both" = "fill";
  const folded = new Set<string>();
  /** The mode whose values are shown and changed here; null: the styles as they are. */
  let modeNow: string | null = null;
  /** One just named, which no style has a value in yet. */
  let modeNew: string | null = null;
  /** The style being renamed. */
  let renaming: string | null = null;
  /** Palettes opened to show their colours, and the one being edited. */
  const opened = new Set<string>();
  let editing: string | null = null;
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.multiple = true;
  fileInput.accept = ".ggr,.gpl,.ase,.aco";
  fileInput.hidden = true;
  fileInput.dataset["testid"] = "styles-import";
  panel.appendChild(fileInput);

  const canApply = (kind: string): boolean => (kind === "export" ? true : kind === "ratio" ? deps.ratio.current() !== null : kind === "pattern" || kind === "brush" ? true : kind === "pen" ? deps.pen.can() : kind === "balloon" ? deps.balloon.can() : kind === "comic" ? deps.comic.can() : kind === "lines3d" ? deps.lines3d.can() : kind === "layout" ? deps.layout.can() : kind === "adjustment" ? deps.adjustment.can() : kind === "text" ? deps.text.count() > 0 : deps.paint.count() > 0 || (kind === "gradient" && deps.map.count() > 0));
  const kindsShown = STYLE_KINDS;

  /** The small pictures of pattern styles, made once for each (the data of a style does not change; an update gets a new key). */
  const thumbs = new Map<string, string>();
  const patternThumb = (item: StyleItem): string => {
    const d = item.data as PatternData;
    const key = `${item.id}|${d.id}|${d.seed}|${JSON.stringify(d.v)}`;
    let t = thumbs.get(key);
    if (t === undefined) {
      t = styleThumbSvg(d.id, d.v, d.seed);
      thumbs.set(key, t);
    }
    return t;
  };

  /** A style as the panel shows it: in the mode being edited. */
  const asShown = (s: StyleItem): StyleItem => (modeNow === null || !s.modes || !(modeNow in s.modes) ? s : { ...s, data: s.modes[modeNow] });
  /** The kinds whose items follow them when they change. */
  const LINKED = new Set(["colour", "gradient", "palette", "adjustment", "pen"]);
  /** How many items follow each, as last counted (the canvases not open are read for it, so not at every frame). */
  let used: ReadonlyMap<string, StyleUse> = new Map();
  let counting: ReturnType<typeof setTimeout> | null = null;
  const count = (): void => {
    counting ??= setTimeout(() => void deps.uses().then((u) => {
      counting = null;
      const told = (m: ReadonlyMap<string, StyleUse>): string => JSON.stringify([...m]);
      if (told(u) !== told(used)) (used = u), schedule();
    }), 400);
  };
  /** The name in its folder ("Night/Sky" is Sky in Night). */
  const ownName = (item: StyleItem): string => item.name.slice(item.name.lastIndexOf("/") + 1).trim() || item.name;
  const folderOf = (item: StyleItem): string => item.name.slice(0, Math.max(0, item.name.lastIndexOf("/"))).trim();
  const card = (item: StyleItem, can: boolean): string => {
    const kd = kindsShown.find((x) => x.id === item.kind)!, u = used.get(item.id);
    const k = { ...kd, summary: (d: unknown) => `${kd.summary(d)}${u?.items ? ` · ${useSaid(u)}` : ""}` };
    const look = k.look?.(item.data);
    const title = can ? `Apply ${item.name} to the selection` : "Select objects it applies to first";
    const body =
      item.kind === "gradient"
        ? `<span class="style-card-name" title="${esc(item.name)}">${esc(ownName(item))}</span><span class="style-bar" style="background-image:${esc(look?.bar ?? "")}"></span><span class="style-card-sum">${esc(k.summary(item.data))}</span>`
        : item.kind === "colour"
          ? `<span class="style-card-line"><span class="style-swatch" style="background:${esc(String(item.data))}"></span><span class="style-card-name" title="${esc(item.name)}">${esc(ownName(item))}</span></span><span class="style-card-sum">${esc(k.summary(item.data))}</span>`
          : item.kind === "palette"
            ? `<span class="style-card-name" title="${esc(item.name)}">${esc(ownName(item))}</span><span class="style-strip">${(look?.swatches ?? []).slice(0, 24).map((c) => `<span style="background:${esc(c)}"></span>`).join("")}</span><span class="style-card-sum">${esc(k.summary(item.data))}</span>`
            : item.kind === "pattern"
              ? `<span class="style-card-name" title="${esc(item.name)}">${esc(ownName(item))}</span><span class="style-pattern" aria-hidden="true">${patternThumb(item)}</span><span class="style-card-sum">${esc(k.summary(item.data))}</span>`
              : `<span class="style-card-name" title="${esc(item.name)}">${esc(ownName(item))}</span><span class="style-card-sum">${esc(k.summary(item.data))}</span>`;
    if (renaming === item.id) return `<li><input class="style-rename" data-rename="${esc(item.id)}" value="${esc(item.name)}" maxlength="60" aria-label="New name for ${esc(item.name)}"></li>`;
    const more = moreButton(`More actions for style ${item.name}`, `data-more="${esc(item.id)}"`);
    if (item.kind === "palette") {
      const pal = dataOf<PaletteData>(item);
      const isOpen = opened.has(item.id) || editing === item.id;
      return `<li class="style-palette${isOpen ? " is-open" : ""}" data-copyable><button type="button" class="style-card" data-toggle="${esc(item.id)}" aria-expanded="${isOpen}" title="Show the colours">${body}</button>${more}${isOpen ? (editing === item.id ? paletteEditor(item, pal) : paletteGrid(pal, can)) : ""}</li>`;
    }
    return `<li${item.kind === "colour" || item.kind === "gradient" ? " data-copyable" : ""}><button type="button" class="style-card" data-style="${esc(item.id)}" title="${esc(title)}"${can ? "" : " disabled"}>${body}</button>${more}</li>`;
  };

  const paletteGrid = (pal: PaletteData, can: boolean): string =>
    `<div class="palette-grid" role="group" aria-label="Colours of the palette">${pal.colours.map((c, i) => `<button type="button" class="palette-chip" data-chip="${i}" style="background:${esc(c.c)}" title="${esc(c.name ? `${c.name} ${c.c.toUpperCase()}` : c.c.toUpperCase())}${can ? "" : " (select shapes first)"}" aria-label="${esc(c.name || c.c.toUpperCase())}"${can ? "" : " disabled"}></button>`).join("")}</div>`;

  const paletteEditor = (item: StyleItem, pal: PaletteData): string =>
    `<div class="palette-edit" data-testid="palette-editor">${pal.colours
      .map((c, i) => `<div class="pal-row"><button type="button" class="pal-swatch" data-edit-colour="${i}" style="background:${esc(c.c)}" title="Change this colour" aria-label="Change the colour ${esc(c.name || c.c.toUpperCase())}"></button><input class="pal-name" data-colour-name="${i}" value="${esc(c.name ?? "")}" placeholder="${esc(c.c.toUpperCase())}" maxlength="${MAX_NAME}" aria-label="Name of colour ${i + 1}"><button type="button" class="layer-btn" data-remove-colour="${i}" aria-label="Remove ${esc(c.name || c.c.toUpperCase())}" title="Remove"${pal.colours.length < 2 ? " disabled" : ""}>${ICONS.x}</button></div>`)
      .join("")}<div class="pal-actions"><button type="button" class="pal-add" data-add-colour="${esc(item.id)}"${pal.colours.length >= MAX_PALETTE ? " disabled" : ""}>Add colour</button><button type="button" class="pal-done" data-done>Done</button></div></div>`;

  const TAB_ICON: Record<string, string> = { adjustment: ICONS.slidersHorizontal, gradient: ICONS.blend, colour: ICONS.droplet, palette: ICONS.palette, text: ICONS.textStyle, pen: ICONS.penTaper, brush: ICONS.ownBrush, pattern: ICONS.mountainSnow, balloon: ICONS.speechBalloon, comic: ICONS.comicPanel, lines3d: ICONS.draftingCompass, layout: ICONS.layoutStyles, ratio: ICONS.proportions, export: ICONS.fileCog, exportname: ICONS.fileSignature };
  /** The short line under each kind in the list of kinds. */
  const KIND_HINT: Record<string, string> = { adjustment: "From the Adjust panel", gradient: "Blends of colours", colour: "Single colours", palette: "Sets of colours", text: "Size, spacing, colour", brush: "Your own items along a line", pen: "A pen, its size and look", pattern: "A generator and its seed", balloon: "Speech balloon looks", comic: "Pages of comic panels", lines3d: "Line art of 3D views", layout: "Auto layouts of sheets", ratio: "Shapes of sheets and shapes", export: "Choices of Export…", exportname: "File names for Export…" };
  const GUIDE: Record<string, string> = {
    adjustment: "Save an adjustment from the Adjust panel of a picture, then click it here to give other pictures the same look.",
    gradient: "A gradient is a blend of colours. Save one from the fill or outline picker, make a new one here, or import a GIMP .ggr file.",
    colour: "Keep the colours you use. Add one here, or save one from any colour picker.",
    palette: "A palette is a set of colours you reuse together, like a brand's.",
    pen: "A pen style is a pen with its size, colour, taper and hand-drawn shake. Take the Pen and set it as you like, save it here, then click it to draw with it again, or to give it to the selected strokes: they follow it when it changes.",
    brush: "A brush is made of your own items: a leaf, a brick, a stitch. Select them on the canvas, choose Make a brush in the Path tools, then click it here and draw: they are set along your line.",
    pattern: "A pattern style is a generator with its settings and seed. Save one from the Pattern panel, then click it to make the same pattern on the selected sheet or shape.",
    export: "An export preset keeps the Export dialog's choices: format, quality, background, padding, resolution and size. Choose one in the dialog's Preset list.",
    exportname: "A name format names exported files: words and tokens such as {name}, {n} for the number, {w} and {h} for the size. Save one from the Export dialog; it is offered there next time, and goes with the workspace's backups.",
    layout: "A layout is a sheet's auto layout: its flow, gap, padding, alignments, columns and order. Save one from Layout styles in the bar, then select a sheet and click it here to lay that sheet out the same way.",
    lines3d: "A 3D line style is the line art of a 3D view: its lines, shading, fill and background. Save one from the Line styles menu of a 3D view, then click it here, or choose it in that menu, to give another model the same drawing.",
    ratio: "Your own shapes for sheets and shapes, beside the built-in ones of the Shapes… list. Select a sheet or shape, then click one to give it that ratio.",
    text: "A text style is a size, spacing, alignment and colour. Select a text, save its style here, then click it to give other texts the same look.",
  };

  /** The cards, those in a folder under its name, which folds. */
  const listed = (items: readonly StyleItem[], can: boolean, plural_: string): string => {
    const folders = new Map<string, StyleItem[]>();
    for (const s of items) (folders.get(folderOf(s)) ?? folders.set(folderOf(s), []).get(folderOf(s))!).push(s);
    const ul = (list: readonly StyleItem[], name: string): string => `<ul class="styles-list" aria-label="${esc(name)}">${list.map((st) => card(st, can)).join("")}</ul>`;
    if (!items.length) return `<ul class="styles-list" aria-label="${esc(plural_)}"><li class="layers-empty">No ${esc(plural_.toLowerCase())} match.</li></ul>`;
    const loose = folders.get("") ?? [];
    return (loose.length || folders.size === 0 ? ul(loose, plural_) : "") + [...folders].filter(([f]) => f).sort((a, b) => a[0].localeCompare(b[0])).map(([f, list]) => {
      const open = !folded.has(`folder:${f}`);
      return `<button type="button" class="styles-folder" data-fold="folder:${esc(f)}" aria-expanded="${open}">${ICONS.chevronDown}<span class="pg-name">${esc(f)}</span><span class="menu-count">${list.length}</span></button>${open ? ul(list, f) : ""}`;
    }).join("");
  };

  const render = (): void => {
    scheduled = false;
    panel.hidden = !editor.stylesOpen;
    if (!editor.stylesOpen) return;
    count();
    if (editor.stylesTab) {
      tab = editor.stylesTab;
      editor.stylesTab = null;
    }
    const active = document.activeElement as HTMLInputElement | null;
    if (active && panel.contains(active) && active.matches("[data-rename], [data-colour-name]")) return; // (a name being typed is not redrawn under the cursor)
    const typing = !!active && panel.contains(active) && active.matches("[data-styles-filter]");
    const q = filter.trim().toLowerCase();
    const total = styles.items.filter((s) => kindsShown.some((k) => k.id === s.kind)).length;
    const k = kindsShown.find((x) => x.id === tab) ?? kindsShown[0]!;
    if (modeNow !== null && !styles.modes().includes(modeNow) && modeNow !== modeNew) modeNow = null;
    const all = styles.of(k.id).map(asShown), modal = LINKED.has(k.id) && all.length > 0, names = [...new Set([...styles.modes(), ...(modeNow !== null ? [modeNow] : [])])];
    const items = all.filter((s) => !q || s.name.toLowerCase().includes(q));
    const can = canApply(k.id);
    const paints = k.id === "gradient" || k.id === "colour" || k.id === "palette";
    const countOf = (id: string): number => styles.of(id).filter((s) => !q || s.name.toLowerCase().includes(q)).length;
    // (the kinds are one list to choose from, the shared menu: a row each with its icon, its name and how many there are)
    const kindButton = `<button type="button" class="pick-current styles-kind" data-kind-pick aria-haspopup="menu" aria-expanded="false" aria-label="Kind of style: ${esc(k.plural)}, ${countOf(k.id)}" title="Choose a kind of style">${TAB_ICON[k.id] ?? ""}<span class="pg-name">${esc(k.plural)}</span><span class="menu-count">${countOf(k.id)}</span></button>`;
    const seg = (v: "fill" | "stroke" | "both", text: string, tip: string): string => `<button type="button" role="radio" data-target="${v}" aria-checked="${target === v}" title="${tip}">${text}</button>`;
    const actions =
      k.id === "palette"
        ? `<button type="button" class="styles-make" data-new aria-haspopup="menu">${ICONS.palette}<span>New palette</span></button>`
        : k.id === "colour"
          ? `<button type="button" class="styles-make" data-add-style-colour>${ICONS.droplet}<span>Add a colour</span></button>`
          : k.id === "gradient"
            ? `<button type="button" class="styles-make" data-new-gradient>${ICONS.blend}<span>New gradient</span></button><button type="button" class="styles-make" data-import>${ICONS.arrowDownToLine}<span>Import .ggr</span></button>`
            : k.id === "pen"
              ? `<button type="button" class="styles-make" data-save-pen${deps.pen.current() ? "" : " disabled"}>${ICONS.save}<span>Save this pen</span></button>`
            : k.id === "pattern"
              ? `<button type="button" class="styles-make" data-open-pattern>${ICONS.mountainSnow}<span>Open Pattern panel</span></button>`
              : k.id === "text"
              ? `<button type="button" class="styles-make" data-save-text${deps.text.current() ? "" : " disabled"}>${ICONS.save}<span>Save from text</span></button>`
              : "";
    const empty =
      all.length === 0
        ? k.id === "palette"
          ? `<div class="styles-empty" data-testid="palette-empty"><p>${esc(GUIDE["palette"]!)}</p><div class="styles-empty-actions"><button type="button" data-new-from="selection" title="Of the colours of the selected shapes">From selected shapes</button><button type="button" data-new-from="picture">From selected picture</button><button type="button" data-new-from="colour" title="Colours that go with one you choose">From one colour</button><button type="button" data-new-from="empty">Start empty</button><button type="button" data-import title=".gpl, .ase or .aco">Import palette file</button></div></div>`
          : `<p class="styles-guide">${esc(GUIDE[k.id] ?? k.empty)}</p>`
        : "";
    panel.innerHTML = panelHtml({
      title: "Styles",
      count: total,
      tools: `<button type="button" class="layer-btn" data-import aria-label="Import styles" title="Import .ggr .gpl .ase .aco">${ICONS.arrowDownToLine}</button>`,
      sub: `<div class="styles-kinds">${kindButton}</div><div class="layers-filter"><input type="search" data-styles-filter placeholder="Search ${esc(k.plural.toLowerCase())}" aria-label="Search the ${esc(k.plural.toLowerCase())} by name" autocomplete="off" value="${esc(filter)}"></div>`,
      body: `<div class="styles-body" role="tabpanel" aria-label="${esc(k.plural)}">
        <div class="styles-tab-head"><h3>${esc(k.plural)}</h3>${k.id === "gradient" || k.id === "palette" ? moreButton(`More actions for ${k.plural}`, `data-kind-more="${k.id}"`) : ""}</div>
        ${paints ? `<div class="styles-target"><span id="styles-target-l">Apply to</span><div class="seg" role="radiogroup" aria-labelledby="styles-target-l">${seg("fill", "Fill", "Colours go on the fill of the selected shapes")}${seg("stroke", "Outline", "Colours go on the outline of the selected shapes")}${seg("both", "Both", "Fill and outline")}</div></div>` : ""}
        ${modal ? `<div class="styles-target"><label for="styles-mode">Values in</label><select id="styles-mode" data-styles-mode title="A mode, such as Night: a sheet can be shown in it"><option value="">No mode</option>${names.map((m) => `<option value="m:${esc(m)}"${m === modeNow ? " selected" : ""}>${esc(m)}</option>`).join("")}<option value="new">New mode…</option></select></div>` : ""}
        ${!can ? `<p class="styles-hint">${ICONS.pointer}<span>${esc(k.howTo)}</span></p>` : ""}
        ${actions ? `<div class="styles-actions">${actions}</div>` : ""}
        ${empty}
        ${all.length ? `${listed(items, can, k.plural)}` : ""}
      </div>`,
    });
    panel.appendChild(fileInput);
    if (typing) {
      const el = panel.querySelector<HTMLInputElement>("[data-styles-filter]");
      el?.focus();
      el?.setSelectionRange(filter.length, filter.length);
    }
  };
  const schedule = (): void => {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(render);
    }
  };
  editor.subscribe(schedule);
  styles.subscribe(schedule);
  render();

  const find = (id: string | undefined): StyleItem | undefined => { const s = styles.items.find((x) => x.id === id); return s && asShown(s); };
  /** What changes a style here: its value, or its value in the mode being edited. */
  const changing = (style: string, value: unknown): [string, Options] => (modeNow === null ? ["style.set", { style, value }] : ["style.setMode", { style, mode: modeNow, value }]);
  const change = (style: string, value: unknown): void => void pressCommand(...changing(style, value)); // commands: style.set, or style.setMode
  const paletteOf = (item: StyleItem): PaletteColour[] => [...dataOf<PaletteData>(item).colours];
  const setPalette = (item: StyleItem, colours: PaletteColour[]): Promise<boolean> => styles.update(item.id, { colours });
  const addPalette = async (name: string, colours: readonly (string | PaletteColour)[], then?: (made: StyleItem) => void): Promise<void> => {
    const list = colours.slice(0, MAX_PALETTE).map((c) => (typeof c === "string" ? { c } : c));
    const made = list.length ? await styles.add("palette", name, { colours: list }) : null;
    if (!made) return deps.notify("Nothing to make a palette from.");
    opened.add(made.id);
    then?.(made);
    deps.notify(`Made the palette “${made.name}” (${plural(list.length, "colour")}).`);
  };

  // ---- Export and import (GIMP files) -----------------------------------------------------------------------------------------
  const exportItems = async (kind: "gradient" | "palette", items: readonly StyleItem[], format: "gpl" | "ase" | "aco" = "gpl"): Promise<void> => {
    if (!items.length) return;
    const ext = kind === "gradient" ? "ggr" : format;
    const text = (s: StyleItem): BlobPart => (kind === "gradient" ? serializeGgr(s.name, dataOf<Gradient>(s)) : format === "ase" ? (serializeAse(s.name, dataOf<PaletteData>(s).colours) as BlobPart) : format === "aco" ? (serializeAco(dataOf<PaletteData>(s).colours) as BlobPart) : serializeGpl(s.name, dataOf<PaletteData>(s).colours));
    if (items.length === 1) {
      saveFile(`${slug(items[0]!.name, kind)}.${ext}`, new Blob([text(items[0]!)], { type: format === "gpl" || kind === "gradient" ? "text/plain" : "application/octet-stream" }));
      return deps.notify(`Saved ${slug(items[0]!.name, kind)}.${ext}`);
    }
    const used = new Set<string>();
    const entries = items.map((s) => {
      return { name: freeNameIn(used, `${slug(s.name, kind)}.${ext}`), data: new Blob([text(s)], { type: format === "gpl" || kind === "gradient" ? "text/plain" : "application/octet-stream" }) };
    });
    saveFile(`${kind === "gradient" ? "gradients" : "palettes"}.zip`, await writeZip(entries));
    deps.notify(`Saved ${items.length} ${kind === "gradient" ? "gradients" : "palettes"} as ${ext} files in a ZIP.`);
  };

  const importFiles = async (files: readonly File[]): Promise<void> => {
    let gradients = 0, palettes = 0, skipped = 0;
    const notes = new Set<string>();
    for (const f of files) {
      const base = f.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
      let text = "";
      let bytes = new Uint8Array(0);
      try {
        if (/\.(ase|aco)$/i.test(f.name)) bytes = new Uint8Array(await f.arrayBuffer());
        else text = await f.text();
      } catch {
        skipped++;
        continue;
      }
      if (/\.ase$/i.test(f.name)) {
        // an Adobe swatch file may hold several palettes
        const ps = parseAse(bytes, base);
        if (!ps) skipped++;
        for (const q of ps ?? []) if (await styles.add("palette", q.name.slice(0, 60), { colours: q.colours })) palettes++;
        continue;
      }
      const aco = /\.aco$/i.test(f.name) ? parseAco(bytes, base) : null;
      if (/\.aco$/i.test(f.name)) {
        if (aco && (await styles.add("palette", aco.name.slice(0, 60), { colours: aco.colours }))) palettes++;
        else skipped++;
        continue;
      }
      const g = /\.ggr$/i.test(f.name) ? parseGgr(text, base) : null;
      const p = !g && /\.gpl$/i.test(f.name) ? parseGpl(text, base) : null;
      if (g && (await styles.add("gradient", g.name.slice(0, 60), g.gradient))) {
        gradients++;
        for (const n of g.notes) notes.add(n);
      } else if (p && (await styles.add("palette", p.name.slice(0, 60), { colours: p.colours }))) palettes++;
      else skipped++;
    }
    const said = [gradients ? `${gradients} gradient${gradients === 1 ? "" : "s"}` : "", palettes ? `${palettes} palette${palettes === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
    deps.notify(said ? `Imported ${said}${skipped ? `; ${skipped} file${skipped === 1 ? " was" : "s were"} not a gradient or palette file` : ""}${notes.size ? ` (${[...notes].join("; ")})` : ""}.` : "Nothing imported: choose GIMP gradient (.ggr), GIMP palette (.gpl), Adobe swatch (.ase) or Adobe colour (.aco) files.");
  };
  // commands: styles.import (the files chosen)
  fileInput.addEventListener("change", () => {
    const files = [...(fileInput.files ?? [])];
    fileInput.value = "";
    if (files.length) pressCommand("styles.import", { files });
  });

  // ---- Menus ------------------------------------------------------------------------------------------------------------------
  const copyText = (text: string, what: string): void => void copyPlainText(text).then((done) => deps.notify(done ? `Copied ${what}.` : "Could not copy."));
  /** A colour as hex and a gradient as CSS: the text `parseCssPaint` pastes back (the menu items and the right click both copy it). */
  const paletteCss = (item: StyleItem): string => `:root {\n${paletteOf(item).map((c, i) => `  --${slug(item.name, "palette")}-${slug(c.name ?? "", String(i + 1))}: ${c.c};`).join("\n")}\n}`;
  const copyItem = (item: StyleItem): boolean => {
    if (item.kind === "palette") return copyText(paletteCss(item), "the palette as CSS variables"), true;
    const text = item.kind === "colour" || item.kind === "gradient" ? cssOfPaint(item.data as Paint) : null;
    if (text) copyText(text, item.kind === "colour" ? text : "the gradient as CSS");
    return text !== null;
  };
  const editColour = (anchor: HTMLElement, name: string, value: string, change: (hex: string) => void): void =>
    openColourPopover(anchor, { name, value, alpha: true, onInput: () => undefined, onChange: change });
  const remove = (item: StyleItem): Promise<void> => confirmDialog({ title: `Delete “${item.name}”?`, lines: ["It is removed from the saved styles. What it was used on keeps its look."], confirmLabel: "Delete" }).then((ok) => (ok ? styles.remove(item.id) : undefined));
  // The Styles panel's commands (ADR 0205): its rows, menus and buttons run them by id, as the palette, a macro and an outside caller do.
  const STYLE: OptionSpec = { name: "style", type: "id", doc: "the saved style", required: true };
  const TO: OptionSpec = { name: "to", type: "choice", doc: "the fill or the outline (default: the panel's choice)", choices: ["fill", "stroke"] };
  const styleCmd = (id: string, title: string, hint: string, risk: Risk, options: readonly OptionSpec[], exec: (item: StyleItem, o: Options, ctx: RunContext) => Result | void | Promise<Result | void>): Command => ({
    id, group: "Styles", kind: "styles", title, hint, risk, options: [STYLE, ...options], why: () => null,
    exec: (o, ctx) => {
      const item = styles.items.find((s) => s.id === String(o["style"]));
      return item ? exec(item, o, ctx) : { ok: false, error: `There is no saved style "${String(o["style"])}".` };
    },
  });
  const applyItem = (item: StyleItem, to?: "fill" | "stroke"): Result | void => {
    if (!canApply(item.kind)) return { ok: false, error: "Select what it applies to first." };
    if (to && (item.kind === "colour" || item.kind === "gradient")) return void deps.paint.apply(item.data as Paint, item.name, to, false, item.id);
    if (item.kind === "adjustment") deps.adjustment.apply(item);
    else if (item.kind === "pen") deps.pen.apply(item);
    else if (item.kind === "brush") deps.brush(item);
    else if (item.kind === "text") deps.text.apply(item.data as TextLook, item.name);
    else if (item.kind === "pattern") deps.pattern.apply(item.data as PatternData, item.name);
    else if (item.kind === "balloon") deps.balloon.apply(item.data as BalloonLook);
    else if (item.kind === "comic") deps.comic.apply(item.data as ComicStyle);
    else if (item.kind === "lines3d") deps.lines3d.apply(item.data, item.name);
    else if (item.kind === "layout") deps.layout.apply(item.data as SheetLayout, item.name);
    else if (item.kind === "ratio") deps.ratio.apply(item.data as number, item.name);
    else if (item.kind === "export") deps.ratio.say(`Choose “${item.name}” in the Preset list of Export….`);
    else applyPaint(item);
  };
  /** Styles whose reach was agreed to: asked once each, not at each colour of an edit. */
  const agreed = new Set<string>();
  /** Whether a change of it goes on: asked when it would change items on canvases not in view. */
  const reaches = async (item: StyleItem): Promise<boolean> => {
    const u = (await deps.uses()).get(item.id);
    if (!u || u.canvases < 2 || agreed.has(item.id)) return true;
    const ok = await confirmDialog({ title: `Change “${item.name}” everywhere?`, lines: [`${useSaid(u)} follow it, and all of them change.`], confirmLabel: "Change all" });
    if (ok) agreed.add(item.id);
    return ok;
  };
  /** What a style's value may be set to: a colour (#rrggbb), a ratio, a palette's colours, a gradient's stops. */
  const fits = (item: StyleItem, v: unknown): boolean =>
    item.kind === "colour" ? typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v)
      : item.kind === "ratio" ? typeof v === "number" && v > 0 && v < 1000
        : item.kind === "palette" ? !!v && Array.isArray((v as PaletteData).colours) && (v as PaletteData).colours.length <= MAX_PALETTE && (v as PaletteData).colours.every((c) => typeof c?.c === "string" && /^#[0-9a-f]{3,8}$/i.test(c.c))
          : item.kind === "pen" ? PEN_STYLE_KIND.validate(v) !== null
          : item.kind === "gradient" ? !!v && Array.isArray((v as Gradient).stops) && (v as Gradient).stops.length >= 2
            : false;
  commands.setProvider("styles", () => [
    { id: "style.pasteCss", group: "Styles", kind: "styles", title: "Save CSS paint", hint: "A colour or a CSS gradient, as a style", risk: "edit", why: () => null,
      options: [{ name: "css", type: "text", doc: "the CSS: #ff8800, oklch(…), linear-gradient(…)", required: true }],
      exec: async (o) => {
        const p = parseCssPaint(String(o["css"]));
        if (!p) return { ok: false, error: "That is no colour or gradient." };
        const kind = typeof p === "string" ? "colour" : "gradient";
        const made = await styles.add(kind, "", p);
        if (made) deps.notify(`Saved ${kind === "colour" ? (p as string).toUpperCase() : `the gradient “${made.name}”`}.`);
      } },
    { ...styleCmd("style.apply", "Apply a style", "On what is selected", "edit", [TO], (item, o, ctx) => applyItem(item, (o["to"] as "fill" | "stroke" | undefined) ?? (ctx.caller === "agent" && target !== "both" ? target : undefined))), onItems: true },
    { ...styleCmd("style.applyColour", "Apply a palette's colour", "What takes it follows that colour", "edit", [{ name: "index", type: "number", doc: "which colour, from 0", required: true, min: 0, max: MAX_PALETTE }, TO], (item, o, ctx) => {
      const c = item.kind === "palette" ? paletteOf(item)[Number(o["index"])] : undefined;
      if (!c) return { ok: false, error: "No such colour in that palette." };
      if (!deps.paint.count()) return { ok: false, error: "Select what it applies to first." };
      const put = (link: string): void => deps.paint.apply(c.c, c.name || c.c.toUpperCase(), (o["to"] as "fill" | "stroke" | undefined) ?? target, o["to"] === undefined && ctx.caller !== "agent", link);
      // (a colour no one follows yet is given its id first: then on the same canvas, and the same items)
      if (c.id) return put(`${item.id}:${c.id}`);
      const here = keepStage(), { editor: on } = partsInUse(), ids = [...on.selection];
      return styles.colourOf(item.id, Number(o["index"])).then((got) => here((): Result => {
        if (!got) return { ok: false, error: "The palette could not be saved." };
        const was = [...on.selection];
        on.select(ids);
        put(got.link);
        if (was.join() !== ids.join()) on.select(was);
        return { ok: true };
      }));
    }), onItems: true },
    styleCmd("style.copy", "Copy a style", "As CSS or a colour code", "edit", [], (item) => (copyItem(item) ? { ok: true } : { ok: false, error: "This kind of style has no text to copy." })),
    styleCmd("style.rename", "Rename a style", "Give it a new name", "edit", [{ name: "name", type: "text", doc: "the new name", required: true }], async (item, o) => {
      const name = await styles.rename(item.id, String(o["name"]));
      render();
      return name ? { ok: true, value: { name }, ...(name === String(o["name"]).trim() ? {} : { note: `Named “${name}”: another style has that name.` }) } : { ok: false, error: "It could not be renamed." };
    }),
    styleCmd("style.duplicate", "Duplicate a style", "Make a copy", "edit", [], (item) => styles.duplicate(item.id).then(() => undefined)),
    styleCmd("style.delete", "Delete a style", "What used it keeps its look", "confirm", [], (item, _o, ctx) => (ctx.caller === "agent" ? styles.remove(item.id) : remove(item))),
    styleCmd("style.export", "Export a style", "As a GIMP or Adobe file", "confirm", [{ name: "format", type: "choice", doc: "ggr for a gradient; gpl, ase or aco for a palette", choices: ["ggr", "gpl", "ase", "aco"] }], (item, o) => {
      if (item.kind !== "gradient" && item.kind !== "palette") return { ok: false, error: "Only gradients and palettes are exported as files." };
      const f = o["format"] as "gpl" | "ase" | "aco" | "ggr" | undefined;
      return exportItems(item.kind, [item], f === "ase" || f === "aco" ? f : "gpl");
    }),
    { ...styleCmd("style.set", "Change a style", "What follows it changes, on every canvas", "edit", [{ name: "value", type: "json", doc: "a colour (#rrggbb), a ratio, { colours: [{ c, name? }] }, a gradient or a pen", required: true }], async (item, o, ctx) => {
      if (!fits(item, o["value"])) return { ok: false, error: `That is not a value for a ${item.kind} style.` };
      if (ctx.caller === "ui" && !(await reaches(item))) return;
      await styles.update(item.id, o["value"] as never);
    }), asksFor: (o, ctx) => deps.agentAsks(String(o["style"]), ctx.agent ?? "") },
    styleCmd("style.updateFrom", "Update a style from the selection", "Its adjustments, ratio or the Pattern panel", "edit", [], async (item) => {
      const v = item.kind === "adjustment" ? deps.adjustment.current() : item.kind === "ratio" ? deps.ratio.current() : item.kind === "pattern" ? deps.pattern.current() : null;
      if (v === null || v === undefined) return { ok: false, error: "Nothing selected to take it from." };
      if (!(await styles.update(item.id, v as never))) return { ok: false, error: "It could not be updated from that." };
    }),
    styleCmd("palette.sort", "Sort a palette", "By hue, or by lightness", "edit", [{ name: "by", type: "choice", doc: "hue or lightness", required: true, choices: ["hue", "lightness"] }], (item, o) => {
      if (item.kind !== "palette") return { ok: false, error: "That is not a palette." };
      const by = o["by"] === "hue" ? 0 : 1;
      return setPalette(item, paletteOf(item).sort((a, b) => hueLightness(a.c)[by] - hueLightness(b.c)[by])).then(() => undefined);
    }),
    styleCmd("palette.addSelection", "Add selection colours", "To the palette", "edit", [], (item) => {
      const cols = paletteOf(item);
      const fromSel = deps.selectionColours();
      if (item.kind !== "palette" || !fromSel.length) return { ok: false, error: "Select shapes with colours, and a palette." };
      return setPalette(item, [...cols, ...fromSel.filter((c) => !cols.some((x) => x.c === c)).map((c) => ({ c }))].slice(0, MAX_PALETTE)).then(() => undefined);
    }),
    { id: "styles.new", group: "Styles", kind: "styles", title: "New style", hint: "A colour, gradient, palette, text or pen", risk: "edit", why: () => null,
      options: [{ name: "kind", type: "choice", doc: "what to make", required: true, choices: ["colour", "gradient", "palette", "text", "pen"] }, { name: "from", type: "choice", doc: "a palette: empty, the selection's colours or the selected picture's", choices: ["empty", "selection", "picture"] }, { name: "value", type: "colour", doc: "a colour's value" }],
      exec: async (o) => {
        const kind = o["kind"];
        if (kind === "colour") {
          const hex = typeof o["value"] === "string" ? o["value"] : "#2563eb";
          await styles.add("colour", "", hex);
          return { ok: true, note: `Saved ${hex.toUpperCase()}.` };
        }
        if (kind === "gradient") return void (await styles.add("gradient", "", { type: "linear", x0: 0, y0: 0.5, x1: 1, y1: 0.5, stops: [{ o: 0, c: "#2563eb" }, { o: 1, c: "#f59e0b" }] }));
        if (kind === "pen") {
          const pen = deps.pen.current();
          return pen ? void (await styles.add("pen", "", pen)) : { ok: false, error: "Take the Pen, or select a stroke, first." };
        }
        if (kind === "text") {
          const look = deps.text.current();
          if (!look) return { ok: false, error: "Select a text first." };
          return void (await styles.add("text", "", look));
        }
        const from = o["from"] ?? "empty";
        if (from === "selection") {
          const sel = deps.selectionColours();
          return sel.length ? void (await addPalette(styles.nextName("palette"), sel)) : { ok: false, error: "Select shapes with colours first." };
        }
        if (from === "picture") {
          const c = await deps.picturePalette();
          return c ? void (await addPalette(styles.nextName("palette"), c)) : { ok: false, error: "Select one picture first." };
        }
        await addPalette(styles.nextName("palette"), ["#808080"], (m) => { editing = m.id; render(); });
      } },
    { id: "styles.exportAll", group: "Styles", kind: "styles", title: "Export all paints", hint: "As GIMP files", risk: "confirm", why: () => null, options: [{ name: "kind", type: "choice", doc: "gradient or palette", required: true, choices: ["gradient", "palette"] }],
      exec: (o) => { const kind = o["kind"] as "gradient" | "palette"; const items = styles.of(kind); if (!items.length) return { ok: false, error: `There are no saved ${kind}s.` }; return exportItems(kind, items); } },
    { id: "styles.import", group: "Styles", kind: "styles", title: "Import style files", hint: "GIMP palettes and gradients, Adobe swatches", risk: "edit", why: () => null,
      options: [{ name: "files", type: "json", doc: "the files chosen (in the page); none: the file picker opens" }],
      exec: (o) => {
        if (o["files"] === undefined) return void fileInput.click();
        const files = o["files"];
        if (!Array.isArray(files) || !files.every((f) => f instanceof File)) return { ok: false, error: '"files" is a list of files (in the page).' };
        return importFiles(files);
      } },
    { id: "styles.harmony", group: "Styles", kind: "styles", title: "Palette from colour", hint: "Colours that go together", risk: "edit", why: () => null,
      options: [{ name: "kind", type: "choice", doc: "how the colours follow (none: asked)", choices: ["analogous", "complementary", "split", "triad", "tetrad"] }, { name: "colour", type: "colour", doc: "the colour it is built on (with kind)" }],
      exec: (o) => {
        const kind = o["kind"] as Harmony | undefined, base = o["colour"] as string | undefined;
        if (!kind || !base) return void harmonyPalette(panel.querySelector<HTMLElement>("[data-new]") ?? panel); // (asks, then runs this again with both)
        const rgb = parseHex(base);
        if (!rgb) return { ok: false, error: "That colour is not #rrggbb." };
        return addPalette(`${kind[0]!.toUpperCase()}${kind.slice(1)} ${base.toUpperCase()}`, [base, ...harmonies(rgb as [number, number, number], kind).map((c) => rgbToHex(c as [number, number, number]))]);
      } },
  ]);
  const press = (id: string, o: Options = {}): boolean => pressCommand(id, o);
  const common = (item: StyleItem): MenuItem[] => [
    ...(LINKED.has(item.kind) ? [{ label: "Select its items", hint: useSaid(used.get(item.id)), icon: ICONS.pointer, disabled: !followersOf(partsInUse().doc, item.id).length, aria: `Select the items that follow ${item.name}`, command: "style.select", run: () => void pressCommand("style.select", { style: item.id }) } satisfies MenuItem] : []),
    { label: "Rename", hint: "Give it a new name", icon: ICONS.textCursorInput, aria: `Rename style ${item.name}`, command: "style.rename", run: () => { renaming = item.id; render(); panel.querySelector<HTMLInputElement>("[data-rename]")?.select(); } },
    { label: "Duplicate", hint: "Make a copy", icon: ICONS.copy, aria: `Duplicate style ${item.name}`, command: "style.duplicate", run: () => void press("style.duplicate", { style: item.id }) },
  ];
  const menuFor = (item: StyleItem): MenuItem[] => {
    const can = canApply(item.kind);
    const del: MenuItem = { label: "Delete", hint: "Remove it permanently", icon: ICONS.trash2, danger: true, aria: `Delete style ${item.name}`, command: "style.delete", run: () => void press("style.delete", { style: item.id }) };
    const S = { style: item.id };
    if (item.kind === "gradient")
      return [
        { label: "Apply to fill", hint: "On what is selected", icon: ICONS.pointer, disabled: deps.paint.count() === 0, aria: `Apply ${item.name} to the fill`, command: "style.apply", run: () => void press("style.apply", { ...S, to: "fill" }) },
        { label: "Apply to outline", hint: "On what is selected", icon: ICONS.pointer, disabled: deps.paint.count() === 0, aria: `Apply ${item.name} to the outline`, command: "style.apply", run: () => void press("style.apply", { ...S, to: "stroke" }) },
        { label: "Edit the gradient", hint: "Change its colours", icon: ICONS.blend, aria: `Edit the gradient ${item.name}`, command: "style.set", run: () => openGradientPopover(panel.querySelector<HTMLElement>(`[data-more="${item.id}"]`)!, { name: `Gradient ${item.name}`, gradient: item.data as Gradient, onChange: (g) => void change(item.id, g) }) },
        { label: "Copy as CSS", hint: "As text for a stylesheet", icon: ICONS.clipboardCopy, aria: `Copy the gradient ${item.name} as CSS`, command: "style.copy", run: () => void press("style.copy", S) },
        ...common(item),
        { label: "Export as .ggr", hint: "A GIMP gradient file", icon: ICONS.download, aria: `Export ${item.name} as a GIMP gradient`, command: "style.export", run: () => void press("style.export", { ...S, format: "ggr" }) },
        del,
      ];
    if (item.kind === "colour")
      return [
        { label: "Apply to fill", hint: "On what is selected", icon: ICONS.pointer, disabled: deps.paint.count() === 0, aria: `Apply ${item.name} to the fill`, command: "style.apply", run: () => void press("style.apply", { ...S, to: "fill" }) },
        { label: "Apply to outline", hint: "On what is selected", icon: ICONS.pointer, disabled: deps.paint.count() === 0, aria: `Apply ${item.name} to the outline`, command: "style.apply", run: () => void press("style.apply", { ...S, to: "stroke" }) },
        { label: "Change colour", hint: "Choose another colour", icon: ICONS.droplets, aria: `Change the colour of ${item.name}`, command: "style.set", run: () => editColour(panel.querySelector<HTMLElement>(`[data-more="${item.id}"]`)!, `Colour ${item.name}`, String(item.data), (hex) => void change(item.id, hex)) },
        { label: "Copy hex", hint: "As a colour code", icon: ICONS.clipboardCopy, aria: `Copy the hex of ${item.name}`, command: "style.copy", run: () => void press("style.copy", S) },
        ...common(item),
        del,
      ];
    if (item.kind === "palette") {
      const cols = paletteOf(item);
      const fromSel = deps.selectionColours();
      return [
        { label: editing === item.id ? "Finish editing" : "Edit colours", hint: "Add, change or remove colours", icon: ICONS.pencilLine, aria: `Edit the colours of ${item.name}`, command: "style.set", run: () => { editing = editing === item.id ? null : item.id; opened.add(item.id); render(); } },
        { label: "Add selection colours", hint: "Colours of what is selected", icon: ICONS.listPlus, disabled: fromSel.length === 0, aria: `Add the colours of the selection to ${item.name}`, command: "palette.addSelection", run: () => void press("palette.addSelection", S) },
        { label: "Sort by hue", hint: "Red through violet", icon: ICONS.arrowUpDown, aria: `Sort ${item.name} by hue`, command: "palette.sort", run: () => void press("palette.sort", { ...S, by: "hue" }) },
        { label: "Sort by lightness", hint: "Dark to light", icon: ICONS.arrowUpDown, aria: `Sort ${item.name} by lightness`, command: "palette.sort", run: () => void press("palette.sort", { ...S, by: "lightness" }) },
        { label: "Copy CSS variables", hint: "As text for a stylesheet", icon: ICONS.clipboardCopy, aria: `Copy ${item.name} as CSS variables`, command: "style.copy", run: () => void press("style.copy", S) },
        ...common(item),
        { label: "Export as .gpl", hint: "A GIMP palette file", icon: ICONS.download, aria: `Export ${item.name} as a GIMP palette`, command: "style.export", run: () => void press("style.export", { ...S, format: "gpl" }) },
        { label: "Export as .ase", hint: "An Adobe swatch file", icon: ICONS.download, aria: `Export ${item.name} as an Adobe swatch file`, command: "style.export", run: () => void press("style.export", { ...S, format: "ase" }) },
        { label: "Export as .aco", hint: "An Adobe colour file", icon: ICONS.download, aria: `Export ${item.name} as an Adobe colour file`, command: "style.export", run: () => void press("style.export", { ...S, format: "aco" }) },
        del,
      ];
    }
    if (item.kind === "adjustment")
      return [
        { label: "Update from picture", hint: "Take its adjustments", icon: ICONS.refresh, disabled: !deps.adjustment.can(), aria: `Replace ${item.name} with the adjustments of the selected picture: the pictures that follow it change too`, command: "style.updateFrom", run: () => void press("style.updateFrom", S) },
        ...common(item),
        del,
      ];
    if (item.kind === "ratio")
      return [
        { label: "Change the ratio", hint: "Type a ratio or a size in px", icon: ICONS.rulerDimension, aria: `Change the ratio of ${item.name}`, command: "style.set", run: () => void deps.ratio.ask(`Change “${item.name}”`, item.data as number).then((r) => r !== null && change(item.id, r)) },
        { label: "Update from selection", hint: "Take its ratio", icon: ICONS.refresh, disabled: deps.ratio.current() === null, aria: `Replace ${item.name} with the ratio of the selected sheet or shape`, command: "style.updateFrom", run: () => void press("style.updateFrom", S) },
        ...common(item),
        del,
      ];
    if (item.kind === "pattern")
      return [
        { label: "Update from Pattern", hint: "Take its current settings", icon: ICONS.refresh, aria: `Replace ${item.name} with the generator, settings and seed in the Pattern panel`, command: "style.updateFrom", run: () => void press("style.updateFrom", S) },
        ...common(item),
        del,
      ];
    return [...common(item), del];
  };

  const harmonyPalette = async (anchor: HTMLElement): Promise<void> => {
    const kind = await chooseDialog({
      title: "Palette from colour",
      lines: ["Choose how the other colours follow the one you choose next."],
      choices: [
        { value: "analogous", label: "Analogous", help: "Neighbours on the colour wheel: calm and close" },
        { value: "complementary", label: "Complementary", help: "The opposite colour: strong contrast" },
        { value: "split", label: "Split complementary", help: "The two beside the opposite: contrast, softer" },
        { value: "triad", label: "Triad", help: "Three colours evenly round the wheel" },
        { value: "tetrad", label: "Tetrad", help: "Four colours evenly round the wheel" },
      ],
      confirmLabel: "Choose the colour",
    });
    if (!kind) return;
    let base = "#2563eb";
    openColourPopover(anchor, {
      name: "Colour to build the palette on",
      value: base,
      onInput: (hex) => (base = hex),
      onChange: (hex) => (base = hex),
      onClose: () => {
        const rgb = parseHex(base);
        if (!rgb) return;
        const hex = (c: readonly number[]): string => rgbToHex(c as [number, number, number]);
        void hex;
        pressCommand("styles.harmony", { kind, colour: base.slice(0, 7) }); // (the palette is made by the command, with the colour chosen)
      },
    });
  };

  /** A colour or gradient goes on the picked shapes; a gradient also goes on the picked pictures, as a gradient map. */
  const applyPaint = (item: StyleItem): void => {
    if (item.kind === "gradient" && deps.map.count() > 0) deps.map.apply((item.data as Gradient).stops, item.name);
    if (deps.paint.count() > 0) deps.paint.apply(item.data as Paint, item.name, target, true, item.id);
  };

  // A long press or a right click on a colour or gradient copies it (the More menu has the same, for the keyboard), and does not apply it.
  onLongPress(panel, "li[data-copyable]", (li) => {
    const it = find(li.querySelector<HTMLElement>("[data-more]")?.dataset["more"]);
    if (it) copyItem(it);
  }, { except: "[data-more], input, .pal-actions, .palette-grid, .palette-edit" });
  // ...and a colour of an opened palette is copied as hex by the same press, without being applied.
  onLongPress(panel, ".palette-chip", (chip) => {
    const it = find(chip.closest("li")?.querySelector<HTMLElement>("[data-more]")?.dataset["more"]);
    const c = it && paletteOf(it)[Number(chip.dataset["chip"])];
    if (c) copyText(c.c.toUpperCase(), c.c.toUpperCase());
  });
  // Pasting CSS (a colour in any notation, or a gradient) saves it as a style when the pointer or focus is on the panel, or when nothing is picked that could take it as a fill.
  window.addEventListener("paste", (e) => {
    const t = e.target as Element | null;
    if (!editor.stylesOpen || t?.closest?.("input, textarea, [contenteditable]") || !(deps.paint.count() === 0 || panel.matches(":hover") || (document.activeElement && panel.contains(document.activeElement)))) return;
    const css = e.clipboardData?.getData("text/plain") ?? "";
    if (!parseCssPaint(css)) return;
    e.preventDefault();
    e.stopImmediatePropagation(); // (not also the fill of the picked shapes)
    pressCommand("style.pasteCss", { css }, "key");
  }, true);
  panel.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-close]")) {
      editor.stylesOpen = false;
      editor.changed();
      return;
    }
    if (t.closest("[data-import]")) return void press("styles.import");
    const kindBtn = t.closest<HTMLElement>("[data-kind-pick]");
    if (kindBtn) {
      const q = filter.trim().toLowerCase();
      const items = (): MenuItem[] => kindsShown.map((kd) => ({
        id: `kind:${kd.id}`,
        icon: TAB_ICON[kd.id] ?? "",
        label: kd.plural,
        hint: KIND_HINT[kd.id] ?? kd.label,
        count: styles.of(kd.id).filter((s) => !q || s.name.toLowerCase().includes(q)).length,
        checked: kd.id === tab,
        command: "panel.styles",
        run: () => { // (which kind the panel lists: what it shows)
          tab = kd.id;
          render();
          panel.querySelector<HTMLElement>("[data-kind-pick]")?.focus();
        },
      }));
      openMoreMenu(kindBtn, items(), "Kinds of style");
      return;
    }
    const seg = t.closest<HTMLElement>("[data-target]");
    if (seg) {
      target = seg.dataset["target"] as typeof target;
      render();
      return;
    }
    const addColour1 = t.closest<HTMLElement>("[data-add-style-colour]");
    if (addColour1) {
      return editColour(addColour1, "A colour to keep", "#2563eb", (h) => {
        void press("styles.new", { kind: "colour", value: h });
        deps.notify(`Saved ${h.toUpperCase()}.`);
      });
    }
    if (t.closest("[data-open-pattern]")) return void press("panel.pattern");
    if (t.closest("[data-save-pen]")) return void press("styles.new", { kind: "pen" });
    if (t.closest("[data-save-text]")) return void press("styles.new", { kind: "text" });
    const newGradient = t.closest<HTMLElement>("[data-new-gradient]");
    if (newGradient) {
      const had = new Set(styles.of("gradient").map((x) => x.id));
      void runCommand("styles.new", { kind: "gradient" }).then(() => {
        const made = styles.of("gradient").find((x) => !had.has(x.id));
        if (!made) return;
        requestAnimationFrame(() => requestAnimationFrame(() => panel.querySelector<HTMLElement>(`[data-more="${made.id}"]`)?.click()));
        deps.notify(`Made “${made.name}”: open its ⋯ menu and choose Edit the gradient to change it.`);
      });
      return;
    }
    const from = t.closest<HTMLElement>("[data-new-from]");
    if (from) {
      const how = from.dataset["newFrom"]!;
      if (how === "colour") return void press("styles.harmony");
      void runCommand("styles.new", { kind: "palette", from: how === "selection" || how === "picture" ? how : "empty" }).then((r) => !r.ok && deps.notify(r.error));
      return;
    }
    const add = t.closest<HTMLElement>("[data-new]");
    if (add) {
      const sel = deps.selectionColours();
      openMoreMenu(
        add,
        [
          { label: "Empty palette", hint: "Start with one grey", icon: ICONS.palette, aria: "New empty palette", command: "styles.new", run: () => void press("styles.new", { kind: "palette", from: "empty" }) },
          { label: "From selection colours", hint: "Colours of what is selected", icon: ICONS.pointer, disabled: sel.length === 0, aria: "New palette from the selection", command: "styles.new", run: () => void press("styles.new", { kind: "palette", from: "selection" }) },
          { label: "From selected picture", hint: "Its main colours", icon: ICONS.imagePlus, aria: "New palette from the selected picture", command: "styles.new", run: () => void press("styles.new", { kind: "palette", from: "picture" }) },
          { label: "From a colour (harmony)", hint: "Colours that go together", icon: ICONS.rainbow, aria: "New palette from a colour", command: "styles.harmony", run: () => void press("styles.harmony") },
        ],
        "New style",
      );
      return;
    }
    const kindMore = t.closest<HTMLElement>("[data-kind-more]");
    if (kindMore) {
      const kind = kindMore.dataset["kindMore"] as "gradient" | "palette";
      const items = styles.of(kind);
      openMoreMenu(
        kindMore,
        [
          { label: `Export all as ${kind === "gradient" ? ".ggr" : ".gpl"}`, hint: "Every one, as GIMP files", icon: ICONS.download, disabled: items.length === 0, aria: `Export all ${kind === "gradient" ? "gradients" : "palettes"}`, command: "styles.exportAll", run: () => void press("styles.exportAll", { kind }) },
          { label: "Import files", hint: "GIMP palettes and gradients", icon: ICONS.arrowDownToLine, aria: "Import GIMP files", command: "styles.import", run: () => void press("styles.import") },
        ],
        `Actions for ${kind === "gradient" ? "gradients" : "palettes"}`,
      );
      return;
    }
    const fold = t.closest<HTMLElement>("[data-fold]");
    if (fold) {
      const k = fold.dataset["fold"]!;
      if (!folded.delete(k)) folded.add(k);
      render();
      return;
    }
    const more = t.closest<HTMLElement>("[data-more]");
    if (more) {
      const it = find(more.dataset["more"]);
      if (it) openMoreMenu(more, menuFor(it), `Actions for style ${it.name}`);
      return;
    }
    const toggle = t.closest<HTMLElement>("[data-toggle]");
    if (toggle) {
      const id = toggle.dataset["toggle"]!;
      if (!opened.delete(id)) opened.add(id);
      if (editing === id && !opened.has(id)) editing = null;
      render();
      return;
    }
    const chip = t.closest<HTMLElement>("[data-chip]");
    if (chip) {
      const owner = find(chip.closest<HTMLElement>(".style-palette")?.querySelector<HTMLElement>("[data-toggle]")?.dataset["toggle"]);
      const c = owner ? paletteOf(owner)[Number(chip.dataset["chip"])] : undefined;
      if (owner && c && deps.paint.count()) press("style.applyColour", { style: owner.id, index: Number(chip.dataset["chip"]) });
      return;
    }
    // palette editing
    const ownerOf = (el: HTMLElement): StyleItem | undefined => find(el.closest<HTMLElement>(".style-palette")?.querySelector<HTMLElement>("[data-toggle]")?.dataset["toggle"]);
    const editBtn = t.closest<HTMLElement>("[data-edit-colour]");
    if (editBtn) {
      const owner = ownerOf(editBtn);
      const i = Number(editBtn.dataset["editColour"]);
      const cur = owner ? paletteOf(owner)[i] : undefined;
      if (owner && cur) editColour(editBtn, `Colour ${i + 1} of ${owner.name}`, cur.c, (hex) => { const list = paletteOf(owner); list[i] = { ...list[i]!, c: hex.toLowerCase() }; change(owner.id, { colours: list }); });
      return;
    }
    const rm = t.closest<HTMLElement>("[data-remove-colour]");
    if (rm) {
      const owner = ownerOf(rm);
      if (owner) change(owner.id, { colours: paletteOf(owner).filter((_, i) => i !== Number(rm.dataset["removeColour"])) });
      return;
    }
    const addColour = t.closest<HTMLElement>("[data-add-colour]");
    if (addColour) {
      const owner = find(addColour.dataset["addColour"]);
      if (!owner) return;
      const list = paletteOf(owner);
      list.push({ c: list.at(-1)?.c ?? "#808080" });
      void runCommand(...changing(owner.id, { colours: list })).then(() => requestAnimationFrame(() => requestAnimationFrame(() => panel.querySelectorAll<HTMLElement>("[data-edit-colour]")[list.length - 1]?.click())));
      return;
    }
    if (t.closest("[data-done]")) {
      editing = null;
      render();
      return;
    }
    const row = t.closest<HTMLElement>("[data-style]");
    const item = find(row?.dataset["style"]);
    if (!item || !canApply(item.kind)) return;
    press("style.apply", { style: item.id });
  });
  // view-state: (typing the filter)
  panel.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.matches("[data-styles-filter]")) return;
    filter = t.value;
    render();
  });
  // view-state: (which mode's values are shown; what is changed there runs style.setMode)
  panel.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.matches("[data-styles-mode]")) {
      const v = t.value;
      if (v !== "new") return void ((modeNow = v ? v.slice(2) : null), render());
      return void promptDialog({ title: "New mode", lines: ["Its name. Change a style while it is chosen, and that is its value in this mode; a sheet set to it shows them so."], value: "Night", confirmLabel: "Make it" }).then((name) => {
        if (name?.trim()) modeNow = modeNew = name.trim().slice(0, 60);
        render();
      });
    }
    if (!t.matches("[data-colour-name]")) return;
    const owner = find(t.closest<HTMLElement>(".style-palette")?.querySelector<HTMLElement>("[data-toggle]")?.dataset["toggle"]);
    if (!owner) return;
    const list = paletteOf(owner);
    const i = Number(t.dataset["colourName"]);
    const name = t.value.trim().slice(0, MAX_NAME);
    const { name: _was, ...kept } = list[i]!;
    list[i] = { ...kept, ...(name ? { name } : {}) };
    change(owner.id, { colours: list });
  });
  panel.addEventListener("keydown", (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.matches?.("input")) return;
    e.stopPropagation(); // typing here never reaches the canvas shortcuts
    if (t.matches("[data-rename]")) {
      if (e.key === "Enter") {
        const id = t.dataset["rename"]!;
        renaming = null;
        const name = t.value;
        t.blur(); // (a box that has the focus is not redrawn)
        void runCommand("style.rename", { style: id, name }).then(render);
      } else if (e.key === "Escape") {
        renaming = null;
        t.blur();
        render();
      }
    } else if (t.matches("[data-colour-name]")) {
      if (e.key === "Enter") t.blur();
    } else if (e.key === "Escape") {
      filter = "";
      t.blur();
      render();
    }
  });
}
