import type { CanvasActions } from "../app/canvas-commands";
import type { EditorState } from "../app/editor-state";
import type { DrawHost } from "../app/draw-commands";
import type { ViewState } from "../app/view-state";
import { DocumentStore } from "../doc/document-store";
import type { TextureHost } from "../render/texture";
import type { FrameIndex } from "../scene/frame-index";

/**
 * Which view of a canvas is in use (the main view, or a pinned one in Pins that was pressed last), ADR 0208: every command, key and menu
 * row runs on it, through its own actions made by the one function that makes them (no copy for another view). The parts of the interface
 * that follow the view in use (the Actions bar, the Adjust panel) read and change it through `editorInUse` and `docInUse`, and hear every
 * view's changes.
 */
interface View { id: string; actions: CanvasActions | null; editor: EditorState; doc: DocumentStore; offs: Array<() => void> }
/** A view of a canvas with all that a command may work on (an AI agent's: `onStage`). */
export interface CanvasView { readonly id: string; /** The AI agent whose own view it is (its session): its steps are its own to undo. */ readonly by?: string; readonly doc: DocumentStore; readonly editor: EditorState; readonly view: ViewState; readonly index: FrameIndex; readonly actions: CanvasActions; readonly bar: object; readonly draw: DrawHost; readonly texture: TextureHost; /** Where its Actions bar and the chips by its selection stand, and what of the Actions bar it has (a painting's vector layer: its box over the painting, its groups, the buttons it never shows); none: the canvas's. */ readonly bars?: ViewBars }
/** A view's own place for the Actions bar and the chips by its selection, the bar's groups it shows and the buttons (`data-ctx`) it never shows. */
export interface ViewBars { readonly host: HTMLElement; readonly groups: readonly string[]; readonly off: readonly string[] }
let stage: CanvasView | null = null;
DocumentStore.actor = () => stage?.by ?? "";
/**
 * `fn` with every command, bar and panel on this view, whatever view the person uses: an AI agent's command, which may be on a canvas that
 * is not on the screen. While `fn` runs only: what it goes on with later asks for it again (`keepStage`), or has the view's own parts.
 */
export function onStage<T>(v: CanvasView | null, fn: () => T): T {
  const was = stage;
  stage = v;
  try {
    return fn();
  } finally {
    stage = was;
    if (v && v.id !== "main" && !was) tell(); // (a bar that followed the command shows the person's view again)
  }
}
export const staged = (): CanvasView | null => stage;
/** The held view's own place and parts of the bars (a vector layer being edited), or null: the canvas's. */
export const barsInUse = (): ViewBars | null => stage?.bars ?? null;
/** Every command, bar and panel on this view until the function it gives back lets go (a painting's vector layer while it is edited:
 *  the floating toolbar and its commands act on it, not on the canvas behind the Painting view). */
export function holdStage(v: CanvasView): () => void {
  stage = v;
  tell();
  return () => {
    if (stage !== v) return;
    stage = null;
    tell();
  };
}
/** What runs a later part of a command where its first part ran. */
export const keepStage = (): (<T>(fn: () => T) => T) => {
  const v = stage;
  return (fn) => (v ? onStage(v, fn) : fn());
};
let views: View[] = [];
let focused = "main";
const heard = { editor: new Set<() => void>(), redraw: new Set<() => void>(), doc: new Set<(...a: unknown[]) => void>() };
const tell = (): void => heard.editor.forEach((f) => f());

/** A view of a canvas: its actions (null until they are made: the main view's come later in its start than its editor), its editor and document. */
export function addCanvasView(id: string, actions: CanvasActions | null, editor: EditorState, doc: DocumentStore): () => void {
  views.find((v) => v.id === id)?.offs.forEach((f) => f());
  const offs = [editor.subscribe(() => heard.editor.forEach((f) => f())), editor.subscribeRedraw(() => heard.redraw.forEach((f) => f())), doc.subscribe((...a: unknown[]) => heard.doc.forEach((f) => f(...a)))];
  views = [...views.filter((v) => v.id !== id), { id, actions, editor, doc, offs }];
  return () => {
    offs.forEach((f) => f());
    views = views.filter((v) => v.id !== id);
    if (focused === id) (focused = "main"), tell();
  };
}
/** A view's actions, made after it was added (the main view's). */
export const setViewActions = (id: string, actions: CanvasActions): void => {
  const v = views.find((x) => x.id === id);
  if (v) v.actions = actions;
};
/** The view in use now: a press or the focus in it. */
export const focusCanvasView = (id: string): void => {
  // (any id: a Pins window that shows pictures of the library is in use too, so the main view's keys stand down; its actions fall back to the main view's)
  const next = id;
  if (next === focused) return;
  focused = next;
  tell(); // (what follows the view in use shows it)
};
export const focusedCanvasView = (): string => focused;
const inUse = (): Pick<View, "actions" | "editor" | "doc"> => stage ?? views.find((v) => v.id === focused) ?? views.find((v) => v.id === "main")!;
const mainView = (): View => views.find((v) => v.id === "main")!;

