/**
 * Whether keys pressed on this element write words into it: a text field, a list, an editable text. A checkbox, a radio, a slider,
 * a colour or a button does not, so the view's own keys (Undo, Delete, Ctrl+A) still work after a click on one.
 */
export function typingIn(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el?.tagName && (el.isContentEditable || /^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === "INPUT" && !/^(range|checkbox|radio|button|color|submit|reset)$/.test((el as HTMLInputElement).type)));
}
