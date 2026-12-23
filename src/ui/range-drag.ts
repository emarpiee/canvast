/**
 * Sliders held with a pen or a finger follow it outside the slider until it is lifted, as they do with a mouse (the browser lets a pen's
 * drag go once it leaves the slider). Every slider of the app, the colour picker's too: installed once at start, by events. The slider
 * is changed as a person would change it (its input events while dragged, and its change event when let go), so its own command runs.
 */
const valueAt = (r: HTMLInputElement, clientX: number, clientY: number): string => {
  const b = r.getBoundingClientRect(), upright = b.height > b.width * 1.5;
  const thumb = Math.min(b.width, b.height);
  const k = upright ? 1 - (clientY - b.top - thumb / 2) / Math.max(1, b.height - thumb) : (clientX - b.left - thumb / 2) / Math.max(1, b.width - thumb);
  const min = Number(r.min || 0), max = Number(r.max || 100), step = r.step === "any" ? 0 : Number(r.step || 1);
  let v = min + Math.max(0, Math.min(1, k)) * (max - min);
  if (step > 0) v = min + Math.round((v - min) / step) * step;
  return String(Math.max(min, Math.min(max, v)));
};

export function installRangeDrag(): void {
  // view-state: (a slider held with a pen or a finger: its value follows the pointer; the slider's own input and change events run its command)
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || e.button !== 0) return;
    const r = (e.target as Element | null)?.closest?.<HTMLInputElement>("input[type=range]");
    if (!r || r.disabled) return;
    e.preventDefault();
    r.focus({ preventScroll: true });
    r.setPointerCapture(e.pointerId);
    const set = (x: number, y: number): void => {
      const v = valueAt(r, x, y);
      if (v === r.value) return;
      r.value = v;
      r.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const start = r.value;
    set(e.clientX, e.clientY);
    const move = (m: PointerEvent): void => {
      if (m.pointerId === e.pointerId) set(m.clientX, m.clientY);
    };
    const end = (u: PointerEvent): void => {
      if (u.pointerId !== e.pointerId) return;
      r.removeEventListener("pointermove", move);
      r.removeEventListener("pointerup", end);
      r.removeEventListener("pointercancel", end);
      if (r.value !== start) r.dispatchEvent(new Event("change", { bubbles: true }));
    };
    r.addEventListener("pointermove", move);
    // view-state: (lifted: the slider's change event)
    r.addEventListener("pointerup", end);
    // view-state: (lifted: the slider's change event)
    r.addEventListener("pointercancel", end);
  }, true);
}
