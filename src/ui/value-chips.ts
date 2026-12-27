import { placeMenu } from "./more-menu";
import { esc } from "./format";
import { captionedGroup } from "./bar";

/**
 * Value chips (ADR 0198): the Properties bar by the selection made as the Actions bar is, one named group per section (`captionedGroup`: its
 * name under or over it, on hover, or hidden, as Settings say for both bars), whose one button is the section's icon and what it is set to
 * ("Sheet", "16 : 9", a fill's dot), opening the section's options under it.
 */
export function chipHtml(o: ChipSpec): string {
  if (o.parts) return captionedGroup(esc(o.label), o.parts.map((pt, i) => `<button type="button" class="vchip vchip-part" data-vchip="${esc(o.id)}" data-part="${i}"${pt.popup ? ' aria-haspopup="dialog" aria-expanded="false"' : ""}${pt.pressed ? ` aria-pressed="${pt.pressed}"` : ""}${pt.disabled ? " disabled" : ""} aria-label="${esc(pt.label)}" title="${esc(pt.title)}">${pt.html}</button>`).join(""));
  const button = `<button type="button" class="vchip" data-vchip="${esc(o.id)}" aria-haspopup="dialog" aria-expanded="false" aria-label="${esc(o.label)}" title="${esc(o.title)}"><span class="vchip-ic">${o.icon}</span>${o.value ? `<span class="vchip-v">${o.value}</span>` : ""}</button>`;
  return captionedGroup(esc(o.label), button);
}

export interface ChipSpec {
  id: string;
  label: string;
  icon: string;
  value: string;
  title: string;
  /** The section's own buttons, shown at once instead of one chip that opens them (a part's click presses its button). */
  parts?: readonly ChipPart[];
}
/** One of a section's buttons shown as a chip: how it looks, its names, whether it opens something, and whether it is on. */
export interface ChipPart { html: string; label: string; title: string; popup: boolean; pressed: string | null; /** It can do nothing now (greyed out). */ disabled?: boolean }

/**
 * Show these chips in `host`, changing only what changed: when the same chips are there, only their values are written again, so a chip
 * whose popover is open stays the same element (the popover keeps its place under it).
 */
export function syncChips(host: HTMLElement, chips: readonly ChipSpec[]): void {
  const now = [...host.querySelectorAll<HTMLElement>("[data-vchip]")];
  const want = chips.flatMap((c) => (c.parts ? c.parts.map((_, i) => `${c.id}/${i}`) : [c.id]));
  if (now.length !== want.length || now.some((c, i) => (c.dataset["part"] === undefined ? c.dataset["vchip"] : `${c.dataset["vchip"]}/${c.dataset["part"]}`) !== want[i])) {
    host.innerHTML = chips.map(chipHtml).join("");
    return;
  }
  const flat: Array<{ c: ChipSpec; pt: ChipPart | null }> = chips.flatMap((c): Array<{ c: ChipSpec; pt: ChipPart | null }> => (c.parts ? c.parts.map((pt) => ({ c, pt })) : [{ c, pt: null }]));
  now.forEach((el, i) => {
    const { c, pt } = flat[i]!;
    if (pt) {
      // (a part keeps its element, so what it opened stays by it: only its look, names and state are written again)
      if (el.innerHTML !== pt.html) el.innerHTML = pt.html;
      if (el.title !== pt.title) el.title = pt.title;
      if (el.getAttribute("aria-label") !== pt.label) el.setAttribute("aria-label", pt.label);
      if (pt.pressed === null) el.removeAttribute("aria-pressed");
      else if (el.getAttribute("aria-pressed") !== pt.pressed) el.setAttribute("aria-pressed", pt.pressed);
      (el as HTMLButtonElement).disabled = !!pt.disabled;
      return;
    }
    let v = el.querySelector<HTMLElement>(".vchip-v");
    if (!c.value) return v?.remove();
    if (!v) {
      v = document.createElement("span");
      v.className = "vchip-v";
      el.querySelector(".vchip-ic")!.after(v);
    }
    if (v.innerHTML !== c.value) v.innerHTML = c.value;
  });
}

/** The one popover a chip opens: what it holds is moved in while it is open (and given back by `onClose`). */
let open: { pop: HTMLElement; anchor: HTMLElement; onClose: () => void } | null = null;
let installed = false;
/** Other floating things a press inside of does not close the popover: what its controls open (the colour picker, menus, the adjustments). */
const CHILDREN = ".vchip-pop, .colour-pop, .pop-menu, .adjust-pop";

export const chipPopoverOpen = (): HTMLElement | null => open?.anchor ?? null;

export function closeChipPopover(): void {
  if (!open) return;
  const { pop, anchor, onClose } = open;
  open = null;
  anchor.setAttribute("aria-expanded", "false");
  onClose();
  pop.remove();
}

/** Place the popover by its chip as every menu is placed (`placeMenu`): inside the window, and never over the selected things. */
export function placeChipPopover(): void {
  if (open) placeMenu(open.pop, open.anchor);
}

/**
 * The chips were drawn again (the selection moved them, or they moved between the top and the selection): the open popover follows its chip,
 * the new element of the same id, so it never stays behind at a corner of the window. Without that chip it closes.
 */
export function followChip(chip: HTMLElement | null): void {
  if (!open || open.anchor === chip) return;
  if (!chip) return closeChipPopover();
  open.anchor.setAttribute("aria-expanded", "false");
  open.anchor = chip;
  chip.setAttribute("aria-expanded", "true");
  placeChipPopover();
}

/** Open a chip's popover with `content` in it (a second press on the same chip closes it). */
export function openChipPopover(anchor: HTMLElement, label: string, content: (pop: HTMLElement) => void, onClose: () => void): void {
  if (open?.anchor === anchor) return closeChipPopover();
  closeChipPopover();
  if (!installed) {
    installed = true;
    // view-state: (a press outside closes the popover)
    document.addEventListener("pointerdown", (e) => {
      const t = e.target as HTMLElement;
      if (open && !document.body.classList.contains("is-choosing-source") && !t.closest(CHILDREN) && !open.anchor.contains(t)) closeChipPopover();
    });
    // (capture, as the colour picker's and the menus': one Escape closes the innermost only; they mark the key as used)
    // view-state: (Escape closes the popover)
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !open || e.defaultPrevented || document.querySelector(".colour-pop, .pop-menu, .adjust-pop")) return;
      e.preventDefault();
      e.stopPropagation();
      const anchor = open.anchor;
      closeChipPopover();
      anchor.focus();
    }, true);
    window.addEventListener("resize", () => closeChipPopover());
  }
  const pop = document.createElement("div");
  pop.className = "vchip-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", label);
  document.body.append(pop);
  open = { pop, anchor, onClose };
  anchor.setAttribute("aria-expanded", "true");
  content(pop);
  placeChipPopover();
}
