// The editor's stylesheet. Every colour, size and space is a `--me-*` custom property with its default here, at specificity 0 (`:where`), so a host
// sets the look by setting those properties (or overriding a rule) on `.me` or round it. Light by default; dark with `data-me-theme="dark"`
// on the editor or round it, or the system's when `data-me-theme="auto"`.

const LIGHT = `
  --me-line-w: 1px; --me-ring-w: 2px; --me-pair-gap: 8px; --me-lift: 0 1px 3px oklch(0 0 0 / 0.08); /* (a floating box: close to the page, its border does the rest) */
  --me-bg: oklch(1 0 0); --me-fg: oklch(0.26 0.01 260); --me-muted: oklch(0.5 0.02 260); --me-faint: oklch(0.5 0.015 260); --me-line: oklch(0.92 0.005 260); --me-accent: oklch(0.52 0.18 262);
  --me-code-bg: oklch(0.965 0.003 260); --me-mark-bg: oklch(0.95 0.12 100); --me-mark-fg: inherit; --me-tag-bg: oklch(0.94 0.03 262); --me-tag-fg: oklch(0.46 0.15 262); --me-select: oklch(0.88 0.06 262);
  --me-mode-live: oklch(0.5 0.13 150); --me-mode-source: oklch(0.52 0.13 70); --me-mode-preview: oklch(0.5 0.14 250); /* (a note's modes: writing, the Markdown, reading) */
  --me-tok-keyword: oklch(0.46 0.18 310); --me-tok-string: oklch(0.47 0.13 150); --me-tok-comment: oklch(0.5 0.02 260); --me-tok-number: oklch(0.5 0.14 55); --me-tok-function: oklch(0.46 0.15 262); --me-tok-tag: oklch(0.48 0.18 25);
  --me-blue: oklch(0.55 0.15 255); --me-green: oklch(0.55 0.13 150); --me-purple: oklch(0.52 0.17 305); --me-yellow: oklch(0.62 0.13 75); --me-cyan: oklch(0.56 0.1 210); --me-orange: oklch(0.6 0.15 50); --me-red: oklch(0.55 0.19 25); --me-grey: oklch(0.55 0.01 260);`;
const DARK = `
  --me-bg: oklch(0.23 0.01 260); --me-fg: oklch(0.93 0.005 260); --me-muted: oklch(0.76 0.01 260); --me-faint: oklch(0.72 0.01 260); --me-line: oklch(0.33 0.01 260); --me-accent: oklch(0.76 0.12 262);
  --me-code-bg: oklch(0.28 0.01 260); --me-mark-bg: oklch(0.42 0.08 95); --me-mark-fg: inherit; --me-tag-bg: oklch(0.31 0.05 262); --me-tag-fg: oklch(0.83 0.08 262); --me-select: oklch(0.38 0.08 262);
  --me-mode-live: oklch(0.78 0.13 150); --me-mode-source: oklch(0.8 0.12 75); --me-mode-preview: oklch(0.76 0.11 250);
  --me-tok-keyword: oklch(0.8 0.11 310); --me-tok-string: oklch(0.84 0.1 150); --me-tok-comment: oklch(0.74 0.02 260); --me-tok-number: oklch(0.83 0.1 60); --me-tok-function: oklch(0.82 0.08 262); --me-tok-tag: oklch(0.78 0.11 20);
  --me-blue: oklch(0.74 0.12 255); --me-green: oklch(0.76 0.12 150); --me-purple: oklch(0.74 0.12 305); --me-yellow: oklch(0.8 0.12 85); --me-cyan: oklch(0.78 0.1 210); --me-orange: oklch(0.76 0.13 55); --me-red: oklch(0.72 0.15 25); --me-grey: oklch(0.7 0.01 260);`;

/** The sizes a drawn page needs besides its colours. */
const SIZES = `
  --me-font: system-ui, sans-serif; --me-mono: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; --me-size: 16px; --me-line-height: 1.6;
  --me-radius: 6px; --me-h1: 1.9em; --me-h2: 1.5em; --me-h3: 1.25em; --me-h4: 1.1em; --me-h5: 1em; --me-h6: 0.95em;
  --me-h1-k: 1.9; --me-h2-k: 1.5; --me-h3-k: 1.25; --me-h4-k: 1.1; --me-h5-k: 1; --me-h6-k: 0.95; --me-p-gap: 1em; --me-h-above: 2; --me-h-below: 0.5;`;

