# painting

canvast's painting tool: painting with pixels, in a view of its own, with brushes that follow the pen, paint that smears and blends, layers, selections, checkpoints and a timelapse. It is a package of its own that knows nothing of the app it is in: it can be switched off, taken out or replaced as one piece.

**Contents:** [What it has](#what-it-has) · [The host](#the-host) · [Actions](#actions) · [How it paints](#how-it-paints) · [Files](#files) · [Tests](#tests)

## What it has

| | |
| --- | --- |
| Brushes | Twelve: hard and soft round, pencil, ink, airbrush, marker, flat, chalk, and the smudge brushes wet paint, smear and blend, and blur. Any of them erases with its tip |
| Pen | Pressure through a curve the painter bends, a stabilizer (a lazy string with a dead zone), coalesced pointer events, the palm left out while a pen is used |
| Layers | Paint layers and groups (a group with normal blend and full opacity passes through), sixteen blend modes, opacity, lock, lock transparency, merge down |
| Selections | Rectangle, ellipse, freehand; Select opaque; replace, add, subtract, intersect; painting, fill and clear stay inside |
| History | Undo and redo of every change (80 kept); checkpoints of a layer |
| Timelapse | A small picture every few strokes; a GIF (its own writer, `gif.ts`) or a video (the browser's MediaRecorder) |
| Quick controls | The pop-up palette, the brush and panel pies, held keys, size by dragging, view turn and mirror |

## The host

The app gives it what it needs through `PaintingHost` (`app.ts`): icons by name, the colour picker, a way to show a panel under the pointer, where its settings are kept, a line for the person, and `runCommand`. canvast's host is `src/ui/painting-host.ts`; it docks the panels the package makes (`PaintingApp.panels`), saves and opens files, and leaves all of it out when its line in `src/app/packages.ts` is `painting: false` (for maintenance: there is no switch for the person using the app).

The view is styled by the host's stylesheet (canvast's `src/styles.css`, the `.pt-` classes), with its theme's colours.

## Actions

Every button, key, pie slice and stroke sends an action to the host (`runCommand`), which runs it as the command `painting.<action>` and calls `act` back. The list is `PAINTING_ACTIONS` (`actions.ts`): each action's title, hint, options, icon and kind. A stroke is one action with its points and pressures, sent when the pen lifts; while it is drawn the view paints a preview of the same stroke, which the action then keeps (its `token`), so nothing is painted twice. `paint` actions (strokes, fill, clear) are for people: the host refuses them to outside callers except in a test setup.

## How it paints

| | |
| --- | --- |
| Pixels | The browser's 2D canvas, which the graphics card runs where there is one and the processor otherwise: the same painting everywhere |
| Strokes | Dabs at even steps along the points (`stroke.ts`), the same dabs for the same points. Paint brushes draw on a sheet of their own, shown over the layer and put on it once when the pen lifts, so a stroke never builds up past its opacity. Smudge and blur work on the layer, dab by dab, replacing the paint under the tip by part of the new |
| Dabs | Each dab's coverage over a box of pixels, and for a dab with no texture, noise or colour of its own its laying down on the stroke, come from loops written in Rust (`native/dab`, built into `native/dab.wasm`, loaded by `native-dab.ts`; ADR 0213), one a tip kind, with the very values of the tip's own `at` (`tests/unit/painting-native-dab.test.ts`); a tip with no loop, or before it is loaded, is read in JavaScript |
| Tiles | Each layer's squares of 256 × 256 px are kept as versions (`tiles.ts`), shared by the layer, undo, redo and checkpoints, and let go when none holds them |
| Drawing | All visible layers are drawn into one picture, only in the box a stroke changed; the view draws that picture turned, mirrored and zoomed |

## Files

| | |
| --- | --- |
| OpenRaster | `ora.ts` reads and writes `stack.xml`; `file.ts` makes a painting's parts (a PNG per layer, the merged picture, a thumbnail) and a painting from a file's parts. The host zips and unzips |
| Its extras | The timelapse's pictures under `canvast/`, which other programs skip |

## Tests

`tests/unit/painting.test.ts` (curves, dabs, the stabilizer, tiles, the GIF writer read back, OpenRaster read back, the actions) and `tests/e2e/painting.spec.ts` (the view in a browser). `npm run check:painting` fails when a file here imports from outside this folder, or a file of the app other than its host imports it.
