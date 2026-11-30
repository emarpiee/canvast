// A window over everything, everywhere (the dock's free layer above every view: the canvas, the Library, Settings): the one shape of Pins
// windows and of Activity, and of any window to come that must stay in reach whatever is shown. It is a floating panel (`panelHtml`: a
// header with its title, tools and the button that closes it, a strip, a body that scrolls, a footer), moved by its header and sized from
// its edges by the dock, which keeps where it was put. Make one with `topWindow`, then `place` it once its parts are wired.
import type { PanelDock } from "./panel-dock";
import { panelHtml, type PanelParts } from "./panel";
import { pressCommand } from "../commands/registry";

export interface TopWindowSpec {
  /** Its dock id, kept with where it is (one per window: `pins:<id>`, `activity`). */
  id: string;
  /** Its name: the header's, the dock's and its buttons'. */
  title: string;
  /** Its parts (the header's title is `title`). */
  parts: Omit<PanelParts, "title">;
  /** Classes of its own, beside `layers-panel top-window`. */
  className?: string;
  testid?: string;
  /** The command its close button runs (with `closeOptions`): a window is closed as every action is, by a command. */
  closeCommand: string;
  closeOptions?: Record<string, unknown>;
  /** Its size the first time (px); then the person's. */
  width: number;
  height: number;
  maxWidth?: number;
  /** Opens again where it was closed, at its size (a window that is always this one: Activity). */
  keepPlace?: boolean;
}

export interface TopWindow {
  el: HTMLElement;
  /** Its body (what scrolls). */
  body: HTMLElement;
  /** Put it in the free layer, over everything (once its parts are wired). */
  place(): void;
  /** Take it away for good (its command's work: the window's own state is the caller's). */
  remove(): void;
  /** Whether it is open now. */
  readonly open: boolean;
}

/** Make a window over everything: its element, its close button wired to its command. */
export function topWindow(dock: PanelDock, spec: TopWindowSpec): TopWindow {
  const el = document.createElement("aside");
  el.className = `layers-panel top-window${spec.className ? ` ${spec.className}` : ""}`;
  if (spec.testid) el.dataset["testid"] = spec.testid;
  el.setAttribute("aria-label", spec.title);
  el.innerHTML = panelHtml({ ...spec.parts, title: spec.title });
  // commands: (its close command, spec.closeCommand)
  el.querySelector("[data-close]")?.addEventListener("click", () => void pressCommand(spec.closeCommand, spec.closeOptions ?? {}));
  let placed = false;
  return {
    el,
    body: el.querySelector<HTMLElement>(".panel-body")!,
    place: () => {
      if (placed) return;
      placed = true;
      document.body.append(el);
      dock.add(el, { id: spec.id, title: spec.title, side: "float", everywhere: true, ownWidth: true, maxWidth: spec.maxWidth ?? 1400, width: spec.width, height: spec.height });
    },
    remove: () => {
      if (!placed) return;
      placed = false;
      dock.remove(spec.id, spec.keepPlace);
    },
    get open() {
      return placed;
    },
  };
}