export const EDITOR_CSS = `
:where(.me) {${LIGHT}${SIZES}
  --me-width: 46rem; --me-pad: 24px; --me-gap: 6px; --me-btn: 30px; --me-icon: 18px;
  display: flex; flex-direction: column; min-height: 0; height: 100%; background: var(--me-bg); color: var(--me-fg); font-family: var(--me-font); font-size: var(--me-size);
}
:where([data-me-theme="dark"] .me, .me[data-me-theme="dark"]) {${DARK}}
@media (prefers-color-scheme: dark) { :where([data-me-theme="auto"] .me, .me[data-me-theme="auto"]) {${DARK}} }
:where(.me-toolbar) { display: flex; flex-wrap: wrap; align-items: center; gap: var(--me-gap); padding: var(--me-gap); border-bottom: var(--me-line-w) solid var(--me-line); flex: none; }
:where(.me-group) { display: flex; align-items: center; gap: 2px; }
:where(.me-group + .me-group) { border-left: var(--me-line-w) solid var(--me-line); padding-left: var(--me-gap); }
:where(.me-btn) { display: inline-grid; place-items: center; min-width: var(--me-btn); height: var(--me-btn); padding: 0 4px; border: 0; border-radius: var(--me-radius); background: none; color: var(--me-muted); cursor: pointer; font: inherit; font-size: 0.8em; }
:where(.me-btn svg) { width: var(--me-icon); height: var(--me-icon); }
:where(.me-btn:hover) { background: var(--me-code-bg); color: var(--me-fg); }
:where(.me-btn[aria-pressed="true"]) { background: var(--me-select); color: var(--me-fg); }
:where(.me-btn:disabled) { opacity: 0.4; cursor: default; }
:where(.me-drop) { display: inline-flex; align-items: center; gap: 6px; padding: 0 6px; font: inherit; font-size: 0.85em; }
:where(.me-drop) > svg:last-child { width: 12px; height: 12px; }
:where(.me-body) { position: relative; flex: 1; min-height: 0; overflow: hidden; }
:where(.me-body > .cm-editor) { height: 100%; }
:where(.me) { --me-outline-w: 220px; --me-outline-edge: 12px; }
:where(.me-outline) { position: absolute; z-index: 4; display: flex; flex-direction: column; width: var(--me-outline-w); min-height: 80px; box-sizing: border-box; background: var(--me-bg); border: var(--me-line-w) solid var(--me-line); border-radius: 8px; box-shadow: var(--me-lift); font-family: var(--me-font); }
:where(.me-outline)[hidden] { display: none; }
:where(.me-body.has-outline-left) > .me-outline { left: var(--me-outline-edge); }
:where(.me-body.has-outline-right) > .me-outline { right: calc(var(--me-outline-edge) + 6px); } /* (clear of the note's scrollbar) */
:where(.me-outline-list) { flex: 1; min-height: 0; margin: 0; padding: 6px; list-style: none; overflow-y: auto; }
:where(.me-outline-item) { position: relative; display: block; width: 100%; box-sizing: border-box; padding: 3px 8px 3px calc(8px + var(--me-outline-depth, 0) * 12px); border: 0; border-radius: 4px; background: none; color: var(--me-muted); font: inherit; font-size: 0.85em; line-height: 1.5; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
:where(.me-outline-item):hover { background: var(--me-code-bg); color: var(--me-fg); }
/* (its hierarchy: a thin line down each level it is under, as the layers' and folders' trees draw it) */
:where(.me-outline-item)::before { content: ""; position: absolute; top: 0; bottom: 0; left: 8px; width: calc(var(--me-outline-depth, 0) * 12px); pointer-events: none; background-image: repeating-linear-gradient(to right, transparent 0 4px, color-mix(in oklch, var(--me-fg) 20%, transparent) 4px 5px, transparent 5px 12px); }
:where(.me-outline-item.is-active) { color: var(--me-accent); font-weight: 600; }
:where(.me-outline-empty) { padding: 6px 8px; color: var(--me-faint); font-size: 0.85em; }
:where(.me-outline-grip) { position: relative; flex: none; height: 10px; border-radius: 0 0 8px 8px; cursor: ns-resize; opacity: 0; touch-action: none; }
:where(.me-outline-grip)::after { content: ""; position: absolute; left: 50%; top: 4px; width: 28px; height: 2px; border-radius: 1px; background: var(--me-faint); transform: translateX(-50%); }
:where(.me-outline:hover, .me-outline.is-resizing) .me-outline-grip { opacity: 1; }
/* (room for it beside the words: the text is centred in what is left, never under it; heavier than the editor theme's own padding) */
.me-body.has-outline-left > .cm-editor > .cm-scroller, .me-body.has-outline-left > .me-preview { padding-left: calc(var(--me-outline-w) + var(--me-outline-edge) * 2); }
.me-body.has-outline-right > .cm-editor > .cm-scroller, .me-body.has-outline-right > .me-preview { padding-right: calc(var(--me-outline-w) + var(--me-outline-edge) * 2 + 6px); }
/* both editing modes: how Markdown reads (highlight.ts) */
:where(.me) :is(.me-t-h1, .me-t-h2, .me-t-h3, .me-t-h4, .me-t-h5, .me-t-h6) { font-weight: 700; line-height: 1.3; }
:where(.me) .me-t-h1 { font-size: var(--me-h1); color: var(--me-h1-fg, inherit); } :where(.me) .me-t-h2 { font-size: var(--me-h2); color: var(--me-h2-fg, inherit); } :where(.me) .me-t-h3 { font-size: var(--me-h3); color: var(--me-h3-fg, inherit); }
:where(.me) .me-t-h4 { font-size: var(--me-h4); color: var(--me-h4-fg, inherit); } :where(.me) .me-t-h5 { font-size: var(--me-h5); color: var(--me-h5-fg, inherit); } :where(.me) .me-t-h6 { font-size: var(--me-h6); color: var(--me-h6-fg, var(--me-muted)); }
:where(.me) .me-t-em { font-style: italic; color: var(--me-em-fg, inherit); } :where(.me) .me-t-strong { font-weight: var(--me-strong-weight, 700); color: var(--me-strong-fg, inherit); }
:where(.me) :is(.me-t-strong .me-t-em, .me-t-em .me-t-strong) { color: var(--me-strong-em-fg, var(--me-strong-fg, var(--me-em-fg, inherit))); } :where(.me) .me-t-strike { text-decoration: line-through; }
:where(.me-live) .me-fn { color: var(--me-accent); font-size: 0.75em; padding: 0 1px; cursor: pointer; }
:where(.me-live) .me-fn-label { color: var(--me-faint); font-size: 0.8em; }
:where(.me-doc) .footnote-ref a { text-decoration: none; font-size: 0.8em; }
:where(.me-doc) .footnotes { font-size: 0.9em; color: var(--me-muted); }
:where(.me-doc) .footnotes hr { margin: 1.5em 0 0.6em; }
:where(.me-doc) .footnote-backref { text-decoration: none; }
:where(.me-doc) .footnotes li.is-target, :where(.me-doc) .footnote-ref a.is-target { background: color-mix(in oklch, var(--me-yellow) 35%, transparent); border-radius: 4px; transition: background 0.6s; } /* (the footnote gone to, lit a moment) */
:where(.me-doc) .footnotes li > p { margin: 0.5em 0 0; } :where(.me-doc) .footnotes li > p:first-child { margin-top: 0; } /* (a footnote's paragraphs: the first on its number's line, the next under it) */
:where(.me-fn-pop) { position: fixed; z-index: 1000; padding: 8px 12px; border: var(--me-line-w) solid var(--me-line); border-radius: var(--me-radius); background: var(--me-bg); color: var(--me-fg); font-size: 0.9em; line-height: 1.5; box-shadow: 0 6px 24px rgb(0 0 0 / 0.18); }
:where(.me-fn-pop) > p:last-child { margin-bottom: 0; }
:where(.me) .me-hl-dot { display: inline-block; width: 0.6em; height: 0.6em; margin: 0 0.15em; border-radius: 50%; vertical-align: 0.05em; background: var(--me-hl) !important; }
:where(.me) .me-t-hl, :where(.me) .me-mark { background: var(--me-mark-bg); color: var(--me-mark-fg); border-radius: 2px; }
/* Simple inline HTML, as notes apps draw it: <kbd> a key cap; the others as their tags (in live mode the words between hidden tags). */
:where(.me-doc) kbd, :where(.me) .me-html-kbd { padding: 0.05em 0.4em; border: var(--me-line-w) solid var(--me-line); border-bottom-width: 2px; border-radius: 4px; background: var(--me-code-bg); font-family: var(--me-mono); font-size: 0.85em; white-space: nowrap; }
:where(.me) :is(.me-html-u, .me-html-ins) { text-decoration: underline; }
:where(.me) :is(.me-html-s, .me-html-del) { text-decoration: line-through; }
:where(.me) :is(.me-html-b, .me-html-strong) { font-weight: 700; }
:where(.me) :is(.me-html-i, .me-html-em) { font-style: italic; }
:where(.me) .me-html-sup { vertical-align: super; font-size: 0.75em; }
:where(.me) .me-html-sub { vertical-align: sub; font-size: 0.75em; }
:where(.me) .me-html-small { font-size: 0.85em; }
:where(.me) .me-html-mark { background: var(--me-mark-bg); color: var(--me-mark-fg); border-radius: 2px; }
:where(.me) .me-t-link { color: var(--me-accent); }
:where(.me) .me-t-mono { font-family: var(--me-mono); font-size: 0.92em; background: var(--me-code-bg); padding: 1px 4px; border-radius: 4px; }
:where(.me) .me-t-mark { color: var(--me-faint); }
:where(.me) .me-t-quote { font-style: italic; }
:where(.me) .me-t-tag, :where(.me) .me-tag { color: var(--me-tag-fg); background: var(--me-tag-bg); border-radius: 4px; padding: 0 3px; }
:where(.me) .me-code-line, :where(.me) .me-code-line span { font-family: var(--me-mono); }
:where(.me) .me-code-line .me-t-mono { background: transparent; padding: 0; border-radius: 0; font-size: 0.92em; }
/* live mode */
:where(.me-live) .me-link { color: var(--me-link-fg, var(--me-accent)); text-decoration: underline; text-decoration-color: color-mix(in oklch, var(--me-accent) 40%, transparent); text-underline-offset: 2px; cursor: text; }
:where(.me-live) .me-quote { border-left: 3px solid color-mix(in oklch, var(--me-accent) 45%, transparent); padding-left: 16px !important; color: var(--me-muted); }
/* (a quote's or callout's words upright, as the preview draws them, but an italic in it: the rule took every quote span, an italic too; and
   the page's colour for its plain words only, so a link or a highlight in it keeps its own) */
:where(.me-live) :is(.me-quote, .me-callout) .me-t-quote:not(.me-t-em) { font-style: normal; }
:where(.me-live) :is(.me-quote, .me-callout) [class="me-t-quote"] { color: inherit; }
:where(.me-live) .me-callout { --me-callout: var(--me-grey); background: color-mix(in oklch, var(--me-callout) 8%, transparent); border-left: var(--me-line-w) solid color-mix(in oklch, var(--me-callout) 35%, transparent); border-right: var(--me-line-w) solid color-mix(in oklch, var(--me-callout) 35%, transparent); padding-left: 14px !important; padding-right: 14px !important; }
:where(.me-live) .me-callout-blue { --me-callout: var(--me-blue); } :where(.me-live) .me-callout-cyan { --me-callout: var(--me-cyan); } :where(.me-live) .me-callout-green { --me-callout: var(--me-green); } :where(.me-live) .me-callout-yellow { --me-callout: var(--me-yellow); } :where(.me-live) .me-callout-orange { --me-callout: var(--me-orange); } :where(.me-live) .me-callout-red { --me-callout: var(--me-red); } :where(.me-live) .me-callout-purple { --me-callout: var(--me-purple); } :where(.me-live) .me-callout-grey { --me-callout: var(--me-grey); }
:where(.me-live) .me-callout-head { border-top: var(--me-line-w) solid color-mix(in oklch, var(--me-callout) 35%, transparent); border-top-left-radius: 8px; border-top-right-radius: 8px; padding-top: 8px !important; font-weight: 600; color: var(--me-callout); } /* (!important: CodeMirror's own line padding outweighs a :where rule, as for the sides) */
:where(.me-live) .me-callout-head + .me-callout { padding-top: 0.3em; } /* (as the preview's: its title, then its words a little below) */
:where(.me-live) .me-callout-foot { border-bottom: var(--me-line-w) solid color-mix(in oklch, var(--me-callout) 35%, transparent); border-bottom-left-radius: 8px; border-bottom-right-radius: 8px; padding-bottom: 8px !important; }
/* A folded callout is its title alone: a whole card, closed below as above, its title in the middle. */
:where(.me-live) .me-callout-head.me-folded { border-bottom: var(--me-line-w) solid color-mix(in oklch, var(--me-callout) 35%, transparent); border-bottom-left-radius: 8px; border-bottom-right-radius: 8px; padding-bottom: 8px !important; }
:where(.me-live) .me-callout-title { font-weight: 600; color: var(--me-callout); }
:where(.me-live) .me-bullet { color: var(--me-muted); display: inline-block; width: 1.1em; }
:where(.me-live) .me-bullet::before { content: var(--me-bullet, "•"); } /* (Note styles: Bullets) */
:where(.me-live) .me-ol-mark { counter-set: me-n var(--me-n); } :where(.me-live) .me-ol-mark::before { content: counter(me-n, var(--me-ol-type, decimal)) var(--me-ol-delim, "."); } /* (Note styles: Numbering; the file keeps its numbers) */
:where(.me-live) .me-list-number { color: var(--me-muted); }
:where(.me-live) .me-task-box { display: inline-flex; align-items: center; justify-content: center; vertical-align: text-bottom; width: 1.05em; height: 1.05em; margin-right: 0.3em; }
:where(.me-live) .me-task { margin: 0; cursor: pointer; accent-color: var(--me-check, var(--me-accent)); } /* (the page's own checkbox: a host that styles checkboxes styles it; alone, the browser's in the note's colour) */
:where(.me-live) .me-done { color: var(--me-faint); text-decoration: line-through; }
:where(.me-live) .me-rule { display: inline-block; width: 100%; height: 0; border-top: var(--me-ring-w) solid var(--me-line); vertical-align: middle; }
:where(.me-live) .me-code-card { position: relative; background: color-mix(in oklch, var(--me-code-bg) 80%, transparent); line-height: 1.7; border-left: var(--me-line-w) solid var(--me-line); border-right: var(--me-line-w) solid var(--me-line); padding-left: 16px !important; padding-right: 16px !important; }
:where(.me-live) .me-code-begin { border-top: var(--me-line-w) solid var(--me-line); border-top-left-radius: 8px; border-top-right-radius: 8px; }
:where(.me-live) .me-code-end { border-bottom: var(--me-line-w) solid var(--me-line); border-bottom-left-radius: 8px; border-bottom-right-radius: 8px; }
/* Line numbers of a code card (the corner's button; :root.me-code-numbers): counted on its lines, the fences not. */
:root.me-code-numbers .me-live .me-code-begin { counter-reset: me-code; }
:root.me-code-numbers .me-live .me-code-card:not(.me-code-begin, .me-code-end) { padding-left: 3.2em !important; }
:root.me-code-numbers .me-live .me-code-card:not(.me-code-begin, .me-code-end)::before { counter-increment: me-code; content: counter(me-code); position: absolute; left: 0; width: 2.4em; text-align: right; color: var(--me-faint); font-family: var(--me-mono); font-size: 0.85em; user-select: none; }
:root.me-code-numbers .me-code-numbers-btn { color: var(--me-fg); }
/* The same numbers in preview mode, on its code blocks' lines (the preview puts each line in a .me-code-line). */
:root.me-code-numbers .me-preview pre > code { counter-reset: me-code; }
:where(.me) .me-plain-page { white-space: pre-wrap; overflow-wrap: anywhere; }
:root.me-code-numbers .me-preview .me-code-line { position: relative; padding-left: 3.2em; }
:root.me-code-numbers .me-preview .me-code-line::before { counter-increment: me-code; content: counter(me-code); position: absolute; left: 0; width: 2.4em; text-align: right; color: var(--me-faint); font-family: var(--me-mono); font-size: 0.85em; user-select: none; }
/* In preview: the block is the corner's place; its Copy button always shows (a phone has no pointer to rest on it). */
:where(.me-preview) pre { position: relative; } /* (the card of live mode: its edge, its corners, room above the code for the corner's buttons, its sides) */
:where(.me-preview) pre:has(> .me-code-flair) { padding-block: 1.7em; } /* (the card itself is every page's: here a line's room above and below, the corner's buttons in the top one) */
/* The mode button of the toolbar, in its mode's colour (its icon and name): the view the note is in, at a glance. */
:where(.me) .me-btn[data-me="modes"][data-mode="live"] { color: var(--me-mode-live); }
:where(.me) .me-btn[data-me="modes"][data-mode="source"] { color: var(--me-mode-source); }
:where(.me) .me-btn[data-me="modes"][data-mode="preview"] { color: var(--me-mode-preview); }
:where(.me-live, .me-preview) .me-code-flair { position: absolute; top: 3px; right: 8px; z-index: 2; display: inline-flex; align-items: center; gap: 2px; font-family: var(--me-font); font-size: 11px; line-height: 1.5; white-space: nowrap; }
:where(.me-live, .me-preview) :is(.me-code-lang, .me-code-copy) { display: inline-flex; align-items: center; justify-content: center; border: var(--me-line-w) solid transparent; border-radius: 6px; background: transparent; color: var(--me-faint); font: inherit; cursor: pointer; }
:where(.me-live, .me-preview) .me-code-lang { gap: 3px; padding: 0 5px 0 7px; } :where(.me-live, .me-preview) .me-code-lang svg { width: 11px; height: 11px; opacity: 0.7; } :where(.me-live, .me-preview) .me-code-copy { width: 20px; height: 18px; padding: 0; }
:where(.me-live, .me-preview) :is(.me-code-lang, .me-code-copy):hover { background: var(--me-line); color: var(--me-fg); }
:where(.me-media) { display: inline-block; color: var(--me-faint); font-size: 0.9em; }
:where(.me-media img, .me-media video) { display: block; max-width: 100%; height: auto; border-radius: var(--me-radius); }
:where(.me-table) { padding: 4px 0; cursor: default; }
:where(.me-table-box) { position: relative; display: inline-grid; grid-template-columns: minmax(0, auto) 14px; grid-template-rows: 12px auto 14px; gap: 2px; max-width: 100%; vertical-align: top; }
:where(.me-table) .me-table-scroll { grid-column: 1; grid-row: 2; }
/* (only sideways: a column's resize grip, as tall as the table, stood past it for a frame when a row got shorter, and the box's own scrollbar
   then narrowed the cells, which wrapped again: the table shook while a cell was edited) */
:where(.me-table-scroll) { overflow-x: auto; overflow-y: hidden; border: var(--me-line-w) solid var(--me-line); border-radius: 6px; }
:where(.me-table, .me-doc) table { border-collapse: collapse; margin: 0; }
:where(.me-doc) .me-table-scroll { display: inline-block; max-width: 100%; margin: 4px 0; vertical-align: top; }
/* A table with set column widths fills the page, its columns kept in proportion, and scrolls sideways only when they add up to more. */
:where(.me-doc) .me-table-scroll.me-table-fill { display: block; }
:where(.me-table-box.me-table-fill) { display: grid; }
:where(.me-table-scroll) :is(th, td) { border: var(--me-line-w) solid var(--me-line); padding: 8px 12px; min-width: 6em; height: 2.4em; box-sizing: border-box; text-align: left; vertical-align: top; }
:where(.me-table-scroll) tr:first-child > * { border-top: 0; } :where(.me-table-scroll) tr:last-child > * { border-bottom: 0; }
:where(.me-table-scroll) tr > :first-child { border-left: 0; } :where(.me-table-scroll) tr > :last-child { border-right: 0; }
:where(.me-table-scroll) th { background: var(--me-th-bg, var(--me-code-bg)); color: var(--me-th-fg, inherit); font-weight: 600; }
:where(.me-table-scroll) td { background: var(--me-td-bg, transparent); color: var(--me-td-fg, inherit); }
:where(.me-table-scroll) tbody tr:nth-child(even) > td { background: var(--me-tr-bg, var(--me-td-bg, transparent)); }
:where(.me-table-scroll) tr > td:first-child { background: var(--me-col-bg, var(--me-td-bg, transparent)); }
:where(.me-table) :is(th, td) { outline: none; cursor: text; }
:where(.me-table-add) { display: grid; place-items: center; padding: 0; border: 0; border-radius: 4px; background: var(--me-code-bg); color: var(--me-faint); font: inherit; font-size: 11px; line-height: 1; cursor: pointer; opacity: 0; transition: opacity 0.12s; }
/* (each handle shows only where it is: a bar when the pointer is on it, a grip by the row or column under the pointer) */
:where(.me-table-add):is(:hover, :focus-visible) { opacity: 1; }
:where(.me-table-add):hover { color: var(--me-fg); background: var(--me-line); }
:where(.me-table-add-col) { grid-column: 2; grid-row: 2; }
:where(.me-table-move) { position: absolute; left: -14px; top: 0; width: 12px; height: 18px; display: grid; place-items: center; border-radius: 4px; background: var(--me-code-bg); color: var(--me-faint); cursor: grab; opacity: 0; transition: opacity 0.12s; touch-action: none; z-index: 1; }
:where(.me-table-move):is(:hover, .is-near, .is-dragging) { opacity: 1; }
:where(.me-block-grip) { position: absolute; z-index: 1; width: 14px; height: 14px; display: grid; place-items: center; border-radius: 4px; color: var(--me-faint); cursor: grab; touch-action: none; }
:where(.me-block-grip):is(:hover, .is-dragging) { background: var(--me-code-bg); color: var(--me-muted); }
:where(.me-block-grip)[hidden] { display: none; }
:where(.me-table-drop) { position: fixed; z-index: 1000; height: 2px; border-radius: 1px; background: var(--me-accent); pointer-events: none; }
:where(.me-table-grip) { position: absolute; left: -14px; width: 12px; display: grid; place-items: center; border-radius: 4px; background: var(--me-code-bg); color: var(--me-faint); cursor: grab; opacity: 0; transition: opacity 0.12s; touch-action: none; }
:where(.me-table-grip):is(:hover, .is-near, .is-dragging) { opacity: 1; }
:where(.me-table-grip[hidden]) { display: none; }
:where(.me-table-grip.is-dragging) { cursor: grabbing; color: var(--me-fg); }
:where(.me-table) tr.me-drop-target > * { box-shadow: inset 0 -2px 0 var(--me-accent); }
:where(.me-table-add-row) { grid-column: 1; grid-row: 3; }
:where(.me) .me-list-line { padding-left: var(--me-hang) !important; text-indent: calc(-1 * var(--me-hang)); }
:where(.me) .me-list-line > * { text-indent: 0; }
:where(.me) { --me-task-hang: 1.6em; --me-bullet-hang: 1.35em; }
/* (room between a list's items, as notes apps leave it; Settings > Notes > Note styles) */
:where(.me) .me-list-line { padding-top: var(--me-list-gap, 0.3em) !important; }
:where(.me-doc) li + li { margin-top: var(--me-list-gap, 0.3em); } /* (a task's box with its gap and space; a bullet with its space) */
:where(.me-live) .me-list-line { padding-left: var(--me-hang-live) !important; text-indent: calc(-1 * var(--me-hang-live)); }
:where(.me-live) :is(.me-callout, .me-quote).me-list-line { padding-left: calc(14px + var(--me-hang-live)) !important; }
/* folding */
:where(.me) .me-foldable { position: relative; }
:where(.me) .me-fold { position: absolute; left: -18px; top: 0.35em; display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 4px; color: var(--me-faint); cursor: pointer; opacity: 0; transition: opacity 0.12s, transform 0.12s; text-indent: 0; }
:where(.me) .me-foldable:hover .me-fold, :where(.me) .me-fold-cursor .me-fold, :where(.me) .me-fold.is-folded { opacity: 1; }
:where(.me) .me-fold.is-folded { transform: rotate(-90deg); }
:where(.me) .me-fold:hover { color: var(--me-fg); background: var(--me-code-bg); }
.me .cm-foldPlaceholder { background: var(--me-code-bg); border: var(--me-line-w) solid var(--me-line); border-radius: 4px; color: var(--me-faint); padding: 0 6px; margin-left: 6px; }
.me .me-callout-head .cm-foldPlaceholder, .me .me-callout-head .me-fold { display: none; } /* (and the line's fold arrow: a callout folds by the arrow after its title, as notes apps have it) */ /* (a folded callout is its title alone, as notes apps show it; CodeMirror's own theme outweighs a :where rule, so these name .me) */
/* task states, broken links, coloured highlights, resizing pictures */
:where(.me-live) .me-task-state { display: inline-grid; place-items: center; width: 1em; height: 1em; vertical-align: -0.15em; cursor: pointer; } /* (a task state: its icon in its colour, task-states.ts) */
:where(.me-preview) .task-state[data-task] { cursor: pointer; } /* (a click lists the states, as in live mode) */
:where(.me-live, .me-doc) :is(.me-task-state, .task-state) .me-state-icon { width: 1em; height: 1em; margin: 0; vertical-align: 0; }
:where(.me-live, .me-doc) .me-co-blue { color: var(--me-blue); } :where(.me-live, .me-doc) .me-co-cyan { color: var(--me-cyan); } :where(.me-live, .me-doc) .me-co-green { color: var(--me-green); } :where(.me-live, .me-doc) .me-co-yellow { color: var(--me-yellow); } :where(.me-live, .me-doc) .me-co-orange { color: var(--me-orange); } :where(.me-live, .me-doc) .me-co-red { color: var(--me-red); } :where(.me-live, .me-doc) .me-co-purple { color: var(--me-purple); } :where(.me-live, .me-doc) .me-co-grey { color: var(--me-grey); }
:where(.me-live) :is(.me-comment, .me-comment-line) { color: var(--me-faint); } /* (a comment, %% included: faded, as notes apps show it) */
:where(.me-live) .me-cancelled { color: var(--me-faint); text-decoration: line-through; }
:where(.me-live) .me-wikilink { color: var(--me-wikilink-fg, var(--me-link-fg, var(--me-accent))); }
:where(.me-live) .me-wikilink-broken { color: var(--me-faint); text-decoration-style: dashed; text-decoration-color: var(--me-faint); }
:where(.me-media) { position: relative; }
:where(.me-media.is-below) { display: block; width: fit-content; max-width: 100%; margin-top: 4px; } /* (its Markdown on the line above, being edited) */
:where(.me-resize) { position: absolute; right: 4px; bottom: 4px; width: 12px; height: 12px; border-right: var(--me-ring-w) solid var(--me-bg); border-bottom: var(--me-ring-w) solid var(--me-bg); box-shadow: 1px 1px 0 var(--me-fg); cursor: nwse-resize; opacity: 0; touch-action: none; }
:where(.me-media:hover, .me-media.is-selected) .me-resize { opacity: 1; }
:where(.me-media.is-selected) img { outline: var(--me-ring-w) solid var(--me-accent); outline-offset: 2px; }
:where(.me-media-tools) { position: absolute; top: 6px; right: 6px; display: flex; flex-wrap: wrap; justify-content: flex-end; max-width: calc(100% - 12px); gap: 2px; padding: 2px; border-radius: var(--me-radius); background: color-mix(in oklch, var(--me-bg) 85%, transparent); opacity: 0; transition: opacity 0.12s; }
:where(.me-media-tools) { pointer-events: none; } /* (hidden, its place takes no pointer: the words above a small picture are never covered by its unseen bar) */
:where(.me-media:hover, .me-media.is-selected) .me-media-tools { opacity: 1; pointer-events: auto; }
:where(.me-media.is-small) .me-media-tools { top: auto; bottom: calc(100% + 4px); left: 0; right: auto; max-width: none; flex-wrap: nowrap; z-index: 2; background: var(--me-bg); border: var(--me-line-w) solid var(--me-line); box-shadow: 0 4px 12px color-mix(in oklch, var(--me-fg) 18%, transparent); } /* (above a small picture, where it is readable) */ /* (from the picture's left edge into the column: never out over the margin, where an outline stands) */
:where(.me-media.is-small) .me-media-tools::after { content: ""; position: absolute; left: 0; right: 0; top: 100%; height: 6px; } :where(.me-media.is-small.is-below) .me-media-tools::after { top: auto; bottom: 100%; } /* (the gap between a picture and its tools is theirs: the pointer crossing it keeps them) */
.me .me-cell .cm-scroller { overflow: visible; } /* (a cell's words wrap, it never scrolls: what reaches past its edge, a picture's tools over the row above, shows, not cut off; CodeMirror's own theme outweighs a :where rule) */
:where(.me-media.is-small.is-below) .me-media-tools { bottom: auto; top: calc(100% + 4px); } /* (its Markdown is the line above, being edited: the bar goes under the picture) */
:where(.me-media) .me-resize { z-index: 2; } /* (over a video's player bar too) */
:where(.me-media.is-missing) { display: flex; align-items: center; justify-content: center; box-sizing: border-box; width: 100%; padding: 10px 14px; border-radius: var(--me-radius); background: var(--me-code-bg); color: var(--me-muted); font-size: 0.9em; }
:where(.me:has(.me-selbar)) .me-media:not(.is-selected) .me-media-tools { opacity: 0; pointer-events: none; } /* (words selected: their bar stands where a small embed's tools do; they step aside) */
:where(.me-media-tools) .me-btn { min-width: 24px; height: 24px; color: var(--me-fg); }
:where(.me-lightbox-ratio) { font: 600 12px/1 var(--me-font); letter-spacing: -0.02em; }
:where(.me-lightbox) { position: fixed; inset: 0; z-index: 1001; display: grid; place-items: center; overflow: hidden; background: color-mix(in oklch, black 82%, transparent); outline: none; }
:where(.me-lightbox) :is(img, .me-lightbox-drawn) { position: absolute; left: 50%; top: 50%; max-width: none; max-height: none; transform-origin: center; cursor: zoom-in; user-select: none; }
:where(.me-lightbox) :is(img, .me-lightbox-drawn).is-zoomed { cursor: grab; }
:where(.me-lightbox-drawn) > svg { display: block; background: var(--_bg); border-radius: var(--me-radius, 8px); } /* (a diagram on its own page colour, as in the note: its lines are the text's colour) */
:where(.me-lightbox-bar) { position: absolute; top: 12px; right: 12px; display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: var(--me-radius); background: color-mix(in oklch, black 60%, transparent); }
:where(.me-lightbox-bar) .me-btn { color: white; }
:where(.me-lightbox-level) { min-width: 3.5em; text-align: center; color: white; font-size: 0.85em; font-variant-numeric: tabular-nums; }
/* the package's lists of choices (popover.ts) */
:where(.me-pop) { position: fixed; z-index: 1000; display: flex; flex-direction: column; min-width: 12em; max-height: min(24rem, 70vh); overflow: auto; padding: 4px; background: var(--me-bg); color: var(--me-fg); border: var(--me-line-w) solid var(--me-line); border-radius: var(--me-radius); box-shadow: 0 8px 24px color-mix(in oklch, var(--me-fg) 20%, transparent); font-family: var(--me-font); font-size: 13px; }
:where(.me-pop-item) { display: flex; justify-content: space-between; gap: 12px; padding: 4px 8px; border: 0; border-radius: 4px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
:where(.me-pop-item:hover, .me-pop-item:focus-visible) { background: var(--me-code-bg); outline: none; }
:where(.me-pop-item.is-on) { color: var(--me-accent); font-weight: 600; }
:where(.me-pop-item:disabled) { opacity: 0.4; cursor: default; }
:where(.me-pop-item small) { color: var(--me-faint); }
:where(.me-pop-sep) { height: 1px; margin: 4px 2px; background: var(--me-line); }
/* table cells and columns */
:where(.me-table) .me-cell :is(ul, ol) { margin: 0; padding-left: 1.4em; }
:where(.me-table) .me-cell > :is(p, .callout):first-child { margin-top: 0; }
:where(.me-table) .me-cell > :is(p, .callout):last-child { margin-bottom: 0; }
:where(.me-table) .me-cell.is-editing { --me-pad: 0; --me-width: none; }
:where(.me-plain) { --me-width: none; } /* (a text file is not a page to read: the whole width, line by line) */
.me .cm-gutters { background: transparent; border: 0; color: var(--me-faint); font-family: var(--me-mono); font-size: 0.85em; }
:where(.me) .cm-gutter.cm-lineNumbers .cm-gutterElement { padding: 0 12px 0 8px; } .me .cm-activeLineGutter { background: transparent; color: var(--me-fg); }
:where(.me:not(.me-plain)) .me-body > .cm-editor > .cm-scroller:has(> .cm-gutters) { padding-left: max(0px, calc((100% - var(--me-width)) / 2 - 3em)); } :where(.me:not(.me-plain)) .me-body > .cm-editor > .cm-scroller:has(> .cm-gutters) .cm-content { margin-left: 0; } /* (a note's numbers stand by its lines, not at the window's edge) */
:where(.me-table) .me-cell.is-editing ::selection { background: transparent; }
:where(.me-table) .me-cell a { text-decoration: underline; text-decoration-color: color-mix(in oklch, var(--me-accent) 40%, transparent); text-underline-offset: 2px; }
:where(.me-table) .me-cell a.me-wikilink-broken { color: var(--me-faint); text-decoration-style: dashed; text-decoration-color: var(--me-faint); }
:where(.me-table) .me-cell { outline: none; min-height: 1.4em; cursor: text; user-select: none; }
:where(.me-table) .me-cell.is-editing { user-select: text; }
:where(.me-table) .me-cell.is-editing .cm-editor { background: transparent; }
:where(.me-table) :is(th, td).is-editing { background: color-mix(in oklch, var(--me-accent) 6%, transparent); box-shadow: inset 0 0 0 2px color-mix(in oklch, var(--me-accent) 60%, transparent); }
:where(.me-table) .me-table-scroll { position: relative; }
:where(.me-cell-range) { position: absolute; background: color-mix(in oklch, var(--me-accent) 14%, transparent); border: var(--me-ring-w) solid color-mix(in oklch, var(--me-accent) 75%, transparent); border-radius: 4px; pointer-events: none; box-sizing: border-box; }
:where(.me-table:focus) { outline: none; }
:where(.me-table) th { position: relative; }
:where(.me-col-resize) { position: absolute; top: 0; right: -3px; width: 6px; cursor: col-resize; z-index: 1; }
:where(.me-table) th:last-child .me-col-resize { right: 0; } /* (inside the table: past it, the table would scroll for nothing) */
:where(.me-col-resize):hover { background: color-mix(in oklch, var(--me-accent) 40%, transparent); }
:where(.me-col-grip) { position: absolute; top: 0; height: 12px; display: grid; place-items: center; border-radius: 4px; background: var(--me-code-bg); color: var(--me-faint); cursor: grab; opacity: 0; transition: opacity 0.12s; touch-action: none; }
:where(.me-col-grip[hidden]) { display: none; }
:where(.me-col-grip.is-dragging) { cursor: grabbing; color: var(--me-fg); }
:where(.me-col-grip):is(:hover, .is-near, .is-dragging) { opacity: 1; }
:where(.me-table) th.me-drop-target { box-shadow: inset -2px 0 0 var(--me-accent); }
:where(.me-live, .me-preview) .me-code-lang.is-detected { border: var(--me-line-w) dashed var(--me-line); opacity: 0.85; }
/* math and diagrams */
:where(.me) .me-math { cursor: pointer; }
:where(.me) .me-math-block { display: block; text-align: center; padding: 6px 0; overflow-x: auto; }
:where(.me) .me-math-error { color: var(--me-red); font-family: var(--me-mono); font-size: 0.9em; }
:where(.me) .me-diagram, :where(.me-doc) .me-diagram { display: block; text-align: start; padding: 8px 0; overflow-x: auto; cursor: pointer; }
:where(.me) .me-diagram > svg, :where(.me-doc) .me-diagram > svg { max-width: 100%; height: auto; }
/* A diagram in live mode has the picture tools' bar in its corner (its full-size button), shown on hover as a picture's is. */
:where(.me-live) .me-diagram { position: relative; }
:where(.me-live) .me-diagram:hover > .me-media-tools { opacity: 1; pointer-events: auto; }
:where(.me-preview) .me-diagram { cursor: zoom-in; }
:where(.me-doc) .math-block { display: block; text-align: center; margin: 0 0 var(--me-p-gap, 1em); overflow-x: auto; }
/* the link popover */
:where(.me-link-pop) { position: fixed; z-index: 1000; display: flex; flex-direction: column; height: auto; min-height: 0; width: min(30rem, calc(100vw - 16px)); max-height: min(22rem, 60vh); background: var(--me-bg); color: var(--me-fg); border: var(--me-line-w) solid var(--me-line); border-radius: 8px; box-shadow: 0 10px 30px color-mix(in oklch, var(--me-fg) 22%, transparent); overflow: hidden; font-family: var(--me-font); }
:where(.me-link-pop-head) { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: var(--me-line-w) solid var(--me-line); font-size: 13px; }
:where(.me-link-pop-title) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
:where(.me-link-pop-btn) { width: auto; padding: 0 8px; font-size: 12px; color: var(--me-accent); }
:where(.me-link-pop-body) { flex: 1; min-height: 6rem; overflow: auto; padding: 4px 0; font-size: 0.9em; color: var(--me-muted); }
:where(.me-link-pop-body.is-message) { flex: none; min-height: 0; padding: 10px 12px; }
:where(.me-link-pop-body) > .me { height: auto; min-height: 6rem; --me-pad: 12px; }
:where(.me-link-pop-body) img, :where(.me-link-pop-body) video { display: block; max-width: 100%; margin: 8px auto; border-radius: var(--me-radius); }
/* the date picker */
:where(.me-date) { flex-direction: row; align-items: center; gap: 6px; padding: 6px; min-width: 0; }
:where(.me-date) input { font: inherit; color: var(--me-fg); background: var(--me-code-bg); border: var(--me-line-w) solid var(--me-line); border-radius: 4px; padding: 2px 6px; }
/* the bar over selected words */
:where(.me-blurred) .me-selbar { display: none; }
:where(.me-selbar) { position: relative; display: flex; align-items: center; gap: 2px; padding: 3px; }
:where(.me-selbar-turn) { padding: 0 8px; font-size: 0.85em; color: var(--me-fg); }
:where(.me-find) { display: flex; flex-direction: column; gap: var(--me-gap); }
:where(.me-preview-find) { position: sticky; top: 0; z-index: 3; padding: var(--me-gap); background: var(--me-bg); border-bottom: var(--me-line-w) solid var(--me-line); }
::highlight(me-find) { background: var(--me-mark-bg); }
::highlight(me-find-current) { background: var(--me-select); outline: 2px solid var(--me-accent); }
:where(.me-find-row) { display: flex; align-items: center; gap: 2px; }
:where(.me-find-row[hidden]) { display: none; }
:where(.me-find-row.is-replace) { padding-left: calc(var(--me-btn) + 2px); }
:where(.me-find-box) { flex: 1; min-width: 0; display: flex; align-items: center; gap: 2px; height: var(--me-btn); padding: 0 2px 0 8px; border: var(--me-line-w) solid var(--me-line); border-radius: var(--me-radius); background: var(--me-bg); }
:where(.me-find-box:focus-within) { border-color: var(--me-accent); }
:where(.me-find-field) { flex: 1; min-width: 4em; border: 0; outline: none; background: none; color: var(--me-fg); font: inherit; font-size: 0.9em; }
:where(.me-find-count) { flex: none; padding: 0 4px; color: var(--me-faint); font-size: 0.8em; font-variant-numeric: tabular-nums; white-space: nowrap; }
:where(.me-find.is-none) .me-find-count { color: var(--me-red); }
:where(.me-find-box) .me-btn { min-width: 24px; height: 24px; font-size: 0.75em; font-family: var(--me-mono); }
:where(.me-find) .me-btn[aria-pressed="true"] { background: var(--me-select); color: var(--me-fg); }
:where(.me-find-more[aria-expanded="true"]) svg { transform: rotate(90deg); }
:where(.me .me-tok-keyword) { color: var(--me-tok-keyword); } :where(.me .me-tok-string) { color: var(--me-tok-string); } :where(.me .me-tok-comment) { color: var(--me-tok-comment); font-style: italic; }
:where(.me .me-tok-number) { color: var(--me-tok-number); } :where(.me .me-tok-function) { color: var(--me-tok-function); } :where(.me .me-tok-tag) { color: var(--me-tok-tag); }
/* preview mode */
:where(.me-preview) { position: absolute; inset: 0; overflow: auto; padding: var(--me-pad) 0; line-height: var(--me-line-height); background: var(--me-bg); color: var(--me-fg); }
:where(.me-preview):focus { outline: none; }
/* The words' size (a host's zoom: --me-text-size) is the writing's and the preview's only; the note's own controls round and in them stay at --me-size. */
:where(.me) :is(.cm-editor, .me-preview) { font-size: var(--me-text-size, var(--me-size)); }
:where(.me) :is(.cm-panels, .cm-tooltip, .me-media-tools, .note-props-slot, .me-preview-find) { font-size: var(--me-size); }
/* The page centred in what is seen: where a scrollbar takes room (Firefox, classic scrollbars) the preview keeps the same room on the other
   side. The editor keeps it on the scrollbar's side only: CodeMirror draws its cursor and selection from the scroller's edge, and room
   kept at the left moved them that far right of the words (the cursor a letter ahead of where typing goes). */
:where(.me-preview) { scrollbar-gutter: stable both-edges; }
:where(.me) .cm-scroller { scrollbar-gutter: stable; }
:where(.me-preview) { user-select: text; -webkit-user-select: text; } /* (its words can be selected and copied, whatever the host sets round it) */
:where(.me-preview > .me-page) { max-width: var(--me-width); margin: 0 auto; padding: 0 var(--me-pad); }
:where(.me-doc) :is(h1, h2, h3, h4, h5, h6) { line-height: 1.3; }
/* (a block's gap is one line, as a blank line between blocks is in the editor) */
:where(.me-doc) > * { margin-top: 0; margin-bottom: var(--me-p-gap, 1em); }
/* A heading belongs to what follows it: much room above, little below (as notes apps read), in times the text's size whatever the heading's
   own size (--me-hN-k: its size in times the text's). The page's first block has none above. */
:where(.me-doc) > h1 { margin-top: calc(var(--me-h-above, 2) / var(--me-h1-k, 1.9) * 1em); margin-bottom: calc(var(--me-h-below, 0.5) / var(--me-h1-k, 1.9) * 1em); }
:where(.me-doc) > h2 { margin-top: calc(var(--me-h-above, 2) / var(--me-h2-k, 1.5) * 1em); margin-bottom: calc(var(--me-h-below, 0.5) / var(--me-h2-k, 1.5) * 1em); }
:where(.me-doc) > h3 { margin-top: calc(var(--me-h-above, 2) / var(--me-h3-k, 1.25) * 1em); margin-bottom: calc(var(--me-h-below, 0.5) / var(--me-h3-k, 1.25) * 1em); }
:where(.me-doc) > h4 { margin-top: calc(var(--me-h-above, 2) / var(--me-h4-k, 1.1) * 1em); margin-bottom: calc(var(--me-h-below, 0.5) / var(--me-h4-k, 1.1) * 1em); }
:where(.me-doc) > h5 { margin-top: calc(var(--me-h-above, 2) / var(--me-h5-k, 1) * 1em); margin-bottom: calc(var(--me-h-below, 0.5) / var(--me-h5-k, 1) * 1em); }
:where(.me-doc) > h6 { margin-top: calc(var(--me-h-above, 2) / var(--me-h6-k, 0.95) * 1em); margin-bottom: calc(var(--me-h-below, 0.5) / var(--me-h6-k, 0.95) * 1em); }
:where(.me-doc) > :first-child { margin-top: 0; }
:where(.me-doc) h1 { font-size: var(--me-h1); color: var(--me-h1-fg, inherit); } :where(.me-doc) h2 { font-size: var(--me-h2); color: var(--me-h2-fg, inherit); } :where(.me-doc) h3 { font-size: var(--me-h3); color: var(--me-h3-fg, inherit); }
:where(.me-doc) h4 { font-size: var(--me-h4); color: var(--me-h4-fg, inherit); } :where(.me-doc) h5 { font-size: var(--me-h5); color: var(--me-h5-fg, inherit); } :where(.me-doc) h6 { font-size: var(--me-h6); color: var(--me-h6-fg, inherit); } /* (every heading of a drawn page takes the note styles, as live editing does: H4 to H6 had neither size nor colour here) */
:where(.me-doc) a { color: var(--me-link-fg, var(--me-accent)); cursor: pointer; }
:where(.me-doc) a[data-wiki] { color: var(--me-wikilink-fg, var(--me-link-fg, var(--me-accent))); }
:where(.me-doc) strong { font-weight: var(--me-strong-weight, 700); color: var(--me-strong-fg, inherit); }
:where(.me-doc) em { color: var(--me-em-fg, inherit); }
:where(.me-doc) :is(strong em, em strong) { color: var(--me-strong-em-fg, var(--me-strong-fg, var(--me-em-fg, inherit))); }
:where(.me-doc) code { font-family: var(--me-mono); font-size: 0.9em; background: var(--me-code-bg); border-radius: 3px; padding: 0 2px; }
:where(.me-doc) pre { border: var(--me-line-w) solid var(--me-line); border-radius: 8px; padding: 1em 16px; background: color-mix(in oklch, var(--me-code-bg) 80%, transparent); font-size: 1em; line-height: 1.7; overflow-x: auto; } /* (the card live mode draws, on every drawn page: the preview, a note's card) */
:where(.me-doc) pre code { background: none; padding: 0; font-size: 1em; }
:where(.me-doc) blockquote { border-left: 3px solid var(--me-line); margin: 0 0 var(--me-p-gap, 1em); padding-left: 12px; color: var(--me-muted); }
:where(.me-doc) mark { background: var(--me-mark-bg); color: var(--me-mark-fg); }
:where(.me-doc) img, :where(.me-doc) video { max-width: 100%; height: auto; border-radius: var(--me-radius); }
:where(.me-preview) img { cursor: zoom-in; } :where(.me-preview) a[href] img { cursor: pointer; }
:where(.me-doc) li.task { list-style: none; margin-left: -1.3em; }
:where(.me-doc) li.task > input { margin-right: 0.4em; cursor: pointer; accent-color: var(--me-check, var(--me-accent)); }
/* A task's box as the app draws its checkbox, from the note's own tokens (its colour and roundness in Note styles): a note's card, drawn apart
   from the page, has it too. In the app the page's own checkbox rule draws it the same. */
:where(.me-doc) li.task > input[type="checkbox"] { appearance: none; display: inline-grid; place-content: center; box-sizing: border-box; width: 1.05em; height: 1.05em; vertical-align: -0.15em; background: var(--me-bg); border: var(--me-line-w) solid var(--me-faint); border-radius: var(--me-check-radius, 4px); }
:where(.me-doc) li.task > input[type="checkbox"]:checked { background: var(--me-check, var(--me-accent)); border-color: var(--me-check, var(--me-accent)); }
:where(.me-doc) li.task > input[type="checkbox"]:checked::before { content: ""; width: 0.75em; height: 0.75em; background: var(--me-bg); mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6 9 17l-5-5'/%3E%3C/svg%3E") center / contain no-repeat; }
:where(.me-doc) ul { list-style-type: var(--me-ul-type, disc); } :where(.me-doc) ol { list-style-type: var(--me-ol-type, decimal); }
:where(.me-doc) li.done { color: var(--me-faint); text-decoration: line-through; }
:where(.me-doc) hr { border: 0; border-top: var(--me-line-w) solid var(--me-line); }
:where(.me-doc) .callout { --me-callout: var(--me-blue); margin: 0 0 var(--me-p-gap, 1em); padding: 8px 14px; border: var(--me-line-w) solid color-mix(in oklch, var(--me-callout) 35%, transparent); border-radius: 8px; background: color-mix(in oklch, var(--me-callout) 8%, transparent); }
:where(.me-doc) .callout-title { font-weight: 600; color: var(--me-callout); }
:where(.me-doc) .callout-content { margin-top: 0.3em; } :where(.me-doc) .callout-content > * { margin: 0.3em 0 0; } :where(.me-doc) .callout-content > :first-child { margin-top: 0; } /* (as live mode: 8px, the title, 0.3em, the words, 8px) */
:where(.me-doc) .callout-blue { --me-callout: var(--me-blue); } :where(.me-doc) .callout-cyan { --me-callout: var(--me-cyan); } :where(.me-doc) .callout-green { --me-callout: var(--me-green); } :where(.me-doc) .callout-yellow { --me-callout: var(--me-yellow); } :where(.me-doc) .callout-orange { --me-callout: var(--me-orange); } :where(.me-doc) .callout-red { --me-callout: var(--me-red); } :where(.me-doc) .callout-purple { --me-callout: var(--me-purple); } :where(.me-doc) .callout-grey { --me-callout: var(--me-grey); }
:where(.me-doc) .callout-title { display: flex; align-items: center; margin: 0; padding: 0; } /* (a block, as before: the card keeps its spacing) */
:where(.me-doc, .me-live) :is(.me-callout-icon, .me-state-icon) { flex: none; width: 1em; height: 1em; margin-right: var(--me-pair-gap); vertical-align: -0.15em; } /* (on the words' line: it never makes the line taller) */ /* (an icon and its words: the shared room after the icon, its words in the span or after it) */
:where(.me-doc) details.callout > summary { list-style: none; cursor: pointer; display: flex; } :where(.me-doc) details.callout > summary::-webkit-details-marker { display: none; }
:where(.me-doc, .me-live) .me-callout-fold { flex: none; margin-left: var(--me-pair-gap); transition: transform 0.15s; } :where(.me-doc) details.callout:not([open]) .me-callout-fold, :where(.me-live) .me-callout-toggle.is-folded .me-callout-fold { transform: rotate(-90deg); }
:where(.me-live) .me-callout-toggle { display: inline-grid; place-items: center; margin-left: var(--me-pair-gap); color: var(--me-callout); cursor: pointer; vertical-align: middle; }
:where(.me-live) .me-callout-toggle .me-callout-fold { margin-left: 0; }
:where(.me-doc) .task-state { display: inline-grid; place-items: center; width: 1em; height: 1em; margin-right: 0.3em; vertical-align: -0.15em; }
:where(.me-doc) li.cancelled { color: var(--me-faint); text-decoration: line-through; }
:where(.me-doc) mark[class^="hl-"] { color: inherit; }
:where(.me-doc) .hl-red, :where(.me) .me-hl-red { --me-hl: var(--me-red); background: color-mix(in oklch, var(--me-hl) 26%, transparent); border-radius: 3px; }
:where(.me-doc) .hl-orange, :where(.me) .me-hl-orange { --me-hl: color-mix(in oklch, var(--me-yellow), var(--me-red)); background: color-mix(in oklch, var(--me-hl) 26%, transparent); border-radius: 3px; }
:where(.me-doc) .hl-yellow, :where(.me) .me-hl-yellow { --me-hl: var(--me-yellow); background: color-mix(in oklch, var(--me-hl) 26%, transparent); border-radius: 3px; }
:where(.me-doc) .hl-green, :where(.me) .me-hl-green { --me-hl: var(--me-green); background: color-mix(in oklch, var(--me-hl) 26%, transparent); border-radius: 3px; }
:where(.me-doc) .hl-blue, :where(.me) .me-hl-blue { --me-hl: var(--me-blue); background: color-mix(in oklch, var(--me-hl) 26%, transparent); border-radius: 3px; }
:where(.me-doc) .hl-purple, :where(.me) .me-hl-purple { --me-hl: var(--me-purple); background: color-mix(in oklch, var(--me-hl) 26%, transparent); border-radius: 3px; }
:where(.me-doc) .hl-pink, :where(.me) .me-hl-pink { --me-hl: color-mix(in oklch, var(--me-red), var(--me-purple)); background: color-mix(in oklch, var(--me-hl) 26%, transparent); border-radius: 3px; }
:where(.me-doc) .hl-gray, :where(.me) .me-hl-gray { --me-hl: var(--me-grey); background: color-mix(in oklch, var(--me-hl) 26%, transparent); border-radius: 3px; }
:where(.me-doc) .tag { color: var(--me-tag-fg); background: var(--me-tag-bg); border-radius: 4px; padding: 0 3px; }
.me.me-plain .cm-editor .cm-scroller { font-family: var(--me-mono); }
/* (preview mode: CodeMirror's own sheet keeps its editor shown, hidden attribute or not) */
.me.me-previewing .cm-editor { display: none !important; }
`;

