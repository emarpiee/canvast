import { redraw } from "./redraw";

/**
 * A view's status bar (the Library's, the Notes view's): the full-width strip at the bottom of the view, with what it shows now at the
 * left (counts, the selection: they change as it is used) and its view's controls at the right. The canvas's bar floats over the drawing
 * instead (app/hud.ts) and wears the same parts (`.hud-readout`, `.hud-controls`, `.hud-sep`), so both look one.
 */
export function viewStatusBarHtml(o: { label: string; testid: string; cls?: string; readout?: string; readoutCls?: string; controls?: string; controlsCls?: string }): string {
  return `<footer class="hud-bottom view-statusbar${o.cls ? ` ${o.cls}` : ""}" data-testid="${o.testid}">
      <div class="hud-readout${o.readoutCls ? ` ${o.readoutCls}` : ""}" aria-live="off">${o.readout ?? ""}</div>
      <div class="hud-controls${o.controlsCls ? ` ${o.controlsCls}` : ""}" role="toolbar" aria-label="${o.label}">${o.controls ?? ""}</div>
    </footer>`;
}

/** What a status bar shows now: its parts in order (an empty one is left out), the first as the main one, the others quieter. */
export function setStatus(bar: Element, parts: ReadonlyArray<string | false | null | undefined>, controls?: string): void {
  const shown = parts.filter((p): p is string => !!p);
  redraw(bar.querySelector(".hud-readout")!, shown.map((p, i) => `<span class="${i ? "status-more" : "status-main"}">${p}</span>`).join(""));
  if (controls !== undefined) redraw(bar.querySelector(".hud-controls")!, controls);
}
