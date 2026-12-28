/**
 * Draw a part of the interface again from its markup without losing the person's place: nothing happens when the markup did not
 * change; otherwise the content is replaced while the scroll positions around it and the focused field (its text selection) are kept.
 * Any panel drawn again on updates (a status that changes while it is open) goes through this, so the page never jumps to the top or
 * loses what is being typed or pressed.
 */
const last = new WeakMap<Element, string>();

/** Whether a focused element can be found again after the redraw: its id, its test id, or its data-* attributes. */
function keyOf(el: Element): string | null {
  if (el.id) return `#${CSS.escape(el.id)}`;
  const attrs = [...el.attributes].filter((a) => a.name.startsWith("data-")).map((a) => `[${a.name}="${CSS.escape(a.value)}"]`);
  return attrs.length ? `${el.tagName.toLowerCase()}${attrs.join("")}` : null;
}

export function redraw(host: Element, html: string): void {
  if (last.get(host) === html && host.firstChild) return;
  last.set(host, html);
  keepPlace(host, () => void (host.innerHTML = html));
}

/**
 * `draw` (which makes `host`'s content again), with the scroll positions around it and the focused field kept: found again by its id or
 * its data-* attributes, focused, its cursor and selection where they were. A panel made again while its search is typed in goes through
 * this (or `redraw`), so a key typed in the middle of the words stays there.
 */
export function keepPlace(host: Element, draw: () => void): void {
  // (every scrolling element around it, the page's included)
  const scrolled: Array<[Element, number, number]> = [];
  for (let el: Element | null = host; el; el = el.parentElement) if (el.scrollTop || el.scrollLeft) scrolled.push([el, el.scrollTop, el.scrollLeft]);
  const focused = document.activeElement && host.contains(document.activeElement) ? document.activeElement : null;
  const key = focused ? keyOf(focused) : null;
  const sel: [number | null, number | null] | null = focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement ? [focused.selectionStart, focused.selectionEnd] : null;
  draw();
  for (const [el, top, left] of scrolled) {
    el.scrollTop = top;
    el.scrollLeft = left;
  }
  if (key) {
    const again = host.querySelector<HTMLElement>(key);
    again?.focus({ preventScroll: true });
    if (sel && sel[0] !== null && (again instanceof HTMLInputElement || again instanceof HTMLTextAreaElement)) {
      try {
        again.setSelectionRange(sel[0], sel[1] ?? sel[0]);
      } catch {
        /* (a field with no cursor of its own) */
      }
    }
  }
}

/** `fn`, at once; while `many()` (thousands selected, each looked at), once on the next frame however often it is asked for. */
export function calmly(fn: () => void, many: () => boolean): () => void {
  let due = false;
  return () => {
    if (!many()) return fn();
    if (due) return;
    due = true;
    requestAnimationFrame(() => ((due = false), fn()));
  };
}
/** Past this many selected, a bar follows a change on the next frame. */
export const MANY_SELECTED = 1000;

/**
 * Draw a part again by changing only what differs from its new markup, in place: what did not change is the same element after, so it
 * keeps its scroll, its focus, its hover and what is bound to it, and nothing is laid out again but what changed (a kanban with one card
 * moved changes two cards, never every column). Elements are matched by their place. The scroll cue's marks (`data-scroll*`, ui/bar.ts)
 * are the cue's own and stay.
 */
export function morph(host: Element, html: string): void {
  const t = document.createElement("template");
  t.innerHTML = html;
  morphChildren(host, t.content);
}
function morphChildren(into: Node, from: Node): void {
  const have = [...into.childNodes];
  const want = [...from.childNodes];
  want.forEach((y, i) => {
    const x = have[i];
    if (x) morphNode(x, y);
    else into.appendChild(y);
  });
  for (const x of have.slice(want.length)) x.remove();
}
function morphNode(x: Node, y: Node): void {
  if (x.isEqualNode(y)) return;
  if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) return void (x as ChildNode).replaceWith(y);
  if (!(x instanceof Element)) return void (x.nodeValue = y.nodeValue);
  const e = y as Element;
  for (const a of [...x.attributes]) if (!e.hasAttribute(a.name) && !a.name.startsWith("data-scroll")) x.removeAttribute(a.name);
  for (const a of [...e.attributes]) if (x.getAttribute(a.name) !== a.value) x.setAttribute(a.name, a.value);
  // (a box's ticked state is its own once clicked: the markup's is set on it)
  if (x instanceof HTMLInputElement && x.checked !== (e as HTMLInputElement).checked) x.checked = (e as HTMLInputElement).checked;
  morphChildren(x, y);
}
