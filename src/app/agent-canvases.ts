import type { CanvasView } from "../canvas/focus";
import { onStage } from "../canvas/focus";
import type { OtherCanvas, OtherCanvases } from "../canvas/other-canvases";
import type { Options, Place, ResolvedCommand, Result } from "../commands/types";
import { deserializeFrameCamera, serializeFrameCamera } from "../core/frames";
import type { AgentSession, AgentSessions } from "./agent-sessions";
import { REASON } from "../commands/types";
import type { DocumentStore } from "../doc/document-store";
import { fitAllVisible } from "../interaction/item-navigation";
import { EditorState, copyToolOptions } from "./editor-state";
import type { Session } from "./session";
import { ViewState } from "./view-state";

/**
 * The canvas an AI agent works on (its command's `canvas`, else the one it worked on last, else the one open). Each agent has a view of its
 * own there, off the screen (its camera, selection and tools), on the canvas the person has open too: theirs never moves, and px of the
 * agent's view stay what they were. A canvas that is not open has a document of its own as well; what was changed is saved before the answer.
 */
export interface AgentPlace extends Place { readonly view: CanvasView; readonly canvas: { id: string; name: string } | null; readonly open: boolean }
export interface AgentCanvases {
  /** Where `c` runs for this agent; a sentence when it cannot. */
  place(c: ResolvedCommand | undefined, agent: AgentSession, asked: string | undefined, options?: Options): Promise<AgentPlace | string>;
  /** The agent opened a canvas in the app. */
  now(agent: AgentSession, canvasId: string | null): void;
  /** Everything an agent did on its canvas since it came there, undone: how many steps. */
  undoWork(agent: AgentSession): Promise<number>;
  named(id: string): { id: string; name: string } | null;
  /** The list of commands as an agent gets it: what it can run now, whatever view the person is in. */
  listed<T>(fn: () => T): T;
}

/** The parts of the app whose commands work on any canvas; every other one that is for a canvas works on the one on the screen. */
const ANYWHERE = new Set(["app", "draw", "actions", "properties", "layers", "style-items"]);
/** A saved style put on items: anywhere too, though the panel it is in is on the screen. */
const ANYWHERE_BY_ID = /^style\.(apply|applyColour)$/;
const ON_SCREEN = new Set(["panels", "bars", "bookmarks", "styles", "balloon-bar", "pattern-panel", "adjust-panel", "tags", "note-tool", "text-editor", "style-save", "pins", "export-dialog", "media", "artcraft", "canvas-drops", "canvas-gestures"]);
/** Of those that work anywhere, what is only for the person's own screen, clipboard or files. */
const NEEDS_SCREEN = /^(tools?\.|view\.(back|forward|turnLeft|turnRight|mirror|straighten|greys|random|tour|screenshot|zen|focus|isolate)|bookmark\.|find\.|go\.|export\.|hidden\.|workspace\.|library\.|canvas\.|comic\.|edit\.(copy|cut|paste|rename|deleteEverywhere|recolourOldInk)|item\.(editNote|open|makeNotes|tag|attach|showInLibrary)|picture\.(photocraft|vectorise|bake|copyRendered|adjust|copyAdjust|pasteAdjust|crop)|mask\.paint|shape\.builder|text\.(importFont|copyMarkdown)|layout\.(saveStyle|applyStyle)|sheet\.(manageRatios|saveRatio))/;
/** Of the app itself, not of a canvas. */
const OF_THE_APP = /^(go\.|workspace\.|library\.|hidden\.|find\.(library|help|palette)|style\.(save|set|rename|duplicate|delete|merge)|palette\.sort)/;
/** The canvases off the screen kept ready (their undo steps with them), the last used ones. */
const KEPT = 6;

/** What an agent asks of the person before it goes on: `what` in a few words, and the lines that say more. */
export type AskPerson = (agent: AgentSession, what: string, lines: string[]) => Promise<true | string>;

