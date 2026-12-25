/**
 * The keymap (ADR 0158): every key shortcut is a command with a binding the person can change in Settings > Shortcuts, as one key or a chord
 * (F, Ctrl+Shift+F, Alt+Q). The code that does the work still listens for one fixed key for each command (its `internal` combo); a small layer
 * in front of it (`installKeymap`) turns the key that is pressed into that internal key, and swallows an internal key whose command was given
 * another binding. So no handler needs to know about the person's choices.
 */
import { internal } from "../commands/guard";
import type { SettingsStore } from "./settings";

/** A key chord as text: modifiers in the order Ctrl, Alt, Shift, then the key ("Ctrl+Shift+F", "Alt+Q", "F", "Space", "ArrowLeft"). Ctrl stands for Cmd too. */
export type Combo = string;

interface Parts {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

const NAMED: Record<string, string> = {
  space: "Space", spacebar: "Space", esc: "Escape", escape: "Escape", enter: "Enter", return: "Enter", tab: "Tab", backspace: "Backspace", del: "Delete", delete: "Delete",
  home: "Home", end: "End", pageup: "PageUp", pagedown: "PageDown", insert: "Insert", left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown",
  arrowleft: "ArrowLeft", arrowright: "ArrowRight", arrowup: "ArrowUp", arrowdown: "ArrowDown",
};

const isLetterOrDigit = (k: string): boolean => /^[A-Z0-9]$/.test(k);

/** A combo as its parts, or null when the text is not one. */
export function parseCombo(text: string): Parts | null {
  const m = /^((?:(?:ctrl|control|cmd|meta|alt|option|shift)\+)*)(.+)$/i.exec(text.trim());
  if (!m) return null;
  const mods = m[1]!.toLowerCase().split("+").filter(Boolean);
  let key = m[2]!;
  if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(key)) key = key.toUpperCase();
  else if (key.length === 1) key = key === " " ? "Space" : key.toUpperCase();
  else key = NAMED[key.toLowerCase()] ?? "";
  if (!key) return null;
  const shiftable = isLetterOrDigit(key) || key.length > 1;
  return {
    ctrl: mods.some((x) => x === "ctrl" || x === "control" || x === "cmd" || x === "meta"),
    alt: mods.some((x) => x === "alt" || x === "option"),
    shift: mods.includes("shift") && shiftable, // (a shifted symbol is the symbol: "+" is "+", not "Shift+=")
    key,
  };
}

export function formatCombo(p: Parts): Combo {
  return [p.ctrl ? "Ctrl" : "", p.alt ? "Alt" : "", p.shift ? "Shift" : "", p.key].filter(Boolean).join("+");
}

/** The canonical text of a combo (null when it is not one). */
export function normalizeCombo(text: string): Combo | null {
  const p = parseCombo(text);
  return p ? formatCombo(p) : null;
}

/** The combo of a key event (null for a press of a modifier alone). */
export function comboOfEvent(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): Combo | null {
  const k = e.key;
  if (k === "Control" || k === "Shift" || k === "Alt" || k === "Meta" || k === "AltGraph" || k === "CapsLock" || k === "Dead" || k === "Unidentified") return null;
  let key: string;
  if (e.altKey && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3); // (Alt changes the letter on some systems: the key itself is meant)
  else if (e.altKey && /^Digit[0-9]$/.test(e.code)) key = e.code.slice(5);
  else if (k === " ") key = "Space";
  else if (k.length === 1) key = k.toUpperCase();
  else key = /^F([1-9]|1[0-9]|2[0-4])$/.test(k) ? k : (NAMED[k.toLowerCase()] ?? k);
  return formatCombo({ ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, shift: e.shiftKey && (isLetterOrDigit(key) || key.length > 1), key });
}

/** What to dispatch so that the handlers see this combo pressed. */
export function eventInit(combo: Combo, repeat = false): KeyboardEventInit {
  const p = parseCombo(combo)!;
  const letter = /^[A-Z]$/.test(p.key);
  return {
    key: p.key === "Space" ? " " : letter ? (p.shift ? p.key : p.key.toLowerCase()) : p.key,
    code: p.key === "Space" ? "Space" : letter ? `Key${p.key}` : /^[0-9]$/.test(p.key) ? `Digit${p.key}` : p.key,
    ctrlKey: p.ctrl,
    altKey: p.alt,
    shiftKey: p.shift,
    repeat,
    bubbles: true,
    cancelable: true,
  };
}

