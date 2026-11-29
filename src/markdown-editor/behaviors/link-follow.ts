// Behaviour: Ctrl+click (⌘ on a Mac) on a link, a wiki link or a web address follows it; a plain click puts the cursor in it, to edit its
// words, wherever the cursor was (the owner's choice: a link is edited as words, followed on purpose).
// Test: notes.spec "[[links]]".
import { EditorView } from "@codemirror/view";

const isMac = typeof navigator !== "undefined" && /Mac|iP(hone|ad)/.test(navigator.platform);

/** The behaviour: `follow` the link element pressed (`_live`: kept for callers; a plain click edits in every mode). */
export const linkFollow = (follow: (el: HTMLElement) => boolean, _live?: () => boolean) =>
  EditorView.domEventHandlers({
    mousedown: (e) => {
      if (e.button !== 0 || e.altKey || e.shiftKey) return false;
      const t = (e.target as HTMLElement).closest<HTMLElement>("[data-href], [data-wiki]");
      if (!t) return false;
      if (!(isMac ? e.metaKey : e.ctrlKey)) return false;
      if (!follow(t)) return false;
      e.preventDefault();
      return true;
    },
  });
