import { showMoreButton } from "./show-more";
import { redraw } from "./redraw";
import { treeGuides, treeSlot } from "./tree";
import { rowHolds, rowMembers, rowMembersIndex, type LayerPlace } from "../doc/layer-move";
import { ownerOf } from "../doc/belongs";
import type { EditorState } from "../app/editor-state";
import { revealRow } from "../interaction/reveal";
import { plural } from "../doc/plural";
import type { DocumentStore } from "../doc/document-store";
import type { AssetNames } from "../app/asset-names";
import type { BlendMode, CanvasObject, PathObject } from "../doc/model";
import { BLEND_MODES, MAX_NAME_LENGTH, inkOf, isBackdrop } from "../doc/model";
import { SHAPE_NAMES } from "../doc/path";
import { isBoolMember, isResult } from "../doc/boolean-group";
import { ancestorsOf, isContainer } from "../doc/containers";
import type { BoolOp } from "../doc/boolean";
import { plainText } from "../text/markdown";
import { kindName } from "../search/kind-name";
import { esc } from "./format";
import { ICONS } from "./icons";
import { panelHtml } from "./panel";
import { swatchBackground } from "../render/ink";
import { commands, pressCommand } from "../commands/registry";
import type { Command, Options, OptionSpec, Result } from "../commands/types";

/**
 * Floating Layers panel (ADR 0024), like the layers list of a design tool:
 * objects front to back, groups as expandable rows, an eye and a lock on
 * every row, click to select, drag to reorder, and the panel can be hidden
 * (the Layers button in the toolbar). It only reads and writes the document
 * through the same commands as the canvas.
 */
export interface LayersActions {
  setFlagOn(ids: readonly string[], flag: "hidden" | "locked", on: boolean): void;
  /** Whether a sheet hides what lies outside it (ADR 0108). */
  setClip(id: string, clip: boolean): void;
  /** Auto layout (ADR 0186) of a sheet on or off. */
  setLayout(id: string, on: boolean): void;
  moveAbove(ids: readonly string[], aboveId: string): void;
  /** Move rows (objects, sheets, groups by id) before, after or inside another row: into or out of groups, boolean groups and sheets. */
  moveLayers(keys: readonly string[], target: string, place: LayerPlace): void;
  /** Put the stacking order in name order (ADR 0059); only the order changes, never a position. `order` is front to back. */
  setOrder(order: readonly string[], label: string): void;
  /** `final` false: only shown while the slider is dragged; true: stored (one undo step). */
  setOpacity(ids: readonly string[], opacity: number, final?: boolean): void;
  /** Blend mode of objects (null = normal), ADR 0047. */
  setBlend(ids: readonly string[], blend: BlendMode | null): void;
  setLookAsOne(ids: readonly string[], look: { opacity?: number; blend?: BlendMode | null }): { holder: string } | string;
  /** Name an object or a group (its id); empty = automatic label. */
  rename(key: string, name: string): void;
  /** The file names of the originals (shared with the names above pictures). */
  names: AssetNames;
}

/** Lowest opacity the slider sets (the model needs more than 0; use Hide for nothing). */
const MIN_OPACITY = 0.05;

/** Rows drawn at most; a bigger document shows the front of the stack (no virtual scrolling yet). */
const MAX_ROWS = 500;

interface Node {
  /** Object id, or a group id. */
  id: string;
  group: boolean;
  /** Every object under this row (itself for an object). */
  members: CanvasObject[];
  children: Node[];
  /** Highest z among the members: the row's place in the stack. */
  z: number;
  /** A sheet (ADR 0108): `id` is its object's id, `members[0]` is the sheet itself, and the rest is what is on it. */
  sheet?: PathObject;
}

/** The tree of groups and objects, front first. */
/** A group's row label in Layers (its name, else its boolean operation, else "Group (n)"): what every list of groups says. */
export function groupLabel(member: CanvasObject, gid: string, count: number): { icon: string; text: string } {
  const bop = member.boolOps?.[gid];
  return { icon: bop ? boolIcon(bop) : ICONS.group, text: member.groupNames?.[gid] ?? (bop ? BOOL_NAME[bop] : `Group (${count})`) };
}

