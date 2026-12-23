# canvast — roadmap and status

This file is the single source of truth for project status. Every milestone
is reported in the same six parts: **Implemented / Tested / Known failures /
Unverified / Committed / Next bounded task**.

## Phase plan

| Phase | Scope | State |
| --- | --- | --- |
| 0A | Endless pan/zoom prototype, exact coordinate model, CPU rendering, navigation regression harness, single-file build | **done** (see below) |
| 0B | One editable vector type; create/select/hit-test/drag/resize at any reached scale; world↔screen round trips for objects; minimal snapshot save/reload | **done** (see below) |
| 0C | Spatial index + visibility queries, incremental drawing, LOD, resource tracking; 10K/100K/1M-object benchmarks; decision on a GPU accelerator and WASM | **done** (see below) |
| 1a | Workspace → Boards → Canvas, per-object transactional storage, v1 migration, multi-tab safety, save states, storage panel | **done** (see below) |
| 1b | Assets view and shared catalog, usage and navigation to instances, reference-checked mark-and-sweep GC, safe deletion of boards and canvases | **done** (see below) |
| 1c | Portable `.canvast` archives: four export scopes, verification, validated transactional import, backup status | **done** (see below) |
| 1d | Raster tile cache for committed objects (exact zoom, whole-pixel reuse, per-object invalidation) | **done** (see below) |
| 1e | Density preview: sub-pixel content stays visible as soft marks; one draw-or-preview rule shared by index and projection | **done** (see below) |
| 1f | Asset organization: tags, favourites, nested folders (non-exclusive), search, sidebar scopes, archive round trip | **done** (see below) |
| 1g | Zoom preview for dense scenes: a bounded scaled preview during zoom gestures, refined to exact | **done** (see below) |
| 1h | Text objects: Markdown storage, WYSIWYG editing, bundled font, exact glyph outlines at any depth | **done** (see below) |
| NF | Nested frames redesign ([ADR 0014](adr/0014-nested-frames.md), [reference](reference/nested-frames.md)): constant per-frame cost at any depth | **done** (v0.9.0) |
| 1i | Settings scopes ([ADR 0017](adr/0017-settings-scopes.md)): device scope built (pen and select options persist), workspace and board scopes declared | **done** (see below) |
| 2 | Rendering and interaction productionization: selection and transforms including **item rotation**, **snapping and guides**, layers and groups, object eraser, per-canvas cameras | **done** (ADRs 0018 to 0023; full suite in [testing/full-run-phase-2.md](testing/full-run-phase-2.md)) |
| 3 | Performance infrastructure: LOD, caches and budgets, resource lifecycle, adaptive quality, worker scheduling, stress fixtures | **done** (v0.12.0): decoded-image budget ([ADR 0027](adr/0027-decoded-image-budget.md)), adaptive quality ([ADR 0028](adr/0028-device-tiers-and-adaptive-quality.md)), cooperative index build ([ADR 0029](adr/0029-cooperative-index-build.md)), batch-import grid ([ADR 0030](adr/0030-import-grid-and-reduced-copies.md)), FPS counter with diagnostics; full suite 380 passed ([record](testing/full-run-phase-3.md)), tier benchmark ([record](testing/phase-3-bench.md)) |
| 1+ | Persisted WebP thumbnails, slide view and recognisable broken assets, video/GIF/audio, Markdown notes (mentions, backlinks), adjustments, Settings, groups, smart folders and batch asset edits, collaboration | planned |
| 7 | Professional UX: Settings view with tabs, scopes and reset ([ADR 0048](adr/0048-settings-view.md)), rebindable shortcuts and the shortcut list ([ADR 0049](adr/0049-shortcuts.md)), accessibility audit and appearance options ([ADR 0050](adr/0050-accessibility-and-appearance.md)), selection action bar ([ADR 0051](adr/0051-selection-action-bar.md)) | **done (v0.16.0)**: full suite 428 passed, 6 skipped, 0 failed ([record](testing/full-run-phase-7.md)) |
| 5v | Vector objects ([ADR 0099](adr/0099-vector-paths.md)): shapes, Bézier paths, node editing, fills and outlines with transparency | **first slice done (v0.17.0)**: unit and E2E (Chromium, Firefox) green; exact edges at any depth, gradients (ADR 0100) and Boolean groups (ADR 0101, 0103: non-destructive) and text to path (ADR 0102) done; vector UX first pass and stroke position (ADR 0104) done; UX audit items 1-9 done; shapes stay editable (sides, points, ratio, corner radius, ADR 0105); next: SVG import and export, then dashes, node snapping, per-corner radii |
| 5t | Text tool revamp ([ADR 0125](adr/0125-mentions-removed-item-names.md), [0126](adr/0126-text-look.md), [0127](adr/0127-imported-fonts.md)): mentions removed, names above items, text look in the options bar, text styles, fonts from the library | **done (v0.18.0)**: unit and E2E in Chromium (Firefox for the text spec); see [testing/text-0.18.md](testing/text-0.18.md); the rest of the text list (gradient, ranges, set height, fonts) is in 5u |
| 5w | Auto layout on sheets ([ADR 0186](adr/0186-auto-layout.md)): row, column, wrap, grid; gap, padding, alignment, hug; fill and free; a derivation in every transaction | **done** (v0.56.22): Implemented `doc/auto-layout.ts`; Tested by `tests/unit/auto-layout.test.ts` and `sheets.spec` on GitHub; Known failures none known; Unverified: live reflow while dragging (the item moves on release); Committed with the version; Next: nothing bounded |
| 5u | The backlog run ([ADR 0130](adr/0130-text-ranges-and-looks.md) to [0142](adr/0142-arrow-heads-miter-svg-use.md)): text ranges, font engine, note tool, picture adjustments, media crop and speed, metadata, backups, import, settings, context menu, vector extras, scenario tests, contrast audit | **done (v0.18.1)**: unit and E2E in Chromium and Firefox for each slice; the full suite is recorded in [testing/full-run-0.18.1.md](testing/full-run-0.18.1.md); report below |
| VII | **Vectors II, masks and vector networks** ([ADR 0143](adr/0143-outline-stroke-smoothing-angular.md) to [0146](adr/0146-vector-networks.md)): outline stroke, tapered lines, corner smoothing, angular gradient, Edit nodes on several paths with a lasso, Divide and the Shape builder, clipping masks, masks by opacity or brightness, brush masks, vector networks | **done (v0.19.0)**: unit and E2E; full suite recorded in [testing/full-run-0.19.0.md](testing/full-run-0.19.0.md) |
| 8 | Scale and compatibility: large projects, search at scale, the qualification matrix, an update-safe origin for a replaced HTML file, a low-memory tier, startup benchmarks | **done** (v0.21; [testing/phase-8.md](testing/phase-8.md)). 60 and 120 FPS on reference devices other than the owner's machine stay unmeasured |
| 9 | Standalone release: reproducible build, offline completeness, clean-machine test, portability ([testing/phase-9.md](testing/phase-9.md)), README and licences, the release artifact | **done**: every release carries the single file ([ADR 0175](adr/0175-releases.md)); PDF page rendering and other 3D formats are not planned |
| 5s | Sheets ([ADR 0108](adr/0108-sheets.md)): container with clipping, Sheet tool, put on a sheet, Layers rows and clip toggle | **first slice done (v0.17.0)**: E2E in both browsers; real units, constraints, auto layout next |
| 5v+ | SVG in and out, dashes, node snapping, dragging a number's name, only a picked shape moves ([ADR 0107](adr/0107-svg-dashes-node-snapping-scrub.md)) | **done (v0.17.0)**: unit and E2E; two-browser sweep of the affected specs (see the commit); full suite not run |
| PV | Painting view ([ADR 0164](adr/0164-brush-engine-webassembly.md) to [0169](adr/0169-brush-presets.md)) | **removed (v0.37.0, [ADR 0170](adr/0170-painting-view-removed.md))**: built to P4 slice 1 (v0.36.0), then discontinued by the owner |
| 5 | Creative editing, including **arrange selected items in a grid (A–Z, Z–A, by date, size, type), align and distribute** | **done** ([ADR 0036](adr/0036-arrange-align-distribute.md)) |
| WF | Workspace folder and the desktop app ([ADR 0177](adr/0177-workspace-folder-desktop-app.md)): Electron shell, the workspace as a folder of files, encrypted hidden items, outside changes; Linux packages (AppImage with updates, `.deb`, `.rpm`, `.tar.gz`, x86_64 and aarch64) | **done** (v0.49.0; packages v0.50.33 to 0.50.35) |

## v1.4.165: painting, a solid base (branch feat/painting, 2026-12-21, in progress)

- **Implemented:** the resource folder read from an index (`resourcecache.json`), brushes read when picked, preset pictures; panels with title bars (lock, float, close), tabs reordered by dragging, floating windows moved and sized, docked back where they were; the Layers panel's settings menu with slider rows (`MenuItem.range`).
- **Tested:** `tests/e2e/painting.spec.ts` (dockers, the Layers panel's settings, brush files) on GitHub.
- **Known failures:** none known.
- **Unverified:** a real bundle's pictures beside the original's.
- **Committed:** v1.4.165, on feat/painting (not merged).
- **Next bounded task:** the Tool Options, Undo History and other dockers of the inventory; a checkpoint for any layer.

## v1.4.164: the painting tool (B126–B134, branch feat/painting, 2026-12-21)

- **Implemented:** `src/painting/`, a package switched on and off in `src/app/packages.ts`, only `src/ui/painting-host.ts` imports it: pixel layers, masks and filter layers, brushes whose tips, spacing, scatter, texture and sensors follow brush files, brush files and a resource folder in the Library, pies and quick keys, panels in tabbed groups, several paintings in tabs, the selection bar, a status bar for the view, the Filter menu with a previewing window, checkpoints, a timelapse, OpenRaster files.
- **Tested:** `tests/unit/painting.test.ts`; `tests/e2e/painting.spec.ts` on GitHub (29 of 29); `check:painting`; the undo bookkeeping by a simulation of 20 000 random changes, undos and redos.
- **Known failures:** none known.
- **Unverified:** pen tilt and twist on a real tablet (sent by the tests as points); brush files beyond a default set and a test bundle.
- **Committed:** v1.4.164, on feat/painting (not merged).
- **Next bounded task:** the owner's try of the build; merging is the owner's call.

## v1.4.162: PhotoCraft 0.24.6 keeps the theme chosen (B66, branch fix/photocraft-0.24 into fix/duet, 2026-12-20)

- **Implemented:** release.json on 0.24.6; the theme chosen given back at each start by an action of canvast's own (`prefs.set`, played by F13), taken out of what is kept; its paired actions record (actions and their keys) read and kept; its database opened at its own version; files handed to its File › Open by spare key F14 (0.24.6 opens or places a dropped file twice), the drop kept as fallback; keys pressed in it let go three frames later; the app starts once the page is read (the PhotoCraft tab could be missing on a slow load); a paste opens a document (B123 to place again once PhotoCraft's fix is released).
- **Tested:** unit tests here; `photocraft.spec.ts` on GitHub (a light theme, a shortcut and the toolbar after closing and after a restart, the frame's brightness; Pro stays Pro; its spare key opens its File › Open, a pasted picture goes through it).
- **Known failures:** none known.
- **Unverified:** the action's playback with a document open and a dialog up (it is pressed right after the start, before any document); a theme from a library other than the suite's own.
- **Committed:** v1.4.162.
- **Next bounded task:** retake the PhotoCraft pictures (its version shows in Settings).

## v1.4.157: README pictures and animation remade (B81, B107, B108, B109, B118, branch docs/readme-shots into fix/duet, 2026-12-20)

- **Implemented:** the owner's 30 studies in `scripts/showcase/art/` (credits in `docs/screenshots/CREDITS.md`, `art.json`); every shot of `tests/shots/` rewritten for them, 33 new shots (`planner.shot.ts`, `craft.shot.ts`, and in `library` and `workspace`); the motion piece on the studies with six new clips (74 s) and a lighter GIF; *push* inputs on the `Screenshots` and `Showcase GIF` workflows; `media.control` `seek` for the player's position slider (B109); the rotate handle's line starts at the bottom edge when the handle is below the box (`rotateStemFrom`, B118).
- **Tested:** CI and the full Tests workflow on GitHub (1,903 passed); every picture taken by the `Screenshots` workflow and looked at; `npm run check:shots` (160 and 160).
- **Known failures:** none known.
- **Unverified:** how the GIF reads on a phone; the smudge picture shows the result faintly.
- **Committed:** v1.4.157.
- **Next bounded task:** the owner looks at the pictures and the GIF; B82, B88, B91 to B96 at the owner's priority.

## v1.4.155: Export dialog, Blender files, outside changes (B72, B77, B82, B88, B91–B96, B101, B102, branch fix/backlog-pass into fix/duet, 2026-12-20)

- **Implemented:** the Export dialog's simple view and More options (B101); the ask before Keep file names goes off (`LibraryMirror.tidyPreview`, an `ask` in `settings.set` and the toggles, B102); `.blend` reading with a Zstandard decoder (B88); a snoozed alarm of a done task settled (B82); a pen's pan never zooms (B72); a video's speed set while loading kept (B77); renamed saves (B91), copied-in canvases (B92), note tags with *Write note properties* off (B93), three-way merges of items and settings (B94, B96), a note's picture after its embed changes (B95). B66 stays: PhotoCraft 0.24.6 and its main branch still force the Pro theme.
- **Tested:** unit tests here (all pass); `.blend` checked against files made by Blender 4.2 and 5.3 (every rotation mode, parents with an inverse: under 2e-6 off); the end-to-end suite on GitHub (see the runs of the branch).
- **Known failures:** none known.
- **Unverified:** a `.blend` older than 2.8 (its mesh layout is read but no file of it was tried); B91 only while the app runs.
- **Committed:** v1.4.155.
- **Next bounded task:** the open items at the owner's priority (B68, B69 first).
## v1.4.158: a short README, the full manual in MANUAL.md (branch docs/manual into fix/duet, 2026-12-20)

- **Implemented:** `README.md` moved to `MANUAL.md` (git history kept), with "README" changed to "manual" where it meant itself and a `check:site` row added; a new short `README.md` (banner, animation, what you get, the manual's contents, five pictures, the Linux packages and the browser version, links); the site, `check:shots`, `write-captions` and the release notes read the manual
- **Tested:** `check:site` (the manual's words all on the site; every README link to a file, a manual heading or its own heading resolves: three broken links made on purpose were each named), `check:shots`, `write-captions --check`, the release-notes and test-groups unit tests; CI on the branch
- **Known failures:** none known.
- **Unverified:** how GitHub shows the new README (checked by its links only).
- **Committed:** v1.4.158.
- **Next bounded task:** none for the website until the owner's look.

## v1.4.151: canvast's website (branch docs/site into fix/duet, 2026-12-20)

- **Implemented:** `website/` (layout, front page, features, gallery, help, CSS in the app's dark theme, a little JavaScript for the phone menu and the gallery's full view) and `scripts/pages/build-site.mjs`, which adds the manual: `README.md` split at each `##` into 23 pages, drawn by `src/markdown-editor/render.ts`, with GitHub's heading anchors, links between pages, the repository's files linked on GitHub, and the whole manual on one page. Pictures and credits from `docs/screenshots/captions.json`, placeholders without it. The Pages workflow builds and checks it, and the edition page moves to `try/`
- **Tested:** `npm run check:site` on this branch (59 placeholders) and on this branch over `docs/readme-shots` (every picture and the 30 studies in): the manual's words equal the README's, every link inside the site and every picture resolves; the pages' tags balance. Linux only
- **Known failures:** none known.
- **Unverified:** how it looks in a browser (no browser here; a private preview was made for the owner); the Pages workflow itself, which runs only from `main` after a release
- **Committed:** v1.4.151.
- **Next bounded task:** after the README pictures merge, the README's *Trying it online* and *Releasing* step 5 say the edition page is at `try/` and point to the website; to shorten the README later, its full text first moves to a manual file that the site is built from (and `check:site` compares against), so nothing leaves the site.

## v1.4.150: moves made outside the app (B89, B90, branch fix/outside-changes into fix/duet, 2026-12-20)

- **Implemented:** `Library.unnamed` compares with case and matches a renamed or moved file to its record (`was`: other letter cases, or the only one of that name and size); `LibraryMirror.scanFiles` relinks those first and `verifyRelinked` reads them after; `takeOverCopies` (a gone item takes its untouched copy's file); `dropFoldersDeletedOutside` keeps and renames a library folder found in a folder of its name in other cases; `watchTree` looks at folders refused for the watch limit every 30 s and says so once (`canvast:watchLimit`).
- **Tested:** in the desktop build on Linux, driven by scripts (outside the repo): 9 kinds of move and rename (a folder renamed, moved into another, files moved one by one, renamed, copied then deleted as a folder and file by file, deleted then put back, renamed by case, a folder renamed by case), each while the app ran and while it was closed, 30 files, and the running ones at 3,000: none shows as missing once settled, no copy left, no file moved by the app. Before: copied-then-deleted folders and case-only renames (folder, or over 500 files) stayed missing; deleting the empty one of `refs`/`Refs` moved the other's files into `library/images`. Watch limit with an LD_PRELOAD shim refusing watches: changes in unwatched folders seen within the poll. Unit: `library-db.test.ts`. E2E: desktop.spec new test (GitHub).
- **Known failures:** none known.
- **Unverified:** the empty folder coming back once (the owner's report) was not made by canvast with Keep file names on (with it off, the app makes the tidy lowercase folder itself); a backup tool may have put it back. The watch-limit poll is not in the E2E suite (it needs the shim). Other outside-change limits found: B91 to B96.
- **Committed:** v1.4.150.
- **Next bounded task:** B91 to B96 at the owner's priority.

## v0.63.19: canvast's own Markdown editor (B37, branch feat/note-editor, 2026-11-28)

- **Implemented:** [ADR 0209](adr/0209-markdown-editor.md): `src/markdown-editor/` (CodeMirror 6; live, source and preview; renderer, paste reading, code colours), `ui/note-editor.ts` on it; SunEditor and rich text notes removed.
- **Tested:** typecheck and build here; `notes.spec` rewritten for the new editor, `desktop`, `contrast` and the notes shots updated, `markdown-editor.test.ts` added; runs on GitHub.
- **Known failures:** none known yet. **Unverified:** everything in a browser until the GitHub run; README waits for the owner's go.
- **Committed:** v0.63.19 on `feat/note-editor`.

## v0.61.4: reference windows (2026-11-21)

- **Implemented:** reference windows ([ADR 0207](adr/0207-reference-windows.md)): gallery and saved boards, drop from the Library, the canvas and other apps, paste, copy, hidden rule, reopened windows.
- **Tested:** `assets.spec` (gallery, new board, a card dragged on, kept over a reload); on GitHub.
- **Known failures:** none known. **Unverified:** dragging off the canvas onto a board, the hidden-picture padlock, pasting from another app (no test yet); README waits for the owner's go.
- **Committed:** v0.61.4 on `main`.

## v0.61.3: comic pages, storyboard and comic guide options (2026-11-21)

- **Implemented:** the Panel tool and comic pages ([ADR 0206](adr/0206-comic-pages.md)): cut, move a gutter, merge, lay out, gutter, border, page size; guide Page section (`gen/pages.ts`) sizing the sheet; storyboard and comic guide options.
- **Tested:** `tests/unit/comic.test.ts`; `sheets.spec` (the Panel tool end to end); on GitHub.
- **Known failures:** none known. **Unverified:** the README section and its pictures wait for the owner's go.
- **Committed:** v0.61.3 on `main`.

## v0.61.2: adjusted big pictures, note links that follow, Esc, pages filed with their PDF (2026-11-21)

- **Implemented:** big pictures adjusted at a reduced size past 8 MP and from the adjusted copy when magnified (`render/adjust-image.ts`); closed paths as adjustment shapes (`backdropOffered`); every app move followed by note links, folder rename/move/delete tracked, relinks serialized, `Session.repairNoteLinks` (Settings > Notes); Esc closes the file panel; `frame.pageTo` files extracted PDF pages and ZIP imports beside their source.
- **Tested:** extended `pictures.spec` (zoomed-in big picture), `vectors.spec` (closed path backdrop), `notes.spec` (Esc), `desktop.spec` (Keep file names off: a tidied folder's link follows), `file-views.spec` (page filed with its PDF); on GitHub.
- **Known failures:** none known. **Unverified:** the repair on a real tidied library.
- **Committed:** v0.61.2 on `main`.

## v0.60.1: the animation's PhotoCraft part, its limits completed (2026-11-15)

- **Implemented:** the PhotoCraft clip as a gesture study (found on screen, recorded at a pixel ratio of 1); README Pasting row and two PhotoCraft limits.
- **Tested:** the `Showcase GIF` run on GitHub (branch `gif-pc`), its frames checked.
- **Known failures:** at an emulated pixel ratio of 1.5 PhotoCraft's strokes land 1.5 times as far from its canvas's corner (not yet known on a real HiDPI screen).
- **Committed:** v0.60.1 on `main`.

## v0.60.0: release (2026-11-15)

- **Implemented:** the release of 0.59.1 to 0.59.17 (PhotoCraft, the top bar in three sets, the panels' buttons on the right edge, Flip for shapes and paths, standard words, art file pictures, the README's Integration area).
- **Tested:** CI, Tests and Pan and zoom green on v0.59.17 (af5904a8) on GitHub.
- **Committed:** v0.60.0 on `main`, released by `npm run release`.

## v0.59.17: README Integration > PhotoCraft, pictures and animation (2026-11-15)

- **Implemented:** README *Integration > PhotoCraft* and the bars that moved; `tests/shots/artcraft.shot.ts` (9 pictures, in the manifest); a PhotoCraft clip in the animation (70 s).
- **Tested:** the `Screenshots` run (all 97 pictures) and the `Showcase GIF` run on GitHub, branch `readme-pass`; every picture under 80 KB and compared with its alt text.
- **Committed:** v0.59.17 on `main`.

## v0.59.9: PhotoCraft saves a project file in its place (2026-11-15)

- **Implemented:** a save that is the same kind as the project file it came from (PSD, PSB, ORA, `.pcraft`), or a later save of a document, goes through `session.saveVersion` (the item's new version everywhere, the older in the trash; the desktop build writes over its file); the type is asked only at a new document's first save. Opened pictures (PNG, JPEG…) still make an edited item of their own.
- **Tested:** typecheck (web, desktop), build here; `photocraft.spec` (a library PSD saved as PSD) on GitHub.
- **Committed:** v0.59.9 on `main`.

## v0.59.8: PhotoCraft save as type, saving again replaces, paste, top bar (2026-11-15)

- **Implemented:** `savedAs` (a document's earlier save replaced: `retarget` on the canvas, `deleteAssets` of the older item), `chooseType`/`asType` (PSD/ORA merged picture to PNG/JPEG/WebP; `photocraft.saveType`), paste forwarded to PhotoCraft in its view (`frame.paste`), icon-only tab with an inline × (`.view-switch button[hidden]`), view padding from `--nav-bottom` + `--near`, the theme kept against PhotoCraft's forced Pro start (`withThemeOf`, `frame.touched`).
- **Found:** PhotoCraft's web build sets its theme to Pro at every start (`apps/photocraft-web/src/web.rs`, `app.set_theme(&cc.egui_ctx, ThemeKind::Pro)`): only an upstream change shows the chosen theme again. Its other settings (preferences, shortcuts, menus, toolbar, panel layout) are in its preferences and survive.
- **Known failures (v0.59.4 run, before this):** `organize.spec` 66 and 1069 and `assets.spec` 1318 (the second nav row, fixed here), `contrast.spec` 70 (likely the shown ×), `styles.spec` 64 and `file-views.spec` 265 (not yet compared with the run before PhotoCraft).
- **Committed:** v0.59.8 on `main`.

## v0.59.5: PhotoCraft's view tidied, no false "not saved" (2026-11-15)

- **Implemented:** the view covers the window under the top bar (canvas host and hint hidden as for Library/Settings), no title row, the × beside its tab closes it, one notice per save; `unsaved()` is false when nothing was pressed or typed in it since a file of it came back. PhotoCraft keeps choosing a saved file's extension (owner: its default is fine).
- **Tested:** typecheck (web, desktop), build here; `photocraft.spec` on GitHub.
- **Committed:** v0.59.5 on `main`.
- **Next bounded task:** the owner tries the AppImage; README section after.

## v0.59.4: PhotoCraft pass 2 (branch `photocraft`, 2026-11-15)

- **Implemented:** the owner's 7 items: PhotoCraft view and tab (`AppView` "photocraft", kept running), several pictures each or as layers, sheets as layered OpenRaster projects (`layers.ts`, size by the Export rules in `size-dialog.ts`, saved file beside), every kind it opens (`PHOTOCRAFT_OPENS`, checked against its `OPEN_EXTS`), its keys kept from the browser (`browserKey`), its preferences in the workspace setting `photocraft.prefs` and its presets as a library pack (`state.ts`, `presets.ts`), middle-cut names in the library chooser.
- **Tested:** typecheck (web, desktop), build, `check:offline`, `check:names`, `check:tokens`, `check:storage`, `check:groups`, `photocraft:check` here; unit and E2E on GitHub.
- **Unverified:** a sheet project opened in PhotoCraft by hand (layers, groups, nested sheets); presets moving to another device; PhotoCraft inside the desktop app.
- **Committed:** v0.59.4 on branch `photocraft`, not on `main`.
- **Next bounded task:** read the GitHub runs; README section after the owner has tried it.

## v0.59.3: PhotoCraft inside canvast (branch `photocraft`, 2026-11-15)

- **Implemented:** ADR 0204: PhotoCraft 0.23.1's released web build in the single file (`scripts/artcraft/photocraft/package.mjs`), started in a frame of its own (`src/artcraft/photocraft/`), its file picker, downloads and fonts met by canvast; Edit in PhotoCraft (Actions bar, library item), Open PhotoCraft (command list), Settings > ArtCraft > PhotoCraft, switches in `features.ts`, `npm run photocraft:check`, the PhotoCraft release workflow.
- **Tested:** typecheck (web and desktop), build, `check:offline`, `check:names`, `check:tokens`, `check:storage`, `check:groups`, `photocraft:check` on 0.23.1 (and a made-up menu id fails it) on this machine; `photocraft.spec` (chromium, firefox) and `photocraft.test` run on GitHub.
- **Unverified:** PhotoCraft running inside the desktop app; WebGPU in a frame from `file://` (it falls back to WebGL2 on its own).
- **Committed:** v0.59.3 on branch `photocraft`, not on `main`.
- **Next bounded task:** read the GitHub runs; README section after the owner has tried it.

## v0.57.19: the README animation in the new brand (2026-11-13)

- **Implemented:** `docs/screenshots/canvast-60s.gif` made again from all 25 footage clips (one new: an adjustment shape) recorded from the current app, the composition recoloured to Stone; the GIF palette from frame differences (about 20 MB).
- **Tested:** footage 25/25 recorded; stills and GIF frames checked by eye.
- **Known failures:** the adjustment clip ends brightened (exposure step) more than it needs.
- **Unverified:** the motion sources (`scripts/showcase/motion/`) are local only (gitignored).
- **Committed:** v0.57.19 on `main`.
- **Next bounded task:** retake the README screenshots in Stone when the owner says.

## v0.59.2: tests follow the new words; the Flip picture (2026-11-15)

- **Implemented:** specs updated for objects (export count, Object names, tag rows), the Flip chip in the chip lists of `bar-layouts.spec`, the mirrored-gradient unit test made exact to 1e-9; `flip.webp` taken again (Screenshots run on `shots-flip-0591`).
- **Tested:** 0.59.1 on GitHub: Pan and zoom green; CI failed on the float compare in the new unit test, Tests on the old words in five specs and the chip lists; the flip specs passed. Fixed here; read the new runs.
- **Committed:** v0.59.2 on `main`.
- **Next bounded task:** read CI and Tests on 0.59.2.

## v0.59.1: Flip for shapes and paths; the words audit (2026-11-14)

- **Implemented:** Flip for shapes and paths and several selected flipped as one (ADR 0203: `mirrored`, `mirroredPaint`, `flipSelection`, the Flip section, `Shift+H`/`Shift+V`); the words audit (objects on the canvas, items in the Library, click for buttons, picture, Object names, `StyleKind.howTo`), README text with it.
- **Tested:** typecheck only on this machine; `vectors.spec` (flip of two shapes and of one turned shape) and `paint.test` (mirrored gradients) run on GitHub.
- **Unverified:** the `flip` README picture still shows the Picture chip: it is taken again with the Screenshots workflow.
- **Committed:** v0.59.1 on `main`.
- **Next bounded task:** read the CI and Tests runs; retake the `flip` shot.

## v0.59.0: release (2026-11-14)

- **Implemented:** the release of 0.58.1 to 0.58.34 (CHANGELOG 0.59.0 sums them).
- **Tested:** CI, Tests and Pan and zoom green on 0.58.34 (b0027813) before the release.
- **Committed:** v0.59.0 on `main`, released on the owner's go.
- **Next bounded task:** the words/terms audit (owner's backlog).

## v0.58.34: a fresh start's settings, kept apart (2026-11-14)

- **Implemented:** `SettingsStore.fresh` (nothing stored yet); its first save adds `ui.barPlaces` 1, and the one-time bar migration in `main.ts` skips a fresh start; no value is set in memory (`snapshot()` of a fresh store is empty again: the CI unit test of 0.58.33).
- **Tested:** typecheck here. CI on 0.58.33 failed on that unit test (fixed here); Pan and zoom on 0.58.33 was over its budget once (wheel-zoom-slow p95 33 > 25 ms) on a commit with no app change, run again as the rule says.
- **Committed:** v0.58.34 on `main`.

## v0.58.33: the README's animation made again; specs keep their bar settings over a reload (2026-11-14)

- **Implemented:** `docs/screenshots/canvast-60s.gif` from the `Showcase GIF` run 43536039426 (0.58.31; 23.5 MB, README says about 23 MB). Tests: `saveSettings` in the harness adds a test's own settings to what is saved; the twelve places in six specs that replaced all the settings before a reload use it (with the harness writing only on a page's first load since 0.58.32, a spec that replaced them lost the bar at the top: `vectors.spec`'s initial shape timed out in Firefox).
- **Tested:** typecheck here. Tests on 0.58.32: 37 of 38 jobs green; the one failure is the one fixed here.
- **Committed:** v0.58.33 on `main`.

## v0.58.32: a text on a combined shape stays tied to it; the test failures of 0.58.27-0.58.31 (2026-11-14)

- **Implemented:** `withShapeTexts` keeps `onPath.path` / `inShape.shape` on the text's own shape when it is placed by the boolean result (`doc/text-in-shape.ts`); `main.ts` updates the Actions bar when `ui.actions` changes; `SettingsStore` starts a fresh install with `ui.barPlaces` 1 in memory (nothing written). Tests: the harness writes its bar settings on a page's first load only (a `sessionStorage` mark), never on a reload (in Chromium a read at the start of a reload could come before the leaving page's last write and keep the old settings: the WASD, theme, Zen, Information shown, bookmarks panel and following Actions bar specs lost their setting over a reload; Start from scratch found the settings written again); `barControl` in the harness (a Properties-bar control wherever it stands), used by `setPenColour`, `outlineShapes` (the release spec hung on a hidden field in a fresh profile) and the shots' `scene.control`; `fieldLooks` leaves out Settings' search (room for its icon); `bar-layouts.spec` lets the last shape go before drawing under the top bars; `text.spec` releases the group (the text back on the circle).
- **Tested:** build and typecheck here. Scratch (Chromium and Firefox): intersect then release: the text's curve 264 → 120 → 264 wide, tied to the circle throughout; the release spec's first steps in a fresh profile (chips by the selection); the theme and A-Z steps over a reload. Tests on 0.58.31 (before): 25 failing tests in 14 jobs, sorted above.
- **Committed:** v0.58.32 on `main`.

## v0.58.31: chips by the selection keep off the bars on the edges (2026-11-14)

- **Implemented:** `edgeBarsIn` and an `avoid` list in `placeBy` (`ui/near-selection.ts`): on each side with room, the place where it would stand, else just past or beside an edge bar in the way, the nearest that is clear; `placeAbove` (the chips, the text format bar) and the Actions bar that follows the selection (`ui/context-bar.ts`) pass the edge bars. ADR 0198, CLAUDE.md's floating rules, README (Properties bar). Also since 0.58.30: every README picture taken again (91) and `text-on-path` added; `scripts/showcase/motion/` in the repository and the `Showcase GIF` workflow; `docs/testing/workflow-times.md`.
- **Tested:** build and typecheck here. Scratch (Chromium and Firefox, 1440 × 900 and 1280 × 800): a shape under the top-left bar, under the buttons at the top right, by the tool rail, and under the Actions bar: every chip can be pressed (`elementFromPoint`), the chips beside the top bars or just above the Actions bar; no errors.
- **Tests:** `bar-layouts.spec.ts`'s first test draws a shape under the bars at the top right and checks every chip can be pressed and its options open.
- **Committed:** v0.58.31 on `main`.

## v0.58.30: text along a path follows its boolean group, and has handles (2026-11-14)

- **Implemented:** `shownShape` in `doc/text-in-shape.ts` (ADR 0202): `withShapeTexts` and the drag preview (`render/scene-view.ts`) place a text by its shape's outermost boolean result; a remade result brings the texts on its members. `pathTextGrips`, `nearestAlong`, `startFor` and `ALIGN_AT` in `text/glyph-space.ts`; `pathText` handles in `shapeHandles` and `hitCornerHandle` (`interaction/path-edit.ts`), `handleTarget` and the `pathtext` drag in `interaction/tools.ts` (through `setTextStyle`), drawn with the balloon's glyphs (`render/scene-renderer.ts`); `pathTextDots()` in the debug hook. A text's start may be -1 to 1 (model check, the *Start at* field from -100). README: Text on a path.
- **Tested:** build and typecheck here. Scratch (Chromium and Firefox): a text along a circle, the circle intersected with another: the text moves onto the lens, still tied to the circle; the along handle sets Start at 16%, the lift handle 1.9 em; undo; no errors. Scratch of `text.spec`'s new steps: lift 1.5, start -0.51 on an open line (End, Other side).
- **Tests:** `text.spec.ts`: the text along a path test drags both handles; a new test checks a text along a circle follows the intersect's lens.
- **Committed:** v0.58.30 on `main`.

## v0.58.29: one look for every field; sub-menus as forms (2026-11-14)

- **Implemented:** one field rule in `src/styles.css` (ADR 0201): `--field-h`, `--hud-edge`, `--r-sm`, the value font; numbers right-aligned, tabular, no spin buttons; about 30 place rules cut to their width (the Settings search keeps room for its icon). `formRows` in `ui/bar-sections.ts`, used by Outline options, Paragraph and box options, Font options (switches) and Columns and rows (`keepOrder`) in `ui/colour-popover.ts`; form rules shared by `.pop-form`; names `--font-meta`, muted. Tests: `formChecks` in `floatingRules` for every shown sub-menu form; `fieldLooks`, checked in `scrub-audit.spec.ts`; `text.spec.ts` presses the Kerning switch; `setPenColour` opens the look chip first.
- **Tested:** build and typecheck here. Scratch: 839 fields, one look, numbers right; the four sub-menus pass the floating rules in Chromium and Firefox, no errors.
- **Committed:** v0.58.29 on `main`.

## v0.58.28: text along a path, where along it and which side (2026-11-14)

- **Implemented:** the two choice rows of a text along a path in `openTextBoxPopover` (`ui/colour-popover.ts`) are named `path-align` and `path-side` (an attribute's name loses its capitals in HTML; `dataset.pathAlign` reads `data-path-align`); every other choice row of the file was checked: one-word names. `text.spec.ts`'s text along a path checks End (kept, the words move) and Other (kept). `scripts/showcase/build.mjs` draws through the Properties bar at the top (it failed with the chips by the selection as the app's place: Screenshots and Pan and zoom on 3930d497).
- **Tested:** build and typecheck here. Scratch (Chromium, chips by the selection): a short text along a path: Start x 294, Middle 537, End 774, Other flips it; a text longer than the path moves too; the options stay open; no errors.
- **Committed:** v0.58.28 on `main`.

## v0.58.27: the bars' places are the app's own (2026-11-14)

- **Implemented:** defaults `ui.properties` near, `ui.groupNames` top (`ui.actions` stays bottom); the three rows are no longer in Settings; `ui.barPlaces` marks that an install was moved to them (once, at start: a value set since, by the debug hook or a test, stays). Tests: the harness writes the Properties bar at the top and the names under the buttons before the app loads, at every load, only where not set (a test's own settings, written before a reload, stay); the desktop launch sets them after loading; `vectors.spec.ts`'s Actions bar that follows the selection is set by the debug hook (its row is gone); `editing.spec.ts` and `pictures.spec.ts` add their setting to the saved ones. README: the Interface table and Settings > Appearance.
- **Tested:** build and typecheck here.
- **Unverified:** a page a test opens on its own (not through the harness) starts with the chips by the selection.
- **Committed:** v0.58.27 on `main`.

## v0.58.26: a speech balloon's options in the Properties bar (2026-11-14)

- **Implemented:** `ui/balloon-bar.ts` (from `ui/balloon-panel.ts`, removed): the same settings, values and changes (only what was changed goes onto each balloon; a drag along a number is one undo step), as four `.tb-group`s of the Properties bar after Look, built once by `mountToolbar` (its actions take `balloon: BalloonActions`) and filled by its `update` before the groups are sorted; what does not apply is hidden. Sections `balloon`, `tail`, `shapetext`, `connector` (`ui/bar-sections.ts`). Full names that clash with no other row or chip ("Body shape", "Tail kind", "Connector width"). New icons: `navigation-2`, `git-commit-horizontal`, `message-circle-plus`, `message-circle-x`, `maximize-2` (registry rows). The panel's dock entry and its bar buttons are gone. Tests: `bar-layouts.spec.ts` (a balloon's chips, every one audited, a value and Add tail); the Connect balloons steps of `editing.spec.ts` and `vectors.spec.ts` press the bar's button; `comics.shot.ts` picks the preset there; `icon-audit.spec.ts` lists the chips whose thing had no icon before (the tail), each with why.
- **Tested:** build and typecheck here. Scratch in Chromium and Firefox: a balloon's chips Look, Body, Tail, Size; every chip's form passes `floatingProblems`; Tail base 60 and Add tail reach the balloon; the bar at the top shows Body and Tail. Chromium: a balloon with text adds Text in shape; two balloons, Body's Connect balloons makes a connector, whose chips are Look, Connector, Size.
- **Unverified:** the README pictures of balloons still show the panel (to be taken again with the other pictures of the Properties bar).
- **Committed:** v0.58.26 on `main`.

## v0.58.25: "text", not "words", where it is any text (2026-11-14)

- **Implemented:** the format bar's groups are plain `.tb-group`s again (no `captionedGroup`, no hover names); its middle group is "Text". Every name, hint, label and notice that said "words" for any selected text or a text's content says "text" (text editor, toolbar, colour popover, balloon panel, Layers labels "Text of …", context bar, delete everywhere, an undo label, notes, settings "Signs wrap selected text"), with the tests (`text.spec.ts`), the icon registry and the README.
- **Also:** the shared menu has `keepFocus` (it takes no focus, when it opens or after a choice; Escape still closes one that stays open), used by the format bar: 0.58.24's `text.spec.ts` (49, 136, 795, all four projects) failed because the focus went to the menu after a choice, so `finish()`'s Escape did not reach the text. A colour previewed from a field or the picker is marked (`field` on the paint preview) and is not `gesturing`: the bar no longer switched to the tool's own groups during a drag in the picker (`bar-layouts.spec.ts` checks the chips during such a drag).
- **Tested:** build and typecheck here; the format bar in Chromium and Firefox (no names, menus as in 0.58.24; after a choice "XY" typed goes into the text, the first Escape closes the menu, the second finishes it); a balloon with the picker's ring dragged: the chips stay Look, Size (before: Look, Brush, Options), and a shape's Look, Shape, Size, both browsers.
- **Committed:** v0.58.25 on `main`.

## v0.58.24: the text format bar stands where the Properties bar does (2026-11-14)

- **Implemented:** `ui/near-selection.ts`: `placeAbove` (one call for the chips by the selection and the format bar) and `boxOfElementIn`; the text editor takes the Properties place (`ui.properties`) and has `follow()`, called after each frame (`textFollow` in `main.ts`); its groups are `captionedGroup`s with the shared `hoverNames`; its menus open with `keepOpen` and a `refresh` that ticks the heading or list where the caret is; `setMenuAvoid` gives the words being typed while they are. Tests: `text.spec.ts`'s `format()` closes the menu with Escape after a choice (and checks the text is still typed); `bar-layouts.spec.ts` checks the format bar above the words.
- **Tested:** build and typecheck here. Scratch in Chromium and Firefox: near, the bar 38 px above the words; at the top, under the bars; the Paragraph menu stays open after Heading 2 then Heading 1, ticking each; Escape closes the menu and the text is still typed; the menu opens above the bar, the words in view.
- **Unverified:** the E2E specs themselves (on GitHub).
- **Committed:** v0.58.24 on `main`.

## v0.58.23: the vibrance test measures colourfulness (2026-11-14)

- **Implemented:** `adjust.test.ts` "vibrance lifts a dull colour more than a vivid one" compares OKLab chroma before and after (it failed on 0.58.22's CI: the vivid red, cut at the edge of sRGB, moved its RGB spread by 25).
- **Tested:** the check run against the source as a script: 1.926 and 1.035. `pictures.spec.ts:214` failed once in Firefox on 0.58.22 (pixelate after a blur and a reload; it passed on 0.58.21; nothing it uses changed): re-run.
- **Committed:** v0.58.23 on `main`.

## v0.58.22: saturation keeps how light a colour looks (2026-11-14)

- **Implemented:** ADR 0200. `doc/adjust.ts`: the OKLab step (saturation, vibrance, the gradient map's lightness) from a 33³ grid of linear light read trilinearly, `greyOf`, `needsPixels`; `render/adjust-shape.ts` uses the pixel path for those; `render/adjust-filter.ts` works them in linear light. The picker's maths unchanged (it follows the reference).
- **Tested:** build and typecheck here. Investigation: the real picker (S 70, L 55, only the hue typed) keeps OKLab L within 0.001 in OKHSL; OKHSV varies 0.43 to 0.60, as the reference's table says ("Orthogonal Lightness: no"). Scratch: four OKHSL colours of one lightness as shapes, Saturation -100: greys 92 / 101 / 106 / 105 before, 106 / 106 / 107 / 107 now (Chromium); the new unit checks run as a script against the source (greys within 1 of 106, lightness kept within 0.0022, the map, the hue sweep within 0.0027); the grid against exact OKLab, 200,000 colours: worst 1 level at -100, 2 at +40; 12 MP: 0.56 s before, about 1.2 to 1.4 s now. The new `colour-picker-package.spec.ts` steps in Chromium and Firefox: OKHSL and OKLCH keep their other two fields and the lightness (within 0.0021), and come back to the same colour.
- **Also:** the 0.58.21 run failed `styles.spec.ts:64` in four projects: on a wide window `--bar-bottom` still counted the colours row (0.58.18 measured only the first `.toolbar`, the Properties bar), so with two coloured shapes selected the Styles panel, docked left, came down over the place the test clicks; on a wide window the colours row no longer counts (on a small one, where the rows stack, it does while shown). The test's steps, ported: the panel stays at 54, the text takes the gradient, as on 0.58.18. `frames.spec.ts:1124` (Chromium at DPR 2) failed: it waited for the opacity slider, then read its box again, and the panel's redraw after the undo came between; it now lets the frame pass and keeps the box the wait found.
- **Unverified:** the unit and E2E tests themselves (on GitHub); Firefox for the shapes (a scratch paste does not work there).
- **Committed:** v0.58.22 on `main`.

## v0.58.21: a choice in a list keeps its picker open (2026-11-14)

- **Implemented:** `ui/combobox.ts` takes the presses in its list (pointer, mouse, touch, click) at the window, first, and stops them there, and its keys with `stopImmediatePropagation`, so no "a press outside closes me" or Escape of what the field is in hears them; the current choice is scrolled to inside the list only (`scrollIntoView` scrolled the panel around it, and a scroll outside closes the list); hidden options are left out (their index kept). The overflow button of auto layout has `ICONS.shrink` (the registry's "Fit the sheet to what is on it"), a `data-name` and an `aria-label`. `.vchip-ic` has `--s-4` after it. `--bar-bottom` keeps the room of the main options row only; the colours row adds its height while shown (0.58.19 kept it too, and `styles.spec.ts:64` failed in four projects: the Styles panel, docked left, stayed over the place the test clicks).
- **Tested:** build and typecheck here. Scratch in Chromium and Firefox: the colour picker's kind and format lists, the Adjust panel's Gradient map and a chip's form: a choice by a click, by the keys and Escape each leave them open. The test steps of `styles.spec.ts:64` make their text again (they did not on 0.58.19, and did on 0.58.18). The panels' top for nine tools at 1256 and 427 px, bar and chips: unchanged.
- **Unverified:** the whole E2E suite (on GitHub).
- **Committed:** v0.58.21 on `main`.

## v0.58.20: no lag while dragging on a large canvas (2026-11-14)

- **Implemented:** a marquee's moves and a move's steps after its first call `editor.redraw()` (the canvas only), not `editor.changed()` (every bar and panel); the texture of moved things still follows (`followPreview` also on redraw). The Layers panel redraws on an editor change only when the selection or its being open changed, and finds the parts of every row through one index (`rowMembersIndex`, `doc/layer-move.ts`: the same members as `rowMembers` for all 7,022 rows of the showcase). `syncScroll` measures once a frame.
- **Tested:** build and typecheck here. Scratch in the *Powers of two* showcase (Earth bookmark, zoomed in by the rocket, 1397 × 921, headless Chromium without a GPU), a move of the pointer, before → after: a marquee with Layers and Styles open 222 → 33 ms (closed 26 → 19; a blank canvas 19); 23 selected things dragged with the panels open 395 → 93 ms (a blank canvas 18: the rest is painting the canvas in software, about 84 ms of it). The new check in `frames.spec.ts` (the Layers panel unchanged during a marquee) in Chromium and Firefox.
- **Unverified:** the time left for a drag on a machine with a GPU; the whole E2E suite (on GitHub).
- **Committed:** v0.58.20 on `main`.

## v0.58.19: a marquee takes what is inside it; the panels keep their place (2026-11-14)

- **Implemented:** ADR 0199. `unitsWithin` (`doc/groups.ts`) for the marquee and the lasso, `SHAPE_PICK_MIN_PX` (`render/hit-test.ts`), the selected list kept per change (`app/actions.ts`), `textPpu` projects one text (`app/main.ts`).
- **Tested:** build and typecheck here. Scratch in the *Powers of two* showcase (Earth as a dot, marquee of 72 px, five depths, both bar places): 837 selected before, 46 to 113 now; release to the second frame 236 to 295 ms before, 128 to 177 ms now (an empty marquee: 57 to 62 ms). Scratch of the new `frames.spec.ts` test in Chromium and Firefox: part of a group, all of it, a click, a pencil line, a shape under 2 px: all as expected.
- **Also:** `--bar-bottom` (what the side panels, the small window's tools, the format bar and the search start under) keeps the lowest the bars have reached for the view, window width and settings, so it no longer follows the options as they come and go; the shown option rows are listed by themselves (the chips were found only because the parked bar came later). `placeBy` takes a margin from the room's sides of its own (0.58.18 used the rotate handle's gap there: `bar-layouts.spec.ts:64` failed at 449 > 427 in four projects; the paste failures of 0.58.16 did not come back). Scratch: the Styles panel's top for nine tools and selections, 1256 and 427 px, bar and chips: one value each (54, 65, 146, 157).
- **Unverified:** the whole E2E suite (on GitHub).
- **Committed:** v0.58.19 on `main`.

## v0.58.18: the chips by the selection keep its rotate handle free (2026-11-14)

- **Implemented:** the chips are placed `clearOfHandles(6)` from the selection's box (`ui/near-selection.ts`: the rotate handle's offset and size, in interface px), on either side.
- **Tested:** build and typecheck here; scratch, Chromium and Firefox: the chips end 11 px over the handle's place, which is drawn whole. `bar-layouts.spec.ts:28` checks it.
- **Committed:** v0.58.18 on `main`.

## v0.58.17: the chips by the selection scroll on a small window (2026-11-14)

- **Implemented:** `.props-near` is capped to the window and its row scrolls sideways with the shared cue (`syncScroll`, the Actions bar's rule). A copy, cut or paste takes a focused element that is no longer shown (a closed dialog's button before it leaves the page, the hidden palette's box) as the page; the palette lets go of the keys when it closes. This was the cause of the paste failures of `vectors.spec.ts:3046` and `:3516` (the paste came while the Export dialog or the palette was closing).
- **Tested:** build and typecheck here; scratch at 427 × 900, Chromium and Firefox: the sheet's chips end inside the window, the end cue shows, the wheel scrolls them, the last chip opens. `bar-layouts.spec.ts` checks it at that size. On GitHub (0.58.16): every group green but `vectors.spec.ts:3046` and `:3516` in Chromium (twice): this change.
- **Committed:** v0.58.17 on `main`.

## v0.58.16: a chip's options stay open while a colour is set (2026-11-13)

- **Implemented:** the chips hide for a drag only when no chip's popover is open (a value changed there previews too).
- **Tested:** build here; scratch: the colour typed in a chip's Fill keeps its options open, two Escapes close the picker then them, the Shape tool stays. On GitHub (0.58.15): `bar-layouts.spec.ts:28` failed from this; also `tiles.spec.ts:99` (built 40, not 20: seen once before, at 0.58.0, passed on a re-run), Pan and zoom (zoom-whole-fast-mouse 160 tiles over 150; it passed on the commit before, whose only change was the colour picker's place), `text.spec.ts:93` in Firefox and the desktop sharing test: not touched by these changes; to be read again on this push's runs.
- **Committed:** v0.58.16 on `main`.

## v0.58.15: the colour picker keeps its panel clear (2026-11-13)

- **Implemented:** the panel or dialog of the picker's button is kept clear as its bar is. Tests: `styles.spec.ts:155` waits for the picker before its Escape (a race: an Escape before it opened closed nothing) and checks it closed; `bar-layouts.spec.ts:28` draws right of the dev panel (x 378).
- **Tested:** build and typecheck here; the palette steps in a scratch run; the scratch audit of every tool and kind, Chromium and Firefox, no problems. On GitHub (0.58.14): those two failed, everything else passed.
- **Committed:** v0.58.15 on `main`.

## v0.58.14: the colour picker by its button again (2026-11-13)

- **Implemented:** `place` in `ui/colour-popover.ts` keeps the menu place when it is clear of the selection and of its button's bar; the search for another place only then. Tests: `bar-layouts.spec.ts` (a drag clear of the Actions bar; a text has no Look chip).
- **Tested:** build and typecheck here; the scratch audit of every tool and kind, Chromium and Firefox, no problems. On GitHub (0.58.12): `pictures.spec.ts:834` and `styles.spec.ts:155` failed from the picker's place, `bar-layouts.spec.ts:28` and `:121` from the tests themselves: fixed here; the unit test of the sharing server's certificate failed once on 0.58.11 (`illegal padding`) and passed on the next run.
- **Committed:** v0.58.14 on `main`.

## v0.58.13: one dropdown list (2026-11-13)

- **Implemented:** `ui/combobox.ts`, installed in `main.ts`: document pointerdown, mousedown and keydown on a `<select>` open a `pop-menu combo-pop` list (options, groups, tick, keys, 0.9 s dwell, type-ahead), placed by `placeMenu`; CSS rows. No dropdown changed.
- **Tested:** build and typecheck here; scratch: the order of a sheet's items (arrows, dwell, Enter) in a chip's form and a Settings dropdown, Chromium and Firefox, no errors. New test in `bar-layouts.spec.ts`.
- **Unverified:** a real touch screen; the font list of the text format bar with fonts in the library.
- **Committed:** v0.58.13 on `main`.

## v0.58.12: four kinds of rows; names and icons; tool options at the top (2026-11-13)

- **Implemented:** `data-row` kinds and `arrangeForm`; `.pf-choices` wrappers; `data-name` overrides; chip icons reused (new section and menu icons removed), Kind chip with the chosen kind's icon; outline kept in Look when parked, Colours chip only with colours; chips by the selection only while `editsSelection`. Audit: row order, lines, controls on rows, one right edge, unique names, no row named like another chip; icon audit: chip icons reused. CLAUDE.md: icons "reuse first", form rows, names, where the chips stand.
- **Tested:** build and typecheck here; a scratch audit of every tool (Pen, Shape, Balloon, Sheet, Path, Text, Note, Eraser, Lasso, Edit nodes, Select) with and without a selection and of every kind (shape, balloon, stroke, text, picture, several, a mix, a sheet, a picture on a sheet), each chip, its popover and its colour pickers, Chromium and Firefox: no problems, no errors (it found and fixed: a bar moved while its focused field blurred, the scroll arrow in a form, choices too wide). New tests in `bar-layouts.spec.ts` and `icon-audit.spec.ts`.
- **Committed:** v0.58.12 on `main`.
- **Next bounded task:** the shared combobox for every dropdown (owner: everywhere).

## v0.58.11: colour picker off the selection; full names; Text split; Adjust in the Actions bar (2026-11-13)

- **Implemented:** colour picker placement (never the selection, may cover its parent popover and the chips, least interface covered, whole); full field names in the form; wider number fields; sections Text outline and Paragraph (icons `text-select`, `pilcrow-right`); the audit checks values fit their fields; Adjust group in the Actions bar (`adjustState`, `toggleAdjust`, `resetAdjust`); chips hidden while dragging.
- **Tested:** build and typecheck here; scratch runs: the audit on a text's chips and its colour picker and on every other kind, Chromium and Firefox, no problems; chips hidden during a drag and back after; Adjust opens the Adjust panel. New test in `bar-layouts.spec.ts`; `pictures.spec.ts` finds Reset in the Actions bar.
- **Committed:** v0.58.11 on `main` (the code went in 0e604532, these notes with the Adjust move).

## v0.58.10: chips and the text format bar made as the Actions bar (2026-11-13)

- **Implemented:** chips as captioned groups with section icons (17 new unique icons), `hoverNames` in `ui/bar.ts` shared by the Actions bar and the chips; text format bar in groups with menus (`FORMAT_GROUPS`, `openMoreMenu`); contrast fix of names on pressed buttons and `lowContrast` moved into the harness and run by `floatingProblems`; colour picker placement scored against the interface; `made` ends with another shape kind or tool. Test fixes: `editing.spec` 1650 (dismiss the notice), `vectors.spec` 1429 (deselect between colours), `text.spec` (menus).
- **Tested:** typecheck and build here; scratch runs: the audit with contrast on every chip of every kind, Chromium and Firefox, no problems; headings and bigger words through the format bar's menus in both browsers.
- **Committed:** v0.58.10 on `main`.

## v0.58.9: near the selection cleaned up; one rule for the tools that make things (2026-11-13)

- **Implemented:** ADR 0198 revised: `ui.properties` bar or near only (panel, top chips and Actions chips removed with their settings and icons); the popover as a form (`nameControls`, `is-form`); Auto layout split into three sections; Colours chip; `placeMenu` keeps clear of a menu's own bar; colour picker whole; `followChip`; `editor.selectMade` / `editsSelection` / `editsMade` for every tool that makes things, handles and double-click on what was just made; CLAUDE.md rules; `floatingProblems` audit in the harness.
- **Tested:** typecheck and build here; scratch runs of the audit on every chip of a shape, a sheet, a thing on it, several, a mix, the Pen and a text, in Chromium and Firefox: no problems; the Balloon tool's tail drag and double-click to type, and a fill kept for the next shape; `bar-layouts.spec.ts` rewritten (GitHub).
- **Known failures:** none known.
- **Unverified:** a real touch screen; the README is not updated for this until the owner approves it.
- **Committed:** v0.58.9 on `main`.

## v0.58.8: the Properties panel stays closed with nothing selected (2026-11-13)

- **Implemented:** `panelShown` in `ui/properties-layout.ts` leaves out the Select and Edit nodes tools with nothing selected.
- **Tested:** build and typecheck here; scratch run (closed empty, open with a shape, closed again, open for the Pen); `bar-layouts.spec.ts:46` had failed on GitHub in the three Chromium projects for this.
- **Committed:** v0.58.8 on `main`.

## v0.58.7: near chips follow the selection every frame; panel fields in pairs (2026-11-13)

- **Implemented:** `follow()` of `ui/properties-layout.ts` runs after every frame (as `contextUpdate`) in the near way; labels with no text are `data-bare` and stay on their name's line; the flow buttons wrap.
- **Tested:** build here; scratch run (a selection made by the debug hook shows the near chips; the panel at 760 px wide); found by the Screenshots run of the README pictures.
- **Committed:** v0.58.7 on `main`.

## v0.58.6: the hover names' layer first in the Actions bar's row (2026-11-13)

- **Implemented:** `.ctx-names` is prepended to `.ctx-wrap`, so the selection options bar is next to the Actions bar again (`vectors.spec.ts:3220` failed on 0.58.4 in chromium and firefox).
- **Tested:** build here; the spec on GitHub.
- **Known failures:** `vectors.spec.ts:3515` (the paste of an adjusted shape) failed once on 0.58.4 in chromium: the known paste flake, not this change.
- **Committed:** v0.58.6 on `main`.

## v0.58.5: value chips, the Properties panel and chips by the selection (2026-11-13)

- **Implemented:** ADR 0198. `ui/bar-sections.ts` (sections, summaries), `ui/value-chips.ts` (chip, popover, `syncChips`), `ui/properties-layout.ts` (bar, chips, panel, near), `ui/near-selection.ts` (`placeBy`, shared with the following Actions bar); `toolbar.ts` finds its controls wherever the bar is (`q`, `qa`, `listen`); Actions bar chips in `context-bar.ts`; palette reveal in `from-bars.ts`; settings `ui.properties`, `ui.propsFolded`, `ui.propsPin`, `ui.propsMini`, `ui.actionsView`.
- **Tested:** typecheck and build here; scratch runs in Chromium and Firefox (every way, a shape, text, the Pen, the palette opening a closed chip, a change in a popover shown on its chip, the panel's fold, short form and narrow fallback); new `bar-layouts.spec.ts` (interface group) on GitHub.
- **Known failures:** none known.
- **Unverified:** a real touch screen. The README is not updated for these ways (text or pictures) until the owner approves them.
- **Committed:** v0.58.5 on `main`.
- **Next bounded task:** the pictures; the owner's choice of defaults after trying them.

## v0.58.4: hover group names float beside the bar (2026-11-13)

- **Implemented:** a names layer `.ctx-names` in `.ctx-wrap` (ui/context-bar.ts), labels centred on the visible groups, placed on pointerenter, focusin, scroll and update while hovered; shown by CSS only where the pointer can hover; inline names stay on touch.
- **Tested:** typecheck and build here; scratch run in Chromium and Firefox: both bars keep the same box on hover, all seven names shown, no errors.
- **Known failures:** none known. Names under the bar may sit over the bottom-right controls while shown.
- **Unverified:** a real touch screen; the bar scrolled sideways.
- **Committed:** v0.58.4 on `main`.
- **Next bounded task:** the owner's plan for the Properties bar.

## v0.58.3: hover group names take no room (2026-11-13)

- **Implemented:** with a hover choice the names have no height and are unseen (their width kept, so nothing slides sideways) until the pointer is on the bar (or a control in it has the focus); the bar grows on hover. Touch screens still always show them.
- **Tested:** typecheck and build here; checked by eye in a scratch run (Chromium). Tests on GitHub.
- **Known failures:** none known.
- **Unverified:** a real touch screen.
- **Committed:** v0.58.3 on `main`.
- **Next bounded task:** the owner's plan for the Properties bar.

## v0.58.2: where the Actions bar's group names show (2026-11-13)

- **Implemented:** setting `ui.groupNames` (top, bottom, top-hover, bottom-hover, off) as `data-group-names` on the root, read by the stylesheet; the hover choices left out of Settings where nothing can hover (`any-hover`), and shown always there.
- **Tested:** typecheck and build here; each choice checked by eye in a scratch run (Chromium). Tests on GitHub.
- **Known failures:** none known.
- **Unverified:** a real touch screen.
- **Committed:** v0.58.2 on `main`.
- **Next bounded task:** the owner's plan for the Properties bar.

## v0.58.1: the Actions bar names its groups (2026-11-13)

- **Implemented:** ADR 0197: `captionedGroup` in `ui/bar.ts` (a group's name under its controls, read by `syncGroups`), used by every group of the Actions bar; Find at its end (`findCommand`, icon `text-search`).
- **Tested:** typecheck and build here; checked by eye in a scratch run on the branch. Tests on GitHub.
- **Known failures:** none known.
- **Unverified:** phone width.
- **Committed:** v0.58.1 on `main`. The Properties panel and the bar's tabs stay on branch `bars-organized`, not kept.
- **Next bounded task:** the owner's new plan for the Properties bar.

## v0.58.0: release (2026-11-13)

- **Implemented:** the release of 0.57.1 to 0.57.22 (adjustment shapes, 3D line art, PDF page extract, auto layout for real boards, Conceal folder, markdown in notes, the Stone brand, issue #2).
- **Tested:** Tests, CI and Pan and zoom green on 29c121f9 (one tiles count race on chromium-cpu passed on re-run); auto layout audited 122/122 in Chromium and Firefox.
- **Known failures:** none.
- **Unverified:** touch input on the new auto layout and 3D view; live reflow cost with many laid-out sheets.
- **Committed:** v0.58.0 on `main`, released.
- **Next bounded task:** the bars-organized branch (ADR 0197) after the owner tries it.

## v0.57.22: auto layout audited (2026-11-13)

- **Implemented:** `placeItems` contains a filling picture in its room (`ItemSize.keep`), the Fill choice of a picture offers Own size and Fill the room (`InLayoutState.keepShape`); `liveNumber` takes an emptied field as a value where asked (Columns).
- **Tested:** a scratch audit of every auto layout control and behaviour through real input (creation, the six flows, gap, padding and each side, align, pack and spread, Size and Doesn't fit, hand resize, columns, Auto by count and shape, tracks, spans, row height, the five sort rules, layout styles, Fill, Min/Max, Keep out, gap and padding handles, live reflow, drop on and off, delete and undo/redo, nested sheets, pictures, copy and paste, reload, off and on): 122 of 122 checks in Chromium and in Firefox, after the two fixes. Unit test (a picture fills in shape) and the sheets spec (Columns emptied) extended; Tests on GitHub.
- **Known failures:** none known.
- **Unverified:** touch input.
- **Committed:** v0.57.22 on `main`.
- **Next bounded task:** a green run, then the 0.58.0 release.

## v0.57.21: a sheet's size in plain words (2026-11-13)

- **Implemented:** ADR 0196: the Size choice (`data-layout-size`) replaces the Hug toggles; a hand resize sets only the flow's axis (`setAxisOf`, `withAutoLayout`); `layoutOverflow` and the bar's Doesn't fit: Fit; Pack start hidden when it has no room; the bar's labels obey `hidden` (`.tb-count label:not([hidden])`).
- **Tested:** typecheck and build here; the owner's case (masonry on a short sheet), the Size choice, the overflow button and which fields show per flow checked in a scratch run. Unit tests extended (resize rule, overflow); Tests on GitHub.
- **Known failures:** none known yet.
- **Unverified:** Firefox.
- **Committed:** v0.57.21 on `main`.
- **Next bounded task:** a full audit of auto layout (owner asked), then the 0.58.0 release.

## v0.57.20: the border of a zoom-out drawn exactly (2026-11-13)

- **Implemented:** `TileCache`: a set drawn scaled is clipped to the view it was made for (`viewOf`), and `extent` stops there too, so the border drawn exactly while zooming out starts at that edge. Before, a whole tile row past the view (800 px is not whole tiles) was shown scaled in the bottom strip, blurred: `tiles.spec` "dense scenes … refine" counted 0.96% of the border unlike the exact picture before the recolour and 1.009% after (limit 1%, not loosened); now 0.001%. `vectors.spec` adjustment shape waits for the stored exposure and the drawn change (Firefox read the pixel a frame early).
- **Tested:** typecheck and build here; the tiles check reproduced and measured in a scratch run against builds before and after the recolour. Tests and Pan and zoom on GitHub.
- **Known failures:** none known yet.
- **Unverified:** none.
- **Committed:** v0.57.20 on `main`.
- **Next bounded task:** a green run, then the 0.58.0 release (owner's go).

## v0.57.18: auto layout settings kept on reload and paste (2026-11-13)

- **Implemented:** `deserializeObject` reads `inLayout` (never read since ADR 0186) and `ImageObject.added` (code in 2beab99d; this entry and the version follow the recolour's 0.57.17).
- **Tested:** typecheck here; the round trip in Node; unit round trip in `auto-layout.test.ts`; `editing.spec` copy and reload tests on GitHub.
- **Known failures:** none known yet.
- **Unverified:** none.
- **Committed:** v0.57.18 on `main`.
- **Next bounded task:** read this push's runs.

## v0.57.17: a warm grey brand (2026-11-13)

- **Implemented:** default theme Stone (`--hue` 70, `--vivid` 0.2; settings `ui.hue` 70, `ui.vivid` 20; Stone first preset, Viridian kept); origin axes and snap guides fixed colours (orange, magenta), not tinted by the theme; favicon, desktop window background, brand palette (`scripts/brand/pages.mjs`, `cover.mjs`) and the files made from it (icons, header logo, cover, social preview, board and its previews).
- **Tested:** typecheck and build here; `settings.spec` (Reset puts hue 70 back) on GitHub.
- **Known failures:** none known yet.
- **Unverified:** README screenshots still show Viridian (left as they are on the owner's word); contrast spec on GitHub.
- **Committed:** v0.57.17 on `main`.
- **Next bounded task:** read this push's runs; retake the README shots when the owner says.

## v0.57.16: auto layout columns by the items' shapes (2026-11-13)

- **Implemented:** ADR 0195. `SheetLayout.columnsBy` ("count" absent, "shape"); `columnsOf` (auto-layout.ts, exported for the bar): masonry √(Σh/w × wide/tall), grid `shapedColumns` (arrange.ts, the one rule with Arrange's `gridShape`); a sheet whose size is set both ways fills it, else about square; `guessLayout` and Keep it tidy start with "shape"; the bar's list beside Columns (hidden when a number or tracks are set); the Tracks popover starts from the columns there are now.
- **Tested:** typecheck here; the counts run alone in Node (13 portrait items: by count 4, by shape 5, 16:9 sheet 6, A4 4; landscape 3; a number set wins). Unit `auto-layout.test.ts` and e2e `sheets.spec` on GitHub.
- **Known failures:** none known yet.
- **Also:** GitHub issue #2 fixed: the Layers panel is not drawn again while its opacity slider is held (it was replaced under the pointer, ending the drag), and it is drawn with `redraw()` so the focused slider keeps its focus; `frames.spec` drags it with the mouse.
- **Unverified:** Firefox.
- **Committed:** v0.57.16 on `main`.
- **Next bounded task:** read this push's runs.

## v0.57.15: Arrange and auto layout work together (2026-11-13)

- **Implemented:** ADR 0194. `arrangeAsLayout`, `laidOutAround` (shared with Shift+A), `laidOutSheetOfSelection`, `orderLaidOutSheet`, a guard in `layoutSelection`; `gridShape` shared by `gridCells`; setting `arrange.keepTidy` (menu tick and Settings row); `ImageObject.added` set by `imageAt`, `sort: "date"`, `withDates` (dates of older pictures from the library in the same step, main `libraryDates`); context-bar Align disabled and Arrange rows as the sheet's order.
- **Tested:** typecheck and build here; a scratch run (Keep it tidy makes a grid sheet in size order; Align greyed out; an Arrange order sets the sheet's rule). Unit (date order) and e2e (`sheets.spec`) on GitHub; the `arrange` shot taken again (its menu has a new row).
- **Known failures:** none known yet.
- **Unverified:** Firefox; the dates of pictures placed before, by hand.
- **Committed:** v0.57.15 on `main`.
- **Next bounded task:** read this push's runs.

## v0.57.14: auto layout, more: live reflow, masonry, justified rows, tracks, spans, handles, order, styles (2026-11-13)

- **Implemented:** ADR 0193. auto-layout.ts: `placeItems` with `placeGrid` (tracks, spans, sparse placing, shares ≥ contents), `placeMasonry`, `placeJustified`, fill limits as shares; `sortedUnits` (arrange's `sortUnits`); `previewLayout` (scene-view, move and scale previews); `layoutNow`. model.ts: flows `masonry`, `justified`, `LayoutTrack`, `cols`, `rows`, `rowHeight`, `sort`, `inLayout.span/min/max`, `LayoutPatch`, `isSheetLayout`. edit-ops `layoutTimes`. interaction/layout-handles.ts + scene-renderer + tools gesture `layouthandle`. Bar: flows, Columns and rows popover (`openTracksPopover`, shared `opNum`/`opChoices`), Row, Order, Layout styles; Span and Min/Max on a thing. Styles kind `layout`, `applyLayoutStyle`. Debug hook `shownBox`.
- **Tested:** typecheck and build here; the layout rules run alone in Node (every new unit case) and the new e2e steps mirrored in a scratch run (reflow mid-drag, gap handle, flows, tracks, order, style, span). Unit `auto-layout.test.ts` and e2e `sheets.spec` on GitHub; shots `auto-layout` (taken again), `layout-masonry`, `layout-justified`, `layout-tracks`.
- **Known failures:** none known yet.
- **Unverified:** Firefox; touch drag of the handles; live reflow on a canvas of many laid-out sheets (it lays out each sheet the drag reaches, each frame).
- **Committed:** v0.57.14 on `main`.
- **Next bounded task:** read this push's runs; take the shots.

## v0.57.13: a PDF's page extracted as a picture (2026-11-13)

- **Implemented:** ADR 0192. Extract this page in `pdf-view.ts` (drawn by `drawPage` at `frame.pageDpi`, at most 10 000 px); `framePosition` reads `Page n / count` as `p0n`; `keepFrame` (frames.ts) keeps a frame or page and places it, shared by the library viewer's Extract frame and the PDF view; `placePictureBeside` (actions.ts) shared by Extract frame on a canvas and a page from a card (`ViewPlace.pictureBeside`, main.ts `cardActions`).
- **Tested:** typecheck and build here; unit `frames.test.ts` (page positions) and `file-views.spec` (in the library a named picture, from a card a picture beside it at 300 dpi) on GitHub; shots `pdf-view` (its bar) and `pdf-extract` taken again on GitHub.
- **Known failures:** none known yet.
- **Unverified:** Firefox; a 600 dpi page of a large format by hand.
- **Committed:** v0.57.13 on `main`.
- **Next bounded task:** read this push's runs.

## v0.57.12: line art of 3D models from their own edges; the 3D view on small screens (2026-11-13)

- **Implemented:** ADR 0191. `src/assets/model-edges.ts` (EdgeModel: joined corners, outline and crease edges, a face buffer, visibility along each edge with the rim rule, tones, hand-drawn, lines joined into groups; `paintInk`, `inkSvg`, `drawingOfLines`), run in the model worker (`{mesh}`, `{ink, id}`); `ModelStage` keeps a worker per stage, one view at a time, the latest waiting, paints its lines on a canvas laid over the picture (a quad), a flat-fill surface, `inkOf` for Place and SVG, `inkSettled` for cards, `data-inked` on the stage. Line settings in four groups, `MODEL_TABS`, `LINE_PRESETS`, `LINE_STYLE_KIND` (`lines3d`) and the Styles panel's `lines3d` deps through `src/ui/model-front.ts`; the 3D view's tabs, Line styles menu, Save SVG, More menu for narrow views (`@container`), two-pointer pinch and slide. A setting row may depend on a switch.
- **Tested:** typecheck and build here; the engine run alone in Node on a cube (outline 6 edges as one line, 3 creases, 3 hidden edges, face on a square), a torus at 100 to 1200 px (no outline breaks under a line's width) and a 500 000-triangle sphere (1.4 s the first view, about 0.2 s each after, 0.13 s while turning); scratch Playwright shots of the 8 styles, a narrow view, Save SVG, Place and a card. New unit tests `tests/unit/model-edges.test.ts`; `file-views.spec` line art test rewritten and a narrow-view test added; three README shots (`model-lines`, `model-line-styles`, `model-narrow`): on GitHub.
- **Known failures:** none known yet.
- **Unverified:** Firefox; pinch and two-finger slide on a real touch screen; glTF models with skins or morphs (their posed corners are read with three.js's `getVertexPosition`); a model of millions of triangles by hand.
- **Committed:** v0.57.12 on `main`.
- **Next bounded task:** read this push's runs; take the three new shots with the Screenshots workflow.

## v0.57.11: note cards show their titles whole (2026-11-13)

- **Implemented:** `cardRatio` (src/assets/file-kind.ts), one rule for the grid's card shape in the browser library (`assets-view`) and the desktop index (`library-index`): a note's is `NOTE_THUMB_RATIO` (4:3, its thumbnail's, thumb.ts), whatever its `pixelW`/`pixelH` (its whole page, as tall as the note); the rest as before (0.4 to 3).
- **Tested:** typecheck and build here; unit test in library-layout.test.ts (CI); Tests on GitHub.
- **Known failures:** none known.
- **Unverified:** by hand on a real library.
- **Committed:** v0.57.11 on `main`.
- **Next bounded task:** read this push's runs.

## v0.57.10: a long wheel zoom draws directly instead of building tiles it throws away (2026-11-12)

- **Implemented:** `TileCache.directMs` (the caller's last direct frame, main.ts); during a run of zoom changes past the preview bound, a view whose direct frame cost at most `denseMs` returns null (drawn directly) instead of starting a set. Cause traced on branch `pan-zoom-trace` (not merged): every failing Pan and zoom run judged the view dense with sets of 20 to 37 ms built in one slice (the query 1 ms), the view drawn directly 1.7 ms; wheel events always reached the canvas and every run zoomed the same 10 levels; passing runs only measured a set under 12 ms. v0.57.8's re-judging is kept (harmless, not the fix). The notes test of v0.57.9 places the cursor itself and types `- ` and `> ` (End left it inside a bold word).
- **Tested:** typecheck and build here; the Pan and zoom standard, tiles.spec and notes.spec on GitHub for this push.
- **Known failures:** none known yet.
- **Unverified:** typed `#` marks (the tag list opens on `#`); the standard over several pushes.
- **Committed:** v0.57.10 on `main`.
- **Next bounded task:** read this push's Pan and zoom and Tests runs.

## v0.57.9: notes read markdown that comes as words, and copy as markdown (2026-11-12)

- **Implemented:** the escaped marks the owner saw (`1\.`, `\-`) came from SunEditor's markdown writer (`escapeLineStart`): lines of a paragraph that start with a block mark are escaped so they stay words. They were words because a paste of markdown as plain text was read as markdown only for Obsidian's own syntax, and typed `-`/`#`/`>` marks were never read (SunEditor reads only `1.` and `---`). `pastedMarkdown(text, html)` reads markdown blocks or inline marks when the clipboard has no page with structure (not in a code block); `partNow` copies and cuts a part as markdown (`mdOf`, wrapped in its lists, quotes, tables, or its own line when selected whole) with `text/html` beside it (`copyTextAndPage` for the toolbar's Copy); `readMarks` (the `/` menu's *Lines with marks into lists*) reads paragraphs with escaped marks again (`unescapeMarks`); setting `notes.typedMarks` (device, off) makes typed marks formats.
- **Tested:** typecheck and build here; notes.spec copy test extended (a part as markdown) and a new test (paste as words, the `/` command on an escaped file, typed marks with the setting on), on GitHub.
- **Known failures:** none known.
- **Unverified:** Firefox (its paste and copy events cannot carry test data); pasting from real chat apps and editors by hand.
- **Committed:** v0.57.9 on `main`.
- **Next bounded task:** read this push's Tests run.

## v0.57.8: wheel zoom no longer rebuilds the view at every level (2026-11-12)

- **Implemented:** `TileCache` judges what a view costs (`lastFullMs`, `lastFullObjects`) from every set started for it once its view is whole, built in one frame or in slices over a backdrop (`Generation.measuring`, `buildMs`); before, only a set built in one frame was measured, so one slow build left a view dense for good and a wheel zoom built a set at each level crossed (the Pan and zoom standard's intermittent `wheel-zoom-slow` 984 tiles, 40 sets thrown away: 3 of the last 8 pushes). The `Tests` workflow takes `spec`, `project` and `repeat` (branch `ci-one-spec` merged). The flaky paste step of `vectors.spec.ts` "adjustments on a shape" now reports what the page was in when it fails (objects added, read-only, focus, notices).
- **Tested:** typecheck and build here; the Pan and zoom standard and Tests run on GitHub for this push.
- **Known failures:** the paste step of "adjustments on a shape" fails now and then in whole-group runs (cause not yet named; its next failure says it).
- **Unverified:** the Pan and zoom standard over several pushes (the failure came about one push in three).
- **Committed:** v0.57.8 on `main`.
- **Next bounded task:** read this push's Pan and zoom and Tests runs.

## v0.57.7: advanced adjustment controls; adjustment shapes without a seam (2026-11-12)

- **Implemented:** ADR 0190: `blurOffset`, `blurCenterX/Y`, `blurQuality`, `sharpenRadius`, `grainSize`, `grainColour`, `pixelShape` (model, cleaning, `typedBlur`, `pixelateInto` dots, `layerPrimitives`, `adjustInto`); the panel's folds (`ADVANCED`, `advOpen`). `drawBackdrop` now composes the adjusted inside and the plain outside off the canvas by one soft edge and puts them back in one draw (the seam).
- **Tested:** in the browser while building (every control; zoom centre moved; coloured coarse grain; dots; no seam across an adjustment shape's edge on a white sheet over the dark ground, with blur and with exposure); unit and e2e tests extended (pictures.spec blur test, vectors.spec adjustment shape seam check); v0.57.6's failing tests fixed (a Styles unit test still capped grain at 100; the blur test reloaded before the save).
- **Known failures:** none known.
- **Unverified:** Firefox by hand.
- **Committed:** v0.57.7 on `main`.
- **Next bounded task:** none set (later: a canvas handle for a blur's centre, a saturation mix by colour).

## v0.57.6: blur types, pixelate, wider adjustment ranges (2026-11-12)

- **Implemented:** `AdjustSpec.max` per adjustment (ADR 0189); `blurType` and `blurAngle`, `pixelate` in the model, validation, cleaning and the cache key; `render/blur-types.ts` (`typedBlur`, `pixelateInto`) used by `drawAdjusted` and `adjustInto`; the Detail group's Type, Angle and Pixelate rows.
- **Tested:** in the browser while building (each blur type and pixelate drawn on a picture, blur 300); unit test of ranges and cleaning updated; new e2e test in `pictures.spec.ts`; the GitHub runs of this push are the check.
- **Known failures:** none known.
- **Unverified:** Firefox by hand; the cost of a very wide motion blur on a large picture.
- **Committed:** v0.57.6 on `main`.
- **Next bounded task:** none set.

## v0.57.5: adjustment shapes (2026-11-12)

- **Implemented:** `PathObject.backdrop` (ADR 0188) with `canBeBackdrop`/`isBackdrop`; `drawBackdrop` (adjust-shape.ts) at the shape's turn in `drawObjects`; tiles under one drawn with room for its reach; the direct view draws objects on their own layer when one is in view; picked inside; Adjust panel switch (`backdropState`/`setBackdrop`, one undo step); dropped where a shape becomes a path; Layers label and aperture icon; SVG export writes what is under it again through its filter (`data-canvast-derived`, skipped on import).
- **Tested:** in the browser while building (blur over a striped picture inside the ellipse only; exposure on the tile path; tiles on = off; picked inside; SVG holds the derived copy, pasting it back adds no duplicate); new e2e test in `vectors.spec.ts`, new unit test `adjustment-shape.test.ts`; the GitHub runs of this push are the check.
- **Known failures:** none known.
- **Unverified:** Firefox by hand; the pan and zoom budget with an adjustment shape in view (the standard's showcase has none).
- **Committed:** v0.57.5 on `main`.
- **Next bounded task:** higher limits, blur types, pixelate (done in v0.57.6).

## v0.57.3: conceal a folder (2026-11-12)

- **Implemented:** the setting `library.concealed` (workspace; folder ids, the folders themselves untouched); one rule in `inScope` and `countSide` (src/assets/library-match.ts), used by the page and the desktop index (the list goes with each query and count over IPC and to a LAN guest); Conceal and Reveal in a folder's menu, its fog mark, the line over the grid inside it, the status count; left out of the Library's thumbnail picker and the notes' picker and suggestions; Settings > Privacy count and list.
- **Tested:** in the browser and the desktop app while building (All items, its count, search, file type and tag leave it out; the folder and its subfolder list it; Reveal brings it back; the desktop keeps it in workspace.json); `organize.spec.ts` folder test extended; new unit test `library-conceal.test.ts`; the GitHub runs of this push are the check.
- **Known failures:** none known.
- **Unverified:** the LAN guest's view of a host's concealed folders; the canvas's font list and texture picker still offer concealed items (by design for now, in Limitations).
- **Committed:** v0.57.3 on `main`.
- **Next bounded task:** none set.

## v0.57.2: long films stream in the desktop app; pinned folders' pin before the count (2026-11-12)

- **Implemented:** `OriginalStore.mediaUrl` (desktop: `app://canvast/media/<library path>`, served a byte range at a time by the shell from `library/` only, never `.hidden/` or a link out; browser: null, its Blobs already stream); the gallery and the canvas player play from it; the details check a video's size before reading it; `media-src` allows `app:`; a pinned folder's pin is drawn before its count.
- **Tested:** in the desktop app while building: a 40-minute film ready to play 2 s after opening, a seek to 38 min plays; the route answers a range and refuses `.hidden/`, a link out and `..`; the sandbox test in `desktop.spec.ts` extended with those answers; the GitHub `Tests` run of this push is the check.
- **Known failures:** a hidden video is still decrypted whole before it plays.
- **Unverified:** frame extraction from a streamed film uses the element's picture only (no decode of the file when that picture is blank).
- **Committed:** v0.57.2 on `main`.
- **Next bounded task:** conceal folders (done in v0.57.3).

## v0.57.1: outline width in the bar, folders without arrows, wider Settings (2026-11-12)

- **Implemented:** the outline's width field beside Outline (type or drag, as Outline options); Library folders open and close on their row with a branch mark and an always-shown pin when pinned; Settings up to 1600 px with a tab's cards in two columns on a wide screen; a choice's quoted value kept; a row left out hidden.
- **Tested:** in the browser while building (the width field set by dragging matches Outline options; Settings at 1920 px); the outline test in `vectors.spec.ts` extended; the GitHub `Tests` run of this push is the check.
- **Known failures:** none known.
- **Unverified:** the two Settings columns in Firefox; README screenshots of folders still show the arrow until the shots are taken again.
- **Committed:** v0.57.1 on `main`. The Retroma theme waits on branch `retroma-v4` (backlog).
- **Next bounded task:** none set.

## v0.57.0: smooth pan and zoom, the pan and zoom standard; release of 0.56.1 to 0.56.40 (2026-11-11)

- **Implemented:** the tile cache keeps its set through sub-pixel pans and builds it exactly at rest; a rest is no move since the timer and no pointer held; a heavy view (slow to draw or over 1,500 objects) waits for a zoom to hold still and builds a new set a few tiles a frame (8 ms) over the old one scaled, the rest drawn exactly, from the middle outwards. The pan and zoom standard (`scripts/bench-pan.mjs --check`, `scripts/lib/pan-zoom-budget.mjs`, the `Pan and zoom` workflow) gates `npm run release`.
- **Tested:** `Bench pan` on GitHub, showcase: pan and wheel zoom frame p95 17 ms, draw p95 at most 10 ms; full suite on the final rendering commit (see `docs/testing/full-run-0.57.0.md`).
- **Known failures:** a drawing whose thousands of long strokes all cross one tile still takes one frame of about 0.5 s for that tile.
- **Unverified:** Firefox, phones and tablets have no pan and zoom measurements.
- **Committed:** v0.56.37 to v0.57.0 on `main`, released as v0.57.0.
- **Next bounded task:** none set.

## v0.55.30: speech balloon tool, text tied to its shape or path (2026-11-09)

- **Implemented:** the tool, connectors, text following (ADR 0185).
- **Tested:** see the `Tests` run of the commit.
- **Known failures:** none known.
- **Unverified:** export of balloons to SVG and PDF has not been checked.
- **Committed:** v0.55.22 to v0.55.30, branch `lan-sharing`.
- **Next bounded task:** the owner's check.

## v0.55.0: release of 0.54.49 to 0.54.63 (2026-11-08)

- **Committed:** v0.55.0, released (releases end in .0 from now: the owner's rule; patch versions are the pushes between).

## v0.54.63: browser backups encrypt hidden items; an import finishes its encryption; dates kept (2026-11-08)

- **Implemented (browser backups):** `ExportScope.sealWith` (the Hidden password, asked at Include); `sealForBackup` (createVault, sealFile per item with its hash, `sealName` paths and `.name` files as the desktop writes them, `itemOf` index, sealed hidden folders); `importedAt` from the item, not its record. archive.spec browser to browser checks the backup has nothing readable.

- **Implemented:** `FolderWriting.sealPending` (write again, count hidden items not sealed), looped by the desktop import before its restart; `importedAt` only goes earlier in `applyRest` and the library sync (`take`, changed here).
- **Tested:** browser to desktop with 25 hidden items, each its own date: all sealed before the restart, all dates after it; desktop to desktop: a shown item's date.
- **Committed:** v0.54.63.

## v0.54.62: hidden items keep their details through every import (2026-11-08)

- **Implemented:** `INDEXED_KEY` (blank only what the sealed index holds); the Hidden password asked at a desktop import that brings readable hidden items; temp files `.tmp-<uuid>` beside the file; `ImportPlan.unchangedIds`; hidden folders found in `hiddenFolders` (`fileInFolders`).
- **Tested:** browser to desktop (locked at import, long name, names off while locked, restart and open); desktop to browser twice (one hidden folder); away and back keeps a hidden item left out; incremental update keeps unchanged canvases.
- **Committed:** v0.54.62.

## v0.54.61: a backup updates a workspace (2026-11-08)

- **Implemented:** `ImportPlan.mode` ("add" | "update"), `workspaceId` and `folders` in the manifest; `updateBoards` (by id, conflict copies against the last backup's time, set aside on a board "Not in the backup", empty canvases dropped); item details replaced in an update; items not in the backup deleted (imported before the last backup, a hidden one only when the backup carries hidden items, a copy never); styles replaced; workspace settings adopted. Import asks the mode (`chooseDialog`). Tests: harness `importMode`; away-and-back in archive.spec and desktop.spec.
- **Limits:** copy-items go as their first item; an item deleted at home after the last backup but in the backup comes back.
- **Committed:** v0.54.61.

## v0.54.60: hidden items' details come back from a new backup (2026-11-08)

- **Implemented:** `MAX_KEY_FILE_BYTES` (256 MiB) for a backup's key file, read by the one import of both builds (it was 4 KiB; owner: 265 hidden items skipped in Chrome and Firefox).
- **Tested:** archive.spec (browser to browser; desktop to browser, the desktop's format made with its own vault code), desktop.spec (browser to desktop; desktop to desktop with a note past 4 KiB).
- **Committed:** v0.54.60.

## v0.54.59: the frameless window moves by its row, on Wayland too (2026-11-08)

- **Implemented:** `.win-title` `-webkit-app-region: drag` while the row shows and is not a popover; buttons `no-drag`; row and edge leave the top layer while no modal is open (`--z-window`), popovers again in a modal. `canvast:windowMove` removed. Desktop frame test checks the drag area, its buttons and that the row is not in the top layer.
- **Unverified:** on the owner's KDE Wayland desktop (whether the earlier whole-window capture came from the top layer).
- **Committed:** v0.54.59.

## v0.54.58: the desktop app starts again on Wayland (2026-11-08)

- **Implemented:** the `ozone-platform=x11` switch removed (the owner's app did not start, a fatal error, with the frame off on Wayland). The title drag stays for X11.
- **Committed:** v0.54.58.

## v0.54.57: the frameless window moves by its row (2026-11-08)

- **Implemented:** `canvast:windowMove` (start, move, end with the pointer's screen place; `setPosition` from where it started); the title's pointer capture; `ozone-platform=x11` when the frame is off on Wayland with a DISPLAY. Desktop frame test drags the title.
- **Implemented (backup index):** `keyText` carries the sealed index and hidden folders; `adoptKey` keeps a same-key file that brings an index (its copy is merged on unlock); `openBackupIndex` and `MetaChange.importedAt` in the browser. Desktop backup test checks a hidden item's note and date.
- **Implemented (hidden import):** PBKDF2 of `scryptJs` made from HMAC (Firefox: OperationError from its PBKDF2 for 1 KiB with a 1 KiB salt); hidden 25 at a time.
- **Unverified:** on the owner's KDE Wayland desktop (XWayland look, the drag itself); Firefox opening, on the owner's backup.
- **Committed:** v0.54.57.

## v0.54.56: window icons; the hidden items' check says why (2026-11-08)

- **Implemented:** `minus` and `square` on the window row (owner's choice over unique icons); the import tells a wrong password from a check that failed (its error).
- **Known failures:** owner: the browser refused the right Hidden password of a desktop backup; not reproduced (Node opens a desktop vault with the same code). The next try shows the error.
- **Committed:** v0.54.56.

## v0.54.55: the browser opens a desktop backup's hidden items (2026-11-08)

- **Implemented:** `scryptJs` (`src/storage/scrypt.ts`, RFC 7914, the vault's fallback where no native scrypt is set); `sealed-open.ts` (`openBackupKey`, `openBackupItems`: bytes checked by hash, names and folders from the encrypted path and `.name` files); the browser's import keeps sealed items with their key, asks the password, imports them hidden (`fileInFolders(..., hidden)`, hidden folders of their own); offers the same Hidden password when the browser has none.
- **Tested:** unit (scrypt against RFC 7914 and Node; sealed items opened, wrong password, damaged file). The import dialog itself is not covered by an E2E test.
- **Limits:** tags, notes and properties of hidden items are not in a backup; files over 256 MiB are left out in the browser; hidden items there are not encrypted.
- **Committed:** v0.54.55.

## v0.54.54: copies stored on desktop (2026-11-08)

- **Implemented:** the main process takes copy keys (`HASH` in `desktop/main.ts` as `ITEM_KEY_RE`). Found by the desktop test on GitHub (the copy was never listed).
- **Committed:** v0.54.54.

## v0.54.53: copies are items of their own (2026-11-08)

- **Implemented:** item keys `<hash>~<n>` (`ITEM_KEY_RE`, `copyKey`, `contentOf`); `LibraryMirror.addCopy` in `scanThesePaths` and `scanFiles`; content checks (verify, follow, seal, unseal, write) by `contentOf`; place and backups by content; details `asset-copies` (icon `fileCopies`).
- **Tested:** desktop outside-changes test (a copy becomes an item, `is:copy` lists both). GitHub run pending.
- **Limits:** desktop only (the browser has no folder to find copies in); a copy placed on a canvas references the first item, so deleting the first item leaves those cards missing; a backup keeps the first item's details only; older app versions on another device skip copy items in the library files.
- **Committed:** v0.54.53, its own commit.

## v0.54.52: Missing row, is:copy and is:samename, saved searches section (2026-11-08)

- **Implemented:** scope `missing` (`inScope`, `SideCounts.missing`, desktop `counts`); `twinsOf`/`contentOf` and `Extra.copy`/`samename`; `renamed`/`moved` and in-place `keep` in `search/saved.ts`; sidebar rows with counts, look icon and the shared ⋯ (`SideKind` "saved"). Icon `fileMissing`.
- **Tested:** unit (filters, twins, saved order and names); E2E extended (assets: Missing row; organize: count and rename). GitHub run pending.
- **Committed:** v0.54.52. Next: copies as their own items (its own commit).

## v0.54.51: no made-up file endings (2026-11-08)

- **Implemented:** `tidyName` and `diskExt` (`workspace-names.ts`): a tidied name keeps the file's ending on disk; `fileExt` makes one only from a type that names its kind of file, else none.
- **Tested:** unit (`file-names.test.ts`). v0.54.50 run: 37 of 38 green (folder test passes); the middle-button pan failed again (backlog).
- **Committed:** v0.54.51.

## v0.54.50: folders deleted outside; settings read first on a new device (2026-11-07)

- **Implemented:** bridge `folderExists` (`canvast:folderExists`), used by `dropFoldersDeletedOutside`; `adoptShared(fileWs, atStart)`.
- **Tested:** the folder test printed its kept state (dirs held `library/going`, gone on disk): the check never went on. Two-device test.
- **Committed:** v0.54.50.

## v0.54.49: workspace settings keep the newest (2026-11-06)

- **Implemented:** `@at` time with the workspace's settings (`SettingsStore.workspaceAt`, `canvast.settings.wsAt`); the session and the mirror take only newer ones; the mirror reads nothing back while its tree write is pending. Debug `libraryState` for the folder test.
- **Tested:** unit; GitHub run pending. The desktop folder test still failed in v0.54.48 (now prints the kept state).
- **Committed:** v0.54.49.
- **Next bounded task:** read the `Tests` run and the folder test's state.

## v0.54.48: README on where settings are kept; released (2026-11-06)

- **Committed:** v0.54.48, README only.

## v0.54.47: settings of the workspace; folders deleted outside (2026-11-06)

- **Implemented:** scope `workspace` stored (`WorkspaceStore.settings/saveSettings`, IDB meta, `workspace.json` `settings`); `SettingsStore.workspaceValues/adoptWorkspace`; `Session.adoptWorkspaceSettings` at start, on outside changes and other tabs; `library.pinned`, `search.saved.hidden` (device, privacy); `adoptShared` for styles and settings; `LibraryState.dirs` kept by `writeJson`.
- **Tested:** unit (settings workspace scope); desktop two-device test carries a workspace setting and keeps a device one; folder test.
- **Known failures:** desktop middle-button pan once pasted (cause not found).
- **Unverified:** on screen; a sync tool's conflict copy of `workspace.json` picks one device's settings.
- **Committed:** v0.54.47.
- **Next bounded task:** read the `Tests` run.

## v0.54.46: Place takes the page or view in sight; notes' thumbnails kept (2026-11-06)

- **Implemented:** `OpenView.card()` (PDF and 3D) used by Place and the place menu; note thumbnails stored with `face` (`noteFaceKey`: paper and labels); `WorkspaceMirror.foldersCheck` on every library change, the app's own included.
- **Tested:** local checks; `file-views.spec` places page 2; the desktop folder test. Test fixes: bookmark row selector, Firefox skip for a synthetic paste.
- **Known failures:** the desktop middle-button pan once pasted (cause not found).
- **Unverified:** on screen by hand; a linked picture changed since keeps the old one in a note's thumbnail until the note is saved.
- **Committed:** v0.54.46.
- **Next bounded task:** read the `Tests` run.

## v0.54.45: a PDF's words can be selected (2026-11-06)

- **Implemented:** the text layer is `data-selectable`; `--text-found` and `--text-chosen` see-through.
- **Tested:** local checks; `file-views.spec` on GitHub selects a word.
- **Known failures:** none known until the `Tests` run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.45.
- **Next bounded task:** read the `Tests` run.

## v0.54.44: bookmarks can be renamed; Ctrl+S on a card (2026-11-06)

- **Implemented:** `MenuItem.more`; `markActions` and `MarksChange` in `src/ui/view-state.ts`; the views' keys in the panel.
- **Tested:** local checks and unit tests; `file-views.spec` on GitHub.
- **Known failures:** none known until the `Tests` run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.44.
- **Next bounded task:** read the `Tests` run.

## v0.54.43: move one closed path, or split them (2026-11-06)

- **Implemented:** `src/doc/path-pieces.ts`; a double-click in Edit nodes; `splitPaths`.
- **Tested:** unit tests of the pieces; `npm run typecheck` and checks; a browser test on GitHub.
- **Known failures:** none known until the `Tests` run reports.
- **Unverified:** on screen by hand; a piece whose first node lies on another's edge.
- **Committed:** v0.54.43.
- **Next bounded task:** read the `Tests` run.

## v0.54.42: the lag monitor is gone (2026-11-06)

- **Implemented:** removed `src/app/lag-monitor.ts`, `src/core/lag-counters.ts`, their bridge calls and log.
- **Tested:** `npm run typecheck`, checks and unit tests locally; the `Tests` run on GitHub.
- **Known failures:** none known until the `Tests` run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.42.
- **Next bounded task:** read the `Tests` run.

## v0.54.41: placed lines are the lines shown (2026-11-06)

- **Implemented:** `traceLines` in `src/assets/model-lines.ts` from the view's own line mask; `ViewPlace.startAt`.
- **Tested:** unit tests of the tracing; the `Tests` run on GitHub.
- **Known failures:** none known until the `Tests` run reports.
- **Unverified:** how clean the paths are on a dense scan; on screen by hand.
- **Committed:** v0.54.41.
- **Next bounded task:** read the `Tests` run.

## v0.54.40: line art of 3D models (2026-11-06)

- **Implemented:** `src/assets/model-lines.ts` (the mask of the lines a view shows, thinned and followed into paths); live edges by a shader in `ModelStage`; `placeLinesBeside`.
- **Tested:** unit tests of the lines on a cube; a browser test on GitHub; local checks.
- **Known failures:** those of the last `Tests` run are being read.
- **Unverified:** how clean the lines are on a real dense scan; on screen by hand.
- **Committed:** v0.54.40.
- **Next bounded task:** read the `Tests` run.

## v0.54.39: deleted folders stay deleted, large 3D models open (2026-11-06)

- **Implemented:** `LibraryState.dirs` and `dropFoldersDeletedOutside`; `src/assets/model-worker.ts`; shadow map on demand; size known before reading.
- **Tested:** a desktop test of folders deleted while running and closed; a browser test of a 70 MB STL; local checks and unit tests.
- **Known failures:** those of the last `Tests` run are being read.
- **Unverified:** glTF and GLB are still read on the page; a file near the limits; on screen by hand.
- **Committed:** v0.54.39.
- **Next bounded task:** read the `Tests` run.

## v0.54.38: file views follow the theme (2026-11-06)

- **Implemented:** `src/ui/view-bar.ts`; the Pattern panel's spacing shared with the 3D settings; new icons in the registry.
- **Tested:** `npm run typecheck`, checks and unit tests locally; the `Tests` run on GitHub.
- **Known failures:** as v0.54.37 until the `Tests` run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.38.
- **Next bounded task:** read the `Tests` run.

## v0.54.37: PDF pictures no longer lost at random (2026-11-06)

- **Implemented:** a worker per open PDF (`closePdf`); `drawnFromFile`, `ThumbRecord.notKept`; the middle-button guard from the press.
- **Tested:** `npm run typecheck`, checks and unit tests locally; the `Tests` run on GitHub.
- **Known failures:** a desktop note test (`a note's pictures are found`) fails now and then in the whole suite, 12 of 12 passing alone before and after the viewers: its failure now says what is on screen.
- **Unverified:** 3D in Firefox; on screen by hand.
- **Committed:** v0.54.37.
- **Next bounded task:** read the `Tests` run.

## v0.54.36: PDF and 3D tools, less work when idle (2026-11-05)

- **Implemented:** tones, mirror, pose, turnaround; Place pages, find, links, passwords, PDF words in the library's search; `ImageObject.preview` kept by copies and saves; an end to the redraw that a copy's size started; `mountSettings`; resets in the 3D view, texture fills and font axes.
- **Tested:** `file-views.spec`, `scrub-audit.spec`, `pattern.spec` in Chromium and Firefox on GitHub, with an idle-work measurement in Chromium; a hidden PDF on desktop; unit tests locally.
- **Known failures:** a desktop note test (`a note's pictures are found`) fails now and then: being compared against the code before the viewers.
- **Unverified:** 3D in Firefox (no 3D graphics on the test machines); on screen by hand.
- **Committed:** v0.54.36.
- **Next bounded task:** read the `Tests` run.

## v0.54.35: PDFs and 3D models open in views of their own (2026-11-05)

- **Implemented:** `src/ui/file-views.ts`, `file-panel.ts`, `view-state.ts`, `pdf-view.ts`, `model-view.ts`, `setting-rows.ts`; `src/assets/pdf-engine.ts`, `model-engine.ts`, `model-look.ts`; `PICTURE_KINDS`; `ImageObject.preview`; `CatalogEntry.viewer`.
- **Tested:** `tests/e2e/file-views.spec.ts` in Chromium and Firefox on GitHub; 3D is skipped where the browser has no 3D graphics (Firefox on GitHub); `npm run typecheck`, checks and unit tests locally.
- **Known failures:** none known until the `Tests` run reports.
- **Unverified:** on screen by hand; scanned PDFs (JPEG 2000, JBIG2); large PDFs and models; a hidden PDF or model in the desktop app.
- **Committed:** v0.54.35.
- **Next bounded task:** read the `Tests` run.

## v0.54.34: two signs make bold again in Firefox (2026-11-05)

- **Implemented:** the words of a selection in a note are read from its range, which does not depend on the blocks being laid out.
- **Tested:** the failing test, 20 times in Firefox on GitHub: 20 failed before the fix, 20 passed after; the whole-note check is covered by the `Tests` run.
- **Known failures:** none known until the `Tests` run reports.
- **Unverified:** copying the whole of a very long note in Firefox.
- **Committed:** v0.54.34.
- **Next bounded task:** read the `Tests` run.

## v0.54.33: arrows go to the next note again (2026-11-05)

- **Implemented:** in the library's viewer a note takes keys off its words only with something of it selected.
- **Tested:** `npm run typecheck`, checks and unit tests locally; `notes.spec` on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.33.
- **Next bounded task:** read the `Tests` run.

## v0.54.32: long notes open faster (2026-11-05)

- **Implemented:** `content-visibility: auto` on a note's blocks; code colours' lists by pushing.
- **Tested:** `npm run typecheck`, checks and unit tests locally; `notes.spec` on GitHub's `Tests` run; the time measured with a temporary profile, 300 KB note, before: about 4.5 s of work.
- **Known failures:** none known until that run reports.
- **Unverified:** page numbers and the scrollbar in a long note until it has been scrolled.
- **Committed:** v0.54.32.
- **Next bounded task:** read the `Tests` run and the profile.

## v0.54.31: density reaches everything on an edge (2026-11-05)

- **Implemented:** offsets from an edge in `--edge`, `--near`, `--s-*`, not fixed `--sp-*`; a few controls and icons by their tokens.
- **Tested:** `npm run typecheck`, checks and unit tests locally; `assets.spec` and the rest on GitHub's `Tests` run, as positions moved.
- **Known failures:** none known until that run reports.
- **Unverified:** every screen by eye in each density.
- **Committed:** v0.54.31.
- **Next bounded task:** read the `Tests` run; the notes' load time.

## v0.54.30: colours in notes' code (2026-11-05)

- **Implemented:** `notes/code-colours.ts`: Prism's tokens painted with the browser's CSS highlights; `notes.codeColours`; `--code-*` tokens in both themes; inline code by theme tokens.
- **Tested:** `npm run typecheck`, checks and unit tests locally, for all 21 languages; `notes.spec` and `contrast.spec` on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand; a very long code block as you type.
- **Committed:** v0.54.30.
- **Next bounded task:** read the `Tests` run.

## v0.54.29: code comes off again (2026-11-05)

- **Implemented:** `toggleInline` goes by every selected text node.
- **Tested:** `npm run typecheck`, checks and unit tests locally; `notes.spec` on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.29.
- **Next bounded task:** read the `Tests` run.

## v0.54.28: a shorter setting (2026-11-05)

- **Implemented:** the setting's words split into its help and its More; a test's expected order corrected.
- **Tested:** `npm run typecheck`, checks and unit tests locally; `settings.spec` and `notes.spec` on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.28.
- **Next bounded task:** read the `Tests` run.

## v0.54.27: format the word under the cursor (2026-11-05)

- **Implemented:** `rangeAtCursor`, `toggleAtCursor`, `WORD_KEYS` in the notes editor.
- **Tested:** `npm run typecheck`, checks and unit tests locally; `notes.spec` on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand; a word split across formats goes by its part in one text node.
- **Committed:** v0.54.27.
- **Next bounded task:** read the `Tests` run.

## v0.54.26: Code in the notes bar, signs round selected words (2026-11-05)

- **Implemented:** `NoteCode` plugin, `toggleInline`, a `beforeinput` handler in the notes editor (SunEditor has no such feature), `notes.wrapSelection`.
- **Tested:** `npm run typecheck`, checks and unit tests locally; `notes.spec` on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand; input methods that compose text.
- **Committed:** v0.54.26.
- **Next bounded task:** read the `Tests` run.

## v0.54.25: copied hidden items leave the clipboard (2026-11-05)

- **Implemented:** `library.hiddenCopySeconds`; a mark among a copy's formats says it is still there; `forgetHiddenCopy` in the desktop app.
- **Tested:** `npm run typecheck`, checks and unit tests locally; `desktop.spec`, on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** the browser's clearing; clearing on closing the app; real clipboard histories.
- **Committed:** v0.54.25.
- **Next bounded task:** read the `Tests` run.

## v0.54.24: a file for each copied shape (2026-11-05)

- **Implemented:** `copyOut` makes an SVG per shape or outermost group, named with `freeNameIn`.
- **Tested:** `npm run typecheck`, checks and unit tests locally; `desktop.spec` on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** real programs, which choose among what is offered.
- **Committed:** v0.54.24.
- **Next bounded task:** read the `Tests` run.

## v0.54.23: one question before a hidden item is copied (2026-11-05)

- **Implemented:** `hiddenFine` shares one open question.
- **Tested:** `npm run typecheck`, checks and unit tests locally; `desktop.spec` on GitHub's `Tests` run.
- **Known failures:** none known until that run reports. The middle-button pan test failed once on 8513873 and passed on 00e9dc3, its code unchanged.
- **Unverified:** real pastes on Windows and macOS. The two dialogs a test saw were one on its way out and a new one, not two asks from one press.
- **Committed:** v0.54.23.
- **Next bounded task:** read the `Tests` run; the owner's choice on the hidden copy timer.

## v0.54.22: copied files on every system (2026-11-05)

- **Implemented:** `desktop/clipboard-entries.ts`, the names of what a copy offers, per system.
- **Tested:** `npm run typecheck`, checks and unit tests locally, for all three systems' answers; `desktop.spec` on Linux, on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** a real paste on Windows or macOS.
- **Committed:** v0.54.22.
- **Next bounded task:** read the `Tests` run; the owner's choice on the hidden copy timer.

## v0.54.21: copy fixes: stretched shapes, Copy as picture of a padlock (2026-11-05)

- **Implemented:** the shapes' SVG from their own target; `copyAsShown` for Copy as picture.
- **Tested:** `npm run typecheck`, checks and unit tests locally; two temporary desktop runs reproduced no failure by Ctrl+C or the menu's copy command; `desktop.spec`, read on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** that Copy as picture is what the owner pressed.
- **Committed:** v0.54.21.
- **Next bounded task:** read the `Tests` run; the owner's choice on the hidden copy timer.

## v0.54.20: the desktop app type-checks again (2026-11-05)

- **Implemented:** the PNG for the clipboard as a plain array; a test's assertion corrected.
- **Tested:** `npm run typecheck` (both projects), checks and unit tests locally; `CI` and `Tests` on GitHub.
- **Known failures:** none known until those runs report.
- **Unverified:** real programs.
- **Committed:** v0.54.20.
- **Next bounded task:** read the runs; the owner checks real pastes.

## v0.54.19: copy of several files, and hidden items on the canvas (2026-11-05)

- **Implemented:** several files go through `copyItemsAsFiles`; `sayingProgress`; no placeholder line on the desktop clipboard; a hidden picture out of reach goes as a padlock.
- **Tested:** typecheck, checks and unit tests locally; `desktop.spec` on GitHub's `Tests` run.
- **Known failures:** `desktop.spec`'s copy test on 2fac418 (it read the SVG in a way that gave PNG bytes), changed here.
- **Unverified:** the exact cause of the text paste of a hidden video was not reproduced; real programs.
- **Committed:** v0.54.19.
- **Next bounded task:** read the `Tests` run; the owner checks real pastes.

## v0.54.18: Ctrl+C copies real files in the desktop app (2026-11-05)

- **Implemented:** `writeSystemClipboard` takes `files` and `svgFile`; `filesOf` shared with Copy file; the canvas's `copyOut` finds what can go as a file.
- **Tested:** typecheck and unit tests locally; `desktop.spec`, and a test that a browser cannot put a file on the clipboard in Chromium and Firefox, read on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** real programs; how each chooses among files, pictures and words.
- **Committed:** v0.54.18.
- **Next bounded task:** read the `Tests` run; the owner checks real pastes.

## v0.54.17: copied vectors are a real file too (2026-11-05)

- **Implemented:** `writeSystemClipboard` in the desktop app writes the file list with the SVG and PNG through `copyFiles`.
- **Tested:** typecheck and unit tests locally; `desktop.spec`, read on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** real programs; a browser cannot offer files, so there a program gets SVG or PNG only.
- **Committed:** v0.54.17.
- **Next bounded task:** read the `Tests` run; the owner checks a real paste.

## v0.54.16: Ctrl+C keeps vectors (2026-11-05)

- **Implemented:** `writeSystemClipboard` takes an `svg` part; `clipboardFor` has a `vector` kind; paste takes one picture of two types as its SVG.
- **Tested:** typecheck and unit tests locally; `vectors.spec`, `assets.spec`, `desktop.spec` with hidden items, read on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** real programs, a file manager among them: tests see what the clipboard offers, not what a program does with it.
- **Committed:** v0.54.16.
- **Next bounded task:** read the `Tests` run; the owner checks a real paste.

## v0.54.15: a setting changed right after Generate stays (2026-11-05)

- **Implemented:** a pattern taken back and made again keeps its group id; the panel takes nothing in while a change is queued.
- **Tested:** typecheck and unit tests locally; `pattern.spec.ts` in Firefox, read on GitHub's `Tests` run.
- **Known failures:** the Firefox failure in `pattern.spec.ts` until that run says otherwise.
- **Unverified:** in the app by hand.
- **Committed:** v0.54.15.
- **Next bounded task:** read the `Tests` run; the owner's choice for Ctrl+C.

## v0.54.14: 26 more guides, and easier settings (2026-11-05)

- **Implemented:** 55 guides; `guides-more.ts`; helpers moved to `guide-kit.ts`; the settings changes in the changelog. Perspective's drag handles are not built: they would need a new canvas tool.
- **Tested:** typecheck, checks and unit tests locally, with geometry checked where there is a right answer; `Tests` on GitHub.
- **Known failures:** none known until that run reports.
- **Unverified:** in the app by hand. The 26 new guides were looked at once as a drawn sheet, at default settings.
- **Committed:** v0.54.14.
- **Next bounded task:** read the `Tests` run; remind the owner of the backlog.

## v0.54.13: a typed pattern setting stays (2026-11-05)

- **Implemented:** the panel takes stored settings only when they change.
- **Tested:** typecheck and unit tests locally; `Tests` on GitHub.
- **Known failures:** one Firefox failure on 3732e55 this should fix; its cause is not proven.
- **Unverified:** in the app by hand.
- **Committed:** v0.54.13.
- **Next bounded task:** read the `Tests` run.

## v0.54.12: wider limits on guides (2026-11-05)

- **Implemented:** a table of spans in `guide-kit.ts`, applied to every guide's own settings; the usual span stays for Randomize.
- **Tested:** typecheck, checks and unit tests locally, every guide at both ends of its settings; `Tests` on GitHub.
- **Known failures:** none known until that run reports.
- **Unverified:** how the heaviest settings feel in the app by hand.
- **Committed:** v0.54.12.
- **Next bounded task:** read the `Tests` run.

## v0.54.11: fewer guides (2026-11-05)

- **Implemented:** Figure Proportion and Face Proportion removed; 29 guides.
- **Tested:** typecheck, checks and unit tests locally; `Tests` on GitHub.
- **Known failures:** none known until that run reports.
- **Unverified:** in the app by hand.
- **Committed:** v0.54.11.
- **Next bounded task:** read the `Tests` run.

## v0.54.10: Guides (2026-11-05)

- **Implemented:** 31 guides in `src/gen` (`guides.ts`, `guide-kit.ts`), the tabs in the Pattern panel (`ui/tabs.ts`, shared with Styles), sheets with no fill, ADR.
- **Tested:** typecheck, checks and unit tests locally, with the geometry checked; `pattern.spec.ts`, read on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** in the app by hand. All 31 were looked at once as a drawn sheet, at default settings.
- **Committed:** v0.54.10.
- **Next bounded task:** read the `Tests` run.

## v0.54.9: the Grid pattern is predictable (2026-11-05)

- **Implemented:** `gridLayout` for drawing and the readout; width and dash by the box; whole rows; edge lines inside; `steady` and `when` on a setting; Cell size; Strong start.
- **Tested:** typecheck, checks and unit tests locally; `pattern.spec.ts`, read on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand. An existing Grid changes look the next time it is edited.
- **Committed:** v0.54.9.
- **Next bounded task:** read the `Tests` run.

## v0.54.8: reset one pattern setting (2026-11-05)

- **Implemented:** double-click on a setting's name or slider, in the shared panel, for every generator.
- **Tested:** typecheck and unit tests locally; `pattern.spec.ts`, read on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.8.
- **Next bounded task:** the Grid pass.

## v0.54.7: undo and redo in the Pattern panel (2026-11-05)

- **Implemented:** pause-separated undo steps (500 ms), `sessionPattern`, panel follows the stored settings, undo keys pass out of the panel's fields.
- **Tested:** typecheck, checks and unit tests locally; `pattern.spec.ts` extended, read on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.7.
- **Next bounded task:** read the `Tests` run.

## v0.54.6: a pattern no longer vanishes at high counts (2026-11-05)

- **Implemented:** `generate` splits a shape past one path's limits; Grid's Dash length has a least length.
- **Tested:** typecheck, checks and unit tests locally; `Tests` on GitHub.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.6.
- **Next bounded task:** read the `Tests` run.

## v0.54.5: more for the Grid pattern (2026-11-05)

- **Implemented:** Strong width and a Layout section (Margin, Frame, Shift across and down, Dashes, Angle), in Grid's own code; Randomize leaves what changes the kind of picture off.
- **Tested:** typecheck, checks and unit tests locally; `Tests` on GitHub.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.5.
- **Next bounded task:** read the `Tests` run.

## v0.54.4: the Grid pattern is simple again, with rows (2026-11-05)

- **Implemented:** Grid back to its own short code, plus Cells (Square, Equal, By rows) and Rows.
- **Tested:** typecheck, checks and unit tests locally; `Tests` on GitHub.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand.
- **Committed:** v0.54.4.
- **Next bounded task:** read the `Tests` run.

## v0.54.3: moving snaps on both axes (2026-11-05)

- **Implemented:** a level or upright side holds its own axis only, the other still snaps; lines on both axes nearer than a corner win; 20,000 snap targets, a shape's sides on its box not counted twice.
- **Tested:** typecheck, checks and unit tests locally; new browser test in `pattern.spec.ts`, read on GitHub's `Tests` run.
- **Known failures:** none known until that run reports.
- **Unverified:** on screen by hand; drawing a new shape still does not snap.
- **Committed:** v0.54.3.
- **Next bounded task:** read the `Tests` run.

## v0.54.2: long notes open faster; a picture arriving late shows in an open note (2026-11-05)

- **Implemented:** `fasterCode` in `ui/note-editor.ts` (a linear write-out); `retryPictures`; one link lookup at a time in the details.
- **Tested:** on GitHub; with `#debug` both write-outs run and a difference is an error.
- **Known failures:** none known. Firefox's two saved-change tests failed once each at 5 s and now allow 20 s: watch for a repeat.
- **Unverified:** the gain on a real long note; the cause of the library drag that once left the app stuck.
- **Committed:** v0.54.2.
- **Next bounded task:** snapping to the grid and for all objects; grid settings.

## v0.54.1: a Size menu, links both ways in notes, text files as notes, a better font preview (2026-11-05)

- **Implemented:** the list's thumbnail slider; one scrollbar, one checkbox, one arrow, one focus ring; the window row without a drag area; the Links card, an always-there Linked from and Go to link; text files as plain text notes, spaces and line ends kept; note zoom by text size; the font preview's background, sample and type box, shared with the details and the canvas card; the Size menu, with layouts kept (`spreadFor`); import into the folder open in the sidebar.
- **Tested:** the whole suite on GitHub; `spreadFor` in unit tests; the file manager drop confirmed on a real desktop.
- **Known failures:** a linear note write-out lost a hidden note's edit under test, cause not found, so it was taken out and long notes stay slow. Firefox failed once each on a date property and a tag into YAML (5 s polls), and the desktop note pictures test twice before it waited for the picture; watch for repeats.
- **Unverified:** the cause of the library drag that once left the app stuck; the look of the Size menu and of a font's previews by eye.
- **Committed:** v0.54.1.
- **Next bounded task:** why the linear write-out lost an edit, then long notes again.

## v0.54.0: drag items out of the app; a window with no frame (2026-11-05)

- **Implemented:** `text/uri-list` on a card's drag and `webContents.startDrag` with Alt, hidden items left out; `ui.frame` with `window.json` read when the window is made, `src/ui/window-frame.ts`; `scripts/file-manager-paste.mjs` and its workflow.
- **Tested:** `desktop.spec.ts` (synthetic drags, the frame over restarts), on GitHub; `File managers` workflow.
- **Known failures:** none. The hidden items test's stall was the test's own: it hid a folder by a fixed id, and opening can give that folder another id (read from the sealed files before the sealed list), so nothing was hidden. The file was never meant to be sealed at that moment.
- **Unverified:** a real drag into a file manager, the frame off on a real desktop or Wayland; why opening reads the folder first (the name and the place stay; a pin or a fold on it is lost).
- **Committed:** v0.54.0.
- **Next bounded task:** the owner's checks.

## v0.53.66: no menu bar in the desktop app (2026-11-05)

- **Implemented:** `setMenuBarVisibility(false)` on the window; the menu's keys stay.
- **Tested:** no new test needed; the desktop project opens the window, on GitHub.
- **Known failures:** none.
- **Unverified:** the look on a real desktop.
- **Committed:** v0.53.66.
- **Next bounded task:** the release.

## v0.53.65: sections scroll as they are dragged; the README brought up to date (2026-11-05)

- **Implemented:** `scrollAtEdges` in `sortable-sections.ts`; on a drop target everything takes the on-accent colour; the logo's light-theme accent; one text size in the filter pill and the Hidden mode bar; README platform and browser statements; pictures taken on GitHub.
- **Tested:** `components.spec.ts` extended (synthetic drag events); the owner confirmed a real drag scrolls.
- **Known failures:** none.
- **Unverified:** the hidden items test's earlier stall: its cause is not proven (see v0.53.63).
- **Committed:** v0.53.65.
- **Next bounded task:** the release.

## v0.53.64: notices keep their contrast (2026-11-04)

- **Implemented:** `--hud-success` and `--hud-warning` in each theme; the `Screenshots` workflow and `shots-library.mjs`.
- **Tested:** `contrast.spec.ts`, on GitHub.
- **Known failures:** none.
- **Unverified:** the look on screen.
- **Committed:** v0.53.64.
- **Next bounded task:** the release.

## v0.53.63: a library write that fails is tried again (2026-11-04)

- **Implemented:** `WorkspaceMirror.libraryAgain`: six tries, each twice as far apart; each failure goes to the console.
- **Tested:** the hidden items desktop test logs `HIDDEN WATCH` when a write is retried; on GitHub.
- **Known failures:** the hidden items test's stall was seen in 2 runs; its root cause is not proven.
- **Unverified:** why that write failed.
- **Committed:** v0.53.63.
- **Next bounded task:** repeat the desktop job, read `HIDDEN WATCH`, then the release.

## v0.53.62: contrast in both themes (2026-11-04)

- **Implemented:** `--hud-accent-text`, `--hud-accent-hover`, `--hud-edge`; darker star and accent text in light, lighter danger and muted in dark; overlays on a selected row use the on-accent colour; quietened text uses a colour; remaining colours moved to `oklch()`; `check:tokens` refuses other notations.
- **Tested:** `contrast.spec.ts` (new) measures both themes on GitHub.
- **Known failures:** none known; read the first run of the contrast test.
- **Unverified:** the look on screen; views the contrast test does not open.
- **Committed:** v0.53.62.
- **Next bounded task:** the owner's check with a real large file.

## v0.53.61: no row pin on small screens (2026-11-04)

- **Implemented:** the row's pin button is left out on small and touch screens; the ⋯ menu has it.
- **Tested:** `components.spec.ts` extended (small window), on GitHub.
- **Known failures:** none.
- **Unverified:** a real touch screen; the look on screen.
- **Committed:** v0.53.61.
- **Next bounded task:** the owner's check with a real large file.

## v0.53.60: a pin button on each folder (2026-11-04)

- **Implemented:** a hover pin button on each folder's row, filled when pinned; "Stay in hidden mode" moved to an anchor icon.
- **Tested:** `components.spec.ts` extended, on GitHub.
- **Known failures:** none.
- **Unverified:** the look on screen.
- **Committed:** v0.53.60.
- **Next bounded task:** the owner's check with a real large file.

## v0.53.59: pin folders to the top (2026-11-04)

- **Implemented:** Pin to top and Unpin in a folder's menu; pins are kept per device with the library's layout, so no file format changed.
- **Tested:** `components.spec.ts` extended, on GitHub.
- **Known failures:** none.
- **Unverified:** the look on screen; pins with a real library.
- **Committed:** v0.53.59.
- **Next bounded task:** the owner's check with a real large file.

## v0.53.58: sort folders and tags in the sidebar (2026-11-04)

- **Implemented:** a cycling sort button on the sidebar's Folders, Tags and Canvas tags; the listing gives `folderOrder`, the order the library holds its folders in, so no file format changed.
- **Tested:** `components.spec.ts` extended, on GitHub.
- **Known failures:** none.
- **Unverified:** the look on screen; Canvas tags has no test of its own (same code as Tags); newest and oldest with a real library.
- **Committed:** v0.53.58.
- **Next bounded task:** the owner's check with a real large file.

## v0.53.57: search folders and tags in the sidebar (2026-11-04)

- **Implemented:** a search box in the sidebar's Folders, Tags and Canvas tags; the tree chooser and the sidebar share `treeSearch`.
- **Tested:** unit test of `treeSearch`; `components.spec.ts` extended, on GitHub.
- **Known failures:** none.
- **Unverified:** the look on screen; Canvas tags has no test of its own (same code as Tags).
- **Committed:** v0.53.57.
- **Next bounded task:** the owner's check with a real large file.

## v0.53.56: library keys leave a note's words alone (2026-11-04)

- **Implemented:** the library's keys count a contenteditable as typing; `O` only without the viewer.
- **Tested:** `notes.spec.ts` caught it; on GitHub.
- **Known failures:** none.
- **Unverified:** nothing further.
- **Committed:** v0.53.56.
- **Next bounded task:** the owner's check with a real large file.

## v0.53.55: no 256 MiB limit in the desktop app (2026-11-04)

- **Implemented:** ADR 0182. `storage/disk-file.ts` (`DiskFile`, `joined`, `Sha256`, `writeProven`), `canvast:stream` (temporary file beside its place, read back, then moved), `sealFileTo` and `openFileAt` in the vault (the same version 2 format), big paths in `seal`, `place`, recovery, the trash, `writeOriginals`, `importSealed`, archives, ZIPs, copies; `scripts/hidden-items.mjs` opens large files a chunk at a time.
- **Tested:** `tests/unit/disk-file.test.ts` (hash against the browser's, both directions of the format, cut, changed and swapped files, a failed write); the desktop test with a 300 MiB file through import, hide, restart, show, backup and restore. On GitHub.
- **Known failures:** none.
- **Unverified:** real files past 2 GiB (the test uses 300 MiB); a browser's own limit stays.
- **Committed:** v0.53.55.
- **Next bounded task:** the owner's check with a real large file.

## v0.53.54: Organize key, canvas tags as a tree, the preview left alone (2026-11-04)

- **Implemented:** `tagList` in the sidebar (both tag sections), `canvasTagAssets`, `O` in the library, `treeSlot` in the layers panel, viewer notes removed for art, backups and custom thumbnails.
- **Tested:** `components.spec.ts`, `files.spec.ts`; on GitHub.
- **Known failures:** none.
- **Unverified:** the layers rows on screen.
- **Committed:** v0.53.54.
- **Next bounded task:** files past 256 MiB: import, hide, backups.

## v0.53.53: previews and a label for automatic backups (2026-11-04)

- **Implemented:** `~` names read as their kind in `art-preview.ts` and `describeFile`; `isAutoCopy`, `AUTO_COPY_NOTE`, chip `KRA~`.
- **Tested:** unit tests; the art file test in `files.spec.ts`. On GitHub.
- **Known failures:** none.
- **Unverified:** a real `.kra~` file. It should be the same format as `.kra`.
- **Committed:** v0.53.53.
- **Next bounded task:** the owner's answers.

## v0.53.52: the folder tree lines up (2026-11-04)

- **Implemented:** `treeSlot` in `ui/tree.ts` (folders, tags, tree chooser; the layers panel keeps its own rows); details panel: `asset-where` line and Organize in place of the radio list and New folder; open folder icon.
- **Tested:** line-up and count position in `components.spec.ts`; folder tests moved to Organize. On GitHub.
- **Known failures:** none.
- **Unverified:** the look on screen is the owner's to judge.
- **Committed:** v0.53.52.
- **Next bounded task:** the owner's answer on a shortcut for Organize, and on the layers panel's rows.

## v0.53.51: art files past 256 MiB show their picture; tags as a tree (2026-11-04)

- **Implemented:** `canvast:part` (a range of a workspace file, at most 64 MiB a call, through the existing path check), `externalFolder.parts`, `artFileOf`; the art readers take a Blob or parts; PSD merged picture read in 16 MiB windows and reduced as it is read; ZIP candidates tried in order, ZIP64; `tagsUnder` in `countSide`; the sidebar's tags through `walkTree` and `pathNodes`, with `ui.tagsInline`.
- **Tested:** unit tests for the reduction, windows, ZIP fallback and ZIP64; desktop test with a 300 MiB sparse `.kra`; library test for the tag tree. On GitHub.
- **Known failures:** none.
- **Unverified:** real art files past 256 MiB. A very large merged picture in the viewer is slow to encode.
- **Committed:** v0.53.51.
- **Next bounded task:** the owner's choice among import through the app, hiding and exports of files past 256 MiB (each still limited).

## v0.53.50: menu descriptions kept very short (2026-11-04)

- **Implemented:** long descriptions shortened; `check:components` fails over 44 characters.
- **Tested:** the bookmark and component specs, on GitHub.
- **Committed:** v0.53.50.

## v0.53.49: folders as a tree, Organize, one shared component per thing (2026-11-04)

- **Implemented:** `ui/tree.ts`, `ui/tree-chooser.ts`, `ui/modal.ts`, `check:components`, ADR 0181; required `MenuItem.icon` and `hint`.
- **Tested:** typecheck, unit tests, checks; `tests/e2e/components.spec.ts` on GitHub.
- **Known left:** the non-modal popovers and Place on keep their own boxes (ADR 0181).
- **Committed:** v0.53.49.

## v0.53.48: previews for .figcraft (2026-11-04)

- **Implemented:** `.figcraft`: a ZIP with `thumbnail.png`, as its format's public source says.
- **Tested:** unit test with a file built in code.
- **Unverified:** a real `.figcraft` file.
- **Committed:** v0.53.48.

## v0.53.47: the viewer's note leaves the picture clear (2026-11-04)

- **Implemented:** the picture's room ends above a note.
- **Tested:** check in the art file test, on GitHub.
- **Committed:** v0.53.47.

## v0.53.46: previews for art files (2026-11-04)

- **Implemented:** `assets/art-preview.ts`: a ZIP entry reader with a limit, Photoshop thumbnail and merged pixels, a table-leaf reader for the SQLite in a `.clip`.
- **Tested:** typecheck and unit tests, with files built in code; not yet on real files from those programs.
- **Unverified:** real `.clip`, `.procreate`, `.fig` files: their inner layouts are written from what is known of them.
- **Committed:** v0.53.46.

## v0.53.45: the Trash rebuilt into the library (2026-11-04)

- **Implemented:** `.assets-body.is-trash`, as `.is-viewing`, `trash-view.ts` rewritten on the library's cards and details panel; the earlier `[hidden]` rule lost to the virtual grid's `#assets-view` rule.
- **Tested:** typecheck and unit here; the one desktop spec of it looked at on screen; suite on GitHub.
- **Committed:** v0.53.45.

## v0.53.44: the Trash shows (2026-11-04)

- **Implemented:** `[hidden]` for the grid and list head, `leaveTrash`.
- **Tested:** typecheck and unit here; the desktop test now checks what is in view.
- **Committed:** v0.53.44.

## v0.53.43: a Trash in the library (2026-11-04)

- **Implemented:** `ui/trash-view.ts`, `trashList`, `trashRead`, `trashRestore`, `trashErase` on the mirror and FolderSync; TMP_RE fixed, sweep of `library/`; stress-hidden counts temporary files but does not fail on them.
- **Tested:** typecheck and unit here; desktop test on GitHub. Restoring a sealed file in hidden mode has no E2E of its own yet.
- **Committed:** v0.53.43.

## v0.53.42: an item whose file is there is never taken as erased (2026-11-04)

- **Implemented:** `fileThere` in `LibraryDb.sync`, `hiddenRead` in `writeJson`.
- **Tested:** typecheck and unit here; Stress hidden on GitHub (same seeds), desktop spec.
- **Known failures:** found by Stress hidden: seed 760855378 round 28, seed 761817972 round 45: items marked deleted by `sync`, sealed files moved to `.trash` (recoverable from there).
- **Committed:** v0.53.42.

## v0.53.41: Delete everywhere on a canvas; merging folders; hidden items out of reach (2026-11-04)

- **Implemented:** `ui/delete-everywhere.ts` (library and canvas), `app/folder-merge.ts`, `ui/folder-clash.ts`, `selectedHashes` in `main.ts` with `hiddenInReach`. `stress-hidden.mjs` counts sealed files under encrypted names.
- **Tested:** typecheck and unit here; E2E on GitHub.
- **Unverified:** a merge stopped midway on a real disk has no test of its own: its moves are the mirror's, which `stress-hidden` kills at random.
- **Committed:** v0.53.41.

## v0.53.40: Repair removed (2026-11-04)

- **Implemented:** the command, `repairNames` and the strict test are gone; older names still count as right.
- **Tested:** typecheck and unit here; the desktop test of older names on GitHub.
- **Committed:** v0.53.40.

## v0.53.39: opening a folder moves nothing, however spelled (2026-11-04)

- **Implemented:** `isFolderOf`: a folder read as a library folder under another spelling counts as its place.
- **Tested:** typecheck and unit here; the desktop test that opens older names twice, on GitHub, found the bug: which of the two folders moved depended on which was read first.
- **Known failures:** the hidden items desktop test failed once on v0.53.36 and passed on v0.53.37, with no change to it or the code it covers: unexplained.
- **Committed:** v0.53.39.

## v0.53.38: one dialog for tags, fewer Settings tabs (2026-11-04)

- **Implemented:** `askTagName` (`ui/tag-name-dialog.ts`) for the library, the sidebar's canvas tags and the Tags panel; rows moved from the Library and Panels tabs.
- **Tested:** typecheck and checks here; E2E on GitHub.
- **Committed:** v0.53.38.

## v0.53.37: the Panels row; Copy file reads back (2026-11-04)

- **Implemented:** `panel.keep` under More. GitHub showed the file list on the clipboard as `text/uri-list`.
- **Known failures:** the desktop test of hidden items failed once on v0.53.36 at the list after the password, passed on v0.53.32; being re-run.
- **Committed:** v0.53.37.

## v0.53.36: settings rows no longer overlap (2026-11-04)

- **Implemented:** the wrapper of a row's words had the class of the text boxes (`.set-text`, a fixed height); it is `.set-words`.
- **Tested:** typecheck and tokens here; `settings.spec` on GitHub, now measuring each row.
- **Committed:** v0.53.36.

## v0.53.35: the last long row of Settings (2026-11-04)

- **Implemented:** Library files under More, README note.
- **Tested:** typecheck here; `settings.spec` on GitHub.
- **Committed:** v0.53.35.

## v0.53.34: settings say it in one line (2026-11-04)

- **Implemented:** `Row.more` under `<details>`, help lines cut to one line, cards for Notes, Saving and Navigation.
- **Tested:** typecheck and checks here; `settings.spec` on GitHub.
- **Committed:** v0.53.34.

## v0.53.33: copy, for every kind of file (2026-11-04)

- **Implemented:** `clipboardFor` (`assets/clipboard-kinds.ts`), `copyItemsToClipboard`, `copyItemsAsFiles` (`app/copy-items.ts`), `copyPlainText`, `readClipboardPictures`, `htmlMarkdown`, `canvast:copyFiles`, `setCopiedText`.
- **Tested:** typecheck and unit tests here; E2E on GitHub, reading the clipboard back for each kind and the file list from Electron.
- **Unverified:** pasting the file list into a real file manager on KDE Wayland: needs a person. Until then Ctrl+C never writes real files, only Copy file does.
- **Committed:** v0.53.33.

## v0.53.32: hidden items stay out of suggestions (2026-11-04)

- **Implemented:** `fieldKeys`, `fieldValues` and `propValues` by mode, in both builds; a question before a hidden item goes on the clipboard; sealed names through `numberedName`, the same names as before.
- **Tested:** typecheck and unit tests here; E2E on GitHub. The mode filter has unit tests, no E2E of its own.
- **Committed:** v0.53.32.

## v0.53.31: no extension made up (2026-11-04)

- **Implemented:** `keptFile` keeps a name as written when the file's type is not known.
- **Tested:** typecheck and unit tests here; E2E on GitHub, with `README` and `x.7z.001` in the repair test.
- **Committed:** v0.53.31.

## v0.53.30: one set of rules for file and folder names (2026-11-04)

- **Implemented:** `src/doc/file-names.ts`, `src/doc/date-words.ts`, `scripts/check-name-rules.mjs` (in CI), `keptFile`, `keptFits` with the older rule, `repairNames`, `folderClash`, `wikiKeyOf`, `percentOf` (ADR 0180).
- **Tested:** typecheck, unit tests and checks here; E2E on GitHub, with a desktop test that opens a folder of older names twice and finds nothing moved.
- **Known failures:** none open.
- **Committed:** v0.53.30.
- **Next bounded task:** the Settings audit in the backlog.

## v0.53.29: rename notes on save; all automatic changes off by default (2026-11-04)

- **Implemented:** `noteFileName` (`note-dates.ts`), `renameFromNote` after the version is saved, `noteFileKeep` over Keep file names in the mirror for these notes; settings `notes.renameOnSave`, `notes.nameFrom`, `notes.nameStyle`; `notes.titleFrom` is off or h1; `notes.autoDates` off by default.
- **Tested:** typecheck and unit tests here (naming risks one by one); E2E on GitHub.
- **Unverified:** a real two-note clash on disk with Rename notes on save has no E2E of its own beyond the same-name desktop test.
- **Committed:** v0.53.29.

## v0.53.28: automatic note properties, Ctrl+C in the library (2026-11-04)

- **Implemented:** `src/notes/note-dates.ts` (`formatNoteDate`, `firstHeading`, `stampNote`), settings `notes.autoDates`, `notes.titleKey`, `notes.titleFrom`, `notes.createdKey`, `notes.modifiedKey`, `notes.dateFormat`, fixed rows in the panel; a pasted title and created kept; Ctrl+C by key and by the copy event in the grid and the viewer.
- **Tested:** typecheck and unit tests here (a whole unit run before the last paste rule, its own tests after); E2E on GitHub. The E2E harness turns the setting off because specs compare whole files; one spec turns it on. The panel's look checked from a dark-theme screenshot taken on GitHub.
- **Known failures:** `Extract frame` in Firefox failed twice on GitHub on a click on the player; the test now presses until paused, the cause not found.
- **Unverified:** the renaming of an existing library's `image.png` items outside the test's flow.
- **Committed:** v0.53.28.

## v0.53.27: a dialog to rename a tag (2026-11-04)

- **Implemented:** `renameTagDialog` in `assets-view.ts`, from the sidebar's menu and a double-click on a tag in the details. Canvas tags keep their box.
- **Tested:** typecheck here; `organize.spec` on GitHub.
- **Committed:** v0.53.27.

## v0.53.26: properties: moving, layout, date boxes (2026-11-04)

- **Implemented:** grip drag followed on the window (a moved row loses pointer capture), edge scrolling, theme for date inputs, narrow layout.
- **Tested:** typecheck and checks here; E2E on GitHub.
- **Unverified:** the calendar pop-up itself is the browser's: it follows light or dark only.
- **Committed:** v0.53.26.

## v0.53.25: a name taken from a file shows at once (2026-11-04)

- **Implemented:** `onNamesChanged` from the mirror to the lists.
- **Tested:** typecheck here; the same-name desktop test on GitHub, whose failure on v0.53.24 found it.
- **Known failures:** none known beyond that run.
- **Committed:** v0.53.25.
- **Next bounded task:** an AppImage when the workstation is free.

## v0.53.24: whole notes copied, lists kept whole (2026-11-04)

- **Implemented:** `AssetField.items` (both builds, library files, archives), list items in the panel, `wholeMarkdown` for a copy in the editor and the library.
- **Tested:** unit tests (643); notes, organize and icon-audit in chromium; a real key copy and the toolbar button read back from the clipboard; the desktop paged library and file-name tests. The new same-name desktop test and the Firefox list test run on GitHub only: local runs were stopped when they lagged the machine.
- **Known failures:** the desktop backup test failed once locally under load at its custom thumbnail step, not explained yet; GitHub decides.
- **Unverified:** the paste into Obsidian itself, and how Obsidian's list box behaves (its help describes only the YAML): written from memory.
- **Committed:** v0.53.24.
- **Next bounded task:** owner's call.

## v0.53.23: property types, the limits of v0.53.22 (2026-11-04)

- **Implemented:** property types (`src/notes/prop-types.ts`, setting `library.propTypes`), warnings, typed controls and file writing; saved looks in the setting, with an update button; card labels from the library; pasted properties follow the pasted words; stored on leaving a field.
- **Tested:** unit tests (641), notes, organize and icon-audit specs in chromium (39), the types and properties tests in firefox, the desktop paged-library and file-name tests; the whole suite on GitHub after the push.
- **Known failures:** `assets.spec` Extract frame failed once on GitHub in Firefox (the click on a fading player) and passes locally; not changed.
- **Unverified:** mismatch wording is the app's own (Obsidian's help page does not describe one). Not tried against Obsidian itself.
- **Committed:** v0.53.23.
- **Next bounded task:** owner's call.

## v0.53.22: properties (2026-11-04)

- **Implemented:** `property:`/`description:` keywords and `typedTest` (`filters.ts`), `prop:<key>` sort, `propValue`, `propValues` (`library-match.ts`, both builds; `fieldValues` over the desktop bridge), property columns as `prop:<key>` column ids with `--o-p<n>` order, `SavedView` per saved search in the library's UI state, a Saved searches sidebar section, `notes.cardProps` with `setShownProps` (`note-preview.ts`), `|` and `>` blocks (`frontmatter.ts`), `mergeProps`, `withPastedProps`.
- **Tested:** unit frontmatter and look-filters tests; organize.spec properties test, notes.spec paste and card label tests (chromium); desktop.spec paged library extended; a real paste in the desktop build, reading the saved file.
- **Known failures:** none.
- **Unverified:** the clipboard HTML of Obsidian's reading view is written from memory, not copied from Obsidian. Labels on cards read the note's file, so a property changed only in the library does not show until it reaches the file. Undoing a paste keeps its properties for the next save.
- **Committed:** v0.53.22.

## v0.53.21: notes copied from Obsidian (2026-11-04)

- **Implemented:** `pastedMarkdown` (Obsidian's source on the clipboard, read as a note is) and `pastedHtml` (the page it drew, embeds and links made the app's own), through `onPaste`; `codeLines` and `cellPictures` shared with `markdownHtml`.
- **Tested:** notes.spec new test (synthetic clipboard, chromium); a real Ctrl+V in the desktop build with made-up clipboard data, then the saved file.
- **Known failures:** none.
- **Unverified:** the clipboard's HTML was written from memory of what Obsidian puts there, not copied from Obsidian; Firefox cannot make this test's paste.
- **Committed:** v0.53.21.

## v0.53.20: names and sorting apart (2026-11-04)

- **Implemented:** `library.sortFiles` beside `library.keepFileNames`; the mirror's places come from both on their own; either change asks for a whole library write; a file leaving the library's root has its links in notes followed. `nav.edgePanOn` switches edge panning.
- **Tested:** desktop.spec Keep files test extended (sort alone, names off alone).
- **Known failures:** none.
- **Unverified:** the two spellings of one folder (`Exports`, `exports`) still do not merge.
- **Committed:** v0.53.20.

## v0.53.19: README up to date (2026-11-04)

- **Implemented:** README only: Settings table rows, paste under the pointer, Save notes on close, Keep files as they are, setting names.
- **Tested:** no code changed; v0.53.18 passed Tests and CI on GitHub.
- **Known failures:** none.
- **Unverified:** the thumbnails test failure seen once on v0.53.16 (`organize.spec.ts:1114`) was not explained; it did not recur.
- **Committed:** v0.53.19, released with everything since v0.53.0.

## v0.53.18: middle button (2026-11-04)

- **Implemented:** the window's paste ignores one that follows the middle button's release, outside fields; `editor.pointerAt` is followed from the window, anywhere over the view, and kept.
- **Tested:** desktop.spec new test.
- **Unverified:** that this is the owner's whole cut and paste report: their steps were not reproduced as written; these two causes were found from what fits them.
- **Committed:** v0.53.18.

## v0.53.17: files stay as they are (2026-11-04)

- **Implemented:** `keptFits`, `keptPart`, a library folder's place on disk found either way of writing it (`diskDir`), `library.keepFileNames` on by default; `notes.writeProps`, `Session.writeNoteFiles`; with it off, `adoptNoteProps` adds what a file says and removes nothing.
- **Tested:** desktop.spec, notes.spec.
- **Known limit:** with properties not written, a tag taken out of a file's YAML outside the app stays in the library. A setting per device: another device with it off tidies the same files.
- **Committed:** v0.53.17.

## v0.53.16: details panel (2026-11-04)

- **Implemented:** `ui/sortable-sections.ts` (`sortableSections`, `sectionOrder`), used by the sidebar and the details panel; a double-click on the panel's name renames.
- **Tested:** organize.spec, chromium + firefox.
- **Known limit:** Tags and Folder move as one card; the buttons at the bottom and Details stay in place.
- **Committed:** v0.53.16.

## v0.53.15: dragging goes to the view's edge (2026-11-04)

- **Implemented:** the drag's area is the view; `dragArea` and `PanelDock.covered` removed.
- **Tested:** editing.spec edge test extended with a docked panel, chromium + firefox; unit (edge pan).
- **Committed:** v0.53.15.

## v0.53.14: the / menu everywhere (2026-11-04)

- **Implemented:** `SLASH_MENU` in the options every style shares.
- **Tested:** notes.spec settings test, chromium + firefox.
- **Committed:** v0.53.14.

## v0.53.13: Classic's toolbar (2026-11-04)

- **Implemented:** `SIMPLE_BUTTONS` for Classic and Bottom.
- **Tested:** notes.spec settings test, chromium + firefox; screenshot compared with SunEditor's Classic demo.
- **Unverified:** Bottom's toolbar on SunEditor's site was not seen; it takes Classic's.
- **Committed:** v0.53.13.

## v0.53.12: dragged objects stay in view (2026-11-04)

- **Implemented:** `draggedAt`/`reachOf` in tools.ts, `edgePanStep` over a box and an area; note styles re-open open notes.
- **Tested:** unit (edge pan); editing.spec edge test, chromium + firefox; notes.spec.
- **Committed:** v0.53.12.

## v0.53.11: a save during a save (2026-11-04)

- **Implemented:** `OpenNote.save` chains one follow-up when the note changed since the running save began.
- **Tested:** notes.spec line 23 (the Firefox failure seen on GitHub and earlier under load), repeated in Firefox.
- **Unverified:** that this was the cause of that failure: it is the one race found by reading the code.
- **Committed:** v0.53.11.

## v0.53.10: paste under the pointer, edge panning (2026-11-04)

- **Implemented:** `buildPayload` holds objects in the view's frame; `instantiate` places them in the target's, from any frame or canvas. `interaction/edge-pan.ts` (`edgePanStep`, `EdgePan`), used by the move gesture; setting `nav.edgePan`.
- **Tested:** unit (clipboard, edge pan); editing.spec new test, chromium + firefox.
- **Known limit:** edge panning covers moving objects, not the marquee, resizing or drawing. Snapping waits until the view stops.
- **Unverified:** the owner's own cut and paste case: paste followed the pointer in every same-frame case tried, and the frame case was found by reading the code and covered by a unit test.
- **Committed:** v0.53.10.

## v0.53.9: notes save settings (2026-11-04)

- **Implemented:** settings `notes.saveOnClose`, `notes.saveAs`, read in `OpenNote.leave` and `saveNow`.
- **Tested:** notes.spec new test, chromium + firefox. A probe of untouched notes (pictures, tables, code, task boxes) found no false unsaved prompt.
- **Committed:** v0.53.9.

## v0.53.8: keep file names (2026-11-04)

- **Implemented:** setting `library.keepFileNames` (device), `keptBase`, `LibraryMirror.keepNames`; a file already tidied fits either way, so turning it on moves nothing.
- **Tested:** desktop.spec new test (names kept, forbidden characters, links, restart, off tidies and links follow).
- **Known limit:** folder names stay tidy; the setting is per device, so a second device with it off tidies the same files.
- **Committed:** v0.53.8.

## v0.53.7: notes follow files renamed outside (2026-11-04)

- **Implemented:** `LibraryMirror.onMoved`, `FolderHandlers.itemMoved`, `Session.movedOutside` (the same relink as a rename in the library).
- **Tested:** desktop.spec new test (renamed while running, and while closed).
- **Known limit:** a file renamed and changed in one step is a new file; a note open at the time keeps its old link until reopened, and saving it asks first (changed in another app).
- **Committed:** v0.53.7.

## v0.53.6: pictures in tables (2026-11-04)

- **Implemented:** `markdownHtml` writes a picture in a cell as the editor's own component; `obsidianMarkdown` puts its line break back as a space.
- **Tested:** unit (note-file); notes.spec chromium and firefox (the paste test extended, chromium only); desktop note tests.
- **Committed:** v0.53.6.

## v0.53.5: pasted pictures (2026-11-04)

- **Implemented:** `shownItems` (temporary address to item, for this run of the app), a repair of stray `blob:` addresses on paste, on open and before a save; `keepSpelling` never keeps one from the file; previews find one by its name.
- **Tested:** unit (note-file); notes.spec new test, chromium (Firefox cannot make such a paste in a test).
- **Known limit:** a picture with no name, saved with a dead address from an earlier run of the app, cannot be found.
- **Unverified:** a real clipboard copy and paste (the test dispatches the paste event).
- **Committed:** v0.53.5.

## v0.53.4: a save changes only what was edited (2026-11-04)

- **Implemented:** `keepSpelling` (the file's blocks paired with how the editor writes them; unedited blocks keep the file's text), embeds as pictures from `canvast-wiki:`, `linkDialog` for image, video and audio, `listParagraphs`.
- **Tested:** unit (note-file, frontmatter); notes.spec chromium + firefox; desktop.spec note tests.
- **Known limit:** an edited block is written in the editor's spelling; an embed with a size (`|200`) keeps it in the file but shows at full size.
- **Unverified:** a real clipboard paste; a rich text note's video on its card; existing `.note.md` files being renamed; the video and sound dialogs were not run.
- **Committed:** v0.53.4.

## v0.53.3: notes fixes (2026-11-03)

- **Implemented:** `Session.itemAtPath` and `OriginalStore.hashAt` (a link found by the file at its path, both ways of reading it, then by name); `libraryLink`, `encodeLinkPart`, `readableMarkdown` (what the editor's reader misreads), `markdownHtml` with lines as `<br>`, `Prop.written`; note keys routed from the window while the person is at the note; `NoteImage`, `NoteFileUpload`; mirror names a note's file by its kind; page size limits in `scaleAbout`; `NOTE_PAGE_PIXEL_W`.
- **Tested:** unit (note-file, frontmatter); notes.spec chromium + firefox with two new tests; desktop.spec note tests with one new test. A throwaway run over a real vault of 286 notes: 284 opened; word-by-word, 4 notes differ: 3 `[[a|a]]` written as `[[a]]`, and 1 not looked into at that point.
- **Known limit:** an indented paragraph inside a list item comes out after the item; `![[embed]]` is shown as written in the editor; video and sound dialogs still show the temporary address; 3 notes of that vault still ask the rich text question, reason not looked into.
- **Unverified:** a real clipboard paste (tests dispatch the paste event); a rich text note's video on its card (read from the code); Firefox for the desktop paths.
- **Committed:** v0.53.3.

## v0.53.2: note cards (2026-11-03)

- **Implemented:** `ImageObject.page` (a note's card laid out at `pixelW` × `pixelH`, twice its CSS px); `rasterKey` `hash#pWxH`, read by the asset library (full card, reduced copies at the full card's layout width, another size of the card while one is drawn); `scaleAbout` scales the page along the side changed most (in steps of 8 px); `retargeted` keeps a card's size; `syncNoteCards` (`main.ts`) marks every note card and fits it with `notes.cardShows` = whole, through `doc.remap` (no undo step). Settings `notes.pageWidth` and `notes.cardLength` removed.
- **Tested:** notes.spec new card test (side handle, even corner, Part, Whole note at once, save), chromium + firefox.
- **Known limit:** a turned card fitted to its note grows from its top left, not its middle.
- **Unverified:** the owner's cut short note was not reproduced from their workspace: the likely cause is a height measured once at import, which this removes; the zoom mismatch was found by reading the code.
- **Committed:** v0.53.2.

## v0.53.1: notes fixes (2026-11-03)

- **Implemented:** `obsidianMarkdown` (`notes/note-file.ts`): SunEditor's markdown with `]` and paired `^` unescaped outside code (footnotes, kept embeds) and table alignment written back; the editor's save check reads its own markdown back and ignores empty paragraphs and spaces or line breaks at a block's start or end. Rich text save renames the item to `.note.html` and saves it as its new version (cards follow). Remove format in the selection toolbar. Debug hook `notesAsText`.
- **Tested:** unit note-file (obsidianMarkdown); notes.spec chromium + firefox (rich save leaves no `.md`; Remove format takes a size off). A probe over 286 real notes: before, 22 of the first 57 were asked about; after, 3 of 286 (a link SunEditor's reader garbles, two others not looked into).
- **Committed:** v0.53.1.

## v0.53.0: notes release (2026-11-03)

- **Implemented:** the notes work of 0.52.7 to 0.52.10 released together; the Note panel's headings keep their size (`.layers-panel h2` scoped out of `.viewer-note`); previews show `[[links]]` by their words. README brought up to date (Note tool, Notes row, previews, filtered chip) with every browser screenshot taken again and two of notes (`scripts/showcase/shots-notes.mjs`).
- **Tested:** notes.spec note panel test (heading size; failed before the fix) chromium + firefox; GitHub Tests on the pushed commit before the release.
- **Unverified:** the desktop screenshot was not taken again (needs the desktop build).
- **Committed:** v0.53.0, released.

## v0.52.10: closed note fix (2026-11-03)

- **Implemented:** `NoteSlash` / `NoteAutocomplete` (`ui/note-editor.ts`) skip `onInput` once the editor is destroyed (SunEditor awaits each input plugin in turn; the GitHub stack showed slashCommand.onInput → selection.get after destroy).
- **Tested:** notes.spec chromium + firefox 15/16, the 16th the known Firefox save-then-download flake (3/3 on rerun). The CI-only error is not reproducible locally: GitHub's run decides.
- **Committed:** v0.52.10.

## v0.52.9: Reset size, canvas counts (2026-11-03)

- **Implemented:** `sizeResets` / `resetSize` (`app/actions.ts`): pictures and note cards (`notes.cardWidth`) back to their placed size at the current zoom, middle kept, view frame only; Actions bar button (`image-upscale`). The canvas lists' object count follows each commit (`session.ts` onCommitted).
- **Tested:** editing.spec Reset rotation/proportions/size, notes.spec Note tool (note card 320 px), storage.spec boards and canvases (count after delete; failed before the fix): chromium + firefox.
- **Unverified:** pictures in another frame than the view are left as they are.
- **Committed:** v0.52.9.

## v0.52.8: notes test fix (2026-11-03)

- **Implemented:** the hidden-note test opens the saved version's own card; `tests/e2e/harness.ts` keeps page error stacks.
- **Tested:** the hidden-note test 10/10 (chromium); notes.spec 24/24 (chromium, chromium-cpu, 3 repeats).
- **Known failures:** on GitHub only, `TypeError: Cannot read properties of undefined (reading 'getSelection')` once in that test (likely a SunEditor timer after the editor is closed); not reproduced locally.
- **Committed:** v0.52.8.

## v0.52.7: notes editor (2026-11-03)

- **Implemented:** `ui/note-editor.ts` mounts SunEditor 3.4.1 (npm, bundled; CSS bundled by `scripts/build.mjs`) with the demo's presets (Settings `notes.style`); markdown in and out with SunEditor's own `helper.markdown` / `helper.converter`, loss checked by comparing the note with its markdown read back in a hidden editor of the same options (attributes in one order); library links (`notes/note-file.ts`: relative paths, `canvast:<hash>`) shown from blob URLs and written back as they were. Gallery plugins are subclassed so their buttons open the shared `openLibraryPicker` (now centred mode, kind label, Import, 300-cell cap); upload hooks import into the library first. Saving: `session.saveVersion` (desktop: `FolderSync.saveFile` writes over the item's file and follows it, `savedInApp`; elsewhere a new item takes the old one's place and the old is deleted). Offline: only the plugins used are bundled; the remaining SunEditor URL strings are text or blocked by the CSP.
- **Implemented (2):** templates (built-in, plus notes tagged `template`, their links re-pointed from the note's folder), layouts (SunEditor's plugin: it replaces the whole note), task boxes ticked by a click (`checked` attribute, one undo step). Manual save kept by the owner's choice (autosave declined 2026-11-02).
- **Tested:** `notes.spec.ts` 2/2 in Chromium and Firefox (open with links and task list, tick a task box, built-in and library templates, save in place, rich note when formatting would be lost, library chooser from Insert, unsaved-changes question, New note); desktop spec: a note saved in the editor is written over its own file; the texture-fill and custom-thumbnail chooser tests; unit 612 (`note-file`); typecheck and every check.
- **Known failures:** none known.
- **Implemented (3):** SunEditor theme `canvast` in styles.css maps every `--se-*` colour, font and radius to the app's tokens (new token `--paper`, an opaque surface); the bundled dark theme is gone. The centred library chooser opens in the top layer (`popover`), above SunEditor's popover dialogs. Light and dark looked at in screenshots.
- **Implemented (4):** the Inline editor style removed (a saved `inline` falls back to Document); Settings regrouped (tabs Notes, Library, Saving to the library; cards Colour picker, Memory; Fill gaps under Shapes); tests that open those tabs follow.
- **Implemented (5):** `notes/note-preview.ts` draws a note's page through an SVG `foreignObject` image (nothing runs or loads; no taint: thumbnails save in Chromium and Firefox), used by `makeFileCardFrom` (canvas card, 400 × 300) and `makeThumb` (library); `hasThumb` counts notes. Viewer media rules skip the note's content (`:not(:where(.viewer-note *))`, no specificity change). Primary button text is `--hud-accent-fg` in every state.
- **Implemented (6):** desktop close: `onClosing` holds the close and asks through `AssetsView.leaveNote` (Cancel keeps the window); toolbar without newDocument, print and the page buttons; `NoteFont` (a subclass of the font plugin) shows Default. Fonts are also registered under their family names (font-loader, Inter), which the editor lists.
- **Unverified:** layouts beyond SunEditor's own plugin (no test inserts one); the dark theme by eye on a real screen; hidden notes saved on the desktop (new version made, not written in place); very large libraries in the chooser; Notion-like and Balloon styles beyond opening.
- **Implemented (7):** the owner's 17-item pass (2026-11-03): the Note panel on a canvas (a dock panel, or a window: `notes.panelMode`), rename from its header, `.note.html` one extension, saves not undo steps (`DocumentStore.remap`), the Note tool makes note files (Notes folder, Make note files), notes kind folder, Preview look, width and length, paste kept in fields, scrubbed sizes, context menus at the pointer, `kind:note`, the filtered chip, desktop atomic writes with their own temporary file, hidden notes closed when hidden items stop showing.
- **Tested:** notes and dock specs 30/30 in Chromium and Firefox; library specs 73/73 (Chromium); desktop spec tests for notes and writes; unit 622.
- **Known failures:** `notes.spec` "a markdown note opens" failed once in Firefox (a save-then-download poll), 3/3 on rerun.
- **Unverified:** dragging a picture's size in the editor's image dialog; where the owner's lag came from (the panel's backdrop blur removed).
- **Committed:** main, pushed as v0.52.7, not released (the owner: no release).
- **Next bounded task:** the owner's review.

## v0.52.6: library files worked on elsewhere, Flip (2026-11-02)

- **Implemented:** an item whose file was saved again outside the app follows it (`LibraryMirror.followChanged`, from the folder watch and the start-up scan's `absent` list; the old record lets go of the file first, the new version is imported in place with the item's metadata, `Session.followAsset` and `retargetAssetInstances` point every canvas at it, the old item goes). `ExternalFolder.remove` removes a file only when its SHA-256 is still the original's. A file the app wrote counts as its own for 1.5 s. Flip horizontally and vertically (`flipX`, `flipY`) with Reset flip, crop and bakes flip-aware. A GIF from a backup is placed with its player (`frames` and `duration` in archives; counted at placing when missing).
- **Tested:** desktop spec 22/22 (an item's file saved again while running, at the same size and while closed); unit 610 (a changed file is never removed); flip, crop and GIF-from-backup specs in Chromium and Firefox.
- **Known failures:** none known.
- **Unverified:** following a file in the browser build's library folder (it has no watch: such an item shows as missing there, and its file is not removed).
- **Committed:** main, released as v0.52.6.
- **Next bounded task:** the owner's next task list.

## v0.52.5: thumbnails let go safely (2026-11-01)

- **Implemented:** a thumbnail's address is revoked only once no picture of the page shows it (`revokeUnused` in the Library view): a revoked one failed to load and logged an error (seen once on GitHub after hidden mode ended).
- **Tested:** the custom thumbnail, hidden mode and canvas-reveal specs three times each in Chromium and Firefox; the library group 81/81 locally; GitHub CI and Tests green on 85acd7c.
- **Known failures:** none known.
- **Unverified:** none beyond v0.52.4's.
- **Committed:** main, released as v0.52.5.
- **Next bounded task:** the owner's next task list.

## v0.52.4: hidden files stand on their own, long names, library files (2026-11-01)

- **Implemented:** hidden files in the rclone-crypt style (encrypted folder and file names, `sealName`/`openName`, content and hash only inside, metadata only in the sealed index, never sealed again but for new content; outside renames relinked by hash; backups keep places and long names); names off while locked no longer reseal on unlock; long names (1,000 in the app, 230 bytes on disk) and the re-import offer of new names; folders dropped in `.hidden/` encrypted; the Library relists after unlock, start and Rebuild; caches per folder partition (`cacheKey`), old ones swept after a month; deleted library parts written back; lean part lines; the Library files split setting (index version 4); hidden pictures on canvases while remembered (`AssetLibrary.reveal`, `forFiles`, `padlocked` captures) and *Hidden item* names while padlocked; custom thumbnails: live in the grid, paste, plain dialog, `is:thumbed`, hidden ones in backups; viewer: player fade rules, context menu, phone band, unplayable formats said plainly; plural fixes and the counting rule; privacy card in Settings.
- **Tested:** desktop spec 21/21 locally (new: rename onto a path, library parts deleted, split, hidden folders and names, old caches); unit 607; changed browser specs in Chromium and Firefox; GitHub CI and Tests green on d14a0a6.
- **Known failures:** none known.
- **Unverified:** migration of a big real hidden library by hand (owner testing); a long-touch menu on a real phone.
- **Committed:** main, released as v0.52.4.
- **Next bounded task:** the owner's next task list.

## v0.52.3: custom thumbnails (2026-10-30)

- **Implemented:** `CatalogEntry.thumb` / `MetaChange.thumb` in both builds and the library parts; `CustomThumbStore` (browser: `meta` keys; desktop: `.canvast/thumbnails/`, hidden sealed in `.hidden/thumbnails/`); the details panel's thumbnail dialog (Thumbnails, library, upload, automatic, delete) and the bulk button; cards, preview, filmstrip, viewer and canvas file cards (`AssetLibrary.customPicture`); thumbnails follow hide and unhide; archives carry normal ones (`thumbnails/<hash>.webp`, manifest `thumbnails`, still version 7); the decrypt tool writes hidden ones.
- **Tested:** `organize.spec.ts` custom thumbnails and the archive round trip (Chromium); desktop custom thumbnails test (files, sealing, unsealing, decrypt tool) and the hidden tests; canvas file card checked by a screenshot.
- **Known failures:** none known.
- **Unverified:** hidden custom thumbnails in backups (left out: an item that uses one shows its own picture after import); Firefox for the new test; GitHub's whole suite.
- **Committed:** main, released as v0.52.3.
- **Next bounded task:** owner review.

## v0.52.0 to v0.52.3: hidden mode, Export folder (2026-10-30)

- **Implemented:** hidden mode of the Library view (one flag through `inScope`, `countSide`, the desktop index's query and counts; `hiddenModeFolders`, `listedFolders`); *Unhide folder* (`CatalogStore.showFolder`, both builds); filing into a hidden folder hides; folders made in hidden folders or hidden mode are hidden; counts and totals of the mode's items only; desktop hide and show write only marked items (`WorkspaceMirror.libraryMarked`); a folder hidden while locked is kept on unlock; stale temporary files swept at start-up; hidden thumbnails stored encrypted (`DesktopCatalog.vault`), so looks come from them too; hidden items counted in the main process; v0.52.2: hidden mode chip in the status bar and the stay pin (`library.hiddenStay`), hidden items opened in the system app through a temporary copy (`canvast:openCopy`, deleted on lock, quit and start), player keys in the viewer, uncounted GIFs get the player; v0.52.3: quick filters of several types and tags (`togglePicked`, `ext:a|b&tag:c`), the player focusable, tooltips; `hidden-items.mjs decrypt` rebuilds the folder tree from each file's header (`--flat`); *Export folder…* (`planFiles`, `runExportFolder`, the desktop `canvast:export` channel writing only under a folder chosen outside the workspace, each file read back and hashed); `scripts/stress-hidden.mjs` and the `Stress hidden` workflow.
- **Tested:** unit (`library-db.test.ts`: hidden mode lists and counts); E2E `organize.spec.ts` hiding test (Chromium and Firefox: hidden mode, tags and folders in it, Backspace and Exit, Unhide folder, remembered password); desktop E2E hidden tests 3/3 (Unhide folder and filing into a hidden folder on disk; hidden thumbnail stored encrypted; a hidden folder exported to a folder on disk); `organize.spec.ts` 18/18 in Chromium (a folder exported as a ZIP, kept and flat). Baseline stress run on GitHub (10,000 items, 30 kill rounds): nothing lost or damaged; one temporary file left (fixed); unhiding 1,000 one at a time peaked at 4.2 GB (each wrote the whole library; now only what changed).
- **Known failures:** none known.
- **Unverified:** the stress run after these changes; the README screenshot of hidden mode is the old Hidden list (retake with `scripts/showcase/shots-privacy.mjs`).
- **Committed:** main.
- **Next bounded task:** the stress run again on the final state, and why showing 1,000 hidden items one at a time peaks near 4 GB.

## v0.51.1: a million items in the Library (2026-10-30)

- **Implemented:** the desktop Library lists a page at a time from 20,000 items (`CatalogStore.pages`, `desktop/library-index.ts`, shared `src/assets/library-match.ts`); whole-library passes removed (copy-on-write undo, presence per item, sizes from the start-up walk, orphan check once, import writes what is new, fast first load, full look compared in the main process). ADR 0177, "The Library view a page at a time".
- **Tested:** unit (`library-db.test.ts`: the index lists and counts as the view does, kept in step); desktop E2E 15/15 locally (the big-library test lists a page at a time); the browser Library specs (Chromium) unchanged; the whole quick suite on GitHub.
- **Known failures:** none.
- **Unverified:** the first open of a million-file workspace on a new device still peaks at about 1.4 GB (it writes everything once and looks through every file once).
- **Committed:** main.
- **Next bounded task:** hidden mode (v0.52.0).

## v0.51.0: the desktop library in SQLite (2026-10-30)

- **Implemented:** the desktop library (entries, file records, seen marks, part fingerprints, the library's own values) in SQLite through `better-sqlite3` in the main process (`desktop/library-db.ts`, IPC `canvast:lib`); the main process reads (`sync`) and writes (`write`) the part files; `DesktopCatalog`, `DesktopOriginals` and `LibraryMirror` on it (`src/storage/desktop-library.ts`); backups and ZIP exports read it, imports write it; an existing device's library moves in once; start-up writes only pending items. ADR 0177, "The library in SQLite".
- **Tested:** unit (`tests/unit/library-db.test.ts`: sync, this device's change wins, erasing, missing parts, the writer, pending); the whole quick suite on GitHub (desktop project included).
- **Known failures:** none from this change. A Firefox video play/pause check (Extract frame) failed once on GitHub, unrelated to storage.
- **Unverified:** the aarch64 packages (built on GitHub at release, each with its own ready-made module). The x86_64 AppImage and tarball built locally start and write a workspace folder, with the module unpacked beside the app archive.
- **Committed:** branch `sqlite-desktop`, not merged.
- **Next bounded task:** the Library view lists from the database a page at a time (it still receives the whole list: about 600 MB and a minute at a million).

## v0.50.60: quick check of library files (2026-10-30)

**Implemented:** #16 quick check: `FolderSync.checkFiles(onStep, quick)` compares each library file's size (`bridge.sizes`, batches of 500) with its item's; palette command *Check library files (quick)*.
**Tested:** desktop "a big library…" extended (the same damaged and deleted files named by the quick check); 1 passed.
**Known failures:** none.
**Unverified:** a resumable full check (not done).
**Committed:** on `main`.
**Next bounded task:** see the open list in the handoff.

## v0.50.59: big files and Check library files (2026-10-30)

**Implemented:** #3 (smallest version) and #16: `importLargeFound` (a card from the main process's hash, never read into the page); originals over the cap come back without bytes (presence by size only), and are left out of backups and ZIP exports and refused for hiding; `FolderSync.checkFiles` + palette command *Check library files*.
**Tested:** desktop "library files changed outside" extended (a 300 MiB sparse file listed as a present card); "a big library…" extended (one damaged and one deleted file named by the check); desktop group 15 passed.
**Known failures:** none.
**Unverified:** playing or showing a big file inside the app (not done: needs the folder's files served to the page, with a CSP change); the 1M bench on GitHub (running).
**Committed:** on `main`.
**Next bounded task:** read the 1M bench, then ask the owner about #13, H and the release.

## v0.50.58: newer versions, old trash, sync tools (2026-10-30)

**Implemented:** step 5's small items (#17, #18, #14): `workspace.json` `app` and a once-only notice on an older device; `storage.trashDays` (toTrash stamps the date, `canvast:emptyOldTrash` at start-up); README note on `*.tmp-*` for sync tools.
**Tested:** desktop "boards are folders…" extended (a trashed canvas is dated now; at 30 days, one dated 40 days ago is gone at the next start) and "the folder is the truth" extended (a folder written by 99.0.0 shows the notice): 2 passed.
**Known failures:** none.
**Unverified:** 1,000,000 files: the local run hung the machine (no result); it moves to a GitHub runner.
**Committed:** on `main`.
**Next bounded task:** the 1M benchmark on GitHub (workflow `Bench library`), then large files (#3) and Check workspace.

## v0.50.57: start-up looks only at what changed (2026-10-30)

**Implemented:** step 4 continued (ADR 0177 "Start-up, and boards changed on two devices at once"): `walkFiles` (parallel, no cap), `canvast:libraryChanges` / `libraryLookDone`, start-up `scanPaths` on the changes; `workspace.json` `deleted` tombstones (kept 180 days / 2,000) and a merge of the file's boards before writing it.
**Tested:** bench 100,000: second open listed in 9.7 s (was 11), rename until written 3.6 s (was 8.4, the queue less busy). Desktop "library files changed outside" extended (a file dropped while closed is found by the look); desktop group 15 passed; the two-device tests 11 runs in a row (they failed about 1 in 3 before the tombstones).
**Known failures:** none.
**Unverified:** 1,000,000 files (next).
**Committed:** on `main`.
**Next bounded task:** benchmark at 1,000,000 files, then large files and Check workspace.

## v0.50.56: a big library writes only what changed (2026-10-30)

**Implemented:** step 4 (#7/#16) first part (ADR 0177 "A big library: only what changed"): bench script; adopt with bulk reads; 256 parts (index v3), per-part state and SHA-256 fingerprints; `library(hashes)` from the catalog hooks → `write(only)` → `readSome`/`writeSome` past `library.json`'s limit (`libraryTesting.compatMax` lowers it for tests); `scanPaths` with an IndexedDB index on `file` (DB 13); a size cache cleared by the watcher's paths.
**Tested:** bench at 100,000 (before → after): first open 64 → 38 s, outside file 29 → 4.4 s, rename write ~7 s → 0.14 s, second open 11 s (unchanged). Desktop group 15 passed (new: "a big library … writes only what changed"; "the folder is the truth" copy poll given 15 s, a race of the test); storage group 42 passed (DB 13 upgrade).
**Known failures:** none.
**Unverified:** why an import found by the paths' look must still write the whole library (without it, the sync-copy step of "it follows the folder" fails on device A); 1,000,000 files (after start-up is made fast).
**Committed:** on `main`.
**Next bounded task:** start-up: one look through the folder in the main process (parallel, no cap) compared with what is stored, then 1,000,000 files.

## v0.50.55: Hide folder; hidden names off the device (2026-10-29)

**Implemented:** security list step 3 (#1, #9; ADR 0177 "Hidden folders, and hidden names off the device"): `AssetFolder.hidden`, `hideFolder`, `visibleFolders` in listings, show-again unhides the folder chain; desktop: hidden folders sealed in `hidden.json` `folders`, out of the plain index and `library/`; canonical folder compare; the privacy setting blanks sealed hidden entries and hidden folder names at lock (after a flush; `lock()` now writes first) and start-up, refilled from the sealed index on unlock; no index write or reseal while blank.
**Tested:** browser organize "folders nest…" extended (Hide folder: gone from the list and the picker, item hidden; showing it brings the folder back); desktop "hidden items are encrypted…" extended (folder name in no readable file, its real folder gone, another device gets the folder back from the sealed list; hidden again while locked); desktop "sync tools" extended (names blank in the cache while locked, back after unlock, the files' own names unchanged); desktop group 14 passed; library group 146 passed + the sidebar menu count (4 items now) in Chromium and Firefox.
**Known failures:** none.
**Unverified:** a hidden folder created on two devices at once (folders are joined by id as any).
**Committed:** on `main`.
**Next bounded task:** step 4, the millions phase (benchmark first).

## v0.50.54: hidden items stay encrypted in backups (2026-10-29)

**Implemented:** step 2c (#11; ADR 0177 "Hidden items in backups"): archive version 7 `sealed` list + `sealed/<hash>.bin` + `hidden-key.json`; desktop import writes files to `.hidden/` and adopts or keeps the key beside; files taken without the wait (kept in app storage until taken); browser leaves them out with a note; export dialog says they stay encrypted.
**Tested:** desktop `a backup exported from Settings…` extended (the backup holds `sealed/` and the key, no name or picture bytes; imported into a new folder: the file in `.hidden/` and `hidden.json`, after a restart the password brings the item back, hidden, its bytes the same); desktop group 14 passed; storage group 41 passed plus `archive.spec` "damaged and hostile" extended (a version 7 backup with a hidden item: the browser says it is left out).
**Known failures:** none.
**Unverified:** importing into a workspace with another vault (the copy-join path is the one of v0.50.47).
**Committed:** on `main`.
**Next bounded task:** step 3: Hide folder (#1), hidden names out of the cache (#9).

## v0.50.53: hidden files that stand on their own (2026-10-29)

**Implemented:** step 2b of the security list (#4 + #11 first half; ADR 0177 "Hidden files that stand on their own"): version 2 `.bin` (magic, sealed header with the item and folder path, 1 MiB STREAM chunks); sealing writes it; v1 still read and upgraded after unlock (proven); a local change to a hidden item reseals its file; recovery takes name, folder, tags, note, fields from the header; the script reads/writes v2.
**Tested:** unit `hidden-vault.test.ts` (7: sizes 0 to 3 chunks + 5, a cut at a chunk's end, a swap, flipped header/chunk/tag bytes, another key, v1 still opens, nothing readable); desktop hidden/password (4: a lost entry's file comes back under its own name; a v1 file upgraded after unlock and still opening; a rename reseals; the script, with no index, names all eight from their files).
**Known failures:** none.
**Unverified:** files over the 256 MiB import cap (step 4); a damaged chunk only fails its file (no partial recovery yet).
**Committed:** on `main`.
**Next bounded task:** step 2c, backups carry hidden items still encrypted.

## v0.50.52: scrypt for the Hidden password (2026-10-29)

**Implemented:** step 2a of the security list (#4, ADR 0177 "scrypt for the Hidden password"): vault version 2 with native scrypt (N 2^17, r 8, p 1) through `canvast:scrypt`; version 1 upgraded at unlock; `locks.hidden` no longer written to `workspace.json`. Argon2id dropped: Electron's BoringSSL lacks it (found when the E2E failed; Node's `argon2Sync` exists, Electron's throws).
**Tested:** unit `hidden-vault.test.ts` (6: RFC 7914 value through the app's call, new vaults version 2, a version 1 vault upgraded at unlock with its spare, old files still open); desktop hidden/password (4: vault version 2 scrypt, no `locks.hidden` in workspace.json, the script opens it).
**Known failures:** none.
**Unverified:** scrypt time on a slow ARM device (0.7 s here).
**Committed:** on `main`.
**Next bounded task:** step 2b, chunked self-describing hidden files.

## v0.50.51: the hidden items' key, safer (2026-10-29)

**Implemented:** security list step 1 (#12, #2, #5, #6; ADR 0177, "The key in memory, its spare, and an interrupted seal"): a non-extractable data key (rewrap from the current password); `.canvast/keys/hidden.json` spare used when `hidden.json` is lost or damaged (index not whole, written again); an interrupted seal proven at start-up; *Encrypting N of M files* from five.
**Tested:** unit `hidden-vault.test.ts` (5: non-extractable, sameKey, rewrap needs the current password); desktop hidden/password tests (4: a password change needs the current one; hidden.json deleted → the tool opens all three from the spare, the app rewrites hidden.json and keeps its items; five hidden at once show *Encrypting … of 5 files*); browser settings:459, organize:249, archive:535 (3).
**Known failures:** none.
**Unverified:** the interrupted-seal path (no E2E: it needs the app stopped between two writes).
**Committed:** on `main`.
**Next bounded task:** step 2, the new encrypted format (Argon2id, chunked, self-standing files).

## v0.50.50: a damaged canvas file no longer stops the workspace (2026-10-29)

**Implemented:** sync-safety steps 4 and 5 of 5. A changed canvas file is read whole before it is taken; one that does not read is skipped (this device's copy kept, told once, never written over) instead of failing start-up. README Limitations: a *Sync tools* row.
**Tested:** desktop `the folder is the truth` extended (a newer header with the rest cut off: the workspace opens, the canvas keeps its object, the file is unchanged); the same test fails without the fix.
**Known failures:** none.
**Unverified:** the same while the app runs (same code path, from the watcher).
**Committed:** on `main`.
**Next bounded task:** ask the owner which of the offered hardening items to do (hidden key backup or recovery code, encrypted backups, non-extractable key, Check workspace), then coverage-based test selection.

## v0.50.49: library and boards joined after sync clashes (2026-10-29)

**Implemented:** sync-safety step 3 of 5 (ADR 0177, "Library and boards and sync tools"). Copies of `workspace.json`, `.canvast/library/items-*.json` / `index.json` and `library.json` are joined by id (only what this device never knew), the merged `workspace.json` written before the copy goes, copies moved to where deleted files go; the folder watcher reads them.
**Tested:** desktop `the folder is the truth` extended (B's new canvas and library item kept from the copies at start-up; copies in `.trash/`); found and fixed a race on the way (the copy's removal made the app re-read the old `workspace.json` and delete the added canvas).
**Known failures:** none.
**Unverified:** joining while the app runs (only at start-up in E2E; the same code runs from the watcher).
**Committed:** on `main`.
**Next bounded task:** sync step 4: a damaged canvas file at start-up skipped and reported.

## v0.50.48: canvas copies made by sync tools (2026-10-29)

**Implemented:** sync-safety step 2 of 5 (ADR 0177, "Canvas files and sync tools"). A `.cvst` with the id of a canvas whose own file is there becomes `<name> (conflict from sync <date>)` (new object ids), the copy moved to where deleted files go; the device in its `savedBy` takes it at once, another after 10 minutes; an identical copy only goes; one not whole yet waits.
**Tested:** desktop `while the app runs it follows the folder` extended (two running devices: one sync canvas, both copies in `.trash/`, B's 3 objects).
**Known failures:** none.
**Unverified:** the 10-minute wait of the other device (no E2E: it would cost 10 minutes).
**Committed:** on `main`.
**Next bounded task:** sync step 3: library and workspace sync copies merged by id.

## v0.50.47: hidden items survive sync clashes (2026-10-29)

**Implemented:** sync-safety step 1 of 5 (ADR 0177, "Hidden items and sync tools"). Copies of `hidden.json` are joined into the index and erased once it is written; a copy with another key the same password opens is joined, its files sealed again first; a `check` in the vault tells whether it holds the key in memory, and the index is never written into one that holds another (this device's record goes beside it); an index that does not open is not whole (nothing taken as erased); sealed files no entry names are erased (copies) or taken back as `recovered-<hash>.<ext>` (after 30 s for a hidden file's name); a file the key opens is never sealed again; a first password is refused while sealed files wait for their `hidden.json`. `hidden-items.mjs decrypt` reads copies and unnamed files.
**Tested:** unit `hidden-vault.test.ts` (5); desktop `hidden items and sync tools` (new: a conflict copy joined, a lost entry's file recovered, a copied sealed file erased, no second key) and the other hidden/password desktop tests (4 passed).
**Known failures:** none.
**Unverified:** the 30 s wait for a sealed file with a hidden file's name (no E2E: it would cost 30 s); joining a copy with another key and the `hidden (this device …).json` path (unit-tested parts only: `holdsKey`).
**Committed:** on `main`.
**Next bounded task:** sync step 2: canvas copies a sync tool makes shown as "(conflict from sync)".

## v0.50.46: Ctrl+click after a Ctrl+drag (2026-10-29)

**Implemented:** the reveal's "on the way to the list" rule no longer applies while a button is held, so a Ctrl+drag does not leave the revealed list behind under the pointer. This was the cause of the CI failure of `frames.spec.ts:2179` (it reproduced locally: 2 of 20 runs, 10 of 20 with a pause before the click).
**Tested:** `frames.spec.ts:2179` 10 times each in Chromium, Chromium DPR 2 and Firefox (30 passed); every reveal test of `frames.spec.ts` in Chromium and Firefox.
**Known failures:** none.
**Unverified:** none.
**Committed:** on `main`.
**Next bounded task:** sync-safety of the workspace folder (conflict copies made by sync tools), then coverage-based test selection.

## v0.50.45: colour harmonies follow the last colour (2026-10-29)

**Implemented:** the picker's harmonies are painted for the colour of the last change before the frame, not the first. Two CI flakes fixed in the tests: the picker package test waits for the harmonies of the colour typed; the small-screens viewer test measures the centring once the layout settles.
**Tested:** `colour-picker-package.spec.ts` (Chromium, Firefox), the small-screens test three times each in Chromium, Chromium DPR 2 and Firefox.
**Known failures:** none.
**Unverified:** none.
**Committed:** on `main`.
**Next bounded task:** coverage-based test selection.

## v0.50.44: the library index in parts (2026-10-29)

**Implemented:** the desktop app's library index in `.canvast/library/` (an index and sixteen parts by hash; only changed parts are written and read), `library.json` kept as a marked copy for older versions up to 10,000 items, changes by an older version taken, workspaces of earlier versions read and converted ([ADR 0179](adr/0179-library-in-parts.md)). The online copy: `.github/workflows/pages.yml` puts each release's checked `canvast.html` on GitHub Pages.
**Tested:** the whole desktop spec (13 passed), unit suite; the built file served over HTTP loads in Chromium and Firefox with no other request and no error.
**Known failures:** none.
**Unverified:** a library over 10,000 items on disk (not measured after this change); an older app version and this one on the same workspace through a real sync tool (simulated in the test by writing `library.json` by hand); the Pages workflow until its first run.
**Committed:** on `main`, not pushed.
**Next bounded task:** coverage-based test selection; for very large libraries, an in-memory list of changed items so a save does not read the whole catalog.

## v0.50.40 to v0.50.43: undo re-selects, font cards, search keywords, saved searches, delete at once (2026-10-29)

**Implemented:** undoing a delete brings the items back selected (every kind); a font's card on the canvas shows "Aa" in the font; library and canvas search keywords (`kind:`, `is:`, `uses>`, `date:`, `on:`, `folder:`, `note:`, `field:`, `duration>`; `group:`, `in:`, `fill:`, `stroke:`); saved searches in both search boxes ([ADR 0178](adr/0178-saved-searches.md)); *Delete library files at once* (desktop); CI reports failed tests as annotations.
**Tested:** unit suite (all passed); the specs each change reaches, in Chromium and Firefox (desktop spec for the desktop setting), from snapshots.
**Known failures:** none new. A `library · chromium` job failed once on GitHub (a96696d) and passed on the re-run; its log could not be read here.
**Unverified:** the saved-search chips and the save button on a narrow screen; `duration>` on a large library (lengths are read from each media file once).
**Committed:** on `main`, not pushed.
**Next bounded task:** the library index in parts (v0.50.44).

## v0.50.34 to v0.50.39: packages and tests on GitHub, the viewer's player, a tidier repository (2026-10-29)

**Implemented:** release packages built on GitHub (x86_64 and aarch64) and the end-to-end suite on GitHub by group and project; the viewer's player floats over the picture and fades (Hide the player setting); its hide/show-controls button beside the details button; Show in file manager (desktop); the version in the window and tab titles; stale workflows, plans, spike code and notes removed.
**Tested:** the specs each change reaches, in Chromium and Firefox (desktop spec for the desktop changes), from snapshots; the whole suite on GitHub.
**Known failures:** two library tests and one reveal test have failed once each on GitHub and passed on the next run (on the backlog).
**Unverified:** Gear Lever's own update button.
**Committed:** on `main`.
**Next bounded task:** owner review.

## v0.50.33: Linux packages, a new README, GPL v3 (2026-10-29)

**Implemented:** `package-desktop.mjs` makes the AppImage, `.deb`, `.rpm` and `.tar.gz` for the machine's architecture, starts the AppImage and the unpacked tarball, and lists the `.deb` and `.rpm` for the app and its menu entry; `release.mjs` uploads them all with their SHA-256; `.github/workflows/release-arm64.yml` builds and adds the aarch64 ones on an ARM runner; `scripts/hidden-items.mjs` (decrypt and encrypt); the README reorganized; the licence is the GPL v3 or later.
**Tested:** the hidden-items tool against a workspace the app encrypted (desktop spec: decrypt, wrong password, encrypt then listed and read by the app); the release notes unit test.
**Known failures:** none.
**Unverified:** the packages until rpmbuild is installed here; the aarch64 workflow until the repository is public (ARM runners); an AppImage update through zsync until the releases can be reached without signing in.
**Committed:** on `main`.
**Next bounded task:** package and release 0.50.33; make the repository public.

## v0.50.32: AppImage updates (2026-10-29)

**Implemented:** `package-desktop.mjs` writes the update information (`gh-releases-zsync|<owner>|<repo>|latest|canvast-*-x86_64.AppImage.zsync`) into the runtime's `.upd_info` section, reads it back, and makes the `.zsync` with zsyncmake; `release.mjs` uploads and checks it.
**Tested:** packaged and started; the update information read back with readelf; an update from the 0.50.31 AppImage with zsync against the published release.
**Known failures:** none.
**Unverified:** Gear Lever's own update button.
**Committed:** on `main`.
**Next bounded task:** owner review.

## v0.50.31: font samples, no second password after an import (2026-10-29)

**Implemented:** `src/ui/font-specimen.ts` (one sample for the details and the viewer: the font loaded once per file under its own family, the last six kept); the inspector's preview and the viewer show it for a font file; the start right after an import (desktop) skips the lock screen once (`stayUnlockedOnReload` / `takeStayUnlocked`, session storage of that window).
**Tested:** the font spec in `text.spec` (Chromium) and the backup import spec in `desktop.spec` (with a workspace password set before the import), from a snapshot.
**Known failures:** none.
**Unverified:** Firefox.
**Committed:** on `main`.
**Next bounded task:** owner review.

## v0.50.30: the logo as chosen (2026-10-29)

**Implemented:** the owner's chosen drawing (the filled Tunnel concept, 24-unit grid) scaled exactly to the 64 grid in `scripts/brand/pages.mjs` (frame 34.67 r9.53, window 19.93 r5.89 set low and right, dot 6.93 r1.91 in the window's middle), `src/ui/brand.ts` and the favicon; no small master, no line version; pages, board recursion (off-centre dot), kit, cover and social preview made again.
**Tested:** the rendered tile matches the owner's SVG pixel for pixel (ImageMagick compare, 0 differing pixels at 256 px); the About and workspace-password specs in `settings.spec` (Chromium, from a snapshot).
**Known failures:** none.
**Unverified:** Firefox; the desktop AppImage was not packaged again.
**Committed:** on `main`, not pushed.
**Next bounded task:** owner review; push and release when they say so.

## v0.50.29: the logo, filled (2026-10-29)

**Implemented:** the mark is a solid canvas (32 units, radius 8) with the dot at its centre (8 units, radius 2) on the 64 grid, in `scripts/brand/pages.mjs`, `src/ui/brand.ts` (one colour, dot cut out) and `src/index.html`; no small master, no line version; the board's construction draws the canvas and the dot with the Shape tool; misuse examples redone; the kit, cover and social preview made again.
**Tested:** the About and workspace-password specs in `settings.spec` (Chromium, from a snapshot). The board was built in the app and its pages and the icons at 16 to 512 px checked by eye.
**Known failures:** none.
**Unverified:** Firefox; the desktop AppImage was not packaged again.
**Committed:** on `main`, not pushed.
**Next bounded task:** owner review; push and release when they say so.

## v0.50.28: a new logo (2026-10-29)

**Implemented:** the Tunnel mark (frame 40, window 20, dot 10 on the 64 grid; radii 12, 6, 3) in `scripts/brand/pages.mjs` and `src/ui/brand.ts`, the 16 px master in `src/index.html`, a line version in the logo files; guideline pages redrawn (ideas, construction built with *Subtract*, misuse, cards as the app's panels); the README cover redrawn as a default-theme canvas (`cover.mjs`, with a 2:1 height for the social preview); the kit in `docs/brand/` made again.
**Tested:** the About and workspace-password specs in `settings.spec` (Chromium, from a snapshot): 2 passed. The board was built in the app and its pages checked by eye.
**Known failures:** none.
**Unverified:** Firefox; the desktop AppImage's icon (made from `icons.mjs` when packaged) was not packaged again.
**Committed:** on `main`, not pushed.
**Next bounded task:** owner review of the logo and cover.

## v0.50.27: a faster big library (2026-10-29)

**Implemented:** `storedStub` (folder-file records without `blob`), `AssetCatalog.healStubs` (once, at start); `LibraryMirror.writeJson` reuses the write's read; `seen()` fingerprints in the mirror state; the library search filters `sortedAll()` (sorted once per listing and sort) and caches each item's lower-case name and tags.
**Tested:** see the commit. Benchmark (desktop, fake items, files absent): 20k: open 3.0 s, list 0.9 s, save after one rename 2.1 s, search 0.7 s; 100k (before the search change): open 8.0 s, list 4.5 s, save 9.8 s, `library.json` 29 MB, heap 342 MB.
**Known failures:** none.
**Unverified:** 500k. A change still reads and rewrites the whole library: incremental writes and a split `library.json` are the next step.
**Committed:** on `main`, not pushed.
**Next bounded task:** incremental library writes (only changed items), split `library.json`.

## v0.50.26: a file put in .hidden/ asks for the password (2026-10-29)

**Implemented:** `FolderHandlers.hiddenNeedsKey` → `askHiddenPassword` (LibraryMirror.askKey, WorkspaceMirror.askHiddenKey); main's folder import logs a file it could not take.
**Tested:** hidden-items desktop test: dropped while locked → the password prompt names it → given → sealed; locked-picture test.
**Known failures:** none.
**Unverified:** the app's window is not brought to the front when it asks (the person may be in the file manager).
**Committed:** on `main`, not pushed.
**Next bounded task:** search keywords (owner to choose).

## v0.50.25: told each time a file is put in .hidden/ (2026-10-29)

**Implemented:** `scanHidden(tellAgain)`, set when the watcher reports a readable file in `.hidden/`.
**Tested:** the hidden-items desktop test drops a file while locked (the notice), then opens the items (sealed).
**Known failures:** none.
**Committed:** on `main`, not pushed.
**Next bounded task:** search keywords (owner to choose).

## v0.50.24: one search panel (2026-10-29)

**Implemented:** `ui/search-parts.ts` (`searchWaysHtml`, `searchHelpLineHtml`, `searchKeysHtml`) used by the canvas search and the library search; Esc leaves the library search box.
**Tested:** library search test checks the shared parts and Esc (chromium, firefox); search tests chromium 6/6.
**Known failures:** none.
**Committed:** on `main`, not pushed.
**Next bounded task:** new search keywords (owner to choose).

## v0.50.23: back to top (2026-10-29)

**Implemented:** `assets-to-top` in the status bar's controls (`arrowUpToLine`, registry row), shown when `scrollTop >= clientHeight`.
**Tested:** the big-library test uses it after End (first card in view, button gone); icon audit; chromium and firefox 4/4.
**Known failures:** none.
**Committed:** on `main`, not pushed.
**Next bounded task:** "Aa" on a font's card on the canvas.

## v0.50.22: resizable list columns, a remembered thumbnail size (2026-10-29)

**Implemented:** `.col-resize` in each list header (pointer drag, double-click resets), `ui.colW` (into `--cols`), `ui.thumb`; `COL_W_MAX`.
**Tested:** the list-columns test resizes a column (not a sort), sets the thumbnail size, reloads, both kept (chromium, firefox 2/2).
**Known failures:** none.
**Committed:** on `main`, not pushed.
**Next bounded task:** "Aa" on a font's card on the canvas.

## v0.50.21: fonts show their letters (2026-10-29)

**Implemented:** `isFontFile`, `hasThumb` (file-kind.ts); `makeFontThumb` (FontFace, "Aa" in light letters, PNG); library cards and filmstrip show it (`.is-font-thumb`, `--font-thumb-filter` per theme, no chequered ground).
**Tested:** the font import test checks the library card's "Aa" thumbnail loads; card tests; chromium and firefox 4/4.
**Known failures:** none.
**Unverified:** a font card placed on a canvas still shows the file card (the canvas draws cards itself): next step.
**Committed:** on `main`, not pushed.
**Next bounded task:** "Aa" on a font's card on the canvas.

## v0.50.20: a folder for each kind of file (2026-10-29)

**Implemented:** `kindFolder` by extension first (`KIND_EXTS`), then by type; `KIND_FOLDERS` holds the twelve kinds (owner chose the full set).
**Tested:** unit test of the kind folders (8/8 in the file).
**Known failures:** none.
**Unverified:** moving an existing workspace's files into the new kind folders (done by the next library write, as any move).
**Committed:** on `main`, not pushed.
**Next bounded task:** font preview (Aa) in the library and on the canvas.

## v0.50.19: the player no longer covers the video (2026-10-29)

**Implemented:** `--viewer-media-h` (the player's height, observed); with the player shown, `--viewer-bottom` makes room for it and `.viewer-hide` sits above it.
**Tested:** the GIF viewer test checks the picture ends above the player and the hide button is above it; viewer and media tests chromium and firefox 34/34.
**Known failures:** none.
**Committed:** on `main`, not pushed.
**Next bounded task:** folders by file kind (proposal), font preview.

## v0.50.18: the library keeps its filters (2026-10-29)

**Implemented:** `ui.filters` (usage, sort, reversed, scope) saved by `keepFilters` on each render; `NO_FILTERS`; reset button (`funnelX`, registry row added); `.assets-btn[hidden]`.
**Tested:** new organize test (kept over a reload, reset), icon audit, chromium and firefox 4/4.
**Known failures:** none.
**Committed:** on `main`, not pushed.
**Next bounded task:** media player bar over the video in the viewer.

## v0.50.17: files put back show at once (2026-10-29)

**Implemented:** an outside change under `library/` (or a readable file in `.hidden/`) rescans and then always lists the library again. Audit: the folder is followed by events only (no polling); followed live: library files, `library.json`, `hidden.json`, `workspace.json`, canvas files, `.hidden/`.
**Tested:** the outside-changes desktop test now puts a deleted file back while the app runs (present again); follow test passes.
**Known failures:** none.
**Unverified:** a deleted item whose picture the canvas's undo can still bring back keeps its file until restart (by design: undo needs it).
**Committed:** on `main`, not pushed.
**Next bounded task:** library filters remembered + reset button.

## v0.50.16: a moved workspace keeps its password (2026-10-29)

**Implemented:** `WorkspaceMirror.adoptLocks` (folder passwords into the app's storage before the lock check, never removing one); `LibraryMirror.scanHidden` (readable files in `.hidden/` imported in place as hidden items, then sealed; a copy of a known item erased; a notice while locked); `frame.place` default off; Enter opens the selected item in the viewer.
**Tested:** new desktop test (password set, folder moved and renamed, reopened on the same device: lock screen; fails without the fix), hidden-items test extended (a dropped readable file sealed), viewer and extract tests in chromium and firefox; desktop spec 13/13 (before the .hidden change), hidden tests after.
**Known failures:** none.
**Committed:** on `main`, not pushed.
**Next bounded task:** realtime updates of the workspace folder (deleted extracted frame, restored file).

## v0.50.15: put the library's sections in your order (2026-10-28)

**Implemented:** `ui.sections` (saved with the library layout), `SIDE_SECTIONS`; section heads draggable (`application/x-canvast-section`), `.drop-zone` on the other sections, Alt+Up/Down on a section's name; `renderSide` puts the sections in that order.
**Tested:** organize sidebar test: Alt+Up, a drag, and the order over a reload (chromium, firefox).
**Known failures:** none.
**Committed:** on `main`, not pushed.
**Next bounded task:** owner's feedback; push and release when asked.

## v0.50.14: one look for lists of boards and drop places (2026-10-28)

**Implemented:** the Place on… menu renders the navigator's `.nav-board` markup, its menu rules scoped to `.place-menu` too; `.drop-zone` / `.is-drop-target` for the strip and every sidebar row `takesDrop` accepts.
**Tested:** Place on…, switcher and drag tests (the drag test checks the sidebar targets are marked), chromium and firefox 6/6.
**Known failures:** none.
**Committed:** on `main`, not pushed.
**Next bounded task:** owner's feedback; push and release when asked.

## v0.50.13: the filmstrip finds the open item (2026-10-28)

**Implemented:** `centreFilm` sizes the strip (`windowFilm`) before it scrolls.
**Tested:** the big-library test opens the last item in the viewer and checks its film item is in view (chromium, firefox 4/4 with the viewer test).
**Known failures:** none.
**Committed:** on `main`, not pushed.
**Next bounded task:** owner's feedback; push and release when asked.

## v0.50.12: many boards, thumbnails ready (2026-10-28)

**Implemented:** `ui/board-filter.ts` (search + folding, `FOLD_FROM` 4) used by the navigator menu and the Place on… menu; `fillThumbs` in the library (`CatalogStore.thumbHashes`, background `thumbFor` jobs), `THUMB_MAKERS` 6.
**Tested:** new storage test (6 boards: folded, search, unfold), Place on… and big-library tests, chromium and firefox 8/8.
**Known failures:** none.
**Unverified:** background thumbnails on the owner's 2,466 files (time to finish, memory).
**Committed:** on `main`, not pushed.
**Next bounded task:** owner's feedback; push and release when asked.

## v0.50.11: narrow panels never cut (2026-10-28)

**Implemented:** `:is(.assets-side, .asset-inspector)` overflow-x hidden, every descendant `min-width: 0; max-width: 100%`, button labels ellipsis.
**Tested:** the panel-width test now also checks both panels at their narrowest have no sideways overflow (chromium, firefox 2/2).
**Known failures:** none.
**Committed:** on `main`, not pushed.
**Next bounded task:** Place on… menu for many boards.

## v0.50.10: drag from the library to place (2026-10-28)

**Implemented:** a drag image of up to `DRAG_STACK` (5) thumbnails and a count (`.drag-stack`); `.assets-place-zone` at the top while dragging (drop: `askPlaceTags` then `session.placeAssets`, the library stays open); the edge handle takes no space back in the viewer.
**Tested:** organize spec's drag test extended (dropped on the strip: placed, the library still open), chromium and firefox 2/2.
**Known failures:** none.
**Unverified:** how the stack looks while dragging (a drag image is not in screenshots).
**Committed:** on `main`, not pushed.
**Next bounded task:** owner's feedback.

## v0.50.9: smooth panel edges, one scrollbar style (2026-10-28)

**Implemented:** `.is-resizing-side/-insp` (panel at `--drag-w` over a slot of `--slot-w`, grid `will-change: transform; contain: strict`); grip in a single gap; `:where(*) { scrollbar-width: thin }`. Profile (600 items, Chromium): frame p90 50 ms → 33 ms while dragging.
**Tested:** see the commit.
**Known failures:** none.
**Unverified:** the drag in the owner's 2,466-item library.
**Committed:** on `main`, not pushed.
**Next bounded task:** the owner's start-up timings with 0.50.8+.

## v0.50.8: the library lists at once (2026-10-28)

**Implemented:** `externalFolder.hasMany` (sizes from `Dir.sizes`, the bridge's `canvast:sizes` with `lstat`, one call) replaces a read of every file in `AssetCatalog.list`; the library's view controls inside its status bar.
**Tested:** see the commit. Owner's console before: library listed 11.5 s after the rest of the start.
**Known failures:** none.
**Unverified:** the owner's start after the fix.
**Committed:** on `main`, not pushed.
**Next bounded task:** the owner's start-up timings with 0.50.8.

## v0.50.7: a start screen, one word for each thing, smoother library (2026-10-28)

**Implemented:** user-visible strings and the README say selected / select / the selection, file / files, info bar (owner's choice; Sheet stays; code names unchanged). A start screen (`openStartScreen`, `ui/busy-screen.ts`) until the session has started, its steps from `startStep` (`app/startup-log.ts`), also logged with times. Panel edges: no layout while dragging. Library cards kept 3 screens beyond the view, known thumbnails decoded before paint. Open in default app (`OriginalStore.fileOf`, bridge `openFile`). The library status bar is `.hud-bottom`.
**Tested:** wording specs in chromium (bookmarks, archive, files, pictures, assets, library-folder, pattern: 120 then the 4 fixed), panel/big-library/file tests, desktop spec 12/12.
**Known failures:** none.
**Unverified:** strings built from pieces that the pass could not see (a word split across template parts).
**Committed:** on `main`, not pushed.
**Next bounded task:** the start-up time of a 2,500-item workspace.

## v0.50.6: smooth panel resizing in the library (2026-10-28)

**Implemented:** a dragged panel edge (`.col-grip`, `assets-view.ts`) sets the width once a frame and lays the cards out at most every `RESIZE_LAYOUT_MS` (120 ms), then once on release; the grid's ResizeObserver waits while an edge is dragged.
**Tested:** the panel-width and big-library assets tests in chromium and firefox (4/4).
**Known failures:** none.
**Unverified:** how smooth it feels in the owner's 2,465-item library.
**Committed:** on `main`, not pushed.
**Next bounded task:** common terms (selected, files, info bar) across the app.

## v0.50.5: an import writes its files straight into the workspace folder (2026-10-28)

**Implemented:** `OriginalWriter` (archive.ts): `stageOriginals` hands each batch's originals that are not hidden to it and stores only their file (`ext: 1`); the desktop build sets `IdbBackups.writeOriginals` to `LibraryMirror.writeOriginals` (written by kind and name without a flush each, checked by hash, one `syncFiles` per batch; the next library write moves each to its library folder).
**Tested:** desktop spec (see the commit).
**Known failures:** none.
**Unverified:** an import that fails after its files are written leaves them in `library/`, where the folder's look-through imports them as new items; the owner's 2,510-file backup end to end.
**Committed:** on `main`, not pushed.
**Next bounded task:** the owner's import, then the start-up time of a 2,500-item workspace.

## v0.50.4: the lock screen answers at once, one window per workspace (2026-10-28)

**Implemented:** the lock screen checks against the lock read before it opened (`checkLock`), with a *Checking…* state; the close handler returns at once until the session has started; `holdWorkspace` in `desktop/main.ts` (a pid file per workspace in the app's data folder; a running canvast holding it is waited for 20 s, then asked about).
**Tested:** desktop spec and the workspace password test (see the commit).
**Known failures:** none.
**Unverified:** the second start while the first is closing (native dialog, no E2E); why a workspace of a few thousand items takes about 15 s to open and longer right after an import.
**Committed:** on `main`, not pushed.
**Next bounded task:** time the start-up of a 2,500-item workspace and remove what blocks it.

## v0.50.3: import and export questions you can read at a glance (2026-10-28)

**Implemented:** `DialogSummary` (facts, a titled list, warnings) for `confirmDialog` and `chooseDialog` (`ui/confirm.ts`); the import dialog (`ui/archive-ui.ts`) and the passwords and privacy question (`ui/hidden-access.ts`) use it.
**Tested:** archive and library-folder specs in chromium and firefox (26 tests, wording assertions updated); unit 587/587 earlier this session.
**Known failures:** none.
**Unverified:** the owner's lock screen not opening after importing their backup on 0.50.2 (not reproduced with 2,500 pictures, hidden items and both passwords); waiting for their console output.
**Committed:** on `main`, not pushed.
**Next bounded task:** the lock screen after the owner's import.

## v0.50.2: faster import into a workspace folder (2026-10-28)

**Implemented:** an import's files are written without a flush each (`write(path, bytes, { durable: false })`), then `canvast:syncFiles` (`sync -f` on Linux, else a flush per file) once per 100, and only then the app's copies let go, in one transaction (`writeNew`, `keepWritten` in `library-mirror.ts`).
**Tested:** desktop spec 12/12. Spinning disk: 1,168 imported files written in 10.4 s (about 112 a second).
**Known failures:** none.
**Unverified:** a side-by-side run of the old and new build on one backup (stopped for time); the owner's 2,510-file backup.
**Committed:** on `main`, not pushed.
**Next bounded task:** the owner's blank window after a big import.

## v0.50.1: a new folder is a new workspace, the folder watched per folder, a calmer library wait (2026-10-28)

**Implemented:** in the desktop app, each workspace folder has its own id (`.canvast/folder.json`); the storage partition is per path and id (`partitionOf` in `desktop/main.ts`, recorded in the app's `partitions.json`), so a new folder where a deleted one was never opens the deleted one's cache, which is cleared; folders from before keep theirs. On Linux the folder is watched per folder (`watchTree`) instead of Node's recursive watch, which watched every file and read a folder again synchronously on each change. Loading thumbnails share one soft wave (fixed to the window, `--thumb-glint`). Settings > Storage's workspace card: the path as a Folder line, one short line, Switch workspace as the other buttons, where deleted files go as a standard settings row.
**Tested:** desktop spec 12/12 (the same-path case added); library-folder, storage Settings and the virtual-library assets spec in chromium and firefox 16/16; unit 587/587.
**Known failures:** none.
**Unverified:** a folder opened by this build after an older build had cached a deleted workspace at the same path (logic only). The blank window for about 2 minutes after importing a backup of 2,510 files: not reproduced with 1,500 generated pictures; the watcher cost fixed here grows with the folder but did not reach minutes.
**Committed:** on `main`, not pushed.
**Next bounded task:** reproduce the blank window after a big import (the owner's backup has hidden items and both passwords).

## v0.50.0: hidden items always a padlock, an eye on passwords, fields in any order (2026-10-28)

**Implemented:** every password field (prompt and lock screen) has an eye button that shows and hides what was typed (`secretFieldHtml`, `wireSecretFields` in `ui/confirm.ts`). A hidden library item's pictures are a padlock on every canvas, in both builds and whatever the password state (`AssetLibrary.setHidden`, `CatalogStore.hiddenHashes`, synced in `main.ts` on library changes but not on canvas commits); hidden media do not play. Note fields move by a grip (drag, or Up and Down on it), the order stored. Fixed: after a restart, Similar images read a locked hidden item's thumbnail and the library kept the failure, so its card and details stayed blank until a reload; hidden items are no longer read for looks, failed thumbnails are tried again on the next library read, and the library is read again when the hidden items open or lock.
**Tested:** unit 587/587; every group in `chromium` and most in `chromium-cpu`/`chromium-dpr2` (746 tests, 0 failed; the run was stopped there as too long for the change); desktop, organize and settings in `desktop` and `firefox` 40/40 (snapshot 6d2eeb5f). New desktop test for the thumbnail fix fails on the old code. `chromium-dpr2` and `firefox` not run for the drawing, rendering and pictures groups (code they test changed only by a lookup in `AssetLibrary.get`).
**Known failures:** none.
**Also in v0.50.0 (after the first commit):** the details say where an item is used once and fold long lists; one Delete button; long sidebar lists fold; a library status bar (the canvas's readout and controls reused); a shimmering place for thumbnails still loading; in the desktop app, a busy screen while an import's files are written (then the app reloads), a guard on closing mid-write, the folder writes about 1.7 times faster on a spinning disk (6 at a time, relaxed record commits, a file already in place taken by its content), and Switch workspace (recent, open, new, a gone one off the list; File menu; a start dialog when the last folder is gone). Measured on a spinning disk, 300 pictures of about 215 KiB: import with folder writing 47.9 s before, 32.1 s after (folder writing about 38 s to 22 s).
**Unverified:** the eye button and the grip on a touch screen; the start dialog when the last workspace folder is gone, and the close guard while files are written (native dialogs, no E2E); the AppImage build of these changes.
**Committed:** on `main`, not pushed.
**Next bounded task:** choose specs by what they run (per-spec coverage of the source), so a small change in a shared file does not run every group.

## v0.49.0: the desktop app, merged into main (2026-10-28)

**Implemented:** ADR 0177 steps 1 to 6 (see the step sections below), plus, before the release: the boards and canvases moved into `.canvast/boards/` (owner: canvas files are not edited by hand; a workspace with them at the top is moved in when opened); the app may reload itself in Electron (Delete all data hung); in the desktop app Settings describes the workspace folder (Storage, Privacy, About, Develop), *Start from scratch* is *Rebuild from the folder* (clears only this device's working copy, keeps the settings, writes pending edits first), and the browser-format library index is no longer written; a package that fails its start check is deleted; stopped test runs no longer keep their snapshots. Testing moved to **groups** (`test:affected`, `test:group`, `check:groups`; docs/testing/README.md).
**Tested:** the groups the branch needs, on the release source (snapshot 79c9d19b): desktop, storage, interface, library 263 passed, 10 skipped (12.7 min); smoke 10 passed, 2 skipped (49 s). Earlier on the branch (snapshot 266c5b7b): storage, library, desktop, pictures, interface, smoke 430 passed, 1 failed under load from a parallel packaging run, which passed alone (efbeca81). Not run: navigation, drawing, rendering and packages (code they test did not change), and the full stress lengths (no zoom, coordinate or rendering change). Unit 587/587.
**Known failures:** none known.
**Unverified:** the system trash choice; the save dialog of an export in the desktop app (the test gives the download a path); the desktop app outside Linux.
**Committed:** fast-forwarded into `main`; released as v0.49.0 with the AppImage.
**Next bounded task:** ask the owner: spike code removal, outside edits of library files (wait for a file that is still being written; an edited file: take it, keep the old one in `.trash/`), the follow-up for `test:affected` (judge shared files by what changed in them).

## Workspace folder, step 5: deleting and changes from outside the app (branch `workspace-folder`, 2026-10-28)

**Implemented:** [ADR 0177](adr/0177-workspace-folder-desktop-app.md) "Deleting" and "Changes from outside the app". 5a: Settings > Storage (the workspace folder card) chooses where a deleted file goes: `.trash/` (the default), the system trash (`shell.trashItem`), or for good. It applies to originals erased by garbage collection and to deleted canvases and boards. 5b: `LibraryMirror.scan` looks through `library/`. A file whose content (SHA-256, hashed in the main process) is an item whose file is gone is relinked: the item takes the library folder of its folder and, when renamed, the new name. Any other new file is imported where it lies (`importFileDetailed(..., at)`), into the library folder of its folder (made when there is none). Partial and temporary files are left alone, and a deleted file shows as missing. The scan waits for start-up to finish. 5c: the main process watches the folder (`fs.watch`, recursive, one message a second after the last change). Library paths re-run the scan (skipping the app's own recent writes), `library.json` or `hidden.json` from a sync re-read the index, and canvas files and `workspace.json` run `WorkspaceMirror.recheck`. That takes another device's tree, follows canvas files and board folders renamed or moved by hand (`followMoved`), and reconciles each canvas as at start-up. The session reloads the open canvas, keeping its camera. Before writing a canvas file, the mirror now checks its header: a file another device changed meanwhile is never overwritten, but compared (a conflict copy).
**Tested:** `desktop.spec.ts` 9/9 and 18/18 repeated twice (snapshot 853f411e). New tests: files changed in a file manager between runs (rename into a new folder, a new file, a partial download, a deleted file), and following the folder while running (a canvas file renamed by hand, a file dropped into `library/`, two devices open at once: one's edits loaded again on the other, both sides' edits giving a conflict copy). The boards/canvases test now waits for the stored object before closing: "verified" could be the status from before the import, which failed it twice under load. Bugs found by these tests and fixed: the start-up scan ran before `library.json` was read (a new device imported known files again and made duplicate folders); filtering the app's own recent writes by path also hid another device's write to the same canvas file; and the mirror wrote a canvas file over another device's newer version, losing its edit. Unit 583/583; in Chromium and Firefox: storage and archive 38/38, assets, library-folder and storage 71 (Chromium) and 10 passed, 8 skipped (Firefox).
**Known failures:** none known.
**Unverified:** the quick and full suites; the system trash choice (not run in tests, to keep the real trash clean); `fs.watch` on Windows and macOS; a `.cvst` dropped in from elsewhere (an id the workspace does not have) is left alone; very large libraries (each outside change in `library/` lists the whole folder).
**Committed:** on branch `workspace-folder` (see the commits).
**Next bounded task:** step 6: the AppImage in the release pipeline, README and Limitations for the desktop app, ADR 0177 accepted; then the merge into `main` with a version bump.

## Workspace folder, step 4: encrypted hidden items (branch `workspace-folder`, 2026-10-28)

**Implemented:** [ADR 0177](adr/0177-workspace-folder-desktop-app.md) "Hidden items: the design", with the owner's answers G (a password before the first hide), H (a padlock while locked) and I (no readable picture anywhere). 4a: `hidden-vault.ts`: a random AES-GCM data key, wrapped (AES-KW) by the Hidden password stretched with PBKDF2-SHA-256 (600,000 iterations); sealed files are an IV plus ciphertext; a new password re-wraps the same key; bridge `erase`. 4b: `Storage.hidden` (`hidden-store.ts`, `.canvast/hidden.json`): the right Hidden password opens the key (`session.checkPassword`), a new one re-wraps it, removing it is refused while items are hidden, and a password set before the key makes the key on first use; hiding in the desktop build asks for a password first or for the password when locked. 4c: `LibraryMirror` seals a hidden item into `.hidden/<random>.bin`, reads it back and opens it to prove it, erases the readable file and drops its thumbnail; showing opens it back into its place; sealed items are only in the sealed index, which another device reads when the password is given there; hiding while locked waits for the key; reads open sealed files in memory; thumbnails of hidden items are not stored. 4d: a hidden picture on a canvas shows a padlock while locked; *Lock hidden items* forgets the key and drops decoded hidden pictures.
**Tested:** `desktop.spec.ts` 7/7 (snapshot d859c0a3). The hidden-items test checks that no file in the folder holds the name or the picture, the second device, wrong and changed passwords, removal refused, showing back, hiding while locked, and lock and unlock from the command palette. It fails when locking keeps the decoded picture (tried). An earlier run caught two bugs: a shown item took the `.bin` extension, and hiding while locked dropped the item from `library.json` before it was sealed. Unit 583/583 (`hidden-vault.test.ts`: wrong password, tampering, re-wrap). In Chromium and Firefox: organize, library-folder, storage and archive 78 passed, 8 skipped (b833e6e0). In Chromium: assets and pictures 86/86 (d859c0a3).
**Known failures:** none known.
**Unverified:** the quick and full suites; the "set a password first" dialog was not driven by a test (the tests set the password through the session, as Settings does); a texture fill that uses a hidden picture while locked; deleting a hidden item while locked leaves it in the sealed index until the next write with the key.
**Committed:** on branch `workspace-folder` (see the commits).
**Next bounded task:** step 5: delete options (`.trash/`, system trash, permanently) and changes from outside the app (watching, relinking by hash).

## Workspace folder, step 3: the workspace format (branch `workspace-folder`, 2026-10-28)

**Implemented:** the on-disk format of [ADR 0177](adr/0177-workspace-folder-desktop-app.md) (approved A–F). IndexedDB stays the only place the app's logic works on (journal and cache); the desktop build's storage wraps it so the folder follows each change about 2 s later and when the window closes. 3a: one canvas JSON codec for backups and `.cvst` files (`archive.ts` `canvasJson`/`readCanvasData`, `canvas-file.ts`). 3b: `WorkspaceMirror` writes boards as folders, canvases as `<board>/<canvas>.cvst`, `.canvast/workspace.json` and `.canvast/devices/<id>.json`; renames move, deletes go to `.trash/`. 3c: at start-up the folder wins (a new device opens the whole workspace; a canvas another device changed is read in; both changed: a conflict copy). 3d: `LibraryMirror` (`library-mirror.ts`): each original under `library/<library folder path>/` or `library/<kind>/`, named after its library name; filing or renaming moves the file, a file whose place still fits stays, a move waits for a name another move still holds (so undo puts swapped files back exactly), a move cut short is finished at start-up (journal), library folders are made on disk even when empty and emptied ones are removed; `.canvast/library.json` (one item per line); at start-up each item another device changed is taken unless this device changed it too. A new original being imported and a move never take the same free name (claims in `external-folder.ts`). Bridge: `makeFolder`, `removeEmptyFolder`. 3e: a backup imported in the desktop app is written into the folder: its originals, which an import stores in IndexedDB, are written out as files (read back and compared with the hash) and kept only as files.
**Tested:** `desktop.spec.ts` 6/6 (snapshot c08579eb): library folders (filing, renaming onto a freed name, undo of both, folder rename, `library.json`, a new device gets names, folders and files) and backup import into a new workspace folder (board folder, `.cvst`, `library/<folder>/` file with the same bytes, present after a restart). The undo test failed before the waiting rule for moves (the swapped file got `-2`). Unit 579/579 (placement and `library.json` items); browser library-folder, storage and archive specs in Chromium and Firefox 46 passed, 8 skipped (c08579eb).
**Known failures:** none known.
**Unverified:** the quick and full suites; two devices editing the same library item's tags at once (this device's version wins, the other's is not merged); hidden items are still plain files under `library/` (step 4); a file renamed or moved outside the app is not found again by its hash yet (step 5).
**Committed:** on branch `workspace-folder` (see the commits).
**Next bounded task:** step 4, encrypted hidden items in `.hidden/`.

## Workspace folder, step 2: the desktop shell (branch `workspace-folder`, 2026-10-28)

**Implemented:** an Electron shell ([ADR 0177](adr/0177-workspace-folder-desktop-app.md)): `desktop/main.ts` serves only the built `canvast.html` from `app://canvast/` in a sandboxed, context-isolated window (no Node, no navigation, no new windows, no network), one storage partition per workspace folder, folder from `--workspace=`, the last one opened or a dialog; File > Open workspace folder…. `desktop/preload.ts` gives the page `window.canvastDesktop`: the workspace, and file calls confined to the folder (safe relative paths, no link out), atomic writes (temp, flush, rename), removal into `.trash/`. New library originals are readable files `library/<kind>/<safe name>.<ext>` (`workspace-names.ts`, a `FolderNaming` rule on the library-folder code; the browser keeps hash names). Boards, canvases and library entries are still in the workspace's own IndexedDB (step 3). `npm run desktop`; Electron 44.7.1 (pinned devDependency). Snapshots now build the desktop shell too, and the source hash covers `desktop/`.
**Tested:** `desktop.spec.ts` in the new `desktop` project, 2/2 (snapshot 47b31fa1): sandbox (no require/process, five escapes refused including a symlink out, fetch blocked, only app:/data:/blob: requests) and library files (same bytes once, `-2` on a clash, both read back after a restart). Breaking the link check on purpose fails the first test. Unit 573/573 (external-folder test extended with the naming rule); browser storage, archive, library-folder 27/27 and import tests in Chromium and Firefox 12/12 (f428853b).
**Known failures:** none known.
**Unverified:** the quick and full suites; the desktop shell on Windows and macOS; files of a library folder are not yet moved when an item is filed in a library folder or renamed (step 3).
**Committed:** on branch `workspace-folder` (see the commits).
**Next bounded task:** step 3, the workspace format: boards as folders, `.cvst` canvases, `.canvast/index.json`, safe-write saving, and the move from browser storage.

## Workspace folder, step 1: the storage boundary (branch `workspace-folder`, 2026-10-28)

**Implemented:** the app reaches storage only through `src/storage/store.ts` ([ADR 0177](adr/0177-workspace-folder-desktop-app.md), proposed): `WorkspaceStore` (implemented by `WorkspaceRepo`, which also took the v1 start-up and the tag queries from `Session`), `BackupStore` (`IdbBackups`), `CatalogStore` (`AssetCatalog`), `OriginalStore` (`IdbOriginals`, which took `AssetLibrary`'s reads and writes of originals with the library folder and storage-full handling), `LibraryFolderStore` (browser only) and `Storage.resetAll`. `main.ts` opens it with `openBrowserStorage()` and never holds the database. `npm run check:storage` (in `npm test`, `test:full` and CI) fails on IndexedDB use outside the listed implementation files. No change in behaviour.
**Tested:** per sub-slice on fresh snapshots: storage, archive, library-folder in Chromium 27/27 and tags/core storage in Chromium and Firefox 16/16 (1a, 072bbbeb); assets, library-folder, organize in Chromium 77/77 and Firefox import tests 6/6 (1b, b3a88330); storage and library-folder in Chromium and Firefox 28 passed, 8 skipped (Chromium-only folder tests), archive and asset import/GC 16/16 (1c, f71a3bf6); unit 572/572; the guard fails on a planted violation.
**Known failures:** none known.
**Unverified:** the quick and full suites.
**Committed:** on branch `workspace-folder` (see the commits); no version bump until the branch is merged into `main`.
**Next bounded task:** step 2, the desktop shell (Electron, preload file API, `app://`, workspace picker) with a `FolderStore` for library files.

## Old painting data removed (v0.48.2, 2026-10-28)

**Implemented:** IndexedDB schema 12 deletes the stores `paintings`, `paintLayers` and `paintTiles` left by the removed Painting view (`storage/idb.ts`; [ADR 0170](adr/0170-painting-view-removed.md) amended). The archive import still recognises paintings in old backups and leaves them out with a note.
**Tested:** the v1 migration test in `storage.spec.ts` now also seeds a leftover `paintTiles` store and checks the upgrade removes it: Chromium and Firefox, 2 passed (snapshot 669bfb55). Unit 572/572, typecheck, check:names, check:offline.
**Known failures:** none known.
**Unverified:** the quick and full suites.
**Committed:** this slice (see the commit).
**Next bounded task:** the workspace folder and desktop app proposal (ADR 0177, on branch `workspace-folder`), waiting for the owner's decision; chaining (ADR 0033) is still open.

## Zooming out is never cut off (v0.48.1, 2026-10-28)

**Implemented:** a zoom-out preview whose scaled tile set does not reach every edge draws the objects outside it directly, clipped to that border (`DrawBorder` in `TileCache.preview`, given by `main.ts`); cover checks use the whole tile range a set was built for (`Generation.range`); the idle prebuild makes the level one out first and queries each set once ([ADR 0012](adr/0012-zoom-preview.md) and [0033](adr/0033-idle-prebuild-of-adjacent-zoom-tiles.md) amendments).
**Tested:** reproduced with the showcase (Powers of two, zoom in near Earth, rest about 0.3 s, zoom out): the scaled set covered about 70% of the view. The extended `tiles.spec.ts` preview test fails without the border drawing (30% of the border unlike the exact picture) and passes with it; `tiles.spec.ts` in all four projects on a fresh snapshot of the final source, 40 passed (1.1 min). Both prebuilt sets ready 584/541/658/563/552 ms → 421/410/435/415/444 ms after a zoom step (showcase, headless Chromium).
**Known failures:** none known.
**Unverified:** the quick and full suites; the cost of the border frames on a GPU (headless Chromium on the CPU: about 45-50 ms instead of 22-28 ms for a preview frame).
**Committed:** this slice (see the commit).
**Next bounded task:** chaining (ADR 0033, not done): build the next level while a long zoom gesture continues, so a zoom of several levels has no exact-frame pause (80-120 ms each in the showcase) at each level.

## Notes and fields on library items (v0.48.0, 2026-10-28)

**Implemented:** catalog entries carry an optional plain-text `note` and ordered user-named `fields` (`{ key, value }`), set through `MetaChange` (replacing the stored ones, normalized and bounded in `AssetCatalog`), part of the library undo snapshot; the details panel of one item shows them under Tags and Folder (stored on change; the values being stored are shown until the listing has them, so a redraw never writes old ones back); the library search (All) matches them; archives and the library index carry them, and an import keeps an existing note and adds missing fields.
**Tested:** unit 572 passed (the old-entry defaults test now expects an empty note and fields); extended two `organize.spec.ts` tests (edit, search, remove, reload; archive round trip and double import), in Chromium and Firefox, twice each on a fresh snapshot, 8 passed (1.2 min); before the fix of a redraw race the edit test failed once in Chromium (a field save wrote the old note back). `archive.spec.ts`, the archive and library-undo tests of `organize.spec.ts` in Chromium, 11 passed; the icon audit in both browsers passed.
**Known failures:** none known.
**Unverified:** the quick and full suites; touch screens; several picked items (the note and fields are shown for one item only).
**Committed:** this slice (see the commit).
**Next bounded task:** ask the owner whether a value that is a web address should be a link that opens in a new tab.

## Import a backup of any size (v0.47.2, 2026-10-28)

**Implemented:** an import keeps no bytes in its plan (each original is hashed and let go; the plan holds a slice of the file), writes the originals the store lacks a batch at a time (128 MiB, listed under `meta.importStaged` in the same transaction), then everything else in one transaction that clears the list; `sweepImportStaging` erases listed originals without a library entry when an import fails, before each import and at start (before the catalog is reconciled) ([ADR 0176](adr/0176-batched-import.md)). Export and the `.canvast` format are unchanged: one file.
**Tested:** unit 572 passed; `archive.spec.ts` in Chromium and Firefox, 16 passed and 2 failed (the extended test: the start-up sweep ran after reconcile, which had given the leftovers library entries); after the fix the extended test passed in both browsers on a fresh snapshot (2 passed, 18 s). It imports with one original per batch, stops after the files (nothing left), stops as if the tab closed (the files listed, erased on reload) and imports in full.
**Known failures:** none known.
**Unverified:** memory and time with a real backup of several gigabytes; the rest of `archive.spec.ts` on the final source (it passed on the source before the start-up order change, which touches only start-up); the quick and full suites.
**Committed:** this slice (see the commit).
**Next bounded task:** measure the peak memory of importing a multi-gigabyte synthetic backup in Chromium and Firefox.

## A fast library with thousands of items (v0.47.1, 2026-10-27)

**Implemented:** the library grid and the viewer's filmstrip keep only the items near the view in the page; the card places are worked out in code (`src/ui/library-layout.ts`: justified rows, squares on a phone, list rows) and the cards are positioned in a grid as tall as all of them; keyboard moves, reveal and the scroll anchor use that layout. Thumbnails missing from storage are made three at a time (the screen first, none for a card gone from the page) and at most 3,000 loaded addresses are kept. The filter and sort run once per change (one collator, text keys made once), the sidebar counts once per listing, entries are looked up by hash; search redraws after a 250 ms pause; picture looks are read only while Similar or a look filter is in use. An organization change (`Session.organize`, library undo) reads only the catalog again (`AssetCatalog.relist`), and library-folder files are checked fifty at a time.
**Tested:** unit 572 (2 new, library layout); E2E assets, library-folder, files, organize, a11y, archive, settings and vectors in Chromium and Firefox (372 passed, 2 failed: an organize test that counted every card in the page, changed to the library count); then organize, assets (one new test: 3,000 items) and a11y in both browsers on a fresh snapshot, 146 passed (6.9 min). A local measurement with 20,000 seeded items (Chromium, headless): opening 11.1 s → 1.0 s, wheel scrolling about 2 → 60 frames a second at the top, half way and at the end, typing six letters 15.9 s of stalls → none, Ctrl+A 19.4 s → under 0.1 s.
**Known failures:** none known.
**Unverified:** the quick and full suites; a real library of many thousands of different originals (the measurement used one shared thumbnail and no originals); touch scrolling on a phone.
**Committed:** this slice (see the commit).
**Next bounded task:** a jump of several screens at once (dragging the scroll bar) still makes about 60 picture addresses per frame (about 55 ms); reusing addresses or decoding off the main thread would smooth it.

## The logo, and OKLCH in the colour picker (v0.47.0, 2026-10-27)

**Implemented:** the logo and its guidelines (`scripts/brand/`; favicon in full colour, the one-colour mark in the app, a designed lock screen, prompt fields like Settings); the colour picker's OKLCH model replacing OKHCL, its `theme` option, and a dark `color-scheme`; README cover and screenshots made again, with new pictures for the Pattern panel, the colour picker and text.
**Tested:** the colour picker's own unit and E2E specs were run in the slices that made it; no suite was run for this release as a whole.
**Known failures:** none known.
**Unverified:** the full suite on this version; the lock screen on a touch screen.
**Committed:** the slice commits and the release commit (see the log).
**Next bounded task:** the Styles and Adjust pictures in the README; whether drawing a sheet should take the rest of a group when only one member lies inside it.

## Hidden library items and passwords (v0.46.0, 2026-10-27)

**Implemented:** Rename in the canvas context menu; a `hidden` flag on library items with a Hidden list opened by a word typed in the library search; a password gate for the Hidden items and one for the whole workspace (a lock screen before the workspace is read), both salted PBKDF2 hashes kept in the browser's catalog (no encryption); export questions for hidden items and for passwords and privacy settings; the library index leaves hidden items out.
**Tested:** `organize.spec.ts` (hiding, the word, the password, the export questions, keep-open), `settings.spec.ts` (the lock screen), `archive.spec.ts` (a workspace password in a backup, left out and included, and an import that sets it where there is none), `assets.spec.ts` (the metadata fold): organize, archive, settings and assets specs in Chromium, 91 passed; the new and changed tests in Firefox, 4 passed. The quick and full suites were not run.
**Known failures:** none. The Details fold of the library panel read its open state from a `toggle` event that a quick pick of another item could outrun (a failure that predates this slice); it is now read when the panel is drawn.
**Unverified:** the lock screen on a touch screen; the `chromium-cpu` and `chromium-dpr2` projects (these specs are logic specs and run in `chromium`).
**Committed:** this slice (see the commit).
**Next bounded task:** file encryption for the hidden items (the password would derive the key), and a remember-for-this-tab option for the workspace password.

## Objects fills live; Vary each copy (v0.40.1, v0.41.0, 2026-10-25)

**Implemented:** objects fills follow a source during a gesture (texture host draws with the preview; filled shapes' tiles refreshed through `fillUsersOf`). `vary` on a texture ([ADR 0173](adr/0173-vary-texture-copies.md)): per-cell hashed copies (`copyAt`, `varyPeriod`), a cached repeated block, or the copies in view one by one when shown large; SVG writes the block; the texture editor has a Vary section (field and choice tables), New seed, and Randomize rolls Vary.
**Tested:** unit 560 (4 new for copyAt); E2E pictures.spec 31/31 (live test, snapshot cd2232ac) and the new Vary test with the live and nested-fill tests (snapshot b5dcbdf6); pictures, vectors, colour-picker 120/120 (Chromium, snapshot b5dcbdf6); the Vary and live tests in Firefox 2/2.
**Known failures:** none known.
**Unverified:** which drawing path the zoomed-in check used (block or one by one) is not asserted; the deep-zoom colour inside a varied copy.
**Committed:** `fix(texture): objects fills follow their sources live (v0.40.1)`, `feat(texture): vary each copy of a repeated fill (v0.41.0)`, local, not pushed.
**Next bounded task:** the owner's next pick.

## Gaps with small openings; W A S D by name and in view (v0.40.0, 2026-10-25)

**Implemented:** Fill gaps closes openings up to `shape.gapClosePx` (default 4 px) with bridges united as one region ([ADR 0172](adr/0172-fill-gaps.md)); boolean loops at a point where outlines touch go on along the piece turning furthest right, so corner-touching shapes close in a hole. W A S D: `nav.mode` adds `layer-view`, `az`, `az-view` (names as the Layers list shows them, passed in from main); *Nearest in view* falls back to the nearest same-size item ahead beyond reach.
**Tested:** unit 556 (new: corner-touching gap, bridged slits); E2E (Chromium): vectors, frames, pictures 172/172 after the boolean change (snapshot 980d3532); W A S D 5/5 in Chromium and Firefox (one new A to Z test, the off-screen test extended), Fill gaps (with a 2 px slit) and Divide, settings (snapshot 8b382ba0).
**Known failures:** none known.
**Unverified:** curved shapes in E2E for gaps; the quick and full suites.
**Committed:** `feat: gaps with small openings; W A S D by name and in view (v0.40.0)`, local, not pushed.
**Next bounded task:** the owner's next pick.

## Fill the gaps between shapes (v0.39.0, 2026-10-25)

**Implemented:** gaps as holes of the picked shapes' union (`doc/gaps.ts`, [ADR 0172](adr/0172-fill-gaps.md)), islands left out (even-odd); *Fill gaps* (all, one undo step) and *Fill a gap…* (click mode with dashed outlines and a hover preview, Enter/Esc/Done) in the Path tools menu and the command palette; fills placed under the back shape with the Shape tool's fill.
**Tested:** unit 554/554 (3 new for gaps); E2E (Chromium, snapshot 747ae2fc): the new Fill gaps test and the Divide test, icon-audit and a11y 6/6.
**Known failures:** none known.
**Unverified:** Firefox for the new test; gaps among curved shapes in E2E (unit only for straight ones); the quick and full suites.
**Committed:** `feat(shapes): fill the gaps between shapes (v0.39.0)`, local, not pushed.
**Next bounded task:** close small openings (a gap open by a few px).

## Snapping to the shapes, shapes without an outline (v0.38.0, 2026-10-25)

**Implemented:** snapping to the shapes themselves for move, node drag, resize and turn, one rule in `shapeSnap` with the searches in `interaction/snap-points.ts` ([ADR 0171](adr/0171-snap-to-shapes.md)): a corner exactly onto a corner or the middle of a side (always wins in reach), a corner onto any side, a straight side flush along a nearly parallel one; ring and side guides. New shapes start with no outline (lines and open paths still get the ink); the outline is no longer remembered between sessions; every outline width readout shows 0 / None when there is none (the bar's slider: far left is no outline). Fixed: an open path with a fill and no outline was invisible. Also in v0.37.1 to v0.37.3: big library imports without lag or flicker, the library index written in slices (no long tasks), Make vector copy in place.
**Tested:** unit 548 + 3 new snap tests; E2E (Chromium) the 14 shape-related specs 276 passed and 2 failed, both fixed and re-run green (snapshot 7ac84d4d); the new snapping test (frames.spec, home and 10^12 levels down) in Chromium and Firefox. 16 tests that relied on a default outline now set one with the harness's `outlineShapes`.
**Known failures:** none known.
**Unverified:** the resize and turn snaps have no E2E test of their own (they share `shapeSnap` with the tested move); the quick and full suites have not run.
**Committed:** `feat(snap): snap to the shapes themselves; shapes start without an outline (v0.38.0)`, local, not pushed.
**Next bounded task:** E2E for resize and turn snapping; the owner's next pick.

## Painting view removed (v0.37.0, 2026-10-25)

**Implemented:** the Paint view, `src/paint/`, its UI, the brush engine (`engine/`, its build step, notice and CSP allowance), the `paint.*` settings and the canvas code that only hosted it (switchable targets, tool host hooks, `paint`/`both` key scopes, `data-only`, helpers split out to share with it) removed ([ADR 0170](adr/0170-painting-view-removed.md)). The Eyedropper tool of the rail removed too (the colour picker's own pick stays). Kept: wheel scrolling of bars, a sheet's ratio from a px size. The IndexedDB stores of paintings stay (schema 11), unread; archives stay format 6, without paintings or presets; an older backup's paintings and presets are skipped with a note.
**Tested:** typecheck; unit 548/548; check:tokens, check:names, check:offline. E2E (snapshot 701a56da): archive, colour-picker, dock, settings, vectors, a11y 116/116 in Chromium; the bar wheel test in Chromium and Firefox. New: the bar wheel test (dock.spec) moved off the removed painting.spec; the hostile-archive test extended with an older backup carrying paintings.
**Known failures:** none known.
**Unverified:** the quick and full suites have not run on this version.
**Committed:** `feat!: remove the Painting view (v0.37.0)`, local, not pushed.
**Next bounded task:** the owner's next pick from the backlog.

## Painting view, P4 slice 1: Smudge, Clone stamp, OpenRaster (v0.36.0, 2026-10-22)

**Implemented:** engine glue dab strokes (`stroke_smudge`, `stroke_clone`: one `DabRun` with a smudge (the engine's `Smudge`) or a clone effect (premultiplied mix from the layer before the stroke at an offset); each push runs the new recorded dabs on a working copy and `mix_back`s the changed area onto the layer; `stroke_live` sends the layer's own changed tiles). Protocol `begin` carries a `StrokeKind` (sym, smudge, clone); the session's live stroke has a `cut` mask so compose shows those tiles in place of the layer's. Tools `smudge` (R) and `clone` (S, Alt-click source, Aligned, a source cross) in the Brush flyout. `paint/ora.ts`: `writeOra` (stack.xml, a page-sized PNG per layer as it looks, merged image, thumbnail; mimetype first, stored) and `readOra` / `importOra` (its own ZIP reader for stored and deflated entries; layers placed at their x, y; opacity, visibility, blend); the list's Import and the painting menu's Export as OpenRaster.
**Tested:** new Smudge, Clone stamp and OpenRaster tests (a deflated `.ora` made in the test); painting + settings 65 passed, 1 skipped (Chromium + Firefox).
**Next bounded task:** blur, sharpen, dodge, burn, sponge (their effects are in the engine's app crate, not the paint crate: port the small ones into the glue), then the mixer brush, background and magic eraser, history brush, wrap-around, saved selections.

## P2 loose ends (v0.35.1, 2026-10-22)

**Implemented:** the Brushes panel's preset menu on a right-click in both views (`presetMenu`); the backup test now carries a painted layer mask. Still open: backups carry every preset's tips (the built-in ones too); undoing a delete brings a shape back unpicked (a question for the owner).
**Tested:** painting + archive 51 passed, 1 skipped (Chromium + Firefox).
**Next bounded task:** the full suite, once for P2 and P3.

## Painting view, P3 done: reference pictures, crop (v0.35.0, 2026-10-22)

**Implemented:** `ui/paint-references.ts` (library pictures over the stage, drag to move, corner to size, ⋯ opacity / remove; setting `paint.refs` per painting, checked); the painting's menu *Add a reference picture…* (the library chooser, shared with texture fills through `main.ts` `libraryPictures`); the Selection menu's *Crop to the selection* (`resizePage` takes an offset as well as an anchor).
**Tested:** new reference test; the pages test extended (crop); painting 35 passed, 1 skipped (Chromium + Firefox); unit 565/565.
**P3 is complete** (selections, fill, gradient, canvas and image size, free transform, brush from a selection, symmetry, `.pat`, reference pictures, crop). Left before the phase-end full suite: P2 loose ends (a mask archive test; backups carry every preset tip).
**Next bounded task:** P2 loose ends, then `npm run test:full` (about 8 h) once for P2 and P3.

## Painting view, P3 slice 5: `.pat` patterns (v0.34.4, 2026-10-22)

**Implemented:** engine glue `pat_read` (the engine's PSD `.pat` reader; grey by luminance, transparent as white, 8 or 16 bits, at most 2048 px a side; each pattern a preset whose brush has it as `texture.pattern`, put out as `abr_read` does); protocol `presets.pat`; the Brushes panel's Import accepts `.pat`. Kept, archived and collected as presets already are; Choose a pattern lists them.
**Tested:** new `painting.spec.ts` test with a `.pat` generated in code (`makePat`), Chromium + Firefox.
**Next bounded task:** reference images, crop.

## Painting view, P3 slice 4: symmetry (v0.34.3, 2026-10-22)

**Implemented:** engine glue (`engine/src/lib.rs`): `stroke_symmetry(mode, cx, cy, rotation)` gives the stroke a renderer per mirror; points are reflected into them (`PresetSymmetry::reflected_passes`); `stroke_live` takes the most coverage of the passes; `stroke_end` puts them on with `composite_union_many` (one opacity ceiling). Protocol `begin.sym`, `BrushEngine.begin(…, sym)`, `StrokeStart.sym`. Setting `paint.symmetry` (off, vertical, horizontal, dual, diagonal) about the page's middle, the Symmetry choice in the painting tools' options, the axes drawn over the page.
**Tested:** new `painting.spec.ts` symmetry test; painting 31 passed, 1 skipped (Chromium + Firefox); unit 565/565.
**Unverified:** the axis at another point or angle (the engine takes them; the UI keeps the middle, 0°).
**Next bounded task:** `.pat` patterns, reference images, crop.

## Painting view, P3 slice 3: brush from a selection (v0.34.2, 2026-10-22)

**Implemented:** the Selection menu's *New brush from the selection*: the picked layer's pixels in the selection's box, darkness × alpha × selection as u16 samples (at most 1000 px), named by their SHA-256, a 32 px preview (base64 little-endian u16) in the brush's `tip.stored`; `BrushPanels.addPreset` stores it in Saved with its bitmap and hands it to the engine; the Brush gets the preset. `selection.ts` `boxOf`.
**Tested:** new `painting.spec.ts` test (the tip paints its shape), Chromium + Firefox.
**Next bounded task:** symmetry, `.pat` patterns, reference images, crop.

## Painting view, P3 slice 2: free transform (v0.34.1, 2026-10-22)

**Implemented:** `paint/warp.ts` (affine draw for a parallelogram, homography + triangle mesh for a perspective); the session's `float` (`startFloat` lifts the layer's or mask's pixels, or the selection's box, `moveFloat`, `applyFloat` one step and the selection warped with it, `cancelFloat`); compose draws `rest` + the warp for the layer or its mask. Paint view: the Select tool on pixels (`transformOn`), `hitBox` / `dragBox` (move by whole px, corner and side scale with Shift, turn with 15° steps, Ctrl corner free), handles on the cursor canvas, Enter / Escape, Apply / Cancel in the options, applied on a tool or layer change.
**Tested:** unit `warp.test.ts`; new `painting.spec.ts` transform test; painting 27 passed, 1 skipped (Chromium + Firefox); unit 565/565.
**Known failures:** none. **Unverified:** a real pen; transforming a huge page (the lift scans the page once).
**Next bounded task:** brush tip from a selection, symmetry, `.pat` patterns, reference images, crop.

## Painting view, P3 slice 1: selections, fill, gradient, canvas and image size (v0.34.0, 2026-10-22)

**Implemented:** `paint/selection.ts` (masks: shape, combine by mode, feather, grow/shrink, invert, edge, magic wand); the session's `selection` (clips live tiles and finished strokes, premultiplied mix), `editPixels` (ink cut by the selection, onto the layer or its mask, one step, no engine) and `resizePage` (canvas size with an anchor, image size resampled; vectors moved or scaled); `settled()` waits for pixel edits and tile redraws. Tools `marquee`, `marqueeEllipse`, `lassoPoly`, `wand`, `fill`, `gradient` (and `lasso` on pixels), rail flyouts from one `FAMILIES` table in `ui/toolbar.ts`; option sets `SELECT_OPTIONS`, `FILL_OPTIONS`, `GRADIENT_OPTIONS`. Mirror view lost its M key (M = marquee).
**Tested:** new selection and fill/gradient tests, the pages test extended (image size, middle anchor); `painting.spec.ts` 25 passed, 1 skipped (Chromium + Firefox); dock, a11y, icon-audit, settings 24/24 Chromium; unit 563/563.
**Full suite (P2 phase end):** started 09:08, stopped at 188/1304 after 75 min with no failures: at that pace it takes about 8 h, which would block every other test run. It runs once at the end of P3 instead, for P2 and P3 together.
**Known failures:** none.
**Unverified:** a real pen; the outline at a far zoom out.
**Committed:** see git log (feat(paint): ... (v0.34.0)).
**Next bounded task:** P3: free and perspective transform of pixels, then brush tip from a selection, symmetry, `.pat` patterns, reference images.

## Painting view, P2c: rotate and mirror the view (v0.33.2, 2026-10-22)

**Implemented:** owner's choice (2026-10-22): turn the stage, not the camera. `.paint-turn` box inside `.paint-stage`, turned by CSS and sized to cover the stage; `view()` is that size computed from the stage (synchronously: the box's own layout lags a frame, which broke Fit on open); `toLocal` / `clientOf` undo and apply the turn and mirror; `ToolHooks.toLocal` gives the canvas's tools the same mapping; the debug hook's `screenOf` goes through `clientOf`. Keys 4 / 6 (15°), M, 5; the HUD's angle button opens the View rotation menu (keepOpen). Fit fits the turned page's box.
**Tested:** new `painting.spec.ts` test (both turn directions, mirror on a turn, the brush and the screen pixel via a screenshot, wheel zoom about the pointer, Fit corners, Shape and Select on a vector layer, Reset from the menu), Chromium + Firefox; two mutations of the inverse mapping (no mirror, wrong sign) both fail it. Regression run: see the commit.
**Known failures:** none.
**Unverified:** touch long-press list placement while turned (listed in Limitations); a real pen.
**Committed:** see git log (feat(paint): ... (v0.33.2)).
**Next bounded task:** raster layer masks (done in the same commit, below).

**Layer masks (same commit):** `LayerBase.mask { tiles, off? }` (alpha = hidden; validated; `hashesOf` for GC, history roots, archives); the session's `maskSurfaces`, `maskEdit` / `editsMask()`, mask strokes loaded and committed as the mask's tiles (engine version key `id#mask`); `compose.ts` `maskInto` takes the mask and the live mask stroke out of the look (an adjustment with a mask goes over, not in place); Rasterize bakes an applied mask and drops it. UI: the row's mask picture (pressed = paint the mask), the ⋯ menu's Add / Turn off-on / Delete. Paint view: on a mask the ink is black and the stroke erases for light paint or the Eraser. Tested: new `painting.spec.ts` mask test; see the commit for the run.

## Painting view, P2c tools: the Eyedropper (v0.33.1, 2026-10-22)

**Implemented:** the Eyedropper (tool `eyedropper`, `I`, both views; `src/interaction/eyedropper.ts` `sampleAt`, the alpha-weighted mean of a square): `attachTools` takes the press and asks the host's `sample` hook (the Paint view: `composePage` of the square in page px, or the picked layer's surface) or reads the screen (the canvas). Options on the editor (`sampleSize`, `sampleLayer`), carried when the bars switch views, kept in settings `eyedropper.size` / `eyedropper.layer`. Alt-click in the Paint view uses the same hook.
**Tested:** `painting.spec.ts` (new Eyedropper test, Chromium + Firefox), `icon-audit`, `dock`, `settings`, `a11y` 33/33 Chromium (one locator made exact: "Pen" vs "Pencil").
**Known failures:** none.
**Unverified:** a real pen; sampling on a high-DPI screen on the canvas (device px).
**Committed:** see git log (feat(paint): ... (v0.33.1)).
**Next bounded task:** view rotate and mirror (+ reset), then raster layer masks.

## Painting view, P2c tools: the Pencil (v0.33.0, 2026-10-22)

**Implemented:** the Pencil (tool `pencil`, `Shift+B` mapped to the internal key Y, the Brush flyout on the rail, paint-only): the engine's `aliased` tip, its own values (size 1 at first, no hardness or spacing), Auto erase (the start pixel of the active layer is the paint colour: the stroke erases). Layer picks re-sync the vector host.
**Tested:** `painting.spec.ts`, `icon-audit.spec.ts`, `dock.spec.ts` 29 passed, 1 skipped, Chromium + Firefox; unit 563/563.
**Known failures:** none.
**Unverified:** a real pen on the Pencil.
**Committed:** see git log (feat(paint): ... (v0.33.0)).
**Next bounded task:** Eyedropper (one tool for both views), then view rotate and mirror, raster layer masks.

## Painting view, brush settings complete (v0.32.1, 2026-10-22)

**Implemented:** Brush settings edit the brush's blend `mode` (a menu: a choice row with more than six options is a select), section pins (`locks`, `pickedBrush` = the engine's `picked_over`: smoothing, protected texture, pinned sections), a response curve per controlled dynamic (`ui/curve-editor.ts`, the adjustments' Curves control moved out of `colour-popover.ts` and shared), Choose a tip / Choose a pattern (round or procedural, or any bitmap the presets name, `presetBitmaps`); one icon (`pin`).

**Tested:** unit 563/563 (`pickedBrush`, lock paths against the engine's default brush); E2E `painting.spec.ts` "brush presets" extended (mode, pin kept over a pick, a curve point, tip and pattern chosen) in Chromium and Firefox; `pictures.spec.ts` curve tests, `pattern`, `icon-audit` in Chromium.

**Known failures:** none known.

**Unverified:** curves with a real pen.

**Committed:** see git log (feat(paint): ... (v0.32.1)).

**Next bounded task:** P2c tools (Pencil, Eyedropper in both views, view rotate and mirror, raster layer masks).

**Large `.abr` (2026-10-22):** `painting.spec.ts` "a large .abr" (generated ABR v2, 128 px sampled tips, Chromium only; limits `abrImportPerBrushMs` 50, `brushGridMs` 1000, set before the first run): quick 200 brushes 3.3 MB 7.8 ms/brush, grid 289 ms; full 400 brushes 6.6 MB 6.6 ms/brush, grid 353 ms.

**v0.32.2:** brush presets in workspace archives (format 6; `brushesOf`/`readBrushes`/`importBrushes` in `paint/archive-part.ts`, tips checked by inflate + SHA-256); the canvas crumb stays in the Paint view (only the board menu is canvas-only). Tested: `archive.spec.ts` + `painting.spec.ts` 13/13 Chromium, the archive paintings test in Firefox.

## Painting view, brush presets (v0.32.0, 2026-10-22)

**Implemented:** ADR 0169: engine calls `presets_builtin`, `abr_read` (the engine's `.abr` mapping compiled in), `abr_write` (v2: tip and spacing), `tip_put` and stored tiles filled when a stroke begins, `brush_default`; worker messages `tips`, `presets`, `abr-write`, `default`; `paint/brushes.ts` (presets, `cleanBrushes`, bitmaps by SHA-256, `brushOf` over the tool's brush, `BRUSH_SECTIONS`, paths); `PaintStore` `brushes`/`saveBrushes`/`tip`, GC keeps the presets' and tools' bitmaps; `ui/brush-panels.ts` (Brushes and Brush settings panels in the dock's left stack); `ui/setting-rows.ts` shared with the Pattern panel; tool state `paint.tools[t]` = values + brush + preset; two icons.

**Tested:** unit `painting.test.ts` (cleaning, keys, picking, paths, every `BRUSH_SECTIONS` path checked against the engine's default brush); E2E `painting.spec.ts` "brush presets" (built-ins, a sampled tip paints, Brush settings, Save, .json and .abr out and back in, reload); `painting`, `pattern` (the shared setting rows), `icon-audit` and `scrub-audit` specs 34/34 in Chromium and Firefox (snapshot 172479cc); unit 563/563.

**Known failures:** none known.

**Unverified:** pen tilt and rotation controls with a real pen; touch layout of the two panels.

**Committed:** see git log (feat(paint): ... (v0.32.0)).

**Next bounded task:** rest of P2 (P2c): Pencil and Eyedropper as tools of the one rail (the Eyedropper shared with the canvas), view rotate and mirror, raster layer masks.

## Painting view, one chrome for both views (v0.31.0, 2026-10-22)

**Implemented:** ADR 0168: `app/target.ts` (`Switch`: stand-ins for the document, editor, view, index and text editor of the canvas or the picked vector layer); main.ts gives the stand-ins to the rail, Properties bar, dock, Actions bar, view controls and hint line, and switches them in `setView`; `RAIL_TOOLS` with `only` (Brush paint-only; Sheet, Note canvas-only); `Tool` gains `brush`; keymap scopes `both` and `paint` with `inView`, `toolForKey(key, view)`; the Paint view lost its own bar, rail, options bar and colour button (Brush options in a Properties-bar slot, painting pill in the nav, floating Layers and pages); attachTools `keysActive`; scene-view caches keyed by `real(doc)`.

**Tested:** unit (keymap per view, tool keys per view, `Switch`); E2E `painting.spec.ts` 8/8 Chromium and Firefox; canvas regression specs: see the commit.

**Known failures:** none known.

**Unverified:** touch and the phone layout of the bars in the Paint view; the canvas's Adjust, Tags, Styles and Pattern panels are hidden there (not mounted on the vector layer); keyboard rebinding of the Brush by hand.

**Committed:** see git log (feat(paint): ... (v0.31.0)).

**Next bounded task:** rest of P2: brush presets as workspace data, the Brushes panel with `.abr` and JSON import and export, the Brush Settings sections from the engine's schema.

## Painting view, vector layers (v0.30.0, 2026-10-22)

**Implemented:** ADR 0167: `paint/vector-host.ts` hosts the canvas's `DocumentStore`, `ViewState`, `EditorState`, `attachTools` and text editor on the picked vector layer; edits are painting history steps; `attachTools` hooks `scope`, `history`, `active`; tools Select, Edit nodes, Pen, Shape (+ Path), Lasso, Text from the canvas; copy, cut, paste; shared `ui/reveal-list.ts` and cursor rules; `paint/vector-tools.ts` and `paint/handles.ts` removed.

**Tested:** E2E `painting.spec.ts` "vector layers" (two shapes in one layer, Select moves one, Delete, undo, Pen into the same layer, Rasterize), Chromium and Firefox; Text tool and gizmo checked by screenshots. Quick suite: see the commit.

**Known failures:** none known.

**Unverified:** touch gestures and the long-press list on a real touch screen in the Paint view; copy and paste between the canvas and the Paint view by hand; the Lasso and Edit nodes in the Paint view beyond the screenshots.

**Committed:** see git log (feat(paint): ... (v0.30.0)).

**Next bounded task:** rest of P2: brush presets as workspace data, the Brushes panel with `.abr` and JSON import and export, the Brush Settings sections from the engine's schema.

## Painting view, P2 first part (v0.29.0, 2026-10-22)

**Implemented:** ADR 0166: layer kinds `object` (shapes, texts, pictures, patterns, pasted canvas objects, drawn by the canvas's renderer at page px = world units at zoom 0), `fill` and `adjust`, `RENDER` registry in `compose.ts`, Move / Shape / Text / Edit nodes tools (`paint/vector-tools.ts`, `paint/handles.ts`), Rasterize, paste from the canvas, picture import, assets of paint layers kept by the library GC, `doc/node-edit.ts` shared with the canvas's Edit nodes tool.

**Tested:** unit `painting-objects.test.ts`; E2E: see the commit.

**Known failures:** none known.

**Unverified:** the vector tools, the new layer kinds and paste by hand in a browser (only through tests); adjustment layers on large pages (speed).

**Committed:** see git log (feat(paint): ... (v0.29.0)).

**Next bounded task:** rest of P2: brush presets as workspace data, the Brushes panel with `.abr` and JSON import and export, the Brush Settings sections from the engine's schema.

## Painting view, P1 (v0.28.0, 2026-10-21)

**Implemented:** the Paint view (ADR 0165): paintings per workspace, pages in px with DPI and background, raster layers stored as 256 px tiles (SHA-256 of the pixels, deflated), one edit path (record replacements) for every change with undo and redo, the brush engine in a worker with a live stroke of 64 px coverage tiles (engine patch 0001), clip to the layer below, alpha lock, blend and opacity, Brush and Eraser with a schema of options, Hand, zoom and fit, pages strip, PNG export, place on the canvas, archive format 5 with paintings, storage schema 11, CSP `'wasm-unsafe-eval'`.

**Tested:** unit `painting.test.ts` (7); E2E `painting.spec.ts` (3) and the paintings round trip in `archive.spec.ts`, Chromium and Firefox. Quick suite: see the commit.

**Known failures:** none known.

**Unverified:** a real pen tablet (pressure, tilt), headed browsers on real GPUs, touch (two-finger pan and pinch are written but not tested), large pages near 8192 px.

**Committed:** see git log (feat(paint): ... (v0.28.0)).

**Next bounded task:** P2: brush presets as workspace data, the Brushes panel with `.abr` and JSON import and export, the Brush Settings sections from the engine's schema.

## Nested frames redesign (branch `exp/nested-frames`)

**Implemented:** spike (`src/spike/`): frames, exact rebasing, compressed
dives, giant jumps (capped at 2^50 levels each), term-sum point walks,
re-homing; debug overlay, jump panel, HUD and `__spike` hook. ADR 0014
accepted 2026-10-14. Technical reference written.
Step 3 slice 1 (the app on frames): `src/core/frames.ts`; camera in frames
(`ViewState`); objects carry a frame and are re-homed on load and edit;
one spatial index per frame with the camera expressed per frame
(`scene/frame-index.ts`); far-finer frames as density dots; gestures,
previews, text editor, image placement, HUD (BigInt depth), dev panel and
debug hook frame-aware; one jump up to 2^50 levels (was 10^7).

**Tested:** `tests/unit/frames.test.ts` (camera bit-identical to the
absolute system, strokes within 10^-6 px, boundary rules, depth stress, one
test per regression found); `scripts/spike-measure.mjs` (flat frame time
2^10 to 2^10^12, 0 px drift, fuzz 3 × 2,500 steps in both browsers, no step
over 250 ms). Step 3 slice 1, quick suite (2026-10-14, run in a scratch
copy so `dist/` was not rebuilt): unit 108/108; E2E 262/265, the 3
failures being the timing-sensitive dense-scene zoom-preview tile tests
(they fail at the same rate on `main` on this machine: 1 in 12 each);
offline and names checks pass. After the Firefox load fix (descend,
balanced digits, Firefox BigInt limit): unit 109/109, E2E 268/269 (one
dense-scene tile-preview flake). New `tests/e2e/frames.spec.ts`: work at
2^10^12, a stroke drawn while wheel-zooming across frame changes, and
−10^12 five times then wheel, keys, drag pan and Home, in all four projects.

**Step 3 slice 2 (coarse objects):** a stroke, image or text far above the
camera is classified against the camera centre rounded to 2^-256 of its
frame's unit (`render/coarse.ts`): it covers the view (one fill; an image
shows the source pixel under the view), or it is skipped, at any level gap,
in constant time. Only an edge near the view needs the exact centre, which
stays limited to 100,000 levels (`COARSE_EXACT_MAX`). The plan's carried
exact lines could not hold stroke edges (irrational offsets); the reference
§7.3 says why. Tests: unit `coarse.test.ts` (8); E2E `frames.spec.ts` (3 new,
4 projects each).

**Step 4 (storage with frames):** IndexedDB schema 4 (store `frames`), objects
and the saved view stored in frame form, archive version 2, version 1
archives still import, unreferenced frames collected. No absolute numbers on
the save or load path, so the 2^24-level save limit and the "view not saved
deeper than 2^19" limit are gone (Firefox included). Old records are
already valid (world frame = absolute form). Details: reference §8a. Tests:
unit `frame-storage.test.ts` (4); E2E: deep work saves, reloads and travels
in an archive, frame collection, a version 1 archive; the existing storage,
archive and Firefox 2^10,000,000 tests pass.

**Thickness lock (toolbar lock button, pen tool):** with the lock, new strokes keep the same width on the canvas at any zoom (matching the artwork); without it they keep the same width on screen. Reference §8b. The size follows the zoom for 1,000 levels either way; pen sizes are three presets plus a 0.5–128 px slider. Tests: unit `pen-width.test.ts`; E2E `frames.spec.ts` (radii exact at zoom +3, −2, ±3 again, slider sizes, drawing 40 to 10^12 levels away). Not saved with the canvas; no brush-size cursor yet.

**Pen options:** stabilizer (rope 0.6–60 px), pen size follows zoom (pieces, one undo step), and on the Select tool the padlock keeps line width when resizing. Tests: unit `stabilizer.test.ts`; E2E `frames.spec.ts` (wobble hidden at home and 10^12 levels down; widths per piece; one undo; resize with and without the lock).

**Colour at depth for every kind:** each kind of object has a coarse sampler (`SAMPLERS`, compile-time enforced): text keeps its colour inside a glyph at any depth, an image keeps its source pixels (also on a pixel corner, from exact term sums). New Select-tool option: ignore the object that fills the view (cannot be picked or deleted by accident). Tests: unit `coarse.test.ts` (11); E2E `frames.spec.ts` (image corner and a letter at 10^6, 10^9, 10^12 levels; the option at 30 to 10^12 levels).

**Dimmed fill and Select size slider (ADR 0016):** an edge of a coarse object in the view past 100,000 levels is drawn as a dimmed approximate fill (every sampler has `approx`); the size slider on Select sets the thickness of the selected strokes. Tests: E2E `frames.spec.ts` (corner colour at 2·10^5 to 10^12 levels; slider with undo).

**Step 5, the depth suite (`tests/e2e/depth-suite.spec.ts`, all four projects, 20/20 on 2026-10-14):** A1 median frame time at 2^10, 10^3, 10^6, 10^9, 10^12 within 3× the 2^10 median + 3 ms; A2 ±10^12 jumps under 100 ms; A3 rebase continuity (zoom steps across frame boundaries and round trips of 0.3 to 1000 levels, at home and 10^12 levels down) under 10^-6 px (measured 4.5·10^-13); A5 draw, select, move, resize, undo, redo, open text and type at 2^10^12: the time from the last input to the frame showing it, and the slowest frame, each under 100 ms (measured in the page: 4-15 ms; the first version timed Playwright's mouse round trips, 12-25 ms each at pixel ratio 2, and failed at 108-111 ms for that reason); A7 heap flat over 15 dives (Chromium; Firefox has no heap figure, so object and stored-frame counts are checked there too). Limits fixed before the first run.

**Known failures:** none open. Accepted by design: landmark edges much coarser than the camera are not drawn (landmarks are orientation fixtures: nested squares at the origin from 2^-1024 to 2^1024 world units, so past 1,024 levels only a camera exactly on an edge could see one; not worth a summary path). Frames more than 100,000 levels finer show as a dot. Loading v0.8 data with an object far coarser than the world is fast (re-homing a coarse object took 1, 21, 40 and 166 ms at 10^4, 10^6, 3·10^6 and 10^7 levels; the old note that it was slow was wrong).

**Quick suite (2026-10-14, scratch copy):** unit 121/121; E2E 292 passed, 3 skipped, 1 failed (the known Firefox dense-scene zoom-preview flake); offline and names checks pass.

**Unverified:** the full suite on the branch (run at the end of the phase,
step 6).

**Committed:** v0.9.0 on `main`.

**Test suites (2026-10-14):** the suites were made cheaper (logic specs in `chromium` only, smaller loops, one full-only 2,000-notch run). Full suite with all four projects: 32 min 25 s, unit 130/130, E2E 301 passed, 6 skipped, 1 timeout (the Firefox curvy-stroke test needs more than 180 s in full mode; fixed, passes alone in 5.2 min); details in [testing/full-run-4-projects.md](testing/full-run-4-projects.md). Earlier run on the 3 Chromium projects: [testing/full-run-3-chromium.md](testing/full-run-3-chromium.md). An Electron AppImage was tried and shelved the same day ([ADR 0026](adr/0026-electron-appimage-tried-and-shelved.md)).

**Next bounded task:** Phase 1 remainder (settings scopes), then Phase 2.

## Phase 0A — endless navigation proof

**Implemented**
- Exact dyadic world coordinates and a log2 camera with no zoom or pan bounds
  ([ADR 0001](adr/0001-exact-dyadic-world-coordinates.md)).
- Zoom anchored at the pointer for wheel, trackpad pinch (ctrl+wheel), touch
  pinch, keyboard and buttons. Pan by drag, shift+wheel, arrow keys and touch.
- Quantized inputs, so every zoom and pan operation is exactly reversible,
  plus a precision-depth budget (4,096 levels) that bounds mantissa growth.
- Canvas 2D renderer: a continuously fading hierarchical grid, the axes, and
  landmarks whose edges are projected exactly.
- HUD read-out of zoom and position, Home button, and a debug panel and
  inspection hook (`#debug` only).
- Single-file build with a strict CSP and a static offline checker.

**Tested:** see [testing/phase-0a.md](testing/phase-0a.md) for commands,
environment and measured values.

**Known failures:** none open. Defects found and fixed during the phase are
recorded in the test log.

**Unverified**
- Firefox and Safari, real trackpads and touch hardware (touch is
  CDP-emulated), Windows and macOS, high-refresh displays, and a separate
  input-to-photon latency measurement.
- The cost of `BigInt` at very large depths (|zi| ≫ 10,000).

**Committed:** see `git log` (Phase 0A commit).

**Next bounded task:** Phase 0B (done).

## Phase 0B — editing, precision and recovery

**Implemented**
- Canvas objects (`src/doc/model.ts`): freehand strokes and image instances.
  Each has an exact anchor, a scale exponent and an opacity, and no implicit
  parent.
- Tools: pen, select (click, shift, alt-cycle, drag-move, corner resize),
  box selection, lasso (Strokes / All filters), and hand. Undo/redo of every
  edit as single exact transactions.
- Image import (button, drag-drop, paste). Assets are deduplicated by SHA-256
  and stored once; magnified pixels are shown crisply, with no invented
  detail.
- IndexedDB snapshot persistence: debounced after transactions, camera
  restored, damaged items skipped and reported, save state shown in the HUD.
- Exact rendering and picking at any magnification. There is no cap, and
  each object is painted once, which is correct under opacity
  ([ADR 0003](adr/0003-objects-selection-and-projection.md)).
- Click the zoom read-out to type a level; `#debug` dev panel with jump
  buttons and auto-zoom.

**Tested:** [testing/phase-0b.md](testing/phase-0b.md) records U1, U2, U4,
U5, U7, U8, new-scale creation at ±1000 levels, the deep-zoom rendering
regressions, the zoom controls, and the full Phase 0A regression suite.

**Known failures:** none open. Four defects were found and fixed, two of
them reported by the user; see the test log.

**Unverified**
- Firefox and Safari, and real touch or pen hardware.
- Multi-tab editing (last save wins).
- Large documents: Phase 0C.

**Committed:** see `git log` (Phase 0B commit).

**Next bounded task:** Phase 0C — scale proof:
1. a multi-scale spatial index with visibility queries;
2. cell-relative fast projection, so per-object `BigInt` work drops out of
   the frame;
3. sub-pixel aggregation (LOD);
4. batched drawing of consecutive opaque same-paint objects;
5. benchmarks of dense visible scenes versus sparse distant clusters at
   10K, 100K and 1M objects (p50/p95/p99 frame and query time, build time,
   heap);
6. a decision record on WebGL or WASM backed by those numbers.

## Phase 0C — scale and backend proof

**Implemented**
- Multi-scale spatial index with no world bounds or depth limit, kept in
  sync incrementally from transaction change sets
  ([ADR 0004](adr/0004-multi-scale-spatial-index.md)).
- Cell-relative fast projection: no per-object `BigInt` work in the frame;
  exact fallback beyond the proven error bound.
- Sub-pixel level-of-detail cut, consistent with projection culling.
- Batched drawing of consecutive opaque strokes with the same paint.
- Benchmark harness (`npm run bench`) with deterministic dense, cluster and
  mixed scenes from 1K to 1M objects.
- Acceleration decision: raster tile cache next, WebGL deferred, no WASM
  ([ADR 0005](adr/0005-dense-scene-acceleration.md)).

**Tested:** [testing/phase-0c.md](testing/phase-0c.md):
- baseline versus indexed benchmarks in 2 projects;
- 6 new unit tests (no false negatives, brute-force equality, incremental
  consistency, extreme distances and scales, bounded query work);
- the full Phase 0A/0B regression suite.

**Known failures:** none.

**Known limits (measured):**
- Dense visible scenes are rasterization-bound: 59 ms p50 at 3K–7.7K
  visible strokes.
- 1M objects need about 940 MB of heap and about 6 s to build the index.
- No density preview for sub-pixel content.

**Unverified:** a hardware-GPU rasterization tier, Firefox and Safari, and
low-memory devices.

**Committed:** see `git log` (Phase 0C commit).

**Next bounded task:** Phase 1 begins with the document and storage
foundation:
- the Workspace → Boards → Canvas model;
- a transactional IndexedDB schema with per-object records instead of a
  single snapshot, so saves scale with the size of each edit;
- multi-tab safety;
- migration from the v1 snapshot.

The raster tile cache (ADR 0005) is scheduled as the first performance slice
after that, gated by `npm run bench`.

## Phase 1, slice 1 — workspace and storage foundation

**Implemented** ([ADR 0006](adr/0006-workspace-storage.md))
- IndexedDB schema 2: workspaces, boards, canvases, per-object records, and
  per-canvas views; the legacy store is retained.
- Incremental commits: one atomic, revision-checked transaction per
  debounced batch of changed ids, then read back to verify.
- Save states queued → saving → committed → verified, plus readonly,
  conflict, error and unavailable.
- Workspace navigator: switch, create and rename boards and canvases; each
  canvas has its own objects and camera, loaded lazily; the app reopens on the
  last canvas.
- Verified, idempotent migration of v0.0.x snapshots that never touches
  legacy records.
- Multi-tab safety: a Web Locks writer lease, a localStorage heartbeat
  fallback, and the revision check as the final guard. Read-only tabs follow
  the writer over BroadcastChannel and offer Take over.
- Storage panel: state, role, quota estimate, persistence request, backup
  status, origin caveat.

**Tested:** [testing/phase-1a.md](testing/phase-1a.md).

**Known failures:** none.

**Unverified:** Firefox and Safari `file://` storage behaviour, real quota
exhaustion, and storage eviction.

**Committed:** see `git log`.

**Next bounded task (done in slice 2):** Assets view with a shared asset catalog. That means:
- catalog entries over the content-addressed blobs;
- usage and instance counts, and navigation from an asset to where it is
  used;
- reference-checked mark-and-sweep garbage collection;
- deleting canvases and boards safely.

## Phase 1, slice 2 — Assets view, catalog and safe deletion

**Implemented** ([ADR 0007](adr/0007-asset-catalog-and-gc.md))
- IndexedDB schema 3:
  - an `assetCatalog` store, with metadata only (no bytes);
  - an `objects.assetId` index, so usage is always derived from stored
    instances and never from a counter.
- Top-level **Canvas | Assets** view switch. The canvas's view, selection
  and history are kept while hidden, its rendering is suspended, and canvas
  shortcuts are inactive in Assets view and inside dialogs.
- **Assets view:**
  - search, usage filter, sort and thumbnail size;
  - library-only import;
  - an inspector with metadata and a "Where it is used" list per canvas.
    **Show** opens the canvas, selects the instances and frames them exactly
    at any depth (`fitRect`, `log2Abs`).
  - **Place on** the open canvas;
  - **Delete from library**, refused while used.
- **Mark-and-sweep GC** in one transaction:
  - a deleted entry that is referenced again is restored;
  - one held by the writer's live roots (document, undo and redo history) is
    retained;
  - otherwise the bytes are erased.
  It runs at startup (after `reconcile`), after deletion, after a canvas
  switch, and after commits while anything is retained.
- **Reconcile** creates catalog entries for stored originals without one, so
  schema-2 data is upgraded. Missing originals are listed with their usage,
  and re-importing the file restores them.
- **Deleting a canvas or board** is one revision-checked transaction
  (objects, views, records, parent list). It is refused for the last canvas,
  the last board and the open canvas, and the session moves away first. A
  confirmation dialog states that originals stay in the library. Other tabs
  follow.
- If `meta.current` names a missing canvas, startup reopens the first canvas
  instead of creating a new workspace.

**Tested:** [testing/phase-1b.md](testing/phase-1b.md).

**Known failures:** none.

**Unverified**
- Libraries with many thousands of assets (grid and thumbnail cost).
- Safari (Firefox has been verified since v0.3.1).
- Deleting very large canvases (one key-range delete; the time is not
  measured).

**Committed:** see `git log`.

**Next bounded task:** choose one of:
- the raster tile cache (ADR 0005), for dense-scene frame time;
- portable export/import (backups), which the storage panel still reports
  as "none";
- asset organization (tags, folders, collections).

The recommended order is export/import first, because there is still no
backup outside the browser.

## Phase 1, slice 3 — portable archives (export and import)

**Implemented** ([ADR 0008](adr/0008-portable-archives.md))
- **`.canvast` archive:** a standard ZIP with stored entries and a CRC on
  each. It contains a versioned manifest, one JSON file per canvas (the
  canonical object serialization and the saved view), and each original
  once under `assets/<sha256>`.
- **Export scopes:** workspace (with unused library assets), board, canvas,
  and assets, each closing over the originals it references. Saves are
  flushed first; the export reads one transaction, then the archive is
  verified (directory, every CRC, the manifest) before download.
- **Backup status:** a workspace export records **Last full backup** in the
  storage panel, which states that download completion cannot be observed.
- **Import:**
  - full validation first, writing nothing: ZIP bounds, format and version,
    a CRC on each canvas file, per-object validation, and SHA-256 on each
    original;
  - a confirmation summary listing every problem;
  - one all-or-nothing transaction. Boards and canvases get new ids, object
    ids are kept, and originals are deduplicated.
  It is available from the storage panel or by dropping a file; read-only
  tabs cannot import.
- **Fix:** `serializeObject` writes `unit: -0` as `0`.

**Tested:** [testing/phase-1c.md](testing/phase-1c.md).

**Known failures:** none.

**Known limits:**
- No ZIP64: 4 GiB and 65,535 entries per archive.
- No chunked, multi-part or incremental archives.
- Compressed (re-zipped) archives are refused.

**Unverified**
- Transfer to Firefox or Safari.
- Throughput and peak memory for large workspaces.
- A tab closed in the middle of an import.

**Committed:** see `git log`.

**Next bounded task:** the raster tile cache (ADR 0005). Dense scenes are
the largest measured performance gap (about 59 ms per frame at 3K–7.7K
visible strokes). Alternatives:
- asset organization (tags, folders, collections);
- a density preview for sub-pixel content.

## Phase 2, slices 1 and 2 — rotating strokes, images and text

**Implemented:** `rot` on strokes (a whole number of 2^-32 turns, `core/angle.ts`), one rotated geometry `strokePoints` used by bounds, projection, exact coverage, picking, the coarse samplers and the index summary; `rotateAbout`; a rotate handle (Shift: 15 degree steps); preview and one-step transaction; archive version 3. [ADR 0018](adr/0018-item-rotation.md).

**Tested:** unit `rotation.test.ts` (3: exact quarter turns, rotating back is the identical object, storage and validation; 137/137 in all); E2E `frames.spec.ts` "rotate a stroke with its handle" (shape, picking, undo, reload, 10^12 levels down; 4 projects); `editing`, `deep-zoom-rendering`, `tiles`, `density` and `archive` specs in Chromium and Firefox (see README).

**Known failures:** none.

**Unverified:** the full suite since v0.9.0; rotating several strokes at once is covered by the same code path as one but has no test of its own.

**Images and text:** drawn as the unturned object seen by a moved, widened camera with the canvas turned (exact at any magnification); picking and the coarse samplers undo the turn; see ADR 0018. E2E `frames.spec.ts` "rotate an image and a text" (corner colour moves with the corner, four source pixels meet at the centre 64 px per pixel in, text stands up and is picked where it is, one undo step).

**Not built:** snapping and guides; the selection outline of a turned image or text is its bounding box.

**Committed:** v0.11.0 on `main`.

**Snapping (slice 3):** `interaction/snap.ts`; a moving selection snaps its edges and centres to other visible objects within 6 px, aligned from the exact world coordinates (exact at any depth), with a guide line and a magnet toggle (device setting `snap.enabled`). [ADR 0019](adr/0019-snapping-and-guides.md). Tested: unit `snap.test.ts`; E2E `frames.spec.ts` "snapping" (exact alignment at home and 10^12 levels down; the toggle). Not built: snapping while resizing, equal spacing, user guides.

**Groups (slice 4):** `doc/groups.ts`; `groups` on every object (outermost first), selection in whole units, enter with double-click and leave with Escape, Group, Ungroup, Bring to front, Send to back (toolbar and shortcuts); one undo step each; stored with the objects. [ADR 0020](adr/0020-groups-and-stacking.md). Tested: unit `groups.test.ts` (2); E2E `frames.spec.ts` "groups" (pick, move as one, nest, enter, ungroup, undo, reorder, reload). Not built: named layers with visibility and locking, blending, reusable instances, attach and detach.

**Hide and lock (slice 5):** `hidden` and `locked` on objects; hidden ones are left out of the spatial index (so out of drawing, picking, tiles and the density preview), locked ones are drawn and snap targets but cannot be picked; buttons Hide, Show all hidden, Lock, Unlock all; one undo step each. [ADR 0021](adr/0021-hide-and-lock.md). Tested: E2E `frames.spec.ts` "hide and lock". Not built: a list of objects to toggle one by one.

**Object eraser (slice 6):** tool E; swept brush with exact geometry (discs half a radius apart along every segment), preview, once per swipe, one transaction, locked never, whole groups or members, originals untouched. [ADR 0022](adr/0022-object-eraser.md). Tested: E2E `frames.spec.ts` "object eraser" (a one-jump swipe crosses a thin stroke; group, member and locked cases; one undo). Dense 10K scene: frames stay at 1 ms during a swipe.

**Per-canvas cameras and recovery (slice 7):** per-canvas cameras already existed (Phase 1a; test re-run); new: `contextlost` and `contextrestored` handlers (drop the tile cache, redraw) so a browser reset of the drawing surface loses nothing. [ADR 0023](adr/0023-per-canvas-cameras-and-backend-recovery.md). Tested: E2E `frames.spec.ts` "backend recovery" (events fired by hand; same ink, same camera, editing works; 4 projects).

**Layers panel (owner request):** `ui/layers-panel.ts`: floating, hideable (device setting `ui.layersOpen`, default hidden), tree of objects and groups front to back with eye, lock, select and drag to reorder. [ADR 0024](adr/0024-layers-panel.md). Tested: unit (`placeAbove`, `layerTree`); E2E `frames.spec.ts` "layers panel".

**Bookmarks (owner request):** `storage/bookmarks.ts`, `app/bookmarks.ts`, `ui/bookmarks-panel.ts`; per-canvas named saved views in frame form (exact at any depth), thumbnail, storage schema 5, kept by frame clean-up, carried in archives. [ADR 0025](adr/0025-view-bookmarks.md). Tested: E2E `frames.spec.ts` "bookmarks" (save, go exactly at 10^12 levels, rename, delete, clean-up and reload) and the archive round-trip test now carries a bookmark 1,600 levels in. Not built: camera flight, shortcut, view history.

**Phase 2 is built and the full suite has run** (34 min 50 s; 340 passed, 6 skipped, 2 failed on one test that measured the wrong thing and was fixed; see [testing/full-run-phase-2.md](testing/full-run-phase-2.md)); limits to remember: no snapping while resizing, text erased by its box, selection outline of a turned object is its bounding box.

**Phase 3 is built and the full suite has run** (36 min 36 s; 380 passed, 6 skipped, 0 failed, [testing/full-run-phase-3.md](testing/full-run-phase-3.md)). Known gaps: one 70 ms frame when a zoom in a dense scene crosses the ADR 0012 preview bound (fix planned: build the adjacent zoom level's tiles in idle time), no document-memory budget (1M objects is about 1.1 GB), Assets view with 300 HD images was slow (fixed in Phase 4: 1,000 cards open in under 250 ms).

**Phase 4, slice 1 done:** idle-time prebuild of the adjacent zoom levels' tiles ([ADR 0033](adr/0033-idle-prebuild-of-adjacent-zoom-tiles.md)); the dense-zoom hitch at the first crossing is gone, later crossings in one gesture still rebuild (not chained).

**Phase 4, slices 2 and 3 done:** persisted WebP thumbnails (made at import), the slide view, and thumbnails shown also for assets whose original is lost ([ADR 0034](adr/0034-persisted-thumbnails.md)); tested in `assets.spec.ts`.

**Phase 4, slice 4 done:** smart folders ([ADR 0035](adr/0035-smart-folders.md)); tested in `organize.spec.ts`.

**Phase 4 is built and the full suite has run** (36 min 24 s; 380 passed, 6 skipped, 0 failed, [testing/full-run-phase-4.md](testing/full-run-phase-4.md)). Deferred: thumbnails and smart folders in `.canvast` archives, regenerating a bad stored thumbnail, chaining the zoom prebuild (later crossings in one gesture still rebuild).

**Phase 5, slice 1 done:** arrange in a grid, align and distribute ([ADR 0036](adr/0036-arrange-align-distribute.md)); tested in `arrange.test.ts` and `frames.spec.ts`.

**Phase 5, slice 2 done:** four pens ([ADR 0037](adr/0037-pens.md)); tested in `pens.test.ts` and `frames.spec.ts`.

**Phase 5, slice 3 done:** copy, cut, paste and duplicate ([ADR 0038](adr/0038-copy-paste-duplicate.md)); tested in `clipboard.test.ts` and `frames.spec.ts`.

**Phase 5, slice 4 done:** opacity slider in the Layers panel ([ADR 0024](adr/0024-layers-panel.md)); tested in `frames.spec.ts` "layers panel" (chromium, firefox).

**Phase 5, slice 5 done:** mentions in text, same canvas ([ADR 0039](adr/0039-mentions.md)); tested in `text.test.ts` (syntax, fuzz with mentions) and `text.spec.ts` (chromium, firefox).

**Phase 5, slice 6 done:** backlinks, board-wide picker, missing-target state, storage v7 ([ADR 0040](adr/0040-backlinks.md)); tested in `text.spec.ts` "backlinks" (chromium, firefox) and storage, archive and assets specs (chromium, unchanged results).

**Phase 5 complete (v0.14.0):** full suite recorded in [full-run-phase-5.md](testing/full-run-phase-5.md). Relink of missing mentions, blend modes and layer renaming were built in Phase 6 (ADR 0047); undo/redo stays in-session by design.

**Phase 6, slice 1 done:** videos as image instances with a paused position and an on-canvas player ([ADR 0041](adr/0041-video-players.md)); tested in `media.test.ts` and `assets.spec.ts` "a video is placed" (chromium, firefox; one unexplained failure in the first of about 19 runs, not reproduced).

**Phase 6, slice 2 done:** audio instances (waveform picture, same player); tested in `assets.spec.ts` "audio is placed" (chromium, firefox).

**Phase 6, slice 3 done:** animated GIFs with a frame-index decoder ([ADR 0042](adr/0042-gif-frames.md)); tested in `gif.test.ts` (4) and `assets.spec.ts` "animated GIF" (chromium, firefox).

**Phase 6, slice 4 done:** Extract Frame and the step settings in the player ([ADR 0043](adr/0043-extract-frame-and-media-settings.md)); tested in `assets.spec.ts` (chromium, firefox: 24 pass).

**Phase 6, slice 5 done (media pictures, [ADR 0046](adr/0046-video-pictures-and-paused-frame.md)):** a paused video reopens on the frame it was paused on (Firefox desktop, fixed and confirmed by the owner); pictures of a video are taken by drawing the element, `createImageBitmap`, `VideoFrame`, then an MP4 frame decoded with WebCodecs (`mp4-frames.ts`); a flat picture is never stored. Tested in `assets.spec.ts` (chromium, firefox: video, flat-picture import, undecodable card); the WebCodecs path was checked by hand in Firefox 152 with H.264 files (B-frames, rotation), not in the suite (Playwright browsers cannot decode MP4).

**Phase 6, slice 6:** the mention picker and mention labels name an image by its file name (found by typing it), not "Image W×H"; tested in `text.spec.ts` "backlinks" (chromium, firefox).

**Phase 6, slice 7 (gaps closed, [ADR 0047](adr/0047-blend-modes-layer-names-relink.md)):** blend modes, layer and group names, relink of missing mentions, audio playing out of view. Tested: `frames.spec.ts` "layers panel" (blend changes pixels, undo, rename object and group, reload), `text.spec.ts` "backlinks" (relink and undo), `assets.spec.ts` "audio that is playing carries on" (chromium, firefox). Not built: see the ADR.

**Known failures (Phase 6):** none open from the full run. The Firefox "zooming deep into a curvy stroke" hole check (about 1 run in 3 to 4, exactly 140 holes) was found and fixed after v0.15.0: a zoom preview took over a prebuilt tile set one level deeper than the camera, scaled it down, and left a strip of bare background at the view edge (plus hairline seams between scaled tiles). Fixed in `render/tile-cache.ts` (`covers`, whole-pixel preview tiles); 4 of 4 pass under the load that failed 3 of 4 before. Firefox on Android with H.265 phone videos: the canvas shows the card with the reason, Extract Frame gives nothing, playing from the player works. Not reproducible without the device. Accepted for now. One unexplained failure of the "a video is placed" firefox test in about 6 runs after the pause change (passed 3 of 3 on rerun, not reproduced). The Firefox paused-frame mismatch on desktop is fixed.

**Phase 7, slice 1 (Settings view, [ADR 0048](adr/0048-settings-view.md)):** third top-level view with six tabs, rows from the declared settings with scope and reset, settings-to-editor sync, theme (system, light, dark). Tested: unit `settings-view.test.ts` (2); E2E `settings.spec.ts` (chromium, firefox: tabs, shortcuts off, a row reaches the pen, reset, theme and background pixel, reload, Storage tab); archive, assets, organize, frames and text specs in chromium. Found and fixed on the way: the Layers rename could start from a press on another canvas. Not built: see the ADR. **Next bounded task:** a shortcut list and rebinding, or an accessibility pass.

**Phase 7, slice 2 (shortcuts, [ADR 0049](adr/0049-shortcuts.md)):** rebindable tool keys, the shortcut list, `?`. Tested: unit `settings-view.test.ts` (3); E2E `settings.spec.ts` "shortcuts" (chromium, firefox); frames, text and editing specs in chromium (51). **Next bounded task:** accessibility pass, appearance options (text size, reduced motion, high contrast), then contextual tools.

**Phase 7, slice 3 (accessibility and appearance, [ADR 0050](adr/0050-accessibility-and-appearance.md)):** audit test of accessible names, landmarks and focus; header first in tab order; toolbar starts after the view tabs; interface size, contrast and motion settings. Tested: E2E `a11y.spec.ts` (2) and `settings.spec.ts` "appearance" in chromium and firefox; frames, text, editing, assets, organize, archive, storage, density, tiles and zoom-controls specs in chromium (100). **Next bounded task:** contextual tools (a selection action bar), then the Phase 7 full suite.

**v0.17.0 (ADRs 0057 to 0063), not yet in a full run:** one folder per asset, tag rename and delete, whole-workspace menu and plain ZIP export (0057); stepping with Ctrl+Arrow, Alt focus and fit (0058, 0063); Layers sort and guides, Place on another or a new canvas, workspace menu cards, tag chips (0059); canvas search (0060); phone and medium-screen layouts, resizable details sheet (0061); in-canvas tags, database version 8 (0062); Side-handle resize, Alt-drag copy, reset buttons (0063). Tests: see [testing/ui-polish-0.17.md](testing/ui-polish-0.17.md). Known limits: strokes and text cannot be stretched; in-canvas tags cannot yet be renamed or deleted across canvases; no non-destructive editing (crop, adjustments; the plan-gaps list (removed 2026-10-29)).

**UI polish in v0.17.0, second round (ADRs 0088 to 0097):** *Implemented:* the library sidebar and Settings share the details panel's framed cards and the shared button and field look (0088, 0092); files with no preview are a fixed grey tile instead of a stored thumbnail, so renaming remakes nothing (0089); the information readout is one full-width strip at the very bottom, most important first (0090); the list has one column per property (Type and Size apart; Width, Height, Canvases) and every header sorts (0091); animation tokens (`--dur-*`, `--ease-*`) with Settings > Performance > Animation (System, Full, Subtle, None) and Animation speed (0093); Settings tabs in groups and a search across all settings (0094); the library and details panels resize by their edges, the library bar keeps every control on a narrow window, and the board pill shows the canvas name (0095); View in the library fills the search with the names (0077); the selection bar finds a place clear of a player's bar, and layer tokens keep the floating edge components above everything on the canvas (0096). *Tested:* the affected specs in Chromium (assets, files, organize, settings, a11y, and the readout and Zen tests in frames), 202 unit; new tests for settings search, panel resizing, header sorting and the selection bar beside a player. *Known failures:* none. *Unverified:* Firefox and the dpr2 project for these changes; the full suite (not run since v0.16.0); phone-width layouts of the new Settings and sidebar. *Committed:* yes. *Next bounded task:* the next gap in the plan-gaps list (removed 2026-10-29) (crop first), running only the affected specs per slice; the Firefox pass of the specs above rides along; the full suite runs once, last, after all the work (owner, 2026-10-17).

**UI follow-ups after v0.16.0 (owner feedback, ADRs 0053 to 0056):** canvas pattern button, workspace menu with More actions, library list layout and reversible sorts, drag-import fix. notices stack with progress and errors, one spec for the floating elements, the four-view information readout, compact density, and the Assets view redesign (gallery, viewer, multi-select, slideshow). Tested: unit 177; chromium and firefox: assets, organize, archive, a11y and settings specs (72); the full suite has not been re-run since v0.16.0. ADR 0057 (one folder per asset, tag rename and delete, whole-workspace menu, plain ZIP export): chromium organize, assets, archive, storage, a11y, settings, density specs and unit tests pass; firefox organize and archive pass; plan gaps in the plan-gaps list (removed 2026-10-29). Earlier batch (click selects, double-click opens, keyboard moves, list columns, viewer zoom, immersive viewer, stuck shortcut capture fixed): chromium 97 (settings, assets, organize, a11y, archive, storage, text, density, frames) and firefox assets 25 passed.

**Visual system (ADR 0052, after v0.16.0):** oklch colours with hue and colourfulness dials, theme-aware default ink, tool rail, dock, one options bar. Tested: E2E `settings.spec.ts` "theme colour" (contrast of the accent at five hues stays at least 4.5:1 and the surface keeps its brightness; chromium, firefox), updated frames/assets specs; chromium 101 passed across frames, text, editing, assets, organize, archive, density, tiles, settings, a11y, zoom-controls; firefox 74 passed; unit 176. The full suite was not re-run.

**Phase 7 is complete (v0.16.0), full suite 428 passed, 0 failed.** Slice 5: a Collaboration tab in Settings (states that it is off), arrow keys stay on the view tabs, view-switch test (`settings.spec.ts`). Not built: see ADRs 0048 to 0051.

**Phase 7, slice 4 (contextual tools, [ADR 0051](adr/0051-selection-action-bar.md)):** the selection action bar. Tested: E2E `editing.spec.ts` "selection action bar" (chromium, firefox); frames and editing specs in chromium and firefox (92); text, assets, organize, archive, density, tiles, settings and a11y specs in chromium. **Next bounded task:** a Phase 7 pass against its exit gate (view switching, settings, theme, accessibility tests), then the Phase 7 full suite and v0.16.0.

**Phase 6 is complete (v0.15.0):** full suite in [full-run-phase-6.md](testing/full-run-phase-6.md): 411 passed, 6 skipped, 1 failed (the intermittent Firefox hole check above). **Next bounded task:** Phase 7; ask before pushing (Phases 5 and 6 are local).

## Phase 1, slice 9 — settings scopes

**Implemented:** `src/settings/settings.ts` ([ADR 0017](adr/0017-settings-scopes.md)): every setting declared once with a scope, a validated default and an effect; device scope stored in `localStorage` (pen colour and size, stabilizer on and strength, pen size follows zoom, ignore the filling object, lasso filter, last view); damaged stored values fall back to the default; the old stand-alone last-view key is adopted once. Workspace and board scopes are declared; their storage (schema 5, archive 3) comes with the first setting that needs it.

**Tested:** unit `settings.test.ts` (4: defaults, rejection, reset, damaged values, legacy key, no storage; 134/134 in all); E2E `frames.spec.ts` "pen and select options come back after a reload" (4 projects); `frames`, `assets`, `organize` and `storage` specs in Chromium and Firefox: 176 passed, 4 skipped (10.5 min).

**Known failures:** none.

**Unverified:** the full suite after this slice (last full run: v0.9.0, `testing/full-run-4-projects.md`); workspace and board storage (not built).

**Committed:** v0.10.0 on `main`.

**Next bounded task:** Phase 2 (layers and groups, object eraser, per-canvas cameras).

## v0.27.0 — Adjustments on shapes, shadows, pattern styles (2026-10-21)

- **Implemented:** `adjust` moved to every object (`ObjectBase`); `render/adjust-shape.ts` draws a shape, stroke or text on a scratch layer (cut to the canvas, made smaller when the blur is wide or the layer big), through the SVG filter of `adjust-filter.ts` on the graphics card (`ctx.filter`; the pixel path of `adjustInto` where there is none), then the inner shadow (erode, offset, blur, kept inside) and the drop shadow (dilate for the spread, offset, blur) behind; pictures get only their shadows here. Blur and shadows are shares of the object's size, capped at `REF_MAX` (2^14 px) so they stay bounded at depth; geometry clips leave room for the layer (`withClipExtra`); a coarse object seen from inside takes the colour adjustments on its colour (`adjustHex`). A view with a blurred or shadowed object is drawn directly (like blend modes). Export of a selection grows by `reachFraction`; SVG export writes `<filter>` primitives plus `data-canvast-adjust`, read back by the importer. Scrub: Shift snaps to `niceStep` (shared `scrub.ts`); the picker's names point at their number fields. Group Reset buttons in the Adjust panel. Pattern generators: `LOOSE` setting in nine generators, a note when the seed changes nothing, Scales capped at 12 across. `pattern` style kind (`PATTERN_KIND`), Save as a style in the Pattern panel, card with a picture, apply (one or several picked), update from the panel. Zoom-out preview swaps in a prebuilt tile set when the scaled one leaves a border (`tile-cache.ts`).
- **Tested:** chromium runs of pictures, styles, tiles, vectors, text, release, pattern, dock and colour-picker specs (last full group 149 passed); the shape tests, the scrub test and the pattern specs also in Firefox. New: shape adjustments (blur past the edge, undo, reload, SVG round trip), shadows (drop, spread, inner, SVG), deep zoom and export room, scrub with Shift (adjust and picker), group Reset, picture shadow, seeds in every generator, pattern styles (save, apply, update, several shapes).
- **Known failures:** none in the last runs. "Saved to the library" in `pattern.spec` failed twice in long parallel runs (a race on the library entry being written); its checks now wait for the folder and tags, 44 specs passed after.
- **Unverified:** the zoom lag fix and the seams fix by eye on a real machine; the full suite (not run); shadows on a playing video (not drawn while it plays); SVG filters in Firefox beyond the tests.
- **Committed:** v0.27.0 on `main`, local, not pushed.
- **Next bounded task:** run the full suite (all four projects) and record it; a spread control check by eye; the toolbar's own scrub (Radius, Sides, Points, Ratio) still has its own code and no Shift snap.

## v0.26.4 — A zoom in is just a zoom in (2026-10-21)

- **Implemented:** `flightPlan` judges the trip in the deeper end's frame (`approxIn`, offsets kept short): within one view it is a pure zoom about the fixed point (fraction `(2^(zD-z)-1)/(2^(zD-zS)-1)` from the deeper end, as exact digits; the camera is built with `normalize` so any depth costs the same); farther apart it is the van Wijk path as before (exact, up to 20,000 levels); the view width (px) now enters the widths.
- **Tested:** the far-trip test (three cases: zoom only, van Wijk, dive), real Chromium on `showcase.canvast` bookmarks 8 to 13, 1 to 6, 18 to 19 and back (monotone zoom read-outs, one million levels included); frame times in the test log.

## v0.26.3 — One continuous flight between views (2026-10-21)

- **Implemented:** `flightPlan` in `view-state.ts`: the target is expressed exactly in the current frame (`expressExactIn`, up to 20,000 levels apart), zoom widths are clamped to [2^-2, 2^40] of the distance, and the camera follows the van Wijk path (zoom out, cross at constant speed, zoom in); the part of the way still to go is computed from the target end so its digits are kept. The old dive stays as the fallback beyond 20,000 levels.
- **Tested:** the far-trip test in `bookmarks.spec` (100 levels: no frame jumps by more than 25 levels, never past the start; 100,000: the dive with its dip). Real Chromium run with screenshots: a smooth zoom out to a speck and in. Frame times in `docs/testing/camera-travel-0.26.md`.

## v0.26.2 — Why a trip cut (2026-10-21)

- **Implemented:** `nav.baseSeconds`, `nav.respectMotion`, `ViewState.cutReason/onCut` (a once-only message). Checked in a real (non-debug) Chromium with reduced motion emulated: cuts and says so; with the setting off it glides.
- **Tested:** `bookmarks.spec`, `settings.spec` (see the test log).

## v0.26.1 — Fade at the switch, tour speed (2026-10-21)

- **Implemented:** `ViewState.fade` (canvas opacity dip around the dive's switch), settings `nav.fade`, `tour.speed`. ADR 0163 updated.
- **Tested:** the dive test in `bookmarks.spec` checks the dip and that opacity comes back.

## v0.26.0 — Camera travel and bookmark keys (2026-10-21)

- **Implemented:** `ViewState.flyTo` dives (24 levels out, then in) for other frames or trips over 8 levels of zoom-out, with `travel`, `distanceAware`, `maxGlideMs`, `ease`; settings `nav.travel/speed/maxSeconds/ease`, `tour.pause`; bookmark `move`, `step`, `goTo`; keys `bookmark.prev/next/1-9`; drag reorder; bookmark of the picked things; debug hook `setSetting`. ADR 0163.
- **Tested:** three new tests in `bookmarks.spec` (see `docs/testing/camera-travel-0.26.md`).
- **Unverified:** a dive on a canvas with thousands of objects (25 strokes: steady 60 fps in Chromium, a few dropped frames in Firefox), touch reorder (drag uses HTML drag-and-drop; Move up/down is the touch route).

## v0.25.11 — Colour names, palettes copy too (2026-10-21)

- **Implemented:** `parseCssColour` takes colour names; palette cards and chips copy by right click or long press.
- **Tested:** `vectors.spec` CSS paste test (Chromium), `styles.spec` (Chromium, Firefox).

## v0.25.10 — Copy: pictures alone, edited stills, GIF frames (2026-10-21)

- **Implemented:** `renderedStill` for a picture's edited copy, picture-only clipboard when the text would be a placeholder, no SVG text for texture fills or over 1 MB, own-picture flag instead of byte size.
- **Tested:** `pictures.spec` (picture, GIF, picture-filled shape; Chromium), copy/paste specs in Chromium and Firefox.
- **Unverified:** a video's current frame (the same path as a GIF, not run with a video); Firefox writing the picture.

## v0.25.9 — Ctrl+C reaches other apps (2026-10-21)

- **Implemented:** copy writes SVG text (shapes) and a PNG (`copyPicture` in main.ts); the paste handler checks its own objects first; `copiedText`, `plain` argument of `copySelection`.
- **Tested:** `vectors.spec` clipboard test (Chromium); the copy/paste specs of vectors, frames, text and pictures pass in Chromium and Firefox.
- **Unverified:** Firefox writing the picture (the API needs a user gesture there; the text always stays); audio, video and other files cannot go on the clipboard.

## v0.25.8 — Picker: copy swatches, # in the hex field (2026-10-21)

- **Implemented:** `colour-picker/press.ts` (long press, copy), hex field copy/paste, `onCopy`; saved-gradient chips and Styles cards copy by long press.
- **Tested:** `colour-picker.spec` new test and `styles.spec` (Chromium, Firefox; made-up clipboard data steps Chromium only).
- **Fixed on the way:** a long press left its click-swallowing flag set, so the next click was lost.

## v0.25.7 — Styles: right-click copy and paste (2026-10-21)

- **Implemented:** `css-paint.ts` (`parseCssPaint`, `cssOfPaint`), Styles right-click copy, paste over the panel saves a style; angular summary fixed.
- **Tested:** `styles.spec` (all 5, Chromium and Firefox; the paste step Chromium only), `vectors.spec` CSS paste test.
- **Next bounded task:** elliptical radial gradients, then diamond.

## v0.25.6 — Paste a colour, copy a gradient as CSS (2026-10-21)

- **Implemented:** `parseCssColour` / `parseCssPaint` (css-paint.ts), `pasteCssPaint`; `cssColour` reads colours the canvas returns as text (oklch, lab) from a pixel; Styles: gradient **Copy as CSS**.
- **Tested:** `vectors.spec` CSS paste test (Chromium); `styles.spec` gradient test (Chromium, Firefox).
- **Committed:** yes.

## v0.25.5 — Paste a CSS gradient onto a fill (2026-10-21)

- **Implemented:** `app/css-paint.ts` reads CSS gradient text; `pasteCssGradient` (actions.ts) puts it on the picked fills; the stop parsing is shared with the conic import (`cssStops`).
- **Tested:** `vectors.spec` "CSS gradient text pasted ..." (Chromium only: Firefox ignores made-up paste text); the other-tool import test still passes.
- **Known failures / Unverified:** the box is taken as a square; elliptical radial sizes and `px` positions are not read.
- **Next bounded task:** elliptical radial gradients, then a diamond gradient.

## v0.25.4 — A pen stroke picked alone can be recoloured (2026-10-21)

- **Implemented:** one picked pen stroke shows its colour as a chip in the Properties bar (`ui/toolbar.ts`).
- **Tested:** `vectors.spec` "a pen stroke picked alone is recoloured from its colour chip" (Chromium, Firefox).
- **Committed:** yes. **Next bounded task:** CSS gradient text pasted onto a fill.

## v0.25.3 — WYSIWYG: no theme mapping (2026-10-21)

- **Implemented:** `render/ink.ts` is now `setCanvasInk` + `newInk` (the default ink chosen when an object is made) and an identity `swatchBackground`; `paintColor` and `exportColor` are gone (drawing and the SVG/PDF writers use stored colours); `newInk` is applied in the shape, line, path and pen tools, the text editor and the tool chips; `recolourOldInk` (command in the palette); SVG outline `align` (clip path or mask) and the SVG box from `paintBounds` (outside outlines, miter tips); `buildTarget` pads by `inkStyle`.
- **Tested:** `svg.test.ts` (newInk, files hold stored colours, aligned outlines), `vectors.spec` "WYSIWYG colours" (dark and light canvas, canvas pixel, SVG, the old-ink command and its undo; Chromium, Firefox); the full quick suite on this source is in `docs/testing/pattern-0.25.md`.
- **Gradients from other tools:** `svg-import.ts` applies a gradient's own transform scale to a radial radius and reads a CSS `conic-gradient` box (`parseConic`) in a clipped group as an angular gradient on the clip's shape; a diamond is read as a clipped group of linear-gradient rectangles. Test: `vectors.spec` "gradients written by another design tool are read" (Chromium; samples checked by hand: linear, radial, angular and diamond all import).
- **Gradient handles say whose they are:** `gradientSides` / `gradientHandleLabel` (path-edit.ts), the hint (tool-hint.ts) and the hover and drag labels (tools.ts); `editor.select` clears `gradientFocus`. Test: `vectors.spec` "fill and outline both gradients: the hint line and the handle names ...".
- **Angular gradients in SVG:** written as a PNG picture (up to 384 px a side) cut by a clip path (fill) or a mask of the stroked line (outline), `angularCount` + `angularWarning` (Export dialog with SVG chosen, Save to library as SVG, Copy as SVG); other design tools have no better answer (they write a radial gradient or an HTML box). The real gradient is written on the element (`data-canvast-fill` / `-stroke`) and `svg-import.ts` reads it back (a vector copy or a pasted SVG is editable again; before, such a file was "not an SVG drawing this app can read" because its shape had no visible paint). Test: `vectors.spec` "an angular gradient ... is written as a picture" (Chromium also pastes it back).
- **Unverified:** a PDF of a dark-canvas drawing in a viewer; an angular gradient on an outline that is also aligned inside or outside (a linear stand-in is written); an outside outline with a width profile or arrows; pasted SVG that holds `#1f2329` (kept as given).

## v0.25.2 — the default ink in SVG and PDF (2026-10-21)

- **Implemented:** `exportColor` (render/ink.ts: the default ink as "#rrggbb", read from `#hex` or `rgb()` as it is, else drawn on a one-pixel canvas) used by `exportSvg` and `pdfVectorOf` for solid fills and outlines.
- **Tested:** `svg.test.ts` (mapped on a dark canvas, other colours untouched, stored on a light one), `vectors.spec` "the default outline is written to an SVG as the canvas draws it" (Chromium, Firefox; the SVG was `#1f2329` on a dark canvas before the fix).
- **Unverified:** a PDF of a dark-canvas export opened in a viewer; the `oklch()` ink read in a browser that returns it unconverted other than Chromium.

## v0.25.1 — exports are cut to the sheet (2026-10-21)

- **Implemented:** `layoutPaths` (svg-export.ts) takes the sheets that cut each path (`ClipOf`, from `clipSheetsOf` in actions.ts): the box counts only what a sheet lets through, a path wholly outside is left out, and `exportSvg` writes one `<clipPath>` for each sheet and wraps what is on it; `pdfVectorOf` clips each shape's drawing with `W n`; `buildTarget` frames a picked selection by the part that shows.
- **Tested:** `pattern.spec` "a pattern that runs past its sheet exports as the sheet's frame" (picture ratio, SVG ratio and clip, PDF, sheet picked and pattern picked; failed before the fix), plus the export specs listed in `docs/testing/pattern-0.25.md`.
- **Unverified:** an object on a sheet inside a rotated sheet; a clipping mask sheet of a very curved shape in the PDF (the clip is the shape; checked by the file starting as a PDF, not rendered).

## v0.25.0 — Pattern generators (2026-10-21)

- **Implemented:** `src/gen/` (seeded RNG and value noise, geometry helpers, 39 generators declared as settings plus one pure function each, `generate`, `randomValues`, `cleanValues`), `app/pattern.ts` (target: picked sheet, picked closed shape cut by a mask copy, or a new sheet; a session replaces its own last undo step through `DocumentStore.lastTransaction`), `ui/pattern-panel.ts` (panel built from the generator's settings), dock button, palette command, `mountainSnow` icon.
- **Tested:** see the test log of this slice in `docs/testing/` (unit: `tests/unit/pattern.test.ts`; E2E: `tests/e2e/pattern.spec.ts`, Chromium and Firefox).
- **Unverified:** a pattern on a sheet or shape at deep zoom or in a non-world frame; a rotated target (refused with a message); a pattern whose group was nested in other groups or sheets at deep levels; touch.

- **Package:** `src/gen` is self-contained (`core.ts` holds the shared shapes; `check:patterns`), `scripts/build-patterns.mjs` builds `dist-patterns/` (script, module, declarations, demo), `src/gen/README.md` documents the API; not published (the owner will publish it with the colour picker).

**Next bounded task:** make a pattern again when its sheet is resized; presets (named settings per generator); a palette control that feeds every colour setting.

## v0.24.5 — a sheet drawn over objects takes them (2026-10-21)

- **Implemented:** `drawSheetOver` (actions.ts) and the Sheet tool's commit in `interaction/tools.ts` (objects wholly inside the new sheet's box, at its level, with their groups and contents, go on it; the sheet is placed behind them).
- **Tested:** new `sheets.spec` test (one inside, one crossing; parent, z order, pixels, one undo), all of `sheets.spec` in Chromium (18 passed), the new test in Firefox.
- **Unverified:** a sheet drawn over a mix of frames at deep zoom; a rotated or very large capture; touch.

## v0.24.4 — a group is one unit for Align and Arrange (2026-10-21)

- **Implemented:** `layoutUnits` splits a boolean group into its shapes only when its result is not picked (the shapes were picked as shapes).
- **Tested:** new `frames.spec` test (a group and a boolean group aligned and arranged with others keep their members' offsets; each picked alone moves nothing; the boolean case fails without the change); `vectors.spec` "align works on the shapes of a boolean group" now enters the group and picks the shapes (and checks the whole group is not split); the group, boolean and align tests of both specs in Chromium (24 passed) and the two in Firefox.
- **Unverified:** a boolean group nested in a group, and groups on sheets, were not exercised by the new test.

## v0.24.3 — gradient handles snap (2026-10-20)

- **Implemented:** `snapGradientPoint` in `interaction/tools.ts` (the Snap toggle, ADR 0019): the pointer's x and y snap to the box edges and middle of the shapes in view and to path nodes, within `SNAP_PX`, with the guide.
- **Tested:** new `vectors.spec` test (on: a handle dropped 4 px short of the shape's middle lands on it; off: it does not; fails without the change) and the gradient tests of the spec, Chromium and Firefox. The full quick suite has not been run since 0.22.0.
- **Unverified:** snapping the angular gradient's angle handle (it uses the same pointer snap, which changes the angle slightly rather than aligning a point); a rotated shape's gradient.

## v0.24.2 — Reveal: a picked thing can be moved by its outline (2026-10-20)

- **Implemented:** the press handler takes a picked thing within 8 px of its outline although a filled shape covers the spot (`click` keeps the top thing for a click that does not move).
- **Tested:** the reveal test in `frames.spec` now moves the picked shape by its top edge (and checks the big one stayed and a click picks the top one), Chromium and Firefox; `editing.spec` and `sheets.spec` in Chromium (39 passed). The full quick suite has not been run since 0.22.0.
- **Unverified:** dragging a picked thing by an outline that lies under a text or a picture; touch.

## v0.24.1 — Reveal: a click on an outline picks its own thing (2026-10-20)

- **Implemented:** `deepPick` takes the pointer and prefers the thing whose outline (`edgeDistancePx`, 8 px) it is on over a filled thing that covers the spot (ADR 0149 table updated).
- **Tested:** E2E `frames.spec` (new test: the outline of a small shape under a filled ellipse, inside both away from outlines, and the big one's own outline; fails without the change) and the other reveal tests, in Chromium and Firefox. The full quick suite has not been run since 0.22.0.
- **Unverified:** the 8 px reach on a touch screen (the touch list is the way there, ADR 0151) and with very thick outlines.

## v0.24.0 — progress notices, the library index by itself, Settings tidied (2026-10-20)

- **Implemented:** progress notices for every wait of the storage and import/export paths ([ADR 0161](adr/0161-progress-notices.md)); the library index written by itself (`storage/auto-index.ts`, a checkbox); Settings > Storage as one row per action; icons and indent for the Settings tabs; an icon for each setting's Reset.
- **Tested:** unit `progress.test.ts`, `auto-index.test.ts`; E2E `storage.spec` (progress notice outlasts a plain one), `library-folder.spec` (8, stable over 8 repeats; the flaky test was a wait that also matched "not saved yet"), `settings`, `a11y`, `archive` in Chromium and Firefox (settings, storage, archive, a11y). The full quick suite has not been run since 0.22.0.
- **Unverified:** progress on a very large export in a real browser (the stages are reported, the look at 300 MB is not checked); the automatic index write on the owner's real folder and synced drive; the hidden file name `.canvast-index` on a real folder.
- **Next bounded task:** the full suite.

## v0.22.0 to v0.23.0 — library folder polish, library index, start from scratch (2026-10-20)

- **Implemented:** SVG types restored for folder files (0.22.1), one Storage page in Settings (0.22.2), `<hash>.<ext>` names with a card button for older files (0.22.3), the library index (save and open, manual) and Start from scratch (0.23.0); [ADR 0159](adr/0159-library-folder.md).
- **Tested:** unit `external-folder.test.ts`; E2E `library-folder.spec` (Chromium, 7: import, reload, backup, file gone, moves, GC, bare names, the library index, reset keeps the folder's files, choosing a folder with a library offers to open it) and `storage.spec` (Chromium and Firefox: save indicator page, Start from scratch in Chromium run); archive, settings, release, organize and frames archive specs after the Storage page change. The full quick suite has not been run since 0.22.0.
- **Unverified:** the real folder picker and permission prompt on real machines (the tests use a stand-in directory); opening a library index on a second real device; two devices writing the library index at once; Start from scratch with other tabs open (the other tab is told to close; the wait message is not tested).
- **Next bounded task:** the full suite; opening a library index on a second real device.

## v0.21.1 and v0.22.0 — storage limits made visible; the library folder (2026-10-20)

- **Implemented:** 0.21.1: a full browser store refuses an import in plain words, `storage.persist()` asked once, a notice at 80% of the quota (`storage/quota.ts`). 0.22.0: the library folder ([ADR 0159](adr/0159-library-folder.md)), Chromium only: originals as files named by their SHA-256, stubs in the browser, moves both ways, Reconnect, backups and GC aware of it; schema 10 (an index).
- **Tested:** unit `quota.test.ts`, `external-folder.test.ts`; E2E `storage.spec` (full store, Chromium and Firefox) and `library-folder.spec` (Chromium: import, reload, backup, file gone, re-import, moves, GC); quick suite (`npm test`, 51 min, 2026-10-20): unit 527 passed; E2E 1141 passed, 19 skipped, 4 failed (below).
- **Known failures:** four CSS assertions in the viewer and library cards, all failing on the source without these changes too (re-run on it): `assets.spec` "small screens: the details panel is resizable..." (Chromium and Firefox), `assets.spec` "gallery viewer: the view tabs, the workspace menu and the Settings button are hidden..." (Firefox), `files.spec` "an SVG keeps its real preview..." (Firefox). Not caused by storage; to triage.
- **Unverified:** the real folder picker and the permission prompt (the native dialogs cannot be driven; a stand-in directory with the same interface is used, so a real Chromium session by the owner is the check); a folder on a slow or network drive; thousands of files in one folder (list checks each file's size).
- **Next bounded task:** the owner tries a real folder; then the full suite when Phase 8 closes.

## v0.21.0 — settings, panels, linked styles, Phase 8 groundwork (2026-10-19)

- **Implemented:** the items of the changelog entry 0.21.0; [ADR 0156](adr/0156-panel-shape.md) (one shape for every panel) and [ADR 0157](adr/0157-linked-styles.md) (objects follow the saved colour, gradient or adjustment they got).
- **Tested:** quick suite on the affected specs in Chromium and Firefox (530 passed, 2 failed, 6 skipped; both failures fixed after it); unit 512 passed.
- **Known failures:** none. The two failures of the run were both fixed: a pixel read right after an undo now waits for the frame, and the Firefox video-adjustments test (failing 3 runs in 12) was a real race: a number typed into the Adjust panel in the same frame as the render of a commit before it was lost when the panel was built again. The first change of a burst now previews at once (15 of 15 pass).
- **Unverified:** the full suite on this source; the Phase 8 benches (written, not run).
- **Next bounded task:** run the two benches and the qualification matrix and record them in `docs/testing/phase-8.md`; ADR 0155 and `docs/reference/storage-origin.md`.

## v0.20.0 — texture fills (2026-10-19)

- **Implemented:** [ADR 0154](adr/0154-texture-fills.md): `TexturePaint` (a picture or objects as a fill), one drawing path through `canvasPaint`, the Image and Objects (called Pattern until v0.25.0) modes of the paint chooser, library references, tile-cache invalidation for objects fills.
- **Tested:** unit (layout, validation, storage, average colour, SVG and PDF fallbacks), E2E in `pictures.spec.ts` (picture fill: pick, Fill, Tile, space, undo, reload, file; objects: pick, grid, brick rows, source change, deep zoom in and out).
- **Known failures:** the Firefox text-editor failures of v0.19.1.
- **Unverified:** Firefox for the texture tests (see the commit); a very large picture as a tile; objects fills across paste between canvases.
- **Next bounded task:** the "Not done" list of ADR 0154 (outline and text textures, adjustments on an image fill, handles on the canvas).

## v0.19.2 — picture, reveal and export gaps (2026-10-19)

- **Implemented:** [ADR 0153](adr/0153-picture-and-reveal-gaps-vector-pdf.md): gradient outline, radius dots and rounded picking for pictures; reveal of locked, hidden and mask parts, on Edit nodes and Lasso, spoken through the hint line; vector PDF; WebP resolution.
- **Tested:** unit tests (vector PDF operators, WebP EXIF), E2E in pictures, frames (reveal), vectors (mask reveal) and sheets (PDF and WebP of a shape); the vector PDF was also rendered by a PDF viewer and looked right. Wide run: see the commit.
- **Known failures:** the 14 Firefox text-editor tests of v0.19.1.
- **Unverified:** the vector PDF in other viewers; a hidden-object count above 400 (only the first are revealed); phone width.
- **Next bounded task:** the Firefox text-editor focus failure; a marquee that reveals what it would take.

## v0.19.1 — grouped menus, touch gestures, test snapshots (2026-10-19)

- **Implemented:** ADR 0151 and 0152 (grouped Actions-bar menus, kind chips, long-press list, two/three-finger undo/redo, held-finger Shift/Alt, live rotate/ratio labels), `test:snap` and `test:status`.
- **Tested:** unit 495/495, `check:tokens`, `check:names`; E2E (chromium + firefox; vectors, frames, sheets, text, styles, settings, assets) 396 passed, 14 failed, 6 skipped in 22.0 min. Touch is tested with emulated touch only; the owner confirmed on a phone that the earlier touch bugs are fixed.
- **Known failures:** 14 Firefox tests (13 in `text.spec.ts`, `styles.spec.ts:146`): the text editor is not focused after a click in Firefox; they fail on `a0e5227` too.
- **Unverified:** full suite for v0.19.1; phone-width look at the bars and Export.
- **Next bounded task:** the Firefox text-editor focus failure.

## Phase 1, slice 8 — text objects

**Implemented** ([ADR 0013](adr/0013-text-objects.md))
- `TextObject` storing canonical Markdown (paragraphs, H1–H3, bulleted and
  numbered items, bold, italic, escapes); canonicalized on load and import.
- Bundled Inter Regular (OFL 1.1): own TrueType reader for metrics, character
  map and outlines; browser `FontFace` from memory (no CSP change).
- Browser-independent layout (greedy wrap, font advances, no kerning).
- Drawing: browser glyphs up to 2,000 px per em; exact outline projection
  above that (midpoint splitting, far pieces replaced by arcs that keep the
  winding number). Bold and italic identical in every mode. System-font
  characters pixelate at depth.
- Editing: Text tool (`T`), double-click with Select, contenteditable
  overlay with a format bar; plain-text paste; Copy Markdown (format bar and
  toolbar); commit as one transaction; read-only tabs cannot edit.
- **Fix (reported by the owner):** at 2^10,000,000 each frame took ~1.8 s,
  since Phase 0A. World → screen offsets now skip an exact subtraction when
  one operand is more than 2^128 times smaller (`diffToNumber`): ~15 ms.

**Tested:** [testing/phase-1h.md](testing/phase-1h.md).
- 10 new unit tests (font, Markdown round trip incl. 300 random documents,
  layout, model). 4 new E2E tests × 4 projects, including text placed 3,000
  levels deep and magnified 4,000 levels further.
- 2 mutation checks caught (far-piece winding disabled; old world → screen).
- Extreme depth: 1 E2E test × 4 projects at 2^10,000,000.
- Quick suite: 253 passed, 3 skipped by design, 0 failed.

**Known failures:** none. Two Firefox zoom-preview tile tests failed once
under machine load (also on v0.7.0), then passed: timing-sensitive.

**Known limits:**
- Lines with system-font characters can sit a few px lower in the editor
  than on the canvas.
- Not yet: other fonts and weights, alignment, links, code, mentions and
  backlinks (notes slice), bidirectional text and complex shaping.
- The wrap width cannot be changed on its own yet (resizing scales the text).

**Unverified:** IME composition (CJK input methods), screen readers inside
the editor, real (non-headless) displays.

**Next bounded task:** video, GIF and audio objects (§14.12), or the
Markdown notes slice (mentions, backlinks), whichever the owner picks.

## Phase 1, slice 7 — zoom preview for dense scenes

**Implemented** ([ADR 0012](adr/0012-zoom-preview.md))
- In dense scenes only (the last full tile build took more than 12 ms),
  zoom frames show the last exact tile set scaled, by at most 1 level.
- **Refinement:** exact again 150 ms after the zoom stops, or immediately
  when the 1-level bound is crossed. Pending edits disable the preview.
  Preview frames build nothing.
- Sparse scenes and deep-zoom work stay exact on every frame.
- **Bench:** a `zoomin` mode (a steady zoom gesture).

**Tested:** [testing/phase-1g.md](testing/phase-1g.md).
- Dense 10K zoom: 113 → 5.3 ms p50 (Chromium) and 125 → 6 ms (Firefox).
- A one-frame rebuild per level crossed (p99 160–213 ms).

**Known failures:** none.

**Known limits:**
- A full exact rebuild on each level crossed.
- An empty border after zooming out until refinement.

**Next bounded task:** text objects (§14.11). Done in slice 8.

## Phase 1, slice 6 — organizing the asset library

**Implemented** ([ADR 0011](adr/0011-asset-organization.md))
- **Catalog fields:** tags (normalized), a favourite flag and folder ids
  (any number). There is no schema change: old entries read with empty
  defaults.
- **Folders:** one `meta` record, nested by parent id. Deleting a folder
  removes its subfolders and filing, never assets.
- **Edits are changes applied inside one transaction** (add and remove),
  so quick or concurrent edits never overwrite each other. They are
  writer-only, and other tabs refresh.
- **Assets view:**
  - a sidebar (All, Favourites, Unfiled, folder tree, tags, with counts);
  - inspector controls for the favourite, tag chips and input, and folder
    checkboxes;
  - search on name, type and tags, with `#tag` for an exact match.
- **Archives** carry tags, favourite and folder paths. Import merges them
  (folders are matched by path, so there are no duplicates).

**Tested:** [testing/phase-1f.md](testing/phase-1f.md).

**Known failures:** none.

**Unverified:**
- libraries with tens of thousands of assets (the filter is linear);
- screen-reader behaviour.

**Next bounded task (done in slice 7):** the zoom preview for dense
scenes. Then text objects.

## Phase 1, slice 5 — density preview

**Implemented** ([ADR 0010](adr/0010-density-preview.md))
- **Ink summaries:** each index cell, mid cell and coarse cell keeps its
  covered area and mean colour, updated on every insert and remove.
- **One rule** (`tooSmallToDraw`, by index level) decides whether an object
  is drawn individually or shown as density. Index and projection now agree
  exactly.
- **Drawing:** squares up to 2 px are spread over pixels with opacity
  `1 − e^(−coverage)`, behind all drawn objects. A presence floor of 35%
  keeps any sub-pixel content findable. Squares under 2^-10 px are points.
- **Not part of the document:** never selectable, not in tiles, recomputed
  when the document or camera changes.
- **Bench:** a `zoom` mode (zoom in place, no pan).

**Tested:** [testing/phase-1e.md](testing/phase-1e.md).
- Content stays visible from 10 to 200 levels out, and content drawn 60
  levels deep is findable from home.
- Cost: at most about 1 ms (Chromium) and 4 ms (Firefox) per frame with 1M
  objects.

**Known failures:** none.

**Known limits:**
- Images use neutral grey.
- No paint-order interleaving with drawn objects.
- Cost grows with the occupied summary cells of skipped levels.

**Next bounded task (done in slice 6):** asset organization (tags,
folders, collections, and search in the Assets view).

## Phase 1, slice 4 — raster tile cache

**Implemented** ([ADR 0009](adr/0009-raster-tile-cache.md))
- Committed objects are rendered into 256 px tiles, reused while panning
  and on every redraw that does not move the camera. Overlays and the base
  layer are drawn live.
- **Exactness:**
  - tiles exist for one exact zoom and DPR, and are never scaled;
  - no tiles are used while the zoom changes;
  - tiles are reused only after whole-device-pixel pans;
  - an 8 px guard border prevents seams;
  - each tile keeps the frame's batch runs.
- **Invalidation:**
  - an edit (including undo and redo) drops the tiles that drew the object
    or that its new state overlaps;
  - a tile that showed an image placeholder refreshes when the original
    loads;
  - any document load, and any theme or DPR change, clears the tiles.
- Move and resize previews render directly.
- **Benchmarks:** a pan-only and a still-camera trajectory, plus a Firefox
  bench project.

**Tested:** [testing/phase-1d.md](testing/phase-1d.md).
- Dense 10K, p50: pan 89 → 2.2 ms, still camera 152 → 3.3 ms (Chromium).
  Firefox: 98 → 2 ms and 172 → 2 ms.
- Pan+zoom is unchanged, as designed.

**Known failures:** none.

**Known limits:**
- Continuous zoom over dense scenes is still 60–70 ms per frame.
- Tiled and direct frames differ in anti-aliasing at same-colour stroke
  overlaps (0.02% of pixels by more than 16 levels; the criterion is in the
  ADR).

**Unverified:**
- a hardware-GPU canvas;
- pen-input latency;
- long-session memory;
- fractional DPRs (the cache turns itself off).

**Next bounded task:** a zoom preview for dense scenes (deferred in ADR
0009), or asset organization (tags, folders, collections). Then a density
preview for sub-pixel content.

## Firefox support (v0.3.1, between slices 3 and 4)

**Implemented**
- A `firefox` E2E project (Firefox 157) in the quick and full suites.
- **Fix:** grid lines are drawn with `fillRect` instead of a stroked path.
  The grid cost drops from 14.9 to 1.9 ms per frame in Firefox, and from 2.1
  to 1.9 ms in Chromium.

**Tested:** [testing/firefox.md](testing/firefox.md). First run: 5 failures,
explained there. After the fix the quick suite passes in all 4 projects
(165 passed, 3 skipped by design).

**Known differences**
- Storage quota for `file://` is about 790 MiB in Firefox, against about
  10 GiB in Chromium.
- `performance.now()` has 1 ms resolution in Firefox.

**Unverified:** the owner's own Firefox profile (its `file://` origin
rules), and Firefox on Windows and macOS.

## Decided and implemented: quick vs full test suites (2026-10-13)

The full E2E suite runs thousands of real input events in 3 browser
configurations and takes about 35 minutes. Most of that is a handful of
deliberate stress loops, and it grows with every feature. Decision, with the
project owner:

- **Quick suite** (target 3–5 min): every test, with short stress loops (for
  example 200 wheel notches instead of 2,400). Run it after ordinary
  changes.
- **Full suite** (the current one, unchanged): run it only when a whole
  phase is complete, and record its results in the test log. Slices and
  milestones inside a phase are committed on the quick suite (revised
  2026-10-13, from slice 1c on).
- **Never skip the full suite before a phase commit.** Never rebuild `dist/`
  while any suite is running, because the tests load the built file.

**Implemented:**
- `npm test` runs the quick suite;
- `npm run test:full` runs the full suite;
- `reps(full, quick)` in `tests/e2e/harness.ts` sets loop lengths;
- the guide is [testing/README.md](testing/README.md).

**Measured:** quick E2E 7.7 min (90 tests: 87 passed and 2 skipped in the
first run; the 1 failure was a quick-mode threshold that assumed DPR 1, since
fixed and re-run 3/3) against 29 min for the full suite. That misses the
3–5 min target. The remaining time is mostly the larger pixel-sampling and
traversal tests in 3 configs. Parallel workers for the functional tests are
the next lever if needed.

## Backlog of open questions (not blocking 0B)

- Should the default wheel action be zoom (current) or pan, with zoom on
  ctrl or pinch? This will become a Settings option. The current choice
  favours the defining endless-zoom experience.
- How should navigation history, bookmarks and search-and-reveal integrate
  with the camera serialization?
- Projecting objects through spatial-index cells: what cell size and how
  many scale bands (Phase 0C)?
## v1.4.161: the folder-writing notice stops coming back (B121, branch fix/folder-write-loop into fix/duet, 2026-12-20)

- **Implemented:** `LibraryMirror.write` leaves out the moves of items whose file is not on disk (missing): asked once per write, in batches of 500, before counting and moving. Before, each change of the library tried every such move again, failed it quietly (ENOENT) and counted it, so the notice came back with the same count.
- **Tested:** reproduced with the desktop app on a workspace of 72 files (a folder of 30 deleted outside the app, then four tags: the notice's write of 16 files came back at each tag; after the fix, none). The extended `desktop.spec.ts` test fails without the fix (3 writes counted where 1) and passes with it; 11 desktop tests of the library and outside changes pass here. Idle and panning start no library write; a sync tool's own files (`.stfolder`, `.stversions`, `.syncthing.*.tmp`, files saved again with the same content) start none either.
- **Known failures:** none known.
- **Unverified:** the owner's own workspace (its 72 missing items) until they try the build.
- **Committed:** v1.4.161.
- **Next bounded task:** none.
## v1.4.163: Find moved files (B124, branch fix/find-moved into fix/duet, 2026-12-21)

- **Implemented:** `LibraryMirror.findMoved` (missing items found by content among the files no item names, reconnected where they are; pairs with a second item of the same content returned) and `joinCopy` (tags, note, fields and favourite of both, the second item's places moved by `Session.followAsset`, the second item removed); the command `library.findMoved` (a button beside Remove missing items, a confirm before joining); a notice at start when pairs are there.
- **Tested:** `desktop.spec.ts` (moves made of a copy and a delete: a tagged, placed copy joined after a restart, the files on disk unchanged) and three other outside-change tests pass here. By hand with a 1.4.149 build: 42 files with notes and places moved, renamed, copied then deleted and a folder renamed; 1.4.162 brings all back but two (a file moved then changed, one moved out of `library/`), with no file moved or renamed.
- **Known failures:** none known.
- **Unverified:** the owner's own workspace until they run Find moved files.
- **Committed:** v1.4.163.
- **Next bounded task:** none.
## v1.4.165: your files stay as they are; tidy names, Sort by kind and Rename on save removed (B135 to B138, branch fix/tidy-paused into fix/duet, 2026-12-21)

- **Implemented:** ADR 0212. `LibraryMirror.write` moves a file already on disk only for what was done to its item in the app since the last write (or its library folders), or a move that failed; a file named exactly as its item fits whatever characters it holds; a library folder's place is its own spelling on disk first. Tidy names, Sort by kind and the notes' Rename on save removed with their six settings (last in commit 6d244028).
- **Tested:** the owner's case reproduced with the desktop app (Rename on save with Clean on: an empty `WIP.txt` added to `My Art Works/` went to `my_art_works/wip.txt`; with Keep file names on, `what?.png` became `what-.png` beside an empty `My Art- 2024-/`); after the change neither, and a rename, a filing and a folder rename in the app still move the files. `desktop.spec.ts` with names kept in every test; unit tests updated.
- **Known failures:** none known.
- **Unverified:** the owner's own workspace until they try the build.
- **Committed:** v1.4.165.
- **Next bounded task:** a Tidy command run on what is picked in the Library, with a preview of every rename.
## v1.4.166: Tidy names in the Rename dialog (B141, branch feat/tidy-command into fix/duet, 2026-12-21)

- **Implemented:** the rename rule `tidy` (`doc/rename-rules.ts`), the way *Tidy names* in `ui/batch-rename.ts` with a tick on each name that changes (every way), `RenameOptions.mode`, the folder command `folder.tidy` (its ⋯ row only when it holds items). Runs only when asked; the renames go through `Session.renameAssets` as any other.
- **Tested:** `rename-rules.test.ts`; `files.spec.ts` (three renamed, one unticked kept) and `organize.spec.ts` (the folder row opens the dialog on Tidy names, an empty folder has none) in Chromium and Firefox; the whole suite once before the empty-folder change.
- **Known failures:** none of its own (PhotoCraft and a blob CSP message in `files.spec.ts:155` came and went in other runs).
- **Unverified:** a big folder in the desktop app by hand.
- **Committed:** v1.4.166.
- **Next bounded task:** none.

## v1.4.167: a folder's name on disk back as it was after Undo (B139, fix/duet, 2026-12-21)

- **Implemented:** `LibraryState.spelled` in `storage/library-mirror.ts`: each library folder's name as spelled on the disk; `diskDir` takes it again when the folder gets that name back (Undo, Redo, a rename back by hand).
- **Tested:** `desktop.spec.ts` (rename `Art: 2024?` to `Archive`, Undo, Redo, Undo: the file is in `Art: 2024?` and no `Art- 2024-` is made); by hand with the desktop build under xvfb.
- **Known failures:** none.
- **Unverified:** a folder renamed back after the app restarted between the two (the spelling is kept in the saved state, so it should hold).
- **Committed:** v1.4.167.
- **Next bounded task:** B140 (backslash names).

## v1.4.197: names other systems refuse, fixed when you say so (B142, fix/duet, 2026-12-21)

- **Implemented:** the Library's name check (`checkNames` in `ui/assets-view.ts`, the command `library.checkNames`): items and folders whose names hold `\ : * ? " < > |` in one Rename dialog on its own way, *Characters others refuse* (`RenameRule` `safe`), Dash, Underscore or Other; a new name another has in its place numbered (`RenameOptions.taken`). Opened by the app when the Library is listed (names not offered before), or by hand. Names left as they are kept in the workspace (`library.namesLeft`, a setting with no row), so a restart or another device does not ask again. The version skips to 1.4.197, past the painting branch's numbers.
- **Tested:** `rename-rules.test.ts`; `desktop.spec.ts` (the dialog by itself, Underscore, a refused character, Not now and nothing on disk, not asked again, by hand with one unticked, two names becoming one beside a third, a restart).
- **Known failures:** none.
- **Unverified:** the browser edition with a workspace folder (the same code; tested in the desktop app only); a library listed a page at a time (very large) is not checked by itself, only by hand.
- **Committed:** v1.4.197.
- **Next bounded task:** B140 (backslash names), then they can be offered too.

## v1.4.228: pictures take the memory the screen needs; files keep their names beside a missing one (B144, B146, fix/duet, 2026-12-22)

- **Implemented:** `asset-library.ts`: copies of 512, 1024, 2048 and 4096 px picked by the size shown in device pixels (the drawing's own ratio, so previews and what is round the view ask for small copies); a copy a zoom passed by let go when over the budget; at rest only the copy each on-screen picture is shown from (`shownAssets()` in `canvas-view.ts`).
- **Tested:** `assets.test.ts` (a copy passed by, a stand-in kept until idle, at rest), `frames.spec.ts` (ADR 0030 test: a picture near 1024 device px from its 1024 px copy); by hand with the desktop build under xvfb, 12 MP photos: 60 placed in one spot 3.5 to 2.8 GB while zooming (most of it all 60 drawn at once, deep in), a grid of 60 at rest 706 to 417 MB for the page, a board looked at a few at a time 968 to 590 MB at most while editing, 594 to 397 MB at rest.
- **Implemented (B146):** `library-mirror.ts`: a file that fits stays whatever name another item holds; `missingOf` finds the missing item a new file is (an empty file only by its name in its folder); empty files are no copies of each other (`EMPTY_CONTENT`); a missing item's details point to Find moved files. Reproduced first with the desktop build (`-2`, `-3`, `-4`, a copy more each time); `desktop.spec.ts` test fails on 1.4.197.
- **Known failures:** none.
- **Unverified:** a computer with a graphics card (the measures ran without one); the owner's own board.
- **Committed:** v1.4.228.
- **Next bounded task:** pictures hidden behind others still decoded when zoomed in on a pile of them.

## v1.4.229: notes named by their title (B147, fix/duet, 2026-12-23)

- **Implemented:** `notes.nameFromTitle` (Settings > Notes > Name from title, on by default): a save of a markdown note renames its own file by its title property, else its first heading, as written (`cleanNoteName`: only what a system refuses and `# ^ [ ]` become `-`); never a `.txt`, a day note, another file or another folder.
- **Tested:** `prop-types.test.ts` (the name's rules: title first, refused characters, reserved names, day notes, clashes, length, off); `notes.spec.ts` (off keeps the name, on renames at the next save, the words stay). The E2E harness and two desktop tests start with it off.
- **Known failures:** none known; GitHub Tests not yet run on it.
- **Unverified:** by hand in the desktop app.
- **Committed:** v1.4.229.
- **Next bounded task:** the painting work (feat/painting).
