// A task's other states, as notes apps' themes draw them (`- [/] words`): one character in the box, each with its name, icon and colour.
// One table for live mode, the preview and the Task state list (the right-click menu, a click on the box). `[ ]` and `[x]` stay tasks.
import type { EditorView } from "@codemirror/view";
import type { PopItem } from "./popover";
import type { CalloutColour } from "./callouts";

const svg = (body: string): string =>
  `<svg class="me-state-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export interface TaskState { char: string; id: string; name: string; colour: CalloutColour; icon: string }

const S = (char: string, id: string, name: string, colour: CalloutColour, body: string): TaskState => ({ char, id, name, colour, icon: svg(body) });
/** Every state, in the order the list offers them. */
export const TASK_STATES: readonly TaskState[] = [
  S("/", "progress", "In progress", "purple", '<path d="M5 22h14M5 2h14M17 22v-4.17a2 2 0 0 0-.59-1.41L12 12l-4.41 4.42A2 2 0 0 0 7 17.83V22M7 2v4.17a2 2 0 0 0 .59 1.41L12 12l4.41-4.42A2 2 0 0 0 17 6.17V2"/>'),
  S("-", "cancelled", "Cancelled", "red", '<path d="M18 6 6 18M6 6l12 12"/>'),
  S(">", "forwarded", "Forwarded", "blue", '<path d="M14.54 21.69a.5.5 0 0 0 .94-.02l6.5-19a.5.5 0 0 0-.64-.64l-19 6.5a.5.5 0 0 0-.02.94l7.93 3.18a2 2 0 0 1 1.11 1.11z"/><path d="m21.85 2.15-10.94 10.94"/>'),
  S("<", "scheduled", "Scheduled", "yellow", '<path d="M8 2v4M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>'),
  S("?", "question", "Question", "yellow", '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/>'),
  S("!", "important", "Important", "orange", '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>'),
  S("*", "star", "Star", "yellow", '<path d="M11.52 2.3a.53.53 0 0 1 .95 0l2.31 4.68a2.12 2.12 0 0 0 1.6 1.16l5.16.76a.53.53 0 0 1 .3.9l-3.74 3.64a2.12 2.12 0 0 0-.61 1.88l.88 5.14a.53.53 0 0 1-.77.56l-4.62-2.43a2.12 2.12 0 0 0-1.97 0L6.4 21.01a.53.53 0 0 1-.77-.56l.88-5.14a2.12 2.12 0 0 0-.61-1.88L2.16 9.8a.53.53 0 0 1 .29-.9l5.17-.76a2.12 2.12 0 0 0 1.6-1.16z"/>'),
  S('"', "quote", "Quote", "purple", '<path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/>'),
  S("l", "location", "Location", "red", '<path d="M20 10c0 4.99-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 14.99 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>'),
  S("b", "bookmark", "Bookmark", "orange", '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>'),
  S("i", "information", "Information", "blue", '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'),
  S("S", "savings", "Savings", "green", '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>'),
  S("I", "idea", "Idea", "yellow", '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4"/>'),
  S("p", "pros", "Pros", "green", '<path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>'),
  S("c", "cons", "Cons", "red", '<path d="M17 14V2M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>'),
  S("f", "fire", "Fire", "orange", '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>'),
  S("k", "key", "Key", "yellow", '<path d="M2.59 18.41A2 2 0 0 0 2 19.83V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.17a2 2 0 0 0 1.42-.59l.81-.81a6.5 6.5 0 1 0-4.17-4.17z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>'),
  S("w", "win", "Win", "yellow", '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z"/>'),
  S("u", "up", "Up", "green", '<path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/>'),
  S("d", "down", "Down", "red", '<path d="M22 17 13.5 8.5 8.5 13.5 2 7"/><path d="M16 17h6v-6"/>'),
  S("D", "draftPr", "Draft pull request", "grey", '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M18 6V5M18 11v-1M6 9v12"/>'),
  S("P", "openPr", "Open pull request", "green", '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7M6 9v12"/>'),
  S("M", "mergedPr", "Merged pull request", "purple", '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>'),
];
const BY_CHAR = new Map(TASK_STATES.map((s) => [s.char, s]));
/** The state a box's character means, or undefined (`[ ]` and `[x]` are a task's own). */
export const taskStateOf = (char: string): TaskState | undefined => BY_CHAR.get(char);

/** A list item's box at a line's start, after its list mark: `- [c] ` (its character and where `[` is, from the line's start). */
export const STATE_BOX = /^(\s*(?:>\s?)*\s*(?:[-*+]|\d+[.)])[ \t]+)\[(.)\](?=[ \t]|$)/;

/** The Task state list for the box whose `[` is at `at`: to do, done, then every state; the chosen one is written in the box. */
export function taskStateItems(view: EditorView, at: number, words: { todo: string; done: string }): PopItem[] {
  const now = view.state.sliceDoc(at + 1, at + 2);
  const put = (c: string) => (): void => {
    view.dispatch({ changes: { from: at + 1, to: at + 2, insert: c }, userEvent: "input.task" });
    view.focus();
  };
  return [
    { id: "taskState.todo", label: words.todo, on: now === " ", pick: put(" ") },
    { id: "taskState.done", label: words.done, on: now.toLowerCase() === "x", pick: put("x") },
    ...TASK_STATES.map((s, i): PopItem => ({ id: `taskState.${s.id}`, label: s.name, icon: s.icon.replace('class="me-state-icon"', `class="me-state-icon me-co-${s.colour}"`), on: now === s.char, detail: `[${s.char}]`, ...(i === 0 ? { sep: true } : {}), pick: put(s.char) })),
  ];
}