export function createAgentCanvases(d: {
  session: Session;
  others: OtherCanvases;
  main: { view: CanvasView; editor: EditorState };
  appView(): string;
  sessions: AgentSessions;
  /** The canvases agents may work on (Settings): asked for each the agent did not make, any, or only the one open. */
  allowed(): "ask" | "any" | "open";
  ask: AskPerson;
  /** The items the person holds now: dragged, sized, or their words being typed. */
  held(): ReadonlySet<string>;
  /** A view of a canvas with no surface: its actions and tools on this document. `by`: the agent whose it is. */
  make(id: string, by: string, doc: DocumentStore, view: ViewState, editor: EditorState): { view: CanvasView; close(): void };
}): AgentCanvases {
  const { session, sessions } = d;
  interface Kept { view: CanvasView; editor: EditorState; doc: OtherCanvas; canvas: string; by: string; running: number; close(): void }
  const kept = new Map<string, Kept>(), cameras = new Map<string, string>();
  const named = (id: string): { id: string; name: string } | null => {
    for (const { board, canvases } of session.tree?.boards ?? []) for (const c of canvases) if (c.id === id) return { id, name: `${board.name} › ${c.name}` };
    return null;
  };
  const drop = (key: string): void => {
    const k = kept.get(key);
    if (!k) return;
    kept.delete(key);
    // (where its view was: px of it mean the same when it comes back)
    cameras.set(key, JSON.stringify(serializeFrameCamera(k.view.view.frameCamera)));
    k.close();
    k.doc.release();
  };
  // (the person opens another canvas: the step under way on it, or on the one they leave, ends first; then each view is made again on the document it has from then on)
  session.beforeLoad.unshift(async (id) => {
    const there = [...kept].filter(([, k]) => k.canvas === id || k.view.doc === d.main.view.doc);
    for (let i = 0; i < 100 && there.some(([, k]) => k.running > 0); i++) await new Promise((r) => setTimeout(r, 50));
    for (const [key] of there) drop(key);
  });
  const offScreen = async (by: AgentSession, id: string): Promise<Kept | null> => {
    const key = `${by.id}|${id}`, had = kept.get(key);
    if (had) return kept.delete(key), kept.set(key, had), had;
    let doc: DocumentStore | null = null;
    const size = d.main.view.view.viewport;
    const view = new ViewState(() => (doc ?? d.main.view.doc).space);
    view.setViewport(size.width > 200 && size.height > 200 ? { ...size } : { width: 1280, height: 800 });
    const got = await d.others.open(id, view, (x) => void (doc = x));
    if (!got) return null;
    doc = got.doc;
    const editor = new EditorState();
    copyToolOptions(d.main.editor, editor);
    editor.setTool("select");
    let placed = got.placed;
    try {
      const was = cameras.get(key) ?? (got.doc === d.main.view.doc ? JSON.stringify(serializeFrameCamera(d.main.view.view.frameCamera)) : null);
      if (was) view.setFrameCamera(deserializeFrameCamera(got.doc.space, JSON.parse(was) as Parameters<typeof deserializeFrameCamera>[1])), (placed = true);
    } catch {
      /* (a place that is no more: everything in view) */
    }
    if (!placed) fitAllVisible(got.doc, view, editor);
    const made = d.make(`agent:${key}`, by.id, got.doc, view, editor);
    const k: Kept = { view: made.view, editor, doc: got, canvas: id, by: by.id, running: 0, close: made.close };
    kept.set(key, k);
    for (const [old, x] of kept) if (kept.size > KEPT && !x.running && old !== key) drop(old);
    return k;
  };
  return {
    named,
    now: (agent, id) => {
      agent.canvas = id;
      if (id) agent.may.add(id);
      sessions.changed();
    },
    listed: (fn) => onStage(d.main.view, fn),
    async undoWork(agent) {
      const k = agent.canvas ? await offScreen(agent, agent.canvas) : null;
      if (!k) return 0;
      let n = 0;
      onStage(k.view, () => { while (k.view.doc.undo()) n++; });
      k.editor.changed();
      await k.doc.save();
      return n;
    },
    async place(c, agent, asked, options) {
      const told = await sessions.turn(agent);
      if (told) return told;
      await session.settled();
      const open = session.current?.canvasId ?? null, anywhere = !!c && (ANYWHERE.has(c.source) || ANYWHERE_BY_ID.test(c.id)) && !NEEDS_SCREEN.test(c.id);
      const here = open ? named(open) : null, reads = c?.risk === "read";
      if (asked !== undefined && !named(asked)) return `No canvas has the id "${asked}": read.canvases lists them.`;
      const want = asked ?? agent.canvas ?? open;
      if (want && !named(want)) return (agent.canvas = null), sessions.changed(), "The canvas you worked on is gone: name another one (canvas), from read.canvases.";
      const held = kept.get(`${agent.id}|${open}`);
      const plain = (): AgentPlace => ({
        view: d.main.view, canvas: here, open: true,
        // (what is for the screen works on what the agent selected there, and the person's selection is theirs again after)
        stage: (fn) => {
          const main = d.main.editor, own = want === open && held?.editor.selection.size ? [...held.editor.selection] : null, was = [...main.selection];
          if (!own) return onStage(d.main.view, fn);
          main.select(own);
          try { return onStage(d.main.view, fn); } finally { main.select(was.filter((id) => d.main.view.doc.get(id))); }
        },
        done: async (r) => (!r.ok && r.error === REASON.notOnCanvas ? { ok: false, error: `${r.error} The person is in the ${d.appView()} view, with the canvas "${here?.name ?? ""}" open.` } : r),
      });
      if (!anywhere) {
        // (what is for the screen: only there, and never on another canvas than the one the agent works on)
        if (c && want !== open && !OF_THE_APP.test(c.id) && (ON_SCREEN.has(c.source) || ANYWHERE.has(c.source))) return `"${c.title}" works only on the canvas the person has open ("${here?.name ?? "none"}"); you are working on "${named(want!)!.name}". Ask the person to go there, or open it for them (canvas.openId with show: true).`;
        return plain();
      }
      if (!want) return plain();
      if (!reads) {
        const name = named(want)!.name, other = sessions.holderOf(want, agent.id), key = `${want}|shared`;
        if (d.allowed() === "open" && want !== open) return `You may work only on the canvas the person has open ("${here?.name ?? "none"}"): their setting, Canvases agents use.`;
        // a canvas is one agent's at a time; the person may let another in
        if (other && !agent.may.has(key)) {
          const said = await d.ask(agent, `work on “${name}” with ${other.name}`, [`${other.name} works on “${name}” now. Two agents on one canvas can get in each other's way.`]);
          if (said !== true) return `${other.name} works on "${name}" now. ${said} Work on another canvas (canvas.newIn makes one), or wait.`;
          agent.may.add(key);
        }
        // its first canvas, the one the person has open, those it made: its own; another: the person says
        const first = agent.canvas === null && asked === undefined;
        if (!first && d.allowed() === "ask" && want !== agent.canvas && !agent.may.has(want) && want !== open) {
          const said = await d.ask(agent, `work on “${name}”`, [`It worked on “${agent.canvas ? (named(agent.canvas)?.name ?? "another canvas") : "no canvas"}” until now. If you allow it, it can change “${name}” while you work elsewhere.`]);
          if (said !== true) return `You may not change "${name}": ${said}`;
        }
        agent.may.add(want);
        if (agent.canvas !== want) (agent.canvas = want), sessions.changed();
      } else if (asked === undefined && agent.canvas === null) agent.canvas = want;
      // what the person holds is left alone
      if (want === open && !reads) {
        const mine = d.held(), ids = mine.size ? [...(Array.isArray(options?.["ids"]) ? (options["ids"] as string[]) : typeof options?.["id"] === "string" ? [options["id"]] : [])] : [];
        if (ids.some((id) => mine.has(id) || [...mine].some((m) => d.main.view.doc.get(m)?.groups?.includes(id)))) return "The person is changing one of those items right now: nothing was done. Run it again in a moment.";
      }
      const k = await offScreen(agent, want);
      if (!k) return `The canvas "${named(want)!.name}" could not be read.`;
      k.editor.readOnly = session.readOnly;
      k.running++;
      return {
        view: k.view, canvas: named(want), open: want === open, stage: (fn) => onStage(k.view, fn),
        done: async (r: Result) => {
          const why = await k.doc.save().finally(() => k.running--);
          return why && r.ok ? { ok: false, error: `It was done, but not saved: ${why}.` } : r;
        },
      };
    },
  };
}
