import type { OpenWhere } from "./note-tabs";
import { commands } from "../commands/registry";
import type { Day } from "./dates";
import { AlarmClock, askNotifications } from "./alarms";
import { desktopBridge } from "../storage/desktop-bridge";
import { type PlannerHost, type PlannerTab, plannerCommands } from "./commands";
import { PlannerStore, type PlannerDeps } from "./store";
import type { PlannerView, ViewHostDeps } from "./view";
import type { Notices } from "../ui/notices";

/**
 * The Notes view (notes, tasks, boards, calendars, alarms) as one part the app installs in one place (app/main.ts): its tab, its commands,
 * its alarm clock and its file views come from here. It is a view of the app as the canvas and the Library are, always there. Nothing of it runs before it is asked for but the alarm clock, which reads the notes
 * once, a few seconds after the app opens, and then only what changes.
 */

export interface Planner {
  store: PlannerStore;
  clock(): AlarmClock | null;
  /** The view, made the first time it is shown. */
  view(): Promise<PlannerView>;
  /** The view if it is made already (so leaving it is at once, before the next view shows), else null. */
  made(): PlannerView | null;
  show(tab?: PlannerTab, open?: { hash?: string; day?: Day; where?: OpenWhere; write?: boolean }): Promise<void>;
  /** The hidden items shown or not any more: the lists follow, and a hidden note open is closed once they are locked. */
  hiddenChanged(on: boolean): Promise<void>;
}

export interface InstallOptions extends PlannerDeps, Omit<ViewHostDeps, "store" | "clock"> {
  root: HTMLElement;
  notices: Notices;
  /** Shows the Notes view as the app's view (the app then calls `view().show`). */
  enter(): void;
  /** Whether the app shows the Notes view now (one left while it was being made is not shown over the view chosen). */
  inView(): boolean;
}

let current: Planner | null = null;
/** The Notes view's parts, when it is on. */
export const planner = (): Planner | null => current;

export function installPlanner(o: InstallOptions): Planner {
  const store = new PlannerStore({ session: o.session, assets: o.assets, settings: o.settings });
  let clock: AlarmClock | null = null;
  let view: PlannerView | null = null;
  let making: Promise<PlannerView> | null = null;
  const getView = (): Promise<PlannerView> =>
    view
      ? Promise.resolve(view)
      : (making ??= import("./view")
          .then(({ mountPlannerView }) => (view = mountPlannerView(o.root, { store, clock: () => clock, importFiles: o.importFiles, fileNote: o.fileNote, showInLibrary: o.showInLibrary, showCanvas: o.showCanvas, library: o.library })))
          // (a view that could not be made is said, and made again the next time: never an empty page kept for good)
          .catch((e: unknown) => {
            making = null;
            o.root.replaceChildren();
            console.error("The Notes view could not open:", e);
            o.notices.push({ kind: "error", text: `The Notes view could not open: ${e instanceof Error ? e.message : String(e)}` });
            throw e;
          }));
  const show = async (tab?: PlannerTab, open?: { hash?: string; day?: Day; where?: OpenWhere; write?: boolean }): Promise<void> => {
    o.enter();
    const v = await getView();
    if (o.inView()) await v.show(tab, open);
  };
  const host: PlannerHost = { store, clock: () => clock, show, pin: async (name, on) => (await getView()).pin(name, on), shown: () => o.inView() };
  commands.setProvider("planner", () => plannerCommands(host));
  // The alarm clock: on while the view and its alarms are on.
  const followAlarms = (): void => {
    const want = o.settings.get("planner.alarms");
    if (want && !clock) (clock = new AlarmClock(store, o.notices)).start();
    else if (!want && clock) (clock.end(), (clock = null));
    // (the desktop app: closing its window only minimizes it while alarms are on and Run in background is)
    void desktopBridge()?.keepRunning(want && o.settings.get("planner.keepRunning"));
  };
  followAlarms(); // (on at once: what it reads of the notes waits until the app has opened, AlarmClock.start)
  o.settings.subscribe((key) => {
    if (key === "planner.alarms" || key === "planner.keepRunning") followAlarms();
    // (the browser asks once whether it may show notifications, when they are turned on)
    if (key === "planner.systemAlarms" && o.settings.get("planner.systemAlarms")) void askNotifications();
  });
  const hiddenChanged = async (on: boolean): Promise<void> => {
    if (!on) for (const r of store.rows.filter((x) => x.hidden)) await view?.closeNote(r.name);
    await store.refresh();
    o.library.hiddenShown();
  };
  // (a note deleted anywhere else closes in the Notes view's tabs too: Session.beforeDelete)
  o.session.beforeDelete.add((hashes) => (view ? view.letGo(hashes) : Promise.resolve(null)));
  current = { store, clock: () => clock, view: getView, made: () => view, show, hiddenChanged };
  return current;
}
