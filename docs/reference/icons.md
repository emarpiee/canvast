# Icon registry (checked 2026-10-17)

One icon per function: two buttons that do different things never share an icon, and the icon says what the button does. Several buttons of the same function (every "close", every "delete") share one. The common verbs have one common icon each, checked by `tests/e2e/icon-audit.spec.ts` (it reads the source: by the first word of a button's name, Save → `save`, Import → `arrow-down-to-line`, Download → `download`, Upload → `upload`, Delete → `trash-2`, Remove → `x`, Update → `refresh-cw`, Play → `play`; and `save`, `arrow-down-to-line` and `refresh-cw` belong to those alone). A new button of one of these verbs takes its icon; a different verb takes a different one. Add a row here when you add an icon. Collected from the running app (canvas, panels, menus, Assets view and viewer); icons used only in states not opened then (media player, text editor, settings) are in `src/ui/icons.ts`.

| Icon (lucide) | Function(s) |
| --- | --- |
| `heading-4`, `heading-5`, `heading-6` | Headings 4 to 6 of a text being typed (the format bar's paragraph menu) |
| `list-minus` | No list: a text's list lines back to plain lines (the format bar's list menu) |
| `book-image` | The Panel tool, a comic page and its panels: the tool, its options' section, the Actions bar's Comic page menu |
| `rows-2`, `columns-2` | Cut a comic panel in two: across, or down (the Sheets menu of the Actions bar) |
| `ghost`, `mouse-pointer-2-off`, `monitor-up` | A Pins window: its opacity, let clicks through, float over other apps |
| `history` | Activity: what you and AI agents did (its button at the top right) |
| `save` | Save: Save as a style, Save to library (the export dialog, the Actions bar, the context menu), Save from the text, Save the adjustments (nothing else carries it) |
| `arrow-down-to-line` | Import: every import button and menu row, the Import tool of the rail, Import styles (nothing else carries it) |
| `refresh-cw` | Update: Update from the picked picture, from the Pattern panel, to the current view, the bookmark pictures, the initial state, a saved search to the look shown now (nothing else carries it) |
| `square-arrow-out-up-right` | The Scale tool |
| `expand` | Scale contents with the sheet (the sheet's size field) |
| `scaling` | Stretch to the sheet (an object on a sheet takes its width and height) |
| `chart-spline` | Simplify the picked paths: fewer nodes, the same shape (Actions bar) |
| `pencil-ruler` | Turn the picked pen strokes into editable paths (Actions bar) |
| `proportions` | Ratios: the tab of custom ratios in the Styles panel |
| `file-cog` | Export presets: their tab in the Styles panel |
| `file-signature` | Name formats of exported files: their tab in the Styles panel, the name format button of the Export dialog |
| `repeat-2` | Export again: as last time, with no dialog (Actions bar, Export menu) |
| `ruler-dimension-line` | Change the ratio of a custom ratio, typed (Styles panel, its ⋯ menu) |
| `sticky-note` | Note tool (a new note file, its card placed where clicked) |
| `stamp` | Outline stroke: make the line a shape (Actions bar) |
| `feather` | Taper: make the line a shape thin at both ends (Actions bar) |
| `venetian-mask` | Clipping mask: the top shape cuts what else is picked (Actions bar) |
| `circle-dashed` | Mask by opacity (Actions bar) |
| `contrast` | Mask by brightness (Actions bar) |
| `scan-eye` | Pick the mask of the picked things (Actions bar) |
| `circle-slash` | Invert the mask (Actions bar) |
| `circle-minus` | Release the mask (Actions bar) |
| `sun` | Paint the mask in white: the Pen shows (Actions bar) |
| `moon` | Paint the mask in black: the Pen hides (Actions bar) |
| `slice` | Divide the picked shapes into the regions they overlap in (Actions bar) |
| `puzzle` | Shape builder (Actions bar) |
| `paintRoller` | Fill every gap the picked shapes close in (Actions bar, Path tools) |
| `mousePointerClick` | Fill a gap: click the gaps to fill one by one (Actions bar, Path tools) |
| `network` | Vector network: join the picked paths (Actions bar) |
| `unplug` | Release the network (Actions bar) |
| `route` | Set the picked text along the picked path (Actions bar) |
| `route-off` | Take a text off its path or shape (Actions bar) |
| `square-dashed-text` | Flow the picked text inside the picked closed shape (Actions bar) |
| `case-sensitive` | Font options of a text (kerning, features, axes) |
| `link-2` | Link of the selected text (text editor bar) |
| `rows-3` | Paragraph and box options of a text (paragraph space, first line, case, most lines, height) |
| `underline` | Underline the selected text (text editor bar) |
| `strikethrough` | Strike through the selected text (text editor bar) |
| `baseline` | Colour of the selected text (text editor bar) |
| `a-arrow-up` | Make the selected text bigger (text editor bar) |
| `a-arrow-down` | Make the selected text smaller (text editor bar) |
| `a-large-small` | The Text styles tab of the Styles panel |
| `captions` | Item names: always shown |
| `scan-text` | Item names: shown for the picked items |
| `captions-off` | Item names: hidden |
| `align-left` | Align text left |
| `align-center` | Align text in the centre |
| `align-right` | Align text right |
| `align-justify` | Justify text |
| `move-horizontal` | Text width follows its words (auto width) |
| `wrap-text` | Text wraps at a set width (fixed width) |
| `align-horizontal-distribute-center` | Horizontally |
| `align-horizontal-justify-center` | Centre |
| `align-horizontal-justify-end` | Right |
| `align-horizontal-justify-start` | Left |
| `align-vertical-distribute-center` | Vertically |
| `align-vertical-justify-center` | Middle |
| `align-vertical-justify-end` | Bottom |
| `align-vertical-justify-start` | Top |
| `arrow-down-a-z` | Sort the layers by name; By name, A to Z (also the library sidebar's sort button) |
| `arrow-down-z-a` | By name, Z to A (also the library sidebar's sort button) |
| `arrow-up-down` | Sorted: Newest. Reverse the order |
| `bell` | Show a sample notice (developer tools) |
| `blocks` | Arrange and align |
| `swatchBook` | Styles panel |
| `wandSparkles` | Settings > Appearance: Adaptive theme colour (the hue follows the canvas background) |
| `galleryThumbnails` | Bookmarks panel: Update the pictures of the bookmarks |
| `slidersHorizontal` | Styles panel: Adjustments tab |
| `blend` | Styles panel: Gradients tab |
| `droplet` | Styles panel: Colours tab |
| `palette` | Styles panel: Palettes tab |
| `fileUp` | Styles panel: Import .ggr or .gpl files |
| `droplets` | Styles panel: Change colour (menu item) |
| `rainbow` | Styles panel: New palette from a colour (harmony) |
| `pipette` | Colour picker: pick a colour from the screen (the picker module draws its own copy, `src/colour-picker/picker.ts`) |
| `listChecks` | Under your finger menu (long press): Add to the pick |
| `pathMenu` | Actions bar: Path tools (simplify, outline stroke, taper, network, divide, shape builder, text to path) |
| `boolMenu` | Actions bar: Shapes (the boolean operations and their group) |
| `maskMenu` | Actions bar: Masks (make, pick, invert, release) |
| `paintNone` | Paint chooser: No fill or outline |
| `paintSolid` | Paint chooser: a colour |
| `paintLinear` | Paint chooser: a linear gradient |
| `paintRadial` | Paint chooser: a radial gradient |
| `paintAngular` | Paint chooser: an angular gradient |
| `paintImage` | Paint chooser: a picture as the fill (Image) |
| `paintObjects` | Paint chooser: objects repeated over the shape (Objects) |
| `markdown` | Copy Markdown (the text format bar, the Export menu) |
| `selectAll` | Context menu: Select everything |
| `paste` | Context menu: Paste |
| `exportMenu` | Actions bar: Export and copy out (Export…, Save to library, Copy Markdown) |
| `sheetMenu` | Actions bar: Sheets (put on a sheet, release, fit to contents) |
| `arrangeMenu` | Actions bar: Arrange in a grid (opens the menu of orders and spaces) |
| `alignMenu` | Actions bar: Align and distribute (opens the menu of the eight) |
| `paintBucket` | Navigation bar: Canvas background colour (hold to go back to the default) |
| `bookmark` | Bookmarks panel |
| `bookmark-plus` | Add bookmark |
| `bookmark-check` | Bookmark the picked things |
| `box-select` | Axis-aligned selection box |
| `bring-to-front` | Bring to front |
| `calendar-days` | By date added, newest first (also the library sidebar's sort button) |
| `calendar-arrow-up` | Oldest first (the library sidebar's sort button) |
| `camera` | Screenshot (left tool rail, above Search) |
| `arrow-left` | Navigate back (the Library's viewer and a file's panel on a canvas) |
| `arrow-right` | Navigate forward (the same places) |
| `sun-moon` | Background of see-through pictures (library viewer, bottom right) |
| `eclipse` | See it in greyscale, for now (library viewer, bottom right) |
| `chevrons-down` | Hide the controls (library viewer) |
| `chevrons-up` | Show the controls (library viewer) |
| `rotate-cw-square` | Apply rotation (Actions bar, beside Reset rotation, `rotate-ccw`) |
| `check` | Canvas 1empty; Done in the Pattern panel (as every other Done) |
| `chevron-down` | Folders; Smart folders; Tags; Canvas tags; Place on another canvas or a new one; Hide the controls |
| `chevron-left` | Previous |
| `chevron-right` | Next |
| `chevrons-down-up` | Collapse all groups |
| `chevrons-up-down` | In stacking order |
| `circle` | Ellipse shape |
| `circle-help` | How to combine search words |
| `copy` | Duplicate |
| `download` | Download original (library details and selection bar); Save the lines as SVG (3D view) |
| `ellipsis` | More actions for board Board 1; More actions for canvas Canvas 1 |
| `eraser` | Object eraser |
| `external-link` | Open in a new tab |
| `whole-word` | Change a font's sample text (library viewer) |
| `arrow-up-right` | Go to link (notes editor) |
| `eye` | Show all hidden; Unhide folder (Library, hidden mode) |
| `eye-closed` | Hide from the library (an item, or a folder with everything in it: Hide folder); the Hidden list of the library |
| `aperture` | An adjustment shape: it adjusts what is under it (its row in Layers; the Adjust panel's switch) |
| `cloud-fog` | Conceal folder: its items are listed only in it (Library folder's menu); a concealed folder's mark on its row |
| `haze` | Reveal folder: a concealed folder's items are listed everywhere again (Library folder's menu) |
| `eye-off` | Hide the selection; Hide selection |
| `view` | Show the password (a password field) |
| `eye-dashed` | Hide the password again (a password field) |
| `grip-vertical` | Move a field of a library item's note (drag, or the Up and Down arrows) |
| `arrow-left-right` | Switch workspace (desktop app: the navigator's menu, Settings > Storage) |
| `folder-clock` | A recent workspace in the workspace switcher |
| `folder-open` | Open a folder as the workspace (workspace switcher, lock screen) |
| `folder-search` | Show in file manager: a library item's file in the system's file manager (desktop app) |
| `folder-root` | New workspace (workspace switcher, lock screen) |
| `list-x` | Take a workspace whose folder is gone off the recent list |
| `file-archive` | Export all files as ZIP; Export the files of canvas Canvas 1 as a ZIP; Export folder… (Library folder menu) |
| `file-output` | Export canvas Canvas 1; Export as archive |
| `file-type` | By type |
| `file-text` | Library: Copy file name |
| `file-code` | Copy the selection as SVG (canvas menu) |
| `focus` | Fit the selection in view |
| `folder-plus` | New folder |
| `folder-input` | Library bar, Import menu: a folder (every file in it, put in library folders of the same names) |
| `folder-x` | Unfiled1 |
| `frame` | Fit everything in view |
| `grid-3x3` | Canvas pattern: Grid |
| `group` | Group |
| `hand` | Hand (pan) |
| `hard-drive-download` | Export a backup (.canvast) |
| `hexagon` | Polygon shape |
| `highlighter` | Highlighter |
| `penMarker` | Marker |
| `penBrush` | Brush |
| `brush` (`painting`) | Painting view, its tab and its Settings tab |
| `penCrayon` | Crayon |
| `penWatercolour` | Watercolour |
| `penDashed` | Dashed pen |
| `penTaper` | Saved pens |
| `penWobble` | Hand-drawn |
| `house` | Return to origin |
| `image-down` | Extract frame (media player); Extract this page (PDF view) |
| `image-plus` | Fill in the missing bookmark pictures; New palette from the picked picture |
| `images` | Assets view; All assets1 |
| `infinity` | Canvas view |
| `info` | Information shown (one icon for every level; a number 0 to 3 in the corner says how much); a file's details: the Library's details panel and its button, a file's Properties on a canvas |
| `lasso` | Lasso |
| `layers` | Layers panel |
| `layout-grid` | Thumbnails |
| `layout-list` | List |
| `leaf` | Zen mode |
| `library` | View in the library (selection bar) |
| `locate` | Show 1 instance(s) on Board 1 › Canvas 1 |
| `lock` | Lock thickness |
| `lock-keyhole` | Lock: the selection (it is drawn, but cannot be picked); the hidden items (hidden mode chip) |
| `lock-keyhole-open` | Unlock all |
| `magnet` | Snap to other objects |
| `map-pin` | Place on Board 1 › Canvas 1 |
| `maximize` | Full screen |
| `merge` | Flatten a boolean group into one path (Actions bar) |
| `split` | Release the shapes of a boolean group (Actions bar) |
| `columns-2` | Split the notes open side by side (the Notes view's tabs) |
| `rows-2` | Split the notes open one above the other (the Notes view's tabs) |
| `minus` | Zoom out |
| `mouse-pointer-2` | Select |
| `mouse-pointer-ban` | Ignore the object that fills the view |
| `move-diagonal` | Thumbnail size |
| `panel-right` | (no longer used for the details panel: that is `info`, as notes apps show it) |
| `pen-line` | Ink pen |
| `pen-tool` | Fine pen |
| `vector-polygon` | Make editable vector shapes from an SVG picture |
| `scan` | Sheet tool |
| `square-dashed` | Put the picked objects on a sheet |
| `square-dashed-x` | Release the sheet (keep what is inside) |
| `scissors-line-dashed` | Clip content of a sheet (Layers) |
| `crop` | Crop the picture |
| `fullscreen` | Show the whole picture (remove the crop) |
| `flip-horizontal-2` | Flip the picture horizontally |
| `flip-vertical-2` | Flip the picture vertically |
| `refresh-ccw-dot` | Reset flip (the picture the right way round) |
| `sliders-vertical` | Adjust the picture (the Properties bar), and the Adjust panel button of the panels bar: both open the Adjust panel |
| `shrink` | Fit the sheet to what is on it |
| `rotate-cw` | Reload the library: read it again and draw every card anew (end of the Library's status bar) |
| `layout-template` | Auto layout on or off (Sheets menu, the sheet's badge in Layers) |
| `gallery-horizontal` | Auto layout flow: row (Properties bar) |
| `layout-dashboard` | Auto layout flow: masonry (Properties bar) |
| `rows-4` | Auto layout flow: justified rows (Properties bar) |
| `columns-3-cog` | A grid's columns and rows (Properties bar) |
| `layout-panel-left` | Layout styles: saved auto layouts (Properties bar menu, the Styles panel) |
| `panel-top` | A note's properties shown at the top of the note (the switch on the details' Properties card) |
| `gallery-vertical` | Auto layout flow: column |
| `grid-3x2` | Auto layout flow: wrap |
| `table-2` | Auto layout flow: grid |
| `fold-horizontal` | Auto layout: hug the width |
| `fold-vertical` | Auto layout: hug the height |
| `layout-freeform` | Keep a thing out of its sheet's auto layout |
| `link` | Attach the picked objects to another object |
| `unlink` | Detach the picked objects |
| `fileMissing` | Library sidebar: Missing, the items whose file is gone |
| `arrow-up` | Move a board or canvas up in its list; Move a bookmark up |
| `arrow-down` | Move a board or canvas down in its list; Move a bookmark down |
| `scissors` | Eraser: cut parts out of strokes |
| `copy-check` | Similar pictures (the library) |
| `corner-up-left` | Previous view (camera history) |
| `corner-up-right` | Next view (camera history) |
| `dice-5` | Every randomizer: Random empty view (bottom-right controls), Randomize in the Pattern panel, the gradient editor, the options of a pattern or picture fill (the picker module draws its own copy of it) |
| `shuffle` | New seed: another arrangement with the same settings (Pattern panel; Vary each copy of a texture fill) |
| `sparkles` | Generate the pattern (Pattern panel) |
| `mountain-snow` | Pattern panel (dock button) |
| `snowflake` | Pattern panel: keep this setting when randomizing (freeze) |
| `arrow-right-left` | Turn the sheet on its side (sheet bar) |
| `image-up` | Export… (Actions bar, command palette) |
| `separator-vertical`, `separator-horizontal` | Mirror painting: the Horizontal and Vertical Mirror Tools on the painting's bar |
| `gallery-horizontal-end` | The painting's Snapshot panel: copies of the whole painting |
| `app-window` | Show Canvas Only: the painting alone, its bars and panels hidden (the painting's View menu) |
| `wallpaper` | Wrap Around Mode: the painting repeated round itself (the painting's bar, View menu) |
| `undo-dot` | Switch to snapshot: the painting made as a kept copy was (Snapshot panel) |
| `clipboard-list` | Copy the adjustments of a picture |
| `clipboard-paste` | Paste adjustments |
| `clipboard` | Copy a picture to the clipboard as it looks |
| `copy-plus` | Make a new picture of it as it looks |
| `paintbrush` | PhotoCraft: Edit in PhotoCraft (Actions bar, a library item), New PhotoCraft document, its Settings tab (ArtCraft > PhotoCraft) |
| `list-restart` | Reset the adjustments of a picture |
| `map-pinned` | Actions bar: Initial state (set, update, reset) |
| `map-pin-plus` | Set initial state |
| `map-pin-house` | Reset to initial state |
| `pencil` | Pen |
| `pencil-line` | Pencil |
| `pentagon` | Shape tool |
| `book-copy` | Put each on its own sheet |
| `message-circle` | Speech balloon tool, its panel (also for a text in a shape, and the Styles tab of saved balloons) |
| `play` | Play (every media bar), Play the bookmarks as a tour, Slideshow |
| `plus` | Zoom in |
| `presentation` | Start the slideshow |
| `rectangle-horizontal` | Rectangle shape |
| `redo-2` | Redo |
| `replace` | Convert text to path (the selection bar); Convert a balloon to path (its Body options) |
| `navigation-2` | A speech balloon's Tail: its chip and section in the Properties bar |
| `git-commit-horizontal` | A balloon connector: its chip and section in the Properties bar; Connect balloons |
| `message-circle-plus` | Add tail (a balloon's Tail options) |
| `message-circle-x` | Remove tail (a balloon's Tail options) |
| `maximize-2` | Fit text to shape (Text in shape options) |
| `ruler` | By size, largest first |
| `scaling` | Pen size follows zoom |
| `search` | Search the canvas |
| `search-check` | A saved search in the library's sidebar |
| `files` | Copy file: an item's real file on the clipboard |
| `fileCopies` | Details: the other items with the same file (copies elsewhere in the library) |
| `trash` | The Trash in the library's sidebar: the workspace's `.trash` folder |
| `archive-restore` | Restore a file from the Trash |
| `letter-text` | A property's type: Text |
| `list` | A property's type: List |
| `binary` | A property's type: Number |
| `square-check` | A property's type: Checkbox |
| `calendar` | A property's type: Date |
| `calendar-clock` | A property's type: Date & time |
| `send-to-back` | Send to back |
| `settings` | Settings |
| `shapes` | Erase whole groups |
| `slash` | Line shape |
| `line-style` | Outline options (width, position, corners, ends, dashes) |
| `sparkle` | Star shape |
| `spline-pointer` | Path tool (curves) |
| `square-arrow-out-up-left` | Take the shapes out of the boolean group |
| `square-plus` | Add the shapes to the boolean group |
| `square-round-corner` | Lock corner radius (resizing keeps the radius) |
| `squares-exclude` | Exclude overlap |
| `squares-intersect` | Intersect |
| `squares-subtract` | Subtract |
| `squares-unite` | Union |
| `star` | Favourites0; Add to favourites |
| `tag` | Tags panel; Tag the selection |
| `tag-plus` | New tag: a brush tag of your own (painting Brushes panel) |
| `tag-x` | Delete tag: a brush tag, its brushes kept (painting Brushes panel) |
| `text-cursor-input` | Rename the selected layer (double-click its name t; Rename canvas Canvas 1 |
| `trash-2` | Delete selection; Delete canvas Canvas 1; Delete from library |
| `type` | Text |
| `undo-2` | Undo |
| `vector-square` | A path or shape in the Layers list |
| `waves` | Stabilizer |
| `waypoints` | Edit nodes tool |
| `x` | Hide the Layers panel; Hide the Tags panel; Hide the Bookmarks panel; Close details; Close slide view; Remove a field of a library item |
| `between-horizontal-end` | Add a field (a name and a value) to a library item |
| `square-pen` | Settings tab: Drawing and selection |
| `compass` | Settings tab: Navigation |
| `keyboard` | Settings tab: Shortcuts |
| `circle-play` | Settings tab: Media and playback |
| `monitor` | Settings tab: Appearance |
| `panels-top-left` | Settings tab: Panels |
| `gauge` | Settings tab: Performance |
| `hard-drive` | Settings tab: Storage |
| `shield` | Settings tab: Privacy |
| `badge-info` | Settings tab: About and diagnostics |
| `code` | Settings tab: Develop |
| `undo-dot` | Reset a setting to its default (every row of Settings) |
| (own inline icon in `src/colour-picker/picker.ts`, not lucide) | Pick a colour from the screen (the colour picker's eyedropper) |
| `funnel-x` | Reset every filter of the library (Show, Sort, direction, the sidebar's list) |
| `arrow-up-to-line` | Back to the top of the library (a button over the bottom of the grid and the list) |
| `minus` (also Zoom out) | Minimize the window (desktop app, window frame off): the common window icon, the owner's choice over a unique one |
| `square` | Maximize or restore the window (desktop app, window frame off): the common window icon, the owner's choice |
| `log-out` | Exit hidden mode (hidden mode chip, status bar) |
| `pin` | Pin: a folder to the top of the library sidebar; hidden mode, so it stays on when leaving the library (filled when pinned); Pins (its button and its commands) |
| `folder-up` | The mark of a pinned folder in the library sidebar |
| `pin-off` | Unpin a folder (library sidebar) |
| `file-image` | Custom thumbnail of a library item (details panel, bulk bar) |
| `notebook-pen` | New note: a markdown note in the open library folder, opened in the notes editor (the library's Import menu) |
| `library-big` | Settings tab Library (the library viewer) |
| `notebook-text` | Settings tab Notes (the notes editor) |
| `folder-down` | Settings tab Saving to the library (frames, edited pictures, exports, patterns, shapes) |
| `square-check-big` | Select several: from then on a tap or a click adds or removes items (a card's menu in the library; the way to pick several on a touch screen) |
| `file-pen-line` | Edit note: the note selected on a canvas, opened in the note panel (Actions bar) |
| `file-input` | Make note files: texts on a card become notes in the library (Actions bar) |
| `ruler-dimension-line` | Size menu (Actions bar) |
| `stretch-horizontal` | The same width as another of the selected |
| `stretch-vertical` | The same height as another of the selected |
| `image-upscale` | Reset size: pictures and note cards back to the size they are placed at (Actions bar) |
| `list-tree` | Show as a tree (the tree chooser, the sidebar's tags) |
| `wrap-text` | Show in a row (the tree chooser, the sidebar's tags) |
| `folder-open` | A folder whose subfolders are showing (library folder tree, tree chooser) |
| `folder-tree` | Organize: move to a folder and add tags, from one list (library) |
| `book-open` | Open a file in the panel on a canvas (a PDF, the Actions bar) |
| `lightbulb` | Lighting of a 3D model: its classic setups |
| `drafting-compass` | Line styles of a 3D view (its menu, its rows, the 3D line styles in the Styles panel) |
| `rotate-3d` | Place a turnaround of a 3D model on the canvas |
| `file-up` | A PDF's previous page |
| `file-down` | A PDF's next page |
| `unfold-horizontal` | A PDF fitted to the width |
| `locate-fixed` | A 3D view's camera back at its first view |
| `table-of-contents` | A file view's bookmarks and contents |
| `picture-in-picture-2` | Show what is in view on the card on the canvas |
| `grid-2x2-plus` | Place a PDF's pages on the canvas |
| `sliders` | Show or hide a 3D view's settings |
| `signature` | Place a 3D view's line art on the canvas as paths |
| `square-split-horizontal` | Split a path into its separate pieces |
| `arrow-down-wide-narrow` | Library sidebar sort: the most first (file types) |
| `arrow-down-1-0` | Library sidebar sort: in your order (saved searches) |
| `radio-tower` | Settings tab: Sharing (this workspace on the local network) |
| `cast` | Switch workspace: Connect to a shared workspace (another computer's, on the local network) |
| `text-search` | Find (Actions bar): the command palette, to find any option or action by name |
| `bot` | AI agents: the Settings page of the link to AI agents (an MCP client) |
| `file-video-camera` | A video in a note (Insert > Video) |
| `file-music` | Sound in a note (Insert > Audio) |
| `workflow` | A diagram in a note (Insert > Diagram, a Mermaid block) |
| `refresh-cw` | Replace… a link's or an embed's file in a note (its tools, its right-click menu, the selection bar) |
| `between-horizontal-start` | Add a card at the top of a kanban column (under the column) |
| `between-horizontal-end` | Add a card at the end of a kanban column (under the column) |
| `scan-search` | Trace: shapes, lines or an outline from a picture (Actions bar) |
| `line-squiggle` | The contour lines of a picture (Actions bar, Trace) |
| `lasso-select` | The outline of a picture's subject (Actions bar, Trace) |
| `torus` | A mesh in the colours under a shape (Actions bar, Path tools) |
| `tangent` | The Reshape tool |
| `move-3d` | Push shapes (the Reshape tool) |
| `brush` | Smudge colours (the Reshape tool) |
| `cage` (own) | A cage of points round part of a picture (the painting Transform tool's Cage mode) |
| `bezierMesh` (own) | A patch with curved sides, its corner points and a handle (the painting Transform tool's Mesh mode) |
| `warpGrid` (own) | The warp grid (the Reshape tool) |
| `move-diagonal-2` | Perspective (the Reshape tool; Actions bar, Path tools) |
| `bendUp`, `bendDown` (own) | Bend the selected up or down (Actions bar, Path tools) |
| `iteration-cw`, `iteration-ccw` | Turn the view right or left (the view controls) |
| `flip-horizontal` | Mirror the view (the view controls) |
| `scan-line` | Straighten the view (the view controls) |
| `spray-can` | An own brush (Styles, the Pen) |
| `squircle-dashed` | Offset a path (Actions bar, Path tools) |
| `loader-pinwheel` | Draw with symmetry (the Pen, Shape and Path) |
| `move-diagonal-2` | Onto a wall, a floor or a ceiling (Actions bar, Path tools) |
| `newspaper` | Print looks (Actions bar, Path tools) |
| `printer` | Export for print (Actions bar, Export) |
| `circle-dot` | Record: the Task Sets panel keeps the commands used (painting) |
| `list-video` | A task set: the Task Sets panel's kept sets, its chooser and its commands (painting) |
| `beaker` | The Digital Colors Mixer (painting panel and its command) |
| `file-box` | A painting template: Create Template From Image, New From Template (painting File menu) |
| `printer-check` | View Print Size: zoom 100% is the printed size (painting View menu) |
| `monitor-dot` | Refresh canvas: the painting drawn again (painting View menu) |
| `file-clock` | Reload: the painting as last saved (painting File menu) |
| `folder-open-dot` | Open existing Document as Untitled Document (painting File menu) |
| `clapperboard` | Film a drawing (Actions bar, Export) |
| `graduation-cap` | Tip of the day (painting Help menu) |
| `user-pen` | The author saved into a painting: Active Author Profile (painting Settings menu) |
| `target` | The Artistic Color Selector's wheel: its Color wheel preferences (painting panel) |
| `gamutMask` | A gamut mask: the Artistic Color Selector's mask switch, Gamut Mask Behavior, the gamutMask command (painting) |
| `newView` | New View: another tab of the same painting (painting) |
| `touchpad` | The Tablet Tester: a box to draw in and the log of what the pen and mouse report (painting) |
| `settings-2` | Tool options in the toolbar: the button at the end of the Painting bar that opens the tool's options under it (painting) |
| `briefcase-business` | Sessions: sets of open paintings kept under a name, the Session Manager (painting File menu) |
| `power` | Quit: every painting closed, back to the canvas (painting File menu) |
