import type { Session } from "../app/session";
import type { ViewState } from "../app/view-state";
import { deserializeCamera } from "../core/camera";
import { deserializeFrameCamera } from "../core/frames";
import { DocumentStore } from "../doc/document-store";
import { CanvasPersistence } from "../storage/canvas-persistence";

export interface OtherCanvas {
  readonly doc: DocumentStore;
  /** Its view was left somewhere, and is there again. */
  readonly placed: boolean;
  /** Write what changed now: why it could not be, or null. */
  save(): Promise<string | null>;
  release(): void;
}
export interface OtherCanvases {
  /** A canvas's document: the main view's when it is the canvas open there, else its own (read once, saved as the main one is); null when it is not there. */
  open(canvasId: string, view: ViewState, use: (doc: DocumentStore) => void): Promise<OtherCanvas | null>;
}

/**
 * The documents of canvases other than the one open in the main view: a Pins window's, and those an AI agent works on while the person is
 * elsewhere. One document a canvas, whoever shows it. Before the main view opens one of them its changes are written and its document is
 * written no more: the main view's is the only one from then on.
 */
export function createOtherCanvases(session: Session, mainDoc: DocumentStore, /** A document was read, or the saved styles changed: what follows one is brought in step. */ inStep: (doc: DocumentStore) => void = () => undefined): OtherCanvases {
  interface Own { doc: DocumentStore; persistence: CanvasPersistence; users: number; placed: boolean }
  const own = new Map<string, Promise<Own | null>>();
  const read = async (canvasId: string, view: ViewState, use: (doc: DocumentStore) => void): Promise<Own | null> => {
    const repo = session.repo;
    const loaded = await repo?.loadCanvas(canvasId).catch(() => null);
    if (!repo || !loaded) return null;
    const doc = new DocumentStore();
    doc.load(loaded.objects, loaded.space);
    inStep(doc);
    use(doc); // (the view's frames are this document's before its camera is placed in them)
    const persistence = new CanvasPersistence(repo, doc, view);
    persistence.setWritable(!session.readOnly);
    persistence.attach(canvasId, loaded.canvas.revision, loaded.space, loaded.bookmarks);
    persistence.onCommitted = (id, revision) => session.committed(id, revision, doc.size);
    let placed = false;
    try {
      // (its view where it was left, as the main view opens it)
      if (loaded.camera) {
        if ("v" in loaded.camera) view.setFrameCamera(deserializeFrameCamera(loaded.space, loaded.camera));
        else view.setWorldCamera(deserializeCamera(loaded.camera));
        placed = true;
      }
    } catch {
      /* (no view kept: the caller fits it) */
    }
    return { doc, persistence, users: 0, placed };
  };
  session.styles.subscribe(() => { for (const reading of own.values()) void reading.then((it) => it && inStep(it.doc)); });
  session.beforeLoad.push(async (canvasId) => {
    const it = await own.get(canvasId);
    own.delete(canvasId);
    if (!it) return;
    await it.persistence.flush();
    it.persistence.setWritable(false);
  });
  return {
    async open(canvasId, view, use) {
      if (session.current?.canvasId === canvasId) return { doc: mainDoc, placed: false, save: async () => null, release: () => undefined };
      let reading = own.get(canvasId);
      if (!reading) own.set(canvasId, (reading = read(canvasId, view, use)));
      const it = await reading;
      if (!it) return void own.delete(canvasId), null;
      use(it.doc);
      it.users++;
      return {
        doc: it.doc,
        placed: it.placed,
        save: async () => {
          await it.persistence.flush();
          if (own.get(canvasId) !== reading) return "the person opened that canvas meanwhile: look at it (read.items) before going on";
          const state = it.persistence.state;
          return state === "error" || state === "conflict" || state === "readonly" ? it.persistence.lastError || "it cannot be written now" : null;
        },
        release: () => {
          if (--it.users > 0) return;
          void it.persistence.flush();
          if (own.get(canvasId) === reading) own.delete(canvasId);
        },
      };
    },
  };
}
