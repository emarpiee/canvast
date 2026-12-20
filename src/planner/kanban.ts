import { TAG, type Task, readTasks, writeTask } from "./tasks";
import { splitFrontmatter, withFrontmatter } from "../notes/frontmatter";
import { autoDates } from "../notes/note-dates";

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

/** A kanban's title: its title property (Settings > Notes names the key), "" when it has none (its file's name stands for it then). */
export function boardTitle(text: string): string {
  const key = autoDates().title.toLowerCase();
  const p = splitFrontmatter(text).props?.find((x) => x.key?.toLowerCase() === key);
  return (Array.isArray(p?.value) ? p.value.join(", ") : (p?.value ?? "")).trim();
}
/** The kanban's text with this title: its name, kept apart from its file's name (a rename never renames the file). */
export function withBoardTitle(text: string, title: string): string {
  const key = autoDates().title;
  const { props, body } = splitFrontmatter(text);
  const others = (props ?? []).filter((x) => x.key?.toLowerCase() !== key.toLowerCase());
  return withFrontmatter(body, [{ key, value: title }, ...others]);
}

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

/** A card as it is in the column it goes to: ticked in a Complete one, not ticked out of one (its done date gone). */
export function cardIn(card: Card, src: Column, dst: Column): Card {
  const checked = dst.complete ? true : src.complete ? false : card.checked;
  return { ...card, checked, text: checked === card.checked ? card.text : card.text.replace(/\s*✅️?\s*\d{4}-\d{2}-\d{2}/u, "") };
}
/** The board with a card moved (to a place in a column; into a Complete column it is ticked, out of one it is not). */
export function moveCard(b: Board, from: { col: number; card: number }, to: { col: number; card: number }): Board {
  const cols = b.columns.map((c) => ({ ...c, cards: [...c.cards] }));
  const src = cols[from.col], dst = cols[to.col];
  if (!src || !dst || !src.cards[from.card]) return b;
  const [card] = src.cards.splice(from.card, 1);
  // (`to.card` is the place before the move: below its own place in the same column, it is one less once the card is out)
  const at = Math.max(0, Math.min(from.col === to.col && from.card < to.card ? to.card - 1 : to.card, dst.cards.length));
  dst.cards.splice(at, 0, cardIn(card!, src, dst));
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

/**
 * A kanban imported into another: each column of `from` adds its cards at the end of the column of `into` with the same name (any
 * case), and a column `into` has not got comes after its columns. Nothing of `into` is lost.
 */
export function mergeBoard(into: Board, from: Board): Board {
  const columns = into.columns.map((c) => ({ ...c, cards: [...c.cards] }));
  for (const col of from.columns) {
    const same = columns.find((c) => c.title.trim().toLowerCase() === col.title.trim().toLowerCase());
    if (same) same.cards.push(...col.cards);
    else columns.push({ ...col, cards: [...col.cards] });
  }
  return { ...into, columns };
}
/** A card's content lines without the indent that puts them under it. */
export const cardContent = (body: readonly string[]): string => body.map((l) => l.replace(/^(?: {1,4}|\t)/, "").trimEnd()).join("\n");
/** A card's words: its title (tags and marks taken out), its tags, and the task it is (its day, reminder, repeat, priority: tasks.ts). */
export function cardParts(text: string): { title: string; tags: string[]; task: Task } {
  const task = readTasks(`- [ ] ${text}`)[0] ?? ({ line: 0, raw: "- [ ] ", status: " ", text, tags: [], priority: 0, heading: "", depth: 0 } satisfies Task);
  return { title: task.text.replace(TAG, " ").replace(/\s+/g, " ").trim(), tags: [...task.text.matchAll(TAG)].map((m) => m[2]!), task };
}
/** A card's line from its title and tags, its marks kept from `task` (a change of its day or reminder given in `change`). */
export const cardText = (task: Task, title: string, tags: readonly string[], change: Partial<Pick<Task, "due" | "remind">> = {}): string =>
  writeTask({ ...task, ...change, raw: "- [ ] ", status: " ", text: [title, ...tags.map((x) => `#${x}`)].join(" ") }).replace(/^- \[ \] /, "");

/** A board as a kanban `.json` (the common kanban JSON: `list`, `data`, `items`), which imports again: ids from 1, colours as hex without their #. */
export function boardToJson(b: Board): { list: number[]; data: Record<number, unknown>; items: Record<number, unknown> } {
  const list: number[] = [], data: Record<number, unknown> = {}, items: Record<number, unknown> = {};
  let id = 1;
  b.columns.forEach((c, ci) => {
    const cid = ci + 1;
    const item: number[] = [];
    for (const card of c.cards) {
      const n = 1000 + id++;
      const { title, tags } = cardParts(card.text);
      const body = cardContent(card.more).trim();
      items[n] = { id: n, title, ...(body ? { body } : {}), ...(tags.length ? { tags: tags.map((t) => t.toLowerCase()) } : {}), ...(card.colour ? { color: card.colour.slice(1) } : {}) };
      item.push(n);
    }
    data[cid] = { id: cid, title: c.title, item, ...(c.colour ? { color: c.colour.slice(1) } : {}) };
    list.push(cid);
  });
  return { list, data, items };
}

/** The kanban JSON's palette (color1 to color9) in this app's colours. */
const JSON_COLOURS: Readonly<Record<string, string>> = { color1: "#e5484d", color2: "#f76b15", color3: "#e2a336", color4: "#30a46c", color5: "#30a46c", color6: "#0d9488", color7: "#3e63dd", color8: "#8e4ec6", color9: "#d6409f" };
const TRELLO_COLOURS: Readonly<Record<string, string>> = { red: "color1", orange: "color2", yellow: "color3", lime: "color4", green: "color5", sky: "color6", blue: "color7", purple: "color8", pink: "color9" };
const colourOf = (c: unknown): string | undefined => (typeof c !== "string" ? undefined : JSON_COLOURS[c] ?? (/^#?[0-9a-f]{6}$/i.test(c) ? `#${c.replace("#", "").toLowerCase()}` : undefined));
const tagOf = (t: unknown): string => String(t).trim().toLowerCase().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}_/-]/gu, "");

