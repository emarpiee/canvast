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
  min: number;
  /** At most this share of the column's parent (0..1), or these pixels. */
  max: number;
  /** Its width now (null: its own share). */
  width: number | null;
  /** Kept (null: back to its own share). */
  set(width: number | null): void;
}

/** The grip's markup: a separator a person can drag or move with the arrow keys. */
export const colGripHtml = (label: string, attrs = ""): string =>
  `<div class="col-grip" role="separator" aria-orientation="vertical" aria-label="${label}" title="Drag to resize (double-click to reset)" tabindex="0" ${attrs}></div>`;

export function wireColGrip(grip: HTMLElement, o: ColGrip): void {
  const most = (): number => (o.max <= 1 ? (o.column.parentElement?.offsetWidth ?? 800) * o.max : o.max);
  const put = (w: number | null): void => {
    if (w === null) o.column.style.removeProperty("flex-basis"), o.column.style.removeProperty("width");
    else o.column.style.flexBasis = o.column.style.width = `${w}px`;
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
    const x0 = e.clientX, w0 = o.column.offsetWidth;
    let w = w0;
    const move = (m: PointerEvent): void => put((w = fit(w0 + (o.side === "right" ? m.clientX - x0 : x0 - m.clientX))));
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
    const step = e.key === "ArrowLeft" ? -16 : e.key === "ArrowRight" ? 16 : 0;
    if (!step) return;
    e.preventDefault();
    const w = fit(o.column.offsetWidth + (o.side === "right" ? step : -step));
    put(w);
    o.set(w);
  });
}
