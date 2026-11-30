// Behaviour: Alt+Up and Alt+Down move the line (or the selected lines) up or down, the Markdown reordered in the file (as notes apps do).
// Test: notes.spec "lists as notes apps write them".
import { keymap } from "@codemirror/view";

/** The keys, each running its action as a command (the editor's `runCommand`). */
export const moveLines = (runCommand: (action: "moveLineUp" | "moveLineDown") => boolean) => keymap.of([
  { key: "Alt-ArrowUp", run: () => runCommand("moveLineUp") },
  { key: "Alt-ArrowDown", run: () => runCommand("moveLineDown") },
]);
