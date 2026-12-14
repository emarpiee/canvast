import type { OpenWhere } from "./note-tabs";
import { commands } from "../commands/registry";
import type { Day } from "./dates";
import { AlarmClock, askNotifications } from "./alarms";
import { type PlannerHost, type PlannerTab, plannerCommands } from "./commands";
import { PlannerStore, type PlannerDeps } from "./store";
import type { PlannerView, ViewHostDeps } from "./view";
import type { Notices } from "../ui/notices";

/**
 * The Notes view (notes, tasks, boards, calendars, alarms) as one part the app installs in one place (app/main.ts): its tab, its commands,
 * its alarm clock and its file views come from here, and Settings > Notes > Notes view turns all of it off (`planner.on`): the tab goes,
 * its commands are not offered, the alarms stop. Nothing of it runs before it is asked for but the alarm clock, which reads the notes
 * once, a few seconds after the app opens, and then only what changes.
 */

export interface Planner {
  store: PlannerStore;
  clock(): AlarmClock | null;
  /** The view, made the first time it is shown. */
  view(): Promise<PlannerView>;
  /** The view if it is made already (so leaving it is at once, before the next view shows), else null. */
  made(): PlannerView | null;
  show(tab?: PlannerTab, open?: { hash?: string; day?: Day; where?: OpenWhere }): Promise<void>;
}

export interface InstallOptions extends PlannerDeps, Omit<ViewHostDeps, "store" | "clock"> {
  root: HTMLElement;
  notices: Notices;
  /** Shows the Notes view as the app's view (the app then calls `view().show`). */
  enter(): void;
}

let current: Planner | null = null;
/** The Notes view's parts, when it is on. */
export const planner = (): Planner | null => (current && current.store.deps.settings.get("planner.on") ? current : null);

export function installPlanner(o: InstallOptions): Planner {
  const store = new PlannerStore({ session: o.session, assets: o.assets, settings: o.settings });
  let clock: AlarmClock | null = null;
  let view: PlannerView | null = null;
  let making: Promise<PlannerView> | null = null;
  const on = (): boolean => o.settings.get("planner.on");
  const getView = (): Promise<PlannerView> =>
    view
      ? Promise.resolve(view)
      : (making ??= import("./view").then(({ mountPlannerView }) => (view = mountPlannerView(o.root, { store, clock: () => clock, importFiles: o.importFiles, fileNote: o.fileNote, showInLibrary: o.showInLibrary, showCanvas: o.showCanvas, library: o.library }))));
  const show = async (tab?: PlannerTab, open?: { hash?: string; day?: Day; where?: OpenWhere }): Promise<void> => {
    o.enter();
    await (await getView()).show(tab, open);
  };
  const host: PlannerHost = { store, clock: () => clock, show, pin: async (name, on) => (await getView()).pin(name, on) };
  commands.setProvider("planner", () => (on() ? plannerCommands(host) : []));
  // The alarm clock: on while the view and its alarms are on.
  const followAlarms = (): void => {
    const want = on() && o.settings.get("planner.alarms");
    if (want && !clock) (clock = new AlarmClock(store, o.notices)).start();
    else if (!want && clock) (clock.end(), (clock = null));
  };
  followAlarms(); // (on at once: what it reads of the notes waits until the app has opened, AlarmClock.start)
  o.settings.subscribe((key) => {
    if (key === "planner.on" || key === "planner.alarms") followAlarms();
    // (the browser asks once whether it may show notifications, when they are turned on)
    if (key === "planner.systemAlarms" && o.settings.get("planner.systemAlarms")) void askNotifications();
  });
  current = { store, clock: () => clock, view: getView, made: () => view, show };
  return current;
}
