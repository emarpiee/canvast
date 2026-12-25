/**
 * A plain mouse wheel scrolls whatever scrolls sideways only, everywhere in the app (the owner's rule; Shift+wheel already does, natively):
 * the bars, a panel's row of tabs, a strip of colours, the colour picker's saved colours. Installed once at start, by events: a new row
 * needs nothing (`npm run check:components` fails on a row that adds its own). What scrolls down keeps its wheel; what handles the wheel
 * itself (the canvas, a slider, a number) has said so by then (`defaultPrevented`); a wheel turned sideways, Shift or Ctrl are left to the
 * browser.
 */
let installed = false;

/** The nearest element from `t` out that scrolls sideways and not down, with room to go that way. */
function sidewaysRow(t: EventTarget | null, dy: number): HTMLElement | null {
  for (let el = t instanceof Element ? t : null; el && el !== document.documentElement; el = el.parentElement) {
    if (!(el instanceof HTMLElement)) continue;
    const s = getComputedStyle(el);
    const down = /auto|scroll/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1;
    // (something that scrolls down on the way out takes the wheel itself: a list of rows, a panel's body)
    if (down) return null;
    if (!/auto|scroll/.test(s.overflowX) || el.scrollWidth <= el.clientWidth + 1) continue;
    const room = dy > 0 ? el.scrollLeft < el.scrollWidth - el.clientWidth - 1 : el.scrollLeft > 0;
    if (room) return el;
  }
  return null;
}

export function installWheelSideways(): void {
  if (installed) return;
  installed = true;
  // view-state: (the wheel scrolls a row sideways: what is shown moves, nothing is changed)
  window.addEventListener("wheel", (e) => {
    if (e.defaultPrevented || e.shiftKey || e.ctrlKey || e.metaKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const row = sidewaysRow(e.target, e.deltaY);
    if (!row) return;
    row.scrollLeft += e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? e.deltaY * row.clientWidth : e.deltaY;
    e.preventDefault();
  }, { passive: false });
}
