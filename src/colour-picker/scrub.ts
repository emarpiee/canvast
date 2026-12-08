/**
 * Drag a number field left or right to change it (the quick way to a value, as in a design tool): every `<input type="number">` that has a
 * `<label>` (wrapped or by `for`) inside `root` becomes draggable. The field gets `input` events while dragging and one `change` on release (so one
 * undo step). A press on the field that does not move goes into it (to type); a press on its name is only a label click, which focuses the field.
 * Shift snaps the value to round steps worked out from the range (`niceStep`: 100 has steps of 5, 255 of 10), so a round number is easy to land on;
 * a field with no range, or a long one (over 1000), moves ten times faster instead.
 * `units`: text fields (matched by this selector, no label needed) whose value is a number with a unit ("16px", "50%") scrub the same way,
 * keeping the unit and never going below 0 (another program's fields, which are text to take a unit).
 */
/** A round step (1, 2 or 5 times a power of ten) that divides `span` into about twenty: 100 gives 5, 255 gives 10, 5 gives 0.2. */
export function niceStep(span: number): number {
  const target = span / 20;
  const pow = 10 ** Math.floor(Math.log10(target));
  const m = target / pow;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * pow;
}

/** Whether a number is being scrubbed now: a bar or popover holding the field keeps its place until the press is let go (it moves after). */
export const scrubbing = (): boolean => "scrubbing" in document.documentElement.dataset;

/**
 * A scrubbed value that never skips: each frame it moves one step toward where the pointer says, so a fast swipe counts through every
 * value (it catches up a moment after the pointer stops) instead of jumping. `jump` goes straight there (Shift's round steps). `stop`
 * ends it and gives the value last shown, which is what the press is let go on.
 */
export function stepper(show: (v: number) => void): { to(start: number, target: number, step: number, jump?: boolean): void; stop(): number; finish(done: (v: number) => void): void } {
  let cur = NaN, target = NaN, st = 1, raf = 0;
  let then: ((v: number) => void) | null = null;
  const end = (): void => {
    const f = then, v = cur;
    then = null;
    cur = target = NaN;
    if (f) { if (finishing === flush) finishing = null; f(v); }
  };
  // (another press while one is still counting: that one lands at once, so the two never write the same field)
  const flush = (): void => {
    cancelAnimationFrame(raf);
    raf = 0;
    if (!Number.isNaN(cur) && cur !== target) show((cur = target));
    end();
  };
  const tick = (): void => {
    raf = 0;
    if (Number.isNaN(cur)) return;
    if (cur === target) return void (then && end());
    const next = target > cur ? Math.min(target, cur + st) : Math.max(target, cur - st);
    cur = Math.abs(next - target) < st * 1e-6 ? target : next; // (no float crumbs: 40.98 + 1 + 1 … lands on the target exactly)
    show(cur);
    if (cur !== target) raf = requestAnimationFrame(tick);
    else if (then) end();
  };
  return {
    to(start, t, step, jump = false) {
      if (Number.isNaN(cur)) cur = start;
      target = t;
      st = step > 0 ? step : 1;
      if (jump) { cancelAnimationFrame(raf); raf = 0; if (cur !== t) show((cur = t)); return; }
      if (!raf) tick(); // (the first step at once, the rest one a frame)
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      then = null;
      const v = cur;
      cur = target = NaN;
      return v;
    },
    /** Let go: it counts on to the pointer's value, then `done` (the one change, the undo step). */
    finish(done) {
      finishing?.();
      then = done;
      if (Number.isNaN(cur) || cur === target) return end();
      finishing = flush;
      if (!raf) tick();
    },
  };
}
let finishing: (() => void) | null = null;
/** A scrub still counting after its release lands at once (a new press, typing in a field). */
export const finishScrub = (): void => finishing?.();

