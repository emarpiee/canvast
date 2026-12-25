/**
 * A plain mouse wheel scrolls a row that scrolls sideways (Shift+wheel already does, natively): the bars, a strip of colours, the colour
 * picker's saved colours. A row with nothing to scroll sideways, or a wheel turned sideways, is left to the browser, so a strip that stands
 * and scrolls down keeps its own wheel.
 */
export function wheelScrollsSideways(row: HTMLElement): void {
  if (row.dataset["wheelSideways"]) return;
  row.dataset["wheelSideways"] = "1";
  // view-state: (the wheel scrolls the row sideways)
  row.addEventListener("wheel", (e) => {
    if (e.shiftKey || e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || row.scrollWidth <= row.clientWidth + 1) return;
    const before = row.scrollLeft;
    row.scrollLeft += e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? e.deltaY * row.clientWidth : e.deltaY;
    if (row.scrollLeft !== before) e.preventDefault();
  }, { passive: false });
}
