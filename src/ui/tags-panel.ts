import { askTagName } from "./tag-name-dialog";
import type { EditorState } from "../app/editor-state";
import type { DocumentStore } from "../doc/document-store";
import { MAX_TAG_TEXT } from "../assets/asset-catalog";
import { esc } from "./format";
import { ICONS } from "./icons";
import { panelHtml } from "./panel";
import { moreButton, openMoreMenu } from "./more-menu";
import { commands, pressCommand } from "../commands/registry";
import type { Command, OptionSpec, Risk } from "../commands/types";

/**
 * Floating Tags panel (ADR 0076): the in-canvas tags (ADR 0062) in one place, next to Layers and Bookmarks.
 *  - On the selection: the tags the selected objects carry (× takes one off), a box to add more (a comma separates several), and the other
 *    tags of this canvas as one-press suggestions.
 *  - On this canvas: every tag with how many items carry it. Press a tag to select those items (Shift or Ctrl adds them to the selection);
 *    its ⋯ menu renames or deletes it on every canvas (ADR 0070).
 * Hidden by default, like the other panels.
 */
export interface TagsActions {
  /** Add or remove in-canvas tags on objects. */
  tag(ids: readonly string[], change: { add?: readonly string[]; remove?: readonly string[] }): Promise<void> | void;
  /** Rename or delete an in-canvas tag on every canvas of the workspace (ADR 0070); delete asks first. */
  renameTag(from: string, to: string): Promise<void> | void;
  deleteTag(tag: string): Promise<void> | void;
}

const SUGGESTIONS = 8;
/** Show the filter box when there are more tags than this. */
const FILTER_FROM = 8;

