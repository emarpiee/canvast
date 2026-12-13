/**
 * A double-click on a value's name (or on its slider) puts it back to its usual value, everywhere (the owner's rule, as Adjust, Patterns and
 * Settings had it each their own way). A control says its usual value with `data-default`: a field or a slider its number ("" for automatic),
 * a row of choices by `data-default` on the choice. The control is then changed as a person would change it (its input and change events,
 * or a click on the choice), so its own command runs. Installed once at start, by events: a new control needs only its `data-default`.
 */
const HINT = "Double-click to reset";

/** The control a name stands for: a label's, a row name's (`aria-labelledby`), a form row's (`.pf-row`), or a slider itself. */
function controlOf(t: Element | null): HTMLElement | null {
  if (!t?.closest) return null;
  const range = t.closest<HTMLInputElement>("input[type=range]");
  if (range) return range.hasAttribute("data-default") ? range : null;
  // (a button in a name (a lock) is its own control, not the name's)
  if (t.closest("button:not([role=radio])")) return null;
  const name = t.closest<HTMLElement>("label, .op-label, .pf-name, .adj-label");
  if (!name) return null;
  let c: HTMLElement | null = null;
  if (name instanceof HTMLLabelElement && name.control) c = name.control;
  else if (name.id) c = document.querySelector<HTMLElement>(`[aria-labelledby="${CSS.escape(name.id)}"]`);
  if (!c) c = name.closest(".pf-row, .op-row")?.querySelector<HTMLElement>("input, select, [role=radiogroup]") ?? null;
  if (!c) return null;
  if (c.getAttribute("role") === "radiogroup") return c.querySelector("[data-default]") ? c : null;
  return c.hasAttribute("data-default") ? c : null;
}

function reset(c: HTMLElement): void {
  if (c.getAttribute("role") === "radiogroup") {
    const b = c.querySelector<HTMLButtonElement>("[data-default]");
    if (b && !b.disabled && b.getAttribute("aria-checked") !== "true") b.click();
    return;
  }
  const f = c as HTMLInputElement | HTMLSelectElement;
  if (f.disabled) return;
  const v = c.dataset["default"]!;
  if (f instanceof HTMLInputElement && f.type === "checkbox") {
    if (f.checked === (v === "true")) return;
    f.checked = v === "true";
  } else {
    if (f.value === v) return;
    f.value = v;
    f.dispatchEvent(new Event("input", { bubbles: true }));
  }
  f.dispatchEvent(new Event("change", { bubbles: true }));
}

export function installDoubleReset(): void {
  // view-state: (the reset itself is the control's own change: its input and change events, or its choice's click, run its command)
  document.addEventListener("dblclick", (e) => {
    const c = controlOf(e.target as Element);
    if (!c) return;
    e.preventDefault();
    reset(c);
  });
  // (a name that resets says so in its tooltip; put on before the tooltips read the title: this listener is added first)
  // view-state: (a tooltip's words only)
  document.addEventListener("pointerover", (e) => {
    const t = e.target as Element;
    if (!controlOf(t)) return;
    const name = t.closest<HTMLElement>("label, .op-label, .pf-name, .adj-label") ?? (t as HTMLElement);
    if (!name.title && !name.dataset["tt"]) name.title = HINT;
    else if (name.title && !name.title.includes(HINT)) name.title = `${name.title}. ${HINT}`;
  }, true);
}
