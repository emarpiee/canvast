/**
 * The picker's stylesheet. Every colour, size and space is a `--cp-*` custom property, so a host themes the picker by setting them on
 * `.cp` (or any ancestor); the defaults below sit in `:where(.cp)` (specificity 0), so any rule of the host's wins. Variables:
 *
 *   --cp-bg --cp-fg --cp-muted --cp-border --cp-field --cp-hover --cp-accent --cp-accent-fg --cp-focus     colours
 *   --cp-check-a --cp-check-b                                                                              the chequer behind transparency
 *   --cp-text --cp-text-sm --cp-font --cp-mono                                                             type
 *   --cp-radius --cp-radius-sm --cp-gap --cp-gap-sm --cp-pad                                               shape and space
 *   --cp-thumb --cp-bar --cp-swatch --cp-field-h --cp-dot --cp-size (the ring, set from the `size` option)          sizes
 *   --cp-side-max --cp-side-min (in a panel, the widest the parts beside the ring grow; the narrowest the parts under it are)
 *
 * Light and dark: the defaults follow `prefers-color-scheme`. To choose one whatever the system says, set `data-cp-theme="light"` or
 * `data-cp-theme="dark"` on the picker, on any ancestor (the page, a panel) or on the `<colour-picker>` tag (the `theme` option and
 * attribute do the same); that also sets `color-scheme`, so the browser's own controls (the layout list, scroll bars) match; so does the dark default.
 */
