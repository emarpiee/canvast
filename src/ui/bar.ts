import { uiScale } from "./near-selection";

/**
 * The one way every bar of the app is built (ADR 0128): a row of `.tb-group`s, each a set of controls that go together. A group shows when
 * something in it shows; the line between groups comes from one CSS rule (`.tb-group:not([hidden]) ~ .tb-group:not([hidden])`), never from
 * separator elements, so a bar needs no code to keep its dividers right.
 */

/** A control or group is out: hidden by its own logic, or switched off because it is not for the kind being edited (`data-off`). */
/** A group of a bar with its name shown under its controls (ADR 0197): the controls go in `.tb-row`. */
export const captionedGroup = (name: string, items: string): string => `<div class="tb-group tb-captioned" role="group" aria-label="${name}"><span class="tb-cap" aria-hidden="true">${name}</span><div class="tb-row">${items}</div></div>`;

/**
 * The names of a bar's groups shown only on hover (Settings > Appearance > group names, ADR 0197): they float over or under the bar in a layer
 * of their own, in `layerHost` (a parent of the bar that is placed), so the bar does not grow or move. One layer for every bar with named
 * groups (the Actions bar, the Properties chips by the selection). `place` after the bar's groups change.
 */
export function hoverNames(bar: HTMLElement, layerHost: HTMLElement): { place(): void } {
  const names = document.createElement("div");
  names.className = "bar-names";
  names.setAttribute("aria-hidden", "true");
  layerHost.prepend(names); // (first: what else is in the host keeps its order)
  const place = (): void => {
    if (!(document.documentElement.dataset["groupNames"] ?? "").endsWith("hover") || bar.hidden) return;
    const k = uiScale();
    const [home, mine] = [layerHost.getBoundingClientRect(), bar.getBoundingClientRect()];
    names.style.top = `${Math.round((mine.top - home.top) / k)}px`;
    names.style.height = `${Math.round(mine.height / k)}px`;
    names.replaceChildren(...[...bar.querySelectorAll<HTMLElement>(":scope > .tb-captioned:not([hidden])")].flatMap((g) => {
      const r = g.getBoundingClientRect();
      const mid = r.left + r.width / 2;
      if (mid < mine.left || mid > mine.right) return []; // (scrolled out of the bar)
      const name = document.createElement("span");
      name.className = "bar-name";
      name.textContent = g.getAttribute("aria-label");
      name.style.left = `${Math.round((mid - home.left) / k)}px`;
      return [name];
    }));
  };
  // view-state: (the bar placed)
  for (const ev of ["pointerenter", "focusin", "scroll"]) bar.addEventListener(ev, place);
  // view-state: (the host says while the bar is pointed at or holds the focus, `is-naming`: the names show by that class)
  const naming = (): void => void queueMicrotask(() => layerHost.classList.toggle("is-naming", bar.matches(":hover") || bar.contains(document.activeElement)));
  // view-state: (the bar's names shown)
  for (const ev of ["pointerenter", "pointerleave", "focusin", "focusout"]) bar.addEventListener(ev, naming);
  return { place };
}

export const isOff = (e: HTMLElement): boolean =>
  !!e.hidden || e.hasAttribute("data-off") || (e.matches(".pf-row, .pf-choices") && [...e.children].every((c) => c.classList.contains("pf-name") || isOff(c as HTMLElement))); // (a named field's wrapper, ADR 0198, is as off as its field)

/** Show each direct group of `bar` that `wanted` allows (default: all) and that has a control showing; hide the others. */
export function syncGroups(bar: HTMLElement, wanted: (group: HTMLElement) => boolean = () => true): void {
  // (a group with its name shown holds its controls in a row over the name: those are what count)
  for (const g of bar.querySelectorAll<HTMLElement>(":scope > .tb-group")) g.hidden = g.hasAttribute("data-off") || !wanted(g) || ![...(g.querySelector(":scope > .tb-row") ?? g).children].some((c) => !isOff(c as HTMLElement));
}

/**
 * A bar of the standard shape: a `.toolbar` with one row of groups that scrolls sideways, with faded ends, when it is wider than its room.
 * Every bar that sits in the top stack (the Properties bar, the colours of a selection) is made this way and kept right with
 * `syncGroups` and `syncScroll`; a new one needs no CSS of its own.
 */
export function createBar(label: string, commandGroup: string): { el: HTMLElement; row: HTMLElement } {
  const el = document.createElement("div");
  el.className = "toolbar";
  el.dataset["cmdGroup"] = commandGroup; // (what the command palette calls its controls, src/commands/from-bars.ts)
  el.setAttribute("role", "toolbar");
  el.setAttribute("aria-label", label);
  el.hidden = true;
  const row = document.createElement("div");
  row.className = "tb-options-row";
  el.append(row);
  return { el, row };
}

const toMeasure = new Set<HTMLElement>();
let measuring = 0;
function measureScroll(row: HTMLElement): void {
  const over = !row.closest(".is-form") && row.scrollWidth > row.clientWidth + 1; // (a bar laid out as a form, in a popover, does not scroll sideways)
  row.toggleAttribute("data-scroll", over);
  row.toggleAttribute("data-scroll-start", over && row.scrollLeft > 1);
  row.toggleAttribute("data-scroll-end", over && row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
}

/**
 * Mark a row that is wider than its room, and which ends have more to show (CSS `[data-scroll-start]`, `[data-scroll-end]`: a fade and a small arrow
 * at that end only). One cue for every row that scrolls; it follows the row's own scrolling.
 */
export function syncScroll(row: HTMLElement): void {
  // (measured once a frame, before it is drawn: a bar refreshed on every move of a drag measured itself each time, a layout in the middle
  // of the move. A row's own scrolling is measured at once.)
  toMeasure.add(row);
  if (!measuring) measuring = requestAnimationFrame(() => {
    measuring = 0;
    const rows = [...toMeasure];
    toMeasure.clear();
    for (const r of rows) if (r.isConnected) measureScroll(r);
  });
  if (!row.dataset["scrollBound"]) {
    row.dataset["scrollBound"] = "1";
    row.addEventListener("scroll", () => measureScroll(row), { passive: true });
    // A plain wheel scrolls the row sideways too (Shift+wheel already does, natively), on every bar that uses this.
    // view-state: (the wheel scrolls the bar sideways)
    row.addEventListener("wheel", (e) => {
      if (e.shiftKey || e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || row.scrollWidth <= row.clientWidth + 1) return;
      const before = row.scrollLeft;
      row.scrollLeft += e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? e.deltaY * row.clientWidth : e.deltaY;
      if (row.scrollLeft !== before) e.preventDefault();
    }, { passive: false });
  }
}
