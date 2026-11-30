// An AI agent's pointer on the interface (ADR 0205): where a command it runs is a control of the app (a button of a bar, a menu row, a row
// of the Library's details, a note's toolbar), its pointer glides there and presses it, with the command's name beside it, as people see
// another person's pointer. On the canvas its pointer goes to the items it touched (the canvas draws that one: EditorState.agentMark).
// In the top layer: over every view, panel and dialog; it never takes a press.

/** How long the pointer stays after its last press, and how long it glides. */
const SHOWN_MS = 4000;
const GLIDE_MS = 350;

let el: HTMLElement | null = null;
let hideTimer = 0;
let pressTimer = 0;

const ARROW = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5 19.5 13l-7 1.2 3.8 7.3-2.6 1.3-3.8-7.3L4 20.2Z" /></svg>';

function pointer(): HTMLElement {
  if (el?.isConnected) return el;
  el = document.createElement("div");
  el.className = "agent-pointer";
  el.dataset["testid"] = "agent-pointer";
  el.setAttribute("popover", "manual");
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `${ARROW}<span class="agent-pointer-label"></span>`;
  document.body.append(el);
  return el;
}

/** Whether an element is on the screen now (not hidden, not under a closed part). */
const shown = (e: Element): boolean => e.getClientRects().length > 0 && !e.closest("[hidden], [inert], .agent-log, .agent-log-bar") && getComputedStyle(e).visibility !== "hidden"; // (never the list of what it did)

/** The control a command is on the screen now, if any: its button, menu row or a note's toolbar button. */
export function controlOf(id: string): Element | null {
  const pick = (sel: string): Element | null => [...document.querySelectorAll(sel)].find(shown) ?? null;
  const esc = CSS.escape(id);
  // (not the canvas: it carries its tool's command, and is no control to press)
  return pick(`[data-command="${esc}"]:not(canvas)`) ?? pick(`[data-id="${esc}"]`) ?? (id.startsWith("notes.") ? pick(`[data-me="${CSS.escape(id.slice(6))}"]`) : null) ?? (id.startsWith("note.") ? pick(`[data-id="${CSS.escape(id.slice(5))}"]`) : null);
}

/** Glide the agent's pointer to `to` (a control, or a point), press there, and say `label`. `glide`: false with reduced motion (it jumps). */
export function showAgentPointer(to: Element | { x: number; y: number }, label: string, glide: boolean): void {
  const p = pointer();
  const r = to instanceof Element ? to.getBoundingClientRect() : null;
  const x = r ? r.left + Math.min(r.width / 2, 24) : (to as { x: number; y: number }).x;
  const y = r ? r.top + r.height / 2 : (to as { x: number; y: number }).y;
  const wasShown = p.matches(":popover-open");
  if (!wasShown) {
    // (it comes in from the agent's chip, where it waits: else from the middle of the window)
    const chip = document.querySelector('[data-testid="agent-chip"]:not([hidden])')?.getBoundingClientRect();
    p.style.transition = "none";
    p.style.transform = `translate(${chip ? chip.left + chip.width / 2 : innerWidth / 2}px, ${chip ? chip.bottom : innerHeight / 2}px)`;
    try {
      p.showPopover();
    } catch {
      // (a page with no popovers: it is shown as an element of the page)
    }
    void p.offsetWidth;
  } else if (p.parentElement === document.body) {
    // (shown again, last in the top layer: over a dialog opened since)
    try {
      p.hidePopover();
      p.showPopover();
    } catch {
      // ignore
    }
  }
  p.style.transition = glide ? "" : "none";
  p.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  p.querySelector(".agent-pointer-label")!.textContent = label;
  p.classList.remove("is-pressing");
  window.clearTimeout(pressTimer);
  pressTimer = window.setTimeout(() => {
    void p.offsetWidth;
    p.classList.add("is-pressing");
  }, glide ? GLIDE_MS : 0);
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    try {
      p.hidePopover();
    } catch {
      // ignore
    }
  }, SHOWN_MS);
}
