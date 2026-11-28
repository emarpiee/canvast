// Behaviour: Clear formatting (the selection bar's last button, as notes apps have it): the selected words lose their inline marks (bold,
// italic, strikethrough, highlight in any colour, code, math), the words themselves and their links kept. Test: notes.spec "selected words".
import { EditorSelection } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";

/** The inline marks taken off: `**`, `__`, `*`, `_`, `~~`, `==`, `` ` ``, `$`, and `<mark class="hl-…">…</mark>`. */
export function stripMarks(text: string): string {
  return text
    .replace(/<mark(?:\s+class="hl-\w+")?>([\s\S]*?)<\/mark>/g, "$1")
    .replace(/(\*\*|__|~~|==)([\s\S]*?)\1/g, "$2")
    .replace(/(?<![\w*])([*_])(?!\s)([^*_\n]+?)(?<!\s)\1(?![\w*])/g, "$2")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\$([^$\n]+)\$/g, "$1");
}

/** The inline formats Clear formatting takes off. */
const FORMATS = new Set(["Emphasis", "StrongEmphasis", "Strikethrough", "Highlight", "InlineCode", "InlineMath"]);
/** The formatted words round `pos` (the outermost format it is in, within its line), or null: what Clear formatting takes with nothing selected. */
export function formatAt(state: EditorState, pos: number): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null;
  for (const side of [-1, 1] as const) {
    for (let n: ReturnType<typeof syntaxTree>["topNode"] | null = syntaxTree(state).resolveInner(pos, side); n; n = n.parent) {
      if (FORMATS.has(n.name) && (!found || n.to - n.from > found.to - found.from)) found = { from: n.from, to: n.to };
    }
    if (found) break;
  }
  if (found) return found;
  // (a highlight in a colour: `<mark class="hl-…">…</mark>` round the cursor on its line)
  const line = state.doc.lineAt(pos);
  for (const m of line.text.matchAll(/<mark(?:\s+class="hl-\w+")?>[\s\S]*?<\/mark>/g)) {
    const from = line.from + m.index!, to = from + m[0].length;
    if (pos >= from && pos <= to) return { from, to };
  }
  return null;
}

/** Clear the formatting of the selection (each range), its marks just outside it too; with nothing selected, of the formatted words round the cursor. */
export function clearFormat(view: EditorView): boolean {
  const { state } = view;
  view.dispatch(
    state.changeByRange((r0) => {
      const r = r0.empty ? formatAt(state, r0.head) ?? r0 : r0;
      if (r.from === r.to) return { range: r0 };
      // (the marks round the selection belong to it: `**words**` with only the words selected)
      let from = r.from, to = r.to;
      for (const m of ["**", "~~", "==", "*", "_", "`", "$"]) {
        if (state.sliceDoc(from - m.length, from) === m && state.sliceDoc(to, to + m.length) === m) (from -= m.length), (to += m.length);
      }
      const open = /<mark(?:\s+class="hl-\w+")?>$/.exec(state.sliceDoc(Math.max(0, from - 40), from));
      if (open && state.sliceDoc(to, to + 7) === "</mark>") (from -= open[0].length), (to += 7);
      const insert = stripMarks(state.sliceDoc(from, to));
      return { changes: { from, to, insert }, range: EditorSelection.range(from, from + insert.length) };
    }),
    { userEvent: "input.format" },
  );
  return true;
}
