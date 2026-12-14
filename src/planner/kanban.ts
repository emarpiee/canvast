/**
 * A board is an ordinary Markdown note, written as Obsidian's Kanban plugin writes one, so the same file is a board in both:
 *
 *   ---
 *
 *   kanban-plugin: board
 *
 *   ---
 *
 *   ## To do
 *
 *   - [ ] Thumbnails for page 5 📅 2026-12-20
 *
 *   ## Done
 *
 *   **Complete**
 *   - [x] Script
 *
 * A column is a `##` heading, a card a checklist line (with any lines indented under it), and a column marked `**Complete**` ticks the
 * cards moved into it. Its cards are tasks (planner/tasks.ts): they are listed with the others and shown on the calendar by their dates.
 * What the board does not use (its settings at the end, other lines) is kept as it was.
 */

export interface Card {
  /** Its first line's words (after the checkbox), its colour's mark taken out. */
  text: string;
  checked: boolean;
  /** Its colour (`#rrggbb`), kept at the end of its line as a comment Markdown does not show. */
  colour?: string;
  /** The lines under it, as written. */
  more: string[];
}

export interface Column {
  title: string;
  /** Its colour, kept as a card's is. */
  colour?: string;
  /** Cards moved here are done. */
  complete: boolean;
  cards: Card[];
}

export interface Board {
  /** The properties block as written (with its `---` lines). */
  head: string[];
  /** Lines before the first column (kept). */
  lead: string[];
  columns: Column[];
  /** The plugin's settings and anything after the columns, kept. */
  tail: string[];
}

const KANBAN_KEY = /^kanban-plugin\s*:\s*\S+/m;
/** A colour kept on a card's line or a column's heading: a comment, so the note and other kanban apps show nothing of it. */
const COLOUR = /\s*<!--\s*colour:\s*(#[0-9a-fA-F]{6})\s*-->\s*$/;
const takeColour = (s: string): { text: string; colour?: string } => {
  const m = COLOUR.exec(s);
  return m ? { text: s.slice(0, m.index).trimEnd(), colour: m[1]!.toLowerCase() } : { text: s };
};
const putColour = (s: string, colour?: string): string => (colour ? `${s} <!--colour:${colour}-->` : s);
/** The 8 colours a card or a column can have (the calendars' own). */
export { CALENDAR_COLOURS as CARD_COLOURS } from "./ics";
const CARD = /^[-*+]\s+\[(.)\]\s?(.*)$/;

/** Whether a note's text is a board. */
export function isBoard(text: string): boolean {
  if (!text.startsWith("---")) return false;
  const end = text.indexOf("\n---", 3);
  return end > 0 && KANBAN_KEY.test(text.slice(0, end));
}

export function readBoard(text: string): Board {
  const lines = text.split(/\r?\n/);
  const board: Board = { head: [], lead: [], columns: [], tail: [] };
  let i = 0;
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    if (end > 0) {
      board.head = lines.slice(0, end + 1);
      i = end + 1;
    }
  }
  let col: Column | null = null;
  let card: Card | null = null;
  for (; i < lines.length; i++) {
    const l = lines[i]!;
    if (/^%%\s*kanban:settings/.test(l) || (/^\*\*\*\s*$/.test(l) && col)) {
      board.tail = lines.slice(i);
      break;
    }
    const h = /^##\s+(.*?)\s*$/.exec(l);
    if (h) {
      const { text: title, colour } = takeColour(h[1]!);
      col = { title, complete: false, cards: [], ...(colour ? { colour } : {}) };
      board.columns.push(col);
      card = null;
      continue;
    }
    if (!col) {
      board.lead.push(l);
      continue;
    }
    if (/^\*\*Complete\*\*\s*$/.test(l)) {
      col.complete = true;
      continue;
    }
    const c = CARD.exec(l);
    if (c) {
      const { text, colour } = takeColour(c[2]!);
      card = { text, checked: c[1] === "x" || c[1] === "X", more: [], ...(colour ? { colour } : {}) };
      col.cards.push(card);
      continue;
    }
    if (card && /^\s+\S/.test(l)) card.more.push(l);
    else if (card && /^[ \t]+$/.test(l)) card.more.push(""); // (an empty line of its content, written indented)
    else if (l.trim()) card = null; // (a line that is not a card's: left out of the board, as the plugin does)
  }
  while (board.lead.length && board.lead[board.lead.length - 1] === "") board.lead.pop();
  return board;
}

export function writeBoard(b: Board): string {
  const out: string[] = [...(b.head.length ? b.head : ["---", "", "kanban-plugin: board", "", "---"]), ""];
  if (b.lead.some((l) => l.trim())) out.push(...b.lead, "");
  for (const c of b.columns) {
    out.push(`## ${putColour(c.title, c.colour)}`, "");
    if (c.complete) out.push("**Complete**");
    for (const card of c.cards) out.push(`- [${card.checked ? "x" : " "}] ${putColour(card.text, card.colour)}`, ...card.more.map((l) => (l.trim() ? l : "    ")));
    out.push("", "");
  }
  if (b.tail.length) out.push(...b.tail);
  else out.push("%% kanban:settings", "```", '{"kanban-plugin":"board","list-collapse":[]}', "```", "%%");
  return out.join("\n") + (out[out.length - 1] === "" ? "" : "\n");
}

/** A new board's text, with these columns (the last one Complete). */
export function newBoard(columns: readonly string[] = ["To do", "Doing", "Done"]): string {
  return writeBoard({ head: [], lead: [], tail: [], columns: columns.map((title, i) => ({ title, complete: i === columns.length - 1 && columns.length > 1, cards: [] })) });
}

/** The board with a card moved (to a place in a column; into a Complete column it is ticked, out of one it is not). */
export function moveCard(b: Board, from: { col: number; card: number }, to: { col: number; card: number }): Board {
  const cols = b.columns.map((c) => ({ ...c, cards: [...c.cards] }));
  const src = cols[from.col], dst = cols[to.col];
  if (!src || !dst || !src.cards[from.card]) return b;
  const [card] = src.cards.splice(from.card, 1);
  // (`to.card` is the place before the move: below its own place in the same column, it is one less once the card is out)
  const at = Math.max(0, Math.min(from.col === to.col && from.card < to.card ? to.card - 1 : to.card, dst.cards.length));
  const checked = dst.complete ? true : src.complete && !dst.complete ? false : card!.checked;
  dst.cards.splice(at, 0, { ...card!, checked, text: checked === card!.checked ? card!.text : card!.text.replace(/\s*✅️?\s*\d{4}-\d{2}-\d{2}/u, "") });
  return { ...b, columns: cols };
}

/** The line in the board's file of each card (for its task: the same line as planner/tasks.ts reads). */
export function cardLines(text: string): Array<{ col: number; card: number; line: number }> {
  const lines = text.split(/\r?\n/);
  const out: Array<{ col: number; card: number; line: number }> = [];
  let col = -1, card = 0, i = 0;
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    if (end > 0) i = end + 1;
  }
  for (; i < lines.length; i++) {
    const l = lines[i]!;
    if (/^%%\s*kanban:settings/.test(l)) break;
    if (/^##\s+/.test(l)) {
      col++;
      card = 0;
    } else if (col >= 0 && CARD.test(l)) out.push({ col, card: card++, line: i });
  }
  return out;
}
