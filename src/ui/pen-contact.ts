/**
 * A pen is pressed with its tip from its press to its lift, whatever it says meanwhile (installed once at start, for the whole app and the
 * painting alike). Some systems pass a pen's tip on as its eraser button (button 5, buttons 32), which nothing that waits for the main
 * button takes: a press did nothing and a drag never started (painting, the colour picker, sliders, a panel's or tab's edge). Others pass a
 * pressed pen on as hovering (no button, no pressure), and the browser then does not hold it. Between a pen's press and its lift its press,
 * moves and lift are sent again as the tip's: the main button, a pressure of 0.5 when it says none (as a pen without pressure has while
 * pressed), and to what holds it (what took it with `setPointerCapture`, else what it pressed). A pen that says it is pressed with its tip
 * and is held as it should be is left as it is.
 */
const ERASER_BUTTON = 5, ERASER_BUTTONS = 32;
type Held = { id: number; pressed: Element; holder: Element | null };

let held: Held | null = null;
const sent = new WeakSet<Event>();

function again(e: PointerEvent, to: Element): void {
  const init: PointerEventInit = {
    pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, width: e.width, height: e.height,
    pressure: e.type === "pointerup" || e.type === "pointercancel" ? 0 : e.pressure > 0 ? e.pressure : 0.5,
    tangentialPressure: e.tangentialPressure, tiltX: e.tiltX, tiltY: e.tiltY, twist: e.twist,
    button: e.button === ERASER_BUTTON ? 0 : e.button,
    buttons: e.type === "pointerup" || e.type === "pointercancel" ? e.buttons & ~ERASER_BUTTONS : (e.buttons & ~ERASER_BUTTONS) | 1,
    clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY,
    ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
    bubbles: true, cancelable: e.cancelable, composed: true,
  };
  const ev = new PointerEvent(e.type, init);
  // (the points the pen sent between two frames go with it: without them a quick stroke is drawn as straight lines between frames)
  if (typeof e.getCoalescedEvents === "function") Object.defineProperty(ev, "getCoalescedEvents", { value: () => e.getCoalescedEvents() });
  if (typeof e.getPredictedEvents === "function") Object.defineProperty(ev, "getPredictedEvents", { value: () => e.getPredictedEvents() });
  sent.add(ev);
  // (what is asked not to happen, a text selection or a scroll, is not done for the press as it came either)
  if (!to.dispatchEvent(ev) && e.cancelable) e.preventDefault();
}

export function installPenContact(): void {
  if (typeof window === "undefined" || typeof Element === "undefined") return;
  // (what takes the pen while it is pressed is where its moves go, held by the browser or not)
  const take = Element.prototype.setPointerCapture, give = Element.prototype.releasePointerCapture, has = Element.prototype.hasPointerCapture;
  Element.prototype.setPointerCapture = function (this: Element, id: number): void {
    if (held?.id === id) held.holder = this;
    try {
      take.call(this, id);
    } catch (err) {
      if (held?.id !== id) throw err;
    }
  };
  Element.prototype.releasePointerCapture = function (this: Element, id: number): void {
    if (held?.id === id && held.holder === this) held.holder = null;
    try {
      give.call(this, id);
    } catch (err) {
      if (held?.id !== id) throw err;
    }
  };
  Element.prototype.hasPointerCapture = function (this: Element, id: number): boolean {
    return has.call(this, id) || (held?.id === id && held.holder === this);
  };
  // view-state: (a pen pressed: it is followed until it is lifted; a press with the eraser button is sent again as the tip's)
  window.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "pen" || sent.has(e) || !(e.target instanceof Element)) return;
    held = { id: e.pointerId, pressed: e.target, holder: null };
    if (e.button !== ERASER_BUTTON && !(e.buttons & ERASER_BUTTONS)) return;
    e.stopImmediatePropagation();
    again(e, e.target);
  }, true);
  const follow = (e: PointerEvent): void => {
    const h = held;
    if (!h || sent.has(e) || e.pointerId !== h.id) return;
    const end = e.type === "pointerup" || e.type === "pointercancel";
    if (end) held = null;
    const to = h.holder?.isConnected ? h.holder : h.pressed.isConnected ? h.pressed : null;
    const whereItShould = to === null || e.target === to || (h.holder ? has.call(h.holder, e.pointerId) : !(e.target instanceof Element) || h.pressed.contains(e.target));
    const pressedAsItShould = end ? e.button !== ERASER_BUTTON : (e.buttons & 1) !== 0 && !(e.buttons & ERASER_BUTTONS);
    if (!to || (whereItShould && pressedAsItShould)) return;
    e.stopImmediatePropagation();
    again(e, whereItShould ? (e.target as Element) : to);
  };
  // view-state: (a pressed pen's moves and lift sent again as pressed, to what holds it)
  window.addEventListener("pointermove", follow, true);
  // view-state: (a pressed pen's lift sent to what holds it)
  window.addEventListener("pointerup", follow, true);
  // view-state: (a pressed pen's cancel sent to what holds it)
  window.addEventListener("pointercancel", follow, true);
  // view-state: (a pen that leaves the window while pressed is let go there: a lift outside it is never heard, and its hover coming back must not drag)
  document.documentElement.addEventListener("pointerleave", (e) => {
    const h = held;
    if (!h || e.pointerId !== h.id) return;
    held = null;
    const to = h.holder?.isConnected ? h.holder : h.pressed.isConnected ? h.pressed : null;
    if (!to || (h.holder && has.call(h.holder, e.pointerId))) return;
    const up = new PointerEvent("pointerup", { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, button: 0, buttons: 0, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, bubbles: true, composed: true });
    sent.add(up);
    to.dispatchEvent(up);
  });
}