/** How a combo reads in the interface ("Ctrl+Shift+F"; a bare letter as itself). */
export const displayCombo = (c: Combo): string => c.replace("ArrowLeft", "Left").replace("ArrowRight", "Right").replace("ArrowUp", "Up").replace("ArrowDown", "Down");

/** Where a key works: on the canvas, in a note, in the Painting view, or everywhere. */
export type KeyScope = "canvas" | "global" | "note" | "painting";

export interface KeyCommand {
  readonly id: string;
  readonly name: string;
  readonly group: string;
  /** The combos the handlers listen for; the first is the one a binding is turned into. */
  readonly internal: readonly Combo[];
  /** What the command is bound to at first. */
  readonly defaults: readonly Combo[];
  /** `canvas`: only on the canvas (the Library and Settings have their own keys); `global`: also in the Library; `note`: while the focus is
   *  in a note (the notes editor), wherever it is open: its keys there are its own, the canvas's same keys stay the canvas's. */
  readonly scope: KeyScope;
}

const cmd = (id: string, name: string, group: string, internal: Combo | readonly Combo[], defaults?: Combo | readonly Combo[], scope: KeyScope = "canvas"): KeyCommand => {
  const i = typeof internal === "string" ? [internal] : internal;
  const d = defaults === undefined ? i : typeof defaults === "string" ? [defaults] : defaults;
  return { id, name, group, internal: i, defaults: d, scope };
};

export const TOOLS_GROUP = "Tools";
export const STEP_GROUP = "Step to the next object";
export const VIEW_GROUP = "View";
export const FIND_GROUP = "Find and commands";
export const EDIT_GROUP = "Editing";
export const BOOKMARK_GROUP = "Bookmarks";
export const NOTES_GROUP = "Notes";

