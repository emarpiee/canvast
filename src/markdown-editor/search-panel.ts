// The editor's find bar (Ctrl+F; Ctrl+H or the arrow opens replace): one compact row, the words looked for with how many there are and
// which is shown ("3 of 12"), previous and next, and toggles for case, a regular expression and whole words; under it, when opened, the
// replacement with Replace and Replace all. Enter finds the next, Shift+Enter the previous, Escape closes; the editor's look and words.
import { SearchQuery, closeSearchPanel, findNext, findPrevious, getSearchQuery, replaceAll, replaceNext, setSearchQuery } from "@codemirror/search";
import type { EditorView, Panel, ViewUpdate } from "@codemirror/view";

/** What a find bar looks for. */
export interface FindQuery { search: string; caseSensitive: boolean; regexp: boolean; wholeWord: boolean; replace: string }

export interface FindWords {
  find: string;
  replace: string;
  next: string;
  previous: string;
  matchCase: string;
  regexp: string;
  wholeWord: string;
  showReplace: string;
  replaceOne: string;
  replaceAll: string;
  close: string;
  /** "{n} of {m}"; with none found, `none`. */
  count: string;
  none: string;
}

const ICON = (d: string): string => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  up: ICON('<path d="m18 15-6-6-6 6"/>'),
  down: ICON('<path d="m6 9 6 6 6-6"/>'),
  close: ICON('<path d="M18 6 6 18M6 6l12 12"/>'),
  more: ICON('<path d="m9 18 6-6-6-6"/>'),
  replace: ICON('<path d="M14 4h6v6M20 4l-7 7M4 14v6h6"/><path d="M4 20l7-7"/>'),
  replaceAll: ICON('<path d="M3 7h13l-3-3M3 7l3 3M21 17H8l3 3M21 17l-3-3"/>'),
};

/** What a find bar does: the same bar finds in the words being written (with replace) and in the preview's page (without). */
export interface FindActions {
  query: FindQuery;
  set(q: FindQuery): void;
  next(): void;
  previous(): void;
  close(): void;
  /** Absent: no replace row (the preview is read only). */
  replaceNext?(): void;
  replaceAll?(): void;
}

/** One find bar (its markup, keys and toggles); `setCount` shows "3 of 12", `setQuery` follows a query set elsewhere. */
export function findBarDom(w: FindWords, a: FindActions): { dom: HTMLElement; field: HTMLInputElement; setCount(n: number, at: number): void; setQuery(q: FindQuery): void } {
  const dom = document.createElement("div");
  dom.className = "me-find";
  dom.setAttribute("role", "search");
  const field = (cls: string, label: string): HTMLInputElement => {
    const i = document.createElement("input");
    i.className = `me-find-field ${cls}`;
    i.placeholder = label;
    i.setAttribute("aria-label", label);
    i.setAttribute("main-field", "true");
    i.spellcheck = false;
    return i;
  };
  const button = (cls: string, label: string, inner: string, run: () => void, toggle = false): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `me-btn ${cls}`;
    b.title = label;
    b.setAttribute("aria-label", label);
    if (toggle) b.setAttribute("aria-pressed", "false");
    b.innerHTML = inner;
    // view-state: (the find bar's own controls: what is looked for and how; Replace writes the note through the editor's commands)
    b.addEventListener("click", () => (run(), toggle ? undefined : search.focus()));
    return b;
  };
  const search = field("is-find", w.find);
  const replace = field("is-replace", w.replace);
  replace.removeAttribute("main-field");
  const count = document.createElement("output");
  count.className = "me-find-count";
  let caseOn = false, reOn = false, wordOn = false;
  const commit = (): void => a.set({ search: search.value, replace: replace.value, caseSensitive: caseOn, regexp: reOn, wholeWord: wordOn });
  const toggle = (b: HTMLButtonElement, on: boolean): void => b.setAttribute("aria-pressed", String(on));
  const caseB = button("me-find-case", w.matchCase, "<span>Aa</span>", () => ((caseOn = !caseOn), toggle(caseB, caseOn), commit()), true);
  const reB = button("me-find-re", w.regexp, "<span>.*</span>", () => ((reOn = !reOn), toggle(reB, reOn), commit()), true);
  const wordB = button("me-find-word", w.wholeWord, "<span><u>ab</u></span>", () => ((wordOn = !wordOn), toggle(wordB, wordOn), commit()), true);
  const setQuery = (q: FindQuery): void => {
    search.value = q.search;
    replace.value = q.replace;
    caseOn = q.caseSensitive;
    reOn = q.regexp;
    wordOn = q.wholeWord;
    toggle(caseB, caseOn);
    toggle(reB, reOn);
    toggle(wordB, wordOn);
  };
  setQuery(a.query);
  const row1 = document.createElement("div");
  row1.className = "me-find-row";
  const box = document.createElement("div");
  box.className = "me-find-box";
  box.append(search, count, caseB, wordB, reB);
  const row2 = document.createElement("div");
  row2.className = "me-find-row is-replace";
  row2.hidden = true;
  if (a.replaceNext) {
    const more = button("me-find-more", w.showReplace, ICONS.more, () => {
      row2.hidden = !row2.hidden;
      more.setAttribute("aria-expanded", String(!row2.hidden));
      (row2.hidden ? search : replace).focus();
    });
    more.setAttribute("aria-expanded", "false");
    row1.append(more);
    const rbox = document.createElement("div");
    rbox.className = "me-find-box";
    rbox.append(replace);
    row2.append(rbox, button("me-find-replace", w.replaceOne, ICONS.replace, () => a.replaceNext!()), button("me-find-replace-all", w.replaceAll, ICONS.replaceAll, () => a.replaceAll?.()));
  }
  row1.append(box, button("me-find-prev", w.previous, ICONS.up, () => a.previous()), button("me-find-next", w.next, ICONS.down, () => a.next()), button("me-find-close", w.close, ICONS.close, () => a.close()));
  dom.append(row1);
  if (a.replaceNext) dom.append(row2);
  for (const i of [search, replace]) {
    // view-state: (what is looked for, as it is typed)
    i.addEventListener("input", commit);
    // commands: (Enter in Replace runs replaceNext, the editor's action); Enter and Shift+Enter go through the matches, Escape closes
    i.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (i === replace) a.replaceNext?.();
        else (e.shiftKey ? a.previous : a.next)();
      } else if (e.key === "Escape") {
        e.preventDefault();
        a.close();
      }
    });
  }
  const setCount = (n: number, at: number): void => {
    count.textContent = !search.value ? "" : n ? w.count.replace("{n}", String(at || "–")).replace("{m}", String(n)) : w.none;
    dom.classList.toggle("is-none", !!search.value && !n);
  };
  return { dom, field: search, setCount, setQuery };
}

