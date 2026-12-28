/**
 * A number field is live by default (ADR 0128): while it is being changed, by typing, by the arrows or by dragging its name or the field,
 * what it sets is shown at once on the canvas (`apply(value, false)`: nothing is stored); when the change is settled (Enter, leaving
 * the field, the end of a drag) it is stored as one undo step (`apply(value, true)`). Every numeric field of the bars and popovers
 * goes through here, so none can forget to be live.
 */
export function liveNumber(input: HTMLInputElement, apply: (value: number, final: boolean) => void, parse: (text: string) => number = Number, /** An emptied field is a value too (NaN, when settled): for a field whose empty means automatic. */ emptyMeansAuto = false): void {
  const read = (): number | null => {
    const t = input.value.trim();
    if (t === "") return null;
    const v = parse(t);
    return Number.isFinite(v) ? v : null;
  };
  // view-state: (a dialog's or chooser's own control: what it gives goes to the command that opened it)
  input.addEventListener("input", () => {
    const v = read();
    if (v !== null) apply(v, false);
  });
  // view-state: (a dialog's or chooser's own control: what it gives goes to the command that opened it)
  input.addEventListener("change", () => {
    const v = read();
    if (v !== null) apply(v, true);
    else if (emptyMeansAuto && input.value.trim() === "") apply(NaN, true);
  });
}

/** The fields a person types in: a number or a line of words. */
const TYPED = "input[type=number], input[type=text], input[type=search], input:not([type]), textarea";
/** The fields whose words were settled (Enter, a step of the arrows let go) and not typed in since. */
const settled = new WeakSet<Element>();
/** What waits for a field to be settled or left, by field. */
const owed = new Map<Element, Set<() => void>>();
let listening = false;
const listen = (): void => {
  if (listening) return;
  listening = true;
  // view-state: (a key typed in a field: it is being typed in again)
  document.addEventListener("input", (e) => void (e.target instanceof Element && settled.delete(e.target)), true);
  const pay = (f: Element): void => {
    const due = owed.get(f);
    owed.delete(f);
    for (const fn of due ?? []) fn();
  };
  // view-state: (a field's value settled, before its own handlers: what they draw again is drawn at once; what waited for it after them)
  document.addEventListener("change", (e) => {
    if (!(e.target instanceof Element) || !e.target.matches(TYPED)) return;
    settled.add(e.target);
    const f = e.target;
    queueMicrotask(() => pay(f));
  }, true);
  // view-state: (a field left: what waited for it, once the focus is where it went)
  document.addEventListener("focusout", (e) => {
    const f = e.target;
    if (f instanceof Element && owed.has(f)) setTimeout(() => pay(f));
  }, true);
};

/**
 * The field being typed in inside `host` (focused, its words not settled yet), or null. What is drawn again from markup waits while
 * one is: made again under the keys, the field loses its cursor and every key goes in at its start (1234 read 4321).
 */
export function typingIn(host: Element): HTMLElement | null {
  listen();
  const at = document.activeElement;
  return at instanceof HTMLElement && host.contains(at) && at.matches(TYPED) && !settled.has(at) ? at : null;
}

/** What `field` holds is about to be replaced (an undo in it): it is not waited for, the rows may be made again at once. */
export function settle(field: Element): void {
  listen();
  settled.add(field);
}

/** `fn` now, or once the field typed in inside `host` is settled or left (once however often it is asked for). */
export function afterTyping(host: Element, fn: () => void): void {
  const f = typingIn(host);
  if (!f) return fn();
  const due = owed.get(f) ?? new Set();
  due.add(fn);
  owed.set(f, due);
}
