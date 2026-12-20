# ADR 0211: the painting tool, a package of its own, switched off in one line of code

- Status: **accepted** (2026-12-20)
- Related: ADR 0002 (no graphics card needed), 0098 and 0209 (packages: the colour picker, the notes editor), 0123 (the panel dock), 0164 to 0170 (the Painting view of 0.28 to 0.36, removed in 0.37), 0205 (every action a command)

## Context

canvast's drawing is all vector. The owner asked for a painting tool of its own, mainly Krita's way of painting and not a copy of a photo
editor: a dedicated tool like the colour picker or the notes editor, easy to switch off if it causes problems, that integrates well and
respects the commands-first approach; panels first, small screens, a view of its own, a light recorder and layer versions; Krita's
Shortcut Composer and Docker Under Cursor built in. The Painting view of October failed on how it looked and worked, and on asking the
owner decision after decision; this one starts from good defaults and asks nothing technical. AI agents may paint strokes only in a test
setup. Concept Brute (seelnon/concept-brute) has no licence: its ideas are used, none of its code. Later the owner asked for selections
with Select opaque and its boolean modes, as Krita has, in the first version.

## Decision

- **A package, `src/painting/`**, that imports nothing of the app (`npm run check:painting`, in CI). Its one link is
  `src/ui/painting-host.ts`, which alone imports it, the first time the view opens (a dynamic import). The host gives icons, the colour
  picker, a dock of the view's own (`PanelDock` with its own layer ids) and where settings are kept.
- **On and off, for developers:** one line in the code, `painting` in `src/app/packages.ts`. False, the tab, the view, the panels, the
  commands and the Settings page are gone and the package is never read; paintings stay in the library and on canvases as pictures. It
  is a switch for maintenance, not for the person using the app: there is no setting. `#debug-no-painting` runs the app once without it,
  so the tests check that the rest works without it.
- **Commands:** every button, key, pie slice and stroke is an action of `PAINTING_ACTIONS`, run as the command `painting.<action>`. A
  stroke is one command with its points and pressures, when the pen lifts; the live preview of the same stroke is kept by it (a token),
  never painted twice. `paint` actions (stroke, fill, clear) are `refused` to outside callers except with `#debug` (a test setup).
- **Pixels in the 2D canvas**, which a graphics card runs when there is one and the processor otherwise: the same pixels either way, and
  ADR 0002 holds without a second engine. A WebGL path is not in this version; it can come behind the same session class if measuring
  asks for it.
- **Tiles of 256 px as versions** shared by the layer, undo (80 steps), redo and checkpoints (`tiles.ts`), counted and let go when none
  holds them; a change keeps only the squares it touched.
- **Strokes:** dabs at even steps along the points; paint brushes on a stroke sheet put on the layer once (opacity never built past);
  smudge and blur in place (the paint under the tip replaced by part of the new, with `destination-out` and `lighter`).
- **Files:** OpenRaster (`.ora`) in the library's Paintings folder; the timelapse's pictures inside it under `canvast/`.
- **The size rule of October stays:** a painting is measured in px, at most 8192 a side, with its own zoom limits.

## Consequences

- The app's bundle grows by about 110 KB; nothing of it runs until the view opens.
- Pen pressure cannot be given by a browser test: the engine's pieces are unit-tested, and strokes with pressure are sent as commands.
- Not in this version: liquify, the version tree with branches, transform, flood fill, gradients, assistants, symmetry, animation, other
  engines; checkpoints are not saved in the file; the view's keys are fixed.
