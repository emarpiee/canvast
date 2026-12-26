/**
 * Lists that scroll with a drag of the mouse's left button, as a finger scrolls them: the colour strips, the saved colours, the brush,
 * pattern and palette lists. A press that moves less than `START_PX` stays a click (it picks, a long press still copies a colour); one
 * that moves further along a way the list scrolls drags it, and the click it would have made is dropped. One rule for every such list:
 * a new one is a selector in `LISTS`.
 */
const LISTS = ".pt-strip-cells, .cp-swatches, .pt-brush-grid, .pt-pal-view";
const START_PX = 6;
/** Where a press may not start a drag: what is typed in, slid, or moved by its own drag. */
const NOT_FROM = "input, textarea, select, [contenteditable]:not([contenteditable='false']), [draggable='true']";

export function dragToScroll(): void {
  // view-state: (a left press on a list that scrolls: it may become a drag of the list, which only scrolls it)
  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.pointerType !== "mouse") return;
    const t = e.target as HTMLElement | null;
    let list = t?.closest?.<HTMLElement>(LISTS);
    if (!t || !list || t.closest(NOT_FROM)) return;
    const across = list.scrollWidth > list.clientWidth + 1, down = list.scrollHeight > list.clientHeight + 1;
    if (!across && !down) return;
    const x0 = e.clientX, y0 = e.clientY, left = list.scrollLeft, top = list.scrollTop, id = e.pointerId;
    let dragging = false;
    const move = (m: PointerEvent): void => {
      if (m.pointerId !== id) return;
      const dx = m.clientX - x0, dy = m.clientY - y0;
      // (a list drawn again under the press, as the brushes are when one is picked on its press: the new one at the same place)
      if (!list!.isConnected) {
        const again = document.elementFromPoint(x0, y0)?.closest<HTMLElement>(LISTS);
        if (!again) return;
        list = again;
      }
      const l = list!;
      if (!dragging) {
        // (only along a way it scrolls: a press moved the other way stays what it was)
        if (!((across && Math.abs(dx) >= START_PX && Math.abs(dx) >= Math.abs(dy)) || (down && Math.abs(dy) >= START_PX && Math.abs(dy) >= Math.abs(dx)))) return;
        dragging = true;
        l.classList.add("is-drag-scrolling");
        l.setPointerCapture(id);
        // (a long press waiting to copy a colour is let go: the press became a drag)
        l.dispatchEvent(new PointerEvent("pointercancel", { pointerId: id, bubbles: true }));
      }
      if (across) l.scrollLeft = left - dx;
      if (down) l.scrollTop = top - dy;
      m.preventDefault();
    };
    const end = (u: PointerEvent): void => {
      if (u.pointerId !== id) return;
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerup", end, true);
      document.removeEventListener("pointercancel", cancel, true);
      if (!dragging) return;
      list!.classList.remove("is-drag-scrolling");
      if (list!.isConnected && list!.hasPointerCapture(id)) list!.releasePointerCapture(id);
      // view-state: (the click a drag ends with is no click: nothing is picked by it; only that one, sent with this release)
      document.addEventListener("click", swallow, true);
      window.setTimeout(() => document.removeEventListener("click", swallow, true), 0);
    };
    const swallow = (c: Event): void => {
      c.stopPropagation();
      c.preventDefault();
      document.removeEventListener("click", swallow, true);
    };
    const cancel = (c: PointerEvent): void => {
      if (c.isTrusted) end(c);
    };
    // view-state: (the list follows the pointer while it is dragged)
    document.addEventListener("pointermove", move, true);
    // view-state: (let go: the drag ends, its click dropped)
    document.addEventListener("pointerup", end, true);
    // view-state: (the pointer lost: the drag ends)
    document.addEventListener("pointercancel", cancel, true);
  }, true);
}
