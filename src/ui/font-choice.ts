import { BUNDLED_FONT_NAME, faceStyleOf, familyFor } from "../text/fonts";
import { esc } from "./format";

/** A font of the library as the font lists show it: its own name (family and style, from the file), the file it is in, why it cannot be used. */
export interface FontChoice {
  readonly hash: string;
  readonly name: string;
  readonly file: string;
  readonly unusable: string;
}

/** How many letters of the words a font list shows each font in (ui/combobox.ts), so a row stays short. */
export const FONT_SAMPLE_CHARS = 12;

/** The words a font list shows each font in: the text's own, on one line and cut short ("" when there are none: each font's name then). */
export function fontSample(words: string): string {
  const one = [...words.replace(/\s+/g, " ").trim()];
  return one.length > FONT_SAMPLE_CHARS ? one.slice(0, FONT_SAMPLE_CHARS).join("") + "…" : one.join("");
}

/**
 * One choice of a font list: a sample in the font's own letters (the select's `data-sample`, else the font's name), the name after it,
 * its file on hover (ui/combobox.ts). Every font list (the Text tool's, the words' in a text being typed) is made of these, with
 * `FONT_LIST` on its field.
 */
export function fontOption(value: string, f: Pick<FontChoice, "name" | "file"> | null, disabled = false, /** The font it is shown in, when not its value's. */ shownIn = value): string {
  const face = faceStyleOf(shownIn || undefined); // (each file of a family shown in its own weight and slant)
  const look = `font-family: ${familyFor(shownIn || undefined)}; font-weight: ${face.weight}; font-style: ${face.italic ? "italic" : "normal"}`;
  return `<option value="${esc(value)}" data-style="${esc(look)}" data-font${f?.file ? ` data-title="${esc(f.file)}"` : ""}${disabled ? " disabled" : ""}>${esc(f?.name ?? BUNDLED_FONT_NAME)}</option>`;
}

/** The attributes of a font list's field: searched, and a click tries a font with the list left open. */
export const FONT_LIST = { search: "Search fonts", keepOpen: "" } as const;
