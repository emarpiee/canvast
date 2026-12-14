/**
 * A column's edge dragged to size it (the Notes view's lists and panels, the properties beside a file): one grip for every such edge.
 * `side` is the edge the grip is on: "right" sizes the column to its left (it grows as the grip goes right), "left" the column to its
 * right. A double-click gives the column back its own share (`set(null)`). The library's own panels keep their grip (it also holds the
 * grid still while dragged), drawn by the same `.col-grip` rule.
 */
export interface ColGrip {
  /** The column it sizes. */
  column: HTMLElement;
  side: "left" | "right";
  /** "y": the edge is under the part (a split of notes one above the other): its height is sized, by the up and down arrows. Default "x". */
  axis?: "x" | "y";
  min: number;
  /** At most this share of the column's parent (0..1), or these pixels. */
  max: number;
  /** Its width now (null: its own share). */
  width: number | null;
  /** Kept (null: back to its own share). */
  set(width: number | null): void;
}

/** The grip's markup: a separator a person can drag or move with the arrow keys. */
export const colGripHtml = (label: string, attrs = "", axis: "x" | "y" = "x"): string =>
  `<div class="col-grip${axis === "y" ? " is-row" : ""}" role="separator" aria-orientation="${axis === "y" ? "horizontal" : "vertical"}" aria-label="${label}" title="Drag to resize (double-click to reset)" tabindex="0" ${attrs}></div>`;

export function wireColGrip(grip: HTMLElement, o: ColGrip): void {
  const y = o.axis === "y";
  const dim = y ? "height" : "width";
  const size = (): number => (y ? o.column.offsetHeight : o.column.offsetWidth);
  const most = (): number => (o.max <= 1 ? ((y ? o.column.parentElement?.offsetHeight : o.column.parentElement?.offsetWidth) ?? 800) * o.max : o.max);
  const put = (w: number | null): void => {
    if (w === null) o.column.style.removeProperty("flex-basis"), o.column.style.removeProperty(dim);
    else (o.column.style.flexBasis = `${w}px`), o.column.style.setProperty(dim, `${w}px`);
  };
  const fit = (w: number): number => Math.round(Math.max(o.min, Math.min(most(), w)));
  put(o.width);
  // view-state: (a column's width)
  grip.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    grip.setPointerCapture(e.pointerId);
    grip.classList.add("is-dragging");
    const x0 = y ? e.clientY : e.clientX, w0 = size();
    let w = w0;
    const move = (m: PointerEvent): void => {
      const at = y ? m.clientY : m.clientX;
      put((w = fit(w0 + (o.side === "right" ? at - x0 : x0 - at))));
    };
    const up = (): void => {
      grip.removeEventListener("pointermove", move);
      grip.classList.remove("is-dragging");
      if (w !== w0) o.set(w);
    };
    // view-state: (the drag of the edge goes on)
    grip.addEventListener("pointermove", move);
    // view-state: (the drag of the edge ends: the width is kept)
    grip.addEventListener("pointerup", up, { once: true });
    // view-state: (the drag of the edge ends: the width is kept)
    grip.addEventListener("pointercancel", up, { once: true });
  });
  // view-state: (back to its own share)
  grip.addEventListener("dblclick", () => (put(null), o.set(null)));
  // view-state: (the arrow keys move the edge, as a drag)
  grip.addEventListener("keydown", (e) => {
    const step = e.key === (y ? "ArrowUp" : "ArrowLeft") ? -16 : e.key === (y ? "ArrowDown" : "ArrowRight") ? 16 : 0;
    if (!step) return;
    e.preventDefault();
    const w = fit(size() + (o.side === "right" ? step : -step));
    put(w);
    o.set(w);
  });
}
