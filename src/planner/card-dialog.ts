import { runCommand } from "../commands/registry";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { fieldHtml } from "../ui/confirm";
import { makeModal, showModal } from "../ui/modal";
import { openMoreMenu } from "../ui/more-menu";
import { createMarkdownEditor, type MarkdownEditor } from "../markdown-editor";
import { CARD_COLOURS, cardContent, cardParts, cardText, readBoard } from "./kanban";
import { isDay, isTime } from "./dates";
import { setSetting } from "../commands/settings-commands";
import type { PlannerStore } from "./store";

/**
 * A kanban card opened: its title, its content (Markdown, in the notes editor with its toolbar), its
 * tags and its colour. What is changed is saved as it is changed (the words a moment after typing stops); Close or Escape ends it. A
 * column opens the same way, with its title and colour. Each change runs a command: planner.editCard, planner.removeCard,
 * planner.renameColumn, planner.columnColour.
 */

const TYPED_SAVE_MS = 400;
export { cardContent, cardParts };

const colourRow = (now: string | undefined, command: string): string =>
  fieldHtml("Colour", `<div class="pl-swatches" role="radiogroup" aria-label="Colour"><button type="button" class="tag-chip is-filter pl-swatch-none" role="radio" data-colour="" data-command="${command}" aria-checked="${!now}" aria-pressed="${!now}" title="No colour">None</button>${CARD_COLOURS.map((c) => `<button type="button" class="pl-swatch" role="radio" data-colour="${c}" data-command="${command}" aria-checked="${now === c}" style="--sw:${c}" aria-label="Colour ${c}" title="This colour"></button>`).join("")}</div>`);
const markColour = (dlg: HTMLElement, c: string): void => {
  for (const b of dlg.querySelectorAll<HTMLElement>("[data-colour]")) {
    b.setAttribute("aria-checked", String(b.dataset["colour"] === c));
    if (b.hasAttribute("aria-pressed")) b.setAttribute("aria-pressed", String(b.dataset["colour"] === c));
  }
};