export function scrubNumbers(root: HTMLElement, hint = "Drag the field left or right to change it", opts: { units?: string } = {}): void {
  let drag: { label: HTMLElement; input: HTMLInputElement; start: number; unit: string; x: number; moved: boolean; id: number; native?: boolean; steps?: ReturnType<typeof stepper>; places?: number } | null = null;
  const numberOf = (label: HTMLElement): HTMLInputElement | null => {
    const c = (label as HTMLLabelElement).control; // the wrapped field, or the one `for` names
    return c instanceof HTMLInputElement && c.type === "number" ? c : null;
  };
  root.dataset["scrubRoot"] = "";
  // (a `for` label finds its field only once the root is in the page, so labels are also marked when first touched)
  const mark = (l: HTMLElement | null): HTMLElement | null => {
    if (!l || l.dataset["scrub"] !== undefined || l.closest("[data-scrub-root]") !== root || !numberOf(l)) return null;
    l.dataset["scrubbable"] = "";
    numberOf(l)!.dataset["scrubInput"] = ""; // (the field scrubs too, wherever its label is: wrapped or `for`)
    const field = numberOf(l)!;
    if (!field.title) field.title = hint;
    return l;
  };
  for (const l of root.querySelectorAll<HTMLElement>("label")) mark(l);
  root.addEventListener("pointerover", (e) => {
    const t = e.target as HTMLElement;
    mark(t instanceof HTMLInputElement ? (t.labels?.[0] ?? t.closest<HTMLElement>("label")) : t.closest<HTMLElement>("label"));
  });
  const step = (i: HTMLInputElement): number => {
    const s = Number(i.step);
    return Number.isFinite(s) && s > 0 ? s : 0; // "any": decided from the range
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  root.addEventListener("pointerdown", (e) => {
    finishScrub();
    const t = e.target as HTMLElement;
    if (opts.units && t instanceof HTMLInputElement && t.matches(opts.units)) {
      const m = /^\s*(\d*\.?\d+)\s*([a-z%]*)\s*$/i.exec(t.value);
      if (!m || e.button !== 0 || t.disabled || t.readOnly || document.activeElement === t) return; // (no number yet, or being typed in)
      if (!t.title) t.title = hint;
      // (the press is let through: the other program's own press keeps what it needs, e.g. the words chosen in an editor while a size is typed)
      drag = { label: t, input: t, start: Number(m[1]), unit: m[2]!, x: e.clientX, moved: false, id: e.pointerId, native: true };
      t.setPointerCapture(e.pointerId);
      return;
    }
    // Only the field scrubs (a press on its name is just a label: it focuses the field).
    if (!(t instanceof HTMLInputElement)) return; // (the field scrubs, under a finger too; its name is only a label, so a bar that scrolls sideways scrolls from it)
    const own = t.labels?.[0] ?? t.closest<HTMLElement>("label");
    const label = mark(own) ?? (own?.matches("label[data-scrubbable]") ? own : null);
    if (!label || e.button !== 0 || label.closest("[data-scrub-root]") !== root) return; // (a nested root handles its own)
    const input = numberOf(label)!;
    if (input.disabled || input.readOnly) return;
    // The field itself scrubs too, until it is being typed in: a press that does not move goes into it (see `end`).
    if (t.tagName === "INPUT" && document.activeElement === input) return;
    drag = { label, input, start: parseFloat(input.value) || 0, unit: "", x: e.clientX, moved: false, id: e.pointerId };
    label.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  root.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 3) return;
    drag.moved = true;
    document.documentElement.dataset["scrubbing"] = ""; // (what floats stays where it is until the press is let go: SCRUBBING)
    const i = drag.input;
    const min = i.min === "" ? (drag.unit || i.type === "text" ? 0 : -Infinity) : Number(i.min);
    const max = i.max === "" ? Infinity : Number(i.max);
    let st = step(i);
    const world = Number(i.dataset["scrubStep"]); // (a value in world units: one dragged pixel moves it by what a screen pixel is, at any depth)
    const perScreenPx = !st && world > 0 && Number.isFinite(world);
    if (perScreenPx) st = world;
    const span = max - min;
    // a short range (a count) moves a step every 8 px, a long one every 2 px; "any" is a hundredth of the range, or 1
    // ("any": a hundredth of a short range (0 to 1: 0.01), never more than 1, so a long range (a size up to 2000) does not jump by tens)
    if (!st) st = Number.isFinite(span) ? Math.min(1, span / 100) : 1;
    const perPx = perScreenPx ? 1 : span / st <= 60 ? 1 / 8 : 1 / 2;
    // Shift, with a range: the value snaps to the round steps of the range; without one it moves ten times faster
    const snap = e.shiftKey && !perScreenPx && Number.isFinite(span) && span <= 1000 ? niceStep(span) : 0; // (a long range: ten times faster instead, not steps of a hundred)
    let v = drag.start + Math.round(dx * perPx * (e.shiftKey && !snap ? 10 : 1)) * st;
    if (snap) v = Math.round(v / snap) * snap;
    v = Math.min(max, Math.max(min, v));
    const decimals = snap ? (String(Number(snap.toPrecision(6))).split(".")[1] ?? "").length : perScreenPx ? Math.max(0, Math.ceil(-Math.log10(st)) + 2) : (String(st).split(".")[1] ?? "").length;
    const places = Math.min(decimals + (step(i) ? 0 : perScreenPx ? 0 : 2), perScreenPx ? 20 : 6);
    const d = drag;
    d.steps ??= stepper((x) => {
      const text = String(Number(x.toFixed(d.places ?? 6))) + d.unit;
      if (text === d.input.value) return;
      d.input.value = text;
      d.input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    d.places = places;
    // (one step a frame toward the pointer's value, never skipping one; Shift's round steps jump, as they are meant to)
    // (a value per screen pixel is continuous, and Shift is the fast scrub: those go straight to the pointer's value)
    d.steps.to(d.start, v, snap || st, !!snap || e.shiftKey || perScreenPx);
  });
  const end = (e: PointerEvent, cancelled: boolean): void => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    drag = null;
    if (d.label.hasPointerCapture(e.pointerId)) d.label.releasePointerCapture(e.pointerId);
    const done = (): void => {
      delete document.documentElement.dataset["scrubbing"];
      d.input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    if (d.moved && !cancelled && d.steps) return void d.steps.finish(done); // (counts on to where the pointer was, then one change)
    d.steps?.stop();
    delete document.documentElement.dataset["scrubbing"];
    if (!d.moved) {
      if (d.native) return; // (focused by its own press: typed in)
      d.input.focus();
      d.input.select();
      return;
    }
    if (cancelled) d.input.value = String(d.start) + d.unit;
    done();
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  root.addEventListener("pointerup", (e) => end(e, false));
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  root.addEventListener("pointercancel", (e) => end(e, true));
  // the click that ends a drag on a name would focus its field
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  root.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("label[data-scrubbable]") && (e.target as HTMLElement).tagName !== "INPUT") e.preventDefault();
  }, true);
}