/** Every command that has a key, in the order Settings lists them. */
export const KEY_COMMANDS: KeyCommand[] = [
  cmd("tool.hand", "Hand (pan)", TOOLS_GROUP, "H"),
  cmd("tool.select", "Select", TOOLS_GROUP, "V"),
  cmd("tool.scale", "Scale", TOOLS_GROUP, "K"),
  cmd("tool.node", "Edit nodes", TOOLS_GROUP, "N"),
  cmd("tool.pen", "Pen", TOOLS_GROUP, "P"),
  cmd("tool.shape", "Shape", TOOLS_GROUP, "U"),
  cmd("tool.balloon", "Speech balloon", TOOLS_GROUP, "Q"),
  cmd("tool.panel", "Comic panel", TOOLS_GROUP, "J"),
  cmd("tool.path", "Path (curves)", TOOLS_GROUP, "B"),
  cmd("tool.sheet", "Sheet", TOOLS_GROUP, "C"),
  cmd("tool.lasso", "Lasso", TOOLS_GROUP, "L"),
  cmd("tool.text", "Text", TOOLS_GROUP, "T"),
  cmd("tool.note", "Note", TOOLS_GROUP, "M"),
  cmd("tool.eraser", "Eraser", TOOLS_GROUP, "E"),
  cmd("tool.reshape", "Reshape", TOOLS_GROUP, "R"),
  cmd("nav.up", "Step up", STEP_GROUP, "W"),
  cmd("nav.left", "Step left", STEP_GROUP, "A"),
  cmd("nav.down", "Step down", STEP_GROUP, "S"),
  cmd("nav.right", "Step right", STEP_GROUP, "D"),
  cmd("view.focus", "Bring the selection into view; again: fit everything visible", VIEW_GROUP, "Ctrl+Space", "F"),
  cmd("view.zen", "Zen mode", VIEW_GROUP, "Z"),
  cmd("pins.open", "Pins: pin the canvas in a window above every view", VIEW_GROUP, "Shift+R"),
  cmd("view.zoomIn", "Zoom in", VIEW_GROUP, ["+", "="]),
  cmd("view.zoomOut", "Zoom out", VIEW_GROUP, ["-", "_"]),
  cmd("view.turnLeft", "Turn left", VIEW_GROUP, "<"),
  cmd("view.turnRight", "Turn right", VIEW_GROUP, ">"),
  cmd("view.mirror", "Mirror the view", VIEW_GROUP, "Shift+M"),
  cmd("view.straighten", "Straighten the view", VIEW_GROUP, "Shift+N"),
  cmd("view.home", "Return to origin", VIEW_GROUP, ["0", "Home"]),
  cmd("view.panLeft", "Pan left", VIEW_GROUP, "ArrowLeft"),
  cmd("view.panRight", "Pan right", VIEW_GROUP, "ArrowRight"),
  cmd("view.panUp", "Pan up", VIEW_GROUP, "ArrowUp"),
  cmd("view.panDown", "Pan down", VIEW_GROUP, "ArrowDown"),
  cmd("view.panHold", "Pan with any tool (hold, and drag)", VIEW_GROUP, "Space"),
  cmd("view.back", "Previous view", VIEW_GROUP, "Alt+Shift+ArrowLeft"),
  cmd("view.forward", "Next view", VIEW_GROUP, "Alt+Shift+ArrowRight"),
  cmd("bookmark.prev", "Previous bookmark", BOOKMARK_GROUP, "["),
  cmd("bookmark.next", "Next bookmark", BOOKMARK_GROUP, "]"),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => cmd(`bookmark.${n}`, `Go to bookmark ${n}`, BOOKMARK_GROUP, `Alt+${n}`)),
  cmd("find.palette", "The command palette", FIND_GROUP, ["/", "Ctrl+Enter"], undefined, "global"),
  cmd("find.canvas", "Search the canvas by file or layer name", FIND_GROUP, "Ctrl+F", undefined, "global"),
  cmd("find.library", "Go to the Library and search it", FIND_GROUP, "Ctrl+Shift+F", undefined, "global"),
  cmd("find.tag", "Search by tag", FIND_GROUP, "#"),
  cmd("find.bookmark", "Search bookmarks", FIND_GROUP, "@"),
  cmd("find.help", "Open the shortcut list", FIND_GROUP, "?"),
  cmd("edit.undo", "Undo", EDIT_GROUP, "Ctrl+Z"),
  cmd("edit.redo", "Redo", EDIT_GROUP, ["Ctrl+Shift+Z", "Ctrl+Y"]),
  cmd("edit.selectAll", "Select everything", EDIT_GROUP, "Ctrl+A"),
  cmd("edit.duplicate", "Duplicate", EDIT_GROUP, "Ctrl+D"),
  cmd("edit.group", "Group", EDIT_GROUP, "Ctrl+G"),
  cmd("edit.ungroup", "Ungroup", EDIT_GROUP, "Ctrl+Shift+G"),
  cmd("edit.autoLayout", "Auto layout: on or off for the selected sheets, or a new sheet that lays out the selected objects", EDIT_GROUP, "Shift+A"),
  cmd("edit.flipH", "Flip horizontally", EDIT_GROUP, "Shift+H"),
  cmd("view.isolate", "Isolate selection", VIEW_GROUP, "Shift+I"),
  cmd("edit.flipV", "Flip vertically", EDIT_GROUP, "Shift+V"),
  cmd("edit.front", "Bring to front", EDIT_GROUP, "Ctrl+]"),
  cmd("edit.back", "Send to back", EDIT_GROUP, "Ctrl+["),
  cmd("edit.flatten", "Flatten: text to paths, a boolean group to one path", EDIT_GROUP, "Ctrl+E"),
  cmd("edit.delete", "Delete the selection", EDIT_GROUP, ["Delete", "Backspace"]),
  // (a note's keys listen for keys of their own, never pressed, so Ctrl+E stays Flatten's on the canvas while it is a note's in a note)
  cmd("notes.liveOrPreview", "Notes: live editing or preview, one then the other", NOTES_GROUP, "Ctrl+Alt+Shift+F9", "Ctrl+E", "note"),
  cmd("notes.source", "Notes: the source, or back to live editing", NOTES_GROUP, "Ctrl+Alt+Shift+F10", "Ctrl+Shift+E", "note"),
];

let BY_ID = new Map(KEY_COMMANDS.map((c) => [c.id, c] as const));
/**
 * Add a package's key commands (a package brings its own; called by its host when it is mounted, and again when its list changes: the
 * commands of the same `prefix` are replaced). Their bindings are kept where `customKey` says (a package's keys are kept with the workspace).
 */
