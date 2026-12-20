import { ICONS } from "./icons";
import { classWhen } from "./class-when";

export type AppView = "canvas" | "assets" | "notes" | "settings" | "photocraft" | "painting";

/**
 * The top-level switch to the Assets view, and the way into the Settings view: the Assets tab here, and the Settings button at the far end of
 * the top right, beside the dock and in every view (`data-view="settings"`, pressed while Settings is open; any button with that attribute opens it). The Canvas view is the
 * navigator's infinity button, the first control (ADR 0079); here no tab is selected while the canvas is open.
 */
export function mountViewSwitch(root: HTMLElement, onSelect: (v: AppView) => void, /** The PhotoCraft tab beside Library (Settings > ArtCraft > PhotoCraft). */ photoCraft = false): (v: AppView) => void {
  root.innerHTML = `
    <div class="view-switch" data-cmd-group="Navigate" role="tablist" aria-label="View" data-view-state>
      <button type="button" role="tab" data-view="assets" data-command="go.library" data-testid="view-assets" title="Library">${ICONS.images}<span>Library</span></button>
      <button type="button" role="tab" data-view="notes" data-command="go.notes" data-testid="view-notes" title="Notes: notes, tasks, kanban, calendars">${ICONS.notebookPen}<span>Notes</span></button>
      <button type="button" role="tab" data-view="painting" data-command="go.painting" data-testid="view-painting" title="Painting: pixels, brushes and layers" hidden>${ICONS.painting}<span>Painting</span></button>
    </div>
    <div class="view-settings" data-cmd-group="Navigate" data-view-state><button type="button" class="agent-chip" data-command="agents.activity" data-testid="agent-chip" data-state="waiting" hidden aria-label="AI agent: waiting for one" title="AI agent: waiting for one">${ICONS.tabAgents}</button><button type="button" data-command="activity.show" data-testid="activity-open" aria-label="Activity" title="Activity: what you and AI agents did">${ICONS.history}</button><button type="button" data-command="pins.open" data-testid="reference-open" aria-label="Pins" title="Pins: the canvas in a window above every view (Shift+R)">${ICONS.pin}</button><button type="button" data-view="settings" data-testid="view-settings" aria-pressed="false" aria-label="Settings" title="Settings">${ICONS.settings}</button></div>`;
  // PhotoCraft's set, after the canvas's (#photocraft-switch): its tab, and its × while it runs
  const pc = photoCraft ? document.getElementById("photocraft-switch") : null;
  if (pc) {
    pc.innerHTML = `<div class="view-switch pc-switch" data-cmd-group="Navigate" role="tablist" aria-label="PhotoCraft" data-view-state><button type="button" role="tab" data-view="photocraft" data-testid="view-photocraft" aria-label="PhotoCraft" title="PhotoCraft, the photo editor">${ICONS.photoCraft}</button><button type="button" class="view-close" data-photocraft-close data-testid="photocraft-close" hidden aria-label="Close PhotoCraft (it asks first when something is not saved)" title="Close PhotoCraft">${ICONS.x}</button></div>`;
    // view-state: (which view shows: also the commands go.canvas, go.library and the Settings pages)
    pc.addEventListener("click", (e) => {
      const t = (e.target as HTMLElement).closest<HTMLButtonElement>('[role="tab"]');
      if (t) onSelect("photocraft");
    });
  }
  // (classes for the stylesheet: the PhotoCraft tab joins its × while it shows; the top right makes room for the AI agent's button while it shows)
  const pcSwitch = pc?.querySelector<HTMLElement>(".pc-switch"), pcClose = pc?.querySelector<HTMLElement>(".view-close");
  if (pcSwitch && pcClose) classWhen(pcSwitch, "has-close", () => !pcClose.hidden, [pcClose], ["hidden"]);
  const agentChip = root.querySelector<HTMLElement>(".agent-chip");
  if (agentChip) classWhen(document.documentElement, "has-agent-chip", () => !agentChip.hidden, [agentChip], ["hidden"]);
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]'), ...(pc ? [...pc.querySelectorAll<HTMLButtonElement>('[role="tab"]')] : [])];
  const set = (v: AppView): void => {
    // The Settings button is a button of its own at the top right in every view (not one of the buttons of a bar).
    const gear = document.querySelector<HTMLElement>('button[data-view="settings"]');
    const slot = root.querySelector<HTMLElement>(".view-settings");
    if (gear && slot && gear.parentElement !== slot) slot.append(gear);
    for (const b of document.querySelectorAll<HTMLElement>('[data-view="settings"]')) b.setAttribute("aria-pressed", String(v === "settings"));
    for (const t of tabs) {
      if (t.hidden) continue;
      const on = t.dataset["view"] === v;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on || (v === "canvas" && t.dataset["view"] === "assets") ? 0 : -1;
    }
  };
  // view-state: (which view shows: also the commands go.canvas, go.library and the Settings pages)
  root.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLButtonElement>('[role="tab"]');
    if (t) onSelect(t.dataset["view"] as AppView);
  });
  // view-state: (which view shows: also the commands go.canvas, go.library and the Settings pages)
  document.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest('[data-view="settings"]')) onSelect("settings");
  });
  // view-state: (the tabs' arrow keys: which view shows, as the clicks above)
  root.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const shown = tabs.filter((t) => !t.hidden);
    const i = shown.findIndex((t) => t === document.activeElement);
    if (i < 0) return;
    const next = shown[(i + (e.key === "ArrowRight" ? 1 : shown.length - 1)) % shown.length]!;
    next.focus();
    onSelect(next.dataset["view"] as AppView);
    next.focus(); // the view that opens may take focus; the arrow keys stay on the tab list, as in any tab list
    e.preventDefault();
    e.stopPropagation();
  });
  return set;
}
