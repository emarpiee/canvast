import type { CanvasView } from "../canvas/focus";
import { onStage } from "../canvas/focus";
import type { OtherCanvas, OtherCanvases } from "../canvas/other-canvases";
import type { Place, ResolvedCommand, Result } from "../commands/types";
import { REASON } from "../commands/types";
import type { DocumentStore } from "../doc/document-store";
import { fitAllVisible } from "../interaction/item-navigation";
import { EditorState, copyToolOptions } from "./editor-state";
import type { Session } from "./session";
import { ViewState } from "./view-state";

/**
 * The canvas an AI agent works on (its command's `canvas`, else the one it worked on last, else the one open): the person may have another
 * one open, or be in another view, and neither is moved nor drawn into. A canvas that is not open gets a view of its own, off the screen
 * (its document, editor, camera and tools), and the command runs on it (`onStage`); what it changed is saved before the answer.
 */
export interface AgentPlace extends Place { readonly view: CanvasView; readonly canvas: { id: string; name: string } | null; readonly open: boolean }
export interface AgentCanvases {
  /** Where `c` runs for this agent; a sentence when it cannot. */
  place(c: ResolvedCommand | undefined, agent: string, asked: string | undefined): Promise<AgentPlace | string>;
  /** The agent opened a canvas in the app, or left. */
  now(agent: string, canvasId: string | null): void;
  clear(): void;
  /** The list of commands as an agent gets it: what it can run now, whatever view the person is in. */
  listed<T>(fn: () => T): T;
}

/** The parts of the app whose commands work on any canvas; every other one that is for a canvas works on the one on the screen. */
const ANYWHERE = new Set(["app", "draw", "actions", "properties", "layers", "style-items"]);
/** A saved style put on items: anywhere too, though the panel it is in is on the screen. */
const ANYWHERE_BY_ID = /^style\.(apply|applyColour)$/;
const ON_SCREEN = new Set(["panels", "bars", "bookmarks", "styles", "balloon-bar", "pattern-panel", "adjust-panel", "tags", "note-tool", "text-editor", "style-save", "pins", "export-dialog", "media", "artcraft", "canvas-drops", "canvas-gestures"]);
/** Of those that work anywhere, what is only for the person's own screen, clipboard or files. */
const NEEDS_SCREEN = /^(tools?\.|view\.(back|forward|random|tour|screenshot|zen|focus|isolate)|bookmark\.|find\.|go\.|export\.|hidden\.|workspace\.|library\.|canvas\.|comic\.|edit\.(copy|cut|paste|rename|deleteEverywhere|recolourOldInk)|item\.(editNote|open|makeNotes|tag|attach|showInLibrary)|picture\.(photocraft|vectorise|bake|copyRendered|adjust|copyAdjust|pasteAdjust|crop)|mask\.paint|shape\.builder|text\.(importFont|copyMarkdown)|layout\.(saveStyle|applyStyle)|sheet\.(manageRatios|saveRatio))/;
/** Of the app itself, not of a canvas. */
const OF_THE_APP = /^(go\.|workspace\.|library\.|hidden\.|find\.(library|help|palette)|style\.(save|set|rename|duplicate|delete|merge)|palette\.sort)/;
/** The canvases off the screen kept ready (their undo steps with them), the last used ones. */
const KEPT = 3;