/** The find bar, for `search({ createPanel })`. */
export const findBar = (w: FindWords, runCommand?: (action: "replaceNext" | "replaceAll") => boolean) => (view: EditorView): Panel => {
  const bar = findBarDom(w, {
    query: getSearchQuery(view.state),
    set: (q) => {
      const sq = new SearchQuery(q);
      if (!sq.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(sq) });
    },
    next: () => void findNext(view),
    previous: () => void findPrevious(view),
    close: () => (closeSearchPanel(view), view.focus()),
    replaceNext: () => void (runCommand ? runCommand("replaceNext") : replaceNext(view)),
    replaceAll: () => void (runCommand ? runCommand("replaceAll") : replaceAll(view)),
  });
  /** How many there are and which one is selected. */
  const recount = (): void => {
    const q = getSearchQuery(view.state);
    if (!q.search || !q.valid) return bar.setCount(0, 0);
    let n = 0, at = 0;
    const sel = view.state.selection.main;
    const cur = q.getCursor(view.state);
    for (let r = cur.next(); !r.done && n < 9999; r = cur.next()) {
      n++;
      if (r.value.from === sel.from && r.value.to === sel.to) at = n;
    }
    bar.setCount(n, at);
  };
  recount();
  return {
    dom: bar.dom,
    top: true,
    mount: () => (bar.field.focus(), bar.field.select()),
    update(u: ViewUpdate) {
      for (const tr of u.transactions) for (const e of tr.effects) if (e.is(setSearchQuery)) bar.setQuery(e.value);
      if (u.docChanged || u.selectionSet || u.transactions.some((t) => t.effects.some((e) => e.is(setSearchQuery)))) recount();
    },
  };
};

/**
 * Find in the preview's page: the same bar over the page, the matches marked (the page's own words, never changed), the current one
 * scrolled to. The query is the note's, so the words looked for stay when going back to writing.
 */
export function previewFind(page: HTMLElement, w: FindWords, query: () => FindQuery, keep: (q: FindQuery) => void): { open(): void; close(): void; redo(): void } {
  const CSSH = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
  const Hl = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  // (the note's query is read when the bar opens, never while the editor is being made: its view does not exist yet)
  let q: FindQuery = { search: "", replace: "", caseSensitive: false, regexp: false, wholeWord: false };
  let ranges: Range[] = [];
  let at = -1;
  /** Every match in the page's words (a regular expression, case, whole words, as the note's find reads them). */
  const collect = (): void => {
    ranges = [];
    if (!q.search) return;
    let re: RegExp;
    try {
      const src = q.regexp ? q.search : q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      re = new RegExp(q.wholeWord ? `\\b(?:${src})\\b` : src, q.caseSensitive ? "g" : "gi");
    } catch {
      return;
    }
    const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode() as Text | null; t && ranges.length < 9999; t = walk.nextNode() as Text | null) {
      for (const m of t.data.matchAll(re)) {
        if (!m[0]) break;
        const r = document.createRange();
        r.setStart(t, m.index!);
        r.setEnd(t, m.index! + m[0].length);
        ranges.push(r);
      }
    }
  };
  const paint = (): void => {
    if (!CSSH || !Hl) return;
    CSSH.set("me-find", new Hl(...ranges));
    CSSH.set("me-find-current", new Hl(...(ranges[at] ? [ranges[at]!] : [])));
  };
  const show = (): void => {
    paint();
    bar.setCount(ranges.length, at + 1);
    const r = ranges[at];
    if (r) (r.startContainer.parentElement ?? page).scrollIntoView({ block: "center" });
  };
  const step = (d: number): void => {
    if (!ranges.length) return;
    at = (at + d + ranges.length) % ranges.length;
    show();
  };
  const bar = findBarDom(w, {
    query: q,
    set: (nq) => {
      q = nq;
      keep(nq);
      collect();
      at = ranges.length ? 0 : -1;
      show();
    },
    next: () => step(1),
    previous: () => step(-1),
    close: () => api.close(),
  });
  bar.dom.classList.add("me-preview-find");
  const api = {
    open(): void {
      q = query();
      bar.setQuery(q);
      if (!bar.dom.isConnected) page.before(bar.dom);
      collect();
      at = ranges.length ? 0 : -1;
      show();
      bar.field.focus();
      bar.field.select();
    },
    close(): void {
      bar.dom.remove();
      ranges = [];
      paint();
      page.focus();
    },
    /** The page was drawn again: its matches found again. */
    redo(): void {
      if (!bar.dom.isConnected) return;
      collect();
      at = Math.min(Math.max(at, 0), ranges.length - 1);
      show();
    },
  };
  return api;
}