export function registerKeyCommands(prefix: string, list: readonly KeyCommand[]): void {
  for (let i = KEY_COMMANDS.length - 1; i >= 0; i--) if (KEY_COMMANDS[i]!.id.startsWith(prefix)) KEY_COMMANDS.splice(i, 1);
  KEY_COMMANDS.push(...list);
  BY_ID = new Map(KEY_COMMANDS.map((c) => [c.id, c] as const));
  for (const fn of registered) fn();
}
const registered = new Set<() => void>();
/** A key command of a package (the same shape as the app's own). */
export const keyCommand = cmd;
/** Whether two commands' keys can be pressed in one place: a note's and the canvas's never are, nor the Painting view's and either (the global ones are in all). */
export const scopesMeet = (a: KeyScope, b: KeyScope): boolean => a === b || a === "global" || b === "global";
export const commandById = (id: string): KeyCommand | undefined => BY_ID.get(id);

/** The tool and step commands, by the setting that held their letter before the keymap (moved over once). */
const LEGACY: ReadonlyArray<readonly [setting: string, id: string]> = [
  ["key.hand", "tool.hand"], ["key.select", "tool.select"], ["key.node", "tool.node"], ["key.pen", "tool.pen"], ["key.shape", "tool.shape"], ["key.path", "tool.path"],
  ["key.sheet", "tool.sheet"], ["key.lasso", "tool.lasso"], ["key.text", "tool.text"], ["key.note", "tool.note"], ["key.eraser", "tool.eraser"],
  ["key.navUp", "nav.up"], ["key.navLeft", "nav.left"], ["key.navDown", "nav.down"], ["key.navRight", "nav.right"], ["key.zen", "view.zen"],
];

// ---- what to warn about ---------------------------------------------------------------------------------------------------------------

export type Verdict =
  | { level: "ok" }
  /** Cannot be used: the combo would never reach the page, or means something that must not change. */
  | { level: "refuse"; why: string }
  /** Can be used, but the person should know (they confirm). */
  | { level: "warn"; why: string }
  /** Said, nothing to confirm. */
  | { level: "note"; why: string };

/** Combos the browser keeps for itself: a page never sees them. */
const BROWSER_KEEPS = new Set(["Ctrl+W", "Ctrl+T", "Ctrl+N", "Ctrl+Shift+N", "Ctrl+Shift+T", "Ctrl+Shift+W", "Ctrl+Tab", "Ctrl+Shift+Tab", "Ctrl+PageUp", "Ctrl+PageDown", "Alt+F4", "Ctrl+Q", "Ctrl+Shift+Q", "Alt+Home", "F11"]);
/** Combos a page can take, but the browser has a job for them that people expect. */
const BROWSER_USES = new Map<string, string>([
  ["Ctrl+S", "save the page"], ["Ctrl+P", "print"], ["Ctrl+R", "reload"], ["Ctrl+Shift+R", "reload"], ["F5", "reload"], ["Ctrl+L", "the address bar"], ["Ctrl+O", "open a file"],
  ["Ctrl+U", "view the source"], ["Ctrl+H", "the history"], ["Ctrl+J", "the downloads"], ["Ctrl+Shift+I", "the developer tools"], ["Ctrl+Shift+J", "the developer tools"],
  ["Ctrl+Shift+C", "the developer tools"], ["F12", "the developer tools"], ["F1", "help"], ["Ctrl+B", "the bookmarks bar"], ["Ctrl+Shift+B", "the bookmarks bar"],
  ["Ctrl++", "the browser's zoom"], ["Ctrl+-", "the browser's zoom"], ["Ctrl+0", "the browser's zoom"], ["Ctrl+=", "the browser's zoom"], ["Alt+ArrowLeft", "Back"], ["Alt+ArrowRight", "Forward"],
  ["Ctrl+Shift+Delete", "clear the browsing data"], ["F6", "the address bar"], ["F7", "caret browsing"], ["F3", "find"], ["Ctrl+G", "find next"], ["Ctrl+D", "bookmark the page"],
]);
/** Combos the system often takes before any program sees them. */
const SYSTEM_USES = new Map<string, string>([
  ["Ctrl+Space", "switching the input method on many systems (IBus, Fcitx, macOS)"], ["Alt+Space", "the window menu"], ["Alt+Tab", "switching windows"],
  ["Alt+Shift", "switching the keyboard layout"], ["Ctrl+Alt+Delete", "the system"], ["Alt+Shift+Tab", "switching windows"], ["F10", "the window menu"],
]);
/** Keys the text editor and text fields use while typing. */
const TYPING_USES = new Map<string, string>([["Ctrl+B", "bold"], ["Ctrl+I", "italic"], ["Ctrl+U", "underline"], ["Ctrl+K", "a link"], ["Ctrl+Z", "undo"], ["Ctrl+A", "select all"], ["Ctrl+C", "copy"], ["Ctrl+X", "cut"], ["Ctrl+V", "paste"]]);