/** The editor and document a command of the view in use works on, themselves (kept through what it waits for). */
export const partsInUse = (): { editor: EditorState; doc: DocumentStore } => inUse();

/** The actions of the view in use, as one object (the registry's commands read it at each call). */
export function routedActions(): CanvasActions {
  return new Proxy({} as CanvasActions, { get: (_t, k) => (inUse().actions ?? mainView().actions)?.[k as keyof CanvasActions] });
}

/** Whether the app's panels are open is the app's, not a view's: it stays with the main view's editor. */
const APP_FLAGS = new Set(["adjustOpen", "layersOpen", "bookmarksOpen", "tagsOpen", "stylesOpen", "stylesTab", "patternOpen"]);
/** One object standing for the view in use's `T`: it reads and writes that one; `subscribe` hears every view (and a change of view). */
function forward<T extends object>(of: (v: Pick<View, "editor" | "doc">) => T, subs: Record<string, Set<(...a: never[]) => void>>): T {
  return new Proxy({} as T, {
    get: (_t, k) => {
      const set = typeof k === "string" ? subs[k] : undefined;
      if (set) return (fn: (...a: never[]) => void) => (set.add(fn), () => void set.delete(fn));
      const target = (typeof k === "string" && APP_FLAGS.has(k) ? of(mainView()) : of(inUse())) as Record<string | symbol, unknown>;
      const v = target[k];
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
    set: (_t, k, value) => {
      const target = (typeof k === "string" && APP_FLAGS.has(k) ? of(mainView()) : of(inUse())) as Record<string | symbol, unknown>;
      target[k] = value;
      return true;
    },
  });
}
/** The main view's editor, or the held view's (a vector layer being edited): what the floating toolbar and the Layers read; they hear
 *  every view's changes and the change of view. */
export const stagedEditorOf = (main: EditorState): EditorState => mainOrStaged(main, (v) => v.editor, { subscribe: heard.editor, subscribeRedraw: heard.redraw });
/** The editor of the view in use (its selection, its tool's state); its panels' flags are the main view's. */
export const editorInUse: EditorState = forward((v) => v.editor, { subscribe: heard.editor, subscribeRedraw: heard.redraw });
/** The document of the view in use. */
export const docInUse: DocumentStore = forward((v) => v.doc, { subscribe: heard.doc as Set<(...a: never[]) => void> });

/** One part of the main view, or of the view an AI agent's command runs on: for what never follows a pinned view (the Properties bar, the Layers). */
export function mainOrStaged<T extends object>(main: T, of: (v: CanvasView) => T, subs: Record<string, Set<(...a: never[]) => void>> = {}): T {
  const now = (k: string | symbol): Record<string | symbol, unknown> => (stage && !(typeof k === "string" && APP_FLAGS.has(k)) ? of(stage) : main) as Record<string | symbol, unknown>;
  return new Proxy(main, {
    get: (_t, k) => {
      // (what listens to it hears the view it reads, whichever that is: a held view's changes, and the change of view, not the main one's alone)
      const set = typeof k === "string" ? subs[k] : undefined;
      if (set) return (fn: (...a: never[]) => void) => (set.add(fn), () => void set.delete(fn));
      const target = now(k), v = target[k];
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
    set: (_t, k, value) => {
      now(k)[k] = value;
      return true;
    },
  });
}

/** The Actions bar's actions of each view (ui/context-bar.ts), by view. */
const barActions = new Map<string, object>();
export const setBarActions = (id: string, actions: object): void => void barActions.set(id, actions);
export const dropBarActions = (id: string): void => void barActions.delete(id);
/** The Actions bar's actions of the view in use, as one object. */
export function routedBarActions<T extends object>(): T {
  return new Proxy({} as T, { get: (_t, k) => ((stage?.bar ?? barActions.get(focused) ?? barActions.get("main")) as object)[k as never] });
}
