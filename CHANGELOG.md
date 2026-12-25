# Changelog

## 1.4.398 — A pen is pressed until it is lifted, everywhere (2026-12-26)

- **Fixed:** on a system that passes a tablet's pen on as hovering while it is pressed (no button held, no pressure), drags with the pen stopped once it left what it pressed (sliders, the colour picker's hue, a panel's or tab's edge) or did nothing at all (the colour picker, painting): from its press to its lift a pen now counts as pressed and is followed wherever it goes, in the whole app ([Painting](MANUAL.md#painting)).

## 1.4.397 — Tablet Tester shows the pen's number and hold (2026-12-26)

- **Changed:** the Tablet Tester's log also says each pointer's number and whether the app still holds it while pressed, to tell why a pen's drags stop when it leaves what it pressed ([Painting](MANUAL.md#painting)).

## 1.4.396 — A pen with no pressure paints (2026-12-26)

- **Fixed:** in the painting tool, a pen that sends a pressure of 0 while pressed (on some systems no pressure reaches the app) paints at full pressure, as a mouse does, until it sends a pressure; its strokes painted nothing ([Painting](MANUAL.md#painting)).

## 1.4.395 — Pen presses no longer stop in the painting tool (2026-12-26)

- **Fixed:** in the painting tool, a pen or finger that the system reports as touch could stop painting for good: a lift taken by a tool (Fill, Move, Transform, a mirror or guide handle and others) left the finger counted as still down, so the next press became a pinch and later ones were ignored while the cursor still moved ([Painting](MANUAL.md#painting)).

## 1.4.394 — Picture tip size and emboss layers (2026-12-26)

- **Fixed:** a picture tip's size is its picture's longer side at its scale, as in the original (it was its width); a tall tip's masked brush, sized as a part of it, came out much smaller, cutting brushes such as RGBA Impasto-details to its shapes ([Painting brushes](MANUAL.md#painting-brushes)).
- **Changed:** an Emboss with Variable Depth filter layer or mask is worked out only round a change, same pixels; with one, each stroke drew the whole painting again ([Painting layers](MANUAL.md#painting-layers)).

### For developers

- `FilterDef.layerMargin` and `FilterIO.whole`: on a layer or mask a filter is its result over the whole painting, so a filter whose own result depends on the box reads only what that needs.

## 1.4.393 — Layer styles only round the paint (2026-12-26)

- **Changed:** a layer style's effects are worked out only round the layer's paint and as far as they reach, as in the original, same pixels; a big painting with styled layers of a few strokes each worked them out over the whole painting ([Painting layers](MANUAL.md#painting-layers)).

### For developers

- `drawStyled` shrinks its box to the paint's bounds plus the style's reach (not with a whole-layer style, nor a mode that takes away what is under where it is clear: `changesUnderClear`, shared with `blendLayer`).
- Brush compare: steady copies of Impasto-details (no scatter, size, ratio or rotation), with its masking brush steady or at full size.

## 1.4.392 — Blurs skip empty parts (2026-12-26)

- **Changed:** a blur, sharpen or other kernel filter (on a filter mask, a filter layer or from the Filters menu) skips the parts of a layer with nothing in them, same pixels; a big painting with blurred layers of a few strokes each took minutes to open ([Painting layers](MANUAL.md#painting-layers)).

## 1.4.391 — Ratio squashes picture tips (2026-12-26)

- **Fixed:** a brush's Ratio option now squashes a picture tip as it does a round one, as in the original; picture tips kept their full height, so brushes such as the RGBA Impasto ones painted taller dabs and scattered them further ([Painting brushes](MANUAL.md#painting-brushes)).

## 1.4.390 — Faster layer style outlines (2026-12-26)

- **Changed:** a layer style's Stroke is worked out with plain loops, same pixels, less waiting in a painting with styled layers ([Painting layers](MANUAL.md#painting-layers)).

## 1.4.389 — Blur and sharpen layers by the box (2026-12-26)

- **Changed:** a filter layer that reads round each pixel (a blur, a sharpen) is worked out only round a change, as far as it reads, as in the original; each change of a painting with one redrew all of it, so a big painting froze on opening and at every stroke ([Painting layers](MANUAL.md#painting-layers)).

### For developers

- `drawComp` draws on a sheet as far round the box as the filter layers reach (`filterLayersReach`) and puts only the box on the picture; `underIn` makes each kept square the same way; `needBox` grows a group by its filter layers' reach; `grown` adds their reach. Test: the kept-picture test paints under a blur layer and compares with the whole painting drawn again.

## 1.4.388 — Brush curves read as the original's (2026-12-26)

- **Fixed:** a brush setting whose sensors each have their own curve now gives a sensor without one a straight curve, as the original does; it took the shared curve, so a setting mixing, say, random and pressure (such as the RGBA Impasto-details size) came out different ([Painting brushes](MANUAL.md#painting-brushes)).

### For developers

- Brush compare: copies of Impasto-details with its rotation, scatter or ratio off.

## 1.4.387 — Transform masks and moved clones by the box (2026-12-26)

- **Changed:** a layer with a transform mask, and a moved clone layer, are drawn only where a change shows, as in the original (the part of the layer that lands there, worked back through the move); each change of a painting with them redrew all of it, so every stroke of a big painting waited ([Painting layers](MANUAL.md#painting-layers)).

### For developers

- `needBox` (the part of a layer to make for a box: its style's and filter masks' reach, and its transform masks worked back) replaces `needOf` in `drawStack`; `grown` adds where transform masks and moved clones carry a change; `wide()` keeps only filter layers that read round. Test: the kept-picture test paints on a layer with a transform mask and compares with the whole painting drawn again.

## 1.4.386 — Quick layer thumbnails (2026-12-26)

- **Changed:** the Layers panel's small pictures of groups, clone, fill and filter layers (and a checkpoint's picture) are made from a small copy of the painting, as the original makes them from what it keeps; in a big painting they were put together at full size after each change, which froze the app for many seconds after a stroke or on opening ([Painting layers](MANUAL.md#painting-layers)).

### For developers

- `Painting.layerPictureSmall(id, k)`: a layer's picture from a copy of the painting `k` times its size (pixel layers by `drawSmall`, clone and transform moves scaled), kept until a revision or the layers' look changes; `remade` takes how a pixel layer is drawn (`own`).

## 1.4.385 — Painting inside groups (2026-12-26)

- **Changed:** painting on a layer inside a group draws the group's layers under it once, then only the painted layer and those over it, as the original keeps each group's own picture; a big painting with many layers in a group no longer slows each stroke down ([Painting layers](MANUAL.md#painting-layers)).

### For developers

- `Painting.inner`: what is kept under the painted layer one level down (two groups at most, warmed while idle); `innerUsed` and the state's `under.inner` count its use. Test: the kept-picture test paints inside a group and compares with the whole painting drawn again.

## 1.4.384 — Faster layer styles and blurs (2026-12-26)

- **Changed:** layer styles (shadows, glows, strokes) and blurs skip the empty parts of a layer, with the same pixels: a big painting with styled layers opens and paints with less waiting ([Painting layers](MANUAL.md#painting-layers)).

### For developers

- `dilate` counts the painted rows within reach of each column and skips empty windows and solid pixels; `lineConvolver` skips lines and channel pairs with nothing in them. Checked against the old code on 1320 random cases: no pixel differs.

## 1.4.383 — Grey lightness brush tips (2026-12-26)

- **Fixed:** a brush tip of greys kept with colour channels (as many lightness brushes are, such as palette-knife brushes) paints by its Brush mode, lightness map included, as in the original; it was painted as a plain mask, so those brushes came out thin and patchy ([Painting brushes](MANUAL.md#painting-brushes)).

## 1.4.382 — Texture strength as the original's (2026-12-26)

- **Fixed:** a brush whose texture strength is switched off (such as the RGBA Rock brush) paints its texture at full strength, as in the original; it was tied to pen pressure, so a light stroke lost most of its paint to the texture ([Painting brushes](MANUAL.md#painting-brushes)).

## 1.4.381 — Big paintings with layer styles (2026-12-26)

- **Fixed:** a painting with layer styles (shadows, glows, outlines) or filter masks no longer stops the app for minutes when it opens or when you paint: each change is drawn again only as far round it as the effects reach, and a style is worked out only there, as the original does; before, any such layer made every stroke redraw the whole painting ([Painting layers](MANUAL.md#painting-layers)).

### For developers

- Two vector tests open the command palette with Ctrl+Enter, its key since 1.4.371.

## 1.4.380 — Brush textures found by name (2026-12-26)

- **Changed:** a brush's paper texture is found by its file's name among the brushes brought in, as in the original, even when its preset names it by a folder on its maker's computer; the copy kept inside the preset is used only when no texture of that name is there ([Painting brushes](MANUAL.md#painting-brushes)).

## 1.4.379 — Upright pen direction (2026-12-25)

- **Fixed:** a brush that turns or mirrors by the pen's tilt direction (such as the RGBA Rock brush) now lies as in the original when the pen is held upright or a mouse paints: the direction is taken as 3 o'clock, not 6 ([Painting brushes](MANUAL.md#painting-brushes)).

### For developers

- The brush comparison also paints copies of a preset with one setting off (`scripts/brush-compare/variants.json`), to find which setting paints apart from the original's.
- `Bench KRA` opens the big test painting once per kind of layer, each on its own machine, with a time limit, the memory read every 5 s, and a profile kept even when the open never ends.

## 1.4.378 — Room beside names (2026-12-25)

- **Fixed:** the On-Canvas Brush Editor has room between the brush's picture and its name, and shows a preset's own picture whole ([The Painting view](MANUAL.md#the-painting-view)).
- **Fixed:** on the painting's top bar, the word *Blending* no longer touches the gradient swatch before it ([The Painting view](MANUAL.md#the-painting-view)).

## 1.4.377 — Deep layers keep their buttons (2026-12-25)

- **Fixed:** in a narrow Layers panel, layers deep in groups keep their name and their buttons (lock, pass-through, alpha lock): the indent narrows instead of pushing them out of sight ([Painting layers](MANUAL.md#painting-layers)).

## 1.4.376 — The modified mark on a painting's tab (2026-12-25)

- **Fixed:** the Brush Preset History has room between each brush's picture and its name ([The Painting view](MANUAL.md#the-painting-view)).
- **Fixed:** a painting's tab shows its modified mark (*) as soon as you paint; it showed only after the painting was opened again, switched to or saved ([The Painting view](MANUAL.md#the-painting-view)).

## 1.4.375 — Brush pictures in the pies, a steady Brushes panel (2026-12-25)

- **Fixed:** the pies and the Brush Preset History show each brush's own picture, as the Brushes panel does, instead of a stroke in the colour in use (one of them was blank) ([Painting brushes](MANUAL.md#painting-brushes)).
- **Fixed:** the Brushes panel no longer blinks and jumps back to the top when a brush is picked for the first time; any redraw keeps its scroll ([Painting brushes](MANUAL.md#painting-brushes)).
- **Fixed:** a short list of brushes (one tag) keeps its cards' size from the top, instead of stretching them tall to fill the panel ([Painting brushes](MANUAL.md#painting-brushes)).

## 1.4.374 — Rename a painting, clear its recent list, the brush in use in the theme's colour (2026-12-25)

- **Added:** **File › Rename…** in the painting gives the open painting a new name; a saved one is renamed in the Library, as the Library's Rename does ([Saving paintings](MANUAL.md#saving-paintings)).
- **Added:** the painting's start page (no painting open) has a **Clear** beside its *Opened lately* list ([Saving paintings](MANUAL.md#saving-paintings)).
- **Changed:** the ring around the brush in use takes the theme's colour, deeper and stronger, instead of one blue for every theme ([Painting brushes](MANUAL.md#painting-brushes)).

## 1.4.373 — One file for the browser (2026-12-25)

- **Removed:** `canvast-lite.html`, the second copy of the browser app: with no integration left it was the same app as `canvast.html`. Releases now carry `canvast.html` alone, and the website's Try it page opens it directly ([The browser version](MANUAL.md#the-browser-version))

### Before you update

- A saved link to `canvast-lite.html` stops working after the next release: download [`canvast.html`](MANUAL.md#the-browser-version) instead. It is the same app and opens the same work: the browser keeps it, not the file (see [Where the data lives](MANUAL.md#where-the-data-lives)).

### For developers

- `npm run build:lite`, `scripts/lib/editions.mjs` and the Try it page's edition choice are gone; the integrations a build carries are `INTEGRATIONS` in `scripts/build.mjs`. The test snapshot and `npm run release` build and check one file.

## 1.4.372 — The file chooser's search stays (2026-12-25)

- **Fixed:** in the library chooser (open a painting, a texture, a thumbnail…), the search box scrolled away with a long list; only the list scrolls now ([The Library](MANUAL.md#the-library))

## 1.4.371 — One key for the command palette (2026-12-25)

- **Changed:** the command palette opens with `Ctrl`+`Enter` everywhere, as in the painting; `/` no longer opens it ([The interface](MANUAL.md#the-interface-settings-and-keys))
- **Fixed:** a pie being edited closed by itself (its key let go while a field of it had the focus, then the window lost the focus); it stays until it is accepted ([Painting](MANUAL.md#the-painting-view))
- **Changed:** text on the canvas is finished with `Esc` (no longer `Ctrl`+`Enter`), and the canvas search ticks a result with `Alt`+`Enter` ([The interface](MANUAL.md#the-interface-settings-and-keys))

### For developers

- `npm run check:components` fails when a part of the app other than the palette takes `Ctrl`+`Enter`.

## 1.4.370 — Built-in resources kept; the wheel's size (2026-12-25)

- **Fixed:** the brushes, palettes, gamut masks, patterns, gradients and brush tags that come with the app could be deleted; their Delete is greyed out with why, everywhere it shows ([Painting](MANUAL.md#the-painting-view))
- **Fixed:** the Colour panel's wheel came back smaller after switching to the disc and back, until the panel was resized; every wheel keeps its size ([Painting](MANUAL.md#the-painting-view))

## 1.4.369 — Painting panels and shared looks (2026-12-25)

- **Fixed:** on a vector layer in the painting, the tool rail showed the canvas's tool (Select stayed lit while the Shape tool drew) and the shape and pen groups never opened; the rail follows the vector layer's tools now ([Painting](MANUAL.md#the-painting-view))
- **Fixed:** the Brushes panel's list stopped after a few rows and left the panel empty; it fills the panel and scrolls ([Painting](MANUAL.md#the-painting-view))
- **Changed:** the brush in use is marked by a thick blue ring and a blue tint, clear among the white cards in any theme ([Painting](MANUAL.md#the-painting-view))
- **Changed:** a group in the Layers panel folds or opens from its arrow, the gap after it or its picture; a deep layer keeps its indent when the panel is narrow, its name gives way ([Painting](MANUAL.md#the-painting-view))
- **Changed:** the toolbox's Icon size is one slider in its right-click menu, in place of a list of sizes ([Painting](MANUAL.md#the-painting-view))
- **Changed:** the pressure switches of Opacity and Size stand before their own names on the bar ([Painting](MANUAL.md#the-painting-view))
- **Fixed:** a pressed button under the pointer turned dark with a dark icon; every button, tab and row that is on keeps its fill, a step deeper, everywhere in the app ([The interface](MANUAL.md#the-interface-settings-and-keys))
- **Fixed:** a row that scrolls sideways (a panel's tabs, a strip of colours) needed Shift and the wheel; the plain wheel scrolls every such row in the app ([The interface](MANUAL.md#the-interface-settings-and-keys))
- **Fixed:** some number fields (the gamut mask's turn) could only be typed in; every number field in the app is dragged left or right to change it, and the mask's turn is named ([The interface](MANUAL.md#the-interface-settings-and-keys))
- **Fixed:** a drag on the Colour disc stopped where it left a gamut mask's shapes; it follows the pointer along their nearest edge ([Painting](MANUAL.md#the-painting-view))

### For developers

- `npm run check:components` (run by the build) fails on a button that is on with the accent and has no hover in the shared rule, on a menu that lists a size's values as rows in place of a slider, and when the app-wide wheel or number scrub is no longer installed or a row adds its own sideways wheel.
- Brush compare (`.github/workflows/brush-compare.yml`, on a push of a `compare/…` branch): each default preset painted in the original and in canvast over the same picture, side by side and measured (`scripts/brush-compare/`).
- `scripts/look-docks.mjs`: each painting panel in its dock at an ordinary window height, and the Layers panel narrow with groups five deep.

## 1.4.368 — PhotoCraft removed (2026-12-25)

- **Removed:** PhotoCraft, the photo editor built into the full edition and the desktop app, with its tab, *Edit in PhotoCraft* buttons and menu rows, its commands and its Settings tab (ArtCraft › PhotoCraft), so canvast's own painting tool is the one place to paint ([The Painting view](MANUAL.md#the-painting-view))

- **Added:** a quick colour pick as the original's keys: `Ctrl`+click takes the colour under the pointer from the whole picture, `Ctrl`+`Alt`+click from the current layer, and the right button sets the second colour, with a brush, a shape, Fill or Gradient ([Painting](MANUAL.md#the-painting-view))

- **Fixed:** a panel locked in place did not open under the pointer from its key; it opens there and goes back to its locked place after ([Painting](MANUAL.md#the-painting-view))

- **Fixed:** a panel opened under the pointer forgot the size it was given there and opened again at its docked size; it keeps its own size now ([Painting](MANUAL.md#the-painting-view))

- **Added:** every action of the Painting view is in the command palette, as the original's action search: each menu row, each tool, brush preset and blending mode, and the commands that need a value ask for it ([Painting](MANUAL.md#the-painting-view))

- **Changed:** the Painting view's default brushes are Krita's own default presets (82 of them, with their pictures and tags: Basic, Pencil, Ink, Marker, Bristles, Wet, Blender Blur and Smear, Adjust, Pixel Art, Textures, Stamps…), in place of the 12 made for the app, so Blur, Smear and the others paint as Krita's do ([Painting](MANUAL.md#painting))
- **Docs:** the Painting view is said to be based on Krita, with Krita's licence and the default brushes' CC0 licence in the notices ([Licence](MANUAL.md#licence))

- **Fixed:** the brush in use was hard to see in the Brushes panel; its card is tinted and ringed in the accent inside and out ([Painting](MANUAL.md#painting))

- **Changed:** the Brushes panel holds only the tags, the brushes and the search, as Krita's: size and opacity are on the bar, a brush's curves in the brush editor, and the pressure curve for every brush in the new **Tablet Settings** (the Settings menu) ([Painting brushes](MANUAL.md#painting-brushes))

- **Fixed:** the gamut mask works as Krita's: it is shown over the Colour panel's *Colour disc* too (only the colours inside it can be taken there, with the mask's switch and turn over the disc, shown with the disc only), turned with the disc's hues so it always covers the same colours, and Krita's six default masks come with the app ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed:** the pressure curves (Tablet Settings, the brush editor, Curves) are drawn sharp at any size ([Painting brushes](MANUAL.md#painting-brushes))
- **Fixed:** Ctrl+Enter opens the command palette in the Painting view too, and Ctrl with the right button takes the second colour instead of opening the pie ([Painting](MANUAL.md#painting))

- **Changed:** the timelapse as Krita's Recorder: its pictures at the painting's own size at first (Half or Quarter to choose) with a Quality setting, and one **Export…** window (video or GIF, frame rate, the finished painting shown first and held at the end, its size and the Library folder it goes to, kept for next time) ([Timelapse](MANUAL.md#timelapse))

- **Fixed before release:** the brush pies were empty with the new default brushes: red now holds Krita's *★ My Favorites*, green *Sketch* and blue *Paint* (a pie set to the old tags is moved over) ([Quick keys](MANUAL.md#quick-keys))

### Before you update

- PhotoCraft is gone
- The 12 brushes made for the app are no longer listed: a brush you had picked, and its size, opacity and blending, go to the nearest Krita preset.: a document open in it is lost, so save it first. Its own preferences and presets kept in the workspace are no longer used; files it saved stay in the Library.
- `canvast.html` and `canvast-lite.html` are now the same app; both are still released so links keep working.

### For developers

- `src/painting/default-brushes.bundle` is made once by `scripts/painting/default-brushes.mjs` from Krita's `Krita_4_Default_Resources.bundle` (CC0) and carried in the built file (about 1.1 MB); the host reads it as a bundle of the resource index.
- `src/artcraft/`, `scripts/artcraft/`, the PhotoCraft workflow, specs, unit tests and pictures are removed; the editions list no integration; the `artcraft` test group is gone and `tests/shots/artcraft.shot.ts` is `interface-bars.shot.ts` (its view buttons picture is taken again).

## 1.4.367 — Colour panel and docks (2026-12-25)

- **Fixed:** the Transform tool's box: the canvas's turn cursor (no small green mark), the box stays whole while dragged, and a tag shows the angle while turning or the size in pixels while scaling ([Painting](MANUAL.md#the-painting-view))
- **Fixed:** the Move tool left the selection's outline behind while it dragged the selected paint; the outline goes with it ([Painting selections](MANUAL.md#painting-selections))
- **Changed:** the top button of the painting view says *Paint* ([The Painting view](MANUAL.md#the-painting-view))
- **Changed:** in the painting Layers panel, the tick and the eye keep their column at every depth; the arrow, the picture and the name step in after them, with a line under each group's arrow down past what is in it ([Painting layers](MANUAL.md#painting-layers))
- **Changed:** the brush's pressure switches for opacity and size are on the top bar, beside their sliders; on, the slider splits in two at its own width: the value and the part left at the lightest pressure (they were at the end of the Brushes panel's rows) ([Painting brushes](MANUAL.md#painting-brushes))
- **Changed:** the painting Colour panel's model and layout lists sit beside the two colour squares; its numbers and saved colours take the panel's width; the image colours' ⟳ comes before them ([Painting brushes](MANUAL.md#painting-brushes))
- **Fixed:** the Colour panel's strips were cut at their edges (the standing one under its scrollbar, the lying one against it); a strip that scrolls sideways, and the saved colours, scroll with the plain mouse wheel ([Painting brushes](MANUAL.md#painting-brushes))
- **Fixed:** at some panel sizes the colour picker kept changing its layout without stopping; it settles on the smaller of the two layouts ([Painting brushes](MANUAL.md#painting-brushes))
- **Fixed:** a docked panel could be made smaller than its content (the Colour panel cut under its ring); each keeps its least size and a short dock scrolls ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed:** a panel dropped at a dock's edge beside docked panels went under them; it sits beside the one at that height, as the preview shows ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed:** `Shift` and a drag sized the brush only with the brush tools; the shape tools on a paint layer size it too ([Painting brushes](MANUAL.md#painting-brushes))
- **Fixed:** the canvas Bookmarks and Tags lists end as far from the right as they start from the left, as Layers; the painting Layers panel's colour labels are spaced ([Painting layers](MANUAL.md#painting-layers))

## 1.4.366 — Brush textures and the colour square (2026-12-25)

- **Fixed:** in the painting Colour panel, *Square and slider* fills its room as the original's (the panel's width and the height left), with no empty sides or gaps; the numbers and the colour code beside it keep one row each ([Colour picker](MANUAL.md#the-colour-picker))
- **Fixed:** a brush texture paints as the original's: a scaled pattern is resized smoothly (it was blocky), and a random offset puts each stroke anywhere across the pattern in place of the set offset (it was added to it, only up to the slider's end) ([Brush texture](MANUAL.md#painting-brushes))

## 1.4.365 — Brushes from any bundle (2026-12-25)

- **Fixed:** brought-in brushes read as the original saves them, from any bundle: MyPaint presets (kept in base64), particle, grid and deform presets with no tip, and SVG tip pictures (a round tip stood in) ([Painting brushes](MANUAL.md#painting-brushes))
- **Added:** brushes keep and paint their *Update Between Dabs* spacing setting, as the original's, for every brush that has it, with its tick on the Spacing page ([Painting brushes](MANUAL.md#painting-brushes))

## 1.4.364 — Your colour panel and menu feedback (2026-12-25)

- **Changed:** the Colour panel's history's colours are spaced as the saved ones and never cut at the edges; the square and the parts under it are one column in the middle ([Painting](MANUAL.md#painting))
- **Fixed:** HSY' showed its third number as L; it is Y (luma). Every colour model's letters are its own now, and a test checks each model's letters and what its third number measures ([Colour picker](MANUAL.md#the-colour-picker))
- **Added:** each colour model in the list has a few words after its name and, on hover, what it is good for ([Colour picker](MANUAL.md#the-colour-picker))
- **Added:** Settings › Painting › Clipping: a layer that inherits alpha shows through everything under it in its group (the original's way) or only the layer right under it, as most painting programs and PSD files ([Painting](MANUAL.md#painting))
- **Fixed:** a menu that stays open (the Layers panel's settings) jumped to the window's corner when one of its switches was clicked ([Painting](MANUAL.md#painting))
- **Changed:** a panel in tabs shows its name once, on its tab ([Painting](MANUAL.md#painting))
- **Changed:** one tick for what is chosen in every list of the app (menus and dropdowns, in painting, the canvas, notes and the Library): at the row's right end in the accent; a chosen row no longer looks like the row under the pointer, and a check fails on any other tick ([The interface](MANUAL.md#the-interface-settings-and-keys))
- **Changed:** the Colour panel's buttons (sliders, eyedropper, settings, turn back) sit in its title bar, as the Layers panel's, in the same size and colour as every panel's own buttons; with title bars off, a panel's own buttons keep a thin row instead of disappearing ([Painting](MANUAL.md#painting))
- **Changed:** the painting's Reference Images tool has canvast's own selection box: the same square handles and round turn handle, turning just outside a corner, the tag naming what a handle does, a double-click on the turn handle straightening it, and the canvas's keys (`Shift` turns in 15° steps and keeps the shape, `Alt` sizes from the middle; one shared drawing and one key rule for every selection box) ([Painting](MANUAL.md#painting))
- **Changed:** the painting's Transform tool (Free) draws canvast's one selection box: the same handles, a round turn handle, and its turn point in the same colours; `Shift` turns in the canvas's 15° steps ([Painting](MANUAL.md#painting))
- **Changed:** the Brushes panel's pressure switches are small buttons at the end of the Size and Opacity rows, as compact as the top bar ([Painting](MANUAL.md#painting))
- **Changed:** tooltips are the theme turned over (light on the dark theme, dark on the light one), so they stand out over any bar or canvas ([Painting](MANUAL.md#painting))
- **Changed:** a painting panel's scrollbar sits in its edge's spacing: the words end as far from the right edge as they start from the left ([Painting](MANUAL.md#painting))
- **Fixed:** a painting at 100 % is drawn on whole screen pixels whatever the view's size (it could fall half a pixel off and look soft) ([Painting](MANUAL.md#painting))
- **Fixed:** the canvas Layers panel's rows start where its filter field does and its scrollbar sits in the right edge's room, not beside the rows ([The interface](MANUAL.md#the-interface-settings-and-keys))
- **Fixed:** animated brush tips (`.gih`) painted only their first picture: each dab now paints the picture the tip's header picks (in turn, at random, by direction, pressure, tilt or speed), as the original's, so thick-paint brushes with their light drawn in follow the stroke ([Painting](MANUAL.md#painting))
- **Added:** Painting view panels side by side (a panel dropped on another's left or right part splits it, with a splitter between them) and a dock above the painting, as the original's ([Painting](MANUAL.md#painting))
- **Added:** the Transform tool and reference images snap as the shape tools do (grid, guides, the image's bounds and centre), `Ctrl` while dragging for none, canvast's one key rule for a selection box ([Painting](MANUAL.md#painting))
- **Changed:** every window of the Painting view has one layout: its title and buttons stay, what is between them scrolls; Configure Toolbars and Resource libraries' lists look as every list ([Painting](MANUAL.md#painting))
- **Changed:** floating panels and the Painting view's windows stay whole inside the view, moved or sized, never past its edges ([Painting](MANUAL.md#painting))
- **Added:** the Brushes panel's title bar has the Brush editor button, as the top bar ([Painting](MANUAL.md#painting))
- **Added:** pies of your own from Settings › Painting › Pies: **New pie** of any kind (brush presets, tools, blending modes, actions, colours, opacity, brush size) with its name, and **Show all** to rename or delete yours ([Painting](MANUAL.md#painting))
- **Added:** the Pick transform tool modes pie (the Transform tool in Free, Perspective, Warp, Cage, Liquify or Mesh), and the Pick misc tools pie holds Crop, Reference Images, Gradient, Multibrush and Assistant, as the original plugin's fixed pies ([Painting](MANUAL.md#painting))
- **Added:** a double-click on the rotate handle turns what is selected straight again ([Keyboard and pointer reference](MANUAL.md#keyboard-and-pointer-reference))
- **Added:** with no painting open, a start page: a new painting, one to open, and the paintings opened lately ([Painting](MANUAL.md#painting))
- **Fixed:** the only open painting could not be closed: its tab stays, with its ×; its name is no longer shown a second time in the top bar ([Painting](MANUAL.md#painting))
- **Changed:** the Panels menu shows each panel's own icon and what it is for ([Painting](MANUAL.md#painting))
- **Changed:** the Layers panel's find row is at its top: the colour labels, then the name to find, then the layer's blending and opacity ([Painting](MANUAL.md#painting))
- **Changed:** curves (pressure, a brush's sensors, a filter's) show their end points whole; the Filter menu's groups name their first filter and how many more, on one line; every menu's names stand out from their descriptions ([Painting](MANUAL.md#painting))

### Before you update

- The painting's Transform tool (Free) turns in 15° steps with `Shift` (was 7.5°), as the canvas.
- In the painting's Reference Images tool, `Shift` now turns in 15° steps (was `Alt` or `Ctrl`, 45°) and `Alt` sizes from the middle (was `Ctrl`), as on the canvas.

## 1.4.363 — Less memory between strokes (2026-12-25)

- **Changed:** the two sheets of the painting's size a stroke paints on are given back 3 seconds after the last stroke, as the spare sheets already were: a large painting at rest holds about 75 MB less, and strokes are as fast ([Painting](MANUAL.md#painting))

### For developers

- The painting bench selects the placed PSD before Edit in PhotoCraft, so its PhotoCraft step measures PhotoCraft with the file open

## 1.4.362 — The colour picker fits its panel (2026-12-25)

- **Changed:** in a panel (the painting tool's Colour panel) the colour picker lays itself out by the room it has: its bar across the top with its lists as wide as their names, the wheel beside the other controls whenever that makes it larger (a short or wide panel) and under them otherwise, those controls no wider than they need, the square of Square and slider kept square, and nothing cut in a narrow panel (the colour code and the numbers go to a new line instead) ([Painting](MANUAL.md#painting))
- **Changed:** in the Colour panel the saved colours are one row that scrolls sideways, the picker shows no recent colours of its own (the colour history is that list), the history stands along the panel's whole right edge and the colours from the image lie along its bottom ([Painting](MANUAL.md#painting))

## 1.4.361 — Painting and Library memory together (2026-12-25)

- **Changed:** the painting tool's work and the Library's memory work in one build: both sets of changes below ([Painting](MANUAL.md#painting))

## 1.4.360 — Memory given back after any use of the Library (2026-12-24)

- **Fixed before release:** after jumping around the Library just before leaving it, about 110 MB of its unpacked pictures stayed. At rest the desktop app now gives the page the browser's own low-memory signal, which lets them go (B150). With 19,000 files the app holds 609 MB back on the canvas (748 MB before 1.4.357), with 300 large photos 532 MB (626 MB).

## 1.4.358 — The Library makes thumbnails around the view first (2026-12-24)

- **Changed:** the Library made the thumbnail of every item at once in the background, which kept a computer busy for minutes with thousands of files. The cards on the screen still go first, then about 500 around them; the rest are made slowly, with pauses, and never while you scroll (B150) ([The Library](MANUAL.md#the-library)).

## 1.4.357 — The Library's pictures are let go after you leave it (2026-12-24)

- **Fixed:** the desktop app kept the pictures the Library had ready for as long as it ran, 130 to 200 MB after one look at a large library. Half a minute after you leave the Library, the Notes view or another view, or open another canvas, once the app rests, they are let go (B150) ([The Library](MANUAL.md#the-library)).
- **Fixed:** thumbnails of very large pictures were made up to six at once whatever their size, each with its whole file read and unpacked. What is made at once now has a limit of 256 MB; a bigger one is made alone, and small pictures are made as many at a time as before (B150) ([The Library](MANUAL.md#the-library)).
- **Changed:** the pictures of a canvas being unpacked at once take at most 400 MB together, not 768 MB: very large scans (48 megapixels) are unpacked two at a time, so a board of them takes less while it opens; pictures of up to 30 megapixels are unpacked three at a time as before (B150).

### For developers

- `DesktopBridge.freeMemory`: `webFrame.clearCache()` in the preload (Chromium's critical memory pressure signal) and `Library.shrink` (SQLite's `shrink_memory`), called by `atRest` in `app/main.ts` once after a view other than the canvas, or a canvas, was left.
- `bench-library.mjs --memory` (and `--canvases C`): what each process holds at rest and at its highest, view by view, what it is made of, and the processor time; inputs of the *Bench library* workflow.

## 1.4.356 — Painting: paint a brush's thumbnail when saving (2026-12-24)

- **Added:** Save new preset opens the original's Save window: the name, and the brush's thumbnail painted in its area with the brush in use, or loaded from its own picture, the scratchpad's dotted square or an image file, or cleared ([Painting](MANUAL.md#painting))

- **Added:** View › Show Status Bar hides the bar under the painting or shows it again, kept as set ([Painting](MANUAL.md#painting))
- **Changed:** a duplicated layer is named “Copy of …”, as the original's; Settings › Painting has its automatic layer naming switches: “Merged”, “(pasted)” and “Copy of” names ([Painting](MANUAL.md#painting))
- **Added:** Settings › Painting › Maximum brush size, as the original's: 1000 px at first, up to 10000 ([Painting](MANUAL.md#painting))
- **Added:** Settings › Painting › Display, as the original's: the checkers' two colours and Move checkers; the pixel grid's colour ([Painting](MANUAL.md#painting))
- **Fixed:** Checkers size, Canvas border and Pixel grid from in Settings › Painting › Display changed nothing; they now set the painting's view. The Pixel grid switch there is gone: View › Show Pixel Grid turns it on or off ([Painting](MANUAL.md#painting))
- **Added:** the pixel brush's texture paints in Lightness Map and Gradient Map modes, and the Texture page has Neutral Point, as the original's; brush files with those modes keep them ([Painting](MANUAL.md#painting))
- **Added:** Settings › Painting › Tablet: Maximum brush speed, Brush speed smoothing and Tilt direction offset, as the original's ([Painting](MANUAL.md#painting))
- **Changed:** the pen's speed (the Speed sensor and the stabilizer) is read as the original reads it: over the last few moves at the pen's steady time between them, so it no longer jumps on an uneven move ([Painting](MANUAL.md#painting))
- **Added:** Settings › Painting › Touch painting (Auto, Enabled, Disabled), as the original's; a finger that does not paint moves the view ([Painting](MANUAL.md#painting))
- **Added:** Settings › Tablet Tester, as the original's: a box to draw in and a log of what the pen and mouse report ([Painting](MANUAL.md#painting))
- **Added:** Settings › Painting › Brush flow mode: Creamy, or Hard as the original's older versions lay flow and opacity ([Painting](MANUAL.md#painting))
- **Added:** Settings › Painting › Tool options location: in a panel, or in the toolbar as a button that opens them under it, as the original's ([Painting](MANUAL.md#painting))
- **Added:** Settings › Painting › Show root layer, as the original's: the group every layer is in, shown at the top of the Layers panel ([Painting](MANUAL.md#painting))
- **Added:** the brush editor's Predefined tip page, as the original's: choose a tip picture, and for a colour picture its brush mode (Alpha Mask, Color Image, Lightness Map, Gradient Map) with brightness, contrast and neutral point ([Painting](MANUAL.md#painting))
- **Added:** the pixel brush's Lightness Strength option, as the original's: how strongly a Lightness Map tip lights and darkens the paint, by the pen ([Painting](MANUAL.md#painting))
- **Added:** File › Open Recent, as the original's: the last ten paintings opened or saved, and Clear ([Painting](MANUAL.md#painting))
- **Added:** File › Sessions, as the original's Session Manager: sets of open paintings kept under a name, switched to, renamed and deleted ([Painting](MANUAL.md#painting))
- **Added:** File › Quit (`Ctrl`+`Q`), as the original's: every painting closed, its changes asked about, then the canvas ([Painting](MANUAL.md#painting))
- **Added:** Colorize mask: `Ctrl`+`Shift` paints with Edit key strokes turned the other way, `Alt`+`Shift` with Show output, until let go, as the original's ([Painting](MANUAL.md#painting))
- **Added:** Brush tags of your own, as the original's: New, Rename, Delete with Undo deletion, and a brush's Assign to tag and Remove from this tag ([Painting](MANUAL.md#painting))
- **Added:** The Touch panel, as the original's touch docker: big buttons for files, undo, view turning and zoom, opacity, colour, brush size, the previous brush and Clear ([Painting](MANUAL.md#painting))
- **Added:** Manage Resources edits a brush preset's tags: Add tag and a remove button on each, as the original's ([Painting](MANUAL.md#painting))
- **Added:** Painting settings from the original's General › Window: On-canvas messages and Zoom margin size ([Painting](MANUAL.md#painting))
- **Added:** Settings › Themes in the painting's Settings menu: the app's System, Light and Dark themes ([Painting](MANUAL.md#painting))
- **Added:** Canvas input settings for the painting: what `Space` or the middle button does while dragged, alone and with `Ctrl`, `Shift`, `Ctrl`+`Alt` or `Shift`+`Alt` ([Painting](MANUAL.md#painting))
- **Added:** Colorize mask: Update shows how far it is and can be cancelled, and the painting keeps moving while it works ([Painting](MANUAL.md#painting))
- **Added:** Painting workspaces are also kept as files of the resource folder, in canvast's own format: imported, listed and deleted in Manage Resources ([Painting](MANUAL.md#painting))
- **Added:** Painting opens and saves the original's own files (.kra): paint, filter, fill and clone layers, groups, transparency, selection, filter, transform and colorize masks, layer styles, the background colour, the grid, guides and assistants and their properties, read and written as it does ([Saving paintings](MANUAL.md#saving-paintings))
- **Added:** Painting opens pictures (PNG, JPEG, WebP, GIF, BMP, AVIF) as one layer and saves them back in their own format, asking before it flattens layers; the Library's right-click menu has **Open in painting** for pictures and paintings ([Saving paintings](MANUAL.md#saving-paintings))
- **Changed:** Painting no longer saves over your file by itself: autosave keeps a separate copy (`name-autosave.kra`) beside it, opening a file with one asks which to open, paintings never saved are offered back at start, and a save keeps the file as it was as a backup (`name~`, numbered if you keep more), as the original does ([Saving paintings](MANUAL.md#saving-paintings))
- **Added:** the painting tool opens and saves Photoshop files (`.psd`, and `.psb` to open): pixel layers with their names, blending modes, opacity, visibility, clipping, groups and masks ([Saving paintings](MANUAL.md#saving-paintings))
- **Added:** the painting tool opens Clip Studio files (`.clip`): layers, folders, names, blending modes, opacity, visibility, clipping, masks and the paper colour; saving puts it beside as a `.kra` ([Saving paintings](MANUAL.md#saving-paintings))
- **Changed:** vector layers and the original's shape layers now pass both ways in a `.kra`: saved as its shape layers, editable there, and its shape layers opened as vector layers, instead of pictures; file layers pass both ways too, by their file's path from the painting ([Saving paintings](MANUAL.md#saving-paintings))

- **Added:** in a `.kra`, colour masks go to the original as its Color Overlay, filters canvast lacks are kept and written back unchanged, a filter or fill layer's own selection opens as a mask, and a file layer whose file is missing stays with its path ([Saving paintings](MANUAL.md#saving-paintings))
- **Added:** transform masks keep the original's whole free transform (shear, tilt, the camera's height, another centre) and its four-point perspective, both ways in a `.kra` ([Saving paintings](MANUAL.md#saving-paintings))
- **Added:** CMYK and Lab `.kra` files open with all their layers, turned into RGB, instead of as one merged picture ([Saving paintings](MANUAL.md#saving-paintings))
- **Changed:** a vector layer holding text goes to the original as a shape layer, its text as the letters' outlines, and pen strokes as lines; one of the original's shape layers holding text or a picture opens as its picture, so its text is no longer lost ([Saving paintings](MANUAL.md#saving-paintings))
- **Added:** the painting's Colour panel shows the colour history and the colours from the image as strips of squares, each with its own settings (shown, beside or under the picker, count, lines, size, scrolling; history per painting; update after every stroke) and its clear or refresh button ([Painting](MANUAL.md#painting))
- **Fixed before release:** with the stabilizer on, a curve drawn while the painting was slow came out as straight lines with corners
- **Changed:** painting undo never holds more than about 384 MB: past it the oldest steps go, so painting big for a long time no longer fills the computer's memory ([Painting](MANUAL.md#painting))
- **Fixed:** painting lagged more with every layer and froze for a moment every few strokes: the view put every layer together again at every frame. It now shows one picture, put together again only where something changed (measured: slow frames 230-850 ms before, 33 ms now; 30 full layers, which did not finish before, now paint at the screen's rate) ([Painting](MANUAL.md#painting))
- **Fixed:** large paintings and large KRA files of many layers filled the computer's memory until it hung: every layer was held whole all the time, its painted squares again beside it, and layer pictures were all made again after each change. Each layer now keeps its painted squares only, its whole picture made when it is worked on and let go past about 512 MB, a KRA file is read a layer at a time, and layer pictures are drawn again only for the layer that changed ([Painting](MANUAL.md#painting))
- **Fixed:** a menu's group (as File › Open Recent) no longer opens on its own just after its menu was closed, where it stayed on screen over the buttons ([Menus](MANUAL.md#the-interface-settings-and-keys))
- **Changed:** painting on a layer with many layers under it is as quick as on a single layer: the layers under it are put together once, while the app is idle, and each brush step draws only the layer painted and those over it (the same pixels) ([Painting](MANUAL.md#painting))
- **Fixed:** painting on a computer without a graphics card runs at full speed: the painting was shown through a graphics card the browser only imitates, about twice as slow there; such a computer now gets the 2D view by itself ([Painting](MANUAL.md#painting))
- **Fixed before release:** the Colour panel's history, standing beside the picker, was drawn under the picker's square
- **Fixed:** a large painting of many layers (as a 30-50 MB file) no longer stops the app on a layer click, a layer shown or hidden, or an undo: only the part of the picture a change reaches is drawn again (where the layers shown, hidden or changed have paint), and the layers under the one painted come from one picture kept while idle ([Painting](MANUAL.md#painting))
- **Fixed:** saving a large painting as KRA and its autosave copy no longer stop the app for seconds: each layer is written from the parts it keeps, a layer at a time, and a group's thumbnail is drawn again only when something in it changed ([Painting](MANUAL.md#painting))
- **Fixed:** a painting of many large layers no longer freezes the app: a selection kept for undo is counted in what undo may hold (each was the painting's size, uncounted), a stroke copies only the parts of its layer the brush reaches, and the layers not kept ready are drawn from only the part needed, in one piece per layer ([Painting](MANUAL.md#painting))
- **Changed:** a KRA file's layers are read straight into their squares, so a big file opens with less memory ([Painting](MANUAL.md#painting))
- **Fixed:** an open painting no longer holds its large working pictures while the canvas or PhotoCraft is shown: it keeps only its layers and its undo, and makes the rest again when you come back (a big painting left open and the same file in PhotoCraft took several GB together) ([Painting](MANUAL.md#painting))
- **Changed:** a large layer's thumbnail is made in one pass from its stored parts ([Painting](MANUAL.md#painting))
- **Fixed:** a closed painting, and the large pictures a painting lets go of, give their memory back at once, not when the browser next cleans up (after a big painting was closed, its gigabyte stayed taken for a long time) ([Painting](MANUAL.md#painting))
- **Fixed:** a stroke on a painting of many full layers no longer lags while the app is still preparing the layers under it: what is under the painted layer is made a square at a time, where the brush first goes or while idle, so each step of a stroke draws only its layer and those over it ([Painting](MANUAL.md#painting))
- **Changed:** a layer is kept in squares of 64 px, as the original keeps them, so a line or a patch of shading takes little more memory than its own pixels (a large file of line art and shading opens in about half the memory) ([Painting](MANUAL.md#painting))
- **Fixed:** a painting no longer keeps spare sheets of its size after drawing: they are given back a few seconds after the last draw (a large file kept up to several hundred MB of them for good) ([Painting](MANUAL.md#painting))

### For developers

- The guides test allows the one pixel Firefox's rounding of the mouse gives.
- The cumulative undo test picks its menu row by the role the shared menu gives it.
- `SpeedSmoother` (src/painting/smoothing.ts) is the one pen speed, for the stroke smoothing and the brush engine, with a unit test.
- `textureColour` (src/painting/resources.ts) colours a dab in the two modes, with a unit test.
- `attachPad` (src/painting/scratchpad.ts) is the one pointer handling of a scratchpad view, for the brush editor and the Save window; `painting.brushSave` takes `icon` (a PNG data URL).

## 1.4.355 — Painting: cumulative undo (2026-12-24)

- **Fixed:** with Density at Dense, the picked tool's highlight in the toolbox no longer looks cut at the top ([Painting](MANUAL.md#painting))
- **Added:** cumulative undo, from the Undo History panel's right-click menu: quick strokes merge into one undo step once they are a few seconds old, the newest ones kept apart; its settings window sets when ([Painting](MANUAL.md#painting))

## 1.4.354 — Painting: memory in the status bar (2026-12-24)

- **Added:** the painting's status bar shows the memory the painting takes beside its size, with the layers and the picture put together in its tooltip ([Painting](MANUAL.md#painting))

## 1.4.353 — Painting: scratchpad at the painting's zoom (2026-12-24)

- **Changed:** the brush editor's scratchpad shows at the painting's zoom, so a brush tried there looks as large as it will paint ([Painting](MANUAL.md#painting))

## 1.4.352 — Painting: brush name in the status bar (2026-12-24)

- **Added:** the painting's status bar shows the brush in use by name, before the painting's size ([Painting](MANUAL.md#painting))

## 1.4.351 — Painting: test fixes (2026-12-24)

### For developers

- The panel's size watcher follows its own float only (`live(id) === g`). Tests: the pinned panel is measured once its opening animation ends; the Overview presses whole pixels; the vector colour step picks the Select tool first (with the Shape tool a colour is the next shape's, as on the canvas); the Colour panel's settings list has Square kind.

## 1.4.350 — Painting: Overview presses land exactly (2026-12-24)

- **Fixed:** a press on the Overview panel brings the view exactly to that place of the painting, also in Firefox, where it could land a few pixels off ([Painting](MANUAL.md#painting))

### For developers

- The Overview maps a press with the picture's measured box for both its corner and its size. Tests: it is measured once the panel has settled.

## 1.4.349 — Painting: a pinned panel returns exactly (2026-12-24)

- **Fixed:** a panel pinned at a place and brought to the pointer by its key goes back exactly where it was pinned, not a pixel off ([Painting](MANUAL.md#painting))

### For developers

- The pin keeps the panel's placed left and top (`placedAt`), not its measured box, which can be a fraction off.

## 1.4.348 — Colour picker: tints and shades square (2026-12-24)

- **Added:** the colour picker's settings have Square kind: Tints and shades, the original's second saturation-value square (white to the colour along the top, black to it along the bottom), for OKHSV and HSV ([The colour picker](MANUAL.md#the-colour-picker))

### For developers

- Tests: the vector layer spec picks a colour with nothing selected before selecting the shapes (a made shape is selected, so its fill already shows).
- Picker options `square` and `onSquare` (`SquareKind`), labels `square`, `squares`, `squareOff`; setting `colour.square`.

## 1.4.347 — Painting: sizes follow Density (2026-12-24)

- **Changed:** the painting's selection bar, Undo History and Brush Preset History pictures, the turn gauge, the zoom slider and the brush editor's presets column take their sizes from Settings › Appearance › Density, as the rest of the app does ([Painting](MANUAL.md#painting))

### For developers

- Tests (Firefox): the pie edit drag ends inside the window (no pointer events outside it) and waits for the change; the eraser outline's colour is compared within a step (a thin line has no solid pixel there).

## 1.4.346 — Painting: the brush editor's presets column (2026-12-24)

- **Fixed:** the brush editor's presets stand in their own column again, whole, instead of under the scratchpad with only their top showing ([Painting](MANUAL.md#painting))

### For developers

- The curve's shape buttons have their own class (`pt-brush-shapes`): they shared `pt-brush-presets` with the presets column, whose rule placed it.
- Tests: the Reference Images resize allows a screen pixel of rounding (Firefox moves the pointer by whole pixels).
- Tests: the panel under the pointer is measured once it is centred again (the frame after it grows); the smudge engine's two later states and the locked Layers title list follow 1.4.339–340.

## 1.4.345 — Painting: vector shapes snap to the painting (2026-12-24)

- **Changed:** on a vector layer, moving, sizing and drawing shapes catches on the painting's edges and on the box of what each other shown layer holds (a paint layer's pixels, another vector layer's shapes), as well as on the layer's own shapes ([Painting](MANUAL.md#painting))

### For developers

- `EditorState.snapBoxes`: boxes that are not items, snapped to as a group's box is; null on the canvas, so its snapping is unchanged. `Painting.contentBox(id)` reads a paint layer's pixels from its kept squares, cached by their ids.
- Tests: the vector layer spec counts one fill step and checks a shape begun near the corner starts on it.

## 1.4.344 — Painting: vector colours and the Colour panel (2026-12-24)

- **Changed:** on a vector layer, the Colour panel shows the selected shape's fill, and a colour picked there fills the selected shapes, with the canvas's own fill ([Painting](MANUAL.md#painting))

### For developers

- Tests: the colour picker package spec sets the disc's brightness by its number in the row of numbers.
- The vector editor takes `picked(hex)` and gives `fill(hex)` (`paint.set`, skipped when the shapes already have that colour).

## 1.4.343 — Painting: Export Advanced as the original (2026-12-24)

- **Changed:** Export Advanced shows what a flat picture loses (the layers merged, assistants, reference images, the grid) with Also save painting, and has the original's Options (keep the transparency or fill it, quality) and Resize (width and height linked, a PNG's resolution, the scaling filter), the picture flattened before it is scaled ([Painting](MANUAL.md#painting))

### For developers

- `painting.docExport` takes `alpha`, `width`, `height`, `filter`, `resolution` and `alsoSave`; `scaledComposite` in `image-ops.ts`; the host's `keepPicture` writes a PNG's resolution (`pngWithDpi`).

## 1.4.342 — Painting: one toolbox on vector layers, layer tips (2026-12-24)

- **Changed:** on a vector layer the canvas's own tools take the toolbox's place, so there is one set of tools; the painting's tools, the brush's bar and Tool Options step aside while it is picked, and the tools work exactly as on the canvas ([Painting](MANUAL.md#painting))
- **Added:** resting the pointer on a layer's row shows its name, a larger picture of it and its opacity, blending mode and switches, as in the original ([Painting](MANUAL.md#painting))
- **Fixed:** a panel shown at the pointer by its key stays centred on the pointer while its content settles, on slower computers too ([Painting](MANUAL.md#painting))
- **Fixed:** deleting a resource in Manage Resources asks first, as deleting a brush or a palette does; the libraries' Import button shows its icon ([Painting](MANUAL.md#painting))
- **Fixed before release:** the picker's slider channel setting refuses a value it does not know instead of storing it as the hue

### For developers

- The New style and Export style commands refuse a "style" option that is not a layer style (they asked for a name instead); one check for both.
- Tests: the smudge engine's thickness mode, the Layers title's buttons and a Firefox −0 in the Layers spec; the vector layer spec reads the tools in the toolbox.
- The shared tooltip takes a richer body from `addTipBody` (`src/ui/tooltip.ts`); the canvas toolbar's rail is one of its parts that may be shown elsewhere (`own`, `src/ui/toolbar.ts`).

## 1.4.341 — Colour picker: sampler, models and kinds (2026-12-24)

- **Changed:** the colour picker's eyedropper is a colour sampler with its own settings under a cog in the picker's bar: Radius (the pixels mixed), Blend (how much of the sample goes into the colour) and Update colour, kept for next time ([Colour picker](MANUAL.md#the-colour-picker))
- **Added:** the colour picker offers the classic HSV, HSL, HSI and HSY' models beside OKHSL, OKHSV and OKLCH, chosen in a list ([Colour picker](MANUAL.md#the-colour-picker))
- **Added:** *Square and slider* and *Colour disc* can put any channel on their slider (the hue across the square with the value up it, a disc with the lightness out from its middle), as painting programs offer their selectors ([Colour picker](MANUAL.md#the-colour-picker))
- **Changed:** in the Painting view, the Colour panel's eyedropper is the colour sampler: it reads the painting itself in the browser too, with Sample (all layers or the current one) and Add to palette in its settings; the Colour sampler tool left the toolbox (`Alt` with a brush still samples) ([Painting](MANUAL.md#painting))
- **Fixed:** the painting's tools with no key no longer show empty brackets in their names ([Painting](MANUAL.md#painting))

### For developers

- The picker package: `sampler`, `onSampler`, `sample`, `onSample`, `settings`, `axis`, `onAxis`, `setSampler`, `setSettings`; `sampleCircle` and `blendSample` exported; `MODELS` has `hsv`, `hsl`, `hsi`, `hsy` (the original selector's formulas). Settings `colour.sampleRadius`, `colour.sampleBlend`, `colour.sampleUpdate`, `colour.axis`.
- Tests: the picker's unit tests cover the sample maths and the classic models; the package spec the slider channel; the painting spec samples with `Alt` and the panel's eyedropper.

## 1.4.340 — Painting: layers, menus and colours (2026-12-24)

- **Fixed:** a double-click on a layer's name renames it again (the first click redrew the row, so the second was not counted) ([Painting](MANUAL.md#painting))
- **Fixed:** a layer's right-click menu shows every row (Group and Quick ungroup were hidden below a scroll): a menu of actions too long for its box shows its rows on one line, as tall as the window ([Painting](MANUAL.md#painting))
- **Changed:** a group's row shows its picture beside its arrow, and a group stays open or folded as you left it, as in the original ([Painting](MANUAL.md#painting))
- **Fixed:** the Colour panel's two squares show the paint colour and the second colour again ([Painting](MANUAL.md#painting))
- **Fixed:** in the desktop app the Colour panel's eyedropper sees the whole window, the painting too; in the browser it cannot see the painting yet (Limitations) ([Painting](MANUAL.md#painting))

### For developers

- The Layers test renames a layer by double-click; the Colour panel test checks its paint colour square; one `.pt-swatch` rule and one `--pt-sw` variable for every painting swatch; `windowPicture` shared from `colour-popover.ts`.

## 1.4.339 — Painting: panel fixes, Blur tests (2026-12-23)

- **Fixed:** the Layers panel's Filter and Panel settings buttons sit in its title bar, so its bottom bar stays on one line ([Painting](MANUAL.md#painting))
- **Fixed:** brush pictures no longer go blank after a click or while the brush editor is open ([Painting](MANUAL.md#painting))
- **Fixed:** the Brushes list keeps at least two rows when its panel is short ([Painting](MANUAL.md#painting))
- **Fixed:** the Colour panel's side-by-side layout: the wheel at the top, its other parts fully shown ([Painting](MANUAL.md#painting))
- **Fixed:** the brush editor scrolls its middle, so its options and page always show ([Painting](MANUAL.md#painting))

### For developers

- The two Blur tests expect the original's filter brush (the blurred dab laid over the layer); the colour smudge test expects its Paint Thickness and Gradient pages; the brush editor test deletes its black block before the colour sampler's wide pick; a shared `ImageData` stand-in for unit tests (`tests/unit/image-data.ts`).

## 1.4.338 — Painting: windows that move (2026-12-23)

- **Changed:** Painting: the brush editor and the painting's other windows move by their title and size from every edge; the brush editor fits the window, its option list, page and side columns each scrolling on their own ([Painting](MANUAL.md#painting))
- **Fixed:** a place read out while dragging (a mirror line, a guide, the crop box) replaces the last one instead of piling up notices ([Painting](MANUAL.md#painting))
- **Fixed before release:** Painting: on a vector layer, a tool of its floating toolbar no longer shows an error about a tool name ([Painting](MANUAL.md#painting))

### For developers

- `makeModal({ movable })` (src/ui/modal.ts) with the shared `resizeEdges`; the painting host makes its windows movable. Notices: a "readout" channel for `X:`, `Y:` and `Width:` words. Tests: the notices unit test; the vector layer test checks no tool notice.

## 1.4.337 — Painting: panels that fit (2026-12-23)

- **Changed:** Painting: the Layers panel's filter and settings buttons are on its bottom bar, so Blending Mode and Opacity each take one line ([Painting](MANUAL.md#painting))
- **Changed:** Painting: the Colour panel lays itself out by its room: in a short panel the wheel sits beside the other controls, and nothing sticks out of it ([Painting](MANUAL.md#painting))
- **Changed:** Escape while a panel is dragged puts it back where it was ([Painting](MANUAL.md#painting))
- **Fixed:** a slider row in a menu (the Layers panel's settings) has the same text size as the other rows ([Painting](MANUAL.md#painting))

### For developers

- Colour picker package: a `fit` option (a box, or a function finding it): the picker fills it and puts its ring beside its other parts when the box is short; the painting host's own fitting code is removed. `Dock.cancel()`. Tests: the tab-drag test presses Escape first; the Layers bar lists the two moved buttons.

## 1.4.336 — Painting: no gaps while painting (2026-12-23)

- **Fixed before release:** Painting: while a stroke was painted, a part of the layer away from it could vanish from view (back after an undo or redo); the stroke's sheet now starts as the whole layer ([Painting](MANUAL.md#painting))

### For developers

- `StrokeSession`: the stand-in sheet is filled with the layer at the start. Tests: the first stroke test holds a second stroke while a layer style makes each redraw whole.

## 1.4.335 — Painting: random and pattern colour sources (2026-12-23)

- **Added:** Painting: a pixel brush's Source can be Total random, Pattern or Locked pattern, as the original's ([Painting](MANUAL.md#painting))

### For developers

- `StampLook.pixelColour`, `COLOUR_SOURCES`, `patternData`; the stroke gets the current pattern (`StrokeStyle.pattern`). Unit: a dab coloured pixel by pixel.

## 1.4.334 — Painting: Transform with a selection (2026-12-23)

- **Changed:** Painting: with a selection, the Transform tool's box goes round the selection itself, as the original's, and the marching ants hide while transforming ([Transform tool](MANUAL.md#painting))

### For developers

- Tests: the Transform test checks the box with a selection.

## 1.4.333 — Painting: colour smudge with colour tips and thick paint (2026-12-23)

- **Added:** Painting: Colour Smudge brushes with colour picture tips: the picture's own colours mixed in, or thick paint with a lightness tip, kept for the next strokes on the layer; the Paint Thickness and Gradient pages ([Painting](MANUAL.md#painting))

### For developers

- `colour-smudge.ts`: `SmudgeDab.stamp`; `engine.ts`: `thickDab`, `Painting.thickPaint` (kept while the layer's `revOf` is unchanged); options `gradient`, `paintThickness`, `SmudgeSettings.thicknessMode`; `lightnessBy` shared in `tip.ts`. Unit: a stamp's colour in the colour rate.

## 1.4.332 — Painting: the Blur brush's filter (2026-12-23)

- **Fixed before release:** Painting: the built-in Blur brush carries its filter, so saving it as a preset and reading it back gives the same brush ([Painting](MANUAL.md#painting))

## 1.4.331 — Painting: colour picture tips (2026-12-23)

- **Added:** Painting: a picture tip with colours paints as the picture itself, as a mask, as a lightness map of the paint colour or through the gradient, with its brightness, contrast and middle grey, read from and saved to presets ([Painting](MANUAL.md#painting))

### For developers

- `tip.ts`: `TipPicture.rgba`/`rgb`, `colourTip`, `adjustedGreys`, `Shape.colourAt`; `Coverage.stamp` takes a pixel's colour from the shape. `.gbr`/`.gih`/picture tips keep their colours when not all grey. Unit test: the three ways and contrast.

## 1.4.330 — Painting: the Filter brush's page (2026-12-23)

- **Added:** Painting: the Filter brush's Filter page in the brush editor: the filter, Smudge mode, and the filter's own settings; its own preset paints with Copy, so a blur thins an edge as the original's does ([Painting](MANUAL.md#painting))
- **Fixed before release:** Painting: a Filter preset that names no filter (the engine's own) reads as Blur

### For developers

- `brush-pages.ts`: the `FILTER` page; `brush-editor.ts`: `#flt.<name>` keys read and written in `Filter/configuration`. Tests: the Filter engine's pages, an Invert stroke, the filter's settings shown; the resource folder's subfolders now include `asl`.

## 1.4.329 — Painting: the Filter brush engine (2026-12-23)

- **Changed:** Painting: a Filter brush paints with any of the 34 filters the original allows (not only blur), with its filter's settings and Smudge mode, read from and saved to brush presets ([Painting](MANUAL.md#painting))

### For developers

- `engine.ts`: `filterDab` runs the filter on the layer as it was before the stroke, round the dab by the filter's reach, through the tip (`throughTip`, shared with the clone brush); the old canvas-blur dab is removed. `FILTER_BRUSH_IDS`, `FilterBrushSettings`; `paramsOf`/`paramsXml` read and write the original's settings text; `cleanValues` reads numbers and switches from words. The brush editor's Filter page is not made yet.

## 1.4.328 — Painting: saved layer styles (2026-12-23)

- **Added:** Painting: saved layer styles: New Style, Import Style and Export Style in the Layer Styles window, and its Styles page listing the style libraries (.asl) of the resource folder ([Painting](MANUAL.md#painting))

### For developers

- `src/painting/asl.ts`: the layer style library format (descriptors read and written; effects mapped by the original's keys; patterns, gradients and contours not carried). The resource index (now version 5) lists `.asl` files of the resource folder's `asl` folder and of bundles; the host's palette and gamut mask saves are folded into one `saveResource`, its download into `download`. Commands `layerStyleNew`, `layerStylesImport`, `layerStyleExport`.
- Tests: unit (a library written and read back); E2E: a saved style listed and picked, an exported file's name.

## 1.4.327 — Painting: Bevel and Emboss (2026-12-23)

- **Added:** Painting: the Bevel and Emboss layer style, with its Contour and Texture: outer and inner bevels, emboss and pillow emboss, lit from an angle and altitude ([Painting](MANUAL.md#painting))

### For developers

- `layer-style.ts`: `BevelFx`, `bevelAlphas` (the original's ramp of grown and shrunk shapes through `growMask`/`shrinkMask`, texture contrast, contour, `bumpmap` lighting, gloss contour and soften), drawn after Outer Glow, shadow then highlight. The Layer Styles window's pages can belong to an effect (Contour and Texture tick `contourOn`/`textureOn` of Bevel and Emboss).
- Tests: unit (flat lighting, inner and outer reach, light and shadow sides); E2E: a bevelled square's two edges differ.

## 1.4.326 — Painting: Satin, Gradient and Pattern Overlay, Stroke (2026-12-23)

- **Added:** Painting: layer styles gain Satin, Gradient Overlay, Pattern Overlay and Stroke (outside, inside or centred; filled with a colour, a gradient or a pattern), drawn in the original's order; every effect takes any of a layer's blending modes ([Painting](MANUAL.md#painting))

### For developers

- `layer-style.ts`: `SatinFx`, `FillFx`, `StrokeFx`, `satinAlpha`, `dilate` (the original's dilate kernel from running row sums), `strokeAlpha`, `fillPicture` (colour, gradient by the original's overlay geometry through `paintGradient`, or pattern); `drawStyled` takes a `blend` callback (the engine's `drawBlended`) instead of a canvas mode.
- The resource lookup moved to `filter-kit.ts` (`resolveResource`, `setFilterResources` re-exported by `filters.ts`) so styles read gradients and patterns without an import loop; `resourceRowHtml` is shared by the filter window and the Layer Styles window.
- Tests: unit (dilate, the three stroke positions, Satin, reading new effects); E2E: a Stroke and a Gradient Overlay on painted pixels, the gradient button.

## 1.4.325 — Painting: every layer blending mode (2026-12-23)

- **Added:** Painting: a layer's Blending Mode list has every mode of the 8-bit colour space (134, under their groups), as the original's: Behind, Greater, Grain Merge and Extract, Divide, Hard Mix, the HSI, HSL, HSV and HSY modes, Modulo, Quadratic and the rest; kept in the painting's file and read from other programs' files ([Painting](MANUAL.md#painting))
- **Added:** Painting: Image › Wavelet Decompose… splits what shows into scales of detail in Grain Merge over a residual, in a group ([Painting](MANUAL.md#painting))

### For developers

- `composite-ops.ts` gains `blendLayer` (a whole layer composited by any mode, alpha unlocked, as the original's generic, HSL and special ops), `LAYER_BLEND_GROUPS`, `LAYER_BLEND_OPTS`, `LAYER_BLEND_NAMES` and `layerBlendId`. A layer's `blend` is now a `LayerBlend` (string); `drawBlended` (engine) draws a layer by its mode everywhere one is drawn (the stack, a styled layer, Merge Down, Merge Selected). The graphics-card view hands a painting with a non-canvas mode to the one-picture view. OpenRaster writes such a mode as `canvast:<id>` and reads any `name:<id>` it knows.
- Choice settings take an optional third element, a group, shown as the dropdown's `<optgroup>` (`src/ui/setting-rows.ts`).
- `image-ops.ts`: `waveletBlur`, `waveletScales`, `waveletDecompose`; command `painting.imageWavelet`.
- Tests: unit (layer compositing, the mode list, the wavelet round trip); E2E: a Subtract layer in the painting and on screen, the grouped list and Behind, Wavelet Decompose's layers.

## 1.4.324 — Painting: Transform tool's turn in space (2026-12-23)

- **Added:** the Transform tool's Free mode turns about X and Y, as the original's: `Ctrl` and a drag (up and down about X, across about Y), or the Rotation X, Rotation Y and Camera height fields in Tool Options; the handles keep working on the turned box ([Painting](MANUAL.md#painting)).

### For developers

- `src/painting/transform.ts`: `FreeArgs` gains `ax`, `ay` and `cam`; `fullOf`, `turnOf`, `mapA`, `unmapA`; scaling a turned box is solved by Gauss-Newton steps.

## 1.4.323 — Painting: Transform tool's Mesh mode (2026-12-23)

- **Added:** the Transform tool's Mesh mode, as the original's: a grid of patches with curved sides, bent by dragging its nodes, handles, sides or patches; `Shift` on a border node drags its line, `Ctrl` picks nodes, `Alt` adds or moves a line, and outside it turns, moves or scales; Columns, Rows, Show handles, Lock handles symmetrically and Scale handles proportionally in Tool Options ([Painting](MANUAL.md#painting)).

### For developers

- `src/painting/mesh.ts`: the mesh (curves, patches, splitting and removing lines, the drags), drawn by `warpCells`, now shared by the grid warp in `src/painting/grid-warp.ts`; unit tests in `tests/unit/painting-mesh.test.ts`.
- New icon `bezierMesh`.

## 1.4.322 — Painting: Transform tool's Liquify mode (2026-12-23)

- **Added:** the Transform tool's Liquify mode, as the original's: a brush that moves, rotates, scales, offsets or undoes the paint along the stroke, with Size (`Shift` and a drag), Amount, Spacing, pen pressure, Reverse (or `Ctrl`), Build Up or Wash at a Flow, each brush mode keeping its own settings ([Painting](MANUAL.md#painting)).

### For developers

- `src/painting/grid-warp.ts`: the Liquify grid and its brush dab, drawn by the shared grid; unit tests.
- The Artistic Color Selector test takes a middle value before its gamut mask clicks (at the lightest every hue is white).

## 1.4.321 — Painting: Transform tool's Cage mode (2026-12-23)

- **Added:** the Transform tool's Cage mode, as the original's: a cage of points clicked round part of the paint and closed on its first point, then dragged (picked with `Ctrl`, moved, turned and scaled together) to bend only what is inside; Add/Edit Anchor Points or Deform Selection, and the preview and real granularity ([Painting](MANUAL.md#painting)).
- **Changed:** the Transform tool's Mode in Tool Options is a list, as it now has four modes ([Painting](MANUAL.md#painting)).

### For developers

- `src/painting/grid-warp.ts`: Green coordinates for the cage, and grid places limited to an inside, the outer ones carried on from their neighbours; new `cage` icon.

## 1.4.320 — Painting: Transform tool's Warp mode (2026-12-23)

- **Added:** the Transform tool's Warp mode, as the original's: a grid of points (Subdivide) or points placed by hand (Draw, Lock and Clear Points), dragged, picked with `Ctrl`, moved, turned and scaled together; its three warp types and Anchor Strength ([Painting](MANUAL.md#painting)).
- **Changed:** the Transform tool's menu shows Mirror, Rotate 90 degrees and Keep Aspect Ratio only in Free mode, as the original's ([Painting](MANUAL.md#painting)).

### For developers

- `src/painting/grid-warp.ts`: the shared grid that bends a picture by a point function (for Warp, and later Cage, Liquify and Mesh), with a unit test.

## 1.4.319 — Painting: Transform tool's Perspective mode (2026-12-23)

- **Added:** the Transform tool's Perspective mode, as the original's: corners, sides' middles and the two vanishing points dragged, the box moved; in Tool Options and the tool's menu ([Painting](MANUAL.md#painting)).
- **Fixed before release:** closing one of two views of a painting kept showing the painting, not the next tab ([Painting](MANUAL.md#painting)).

### For developers

- The Artistic Color Selector test runs in a taller window, and checks the Brushes panel hides.

## 1.4.318 — Painting: two fixes (2026-12-23)

- **Fixed before release:** a group taken off the painting's bar in Configure Toolbars stayed shown ([Painting](MANUAL.md#painting)).
- **Fixed before release:** closing one view of a painting that has another view open asked to save its changes; it closes at once, as the original's ([Painting](MANUAL.md#painting)).

### For developers

- Two painting tests fixed: the Color Sampler's wide radius takes in the paper round the line; the Artistic Color Selector test makes room for the selector.

## 1.4.317 — Painting: every fill layer generator (2026-12-23)

- **Added:** a fill layer's Gradient, Multigrid, Screentone and Simplex Noise generators, beside Color and Pattern: the original's generators that Halftone already uses, with their own settings in the layer's Properties ([Painting](MANUAL.md#painting)).

## 1.4.316 — Painting: fill layer Pattern generator (2026-12-23)

- **Added:** a fill layer's Pattern generator, as the original's: a pattern repeated over the layer at its size, position, shear and rotation, aligned to the pixel grid if you like; kept in the painting's file ([Painting](MANUAL.md#painting)).

## 1.4.315 — Painting: load and save reference images (2026-12-23)

- **Added:** Load and Save at the bottom of the Reference Images tool's options, as the original's: the reference images as its reference images file in the Library, and a file's images added to the painting's ([Painting](MANUAL.md#painting)).
- **Changed:** Load assistants chooses its file in the Library, as Load references does ([Painting](MANUAL.md#painting)).

## 1.4.314 — Painting: load and save assistants (2026-12-23)

- **Added:** Load and Save at the bottom of the Assistant tool's options, as the original's: the assistants as its assistants file, saved into the Library, and a file's assistants added to the painting's ([Painting](MANUAL.md#painting)).

## 1.4.313 — Painting: Measure units (2026-12-23)

- **Added:** the Measure tool's unit list, as the original's: lengths in mm, cm, dm, in, pica, cicero, points or px, by the painting's resolution ([Painting](MANUAL.md#painting)).

## 1.4.312 — Painting: fill with a pattern (2026-12-23)

- **Added:** Pattern as a Fill with choice of the Fill and Enclose and fill tools, as the original's: the Patterns panel's pattern, with its scale and rotation ([Painting](MANUAL.md#painting)).

## 1.4.311 — Painting: Color Sampler options (2026-12-23)

- **Added:** the Colour sampler's options in Tool Options, as the original's: sample all visible layers or the current one, a radius whose pixels are mixed by their opacity, Blend into the current colour, Update color and Add to palette ([Painting](MANUAL.md#painting)).
- **Fixed before release:** two painting tests: the Text tip stroke at half pressure (the size curve is reversed before it), and the Artistic selector with the column's other panels hidden.

## 1.4.310 — Painting: New View (2026-12-23)

- **Added:** New View (View menu of the painting): another tab of the same painting with its own zoom, turn and place ([Painting](MANUAL.md#painting))

## 1.4.309 — Painting: Configure Toolbars (2026-12-23)

- **Added:** Configure Toolbars (Settings menu of the painting): add any action to the painting's bar, take groups off, put them in order; Defaults brings the bar back ([Painting](MANUAL.md#painting))

## 1.4.308 — Painting: Manage Resource Libraries (2026-12-23)

- **Added:** Manage Resource Libraries (Settings menu of the painting): each bundle's preview and facts, Import, and Deactivate or Activate to take its resources out of the lists or put them back ([Painting](MANUAL.md#painting))

## 1.4.307 — Painting: Manage Resources (2026-12-23)

- **Added:** Manage Resources (Settings menu of the painting): every brush preset, pattern, gradient, palette and gamut mask with its details; Delete and Undelete Resources, Import Resources, Open Resource Folder ([Painting](MANUAL.md#painting))

## 1.4.306 — Painting: On-Canvas Brush Editor (2026-12-23)

- **Added:** the On-Canvas Brush Editor panel: the brush preset's picture and name, Reload Original Preset, and each engine's main properties as sliders, switches and lists, chosen per engine ([Painting](MANUAL.md#painting))
- **Fixed before release:** two painting tests read the Artistic Color Selector's strip and the text tip's stroke at the wrong place

## 1.4.305 — Painting: gamut mask editor (2026-12-23)

- **Added:** make, edit and copy gamut masks: Create new mask, Edit selected mask and Duplicate selected mask open the mask in a painting of its own (the wheel and its vector layer of shapes), with Title, Description, Cancel, Preview and Save in the Gamut Masks panel ([Painting](MANUAL.md#painting))

## 1.4.304 — Painting: gamut masks (2026-12-23)

- **Added:** the Gamut Masks panel for paintings: gamut mask files (`.kgm`) from the resource folder or a bundle, each shown over a wheel of hues; the mask picked is used by the Artistic Color Selector, with its switch, its turn and Gamut Mask Behavior (enforce, or just show the shapes); Delete asks first ([Painting](MANUAL.md#painting))

### For developers

- The resource index is made again once (version 4: gamut masks are listed); resource folders gain `gamutmasks`.

## 1.4.303 — Painting: text brush tip (2026-12-23)

- **Added:** the text brush tip for paintings: letters as the tip, the whole text or one letter a dab in pipe mode, with its font, size, text and spacing on the brush editor's Brush Tip page, which now switches between Auto and Text; presets with a text tip are read and saved ([Painting](MANUAL.md#painting))

### For developers

- The shared settings rows (`src/ui/setting-rows.ts`) have a text row (`t: "text"`).

## 1.4.302 — Painting: Artistic Color Selector (2026-12-23)

- **Added:** the Artistic Color Selector panel for paintings, as the original's: rings of hues and saturations and a value strip, in HSY, HSV, HSL or HSI, with its wheel preferences and docker settings ([Painting](MANUAL.md#painting))

## 1.4.301 — Painting: Document Information and author profile (2026-12-23)

- **Added:** File › Document Information for paintings: title, subject, keywords, licence, description, dates, revision number and editing time, kept in the file, as the original's ([Painting](MANUAL.md#painting))
- **Added:** an author profile in Settings › Painting and Settings › Active Author Profile: the author saved into each painting ([Painting](MANUAL.md#painting))

## 1.4.300 — Painting: colour sampler preview (2026-12-23)

- **Added:** the painting's colour sampler, held down, samples where it goes and shows the new colour beside the old one in a ring (or a box), as the original's Color Sampler Shape settings in Settings › Painting; the colour is taken when let go ([Painting](MANUAL.md#painting))

## 1.4.299 — Painting: tool settings (2026-12-23)

- **Added:** in Settings › Painting, as the original's General › Tools: Zoom steps, Zoom drag across, Transform after paste, and Swap Ctrl, Alt for the selection tools ([Painting](MANUAL.md#painting))

## 1.4.298 — Painting: Canvas-only settings (2026-12-23)

- **Added:** Canvas-only settings in Settings › Painting, as the original's: what Show Canvas Only hides (menus, toolbar and tabs, panels, status bar) and whether it goes full screen ([Painting](MANUAL.md#painting))

## 1.4.297 — Painting: Tip of the Day (2026-12-23)

- **Added:** Tip of the Day in the painting's Help menu: a tip at a time on what the painting can do, with Previous and Next ([Painting](MANUAL.md#painting))

## 1.4.296 — Painting: What's This (2026-12-23)

- **Added:** What's This? (`Shift`+`F1`) in the painting's Help menu, as the original's: the next press on a control says what it does instead of pressing it ([Painting](MANUAL.md#painting))

## 1.4.295 — Painting: Help log and colour information (2026-12-23)

- **Added:** the painting's Help menu has Show canvast log for bug reports (the session's errors, the same list as the About page's) and Show color management information; Show crash log is greyed out, as a browser keeps none ([Painting](MANUAL.md#painting))

## 1.4.294 — Painting: import rule fix (2026-12-23)

### For developers

- The Clone source command's hint no longer ends in a word the painting import check reads as an import

## 1.4.293 — Painting: Show Global Selection Mask (2026-12-23)

- **Added:** Show Global Selection Mask in the Select menu, as the original's: the selection as a row at the top of the Layers panel; picked, brush strokes paint on the selection itself ([Painting](MANUAL.md#painting))

## 1.4.292 — Painting: the MyPaint brush engine (2026-12-23)

- **Added:** the MyPaint brush engine, as the original's: MyPaint's brush model (every setting following the pen by its own lines, dabs stepped by radius and time, speed, tracking, offsets, colour changes, colorize, smudge, stroke length, custom input), drawn on the layer as the original draws it; its pages Basic, Speed, Dabs, Tracking, Stroke, Custom, Color, Opacity and Smudge; its presets and MyPaint brush files (`.myb`) brought in ([Painting](MANUAL.md#painting))
- **Fixed before release:** a Shape brush preset was refused for having no tip (its engine keeps none)

### For developers

- The Tangent Normal unit test allows 127 or 128 for the middle value (cos 270° is not exactly 0 in floating point)

## 1.4.291 — Painting: test fixes (2026-12-23)

### For developers

- The brush editor test reads its pixels inside its 800 × 600 painting (the Particle, Quick and Tangent Normal checks read below it)

## 1.4.290 — Painting: the Bristle brush engine (2026-12-23)

- **Added:** the Bristle brush engine, as the original's: the tip made into hairs that paint along their own ways, with Bristle options (scale, random offset, shear, density, mouse pressure, threshold, connected hairs, anti-aliasing, compositing) and Ink depletion (ink amount, its own curve, opacity, saturation, weights, soak ink); its presets brought in from brush files ([Painting](MANUAL.md#painting))

## 1.4.289 — Painting: the Tangent Normal brush engine (2026-12-23)

- **Added:** the Tangent Normal brush engine, as the original's: each dab's colour the pen's direction for normal maps (from tilt, the stroke's direction, the pen's rotation or a mix), with its axes per channel and elevation sensitivity on its Tangent Tilt page; its presets brought in from brush files ([Painting](MANUAL.md#painting))

## 1.4.288 — Painting: the Clone brush engine (2026-12-23)

- **Added:** the Clone brush engine, as the original's: Ctrl+click picks where it copies from (Ctrl+Alt+click keeps the layer picked before), with Source point move, Source point reset, Clone From All Visible Layers and Healing; clone presets brought in from brush files ([Painting](MANUAL.md#painting))

## 1.4.287 — Painting: the Shape brush engine (2026-12-23)

- **Added:** the Shape brush engine, as the original's: the pen's outline filled with the colour, with Speed, Smooth, Displace, Winding fill and Hard edge on its own page; shape presets brought in from brush files ([Painting](MANUAL.md#painting))

## 1.4.286 — Painting: the Quick brush engine (2026-12-23)

- **Added:** the Quick brush engine, as the original's: a hard round marker whose stroke is one even shape, with its Brush page (diameter, spacing, auto spacing) and its Size and Spacing options; quick presets brought in from brush files ([Painting](MANUAL.md#painting))

## 1.4.285 — Painting: the Deform brush engine (2026-12-23)

- **Added:** the Deform brush engine, as the original's: the paint under its ellipse grown, shrunk, swirled, moved, seen through a lens or jittered, with bilinear interpolation and reading the layer as it was before the stroke; its Brush size and Deform Options pages; deform presets brought in from brush files ([Painting](MANUAL.md#painting))

## 1.4.284 — Painting: test fixes (2026-12-23)

### For developers

- Painting tests: the Spray editor's pages in their groups' order, the two new panels in the dock order, and the brush-import check of an engine the app does not have uses a made-up engine.

## 1.4.283 — Painting: the Hatching brush engine (2026-12-23)

- **Added:** the Hatching brush engine, as the original's: parallel lines fixed to the canvas through an origin, cut to the brush tip, with its crosshatching styles, separation intervals and preferences, and its Separation, Thickness, Angle and Crosshatching options; hatching presets brought in from brush files ([Painting](MANUAL.md#painting))

### For developers

- A brush-editor choice kept as one tick per answer in the file is listed in `TICK_CHOICES` (`brush-pages.ts`).

## 1.4.282 — Painting: the Particle brush engine (2026-12-23)

- **Added:** the Particle brush engine, as the original's: particles pulled toward the pen by springs and slowed by gravity, drawing faint threads; its Brush size page (particles, opacity weight, dx and dy scale, gravity, iterations), Airbrush and Rate; particle presets brought in from brush files ([Painting](MANUAL.md#painting))
- **Fixed before release:** a Curve brush painted with several multibrush hands drew one curve shared between them

## 1.4.281 — Painting: the Grid brush engine (2026-12-23)

- **Added:** the Grid brush engine, as the original's: the cells of a canvas-fixed grid under the brush filled with a shape each, divided by level or pressure, with borders and their jitter, and the Spray engine's Color options; grid presets brought in from brush files ([Painting](MANUAL.md#painting))

### For developers

- The spray and grid engines share their Color options (`ParticleColour`, `tintInk`).

## 1.4.280 — Painting: the Curve brush engine (2026-12-23)

- **Added:** the Curve brush engine, as the original's: a smooth curve through the pen's last points at each move, with its Value page (line width, history size, curves opacity, connection line, smoothing) and its Line width and Curves opacity options; curve presets brought in from brush files ([Painting](MANUAL.md#painting))

## 1.4.279 — Painting: test fix (2026-12-23)

### For developers

- The file-commands test no longer undoes after opening a template copy (a fresh picture has nothing to undo).

## 1.4.278 — Painting: the Spray brush engine (2026-12-23)

- **Added:** the Spray brush engine, as the original's: particles scattered over the brush's area at each step, by count or density, spread by its angular and radial distributions; its Spray Area, Spray Shape, Shape dynamics and Color options pages; spray presets brought in from brush files ([Painting](MANUAL.md#painting))

### For developers

- The brush editor's range rows keep their step's decimals (0.01 for the spray's ratios and weights).

## 1.4.277 — Painting: the Sketch brush engine (2026-12-23)

- **Added:** the Sketch brush engine, as the original's: thin lines joining each move of the pen to the stroke's earlier points inside the brush; its Brush size page and its Line width, Offset scale and Density options; sketch presets brought in from brush files ([Painting](MANUAL.md#painting))
- **Fixed before release:** the Digital Colors Mixer and Task Sets panels start hidden with the other extra panels

### For developers

- The brush editor's range rows take a `%Key` form: shown in %, kept as 0 to 1 (Density).

## 1.4.276 — Painting: test-run fixes (2026-12-23)

### For developers

- Painting spec: the vector layer test undoes the two metadata edits first; Save Merged of the same pixels is checked by its result (the library keeps one item); the fast Ctrl+Z check is a test of its own, so the long undo test stays within its time.

## 1.4.275 — Painting: active channels (2026-12-23)

- **Added:** a layer's active channels (Red, Green, Blue, Alpha) in Layer Properties, as the original's ([Painting](MANUAL.md#painting))
- **Fixed before release:** a paint layer's metadata (Edit metadata) is read back when the painting is opened again

## 1.4.274 — Painting: Settings menu (2026-12-23)

- **Added:** the painting's Settings menu: Configure opens its page of Settings, Reset All Settings puts the painting's settings back after asking ([Painting](MANUAL.md#painting))

## 1.4.273 — Painting: Help menu (2026-12-23)

- **Added:** the painting's Help menu: system information and About open the About and diagnostics page ([Painting](MANUAL.md#painting))

## 1.4.272 — Painting: Task Sets (2026-12-23)

- **Added:** the Task Sets panel: Record keeps each command used as a button that runs it again; Clear, Save and a chooser of kept sets, as the original's ([Painting](MANUAL.md#painting))
- **Changed:** the Digital Colors Mixer's colours are kept with the painting's settings ([Painting](MANUAL.md#painting))

## 1.4.271 — Painting: template hints (2026-12-23)

### For developers

- Two template hints no longer end in "from" before a quote, which `check:painting` read as an import.

## 1.4.270 — Painting: Digital Colors Mixer (2026-12-23)

- **Added:** the Digital Colors Mixer panel: six colours mixed with the foreground colour by sliders and a two-colour row, as the original's ([Painting](MANUAL.md#painting))

## 1.4.269 — Painting: Show Dockers (2026-12-23)

- **Added:** View › Show Dockers hides or shows every panel of the painting at once, as the original's Settings › Show Dockers ([Painting](MANUAL.md#painting))

## 1.4.268 — Painting: test-run fixes (2026-12-23)

### For developers

- Reload takes `discard` to drop changes without asking; the painting spec reads the mirror and Snapshot checks from the layer (not the picture with its paper), presses Ctrl+] by its key name, and reloads with `discard`.

## 1.4.267 — Painting: templates (2026-12-23)

- **Added:** the painting's File menu has Create Template From Image… and New From Template…: templates are paintings in the Library tagged *template* ([Saving paintings](MANUAL.md#saving-paintings))

## 1.4.266 — Painting: Export and Export Advanced (2026-12-23)

- **Added:** the painting's File menu has Export (a PNG in the Library) and Export Advanced… (PNG, JPEG or WebP with its quality and a JPEG's background), as the original's ([Saving paintings](MANUAL.md#saving-paintings))

## 1.4.265 — Painting: Convert to Shape (2026-12-23)

- **Added:** the Select menu › Convert to Shape: the selection's outline as a vector shape on a vector layer, as the original's ([Painting](MANUAL.md#painting))

## 1.4.264 — Painting: Convert to File Layer (2026-12-23)

- **Added:** the Layers panel's menu › Convert › To file layer: the layer saved as a PNG in the Library and shown by a file layer in its place, as the original's ([Painting](MANUAL.md#painting))

## 1.4.263 — Painting: Edit metadata (2026-12-23)

- **Added:** the Layers panel's menu › Edit metadata…: a layer's creator, publisher, rights, date, title and description, kept in the file, as the original's Dublin Core page ([Painting](MANUAL.md#painting))

## 1.4.262 — Painting: Save Vector Layer as SVG (2026-12-23)

- **Added:** the Layers panel's menu › Import/Export › Save Vector Layer as SVG…: a vector layer's shapes as an SVG of the painting's size in the Library ([Painting](MANUAL.md#painting))

## 1.4.261 — Painting: Save Group Layers (2026-12-23)

- **Added:** the Layers panel's menu › Import/Export › Save Group Layers…: each group layer as a PNG in the Library, as the original's ([Painting](MANUAL.md#painting))

## 1.4.260 — Painting: test-run fixes (2026-12-23)

- **Fixed before release:** Save As, Save Incremental Version and Save Incremental Backup of an unchanged painting now make a file of their own, not the same library item again ([Saving paintings](MANUAL.md#saving-paintings))

### For developers

- The painting package no longer imports the app's count words (`check:painting`); the painting spec's `screenOf` follows a mirrored or turned view, its drags use a drag of its own (the harness's is for the endless canvas), and the Layers menu test lists the Transform groups.

## 1.4.259 — Painting: print size, refresh, reload, open as untitled (2026-12-23)

- **Added:** View › Zoom, Rotate, and Mirror › View Print Size (100% is the printed size), a Refresh canvas command, and in the File menu Reload and Open existing Document as Untitled Document ([Saving paintings](MANUAL.md#saving-paintings))

## 1.4.258 — Painting: Clones Array (2026-12-23)

- **Added:** the Layers panel's menu has Clones array…: clone layers of a layer in a grid, as the original's; clone layers can now be moved by an offset, kept in the file ([Painting](MANUAL.md#painting))

## 1.4.257 — Painting: Split Alpha › Save Merged (2026-12-23)

- **Added:** Split alpha › Save merged… on a transparency mask saves its layer with the mask as alpha, as a PNG in the Library ([Painting](MANUAL.md#painting))

## 1.4.256 — Painting: Save Layer and Import Layer (2026-12-23)

- **Added:** the Layers panel's menu has Import/Export: Save Layer/Mask (a PNG in the Library) and Import Layer as a paint layer or a transparency, filter or selection mask ([Painting](MANUAL.md#painting))

## 1.4.255 — Painting: Split Layer (2026-12-23)

- **Added:** the Layers panel's menu has Split layer…: a layer (or a local selection mask) for every colour of the layer, with the original's options ([Painting](MANUAL.md#painting))

## 1.4.254 — Painting: Reset Display and Merge Selected Layers (2026-12-23)

- **Added:** View › Zoom, Rotate, and Mirror › Reset Display puts the painting's view upright, not mirrored, all in view ([Painting](MANUAL.md#painting))
- **Added:** Merge with Layer Below (`Ctrl`+`E`) with several layers picked merges them into one, as the original's Merge Selected Layers ([Painting](MANUAL.md#painting))

## 1.4.253 — Painting: Create Copy and Close All (2026-12-23)

- **Added:** the painting's File menu (the arrow beside Save) has Create Copy From Current Image (a copy in a new tab) and Close All (`Ctrl`+`Shift`+`W`, changes asked about) ([Saving paintings](MANUAL.md#saving-paintings))

## 1.4.252 — Painting: Save As, incremental versions and backups (2026-12-23)

- **Added:** the painting's Save button has a menu: Save As… (`Ctrl`+`Shift`+`S`), Save Incremental Version (`name_001.ora`) and Save Incremental Backup (`F4`, the old file kept as `name~000.ora`) ([Saving paintings](MANUAL.md#saving-paintings))

## 1.4.251 — Painting: Color Range (2026-12-23)

- **Added:** the painting's Select menu has Color Range…: select a kind of colour, or the highlights, midtones or shadows, with a fuzziness ([Painting](MANUAL.md#painting))

## 1.4.250 — Painting: Scale Selection and Display Selection (2026-12-23)

- **Added:** the painting's Select menu has Scale… (the selection's box to a new size) and Display Selection (`Ctrl`+`H`, its outline hidden or shown) ([Painting](MANUAL.md#painting))

## 1.4.249 — Painting: Transform layers and Transform All Layers (2026-12-23)

- **Added:** the Layers panel's menu has the original's Transform and Transform All Layers: mirror, scale, rotate, shear and offset the picked layers or every layer, the painting's size kept ([Painting](MANUAL.md#painting))

### For developers

- An older layer turn function that nothing called is removed; the layer transforms share the Image menu's commands (`target`).

## 1.4.248 — Painting: Show Canvas Only and Full Screen Mode (2026-12-23)

- **Added:** in the painting, Show Canvas Only (`Tab`) hides the bars and panels and takes the window full screen; Full Screen Mode (`Ctrl`+`Shift`+`F`) ([Painting](MANUAL.md#painting))

## 1.4.247 — Painting: mirror the view round the cursor or the canvas (2026-12-23)

- **Added:** in the painting, Mirror View Around Cursor (`Alt`+`M`) and Mirror View Around Canvas (View › Zoom, Rotate, and Mirror) keep the point under the pointer, or the painting's middle, where it was ([Painting](MANUAL.md#painting))

## 1.4.246 — Painting: Wrap Around Mode (2026-12-23)

- **Added:** Wrap Around Mode in the painting (`Shift`+`W`): the painting shown repeated round itself, strokes past an edge coming in at the other, in both directions or one ([Painting](MANUAL.md#painting))

### For developers

- The painting spec's starting layout lists the Palette and Snapshot panels.

## 1.4.245 — Painting: mirror painting (2026-12-23)

- **Added:** mirror painting in the painting: the Horizontal and Vertical Mirror Tools paint each stroke again across a line, with a handle to move it and a menu to hide, lock or center it ([Painting](MANUAL.md#painting))
- **Fixed before release:** the Snapshot panel has icons of its own, and the Remove buttons of the Snapshot and Palette panels show the app's Remove icon

## 1.4.244 — Painting: the Snapshot panel (2026-12-23)

- **Added:** the painting's **Snapshot** panel: copies of the whole painting kept while it is open, switched back to (one undo step), renamed and removed ([Painting](MANUAL.md#painting))

## 1.4.243 — Painting: fixes from the test run (2026-12-23)

- **Fixed before release:** a brush's settings may again be changed by any setting name the original uses, not only those its file already lists; a panel shown at the pointer by its key stays centred on the pointer while its content is drawn ([Painting](MANUAL.md#painting))

### For developers

- The painting spec: the pen-slider test and the Edit menu test are skipped in Firefox (pen input through Chromium's protocol; no clipboard access for tests there); the curve's middle point may read 127 or 128; the colour smudge test waits for the saved preset to be read back; the Threshold slider is found by its exact name.

## 1.4.242 — Painting: the Palette panel (2026-12-23)

- **Added:** the painting's **Palette** panel: a palette's swatches in their groups; a swatch pressed is the colour, an empty place takes the foreground colour; find by name; add, edit and remove swatches and groups; the palette's own undo; lock; save into its file; new, import, remove and export palettes; the Palette Editor for its name, columns and groups ([Painting](MANUAL.md#painting))

### For developers

- A painting command can hand back the file work it still does (`wait` on its result), which its command waits for.

## 1.4.241 — Painting: guides follow the painting (2026-12-23)

- **Changed:** a painting's guides go with it when it is scaled, mirrored or turned, as they already did for a crop and Resize Canvas: a quarter turn makes a horizontal guide vertical, any other turn only moves them, and a shear leaves them ([Painting](MANUAL.md#painting))

## 1.4.240 — Painting: Image Split along the guides (2026-12-23)

- **Added:** the painting's **Image Split** window has **Use horizontal guides** and **Use vertical guides**: the painting is cut along its guides instead of into even pieces, and the preview shows them ([Painting](MANUAL.md#painting))

## 1.4.239 — Painting: a filter mask keeps its selection (2026-12-23)

- **Added:** a painting's filter mask made while something is selected shows its filter only there, and is painted on like a transparency mask (white shows the filter, black hides it); it is kept in the file (B133) ([Painting filters](MANUAL.md#painting-filters))

## 1.4.238 — Painting: commands that check what they are given (2026-12-23)

- **Fixed before release:** the painting's commands refuse settings of the wrong kind (a layer's filter or transform, a layer style's parts, a brush setting it does not have, the Fill and Enclose tools' options, the reference images to pick) instead of taking them; deleting a brush preset or reference images asks first when an outside caller does it; the Brush Editor's **Save** shows its icon ([Painting](MANUAL.md#painting))

### For developers

- The shortcuts test picks *Add a key for Undo* by its exact name (*Undo last point* is beside it).

## 1.4.237 — Painting: HSV Adjustment's sliders (2026-12-23)

- **Changed:** the painting's **HSV Adjustment** window as the original's: with **Colorize** the hue runs 0 to 360 and the saturation 0 to 100 (kept so in the filter's settings), switching it moves each slider to the same place along its new range, and every slider's bar shows its colours ([Painting filters](MANUAL.md#painting-filters))

### For developers

- A filter can say what its rows' `when` reads beyond its values (`view`), what a change moves with it (`follow`) and its bars' colours (`track`); a value shown by rows of different ranges is kept within the widest.

## 1.4.236 — Painting: Threshold's histogram (2026-12-23)

- **Added:** the painting's **Threshold** window as the original's: the lightness histogram (**Logarithmic** or not) and a slider for the level beside its number ([Painting filters](MANUAL.md#painting-filters))

## 1.4.235 — Painting: curves with numbers (2026-12-23)

- **Fixed before release:** *Name from title* kept a lone `*` or `_` of a heading out of the file name instead of turning it into `-`; only bold, italic, struck and code marks around words are left out now ([Saving notes](MANUAL.md#saving-notes))
- **Added:** the painting's curves windows (Color Adjustment, Cross-channel) as the original's: the point pressed as **Input** and **Output** numbers to type, the channel's histogram behind the curve (**Logarithmic** or not), **Reset**, and the black-to-white strips along the curve ([Painting filters](MANUAL.md#painting-filters))

## 1.4.234 — Painting: the Levels window (2026-12-23)

- **Added:** the painting's **Levels** window as the original's: lightness only or each channel, the channel's histogram (linear or logarithmic, fit or cut long peaks), input and output sliders with their handles and numbers, the resets, and **Auto Levels** in its own window, shown at once and taken back by Cancel ([Painting filters](MANUAL.md#painting-filters))

### For developers

- `levels-widget.ts` (the window's part, its histogram painter, sliders and auto levels); Levels' values are hidden defaults of the filter now, kept in range where they are used. New unit tests and an end-to-end test.

## 1.4.233 — Painting joins the notes and memory fixes (2026-12-23)

- **Changed:** one branch holds everything again: the painting work (layer styles, the Histogram and Channels panels, the vector layer's toolbar fix) and the notes and memory fixes (name from title, pictures' memory) ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.232 — Painting: the Channels panel (2026-12-23)

- **Added:** the painting's **Channels** panel, as the original's: Blue, Green, Red and Alpha with a small picture each; a tick shows or hides a channel on the view, one colour alone shows in grey, a double-click keeps one colour ([The Painting view](MANUAL.md#the-painting-view))

### For developers

- New Channels unit and end-to-end tests; the panel lists in the painting tests have Channels.
- A saved brush preset's file name comes from the shared name rules (`src/doc/file-names.ts`), as `check:name-rules` asks.

## 1.4.231 — Painting: the Histogram panel; vector layer tools (2026-12-23)

- **Added:** the painting's **Histogram** panel, as the original's: blue, green and red counted over the whole painting, drawn in their colours over a dark ground with a grid, again a moment after the painting changes ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed before release:** on a painting's vector layer, a tool chosen in the floating toolbar (Shape, Pen, Text…) went back to Select at once, as the canvas behind gave it its own tool again ([Painting layers](MANUAL.md#painting-layers))

### For developers

- New Histogram unit and end-to-end tests; the panel lists in the painting tests have Histogram.

## 1.4.230 — Painting: layer styles (2026-12-23)

- **Added:** the painting's **Layer Styles** window, as the original's: **Drop Shadow**, **Inner Shadow**, **Outer Glow**, **Inner Glow** and **Color Overlay** made from a layer's shape, shown on the painting as they change, kept as one undo step by OK, put back by Cancel, and saved in the painting's file ([Painting layers](MANUAL.md#painting-layers))
- **Added:** **Copy Layer Style** and **Paste Layer Style**, in the Layers panel's right-click menu and the Edit menu ([Painting layers](MANUAL.md#painting-layers))

### For developers

- The painting tests: the rectangle selection is pressed away from the guide; the panels' start lists have Grid and Guides, Overview and Compositions; a new layer styles test and unit tests.

## 1.4.229 — Notes named by their title (2026-12-23)

- **Added:** *Name from title* in Settings > Notes, on by default: saving a note names its file by the note's title, or by its first heading when it has none, as written (`My Plan: Part 1` becomes `My Plan- Part 1.md`). Only characters other systems refuse (`/ \ : * ? " < > |`) and those a link cannot hold (`# ^ [ ]`) change. Only that note's own file is renamed, in its own folder, and links to it follow; text files and day notes keep their names, and no other file is ever renamed or moved (B147) ([Saving notes](MANUAL.md#saving-notes))

### For developers

- `noteFileName` (`notes/note-dates.ts`) and `cleanNoteName` (`doc/file-names.ts`) back, as written only (no clean style, no day notes, never a `.txt`); setting `notes.nameFromTitle` (default on), read into `AutoDates.rename`; `OpenNote.renameFromNote` after the save, through `session.renameAssets` (a rename of that item in the app, ADR 0212). The E2E harness starts with it off (as `notes.editorMode`); `notes.spec.ts` turns it on and checks the rename; `prop-types.test.ts` has the name's rules

## 1.4.228 — Pictures take the memory the screen needs, files keep their names (2026-12-22)

- **Fixed:** a big picture on a canvas (a photo, a scan) shown bigger than a quarter of the screen was unpacked with all its pixels (48 MB for a 12-megapixel photo), and the pictures on the screen were never let go, so a board of photos used gigabytes while you worked on it and kept much of it once you stopped. Each picture is now drawn from a copy of 512, 1024, 2048 or 4096 pixels that is as big as it is shown on your screen (all its pixels only when you zoom in past that), a copy a zoom has passed by is let go at once when memory is short, and at rest only the copy each picture on the screen is shown from stays. A board of 60 photos looked at a few at a time: the page at most 968 MB before, 590 MB now, while editing; 594 to 397 MB at rest. Pictures look the same: none is drawn from fewer pixels than the screen shows (B144) ([How it works](MANUAL.md#how-it-works))
- **Fixed:** an empty file put in a library folder outside the app (`work in progress.txt`, made in a file manager) was renamed by the desktop app to `work in progress-2.txt`, then `-3`, `-4` each time it was renamed back, deleted and made again, or the app restarted. A missing item of the same name in other capitals (`WORK IN PROGRESS.txt`) still held the name, and the new file was moved aside for it. A file in its place now never moves for another item's name; the missing item of that name comes back under the new file instead (B146) ([Names on disk](MANUAL.md#names-on-disk))
- **Fixed:** every empty file was taken for a copy of every other one, since they all have the same (empty) content: the details listed them all under *Same file as …* (each one missing when opened, the list growing with each new file), `is:copy` found them, and an empty file deleted made another one's item take its place. Empty files are now each an item of their own; two new files of one content at once are both listed (the second was left out); a file renamed outside the app is followed by its own item, never left behind as a missing copy (B146) ([Copies of a file](MANUAL.md#copies-of-a-file))
- **Changed:** a missing item's details in the desktop app say its file is not in the workspace folder, and point to *Find moved files*, in place of asking to import the same file again (which added another file beside it); a missing copy in *Same file as …* says *Missing*

### For developers

- `AssetLibrary`: the copies `LEVELS` (512, 1024, 2048, 4096) picked by the size shown in the pixels drawn (`get`'s `shownPx` is device px now: `scene-renderer` multiplies by the drawing's ratio, so a soft preview asks for a small copy; `texture-host` by `devicePixelRatio`); `wantedKey`; `Decoded.servedAt` (drawn from as a stand-in) beside `lastUsed` (asked for); `evict` lets a copy go that another copy of the file was asked for 250 ms after (`SUPERSEDED_MS`), but not the last one a file was drawn from while the one asked for is made; `releaseExcept(files, copies)` with `shownAssets()` giving each picture's copy at its size (in use or not: at rest nothing is); `drawImageObject` reads a reduced copy's height by its own rounding (a window past it lost a row in Firefox); `assets.test.ts` (three cases), `frames.spec.ts` (shown near 1024 device px, at rest one 1024 px copy per picture)
- `LibraryMirror.write`: a file that fits (`fits`) is kept whatever `taken` holds; `missingOf(content, path)` picks the missing item of a content a new file is (same name, then same folder, then any; an empty file only by its name in its folder), in `scanThesePaths` and `scanFiles`, before `addCopy` (which no longer needs the first item's file there); twins of one new content in one look are copies once the first is in; `EMPTY_CONTENT` (`assets/library-match.ts`) is left out of `takeOverCopies`, `findMoved`, `twinsOf` and the details' copies; `desktop.spec.ts` "empty files are each a file of their own" (fails on 1.4.197)
- The version skips to 1.4.228, past the painting tool's branches

## 1.4.227 — Painting: the Compositions panel (2026-12-22)

- **Added:** the painting's **Compositions** panel, as the original's: which layers show kept by a name, applied by a double-click, updated, renamed, moved and deleted, and **Export Images** for a PNG of each ticked one in the library; kept with the painting ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.226 — Painting: patterns in the filters (2026-12-22)

- **Added:** Halftone's **Gradient**, **Pattern** and **Multigrid** screens, as the original's, with all their settings ([Painting filters](MANUAL.md#painting-filters))
- **Added:** dithering by a pattern in Gradient Map and Palettize: a pattern picker under Threshold Mode, as the original's ([Painting filters](MANUAL.md#painting-filters))
- **Changed:** Fast Color Overlay's **Custom** lists the original's 138 blend modes, in its order, with its maths ([Painting filters](MANUAL.md#painting-filters))

## 1.4.225 — Painting: the Overview panel (2026-12-22)

- **Added:** the painting's **Overview** panel, as the original's: the whole painting small with the view's outline, a press or drag to move the view, the wheel to zoom; the view's zoom and angle, Mirror view, and Pin navigation controls ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.224 — Painting: the grid, guides and rulers (2026-12-22)

- **Added:** the painting's grid, guides and rulers, as the original's: **Show Rulers**, **Rulers Track Pointer**, **Show Guides**, **Lock Guides**, **Show Grid** (`Ctrl`+`Shift`+`'`), **Show Pixel Grid** and the **Snap To** menu in **View**; guides dragged out of the rulers, moved in any tool and taken off by dragging them out, each one undo step ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** the **Grid and Guides** panel: the grid's type (rectangle, isometric legacy, isometric), spacing, angles, subdivisions, line styles and colours and offset, and the guides' settings ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** the shape tools, the Line tool, the rectangle, ellipse and polygonal selections, the Gradient tool and the Crop tool's handles snap to the grid, the guides, whole pixels, the painting's edges and its centre, as each is turned on; `Shift` places without snapping ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.223 — Painting: vector layers' toolbar fixed (2026-12-22)

- **Fixed:** on a painting's vector layer, the floating toolbar's tools, colours and commands now act on that layer, not on the canvas behind the Painting view ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed:** a reference image's opacity and saturation changed together are both kept, each as its own undo step ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.222 — Painting: Paste into Active Layer (2026-12-22)

- **Added:** the painting's **Edit** > **Paste into Active Layer** (`Ctrl`+`Shift`+`V`), as the original's: what was copied is held by the Transform tool over the active layer, placed and sized there, then kept as one step ([The Painting view](MANUAL.md#the-painting-view))
- **Changed:** **Paste as Reference Image** and a reference image's **Copy** use the same system clipboard as the painting's Cut, Copy and Paste ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.221 — Painting: the Patterns panel and Fill with Pattern (2026-12-22)

- **Added:** the painting's **Patterns** panel, as the original's: every pattern of the resource folder shown repeated, the current one's name and size, a search and **Import patterns** ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** **Fill with Pattern** and **Fill with Pattern (Opacity)** in the painting's **Edit** menu

## 1.4.220 — Painting: the Halftone filter (2026-12-22)

- **Added:** the **Halftone** filter (Filter › Artistic), as the original's: Intensity, Independent Channels or Alpha, each screen made by a generator (Screentone, Color or Simplex Noise) with its own settings, its hardness, invert, and the foreground and background colours with their opacities; Screentone has every pattern, shape, interpolation and equalization of the original's, its size by resolution or pixels, shear, rotation and pixel-grid alignment (B133) ([Painting filters](MANUAL.md#painting-filters))
- **Changed:** a setting that depends on another hidden setting is hidden too, and a group with nothing to show has no title

## 1.4.219 — Painting: Stroke Selection (2026-12-22)

- **Added:** **Stroke Selection…** in the painting's **Edit** menu, as the original's: the selection's edge painted with the current brush, or as a solid line of a width with a fill of its inside ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.218 — Painting: Separate Image and Image Split (2026-12-22)

- **Added:** **Separate Image…** in the painting's **Image** menu, as the original's: the colour channels as new layers, grey or in colour, with the alpha copied, left out or a layer of its own ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** **Image Split…**, as the original's: the painting cut along lines into pieces saved in the Library as JPEG, OpenRaster or PNG, numbered row by row or column by column

## 1.4.217 — Painting: vector layers with the canvas's own tools (2026-12-22)

- **Added:** **vector layers** in a painting (**Add** > **Vector layer**, `Shift`+`Insert`): shapes, paths, text, comic panels and speech balloons made with the canvas's own tools and floating toolbar over the painting, each change one undo step of the painting, saved with it ([Painting layers](MANUAL.md#painting-layers))

## 1.4.216 — Painting: Image Properties and the background colour (2026-12-22)

- **Added:** the painting's **Image** menu has **Properties…** (size, resolution, layers, colour space and the background) and **Image Background Color and Transparency…**, as the original's: a colour under every layer, with its opacity, kept with the painting ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.215 — Painting: the filter window's linked sizes and groups (2026-12-22)

- **Changed:** in the filter window, Blur, Gaussian Blur, Edge Detection, Height to Normal Map and Pixelize link their two sizes with a chain button, as the original's; Color Balance, Wave and Phong Bumpmap show their settings under the original's group titles, each with its Reset; Index Colors shows its colours as the original's grid of shades and ramps, each with its tick ([Painting filters](MANUAL.md#painting-filters))
- **Added:** Gradient Map's and Palettize's Noise dithering, from the original's own random values and seed ([Painting filters](MANUAL.md#painting-filters))

## 1.4.214 — Painting: the Edit menu (2026-12-22)

- **Added:** the painting's **Edit** menu, as the original's: **Cut** and **Copy** of the selection (soft or **sharp**), **Copy merged**, **Paste** back in place, **Paste at Cursor**, **Paste into New Image**, **Paste as Reference Image**, a picture from another program pasted as a new layer, and **Fill Special** at the brush's opacity; cuts and copies go on the system clipboard too ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed:** in the painting, **Fill with Background Color** (`Backspace`) filled with the foreground colour
- **Fixed:** a paste in the Painting view no longer puts the picture into the Library behind it

## 1.4.213 — Painting: the original's Filter menu (2026-12-22)

- **Changed:** the painting's **Filter** menu is the original's release: Apply Filter Again (`Ctrl`+`F`), Apply Filter Again (Reprompt), then Adjust, Artistic, Blur, Colors, Edge Detection, Emboss, Enhance, Map and Other, each filter with the original's name, settings, defaults and maths, and its shortcuts (`Ctrl`+`I`, `Ctrl`+`Shift`+`U`, `Ctrl`+`U`, `Ctrl`+`L`, `Ctrl`+`M`, `Ctrl`+`B`); Brightness and contrast, which the release does not have, is gone (B133) ([Painting filters](MANUAL.md#painting-filters))
- **Added:** 50 of the release's 51 filters, among them Auto Contrast, Dodge, Burn, Color Adjustment curves per channel, Cross-channel, Slope Offset Power, Index Colors, Oilpaint, Pixelize, Raindrops, Blur, Motion Blur, Lens Blur, Color Transfer, Color to Alpha, Fast Color Overlay, Propagate Colors, Edge Detection, Gaussian High Pass, Height to Normal Map, the six Emboss filters, Sharpen, Mean Removal, both noise reducers, Gradient Map, Normalize, Palettize, Phong Bumpmap, Round Corners, Small Tiles, Random Noise, Random Pick, Wave and Reset Transparent; the filter window picks a gradient, a palette or a library picture where a filter needs one ([Painting filters](MANUAL.md#painting-filters))
- **Added:** palettes (`.kpl` and `.gpl`) in the painting's resource folder are listed for Palettize ([Painting filters](MANUAL.md#painting-filters))

## 1.4.212 — Painting: the Reference Images tool (2026-12-22)

- **Added:** the **Reference Images** tool, as the original's: pictures over the painting added from the library, the clipboard, the active layer or what shows; picked, moved, sized, turned and slanted on the canvas, with Opacity, Saturation, Keep aspect ratio and Save Location, its right-click menu, and saved with the painting; **Show Reference Images** in the View menu ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.211 — Painting: the Image menu (2026-12-22)

- **Added:** the painting's **Image** menu, as the original's: **Rotate** (90° right and left and 180° exactly, any angle in its window), **Shear Image**, **Mirror Image Horizontally** and **Vertically**, **Scale Image To New Size** (`Ctrl`+`Alt`+`I`, with the original's scaling filters and print size), **Offset Image**, **Resize Canvas** (`Ctrl`+`Alt`+`C`, with its anchor and picture) and **Trim to Current Layer**; every layer, mask and the selection change together ([The Painting view](MANUAL.md#the-painting-view))
- **Changed:** a painting keeps its resolution (pixels per inch) in its file

## 1.4.210 — Painting: the curvilinear perspective and perspective ellipse assistants (2026-12-22)

- **Added:** the **Curvilinear Perspective** and **Perspective Ellipse** assistants, as the original's: strokes follow circles through two vanishing points, or the ellipse inside a square seen in perspective ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.209 — Painting: the ellipse, spline and perspective assistants (2026-12-22)

- **Added:** the **Ellipse**, **Concentric Ellipse**, **Fish Eye Point** and **Spline** assistants, as the original's, that strokes snap to, with their handles' snaps while a key is held ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** the **Perspective** assistant, as the original's: a grid from four corners with its vanishing points, strokes kept to its lines, its **Subdivisions**, and a side's middle drawn out to make the next grid ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** the **2 Point Perspective** assistant, as the original's: two vanishing points and a centre of vision, a fading grid with its **Density**, **Enable vertical ruler**, side handles that line it up, and `Ctrl`, `Ctrl`+`Shift` and `Alt` drags that keep its shape ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.208 — Painting: the Assistant tool and its rulers (2026-12-22)

- **Added:** the **Assistant** tool, as the original's: Ruler, Infinite Ruler, Parallel Ruler and Vanishing Point assistants placed by clicks, each with its editor (Move, Snapping, Lock, Duplicate, Delete), Limit assistant to area, ruler subdivisions and fixed length, the vanishing point's density, global and custom colours, and saved with the painting ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** **Snap to Assistants** for the Freehand brush and the Multibrush (Magnetism, Snap to Single Line, Snap Eraser; `Ctrl`+`Shift`+`L`) and for the Line tool, and the **View** menu's Show Painting Assistants and Show Assistant Previews ([Painting brushes](MANUAL.md#painting-brushes))

## 1.4.207 — Painting: the colorize mask (2026-12-21)

- **Added:** the **Colorize mask** tool and colorize masks, as the original's: key strokes of colour flow out over the line art to its lines on **Update**, with Edit key strokes, Show output, edge detection, gap close hint, clean up, limit to layer bounds, and Transparent and Remove for each key stroke ([Painting brushes](MANUAL.md#painting-brushes))

## 1.4.206 — Painting: the Smart patch tool (2026-12-21)

- **Added:** the **Smart patch** tool, as the original's: what the brush paints over is filled from the picture round it, with **Accuracy** and **Patch Radius** in Tool Options ([Painting brushes](MANUAL.md#painting-brushes))

## 1.4.205 — Painting: the Enclose and fill tool (2026-12-21)

- **Added:** the **Enclose and fill** tool, as the original's: an area drawn round line art (rectangle, ellipse, Bezier curve, lasso or brush) fills the regions inside it that its target picks, regions on the area's edge left out unless included, with the Fill tool's other options ([Painting brushes](MANUAL.md#painting-brushes))

## 1.4.204 — Painting: the Magnetic selection (2026-12-21)

- **Added:** the **Magnetic selection** tool, as the original's: anchors joined along the picture's edges, laid by themselves while dragging, moved by dragging, closed on the first anchor; its Filter Radius, Threshold, Search Radius and Anchor Gap in Tool Options, with Complete and Discard ([Painting selections](MANUAL.md#painting-selections))

## 1.4.203 — Painting: the Bezier curve selection (2026-12-21)

- **Added:** the **Bezier curve selection** tool, as the original's: corners and curves clicked and dragged out, then selected closed, with the selection tools' modes and adjustments ([Painting selections](MANUAL.md#painting-selections))

## 1.4.202 — Painting: the Freehand path tool (2026-12-21)

- **Added:** the **Freehand path** tool, as the original's: a line drawn freehand made into curves, kept as drawn or straightened, then painted with its fill and outline; `Shift` closes it ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.201 — Painting: the Bezier curve tool (2026-12-21)

- **Added:** the **Bezier curve** tool, as the original's: corners and curves clicked and dragged out, ended open or closed, painted with its fill and outline; Autosmooth curve and angle snap in Tool Options ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.200 — Painting: the Dynamic brush tool (2026-12-21)

- **Added:** the **Dynamic brush** tool, as the original's: the stroke follows a weight pulled by the pointer, with its **Mass** and **Drag** in Tool Options ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed before release:** the Multibrush tool's **Move origin** and **Add subbrushes** stay on once pressed (a press turned them on and off again at once) ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.199 — Painting: the Multibrush tool (2026-12-21)

- **Added:** the **Multibrush** tool (`Q`), as the original's: each stroke painted again round an origin by symmetry, mirror, scatter, snowflake, at points added or at intervals, as one undo step; its origin moved and reset; its options in Tool Options ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed before release:** `Ctrl`+`T` picks the Transform tool ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.198 — Painting: the Measure tool (2026-12-21)

- **Added:** the **Measure** tool, as the original's: a line dragged shows its length and its angle in Tool Options; `Shift` for 15° steps, `Alt` to move it, `Ctrl` to measure from another line; lengths are in px only for now ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.197 — Names other systems refuse, when you say so (2026-12-21)

- **Added:** when the Library lists items or folders whose names hold `\ : * ? " < > |` (fine on Linux, refused on other systems), it asks once in one dialog: every such name with a tick and its new name, and what to use instead, **Dash**, **Underscore** or **Other** (one character you type; a space counts, a character others refuse cannot be used; your pick is kept for next time). **Rename** renames only the ticked ones through the same rename as any other (Undo, note links, the files on disk); a new name that another item or folder has there gets `-2`, so nothing is overwritten. **Not now** changes nothing, and a name left as it is is not asked about again. **Check file names**, in the commands, lists every such name again whenever you want, and says when there is none. Nothing is renamed by itself; no setting was added (B142) ([Names on disk](MANUAL.md#names-on-disk))

### For developers

- `RenameRule` `{ mode: "safe", with }`, `refusedElsewhere` / `swapRefused` / `fitsSwap` in `doc/file-names.ts`; `RenameOptions.taken` numbers a new name another has in its place (`RenameItem.place`, `whole` for folders), `title`, `intro`, `cancel`; the command `library.checkNames` (`auto`: only names not offered before); names left as they are in the workspace setting `library.namesLeft` (no row), the pick in the device setting `library.nameSwap` (no row); off in `#debug` until `nameCheckTesting({ auto: true })`; `desktop.spec.ts` (the dialog, Not now, unticked, a clash, a restart); `rename-rules.test.ts`
- The version skips 1.4.168 to 1.4.196, which the painting tool's branch uses, so one number is never two builds

## 1.4.197 — Painting: the Transform tool (2026-12-21)

- **Added:** the **Transform** tool (`Ctrl`+`T`), as the original's free transform: a box round the layer's paint or its selected part to move, turn, scale, slant and mirror, with the point it turns round; its values in Tool Options; its right-click menu; `Enter` keeps it as one step and `Escape` takes it back ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.196 — Painting: the selection tools' right-click menu (2026-12-21)

- **Added:** with a selection tool, the right button opens its **Selection Actions** menu in place of the pie, as the original's: Select all, Deselect, Reselect, Invert selection, Cut or Copy selection to new layer, Transform (Grow, Shrink, Border, Smooth and Feather, while there is a selection) and Trim to selection ([Painting selections](MANUAL.md#painting-selections))

## 1.4.195 — Painting: the scratchpad's fills; less sent back at the pen's lift (2026-12-21)

- **Fixed before release:** the scratchpad starts white and shows its fills at once (they showed only where a stroke was painted afterwards) ([The Painting view](MANUAL.md#the-painting-view))
- **Changed:** when the pen is lifted, a stroke painted on the graphics card comes back as one channel where the card allows it, a quarter of what crossed back before ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.194 — Painting: the brush editor's presets (2026-12-21)

- **Added:** the brush editor's **Presets** panel, as the original's: the presets by engine and tag, picked there; **New preset from an engine** (its own preset to start from) and **Delete the brush preset** (out of the lists, its file kept); its arrow hides it ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.193 — Painting: the brush editor's scratchpad (2026-12-21)

- **Added:** the brush editor's **Scratchpad**, as the original's: try the brush there (the middle button moves its view, the right one picks a colour), fill it with the preset's icon, the image, the gradient or the background colour, or reset it to white; its arrow hides it ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.192 — Painting: rename a brush preset (2026-12-21)

- **Added:** **Rename the brush preset** in the brush editor, as the original's: a name field with Save and Cancel where the name stands; the preset saved by its new name, its changes kept ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.191 — Painting: the brush editor's switches (2026-12-21)

- **Added:** the brush editor's switches, as the original's: **Eraser switch size** and **Eraser switch opacity** (the eraser keeps a size and an opacity of its own) and **Temporarily Save Tweaks To Presets** (off: a brush's changes go when another brush is picked); kept for the whole workspace ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.190 — Painting: the masked brush (2026-12-21)

- **Added:** the masked brush, as the original's: a second tip laid along the same stroke with its own spacing, opacity, flow, size, ratio, rotation, mirror and scatter, which masks the stroke by its blending mode (Multiply, Darken, Overlay, Colour Dodge, Colour Burn, Linear Burn, Linear Dodge, Hard Mix and Hard Mix Softer (Photoshop), Subtract); its size follows the brush's; a brush with it always washes; brush files that use it paint as they say ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.189 — Painting: every texturing mode (2026-12-21)

- **Added:** the Pattern page's texturing modes, as the original's: Multiply, Subtract, Darken, Overlay, Colour Dodge, Colour Burn, Linear Dodge, Linear Burn, Hard Mix and Hard Mix Softer (Photoshop), Height, Linear Height and their Photoshop kinds, with **Soft texturing** and **Auto Invert For Eraser**; brush files that use them paint as they say ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.188 — Painting: the airbrush (2026-12-21)

- **Added:** the Airbrush and Rate pages, as the original's: an airbrush lays dabs by time as well as by spacing (or by time alone with **Override Spacing**), at its rate a second, also while the pen rests; Rate follows the pen; brush files that use it paint as they say ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed before release:** Overwrite brush preset keeps a brought-in brush's own picture without stopping ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.187 — Painting: overwrite a brush preset (2026-12-21)

- **Added:** **Overwrite brush preset** in the brush editor, as the original's: a changed brush's preset saved again by its name with its picture (a brush with no preset file of its own gets one in your brushes folder); Reload shows only while the brush is changed ([The Painting view](MANUAL.md#the-painting-view))

### For developers

- `painting.brushOverwrite`

## 1.4.186 — Painting: the pixel brush's colour options (2026-12-21)

- **Added:** the pixel brush's colour pages, as the original's: Source (the paint colour, the gradient in use, or a colour at random for each dab), Mix (between the paint colour and the second colour), Darken, Hue, Saturation and Value; each dab keeps its own colour where dabs overlap, as the original lays them; brush files that use them paint as they say ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.185 — Painting: Hue, Saturation and Value for the colour smudge brush (2026-12-21)

- **Added:** the colour smudge brush's Hue, Saturation and Value pages: the paint colour turned at each dab as the original turns it, by the pen or by chance; brush files that use them paint as they say ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed before release:** the brush editor's sign that the brush was changed goes away when it is reloaded ([The Painting view](MANUAL.md#the-painting-view))

## 1.4.184 — Painting: the colour smudge brush, and saving a new preset (2026-12-21)

- **Changed:** colour smudge brushes paint as the original's colour smudge brush: the paint is taken from where the last dab was by the smudge length, smeared or dulled to one colour sampled there (as far as the smudge radius reaches), the paint colour added by the colour rate, in its newer or older way of mixing, worked as exact numbers through the stroke; brush files that use it now paint as they say ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** the colour smudge brush's pages in the brush editor: Smudge Length with its mode, **Smear alpha** and **Use new smudge algorithm**, Smudge Radius and Overlay Mode (the paint taken from all the visible layers) ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** **Save new preset…** in the brush editor keeps the brush as it is now, by a name you give, as a brush file with its picture in your brushes folder ([The Painting view](MANUAL.md#the-painting-view))

### For developers

- `painting.brushSave` (`name`); the painting's state has `brushSmudge`

## 1.4.183 — Painting: the brush editor (2026-12-21)

- **Added:** the brush editor (**Edit brush settings**, `F5`), as the original's: the engine's options in their categories, each option's strength, pen settings, sensors and curve, its curve shapes, calculation mode and shared curve; the brush tip, blending, spacing, mirror, scatter, sharpness, painting mode and texture pages; Reload takes the changes back ([The Painting view](MANUAL.md#the-painting-view))
- **Changed:** Sharpness pulls dabs onto whole pixels only when the brush aligns its outline to the pixel grid, and its Soften edge is painted, as the original's ([The Painting view](MANUAL.md#the-painting-view))
- **Changed:** a brush whose blending page has Eraser on erases, as the original's ([The Painting view](MANUAL.md#the-painting-view))

### For developers

- `painting.brushEditor`, `painting.brushSettings` (the settings by their keys in brush files), `painting.brushReload`

## 1.4.182 — Painting: the Crop tool (2026-12-21)

- **Added:** the Crop tool (`C`), as the original's: a rectangle dragged out and changed by its eight handles, with its place, size and ratio in Tool Options (each size with a lock), Center, Grow past the edges, the image or only the layer, and thirds, fifths, passport photo or crosshair guides; a double-click, `Enter` or Crop applies it, and a click afterwards takes the last crop up again ([The Painting view](MANUAL.md#the-painting-view))
- **Changed:** Crop to selection keeps the selection, moved with the painting ([Painting selections](MANUAL.md#painting-selections))

### For developers

- `painting.crop`, `painting.cropOptions`

## 1.4.181 — Painting: SVG gradient stops (2026-12-21)

- **Fixed before release:** an SVG gradient's foreground and background stops are read by their attribute's own name, so the app keeps no outside address ([Brush files](MANUAL.md#brush-files))

## 1.4.180 — Painting: the Zoom tool (2026-12-21)

- **Added:** the Zoom tool, as the original's: a click zooms in a level there, the right button or its Zoom out mode out, a box dragged fills the view ([The Painting view](MANUAL.md#the-painting-view))

### For developers

- `painting.zoomTool`, `painting.zoomMode`

## 1.4.179 — Painting: the Gradient tool (2026-12-21)

- **Added:** the Gradient tool (`G`), as the original's: a drag paints a gradient over the layer or the selection, in nine shapes (Linear, Bi-linear, Radial, Square, Conical, Conical symmetric, Spiral, Reverse spiral, and Shaped, which follows the selection's outline), repeated forwards or alternating, reversed, its repeats' hard edges softened, dithered; one undo step ([Painting brushes](MANUAL.md#painting-brushes))
- **Added:** the gradient button on the bar: foreground to background, foreground to transparent, and the gradients of the resource folder and its bundles (GIMP and SVG gradients), each with its picture ([Brush files](MANUAL.md#brush-files))

### For developers

- `painting.gradient`, `gradientOptions`, `gradientPick`; `src/painting/gradient.ts` (gradient files, the shapes, the repeats, the shaped gradient's outline weights and spline), `src/painting/gradient-options.ts`; `ops.drawGradient`; the resource index is version 2 and lists gradients (`indexedGradients`); `PaintingHost.gradientFiles`, `pickResource`

## 1.4.178 — Painting: the Select menu's windows in front (2026-12-21)

- **Fixed before release:** the Select menu's windows (Feather, Grow, Shrink, Border) opened behind the painting's bar, where their OK could not be pressed: they open in the middle of the view, in front, as a layer's properties do ([Painting selections](MANUAL.md#painting-selections))

## 1.4.177 — Painting: the shape tools (2026-12-21)

- **Added:** the shape tools, as the original's: **Line** (`Shift` in steps of 15°, `Alt` moves it, the pen's pressure along it, painted as you drag, a guide), **Rectangle** and **Ellipse** (`Shift` square, `Ctrl` from the middle, `Alt` moves, `Ctrl`+`Alt` turns; a fixed width, height or ratio; rounded corners), **Polygon** and **Polyline** (clicked point by point), each filled with the foreground or background colour and outlined with the brush as Tool Options say, each one undo step ([Painting brushes](MANUAL.md#painting-brushes))
- **Added:** Polygonal selection; the rectangular and elliptical selections turn, grow from their middle and keep a fixed size as the Rectangle and Ellipse tools do, and a rectangle's corners can be rounded ([Painting selections](MANUAL.md#painting-selections))

### For developers

- `painting.shape`, `shapeOptions`, `shapeUndoPoint`; `painting.select` takes `angle`, `rx`, `ry` and the kind `polygon`; `src/painting/shapes.ts` (the box drag, the 15° line, the line's points), `src/painting/shape-options.ts`; `ops.drawFigure`

## 1.4.176 — Painting: the Fill tool and the colour selections (2026-12-21)

- **Added:** the Fill tool (`F`), as the original's: a contiguous region, every region of a similar colour (`Shift`) or the selection (`Alt`), in the foreground or background colour; the layers it looks at, a boundary colour, threshold, spread, gaps in line art closed, the selection as a boundary, anti-aliasing, grow or shrink to the darkest pixels, feather, and a drag that fills more regions ([Painting brushes](MANUAL.md#painting-brushes))
- **Added:** Contiguous selection and Similar colour selection, with their threshold, spread and reference layers ([Painting selections](MANUAL.md#painting-selections))
- **Added:** every selection tool's Tool Options have the original's Anti-aliasing, Grow and Feather, and a fifth action, Symmetric difference (`Ctrl`+`Alt`); `Ctrl` makes a new selection
- **Changed:** adding to, taking from and intersecting a selection is worked out pixel by pixel as the original does; intersecting with no selection selects nothing

### For developers

- `painting.floodFill`, `fillOptions`, `selectContiguous`, `selectSimilar`, `selectOptions`; `src/painting/fill.ts` (the scanline fill with gap closing, colour difference, anti-aliasing, grow to the darkest pixels), `src/painting/fill-options.ts`; `Painting.composeOnly`; selection mode `xor`

## 1.4.175 — Painting: the Select menu (2026-12-21)

- **Added:** the Select menu, as the original's: Select all, Deselect, Reselect, Invert selection, Select opaque, and **Feather selection…** (`Shift`+`F6`), **Grow selection…**, **Shrink selection…** (with **Shrink from image border**), **Border selection…** (with **Anti-aliasing**) and **Smooth**, each one undo step, each window opening with what it last kept ([Painting selections](MANUAL.md#painting-selections))

### For developers

- `painting.selectFeather`, `selectGrow`, `selectShrink`, `selectBorder`, `selectSmooth` (`radius`, `ask`); `src/painting/select-filters.ts`; the debug hook's share of the painting selected is read exactly

## 1.4.174 — Painting: a pie's settings on the app's own rows (2026-12-21)

- **Fixed before release:** the toolbox started one tool wide: it starts two wide, as the original's
- **Changed:** a pie's Preferences and Save location, and a cycling key's long press, are the app's own rows of settings: each name beside its slider and number, its list, its switch or its colour; its own colours show only while **Own colours** is on, and a slider dragged follows the pointer to its end ([Quick keys](MANUAL.md#quick-keys))

### For developers

- `QuickHost.rows`

## 1.4.173 — Painting: panels and windows on the app's own rows (2026-12-21)

- **Changed:** the Layers panel's blending mode and opacity, the Brushes panel's size, opacity and pressure switches, and the Timelapse panel's settings are drawn with the app's own rows of settings, as Tool Options and the filter window are: each name beside its slider and its number, a double-click on a name or a slider puts the value back; a pressure switch off hides the value it sets ([Painting layers](MANUAL.md#painting-layers))
- **Changed:** a layer's properties open in the app's own dialog, with the same rows; `Enter` keeps them, `Esc` cancels
- **Changed:** the layer opacity moved again and again is one undo step, as the original's

### For developers

- `Painting.change(…, merge)`: a change merged into the last step with the same key; `LayersCtx.rows` and `dialog`; `SettingRowsOptions.bound`

## 1.4.172 — Painting: zooming and turning as the original's (2026-12-21)

- **Changed:** `+`, `=` and `-` zoom where the pointer is, not at the middle of the view, and they and the wheel go a level at a time through the original's levels (50 %, 66.7 %, 100 %, 133 %, 200 % …), from where the painting's shorter side is 100 px to 9000 % ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** `Ctrl`+`Space` (or `Ctrl` and the middle button) and a drag up or down zooms at the point pressed, and with `Alt` a level at a time; `Shift`+`Alt`+`Space` and a drag turns the view 15° at a time (it was `Ctrl`)
- **Fixed before release:** the Colour panel's selector stayed small in a tall panel: it grows to the room the panel has
- **Fixed before release:** the toolbox showed one tool to a row where two fit
- **Fixed before release:** holding `Space` showed the brush's cursor: it shows an open hand, closed while it drags, and holding `Ctrl` or `Shift` with it shows a lens or two turning arrows, as the original's

### For developers

- `zoomLevels`, `nextZoom` and `prevZoom` in `src/painting/app.ts`; `viewCursorCss` in `src/painting/cursor.ts`

## 1.4.171 — Painting: the toolbox as a panel (2026-12-21)

- **Changed:** the Toolbox is a panel as the others, as the original's: a thin strip in place of a title bar moves it to any side, into a group as a tab or into a window of its own; its side can be made wider or narrower, and Panels hides it. Its tools come in the original's sections, a line between two, as many on a row as its width holds; docked below or in a window wider than tall, it is laid across. Its right-click menu sets the icons' size (12 to 64 px; **Default** by the screen's width) and which side its rows fill from ([The Painting view](MANUAL.md#the-painting-view))

### For developers

- `DockPanel.strip`, `min` and `fit` (in place of `slim`); `Layout.sized`, a side's size 0 meaning what its panels fit; the command `painting.toolbox`

## 1.4.170 — Painting: each panel's action bar (2026-12-21)

- **Changed:** every painting panel has three parts, as the app's own panels: its title bar, its content, which scrolls, and an action bar fixed at its bottom for its main buttons, the whole width of the panel, so they stay in view however far the content scrolls. Layers has the original's bottom row there, in its order and with its names (Add, Duplicate, Move down, Move up, Properties, and Delete at the far end), with its settings beside the opacity; Brushes has its search there, Versions **Save checkpoint** and Timelapse its play, export and clear buttons ([The Painting view](MANUAL.md#the-painting-view))
- **Changed:** a panel's content lines up with its title, and its scrollbar keeps its room as the app's own panels do

### For developers

- `DockPanel.bar` and the painting tool's `bars`; `.pt-actionbar` (on the app's `.panel-foot`)

## 1.4.169 — Painting: the filter window as the app's own dialog (2026-12-21)

- **Fixed before release:** with the graphics card showing the painting, a filter's preview did not show on the canvas while its window was open ([Painting filters](MANUAL.md#painting-filters))
- **Changed:** a filter's window is the app's own dialog, the size of its other list dialogs: its title names the filter, the list of every filter is the app's own folding list beside the settings, and the settings are the app's own rows (a name over its slider and number); at its bottom, the list button and **Preview** on the left, **Create filter mask**, **Cancel** and **OK** on the right ([Painting filters](MANUAL.md#painting-filters))

### For developers

- `PaintingHost.dialog`, `treeGuides` and `treeSlot`; `curveField` in `src/painting/filter-window.ts`; a stand-in sheet shown in place of a layer counts as a change for the graphics card's copy

## 1.4.168 — Painting: panels shown whole, in the app's own rows (2026-12-21)

- **Fixed before release:** the Colour panel's selector ran past the panel's bottom when the panel was wide; it is now as large as the panel lets it be shown whole, the smaller of its width and height, as the original's ([The Painting view](MANUAL.md#the-painting-view))
- **Changed:** Tool Options are drawn with the app's own rows of settings (the ones of the Adjust panel and the pattern panel): each name over its slider and number field, the whole width of the panel, so long names no longer wrap or squeeze their controls, and nothing runs past a narrow panel's edge; a double-click on a name or a slider puts it back; the delay's radius shows while Delay is on ([Painting brushes](MANUAL.md#painting-brushes))

### For developers

- `Setting.exp` (a slider that gives small values more room) and `mountSettings({ namesOver })` in `src/ui/setting-rows.ts`; the painting tool reaches them through its host (`PaintingHost.settingRows`)

## 1.4.167 — A folder's name back as it was (2026-12-21)

- **Fixed:** a library folder whose name holds a character other systems forbid (`My Art: 2024?`, which Linux allows), renamed in the desktop app and then put back with Undo, came back on the disk as `My Art- 2024-`. The app now remembers how each folder is spelled on the disk, so Undo and Redo bring back the exact name (B139) ([Names on disk](MANUAL.md#names-on-disk))

### For developers

- `LibraryState.spelled` (folder id to its name as spelled on disk, kept in the mirror's state); `diskDir(id, named)` walks the folder's chain and takes the remembered spelling while no other folder holds it; `desktop.spec.ts` renames `Art: 2024?` to `Archive`, undoes, redoes and undoes again

## 1.4.167 — Painting: Brush Preset History; quiet at rest from the main line (2026-12-21)

- **Added:** a Brush Preset History panel, as the original's: the brushes used last with their pictures, newest on top, a press picks one; right-click to forget one, clear it, choose how a brush used again moves (Static Positions, Move to Top on Use, Bubble Up on Repeated Use) and how many it keeps (10 at first) ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed:** with *Information shown* on More or Technical, the app asked the screen for a new frame 60 times a second or more for ever, only to count them, which kept the page and the graphics process busy and a computer's fans loud with nothing changing (about 12% of the processor at rest, measured on a 21 GB workspace): frames are now counted only while the canvas draws, and at rest the readout says *At rest* (B125) ([The interface, settings and keys](MANUAL.md#the-interface-settings-and-keys))
- **Fixed:** a canvas left open held every picture it had shown since it opened, up to the memory for pictures: after 30 seconds at rest, those not on the screen are let go and made again when they come back into view. On a 21 GB workspace after panning across 150 photos, the page took 972 MB at rest before and about 480 MB after, the whole app about 1.4 GB before and 0.9 GB after; with 3,000 pictures placed, 1.03 GB before and 0.80 GB after (B125, B68) ([How it works](MANUAL.md#how-it-works))
- **Fixed:** two timers woke the page at rest for nothing, 20 times a second (the end of a video's range, now looked at only while one plays) and every 2 seconds (the memory for pictures, now a moment after the canvas draws) (B125)
- **Fixed:** past Linux's limit on watched folders, the desktop app looked at every file of every folder it could not watch every 30 seconds (twice), which kept its main process busy at rest in a large workspace: each folder's own date is looked at, and its files only when it changed, or every 5 minutes for a file saved again under the same name (B125) ([Limitations](MANUAL.md#limitations))

### For developers

- `src/painting/preset-history.ts`; the command `painting.presetHistory`; a menu row can be a section's title (`MenuItem.heading`)
- `FrameStats.onDrawn`; the HUD's frame meter runs from the canvas's frames and rests 1 s after the last; `AssetLibrary.releaseExcept`, the canvas engine's `shownAssets()` and the debug hook's `restNow()`
- The desktop app's folder watching is its own module, `desktop/watch-tree.ts`, with what it uses to watch and look given to it (`tests/unit/watch-tree.test.ts`: at rest past the limit, 6,070 file looks in 0.4 s before, fewer than 48 after)
- `frames.spec.ts`: a new test counts every frame asked for and every timer fired at rest with the Technical readout on (no frame, at most two timers); the readout test counts frames while the view moves and sees *At rest* after; the decoded pictures test lets go of those off the screen at rest and keeps those on it
- Measured with the packaged desktop app under xvfb on a 21 GB workspace (8,300 items, 72 missing, 150 photos of 12 megapixels and 4 videos placed, a 3D model, sync-app files, 4 GB of new files, 40 folders deep), CPU of each process from `/proc` and memory from Electron's own list: at rest under 1% in every view once the Library's thumbnails are made, no call from the page to the main process at rest

## 1.4.166 — Tidy names, when you ask (2026-12-21)

- **Added:** *Tidy names* in the Rename dialog: the names of the items you picked in lowercase, `_` between words and `-` between parts (`Hand Study (Side).PNG` becomes `hand_study-side.png`), the ending kept in lowercase. **Tidy names…** in a library folder's ⋯ menu opens it for every item of the folder and its subfolders. The preview lists each name with a tick: untick one and it keeps its name. Nothing changes until you press Rename; in the desktop app the files are renamed with their items. It runs only when you ask (B141) ([Rename](MANUAL.md#rename))
- **Added:** every way to rename several items has the tick on each name that changes, to leave some as they are (B141)

### For developers

- `RenameRule` `{ mode: "tidy" }` (`applyRule`), `RenameOptions.mode`, the command `folder.tidy`; `files.spec.ts` renames three items with one unticked; `rename-rules.test.ts`

## 1.4.166 — Painting: the first test's findings (2026-12-21)

- **Added:** Pixel smoothing (lines one pixel wide with no L-shaped corners), and the link beside the two speed values that keeps their ratio; the Stabilizer's sample counts are the same pair as Weighted's distances, at the fastest and the slowest, as in the original ([Painting brushes](MANUAL.md#painting-brushes))
- **Fixed before release:** the cursor settings did nothing: the brush's cursor icon, outline shape (now with the tilt outline), outline while painting, outline colour and the size pressure gives the outline now take effect, the same for the mouse and the pen, and the eraser can have its own ([Painting settings](MANUAL.md#painting-settings))
- **Changed:** *Lock docks* is gone from Workspaces, as the original has no such switch: each panel has its own lock on its title bar, which keeps it from moving, floating or closing and leaves its edges free to size it, as the original's does; the Panels menu lists the panels in the order of the alphabet, ticked when shown, and closes when one is pressed ([The Painting view](MANUAL.md#the-painting-view))
- **Changed:** each step in Undo History shows a small picture of the painting as it was then, and a panel's lock, float and close buttons are named as the original names them ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed before release:** the Colour panel's wheel stayed narrow in a wide panel; it takes the panel's width, as the original's colour selector ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed before release:** a menu that stays open while you choose showed its ticks as they were until it was opened again; every such menu reads its rows again after each choice
- **Fixed before release:** a panel scrolled down went back to the top when any tab was pressed or the panels were drawn again; each panel keeps where it was scrolled, and what had focus ([The Painting view](MANUAL.md#the-painting-view))
- **Fixed before release:** a second checkpoint of a changed layer showed in Versions only after something else drew the list again, and checkpoints could show no picture ([Checkpoints](MANUAL.md#checkpoints))
- **Changed:** the painting is shown through the graphics card where there is one: only what a stroke changed is sent to it, and the view is drawn there at the screen's size. The layers themselves are put together there too (every blending mode, opacity, groups, inherit alpha, transparency masks and colour overlays), so a stroke no longer waits for the whole picture to be put together again on the processor; a painting with a filter or clone layer showing is put together as before. Brushes 16 px and wider paint on the graphics card too: each dab is laid down there as the processor lays it, and the layer gets the same pixels when the pen lifts. Settings › Painting › Canvas graphics acceleration turns it off ([The Painting view](MANUAL.md#the-painting-view))

### For developers

- `src/painting/cursor.ts` (the cursor icons and the brush outline), `src/painting/gl-stroke.ts` (dabs on the graphics card); new settings `painting.outlineEffectiveSize` and `painting.eraser*`; `painting.workspace` no longer takes `lock`; the colour picker's `setSize(px)`

## 1.4.165 — Your files stay as they are (2026-12-21)

- **Fixed:** the desktop app moved or renamed files in the workspace folder by itself. An empty `WIP.txt` added beside a folder of pictures while the app ran was moved into a new lowercase copy of that folder (`my_art_works/wip.txt`), as the notes' *Rename on save* in its *Clean* style overrode *Keep file names* for every text file; and a file named with `? : | * < >`, which Linux allows, was renamed with dashes (`what?.png` to `what-.png`), beside an empty second copy of its folder. A file is now moved or renamed only when you do it to its item in the app (renaming it, filing it in another library folder, renaming or moving its folder, hiding or deleting it); a file you add, whatever its name holds, keeps its name and place (B138) ([Names on disk](MANUAL.md#names-on-disk))
- **Removed:** tidy names (*Keep file names* off: files and folders renamed lowercase with `_` between words), *Sort by kind* (a file at the top of `library/` moved into its kind's folder) and the notes' *Rename on save* (with *Rename day notes*, *File name source* and *File name style*), with their settings. They ran by themselves over your files; they may come back as a Tidy command you run on what you pick, with a preview (B135, B136, B137). Files they renamed before stay as they are ([Names on disk](MANUAL.md#names-on-disk))

### For developers

- `LibraryMirror.write` moves a file that is already on disk only when its item changed in the app since the last write (`changedNow`, less the items `dropFoldersDeletedOutside` took out of a folder deleted outside), when the library folders changed here, or to try again a move that failed (`unplaced`); a file named exactly as its item, in its place, fits whatever characters it holds; a library folder's place on disk is its own spelling first. `tidyName`, `diskExt`, `fitsPlace`, `nameRules`, `noteFileName`, `cleanNoteName`, `LibraryMirror.tidyPreview`, `OpenHooks.keepFileNames`, `sortFiles`, `noteFileKeep`, `onFileRules`, `tidyPreview` and the settings `library.keepFileNames`, `library.sortFiles`, `notes.renameOnSave`, `notes.renameDays`, `notes.nameFrom`, `notes.nameStyle` are gone (ADR 0212); they were last in commit 6d244028
- `desktop.spec.ts` runs every test with the names kept (the tidy names were the default of its tests); the test of names on disk adds `WIP.txt`, `what?.png`, `a:b <c>.png`, `café ☕ ü.png` and `pipe|star*.png` while the app runs and checks that they stay through a tag and a restart, and that a rename and a folder rename in the app do move them

## 1.4.165 — Painting: a solid base (2026-12-21)

- **Changed:** brushes from the resource folder are listed from an index kept in it and read only when picked; bundles stay packed; each brush shows its own preset picture, as thumbnails or with names ([Brush files](MANUAL.md#brush-files))
- **Added:** each painting panel has a title bar with its name, its lock, Float and Close; tabs reorder when dragged along them; floating windows move by their title bar, size from every side and corner, and dock back where they were ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** a Tool Options panel: the freehand brush's smoothing, None, Basic, Weighted or Stabilizer, each with its own settings (it takes the place of the Brushes panel's stabilizer slider; Basic at first); the selection tools' action ([Painting brushes](MANUAL.md#painting-brushes), [The Painting view](MANUAL.md#the-painting-view))
- **Added:** an Undo History panel: every step, and a press goes back or forward to one ([The Painting view](MANUAL.md#the-painting-view))
- **Changed:** a checkpoint can be saved for any layer, not only a paint layer: a group, fill, filter, clone or file layer, or a mask, with all it holds ([Checkpoints](MANUAL.md#checkpoints))
- **Changed:** the Layers panel's settings, as sliders: thumbnail size and tree indentation; blending info, its opacity and inline; a box on each row to pick layers ([Painting layers](MANUAL.md#painting-layers))

### For developers

- `MenuItem.range` (`ui/more-menu.ts`): a menu row with the app's slider, told its value a moment after it stops and when it is let go; a menu kept open reads its rows again after a command finishes
- `painting.layersView` replaces `painting.layerThumbs`; `painting.smoothing` replaces `painting.stabilizer`; new `painting.selectAction` and `painting.historyStep`; `src/painting/smoothing.ts`, `tool-options.ts` and `history-panel.ts`; `painting.dockPanel` takes `lock` and `float: false`; `painting.workspace` takes `titles`

## 1.4.164 — Quiet at rest (2026-12-21)

- **Fixed:** with *Information shown* on More or Technical, the app asked the screen for a new frame 60 times a second or more for ever, only to count them, which kept the page and the graphics process busy and a computer's fans loud with nothing changing (about 12% of the processor at rest, measured on a 21 GB workspace): frames are now counted only while the canvas draws, and at rest the readout says *At rest* (B125) ([The interface, settings and keys](MANUAL.md#the-interface-settings-and-keys))
- **Fixed:** a canvas left open held every picture it had shown since it opened, up to the memory for pictures: after 30 seconds at rest, those not on the screen are let go and made again when they come back into view. On a 21 GB workspace after panning across 150 photos, the page took 972 MB at rest before and about 480 MB after, the whole app about 1.4 GB before and 0.9 GB after; with 3,000 pictures placed, 1.03 GB before and 0.80 GB after (B125, B68) ([How it works](MANUAL.md#how-it-works))
- **Fixed:** two timers woke the page at rest for nothing, 20 times a second (the end of a video's range, now looked at only while one plays) and every 2 seconds (the memory for pictures, now a moment after the canvas draws) (B125)
- **Fixed:** past Linux's limit on watched folders, the desktop app looked at every file of every folder it could not watch every 30 seconds (twice), which kept its main process busy at rest in a large workspace: each folder's own date is looked at, and its files only when it changed, or every 5 minutes for a file saved again under the same name (B125) ([Limitations](MANUAL.md#limitations))

### For developers

- `FrameStats.onDrawn`; the HUD's frame meter runs from the canvas's frames and rests 1 s after the last; `AssetLibrary.releaseExcept`, the canvas engine's `shownAssets()` and the debug hook's `restNow()`
- The desktop app's folder watching is its own module, `desktop/watch-tree.ts`, with what it uses to watch and look given to it (`tests/unit/watch-tree.test.ts`: at rest past the limit, 6,070 file looks in 0.4 s before, fewer than 48 after)
- `frames.spec.ts`: a new test counts every frame asked for and every timer fired at rest with the Technical readout on (no frame, at most two timers); the readout test counts frames while the view moves and sees *At rest* after; the decoded pictures test lets go of those off the screen at rest and keeps those on it
- Measured with the packaged desktop app under xvfb on a 21 GB workspace (8,300 items, 72 missing, 150 photos of 12 megapixels and 4 videos placed, a 3D model, sync-app files, 4 GB of new files, 40 folders deep), CPU of each process from `/proc` and memory from Electron's own list: at rest under 1% in every view once the Library's thumbnails are made, no call from the page to the main process at rest

## 1.4.164 — The painting tool (2026-12-21)

- **Added:** a painting tool, in a Painting view of its own beside Library and Notes: pixel painting with twelve brushes that follow pen pressure through a curve you can bend, paint that mixes (wet paint, smear, blend) and a blur brush, an eraser mode for any brush, a stabilizer, and colours picked from the painting (B134) ([Painting](MANUAL.md#painting))
- **Added:** paint layers and groups with sixteen blend modes, opacity, locks and lock transparency, merge down, duplicate and peek ([Painting layers](MANUAL.md#painting-layers))
- **Added:** selections in the Painting view: rectangle, ellipse and freehand, Select opaque from a layer, and adding, taking away and intersecting with Shift and Alt; painting, fill and clear stay inside ([Painting selections](MANUAL.md#painting-selections))
- **Added:** quick keys at the pen: pies held on a key (brushes on Q, tools on W, others on keys you set in Settings › Shortcuts), picked by letting the key go; pies you can rearrange and make yourself; keys that cycle opacity, selection tools or brushes, keys held for a moment (eraser, lock transparency), keys held and dragged (undo, size and opacity, zoom and turn), wheels to turn the view or the brush, and a panel that opens under the pointer and goes when the pointer leaves it. The right button opens a pie too ([Quick keys](MANUAL.md#quick-keys))
- **Added:** the Painting view's keys follow the usual painting defaults ([ and ] size, I and O opacity, E eraser, D and X colours, Insert new layer, Ctrl+J, Ctrl+G and more) and are listed and changed in Settings › Shortcuts; they are kept with the workspace (B127)
- **Added:** Settings › Painting, in groups (General, Cursor, Tablet, Canvas input, Display, Colour, Quick keys); every painting setting, the panels' places and the pies are kept with the workspace ([Painting settings](MANUAL.md#painting-settings))
- **Added:** 200 undo steps, and every kind of change (strokes, layers, blend, selections, checkpoints) undone and redone in one step each
- **Added:** checkpoints of a layer to go back to, and a timelapse that keeps a small picture every few strokes, played back, as a GIF or a video ([Checkpoints](MANUAL.md#checkpoints), [Timelapse](MANUAL.md#timelapse))
- **Added:** paintings are saved in the Library as OpenRaster files and go on a canvas as pictures that follow the file ([Saving paintings](MANUAL.md#saving-paintings))
- **Added:** several paintings open at once, each in a tab with its own layers and undo; panels in groups of tabs at the sides (drag a tab to join a group or float it) and workspaces that keep, load and lock the layout ([The Painting view](MANUAL.md#the-painting-view))
- **Added:** brushes paint with their own tip shape, spacing, scatter and texture, and follow pressure, speed, tilt and the stroke's direction through curves, as brush files describe them; each brush has its own size and opacity pressure switches ([Painting brushes](MANUAL.md#painting-brushes))
- **Added:** **Import brushes**: brush presets, bundles, tips and patterns go into a resource folder in the Library, each kind in its own folder, and paint at once; brushes found by tag and by name ([Brush files](MANUAL.md#brush-files))
- **Added:** fill, filter, clone and file layers; transparency, filter, colour overlay, transform and local selection masks; the Layers panel's Add and right-click menus, layer properties (F3) and finding layers by name or colour label ([Painting layers](MANUAL.md#painting-layers))
- **Added:** the selection bar, below the selection while there is one, pinned at the bottom or moved by its grip; Crop to selection ([Painting selections](MANUAL.md#painting-selections))
- **Added:** a status bar with the painting's size, the view's angle (box, dial, flips, Reset angle) and the zoom (box, fits, slider)
- **Added:** the Filter menu: Brightness and contrast, Colour balance, Curves, Desaturate, Hue saturation value, Invert, Levels, Threshold, Posterize, Gaussian blur and Unsharp mask, each previewed on the painting in its window, kept as one undo step or as a filter mask; Apply filter again (Ctrl+F) ([Painting filters](MANUAL.md#painting-filters))
- **Added:** the Painting view's sliders are the app's own: held with a pen they follow it outside the slider, and a double-click puts back their default (the colour picker's too)

### For developers

- The painting tool is switched off in the code, not in Settings: its line in `src/app/packages.ts` (`painting: false`). The app then builds and runs without it, and its code never loads; `#debug-no-painting` runs the app once that way for the tests.
- `src/painting/`: the painting tool as a package that imports nothing of the app (`npm run check:painting`, in CI); `src/ui/painting-host.ts` is its one link, loaded the first time the view opens. Every action is a command `painting.<action>`; strokes, fill and clear are refused to outside callers except in a test setup ([ADR 0211](docs/adr/0211-painting-tool.md))
- `PanelDock` takes its layers' ids (`ids`), for a dock of another view; `zipEntry` of `assets/art-preview.ts` and `pickerPrefs` of `ui/colour-popover.ts` are shared
- `src/painting/tip.ts`, `brush-file.ts` and `resources.ts`: brush tips, brush files and patterns; `filter-window.ts` and `curve-view.ts`: the filter window and the curve editor that the pressure curve shares
- The debug hook's `painting()`, `paintingPixel()` and `paintingSelected()`; `tests/e2e/painting.spec.ts` in a new test group, `painting`; `tests/unit/painting.test.ts`; `tests/shots/painting.shot.ts` for the README's pictures

## 1.4.163 — Find moved files (2026-12-21)

- **Added:** *Find moved files*, in the Library's Missing view of the desktop app, reconnects missing items to their files moved or renamed outside the app: each is found in `library/` by its content and follows the file where it is now, under its name there. When its file is already a second item (a file copied then deleted, which an older version took in as a new item, and someone then tagged, noted or placed), it asks first, then joins the two into one item with the tags, note, properties and places on canvases of both. No file is moved, renamed or deleted. At start, the app says when such pairs are there (B124) ([Deleting and Trash](MANUAL.md#deleting-and-trash))

### For developers

- `LibraryMirror.findMoved` and `joinCopy` (`FolderSync.findMoved`, `joinCopy`); the command `library.findMoved`; the join moves the second item's places with `Session.followAsset` before it goes
- `desktop.spec.ts`: the test of moves made of a copy and a delete also joins a missing item with its tagged, placed copy after a restart, and checks that the files on disk are the same before and after
- Checked by hand with 1.4.149: 42 files with notes and places moved, renamed, copied then deleted and their folder renamed, while it ran and while closed; the new version brought back all of them but those whose copy was worked on (6), which Find moved files joined; two stayed missing as said (a file moved then changed, one moved out of `library/`); no file on disk changed

## 1.4.162 — PhotoCraft 0.24.6, keeping your theme (2026-12-20)

- **Changed:** PhotoCraft inside canvast is version 0.24.6 (was 0.23.1). The full edition grows to about 55 MB; Lite is unchanged (B66) ([PhotoCraft](MANUAL.md#photocraft))
- **Fixed:** the theme chosen in PhotoCraft, Pro or any other, light or dark, comes back each time it opens, also after a restart: PhotoCraft switches to Pro as it starts and saves that over your choice, so canvast puts your choice back with a small action of its own (*Your theme (canvast)*, set *canvast*, never kept) (B66) ([PhotoCraft](MANUAL.md#photocraft))
- **Fixed:** with PhotoCraft 0.24, its actions and the keys that play them would have been lost between starts (it keeps them in a new way), and canvast could not open its presets once it had moved them on: both are kept with the workspace now (B66) ([PhotoCraft](MANUAL.md#photocraft))
- **Fixed:** with PhotoCraft 0.24.6, a picture sent to it, or pasted in it, would have opened twice (it takes a file dropped on its page twice): canvast hands pictures to its own *File › Open* instead, so each opens once (B66) ([PhotoCraft](MANUAL.md#photocraft))
- **Fixed:** the PhotoCraft tab could be missing when the app was slow to load (it checked for PhotoCraft before the page was read to its end, which its larger 0.24.6 build made likelier); the app now starts once the page is read (B66) ([PhotoCraft](MANUAL.md#photocraft))
- **Fixed:** after canvast opened a picture in PhotoCraft, its tool keys (B for the brush and the others) could stop working until a click elsewhere: the keys canvast presses in it are now let go a moment later, as a hand does (B66) ([PhotoCraft](MANUAL.md#photocraft))
- **Changed:** a picture pasted in PhotoCraft opens as a document of its own, where it was placed as a layer of the document open: 0.24.6 would place it twice, and its web build has no other way to place a picture. It becomes a layer again once a PhotoCraft with its fix is in (B123) ([PhotoCraft](MANUAL.md#photocraft-1))

### For developers

- `prefs.ts`: `themeValues`, `themeAction` and `withThemeAction` (the action played by `actions.play:<name>` on F13, its step `prefs.set`); `state.ts` puts it in before a start and takes it and its key out of what is kept, and keeps a newer PhotoCraft's action keys (`withActionKeys`); `presets.ts` opens its database at whatever version it is and reads its paired actions record (`[revision, actions.json, keys]`)
- `frame.ts` `handOver`: files go to its `file.open` by a spare key (`FILE_KEYS`, F14, added to its alternate shortcuts in `preparePrefs` and taken out of what is kept), and its file picker is answered with them; when no picker comes within 10 s (a dialog of its up) they are dropped on its page as before, and a picker that comes later is closed. `press` lets a key go three of its frames after it went down (waited for by frame, not by time: a slow frame would hold both) (let go in the same frame, its runtime kept it held and took the next key as a chord). `main.ts` `start` waits for `DOMContentLoaded` (the `photocraft-data` block follows the script) and `photoCraftPayload` does not keep a miss while the page is still loading. Its web build leaves `file.placeEmbedded` off (no `files` service), so a paste opens too. PhotoCraft's fix of the double drop (#24251, after 0.24.6) makes the drop safe again (B123)
- `scripts/artcraft/photocraft/check.mjs` checks that a release still plays an action by a key (`actions.play:`), keeps `actions.json` and has `prefs.set`, and notes when its web build stops setting Pro at each start
- `photocraft.spec.ts`: a light theme, a shortcut and the toolbar kept when closed and opened again and after a restart (the frame looks light), and Pro chosen stays Pro; its spare key opens its File › Open and a picture pasted goes through it; unit tests of the theme action, the action keys and the spare key

## 1.4.161 — The folder-writing notice stops coming back (2026-12-20)

- **Fix:** the desktop app's notice *Writing to the workspace folder: N of M files* no longer comes back again and again while you work (panning, using the 3D view, adding a tag). Library items whose file is missing from the workspace folder (deleted or moved outside the app, listed under Missing) were moved again to their place at every change of the library: the move failed quietly each time, and the notice counted them each time. A missing item's file is now left as it is and not counted; it is still found again by its content if it comes back (B121)

### For developers

- `LibraryMirror.write` asks the disk for the sizes of the files it would move, in batches of 500, and leaves out those that are not there before counting and moving
- `desktop.spec.ts`: the test of a library folder deleted outside the app files an item in that folder and checks that two later changes of the library move no file; `__canvastDebug.folderFilesWritten()` counts the files the folder writes have had to move or write

## 1.4.160 — Two pictures taken again (2026-12-20)

- **Docs:** the picture of the ZIP view shows two studies of the sample pack picked, by their file names, where it showed made-up names from before the samples changed ([ZIPs and comic books](MANUAL.md#zips-and-comic-books))

### For developers

- `zip-view` (`tests/shots/views.shot.ts`) picks two studies that are in the pack it makes; `pen-kinds` (`tests/shots/craft.shot.ts`) has 4 min, as the other pictures drawn item by item: about a minute alone, it went past its 2 min beside the film pictures in a run of every picture. Both taken again and in `docs/screenshots/shots.json` (B120)

## 1.4.159 — Picture runs take only what changed (2026-12-20)

### For developers

- The `Screenshots` workflow takes again only the pictures whose inputs changed since they were last taken: the picture's own test, what every picture shares (the scene helpers, the harness, the sample art, the build) and the parts of the app its file shows (`AREAS` in `scripts/shots-plan.mjs`; a file no rule names counts for every picture). The fingerprints are kept in `docs/screenshots/shots.json`, updated with the pictures when *push* is ticked. A run after a change only to words or tests takes no picture (34 s); one picture's test changed takes it in 1.6 min, where a run by name took about 4 (B119)
- The showcase is drawn only for the pictures that open it (it took 1.5 min of every run); *all* takes every picture, as before a release, and *grep* still takes the pictures named. The end-to-end tests are not touched: every test still runs every time
- Found by a run of every picture: `pen-kinds` and `zip-view` fail to be taken now; they are left out of the record, so the next run tries them again (B120)

## 1.4.158 — A short README, the full manual beside it (2026-12-20)

- **Docs:** the README is short now: what canvast is, the animation and a few pictures, how to install it on Linux, and links to the website and to the full manual. The whole manual, every word of the old README, is in [MANUAL.md](MANUAL.md) and on the website; it says "manual" where it said "README", and its project scripts list `npm run check:site`

### For developers

- The manual is `MANUAL.md`: `scripts/pages/build-site.mjs`, `check:shots` and `scripts/write-captions.mjs` read it; `check:site` also fails when a link of `README.md` goes to no file or no heading
- The release notes send an older bullet's `README.md#section` link to `MANUAL.md#section`; a bullet links its section as `([Move a folder](MANUAL.md#move-a-folder))` (CLAUDE.md)
- CLAUDE.md: *Manual format* (was *README format*), and the manual is the one place where documentation is written; SECURITY.md links the manual

## 1.4.157 — New README pictures and animation (2026-12-20)

- **Docs:** the README's pictures and its animation show the developer's own studies (pencil, MS Paint and digital, some of them fan studies of real people and characters), credited by @emarpiee in [CREDITS.md](docs/screenshots/CREDITS.md), shown whole and with no file metadata; everything else in them (shapes, patterns, notes, balloons, clips) is made in canvast by the shots. The old masters' prints are gone (B81) ([the README](README.md))
- **Docs:** the comic, panel, balloon, type, print, film and clip pictures show what the tools do, made in canvast with its own tools and with no story or scene: a page lettered with each kind of balloon, the panel layouts and a cut at an angle, five balloon kinds side by side, a tail and its options, type on a plain card, and the app's own film of a page; caption boxes have no tail, so no picture is made outside the app or looks half finished, and no study is shown as something it was not made for
- **Docs:** a new picture of a Blender file in the 3D view (B88), and the Export pictures taken again with the simpler Export dialog (B101)
- **Docs:** 33 new pictures for what came after 1.4.0: the Notes view and its tabs, tasks, kanban, calendar and alarms, the pens, own brushes and symmetry, bending, smudging and perspective, tracing, light and print looks, linked copies, fills made of drawings, styles with modes, the picker's layouts and eyedropper, a turned view, printing and filming a sheet, isolating, surfaces, saved searches, the first minutes and an AI agent drawing (161 pictures in all) (B107)
- **Fixed:** letting go of a video's or sound's position slider while it was paused kept the new place by a change no command made, which the app's own check of its rules reported; it goes through the player's command now, as its buttons do (B109) ([Video, audio and GIFs](README.md#video-audio-and-gifs))
- **Fixed:** with a selection near the top of the view, its rotate handle sits below it, and the line joining the two now starts at the bottom edge, no longer drawn from the top edge across the whole box (B118)
- **Docs:** the animation at the top shows the pens, fills made of drawings, perspective, tasks, kanban and the calendar too, and is much lighter: 640 px wide at 10 frames a second with 96 colours (B108)

### For developers

- `docs/screenshots/captions.json`: every picture's file, section, use and alt text, the animation's, and the studies' credits in one list (written by `scripts/write-captions.mjs`, checked by `check:shots`); the owner's *Flowers and pets* canvas in `scripts/showcase/canvases/` (`tests/shots/patterns.ts` imports it); the comic tools' demonstrations in `tests/shots/comic-demo.ts` (the drawn comic of `comic-art.ts` is gone)
- `media.control` has a `seek` action (`at`: seconds); the player's position slider runs it when it is let go of; `assets.spec.ts` drags it
- The `Screenshots` and `Showcase GIF` workflows take a *push* input: ticked, they commit what they made into `docs/screenshots` on their branch (never `main`)
- `tests/shots/planner.shot.ts` and `tests/shots/craft.shot.ts` (new); `scripts/showcase/motion/`: clips `pens`, `objfill`, `persp`, `tasks`, `kanban`, `calendar`, two rows more in `comp.html` (74 s), and `Rec.ctl` finds a Properties control as the harness's `barControl` does
- `scripts/showcase/art/`: the 30 studies, at most 900 px, stripped of metadata; their file names are the owner's own; `art.json` keeps each one's title (the words of its file name, nothing invented), date and credit, and for a fan study whom or what it is of

## 1.4.156 — Shorter links on the website (2026-12-20)

- **Fixed before release:** on the website's features, front and help pages, each section's heading is its link, with a short "Manual →" (or "More →") under it, in place of a long underlined line such as "Drawing and vector editing in the manual" ([Trying it online](README.md#trying-it-online))

## 1.4.155 — A simpler Export dialog, Blender files and outside changes (2026-12-20)

- **Changed:** the Export dialog shows first what most exports need: a large preview, the format, the size, the background and the name, with the file it makes under it. Everything else (saved settings, the size of each, print resolution, padding, name patterns, the ZIP's name, extra copies) is under **More options**, whose button names what is set there. The title counts what goes ("Export 1 of 2 objects", as the count under the pictures), a picture left out turns grey and says *Left out*, a few pictures are shown big, one file is never put in a ZIP, *SVG* is no longer offered twice, the words are plain ("Print resolution", "Saved settings", name parts as *Name*, *Number*, *Width* in place of `{name}`, `###`, `{w}`), and a greyed *Copy* says why beside it (B101) ([Export…](README.md#export))
- **Added:** Copy in the Export dialog works for one picture ticked among several (B101) ([Export…](README.md#export))
- **Changed:** turning *Keep file names* off (Settings > Saving to the library) renames the files and folders already in the workspace folder at once, so it asks first: how many files and folders, two of them by old and new name, and that links in notes follow. *Cancel* leaves it on; with nothing to rename it asks nothing (B102) ([Names on disk](README.md#names-on-disk))
- **Added:** Blender files (`.blend`, compressed or not; tested with files of Blender 4.2 and 5.3) show and open in the 3D view as the other 3D models do, with a picture in the Library, the lit view and the line art: their mesh objects where the scene places them, read without Blender (B88) ([PDFs and 3D models](README.md#pdfs-and-3d-models))
- **Fixed:** a snoozed alarm rang again after its task was ticked done; it is cancelled now, and a notice says so (B82) ([Alarms](README.md#alarms))
- **Fixed:** panning with a tablet pen sometimes zoomed: while a pen or mouse pans, nothing zooms, and a turn of the wheel stays a pan or a zoom until it pauses. Two fingers on a touch screen still pan and zoom together (B72) ([Moving around](README.md#moving-around))
- **Fixed:** a video set to play at another speed while it was still loading went on at normal speed (B77) ([Video, audio and GIFs](README.md#video-audio-and-gifs))
- **Fixed:** a library file saved under a new name by its program (the old file gone and the new one there at once) became a new item, the old one shown as missing; it stays the same item now, its tags and places kept (B91) ([Changes made outside the app](README.md#changes-made-outside-the-app))
- **Fixed:** a canvas file (`.cvst`) copied into a board's folder from another workspace was left alone; it becomes a canvas of that board (B92) ([Changes made outside the app](README.md#changes-made-outside-the-app))
- **Fixed:** with *Write note properties* off, a tag taken out of a note's file outside the app stayed in the library (B93) ([Changes made outside the app](README.md#changes-made-outside-the-app))
- **Fixed:** the same library item changed on two devices before they synced kept only one device's change; tags and fields are combined now (B94) ([Changes made outside the app](README.md#changes-made-outside-the-app))
- **Fixed:** a note's picture in the Library kept the old look of a picture it shows after that picture changed outside the app (B95) ([Changes made outside the app](README.md#changes-made-outside-the-app))
- **Fixed:** workspace settings changed on two devices before they synced kept only the newer device's, a different setting changed on each included; each keeps its own change now (B96) ([Changes made outside the app](README.md#changes-made-outside-the-app))

### For developers

- `src/assets/blend.ts` reads a `.blend` (its DNA, the older and newer mesh layouts, object matrices with parents) and `src/assets/zstd.ts` is a Zstandard decoder (RFC 8878) for compressed ones; the model worker turns the meshes into parts. `tests/e2e/blend.ts` writes small `.blend` files for tests
- `LibraryMirror.tidyPreview()` (through `WorkspaceMirror` and the storage hook `tidyPreview`) says what turning Keep file names off would rename; `settingsCore` and `settingCommands` take an `ask` that confirms a change before `settings.set` or a toggle writes it
- `mergeItems` (`library-mirror.ts`) and `mergeSettings` (`workspace-mirror.ts`) combine two devices' changes from the version both started from: the library keeps a `base` table (`desktop/library-db.ts`), the workspace `settingsBase`; `LibraryCalls.sync` takes the copies to merge
- `WorkspaceMirror.takeForeignCanvases`, `LibraryMirror.savedUnderNewName`, `Session.adoptNoteProps(hash, was)`, the alarms' `settleDone`
- PhotoCraft stays 0.23.1: 0.24.6 and its main branch set the Pro theme at each start and offer no command a key can run to set it again (B66); the update issue the workflow opened is closed
- Tests: `desktop.spec.ts` (renamed saves, a copied-in canvas, note tags, the ask before tidy names), `file-views.spec.ts` (a compressed `.blend`), `navigation.spec.ts` (a pen's pan never zooms), `sheets.spec.ts` (the Export dialog's counts, Copy, More options); unit tests of the `.blend` reader, Zstandard, the merges and snoozed alarms

## 1.4.154 — Faster test runs on GitHub (2026-12-20)

### For developers

- The `Tests` workflow packs every end-to-end test of every project into 19 jobs of about the same length (`scripts/ci-plan.mjs`), in place of one job per group and project: 41 jobs, the desktop one alone 22 min, and more than GitHub's 20 machines, so some waited up to 7 min. A run now takes about 13 min where it took 23 (alone) to 40 (with a re-run), every job starts at once when no other run is using the machines, and `desktop.spec.ts` is cut into three jobs by its tests (B100)
- The plan lists the tests with Playwright itself (`playwright test --list`), so every test still runs on every push to `main`, every pull request and every run by hand, and a new spec or test is in by itself; the full suite on Sundays is packed the same way. The times in `scripts/lib/ci-test-times.json` only balance the jobs: refresh them now and then from a green run with `node scripts/ci-test-times.mjs <run id>`
- A run of only some tests (*Run workflow* with a *spec*) no longer stops a run of the whole suite on the same branch: they are separate concurrency groups
- `colour-picker.spec`: waits for the pen's colour to be kept before its reload (a race in the test the new jobs showed, after `assets.spec` in the same browser)

## 1.4.153 — The website's credits as written (2026-12-20)

- **Fixed before release:** the website's gallery shows each study's credit exactly as the studies list writes it, so NFT art and event pieces are not called personal studies ([Trying it online](README.md#trying-it-online))

## 1.4.152 — The website's gallery wording (2026-12-20)

- **Fixed before release:** the website's gallery says it is a small selection of the developer's studies, shown as examples, not all of them; a study's picture is described by its title only, as the studies list gives it, with nothing added ([Trying it online](README.md#trying-it-online))

## 1.4.151 — canvast's website (2026-12-20)

- **Added:** a website for canvast at its GitHub Pages address, in the app's dark look: a front page with the moving picture and a Download for Linux button, a page of features, a gallery with a small selection of the developer's studies (each opening full size, with its credit), a help page, and the whole README as a manual of 23 pages, with a list of pages beside each and the whole manual on one page to search it. It works on phones. It goes online with the next release ([Trying it online](README.md#trying-it-online))
- **Changed:** the page that asks which edition to open moves to `try/` on the website; the app's files keep their addresses, so links to them and the work kept in the browser stay as they are ([Trying it online](README.md#trying-it-online))

### For developers

- `scripts/pages/build-site.mjs` (`npm run site`, into `dist-site/`) builds the website from `website/` and `README.md`, with the notes editor's renderer; pictures and the studies' credits come from `docs/screenshots/captions.json`, and a picture it does not list is a placeholder
- `npm run check:site` (in CI) fails when a word of the README is missing from the manual, a link inside the site goes nowhere or a picture is missing
- `.github/workflows/pages.yml` builds the website (and checks it) before adding the release's files; the edition page is `try/index.html`
- CLAUDE.md: a *Website* section

## 1.4.150 — Moves made outside the app (2026-12-20)

- **Fixed:** a folder copied and then deleted outside the app (how some sync and backup tools move, and how a move to another drive works) left every item of it shown as missing, for good, and a second item of each file: the items now take the copies' files, keeping their tags, notes and places on canvases (B89) ([Changes made outside the app](README.md#changes-made-outside-the-app))
- **Fixed:** a folder renamed by letter case only (`Refs` to `refs`), many files renamed by letter case at once, or files moved into a folder of the same name in other letter cases, all showed as missing until the app was started again: they are found at once now (B89) ([Changes made outside the app](README.md#changes-made-outside-the-app))
- **Fixed:** deleting the empty one of two folders of one name in two letter cases (`refs` beside `Refs`) made the app take the library folder as deleted and then move the other folder's files into the folder of their kind; the library folder stays now, named as the one left, and no file moves (B89) ([Changes made outside the app](README.md#changes-made-outside-the-app))
- **Fixed:** a folder renamed or moved outside the app showed its items as missing while each of its files was read whole, minutes for big files: they follow at once by name and size, and are read to be sure after (B89) ([Changes made outside the app](README.md#changes-made-outside-the-app))
- **Fixed:** past Linux's limit on watched folders, changes made outside the app in the folders left out were only seen at the next start, and nothing said so: canvast says so once and checks those folders every 30 seconds (B90) ([Limitations](README.md#limitations))

### For developers

- `Library.unnamed` (`desktop/library-db.ts`) compares paths with case, and gives `was` for a file that is most likely a record's file renamed or moved (the same path in other cases, or the only one of that name and size, while the record's file is not on disk); `LibraryMirror.scanFiles` relinks those first, then `verifyRelinked` reads each and follows one whose content differs
- `LibraryMirror.takeOverCopies`: an item whose file is gone takes an untouched copy item's (`<hash>~n`) file, from the watcher's paths and from each full look; `dropFoldersDeletedOutside` keeps (and renames) a library folder whose items' files are in a folder of its name in other cases
- `watchTree` (`desktop/main.ts`): folders refused for the watch limit (ENOSPC, EMFILE, ENFILE) are looked at every `CANVAST_WATCH_POLL_MS` (30 s) and watched again when they can be; `canvast:watchLimit` tells the page once
- `desktop.spec.ts`: "moves outside the app made of a copy and a delete, or of letter case only, are moves"; unit test of `Library.unnamed`

## 1.4.149 — Deleting a used item at once (2026-12-20)

- **Fixed:** deleting an item used on canvases (*Delete everywhere*) took about half a second to leave the Library in a large workspace, the app going through every placed picture again once it was gone: where the other items are placed is kept through the delete now, 0.15 to 0.2 s (B85) ([The Library](README.md#the-library))

### For developers

- `CatalogStore.withoutUses(hashes, work)` (the desktop's catalog): `work` removes the items' instances only, so the usage known before it is kept after it, minus them; `Session.deleteAssetsEverywhere` runs its removal in it
- `scripts/bench-click.mjs` times a rename and a delete from the press of their dialog's OK

## 1.4.148 — Quicker notes and Library in a big workspace (2026-12-20)

- **Fixed:** in a large workspace, making a note took 1.3 to 1.6 s, and opening the Library, adding a tag or saving a note paused too: the app went through every picture placed on every canvas, several times for one click, to answer small questions such as which folders there are. It does that once now, and again only after a canvas changes: with 20,000 placed pictures and 2,500 notes, a new note shows in about 0.2 s (was 1.3 s), the Library in about 0.1 s (was 0.5 s, 0.9 s just after starting) and a tag in 0.15 s (was 0.4 s) (B85) ([The workspace folder](README.md#the-workspace-folder-desktop-app))
- **Fixed:** right after the app started, the Notes view showed *Reading your notes…* until every note had been read (6.2 s for 2,500 notes); the first note opened then read them all a second time, for its links. The list shows at once (0.1 s), the notes are read faster and only once; Tasks, Kanban and Calendar wait for them as before (B86) ([The Notes view](README.md#the-notes-view))
- **Fixed:** a note just made opened in Preview when *Notes open in* is Preview (the app's default), so it could not be written in at once: it opens to write in now, Live or Source for a text file (B80) ([Live, Source and Preview](README.md#live-source-and-preview))
- **Fixed:** a file added or saved again in the workspace folder outside the app (another program, a sync tool) was taken into the library by writes no command made, which the app's own check of its rules reported (B87) ([The workspace folder](README.md#the-workspace-folder-desktop-app))

### For developers

- `writesOf(db, store)` (`src/storage/idb.ts`) counts a connection's write transactions of a store; `DesktopCatalog.usage()` keeps the placed items' usage until the `objects` store is written (null while a write is open: never kept then). `fileInLibrary` reads `allFolders()`, not the whole listing
- `PlannerStore.listed`: the rows are listed (and the Notes page drawn) before the first read of their words, 64 at a time (was 8); `Session.noteWordsRead` keeps each note's links from that read, so `linkIndexNow` reads none again
- The desktop app's handlers of outside changes (`importFiles`, `itemMoved`, `canvasesChanged` of `folderSync.start`) run in `internal()`; `desktop.spec.ts` fails a test whose window wrote outside a command (as the browser harness does), and checks that usage follows a delete and an undo on the canvas
- `scripts/bench-click.mjs` (with `scripts/lib/bench-big-workspace.mjs`): a large workspace folder (pictures, notes, big files) opened in the desktop build, real clicks timed until they show, with the page's long tasks, the main process held, each slow call to it, and optionally disk syncs (`--strace`, which slows the app: counts only) and CPU profiles (`--profile`)

## 1.4.147 — Kanban tags, import into a kanban (2026-12-20)

- **Fixed:** a `#` followed by digits only in a card's title (`Comic Strip #01`) was read as a tag: listed above the columns, taken out of the title and written back at its end. It stays in the title now, as in notes; the same holds for a task's words on the Tasks page (B83) ([Kanban](README.md#kanban))
- **Added:** **Import** beside a kanban's title adds a kanban file's columns and cards to that kanban, with no new kanban made: cards go to the column of the same name, other columns after; **Export** sits beside it too (B84) ([Kanban](README.md#kanban))
- **Fixed:** another view chosen while a new note or Today's note was being made took the app back to the Notes view once the note opened: it stays where you went, the note in the list (B78) ([Tabs and splits](README.md#tabs-and-splits))

### For developers

- `TAG` of `src/planner/tasks.ts` is the one rule for a task's and a card's `#tags` (kanban.ts and task-dialog.ts use it): at least one character not a digit, as `inlineTags` and the editor read notes
- `mergeBoard` (`src/planner/kanban.ts`) and `planner.importBoard`'s `into` option; the kanban page's **Import** and **Export** share their menu with its ⋯ (`exportItems`)
- `PlannerHost.shown()`: `planner.newNote` and `planner.openDay` show the note made only when the Notes view is still shown, or was not when they began
- Tests: unit tests for the tag rule and `mergeBoard`; `notes-view.spec.ts` imports a file into a kanban from its page and exports it, and chooses the Library right after **+ Note**

## 1.4.146 — Notes deleted and made in the Notes view (2026-12-20)

- **Fixed:** a note deleted while it was open in the Notes view stayed open in its tab, and saving it then gave a conflict: its tabs close now, wherever it is deleted (the Notes view's list, the Library, a canvas, a command). Words not saved in it are never lost unseen: the list asks about them first, and from anywhere else it is not deleted until they are saved or let go (B79) ([Tabs and splits](README.md#tabs-and-splits))
- **Fixed:** a note made with the Notes view's **+ Note** did not have the focus: it is ready to type in at once, the caret after its heading (B80) ([Tabs and splits](README.md#tabs-and-splits))

### For developers

- `Session.beforeDelete`: asked before `deleteAsset`, `deleteAssets` and `deleteAssetsEverywhere`, it may give a reason not to (said as *Not deleted: …*); the Notes view closes its tabs of the items there (`PlannerView.letGo`), and keeps them all when one holds words not saved. `PlannerStore.letGo` closes them first for a delete made in the view (asking, as a tab's ×), and a note saved meanwhile is deleted by its name
- `OpenView.dirty` and `OpenView.readyToType` (the caret at the end of a note's words: `NoteEditor.readyToType`); `NoteTabs.open(…, write)` calls it once the new tab's note is open, for `planner.newNote`
- `tests/e2e/notes-view.spec.ts`: the new note's words have the focus and take what is typed; a new test deletes notes open in tabs from the list and from the Library, with and without words not saved

## 1.4.145 — Perspective by hand (2026-12-17)

- **Added:** Perspective by hand, in the Reshape tool and the Path tools: drag the corners, sides and vanishing points of shapes, texts and pictures, and see them go as you drag; Enter applies it as one undo step, Esc leaves it. Wall, Floor and Ceiling are now where it begins ([Perspective](README.md#perspective))
- **Added:** the corners snap to the vanishing points of a Perspective or Ground Plane guide, and a line or a path drawn with Shift goes to them ([Perspective](README.md#perspective))

### For developers

- `item.perspective` (with `near`), `item.perspectiveApply`, `item.perspectiveCancel`; `read.vanishing` gives an outside caller the vanishing points of the guides, for the `plane` of `item.transform`
- The maths is in `src/doc/vanish.ts`, the session in `src/app/perspective.ts` (the corners are kept as places on the canvas, the items always worked out from what is stored, so trying corners adds no nodes), what is drawn over it in `src/render/perspective-overlay.ts`

## 1.4.144 — Adjustments at every zoom (2026-12-17)

- **Fixed:** a sheet with adjustments disappeared with all that is on it when zoomed in deep, and the colours of a thing with a blur, cells or a shadow changed as one zoomed: they are the same at any zoom now, in and out. A wide inner shadow is as strong along the edge at every zoom as it was seen small; close up it used to pale (B71) ([Adjust](README.md#adjust))
- **Fixed:** the canvas's name at the top turned see-through while its list was open (B73) ([The interface](README.md#the-interface))
- **Fixed:** on Linux, a middle click on a note in the Notes list, or on anything else that is not a field, could paste the last selected words into the search box (B74) ([The Notes view](README.md#the-notes-view))
- **Fixed:** a kanban in the sidebar lost its mark, and a card could go to another one, when the sidebar was drawn again while a card was held over it (B75) ([Kanban](README.md#kanban))
- **Fixed:** with the last adjustment of a thing put back to 0, the field clicked into next in the Adjust panel lost what was typed in it ([Adjust](README.md#adjust))
- **Fixed:** inside or far out from a sheet with adjustments, a fast zoom showed bare paper for a moment, and the cells of Pixelate moved over a thing as the view did (B71) ([Adjust](README.md#adjust))

### For developers

- A thing with a blur, cells or a shadow, larger than 2^14 px on screen, or with a wide inner shadow and cut by the view, has those effects made of it as seen from farther out (`ProjectedObject.far`) and laid enlarged (`drawDeep` in `src/render/adjust-shape.ts`); an inner shadow's layer has room for what casts it. `scripts/bench-vanish.mjs` has things and sheets with each adjustment, and fails on any change of colour; `Bench pan` runs it alone with `only=vanish`
- The kept picture no longer draws thinner strips where a thinner one holds as many things (`stepShot` in `src/render/retained.ts`); `SETS` of `scripts/bench-vanish.mjs` checks one set and says how long its picture takes

## 1.4.143 — Effects wait for the view (2026-12-17)

- **Fixed:** on a canvas with many effects, frames dropped now and then while panning and zooming: the sharp picture is drawn once the view stops, never between two frames of a move ([Rendering](README.md#rendering))

### For developers

- `scripts/bench-live.mjs` records the app while a person tries it by hand; ADR 0210 says how canvases with many effects are drawn, what was tried and how to measure it

## 1.4.142 — Blurs made once for a zoom (2026-12-17)

- **Fixed:** panning close to a drawing with many blurs or shadows stalled for up to a second at a time: each is made once for a zoom and laid again, not made whole for every strip ([Rendering](README.md#rendering))
- **Fixed:** on a canvas with many effects, parts of the view were empty, old or in the wrong place for a moment while zooming, panning or after a copy of everything: each sheet is now shown from a picture of its own, which its copies share ([Rendering](README.md#rendering))
- **Fixed:** the grey shape of a large drag stayed for seconds once let go; what was let go over a sheet showed uncut until it was drawn ([Rendering](README.md#rendering))
- **Fixed:** a big canvas showed in pieces as it opened; opened again, it is seen at once as it was ([Rendering](README.md#rendering))
- **Fixed:** a picture that arrived after the note showing it was opened stayed "missing" until the note was opened again (B76) ([Pictures, links and files in a note](README.md#pictures-links-and-files-in-a-note))

### For developers

- `SheetPictures` (`src/render/sheet-pictures.ts`): on a canvas with 24 or more things with effects, each top-level sheet or loose thing has a picture of its own things only, in halves too, matched by what it shows (`sameLook`), laid back to front while the view moves or nothing sharp is ready; those of the canvas left are kept. It takes the place of the pictures round the view there. `scripts/check-moves.mjs` (*Bench pan*, `only=moves`) zooms, pans, copies and switches by chance and compares the frames seen with the view drawn directly; `check-copies.mjs` repeats the copies.
- `drawAdjusted` keeps the finished layer of a shape or stroke whose look comes from itself alone (`keepable`), whole and uncut, for its zoom: about 100 MB at most, the least used going first. `retainedStats().layers` counts those made and laid.

## 1.4.141 — Smoother canvases with many effects (2026-12-16)

- **Fixed:** with many blurs or shadows in view, panning and zooming drew far more at each step than what came into view, and lagged ([Rendering](README.md#rendering))

### For developers

- A strip or band is still looked for as far as the farthest effect in view reaches, but only what reaches the strip itself is drawn (`visibleObjects`' `drawn`); all of it with an adjustment shape in view, and for what lies on a sheet adjusted as one picture. `scripts/look-same.mjs` compares the same zooms and pans in two builds px by px, and `bench-vectors.mjs` takes `ROUNDS` and `WITHOUT`.

## 1.4.140 — Oval gradients without a picture each (2026-12-16)

- **Fixed before release:** a canvas with many oval gradients (a glow wider than it is high) lagged to 2 frames a second and asked for hundreds of MB at each frame ([Rendering](README.md#rendering))
- **Fixed:** with a blend mode in view everything was drawn again at each frame; on a sheet with a solid fill a pan draws only what comes into view, as without one ([Rendering](README.md#rendering))
- **Fixed before release:** things that went missing at some zooms in 1.4.139: the drawing of 1.4.138 is back ([Rendering](README.md#rendering))

### For developers

- `canvasPaint` gives an oval radial gradient back round, with its map (`fillUnder`), where it had drawn each as a picture of the view; an oval on an outline or in letters still is one. `kept-effects.ts` and the other drawing changes of 1.4.139 are taken out. `scripts/look-same.mjs` compares the sheets of a canvas in two builds; *Bench pan*, scene `saved`, runs the zoom and pan test on a heavy canvas

## 1.4.139 — Smooth heavy canvases, and drawing tools (2026-12-16)

- **Fixed:** panning, zooming and editing a canvas with thousands of items, glows, blurs and blend modes lagged to a few frames a second, and stays smooth now ([Scale and precision](README.md#scale-and-precision))
- **Fixed:** when the graphics chip drops the view under a heavy load, the paper shows for that moment and not a black screen ([Scale and precision](README.md#scale-and-precision))
- **Fixed:** the soft picture shown while zooming could stay after a large change, until the next move ([Limitations](README.md#limitations))
- **Changed:** a heavy canvas in a workspace folder is written to the disk less often while it is being changed, so the computer stays quieter ([Saving](README.md#saving))
- **Fixed:** an item made by a newer canvast was left out when its file was opened in an older one: from this version on it is kept, without the part that is not known, and canvast says so ([Importing a backup](README.md#importing-a-backup))
- **Changed:** a canvas or a board exported as .canvast carries only the saved styles its items use ([Backups](README.md#backups))
- **Added:** own brushes: make a brush of your own items and paint with it ([Own brushes and symmetry](README.md#own-brushes-and-symmetry))
- **Added:** drawing with symmetry, mirrored or turned up to twelve times ([Own brushes and symmetry](README.md#own-brushes-and-symmetry))
- **Added:** the Reshape tool (`R`): push, a warp grid, smudge and soften; and bending into an arc or along a line, walls and floors in perspective ([Bend, warp and smudge](README.md#bend-warp-and-smudge))
- **Added:** colour shapes, contour lines and the outline of the subject from a picture, and a mesh in the colours under a shape ([From a picture to a drawing](README.md#from-a-picture-to-a-drawing))
- **Added:** one light for a drawing with matching shadows, print looks (halftone, hatching, film, colour shift), and an item that blinks to compare ([Light and print looks](README.md#light-and-print-looks))
- **Added:** offset a path, recolour a drawing with a palette, widths along a line ([More vector tools](README.md#more-vector-tools))
- **Added:** turn and mirror the view, and see it in greys ([Moving around](README.md#moving-around))
- **Added:** points in time of a canvas: keep one, and go back to it ([Boards and canvases](README.md#boards-and-canvases))
- **Added:** a sheet as a PDF for the printer with bleed and crop marks, and a film of how it is built up ([For the printer, and as a film](README.md#for-the-printer-and-as-a-film))
- **Added:** nine more surfaces: woven straw, wood, brick, concrete, brushed metal, rust, marble, water and skin ([Adjust](README.md#adjust))
- **Added:** five more blend modes: hue, saturation, color, luminosity and plus lighter ([Layers](README.md#layers))
- **Added:** for AI agents: all of these as commands; a group releases its opacity to its items; strands as a few shapes; texts of an SVG as texts; items made over, under or inside others and turned; short lists; a batch that runs on while the agent looks ([Commands](README.md#commands))

### For developers

- `src/render/kept-effects.ts`: each finished effect kept as a picture of its own; a blend mode in view no longer draws everything anew each frame; an edit draws its own area; what is drawn far in is cut to what reaches it. `scripts/bench-canvas.mjs` measures two builds on one drawn canvas of about 14,000 items (*Bench pan*, scene `canvas`)
- `.canvast` archive version 8, `.cvst` version 2: an older canvast refuses them and says why (`src/doc/salvage.ts` for what is read from a newer one)
- New modules: `src/app/picture-commands.ts`, `transform-commands.ts`, `reshape.ts`, `brush-commands.ts`, `shape-commands.ts`, `finish-commands.ts`; pure ones `src/doc/warp.ts`, `brush.ts`, `symmetry.ts`, `recolour.ts`, `src/assets/picture-shapes.ts`, `smudge.ts`, `print-look.ts`
- `batchLater` (`later`, `of`, `stop` of an agent's batch); `ViewState.setTurn`, `pointOn` and `toWindow` for a turned view

## 1.4.138 — A mesh back from its SVG (2026-12-16)

- **Changed:** an SVG written by canvast gives its gradient mesh back when it is made into shapes again ([Limitations](README.md#limitations))

## 1.4.137 — Fixed places, groups as one picture, SVG files whole (2026-12-16)

- **Fixed:** holding Space to pan shows canvast's own open hand, and a closed one while dragging, on systems whose cursors have none ([Moving around](README.md#the-endless-canvas))
- **Changed:** a pasted or inserted SVG keeps its masks, blend modes, plain blurs and the opacity of its groups ([Limitations](README.md#limitations))
- **Added:** for AI agents: places on the canvas that stay whatever the view shows, free room beside an item, opacity and blur of a group as one picture, drawing shown only inside a shape, skew and perspective, sizes in px at 100%, a batch as one undo step ([What an agent can draw](README.md#ai-agents))
- **Changed:** an SVG file holds a picture of a gradient mesh and of a surface, where it had lost them; the wool surface is finer ([Adjust](README.md#adjust))

### For developers

- `sheet: "canvas"` (`CANVAS`, `sheetView`), `near`/`side`/`gap`, `clipTo`, `as: "group"` (`container.one`, `src/doc/one-group.ts`), `item.setStroke` (was `item.setStrokeStyle`), `item.transform` (`src/doc/warp.ts`), `unit: "px"`, `undo` and `all_or_nothing` of `command_batch` (`DocumentStore.joinSince`, `dropSince`); `svg.insert` names all it left out and gives unnamed groups too; `read.compare` gives `most` in px of the sheet it names

## 1.4.136 — Motifs in nested groups, line ends (2026-12-16)

- **Fixed:** an SVG's lines that name no ends or corners came in with round ones, so its dashes grew together: they are straight and sharp, as SVG says ([What an agent can draw](README.md#ai-agents))
- **Added:** for AI agents: the ends, corners and dashes of lines already drawn ([What an agent can draw](README.md#ai-agents))
- **Fixed before release:** a pattern's motifs that sit in groups inside other groups were joined into one ([Pattern](README.md#pattern-and-guides))

### For developers

- `TextureSource.motifs` and `Filler.motifs`: how many items each motif has, kept when a command says what each is; `item.setStrokeStyle`

## 1.4.135 — Gradient mesh (2026-12-16)

- **Added:** for AI agents: a gradient mesh, a grid of colours over a shape, smooth between them every way, for skin, folds and curved metal ([What an agent can draw](README.md#ai-agents))

### For developers

- `{"type": "mesh", "colours", "points"}` wherever a command takes a gradient; kept as `LinearGradient.mesh` (`src/doc/mesh.ts`)

## 1.4.134 — Shading and looking closely (2026-12-16)

- **Added:** a blur soft on one side only, and a surface over any fill: noise, paper, canvas, wool, denim or leather ([Adjust](README.md#adjust))
- **Added:** for AI agents: hair, fur and grass in one command, soft steps between two shapes, colours and opacity along a pen's line, a picture from a file or the library, one area as a picture, colours read, a drawing compared with its reference, the words of a text changed ([What an agent can draw](README.md#ai-agents))
- **Fixed before release:** a saved style changed by an AI agent while only your own steps could be undone failed, and its shapes kept the old colour ([Styles](README.md#styles))
- **Fixed before release:** loose small motifs of a pattern, all in one group, came out as a row of dots ([Pattern](README.md#pattern-and-guides))

### For developers

- `text.setWords`, `read.colour`, `read.compare`, `strokes.inShape`, `path.blend`; `area` of `read.image`; `path` and `asset` of `picture.insert` (the agent bridge reads the file); `unit`, `towards`, `sharp`, `surface` of `item.setEffects`; `colors`, `fade`, `above`, `below` of the stroke commands; `sheet`, `kind`, `filter`, `limit`, `offset`, `brief` of `read.items`; `vary.cells` of an objects fill; a group in `item.moveOnSheet`
- `DocumentStore.refit` decides itself between a step and none, by everybody's history

## 1.4.133 — The app starts with the Styles panel open (2026-12-16)

- **Fixed before release:** with the Styles panel left open, the app did not start: no tools and no keys ([Styles](README.md#styles))

## 1.4.132 — Day and night by a sheet's mode (2026-12-16)

- **Added:** modes: a saved style has a value of its own in *Night* (or any name), and a sheet set to it shows everything on it so ([Styles](README.md#styles))
- **Fixed before release:** Watercolour had the Brush's cursor, and the pen's line options a section without a name ([Pen](README.md#pen))

### For developers

- `style.setMode` and `sheet.setMode`; saved colours inside gradients and objects fills: `{"style": id}` in the place of a colour, followed from then on (`GradientStop.link`, `TexturePaint.links`)

## 1.4.131 — AI agents beside you, several at once (2026-12-16)

- **Added:** the AI agent button's menu: who works on which canvas, **Pause**, **Stop** and **Undo its work** ([Seeing what an agent does](README.md#seeing-what-an-agent-does))
- **Added:** **Canvases agents use** in Settings: an agent asks before it works on a canvas it did not make ([AI agents](README.md#ai-agents))
- **Changed:** an agent works in a view of its own on the canvas you have open too: your zoom, selection and tool never change ([AI agents](README.md#ai-agents))
- **Changed:** undo is each one's own: yours never takes back an agent's step, nor the other way round ([AI agents](README.md#ai-agents))
- **Changed:** several agents each have their own name, colour and canvas, and one is told when another works on a canvas ([AI agents](README.md#ai-agents))

### For developers

- The canvast tools send a `session` with each call; `src/app/agent-sessions.ts` keeps the agents, `DocumentStore` the author of each step. `canvas.newIn`, `canvas.duplicate` and `board.duplicate` answer an agent with the new canvas and do not open it; `canvas.openId` opens one for the person only with `show: true`; `read.canvases` says who works where; settings, tags and styles of others ask first

## 1.4.130 — New pens, one clean stroke each (2026-12-16)

- **Added:** five pens: **Brush**, **Highlighter**, **Crayon**, **Watercolour** and **Dashed** ([Pen](README.md#pen))
- **Added:** **Taper** (thin ends) and **Hand-drawn** (a line that shakes), with any pen ([Pen](README.md#pen))
- **Added:** saved pens in Styles, which the strokes given one follow ([Styles](README.md#styles))
- **Changed:** a stroke of the pencil or the ink pen is one item, not many: ink has smooth edges and no dots where it is see-through, and pencil has the grain of paper ([Pen](README.md#pen))
- **Changed:** a marker darkens what is under it on a light canvas ([Pen](README.md#pen))

### For developers

- AI agents: `stroke.setPen` and `stroke.erase`; `stroke.create` and `strokes.create` take `taper`, `wobble`, `seed` and `tip`, `stroke.create` takes `objects`; `width` is the line's own with every pen (a marker was 3.2 times as wide); `opacity` is the stroke's own; `fine` follows pressure
- `StrokeObject.pen` keeps what a stroke was drawn with; `src/doc/pen-line.ts` makes its shape, `src/render/grain.ts` its grain. Strokes of older versions stay as they were

## 1.4.129 — Shapes with a fill on a canvas not open (2026-12-16)

- **Fixed before release:** an AI agent's shape with an objects fill failed on a canvas that is not the one open ([AI agents](README.md#ai-agents))

## 1.4.128 — Styles that say where they are used (2026-12-16)

- **Added:** the fill and outline pickers name the saved style they follow, with **Detach** ([Styles](README.md#styles))
- **Added:** the colours of a palette are linked as saved colours are: change one, and what it was put on follows, after a sort too ([Styles](README.md#styles))
- **Added:** each style's card says how many items follow it and on how many canvases; **Select its items** selects them, and a change that reaches other canvases asks first ([Styles](README.md#styles))
- **Added:** folders of styles, by a / in their names ([Styles](README.md#styles))
- **Added:** oval radial gradients, read from and written to SVG ([More vector tools](README.md#more-vector-tools))
- **Changed:** a style saved with a name another of its kind has is numbered ([Styles](README.md#styles))
- **Fixed:** an SVG's radial gradient on a shape that is not square kept a hard edge on its long sides ([More vector tools](README.md#more-vector-tools))
- **Fixed:** a sheet copied or duplicated by itself came without what is on it ([Sheets](README.md#sheets))

### For developers

- AI agents: `read.styles`, `style.select`, `style.detach` and `style.merge`; `style.apply` and `style.applyColour` take `ids` and work on any canvas; `{"style": id}` as a fill or outline; `read.item` and `read.selection` name the styles an item follows; an agent asks before it changes a used style it did not save
- `item.moveOnSheet` and `item.resizeOnSheet` are in px of the sheet (`unit: "percent"` for percent); `svg.insert` takes `above` and `below`, and names clips by their own ids; a sheet's `itemCount` counts everything on it

## 1.4.127 — An often-used object better spread (2026-12-16)

- **Fixed before release:** an object that comes more often than the others in a fill is less often beside itself ([Fill and outline](README.md#fill-and-outline))

## 1.4.126 — Objects along edges, on outlines and in letters (2026-12-16)

- **Added:** an outline, a picture's outline and the letters of a text can be filled with objects, as a shape can ([Fill and outline](README.md#fill-and-outline))
- **Added:** an objects fill in **Stripes**, or **Along edge**: a border inside a shape, or a garland along a line ([Fill and outline](README.md#fill-and-outline))
- **Added:** **How often** each object of a fill comes, 0 to leave it out, and **Motif sizes: As drawn**, to keep how big they are beside each other ([Fill and outline](README.md#fill-and-outline))
- **Added:** **Towards one side**: the objects of a fill get smaller, fewer or paler across the shape ([Fill and outline](README.md#fill-and-outline))
- **Changed:** a blur goes up to 1600, where all of an object fades out: a glow or a haze ([Adjustments](README.md#adjust))
- **Changed:** **Outline stroke** makes one clean shape of few nodes (a ring had 224, now under 24), and works on pen strokes, as **Taper** does ([Combining shapes](README.md#combining-shapes))
- **Changed:** text made into a path keeps its gradient ([Text](README.md#text))
- **Fixed before release:** **Make seamless tile** makes the smallest repeat, in free room instead of on top of other work; fillers come in turn, so a pattern of few objects comes round sooner ([Fill and outline](README.md#fill-and-outline))
- **Fixed before release:** **Garden** and **Night** choose a colour their objects can be seen on ([Fill and outline](README.md#fill-and-outline))
- **Fixed before release:** two shapes of one size and look, filled with different objects, could show each other's ([Fill and outline](README.md#fill-and-outline))
- **Fixed before release:** a shape cannot be filled with itself, with its own sheet or with what is filled with it ([Fill and outline](README.md#fill-and-outline))

### For developers

- AI agents: "objects fill" is the name in every description and error; `fill.makeTile` takes `x`, `y`, `sheet` and `cells`; the boolean commands answer with the group and its shape, or why they could not; `item.resizeOnSheet` and `item.moveOnSheet` say they are in percent and refuse several items
- `src/doc/edge-places.ts` places copies along an edge; `joinedOutline` joins an outline's pieces

## 1.4.125 — The last long buttons (2026-12-15)

- **Changed:** **Open externally**, **Show in folder**, **Open in tab**, **Import to library**, **Save as macro…** and more say in three words or fewer what they said in four to seven, in the menus too ([Taking files out](README.md#taking-files-out))

### For developers

- `check:titles` reads the words after a button's icon, those given to a file's own button maker, and the tables of commands

## 1.4.124 — Buttons of three words at most (2026-12-15)

- **Changed:** every button says what it does in three words or fewer, and its tooltip says the rest: **Select objects**, **Save recent actions…**, **Import palette file** and 14 more ([The interface](README.md#the-interface-settings-and-keys))
- **Changed:** while a fill is chosen, what is selected is named beside the buttons, which are **Use** (a group or a sheet: **Use whole**, **Use separately**) and **Cancel** ([Fill and outline](README.md#fill-and-outline))

### For developers

- `check:titles` reads the words of every button too (the markup, each case of it, dialogs and notices) and stops the build, CI and a release on a longer one

## 1.4.123 — The fill options keep their width (2026-12-15)

- **Fixed before release:** the names of a fill's objects made its options wider; they are on lines of their own under the button now ([Fill and outline](README.md#fill-and-outline))

## 1.4.122 — Pictures and objects are chosen the same way (2026-12-15)

- **Changed:** the picture of a fill is chosen as its objects are: select it, see its name, then **Use …**; with several selected it asks for one, and it says when what is selected is no still picture ([Fill and outline](README.md#fill-and-outline))

## 1.4.121 — A fill's objects by name, a group's shapes on their own (2026-12-15)

- **Added:** while the objects of a fill are chosen, the bar and the fill's options name them as the Layers do (**Use 5: Star, Ellipse and 3 more**) ([Fill and outline](README.md#fill-and-outline))
- **Added:** a group or a sheet can be taken apart for a fill: **Use its 5 shapes separately**, or **Copies of: Each shape** in the options ([Fill and outline](README.md#fill-and-outline))
- **Fixed:** **Copies of** said *Each object* for a fill whose objects are repeated together as they lie ([Fill and outline](README.md#fill-and-outline))

## 1.4.120 — Nothing over the bar while choosing (2026-12-15)

- **Fixed before release:** while the objects of a fill are chosen, a message lay over the bar with **Use … objects**, and an empty box stood beside it ([Fill and outline](README.md#fill-and-outline))

## 1.4.119 — A sheet chosen for a fill by its inside (2026-12-15)

- **Fixed before release:** while the objects of a fill are chosen, a click on an empty part of a sheet selects the sheet, as it did ([Fill and outline](README.md#fill-and-outline))

## 1.4.118 — Choose a fill's objects your way (2026-12-15)

- **Changed:** the objects or the picture of a fill are selected as anything is: a click, Shift, a box, the lasso, `Ctrl`+click or the Layers, with the view panned and zoomed meanwhile, then **Use … objects** (`Enter`); it took one click on the canvas and nothing else ([Fill and outline](README.md#fill-and-outline))
- **Fixed before release:** a pattern made of a group inside another group was read back by its items

## 1.4.117 — AI agents call you, and work beside you (2026-12-15)

- **Added:** when an AI agent waits for your answer and you are in another window, the system tells you and canvast's window asks for attention; the agent is told you have not answered yet, where it waited two minutes and gave up ([AI agents](README.md#ai-agents))
- **Added:** an AI agent works on any canvas, open or not: you can draw on another one or be in the Library, and nothing it does lands on yours ([AI agents](README.md#ai-agents))
- **Added:** two looks with a colour and fillers of their own, **Garden** and **Night**, and fillers in the widest gaps or between neighbours ([Fill and outline](README.md#fill-and-outline))
- **Changed:** an agent's text is put on the canvas without opening the text editor, so what you are typing goes on ([AI agents](README.md#ai-agents))
- **Fixed before release:** a picture of a pattern made of drawings asked for your files, which it has none of
- **Fixed before release:** fillers of brick rows and columns made chains and left the widest gaps empty, mirrored tiles touched, rings put a motif beside itself, and a pattern of three motifs or more lined them up
- **Fixed before release:** a pattern is read back by the groups it was made of, a named SVG part of one shape is found by its name, and an SVG's answer lists its named parts

## 1.4.116 — Patterns that look designed (2026-12-15)

- **Added:** for a fill of objects: small **Fillers** in the gaps, each copy in one of your **Colours** (its shades follow, outlines and eyes stay), and new grids: Scattered, Mirrored, Pinwheel, Rings and Kaleidoscope ([Fill and outline](README.md#fill-and-outline))
- **Added:** ready-made **Looks** for it: Wallpaper, Scattered, Fabric, Gift wrap and more ([Fill and outline](README.md#fill-and-outline))
- **Added:** **Make a seamless tile**: one repeat of a pattern as a shape, to export for print ([Fill and outline](README.md#fill-and-outline))
- **Added:** a pattern can keep its size when its shape is resized ([Fill and outline](README.md#fill-and-outline))
- **Added:** **Linked copy**: a copy of any objects that follows every change to the original ([Linked copies](README.md#linked-copies))
- **Fixed before release:** with few objects, Never side by side could still leave two the same beside each other

## 1.4.115 — Patterns made of whole drawings (2026-12-15)

- **Added:** in a fill of objects, a group, or a sheet with what is on it, is one motif: it is repeated whole, where its parts were scattered on their own ([Fill and outline](README.md#fill-and-outline))
- **Added:** for a fill of objects: an order in which no object is beside itself, copies that never overlap, a colour under them, and whole tiles at the shape's edges ([Fill and outline](README.md#fill-and-outline))
- **Changed:** deleting all that a pattern is made of hides it instead, and says so, so the pattern is not lost ([Fill and outline](README.md#fill-and-outline))
- **Added:** an AI agent makes such a fill with every part of it described, what it leaves out filled in, and a wrong value named; `item.create` and `path.create` take it too, and a size at 100% whatever the zoom ([Commands](README.md#commands))
- **Changed:** in an SVG put in by an agent, each copy (`<use>`) and each named group is a group of its own ([Commands](README.md#commands))
- **Fixed:** an agent's view commands answered while the view was still on its way, a batch did not count what its first step made, and `paint.set` said a refused paint was set ([Commands](README.md#commands))

## 1.4.114 — AI agents connect again (2026-12-15)

- **Fixed before release:** an AI agent could not connect: its list of commands was sent in a shape its tools could not read, and they stopped. It is sent as before, and one answer that goes wrong never ends the connection ([AI agents](README.md#ai-agents))

## 1.4.113 — Corners and thin lines kept when tracing (2026-12-15)

- **Fixed before release:** tracing's clean-up of single px took the tips of corners and the thinnest lines with them

## 1.4.112 — Sharp corners when tracing (2026-12-15)

- **Fixed before release:** a traced picture's square corners came out a little round and past its edge: corners stay corners now

## 1.4.111 — AI agents: groups, soft shading, references and tracing (2026-12-15)

- **Added:** an agent sets blur, a drop shadow and an inner shadow on items, puts in a picture to draw over, and traces a picture into flat colour shapes ([Commands](README.md#commands))
- **Added:** several strokes drawn at once are one named group, groups can be listed, and a group's id stands for its items in every command ([Commands](README.md#commands))
- **Fixed:** an SVG with a width and a height but no viewBox was placed by the box of its shapes, so its margins were lost and several did not line up; its page is used now, in every SVG made into shapes ([Commands](README.md#commands))
- **Fixed:** the name given to an inserted SVG was not used for its group ([Commands](README.md#commands))
- **Changed:** an agent's answers are shorter: past 20 items they name the groups, a batch does not list everything twice, and how many it made is counted on the canvas ([Commands](README.md#commands))

## 1.4.110 — Union stays on its sheet; agents' commands act on the ids given (2026-12-15)

- **Fixed:** shapes on a sheet combined (union, subtract, intersect, exclude) left the result off the sheet: it was not cut by it, moved with it or exported with it ([Commands](README.md#commands))
- **Fixed:** commands given `ids` (Outline stroke, the width profiles, masks and others) said nothing fitting was selected instead of acting on those items ([Commands](README.md#commands))
- **Changed:** an agent whose canvast tools are too old to show a picture is told to start again, instead of getting the picture as text; `read.fonts` says each font's kind, and it and `read.patterns` take a `filter` ([Commands](README.md#commands))

## 1.4.109 — Sizes read on their sheet (2026-12-15)

- **Fixed before release:** `read.item` gave a line's width and a text's size in px of the view for what is on a sheet, so they changed with the zoom: they are the sheet's own px now, as its place there

## 1.4.108 — AI agents can draw, and see what they drew (2026-12-15)

- **Added:** an AI agent can draw: pen strokes through points (fine, pencil, ink, marker), many at once, paths with curves, and SVG text as shapes or a picture ([Commands](README.md#commands))
- **Added:** an AI agent can see the canvas, a sheet or some items as a picture, with nothing saved, and read an item in full, the fonts and the pattern generators ([Commands](README.md#commands))
- **Added:** items turned by an angle, a path's points read and set, and things made, moved and sized by a sheet's own px, whatever the view shows ([Commands](README.md#commands))
- **Changed:** `item.create` takes a name, an opacity, and a text's font (by its name) and size; `text.setStyle` takes a font by its name, and its style, gradients and patterns are described; items off the view have their box too ([Commands](README.md#commands))
- **Fixed:** `item.create` ignored the fill and the outline asked for a sheet ([Commands](README.md#commands))

### For developers

- `src/app/draw-items.ts` draws by numbers and `src/app/draw-commands.ts` has its commands; a pen's strokes are made in one place (`src/interaction/pen-strokes.ts`), by hand or by a command. The MCP tools send a picture as image content: an agent's tools are started again to have it.

## 1.4.107 — Undo right after deleting several (2026-12-15)

- **Fixed before release:** an undo pressed while several kanbans were still being deleted brought back only some of them: it waits for all of them now

## 1.4.106 — Keys after selecting (2026-12-15)

- **Fixed before release:** Ctrl+A, Delete and Esc did nothing right after the first card or kanban was selected: the bar that appeared had the board drawn anew, and it lost the focus and its scroll

## 1.4.105 — Several kanbans and cards at once (2026-12-15)

- **Added:** several kanbans selected in the sidebar (Ctrl+click, Shift+click, Ctrl+A) and deleted together; one undo brings them all back ([The Notes view](README.md#the-notes-view))
- **Added:** several cards selected the same way, or a whole column's from its ⋯ (Select cards), then moved to another column or kanban, coloured or deleted together, or dragged together; each is one undo ([The Notes view](README.md#the-notes-view))
- **Fixed:** deleting a kanban always said "Its 0 cards go with it": the cards are counted now ([The Notes view](README.md#the-notes-view))

## 1.4.104 — A new kanban at once, with a name of its own (2026-12-15)

- **Fixed:** one kanban or note was listed twice for a while (Kanban 2 and kanban_2), then one of the two went away: the workspace folder writes a new file under its tidy name a moment later, and the Notes view took the two names for two files. It knows a file by its versions now, whatever it is called, and its unsaved changes and undo steps follow the new name ([The Notes view](README.md#the-notes-view))
- **Changed:** New kanban, Duplicate, Import and New calendar show the new one in the list at once and it can be edited at once; its file is written meanwhile. One deleted leaves the list at once too ([The Notes view](README.md#the-notes-view))
- **Changed:** a kanban's name is its title, written in its note, apart from its file's name: Rename changes the title only (undo takes it back). An exported file is named by the title, and an imported `.json` takes its title from its file's name; the `.json` itself is unchanged ([The Notes view](README.md#the-notes-view))
- **Fixed:** an inbox note with a space in its name was not found under its tidy file name, and another was made ([The Notes view](README.md#the-notes-view))

### For developers

- A desktop test clicks New kanban four times at once and watches the list while the files are written and renamed.

## 1.4.103 — New kanbans made quickly stay apart (2026-12-15)

- **Fixed:** kanbans (and notes, calendars) made quickly one after the other were given one name and the same words, so the library took them for one file: the list showed copies (Kanban 3, kanban-2…) that came and went. New files are made one at a time now, each with a free name and as a file of its own ([The Notes view](README.md#the-notes-view))
- **Fixed:** a new note, or a note saved, with exactly the words of a deleted one brought the deleted one back under its old name: it is a file of its own now ([The Notes view](README.md#the-notes-view))

### For developers

- The Notes view test makes three kanbans at once and checks they stay three, named apart.

## 1.4.102 — Undo that holds, kanbans that stay, quiet drop outlines (2026-12-15)

- **Fixed:** Undo in tasks, kanbans and calendars said "changed since: not undone" whenever notes get their modified date stamped (Settings > Notes): the date a save stamps in no longer counts as a change, so every step is taken back however long after ([The Notes view](README.md#the-notes-view))
- **Fixed:** a new kanban (or note) edited at once on the desktop app showed twice, as "Kanban" and "kanban-2", and the one being edited then went away: its first save wrote a copy beside the file not yet in the workspace folder; the file is written first now, and saved over ([The Notes view](README.md#the-notes-view))
- **Fixed:** renaming a kanban could not be undone, and the undo steps of a file renamed (here, in the Library or on the disk) were lost; a rename is a step of its own now, and the steps follow the new name; the kanban shown stays shown when it is renamed ([The Notes view](README.md#the-notes-view))
- **Changed:** encrypting hidden files and writing many files to the workspace folder show a notice with a bar in the corner, no longer a screen in front of the app that had to be waited out; the check of the library files too ([Hidden items](README.md#privacy-and-hidden-items))
- **Changed:** while items are dragged, the places they can be dropped (folders, tags, the strip at the top, the dock's sides) have a thin, quiet dashed outline, so their names read ([The Library](README.md#the-library))
- **Fixed:** the Library's panel for several selected items cut its heading ("2 s…") when some of them were hidden by the search: that line and its *Keep N shown* button are under the facts now ([The Library](README.md#the-library))

### For developers

- The Notes view test turns on the stamped dates before its undo steps, and checks that Ctrl+Z in a card's words stays in the card; the desktop test reads the encrypting notice instead of the busy screen.

## 1.4.101 — Undo, one inbox, menus where you click (2026-12-15)

- **Fixed:** Undo and Redo (Ctrl+Z, Ctrl+Shift+Z) did nothing in the Notes view right after a click on a checkbox (a task ticked, a card's box): a checkbox is no longer taken for a text field; Delete and Ctrl+A on the selected tasks too ([The Notes view](README.md#the-notes-view))
- **Fixed:** a task added while the Notes view was still reading the notes, or two added at once, made a second inbox note (a copy named like inbox-3) and the task could end up in both; the inbox and a day's note are now found before one is made, made once, and a copy the library renamed is let go ([Tasks](README.md#tasks))
- **Fixed:** a right click in the Notes view (a task, a note, an event, a day, a kanban, a tab) opened its menu at the row's far end: it opens at the pointer; a column's head has its menu on a right click too; the sidebar's folders and tags have their right-click menu there as in the Library ([The Notes view](README.md#the-notes-view))

## 1.4.100 — Hidden notes in the same cards (2026-12-15)

- **Changed:** the hidden (or not hidden) notes are in the sidebar's own cards, under a line of their own in each (as the folders with no note): their All notes, folders and tags, each working as the others, with no card of their own; a hidden folder's menu works from there too ([The Notes view](README.md#the-notes-view))

## 1.4.99 — Focus mode for notes (2026-12-15)

- **Added:** **Focus mode** on the Notes view's status bar: the note alone, the sidebar and the notes list hidden, kept for the next time ([The Notes view](README.md#the-notes-view))
- **Changed:** a kanban's Import and Export are in its ⋯ menu (Import also on the page with no kanban yet), no longer buttons at the top; **Titles only** stands at the left, under the kanban's name ([Kanban](README.md#kanban))

## 1.4.98 — Middle click opens a note in a tab (2026-12-15)

- **Added:** a middle click on a note in the Notes view's list opens it in a new tab, as Ctrl+click does ([Tabs and splits](README.md#tabs-and-splits))

## 1.4.97 — Hidden and other notes together (2026-12-15)

- **Added:** the Notes view shows hidden notes beside the others while the hidden items are open: a **Hidden** part of the sidebar (in hidden mode, **Not hidden**) with their folders and tags, a closed eye on a hidden note; no need to leave or enter hidden mode to write either ([The Notes view](README.md#the-notes-view))
- **Fixed:** a note made in the Notes view in hidden mode was not hidden; locking the hidden items left their notes open in the Notes view ([The Notes view](README.md#the-notes-view))

### For developers

- `AssetsView.sideHidden()` and `hiddenShown()`; the lent sidebar's `other:` scopes (`other:all`, `other:folder:<id>`, `other:tag:<name>`) choose the other kind's notes. `Planner.hiddenChanged(on)`; `planner.newNote` takes `hidden`.

## 1.4.96 — The Notes view, all over (2026-12-15)

- **Fixed:** a task typed in a calendar day's box went into a note named by the day only, and the view jumped to Notes and back; it now goes into that day's note whatever its name, and the calendar stays ([Calendar](README.md#calendar))
- **Fixed:** a task typed with a tag chosen in the sidebar lacked the tag and vanished from the list ([Tasks](README.md#tasks))
- **Fixed:** "Paint the sun study" was given a Sunday: `sun`, `sat`, `wed` and `mon` are days only after `on`, `next` or `this` ([Tasks](README.md#tasks))
- **Fixed:** other apps' marks were lost on a change: their own states (`[>]`), `🔺` and `⏬`, `➕ ❌ 🆔 ⛔ 🏁`, a repeat `when done`; tasks inside quotes and callouts are read ([Tasks](README.md#tasks))
- **Fixed:** a note open in a tab did not follow a task ticked on Tasks, Kanban or Calendar, and its next save warned of another app ([The Notes view](README.md#the-notes-view))
- **Fixed:** a kanban card showed its day's marks in its title, and the kanban counted no card as done ([Kanban](README.md#kanban))
- **Fixed:** times written for a time zone showed as the computer's own; one time of a series changed in another app showed twice ([Calendar](README.md#calendar))
- **Fixed:** an all-day event's words could not be read on a light colour ([Calendar](README.md#calendar))
- **Added:** a kanban's menu in the sidebar (⋯ or a right click): rename, duplicate, export, open as text, show in Library, delete ([Kanban](README.md#kanban))
- **Added:** a card's **Day** and **Reminder** in its window, shown on the card; Obsidian Kanban's `@{day}` read and kept ([Kanban](README.md#kanban))
- **Added:** a long card is cut with **Show all**; **Alt+arrows** move a card; the card window is bigger and both it and its content box are sized at their corners (kept) ([Kanban](README.md#kanban))
- **Added:** the calendar's **Week** and **Agenda** views, events of several days as one bar, arrow keys between days, "Every 2nd Tuesday" repeats, a repeating task's later days ([Calendar](README.md#calendar))
- **Added:** deleting one time of a repeating event, asked plainly (no hidden Shift+click) ([Calendar](README.md#calendar))
- **Added:** dragging tasks and events on a touch screen (hold, then move) ([Calendar](README.md#calendar))
- **Added:** search on Kanban and Calendar, and the Notes search finds any word in a note ([The Notes view](README.md#the-notes-view))
- **Added:** **Undo** and **Redo** buttons; undo also brings back a note, kanban or calendar deleted, and takes back one made ([The Notes view](README.md#the-notes-view))
- **Added:** right-click menus on notes, events, days and tasks ([The Notes view](README.md#the-notes-view))
- **Added:** Ctrl+W, Ctrl+Tab and Ctrl+Page Up/Down for note tabs; a tab's × on a touch screen ([Tabs and splits](README.md#tabs-and-splits))
- **Added:** **Run in background** in the desktop app: closing the window minimizes it so alarms still ring ([Alarms](README.md#alarms))
- **Changed:** Upcoming lists every later day, not two weeks; the sidebars' long lists have **Show more** ([Tasks](README.md#tasks))
- **Changed:** alarms ring on their minute (they could be up to 30 s late) ([Alarms](README.md#alarms))
- **Changed:** the Notes view's lists change only what changed; its own saves no longer read the whole library again; the first read of the notes runs in quiet moments and counts ([The Notes view](README.md#the-notes-view))
- **Changed:** a calendar's colour is a dot beside its name; the code-language list says each language's name and files, not the same words on every row ([Calendar](README.md#calendar))
- **Fixed:** the text cursor shows over a card's content and every note editor ([Kanban](README.md#kanban))

### For developers

- `subscribeAssets` listeners get `saved: { from, to }` for a file saved as its new version; `PlannerStore.remove` and `create` record undo steps (`UndoStep`: `before`/`after` null for a file made or deleted).
- `.ics`: `TZID` read through `Intl`, events with a zone written back in UTC (`CalEvent.utc`), `RECURRENCE-ID` overrides (`series`, `instead`, `replaced`), `Rule.nth` (`BYDAY=2TU`, `nthWeekday`).
- Tasks: `Task.mark`, `Task.extra`, `Task.atStyle`, `Repeat.whenDone`; `Status` is any character.
- Desktop: `keepRunning` on the bridge (`canvast:keepRunning`), setting `planner.keepRunning`; setting `planner.calView`.
- New command ids: `planner.renameBoard`, `planner.duplicateBoard`, `planner.removeBoard`, `planner.removeNote`; `planner.addTask` takes `dayNote`.

## 1.4.95 — The notes list on a small screen (2026-12-15)

- **Fixed:** on a small screen (a phone, a narrow window) an open note hid the notes list with no way back: the ← at the top shows the list again, the note staying open; the sidebar opened over the page was see-through and narrow, it now covers the page ([The Notes view](README.md#the-notes-view))

## 1.4.94 — Undo in the Notes view (2026-12-15)

- **Added:** undo and redo in the Notes view: Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) take back and make again the changes to tasks, cards, columns and events ([The Notes view](README.md#the-notes-view))
- **Changed:** a kanban's **Export** is beside **Import** at the top ([Kanban](README.md#kanban))
- **Fixed:** a kanban felt slow and jumpy: a change redrew every card and sent each column back to its top; now only what changed is redrawn, a held card follows the pointer once a frame, and a kanban's words are read once, not on every change ([Kanban](README.md#kanban))
- **Fixed:** **Open** on an event's alarm showed its calendar at the day already shown: it now shows the event's day ([Alarms](README.md#alarms))
- **Changed:** a new event rings at its start (its **Reminder**, *None* to have none), and the system's notifications are on at first ([Alarms](README.md#alarms))
- **Changed:** the app names no other kanban app: Import reads "a kanban .json or .md", Export offers **Kanban JSON** ([Kanban](README.md#kanban))

### For developers

- `morph` (`src/ui/redraw.ts`) changes a part in place from its new markup; the kanban is drawn with it.
- `check:names` also refuses the name of the kanban app whose JSON is imported and exported.

## 1.4.93 — Kanban tags filter, the Notes page's panels as before (2026-12-14)

- **Added:** a card or a column moved to another kanban: dragged onto it in the sidebar, or **Move to** in a card's window and a column's menu ([Kanban](README.md#kanban))
- **Fixed:** a tag at the top of a kanban did nothing when clicked: the cards without it now hide ([Kanban](README.md#kanban))
- **Changed:** a kanban's tags stay on one row, scrolled sideways (the wheel too), with the fade at an end that has more ([Kanban](README.md#kanban))
- **Fixed:** a kanban column's or card's name being written could vanish when the kanban was drawn again after a save ([Kanban](README.md#kanban))
- **Fixed:** the menus of the selected tasks' bar could fail to open, the list being drawn again under the click ([Tasks](README.md#tasks))
- **Fixed:** a note's tasks could show twice for a moment while it was saved ([Tasks](README.md#tasks))
- **Changed:** the calendar's month has one **Event** button, at the top (the day's list keeps its own) ([Calendar](README.md#calendar))
- **Removed:** the movable panels of the Notes page (1.4.90): the sidebar, list and Properties are back where they were, sized at their edges ([The Notes view](README.md#the-notes-view))

## 1.4.92 — A column's edge keeps its focus (2026-12-14)

- **Fixed:** a kanban column's edge sized with the arrow keys lost its focus when the kanban was drawn again (after a save), so the next keys did nothing ([Kanban](README.md#kanban))

## 1.4.91 — The Notes view opens again (2026-12-14)

- **Fixed before release:** the Notes view stayed blank: its panels looked for the Properties panel while it was out of the page ([The Notes view](README.md#the-notes-view))
- **Fixed:** a Notes view that cannot open says why and is tried again the next time, never a blank page kept ([The Notes view](README.md#the-notes-view))

### For developers

- A failed command's error names where it failed (its first lines of stack).
- `commands.spec.ts` checks that each Notes page's command succeeds and draws its page.

## 1.4.90 — Select tasks, movable panels, a command per page (2026-12-14)

- **Added:** select several tasks (Ctrl+click, Shift+click, Ctrl+A) and tick, untick, date, rank or delete them together from a bar over the list ([Tasks](README.md#tasks))
- **Added:** each page of the Notes view has its own command: Go to Notes, Tasks, Kanban, Calendar ([The Notes view](README.md#the-notes-view))
- **Removed:** the switch that turned the Notes view off: Notes is a view of the app as the canvas and the Library are ([The Notes view](README.md#the-notes-view))
- **Fixed:** the app could stay in the Notes view with Canvas, Library and the other views refusing to open: the Notes view, still opening when another view was chosen, showed over it ([The Notes view](README.md#the-notes-view))
- **Fixed:** a day note named by a heading such as "Wednesday 21 October 2026" (no comma) was renamed on save ([The Notes view](README.md#the-notes-view))

### For developers

- `planner.changeTasks` runs one action on a list of tasks; `go.notePage`, `go.tasks`, `go.kanban`, `go.calendar`; the debug hook's `hasCommand`.
- `commands.spec.ts` opens the Notes view's four pages too and fails on a control whose `data-command` names a command the app does not have.

## 1.4.89 — Calendars that stay, a calendar's menu, centred list fields (2026-12-14)

- **Fixed:** in the desktop app, a calendar made or saved in a workspace folder was named `….ics.calendar` and then left the Calendars list: `.ics` is a file ending the app knows, and calendars already named that way show again ([Calendar](README.md#calendar))
- **Fixed:** a file saved in the Notes view (a calendar, a kanban, a note) could vanish from its list for a moment while the library caught up ([Calendar](README.md#calendar))
- **Fixed:** a calendar file over 2 MB was never read, so its events never showed ([Calendar](README.md#calendar))
- **Fixed:** the note mark on a calendar day did nothing: it opens that day's note ([Calendar](README.md#calendar))
- **Fixed:** a list field in a window (Repeat, Reminder, Calendar and every other dialog's) had its words at the top: they are centred ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **Added:** a calendar's **⋯** in the Calendars list: **Rename**, **Colour**, **Delete** ([Calendar](README.md#calendar))

## 1.4.88 — Kanban rebuilt as CryptPad's, import and export (2026-12-14)

- **Changed:** the kanban is rebuilt on CryptPad's design: each column is a panel with its head (name, ✎ and ⋯ always shown), its cards inside it as tiles, and two buttons under it to add a card at the top or the end; a + after the last column adds one; a held card tilts and a faded copy shows where it lands ([Kanban](README.md#kanban))
- **Changed:** a card's content is drawn as a note's page, small; its title is its plain words; its tags are small labels under it ([Kanban](README.md#kanban))
- **Changed:** Escape keeps a title or a column's name being written, as in CryptPad ([Kanban](README.md#kanban))
- **Added:** **Import** a kanban from CryptPad or Trello (`.json`) or a kanban note (`.md`), and **Export** a kanban as CryptPad's `.json` or as its `.md` ([Kanban](README.md#kanban))
- **Fixed:** renaming a card in place and leaving it could leave the box on the card ([Kanban](README.md#kanban))

### For developers

- `planner.importBoard` and `planner.exportBoard`; `boardFromJson` / `boardToJson` in `src/planner/kanban.ts` (CryptPad's `list`/`data`/`items` and Trello's `lists`/`cards`), with a unit test

## 1.4.87 — Double-click anywhere to write (2026-12-14)

- **Fixed:** in Preview, a double-click on the note's empty room (under or beside its words) did nothing: anywhere in the note now opens it to write, at the nearest line or at the end ([Live, Source and Preview](README.md#live-source-and-preview))

## 1.4.86 — The tab worked in, at a glance (2026-12-14)

- **Fixed:** with notes split side by side, every group's shown tab looked alike: the tab worked in now has the accent, as its note in the list; another group's shown tab stays soft and the others muted ([Tabs and splits](README.md#tabs-and-splits))

## 1.4.85 — Kanban dragging, pinned tabs, notes drawn alike (2026-12-14)

- **Added:** pinned tabs in the Notes view: a pinned tab keeps its note, a note opened from the list goes to a new tab, and it is not closed by a stray click or Ctrl+W ([Tabs and splits](README.md#tabs-and-splits))
- **Added:** a **Tasks** choice above the notes list, for the notes with tasks; the choices read All, Tasks, Kanban, Days, and the sort button sits beside them ([The Notes view](README.md#the-notes-view))
- **Changed:** a kanban's cards and columns are held and dragged with the pointer: they follow it and the others make room where they will land; nothing is said while moving; a new look for the board (raised cards, a **+** on each column's head, **Add a card** at its foot) ([Kanban](README.md#kanban))
- **Changed:** a kanban is drawn again only when it changed, one drawing at a time, so switching, dragging and editing keep up ([Kanban](README.md#kanban))
- **Changed:** tasks, cards and calendar entries draw their Markdown (bold, links, code, tags) as the notes do, with the notes' look ([Tasks](README.md#tasks))
- **Fixed:** **Event** and a double-click on a day said "The new calendar could not be read back" when there was no calendar yet: saving the event now makes the calendar with it in one step ([Calendar](README.md#calendar))
- **Fixed:** with several notes open, Ctrl+S, Ctrl+Z, Ctrl+F and the mode keys could go to another note than the one being worked in ([Tabs and splits](README.md#tabs-and-splits))
- **Fixed:** the buttons of the properties beside a note in the Notes view did nothing (**Show the properties in the note** among them) ([The Notes view](README.md#the-notes-view))
- **Fixed:** a kanban card's colour showed as a `#tag` and in the note's first words in the notes list ([Kanban](README.md#kanban))

## 1.4.84 — Properties at the top of a note in a tab (2026-12-14)

- **Fixed:** in the Notes view, **Show the properties in the note** could leave them in the panel when it was opened while the note was still opening ([The Notes view](README.md#the-notes-view))

## 1.4.83 — Dropping onto a folder anywhere on its row (2026-12-14)

- **Fixed:** items or notes dropped on the right end of a folder's row in the sidebar (where its pin and ⋯ show while the pointer is on it) were not filed; a folder dropped there was not moved. The whole row takes the drop, in the Library and in the Notes view ([The Library](README.md#the-library))

## 1.4.82 — No "Show 0 more" under a short list (2026-12-14)

- **Fixed:** the Notes view's list and Tasks showed a "Show 0 more" button under a short list ([The Notes view](README.md#the-notes-view))

### For developers

- The Notes view's test checks that a note dragged onto a folder is filed before it checks the sidebar, so a failure says which of the two broke.

## 1.4.81 — Tags of a note in the list in one row (2026-12-14)

- **Changed:** a note's tags in the Notes view's list sit in one row under its first words, before its date (more scroll sideways, with no scrollbar); every tag is there, not only the first six ([The Notes view](README.md#the-notes-view))
- **Fixed:** a note's tags were hard to read on the selected note in the list ([The Notes view](README.md#the-notes-view))

## 1.4.80 — Notes in tabs and splits (2026-12-14)

- **Added:** notes open in tabs and splits in the Notes view: Ctrl+click opens a note in a new tab, Ctrl+Alt+click split to the right; a tab dragged onto another group's tabs moves there, onto a note's edge splits there (a note dragged from the list too); a tab's menu splits it right or down; the edges between splits are dragged to size them; the layout is kept ([Tabs and splits](README.md#tabs-and-splits))
- **Fixed:** a new note (and a new kanban, Today's note) took the place of the note open; it opens in a new tab ([Tabs and splits](README.md#tabs-and-splits))
- **Changed:** the properties beside the notes, the list's highlight and the status bar follow the focused tab; the other notes open are marked in the list ([The Notes view](README.md#the-notes-view))
- **Fixed:** the Limitations said a kanban card has no colour of its own; it has, since 1.4.76 ([Limitations](README.md#limitations))

### For developers

- `go.notes` takes `where` (`here`, `tab`, `right`, `down`). New setting `planner.tabs` (this device). The shared column edge (`col-grip`) sizes heights too (`axis: "y"`).

## 1.4.79 — Kanban as CryptPad's, day notes keep their names (2026-12-14)

- **Changed:** a kanban works as CryptPad's: a click on a card's title renames it in place (Enter on the last card starts a new one), its ✎ opens the card; each column has a ✎ (its title and colour) and, at its foot, a button that adds a card at its top and one that adds it at its end, written in place (Enter adds it and starts the next, Escape stops); columns are lanes as tall as the kanban; a card's or a column's colour fills it, its words dark or light to be read ([Kanban](README.md#kanban))
- **Fixed:** a card's window wrote what was typed into another card when the kanban changed while it was open (a card added or moved): a change finds its card by its words ([Kanban](README.md#kanban))
- **Changed:** a card's colours begin with **None** (it was a ✕) ([Kanban](README.md#kanban))
- **Added:** **Rename day notes** in Settings > Notes, off: with Rename on save, a day note (named by its day, or with its day as its heading) keeps its name ([Saving notes](README.md#saving-notes))
- **Fixed:** the calendar's Event button or a double-click that could not make the first calendar did nothing at all; it now says why ([Calendar](README.md#calendar))

### For developers

- `planner.addCard` takes `top`; `planner.editCard` and `planner.removeCard` take `was` (the card's words as read). A desktop test opens the first event of a new workspace's calendar.

## 1.4.78 — Status bars, kanban widths (2026-12-14)

- **Added:** the Notes view's pages have the Library's status bar: the notes listed, the open note's words and when it changed, and the list's order (Notes); open, today, late and done (Tasks); cards and how many the tags show (Kanban); the chosen day's events and tasks (Calendar) ([The Notes view](README.md#the-notes-view))
- **Added:** a kanban's columns are sized by dragging their edge (a double-click gives a column its own width back), kept on this device ([Kanban](README.md#kanban))
- **Fixed before release:** the Library's status bar floated over the Library's last row and its buttons (since 1.4.74) ([The Library](README.md#the-library))
- **Fixed:** a note dragged onto a folder of the Notes view's sidebar was filed, but the sidebar did not show it until the Library was opened ([The Notes view](README.md#the-notes-view))

### For developers

- `CLAUDE.md`: the owner's task list is always shown as a table in progress replies.
- `small-screen.spec.ts`: what a notice or the phone's open sidebar covers on purpose is not counted.

## 1.4.77 — Notes side by side (2026-12-14)

- **Added:** in the Notes view, Ctrl+click a note in the list to open it beside the open one: up to four notes side by side, each edited and saved on its own; its × or another Ctrl+click closes it ([Notes view](README.md#the-notes-view))
- **Fixed:** in the Notes view's sidebar, a folder with no note whose parent has notes was listed under the line as if it were a top folder; the folders there now show under their parents, as in the Library ([Notes view](README.md#the-notes-view))

## 1.4.76 — Kanban cards as CryptPad's (2026-12-14)

- **Changed:** a kanban's card is a card, as on CryptPad's kanban, not a task: opened, it has a **Title**, its **Content** written in the notes editor with its toolbar (paragraphs kept), its **Tags** and a **Colour**; no tick box, day or priority, and cards are no longer listed on the Tasks page or the calendar ([Kanban](README.md#kanban))
- **Added:** a column's colour, from its **⋯ > Edit** (its title and colour) ([Kanban](README.md#kanban))

### For developers

- `planner.editCard` takes `colour`; new command `planner.columnColour`; `planner.addCard` no longer reads dates. A colour is kept on the card's line or the column's heading as `<!--colour:#rrggbb-->`; a card's empty content line is written indented.

## 1.4.75 — Instant kanban moves (2026-12-14)

- **Fixed:** moving a card or a column of a kanban, ticking a task or changing a card, an event or a task took one to three seconds to show, as each change waited for the file to be saved and read again; a change now shows at once and is saved behind it, in order, the changes made meanwhile saved together ([Kanban](README.md#kanban))

## 1.4.74 — The calendar's first event (2026-12-14)

- **Fixed:** with no calendar yet, a double-click on a day or the Event button did nothing: the calendar was made, but read back too early, so the event dialog stopped; the Notes view now waits for a file it just made before using it (new notes and kanbans too) ([The Notes view](README.md#the-notes-view))
- **Changed:** the sidebar's folder, tag and file-type rows show only their name as a tooltip (Ctrl+click and Shift+click still work as before) ([Several folders](README.md#the-library))

### For developers

- `ui/status-bar.ts`: a view's status bar (`viewStatusBarHtml`, `setStatus`), the Library's now; `.view-statusbar` holds its look

## 1.4.73 — Every folder in the Notes view (2026-12-14)

- **Changed:** the Notes view's sidebar lists the folders with no note too, under a line that folds them (folded at first, open while one of them is chosen), so a folder just made is there to file or make notes in; a note dragged from the list onto a folder or a tag of the sidebar is filed or tagged there ([The Notes view](README.md#the-notes-view))

## 1.4.72 — Restoring a hidden file, and a steady sidebar (2026-12-14)

- **Fixed:** after a hidden file was restored from the Trash (or deleted), the app could try to move that hidden file where it no longer was, and say "A change could not be written to the workspace folder: ENOENT … rename" at every change after it; only items in the library whose file is there are moved now ([Trash](README.md#the-library))
- **Fixed before release:** switching between the Library and the Notes view showed the other view's sidebar for a moment; it is drawn as its view's own at once ([The Notes view](README.md#the-notes-view))

## 1.4.71 — What a trashed copy is (2026-12-14)

- **Fixed:** a recovered hidden file that holds words (a note, JSON, text) was named `.bin` and shown as an unknown file; it is named by its content now (`.md`, `.json`, `.txt`) and opens as a note ([Sync tools and the workspace folder](README.md#limitations))
- **Changed:** Restore in the Trash of a file the library already has names the item it already is, instead of only saying how many were left ([Trash](README.md#the-library))

### For developers

- The one-test job of `Tests` runs the `desktop` project too (`-f project=desktop`), under a virtual display

## 1.4.70 — The sidebar stays with its view (2026-12-14)

- **Fixed before release:** after the Notes view, the Library could show the Notes view's sidebar (All notes, no Trash) and the sidebar jumped between them at each change of view: the view left now closes before the next one opens, and the Library never lends its sidebar while it shows ([The Notes view](README.md#the-notes-view))

## 1.4.69 — Only folders with notes (2026-12-14)

- **Fixed before release:** the Notes view's sidebar listed folders with no note in them (empty ones, or ones holding only hidden or missing files), each with 0

## 1.4.68 — The Notes view on a phone (2026-12-14)

- **Changed:** on a small screen the Notes view shows one pane at a time: its sidebar opens over the page from the button at its top left (a choice closes it), a note opens over the list (its ✕ goes back), its details over the note, the day's list sits under the month and a kanban shows a column at a time ([The Notes view](README.md#the-notes-view))
- **Fixed:** on a small screen the Notes view had no sidebar at all (no folders, tags, task lists, kanban or calendars) ([The Notes view](README.md#the-notes-view))

### For developers

- `tests/e2e/small-screen.spec.ts`: every view at a phone's size, nothing to press cut off, covered or off the side

## 1.4.67 — A roomier note list (2026-12-14)

- **Changed:** the Notes view's list has a small footer with its count and its sort; its top keeps All, Days and Kanban, so a narrow list is not crowded ([The Notes view](README.md#the-notes-view))

## 1.4.66 — Kanban cards as on a kanban board (2026-12-14)

- **Changed:** a card or a task opened to edit saves what you change as you change it (no Save or Cancel), has a Title, its tags as chips to add and take off, and a card's content in Markdown, drawn on the card with its tags ([Kanban](README.md#kanban))
- **Changed:** the Notes view's sidebar is for notes: it lists only the folders that hold notes (or nothing yet) and counts only notes; Similar pictures, Missing, Trash, File types, Canvas tags and saved searches are not shown; what is chosen, folded or opened there is its own, apart from the Library's, and kept for next time ([The Notes view](README.md#the-notes-view))
- **Fixed:** the Notes view could list no notes when the Library was left on a choice holding none (a file type, a folder of pictures) ([The Notes view](README.md#the-notes-view))

## 1.4.65 — Details that reach the open file (2026-12-14)

- **Fixed:** in the Notes view and beside a canvas, **Show at the top of the note** in a note's Properties did nothing; it moves them to the top of the note open there, as in the Library ([The Notes view](README.md#the-notes-view))
- **Fixed:** beside a canvas, a file's bookmarks in its details (go to one, add one, rename or delete one) went to the Library's viewer instead of the file open there ([Notes on a canvas](README.md#notes-on-a-canvas))

## 1.4.64 — Every kanban change kept (2026-12-14)

- **Fixed:** a card added or moved on a kanban while the change before it was still saving was lost; each now waits its turn ([Kanban](README.md#kanban))

## 1.4.63 — The Notes view stays light (2026-12-14)

- **Changed:** the Notes view keeps its panels' widths between sessions ([The Notes view](README.md#the-notes-view))
- **Fixed before release:** while the Notes view showed the Library's sidebar, the hidden Library still drew its grid and made thumbnails

### For developers

- The colour picker's plane check sets the hue slider's value (Firefox's native slider takes no Page Up)

## 1.4.62 — Notes view you can work in (2026-12-14)

- **Changed:** the Notes page uses the Library's own sidebar: the same folders (no extra arrow), tags you can rename, properties, saved searches and menus; All, Days and Kanban above the list narrow it ([The Notes view](README.md#the-notes-view))
- **Changed:** a note in the list shows its title property, else its first heading, else its file name; its file name under it; its tags as chips that filter the list ([The Notes view](README.md#the-notes-view))
- **Added:** **Properties** beside an open note in the Notes view shows its properties and details, and hides them ([The Notes view](README.md#the-notes-view))
- **Added:** the panels of the Notes view are sized by dragging their edges; a double-click gives one back its width ([The Notes view](README.md#the-notes-view))
- **Added:** a click on a task opens it to edit: its words, day, reminder, priority, state and repeat; Delete ([Tasks](README.md#tasks))
- **Added:** the kanban works like a board of cards: a click opens a card (its notes too), a column's name is renamed in place, a column is dragged by its head, a card dragged onto Delete goes, the tags above filter the cards, Titles only ([Kanban](README.md#kanban))
- **Changed:** boards of cards are called kanban, so they are not mixed up with the workspace's boards ([Kanban](README.md#kanban))
- **Changed:** text and JSON files open in Preview (JSON laid out and coloured), with Source to edit them ([Live, Source and Preview](README.md#live-source-and-preview))
- **Removed:** the New note button at the top right: the Notes view's **+ Note** (or *New note* in the command palette) makes one ([Notes](README.md#notes))
- **Fixed:** day notes were no longer found once the note was renamed from its heading ("Monday, 14 December 2026"): a note is a day's by its name or its first heading ([Calendar](README.md#calendar))
- **Fixed:** the first task added in the Tasks box could fail with "Not saved: item … is not in the library" ([Tasks](README.md#tasks))

### For developers

- `src/ui/col-grip.ts`: one grip for a panel's edge (the canvas file panel's own copy folded into it); `src/planner/task-dialog.ts`: one editor for a task and a card
- `AssetsView.lendSide`, `scopeEntries`, `sideScope`, `onScope`: the Library's sidebar shown in another view
- `planner.setTask` takes `repeat`; `planner.editCard` takes `body` (a card's notes)

## 1.4.61 — Two new notes are two notes (2026-12-14)

- **Fixed:** a new note made in the same second as another (or with a New note name without the time) only opened the first one; it gets the next free name ([Notes](README.md#notes))
- **Fixed:** the chips by a selection could stand under the Shape tool's kinds beside the tool bar, where they could not be pressed; they keep clear of them as of every bar on the edges ([The interface](README.md#the-interface-settings-and-keys))
- **Fixed before release:** the Notes view's alarms were only ready a few seconds after the app opened: Try alarm said they were off

### For developers

- Tests fixed that could not pass: the hue turn snaps with Shift (Firefox), the Flip clicks say where they wait

## 1.4.60 — Notes view: double-click a day, drag in Firefox (2026-12-14)

- **Fixed before release:** in the Notes view's calendar, a double-click on a day opens a new event (the first click no longer drew the month again under it); cards, tasks and events drag in Firefox too
- **Changed:** the Library and Notes tabs at the top are two buttons with room between them, as the sets beside them ([The interface](README.md#the-interface-settings-and-keys))

### For developers

- The test helper `command` says the command's error when it fails. Tests that could never pass fixed: the Flip check reads a shape's points (a shape is mirrored, not marked), the picker's turn snaps with Shift (Firefox), the board drag sends the drag events, a new note from a note runs in the focused note, the search help is closed before a card is clicked; a delete in the viewer answers its question, a new note closed with a table typed in answers Unsaved changes, the text tool's first chip is Appearance, the picker's Value field read by its own field

## 1.4.59 — Crop and Flip work from the chips; shorter tooltips (2026-12-14)

- **Fixed:** Crop, Flip and the other buttons shown straight on a chip bar (a section of a few buttons) did nothing when pressed ([The Properties bar](README.md#the-interface-settings-and-keys))
- **Changed:** the text format bar's colour is a fill dot showing the selected words' colour, as every colour of the bars ([Text](README.md#text))
- **Changed:** a text's chips are as a shape's: Appearance shows its colour and outline at once; the outline's width is in the Text chip with the font and size ([The interface](README.md#the-interface-settings-and-keys))
- **Changed:** the colour picker shows a quiet circle round the square or triangle where a drag turns it, with a short tip there only; the long tip over the wheel is gone ([The colour picker](README.md#the-colour-picker))
- **Changed:** every tooltip is a few words: what it is, and its key ([The interface](README.md#the-interface-settings-and-keys))
- **Fixed:** the board switcher is held down while its list is open, as every chooser ([The interface](README.md#the-interface-settings-and-keys))
- **Fixed:** the Lite edition offered a PhotoCraft command ([The interface](README.md#the-interface-settings-and-keys))
- **Fixed before release:** in the Notes view, a card or task dragged while notes were still being read could be dropped; deleting a task, card or column asks an AI agent's caller first; the Library and Notes tabs have room between them

### For developers

- `check:titles` also fails on a tooltip (`title="…"` in the markup) over 60 characters. Tests fixed that could never pass (a locator scoped twice, a menu measured while it rises in, the disc read at the triangle's black)

## 1.4.58 — The Notes view: notes, tasks, boards and a calendar (2026-12-14)

- **Added:** the Notes view, a tab beside Library: every note of the workspace by folder, tag or property, searched, and open in the notes editor beside the list ([The Notes view](README.md#the-notes-view))
- **Added:** Tasks: every checklist line of every note and board, by Today, Upcoming, Anytime and Done, added in plain words ("Ink page 4 fri 9am !high every week"), ticked, moved to a day, given a reminder or a priority ([Tasks](README.md#tasks))
- **Added:** Boards: columns of cards to drag from To do to Done, saved as notes in the Obsidian Kanban format; their cards are tasks, with days and reminders ([Boards](README.md#boards))
- **Added:** Calendar: a month of events from `.ics` calendar files, with the tasks that have a day and the day notes; events made, edited and dragged to another day; a day's list with its own task box ([Calendar](README.md#calendar))
- **Added:** alarms for task and event reminders, in the app with a chime, and optionally as the system's notifications in the desktop app (or the browser's); missed ones ring when the app opens ([Alarms](README.md#alarms))
- **Added:** a board and a `.ics` calendar open as a board and a month in the library's viewer and beside a canvas ([Boards](README.md#boards))
- **Added:** Settings > Notes > Notes view turns all of it off in one place; the files stay ([The Notes view](README.md#the-notes-view))

### For developers

- `src/planner/`: one part (`installPlanner`), its formats (`tasks.ts` Obsidian Tasks, `kanban.ts` Obsidian Kanban, `ics.ts` RFC 5545, `dates.ts` plain-word dates), `PlannerStore` (keeps each item's facts, not its text), `AlarmClock`; commands `go.notes` and `planner.*`; settings `planner.*`. Notices take `actions`, `detail`, `icon`, `stay`, `id`, `dismiss` and `close(id)`. Desktop bridge `notify` (Electron `Notification`). Debug hook `plannerText`. Unit tests `tests/unit/planner.test.ts`, E2E `tests/e2e/notes-view.spec.ts` (library group)
- BACKLOG B68: memory at rest (high)

## 1.4.57 — A sharper colour picker you can turn (2026-12-14)

- **Fixed:** the colour picker's triangle and disc are sharp, with smooth edges, at any screen ([The colour picker](README.md#the-colour-picker))
- **Fixed:** the text format chooser (HEX) has its word in the middle of its box ([The colour picker](README.md#the-colour-picker))
- **Fixed:** while typing a hex colour, the focus ring goes round the whole box, not the text alone ([The colour picker](README.md#the-colour-picker))
- **Added:** a Sliders button beside the layout shows the three sliders under any shape: the wheel's square, the triangle or the disc ([The colour picker](README.md#the-colour-picker))
- **Added:** turn the square or the triangle by dragging round it, and the hues by dragging the ring with `Ctrl`; `Shift` turns in steps of 15°, a double-click or the round arrow sets them upright ([The colour picker](README.md#the-colour-picker))
- **Changed:** *Wheel and sliders* is now the wheel and square with Sliders on ([The colour picker](README.md#the-colour-picker))
- **Fixed:** a note card being resized fills its whole box with its paper until its words are laid out again, never a page with an empty strip beside it ([Keyboard and pointer reference](README.md#keyboard-and-pointer-reference))

### Before you update

- If your colour picker was set to *Wheel and sliders*, it opens as *Wheel and square*: press the Sliders button once to get the sliders back

### For developers

- Colour picker package: options `sliders` / `onSliders` and `turn` / `onTurn`, the `sliders` attribute of `<colour-picker>`, `setSliders()`; the `"mixer"` view is kept as the wheel with sliders on. Settings `colour.sliders`, `colour.turnShape`, `colour.turnHue`; one `pickerPrefs` for every picker of the app

## 1.4.56 — Colour picker layouts named as painting programs do (2026-12-14)

- **Changed:** the colour picker's layouts have the names painting programs give them: *Wheel and square*, *Wheel and triangle*, *Colour disc*, *Square and slider*, *Sliders* and *Wheel and sliders* (they were Ring and box, Ring and triangle, Circle, Plane and bar, Ring and sliders) ([The colour picker](README.md#the-colour-picker))

### For developers

- `VIEW_LABELS` (exported by the colour picker package) is the one list of the layouts' names: the picker's own and Settings > Colour picker layout use it

## 1.4.55 — The corner mark on the top bar (2026-12-14)

- **Fixed:** an icon alone on the top bar that opens something (Appearance's Fill, Outline and Outline options, the text's and auto layout's own buttons) had no corner mark, as the same buttons on the Actions bar do; a chip with its value still has none, and looks held down while open ([The interface](README.md#the-interface))

### For developers

- The corner mark's rule in `src/styles.css` takes in `.toolbar`, `.props-chips` and `.props-near` (not a worded chip, a chip's popover, a form or an applied button). Test: `bar-layouts.spec` (Fill's mark, none on a worded chip)

## 1.4.54 — Shift snaps every drag (2026-12-14)

- **Added:** holding `Shift` snaps every drag on the canvas the same way: the Path tool's next point to 45° steps and its curve handle to 15°; a node in Edit nodes straight across or down, and its handles to 15°; a Shift-press of the pen draws a straight line on from where the last stroke ended; a gradient's direction and a balloon's tail to 15°; a picture's crop corner keeps its proportions; a corner radius and an auto layout gap or padding to 5 px; a star's ratio to 5%; a text's padding in a shape to a quarter of its size ([Keyboard and pointer reference](README.md#keyboard-and-pointer-reference))

### For developers

- `snapAngle`, `snapAxis`, `snapStep` in `interaction/tool-geometry.ts`: every Shift snap of `tools.ts` goes through them (the comic page's cut and gutter too, which had their own). Test: `vectors.spec` (Path tool: a Shift-click level with the last node; the pen's Shift-press line)

## 1.4.53 — The online copy asks; hints name what is there (2026-12-14)

- **Changed:** the online copy first asks which edition to open, canvast Lite (recommended) or the full edition ([Trying it online](README.md#trying-it-online))
- **Fixed:** the hint line at the bottom named parts that are gone or renamed: Fill and Outline are under **Appearance** (it said Look), a shape's **Initial state** and a boolean group's **Shapes** are in Edit shapes on the Actions bar (it said "the pin" and "Combine in the bar above"), a star's ratio handle is a small star (it said a diamond), a polygon's sides and a star's points are under Shape, and the sheet's key is the one set in Settings > Shortcuts ([The interface](README.md#the-interface))

### For developers

- `.github/workflows/pages.yml` publishes both files of the release behind `scripts/pages/index.html` (sizes and version filled in; a release without the lite file is served alone, as before). `ui/tool-hint.ts`: `setHintKeys` (the keymap's keys); test: `vectors.spec` (gradient hints)

## 1.4.52 — canvast Lite (2026-12-14)

- **Added:** **canvast Lite** (`canvast-lite.html`), the lightest canvast: the whole app in one file of about 9 MB (the full one is about 30 MB), without the apps of other projects built into the full edition. Nothing of PhotoCraft is left in it: no tab, no *Edit in PhotoCraft*, no commands, no Settings tab. Your workspace and backups open in either ([canvast Lite](README.md#canvast-lite-the-lightest))

### For developers

- Editions (`scripts/lib/editions.mjs`: full, lite) say which integrations each carries; `node scripts/build.mjs --edition lite` (`npm run build:lite`). The build writes the list into the app (`__CANVAST_INTEGRATIONS__`) and leaves out PhotoCraft's build; every part an integration adds asks `integrated(id)` (`src/integrations/`): the view tab, the Actions bar and Library buttons and menu rows, `artcraft.photocraft.open`/`close`, `picture.photocraft`, `library.photocraft`, `photocraft.resetPrefs`, the ArtCraft Settings tab. `npm run release` builds, checks and uploads `canvast-lite.html` with its SHA-256, offered first in the notes. `test:snap` builds the lite edition beside the full one; test: `photocraft.spec` (lite). Change map: `src/integrations/` and the editions run the artcraft group

## 1.4.51 — Double-click resets a value everywhere (2026-12-14)

- **Added:** a double-click on a value's name puts it back to its usual value everywhere, as in Adjust and Patterns: the shape chips (radius, smoothing, sides, points, star ratio, scale), text (outline, line height, letter spacing), auto layout (gaps, padding, columns, spans), comic pages (gutter, margin) and every row of Outline options; the name's tooltip says so ([The interface](README.md#the-interface))

### For developers

- `ui/double-reset.ts`, installed once at start: a control says its usual value with `data-default` (a choice row: on the choice); a double-click on its name changes it as a person would (input and change, or the choice's click), so its own command runs. Tests: `bar-layouts.spec` (Radius), `vectors.spec` (Corners; the removed bar width field's check is gone)

## 1.4.50 — One tooltip at a time (2026-12-14)

- **Fixed:** pointing at a button inside something with a tooltip of its own (a lock in a Pattern row's name) showed two tooltips over each other; only the button's shows ([The interface](README.md#the-interface-settings-and-keys))

### For developers

- `ui/tooltip.ts`: an inner element with its own `title` takes over the tip (its title held aside too). Test: `frames.spec` (tooltips)

## 1.4.49 — Even edges in panels (2026-12-14)

- **Fixed:** in the Adjust panel, **Reset curve** broke onto two lines against the channel list; it sits on one line at the row's end (Levels too). A panel's footer (the Save button) stood farther out than what is above it: every panel keeps its scrollbar's room, and the parts under and over it stop at the same edge ([The interface](README.md#the-interface-settings-and-keys))

### For developers

- `.panel-body { scrollbar-gutter: stable }`; `.panel-sub` and `.panel-foot` end at the same edge (`--scroll-size`, and `--dock-grip-room` in a left dock). Curves and Levels rows are `.has-select`. Test: `pictures.spec` (Reset curve)

## 1.4.48 — Appearance at one press (2026-12-14)

- **Changed:** by the selection, a group of three buttons at most shows them at once instead of a chip to open first: **Appearance** is Fill, Outline and Outline options, **Flip** its buttons ([The interface](README.md#the-interface-settings-and-keys))
- **Removed:** the outline's width field beside its colour: it is in **Outline options** ([The interface](README.md#the-interface-settings-and-keys))

### For developers

- `sectionButtons` (bar-sections): a section of three buttons at most, none a radio, is shown as `ChipSpec.parts` (value-chips); a part's click is `PropertiesBar.press(control, anchor)`, which runs the bar's own click with what it opens placed by the part. A control shown as a part carries `data-part-key`, which `barControl` follows. Tests: `bar-layouts.spec`

## 1.4.47 — No empty room beside a group's buttons (2026-12-14)

- **Fixed:** a group of a bar whose name is longer than its buttons (Attach, Files, a chip's name) was as wide as its name, leaving empty room beside its buttons; a group is as wide as its buttons and its name reaches into the room round the line ([The interface](README.md#the-interface-settings-and-keys))

### For developers

- `.tb-captioned`: even padding round each line, the name's negative inline margin (half of `--near`) so it never sets the width. Test: `bar-layouts.spec` (Attach)

## 1.4.46 — Triangle and circle in the colour picker (2026-12-14)

- **Added:** two layouts of the colour picker: **Ring and triangle** (the hue on the ring, a triangle of it with white and black inside) and **Circle** (the hue round it, the saturation out from its middle, the lightness on a slider) ([The colour picker](README.md#the-colour-picker))

### For developers

- `View` gains `triangle` and `circle` (`VIEWS`, the `colour.view` setting). They are painted at `SHAPE_PX` and stretched; the triangle's point is `black + x·(white − black) + x·s·(hue − white)`. Test: `colour-picker-package.spec`

## 1.4.45 — The picker's own eyedropper (2026-12-14)

- **Added:** the colour picker's eyedropper is its own, on every system (none from the browser or the desktop needed, so it works on KDE too): a crosshair with the colour under it, a magnifier of the pixels while `Ctrl` is held, a click to take it, `Esc` to leave ([The colour picker](README.md#the-colour-picker))
- **Changed:** in the colour picker, a group's name sits close to its colours and the groups and the Save colour button farther apart ([The colour picker](README.md#the-colour-picker))

### For developers

- `src/colour-picker/eyedropper.ts`: `pickFromPicture`, `pagePicture` (the page's canvases, pictures and videos); the picker's `screen` option gives a better picture. The desktop build gives the whole window (`windowPicture`, `webContents.capturePage`). The browser's `EyeDropper` is no longer used. Test: `colour-picker.spec`

## 1.4.44 — The chosen swatch's ring shows whole (2026-12-14)

- **Fixed:** in the colour picker, the ring round the chosen saved or recent colour was cut at its top and bottom; its row leaves room for it ([The colour picker](README.md#the-colour-picker))

## 1.4.43 — No marks beside words (2026-12-14)

- **Changed:** what opens a list and has words (the chips of the selection, every list field, the board switcher, the panels' choosers, a note's Format and Insert) has no mark at all and is held down while its list is open; the corner mark stays only on icons alone (the Actions bar's groups, the tools with kinds) ([The interface](README.md#the-interface-settings-and-keys))

### For developers

- `.drop-mark`, `--mark-mask` and `--mark-image` are gone; one `[aria-expanded="true"]` rule holds down `.vchip`, `.nav-name-btn`, `.pick-current`, `.pins-source`, `.me-drop` and `select`; `select::picker-icon` is hidden. `check:components` keeps refusing an arrow on what opens a list. Test: `components.spec`

## 1.4.42 — Only the selection's bars move aside (2026-12-14)

- **Changed:** only what opens from the bars that edit the selection (its chips and their options, the Actions bar) moves aside to keep the shape in view; menus of panels, the Library and Settings open where you asked ([The interface](README.md#the-interface-settings-and-keys))

### For developers

- `placeMenu` keeps clear of `menuAvoid()` only for an anchor inside `SELECTION_BARS`; a chooser may go beside it there too. Test: `styles.spec` (a panel's chooser stays under its field)

## 1.4.41 — Drop-downs open under their field (2026-12-14)

- **Fixed:** a drop-down in a panel (the Styles panel's kinds, a list field, the Pins source) opened off to the side of the selection or under the whole panel; it now opens straight under its field, from its left edge, or above it when there is no room ([The interface](README.md#the-interface-settings-and-keys))

### For developers

- `placeMenu`: an anchor matching `CHOOSER` (`select`, `input`, `.pick-current`, `.pins-source`) clears only itself (or the edge bar it is in), aligns left and picks only under or above. Test: `styles.spec` (the kinds list with a shape selected)

## 1.4.40 — The corner mark everywhere (2026-12-14)

- **Changed:** what opens a list wears the small corner mark instead of an arrow beside its words, saving room: the chips of the selection, every list field, the board switcher, the choosers of the Patterns, Styles and Pins panels and a note's Format, Insert and view menus. Arrow-only buttons and what folds keep their arrow ([The interface](README.md#the-interface-settings-and-keys))

### For developers

- `.drop-mark` puts the Actions bar's corner mark on any button; `<select>` draws it with `--mark-mask` (`--mark-image` where the browser keeps its own select). `check:components` fails on `ICONS.chevronDown` in a button with `aria-haspopup` (unless `data-arrow-only`), on an arrow outside a button's markup, and on `--chevron-*` in a select's rule. A menu row's group mark is `ICONS.chevronRight`; the notes editor's `chevron` icon is gone. Test: `components.spec`

## 1.4.39 — Menus a size of their own (2026-12-14)

- **Changed:** a long menu (the many colours of a selection, any other) is at most about sixteen rows tall and scrolls, instead of taking the window's whole height ([Context menus](README.md#context-menus))

### For developers

- `--menu-max` (sixteen `--menu-h`, by Density) caps `.pop-menu`, the one menu of the app. Test: `editing.spec` (the colours menu)

## 1.4.38 — A clear canvas while it moves; corners for any mix (2026-12-13)

- **Changed:** while the view pans or zooms, the selection's chips at the top and the Actions bar docked at the bottom step aside too (as those by the selection did), and a chip's open options close; they come back when it rests ([Moving around](README.md#moving-around))
- **Changed:** **Radius** is there for any mix of selected things (shapes, sheets, pictures, video, with **All** chosen) and rounds each one that has corners; texts and pen strokes are left as they are ([Pictures](README.md#pictures))

### For developers

- `properties-layout.ts`: `editor.viewMoving` hides the near and top chips and closes the chip popover; `context-bar.ts` hides the bar while it moves whatever its placement. The radius field's `data-kind` takes `sheet` and `all` (`commitCorners` already rounded every path and picture of the selection). Tests: `bar-layouts.spec` (nothing of the selection's shown on any frame while the view moves), `vectors.spec` Corner smoothing (All: shape and sheet rounded)

## 1.4.37 — Notes open at once; deleting in the viewer (2026-12-13)

- **Fixed:** a note took about a second to open in a large library (and any file opened a little late): the details' *Linked from* and *Links* went through the whole library and every note each time. Now a note opens as fast as a picture, whatever the library's size, and the link cards follow a moment after ([Linked from and Links](README.md#writing))
- **Changed:** deleting the file open in the viewer keeps the viewer open, on the file before it (the first one: the next); it closes only when none is left ([The viewer](README.md#the-viewer))

### For developers

- `Session.linkIndexNow`: the listing and the notes that link to anything, kept until the library changes (`emitAssets`, except usage alone, and `AssetLibrary.onStored`); `backlinks` and `linkCards` read it. The viewer reads the link cards after the item is shown (`opening`). A note's editor host reads the folders (`CatalogStore.allFolders`, new) and its own entry, and the whole library only when a link, tag, template or the picker asks (`Session.hashAtPath` finds a file of the workspace folder without it); the link names that grey out missing `[[links]]` are read when a link is first drawn. Measured on a 30,000-item library (2,000 notes): a note's open 1.0 s → 0.2 s, a picture's 0.22 s → 0.18 s. Test: `assets.spec` viewer (delete while open)

## 1.4.36 — Import menu as before (2026-12-13)

- **Fixed before release:** the Import menu's **New note** row is taken out again: New note stays the button at the top right ([Writing](README.md#writing))

## 1.4.35 — New note in the Library's Import menu (2026-12-13)

- **Added:** **New note** in the Library's Import menu (`↓`), beside the button at the top right: in the open folder, and hidden in hidden mode ([Writing](README.md#writing))

## 1.4.34 — New notes go where you are (2026-12-13)

- **Fixed:** a note made from another note (its `/Page`, a `[[link]]` to a note not made yet) was filed in no folder: like **New note**, it goes in the folder open in the Library, else in the Notes folder; on a canvas, in the Notes folder ([Notes](README.md#writing))
- **Fixed:** in the desktop app, a file moved or saved while the Library asked which files are missing could be taken as missing until the next change, and left out of its folder ([Deleting and Trash](README.md#deleting-and-trash))

### For developers

- One filing rule for new notes: `AssetsView.fileNote(file, here)`, used by the Library's New note, the note editor's `notes.newNote` / `notes.createNote` (`NotePlace.newNote`) and the canvas's Note tool and panel; `desktop/main.ts` `changingFiles` forgets the files' known state before and after each write, move and removal. Test: `notes.spec` New note (Notes folder, open folder, from a note)

## 1.4.33 — Hidden copies and Isolate work (2026-12-13)

- **Fixed before release:** *Select hidden copies* missed copies whose details were saved in another order, and `Shift+I` did not isolate (only the command did) ([Arranging and snapping](README.md#arranging-and-snapping))

## 1.4.32 — Fixes to the new tools (2026-12-13)

- **Fixed before release:** *Select hidden copies* found none, as every thing has its own place in the stack; *Isolate selection* showed only once the view moved; `Esc` on Export's large picture closed the whole dialog ([Arranging and snapping](README.md#arranging-and-snapping))

## 1.4.31 — Finding hidden copies, Layers follows, Isolate (2026-12-13)

- **Added:** **Select hidden copies** (a right click on empty canvas, or `/`) selects every thing lying exactly on an identical one, as the copies an `Alt` drag on a side made before 1.3.127; `Delete` removes them ([Arranging and snapping](README.md#arranging-and-snapping))
- **Added:** the Layers list follows the selection: it scrolls to the last thing picked (opening its sheets and groups, past the first rows drawn too); *N selected* with ‹ › goes to each selected row in turn, and *Selected only* lists only them ([Layers](README.md#layers))
- **Added:** **Isolate selection** (`Shift+I`): only the selection, with what is on its sheets, shows as it is, the rest faded under it; `Shift+I` again shows all ([Arranging and snapping](README.md#arranging-and-snapping))
- **Added:** in Export with several items, a double-click on one shows it large with its file's size; a click or `Esc` goes back ([Export…](README.md#export))

### For developers

- `select.copies` (`selectCopies` in `interaction/tools.ts`: the serialized object without its id, name and groups as the key), `view.isolate` (`EditorState.isolated`, a veil of the paper and the isolated things drawn over it in `canvas-view.ts`); the Layers panel's `rowOf`, `selOnly` and ‹ › are view state. Tests: `commands.spec` (copies), `editing.spec` (isolate), `frames.spec` (Layers), `sheets.spec` (Export preview)

## 1.4.30 — Palette: every button found (2026-12-13)

- **Fixed before release:** a bar button whose command needs a value (as **Object names** on the view bar) is listed in the command palette again under its own name ([Find any command](README.md#the-interface-settings-and-keys))

### For developers

- A bar entry is merged only into a command the palette lists and runs as it is (listed, not quiet, no required value)

## 1.4.29 — Missing items kept up to date (2026-12-13)

- **Fixed before release:** in the desktop app, a file added to the library folder from outside could stay counted as missing for a moment after it arrived, so a note's picture of it was not shown ([The Library](README.md#the-library))

### For developers

- `absentNow` gives a new answer after each change instead of changing the last one in place, so the index never keeps an old one. The palette test checks the agents' commands by title; the 3000-item test stores a whole file record for each item

## 1.4.28 — Palette fixes (2026-12-13)

- **Fixed before release:** in the command palette, a setting kept in a closed chip (as the Pen's Stabilizer) or a field of a bar is listed again by its own name, and running it opens the chip or the field as before; the same button is still listed once ([Find any command](README.md#the-interface-settings-and-keys))

### For developers

- A bar entry that shows its control (`paletteShows`: a field, or a control in a closed chip) is not merged into the command it runs. Tests that opened the palette with Ctrl+K use `/`; the 3000-item library test stores a file for each item (an item with none is missing, listed under Missing only)

## 1.4.27 — Missing items in one place (2026-12-13)

- **Changed:** an item whose file is gone is listed only under **Missing** (with where it was) and by an `is:missing` search, no longer in its folder, a tag or All items ([The Library](README.md#the-library))
- **Fixed:** in the desktop app, items whose file was deleted were sometimes not under Missing, not counted there, or not found by `is:missing` (in a large library the count was never looked at again): which files are gone is now known for every list ([The Library](README.md#the-library))
- **Changed:** the setting *Remove missing items* is now **Forget deleted files**, said in plain words ([The Library](README.md#the-library))

### For developers

- `inScope` leaves out an item with `present === false` unless the scope is `missing` or the search asks for it (`sets.missing`); `countSide` counts it under Missing only. The desktop `query` and `counts` always get the missing files (`absentNow`, cached; only what changed is looked at again)

## 1.4.26 — A shorter command palette (2026-12-13)

- **Changed:** the command palette lists each action once (a bar's button is the command it runs, found by either name) and leaves out what is only for AI agents, macros and tests (listing items or canvases, a paste with a value, clearing the canvas) and a text field's own Copy, Cut, Paste, Undo and Select all ([Command palette](README.md#the-interface-settings-and-keys))

### For developers

- A command with `unlisted: true` is never offered in the palette and still runs by its id; a bar's button with `data-command` is merged into that command (`CommandRegistry.all`)

## 1.4.25 — Folder suggestions, and / for commands (2026-12-13)

- **Added:** every setting that names a library folder suggests the library's folders as you type, in the app's own list ([Settings](README.md#the-interface-settings-and-keys))
- **Changed:** `/` is the one key of the command palette, anywhere in the app but while typing in a field; `Ctrl+K` and `Ctrl+Shift+P` no longer open it (`Ctrl+K` stays a link in notes) ([Command palette](README.md#the-interface-settings-and-keys))

### Before you update

- The command palette opens with `/` only. A key you gave it in Settings > Shortcuts is kept

### For developers

- A text field with `data-suggest="<datalist id>"` shows that list's values in the shared dropdown (`ui/combobox.ts`); a settings text row takes `folders: true`. `find.slash` is gone: `find.palette`'s key is `/`

## 1.4.24 — Small text stays lines while zooming (2026-12-13)

- **Fixed:** zooming in from far out no longer shows small text as letters for a moment before it turns back into grey lines: a picture taken closer in is not laid over the view where its text would be lines now ([Limitations](README.md#limitations))

### For developers

- Each kept picture notes its smallest text drawn in letters (`lettersDrawn` in `draw-text.ts`, `letters` of a shot); shrunk past `GREEK_PX` it is laid last, as one with a thing drawn flat. `kept-picture.spec.ts` checks it mid-zoom

## 1.4.23 — One grey rectangle for a big drag (2026-12-13)

- **Fixed before release:** a big drag shows one grey rectangle, the box round all of it (gaps between sheets too), not one shape per sheet; what a sheet cuts off is still left out. **Grey drag from** can now be set as low as 1 (B62) ([Arranging and snapping](README.md#arranging-and-snapping))

## 1.4.22 — The grey drag shape shows only what is seen (2026-12-13)

- **Fixed before release:** the grey shape of a big drag leaves out what a sheet cuts off, so it is the shape of what is seen (B62) ([Arranging and snapping](README.md#arranging-and-snapping))
- **Changed:** a drag turns grey from 500 things selected (it was 2,000); **Grey drag from** in Settings > Drawing still sets it (B62) ([Arranging and snapping](README.md#arranging-and-snapping))

## 1.4.21 — A shorter grab of thousands (2026-12-13)

- **Changed:** grabbing thousands of things works out the exact box snapping needs only from those at the selection's edges (B62) ([Arranging and snapping](README.md#arranging-and-snapping))

## 1.4.20 — A grey shape for big drags (2026-12-13)

- **Added:** from 2,000 things selected, a drag or an `Alt`+drag shows one solid grey shape made of their boxes, and they are drawn once let go; **Grey drag from** in Settings > Drawing sets the number. Grabbing 4,000 texts went from half a second to about a seventh (B62) ([Arranging and snapping](README.md#arranging-and-snapping))

### For developers

- `DragSprite` takes `standInFrom` (the setting `drag.standInFrom`); `bench-drag.mjs` takes `ALT`, `STAND_IN` and `SCENE` (`words`: a new bench scene of short texts)

## 1.4.19 — Adjustment shapes pan smoothly (2026-12-13)

- **Fixed:** panning past an adjustment shape makes again only the strip that comes into view, not all under the shape: a pan frame over grain went from 121 to 15 ms, pixelate from 41 to 12, blur from 49 to 39 (B30) ([Adjust](README.md#adjust))

### For developers

- `drawBackdrop` takes the area being drawn; grain and pixel cells start from the shape's corner (`at` of `drawAdjusted`, `adjustInto`, `pixelateInto`), so a strip lines up with the rest. `bench-pan.mjs` puts adjustment shapes over its scene (`BENCH_ADJUST`, the *Bench pan* workflow's `adjust`)

## 1.4.18 — PhotoCraft on scaled screens (2026-12-13)

- **Fixed:** on a screen scaled above 100%, a brush stroke in PhotoCraft lands under the pointer and its interface is its usual size; it looks a little soft there (B7) ([PhotoCraft limitations](README.md#photocraft-1))

### For developers

- PhotoCraft's frame is told `devicePixelRatio` 1 (`src/artcraft/photocraft/frame.ts`); `photocraft.spec.ts` paints a stroke at 200% and finds it under the pointer

## 1.4.17 — Steadier tests (2026-12-13)

### For developers

- Flaky end-to-end tests (B8): the deep zoom check (`vectors.spec.ts`) and the Layers hover check (`frames.spec.ts`) poll the view at rest instead of reading the next frame, which Firefox could draw soft or before the pointer's leave; the others listed passed the last 25 runs

## 1.4.16 — The agent that asks, named (2026-12-13)

- **Changed:** an AI agent's request to do something risky names the agent that asks (**Claude Code wants to…**), as the request for your files does (B65) ([AI agents](README.md#ai-agents))

### For developers

- `setConfirmer`'s function also gets the agent's name (`RunContext.agent`)

## 1.4.15 — Copy a note's words only (2026-12-13)

- **Changed:** `Ctrl+A` then `Ctrl+C` in a note copies its words only, not its properties; **Copy with properties** (Settings > Notes, off at first) brings back the YAML at the top ([Working with Obsidian](README.md#working-with-obsidian))

## 1.4.14 — The Library redraws at once again (2026-12-13)

- **Fixed before release:** the Library's redraw a moment after a change (1.4.13) could come while words were typed in the details panel and take them away: it redraws at once again ([Privacy and hidden items](README.md#privacy-and-hidden-items))

## 1.4.13 — Hiding light on memory (2026-12-13)

- **Fixed:** hiding a big file reads a little at a time again: as fast as 1.4.5 (about 45 MB/s) and lower in memory than before it (under 1 GB at its peak for a 2 GB file) (B9) ([Privacy and hidden items](README.md#privacy-and-hidden-items))
- **Fixed before release:** the Library redrew at most a few times a second while items changed one after another (undone in 1.4.14)

## 1.4.12 — Fewer files looked at (2026-12-13)

- **Fixed:** in the desktop app, after each change to an item the app looked at every file of the library on disk again to find the missing ones; it now looks only at the files of the items that changed, so hiding, showing and organizing one item at a time in a large library is quicker (B27) ([Privacy and hidden items](README.md#privacy-and-hidden-items))

## 1.4.11 — Less memory hiding and showing (2026-12-13)

- **Fixed:** in the desktop app, hiding or showing items one at a time in a large library no longer reads every item's details again after each one: the app keeps them and reads only what changed, so memory stays lower and each step is quicker (B27) ([Privacy and hidden items](README.md#privacy-and-hidden-items))

### For developers

- `Library.changes(since, epoch)` in the desktop library: the entries changed since a number, so the page's `DesktopLibrary.entries` keeps a current copy instead of parsing the whole library on each read
- `scripts/stress-hidden.mjs`: `PROF=<prefix>` profiles the show and hide loops, `SHOWN` sets how many

## 1.4.10 — Notices clear of the player (2026-12-13)

- **Fixed before release:** in the Library's viewer a notice sat over the player bar (wider since Copy this frame) and took the presses meant for its buttons: notices now sit above it ([Video, audio and GIFs](README.md#video-audio-and-gifs))

## 1.4.9 — Grab measured (2026-12-13)

- **Fixed before release:** the drawing changes of 1.4.6 to 1.4.8 for grabbing thousands are undone: measured, they did not shorten the pause (it is the one drawing of what is moved, B62 stays open) ([Names on the canvas](README.md#pictures))

## 1.4.8 — Outlines of thousands (2026-12-13)

- **Fixed before release:** the outlines of thousands of selected things, drawn as one shape in 1.4.6, slowed every frame of a grab: they are drawn in batches of 200 (B62) ([Names on the canvas](README.md#pictures))

## 1.4.7 — Grabbing thousands, again (2026-12-13)

- **Fixed before release:** grabbing thousands of selected things paused for seconds in 1.4.6: a cut name is now measured once and remembered, and past 300 selected only sheets and pictures show their names (B62) ([Names on the canvas](README.md#pictures))
- **Fixed before release:** a library card keeps its file name for scripts and tests while its tooltip shows (`data-name`) ([Tooltips](README.md#the-interface-settings-and-keys))

## 1.4.6 — Grabbing thousands at once (2026-12-13)

- **Fixed before release:** tried for grabbing and letting go of thousands of selected things (undone in 1.4.9): their names are cut to fit once instead of clipped one by one, a name is checked only against the names near it, and their outlines are drawn as one stroke (B62) ([Rendering](README.md#rendering))

### For developers

- `scripts/bench-drag.mjs`: the pause at the grab and after the drop of many things, with real input and CPU profiles

## 1.4.5 — Hiding big files reads ahead (2026-12-13)

- **Changed:** hiding a big file reads its next part while the one before is encrypted and written, instead of one step after another (B9) ([Privacy and hidden items](README.md#privacy-and-hidden-items))

### For developers

- `Stress hidden` gives each step's longest freeze, and `half` hides only half the folders (a workspace half hidden, half not: B27)

## 1.4.4 — Gutters past corners (2026-12-13)

- **Changed:** a comic page's gutter, a slanted one too, can be dragged past a panel's corner: the panels on each side are cut again along it (one gains the corner, the other loses it) instead of stopping there; it still stops where a panel would vanish or run into another (B49) ([Comic pages](README.md#comic-pages))

## 1.4.3 — Agents change any item by its id (2026-12-13)

- **Added:** AI agents change any item by its id without selecting it: every command that works on what is selected also takes `ids`, and the person's selection stays as it was; a text made by an agent takes its colour from `fill` (B28) ([AI agents](README.md#ai-agents))
- **Changed:** an agent's edit that changed nothing says so, and a batch answers with how many items it made, changed or removed, their ids only while there are 20 or fewer (B28) ([AI agents](README.md#ai-agents))

### For developers

- The command registry gives every command of kind `selection` an `ids` option (`setTargeter` runs it on those items and puts the selection back); `tests/unit/commands.test.ts` covers it

## 1.4.2 — Stepping on sheets (2026-12-13)

- **Fixed:** `W` `A` `S` `D` on sheets: from a sheet they stepped onto the things on it (auto layout made this worse, packing them close), instead of to the next sheet. A step now stays at the level of what is selected, as a click does: sheet to sheet, or among the things on one sheet ([Stepping from object to object](README.md#stepping-from-object-to-object))

## 1.4.1 — Counts, frames, toggles and tooltips (2026-12-13)

- **Added:** the info bar shows how many objects are selected out of all on the canvas, as `3/120` (B48) ([The info bar](README.md#the-info-bar))
- **Added:** *Copy this frame* on the video and GIF player, on a canvas and in the Library's viewer: the frame shown goes on the clipboard as a picture (B47) ([Media](README.md#video-audio-and-gifs))
- **Changed:** in the Layers panel, a sheet's clip button and auto layout badge are in the accent while on and grey while off (B26) ([Layers](README.md#layers))
- **Changed:** tooltips are drawn by the app, always inside the window, so a long one by an edge is shown whole (B45) ([The interface](README.md#the-interface))

## 1.4.0 — A canvas that keeps up (2026-12-12)

The canvas is drawn from one picture of the view kept as you work, as FigCraft does, so panning, zooming, hovering and dragging stay smooth on big boards, thousands of things at once included. A Scale tool scales everything together, paste lands under the pointer, AI agents ask before they reach your files, and the folder you share with other devices opens much faster.

### Highlights

- **Smooth on big boards:** pan, zoom, hover and drag stay smooth on a full canvas; dragging or Alt-dragging thousands of things runs at full speed. ([Rendering](README.md#rendering))
- **Scale tool:** press `K` and drag a handle: everything selected grows or shrinks together, what is on its sheets too. The speech balloon moves to `Q`. ([Sheets](README.md#sheets))
- **Paste where you point:** what you cut or copy lands under the pointer, as big as it was, on the sheet that is there. ([Arranging and snapping](README.md#arranging-and-snapping))
- **AI agents ask first:** an agent asks once before it reads or uses your files, and no longer asks each time it deletes something you can undo. ([AI agents](README.md#ai-agents))
- **A faster shared folder:** folders open at once, pictures a device already has are not sent again, in the app and the canvast tools; the sharing log can be turned off. ([Sharing on the local network](README.md#sharing-on-the-local-network))
- **Text kept as typed:** spaces, tabs, blank lines and task lists stay in texts and balloons. ([Text](README.md#text))


## 1.3.133 — The manual and its pictures brought up to date (2026-12-12)

- **Fixed:** right after a picture was placed, the Actions bar did not offer *Edit in PhotoCraft* for it until something else was selected ([PhotoCraft](README.md#photocraft))
- **Docs:** the README's pictures and the animation taken again from the app as it is; several AI agents at once, the Scale tool on the rail, what is dragged and the info bar's memory said as they are now

## 1.3.132 — A faster folder for file managers (2026-12-12)

- **Docs:** a vector network can have a fill for each region (a click in a region, then Fill); the limit saying it could not is taken out
- **Improved:** The folder for file managers, in the app and in the canvast tools: folders open at once (their list is read again behind them), pictures a device has already are not sent again, large lists go compressed, files go straight from the disk, and a device's connection stays open between steps ([Sharing on the local network](README.md#sharing-on-the-local-network))

## 1.3.131 — Sharing without a log (2026-12-12)

- **Added:** *Settings > Sharing > Keep log* can be **Off**: what happens is not written down, and what was is deleted ([Sharing on your network](README.md#sharing-on-the-local-network))

## 1.3.130 — A canvas takes a deleted one's name (2026-12-12)

- **Fixed:** With two canvases of one name on a board, deleting the first stopped changes from being written to the workspace folder (*… .cvst is already there*); they were kept in the app. It mends itself at the next start ([Your workspace and data](README.md#your-workspace-and-data))

## 1.3.129 — Thousands of things drag smoothly (2026-12-12)

- **Fixed:** Dragging or Alt-dragging thousands of things was a frame a second: where each was, its outline and its name were worked out again at every step. They are drawn once and slid along. Of more than 300 dragged at once, what lies above some of them is shown under them until they are let go ([Arranging and snapping](README.md#arranging-and-snapping))
- **Fixed:** A selection box or a lasso picked things by the part a sheet cuts off; only what shows of them counts ([Sheets](README.md#sheets))
- **Fixed:** Saving thousands of changed things no longer stops the app for a moment, and waits until a drag is let go ([Your workspace and data](README.md#your-workspace-and-data))

## 1.3.128 — Drags and Alt-drags begin and move smoothly (2026-12-11)

- **Fixed:** Alt-dragging many things was slow: each step tried every corner and side of them against everything in view. Of more than 20 things moved at once, the box of them all lines up with others, not each one's corners ([Arranging and snapping](README.md#arranging-and-snapping))
- **Fixed:** A drag of things with many words no longer pauses as it begins: their picture is drawn while the pointer rests on them ([The endless canvas](README.md#the-endless-canvas))
- **Fixed:** *Start from scratch* could leave the settings behind ([Your workspace and data](README.md#your-workspace-and-data))

### For developers

- An Alt-drag's copies share their originals' data (`copyInPlace`), and no text of them is made and read back.

## 1.3.127 — Moved things leave no ghost; Alt on a side resizes (2026-12-11)

- **Fixed:** After things were dragged, a fast zoom showed them, blocky, where they had been, until another canvas was opened ([The endless canvas](README.md#the-endless-canvas))
- **Changed:** `Alt`-dragging a selected thing's side resizes it wherever along the side you press: one that missed the square in its middle made a copy ([Keyboard and pointer reference](README.md#keyboard-and-pointer-reference))

## 1.3.126 — AI agents ask before using your files (2026-12-11)

- **Added:** An AI agent asks before it reaches your files: their names, what is in them, or putting one on a canvas. It asks once, and your answer holds until it disconnects ([AI agents](README.md#ai-agents))

## 1.3.125 — AI agents delete without asking each time (2026-12-11)

- **Changed:** An AI agent deleting things from a canvas no longer asks you each time (`Ctrl+Z` brings them back). *Delete everywhere*, deleting canvases, boards and Library items, hidden items and writing files still ask ([AI agents](README.md#ai-agents))

## 1.3.124 — Scale tool (2026-12-11)

- **Added:** The Scale tool (`K`): drag a handle and everything selected grows or shrinks together: what is on a sheet, sheets on it, words, outlines and corners. `K` again, `V` or `Esc` ends it; its field takes a percentage ([Sheets](README.md#sheets))
- **Changed:** The Speech balloon's key is `Q` ([Speech balloons](README.md#speech-balloons))

## 1.3.123 — Scale contents reaches every sheet inside (2026-12-11)

- **Fixed:** *Scale contents* of a sheet with other sheets on it: its button, and the sheet's ratio, size and auto layout, did nothing, and what is on the inner sheets kept its size. It works on several sheets at once too ([Sheets](README.md#sheets))

## 1.3.122 — Things called what they are (2026-12-11)

- **Fixed:** the canvas search called a sheet, a shape, a speech balloon, a video or a note a stroke or a picture, and found every shape for *stroke*; a sheet without a name was a rectangle in the list `Ctrl` shows. Each is called what it is, with its icon ([Search on the canvas](README.md#search-on-the-canvas))

## 1.3.121 — Paste where you point, as big as it is (2026-12-11)

- **Changed:** what is pasted is as big as it is, whatever the zoom it was copied at: it came out at about the size it had on the screen, rounded up or down ([Arranging and snapping](README.md#arranging-and-snapping))
- **Fixed:** what was cut from a sheet and pasted elsewhere stayed on that sheet, which cut it off, or moved it into its auto layout: it goes on the sheet under the pointer, or on none ([Arranging and snapping](README.md#arranging-and-snapping))
- **Fixed:** a sheet with things past its edge was pasted off the pointer, and a paste across very deep zooms came out at another size and place ([Arranging and snapping](README.md#arranging-and-snapping))

## 1.3.120 — Hidden names safe when the list is lost (2026-12-11)

- **Fixed:** with *Lock hidden names* on and the workspace's `.canvast/hidden.json` lost, the hidden items stayed without their names, tags and notes: they come back from an encrypted copy of it this device keeps ([What the desktop app keeps on this computer](README.md#what-the-desktop-app-keeps-on-this-computer))

## 1.3.119 — The agent's pointer goes away (2026-12-11)

- **Fixed:** an AI agent's pointer on a button stayed there for good: it goes a few seconds after what it did ([AI agents](README.md#ai-agents))

## 1.3.118 — The size of the words just selected (2026-12-11)

- **Fixed:** a size typed right after words were selected could go to the words selected a moment before ([Text](README.md#text))

## 1.3.117 — Hidden names locked from the start (2026-12-11)

- **Changed:** *Lock hidden names* is on unless you turn it off, and says in plain words what it does ([What the desktop app keeps on this computer](README.md#what-the-desktop-app-keeps-on-this-computer))
- **Fixed:** with *Lock hidden names* on, a folder hidden while the hidden items were locked could lose its name ([What the desktop app keeps on this computer](README.md#what-the-desktop-app-keeps-on-this-computer))

## 1.3.116 — Hidden names stay out of the log (2026-12-11)

- **Fixed:** a hidden item opened through the shared folder had its name in the sharing log, as plain text: the log says only that a hidden item was opened ([Sharing](README.md#sharing-on-the-local-network))

## 1.3.115 — The sharing log cleans itself (2026-12-11)

- **Added:** *Keep log* in Settings > Sharing: the sharing log is kept until canvast closes, or for 1, 7 or 30 days ([Sharing](README.md#sharing-on-the-local-network))
- **Changed:** the sharing log is deleted when canvast closes, unless a number of days is chosen; what was kept from before goes at the first start ([Sharing](README.md#sharing-on-the-local-network))

## 1.3.114 — Several AI agents at once (2026-12-11)

- **Added:** several AI agents can use canvast at once: the second one's tools failed, the place canvast connects to being taken ([AI agents](README.md#ai-agents))

## 1.3.113 — No freeze when a drag begins or ends (2026-12-11)

- **Changed:** the view without what is dragged, and with it again once let go, is drawn over a few frames instead of in one ([Rendering](README.md#rendering))

## 1.3.112 — Long texts and drags stay smooth (2026-12-11)

- **Changed:** what is dragged is drawn once, as a picture of its own laid where it is at each step, instead of again on every step: a sheet of long texts dragged at 10 frames a second ([Rendering](README.md#rendering))
- **Fixed:** a long text with an outline, or in a font drawn from its outlines, took a second to draw each time; a strip or a band of the view drew all the letters of every text that reached it ([Rendering](README.md#rendering))
- **Fixed before release:** what is round the view was drawn again and again while something was dragged ([Rendering](README.md#rendering))

## 1.3.109 — Sheets in a selection box and a drag (2026-12-11)

- **Changed:** a selection box or lasso takes a sheet whole when all of it is inside, or nothing is on it; of one it only reaches, what it touches on it, unless another sheet comes whole. A group with a sheet in it comes whole ([Arranging and snapping](README.md#arranging-and-snapping))
- **Fixed:** one thing of a group dragged over a sheet went onto it and stayed in the group too: it goes onto a sheet with its whole group ([Layers](README.md#layers))

## 1.3.108 — Typing in a balloon (2026-12-11)

- **Fixed:** words typed in a speech balloon or a shape stood on a white box when it had no plain colour, so white ones could not be seen: the shape itself shows behind them, and words of nearly its own colour get a shade while typed ([Text](README.md#text))
- **Fixed:** a text with a gradient could not be seen while typed ([Text](README.md#text))

## 1.3.107 — Shift+Enter in texts (2026-12-11)

- **Fixed:** a line started with `Shift+Enter` in a text or a speech balloon was joined to the one before ([Text](README.md#text))

## 1.3.106 — Blank lines in texts (2026-12-11)

- **Fixed:** blank lines in a text or a speech balloon were lost, and words pasted on the canvas ran their lines together ([Text](README.md#text))

## 1.3.105 — Spaces and tabs in texts (2026-12-11)

- **Added:** `Tab` in a text or a balloon's words types a tab ([Text](README.md#text))
- **Fixed:** spaces and tabs typed in a text or a speech balloon were lost: several spaces became one, and those at the start of a line went ([Text](README.md#text))

## 1.3.104 — A press right after a pan (2026-12-11)

- **Fixed:** a press on the selection right after a pan or zoom, in the gap between its things, drew a selection box and let go of it: it moves it ([Layers](README.md#layers))
- **Fixed before release:** a group with no sheet or picture in it wrote its name on the canvas now and then ([Layers](README.md#layers))

## 1.3.103 — Layers: zoom to a row, rename the next (2026-12-11)

- **Added:** in Layers, a double-click on a row's icon zooms to it, and Tab while renaming goes on to the next row's name ([Layers](README.md#layers))
- **Changed:** Escape in a group lets go of everything at once; a boolean group is still left first ([Layers](README.md#layers))

## 1.3.102 — Balloons snap by their sides (2026-12-11)

- **Fixed:** a speech balloon lined up by the small steps of its curve, as if they were corners: it lines up by its sides ([Comics and storyboards](README.md#comics-and-storyboards))

## 1.3.101 — No seams, no reloading pictures (2026-12-11)

- **Fixed before release:** a faint line crossed see-through things where two bands of the kept picture meet ([Rendering](README.md#rendering))

## 1.3.100 — Groups, sheets and layers as design tools have them (2026-12-11)

- **Changed:** a sheet in a group is taken with it: a click on it, or on what is on it, selects the group; a double-click goes in, to the sheet, then to what is on it ([Layers](README.md#layers))
- **Changed:** grouping puts the group where its topmost thing is, all of it together in the stacking order and on one sheet; Ungroup takes a sheet with no group away from under what is on it ([Layers](README.md#layers))
- **Changed:** in Layers, what is inside a selected row is tinted lighter than the row, a dragged row of the selection carries all of it, a drag held over a closed row opens it, Alt on an arrow opens all that is in it, and a press under the rows selects nothing ([Layers](README.md#layers))
- **Changed:** a group selected whole shows its own name on the canvas, not its sheets'; a thing in a group shows none until it is selected ([Layers](README.md#layers))
- **Fixed before release:** a picture's outline outside its edge was cut where the view was drawn again ([Rendering](README.md#rendering))

## 1.3.99 — Sheets group whole; outlines right on scaled screens (2026-12-11)

- **Fixed:** grouping sheets put what is on them in a group on the first one, in Layers: the sheets are in the group, and what is on each stays on it, ungrouping too ([Layers](README.md#layers))
- **Fixed before release:** on a screen scaled other than 100%, the outlines, handles and names lay in the wrong place ([Rendering](README.md#rendering))
- **Fixed before release:** a jump of hundreds of zoom levels could leave the view stuck; the info bar said 0 in view ([Rendering](README.md#rendering))

## 1.3.98 — A sheet with no fill as a pattern (2026-12-11)

- **Fixed:** a sheet with no fill could not be chosen as the objects of a fill, only the things on it: a click inside it where nothing is, or on its name, takes it with what is on it ([Fill and outline](README.md#fill-and-outline))

## 1.3.97 — The fill of a sheet can be given back (2026-12-11)

- **Fixed:** a sheet with things on it whose fill was taken away had no Fill button left to give it one, nor had several shapes with no fill: it stays, and a sheet's changes the sheet alone, not what is on it ([Sheets](README.md#sheets))

## 1.3.96 — A pattern of a sheet follows what is on it (2026-12-11)

- **Fixed:** with a pattern made of canvas objects in view, dragging or resizing a picture it is made of, or the sheet it is on, showed nothing until it was let go: the moved picture was drawn into the pattern without its size, and every frame failed ([Fill and outline](README.md#fill-and-outline))
- **Fixed:** a shape filled with a sheet (an objects fill) did not change while a thing on that sheet was dragged, nor once it was let go, added or deleted: it follows anything on the sheet, and on the sheets in it, at each step ([Fill and outline](README.md#fill-and-outline))

## 1.3.95 — The view never stuck or bare (2026-12-11)

- **Fixed before release:** a fast zoom into another level of the canvas could leave the view cut and stuck: a kept picture's place went past any number, and every frame after failed ([Rendering](README.md#rendering))
- **Fixed before release:** a hidden picture could show in a bookmark's picture: nothing kept is laid again once everything is to be drawn anew ([Rendering](README.md#rendering))
- **Fixed before release:** a board nudged, by a click that moved a hair, threw away every kept picture and drew the whole canvas in one frame, and a zoom just after showed bare paper: only what changed is drawn again ([Rendering](README.md#rendering))
- **Changed:** while something is dragged, resized, written or coloured, only its area is drawn again, not all of the view on each frame; a drag of thousands no longer looks each one up in a list ([Rendering](README.md#rendering))
- **Changed:** all of the canvas is kept as one picture, so a zoom out of any length lands on a picture; pictures let go are used again rather than made anew at each stop of a zoom; the bands take less of each frame while the graphics card is behind ([Rendering](README.md#rendering))

### For developers

- The tile cache is gone (`src/render/tile-cache.ts`, `tileStats`); `setTileCache` is `setKeptPicture`, and `pictureSettled` says the view is drawn sharp (the E2E harness's `frame()` waits for it). `tests/e2e/kept-picture.spec.ts` replaces `tiles.spec.ts`: the same picture as drawn directly after every kind of change, and every kind of thing with random zooms, clicks and nudges. The pan and zoom standard no longer counts tiles.

## 1.3.94 — Missing items leave the library for good (2026-12-11)

- **Fixed:** files changed outside the app, then deleted from the library as missing: each said its file “could not be moved to the trash yet”, again at every change, and never went. They go, and when files really cannot be moved one notice says how many, once ([Deleting and Trash](README.md#deleting-and-trash))
- **Fixed:** many files changed outside the app at once, with the app closed before it had taken them all: the rest were left without their files, missing for good. They are taken a few at a time, each lot whole ([Changes made outside the app](README.md#changes-made-outside-the-app))
- **Fixed:** a file only changed outside the app, still in its place, showed as missing, and deleting the item put the changed file in the trash: only an item whose file is gone is missing ([Changes made outside the app](README.md#changes-made-outside-the-app))
- **Fixed:** the Missing category said none while folders and the search showed items as missing ([Deleting and Trash](README.md#deleting-and-trash))

## 1.3.93 — Turned sheets scale with their contents; several SVG pictures to shapes (2026-12-11)

- **Fixed:** a turned sheet resized with Scale contents moved what is on it out of place and left turned shapes their size: everything grows along the sheet's own sides, shapes turned on the sheet too (B61) ([Sheets](README.md#sheets))
- **Changed:** Make vector copy works on several SVG pictures selected at once, each turned into shapes in its place, in one undo step (B60) ([Pictures](README.md#pictures))

## 1.3.92 — Long fast zoom outs land on a picture; no freeze very deep (2026-12-11)

- **Changed:** while the view rests, what is round it is drawn twelve levels out too, so a flick of a dozen levels out lands on a picture rather than bare paper; while part of the view is bare, its preview gets a still view's time a frame, so it fills about three times sooner ([Rendering](README.md#rendering))
- **Fixed:** off the canvas's centre and about 10^12 levels deep, a further zoom made the position of the canvas's centre a number too big to hold: every frame failed and the picture froze ([Rendering](README.md#rendering))

### For developers

- A unit test (`tests/unit/coarse.test.ts`) checks the paper's origin 10^12 levels down, off centre and zoomed on.

## 1.3.91 — Thousands selected stay smooth; the sharp picture comes three times sooner (2026-12-11)

- **Fixed:** with thousands of things selected (a selection box dragged by accident), moving the pointer fell to about 20 frames a second: the names over the items, the colours of the selection and the selection's outlines are worked out again only when the selection, the canvas or the view change ([The interface](README.md#the-interface))
- **Changed:** once the view rests, the sharp picture is drawn with up to 24 ms a frame, as FigCraft's: on a canvas of fifteen thousand things it comes in about 0.3 s after a zoom instead of about a second ([Rendering](README.md#rendering))
- **Changed:** what is round the view is drawn up to eight levels out while it rests, so a long fast zoom out shows it at once; pictures that cannot show in the window, or lie under one that fills it, are not laid ([Rendering](README.md#rendering))
- **Fixed:** the chips by a selected video or sound stack past its player again once its file has loaded and its bar has grown ([The interface](README.md#the-interface))

## 1.3.90 — No floating bar over another (2026-12-11)

- **Fixed:** with a video or a sound scrolled up till only its foot shows, the chips by the selection stood over its player and hid it: they stack past it, as they do past the bars on the edges ([The interface](README.md#the-interface))

### For developers

- `floatingProblems` (tests/e2e/harness.ts) fails when a floating bar (the chips, the Actions bar, a player, the format bar) is over another; the volume test of the players checks it with the player at the window's top.

## 1.3.89 — The view filled round a zoom out (2026-12-11)

- **Fixed before release:** after a zoom out the view stayed cut round the old picture: the frame that should come once the view rests was timed from the first move, not the last, and came while the view still moved; and once one picture of what is round the view was done nothing asked for the next. Both are drawn now, so a zoom out shows them at once ([Rendering](README.md#rendering))
- **Fixed before release:** a preview being drawn was dropped once the zoom stopped, so a full canvas showed the cut view until the sharp picture came: it is finished first while nothing kept reaches the whole view ([Rendering](README.md#rendering))
- **Fixed before release:** a picture drawn deep inside something large (a glow) showed it as a flat box once shrunk: such a picture is laid only where nothing else reaches ([Rendering](README.md#rendering))

## 1.3.88 — Pictures of one canvas never shown in another (2026-12-11)

- **Fixed before release:** after opening another canvas, a zoom could show pictures of the last one (stars of one canvas over the boards of another): its pictures are dropped on a change of canvas, and on a change that redraws everything ([Rendering](README.md#rendering))
- **Fixed before release:** a zoom into another frame of the canvas laid the pictures kept a zoom step off, a box of the wrong picture in the middle of the view: they are placed from the view as it is now ([Rendering](README.md#rendering))
- **Fixed before release:** a picture drawn deep inside something large (a glow, a background) showed it as a flat box once shrunk by a zoom out: a preview or a near surround is laid over it there ([Rendering](README.md#rendering))
- **Fixed before release:** a fast wheel zoom out left a ring bare after each notch: the preview reaches a notch and a half ahead, across frames of the canvas too, and so does what is drawn round the view ([Rendering](README.md#rendering))

## 1.3.87 — No glow, no bare edges while zooming (2026-12-11)

- **Fixed before release:** while zooming, the soft pictures under the sharp one showed through round its things, a glow round pictures and words: each picture is laid only where the sharper ones do not reach ([Rendering](README.md#rendering))
- **Fixed before release:** a fast zoom out left bare edges round the view: the preview is drawn as far out as the zoom will be once it is done, and the pictures kept are carried on when the view moves into another frame of the canvas ([Rendering](README.md#rendering))
- **Fixed before release:** previews came slowly and pans just after a rest dropped frames: a preview shows the view only (what is round it comes from the surround), none is drawn while a kept picture is as sharp, and what is round the view is drawn only while it rests ([Rendering](README.md#rendering))

## 1.3.86 — What is round the view, ready for a zoom out (2026-12-11)

- **Changed:** while the view rests, what is round it is drawn two and four levels out, in frames with time to spare, and shown at once under the rest when a zoom out begins, as FigCraft's surround ([Rendering](README.md#rendering))
- **Fixed before release:** a change while the sharp picture was being drawn (a panel, a save, a picture loading) began it again, so with something changing often it never came: the picture is finished and the changed areas drawn after ([Rendering](README.md#rendering))
- **Fixed before release:** a change of the canvas's resolution (adaptive quality) drew the whole view at once: the picture is shown scaled meanwhile, as for a zoom ([Rendering](README.md#rendering))

## 1.3.85 — Live previews while zooming; effects in the kept picture (2026-12-10)

- **Changed:** while a zoom moves, quick soft previews of the view and round it are drawn a few times a second, as FigCraft's: a zoom out shows what is round the view, a zoom in a fresh picture instead of the last one blown up ([Rendering](README.md#rendering))
- **Fixed before release:** a view with a blur, a shadow or a sheet's adjustments was drawn whole on every frame (a few frames a second): such effects are drawn in the kept picture, its bands reaching as far as they spread ([Rendering](README.md#rendering))
- **Fixed before release:** taking a thing off a sheet with auto layout left the others where they were and where they moved to: the sheets a change leaves and joins are drawn again whole ([Rendering](README.md#rendering))
- **Fixed before release:** zoomed far out on a full canvas, a crowded band held frames up: its things are drawn over as many frames as they need ([Rendering](README.md#rendering))

## 1.3.84 — The sharp picture always shows after a zoom (2026-12-10)

- **Fixed before release:** after a zoom the view could stay soft, or show only part of the canvas (cut or empty boards), until the next move: the sharp picture was finished after the frame had been laid down, and no further frame came ([Rendering](README.md#rendering))
- **Fixed before release:** zoomed in on a full canvas, the sharp picture took seconds: it is drawn in at most eight bands, as each band draws again every big thing it crosses ([Rendering](README.md#rendering))

### For developers

- `#debug` `shownVsDirect` compares the canvas as it is on the screen (it no longer draws the frame first, which hid a stale one); `retainedStats()` also gives `drops`, `waits` and the pictures' `zooms`

## 1.3.83 — Smooth pan and zoom on a full canvas (2026-12-10)

- **Changed:** the canvas is drawn from one kept picture of the view instead of many small tiles: a pan draws only the strip it uncovers, an edit only where it changed, and a zoom shows the picture scaled until it holds still, then sharpens in a few frames without stopping ([Rendering](README.md#rendering))
- **Changed:** the view no longer slows for a moment after it stops moving ([Rendering](README.md#rendering))

### For developers

- `src/render/retained.ts` (as FigCraft's `retained.rs` and its browser `Steps`); `#debug` `retainedStats()`; the tile cache tells the kept picture what it drops (`onDrop`). `tests/e2e/tiles.spec.ts`, the pan budget's tile counts and the benches still describe the tile cache: to be moved to the kept picture

## 1.3.82 — No hitch when a pan starts or ends (2026-12-10)

- **Changed:** starting or ending a pan, a drag or any gesture on a full canvas no longer stops the view for a moment: a command is found by its id in the part of the app that gives it, not by listing every command ([How it works](README.md#how-it-works))

## 1.3.81 — Smooth pointer and small words when zoomed out (2026-12-10)

- **Changed:** moving the pointer over a full canvas, with or without a selection, no longer slows the view: what is under it is looked up only where it is, and each text is laid out once ([Rendering](README.md#rendering))
- **Changed:** zoomed out, words too small to read are drawn as one faint bar per line and tiny plain shapes as their colour, so a full canvas draws faster; exports and screenshots stay exact ([Rendering](README.md#rendering))

### For developers

- `drawObjects(…, lod)` and `drawText(…, lod)`: the canvas view's approximate drawing; `FrameIndex` query takes an area; unit test `tests/unit/lod.test.ts`

## 1.3.80 — Hover and selection over a kept picture (2026-12-10)

- **Changed:** hovering, selecting and the handles no longer draw the canvas's things again: they are drawn over a kept picture of them, so they stay smooth on a full canvas ([Rendering](README.md#rendering))

## 1.3.79 — A picture check for the speed work (2026-12-10)

### For developers

- `#debug`: `shownVsDirect(limit)` compares the frame shown with the same frame drawn directly (16 × 16 blocks, and how sharp it is), for the speed tests

## 1.3.78 — Checks run again (2026-12-10)

### For developers

- `package.json`: `check:titles`, `bench:zoom-pan` and `bench:profile` are back (left out when 1.3.76 was put together), so CI's checks run

## 1.3.76 — The fixes of 1.3.1 to 1.3.71 on main (2026-12-10)

- **Changed:** every fix and feature of 1.3.1 to 1.3.71 that is not about drawing speed (text, snapping and the magnet, moving, the bars, the Library, the `#debug` panel) is on main; the drawing speed work of those versions is left out and starts again from here ([The endless canvas](README.md#the-endless-canvas))

## 1.3.71 — Grid patterns catch corners again (2026-12-10)

- **Fixed before release:** a shape's corner no longer landed on a crossing of a Grid pattern's lines (since the same-level snapping rule): what is inside a group still gives its level and upright lines, though not its corners ([Arranging and snapping](README.md#arranging-and-snapping))

## 1.3.70 — Drawing snaps again (2026-12-10)

- **Fixed before release:** drawing a new shape or sheet snapped to nothing (since the same-level snapping rule): with nothing moving yet, every thing's edges and corners count again ([Arranging and snapping](README.md#arranging-and-snapping))

### For developers

- The `#debug` readout is no longer an edge bar for `edgeBarsIn`: grown with the Technical info (1.3.55), it pushed the Actions bar and the text format bar away in every test
- Two tests that are not about snapping (`sheets.spec.ts` Alt-drag copy, `frames.spec.ts` Ctrl+click move) turn the magnet off: a line held within twice the reach pulled their drags 10 px

## 1.3.67 — The turn handle stays out of the way (2026-12-10)

- **Fixed:** with a selection near the top of the window, its round turn handle was pushed down into the middle of it, where a press meant to move it turned it instead; it now goes below the selection when there is no room above ([The interface, settings and keys](README.md#the-interface-settings-and-keys))

### For developers

- `rotateHandleAt`: below the box's bottom side when the top one is under `TOP_SAFE`; found by the snapping audit test's Shift case (its press landed on the handle)

## 1.3.66 — Shift-drag moves a page (2026-12-10)

- **Fixed before release:** a Shift-drag that began on something on a selected sheet (or in the gaps of a selection) added that thing to the selection instead of moving the selection straight; a Shift-click still adds

## 1.3.65 — Shift moves in a straight line (2026-12-10)

- **Added:** holding `Shift` while moving keeps the move straight, only across or only up and down (whichever way the pointer went further), whether the magnet is on or off ([Arranging and snapping](README.md#arranging-and-snapping))

### For developers

- `updateMove(at, free, straight)`: the axis Shift holds still gets no move and no guide; the snapping audit test has a Shift case with the magnet off

## 1.3.64 — Ctrl moves without snapping (2026-12-10)

- **Added:** holding `Ctrl` (`Cmd` on a Mac) while moving turns snapping off until it is let go, as it already did while resizing and drawing ([Arranging and snapping](README.md#arranging-and-snapping))

### For developers

- `updateMove(at, free)`: the move's pointer events pass `ctrlKey || metaKey`; the snapping audit test has a Ctrl-held case

## 1.3.63 — Snapping by what is seen (2026-12-10)

- **Fixed:** a sheet whose words or pictures run past its cut edge snapped by the hidden part (its middle and far side were off by the overflow), and a masked picture snapped by the whole picture rather than the masked part. Both now snap by what is seen, as the selection box shows ([Arranging and snapping](README.md#arranging-and-snapping))

### For developers

- `snapContext`: a moving object cut by a moving sheet or mask (`po.clip`) adds neither to the box nor to the corner points; a group's box as a target leaves out members cut by another member
- New test in `editing.spec.ts`: every kind (a shape, a clipped sheet with overflow, a cropped and a masked picture, a turned shape, text, a thick outline, a group) is dragged 3 px off a bar's bottom and 4 px off its middle with the grid snap on, and must land exactly by its seen box

## 1.3.62 — Pages line up with pages (2026-12-10)

- **Fixed:** a page dragged beside another snapped to whichever of the hundreds of texts and icons on it was a pixel nearer, not to the page's edge, so pages never lined up. As in design tools, only what stands at the same level is a target again: things on the canvas snap to things on the canvas, things on a sheet to the others on it and to the sheet; a group counts by its box. Measured: a page aimed 3 to 6 px off another's top now lands on it exactly, with the grid snap on ([Arranging and snapping](README.md#arranging-and-snapping))

### For developers

- 1.3.60's same-level filter in `snapContext` is back: 1.3.61 reverted it because, alone, it did not help while the grid still won; with 1.3.61's rule both are needed (a mid-drag dump showed the page's middle caught on a text line 0.94 px away while the page top was 3 px away)

## 1.3.61 — Edges snap before the grid (2026-12-10)

- **Fixed:** with *Snap to grid* on (the default), a moved or resized thing never lined up with another's edge or middle: the grid's lines are a few pixels apart, so one was always nearer and won. Another object's line within reach now always wins over the grid ([Arranging and snapping](README.md#arranging-and-snapping))
- **Fixed before release:** snapping again uses things on other sheets and inside groups too (1.3.60 left them out, which was not the cause)

### For developers

- `nearerOf` and the move's box lines (`src/interaction/tools.ts`) take an object's line over the grid's whenever one is in reach; 1.3.60's same-level filter is reverted

## 1.3.60 — Pages snap to pages (2026-12-10)

- **Fixed:** a page (a sheet) dragged near another caught the middle of some line of text or icon on it, of the thousand around, rather than its edge, so it never lined up. Snapping now uses only what stands at the same level, as design tools do: things on the canvas snap to things on the canvas, things on a sheet to the others on it and to the sheet; a group counts by its box ([Arranging and snapping](README.md#arranging-and-snapping))

### For developers

- `snapContext` (`src/interaction/tools.ts`): targets share a parent with what moves (or are its sheet); grouped things count only through their group's box unless the group moves too

## 1.3.59 — Snaps that hold (2026-12-10)

- **Changed:** snapping while moving is firmer: a side or middle that has caught another's line stays caught until the pointer pulls about twice the snap distance away, instead of letting go at the next pixel; the snap distance is 8 px by default (was 6) ([Arranging and snapping](README.md#arranging-and-snapping))

### For developers

- `bestSnap` takes the gesture's last snap (`held`, `SnapContext.heldX/heldY`) and keeps it within twice the reach; `SNAP_PX` and `snap.reachPx` default 8

## 1.3.56 — Test build starts again (2026-12-10)

- **Fixed before release:** the test build (`#debug`) did not start in 1.3.55: its panel asked for the info bar's numbers before they existed

## 1.3.55 — Full debug panel (2026-12-10)

- **Changed:** the floating panel of the test build (`#debug`) shows everything the Technical info bar shows, under the camera's own numbers

### For developers

- `hud.ts`: the `#debug` panel adds `fpsText()` and `diagText()`, refreshed with the info bar (every 250 ms)

## 1.3.42 — A lighter drop (2026-12-09)

- **Fixed before release:** letting go of a drag of hundreds of things, and any change with many things selected, worked out the whole export of the selection several times to know whether Export can be offered, and looked through the whole page for the bar's buttons; both now happen once, when something changed ([Rendering](README.md#rendering))

## 1.3.37 — Test fix (2026-12-09)

### For developers

- `viewMoving()` in the debug hook; the blur-over-tiles spec compares two pictures taken at rest (the hover outline is hidden while the view moves); the words-size spec checks the words are selected before it uses the field

## 1.3.36 — Test fix (2026-12-09)

### For developers

- the words-size spec waits for the text editor to take the focus before selecting words; a typecheck fix in the Actions bar

## 1.3.35 — Actions bar placed right after a move (2026-12-09)

- **Fixed before release:** the Actions bar set to follow the selection came back from a move at the wrong place (over a video instead of under its player): it was measured before it was laid out ([Moving around](README.md#moving-around))

## 1.3.34 — Fixes from the test run (2026-12-09)

- **Fixed before release:** a name being typed in a panel (renaming a bookmark) was lost when the view came to rest after a move: the view's rest drew every panel again; now only the bars by the selection hear of it ([Bookmarks and tours](README.md#bookmarks-and-tours))
- **Fixed before release:** the Actions bar docked at the bottom no longer hides while the view moves; it steps aside only when it follows the selection ([Moving around](README.md#moving-around))
- **Fixed before release:** pressing Bigger twice on selected words gives 156.25% again, not a rounded 156.3% ([Text](README.md#text))

### For developers

- the Actions bar specs wait for the bar to come back after a pan; the deep shape spec reads the background before the shape fills the view (its corner was an overlay's pixel)

## 1.3.33 — Offline check fix (2026-12-09)

### For developers

- `check:offline` accepts the bare `www.` link of notes whatever name the minifier gives its variable (`_` and `$` too): the 1.3.32 build failed it, and so every CI and Tests job

## 1.3.31 — Same gaps and padding, live word size (2026-12-09)

- **Added:** **Same gaps** and **Same padding** switches in the auto layout Spacing options keep a pair equal: changing one changes both ([Auto layout](README.md#auto-layout))
- **Fixed:** dragging the size field of selected words while editing a text changed the words only on release; they now change as you drag, and pressing a size again no longer wraps the words in another span ([Text](README.md#text))

## 1.3.29 — A clean picture while the view moves (2026-12-09)

- **Changed:** while the view pans or zooms, the object names, the selection's outlines and handles, and the Actions bar and chips by the selection step aside, as the hover outline already did; they come back as soon as it rests, and nothing is worked out for them on those frames ([Moving around](README.md#moving-around))

### For developers

- `npm run bench:zoom-pan -- [app.AppImage]`: the zoom and pan test on the brand guidelines workspace in `docs/brand/`, in a throwaway workspace: every way to zoom (wheel, deep, flicks, pinch, keys, buttons, with everything selected) both in-then-out and out-then-in, every way to pan (middle drag, fast, Space, Hand, Shift+wheel) at five zooms (fit, in, 30 levels deep, out, 20 levels out), and trips; `PROF=` profiles each phase, `PHASES=` picks some; `scripts/bench-vectors.mjs` takes `WORKSPACE=` and `CANVAS=`
- `npm run bench:profile -- <file>` reads its CPU profiles and traces (`scripts/bench-profile.mjs`)
- the test's frame timer starts after it reads the canvas to aim, so its own stall is no longer counted

## 1.3.28 — Scrubbing follows the pointer (2026-12-09)

- **Changed:** a dragged number is where the pointer is at once, a step every few pixels: it no longer counts behind the pointer while held or after the release ([Numbers](README.md#the-interface-settings-and-keys))
- **Fixed:** a scrub from a size with decimals (81.69) moves in whole steps (82, 83 …)
- **Fixed before release:** the format bar's size field no longer flicks back to the old size while it is dragged, closing the text keeps the size just dragged, the field reads the selected words' size after a change, and it stops at what words can have (10% to 1000% of the text's size)

## 1.3.27 — Settings kept over a reload (2026-12-09)

- **Fixed:** a setting changed just before a reload could come back as before in Chromium when the app is opened as a file: the settings' copy is now taken back before anything is drawn (B59) ([Your workspace and data](README.md#your-workspace-and-data))

## 1.3.26 — What is selected, in the info bar (2026-12-09)

- **Added:** the info bar says how many objects are selected ("3 selected"), in every mode, Simple (the default) too ([The info bar](README.md#the-info-bar))
- **Docs:** the info bar's Simple mode shows no position; the README said it did

## 1.3.25 — Ctrl+B on selected texts (2026-12-09)

- **Added:** `Ctrl+B`, `Ctrl+I` and `Ctrl+U` work on selected texts, one or many, not only while typing: every word on, or off when all have it, in one undo step ([Text](README.md#text))
- **Fixed before release:** Font options > Basics' Decoration and List style did nothing on a selected text (only while typing)
- **Fixed before release:** an auto layout's gap less than 0 in a row, column or wrap now stops at the smallest item, as in the other layouts
- **Changed:** PhotoCraft stays at 0.23.1: its 0.24.3 web build stops at start in a browser ("time not implemented on this platform"); the checker's support for its new layout is kept
- **Fixed:** Start from scratch could bring the device settings back at the restart, when their copy was being written as it began ([Your workspace and data](README.md#your-workspace-and-data))

### For developers

- Tests updated for the shorter names, the counting scrub, the card's edge and the chips' "near" place; unit tests for the MCP list-changed notice, seven #s and `listed(…, "none")`

## 1.3.24 — Options that do nothing are greyed out (2026-12-09)

- **Changed:** options that cannot do anything in the case at hand are greyed out, their tooltip saying why: Justify with an auto width; an outline's Position, Corners, Line, Ends and arrows with no line (width 0) and its Ends on a closed solid line; a text's Card space and rounding with no card; Fixed quality while Adaptive quality is on; Longest trip while every trip takes the same time ([The interface, settings and keys](README.md#the-interface-settings-and-keys))

### For developers

- Settings rows take `offWhen` (`src/ui/settings-view.ts`); the rule is in CLAUDE.md

## 1.3.23 — Short names (2026-12-09)

- **Changed:** every name that has a description beside it (commands, menu rows, settings, buttons) is three words at most, the description saying the rest: 199 names made shorter, e.g. *Fit the selection in view* is *Fit selection*, *Rename notes on save* is *Rename on save*, *Text along a path* is *Text on path* ([The interface, settings and keys](README.md#the-interface-settings-and-keys))

### For developers

- `npm run check:titles` (`scripts/check-titles.mjs`, in build, release and CI) fails on a name over three words beside a description, objects and the files' own command helpers alike; the rule is in CLAUDE.md. Command ids are unchanged

## 1.3.22 — PhotoCraft 0.24.3 (2026-12-09)

- **Changed:** PhotoCraft inside canvast is its 0.24.3 release (was 0.23.1): its new Selection Brush and Adjustment Brush tools and menu items come with it; *Share JPG* is left out, as its frame has no system share sheet ([PhotoCraft](README.md#integration))

### For developers

- `photocraft:check` reads its preferences from `crates/engine-core` (moved in 0.24); the packager leaves out whole-line comments that name an address; `check:offline` knows crate source links in its NOTICE

## 1.3.21 — Trim space (2026-12-09)

- **Added:** **Trim space** in Font options > Basics: a text's box hugs its letters, from the capitals' top to the last baseline and from the first letter's ink, with no space to take away by hand; it is aligned, snapped and laid out by its letters ([Text](README.md#text))

### For developers

- `TextObject.trim`, `text.setStyle` `trim`; `trimmed` in `src/text/layout.ts`

## 1.3.20 — The text editor follows the text (2026-12-09)

- **Fixed:** while a text was typed its outline and its gradient were not shown; they are drawn as on the canvas (a gradient on a card shows its first colour while typed) ([Text](README.md#text))
- **Fixed:** the editor used numbers of its own for headings, list indents and markers, the gap between list items, task boxes and an empty box's height; it takes the canvas layout's, so typing shows the words where they will be drawn ([Text](README.md#text))

### For developers

- `MARK_AT`, `TASK_BOX` exported from `src/text/layout.ts`; the editor's CSS reads every layout number from variables set on the box

## 1.3.19 — No sideways scrollbar in lists (2026-12-09)

- **Fixed:** the font list (and any dropdown list) could show a sideways scrollbar; lists scroll up and down only, long names end with … ([Fonts](README.md#text))

## 1.3.18 — Steady scrubbing (2026-12-09)

- **Fixed:** scrubbing a number in a chip's popover moved the chips and the popover away from the pointer at once; they stay in place until the press is let go ([Numbers](README.md#the-interface-settings-and-keys))
- **Fixed:** a fast drag on a number skipped values; every scrub (popovers, the colour picker, dialogs, the Properties bar's own fields) counts through each step, then saves once (Shift still jumps in round steps) ([Numbers](README.md#the-interface-settings-and-keys))

### For developers

- `stepper` and `scrubbing()` in `src/colour-picker/scrub.ts`; scrub tests poll until the count lands

## 1.3.17 — Corner cursors (2026-12-09)

- **Fixed:** a corner of a long, low selection (a line of text) showed a sideways resize cursor; a corner's cursor now follows the box's diagonal ([Arranging and snapping](README.md#arranging-and-snapping))
- **Fixed:** just above or below the edge of a thin selection said Rotate and turned it; turning starts only beyond a corner ([Arranging and snapping](README.md#arranging-and-snapping))

## 1.3.16 — Text with a small line height (2026-12-09)

- **Fixed:** a text with a line height smaller than its letters could not be clicked on the parts of its letters above or below its lines, and those parts could disappear when zoomed far in ([Text](README.md#text))
- **Fixed:** editing a text moved its words: the editor used a fixed line height, not the text's own ([Text](README.md#text))

### For developers

- `TextLayout.ink`: how far the letters reach past their lines, in em; `textInk` and the line culling of `draw-text.ts` include it

## 1.3.15 — Font options in two tabs (2026-12-09)

- **Changed:** Font options has two tabs, as in a design tool: **Basics** (Decoration, Letter case, List style, Paragraph space, First line in, Most lines) and **Details** (Position, kerning, the font's features, axes), with a fixed height that scrolls; case, paragraph space, first line and line limit moved there from the Paragraph and box options ([Text](README.md#text))
- **Added:** Decoration and List style for all the words of a text at once, also while it is typed ([Text](README.md#text))
- **Changed:** "Text sits" (top, middle, bottom) is greyed out until the text has a set height, the only case where it does something ([Text](README.md#text))
- **Fixed:** a First line in below 0 (a hanging indent) typed in the options was dropped ([Text](README.md#text))

### For developers

- `text.setStyle` takes `decoration` (none, underline, strike) and `list` (none, bullet, number); `decorated`, `listed`, `decorationOf`, `listOf` in `src/text/markdown.ts`

## 1.3.14 — Chips while you type (2026-12-09)

- **Fixed before release:** typing in a text opened with a double-click hid the Properties chips (Text, Text outline, Paragraph); they now stand at the top while you type, and act on the selected words ([Text](README.md#text))

## 1.3.13 — Number fields you can drag (2026-12-09)

- **Fixed before release:** the selected text's size field in the text format bar could not be typed in or dragged; it now takes both, and the size is set once, on release ([Text](README.md#text))
- **Fixed:** dragging a number field with a long range (a text size up to 2000, Export's padding) jumped by tens; it now moves by 1 at most per step, and Shift moves ten times faster instead of snapping to steps of a hundred ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **Fixed:** the number in "Save actions as a macro" and in PhotoCraft's size dialog can be dragged, as every other number field ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **Changed:** the text format bar's Size menu says Bigger, Smaller and Reset size ([Text](README.md#text))

### For developers

- `scrubNumbers`: a `step="any"` field moves by a hundredth of its range, at most 1; Shift snaps to round steps only for a range of 1000 or less
- Tests: the card colour is read a quarter down its left edge, clear of the side handle

## 1.3.12 — Fixes for the branch's tests (2026-12-09)

- **Fixed before release:** Task list on a whole selected text in Firefox took the list away instead of making it a task list ([Text](README.md#text))
- **Fixed before release:** in `#debug`, the developer panel is back where tests and hands do not press (y 180 to 284); the readout stays under it, beside the rail

### For developers

- Tests: the card colour is read inside the card's padding (the text's frame is its lines now); the corner-resize snap of a text accepts its side landing on a line, as the side step does

## 1.3.11 — Chips that act on the selected words (2026-12-09)

- **Added:** while a text is typed with words selected, the Properties chips' colour, size and font act on those words alone, as in a design tool, and show their colour and size; the other options stay the whole text's ([Text](README.md#text))

### For developers

- New backlog item B59: a setting changed just before a reload can be lost in Chromium from a file.

## 1.3.10 — A readable tool list for AI agents (2026-12-09)

- **Added:** while canvast is connected, an AI agent's tool list has one tool per group of commands (Library, Text, Canvas…), each marked read-only or destructive from its commands, beside the three general ones; the list is sent again when canvast connects ([API and file formats](README.md#api-and-file-formats))

### For developers

- `groupTools` in `scripts/tools/agent-bridge.mjs`; the bridge says `tools.listChanged` and sends `notifications/tools/list_changed` when the app connects.

## 1.3.9 — Remove missing items (2026-12-08)

- **Added:** the Library's Missing view has **Remove missing items**: items whose file left the workspace folder leave the library, those a canvas uses stay; Settings > Library > Remove missing items (off by default) does it after each look through the folder. A file moved inside `library/` is still found again by its content ([Deleting and Trash](README.md#deleting-and-trash))

## 1.3.8 — The copy cursor (2026-12-08)

- **Added:** holding `Alt` over the selection, and dragging a copy made with `Alt`, shows the system's copy cursor (+), as design tools do ([Arranging and snapping](README.md#arranging-and-snapping))

## 1.3.7 — A text's box is its lines (2026-12-08)

- **Changed:** a text is selected, snapped, aligned and laid out by its lines only, as a design tool's text box, without the margin of a quarter of its size that was round them; a side handle no longer moves the text by that margin ([Text](README.md#text))

### For developers

- `frameBounds` (model) is the box an object is placed by: a text's lines, every other kind's `localBounds`; `worldBounds` uses it, and `frameBox` gives it on screen (selection, hover, hit test and snapping). Drawing, culling, tiles and export keep the ink box (`localBounds`).

## 1.3.6 — Task lists and six headings in texts (2026-12-08)

- **Added:** a text can hold task lists, lines with a box to tick (written `- [ ]` and `- [x]`, as in notes); a press on a box in the text being typed ticks it, and the list menu has **Task list** and **No list** ([Text](README.md#text))
- **Added:** headings 4, 5 and 6 in texts, kept as such instead of being turned into heading 3 ([Text](README.md#text))
- **Fixed:** a list's number or dot takes the colour of its line's first word, instead of staying in the text's own colour beside words of another colour ([Text](README.md#text))

### For developers

- `Block.check` marks a task item; a decoration is drawn from `decoRects` (one bar for a line, a frame and its square for a box), shared by drawing, deep zoom and outlines. `text.format` takes `task`, `tick` and `nolist`.

## 1.3.5 — Words of any size, cards of any colour (2026-12-08)

- **Added:** the format bar has a size field for the selected words, in px at this zoom (typed or dragged), and its size menu has **Reset the size of the selected text**, back to the text's own size ([Text](README.md#text))
- **Added:** a text's card can be a colour of your own, from the colour picker beside the box options, as well as the six ready ones ([Text](README.md#text))

### For developers

- `text.format` takes `format: "size"` with `px`, and `resetSize`; a run's size is set relative to the spans round it, to a tenth of a percent.

## 1.3.4 — Font options in order (2026-12-08)

- **Changed:** Font options lists a font's features in order (letters, numbers, stylistic sets, character variants) with each feature's tag, and superscript and subscript are one choice, Position (normal, X², X₂), so both can no longer be on at once ([Text](README.md#text))

## 1.3.3 — Fonts shown in your words (2026-12-08)

- **Changed:** the font lists show each font in the words of the text (the selected ones, else all, cut to 12 letters) with the font's name after them; the file name shows on hover, the list is wider (never past the window), and the sample and the name each end with … rather than push the other out ([Text](README.md#text))

### For developers

- `combobox.ts`: an option with `data-font` is a font row (`.combo-sample` from the select's `data-sample`, the name as its hint, the file as `data-title`, found by both); `fontSample` in `font-choice.ts`; the toolbar's actions gain `selectedTextWords`.

## 1.3.2 — Thumbnail size from the keys (2026-12-08)

- **Added:** in the Library, `Ctrl` + the wheel over the items, `Ctrl+=` and `Ctrl+-` make the thumbnails larger or smaller, in the grid and in the list ([The gallery](README.md#the-gallery))

## 1.3.1 — Less than nothing where it makes sense (2026-12-08)

- **Changed:** an auto layout's gap can be less than 0: the items overlap, at most wholly, and the sheet is never smaller than its largest item ([Auto layout](README.md#auto-layout))
- **Changed:** a shadow's spread can be less than 0: a drop shadow shrinks, an inner shadow is drawn in from further out ([Adjust](README.md#adjust))
- **Changed:** a texture's space across and down can be less than 0 (to −50 %): the tiles overlap
- **Changed:** a text's first-line indent can be less than 0: a hanging indent, the lines after the first further in ([Text](README.md#text))

### For developers

- `#debug`: the developer panel sits level with the tool rail's top and the debug readout under it, beside the rail; the readout takes no pointer, so neither covers the rail nor each other.
- `auto-layout.ts` `gapsOf` stops a negative gap at the smallest item; `isSheetLayout` takes any finite gap (padding stays 0 or more); `shapedColumns` guards a cell and gap of 0 or less. Unit test in `auto-layout.test.ts`.

## 1.3.0 — Large drawings that zoom smoothly, nothing lost deep in a zoom (2026-12-08)

Large vector drawings and many copies of them pan and zoom smoothly, and duplicating one no longer freezes the app. Every kind of item stays visible when zoomed into deeply, inside an auto layout or a clipping mask too, and dashed outlines hold still.

### Highlights

- **Large drawings zoom smoothly:** a drawing of tens of thousands of curves, and copies of it, pans and zooms without stalls, hovered or selected. ([Rendering](README.md#rendering))
- **Duplicating without a freeze:** copying or moving a big drawing keeps the app responsive, and every step can be undone. ([The endless canvas](README.md#the-endless-canvas))
- **Nothing vanishes deep in a zoom:** items in an auto layout, on a clipping sheet or in a clipping mask stay drawn hundreds of levels in. ([Rendering](README.md#rendering))
- **Dashes hold still:** dashed and dotted outlines keep their place while you zoom into them. ([Rendering](README.md#rendering))
- **A clean view while it moves:** the hover outline waits until the view rests, and the Dots pattern pans without lag. ([The endless canvas](README.md#the-endless-canvas))
- **Commands by number:** agents and scripts can move, size and adjust items by their numbers. ([Commands](README.md#commands))

## 1.2.26 — A clean view while it moves (2026-12-08)

- **Changed:** the outline of what is under the pointer hides while the view pans or zooms, and shows again once it rests (150 ms), so the picture moves without it ([The endless canvas](README.md#the-endless-canvas))

## 1.2.25 — Nothing vanishes deep in a zoom (2026-12-08)

- **Fixed:** zoomed in far (about 40 levels or more), everything inside an auto layout or on a clipping sheet vanished, and so did a picture in a clipping mask; the sheet or mask shape could no longer be placed and cut all of it away. It is now sorted by where the view is: wholly inside, it cuts nothing; outside, it hides what it holds; on its edge, it is cut exactly (B58) ([Rendering](README.md#rendering))
- **Fixed:** zooming into a dashed or dotted outline, its dashes slid along the line as the view moved: the outline was cut at the view's edge and the pattern began again from the cut. Dashes are now placed by the true length along the whole outline (B58) ([Rendering](README.md#rendering))
- **Added:** `item.move` and `item.size` place and size items by number, `item.create` takes an outline's `width` and `dash`, and `picture.setAdjust` sets adjustments by number, for agents and scripts ([Commands](README.md#commands))
- **Fixed before release:** `picture.setAdjust` refuses adjustments the document does not accept (an unknown name, a number out of range), instead of taking them

### For developers

- `scene-view.ts`: `projectCutter` sorts a clipping sheet or mask member with `classifyCoarse` (cover, miss, exact) when it cannot be projected; `withMasks` drops a masked item whose members all miss (not inverted).
- `path.ts`: `flatten(..., arcs)` keeps the true length of cut-away pieces (`FlatPath.arc`, `arcEnd`, `cubicLength`); `draw-objects.ts` draws dashes with `addDashes` from it.
- `scripts/bench-vanish.mjs` (every kind of item, zoomed into fast and deep) and `scripts/bench-vectors.mjs` (large drawings), sharing `scripts/lib/bench-app.mjs`. `sheets.spec.ts` checks a shape on a sheet 48 levels in; `commands.spec.ts` checks `item.move`, `item.size` and the outline options; `path.test.ts` checks the cut-away lengths.

## 1.2.24 — A sharp edge when zooming out (2026-12-08)

- **Fixed before release:** zooming out of a heavy view, the band round the shrunk picture was drawn at a quarter of the resolution (since 1.2.22), a fifth of its pixels unlike the exact picture; it is drawn at full resolution again, at no measured cost (8 copies of a 426-path drawing: a fast zoom 61 fps, worst frame 33 ms) (B55) ([Rendering](README.md#rendering))

## 1.2.23 — The same view, the same pixels (2026-12-08)

- **Fixed before release:** since 1.2.13 a path could be drawn from outlines kept from another zoom, so the same view came out a few pixels different depending on what was zoomed to before: a fill made of copies of objects did not end as it was shown while its source was resized, and "Vary each copy" with nothing varied was not exactly the plain fill. A zoom now always uses its own octave's outlines (B55) ([Rendering](README.md#rendering))

### For developers

- `stepFlats` uses exactly `2^floor(log2 s)` (three octaves kept per shape); the 4× window and the finer reuse are gone. Unit tests follow.

## 1.2.22 — Smooth zoom on large drawings (2026-12-08)

- **Fixed:** with many copies of a large vector drawing, a zoom still had frames of a tenth of a second or more: a new tile set was started on every notch and thrown away by the next, each frame of a set filling in found every object again and drew the zoom-out edge again, and a set weighed from a few empty tiles made the view count as light and be drawn directly. Now no tile is built while the zoom moves (the last picture is shown scaled; exact once it rests), a set keeps what its view holds and its edge while it stands still, a set three levels out is prepared at rest, and a view is weighed once. Measured with 8 copies of a 426-path drawing: a steady zoom 36 → 58 fps, a fast zoom (16× in a tenth of a second) 60 fps, panning 56–60 fps; the *Powers of two* canvas 59–64 fps as before (B55) ([Rendering](README.md#rendering))
- **Fixed:** a heavy view's processor-drawn tiles went to the graphics card again on every frame; each is copied to the card once (B55) ([Rendering](README.md#rendering))

### For developers

- `tile-cache.ts`: no set is started while `!stable` (`preview(..., inLevels)`: `PREVIEW_IN_LEVELS` 2, `BACK_IN_LEVELS` 3 on a light view, `PREVIEW_MAX_LEVELS` on a heavy one, else drawn directly); `Generation.list`/`listKey` keep a set's query while it stands; `Generation.weighed`; `AHEAD_LEVELS` `[-1, -3, 1]`; the edge is kept while the view and the canvas hold still (`edgeKey`, `edits`); heavy tiles drawn on a `scratch` canvas and copied to a card canvas; `TileFrame.edgeMs`.
- `tiles.spec.ts`: "zooming far from the tile set builds nothing while it moves, and renders exactly once it rests" replaces the one-level rule.

## 1.2.21 — Large drawings drawn by the processor (2026-12-08)

- **Fixed:** a canvas with many copies of a large vector drawing zoomed and panned in jerks: its tiles sent every filled curve to the graphics card, which held each frame up while the page sat idle. On such a view tiles, the zoom-out edge and frames drawn directly are drawn by the processor and the card only copies them; lighter views stay on the card. With 8 copies of a 426-path drawing, a pan's longest frame went from 0.35 s to under 0.2 s, and a fast zoom runs at about 48 fps; the *Powers of two* canvas is as fast as before (B55) ([Rendering](README.md#rendering))
- **Fixed:** copies of a drawing, and a path moved, each flattened their curves again. They share one set of outlines per zoom level, a few levels are kept, zooming out reuses a finer level, and new outlines are made a few milliseconds a frame without ever drawing a tile with a path missing (B55, B57) ([Rendering](README.md#rendering))
- **Fixed before release:** while trying this, shapes could vanish during a zoom and come back later (the prebuilt next level kept a list of paths made before all were ready); a zoom in no longer enlarges the last picture more than one level, so it stays sharp ([Rendering](README.md#rendering))

### For developers

- `tile-cache.ts`: `heavy` (weight past `DENSE_OBJECTS`) picks software tiles (`willReadFrequently`, pooled apart); `PREVIEW_MAX_LEVELS`/`BACK_MAX_LEVELS` 8 out, `PREVIEW_IN_LEVELS` 1 and `BACK_IN_LEVELS` 3 in; `directMs` counts towards dense again; the curve-point rules (`VECTOR_RATIO`, `VECTOR_TILES`) are removed; `DrawBorder` gets its context lazily (`edge`); `TileFrame.holes` counts empty tiles shown with nothing under them; an ahead set keeps its query only when whole (`flatPending`).
- `projection.ts`: `stepFlats` shares outlines by a hash of the points, keeps three levels, reuses a level up to `FINER_KEPT` (4) times finer zooming out, and returns null past a `flatBudget(ms, fn)`; `cellFramer` places a query's cells from one exact origin per level.
- `dyadic.ts`: `bitLength` counts mantissas below 2^53 without a string.

## 1.2.20 — Drawing back to 1.2.17 (2026-12-08)

- **Fixed before release:** a canvas of large drawings zoomed slower in 1.2.18 and 1.2.19 than in 1.2.17, even with the graphics card's drawing off. The canvas draws exactly as in 1.2.17 again: the first try at drawing paths with the graphics card, and the outlines shared between copies with a time limit per frame that came with it, are taken out (B55, B56) ([Rendering](README.md#rendering))

### For developers

- `src/render/gl-paths.ts`, the debug hook's `gpuPaths`, `stepFlats`' content key, levels and frame budget, and their tests are removed (rendering files as at 1.2.17).

## 1.2.19 — Graphics card drawing off again (2026-12-08)

- **Fixed before release:** the graphics card's drawing of filled paths (1.2.18) made a large drawing in many sheets far slower (about 1 fps on a real machine): each run of paths was copied into the canvas, tile by tile, and each copy waited for the card. It is off; the canvas draws with Canvas 2D as in 1.2.17, and keeps what 1.2.18 shares between copies (B56) ([Rendering](README.md#rendering))

## 1.2.18 — Filled paths on the graphics card (2026-12-08)

- **Changed:** filled vector paths with a plain colour are drawn by the graphics card (WebGL 2) where it is there: a path goes to the card once per zoom level, and each frame only says where it goes, so zooming a large drawing (text made of outlines, an imported illustration) costs about the same however many curves it has, and copies share one set. What else is on the canvas, the sheets' cuts and exports are drawn as before (B56) ([Rendering](README.md#rendering))
- **Fixed:** copies of a large drawing each flattened their curves again, and a path moved flattened its own again; a zoom flattened every curve in one frame. Copies and moved paths share their outlines, a few zoom levels are kept, and a frame spends at most a few milliseconds on new ones, drawing from the nearest level until the rest are made (B55, B57) ([Rendering](README.md#rendering))

### For developers

- `src/render/gl-paths.ts`: stencil-then-cover fills (fans from each outline's first point; nonzero with wrapping increments, even-odd by inverting), 4× multisampling, meshes per outline set (least recently drawn given back past 256 MiB), runs composited with `drawImage` over their box only; `glDrawable`, `glReady`, `withoutGl` (exports), `setGlPaths`. `scene-renderer.ts` gathers runs by paint order and sheet cut. Debug hook `gpuPaths(set?)`.
- `stepFlats` is keyed by the shape's points (hash, then compared), keeps three levels and takes a frame budget (`startFlatFrame` / `endFlatFrame`, `FLAT_FRAME_MS` 6); a path drawn from another level is `step.coarse`, which marks its tile pending.
- New test: GPU and Canvas 2D drawings of the same filled scene compared pixel by pixel (`vectors.spec.ts`, B56).

## 1.2.17 — Canvas files saved off the page (2026-12-08)

- **Fixed:** in the desktop app, a canvas of large drawings held still for up to a second about 2 seconds after each edit, while its file in the workspace folder was made. The file is now made by a background worker, the same bytes as before; where no worker can start, it is made on the page as before (B57) ([Your workspace and data](README.md#your-workspace-and-data))

### For developers

- `src/storage/canvas-json.ts` holds `canvasJson` (moved out of `archive.ts`, with nothing of the page in it); `canvas-file-worker.ts` reads IndexedDB and builds a canvas file in a worker (`virtual:canvas-file-worker`, built like the model worker); `canvas-file-job.ts` starts it and falls back to the page.

## 1.2.16 — Undo history kept count of (2026-12-08)

- **Fixed before release:** since 1.2.15, every edit walked the whole undo history again to see what it holds, a twentieth of the time while editing a canvas of large drawings. The history keeps its total as steps come and go (B57) ([Limitations](README.md#limitations))

## 1.2.15 — Moving a big copy without a freeze, undo kept (2026-12-08)

- **Fixed:** duplicating a large vector drawing with Alt+drag (or moving a big selection) froze the app for about 15 seconds: snapping tested every moving point against every point nearby, and a copy lies right on its original. A move now tests at most a thousand of its points, spread over the whole selection, beside its box (B57) ([Drawing and vector editing](README.md#drawing-and-vector-editing))
- **Fixed:** after a few duplicates of a large drawing, Ctrl+Z could undo only the last one: the undo history counted the drawing's points again for every step, when a move or a copy shares them, and let the older steps go. Points that steps share now count once (B57) ([Limitations](README.md#limitations))

### For developers

- `snap-points.ts`: `MAX_SNAP_SOURCES` (1000) moving corners or sides per move, by an even stride; `near` walks the cells without making a set. `DocumentStore.historyBytes` counts each point array once over the whole history.

## 1.2.14 — Many simple shapes stay on tiles (2026-12-08)

- **Fixed before release:** since the finer flattening of 1.2.13, a canvas of many simple shapes (as *Powers of two*) could be taken for a large vector drawing, drawn directly while zooming and its tiles thrown away at every rest. A view counts as curve points only past four times its object count (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

## 1.2.13 — Fewer re-flattenings, picking without screen points (2026-12-08)

- **Fixed:** zooming a large vector drawing still flattened every curve again about every notch (a quarter of a zoom level), a fifth of each frame on the owner's machine. Drawn under a scale since 1.2.12, a path's outlines now last while the zoom stays within half and twice the level they were made for, at half the tolerance. Picking (the pointer's outline, a click) tests such a path in its own units instead of working out its points on screen (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

### For developers

- `stepFlats` keeps a path's outlines from half to twice their level (flattened at whole levels, `FLAT_TOLERANCE_PX / 2`); `hit-test.ts`'s `pickSpace` tests a `step` path in step units (distances times `k`).

## 1.2.12 — A large drawing zooms by scaling its shapes (2026-12-08)

- **Fixed:** zooming a large vector drawing spent most of each frame placing every point of every curve on screen again (measured on a real machine: half of each frame, plus the clean-up of the arrays made for it). A path in plain colours is now drawn from one shape made for each zoom step, under that step's scale: a frame moves no point (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

### For developers

- `ProjectedObject.step` (flattened outlines of the zoom step, and `k`, `ox`, `oy`): `StepProjected` works out `path` and `q` only when read; `drawPath` draws a step's cached `Path2D` under `transform(k, 0, 0, k, ox, oy)` for solid fills and outlines without dashes, arrows or an inside/outside outline.

## 1.2.11 — A large vector drawing zooms drawn directly (2026-12-08)

- **Fixed:** zooming a large vector drawing still stalled for seconds: its tiles cost the graphics card far more than the time the app measured for them (each tile draws again every outline crossing it), so a new set was built at almost every notch. A view made mostly of curve points is now drawn directly while it zooms, and its tiles are built two a frame once it rests (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

### For developers

- `TileCache`: a view whose weight is more than twice its object count (`lastFullCount`) and over `DENSE_OBJECTS` is drawn directly while its zoom changes, and built `VECTOR_TILES` (2) tiles a frame; `buildTiles` takes `maxTiles`.

## 1.2.10 — Zooming with many things selected (2026-12-08)

- **Fixed:** zooming or panning with many things selected dropped to a few frames a second: after every frame the Actions bar worked out again which of its tools apply (the export area, boolean groups, the selection's name) over everything selected. A frame that only moved the view now just places the bar again (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

### For developers

- `mountContextBar`'s `update(full)`: after each frame `update(false)`, worked out again only when the document's revision, the editor's changes or its tool state differ. `bench-pan.mjs` adds wheel runs hovered and with everything selected (outside the standard), and the `Pan and zoom` workflow a `readable` input; the B55 test logs its slowest wheel notches.

## 1.2.9 — Zooming a large drawing, hovered or not (2026-12-08)

- **Fixed:** zooming a large vector drawing with the wheel still stalled: one slow frame read as the zoom having stopped, so a whole set of tiles was built, which made the next frame slow too. Notches are now judged by the time between frames, and a set that costs more than the view drawn directly is built a few tiles a frame while the view is drawn directly (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))
- **Fixed:** zooming with the pointer over a group inside a frame (as on *Powers of two*) dropped to a few frames a second: each of its members was outlined and worked out again on every frame. It is outlined by its box, as a group in the world already was (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

### For developers

- `TileCache.draw` wraps `drawSet` to note when a frame ends (`endAt`); `EditorState.hoverBox` carries the members' frame. `tiles.spec`'s zoom beyond the set accepts a frame drawn directly; `desktop.spec`'s Quit click allows the app to close before the click returns.

## 1.2.8 — A large drawing zooms without stalls (2026-12-08)

- **Fixed:** zooming a large vector drawing with the wheel stalled for up to two seconds every few notches: each zoom level built a whole new set of tiles, which cost far more than drawing the view once. While a zoom runs, a view that costs less drawn directly than a set is drawn directly; the tiles are built when it rests (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

### For developers

- The B55 test of `vectors.spec` pastes its drawing in 40 clipped groups and logs a real wheel run (a notch every 16 ms): frames per second, frame times and the tile counters.

## 1.2.7 — Zooming with something selected (2026-12-08)

- **Fixed:** zooming with anything selected dropped to a few frames a second on a busy canvas: every frame worked out every object in view, to find a comic page the selection might be on. Only that page is worked out now, and only when one is selected; an AI agent's outline likewise works out only what it marks (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

## 1.2.6 — A pan works out only the new tiles' part of the view (2026-12-07)

- **Fixed:** each time a pan uncovered a strip of the canvas, every curve in view was worked out again to draw that strip, so a large drawing dropped frames all through a pan. Only what reaches the new tiles is worked out now (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

### For developers

- `QueryVisible` takes `within` (a `ScreenRect`), passed by `buildTiles` from the tiles it builds; `projectEntry`'s point filter became that rectangle (objects with `adjust` are always kept). The B55 test scans the middle of the view for its hover and logs its frame times before it.

## 1.2.5 — A path's box worked out once (2026-12-07)

- **Fixed:** panning and zooming a large vector drawing worked out the box of every path in view again on every frame (nearly half of each frame); each path's box is now kept with it (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

## 1.2.4 — Tiles draw only the letters inside them (2026-12-07)

- **Fixed:** a large vector drawing still dropped frames while panning and zooming: each tile of the view drew every letter of every line of outlined text that crossed it, so a set of tiles cost many times the view drawn once. A tile now draws only the outlines inside it (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

### For developers

- `pathFor` (`src/render/draw-objects.ts`) keeps the outlines whose box meets what the context draws (from its transform and size). The `Tests` workflow's `readable` input builds the snapshot unminified (`CANVAST_NO_MINIFY`, `build.mjs --readable`: names kept, comments out), and the B55 test of `vectors.spec` logs its pan and zoom frame times and a CPU profile.

## 1.2.3 — No lag while hovering a large drawing (2026-12-07)

- **Fixed:** zooming or panning a large vector drawing was very slow, worst with the pointer over it: the names, the selection and the pointer's outline each worked out every curve in view again on every frame. Now each works out only what it draws; a group under the pointer (an imported SVG is one) is outlined by its box, as design tools do, and a sheet by its own outline, not each thing on it (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

### For developers

- `visibleObjects` takes `only` (ids) and `at` (a point: what may lie under it); `labelCandidates` in `item-label.ts`; `EditorState.hoverBox` and `drawRevealBox`; `hoverIds()` in `#debug`.

## 1.2.2 — Large vector drawings pan and zoom smoothly (2026-12-07)

- **Fixed:** a large drawing made into vectors (an SVG of tens of thousands of curves, such as text made of outlines) lagged while panning and zooming: every curve was worked out again on each frame of a zoom and for each tile a pan uncovered, and drawn again whole for each tile it crossed. Its curves are now worked out once per zoom step and only moved while panning, each path is drawn from one shape shared by its tiles, and such a drawing counts as a heavy view, so a zoom uses the tiles already drawn (B55) ([Drawing and vector editing](README.md#drawing-and-vector-editing))

### For developers

- `stepFlats` (`src/render/projection.ts`): a path's outlines flattened whole once per quarter zoom step (to a finer tolerance), reused by the fast projection and scaled within the step; paths larger than 8192 px on screen, vector networks and width profiles keep the per-view flattening. `sharedPath` (`src/render/draw-objects.ts`): one `Path2D` per projected fill or outline for every tile. The tile cache weighs a view by its objects and every 256 vertices (`weightOf`); `tileStats().weight` in `#debug`. A unit test checks the tolerance after scaling; `vectors.spec` pastes 30,000 curves, checks the view counts as dense and logs its frame times with and without tiles.

## 1.2.1 — The Dots pattern without lag (2026-12-07)

- **Fixed:** the canvas's Dots pattern lagged while panning and zooming, much more than the grid: each of its thousands of dots was drawn as a round shape every frame; one dot is now drawn once and copied, so it pans as the grid does (B54) ([The info bar](README.md#the-info-bar))

### For developers

- `drawDots` in `src/render/canvas2d-renderer.ts`: a dot drawn once per colour, size and pixel ratio, copied along a row, the row copied down the view.

## 1.2.0 — Sheets like frames, fonts to search, canvast with no window (2026-12-07)

Sheets are picked and adjusted as frames are in design tools, the font lists can be searched and tried with the list open, and the canvast tools run the app with no window for scripts and AI agents. Settings survive a reload, and the Library and the canvas scroll and pan without stalls on slower computers.

### Highlights

- **Sheets like frames:** the pointer outlines what a click picks, a sheet in a sheet is picked first and a double click goes in, a picture that covers its sheet gives the sheet to the first click, and the Sheets menu fills, fits or stretches a picture to its sheet. ([Sheets](README.md#sheets))
- **A sheet's adjustments on all of it:** its inner shadow, blur and colours are made on the sheet and everything on it, on the canvas and in an SVG. ([Adjust](README.md#adjust))
- **Fonts to search:** the font lists search by name, show each font in its own letters, stay open while you try fonts, and show a new font at once. ([Fonts](README.md#fonts))
- **canvast with no window:** the canvast tools list and run commands, export the canvas as a picture, and give an AI agent canvast on a workspace with no window. ([canvast with no window](README.md#canvast-with-no-window))
- **Smoother on slower computers:** the Library's thumbnails in view are made at once and its list scrolls without repainting, and panning over many objects no longer stalls. ([The Library](README.md#the-library))
- **Settings kept:** a setting changed just before a reload stays as it was set. ([The endless canvas](README.md#the-endless-canvas))

## 1.1.41 — An open folder stays open (2026-12-07)

- **Fixed:** in the Library's folder list, coming back to an open folder from another closed it; a click on a folder closes it only when it is the one shown already, as in a file manager ([Folders and tags](README.md#folders-and-tags))

## 1.1.40 — Escape closes a note's picture first (2026-12-07)

- **Fixed:** in a note open on a canvas, Escape on a picture shown full size closed the note instead of the picture; the picture closes first, then the note on the next Escape ([Pictures, links and files in a note](README.md#pictures-links-and-files-in-a-note))

## 1.1.39 — Escape closes the shadow colour (2026-12-06)

- **Fixed before release:** Escape did not close the drop or inner shadow's colour picker opened from the Adjust panel; it closes it now, as every colour picker ([Adjust](README.md#pictures))

### For developers

- A pictures test moves the pointer off the shape before reading its pixels (the pointer outlines what is under it), and the sheet-in-a-sheet test starts its presses right of the dev panel and presses Shift+Enter before a double click (a double click on a picked shape edits its points).

## 1.1.38 — A sheet's adjustments, as a frame's (2026-12-06)

- **Changed:** every adjustment of a sheet (colours, blur, grain, pixelate, inner and drop shadow) is made on the sheet and everything on it as one picture, always, as a frame's effects are; the *Adjust what is on it* switch is gone, and a sheet that does not cut what is on it is adjusted as far as what is on it reaches (B51) ([Adjust](README.md#adjust))

### For developers

- One rule, `adjustsContents` (`src/doc/containers.ts`), decides it for the canvas (`scene-renderer.ts` draws the sheet and what is on it on one layer) and the SVG export (one filter group per adjusted sheet, nested as on the canvas, cut by the sheets around it). `container.adjustAll` is no longer read. `shownBox` (`render/projection.ts`) is what shows of an object, cut by its sheets (names and adjusted sheets use it).

## 1.1.37 — A selected sheet's box is its own (2026-12-06)

- **Fixed before release:** a selected sheet's box and handles took in the whole of a picture larger than it, far past its edges; they are the sheet's own now, as a frame's, and the pointer still outlines the picture on it (B53) ([Sheets](README.md#sheets))

## 1.1.36 — A covered sheet is picked first (2026-12-06)

- **Changed:** a sheet wholly covered by what is on it (a picture larger than it) is picked by the first click, whole, as a frame is in design tools; a second click picks the picture. A click on the empty part of a selected sheet keeps it selected (B53) ([Sheets](README.md#sheets))

## 1.1.35 — Sheets picked as frames are (2026-12-06)

- **Added:** the pointer outlines what a click will pick before you click (the Select tool), as design tools do (B53) ([Sheets](README.md#sheets))
- **Added:** *Fill the sheet*, *Fit in the sheet* and *Stretch to the sheet* in the Sheets menu, for one object on a sheet: a picture or shape larger than its sheet takes the sheet's size in one click, centred (B53) ([Sheets](README.md#sheets))
- **Changed:** a sheet on another sheet is picked first by a click, whole, as a frame in a frame; a double click goes into it (B53) ([Sheets](README.md#sheets))
- **Changed:** a selected object cut by its sheet is named at the corner of what shows of it, not of its whole box past the sheet, and gives way to its sheet's name (B53) ([Pictures](README.md#pictures))
- **Docs:** the Sheets *Picking* row said a click on a sheet's empty part picks it; it is ground, as the app does ([Sheets](README.md#sheets))

### For developers

- `clickPick` in `tools.ts` is what a click picks and what the hover outline (`editor.hoverIds`, drawn with `drawRevealOutlines`) shows; a comic page's panels and mask sheets keep their own rules. `fitOnSheet` scales with `planSheetScale` and centres with `translate`; commands `sheet.fitObject:fill|fit|stretch`. New icon `scaling` (Stretch to the sheet).

## 1.1.34 — Shadow colour button (2026-12-06)

- **Fixed before release:** the Adjust panel's shadow colour shows its colour and hex code, as a colour in Settings does, at the right edge of its row (it showed an empty box) ([Adjust](README.md#adjust))

## 1.1.33 — Sheets adjusted with what is on them; crop snaps (2026-12-06)

- **Added:** a sheet's adjustments are made on everything on it: an inner shadow on a sheet falls over the pictures in it, as a frame's does (B51) ([Adjust](README.md#adjust))
- **Changed:** the edge of a picture being cropped snaps to the lines near it, its sheet's edges among them, as a resized one does; `Ctrl` turns it off (B52) ([Pictures](README.md#pictures))

### For developers

- `container.adjustAll` (a clipping sheet): the renderer draws the sheet and what is on it through one `drawAdjusted`, its contents with `drawObjects` inside it; `adjust-shape.ts`'s scratch layers move up by a set step while a body draws (`base`), so an adjusted object inside works. SVG export wraps the sheet and its contents in the sheet's filter. A crop gesture snaps with `lineSnap` on the axes it moves.

## 1.1.32 — Shadow colours in the app's picker (2026-12-06)

- **Fixed:** the colour of a drop or inner shadow in the Adjust panel is chosen in the app's colour picker, beside the panel and always whole in the window, instead of the browser's own picker, which could open off the screen ([Adjust](README.md#adjust))

### For developers

- `check:components` fails on any `<input type="color">` (the browser's colour picker) in `src/` or `desktop/`, and `npm run build` now runs `check:components`, so such a field stops the build. A child panel beside another (`putBeside` in `colour-popover.ts`) stays whole in the window; the Adjust panel's colour opens with `openChildColour`.

## 1.1.31 — A font list to search and try fonts in (2026-12-06)

- **Changed:** the font lists (the Text tool's, and the format bar's for selected words) show each font in its own letters and by the name the font gives itself, with its file name after it; a search field at the top finds a font by name or file; a click tries a font with the list left open, and `Enter` takes one and closes it (B50) ([Text](README.md#text))
- **Fixed:** a font added to the library shows in the open font list without reloading the app, and while the library's fonts are still being read at the start, the list says *Reading the fonts…* instead of *A font that is not in this library* (B50) ([Text](README.md#text))

### For developers

- `ui/combobox.ts`: `data-search` (a search field at the top), `data-keep-open` (a click applies and leaves the list open; a choice the field does not keep closes it), an option's `data-style` and `data-hint`, and `refreshCombobox(select)` for options that changed while open. The font lists build their options with `ui/font-choice.ts` (`fontOption`); `libraryFonts` gives `{ hash, name, file, unusable }`, `name` from the font's own names. Tests read a font option by its `data-hint` (the file name).

## 1.1.30 — Settings kept over a reload, again (2026-12-06)

- **Fixed before release:** a setting changed just before a reload could still be lost when the app saved its settings at the start, before the copy in the workspace was read: that save no longer counts as newer than the copy ([Your workspace and data](README.md#your-workspace-and-data))

### For developers

- `local-copy.ts` compares the copy with the stamp localStorage had before the page's first write (`stampBefore`), not with the one that write made; a unit test starts a fresh module for it.

## 1.1.29 — Pen options test waits for its save (2026-12-06)

- **Docs:** AI agents' alpha note and Limitations say an agent can use canvast with no window through the desktop app ([AI agents](README.md#ai-agents))

### For developers

- `frames.spec.ts`: the pen and select options are saved (`flushStorage`) before the reload, as the other reload specs (B24).

## 1.1.28 — Commands on named items (2026-12-06)

- **Fixed:** a command given the items to act on (`ids`), from an AI agent or a script, no longer stops with "Nothing is selected" when nothing is selected: it selects them and runs ([AI agents](README.md#ai-agents))

### For developers

- A command's `why` gets the run's options (`registry.reasonOf(c, options)`); `picked` in `canvas-commands.ts` counts `ids` as a selection. Checks after it that read the selection (a kind that fits) still read the one there was before.

## 1.1.27 — Export and agents with no window (2026-12-06)

- **Added:** `canvast-tools export` writes the canvas as a picture file with no window, and `mcp --headless` gives an AI agent canvast with no window on a workspace (B29) ([canvast with no window](README.md#canvast-with-no-window))

### For developers

- The desktop app saves a page's download into `CANVAST_EXPORT_DIR` when it is set (never a dialog with no window), and says each file on its standard error; `freeFile` is shared at the top of `desktop/main.ts`. The desktop test of no-window runs exports a PNG.

## 1.1.26 — canvast with no window (2026-12-06)

- **Added:** the canvast tools run the desktop app with no window on a workspace: `commands` lists what it can do, `run` runs a script of commands and prints what they answered; commands that would ask you are refused unless `--allow` (B29, first part) ([canvast with no window](README.md#canvast-with-no-window))

### For developers

- The desktop app's `--headless` (with `--workspace` and the pairing code in `CANVAST_AGENT_CODE`): no window, no recent workspace, no dialog; it stops on SIGTERM as a window closes. `withHeadless` in the tools drives it; a desktop test runs it.

## 1.1.25 — B42 closed (2026-12-06)

- **Fixed before release:** measured on 1.1.24: a screen of big pictures scrolled to is shown in 0.6 s (was 41 s, processor slowed 4 times); closes B42.

### For developers

- The appearance check saves before its reload (`flushStorage`), as the other reload checks do (failed once: the setting lost over the reload).

## 1.1.24 — Cards cut by the view's edge count as in view (2026-12-06)

- **Fixed:** a Library card cut by the edge of the view (half of it showing) waited for its picture behind every thumbnail still to be made in the background: with a large library just imported, it stayed blank for most of a minute while the cards around it were shown. Any card the view shows a part of now has its picture made first (B42). ([The gallery](README.md#the-gallery))

### For developers

- Measured with `thumbQueue` (1.1.23): 15 cards scrolled to, 12 shown at once, the 3 at the view's edge after 28 s (the whole queue of 280 made first, one at a time); making one thumbnail of 12 megapixels takes about 65 ms on the processor slowed 4 times, reading it 7 ms.

## 1.1.23 — The thumbnail queue measured (2026-12-06)

### For developers

- `__canvastDebug.thumbQueue()`: the Library's thumbnail queue (makers, making now and at most, waiting and how many urgent, made, time reading originals and making); the library bench's `--thumbs` logs it every 2 s while a screen fills in (B42: 1.1.22 did not make a screen of big pictures faster either, the page idle most of the time).

## 1.1.22 — Thumbnails of cards scrolled into view hurried (2026-12-06)

- **Fixed before release:** 1.1.21 did not make a screen of big pictures faster (measured again: 41 s): the cards it was about had been put in the page beyond the view, their pictures asked for once as not urgent, and never asked again when scrolled into view. Now such a card's picture is hurried when it comes into view (B42). ([The gallery](README.md#the-gallery))

## 1.1.21 — Library thumbnails in view made at once (2026-12-06)

- **Fixed:** a card scrolled into view whose thumbnail was already waiting in the background queue waited its turn there, one at a time: a screen of big pictures could take most of a minute on a slower computer (measured, processor slowed 4 times: 15 photos of 12 megapixels in 38 s, the page idle most of it). It is now made at once, beside the others in view (B42). ([The gallery](README.md#the-gallery))
- **Fixed:** a thumbnail whose file could not be read (a file still arriving in a synced folder) is tried again after 10, 30 and 90 seconds while its card is on screen; before, it stayed blank until the library was read again (B42).
- **Changed:** thumbnails are made as many at once as the computer has cores (2 to 6; it was always 6), so an older computer decodes fewer big pictures at the same time (B42).

### For developers

- The library bench's `--thumbs` (workflow input *thumbs*): big pictures with no thumbnails yet on a slowed processor; time until the cards in view are shown, failures, memory, and a profile of the slow screen.

## 1.1.20 — Tests set settings as the app does (2026-12-06)

### For developers

- `saveSettings` (E2E) sets each setting through the app (`setSetting`) and flushes, so the settings' database copy (B24) is made too: written straight into localStorage, a setting could still be lost over the reload that follows (the Actions bar check, once). The debug hook's `flushSave` and `flushStorage` also wait for that copy.
- The note properties check makes sure *Write properties into the file* is on before it goes on (its file write timed out twice in Firefox).
- The library bench has a layer probe (layers, their reasons and the frame rate under a few CSS variants), which found what 1.1.19 fixed.

## 1.1.19 — Library cards' names drawn only when shown (2026-12-06)

- **Improved:** scrolling the Library at small thumbnails: a card's name, details and type, hidden until the card is pointed at or selected, were still laid out and drawn for every card each frame. Now they are made only when shown, and still fade in (measured: about 22 → 38 frames a second on the test machine) (B2). ([The Library](README.md#the-library))
- **Fixed before release:** the list's isolation of 1.1.18 is undone: the layers it was meant for came from the pictures' loading shimmer, and cost little.

## 1.1.18 — The Library's list, one group to draw (2026-12-06)

- **Improved:** what the Library scrolls is drawn as one group: its cards, rings and names were placed among the view's blurred buttons, and each became a layer of its own (350 to 560 at the smallest size); 1.1.17 isolated each card instead, which made more (B2). ([The Library](README.md#the-library))

## 1.1.17 — Library cards, one layer for all (2026-12-06)

- **Improved:** at small thumbnails the Library scrolled at 16 to 34 frames a second: each card's selection ring was placed among the view's floating buttons, which made every card a layer of its own (about 350), sorted again each frame. A card now keeps its ring inside it (B2). ([The Library](README.md#the-library))
- **Fixed before release:** the guesses of 1.1.12 and 1.1.16 (the cards' containment, their hidden details, the single clip) are undone: they did not help.

### For developers

- The views' fade-in (`fade-in`) no longer holds its end (`backwards`, was `both`): a held one kept the whole view a composited effect. It ends where the view is anyway.
- The library bench says why each layer is one (`LayerTree.compositingReasons`).

## 1.1.16 — Library cards with fewer pieces to draw (2026-12-06)

- **Improved:** at small thumbnails the Library scrolled at 20 to 30 frames a second, most of it spent sorting what each card draws into layers: a card's hidden name and details are now not drawn at all until shown (as they look, fading in), and its picture is clipped once, not twice (B2). ([The Library](README.md#the-library))
- **Fixed before release:** the cards' containment of 1.1.12 is undone (one more piece a card to sort).

### For developers

- The library bench traces its smallest-thumbnail pass (time by event and thread, and the most layers).

## 1.1.15 — Panels and shape options taken back after a reload (2026-12-06)

- **Fixed before release:** a panel left open (Layers, Bookmarks, Tags, Styles) and the Shape tool's options, when the browser lost them over a reload and they were taken back from the database copy, now reach the tools: before, the tools kept the old ones and wrote them back (B24). ([Settings](README.md#settings))
- **Fixed before release:** the Library's list no longer has a background of its own (1.1.14): it made scrolling slower, not faster (B2).

### For developers

- The library bench reads the Library view's own count: the Pins gallery it opened, back after a reload, has one too, and the two together read as none.

## 1.1.14 — The Library scrolled without painting it again (2026-12-06)

- **Improved:** the Library's list has its own background (the view's colour), so the browser can move it as a whole when it scrolls instead of drawing every card again each frame (B2). ([The Library](README.md#the-library))

## 1.1.13 — The Library's list after an outside change (2026-12-06)

- **Fixed:** in a library listed a page at a time (a very large one), a file added from outside while a list was being read could leave the view on the list from before it until the next change: an answer asked before the change is now dropped and the list asked again (B2). ([The Library](README.md#the-library))

## 1.1.12 — Library cards drawn with less work (2026-12-06)

- **Improved:** the Library's cards no longer check on their own whether they are in view (only the ones in view are in the page): less work a frame while scrolling at small thumbnails (B2). ([The Library](README.md#the-library))

## 1.1.11 — Smoother Library scrolling at small thumbnails (2026-12-06)

- **Improved:** scrolling the Library at small thumbnails no longer waits for each new card's picture: while the view scrolls, a picture shows as soon as it is ready, a frame or so after its card; at rest, cards still show their picture at once (B2). ([The Library](README.md#the-library))

### For developers

- The library bench reports a step that never ends (the file put in from outside) and goes on, so its tables are printed.

## 1.1.10 — A steadier zoom check, a library bench of real items (2026-12-06)

### For developers

- `tiles.spec.ts` (zoom preview): waits for the whole first set (`settled`) before zooming; two frames were not always enough on a slow machine, so the scene was not yet known to be dense (failed now and then before this branch too).
- The library bench's pictures are each their own (their colours repeated every 144, and the library keeps the same bytes once: 100,000 files made 144 items).

## 1.1.9 — The settings' copy made at once (2026-12-06)

- **Fixed before release:** the copy of a changed setting in the database is made at once, not a tenth of a second later: a reload right after the change, with the browser losing its local write, brought the setting back as it was (seen in the info readout and pens checks) (B24). ([Settings](README.md#settings))

## 1.1.8 — Heavy tiles a few a frame while panning (2026-12-06)

- **Fixed before release:** on a canvas where one tile takes longer than half a frame to draw, a pan no longer stalls on every new row of tiles: what it uncovers is drawn a few tiles a frame (the edge bare meanwhile), as a zoom already did (B38). ([Limitations](README.md#limitations))

### For developers

- `TileCache`: `tileMs` (what a tile costs lately) decides; `spreading` carries the slices on after the pan stops. Light canvases (every test scene) build as before.

## 1.1.7 — The tile ring only where it fits (2026-12-06)

- **Fixed before release:** the ring of tiles round the view is built while moving only on whole-pixel moves and only while a tile fits in the frame's spare time (on 20,000 long strokes, one tile took about 47 ms and made the pan's frames slower); otherwise it waits for the view to rest (B38). ([The endless canvas](README.md#the-endless-canvas))

### For developers

- Ring tiles are counted in `tileStats().ringTotal`, not in `renderedTotal` (what a frame had to show, which the sub-pixel pan check and the Pan and zoom standard count); their cost still shows in the frame times.

## 1.1.6 — Pans over many objects without stalls (2026-12-06)

- **Fixed:** panning over a canvas of many objects (20,000 or more in view) no longer stalls each time it uncovers a new part: a ring of tiles round the view is prepared while the view rests, and while it moves on frames that have time to spare, the side it moves towards first (B38). ([The endless canvas](README.md#the-endless-canvas))

### For developers

- `TileCache`: `RING` tiles round the view in the idle slices (before the neighbouring zoom levels) and on moving frames that built nothing (within `BUILD_MS`); eviction keeps them; `tileStats().ringLeft`. The pan check in `tiles.spec.ts` waits for the ring and asserts no frame of the pan draws a tile it uncovers. The Bench pan baseline (20,000 hatching strokes) showed the cost was drawing new tiles (worst 1.6–2.9 s), not the visibility query; the Pan and zoom budget was never changed since it was set.

## 1.1.5 — Settings kept when a reload loses them (2026-12-06)

- **Fixed before release:** a page opened from a file can lose its last settings over a reload (Chromium dropped every write since the page began in about one reload in 40); the settings and the Library's look now have a copy in the workspace's database, taken back when it is newer (B24). ([Settings](README.md#settings))

### For developers

- `src/settings/local-copy.ts`: `localWrote` stamps a write (`<key>@at`) and copies it; `startLocalCopy` takes a newer copy back and tells it as a `storage` event. `WorkspaceStore.deviceCopy` / `saveDeviceCopy` keep it in the `meta` store (never in a workspace folder). The B24 probe (temporary spec) measured the loss: 1 of 40 reloads lost localStorage, 7 of 40 lost sessionStorage, IndexedDB kept.

## 1.1.4 — List columns check waits after its second reload (2026-12-06)

### For developers

- The list columns spec waits for the late write after its second reload too (a column's width read once at the start failed 1 run in 10).

## 1.1.3 — The Library's look kept over a reload (2026-12-06)

- **Fixed before release:** every choice of the Library's look changed just before a reload (tags shown in a row, the sidebar's sections and sorting, the details panel) is kept too, not only its list columns (B24). ([Settings](README.md#settings))

## 1.1.2 — Reload checks wait for the settings (2026-12-06)

### For developers

- `settingsTaken` (harness): after a reload, a spec that wrote its own settings with `saveSettings` waits until the page has them (the late write of B24 comes a moment after the start), in the 12 places that reload so.

## 1.1.1 — Settings kept over a reload (2026-12-06)

- **Fixed:** a setting changed just before a reload (the pen's colour, the canvas background, the Library's list columns) no longer comes back as it was: the browser could hand the reloaded page its storage before the last write of the page that left, and that write is now taken when it arrives. A device setting changed in one tab is taken by the other tabs too (B24). ([Settings](README.md#settings))

### For developers

- `SettingsStore.takeOutside` takes the keys another document changed (from the `storage` event's old and new value); a workspace setting's change time is always after the one last taken. The reload checks of the pen options, the canvas background and the list columns wait for the late write; the B24 unit test covers it.

## 1.1.0 — Tables that fill the page, comics in black and white, Start now (2026-12-05)

Note tables fill the page and resize without jumps, a note's card is drawn as its preview, and comic pages and balloons start black on white. The desktop app can start at once, with no folder to choose.

### Highlights

- **Tables fill the page:** resized columns keep their proportions across the page, a drag on a column's border stays under the pointer, and a table no longer shakes while a cell is edited. ([Writing](README.md#writing))
- **A note's card is its preview:** spacing, headings, quotes, tasks and code look the same on the card as in the preview, and italic shows in quotes and callouts while you write. ([Writing](README.md#writing))
- **Comics in black and white:** panel borders are black, balloons white with a black outline, the Margin moves the selected page's panels, and the Panel tool's cursor shows a cut. ([Comics and storyboards](README.md#comics-and-storyboards))
- **Start now:** the desktop welcome opens the workspace *canvast* in your Documents folder, made the first time. ([The desktop app](README.md#the-desktop-app-linux))
- **A custom ratio** is saved in one dialog, its name first. ([Sheets](README.md#sheets))

## 1.0.12 — Start now on the desktop app (2026-12-04)

- **Added:** **Start now** at the top of the desktop app's welcome: it opens the workspace *canvast* in your Documents folder, made there the first time, so the app can be used without choosing a folder first. A folder of that name holding other files is left alone (*canvast 2* then). ([The desktop app](README.md#the-desktop-app-linux))

### For developers

- `welcome.start` (refused to outside callers, as the other welcome choices); `defaultWorkspaceFolder` in `desktop/main.ts`. `desktop.spec`: Start now first among the choices, and a first start that makes and opens `Documents/canvast`. A folder is a workspace when it has its `.canvast` folder (made when it first opens), not only once `workspace.json` is written.

## 1.0.11 — Balloons white with a black outline (2026-12-04)

- **Fixed:** the Balloon tool took the Shape tool's colours: a new balloon was blue (the Shape tool's fill) with the canvas's ink as its outline (light grey on a dark canvas). The Balloon tool keeps colours of its own, white with a black outline at first, and what you set for balloons stays theirs, apart from the Shape tool's. A new balloon is an oval until you set another body, which the next one keeps. ([Comics and storyboards](README.md#comics-and-storyboards))

### For developers

- `EditorState.otherPaint`: the colours of whichever of the Balloon and Shape tools is not in use, swapped in `setTool`; settings `balloon.fill` and `balloon.stroke`. `vectors.spec`: a new balloon's colours.

## 1.0.10 — The Panel tool's cursor shows a cut (2026-12-04)

- **Changed:** the Panel tool's cursor says what a drag does where it is: the Cut icon (as the Actions bar's Cut across) over a comic page, where a drag cuts its panels; the move cursor on a gutter, where a drag moves it; the tool's page icon off a page, where a drag makes a new page. ([Comics and storyboards](README.md#comics-and-storyboards))

### For developers

- `editor.comicPointer` (`page`, `cut` or `gutter`), set on pointer move by the Panel tool; the canvas's `data-tool-cursor` names it. `sheets.spec`: the comic page test checks the three cursors.

## 1.0.9 — Comic page margin and black panel borders (2026-12-04)

- **Fixed:** the Comic page's **Margin** did nothing to the selected page (it was only for the next one). It moves the page's outer panel edges in or out, the gutters between panels staying as they are; one undo step, and a message when a panel would vanish. ([Comics and storyboards](README.md#comics-and-storyboards))
- **Fixed:** a new comic page's panel borders were the canvas's ink, light grey on a dark canvas, though panels lie on a white page. They are black unless the tool's outline sets another colour. ([Comics and storyboards](README.md#comics-and-storyboards))

### For developers

- `setPageMargin` (`app/comic.ts`), run by `comic.setOption` with `margin`. `sheets.spec`: the comic page test checks black borders and the margin (gutter kept, one undo step).

## 1.0.8 — Resizing a table's columns without jumps (2026-12-02)

- **Fixed:** resizing a note table's column jumped: a click on its grip set every column's width and the table then filled the page, and letting go of a drag moved the columns again. A click changes nothing; a drag keeps the grabbed border under the pointer, the table fills the page from the start of the drag (the room going to the columns right of it), a border between two columns moves width between them, and letting go moves nothing. In the library's viewer, the note panel and window alike. ([Writing](README.md#writing))

### For developers

- `table.ts`: the column grip measures the page's room (its box stretched and put back before drawing), starts after 3 px, and saves floored widths. `notes.spec`: click, drag and release of a column grip.

## 1.0.7 — Tables fill the page, and stay still while edited (2026-12-02)

- **Fixed:** a table whose columns were resized kept those exact widths in Live, Preview and on a note's card, however narrow, beside empty room. It fills the page, its columns in proportion, and scrolls sideways only when they add up to more than the page. ([Writing](README.md#writing))
- **Fixed:** a table could shake while a cell was edited: a column's resize grip stood past the table for a frame as a row got shorter, and the table's own scrollbar then wrapped its cells again. A table scrolls only sideways. ([Writing](README.md#writing))

### For developers

- `render.ts` and the live table (`table.ts`): set widths give the table `width: max(100%, their sum)` and `.me-table-fill`; `.me-table-scroll` has `overflow-y: hidden`. Unit test of the rendered table.

## 1.0.6 — Italic in quotes and callouts (2026-12-02)

- **Docs:** the notes pictures taken again for the preview's spacing and a card drawn as the preview.
- **Fixed:** in live editing, an italic in a quote or a callout was upright, and a bold, a highlight, code, a strikethrough or a link there was italic: a quote's own words are upright (as the preview draws them), its formats keep their own look. ([Writing](README.md#writing))

### For developers

- `markdown-editor/style.ts`: in live quotes and callouts the upright rule leaves an italic alone (`.me-t-quote:not(.me-t-em)`), and the page's colour is for a quote's plain words only. `notes.spec`: formats in a quote and a callout.

## 1.0.5 — A note's card drawn as its preview (2026-12-02)

- **Fixed:** a note's card on a canvas missed some of the preview's styles: a callout's icon had no room before its title and no colour, a task state's icon no size, a table's borders were doubled, and task boxes were the browser's. They are drawn as in the preview. ([Writing](README.md#writing))
- **Changed:** a code block is the same card in the preview and on a note's card (its edge, rounded corners and line height); lists are indented the same in both. ([Writing](README.md#writing))

### For developers

- `DOC_CSS` (the rules of a drawn page, `markdown-editor/style.ts`) takes every rule that names `.me-doc` anywhere in its selectors; it took only rules starting `:where(.me-doc)`. A task's box on a drawn page is the app's checkbox from the note's own tokens. The unit test checks that every rule naming `.me-doc` reaches a card.

## 1.0.4 — Headings with the words they head (2026-12-02)

- **Changed:** in a note's preview (and its card) a heading belongs to what follows it: much room above it, little below (as notes apps read), where every block had room only below, the largest under a heading. Paragraphs, lists, quotes, callouts and code are a paragraph's gap apart. ([Writing](README.md#writing))
- **Added:** Settings > Notes > Note styles: **Space between paragraphs**, **Space above headings** and **Space below headings**, in times the text's size. ([Writing](README.md#writing))

### For developers

- `--me-p-gap`, `--me-h-above`, `--me-h-below` and each heading's size as a number (`--me-hN-k`) in `noteStyleVars`. `notes.spec`: the preview's spacing; the unit test of the note style variables.

## 1.0.3 — A table cell's bar whole in a note's window (2026-12-02)

- **Fixed:** in a note's window on a canvas (and other panels), the bar over words selected in a table cell was squeezed into the cell, a letter a line, and cut: menus, panels and dialogs kept their opening rise after it ended, which made them the frame of what floats inside. ([Writing](README.md#writing))

### For developers

- The opening rise (`pop-in`) of menus, panels and dialogs fills `backwards`, not `both`, so it leaves no `translate` behind. `notes.spec`: a table cell's bar in a note's window.

## 1.0.2 — Saving a custom ratio, in one dialog (2026-12-02)

- **Changed:** *Save this ratio…* asks for the name and the ratio in one dialog, the name first: the ratio, already the sheet's, was asked first in a dialog of its own, so a name typed there was taken for a ratio and nothing was saved. ([Sheets](README.md#sheets))
- **Fixed:** a style that could not be stored (a read-only tab, a storage error) said it was saved: it says it could not be. ([Styles](README.md#styles))

### For developers

- `promptFields` (`ui/confirm.ts`): the shared prompt with several labelled lines (`fieldHtml`), for a dialog that asks two things at once. `StyleLibrary`'s `add`, `update` and `duplicate` report a style not stored (null, false). `sheets.spec`: the one dialog.

## 1.0.1 — The cursor where typing goes (2026-12-01)

A fix for writing notes: the cursor is drawn where typing goes again, where scrollbars take room.

- **Fixed:** in a note, the cursor was drawn about a letter ahead of where typing goes (the selection too) where scrollbars take room (Firefox, classic scrollbars): a Backspace took the letter before the one it seemed to. ([Writing](README.md#writing))

### For developers

- `src/markdown-editor/style.ts`: the editor's scroller keeps scrollbar room on the scrollbar's side only (`scrollbar-gutter: stable`); `both-edges` moved CodeMirror's cursor and selection layers by the left room. The preview keeps both edges. `notes.spec`: the cursor is drawn at the caret.

## 1.0.0 — canvast 1.0: its own notes editor, and every action a command (2026-12-01)

Notes are written in canvast's own Markdown editor: live, source or preview, with tasks, callouts, tables, code, math and diagrams. Every action of the app is now a command, so **Activity** lists what you and AI agents did, to run again or keep as a **macro**, and an agent's pointer is seen on every button it presses.

- **Added:** Settings > Notes > **Keys in notes**: Normal, Vim or Helix (new), with the mode under the note and `:w` to save, `:q` to close, `:wq` and `:x` to save and close. Was the Vim keys switch: on is Vim. ([Writing](README.md#writing))
- **Fixed:** with Vim keys, Escape (which leaves insert mode) closed the note, in the Library's viewer and on a canvas: Escape is the editor's in its words. Vim's own edits (undo, an indent, a line deleted) were taken for changes outside a command. ([Writing](README.md#writing))
- **Fixed:** hiding the note or file open in the viewer, or in its panel on a canvas, left it on screen and editable, and a note's unsaved words were not saved: it is closed first, its changes asked about, and the version saved then is the one hidden; Cancel hides nothing. Hide folder does the same. ([Hidden items and passwords](README.md#hidden-items-and-passwords))
- **Changed:** the Note tool goes back to Select (`V`) after making a note, the new card selected: a second click no longer makes another note file by accident. ([Writing](README.md#writing))
- **Changed:** the board and canvas menu starts with the workspace, one row: its name, Rename and its ⋯ (Back up the workspace, Export the files as ZIP, Import a .canvast or ZIP…, Switch workspace…), then the boards and their canvases. ([Boards and canvases](README.md#boards-and-canvases))
- **Changed:** backups and exports are named the same everywhere: **Back up the workspace** and **Back up the changes** (the whole workspace, the way back), **Export as .canvast** (a board, a canvas, items: to keep or share), **Export the files as ZIP** (the original files), **Import a .canvast or ZIP…**. A folder's **Export the files…** said it made a .canvast; it writes the files. ([Backups](README.md#backups))
- **Changed:** Settings: the search is at the top of the list of pages; **Back to canvas** is gone (the view buttons at the top left go back). ([Settings](README.md#settings))
- **Changed:** Settings > Shortcuts: a key is a chip, pressed to change it (the others stay), its × takes it away, two keys read "A or B"; **+** adds one, ↺ resets; a clash is asked about under its row; *This device* is said once. Its own search finds a shortcut by its name or its keys, typed or pressed (**Press keys**). ([Keyboard and pointer reference](README.md#keyboard-and-pointer-reference))
- **Docs:** pictures taken again for Settings, Shortcuts, Storage, the board and canvas menu and the desktop app; a new one of Vim's command line in a note.

### Highlights

- **canvast's own notes editor:** a note reads as it will look while you write it (live), as Markdown (source) or as a page (preview); task states, callouts, tables, code, math and Mermaid diagrams. ([Notes](README.md#notes))
- **Activity:** what you and AI agents did, grouped by time, the same action in a row folded into one (Duplicate ×3), each to run again; in its own window, kept where you put it. ([Activity](README.md#activity))
- **Macros:** keep actions as a named list in the workspace, from a recording or from what was done lately, and run them again, or give them to an AI agent. ([Macros](README.md#macros))
- **See an AI agent work:** its pointer glides to each button, menu row or field it uses and presses it. ([Seeing what an agent does](README.md#seeing-what-an-agent-does))
- **Room to breathe:** fields, buttons, tabs and dialogs have room between and around them at every Density, checked by the build and the tests. ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **The desktop window remembers its size** and place (Settings > Appearance). ([The workspace folder](README.md#the-workspace-folder-desktop-app))

### For developers

- `src/ui/export-words.ts` (`EXPORT_WORDS`) holds every backup, export and import wording; `npm run check:components` refuses the old ones elsewhere. `codemirror-helix` (MPL-2.0, unmodified, its source linked in the notices) is the editor package's second modal option (`keys: "vim" | "helix"`, `onQuit`, `data-keys` on the editor); a key it handles in the words is typing (`input.modal`).
- Pan and zoom: Chrome's CPU profiler is started before the frames are counted; its own start (`CpuProfiler::StartProfiling`, about half a second on a runner, longer as the file grows) was measured as the app's longest frame, found with a trace of every thread (the workflow's new `trace` input). The budget is unchanged.
- `check:offline` knows the two addresses in codemirror-helix's licence notice (text, never fetched).
- Tests: `notes.spec` (Vim and Helix keys; hiding the open note), `settings.spec` (the shortcut chips and search), `organize.spec`, `desktop.spec` and the shots follow the workspace row and the new words. The command guard enables without a page (unit tests had failed on `window` since 0.63.42); `desktop.spec`'s window size compares with the window's first size; `notes.spec` waits for a picture's zoom to be written.

## 0.63.54 — The animation at the top, made again (2026-12-01)

- **Docs:** the animation at the top of the README made again from the current app: the notes part is longer and shows the editor (a task written live, then read with its callout and link), Activity is in it (three copies by a key in one row, run again), PhotoCraft takes 4 seconds instead of 10. ([The showcase and the screenshots](README.md#the-showcase-and-the-screenshots))

### For developers

- `scripts/showcase/motion`: the `activity` clip and a longer `notes` clip (`Rec.glide`, `Rec.scrollEnd`); the video is rendered with no sound (`audio.mjs` removed).

## 0.63.53 — A key's action once in Activity (2026-12-01)

- **Fixed:** a key pressed on the canvas (Ctrl+D) was listed twice in Activity, as Duplicate and again as Duplicate 1 object, so its repeats were never folded: it is one row (Duplicate ×3). ([Activity](README.md#activity))
- **Docs:** the pictures of an AI agent's pointer pressing the Pen's button, and of Activity with a key's repeats folded.

### For developers

- `commands.started` counts the commands begun; `canvas.gesture` leaves its change to a command begun inside it, one whose promise ends later too. `commands.spec`: a key's command is one row in Activity.

## 0.63.52 — The README's pictures brought up to date; an agent's pointer on the right button (2026-12-01)

- **Fixed:** an AI agent's pointer went to the canvas's edge for a tool it picked (the canvas carries its tool's command): it goes to the tool's button. ([Seeing what an agent does](README.md#seeing-what-an-agent-does))
- **Fixed:** Arrange by name, date, size or type, and choosing its Space right after, were done after their command had ended, so Activity, macros and the command check missed the change: the command ends when the objects are placed. ([Arranging and snapping](README.md#arranging-and-snapping))
- **Docs:** new pictures of Activity, Macros, an agent's pointer pressing a button, and the desktop window's settings (Window frame, Remember window size); the pictures that show the top right buttons (Activity's is new), the Export dialog, Settings, Rename, the info bar and the bars with more room taken again; the AI agent button's place corrected.

### For developers

- Tests fixed: `desktop.spec` window size compares with the window's first size (the runner's screen is 1280 wide, so 1400 is cut), `notes.spec` reads a picture's zoom once it is written. `commands.spec`: an agent's pointer goes to the tool's button. New shots: `activity`, `macros`, `agent-control`, `window-settings`.

## 0.63.51 — Activity keeps its place; room in tabs and lists; the old test failures fixed (2026-12-01)

- **Fixed:** Activity opens again where it was put, after it is closed and after a restart. ([Activity](README.md#activity))
- **Changed:** Activity folds the same action done again in a row (Move path ×4) whatever it was done to; the row still holds every one, to run again or save. Pressing Escape or clicking off a text is listed as what it did (Add text, Edit text), and not at all when nothing changed. ([Activity](README.md#activity))
- **Fixed:** room between choices side by side (Activity's You and AI agents, Export's units and formats) and between the pages of Settings, at every Density; Rename's "Change the extension too" has room around it. ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **Fixed:** on a phone-sized window, the Library's bar no longer keeps room for the top-right buttons (they are on the row above): it takes 2 rows instead of 5, and the first pictures stay above the details sheet. ([The Library](README.md#the-library))

### For developers

- The spacing audit measures choices side by side (`.seg`, tabs) too, a dialog's room from its edge to what is drawn in it (a dialog whose sections pad themselves, Export, passes), and opens Export, Rename, Rename them and Organize. `tests/e2e/spacing-audit.ts`, `spacing.spec.ts`.
- Tests fixed that failed before: `assets.spec` phone layout and small screens (the bar's fix), `organize.spec` workspace import (opens the workspace menu again: its Import is the subject), `notes.spec` note on a canvas (a heading's mark shows while the cursor is on it in Firefox), `photocraft.spec` Pins over PhotoCraft (the press was on the window's resize grip). `desktop.spec` opens the Library by `go.library`. `PanelDock.remove(id, keepPlace)`, `topWindow({ keepPlace })`. B45 added (app-drawn tooltips).

## 0.63.50 — The desktop window remembers its size (2026-12-01)

- **Added:** Settings > Appearance > Remember window size (desktop, on by default): the window opens at the size and place it had when it closed, maximised if it was; off, it opens at its first size. ([The workspace folder](README.md#the-workspace-folder-desktop-app))

### For developers

- `window.json` in the desktop's settings folder keeps `remember`, `bounds` and `maximized` beside `frame`; the bridge's `frame()` gives `remember`, `setRememberSize` sets it. `desktop.spec.ts`'s window frame test checks both ways.

## 0.63.49 — Room to breathe: what the audit found (2026-11-30)

- **Changed:** room between the controls of a bar's group (the Properties bar's fill and outline, flips, fields and their names), inside the status bar's zoom and save buttons, and inside the Shortcuts' Change, Add and Reset buttons, at every Density. ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **Fixed before release:** Activity's Save as a macro… shows the save icon.

### For developers

- The spacing audit's measure is `tests/e2e/spacing-audit.ts` (`spacingAudit`, run in the page by `spacingProblems`): only words shown count as a text button's, a picture's card and the developer panel are not measured.

## 0.63.48 — Activity redesigned, and room to breathe everywhere (2026-11-30)

- **Changed:** Activity is grouped by time (Just now, minutes ago, the hour), each action a row with its command's icon in the colour of its kind, what was done and who, and its state at the right; the same action done again in a row is one row with how many times; a row's box takes its icon's place to choose it; the tabs count their actions. ([Activity](README.md#activity))
- **Fixed before release:** a macro's dialogs: each field's name stands above it with room between them and after them, and the steps are a box of several lines (it was squeezed to one). ([Macros](README.md#macros))

### For developers

- `npm run check:spacing` (build, release, CI): a field's wrapper with no style, a textarea with a one-line field's class, and spacing that is not a Density token stop the build. `tests/e2e/spacing.spec.ts` (`spacingProblems`): room between, inside and around every part as drawn, at every Density; the release waits for it. `fieldHtml` (`ui/confirm.ts`): a dialog's labelled field.

## 0.63.47 — Activity names a command that is gone (2026-11-30)

- **Fixed before release:** Activity showed a command's id (`text.format`) for one that is there only for a moment (formatting while text is edited), when it was gone by the time it was done: it names it as it was when it ran. ([Activity](README.md#activity))

## 0.63.46 — Activity names what a gesture did (2026-11-30)

- **Changed:** Activity lists a stroke, a shape, a drag or a handle let go by what it did, as Undo names it ("Draw stroke", "Move 2 objects", "Add text to balloon"), not as "A gesture on the canvas". ([Activity](README.md#activity))

### For developers

- `Result.title`: a command's name in the activity in place of its title, for one run; `canvas.gesture` gives its undo step's name.

## 0.63.45 — Notes' keys and paste as commands (2026-11-30)

- **Changed:** in a note, undo, redo, Alt+Up and Alt+Down, a picture's size keys (+, −, 0) and a task ticked in preview run the note's commands; pasting a picture waits until it is in the library and placed; Make vector copy and the developer panel's Clear are commands. ([Notes](README.md#notes))

### For developers

- A note's file rewritten by the app (tags and properties written back by Settings > Notes, links that follow a rename or a move) and a note closed by the app with its words unsaved are the app's own writes (`internal`). `dev.clearCanvas` (#debug).

## 0.63.44 — Tags, hiding, patterns, notes and bookmarks as commands (2026-11-30)

- **Changed:** more of what you do is a command: tags typed in the details (`library.addTags`), Hide and Unhide until the items are hidden, the bookmark of the selected objects with its picture, a pattern made again as its settings change (`pattern.make`, not listed in Activity), a canvas player's Extract frame, Make a note file, the Note tool's note (`canvas.newNoteAt`), an in-canvas tag renamed or deleted on every canvas, and Exit hidden mode until the library is listed again. ([Activity](README.md#activity))
- **Fixed before release:** `workspace.import` refused a wrong `files` option only after starting; it is checked first. ([Activity](README.md#activity))

### For developers

- A completion chosen in a note (a link, a callout, a slash command, a property value) is typing (`input.complete`); a note closed by the app with its words unsaved is saved as the app's own write (`internal`).
- Macros' Save and Delete buttons carry their icons (the icon audit).

## 0.63.43 — Ctrl+L in notes, and the last changes outside commands (2026-11-30)

- **Fixed before release:** Ctrl+L in a note made no task (it selected the line): the notes editor's task command was not there when its keys were made. ([Notes](README.md#notes))
- **Changed:** more of what you do is a command: Make a new picture, Edit in PhotoCraft (each picture in its own document or as layers, `how`) and what PhotoCraft saves (`photocraft.saved`), a PDF's or ZIP's Extract, Place pages, Import and Ctrl+S (show on the card), a passwords' change, the library's split, a font file chosen (`text.importFont` with `file`), and a picture file chosen for a fill (`fill.importPicture`). ([Activity](README.md#activity))

### For developers

- Where a file was left (its page, zoom and place, kept as its view closes) and the names hidden items take off canvases are the app's own writes (`internal`), as the tools' options kept for next time.
- Tests: the Storage status button's clicks that were not the subject run `settings.tab:storage`; two view-tab clicks run `go.library` and `go.canvas`.

## 0.63.42 — Activity button, its list, and changes that were not commands (2026-11-30)

- **Fixed before release:** the **Activity** button at the top right did nothing when clicked; it opens Activity. ([Activity](README.md#activity))
- **Changed:** Activity's list is one line an action (its state, what was done, who when not plainly you, its time), with its buttons under the pointer; a box at the top chooses them all, and Macros and Clear are buttons at its top right. A press on the canvas that changed nothing is no longer listed. ([Activity](README.md#activity))
- **Changed:** more of what you do is a command, so Activity, macros and AI agents see it: a folder made or renamed by typing its name, the sidebar's tag and saved-search actions, the details panel's buttons and the Place on… menu (until their dialogs are answered and the work is done), the media player's buttons and speed (`media.control`), the viewer's Extract frame and ground, importing a backup or a style file, saving any kind of style (`style.save`), a palette from a colour, the bookmarks' pictures, the colour picker's model and layout, and dragging a number field (radius, sides, points, ratio, line width, smoothing). ([Activity](README.md#activity))

### For developers

- `canvas.gesture` takes `apply` (the tools' own end of a gesture, in the page): the tools' pointer-down, pointer-up, double-click and keys run inside it, so a handle let go, a balloon's words, an Alt-drag's copy, a node or a gap filled are a command's. Listed in the activity by what it changed (`Result.what`), not at all when it changed nothing (`Result.unseen`).
- The command guard's report says the person's last input (and what it was on) and the last command that ended, to find where an edit outside a command came from in a minified build.
- `tests/e2e/commands.spec.ts`: each button at the top right runs its own command when pressed.

## 0.63.41 — Activity in its own window (2026-11-30)

- **Changed:** **Activity** has its own button at the top right (a clock), there with AI agents off too, and opens in a window over everything, as a Pins window does; it opens on **You**, and its **AI agents** tab is there only while AI agents are on. The AI agent button opens it too. ([Activity](README.md#activity))
- **Changed:** importing files (the Library's Import and Import a folder, the canvas's Import files) is one command from the picker to the files kept, so Activity, macros and the command guard see it. ([Activity](README.md#activity))
- **Changed:** the Properties bar's, the chips' and the panels' changes to what is selected (outline, corners, dashes, fill, line thickness, adjustments, a speech balloon, a style applied) are a command each (`edit.property`); the bottom bar's undo and redo run `edit.undo` and `edit.redo`. ([Commands](README.md#commands))

### For developers

- `ui/top-window.ts` (`topWindow`): the one window over everything (the dock's free layer, a floating panel with its close command); Pins windows and Activity use it, and any new one should. `ICONS.history`.

## 0.63.40 — Activity (2026-11-30)

- **Added:** **Activity** lists what was done, in two tabs: **You** and **AI agents**, each agent's row naming the agent (as its program calls itself). Each row: its state (DONE, FAILED, REFUSED, UNKNOWN) in the menus' colours, what was done in its kind's colour, who and why under it, **Go there** and **Run again**; rows to choose and run again together or save as a macro; **Clear…** this tab, the last hour or what is older. The AI agent button opens its agents' tab. ([Activity](README.md#activity))
- **Added:** **Settings > AI agents > Activity keeps**: until canvast closes (the default), or the last hour, day or week. ([Activity](README.md#activity))

### For developers

- The registry keeps the activity (`commands.activity`, `onActivity`, `clearActivity`, `clearWhich`): every run but reads, its caller, an agent's name (`RunContext.agent`, from the agent's MCP `initialize`, which the canvast tools now send with each call), its result and its options when plain. Macros' recent steps read it. Commands `activity.show`, `activity.clear`. Unit tests: the activity and its clearing; the tools send the agent's name.

## 0.63.39 — Macros for people and agents (2026-11-30)

- **Added:** macros are the workspace's: they move with it and its archives, and the ones made on this device before go there once. **Macros** (the palette) lists them, with Run, Edit (its steps one a line, each checked), Rename and Delete; **Save actions done lately…** keeps any of the recent actions (yours and an AI agent's, up to the last 100, all ticked at first, or the last N, or any you tick). An agent reads and writes them as commands: `macro.list`, `macro.get`, `macro.recent`, `macro.fromRecent` (a count or the steps it picks), `macro.set`, `macro.run`, `macro.rename`, `macro.delete`. (B44) ([Macros](README.md#macros))
- **Added:** an AI agent's pointer on the whole interface: when a command it runs is a control on the screen (a bar's button, a menu row, the Library's details, a note's toolbar), the pointer glides there with the command's name and shows a press, a batch's steps one after another, over every panel and dialog. (B43) ([Seeing what an agent does](README.md#seeing-what-an-agent-does))
- **Changed:** what the AI agent did reads as a list of actions: each row's state in a word (DONE, FAILED, REFUSED, UNKNOWN) in the colours of the menus' actions, what it did in its kind's colour and why under it, **Run again** on each, and rows to tick to run again together or save as a macro. ([Seeing what an agent does](README.md#seeing-what-an-agent-does))

### For developers

- `Macros` takes a store (`MacroStore`; the app's is the workspace setting `macros.list`) and remembers the recent recordable actions with who ran them; `checkSteps` checks a macro's steps. `ui/macro-panel.ts` (Macros, the editor, the picker of recent actions), `ui/agent-pointer.ts` (`controlOf`, `showAgentPointer`). The view tabs carry `data-command` (`go.library`, `go.canvas`). Unit test: macros read, written and made of picked recent steps.

## 0.63.38 — Every change a command (2026-11-30)

- **Changed:** a stroke, a shape drawn and a drag on the canvas (move, size, turn, erase, a path's nodes, a comic page's panels) end in one command, as every change does: so a macro, the palette and an outside caller see them. Drops (files and Library items on a canvas, files on the window, items on the Library's sidebar and Place strip, a folder on another), a paste on the canvas, copy and cut, a CSS colour pasted on the Styles panel, a property moved or edited in the details, and the notes editor's drags, picture tools, table tools and code Copy are commands too. (B40) ([Commands](README.md#commands))
- **Changed:** every setting the person changes, from any part of the app (a panel's place, the view open, a list's look, the player's volume), is written by the command `settings.set`. (B40) ([Commands](README.md#commands))
- **Fixed before release:** Ctrl+B on a table cell of a note bolded the note at its cursor instead of the cell (0.63.37): a key's action acts on where the key was pressed. ([Notes](README.md#notes))

### For developers

- The app checks itself: `src/commands/guard.ts` reports every write of the person's data made while no command runs (the stores' writes, `src/storage/guarded.ts`; a canvas's change, undo and redo; settings; a note's words that are not typing), on with `#debug`; the E2E harness fails a test that made one, and the debug hook lists them (`editsOutsideCommands()`). The registry counts a command as running until its promise is done; the app's own writes run in `internal(why, fn)`. A unit test checks the guard. ADR 0205 and CLAUDE.md say how.
- `check:commands` reads more listeners: mouseup, pointercancel, focusout, blur, drop, paste, cut, copy, dragend, touchend and auxclick, one whose event is a name held, and helpers of the same shape (`onPanel("click", …)`); the `// gesture:` mark is gone (a gesture runs its command at its end).
- New commands: `canvas.gesture`, `canvas.drop`, `edit.pasted`, `library.receive`, `library.placeDragged`, `library.dropOn`, `library.moveFolderInto`, `library.moveProperty`, `library.saveProperties`, `style.pasteCss`, `notes.change`, `notes.moveBlock`, `notes.pictureWidth`, `notes.duplicatePicture`, `notes.removePicture`, `notes.copyCode`, `notes.createNote`, `notes.newNote`, `notes.addFiles`, `notes.saveLinked`; `settings.set` and `settings.reset` are there from the start (`settingsCore`), `edit.copy` and `edit.cut` take the keys' event. Tests: a few view and panel clicks the tests need as presses (they close a chooser or the search) are clicks again.

## 0.63.37 — Every key a command (2026-11-30)

- **Changed:** every key and press that does something runs a command, as the buttons and menus already did: the Library's F2, O, Ctrl+Z and Ctrl+C, a file's F2 beside the canvas (and its Rename button), Enter and Ctrl+C in the Export dialog, Enter in the Tags panel, the Pattern panel's undo, the text being typed on the canvas (Ctrl+B, I, U, Ctrl+Shift+X, Escape and a press elsewhere to finish), the canvas background's long press, and Ctrl+C and Ctrl+X on the canvas when the browser sends no copy event. So the command palette, macros and AI agents can do each, and a macro records it. (B40) ([Commands](README.md#commands))
- **Changed:** the notes editor's keys and buttons are commands (`notes.bold`, `notes.undo`, `notes.save`, `notes.moveLineUp`, `notes.cells` for a table's selected cells and the rest): its toolbar, its selection bar, a task box ticked, Replace in its find bar and the keys on a table's selected cells. (B40) ([Commands](README.md#commands))

### For developers

- `npm run check:commands` now fails on a key or pointer listener or a key binding (CodeMirror's `{ key, run }`) that runs no command and does not say why it is not one: `// view-state:`, `// gesture:` (pointer and wheel, a gesture held down) or `// typing:` (keys); a button marked typing fails. It runs in CI, and `npm run build` runs it first, so a build, a test run and `npm run release` all stop on it (the CI step that only warned is gone). `npm run audit:commands -- --list` lists each. (B40) ([Building from source](README.md#building-from-source))
- The notes editor package (ADR 0209) has `EDITOR_ACTIONS`, an `act(action, options)` method and a `runCommand` option: every key and button of its own sends its action to the host, which runs `notes.<action>`; without a host it acts itself. ADR 0205 has a section on it. New commands: `library.undo`, `library.redo`, `file.rename`, `pattern.undo`, `pattern.redo` and the `notes.*` ones. The debug hook's `commandsRun()` lists the commands run last; `notes.spec` checks that Ctrl+B ran `notes.bold`.
- End-to-end setup runs commands where clicking is not what a test is about: `command(page, id, options)` in the harness runs one and expects it to run; going to the Library or back to the canvas (`go.library`, `go.canvas`, 183 clicks of the view tabs) and opening the Layers, Bookmarks and Styles panels (44) in 25 specs. The specs about the tabs, the panels, the keyboard and the desktop window keep their clicks.
- BACKLOG: B42 (thumbnails and previews on an older, slower computer with a large workspace), high.

## 0.63.36 — The README for the new notes (2026-11-29)

- **Docs:** the Notes part of the README describes canvast's own Markdown editor (the rich text editor's text is gone): writing, the toolbar, the selection bar, the `/` menu, keys, the outline and Note styles; Live, Source and Preview with their colours and the double-click; callouts, task states and comments; code cards, math and diagrams full size; pictures, pasted addresses, HTML tags and escapes; the link popover and properties at the top of the note. Settings > Notes, Limitations, the Library's sort and viewer, menus' colours and buttons follow. ([Notes](README.md#notes))
- **Docs:** eleven new pictures of notes (modes, selection bar, outline, Note styles, callouts, task states, code, a diagram full size, a pasted address, the link popover, properties in the note), and every README picture taken again from this version. ([Notes](README.md#notes))

### For developers

- `THIRD_PARTY_NOTICES.md` and the README's licences list CodeMirror and Lezer, KaTeX, Pele and codemirror-vim (SunEditor is gone); the notes editor package's READMEs (`src/markdown-editor/`) follow its features. Shots: `ShotSpec.selection` keeps the selection in a picture.

## 0.63.35 — Callout cards (2026-11-29)

- **Fixed before release:** in live mode a folded callout was a card open below its title, with a second fold arrow in the margin; it is a whole card, its title in the middle, folded and opened by the arrow after its title. A callout's title had no room above it and its last line none below (the editor's own line padding won); they have it, as in preview. ([Notes](README.md#notes))

## 0.63.34 — Double-click where you read (2026-11-29)

- **Fixed before release:** a double-click in preview put the cursor at the start of the block; it goes where the double-click was, in the word clicked. A double-click dragged over words selects them, as anywhere, and stays in preview. ([Notes](README.md#notes))

## 0.63.33 — Code in preview as in live (2026-11-29)

- **Fixed before release:** a code block in preview had its code off centre in its card (more room above than below) and smaller than in live mode; it has live mode's size and line height and a line's room above and below. ([Notes](README.md#notes))

## 0.63.32 — Long notes in preview (2026-11-29)

- **Fixed before release:** in a long note opened in preview, the code blocks past what had been shown had only Copy in their corner (no language list, no line numbers): the note's structure is read to its end first. ([Notes](README.md#notes))
- **Fixed before release:** where a scrollbar takes room (Firefox), a note's page stood half a scrollbar to the left, in preview and live mode; the same room is kept on the other side, so it is centred. ([Notes](README.md#notes))

## 0.63.31 — A note's mode at a glance (2026-11-29)

- **Changed:** a note's modes each have their colour, on the toolbar's mode button and in its list, so the view a note is in reads at a glance: Live green (writing), Source amber (the Markdown, as code), Preview blue (reading), in light and dark. ([Notes](README.md#notes))

### For developers

- Menu tones `write`, `markup`, `read` (`--tone-write`, `--tone-markup`, `--tone-read`, from colours whose contrast is measured); the notes editor's `--me-mode-live`, `--me-mode-source`, `--me-mode-preview`. Tests: the preview code test finds Copy by its name (Line numbers shares its class).

## 0.63.30 — Preview, to write in (2026-11-29)

- **Added:** a double-click on a note's words in preview opens them to write in: live mode, the cursor on that block, the block where it stood on screen (a link, a box, a picture or a diagram keeps its own press). ([Notes](README.md#notes))
- **Added:** a code block in preview is the card of live mode: its edge, its language (a list that writes it on the fence), the line numbers' switch and Copy. ([Notes](README.md#notes))

### For developers

- `codeFlair` and `codeBlockOf` (`live.ts`): one code block corner, and one reading of a block's language and code, for live mode and preview.

## 0.63.29 — Notes open to read (2026-11-29)

- **Changed:** notes open in preview at first, to read (Settings > Notes > Notes open in: Live, Source or Preview; a choice made there is kept). ([Notes](README.md#notes))
- **Added:** a code block in preview has its Copy button in the corner, as in live mode, always shown (a phone has no pointer to rest on it). ([Notes](README.md#notes))

### For developers

- Tests: the harness (and the desktop spec's `launch`) keep notes opening in live mode, as the specs write in them. `copyButton` (`live.ts`) is the one Copy button of a code block, for both modes.

## 0.63.28 — Checks green again (2026-11-29)

### For developers

- `check:commands`: preview's click listener has its `view-state` mark back (the undo keys' listener had come between them); the grip test asks that the grip moves at all on a scroll (it goes to the list's block now under the pointer, a few pixels), not 20 px.

## 0.63.27 — Undo in preview (2026-11-29)

- **Fixed before release:** in preview, a change made there (a task's state, a box ticked) could not be undone: Undo and Redo were off and Ctrl+Z did nothing; they work, and the page shows the text as it is after any change. ([Notes](README.md#notes))
- **Fixed before release:** a block's drag grip stayed where it was while the note scrolled, over other words; it follows to the block under the pointer, or hides. ([Notes](README.md#notes))

### For developers

- Tests: the links test reads a note's links without the escaped ones (`\[[` is no link).

## 0.63.26 — A pasted address, link or text (2026-11-29)

- **Added:** a web or mail address pasted alone in a note goes in as written and a small menu asks: **Link** (Enter) makes it `[example.com/page](address)`, its site and path as its words (the app reads no page: it is offline); **Keep as text** (Escape) leaves it. Pasted over words, it still makes them the link. ([Notes](README.md#notes))
- **Fixed before release:** a menu opened at a point (a note's right-click menu) and closed with Escape left the keys nowhere; they go back to where they were, the words being written. ([Notes](README.md#notes))

## 0.63.25 — Ctrl+F on the canvas again (2026-11-29)

- **Fixed before release:** Ctrl+F on a canvas (or in the Library) did nothing since a note's find was given the key: the app keeps its keys from the browser first, so the key read as taken everywhere; only a note's editor keeps it now. ([The interface, settings and keys](README.md#the-interface-settings-and-keys))

## 0.63.24 — Notes as notes apps show them (2026-11-29)

- **Added:** `<kbd>` is drawn as a key cap in a note (`<kbd>Ctrl</kbd> + <kbd>P</kbd>`), and in live mode the simple tags (kbd, u, sup, sub, mark, s, del, ins, small, b, strong, i, em, span) show their words as the tag draws them, the tags hidden while the cursor is out of them. ([Notes](README.md#notes))
- **Fixed before release:** in live mode, brackets with no address and no `[name]: address` in the note (`[words]`, an escaped `\[[words]]`) were drawn as a link with their brackets hidden; they are words, as in preview and notes apps. An escaped `\[[link]]` no longer counts as a link in the Library (Links, Linked from). ([Notes](README.md#notes))
- **Fixed before release:** a press on a task state's icon in preview did nothing; it lists the states, as in live mode. The list of states (To do, Done and 23 more) was taller than the window: a long list to choose from opens in two columns of one-line rows, and To do and Done show their marks. ([Notes](README.md#notes))
- **Changed:** the Library's Details button, the viewer's and a file panel's Properties buttons and the sort's direction show they are on as every pressed button does, filled with the accent (they had a thin ring). ([The Library](README.md#the-library))

## 0.63.23 — Diagrams full size (2026-11-29)

- **Added:** a diagram in a note opens full size, to zoom (buttons, + and −, the wheel) and pan (drag), as a picture does: from the button in its corner in live mode, or a click on it in preview; the arrows go to the note's other diagrams, Escape closes. ([Notes](README.md#notes))
- **Added:** the line numbers of code blocks (the button in a block's corner, or Settings > Notes) number them in preview too. ([Notes](README.md#notes))
- **Fixed before release:** the Note styles sample (Settings > Notes) showed the browser's checkboxes; its task boxes are the app's, as in a note. ([Notes](README.md#notes))
- **Added:** grammar and spelling as you write (offline) is in the backlog, low priority (B41).

## 0.63.22 — Shorter Library choices (2026-11-29)

- **Changed:** the Library bar's choices are shorter: All (was All items), and the orders Newest, Oldest, Largest, Smallest, Widest, Narrowest, Tallest, Shortest, Favourites and Most or Fewest canvases (without “first” and “On”). ([The Library](README.md#the-library))
- **Fixed before release:** in a window of about 970 to 1280 px, the Library bar's Slideshow and Details buttons sat under New note and Pins in the top-right corner (the bars kept room for one corner button, not three or four). ([The Library](README.md#the-library))

## 0.63.21 — A tidier notes renderer (2026-11-29)

### For developers

- Notes renderer (`src/markdown-editor/render.ts`): a `%%` comment block is matched by one `case` only (it was in a later list too, unreachable, and esbuild warned of the duplicate); nothing changes in what a note shows.

## 0.63.20 — Card titles in capitals (2026-11-29)

- **Changed:** every card's title is in small capitals, in one rule for the whole app: the Settings cards, the cards beside a file (Properties, Tags, Folder, Linked from, Links, Footnotes…), the library's sidebar sections, the tags panel, the workspace menu and the styles tabs; Show the properties in the note sits at the right end of the Properties title. ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **Changed:** a note's properties are laid out as notes apps lay them out: one name column for every row and values of one width (a row without × keeps its place); room between the properties and the note's first line. ([Notes](README.md#notes))
- **Fixed before release:** a Pins window grows from any side or corner as wide as a file's panel on the canvas (it stopped at 480 px); room between the pin, the source's icon and its name in its title. ([Pins](README.md#pins))
- **Changed:** an icon and its words in one control (buttons, the viewer's Library, the sidebar's rows, the canvas name, Pins' source, chips) have one room between them and at the control's ends, across the app. ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **Changed:** with the viewer's controls hidden, they come back only when the pointer is about as near the edge as they are tall (it was 90 px in); a note's header then waits at the bottom, as its own toolbar is at the top. ([The Library](README.md#the-library))
- **Changed:** a note's toolbar is quieter: Undo and Redo, the mode as one list (Live, Source, Preview), Bold and Italic, then a Format list (Strike, Highlight and its colours, Code, Link, Clear formatting) and an Insert list (Heading, List, Quote, Callout, Code block, Math, Table, Diagram, Divider, Picture, Video, Audio, File); what is chosen acts on the words selected. Undo and Redo are no longer in the note's right-click menu. Video, Audio, File (a link) and Diagram (Mermaid) are in the Insert list and the / menu too. ([Notes](README.md#notes))
- **Added:** callouts as notes apps draw them: each type's icon and colour in its title (note, abstract, info, todo, tip, success, question, warning, failure, danger, bug, example, quote, and the names that mean them; a type of one's own looks as a note), a title with its words' formats, `[!type|meta]` kept; `-` starts one folded and `+` open, an arrow at its title's end folds and opens it, in live mode and the preview; Insert > Callout lists the types with their icons; a callout's icon and title keep the app's room between an icon and its words, and its card its old spacing. ([Notes](README.md#notes))
- **Added:** task states as notes apps' themes draw them: a box's character gives the item its icon in its colour (in progress `/`, cancelled `-`, forwarded `>`, scheduled `<`, question `?`, important `!`, star `*`, quote `"`, location `l`, bookmark `b`, information `i`, savings `S`, idea `I`, pros `p`, cons `c`, fire `f`, key `k`, win `w`, up `u`, down `d`, draft, open and merged pull requests `D` `P` `M`), in live mode and the preview; a press on the box, or Task state in the right-click menu, changes it. ([Notes](README.md#notes))
- **Added:** comments as notes apps write them: `%%words%%` in a line or a `%%` block across lines, faded while writing, left out of the preview and the note's cards, their links and tags counting for nothing; Ctrl+/ makes the selection (or the line) a comment or takes one off. ([Notes](README.md#notes))
- **Changed:** a text file (not a note) takes the whole width with its lines numbered; a note in Source mode shows line numbers beside its lines. ([Notes](README.md#notes))
- **Fixed before release:** in a note: a table cell being edited was squeezed to a sliver while the outline was open (the outline's room went to every editor in the note); words in Preview could not be selected; a folded callout's “…” and Source mode's line numbers kept the light theme in dark mode (a folded callout now shows its title alone); the outline's shadow is short; zoom made the toolbar, outline and the note's own controls bigger (now the words only); a small picture's tools no longer reach under the outline. ([Notes](README.md#notes))
- **Changed:** in a note, a plain click on a link puts the cursor in it to edit its words (from any line); Ctrl+click (⌘ on a Mac) follows it. ([Notes](README.md#notes))
- **Fixed before release:** a link followed with the pointer on it opened its preview afterwards, over the canvas or file it went to (a canvas link showed “No note is named…”); a canvas link has no preview; the “No note is named” box is as tall as its words. ([Notes](README.md#notes))
- **Added:** line numbers in code blocks: a button in a block's corner, before Copy, numbers the lines of every code block in every note; kept (Settings > Notes, Line numbers in code blocks). ([Notes](README.md#notes))
- **Changed:** New note is a button of its own at the top right, beside Pins, in every view (from a canvas it opens the Library on the new note); it was the Import menu's last row. ([Notes](README.md#notes))
- **Added:** Replace… on a link or an embed in a note: in a picture's or a video's tools (before Remove), the right-click menu and the selection bar (before Clear formatting); another file of the library takes its place, the link keeping its words, size and style. ([Notes](README.md#notes))
- **Fixed before release:** a picture's tools in a table cell vanished on the way to them: over a picture on the cell's first line they were cut off by the cell (the cell above took the pointer), and the gap between picture and tools dropped them. ([Notes](README.md#notes))
- **Fixed before release:** Ctrl+F written in a note went to the Library's search box (the app's own Ctrl+F ran after the note's find had opened); a note's find keeps it. ([Notes](README.md#notes))
- **Changed:** Clear formatting finds the formats itself: with nothing selected it takes the format round the cursor off; the right-click menu offers it when there is one there. ([Notes](README.md#notes))
- **Fixed before release:** switching to Preview opened the page at its top, or jumped as its pictures loaded; it opens at the cursor's block, at the height the cursor had, and stays there while pictures and diagrams load. Going back to Live or Source from Preview opens the words at the place being read (it jumped to where writing was left). A picture's Markdown being edited is on its own line, the picture under it (it sat beside it). A click on a picture in Preview shows it full size (as live mode's button does; a picture in a link still follows it). A callout's title in Preview had a paragraph inside it (big gaps round the title; footnotes in Preview were affected too); it is drawn as live mode draws it. A small picture's hidden tools no longer pop up over the words above it; while its Markdown is edited they sit under it. Diagrams are drawn by Pele (as the newest notes apps draw them: rounded, curved, no shadows), in the app's theme, colours and font as notes apps draw them (soft boxes, arrows in the text's colour), following light and dark at once (they were drawn dark on a light page when the system was dark); Mermaid's syntax is unchanged. A note's task boxes are the app's checkbox (its tick, size and states), with Note styles' colour and roundness; the notes editor no longer draws its own tick. Ctrl+F in Preview finds in its page (the same find bar, without replace) instead of going back to Live; callout cards have one spacing in both modes. ([Notes](README.md#notes))
- **Added:** every menu of the app colours its actions by family, their words and icons: green what makes (Add, New, Insert, Duplicate, Restore), blue what goes through the clipboard (Copy, Cut, Paste), amber what moves (Move, Send, Bring, Organize), violet what hides (Hide, Lock, Encrypt, Conceal), and red what takes away (Delete, Remove, Empty). ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **Changed:** beside the viewer, the details panel has one line between them, no frame round it.
- **Changed:** the Library's viewer and its details panel have square corners: they fill the page edge to edge. ([The Library](README.md#the-library))
- **Changed:** icon buttons have one colour per state across the app: quieter than the text at rest, as the text under the pointer and when pressed or open, fainter (still seen) when they cannot be used; a pressed button's edge is as thin as its other states. ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **Changed:** a text field's edge is soft at rest and full under the pointer, in every part of the app. ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **Changed:** a text field in use has a thin ring on its own border, in every part of the app (it had a thick one outside it). ([The interface, settings and keys](README.md#the-interface-settings-and-keys))
- **Fixed before release:** properties shown at the top of the note went back to the details when the note was opened again. ([Notes](README.md#notes))

### For developers

- Styles: edges and rings come from one set of tokens in `:root`: widths `--line-w`, `--ring-w-field`, `--ring-w`, `--ring-w-strong`, `--ring-offset`, `--ring-offset-far`; menu families `MenuItem.tone` / `toneOf` (from the label's first word) with `--tone-create`, `--tone-remove`, `--tone-clipboard`, `--tone-move`, `--tone-privacy`; icon and words in one control `--pair-gap` (between) and `--pair-pad` (at the ends); one edge width for a control in every state `--state-w` (a keyboard focus ring stays `--ring-w`); icon button colours `--icon-btn-rest`, `--icon-btn-hover`, `--icon-btn-active` and `--icon-btn-disabled` (opacity); colours per state `--edge-rest`, `--edge-hover`, `--edge-focus`, `--edge-active`, `--edge-unfocused`; an edge's strength per theme `--edge-a-rest`, `--edge-a-hover`. Every border, outline and ring of the app and of the notes editor (`--me-line-w`, `--me-ring-w`) uses them; `check:tokens` has a `line` count (a width in px on a border, outline or ring fails it).
- Diagrams: Pele 1.13.0 (MIT, no dependencies) replaces Mermaid; its colours are `--pele-*` set from the theme in `styles.css`; the single file is about 4.5 MB smaller; the offline check's Mermaid-only rules are gone (the build keeps its escape of a product name in the diagram grammar's keywords).
- CI: a Views open step (`tests/e2e/opens.spec.ts`, in the smoke group) opens a note in each mode with its find, so a view that throws while it is made fails the build.
- Tests: the viewer's fade test reads the header's opacity (Back sits in it now), not Back's own; the notes properties test opens the note again with them at its top.

## 0.63.19 — canvast's own Markdown editor (2026-11-28)

- **Changed:** notes are written in canvast's own Markdown editor, in place of the rich text editor: live mode shows a note as it reads while you write (its marks only where the cursor is, pictures, task boxes and tables drawn in place), source mode shows the Markdown as written, preview mode draws the page; Settings > Notes > Notes open in sets the default and each note's toolbar switches (Ctrl+E: preview and back). What is saved is exactly what was typed (B37). ([Notes](README.md#notes))
- **Changed:** in live mode the lines being written show their marks once the note has been clicked into (links, wiki links and highlights only under the cursor); code blocks are cards with their language and a Copy button, `> [!note]` callouts are coloured cards, tables are edited in place (Tab, Enter, add a row or a column), and selected words get a bar with Turn into and the formats. Source mode shows the Markdown styled as it reads. (B37) ([Notes](README.md#notes))
- **Added:** math (`$…$`, `$$…$$`) and Mermaid diagrams drawn in notes; a `[[link]]`'s note opens in a popover to read and write in (or to make it); a right-click menu (link, highlight colours, cut, copy, paste, callouts, select all, undo, redo); folding of headings, lists and callouts; Vim keys as a setting; a guessed language for code blocks that name none; tables' columns resized and dragged; `@` Date… and `/Page` (B12). ([Notes](README.md#notes))
- **Changed:** a page pasted into a note becomes Markdown (a notes app's front matter, embeds and pictures too); a web address or a `[[link]]` pasted over words makes them the link; pictures pasted, dropped or chosen go on a line of their own. ([Notes](README.md#notes))
- **Removed:** rich text notes and the editor styles: a `.note.html` file is now a page of the library, not a note. ([Notes](README.md#notes))

### Before you update

- Rich text notes (`.note.html`) no longer open as notes: they stay in the library, with their name and folder, as pages. Fonts, colours, sizes and alignment in notes are gone with the rich text editor (Markdown has none).
- Settings removed: Editor style in the library and on a canvas, Markdown shortcuts, and When a note's formatting does not fit its file.

### For developers

- `src/markdown-editor/`: a package like the colour picker (ADR 0209), on CodeMirror 6 and Lezer (bundled, MIT): `npm run check:markdown-editor` (CI) keeps it free of the app. `suneditor` is no longer a dependency; `note-markdown.ts` and the old markdown round-trip helpers of `note-file.ts` are gone.
- Tests: `notes.spec` rewritten for the new editor; `markdown-editor.test.ts` (renderer, typed signs); desktop, contrast and notes shots follow the new selectors.

## 0.63.18 — Tests settled for the resize work (2026-11-27)

### For developers

- Tests: folder rows are pressed on their name in the organize spec (Pin and More sit over the name's end under the pointer); the every-kind snap test waits for a still selection box and checks a whole note's card by its side alone (its height follows its words).

## 0.63.17 — A small box resizes from its corners (2026-11-27)

- **Fixed:** a press on a corner handle of a small box (a text a line high, anything under about 36 px on the screen) turned it instead of resizing it, for every kind of object: a resize handle now always resizes, and a press past the corner still turns. ([Keyboard and pointer reference](README.md#keyboard-and-pointer-reference))

## 0.63.16 — A selected folder's count readable under the pointer (2026-11-27)

- **Fixed before release:** a selected folder's count under the pointer drops its pill, which made its number too faint in the light theme. ([Folders and tags](README.md#folders-and-tags))

### For developers

- Tests: the folder test clicks a row on its name (Pin and More sit over the name's end under the pointer); the panel parts check takes the chooser in a title (a Pins window's) as part of it; the every-kind snap test says how a drag ended and which kind had no box.

## 0.63.15 — One resize rule for every kind (2026-11-27)

- **Changed:** what may stretch on a resize is one rule for every kind of object: shapes, sheets and note cards stretch, turned or not (along their own sides), and pictures, videos, other files and pen strokes keep their proportions. ([Keyboard and pointer reference](README.md#keyboard-and-pointer-reference))
- **Fixed:** a turned picture, text or player now snaps by its corners as a shape does (its own corners, turned with it); before, only shapes and upright boxes had them. ([Keyboard and pointer reference](README.md#keyboard-and-pointer-reference))
- **Fixed before release:** a panel's resize edge lights up as a thin line on the edge under the pointer, not a bar inside it that looked like a scrollbar (in a Pins window too). ([Pins](README.md#pins))

### For developers

- `stretchable(o)` (`doc/model.ts`): the one rule of what a resize may stretch. `shapeOnScreen` gives every kind but a pen stroke its corners from `itemCorners`, and `cornerIn` turns them exactly; `stretchTurned` serves turned cards too.
- The every-kind snap test covers a picture from the library, a note card, a text and a GIF.

## 0.63.14 — A folder's count readable under the pointer (2026-11-24)

- **Fixed before release:** a folder row's count, which now stays under the pointer, takes the row's text colour there, so it reads on the hovered and the selected row in both themes. ([Folders and tags](README.md#folders-and-tags))
- **Docs:** the two Pins pictures show the title's pin and the list's button. ([Pins](README.md#pins))

## 0.63.13 — Pictures keep their proportions when resized (2026-11-24)

- **Changed:** a picture, a video or any other file keeps its proportions when resized by its handles, a corner or a side; shapes and sheets stretch as before, and a note's card is laid out again to its new shape as before. A picture is still stretched with its sheet when pinned to scale. ([Keyboard and pointer reference](README.md#keyboard-and-pointer-reference))
- **Fixed before release:** 0.63.11's turned picture stretching along its own sides is taken back (pictures keep their proportions).

## 0.63.12 — One scrollbar in a Pins window (2026-11-24)

- **Fixed before release:** a Pins window showing the library had a second, large scrollbar of its own beside the library's: the window itself no longer scrolls, only what it shows. ([Pins](README.md#pins))

## 0.63.11 — A turned picture resizes as a shape does (2026-11-24)

- **Fixed:** a picture with any turn, even one too small to be seen, kept its proportions when resized by a corner and did not snap, while a shape in the same state did: a picture now stretches along its own sides as a shape does (one rule for both), and a box turned less than half a pixel over its size snaps to other objects again. ([Keyboard and pointer reference](README.md#keyboard-and-pointer-reference))

### For developers

- `stretchTurned` (`doc/edit-ops.ts`) takes the object already stretched in its own coordinates, so paths and pictures share it; the resize decides "may stretch" by one rule for both (the box's turn is the object's own).

## 0.63.10 — Pins title and list spacing (2026-11-24)

- **Fixed before release:** a Pins window's title is its filled pin, then what it shows, with room between them; the boards in its list (and in Place on…) stand apart instead of touching. ([Pins](README.md#pins))

## 0.63.9 — Pins title on one row (2026-11-24)

- **Fixed before release:** a Pins window's title is one row again (its button no longer spilled into the Hide button's name), and its list takes the app's type and spacing. ([Pins](README.md#pins))

## 0.63.8 — A Pins window chooses from its title (2026-11-24)

- **Changed:** what a Pins window shows is chosen from its title (*Pins: Board 1 › Canvas 1*), not a row of its own under it, so its canvas has that room: the list is the app's own list of canvases (a search over them, the boards folded, as Place on…), then the library (Whole library, the five folders shown lately (with **Clear the recent folders**) and Choose a folder…), in the app's own type and spacing; no repeated words under each row. ([Pins](README.md#pins))

### For developers

- `openPickList`, `pickRowHtml`, `pickActionHtml` (`ui/board-filter.ts`): the one chooser of canvases with a filter, opened as a menu; Place on… and Pins share it. Command `pins.clearRecent`.

## 0.63.7 — A folder row's Pin and More back, before its marks (2026-11-24)

- **Fixed:** a folder row's Pin button is back under the pointer (0.63.6 had put pinning in More only): Pin and More come just before the row's marks, branch and count, over the end of its name, which is cut shorter for them; the marks and count stay, in their order, with no gaps. ([Folders and tags](README.md#folders-and-tags))

### For developers

- `canvasPickHtml` (`ui/board-filter.ts`): the one list to pick a canvas from, by board (Place on…, next a Pins window).

## 0.63.6 — Folder rows without gaps (2026-11-24)

- **Changed:** a folder row's marks, branch and count sit together at its end again, with no space kept between them; under the pointer only its ⋯ takes the count's place, and pinning a folder is in that ⋯ (Pin to top), as on a touch screen, not a second button on the row. ([Folders and tags](README.md#folders-and-tags))

## 0.63.5 — A folder row keeps its place under the pointer (2026-11-24)

- **Fixed:** under the pointer a folder row's marks (concealed, pinned) disappeared and its name and branch mark moved aside for the Pin and More buttons: the row's end is now kept for its count, which Pin and More take over under the pointer, in the same place; nothing else on the row moves, and a long name is cut with …. ([Folders and tags](README.md#folders-and-tags))

## 0.63.4 — The Library fills in what is seen first (2026-11-24)

- **Changed:** while the Library scrolls, the pictures of the cards in view are asked for first, then those just outside it (they were asked for top to bottom, all at once, so cards above the view could keep the visible ones waiting) (B2). ([The Library](README.md#the-library))

### For developers

- `bench-library.mjs --scroll` also times dragging a picture between a Pins window and the canvas, with its long tasks and a script profile.
- `tiles.spec.ts`: the dense-zoom preview tests wait for the load's tile set to be built (the same race as before: two fixed frames were too few on a slower machine).

## 0.63.3 — Smoother Library scrolling, panel resizing and dragging (2026-11-24)

- **Fixed:** the Library at small thumbnail sizes scrolled at about 25 frames a second, and dragging a panel's edge lagged: the page restyled its thousands of cards at every change. A panel being resized now sets its own width (not a value every card inherited), and the stylesheet no longer asks the whole page questions (`:has()`): the code that changes a state sets a class instead. Dragging items between a Pins window and a canvas no longer restyles the whole app as it starts and ends (B2). ([The Library](README.md#the-library))

### For developers

- `ui/class-when.ts` (`classWhen`: a class on one element kept true about a few watched ones), `slotState` for thumbnails, `markOffParts` for form rows; 38 of the 39 `:has()` rules replaced by classes. `check:tokens` fails on a new `:has()` unless its line says why (`/* has-ok: … */`); the one left is inside an open note only.
- `bench-library.mjs --scroll` also drags each panel's edge and says where the time goes.

## 0.63.2 — The Library's viewer in a module of its own (2026-11-24)

### For developers

- The Library's viewer (an item large, a note in its place, zoom, the filmstrip, the slideshow: about 940 lines) moved from `ui/assets-view.ts` into `ui/library-viewer.ts` as `mountLibraryViewer(ctx)`: what it reads of the Library is a typed `ViewerCtx` (getters on the Library's own variables, setters where it writes them), what the Library reads of it is what it returns. Moved by the TypeScript checker's references, not by text; nothing changed in what it does (B34, in part).

## 0.63.1 — The masks and gaps actions in modules of their own (2026-11-24)

### For developers

- The canvas actions' Masks and Gaps groups moved from `app/actions.ts` into `app/actions/masks.ts` and `app/actions/gaps.ts`, with the selection helpers they share in `app/actions/shared.ts`; moved as they were, `actions.ts` exports them as before (B34, in part). The change map runs every group for `app/actions/`.

## 0.63.0 — A welcome in the desktop app, a lighter Library (2026-11-24)

The desktop app now opens on itself: a first start shows canvast with a welcome card over it, instead of a system message box. The Library's folders start folded so a big library opens quickly, Pins gets its pin, and settings are no longer undone by another tab.

### Highlights

- **A welcome in the app itself:** a first start (or a missing workspace folder) shows canvast, dimmed, with its logo, tagline and the choices: new workspace, open a folder, recent ones. ([Switching workspaces](README.md#switching-workspaces))
- **Folders start folded:** a library of many folders opens quickly, the folders you open stay open, and the path to the folder in view always shows. ([Folders and tags](README.md#folders-and-tags))
- **Pins has a pin:** its button and commands show a pin. ([Pins](README.md#pins))
- **Settings kept across tabs:** a setting changed in one tab is no longer undone by another.

### Before you update

- The Library's folder tree starts folded once: open the folders you use, and they stay open.

## 0.62.4 — More modules out of the big files (2026-11-23)

### For developers

- The desktop session (sharing, hidden media, closing, long writes) moved from `app/main.ts` into `app/desktop-session.ts`, and the tools' geometry (rotate zones, corners, snapping, resize handles) from `interaction/tools.ts` into `interaction/tool-geometry.ts`: moved as they were (B34, in part).

## 0.62.3 — Folders start folded; a pin for Pins (2026-11-23)

- **Changed:** the Library's folders start folded, so a library of many folders opens quickly; the folders you open stay open (remembered on this device), and the folders that lead to the one in view always open (B35). ([Folders and tags](README.md#folders-and-tags))
- **Changed:** Pins shows a pin, its button and its commands (B36). ([Pins](README.md#pins))

### Before you update

- The Library's folder tree starts folded once: open the folders you use, and they stay open.

## 0.62.2 — Settings kept when two tabs change them (2026-11-23)

- **Fixed:** a setting changed in one canvast tab could be undone by another tab saving its own older copy of every setting: a save now writes only the settings it changed (B24, in part). ([Your workspace and data](README.md#your-workspace-and-data))

### For developers

- `SettingsStore.save(keys)` merges the keys changed into what is stored. Unit test: two stores on one storage keep each other's changes.

## 0.62.1 — A welcome page in the desktop app (2026-11-23)

- **Changed:** the desktop app's first start (and a start whose last workspace folder is gone) shows the app itself, on an empty canvas kept in memory only, with a welcome card over it (its logo, **New workspace…**, **Open a folder…**, the recent workspaces and **Quit**), instead of a system message box. ([Switching workspaces](README.md#switching-workspaces))

### For developers

- `tiles.spec.ts`: the sub-pixel pan and edit tests count tiles once the load has settled too (the same race as 0.62.0's fix: a slower machine still building the load's tiles counted them as the pan's).
- The welcome window loads the app in a session kept in memory (no partition on the disk), with its own bridge (`desktop/welcome-preload.ts`: the choices, and the one taken); the card is `src/ui/welcome-screen.ts`, the lock screen's look. A desktop test starts with no workspace, sees the app behind the card, and quits from it.
- Backlog: B35 (the Library opens without expanding every folder), B36 (a pin icon for Pins), both asked by the owner.

## 0.62.0 — Pins, comic pages, and an AppImage that runs anywhere (2026-11-23)

Pins keep your references in sight while you work: any canvas, or a folder of the library, in a simple window above every view, the Library and PhotoCraft too, drawn by the canvas's own engine and working as the canvas does. Comic pages get their panels, gutters and styles, and the Linux AppImage now starts on systems without the FUSE library and describes itself to app catalogs.

### Highlights

- **Pins:** `Shift+R` pins the canvas you are on in a window above every view; choose any canvas, or the library's pictures as its grid and viewer. Arrange, copy, paste and undo work there, over the Library and PhotoCraft too, and it can float live over other apps. ([Pins](README.md#pins))
- **Comic pages:** panels with their own handles, a knife to cut them, gutters you can widen, and page styles. ([Comic pages](README.md#comic-pages))
- **The AppImage runs anywhere:** it no longer needs `libfuse2`, and it carries a description and screenshots for app catalogs and software centres. ([Installation](README.md#installation))
- **The Library's viewer stays on a picture you save again** in PhotoCraft or another program, showing its new version.
- **Start from scratch leaves nothing behind**, and Esc closes a note wherever the focus is.

### Before you update

- The reference windows' moodboards become canvases, once, in a board named **Pins**: every picture where it was, flipped, turned and see-through as it was. The reference windows are replaced by Pins.

### For developers

- `tiles.spec.ts`: the tile counts are taken once the view has settled (a frame with nothing to do renders no tile), not after a fixed two frames, which on a slower machine counted part of the load's own build.

## 0.61.64 — First modules out of the canvas start-up (2026-11-23)

### For developers

- The AI agent link as the person sees it (its confirm dialog, chip, pointer and activity list) moved from `app/main.ts` into `app/agent-presence.ts`, and the screenshot into `app/take-screenshot.ts`: moved as they were, nothing changed in what they do. The rest of the split is B34.

## 0.61.63 — Pins: paste, a live float, a touch menu (2026-11-23)

- **Added:** a picture copied in another app and pasted in a Pins window goes into the library and in the middle of the window, over any view (PhotoCraft's too). ([Pins](README.md#pins))
- **Changed:** Float over other apps shows the window live: the floated picture follows the canvas as it changes. ([Pins](README.md#pins))
- **Changed:** a finger held still on a Pins window's canvas opens its short menu, the one of a right click. ([Pins](README.md#pins))
- **Docs:** Pins is a simple reference view: writing and editing text, the list under the pointer and search are the main canvas's, by design. ([Pins](README.md#pins))

### For developers

- ADR 0208 revised to what Pins is now (the view in use over any view, the second Library, the live float, paste).
- Tests: the main view does not move with a key held in Pins (`pins.spec.ts`); over PhotoCraft, a press in Pins takes the keys back from its frame, Ctrl+A, Delete and Ctrl+Z act there, and its picture is drawn (`photocraft.spec.ts`).
- Desktop bridge: `floatWindow` answers its window's id, `floatFrame(id, picture)` sends it a new picture.

## 0.61.62 — Packaging cleans up after itself (2026-11-23)

### For developers

- `package-desktop.mjs`: everything a run makes outside `dist-package/` (icons, the checks' workspaces, the AppImage its check unpacks to run, a few hundred MB each) is in one temporary folder, deleted however the run ends; the unpacked AppImages were left in the system's temporary folder after every run.

## 0.61.61 — Start from scratch leaves nothing behind (2026-11-23)

- **Fixed:** Start from scratch could leave canvast's settings behind: a save timed just before (the panels' places, a setting) was written again between the deletion and the reload. Nothing of canvast is written until the page has reloaded. ([Your workspace and data](README.md#your-workspace-and-data))
- **Docs:** the Pins picture shows the Library's grid in the window. ([Pins](README.md#pins))

### For developers

- `pins.spec.ts`: the viewer's menu closes with its row (no Escape after it, which closed the viewer and left the test waiting for its back arrow).

## 0.61.60 — A Pins window sizes smoothly (2026-11-23)

- **Fixed before release:** sizing a Pins window made its canvas again and drew it at every step, so the grip lagged: its picture stretches while it is sized and is drawn again once it rests. ([Pins](README.md#pins))

## 0.61.59 — A Pins canvas works over every view (2026-11-23)

- **Fixed before release:** over another view (PhotoCraft, the Library), a Pins window's canvas refused its commands (undo, redo, F, Delete: they asked for the canvas view), PhotoCraft kept the keys after a press in the window, and its pictures stayed empty boxes (a picture that finished loading redrew only the main canvas). ([Pins](README.md#pins))

## 0.61.58 — The viewer stays on a picture saved again (2026-11-22)

- **Fixed:** a picture open in the Library's viewer (or a Pins window's) and saved again, in PhotoCraft or another program, closed the viewer back to the grid: the viewer stays and shows the new version. ([The Library](README.md#the-library))

## 0.61.57 — The menu rows of a Pins window's pictures act (2026-11-22)

- **Fixed before release:** the right-click rows of a Pins window's pictures (favourite, copy, open elsewhere) did nothing: the press on the menu row counted as leaving the window. A press in a menu or dialog no longer changes which Library is in use. ([Pins](README.md#pins))

## 0.61.56 — A short canvas menu and no Keep it tidy in a Pins window (2026-11-22)

- **Changed:** a Pins window's right-click menu keeps Copy, Copy file, Paste, Duplicate, Bring to front, Send to back, Delete, Select everything and Fit everything in view; its Arrange menu has no Keep it tidy, and arranges there without a sheet. ([Pins](README.md#pins))

## 0.61.55 — The view tabs and Settings stay with a Pins viewer open (2026-11-22)

- **Fixed before release:** opening a picture in a Pins window's viewer hid the view tabs, the workspace menu and the Settings button, as the Library's full viewer does: only the Library view's viewer does that now. ([Pins](README.md#pins))

## 0.61.54 — Arrange only in a Pins window's Actions bar (2026-11-22)

- **Changed:** a Pins window's Actions bar has its Arrange only (no Adjust). ([Pins](README.md#pins))

## 0.61.53 — Keys stay in the Pins window in use (2026-11-22)

- **Fixed before release:** keys typed while a Pins window was in use also reached the main canvas (its tools, copy and cut of its selection, bookmarks, view history, Zen, Find), and a pinned canvas over another view (the Library, PhotoCraft) took none. The window last pressed, showing a canvas or pictures, has the canvas's keys over any view; the main view's stand down until it is pressed again. ([Pins](README.md#pins))

## 0.61.52 — A Pins window's folder as the Library's grid first (2026-11-22)

- **Changed:** a folder (or All pictures) in a Pins window shows first as the Library's own grid of its pictures, smallest cards, no bar, sidebar or details; a double-click opens the viewer, whose back arrow returns to the grid. A card's right-click menu is the short one of the viewer. ([Pins](README.md#pins))

## 0.61.51 — The menu of a Pins window's viewer works (2026-11-22)

- **Fixed before release:** the right-click menu of a Pins window's viewer (favourite, copy, open elsewhere) refused with "This works in the Library" while the Library view was not shown: each Library (the Library view, and each Pins window's) gives its commands, and those of the one in use (the last pressed) run. ([Pins](README.md#pins))

### For developers

- `provideLibraryCommands` (`ui/assets-view.ts`): the Library's command providers (`library-panel`, `library-folders`, `library`) answer for the Library in use, under the same ids.

## 0.61.50 — A shorter right-click menu in a Pins window (2026-11-22)

- **Changed:** right-clicking a picture in a Pins window's viewer offers what a reference needs: favourite, copy (the picture, its name, its file), Edit in PhotoCraft, open it in its app or file manager. Placing, organizing, hiding, renaming, downloading, exporting and deleting stay in the Library. ([Pins](README.md#pins))

## 0.61.49 — No full screen or Place in a Pins window (2026-11-22)

- **Changed:** the library's viewer in a Pins window has no Full screen and no Place buttons. ([Pins](README.md#pins))

## 0.61.48 — The Actions bar floats in the Pins window (2026-11-22)

- **Fixed before release:** the Actions bar in a Pins window took a row of its own under the canvas, so the view moved each time it showed: it floats over the bottom of the canvas, as over the main one. ([Pins](README.md#pins))

## 0.61.47 — Pins: pictures in the library's own viewer (2026-11-22)

- **Changed:** a Pins window shows pictures of the library (All pictures, a recent folder, or **Choose a folder…**) in **the library's own viewer**: the picture large, its filmstrip, zoom and Fit, the slideshow and Place. The whole Library in the window is gone; the Library view keeps its own folder and look. ([Pins](README.md#pins))

### For developers

- `AssetsView.viewIn(scope)` and `mountAssetsView(…, { embedded })` as a viewer only: it saves no layout, its viewer does not close to a grid, its bar, sidebar, status bar and details are hidden.

## 0.61.46 — The Actions bar inside the Pins window (2026-11-22)

- **Changed:** while a pinned canvas is the view in use, the Actions bar (its Adjust and Arrange) is along the bottom of its Pins window, and the Adjust panel floats above every view, so both work over the Library, PhotoCraft or any view. ([Pins](README.md#pins))

### For developers

- `mountContextBar` returns its `wrap`, which `app/main.ts` places where the view in use is (`pins.barHost`); `PanelDock.everywhere(id, on)` floats a panel above every view for a while.

## 0.61.45 — The app starts again (2026-11-22)

- **Fixed before release:** 0.61.44 did not start: the Actions bar asked for the view in use before the main view was known. The main view is known from its start; its actions come after. ([Pins](README.md#pins))

## 0.61.44 — Pins: the Library itself, the Actions bar, smooth drags (2026-11-22)

- **Changed:** a Pins window shows **the Library itself** (its folders, search, cards and viewer) without its details panel, instead of a gallery of its own; its keys act only while you use it, and the Library view is left as it was. ([Pins](README.md#pins))
- **Added:** the Actions bar follows the view you use: on a pinned canvas it shows its Adjust and Arrange, and the Adjust panel adjusts what is selected there. ([Pins](README.md#pins))
- **Fixed before release:** dragging on a pinned canvas showed nothing until it was let go: every view of a canvas is now drawn again on the same changes (`follow`). ([Pins](README.md#pins))

### For developers

- `mountAssetsView(…, { embedded })`: no commands of its own, its window keys only while in use; the Library's look is the class `.library-view` (was `#assets-view`). `src/canvas/focus.ts`: `editorInUse`, `docInUse` (the view in use; the panels' open flags stay the main view's), `setBarActions` and `routedBarActions`; `barActionsFor` (`app/main.ts`) makes the Actions bar's actions for a view, `runLayout` takes one; `mountContextBar(…, onlyGroups)`. `createCanvasView().follow(editor)`. The Pins gallery (`pins/gallery.ts`), its large view and `pins.picture` are gone.

## 0.61.43 — A Pins canvas works as the main one; pictures large in the window (2026-11-22)

- **Fixed before release:** a pinned canvas could not be zoomed or panned, had no right-click menu and no tool cursor, and kept its own tools: it is now wired by the very function that wires the main canvas (its tools and keys, the wheel and pinch, the cursor, the menu, drops), and its tools are the ones the toolbar sets. ([Pins](README.md#pins))
- **Changed:** a double-click on a Pins gallery's picture shows it large in the window (zoomed and panned as a canvas is, F fits it), with the one before, the next, a slideshow and back to the gallery, instead of the Library's viewer. ([Pins](README.md#pins))

### For developers

- `wireCanvasView` (`app/main.ts`) wires every view of a canvas, the main one and each Pins window's: once per surface the class `.canvas-surface` (the canvas's look and cursors, no longer `#canvas`), the right-click menu and drops; per canvas shown the tools, `attachNavigation` (now with `active`), the cursor and, for a pinned view, `copyToolOptions` (`app/editor-state.ts`, `TOOL_OPTIONS`). Pins' `runView` shows a canvas or a picture on a page of its own; `pins.picture`. `AssetsView.openViewer` is gone.

## 0.61.42 — The README current, and canvast described for app stores (2026-11-22)

- **Added:** the AppImage carries an AppStream description (summary, features, licence, homepage and two screenshots), which app catalogs and software centres show (B32). ([Releasing and project scripts](README.md#releasing-and-project-scripts))
- **Fixed before release:** a Pins gallery's cards showed no pictures: they now show as the library's cards do, once loaded. ([Pins](README.md#pins))
- **Docs:** the README describes Pins, comic pages and Repair links in notes, with their keys and limits, and every picture is taken again from this version (B33). ([Pins](README.md#pins))

### For developers

- `desktop/canvast.metainfo.xml` is filled in with the version and its date by `scripts/package-desktop.mjs` and put into the AppImage at `usr/share/metainfo/`; a shot marked `store` in `tests/shots/manifest.ts` (`hero`, `library`) is also kept whole as PNG in `docs/screenshots/store/` (the `Screenshots` workflow's *store-shots*). `thumbSlots` (`ui/assets-view.ts`) shows a thumbnail slot's picture once loaded, for the Library and the gallery.

## 0.61.41 — Pins replace the reference windows (2026-11-22)

- **Changed:** the reference windows are now **Pins** (Shift+R): a window shows a canvas, or the library's pictures, with the canvas's and the library's own tools. Your moodboards became canvases of a board named **Pins**, once, every picture where it was. ([The Library](README.md#the-library))
- **Added:** a Pins window's More menu: its opacity on a slider, clicks through it, and (desktop app) float a picture of it above other apps. A picture dragged off the canvas onto a pinned canvas is placed there too. ([The Library](README.md#the-library))
- **Removed:** the reference window's own moodboards, gallery, large view and slideshow: Pins shows canvases and the library's cards and viewer instead.

### Before you update

- Moodboards are converted into canvases of a new board **Pins** at the first start; a grey look given in the old window is not kept.

### For developers

- `src/ui/reference-window.ts`, its commands (`reference.*`), its CSS and the setting `reference.windows` are gone; `pins/migrate.ts` reads `reference.boards` once. ADR 0207 is superseded by ADR 0208.

## 0.61.40 — A Pins window shows the library's pictures too (2026-11-22)

- **Added:** a Pins window shows, besides a canvas, a gallery of the library's pictures (all of them, or a folder's, chosen by its name): the library's own cards, its search, its viewer on a double-click (with its zoom and slideshow). A card dragged onto a canvas, or a pinned one, is placed there; so is a file from another app dropped on a pinned canvas. ([The Library](README.md#the-library))

### For developers

- `src/pins/gallery.ts`; the library's card markup is one function, `libraryCardHtml` (`ui/assets-view.ts`), for the Library and the gallery; `AssetsView.thumb` and `openViewer`; `LIBRARY_DRAG`; `session.placeAsset(…, into)` and `placeIn` / `takeDrops` (`app/main.ts`) place library items on any view of a canvas. The tools keep where a turn began in `data-last-turn`.

## 0.61.39 — The AppImage needs no FUSE library (2026-11-22)

- **Changed:** the Linux AppImage carries the newer static AppImage runtime: it starts on systems without `libfuse2` (B31). ([Installation](README.md#installation))

### For developers

- `scripts/package-desktop.mjs` builds the AppImage with electron-builder's static-runtime toolset (`toolsets.appimage: "1.0.3"`, runtime 20251108); the update address is written into it and checked as before.

## 0.61.38 — A Pins window draws its canvas (2026-11-22)

- **Fixed before release:** a Pins window stayed empty: its view read the document it shows before it had one. ([The Library](README.md#the-library))

## 0.61.37 — Pins: a canvas in a window above every view (2026-11-22)

- **Added:** **Pins** (Shift+R, or the button by Settings): a window above every view, the Library too, that shows a canvas of the workspace, chosen in it. It is the canvas itself, drawn and edited as in the main view (the same tools, keys, menus and undo); the canvas the main view shows is the same in both. It is a panel you move by its title and size from its corner, and it opens again after a reload. Text editing, the list under the pointer and search work in the main view for now. ([The Library](README.md#the-library))

### For developers

- `src/pins/pins.ts` (ADR 0208): the windows, on `createCanvasView`, `attachTools` (hooks from `toolHooksFor`) and `canvasActionsFor`; commands `pins.open`, `pins.show`, `pins.close`; setting `pins.windows`. The dock (`ui/panel-dock.ts`) gains `everywhere`, `height` and `remove(id)`. The old reference window stays in the command palette (`reference.open`) until Pins has its gallery. New spec `tests/e2e/pins.spec.ts` (group drawing).

## 0.61.36 — The canvas's commands follow the view in use (2026-11-22)

### For developers

- The canvas's actions are made for a view of a canvas (`canvasActionsFor(doc, editor, view, index, focus)` in `app/main.ts`) and the commands reach them through `src/canvas/focus.ts` (`addCanvasView`, `focusCanvasView`, `routedActions`): every command, key and menu row acts on the view in use. The tools take keys only while their view is in use (`ToolHooks.active`). With one view, nothing changes.

## 0.61.35 — Reference window spec: the red picture alone before F (2026-11-22)

### For developers

- The reference window spec moves both other pictures away before clicking the red one for the F cycle.

## 0.61.34 — The canvas engine in a module of its own (2026-11-22)

### For developers

- The canvas engine (spatial index, tile cache, density preview, item names, `renderNow` and the frame loop) moved as it was out of `app/main.ts` into `src/canvas/canvas-view.ts`: `createCanvasView(deps)`, made once for each view of a canvas (the main view now; a pinned one next). Nothing it does changed. `src/canvas/` runs every test group.

## 0.61.33 — F in a reference window is the canvas's own (2026-11-22)

- **Fixed before release:** F in a reference window did not go on to every picture as on the canvas: it is now the canvas's own cycle (the selected pictures in view; again, every picture; a new selection or a moved view starts again), shared code, not a copy. ([The Library](README.md#the-library))

### For developers

- `focusCycleOf` (`interaction/item-navigation.ts`) is the focus key's cycle for any view; the canvas's `createFocusCycle` and a reference window (`reference.focus`) use it. A window's `fit()` sets its view at once, for `reference.fit`, the 0 key and F.

## 0.61.32 — F fits in a reference window (2026-11-22)

- **Fixed before release:** F did nothing in a reference window over the canvas: the keymap sends it on as the canvas's own key for it (Ctrl+Space), which the window took for Space held to pan. It now fits the selected pictures, then every picture, as on the canvas. ([The Library](README.md#the-library))

## 0.61.31 — Reference window spec: the picture on top right-clicked (2026-11-22)

### For developers

- The reference window spec right-clicks the picture on top of the moodboard (the larger one dragged in covers the one before it).

## 0.61.30 — Reference window spec: a picture large enough to drag (2026-11-22)

### For developers

- The reference window spec drags a picture large enough that its middle is not on its corners' radius dots (a 30 by 40 picture's dots met in its middle: the drag rounded its corners).

## 0.61.29 — The canvas says what its last release ended (2026-11-22)

### For developers

- The canvas keeps the gesture its last release ended in `data-last-gesture`; the reference window spec says it, and how many were selected, when a drop off the canvas fails.

## 0.61.28 — Reference window spec: the picture selected before it is dragged (2026-11-22)

### For developers

- The reference window spec selects the picture before dragging it off the canvas (only what is selected moves; a drag from anything else draws the selection box).

## 0.61.27 — Escape closes a note still opening (2026-11-22)

- **Fixed before release:** Escape pressed right after a note was double-clicked open on the canvas, while its words were shown but it was still opening, did nothing: it now closes it as soon as it is open. ([Notes](README.md#notes))

### For developers

- A drop off the canvas keeps what it found in `body[data-dropped-off]`; the reference window spec says it.

## 0.61.26 — Diagnostics for two failing tests (2026-11-22)

### For developers

- `data-escape` also says when an Escape found no note open or its host hidden; the reference window spec picks the Select tool by the debug hook (a key pressed while the window has the focus stays in it) and says the tool and the moodboard's pictures when the drop fails.

## 0.61.25 — A paste in a reference window stays in it (2026-11-22)

- **Fixed before release:** a picture pasted in a reference window from another app was also pasted on the canvas behind it. ([The Library](README.md#the-library))

### For developers

- A file panel keeps why an Escape did not close it in `data-escape`; the Escape and the reference window specs say it, and what lay under the drop, when they fail. The styles registry test lists the kinds in their order.

## 0.61.24 — Tests of the reference window fixed (2026-11-22)

### For developers

- The reference window spec placed a picture by clicking a Library card under the window (it waited until its time ran out): it uses the command. In Firefox a script's paste has no clipboard data, so the files go in as a drop. The slider audit opens the window by its command (Shift+R stays in the Pattern panel's field). The styles registry test lists the comic kind.

## 0.61.23 — One line for the window's opacity (2026-11-22)

- **Fixed before release:** a reference window's Opacity strip had a heading over its one slider, saying the same thing on a line of its own: the strip is now its sliders alone (a double-click on a name still puts it back). ([The Library](README.md#the-library))

## 0.61.22 — Opacity sliders follow the mouse (2026-11-22)

- **Fixed before release:** a reference window's opacity sliders could not be dragged: the strip was made again at each step, under the pointer (as the Layers panel's once was, issue #2). Settings rows now take new values in place and are made again only when the rows shown change; a 3D view's settings that change what it shows too. ([The Library](README.md#the-library))

### For developers

- `mountSettings` returns `sync()`: the values again in the rows there (call it on every change, never `build()`). `sliderDragProblems(page, root)` in the harness drags every slider shown and fails one made again while dragged or not ending where it was let go; `components.spec.ts` runs it on the Pattern panel and a reference window's Opacity strip.

## 0.61.21 — The canvas's view keys in a reference window (2026-11-22)

- **Fixed before release:** W A S D and F did nothing in a reference window. On a moodboard, W A S D select the next picture that way (bringing it into view) and F fits the selected pictures, then every picture, as on the canvas; in a picture shown large, A and D go to the one before and after and F fits it again. Keys you rebound work there too. ([The Library](README.md#the-library))

## 0.61.20 — A reference gallery shows every picture the Library shows (2026-11-22)

- **Fixed before release:** some of a reference window's gallery pictures were blank though the Library showed them: it took only a thumbnail already stored, remembered when there was none, and left out custom thumbnails and art files' pictures. It now shows what the Library shows (a custom thumbnail, the stored one, one made as the Library makes it, an art file's picture, the file), tries again later, and names a picture it cannot draw. ([The Library](README.md#the-library))

## 0.61.19 — Opacity on a slider (2026-11-22)

- **Changed:** a reference window's opacity, and its selected pictures' on a moodboard, are set on sliders (with their numbers; a double-click puts them back) in an *Opacity* strip under its title, opened from *Opacity…* in the More menu or a picture's right-click menu, instead of four fixed steps; Alt and the wheel over its title change the window's too. A slider dragged is one undo step. ([The Library](README.md#the-library))

## 0.61.18 — A reference window's More menu, shorter, with the way to a moodboard (2026-11-22)

- **Changed:** a reference window's More menu starts with *Show a moodboard or folder…* (the list under the title, where moodboards are), and its order, picture size and opacity are one row each naming the choice, opening the others: the menu is a third as long. ([The Library](README.md#the-library))

## 0.61.17 — Place on the canvas works from a moodboard (2026-11-22)

- **Fixed before release:** *Place on the canvas* in a moodboard's right-click menu always failed (*has no option "board"*); from another view (the Library) it now goes to the canvas first. ([The Library](README.md#the-library))

## 0.61.16 — Find any folder for a reference window (2026-11-22)

- **Changed:** a reference window's list of what it shows no longer lists every folder of the library (thousands made it unusable): it lists the folders shown lately, and *Choose a folder…* finds any by its name in the Library's own folder chooser (its search and tree). ([The Library](README.md#the-library))

## 0.61.15 — Moodboards: pictures flipped, greyed, placed on the canvas; managed; windows folded and floated (2026-11-22)

- **Changed:** a reference window's board is now a **moodboard** (a board is the workspace's level). Each moodboard has its own ⋯ in the chooser (open in a new window, rename, duplicate, arrange, fit, save as a picture, delete), and *Manage moodboards…* lists them all. ([The Library](README.md#the-library))
- **Added:** on a moodboard, a right-click shows its pictures flipped (Shift+H, Shift+V), turned, grey or see-through (the files are never changed), brings them forward or back, arranges them in a grid, or places them on the canvas; pictures resize from any corner and can be dragged out onto the canvas; its undo outlives a reload; a moodboard can be saved as a picture in the library. ([The Library](README.md#the-library))
- **Added:** a reference window folds to its title (a double-click on it), turns see-through, lets clicks through, and in the desktop app floats over other apps (a snapshot, view only). The gallery sorts by date or name, shows small, medium or large pictures, and plays a slideshow; pictures dragged from it land on the canvas. ([The Library](README.md#the-library))
- **Fixed before release:** a picture shown large in a reference window is fitted in it (no scrollbar, the window no longer grows), zooms and pans, and its bar stays at the bottom. ([The Library](README.md#the-library))

### For developers

- `reference.look`, `.order`, `.arrange`, `.duplicateBoard`, `.export`, `.toCanvas`, `.window`, `.slideshow`, `.float`, `.manage`; the desktop bridge's `floatWindow`; `plainRowHtml` shared from `settings-view.ts`.

## 0.61.14 — Comic page styles; the Comic Panels guide leaves the Pattern panel (2026-11-22)

- **Added:** a comic page can be saved as a style (the Save button of its options): its shape, its panels' outlines (slanted cuts and turned gutters too), its gutter and border, in the Styles panel's *Comic pages* and the Panel tool's Layout list. Applied, it lays out a selected page that way (what is in its panels goes with them); chosen in Layout, the next page drawn takes its shape and panels. ([Comics and storyboards](README.md#comics-and-storyboards))
- **Removed:** the *Comic Panels* guide from the Pattern panel's list: the Panel tool makes comic pages now. Comic guides made before still open and change in the Pattern panel, and their saved styles still work. ([Comics and storyboards](README.md#comics-and-storyboards))

## 0.61.13 — A gutter's width grips show under the pointer (2026-11-22)

- **Changed:** on a selected comic page, the gutter under the pointer shows its width grips (drag one to widen or narrow that gutter alone): no click to choose it first. A click on its middle still keeps it chosen for the Gutter field. ([Comics and storyboards](README.md#comics-and-storyboards))

## 0.61.12 — Esc closes a note wherever the focus is (2026-11-22)

- **Fixed before release:** the first `Esc` after a note opened still did not close it when the focus was somewhere other than the canvas itself; from anywhere but a field, a dialog or another panel, it now closes the note when nothing, or only the note's card, is selected. ([Writing](README.md#writing))

### For developers

- `__canvastDebug.comicHandles()`: the selected comic page's handles on screen and the chosen gutter; the comic test clicks a gutter's handle where it is and checks it was chosen.

## 0.61.11 — A chosen gutter's width grips, Esc and the reference window fixed (2026-11-22)

- **Added:** a chosen gutter (a click on its middle handle) is drawn solid with a grip on each side: drag one to widen or narrow that gutter alone. ([Comics and storyboards](README.md#comics-and-storyboards))
- **Fixed before release:** the first `Esc` after a note opened from its card still did not close it in some styles: with only that card selected on the canvas, `Esc` now closes the note. ([Writing](README.md#writing))
- **Fixed before release:** a reference window reopened after a reload could show a gallery instead of its board (what it showed was kept half a second late); it is kept at once. Fields in floating panels take the theme's text size. ([The Library](README.md#the-library))
- **Fixed before release:** turning off *Keep file names* again left notes' path links to a tidied folder unchanged (the rename was reported before the move). ([Notes](README.md#notes))

### For developers

- The comic handles are worked out only with something selected (they cost every frame of a pan before); the theme audit leaves out icon-only buttons' text size.

## 0.61.10 — Comic page options without doubles, one gutter at a time (2026-11-22)

- **Changed:** the Panel tool no longer has its own Page size and Border: a page's shape is the sheet's Ratio, a panel's border the Appearance's outline (on the selected panels only; the tool's outline for a new page). A click on a gutter's middle handle chooses that gutter, and Gutter then sets its width alone. ([Comics and storyboards](README.md#comics-and-storyboards))

## 0.61.9 — Esc closes a note the first time (2026-11-22)

- **Fixed:** the first `Esc` after a note opened on a canvas did not close it: the focus was still on the canvas with the note's card selected, so it cleared the selection. A note now opens with the caret in its words; in the window, and with no focus anywhere, `Esc` closes it at once. ([Writing](README.md#writing))

## 0.61.8 — Comic panels with their own handles, a reference window of the theme, Esc in every note style (2026-11-22)

- **Changed:** comic panels have their own handles, as a balloon has: on each gutter a bar to move it (double-click: merge the two panels) and a handle at each end to turn it to any angle; the selected panel's corners move one by one. A cut shows only its line and the gutter it will leave until it is let go. Panels are their own kind (Layers, outline, no sheet handles) and follow their page when it is resized. ([Comics and storyboards](README.md#comics-and-storyboards))
- **Fixed before release:** the Panel tool's Gutter, Margin and Border fields always failed (*the value of Set a comic option is text*). ([Comics and storyboards](README.md#comics-and-storyboards))
- **Fixed before release:** the reference window now uses the theme's own parts: the Styles panel's chooser for what it shows (one menu: boards, all pictures, folders), its search field, the picture count by its title, the panels' spacing and corners at every density. ([The Library](README.md#the-library))
- **Fixed:** `Esc` did not close a note on a canvas in the editor styles that show a toolbar (the toolbar was taken for an open menu); it closes it in every style, in the panel and in the window. ([Writing](README.md#writing))

### For developers

- `check:components` now fails a floating panel whose header buttons are not `.layer-btn`, whose list button in the strip under the header is not `.pick-current`, or whose search field is not in `.layers-filter`; `themeProblems` (`tests/e2e/harness.ts`) checks every open floating panel at every density for corners and text sizes off the theme (`components.spec`). A test presses Escape in every notes editor style, in the panel and the window (`notes.spec`).

## 0.61.7 — Reference window controls and speed, notes' embeds follow renames, a knife for comic panels, Esc (2026-11-22)

- **Fixed before release:** the reference window's list of what it shows opened as a dropdown cut off beside the window; it is now a list inside the window, with the folders as a tree and a search. ([The Library](README.md#the-library))
- **Fixed before release:** the reference window lagged: it blurred the canvas behind it at every frame, built its board again at every change and read the whole library each time. It is now opaque, moves pictures in place, reads the library once and builds a gallery 200 pictures at a time. ([The Library](README.md#the-library))
- **Fixed before release:** keys and pastes in a reference window reached the canvas or the Library behind it (Ctrl+V pasted there); they now stay in the window, which has the canvas's controls on a board: wheel zoom, Shift+wheel and middle-button or Space pan, a box to select, arrows, Delete, copy, cut, paste, duplicate, undo and redo. ([The Library](README.md#the-library))
- **Fixed:** links like `![[Hard Edges.png]]` in notes did not follow a file renamed to its tidy name (`hard_edges.png`) in the desktop app: the item was renamed before the notes were told its old name. *Repair links in notes* now also repairs such links. ([Notes](README.md#notes))
- **Fixed:** `Esc` did not close a note open on a canvas (the editor took it); it closes it now, after the editor's own menus, and also from the canvas when nothing is selected. ([Writing](README.md#writing))
- **Fixed before release:** the Panel tool cuts as a knife: a line drawn at any angle across the page cuts every panel it crosses (Alt starts one on a gutter). ([Comics and storyboards](README.md#comics-and-storyboards))

## 0.61.6 — Reference window controls marked as view state (2026-11-22)

### For developers

- The reference window's source list and gallery clicks carry their `view-state` marks where `check:commands` reads them.

## 0.61.5 — A gutter of a comic page is the panels facing across it (2026-11-21)

- **Fixed before release:** on a comic page, the gutters of two rows that line up were taken as one, so a double-click between two panels merged nothing and a drag moved panels of another row; a gutter is now the panels that face each other across it (one panel above two still moves all three). ([Comics and storyboards](README.md#comics-and-storyboards))

### For developers

- Tests follow the new Panel tool key (the shortcut test changes Pen to Y) and the Links in notes card.

## 0.61.4 — Reference windows (2026-11-21)

- **Added:** reference windows: small windows over every view (the canvas, the Library, PhotoCraft) that keep references in sight. One shows a gallery (all pictures or a library folder, one large with the arrows), or a board saved with the workspace: drop pictures on it from the Library, drag them off the canvas or bring them from another app (they go into the library), move and resize them, pan and zoom. Several at once; they open again where they were. The button beside Settings or `Shift+R`. Hidden pictures show only while the hidden items do. ([The Library](README.md#the-library))
- **Fixed before release:** unit tests updated for closed-path adjustment shapes, the Panel tool's key and a comic sliver case.

### For developers

- `ui/reference-window.ts` ([ADR 0207](docs/adr/0207-reference-windows.md)), the `reference.*` commands, the `reference.boards` and `reference.windows` settings, `--z-reference`; tools' `droppedOff` hook.

## 0.61.3 — Comic pages, storyboard and comic guide options (2026-11-21)

- **Added:** comic pages: the **Panel** tool (`J`) makes a page of a chosen size laid out in panels that hold and clip what is drawn or placed in them; a drag across a panel cuts it in two with the gutter kept (Shift: straight), a gutter dragged moves the panels on both sides, a double-click on a gutter merges two panels. Its options (page size, way up, layout, gutter, margin, border) also change a selected page; the Sheets menu cuts and merges selected panels. ([Comics and storyboards](README.md#comics-and-storyboards))
- **Added:** the *Storyboard Frames* and *Comic Panels* guides have a **Page** size (A4, Letter, a comic book, manga, 16:9 and more, portrait or landscape, or custom) that gives their sheet its shape. Storyboards: a custom frame ratio and more ratios, notes beside the frames, gutters across and down apart, number boxes, a title block, safe areas and a cross or thirds in each frame. Comic panels: five more layouts, slanted gutters, right to left, a safe area. ([Comics and storyboards](README.md#comics-and-storyboards))

### For developers

- `doc/comic.ts` (panel geometry, unit-tested in `tests/unit/comic.test.ts`), `app/comic.ts`, `gen/pages.ts`; `container.comic` on a sheet ([ADR 0206](docs/adr/0206-comic-pages.md)); the `comic.setOption`, `comic.cutAcross`, `comic.cutDown` and `comic.merge` commands.

## 0.61.2 — Adjusted big pictures, note links that follow, pages filed with their PDF (2026-11-21)

- **Fixed:** a picture of more than 8 million pixels lost its adjustments when zoomed in on it (it was drawn as it is), and zoomed in so far that its pixels show one by one it lost its blur, sharpening, grain and pixelation; it is now adjusted at every zoom. ([Adjust](README.md#adjust))
- **Changed:** a closed path (drawn with the Path tool, a lasso, an edited shape) can be an adjustment shape too, and a shape made a path stays one. ([Adjust](README.md#adjust))
- **Fixed:** turning off *Keep file names* in the desktop app broke links to pictures in notes when the folders' spelling changed on disk too (`My Pictures` to `my_pictures`); every file the app moves or renames now has the links to it follow, and so do the items in a library folder that is renamed, moved or deleted. Two link updates no longer overlap and undo each other. ([Notes](README.md#notes))
- **Added:** *Repair links in notes* (Settings > Notes): links to pictures and files that find nothing are written again to the item they meant, by its name as written or as a disk spells it. ([Notes](README.md#notes))
- **Changed:** `Esc` closes a note, PDF or other file open in the panel or window on a canvas, as its ✕ does (asking about unsaved changes); the editor's own menus close first. ([Writing](README.md#writing))
- **Changed:** a PDF's page taken out with *Extract this page*, and pages or files imported from a ZIP or comic book, are filed in the folder the PDF or ZIP is in (in none when it is in none), not in no folder or the extracted frames' folder; *Extracted pages go to* (Settings > Saving to the library) chooses. ([ZIPs and comic books](README.md#zips-and-comic-books))

## 0.61.1 — ZIPs and comic books, a faster Library (2026-11-17)

ZIPs and comic books open in the Library, which also shows several folders at once, moves folders, scrolls more smoothly and names pasted pictures; big hidden videos play, and every button, menu and key now records in macros. It also brings AI agents, in alpha. This release replaces 0.61.0, withdrawn the hour it came out: it could make a sharing certificate that does not work.

- **Fixed:** a picture saved twice in a row from PhotoCraft could be kept twice (the second save replaced the version before the first, already gone: *Not saved: … is not in the library*); its saves now run one after another. ([PhotoCraft](README.md#photocraft))
- **Fixed:** about one sharing certificate in 256 could not be read (its random serial number began with a zero byte), so sharing on the local network failed for that computer; a certificate kept from before that cannot be read is made again, by the desktop app and the canvast tools. ([Sharing on the local network](README.md#sharing-on-the-local-network))

### Highlights

- **ZIPs and comic books** open in the Library and on a canvas: their files to look through and take out, or their pictures as pages turned with the arrow keys; password-protected ZIPs open too. ([ZIPs and comic books](README.md#zips-and-comic-books))
- **The Library** shows several folders at once (Ctrl+click, Shift+click), moves a folder into another, and scrolls more smoothly at small thumbnail sizes. ([Folders and tags](README.md#folders-and-tags))
- **Big videos:** a hidden video or sound of any size plays, and a video too big to import shows a frame of it as its picture. ([Hidden items and passwords](README.md#hidden-items-and-passwords))
- **Pasted pictures get a name** you choose (Settings > Saving to the library), and in the desktop app the Library lists each file by its name on disk.
- **Macros record everything:** every button, menu row and key is a command, so a macro records it and the command palette finds it. ([The command palette](README.md#the-command-palette))

### For developers

- `npm run release` stops unless `CI`, `Tests` and `Pan and zoom` all passed on the commit (before, only Pan and zoom), and the notes start from the last release people could download (a withdrawn one, back to a draft, is skipped).

## 0.61.0 — Every action a command, and AI agents, withdrawn (2026-11-17)

Every action of canvast is now a command with a fixed name, so the buttons, menus, keys, macros and, new in this release, an AI agent can all run it. Agents connect through the canvast tools on your computer, ask before anything risky, and show you where they work; this link is in alpha. ZIP archives and comic books open in the Library too.

### Highlights

- **AI agents (alpha):** turn on Settings > AI agents and an agent such as Claude Code can draw, arrange, tag and export for you; deleting and hidden items ask you first. ([AI agents](README.md#ai-agents))
- **See what an agent does:** its pointer goes to what it made or changed, a button by Settings shows when one is connected, and it lists what the agent did. ([Seeing what an agent does](README.md#seeing-what-an-agent-does))
- **Every action is a command:** each button, menu row, key and switch runs a named command, so macros record them all and the command palette finds them. ([Commands](README.md#commands))
- **ZIPs and comic books** open in the Library: their pictures as pages, or their files to take out. ([ZIPs and comic books](README.md#zips-and-comic-books))
- **Settings scroll on a short window**, and panning and zooming are held to their standard more reliably.

## 0.60.24 — AI agents in alpha (2026-11-17)

- **Changed:** when an AI agent works off the view, its pointer waits at the edge longer, with a ring pulsing round it (still under reduced motion). ([Seeing what an agent does](README.md#seeing-what-an-agent-does))
- **Docs:** README: AI agents marked alpha, what an agent's pointer, button and list show, with their pictures, and the agents' limits.

### For developers

- The pan and zoom standard counted the tiles a frame was missing, not those it built: over a backdrop a frame builds only what its time allows, so a slower machine counted the same tiles again and the run failed by chance; it now counts the tiles built (the budget is unchanged).
- The debug hook runs a command as an AI agent's call (`agentRun`) and shows the AI agent button's state (`agentShown`), for tests and pictures.

## 0.60.23 — Honest answers to AI agents (2026-11-17)

- **Fixed:** with the Select tool and nothing selected, setting a fill or outline said it was done but changed nothing; it now says nothing is selected (an AI agent drew 308 shapes with no paint this way). ([AI agents](README.md#ai-agents))
- **Fixed:** Undo and Redo with nothing to take back say so instead of answering done; the history starts when the app is opened. ([AI agents](README.md#ai-agents))

## 0.60.22 — AI agents draw with less (2026-11-17)

- **Added:** an AI agent can give a new shape its fill and outline (`item.create` with `fill` and `stroke`), select nothing (`select.none`), and read each item's fill and outline and a pattern's settings with its size on the view (`read.items`). ([AI agents](README.md#ai-agents))
- **Changed:** a batch's answer is short: how many ran, what it made, changed or removed, and only the steps that failed or read something; `details: true` gives every step. ([AI agents](README.md#ai-agents))

## 0.60.21 — Settings on short windows (2026-11-17)

- **Fixed:** on a short window, the list of Settings' pages could not scroll, so its last pages could not be reached. ([Settings](README.md#settings))
- **Fixed before release:** what the AI agent did is one row a call (a batch's steps counted by kind), in a list that scrolls inside its dialog. ([AI agents](README.md#ai-agents))

## 0.60.20 — AI agent answers (2026-11-17)

- **Fixed before release:** an AI agent's answer could name an item it had just made as changed (the first of a batch): what a run made, changed or removed is now told from the items there were when it started. ([AI agents](README.md#ai-agents))

## 0.60.19 — See what the AI agent does (2026-11-17)

- **Added:** while **Settings > AI agents** is on, an AI agent button sits left of the Settings button, its dot lit while one is connected; it opens what the agent did (its last actions, each with **Go there**). ([AI agents](README.md#ai-agents))
- **Added:** the agent's pointer, with what it did, is drawn on the canvas where it made or changed something, and those items are outlined for a moment; off the view, the pointer waits at the edge and points the way. The info bar says each action. ([AI agents](README.md#ai-agents))
- **Added:** an agent can make shapes, sheets and texts (`item.create`), and read the items (`read.items`, `read.selection`), the boards and canvases (`read.canvases`) and a search of the Library (`library.search`); every answer tells what it made, changed or removed. ([AI agents](README.md#ai-agents))

## 0.60.18 — AI agents connect (2026-11-17)

- **Fixed:** canvast could never connect to the canvast tools' AI agent link: the tools answered its connection with a wrong key, which every browser refuses. ([AI agents](README.md#ai-agents))

## 0.60.17 — AI agents in the desktop app (2026-11-17)

- **Fixed:** the desktop app could not connect to an AI agent: it blocked the link to the canvast tools on this computer. ([AI agents](README.md#ai-agents))

## 0.60.16 — AI agents with less setup (2026-11-17)

- **Docs:** README: *ZIPs and comic books* (its section, picture and limits), AI agents' picture and its row in Settings, every MCP client and its file, macros recording the buttons, menus and keys; the tools' menu and Organize pictures taken again (B1).
- **Changed:** the desktop app pairs with the canvast tools on the same computer by itself: with **Pairing code** left empty, it uses the code the tools made. ([AI agents](README.md#ai-agents))

### For developers

- **Added:** an agent working in this repository needs no setup: `.mcp.json` (Claude Code), `.codex/config.toml` (Codex CLI, once the project is trusted), `.cursor/mcp.json` (Cursor) and `.vscode/mcp.json` (VS Code) start `node scripts/mcp.mjs`, which builds the canvast tools when they are missing or older than their source and runs `canvast-tools mcp`, keeping the standard output for the protocol.
- **Changed:** the canvast tools' own folder is one module for the tools and the desktop app (`desktop/tools-home.ts`).

## 0.60.15 — Every action a command, all of it (2026-11-17)

- **Added:** an AI agent can now do everything a person can in canvast, through its commands: export pictures with chosen settings and no dialog, work with boards and canvases, layers, tags, the trash, bookmarks, the Library's folders and sidebar, styles, the Pattern panel, balloons, the 3D, PDF and ZIP views, and every setting but its own and the private ones. ([AI agents](README.md#ai-agents)) (B25)
- **Changed:** an agent is asked once, in canvast, before what deletes or touches hidden items: a command that shows its own dialog (Delete the item?) is asked there, not twice; deleting a bookmark asks too. Sharing on the network, the library folder, erasing the trash for good and passwords stay yours alone. ([AI agents](README.md#ai-agents))
- **Docs:** the README's AI agents, Commands and the canvast tools' Connect an AI agent.

### For developers

- **Changed:** every action is a command: the list of actions made before the rule emptied and went, `check:commands` allows none, and the live audit reads 0 commands outside the rule, 0 keys and 0 controls without a command on the canvas, in the Library and in Settings. The bars are made of commands (`markCommands` puts each control's command id on it from one table, and the old reading of bars leaves them be); a menu row does not compile without `command`; `asks` marks a `confirm` command that shows its own dialog (ADR 0205) (B25).
- **Added:** `export.picture` (an export with its choices and no dialog), `view.zoomTo`, `view.fitSelection`, `select.items`, the navigator's `canvas.*` and `board.*`, `layer.*`, `tag.*`, `trash.*`, `bookmark.*`, `file.*Bookmark`, `model.*`, `pdf.*`, `archive.*`, `pattern.*`, `balloon.*`, `adjust.*`, `share.*` and `libraryFolder.*` (the person's only), `workspace.open` and more: `command_list` lists them all.
- **Fixed:** `check:commands` reads an optional key (`command?:`) of a type; the rule check takes `=` in an id and asks `confirm` only of titles that delete for good or touch hidden items.

## 0.60.14 — Every action a command, and a link to AI agents (2026-11-16)

- **Added:** **Settings > AI agents** (off until you turn it on): an AI agent on this computer (a program that speaks MCP, such as Claude Desktop or Claude Code) can list and run canvast's commands through the canvast tools (`canvast-tools mcp`), once you type the pairing code the tools show. Deleting, hidden items, replacing the workspace and writing files ask you first, in canvast; the password, these settings and what opens hidden items are never the agent's; **Agents may only look** lets it read and change nothing (B25).
- **Changed:** the keys run the same commands as the buttons, the menus and the command palette, and a macro records whatever ran a command (a button, a menu row, a key), not only the palette; a step dragged live (a slider) is left out, the value it ends on is kept.

### For developers

- **Added:** every action of the app is a command (ADR 0205): a fixed id (`area.action`), a title and hint, typed options (targets as `ids`), a risk (`read`, `edit`, `confirm`, `refused`), a reason when it cannot run, and `exec`, which never throws. `commands.execute(id, options, { caller })` gives its result; `press` runs it at once for a button or a key; `batch`; `list` is what an agent reads; an unknown id gets close matches; renamed ids keep aliases. The rule is in CLAUDE.md (B25).
- **Added:** the audits: `npm run check:commands` (CI) fails on a click, change or input listener that runs no command and is not marked as view state, a menu row without `command:`, a command without the rule's parts, and a command file that imports the interface; `tests/e2e/commands.spec.ts` (Tests) fails on a command that breaks the rule, a key without a command, a command that takes wrong options or changes anything when given them, an agent running what only the person may, and controls on the canvas, in the Library and in Settings without a command. What was there before the rule is counted in `scripts/lib/commands-todo.json`, which only shrinks: 465 actions at the start, 131 left (B25).
- **Added:** `canvast-tools mcp` and **Connect an AI agent** in the tools' menu (`scripts/tools/agent-bridge.mjs`): an MCP server on the standard input and output (command_list, command_run, command_batch) that passes the agent's calls to canvast over a WebSocket on 127.0.0.1:47380, answering only a page (never a website) with the pairing code (B25).
- **Changed:** the page's security policy allows one connection: `connect-src ws://127.0.0.1:47380` (it was `'none'`), opened only while Settings > AI agents is on; `check:offline` holds it to that address. A LAN guest's page is still opened to its host only.
- **Changed:** the canvas commands (`src/app/canvas-commands.ts`), the keys, the Actions bar, the Properties bar, the Library (its bar, details, folders, menus), the Styles panel, the settings, the panels and the boards and canvases are commands; the colour choosers' own controls are view state (what they pick goes to the command of what opened them).

## 0.60.13 — Smoother Library scrolling, clearer release notes (2026-11-16)

- **Fixed:** scrolling the Library with small thumbnails stuttered: each step put every card already on the screen back in the page, so all of them were styled and laid out again. Only the cards a scroll brings are added now: at the smallest thumbnails, about 40 frames a second instead of under 30, and almost no frame over 50 ms (B2). The waiting shimmer on a card moves without repainting it. ([The Library](README.md#the-library))
- **Fixed before release:** the details of a PDF, comic book or 3D model showed no **Bookmark current page** (or **view**) button when it opened: it came only after something drew the details again.
- **Docs:** README pictures of *Move a folder* and *Pasted picture name*; the PDF and 3D pictures taken again with the bookmark button (B1).

### For developers

- **Added:** `--scroll` in the library benchmark (`scripts/bench-library.mjs`, the *Bench library* workflow): frames per second while scrolling the Library, and where the time goes (script, style, layout, paint).
- **Added:** B24 in the backlog: a setting changed just before a reload sometimes comes back as it was (found by two tests of `frames.spec.ts`).
- **Fixed:** end-to-end tests start once the text font is in: its arrival drew every tile again, which on a slow machine came in the middle of a test counting tiles (`tiles.spec.ts`) (B8).
- **Changed:** release notes start with a summary (title, a few sentences, ✨ Highlights, ⚠️ Before you update), then 👩‍🎨 For users (🆕 New, 🔧 Improved, 🐛 Fixed, each with its README section) and 🛠️ For developers, each line once; `**Fixed before release:**` and `**Docs:**` bullets stay out of them, and a release without its summary and highlights stops (B23). The unreleased sections since 0.60.0 follow the new form.

## 0.60.12 — A public backlog, builds for other systems open for contribution (2026-11-16)

### For developers

- **Added:** `BACKLOG.md` beside the CHANGELOG: the work not done yet, each item with an ID, its priority (high, medium, low) and status (open, closed, removed); closed and removed items stay, with the version or the reason. The README's *Contributing and support* and CONTRIBUTING.md point to it.
- **Added:** *Builds for other systems* in CONTRIBUTING.md: Windows and macOS builds are open for contribution, with a maintainer per system, built and tested on GitHub, signed, and retired if left unmaintained (B13). The README's desktop section and Limitations say so.

## 0.60.11 — Move folders, Unfiled in Organize, smoother page turning (2026-11-16)

- **Added:** **Move to…** in a folder's ⋯ menu moves it, with its subfolders and items, into another folder or to **Top level**, in the Organize dialog (the folder itself and those inside it are not offered); a folder can also be dragged onto another, or onto the Folders heading for the top. A shown folder cannot go into a hidden one, and a folder hidden by the one it leaves stays hidden. ([Move a folder](README.md#move-a-folder))
- **Changed:** the Organize dialog's first folder choice is **Unfiled** (it was *No folder*), with its own icon, a line under it and what it does beside it; the dialog has more room between its parts, its list in a frame, all from the Density setting. ([Organize](README.md#organize))
- **Changed:** a rename (one item or many), Organize to a folder and items dropped on a folder show a notice with a bar from the start until the files are in their new places; before, nothing showed until it ended. ([Folders and tags](README.md#folders-and-tags))
- **Added:** with **Saved searches** sorted in your order, a saved search can be dragged to its place among the others (the ⋯ menu's Move up and Move down stay). ([Saved searches](README.md#saved-searches))
- **Changed:** the details' bookmark button says **Bookmark current page** (or **view**) instead of the page in sight. ([PDFs and 3D models](README.md#pdfs-and-3d-models))
- **Fixed:** turning pages in a PDF or a comic, or turning a 3D model, lagged: the place was written to the library after each turn, which in the desktop app also wrote the library's files and drew the whole library again. The place is now kept when the view closes; bookmarks are still written at once. ([PDFs and 3D models](README.md#pdfs-and-3d-models))

## 0.60.10 — Library names match the disk, pasted pictures named (2026-11-16)

- **Changed:** in the desktop app the library lists each file by its name on disk, one to one, with Keep file names on or off: with it off an item takes its tidy name, and two items given one name are `name.png` and `name-2.png` in the library as on the disk (they were both `name.png`, and `name-2` found nothing). A file renamed outside the app takes its new name too. A library from before changes in one step on its next write. Hidden items keep their own names. ([Names on disk](README.md#names-on-disk))
- **Added:** **Pasted picture name** (Settings > Saving to the library): a picture pasted from another app, which comes with no name (browsers call it `image.png`), is named by this pattern, `pasted-{yyyy}-{mm}-{dd}-{hhmmss}` by default, with the words of a screenshot's name; on the canvas and in the library's Paste alike. A file copied in a file manager keeps its own name. ([Taking files out](README.md#taking-files-out))
- **Fixed before release:** files imported from a ZIP or comic book were dropped when the viewer was closed before they were read: an import asked for now always finishes.

### Before you update

- In the desktop app, with **Keep file names** off, the library's names change to the files' tidy names on disk (`Jason Image.png` becomes `jason_image.png`), all in one step at the first start.

## 0.60.9 — Page turning in PDFs and comics, archive fixes (2026-11-16)

- **Changed:** in a PDF and a comic book (or a ZIP read as pages), once you click in the pages, the arrow keys turn them (Left and Up back, Right and Down on), as a player keeps Left and Right while it has the focus; elsewhere they still step to the library's next item. On a touch screen a swipe to the side turns the page, and a comic's page also turns with a tap (its left part goes back). One rule for both views. ([PDFs and 3D models](README.md#pdfs-and-3d-models))
- **Fixed before release:** a ZIP or CBZ had no thumbnail and a broken picture in the details: thumbnails were made only for PDFs and 3D models, so the library showed the archive's bytes as a picture. Every kind of file whose card is drawn from its bytes now gets its thumbnail the same way (a note too long to lay out gets its card, not a broken picture); a comic imported before takes its cover's shape.
- **Fixed before release:** archives with a WinZip AES password (7-Zip, WinZip) refused the right password.

## 0.60.8 — ZIP and comic book viewer (2026-11-16)

- **Added:** a ZIP or a comic book (CBZ) opens in a view of its own, in the library's viewer and in the panel on a canvas. **Files** lists its folders and files (name, size, date, a padlock on one with a password); a double-click opens a folder, shows a picture, a video, a sound or a text inside it, or offers to import a PDF, note or 3D model and open it in its own view. **Import to the library** takes the selected files (all in the folder when none is), into the open folder, hidden in hidden mode. **Pages** reads its pictures one at a time in natural order (page 2 before page 10), with Page Up and Down, Space, a click on the page, zoom, bookmarks and the page it was left at; a CBZ opens there. Its card shows its first picture (a comic's cover), or the page chosen for it on a canvas. ([The viewer](README.md#the-viewer))
- **Added:** archives with a password open: the old PKZIP kind and WinZip's AES (128, 192 or 256 bits, what 7-Zip and WinZip make). The password is asked once while the view is open and kept nowhere; a wrong one is said. Stored and Deflate files open; other methods (LZMA, BZIP2, Zstandard…) are listed but say they cannot be opened here. ([The viewer](README.md#the-viewer))
- **Changed:** the library's search finds a ZIP or CBZ by the names of the files in it. ([Search](README.md#search))

## 0.60.7 — The Library's reset button in hidden mode (2026-11-16)

- **Fixed:** with a filter of the sidebar on (a folder, Favourites, a tag), hidden mode showed the Reset all filters button with nothing filtered there, and it did nothing: it went by the filter kept for when hidden mode ends. It now says only what is on screen, so it also shows for a hidden folder picked in hidden mode (it did not); the filter left on outside comes back at the end, with the button. ([Hidden mode](README.md#hidden-mode))

## 0.60.6 — The gallery viewer never stays blank (2026-11-16)

- **Fixed:** stepping on from a PDF, a note or a 3D model still opening in the gallery viewer left its empty panel over every item shown after it, a blank page until a restart: the panel is now taken down whenever the viewer moves on. ([The viewer](README.md#the-viewer))

## 0.60.5 — Big hidden videos play, a frame for big videos, imports in hidden mode hidden (2026-11-16)

- **Added:** a hidden video or sound plays as it is read, of any size, in the gallery and on the canvas, while the Hidden items are open: the desktop app asks the page for each part, decrypted there with the key in memory and never written (it played only after being decrypted whole, and one past the import limit not at all). ([In the desktop app, hidden items are encrypted](README.md#in-the-desktop-app-hidden-items-are-encrypted))
- **Added:** a video past the import limit (a card) shows a frame of it as its thumbnail, in the desktop app. ([The Library](README.md#the-library))
- **Fixed:** what was pasted, dropped or imported while hidden mode was on came in shown, outside hidden mode: it is now hidden at once (a dropped folder's folders too), into the folder open in the sidebar, by one rule for every way in. ([Hidden mode](README.md#hidden-mode))

## 0.60.3 — Several folders at once in the Library (2026-11-16)

- **Added:** the Library's sidebar shows several folders at once: **Ctrl+click** a folder to show it too (or take it out), **Shift+click** to show every folder from the last one clicked to this one, **Ctrl+Shift+click** to add that run. Each with its subfolders; the filter chip names them. ([Folders and tags](README.md#folders-and-tags))

## 0.60.2 — No Tests badge in the README (2026-11-15)

- **Docs:** the Tests badge at the top of the README is gone.

## 0.60.1 — PhotoCraft's part of the animation, its limits completed (2026-11-15)

- **Docs:** the animation's PhotoCraft part is a gesture study: thin lines over Delacroix's horse (its line of action, the barrel of its body, its front leg), saved and back on its canvas.
- **Docs:** the README says a picture pasted in PhotoCraft (from a canvas, the Library or another program) becomes a smart object layer, a copy kept inside the document; its Limitations add that PhotoCraft is tested in Chromium only and keeps its documents in memory while you are in other views (close it with ×).

## 0.60.0 — PhotoCraft inside canvast, the top bar in three sets, the panels' buttons on the right edge, Flip for shapes and paths, standard words (2026-11-15)

Everything since 0.59.0 (0.59.1 to 0.59.17).

- **Added:** Settings > Performance > **Art file pictures on the canvas**: **Quick** (the small picture a Photoshop file keeps for previews, about 160 px, enlarged to the card: as before) or **Full size** (the file's whole merged picture: sharp however close you zoom, slower and heavier for a large file). Krita and OpenRaster files show their full-size picture either way. Changing it draws the cards again at once.
- **Added:** **Save as type** for PhotoCraft: its page saves a new document as PSD with its layers; at the document's first save you choose PSD (as it saved it), PNG, JPEG or WebP (its layers merged), with **Always this type** (Settings > ArtCraft > PhotoCraft > Save as type). Its other types (TIFF, OpenEXR, JPEG XL…) are in its File › Export › Export As…, which also comes to the library.
- **Added:** a **PhotoCraft** tab beside Library: PhotoCraft is a view of its own, and keeps running with its documents while another view is shown; its Close goes back to the view it was opened from.
- **Added:** several selected pictures open **each in its own document** or **as layers of one document**, placed as on the canvas; a selected **sheet** opens as a layered project: each object a layer drawn as the canvas draws it, in canvast's order, its groups and the sheets on it as layer groups (an OpenRaster file). Its size is asked with the Export dialog's rules (a scale, or a width, height or longest side; **Sharpest picture** keeps every pixel of its sharpest picture), the last one remembered. What PhotoCraft saves of it is placed beside the sheet or the pictures.
- **Added:** **Edit in PhotoCraft** for every kind of file it opens (PSD, PSB, Krita, OpenRaster, GIMP, Paint.NET, camera raw, Affinity and more), in the library and on the canvas; an edited art file's card is replaced or placed beside as a picture is.
- **Added:** PhotoCraft's own preferences, keyboard shortcuts, menus and toolbar are kept with the workspace (in its folder, backups and exports), and its brush and other presets as one file in the library's PhotoCraft folder (concealed).
- **Added:** **PhotoCraft**, the open-source photo editor of ArtCraft, in its own released web build, unchanged (ADR 0204): **Edit in PhotoCraft** on the Actions bar for selected pictures, on a library item (its details and its menu), and **Open PhotoCraft** in the command list. Its File > Open takes files from the library; what it saves becomes a new library item (filed as Edited pictures), and a picture from a canvas is replaced there or added beside it (asked, with Don't ask again). The library's fonts are in its font menus. It makes no network requests: its links and update check are hidden.
- **Added:** Settings > **ArtCraft** > **PhotoCraft**: what a saved picture does on the canvas, PhotoCraft's version and licence, and Reset PhotoCraft's own preferences.
- **Added:** `npm run photocraft:check` and the daily **PhotoCraft release** workflow: a new PhotoCraft release is checked against canvast's helpers before it is used. The switches of what of it is shown are `true`/`false` in `src/artcraft/photocraft/features.ts`.
- **Added:** **Flip horizontally** and **Flip vertically** for shapes and paths, as pictures have: their points, gradients and a speech balloon's tails are mirrored, a turned one turns the other way. The buttons are in a **Flip** chip of their own; `Shift+H` and `Shift+V` and the command palette do it too.
- **Changed:** the README has an **Integration** area with **PhotoCraft**: opening a picture, several pictures as layers of one document and its size, saving into the file it came from and a new document's type, its settings and preferences kept with the workspace, and its limits. The view buttons at the top left, the panels' buttons on the right edge and Settings > Performance > Art file pictures on the canvas are described too.
- **Changed:** the README's pictures were taken again (the bars moved), with nine new ones, and the animation is 70 seconds, with 10 seconds of a study edited in PhotoCraft and back on its canvas.
- **Changed:** the Pen's chip in the Properties bar is **Pen** (it said Brush); the size of the pen is **Pen size** everywhere (the size buttons, Settings, *Pen size follows zoom*), and its lock is **Lock pen size** (it said Lock thickness).
- **Changed:** the chips **Look** and **Body** are **Appearance** and **Balloon**.
- **Changed:** **Delete for good** is **Delete permanently** (Trash, Styles, Settings > Storage, Sharing).
- **Changed:** Settings: *Lasso takes* → **Lasso selects**, *Eraser takes whole groups* → **Erase whole groups**, *Colourfulness* → **Saturation**, *Signs wrap selected text* → **Auto-surround selected text**, *Markdown marks make formats* → **Markdown shortcuts**.
- **Changed:** a pattern's variations say **Rotation ± °**, **Rotation steps °**, **Position ± %** and **Random flip**; the 3D line option is **Thicker near lines**; the sheet size *Story* is **Instagram story**; *Brush mask* in Find is **Painted mask**.
- **Changed:** in PhotoCraft, **Save** on a document opened from a file of the library or the canvas saves into that file, in its own kind, as Save does on a desktop: a PNG stays a PNG (its layers merged), a JPEG a JPEG, a PSD a PSD. The file keeps its name, folder and tags, every canvas that shows it shows the new version, and the older one goes to the trash. Nothing is asked. (PhotoCraft's web build writes every document as PSD, having no file to write back to: canvast puts it into the file.) **Save a Copy**, or Save As under another name, makes a new item beside the picture. The type is asked only for a new document's first save.
- **Changed:** the panels' buttons (Adjust, Layers, Tags, Styles, Pattern, Bookmarks) are a column on the right edge, under the Settings button, as the tools are on the left; only the view buttons are in the top corners, and the Properties bar has the top row to itself. The panels docked on the right open beside the column, never under it. On a phone it is on the right under the bars too, no longer a row across the screen; a short window scrolls it, clear of the bottom-right bar.
- **Changed:** the buttons at the top left are three sets apart, each of one look: **Library**; the canvas (∞ and its name, one pill); and **PhotoCraft** (its icon, and its **×** while it runs).
- **Changed:** saving a document again in PhotoCraft replaces its earlier save, in the library (the older file goes to the trash) and on the canvas, instead of adding a new item each time.
- **Changed:** the PhotoCraft tab is an icon, with its **×** beside it on the same row; PhotoCraft's view starts right under the top bar.
- **Changed:** the theme chosen in PhotoCraft is kept with the workspace although PhotoCraft's own web build starts in its Pro theme each time (a limit of that build: the theme shows again once PhotoCraft keeps it).
- **Changed:** PhotoCraft's view is the whole window under the top bar, as Library and Settings are: the canvas, its bars and its panels no longer show behind or around it, its own title row is gone (its tab says PhotoCraft), it is closed with the **×** beside its tab, and what it saved is said once, in the notices.
- **Changed:** the library chooser shortens a long name in the middle, so its end shows (`dark-s01e01-fr…ame_0304.png`): files of one series can be told apart.
- **Changed:** the choice dialog can carry a Don't ask again box.
- **Changed:** the README's Flip picture shows the Flip chip.
- **Changed:** several selected pictures, shapes and paths are flipped as one: they change sides too (before, each picture flipped in its own place). A turned picture flipped alone also turns the other way.
- **Changed:** one word per idea: what is on a canvas is an **object** (never a thing or an item), what is in the Library an **item**; buttons say **click**, keys **press**; "picked" became selected or chosen, "image" became picture (**Similar pictures** in the Library), and a sheet is no longer called a frame. **Object names** (was Item names) and the Actions bar's **Objects** group follow.
- **Removed:** the question "Replace the picture / Add it beside" and its setting: Save now writes the file, and Save a Copy puts a new one beside it.
- **Fixed:** a picture copied in canvast (or any program) and pasted in PhotoCraft (Ctrl+V) said the clipboard was empty: its web build takes only words from a paste. A pasted picture is now handed to it as a file dropped on it: on the document open it becomes a layer, with none open a document of its own.
- **Fixed:** strokes drawn in PhotoCraft were made of short straight lines (a circle had corners): a browser gives one pointer move a frame, and it draws from the moves it is given. The moves the browser kept in between are now given too, so a stroke is as smooth as in its desktop app.
- **Fixed:** PhotoCraft's theme went back to Pro each time it started (its web build sets Pro at every start, over the preferences it has just read). The theme chosen is now applied again by its own Window › Theme commands once it runs, as a click on them would; its appearance mode and its light and dark themes are kept with the workspace, and nothing of these start-up steps is kept in its shortcuts.
- **Fixed:** PhotoCraft's theme could still start as Pro: its runtime takes keys only while its canvas has the focus, and the theme's command was pressed once, while the page around it still held it. The frame and its canvas are now given the focus, and the command is pressed again until PhotoCraft's own preferences show the theme chosen (its mode and that mode's theme), for 15 seconds at most.
- **Fixed:** the README said the thickness lock keeps strokes the same width on screen; it keeps them the same size on the canvas.
- **Fixed:** the library still grew with every PhotoCraft save of a PSD (`sheet_2.psd`, `sheet_2-edited.psd`, `sheet_2-edited-edited.psd`…), and the type was asked at every save. A project file (PSD, PSB, OpenRaster, PhotoCraft) saved as the same kind, and any document saved again, is now a new version of that library item in its place: its name, folder, tags and the canvases that show it stay, the older version goes to the trash, and its type is not asked. A picture opened (a photo, a reference) is never written over: an edit of it is still an item of its own.
- **Fixed:** pasting while PhotoCraft was shown put the pasted picture on the canvas: it goes to PhotoCraft.
- **Fixed:** the PhotoCraft tab's hidden **×** made the top bar two rows high, which moved the library's bar and panels down.
- **Fixed:** where PhotoCraft cannot start (no WebGPU or WebGL2), making a layered project cleared the line that said so.
- **Fixed:** PhotoCraft's file choosers for other kinds of file (Import Shortcuts, presets, swatches) offered only pictures from the library: they now offer the files of the kind it asks for, and every file when it names none; **Import…** in the chooser asks for that kind too.
- **Fixed:** a file PhotoCraft saves that is not a picture (an exported set of shortcuts, presets) was filed as an edited picture: it now goes to the library's **PhotoCraft files** folder, as it is.
- **Fixed:** with several pictures or a sheet opened as layers, PhotoCraft's view opened while the layers were still being drawn, and its start cleared the "Making the layers" line: a file saved in that moment did not come back beside them. The line now stays until the project is open in PhotoCraft.
- **Fixed:** closing PhotoCraft asked about unsaved changes right after a save: it now asks only when something was done in it since its last save.
- **Fixed:** a PhotoCraft shortcut that is also the browser's or the window's (Ctrl+= and Ctrl+- zoomed PhotoCraft and the whole page, Ctrl+S, Ctrl+P, F5, Alt+←) now acts in PhotoCraft only.
- **Fixed:** the Shortcuts page said "press the keys" twice, so its waiting key could not be told apart.
- **Fixed:** the Styles panel told you to "Select pictures on the canvas" for speech balloons, ratios and name formats: each kind of style now says how it is used.

## 0.59.17 — The manual shows PhotoCraft (2026-11-15)

- **Changed:** the README has an **Integration** area with **PhotoCraft**: opening a picture, several pictures as layers of one document and its size, saving into the file it came from and a new document's type, its settings and preferences kept with the workspace, and its limits. The view buttons at the top left, the panels' buttons on the right edge and Settings > Performance > Art file pictures on the canvas are described too.
- **Changed:** the README's pictures were taken again (the bars moved), with nine new ones, and the animation is 70 seconds, with 10 seconds of a study edited in PhotoCraft and back on its canvas.

## 0.59.16 — Pasting pictures and smooth strokes in PhotoCraft (2026-11-15)

- **Fixed:** a picture copied in canvast (or any program) and pasted in PhotoCraft (Ctrl+V) said the clipboard was empty: its web build takes only words from a paste. A pasted picture is now handed to it as a file dropped on it: on the document open it becomes a layer, with none open a document of its own.
- **Fixed:** strokes drawn in PhotoCraft were made of short straight lines (a circle had corners): a browser gives one pointer move a frame, and it draws from the moves it is given. The moves the browser kept in between are now given too, so a stroke is as smooth as in its desktop app.

## 0.59.15 — Sharp art file cards on the canvas (2026-11-15)

- **Added:** Settings > Performance > **Art file pictures on the canvas**: **Quick** (the small picture a Photoshop file keeps for previews, about 160 px, enlarged to the card: as before) or **Full size** (the file's whole merged picture: sharp however close you zoom, slower and heavier for a large file). Krita and OpenRaster files show their full-size picture either way. Changing it draws the cards again at once.

## 0.59.14 — PhotoCraft's theme comes back after a restart (2026-11-15)

- **Fixed:** PhotoCraft's theme went back to Pro each time it started (its web build sets Pro at every start, over the preferences it has just read). The theme chosen is now applied again by its own Window › Theme commands once it runs, as a click on them would; its appearance mode and its light and dark themes are kept with the workspace, and nothing of these start-up steps is kept in its shortcuts.
- **Fixed:** PhotoCraft's theme could still start as Pro: its runtime takes keys only while its canvas has the focus, and the theme's command was pressed once, while the page around it still held it. The frame and its canvas are now given the focus, and the command is pressed again until PhotoCraft's own preferences show the theme chosen (its mode and that mode's theme), for 15 seconds at most.

## 0.59.13 — Standard words in the interface (2026-11-15)

- **Changed:** the Pen's chip in the Properties bar is **Pen** (it said Brush); the size of the pen is **Pen size** everywhere (the size buttons, Settings, *Pen size follows zoom*), and its lock is **Lock pen size** (it said Lock thickness).
- **Changed:** the chips **Look** and **Body** are **Appearance** and **Balloon**.
- **Changed:** **Delete for good** is **Delete permanently** (Trash, Styles, Settings > Storage, Sharing).
- **Changed:** Settings: *Lasso takes* → **Lasso selects**, *Eraser takes whole groups* → **Erase whole groups**, *Colourfulness* → **Saturation**, *Signs wrap selected text* → **Auto-surround selected text**, *Markdown marks make formats* → **Markdown shortcuts**.
- **Changed:** a pattern's variations say **Rotation ± °**, **Rotation steps °**, **Position ± %** and **Random flip**; the 3D line option is **Thicker near lines**; the sheet size *Story* is **Instagram story**; *Brush mask* in Find is **Painted mask**.
- **Fixed:** the README said the thickness lock keeps strokes the same width on screen; it keeps them the same size on the canvas.

## 0.59.12 — PhotoCraft saves into the file it opened (2026-11-15)

- **Changed:** in PhotoCraft, **Save** on a document opened from a file of the library or the canvas saves into that file, in its own kind, as Save does on a desktop: a PNG stays a PNG (its layers merged), a JPEG a JPEG, a PSD a PSD. The file keeps its name, folder and tags, every canvas that shows it shows the new version, and the older one goes to the trash. Nothing is asked. (PhotoCraft's web build writes every document as PSD, having no file to write back to: canvast puts it into the file.) **Save a Copy**, or Save As under another name, makes a new item beside the picture. The type is asked only for a new document's first save.
- **Removed:** the question "Replace the picture / Add it beside" and its setting: Save now writes the file, and Save a Copy puts a new one beside it.

## 0.59.11 — The panels' buttons on the right edge (2026-11-15)

- **Changed:** the panels' buttons (Adjust, Layers, Tags, Styles, Pattern, Bookmarks) are a column on the right edge, under the Settings button, as the tools are on the left; only the view buttons are in the top corners, and the Properties bar has the top row to itself. The panels docked on the right open beside the column, never under it. On a phone it is on the right under the bars too, no longer a row across the screen; a short window scrolls it, clear of the bottom-right bar.

## 0.59.10 — The top bar in three sets (2026-11-15)

- **Changed:** the buttons at the top left are three sets apart, each of one look: **Library**; the canvas (∞ and its name, one pill); and **PhotoCraft** (its icon, and its **×** while it runs).

## 0.59.9 — PhotoCraft saves a project file in its place (2026-11-15)

- **Fixed:** the library still grew with every PhotoCraft save of a PSD (`sheet_2.psd`, `sheet_2-edited.psd`, `sheet_2-edited-edited.psd`…), and the type was asked at every save. A project file (PSD, PSB, OpenRaster, PhotoCraft) saved as the same kind, and any document saved again, is now a new version of that library item in its place: its name, folder, tags and the canvases that show it stay, the older version goes to the trash, and its type is not asked. A picture opened (a photo, a reference) is never written over: an edit of it is still an item of its own.

## 0.59.8 — PhotoCraft: save as type, saving again replaces, paste, a tidier top bar (2026-11-15)

- **Added:** **Save as type** for PhotoCraft: its page saves a new document as PSD with its layers; at the document's first save you choose PSD (as it saved it), PNG, JPEG or WebP (its layers merged), with **Always this type** (Settings > ArtCraft > PhotoCraft > Save as type). Its other types (TIFF, OpenEXR, JPEG XL…) are in its File › Export › Export As…, which also comes to the library.
- **Changed:** saving a document again in PhotoCraft replaces its earlier save, in the library (the older file goes to the trash) and on the canvas, instead of adding a new item each time.
- **Changed:** the PhotoCraft tab is an icon, with its **×** beside it on the same row; PhotoCraft's view starts right under the top bar.
- **Changed:** the theme chosen in PhotoCraft is kept with the workspace although PhotoCraft's own web build starts in its Pro theme each time (a limit of that build: the theme shows again once PhotoCraft keeps it).
- **Fixed:** pasting while PhotoCraft was shown put the pasted picture on the canvas: it goes to PhotoCraft.
- **Fixed:** the PhotoCraft tab's hidden **×** made the top bar two rows high, which moved the library's bar and panels down.
- **Fixed:** where PhotoCraft cannot start (no WebGPU or WebGL2), making a layered project cleared the line that said so.

## 0.59.7 — PhotoCraft's other files from and to the library (2026-11-15)

- **Fixed:** PhotoCraft's file choosers for other kinds of file (Import Shortcuts, presets, swatches) offered only pictures from the library: they now offer the files of the kind it asks for, and every file when it names none; **Import…** in the chooser asks for that kind too.
- **Fixed:** a file PhotoCraft saves that is not a picture (an exported set of shortcuts, presets) was filed as an edited picture: it now goes to the library's **PhotoCraft files** folder, as it is.

## 0.59.6 — A layered project is in PhotoCraft before you save it (2026-11-15)

- **Fixed:** with several pictures or a sheet opened as layers, PhotoCraft's view opened while the layers were still being drawn, and its start cleared the "Making the layers" line: a file saved in that moment did not come back beside them. The line now stays until the project is open in PhotoCraft.

## 0.59.5 — PhotoCraft's view tidied, no false "not saved" (2026-11-15)

- **Changed:** PhotoCraft's view is the whole window under the top bar, as Library and Settings are: the canvas, its bars and its panels no longer show behind or around it, its own title row is gone (its tab says PhotoCraft), it is closed with the **×** beside its tab, and what it saved is said once, in the notices.
- **Fixed:** closing PhotoCraft asked about unsaved changes right after a save: it now asks only when something was done in it since its last save.

## 0.59.4 — PhotoCraft as a view, layered projects from sheets and pictures, every art file, its settings with the workspace (2026-11-15)

- **Added:** a **PhotoCraft** tab beside Library: PhotoCraft is a view of its own, and keeps running with its documents while another view is shown; its Close goes back to the view it was opened from.
- **Added:** several selected pictures open **each in its own document** or **as layers of one document**, placed as on the canvas; a selected **sheet** opens as a layered project: each object a layer drawn as the canvas draws it, in canvast's order, its groups and the sheets on it as layer groups (an OpenRaster file). Its size is asked with the Export dialog's rules (a scale, or a width, height or longest side; **Sharpest picture** keeps every pixel of its sharpest picture), the last one remembered. What PhotoCraft saves of it is placed beside the sheet or the pictures.
- **Added:** **Edit in PhotoCraft** for every kind of file it opens (PSD, PSB, Krita, OpenRaster, GIMP, Paint.NET, camera raw, Affinity and more), in the library and on the canvas; an edited art file's card is replaced or placed beside as a picture is.
- **Added:** PhotoCraft's own preferences, keyboard shortcuts, menus and toolbar are kept with the workspace (in its folder, backups and exports), and its brush and other presets as one file in the library's PhotoCraft folder (concealed).
- **Changed:** the library chooser shortens a long name in the middle, so its end shows (`dark-s01e01-fr…ame_0304.png`): files of one series can be told apart.
- **Fixed:** a PhotoCraft shortcut that is also the browser's or the window's (Ctrl+= and Ctrl+- zoomed PhotoCraft and the whole page, Ctrl+S, Ctrl+P, F5, Alt+←) now acts in PhotoCraft only.

## 0.59.3 — PhotoCraft, ArtCraft's photo editor, inside canvast (2026-11-15)

- **Added:** **PhotoCraft**, the open-source photo editor of ArtCraft, in its own released web build, unchanged (ADR 0204): **Edit in PhotoCraft** on the Actions bar for selected pictures, on a library item (its details and its menu), and **Open PhotoCraft** in the command list. Its File > Open takes files from the library; what it saves becomes a new library item (filed as Edited pictures), and a picture from a canvas is replaced there or added beside it (asked, with Don't ask again). The library's fonts are in its font menus. It makes no network requests: its links and update check are hidden.
- **Added:** Settings > **ArtCraft** > **PhotoCraft**: what a saved picture does on the canvas, PhotoCraft's version and licence, and Reset PhotoCraft's own preferences.
- **Added:** `npm run photocraft:check` and the daily **PhotoCraft release** workflow: a new PhotoCraft release is checked against canvast's helpers before it is used. The switches of what of it is shown are `true`/`false` in `src/artcraft/photocraft/features.ts`.
- **Changed:** the choice dialog can carry a Don't ask again box.

## 0.59.2 — The Flip picture, tests for the new words (2026-11-15)

- **Changed:** the README's Flip picture shows the Flip chip.
- **Fixed:** the Shortcuts page said "press the keys" twice, so its waiting key could not be told apart.

## 0.59.1 — Flip for shapes and paths, one word per idea (2026-11-14)

- **Added:** **Flip horizontally** and **Flip vertically** for shapes and paths, as pictures have: their points, gradients and a speech balloon's tails are mirrored, a turned one turns the other way. The buttons are in a **Flip** chip of their own; `Shift+H` and `Shift+V` and the command palette do it too.
- **Changed:** several selected pictures, shapes and paths are flipped as one: they change sides too (before, each picture flipped in its own place). A turned picture flipped alone also turns the other way.
- **Changed:** one word per idea: what is on a canvas is an **object** (never a thing or an item), what is in the Library an **item**; buttons say **click**, keys **press**; "picked" became selected or chosen, "image" became picture (**Similar pictures** in the Library), and a sheet is no longer called a frame. **Object names** (was Item names) and the Actions bar's **Objects** group follow.
- **Fixed:** the Styles panel told you to "Select pictures on the canvas" for speech balloons, ratios and name formats: each kind of style now says how it is used.

## 0.59.0 — Speech balloon chips, text along a path with handles, one field look, OKLab saturation, new README pictures and animation (2026-11-14)

Everything since 0.58.0 (0.58.1 to 0.58.34).

- **Added:** two handles on a selected text along a path: a diamond on the path slides the text along it (*Start at*), two arrows above the letters set how far off the path it sits (*Off the path*). On an open path *Start at* can be below 0, so a text held at its middle or end slides back too.
- **Added:** icons for a tail, a connector, Add tail, Remove tail and Fit text to shape (none had one).
- **Added:** Settings > Appearance > **Properties**: the options of what is selected in the bar at the top (as before), as **value chips** (one per group, saying what it is set to, opening its options), in the **Properties panel** (opens by itself with a selection, folds its groups to one line of values, an anchor keeps it open, a short form of only the groups), or as value chips **near the selection** (above it, with a following Actions bar under it).
- **Added:** Settings > Appearance > **Actions bar groups**: buttons, or one value chip per group listing its actions.
- **Added:** Settings > Appearance > **Actions bar group names**: under the buttons, over them, either only on hover (not offered on a touch screen), or hidden.
- **Added:** **Find** at the end of the Actions bar opens the command palette, to find any option or action by its name.
- **Changed:** the one-minute animation at the top of the README is made again from this version, by the *Showcase GIF* workflow: the chips by the selection, one field look, the balloon's chips.
- **Changed:** the README's pictures are all taken again, with a new one of a text along a path and its handles; the motion piece's sources are in the repository, and a *Showcase GIF* workflow makes the animation on GitHub.
- **Changed:** every field of the app (numbers, text, lists) has one look: one height, edge, corner and font. Numbers are right-aligned, without spin arrows.
- **Changed:** Outline options, Paragraph and box options, Font options and Columns and rows are forms as the chips' options are: values, choices, switches, then more, a name at the left and the control at the right. Their on/off options are switches.
- **Changed:** the names in these forms are small and muted, so the values read first.
- **Changed:** the Properties options stand as chips near the selection, the Actions bar at the bottom with its group names over its buttons: the app's own places, no longer settings. The three rows (Properties, Actions bar, Actions bar group names) are gone from Settings > Appearance, and an install that had others is moved to these once.
- **Changed:** the Speech balloon panel is gone: its options are in the Properties bar, as four groups that are chips by the selection with the forms of every chip: **Body** (shape, preset, hand-drawn, double line, seed; Save as style, Convert to path, Connect balloons), **Tail** (kind, widths, round tip, base; Add tail, Remove tail; which tail when there are several), **Text in shape** (across, down, padding, too much text; Fit text to shape) and **Connector** (its kind, width and bend). Sliders became number fields, as every value of the bar (drag one sideways to change it).
- **Changed:** the text format bar shows no group names (its groups and the lines between them stay).
- **Changed:** while words are typed, their format bar stands where the Properties bar is: just above the words when it is near the selection, at the top otherwise (the rule of the chips by the selection, shared).
- **Changed:** the format bar's groups are named as the Actions bar's (Style, Words, Paragraph, Finish), under, over, on hover or not, as Settings > Appearance says.
- **Changed:** its menus (size, paragraph, list) stay open after a choice, ticking the choice made, until Escape or a press outside, as every group menu of a bar.
- **Changed:** the gradient map places a colour by how light it looks (a grey keeps its place).
- **Changed:** shapes with saturation, vibrance or a gradient map are adjusted on their pixels, as pictures are, so a shape and a picture of one colour give one grey. An exported SVG and a playing video keep the colour's luminance instead (the closest a filter comes).
- **Changed:** more room between a chip's icon and its value.
- **Changed:** a marquee or a lasso takes a group whole only when all of it is inside; otherwise only what it touches. A pencil or ink line, a boolean group and a pattern still come whole, and a click still selects a whole group.
- **Changed:** on a small window the Properties chips by the selection stay inside it and scroll sideways, with the fade and arrow at the end that has more, as the Actions bar does.
- **Changed:** every dropdown of the app (the bars, the chips' options, Settings, Export, the Library...) opens one list made as the app's menus: the arrow keys move through it and a choice they rest on is taken after a moment with the list still open (a font tried at once), Enter or a click takes it and closes, letters jump to a choice; it is never over the selected things and is at most twelve rows tall.
- **Changed:** a chip's options are in four kinds of rows, always in this order with a line between them: values (name left, control right; a colour's swatch at the right), choices, switches (a switch at the right), and what opens more (menu rows with a ›).
- **Changed:** clearer names in the chips' options (Ratio, Common ratios, Gap between items, Align items, Pack items, Order, Kind to edit...); each chip shows the icon its thing has everywhere (the Text tool's, Auto layout's, the fill's), and the Kind chip the chosen kind's own (the Sheet tool's for a sheet).
- **Changed:** a chip's options name every field in full ("Text size", "Line height", "Letter spacing", "Corner radius"), never the bar's short word; Text is three chips (Text, Text outline, Paragraph).
- **Changed:** **Adjust the picture** and **Reset the adjustments** moved from the Properties bar to a new **Adjust** group of the Actions bar, with Copy and Paste adjustments (from Files).
- **Changed:** the chips by the selection hide while something is dragged, as the Actions bar does.
- **Changed:** the Properties chips near the selection are made as the Actions bar: one named group per section (its name under or over it, on hover, or hidden, as Settings say for both bars), each chip the section's icon and its value; each section has an icon of its own.
- **Changed:** the text format bar is made as the Actions bar: groups (style, words, paragraph, finish) with a line between them, and the size of the words, the headings and the lists in group menus.
- **Changed:** a chip's options are a form: one option a row, every field with its own full name (no more "T", "W" or a second Gap without a name), one font and size, as wide as its content; Auto layout is three chips (Layout, Spacing, Columns and order); the colours of several shapes are a **Colours** chip; a fill shows as a dot and an outline as a ring of the same size.
- **Changed:** every tool that makes things (Shape, Balloon, Sheet, Path) keeps the new thing selected and stays the tool; the options edit what was just made and the next one takes them; its own handles (a balloon's tail, a corner's radius dot) and a double-click on it work as with the Select tool (the Balloon tool no longer switches to Select).
- **Changed:** the command palette also finds an option inside a closed chip or a folded group, and opens it first; the hints say where Fill and Outline are for the way chosen.
- **Changed:** Actions bar group names set to show on hover float over or under the bar on small labels; neither the bar nor the options bar beside it grows or moves any more.
- **Changed:** the Actions bar's group names set to show on hover take no room until the pointer is on the bar (an empty strip showed before); the README's Actions bar row reads in order again.
- **Changed:** the Actions bar's groups show their names under their buttons (Items, Files, Edit shapes, Arrange, Attach, Selection), always in the same order.
- **Removed:** the Properties panel, value chips at the top as a choice of their own, and the Actions bar's groups as chips; **Properties** is the bar at the top or **Near the selection**.
- **Fixed:** since 0.58.32 a fresh start counted the bars' places as one of its own settings, so a backup's settings and the list of this device's settings held it too; it is only written with the first setting saved now.
- **Fixed:** a text along a shape that went into a boolean group followed the group's result but was then tied to the result (since 0.58.30): letting the group go turned it into plain text. It stays tied to its own shape now, and goes back onto it when the group is let go.
- **Fixed:** where the Actions bar stands, changed by a command, took effect only at the next redraw; it takes effect at once.
- **Fixed:** a fresh start (a new browser, or after *Start from scratch*) wrote the app's settings at once, though nothing was changed (since 0.58.27); nothing is written until a setting changes.
- **Fixed:** with the selection near the top of the window, its chips stood under the bar at the top left (Library and the canvas name) or the buttons at the top right, which are drawn over them: a chip there could not be pressed. The chips, the text format bar and the Actions bar that follows the selection now keep off every bar on the edges: just past it or beside it, whichever is nearest.
- **Fixed:** a text along a shape kept following the shape's own outline after the shape was put into a boolean group; it had to be set along the path again. It follows the group's result now (what is seen), and the shape again when the group is let go. Text inside a shape does the same.
- **Fixed:** for a text along a path, *Along the path* (Start, Middle, End) and *Side* (This, Other) in Paragraph and box options did nothing: their buttons' attributes (`data-pathAlign`) were lowered to `data-pathalign` by HTML and never read. They are `data-path-align` and `data-path-side` now.
- **Fixed:** after a choice in a menu of the text format bar the focus went to the menu: what was typed next went nowhere, and Escape no longer finished the text; the keys now go on into the text (the first Escape closes the menu, the next finishes the text).
- **Fixed:** while a colour was dragged in the colour picker, the chips by the selection showed the Select tool's own options (Brush, Options) in place of the selection's (Size...); a colour tried in the picker or a field is no drag on the canvas.
- **Fixed:** what applies to any selected text, a letter too (its link, colour, size and font; a balloon's text; Remove format; the signs that wrap a selection), said "words"; it says "text" now, in the app and the README. "Words" stays where it means words (search words, words in braces of a name pattern, a word that does not fit on a line).
- **Fixed:** a menu of the format bar could cover the words being typed.
- **Fixed:** the unit test of vibrance measured the change of the RGB spread, which a colour kept inside sRGB in OKLab moves differently; it measures how much more colourful each colour becomes (OKLab chroma): a dull one about 1.9 times, a vivid one about 1.04.
- **Fixed:** *Saturation* -100 turned colours of one lightness (only their hue differed, in OKHSL or OKLCH) into different greys, which made it look as if the colour picker changed the lightness with the hue; saturation and vibrance now change only how colourful a colour is, in OKLab, so they become one grey, as light as they look.
- **Fixed:** on a wide window the side panels moved down while the colours of a selection showed under the Properties bar (since 0.58.19; before, they never did).
- **Fixed:** choosing in a dropdown inside the colour picker (its kind, its format), the Adjust panel or a chip's options closed what the dropdown was in; a press in the list, and Enter or Escape there, are the list's alone now.
- **Fixed:** the dropdown in the Adjust panel's Gradient map closed as soon as it opened when the panel was scrolled, and a dropdown listed choices the app hides.
- **Fixed:** in the options of auto layout, *Doesn't fit: Fit* was a bare line of words; it is a row with its icon, *Fit the sheet to what is on it*.
- **Fixed:** since 0.58.19, the side panels stayed lower for good once the colours of a selection had shown under the Properties bar; only the Properties bar's own row keeps its room now.
- **Fixed:** drawing a marquee or dragging selected things lagged on a canvas with thousands of layers while the Layers panel was open (each move redrew the whole list, and each row looked through every object). The panels and bars are no longer refreshed at each step of a marquee or a move, only when it starts and ends; the Layers panel redraws only when what it lists or what is selected changes, and finds each row's parts at once.
- **Fixed:** a marquee took things too small to see (deep inside a dot when zoomed far out) and whole groups reaching outside the window, and selecting hundreds of things lagged; it now takes nothing under 2 px on screen, and the bars no longer slow down with a large selection.
- **Fixed:** the side panels (and on a small window the tools) moved up and down as the options at the top came and went (chips, or a tool with none, such as the Hand); they now keep their place.
- **Fixed:** on a small window the chips by the selection could run past the right edge (since 0.58.18: their room from the window's sides was the wide room kept for the rotate handle).
- **Fixed:** the Properties chips by the selection sat so near it that they covered its rotate handle; they now stand clear of it.
- **Fixed:** a paste right after a dialog or the command palette closed could be lost (the field that had the keys was still taken for the place of the paste while it was going away).
- **Fixed:** setting a colour from a chip's options closed them (the colour's live preview was taken for a drag on the canvas).
- **Fixed:** a colour picker opened from a panel (a palette's colour in the Styles panel) could cover the panel's own rows when it had to move off the selection.
- **Fixed:** the colour picker moved beside the selection whenever its usual place touched the Actions bar, and could cover what a texture is picked from or the next button of a palette; it stays where it always opens (under or over its button) unless that would cover the selection or its own bar.
- **Fixed:** the Colours chip showed with no colours (only the outline's width); a ratio was called "Shape"; with something selected, another tool's options (Eraser, Text, Pen) stood by the selection instead of at the top; the Kind popover's names wrapped; closing a chip's options while one of its fields had the focus could fail (and leave later popovers over their chips); the sideways-scroll arrow showed inside a chip's options.
- **Fixed:** the colour picker could cover the selected thing: it may now cover the options it came from instead, never the selection, and stays whole; values with decimals were cut in their fields.
- **Fixed:** the name of a pressed option in a chip's popover (Keep out of the layout) had too little contrast; the colour picker beside its bar could cover the dock; choosing another shape kind after drawing changed the shape just drawn instead of the next one.
- **Fixed:** a chip's popover could jump to a corner of the window when the chips changed (choosing a kind in a mix); with a shape just drawn, the options changed the next shape instead of it; popovers and the colour picker could cover the selection or their own chips; the colour picker was cut short instead of moving where it fits; the Pen's options popover had empty room.
- **Fixed:** set to open by itself, the Properties panel also opened with nothing selected (for the Select tool's own options); it now opens for a selection, a text being typed in, or a tool with options.
- **Fixed:** with **Near the selection**, the chips stayed at the top when something was selected without a click (from Layers, a search, the palette): they now follow the selection after every frame, as the Actions bar does.
- **Fixed:** in the Properties panel and the chips' popovers a field with no name of its own (the second Gap or Pad) stood on a line of its own, and the six flows ran past the panel's edge.
- **Fixed:** the layer of the Actions bar's hover names stood between the Actions bar and the selection options bar beside it; it is now first in their row.

## 0.58.34 — A fresh start's settings, kept apart (2026-11-14)

- **Fixed:** since 0.58.32 a fresh start counted the bars' places as one of its own settings, so a backup's settings and the list of this device's settings held it too; it is only written with the first setting saved now.

## 0.58.33 — The README's animation made again (2026-11-14)

- **Changed:** the one-minute animation at the top of the README is made again from this version, by the *Showcase GIF* workflow: the chips by the selection, one field look, the balloon's chips.

## 0.58.32 — A text on a combined shape stays tied to it; fixes the tests found (2026-11-14)

- **Fixed:** a text along a shape that went into a boolean group followed the group's result but was then tied to the result (since 0.58.30): letting the group go turned it into plain text. It stays tied to its own shape now, and goes back onto it when the group is let go.
- **Fixed:** where the Actions bar stands, changed by a command, took effect only at the next redraw; it takes effect at once.
- **Fixed:** a fresh start (a new browser, or after *Start from scratch*) wrote the app's settings at once, though nothing was changed (since 0.58.27); nothing is written until a setting changes.

## 0.58.31 — Chips by the selection keep off the bars on the edges (2026-11-14)

- **Fixed:** with the selection near the top of the window, its chips stood under the bar at the top left (Library and the canvas name) or the buttons at the top right, which are drawn over them: a chip there could not be pressed. The chips, the text format bar and the Actions bar that follows the selection now keep off every bar on the edges: just past it or beside it, whichever is nearest.
- **Changed:** the README's pictures are all taken again, with a new one of a text along a path and its handles; the motion piece's sources are in the repository, and a *Showcase GIF* workflow makes the animation on GitHub.

## 0.58.30 — Text along a path: follows its boolean group, and handles (2026-11-14)

- **Fixed:** a text along a shape kept following the shape's own outline after the shape was put into a boolean group; it had to be set along the path again. It follows the group's result now (what is seen), and the shape again when the group is let go. Text inside a shape does the same.
- **Added:** two handles on a selected text along a path: a diamond on the path slides the text along it (*Start at*), two arrows above the letters set how far off the path it sits (*Off the path*). On an open path *Start at* can be below 0, so a text held at its middle or end slides back too.

## 0.58.29 — One look for every field; sub-menus as forms (2026-11-14)

- **Changed:** every field of the app (numbers, text, lists) has one look: one height, edge, corner and font. Numbers are right-aligned, without spin arrows.
- **Changed:** Outline options, Paragraph and box options, Font options and Columns and rows are forms as the chips' options are: values, choices, switches, then more, a name at the left and the control at the right. Their on/off options are switches.
- **Changed:** the names in these forms are small and muted, so the values read first.

## 0.58.28 — Text along a path: where along it, and which side (2026-11-14)

- **Fixed:** for a text along a path, *Along the path* (Start, Middle, End) and *Side* (This, Other) in Paragraph and box options did nothing: their buttons' attributes (`data-pathAlign`) were lowered to `data-pathalign` by HTML and never read. They are `data-path-align` and `data-path-side` now.

## 0.58.27 — The bars' places are the app's own (2026-11-14)

- **Changed:** the Properties options stand as chips near the selection, the Actions bar at the bottom with its group names over its buttons: the app's own places, no longer settings. The three rows (Properties, Actions bar, Actions bar group names) are gone from Settings > Appearance, and an install that had others is moved to these once.

## 0.58.26 — A speech balloon's options in the Properties bar (2026-11-14)

- **Changed:** the Speech balloon panel is gone: its options are in the Properties bar, as four groups that are chips by the selection with the forms of every chip: **Body** (shape, preset, hand-drawn, double line, seed; Save as style, Convert to path, Connect balloons), **Tail** (kind, widths, round tip, base; Add tail, Remove tail; which tail when there are several), **Text in shape** (across, down, padding, too much text; Fit text to shape) and **Connector** (its kind, width and bend). Sliders became number fields, as every value of the bar (drag one sideways to change it).
- **Added:** icons for a tail, a connector, Add tail, Remove tail and Fit text to shape (none had one).

## 0.58.25 — "Text", not "words", where it is any text (2026-11-14)

- **Fixed:** after a choice in a menu of the text format bar the focus went to the menu: what was typed next went nowhere, and Escape no longer finished the text; the keys now go on into the text (the first Escape closes the menu, the next finishes the text).
- **Fixed:** while a colour was dragged in the colour picker, the chips by the selection showed the Select tool's own options (Brush, Options) in place of the selection's (Size...); a colour tried in the picker or a field is no drag on the canvas.
- **Changed:** the text format bar shows no group names (its groups and the lines between them stay).
- **Fixed:** what applies to any selected text, a letter too (its link, colour, size and font; a balloon's text; Remove format; the signs that wrap a selection), said "words"; it says "text" now, in the app and the README. "Words" stays where it means words (search words, words in braces of a name pattern, a word that does not fit on a line).

## 0.58.24 — The text format bar stands where the Properties bar does (2026-11-14)

- **Changed:** while words are typed, their format bar stands where the Properties bar is: just above the words when it is near the selection, at the top otherwise (the rule of the chips by the selection, shared).
- **Changed:** the format bar's groups are named as the Actions bar's (Style, Words, Paragraph, Finish), under, over, on hover or not, as Settings > Appearance says.
- **Changed:** its menus (size, paragraph, list) stay open after a choice, ticking the choice made, until Escape or a press outside, as every group menu of a bar.
- **Fixed:** a menu of the format bar could cover the words being typed.

## 0.58.23 — Vibrance test measures colourfulness (2026-11-14)

- **Fixed:** the unit test of vibrance measured the change of the RGB spread, which a colour kept inside sRGB in OKLab moves differently; it measures how much more colourful each colour becomes (OKLab chroma): a dull one about 1.9 times, a vivid one about 1.04.

## 0.58.22 — Saturation keeps how light a colour looks (2026-11-14)

- **Fixed:** *Saturation* -100 turned colours of one lightness (only their hue differed, in OKHSL or OKLCH) into different greys, which made it look as if the colour picker changed the lightness with the hue; saturation and vibrance now change only how colourful a colour is, in OKLab, so they become one grey, as light as they look.
- **Changed:** the gradient map places a colour by how light it looks (a grey keeps its place).
- **Fixed:** on a wide window the side panels moved down while the colours of a selection showed under the Properties bar (since 0.58.19; before, they never did).
- **Changed:** shapes with saturation, vibrance or a gradient map are adjusted on their pixels, as pictures are, so a shape and a picture of one colour give one grey. An exported SVG and a playing video keep the colour's luminance instead (the closest a filter comes).

## 0.58.21 — A choice in a list keeps its picker open (2026-11-14)

- **Fixed:** choosing in a dropdown inside the colour picker (its kind, its format), the Adjust panel or a chip's options closed what the dropdown was in; a press in the list, and Enter or Escape there, are the list's alone now.
- **Fixed:** the dropdown in the Adjust panel's Gradient map closed as soon as it opened when the panel was scrolled, and a dropdown listed choices the app hides.
- **Fixed:** in the options of auto layout, *Doesn't fit: Fit* was a bare line of words; it is a row with its icon, *Fit the sheet to what is on it*.
- **Changed:** more room between a chip's icon and its value.
- **Fixed:** since 0.58.19, the side panels stayed lower for good once the colours of a selection had shown under the Properties bar; only the Properties bar's own row keeps its room now.

## 0.58.20 — No lag while dragging on a large canvas (2026-11-14)

- **Fixed:** drawing a marquee or dragging selected things lagged on a canvas with thousands of layers while the Layers panel was open (each move redrew the whole list, and each row looked through every object). The panels and bars are no longer refreshed at each step of a marquee or a move, only when it starts and ends; the Layers panel redraws only when what it lists or what is selected changes, and finds each row's parts at once.

## 0.58.19 — A marquee takes what is inside it; the panels keep their place (2026-11-14)

- **Changed:** a marquee or a lasso takes a group whole only when all of it is inside; otherwise only what it touches. A pencil or ink line, a boolean group and a pattern still come whole, and a click still selects a whole group.
- **Fixed:** a marquee took things too small to see (deep inside a dot when zoomed far out) and whole groups reaching outside the window, and selecting hundreds of things lagged; it now takes nothing under 2 px on screen, and the bars no longer slow down with a large selection.
- **Fixed:** the side panels (and on a small window the tools) moved up and down as the options at the top came and went (chips, or a tool with none, such as the Hand); they now keep their place.
- **Fixed:** on a small window the chips by the selection could run past the right edge (since 0.58.18: their room from the window's sides was the wide room kept for the rotate handle).

## 0.58.18 — The chips by the selection keep its rotate handle free (2026-11-14)

- **Fixed:** the Properties chips by the selection sat so near it that they covered its rotate handle; they now stand clear of it.

## 0.58.17 — The chips by the selection scroll on a small window (2026-11-14)

- **Changed:** on a small window the Properties chips by the selection stay inside it and scroll sideways, with the fade and arrow at the end that has more, as the Actions bar does.
- **Fixed:** a paste right after a dialog or the command palette closed could be lost (the field that had the keys was still taken for the place of the paste while it was going away).

## 0.58.16 — A chip's options stay open while a colour is set (2026-11-13)

- **Fixed:** setting a colour from a chip's options closed them (the colour's live preview was taken for a drag on the canvas).

## 0.58.15 — The colour picker keeps its panel clear (2026-11-13)

- **Fixed:** a colour picker opened from a panel (a palette's colour in the Styles panel) could cover the panel's own rows when it had to move off the selection.

## 0.58.14 — The colour picker by its button again (2026-11-13)

- **Fixed:** the colour picker moved beside the selection whenever its usual place touched the Actions bar, and could cover what a texture is picked from or the next button of a palette; it stays where it always opens (under or over its button) unless that would cover the selection or its own bar.

## 0.58.13 — One dropdown list for the whole app (2026-11-13)

- **Changed:** every dropdown of the app (the bars, the chips' options, Settings, Export, the Library...) opens one list made as the app's menus: the arrow keys move through it and a choice they rest on is taken after a moment with the list still open (a font tried at once), Enter or a click takes it and closes, letters jump to a choice; it is never over the selected things and is at most twelve rows tall.

## 0.58.12 — Chips' options in four kinds of rows; names and icons that say what they are (2026-11-13)

- **Changed:** a chip's options are in four kinds of rows, always in this order with a line between them: values (name left, control right; a colour's swatch at the right), choices, switches (a switch at the right), and what opens more (menu rows with a ›).
- **Changed:** clearer names in the chips' options (Ratio, Common ratios, Gap between items, Align items, Pack items, Order, Kind to edit...); each chip shows the icon its thing has everywhere (the Text tool's, Auto layout's, the fill's), and the Kind chip the chosen kind's own (the Sheet tool's for a sheet).
- **Fixed:** the Colours chip showed with no colours (only the outline's width); a ratio was called "Shape"; with something selected, another tool's options (Eraser, Text, Pen) stood by the selection instead of at the top; the Kind popover's names wrapped; closing a chip's options while one of its fields had the focus could fail (and leave later popovers over their chips); the sideways-scroll arrow showed inside a chip's options.

## 0.58.11 — The colour picker off the selection; full names; Adjust in the Actions bar (2026-11-13)

- **Changed:** a chip's options name every field in full ("Text size", "Line height", "Letter spacing", "Corner radius"), never the bar's short word; Text is three chips (Text, Text outline, Paragraph).
- **Changed:** **Adjust the picture** and **Reset the adjustments** moved from the Properties bar to a new **Adjust** group of the Actions bar, with Copy and Paste adjustments (from Files).
- **Changed:** the chips by the selection hide while something is dragged, as the Actions bar does.
- **Fixed:** the colour picker could cover the selected thing: it may now cover the options it came from instead, never the selection, and stays whole; values with decimals were cut in their fields.

## 0.58.10 — The chips and the text format bar made as the Actions bar (2026-11-13)

- **Changed:** the Properties chips near the selection are made as the Actions bar: one named group per section (its name under or over it, on hover, or hidden, as Settings say for both bars), each chip the section's icon and its value; each section has an icon of its own.
- **Changed:** the text format bar is made as the Actions bar: groups (style, words, paragraph, finish) with a line between them, and the size of the words, the headings and the lists in group menus.
- **Fixed:** the name of a pressed option in a chip's popover (Keep out of the layout) had too little contrast; the colour picker beside its bar could cover the dock; choosing another shape kind after drawing changed the shape just drawn instead of the next one.

## 0.58.9 — Near the selection, cleaned up; one rule for the tools that make things (2026-11-13)

- **Removed:** the Properties panel, value chips at the top as a choice of their own, and the Actions bar's groups as chips; **Properties** is the bar at the top or **Near the selection**.
- **Changed:** a chip's options are a form: one option a row, every field with its own full name (no more "T", "W" or a second Gap without a name), one font and size, as wide as its content; Auto layout is three chips (Layout, Spacing, Columns and order); the colours of several shapes are a **Colours** chip; a fill shows as a dot and an outline as a ring of the same size.
- **Changed:** every tool that makes things (Shape, Balloon, Sheet, Path) keeps the new thing selected and stays the tool; the options edit what was just made and the next one takes them; its own handles (a balloon's tail, a corner's radius dot) and a double-click on it work as with the Select tool (the Balloon tool no longer switches to Select).
- **Fixed:** a chip's popover could jump to a corner of the window when the chips changed (choosing a kind in a mix); with a shape just drawn, the options changed the next shape instead of it; popovers and the colour picker could cover the selection or their own chips; the colour picker was cut short instead of moving where it fits; the Pen's options popover had empty room.

## 0.58.8 — The Properties panel stays closed with nothing selected (2026-11-13)

- **Fixed:** set to open by itself, the Properties panel also opened with nothing selected (for the Select tool's own options); it now opens for a selection, a text being typed in, or a tool with options.

## 0.58.7 — Chips by the selection follow it; tidier fields in the Properties panel (2026-11-13)

- **Fixed:** with **Near the selection**, the chips stayed at the top when something was selected without a click (from Layers, a search, the palette): they now follow the selection after every frame, as the Actions bar does.
- **Fixed:** in the Properties panel and the chips' popovers a field with no name of its own (the second Gap or Pad) stood on a line of its own, and the six flows ran past the panel's edge.

## 0.58.6 — The selection options stay beside the Actions bar (2026-11-13)

- **Fixed:** the layer of the Actions bar's hover names stood between the Actions bar and the selection options bar beside it; it is now first in their row.

## 0.58.5 — Value chips, the Properties panel and chips by the selection (2026-11-13)

- **Added:** Settings > Appearance > **Properties**: the options of what is selected in the bar at the top (as before), as **value chips** (one per group, saying what it is set to, opening its options), in the **Properties panel** (opens by itself with a selection, folds its groups to one line of values, an anchor keeps it open, a short form of only the groups), or as value chips **near the selection** (above it, with a following Actions bar under it).
- **Added:** Settings > Appearance > **Actions bar groups**: buttons, or one value chip per group listing its actions.
- **Changed:** the command palette also finds an option inside a closed chip or a folded group, and opens it first; the hints say where Fill and Outline are for the way chosen.

## 0.58.4 — Hover group names float beside the bar (2026-11-13)

- **Changed:** Actions bar group names set to show on hover float over or under the bar on small labels; neither the bar nor the options bar beside it grows or moves any more.

## 0.58.3 — Hover group names take no room (2026-11-13)

- **Changed:** the Actions bar's group names set to show on hover take no room until the pointer is on the bar (an empty strip showed before); the README's Actions bar row reads in order again.

## 0.58.2 — Where the Actions bar's group names show (2026-11-13)

- **Added:** Settings > Appearance > **Actions bar group names**: under the buttons, over them, either only on hover (not offered on a touch screen), or hidden.

## 0.58.1 — The Actions bar names its groups (2026-11-13)

- **Changed:** the Actions bar's groups show their names under their buttons (Items, Files, Edit shapes, Arrange, Attach, Selection), always in the same order.
- **Added:** **Find** at the end of the Actions bar opens the command palette, to find any option or action by its name.

## 0.58.0 — Adjustment shapes, 3D line art, auto layout for real boards, a warm grey brand (2026-11-13)

Everything since 0.57.0, in one release (0.57.1 to 0.57.22).

- **Added:** adjustment shapes: a shape's adjustments act on what lies under it, inside its outline (a blurred or pixelated part of a picture), with blur types (motion, zoom, spin), pixelate, advanced controls and stronger ranges.
- **Added:** line art of 3D models from their own edges: outline, creases and hidden edges, shading (hatching, dots, stippling), a hand-drawn look, eight Line styles and your own, *Save the lines as SVG*; the 3D view in tabs, usable on a small screen with pinch.
- **Added:** **Extract this page** in the PDF view: the page becomes a picture in the library, at 150, 300 or 600 dots an inch.
- **Added:** auto layout grows up: live reflow while dragging, **Masonry** and **Justified rows**, a grid's columns and rows (hug, set size, share) and spans, padding and gap handles on the canvas, an **Order** rule (name, newest first, largest, kind), **Layout styles**, a filling thing's least and most size, columns chosen by the items' shapes, and **Keep it tidy** in Arrange.
- **Added:** **Conceal folder** in the Library: a folder's items are listed only when it is opened.
- **Added:** markdown in notes: pasted markdown words become formats, copying gives markdown, *Lines with marks into lists*, and *Markdown marks make formats* (off at first).
- **Added:** the outline's width in the bar.
- **Changed:** a laid-out sheet's size is one plain choice (Fits contents, Set width, Set height, Set size); resizing one by hand keeps the other side fitting, and **Doesn't fit: Fit** shows when something runs past a sheet of a set size.
- **Changed:** the brand and the default theme are a warm grey, Stone, with the logo's orange dot; the README's one-minute animation is made again with the new features.
- **Changed:** Library folders open with a click on their row; Settings uses the room of a wide screen.
- **Fixed:** the Layers panel's opacity slider could not be dragged with a mouse (issue #2).
- **Fixed:** a picture set to Fill in an auto layout was stretched out of shape; emptying Columns did not go back to automatic; auto layout settings and a picture's library date were lost on reload and paste; aligning things on a laid-out sheet was undone at once.
- **Fixed:** wheel and touchpad zoom stuttered on views with large pictures (tiles built and thrown away at every level), and a zoom-out showed a blurred strip at the bottom of the view.
- **Fixed:** long films in the desktop app play at once instead of after their whole file is read.
- **Fixed:** an adjustment shape drew a thin line round itself; long note titles were cut off on their cards; a setting's choice with quotes in its value was lost.

## 0.57.22 — Auto layout audited: pictures keep their shape (2026-11-13)

- **Fixed:** a picture set to Fill on a laid-out sheet was stretched out of shape (a wide photograph squashed into a tall cell); it now grows as large as its room allows and keeps its shape. Its choice reads Fill the room.
- **Fixed:** emptying Columns did not go back to automatic columns; it kept the last number.

## 0.57.21 — A sheet's size in plain words, and nothing cut off by a resize (2026-11-13)

- **Changed:** auto layout's two Hug toggles are one **Size** choice: Fits contents, Set width, Set height or Set size.
- **Changed:** resizing a laid-out sheet by hand sets its width (a column: its height) and the other side keeps fitting what is on it, so pictures are no longer cut off at its edge.
- **Added:** **Doesn't fit: Fit** in the bar when something runs past the edge of a sheet whose size is set.
- **Changed:** Pack start is hidden when it cannot do anything (a masonry, or a sheet that fits its contents along the flow), instead of greyed out.
- **Fixed:** the bar showed Columns and Row together whatever the layout; each shows only for the layout it belongs to.

## 0.57.20 — The border of a zoom-out drawn exactly (2026-11-13)

- **Fixed:** zooming out on a busy canvas, a strip along the bottom of the view showed a blurred, scaled-down picture for a moment where the exact one should be drawn (the last row of tiles reached past the view it was made for).

## 0.57.19 — The README animation in the new brand, with the new features (2026-11-13)

- **Changed:** the one-minute animation at the top of the README is made again: its intro, end and promise cards in the warm grey brand (Stone) instead of Viridian, the lock screen in the default theme, the theme swatches as the Theme colour presets, and every clip recorded from the current app.
- **Changed:** it shows auto layout going from a grid to masonry and justified rows, an adjustment shape pixelating a print, and a 3D model turned into line art.

## 0.57.18 — Auto layout settings kept on reload and paste (2026-11-13)

- **Fixed:** how a thing takes part in an auto layout (Fill, Keep out of the layout, its span and limits) was lost when the canvas was opened again or the thing was pasted.
- **Fixed:** a picture's library date (for a layout's date order) was lost the same way.

## 0.57.17 — A warm grey brand (2026-11-13)

- **Changed:** the brand and the app's default theme are a warm grey, Stone (theme colour 70°, colourfulness 20%), instead of Viridian; the logo keeps its orange dot. Viridian stays a Theme colour preset, and Stone is a new one.
- **Changed:** the canvas's origin axes are always the brand's orange and the snap guides always magenta, whatever the theme colour, so they stay easy to see on a grey theme.
- **Changed:** the favicon, the desktop app's icon and window background, the logo files, the README header, the cover, the social preview and the brand board are drawn again in the new colours.

## 0.57.16 — Auto layout columns by the items' shapes (2026-11-13)

- **Added:** **Auto: by shape** for a grid's or masonry's columns when none are set: from the items' shapes, a board about as wide as tall, or one that fills a sheet whose size you set (ADR 0195). New layouts and Keep it tidy start with it.
- **Changed:** **Auto: by count** keeps the former rule (about as many columns as rows); layouts made before keep it, so nothing on them moves.
- **Fixed:** the Layers panel's opacity slider could not be dragged with a mouse, only clicked (GitHub issue #2): the panel was drawn again under it at each step of the drag.

## 0.57.15 — Arrange and auto layout work together (2026-11-13)

- **Added:** **Keep it tidy** in the Arrange menu (and Settings > Drawing and selection): Arrange in a grid makes the grid as a sheet with auto layout, which stays a grid as things are added (ADR 0194).
- **Added:** auto layout can order by date: newest first, by when a picture's file came into the library.
- **Changed:** on things a sheet with auto layout places, Align and distribute are greyed out (the sheet's alignment does it), and an Arrange order becomes the sheet's Order rule.
- **Fixed:** aligning or distributing things on a sheet with auto layout was undone at once, or changed their order.

## 0.57.14 — Auto layout: live reflow, masonry, justified rows, grid tracks and more (2026-11-13)

- **Added:** while a thing is dragged on a sheet with auto layout, the others make room for it live, closing the gap behind it and opening one where it would land, on another such sheet too (ADR 0193).
- **Added:** two more flows: **Masonry** (columns of one width, each picture in the shortest) and **Justified rows** (every row one height, as wide as the sheet).
- **Added:** a grid's **columns and rows**: each hugs, has a set size or takes a share of the room; a thing can **span** several columns and rows.
- **Added:** padding and gap **handles** on a selected sheet with auto layout, dragged on the canvas.
- **Added:** an **Order** rule for a layout: name A–Z or Z–A, largest first, by kind, kept as things are added.
- **Added:** **Layout styles**: save a sheet's layout in the Styles panel and give it to other sheets.
- **Added:** a filling thing's least and most size, in % of the room.
- **Changed:** the greyed-out packing control says why it cannot pack.

## 0.57.13 — A PDF's page extracted as a picture (2026-11-13)

- **Added:** **Extract this page** in the PDF view: the page in sight becomes a picture in the library, at 150, 300 or 600 dots an inch (Settings > Saving to the library), named, filed and tagged as an extracted frame is (`book-p03.png`); from a PDF's card on a canvas it is placed beside the card (ADR 0192).
- **Changed:** the Extracted frames settings speak of PDF pages too: their name, format, folder and tags apply to both.

## 0.57.12 — Line art of 3D models from their own edges; the 3D view on small screens (2026-11-13)

- **Added:** lines of a 3D model found from its own edges (*Find by: Model edges*, the new default; ADR 0191): the outline, creases where faces meet at a sharper turn than an angle you set, and the edges behind, dashed, each with its own width and colour.
- **Added:** shading in a 3D view's lines: hatching, cross-hatching, halftone dots or stippling where the view's lights leave the model dark, with their colour, spacing, strength, width and angle.
- **Added:** hand-drawn 3D lines: a wobble, far lines faded, near lines thicker.
- **Added:** lines on a fill: the model in one flat colour under its lines.
- **Added:** **Line styles** in the 3D view's bar: Blueprint, Ink, Architectural, Etching, Patent, Comic dots, Pencil and Toon, and your own, saved as 3D line styles in the Styles panel for any model.
- **Added:** **Save the lines as SVG** in the 3D view: the line art as an SVG file, each kind of line in its own group.
- **Added:** the 3D view's settings in three tabs (View, Lines, Light); in a narrow view they are a sheet under the model and the bar's other buttons are in its More menu; two fingers pinch to zoom and move together to slide.
- **Changed:** **Place the lines** places the lines from the model's edges as they show (outline, creases, hidden edges, tones and the fill, each kind in its own paths); lines found from the picture are placed as before.

## 0.57.11 — Note cards show their titles whole (2026-11-13)

- **Fixed:** in the library, a long note's card was narrow (it took the shape of the whole page, as tall as the note) while its picture is the top of the page, so the title was cut off at both sides. Every note's card now has its picture's shape.

## 0.57.10 — A long wheel zoom draws directly instead of building tiles it throws away (2026-11-12)

- **Fixed:** a long wheel or touchpad zoom over a canvas with large pictures stuttered: a view judged costly built a whole new set of tiles at every level the zoom crossed (20 to 37 ms each, a large picture drawn once in each tile it covers) where drawing the view directly took about 2 ms. While a zoom is in progress, such a view is now drawn directly until the zoom holds still.

## 0.57.9 — Notes read markdown that comes as words, and copy as markdown (2026-11-12)

- **Fixed:** markdown pasted into a note as words (a chat app's copy button, a `.md` file in a text editor) stayed words: its lists, headings and quotes were paragraphs, and saved, their marks were escaped (`1\.`, `\-`). It is read as markdown now; words with no marks, and anything pasted in a code block, stay words.
- **Fixed:** copying or cutting part of a note gave only its bare words: it gives markdown now (a heading selected whole with its `#`, list items with their marks), with the page beside it for apps that take pages.
- **Added:** **Lines with marks into lists** in a note's `/` menu: lines that start with `1.`, `-`, `#` or `>` but are words (their marks escaped in the file) become the list, heading or quote they say; one undo step.
- **Added:** **Markdown marks make formats** (Settings > Notes, off at first): `-`, `*`, `+`, a number with `.` or `)`, `>` and `#` typed at a line's start, then a space, make a list, a quote or a heading.

## 0.57.8 — Wheel zoom no longer rebuilds the view at every level (2026-11-12)

- **Fixed:** after one slow build of the view, a wheel or touchpad zoom built a whole new set of tiles at every level it crossed, light views too, so it stuttered (the cost of a view was judged only from a set built in one frame, and a view judged costly builds its sets a few tiles a frame, so it was never judged again). Every set started for a view now judges it once it is whole.
- **Added:** the `Tests` workflow runs only the tests it is given (*Run workflow* with a `spec`), many times in one browser set-up, with their traces kept, to chase a failure that comes now and then.

## 0.57.7 — Advanced adjustment controls; adjustment shapes without a seam (2026-11-12)

- **Added:** advanced controls folded under Blur, Sharpen, Grain and Pixelate in the Adjust panel (ADR 0190): a motion blur's offset, a zoom or spin blur's centre, a blur's quality, sharpening's radius, grain's size and colour, pixelate's round dots.
- **Fixed:** an adjustment shape drew a thin line round itself on the canvas and in exported pictures (what lay beneath showed through at its edge).

## 0.57.6 — Blur types, pixelate, stronger adjustments (2026-11-12)

- **Added:** a blur's *Type* in the Adjust panel: **Motion** (with an angle), **Zoom** and **Spin** beside the usual soft blur (ADR 0189).
- **Added:** **Pixelate**: square cells, a tenth of the object at 100.
- **Changed:** adjustments go further: exposure, temperature, tint and the primaries to ±200, contrast, saturation and vibrance to 200, blur to 400, sharpen and grain to 200, shadow blur and spread to 400.

## 0.57.5 — Adjustment shapes (2026-11-12)

- **Added:** adjustment shapes (ADR 0188): **Adjust what is under it** in the Adjust panel makes a shape's adjustments act on what lies under it, inside its outline. A circle with no fill and a blur over a picture blurs that part of it; it follows the shape, is picked anywhere inside, has its own row in Layers and its own icon. Any shape made with a shape tool, not a line or a path. Exports draw it; an SVG writes what is under it again through its filter.

## 0.57.4 — Concealed folders' setting on one line (2026-11-12)

- **Fixed:** Settings > Privacy › Concealed folders said what it is on more than one short line.

## 0.57.3 — Conceal a folder (2026-11-12)

- **Added:** **Conceal folder** in a library folder's ⋯ menu, a view filter: its items, and its subfolders', are listed only when that folder (or one in it) is opened, not in All items, a search, a file type, a tag, another folder, Similar images, the Library's and notes' pickers or a note's suggestions; nothing of the folder or its items changes. A fog mark on its row, **Reveal folder** to list them everywhere again, kept in the workspace; Settings > Privacy counts and lists the concealed folders.

## 0.57.2 — Long films start at once, pinned folders' pin before the count (2026-11-12)

- **Fixed:** in the desktop app a video or sound file of `library/` plays as it is read (a part at a time from the workspace folder), in the gallery and on the canvas: an hour-long film started only after its whole file was read into the page (most of a minute), and its details read it whole again; in the gallery a film past the import limit plays too.
- **Changed:** a pinned folder shows its filled pin just before its count, not at the row's edge.

## 0.57.1 — Outline width in the bar, folders without arrows, wider Settings (2026-11-12)

- **Added:** the outline's width beside **Outline** in the bar, between the colour and Outline options, for every selected object that has an outline: type it or drag the field.
- **Changed:** Library folders open and close with a click on their row (no arrow); a folder with subfolders shows a small branch mark before its count; a pinned folder always shows its filled pin.
- **Changed:** Settings uses the room of a wide screen: up to 1600 px, a tab's cards in two columns.
- **Fixed:** a setting's choice whose value has quotes (a font's name) lost it; a settings row left out still showed.

## 0.57.0 — Smooth pan and zoom, auto layout, Export by pattern (2026-11-11)

Everything since 0.56.0, in one release (0.56.1 to 0.56.40).

- **Added:** the pan and zoom standard: a *Pan and zoom* workflow pans and wheel-zooms the *Powers of two* showcase (about 7,000 objects) with real input on every push and pull request, held to a fixed budget (`scripts/lib/pan-zoom-budget.mjs`); `npm run release` needs it passed on the commit. Its first run caught a slip of 0.56.40 (a view judged light built a set between wheel notches only to throw it away: 984 tiles in a slow wheel zoom); a run of zoom changes waits for the zoom to hold still on every view again.
- **Added:** auto layout on sheets (`Shift+A`): a row, a column, a wrap or a grid, with gap, padding, alignment and packing; a sheet hugs its contents or keeps its size, and things on it can fill the room or stay out of the layout.
- **Added:** Export of several items chooses what goes without leaving the dialog (a click, `Ctrl`+click, `Shift`+click, *All*, *None*), names the files by a pattern with their list shown first, saves name formats as styles, sizes each by a rule (same width, height, longest side or a scale), adds `@2x`/`@3x` copies and SVGs, and sends them as separate files, PDF pages or one picture.
- **Added:** one name pattern for Export and the Library's Rename: `###` numbers with as many digits as `#`, `{name}`, `{date}` and `{date:FORMAT}` (today, a day you set, or each item's date added), with token chips in both.
- **Added:** Export on-screen sizes (1× to 4×), padding, any background, export presets, *Export again*; a wider dialog.
- **Added:** custom ratios for sheets and shapes, and the ratio field for one shape; the ratio shows while drawing.
- **Added:** drag layers into and out of groups, boolean groups and sheets in the Layers panel; one list of what is under the pointer and what the selection holds (Ctrl and a long press), up to 16 rows, scrolling.
- **Added:** drawing snaps to corners, edges, middles and the grid, as resizing does; each tool shows its own cursor with its icon.
- **Added:** words copied in another program paste on the canvas as a text; the start screen and files put in from outside say how far they are; *Reload the library*; the technical info bar shows the Library's timings and, in the desktop app, each process's memory.
- **Added:** the README written again around what each feature is for, with a picture of every feature in use, each made by a test (`tests/shots/`, the `Screenshots` workflow, `check:shots`).
- **Changed:** leaving the canvas for the Library lets go of its tiles and pictures; undo keeps at most 64 MiB; the Library keeps 600 thumbnails.
- **Changed:** the Styles panel lists its kinds in one menu; *Back to top* is a button over the Library's grid; a balloon's words and connectors belong to it in Layers.
- **Fixed:** panning a big drawing dropped to 10–20 frames a second (a pan of a fraction of a pixel redrew every tile on every move), and zooming one dropped to about 20 with a long frame at each level and bare patches when zooming fast. Both now hold about 60 on the showcase.
- **Fixed:** hiding a placed item made the open canvas's next save fail with "changed elsewhere".
- **Fixed:** an open note could close by itself when its file got a new version; a note took long to open.
- **Fixed:** Firefox copy, cut and paste on the canvas; cut, copy and paste in the desktop app and the command palette, and of shapes with words and connectors.
- **Fixed:** a blur or shadow on a clipping sheet spread past its edge, and a video on one showed whole.
- **Fixed:** pressed buttons lost their fill under the pointer; the Library and Canvas buttons are joined again; the Export dialog's look, its colour menus, and `{name}` keeping a file's extension.

## 0.56.40 — No bare patches while zooming fast (2026-11-11)

- **Fixed:** zooming fast on a big drawing showed parts of the view blank for a moment (filling from the top) while its tiles were built: where the old tiles did not reach (zooming out, or over a set still half built) nothing was drawn under the tiles still to build. That part is now drawn exactly, a half-built set is shown over the older whole one, and tiles are built from the middle of the view outwards.
- **Changed:** waiting for the zoom to hold still before building tiles applies only to a heavy view; a light one builds them at once, as before.
- **Added:** a README picture of renaming several items with a dated, numbered pattern; the Export picture uses `###` for its numbers.

## 0.56.39 — Smooth zooming on big drawings (2026-11-11)

- **Fixed:** zooming a canvas with thousands of objects dropped to about 20 frames a second after the pan fix: a pan or zoom on a heavy canvas could be taken for a rest mid-move, a dense view was judged only by its drawing time, and a zoom past the scaled preview, or a view coming to rest, drew its whole new set of tiles in one long frame. Now the view rests only when it has not moved and no pointer is held, a view of many objects counts as dense, a set is built only once the wheel holds still, and a new set is built a few tiles a frame over the old one drawn scaled. On the *Powers of two* showcase (about 7,000 objects) wheel zooming holds 60 frames a second (frame p95 17 ms, was 33 ms); on a synthetic drawing whose 6,000 strokes all cross every tile, the longest frame fell from 1.8 s to 0.5 s (one tile).
- **Added:** the *Bench pan* workflow zooms with the wheel too (slow and fast) and can run on the showcase at a bookmark; it counts the tile sets thrown away.

## 0.56.38 — The note editor stays open through a new version of its file (2026-11-11)

- **Fixed:** an open note could close by itself (or seem not to open) when its file got a new version (its properties written into it after a tag or field change, or saved elsewhere): the Library redrew before the new version was listed and took the note for deleted. It now closes only once the library says the item is gone.

## 0.56.37 — Smooth panning on big drawings (2026-11-11)

- **Fixed:** panning a canvas with many strokes dropped to 10–20 frames a second: a pan by a fraction of a pixel (the pointer between pixels, as Wayland, scaled screens and touchpads report it) threw away every tile of the view and drew them all again, on every move. The tiles are now kept while the view moves (drawn at the nearest whole pixel) and drawn again exactly once it rests. In the pan benchmark, tiles drawn in 4 seconds of panning fell from 5,742 to 35 and a frame from about 250 ms to 17 ms.
- **Added:** `scripts/bench-pan.mjs` and the *Bench pan* workflow: panning a drawing of long strokes with real mouse drags, with a CPU profile of where the time goes.
- **Changed:** the README's two Export pictures show the shared name pattern chips.

## 0.56.36 — One name pattern for Rename and Export, with dates (2026-11-11)

- **Added:** dates in names, in the Library's Rename and in Export: `{date}` (2026-11-11) or `{date:FORMAT}` in any arrangement of `YYYY` `YY` `MM` `DD` `HH` `mm` `ss` (`{date:YYYYMMDD}`, `{date:DD.MM.YY}`, `{date:YYYY-MM-DD_HHmm}`). A Date row, shown while the pattern holds a date, chooses *Today*, *This date* (a day you set) or, in Rename, *Date added* (each item's own).
- **Changed:** Export numbers files as Rename does: `###` is the number with as many digits as `#` (`####` → 0001), from a *Starting with* number; `{n}` still works, as `##`. The built-in name formats use `###`.
- **Added:** token chips in Rename too (`{name}`, `###`, `{date}`, `{date:YYYYMMDD}`), the same as Export's.
- **Fixed:** an export preset now keeps the name pattern, the size rule, the extra versions, the first number and the date, as 0.56.33 said it would.
- **Fixed:** a name holding `#` (as `draft #2`) was numbered again by Rename's `{name}`; what a token puts in is no longer read as part of the pattern.

## 0.56.35 — Ticking export items with a click, Ctrl and Shift (2026-11-11)

- **Fixed:** an item of an export of several was ticked or unticked only by a click right on its small box; a click anywhere on the item does it now.
- **Added:** `Ctrl`+click (`⌘` on a Mac) ticks or unticks several items one by one, and `Shift`+click sets a whole run of items like the last one clicked.
- **Changed:** the README's two Export pictures show the dialog as it is now.

## 0.56.34 — Export names without a second extension (2026-11-11)

- **Fixed:** `{name}` kept the extension of a picture's own file, so an export of `pumpkin.svg` was named `pumpkin.svg.png` (and a ZIP `pumpkin.svg-and-2-more`); it now drops it.
- **Fixed:** the count under the pictures of an export of several said every item even with some left out; it counts what is ticked.

## 0.56.33 — Export: choose what goes, name the files, size them by a rule (2026-11-11)

- **Added:** a tick on each item of an export of several: untick one to leave it out without leaving the dialog, or use *All* and *None*; `Space` ticks or unticks the item in focus, `Delete` leaves it out. What is left out fades and loses its number; sizes, names and files follow what is ticked.
- **Added:** file names by a pattern of words and tokens: `{name}`, `{n}` (01, 02 …), `{w}`, `{h}`, `{canvas}`, `{date}`, `{format}`, with the files it makes listed before you export (two alike get `-2`); click an item's name to give it its own. The ZIP or PDF of several has a name of its own.
- **Added:** name formats: built-in patterns and your own, saved from the dialog as a new kind of style (*Name formats* in the Styles panel), so they go with the workspace's backups.
- **Added:** *Size of each* for several items: the same width, the same height, the same longest side, or a scale of each one's size on the canvas (1× to 4×).
- **Added:** *Also*: extra versions of each file, `@2x` and `@3x` copies, and an SVG beside each picture that is vectors.
- **Added:** Settings > Saving to the library: the name pattern and the size rule a new export starts with.
- **Changed:** how several items leave is one choice, *Output*: separate files (a ZIP), PDF pages, or one picture (it replaces the *Each on its own* and *All as one picture* buttons). Export presets keep the name pattern, the size rule and the extra versions too.
- **Changed:** a file's name starts from the item's name (the pattern `{name}`), no longer with its size added; a shape is named for what it is (a rectangle, a star, a speech balloon) rather than "shape".

## 0.56.32 — Hiding a placed item no longer trips the canvas's save (2026-11-11)

- **Fixed:** hiding a library item placed on the open canvas (and, at each start, an item hidden earlier) made that canvas's next save fail with "changed elsewhere": taking the item's file name off every canvas also rewrote the open one in storage behind its back. The open canvas now takes the name off in memory and saves it itself; storage changes only the other canvases, as renaming a tag or deleting everywhere already did.

## 0.56.31 — The desktop app's pictures made by tests too (2026-11-11)

- **Changed:** the desktop app's README pictures (a project's workspace folder with Switch workspace, its Trash) are a shot test in Electron (`tests/shots/desktop.shot.ts`), like every other picture; the last screenshot script and its helper are removed.
- **Added:** README pictures of sharing the workspace on the local network, keeping a key frame of a clip as a picture, and a long contour drawn with the Pen's stabilizer.
- **Changed:** the comic page's picture is framed smaller (under 80 KB).
- **Removed:** the picture of the window's own row (its section keeps its description).

## 0.56.30 — The README written again, its pictures made by tests (2026-11-11)

- **Changed:** the README is written again as a manual of the app as it is: an area for each kind of work, each feature in its own section with what an artist uses it for, a picture of that use, and how it works; every limit kept in Limitations.
- **Changed:** its pictures are all new, one for each feature with an interface (small ones too: flip, corners, a value study, a balloon's tail, properties, the padlock, the tools' menu), each a real piece of work: public-domain artworks from The Met Open Access (credited in `docs/screenshots/CREDITS.md`), lettered comic balloons, fonts that fit (Comic Neue, Bangers, Caveat, Cormorant Garamond; SIL Open Font License), in both themes and several theme colours.
- **Added:** README pictures are Playwright tests in `tests/shots/` on the end-to-end harness, with a manifest of each picture's section, use and alt text; the `Screenshots` workflow runs them in parallel and keeps a trace of any that fails; `npm run check:shots` (in CI) fails when the README and the manifest disagree.
- **Added:** the README's rules and the screenshot rules, in `CLAUDE.md`.
- **Removed:** the older screenshot scripts (`scripts/showcase/shots*.mjs` but the desktop one), the journey picture of an earlier dive, and the script that made it (`scripts/showcase/dive.mjs`).
- **Changed:** the animation at the top of the README is a new one-minute video of the app in use, as a GIF: boards, crop and auto layout, drawing, shapes, vectors, masks, gradients and colour, comics and lettering, the Library, its viewer, PDFs and 3D models, notes, export, the endless canvas, hidden items and the lock screen, theme colours.

## 0.56.29 — Back to top beside the filter chip (2026-11-10)

- **Changed:** *Back to top* is a button with its words over the bottom of the Library's grid, in the middle, in the look of the chip of what is filtered, beside it when that shows (it was an arrow in the status bar).

## 0.56.28 — Measuring what makes the Library stop (2026-11-10)

- **Changed:** the canvas's last edits are saved beside the Library as it opens, not before (it showed a moment later); when the save had something to write, the Library is read again then.
- **Changed:** the hidden mode chip's buttons use the app's common icons: a pin to stay in hidden mode (filled when on, as a pinned folder), *Exit* with the exit icon, *Lock* with the lock of *Lock selection*.
- **Fixed:** a paste the canvas takes stops there only when the browser sent it to a hidden text box that does not have the keys (Firefox); a page's own listeners get it otherwise.
- **Added:** **Reload the library** at the end of the Library's status bar: it is read again and every card drawn anew, for when something looks out of date.
- **Fixed:** opening the Library again with nothing changed in it laid out, counted and drew every card again (over a second in a library of 7,000 items, before it could scroll); the same listing is now kept and nothing is done again.

- **Added:** *Information shown: Technical* also shows how long the Library took to be read and drawn the last time and its slowest steps (saving the canvas, reading the list, the canvas tags, filtering, drawing), the longest time the page could not answer in the last minute (Chromium and the desktop app), and, in the desktop app, what each of its processes holds in memory (the app, the page, the GPU), as the system's own list shows it.

## 0.56.27 — Less memory when going from the canvas to the Library (2026-11-10)

- **Changed:** leaving the canvas for the Library (or Settings) lets go of its tiles and of the pictures it had decoded; they are made again when you come back (the first frame back is a little slower). Editing on the canvas and then searching and browsing the Library no longer stacks the two in memory.
- **Changed:** the undo history keeps at most 64 MiB (was 256 MiB): big edits keep fewer steps.
- **Changed:** the Library keeps the thumbnails of the last 600 cards seen for a quick redraw (was 3000).
- **Changed:** *Information shown: Technical* is one row whose segments are shown whole: when it is longer than the bar it scrolls sideways (the wheel, or a drag on a touch screen), with no scrollbar and the shared fade at the end that has more.
- **Changed:** the Library's *Reset all filters* button (the funnel with a cross) shows while a search is typed too, as a search filters the list, and clears it with the other filters; *Show all items* over the grid does the same.
- **Fixed:** a paste the canvas takes stops at the canvas only when the browser sent it to something without the keys (Firefox); elsewhere it goes on to the page as before.
- **Fixed:** the Layers drag test asks for a row's box again while the panel is drawn again.
- **Fixed:** a note took long to open, even a short one, or stayed blank: before showing it the editor waited for every font file of the library to load, for the list of every item that `[[` can link to (7,000 in a large library) and for the note templates. The note now shows at once; the `[[` and `#` lists fill in a moment later, and the fonts and templates are waited for less than half a second (a font that takes longer is in the menu the next time).
- **Added:** *Information shown: Technical* counts the Library's thumbnails held, beside the canvas's pictures, tiles and undo history.

## 0.56.26 — Firefox pastes on the canvas (2026-11-10)

- **Fixed:** in Firefox, Ctrl+V on the canvas still pasted nothing: Firefox sends the paste to a hidden editable box that holds a selection, whose own handler took it first. The canvas now takes a paste before anything else on the page (unless a field or an editor has the keys).

## 0.56.25 — Firefox copies and pastes on the canvas (2026-11-10)

- **Fixed:** in Firefox, copy and paste on the canvas did nothing: Firefox names a hidden editable box as the target of the copy and paste events, so they were taken for a copy inside a text field. Copy, cut and paste now go by where the keys are (the focused element, or the page).
- **Fixed:** the resize-snap test accepts a pen stroke snapped by its bottom edge (it keeps its proportions, so the nearer edge holds).

## 0.56.24 — Firefox copies the canvas's objects; test fixes (2026-11-10)

- **Fixed:** in Firefox, Ctrl+C after Ctrl+A copied the page's text, not the objects: Ctrl+A on the canvas no longer selects the page's text as well, and while the canvas has the keys a copy or cut is of the objects, whatever the browser names as the event's target.
- **Fixed:** tests: the auto layout test finds its new shape by id (the layout deals the stacking order again, so it is not the last in the list); the balloon test opens the group in Layers only when it is folded; the copy test says what the browser sent when a paste fails (debug hook `clipboard()`).
- **Fixed:** tests: the resize-snap test drags the corner along the box's diagonal (a pen stroke keeps its proportions); the Ctrl list test waits for the rows to be drawn again after a scroll; the balloon test picks the words through the debug hook; the auto layout test draws its new shape in the gap.

## 0.56.23 — Firefox pastes copied things; test fixes (2026-11-10)

- **Fixed:** in Firefox, Ctrl+C and Ctrl+X on the canvas copied nothing (so Ctrl+V pasted nothing): Firefox sends no copy or cut event when no text on the page is selected. The selected objects are now copied or cut all the same when no event comes; and when no paste event follows Ctrl+V within a moment, what was copied here is pasted, once.
- **Fixed:** the auto layout controls used an attribute the Library's view buttons already had; renamed.
- **Fixed:** tests: the resize-snap test puts its picture on a sheet with *Put on a sheet* (one item); the balloon test Ctrl+clicks the words where they are drawn (a plain click picks their group); the resize-snap test drags a corner and allows a balloon's outline its known pixel; the Layers drag test waits for the row after the panel is drawn again.

## 0.56.22 — Auto layout on sheets (2026-11-10)

- **Added:** auto layout on sheets (ADR 0186): `Shift+A`, the Sheets menu or the sheet's badge in Layers lays out what is on a sheet as a row, a column, a wrap or a grid, with a gap, padding on each side, an alignment across the flow and a packing along it (start, centre, end, spread), all in the Properties bar when the sheet is picked. The sheet hugs its width or its height (as large as its contents) or keeps its size. Anything added to, taken off, resized or moved on the sheet lays it out again in the same undo step; a sheet that hugs lays out the sheet it is on in turn. A thing dropped on the sheet takes the place it is dropped at. Turning it on reads the layout from where things are; `Shift+A` on things that are on no sheet puts them on a new sheet that hugs them.
- **Changed:** the sheet `Shift+A` makes round picked things has no fill (give it one with Fill), as in other tools; *Put on a sheet* still makes a white one.
- **Added:** the Sheets menu offers *Auto layout on a new sheet* for picked things that are on no sheet (what `Shift+A` does), so it is reached without a keyboard.
- **Added:** a thing on such a sheet can fill the room along an axis (width, height or both) or be kept out of the layout (Properties bar).
- **Changed:** a sheet with auto layout that is resized by hand stops hugging on that axis; *Fit the sheet to its contents* is not offered for one (it hugs instead).
- **Added:** unit tests of the placing rule, the derivation, dropping and nested hugging; a sheets test of `Shift+A`, joining, deleting, reordering, the Layers badge and the menu.

## 0.56.21 — What a sheet cuts stays cut, blurred or shadowed too (2026-11-10)

- **Fixed:** a blur or a shadow on a shape, text or picture on a clipping sheet spread past the sheet's edge: the sheet cut the object before it was blurred. The cut now goes round the whole of it, adjusted and masked, on the canvas, in tiles and in exported pictures (an SVG already cut it so).
- **Fixed:** a video or GIF playing on a clipping sheet showed whole over the sheet's edge (and its blur with it): it is now cut by the sheet's shape as the canvas cuts it (by the innermost clipping sheet).
- **Changed:** the tests' Adjust panel helper is one (harness `openAdjust`); the sheet test checks that a blur stops at the sheet's edge.

## 0.56.20 — Firefox pastes copied shapes; snap tests fixed (2026-11-10)

- **Fixed:** in Firefox, Ctrl+V after copying shapes, balloons or a mix with pictures pasted nothing: when the browser refuses the newer clipboard, the older way's own copy counted as a new copy from elsewhere and took the focus off the canvas. It no longer does either.
- **Fixed:** the resize and drawing snap tests: a grid step is a power of two (the tests used its exponent as a length), an imported picture is clicked before it is resized (it was the rectangle beside it), and a shape drawn upward ends at its top.

## 0.56.19 — The Ctrl list scrolls past its ends instead of closing (2026-11-10)

- **Fixed:** with *Scroll the Ctrl list at its ends* on, moving the pointer past the list's top or bottom edge closed it; it now stays open there (up to about three rows' height past the edge, over its width) and scrolls that way, faster outside than on its end row.

## 0.56.18 — A taller Ctrl list, and a setting to scroll it at its ends (2026-11-10)

- **Changed:** the list beside the pointer while Ctrl is held is up to 16 rows tall (fewer when the bottom of the view comes first).
- **Added:** Settings › Navigation › *Scroll the Ctrl list at its ends* (off by default): with it on, holding the pointer on the list's top or bottom row scrolls it that way by itself; the wheel still scrolls it either way.
- **Added:** the Ctrl list test checks 16 rows and the scrolling at the bottom row with the setting on.

## 0.56.17 — The small Ctrl list holds every item and scrolls (2026-11-10)

- **Fixed:** holding Ctrl over an empty spot inside the selection opened the big touch menu far from the pointer; it is the small list beside the pointer again, now with every item (no "+ N more"): eight rows high, the wheel scrolls it while Ctrl is held (it does not zoom then), with a thin bar showing where you are; letting go of Ctrl ends it.
- **Changed:** a group's row is its Layers label alone (Group (22)), and its items are indented under it by spacing, not "›".
- **Added:** the Ctrl list test checks that the list holds every row, scrolls with the wheel and leaves the view as it was.

## 0.56.16 — One list to choose from: Ctrl+click and a long press (2026-11-10)

- **Added:** holding Ctrl over an empty spot inside the selection's box lists what the selection holds beside the pointer, the same rows as the list a click opens: a nested group is one row by its name, outlined whole, and a Ctrl+click on it picks the whole group.
- **Added:** Ctrl+click inside the selection's box where nothing can be picked opens a list of what the selection holds: a lone group's items one level in, or each thing of a multi-selection; a row picks it alone (Shift adds or takes it out).
- **Added:** that list, and a long press on touch, are one list (the shared menu, built by one function): what is under the pointer, then what the selection holds. Hidden and locked things under it are rows too: pressed, they are shown or unlocked. A shape's words and a balloon's connector say whose they are.
- **Added:** in both lists a group the selection holds is one row, named by the very labels Layers uses (its name, its operation, or Group (2)), with what is in it (Group (2): Star, Rectangle); every row's name is its Layers label, and its own items are indented under it, each one pickable; the row under the pointer outlines all it stands for.
- **Changed:** while Ctrl is held over an empty spot inside the selection, every item of the selection is listed beside the pointer in the shared menu, a box about eight rows high that scrolls (no "+ N more"); a row outlines only its item and picks it; letting go of Ctrl closes it. A row is ticked when all it stands for is selected.
- **Added:** the first time the list opens, a notice says what it is.
- **Changed:** Ctrl+click on something that can be picked still picks it at once; holding Ctrl still outlines what is under the pointer.
- **Added:** a test of the list for a multi-selection, a group and a hidden thing.

## 0.56.15 — A balloon's words and connectors belong to it (2026-11-10)

- **Fixed:** a speech balloon's words, a connector and its cover piece could end up in another group or sheet than their balloons (dragged apart in Layers, a balloon grouped alone, moved onto a sheet): words were unclipped or behind their balloon, a connector stuck out of a clipping sheet. The document now keeps a shape's words in its group and sheet, just in front of it, and a connector with its cover where both its balloons are (outside a boolean group), whatever moves them: one rule (doc/belongs.ts).
- **Changed:** in Layers a shape's row stands for its words, and a balloon's for its connectors: they are no rows of their own, and the row selects, hides, locks and moves them together. A connector's cover piece is never listed.
- **Changed:** Connect balloons joins balloons on the same sheet only.
- **Fixed:** a balloon's words hidden or locked on their own (picked on the canvas) could not be shown or unlocked again from Layers, even after a reload: a row whose parts are partly hidden or locked shows it, and its eye or lock shows or unlocks all of them.
- **Added:** a test groups a balloon alone and drags another into its group in Layers, and checks where the words, the connector and its cover go.

## 0.56.14 — Drag layers into and out of groups and sheets (2026-11-10)

- **Added:** in the Layers panel a row dropped on the middle of a group, a boolean group or a sheet goes inside it; dropped on the top or bottom edge of a row it goes before or after it, at that row's level (out of a group or a sheet too). Objects, whole groups and sheets with what is on them, as deep as groups and sheets go; it stays where it is on the canvas; one undo step. A line or a highlight shows where it will land.
- **Added:** a shape dropped into a boolean group becomes one of its shapes, and leaves it when dragged out; the result follows.
- **Added:** a group never goes inside itself, nor a sheet onto itself or onto what is on it, nor a locked layer anywhere: a message says why.
- **Added:** unit tests of every move (into, out, deep, boolean, sheets, refused) and a Layers drag test.
- **Changed:** a drop on the middle of a plain row puts it after that row (before it on the top half).

## 0.56.13 — The ratio while drawing (2026-11-10)

- **Added:** while a shape, sheet, speech balloon, text box or note box is drawn, its ratio (width : height) shows beside the pointer, as on a resize: one label for both.
- **Fixed:** the words beside the pointer were drawn only with the Select and Edit nodes tools, so a drawing tool's ratio never showed; they show with every tool.
- **Fixed:** a text or note box being dragged out showed its outline where the pointer was, not where it would snap to.

## 0.56.12 — Each tool's cursor carries its icon (2026-11-10)

- **Fixed:** the tools that draw showed a plain crosshair, the same for every tool. A tool that draws, picks by drawing or erases shows its own icon beside a small crosshair, the icon the rail shows: each kind of shape and of pen its own.
- **Added:** the cursor test checks every kind of shape and pen too, and that no two tools share a cursor.

## 0.56.11 — Each tool its own cursor (2026-11-10)

- **Fixed:** the Shapes, Speech balloon, Path and Sheet tools showed the hand over the canvas, as if it would pan; they show the crosshair. Every tool's cursor is now in one table (the arrow to select, the hand to pan, the text cursor for words, the crosshair to draw, pick by drawing or erase).
- **Added:** a test checks the cursor of every tool of the rail.

## 0.56.10 — Resizing a sheet snaps; drawing snaps (2026-11-10)

- **Fixed:** a sheet resized by a handle (a picture's own sheet too) did not snap: what is on it, which moves with it, counted as lines to snap to and held its side where it began. What moves along (on a sheet, attached) is never a line to snap to, for every gesture.
- **Added:** drawing snaps: a shape, a line, a sheet, a speech balloon, a text or a note box starts on the corner, edge, middle or grid line it is pressed near, and its dragged corner snaps as a resized one does (Ctrl held: no snap; Shift and Alt keep their corner). One rule with resizing.
- **Fixed:** in Firefox, objects copied with Ctrl+C did not paste back with Ctrl+V: Firefox writes the clipboard its own way, so its text no longer matched what was copied. What was copied here counts as the clipboard until the window loses the focus or something else is copied, as a copied picture already did.
- **Added:** a test draws shapes and sheets starting near a corner, an edge and a grid line, and ending near a corner, and checks where they land.
- **Added:** a test resizes every kind (shape, picture, a picture on its own sheet, pen stroke, speech balloon, group, sheet) toward another object and toward the grid, and checks its side lands exactly on the line.

## 0.56.9 — Pressed buttons under the pointer; Library and Canvas joined (2026-11-10)

- **Fixed:** a pressed or selected button under the pointer lost its fill and showed a light icon on a light ground (the Actions bar, the bars of tools); it stays filled, a step deeper.
- **Fixed:** the Library and Canvas buttons had a gap between them and round inner corners; they are one joined set again (a later rule of the top left row put the gap back).
- **Changed:** one rule fills a pressed button of any bar with the accent, and one keeps it filled under the pointer, instead of one for each bar.
- **Added:** a test hovers every button of the bars and of the segmented controls, pressed or not, in the light and the dark theme, and measures the contrast of its icon and its words.

## 0.56.8 — A wider Export dialog (2026-11-10)

- **Changed:** the Export dialog is wider by default (as wide as for several items, within the window).
- **Fixed:** in Export, *Preset* stood centred above the size, and the *Colour* background button put its swatch under its name.

## 0.56.7 — The desktop build checks again (2026-11-10)

- **Fixed:** the desktop app's type check failed since 0.56.5: the saved styles reached the Export dialog's page code for export presets. The presets' data now lives on its own (`app/export-prefs.ts`).

## 0.56.6 — One list of kinds in Styles; Pattern tabs by Density (2026-11-10)

- **Changed:** the Styles panel shows its kinds in one list (the shared menu), each with its icon, its name and how many there are, opened from a button at its top, instead of a row of tabs.
- **Changed:** the Patterns and Guides tabs of the Pattern panel are the shared segmented control, sized by Density.
- **Added:** a menu row can show a count at its end.
- **Fixed:** the Export dialog had the browser's plain square black border: a stray brace in the style sheet dropped its whole look. It now has the shared dialog's look (its border, corners and shadow).
- **Fixed:** a colour or a menu opened from a dialog (Export's background *Colour*) could not be used: the page around a dialog does not answer. Menus and colour popovers now open inside the dialog.
- **Changed:** every dialog's width is a token and keeps an edge from the window, the same for all; each has the shared shadow.

## 0.56.5 — Export: on-screen sizes, padding, presets, Export again (2026-11-10)

- **Added:** in Export…, sizes of 1× to 4× what is shown on screen; padding round what is exported (px or %), in every format; any background colour, or the canvas colour.
- **Added:** export presets, saved styles of their own (format, quality, background, padding, resolution, size): saved, chosen and updated in Export…, managed in the Styles panel.
- **Added:** Export… opens as that sheet or selection was last exported on this device, and *Export again* in the Export menu does it with no dialog; `Enter` exports as last time, `Ctrl+C` copies.
- **Changed:** a selection is named after what it is: a group's name, a balloon's or a text's first words, or "… and 2 more", not "selection".
- **Changed:** the resolution is marked as recorded only when the size is in px; the size in in, cm or mm is shown only when one is chosen, or for a PDF.
- **Changed:** one segmented control for the export dialog, the colour picker's modes and options, and the Styles panel's Apply to; the dialog's close and footer buttons are the shared ones; a quieted line uses the muted colour, not opacity.

## 0.56.4 — Custom ratios (2026-11-10)

- **Added:** custom ratios for sheets and shapes: *Save this ratio…* in the *Shapes…* list takes a ratio or a size in px (made a ratio) and a name, listed under *Custom* and given as saved. A *Ratios* tab of the Styles panel renames, changes, updates and deletes them.
- **Added:** custom ratios are kept in the workspace and go with every backup and Advanced export, also when *Saved styles* is left out.

## 0.56.3 — Ratio for shapes (2026-11-10)

- **Added:** the *Ratio* field, its presets and *Turn* work on one selected shape (rectangle, ellipse, polygon, star, speech balloon) as on a sheet, keeping its area.
- **Removed:** the small picture of the shape beside *Ratio*.

## 0.56.2 — Cut, copy and paste fixed (2026-11-10)

- **Fixed:** in the desktop app, a cut left the clipboard as it was, so a paste took what was copied before (text or files of another program) instead of the cut objects.
- **Fixed:** *Cut* in the command palette did not put the objects on the system clipboard, so a paste with the keys found nothing.
- **Fixed:** a speech balloon or any shape with words was copied, cut or duplicated without its words; a cut left them behind as plain text.
- **Fixed:** a connector copied with only one of its balloons stayed tied to the original; it now goes only with both, and copying both takes it along.
- **Added:** words copied in another program and pasted on the canvas become a new text under the pointer, selected (a long one wrapped); they did nothing.
- **Changed:** a cut says *Cut*, not *Copied*, and is undone as *Cut*.

## 0.56.1 — Opening and new files say how far they are (2026-11-10)

- **Added:** the start screen says what opening a workspace is doing: the library's parts and the canvases, each with its count.
- **Added:** a progress notice while ten or more files put in the workspace folder from outside are looked at and added to the library.

## 0.56.0 — Speech balloons, sharing on the network, safer hidden items (2026-11-10)

Everything since 0.55.0, in one release (0.55.1 to 0.55.44).

- **Added:** a Speech balloon tool (`K`): twelve bodies, any number of tails with handles for tip, base, width, middle width and bend, rounded tips, thought bubbles, a double line, presets, *Save as style* and *Convert to path*; the next balloon takes the last look.
- **Added:** words in a balloon by double-click; *Connect balloons* joins two or more with a neck, pinch, line or dots that follow them and have their own handles.
- **Added:** text inside any closed shape, boolean shape or group, each line as wide as the shape is there, with per-side padding, *Across* and *Down* alignment, justified text, words that go round holes and *Fit to shape*.
- **Added:** sharing on the local network (desktop app): read-only guests in a browser or the app, a folder for file managers (WebDAV) with a login per device, its rights and an activity list.
- **Added:** canvast tools, one file for Node.js 20 or later attached to every release: a menu in plain words or one-line commands to open hidden items, hide files into a workspace and share a folder. `hidden-items.mjs` with no arguments decrypts what sits beside it.
- **Added:** **Lock** on the hidden mode chip and **Lock now** in Settings > Privacy; **New key** encrypts every hidden file and name again under a new random key.
- **Added:** Advanced export in Settings > Storage: search and choose what goes in a backup, or Everything, with or without the canvases, with *Saved styles* on by default.
- **Added:** *Each on its own* in Export, one PDF page or one file per selected item, and *Put each on its own sheet* in the Sheets menu.
- **Added:** previews in the Trash for every kind the library draws one for.
- **Added:** sort buttons for Saved searches and File types.
- **Added:** the technical info bar shows the memory of tiles, the undo history and the JS heap, beside the decoded pictures.
- **Added:** `Stress hidden` with `--big`, up to about 15 GB of files from 50 KB to 2 GB.
- **Changed:** in the desktop app a deleted library item goes to the workspace's `.trash` at once.
- **Changed:** hiding and showing keeps memory flat: past 16 MiB a file is sealed and opened a part at a time, and read fewer times. The tools do the same for files of any size.
- **Changed:** undo keeps its 500 steps only while they hold about 256 MiB or less; big pictures being decoded at once wait their turn.
- **Changed:** a tool's options come first in its bar; a panel setting of more than four choices is a dropdown.
- **Changed:** words in a shape are typed in a box in the middle of the shape, on the shape's colour; each side handle sets the padding of its own side, the left and right handles of a text change only the width of its box.
- **Changed:** deleting a speech balloon or any shape leaves its words as plain text, in the same undo step.
- **Changed:** Settings > Sharing keeps fixed rows, with long lists in a dialog; Saved searches are rows like the folders'.
- **Changed:** the hidden mode chip, Settings > Privacy and the README say what Exit and Lock each do.
- **Changed:** the README starts with notes from the developer.
- **Removed:** the limit of 500 saved styles.
- **Removed:** the Balloons tab of the Pattern panel, replaced by the tool.

- **Fixed:** *Lock now*, *New key* and other Settings buttons stayed on screen when they should hide; *Lock now* now says when locking is done, and its status shows only the latest answer.
- **Fixed:** New key left the encrypted names of hidden files and folders under the old key.
- **Fixed:** a hidden item kept its file name as a layer name on a canvas; hiding it takes that name off, and a hidden item's name is not stored.
- **Fixed:** a guest's Hidden password said yes while hidden items were not shared.
- **Fixed:** library items deleted in the desktop app could come back after a restart; a file changed since it came in stayed where it was.
- **Fixed:** the start-up sweep could delete a file of yours named like the app's temporary ones; a board or canvas left half moved by a crash now goes back or into `.trash`.
- **Fixed:** a resize handle dragged past the far side collapsed an item; a sheet's handles threw it far from the pointer at some zooms.
- **Fixed:** styles restored from a backup appeared only after a restart, and saving one before that lost them.
- **Fixed:** a saved balloon style kept only the body's numbers.
- **Fixed:** connectors painted over a balloon's words, and one deleted alone left a piece behind.
- **Fixed:** the words of a balloon were fitted to its outline with the tail, and used the unturned body of a turned balloon.
- **Fixed:** text in a shape lost its options, left its outline behind and updated late; text along a path lagged, could vanish, did not follow its path, and *Along the path* and *Side* did nothing.
- **Fixed:** a number field in a bar lost the focus or jumped back to its old value.
- **Fixed:** a placed item took an old name after a rename in another program.
- **Fixed:** in Export, a balloon and its words counted as separate items and a connector as one.
- **Fixed:** the grab cursor and Space panning could stay on after Space was let go in another window.
- **Fixed:** after a delete in the library the search box took the focus.
- **Fixed:** Settings jumped to the top while sharing was on, and a press could open a dialog once per visit to the Sharing tab.
- **Fixed:** canvast tools: the password question could show what was typed on newer Node.js.
- **Fixed:** a pattern made on a sheet left part of the old picture in view.

## 0.55.44 — Memory: measured, and two limits (2026-11-10)

- **Added:** the technical info bar shows the memory of tiles, the undo history and the JS heap, beside the decoded pictures.
- **Changed:** big pictures being decoded at once are limited by their pixels, so several huge ones wait their turn.
- **Changed:** the undo history keeps its 500 steps only while they hold about 256 MiB or less; past that the oldest go.

## 0.55.43 — Each selected item as its own page (2026-11-09)

- **Added:** *Each on its own* in Export: several selected items, sheets or not, become one page of a PDF each, or one file each in a ZIP. With PDF chosen it is the way it opens. Pictures keep their own pixels until a width is set.
- **Added:** *Put each on its own sheet* in the Sheets menu. A picture's sheet is exactly its size and has no fill.

## 0.55.42 — A hidden item keeps no name on a canvas (2026-11-09)

- **Fixed:** an item placed while shown and hidden later kept its file name as its layer name, in the canvas file too; hiding it takes that name off on every canvas. A name typed by hand stays.

## 0.55.41 — A placed item takes the file's name of that moment (2026-11-09)

- **Fixed:** an item placed after its file was renamed in another program had the old name as its layer name. A newly placed item now keeps the file's name at that moment; a hidden item's name is not stored.

## 0.55.40 — Names follow a rename outside the app (2026-11-09)

- **Fixed:** a file renamed in another program kept its old name as the layer name of the items placed from it.

## 0.55.39 — Resizing a sheet zoomed far out or in (2026-11-09)

- **Fixed:** at a zoom where a sheet is kept in another coordinate frame than the view, its resize handles threw it far from the pointer.

## 0.55.38 — A resize never collapses (2026-11-09)

- **Fixed:** a handle dragged past the far side of a sheet or any item shrank it to almost nothing, and it seemed to be gone; a box now stops at a small size on the screen.

## 0.55.37 — Restored styles appear at once (2026-11-09)

- **Fixed:** styles restored from a backup appeared only after a restart, and saving a style before that restart lost them.

## 0.55.36 — Saved styles: no limit, in Advanced export (2026-11-09)

- **Added:** *Saved styles* in Advanced export, on by default, with the fonts and pictures they use.
- **Removed:** the limit of 500 saved styles.

## 0.55.35 — A balloon style keeps the whole balloon (2026-11-09)

- **Fixed:** a saved balloon style kept only the body's numbers; it now keeps the size and ratio, every tail, the fill, outline, opacity, blend and adjustments, and the look of the words. Applying it adds its words only to a balloon that has none. Saved earlier, a style still gives only its body.

## 0.55.34 — Advanced export (2026-11-09)

- **Added:** Advanced export in Settings > Storage: search for items and folders and choose what goes in a backup, or Everything, with or without the canvases; hidden items are asked about first.

## 0.55.33 — Connectors and the Styles tabs (2026-11-09)

- **Fixed:** the neck of a connector painted over the words of a balloon; what hides the outlines now stops just inside each balloon's edge, and the two outlines meet.
- **Fixed:** a connector deleted by itself left a thin piece behind; such pieces are removed.
- **Fixed:** the pattern package and `check:patterns`: the random source stays in the generators' folder.
- **Added:** handles for where each end of a connector stands on its balloon.
- **Changed:** the Speech balloon tab of the Styles panel has its icon, and the row of tabs scrolls.
- **Removed:** the name label of a connector.

## 0.55.32 — Bars in order, editing in the shape, path options (2026-11-09)

- **Fixed:** *Along the path* and *Side* of a text along a path did nothing.
- **Fixed:** a number dragged or typed in a bar jumped back to its old value until it was settled.
- **Fixed:** the pattern package was built without its declarations.
- **Changed:** words in a shape are typed in a box in the middle of the shape, on the shape's colour.
- **Changed:** a tool's options come first in its bar: the Speech balloon button and *Paragraph and box* are at the start, and *Adjust* before the numbers of a shape or a picture.


## 0.55.31 — Shared random source (2026-11-09)

- **Changed:** the seeded random source moved to the core, shared by balloons and patterns; nothing changes on screen.

## 0.55.30 — Balloons and text in shapes: fixes and the rest of the list (2026-11-09)

- **Fixed:** a number field in a bar lost the focus as it was typed in: a typed value counted as a drag and hid the field for a moment.
- **Fixed:** text along a path did not follow its path; it now does, in the same undo step, and is plain text again when the path is deleted. Paths set before this version need setting again.
- **Fixed:** words of a turned balloon, and connectors of turned balloons, used the unturned body.
- **Fixed:** a long first word in a shape was split when lower down it fits whole.
- **Fixed:** the words of a shape now move with it during a drag, not only when it ends.
- **Changed:** a balloon's handles still show when its words are selected; a text in a shape has a box as tall as the shape, so its handles sit at the shape's edges.
- **Changed:** each side handle of a text in a shape sets the padding of its own side; the options of a text in a shape are in one place, the balloon panel.
- **Added:** per-side padding, justified text, words that go round holes, and a note when words do not fit.
- **Added:** for balloons: a size handle for the body alone, *Save as style*, the next balloon taking the last look, a double line, round tail tips, double-click on the outline to add a tail, snapping of the handles.
- **Added:** connector handles for width and bend, and connecting more than two balloons.

## 0.55.29 — Side handles set padding in a shape (2026-11-09)

- **Changed:** the side handles of a text in a shape change its padding: left and right the sides, top and bottom the top and bottom. Its corners still change the letter size.

## 0.55.28 — Balloon words kept (2026-11-09)

- **Changed:** deleting a speech balloon keeps its words as plain text, as for any shape.

## 0.55.27 — Text outlives its shape (2026-11-09)

- **Fixed:** a text whose shape was deleted kept the shape's outline; it is plain text again, in the same undo step.

## 0.55.26 — Speech balloons complete (2026-11-09)

- **Fixed:** padding, and other options of a text in a shape, were dropped when changed.
- **Fixed:** a text in a shape resized or moved on its own left its outline behind, so its words spilled and were cut off; the shape now always sets where the words go.
- **Fixed:** the words of a balloon were fitted to its outline with the tail; they now fit its body.
- **Fixed:** a copied shape's words stayed tied to the original.
- **Added:** words in a balloon by double-click, and the alignment, padding, overflow and Fit to shape in its panel, opened from the Actions bar for any text in a shape.
- **Added:** any number of tails, thought bubbles, presets, a handle that moves the body while the tail tip stays; a tip let go inside the body removes its tail.
- **Added:** connectors between two balloons (neck, pinched, line, dots) that follow them.
- **Added:** Convert to path, with a warning.
- **Fixed:** editing text in shapes and balloons did needless work at every pointer move and layout.
- **Removed:** the Balloons tab of the Pattern panel; the Speech balloon tool replaces it.

## 0.55.25 — Speech balloon tail controls, text box width (2026-11-09)

- **Changed:** a speech balloon's tail base stays where it is when the tip moves; *Base: Follows tip* in its panel brings the old way back.
- **Added:** a *Middle width* for the tail, with its own handle.
- **Changed:** each balloon handle has a mark of its own (tip, base, width, bend, rounding) instead of a plain dot.
- **Fixed:** a curved tail's bend changed its width half way along.
- **Changed:** the left and right handles of a text change only the width of its box, and the words wrap again at the same size; the other handles still scale it.

## 0.55.24 — Text in a shape updates at once; its own alignment (2026-11-09)

- **Fixed:** a text in a shape showed its new place only at the next interaction; it now changes with the shape, in the same undo step.
- **Fixed:** a text in a shape set to the left or the top went back to the middle when the shape changed.
- **Added:** *Across* and *Down* alignment beside the padding in the options of a text in a shape.

## 0.55.23 — Speech balloon panel layout (2026-11-09)

- **Fixed:** the Speech balloon panel had no spacing of its own and its tail kinds wrapped; it now has the same layout as the Pattern panel, with the kind as a dropdown.

## 0.55.22 — Speech balloon tool (2026-11-09)

- **Added:** a Speech balloon tool next to Shapes (`K`): twelve body shapes, a tail set by handles (tip, base, width, bend), a handle for rounding or bump depth, and a panel opened from the Actions bar. A balloon stays editable, and resizes, undoes and saves like any shape.

## 0.55.21 — Text in boolean shapes and groups (2026-11-09)

- **Fixed:** *Text inside the shape* and *Text along a path* were not offered for a boolean shape or a group; the words go in its biggest piece.

## 0.55.20 — Text follows its shape (2026-11-09)

- **Fixed:** a text inside a shape kept the outline the shape had when the text was put in; it now follows the shape when it is moved, resized or changed.
- **Fixed:** a pattern made or changed on a sheet redraws the whole view, so no part of the old picture is left.

## 0.55.19 — Balloons audited (2026-11-09)

- **Fixed:** a balloon's tail took whole sides of a box; a balloon moved in its settings could be cut by its sheet; the heart was out of its box; the zigzag tail folded over itself; a linked balloon's tail crossed the others; linked balloons overlapped, and dots hid under them; dashes were too short to see.

## 0.55.18 — Long choices are dropdowns (2026-11-09)

- **Changed:** a panel setting of more than four choices is a dropdown, in every panel. The Balloons settings follow the others: Colour first, short names, rows shown only when they apply.

## 0.55.17 — Speech balloons (2026-11-09)

- **Added:** a Balloons tab in the Pattern panel: 12 body shapes; point, curved and zigzag tails, thought bubbles and a second tail, each with its tip; up to 6 linked balloons with a neck, pinched, line or dots connector; solid, double or dashed outlines, a shadow and a hand-drawn wobble.

## 0.55.16 — Text in shapes; text on a path repaired (2026-11-09)

- **Added:** text inside a closed shape (*Path tools > Text inside the shape*): each line as wide as the shape is there.
- **Added:** options in *Paragraph and box*: on a path, start, alignment, side and distance; in a shape, padding, where the words sit, whether words that do not fit are shown, and Fit to shape.
- **Fixed:** text on a path could lag badly (each letter looked its whole text up again, every frame; big letters took exact arithmetic) and could vanish when its straight position was out of view.

## 0.55.15 — Lock now hides; New key moves the names too (2026-11-09)

- **Fixed:** *Lock now*, *New key* and the other buttons of the Settings cards that should be hidden stayed on screen (a style overrode `hidden`).
- **Fixed:** New key left the encrypted names of hidden files and folders under the old key; every name is now encrypted again before the old key's record goes.
- **Changed:** hiding a file reads it fewer times: one check of the original once it is sealed, and the sealed copy read back once.

## 0.55.14 — Hidden items faster, New key, previews in the trash (2026-11-09)

- **Changed:** hiding and showing hidden items keeps memory flat: every file past 16 MiB is sealed and opened a part at a time, and each copy is proven chunk by chunk with the platform's own SHA-256 (it was a SHA-256 written in JavaScript, about ten times slower), with the file itself checked by the main process before and after.
- **Added:** **New key** (Settings > Privacy): a new random key under the same password, every hidden file encrypted again with it in the background (each checked, their encrypted names too; stopped half-way, it goes on at the next opening), so old copies of `hidden.json` and the old password open nothing.
- **Added:** changing the Hidden password says that copies of `hidden.json` from before still open with the old password, and points to New key.
- **Added:** the Trash shows each file with the picture the library gives its kind (a note's page, a PDF's, a video's frame, an art file's picture), not only pictures.
- **Changed:** the canvast tools and `scripts/hidden-items.mjs` encrypt files of any size a part at a time (they read a file whole, up to 2 GiB).

## 0.55.13 — Delete goes to the trash, at once (2026-11-09)

- **Changed:** in the desktop app, a library item you delete has its file moved into the workspace's `.trash` at once, with no other step: it is no longer kept in the library folder while undo could need it (`.trash` is the way back). *Delete library files at once* is gone from Settings > Storage: that is what it always does now.
- **Fixed:** deleting a library item whose file had changed since it came in (a note edited in the app or in another program, a picture rewritten by one) left its file where it was and took it in again at the next start, as a new item; it goes into the workspace's `.trash` now. A file another item names stays.

## 0.55.12 — A delete leaves the keyboard in the list (2026-11-09)

- **Fixed:** after deleting items in the library, the search box took the focus and opened its menu; the first card in view (or the list) has it now.
- **Fixed:** the desktop app said a deleted item's file was erased from the browser's storage; it says it goes to the workspace's `.trash`.

## 0.55.11 — Deleted stays deleted (2026-11-09)

- **Fixed:** library items deleted in the desktop app could come back after a restart, as new items. Erasing one dropped what the device remembered of it before the library's files in the folder were written without it (a restart in between took it for an item added elsewhere), and dropped its records before its file was moved to the trash, ignoring a move that failed (the file left behind was taken in again). Now its file goes to the trash first, its records only then, and the device remembers it until the folder no longer lists it; a file that cannot be moved keeps its item deleted, says so and is tried again.
- **Added:** a test deletes an unused and a placed item, restarts the app twice and checks that neither comes back and both files are in `.trash`.

## 0.55.10 — The password card shows the latest answer (2026-11-09)

- **Fixed:** in Settings > Privacy, the status asked when the tab opened could answer after *Lock now* and show the hidden items unlocked again; only the latest answer is drawn now.

## 0.55.9 — Locking shows itself at once (2026-11-09)

- **Fixed:** *Lock now* goes away when pressed and says *Locking: writing what waits first…* until the key is gone; it says locked only once it is.

## 0.55.8 — Lock now says it is done (2026-11-09)

- **Fixed:** *Lock now* stayed on in Settings > Privacy after it was pressed: locking writes what waits first, and the card is now drawn once the key is gone.
- **Fixed:** canvast tools: the password question was drawn over and could show what was typed on newer Node.js; Enter picks the tool's own folder; only the file to run is named `canvast-tools.mjs`.

## 0.55.7 — canvast tools: share, decrypt and encrypt without the app (2026-11-09)

- **Added:** `canvast-tools.mjs`, one file for Node.js 20 or later, attached to every release: a menu in plain words (or one-line commands) to open your hidden items, hide files into a workspace, and share any folder with other devices on your network as a folder for file managers (WebDAV over HTTPS: a workspace's Library, and its Hidden items decrypted only as they are read; or any other folder), read only unless you allow changes, with one login per run or saved devices with their own rights.
- **Changed:** the README starts with notes from the developer.

## 0.55.6 — Clean after a crash, never a file of yours (2026-11-09)

- **Fixed:** the start-up sweep of half-written files took any file whose name ended in `.tmp-` and letters (`notes.tmp-2`) for one of the app's and deleted it after ten minutes; only the app's own names (`.tmp-` and an id) are swept now.
- **Fixed:** a board or canvas left half moved by a crash (`.canvast/moving/`) goes back where `workspace.json` says at the next start, or into `.trash` when that place is taken; it was left there.
- **Added:** a test plants what a crash leaves (a hidden item's readable copy, a cut-off write, a half move) beside the person's own files and checks the next start clears the first and keeps every one of the others as it was.
- **Added:** `Stress hidden` with `--big`: about 15 GB of files from 50 KB to 2 GB beside thousands of small ones, hidden, opened, read back, shown and decrypted, timed per size.

## 0.55.5 — Lock the hidden items from where you are (2026-11-09)

- **Added:** **Lock** on the hidden mode chip and **Lock now** in Settings > Privacy (desktop app), beside *Lock hidden items* in the command palette.
- **Changed:** the hidden mode chip, Settings > Privacy and the README say what Exit and Lock each do: Exit takes the hidden items off this screen and keeps them unlocked (shared devices can still open them); Lock removes the key.

## 0.55.4 — Why the folder refused a sign-in (2026-11-09)

- **Changed:** a refused sign-in to the folder for file managers is in the activity with the user name tried (never the password) and why: a device login's wrong password, or a user name that is no login with a password that is not the shared one.

## 0.55.3 — Sharing on the local network, its settings tidied (2026-11-09)

- **Added:** sharing on the local network (desktop app, branch `lan-sharing`): read-only guests in a browser or the app, the folder for file managers (WebDAV) with a login per device and its rights, the activity, starting with the app.
- **Changed:** Settings > Sharing keeps fixed rows: devices, logins, apps and activity open in a dialog; About shows the latest error and *Show all*.
- **Changed:** the folder's *Hidden*, while the hidden items are locked on the host, holds a note saying so; the activity tells when it was listed, locked, or not answered.
- **Fixed:** in Settings, one press opened a dialog once per visit to the Sharing tab; a list dialog now opens once.
- **Fixed:** Settings jumped to the top while sharing was on (every status redrew the page).
- **Fixed:** the Sharing tab's buttons and the shortcut rows are at the standard height, on one line, ending at the right edge (checked on every tab).
- **Fixed:** a guest's Hidden password opened nothing but said yes while hidden items were not shared.

## 0.55.2 — Decrypt the hidden items the simple way (2026-11-09)

- **Added:** `node hidden-items.mjs` with no arguments decrypts the `.hidden` folder and `hidden.json` that sit in the script's own folder into `output/` beside them; `hidden.json` may be loose beside `.hidden`. A missing file is named in plain words.

## 0.55.1 — One look for every sidebar list; Space let go elsewhere (2026-11-08)

- **Changed:** Saved searches in the library's sidebar are rows like the folders': an icon, the name, a count chip and a ⋯ shown under the pointer (always on touch screens); *Update* moved into the ⋯.
- **Added:** sort buttons for Saved searches (your order, A to Z, Z to A, the most found first) and File types (the most first, A to Z, Z to A), as Folders and Tags have; a test checks that every sidebar list follows the folders' look.
- **Fixed:** the grab cursor and Space panning could stay on after Space was let go in another window; Space is now let go when the window loses or gains focus, or once its key repeats stop.

## 0.55.0 — Backups that travel, hidden items encrypted everywhere (2026-11-08)

Everything since 0.54.48, in one release (0.54.49 to 0.54.63).

- **Added:** importing a workspace backup can **update this workspace** (boards and canvases by id, changes made elsewhere taken, this workspace's own change kept as a conflict copy, what the backup lacks set aside) or add new boards: work elsewhere in the browser or the desktop app, come back with the backup.
- **Added:** a browser's backup encrypts its hidden items with the Hidden password, as the desktop app's; the browser opens a desktop backup's hidden items with their password; their dates, tags and notes travel in both directions.
- **Added:** settings that shape the workspace's files are kept in the workspace and shared by every device; the rest stay on the device.
- **Added:** copies of a file put in other folders of the library are items of their own (desktop); `is:copy`, `is:samename`; a **Missing** row in the library's sidebar; saved searches with counts, names of their own and a ⋯ menu.
- **Added:** with Window frame off, the window moves by its row's title (drag area), on Wayland too; minimize and maximize show the common icons.
- **Changed:** every library folder goes in a backup, empty and hidden ones too; an item's date added is its own in a backup.
- **Fixed:** library folders deleted outside the app came back.
- **Fixed:** a file whose ending the app did not know was renamed with a made-up one (`.octetstr`).
- **Fixed:** hidden items lost their details, or were encrypted only later, when imported into the desktop app; a write of a hidden file with a long name failed (ENAMETOOLONG).
- **Fixed:** a new device could write its default settings over the workspace's; a quick change of a setting could be undone by an older copy.

## 0.54.63 — An import finishes its encryption; dates kept (2026-11-08)

- **Changed:** a backup made in the browser encrypts its hidden items with the Hidden password, as the desktop app's do (sealed files, encrypted names and folders, a key file with their sealed index): nothing of them is readable in it, and either app opens them with that password. The desktop app then has nothing to encrypt at the import. With no Hidden password set in the browser, they go in readable, as before, and the export says so.
- **Fixed:** a backup said when each item came from its stored file's record, not from the item itself (what Newest sorts by), so the order could differ where it was imported.

- **Fixed:** a desktop import of a browser's backup with many hidden items could start the app again before they were all encrypted, and the rest was encrypted after the start, on a screen of its own. The import writes again until every one is (it says if any could not be), all on its own screen.
- **Fixed:** into a desktop workspace with no Hidden password yet (an empty one), a backup's readable hidden items were encrypted only when the hidden list was first opened, while it was browsed. The import now asks for the backup's own Hidden password when it brings one (once, checked against it; it becomes this workspace's, as the browser's import offers), else to set one (typed twice), and encrypts them on its own screen.
- **Fixed:** when an item came into the library only ever goes earlier: an item taken in or recovered here a moment before its backup's or index's date arrived (dated now) takes that date, so Newest is the same as where the backup was made.

## 0.54.62 — Hidden items keep their details through every import (2026-11-08)

- **Fixed:** hidden items from a browser's backup lost their names, notes and tags on the desktop when *Keep hidden items' names off this device while locked* was on: they were encrypted a while after the import, and a lock before the sealed index was written blanked them with nothing to fill them in from. Only what the sealed index holds is blanked now.
- **Fixed:** the desktop app encrypts a backup's readable hidden items in the import itself, on its screen (their password asked first), not when the Hidden items are opened next.
- **Fixed:** "ENAMETOOLONG" writing hidden files: a write's temporary file was named after the file, and a long encrypted name with `.tmp-…` went past 255 bytes. It has a short name of its own now.
- **Fixed:** an update from an incremental backup set aside the canvases it lists as unchanged, and could delete items it does not list; it keeps them.
- **Fixed:** importing hidden items into hidden folders made a second hidden folder of the same name at each import.
- **Fixed:** an incremental backup with no canvas changed (only names, notes or files of the library) was refused as "containing no canvases"; it imports, and updates.

## 0.54.61 — A backup updates a workspace: work elsewhere, come back (2026-11-08)

- **Added:** importing a workspace backup asks how: **Update this workspace** (as the backup is: boards and canvases matched by id and replaced, item details, saved styles and the workspace's settings from the backup; a canvas changed here since the last backup kept beside as a conflict copy; a canvas the backup does not have set aside on a board "Not in the backup", an item it does not have deleted) or **Add as new boards** (as before). Update comes first when the backup holds this workspace's canvases or the workspace is empty, so a backup taken elsewhere and brought back updates home, in the browser and the desktop app alike.
- **Added:** a backup lists every library folder, empty ones too, a hidden one marked hidden (before, a folder went only with an item in it, and a hidden folder came back shown).
- **Changed:** tests take a backup away and back, in the browser and in the desktop app.

## 0.54.60 — Hidden items' details come back from a new backup (2026-11-08)

- **Fixed:** a backup made with 0.54.57 or later, with hidden items, said "N hidden items came without their key file and were skipped", in the browser and in the desktop app: the import read a key file of up to 4 KiB, and since it carries the hidden items' sealed index (their dates, tags and notes), it is as big as they are. It is read up to 256 MiB.
- **Changed:** tests take hidden items through backups in all four ways: browser to browser, desktop to browser, browser to desktop, desktop to desktop, each with a note past the old 4 KiB and the date they came.

## 0.54.59 — The frameless window moves by its row, on Wayland too (2026-11-08)

- **Changed:** with Window frame off, the row's title is a drag area, as an app's own title bar: the desktop moves the window, on X11 and on Wayland, with nothing to set up. The row is the page's own element while no dialog is open (in the top layer, a drag area once took the mouse from the whole app); in a dialog it has none. The title drag of 0.54.57, made by the app, is gone.

## 0.54.58 — The desktop app starts again on Wayland (2026-11-08)

- **Fixed:** with Window frame off, the desktop app did not start on a Wayland desktop (a fatal error): 0.54.57 ran it through XWayland so its row could move the window. It stays native now; the row's title moves the window on X11, and on Wayland the desktop's own way does (Meta and drag on KDE).

## 0.54.57 — The frameless window moves by its row (2026-11-08)

- **Added:** with Window frame off, dragging the row's title moves the window, and a double-click maximises or restores it. The app moves the window as the pointer goes (no drag area, which took the mouse from the app on KDE Wayland). On a Wayland desktop it then runs through XWayland, as only there can an app move its own window; with the System frame it stays native Wayland.
- **Added:** a backup keeps its hidden items' date added, tags, note, properties and favourite (their index, sealed with their key), and an import brings them back, in the desktop app and in the browser. Before, a hidden item came back with only its file, name and folders, dated at the import. Export a backup again to have them.
- **Fixed:** Firefox could not open a desktop backup's hidden items ("the operation failed"): its PBKDF2 refused what scrypt asks of it; the one round scrypt needs is now made from HMAC, the same result everywhere.
- **Fixed:** opening a desktop backup's hidden items in the browser was slow: each file was hidden in a write of its own; now 25 at a time, and the screen says how far it is.

## 0.54.56 — Window buttons; a hidden items' check that says why (2026-11-08)

- **Changed:** the window row's minimize and maximize buttons use the common icons: a line and a square.
- **Fixed:** importing a desktop backup in the browser said "not their password" also when their password could not be checked at all; it now says why.

## 0.54.55 — The browser opens a desktop backup's hidden items (2026-11-08)

- **Added:** importing a desktop backup in the browser asks the Hidden password of its hidden items, then brings them in as hidden items, in hidden folders of their names. Before, they were always left out. The password is stretched as the desktop app does (scrypt), in the page: a few seconds and about 128 MB of memory. If the browser has no Hidden password yet, it offers to use the same one.
- **Changed:** in the browser, hidden items are kept as the browser keeps its own: not encrypted. The import says so.

## 0.54.54 — Copies stored on desktop (2026-11-08)

- **Fixed:** a copy found in `library/` was not stored on desktop: the app's main process refused its key, so 0.54.53 listed no copies there.

## 0.54.53 — Copies are items of their own (2026-11-08)

- **Added:** on desktop, a copy of a file the library has, put in `library/` from outside (another folder, any name), is an item of its own: its own card, name, folder, tags and notes, never removed for being a copy. Before, it was left on disk with no item. Its details list the other items with the same file, and `is:copy` finds them.
- **Changed:** placing a copy on a canvas places its content, as the first item of it; a backup keeps each content once, with the first item's details.

## 0.54.52 — Missing, copies and namesakes, saved searches in the sidebar (2026-11-08)

- **Added:** **Missing** in the library's sidebar: the items whose file is gone, with their count, as `is:missing`; shown while there are some.
- **Added:** search keywords `is:copy` (its file's content is also elsewhere in the library, under any name) and `is:samename` (another item has its name, whatever its content).
- **Added:** saved searches in the sidebar show how many items each finds, open with an icon of their layout, and have a ⋯: Rename (a name of their own), Update, Move up, Move down, Delete.
- **Changed:** the sidebar keeps saved searches in your order: a new one goes last and using one does not move it (the search box still lists them newest first).

## 0.54.51 — No made-up file endings (2026-11-08)

- **Fixed:** with Keep file names off, a file whose ending the app does not know (a program's backup `art.kra~`, `x.sketchbook`) was renamed with an ending made up from its type, such as `art.kra.octetstr`, one more file at every save in Krita. A tidied name now keeps the file's own ending as it is on disk; a file with none gets none.

## 0.54.50 — Folders deleted outside, at last (2026-11-07)

- **Fixed:** a library folder deleted outside the app came back, every time: the check for it asked whether the folder was there as a file, so it always concluded the library itself was not there, and did nothing. It now asks for a folder.
- **Fixed:** a new device opening a workspace folder could write its own default settings over the workspace's: the folder's settings are now always read first at start-up.

## 0.54.49 — Workspace settings keep the newest (2026-11-06)

- **Fixed:** a workspace setting changed just before the app closed or reloaded could be replaced by the older copy kept in the workspace; changes now carry their time, and only newer settings replace this device's.
- **Fixed:** on desktop, two settings changed in quick succession could undo the second, and a style saved just then could be lost: nothing is read back from the folder while this device still has to write it.

## 0.54.48 — Where settings are kept, in the manual (2026-11-06)

- **Changed:** the README says which settings are kept on the device (in the app's data folder) and their limits in the workspace.

## 0.54.47 — Settings of the workspace (2026-11-06)

- **Added:** settings that shape the workspace's files are kept in the workspace (`.canvast/workspace.json` on desktop) and shared by every device that opens it: how notes are written, named and shown on cards; file names and placement of saved edits, frames, screenshots, exports, patterns and SVGs; where deleted files go; property types; saved searches; pinned folders. The rest stays on the device. A workspace without them takes the opening device's, so nothing changes.
- **Changed:** saved searches made with the Hidden items open are kept in a list of their own, on the device only, and out of a backup unless privacy settings are included.
- **Fixed:** a library folder deleted outside the app came back: every save of the library forgot which folders it had seen on disk, so a deletion was never noticed, while running or after a restart.
- **Fixed:** styles changed on another device were read only when boards or canvases changed too.
- **Fixed:** Ctrl+S on the first page of a PDF (and Place from it) failed: a card on its first page now stores no page, as a new card.

## 0.54.46 — Place takes the page or view in sight (2026-11-06)

- **Changed:** Place in the details, while a PDF or a 3D model is open in the viewer, puts the page or view in sight on the card, not the first.
- **Fixed:** a note's thumbnail was drawn again every time the library opened, which took many seconds for many notes; it is now kept, and drawn again only when the note, its labels or the Preview look change.
- **Fixed:** a library folder deleted outside the app at the moment the app wrote in the library was still missed; which library folders are there is now looked at on every change in it.

## 0.54.45 — A PDF's words can be selected (2026-11-06)

- **Fixed:** a PDF's words can be selected and copied: the app's rule that its own words are not selectable reached them too.
- **Fixed:** a row's ⋯ in a menu opens its own small menu beside the list, which stays open, instead of replacing it.
- **Fixed:** what Find marks in a PDF, and a selection there, is see-through, so the words show under it; it hid them.

## 0.54.44 — Bookmarks can be renamed; Ctrl+S on a card (2026-11-06)

- **Added:** a bookmark of a PDF or a 3D view has a ⋯ to rename or delete it, in the view's list and in the details.
- **Added:** Ctrl+S in the panel on a canvas shows the page or view in it on that card.
- **Fixed:** a library folder deleted just after a save was missed: every save made all the library's folders again, and a deletion right after counted as the app's own change. Folders are now made only once.
- **Fixed:** a PDF's keys (Page Up and Down, Home, End, Ctrl+F) work in the panel on a canvas too, and the view has the focus when it opens there.

## 0.54.43 — Move one closed path, or split them (2026-11-06)

- **Added:** in Edit nodes, a double-click on a node or a line selects that whole closed path with its holes, to move as one. On a hole, only the hole.
- **Added:** Split into pieces in the path menu: each outline of a path, with its holes, its own object in the same place and look. One step of undo.

## 0.54.42 — The lag monitor is gone (2026-11-06)

- **Removed:** the temporary lag monitor. A log it wrote stays in `lag-monitor/` beside the app's settings until it is deleted.

## 0.54.41 — Placed lines are the lines shown (2026-11-06)

- **Added:** Reach in a 3D view's Lines: how far it looks for a change, apart from how wide lines are drawn, so thin lines keep their inner detail.
- **Fixed:** a library folder deleted outside the app leaves the library at once while the app runs (it waited for the next save).
- **Fixed:** thumbnails made in the background wait for the library to be open and the page to be quiet, one at a time, and notes' are made only when shown. They took a quarter of a processor for a minute after opening a large library, even on a canvas.
- **Fixed:** Place the lines now follows the very lines the view shows, not the model's edges, which showed lines behind the surface and differed from the view.
- **Changed:** a PDF or a 3D model opened from a card on a canvas starts at what that card shows. In the library it opens where it was left.

## 0.54.40 — Line art of 3D models (2026-11-06)

- **Added:** a temporary lag monitor in the desktop app: a small log, outside the workspace, of each process's use of the processor and memory and of what the app did; no file names, nothing sent.
- **Fixed:** a note no longer warns "Changed in another app" when the app itself rewrote its links.
- **Fixed:** line art's shader compiles, so Lines shows. Zooming a PDF keeps the page in view at its size, when its pages differ.
- **Added:** Lines in a 3D view: line art of the outer outline and inner forms, over the model or alone, with width, colour, outline and inner detail, also on cards.
- **Added:** Place the lines: the line art this view shows, followed along its middles, on the canvas as editable paths, worked out in the background, which copy and export as vectors.

## 0.54.39 — Deleted folders stay deleted, large 3D models open (2026-11-06)

- **Fixed:** a PDF zoomed wider than its view could not be scrolled to its left edge.
- **Fixed:** a library folder deleted outside the app came back at every save and start. It now leaves the library; its items stay, shown as missing if their files went with it.
- **Fixed:** a large 3D model opens and has a picture: up to 1 GB to open and 512 MB for a picture (they were 256 and 64 MB), and a file too large is no longer read into memory just to find that out.
- **Fixed:** STL, PLY and OBJ files are read in a worker, so the page keeps working. Shadows are drawn only when the lights, the pose or the surface change, not at each frame of a drag; a model of over 2 million triangles draws one pixel to a pixel; light targets and animation data are let go.

## 0.54.38 — File views follow the theme (2026-11-06)

- **Fixed:** a 3D view's settings have the same spacing as the Pattern panel, from the Density setting, and the bars of PDF and 3D views have controls of the usual size, in one shared button.
- **Fixed:** the folders of several selected items are rows with their counts, the long list folded, not one long paragraph.
- **Added:** Ctrl+wheel zooms a PDF about the pointer, in the viewer and in the panel on a canvas.
- **Changed:** those bars' icons say what they do, each its own: pages, fit, bookmarks, contents, placing, the card, the first view, the settings.

## 0.54.37 — PDF pictures no longer lost at random (2026-11-06)

- **Fixed:** a PDF's picture could fail and leave its plain card, and closing one PDF could stop another that was open, because they shared one worker. Each open PDF now has its own, gone when it closes, and a thumbnail that could not be drawn is not kept.
- **Fixed:** a middle-button pan is recognised from its press too, so a paste the system sends with it never lands, however late.

## 0.54.36 — PDF and 3D tools, less work when idle (2026-11-05)

- **Added:** in a PDF, Ctrl+F finds in it, links inside it are followed, a password is asked for, and **Place pages** puts a card for each page on the canvas; the library's search finds a PDF's words.
- **Added:** for 3D study, **Tones** shows light in 2 to 5 flat steps of value, **Mirror** flips the picture, a pose can be chosen from a file's animations, and **Place a turnaround** puts eight cards from all around on the canvas.
- **Fixed:** a card's chosen page or view was lost by its copies (Alt+drag, Duplicate, paste) and when the canvas was opened again, and such a copy kept the view drawing without end, using the processor while nothing was happening. Any picture asked for smaller than it is now ends that wait.
- **Fixed:** a PDF imported earlier takes its first page's shape in the library and on its cards.
- **Fixed:** the view no longer works when nothing is happening: background thumbnails skip PDFs and 3D models until their cards show, pictures of them are drawn one at a time from a file kept open a moment, a 3D drag no longer makes its lights and canvas again each frame, a PDF redraws only when its size settles, and PDFs are read for the search when the page is quiet.
- **Changed:** settings rows, a double-click to reset one, a group's Reset and draggable numbers are one shared piece for the Pattern panel and the 3D view; the Adjust panel has the same group header. A 3D view, a texture fill and a font's axes gain resets; a PDF's page and a 3D view's numbers can be dragged.

## 0.54.35 — PDFs and 3D models open in views of their own (2026-11-05)

- **Added:** PDFs show their first page in the library and the details, and their card on a canvas takes the page's shape. They open in a reader, in the viewer and in the panel on a canvas: pages, zoom, selectable words, the page it was left at, bookmarks (also in the details) and the PDF's own contents.
- **Added:** 3D models (GLB, glTF, STL, OBJ, PLY) show a picture in the library and open in a view: turn, slide and zoom; camera lens and focal length; surface (own, clay, one colour, wireframe); shadows; background or none; three lights, each sun, point, spot or off with its colour, strength and direction; classic lighting setups; the view it was left at; bookmarks.
- **Added:** a card on a canvas can show another page or view, that copy only, with **Show this on the card** in the panel. One step of undo, nothing new stored.
- **Changed:** notes, PDFs and 3D models open through one table of file views, and a card's picture through one table of kinds, so a new kind of file plugs in as a row of each. The viewer's other kinds (fonts, art files, video, GIF, pictures) are a table too. The Note panel is now the File panel, and *Note editor on a canvas* is *Files on a canvas*.
- **Changed:** the page's security rules allow WebAssembly to compile, for the decoders of scanned PDFs inside the file. The file grew from about 3.8 MB to about 6.8 MB.
- **Removed:** the old drawing of STL and OBJ cards and the PDF page count on a card.

## 0.54.34 — Two signs make bold again in Firefox (2026-11-05)

- **Fixed:** in Firefox, a second `*` typed over selected words of a note made them plain instead of bold, since 0.54.32. The words of a selection are now read from the note, not from what is laid out, also when checking that a whole note is selected.

## 0.54.33 — Arrows go to the next note again (2026-11-05)

- **Fixed:** in the library's viewer, with the cursor out of a note's words, the arrow keys and the viewer's other keys work again; a note took them all since 0.53.3. With a picture or other item in the note selected, its keys are still the note's.
- **Fixed:** a note on full screen covers the panel beside it: the date icons of its properties showed through.

## 0.54.32 — Long notes open faster (2026-11-05)

- **Fixed:** a note's blocks off the page are laid out when they come near, so a long note does not wait for all of it on opening.
- **Fixed:** the code colours' lists grew by copying at each word, which was slow in a note with much code.

## 0.54.31 — Density reaches everything on an edge (2026-11-05)

- **Fixed:** Dense, Compact and Comfortable now reach the viewer's top bar and the room under it, the bars and panels placed against an edge, the canvas's small controls and the layer rows' buttons, which kept fixed sizes.

## 0.54.30 — Colours in notes' code (2026-11-05)

- **Added:** code blocks with a language are coloured, in all 21 languages the code block offers. It is painted over the words, so the note, the cursor, undo and what is saved do not change. **Colour code in notes** in Settings > Notes turns it off.
- **Fixed:** inline code in a note follows the theme: it was one fixed grey.

## 0.54.29 — Code comes off again (2026-11-05)

- **Fixed:** in a note, **Code** and the signs for formats did not take a format off when a whole line was selected; they go by all the words selected.

## 0.54.28 — A shorter setting (2026-11-05)

- **Changed:** **Signs wrap selected words** says what it does on one line, with the signs under its More.

## 0.54.27 — Format the word under the cursor (2026-11-05)

- **Added:** in a note, `Ctrl+B`, `Ctrl+I`, `Ctrl+U` and **Code** with the cursor inside a word and nothing selected format the whole word, and inside text already in that format remove it from all of it; the cursor stays where it was. At the edge of a word they do what they did.
- **Fixed:** on Linux, panning with the middle button could paste what was on the clipboard, when the system's paste of that click came late on a busy machine.

## 0.54.26 — Code in the notes bar, signs round selected words (2026-11-05)

- **Added:** the notes editor's floating bar has **Code**, the editor's own Code text style with one press.
- **Added:** a sign typed over selected words in a note goes round them instead of replacing them, and they stay selected: `"` `'` `(` `[` `{` `<` `=` `%` and curly quotes. In a note with formats, `` ` `` is code, `*` and `_` are italic (twice: bold), `~` is strikethrough; in a plain text note they are signs too. **Signs wrap selected words** in Settings > Notes turns it off.

## 0.54.25 — Copied hidden items leave the clipboard (2026-11-05)

- **Added:** a copied hidden item leaves the clipboard after a time you set: Settings > Privacy, **Clear copied hidden items after**, 30 seconds at first, 0 to keep it. Its readable copy is deleted then too. Locking the hidden items or closing the app clears it at once, and something copied since is left alone. In a browser it clears only while the page has the focus.

## 0.54.24 — A file for each copied shape (2026-11-05)

- **Changed:** in the desktop app, several shapes copied go as a file for each, and a group as one file, named by the shape or numbered, not merged into one `selection.svg`. Past 500 they go as one file, and it says so.

## 0.54.23 — One question before a hidden item is copied (2026-11-05)

- **Changed:** a question about copying a hidden item that is still on its way out answers a copy pressed in that moment, rather than a second one opening over it.

## 0.54.22 — Copied files on every system (2026-11-05)

- **Fixed:** in the desktop app, Copy and Copy file wrote real files under Linux's name for them, so on Windows and macOS they would not have pasted as files. They now use Electron's own name, which it maps to each system's; this is checked in unit tests, and not yet on Windows or macOS themselves.

## 0.54.21 — Copy fixes: stretched shapes, Copy as picture of a padlock (2026-11-05)

- **Fixed:** shapes copied with other things went into their SVG file stretched to the proportions of everything selected.
- **Fixed:** **Copy as picture** of a locked hidden item failed; it copies as a padlock, as any copy of it does. In reach, it asks first, as any copy of a hidden item does.
- **Fixed:** among several things copied on the canvas, a cropped, flipped or adjusted picture was left out; it goes as a new file as it looks now, named `…-edited.png`. A video's or a GIF's edits are still left out.
- **Fixed:** in the desktop app a copy no longer fails if you leave the window before it is ready, and a padlock no longer waits about three seconds for a picture that will not come.

## 0.54.20 — The desktop app type-checks again (2026-11-05)

- **Fixed:** a type error in the desktop app's clipboard code, which stopped the CI check; nothing changes for use.

## 0.54.19 — Copy of several files, and hidden items on the canvas (2026-11-05)

- **Fixed:** in the desktop app, Ctrl+C of several files gives them all, as **Copy file** does: no picture of the first beside them, which a program could take in their place. One press copies once.
- **Fixed:** a hidden video on the canvas could paste as a line of text. A copy no longer starts from that line in the desktop app, a picture that cannot be made is drawn instead, and a copy that fails says so; one that takes a moment says when it is ready.
- **Fixed:** outside hidden mode, a hidden picture on the canvas copies as a padlock, and says so: its picture could reach the clipboard.

## 0.54.18 — Ctrl+C copies real files in the desktop app (2026-11-05)

- **Changed:** in the desktop app, Copy puts the real files on the clipboard, of any kind and any number, from the library and the canvas, beside what it already gives (a PNG, an SVG, a note's words); a program takes what it can use. A picture cropped, flipped or adjusted goes as its PNG only, as its file does not show that; shapes among other things go as one SVG file too.
- **Fixed:** a paste on the canvas after copying several things there brings the objects back, with nothing imported; after a Copy in the library it no longer brings back an earlier canvas copy.

## 0.54.17 — Copied vectors are a real file too (2026-11-05)

- **Fixed:** in the desktop app, copied vectors go on the clipboard as a real `.svg` file as well as SVG and PNG, so a program takes whichever it can use. A hidden item's readable copy is deleted when the hidden items are locked, as with **Copy file**.

## 0.54.16 — Ctrl+C keeps vectors (2026-11-05)

- **Fixed:** Copy of vector shapes on the canvas, of an SVG picture placed as it was imported, and of an SVG in the library puts the SVG on the clipboard beside its PNG, so a program that can keep vectors gets them; it had gone out as an image alone since 0.45.2. A browser that cannot put an SVG there gives the PNG.
- **Changed:** Paste in the library keeps an SVG as vectors, and a hidden SVG asks first as any hidden item does.

## 0.54.15 — A setting changed right after Generate stays (2026-11-05)

- **Fixed:** in the Pattern panel, a setting changed within half a second of Generate could go back to its last value.

## 0.54.14 — 26 more guides, and easier settings (2026-11-05)

- **Added:** 26 guides: Silver Ratio, Paper Sizes, Aspect Ratio Frames; Golden Triangles, Rule of Odds, Leading Lines, Visual Weight Quadrants; Manuscript Grid, Hierarchical Grid, Bento Grid, Device Frames; Cabinet and Cavalier, Curvilinear Perspective, Ground Plane, Cube Lattice; Rhombus Grid, Islamic Star Grid, Penrose Tiling, Voronoi Guide, Concentric Polygons, Spirograph Construction; Isometric Pixel Grid, Tile and Sprite Sheet, Storyboard Frames, Value Scale, Color Wheel.
- **Changed:** every guide can have one margin or one across and another down. Grid and Pixel Grid can count strong lines apart across and down.
- **Changed:** Golden Ratio has **From**; Golden Spiral has **First square**, **Turn** and **Rotate** in place of flips; Root Rectangles has **Direction** and **Align**; Rule of Thirds and Diagonal Grid have parts across and down, and Diagonal Grid a **Direction**.
- **Changed:** Column and Modular Grid, Isometric, Dimetric, Triangle and Hex Grid can be set by count or by an exact size; Modular Grid can have a gutter down of its own; the lattices can shift; Hex Grid has **Gap**.
- **Changed:** Perspective's points can leave the horizon; Polar Grid and Radial Symmetry can fit inside or go past the edges; Polar Grid has **Spoke start**; Comic Panels has a layout of your own and gutters across and down; Fisheye Grid has a centre and a strength down of their own.

## 0.54.13 — A typed pattern setting stays (2026-11-05)

- **Fixed:** in the Pattern panel, a setting not yet made could go back to its last value; only undo and redo now bring stored settings back.

## 0.54.12 — Wider limits on guides (2026-11-05)

- **Changed:** the guides' settings go far further when typed or dragged: parts, spokes, axes, lines, steps, angles, a centre or vanishing point well outside the sheet, dash length and strong width. Fisheye Grid's **Strength** goes from -1000 to 1000, and below zero it pinches instead of bulging.

## 0.54.11 — Fewer guides (2026-11-05)

- **Removed:** the **Figure Proportion** and **Face Proportion** guides.

## 0.54.10 — Guides (2026-11-05)

- **Added:** the Pattern panel has two tabs, **Patterns** and **Guides**. Each keeps its last choice, and the panel remembers the tab.
- **Added:** 30 new guides: Golden Ratio, Golden Spiral, Fibonacci Grid, Root Rectangles, Modular Scale; Rule of Thirds, Dynamic Symmetry, Harmonic Armature, Rabatment, Diagonal Grid, Center and Safe Marks; Column Grid, Modular Grid, Baseline Grid, Van de Graaf Canon, Bleed and Crop Marks; Isometric Grid, Dimetric Grid, Triangle Grid, Perspective, Fisheye Grid; Hex Grid, Polar Grid, Radial Symmetry, Logo Construction Circles, Sacred Circles; Pixel Grid, Comic Panels, Figure Proportion, Face Proportion.
- **Changed:** **Grid** moves to Guides. A new guide has no background, with the setting still there, on a sheet with no fill; Randomize changes its look and keeps what it is.

## 0.54.9 — The Grid pattern is predictable (2026-11-05)

- **Changed:** in the **Grid** pattern, changing **Across** or the cells leaves **Line width** and **Dash length** as they are.
- **Changed:** square cells are as near square as whole rows allow, so the last line is on the edge.
- **Changed:** lines and a frame on the sheet's edge sit just inside it, as thick as the others.
- **Changed:** **Rows** shows only for its own choice of **Cells**, and **Across** and **Cell size** likewise.
- **Changed:** **Randomize** keeps the grid's layout: cells, counts, margin, shifts, dashes, angle, frame, looseness and strong start.
- **Added:** **Cells: Size**, an exact **Cell size**.
- **Added:** a line saying what the settings come to, such as `16 across, 11 down · cell 56 × 55`.
- **Added:** **Strong start**: which line the strong lines count from.

## 0.54.8 — Reset one pattern setting (2026-11-05)

- **Added:** in the Pattern panel, double-clicking a setting's name, or its slider, resets that setting alone.

## 0.54.7 — Undo and redo in the Pattern panel (2026-11-05)

- **Changed:** in the Pattern panel, a change after a pause is its own undo step, instead of the whole session being one; a slider's drag stays one step.
- **Fixed:** after undo or redo the panel shows that version's settings, and changing them still works.
- **Fixed:** `Ctrl+Z` and `Ctrl+Y` with a slider or number field of the panel focused undo the pattern.

## 0.54.6 — A pattern no longer vanishes at high counts (2026-11-05)

- **Fixed:** a pattern with more pieces than one path can hold no longer vanishes: it goes into several paths of the same look, in every generator. Short dashes in the **Grid** pattern were the way to see it.
- **Changed:** the Grid pattern's **Dashes** is now **Dash length**: a share of a cell, never too short to see, with a gap as long.

## 0.54.5 — More for the Grid pattern (2026-11-05)

- **Added:** the **Grid** pattern's **Strong width**, and a **Layout** section: **Margin**, **Frame**, **Shift across**, **Shift down**, **Dashes** and **Angle**. All leave the default grid as it was, and Randomize leaves margin, shifts, dashes and angle off.

## 0.54.4 — The Grid pattern is simple again, with rows (2026-11-05)

- **Removed:** the Grid pattern's lattice, strong width, angle, shift, dashes, margin and frame, which never reached a release.
- **Added:** the **Grid** pattern's **Cells**: Square (as before, the default), Equal (as many rows as columns) or By rows (the **Rows** setting).

## 0.54.3 — Moving snaps on both axes (2026-11-05)

- **Fixed:** an object moved onto a level or upright line, a side of a shape or a pattern's, now snaps on the other axis too: one edge landing no longer stopped the other from snapping. For one object, a group and several selected.
- **Fixed:** lines on both axes that are nearer than a corner now hold instead of that corner.
- **Changed:** snapping looks at up to 20,000 things in view, not 2,000, and a square's sides no longer count twice, so a picture built of many squares keeps snapping.
- **Fixed:** tests: starting with grid snapping off no longer disturbs settings kept over a reload.

## 0.54.2 — Snap to the grid and to groups, grid settings; long notes open faster (2026-11-05)

- **Added:** a corner snaps onto the crossing of a pattern's lines, not to one line at a time.
- **Added:** the canvas's own grid: Settings > Appearance: **Grid size**, **Stronger line every** and **Grid strength**.
- **Added:** moving, resizing and dragging a node snap to the grid's lines (**Snap to the grid**, on by default; off with no pattern), and to a group's box and middle as a whole. A lone object snaps too. **Snap distance** sets how near it catches.
- **Changed:** the Pattern panel's limits are far wider in all 38 patterns: counts up to ten times, grids four times, sizes and line widths five times, shares from end to end. Randomize keeps to the usual span, and one result holds up to 5,000 shapes.
- **Fixed:** a group or several selected move from anywhere in their box: a press in a gap between their parts no longer starts a selection box.
- **Fixed:** **Add a property** pressed right after selecting an item could do nothing.
- **Fixed:** long notes open and save faster: writing a note out took far longer than its length.
- **Fixed:** a note opened before a picture it links to has arrived (from a sync tool) shows it when it does, with nothing to reopen.
- **Fixed:** the details panel looks up a note's links once per change, not once per drawing.

## 0.54.1 — A Size menu, links both ways in notes, text files as notes, a better font preview (2026-11-05)

- **Changed:** with Window frame off, the window's name and buttons are a row that floats over the app, from the very top edge when the pointer reaches it. It takes no room, it comes also when the pointer leaves over the top of the window, and clicks at the top of a window no longer go astray.
- **Fixed:** with Window frame off, the row is there from the first moment and stays in front of the opening, lock and busy screens, with the workspace's name and the window's buttons. Before, it came only after unlocking, and no dialog let it through.
- **Fixed:** with Window frame off, the row no longer stays after one of its buttons was clicked: it went only once the focus moved elsewhere.
- **Fixed:** with Window frame off, the app no longer stops taking clicks while the row shows, and the row no longer stays: its drag area took the mouse, so on the lock screen nothing could be clicked. **Removed:** moving the window by dragging the row; use the desktop's own way or the System frame.
- **Fixed:** one arrow across the app for what opens or folds: every select box, the note toolbar's Text, Paragraph, Insert, File and View menus, and what folds in Settings use the same chevron as the buttons.
- **Fixed:** one checkbox and one radio across the app, in the theme, with the same size in each place and following Density. Before, they were the browser's, in three sizes, and most ignored Density.
- **Fixed:** a panel's resize handle no longer covers a scrollbar: in the viewer and the notes editor beside the details, and on panels docked on the left of the canvas.
- **Fixed:** in the notes editor, the room above and below the Back and Details buttons is the same in every density.
- **Fixed:** the highlight in a select box's list no longer gets a focus ring.
- **Added:** text files open in the notes editor as plain text: `.json`, `.csv`, `.tsv`, `.xml`, `.yaml`, `.toml`, `.ini`, `.log`, `.tex` and code files, up to 5 MiB and in UTF-8. Spaces, tabs and line ends are kept, also in `.txt`; the app never adds to or rewrites them by itself.
- **Added:** the viewer's zoom control works on a note too, with the same keys (+, -, 0 outside the words; Ctrl with them while typing, Ctrl and the wheel): its text is drawn bigger, its pictures keep their size and the file does not change.
- **Fixed:** nothing is yellow against the theme any more: the notes editor's buttons on pictures and tables, what is dragged over a note, and the focus ring on the lock screen and in dialogs use the accent. The editor's table, success and error colours follow the theme too.
- **Added:** a note's details have a **Links** card, with what it links to (notes, pictures, any file, each with its folder), links that find nothing greyed; **Linked from** is always there on a note, and both show a count. They follow the saved file.
- **Added:** **Go to link** on the card of a link in a note; the link's text on it goes there too.
- **Fixed:** a linked item opens from another folder or from a part of a long library not read yet, and says so when it is gone. Linked from no longer goes away on moving between notes.
- **Fixed:** in the notes editor, the strip with the Back and Details buttons has the note's own colour.
- **Fixed:** a picture or other component dragged to another place in a note is one step of Undo and Redo.
- **Fixed:** in the library's list, the rows hold every column however wide they were made, with no column cut and no empty room after the rows The file type chip no longer covers a row's last column. Each column header shows its resize handle.
- **Fixed:** Ctrl+F in an open note always finds in that note, in the library's viewer and beside a canvas, wherever the focus is; before, with the focus off its words, it went to the library's search.
- **Fixed:** a font's "Aa" sits in the middle of its library card: its picture hung past the card's bottom and was cut. It is also centred on its letters, whatever the font's own spacing; fonts' thumbnails are made again once.
- **Added:** `kind:typeface` finds fonts, as `kind:font` does.
- **Fixed:** files imported into the library, dropped from a file manager or by Import or paste, go into the folder, tag or favourites open in the sidebar. A file the library already had stays where it is.
- **Added:** a font in the viewer has the background button of see-through pictures, kept the same way, and a button that changes its sample sentence, kept too, in the details as well. It has more room around it. A font's preview in the details and its card on a canvas show that same sentence, background and letter colour.
- **Added:** a box under a font's samples in the viewer to type in and see it in that font; what is typed stays.
- **Added:** a fifth background for see-through pictures and fonts, the theme's own colour, which follows a change of theme. The background button shows the one in use, and the viewer's floating buttons stay visible under the pointer on any background.
- **Fixed:** Reset size works at any zoom: past a certain zoom it offered nothing for what was placed before. Several reset together keep their layout: they move apart only as far as it takes to keep the gaps they had.
- **Added:** a **Size** menu on the Actions bar, with Reset size and the width or height of the smallest, medium or largest of the selected, pictures, notes, shapes, strokes and text alike. Their layout is kept.
- **Changed:** Reset size, in that menu, is there for any picture or note; when it would change nothing it is greyed out and says why.
- **Changed:** the README is in two parts, for users and for developers, with a section for each big feature, tables and pictures first and the full wording after them; new pictures of the sidebar, several items selected, art files and the Trash.
- **Changed:** the library's list has the same thumbnail slider as the grid, in the same place, with its own size: its rows and thumbnails grow with it. The slider is longer, and the list's columns button moved to the left of the grid and list buttons so that nothing shifts.
- **Added:** Details in the details panel show the file's type, size, pixels, time of import, place on disk and whole hash, a JPEG's channels and colour sampling, all lined up. They open from the file's line, with an info icon at its right end, in one card.
- **Added:** the lock screen of the desktop app has **Open another folder…** and **New workspace…**; the locked workspace stays locked.
- **Added:** a greyscale button in the viewer, beside the background button: it changes only how the picture is seen, and goes with the next item or on closing.
- **Added:** long lists in the details panel show their first rows and **Show more** / **Show fewer**: tags, properties and notes linking to an item. Every such button in the app is now one component.
- **Changed:** the view buttons have a look of their own: Library and Canvas are joined as one set, Settings matches them, and the one in use is filled.
- **Changed:** one scrollbar across the app, in the accent: out of sight until the pointer is over its area or it scrolls, thin, and it grows when the pointer is on it. Its room is kept, so nothing moves.
- **Changed:** spacing across the app is on one grid, and Dense, Compact and Comfortable now set every gap, padding, margin, field, list row, small button, tree indent and icon, not only the bars' sizes.
- **Fixed:** a drag of a library item could leave the app stuck (it scrolled, but took no click or key): the card dragged now stays in the page while the grid scrolls, and the drop places go away whichever way a drag ends. A drag out of the app is always a copy, so a file manager cannot move a file out of the library.
- **Fixed:** dragging an item to place it on the canvas: the strip covers the whole top row, and a drop anywhere on the row counts. It sat half over the row, under its buttons.
- **Fixed:** the viewer's back, details, hide and background buttons, its bars, filmstrip and zoom control follow the theme; they stayed dark in the light theme.
- **Changed:** *Where it is used* reads more easily: the canvas's name in full, its board quieter, a count, and an icon to go there.
- **Changed:** buttons are rounded squares everywhere, following density and the Corners setting; round is kept for chips and dots.
- **Fixed:** the viewer's filmstrip was empty after moving to another item with the controls hidden and bringing them back.
- **Fixed:** a tag's ⋯ in a row of tags is the same plain dots as on a folder's row, with no white circle.
- **Fixed:** the Library button is one button, as tall as the ∞ beside it, with no white bar around it.
- **Fixed:** on a small window the ∞ button stretched across the top row and the Settings button covered the canvas's name; the name takes the room now, clear of the buttons. 
- **Fixed:** the status bars of the canvas and the library have one height with room around their buttons, which are square.
- **Fixed:** the action buttons in the details panel were cut off (`Rename …`, `Export 4 …`); they now take the panel's whole width, one to a row.

## 0.54.0 — Drag items out of the app; a window with no frame (2026-11-05)

- **Added:** drag library items out of the desktop app onto a file manager or another program; hold `Alt` to start a real file drag if a program refuses the plain one. Hidden items stay in: use Copy file.
- **Added:** Settings > Appearance > Window frame: System, or Off with no title bar, its buttons at the top right. It applies at the next start.
- **Added:** a `File managers` workflow that pastes a Copy file in five Linux file managers on a virtual screen.

## 0.53.66 — No menu bar in the desktop app (2026-11-05)

- **Removed:** the File, Edit and View bar of the desktop app's window. Its keys still work (`Ctrl+Shift+O` opens a workspace folder), and the workspace switcher has its commands.

## 0.53.65 — Sections scroll as they are dragged; the README brought up to date (2026-11-05)

- **Changed:** the README says the desktop app is built for Linux and other systems are out of scope for now, gives the browsers the app really needs, and its pictures are taken again, with a new one of Organize.
- **Changed:** in the light theme, the logo on the lock screen, the start-up screen and About takes the accent colour.
- **Fixed:** dragging a section of the library's sidebar or details panel could not reach the far end of a long list: the list now scrolls when the pointer nears its top or bottom, or passes it. The section under the pointer also keeps its counts and headings readable.
- **Fixed:** the words and the button in the library's "Showing…" pill and the Hidden mode bar were two text sizes and did not line up. They are one size now; the button is bold with an outline.

## 0.53.64 — Notices keep their contrast (2026-11-04)

- **Fixed:** the tick and warning icons on notices were too pale in the light theme; they now have a colour for each theme.

## 0.53.63 — A library write that fails is tried again (2026-11-04)

- **Fixed:** when writing the library's files failed, nothing tried again until the next change, so an item hidden while locked could keep its readable file. It now retries by itself, less often each time.

## 0.53.62 — Contrast in both themes (2026-11-04)

- **Fixed:** the pin and ⋯ could hardly be seen on a selected folder or tag row.
- **Fixed:** low contrast of the favourite star and of accent text in the light theme, of the count on a selected row, and of danger text on a hovered row in the dark theme.
- **Changed:** text that was quietened with opacity uses the muted colour, field edges are stronger, and the Shape builder's overlays follow the theme colour.
- **Changed:** the colour picker's defaults, hover colours and scroll cues are `oklch()`, and the desktop window opens in the light or dark background that the system uses.

## 0.53.61 — No row pin on small screens (2026-11-04)

- **Changed:** on small and touch screens a folder's row has no pin button; pinning is in its ⋯ menu.

## 0.53.60 — A pin button on each folder (2026-11-04)

- **Added:** a pin button on a folder's row in the library sidebar, shown on hover beside ⋯: outlined to pin, filled on a pinned folder.
- **Changed:** "Stay in hidden mode" now has an anchor icon, as the pin now means pinning a folder.

## 0.53.59 — Pin folders to the top (2026-11-04)

- **Added:** **Pin to top** in a folder's menu in the library sidebar puts it first in the Folders list, a subfolder too; remembered on this device.

## 0.53.58 — Sort folders and tags in the sidebar (2026-11-04)

- **Added:** a sort button on the library sidebar's Folders (A to Z, Z to A, newest, oldest), Tags and Canvas tags (A to Z, Z to A) headers, remembered on this device.

## 0.53.57 — Search folders and tags in the sidebar (2026-11-04)

- **Added:** a search box in the library sidebar's Folders, Tags and Canvas tags sections. It finds by name or path, opens what leads to a match, and `Esc` empties it.

## 0.53.56 — Library keys leave a note's words alone (2026-11-04)

- **Fixed:** typing in the notes editor could reach the library's keys: an `o` opened Organize, an `i` showed or hid the details.

## 0.53.55 — No 256 MiB limit in the desktop app (2026-11-04)

- **Added:** files past 256 MiB can be imported by the button or by dropping them: copied into `library/` a part at a time, and each comes in as a card. An import of content the library has adds nothing.
- **Added:** files past 256 MiB can be hidden and shown again. They are encrypted a part at a time, in the same format as every hidden file, and the readable file is erased only after the encrypted one has been opened back from the disk and its hash proven. `scripts/hidden-items.mjs` opens them.
- **Added:** backups and ZIP exports hold files past 256 MiB, written where you choose in a save dialog, and such a backup can be imported.
- **Added:** a hidden art file past 256 MiB shows its picture once the Hidden items are open.
- **Fixed:** saving a copy of a file past 256 MiB, opening a hidden one in another app, or copying a hidden one wrote an empty file.

## 0.53.54 — Organize key, canvas tags as a tree, the preview left alone (2026-11-04)

- **Added:** `O` opens Organize for what is selected in the library.
- **Added:** canvas tags are a tree on `/`, as library tags are; a parent lists what is nested under it, and renaming it renames those too.
- **Changed:** the layers panel keeps room for the arrow on every row, so its rows line up.
- **Fixed:** in Organize, choosing *No folder* did nothing.
- **Fixed:** in the library's list view, a thin gap above the column names let scrolled thumbnails show through.
- **Removed:** the note under an art file's preview, a backup copy's and a custom thumbnail's in the viewer, which took room from the picture. What it said is in the details. The "no preview" note and the notes about a failure stay.

## 0.53.53 — Previews and a label for automatic backups (2026-11-04)

- **Added:** an art file's backup copy (`.kra~`, also `.psd~` and the other art kinds) shows the picture it keeps. An item imported earlier keeps its 4:3 card, its picture cropped to fit.
- **Added:** a file ending in `~` or named `-autosave` says it is an automatic backup: on its card, in its details and in the viewer. `~` files are their own entry under File types (`.KRA~`).

## 0.53.52 — The folder tree lines up (2026-11-04)

- **Removed:** the folder list and *New folder…* from the details panel. It says which folder the items are in, and **Organize…** moves them and makes a new folder.
- **Changed:** every row of a tree keeps room for the arrow, so icons and names line up with or without one. A count ends at the row's edge, and the row's ⋯ takes its place under the pointer.
- **Changed:** a folder showing its subfolders has an open folder icon.
- **Fixed:** the Collapse all button on a sidebar header is beside the other buttons, not in the middle.

## 0.53.51 — Art files past 256 MiB show their picture; tags as a tree (2026-11-04)

- **Added:** an art file past 256 MiB that lies in the desktop app's `library/` shows the picture it keeps, on its card, in the viewer and on a canvas. It is read a part at a time, never whole.
- **Added:** art files past 4 GiB in a ZIP-based format are read (ZIP64).
- **Added:** the sidebar's tags are a tree on `/`, as the folders are: arrows that fold, Collapse or Expand all, remembered on this device. A button on the Tags header shows them in a row instead.
- **Changed:** a Photoshop merged picture past 64 megapixels is no longer given up on: the viewer shows it reduced to fit, read a window at a time. Before, it fell back to the small thumbnail.
- **Changed:** a tag's count is how many items it finds: with it or a tag nested under it, each item once.
- **Fixed:** in a `.kra` or `.ora`, a merged picture too big to unpack no longer leaves the card with no picture when the file has a smaller one.

## 0.53.50 — Menu descriptions kept very short (2026-11-04)

- **Changed:** every menu description is at most 44 characters, and `check:components` holds it there.

## 0.53.49 — Folders as a tree, Organize, and one shared component per thing (2026-11-04)

- **Added:** folders fold: an arrow on a folder with subfolders, Collapse or Expand all on the Folders header, and it is remembered on this device.
- **Added:** Organize… on a library item (right click, or Details): one dialog to move it to a folder and set its tags, with a search, as a tree or in a row. A tag such as `art/ink` shows as `ink` under `art`. Nothing changes until Apply.
- **Added:** a right click on a folder or tag in the sidebar opens its menu.
- **Changed:** the folder list has the look of the layers: guide lines, arrows and count pills, from one shared tree.
- **Changed:** every menu row has an icon, a name and a very short description, across the app.
- **Changed:** the sidebar's and the workspace's row menus are now the app's one menu; all dialogs come from one shell. `npm run check:components` and a browser test hold this.

## 0.53.48 — Previews for .figcraft (2026-11-04)

- **Added:** `.figcraft` files show the picture they keep (`thumbnail.png` in the file). One without it keeps its card.

## 0.53.47 — The viewer's note leaves the picture clear (2026-11-04)

- **Fixed:** a note in the viewer (an art file's preview, a custom thumbnail, a file with no preview) no longer covers the bottom of the picture: the picture ends above it.

## 0.53.46 — Previews for art files (2026-11-04)

- **Added:** `.kra`, `.ora`, `.psd`, `.psb`, `.procreate`, `.sketch`, `.fig` and `.clip` show the picture they keep: on their library card and details, in the viewer and on a canvas. A preview, as the file was last saved; the file is only read, and one with no picture keeps its tile. A newly imported one has the picture's shape on a canvas; one imported earlier keeps its 4:3 card, the picture cropped to fit.

## 0.53.45 — The Trash, rebuilt into the library (2026-11-04)

- **Changed:** the Trash is a state of the library view: the library's own cards in place of its grid (it still showed behind), only Trash lit in the sidebar, and what is picked in the details panel. Ctrl and Shift pick several, Ctrl+A all, a right click offers the same actions.
- **Changed:** Restore and Delete for good are in the details panel and the right-click menu, for one file or many, instead of buttons on each row.

## 0.53.44 — Trash shows, and the sidebar leaves it (2026-11-04)

- **Fixed:** the Trash's list showed under the grid, out of sight, and its search word stayed, so All items, Unfiled and the rest seemed to do nothing. The grid now gives way to it, and anything else in the sidebar, or the filter and sort menus, goes back to the library.

## 0.53.43 — A Trash in the library (2026-11-04)

- **Added:** **Trash** in the library's sidebar (desktop app): it puts `is:trash` in the search box and lists the files in this workspace's `.trash` folder, not your system's trash. In hidden mode, with the Hidden items open, it lists the hidden ones instead; outside it, nothing of them shows or counts.
- **Added:** **Restore** puts a file back where it was, with its item when the library still has it, and **Delete for good** erases it after asking.
- **Fixed:** temporary files of a write the app was stopped in are swept at the next start, in `library/` too: the sweep looked for an older spelling and never found them.

## 0.53.42 — An item whose file is there is never taken as erased (2026-11-04)

- **Fixed:** the app stopped at the wrong moment (a crash, a kill, power lost) could leave hidden items out of the sealed index for a moment; on the next start they were taken as erased on another device and their files moved to `.trash`. An item whose file is still there is now never taken as erased, for hidden and shown items alike, and the lists are written again.
- **Fixed:** in a big library, the first write after a start could have written only some hidden items into the sealed index. The first write is now always whole.

## 0.53.41 — Delete everywhere on a canvas; merging folders; hidden items out of reach (2026-11-04)

- **Added:** **Delete everywhere** in a canvas's right-click menu and the command palette, with the library's question. Text and shapes selected with it stay.
- **Added:** two folders a disk would take for one (`Refs`, `refs`): when naming, renaming or unhiding, choose **Merge** (a file with the same name gets `-2`, nothing is overwritten, one undo step) or **Keep separate** (a numbered name).
- **Fixed:** outside hidden mode, a hidden item on a canvas is out of reach of Ctrl+C on a note card and of Copy file: they could read it while the Hidden items were open. Delete everywhere is not offered for it either.
- **Fixed:** selecting a text with a library font no longer offers that font for Copy file.
- **Fixed:** the Delete everywhere question says the workspace folder in the desktop app, not this browser's storage.

## 0.53.40 — Repair removed (2026-11-04)

- **Removed:** Repair library file names: new names are right as they are made, and older files keep working as they are.

## 0.53.39 — Opening a folder moves nothing, however its folders are spelled (2026-11-04)

- **Fixed:** two folders on disk read as one library folder (`A- B`, `a-b`) could have one's files moved into the other when a workspace was opened. A file in either now stays where it is.

## 0.53.38 — One dialog for every tag; fewer Settings tabs (2026-11-04)

- **Changed:** Canvas tags in the library's sidebar and the Tags panel rename in the same dialog as the library's tags, in place of a box in the list.
- **Changed:** Settings has two tabs fewer: the library viewer's options are in Media and playback, Panels is a card in Appearance. Their settings and values are the same; search and the command palette find them.

## 0.53.37 — Panels kept open in one line (2026-11-04)

- **Changed:** Panels kept open (Settings > Panels) says what it is on one line, the rest under More.

## 0.53.36 — Settings rows no longer overlap (2026-11-04)

- **Fixed:** rows in Settings had a fixed height from 0.53.34, so their words were cut and ran into the next row.

## 0.53.35 — Settings say it in one line, all of them (2026-11-04)

- **Changed:** Library files (Settings > Storage) says what it is on one line too.

## 0.53.34 — Settings say it in one line (2026-11-04)

- **Changed:** every setting says what it is on one short line; the whole explanation is under its **More**, and search still finds it.
- **Changed:** Settings > Notes is in cards: Editor, New notes, Cards and previews, Properties, File names. Saving to the library and Navigation gain cards too.

## 0.53.33 — Copy, for every kind of file (2026-11-04)

- **Added:** Copy in the library: a plain text note gives its words, a rich text note markdown with its properties, several notes their words joined. A video or sound gives its library picture. Where only the name can go, or a picture stands for more (a GIF, an SVG), or only the first of several pictures fits, the message says so.
- **Added:** **Copy file** (desktop app; the library's menu and a right click on a canvas): the real files, of any kind, to paste in a file manager. A hidden item goes as a readable temporary copy, asked first, deleted on lock and on closing.
- **Changed:** Ctrl+C on one note card on a canvas gives the note's words with its properties; pasted back here it is still the card.
- **Fixed:** Copy in a canvas's right-click menu now reaches the system clipboard, as Ctrl+C does.
- **Fixed:** an SVG with no size of its own is copied at a size that can be seen, not one pixel.
- **Changed:** text on the clipboard, reading pictures from it and what each kind of file becomes are each written once.

## 0.53.32 — Hidden items stay out of suggestions (2026-11-04)

- **Fixed:** outside hidden mode, the names and values of hidden items' properties are no longer offered in the suggestions, the list columns or the Sort menu.
- **Changed:** the first copy of a hidden item to the system's clipboard in a session asks first, as it can be seen and kept by other programs.

## 0.53.31 — No extension made up (2026-11-04)

- **Fixed:** with Keep file names, a file of an unknown type keeps its name as written (`README`, `x.7z.001`): no `.bin` is added, on import or by Repair library file names.

## 0.53.30 — One set of rules for file and folder names (2026-11-04)

- **Changed:** every rule for file and folder names is in one place, and `npm run check:name-rules` fails on a rule written elsewhere; nine cleaners became one. Names taken in a ZIP, export or style file are numbered `-2`, as on disk (they were ` (2)`, `_2`), and rich text notes too.
- **Added:** names that work but can bite elsewhere (a leading `-` or `~`, `% & ; $`, an ending the library skips when it reads its folder) get a word when chosen; nothing is refused for them.
- **Added:** **Repair library file names** (command palette): files an earlier version named less well get today's names, when asked. Opening a folder never renames anything.
- **Changed:** two library folders side by side that a disk would take for one are refused when named.
- **Changed:** a note's name holds none of `# ^ [ ]`, which a link cannot; unseen characters go from new names.
- **Fixed:** a dot in a name no longer costs the file its extension (`Scan v2.1` on a picture is `Scan v2.1.png`).
- **Fixed:** a very long name stays whole after a clash on disk; a full pass over a big library no longer asks the library about each item for its name.
- **Fixed:** a heading such as `Chapter` renames `Chapter-2024.md` with Rename notes on save; a year is no clash.
- **Fixed:** a `[[link]]` finds a note by one rule everywhere, so a backlink to a plain text or rich text note is found; a saved name ending in a dot or a device name no longer differs from its file.
- **Changed:** dates in file name templates and in notes come from one engine, and every template writes what it did; link parts are percent-encoded by one rule.

## 0.53.29 — Rename notes on save; automatic changes off by default (2026-11-04)

- **Added:** **Rename notes on save** (Settings > Notes, off by default): each save names the note's file from its first heading or its title property, in its own **File name style**: Keep as written or Clean. Links to it in other notes follow.
- **Changed:** **Title** is Off or First heading: a title is no longer filled in from the file's name.
- **Changed:** **Automatic created and modified** is off by default, and on its own switch: a save changes a note only as asked.

## 0.53.28 — Automatic note properties; Ctrl+C in the library (2026-11-04)

- **Added:** a note's **title**, **created** and **modified** properties are automatic: every save writes the modified time, the created time when there is none, and the title. In the details panel they cannot be removed, and the two times cannot be edited.
- **Added:** Settings > Notes: **Automatic properties** (on by default), the three properties' names, a **Date and time format**, and **Title comes from**: the file's name (a title written by hand stays) or the first heading.
- **Added:** a note pasted with its own title or created keeps them; its modified becomes the time of the save.
- **Fixed:** Ctrl+C copies the picked items in the library's grid, and the item shown in its viewer. Words selected or being typed are copied as before.

## 0.53.27 — A dialog to rename a tag (2026-11-04)

- **Added:** a double-click on a tag in the details panel renames it.
- **Changed:** the sidebar's Tags section renames in the same dialog, in place of a box in its list. A rename still applies to every item, and a name another tag has still joins the two.

## 0.53.26 — Properties: moving, layout and date boxes (2026-11-04)

- **Fixed:** dragging a property by its grip stopped after its first step and left the row marked as moving; it now follows the pointer to the end, and a long list scrolls near its edges.
- **Fixed:** date and date-and-time boxes look like the other value boxes, in every theme.
- **Changed:** a narrow details panel gives a property's value the whole width under its name; the name and its × are quieter, and properties are further apart.
- **Fixed:** a type error in 0.53.25.

## 0.53.25 — A name taken from a file shows at once (2026-11-04)

- **Fixed:** an item that took its file's name (`image-2.png`) showed the old name until the library was drawn again; the lists now follow at once.

## 0.53.24 — Whole notes copied with their properties; lists as lists (2026-11-04)

- **Added:** copying a whole note (select all and copy in the editor, or Copy on one markdown note in the library) copies its markdown file with its properties as YAML at the top, to paste into a note in Obsidian or elsewhere.
- **Changed:** a **List** property is a row of items, each kept whole: a comma is part of an item, Enter adds, × or Backspace removes, dragging moves. A list in a note's YAML is shown so, and is written as a list.
- **Fixed:** with Keep file names, two items of one name in one place (two pasted `image.png`) kept that name in the app though the later file on disk is `image-2.png`: the item now takes its file's name, in a library that already has such items too.
- **Fixed:** a list item with a comma in it (`Smith, John`) became two items when the list was edited.

## 0.53.23 — Property types (2026-11-04)

- **Added:** **property types**, as in Obsidian: *Text*, *List*, *Number*, *Checkbox*, *Date*, *Date & time*, chosen from a button before a property's name and kept for that name in the whole library. A name without one takes its type from its value. A checkbox is a box to tick, a date a picker.
- **Added:** a value that does not fit its type shows a warning with what the type expects, while typed and when stored; the value itself is never changed.
- **Added:** a saved search's **update button** in the sidebar gives it the layout, columns and sort shown now.
- **Changed:** a saved search's look is kept with it in the settings, so it travels with the workspace backup instead of staying in this browser or device.
- **Changed:** in a narrow details panel a property's value has its own line under its name, and a long value wraps in a box that grows; both were cut.
- **Changed:** a list column shows a value of several lines on one line, all of it that fits.
- **Fixed:** a card's labels (Note cards show properties) show a property that only the library has, and change as soon as it does.
- **Fixed:** undoing or deleting what was pasted from Obsidian leaves its properties out of the next save.
- **Fixed:** a value typed while the details panel was drawn again could be lost when leaving the box.
- **Fixed:** a list property or a checkbox written into a note's file is a real YAML list or a bare `true`/`false`, not a quoted text.
- **Fixed:** a property's value suggestions could be emptied by the panel being drawn again.

## 0.53.22 — Properties (2026-11-04)

- **Changed:** the details panel's Note and fields are **Properties**: **Description** and **Add a property**, in Obsidian's word, as they are a markdown note's YAML. `description:` and `property:` search as `note:` and `field:` do, which still work.
- **Added:** a property as a **column** of the library's list (List columns), and as a **sort** (its head, or the Sort menu's Properties): dates by date, numbers by number, and items without it last either way.
- **Added:** search by what a property says: `property:created>2025-01`, `property:rating>=4`; any item of a list counts.
- **Added:** a property's value suggests what others of that name say.
- **Added:** a saved search in the Library keeps the look it was saved with (grid or list, columns, sort), and is listed under **Saved searches** in the sidebar: one click brings both back, so it works as a view.
- **Added:** **Note cards show properties** (Settings > Notes): chosen properties as labels at the top of a note's card and library picture.
- **Added:** a `|` or `>` block in a note's YAML is read as text, with its lines; it stays a block in the file while unchanged.
- **Changed:** properties pasted with a note from Obsidian join the note's own at the next save (tags are added, a missing key is added, what the note says stays) instead of coming in as a code block.

## 0.53.21 — Notes copied from Obsidian (2026-11-04)

- **Fixed:** a note copied from Obsidian and pasted into a note shows its pictures, also in tables, when their files are in the library: it showed only their names. Its `![[embeds]]`, `[[links]]` and footnotes are saved as Obsidian writes them.
- **Fixed:** its properties, pasted with it, keep their lines (a `yaml` code block in the note): they ran together on one line.

## 0.53.20 — Names and sorting are two settings; edge panning has a switch (2026-11-04)

- **Added:** **Pan at the edge while dragging** (Settings > Navigation) is now a switch, on by default; off, the view stays where it is and objects can be dragged past its edge. **Edge panning speed** beside it sets how fast (it was one slider, with 0% for off).
- **Changed:** **Keep files as they are** is now two settings (Settings > Saving to the library): **Keep file names** (on by default) only decides names, and **Sort files by kind** (new, off by default) only decides whether a file in no library folder moves into its kind's folder, keeping its name.
- **Changed:** a change of either setting applies to the files at once, instead of at the next change in the library.

## 0.53.19 — Notes, files and paste (2026-11-04)

- **Changed:** the README's Settings table, paste, saving and file place sections describe the 0.53.x settings and behaviour.

## 0.53.18 — Paste: the middle button, and under the pointer (2026-11-04)

- **Fixed:** on Linux, ending a pan with the middle button also pasted what was cut or copied (a middle click is a system paste there). Only your own paste places objects now.
- **Fixed:** what is pasted lands under the pointer also when something floats over the canvas there, or the pointer has left the window: it went to the middle of the view, often where the object came from, until the next click.

## 0.53.17 — Files stay as they are (2026-11-04)

- **Changed:** **Keep files as they are** (it was Keep file names as written) is on by default, and also covers where a file is: it stays where you put it, its folders keep their names and no extension is added. Off, files are tidied and sorted as before.
- **Added:** **Write tags and properties into note files** (Settings > Notes, off by default): a tag or property changed in the library no longer changes the note's file unless this is on. Saving a note then leaves its YAML as the file has it.

## 0.53.16 — Library details panel: rename, movable sections (2026-11-04)

- **Added:** a double-click on the name at the top of the library's details panel renames the item.
- **Added:** the details panel's sections can be moved as the sidebar's are: drag a section's name, or Alt+Up and Alt+Down on it. The order is kept.

## 0.53.15 — Dragging goes to the view's edge (2026-11-04)

- **Fixed:** dragged objects go up to the edge of the view, under the panels: a docked panel no longer stops them where it ends.

## 0.53.14 — Notes: the / menu in every style (2026-11-04)

- **Added:** the notes editor's `/` command menu in every editor style (it was only in Notion-like).
- **Fixed:** the editor style's help in Settings no longer says an open note waits to be opened again.

## 0.53.13 — Notes: Classic's own toolbar (2026-11-04)

- **Changed:** the notes editor's Classic and Bottom styles have one short toolbar row, as SunEditor's own Classic: undo, formats, bold, italic, underline, lists, link, picture, table; everything else behind its **+**. Document keeps the full toolbar.

## 0.53.12 — Dragged objects stay in view; note styles apply at once (2026-11-04)

- **Changed:** objects dragged to an edge of the view stay in view, also beside docked panels; the view pans once the objects themselves near the edge, and only toward where they are moving.
- **Fixed:** changing the notes editor's style shows at once in the notes open in that style (it waited until the note was opened again).

## 0.53.11 — Notes: a save pressed during a save (2026-11-04)

- **Fixed:** Ctrl+S pressed while a note's save was still running, with changes made since, no longer does nothing: one more save follows it.

## 0.53.10 — Paste under the pointer, edge panning (2026-11-04)

- **Fixed:** what is pasted always lands under the pointer. Objects in another frame than the view (made at another depth), or copied on another canvas, came back where they were.
- **Added:** dragging objects near an edge of the view pans it that way, faster the nearer the edge; **Pan at the edge while dragging** in Settings > Navigation sets the speed, or turns it off.

## 0.53.9 — Notes: save on close, save as (2026-11-04)

- **Added:** **Save notes on close** (Settings > Notes, off by default): leaving a note with changes saves them without asking.
- **Added:** **When a note's formatting does not fit its file** (Settings > Notes): Ask (the default), Keep its file (`.md`, `.txt`, dropping that formatting), or Rich text (`.note.html`).

## 0.53.8 — Keep file names (2026-11-04)

- **Added:** **Keep file names as written** (desktop app, Settings > Saving to the library, off by default): a file in the workspace folder keeps its item's name, capitals, spaces and brackets, and only characters a system forbids are replaced. Turning it on moves no file already there; turning it off tidies them. Folder names stay tidy.
- **Fixed:** the links in notes follow a file the app renames in its own folder.

## 0.53.7 — Notes follow files renamed outside (2026-11-04)

- **Fixed:** a file renamed or moved outside the app keeps its place in notes: the links to it are written again, whether the app was running or closed at the time. A file whose content also changed in the same step is a new file, and its links are not followed.

## 0.53.6 — Notes: pictures in tables (2026-11-04)

- **Fixed:** a picture in a markdown table cell stays in its cell: the editor took it out of the table when the note opened, and an edit of that table saved it outside.

## 0.53.5 — Notes: pasted pictures (2026-11-04)

- **Fixed:** a note's content pasted into another note keeps its pictures and files. They carried the first note's temporary address, which stops working when that note closes; each now gets the new note's own, and its real link in the file. A note already saved with such an address finds its picture by the name it carries, and has its real link written at the next save.

## 0.53.4 — Notes: a save changes only what was edited (2026-11-04)

- **Changed:** saving a markdown note changes only the blocks that were edited: the rest stays as the file wrote it (`*` lists, `__bold__`, spacing, an underlined heading).
- **Added:** an Obsidian `![[embed]]` of a picture shows that picture in the notes editor; the file keeps the `![[…]]`.
- **Changed:** the video and sound dialogs show the file's link instead of a temporary `blob:` address, as the picture dialog does.
- **Fixed:** a paragraph indented under a list item stays in that item.
- **Fixed:** a false "rich text?" question on a table of one column with an alignment, and on a code block ending in an empty line.

## 0.53.3 — Notes fixes: pictures, saving, keys (2026-11-03)

- **Fixed:** a note's pictures no longer break when it is closed. A link is now found by the file it names on disk (`my cat.png` is the file `my_cat.png`, the second `image.png` is `image-2.png`, which the old search by the item's name missed), also on the note's card; a copy of an item's file shows that item, and `<with space.png>` and names with brackets are read.
- **Changed:** a note writes its links from the root of the library (`images/cat.png`), with brackets encoded; links written relative to the note, or with `library/` in front, are still found.
- **Changed:** the picture dialog shows a picture's link instead of its temporary `blob:` address, and a path typed there is found in the library.
- **Fixed:** saving a markdown note no longer damages it: lines inside a paragraph or quote stay lines (they joined without a space), the lines of a code block too, as do `==highlight==`, `<kbd>`, a fence's words (` ```c++ x `), a code block holding a fence, tables with short separators or extra cells, the space between marked words in a cell, `[[Foo (bar)]]`, and links to other programs (`obsidian://`).
- **Fixed:** a save keeps the properties as the file writes them while their values stay the same: comments, quotes, `[a, b]`, empty keys, a list item with a comma, and a tag listed both in the YAML and in the words.
- **Fixed:** a note starting with a rule (`---`) and no YAML keeps its first words; `[[#Heading]]` and `[words](#part)` make no tag; a `$&` in a rich text note's properties stays as written.
- **Fixed:** Undo, Redo, Delete and the other keys stay with the note while you are at it: with the focus off its words (its panel's header, its Undo button, a picture selected), they went on to the canvas, and Delete with a picture selected also deleted the note's card. Ctrl+S works there too.
- **Fixed:** an image pasted or dropped into a note is stored once and goes in once (it was also stored and linked as a file), and no longer brings up the rich text question.
- **Fixed:** text typed in the Markdown or Code view counts as a change (closing asks), and so does text typed while a save is running.
- **Fixed:** a note closed with unsaved rich formatting (hidden items locked) keeps its text; it came back empty.
- **Fixed:** a note made rich text in the Note panel is one from then on (a second save made `plan.note.html.note.html`), its panel says its new name, and closing the panel with that save no longer opens it again. On desktop its file is `plan.note.html` (it was `plan.note.md`). The name is a free one when another note has it; a failed save leaves the note as it was; changes made in another app are asked about here too.
- **Fixed:** two notes with the same words stay two notes, on import and on save (in the browser, one replaced the other).
- **Fixed:** a note's card is laid out no narrower than a short column (a thin one made a card thousands of px tall) and no larger than the app can draw, and Reset size takes its page back to the width it was placed with.
- **Fixed:** previews show a rich text note's videos and sounds, and leave `[[x]]` in code as it is; a template's `{{time}}` is the time it goes in.

## 0.53.2 — Note cards (2026-11-03)

- **Changed:** a note's card on a canvas lays its page out at its own size: a side handle flows the words to the new width (or shows more or less of the page) instead of stretching them; dragging a corner evenly zooms the card.
- **Changed:** **Note cards show** (Settings > Notes: Whole note by default, or Part) replaces Preview length and Preview width, and applies to existing cards at once.
- **Fixed:** a short note's card could be cut while a longer one was not, and could keep an old height after a save or a setting change; a card's own height is now measured from its own page.
- **Fixed:** a note's card could change size on the screen while zooming, with its selection box left as it was (a smaller copy was made at another shape).

## 0.53.1 — Notes fixes (2026-11-03)

- **Fixed:** saving a markdown note wrote Obsidian's footnotes and embeds escaped (`[^1\]`, `![[cat.png\]\]`), which broke them in Obsidian, and dropped table column alignment: they are written as Obsidian writes them.
- **Fixed:** saving a markdown note asked about formatting markdown cannot keep when it had none (a footnote, a table, an empty line or spaces at a line's start were taken for formatting).
- **Changed:** **Save as a rich text note** turns the note into `name.note.html` in its place (its folder, tags, links and cards on canvases follow it) instead of leaving the markdown file beside a new one; its cards on canvases show the rich note at once.
- **Added:** Remove format in the toolbar over selected words (it takes a size, font or colour back off words, a heading's too).

## 0.53.0 — Notes (2026-11-03)

- **Fixed:** in the Note panel, a note's `##` headings were as small as the panel's own title (the dock panels' heading style reached into the note).
- **Fixed:** a note's preview showed its links between notes as `[[Plan]]`; it shows their words, as the editor does.

## 0.52.10 — Closed note fix (2026-11-03)

- **Fixed:** a note closed while its last typing was still being handled (a hidden note closing as hidden items lock) no longer throws an error from the editor's slash and autocomplete menus.

## 0.52.9 — Reset size (2026-11-03)

- **Added:** **Reset size** in the Actions bar: the selected pictures, videos, GIFs, sounds and note cards go back to the size they are placed at, at the current zoom (one pixel of the file for one of the screen; a note card at its Note card size), about their middle, in one undo step. It shows when it would change something.
- **Fixed:** the canvas list kept the number of objects a canvas had when the list was last read (deleting most of a canvas still showed hundreds until a reload); it follows every save now.

## 0.52.8 — Notes test fix (2026-11-03)

- **Fixed:** the hidden note test opened the old version's card while the library was still swapping it for the saved one (a race in the test, not in the app); a test now records the stack of a page error, to find where an error seen only on GitHub's runners comes from.

## 0.52.7 — Notes editor (2026-11-03)

- **Added:** markdown (`.md`, `.markdown`), plain text (`.txt`) and rich text notes (`.note.html`) open in the library's viewer in a notes editor (SunEditor), in the style chosen in Settings > Notes (Document by default; Classic, Bottom, Balloon, Notion-like). `Ctrl+S` saves the note's own file in place (the same file in the desktop app's `library/`), keeping its name, folder, tags, note and fields; unsaved changes are asked about before the note is left.
- **Added:** when a markdown or text note holds formatting its file cannot keep, saving asks whether to save it as a rich text note beside it (`name.note.html`, nothing lost; the markdown file stays as it was) or as plain markdown.
- **Added:** a note's pictures, video, sound and files come from the library: the editor's gallery buttons open the library chooser, and a file uploaded, dropped or pasted into a note goes into the library first. Links are written relative to the note (`../Pictures/cat.png`); `canvast:<hash>` links are read and kept too. The font list is the library's fonts.
- **Added:** templates (Insert ▸ Template): four built in, and any note tagged `template` (an existing note or one written for it); layouts (Insert ▸ Layout: two or three columns, sidebar and main). Task list boxes can be ticked (`- [x]`). Saving is manual (`Ctrl+S`).
- **Added:** the notes editor wears the app's look (its font, colours, corners, light or dark theme), and the library chooser opened from one of its dialogs (Insert image's gallery button) shows above that dialog.
- **Changed:** Settings are regrouped: new tabs **Notes** (the editor's style), **Library** (the viewer's edges, player and slideshow) and **Saving to the library** (extracted frames, edited pictures, exports, patterns, shapes), leaving **Media and playback** with the players; the colour picker has its own card in Drawing and selection, *Fill gaps* moved to Shapes, and *Memory for pictures* has its own card in Performance.
- **Added:** previews of notes: a note's library card and its card on a canvas show the top of its page instead of the plain file tile.
- **Fixed:** a picture inserted into a note through the Insert image dialog did not show (the viewer's own picture styles hid it); the dialogs' Submit button had white text on the dark theme's light accent.
- **Fixed:** in notes, a task showed a bullet beside its box; a table did not show; a font of the library did not apply (it is now listed and set by its family name, which the app also gives the font).
- **Added:** closing the desktop app's window with a note's changes unsaved asks first (Save them, Don't save, Cancel).
- **Changed:** a note's toolbar has no New document (it emptied the note), Print or page buttons; the font list says Default when words have no font of their own.
- **Changed:** while hidden mode stays on outside the library (*Stay in hidden mode*), hidden items placed on canvases show their pictures on the screen, as with *Remember the Hidden password*; Exit, locking or closing puts the padlock back.
- **Changed:** the custom thumbnail button sits with ★ and Hide in the details panel (it took a row of its own in the viewer); a note's details show its page too.
- **Fixed:** a long note's card on a canvas was cut to 4:3 and blurry when zoomed in: a note's card is now its whole page (up to a limit), at twice its size.
- **Added:** a note's properties: its YAML block (as Obsidian writes it) is its item's tags, note (`description`) and fields, read in on import and from saves elsewhere, and written back when they change in the library; rich text notes keep them as `<meta>`. Saving a note whose words were changed in another app since it was opened asks first.
- **Added:** links between notes as Obsidian writes them (`[[Plan]]`, `[[Plan|text]]`, `[[Folder/Plan]]`): `[[` offers the library's notes and files, Ctrl+click opens what a link points at.
- **Added:** `#tags` written in a markdown note's words are its item's tags (as Obsidian reads them); `#` offers the library's tags.
- **Added:** Linked from in an item's details (the notes linking to it), and links in notes that follow an item renamed or moved in the library.
- **Added:** the library search finds notes by the words in them.
- **Added:** `[[canvas:Name]]` links that open a canvas; a preview of what a link points at while the pointer rests on it; `{{date}}`, `{{time}}` and `{{title}}` in templates; files in dot-folders of `library/` (another app's own, as `.obsidian/`) are never taken in.
- **Fixed:** the `[[` and `#` lists (and the editor's other floating panels) could open outside the window, cut off at its edge; an empty Linked from showed its heading.
- **Added:** a note's preview (its card on a canvas, its thumbnail) shows the pictures, videos (▶), sounds (♪) and GIFs it links to, and Obsidian's `![[picture]]` embeds.
- **Fixed:** a long note's card shown small on a canvas was drawn from its full-size picture (up to 1200 × 3600) on every frame: it now has a small copy like a picture's, drawn at that size.
- **Fixed:** panning slowed down with a few big pictures (long notes' pages, big photos) shown at a middle size, a few hundred pixels: they were drawn from all their pixels. A 1024 px copy now serves them (8× less to draw; the 512 px copy still serves small ones).
- **Fixed:** the `[[` and `#` lists were as wide as the page in full screen and cut in a small window: they are as wide as their names, never wider than the window, and show each name once.
- **Fixed:** a file card's picture (a note's page) is made in the computer's memory like a decoded picture's, not on the GPU, which made panning over a few notes slow.
- **Removed:** Space no longer starts or pauses the library's slideshow (its button does; Space is the player's).
- **Changed:** library cards have no checkbox any more (a selected card shows its border). **Select several** in a card's menu (a long touch on a touch screen) makes each tap or click add or remove an item.
- **Added:** Settings > Notes, **Preview length**: how much of a long note its card on a canvas shows (Short, Medium, Long by default, Whole note).
- **Fixed:** the note panel on a canvas was a modal dialog, so the editor's own dialogs and menus (Insert image, the link dialog, the library chooser) could not be clicked: it is a panel of the dock now (floats, docks, resizes; the canvas stays usable). Saving twice in a row (Ctrl+S held) asked about another app; closing right after a save asked about unsaved changes.
- **Added:** the note panel on a canvas: double-click a note's card (or Edit note in its Actions bar) to edit it there, with the same editor and saving as the library (one shared `OpenNote`).
- **Added:** pasting a web address or a `[[link]]` over selected words in a note makes them the link; the selection toolbar has the link button.
- **Fixed:** switching a note to Markdown view (or Code view) and back without a change there lost its picture sizes and spacing.
- **Fixed:** a row of the `[[` list could run past the list's edge.
- **Added:** **New note** in the library's Import menu: a markdown note in the open folder, opened to write in.
- **Changed:** the library chooser (texture fill pictures, custom thumbnails) is one shared panel that can also open in the middle of the page, list any kind of item, import files from this device, and shows the first 300 matches of a big library (search narrows it).
- **Added:** rename a note from the Note panel's header (or F2), with the library's rename dialog; a save after a rename keeps the new name.
- **Fixed:** renaming a rich text note offered `name.note` as its name with `.html` as the extension, so `.note` could be dropped by accident: `.note.html` is one extension in the rename dialog and batch rename.
- **Fixed:** after a note was saved (or a library file changed outside the app), undo on the canvas brought back the old version, or an earlier step could no longer be undone: the new version now replaces the old one in the undo history too.
- **Changed:** the Note tool (M) makes a note file: a markdown note in the library's Notes folder, its card placed where the canvas is clicked (as wide as a box dragged), opened in the Note panel. It no longer makes a text on a card.
- **Added:** Make note files (Actions bar): texts on a card become notes in the library, their cards in the same place, as wide, at the same stacking.
- **Added:** Settings > Notes > Notes folder: where new notes are filed (the Note tool, and New note in the library when no folder is open).
- **Changed:** in the desktop app's workspace folder, notes in no library folder (md, markdown, txt, note.html) are kept in `library/notes/` instead of `library/documents/` (they move there by themselves).
- **Added:** Settings > Notes > Preview look: notes' previews (their cards on canvases and in the library, the hover preview of a link) on light or dark paper; Auto, the default, follows the app's theme.
- **Fixed:** pasting into a text field or a dialog (a name, a link, a search) while the clipboard held a file also imported that file into the library and placed it on the canvas.
- **Added:** in the notes editor, the font size and the width and height of a picture or video change by dragging the field left or right, as every number field of the app.
- **Fixed:** a context menu could open far from the pointer: a narrow one opened to its right, and in the library one kept off the canvas's selected items, which are not on the screen there. It now opens at the pointer.
- **Added:** `kind:note` in the library and canvas searches, and in the library `kind:vector`, `kind:document`, `kind:archive`, `kind:3d`, `kind:preset`, `kind:icon` and `kind:art`.
- **Added:** while a search or a filter hides items in the library, a chip over the grid says what and how many are shown, with Show all items (a filter left on looked like lost files).
- **Fixed:** desktop app: several saves of one file at the same moment (moving hidden items, which rewrites their list) could fail with a "could not write" notice: two of them used the same temporary file. Nothing was damaged: a file is only replaced once its new copy is complete.
- **Fixed:** desktop app started from a terminal that was closed since: a crash dialog "write EPIPE" (its log went to a broken pipe).
- **Added:** Settings > Notes > New note name (a pattern with {board}, {canvas}, {yyyy}, {hhmmss}… as for screenshots) and Note card width (how wide a click of the Note tool makes a card).
- **Added:** Settings > Notes > Editor style on a canvas: the Note panel's editor has a style of its own (Document at first, as in the library).
- **Fixed:** a long note's preview faded out to white on the dark look.
- **Fixed:** the Note panel was not as wide as its place in the dock (an empty strip beside the editor when it was made narrow) and its header was unlike the other panels': it is now a panel like the others. A long name is cut with "…" (the whole name on hover).
- **Changed:** the library's reset-filters button is coloured while a filter is on.
- **Fixed:** a hidden note open in the Note panel stayed open, readable and editable, after hidden mode ended (Stay in hidden mode, then Exit): it now closes with its changes saved as soon as hidden items are no longer shown.
- **Added:** Settings > Notes > Note editor on a canvas: Panel (the dock's) or Window (centred over the canvas).
- **Added:** Settings > Notes > Preview width on canvases: Narrow, Medium or Wide pages on notes' cards.
- **Fixed:** in the notes editor, a click in the font size field lost the chosen words, so a typed size changed nothing.
- **Fixed:** a note saved with its words made big and then small again kept the tall card of the big version (two versions alike in length and start shared one measured page).
- **Fixed:** the Note panel's toolbar showed scrollbars everywhere (the panels' list style reached it); a press on its header folded it away (an editor never folds now); it was blurring the canvas behind it on every frame (it is an opaque page again).

## 0.52.6 — Library files worked on elsewhere, Flip (2026-11-02)

- **Fixed:** a library file saved again by the program it is worked on in (a painting, a scene, any kind of file) showed as missing or damaged although it was there, and deleting its item removed that newer file for good. The item now follows the file: the new version takes its place with the item's name, folder, tags, note, fields and favourite, and its pictures and cards on every canvas show it, whether it was saved while the app ran or while it was closed. A file that no longer holds an item's content is never removed with the item.
- **Fixed:** an animated GIF brought in by a backup was placed as a still picture, with no player; backups now keep a GIF's frame count and a video's length, and a GIF without its count is counted when it is placed.
- **Added:** **Flip horizontally** and **Flip vertically** beside Crop, with **Reset flip**, for pictures, video and GIFs: mirrored in the same box. On a flipped picture crop cuts the side you drag; Make a new picture, Copy as picture and Download include the flip.

## 0.52.5 — Thumbnails let go safely (2026-11-01)

- **Fixed:** a thumbnail's picture could be let go while the Library still showed it (after hidden mode ended, or a custom thumbnail changed), which failed to load it and logged an error; it is now let go only once nothing shows it.

## 0.52.4 — Hidden files stand on their own, long names, library files (2026-11-01)

- **Added:** Settings > Privacy says what the desktop app keeps on this computer (working copies, recent workspaces, readable copies of hidden items opened elsewhere) and lists what to do for full privacy; the README too, with what removing the app leaves.
- **Added:** working copies of workspaces this computer no longer opens (the folder deleted, renamed or moved) are removed at start-up once a month old.
- **Added:** the Library's context menu in the viewer: a right click (or a long touch) on the picture, or on a picture of the filmstrip, offers that item's actions.
- **Changed:** shorter button words where they were cut off or long: the details panel's **Place** (its tooltip says where), **Save stop colour** in the gradient editor, **Protect it** in Settings > Storage.
- **Changed:** a video or sound the app cannot play (HEVC / H.265 video, for one) is no longer called *missing or damaged* in the viewer: it says its format cannot be played here and how to open it elsewhere.
- **Fixed:** a hidden picture drawn as a padlock on a canvas showed its real name in its label and in the Layers panel; it is named *Hidden item* there until its picture is shown.
- **Fixed:** after giving the Hidden password, the Library showed "Hidden folder" and blank names for a few seconds (until the hidden files were checked and put in place); it now lists the real names at once. Files hidden before this version are renamed into their encrypted folders and names with a progress screen (*Updating hidden items*), once; later openings check only what changed.
- **Added:** **Library files** (Settings > Storage): split the library's files into 16, 256 (the default) or 4,096, for the whole workspace, with about how big one file is for this library. More files are smaller, so a sync tool uploads less for each edit. Changing it writes them all again once; update the app on every device first.
- **Changed:** the library's part files (`.canvast/library/items-xx.json`) leave out values that only say nothing (no tags, not a favourite, no folder, no note, no fields, not deleted): about a quarter smaller, read back the same by every version. Each part is written in the shorter form the next time it is saved.
- **Fixed:** with `.canvast/library/` deleted (all of it or some parts), the app wrote back its index but not the missing parts until an item in each changed, so other devices or a new computer read a library without tags and notes. Any part missing on disk is now written back from this device's copy at the next save.
- **Changed:** hidden files stand on their own, as with rclone's crypt: each is named by its own name, encrypted, in its encrypted folders, and holds only its content. Tags, notes, fields and favourites are only in the encrypted index, so changing them, renaming, moving or filing an item never encrypts or uploads its file again; only new content does. A hidden file renamed or moved outside the app is found again by its content and takes its new name and folder. Files hidden before are renamed into place (not encrypted again) when the Hidden items are opened; backups keep each file's place. The decrypt tool gives every name and folder back from `.hidden/` and the key alone.
- **Changed:** hidden items' files are kept in folders inside `.hidden/` that follow their library folders, each folder's name encrypted, instead of all in one folder. Renaming or moving a folder, or filing an item elsewhere, renames on disk and never encrypts again (a sync tool sees a rename); files hidden before are moved into their folders the next time the Hidden items are opened. The outside tool (`scripts/hidden-items.mjs decrypt`) writes the tree the folders say.
- **Added:** with *Remember the Hidden password* on and the password given, hidden pictures placed on canvases show on the screen instead of a padlock. Exports, copies, pattern fills, baked pictures, screenshots and bookmark pictures still draw the padlock.
- **Added:** search keywords `is:thumbed` (items with a custom thumbnail) and `is:unthumbed`.
- **Fixed:** counts that read wrong for one: the library picker said *Search 1 pictures* (now *Search the picture*; none: *No pictures in the library*), and the same for a saved ZIP of pictures, a palette's colours, the layers filter, a bookmark's Update, an adjustment's layers and the workspace folder's file counts.
- **Added:** backups carry hidden items' custom thumbnails, still encrypted as they are in `.hidden/thumbnails/` (nothing readable of them, not even their hash); importing in the desktop app puts them back.
- **Added:** a custom thumbnail can be pasted: **Paste a picture** in the thumbnail dialog, or `Ctrl`+`V` while it is open (kept small like an upload, never imported into the library).
- **Changed:** the thumbnail dialog says what each choice does in plain words (*Choose a thumbnail*: Uploaded thumbnails, From the library, Upload a picture, Paste a picture, Original).
- **Changed:** the viewer's video and GIF player fades away also while the pointer rests on it, and keys (step, play and pause) no longer bring it back: only a move of the mouse, a click or a touch does.
- **Fixed:** in the viewer's details panel the custom thumbnail button sat over the Place on canvas button (the preview it belongs to is not shown there): it now has its own place at the right.
- **Fixed:** in a narrow window (the phone layout) the gallery viewer kept an empty band at the top, room for the tabs it hides: the picture now uses it.
- **Fixed:** a workspace folder renamed onto the path of another opened before on this device (one since deleted) showed that one's library: this device's copy of the library and its start-up look were kept by path. They are now kept per folder (by its id), like the rest of the app's copy; the one of the old folder at that path is removed.
- **Fixed:** a custom thumbnail chosen for an item showed in the viewer and the details at once, but its card in the grid or list kept the old picture until the app was started again.
- **Fixed:** after giving the Hidden password (and after a start or a Rebuild), the Library kept showing "Hidden item" names, or no hidden items, until it was closed and opened: it is now listed again once the hidden items have been read.
- **Fixed:** a readable folder put in `.hidden/` from a file manager was left readable: its files are now encrypted like a file put there, its folders become hidden library folders of their names, and the emptied readable folders are removed.
- **Added:** importing into the Library a file it already has under another name offers to rename it to the imported name, with the old and new names listed first (in hidden mode for hidden items only); importing the originals again brings back names that were cut short. Undo puts the old names back.
- **Fixed:** long file names: an item's name can be up to 1,000 characters (it was cut at 200), and its file in the workspace folder keeps up to about 230 letters of it (it was cut at 100); exported files (Files ZIP, Export folder) keep their extension when a long name is cut (it was cut at 120 letters, extension and all).
- **Fixed:** pasting a long list of tags with commas into a tag box kept only the first 64 letters of it.
- **Fixed:** with hidden items' names off this device while locked (Settings > Privacy), every start and unlock encrypted all hidden files again (new bytes, so a sync tool uploaded them all again): the names blanked while locked were taken as a change. Hidden files are now written again only when their item really changed.

## 0.52.3 — Custom thumbnails, quick filters, player focus (2026-10-30)

- **Added:** custom thumbnails: any library item (also a file with no preview) can show another picture in the Library and on its file card on a canvas: one uploaded before (their own category, *Thumbnails*, never library items), a picture of the library, a new upload (kept small), or its own again. In the desktop app uploaded ones are files of `.canvast/thumbnails/`. Backups carry them.
- **Added:** hidden custom thumbnails: one uploaded in hidden mode is seen only there (sealed with the hidden items' key in `.hidden/thumbnails/` in the desktop app); hiding an item takes its uploaded thumbnail with it, showing it again makes it normal; `hidden-items.mjs decrypt` writes them to `thumbnails/`.
- **Added:** `Ctrl`+click (`⌘` on a Mac) on a file type or a tag in the Library's sidebar adds it to the filter, or takes it out: several types, several tags, or both (any of the types, and any of the tags).
- **Changed:** the hidden mode chip in the status bar is a little taller, and the word no longer shows in the search box (the chip says it).
- **Fixed:** a click on the viewer player's empty space now puts the focus in the player, so `Left`, `Right` and `Space` are the player's; the player fades away while one of its buttons has the focus, too.
- **Fixed:** the search help's examples ran out of its card.
- **Fixed:** buttons in the Library's details panel with no tooltip (New folder, Export, the bulk actions, a canvas tag to add, Show all canvases).

## 0.52.2 — Hidden mode in the status bar, player keys, GIF player (2026-10-30)

- **Changed:** hidden mode is shown by a compact chip at the start of the Library's status bar (with a pin and *Exit*; on a phone, the eye and *Exit*) instead of a strip across the top.
- **Added:** *Stay in hidden mode when leaving the library* (the chip's pin, and Settings > Privacy): hidden mode then ends only with Exit, the word deleted, locking, or closing the app.
- **Added:** in the desktop app, *Open in default app* for a hidden item (in hidden mode): after asking once per session, a readable copy in the app's own temporary folder (readable by your user only) is opened, and deleted when the hidden items are locked, when the app closes, or at the next start.
- **Changed:** in the viewer, while the focus is in the video, audio or GIF player (also once it has faded), `Left` and `Right` step the file and `Space` plays or pauses it, instead of going to another file or pressing the focused button.
- **Fixed:** a GIF whose frames were never counted (imported before they were, or taken from a workspace folder) had no player in the viewer.

## 0.52.1 — Export folder; hidden thumbnails encrypted (2026-10-30)

- **Added:** *Export folder…* (a library folder's ⋯ menu): its files and its subfolders', as a ZIP or, in the desktop app, as a folder where you choose outside the workspace, keeping its folders or all together; each file written to a folder is read back and checked. In hidden mode it exports the hidden items, readable, after asking.
- **Changed:** `scripts/hidden-items.mjs decrypt` writes the hidden items into their library folders, from each file's own encrypted header (`--flat`: all at the top, as before), with `hidden-items.json` at the top saying where each went; `encrypt` finds that list from a file in a subfolder.
- **Changed:** in the desktop app, a hidden item's thumbnail is stored encrypted with the hidden items' key (in the app's own cache), so hidden mode no longer opens and decodes each whole file again to draw its card or compare its look.

## 0.52.0 — Hidden mode (2026-10-30)

- **Added:** hidden mode of the Library: the opening word (`hidden:`) and the password turn the whole Library into a list of the hidden items only, with every function of the normal view (folders, *Unfiled*, *Favourites*, tags, file types, *Similar images*, search, sorts, layouts, viewer, slideshow, rename, notes and fields, filing, bulk actions). Its folders are the hidden ones and those holding hidden items, with counts of hidden items. A bar across the library says it is on; it ends with *Exit hidden mode*, by deleting the word, by locking, or by leaving the library, and the library is then as it was before, with the hidden items' pictures dropped from memory. Replaces the Hidden list.
- **Added:** *Unhide folder* (a folder's ⋯ menu in hidden mode): the folder, its subfolders and every item in them shown again, also the items in it hidden one by one.
- **Changed:** an item filed into a hidden folder is hidden with it, and a folder made inside a hidden folder or in hidden mode is hidden.
- **Changed:** *Keep the Hidden items open until the tab closes* is now *Remember the Hidden password until the tab closes*: hidden mode always ends when you leave the library, and begins again without the password while the tab remembers it.
- **Changed:** in the desktop app, hiding or showing an item writes only the items it changed, not the whole library.
- **Added:** a stress run of the hidden items (`scripts/stress-hidden.mjs`, the `Stress hidden` workflow on GitHub): 10,000 hidden items with times, CPU and memory, and the app killed at random moments during hiding, showing, moving and locking, each round checked for lost or damaged files.
- **Fixed:** outside hidden mode, the library's item count, total size and search suggestions no longer include hidden items.
- **Fixed:** in the desktop app, a folder hidden while the hidden items were locked is no longer dropped from the folder list when they are opened.
- **Fixed:** in the desktop app, a temporary file left by a write that a crash cut off is removed at the next start.
- **Fixed:** two tests that raced on GitHub (the canvas search's Shift+Enter, the video player's Pause in Firefox).

## 0.51.1 — A million items in the Library (2026-10-30)

- **Changed:** in the desktop app, the Library view of a library of 20,000 items or more lists a page at a time: only the cards near the view are read, and the search, sort and counts are worked out in the app's main process. Measured with a million files on a GitHub runner: the Library shows them all about 10 s after the app opens (before: about a minute, and 1.9 GB of memory; now about 500 MB). *Similar images* is not offered for a library that big.
- **Changed:** in the desktop app, a library of a million files is no longer read whole for an edit, a check or a file added from outside: undo keeps only what an edit changed, which files are missing is looked at for the cards drawn, and an import writes only what is new. A file put into `library/` from outside is listed in about 3 s at a million files (before: about a minute).
- **Fixed:** a Firefox test of *Extract frame* clicked Pause while the player was still fading in.

## 0.51.0 — The desktop library in SQLite (2026-10-30)

- **Changed:** the desktop app keeps the library on each device in a SQLite database (in the app's own data folder) instead of the page's storage. It reads and writes the library's files itself, only the parts that changed. Measured on a GitHub runner: a library of 300,000 files opens in about 24 s the first time on a device (56 s before) and 3 s after (9 s before); one of a million files now opens (about 2 minutes the first time, 16 s after), where before it did not open in 30 minutes. The workspace folder's files are unchanged; the first start moves what this device held of the library into the database.
- **Changed:** in the desktop app, start-up writes only the library items changed on this device since their last write, not the whole library.

## 0.50.60 — Quick check of library files (2026-10-30)

- **Added:** *Check library files (quick)* (command palette, desktop app): looks only at each library file's presence and size, without reading it, and names those gone or of another size than the library knows. It takes seconds on a big library; the full check still finds same-size changes.

## 0.50.59 — Big files and Check library files (2026-10-30)

- **Added:** in the desktop app, a file larger than 256 MiB put into `library/` is taken in where it lies as a card (name, kind, size), from its SHA-256 read in the background; it opens in the system's app. It is never read into the app, so it is left out of backups and ZIP exports, and cannot be hidden.
- **Added:** *Check library files* (command palette, desktop app): reads every library file and names those changed, damaged or gone.

## 0.50.58 — Newer versions, old trash, sync tools (2026-10-30)

- **Added:** in the desktop app, a device whose canvast is older than the one that last wrote the workspace folder says so once, and asks to be updated (`workspace.json` now names the version that wrote it).
- **Added:** *Empty .trash after* in Settings > Storage (desktop app, *Never* by default): 30 days, 90 days or a year after something went into `.trash/`, it is deleted for good when the app starts. Things put in `.trash/` are now dated when they went there.
- **Changed:** the README says which files a sync tool can ignore (`*.tmp-*`, the app's half-written files).

## 0.50.57 — Start-up looks only at what changed (2026-10-30)

- **Changed:** in the desktop app, start-up looks only at the library files that changed since the last time this device looked (the look is kept in the app's own folder), instead of every file; the first open on a device still looks at all. At 100,000 files, the second open lists the library in under 10 s.
- **Fixed:** past 200,000 files in `library/`, start-up and a new folder put there no longer stop looking (the folder is read many files at a time, with no limit).
- **Fixed:** two devices that changed the boards at the same moment could lose a canvas one of them had just added (the other's `workspace.json` came last, without it, and the canvas was taken as deleted). `workspace.json` now lists what was deleted, and only that is deleted on another device; and a device takes the other's boards in before it writes the file.

## 0.50.56 — A big library writes only what changed (2026-10-30)

- **Changed:** in the desktop app, a big library writes only what changed: the library's index is in 256 parts, and a rename, a tag or a deletion rewrites only its item's part (at 100,000 items, a rename's write went from about 7 s to 0.14 s).
- **Changed:** a file changed in `library/` outside the app is looked at alone instead of the whole folder being listed again (at 100,000 items, a file put in from outside is listed in about 4 s instead of 29 s); the app also remembers its files' sizes between looks.
- **Changed:** the first open of a big workspace on a new device takes the library in about 40% less time.
- **Fixed:** past 200,000 files in `library/`, a new file put there from outside while the app ran was never found.
- **Added:** `scripts/bench-library.mjs`, a benchmark of the desktop app on a workspace folder of N library files.

## 0.50.55 — Hide folder; hidden names off the device (2026-10-29)

- **Added:** *Hide folder* in a library folder's menu: the folder, its subfolders and every item in them are hidden, and the folders leave every list. Showing an item again shows its folder again. In the desktop app the folder's name is kept only encrypted, and its real folder leaves `library/`.
- **Added:** *Keep hidden items' names off this device while locked* (Settings > Privacy, desktop app): when the Hidden items are locked, and when the app starts, this device's own copy of their names, tags and notes is cleared; opening them brings it back from the encrypted files.

## 0.50.54 — Hidden items stay encrypted in backups (2026-10-29)

- **Changed:** in the desktop app, a backup that includes hidden items carries them still encrypted, with their key file, instead of readable: nothing of them can be read from the backup. Importing it in the desktop app brings them back once the Hidden items are opened with their password; the browser leaves them out and says so. Backups are now version 7 (older versions of the app ask to be updated to import one).

## 0.50.53 — Hidden files that stand on their own (2026-10-29)

- **Changed:** in the desktop app, each encrypted hidden file holds its own name, library folder, tags, note and fields (encrypted too), and is sealed in 1 MiB chunks, each checked on its own: a file whose entry is lost comes back whole, and a file cut off or changed anywhere is refused. Files encrypted before are encrypted again this way once the Hidden password is given; a change to a hidden item here seals its file again.
- **Changed:** `hidden-items.mjs` reads and writes files that stand on their own, and names a file with no entry from what it holds.

## 0.50.52 — scrypt for the Hidden password (2026-10-29)

- **Changed:** in the desktop app, the Hidden password is stretched with scrypt (128 MiB of memory for each guess) instead of PBKDF2, so guessing it is far more costly. A workspace's vault is upgraded the next time the password is given; no file is encrypted again. `hidden-items.mjs` reads both.
- **Fixed:** `workspace.json` carried a PBKDF2 form of the Hidden password (the browser's gate), which let it be guessed more cheaply than through the vault; the desktop app no longer writes it there.

## 0.50.51 — The hidden items' key, safer (2026-10-29)

- **Changed:** in the desktop app, the hidden items' key is held so that no code in the page can read it out of memory; changing the Hidden password asks for the current one.
- **Added:** a spare of the hidden items' key, `.canvast/keys/hidden.json`: if `hidden.json` is lost or damaged, the same password still opens every hidden file, and the app writes `hidden.json` again. `hidden-items.mjs` uses it too.
- **Added:** hiding five files or more at once shows *Encrypting N of M files*.
- **Fixed:** if the app stopped while encrypting a file, the next start deleted the readable file without checking that the encrypted one opens; it now checks first, and keeps the readable one otherwise.

## 0.50.50 — A damaged canvas file no longer stops the workspace (2026-10-29)

- **Fixed:** in the desktop app, a canvas file that changed but did not read whole (damaged, or a sync tool still writing it) stopped the workspace from opening. It is now skipped: this device's copy of the canvas is shown and kept, the app says so once, and the file is read again when it changes (it is never written over).
- **Changed:** the README's Limitations list what sync tools can still do to a workspace folder.

## 0.50.49 — Library and boards joined after sync clashes (2026-10-29)

- **Fixed:** in the desktop app, when two devices changed the boards or the library at once and the sync tool kept a copy beside the file (`workspace (1).json`, `items-3 (1).json`, `index (1).json`, `library (1).json`), what the other device added (canvases, library items, library folders) was lost from the app. It is now taken from the copy, and the copy moves to where deleted files go.

## 0.50.48 — Canvas copies made by sync tools (2026-10-29)

- **Fixed:** in the desktop app, a canvas file a sync tool kept beside the canvas's own (`heroes (1).cvst`, when two devices saved it at once) was ignored, so the edits in it never showed. That version now becomes a canvas of its own, `<name> (conflict from sync <date>)`, on the same board, and the copy moves to where deleted files go (a copy the same as the canvas's file only moves away).

## 0.50.47 — Hidden items survive sync clashes (2026-10-29)

- **Fixed:** in the desktop app, when a sync tool kept one device's `hidden.json` and put the other's beside it (`hidden (1).json`), the items hidden on the other device were lost from the app (their encrypted files stayed, with no way to open them). The copy is now joined into the hidden items once they are opened, then deleted.
- **Fixed:** an encrypted file in `.hidden/` that no hidden item names comes back as a hidden item named `recovered-<hash>.<ext>`; a sync tool's copy of an encrypted file (`… (1).bin`) is no longer encrypted a second time (a copy of an item's file is deleted).
- **Fixed:** two devices that set a first Hidden password at the same time no longer lose one device's hidden items: the app never writes its index into a `hidden.json` that holds another key, keeps its own beside it, and joins the two when the same password opens both. A first password is refused while encrypted files of another device are there without their `hidden.json`.
- **Fixed:** a hidden index that does not open (another key, or damaged) no longer makes the app take its hidden items as deleted on another device.
- **Changed:** `scripts/hidden-items.mjs decrypt` also reads copies of `hidden.json` and writes encrypted files no entry names as `recovered-<hash>.<ext>`.

## 0.50.46 — Ctrl+click after a Ctrl+drag (2026-10-29)

- **Fixed:** after a Ctrl+drag down and to the right, the list of revealed names stayed where the drag began, under where it ended, so the next Ctrl+click there picked a row of that list instead of the thing on top. A drag no longer counts as heading for the list.

## 0.50.45 — Colour harmonies follow the last colour (2026-10-29)

- **Fixed:** the colour picker's harmony swatches showed the harmonies of an earlier colour when the colour changed twice within one frame (typing a colour right after another); they now follow the last one.

## 0.50.44 — The library index in parts (2026-10-29)

- **Added:** try canvast online at https://emarpiee.github.io/canvast/: the latest release's single file on GitHub Pages, put there by each release (it keeps its own data, apart from a downloaded copy).
- **Changed:** the desktop app keeps the library's names, tags, folders, notes and fields in `.canvast/library/`: an index and sixteen parts, so a change rewrites one small file instead of the whole library, and a sync tool copies only that part. A workspace of an earlier version (with `library.json` only) is read as before and gets the parts with the next save.
- **Changed:** `library.json` is still written as a copy while the library has up to 10,000 items, so an older version of the app keeps working on the workspace; what an older version changes in it is taken.

## 0.50.43 — Delete library files at once (2026-10-29)

- **Added:** *Delete library files at once* in Settings > Storage (desktop app, off by default): a file deleted from the library leaves the folder at once, to where *Deleted files go* sends it, instead of when undo on the open canvas no longer needs it. Undoing then shows the picture as missing until its file is back in `library/`.

## 0.50.42 — Saved searches (2026-10-29)

- **Added:** saved searches in the canvas search and the library search, each with its own list. The save button in the box keeps the search typed (pressed while it is saved; press it again to remove it). With the box empty, the eight used last are listed above the recent ones, with how many more there are; while typing, the saved ones that hold the typed words are offered. Up to 200 per list, kept on this device and carried in a workspace backup with the settings.
- **Changed:** a recent search that is also saved shows only under Saved.

## 0.50.41 — Search keywords (2026-10-29)

- **Added:** library search keywords: `kind:` (picture, video, audio, gif, font, file), `is:` (favourite, used, unused, missing, filed, unfiled, tagged, untagged), `uses>` and `canvases>`, `date:` (a day, month or year, `today`, `yesterday`, `week`, `month`, `year`, and `date>` / `date<`), `on:` (a canvas or board it is placed on), `folder:`, `note:`, `field:key` and `field:key=value`, and `duration>` for videos, sounds and GIFs (`30s`, `2m`, `1:30`).
- **Added:** canvas search keywords: `kind:` (picture, video, gif, audio, text, stroke, shape, sheet), `group:` and `in:` (a group or a sheet by name), `fill:` and `stroke:` (a colour name or a hex colour; a gradient by any of its stops; `colour:` either), and `is:` (locked, masked, offscreen, tagged, named, rotated, grouped).
- **Changed:** the search help card lists the new keywords with an example each, in the library and on the canvas.

## 0.50.40 — Undo brings deleted items back selected; fonts show their letters on the canvas (2026-10-29)

- **Changed:** undoing a delete brings the items back selected, whatever their kind (strokes, shapes, text, pictures, videos, sheets), so they can be moved or deleted again at once.
- **Added:** a font placed on the canvas shows "Aa" in that font on its card, as it does in the library, instead of the plain file card.
- **Changed:** the README no longer lists features left out.
- **Changed:** on GitHub, a failed end-to-end test is also reported as an annotation on its job, so it can be read without the full log.

## 0.50.39 — The version in the title, a tidier repository (2026-10-29)

- **Added:** the version after the name in the browser tab (`canvast 0.50.39`) and in the desktop app's window title (`<workspace> — canvast 0.50.39`).
- **Changed:** the library viewer's player fades after *Hide the player* whether the video or GIF is playing or paused.
- **Removed:** the two Claude Code workflows (they would have run on anyone's `@claude` in this public repository), the nested-frames spike and its scripts, the finished plans in `docs/plans/`, and two reference notes that were out of date (the plan-gaps list and the vector tools audit). Links to them now say they were removed.
- **Changed:** `docs/status.md`'s overview is up to date (nested frames, Phases 2, 5, 8 and 9 done; the desktop app and its packages). The README links the pen and deep-zoom algorithms and the nested-frames reference. The showcase motion piece's GSAP is listed as a development-only tool.
- **Fixed:** the text-to-path test no longer depends on how a machine's system snaps small text to pixels: its exact check is now made zoomed in, where text and path are drawn from the same font outlines.

## 0.50.38 — The viewer's controls button at the top (2026-10-29)

- **Changed:** the library viewer's button that hides and shows the controls (`F`) is at the top, beside the details button, and behaves like it (with the controls hidden it fades until the pointer is near the top). It no longer sits over the bottom of the picture, and the strip kept for it is gone: the picture uses the whole stage, and grows when the controls are hidden.
- **Added:** *Hide the player* in Settings > Media and playback: how long the viewer's video and GIF player stays after the pointer stops while it plays (1.5 s by default, it was 2.5 s).
- **Fixed:** the viewer's player floats over the picture instead of leaving an empty strip under it when the controls are hidden.

## 0.50.37 — Show in file manager (2026-10-29)

- **Added:** *Show in file manager* (desktop app) in the details of one library item and in its right-click menu: the item's folder opens in the system's file manager with its file selected. Hidden items do not have it.
- **Added:** the README has a Contributing and support section: reporting bugs, asking for features, sending pull requests, and supporting the developer.

## 0.50.36 — The viewer's player floats (2026-10-29)

- **Changed:** in the library's viewer, the player of a video or GIF floats over the bottom of the picture instead of taking a strip of its own, so the picture keeps its size. While it plays and the pointer rests, the player fades away; any move, touch or key brings it back, and it stays while paused.
- **Fixed:** with the viewer's controls hidden, the player covered the button that shows them again, so they could not be brought back.
- **Added:** README screenshots of the desktop app on its workspace folder (and the folder's files), the board and canvas menu, a video with its player, the Adjust panel, the Styles panel and the library's list with a font's sample.

## 0.50.35 — Packages on a fresh machine (2026-10-29)

- **Fixed:** packaging the desktop app on a fresh machine (GitHub's) fetches Electron first: Electron no longer fetches its binary when it is installed, so the packages of 0.50.33 and 0.50.34 were not built there.

## 0.50.34 — Packages built on GitHub, tests on GitHub (2026-10-29)

- **Changed:** the desktop packages of a release are built, checked and added on GitHub's machines (x86_64 and aarch64) a few minutes after it is published; a release no longer uploads them from the developer's machine. The release notes list them by format.
- **Added:** the whole end-to-end suite runs on GitHub on every push and pull request, split by test group and browser, and the full suite every Sunday.
- **Added:** the README has notes from the developer.
- **Fixed:** three tests that the first run on GitHub showed to be wrong: two looked for the canvas's view controls by a class the library's bar now shares, and one read a pixel before the next frame was drawn.

## 0.50.33 — Linux packages, a new README, GPL v3 (2026-10-29)

- **Added:** the desktop app is packaged as `.deb`, `.rpm` and `.tar.gz` besides the AppImage, for x86_64 and aarch64 (ARM64, built and start-checked on an ARM machine by a release workflow). Each package is checked before it is released and has its SHA-256 beside it.
- **Added:** `scripts/hidden-items.mjs` decrypts a desktop workspace's hidden items without the app, and encrypts files into them; the README documents the encrypted format.
- **Changed:** the README is reorganized: what users look for first (features at a glance, installation for every package, updating, uninstalling), then the guide, your data, privacy and security, and limitations split into both versions, the browser version and the desktop app; then a developer part (how it works, API and file formats, building from source, testing, releasing).
- **Changed:** canvast is licensed under the GNU General Public License, version 3 or later (it was MIT). The colour picker module keeps its own MIT licence.

## 0.50.32 — AppImage updates (2026-10-29)

- **Added:** the AppImage carries its update address and each release has its `.zsync`, so an AppImage updater (Gear Lever, AppImageUpdate) finds the newest version and downloads only what changed. The app itself still never goes online.
- **Changed:** the README says canvast is Linux-first: the AppImage is its only desktop package, other platforms stay possible later. The README screenshots use the app's default theme colour, Viridian.

## 0.50.31 — Font samples, and no second password after an import (2026-10-29)

- **Added:** a font in the library shows a sample in its own letters: the details show "Aa" and "The quick brown fox jumps over the lazy dog", and the viewer shows the sentence at four sizes with the alphabet and the digits, in place of "No preview for this kind of file". A font the browser cannot read says so.
- **Fixed:** after importing a backup in the desktop app, the app starts again without asking for the workspace password: it was given before the import, in the same window. The next time the app is opened it asks as usual.
- **Added:** the desktop app has a short description in the system's app list ("Endless canvas for drawing and references").
- **Fixed:** the CI smoke tests: the Zen mode test (and two others) looked for the canvas's status bar by a class the library's status bar now shares.

## 0.50.30 — The logo as chosen (2026-10-29)

- **Fixed:** the logo is the one the owner chose: on the Viridian tile, a Paper frame with a window cut from it a little low and to the right, and the orange dot in the window's middle. 0.50.29 had drawn a solid square instead, and 0.50.28 a frame with different proportions. One drawing serves every size, the favicon too; there is no line version. The favicon, the app's own mark, the logo files, the guidelines, the README cover and the social preview are made again from it.

## 0.50.29 — The logo, filled (2026-10-29)

- **Changed:** the logo is the filled mark: a solid canvas half the size of the tile, with the orange dot at its centre (a quarter of the canvas); the frame and window of 0.50.28 are gone. One drawing serves every size, the favicon too, so there is no separate small master any more, and the line version is removed. In one colour (the app's own mark, in the theme's text colour) the dot is cut out. The guidelines, the logo files, the README cover and the social preview are made again.

## 0.50.28 — A new logo (2026-10-29)

- **Changed:** a new logo: a frame, a window cut from its middle and a dot in the window, each half the size of the one around it (the way canvast zooms, by powers of two), in the default theme's colours (a Viridian tile, an orange dot). It is the favicon, the app icon of the desktop build, and the mark on the lock screen, the opening screen and Settings > About. The brand guidelines, the logo files (now with a line version for use beside the app's icons) and the README cover are made again; the cover is drawn as a canvas in the default theme, with the dot on the origin.

## 0.50.27 — A faster big library (2026-10-29)

- **Fixed:** a big library was slow to open, to search and to save. Records of files kept in a folder no longer carry an empty stored file (reading thousands of them was most of the cost; existing ones are converted once, in the background); each save reads the library once, not twice, and keeps a short fingerprint of each item instead of its whole line; a search filters the library sorted once, instead of sorting again on every keystroke. Measured with 20,000 items: opening 6.0 s → 3.0 s, listing 1.8–2.6 s → 0.9 s, a save after one change 6.5 s → 2.1 s.

## 0.50.26 — A file put in .hidden/ asks for the password (2026-10-29)

- **Changed:** in the desktop app, a readable file put in `.hidden/` while the Hidden items are locked makes the app ask for their password at once (it names the file); once given, the file is encrypted within a moment, so the folder shows its `.bin` in its place. A file that could not be taken in is now written in the developer tools' console instead of being skipped silently.

## 0.50.25 — Told each time a file is put in .hidden/ (2026-10-29)

- **Fixed:** in the desktop app, a readable file put in `.hidden/` while the Hidden items were locked was mentioned only once, at start-up, so moving one in later seemed to do nothing. The app now says so each time a file is put there (it can only be encrypted with the password), and encrypts it as soon as the Hidden items are opened.

## 0.50.24 — One search panel (2026-10-29)

- **Changed:** the library's search panel is built from the same parts as the canvas search: the ways to search as tabs (All selected at first), a line saying what to type, and the keys at the bottom; the library's own look-alike styles are gone. Esc now closes it, as it closes the canvas search. The canvas search's All tab is also shown selected when it opens.

## 0.50.23 — Back to top (2026-10-29)

- **Added:** a **Back to top** button (an arrow up to a line) in the library's status bar, in the grid and the list alike; it shows once the library is scrolled a screen down. Home does the same from the keyboard.

## 0.50.22 — Resizable list columns, a remembered thumbnail size (2026-10-29)

- **Added:** in the library's list, a column is resized by dragging its header's right edge (a double-click gives back its usual width); the widths are kept with the layout, as the columns' choice and order are.
- **Fixed:** the grid's thumbnail size was forgotten on a reload: it is now kept with the layout.

## 0.50.21 — Fonts show their letters (2026-10-29)

- **Added:** a font in the library (TTF, OTF, WOFF, WOFF2) shows "Aa" written in that font as its thumbnail, in the theme's text colour, instead of the file tile; read and drawn by the app itself, with no extra package.

## 0.50.20 — A folder for each kind of file (2026-10-29)

- **Changed:** in the desktop app, library files that are in no library folder are sorted into more kind folders of `library/`: `vectors` (svg, eps), `icons` (ico, icns), `art_sources` (psd, kra, xcf, clip, procreate, sai, ai, afphoto, …), `presets` (brushes and swatches), `3d`, `archives`, besides `images`, `video`, `audio`, `fonts`, `documents` and `other`. The extension decides first, so an art file is never filed with the pictures. Files already in the folder move to their new place on the next save.

## 0.50.19 — The player no longer covers the video (2026-10-29)

- **Fixed:** in the library's viewer, the player of a video or GIF covered the bottom of the picture, and the button that hides the controls sat on the player. The picture now fits above the player, and the button sits above both; the viewer itself keeps its size.

## 0.50.18 — The library keeps its filters (2026-10-29)

- **Added:** the library's filters (Show, Sort by, its direction, and the list chosen in the sidebar: a folder, tag, file type…) are kept over a reload and a restart, with the layout. A reset button (a funnel with a cross) beside them, shown only when a filter is not its default, puts them all back at once. The search is not kept: it has its own clear button.

## 0.50.17 — Files put back show at once (2026-10-29)

- **Fixed:** in the desktop app, a library file put back in its own place from outside the app (from a trash, by hand) still showed as missing until the app was restarted: any change made in `library/` outside the app now lists the library again.

## 0.50.16 — A moved workspace keeps its password (2026-10-29)

- **Fixed:** in the desktop app, a workspace with a password opened from a new place (moved or renamed, or on a device that had no copy of it yet) opened without asking for the password: it was read from the app's own copy before the folder was. The passwords in the folder's `workspace.json` are now taken first, before the app asks.
- **Added:** in the desktop app, a readable file put in `.hidden/` from outside the app (a file manager) becomes a hidden item and is encrypted, with nothing readable left; while the Hidden items are locked, the app says so once and encrypts it when they are opened.
- **Changed:** a frame extracted in the library's viewer goes to the library only; *Place extracted frames on the canvas* (Settings > Media and playback) is now off by default.
- **Added:** Enter opens the one selected library item in the viewer.

## 0.50.15 — Put the library's sections in your order (2026-10-28)

- **Added:** the library sidebar's sections (Folders, File types, Tags, Canvas tags) can be put in any order: drag a section by its head onto another (the places it can go are marked like every drop place), or press Alt+Up or Alt+Down on its name. The order is kept (in the desktop app, for each workspace).

## 0.50.14 — One look for lists of boards and drop places (2026-10-28)

- **Changed:** **Place on…** is the board and canvas switcher's list: the same board cards, rows and counts, the open canvas highlighted the same way.
- **Changed:** while items are dragged in the library, every place that takes them shows it with one look: the strip at the top and the sidebar's folders, tags, Unfiled and Favourites, dashed while dragging and filled while the items are over one.

## 0.50.13 — The filmstrip finds the open item (2026-10-28)

- **Fixed:** opening an item far down a big library in the viewer left the filmstrip near its start, so the item was not in it: the strip was centred before it had its whole length. It now takes its length first, then centres the open item.

## 0.50.12 — Many boards, thumbnails ready (2026-10-28)

- **Added:** the board and canvas switcher and **Place on…** have a search field (*Find a board or canvas*) that keeps only the boards and canvases whose names hold what is typed; with more than four boards, each is folded to its name but the one holding the open canvas (a click unfolds it). One behaviour for both lists.
- **Fixed:** in a big library imported at once, cards scrolled into view stayed blank for seconds while their thumbnails were made one by one. Every missing thumbnail is now made in the background after the library is first listed (the cards on screen first), six at a time, and kept: the next scroll, and the next start, show them at once.

## 0.50.11 — Narrow panels never cut (2026-10-28)

- **Fixed:** the library's details panel, made narrow, was wider than itself and cut on both sides (the *Show* buttons of *Used on*, the text). The sidebar's rule that nothing in a panel is wider than the panel, and text shortens with an ellipsis, is now one rule for both panels.

## 0.50.10 — Drag from the library to place (2026-10-28)

- **Added:** dragging items in the library shows them: up to five of their thumbnails stacked and fanned a little, with how many there are.
- **Added:** while items are dragged, a strip across the top of the library says *Drop here to place … on* the open canvas; dropping them there places them on it, and the library stays open.
- **Fixed:** in the library's viewer, the left edge of the details panel was hidden under the picture (since 0.50.9).

## 0.50.9 — Smooth panel edges, one scrollbar style (2026-10-28)

- **Fixed:** dragging a library panel's edge still lagged in a big library: every pixel moved the grid and repainted every thumbnail. While dragging, the panel now grows over the grid (or away from it) and the grid keeps its place, as its own layer; it takes its new place once, when the edge is let go.
- **Fixed:** the library's panels had a double gap around each edge handle; the handle now sits in a single gap.
- **Changed:** every scroll area has the same thin scrollbar in the theme's colours (the library grid had the system's own, with arrows).

## 0.50.8 — The library lists at once (2026-10-28)

- **Fixed:** in the desktop app, listing the library read every file in it from the disk to check it was still there: with a library of 2,500 files on a spinning disk the library stayed empty for about 11 seconds after opening, and again on each refresh. Each file's size is now asked for, all of them in one call, and nothing is read.
- **Changed:** the library's view controls (layout, columns, thumbnail size) are inside its status bar, at the right, instead of floating above it.

## 0.50.7 — A start screen, one word for each thing (2026-10-28)

- **Added:** a start screen while a workspace opens: the logo, *Opening the workspace* and what is being done (reading the workspace and its folder, loading the canvas, checking the library), in front of the whole app until everything is ready, so nothing shows empty or half-loaded. It steps aside for the lock screen. Each step is also said in the developer tools' console with its time (*canvast start: …*), to find what makes a start slow.
- **Fixed:** dragging a library panel's edge no longer lays the cards out while dragging (that moved and reloaded the thumbnails, so it still lagged): only the panel follows the pointer, and the cards are laid out once when the edge is let go.
- **Fixed:** in a big library, scrolling a little and back showed blank, shimmering cards for a moment while their thumbnails loaded again: cards are kept three screens beyond the view (one before), and a thumbnail already loaded is shown at once.
- **Added:** in the desktop app, **Open in default app** (the library's details and right-click menu, and the canvas's Actions bar for a file card) opens the item's file from the workspace folder in the app your system uses for that kind of file: a video or file canvast cannot play or show, or a picture to edit elsewhere. Not offered for hidden items.
- **Changed:** the library's status bar is the canvas's: the same full-width strip along the bottom, the view controls just above it at the right (one set of styles for both).
- **Changed:** the app says the same common word for the same thing everywhere: **selected** (not "picked": the details said "36 selected" while the status bar said "36 picked"), **files** for the library's files (not "originals"), and **info bar** for the line at the bottom left (not "readout"). The colour picker keeps "pick a colour". The README follows.

## 0.50.6 — Smooth panel resizing in the library (2026-10-28)

- **Fixed:** dragging the edge of the library's side panel or details panel crawled in a big library: every pixel laid out every card again. The panel now follows the pointer every frame, and the cards are laid out again a few times a second while dragging and once when the edge is let go.

## 0.50.5 — An import writes its files straight into the workspace folder (2026-10-28)

- **Fixed:** in the desktop app, an import first stored every file of the backup (pictures, fonts, videos and the rest) in the app's own storage and then copied it into the workspace folder; after the app started again, the storage spent minutes clearing those copies on a spinning disk, which slowed the start, the lock screen and closing. The files now go straight into the folder (the app keeps only where each one is), so nothing is left to clear and the disk does about half the work. Hidden items are never written as readable files: they stay in the app until the Hidden items are opened, then are encrypted into `.hidden/` as before.

## 0.50.4 — The lock screen answers at once, one window per workspace (2026-10-28)

- **Fixed:** the workspace lock screen could seem to do nothing on Enter right after a big import: the password was read again from the app's storage, which was still busy with the import's clean-up. It is checked against the password already read, so it answers at once, and **Open** says *Checking…* while it works.
- **Fixed:** in the desktop app, closing the window at the lock screen waited (up to 15 s) for a save that cannot be needed while locked; it now closes at once.
- **Fixed:** in the desktop app, starting the app again while it was still closing (its window gone, the process still finishing its writes) opened a window with *Storage unavailable* and an empty library. A workspace is now open in one process only: a new start waits for the closing one, and asks when it is still open in another window.

## 0.50.3 — Import and export questions you can read at a glance (2026-10-28)

- **Changed:** the dialog before an import reads at a glance: a summary in two columns (From, Exported, Contains, Checked, Goes to), an *Also in this file* list (the workspace and Hidden items passwords, your settings, a library index) with one line each on what happens, and warnings (an incremental backup on its own, missing originals, problems) in a box of their own. Counts are written with thousands separators.
- **Changed:** before a workspace backup, the passwords and privacy question lists what this device has (the workspace password, the Hidden items password, your privacy settings) instead of one long sentence.

## 0.50.2 — Faster import into a workspace folder (2026-10-28)

- **Fixed:** in the desktop app, writing an import's files into the workspace folder waited for the disk to confirm every file, which on a spinning disk took minutes for a big backup. The files are now written in batches of 100 and the disk is asked once per batch; the app keeps its own copy of each file until its batch is confirmed, so stopping half-way still loses nothing. Measured on a spinning disk: about 112 files a second (1,168 files in 10 s).

## 0.50.1 — A new folder is a new workspace, a calmer library wait (2026-10-28)

- **Fixed:** in the desktop app on Linux, watching the workspace folder for outside changes put a watch on every file and read a whole folder again, holding the app's main process, on every file written into it, so a big import slowed the app more the more files it wrote. Each folder is now watched once, and nothing waits on it.
- **Fixed:** in the desktop app, a new workspace folder made where a deleted one was (the same name and place) opened the deleted one's copy kept on this device: its boards, library and passwords. Each folder now has its own id (`.canvast/folder.json`); a new folder is a new, empty workspace, and the deleted one's copy is cleared.
- **Changed:** the thumbnail of a library item still loading shows one soft light passing across the whole view (every waiting thumbnail in the same wave) instead of a stripe on each; still with reduced motion.
- **Changed:** Settings > Storage in the desktop app is tidier: the workspace folder's path as in the Library folder card, one short line on what the folder is, **Switch workspace…** as the app's other buttons, and where deleted files go as an ordinary setting row (with its reset).

## 0.50.0 — Hidden means hidden, an eye on passwords, fields in your order (2026-10-28)

- **Added:** every password field (the lock screen, setting or giving a password) has an eye button at its end that shows what was typed and hides it again; the field keeps the focus.
- **Added:** the fields of a library item's note can be put in any order: drag a row by its grip, or press the Up and Down arrows on the grip. The order is stored with the item.
- **Changed:** the details of a library item say where it is used once: the section is headed with the count (*Used on 3 canvases (4 times)*), each canvas has its own count (*×2*) beside **Show**, and an item used on many canvases lists the first five with **Show all** for the rest.
- **Changed:** one **Delete…** button in the details: an item in use is deleted everywhere after a confirmation that says where (the first three canvases and how many others), so the greyed-out *Delete from library* and its explanation are gone.
- **Changed:** long lists in the library's sidebar (folders, file types, tags, canvas tags) show their first rows and a full-width **Show N more** button (**Show fewer** folds them again, remembered on this device); the list you have open always stays visible.
- **Added:** a **status bar** along the bottom of the library, in the canvas's style (the same parts): how many items are listed, how many are picked and their size, and the size of the whole library. The layout (thumbnails or list), the list's columns and the thumbnail size moved into it from the top bar, which keeps search, filters, sort, Import, Slideshow and Details; the item count no longer hides on narrower windows.
- **Added:** in the desktop app, **Switch workspace…** (the Board › Canvas menu, Settings > Storage, the command palette): the open and recent workspaces, *Open a folder…*, *New workspace…* and *Clear the recent list* (the latest five whose folders are there are listed). File > New workspace… too.
- **Added:** in the desktop app, when the last workspace folder is gone (moved or deleted), the app says so at start-up and offers the recent workspaces, a folder or a new one, instead of opening another one without a word.
- **Added:** an import keeps the app waiting behind one screen from start to end (reading the file, saving it, and in the desktop app writing its files into the workspace folder, with how many are written), so nothing can be changed half-way; in the desktop app the app then starts again on them and says what was imported. Closing the window while many files are still being written asks first; *Close anyway* writes the rest at the next start.
- **Fixed:** in the desktop app, writing an import's files into the workspace folder was slow on a spinning disk (one file at a time, each waiting for the disk twice) and showed nothing on the screen, so a big import looked finished, and stopped, long before it was. Files are now written several at a time and their records kept without waiting for the disk each time (a file already in its place is recognized by its content, so nothing is ever written twice): about 1.7 times faster on a spinning disk.
- **Fixed:** in the desktop app, File > Open workspace folder… started the app again at once, without writing the last edits into the folder.
- **Changed:** a hidden library item's pictures on every canvas show a padlock at once, in the browser and in the desktop app, whether or not the Hidden password was given, until the item is shown again. A hidden video or sound on a canvas does not play.
- **Fixed:** scrolling fast through a big library showed the browser's broken-picture mark on cards whose thumbnails were still loading. A thumbnail's place (cards, list rows, the details picture, the viewer's filmstrip) now shimmers until its picture has loaded, and one that cannot be shown leaves the place plain.
- **Fixed:** in the desktop app, a hidden item's card and details picture could stay blank (until the app was restarted) after the app was reopened, even once the Hidden list was opened or the item shown again: Similar images read the hidden item's picture while it was still locked, and the library kept that failure. Hidden items are no longer read for Similar images, and a picture that could not be read is tried again when the library is read again or the hidden items are opened.

## 0.49.0 — The desktop app: your workspace as a folder of files (2026-10-28)

- **Added:** a **desktop app for Linux** (`canvast-0.49.0-x86_64.AppImage`, attached to the release): the same app, whose workspace is a folder of ordinary files you choose (File > Open workspace folder…), so a sync tool, a backup tool or a file manager can see it. The library's files are under `library/`, named after their names in the library, in folders that are its library folders; the boards and canvases (one `.cvst` file each) and the names, order, tags and folders are in the app's own `.canvast/` folder, out of the way (ADR 0177).
- **Added:** library folders are real folders in the desktop app: filing or renaming an item moves its file, and the library's undo moves it back.
- **Added:** several devices on one folder (through any sync tool): each device keeps its own cameras and open canvas; a canvas another device changed is read in, the open one loaded again; when both changed the same canvas, both versions are kept (`<name> (conflict <date>)`), and a file is never written over another device's newer version.
- **Added:** changes made in a file manager are followed: a library file renamed or moved is found again by its content, a new file dropped into `library/` is imported where it lies, and a deleted file shows as missing.
- **Added:** in the desktop app, **hidden items are encrypted** (AES-GCM, a key wrapped by the Hidden password): hiding asks for a password first, the readable file is deleted, nothing about the item is readable in the folder, a hidden picture on a canvas shows a padlock while locked, and **Lock hidden items** locks them again.
- **Added:** Settings > Storage in the desktop app chooses where deleted files go: `.trash/` in the workspace folder (the default), the system trash, or for good.
- **Added:** moving in from the browser: export a full backup there and import it in the desktop app; its boards, canvases and files are written into the folder.
- **Changed:** the app reaches storage only through one set of interfaces, so the browser build (unchanged, IndexedDB) and the desktop app share all their code; `npm run check:storage` keeps it so.
- **Changed:** releases carry the AppImage and its SHA-256 beside `canvast.html`; the release checks that the AppImage starts before publishing it.

## 0.48.2 — Old painting data removed (2026-10-28)

- **Removed:** the browser storage kept three stores of the removed Painting view (paintings, their layers and tiles) that nothing read. The storage upgrade (schema 12) deletes them and what they hold. Backups made by older versions still import, and say the paintings in them are left out (ADR 0170).

## 0.48.1 — Zooming out is never cut off (2026-10-28)

- **Fixed:** zooming out of a busy canvas could show only the middle of the view, with the edges empty for about half a second, until the exact picture was drawn: the scaled image of the last frame did not reach them. What it does not reach is now drawn exactly in the same frame (ADR 0012).
- **Fixed:** the level one out, which zooming out swaps to with no gap and no pause, is now prepared before the level one in, and both are ready sooner after the view rests (about 425 ms instead of 580 ms in the showcase) because each is looked up once instead of once per slice (ADR 0033).

## 0.48.0 — Notes and fields on library items (2026-10-28)

- **Added:** a **Note** box (plain text) in the details panel of a library item, and under it **Add a field**: rows of a name you choose and a value (a link, an author, a source…), with the library's field names suggested and **×** to remove one. They are stored when left (or on `Enter` in a field), undone with the library's undo, found by the library search, and carried in backups and the library index (an import keeps an item's own note and adds the fields it lacks).

## 0.47.2 — Import a backup of any size (2026-10-28)

- **Fixed:** importing a backup read all its files into memory and kept them there until it was written, so a backup of several gigabytes needed that much free memory. The files are now checked one by one and written a batch at a time (up to 128 MiB), then the canvases, boards and library entries in one transaction, so the import still shows all at once or not at all; files written by an import that did not finish are erased at once, or when the app next opens (ADR 0176). A backup is still one `.canvast` file.
- **Fixed:** the README said Firefox gives a local file about 790 MiB; that is before the browser agrees to keep the data, after which it allows up to half the disk.

## 0.47.1 — A fast library with thousands of items (2026-10-27)

- **Fixed:** the library grew slower the deeper you scrolled: every card stayed in the page with its picture. Only the cards near the view are in the page now (their places worked out in code), and the filmstrip of the viewer does the same; with 20,000 items the library opens in about a second instead of 11 and scrolls at 60 frames a second instead of about 2.
- **Fixed:** typing in the library search stalled on every letter with a large library (15 s for six letters with 20,000 items): the results are redrawn once typing pauses, the list is filtered and sorted once per change, and the sidebar's counts are made once per change of the library.
- **Fixed:** thumbnails missing from storage were all made at once as cards scrolled past (each reads and decodes a whole original); now three at a time, the ones on screen first, and none for a card that scrolled away.
- **Fixed:** tagging, starring, filing or renaming one item read the whole library again, with every placed object; it now reads only the library's organization. With a library folder its files are checked fifty at a time instead of one by one.
- **Fixed:** Ctrl+A, the details of many picked items, stepping through the viewer and keyboard moves in the grid went over the whole library each time.
- **Added:** a GitHub Actions workflow that checks every push to `main` and every pull request: typecheck, unit tests, build, offline, naming, token, picker and pattern checks, the reproducible-build check and a short Chromium end-to-end run; the built file is kept as an artifact of the run.
- **Fixed:** a unit test for old library entries did not know the `hidden` flag added in 0.46.0.

## 0.47.0 — The logo, and OKLCH in the colour picker (2026-10-27)

- **Added:** the canvast logo, a canvas open on its right side and the dot you zoom into: the full-colour logo is the favicon (a version drawn on the 16 px grid); inside the app the one-colour mark, in the theme's text colour (light, dark and the theme colour), stands over the lock screen and beside the name in Settings > About and diagnostics. Its guidelines and files are made by `scripts/brand/`.
- **Changed:** the lock screen is a centred card with the mark and the name over the question, and a full-width field and button; the field of every prompt (a password, a name) is drawn like a field in Settings instead of the browser's plain one.
- **Changed:** the colour picker's third model, OKHCL (this project's own, not a published model), is replaced by **OKLCH**, the standard OKLab polar form that CSS `oklch()` uses: chroma is absolute (0 to 0.4), and what sRGB cannot show is reduced at the same lightness and hue. A saved model of OKHCL becomes OKLCH. The picker's package: a `theme` option and `data-cp-theme` (light, dark, auto), the packaged page has an Auto, Light and Dark switch, its licence travels in the built file, and its README is complete with the limitations.
- **Fixed:** in a dark picker the layout list opened as a white native popup; the picker now sets `color-scheme` with its dark colours.

## 0.46.0 — Hidden library items and passwords (2026-10-27)

- **Added:** *Rename* in the canvas context menu on a picture: it renames the file in the library (with the library's own dialog) and a layer that has a name of its own.
- **Added:** **Hide** an item from the library (details panel, bulk bar, context menu). A hidden item is left out of All, folders, tags, counts, searches, Similar images and the texture-fill and font pickers; pictures already placed on a canvas still show. The Hidden list is not in the sidebar: type its opening word in the library search (`hidden:` by default, changeable in Settings > Privacy).
- **Added:** an optional **password for the Hidden items** and an optional **password for the whole workspace** (asked when the app opens, before anything is read). Both are gates, not encryption: the data is stored as it is, and a forgotten password cannot be recovered. *Keep the Hidden items open until the tab closes* is an option.
- **Added:** an export that would carry hidden items asks whether to include them (the password first) or leave them out; a workspace backup asks whether to include the passwords and privacy settings. The automatic library index never carries hidden items or passwords.
- **Removed:** the Collaboration tab of Settings, for now (there is no collaboration; the tab only said so).
- **Fixed:** the pressed Hide button used the star yellow; it uses the theme accent.
- **Fixed:** the library's Details fold could reopen on the next item after you closed it, when you picked the next item quickly.

## 0.45.0 to 0.45.3 — One context menu, and copying out (2026-10-26)

- **Added:** one context menu for every view (canvas, library, Settings): a right click, the menu key or a long touch opens the commands that fit; the library has *Copy*, *Copy file name* and *Paste* with the system clipboard.
- **Fixed:** *Copy* puts the picture alone on the clipboard (a name beside it was pasted instead by many programs); *Copy file name* puts the name; one writer serves every copy out; `Ctrl`+`C` copies the picture in Firefox too (the picture is made before it is written); the SVG text of a shape is its own command.

## 0.44.0 to 0.44.7 — Reveal, renaming and small polish (2026-10-26)

- **Added:** `Ctrl`+drag from inside a picked thing moves it, whatever covers it; the names beside the pointer are a list to pick from (it stays put while you reach it).
- **Changed:** renaming one library item edits the name without its extension; the Details fold stays as you left it; every text field shows its caret and selection in the accent; interface text is not selectable by accident (fields, code and file facts are); a notice stays as long as its words need.

## 0.43.2 to 0.43.4 — Library details and import (2026-10-26)

- **Changed:** the details panel reads in one flow (one Details block, tags and folder in one card); one Import button with a menu for files or a folder.

## 0.43.1 — Varied fills deep in, without the stall (2026-10-26)

- **Fixed:** zooming into a shape with a varied fill, where its copies are drawn one by one, took seconds a step on a high-density screen (about 6 s at twice the pixels): every tile of the view drew all the copies in view again. They are now drawn once a frame and shared by the tiles (about 0.4 s a step in the same test).

## 0.43.0 — The library: picking, undo, drag to folders and tags (2026-10-25)

- **Changed:** a click on an item no longer opens the closed details panel (which narrowed the grid and moved the item away from under the pointer); the panel is opened and closed with its button or `I`, and stays in place, saying so, with nothing picked. When the grid is laid out again (panel toggled, window or thumbnails resized), the picked item keeps its place on the screen. On a narrow window the details are a sheet that opens on a tap, as before.
- **Undo in the library** (`Ctrl+Z`, `Ctrl+Shift+Z` or `Ctrl+Y`): tags, favourites, folders and names, 50 steps.
- **Drag items onto the sidebar:** a folder, *Unfiled*, a tag or *Favourites*.
- **Fixed:** after `Ctrl+A`, a plain click took that item out of the pick instead of picking it alone (a tap still adds or removes on a touch screen).
- Picked items that a search or filter hides are counted in the panel, with *keep the shown*.
- **Fixed:** after adding a tag the focus went back to the tag field even when you had moved on (so `Ctrl+A` then selected the field's text).
- Placing many items on a canvas shows its progress.
- **Delete everywhere…** for an item (or several) in use: its instances are removed from every canvas, then it is deleted from the library, after a confirmation that says how often and where; Undo on the open canvas brings them back.

## 0.42.0 — Tags and folders for many items at once (2026-10-25)

- **Tags of several picked items:** every tag any of them has, with how many have it; **×** removes it from all of them (before, a tag could not be taken off several at once), **+** adds it to the rest. The tag field suggests the library's tags.
- **Folder of several picked items:** how many of them each folder holds, nothing ticked for a mixed pick (it used to look like none was in a folder), and *New folder for these…*. One item gets the same panel, with *New folder…*.
- **Fixed:** a tag, favourite, folder or deletion for many items wrote each item in a transaction of its own, each waiting for the disk: hundreds of items could take minutes on a real disk. They are now one write. Filing a folder import into folders too.

## 0.41.6 — Resizing a sheet by its handles carries what is on it (2026-10-25)

- **Fixed:** resizing a sheet or a clipping mask by its handles, with it picked alone, left what was on it out of the resize: its pins (right, centre, scale) did nothing, and a pattern on it was neither stretched nor made again (0.41.5 only worked with the pattern picked too). What is on it now follows, as with the ratio and size fields.

## 0.41.5 — A pattern follows its sheet's size (2026-10-25)

- **Fixed:** resizing a sheet that holds a generated pattern left the pattern at its old size in the top-left corner (the rest of the sheet empty, or the pattern cut off), though it was meant to follow. It now stretches with the sheet while you drag, and on release is made again at the new size from its settings and seed, in one undo step (the resize handles, the ratio field and the size on a sheet).

## 0.41.4 — A pattern on a shape uses that shape (2026-10-25)

- **Changed:** making a pattern on a picked shape turned a copy of it into a new mask over it, leaving the shape under it. The shape itself now becomes the clipping mask that holds the pattern: its place, layer, groups and name stay, and its fill and outline come back with *Release*.

## 0.41.3 — Objects fills sharp and steady deep in (2026-10-25)

- **Fixed:** zooming into an Objects fill (varied or plain), a copy shown larger than its tile picture became big blocks of that picture's pixels, then vanished for a few levels, then came back. A copy shown large is now drawn again from its objects, as vectors, only the part in view, so its edges stay sharp and in place at every depth. The maths that places it is done in doubles: a copy a billion times enlarged has offsets near 10^11 px, which the canvas's own transforms did not keep.

## 0.41.2 — Varied fills deep in and far out (2026-10-25)

- **Fixed:** zoomed very far into a varied fill (past where it is drawn as a pattern), the colour shown was the one the plain layout has there, often another copy's (yellow inside a red copy); it is now the colour of the copy that is on top at that point.
- **Fixed:** zoomed out, a varied fill turned into one flat average colour as soon as a single copy was under 2 px; it now stays a pattern while the block of copies is a few px.

## 0.41.1 — Varied fills in SVG (2026-10-25)

- **Fixed:** an SVG of a shape with a varied Objects fill (Export, Save as SVG, Copy as SVG) stretched the source shapes over the whole block of cells, so it showed a few giant shapes. Each copy is now written as vectors, a `<use>` of its object turned, sized, moved and mirrored as on the canvas; with very many copies the block is a picture tile.

## 0.41.0 — Vary each copy of a repeated fill (2026-10-25)

- **Vary each copy** ([ADR 0173](docs/adr/0173-vary-texture-copies.md)): a repeated picture or Objects fill can turn its copies (± an angle, or in steps), size them, move them in their cells, mirror some and leave some cells out; Objects can copy each object on its own, in turn or shuffled, or the whole arrangement. A seed gives the same copies every time, at every zoom and in exports; *New seed* gives others, and *Randomize* now rolls these too. With nothing varied the fill is exactly as before.

## 0.40.1 — Objects fills follow their sources live (2026-10-25)

- **Fixed:** a shape filled with objects showed a change to those objects (moving, turning, resizing, recolouring them) only on release; it now follows at every step of the gesture, and shows them as they will be, not see-through like the selection being dragged.

## 0.40.0 — Gaps with small openings; W A S D by name and in view (2026-10-25)

- **Fill gaps** closes small openings: a place left open by a slit narrower than 4 px on the screen (Settings > Drawing, *Fill gaps: close openings up to*, 0 to 24) is filled up to the slit.
- **Fixed:** shapes that touch only at a corner (snapped hexagons, say) now close in the place between them, so Fill gaps finds it. Where outlines meet at one point, a boolean result's loop goes round the outside of the shapes.
- **W A S D:** six ways to the next item: nearest in view, nearest anywhere, by layer in view or anywhere, by name A to Z in view or anywhere (the names the Layers list shows).
- **Fixed:** *Nearest in view* found nothing when you were zoomed in on an item and its neighbours were off the screen several of its sizes away; it now goes to the nearest item of its size that way, however far, when nothing nearer qualifies.

## 0.39.0 — Fill the gaps between shapes (2026-10-25)

- **Fill gaps** (Path tools menu, command palette, [ADR 0172](docs/adr/0172-fill-gaps.md)): fills every empty place the picked shapes close in, with the Shape tool's fill and no outline, under the shapes round it; a shape sitting in a gap is left out of its fill. One undo step.
- **Fill a gap…**: the gaps show as dashed outlines, the one under the pointer as it would be filled; a click fills it, one undo step each; Enter or Esc ends it.

## 0.38.0 — Snapping to the shapes themselves; shapes start without an outline (2026-10-25)

- **Snapping to the shapes** ([ADR 0171](docs/adr/0171-snap-to-shapes.md)): moving, resizing, turning and dragging a node now also snap to corners and sides, not only to boxes. A corner goes exactly onto another corner or the middle of a side (a ring marks it), onto any side, curves included, and a straight side lies flush along a nearly parallel one (the side is drawn). Turning brings a corner round to another or a side parallel to a nearby one. One rule for every gesture.
- **Changed:** a new shape has a fill and no outline. Lines and open paths still get the ink, or they would not show. The outline is no longer remembered between sessions.
- **Fixed:** the outline width (Outline options and the bar's slider) read the width kept for later even when a shape had no outline; it now reads 0, or *None* on the slider, whose far left is no outline.
- **Fixed:** an open path drawn with a fill and no outline was invisible.

## 0.37.3 — Make vector copy works in place (2026-10-25)

- **Fixed:** *Make vector copy* of an SVG picture put the shapes under the pointer (the Actions bar button) at half the view's size, so they came out smaller and elsewhere. They now take the picture's place exactly: its size, crop, turn, layer, sheet and group.
- **Changed:** the shapes replace the picture on the canvas, in one undo step; the file stays in the library.

## 0.37.2 — No more stutter from the library index on a big workspace (2026-10-25)

- **Fixed:** with a library folder in use, the library index (saved about 20 s after the last change, at most once a minute) froze the canvas for up to about 0.2 s on a big workspace, so the frame rate dropped now and then. Each canvas is now read, written out and checked in small slices with frames drawn in between: on a 60,000-object workspace no step takes longer than a frame, where the longest used to block for 196 ms.
- Backups and other ZIP exports use the same sliced writing and checking.

## 0.37.1 — Big library imports without the lag and flicker (2026-10-25)

- **Fixed:** importing many files into the library no longer keeps every decoded picture in memory, so a big import stays responsive.
- **Fixed:** after a folder import, filing the files into their folders is saved once instead of once per file, so the library is redrawn once and no longer flickers for a while.
- **Fixed:** when the library is redrawn, thumbnails already loaded stay visible instead of blanking and loading again.

## 0.37.0 — The Painting view is removed (2026-10-25)

- **Removed:** the Paint view and everything in it (paintings, pages, layers, the painting tools, brush presets and brush files, reference pictures, OpenRaster) and its brush engine; the build no longer needs Rust ([ADR 0170](docs/adr/0170-painting-view-removed.md)).
- **Removed** too: the Eyedropper tool of the rail (`I`); the colour picker keeps its own screen pick.
- **Kept:** a plain wheel scrolling a bar sideways, a sheet's ratio typed as a px size.
- Paintings already stored stay in the browser's storage, unread. A workspace backup no longer holds paintings or brush presets; importing an older backup that has them imports the rest and says they are left out.

## 0.36.0 — Smudge, Clone stamp, OpenRaster: P4 begins (2026-10-22)

- **Smudge** (`R`, in the Brush flyout): drags the paint under it along, live; strength and finger painting.
- **Clone stamp** (`S`): Alt-click a source, then paint its pixels elsewhere; Aligned keeps the distance.
- **OpenRaster (`.ora`)**: export a page with its layers for other painting programs; import an `.ora` (compressed or not) as a new painting.

## 0.35.2 — A sheet's ratio from a size (2026-10-22)

- The sheet's **Ratio** field shows a size typed in px as its ratio: `2000 x 1920` (or `2000x1920`, `2000x1920px`, `2000 px x 1920 px`) becomes `25 : 24`, `1920 x 1080` becomes `16 : 9` (it was shown as a decimal when the ratio needed more than 20 on its smaller side).

## 0.35.1 — Brushes panel and backups (2026-10-22)

- A right-click (or a long press) on a brush preset opens its actions, in the Thumbnails view too.
- Layer masks are checked to travel in workspace backups.

## 0.35.0 — Reference pictures, crop to the selection: P3 done (2026-10-22)

- **Reference pictures** in the Paint view: library pictures floating over the view to paint from (not part of the page), moved, sized, faded, kept per painting.
- **Crop to the selection** (the Selection menu): the page becomes the selection's box.

## 0.34.4 — Pattern files (2026-10-22)

- **Import `.pat` patterns** in the Brushes panel: each becomes a preset with it as its texture (a group named after the file), and can be chosen as the texture of any brush.

## 0.34.3 — Symmetry (2026-10-22)

- **Symmetry** for the painting tools: left and right, top and bottom, four ways or diagonal, about the page's middle; the mirrors are one stroke with it.

## 0.34.2 — A brush from the selection (2026-10-22)

- **New brush from the selection** (the Selection menu): the selected pixels become a sampled tip, kept as a preset in Saved with its bitmap, and given to the Brush.

## 0.34.1 — Free transform of pixels (2026-10-22)

- **Free transform** in the Paint view: the Select tool on a paint layer (or a mask) lifts its pixels, or the selected ones, into a box to move (by whole pixels), scale, turn, and with Ctrl on a corner distort in perspective; Enter applies, Escape puts back; the selection goes with them.

## 0.34.0 — Selections, fill bucket, gradient, canvas and image size (2026-10-22)

- **Selections** in the Paint view: Rectangle and Ellipse marquee (`M`, `Shift+M`, in the Select button's flyout), the Lasso on a paint layer, the Polygonal lasso (`Shift+L`) and the Magic wand (`W`) in the Lasso's flyout; new, add (Shift), take away (Alt), intersect (Shift+Alt); feather; the Selection menu (select all, deselect, invert, grow, shrink, feather) and `Ctrl+A`, `Ctrl+D`, `Ctrl+Shift+I`. Painting, filling and the gradient stay inside the selection; `Delete` clears it.
- **Fill bucket** (`G`) and **Gradient** (`Shift+G`): fill a region of about one colour; a linear, radial or angle gradient from the paint colour to clear.
- **Canvas size and image size:** a page's new size keeps the pixels (placed by an anchor, the middle at first) or scales the whole picture.
- Mirroring the view is in the View rotation menu only (`M` is the Rectangle marquee now).

## 0.33.2 — Rotate and mirror the view, layer masks (2026-10-22)

- **Layer masks** in the Paint view, on any kind of layer: *Add a mask* in its ⋯ menu; press the mask's picture in the row to paint it (dark paint hides, light paint or the Eraser shows), the name to paint the layer again; turn it off and on, or delete it. Kept in the painting, in undo and in archives.

- **Rotate and mirror the Paint view:** `4` and `6` turn it 15°, `M` mirrors it, `5` resets; the angle button among the view controls opens the same choices. Every tool works on the turned view (the Brush, the Pencil, the Eyedropper and the canvas's tools on vector layers); Fit fits the turned page. Only the view turns, not the pixels.

## 0.33.1 — The Eyedropper (2026-10-22)

- **Eyedropper** (`I`), one tool for the canvas and the Paint view: a click makes the colour under it the pen (or paint) colour, one pixel or the mean of a square up to 101 px. In the Paint view it reads the page as it looks (**All layers**, without the checkerboard) or the picked layer alone (**Layer**); Alt-click with a painting tool makes the same pick.
- The colour button is in the Properties bar for the Eyedropper too.

## 0.33.0 — The Pencil (2026-10-22)

- **Pencil** in the Paint view (`Shift+B`, or the Brush button's flyout on the rail): whole pixels, no smoothing, one pixel wide at first. **Auto erase**: a stroke that starts on the paint colour erases.
- Picking a layer in the Layers panel now takes the canvas's tools to it at once (Select sometimes picked a vector layer's shapes on a paint layer, or nothing on the vector layer).

## 0.32.3 — Paint panels match the app (2026-10-22)

- The **Actions bar** works in the Paint view again (its buttons did not take the pointer over the page).
- **A plain mouse wheel scrolls a bar sideways** when it is wider than the window (the Properties bar, the Actions bar, the dock, the view controls, the text format bar, the Settings tabs), in both views; Shift+wheel still works.
- The Paint view's **Layers** and **Adjustment** panels are the dock's panels, like the canvas's Layers panel (title bar, fold, move, close).
- **Brushes panel:** tips drawn in the theme's ink (some showed green); a **Thumbnails** view (the tips in a grid, with their sizes) beside the list. The Brushes button shows the tool's tip; the picked preset and the open button have a ring, not the accent fill.
- **Brush settings** laid out as the other panels: padding, wider labels, menus for long choices (controls), switches two to a line, a curve only under a controlled jitter.

## 0.32.2 — Brush presets in backups (2026-10-22)

- **Workspace backups carry the brush presets** with their tips (archive format 6); importing adds the presets the library does not have yet.
- The Canvas button (∞) stays beside the painting's name in the Paint view, the way back to the canvas.

## 0.32.1 — Brush mode, pinned sections, response curves, choose a tip (2026-10-22)

- **Brush settings:** the brush's blend **mode**; a **curve** for each controlled jitter (pressure, tilt, wheel, …), with the Curves control of the adjustments; a **pin** per section keeps it when another preset is picked; **Choose a tip** (round or a preset's picture) and **Choose a pattern** for the texture (procedural or a preset's picture).

## 0.32.0 — Brush presets, brush files and Brush settings (2026-10-22)

- **Brushes panel** in the Paint view: brush presets in groups and folders with a picture of each tip; a press gives one to the Brush or Eraser. 36 presets to start with. **Save** the tool's brush as a preset; rename, delete, find by name.
- **Brush files:** import Photoshop `.abr` files (tips and settings) and canvast brush files (`.json`); export a group or all presets as either.
- **Brush settings panel:** the tool's whole brush, section by section (Tip, Shape dynamics, Scattering, Texture, Dual brush, Colour dynamics, Transfer, Pose, Noise, Wet edges, Build-up, Smoothing), with pen pressure, tilt, wheel, rotation, fade and direction as controls.
- Spacing goes up to 1000 %.

## 0.31.0 — One set of bars and tools for the canvas and the Paint view (2026-10-22)

- **The Paint view has the canvas's bars:** the same tool rail, Properties bar, Actions bar, dock and view controls, in the same places. Picked shapes on a vector layer get the canvas's fill, outline, corners, align, boolean operations, masks, groups and export.
- **One rail of tools for both views.** A tool in both views is one tool: Hand, Select, Edit nodes, Pen, Shape and Path, Lasso, Text, and the Eraser, which takes shapes on the canvas and on a vector layer, and paint on a paint layer. The Paint view adds the **Brush**; the canvas keeps Sheet, Note, Import, Screenshot and Search.
- **One keymap for both views.** Tool keys can be changed once for both; a key can mean one thing in each view (`B`: the Brush in the Paint view, Path on the canvas).
- The Brush's options and colour are in the Properties bar (the colour is the Pen's). The painting's name, page size and menu (rename, page size, export, place on the canvas) are beside the view tabs; Layers floats at the right (the dock's Layers button) and the pages at the bottom left.

## 0.30.0 — Vector layers with the canvas's tools (2026-10-22)

- **Vector layers** in the Paint view: one layer holds any number of shapes, paths, pen strokes, texts and pictures (**+** > *Vector layer*, or just draw: with a paint layer picked, the first shape makes a vector layer).
- **The canvas's own tools on them:** Select (`V`), Edit nodes (`N`), Pen (`P`), Shape (`U`, Path among its kinds), Lasso (`L`) and Text (`T`) are the canvas's, with its handles, rotate zone, node editing, text editor, modifier keys, touch gestures and keys (Delete, Ctrl+D, Ctrl+G, Ctrl+[ ], Esc, Enter); sizes are in page pixels. Every change is one step of the painting's undo.
- **Copy, cut and paste** of shapes with a vector tool, as on the canvas (also between the canvas and the Paint view).
- The Paint view's own Move tool is gone (Select does it); the canvas's cursors show on the page.

## 0.29.0 — Shape, text, picture, fill and adjustment layers in the Paint view (2026-10-22)

- **New layer kinds** (the **+** of the Layers panel): a **fill layer** (the page in a colour, gradient or texture), an **adjustment layer** (the canvas's adjustments on everything below it; its numbers can be saved as a style), a **pattern** (any of the pattern generators over the page; *New seed* makes it again) and **a picture** imported from a file.
- **Shape** (`U`: rectangle, ellipse, polygon, star, line, with fill, outline and width), **Text** (`T`), **Move** (`V`, with resize handles) and **Edit nodes** (`N`) tools, each on a layer of its own, measured in page pixels and drawn exactly as on the canvas.
- **Rasterize** (a layer's ⋯ menu) turns any of them into a paint layer of the same look; the Brush says so when the picked layer is not a paint layer.
- **Paste** objects copied on the canvas as a shape layer, a picture as a picture layer.
- Pictures, fonts and textures used by paint layers are kept by the library's clean-up.

## 0.28.0 — The Paint view (2026-10-21)

- **Paint view** (beside Library): paintings of the workspace, each with pages of a real size (px, or in, cm, mm at a DPI; presets for screens, A4 and Letter at 300 DPI), a background (white, transparent or a colour) and raster layers. Its own rules: no endless zoom (a sixteenth of the fitted page to 6400 %), square pixels from 200 %.
- **Brush and Eraser** on a new brush engine (WebAssembly, in a worker): size, hardness, opacity, flow, spacing, pen pressure on size or opacity; `[` `]` size, Alt-click picks a colour, Shift-click a straight line.
- **Layers:** new, delete, rename, move, hide, lock, **clip to the layer below** and **alpha lock**, blend mode and opacity. **Pages:** new, rename, resize, move, delete. Undo and redo of their own.
- **Export** a page as PNG, or **place it on the canvas** (it goes in the library as a picture).
- **Backups** carry the paintings (archive format 5); imported paintings get new ids, and every tile is checked.
- Storage schema 11; the page's security policy allows WebAssembly to be compiled (`'wasm-unsafe-eval'`, not `eval`). Building needs the Rust toolchain with the WebAssembly target.

## 0.27.0 — Adjustments on shapes, shadows, pattern styles (2026-10-21)

- **Adjustments on shapes, pen strokes and texts:** the Adjust panel now works on them, as they look once drawn (fill, outline, gradient and texture together). Colour adjustments go through the SVG filter on the graphics card (no pixel readback); blur is a share of the object's own size, so it does not change with zoom, and keeps a width of at most about 330 px far inside an object.
- **Drop shadow and inner shadow** (opacity, across, down, blur, spread, colour) for pictures, shapes, strokes and texts. A shadow turned on starts soft and a little below. A group's **Reset** button puts back that group of adjustments.
- **Export** of a selection leaves room for a blur or a drop shadow (the picture is no longer cut at the shape's box); SVG export writes the adjustments as a filter with room for them, and importing that SVG brings the adjustments back.
- **Fixed:** a view with a blurred shape is drawn directly, not from tiles (grid seams); zooming out from depth no longer shows a bare border while the exact view builds (a prebuilt set is swapped in).
- **Scrubbing:** the adjustment numbers and the colour picker's opacity and channel numbers can be dragged; with **Shift** a dragged number snaps to round steps worked out from its range (100: 5, 255: 10).
- **Pattern generator:** the seed works in all 39 generators (the regular ones got a *Looseness* setting; 0 stays exact), *New seed* says when it changes nothing, Scales no longer lose their lower rows past 600 shapes (Across up to 12), the actions are icons.
- **Pattern styles** (Styles panel, Patterns tab): save a generator with its settings and seed from the Pattern panel, press a card to put it back and make it on what is picked (on each of several picked shapes), update it from the panel.

## 0.26.4 — A zoom in is just a zoom in (2026-10-21)

- **Fixed:** going to a bookmark that was in view (or nearly: its centre within one view width of where you are, or the other way round) first zoomed out and then in (showcase bookmarks 8 to 12). Now it is one zoom about the point that maps one view to the other, like the wheel, in any direction. This holds at any depth, a million levels included (the numbers are kept in the deeper frame, so nothing grows with the depth).
- **Fixed:** the zoom-out of a flight between far places was about ten levels too deep (the width of the window was left out).
- **Flights over 20,000 levels** now only dive (dip to dark) when the two places are also more than a view apart.

## 0.26.3 — One continuous flight between views (2026-10-21)

- **Fixed:** going to a bookmark in another frame or depth jumped out of one view and into the other. The camera now flies one continuous path (van Wijk and Nuij's "smooth and efficient zooming and panning"): it zooms out through every level until the two places are about a view apart, crosses at constant speed and zooms in to the other, exactly, up to 20,000 levels apart; beyond that it still dives with a dip to dark. Near trips use the same path.

## 0.26.2 — Why a trip cut (2026-10-21)

- **Found:** with Animation on System and the operating system asking for reduced motion, every trip cut. Now the view says so once ("The view jumped because your system asks for reduced motion"), and *Follow the system's reduced motion* (Settings → Navigation) can be turned off to glide anyway. Animation set to None still cuts.
- **Travel time (base)** is its own setting (0.1 to 3 s, 0.5 s at first) and no longer follows *Animation speed*.

## 0.26.1 — Fade at the switch, tour speed (2026-10-21)

- **Fade at the switch** (Settings → Navigation, on): a far trip dips the canvas dark for a moment where it switches from the zoom-out to the zoom-in, so it is not seen as a cut.
- **Tour: travel speed** (Slow / Normal / Fast) for the glides between tour stops.

## 0.26.0 — Camera travel and bookmark keys (2026-10-21)

- **Camera travel** (Settings → Navigation): a far bookmark (another depth or frame, or too far to show the way) no longer cuts; the view zooms out from here and in to there. *Travel to a bookmark*: Fly / Glide near only / Cut. *Travel time*: grows with the distance or fixed, up to *Longest trip*. *Travel easing*: smooth, linear, ease-out.
- **Tour:** *wait at each stop* (0 to 10 s) makes the tour move on by itself once the view has arrived; moving the camera yourself stops it.
- **Bookmarks:** drag a card to reorder (or *Move up* / *Move down* in the ⋯ menu); `Alt+1`…`Alt+9`, `]` and `[` go to a bookmark (Shortcuts); a button and a palette command bookmark the picked things.

## 0.25.11 — Colour names, palettes copy too (2026-10-21)

- **Pasting a colour name** (`red`, `rebeccapurple`) makes it the fill, or a colour style in the Styles panel; a word that is not a colour name changes nothing.
- **Palettes:** a right click or long press on a palette card copies it as CSS variables; on a colour of an opened palette, as hex (it is not applied).

## 0.25.10 — Copy: pictures alone, edited stills, GIF frames (2026-10-21)

- **A copied picture goes alone** (no "N objects" text next to it, which made some apps paste text): one still as a PNG at full size with its crop and adjustments baked in; a GIF or video as the frame it shows.
- **A shape with a picture or objects fill** is copied as a PNG, not as SVG text (the embedded images would be megabytes); an SVG over 1 MB is never put on the clipboard as text.
- A paste in canvast knows its own picture while the window kept the focus and nothing else was copied from the app (a browser may re-encode the picture, so the bytes cannot say).

## 0.25.9 — Ctrl+C reaches other apps (2026-10-21)

- **Copy** puts the shapes' SVG as text and a PNG picture of a copied sheet, picture or shapes on the system clipboard, next to the objects canvast keeps for pasting back. A paste in canvast checks for its own objects first, so a copy comes back as the objects themselves, not as an SVG import or a picture; anything copied elsewhere still imports as before. Cut stays text only.

## 0.25.8 — Picker: copy swatches, # in the hex field (2026-10-21)

- **Colour picker package:** copying the whole hex field puts `#RRGGBB` on the clipboard and pasting `#RRGGBB` drops the `#`; a swatch is copied (not chosen) by a long press, a right click or Ctrl/Cmd+C, with `onCopy`, `onLongPress`, `copyToClipboard` and `flashCopied` exported.
- **App:** the same on a saved gradient in the fill picker (copies its CSS) and, by a long press, on the colour and gradient cards in Styles.

## 0.25.7 — Styles: right-click copy and paste (2026-10-21)

- **Styles panel:** a right click on a colour or gradient card copies it (hex or CSS); *Copy hex* and *Copy as CSS* stay in the More menu (touch, keyboard). CSS pasted with the pointer over the panel, or with nothing picked, is saved as a new colour or gradient style.
- **One place for the CSS text:** `app/css-paint.ts` holds both halves (`parseCssPaint` for paste, `cssOfPaint` for copy), used by the canvas paste and the Styles panel.
- **Fixed:** an angular gradient's Styles card said "Radial".

## 0.25.6 — Paste a colour, copy a gradient as CSS (2026-10-21)

- **Pasting a solid colour** while shapes are picked makes it their fill: `#rgb`, `#rrggbbaa`, `rgb()`, `hsl()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()` and `color()`, with or without `color:`, `background:` or `fill:`. A colour outside sRGB is clipped to it. A colour word alone (`red`) is not taken, as it is more likely text.
- **Styles panel:** a gradient has **Copy as CSS** in its More menu (a colour already had **Copy hex**); the text pastes back onto a fill.

## 0.25.5 — Paste a CSS gradient onto a fill (2026-10-21)

- **Pasting CSS gradient text** (`linear-gradient(...)`, `radial-gradient(...)` or `conic-gradient(...)`, with or without `background:`) while shapes are picked makes it their fill. Angles, `to <side>`, `at` positions and stop positions in percent (degrees for a conic) are read; a repeating gradient, positions in lengths and anything unreadable are left alone (nothing changes). The box is taken as a square, so a linear angle on a wide shape differs slightly from a browser.

## 0.25.4 — A pen stroke picked alone can be recoloured (2026-10-21)

- **Fixed:** with one pen stroke picked there was no colour control (the pen colour button is for new strokes, and the Fill and Outline buttons are for shapes), so its colour could not be changed. Its colour now shows as a chip in the Properties bar, like the colours of a larger selection; it offers a flat colour only (a stroke has no gradient).

## 0.25.3 — What you export is what you see: no colour changes by theme (2026-10-21)

- **Removed the theme mapping of the default ink.** The default pen and outline colour (near-black, `#1f2329`) used to be drawn as a light ink on a dark canvas while the document kept the near-black, so the canvas and an exported SVG or PDF could disagree (v0.25.2 patched the files; this removes the cause). Now nothing is mapped when drawing or exporting: the canvas, picture exports, SVG and PDF all use the stored colours as they are. The default ink is chosen once, when a shape, line, pen stroke or text is made: on a dark canvas it gets the theme's readable ink as a real colour (stored with it), on a light canvas the near-black; a colour you picked is always kept. The chips of the tools show the colour the next object will have. Changing the theme later does not change what is already drawn.
- **Gradients written by other design tools are read better.** A radial gradient whose size is in its own transform (`r="1"` with `gradientTransform="... scale(143.5)"`, how design tools write it) came in with a tiny radius, so the shape was one flat colour; the transform's scale now counts. An angular gradient written as an HTML box with a CSS `conic-gradient(from 90deg, colour 0deg, ...)` inside a clipped group (SVG has no angular gradient, and many SVG viewers show such a box empty) was not read at all ("not an SVG drawing this app can read"); it now becomes the clip's shape with a real, editable angular gradient (centre, start angle with the box's turn, stops; a mirrored box runs the colours the other way round). A diamond gradient (four mirrored rectangles with a linear gradient, cut by the shape) is read as what it is, a clipped group; there is no diamond gradient here.
- **Which gradient are the handles on?** When a shape has a gradient as both its fill and its outline, the handles on the canvas belong to one of them and nothing said which. They now say so: the hint line under the tool options names whose gradient the handles are and of what kind ("Drag the round handles on the shape to move its outline's radial gradient · Press Fill in the bar above to edit its linear gradient instead"), and a handle names itself under the pointer and while it is dragged ("Fill · linear gradient · start", "Outline · angular gradient · start angle 135°"; the angular handle was called "radius" before). A new pick starts with the fill's gradient again (the focus set by pressing Fill or Outline is no longer kept for the next shape).
- **Older drawings:** objects that were made with the default ink keep the near-black, so on a dark canvas they now show as stored (dark). The command **Change the old default ink to the canvas ink** (command palette, on a dark canvas) gives every such colour (outlines, fills, pen strokes, text and its outline) the canvas's ink in one undo step; locked objects are left.
- **SVG now keeps an outline inside or outside its edge** (it was drawn centred): the line is twice as wide, cut to the inside by a clip path or to the outside by a mask, as the canvas does, and the export box now holds the whole outline (an outside outline, and the tips of mitered corners, were cut off at the edge).
- **Audit:** the canvas, a PNG and an SVG of a mixed scene (gradients with transparent stops, dashes and round caps, rounded corners, fill opacity, object opacity, even-odd fill, miter, bevel and round joins, butt caps) were compared and match. What an SVG cannot say is an angular gradient: it is now written as a picture of the gradient (a PNG of up to 384 px a side) inside the SVG, cut to the shape (fill) or to the line (outline), and a warning says so in the Export dialog (when SVG is chosen), in Save to library as SVG and in Copy as SVG. The real gradient also rides on the element (`data-canvast-fill`, `data-canvast-stroke`), so a file saved by canvast can be made editable again: *Make vector copy* of the saved SVG picture, or pasting its text, brings back the shape with its real, editable angular gradient (other programs show the picture). Without a page to draw on (the unit tests) a linear stand-in is written. The PDF of it is made as a picture.

## 0.25.2 — The default outline keeps its look in an SVG or a PDF (2026-10-21)

- **Fix:** the default outline colour (the near-black default ink) is drawn light on a dark canvas, and a picture export (PNG, WebP, JPEG, a screenshot) drew it that way too, but Save as SVG, Copy as SVG, Save to library as SVG and the PDF wrote the stored near-black. So shapes with the default outline looked light on the canvas and dark in the saved SVG. The SVG and the PDF now write the default ink as the canvas draws it (light on a dark canvas, the stored colour on a light one). Only the default ink is mapped; every other colour, and gradient stops, are written as they are, and what is stored in the document does not change.

## 0.25.1 — Exports are cut to the sheet (2026-10-21)

- **Fix:** a pattern (or any shape) that runs past the sheet it is on was exported inconsistently. The picture (PNG, WebP, JPEG) was cut to the sheet but sized from the whole pattern, so a pattern picked by itself came out as a big picture with the visible part small inside and the rest empty; the SVG and the PDF did not cut it at all, so the pattern showed in full, past the frame, and a sheet's SVG was as big as the pattern, not as the sheet. Now every format agrees with the canvas: what is on a sheet that clips (a sheet, or a clipping mask) is cut to it, and the frame of the export is the part that shows (the sheet's, when a pattern fills it and runs past it), whether the sheet or only what is on it is picked, in Export…, *Save as SVG*, *Copy as SVG* and *Save to library as SVG*. In the SVG the sheet's shape is a `<clipPath>` and the shapes on it are inside a group that uses it; in the PDF it is the clip of each shape's drawing; a shape wholly outside its sheet is left out.

## 0.25.0 — Pattern generators; the Pattern fill is now Objects (2026-10-21)

- **Renamed:** the paint chooser's **Pattern** fill (objects of the canvas repeated over a shape) is now **Objects**, in the interface, the code and the docs, so that **Pattern** names the new pattern generator panel. Stored documents are unchanged (the source kind was always `objects`). Older entries below keep the name they had at the time.
- **Each kind of saved thing has its own folder and tags** (Settings > Media and playback; each is a pair of settings, comma-separated tags, empty for none): pictures from Export… go to **Exports** with `#export` (as before); a saved **pattern** (Export… or Save as SVG on a sheet or pick that holds one made by the Pattern panel) goes to **Patterns** with `#pattern`; picked shapes saved as an SVG go to **Shapes** with `#shape` (they were filed nowhere before). Screenshots, extracted frames and edited pictures keep theirs.
- **The generators ship on their own** (not published yet): `src/gen` imports nothing from the app and touches no page, and `npm run build:patterns` writes `dist-patterns/` (a script with the global `CanvastPatterns`, an ES module, TypeScript declarations and a demo page with every generator, its settings, a seed, Randomize and Download SVG). `toSvg(shapes, w, h)` writes a standalone SVG. [src/gen/README.md](src/gen/README.md) has the API, the generator list and how to add one. `npm run check:patterns` (part of `npm test`) keeps the folder self-contained; `tests/e2e/patterns-package.spec.ts` opens the built demo.
- **Pattern panel** ([ADR 0162](docs/adr/0162-pattern-generators.md)): a new panel (the mountain button in the dock, or *Pattern* in the command palette) with 39 generators of vector patterns, each with the settings of its own. Choose one, change the settings, and press *Generate*; from then on every change replaces the result live, and the whole session is one undo step. *Randomize* picks random settings and a new seed, *New seed* keeps the settings and tries another arrangement, and the seed can be typed, so a result can be made again.
- **Where it goes:** on the picked sheet, on a picked closed shape (a copy of the shape becomes a clipping mask that cuts the pattern to its outline; the shape itself is untouched), or on a new sheet in the middle of the view when nothing is picked. The result is a group of ordinary editable vector shapes (several shapes of one colour are one path), with a background shape that the eye button can hide.
- **The generators:** Waves (Ripple, Tides, Dunes, Terraces, Ridges), Blobs (Pebble, Drift, Bubbles, Shards), Soft (Glow, Blend, with gradient fills), Lines (Stripes, Chevrons, Dots, Checks, Rings, Rays, Spiral, Orbits, Confetti, Stars, Grid, Halftone, Strands), Tiles (Tiles, Bricks, Scales, Weave) and Fields (Contours, Cells, Cracks, Facets, Flow, Branches, Maze, Ribbons, Marble); Grain and Aurora are in Soft.
- **A pattern remembers how it was made:** the generator, seed and settings are kept on the first shape of its group (`gen`, saved, copied, duplicated and exported with it). Picking the pattern loads them into the panel, and every change replaces its shapes where they are (same sheet, same group, same place in the stack).
- **Picker with pictures:** the generator list is a grid of small pictures of what each makes, by family.
- **Freeze (snowflake) on every setting:** *Randomize* leaves frozen settings as they are, so a colour scheme can be kept while the shapes change.
- **Tests:** `tests/unit/pattern.test.ts` (every generator: sound shapes, same seed same shapes, random and extreme settings in wide, tall and tiny boxes), `tests/e2e/pattern.spec.ts` (new sheet, live replace, hide background, one undo step; picked sheet; picked shape; Randomize).

## 0.24.5 — A sheet drawn over objects takes them (2026-10-21)

- **Sheet tool:** a sheet drawn over objects now puts the ones wholly inside it on the sheet (above it, so they stay in sight), in the same undo step. It takes objects at its own level only (not ones on another sheet, unless it is drawn on that sheet), with what is in their group or on them; locked and hidden ones are left, and an object it only crosses stays out. A notice says how many it holds.

## 0.24.4 — A group is one thing for Align and Arrange (2026-10-21)

- **Fix:** Align, Distribute and Arrange split a boolean group picked as a whole into its shapes and moved them separately. A group, and a boolean group, picked as a whole is now one unit: it is lined up with what else is picked (its shapes keep their places among themselves), and picked alone there is nothing to line up. To line the shapes of a boolean group up with each other, pick them one by one (in Layers, or enter the group first).
 — The ends of a gradient snap (2026-10-20)

- **Fix:** dragging a gradient's handle on the canvas ignored the Snap toggle. With it on, the handle (the ends of a linear gradient, the centre and radius of a radial one, the angle handle) now lines up its x or y with the edges and middle of anything in view, the shape it paints included, or with a node of a path, within 6 px, and the guide line shows; with it off it moves freely, as before.

## 0.24.2 — A thing picked through Reveal can be moved (2026-10-20)

- **Fix:** after Ctrl+click picked a thing under a filled shape, a drag from its outline drew a selection box instead of moving it, because the press landed on the covering shape, which was not picked. A press within 8 px of the outline of a picked thing now takes that thing, so the drag moves it; a click that does not move still picks the thing on top.

## 0.24.1 — Ctrl+click on a revealed outline picks what the outline belongs to (2026-10-20)

- **Fix (Reveal):** the outlines of things under a filled shape were shown, but Ctrl+click on one picked the filled shape on top, because it also covered the spot. A click within 8 px of an outline now picks the thing that outline belongs to (the nearest one); away from every outline it still picks the top thing, and Ctrl+Alt+click still goes down the stack.

## 0.24.0 — Progress you can see; the library index follows by itself; Settings tidied (2026-10-20)

- **Progress notices** ([ADR 0161](docs/adr/0161-progress-notices.md)): exporting (backup, changes, library index, files ZIP), reading and importing an archive, opening a library, importing files, moving files into or out of the library folder, adding extensions and Start from scratch show a notice with a bar and the stage ("Exporting the backup: reading the library (12 of 30) 40%") that stays until the work ends and then says the result. Before, "Preparing the export…" faded after a few seconds while the work went on.
- **The library index is kept up to date by itself** while a library folder is in use: about 20 seconds after the last change (a commit, an import, a move of files, a setting), at most once a minute, not while another tab is the writer, only when something changed. A checkbox on the card turns it off; *Save index* writes it at once. A failure is said once and tried again after the next change.
- **Settings > Storage:** each action is a row (a short button and what it does beside it) in the Library folder and Backup cards, and the buttons look like the app's others.
- **Settings tabs** have an icon each and are indented under their group; the Reset of every setting is an icon (undo with a dot) instead of the word.

## 0.23.1 — The library index is its own kind of file (2026-10-20)

- The file that carries the canvases beside the library folder's files is now the hidden **`.canvast-index`** (it was `canvast-library.canvast`, which looked like a backup; the old name is not read any more), called the *library index* in the app. It is told apart from a backup by its content: a library index picked through *Import archive* is refused with where to go instead, a backup is refused by *Open library index from the folder*, and the open dialog says "This is a library index: ... without the files". The card says plainly that it is not a backup and not a cache to delete.

## 0.23.0 — Library file for a second device; start from scratch (2026-10-20)

- **Library file:** on the Library folder card, *Save library to the folder* writes `canvast-library.canvast` beside the files (the whole workspace without the files; not a backup) and choosing a folder that holds one offers to open it at once, and *Open library from the folder* adds its canvases and matches every file by its name, so a folder synced to another device opens there with its canvases, names, tags and folders. Manual for now.
- **Start from scratch:** Settings > Storage has *Delete all data…*: a warning that says what goes, offers a backup, the files as a ZIP and the library file first (each ticks off when done), says that the library folder's files are never touched (canvast does not delete files from your disk in bulk), and needs `DELETE` typed. It then deletes canvast's database and its own `localStorage` keys (not other pages') and reloads.

## 0.22.3 — Library folder files keep their extension (2026-10-20)

- Files in the library folder are named `<sha256>.<ext>` (from the file's own name, else its type), so other programs and the file manager can open and preview them. Files made before this keep their bare-hash name and still work; **Add file extensions to N files** on the Library folder card writes them again with one (each proven before the old one goes).
- A file written to the folder that does not read back the same is removed, not left behind.

## 0.22.2 — One Storage page (2026-10-20)

- **Settings > Storage** holds everything about storage in four cards: Space, Library folder, Saving and Backup. The save indicator opens it. The popover it used to open is removed (it repeated the space and backup lines). The library folder card shows how many files are in the folder and in the browser, and turns off *Choose another folder* and *Stop using this folder* while files are in the folder.

## 0.22.1 — Library folder: SVG files show (2026-10-20)

- **Fix:** an SVG kept in the library folder showed as a broken picture: the folder's files have no extension, so the browser gave them no type, and an SVG needs `image/svg+xml`. A file read from the folder now gets the original's type back (also in backups and when moved back). Nothing stored needs repair: the type was always kept.

## 0.22.0 — Library folder (2026-10-20)

- **Library folder** (Chromium, ADR 0159): pick a folder in the storage panel (Settings > Storage since 0.22.2) and new originals are kept there as plain files named by their SHA-256, outside the browser's storage limit. Each file is written, read back and compared before the browser keeps a stub of it. *Move browser files into the folder* and *Move files back into the browser* move what exists; *Reconnect folder* after a restart; files missing from the folder are flagged like missing originals; backups read the folder's files and refuse to leave one out; erasing an original removes its file.
- Schema 10: an index on the stubs. Nothing is converted.

## 0.21.1 — Full storage is reported, not silent (2026-10-20)

- An import that does not fit the browser's storage is refused in plain words (export a backup, delete unused files) and stores nothing half-way; it was the browser's raw error.
- The browser is asked once to keep the data under storage pressure (first import), and a notice appears once when 80% of its quota is used.

## 0.21.0 — Settings for corners, density and theme; panels in one shape; linked styles; Phase 8 groundwork (2026-10-19)

- **Settings (Appearance):** Corners (Round or Sharp, every radius and the handles on the canvas), a third density (Dense), Actions bar (at the bottom or following the selection), and an Adaptive theme colour that takes the hue of the canvas background.
- **Panels** are built by one helper (ADR 0156): optional header, strip, scrolling body and footer. The Adjust panel keeps its layer row and its save row in place, with Reset beside the close button.
- **Linked styles** (ADR 0157): an object painted with a saved colour or gradient (and a picture with a saved adjustment) follows it when it changes; a change by hand unlinks it.
- **Media player** always sits right under its item; the Actions bar steps above the item or under the player.
- **Phones and small screens:** scroll cues (fade and arrow) on every bar that scrolls, the library bar wraps with a thumbnail slider, the Settings tabs scroll, the tool options share the top row on medium screens, panel spacing follows density.
- **Colour picker:** no preset colours (only recent and saved), a real eyedropper icon, a wider ring, and the gradient editor's numbers in one column.
- **Menus** keep one gap from their bar and no longer start a few pixels off while they open.
- **Fills and the colour picker:** an image fill takes its picture from the library first (a panel with search and thumbnails), then from the canvas, then from a file; a picture or pattern fill keeps showing its own colour where it is too deep to be drawn as a pattern (it showed the flat average); the last pattern stays on screen while the next one is being made; Grid, Align and Mode end at the right edge; every number field has the drag-by-name scrub (the texture editor and the export dialog had none); saved gradients, recent and saved colours wrap and scroll instead of widening the picker, with a "Show all" button that opens the Gradients of the Styles panel; the gradient editor has a randomize button, and a stop's colour can be saved.
- **Randomize:** a shuffle button in the gradient editor (any opaque colours, positions, angle, centre, radius) and a Randomize button for pattern and image fills (one undo step). Saved gradients refresh at once after a save, in the picker and in the Adjust panel's gradient map, which also gets Show all and Save colour of this stop. Levels shows one label and one number per row.
- **Save to library:** the Export menu and the command palette save the picked shapes to the library as an SVG picture (the file the Export dialog writes as SVG; the separate "Save as SVG" item is gone), with a View button in the notice.
- **SVG export of a picture fill** is the picture itself (one embedded PNG, cut to the shape by a clip path, repeated for Tile), not its average colour. design tools drop `<pattern>` on import and keep `clip-path`, so it is written like a pattern of objects.
- **Settings:** Corners now sits in the Size and comfort card under Density; the Interface size and Contrast options are removed (the interface keeps one size and the default contrast; Motion stays).
- **Shape handles and boxes:** a path's box is the shape as drawn (a rounded star no longer keeps the empty space of its sharp tips; ADR 0105 changed); the radius handle shows a rounded corner, each corner's own dot too, the ratio handle a small star; the point-count handle shows the arc it slides along, as the radius and ratio handles show their line; the gradient handles are hidden while the nodes or the corners one by one are edited; with the corners opened out, a lasso from empty ground picks several corners and dragging one moves them all (one undo step).
- **Shortcuts (ADR 0158):** every shortcut can be changed in Settings > Shortcuts, to one key or a chord (`F`, `Alt+Q`, `Ctrl+Shift+F`), with several keys for a command; warnings for a key another command has, for one the browser or the system may take, and for one that cannot be used; one button resets them all. Copy, cut, paste, Escape and Enter stay as they are.
- **Focus and fit** is F (again: fit everything), not an Alt tap; Alt is left to its editing jobs. Radius and node editing end by themselves when the shape is let go.
- **Edit nodes:** a "+" cursor where a click adds a node, and a label beside the pointer that names what the keys do over a node, a handle or an edge (the same kind of label the radius, ratio and count handles have).
- **Actions bar:** Apply rotation (beside Reset rotation) makes the turn of a shape its own, the new zero; the selection options (corner-radius lock, snap, axis box) are a bar of their own beside it (one shared parent, so they line up); the screenshot button is in the tool rail above Search; the gallery viewer has the whole page (view tabs and gear hidden) and its slideshow button, icon only, sits between Previous and Next.
- **Initial state menu:** Set, Update and Reset to initial state are one grouped menu on the Actions bar, before Bring to front, with matching map-pin icons (they were three loose buttons with unrelated icons).
- **Initial shape and paint:** a new setting (Drawing, Shapes) makes Set/Update initial shape save the fill and outline too, and Reset puts them back (on by default); the pin buttons are now named Set, Update and Reset to initial state.
- **Fix:** a fill's option menu no longer blinks at every value change.
- **Licence:** canvast is MIT-licensed, copyright 2026 emarpiee: a `LICENSE` file, `package.json`, the README, and the licence text embedded at the top of the built file beside the third-party notices.
- **Fix:** notices stack above the Actions bar when it is at the bottom; one could cover it and take its clicks.
- **Pattern fills:** a pattern of a pattern shows the inner pattern (up to three levels; a cycle or itself shows the average colour) and follows a change of the innermost source; the average colour of a sparse pattern is the colour of its shapes, no longer pale or white; an SVG export of a pattern keeps the shapes as vectors, one copy for each tile, cut to the shape (no `<pattern>`, which some viewers show empty, and no pictures), no longer one flat colour.
- **SVG import:** a `clip-path` becomes a clipping mask holding what it cuts (a pattern exported as SVG and made editable again stays inside its shape).
- **Phase 8 groundwork:** startup marks, a cheaper search, a low-memory tier, an upgrade test for a replaced HTML file, a qualification script.

## 0.20.0 — Texture fills: a picture or a pattern as the fill of a shape (2026-10-19)

- **Image fill**: Fill, Fit, Crop or Tile a picture of the library in a shape, with Scale, free Rotation, Offset, and for a repeat Grid (rows, brick rows or columns), Align and Space; the picture is picked on the canvas or chosen as a file.
- **Pattern fill**: any objects of the canvas repeat over a shape on the same grids; the pattern follows when the objects change (ADR 0154).
- The picture of a fill is kept by the library while a shape uses it, and travels in archives.

## 0.19.2 — Picture, reveal and export gaps (2026-10-19)

- **Pictures**: the outline can be a gradient (with handles on the canvas); a picked picture has the radius dots on the canvas (also turned); a click in a cut corner does not pick it (ADR 0153).
- **Reveal** also shows locked things, hidden things and the parts of a mask, dotted, with the reason in the words; Edit nodes and Lasso reveal too; a screen reader hears the words through the hint line.
- **Export**: PDF of plain shapes is vector (paths, gradients, dashes, transparency), a page that needs a picture stays a picture; WebP carries its resolution (EXIF).

## 0.19.1 — Gaps closed and the bars moved (2026-10-18)

- **Grouped Actions-bar menus** (ADR 0151): Align (+Distribute), Arrange, Shapes (boolean ops), Masks and Path tools are one button each that opens a menu which stays open until Escape or a press outside; kind chips (All, Pictures, Media, Shapes, Strokes, Texts) at the start of the bar for a mixed pick.
- **Touch** (ADR 0151, 0152): a long press on Select lists what is under the finger; a two-finger tap is undo, three is redo; a finger resting while one drags is Shift, two is Alt; live degrees while rotating and a ratio while resizing.
- **Test snapshots**: `npm run test:snap` runs the E2E suite against its own build in `test-builds/`, so `dist/` can be rebuilt meanwhile; `npm run test:status` compares them with the source.
- **Masks** now cut what you can pick (an object is picked only where its mask shape is, or is not when inverted) and **Export as SVG** writes them as `<mask>` (ADR 0144).
- **Outline stroke inside or outside** the edge of a closed shape (ADR 0143), instead of always centred.
- **Vector networks** are cut where two edges cross when they are made (ADR 0146).
- **Screenshot**: it takes the selection, or the whole view when nothing is picked (the Area setting is gone); the notice has a View button that opens the picture in Assets; the button's tooltip says so.
- **Bars**: Undo, Redo, Search and Import are at the foot of the tool rail after a separator; the Settings button is the last button of the bottom-right bar on the canvas (it stays at the top right in the Assets and Settings views); the tool rail has the same gap under the Assets bar as the panels have under the top right bar.
- The dev panel is at most 20 rem wide (it covered the start of drags the tests make).
- **Docked panels**: each side has its own width, so resizing the left stack no longer resizes the right one (older saved layouts give both sides their saved width). In the tool rail, Undo and Redo are now the last two buttons.
- **Dice** (bottom bar, between Previous and Next view; also in the command palette): goes to a random place and zoom level with nothing of the canvas within two windows of it (`interaction/random-view.ts`); Previous view comes back.
- **Scale contents** now also works when a sheet is resized with its handles (it only worked with the Size fields).
- **Sheets deep in a zoom**: objects on a sheet that were filed in another frame than the sheet (near objects can be, once the zoom is deep) were left behind when the sheet was resized; they are now taken along, whatever the pins or Scale contents say (`planSheetScale`).
- **Scrub**: the X, Y, W and H of "On sheet" and the sheet Size fields can be changed by dragging their names, like the other numbers.
- **Sheets, made solid** (ADR 0133): resizing, the On sheet fields, Fit to contents, Put on a sheet and brush masks work when the objects are filed in different frames (deep in a zoom); sheet sizes and places are shown in six significant digits (not 0), and dragging a name changes a value by a screen pixel at a time.
- **Shapes, not sizes** (ADR 0147). A sheet has a **ratio** (type `16:9`, `A4 portrait`, `1.5`, pick a shape, or Turn it on its side; the area is kept) and no size in px. On sheet X, Y, W and H are per cent of the sheet. **Scale contents is kept with each sheet** (saved, undoable, shown for the picked sheet).
- **Export…** (Actions bar, sheet bar, command palette) for a sheet, a picture or shapes: the size comes from the shape. Type a width or a height (the other follows the ratio) in px, in, cm or mm at 72 to 600 ppi, or take a size the shape is made for (A4, Full HD, a story, the picture's own pixels …); PNG, WebP, JPEG or SVG; download, copy or keep in the library.
- **Docs**: [Shapes, sheets and masks](docs/reference/shapes-sheets-masks.md) says what each is, how they relate and when to use which.
- **Clipping masks are one unit**: a click on the output picks the whole mask (drag moves the output; the box is the mask's, not the picture's); a double click goes in to pick what it cuts, Escape comes out.
- **Alt+drag copies a thing even when something lies under it** (a picture on a sheet, a shape over another): Alt on a picked thing starts a drag of a copy; only an Alt click that does not move goes on to the thing underneath.
- **The empty body of a sheet with things on it is ground**: a click clears and a drag draws the selection box, so the sheet is not moved by accident; pick it by its name, its Layers row, a box, or Shift+Enter from what is on it (Enter goes in). **Release the mask** gives the shape back with the fill and outline it had.
- **Reveal**: hold Ctrl and move over the canvas to see the outline of everything under the pointer (the shape, not a box; the top one strong, the ones below dashed, their names beside the pointer); Ctrl+click picks the very thing, deep in a group, a mask or a sheet.
- **Align one thing to what holds it**: a single thing on a sheet (or in a group) is aligned with its sheet by the align buttons.
- **Pictures get rounded corners and an outline, with the shape controls** (ADR 0148): the shape's Radius field (one value or four corners) and its Outline swatch and Outline options (width, inside/centre/outside, corners, dashes); a picture has no fill.
- **Reveal is a module** (ADR 0149): Ctrl+Shift+click adds the very thing under the pointer to what is picked (or takes it away), Ctrl+Alt+click goes down the stack, pointing at a Layers row shows the outline of what it stands for; hidden and locked things are left out.
- **PDF and ZIP page order**: the sheets of a multi-sheet export are numbered in the dialog (all of them, in a scrolling list, each with a small preview drawn when it scrolls into view and kept while you reorder) and can be dragged to a new place, or moved earlier or later with the arrows under each picture. The dialog takes the height of the window and the pictures fill the left half, in a grid that scrolls.
- **Ctrl+click picks exactly the thing** under the pointer, including a sheet alone (without what is on it); moving a sheet always carries what is on it.
- **Export extras**: several picked sheets export together (a ZIP, or one PDF with a page for each at the physical size); a PNG or JPEG carries its resolution (pHYs, JFIF), and PDF is a format of the Export dialog.
- **Paste lands under the pointer** (Ctrl+V, the menu, pasted SVG): the middle of the view only when the pointer is not on the canvas.

## 0.19.0 — Vectors II, masks and vector networks (2026-10-18)

**Vectors** (ADR 0143, 0145, 0146)
- **Outline stroke** makes the line a shape of its own (width, corners, ends, dashes and arrow heads in it); **Taper** (and taper start, taper end, swell in the palette) makes it thin where you want: variable width as a shape. A path with a fill keeps it and gets the outline above.
- **Corner smoothing** (Smooth, in the Properties bar of a rounded shape): the corners start farther out and blend into the line.
- **Angular gradient** (a sweep round a centre) in the paint chooser, with its centre and first edge as handles on the canvas.
- **Edit nodes on several paths**: Shift-click or a lasso from empty ground picks nodes together; dragging one moves all, Delete takes them all away, across paths, one undo step.
- **Divide** cuts overlapping shapes into their regions; the **Shape builder** shows the regions and merges the ones you drag across (Alt deletes them).
- **Vector networks**: join paths where they meet into one network whose edges can meet any number at a vertex, with the enclosed regions filled; a vertex moves with all its edges, Alt joins two ends by an edge, Alt on an edge removes it; Release goes back to a path.

**Masks** (ADR 0144)
- **Clipping mask**: the top shape cuts what else is picked to its outline (any shape; a sheet of any shape).
- **Mask by opacity** or **by brightness** (soft edges stay soft), invert it, pick it to move it, release it; copies follow.
- **Brush mask**: paint a mask with the Pen in white (shows) or black (hides) over a mask that starts shown or hidden; the mask is vector, so it stays sharp at any zoom.

## 0.18.1 — The backlog run (2026-10-18)

**Text** (ADR 0130 to 0132, 0139, 0140)
- **Ranges:** underline (`<u>`), strikethrough (`~~`), a colour, a size (bigger and smaller), a link (safe addresses only; Ctrl+click opens it) and a **font of its own** for the selected words, in the format bar and stored as Markdown with `<span style>`.
- **Look:** a gradient fill and an outline, paragraph space, first-line indent, case (upper, lower, title, small caps), most lines (with "…"), a set height with where the words sit, nested lists (`Tab`), and **text on a path** (a copy of a path's curve; take it off again). Colour styles apply to text and pen strokes.
- **Font engine** (ADR 0132): TrueType, OpenType with **CFF and CFF2**, **WOFF2** (an own Brotli decoder, no network), **variable fonts** (axes in Font options), kerning, OpenType features, the bold and italic files of a family used for bold and italic words, bidirectional text (UAX 9) with Arabic joining, and an input method (IME) that composes in the editor.
- **Note tool** (`M`, ADR 0140): a text on a coloured card (colour, space, rounding), one click to make; the card is part of the text's box and of the editor.

**Vectors** (ADR 0139, 0142)
- Dash **length, gap and start** as numbers; **arrow heads** (solid, open, dot) at the ends of open lines; the **angle below which a sharp corner is cut**; **Simplify** a path (curve fitting); **pen stroke to path**; SVG import follows `<use>` and symbols; **Copy the selection as SVG**.
- Not done: variable-width paths, corner smoothing, an angular gradient, outline stroke, a shape builder, and node selection across paths (Vectors II in `docs/status.md`).

**Pictures and media** (ADR 0136 to 0138)
- Red, green, blue, **levels and curves**, and **stacks of adjustment layers** (add, reorder, hide, remove); the gradient map honours transparency.
- **Crop** and **playback speed** for video and GIF.
- **What a file says about itself** in the details panel (EXIF with the place a photo was taken, colour profile, PNG text, codec); an EXIF orientation is applied.
- **3D models** (STL, OBJ) and **PDFs** get a preview card (the model, shaded; the page count).

**Library, backups and settings** (ADR 0133 to 0135)
- **Incremental backups** that restore as one chain, saved styles in archives, backup in Settings > Storage; **Adobe `.ase` and `.aco`** palettes import and export.
- **Folder import** (the files filed in library folders of the same names) and picture paste from the clipboard.
- Settings: **Performance** (the quality held when adaptive quality is off, memory for pictures) and **About and diagnostics** (what the browser can do, the errors of the session, licences, a report to save).
- Sheets: **size presets** (A4, Letter, screens) and **Scale contents** with the sheet.

**Commands and interface** (ADR 0129, 0141)
- The command palette lists **recents first**, takes **values** (`Rename this canvas`), lists canvases and the shortcuts, and **records macros** that replay. A **right click** on the canvas opens a menu of what fits (Copy, Cut, Paste added as commands). Panel title bars are reachable and fold by **keyboard**. Handles name themselves on hover; on a phone the hint line and the rail fit.
- Muted text and the save readout are darker in the light theme: an **automated contrast audit** (4.5:1) now covers both themes.

**Tests**
- Unit tests for the font engine, Brotli, curve fitting, adapters, metadata, archives and ASE/ACO; E2E for each feature above in Chromium and Firefox (the logic specs in Chromium); the spec's U3, U6, U9, U10 and scenario I (1,000 view switches leave nothing behind) in `scenarios.spec.ts`.

## 0.18.0 — The text tool revamp (2026-10-18)

- **Bars revamped** (ADR 0128): the **Properties bar** (top, one row: what a tool or the selection looks like) and the **Actions bar** (bottom centre, one row, at a fixed place: what you can do to the selection) replace the options bar that wrapped into rows and the floating bar under the picked item. Nothing is in a "⋯" menu any more: align, distribute, grid and its spacing, the four shape operations, initial shape, the selection tool options and every colour of a selection are buttons. When the picked items are of different kinds, chips (Sheet, Text, Shape…) choose which kind's properties the row shows. A row wider than its room scrolls sideways with faded ends (phones too). One separator rule for every bar (no leading line), one meaning for "on" (a filled button), one drop-down look.
- **Command palette from one registry** (ADR 0129): every button, switch and field of the bars that shows now is a command (so "View in the library" is found), the settings are commands too (toggle a switch, pick a choice), and `@kind` narrows the list (`@settings theme`, `@toolbar lock`; `@` lists the kinds). Commands come from providers in `src/commands`, ready for macros.
- **Top left simplified**: the infinity button is the Canvas view; the board and canvas name float beside it, with their arrow, as one control that opens the switcher; Settings is an icon at the end of the right-hand bar.
- **Live numbers and hover labels** (ADR 0128): every numeric field now shows its result on the canvas while it is typed or scrubbed and stores one undo step when it settles (outline width, stroke thickness, sheet size, text size, line and letters, sides, points, ratio, radius, layer opacity); a number scrubs by its field as well as its name; the colours of a selection are a second bar under the Properties bar; handles (radius, ratio, count, gradient ends) name their value on hover.
- **Mentions removed** (ADR 0125): the `@` picker, mention spans, the Layers panel's Mentions and Mentioned in lists, relink, and the database indexes behind them are gone (database version 9 drops them). A separate note item is planned for them.
- **Item names button** (bottom right, and Settings): shown on every item, shown on picked items, or hidden.
- **Names above pictures and file cards** (ADR 0125), like a sheet's: a picture shows its file name, any other item its layer name while it is picked; the same list is drawn and pressed to pick; one shared file-name cache.
- **Text look in the options bar** (ADR 0126): Colour (with transparency, in the shape colour chooser), Size (px at this zoom), Line, Letters, alignment (left, centre, right, justify) and Auto width / Fixed width, for the Text tool, the text being edited and picked texts. A click with the Text tool makes an auto-width text, a dragged box a text of that width.
- **Text styles** (ADR 0126): a Styles kind; save the look of a text and press it to apply it to other texts.
- **Fonts from the library** (ADR 0127): import a TrueType `.ttf` or a `.woff` from the Font menu, set a text in it; the font is a library asset that follows the canvas into archives and is never cleaned up while a text uses it.

## 0.17.0 — Assets, canvas tools and small screens (2026-10-16)

- **Panel dock** (ADR 0123): the floating panels (Layers, Bookmarks, Styles, Tags, and Adjust, now a panel instead of a popover) stack on the left or right of the view in the order they were last used (the last used on top), fold to their title bar when it is pressed, float anywhere when it is dragged, dock again at a side edge, and take any width from 240 to 480 px; the layout is remembered and the same moves are in the command palette. Settings > Panels can minimize the inactive panels (all of them, or all but the latest few). A new panel is one `dock.add` call.

- **Styles grow** (ADR 0122): **gradients** (Save gradient in the fill and outline picker), **colours** and **palettes** (made from the selection, a picture or a colour with a harmony; open one to use or edit its colours: change, name, add, remove, sort, copy as CSS), all applied from the Styles panel (asking fill, outline or both when several shapes are picked); **GIMP `.ggr` gradients and `.gpl` palettes** import (several at once) and export (a ZIP for several); a **gradient map** adjustment for pictures and video.
- **Sheets in real units** (ADR 0121): a picked sheet shows its size in px, in, mm or cm; typing a size changes only the sheet.
- **Crop** looks unlike resizing: the canvas outside the window dims with the cut-away picture faintly showing, brackets instead of squares, a Crop tag, and the floating bars step aside; a dot on the Crop and Adjust buttons says a picture has them. Bookmarks, Styles and Tags moved to a stack on the left.

- **Styles panel** (toolbar, top right): the saved adjustments in a floating panel with a search box and a folding section per kind; select pictures and press one to apply it (one undo step). **/** now opens the command palette (it used to search; Ctrl+F searches). The Adjust panel is wider with no clipped number fields, and sliders no longer lag (a reduced picture is adjusted while dragging).

- **Styles** (ADR 0120): the looks you save, kept in one list made to take more kinds (colour palettes next) and shown in the Styles panel of the canvas (no card in the Assets view). **Save adjustment** in the Adjust panel, with the saved ones as chips to apply; **Save colour** in the colour picker, with a Saved row of swatches.

- **Download** on the selection bar for every file of the canvas (several in one ZIP; an edited still comes with its original, named as edited pictures are), **Reset** beside Adjust, and **every adjustment on video and GIF** (highlights, shadows, tint, sharpen and grain were missing) through an SVG filter (ADR 0119).

- **Crop** a picture (its handles move its window of the source; pull back out to restore) and **adjust** it without changing the original: exposure, contrast, highlights, shadows, temperature, tint, saturation, vibrance, blur, sharpen, grain; copy and paste adjustments, copy or make a new picture as it looks (ADR 0118).

- **Command palette** (Ctrl+K, ADR 0117); **previous and next view** (Alt+Shift+Left and Alt+Shift+Right and two buttons), **gliding** between views, and a **tour of the bookmarks** (ADR 0116).

- **ZIP64** (ADR 0115): archives with more than 65,535 entries or 4 GiB or more are written and read; smaller ones are unchanged.

- **Library filters** by size, ratio, orientation and colour (`width>1000`, `ratio:16x9`, `orientation:portrait`, `colour:red`), and a **Similar images** list that puts look-alikes side by side (ADR 0114).

- **Erase parts of strokes** (ADR 0111, scissors button on the eraser); **play only a range** of audio or video (ADR 0112, in the player's settings); **pen tilt** turns the ink nib and broadens the pencil, and **line height and letter spacing** for text (ADR 0113).

- **Attach and Detach** (ADR 0109): objects follow the object they are attached to when it moves. **Duplicate, move up and down** for canvases and boards, and **move a canvas to another board** (ADR 0110), from the More menu of the navigator.

- Sheets (ADR 0108): a **Sheet tool** (C) draws a fixed area that holds what you draw or move onto it and cuts it at its edge; **Ctrl+Alt+G** puts the picked objects on a new sheet and **Release the sheet** takes it away; the Layers panel shows each sheet with what is on it and a **clip toggle**; the name above a sheet picks it and moves it with its contents. (Real-unit sizes, constraints and auto layout come next.)

- Vectors (ADR 0107): **SVG out and in** (Save as SVG on the selection bar; paste SVG text on the canvas; Make vector copy of an SVG picture), **dashes** (Solid, Dashed, Dotted in Outline options), **node snapping** (a dragged node lines up with other nodes), **drag a number's name** to change it in every number field that has no slider (Outline width, Sides and Points before drawing, gradient stops, centre and radius, colour strips, media steps, rename start), and **only a picked shape moves** (a slide on one that is not picked draws the selection box, as for pictures). The hint says what the pin does.

- Fixes: menus and pickers (colour, outline options, Arrange) stay off the selected shapes; align and distribute work on the shapes of a boolean group, one shape in a group aligns with the group, and items in different spaces no longer refuse to align; Shift-turning a turned group snaps its whole angle (it can get back to 0); the side handles of a turned box are drawn; a boolean group's radius updates live.
- Fixes: the hint is plain floating text on the row of the view controls; a turned shape keeps its side handles and can be stretched along its own sides; W A S D reaches an item that is in view however small the selected one is; **Add to the group** and **Take out of the group** for boolean groups; corner radius rounds every corner of a boolean result (corners are taken from whole edges, not only the segment next to them).
- Initial shape (ADR 0106), for a boolean group too (its shapes, where each is in it, its operation and radius): a pin button on Select and Edit nodes with **Set initial shape**, **Update initial shape** and **Reset to initial shape**. The shape (geometry, points, ratio, radius, turn) is kept on the object, so it survives a closed browser; reset puts the shape back about where its middle is, leaving paint and layer alone. One undo step each.
- Interface around the vector tools (ADR 0104): the hint floats at the bottom of the canvas (not in a bar) and names any toolbar button the pointer is on (Settings > Appearance > Hints and tooltips: all, line only, none); seldom-used Select options are in one menu (its button was invisible: fixed); the options bar's groups are named and its numbers share one font token; dividers in the selection bar; selection colours show six then "+n" and light up their shapes on hover; each handle looks different (radius dot, corner ring, ratio diamond) and a polygon or star has a triangle handle for how many corners, with a label beside what is dragged.
- A rounded shape's box is its sharp box: changing a star's radius, points or ratio no longer shrinks its selection box (rounding cut the tips back, and the box followed).
- Resizing a rounded shape keeps its look: the corner radius scales with it. **Lock corner radius** (a button beside the thickness lock, when a picked shape has corners) keeps the radius its size instead. An outline width of 0 in Outline options is no outline.
- Selection colours (ADR 0104): with several shapes picked, one chip per colour or gradient they use (outline-only ones as a ring); changing a chip changes it everywhere in the selection, as one undo step. The largest corner radius is now where more would change nothing (corners share a segment in proportion to what they ask), so a star can be rounded much further.
- Corner radius, finished (ADR 0105): rounds corners between curves as well as lines, so it works on every shape and on a boolean group's result whatever its operation; **one radius per corner** on any shape (the field takes several values; double-click or hold the big main dot on the shape and each corner gets its own dot, the main one moves to the middle and sets them all); the main dot is larger and ringed; a radius is never kept above what its corner can use, which fixes the dot and field that could not be pulled back after being pushed to the limit. Boolean groups now turn with their shapes (their box stays turned instead of snapping upright after each turn).
- Gradient handles work on a boolean group picked whole (they were shown but could not be dragged; only entering the group let you move them), the hint line says where they are, and with both a gradient fill and a gradient outline the handles belong to the chip opened last.
- Shapes stay editable (ADR 0105): after drawing, a polygon's **Sides**, a star's **Points** and **Ratio** are in the options bar when it is picked, and **Radius** rounds the corners of any picked path that has them: a rectangle (one value or four), polygon, star, any path with sharp corners, and a boolean group (its result, the shapes keep theirs). Stretching keeps the radius; Edit nodes shows the sharp corners and keeps the rounding (one undo each, saved). No typing needed: drag the name of Radius, Sides, Points or Ratio to change it live, drag the dot in a corner for the radius, or a star's inner handle for the ratio. A shape now fills the box it was dragged (polygons and stars used to sit inside it). Moving a node by hand makes it an ordinary path.
- Vector UX first pass and stroke position (ADR 0104, audit in `docs/reference/vector-ux-audit.md`): **Outline options** beside the now-named Fill and Outline chips (width, position **inside, centre or outside** the edge, corners, ends; for the picked shapes or the next one), a hint line under the tool options saying what each vector tool does and what to press next (Shape, Path, Edit nodes, a picked shape, a boolean group, inside one), Enter edits the nodes of a picked shape and finishes node editing, and the pen-size slider is no longer offered on Select when only shapes are picked. Also: corners, ends and position are remembered; a Flatten button on a boolean group; Shape and Path share one rail button.
- Boolean groups (ADR 0103): Combine no longer consumes the shapes. They stay inside a group as real paths (double-click to enter and move, stretch, turn or edit them node by node), and the group's result, derived in the same transaction so undo always matches, is what is drawn. The Combine button on a group changes its operation (current one ticked), **Flatten** (Ctrl+E) makes it one path, **Release shapes** gives the shapes back. Groups nest, copy and paste, and the Layers list shows them with the operation's icon. A selection of a group and a plain shape no longer breaks the selection bar.
- Text converts to a path (ADR 0102): select text and press **Convert text to path** on the selection bar (or Ctrl+E): the letters' own outlines as a compound path, in place, one undo step; the same object, so mentions of it still work.
- Boolean operations (ADR 0101): select two or more shapes and **Combine shapes** on the selection bar gives Union, Intersect, Subtract (the shapes in front taken from the one at the back) and Exclude overlap, as one compound path with the look of the back shape and one undo step. Curves stay curves (the outlines are cut where they cross, exactly, and the pieces chosen by what is on each side of them), shapes of any scale and made at any zoom combine (a hole 10^-10 the size of the shape round it is still a hole).
- Gradients (ADR 0100): Fill and Outline open a paint chooser (None, Colour, Linear, Radial) with a gradient editor (stops on a bar: drag, click to add, Delete; angle, centre, radius; transparency per stop), handles on the canvas to drag a gradient's ends, centre and radius, one undo step each, exact colour at any depth. The editor is part of the colour picker package (`createGradientEditor`, documented there). Closing the chooser now keeps a number typed in a field.
- Vector shapes and paths (ADR 0099): the **Shape** tool (U: rectangle, ellipse, line, polygon, star), the **Path** tool (B: corners, smooth nodes dragged out, close on the first node) and **Edit nodes** (N, or a double-click on a path: move nodes and handles, add a node on a line, corner or smooth, delete). Fills and outlines with transparency (the Fill and Outline chips, live in the colour picker, one undo step), turned, stretched, grouped, duplicated, pasted, erased and saved like any object, exact at any depth (an edge at 2^34 magnification is within a pixel). A new kind of object, `path`, in the same files; no format change. Edges stay exact at any depth (a shape's edge 3000 levels in is where it is, checked by a fuzz against exact comparisons). Gradients, Booleans and SVG come next.

- The colour picker grew into a package with its own documentation (`src/colour-picker/README.md`, `docs/`): four layouts (ring and box, plane and bar, sliders, ring and sliders), optional transparency, text in hex, rgb() or oklch() (typed or pasted), an eyedropper, a WCAG contrast readout, colour harmonies, a `<colour-picker>` element, and a faster painter (4 to 5 times; the ring and bars are CSS gradients). Settings > Colour picker layout and text.
- Colour picker (ADR 0098): one picker for every colour choice, in OKHSL, OKHSV or OKHCL, as sliders or as a hue ring around a box, with hex, a before and after preview, the colours picked lately and a palette. It replaces the four fixed pen swatches (the toolbar now shows the colours you picked lately) and the browser's colour input in Settings (Pen colour, Colour picker model, Colour picker layout). It is a standalone module in `src/colour-picker/` that imports nothing from the app, is themed by `--cp-*` properties and builds on its own (`npm run build:picker`).

- Rename assets (the details panel, the bulk bar, F2), one or many, with a file-manager-style dialog: enumerate, replace text, add text, change the extension, and a preview of every name in full. The rules and the dialog are a reusable module (ADR 0085).
- Counts in the interface read right for one and for many ("1 original is still missing"), and the wording is general ("Select the items with this tag") (ADR 0086).
- The asset details panel is redesigned: a summary, cards, full-width actions, technical details last (ADR 0087).
- The library sidebar is redesigned to match the details panel: a framed panel, the fixed views as a group, each section a card, one row height, quiet counts (ADR 0088).
- Files with no preview show a fixed grey tile (file icon, extension, one general message) instead of a generated thumbnail; renaming no longer remakes anything (ADR 0089).
- The information readout is one inline status bar along the very bottom of the window, full width, most important first, with the view controls floating just above it at the right (ADR 0090).
- The library list: Type and Size are a column each; Width, Height and Canvases can be added; every header sorts, and a second click reverses it (ADR 0091).
- Settings match the library and the details: framed tabs and panel, the shared button and field look, and the same columns on every tab, Shortcuts included (ADR 0092).
- Animation: duration and curve tokens, menus/panels/dialogs/views ease in, buttons change colour smoothly, and Settings > Performance has Animation (System, Full, Subtle, None) and Animation speed (ADR 0093). The old Motion row moved there.
- Settings: the tabs are in groups (Working, Media, Interface, App) and a search finds any setting across all of them, with a count on each tab (ADR 0094). "Running smoothly" is no longer shown in the readout; only "A little slow" or "Slow" appear.
- The library and details panels resize by their edges on a wide screen (ADR 0095); the library bar keeps every control on a narrow window (the size slider included) by wrapping; the board pill shows the canvas name only.

- **View in the library** (was "Show"): the selection bar puts the names of the selected originals in the library search, so everything else is filtered out and these are listed, still picked (ADR 0077).
- A narrow library panel cuts nothing at its edge: long names and tags shorten with an ellipsis and keep their count, with the full name in the tooltip.
- The Technical readout spreads its segments over the whole width in one row (they wrap on a narrow window).

- Phones: the floating rows (tabs, dock, tool options, side panels) are placed from measured heights, so every gap between them is the same and the panels no longer touch the tool rail (ADR 0097).
- Settings > Develop shows the version (it was blank: the version was set after Settings was built). `docs/reference/plan-gaps.md` is re-checked against the whole plan, item by item.
- Layers (ADR 0096): the bars and panels floating on the edges are above everything on the canvas, selected, moving or placed (a GIF's picture no longer covers the status bar and the view controls); layer tokens `--z-item`, `--z-item-bar`, `--z-item-pop`, `--z-edge`. The selection bar finds a place clear of a player's bar, above or below it.

- Tags follow Obsidian's rules: letters, numbers, _ - and / (nested), no spaces, not all digits; whatever is typed is formatted to fit (with a notice), `#project` finds `project/design` too, renaming a parent renames its children, and tags stored in an older form are formatted once at start-up (ADR 0084).
- File types: the count no longer disappears while a chip is pointed at.

- Search suggestions: chips under both search boxes complete the word being typed (file types after a dot, tags after a hash, operators after a word; Tab takes the first); the placeholders no longer repeat the tabs (ADR 0083).
- Canvas tags say which canvas they are on (the picture's details and the sidebar tooltip). The board pill is shorter (board 6 em, canvas 10 em).

- Smart folders are removed. The Assets sidebar has **File types** instead: a chip per extension in the library with its count (press one to show those files). A word starting with a dot searches by file type (`.png`, `.png OR .glb`) in the library and canvas searches (ADR 0082).

- Screenshot button and Settings > Screenshot: WebP (or PNG, JPEG) saved to the library's Screenshots folder, named board-canvas-date-time, with options for the pattern, a transparent background, the interface, the area, tags, folder, name template and the clipboard (ADR 0080).
- The extension chip on library cards shows only while a card is pointed at, focused or picked, at the top right. An SVG shows its real picture again (a stored thumbnail made by the previous build is dropped once). Opening the Assets view no longer puts the focus in the search box; only Ctrl+Shift+F does.

- The workspace can be renamed: the pencil beside "Whole workspace" in the board menu.

- The top bar starts with the board pill (∞ Board › Canvas ▾), which is also the Canvas view's tab, then Assets and Settings; long names are cut with an ellipsis (ADR 0079).

- Any file can be imported (ADR 0078): what the browser cannot show (a 3D model, a document, an unreadable picture) is kept as a card with its extension chip, name and kind, placed on the canvas like a picture, with Download original and (PDF, text) Open in a new tab in the library and the selection bar.
- The plain ZIP "by file type" makes a folder per extension (item.obj in obj).

- Closing the canvas search with a press on the canvas no longer clears the items just selected there (ADR 0071).

- Show in the library: a selection-bar button takes the selected pictures to the Assets view, picked, with the search and filters cleared (ADR 0077).

- Icon audit: buttons with different functions no longer share an icon (Rename, Import and Export, Fit everything, New folder, Slideshow, Copy Markdown, Extract frame, board, list layout, and more); registry in docs/reference/icons.md and a rule in CLAUDE.md.

- Developer tools: a bell button shows sample notices (Shift: four) of every kind (info, success, warning, error, progress).

- Notices redesigned to match the app's panels: a compact card, a small tinted icon badge, the same text size, a round close button (no more tinted gradient and thick side bar).

- A dedicated Tags panel (dock button beside Layers): tags of the selection, suggestions, every tag on the canvas with counts, select by tag, rename and delete; the Layers panel no longer has tags (ADR 0076).

- Zen mode: a leaf button beside Home (or Z) fades the floating bars and panels out; each shows while the pointer is over it (ADR 0075).

- The Arrange menu has Space between items (None, Tight, Normal, Wide, Wider) for grids; choosing one right after a grid lays it out again (ADR 0074).

- A selection being moved, turned or stretched is drawn see-through (up to 200 objects; ADR 0073).

- Stepping between items uses W A S D instead of Ctrl+Arrow; the four keys are rebindable in Settings > Shortcuts (ADR 0072).

- The library search matches the canvas search: help, clear button, All/Name/Tag ways, recent searches; smart folders save the way (ADR 0071).
- Fix: the workspace menu's ⋯ menu opened far from its button (a blurred panel changed where fixed positions start).

- The canvas search stays open until Escape or a press outside, keeps its text and way until you clear it, has checkboxes (the checked results are the selection) and remembers recent searches that found something, with remove and clear (ADR 0071).

- In-canvas tags can be renamed or deleted on every canvas, from a Layers tag chip or the Assets sidebar's Canvas tags (ADR 0070).
- Fix: a `#` typed first in the canvas search stays in the box (`#tag` is a search word); only `/` and `@` switch the way.

- The canvas search opens on All (names, groups, tags and bookmarks together, with AND, OR, XOR, NOT); `/ # @` narrow it; a ? button explains the syntax.

- Search takes AND, OR, XOR, NOT, `-`, brackets and "phrases" in the library, smart folders and the canvas search (ADR 0069).

- Shared ⋯ More menu for bookmarks, navigator and sidebar; Layers Rename/Hide/Lock moved to the selection settings with elbow guide lines (ADR 0068).
- Design tokens for all CSS colour, text, spacing and radius, enforced by `npm run check:tokens` (ADR 0068).
- Fix: Ctrl+Shift+F could miss when the canvas search had just closed.

Built after v0.16.0 from owner feedback (ADRs 0052 to 0064). Tested spec by spec; the full suite has not been re-run since v0.16.0 ([record](docs/testing/ui-polish-0.17.md)).

- **Fixed:** resize snapping with **Shift** (proportions kept) now snaps the edge the proportional size produces, not the pointer position; the pointer can be far past the line while the edge lands on it.
- **Fixed:** resize snaps by the dragged **edge** (not the cursor), so grabbing a handle off-centre still lines the edge up exactly. The second **Alt** tap (and Fit everything) no longer zooms out to an empty canvas: it fits the selected items plus the legible items of the same depth that are near them, not every item that happens to be a legible size however far away.
- **Reset rotation and Reset proportions:** two buttons in the selection bar (shown only when they apply): take the turn off the selection, each item about its own middle, and give a stretched picture its own shape back (same width and middle). One undo step each.
- **One HTML file (ADR 0067):** the separate debug build is gone; Settings > Develop > Developer tools turns the developer panel, diagnostics and test hook on (after a reload), or end the address with #debug.
- **Layers panel selection:** Ctrl or Cmd toggles a row, Shift takes the range from the last row clicked, Ctrl+Shift adds a range; names are cut in the middle so `frame_0003.png` and `frame_0004.png` can be told apart.
- **Alt cycle:** after selecting another item, Alt focuses that item (the cycle to "everything" continues only for the same selection); the "everything" fit now takes as much as stays legible (nearest first, nothing under 4 px, the selection at least 14 px) instead of a fixed distance.
- **Side panels (ADR 0066):** the Layers and Bookmarks panels stack without squeezing each other or covering the bottom controls; the Layers list scrolls, has a name filter (with many layers) and **Show 500 more rows**, quiet eye and lock icons, and its selection settings only appear with a selection.
- **Bookmarks panel redesigned (ADR 0065):** cards with picture, name and saved time; **Rename** and **Update** (points the bookmark at the current view and makes its picture again) beside Delete; one-row header; large touch buttons on small screens.
- **Viewer media (ADR 0064):** video, audio and animated GIFs open with the on-canvas player's engines and control bar (position, step, play, repeat, volume; the same step and volume settings) instead of the browser's own controls. The viewer's player has **Extract frame to the open canvas**, a video pans and zooms like a picture, and hiding the controls (F) hides the player too; a click in the viewer brings the player back alone.
- **Resize with side handles (ADR 0063):** handles on the middle of each side too; pictures resize freely (Shift keeps the proportions), **Alt** resizes about the middle, **Ctrl** turns snapping off, and the dragged edge **snaps** to other items with guide lines. Strokes and text keep their proportions.
- **Alt+drag** the selection drags a copy. **Alt** tapped alone brings the selection into view; tapped again it fits everything visible at this zoom. Two new buttons beside zoom out and in: **Fit the selection** and **Fit everything**.
- **Navigation "nearest in view" fixed:** an item now counts only if it is near the selected one (a gap of at most 3 of its sizes), of a similar size (within 6 times), legible, and ahead within about 56 degrees of the arrow's line; far or very differently sized items are not neighbours. "Nearest anywhere" also keeps to the arrow's direction.
- **Assets:** choosing the chosen tag, folder or smart folder again lets go of it. The **list** has more columns (Type, Size, Folder, Favourite), columns can be dragged by their headers to reorder, and the list scrolls sideways instead of clipping. In the viewer **F** hides and shows the controls (was B; **1** is 100%).
- **Shortcuts:** **Ctrl+F** searches the canvas (the library in the Assets view); **Ctrl+Shift+F** goes to the Assets view and its search. Both are in the shortcut list.
- **Small and medium screens:** on 641 to 1180 px the tool options get their own row under the tabs and the dock instead of being squeezed between them; on phones the options are one row that scrolls sideways. In the viewer the picture is centred (equal room on every side) and the zoom control sits in the bar instead of over the picture. On small screens the details panel has a grip to resize it (drag, arrow keys, double-click to reset; remembered).
- **Viewer edges:** click the invisible left or right side of the viewer to go to the previous or next asset; the width is Settings > Media and playback > Viewer edges (0 turns it off; off while zoomed in). The file name no longer floats over the picture (it is in the details; a note still shows for a missing original or a file with no preview).
- **Assets view on phones (ADR 0061):** the gallery is two columns, the details open as a bottom sheet, and the viewer takes the whole screen under the tabs with its controls wrapped in two rows.
- **In-canvas tags (ADR 0062):** tag items on the canvas (Layers panel or the selection bar's Tag button); searchable with `#`. The Assets view lists **Canvas tags** across the workspace in the left panel (separate from library Tags), the properties of an asset offer the in-canvas tags used on its instances to add to the asset, and placing pictures that have tags asks whether to carry them as in-canvas tags.
- **Navigation:** Settings > Navigation now has **On arriving at an item**: *Focus on the item* (zoom so it fills the window, the default) or *Keep the zoom level* (only move the view). It replaces the "Zoom to the item" switch; the Alt key always focuses.
- **Phone layout (ADR 0061):** on screens 640 px wide or less the view tabs and workspace menu, the dock and the tool options stack in three rows instead of overlapping; the tools sit below them and the Layers and Bookmarks panels beside the tools.
- **Search the canvas (ADR 0060):** `/` by file or layer name, `#` by tag, `@` by bookmark (or the search button in the dock); Enter goes there, Shift+Enter selects every match.
- **Arrange moved to the selection bar:** the Arrange and align button (grid, align, distribute) is now in the action bar beside the selection (with two or more items selected) instead of the options bar.
- **Viewer follows the theme** (light ground and bars in a light theme, dark in a dark one). Pictures with see-through pixels (PNG, WebP, GIF, SVG) sit on a **chequered ground** in the viewer, the filmstrip, the details picture and the gallery cards, so they read as transparent.
- **Fixed:** the canvas showed a "Select (V)" tooltip wherever the pointer rested (the tool tooltips were set on the canvas, which also carries the current tool).
- **Layers panel (ADR 0059):** **Sort** by name (A to Z, Z to A; a group by its name, then what is inside it; only the stacking order changes), indentation guide lines for nested groups, count chips on groups, a path tooltip, expand or collapse all, and groups open for what you select.
- **Place on…:** every Place button has an arrow: another existing canvas, a new canvas in a board, or a new board.
- **Workspace menu redesigned** (boards as cards, canvases under a guide line, "+ New board" apart from "+ New canvas"); **tags are chips** on cards and in the sidebar; a single click no longer shows every card's checkbox.
- **Navigation (ADR 0058):** **Ctrl+Arrow** steps the selection to the next item and frames it; Settings > Navigation chooses **Nearest in view** (skips items too small or too large to see at this zoom), **Nearest anywhere** (by position at any depth) or **By layer** (top-most first), and whether to zoom to the item. **Alt** (pressed and released alone) brings the selection into view. Both are in the shortcut list.
- **Assets sidebar redesigned (ADR 0057):** icon rows for All assets, Favourites and Unfiled; Folders, Smart folders and Tags are sections that fold (remembered); the row buttons are replaced by one **More** menu per row (Rename, Delete, New subfolder) that floats over the page; tags are wrapping chips; a **+** icon adds a folder or saves a search; on a small screen the sidebar is a strip ("Library: All assets") that opens on demand and folds after a choice. Fixed: Escape with a menu open cleared the selection instead of closing the menu.
- **Export and import (ADR 0057):** the workspace menu now has the whole workspace: Export a backup (.canvast), **Export all files as ZIP** and **Import a file**. Boards, canvases and picked assets also have **Export files as ZIP**. The ZIP holds the original files under their own names, grouped **by kind** (Images, Videos, Audio, PDFs, Text, Other) or **by your folders** (files with no folder go in the folder of their kind).
- **Assets:** an asset is in **one folder** at a time (radio buttons; Move all for a selection); **tags can be renamed and deleted** for the whole library (saved searches follow a rename); picking an item always shows its properties, even if the panel button had hidden them.
- **Fixed:** the mention picker listed images as "Image 1920×1080"; it now shows the file name (as the Layers panel does).
- **Fixed:** the text box showed the near-black default ink on the dark canvas (unreadable while editing); it now follows the theme like the drawn text. The plain Grid and Dots patterns no longer draw the red axis line and the origin square (they belong to the multi-scale grid). A picked card in the gallery had no visible ring (it was painted under the picture); the ring is now above it.
- **Assets (ADR 0054 follow-up):** a click only picks a card and shows its details; the viewer opens from a double-click or from the picture in the details (any file kind). The arrow keys, Home, End (Shift extends) and Ctrl+A work in the gallery and the list, and Down from the search box steps into the items. List columns can be hidden, reordered and reset (kept on this device; "Added" is new). The viewer has a real zoom: wheel or pinch at the pointer, drag to pan, double-click for Fit/100%, keys + - 0 1 f and a zoom control. With the controls hidden the viewer is immersive (tabs fade until the pointer nears the top; Pause beside the handle during a slideshow).
- **Fixed:** in Settings > Shortcuts, "press a letter" could stay stuck (Escape and closing did nothing when the focus had left the button); it now ends on Escape, a click elsewhere, another tab or closing, and takes the letter wherever the focus is.
- **Canvas pattern (ADR 0056):** a button beside the information button cycles Grid (default), Dots, Multi-scale grid and None.
- **Workspace menu:** boards and canvases with plain-word counts and a More button per row (Rename, Export to a file, Delete).
- **Assets:** a List layout; every sort can be reversed and says which order it is; one click opens the viewer; Esc clears the selection; compact density is the default; the slideshow time is a setting; the Arrange menu and the player's scrubber were fixed.
- **Fixed:** dragging a picture out of the library and dropping it in the window imported its thumbnail as a new asset; a picked card's checkbox could be hidden; a quick Esc after opening the viewer left the wrong asset shown.
- **Assets view (ADR 0054):** decluttered and merged: a justified gallery with details on hover, a properties panel that puts actions first, and one viewer (large preview, details beside it, previous/next, filmstrip and controls below; details and controls hideable). The viewer stays open when you come back from placing an asset. **Pick several** with Ctrl, Shift, Ctrl+A or a checkbox on every card (always shown on touch screens), and act on all of them (favourite, place in a grid, tag, folder, export, delete). **Slideshow** from the library, a selection or the viewer, with a timer bar, 2 to 20 seconds, Space to pause, video and audio played to their end.
- **Compact density** (Settings > Appearance): one switch tightens every control and the spacing.
- **Information readout (ADR 0055):** the "frame rate" button now cycles Simple (the default: zoom as a magnification and "Saved" in words), More (adds position, objects and how smoothly it runs), Technical (the numbers it showed before) and Hidden (a save problem still appears as a notice). Also in Settings > Appearance.
- **Notices (ADR 0053):** messages appear as a visible stack at the bottom centre over every view, with an icon and colour by kind, a progress bar for importing and indexing, a dismiss button, and a live region; importing is announced at once, for one file too. Errors stay longer.
- **One spec for the floating elements (ADR 0053):** the rail, dock, options bar, view tabs, workspace menu, HUD controls, selection bar and the Layers and Bookmarks panels share one height, radius, border, shadow and spacing; panels start below whichever of them is lowest.
- **Visual system (ADR 0052):** every interface colour is oklch; **Settings > Appearance > Theme colour** changes the hue of the whole interface and **Colourfulness** its saturation, with brightness and contrast unchanged. Default black ink is drawn light on the dark canvas (it was invisible). Tools moved to a left rail, history, panels and import to a top-right dock, and the top bar shows only the active tool's options; the bar's copies of Group, order, Hide, Lock and Delete are in the selection bar only.

## 0.16.0 — Phase 7: professional UX (2026-10-16)

Phase 7. Full suite: unit 176/176, E2E 428 passed, 6 skipped, 0 failed, 39 min 43 s ([testing/full-run-phase-7.md](docs/testing/full-run-phase-7.md)).

- **Collaboration tab (Settings)** states that collaboration is off; the arrow keys stay on the view tab list when a view opens.

- **Selection action bar (ADR 0051):** next to the selection: duplicate, group, ungroup, front, back, lock, hide, delete. The resize cursor no longer sticks when the pointer leaves the canvas onto a bar or panel.

- **Accessibility and appearance (ADR 0050):** an automated audit of accessible names, landmarks and focus outlines in every view; the view tabs come first in tab order; the tools no longer slide under the view tabs in a narrow window; Settings > Appearance has interface size (90 to 150 %), high contrast and reduced motion.

- **Shortcuts (ADR 0049):** Settings > Shortcuts lists every shortcut; the six tool keys can be changed (one letter, taken letters are refused) and the tool tooltips follow; `?` opens the list.

- **Settings view (ADR 0048):** a third top-level view with tabs (Drawing and selection, Media and playback, Performance, Appearance, Storage, Privacy); each row shows its scope and has a Reset, and changes reach the toolbars and the drawing at once. New **theme** setting: system, light or dark.
- **Zoom preview no longer shows bare background (Firefox):** while zooming in a slow-to-draw scene, the prebuilt neighbour tile set that takes over is now only used if it covers the whole view (the deeper one was scaled down and left a strip of grid at the edge), and preview tiles are drawn on whole pixels so no hairline seams show between them. This was the intermittent "curvy stroke" hole failure.

## 0.15.0 — Phase 6: media (2026-10-16)

Phase 6. Full suite: 411 passed, 6 skipped, 1 failed (an intermittent Firefox deep-zoom hole check that also fails before this phase), [testing/full-run-phase-6.md](docs/testing/full-run-phase-6.md).

- **Extract Frame** tries again a few times when the picture is not ready yet instead of doing nothing; renaming a layer works in Firefox after the rows redraw; unit tests wait up to 30 s.
- **Gaps closed (ADR 0047):** blend modes (11, from the Layers panel); layer and group names (double-click a row); relinking a missing mention to another item; audio keeps playing after it leaves the view; the mention picker names images by file name.

- **Paused video reopens on the frame it was paused on (Firefox):** the player loads in the page, transparent, so the sought frame is presented, and a pause seeks to the clock's time. Pictures of a video are taken by drawing the element, `createImageBitmap`, `VideoFrame`, then an MP4 frame decoded with WebCodecs; a flat picture is never stored; a card says why it is a card (ADR 0046). Known limit: Firefox on Android with H.265 phone videos still shows the card.
- **Playing pauses while you move, scale or turn the instance and plays on when you let go; paused pictures are now taken by drawing the element (as Extract Frame does); the card text fits its card.**
- **Player:** a video whose picture the browser cannot decode (it loads length and sound only) now shows the card and "Can't play in this browser" instead of a black box; seeks wait for a presented picture of the right time, and a stale one is reported in the console.
- **Videos this browser cannot decode** (H.265 in Chrome on Linux, say) are still imported as a card of their real proportions; the player offers Save original file to open it in your system player (ADR 0045). The paused-picture fix now also redraws tiles that already showed the file decode.
- **Paused picture matches the player (second attempt):** the picture a player showed when it paused or sought is kept as the canvas picture, and the decoder works in the page and waits for a presented frame; an undecodable video says why (codec) instead of a bare error.
- **Paused picture matches the player:** the saved position is now where the picture is, not the element's clock (Firefox can report a spurious end after a seek near the end, which saved the end).
- **Playback continues when you deselect:** a playing video, audio or GIF keeps playing until it ends, you pause it, or it leaves the view (up to 4 at once) (ADR 0044).
- **Fixes from testing:** the Layers panel shows file names (not "Image W×H"); the player has a real 0 to 100 volume slider and a roomier layout (scrubber on its own row); the Assets slide view plays videos and audio; the video overlay no longer lags while its instance is moved, scaled or turned.
- **Extract Frame** from a video or GIF: the shown frame becomes a PNG original and a plain image beside it; a gear in the player sets the video, audio and GIF steps (ADR 0043).
- **Animated GIFs** play and step by frame with their own decoder (disposal, transparency, interlacing, per-frame delays); the paused frame is saved and drawn (ADR 0042).
- **Audio:** import an audio file; it is placed as its waveform with the same player (1 s steps) (ADR 0041).
- **Videos:** import a video file; it is placed paused, drawn as its picture at the paused time, and the selected video has an on-canvas player (play, pause, step 3 s back or forward, scrubber, repeat, mute). The paused position is saved when you pause, step or seek, never while playing (ADR 0041).

## 0.14.0 — Phase 5: creative editing (2026-10-15)

- **Backlinks:** the Layers panel lists the texts that mention the selected object and what a selected text mentions (reveal across the board's canvases; missing targets are flagged); the `@` picker also offers texts and images of the board's other canvases. Storage schema 7 adds the mention and kind indexes (ADR 0040).
- **Mentions in text:** type `@` in a text to pick an object of the canvas; stored as `[[item:<id>|label]]` (stable id, atomic in the editor and the layout). Fixed: a heading ending in ` #` lost it on reading (ADR 0039).
- **Opacity slider** in the Layers panel sets the opacity of the selection, one undo step per release (ADR 0024).
- **Copy, cut, paste and duplicate** the selection with Ctrl/Cmd+C, X, V and D: pasted centred in the view at the size it had on screen when copied (at any depth, exactly), as one undo step; Ctrl+D duplicates in place a little offset without touching the clipboard; it works across canvases and tabs of the same browser profile (ADR 0038).
- **Esc returns to the Select tool** from any other tool (after cancelling a stroke or gesture in progress).
- **Four pens:** fine (as before), pencil (three soft, wandering translucent passes), ink (a broad nib: thick across, thin along, thickened by pressure or a slow stroke) and marker (wide, translucent). A pencil or ink stroke is a group of ordinary strokes, one undo step; the pen is remembered (ADR 0037).
- **Arrange, align and distribute:** a menu on the Select toolbar arranges the selection in a grid (by name A to Z or Z to A, by date added, by size, by type or in stacking order), aligns it (left, centre, right, top, middle, bottom) and distributes it (three or more); groups move as one unit, every item moves by an exact translation, and each command is one undo step (ADR 0036).

## 0.13.0 — Phase 4: assets and storage (2026-10-15)

Full suite: 380 passed, 6 skipped, 0 failed in 36 min 24 s ([record](docs/testing/full-run-phase-4.md)).

- **Smart folders:** save the Assets search (words, `#tags` and the usage filter) under a name; the sidebar shows how many assets match it now, and clicking it applies the search (ADR 0035).
- **Asset thumbnails are kept, and a slide view opens the original.** A small WebP thumbnail is made for every new import in the background (and for older assets the first time they are shown) and read afterwards, so the original is never decoded to draw a card; a card whose original was lost keeps its picture, marked "Original missing"; clicking the preview in the details opens the original full window with arrow keys to step and Esc to close (ADR 0034).
- **Zooming into a dense scene no longer hitches at the preview bound.** While the view rests, the tile sets one zoom level in and out are built in idle time, so crossing the bound swaps to a ready set instead of rendering a whole exact frame (about 70 ms at 10,000 visible objects); the 2x preview bound is unchanged (ADR 0033).

## 0.12.0 — Phase 3: performance infrastructure (2026-10-15)

Full suite: 380 passed, 6 skipped, 0 failed in 36 min 36 s ([record](docs/testing/full-run-phase-3.md)); tier benchmark in [docs/testing/phase-3-bench.md](docs/testing/phase-3-bench.md). Known failure against the ADR 0028 targets: one 70 ms frame when a zoom in a dense scene crosses the preview bound (ADR 0012).

- **Fixes:** Shift-rotating to a 15 degree step no longer snaps back to the starting angle (a step is not a whole number of angle units, and the document refused it); corner handles show a resize cursor along the diagonal they point along; a change the document refuses no longer leaves a preview on screen.
- **The selection box is always drawn** (also in the axis-aligned mode), and the cursor turns into a rotate arrow where a press would turn the selection.
- **Selection:** each selected item is outlined by its own turned rectangle and a group box turns with items that share a rotation (a button switches to the axis-aligned box); a selection can be turned from just outside a corner as well as from the handle (which stays in view); a marquee or lasso takes what it touches, except a shape drawn entirely inside an image; undo, redo and the tool keys work after using a slider (ADR 0031).
- **Frame rate counter:** a button in the navigation controls shows a continuous FPS readout with the frame gap and the draw time (ADR 0030), and under it the draw-time percentiles (p50, p95, p99), the object count, decoded-image memory against its budget and the decode queue.
- **Batch import lays images out in a grid** (columns from the number of files so the grid is about square, scaled to fit the view, in the order given) as one undo step, with an "Importing x of n" message; big images drawn small use reduced copies decoded at 512 px, so hundreds of HD images no longer cost gigabytes (ADR 0030).
- **Importing a file that is already in the library says so:** no second copy is stored, a notice names it, and it is still placed on the canvas (a file deleted from the library comes back, with its own message).
- **Big documents open without freezing.** Past 20,000 objects the index is built in 8 ms slices while the page keeps drawing and taking input, with an "Indexing" message (ADR 0029).
- **Adaptive quality.** When frames run slow (95th percentile over 24 ms for two windows of 60 frames) the canvas is drawn at a lower resolution and zoom previews start sooner; it comes back by itself when frames are comfortable. The setting `quality.auto` turns it off (ADR 0028).
- **Decoded images have a budget.** Decoded pixels of placed images are a cache of at most 384 MiB: the ones no frame has asked for lately are released when over it and decoded again when drawn, so memory no longer grows with every image ever shown (ADR 0027).

## 0.11.0 — Phase 2: rotation, snapping, groups, hide and lock, object eraser, recovery (2026-10-14)

- **Rotate strokes, images and text** with a handle above the selection (Shift snaps to 15 degree steps). Rotation is a stored angle, so turning and turning back is exact, and it works at any depth and zoom. Several objects turn about their common centre. One undo step. A turned image resizes uniformly, and a turned text is edited turned (ADR 0018).
- **Snapping:** moving a selection snaps its edges and centres to other objects within 6 px, exactly aligned at any depth, with a dashed guide line; a magnet button turns it off (ADR 0019).
- **Groups and stacking:** Ctrl+G groups the selected objects (nestable), Ctrl+Shift+G ungroups one level; clicking a member selects the group, double-click goes inside it, Escape comes back out. Bring to front (Ctrl+]) and Send to back (Ctrl+[). A group is membership only, so it moves, turns and scales exactly like a multi-selection (ADR 0020).
- **Hide and lock:** Hide takes the selection out of drawing, picking and the index until Show all hidden; Lock keeps it drawn but unpickable until Unlock all. Both undo and are saved with the objects (ADR 0021).
- **Object eraser** (key E): swipe across objects to remove them; a fast flick cannot skip a thin object, locked objects are never taken, groups go whole (or member by member with a toggle), and the whole swipe is one undo step. Originals stay in the library (ADR 0022).
- **Drawing-surface recovery:** if the browser resets the 2D surface, canvast keeps the document and camera, drops its cached rasters and redraws (ADR 0023). Each canvas already kept its own camera.
- **Toolbar:** tools and actions on the first row, the current tool's options on a second row, so a long set of options no longer runs under the Canvas and Assets switcher.
- **Layers panel:** a floating, hideable panel (Layers button) listing objects front to back with groups, an eye and a lock on every row, click to select and drag to reorder (ADR 0024).
- **Bookmarks:** a floating, hideable Bookmarks panel saves the current place and zoom of a canvas (with a small picture), goes back to it exactly at any depth, renames and deletes. Saved with the canvas and carried in archives (storage schema 5, ADR 0025).
- **Archives are version 3** (strokes may carry a rotation); earlier builds refuse them instead of dropping it.

## 0.10.0 — Phase 1 slice 9: settings scopes (2026-10-14)

- **Settings (ADR 0017).** Pen colour and size, stabilizer, pen size follows zoom, the select option and the lasso filter now come back after a reload, as do the last view. Settings are declared once with a scope, a validated default and an effect; damaged stored values fall back to the default. Workspace and board scopes are declared; their storage comes with their first setting.

## 0.9.0 — Nested frames (2026-10-14)

Nested frames redesign (ADR 0014, 0015, 0016).

- **Endless depth, constant cost.** The camera and objects live in nested
  frames, so pan, zoom and drawing cost the same at 2^10 and 2^10^12, and
  a jump can be 10^15 levels. Work a trillion levels down saves, reloads
  and travels in an archive (storage schema 4, archive version 2; version 1
  archives and old saved canvases open unchanged).
- **Deep zoom keeps what you zoomed into.** Zoomed far inside a stroke, a
  letter or an image the view keeps its colour (image pixels included, also
  on a pixel corner) at any depth. An outline edge that stays in the view
  past 100,000 levels is drawn as a dimmed approximate fill (ADR 0016).
- **Pen options.** Size slider (0.5–128 px) with the three presets;
  thickness lock (new strokes keep the same width on the canvas at any zoom;
  on the Select tool it keeps a stroke's line width when you resize);
  stabilizer with a strength slider; pen size follows zoom while drawing.
- **Size slider on Select:** sets the thickness of the selected strokes
  (on release, one undo step).
- **Select option:** ignore the object that fills the view, so it cannot be
  picked or deleted by accident.
- **Tests:** a depth suite (frame time from 2^10 to 2^10^12, 10^12 jumps under
  100 ms, rebase continuity under 10^-6 px, work at 2^10^12, memory after
  dives). The E2E suites are cheaper: logic specs run in `chromium` only,
  loops are smaller, and one full-only run does 2,000 wheel notches.
- **Debug (#debug) panel:** jumps of ±10, 100, 1000, 10^6, 10^9, 10^12
  levels, a Clear button for the canvas (undoable), and auto-zoom keeps
  running while you draw (stops with its button, the wheel or Escape).

## 0.8.0 — Phase 1 slice 8: text objects (2026-10-13)

- **Text on the canvas.** Text tool (`T`): click and type. Double-click a
  text with the Select tool to edit it.
  - Bold, italic, three heading sizes, bulleted and numbered lists, from
    the format bar or `Ctrl/⌘+B`, `Ctrl/⌘+I`.
  - Edited in place: what you type is laid out like the final text.
  - Pasted text arrives as plain text.
- **Stored as Markdown.** Each text is a Markdown entry, not editor HTML.
  **Copy Markdown** in the format bar, or in the toolbar for selected text.
- **No zoom limit for text.** Up to 2,000 px per letter the browser draws
  it; beyond that canvast draws the font's real outlines, exactly, at any
  depth. Tested 4,000 levels beyond where the text was written: edges stay
  sharp and exact, letters stay solid. Characters the bundled font lacks
  (CJK, emoji) use a system font and pixelate at extreme depth.
- **Fix: working extremely deep no longer freezes the computer.** At
  2^10,000,000, every frame took about 1.8 s (since Phase 0A): placing the
  origin's landmarks on screen built 10-million-bit numbers. Now about
  15 ms per frame; drawing a stroke there takes 0.2 s instead of 24 s.
- **Bundled font:** Inter Regular (SIL Open Font License 1.1), embedded in
  the single file, which grows by about 460 KB (to ~649 KB).

## 0.7.0 — Phase 1 slice 7: zoom preview for dense scenes (2026-10-13)

- **Smooth zooming over dense scenes.** While you zoom, a scene with many
  objects shows the last exact picture scaled (by at most 2×), then snaps
  to the exact picture 150 ms after you stop, or as you pass each zoom
  level.
- Dense 10K scene: about 5 ms per frame while zooming, down from 87–125 ms.
- **Exactness is unchanged where it matters.** Scenes with few objects,
  including deep-zoom work, are drawn exactly on every frame, and an edit
  is never hidden behind a preview.
- **Bench:** a `zoomin` trajectory (a steady zoom gesture).

## 0.6.0 — Phase 1 slice 6: organizing the asset library (2026-10-13)

- **Tags, favourites and folders** in the Assets view.
  - Add tags in an asset's details (comma-separated); star favourites.
  - File an image in any number of folders, nested as deep as you like,
    without copying it.
- **A sidebar** shows All, Favourites, Unfiled, your folder tree and your
  tags, with counts. Folders can be created, renamed and deleted; deleting
  a folder never deletes images.
- **Search** matches names, types and tags; `#tag` matches one tag exactly.
- **Backups keep the organization.** Importing merges tags, favourites and
  folders without creating duplicate folders.
- **Safe edits:** organization changes are applied in storage as changes,
  so quick successive edits and edits from another tab never undo each
  other.

## 0.5.0 — Phase 1 slice 5: density preview (2026-10-13)

- **Nothing vanishes when you zoom out.** Content too small to draw stroke
  by stroke now appears as a soft mark in its own colour, darker where there
  is more ink. Anything there keeps at least a faint dot, so a drawing made
  60 levels deep is findable from home.
- **Never selectable, and not part of the document:** zoom in to edit.
- **Cost:** at most about 1 ms per frame in Chromium and 4 ms in Firefox,
  even with 1 million objects.
- **Fix:** whether an object is drawn individually is now decided by the
  same rule as the spatial index, so no object can fall between "drawn" and
  "previewed".

## 0.4.0 — Phase 1 slice 4: raster tile cache (2026-10-13)

- **Fast panning and drawing over dense scenes.**
  - Committed objects are cached in 256 px tiles and reused while panning,
    drawing, selecting and lassoing.
  - Dense 10K scene: panning from 89 to 2.2 ms per frame, a still camera
    from 152 to 3.3 ms (Chromium p50). Firefox: 98 → 2 ms and 172 → 2 ms.
- **No visual compromise at depth.**
  - Tiles are never scaled or resampled, and they are not used while the
    zoom is changing.
  - They match direct rendering, including 1,600 levels deep.
  - Only tiles touched by an edit are redrawn.
- **Fix:** re-importing a missing original now refreshes everything that
  showed its placeholder.
- **Benchmarks:** `tests/bench/tiles.bench.ts` (pan, still and pan+zoom,
  tiles on and off); `npm run bench` now also runs in Firefox.

## 0.3.1 — Firefox support (2026-10-13)

- **Firefox is now tested on every run** (Firefox 157, a 4th E2E
  configuration).
  - Storage, multi-tab safety, assets, archives and deep-zoom rendering all
    pass.
  - Details, including Firefox's smaller `file://` storage quota (about
    790 MiB), are in `docs/testing/firefox.md`.
- **Faster grid drawing:** the background grid is drawn with filled
  rectangles instead of stroked lines. It is 7.8× faster in Firefox (14.9 →
  1.9 ms per frame) and slightly faster in Chromium.

## 0.3.0 — Phase 1 slice 3: portable archives (2026-10-13)

- **Export** a `.canvast` archive (a standard ZIP) for the whole workspace
  (storage panel), one board or canvas (breadcrumb menu), or one asset
  (Assets view). Each original is included once. Every archive is checked
  (directory, checksums, manifest) before it is saved.
- **Last full backup** is shown in the storage panel.
- **Import** from the storage panel or by dropping a file.
  - Everything is validated first (structure, version, checksums, objects,
    and the SHA-256 of every original), and a summary lists any problems
    before you confirm.
  - The import is applied in one transaction; it adds boards and canvases
    and never replaces anything.
  - Originals you already have are not stored twice.
- **Fix:** objects placed at zoom level 0 stored `unit` as `-0`; it is now
  written canonically as `0`.

## 0.2.0 — Phase 1 slice 2: Assets view, catalog and safe deletion (2026-10-13)

- **Assets view:** a top-level Canvas | Assets switch and a full-window
  library. It has search, filter, sort, thumbnail size, a library-only
  import, and an inspector showing where each asset is used.
- **Show** opens a canvas, selects the instances and frames them exactly, at
  any depth. **Place on** adds an instance to the open canvas.
- **One original per file, derived usage:**
  - IndexedDB schema 3 adds a metadata-only `assetCatalog` and an index from
    image instances to their asset;
  - usage counts come from stored instances;
  - existing originals get catalog entries automatically.
- **Reference-checked garbage collection:**
  - "Delete from library" is refused while an asset is used;
  - the original is erased only when no stored instance and no undo or redo
    state needs it, in one transaction;
  - undo after deleting returns the asset to the library.
- **Missing originals** are listed with their usage; re-importing the same
  file restores them.
- **Delete canvases and boards** from the breadcrumb menu, with
  confirmation. Each deletion is one revision-checked transaction; originals
  stay in the library, and other tabs follow.
- **Fix:** canvas shortcuts (Delete, Escape, tools) no longer act while a
  modal dialog or Assets view has focus.
- Test tooling: a quick E2E suite (`npm test`, about 8 min) for everyday
  changes and the full stress suite (`npm run test:full`, about 35 min) for
  milestone commits. See [docs/testing/README.md](docs/testing/README.md).

## 0.1.0 — Phase 1 slice 1: workspace and storage foundation (2026-10-13)

- **Workspace → Boards → Canvas.** A navigator switches, creates and renames
  boards and canvases. Each canvas has its own objects and camera, and the
  app reopens on the last canvas.
- **IndexedDB schema 2** with per-object records. Each save is one atomic,
  revision-checked transaction containing only the changed objects, and is
  read back to verify it.
- **Honest save states:** queued, saving, committed, verified, read-only,
  conflict, error and unavailable. A storage panel shows quota, persistence
  and backup status.
- **Upgrades:** v0.0.x snapshots are migrated automatically and verified
  object by object; legacy data is kept unchanged.
- **Multi-tab safety:** one writer (Web Locks, with a localStorage heartbeat
  fallback); other tabs are read-only, follow live and can take over. A stale
  commit is rejected, never applied.

## 0.0.3 — Phase 0C: scale and backend proof (2026-10-13)

- **Spatial index:** multi-scale (levels × `BigInt` cells, with coarse
  summaries), no world bounds or depth limit, incremental sync from
  transaction change sets.
- **Fast projection:** cell-relative, with no per-object `BigInt` work in the
  frame and exact fallback beyond the error bound.
- **Level of detail and batching:** sub-pixel content is skipped; opaque
  strokes with the same paint are drawn in one call.
- **Benchmark harness:** `npm run bench`.
  - 1M objects with about 500 visible: 6.4 s → 7.7 ms per frame (p50),
    CPU-only tier.
  - 100K objects: 608 → 2.2 ms.
- **Decision records:** ADR 0004 (index) and ADR 0005 (dense-scene
  acceleration: raster tile cache next, WebGL deferred, no WASM).

## 0.0.2 — Phase 0B: editing, precision and recovery (2026-10-13)

- **Objects:** freehand strokes and image instances. Each is independent,
  with an exact anchor, a scale exponent and an opacity.
- **Tools:** pen, select (click, shift, alt-cycle, move, corner resize), box
  selection, lasso (Strokes / All), and hand (`H`, Space, middle button).
- **Undo/redo:** exact, one step per gesture.
- **Images:** import via button, drag-drop or paste. Assets are
  content-addressed by SHA-256 and stored once.
- **Saving:** IndexedDB snapshot persistence with HUD save state, and camera
  restore.
- **Deep-zoom rendering:** exact stroke coverage and hit-testing at any
  magnification, with no magnification cap. Each object is painted once,
  which keeps opacity correct and is where future blend modes will apply.
  These fix two user-reported defects: holes and flicker beyond about 2^52×,
  and items disappearing beyond 2^900×.
- **Zoom controls:** click the zoom read-out to type a level. The `#debug`
  dev panel adds jump buttons and auto-zoom.
- **Icons:** Lucide icons (ISC), inlined, with the licence notice embedded.

## 0.0.1 — Phase 0A: endless navigation prototype (2026-10-13)

- Exact dyadic world coordinates (`src/core/dyadic.ts`) and a log2 camera with
  no zoom or pan bounds (`src/core/camera.ts`).
- Exactly reversible anchored zoom and pan, achieved by quantizing zoom steps
  (2^-20 level) and screen offsets (2^-32 px), with a 4,096-level precision
  budget.
- Canvas 2D renderer that works on the CPU: hierarchical grid, axes,
  landmarks.
- Input: wheel, ctrl+wheel pinch, shift+wheel pan, drag, touch pinch/pan,
  keyboard, HUD buttons.
- Single-file build (`npm run build` → `dist/canvast.html`) with a strict CSP
  and a static offline check.
- Unit tests (Vitest) and a Playwright navigation regression harness running
  in default, GPU-disabled, and DPR-2/touch Chromium configurations.
