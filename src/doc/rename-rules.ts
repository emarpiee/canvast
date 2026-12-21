/**
 * Batch rename rules (ADR 0085): how a list of names becomes a list of new names. Pure, so any list of named things can use it (assets today;
 * layers, bookmarks or boards later) through the dialog in `ui/batch-rename.ts`.
 */
import { MAX_NAME, cleanItemName, cleanName, fitsSwap, splitName, swapRefused } from "./file-names";
import { dateOf, fillPattern, hasNumber } from "./name-pattern";
import type { DateSource } from "./name-pattern";

export type RenameRule =
  /**
   * A name pattern (`doc/name-pattern.ts`): `#` is replaced by ascending numbers from `start`, a run of `#` zero-padded to its length (no `#`:
   * the number follows a space); `{name}` is the old name; `{date}` or `{date:YYYYMMDD}` a date, today, the day set (YYYY-MM-DD) or each
   * thing's own (its date added).
   */
  | { mode: "enumerate"; pattern: string; start: number; keepExt: boolean; dateSource?: DateSource; fixedDate?: string }
  | { mode: "replace"; find: string; with: string; matchCase: boolean; regex: boolean; keepExt: boolean }
  | { mode: "add"; text: string; where: "before" | "after"; keepExt: boolean }
  /** Set the extension (without the dot); empty removes it. */
  | { mode: "extension"; ext: string }
  /** Tidy names: lowercase, `_` between the words of a part, `-` between parts (`Hand Study (Side).PNG` to `hand_study-side.png`). */
  | { mode: "tidy"; keepExt: boolean }
  /** The characters other systems refuse (`\\ : * ? " < > |`), each run as `with`: one character every system takes. */
  | { mode: "safe"; with: string };

export type RenameMode = RenameRule["mode"];

export { MAX_FILE_BYTES, MAX_NAME, cutBytes, splitName } from "./file-names";
/** A name safe on every file system (see `cleanItemName`). */
export const cleanFileName = cleanItemName;

const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Why a rule cannot be applied (an unreadable pattern), or null. */
export function ruleProblem(rule: RenameRule): string | null {
  if (rule.mode === "replace" && rule.regex && rule.find) {
    try {
      new RegExp(rule.find);
    } catch {
      return "That pattern is not a valid regular expression.";
    }
  }
  if (rule.mode === "safe" && !fitsSwap(rule.with)) return rule.with ? "Use one character other systems allow: not \\ / : * ? \" < > |" : "Type the character to use instead.";
  if (rule.mode === "enumerate" && !(Number.isInteger(rule.start) && rule.start >= 0 && rule.start <= 1e9)) return "The first number must be a whole number from 0.";
  return null;
}

/**
 * The new names, in the order given (the numbers of an enumeration follow that order). A name the rule would empty keeps its old name.
 * `dates`: each name's own date (ms), for `{date}` as each thing's own.
 */
export function applyRule(names: readonly string[], rule: RenameRule, dates?: readonly number[]): string[] {
  if (ruleProblem(rule)) return [...names];
  return names.map((old, i) => {
    if (rule.mode === "safe") return cleanFileName(swapRefused(old, rule.with)) || old;
    const { stem, ext } = splitName(old);
    const keep = rule.mode === "extension" ? true : rule.keepExt;
    const body = keep ? stem : old;
    const tail = keep ? ext : "";
    let next: string;
    switch (rule.mode) {
      case "enumerate": {
        const n = rule.start + i;
        const filled = fillPattern(rule.pattern, { name: body, number: n, date: dateOf(rule.dateSource ?? "today", rule.fixedDate ?? "", dates?.[i]) });
        next = hasNumber(rule.pattern) ? filled : `${filled} ${n}`;
        break;
      }
      case "replace": {
        if (!rule.find) {
          next = body;
          break;
        }
        const re = new RegExp(rule.regex ? rule.find : escapeRegex(rule.find), rule.matchCase ? "g" : "gi");
        next = body.replace(re, rule.with);
        break;
      }
      case "add":
        next = rule.where === "before" ? `${rule.text}${body}` : `${body}${rule.text}`;
        break;
      case "extension": {
        const e = rule.ext.trim().replace(/^\.+/, "");
        next = `${stem}${e ? `.${e}` : ""}`;
        return cleanFileName(next) || old;
      }
      case "tidy": {
        // (the ending is kept as it is but in lowercase: never made up or changed, `art.kra~` stays `art.kra~`)
        const own = rule.keepExt && !tail ? /\.[^.\s/]{1,16}$/.exec(old)?.[0] ?? "" : tail;
        const part = own && !tail ? old.slice(0, -own.length) : body;
        return part.trim() ? cleanFileName(`${cleanName(part, "clean")}${own.toLowerCase()}`) || old : old;
      }
    }
    if (!next.trim()) return old; // the rule would leave nothing of the name
    return cleanFileName(`${next}${tail}`) || old;
  });
}
