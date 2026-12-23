/**
 * The Digital Colors Mixer panel, as the original's: the foreground colour at the left; six columns, each a colour of its own (black,
 * white, red, green, blue and yellow at first) mixed with the foreground by its upright slider, the mix shown on top (pressed, it is the
 * foreground colour); under them a row that mixes two colours of its own (black to white at first) by its slider; and Reset.
 */
import type { PaintingAction } from "./actions";

export const MIXER_START = ["#000000", "#ffffff", "#ff0000", "#00ff00", "#0000ff", "#ffff00"] as const;

export interface MixerState {
  /** The six columns' own colours. */
  colours: string[];
  /** The sliders, 0 to 255: the six columns', then the row's (125 at first, as the original's). */
  values: number[];
  from: string;
  to: string;
}

/** Kept mixer settings as read back (the start's where one is missing or wrong). */
export function cleanMixer(v: unknown): MixerState {
  const s = mixerStart(), o = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof MixerState, unknown>>, hex = (x: unknown): x is string => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x);
  if (Array.isArray(o.colours)) o.colours.slice(0, 6).forEach((c, i) => hex(c) && (s.colours[i] = c.toLowerCase()));
  if (Array.isArray(o.values)) o.values.slice(0, 7).forEach((n, i) => typeof n === "number" && n >= 0 && n <= 255 && (s.values[i] = Math.round(n)));
  if (hex(o.from)) s.from = o.from.toLowerCase();
  if (hex(o.to)) s.to = o.to.toLowerCase();
  return s;
}

export const mixerStart = (): MixerState => ({ colours: [...MIXER_START], values: Array(7).fill(125), from: "#000000", to: "#ffffff" });

const rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/**
 * The original slider's mix: `v` parts of `b` to 255 − `v` of `a`, channel by channel in 8-bit sRGB (both opaque).
 * shortcut: rounded to the nearest; the colour engine's own rounding of a mix is not read, so a channel may differ by 1.
 */
export function mixHex(a: string, b: string, v: number): string {
  const x = rgb(a), y = rgb(b), w = Math.max(0, Math.min(255, Math.trunc(v)));
  return `#${x.map((c, i) => Math.round((c * (255 - w) + y[i]! * w) / 255).toString(16).padStart(2, "0")).join("")}`;
}

/** The colour each mix shows: the six columns (their colour to the foreground), then the row's. */
export const mixesOf = (s: MixerState, fg: string): string[] => [...s.colours.map((c, i) => mixHex(c, fg, s.values[i]!)), mixHex(s.from, s.to, s.values[6]!)];

export interface MixerCtx {
  el: HTMLElement;
  state(): MixerState;
  colour(): string;
  run(a: PaintingAction, o?: Record<string, unknown>): void;
  chooseColour(anchor: HTMLElement, name: string, value: string, pick: (hex: string) => void): void;
}

const NAMES = ["Black", "White", "Red", "Green", "Blue", "Yellow"];

export function createMixer(c: MixerCtx): { draw(): void } {
  c.el.innerHTML = `<div class="pt-mixer" data-mixer>
    <button type="button" class="pt-swatch pt-mixer-current" data-mixer-current aria-label="Foreground colour" title="Foreground colour" disabled></button>
    ${[0, 1, 2, 3, 4, 5].map((i) => `<div class="pt-mixer-col">
      <button type="button" class="pt-swatch" data-mixer-take="${i}" aria-label="Use mix ${i + 1}"></button>
      <input type="range" class="pt-mixer-slider" min="0" max="255" step="1" data-mixer-value="${i}" aria-label="Mix ${i + 1}">
      <button type="button" class="pt-swatch" data-mixer-colour="${i}" aria-label="Colour ${i + 1}"></button>
    </div>`).join("")}
    <div class="pt-mixer-row">
      <button type="button" class="pt-swatch" data-mixer-take="6" aria-label="Use the gradient's mix"></button>
      <button type="button" class="pt-swatch" data-mixer-from aria-label="Gradient start colour"></button>
      <input type="range" min="0" max="255" step="1" data-mixer-value="6" aria-label="Gradient mix">
      <button type="button" class="pt-swatch" data-mixer-to aria-label="Gradient end colour"></button>
    </div>
    <button type="button" class="pt-btn pt-mixer-reset" data-mixer-reset title="Return to default settings">Reset</button>
  </div>`;
  const q = <T extends HTMLElement>(s: string): T => c.el.querySelector<T>(s)!;
  // commands: painting.mixer (a mix pressed: the foreground colour; a slider, a colour, Reset)
  c.el.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!t) return;
    const s = c.state();
    if (t.dataset["mixerTake"] !== undefined) c.run("mixer", { do: "take", index: Number(t.dataset["mixerTake"]) });
    else if (t.dataset["mixerColour"] !== undefined) {
      const i = Number(t.dataset["mixerColour"]);
      c.chooseColour(t, `Colour ${i + 1}`, s.colours[i]!, (hex) => c.run("mixer", { do: "colour", index: i, hex }));
    } else if (t.hasAttribute("data-mixer-from")) c.chooseColour(t, "Gradient start", s.from, (hex) => c.run("mixer", { do: "from", hex }));
    else if (t.hasAttribute("data-mixer-to")) c.chooseColour(t, "Gradient end", s.to, (hex) => c.run("mixer", { do: "to", hex }));
    else if (t.hasAttribute("data-mixer-reset")) c.run("mixer", { do: "reset" });
  });
  // commands: painting.mixer (a slider moved)
  c.el.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset["mixerValue"] !== undefined) c.run("mixer", { do: "value", index: Number(t.dataset["mixerValue"]), value: Number(t.value) });
  });
  const draw = (): void => {
    const s = c.state(), fg = c.colour(), mixes = mixesOf(s, fg);
    q("[data-mixer-current]").style.setProperty("--pt-sw", fg);
    for (let i = 0; i < 7; i++) {
      const take = q(`[data-mixer-take="${i}"]`), slider = q<HTMLInputElement>(`[data-mixer-value="${i}"]`);
      take.style.setProperty("--pt-sw", mixes[i]!);
      take.title = mixes[i]!.toUpperCase();
      if (slider !== document.activeElement) slider.value = String(s.values[i]);
    }
    s.colours.forEach((h, i) => {
      const b = q(`[data-mixer-colour="${i}"]`);
      b.style.setProperty("--pt-sw", h);
      b.title = `${i < NAMES.length && h === MIXER_START[i] ? NAMES[i] : h.toUpperCase()}: press to change`;
    });
    q("[data-mixer-from]").style.setProperty("--pt-sw", s.from);
    q("[data-mixer-to]").style.setProperty("--pt-sw", s.to);
  };
  return { draw };
}
