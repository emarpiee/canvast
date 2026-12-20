import { commands } from "../commands/registry";
import type { Command, OptionSpec, Result, RunContext } from "../commands/types";
import { setSetting } from "../commands/settings-commands";
import type { SettingsStore } from "../settings/settings";
import { packageOn } from "../app/packages";
import type { Session } from "../app/session";
import type { AssetLibrary } from "../assets/asset-library";
import { meta } from "../assets/asset-catalog";
import { zipEntry } from "../assets/art-preview";
import { writeZip } from "../storage/zip";
import { fileInLibrary } from "../app/library-filing";
import { splitName } from "../doc/file-names";
import { ICONS } from "./icons";
import { PanelDock } from "./panel-dock";
import { panelHtml } from "./panel";
import { openMoreMenu, type MenuItem } from "./more-menu";
import { openLibraryPicker } from "./library-picker";
import { openColourPopover, pickerPrefs } from "./colour-popover";
import { createColourPicker } from "../colour-picker";
import { PAINTING_ACTIONS, ACTION_IDS, keyList, type PaintingAction, type PaintingApp, type PanelId, type PaintMenuRow } from "../painting";
import { keyCommand, registerKeyCommands } from "../settings/keymap";

/**
 * The painting tool in canvast (src/painting/, a package that knows nothing of the app): this file is its one link. It gives the package
 * what it asks of a host (icons, the colour picker, where its settings are kept), docks its panels in a dock of its own view, runs each
 * of its actions as the command `painting.<action>`, and keeps paintings in the library as OpenRaster files.
 *
 * Settings > Painting > Painting tool switches it as a whole: off, its tab, view, panels and commands are gone and its code is never
 * read (it is read the first time the view opens). Paintings stay in the library and on canvases as pictures, and PhotoCraft opens them.
 *
 * AI agents and other outside callers may make, open, save, place and arrange paintings, but not paint strokes, fill or clear: those are
 * refused to them, except in a test setup (canvast opened with #debug, as the automated tests and test builds are).
 */
export interface PaintingDeps {
  settings: SettingsStore;
  session: Session;
  assets: AssetLibrary;
  /** A line for the person (the app's notices). */
  say(text: string): void;
  /** Show the Painting view (the app's view switch then calls `show`). */
  enterView(): void;
  /** Show the canvas. */
  toCanvas(): void;
  /** Whether the Painting view is the one shown. */
  inView(): boolean;
  /** A library item opened in PhotoCraft (when it is in this build). */
  photoCraft?: (hash: string) => void;
}

export interface PaintingHostApi {
  /** Whether the tool is switched on (Settings > Painting). */
  enabled(): boolean;
  show(): void;
  hide(): void;
  /** For the debug hook: the tool's state (null until its view opened once). */
  state(): Record<string, unknown> | null;
  /** Save what is open, if it has changes (leaving, closing the app). */
  saveIfChanged(): Promise<void>;
  /** For tests: a pixel of a layer or of the picture, and how much is selected. */
  pixel(x: number, y: number, layer?: string): number[] | null;
  selected(): number;
}

const TEST_SETUP = (): boolean => typeof location !== "undefined" && location.hash.includes("debug");
const RISK = { paint: "refused", edit: "edit", file: "edit", view: "edit", read: "read" } as const;