export function mountTagsPanel(host: HTMLElement, editor: EditorState, doc: DocumentStore, actions: TagsActions): { focusAdd(): void } {
  const panel = document.createElement("aside");
  panel.className = "layers-panel tags-panel";
  panel.setAttribute("aria-label", "Tags");
  panel.dataset["testid"] = "tags-panel";
  host.appendChild(panel);
  let scheduled = false;
  let filter = "";
  /** The tag being renamed (lower-cased) and the text typed so far. */
  /** The box that had the focus before a redraw, so typing carries on (a name or a tag being typed is never redrawn under the cursor). */
  let refocus: string | null = null;

  const render = (): void => {
    scheduled = false;
    panel.hidden = !editor.tagsOpen;
    if (!editor.tagsOpen) return;
    const active = document.activeElement as HTMLInputElement | null;
    if (active && panel.contains(active) && active.matches("input")) {
      if (active.value) return;
      refocus = ["data-tag-add", "data-tag-filter"].find((a) => active.hasAttribute(a)) ?? null;
    }
    // Every tag of this canvas, as first spelled, with the items that carry it.
    const tags = new Map<string, { label: string; ids: string[] }>();
    for (const o of doc.ordered()) {
      for (const t of o.tags ?? []) {
        const e = tags.get(t.toLowerCase()) ?? { label: t, ids: [] };
        e.ids.push(o.id);
        tags.set(t.toLowerCase(), e);
      }
    }
    const sel = [...editor.selection].map((id) => doc.get(id)).filter((o): o is NonNullable<typeof o> => !!o);
    const onSel = new Map<string, number>();
    for (const o of sel) for (const t of o.tags ?? []) onSel.set(t.toLowerCase(), (onSel.get(t.toLowerCase()) ?? 0) + 1);
    const sorted = [...tags].sort((a, b) => a[1].label.localeCompare(b[1].label));
    const chips = sorted
      .filter(([k]) => onSel.has(k))
      .map(([k, e]) => {
        const n = onSel.get(k)!;
        const partial = n < sel.length;
        return `<span class="tag-chip${partial ? " is-partial" : ""}" title="${partial ? `On ${n} of the ${sel.length} selected objects` : "On every selected object"}">#${esc(e.label)}<button type="button" data-untag="${esc(e.label)}" aria-label="Remove tag ${esc(e.label)} from the selection">×</button></span>`;
      })
      .join("");
    const free = sorted.filter(([k]) => (onSel.get(k) ?? 0) < sel.length).slice(0, SUGGESTIONS);
    const suggest = sel.length
      ? free.map(([, e]) => `<button type="button" class="tag-chip is-suggest" data-add-tag="${esc(e.label)}" aria-label="Add the tag ${esc(e.label)} to the selection">+ #${esc(e.label)}</button>`).join("")
      : "";
    const q = filter.trim().toLowerCase();
    const shown = sorted.filter(([k]) => !q || k.includes(q.replace(/^#/, "")));
    const rows = shown
      .map(([k, e]) =>
        `<li class="tag-row"><button type="button" class="tag-row-main" data-select-tag="${esc(k)}" aria-label="Select the ${e.ids.length} object${e.ids.length === 1 ? "" : "s"} tagged ${esc(e.label)}" title="Select tagged objects (Shift: add them to the selection)"><span class="tag-row-name">#${esc(e.label)}</span><span class="tag-row-n">${e.ids.length}</span></button>${moreButton(`More actions for tag ${e.label}`, `data-tag-more="${esc(e.label)}"`)}</li>`,
      )
      .join("");
    panel.innerHTML = panelHtml({
      title: "Tags",
      count: tags.size,
      body: `<div class="tags-body">
        <section class="layers-tags" data-testid="canvas-tags" aria-label="Tags of the selection">
          <h3>${sel.length ? `On the selection <span class="tags-sub">${sel.length} object${sel.length === 1 ? "" : "s"}</span>` : "On the selection"}</h3>
          ${sel.length ? "" : `<p class="tags-hint">Select objects on the canvas to tag them.</p>`}
          <div class="tag-chips">${chips}<input class="tag-input" data-tag-add list="tags-suggest" placeholder="${sel.length ? "Add a tag" : "Select objects to tag"}" aria-label="Add a tag to the selection" maxlength="${MAX_TAG_TEXT}" ${sel.length ? "" : "disabled"}><datalist id="tags-suggest">${free.map(([, e]) => `<option value="${esc(e.label)}">`).join("")}</datalist></div>
          ${suggest ? `<div class="tag-chips tags-suggest">${suggest}</div>` : ""}
          <p class="tags-rules">Tags use letters, numbers, <code>_</code> <code>-</code> and <code>/</code> (<code>project/design</code> is nested). No spaces.</p>
        </section>
        <section class="tags-canvas" aria-label="Tags on this canvas">
          <h3>On this canvas</h3>
          ${tags.size > FILTER_FROM ? `<div class="layers-filter"><input data-tag-filter type="search" placeholder="Filter ${tags.size} tags" aria-label="Filter the tags of this canvas" autocomplete="off" value="${esc(filter)}"></div>` : ""}
          <ul aria-label="Tags on this canvas">${rows || `<li class="layers-empty">${tags.size ? "No tag matches." : "No tags yet. Select objects and add one above."}</li>`}</ul>
        </section>
      </div>`,
    });
    if (refocus) {
      const el = panel.querySelector<HTMLInputElement>(`[${refocus}]`);
      el?.focus();
      refocus = null;
    }
  };
  const schedule = (): void => {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(render);
    }
  };
  editor.subscribe(schedule);
  render();

  // The tags' commands (ADR 0205): the panel's chips and menus run them, as the palette, a macro and an outside caller do.
  const TAG: OptionSpec = { name: "tag", type: "text", doc: "the tag", required: true };
  const tagged = (tag: string): string[] => doc.ordered().filter((o) => (o.tags ?? []).some((x) => x.toLowerCase() === tag.toLowerCase())).map((o) => o.id);
  const tc = (id: string, title: string, hint: string, risk: Risk, options: readonly OptionSpec[], exec: NonNullable<Command["exec"]>): Command => ({ id, group: "Tags", kind: "tag", title, hint, risk, options, why: () => null, exec });
  commands.setProvider("tags", () => [
    tc("tag.add", "Tag items", "One tag on the items", "edit", [TAG, { name: "ids", type: "ids", doc: "the items (default: the selection)" }], (o) => actions.tag((o["ids"] as string[] | undefined) ?? [...editor.selection], { add: [String(o["tag"])] })),
    tc("tag.remove", "Untag items", "Take a tag off the items", "edit", [TAG, { name: "ids", type: "ids", doc: "the items (default: the selection)" }], (o) => actions.tag((o["ids"] as string[] | undefined) ?? [...editor.selection], { remove: [String(o["tag"])] })),
    tc("tag.select", "Select by tag", "Everything with the tag", "edit", [TAG, { name: "add", type: "boolean", doc: "add them to what is selected" }], (o) => { editor.entered = []; editor.select(tagged(String(o["tag"])), o["add"] === true); }),
    { ...tc("tag.rename", "Rename a tag", "On every canvas", "edit", [TAG, { name: "to", type: "text", doc: "the new name", required: true }], (o) => actions.renameTag(String(o["tag"]), String(o["to"]))), asksFor: () => true }, // (on canvases that are not its own: an AI agent asks)
    tc("tag.delete", "Delete a tag", "From every canvas; the objects stay", "confirm", [TAG], (o) => actions.deleteTag(String(o["tag"]))),
  ]);
  panel.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-close]")) return void pressCommand("panel.tags");
    const untag = t.closest<HTMLElement>("[data-untag]");
    if (untag) return void pressCommand("tag.remove", { tag: untag.dataset["untag"]! });
    const add = t.closest<HTMLElement>("[data-add-tag]");
    if (add) return void pressCommand("tag.add", { tag: add.dataset["addTag"]! });
    const pick = t.closest<HTMLElement>("[data-select-tag]");
    if (pick) return void pressCommand("tag.select", { tag: pick.dataset["selectTag"]!, add: e.shiftKey || e.ctrlKey || e.metaKey });
    const more = t.closest<HTMLElement>("[data-tag-more]");
    if (more) {
      const tag = more.dataset["tagMore"]!;
      const key = tag.toLowerCase();
      openMoreMenu(
        more,
        [
          { label: "Select tagged objects", hint: "Everything tagged with it", icon: ICONS.pointer, aria: `Select the items tagged ${tag}`, command: "tag.select", run: () => void pressCommand("tag.select", { tag: key }) },
          { label: "Rename everywhere", hint: "Everywhere it is used", icon: ICONS.textCursorInput, aria: `Rename tag ${tag}`, command: "tag.rename", run: () => void askTagName(tag, "canvases").then((to) => to !== null && to.trim() && pressCommand("tag.rename", { tag, to })) },
          { label: "Delete everywhere", hint: "The objects stay", icon: ICONS.trash2, danger: true, aria: `Delete tag ${tag}`, command: "tag.delete", run: () => void pressCommand("tag.delete", { tag }) },
        ],
        `Actions for tag ${tag}`,
      );
    }
  });
  // view-state: (typing the filter)
  panel.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.matches("[data-tag-filter]")) {
      filter = t.value;
      refocus = "data-tag-filter";
      render();
    }
  });
  panel.addEventListener("keydown", (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.matches?.("input")) return;
    e.stopPropagation(); // typing here never reaches the canvas shortcuts
    if (t.matches("[data-tag-add]")) {
      if (e.key === "Enter") {
        e.preventDefault();
        const list = t.value.split(",");
        t.value = "";
        refocus = "data-tag-add";
        const tags = list.map((t) => t.trim()).filter(Boolean);
        for (const tag of tags) pressCommand("tag.add", { tag });
        if (!tags.length) render();
      } else if (e.key === "Escape") {
        t.value = "";
        t.blur();
        render();
      }
    } else if (t.matches("[data-tag-filter]") && e.key === "Escape") {
      filter = "";
      t.blur();
      render();
    }
  });
  return { focusAdd: () => panel.querySelector<HTMLInputElement>("[data-tag-add]")?.focus() };
}