/** The look of CodeMirror's own elements: given as an editor theme, which outranks CodeMirror's base sheet (a `:where` rule would not). */
export const CM_THEME: Record<string, Record<string, string>> = {
  "&": { backgroundColor: "var(--me-bg)", color: "var(--me-fg)", height: "100%" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--me-font)", lineHeight: "var(--me-line-height)", padding: "var(--me-pad) 0" },
  ".cm-content": { maxWidth: "var(--me-width)", margin: "0 auto", padding: "0 var(--me-pad)", caretColor: "var(--me-fg)", width: "100%", boxSizing: "border-box" },
  ".cm-line": { padding: "0" },
  // (the text cursor over all of the page where words go: its empty room under the last line, and the "Write, or press /" hint)
  ".cm-scroller, .cm-content, .cm-placeholder": { cursor: "text" },
  // (the line the cursor is in, tinted only while the note has the focus)
  ".cm-activeLine": { backgroundColor: "transparent" },
  "&.cm-focused .cm-activeLine": { backgroundColor: "color-mix(in oklch, var(--me-accent) 6%, transparent)", borderRadius: "4px" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--me-fg)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: "var(--me-select)" },
  // (a table cell's own editor, inside the note's: the note's selection colour too, never the editor's built-in one)
  "& .cm-editor.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, & .cm-editor .cm-selectionLayer .cm-selectionBackground": { backgroundColor: "var(--me-select)" },
  ".cm-panels": { backgroundColor: "var(--me-bg)", color: "var(--me-fg)", borderColor: "var(--me-line)" },
  ".cm-panels-top": { borderBottom: "var(--me-line-w) solid var(--me-line)" },
  // (Vim's and Helix's line under the note: the mode, the keys pending, the : command line; in the note's colours, kept to its width)
  ".cm-panels-bottom": { borderTop: "var(--me-line-w) solid var(--me-line)" },
  ".cm-vim-panel, .cm-hx-status-panel, .cm-hx-command-panel": { padding: "2px var(--me-gap)", fontFamily: "var(--me-mono)", fontSize: "0.85em", color: "var(--me-faint)", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  ".cm-vim-panel, .cm-hx-command-panel-flex, .cm-vim-panel span": { display: "flex", alignItems: "center", gap: "2px" },
  ".cm-vim-panel input, .cm-hx-command-input": { flex: "1", minWidth: "0", margin: "0", padding: "0", border: "0", outline: "none", font: "inherit", fontFamily: "var(--me-mono)", color: "var(--me-fg)", background: "transparent" },
  ".cm-panel.me-find": { padding: "var(--me-gap)", fontFamily: "var(--me-font)" },
  ".cm-searchMatch": { backgroundColor: "var(--me-mark-bg)" },
  ".cm-tooltip": { backgroundColor: "var(--me-bg)", color: "var(--me-fg)", border: "var(--me-line-w) solid var(--me-line)", borderRadius: "var(--me-radius)" },
  ".cm-tooltip-autocomplete > ul > li": { padding: "2px var(--me-gap)" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "var(--me-select)", color: "var(--me-fg)" },
  ".cm-completionDetail": { color: "var(--me-faint)", fontStyle: "normal", marginLeft: "var(--me-gap)" },
  ".cm-placeholder": { color: "var(--me-faint)" },
};