export function mountPaintingHost(d: PaintingDeps): PaintingHostApi {
  const { settings, session, assets } = d;
  const on = (): boolean => packageOn("painting"); // (the developer's switch: src/app/packages.ts)
  let app: PaintingApp | null = null;
  let loading: Promise<PaintingApp> | null = null;
  let dock: PanelDock | null = null;
  let hash: string | null = null;
  let section: HTMLElement | null = null;
  let autoTimer = 0;

  /** The tool's keys in Settings > Shortcuts (kept with the workspace): listed now, and again when the person makes or deletes a pie. */
  const listKeys = (): void => {
    if (!on()) return registerKeyCommands("painting.", []);
    registerKeyCommands("painting.", keyList(settings.get("painting.quick")).map((k) => keyCommand(`painting.${k.id}`, k.name, k.group, k.key, k.none ? [] : k.key, "painting")));
  };
  listKeys();

  /** The view, made the first time it is needed: the package is read then. */
  function ensure(): Promise<PaintingApp> {
    if (app) return Promise.resolve(app);
    loading ??= (async () => {
      const pkg = await import("../painting");
      section = document.createElement("section");
      section.id = "painting-view";
      section.className = "painting-view";
      section.setAttribute("aria-label", "Painting");
      section.hidden = true;
      const left = document.createElement("div"), right = document.createElement("div");
      left.className = "pt-side is-left";
      right.className = "pt-side is-right";
      document.body.append(section);
      const made = pkg.createPainting({
        runCommand: (a, o) => void commands.press(`painting.${a}`, { ...o }),
        icon: (n) => (ICONS as Record<string, string>)[n] ?? "",
        chooseColour: (anchor, name, value, pick) => openColourPopover(anchor, { name, value, onInput: pick }),
        colourPicker: (el, value, pick) => {
          const p = createColourPicker({ ...pickerPrefs(() => undefined), value, alpha: false, onChange: pick, sliders: false });
          el.append(p.el);
          return (hex) => p.setValue(hex);
        },
        menu: (anchor, title, rows) => openMoreMenu(anchor, menuItems(rows), title),
        pickPicture: async (anchor) => {
          const list = (await session.catalog?.list().catch(() => undefined))?.entries ?? [];
          const items = list.filter((e) => e.present && !meta(e).hidden && /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(e.name)).sort((x, y) => y.importedAt - x.importedAt).map((e) => ({ hash: e.hash, name: e.name, thumb: async () => (await session.catalog?.thumb(e.hash).catch(() => undefined))?.blob }));
          const h = await openLibraryPicker(anchor, items, { noun: ["picture", "pictures"] });
          return h ? { hash: h, name: items.find((i) => i.hash === h)?.name ?? "" } : null;
        },
        loadPicture: async (h) => {
          const rec = await assets.record(h).catch(() => undefined);
          return rec ? await createImageBitmap(rec.blob).catch(() => null) : null;
        },
        panelHere: (id) => panelHere(id),
        putBack: (id) => putBack(id),
        panelShown: (id) => panelShown(id),
        setting: (n) => settings.get(`painting.${n}` as never),
        onSetting: (fn) => void settings.subscribe((k) => String(k).startsWith("painting.") && fn(String(k).slice(9))),
        keysChanged: () => listKeys(),
        keepQuick: (json) => setSetting("painting.quick", json),
        keepSetting: (n, v) => setSetting(`painting.${n}` as never, v as never),
        prefs: () => settings.get("painting.prefs"),
        keepPrefs: (json) => setSetting("painting.prefs", json),
        say: d.say,
      });
      section.append(made.root);
      made.root.querySelector(".pt-stage")!.append(left, right);
      dock = new PanelDock(left, right, {
        initial: settings.get("painting.dock"),
        persist: (json) => setSetting("painting.dock", json),
        narrow: () => matchMedia("(max-width: 640px)").matches,
        autoFold: () => ({ mode: "off", keep: 0 }),
        ids: { float: "painting-dock-float", top: "painting-dock-top" },
      });
      for (const p of pkg.PANELS) {
        const box = document.createElement("section");
        box.className = "layers-panel pt-dock-panel";
        box.dataset["testid"] = `painting-panel-${p.id}`;
        box.innerHTML = panelHtml({ title: p.title, body: "" });
        box.querySelector(".panel-body")!.append(made.panels[p.id]);
        // commands: painting.showPanel (its × hides the panel; Panels on the bar or W shows it again)
        box.querySelector("[data-close]")?.addEventListener("click", () => void commands.press("painting.showPanel", { panel: p.id, on: false }));
        dock.add(box, { id: `painting-${p.id}`, title: p.title, side: p.side, width: 268 });
        boxes.set(p.id, box);
      }
      addPanelsButton(made);
      app = made;
      await openFirst(made);
      return made;
    })();
    return loading;
  }
  const boxes = new Map<PanelId, HTMLElement>();

  /** The bar's Panels button: which panels show. */
  function addPanelsButton(a: PaintingApp): void {
    const bar = a.root.querySelector(".pt-bar");
    if (!bar) return;
    const b = document.createElement("div");
    b.className = "pt-group";
    b.innerHTML = `<button type="button" class="pt-btn" data-panels aria-haspopup="menu" aria-label="Panels" title="Panels: show or hide">${ICONS.panelRight}</button>`;
    bar.append(b);
    // view-state: (which panels show: a menu of them)
    b.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-panels]");
      if (!btn) return;
      openMoreMenu(btn, [...boxes].map(([id, box]) => ({ label: box.querySelector("h2")?.textContent ?? id, icon: ICONS.panelRight, hint: box.hidden ? "Show it" : "Hide it", checked: !box.hidden, command: "painting.showPanel", run: () => void commands.press("painting.showPanel", { panel: id }) })), "Panels", { keepOpen: true });
    });
  }

  /**
   * The panels shown at the pointer (their quick keys), each floating in a box of its own with its title, until it is put back where it
   * was (docked, or hidden as it was). Several can float at once. Where each goes, and when it goes back, the package decides.
   */
  const floating = new Map<PanelId, { box: HTMLElement; pop: HTMLElement; parent: ParentNode; next: Node | null; hidden: boolean }>();
  function panelHere(id: PanelId): HTMLElement | null {
    const box = boxes.get(id);
    if (!box || !app) return null;
    putBack(id);
    const parent = box.parentNode;
    if (!parent) return null;
    const pop = document.createElement("div");
    pop.className = "pt-under";
    pop.dataset["testid"] = "painting-under";
    pop.dataset["panel"] = id;
    // (its own title bar moves it, as a floating window's does)
    const title = box.querySelector<HTMLElement>(".panel-head");
    floating.set(id, { box, pop, parent, next: box.nextSibling, hidden: box.hidden === true });
    box.hidden = false;
    pop.append(box);
    document.body.append(pop);
    if (title && !title.dataset["moves"]) {
      title.dataset["moves"] = "1";
      // view-state: (a floating panel is moved by its title, as a window is)
      title.addEventListener("pointerdown", (e) => {
        const pop = floating.get(id)?.pop;
        if (e.button !== 0 || (e.target as HTMLElement).closest("button") || !pop) return;
        const r = pop.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
        title.setPointerCapture(e.pointerId);
        const move = (m: PointerEvent): void => {
          pop.style.left = `${m.clientX - dx}px`;
          pop.style.top = `${m.clientY - dy}px`;
        };
        const up = (): void => {
          title.removeEventListener("pointermove", move);
          title.removeEventListener("pointerup", up);
          title.removeEventListener("pointercancel", up);
        };
        title.addEventListener("pointermove", move);
        // view-state: (the move ends)
        title.addEventListener("pointerup", up);
        // view-state: (the move ends)
        title.addEventListener("pointercancel", up);
        e.preventDefault();
      });
    }
    return pop;
  }
  /** A floating panel back where it was (every one: no id). */
  function putBack(id?: PanelId): void {
    for (const [k, f] of [...floating]) {
      if (id && k !== id) continue;
      f.parent.insertBefore(f.box, f.next);
      f.box.hidden = f.hidden;
      f.pop.remove();
      floating.delete(k);
    }
  }
  /** The package's menu rows as the app's menu: each runs its action as its command (a group of rows, its first row's). */
  const menuItems = (rows: readonly PaintMenuRow[]): MenuItem[] =>
    rows.map((r) => {
      const sub = r.sub ? menuItems(r.sub) : undefined;
      const command = r.does ? `painting.${r.does[0]}` : (sub?.[0]?.command ?? "painting.layerProperties");
      return { label: r.name, icon: (ICONS as Record<string, string>)[r.icon] ?? "", hint: r.off ? `Not now: ${r.off}` : r.hint, ...(r.sep ? { sep: true } : {}), ...(r.checked !== undefined ? { checked: r.checked } : {}), ...(r.off ? { disabled: true } : {}), ...(sub ? { sub } : {}), command, run: () => void (r.does && commands.press(command, { ...(r.does[1] ?? {}) })) };
    });
  /** Whether a panel shows in its place (not hidden, not floating). */
  const panelShown = (id: PanelId): boolean => !floating.has(id) && boxes.get(id)?.hidden === false;

  // ---- files
  const stamp = (): string => {
    const t = new Date(), p = (n: number): string => String(n).padStart(2, "0");
    return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}`;
  };
  async function blank(a: PaintingApp, w?: number, h?: number): Promise<void> {
    const pkg = await import("../painting");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(w ?? (settings.get("painting.width") || Math.min(4096, screen.width * dpr)));
    const H = Math.round(h ?? (settings.get("painting.height") || Math.min(4096, screen.height * dpr)));
    hash = null;
    a.show(pkg.Painting.blank(W, H, settings.get("painting.paper")), `Painting ${stamp()}.ora`);
    a.recorder.clear();
  }
  async function openFirst(a: PaintingApp): Promise<void> {
    const last = settings.get("painting.last");
    const e = last ? await session.catalog?.entry(last).catch(() => undefined) : undefined;
    if (e && !e.deletedAt && !meta(e).hidden && (await load(a, last).catch(() => false))) return;
    await blank(a);
  }
  async function load(a: PaintingApp, h: string): Promise<boolean> {
    const rec = await assets.record(h).catch(() => undefined);
    if (!rec) return false;
    const pkg = await import("../painting");
    const p = await pkg.fromOra((name) => zipEntry(rec.blob, [name]));
    if (typeof p === "string") {
      d.say(`“${rec.name}” could not be opened: ${p}`);
      return false;
    }
    hash = h;
    a.show(p, rec.name);
    a.recorder.clear();
    // its timelapse, kept beside its layers
    const list = await zipEntry(rec.blob, ["canvast/timelapse.json"]);
    try {
      const info = list ? (JSON.parse(await list.text()) as { frames?: unknown; every?: unknown; on?: unknown }) : null;
      const n = typeof info?.frames === "number" ? Math.min(5000, info.frames) : 0;
      for (let i = 0; i < n; i++) {
        const f = await zipEntry(rec.blob, [`canvast/timelapse/${String(i).padStart(5, "0")}.webp`]);
        if (f) a.recorder.frames.push(new Blob([f], { type: "image/webp" }));
      }
      if (typeof info?.every === "number") a.recorder.every = info.every;
      a.recorder.on = info?.on === true;
    } catch {
      // (a timelapse that cannot be read is left out; the painting opens)
    }
    // its own pies' values (local pies), kept beside its layers
    try {
      const pies = await zipEntry(rec.blob, ["canvast/pies.json"]);
      const m = pies ? (JSON.parse(await pies.text()) as unknown) : null;
      if (m && typeof m === "object" && !Array.isArray(m)) a.localPies = Object.fromEntries(Object.entries(m as Record<string, unknown>).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k.slice(0, 40), (v as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 24)]));
    } catch {
      // (left out when it cannot be read)
    }
    setSetting("painting.last", h);
    return true;
  }
  let saving: Promise<string | null> = Promise.resolve(null);
  /** Save the painting into the library (a new version of its item, or a new item in the paintings' folder). Its hash, or null. */
  function save(a: PaintingApp): Promise<string | null> {
    const next = saving.then(() => saveNow(a));
    saving = next.catch(() => null);
    return next;
  }
  async function saveNow(a: PaintingApp): Promise<string | null> {
    const p = a.painting;
    if (!p) return null;
    const pkg = await import("../painting");
    await a.recorder.pack();
    const frames = a.recorder.frames.map((data, i) => ({ name: `canvast/timelapse/${String(i).padStart(5, "0")}.webp`, data }));
    const extras = [
      ...frames,
      { name: "canvast/timelapse.json", data: new Blob([JSON.stringify({ frames: frames.length, every: a.recorder.every, on: a.recorder.on })], { type: "application/json" }) },
      ...(Object.keys(a.localPies).length ? [{ name: "canvast/pies.json", data: new Blob([JSON.stringify(a.localPies)], { type: "application/json" }) }] : []),
    ];
    const parts = await pkg.oraParts(p, extras);
    const blob = await writeZip(parts.map((x) => ({ name: x.name, data: x.data })));
    const file = new File([blob], a.name, { type: pkg.ORA_MIME });
    let h: string | null;
    const had = hash ? await session.catalog?.entry(hash).catch(() => undefined) : undefined;
    if (hash && had && !had.deletedAt) h = await session.saveVersion(hash, file);
    else {
      const { record } = await assets.importFileDetailed(file, true);
      h = record.hash;
      const where = await fileInLibrary(session, h, settings.get("painting.folder"), ["painting"]);
      d.say(`“${a.name}” saved to ${where}`);
    }
    if (!h) return null;
    hash = h;
    a.saved(a.name);
    setSetting("painting.last", h);
    return h;
  }
  async function keepFile(blob: Blob | null, name: string, what: string): Promise<Result> {
    if (!blob) return { ok: false, error: `The ${what} could not be made here.` };
    const { record } = await assets.importFileDetailed(new File([blob], name, { type: blob.type }), true);
    const where = await fileInLibrary(session, record.hash, settings.get("painting.folder"), ["timelapse"]);
    d.say(`The ${what} “${record.name}” is in ${where}`);
    return { ok: true, made: [record.hash], what: record.name };
  }
  const baseName = (a: PaintingApp): string => splitName(a.name).stem;

  // ---- autosave: while it has changes, every few minutes; never while a stroke is painted
  settings.subscribe((k) => k === "painting.autosave" && arm());
  function arm(): void {
    clearInterval(autoTimer);
    const m = settings.get("painting.autosave");
    // (a save is the command painting.save, as when the person saves: every change of the library is a command's)
    if (m > 0) autoTimer = window.setInterval(() => void (app?.unsaved && app.painting && commands.press("painting.save")), m * 60_000);
  }
  arm();

  // ---- commands
  const optionsOf = (a: PaintingAction): OptionSpec[] => ("options" in PAINTING_ACTIONS[a] ? (PAINTING_ACTIONS[a].options as readonly OptionSpec[]) : []).map((o) => ({ ...o }));
  async function exec(a: PaintingAction, o: Record<string, unknown>, ctx: RunContext): Promise<Result> {
    const ap = await ensure();
    const allowPaint = ctx.caller !== "agent" || TEST_SETUP();
    switch (a) {
      case "new": {
        if (ap.unsaved && ap.painting && ap.painting.strokes > 0) await save(ap);
        await blank(ap, typeof o["width"] === "number" ? o["width"] : undefined, typeof o["height"] === "number" ? o["height"] : undefined);
        return { ok: true, what: ap.name };
      }
      case "open": {
        let h = typeof o["hash"] === "string" ? o["hash"] : null;
        if (!h) {
          if (ctx.caller === "agent") return { ok: false, error: '"hash" names the library item to open.' };
          const list = (await session.catalog?.list().catch(() => undefined))?.entries ?? [];
          const items = list.filter((e) => e.present && !meta(e).hidden && /\.ora$/i.test(e.name)).sort((x, y) => y.importedAt - x.importedAt).map((e) => ({ hash: e.hash, name: e.name, thumb: async () => (await session.catalog?.thumb(e.hash).catch(() => undefined))?.blob }));
          h = await openLibraryPicker(null, items, { noun: ["painting", "paintings"] });
          if (!h) return { ok: true, unseen: true };
        }
        if (ap.unsaved && ap.painting && ap.painting.strokes > 0) await save(ap);
        return (await load(ap, h)) ? { ok: true, what: ap.name } : { ok: false, error: "That item is not a painting this can open (OpenRaster, .ora)." };
      }
      case "save": {
        const h = await save(ap);
        return h ? { ok: true, changed: [h], what: ap.name } : { ok: false, error: "The painting was not saved." };
      }
      case "place": {
        const h = await save(ap);
        if (!h) return { ok: false, error: "The painting was not saved, so it was not placed." };
        d.toCanvas();
        const n = await session.placeAssets([h]);
        return n ? { ok: true, made: [h] } : { ok: false, error: "It could not be placed: open a canvas first." };
      }
      case "photocraft": {
        if (!d.photoCraft) return { ok: false, error: "PhotoCraft is not in this edition." };
        const h = await save(ap);
        if (!h) return { ok: false, error: "The painting was not saved." };
        d.photoCraft(h);
        return { ok: true };
      }
      case "exportGif":
        d.say("Making the GIF…");
        return keepFile(await ap.recorder.gif(), `${baseName(ap)} timelapse.gif`, "timelapse GIF");
      case "exportVideo":
        d.say(`Making the video: it takes ${Math.max(1, Math.round((ap.recorder.count + 10) / 10))} s`);
        return keepFile(await ap.recorder.video(), `${baseName(ap)} timelapse.${MediaRecorder.isTypeSupported("video/mp4;codecs=avc1") ? "mp4" : "webm"}`, "timelapse video");
      default: {
        const r = ap.act(a, o, allowPaint);
        return r.ok ? { ok: true, ...(r.what ? { what: r.what } : {}), ...(r.id ? { made: [r.id] } : {}) } : { ok: false, error: r.error };
      }
    }
  }
  commands.setProvider("painting", (): Command[] => {
    if (!on()) return [];
    return ACTION_IDS.filter((a) => a !== "photocraft" || !!d.photoCraft).map((a): Command => {
      const s = PAINTING_ACTIONS[a];
      const risk = s.kind === "paint" ? (TEST_SETUP() ? "edit" : "refused") : a === "recordClear" || a === "layerDelete" || a === "checkpointDelete" ? "confirm" : RISK[s.kind];
      return {
        id: `painting.${a}`, title: s.title, group: "Painting", kind: "painting", hint: s.hint, icon: (ICONS as Record<string, string>)[s.icon] ?? ICONS.painting, risk,
        ...("keys" in s && s.keys ? { keys: s.keys } : {}),
        ...(optionsOf(a).length ? { options: optionsOf(a) } : {}),
        // (outside the Painting view they are found only with @painting: the canvas's own Undo, Fill or Ungroup come first)
        ...(d.inView() ? {} : { quiet: true }),
        // (a stroke's points are many: no macro records them; the view's own runs are the person's)
        ...(a === "stroke" ? { record: false, unlisted: true } : {}),
        ...(a === "layerPick" || a === "layerSet" || a === "checkpointBack" || a === "checkpointDelete" || a === "pickColour" ? { unlisted: true } : {}),
        why: () => null,
        exec: (o, ctx) => exec(a, { ...o }, ctx),
      };
    });
  });
  commands.setProvider("painting-view", (): Command[] => (!on() ? [] : [
    { id: "go.painting", group: "Navigate", kind: "navigate", title: "Painting view", hint: "Paint with pixels, brushes and layers", icon: ICONS.painting, risk: "edit", why: () => null, exec: () => (d.enterView(), { ok: true }) },
    {
      id: "painting.showPanel", group: "Painting", kind: "painting", title: "Painting panel", hint: "Show or hide a panel of the Painting view", icon: ICONS.panelRight, risk: "edit", why: () => null, ...(d.inView() ? {} : { quiet: true }),
      options: [{ name: "panel", type: "choice", doc: "brushes, colour, layers, versions or recorder", choices: ["brushes", "colour", "layers", "versions", "recorder"], required: true }, { name: "on", type: "boolean", doc: "shown (default: the other)" }],
      exec: async (o) => {
        await ensure();
        const box = boxes.get(o["panel"] as PanelId);
        if (!box) return { ok: false, error: '"panel" is brushes, colour, layers, versions or recorder.' };
        putBack(o["panel"] as PanelId); // (one floating at the pointer goes back first)
        box.hidden = typeof o["on"] === "boolean" ? !o["on"] : !box.hidden;
        return { ok: true, what: box.hidden ? "hidden" : "shown" };
      },
    },
  ]));

  /** Save what is open when it has changes (the command painting.save, as the person's Save). */
  async function saveIfChanged(): Promise<void> {
    if (app?.unsaved && app.painting && app.painting.strokes > 0) await commands.execute("painting.save", {}, { caller: "ui" }).catch(() => null);
  }

  return {
    enabled: on,
    show() {
      void ensure().then((a) => {
        if (!d.inView()) return;
        section!.hidden = false;
        a.visible(true);
      });
    },
    hide() {
      putBack();
      if (section) section.hidden = true;
      app?.visible(false);
      void saveIfChanged();
    },
    state: () => (app ? { ...app.state(), hash, panels: Object.fromEntries([...boxes].map(([id, b]) => [id, !b.hidden])) } : null),
    saveIfChanged,
    pixel: (x, y, layer) => app?.pixel(x, y, layer) ?? null,
    selected: () => app?.selected() ?? 0,
  };
}
