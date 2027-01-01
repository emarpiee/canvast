# ADR 0214 — The interface's words are not text to select, and a check keeps it so

- Status: accepted (1.4.599)
- Related: ADR 0205 (every action is a command: its guard in every test is the model for this one)
- Code: `src/ui/selectable.ts` (`SELECTABLE`, `selectGuard`), `src/styles.css` (the two rules after the field style), `scripts/check-selectable.mjs`, `tests/e2e/selectable-audit.ts`, `tests/e2e/selectable.spec.ts`, `tests/e2e/harness.ts`

## Context

The owner found the words of the Close dialog's choices (Save, *Saved into the library, then closed*, Discard, *Closed without its changes*) painted as a selection after a drag across them. The stylesheet set `user-select: none` on `body` only, and counted on it reaching every element. A probe in both test browsers showed that it does not reach a modal dialog: Chromium computes `text` for every element in one, Firefox `auto` with the dialog's words selectable, because the browsers' own styles start what is in the top layer again. A drag, a triple click and Shift+click then selected the words of every dialog the app opens.

## Decision

- **Every element is set, not only the page:** `:where(*) { user-select: none }`, then one rule for the places whose words can be selected and all inside them. Nothing relies on inheriting the page's value.
- **Only what takes typing or copying can be selected (`SELECTABLE`):** a text field (an `<input>` that takes words: not a tick box, radio, slider, colour, file or button) and `<textarea>`; what is edited in place (`contenteditable`: the text tool's box, the notes editor, a note's table cell); a note's preview (the person's own words, read and copied as a page is); the Library's file facts (`.asset-more dd`, a hash to copy); and an element marked `data-selectable="<why>"`. Help sentences' `<code>` and the licences' `<pre>`, selectable before, are interface words now.
- **Three checks, each a failure that stops the work:**
  - `npm run check:selectable` (`npm run build`, `npm run release`, CI): the `:where(*)` rule is there, the selectable rule is `SELECTABLE` word for word, no other rule in the stylesheet or in a package's styles makes words selectable unless it is one of a short list of text fields and editors, each with why, no code sets `user-select` on an element, and every `data-selectable` says why.
  - In `#debug` (every test), `selectGuard` reports a selection of words outside `SELECTABLE` and a press on an element whose words could be selected; the E2E harness fails the test that made one, and at the end of every test it looks at everything shown (`selectableProblems`), in every project.
  - `tests/e2e/selectable.spec.ts` opens the parts a test rarely leaves open, in every area (the canvas and its context menu, vectors, a balloon and a comic page, the command palette, the workspace menu, the dialogs, the Library, the notes, the boards, every page of Settings, the painting view's panels, a pie, the Close dialog), and tries to select their words with the mouse, in Chromium and Firefox.

## Given up

- `dialog { user-select: none }` alone: it fixes the dialogs found, and the next surface the browsers start again (a popover, a fullscreen element) would be selectable again.
- Preventing `selectstart` in script: it also stops the fields and editors unless every one is excluded by hand, and a press that moves focus can still select.