/** What to say about a person choosing `combo` for `commandId` (conflicts with other commands are asked of the keymap). */
export function judge(combo: Combo, commandId: string): Verdict {
  const p = parseCombo(combo);
  if (!p) return { level: "refuse", why: "That is not a key." };
  if (p.key === "Escape") return { level: "refuse", why: "Escape always cancels what is going on: it cannot be given to a command." };
  if (p.key === "Tab" && !p.ctrl && !p.alt) return { level: "refuse", why: "Tab moves between the buttons: it cannot be given to a command." };
  if (p.key === "Enter" && !p.ctrl && !p.alt && !p.shift) return { level: "refuse", why: "Enter finishes what is being edited: it cannot be given to a command." };
  if (BROWSER_KEEPS.has(combo)) return { level: "refuse", why: `The browser keeps ${displayCombo(combo)} for itself: the page never sees it.` };
  if (p.ctrl && p.alt && /^[A-Z0-9]$/.test(p.key)) return { level: "warn", why: `${displayCombo(combo)} is how some keyboards (and Windows) type another character with AltGr: it may not arrive as you press it.` };
  const sys = SYSTEM_USES.get(combo);
  if (sys) return { level: "warn", why: `${displayCombo(combo)} is used for ${sys}: it may never reach the page.` };
  const web = BROWSER_USES.get(combo);
  if (web) return { level: "warn", why: `${displayCombo(combo)} is the browser's key to ${web}. Canvast takes it while the canvas is in front, so that does not work here.` };
  if (p.alt && !p.ctrl && /^[A-Z]$/.test(p.key)) return { level: "warn", why: `${displayCombo(combo)} can open a menu of the browser or the system on some computers (Alt and a letter).` };
  const typing = TYPING_USES.get(combo);
  const bare = !p.ctrl && !p.alt;
  if (typing && commandId !== "edit.undo") return { level: "note", why: `${displayCombo(combo)} is also ${typing} while a text is typed or edited: there it keeps that job.` };
  if (bare && p.key.length === 1) return { level: "note", why: "A key on its own does nothing while you type in a field or edit a text." };
  return { level: "ok" };
}

// ---- the keymap ---------------------------------------------------------------------------------------------------------------------------

const CUSTOM_KEY = "keys.custom";
/** The Painting view's shortcuts are the workspace's, as its other settings are. */
const PAINTING_KEY = "painting.keys";
const keptIn = (id: string): string => (id.startsWith("painting.") ? PAINTING_KEY : CUSTOM_KEY);

export class Keymap {
  /** Set while Settings waits for a key to give to a command: nothing is turned into anything then. */
  capturing = false;
  private custom: Record<string, Combo[]> = {};
  private readonly listeners = new Set<() => void>();

