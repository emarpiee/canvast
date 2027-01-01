/**
 * The interface's words are not text to select (ADR 0214): a drag across a dialog, a menu, a bar or a panel, a double click on a label, or
 * Select all must never paint them as a selection. Only these can be selected, because typing or copying is what they are for:
 *
 *   a text field          an <input> that takes words (not a tick box, a radio, a slider, a colour or a button) and <textarea>
 *   an editor             what is edited in place (contenteditable): the text tool's box, the notes editor, a table's cell in a note
 *   a note's words        a note's preview (`.me-preview`): the person's own words, read and copied as a page is
 *   a file's facts        the Library's facts of an item (`.asset-more dd`): its hash and path, to copy
 *   on purpose            an element marked `data-selectable="<why>"`
 *
 * `SELECTABLE` is that list as one CSS selector: the stylesheet's rule (src/styles.css, after `:where(*) { user-select: none }`) says the same,
 * `npm run check:selectable` (build, CI) refuses any other rule that makes words selectable, and in `#debug` (every test) `selectGuard`
 * reports a selection of other words, and a press on words that could be selected: the E2E harness fails the test that made one, and
 * tests/e2e/selectable.spec.ts goes through every part of the app looking for them.
 */
export const TEXT_INPUT = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="image"]):not([type="hidden"])';
export const SELECTABLE = `${TEXT_INPUT}, textarea, [contenteditable]:not([contenteditable="false"]), .me-preview, .asset-more dd, [data-selectable]`;

/** The element that `node` is in, if its words may be selected (in one of the places above), else null. */
export function selectableRoot(node: Node | null): Element | null {
  const el = node instanceof Element ? node : (node?.parentElement ?? null);
  return el?.closest(SELECTABLE) ?? null;
}

const describe = (el: Element | null): string => {
  if (!el) return "nothing";
  const named = el.closest("[data-testid], [aria-label], [role=dialog], dialog, [role=menu], [class]") ?? el;
  const a = (k: string): string | null => named.getAttribute(k);
  const cls = named.classList.length ? `.${[...named.classList].slice(0, 2).join(".")}` : "";
  const box = el.closest("dialog, [role=dialog], [role=menu], .pop-menu, .pt-panel, .pt-float, .vchip-pop, .colour-pop, [data-testid]");
  const inBox = box && box !== named ? ` in ${box.tagName.toLowerCase()}${box.getAttribute("data-testid") ? `[${box.getAttribute("data-testid")}]` : box.classList.length ? `.${[...box.classList].slice(0, 2).join(".")}` : ""}` : "";
  return `${named.tagName.toLowerCase()}${a("data-testid") ? `[${a("data-testid")}]` : ""}${cls}${a("aria-label") ? ` "${a("aria-label")!.slice(0, 40)}"` : ""}${inBox}`;
};

const userSelect = (el: Element): string => {
  const cs = getComputedStyle(el) as CSSStyleDeclaration & { webkitUserSelect?: string };
  return cs.userSelect || cs.webkitUserSelect || "";
};

/** The words of a selection that are outside the places above (empty: none), each with where it is, at most `max`. */
export function strayWords(sel: Selection | null, max = 5): string[] {
  if (!sel || sel.isCollapsed || !sel.rangeCount) return [];
  const out: string[] = [];
  for (let i = 0; i < sel.rangeCount && out.length < max; i++) {
    const r = sel.getRangeAt(i);
    const top = r.commonAncestorContainer;
    const walk = document.createTreeWalker(top.nodeType === Node.TEXT_NODE ? top.parentNode ?? top : top, NodeFilter.SHOW_TEXT);
    for (let n = walk.currentNode.nodeType === Node.TEXT_NODE ? walk.currentNode : walk.nextNode(); n && out.length < max; n = walk.nextNode()) {
      if (!r.intersectsNode(n)) continue;
      const t = n as Text;
      const from = t === r.startContainer ? r.startOffset : 0;
      const to = t === r.endContainer ? r.endOffset : t.data.length;
      const words = t.data.slice(from, to).trim();
      if (!words || selectableRoot(t)) continue;
      const p = t.parentElement;
      if (!p || p.closest("script, style, template, [hidden]")) continue;
      if (userSelect(p) === "none") continue; // (in the range, as Select all's is, but not selected: the browser leaves it out)
      out.push(`"${words.slice(0, 40)}" (${describe(p)})`);
    }
  }
  return out;
}

/** Whether the words of `el` could be selected by a drag or a double click although they are not in a place above: why, or "". */
export function selectableByMistake(el: Element | null): string {
  if (!el || selectableRoot(el)) return "";
  if (el.closest("canvas, svg, img, video, script, style, [hidden]")) return "";
  const v = userSelect(el);
  return v && v !== "none" ? `user-select is ${v} on ${describe(el)}` : "";
}

let on = false;
const found: string[] = [];
const report = (what: string): void => {
  if (found.includes(what)) return;
  if (found.length < 100) found.push(what);
  console.error(`Interface text can be selected (ADR 0214): ${what}`);
};

/**
 * In `#debug` (the tests): every selection of words outside the places above is reported, and so is a press on an element whose words could
 * be selected (its user-select is not none). `found()` lists them; the E2E harness fails the test that made one.
 */
export const selectGuard = {
  enable(): void {
    if (on || typeof document === "undefined") return;
    on = true;
    let queued = false;
    // view-state: (only checked, for the reports: a selection changes nothing of the person's)
    document.addEventListener("selectionchange", () => {
      if (queued) return;
      queued = true;
      // (once the selection stops changing this frame: a drag changes it at every move)
      requestAnimationFrame(() => {
        queued = false;
        for (const w of strayWords(getSelection(), 3)) report(`selected ${w}`);
      });
    });
    // view-state: (only checked, for the reports)
    window.addEventListener("pointerdown", (e) => {
      if (!e.isTrusted) return;
      const t = e.target instanceof Element ? e.target : null;
      // (the words under the pointer, where it pressed: a label's words, not only the label)
      const under = typeof document.elementFromPoint === "function" ? document.elementFromPoint(e.clientX, e.clientY) : null;
      for (const el of new Set([t, under])) {
        if (!el || (!(el.textContent ?? "").trim() && !(el instanceof HTMLInputElement))) continue; // (words, or a tick box or radio a drag could start from)
        const why = selectableByMistake(el);
        if (why) report(`pressed where words could be selected: ${why}`);
      }
    }, { capture: true });
  },
  found(): string[] {
    return [...found];
  },
  clear(): void {
    found.length = 0;
  },
};
