import { makeModal, showModal } from "./modal";
import { esc } from "./format";
import { ICONS } from "./icons";

/** A password input with a button that shows what was typed and hides it again (`attrs`: the input's own attributes). */
/** A dialog's labelled field (the one look of a field in every dialog): its name over its control, or beside it (`inline`), with room after it. */
export function fieldHtml(label: string, control: string, inline = false): string {
  return `<label class="dlg-field${inline ? " is-inline" : ""}"><span class="dlg-label">${esc(label)}</span>${control}</label>`;
}
export function secretFieldHtml(attrs: string): string {
  return `<span class="secret-field"><input type="password" class="prompt-input" ${attrs}><button type="button" class="secret-reveal" data-testid="secret-reveal" aria-pressed="false" aria-label="Show the password" title="Show the password">${ICONS.passwordShow}</button></span>`;
}

/** Make the reveal button of every secret field in `root` work (the input keeps the focus and the caret). */
export function wireSecretFields(root: HTMLElement): void {
  for (const field of root.querySelectorAll<HTMLElement>(".secret-field")) {
    const input = field.querySelector<HTMLInputElement>("input")!;
    const btn = field.querySelector<HTMLButtonElement>(".secret-reveal")!;
    // view-state: (the password field keeps the focus)
    btn.addEventListener("pointerdown", (e) => e.preventDefault()); // (the input keeps the focus)
    // view-state: (a dialog's or chooser's own control: what it gives goes to the command that opened it)
    btn.addEventListener("click", () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.setAttribute("aria-pressed", String(show));
      const label = show ? "Hide the password" : "Show the password";
      btn.setAttribute("aria-label", label);
      btn.title = label;
      btn.innerHTML = show ? ICONS.passwordHide : ICONS.passwordShow;
    });
  }
}

/** The parts of a dialog that are read at a glance, under its lines: facts as label and value, a titled list, warnings. */
export interface DialogSummary {
  /** Label and value pairs, in two columns. */
  facts?: Array<[label: string, value: string]>;
  /** A short list under a heading: each item a name in bold and what it means. */
  list?: { title: string; items: Array<{ name: string; text?: string }> };
  /** What needs attention, in a box of its own. */
  warnings?: string[];
}