  constructor(private readonly settings: SettingsStore) {
    this.load();
    internal("the keys chosen before the keymap, made bindings once", () => this.migrate());
    settings.subscribe((k) => {
      if (k === CUSTOM_KEY || k === PAINTING_KEY) {
        this.load();
        for (const fn of this.listeners) fn();
      }
    });
    registered.add(() => {
      this.load();
      for (const fn of this.listeners) fn();
    });
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private load(): void {
    this.custom = {};
    for (const key of [CUSTOM_KEY, PAINTING_KEY]) {
      try {
        const raw = JSON.parse(String(this.settings.get(key as never) ?? "{}")) as unknown;
        if (raw && typeof raw === "object") {
          for (const [id, list] of Object.entries(raw as Record<string, unknown>)) {
            if (!BY_ID.has(id) || !Array.isArray(list) || keptIn(id) !== key) continue;
            this.custom[id] = list.map((c) => (typeof c === "string" ? normalizeCombo(c) : null)).filter((c): c is Combo => c !== null);
          }
        }
      } catch {
        /* (a broken list: as they were) */
      }
    }
  }

  /** The letters chosen in Settings before the keymap existed become bindings of the same commands. */
  private migrate(): void {
    let changed = false;
    for (const [setting, id] of LEGACY) {
      const letter = this.settings.get(setting as never) as unknown;
      const def = BY_ID.get(id)!.defaults[0]!;
      if (typeof letter === "string" && letter.toUpperCase() !== def && this.custom[id] === undefined) {
        this.custom[id] = [letter.toUpperCase()];
        changed = true;
      }
      if (typeof letter === "string" && letter.toUpperCase() !== def) this.settings.reset(setting as never);
    }
    if (changed) this.save();
  }

  private save(): void {
    const out: Record<string, Record<string, Combo[]>> = { [CUSTOM_KEY]: {}, [PAINTING_KEY]: {} };
    for (const [id, list] of Object.entries(this.custom)) {
      const def = BY_ID.get(id)?.defaults;
      if (def && (list.length !== def.length || list.some((c, i) => c !== def[i]))) out[keptIn(id)]![id] = list;
    }
    for (const key of [CUSTOM_KEY, PAINTING_KEY]) {
      const json = JSON.stringify(out[key]);
      if (String(this.settings.get(key as never) ?? "{}") !== json) this.settings.set(key as never, json as never);
    }
  }

  /** What a command is bound to now (empty: nothing). */
  bindings(id: string): readonly Combo[] {
    return this.custom[id] ?? BY_ID.get(id)?.defaults ?? [];
  }

  isDefault(id: string): boolean {
    const b = this.bindings(id);
    const d = BY_ID.get(id)!.defaults;
    return b.length === d.length && b.every((c, i) => c === d[i]);
  }

  set(id: string, combos: readonly Combo[]): void {
    this.custom[id] = [...new Set(combos)];
    this.save();
  }

  reset(id: string): void {
    delete this.custom[id];
    this.save();
  }

  /** How the first binding of a command reads ("Ctrl+Z", "F"), or "" when it has none. */
  display(id: string): string {
    const b = this.bindings(id)[0];
    return b ? displayCombo(b) : "";
  }

  /** The commands `combo` is bound to now, apart from `except`, where they would meet it (a note's keys and the canvas's never do). */
  owners(combo: Combo, except?: string): KeyCommand[] {
    const mine = except ? BY_ID.get(except)?.scope : undefined;
    return KEY_COMMANDS.filter((c) => c.id !== except && this.bindings(c.id).includes(combo) && (mine === undefined || scopesMeet(mine, c.scope)));
  }

  /** What to do with a key press: leave it, swallow it, or let the handlers see `to` instead. */
  resolve(combo: Combo, scope: KeyScope | "none"): { kind: "pass"; owned?: true } | { kind: "swallow" } | { kind: "to"; combo: Combo } {
    // (a note's keys only in a note; there the app's global keys too; the canvas's everywhere on the canvas but in a note)
    // (the Painting view's keys only there, with the global ones)
    const allowed = (c: KeyCommand): boolean => (scope === "note" ? c.scope === "note" || c.scope === "global" : scope === "painting" ? c.scope === "painting" || c.scope === "global" : c.scope !== "note" && c.scope !== "painting" && (scope === "canvas" || (scope === "global" && c.scope === "global")));
    // (a view's own key comes before a global one: in the Painting view "/" is its own)
    const owner = KEY_COMMANDS.find((c) => c.scope === scope && this.bindings(c.id).includes(combo)) ?? KEY_COMMANDS.find((c) => allowed(c) && this.bindings(c.id).includes(combo));
    if (owner) return owner.internal.includes(combo) ? { kind: "pass", owned: true } : { kind: "to", combo: owner.internal[0]! };
    // an internal key of a command that has been given other keys no longer works
    const lost = KEY_COMMANDS.find((c) => allowed(c) && c.internal.includes(combo) && !(scope === "painting" && c.scope === "global" && KEY_COMMANDS.some((o) => o.scope === "painting" && o.internal.includes(combo))));
    return lost ? { kind: "swallow" } : { kind: "pass" };
  }

  /** The key a handler should listen for to do a command (its internal one). */
  internalOf(id: string): Combo {
    return BY_ID.get(id)!.internal[0]!;
  }
}

/**
 * Put the keymap in front of every key handler (call it before any of them is added). A key pressed that is bound to a command is sent on as
 * the key that command's handler listens for; a key that was a command's own and has been given up is dropped. The key up follows its key down.
 */
export function installKeymap(map: Keymap, win: Window = window): void {
  let sending = false;
  const held = new Map<string, Combo>(); // event.code → the key sent on, so that its key up is sent on too
  const scopeOf = (e: KeyboardEvent): KeyScope | "none" => {
    if (map.capturing) return "none";
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('[data-testid="note-editor"]')) return "note";
    const view = document.body.dataset["view"] ?? "canvas";
    const modified = e.ctrlKey || e.metaKey || e.altKey;
    const typing = !!t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === "INPUT" && !/^(range|checkbox|radio|button|color)$/.test((t as HTMLInputElement).type)));
    if (typing && !modified) return "none";
    if (t?.closest?.("dialog") && !modified) return "none";
    if (view === "canvas") return "canvas";
    if (view === "painting") return "painting";
    return view === "assets" ? "global" : "none";
  };
  const onDown = (e: KeyboardEvent): void => {
    if (sending) return;
    const combo = comboOfEvent(e);
    if (!combo) return;
    // (the page's zoom keys never zoom the app's page: a canvas and a note zoom themselves)
    if (PAGE_ZOOM.has(combo) && !map.capturing) e.preventDefault();
    const r = map.resolve(combo, scopeOf(e));
    // A key that is a command's own here is the app's, never the browser's too (its find, print, save, bookmarks, page scroll…): its
    // default is stopped here, once, for every command; the handlers still hear it. Left to the browser: what a text field does with it,
    // the clipboard keys (their copy and paste events are how the app copies), and Escape (whose handlers ask who took it).
    if (r.kind === "pass") return void (r.owned && keepsOut(combo, e.target) && e.preventDefault());
    e.preventDefault();
    e.stopImmediatePropagation();
    if (r.kind === "swallow") return;
    held.set(e.code, r.combo);
    sending = true;
    try {
      (e.target ?? win).dispatchEvent(new KeyboardEvent("keydown", eventInit(r.combo, e.repeat)));
    } finally {
      sending = false;
    }
  };
  const onUp = (e: KeyboardEvent): void => {
    if (sending) return;
    const sent = held.get(e.code);
    if (sent === undefined) return;
    held.delete(e.code);
    e.stopImmediatePropagation();
    sending = true;
    try {
      (e.target ?? win).dispatchEvent(new KeyboardEvent("keyup", eventInit(sent)));
    } finally {
      sending = false;
    }
  };
  // commands: (sends each key on as the key of its command, from the keymap)
  win.addEventListener("keydown", onDown, true);
  // commands: (sends each key's release on, as its press)
  win.addEventListener("keyup", onUp, true);
  // view-state: (Ctrl with the wheel never zooms the app's page: the canvas, a viewer and a note zoom by it themselves)
  win.addEventListener("wheel", (e) => void (e.ctrlKey && e.preventDefault()), { capture: true, passive: false });
}