const LIGHT = `--cp-bg: oklch(1 0 0); --cp-fg: oklch(0.255 0.013 258); --cp-muted: oklch(0.522 0.023 246); --cp-border: oklch(0.255 0.013 258 / 0.18); --cp-field: oklch(0.963 0.003 248); --cp-hover: oklch(0.255 0.013 258 / 0.08); --cp-check-a: oklch(0.883 0.007 248); --cp-check-b: oklch(1 0 0);`;
const DARK = `--cp-bg: oklch(0.246 0.011 254); --cp-fg: oklch(0.936 0.005 258); --cp-muted: oklch(0.714 0.018 248); --cp-border: oklch(0.936 0.005 258 / 0.2); --cp-field: oklch(0.306 0.015 252); --cp-hover: oklch(0.936 0.005 258 / 0.1); --cp-check-a: oklch(0.369 0.016 256); --cp-check-b: oklch(0.291 0.013 253);`;
/** The picker, or what holds it, says which theme (zero specificity, like the defaults: any rule of the host wins). */
const themed = (theme: "light" | "dark"): string => `:where(.cp[data-cp-theme="${theme}"], [data-cp-theme="${theme}"] .cp, :host([data-cp-theme="${theme}"]) .cp)`;
export const PICKER_CSS = `
:where(.cp) {
  ${LIGHT}
  --cp-accent: oklch(0.546 0.215 263); --cp-accent-fg: oklch(1 0 0); --cp-focus: oklch(0.546 0.215 263);
  --cp-text: 13px; --cp-text-sm: 11px; --cp-font: ui-sans-serif, system-ui, sans-serif; --cp-mono: ui-monospace, Menlo, Consolas, monospace;
  --cp-radius: 8px; --cp-radius-sm: 5px; --cp-gap: 10px; --cp-gap-sm: 6px; --cp-pad: 0px;
  --cp-thumb: 16px; --cp-bar: 12px; --cp-swatch: 20px; --cp-side-max: 300px; --cp-side-min: 220px;
}
@media (prefers-color-scheme: dark) {
  :where(.cp) { ${DARK} color-scheme: dark; }
}
${themed("light")} { ${LIGHT} color-scheme: light; }
${themed("dark")} { ${DARK} color-scheme: dark; }
.cp { --cp-check: conic-gradient(var(--cp-check-a) 25%, var(--cp-check-b) 0 50%, var(--cp-check-a) 0 75%, var(--cp-check-b) 0) 0 0 / 8px 8px; display: flex; flex-direction: column; gap: var(--cp-gap); padding: var(--cp-pad); width: calc(var(--cp-size) + var(--cp-pad) * 2); box-sizing: content-box; color: var(--cp-fg); font: var(--cp-text) / 1.3 var(--cp-font); user-select: none; -webkit-user-select: none; }
/* (every part, not only the picker: words in a modal dialog start again at text; its number fields stay selectable below) */
.cp * { user-select: none; -webkit-user-select: none; }
.cp *, .cp *::before, .cp *::after { box-sizing: border-box; }
.cp [hidden] { display: none; }
.cp button, .cp input, .cp select { font: inherit; color: inherit; }
.cp :focus-visible { outline: 2px solid var(--cp-focus); outline-offset: 1px; }

/* fit (a picker filling a panel): as wide as the box, the ring in the middle; beside: the ring at the left, the other parts at its right
   (each in a row of its own, the last row taking what the ring is taller by) */
.cp[data-fit] { width: auto; box-sizing: border-box; }
.cp[data-fit] > :is(.cp-wheel, .cp-disc) { align-self: center; }
/* (beside: its bar across the top; under it the ring, and the other parts in a column at its right, as wide as they need up to a cap:
   never fields stretched across a wide panel) */
.cp[data-flow="row"] { display: grid; grid-template-columns: max-content minmax(0, var(--cp-side-max)); justify-content: start; grid-template-rows: repeat(24, max-content) 1fr; column-gap: var(--cp-gap); row-gap: 0; align-items: start; }
.cp[data-flow="row"] > * { grid-column: 2; margin-bottom: var(--cp-gap); }
.cp[data-flow="row"] > :is(.cp-bar, .cp-settings) { grid-column: 1 / -1; }
.cp[data-flow="row"] > :is(.cp-wheel, .cp-disc, .cp-plane) { grid-column: 1; grid-row: 2 / -1; margin-bottom: 0; align-self: start; }
.cp[data-flow="row"]:not(:has(> :is(.cp-bar, .cp-settings):not([hidden]))) > :is(.cp-wheel, .cp-disc, .cp-plane) { grid-row: 1 / -1; } /* (with its bar out of it (a panel's own row) the ring starts at the top: else it stood under the first part beside it, lower than the room it was sized for) */
/* (under each other: the ring and the parts under it in one column in the middle, the parts as wide as the ring (never narrower than their
   numbers need): no empty block beside the ring, no empty strips beside the parts) */
.cp[data-fit][data-flow="column"] > :is(.cp-wheel, .cp-disc, .cp-plane) { align-self: center; }
.cp[data-fit][data-flow="column"] > :not(.cp-wheel, .cp-disc, .cp-plane, .cp-bar, .cp-settings) { align-self: center; width: min(100%, max(var(--cp-size), var(--cp-side-min))); }
/* (in a panel: the bar's lists as wide as their names need, its tools at its right end) */
.cp[data-fit] :is(.cp-model, .cp-view) { flex: none; }
.cp[data-fit] .cp-tools { margin-inline-start: auto; }
/* (in a panel, a list of colours is one row that scrolls sideways: it never takes rows of the panel's height) */
.cp[data-fit] .cp-swatches { flex-wrap: nowrap; max-height: none; overflow-x: auto; overflow-y: hidden; }
.cp[data-fit] .cp-swatch { flex: none; }
/* (in a narrow panel nothing is cut: the colour code keeps room for its seven signs, going to a line of its own; the three numbers go to two
   lines before a number is cut) */
.cp[data-fit] .cp-hex { flex-basis: 7.5em; }
.cp[data-fit] .cp-nums { grid-template-columns: repeat(auto-fit, minmax(5em, 1fr)); }
.cp-bar { display: flex; flex-direction: column; gap: var(--cp-gap-sm); }
.cp-row { display: flex; gap: var(--cp-gap-sm); }
.cp-seg { display: flex; padding: 2px; gap: 2px; background: var(--cp-field); border-radius: var(--cp-radius); }
.cp-seg button { flex: 1; border: 0; background: transparent; padding: 3px var(--cp-gap-sm); border-radius: var(--cp-radius-sm); font-size: var(--cp-text-sm); cursor: pointer; color: var(--cp-muted); }
.cp-seg button:hover { background: var(--cp-hover); color: var(--cp-fg); }
.cp-seg button[aria-checked="true"] { background: var(--cp-accent); color: var(--cp-accent-fg); }
.cp-select { min-width: 0; min-height: var(--cp-field-h, 0px); padding: 3px var(--cp-gap-sm); background: var(--cp-field); border: 1px solid transparent; border-radius: var(--cp-radius-sm); font-size: var(--cp-text-sm); cursor: pointer; }
.cp-select:hover { background: var(--cp-hover); }
.cp-view { flex: 3 1 8em; }
.cp-model { flex: 1 1 5.5em; }
.cp-bar-row { flex-wrap: wrap; }
/* (the lists placed outside the picker by its bar option: as wide as their names, side by side) */
.cp-bar-out { display: flex; gap: var(--cp-gap-sm); flex-wrap: wrap; align-items: center; }
.cp-bar-out :is(.cp-model, .cp-view) { flex: none; }
.cp-tools { display: flex; gap: var(--cp-gap-sm); flex: none; }
.cp-tools [hidden] { display: none; } /* (also where the host put them, outside the picker) */
.cp-tool { flex: none; display: grid; place-items: center; width: 28px; min-height: var(--cp-field-h, 0px); padding: 0; background: var(--cp-field); border: 0; border-radius: var(--cp-radius-sm); cursor: pointer; color: var(--cp-muted); }
.cp-tool:hover { background: var(--cp-hover); color: var(--cp-fg); }

.cp-wheel { position: relative; width: var(--cp-size); height: var(--cp-size); touch-action: none; cursor: crosshair; }
.cp[data-view="plane"] .cp-wheel, .cp[data-view="sliders"] .cp-wheel, .cp[data-view="circle"] .cp-wheel { display: none; }
.cp-tri, .cp-wheel [data-tri-thumb] { display: none; }
.cp[data-view="triangle"] :is(.cp-box, .cp-area, [data-area-thumb]) { display: none; }
.cp[data-view="triangle"] :is(.cp-tri, [data-tri-thumb]) { display: block; }
.cp-tri { position: absolute; }
.cp-disc { display: none; position: relative; width: var(--cp-size); height: var(--cp-size); touch-action: none; cursor: crosshair; }
.cp[data-view="circle"] .cp-disc { display: block; }
.cp-disc-box { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 50%; }
.cp-disc-limit { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.cp-disc-limit[hidden] { display: none; }
.cp-ring { position: absolute; inset: 0; border-radius: 50%; -webkit-mask: radial-gradient(circle farthest-side, transparent 79%, #000 80%); mask: radial-gradient(circle farthest-side, transparent 79%, #000 80%); }
/* Where the shape turns: a quiet circle just inside the ring (the band between it and the shape); its short tip shows there only. */
.cp-turn-zone { position: absolute; inset: 11%; border-radius: 50%; box-shadow: inset 0 0 0 1px var(--cp-border); }
.cp-turn-zone:hover { box-shadow: inset 0 0 0 1px var(--cp-muted); }
.cp-box { position: absolute; border-radius: var(--cp-radius-sm); box-shadow: 0 0 0 1px var(--cp-border); }
.cp-area { position: absolute; border-radius: var(--cp-radius-sm); pointer-events: none; }
.cp-hue { position: absolute; inset: 0; border-radius: 50%; pointer-events: none; }
.cp-thumb { position: absolute; left: 0; top: 0; width: var(--cp-thumb); height: var(--cp-thumb); margin: calc(var(--cp-thumb) / -2) 0 0 calc(var(--cp-thumb) / -2); border-radius: var(--cp-dot, 50%); border: 2px solid var(--cp-accent-fg); box-shadow: 0 0 0 1px var(--cp-fg), 0 1px 3px var(--cp-border); pointer-events: none; will-change: transform; }

.cp-plane { display: none; position: relative; width: var(--cp-size); touch-action: none; cursor: crosshair; }
.cp[data-view="plane"] .cp-plane { display: block; }
.cp-plane-box { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: var(--cp-radius); box-shadow: 0 0 0 1px var(--cp-border); }
.cp-plane .cp-area { inset: 0; border-radius: var(--cp-radius); }

.cp-fields { display: grid; gap: var(--cp-gap-sm); }
.cp:is([data-view="wheel"], [data-view="triangle"]) .cp-fields { display: none; }
/* (the square and the disc set two channels; their slider the third, data-axis; its number is in the row of numbers) */
.cp:is([data-view="circle"], [data-view="plane"])[data-axis="0"] .cp-field:is([data-row="1"], [data-row="2"]),
.cp:is([data-view="circle"], [data-view="plane"])[data-axis="1"] .cp-field:is([data-row="0"], [data-row="2"]),
.cp:is([data-view="circle"], [data-view="plane"])[data-axis="2"] .cp-field:is([data-row="0"], [data-row="1"]),
.cp:is([data-view="circle"], [data-view="plane"]) .cp-field[data-row] .cp-num { display: none; }
.cp:is([data-view="circle"], [data-view="plane"]) .cp-field[data-row] { grid-template-columns: 1.4em 1fr; }
.cp-field { display: grid; grid-template-columns: 1.4em 1fr 4.2em; align-items: center; gap: var(--cp-gap-sm); }
.cp-field label { color: var(--cp-muted); font-size: var(--cp-text-sm); text-align: center; }
.cp-alpha { display: none; }
.cp[data-alpha="true"] .cp-alpha { display: grid; }
.cp-nums { display: none; grid-template-columns: repeat(3, 1fr); gap: var(--cp-gap-sm); }
.cp:is([data-view="wheel"], [data-view="triangle"], [data-view="circle"], [data-view="plane"]) .cp-nums { display: grid; }
/* Sliders (the switch beside the layout): the three channels' sliders under any shape, each with its number (the row of numbers goes) */
.cp[data-sliders] .cp-fields { display: grid; }
.cp[data-sliders][data-view] .cp-field[data-row] { display: grid; grid-template-columns: 1.4em 1fr 4.2em; }
.cp[data-sliders][data-view] .cp-field[data-row] .cp-num { display: block; }
.cp[data-sliders] .cp-nums { display: none; }
.cp[data-view="sliders"] [data-sliders-toggle] { display: none; }
.cp-tool:is([aria-pressed="true"], [aria-expanded="true"]) { background: var(--cp-accent); color: var(--cp-accent-fg); }
/* the settings, under the bar: a name at the left, its control at the right edge, one row each */
.cp-settings { display: grid; gap: var(--cp-gap-sm); padding: var(--cp-gap-sm); background: var(--cp-field); border-radius: var(--cp-radius-sm); }
.cp-settings[hidden] { display: none; }
.cp-set-head { margin: 0; font-size: var(--cp-text-sm); font-weight: 600; color: var(--cp-muted); text-transform: uppercase; letter-spacing: 0.04em; }
.cp-opt-row { display: flex; align-items: center; justify-content: space-between; gap: var(--cp-gap-sm); font-size: var(--cp-text-sm); }
.cp-opt-row.cp-field { display: grid; grid-template-columns: max-content 1fr 4.2em; }
.cp-set-name { color: var(--cp-fg); }
.cp .cp-opt-row > .cp-num { width: 4.2em; }
.cp[data-show-settings] > :not(.cp-bar, .cp-settings) { display: none; }
/* Set upright: in the wheel's free corner, only while something is turned */
.cp-turn-reset { position: absolute; left: 0; top: 0; z-index: 1; display: inline-flex; align-items: center; justify-content: center; width: calc(var(--cp-thumb) + 8px); height: calc(var(--cp-thumb) + 8px); padding: 0; color: var(--cp-fg); background: var(--cp-field); border: 0; border-radius: var(--cp-radius-sm); cursor: pointer; }
.cp-turn-reset:hover { background: var(--cp-hover); }
.cp-turn-reset[hidden] { display: none; }
.cp-numcell { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: var(--cp-gap-sm); color: var(--cp-muted); font-size: var(--cp-text-sm); }
.cp-num, .cp-hex { background: var(--cp-field); border: 1px solid transparent; border-radius: var(--cp-radius-sm); }
.cp .cp-num { width: 100%; min-width: 0; min-height: var(--cp-field-h, 0px); padding: 3px var(--cp-gap-sm); text-align: right; font-family: var(--cp-mono); color: var(--cp-fg); appearance: textfield; -moz-appearance: textfield; }
.cp-num::-webkit-outer-spin-button, .cp-num::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
input[data-scrub-input] { cursor: ew-resize; user-select: text; }
input[data-scrub-input]:focus { cursor: text; }
.cp-num:focus, .cp-hex:focus-within { border-color: var(--cp-focus); outline: none; }

.cp-slider { -webkit-appearance: none; appearance: none; width: 100%; height: var(--cp-bar); margin: 0; border-radius: var(--cp-radius); background: var(--cp-track); box-shadow: inset 0 0 0 1px var(--cp-border); cursor: pointer; }
.cp-slider::-webkit-slider-thumb { -webkit-appearance: none; width: var(--cp-thumb); height: var(--cp-thumb); border-radius: var(--cp-dot, 50%); background: var(--cp-thumb-fill); border: 2px solid var(--cp-accent-fg); box-shadow: 0 0 0 1px var(--cp-fg); }
.cp-slider::-moz-range-thumb { width: var(--cp-thumb); height: var(--cp-thumb); box-sizing: border-box; border-radius: var(--cp-dot, 50%); background: var(--cp-thumb-fill); border: 2px solid var(--cp-accent-fg); box-shadow: 0 0 0 1px var(--cp-fg); }

.cp-value { display: flex; flex-wrap: wrap; gap: var(--cp-gap-sm); align-items: center; }
.cp-preview { display: flex; flex: none; width: calc(var(--cp-swatch) * 2); height: calc(var(--cp-swatch) * 1.4); border-radius: var(--cp-radius-sm); overflow: hidden; background: var(--cp-check); box-shadow: 0 0 0 1px var(--cp-border); }
.cp-before { flex: 1; border: 0; padding: 0; cursor: pointer; }
.cp-after { flex: 1; }
.cp-hex { display: flex; align-items: center; flex: 1; min-width: 0; min-height: var(--cp-field-h, 0px); padding: 0 var(--cp-gap-sm); }
.cp-hex span { color: var(--cp-muted); font-family: var(--cp-mono); }
.cp-hex input { flex: 1; min-width: 0; padding: 3px 0 3px 2px; border: 0; background: transparent; font-family: var(--cp-mono); outline: none; }
.cp-fmt { flex: none; padding-inline: 2px; text-align: center; text-align-last: center; } /* (its word in the middle of its box: it has no arrow) */
.cp[data-format="hex"] .cp-fmt { width: 4.4em; }
/* A long text (rgb(), oklch()) gets a row of its own, under the preview and the format switch. */
.cp[data-format="rgb"] .cp-hex, .cp[data-format="oklch"] .cp-hex { order: 3; flex: 1 1 100%; }
.cp[data-format="rgb"] .cp-fmt, .cp[data-format="oklch"] .cp-fmt { flex: 1; }
.cp-contrast { color: var(--cp-muted); font-size: var(--cp-text-sm); }
.cp-contrast:empty { display: none; }

.cg { gap: var(--cp-gap); }
.cg-barrow { display: flex; align-items: center; gap: var(--cp-gap-sm); } /* (the swap and remove buttons stand either side of the bar they act on) */
.cg-barrow .cg-bar { flex: 1; min-width: 0; }
.cg-bar { position: relative; height: calc(var(--cp-bar) * 2); margin: calc(var(--cp-thumb) / 2) calc(var(--cp-thumb) / 2) var(--cp-gap-sm); touch-action: none; cursor: copy; }
.cg-track { position: absolute; inset: 0; border-radius: var(--cp-radius-sm); box-shadow: inset 0 0 0 1px var(--cp-border); }
.cg-stop { position: absolute; top: 100%; width: var(--cp-thumb); height: var(--cp-thumb); margin: 2px 0 0 calc(var(--cp-thumb) / -2); padding: 0; border: 2px solid var(--cp-accent-fg); border-radius: var(--cp-dot, 50%); background: var(--cg-stop); box-shadow: 0 0 0 1px var(--cp-fg); cursor: grab; }
.cg-stop::before { content: ""; position: absolute; left: 50%; bottom: 100%; width: 0; height: var(--cp-gap-sm); border-left: 1px solid var(--cp-fg); }
.cg-stop.is-on { box-shadow: 0 0 0 2px var(--cp-accent); }
/* Each line is a label on the left and its number in the same column as the numbers of the sliders below (3.6em at the right edge). */
.cg-row { display: grid; grid-template-columns: 1fr 3.6em; gap: var(--cp-gap-sm); align-items: center; color: var(--cp-muted); font-size: var(--cp-text-sm); white-space: nowrap; }
.cg-field { display: contents; }
.cg-field .cp-num { width: 100%; }
.cg-barrow .cp-tool { flex: none; }
.cg-text { width: 28px; font-size: var(--cp-text); }
.cg-text:disabled { opacity: 0.4; cursor: default; }
.cg[data-type="linear"] .cg-radial, .cg[data-type="radial"] .cg-linear, .cg[data-type="angular"] .cg-r { display: none; }
.cp-groups { display: flex; flex-direction: column; gap: var(--cp-gap); } /* (paired: a group's name is close to its colours, groups farther apart) */
.cp-groups:empty { display: none; }
.cp-group-h { color: var(--cp-muted); font-size: var(--cp-text-sm); margin-bottom: var(--cp-gap-sm); }
.cp-swatches { display: flex; flex-wrap: wrap; gap: var(--cp-gap-sm); width: 0; min-width: 100%; max-height: calc(4 * var(--cp-swatch) + 3 * var(--cp-gap-sm) + 8px); overflow-y: auto; padding: 4px; margin: -4px; } /* (a long list wraps in the width of the picker and scrolls after four rows: it never makes the picker wider; the room round it is the chosen ring's, 4px, so the scroll never cuts it) */
.cp-swatch { width: var(--cp-swatch); height: var(--cp-swatch); padding: 0; border-radius: var(--cp-dot, 50%); border: 0; box-shadow: 0 0 0 1px var(--cp-border); cursor: pointer; }
.cp-swatch { -webkit-touch-callout: none; user-select: none; }
.cp-swatch.is-copied { box-shadow: 0 0 0 2px var(--cp-bg), 0 0 0 4px var(--cp-fg); }
.cp-swatch:hover { box-shadow: 0 0 0 2px var(--cp-fg); }
.cp.cp-eye-layer { position: fixed; inset: 0; z-index: 2147483647; display: block; width: auto; padding: 0; cursor: crosshair; background: transparent; }
.cp-eye-tag { position: absolute; display: grid; gap: var(--cp-gap-sm); padding: var(--cp-gap-sm); background: var(--cp-bg); border: 1px solid var(--cp-border); border-radius: var(--cp-radius); box-shadow: 0 4px 16px rgb(0 0 0 / 0.3); pointer-events: none; }
.cp-eye-loupe { display: block; border-radius: var(--cp-radius-sm); }
.cp-eye-row { display: flex; align-items: center; gap: var(--cp-gap-sm); font: var(--cp-text) var(--cp-mono); }
.cp-eye-dot { width: 14px; height: 14px; border-radius: 50%; box-shadow: 0 0 0 1px var(--cp-border); }
.cp-swatch.is-on { box-shadow: 0 0 0 2px var(--cp-bg), 0 0 0 4px var(--cp-accent); }
`;

let injected = false;
/** Add the stylesheet to the document once. */
export function ensureStyles(): void {
  if (injected || typeof document === "undefined") return;
  injected = true;
  const style = document.createElement("style");
  style.setAttribute("data-colour-picker", "");
  style.textContent = PICKER_CSS;
  // First in the head, so a host's own rules (same specificity) come after and win.
  document.head.prepend(style);
}