/**
 * A kanban `.json` (the common kanban JSON: `list` of column ids, `data` the columns with their `item` ids, `items` the cards with
 * `title`, `body` in Markdown, `tags` and `color`),  or a board export with `lists` and `cards`, as a board of this app.
 * Null when the file is neither.
 */
export function boardFromJson(json: unknown): Board | null {
  if (!json || typeof json !== "object") return null;
  const o = json as Record<string, unknown>;
  // (Trello: its lists in order, each with its cards; a label's colour is the card's, its names its tags)
  if (Array.isArray(o["lists"]) && Array.isArray(o["cards"])) {
    const cards = o["cards"] as Array<Record<string, unknown>>;
    const items: Record<string, unknown> = {}, data: Record<string, unknown> = {}, list: string[] = [];
    cards.forEach((c, i) => {
      const labels = Array.isArray(c["labels"]) ? (c["labels"] as Array<Record<string, unknown>>) : [];
      items[i] = { title: c["name"], body: c["desc"], color: labels.map((l) => TRELLO_COLOURS[String(l["color"])]).find(Boolean), tags: labels.map((l) => l["name"]).filter(Boolean) };
    });
    (o["lists"] as Array<Record<string, unknown>>).filter((l) => !l["closed"]).forEach((l, n) => {
      list.push(String(n));
      data[n] = { title: l["name"], item: cards.flatMap((c, i) => (c["idList"] === l["id"] && !c["closed"] ? [i] : [])) };
    });
    return boardFromJson({ list, data, items });
  }
  const data = o["data"], items = o["items"];
  if (!Array.isArray(o["list"]) || !data || typeof data !== "object" || !items || typeof items !== "object") return null;
  const cols = data as Record<string, Record<string, unknown> | undefined>, cards = items as Record<string, Record<string, unknown> | undefined>;
  const columns: Column[] = (o["list"] as unknown[]).flatMap((id): Column[] => {
    const c = cols[String(id)];
    if (!c) return [];
    const colour = colourOf(c["color"]);
    return [{
      title: String(c["title"] ?? "").trim() || "Column", complete: false, ...(colour ? { colour } : {}),
      cards: (Array.isArray(c["item"]) ? c["item"] : []).flatMap((iid): Card[] => {
        const it = cards[String(iid)];
        if (!it) return [];
        const tags = Array.isArray(it["tags"]) ? it["tags"].map(tagOf).filter(Boolean) : [];
        const title = String(it["title"] ?? "").replace(/\s+/g, " ").trim();
        const body = typeof it["body"] === "string" ? it["body"].replace(/\r\n?/g, "\n").trimEnd() : "";
        const colour = colourOf(it["color"]);
        return [{ text: [title || "Card", ...tags.map((t) => `#${t}`)].join(" "), checked: false, more: body ? body.split("\n").map((l) => (l ? `    ${l}` : "")) : [], ...(colour ? { colour } : {}) }];
      }),
    }];
  });
  return columns.length ? { head: [], lead: [], tail: [], columns } : null;
}