/** The browser's own zoom keys (and Ctrl with the wheel): never the page's zoom in the app. */
const PAGE_ZOOM = new Set<Combo>(["Ctrl+=", "Ctrl++", "Ctrl+-", "Ctrl+0", "Ctrl+Shift+=", "Ctrl+Shift++"]);
/** Keys whose browser default the app needs: the clipboard's (its copy, cut and paste events). */
const BROWSER_NEEDED = new Set<Combo>(["Ctrl+C", "Ctrl+X", "Ctrl+V", "Ctrl+Shift+V", "Escape"]);
/** Whether a command's key is kept from the browser here: not in a text field (its own editing keys), not one the app needs the browser for. */
function keepsOut(combo: Combo, target: EventTarget | null): boolean {
  if (BROWSER_NEEDED.has(combo)) return false;
  const t = target as HTMLElement | null;
  if ((combo === "Space" || combo === "Enter") && t?.closest?.("button, a[href], summary, [role='button'], [role='menuitem']")) return false; // (it presses what has the focus)
  return !(t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === "INPUT" && !/^(range|checkbox|radio|button|color)$/.test((t as HTMLInputElement).type))));
}

/**
 * What the browser is left with for a key pressed in a view (`scope`) on `target`: false when the app keeps it (a command's key there, or
 * the page's zoom). One rule for every shortcut, the one `installKeymap` applies: the audit (tests/unit/keymap.test.ts) checks it for all.
 */
export function keptFromBrowser(map: Keymap, combo: Combo, scope: KeyScope, target: EventTarget | null): boolean {
  if (PAGE_ZOOM.has(combo)) return true;
  const r = map.resolve(combo, scope);
  return r.kind === "swallow" || r.kind === "to" || (r.kind === "pass" && !!r.owned && keepsOut(combo, target));
}