export function layerTree(objects: readonly CanvasObject[]): Node[] {
  const roots: Node[] = [];
  const present = new Set(objects.map((o) => o.id));
  const belongs = (o: CanvasObject): boolean => {
    const owner = ownerOf(o);
    if (owner !== undefined && present.has(owner)) return true;
    const cover = o.kind === "path" ? o.params?.link?.cover : undefined;
    return cover !== undefined; // (a connector's cover piece is never a layer)
  };
  const groups = new Map<string, Node>();
  const byId = new Map(objects.map((o) => [o.id, o]));
  const sheets = new Map<string, Node>();
  /** The rows `o` goes among: its groups' (made when first needed), in `rows`. A group the sheet it is on is in holds the sheet, not what is on it apart. */
  const inGroups = (o: CanvasObject, up: readonly CanvasObject[], rows: Node[]): Node[] => {
    for (const gid of o.groups ?? []) {
      if (up.some((a) => a.groups?.includes(gid))) continue;
      let g = groups.get(gid);
      if (!g) {
        g = { id: gid, group: true, members: [], children: [], z: o.z };
        groups.set(gid, g);
        rows.push(g);
      }
      g.members.push(o);
      g.z = Math.max(g.z, o.z);
      rows = g.children;
    }
    return rows;
  };
  /** The row of a sheet, made (inside its own sheet's row) when first needed. */
  const sheetNode = (f: PathObject & { container: { clip: boolean } }): Node => {
    let n = sheets.get(f.id);
    if (!n) {
      n = { id: f.id, group: true, sheet: f, members: [f], children: [], z: f.z };
      sheets.set(f.id, n);
      const up = ancestorsOf((id) => byId.get(id), f);
      inGroups(f, up, up[0] ? sheetNode(up[0]).children : roots).push(n);
      for (const a of up) {
        const an = sheetNode(a);
        an.members.push(f);
        an.z = Math.max(an.z, f.z);
      }
    }
    return n;
  };
  const sorted = [...objects].sort((a, b) => b.z - a.z || (a.id < b.id ? 1 : -1));
  for (const o of sorted) {
    if (isResult(o)) continue; // what a boolean group looks like is not a layer of its own (ADR 0103): the group is the row
    if (belongs(o)) continue; // (a shape's words, a balloon's connector: its shape's row stands for them, doc/belongs.ts)
    if (isContainer(o)) {
      sheetNode(o);
      continue;
    }
    let siblings = roots;
    const chain = ancestorsOf((id) => byId.get(id), o);
    if (chain.length) {
      for (const f of chain.reverse()) {
        const fn = sheetNode(f);
        fn.members.push(o);
        fn.z = Math.max(fn.z, o.z);
        siblings = fn.children;
      }
    }
    siblings = inGroups(o, chain, siblings);
    siblings.push({ id: o.id, group: false, members: [o], children: [], z: o.z });
  }
  return roots;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/**
 * The objects front to back after sorting the panel by name: items by their name (a group by its own name, and its members after it,
 * each sorted the same way, so a group stays together). "asc" puts A in front (at the top of the panel).
 */
export function sortedByName(objects: readonly CanvasObject[], names: ReadonlyMap<string, string>, dir: "asc" | "desc"): CanvasObject[] {
  const label = (n: Node): string => (n.group ? (n.members[0]!.groupNames?.[n.id] ?? "Group") : labelOf(n.members[0]!, names).text);
  const sign = dir === "asc" ? 1 : -1;
  const walk = (nodes: readonly Node[]): CanvasObject[] =>
    [...nodes].sort((a, b) => sign * collator.compare(label(a), label(b))).flatMap((n) => (n.group ? walk(n.children) : n.members));
  return walk(layerTree(objects));
}

/**
 * A name for a narrow row: the end is kept apart so that, when the name is cut, it is cut in the middle ("dark-s01e01-frame_…0003.png")
 * and the part that tells similar names apart (a number, an extension) stays visible. The text of the two parts is the whole name.
 */
export function splitName(text: string): string {
  const keep = 9;
  if (text.length <= keep + 5) return esc(text);
  return `<span class="n-start">${esc(text.slice(0, -keep))}</span><span class="n-end">${esc(text.slice(-keep))}</span>`;
}

/** What a boolean group is called in the list, and its icon (ADR 0103). */
const BOOL_NAME: Record<BoolOp, string> = { union: "Union", intersect: "Intersect", subtract: "Subtract", exclude: "Exclude" };
const boolIcon = (op: BoolOp): string => (op === "union" ? ICONS.squaresUnite : op === "intersect" ? ICONS.squaresIntersect : op === "subtract" ? ICONS.squaresSubtract : ICONS.squaresExclude);

/** Short name of an object for lists and mention labels. */
export function labelOf(o: CanvasObject, names?: ReadonlyMap<string, string>): { icon: string; text: string; swatch?: string } {
  // (an adjustment shape: what it does, not its colour, ADR 0188)
  if (isBackdrop(o)) return { icon: ICONS.adjustShape, text: o.name || `Adjustment ${SHAPE_NAMES[o.shape ?? "path"].toLowerCase()}` };
  if (o.kind === "path" && o.container) return { icon: o.container.comic ? ICONS.comicPanel : ICONS.sheetTool, text: o.name || kindName(o) };
  if (o.kind === "path" && o.params?.link && !o.name) return { icon: ICONS.balloonConnector, text: kindName(o), swatch: inkOf(o).rgb };
  if (o.name) return { icon: o.kind === "stroke" ? ICONS.spline : o.kind === "image" ? ICONS.image : o.kind === "path" ? ICONS.vectorSquare : ICONS.type, text: o.name, ...(o.kind !== "image" ? { swatch: inkOf(o).rgb } : {}) };
  if (o.kind === "stroke") return { icon: ICONS.spline, text: "Stroke", swatch: o.color };
  if (o.kind === "path") return { icon: ICONS.vectorSquare, text: SHAPE_NAMES[o.shape ?? "path"], swatch: inkOf(o).rgb };
  if (o.kind === "image") return { icon: ICONS.image, text: names?.get(o.assetId) || `Image ${o.pixelW}×${o.pixelH}` };
  const plain = plainText(o.md, 28);
  return { icon: ICONS.type, text: plain || "Text", swatch: o.color };
}

export function mountLayersPanel(host: HTMLElement, editor: EditorState, doc: DocumentStore, actions: LayersActions): void {
  const panel = document.createElement("aside");
  panel.className = "layers-panel";
  panel.setAttribute("aria-label", "Layers");
  panel.dataset["testid"] = "layers-panel";
  host.appendChild(panel);
  const open = new Set<string>(); // expanded groups
  let sortOpen = false;
  /** The row a Shift-click takes its range from: the last one clicked. */
  let anchorKey: string | null = null;
  /** Filter by name (shown once there are many layers) and how many rows are drawn so far. */
  let filter = "";
  let limit = MAX_ROWS;
  /** Only the selected rows are listed (flat, front first), and which of them ‹ › last went to. */
  let selOnly = false;
  let jumpAt = -1;
  /** The selection the list was last scrolled to (it follows a new selection once, so it can still be scrolled away from). */
  let shownFor = "";
  let refocusFilter = false;
  let lastSelection = "";
  /** Groups the panel has already listed: a group seen for the first time (just made) opens. */
  const seenGroups = new Set<string>();
  const names = actions.names.map;
  let scheduled = false;
  /** The row being renamed (kept across redraws) and what has been typed. */
  let renaming: { key: string; value: string } | null = null;

  const selectedObjs = (): CanvasObject[] => [...editor.selection].map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o);
  /** Opacity of the selection (the first object's when they differ). */
  const footer = (): string => {
    const sel = selectedObjs();
    if (!sel.length) return ""; // nothing selected: nothing to set (the panel is all list)
    const pct = Math.round((sel[0]?.opacity ?? 1) * 100);
    const blend = sel[0]?.blend ?? "";
    const modes = ["", ...BLEND_MODES].map((m) => `<option value="${m}"${m === blend ? " selected" : ""}>${m ? m.replace(/-/g, " ") : "normal"}</option>`).join("");
    const allHidden = sel.every((o) => o.hidden);
    const allLocked = sel.every((o) => o.locked);
    const actionsRow = `<div class="layers-do" role="group" aria-label="Selected layers">
      <button type="button" data-do="rename"${sel.length === 1 ? "" : " disabled"} title="Rename the selected layer (double-click its name too)">${ICONS.textCursorInput}<span>Rename</span></button>
      <button type="button" data-do="hide" title="Hide the selection">${allHidden ? ICONS.eye : ICONS.eyeOff}<span>${allHidden ? "Show" : "Hide"}</span></button>
      <button type="button" data-do="lock" title="Lock the selection: it is drawn, but cannot be selected">${allLocked ? ICONS.lockKeyholeOpen : ICONS.lockKeyhole}<span>${allLocked ? "Unlock" : "Lock"}</span></button></div>`;
    return `${actionsRow}<label class="layers-blend">Blend <select data-blend ${sel.length ? "" : "disabled"} aria-label="Blend mode of the selection">${modes}</select></label><label class="layers-opacity">Opacity <input type="range" data-opacity min="${MIN_OPACITY * 100}" max="100" step="1" value="${pct}" ${sel.length ? "" : "disabled"} aria-label="Opacity of the selection"> <output>${pct}%</output></label>`;
  };

  /** The opacity slider is held by the pointer. */
  let sliding = false;
  const render = (): void => {
    scheduled = false;
    panel.hidden = !editor.layersOpen;
    if (!editor.layersOpen) return;
    // A name being typed is not redrawn under the cursor (a redraw would end the edit), nor the opacity slider while it is held: a new slider
    // under the pointer would end the drag (issue #2). The panel is drawn when it is let go.
    if ((renaming && panel.querySelector("[data-rename]")) || sliding) return;
    const all = doc.ordered().filter((o) => !isResult(o));
    for (const o of all) if (o.kind === "image") actions.names.get(o.assetId);
    const tree = layerTree(all);
    const partsOf = rowMembersIndex(all); // (once for all the rows)
    for (const g of new Set(all.flatMap((o) => o.groups ?? []))) {
      if (!seenGroups.has(g)) {
        seenGroups.add(g);
        if (editor.selection.size && all.some((o) => editor.selection.has(o.id) && o.groups?.includes(g))) open.add(g);
      }
    }
    let rows = 0;
    /** `last`: the last item of its group; `conts`: for each ancestor below the top, whether its own branch goes on below it (its guide line continues). */
    const row = (n: Node, depth: number, last: boolean, conts: readonly boolean[], inSelected = false): string => {
      if (rows >= limit) return "";
      rows++;
      const first = n.members[0]!;
      const bop = n.group ? first.boolOps?.[n.id] : undefined;
      // (a comic page and its panels are their own kind, ADR 0206: the Panel tool's icon, not a sheet's)
      const comic = n.sheet && (n.sheet.container?.comic ? "Page" : n.sheet.parent !== undefined && (doc.get(n.sheet.parent) as PathObject | undefined)?.container?.comic ? "Panel" : null);
      const lab = n.sheet && comic ? { icon: ICONS.comicPanel, text: n.sheet.name ?? comic, swatch: undefined } : n.sheet ? { icon: ICONS.sheetTool, text: n.sheet.name ?? "Sheet", swatch: undefined } : n.group ? { ...groupLabel(first, n.id, n.members.length), swatch: undefined } : labelOf(first, names);
      const selected = n.members.every((m) => editor.selection.has(m.id));
      const hidden = n.members.every((m) => m.hidden);
      const locked = n.members.every((m) => m.locked);
      // (a row whose parts are hidden or locked on their own, a balloon's words say, shows it too, and its button shows or unlocks them all)
      // (its parts as the shared rule has them: words and connectors are no members of the tree's row, doc/belongs.ts)
      const parts = partsOf(n.id);
      const partHidden = !hidden && parts.some((m) => m.hidden);
      const partLocked = !locked && parts.some((m) => m.locked);
      const expanded = n.group && open.has(n.id);
      const key = n.group ? n.id : first.id;
      const head = `<li role="treeitem" ${n.group ? `aria-expanded="${expanded}"` : ""} aria-selected="${selected}" class="layer tree-row${n.group ? " is-group" : ""}${selected ? (inSelected ? " is-in-selected" : " is-selected") : ""}${hidden ? " is-hidden" : ""}${locked ? " is-locked" : ""}" data-key="${key}" data-ids="${n.members.map((m) => m.id).join(",")}" data-group="${n.group}" draggable="true" style="--depth:${depth}">
        ${treeGuides(depth, last, conts)}${treeSlot({ hasKids: !!n.group, open: !!expanded }, "data-twist")}
        <span class="layer-icon">${lab.icon}</span>${lab.swatch ? `<span class="layer-swatch" style="background:${swatchBackground(lab.swatch)}"></span>` : ""}
        ${renaming?.key === key ? `<input class="layer-rename" data-rename maxlength="${MAX_NAME_LENGTH}" value="${esc(renaming.value)}" aria-label="Layer name">` : `<span class="layer-name" title="${esc([...(first.groups ?? []).slice(0, n.group && !n.sheet ? first.groups!.indexOf(n.id) : undefined).map((g) => first.groupNames?.[g] ?? "Group"), lab.text].join(" › "))} (double-click to rename)">${splitName(lab.text)}</span>${n.group ? `<span class="layer-count" title="${plural(n.members.length, "item")} inside">${n.members.length}</span>` : ""}`}
        ${n.sheet ? `<button type="button" class="layer-state layer-clip" data-clip aria-pressed="${n.sheet.container!.clip}" aria-label="Clip content of ${esc(lab.text)}" title="${n.sheet.container!.clip ? "Clipping: what is outside the sheet is hidden. Click to show it" : "Not clipping: click to hide what is outside the sheet"}">${ICONS.scissorsLineDashed}</button><button type="button" class="layer-state" data-auto-layout aria-pressed="${!!n.sheet.container!.layout}" aria-label="Auto layout of ${esc(lab.text)}" title="${n.sheet.container!.layout ? `Auto layout: what is on it is laid out as a ${n.sheet.container!.layout.flow}. Click to turn it off` : "Click to lay out what is on it: a row, a column, a wrap or a grid (Shift+A)"}">${ICONS.autoLayout}</button>` : ""}${hidden || partHidden ? `<button type="button" class="layer-state" data-eye aria-pressed="true" aria-label="${partHidden ? "Show the hidden parts of" : "Show"} ${esc(lab.text)}" title="${partHidden ? "Partly hidden: show all of it" : "Hidden: show it"}">${ICONS.eyeOff}</button>` : ""}${locked || partLocked ? `<button type="button" class="layer-state" data-lock aria-pressed="true" aria-label="${partLocked ? "Unlock the locked parts of" : "Unlock"} ${esc(lab.text)}" title="${partLocked ? "Partly locked: unlock all of it" : "Locked: unlock it"}">${ICONS.lockKeyhole}</button>` : ""}
      </li>`;
      return head + (expanded ? n.children.map((c, i) => row(c, depth + 1, i === n.children.length - 1, depth >= 1 ? [...conts, !last] : conts, selected)).join("") : "");
    };
    // Filtering lists the matching items flat, front first (a group matches by its name or any of its groups' names).
    const q = filter.trim().toLowerCase();
    const only = selOnly && editor.selection.size > 0;
    const shownTree: Node[] = q || only
      ? [...all]
          .sort((a, b) => b.z - a.z || (a.id < b.id ? 1 : -1))
          .filter((o) => !only || editor.selection.has(o.id))
          .filter((o) => !q || `${labelOf(o, names).text} ${(o.groups ?? []).map((g) => o.groupNames?.[g] ?? "").join(" ")}`.toLowerCase().includes(q))
          .map((o): Node => ({ id: o.id, group: false, members: [o], children: [], z: o.z }))
      : tree;
    const list = shownTree.map((n) => row(n, 0, false, [])).join("");
    redraw(panel, panelHtml({
      title: "Layers",
      count: all.length,
      tools: `<button type="button" class="layer-btn" data-sort-toggle aria-pressed="${sortOpen}" aria-expanded="${sortOpen}" aria-label="Sort the layers by name" title="Sort the layers by name">${ICONS.arrowDownAZ}</button>
          <button type="button" class="layer-btn" data-fold-all aria-label="${tree.some((n) => n.group && !open.has(n.id)) ? "Expand all groups" : "Collapse all groups"}" title="${tree.some((n) => n.group && !open.has(n.id)) ? "Expand all groups" : "Collapse all groups"}">${tree.some((n) => n.group && !open.has(n.id)) ? ICONS.chevronsUpDown : ICONS.chevronsDownUp}</button>`,
      sub: `${editor.selection.size ? `<div class="layers-picks" role="group" aria-label="The selection in the list"><span>${editor.selection.size} selected</span>
        <button type="button" class="layer-btn" data-jump="-1" data-view-state aria-label="Previous selected" title="Previous selected: shown in the list">${ICONS.chevronUp}</button>
        <button type="button" class="layer-btn" data-jump="1" data-view-state aria-label="Next selected" title="Next selected: shown in the list">${ICONS.chevronDown}</button>
        <button type="button" class="layers-only" data-sel-only data-view-state aria-pressed="${selOnly}" title="List only what is selected, hiding the rows between">Selected only</button></div>` : ""}${all.length > 12 || filter ? `<div class="layers-filter"><input type="search" data-layers-filter placeholder="Filter ${plural(all.length, "layer")} by name" aria-label="Filter the layers by name" autocomplete="off" value="${esc(filter)}"></div>` : ""}${sortOpen ? `<div class="layers-sort" role="group" aria-label="Sort by name"><span>Sort by name</span><button type="button" data-sort="asc">A to Z</button><button type="button" data-sort="desc">Z to A</button><small>Only the stacking order changes; nothing moves on the canvas.</small></div>` : ""}`,
      body: `<ul role="tree" aria-label="Objects, front to back">${list || `<li class="layers-empty">${q ? "No layer has that name." : "Nothing on this canvas yet."}</li>`}${rows >= limit ? `<li class="layers-more-row">${showMoreButton({ attrs: "data-more", label: `Show ${MAX_ROWS} more rows` })}</li>` : ""}</ul>`,
      foot: footer(),
    }));
    // A new selection is shown in the list once (its sheets and groups were opened): its last picked row, the rows after the first
    // drawn ones brought in when it is further down.
    const selKey = [...editor.selection].join(",");
    if (selKey !== shownFor) {
      const last = [...editor.selection].at(-1);
      const li = last ? rowOf(last) : null;
      if (last && !li && rows >= limit && limit < all.length) {
        limit += MAX_ROWS;
        return render();
      }
      shownFor = selKey;
      jumpAt = -1;
      li?.scrollIntoView({ block: "nearest" });
    }
    if (refocusFilter) {
      refocusFilter = false;
      const f = panel.querySelector<HTMLInputElement>("[data-layers-filter]");
      if (f) {
        f.focus();
        f.setSelectionRange(f.value.length, f.value.length);
      }
    }
    if (renaming) {
      const input = panel.querySelector<HTMLInputElement>("[data-rename]");
      if (input && document.activeElement !== input) {
        input.focus();
        input.select();
      }
    }
  };
  /** The row that shows this object: its own, or the closed group's or sheet's it is in. */
  const rowOf = (id: string): HTMLElement | null => {
    const o = doc.get(id);
    for (const k of [id, ...(o?.groups ?? []).slice().reverse(), ...(o ? ancestorsOf((x) => doc.get(x), o).map((f) => f.id) : [])]) {
      const li = panel.querySelector<HTMLElement>(`li.layer[data-key="${CSS.escape(k)}"]`);
      if (li) return li;
    }
    return null;
  };
  const schedule = (): void => {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(render);
    }
  };
  actions.names.subscribe(schedule);
  // A newly selected item deep in groups is shown: its groups open (once per selection, so they can still be closed). Noted on every
  // change of the selection, not at drawing time, so a quick deselect and reselect is never missed.
  const noteSelection = (): void => {
    const selKey = [...editor.selection].sort().join(",");
    if (selKey === lastSelection) return;
    lastSelection = selKey;
    for (const id of editor.selection) {
      const o = doc.get(id);
      for (const g of o?.groups ?? []) open.add(g);
      if (o) for (const f of ancestorsOf((x) => doc.get(x), o)) for (const k of [f.id, ...(f.groups ?? [])]) open.add(k); // (a picked object's sheets open to show it)
    }
  };
  doc.subscribe(schedule);
  // (only what the list shows: the selection, and whether it is open. A marquee or a drag changes the editor at every move, and with
  // thousands of layers a redraw at each frame made them lag.)
  let drawnOpen = editor.layersOpen;
  editor.subscribe(() => {
    const before = lastSelection;
    noteSelection();
    if (lastSelection === before && editor.layersOpen === drawnOpen) return;
    drawnOpen = editor.layersOpen;
    schedule();
  });
  render();

  /** What a row is: an object (a sheet with what is on it), a group's members, with what belongs to them (one rule with moving rows: doc/layer-move.ts). */
  const members = (key: string): CanvasObject[] => rowMembers(doc.ordered(), key);

  const endRename = (commit: boolean): void => {
    const r = renaming;
    if (!r) return;
    renaming = null;
    if (commit) pressCommand("layer.rename", { key: r.key, name: r.value });
    render();
  };
  // Two quick presses on the same name start a rename. Not `dblclick`: the first press selects the row, the panel redraws its rows, and
  // Firefox does not dispatch `dblclick` on elements replaced between the two clicks.
  let lastPress: { key: string; at: number } | null = null;
  let startRename: { key: string; value: string } | null = null;
  // A press on another canvas (or before a document was loaded) never counts as the first press of a double press.
  doc.subscribe((source) => {
    if (source === "load") lastPress = null;
  });
  let renameOpenedAt = 0;
  // commands: view.fitSelection (two presses on an icon, the first having selected its row); (two on a name open its rename box)
  panel.addEventListener("pointerdown", (e) => {
    startRename = null;
    const icon = (e.target as HTMLElement).closest(".layer-icon")?.closest<HTMLElement>("li.layer")?.dataset["key"];
    if (icon) {
      const now = performance.now();
      if (lastPress?.key === `icon:${icon}` && now - lastPress.at < 500) {
        lastPress = null;
        pressCommand("view.fitSelection");
      } else lastPress = { key: `icon:${icon}`, at: now };
      return;
    }
    const name = (e.target as HTMLElement).closest(".layer-name");
    const li = name?.closest<HTMLElement>("li.layer");
    if (!name || !li) return;
    const key = li.dataset["key"]!;
    const now = performance.now();
    if (lastPress && lastPress.key === key && now - lastPress.at < 500) {
      lastPress = null;
      // Started when this press ends: focusing now would be undone by the press's own focus change.
      startRename = { key, value: name.textContent ?? "" };
    } else lastPress = { key, at: now };
  });
  // Not on `click`: Firefox sends none when the rows were redrawn between press and release.
  // view-state: (two presses on a name open its rename box)
  panel.addEventListener("pointerup", () => {
    if (!startRename) return;
    renaming = startRename;
    startRename = null;
    renameOpenedAt = performance.now();
    render();
  });
  // commands: layer.rename (endRename presses it); Escape empties the filter
  panel.addEventListener("keydown", (e) => {
    const filterInput = e.target as HTMLInputElement;
    if (filterInput.matches?.("[data-layers-filter]")) {
      e.stopPropagation();
      if (e.key === "Escape" && filter) {
        filter = "";
        refocusFilter = true;
        render();
      }
      return;
    }
    if (!(e.target as HTMLElement).matches("[data-rename]")) return;
    e.stopPropagation();
    if (e.key === "Enter") endRename(true);
    else if (e.key === "Escape") endRename(false);
    else if (e.key === "Tab" && renaming) {
      // Tab: on to the next row's name (Shift+Tab: the one before)
      e.preventDefault();
      const rows = [...panel.querySelectorAll<HTMLElement>("li.layer")], at = rows.findIndex((r) => r.dataset["key"] === renaming!.key);
      const next = rows[at + (e.shiftKey ? -1 : 1)];
      endRename(true);
      if (at < 0 || !next) return;
      renaming = { key: next.dataset["key"]!, value: next.querySelector(".layer-name")?.textContent ?? "" };
      renameOpenedAt = performance.now();
      render();
    }
  });
  // commands: layer.rename (endRename presses it)
  panel.addEventListener("focusout", (e) => {
    const input = e.target as HTMLInputElement;
    if (!input.matches("[data-rename]")) return;
    // The press that opened the box can still move focus away a moment later (Firefox): take it back instead of ending the edit.
    if (performance.now() - renameOpenedAt < 250 && input.isConnected) {
      setTimeout(() => input.isConnected && input.focus(), 0);
      return;
    }
    endRename(true);
  });
  // The opacity slider held: the panel waits for it (see render).
  // view-state: (the panel waits while its opacity slider is held)
  panel.addEventListener("pointerdown", (e) => void ((e.target as Element).closest("[data-opacity]") && (sliding = true)));
  for (const type of ["pointerup", "pointercancel"])
    // view-state: (the panel waits while its opacity slider is held)
    window.addEventListener(type, () => {
      if (!sliding) return;
      sliding = false;
      schedule();
    });
  // The layers' commands (ADR 0205): the panel's buttons, its rows' switches and its drags run them, as the palette, a macro and an outside caller do.
  const IDS: OptionSpec = { name: "ids", type: "ids", doc: "the items (default: the selection)", required: false };
  /** Faded or blended together, where the items would be each by itself. */
  const AS_ONE: OptionSpec = { name: "as", type: "choice", doc: "each (default), or group: all of them as one picture, so nothing shows through where they overlap; they are then on a sheet with no paint of its own (its id is in the answer), moved and picked as one, taken apart by edit.releaseSheet", choices: ["each", "group"] };
  const oneLook = (o: Options, look: { opacity?: number; blend?: BlendMode | null }): Result => { const r = actions.setLookAsOne(idsOf(o), look); return typeof r === "string" ? { ok: false, error: r } : { ok: true, value: { group: r.holder } }; };
  const idsOf = (o: Options): string[] => (o["ids"] as string[] | undefined) ?? [...editor.selection];
  const lc = (id: string, title: string, hint: string, options: readonly OptionSpec[], exec: NonNullable<Command["exec"]>): Command => ({ id, group: "Layers", kind: "layer", title, hint, risk: "edit", options, why: () => null, exec });
  const sheetOf = (o: Options): string | null => { const f = doc.get(String(o["id"])); return isContainer(f) ? f.id : null; };
  commands.setProvider("layers", () => [
    lc("layer.setHidden", "Hide or show items", "On this canvas", [IDS, { name: "hidden", type: "boolean", doc: "hidden, or shown", required: true }], (o) => actions.setFlagOn(idsOf(o), "hidden", o["hidden"] === true)),
    lc("layer.setLocked", "Lock or unlock items", "So they cannot be moved, or can", [IDS, { name: "locked", type: "boolean", doc: "locked, or not", required: true }], (o) => actions.setFlagOn(idsOf(o), "locked", o["locked"] === true)),
    lc("layer.setOpacity", "Set the opacity", "Of the items, from 0 to 1", [IDS, { name: "opacity", type: "number", doc: "0 (clear) to 1 (solid)", required: true, min: 0, max: 1 }, AS_ONE, { name: "live", type: "boolean", doc: "a step while dragging" }], (o) => o["as"] === "group" ? oneLook(o, { opacity: Number(o["opacity"]) }) : actions.setOpacity(idsOf(o), Number(o["opacity"]), o["live"] !== true)),
    lc("layer.setBlend", "Set the blend mode", "How the items mix with what is under them", [IDS, { name: "blend", type: "choice", doc: "a blend mode, or normal", required: true, choices: ["normal", ...BLEND_MODES] }, AS_ONE], (o) => o["as"] === "group" ? oneLook(o, { blend: o["blend"] === "normal" ? null : (o["blend"] as BlendMode) }) : actions.setBlend(idsOf(o), o["blend"] === "normal" ? null : (o["blend"] as BlendMode))),
    lc("layer.setClip", "Clip the sheet", "What is on it shows only inside it, or all of it", [{ name: "id", type: "id", doc: "the sheet", required: true }, { name: "clip", type: "boolean", doc: "clip, or not", required: true }], (o) => { const id = sheetOf(o); if (!id) return { ok: false, error: "That is not a sheet." }; actions.setClip(id, o["clip"] === true); return { ok: true }; }),
    lc("layer.setAutoLayout", "Auto layout on a sheet", "On or off", [{ name: "id", type: "id", doc: "the sheet", required: true }, { name: "on", type: "boolean", doc: "on, or off", required: true }], (o) => { const id = sheetOf(o); if (!id) return { ok: false, error: "That is not a sheet." }; actions.setLayout(id, o["on"] === true); return { ok: true }; }),
    lc("layer.sortByName", "Sort the layers by name", "A to Z, or Z to A", [{ name: "dir", type: "choice", doc: "asc or desc", required: true, choices: ["asc", "desc"] }], (o) => { const dir = o["dir"] === "desc" ? "desc" : "asc"; actions.setOrder(sortedByName(doc.ordered(), names, dir).map((x) => x.id), `Sort layers by name, ${dir === "asc" ? "A to Z" : "Z to A"}`); }),
    lc("layer.rename", "Rename a layer", "Its name in the Layers list", [{ name: "key", type: "id", doc: "the item or group", required: true }, { name: "name", type: "text", doc: "the new name", required: true }], (o) => actions.rename(String(o["key"]), String(o["name"]))),
    lc("layer.move", "Move layers", "Over, under or inside another", [{ name: "keys", type: "ids", doc: "the items or groups", required: true }, { name: "target", type: "id", doc: "the item or group they go by", required: true }, { name: "place", type: "choice", doc: "before or above: just over it, as it stands higher in the layers; after or below: just under it; inside: into that group or sheet, on top", required: true, choices: ["above", "below", "before", "after", "inside"] }], (o) => actions.moveLayers(o["keys"] as string[], String(o["target"]), ({ above: "before", below: "after" } as Record<string, LayerPlace>)[String(o["place"])] ?? (o["place"] as LayerPlace))),
  ]);
  // commands: (the opacity runs layer.setOpacity; a name and the filter are typed)
  panel.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.matches("[data-rename]") && renaming) renaming.value = t.value;
    if (t.matches("[data-layers-filter]")) {
      filter = t.value;
      limit = MAX_ROWS;
      refocusFilter = true;
      render();
    }
    if (t.matches("[data-opacity]")) {
      t.parentElement!.querySelector("output")!.textContent = `${t.value}%`;
      pressCommand("layer.setOpacity", { opacity: Number(t.value) / 100, live: true }); // live: the canvas follows the slider
    }
  });
  // `change` fires once, when the slider is released: one undo step per drag.
  panel.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.matches("[data-opacity]")) pressCommand("layer.setOpacity", { opacity: Number(t.value) / 100 });
    if (t.matches("[data-blend]")) pressCommand("layer.setBlend", { blend: t.value || "normal" });
  });

  // Pointing at a row (or tabbing to it) shows the outline of what it stands for on the canvas, whatever its paint (interaction/reveal.ts).
  const revealOf = (e: Event): void => {
    const row = (e.target as HTMLElement).closest<HTMLElement>("li.layer");
    revealRow(editor, row?.dataset["ids"] ? new Set(row.dataset["ids"].split(",")) : null);
  };
  panel.addEventListener("pointerover", revealOf);
  panel.addEventListener("focusin", revealOf);
  panel.addEventListener("pointerleave", () => revealRow(editor, null));
  // view-state: (the row shown on the canvas goes)
  panel.addEventListener("focusout", () => revealRow(editor, null));
  panel.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    // view-state: (‹ › go to the selected rows one by one, front to back; Selected only hides the rows between: the selection is not changed)
    const jump = t.closest<HTMLElement>("[data-jump]");
    if (jump) {
      const picked = doc.ordered().filter((o) => editor.selection.has(o.id)).reverse();
      if (!picked.length) return;
      const dir = Number(jump.dataset["jump"]);
      jumpAt = jumpAt < 0 ? (dir > 0 ? 0 : picked.length - 1) : (jumpAt + dir + picked.length) % picked.length;
      const o = picked[jumpAt]!;
      for (const g of o.groups ?? []) open.add(g);
      for (const f of ancestorsOf((x) => doc.get(x), o)) for (const k of [f.id, ...(f.groups ?? [])]) open.add(k);
      render();
      if (!rowOf(o.id) && limit < doc.size) {
        limit = doc.size; // (further down than the rows drawn: all of them, as Show more would)
        render();
      }
      rowOf(o.id)?.scrollIntoView({ block: "center" });
      return;
    }
    if (t.closest("[data-sel-only]")) {
      selOnly = !selOnly;
      shownFor = ""; // (back to every row: the last picked one is shown again)
      render();
      return;
    }
    const doBtn = t.closest<HTMLButtonElement>("[data-do]");
    if (doBtn && !doBtn.disabled) {
      const sel = selectedObjs();
      const ids = sel.map((o) => o.id);
      if (doBtn.dataset["do"] === "rename" && sel.length === 1) {
        const o = sel[0]!;
        renaming = { key: o.id, value: labelOf(o, names).text };
        render();
      } else if (doBtn.dataset["do"] === "hide") pressCommand("layer.setHidden", { ids, hidden: !sel.every((o) => o.hidden) });
      else if (doBtn.dataset["do"] === "lock") pressCommand("layer.setLocked", { ids, locked: !sel.every((o) => o.locked) });
      return;
    }
    if (t.closest("[data-more]")) {
      limit += MAX_ROWS;
      render();
      return;
    }
    if (t.closest("[data-sort-toggle]")) {
      sortOpen = !sortOpen;
      render();
      return;
    }
    const sortBtn = t.closest<HTMLElement>("[data-sort]");
    if (sortBtn) {
      pressCommand("layer.sortByName", { dir: sortBtn.dataset["sort"] === "desc" ? "desc" : "asc" });
      sortOpen = false;
      render();
      return;
    }
    if (t.closest("[data-fold-all]")) {
      const groups = new Set(doc.ordered().flatMap((o) => [...(o.groups ?? []), ...(isContainer(o) ? [o.id] : [])]));
      if ([...groups].some((g) => !open.has(g))) for (const g of groups) open.add(g);
      else open.clear();
      render();
      return;
    }
    if (t.closest("[data-close]")) return void pressCommand("panel.layers");
    const li = t.closest<HTMLElement>("li.layer");
    if (!li) {
      // (the empty room under the rows: nothing selected, as on the canvas)
      if (t.closest("[role=tree]") || t.matches(".panel-body")) pressCommand("select.items", { ids: [] });
      return;
    }
    const key = li.dataset["key"]!;
    const objs = members(key);

    if (t.closest("[data-twist]")) {
      // (Alt: all that is in it too)
      const inIt = [key, ...(e.altKey ? objs.flatMap((o) => [...(o.groups ?? []), ...(isContainer(o) ? [o.id] : [])]).filter((k) => !doc.get(li.dataset["ids"]!.split(",")[0]!)?.groups?.slice(0, -1).includes(k)) : [])];
      const was = open.has(key);
      for (const k of inIt) was ? open.delete(k) : open.add(k);
      render();
    } else if (t.closest("[data-clip]")) {
      const f = doc.get(key);
      if (isContainer(f)) pressCommand("layer.setClip", { id: f.id, clip: !f.container.clip });
    } else if (t.closest("[data-auto-layout]")) {
      const f = doc.get(key);
      if (isContainer(f)) pressCommand("layer.setAutoLayout", { id: f.id, on: !f.container.layout });
    } else if (t.closest("[data-eye]")) {
      pressCommand("layer.setHidden", { ids: objs.map((o) => o.id), hidden: !objs.some((o) => o.hidden) }); // (any part hidden: all shown)
    } else if (t.closest("[data-lock]")) {
      pressCommand("layer.setLocked", { ids: objs.map((o) => o.id), locked: !objs.some((o) => o.locked) });
    } else {
      // A shape inside a boolean group is edited from inside it: its row takes you in (the group itself and everything else, out).
      const inside = !li.dataset["group"] || li.dataset["group"] === "false" ? objs[0] : undefined;
      editor.entered = inside && isBoolMember(inside) ? [...(inside.groups ?? [])] : [];
      const ids = objs.filter((o) => !o.hidden).map((o) => o.id);
      const rowKeys = [...panel.querySelectorAll<HTMLElement>("li.layer")].map((l) => l.dataset["key"]!);
      if (e.shiftKey && anchorKey && rowKeys.includes(anchorKey) && rowKeys.includes(key)) {
        // Shift: every row from the last one clicked to this one, as shown (Ctrl+Shift adds them to what is selected).
        const a = rowKeys.indexOf(anchorKey);
        const b = rowKeys.indexOf(key);
        const range = rowKeys.slice(Math.min(a, b), Math.max(a, b) + 1).flatMap((k) => members(k).filter((o) => !o.hidden).map((o) => o.id));
        pressCommand("select.items", { ids: range, add: e.ctrlKey || e.metaKey });
      } else if (e.ctrlKey || e.metaKey) {
        // Ctrl or Cmd: this row in or out of the selection.
        const all = ids.length > 0 && ids.every((id) => editor.selection.has(id));
        pressCommand("select.items", { ids: all ? [...editor.selection].filter((id) => !ids.includes(id)) : [...editor.selection, ...ids] });
        anchorKey = key;
      } else {
        pressCommand("select.items", { ids });
        anchorKey = key;
      }
    }
  });

  // Drag a row: dropped on the top quarter of another row it goes before it (in front), on the bottom quarter after it; on the middle of a
  // group, a boolean group or a sheet it goes inside. Into or out of any of them, as deep as their limits allow (doc/layer-move.ts).
  // A row of the selection carries all of it.
  let draggedKey: string | null = null;
  const draggedKeys = (): string[] => {
    const tops = [...panel.querySelectorAll<HTMLElement>("li.layer.is-selected")].map((l) => l.dataset["key"]!);
    const li = panel.querySelector<HTMLElement>(`li.layer[data-key="${CSS.escape(draggedKey!)}"]`);
    return li?.classList.contains("is-selected") ? tops : [draggedKey!];
  };
  /** Held over a closed row that holds others, a drag opens it. */
  let holdOpen: { key: string; timer: number } | null = null;
  const dropHold = (): void => {
    if (holdOpen) window.clearTimeout(holdOpen.timer);
    holdOpen = null;
  };
  let marked: HTMLElement | null = null;
  const unmark = (): void => {
    marked?.classList.remove("is-drop-before", "is-drop-after", "drop-zone", "is-drop-target");
    marked = null;
  };
  const placeAt = (li: HTMLElement, y: number): LayerPlace => {
    const r = li.getBoundingClientRect();
    const f = (y - r.top) / (r.height || 1);
    const holds = rowHolds(doc.ordered(), li.dataset["key"]!);
    return holds ? (f < 0.25 ? "before" : f > 0.75 ? "after" : "inside") : f < 0.5 ? "before" : "after";
  };
  panel.addEventListener("dragstart", (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>("li.layer");
    if (!li) return;
    draggedKey = li.dataset["key"]!;
    e.dataTransfer?.setData("text/plain", draggedKey);
  });
  panel.addEventListener("dragover", (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>("li.layer");
    if (!draggedKey || !li || draggedKeys().includes(li.dataset["key"]!)) return dropHold(), unmark();
    e.preventDefault();
    const place = placeAt(li, e.clientY);
    const over = li.dataset["key"]!;
    if (place === "inside" && li.getAttribute("aria-expanded") === "false") {
      if (holdOpen?.key !== over) {
        dropHold();
        holdOpen = { key: over, timer: window.setTimeout(() => { open.add(over); render(); }, 600) };
      }
    } else dropHold();
    if (marked !== li) unmark();
    marked = li;
    li.classList.toggle("is-drop-before", place === "before");
    li.classList.toggle("is-drop-after", place === "after");
    li.classList.toggle("drop-zone", place === "inside");
    li.classList.toggle("is-drop-target", place === "inside");
  });
  panel.addEventListener("dragleave", (e) => {
    if (!(e.relatedTarget instanceof Node && panel.contains(e.relatedTarget))) unmark();
  });
  // view-state: (a layer's drag ends)
  panel.addEventListener("dragend", () => {
    dropHold();
    unmark();
    draggedKey = null;
  });
  panel.addEventListener("drop", (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>("li.layer");
    const keys = draggedKey ? draggedKeys() : [];
    dropHold();
    unmark();
    draggedKey = null;
    if (!li || !keys.length || keys.includes(li.dataset["key"]!)) return;
    e.preventDefault();
    pressCommand("layer.move", { keys, target: li.dataset["key"]!, place: placeAt(li, e.clientY) });
  });
}
