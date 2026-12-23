import { placeBy } from "./near-selection";

/** How long the pointer rests on something before its tip shows (ms), as the system's own. */
const DELAY = 600;
/** Within this time of one tip closing, the next shows at once (moving along a row of buttons). */
const CHAIN = 400;

/** What fills a tip richer than its words (a layer's picture and facts): it fills `box` and says yes, or leaves it and says no. */
type TipBody = (el: HTMLElement, box: HTMLElement) => boolean;
const bodies: TipBody[] = [];
/** A richer tip for some elements (still found by their `title`, which stays the tip's words elsewhere). */
export const addTipBody = (fill: TipBody): void => void bodies.push(fill);

/**
 * Tooltips drawn by the app (B45): every `title` of the page shows as the app's own tip, placed inside the window, so a long one by
 * an edge is shown whole (the system's own are cut at the edge on some Linux desktops). While the pointer rests on an element its
 * `title` is held aside (so the system draws none) and put back as soon as the pointer leaves or presses: the page keeps its titles.
 * An icon button named only by its title keeps that name meanwhile (`aria-label`). Installed once at start: nothing to call for a new title.
 * `on` is Settings > Appearance > Hints and tooltips: off there, titles are still held aside, and no tip shows.
 */
export function installTooltips(on: () => boolean): void {
  const tip = document.createElement("div");
  tip.className = "app-tip";
  tip.setAttribute("popover", "manual"); // (the top layer: over a dialog too)
  tip.setAttribute("role", "tooltip");
  tip.dataset["testid"] = "tooltip";
  document.body.append(tip);
  let el: HTMLElement | null = null;
  let text = "";
  let ownLabel = false;
  let timer = 0;
  let closedAt = 0;
  const shown = (): boolean => tip.matches(":popover-open");
  // (a title set again while it is held aside, a button that says it is now Pause: taken too, and the tip says it)
  const watch = new MutationObserver(() => {
    if (!el?.hasAttribute("title")) return;
    hold(el);
    if (shown()) show();
  });
  const hold = (t: HTMLElement): void => {
    watch.disconnect();
    text = t.title;
    t.dataset["tt"] = text; // (what it says while held aside: the hint line reads it too)
    t.removeAttribute("title");
    if (!t.hasAttribute("aria-label") && !t.hasAttribute("aria-labelledby") && !t.textContent?.trim()) {
      t.setAttribute("aria-label", text);
      ownLabel = true;
    }
    watch.observe(t, { attributeFilter: ["title"] });
  };
  const show = (): void => {
    if (!el?.isConnected || !text || !on()) return;
    tip.replaceChildren();
    const rich = bodies.some((fill) => fill(el!, tip));
    tip.classList.toggle("is-rich", rich);
    if (!rich) tip.textContent = text;
    if (!shown()) tip.showPopover();
    const r = el.getBoundingClientRect();
    const at = placeBy({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, roomW: innerWidth, roomH: innerHeight }, tip.offsetWidth, tip.offsetHeight, "below", 6);
    tip.style.left = `${at.left}px`;
    tip.style.top = `${at.top}px`;
  };
  const close = (): void => {
    clearTimeout(timer);
    if (shown()) {
      tip.hidePopover();
      closedAt = performance.now();
    }
    if (!el) return;
    watch.disconnect();
    if (ownLabel) el.removeAttribute("aria-label");
    delete el.dataset["tt"];
    if (text && !el.hasAttribute("title")) el.setAttribute("title", text);
    el = null;
    text = "";
    ownLabel = false;
  };
  // view-state: (a tip is only shown: nothing of the person's changes)
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const target = e.target as Element;
    // (still on what shows its tip, unless onto something inside it with a title of its own (a lock in a row's name): that one's tip, alone;
    // its title left as it was, the system drew its own beside the app's)
    const t = target.closest?.<HTMLElement>("[title]");
    if (el?.contains(target) && !(t && t !== el && el.contains(t))) return;
    close();
    if (!(t instanceof HTMLElement) || !t.title) return;
    el = t;
    hold(t);
    timer = window.setTimeout(show, performance.now() - closedAt < CHAIN ? 0 : DELAY);
  }, true);
  // view-state: (the tip goes away when the pointer leaves the window)
  document.addEventListener("pointerout", (e) => void (!e.relatedTarget && close()), true);
  // view-state: (a press, the wheel, a key or a scroll ends the tip, as the system's own)
  for (const type of ["pointerdown", "wheel", "keydown", "scroll"]) document.addEventListener(type, close, { capture: true, passive: true });
  // view-state: (leaving the window ends the tip)
  window.addEventListener("blur", close);
}
