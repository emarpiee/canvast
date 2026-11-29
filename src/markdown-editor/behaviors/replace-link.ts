// Behaviour: Replace… on a link or an embed (a picture's tools, the right-click menu, the selection bar): another file of the library,
// chosen by the host, takes the place of what it points at. Only the target changes: a wiki link keeps its `|alias` or `|size`, a
// Markdown link its words. One function for every place it is offered. Test: tests/unit/markdown-editor.test.ts "Replace".
import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

export type ReplaceKind = "image" | "video" | "audio" | "any";

/** The link or embed round `pos`: what its target is (its range), and which kind of file may replace it. */
export function linkTargetAt(state: EditorState, pos: number): { from: number; to: number; wiki: boolean; kind: ReplaceKind } | null {
  for (const side of [1, -1] as const) {
    for (let n: ReturnType<typeof syntaxTree>["topNode"] | null = syntaxTree(state).resolveInner(pos, side); n; n = n.parent) {
      if (!/^(Image|Link|WikiLink|Embed)$/.test(n.name)) continue;
      const t = n.getChild(n.name === "Image" || n.name === "Link" ? "URL" : "WikiTarget");
      if (!t) return null;
      const name = state.sliceDoc(t.from, t.to);
      const ext = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(name)?.[1]?.toLowerCase() ?? "";
      const media: ReplaceKind = /^(png|jpe?g|gif|webp|avif|bmp|svg)$/.test(ext) ? "image" : /^(mp4|webm|mov|m4v|ogv)$/.test(ext) ? "video" : /^(mp3|wav|ogg|m4a|flac|aac)$/.test(ext) ? "audio" : "any";
      const kind: ReplaceKind = n.name === "Image" ? "image" : n.name === "Embed" ? media : "any";
      return { from: t.from, to: t.to, wiki: n.name === "WikiLink" || n.name === "Embed", kind };
    }
  }
  return null;
}

/**
 * What goes in place of the target, from the Markdown the host wrote for the chosen file (`![name](path)` or `[name](path)`): its path
 * for a Markdown link, its name for a wiki link (a note's without `.md`, as notes apps write it).
 */
export function newTarget(md: string, wiki: boolean): string | null {
  const m = /^!?\[([^\]]*)\]\((.*)\)\s*$/.exec(md.trim());
  if (!m) return null;
  return wiki ? m[1]!.replace(/\.md$/i, "") : m[2]!;
}

/** Replace… on the link or embed round `pos`: the host's chooser for its kind, then its target rewritten (one undo step). */
export async function replaceLinkAt(view: EditorView, pos: number, choose: (kind: ReplaceKind) => Promise<string | null>): Promise<boolean> {
  const at = linkTargetAt(view.state, pos);
  if (!at) return false;
  const md = await choose(at.kind);
  const put = md ? newTarget(md, at.wiki) : null;
  if (!put) return false;
  // (the note may have changed while choosing: the link is found again where it was)
  const now = linkTargetAt(view.state, Math.min(at.from, view.state.doc.length));
  if (!now) return false;
  view.dispatch({ changes: { from: now.from, to: now.to, insert: put }, userEvent: "input.replace" });
  view.focus();
  return true;
}