export function createAgentCanvases(d: {
  session: Session;
  others: OtherCanvases;
  main: { view: CanvasView; editor: EditorState };
  appView(): string;
  /** A view of a canvas with no surface: its actions and tools on this document. */
  make(id: string, doc: DocumentStore, view: ViewState, editor: EditorState): { view: CanvasView; close(): void };
}): AgentCanvases {
  const { session } = d;
  interface Kept { view: CanvasView; editor: EditorState; doc: OtherCanvas; running: number; close(): void }
  const kept = new Map<string, Kept>(), last = new Map<string, string>();
  const named = (id: string): { id: string; name: string } | null => {
    for (const { board, canvases } of session.tree?.boards ?? []) for (const c of canvases) if (c.id === id) return { id, name: `${board.name} › ${c.name}` };
    return null;
  };
  const drop = (id: string): void => {
    const k = kept.get(id);
    kept.delete(id);
    k?.close();
    k?.doc.release();
  };
  // (the person opens one an agent is working on: the step under way ends first, then the main view has it)
  session.beforeLoad.unshift(async (id) => {
    const k = kept.get(id);
    for (let i = 0; k && k.running > 0 && i < 100; i++) await new Promise((r) => setTimeout(r, 50));
    if (k) kept.delete(id), k.close();
  });
  const offScreen = async (id: string): Promise<Kept | null> => {
    const had = kept.get(id);
    if (had) return kept.delete(id), kept.set(id, had), had;
    let doc: DocumentStore | null = null;
    const size = d.main.view.view.viewport;
    const view = new ViewState(() => (doc ?? d.main.view.doc).space);
    view.setViewport(size.width > 200 && size.height > 200 ? { ...size } : { width: 1280, height: 800 });
    const got = await d.others.open(id, view, (x) => void (doc = x));
    if (!got) return null;
    const editor = new EditorState();
    copyToolOptions(d.main.editor, editor);
    editor.setTool("select");
    if (!got.placed) fitAllVisible(got.doc, view, editor);
    const made = d.make(`agent:${id}`, got.doc, view, editor);
    const k: Kept = { view: made.view, editor, doc: got, running: 0, close: made.close };
    kept.set(id, k);
    for (const [old, x] of kept) if (kept.size > KEPT && !x.running && old !== id) drop(old);
    return k;
  };
  return {
    now: (agent, id) => void (id ? last.set(agent, id) : last.delete(agent)),
    clear: () => last.clear(),
    listed: (fn) => onStage(d.main.view, fn),
    async place(c, agent, asked) {
      await session.settled();
      const open = session.current?.canvasId ?? null, anywhere = !!c && (ANYWHERE.has(c.source) || ANYWHERE_BY_ID.test(c.id)) && !NEEDS_SCREEN.test(c.id);
      const here = open ? named(open) : null;
      if (asked !== undefined && !named(asked)) return `No canvas has the id "${asked}": read.canvases lists them.`;
      const want = asked ?? last.get(agent) ?? open;
      if (want && !named(want)) return last.delete(agent), "The canvas you worked on is gone: name another one (canvas), from read.canvases.";
      const plain = (stage: Place["stage"]): AgentPlace => ({
        view: d.main.view, canvas: here, open: true, stage,
        done: async (r) => (!r.ok && r.error === REASON.notOnCanvas ? { ok: false, error: `${r.error} The person is in the ${d.appView()} view, with the canvas "${here?.name ?? ""}" open.` } : r),
      });
      if (!anywhere) {
        // (what is for the screen: only there, and never on another canvas than the one the agent works on)
        if (c && want !== open && !OF_THE_APP.test(c.id) && (ON_SCREEN.has(c.source) || ANYWHERE.has(c.source))) return `"${c.title}" works only on the canvas the person has open ("${here?.name ?? "none"}"); you are working on "${named(want!)!.name}". Open that one first (canvas.openId), if the person agrees.`;
        return plain((fn) => fn());
      }
      if (want) last.set(agent, want);
      if (want === open || !want) return plain((fn) => onStage(d.main.view, fn));
      const k = await offScreen(want);
      if (!k) return `The canvas "${named(want)!.name}" could not be read.`;
      k.editor.readOnly = session.readOnly;
      k.running++;
      return {
        view: k.view, canvas: named(want), open: false, stage: (fn) => onStage(k.view, fn),
        done: async (r: Result) => {
          const why = await k.doc.save().finally(() => k.running--);
          return why && r.ok ? { ok: false, error: `It was done, but not saved: ${why}.` } : r;
        },
      };
    },
  };
}
