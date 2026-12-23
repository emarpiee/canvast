// What a save may change by itself: a note's title, when it was created and when it was last saved (off until asked for), and its file's name from its title (Name from title, on). Pure, but for the settings.
import { dateWords } from "../doc/date-words";
import { cleanNoteName, isClashOf } from "../doc/file-names";
import { dayOfNote } from "../planner/dates";
import { fileMeta, withFrontmatter, splitFrontmatter, type Prop } from "./frontmatter";

/** A moment in a format's words, as Obsidian's date formats write them: `YYYY-MM-DDTHH:mm`. What is in `[brackets]`, and any other letter, stays as it is. */
export function formatNoteDate(d: Date, format: string): string {
  const words = dateWords(d);
  return format.replace(/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|ss|A|a/g, (m, plain?: string) => plain ?? words[m as keyof typeof words]);
}

export interface AutoDates {
  /** The two times. */
  on: boolean;
  created: string;
  modified: string;
  format: string;
  title: string;
  /** Whether the title follows the note's first heading. */
  titleFrom: "off" | "h1";
  /** Whether a save names the note's file by its title (else its first heading), as written. */
  rename: boolean;
}
export const DATE_FORMAT = "YYYY-MM-DDTHH:mm";
/** The settings these come from. */
export const AUTO_NOTE_SETTINGS: readonly string[] = ["notes.autoDates", "notes.titleKey", "notes.titleFrom", "notes.createdKey", "notes.modifiedKey", "notes.dateFormat", "notes.nameFromTitle"];
let auto: AutoDates = { on: false, created: "created", modified: "modified", format: DATE_FORMAT, title: "title", titleFrom: "off", rename: true };
/** Set by the app from the settings (an empty name or format: the usual one). */
export const setAutoDates = (a: AutoDates): void => void (auto = { ...a, created: a.created.trim() || "created", modified: a.modified.trim() || "modified", format: a.format.trim() || DATE_FORMAT, title: a.title.trim() || "title" });
export const autoDates = (): Readonly<AutoDates> => auto;

const hasProps = (kind: string | null): boolean => kind === "md";
const same = (a: string, b: string): boolean => a.toLowerCase() === b.trim().toLowerCase();
/** Whether this name is one of the two times, kept up by the app. */
export const isAutoDate = (kind: string | null, key: string): boolean => hasProps(kind) && auto.on && (same(auto.created, key) || same(auto.modified, key));
/** Whether this name is one the app alone writes: it stays on the note and is not edited in the panel. */
export const isAutoKey = (kind: string | null, key: string): boolean => isAutoDate(kind, key) || (hasProps(kind) && auto.titleFrom === "h1" && same(auto.title, key));

/** Bold, italic, struck and code marks around words (a lone `*` or `_` is a character of the title, kept); `_` only outside a word. */
const MARKS = /(\*\*|\*|~~|`)(?=\S)(.+?)(?<=\S)\1/g, UNDERSCORES = /(?<![\p{L}\p{N}])(__|_)(?=\S)(.+?)(?<=\S)\1(?![\p{L}\p{N}])/gu;
/** The words of a note's first heading, without their marks; "" when it has none. */
export function firstHeading(file: string): string {
  let fence = false;
  for (const line of splitFrontmatter(file).body.split(/\r?\n/)) {
    if (/^\s{0,3}(```|~~~)/.test(line)) fence = !fence;
    const m = fence ? null : /^ {0,3}#[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line);
    if (m) return m[1]!.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(MARKS, "$2").replace(UNDERSCORES, "$2").trim();
  }
  return "";
}

/**
 * The note's file as it is saved at `now`, with what the settings ask for: its modified property says so, its created one is there (when it has none, `created`,
 * as long as the library knows it), its title is its first heading. Nothing asked for: the file as it is.
 */
export function stampNote(kind: "md" | "txt", file: string, created: number | undefined, now: number, pasted: readonly Prop[] = []): string {
  if (kind === "txt") return file;
  const titled = auto.titleFrom === "h1";
  if (!auto.on && !titled) return file;
  // (a note pasted with its own title or created: those are its own, over what this note had. Its modified is now, as for any save.)
  const given = (key: string): Prop | undefined => pasted.find((p) => p.key && !p.raw && same(p.key, key) && p.value.length);
  const words = (p: Prop): string => (Array.isArray(p.value) ? p.value.join(", ") : p.value);
  const givenCreated = auto.on ? given(auto.created) : undefined;
  const givenTitle = titled ? given(auto.title) : undefined;
  const made = formatNoteDate(new Date(created ?? now), auto.format);
  const at = formatNoteDate(new Date(now), auto.format);
  const heading = titled && !givenTitle ? firstHeading(file) : "";
  const { props, body } = splitFrontmatter(file);
  const titleNow: Prop | undefined = givenTitle ?? (heading ? { key: auto.title, value: heading } : undefined);
  const out: Prop[] = (props ?? []).map((p) => {
    if (!p.key || p.raw) return p;
    if (auto.on && same(p.key, auto.modified)) return { key: p.key, value: at };
    if (auto.on && same(p.key, auto.created)) return givenCreated ? { ...givenCreated, key: p.key } : p.value.length ? p : { key: p.key, value: made };
    if (titleNow && same(p.key, auto.title)) return words(p as Prop) === words(titleNow) ? p : { ...titleNow, key: p.key };
    return p;
  });
  if (titleNow && !out.some((p) => p.key && same(p.key, auto.title))) out.unshift(titleNow);
  if (auto.on && !out.some((p) => p.key && same(p.key, auto.created))) out.push(givenCreated ?? { key: auto.created, value: made });
  if (auto.on && !out.some((p) => p.key && same(p.key, auto.modified))) out.push({ key: auto.modified, value: at });
  // (nothing changed: the file, not a copy written again)
  if (props && out.length === props.length && out.every((p, i) => p === props[i])) return file;
  if (!props && !out.length) return file;
  return withFrontmatter(body, out);
}

/**
 * The name a save gives the note's file, or null to leave it: Name from title off, a text file, a day note (the Notes view finds it by its name), nothing
 * usable to name it by (no title or heading, or only marks: `# ???`), or it has that name already (`name-2` counts: another note of that name had it first).
 * Only this note's own file: never another one, never a move to another folder. `itemTitle`: the title the library has, when the file has none.
 */
export function noteFileName(kind: "md" | "txt", file: string, current: string, itemTitle?: string): string | null {
  if (!auto.rename || kind !== "md") return null;
  const title = fileMeta(kind, file)?.fields.find((f) => same(f.key, auto.title))?.value || itemTitle || firstHeading(file);
  const words = String(title ?? "").split("\n")[0]!.trim();
  if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(words)) return null;
  const base = cleanNoteName(words);
  if (base === "file" && words.toLowerCase() !== "file") return null; // (all of it was cleaned away)
  const ext = /\.[A-Za-z0-9]{1,8}$/.exec(current)?.[0] ?? ".md";
  const stem = current.toLowerCase().endsWith(ext.toLowerCase()) ? current.slice(0, -ext.length) : current;
  if (dayOfNote(stem, file)) return null;
  if (stem === base || isClashOf(stem, base, 999)) return null;
  return `${base}${ext}`;
}
