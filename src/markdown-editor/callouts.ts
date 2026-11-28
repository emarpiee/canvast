// Callouts as notes apps write them (`> [!type|meta]± Title`): one table of their types, the names that mean the same type, each type's
// colour and icon, for live mode, the preview, folding and the menus alike.

/** A callout's first line: its quote mark, type, metadata after a bar, fold sign (`-` folded, `+` open but foldable) and title. */
export const CALLOUT_HEAD = /^(\s*>\s?)\[!([\w-]+)(?:\|([^\]]*))?\]([-+])?[ \t]?(.*)$/;

export type CalloutColour = "blue" | "cyan" | "green" | "yellow" | "orange" | "red" | "purple" | "grey";

const svg = (body: string): string =>
  `<svg class="me-callout-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

/** Each type: its colour, icon, and what it is for (the menus' line). */
const TYPES: Readonly<Record<string, { colour: CalloutColour; icon: string; what: string }>> = {
  note: { colour: "blue", what: "General note or aside", icon: svg('<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>') },
  abstract: { colour: "cyan", what: "Summary or TL;DR", icon: svg('<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>') },
  info: { colour: "blue", what: "Informational", icon: svg('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>') },
  todo: { colour: "blue", what: "Something to do", icon: svg('<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>') },
  tip: { colour: "cyan", what: "Helpful advice", icon: svg('<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>') },
  success: { colour: "green", what: "Something that worked", icon: svg('<path d="M20 6 9 17l-5-5"/>') },
  question: { colour: "yellow", what: "A question or FAQ", icon: svg('<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/>') },
  warning: { colour: "orange", what: "Proceed with care", icon: svg('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>') },
  failure: { colour: "red", what: "Something that failed", icon: svg('<path d="M18 6 6 18M6 6l12 12"/>') },
  danger: { colour: "red", what: "Something that can go wrong", icon: svg('<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>') },
  bug: { colour: "red", what: "A known bug", icon: svg('<path d="m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3 3 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6M12 20v-9M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4"/>') },
  example: { colour: "purple", what: "An example", icon: svg('<path d="M3 12h.01M3 18h.01M3 6h.01M8 12h13M8 18h13M8 6h13"/>') },
  quote: { colour: "grey", what: "A quotation", icon: svg('<path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/>') },
};
/** Names that mean one of the types (as notes apps read them). */
const ALIASES: Readonly<Record<string, string>> = {
  summary: "abstract", tldr: "abstract", hint: "tip", important: "tip", check: "success", done: "success", help: "question", faq: "question",
  caution: "warning", attention: "warning", warn: "warning", fail: "failure", missing: "failure", error: "danger", cite: "quote",
};

/** The callout types offered (in menus and `> [!`), in order, with what each is for. */
export const CALLOUT_TYPES: ReadonlyArray<readonly [string, string]> = Object.entries(TYPES).map(([t, v]) => [t, v.what]);

/** A type's look: an unknown type is a note's (as notes apps draw a type of one's own). */
export function calloutLook(type: string): { type: string; colour: CalloutColour; icon: string } {
  const t = type.toLowerCase();
  const base = TYPES[t] ? t : ALIASES[t] ?? "note";
  return { type: base, colour: TYPES[base]!.colour, icon: TYPES[base]!.icon.replace('class="me-callout-icon"', `class="me-callout-icon me-co-${TYPES[base]!.colour}"`) };
}

/** A callout's title when it has none of its own: its type as written, capitalised. */
export const defaultTitle = (type: string): string => type.charAt(0).toUpperCase() + type.slice(1).toLowerCase();

/** The arrow of a callout that folds. */
export const FOLD_ICON = `<svg class="me-callout-fold" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
