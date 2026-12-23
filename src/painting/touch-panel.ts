import type { PaintingAction } from "./actions";

/**
 * The Touch panel, as the original's touch docker: big buttons for what a finger needs most, in its rows: open, save and save as;
 * undo and redo; turn the view left, straighten it, turn it right; zoom; opacity, colour and brush size a step up or down; the
 * previous brush and clear. Each runs its command.
 */
interface TouchButton {
  name: string;
  icon: string;
  act: PaintingAction;
  opts?: Record<string, unknown>;
}
const ROWS: TouchButton[][] = [
  [{ name: "Open", icon: "folderOpen", act: "open" }, { name: "Save", icon: "save", act: "save" }, { name: "Save As", icon: "save", act: "saveAs" }],
  [{ name: "Undo", icon: "undo", act: "undo" }, { name: "Redo", icon: "redo", act: "redo" }],
  [{ name: "Turn left", icon: "rotateCcw", act: "rotateLeft" }, { name: "Straighten", icon: "straighten", act: "rotateReset" }, { name: "Turn right", icon: "rotateCwSquare", act: "rotateRight" }],
  [{ name: "Zoom in", icon: "plus", act: "zoomIn" }, { name: "Zoom out", icon: "minus", act: "zoomOut" }],
  [{ name: "Opacity up", icon: "windowOpacity", act: "opacityStep", opts: { by: 1 } }, { name: "Opacity down", icon: "windowOpacity", act: "opacityStep", opts: { by: -1 } }],
  [{ name: "Lighter", icon: "sunMoon", act: "shade", opts: { by: 1 } }, { name: "Darker", icon: "sunMoon", act: "shade", opts: { by: -1 } }],
  [{ name: "Size up", icon: "rulerDimension", act: "sizeStep", opts: { by: 1 } }, { name: "Size down", icon: "rulerDimension", act: "sizeStep", opts: { by: -1 } }],
  [{ name: "Previous brush", icon: "penBrush", act: "presetStep", opts: { by: 0 } }, { name: "Clear", icon: "eraser", act: "clear" }],
];

export function createTouchPanel(el: HTMLElement, run: (a: PaintingAction, o: Record<string, unknown>) => void, icon: (name: string) => string): void {
  const all = ROWS.flat();
  el.innerHTML = `<div class="pt-touch-panel">${ROWS.map((r) => `<div class="pt-touch-row">${r.map((b) => `<button type="button" class="pt-touch-btn" data-touch="${all.indexOf(b)}" data-command="painting.${b.act}">${icon(b.icon)}<span>${b.name}</span></button>`).join("")}</div>`).join("")}</div>`;
  // commands: painting.open, painting.save, painting.saveAs, painting.undo, painting.redo, painting.rotateLeft, painting.rotateReset, painting.rotateRight, painting.zoomIn, painting.zoomOut, painting.opacityStep, painting.shade, painting.sizeStep, painting.presetStep, painting.clear
  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-touch]");
    const t = b ? all[Number(b.dataset["touch"])] : undefined;
    if (t) run(t.act, t.opts ?? {});
  });
}