let injected = false;
/** Add the stylesheet to the document once. */
/**
 * How a drawn page looks (the preview, a table's cells, and any page drawn elsewhere from \`renderMarkdown\`, such as a note's card): the
 * rules of \`.me-doc\` and of a table's frame, taken from the editor's own sheet so there is one set. A page outside the editor sets its
 * colours and sizes with \`DOC_TOKENS\` on its \`.me-doc\` element.
 */
// (every rule that names a drawn page, `.me-doc`, wherever in its selectors: `:where(.me-doc, .me-live)`, `:where(.me-live, .me-doc)`,
// `:where(.me) x, :where(.me-doc) x` too. A card took only rules starting `:where(.me-doc)`, and its callouts' icons had no room before
// their words and no colour, its task states' icons no size, its tables no collapsed borders)
export const DOC_CSS = EDITOR_CSS.split("\n").filter((l) => /:where\([^)]*\.me-doc\b|^:where\(\.me-table-scroll\)/.test(l)).join("\n");
export const DOC_TOKENS = { light: LIGHT + SIZES, dark: DARK };

export function injectStyles(doc: Document = document): void {
  if (injected || doc.getElementById("me-styles")) return;
  injected = true;
  const s = doc.createElement("style");
  s.id = "me-styles";
  s.textContent = EDITOR_CSS;
  doc.head.append(s);
}