/** The summary's markup (empty when it has nothing). */
export function summaryHtml(s: DialogSummary): string {
  const facts = s.facts?.length ? `<dl class="confirm-facts">${s.facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : "";
  const list = s.list?.items.length
    ? `<h3 class="confirm-sub">${esc(s.list.title)}</h3><ul class="confirm-list">${s.list.items.map((i) => `<li><strong>${esc(i.name)}</strong>${i.text ? `<span>${esc(i.text)}</span>` : ""}</li>`).join("")}</ul>`
    : "";
  const warn = s.warnings?.length ? `<div class="confirm-warn" role="note">${s.warnings.map((w) => `<p>${esc(w)}</p>`).join("")}</div>` : "";
  return facts + list + warn;
}

export interface ConfirmOptions extends DialogSummary {
  title: string;
  /** Plain-text lines shown as paragraphs. */
  lines: string[];
  confirmLabel: string;
  /** Style the confirm button as destructive (default true). */
  danger?: boolean;
}

/**
 * Modal confirmation for destructive or significant actions. A native modal <dialog> keeps
 * focus inside and closes on Escape (which answers "no"). The default focus
 * is Cancel, so pressing Enter by reflex never deletes anything.
 */
export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  return askDialog(opts).then((a) => a === "ok");
}

/**
 * The confirmation with a second answer beside its button (`otherLabel`, styled as destructive): "ok", "other", or null when cancelled.
 * With `focusOk` the confirm button has the focus, for one that cannot lose anything.
 */
export function askDialog(opts: ConfirmOptions & { otherLabel?: string; focusOk?: boolean }): Promise<"ok" | "other" | null> {
  const dlg = makeModal({
    className: "confirm",
    testid: "confirm-dialog",
    titleId: "confirm-title",
    html: `
    <h2 id="confirm-title">${esc(opts.title)}</h2>
    ${opts.lines.map((l) => `<p>${esc(l)}</p>`).join("")}
    ${summaryHtml(opts)}
    <div class="confirm-actions">
      <button type="button" data-testid="confirm-cancel" value="cancel">Cancel</button>
      ${opts.otherLabel ? `<button type="button" class="is-danger" data-testid="confirm-other" value="other">${esc(opts.otherLabel)}</button>` : ""}
      <button type="button" class="${opts.danger === false ? "is-primary" : "is-danger"}" data-testid="confirm-ok" value="ok">${esc(opts.confirmLabel)}</button>
    </div>`,
  });
  return new Promise((resolve) => {
    let answer: "ok" | "other" | null = null;
    // view-state: (a dialog's or chooser's own control: what it gives goes to the command that opened it)
    dlg.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      answer = b.value === "ok" || b.value === "other" ? b.value : null;
      dlg.close();
    });
        showModal(dlg, () => resolve(answer));
    dlg.querySelector<HTMLButtonElement>(`[value="${opts.focusOk ? "ok" : "cancel"}"]`)!.focus();
  });
}

export interface ListDialogOptions {
  title: string;
  lines?: string[];
  testid: string;
  /** Its list (made again by `refresh`): a page's list that can grow is shown here, never on the page itself. */
  body: () => string;
  /** A click or a change inside it; `refresh` draws the list again. */
  onClick?: (target: HTMLElement, refresh: () => void, close: () => void) => void;
  onChange?: (target: HTMLInputElement, refresh: () => void) => void;
}

/** Modal holding a list that can grow (devices, logins, activity, errors): it scrolls by itself, and Close ends it. */
const listsOpen = new Map<string, { refresh: () => void; close: () => void; open: () => boolean }>();

/** (one dialog of a kind at a time: asked again while it is open, the open one is drawn again and kept) */
export function listDialog(o: ListDialogOptions): { refresh: () => void; close: () => void; open: () => boolean } {
  const already = listsOpen.get(o.testid);
  if (already?.open()) return (already.refresh(), already);
  const dlg = makeModal({
    className: "confirm list-dialog",
    testid: o.testid,
    titleId: `${o.testid}-title`,
    html: `
    <h2 id="${o.testid}-title">${esc(o.title)}</h2>
    ${(o.lines ?? []).map((l) => `<p>${esc(l)}</p>`).join("")}
    <div data-list-body></div>
    <div class="confirm-actions"><button type="button" class="is-primary" data-list-close data-testid="${o.testid}-close">Close</button></div>`,
  });
  const body = dlg.querySelector<HTMLElement>("[data-list-body]")!;
  let open = true;
  const refresh = (): void => void (open && (body.innerHTML = o.body()));
  const close = (): void => dlg.close();
  // view-state: (a dialog's or chooser's own control: what it gives goes to the command that opened it)
  dlg.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-list-close]")) return close();
    o.onClick?.(t, refresh, close);
  });
  // view-state: (a dialog's or chooser's own control: what it gives goes to the command that opened it)
  dlg.addEventListener("change", (e) => o.onChange?.(e.target as HTMLInputElement, refresh));
  refresh();
  showModal(dlg, () => void (open = false));
  dlg.querySelector<HTMLButtonElement>("[data-list-close]")!.focus();
  const handle = { refresh, close, open: () => open };
  listsOpen.set(o.testid, handle);
  return handle;
}

export interface ChooseOptions extends DialogSummary {
  title: string;
  lines: string[];
  /** The ways to go on: one is picked (the first is selected). */
  choices: Array<{ value: string; label: string; help: string }>;
  confirmLabel: string;
  /** A checkbox under the choices (Don't ask again): `set` gets whether it was ticked when a choice is taken. */
  remember?: { label: string; set(on: boolean): void };
}

/** Modal choice between a few options (radio buttons). Resolves with the picked value, or null when cancelled. */
export function chooseDialog(opts: ChooseOptions): Promise<string | null> {
  const dlg = makeModal({
    className: "confirm",
    testid: "choose-dialog",
    titleId: "choose-title",
    html: `
    <h2 id="choose-title">${esc(opts.title)}</h2>
    ${opts.lines.map((l) => `<p>${esc(l)}</p>`).join("")}
    ${summaryHtml(opts)}
    <div class="choose-list" role="radiogroup" aria-labelledby="choose-title">
      ${opts.choices.map((c, i) => `<label class="choose-item${i === 0 ? " is-checked" : ""}"><input type="radio" name="choose" value="${esc(c.value)}"${i === 0 ? " checked" : ""}><span><strong>${esc(c.label)}</strong><small>${esc(c.help)}</small></span></label>`).join("")}
    </div>
    ${opts.remember ? `<label class="choose-remember"><input type="checkbox" data-testid="choose-remember"> ${esc(opts.remember.label)}</label>` : ""}
    <div class="confirm-actions">
      <button type="button" data-testid="choose-cancel" value="cancel">Cancel</button>
      <button type="button" class="is-primary" data-testid="choose-ok" value="ok">${esc(opts.confirmLabel)}</button>
    </div>`,
  });
  // view-state: (the chosen row is marked, `is-checked`, for its look)
  dlg.addEventListener("change", () => { for (const r of dlg.querySelectorAll<HTMLElement>(".choose-item")) r.classList.toggle("is-checked", !!r.querySelector<HTMLInputElement>("input:checked")); });
  return new Promise((resolve) => {
    let answer: string | null = null;
    // view-state: (a dialog's or chooser's own control: what it gives goes to the command that opened it)
    dlg.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      if (b.value === "ok") {
        answer = dlg.querySelector<HTMLInputElement>('input[name="choose"]:checked')?.value ?? null;
        opts.remember?.set(!!dlg.querySelector<HTMLInputElement>('[data-testid="choose-remember"]')?.checked);
      }
      dlg.close();
    });
        showModal(dlg, () => resolve(answer));
    dlg.querySelector<HTMLInputElement>('input[name="choose"]:checked')?.focus();
  });
}

export interface PromptOptions {
  title: string;
  lines: string[];
  value: string;
  confirmLabel: string;
  /** The text is a password: hidden as it is typed. */
  secret?: boolean;
}

/** A labelled line of a prompt with several (`promptFields`). */
export interface PromptField {
  label: string;
  value: string;
  placeholder?: string;
}

/**
 * Modal question with several labelled lines to type in (a name and a ratio): the one prompt's look, a field each (fieldHtml). Resolves with
 * what was typed in each, in order (possibly empty), when confirmed, or null when cancelled. Enter in any line confirms.
 */
export function promptFields(opts: { title: string; lines: string[]; fields: readonly PromptField[]; confirmLabel: string; focus?: number }): Promise<string[] | null> {
  const dlg = makeModal({
    className: "confirm",
    testid: "prompt-dialog",
    titleId: "prompt-title",
    html: `
    <h2 id="prompt-title">${esc(opts.title)}</h2>
    ${opts.lines.map((l) => `<p>${esc(l)}</p>`).join("")}
    ${opts.fields.map((f, i) => fieldHtml(f.label, `<input type="text" class="prompt-input" data-testid="prompt-input-${i}" autocomplete="off" spellcheck="false" value="${esc(f.value)}"${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ""}>`)).join("")}
    <div class="confirm-actions">
      <button type="button" data-testid="prompt-cancel" value="cancel">Cancel</button>
      <button type="button" class="is-primary" data-testid="prompt-ok" value="ok">${esc(opts.confirmLabel)}</button>
    </div>`,
  });
  const inputs = [...dlg.querySelectorAll<HTMLInputElement>(".prompt-input")];
  return new Promise((resolve) => {
    let answer: string[] | null = null;
    // view-state: (a dialog's own control: what it gives goes to the command that opened it)
    dlg.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      if (b.value === "ok") answer = inputs.map((x) => x.value);
      dlg.close();
    });
    // view-state: (a dialog's own key: its answer goes to the command that opened it)
    dlg.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !(e.target as HTMLElement).matches(".prompt-input")) return;
      e.preventDefault();
      answer = inputs.map((x) => x.value);
      dlg.close();
    });
    showModal(dlg, () => resolve(answer));
    const first = inputs[opts.focus ?? 0];
    first?.focus();
    first?.select();
  });
}

/** Modal question with one line to type in. Resolves with the text (possibly empty) when confirmed, or null when cancelled. */
export function promptDialog(opts: PromptOptions): Promise<string | null> {
  const dlg = makeModal({
    className: "confirm",
    testid: "prompt-dialog",
    titleId: "prompt-title",
    html: `
    <h2 id="prompt-title">${esc(opts.title)}</h2>
    ${opts.lines.map((l) => `<p>${esc(l)}</p>`).join("")}
    ${opts.secret
      ? secretFieldHtml(`data-testid="prompt-input" aria-labelledby="prompt-title" autocomplete="new-password" spellcheck="false" value="${esc(opts.value)}"`)
      : `<input type="text" class="prompt-input" data-testid="prompt-input" aria-labelledby="prompt-title" autocomplete="off" spellcheck="false" value="${esc(opts.value)}">`}
    <div class="confirm-actions">
      <button type="button" data-testid="prompt-cancel" value="cancel">Cancel</button>
      <button type="button" class="is-primary" data-testid="prompt-ok" value="ok">${esc(opts.confirmLabel)}</button>
    </div>`,
  });
  const input = dlg.querySelector<HTMLInputElement>(".prompt-input")!;
  wireSecretFields(dlg);
  return new Promise((resolve) => {
    let answer: string | null = null;
    // view-state: (a dialog's or chooser's own control: what it gives goes to the command that opened it)
    dlg.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b || b.classList.contains("secret-reveal")) return;
      if (b.value === "ok") answer = input.value;
      dlg.close();
    });
    // view-state: (a dialog's own key: its answer goes to the command that opened it)
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      answer = input.value;
      dlg.close();
    });
        showModal(dlg, () => resolve(answer));
    input.focus();
    input.select();
  });
}