export async function cardDialog(store: PlannerStore, board: string, col: number, card: number): Promise<void> {
  const text = await store.readText(board);
  const c = text ? readBoard(text).columns[col]?.cards[card] : undefined;
  if (!c) return;
  const parts = cardParts(c.text);
  const tags = [...parts.tags];
  let colour = c.colour ?? "";
  const dlg = makeModal({
    className: "confirm pl-event-dlg pl-card-dlg",
    testid: "card-dialog",
    titleId: "card-title",
    html: `<h2 id="card-title">Card</h2>
      ${fieldHtml("Title", `<input type="text" class="prompt-input" name="text" value="${esc(parts.title)}" placeholder="The card's title" autocomplete="off">`)}
      ${fieldHtml("Content", `<div class="pl-card-editor" data-content></div>`)}
      ${fieldHtml("Tags", `<div class="tag-chips" data-tags></div><input type="text" class="prompt-input tag-input" name="tag" placeholder="Add a tag" autocomplete="off" title="Type a tag and press Enter">`)}
      <div class="pl-dlg-row">${fieldHtml("Day", `<input type="date" class="prompt-input" name="due" value="${parts.task.due ?? ""}">`)}${fieldHtml("Reminder", `<input type="time" class="prompt-input" name="time" value="${parts.task.remind?.time ?? ""}">`)}</div>
      ${colourRow(colour, "planner.editCard")}
      <div class="confirm-actions"><button type="button" class="is-danger pl-dlg-delete" value="delete" data-command="planner.removeCard">${ICONS.trash2}Delete</button>${store.rows.some((r) => r.kind === "board" && r.hash !== board) ? `<button type="button" value="move" data-command="planner.moveToBoard" aria-haspopup="menu" title="To another kanban">${ICONS.columns3}Move to</button>` : ""}<button type="button" class="is-primary" value="close" data-view-state>Close</button></div>`,
  });
  const title = dlg.querySelector<HTMLInputElement>('[name="text"]')!;
  const drawTags = (): void => {
    dlg.querySelector("[data-tags]")!.innerHTML = tags.map((x) => `<span class="tag-chip">#${esc(x)}<button type="button" data-tag-off="${esc(x)}" data-command="planner.editCard" aria-label="Take off the tag ${esc(x)}" title="Take it off">×</button></span>`).join("");
  };
  drawTags();
  let gone = false;
  // (the card is found by its words as last written, not only by its place: the kanban may change while it is open)
  let was = c.text;
  // (each change waits for the one before it: the store shows it at once, so this only keeps their order)
  let queue: Promise<unknown> = Promise.resolve();
  const edit = (o: Record<string, unknown>): Promise<unknown> =>
    (queue = queue.then(async () => {
      if (gone) return;
      const r = await runCommand("planner.editCard", { board, col, card, was, ...o });
      if (r.ok && typeof o["text"] === "string") was = o["text"].trim().replace(/\s*\n\s*/g, " ");
      if (!r.ok) (store.deps.session.editor.message = r.error), store.deps.session.editor.changed();
    }));
  // (its line: the title and tags as written here, its day and reminder from their fields, its other marks as they were)
  const words = (): string => {
    const due = dlg.querySelector<HTMLInputElement>('[name="due"]')!.value, time = dlg.querySelector<HTMLInputElement>('[name="time"]')!.value;
    const day = isDay(due) ? due : undefined;
    const remind = isTime(time) && (day ?? parts.task.scheduled) ? { day: (day ?? parts.task.scheduled)!, time } : undefined;
    return cardText(parts.task, title.value.trim() || parts.title || c.text, tags, { due: day, remind });
  };
  let editor: MarkdownEditor | null = null;
  let bodyNow = cardContent(c.more);
  let typed = 0;
  const saveSoon = (what: () => void): void => {
    clearTimeout(typed);
    typed = window.setTimeout(what, TYPED_SAVE_MS);
  };
  const saveWords = (): void => void edit({ text: words() });
  const saveBody = (): void => {
    const body = editor?.value ?? bodyNow;
    if (body !== bodyNow) (bodyNow = body), void edit({ body });
  };
  // view-state: (a form's own fields: the title is saved a moment after typing stops, by planner.editCard)
  dlg.addEventListener("input", (e) => {
    if ((e.target as HTMLInputElement).name === "text") saveSoon(saveWords);
  });
  // view-state: (a form's own fields: a day or a reminder is saved as it is changed, by planner.editCard)
  dlg.addEventListener("change", (e) => {
    const n = (e.target as HTMLInputElement).name;
    if (n === "due" || n === "time") saveWords();
  });
  // (its size as it was left, both the window's and its content's: dragged at their corners)
  const sizes = store.deps.settings.get("planner.widths");
  const box = dlg.querySelector<HTMLElement>("[data-content]")!;
  if (sizes["card-window-w"]) dlg.style.width = `${sizes["card-window-w"]}px`;
  if (sizes["card-window-h"]) dlg.style.height = `${sizes["card-window-h"]}px`;
  if (sizes["card-content-h"]) box.style.height = `${sizes["card-content-h"]}px`;
  const keepSizes = (): void => {
    // (read from what the corner set: the window is closed by now and measures nothing)
    const px = (v: string): number => Math.round(parseFloat(v) || 0);
    const now = { "card-window-w": px(dlg.style.width), "card-window-h": px(dlg.style.height), "card-content-h": px(box.style.height) };
    const all = { ...store.deps.settings.get("planner.widths") };
    let changed = false;
    for (const [k, v] of Object.entries(now)) if (v && all[k] !== v) (all[k] = v), (changed = true);
    if (changed) void setSetting("planner.widths", all);
  };
  return new Promise((resolve) => {
    // view-state: (a dialog's own controls: a tag taken off and a colour run planner.editCard; Delete runs planner.removeCard)
    dlg.addEventListener("click", (ev) => {
      const b = (ev.target as HTMLElement).closest("button");
      if (!b) return;
      if (b.dataset["tagOff"] !== undefined) (tags.splice(tags.indexOf(b.dataset["tagOff"]), 1), drawTags(), saveWords());
      else if (b.dataset["colour"] !== undefined) (colour = b.dataset["colour"]), markColour(dlg, colour), void edit({ colour: colour || "none" });
      else if (b.value === "delete")
        void (queue = queue.then(async () => {
          const r = await runCommand("planner.removeCard", { board, col, card, was });
          if (r.ok) (gone = true), dlg.close();
        }));
      else if (b.value === "move")
        openMoreMenu(b, store.rows.filter((r) => r.kind === "board" && r.hash !== board).sort((x, y) => store.titleOf(x).localeCompare(store.titleOf(y))).map((r) => ({
          label: store.titleOf(r), icon: ICONS.columns3, hint: "Its column of that name, else its first", command: "planner.moveToBoard",
          run: () => void (queue = queue.then(async () => {
            const res = await runCommand("planner.moveToBoard", { board, to: r.hash, col, card, was });
            if (res.ok) (gone = true), dlg.close();
          })),
        })), "Move to kanban");
      else if (b.value === "close") dlg.close();
    });
    // commands: (Enter in the tag box adds the tag: planner.editCard; Enter in the title saves it at once)
    dlg.addEventListener("keydown", (ev) => {
      const el = ev.target as HTMLInputElement;
      if (ev.key !== "Enter" || !el.matches("input")) return;
      ev.preventDefault();
      if (el.name === "tag") {
        const tag = el.value.trim().replace(/^#/, "").replace(/\s+/g, "-");
        el.value = "";
        if (tag && !tags.includes(tag)) (tags.push(tag), drawTags(), saveWords());
      } else if (el.name === "text") (clearTimeout(typed), saveWords());
    });
    showModal(dlg, () => {
      // (closed: what was typed and not saved yet is saved now)
      clearTimeout(typed);
      keepSizes();
      if (!gone) (saveWords(), saveBody());
      editor?.destroy();
      void queue.then(() => resolve());
    });
    editor = createMarkdownEditor({ parent: dlg.querySelector<HTMLElement>("[data-content]")!, value: bodyNow, mode: "live", injectStyles: true, onChange: () => saveSoon(saveBody) });
    title.focus();
    title.select();
  });
}

/** A column opened: its title and colour. */
export async function columnDialog(store: PlannerStore, board: string, col: number): Promise<void> {
  const text = await store.readText(board);
  const c = text ? readBoard(text).columns[col] : undefined;
  if (!c) return;
  const dlg = makeModal({
    className: "confirm pl-event-dlg pl-card-dlg",
    testid: "column-dialog",
    titleId: "column-title",
    html: `<h2 id="column-title">Column</h2>
      ${fieldHtml("Title", `<input type="text" class="prompt-input" name="text" value="${esc(c.title)}" autocomplete="off">`)}
      ${colourRow(c.colour, "planner.columnColour")}
      <div class="confirm-actions"><button type="button" class="is-primary" value="close" data-view-state>Close</button></div>`,
  });
  const title = dlg.querySelector<HTMLInputElement>('[name="text"]')!;
  const say = (r: { ok: boolean; error?: string }): void => void (!r.ok && r.error && ((store.deps.session.editor.message = r.error), store.deps.session.editor.changed()));
  return new Promise((resolve) => {
    // view-state: (a dialog's own controls: a colour runs planner.columnColour)
    dlg.addEventListener("click", (ev) => {
      const b = (ev.target as HTMLElement).closest("button");
      if (b?.dataset["colour"] !== undefined) (markColour(dlg, b.dataset["colour"]), void runCommand("planner.columnColour", { board, col, colour: b.dataset["colour"] || "none" }).then(say));
      else if (b?.value === "close") dlg.close();
    });
    // commands: (Enter closes it; the name is saved on closing: planner.renameColumn)
    dlg.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && (ev.target as HTMLElement).matches("input")) (ev.preventDefault(), dlg.close());
    });
    showModal(dlg, () => {
      const v = title.value.trim();
      if (v && v !== c.title) void runCommand("planner.renameColumn", { board, col, title: v }).then(say);
      resolve();
    });
    title.focus();
    title.select();
  });
}
