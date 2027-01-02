<p align="centre">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/header-logo-dark.png">
    <img src="docs/brand/header-logo-light.png" width="536" alt="canvast">
  </picture>
</p>

<h3 align="centre">An endless canvas for drawing and references</h3>

<p align="centre">One HTML file, or a desktop app for Linux. It works offline, with no account.</p>

<p align="centre"><a href="https://emarpiee.github.io/canvast/"><b>Try it in your browser</b></a> · <a href="https://github.com/emarpiee/canvast/releases/latest/download/canvast.html">Download canvast.html</a></p>

<p align="centre">
  <a href="https://github.com/emarpiee/canvast/actions/workflows/ci.yml"><img src="https://github.com/emarpiee/canvast/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/emarpiee/canvast/releases/latest"><img src="https://img.shields.io/github/v/release/emarpiee/canvast?label=release&color=71685E" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/emarpiee/canvast?color=71685E" alt="Licence: GPL-3.0"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/runs_on-Linux_%C2%B7_any_browser-71685E" alt="Runs on Linux and in any modern browser"></a>
</p>

![Seventy-eight seconds of canvast in use: three studies landing on a board, a grey value study, crop, auto layout (grid, masonry, justified rows), an adjustment shape pixelating a study, gesture lines over three sketches, shapes, boolean cuts, patterns, guides, a mask, a gradient and the colour picker, five pens, a wallpaper made of drawn flowers and a poster laid onto a wall in perspective, a page of panels lettered with each kind of balloon, the Library, its viewer, a PDF and a 3D model turned into line art, a note written live (a new task typed) then read, with its callout and link, a task typed in plain words, a kanban card moved to Done and the calendar, export, a dive 24 levels into the canvas, hidden items, the lock screen, theme colours, Activity folding three copies made by a key into one row and running it again, a study opened in Painting with construction lines on a layer of their own, a colour picked, a light, the brush pie and Levels, and the logo](docs/screenshots/canvast-60s.gif)

**Your references, drawings and notes, in one place.** canvast is a creative workspace for the whole of a project: collect references and lay them out on boards, draw and edit vectors, make comic pages and storyboards, write notes that link to your files, and keep every file in a library you can search, tag and browse. All of it on one endless canvas you can zoom into without limit, and all of it on your own machine.

| What you get | |
| --- | --- |
| **One workspace for the whole project** | Reference boards, drawing, comics, notes and the files they use, together. [What you can do](#what-you-can-do) |
| **Yours, on your machine** | No account and no upload, ever. In the browser your work stays in the browser's own storage; in the desktop app it is a plain folder that any sync or backup tool can carry. [Your workspace and data](#your-workspace-and-data) |
| **One file, or a desktop app** | Copy `canvast.html` anywhere (a folder, a USB stick) and open it, or install the desktop app on Linux. [Installation](#installation) |
| **No edges** | Pan in any direction and zoom in or out without ever reaching a border or a limit. [The endless canvas](#the-endless-canvas) |

The pictures in this manual show a selection of the developer's own studies, chosen for this showcase, some of them fan studies of real people and characters, and work made in the app by the tests that take them; [CREDITS.md](docs/screenshots/CREDITS.md) lists every one.

## Notes from the developer

canvast was first built for one person's way of working: mine. I collect references, sketch, plan stories and keep everything in plain folders that sync between my devices, and no app did all of it the way I wanted, offline and without an account. Most of what is here exists because I needed it, in the order I needed it.

It turned out useful enough that I am happy to share it with everyone, free. Some choices still show where it came from: the desktop app is made for Linux first (where I work), and new features follow my own work first. If you use Windows or macOS and would like to build and look after the app there, that is open for contribution: see [Builds for other systems](CONTRIBUTING.md#builds-for-other-systems). Ideas, bug reports and questions are welcome in the [issues](https://github.com/emarpiee/canvast/issues), and the [Limitations](#limitations) say plainly what it does not do yet.

The idea grew out of [Kambas](https://github.com/emarpiee/obsidian-kambas), my Obsidian plugin that extends Canvas with image controls: at some point I wanted more than a plugin could give, so I started over as an app of its own. Shipping it as a single HTML file came from the one-file tools of [iamsingle.app](https://iamsingle.app/) and [Anton Burmistrov](https://antonburmistrov.com/), which I admire for how little they ask of you.

I planned and built canvast with [Claude Code](https://claude.com/claude-code), and I want to be clear about where I stand on that. I do not believe that images made by generative AI are art, and by the same measure this project, its branding included, is not art either. I treat AI as a tool: it can make an artist's workflow better, and it can build the tools artists use to make their art, but it should not be the one making the art for them.

canvast is open source first of all, so if it almost fits your way of working, you are welcome to fork it and build a better version of it.

And if you are looking for more, these are the apps, sites and references that help with my creative work, which I use or recommend: [Tools and resources for artists](docs/creative-tools.md).

---

## Contents

| For users | For developers |
| --- | --- |
| [What you can do](#what-you-can-do) | [How it works](#how-it-works) |
| [Installation](#installation) | [API and file formats](#api-and-file-formats) |
| [Getting started](#getting-started) | [Building from source](#building-from-source) |
| [Reference boards](#reference-boards) | [Testing](#testing) |
| [Drawing and vector editing](#drawing-and-vector-editing) | [Releasing and project scripts](#releasing-and-project-scripts) |
| [Painting](#painting) | [Contributing and support](#contributing-and-support) |
| [Comics and storyboards](#comics-and-storyboards) | [Notes from the developer](#notes-from-the-developer) |
| [The Library](#the-library) | [Licence](#licence) |
| [Notes](#notes) | |
| [Exporting and sharing](#exporting-and-sharing) | |
| [The endless canvas](#the-endless-canvas) | |
| [Your workspace and data](#your-workspace-and-data) | |
| [Privacy and hidden items](#privacy-and-hidden-items) | |
| [The interface, settings and keys](#the-interface-settings-and-keys) | |
| [Limitations](#limitations) | |

---

# For users

Everything you need to install canvast, use it and keep your work safe.

## What you can do

Collect studies on one board to compare how each handles the same thing.

![A board titled Three value studies: Timofei Rudenko, value study, Andrew Licout, value study and Oscar Isaac, value study side by side, each title written under it](docs/screenshots/board.webp)

| Area | What you get |
| --- | --- |
| [**Reference boards**](#reference-boards) | Collect pictures, video and files on a canvas; crop, flip and adjust them without touching the files; lay them out on sheets by rules (auto layout); find what lies under what; keep a canvas or a folder in sight above every view (Pins) |
| [**Drawing and vector editing**](#drawing-and-vector-editing) | Pressure pens, shapes, Bézier paths and node editing, boolean shapes, masks, gradients and pattern fills, 38 patterns and 55 composition guides, a colour picker for everything and saved styles, layers |
| [**Painting**](#painting) | Paint with pixels in a view of its own: brushes that follow pen pressure, paint that smears and blends, layers with blend modes, selections (Select opaque too), checkpoints, a timelapse, quick controls at the pen; saved as OpenRaster |
| [**Comics and storyboards**](#comics-and-storyboards) | Pages and panels as sheets with real ratios, speech balloons with tails and connectors, rich text with your own fonts, pages exported to PDF |
| [**The Library**](#the-library) | Every file once, in folders and tags, with a search that knows sizes, ratios, colours and dates, a viewer, previews of art files, PDFs, 3D models (lit, or drawn as line art), ZIPs and comic books, similar images and safe deletion |
| [**Notes**](#notes) | Markdown and text notes in canvast's own editor (Live, Source and Preview), with `[[links]]`, backlinks, properties, callouts, task states, code, math and diagrams, templates, and cards on a canvas |
| [**Exporting and sharing**](#exporting-and-sharing) | PNG, WebP, JPEG, SVG and PDF at any size; copy to other apps; share the workspace on your local network |
| [**The endless canvas**](#the-endless-canvas) | No edge and no zoom limit; bookmarks, tours and camera travel between far places; exact positions at any depth |
| [**Your workspace and data**](#your-workspace-and-data) | Saved as you work and verified; backups of everything; in the desktop app a plain folder any sync tool can carry |
| [**Privacy and hidden items**](#privacy-and-hidden-items) | Hidden items and passwords; in the desktop app hidden files are encrypted, and can be decrypted outside the app |

---

## Installation

canvast comes in two forms. Both are the same app; they differ in where your work is kept.

| | Browser version | Desktop app (Linux) |
| --- | --- | --- |
| Runs on | Any system with a modern browser: Linux, Windows, macOS and others | Linux only; other systems are out of scope for now |
| What you download | `canvast.html`, one file | A package: AppImage, `.deb`, `.rpm` or `.tar.gz` |
| Where your work is kept | The browser's own storage (IndexedDB) | A folder you choose, as ordinary files |
| Library size | Limited by the browser's storage quota | Limited by your disk; a library of a million files opens (its index on this device is a SQLite database) |
| Hidden items | Hidden behind a password, not encrypted | Encrypted on disk |
| Updates | Download the new file | The AppImage updates itself; see [Updating](#updating) |

To look around first, [try it in your browser](https://emarpiee.github.io/canvast/try/) (see [Trying it online](#trying-it-online)). Everything to download is on the [latest release](https://github.com/emarpiee/canvast/releases/latest). Each release's notes list its **Features** and its **Fixes** separately, and every file has its SHA-256 beside it.

### The browser version

Download [`canvast.html`](https://github.com/emarpiee/canvast/releases/latest/download/canvast.html) and open it in a modern browser: double-click it, or use *File → Open*. No installation and no web server are needed, and it works with no network connection. Keep the file wherever you like; moving it to another folder keeps your data (see [Where the data lives](#where-the-data-lives)).

### Trying it online

[emarpiee.github.io/canvast](https://emarpiee.github.io/canvast/) is canvast's website. Its **Try it** page, [emarpiee.github.io/canvast/try](https://emarpiee.github.io/canvast/try/), opens `canvast.html` of the latest release, so you can try canvast without downloading anything. Once loaded it makes no network requests, like the downloaded file.

| | |
| --- | --- |
| Where your work is kept | In this browser's storage for that web address, apart from the work of a downloaded `canvast.html`. To move it to the downloaded file (or back), export a backup in one and import it in the other (see [Backups](#backups)) |
| Updates | The online copy changes to each new release by itself. For work you want to keep, use the downloaded file or the desktop app and make backups |

### The desktop app (Linux)

The desktop app is **built for Linux**: that is where it is made, tested and shipped. **Windows, macOS and other systems are out of scope for now**, and there are no packages for them, or a Flatpak; builds for them are open for contribution ([Builds for other systems](CONTRIBUTING.md#builds-for-other-systems)). On those systems use the [browser version](#the-browser-version): it keeps your work in the browser's own storage, so it does not depend on the system. Its automated tests run on Linux, in Chromium and Firefox.

Each release has these packages, for 64-bit PCs (`x86_64`) and ARM64 machines (`aarch64`), named `canvast-X.Y.Z-<arch>.<format>`:

| Format | For | Install | Updates |
| --- | --- | --- | --- |
| **AppImage** | Any distribution, no FUSE library needed (no `libfuse2`) | `chmod +x canvast-X.Y.Z-x86_64.AppImage`, then run it (or add it with an AppImage manager such as Gear Lever) | By itself, through an AppImage updater (below) |
| **`.deb`** | Debian, Ubuntu, Linux Mint and others | `sudo apt install ./canvast-X.Y.Z-x86_64.deb` | Install the new `.deb` the same way |
| **`.rpm`** | Fedora, RHEL, openSUSE and others | `sudo dnf install ./canvast-X.Y.Z-x86_64.rpm` (openSUSE: `sudo zypper install`) | Install the new `.rpm` the same way |
| **`.tar.gz`** | Anywhere, without installing | `tar -xzf canvast-X.Y.Z-x86_64.tar.gz`, then run `canvast` in the unpacked folder | Unpack the new one in its place |

The `.deb` and `.rpm` install the app under `/opt/canvast` with a menu entry, the command `canvast` and its icon. Every package is started on a fresh workspace folder before it is released (the `.deb` and `.rpm` are checked for their files and menu entry), and the `aarch64` packages are built and started on an ARM machine. On first start the app asks for a workspace folder: an empty folder starts a new workspace, a folder with `.canvast/` in it opens that one.

### Checking a download

Each file has a `.sha256` beside it. With both in one folder:

```sh
sha256sum -c canvast-X.Y.Z-x86_64.AppImage.sha256
```

### Updating

| You use | To update |
| --- | --- |
| The browser version | Download the new `canvast.html` and open it from the same place. Your work stays: it is in the browser, not in the file |
| The AppImage | It carries its update address, so an AppImage updater (Gear Lever, AppImageUpdate, or AppImageLauncher's update) finds a newer release by itself and downloads only the parts that changed (zsync). The app never checks for updates or goes online itself |
| The `.deb`, `.rpm` or `.tar.gz` | Install or unpack the new release's package. There is no package repository yet, so the system's own updates do not include canvast |

Your workspace folder is never touched by an update.

### Uninstalling

Remove the app the way you installed it. **Your workspace folders always stay where they are.**

| You installed | To remove it |
| --- | --- |
| `.deb` | `sudo apt remove canvast` |
| `.rpm` | `sudo dnf remove canvast` |
| AppImage or `.tar.gz` | Delete the file or the unpacked folder |
| App data on this device | Delete `~/.config/canvast/`; removing the app never does |
| Browser version | Delete the file and clear the site data; **this deletes the work kept there, so export a backup first** |

#### Everything left behind, and where

| What is left | Where, and what to do |
| --- | --- |
| The app's working copy and settings | `~/.config/canvast/` (`%APPDATA%\canvast` on Windows, `~/Library/Application Support/canvast` on a Mac). Removing the app never deletes it: delete that folder too to remove everything |
| A launcher entry | An AppImage may leave one if an AppImage manager added it |
| Readable copies of hidden items opened in another app | `canvast-opened-…` in the temporary folder: deleted when the app closes; a crash leaves them until the next start, or until the system clears its temporary folder |
| Working copies of workspaces no longer opened | Removed by the app itself once they are a month old |
| The browser version's work | Delete the file and clear the site data of `file://` pages in the browser (for the online copy, the site data of `emarpiee.github.io`); this deletes the work kept there, so export a backup first |

### What the desktop app keeps on this computer

Outside your workspace folders, in the app's data folder (above):

| What | Where | Holds |
| --- | --- | --- |
| A working copy of each workspace | `Partitions/`, `library-db/`, `library-looks/` | Boards, canvases and the library, so the app opens fast. Hidden items' pictures and thumbnails are encrypted there; their names, tags and notes are readable there only while they are open, or with *Lock hidden names* (Settings > Privacy) off |
| This device's settings | `Partitions/` | Theme, shortcuts, panels, tools and the other *This device* settings (the workspace's are in its folder, with a copy here). Deleting it resets them; a backup restores them |
| Recent workspaces | `workspaces.json`, `partitions.json` | Their folders' paths |
| The window | `window.json` | Its frame, and its last size and place while *Remember window size* is on |
| Hidden items opened in another app | the system's temporary folder, `canvast-opened-…` | Readable copies, deleted when the hidden items are locked, when the app closes, and at the next start |

**For full privacy:**

| Do | Why |
| --- | --- |
| Leave *Lock hidden names* on | While the hidden items are locked, the working copy keeps no hidden item's name |
| Leave *Remember the Hidden password* off | The password is asked each time |
| Lock the hidden items before leaving the computer | Closing the app locks them too |
| Avoid *Open externally* for hidden items | The other app may keep its own copy or recent-files entry |
| Use your system's disk encryption | It covers what the app does not |
| Remember what each export keeps | A backup keeps hidden items encrypted; a ZIP of files or an exported folder does not |

Settings > Privacy shows the same list.

### Building it yourself

See [Building from source](#building-from-source), in the developers' part.

### Platform support

| | |
| --- | --- |
| Desktop app | Linux, x86_64 and aarch64; other systems are out of scope for now (see [The desktop app](#the-desktop-app-linux)). Watching the workspace folder for changes made outside the app is verified on Linux |
| Browser version | Any system with a modern browser. It requires `BigInt`, Pointer Events, `ResizeObserver`, Canvas 2D, IndexedDB, `oklch()` and `color-mix()`: roughly Chromium 111+, Firefox 113+, Safari 16.2+. A custom background colour also needs relative colours and `abs()`: Chromium 119+, Firefox 128+, Safari 16.4+ or later |
| Tested | Chromium 156 (default, CPU-only, and devicePixelRatio 2 with touch) and Firefox 157 on Linux. The automated tests run on Linux, in Chromium and Firefox |
| Not tested | Safari, and the browsers on Windows and macOS |
| Firefox on `file://` | Supports everything canvast uses (IndexedDB, Web Locks, BroadcastChannel) with frame times close to Chromium's |

---

## Getting started

### Your first minutes

Open the app and start: an empty canvas, the tools at the left and the Library one click away.

![canvast as it opens the first time: an empty canvas, the tools at the left, the view buttons at the top left and the panels' buttons at the right](docs/screenshots/first-minutes.webp)

| To do this | Do this |
| --- | --- |
| Bring in references | Drag files onto the page, paste them, or use the Import button |
| Draw | Press `P` and drag |
| Add a shape | Press `U`, choose a shape, drag on the canvas |
| Write | Press `T`, click, type |
| Write a note | Press `M` and click |
| Move around | Drag with the middle button, hold `Space` and drag (a `Space` let go in another window is let go here too, once it stops repeating), or use two fingers; scroll the wheel to zoom |
| Go back to the start | Press `0` or `Home` |
| Find any command | Press `/` |
| Undo | `Ctrl/⌘+Z` (undoing a delete brings the objects back selected) |

The info bar at the bottom left shows the zoom level, the save state and how many objects are selected out of all on the canvas (`3/120`). Click the zoom, type a level (`3000`, `2^-500`, `10^900`) and press Enter to jump there.

### Terms

| Term | Meaning |
| --- | --- |
| Canvas | One endless surface you draw on |
| Board | A group of canvases (a project, a topic). The board and canvas menu (the name at the top left) switches between them |
| Workspace | Everything you have: all boards, canvases and the library |
| Object | Anything placed on a canvas: a stroke, shape, path, text, picture, video, audio, GIF or file card |
| Library | The shared store of every imported file. Each file is stored once, and objects on any canvas are *instances* of it. On desktop, a copy you put in another folder of `library/` (same content, any name) is an item of its own |
| Sheet | A shape that holds other objects and cuts them at its edge; a page, a panel, the unit you export |
| Zoom level | `z` means 2^z screen pixels per world unit. Level 0 is the starting scale |

---

## Reference boards

Gather what you work from on a canvas: pictures, video, sound, PDFs, 3D models and any other file. Files are placed as they are and never altered: every edit here can be undone or removed.

| Section | What is in it |
| --- | --- |
| [Bringing files in](#bringing-files-in) | Import, paste, drop, whole folders |
| [Pictures](#pictures) | Pixel-exact pictures, crop and flip, corners and outlines |
| [Adjust](#adjust) | Non-destructive adjustments and shadows |
| [Video, audio and GIFs](#video-audio-and-gifs) | The media player on the canvas, extracting frames |
| [Sheets](#sheets) | Areas that hold and cut what is on them, with a ratio |
| [Auto layout](#auto-layout) | Rows, columns, wraps and grids laid out by rules |
| [Arranging and snapping](#arranging-and-snapping) | Align, distribute, grids, snapping, the same size |
| [Layers](#layers) | Groups, names, order, hiding and locking |
| [Reveal and the Ctrl list](#reveal-and-the-ctrl-list) | Seeing and picking what lies under other objects |
| [Tags on the canvas](#tags-on-the-canvas) | Labels for the objects on a canvas |
| [Pins](#pins) | A canvas, or the library's pictures, in a window above every view |

### Bringing files in

Drag files onto the page, paste them, use the **Import** button of the tool rail, or bring in a whole folder.

Bring a whole folder of references in at once.

![The Library's Import button open on its choices: files, a whole folder or a new note](docs/screenshots/import-menu.webp)

| | |
| --- | --- |
| Ways in | By button (in the Library the Import button has a menu for files or for a whole folder), drag and drop, paste, or a whole folder |
| Where they go | Into the Library, once, and onto the open canvas. In the Library, new files go into the folder, tag or favourites open in the sidebar |
| Size | Files up to 256 MiB are accepted and decoded before being stored; in the desktop app a bigger file is copied into `library/` a part at a time and comes in as a card (a video's card shows a frame of it) |
| A file the library has | Not stored again. Imported into the Library under another name, the app lists the old and new names and offers to rename (in hidden mode, for hidden items only). Importing your originals again this way brings back names that were cut short; Undo puts the old names back |
| What each kind becomes | Pictures, video, audio and GIFs show as themselves; PDFs and 3D models as their pictures, opening in a [view of their own](#pdfs-and-3d-models); ZIPs and comic books open on their files or pages ([ZIPs and comic books](#zips-and-comic-books)); notes as their pages; any other file as a card with its extension, which can be downloaded again |
| File details | Type, size, pixels, time of import, place on disk and hash, with EXIF, colour profile and codec information when the file has them |

### Pictures

Pictures are placed one source pixel to one screen pixel. Zooming in shows real pixels; nothing is invented and the file is never altered.

Crop a study down to the part you are learning from, without changing the file.

![Random sketch being cropped to its left part, the cut part dimmed](docs/screenshots/crop.webp)

Mirror a drawing to see its proportions with fresh eyes.

![Random sketch beside a mirrored copy, labelled original and flipped under them, Flip horizontally on in the Flip chip's options above the copy](docs/screenshots/flip.webp)

Give a study rounded corners and a thin outline, as a card on a mood board.

![Random sketch, color study with rounded corners and a brown outline, the corner radius in the Shape chip's options above it](docs/screenshots/corners.webp)

| Feature | What it does |
| --- | --- |
| **Crop** | The **Crop** button of the Properties bar: the picture's handles move its window, what stays does not move, and pulling back out restores it. The edge being cropped snaps to the lines near it (its sheet's edges, other objects, the grid) as a resized one does; `Ctrl` while dragging turns that off. On a flipped picture, crop cuts the side you drag |
| **Flip horizontally**, **Flip vertically** | In the **Flip** chip, or `Shift+H` and `Shift+V`: mirrored in the same box; **Reset flip** turns it back. Several selected objects are mirrored as one: they change sides too |
| **Corners and outline** | Rounded corners and an outline, as shapes have, on pictures, video and GIFs. With several things selected (shapes, sheets, pictures, video, of any mix, with **All** chosen at the start of the bar), one **Radius** rounds every one of them; texts and pen strokes have no corners and are left as they are |
| **Masks** | By a shape, by opacity or by brightness, or a brush mask painted with the Pen (see [Masks](#masks)) |
| **Make a new picture** | Bakes the crop, flip and adjustments into a new library item; **Copy as picture** puts the result on the clipboard |
| **Make vector copy** | Turns the selected SVG pictures, one or many, into editable shapes, each in its place, at its size, turn and layer (one undo step; the files stay in the library) |
| **Show in library** | Opens the Library with the file selected |
| **Names on the canvas** | A sheet, picture, video or file card shows its name above its top-left corner; any other object shows its layer name while selected. Where the names of selected objects would overlap (a group selected whole, a sheet and what is on it), only the outermost is written. A selected object cut by its sheet is named at the corner of what shows of it, and not at all where its sheet's name already is |

### Adjust

The **Adjust** panel changes how a picture, video, GIF, shape, pen stroke or text looks, in stacks you can reorder, hide and copy. The file itself is never changed. It opens from the **Adjust** group of the Actions bar, which also resets, copies and pastes the adjustments of what is selected.

Make a value study: the same picture in grey with more contrast, to read its light and dark masses.

![Take me back to November, NFT beside a greyscale copy with high contrast, labelled colour and values, the Adjust panel open](docs/screenshots/adjust-values.webp)

Give studies a soft drop shadow so they read as prints laid on a table.

![Three colour studies with a soft drop shadow, the shadow settings of the Adjust panel open](docs/screenshots/adjust-shadow.webp)

Give a flat colour a surface: wood, brick or paper.

![Three flat boxes of brown, red and cream, the first one selected with the Adjust panel open on its surface](docs/screenshots/adjust-surface.webp)

| Group | Adjustments |
| --- | --- |
| Light | Exposure, contrast, highlights, shadows |
| Colour | Temperature, tint, saturation, vibrance, red, green and blue |
| Tone | Levels, curves, gradient map |
| Detail | Blur (soft, motion along an angle, zoom out from the middle, spin round it), sharpen, grain, pixelate |
| Shadows | **Drop shadow** and **inner shadow**: opacity, across, down, blur, spread and a colour each (chosen in the colour picker, which opens beside the panel). A spread less than 0 shrinks the shadow |

| How it works | |
| --- | --- |
| Stacks | Reorder, hide, and **Copy** and **Paste adjustments** (the Adjust group of the Actions bar) to move a whole stack between objects. Each group has its own *Reset* |
| Ranges | Past 100 where a stronger change means something: exposure, temperature, tint and the three primaries from -200 to 200, contrast, saturation and vibrance up to 200, blur up to 1600 (its slider goes to 400, its number on: near the end all of the object fades out, a glow or a haze), sharpen and grain up to 200, a shadow's blur and spread up to 400 and its offset to ±300 |
| Saturation and gradient map | Change how colourful a colour is, never how light it looks (measured in OKLab): at *Saturation* -100 a yellow and a blue of one lightness become one grey, as light as they look. The **Gradient map** places each colour by that lightness too, so a grey keeps its place |
| Blur types and pixelate | The blur's *Type*: **Soft**, **Motion** (with its *Angle*), **Zoom**, **Spin** or **To one side** (sharp at one side and softer towards the other, along its *Angle*; *Sharp side* is how soft the sharp one is), as wide as a soft blur of the same number. **Pixelate** makes square cells, a tenth of the object at 100 |
| Surface | The surface of a material over an item's own colours, turned with it: **Noise**, **Paper**, **Canvas**, **Wool**, **Denim**, **Leather**, **Woven straw**, **Wood**, **Brick**, **Concrete**, **Brushed metal**, **Rust**, **Marble**, **Water** or **Skin**, with its *Size* (how wide one repeat is, 100 the whole item; 0 is the usual) and *Variation* under its arrow. Smooth gradients no longer look like plastic |
| Advanced controls | The arrow before Blur, Sharpen, Grain and Pixelate folds out their own settings (open ones stay open on this device). **Blur**: its type; for Motion the *Angle* and *Offset* (the streak behind or ahead instead of on both sides), for Zoom and Spin the *Centre across* and *down*; *Quality* (fewer or more copies). **Sharpen**: *Radius*, one to ten pixels. **Grain**: *Size* and *Colour* (grey to coloured). **Pixelate**: *Shape*, squares or round dots. Each starts where the adjustment was before, so nothing already made changes |
| Shadows | A new shadow starts soft and a little below. Offset and blur are shares of the object's own size (an offset of 100 is a tenth of it), so a shadow looks the same at any zoom. A picture's pixels are not touched; its shadow is drawn beside it. A playing video shows no shadow (its paused frame does) |
| On shapes, strokes and text | Applied to the object as drawn (fill, outline, gradient and texture together). A blur is a share of the object's size, so it does not change with zoom |
| Exporting | A selection leaves room for a blur or a drop shadow. An exported SVG carries them as a filter on the shape, and making the SVG into shapes again brings them back. A vector PDF draws such a shape as a picture instead (see [Limitations](#limitations)) |
| On a sheet that clips | The sheet cuts what a blur or a shadow spreads past its edge too |
| Zooming in | Blur, pixelate and shadows keep their share of the thing at any zoom, so the colour of a point stays the same however deep the view goes; grain and surfaces are fine marks, gone once the view is inside one colour |
| **Adjust what is under it** | For shapes (rectangle, ellipse, polygon, star, speech balloon) and closed paths (a lasso drawn with the Pen, an edited shape); not a line, an open path, a sheet or a vector network: the adjustments are made on what lies under it, inside its outline, not on itself. A circle with no fill and a blur of 100 over a picture blurs that part of it; move it and the effect follows. Objects only (not the grid); its own fill and outline stay plain over it; its opacity is the strength. Selected anywhere inside; *Adjustment ellipse* in Layers. Editing its nodes or making it a path keeps it |
| **On a sheet** | A sheet's adjustments are made on the sheet and everything on it as one picture, as a frame's effects are: its inner shadow falls over the pictures on it, its colours, blur, grain and pixelate change them, and its drop shadow is cast by all of it. A sheet that cuts what is on it is adjusted inside its edge; one that does not, as far as what is on it reaches |

### Video, audio and GIFs

Videos, audio and animated GIFs play on the canvas, with a player right under the object.

Play a clip for an animatic on the board: here the app's own film of a page being built.

![A clip of a lettered page of panels being built, item by item, playing on the canvas, its player bar below it](docs/screenshots/media.webp)

Keep a key frame of a clip as a still picture, to draw from or to place in a storyboard.

![A clip of a lettered page of panels being built, on the canvas near its end, and beside it its last frame extracted as a picture](docs/screenshots/extract-frame.webp)

Copy the frame you see to paste it into another app.

![A clip of a lettered page of panels being built, on the canvas, the pointer on the Copy this frame button of its player](docs/screenshots/media-copy-frame.webp)

| Player control | What it does |
| --- | --- |
| Play and pause, the seek bar | As in any player; the paused frame is saved |
| Step back and forward | Seconds for video and audio, frames for GIFs |
| Repeat, speed, volume | Each player keeps its own volume |
| A start and an end | Play only part of a file |
| Waveform | Audio shows its waveform |

| | |
| --- | --- |
| Out of view | Playback continues when the item scrolls out of view |
| **Extract frame** | Turns the current frame of a video or GIF into a picture in the library (PNG, WebP or JPEG). Settings name it, file it in a folder and tag it, optionally placing it on the canvas. A PDF's page is extracted the same way, with **Extract this page** in its [view](#pdfs-and-3d-models) |
| **Copy this frame** | Puts the frame shown of a video or GIF on the clipboard as a picture, to paste in another program, on the canvas player and in the Library's viewer. A frame of a hidden item asks first |
| On a sheet that clips | A playing video is cut by the sheet's shape, as the canvas cuts it |
| Long films (desktop app) | A video or sound file in the workspace's `library/` plays as it is read, on the canvas and in the gallery: an hour-long film starts at once, and in the gallery a file past the import limit plays too. A hidden one plays the same way while the Hidden items are open: only the parts played are decrypted, in memory, never written |

### Sheets

A sheet (`C`) is an area that holds other objects and cuts them at its edge: a board within the board, a page, a panel, the unit you export. It has a ratio rather than a size (see [Shapes, sheets and masks](docs/reference/shapes-sheets-masks.md)).

Put a study and its label on a sheet: the sheet holds them, moves them as one and cuts what goes past its edges.

![Yellow fruit, color study and its label on a cream sheet, the sheet selected with its ratio in the Size chip's options above it](docs/screenshots/sheets.webp)

| Feature | What it does |
| --- | --- |
| **Drawing a sheet** over objects | Puts the ones wholly inside it on the sheet, in one undo step (ones it only crosses stay out) |
| **Sheets menu** (Actions bar) | *Put the selection on a sheet* (`Ctrl+Alt+G`), *Sheet for each* (a picture's sheet is exactly its size, with no fill), *Fit to contents*, *Release*, *Auto layout*; for one object on a sheet, **Fill the sheet** (covers it, keeps its shape, what passes the edge is cut), **Fit in sheet** (all of it inside) and **Stretch to sheet** (its width and height; shapes and pictures), each centred |
| **Clip** | What is outside the sheet is hidden, with its blur and shadows and a video while it plays; the clip button on its row in Layers shows it again |
| **Ratio** | The Properties bar's *Ratio* field: `16:9`, `A4 portrait`, a number, or a size in px (`2000 x 1920` becomes `25 : 24`); a preset from *Shapes…*; **Turn** on its side. A new ratio keeps the area and the top-left corner. One selected shape has the same field |
| **Custom ratios** | *Save this ratio…* at the top of the *Shapes…* list asks in one dialog for its name (left empty: the next free one) and its ratio (the sheet's at first; a ratio or a size in px, made a ratio); they are listed under *Custom* and given as saved, upright or on the side. Rename, change, update from the selection or delete them under *Ratios* in the Styles panel (*Manage custom ratios…*). They are kept in the workspace and always go with a backup and an Advanced export |
| **Pins** | Each object on a sheet has pins per axis (left, right, both, centre or scale) that decide what it does when the sheet is resized |
| **Scale contents** | Everything on the sheet grows with it, the sheets on it and what is on them too, whatever the pins say; on a turned sheet, along the sheet's own sides |
| **Scale tool** (`K`) | While it is on, dragging a handle scales everything selected together, its shape kept: what is on a sheet and on the sheets on it, words, outlines and corners, whatever the pins say. *Scale* in the options bar takes a percentage (`200` is twice as big). `K` again, `V` or `Esc` turns it off |
| **On sheet** | X, Y, W and H of something on a sheet are per cent of the sheet, so they read the same at any zoom |
| **Picking** | As frames in design tools. A click on an object on a sheet selects that object alone, and the pointer outlines what a click will pick before you click. The empty part of a sheet with things on it is ground: a click there selects nothing and a drag draws a selection box (a sheet with nothing on it is picked by a click). The name above a sheet picks it, and `Shift+Enter` goes from what is on it to the sheet (`Enter` back). A sheet on another sheet, or one wholly covered by what is on it (a picture larger than it), is picked first, whole; a second click (or a double click) picks what is on it. A drag inside a selected sheet moves it, and a click on its empty part keeps it selected |

### Auto layout

Auto layout places what is on a sheet by rules, so a board, a page of panels or a row of studies stays in order as you add, remove and resize objects.

Let a sheet lay its pictures out in a grid that stays tidy as you add more.

![A sheet of six studies of 2022 selected, in a three-column grid, the gap and padding handles on it, the Layout chip's options open above it](docs/screenshots/auto-layout.webp)

| Turn it on | |
| --- | --- |
| On a sheet | `Shift+A`, **Auto layout** in the Sheets menu of the Actions bar, or the layout badge on the sheet's row in Layers. It reads the layout from where objects are, so they stay put |
| On loose objects | `Shift+A`, or **Auto layout sheet** in the Sheets menu: a new sheet round them (with no fill) that lays them out and fits them |

| Control (Properties bar, sheet selected) | What it does |
| --- | --- |
| **Flow** | **Row**, **column**, **wrap** (rows that break at the sheet's width), **grid**, **masonry** or **justified rows** (see below) |
| **Gap** | Between items along the flow, and between lines. Less than 0 overlaps the items, at most wholly (it stops at the smallest item's size) |
| **Pad** | Padding left and right, top and bottom; the button beside it opens each side |
| **Same gaps**, **Same padding** | Switches that keep a pair equal: turned on, the pair takes the first field's value, and changing either field changes both (for padding, every side) |
| **Start, Centre, End** | Where objects sit across the flow (and the block of lines in a sheet with room for them) |
| **Pack start, centre, end, Spread** | Where objects sit along the flow, in a sheet wider than they are. Shown only when there is room to pack in (not in a masonry, nor when the sheet fits its contents that way) |
| **Size** | **Fits contents**: the sheet grows and shrinks to what is on it. **Set width**: you set the width, the height fits (a column: **Set height**). **Set size**: you set both, and what does not fit is cut off at the edge |
| **Doesn't fit: Fit** | Shown when something runs past the edge of a sheet whose size is set: makes the sheet fit it on that side |
| **Columns** | For a grid or a masonry: how many. Empty: chosen by the list beside it, **Auto: by shape** (from the objects' shapes: a board about as wide as tall when the sheet fits its contents, or one that fills a sheet whose size you set; new layouts start with it) or **Auto: by count** (about as many as rows from the number of objects alone; layouts made before keep it) |
| **Columns and rows** | For a grid: each column and row **Hug** (as large as what is in it), **Fixed** (a size in px) or **Share** (a share of the room left, never smaller than what is in it); rows past those set hug |
| **Row** | For justified rows: the height a row aims at before it is made as wide as the sheet |
| **Order** | The stacking order (as Layers lists it), or a rule kept as objects are added: name A–Z or Z–A (a picture's name as placed, a text's first words), newest first (when the picture's file came into the library), largest first, by kind. An Arrange order on objects of the sheet sets it too |
| **Layout styles** | Your saved layouts, and *Save layout style*: kept in the [Styles](#styles) panel, given to a selected sheet from there or this menu. Lengths are kept in px as seen |

| On the sheet itself | |
| --- | --- |
| **Padding handles** | A small bar inside each edge of the selected sheet: drag it in for more padding, out for less |
| **Gap handles** | A bar between the first two items (the gap along the flow) and one between the first two lines: drag it to change that gap. Each shows its length while it moves |

| Flows that size the items | |
| --- | --- |
| **Masonry** | Columns of one width share the sheet's width; each object is made that wide, in its own shape, and goes in the shortest column, so pictures of every shape pack with no holes. A sheet that fits its contents makes the columns as wide as its widest object |
| **Justified rows** | Every object in a row is one height and the row is as wide as the sheet, as a gallery of photographs; the last row keeps the height aimed at. The row height is taken from the objects when you choose it; choosing it sets the width (Set width) |

Pack references of every shape into tidy columns with no holes.

![Twelve studies in four masonry columns of one width on a light sheet](docs/screenshots/layout-masonry.webp)

Lay studies of every shape out as a gallery, each row one height and as wide as the board.

![Eight studies in justified rows on a dark sheet, each row one height](docs/screenshots/layout-justified.webp)

Plan a page: a wide panel across all the columns, the columns sized by rule.

![A grid of studies, Value study spanning all three columns, with the Columns and rows popover open: the middle column set to a share of the room](docs/screenshots/layout-tracks.webp)

| On an object on such a sheet | What it does |
| --- | --- |
| **Fill** | Stretches it to the room along an axis: width, height or both. A picture keeps its shape: **Fill the room** makes it as large as its room allows, in the middle of it |
| **Min**, **Max** | For an object that fills: its least and most size on that axis, in % of the room inside the sheet (0: no limit) |
| **Span** | In a grid: how many columns and rows it covers; the others flow round it |
| **Keep out of the layout** | It stays where it is put; the others flow round it |

| Behaviour | |
| --- | --- |
| Changes | Anything added to, taken off, resized or moved on the sheet lays it out again, in the same undo step; a sheet that fits its contents inside another lays that one out too |
| Order | The stacking order, front first, as Layers lists it, unless an Order rule is set. An object dropped on the sheet takes the place it is dropped at |
| While dragging | The others make room as you drag over the sheet, closing the gap behind it and opening one where it would land; dragged off the sheet, its place closes; over another sheet with auto layout, that sheet makes room. Nothing is stored until you let go |
| Resizing the sheet by hand | It keeps the width you give it (a column: the height) and the other side goes on fitting, so nothing is cut off. Set size keeps both |

### Arranging and snapping

Put a loose pile of studies into a grid in one step.

![Four studies of 2022 scattered, with the Arrange menu open on its grid choices](docs/screenshots/arrange.webp)

Line studies up along their bottom edges.

![MS Paint sketch 3, 4 and 5 aligned on their bottom edges, the Align menu open](docs/screenshots/align.webp)

Look at one study alone: the rest of the canvas fades under it.

![Four studies of 2022 in a row, one of them isolated: it shows as it is, the other three faded](docs/screenshots/isolate.webp)

| Feature | What it does |
| --- | --- |
| **Align and distribute** | The Align menu of the Actions bar lines the selection up by its edges or middles, or spaces it evenly. One object on a sheet aligns with its sheet |
| **Arrange in a grid** | By name, date, size or type, with a gap: once, where they are. With **Keep it tidy** (in the Arrange menu, or Settings > Drawing) the grid is made as a sheet with [auto layout](#auto-layout), its order kept as a rule, so it stays a grid as objects are added |
| **On a sheet with auto layout** | The sheet places what is on it: Align and distribute are greyed out (the sheet's own alignment is in the bar), and an Arrange order becomes the sheet's Order rule |
| **Size** menu | Gives the selected pictures, note cards, shapes, strokes and text the width or height of the smallest, the middle or the largest of them, in proportion. **Reset size** puts pictures, videos, GIFs, sounds and note cards back to the size they are placed at, at the current zoom (one pixel of the file for one of the screen; a note card at Settings > Notes > Note card size), about their middle. Several selected keep their layout: they move apart only as far as it takes to keep their gaps |
| **Copy, cut, paste, duplicate** | `Ctrl/⌘+C`, `X`, `V`, `D`; what is pasted lands under the pointer, as big as it is (on the sheet there, if any), also on another canvas or at another zoom; `Alt`+drag copies (holding `Alt` over the selection shows the copy cursor, +) |
| **Dragging thousands** | From 500 things selected (**Grey drag from**, Settings > Drawing), a drag or an `Alt`+drag shows one solid grey rectangle, the box round all of them (what a sheet cuts off left out), instead of the things themselves; they are drawn in their new place when let go. Drawing them all as the drag began held it up for half a second |
| **Groups** | `Ctrl/⌘+G`; a click on a group (also a boolean group) selects all of it; its shapes line up with each other only when you select them one by one (in Layers, or inside the group). A group or several selected move from anywhere in their box, gaps too; press outside it to draw a selection box |
| **Selection box and lasso** | Take what they touch. A group comes whole only when all of it is inside; otherwise only the parts touched (a pencil or ink line, a boolean group and a pattern always come whole, and so does a group with a sheet in it). A sheet comes whole when all of it is inside, or when nothing is on it; of one only reached, what is touched on it, unless another sheet comes whole, then it does too. Nothing smaller than 2 pixels on the screen is taken, such as what lies deep inside a dot when zoomed far out |
| **Kind chips** | With a mixed selection, chips at the start of the Actions bar (All, Pictures, Media, Shapes, Strokes, Texts) narrow it to one kind |
| **Hide and lock** | *Show all hidden* and *Unlock all* bring everything back |
| **Hidden copies** | *Select hidden copies* (a right click on empty canvas, or `/`) selects every thing lying exactly on an identical one (same kind, place, size and look), all but the lowest; `Delete` removes them. A sheet's copy takes what is on it along |
| **Isolate selection** | `Shift+I`: only the selection (with what is on its sheets) shows as it is, the rest faded under it, however far apart in the layers; `Shift+I` again shows all |

**Snapping** (the magnet button turns it off; *Snap to grid* and *Snap distance* are in Settings > Drawing):

| What snaps | How |
| --- | --- |
| Moving, resizing, turning, a node, a gradient's handles | To other objects, with guide lines; also to the grid's lines as shown, and to a group's box and middle as a whole |
| Drawing | A shape, sheet, speech balloon or text box starts on the corner, edge or grid line it is pressed near, and its far corner snaps as a resized one does |
| Boxes | Line up by their sides and middles |
| Equal spacing | While moving, a box catches where its gap to the next thing in its row (or column) is the same as a gap already between two others there, before them or after them, or where it sits in the middle between two, with the same gap on both sides. Each gap that is now the same is marked, with its size. Only what is beside it in that row counts (not its own sheet); a gap within reach wins over a side's line on that axis, and `Ctrl` turns it off as it does every snap. The same rule works for a vector layer's shapes and for the painting's Move and Transform tools |
| Many at once | Of more than 20 things moved together, the box of them all lines up with others, not the corners and sides of each. Of more than 300, they are shown over everything until let go |
| Moving | Each axis on its own, so a corner can settle on a crossing of two lines, for one object, a group or several selected |
| Same level | Things on the canvas snap to other things on the canvas; things on a sheet snap to the others on it and to the sheet itself. What is inside another sheet, or inside a group, does not count on its own (a group counts by its box), so a page lines up with a page, not with a line of text on it |
| What is seen | A sheet that cuts what is on it, and a masked picture, snap by the part that is seen, never by what is hidden past the cut |
| Edges before grid | Another object's side or middle within reach always wins over the grid's lines, so edges line up even with *Snap to grid* on |
| Straight | Hold `Shift` while moving: it moves only across or only up and down, whichever way the pointer went further, with the magnet on or off |
| Not now | Hold `Ctrl` (`Cmd` on a Mac) while moving, resizing or drawing: nothing snaps until it is let go |
| Holding | A side or middle that has caught stays caught until the pointer pulls about twice the snap distance (8 px by default) away |
| Shapes | By their geometry: a corner onto another corner or the middle of a side (a ring marks it), a corner onto any side (curves too), a straight side flush along a nearly parallel one (the side is drawn) |
| Turning | Brings a corner round to another, or a side parallel to a nearby one |

### Layers

The **Layers** panel lists everything on the canvas, front first, by name.

Keep a study in groups: the reference locked, the construction and the line of action on their own.

![Uncharted ocean with construction ovals and a line of action drawn over it, the Layers panel listing the groups, the reference locked](docs/screenshots/layers.webp)

Find what is selected in a long list: the Layers follow the selection.

![Six studies in a row, two of them selected, the Layers panel scrolled to them with its N selected row](docs/screenshots/layers-follow.webp)

| Feature | What it does |
| --- | --- |
| **Rows** | Group and nest, rename, hide, lock, re-stack, set opacity and blend mode, rotate. Select with `Ctrl` (toggle) and `Shift` (range). While renaming, `Tab` goes on to the next row (`Shift+Tab` the one before); a double-click on a row's icon zooms to it |
| **Dragging rows** | One, or all of the selection. Onto the middle of a group, a boolean group or a sheet to put it inside, or onto the top or bottom edge of a row to put it before or after it at that row's level (out of a group or a sheet too), as deep as groups (16) and sheets (32) go; a line or a highlight shows where it will land. Held over a closed row, it opens |
| **Names** | An item placed from the library takes the file's name at that moment as its layer name, and keeps it when the file is renamed later; a hidden item's name is not stored |
| **What belongs to a shape** | A shape's words and a balloon's connectors are in its row: hiding, locking, moving or grouping the row takes them along. A row partly hidden or locked says so, and its eye or lock shows or unlocks all of it |
| **Sheets** | A sheet's row holds what is on it, with its clip button and its auto layout badge: each in the accent while on, grey while off |
| **Groups with sheets** | A group holds the sheets, and what is on each stays on it. On the canvas a click takes the whole group; a double-click goes in, to the sheet, and another to what is on it; `Esc` lets go of everything. A group selected whole shows its own name. **Group** puts the group where its topmost thing is, all of it together; **Ungroup** (`Ctrl/⌘+Shift+G`) takes the group apart, or a sheet away from under what is on it |
| **What is selected** | Its row is in the accent, what is inside it tinted lighter. A press under the rows selects nothing; `Alt` with a row's arrow opens all that is in it |
| **Following the selection** | Something selected on the canvas is shown in the list: its sheets and groups open, the list scrolls to the last one picked. *N selected* with ‹ › goes to each selected row in turn (front first) without changing the selection; *Selected only* lists only them, the rows between hidden |

### Reveal and the Ctrl list

Find and pick what lies under other objects, without moving anything.

Find and pick a study buried under others in a pile.

![A pile of studies with Ctrl held: the list of what lies under the pointer, one study outlined](docs/screenshots/reveal.webp)

| Do | What happens |
| --- | --- |
| Hold `Ctrl` and move over the canvas | The outline of everything under the pointer shows, with their names in a small list beside it |
| `Ctrl`+click | Selects exactly that object, even deep inside a group, mask or sheet. On a revealed outline you get the object it belongs to, even under a filled shape; elsewhere you get the top object (`Ctrl`+`Alt`+click goes down the stack) |
| In the list, move onto a row | Its outline turns strong; `Ctrl`+click selects it, `Ctrl`+`Shift`+click adds or removes it. Selected ones are ticked |
| Hold `Ctrl` over an empty spot inside the selection | The list holds everything the selection holds, groups by their Layers name with their objects indented under them |
| A long list | Up to 16 rows show; the wheel scrolls it while `Ctrl` is held, and with *Ctrl list scrolls* on (Settings > Navigation) so does resting the pointer on its top or bottom row or just past it (the list stays open there) |
| `Ctrl`+click where nothing can be picked, or a long press on a touch screen | Opens a menu of the same rows: what is here, hidden and locked objects too (clicked, they are shown or unlocked), and what the selection holds |
| Drag from inside a selected object | It moves, even under other objects. A click without moving still selects the top object |

### Tags on the canvas

Tags label the objects on a canvas, to find them with search (`#`) and in the **Tags** panel, which lists every tag and its count. Renaming or deleting a tag applies to every canvas. They are separate from the Library's tags of a file.

Tag the studies on a canvas, and find them again.

![Two sketches tagged sketch and two value studies tagged value-study, the Tags panel listing the tags with their counts](docs/screenshots/canvas-tags.webp)

---

### Pins

Keep your references in sight while you work: a canvas of studies, or a folder of the library, in a simple window that floats above every view (the Library too). It is for looking and arranging; writing, editing text and searching are the main canvas's.

![A canvas with Austin Abrams, Resident Evil pinned in a window over a canvas with Take me back to November, NFT](docs/screenshots/pins.webp)

| | |
| --- | --- |
| Open one | `Shift+R`, or the button by Settings: the canvas you are on, in a window. Open as many as you like |
| What it shows | The button in its title, beside its pin (*Board 1 › Canvas 1*), opens the list to choose: every canvas of the workspace, by board, with a search over them and the boards folded (as **Place on…**), then the library: **Whole library**, the five folders shown lately (**Clear the recent folders** empties that list), or **Choose a folder…** (any folder, found by its name) |
| A pinned canvas | The canvas itself: its tools (the ones the toolbar sets), keys, wheel and pinch, right-click menu and undo, over any view, on the view you pressed last; the Actions bar, floating over the bottom of the window, has its **Arrange** (without Keep it tidy); the right-click menu, and a finger held still on a touch screen, give a short one (copy, paste, duplicate, order, delete, select all, fit). The canvas you are on is the same in both: what you change in one is changed in the other |
| Pictures of the library | The library's own grid of the folder's pictures (no bar, sidebar or details); a double-click opens its viewer in the window (the picture large, its filmstrip, zoom and Fit, the slideshow), and its back arrow returns to the grid |
| Bringing pictures over | Drag a gallery's card, or a Library card, onto a canvas or a pinned one; drag a picture off the canvas onto a pinned canvas (it stays where it was); drop files from another app onto a pinned canvas, or paste a picture copied there (it goes into the library and in the middle of the window) |
| The window | Move it by its title, size it from its bottom corner, press its title to fold it. **More** (⋯): **Opacity…** (a slider), **Let clicks through** (to what is under it; its title still takes them) and, in the desktop app, **Always on top** (a live picture of it in a window above every app, view only) |

A folder of studies beside the canvas you draw on, as the library's own grid and viewer.

![A Pins window on the whole library: the studies as its grid of cards, beside a canvas with Yellow fruit, color study](docs/screenshots/pins-gallery.webp)

## Drawing and vector editing

Everything you draw is vector, so it stays sharp at every magnification.

| Section | What is in it |
| --- | --- |
| [Pen](#pen) | Four pens with pressure, tilt and a stabilizer |
| [Shapes](#shapes) | Rectangles, ellipses, lines, polygons and stars that stay editable |
| [Paths and nodes](#paths-and-nodes) | Bézier curves and node editing |
| [Combining shapes](#combining-shapes) | Boolean shapes, Divide, Shape builder, Fill gaps |
| [Masks](#masks) | Clipping masks, masks by opacity or brightness, brush masks |
| [Fill and outline](#fill-and-outline) | Gradients, pictures and repeated objects as fills; outlines |
| [Linked copies](#linked-copies) | Copies that follow their original |
| [Pattern and guides](#pattern-and-guides) | 38 pattern generators and 55 composition guides |
| [The colour picker](#the-colour-picker) | One picker for every colour |
| [Styles](#styles) | Saved colours, gradients, palettes and looks that objects stay linked to |
| [Own brushes and symmetry](#own-brushes-and-symmetry) | Draw with your own items, and in several places at once |
| [Bend, warp and smudge](#bend-warp-and-smudge) | The Reshape tool, arcs, perspective |
| [From a picture to a drawing](#from-a-picture-to-a-drawing) | Colour shapes, contour lines, the outline of the subject, a mesh in its colours |
| [Light and print looks](#light-and-print-looks) | One lamp for a drawing; halftone, hatching, film |
| [More vector tools](#more-vector-tools) | Offset, recolour, line widths, vector networks, initial state, the eraser, SVG |

### Pen

The **Pen** (`P`) draws strokes with pressure, tilt and a stabilizer, made at the current scale: a 3 px line drawn deep in a zoom is a 3 px line there, and it stays sharp at every magnification.

Find the gesture: draw a line of action over each drawing.

![Uncharted ocean, Halloween art and Random sketch, each with a red line of action drawn over it with the Pen, the Pen's kinds in the Pen chip's options](docs/screenshots/pen.webp)

Draw a long, calm contour: the stabilizer smooths the wobble of the hand.

![Oscar Isaac, value study beside a long ink line drawn with the Pen, the Stabilizer on in the Pen chip's options](docs/screenshots/pen-stabilizer.webp)

Choose a pen for the mark you want: each pen draws its own line.

![One wavy line drawn with each pen, labelled in a handwritten font: Fine pen, Pencil, Ink pen, Brush, Marker, Highlighter, Crayon, Watercolour and Dashed pen](docs/screenshots/pen-kinds.webp)

| Setting | What it does |
| --- | --- |
| **Pen** | Nine pens, below. A stroke is one item whatever its pen, and is never darker where it crosses itself |
| **Taper** | Thin where a stroke starts, where it ends, or at both ends, with any pen |
| **Hand-drawn** | The line shakes a little, or a lot, as an unsteady hand's: for sketches and childlike letters |
| **Pen size** | 0.5 to 128 px |
| **Lock pen size** | New strokes keep this size on the canvas at any zoom |
| **Colour** | From the colour picker; a selected stroke's colours show as chips in the Properties bar |
| **Stabilizer** | Smooths the line as you draw (Settings > Drawing) |

| Pen | What its line is |
| --- | --- |
| **Fine** | Clean, of one width |
| **Pencil** | Grainy as on paper, with a rough edge; darker where you press, broader and fainter when the pen leans |
| **Ink** | A nib: thick across it, thin along it, thicker with pressure or a slow hand |
| **Brush** | Thin to thick by pressure or speed, its ends tapered |
| **Marker**, **Highlighter** | Broad; they darken what is under them on a light canvas (on a dark one they are see-through). The highlighter's tip is flat |
| **Crayon** | Coarse grain and rough edges |
| **Watercolour** | See-through, a little darker at its edges |
| **Dashed** | A line of dashes |

Keep a pen you like with **Save this pen** in [Styles](#styles): click it there to draw with it again, or with strokes selected to give it to them.

### Shapes

**Shapes** (`U`): rectangle, ellipse, line, polygon and star. Sides, points, ratio and per-corner radii stay editable after drawing.

Block in a composition as flat value shapes before painting.

![A landscape thumbnail made of shapes in four greys: sky, sun, two hills and a near ground, the Shape tool's kinds in the Shape chip's options](docs/screenshots/shape-kinds.webp)

| Feature | What it does |
| --- | --- |
| **Ratio** | The *Ratio* field of one selected shape (not a line) gives it another width to height, keeping its area: typed, a preset, or turned on its side |
| **Corners** | Per-corner radii, and *Corner smoothing* that rounds corners continuously |
| **Flip** | The **Flip** chip, or `Shift+H` and `Shift+V`, mirrors shapes and paths as [pictures](#pictures) are: their points, gradients and a speech balloon's tails; a turned one turns the other way. Several selected are mirrored as one |
| **New shapes** | Start with a fill and no outline (a line and an open path get one, or they would not show): set a width, or move the Outline width slider off its left end, to add one |
| **Default ink** | The pen's ink, those lines' and a first outline's is near-black on a light canvas and light on a dark one, chosen when the object is made and stored with it. *Update old ink* (command palette) updates older drawings |

### Paths and nodes

**Paths** (`B`) draw Bézier curves with handles; **Edit nodes** (`N`) edits them.

Refine a combined shape by its nodes: here the claws of the wave crest.

![The wave crest in node editing, the nodes of its claws selected](docs/screenshots/nodes.webp)

| Feature | What it does |
| --- | --- |
| **Handles and snapping** | Each node's handles, snapping to other objects |
| **Several nodes, several paths** | A lasso or a box picks several nodes, across several paths at once |
| **A whole outline** | A double-click in Edit nodes selects a whole closed path with its holes, to move it as one |
| **Split into pieces** | Each outline of a path its own object |
| **Simplify** | Fits a curve to a rough path: fewer nodes, the same shape |
| **Stroke to path** | Turns a stroke into an editable path |

### Combining shapes

The **Shapes** menu of the Actions bar combines the selected shapes.

Build an icon from simple shapes: a wave crest is a circle and a block joined, with circles cut out for the curl and the claws.

![On the left the loose parts, a blue circle and block with cream circles over them; on the right the crest they make once subtracted, the Shapes menu open](docs/screenshots/shapes.webp)

| Operation | What it does |
| --- | --- |
| **Union, Intersect, Subtract, Exclude** | Stay editable until you **Flatten** them (`Ctrl/⌘+E`); *Add to group* and *Remove from group* change what is in it; *Release* takes it apart |
| **Divide**, **Shape builder** | Split overlapping shapes into their regions; the Shape builder merges regions dragged across and deletes them with `Alt` |
| **Fill gaps** | Fills every empty place the selected shapes close in (with the Shape tool's fill, under them); *Fill a gap…* fills the ones you click, one by one. A slit narrower than a few pixels (4 by default, in Settings) counts as closed, and the fill stops at it |
| **Outline stroke** | Turns a line or a pen stroke into one clean shape of its own, with few nodes to edit |
| **Taper** | Gives a line (or a pen stroke, which becomes one) a varying width; it stays editable |

### Masks

The **Masks** menu of the Actions bar: the top object selected cuts or shows the others.

Frame a study in an oval, as a cameo, without cutting the file.

![Random sketch inside an oval clipping mask, its title set in Cormorant Garamond above it, the Masks menu open](docs/screenshots/mask.webp)

| Mask | What it does |
| --- | --- |
| **Clipping mask** | The top shape cuts what else is selected to its outline. It becomes a sheet of its own shape (no fill, its outline stays, named "Mask n") holding the others |
| **Mask by opacity** | The top object shows the others only where it is solid |
| **Mask by brightness** | The top object shows the others where it is light |
| **Painted mask** | Painted in black and white with the Pen |

Masks can be inverted, selected on their own and released. A click on a mask selects it as one unit; a double click goes inside.

### Fill and outline

Paint a sky as a gradient from dusk to dawn colours.

![A rectangle filled with a linear gradient, the fill picker open on its gradient stops](docs/screenshots/fill-gradient.webp)

Make wallpaper of your own drawings: your flowers repeated as a pattern, each copy varied.

![A sheet of flat flowers drawn in canvast and, beside it, a rectangle filled with a wallpaper of its daisy, tulip, lavender and leaf, each copy turned and sized a little differently, the fill picker open](docs/screenshots/fill-objects.webp)

Run a garland of your own motifs along a line, and fill a word with them.

![A sheet of flat flowers drawn in canvast, a curved line whose outline is a garland of its daisy and leaf, one after another along it, and the word SPRING in Bangers, its letters filled with the same flowers](docs/screenshots/fill-along-edge.webp)

| Fill | What it is |
| --- | --- |
| Colour | Solid, from the colour picker |
| Gradient | Linear, radial or angular, with stops you drag on the canvas |
| Picture | A picture of the library |
| **Objects** | Other objects of the canvas repeated over the shape, following those objects live as you change them. A group, or a sheet with what is on it, is one motif, repeated whole. **Background** is a colour under them; **At the edges: Whole tiles** widens the gaps a little so none is cut at the sides of an upright box |

**Select objects** (or a fill's *Fillers*) leaves the canvas free: select as you always do, by a click, Shift, a box, the lasso, `Ctrl`+click or the Layers, and pan and zoom meanwhile; nothing is moved or changed. The Actions bar names what is selected: **Use** (or `Enter`) fills the shape with it. A group or a sheet is one thing, **Use whole**, or each shape in it on its own, **Use separately**. **Cancel** (or `Esc`) leaves the fill as it was. A picture is chosen the same way, one for a fill.

A repeated fill can **vary each copy**:

| Variation | What it does |
| --- | --- |
| Turn | Up to ± an angle, or in whole steps |
| Size, move in its cell | Each copy its own |
| Mirror, leave out | Some copies mirrored, some cells left empty |
| Colours | Each copy in one of up to 12 colours, in place of the object's main one; the shades of it change with it, outlines, eyes and other colours stay |
| Copies of | **The arrangement** (all of them together, as they lie), **Each object** (a group or a sheet is one) or **Each shape** (groups and sheets taken apart) |
| How often | A number for each object: 2 comes twice as often as the others, 0 is left out (a part of a drawing taken apart that should not show) |
| Motif sizes | **All the same**, or **As drawn**: as big beside each other as they are on the canvas (a thin stem stays small beside its petals) |
| Order | Each object on its own (in turn, shuffled, or never side by side with itself, where there are enough of them) or the whole arrangement |
| Overlap | **Never** keeps each copy in its own place, smaller if it must be |
| Seed | The same copies every time; *New seed* gives others |

A fill of objects also has:

| Option | What it does |
| --- | --- |
| Look | A ready-made one to start from: Wallpaper, Scattered, Fabric, Gift wrap, Mirrored tiles, Pinwheel, Stripes, Border, Rings or Kaleidoscope; **Garden** and **Night** come with small copies in the gaps and a colour under them, one the objects can be seen on |
| Grid | In rows, as bricks (rows or columns), **Scattered** (even, with no grid to be seen), **Mirrored** (edges meet), **Pinwheel** (a quarter turn each), **Stripes** (a row of each object), round the middle (**Rings** and **Kaleidoscope**), or **Along edge**: a border just inside the shape, each object turned with it |
| Towards one side | Across the shape they get smaller, fewer or paler, towards the side its angle points to (0° the right, 90° down) |
| Fillers | Small objects in the gaps between the others, under them: in the widest gaps, or between neighbours |
| On resize | The pattern grows with the shape, or keeps its size |
| Make seamless tile | Its smallest repeat as a rectangle in the free room beside the shape: export that, and it repeats edge to edge. Not for a pattern round the middle, along the edge or that changes towards one side, which do not repeat |

Deleting all the objects a fill is made of hides them instead, so the pattern stays; delete them from **Layers** to remove it too.

**Outlines** have a width (the field beside **Outline** in the bar: type it or drag it; also in Outline options), a position (inside, centre, outside), corners, ends, dashes, arrow heads and a sharp-corner limit, and can be a gradient or **objects**: with **Along edge** they follow the line, as high as it is wide, which makes a garland, a chain or a frame. The letters of a text (its colour chip) and the outline of a picture take objects too.

### Linked copies

Draw a character or a logo once and place it many times: **Linked copy** (right click, or the command palette) makes a copy that follows every change to the original.

Draw a character once and place it many times: the copies follow every change to the original.

![A cartoon cat's head drawn once, labelled original, and two linked copies beside it, labelled linked copies: they follow it](docs/screenshots/linked-copies.webp)

| | |
| --- | --- |
| What it is | A box filled with the original, live. Size it, turn it or put it on a sheet as any shape |
| Changing it | Change the original: every copy shows it. A copy itself has no parts to edit |
| Deleting the original | It is hidden instead while a copy needs it, so the copies stay |

### Pattern and guides

The **Pattern** panel (the mountain button) makes vector patterns and composition guides on a sheet or a shape, each with its own settings and seed.

Make an endpaper for a book: a scale pattern made as vectors on a sheet.

![A sheet filled with a scale pattern, the Pattern panel open on the Scales generator](docs/screenshots/pattern.webp)

Read a composition: lay a golden spiral over a study to see where the eye travels.

![Value study with a golden spiral guide over it, the Pattern panel on its Guides tab](docs/screenshots/guides.webp)

| Patterns (38, in six families) | |
| --- | --- |
| Families | Waves, Blobs, Soft, Lines, Tiles, Fields |
| Some of them | Ripple, Tides, Drift, Bubbles, Glow, Grain, Stripes, Halftone, Tiles, Contours, Cells, Flow, Marble, Maze |
| Settings | Counts, sizes, angles, colours, solid or outline, and a background you can hide |
| **Grid** | Square cells, as many rows as columns, a number of rows of its own, or an exact cell size, and says what the settings come to. Its Layout section adds a margin, a frame, shifts, a dash length and an angle |

The **55 guides** start with no background so they sit over your work, on a sheet with no fill (*Background* is still there). Randomize changes a guide's look and keeps what it is. They are real objects, so lock them to keep them from catching clicks.

| Family | Guides |
| --- | --- |
| Proportion | Golden Ratio, Golden Spiral, Fibonacci Grid, Root Rectangles, Modular Scale, Silver Ratio, Paper Sizes, Aspect Ratio Frames |
| Composition | Rule of Thirds, Dynamic Symmetry, Harmonic Armature, Rabatment, Diagonal Grid, Centre and Safe Marks, Golden Triangles, Rule of Odds, Leading Lines, Visual Weight Quadrants |
| Layout | Grid, Column Grid, Modular Grid, Baseline Grid, Van de Graaf Canon, Bleed and Crop Marks, Manuscript Grid, Hierarchical Grid, Bento Grid, Device Frames |
| Perspective | Isometric Grid, Dimetric Grid, Triangle Grid, Perspective, Fisheye Grid, Cabinet and Cavalier, Curvilinear Perspective, Ground Plane, Cube Lattice |
| Geometry | Hex Grid, Polar Grid, Radial Symmetry, Logo Construction Circles, Sacred Circles, Rhombus Grid, Islamic Star Grid, Penrose Tiling, Voronoi Guide, Concentric Polygons, Spirograph Construction |
| Art study | Pixel Grid, Isometric Pixel Grid, Tile and Sprite Sheet, Storyboard Frames, Value Scale, Colour Wheel |

| Using the panel | |
| --- | --- |
| Tabs | **Patterns** and **Guides**; each keeps its last choice, and the panel remembers the tab |
| Where it goes | A selected sheet (the result goes on it) or a closed shape (it becomes the clipping mask that holds the result; its fill and outline come back on *Release*), or a new sheet. With several sheets or shapes selected, it makes one on each |
| Making it | *Generate* makes the result, and every change after that replaces it live. Changes in quick succession, such as dragging a slider, are one undo step; a change after a pause is its own. Undo and redo bring the settings back into the panel and they keep working; if undo removes the whole pattern, *Generate* makes it again |
| Seeds | *Randomize* picks random settings and a new seed (a snowflake on a setting keeps that setting); *New seed* keeps the settings, and says when the seed changes nothing. Type or drag a seed to make a result again. The regular generators (Stripes, Tiles, Halftone and the like) have a *Looseness* setting; at 0 they stay exact. Randomize stays within the usual span; sliders and numbers go far past it (a very high count can make a heavy pattern) |
| Resetting | Double-click a setting's name or slider to reset that one; the Reset button resets them all |
| Afterwards | The result is a group of ordinary editable shapes that remembers its settings. Select it later and the panel shows them; changes replace it in place. Resizing its sheet makes it again to fill the new size (it stretches while you drag) |
| As a style | *Save as a style* keeps a generator with its settings and seed in the Styles panel |

### The colour picker

One colour picker for every colour: fills, outlines, pen strokes, text, gradients' stops.

Match a colour by eye: mix a swatch until it sits beside a colour of the picture.

![Random sketch, color study, a teal swatch beside it, and the colour picker open on the swatch's fill](docs/screenshots/colour-picker.webp)

Pick colours the way you think of them: on a ring and box, a ring and triangle, a circle or sliders.

![A teal square and the colour picker open on its fill, its list of layouts open](docs/screenshots/picker-layouts.webp)

Take a colour from anywhere on the screen, with a magnifier of the pixels under it.

![The colour picker's eyedropper over the background of Random sketch, color study, Ctrl held: the crosshair and the magnifier of the pixels under it, a grey swatch beside it](docs/screenshots/eyedropper.webp)

| Feature | What it does |
| --- | --- |
| **Models** | Chosen in the list at the start of the bar: OKHSL, OKHSV or OKLCH (CSS `oklch()`'s own lightness, chroma and hue), made so equal steps look equal; or the classic HSV, HSL, HSI and HSY' of painting programs (HSY' weighs each channel by how light it looks). Each model in the list has a few words after its name, and resting the pointer on it says what it is good for; the letters beside the sliders are the model's own (HSY' shows H, S and Y) |
| **Layouts** | *Wheel and square* (a hue wheel round a square), *Wheel and triangle* (the hue at full strength, white and black at its corners), *Colour disc* (the hue round it, the saturation out from its middle, the lightness on a slider), *Square and slider* (a square with a hue slider; in a panel it fills the room it has, as wide and tall as the panel allows) and *Sliders* |
| **Sliders** | The button beside the layout shows the three sliders under any shape (the wheel's square, the triangle, the disc), each with its number |
| **Turning** | Drag inside the ring, round the square or the triangle (a quiet circle shows where), to turn it; hold `Ctrl` and drag the ring (or the disc) to turn the hues round it; `Shift` turns in steps of 15°. A double-click there, or the round arrow in the corner, sets them upright again. The picker keeps the turns for next time |
| **Text** | The colour as hex or another format |
| **Eyedropper** | The picker's own, on every system (none from the browser or the desktop is needed): a crosshair, the colour under it beside it, a magnifier of the pixels while `Ctrl` is held; a click takes the colour, `Esc` or a right click leaves. On the desktop app it picks from the whole window; in a browser from what is drawn (the canvas, pictures and videos), the bars and panels not included |
| **Slider channel** | For *Square and slider* and *Colour disc*: which channel the slider sets, the other two on the shape (the hue across the square and the value up it, with the saturation on the slider, and so on; the disc's angle is always the hue). In the settings, kept for next time |
| **Square kind** | For *Wheel and square* and *Square and slider* with the hue on the ring or slider: **Saturation and value**, or **Tints and shades**, whose top edge runs from white to the colour and bottom edge from black to it. Only for OKHSV and HSV, which have a value channel |
| **Settings** | The cog at the end of the picker's bar shows its settings in the picker's place (the cog again goes back): the eyedropper's **Radius** (1 to 900 px: the pixels within it are mixed, each by how opaque it is), **Blend** (0 to 100 %: that much of the sample goes into the current colour) and **Update colour** (off: a sample leaves the colour as it is). The picker keeps them for next time |
| **Recent** and **saved** colours | As in any picker |
| **Numbers** | Change by dragging the field left or right: the value follows the pointer at once, a step every few pixels, and is saved as one undo step when you let go, and what floats round the field stays in place until you let go; with `Shift` they snap to round steps worked out from the range (steps of 5 for 0–100, 10 for 0–255), or move ten times faster when the range is long or open |
| **Copy and paste** | A long press (or right click) on a swatch or saved gradient copies it without choosing it. Copying the hex field includes the `#`; pasting one drops it |
| **Pasting CSS** | With shapes selected, a pasted CSS colour (hex, `rgb()`, `hsl()`, `oklch()` and the other notations, or a name such as `rebeccapurple`) or gradient (`linear-gradient(...)`, `radial-gradient(...)`, `conic-gradient(...)`) becomes their fill |
| **Colour chips** | The colours of a selected pen stroke, or of several selected objects, show as chips in the Properties bar; changing a chip changes that colour everywhere it is used |

### Styles

The **Styles** panel keeps saved looks that objects stay linked to: change the style and every object painted with it follows.

Take the colours of a reference as a palette to paint with.

![Take me back to November, NFT and, in the Styles panel, a palette of its main colours made from the picture](docs/screenshots/palette.webp)

Keep one drawing in day and night: a saved colour with a value of its own in a mode, and a sheet set to that mode.

![The same street on two sheets drawn with four saved colours, labelled Day and Night, the second sheet set to the Night mode, where each colour shows its night value; the Styles panel on its Colours](docs/screenshots/styles-modes.webp)

See what follows a style before you change it: each card says how many items use it, and where.

![Take me back to November, NFT, a palette made from it in the Styles panel, and three circles painted with its colours](docs/screenshots/styles-usage.webp)

| Kind | What it keeps |
| --- | --- |
| Colours, gradients | Linked: objects painted with one follow when it changes; a change by hand, or **Detach** beside its name at the top of the fill or outline picker, unlinks it |
| Palettes | Each colour is linked as a saved colour is, wherever it stands in the palette. *Palette from colour* builds harmonies; a palette can be taken from a picture. Imported and exported as `.gpl`, `.ase`, `.aco` and `.ggr` files |
| Text styles | Size, alignment, spacing, colour |
| Pens | A pen with its size, colour, taper and shake. Linked: the strokes given one follow it when it changes |
| Adjustments | A whole Adjust stack |
| Patterns | A generator with its settings and seed: clicking its card puts it back in the Pattern panel and makes it on what is selected (on each of several selected shapes) |
| Speech balloons | Size, tails, paint and the look of the text; goes on the selected balloons when you click its card. Not linked: changing the style later does not change them |
| Layouts | A sheet's auto layout: see [Auto layout](#auto-layout) |
| 3D line styles | The line art of a 3D view: see [Line art of a 3D model](#line-art-of-a-3d-model) |
| Custom ratios | See [Sheets](#sheets) |
| Export presets | See [Export…](#export) |

| Using the panel | |
| --- | --- |
| Kinds | The button at its top lists the kinds, each with how many there are; one kind shows at a time |
| Keeping | In the workspace, for all its canvases, as many as you like; they go with a backup. A name another style of the kind has is numbered |
| Modes | A style can have another value in a mode, such as *Night*: choose or name one in **Values in**, and what you change then is that mode's. A sheet's **Mode**, in its options, shows everything on it in that mode, and back, with nothing painted by hand; another sheet keeps its own |
| Folders | A name such as *Night/Sky* puts *Sky* in a folder, *Night*, which folds |
| Where it is used | Each card says how many items follow it, and on how many canvases; **Select its items** in its More menu selects those of this canvas. Changing one that other canvases use asks first |
| Copy | A colour, gradient or palette card with a long press or right click (a palette as CSS variables; a colour inside an opened palette as hex), or *Copy hex* / *Copy as CSS* in its More menu. A long press copies without applying |
| Paste | CSS (a colour in any notation, or a gradient) with the pointer over the panel or nothing selected: saved as a new style |
| Gradients | *Randomize*, and a **gradient map** for pictures |

### Own brushes and symmetry

Paint a hedge with one leaf, a wall with one brick, a hem with one stitch; or draw a mandala one line at a time.

Paint a hedge with one leaf: a leaf you drew once, made into a brush and painted along a line.

![A sheet of flat flowers drawn in canvast and, beside it, a hedge of turned and varied leaves painted along one line with a brush made from its leaf](docs/screenshots/own-brush.webp)

Draw a mandala one line at a time: one petal repeated eight times round its middle, mirrored too.

![A mandala of sixteen golden petal outlines round one point, made from one petal repeated eight times and mirrored, on a dark canvas](docs/screenshots/symmetry.webp)

| | |
| --- | --- |
| Make a brush | Select its items (up to 60 shapes, strokes, texts or pictures) and choose **Make a brush** in the Path tools of the Actions bar. It is kept in [Styles](#styles), under Brushes |
| Draw with it | Click it in Styles, then draw with the Pen: it is set along your line, ten times as large as the pen's size, smaller where you press lightly. Choose a pen to go back |
| Its options | In the Pen's options while it is in use: the spacing, how far it scatters, turns by chance, how much sizes and opacities differ, and whether it turns with the line |
| How light it is | A brush of one plain shape makes one item for each colour, however long the line; others make a group of copies |
| **Symmetry** | In the options of the Pen, the Shapes and the Path: a mirror, two to twelve turns, or both. What you draw is there in every place at once, one undo step; the lines show its middle, where the middle of the view was when you turned it on |

### Bend, warp and smudge

Wrap a label round a cup, push a fold into a sleeve, soften the edge of a shadow. The **Reshape** tool (`R`) works by hand:

Wrap a label round a jar: the flat label bent into an arc.

![A jar drawn with shapes and, beside it, its yellow HONEY label bent into an arc, the Path tools menu open](docs/screenshots/reshape-warp.webp)

Soften the edge of a shadow by hand with the Reshape tool.

![A still life of a ball and a box on a table, the edge of the shadow under them softened and smudged with the Reshape tool, its modes in the bar](docs/screenshots/reshape-smudge.webp)

| Reshape by | What a drag does |
| --- | --- |
| **Push** | Moves the part of the shapes under its round brush; with something selected, only that |
| **Warp grid** | Drags one of the points of a grid over the selection; what is between them follows smoothly |
| **Perspective** | Drags the corners, the sides or the vanishing points of the selection: [Perspective](#perspective) |
| **Smudge** | Pulls the colours along, as a finger in wet paint |
| **Soften** | Blurs what the brush goes over |

| In the Path tools | What it does |
| --- | --- |
| **Bend down**, **Bend up** | The selected as one arc |
| **Bend along** | With one open line among the selected: the others are laid along it |
| **Perspective** | By hand, or begun as a wall, a floor or a ceiling that goes away from you: [Perspective](#perspective) |

Shapes and strokes stay shapes. A text becomes the shapes of its letters. A picture becomes a new one, and the one it was is kept hidden under it. A smudge is a picture over what it was made from, which stays as it is.

#### Perspective

Lay a sign, a window or a poster on a wall you have drawn. A grid over the selection shows the plane, and the items follow as you drag.

Lay a poster on a wall you have drawn: the grid shows the plane, and the poster follows its corners.

![A wall drawn going away to the right and a yellow poster, FIRST SNOW, laid onto it with Perspective begun as a wall: the grid over it, its corners, sides and vanishing points to drag, and Apply](docs/screenshots/perspective.webp)

| Drag | What it does |
| --- | --- |
| A corner | Puts it where you want it. `Shift`: the corner beside it goes the other way, so the plane stays even |
| The middle of a side | Moves the whole side |
| A vanishing point | The round mark where two dashed lines meet: the near side stays, the far one follows, so both sides point at it |
| Inside | Moves all of it |

| | |
| --- | --- |
| Apply | `Enter`, the tick in the bar, a click elsewhere or another tool: one undo step |
| Leave it | `Esc`, or the cross in the bar |
| `Ctrl+Z` while you drag | Takes back the last drag |
| With a perspective guide | The sides and points snap to the vanishing points of a **Perspective** or **Ground Plane** [guide](#pattern-and-guides) on the canvas. `Ctrl`, or the magnet off: no snapping |
| Lines to a guide's point | Draw a line or a Path with `Shift` towards a vanishing point of the guide, or away from it, and it goes exactly there |

### From a picture to a drawing

Start from a photo: block in its colours, take its contours as a sketch, or cut out its subject. Select a picture and choose **Trace** in the Actions bar.

Start from a study: block in its colours as flat shapes, or take its contours as a sketch.

![Yellow fruit, color study beside two traces of it: its colours as flat shapes, and its contours as lines](docs/screenshots/trace.webp)

| | |
| --- | --- |
| **Colour shapes** | Flat shapes, one for each main colour |
| **Contour lines** | Its edges as one line drawing |
| **Subject outline** | What stands in the middle of it, as a closed path of few nodes, to fill or to mask with |
| **Mesh from below** | In the Path tools, for a shape over a picture: filled with a soft mesh of the colours under it |

### Light and print looks

Light a drawing from one lamp, and give a picture the look of print.

![On the left a ball and a box lit from the upper left, each with a matching shadow; on the right Random sketch, color study printed as halftone dots](docs/screenshots/light-print.webp)

| In the Path tools | What it does |
| --- | --- |
| **Light the drawing** | A lamp at the upper left of the selected, which get shadows away from it. Move the item named *Light* and run it again: the shadows follow |
| **Print look** | Halftone dots, hatching, film grain or inks a little apart, as a picture over the selected |
| **Blink an item** | The selected comes and goes, to compare a drawing with the reference over it; choose it again to stop |

### More vector tools

Set words along a curve.

![The words Text along a curve set along a curved line, the Path tools menu open](docs/screenshots/path-tools.webp)

Recolour a drawing from a palette, and offset a path for a sticker's edge.

![A cartoon cat's head and a copy recoloured in blue, cream and navy beside it, the Path tools menu open](docs/screenshots/vector-tools.webp)

| Tool | What it does |
| --- | --- |
| **Offset a path** | A copy larger or smaller all round, by px: a border, a hem, a sticker's rim |
| **Recolour a drawing** | In the colours of a saved palette, its shades and gradients kept lighter and darker as they were |
| **Set line widths** | Wider and thinner along a line; the line becomes a shape |
| **Vector networks** | Paths that meet at vertices, with the regions between them filled. Edges are split where they cross. With the network selected, a click inside a region picks it, and **Fill** then colours that region alone |
| **Initial state** | *Set*, *Update* and *Reset to initial* remember a shape's geometry (and, by default, its fill and outline) so you can experiment and go back. *Apply rotation* makes a shape's current turn its new zero |
| **Eraser** (`E`) | Removes whole objects (optionally whole groups), or trims strokes in scissors mode |
| **SVG in** | Paste SVG text to get editable paths: gradients (including a radial one sized by its own transform, and an angular one written as a CSS conic gradient box), dashes, transforms, `<use>`, symbols and clip paths, which become clipping masks. Or make a vector copy of an SVG picture |
| **SVG out** | Export shapes as SVG, copy them as SVG text (*Copy the selection as SVG*, in the right-click menu), or save them to the library as an SVG picture |

---

## Painting

Paint with pixels in a view of its own, with brushes that follow the pen and paint that mixes; the painting is kept in the Library and goes on a canvas as a picture.

Its first implementation is based on [Krita](https://krita.org), the free painting program: its tools, brushes, panels and keys follow Krita's, and its default brushes are Krita's own (see [Licence](#licence)). Where this manual says "the original's", it means Krita's.

| Section | What is in it |
| --- | --- |
| [The Painting view](#the-painting-view) | Its tab, a new painting ready at once, the bar, moving and turning the view, its panels |
| [Painting brushes](#painting-brushes) | Krita's default brushes, size, opacity, each brush's pressure, the eraser on any brush, the stabilizer and the pressure curve |
| [Brush files](#brush-files) | Brush presets, bundles, tips and patterns brought in, kept in a resource folder of the Library |
| [Painting layers](#painting-layers) | Paint, vector, fill, filter, clone and file layers, groups, masks, blend modes, locks, merging, finding |
| [Painting selections](#painting-selections) | Rectangle, ellipse and freehand selections, Select opaque, adding and taking away; the Select menu's grow, shrink, border, feather and smooth; the selection bar; Crop to selection |
| [Painting filters](#painting-filters) | The Filter menu: adjustments, artistic effects, blurs, colours, edges, emboss, sharpening, maps and more, previewed as you set them; filter masks |
| [Quick keys](#quick-keys) | Pies under the pointer, keys that cycle, keys held for a moment, keys that change a value as the pointer moves, the rotation dial, panels under the pointer |
| [Checkpoints](#checkpoints) | A layer kept as it is, to go back to |
| [Timelapse](#timelapse) | A small picture every few strokes, played back, as a GIF or a video |
| [Saving paintings](#saving-paintings) | OpenRaster files in the Library and on a canvas |
| [Painting settings](#painting-settings) | General, Cursor, Tablet, Canvas input, Display, Colour and Quick keys; all kept with the workspace |

### The Painting view

Paint a study with pixels, your references beside it in a Pins window.

![The Painting view: Yellow fruit, color study open, construction lines in blue over its two pears on layers of their own, the toolbox on the left, the Colour, Brushes and Layers panels on the right](docs/screenshots/painting.webp)

| | |
| --- | --- |
| Open it | The **Painting** tab at the top left, beside Library and Notes. The first time, a new painting is ready at once: the paper, one layer to paint on and a brush |
| A new painting | **New painting** on its bar or the start page (`Ctrl`+`N` in the desktop app) opens **New Document**, on what you made last (or on the clipboard's picture, when one is there). The link after **Width** keeps the width and height together: changed, the other side follows at the ratio they had when linked. **Create** makes the painting; **Close** makes nothing. A painting made without the window (by an agent, with its size given) is 72 ppi, the size and paper colour of Settings › Painting |
| Presets | Tabs over a grid of cards, each a page of its shape with its name and size (*W × H unit @ ppi*); a click on a card sets the details. **Recent**: the clipboard's picture (*Clipboard*) and the last 20 documents made (*Default Size* and *HDTV 1080p* before any), with **Delete** (the size picked) and **Clear** (all of them). **Saved**: the presets you kept, with **Delete** (Create is greyed while it is empty). **Photo**, **Print** (Letter to Tabloid, A3 to A6, B3 to B5, C4 to C6, DL), **Art & Illustration**, **Web**, **Mobile** and **Film & Video**: sizes up to 8K |
| Preset Details | **Name** (the painting's title and file name; none: *Painting* and the time) and **Save Preset** beside it, which asks a **Preset Name** (*Saved 1* at first) in place of the details and keeps it in Saved. **Width** and **Height** (16 to 8192 px) in **Size unit** (pixels, inches, centimeters, millimeters, points, picas), **Orientation**, **Resolution** (300 at first) in pixels per inch or centimeter; the colour mode and depth (RGB Colour, 8 bit), the size and about how much memory it takes; **Background Contents**: White, Black, Background Colour (the painting's), Transparent or Custom… with its swatch |
| Advanced Options | Folded at first: the colour profile (sRGB), **Layers** (how many, the background layer counted), **Background** *As first layer* (a layer filled with the colour) or *As canvas colour* (the colour under every layer, no layer for it) and **Description** (kept in its Document Information) |

![The New Document window on its Print tab, the A4 preset picked, its name, width, height and resolution under Preset Details](docs/screenshots/painting-new.webp)

| | |
| --- | --- |
| The bar | New, Open, Save and Place on canvas; Undo and Redo; **Edit**, **Image**, **Select**, **Filter** and **View**; the gradient; the brush's blending mode (a preset paints by its own mode, any of a layer's, as the Adjust presets' Colour Dodge) and the eraser; opacity and size. The tools are in the Toolbox panel |
| Tabs | Each open painting has a tab under the bar (one alone too: its × closes it), with its own layers and undo; a * after its name says it has changes not saved, and closing it then asks first; undoing back to where it was saved or opened takes the * away again |
| Start page | With no painting open: the start page alone (no tools, panels, options or status; New and Open on the bar), with **New painting**, **Open painting**, and the paintings opened lately, one press to open again. With **Reopen last painting** off ([Painting settings](#painting-settings)), the painting tool always starts here |
| Opening a file | A notice at the bottom shows the file's name, the step (reading the file, each layer of a `.kra` or `.ora` as *layer 3 of 12*, drawing the picture) and how far it is, counted from the layers and the picture's bands; after 3 seconds it shows the time passed too. It closes by itself when the painting is ready. On a `.kra` or `.ora` its **Cancel** stops the opening between two layers: nothing is opened or changed |
| The status bar | Under the painting (View › **Show Status Bar** hides it or shows it again): the brush's name; the painting's size and the memory it takes (its tooltip: the layers and the picture put together); the view's angle (type it, drag its dial, `Ctrl` for 15° steps, double-click it to put it upright, or right-click for the flips and **Reset angle**); the zoom (type it or pick a level, Fit page, width or height, or its slider) |
| Move and zoom | `Space` and drag, or the middle button, moves the view (the hand closes while it drags). `+` or `=` and `-`, and each notch of the wheel, zoom a level in or out where the pointer is, through the levels 50 %, 66.7 %, 100 %, 133 %, 200 % and so on, from where the painting's shorter side is 100 px to 9000 %; a touchpad's pinch zooms smoothly. `Ctrl`+`Space` (or `Ctrl` and the middle button) and drag up or down zooms smoothly at the point pressed, twice as close for every 100 px; with `Alt` too, a level every 50 px. Each way shows its own cursor while held. On a touch screen two fingers move, pinch and turn it, and a quick tap with two fingers undoes |
| Crop tool | In the Toolbox (`C`): drag a rectangle over the painting; what is outside it darkens. Drag a handle on its corners or sides to change it, or inside it to move it. A double-click, `Enter` or **Crop** in the options bar crops; `Escape` lets the rectangle go. Options bar: its **X**, **Y**, **Width**, **Height** and **Ratio**, each of the last three with a lock that keeps it; **Centre** grows it from its middle; **Grow** lets it go past the painting's edges (what is past them is empty); **Applies to** the whole image or only the layer (cleared outside it; a group, clone or file layer is cropped with the image); **Decoration** shows thirds, fifths, a passport photo's lines or a crosshair over it. With a selection, the tool starts on the selection's box. Right-click for its menu: Crop, Centre, Grow and the locks. After a crop, a click with no rectangle undoes it and shows its rectangle again to change |
| Bezier curve tool | In the Toolbox: a click adds a corner; press and drag to pull the new point's handles both ways (`Alt` pulls only the one after it). A double-click, `Enter` or `Shift`+click ends the curve where the last click put it; a click on the first point closes it (`Shift`+click there closes it at once); the right button takes the last point back; `Escape` lets it go. The curve is painted as the options bar says: **Fill** (none, or the foreground or background colour; an open curve is filled too) and **Outline** (none, the brush, or the brush in the background colour); **Autosmooth curve** gives each corner handles toward its neighbours; **Activate angle snap** snaps the line from the last point to steps of **Angle** degrees, until a point has handles |
| Freehand path tool | In the Toolbox: draw a line freehand; when you let go it is made into a path and painted as the options bar says (**Fill** and **Outline**, as the Bezier curve's). `Shift` held as you let go closes it. **Precision**: **Curve** fits curves to the line, straying at most **Exactness** px (**Optimize** first drops points along nearly straight runs); **Raw** keeps it as drawn (**Optimize** the same); **Straight** joins runs that turn less than **Combine angle** degrees into straight lines |
| Dynamic brush tool | In the Toolbox: paints with the brush, its stroke following a weight that the pointer pulls along, so lines overshoot and round off their corners. Options bar: **Mass** (heavier follows more slowly) and **Drag** (more slows it down sooner). It smooths the line as the freehand brush does at first, whatever the freehand brush's own smoothing is set to |
| Multibrush tool | In the Toolbox (`Q`): paints with the brush, and paints each stroke again round an origin (the painting's middle at first) as one undo step. Options bar: **Type**: **Symmetry** (the stroke turned round the origin, one for each of the **Brushes**), **Mirror** (across the origin's **Horizontal** and/or **Vertical** axis), **Translate** (copies scattered within the **Radius** of the stroke), **Snowflake** (symmetry with every other copy mirrored), **Copy Translate** (a copy at each point added) or **Copy Translate at Intervals** (copies every **Interval X** and **Interval Y** px across the painting or the selection, 50 at most; the link keeps the two in proportion); **Show Origin** draws the origin and its axes; **Rotation** turns the axes; the freehand brush's smoothing below. In the options bar's **Actions**: **Move origin** (the next press, or a drag, places it), **Reset origin**, and for Copy Translate **Add subbrushes** (clicks add points; `Shift` and drag moves the origin) and **Remove all subbrushes** |
| Mirror painting | The **Horizontal Mirror Tool** and **Vertical Mirror Tool** on the bar paint each stroke again mirrored across a line down the painting, one across it, or both (across where they cross too), with the brush and the line, shape and Multibrush tools; one undo step. Each line shows dashed across the view, at the canvas centre at first; drag its round handle to move it (to the half pixel). The arrow beside each button: **Hide Mirror X Line** (it still mirrors), **Lock X Line** (no handle) and **Move to Canvas Centre X** (Y for the other) |
| Wrap around | **Wrap Around Mode** (`Shift`+`W`, the button beside the mirror buttons, or the View menu) shows the painting repeated round itself, and a stroke or shape that goes past an edge comes in at the other: for patterns that tile. View › **Wrap Around Mode Direction**: both directions, horizontally or vertically. While it is on the view is drawn without the graphics card |
| Assistant tool | In the Toolbox, above the Measure tool: guides on the painting that strokes can snap to. Choose the kind in the options bar (**Add**: **2 Point Perspective**, **Concentric Ellipse**, **Curvilinear Perspective**, **Ellipse**, **Fish Eye Point**, **Infinite Ruler**, **Parallel Ruler**, **Perspective**, **Perspective Ellipse**, **Ruler**, **Spline** or **Vanishing Point**), then click to place its first handle; the pointer carries the next handle and each click places one (`Escape` drops it). A **Ruler** is a segment, an **Infinite Ruler** its whole line, a **Parallel Ruler** gives lines parallel to it, and a **Vanishing Point** (one click) gives lines through it, with its reference lines every **Density** degrees and four side handles to line it up with the picture. An **Ellipse** takes three clicks (the two ends of an axis, then a point on it) and strokes follow its edge; a **Concentric Ellipse** gives the ellipses inside and outside it that pass where a stroke begins; a **Fish Eye Point** gives the curved lines of a fish-eye view through its axis' ends. A **Spline** takes four clicks (its two ends, then a handle for each) and strokes follow its curve. A **Perspective** takes four clicks, its corners, and draws a grid of **Subdivisions** lines each way (8 to start with) with its vanishing points marked; a stroke that begins inside it keeps to the grid line through its start, across or along, whichever is nearer the pointer. Its corners in an impossible shape (bent inward, or in a line) draw in red and give no grid. Drag the middle of a side out to draw the next grid on from that side, sharing its two corners. A **2 Point Perspective** takes three clicks: its two vanishing points, then its centre of vision (put between them if it is not); it draws its horizon and a grid toward both vanishing points that fades out near the horizon (**Density** sets how close its lines are), and strokes go toward whichever vanishing point is nearer the pointer, or straight up and down with **Enable vertical ruler**. Its eight side handles line it up with the picture: the outer ones move its vanishing points. A **Curvilinear Perspective** takes two clicks, its vanishing points, and strokes follow the circle through both of them and where the stroke began; it draws only while its snapping is on. A **Perspective Ellipse** takes four clicks, the corners of a square seen in perspective, and strokes follow the ellipse that touches the middles of its sides (a circle in that perspective). Dragging a vanishing point with `Ctrl` keeps its distortion, with `Ctrl`+`Shift` the balance of its left and right, and with `Alt` its horizon, the other vanishing point moving to fit. Lines from the Line tool do not snap to a Fish Eye Point, a Spline, a Curvilinear Perspective or a Perspective Ellipse. **Limit assistant to area** adds two corners of an area it works in (a vanishing point, a parallel ruler, a 2 point perspective). Drag a handle to move it; with a key held it moves in 15° steps from its partner (a perspective's corner from its neighbour across the top or bottom; an ellipse's third handle stays at its distance, going round). Each assistant has a small editor beside it: **Move** (drag it; `Shift` for 45° steps), **Snapping** on or off, **Lock**, **Duplicate** and **Delete**, and its grip drags the editor; **Control Widget Options** chooses which of these show. A ruler can have **Subdivisions** and **Minor Subdivisions** marked along it, and a **Fixed Length** (its first handle then moves it and its second turns it). **Global colour** sets the assistants' opacity and colour (the swatch beside it); **Custom colour** gives the assistant picked its own. The bin at the bottom deletes them all. Placing, moving and deleting are undone; the assistants are saved with the painting. **Show Painting Assistants** and **Show Assistant Previews** are in the **View** menu on the bar, with **Show Reference Images**. **Save assistants** in the options bar keeps them as an assistants file (`.paintingassistant`) in the Library; **Load assistants** adds those of such a file chosen in the Library, one step to undo |
| Measure tool | In the Toolbox: drag a line; the options bar shows its **Distance** in the **Unit** chosen under it (millimetres, centimetres, decimetres, inches, pica, cicero, points or pixels, by the painting's resolution) and its **Angle** from across (0 to 90°), and the message line repeats them as you drag. `Shift` keeps the line to 15° steps; `Alt` moves the whole line; pressing `Ctrl` while dragging makes the line as it is then the one the angle is measured from. The line and its angle's arc stay until the next drag |
| Reference Images tool | In the Toolbox, after the Measure tool: pictures over the painting that are not part of it, to paint from. The buttons in the options bar add one: **Add Reference Image From File** (a picture of the library), **Paste Reference Image From System Clipboard**, **Create Reference Image from Active Layer** and **Create Reference Image from Visible Canvas** (their pixels, cut to what is there); a new one goes at the painting's top left at its own size, not picked. Click one to pick it (`Shift` adds or takes away, `Ctrl` picks the next one under it); drag on empty space to pick with a rectangle (to the right: those wholly inside; to the left: those it touches; `Ctrl` moves the rectangle). Drag a picked one to move it (`Shift` along one axis), its handles to size it (`Alt` from the middle; it keeps its shape while **Keep aspect ratio** is on, or with `Shift`), the round handle above it or just outside a corner to turn it, as anything selected on the canvas, its box and handles in the same look (`Shift` in 15° steps of its own angle; the keys are the canvas's, for every selection box; the right button turns it round the hot point, which `Ctrl`+click on a handle sets; a double-click on the round handle turns it straight again) and just outside a side's middle to slant it. Moved or sized, the point dragged snaps as the shape tools' does (**Snap To** in **View**); `Ctrl` while dragging: no snapping. A tag beside the pointer says what the handle under it does. The arrow keys move the picked by 5 px (`Shift` 50, `Alt` 1). While the tool is in use it takes the painting's keys for its images: **Select All** (`Ctrl`+`A`) picks every reference image and **Deselect** (`Ctrl`+`Shift`+`A`) none, **Cut** and **Copy** (`Ctrl`+`X`, `Ctrl`+`C`) put the first picked image on the clipboard, **Paste** (`Ctrl`+`V`) adds the clipboard's picture as a reference image, and `Delete` or `Backspace` takes the picked away (with none picked, nothing happens to the painting); a key changed in Settings › Shortcuts goes to the tool too. `Escape` lets a drag go back where it began, or else lets the picked go. The right button's menu has **Transform** (Rotate 90° CW, Rotate 90° CCW, Rotate 180°, Mirror Horizontally, Mirror Vertically, Reset Transformations), **Cut**, **Copy**, **Paste**, **Bring to Front**, **Raise**, **Lower** and **Send to Back**. Options for the picked: **Opacity**, **Saturation**, **Keep aspect ratio**, and **Save Location**: **Embed in File** keeps the picture in the painting's file, **Link to Image** only names its library picture (for one added from the library). **Delete Selected Reference Images** and **Delete all Reference Images** are at the bottom. Each change is undone; they are saved with the painting. **Show Reference Images** in the **View** menu shows or hides them. **Save references** keeps them all as a reference images file (`.krf`, each picture inside it) in the Library; **Load references** adds those of such a file chosen in the Library, one step to undo (a picture the file only links to cannot be read and is named in a message) |
| Move tool | In the Toolbox (`T`): drag to move the active layer, its masks with it (a group: every layer and mask in it); a mask picked in the Layers panel moves alone, and what the move uncovers in it keeps its colour outside (white for a mask made over everything, black for one made from a selection). With a selection only the selected pixels move, and the selection with them. A clone layer or a file layer moves where it shows its picture (a clone of a layer that moves with it follows that layer). One undo step. A paint layer keeps what it moves past the painting's edge, and moving it back brings it back (a `.kra` file keeps it too). A locked layer stays where it is, and so does all a locked group holds. It catches equal spacing as a move on the canvas does ([Arranging and snapping](#arranging-and-snapping)): its pixels (or the selected part) land where their gap to the layer beside them in the row matches a gap between two other layers there, or in the middle between two, in whole pixels; only the layers seen count (paint, vector and clone layers, the painting's edges aside), and `Ctrl` while dragging turns it off. With the selection's own row picked (**Show Global Selection Mask** in the Select menu), it moves the selection itself, and the Transform tool transforms it |
| Transform tool | In the Toolbox (`Ctrl`+`T`): a box goes round the layer's paint (all of it, pixels kept past the painting's edge too), or, with a selection, round the selection itself (its marching ants hide while you transform, and the selection moves with the picture when you keep it). The layer's masks are transformed with it (a group: every layer and mask in it), and a mask picked alone is transformed alone; a colourize mask, a file layer or a clone layer cannot be (use a transform mask on a file or clone layer). With a transform mask picked, the box goes round what its layer shows and starts from the mask's move as it is; what you do is kept in the mask, the layer's pixels untouched (Free and Perspective). Drag inside it to move it (`Shift` keeps to one direction), outside it or by its round handle to turn it (`Shift` in 15° steps of its own angle, the canvas's keys; its box and handles are canvast's one look), a corner or a side's handle to scale it (`Shift` keeps its proportions), along a side between handles to slant it, and the dot in its middle to move the point it turns round. Moving, scaling and that dot snap as the shape tools do (**Snap To** in **View**), and a move of the whole picture (in Free and in Perspective) also catches equal spacing with the layers seen beside it, as the Move tool does; `Ctrl` while dragging: no snapping. Scaling keeps the opposite side where it is; `Alt` scales round that point instead (**Around pivot** in the options bar swaps the two). The painting shows the change as you go; `Enter`, **Apply** in the options bar, or picking another tool keeps it as one undo step, and so does anything else that changes the painting meanwhile (deleting the layer, a filter, another painting shown), so nothing is lost; `Escape` or **Reset** takes it back, and a second `Escape` lets the box go. `Ctrl` and a drag turns it in space, seen from a camera above it: up and down about X, across about Y (the point it turns round stays put). Options bar: **Pivot point** (a corner, a side's middle or the middle), **Position X** and **Y**, **Rotation X** and **Rotation Y** (its turn in space), **Rotation**, **Camera height** (how far above the picture the camera is: lower makes a turn in space look deeper), **Width** and **Height** (in %), **Keep Aspect Ratio**, **Shear X** and **Y**. **Mode** (in the options bar and at the top of its right-click menu): **Free**, **Perspective**, **Warp**, **Cage**, **Liquify** or **Mesh**. **Perspective**: drag a corner to where it goes, a side's middle to move that side, inside the box to move it, or a red vanishing point to move the far side along its lines; a drag that would fold the box is not taken. What was done in Free becomes the perspective's start, and Free's handles afterwards work inside the perspective. **Warp** bends the paint by points: drag a point and the paint near it follows; `Ctrl`+click picks several points to move together; drag inside the points' box to move them all (or the picked ones), outside to turn them, and with `Ctrl` outside to scale them. Its options: **Warp type** (Default (Affine), Strong (Rigid), Strongest (Similitude): how stiffly the paint keeps its shape), **Anchor Strength** (how far each point's pull reaches), and **Anchor Points**: **Subdivide** (a grid of that many points a side) or **Draw** (click to place points, then **Lock Points** in the options bar to start bending; **Clear Points** to start again). **Cage** bends only what is inside a cage: click three points or more round part of the paint and click the first again to close it, then drag its points (as Warp's: `Ctrl`+click picks several, inside moves them all, outside turns or with `Ctrl` scales them); what was inside follows, and the rest of the layer stays. Its options: **Cage** (once it has three points: **Add/Edit Anchor Points** to move the cage itself, or **Deform Selection** to bend), **Preview granularity** and **Real granularity** (the grid's step in px while dragging and when kept: smaller is finer and slower). **Liquify** bends the paint with a brush as you stroke: its **Brush mode** **Move** pushes the paint along the stroke, **Rotate** swirls it, **Scale** grows it from the brush (**Reverse**: shrinks), **Offset** pushes it sideways, and **Undo** brings it back to where it was. **Size** (also `Shift` and a drag sideways), **Amount**, **Spacing** between its dabs, **Size pressure** and **Amount pressure** for a pen, **Reverse** (or hold `Ctrl` while stroking), and **Build mode**: **Build Up** keeps adding as you go over a place, **Wash** stops at the stroke's own limit, reached at its **Flow**. Each brush mode keeps its own settings. **Mesh** bends the paint with a grid of patches whose sides are curves: drag a node (its handles go with it), a handle to curve the sides beside it, a side to curve it, or inside a patch to pull that part along; `Shift` on a border node drags its whole line, `Ctrl`+click picks several nodes to move together, `Alt`+click on a side adds a line there and on a border node moves its line (or takes it away when clicked far off); outside the mesh, drag to turn it, with `Shift` to move it and with `Ctrl` to scale it (the picked nodes, when there are several). Its options: **Columns** and **Rows** (patches across and down, the shape kept), **Show handles**, **Lock handles symmetrically** (a handle turns its opposite with it; `Shift` swaps) and **Scale handles proportionally** (a moved node scales the handles of its sides). Going into or out of Warp, Cage, Liquify or Mesh starts the transform again. Right-click for its menu: Free, Perspective, Warp, Cage, Liquify, Mesh, then in Free Mirror Horizontal and Vertical, Rotate 90 degrees either way and Keep Aspect Ratio, then Apply and Reset |
| Zoom tool | In the Toolbox: a click zooms in a level where you click, the right button (or its **Zoom out** mode in the options bar) out; drag a box and the view zooms so that the box fills it |
| Edit menu | **Edit** on the bar: **Cut** (`Ctrl`+`X`) and **Copy** (`Ctrl`+`C`) take the selected pixels of the picked layers, their soft edge kept (of a mask picked, its greys, pasted as a layer; a cut hides the mask there); **Cut (sharp)** and **Copy (sharp)** make the edge so that the piece laid back over its place leaves no seam; with nothing selected, Cut and Copy take the layers themselves. **Copy merged** (`Ctrl`+`Shift`+`C`) takes what shows. Each also goes on the system clipboard as a picture for other programs. **Paste** (`Ctrl`+`V`) puts what was cut or copied back where it was, as new layers (in the middle when that is off the painting), and a picture copied in another program as a new layer in the middle named "(pasted)"; **Paste at Cursor** (`Ctrl`+`Alt`+`V`) centres it on the pointer; **Paste into Active Layer** (`Ctrl`+`Shift`+`V`) drops the selection and hands what was cut or copied (or the other program's picture, at the top left) to the Transform tool over the active paint layer, to be placed, sized and turned, then kept in that layer as one step (`Escape` lets it go); **Paste into New Image** (`Ctrl`+`Shift`+`N`) opens it as a painting of its own size; **Paste as Reference Image** (`Ctrl`+`Shift`+`R`) adds the clipboard's picture as a reference image and turns on the Reference Images tool. **Clear** (`Delete`); **Fill with Foreground Colour** (`Shift`+`Backspace`) and **Background Colour** (`Backspace`), **Fill with Pattern** (the current pattern from the Patterns panel, repeated from the painting's top left), and under **Fill Special** the same three at the brush's opacity (`Ctrl`+`Shift`+`Backspace`, `Ctrl`+`Backspace`), with the brush's blending mode; **Stroke Selection…** paints the selection's edge on the active layer, past the selection itself: with the **Current Brush**, or as a **Solid line** of a width in px, mm or inches with an optional **Fill** of the inside, in the foreground, background or a custom colour, at the brush's opacity and blending mode (the window keeps its last settings). **Sample Screen Colour** makes a colour picked anywhere on screen the foreground colour, where the browser can. Rows that have no use here yet are off and say why |
| Image menu | **Image** on the bar: **Properties…** shows the painting's width, height, resolution, number of layers and colour space, with its background colour and opacity; **Image Background Colour and Transparency…** sets the colour under every layer (clear at first), seen where the layers leave the painting clear, kept in its file and in a copy merged (changing it again and again is one undo step; Cancel puts back the one before). The rest change the whole painting, every layer and mask and the selection, whatever their locks: **Trim to Current Layer** (cut to where the active layer shows anything) and **Trim to Selection**; **Rotate** (90° to the right or left and 180° turn it exactly; **Rotate Image…** asks Right or Left and 90, 180, 270 degrees or any angle, and the painting grows to hold it); **Shear Image…** (angle X and Y, −45° to 45°, the painting growing to hold it); **Mirror Image Horizontally** and **Vertically**; **Scale Image To New Size…** (`Ctrl`+`Alt`+`I`: width and height in px, %, vw or vh, linked by the chain button; the **Filter** that makes the new pixels, **Auto** naming the one it picks; the print size and **Resolution** in pixels per inch or centimetre, which **Adjust print size separately** lets change on their own); **Offset Image…** (moves every layer round inside the painting, or inside the selection's box: what leaves one edge comes back at the other; **Half the size** puts it back to half the width and height); **Resize Canvas…** (`Ctrl`+`Alt`+`C`: a new width and height, **Constrain proportions**, the offset of what is there with a lock for each, an anchor that places it, and a picture of the canvas to drag it in); **Image Split…** (lines across and down over a small picture of the painting, or the painting's guides with **Use horizontal guides** and **Use vertical guides**, **Sort Direction** for how the pieces are numbered, and **Autosave on Split** to save them all as the **Prefix** with _1, _2… in the **File Type**: JPEG, OpenRaster or PNG; without it each piece asks its name; the pieces go into the Library); **Separate Image…** (each of Red, Green and Blue, and Alpha when asked, as a new layer at the bottom of the stack, from the current layer or from what shows, in grey or in its own colour, the alpha copied, left out or a layer of its own). **Wavelet Decompose…** splits what shows into **Wavelet scales** (1 to 10) of detail, each a Grain Merge layer named Scale 1 (the finest, on top) to Scale N, over a **Residual** layer (what is left once blurred), in a group "Wavelet decompose" at the top: together they show the picture as it was, so each size of detail can be painted on its own. A change that keeps the size is one undo step; one that changes it is undone as a crop is. Rows that have no use here are off and say why |
| Grid, guides and rulers | **View** on the bar: **Show Rulers** (along the view's top and left, in px) and **Rulers Track Pointer**, **Show Guides**, **Lock Guides**, **Show Grid** (`Ctrl`+`Shift`+`'`), **Show Pixel Grid** (a line between pixels from 2400 %), and **Snap To**: **Snap to Guides**, **Snap To Grid** (`Ctrl`+`Shift`+`;`), **Snap Pixel**, **Snap Image Bounds** and **Snap Image Centre**. Drag a guide out of a ruler: the top one makes a guide across, the left one a guide down, and guides show. Drag a guide in any tool to move it, or out of the painting to take it off; each is one undo step (**Add Guide**, **Edit Guides**, **Remove Guide**); the guides go with the painting when it is cropped, resized, scaled, mirrored or turned (a quarter turn makes a horizontal guide vertical; any other turn only moves them, and a shear leaves them where they are). The shape tools, the Line tool, the rectangle, ellipse and polygonal selections, the Gradient tool and the Crop tool's handles snap to what is on within 10 screen px, a crossing before a line; hold `Shift` to place without snapping. The **Grid and Guides** panel (Panels on the bar) sets the grid's **Type** (**Rectangle**, **Isometric (Legacy)**, **Isometric**), its spacing or angles and cell size, **Subdivision**, each line's style and colour, and a **Grid Offset**; then the guides' ticks, **Show rulers**, their style and colour, and a button that deletes them all. A rectangular grid only snaps. The grid and guides are saved with the painting; their colours, the rulers and the snapping choices are the workspace's, for every painting |
| Overview | The **Overview** panel (Panels on the bar): the whole painting small, with the outline of what the view shows. Press outside the outline to bring the view there, drag to move it, and use the wheel over it to zoom a level at a time. Under it are the view's **Zoom** and **Angle**, **Mirror view**, and **Pin navigation controls**: unpinned, these show only while the pointer is over the panel |
| Compositions | The **Compositions** panel (Panels on the bar) keeps which layers show, by a name: type one in its bar, or leave it empty for 001, 002 and so on, and choose **New Composition**. Double-click one to apply it: its layers show or hide as they were kept, and its groups fold as they were. Its right-click menu has **Update Composition** and **Rename Composition...**; the bar moves it up or down, deletes it, and **Export Images** saves a PNG of each one whose tick is on, in the library. Compositions are saved with the painting |
| Histogram | The **Histogram** panel (Panels on the bar): how many pixels of the whole painting have each value, dark at the left to bright at the right, for blue, green and red in their own colours (where they overlap they add up, to white where all three do), over a 4 × 4 grid. Its height follows the busiest values but not a lone spike. It is drawn again a moment after the painting changes, and counts about a million pixels of a bigger painting |
| Channels | The **Channels** panel (Panels on the bar): a row for **Blue**, **Green**, **Red** and **Alpha**, each with a small grey picture of that channel. Untick one to see the painting without it; with one colour ticked alone it shows in grey, to judge its values. A double-click on a row keeps that colour alone. Only the view changes: painting, saving and exporting keep every channel, and the ticks are not kept with the file |
| Palette | The **Palette** panel (Panels on the bar): the swatches of a palette from the resource folder (.kpl or GIMP's .gpl), its own group first, then each named group under its heading, folded with a click. Press a swatch to paint with its colour, an empty place to put the foreground colour there; **Swatch** finds one by its name; double-click or right-click a swatch to edit it (its ID, name, colour and spot colour). Its bar: **Save palette** into its file (it is saved too when another palette is loaded; its name shows \* and slanted until then), **Add swatch**, **Remove swatch**, **Edit swatch**, the palette's own **Undo palette** and **Redo palette**, **Lock palette**, **Load palette** (the palettes, **Add new palette**, **Import palette**, **Remove palette** from the lists with its file kept, **Export palette** to download its file) and **Edit palette**: its name, columns of swatches, and its groups (add, rows, rename, remove, keeping their colours or not); a GIMP palette keeps no groups |
| Digital Colours Mixer | The **Digital Colours Mixer** panel (Panels on the bar): six columns, each a colour of its own (black, white, red, green, blue and yellow at first) mixed with the foreground colour by its upright slider, and a row mixing two colours of its own; press a mix to paint with it. A column's or the row's colour is changed by pressing it; **Reset** puts them back. Its colours are kept with the painting's settings |
| Artistic Colour Selector | The **Artistic Colour Selector** panel (Panels on the bar) picks colours as painters mix them: rings of hues (12 steps, or smooth), one ring a step of saturation (7, grey in the middle, or outside with *Invert Saturation*), and a strip of values at the left (11 steps, or smooth). A click on a piece takes it as the paint colour, the right button as the second colour; a press or a drag on the strip changes the value. *Colour wheel preferences* sets the steps and *Reset to default*; *Docker settings* the background corner, a numbered grey scale by the strip, the colour model (HSY, the default, where the value is perceived brightness; HSV, HSL, HSI), HSY's luma weights and gamma, and the default steps |
| Gamut Masks | The **Gamut Masks** panel (Panels on the bar) keeps a painting to a chosen set of colours: it lists the masks (Krita's six default masks, and `.kgm` files brought in with *Import brushes* or in a bundle), each as its shapes over a wheel of hues. A click picks one and switches it on, as Krita's: on the **Colour** panel's *Colour disc* (grey outside the shapes, and only the colours inside them can be taken there: a drag that leaves them follows the pointer along their nearest edge; a toolbar over the disc, shown with the disc only, has the mask switch and its **Turn** in degrees) and in the **Artistic Colour Selector**, whose bar has the same switch and turn (*Mask is disabled* while off) and *Docker settings* › *Gamut Mask Behaviour*: **Just show the shapes** (grey outside them, the default) or **Enforce gamut mask** (pieces outside grey, and they cannot be taken). *Delete selected mask* asks first, then takes it out of the list (its file is kept). **Create new mask**, **Edit selected mask** and **Duplicate selected mask** open the mask in a painting of its own: the wheel, and over it the vector layer *maskShapesLayer*, where you draw the shapes with the vector tools (or a selection and *Convert to Shape*). The panel then shows its *Title* and *Description* and **Cancel**, **Preview** (the shapes tried on the selector) and **Save** (into the resource folder; a new title is a new file). Closing that painting ends the edit |
| On-Canvas Brush Editor | The **On-Canvas Brush Editor** panel (Panels on the bar) keeps a brush's main settings at hand while you paint: the preset's picture and name, **Reload Original Preset** (greyed out until the brush is changed), and a slider, switch or list for each property of its engine, by default the ones the original shows (Size, Opacity and Angle for the Pixel brush; smudge mode, length and colour rate for Colour Smudge; and so on). The gear button chooses which properties are shown, per engine |
| Manage Resources | **Settings › Manage Resources…** on the painting's bar lists the resources of a type (brush presets, patterns, gradients, palettes, gamut masks), searchable by name. Pick one to see its thumbnail and details (ID, type, file name, name, location, tags, and a preset's engine or a mask's description). **Delete Resources** takes it out of the lists and keeps its file (what comes with the app, its location *Built in*, is never deleted: its Delete is greyed out here, on the brush editor, in the Gamut Masks panel and the palette and tag menus); tick *Show deleted resources* to see deleted ones and **Undelete Resources** to put one back. **Import Resources** brings in files; **Open Resource Folder** shows the type's folder in the Library. A brush preset's tags are chips there: **Add tag** gives it one of the tags or a **New tag…**, the × on a tag takes it away |
| Manage Resource Libraries | **Settings › Manage Resource Libraries…** lists the bundles in the resource folder. Pick one to see its preview and facts from the bundle (author, licence, website, email, created and updated dates, description). **Deactivate** takes all its brushes, patterns, gradients, palettes and masks out of the lists and keeps its file; **Activate** puts them back. **Import** brings in more |
| Configure Toolbars | **Settings › Configure Toolbars…** puts the actions you use most on the painting's bar: move an action from *Available actions* to *Current actions* with the right arrow, take one off with the left arrow, and order them with the up and down arrows. The bar's own groups (File, History, Menus, Brush, Mirror painting, Opacity and size) are items too, and a separator starts a new group. **Defaults** brings the bar back as it comes |
| New View | **View › New View** opens another tab of the same painting, with its own zoom, turn and place: paint in close-up in one tab while the other shows the whole picture. What you paint is in every view; closing one view asks nothing, the last one asks about changes not saved |
| Task Sets | The **Task Sets** panel: press **Record**, then each command you use (a menu row, a button, a key) is added to its list as a button that runs it again. **Clear** empties the list, **Save** keeps it under a name and the chooser at the right brings a kept set back |
| Active channels | Layer Properties: **Red**, **Green**, **Blue** and **Alpha** ticks. A channel turned off keeps what is under the layer; with Alpha off the layer shows only where there is paint under it. Saved with the painting |
| Settings | The **Settings** menu on the bar: *Configure canvast…* opens the Painting page of Settings; *Reset All Settings* (asked first) puts back the painting's own settings and that page's: tools, brush sizes, panels' choices, the mixer and task sets. Paintings, resources, the folders, shortcuts, pies, workspaces and the panels' places stay |
| Help | The **Help** menu on the bar: *What's This?* (`Shift`+`F1`) turns the pointer into a question mark: the next press on a button or control of the painting says what it does instead of pressing it; *Tip of the Day* shows a tip on painting here, with **Previous** and **Next**; *Show system information for bug reports* and *About canvast* open the app's About and diagnostics page (its version, this system, the errors of the session, and the diagnostic report); *Show canvast log for bug reports* lists the session's errors; *Show colour management information* says how colours are kept (8-bit sRGB) and whether the screen shows wider colours. *Show crash log* is greyed out: a browser keeps none |
| Snapshot | The **Snapshot** panel (Panels on the bar): **Create snapshot** keeps a copy of the whole painting as it is now (*Snapshot 1*, *Snapshot 2* …); select one and **Switch to snapshot** to make the painting as it was then (one undo step: Undo goes back), or **Remove snapshot**; double-click one to rename it. The copies share what they have in common with the undo history, so they take little memory |
| Turn and mirror | `4` and `6` turn the view 15°, `5` puts it upright, `M` mirrors it round its middle (`Alt`+`M` round the point under the pointer; View › Zoom, Rotate, and Mirror › **Mirror View Around Canvas** round the painting's middle), `Shift`+`Space` (or `Shift` and the middle button) and drag turns it freely round its middle, `Shift`+`Alt`+`Space` by 15° at a time once it is half way to the next: the painting itself is not changed. `0` fits it in the window, `1` shows it at 100 %; **Reset Display** (View › Zoom, Rotate, and Mirror) puts the view upright, not mirrored, with the whole painting in it; **View Print Size** makes 100% the painting's printed size, from its resolution (the screen counted as 96 pixels an inch), and **Refresh canvas** (`painting.refreshCanvas`) draws the painting again in full |
| Canvas only and full screen | `Tab` (View › **Show Canvas Only**) hides the bars (the tool's options bar and a vector layer's bars too), tabs, panels and status line and takes the window full screen, to see the painting alone; `Tab` again brings them back, also while a vector layer's tools have the keys. A panel's key still shows that panel at the pointer. Settings › Painting's *Canvas only* rows choose what it hides (menus, toolbar and tabs, panels, status bar) and whether it goes full screen. `Ctrl`+`Shift`+`F` (View › **Full Screen Mode**) takes the window full screen or back |
| Themes | The painting's Settings menu › **Themes**: System, Light or Dark, the app's own theme (the same as Settings › Appearance › Theme) |
| Canvas input | Settings › Painting, as the original's Canvas Input Settings: what dragging with `Space` or the middle button does on the painting: **View drag** alone (Pan at first), and with `Ctrl` (Zoom), `Shift` (Rotate), `Ctrl`+`Alt` (Zoom in steps) or `Shift`+`Alt` (Rotate in steps); each can be Pan, Zoom, Zoom in steps, Rotate or Rotate in steps. The keys are in Settings › Shortcuts; **Right button** (the same page) chooses the pie a right-click opens |
| Window settings | Settings › Painting, as the original's General › Window: **On-canvas messages** (the tools' short messages over the painting, such as a locked layer, a measure or the blending mode; on at first) and **Zoom margin size** (the room round the painting when it is zoomed to fit, 24 px at first). The rest of that page is about the original's own windows and has no use here |
| Tool settings | Settings › Painting, as the original's General › Tools: **Zoom steps** (zoom levels between each doubling, 2 at first), **Zoom drag across** (dragging to zoom reads left and right), **Transform after paste** (Paste picks the Transform tool) and **Swap Ctrl, Alt** (for the selection tools: Alt starts a new selection, Ctrl takes away, Ctrl and Shift keep only where both are) |
| Quick colour pick | With a brush, a shape, Fill or Gradient: `Ctrl`+click takes the colour of the whole picture, `Ctrl`+`Alt`+click the current layer's; with the right button they set the second colour. While the keys are held the cursor shows the picker alone (no brush outline); the tool stays, and let go its own cursor and outline come back. Held and dragged, it samples where it goes, each sample blended by **Blend** into the colour the ones before made (a low Blend gathers the colours passed over), and takes the colour when let go. Settings › Painting's **Pick colour** and **Pick from layer** (Canvas input) choose the keys: `Ctrl`, `Ctrl`+`Alt`, `Alt` or Off. `Alt` held with a brush picks too, as the colour sampler's options say (a clone brush keeps `Ctrl`+click for its source) |
| Colour sampler preview | While a quick pick is held, meanwhile a ring by the pointer shows the new colour on top and the one before below. Settings › Painting's **Sampler shape** picks None, Circle, or a box left, right or above the pointer; the circle has its **diameter**, **thickness**, an **outline** and **Extra comparison space** (two bumps inside) |
| Colour sampler options | The Colour panel's eyedropper is the colour sampler: it reads the painting itself under the pointer (and the window elsewhere). Its settings, under the picker's cog, are rows as in the other panels (double-click a name, or a group's Reset, for the usual value): **Sample** from all visible layers or the current layer only; **Radius** (1 to 900 px) mixes the pixels within it, each by how opaque it is; **Blend** (0 to 100 %) takes that much of the sample into the current colour; **Update colour** off leaves the colour as it is; **Add to palette** adds each sample to the Palette panel's palette (its first group) |
| Show dockers | View › **Show Dockers** hides every panel, the toolbox too, and keeps the bars; again shows them where they were |
| Panels | Toolbox, Brushes, Colour, Layers (with the picked layer's [checkpoints](#checkpoints) under it, from its button) and Timelapse (and, from Panels on the bar, Undo History, Brush Preset History, Patterns, Grid and Guides, Overview, Compositions, Histogram, Channels, Palette and Snapshot), framed one by one at the sides; several share a place as tabs along its top. Each has a title bar with its name, its lock, **Float** and **Close** (Workspaces › *Docker title bars* hides them), its content, which scrolls, and, for Layers, Brushes, Versions and Timelapse, an action bar fixed at its bottom with its main buttons, which stays in view however far the content scrolls |
| Windows | A window that asks OK or Cancel (Rotate, Resize, a filter, Layer Properties…) holds the painting until it is answered (the painting stays in full view, not darkened); the Brush Editor, the Tablet Tester and Colour Range stay open beside it while you paint. Each moves by its title |
| Toolbox | A panel as the others, with a thin strip in place of a title bar, which moves it: dock it on any side, as a tab of a group or in a window of its own, size it, or hide it from Panels. Its tools come in sections (drawing, moving, filling and sampling, measuring, selecting, moving the view), each starting a new row with a line above it, with as many buttons on a row as its width holds; docked below, or in a window wider than tall, it is laid across. Right-click it for **Icon size**, a slider from 12 to 64 px (a double-click puts back the size the screen's width gives), or `Ctrl` + the wheel over it, and **Layout**: **Automatic** fills its rows from the side it is docked on, or **Left-to-right**, **Right-to-left** |
| Tool families | Tools of one kind share a button: **Brushes**, **Shapes**, **Fills** and **Selections** (every selection tool, as the original keeps them in one section, the freehand lasso first). A small mark in its corner shows the button holds a family. The button picks the family's tool you used last (at first its first one) and opens a small bar of its tools beside the Toolbox, as in the canvas view; press it again to close or open that bar. No bar is open when the painting tool starts, and picking a tool by its key or from another button leaves it closed |
| Tool cursors | Over the painting each tool shows its own cursor, the original's pictures: each selection tool its own, with a plus, a minus, an intersection or a symmetric difference beside it for the action its keys pick (`Shift` adds, `Alt` takes away, both intersect, `Ctrl`+`Alt` the symmetric difference, `Ctrl` replaces) or its **Action**; the shape, Gradient and Fill tools their own, and their eraser's while the brush erases; Enclose and fill its method's (Brush: the brush's cursor and its circle); the Zoom tool's lens in or out (`Ctrl` swaps it); the colour sampler's while its keys are held, for the whole picture or the layer and for the second colour with the right button; the move cross on what moves, the turn arrow outside a transform, the resize arrows on its handles, each transform mode's own, the mesh's free and locked ones. A tool that cannot change the active layer (locked or hidden) shows the forbidden cursor. The brush tools show what Settings › Cursor sets |
| Move a panel | Drag its title bar or its tab: onto another panel to join it as a tab, to the top or bottom of one to sit above or below it, to its left or right to sit beside it (a split: the splitter between them sizes them, and the side widens to hold both), to an edge of the view to dock there (left, right, above or below the painting; beside panels already docked there, it sits beside the one at that height), or anywhere else to float in a window of its own. A tab dragged along the tabs changes their order. **Float** (or a double-click on the title bar or tab) floats it; in its window **Dock** puts it back where it was. `Esc` while dragging puts the panel back where it was. A panel is never made smaller than its content needs (the Colour panel: its ring at its smallest); in a window too short for every panel, the dock scrolls. A floating panel, and every window of the Painting view, stays whole inside the view, moved or sized; its title and buttons stay while what is between them scrolls |
| Floating windows | Moved by their title bar (let go over a side or another panel to dock there); every side and corner sizes them |
| Sizes | Drag the line between two panels, or the line beside a side |
| Lock | A panel's own lock (on its title bar) keeps it where it is: it does not move, float or close, and its row in Panels is off, until unlocked; its edges still size it. Its key still opens it under the pointer, and it goes back to its locked place after. A panel opened under the pointer opens there at the size you last gave it there. The lock icon shows closed while it is on. Workspaces keep a layout and load it |
| Workspace files | **Save workspace…** also keeps the layout as a file of the resource folder's workspaces folder (`.paintingworkspace`, canvast's own format, not the original's), to share or bring to another workspace: **Import Resources** takes one, the Workspaces menu lists it, and Manage Resources › *Workspaces* deletes or undeletes it (the file is kept) |
| Tool options | The tool's options are in the options bar at the top of the painting, the one place for them (there is no Tool Options panel): each group a chip that says what it is set to; a click opens that group's settings under it (`Escape` or a click elsewhere closes it). The tool's own buttons (the Reference Images tool's add, delete, load and save, Crop, Apply and Reset, the assistants' load, save and delete, the Multibrush's origin, Complete selection, the colourize mask's Update) stand in it as **Actions**, and the Measure tool's chip shows the distance and angle. The freehand brush's smoothing is there (see [Painting brushes](#painting-brushes)), and the selection tools' **Action**, what a new selection does to the one there (Replace, Add, Subtract, Intersect; `Shift` and `Alt` change it for one drag). Every tool has it but Pan and Move, which have no options |
| Undo History | Panels › *Undo History*: every step that undo and redo reach, under *&lt;empty&gt;*, the painting as it was opened; the step the painting is at is picked and the ones redo brings back are faint. Press a step to go back or forward to it. Right-click it for **Use Cumulative Undo** (off at first): quick strokes of one kind merge into one step once they are older than a wait, the newest ones kept apart; **Configure Cumulative Undo...** sets **Wait to merge**, **Keep newest** (how many newest strokes stay apart), **Group gap** (the most time between two strokes of a group) and **Group length** (the longest a group lasts) |
| Brush Preset History | Panels › *Brush Preset History*: the brushes used last, newest on top, each with its picture; press one to pick it. Right-click for *Forget* (that brush), *Clear History*, how a brush used again moves (*Static Positions*: it stays; *Move to Top on Use*; *Bubble Up on Repeated Use*: used twice running, it moves up past the one above) and *Configure Number of Brushes Shown...* (10 at first, up to 100) |
| Patterns | Panels › *Patterns*: the patterns of the resource folder and its bundles, each shown repeated, with the app's own paper grain first; the current one's name and size over them. Press one to make it the current pattern, which **Fill with Pattern** in the Edit menu uses. Its action bar has a search and **Import patterns** (pattern files and pictures, put in the resource folder's patterns folder) |
| Small screens | Below 640 px wide the panels are one stack at the bottom, and a touch bar under the painting holds Undo, Redo, hold to erase, size, opacity and the brush pie (press, slide to a brush, lift). There the top row has no room for the Painting tab: open it with **Painting** in the command palette, or open a painting from the Library |
| Touch panel | **Touch** in the Panels list: big buttons for a finger: Open, Save, Save As; Undo, Redo; turn the view left, straighten it, turn it right; zoom in and out; opacity, colour (lighter, darker) and brush size a step up or down; the previous brush, and Clear |
| A pen and fingers | Settings › Painting › **Touch painting**: **Auto** (a finger paints until a pen is used, then a finger moves the view, so a palm leaves no marks), **Enabled** (a finger always paints) or **Disabled** (a finger moves the view; two fingers zoom and turn it) |
| Tablet Tester | Settings menu › **Tablet Tester…**: draw in its grey box (the mouse's line red, the pen's blue) and read what each reports: place, buttons, pressure, tilt, the pen speed brushes use, its number (ID) and whether the app still holds it while it is pressed (HELD); **Clear** empties both. A pen that reports a pressure of 0 while pressed, as on a system that passes no pressure to the app, paints at full pressure until it reports one. A pen whose tip the system passes on as its eraser button, or as hovering while it is pressed, counts as pressed with its tip from its press to its lift, everywhere in the app, and its drags follow it outside what it pressed |
| Undo | `Ctrl`+`Z` and `Ctrl`+`Shift`+`Z`; every stroke and change is one step, the last 200 are kept (Settings › Painting). Picking a layer is not a step: undo and redo keep the layer you picked, unless the step adds or takes away layers |
| Graphics card | The painting is shown through the graphics card where there is a real one (a computer without one, where the browser only imitates it, gets the 2D view, about twice as quick there), as one picture: the layers are put together again only where something changed, and while you paint, the layers under the one you paint on come from one picture made while the app is idle, so a brush step costs the same however many layers are under it; *Canvas graphics acceleration* in Settings › Painting turns that off |
| Big brushes | The pen's points are painted a few brush marks at a time, each frame (a part of a mark at a time when it is very big), and shown in squares that fit the frame (only the squares the marks touched, the first painted first), and a colour picture tip is made ready once and kept for the next strokes, and a brush that mixes the paint on the layer writes each square once a frame, so the view keeps moving and the pen keeps being read with a brush of any size; a big or slow brush's paint catches up a moment after the pen (when it falls behind, the view gives it more of each frame, down to 30 frames a second, until it is back with the pen), and goes on after you lift it while the view stays free. In the desktop app a big brush mark is laid by all the computer's cores at once (one helper a core, one core kept for the screen), the same pixels as one core alone. When a brush of 48 px or more falls behind the pen, a quick preview shows the stroke, painted on a copy of the painting a half, a quarter or an eighth its size (softer; twice as fine where the view shows the painting finer, once that brush's previews were seen to keep up there), and the stroke in full, painted out of sight whenever the app is free rather than a part each frame, replaces it once it is all painted; the copy is made while the app is free, a few squares at a time, so the preview starts a moment later; every painting has one (a very big file's is made smaller, so softer), its filter layers, filter masks and layer styles drawn on it at its size, their sizes made as small, as Krita draws them at a level of detail. Under a filter layer that reads the whole picture at once (such as Small Tiles), what is under it is kept, as Krita keeps each layer's picture: a stroke draws again only its own place there, then that filter and the layers over it, and with the preview off the picture is shown at most every few times that takes while you paint. A stroke begun while the last one still finishes is previewed at once and painted in full in its turn; Undo takes back at once the last stroke still being painted in full, as Krita cancels a stroke still being worked out (it cannot be redone); Delete or another change waits for the strokes before it, the app going on meanwhile (Delete on the whole layer clears at once: strokes still painting stop there, and are painted from their points only if Undo goes back past the Clear, which can take a moment), and a colour picked or a copy waits for them too. The stroke is the same as if it were painted in one go |
| Quick previews of the tools | While you drag with the Move tool (Instant Preview on), drag any handle of the Transform tool in any mode (Free, Perspective, Warp, Cage, Liquify, Mesh), or change a filter's settings in its window, the painting is shown from the same small copy big brushes use, as Krita's Instant Preview: at the view's zoom (half size at 50 %, a quarter at 25 %, down to a sixteenth; none at 100 % or closer), the Transform tool always, at least at half size on a painting over 2000 px. It is softer while you drag; once you let go (or the filter's settings rest a moment) it is drawn in full, and what is kept is the same as with no preview. After a move is let go, a Transform handle is let go or a transform is kept, the full picture is drawn a strip at a time while the preview stays shown, so the app does not stop; saving, exporting or picking a colour first finishes what is left. The small copy is made while the pen is over the painting: a move begun before it is ready is shown in full. A move of a vector layer or of a layer holding a transform or selection mask, a transform mask, a paste and the global selection are shown in full, as are filters Krita previews in full (such as Unsharp Mask, Oil Paint, Halftone, Emboss) |
| Memory | Each layer keeps only the parts with paint; the whole layer is made when you work on it, and while the app is idle for the layers over the one you paint on (they are drawn at every undo, redo and stroke), and let go again when many large layers would fill the memory (past about 1 GB on a computer with 8 GB or more, 256 MB with 4 GB, 128 MB with 2 GB or less); after a change only the part of the picture it reaches is drawn again (where the layers shown, hidden or changed have paint), at once; while another view is shown, an open painting keeps only its layers and its undo, and the rest is made again when you come back |
| Keys | Every key of the view is in Settings › Shortcuts, in the Painting groups, and can be changed there, Undo and Redo too (*Painting: edit*, apart from the canvas's); the defaults are those painters know from other painting apps. Changes are kept with the workspace. The keys work after a click in a panel too: a list keeps its keys, a slider its arrows, a button its `Space` and `Enter` |

### Painting brushes

Choose a brush by the stroke it makes, and set how pressure changes it.

![The Brushes panel: the brushes each shown by its picture, Chalk picked](docs/screenshots/painting-brushes.webp)

| | |
| --- | --- |
| The brushes | Krita's own default presets, with their pictures and tags: Basic, Airbrush, Pencil, Ink, Marker, Bristles, Wet paint and Smear (colour smudge brushes: they take the paint from where the last dab was, by its **Smudge Length**, either the paint itself (**Smearing**) or one colour sampled there (**Dulling**), and add your colour by its **Colour Rate**), Blenders (Basic, Blur, Smear, Knife Edge, Rake, Pixelize), Adjust (Dodge, Lighten, Multiply, Burn), Pixel Art, Erasers, Screentones, Textures and Stamps. Each paints with its own tip, spacing, scatter and texture, and its size, opacity, flow and turn follow pressure, speed, tilt or the stroke's direction as its settings say. The Brushes panel holds only the tags, the brushes and the search, as Krita's: a brush's values and its curves are in the brush editor, size and opacity on the bar; a brush is picked as soon as it is pressed |
| Brush editor | **Edit brush settings** on the bar or on the Brushes panel's title bar (`F5`) opens the brush's options in a window you move by its title and size from its edges, as its brush file keeps them: its picture, name and engine (Pixel, Colour Smudge, Filter, Sketch, Spray, Curve, Grid, Particle, Hatching, Deform, Quick, Shape, Clone, Tangent Normal, Bristle or MyPaint), and **Reload the brush preset**, which takes back what was changed (a sign beside it shows that the brush was changed; changes last until you reload or close the app). **Rename the brush preset** (the pencil beside its name) puts a name field with **Save** and **Cancel** in its place: Save (or Enter) gives the preset its new name, keeping what was changed (a brush with no file of its own in your brushes folder gets one there by the new name). **Save new preset…** at the bottom keeps the brush as it is now under a name you give, as a brush file in your brushes folder, and picks it; its window also has the brush's thumbnail, which you paint in its area with the brush in use (the middle button moves it, the right one picks a colour) or fill with **Load Existing Thumbnail**, **Load Scratchpad Thumbnail** (the scratchpad's dotted square), **Load Image** or **Clear Thumbnail**; **Overwrite brush preset** (while the brush is changed) saves it again by its own name and picture. Beside them, three switches for every brush: **Eraser switch size** and **Eraser switch opacity** give the eraser a size and an opacity of its own, each taken up again when you switch between painting and erasing; with **Temporarily Save Tweaks To Presets** off (it is on at first), a brush's changes are dropped when you pick another brush. On the left, the **Presets** (shown at first; its arrow hides or shows them): **Engine:** shows the presets of one engine or all, the brush tag and the list (thumbnails or details) pick a preset as the Brushes panel does; under them **New preset from an engine** starts from that engine's own preset (change it, then **Save new preset…**), and **Delete the brush preset** takes it out of the lists (its file is kept). On the right, the **Scratchpad** (shown at first; its arrow hides or shows it) to try the brush on, at the painting's zoom so the brush looks as large as it paints: the left button paints with the brush in use, the middle one moves its view, the right one picks a colour; under it, **Fill area with brush preset icon** (into the dotted square), **Fill area with current image**, **Fill area with gradient**, **Fill area with background colour** and **Reset area to white**. It keeps what you painted while the app runs. On the left the engine's options under General, Colour and Texture, each with its tick when it can be turned off; on the right the page of the one picked. An option that follows the pen has its **Strength**, **Enable Pen Settings**, its sensors (Pressure, PressureIn, Tangential pressure, Drawing angle, X-Tilt, Y-Tilt, Tilt direction, Tilt elevation, Rotation, Fuzzy Dab, Fuzzy Stroke, Speed, Fade, Distance, Time, Perspective: tick one to use it, pick its name to see its curve), the curve (drag a point, or start from one of the eight shapes above it), a sensor's own settings (a length and **repeat**; for Drawing angle **Lock**, **Fan Corners** and **Angle Offset**), **Curves calculation mode** and **Share curve across all settings**. Brush Tip: the auto tip's mask type, shape, anti-alias, diameter, ratio, fades, angle, spikes, randomness, density and spacing (or a picture tip's size, rotation and spacing). For the pixel brush, its colour pages: **Source** (Plain colour, Gradient, Uniform random (a colour a dab), Total random (a colour a pixel), Pattern (the current pattern, lined up with the painting) or Locked pattern (the same piece of it in every dab)), **Darken**, **Mix** (from the second colour to the paint colour), **Hue**, **Saturation** and **Value**; **Spacing**'s **Update Between Dabs** (a slow stroke whose pressure changes works its spacing out again from the pen when no dab has been laid for a moment); **Airbrush** (dabs also by time, at its **Rate** a second, even while the pen rests; **Override Spacing** places them by time alone) and its **Rate** page. For the colour smudge brush, its Smudge Length's mode, **Smear alpha** and **Use new smudge algorithm**, its Smudge Radius, Colour Rate, Overlay Mode, and Hue, Saturation and Value (the paint colour turned at each dab). Also Blending Mode (with **Eraser**), Spacing's **Isotropic Spacing**, Mirror's two ways, Scatter's axes, Sharpness's **Soften edge** and the outline's pixel-grid alignment (with Sharpness on, every dab is pulled onto whole pixels, as the original's; that switch only lines up the outline shown), Painting Mode (Build up or Wash) and the Pattern's texture (its texturing mode, from Multiply and Subtract to the Height modes, **Soft texturing** and **Auto Invert For Eraser**); under **Masked Brush**, a second tip (**Brush Tip**, with the **Blending Mode** it masks the stroke by) and its own Opacity, Flow, Size, Ratio, Rotation, Mirror and Scatter |
| Picture brush tip | A brought-in tip picture (a brush tip file or a picture) as the brush tip: on the **Brush Tip** page choose **Predefined**, then the *Tip picture*, its *Brush Size*, *Rotation* and *Spacing*. A colour picture, or a grey one with its own colour channels (a colour `.gbr` or `.gih`, or a picture with see-through parts), also has *Brush mode*: **Alpha Mask** (its greys as a mask of your colour), **Colour Image** (the picture itself), **Lightness Map** (its greys as your colour's lightness) or **Gradient Map** (its greys through the current gradient); the two maps have *Brightness*, *Contrast* and *Neutral Point* (or *Auto neutral point*, the picture's own average grey). The pixel brush's **Lightness Strength** page makes a Lightness Map tip's greys weaker, by the pen if you like |
| Text brush tip | Letters as the brush tip, for lettered patterns and stamped words: on the brush editor's **Brush Tip** page, *Brush Tip* switches between **Auto** and **Text** (and **Predefined** for a picture tip). *Font* and *Font size* set the letters' look, *Text* the words, *Spacing* the gap between dabs; *Pipe mode* paints one letter a dab, in turn, from each stroke's start, and without it each dab is the whole text. The letters are dark where they paint, in the paint colour; the brush's size is the text's width (the first letter's in pipe mode). A preset with a text tip is read and saved as the original keeps it |
| Colour picture tips | A picture tip with colours (a `.png`, `.gbr` or `.gih` in colour), or one of greys kept with colour channels (as many lightness brushes are), paints, as its preset says, as **the picture itself** (its own colours, for stamps of leaves or stones), as a **mask** of the paint colour (its greys), as a **lightness map** (the paint colour, lighter or darker by its greys, for textured strokes in any colour) or through the **gradient** (its greys pick the gradient's colours). Its preset's brightness, contrast and middle grey change those greys first. A preset that says nothing paints a colour picture as itself, and a grey one as a mask |
| Brush texture | The editor's **Texture** page lays a pattern over the brush, for paper grain or canvas weave: its scale (the pattern resized smoothly), brightness, contrast, **Neutral Point** (the grey that changes nothing), offsets (a random offset puts each stroke anywhere across the pattern, in place of the set one) and **Texturing Mode**. Most modes hold the paint back where the pattern says; with the pixel brush, **Lightness Map** makes the paint colour lighter or darker by the pattern's greys and **Gradient Map** takes its colours from the current gradient at them. A preset's texture is found by its file's name among the brushes brought in, as the original finds it; the copy kept inside the preset is used only when no texture of that name is there |
| Colour smudge with colours | A **Colour Smudge** brush with a colour picture tip mixes the picture's own colours into the paint it drags (as the picture itself, or through the gradient); with a **lightness** tip it paints thick paint: the tip's greys pile up as the paint's relief, lighter and darker over the colours, and stay for the brush's next strokes on that layer until something else changes it. **Paint Thickness** (how thick the paint goes on, and whether it covers the relief there or paints over it by the smudge length) works only with a lightness tip; the **Gradient** page takes the paint colour from the gradient where the pen says |
| Sketch brushes | The **Sketch** engine (*New preset* in the brush editor, or a brought-in sketch preset) draws no dabs: each move of the pen joins its point to the stroke's earlier points inside the brush with thin lines, by chance, as a sketchy hatching. Its **Brush size** page holds Line width, Offset scale, Density and its ticks (Use distance density, Simple mode, Magnetify, Paint connection line, Random opacity, Random RGB, Distance opacity, Anti-aliasing); Line width, Offset scale and Density can follow the pen |
| Curve brushes | The **Curve** engine (*New preset* in the brush editor, or a brought-in curve preset) draws, at each move of the pen, a smooth curve through the pen's last points, so a stroke leaves a trail of loose arcs. Its **Value** page holds Line width, **History size** (how many of the last points a curve spans), Curves opacity, **Paint connection line** (also a line along the pen's path) and **Smoothing** (a simpler curve through the middle point); Line width and Curves opacity can follow the pen. The brush's size does not change it, as in the original |
| Grid brushes | The **Grid** engine (*New preset* in the brush editor, or a brought-in grid preset) fills the cells of a grid fixed to the canvas under the brush with a shape each, for mosaics, halftones and pixel patterns. The brush's size is the grid's diameter. **Brush size** sets the cells' width and height, their offsets, the **Division level** (each cell cut into that many parts across and down; **Division by pressure** lets the pen set it), a scale, and the borders inside each part (**Jitter borders** varies them). **Particle type** draws an ellipse, rectangle, line, pixel or anti-aliased pixel in each part. **Colour options** are those of the Spray engine. Only the stroke's opacity applies, as in the original |
| Particle brushes | The **Particle** engine (*New preset* in the brush editor, or a brought-in particle preset) lets a swarm of particles chase the pen, pulled by springs and slowed by gravity, each step leaving a faint point, so a stroke draws wispy, looping threads. Its **Brush size** page holds the number of **Particles**, **Opacity weight** (how much each step adds), **dx scale** and **dy scale** (the pull across and down), **Gravity** and **Iterations** (steps at each move). A negative pull or gravity makes the swarm fly apart (kept to the picture). With the Airbrush on it also draws while the pen rests. The brush's size does not change it, and only the stroke's opacity applies, as in the original |
| Hatching brushes | The **Hatching** engine (*New preset* in the brush editor, or a brought-in hatching preset) paints parallel lines fixed to the canvas, cut to the brush tip, so strokes build up hatching and crosshatching like an engraving. **Hatching options** sets the lines' angle, separation, thickness and origin, the **Crosshatching style** (none, a perpendicular plane, -45° then +45°, +45° then -45°, or a moiré pattern) and the **Input-based intervals** the Separation option steps through. **Hatching preferences** has **Antialiased lines**, **Subpixel precision** and **Colour background**. Separation, Thickness, Angle and Crosshatching can follow the pen (Crosshatching adds the crossing planes as the pen presses harder); also Opacity, Size and Mirror |
| Deform brushes | The **Deform** engine (*New preset* in the brush editor, or a brought-in deform preset) paints with the paint already on the layer: inside its ellipse it grows, shrinks, swirls (clockwise or counter-clockwise), drags (**Move**), magnifies through a lens or jitters (**Colour deformation**) what is there. The brush's size is its diameter; **Brush size** sets its aspect ratio, angle, scale, spacing, **Density** (a part of the pixels moved) and jitter. **Deform Options** picks the mode and its **Deform amount**, with **Bilinear interpolation** (smoother) and **Use undeformed image** (it reads the layer as it was before the stroke) |
| Quick brushes | The **Quick** engine (*New preset* in the brush editor, or a brought-in quick preset) is a plain hard round marker: each stroke is one even shape, however its circles overlap, for fast inking and flat fills. Its **Brush** page holds the **Diameter** and **Spacing** (or **Auto spacing** by a factor); Size and Spacing can follow the pen |
| Tangent Normal brushes | The **Tangent Normal** engine (*New preset* in the brush editor, or a brought-in preset) paints a normal map for 3D work: each dab's colour is the direction the pen points, not the paint colour. On its **Tangent Tilt** page, **Red**, **Green** and **Blue** pick the axis each channel holds (+X, −X, +Y, −Y, +Z, −Z), and **Tilt Options** where the direction comes from: the pen's **Tilt**, the stroke's **Direction**, the pen's **Rotation**, or a **Direction/Tilt Mix** (by its mix value); **Elevation Sensitivity** sets how much the pen's lean counts. A mouse or a pen held straight paints the flat normal |
| Bristle brushes | The **Bristle** engine (*New preset* in the brush editor, or a brought-in preset) paints with separate hairs, for ink and dry-brush strokes: each pixel of the tip becomes a hair, its paint the hair's length. **Bristle options** sets the hairs' **Scale**, **Random offset**, **Shear** (with pressure) and **Density**, with **Mouse pressure** (a fast mouse paints thinner), **Threshold** (short hairs lift with light pressure), **Connect hairs**, **Anti-aliasing** and **Composite bristles**. **Ink depletion** (on or off) makes the hairs run dry along the stroke by its **Ink Amount** and its curve (drag its points), fading their **Opacity** or **Saturation**, by weights if asked; **Soak ink** takes the colours under the stroke's start |
| MyPaint brushes | The **MyPaint** engine (*New preset* in the brush editor, a brought-in preset, or a MyPaint brush file `.myb`) paints with MyPaint's brushes, for loose, natural strokes: each setting follows the pen (pressure, speed, direction, the stroke's length…) by the lines the brush file gives it. Its pages, **Basic** (with **Erase mode**), **Speed**, **Dabs**, **Tracking**, **Stroke**, **Custom**, **Colour**, **Opacity** and **Smudge**, set each setting's base value; the brush size sets its radius |
| Clone brushes | The **Clone** engine (*New preset* in the brush editor, or a brought-in clone preset) paints with paint copied from elsewhere, to repeat a texture or cover a blemish: **Ctrl+click** where it copies from (on the layer it copies, **Ctrl+Alt+click** to keep the layer picked before), then paint. Its **Painting Mode** page: **Source point move** (the source follows the brush; off, every dab copies from the source point), **Source point reset before a new stroke**, **Clone From All Visible Layers** and **Healing** (the copy takes the light and colour of where it lands). It copies the paint as it was before the stroke |
| Filter brushes | The **Filter** engine (*New preset* in the brush editor, or a brought-in filter preset) paints with a filter, to blur, sharpen or recolour only where the brush goes: its **Filter** page picks one of the filters that can paint (blurs, Sharpen, Unsharp Mask, Invert, Levels, HSV Adjustment, Pixelize, Oilpaint and more), shows that filter's own settings under it, and **Smudge mode** keeps each dab's result under the next. Each dab filters the layer as it was before the stroke; its own preset paints with **Copy**, so a blur also thins an edge |
| Shape brushes | The **Shape** engine (*New preset* in the brush editor, or a brought-in shape preset) fills the outline the pen draws, closed back to where it began, with the colour: for flat masses and silhouettes. On its **Experiment Option** page, **Speed** throws the outline's points ahead of a fast pen, **Smooth** makes curves of them past a threshold, **Displace** pushes the whole outline away from the pen; **Winding fill** fills where the outline crosses itself (off, those parts are left empty) and **Hard edge** turns off smoothing at the edge |
| Spray brushes | The **Spray** engine (*New preset* in the brush editor, or a brought-in spray preset) scatters particles over a round area at each step, like an airbrush or a splatter. The brush's size is the area's diameter. **Spray Area** sets its aspect ratio, angle, scale, spacing, jitter, how many particles (a **Count**, or a **Density** of the area) and how they spread (round the centre: Uniform or a Curve; out from it: Uniform, Gaussian, Cluster or a Curve). **Spray Shape** draws each particle as an ellipse, rectangle, anti-aliased pixel or pixel (off, the brush tip). **Shape dynamics** gives random size and fixed, random or following rotation. **Colour options** has random HSV, random opacity, colour per particle, a background fill, colour taken from the layer and mixing with the background colour by pressure |
| Pressure | Each brush has its own pressure switch for opacity and for size: the curve button beside the Opacity and Size sliders on the top bar (held down while on). While on, its slider splits in two at the same width: the value, and the part left at the lightest pressure (Lightest opacity, Smallest size), each with its number right after it. The brush keeps them |
| Size and opacity | On the bar and the panel; `[` and `]`, or `Shift` and drag sideways on the painting (the outline grows where the drag began), with a brush or a shape tool (`Shift` pressed once a shape is begun keeps it square or straight); `O` and `I` add and take away 10 % opacity. Each brush keeps its own |
| Blending | How a brush mixes with the layer: `Alt`+`Shift` and a letter picks one (`N` Normal, `M` Multiply, `S` Screen, `O` Overlay, `K` Darken, `G` Lighten, `W` Linear dodge, `C` Colour…), `Alt`+`+` and `Alt`+`_` step through them. Each brush keeps its own |
| Eraser | `E` makes any brush erase with its tip |
| Next brush | `,` and `.` step through the brushes of the brush pie, `/` goes back to the brush before |
| Fill | The Fill tool (`F`) fills where you click: the region of colours like the one you click (`Alt` for the selection), every region of a similar colour (`Shift`), or the selection (or all of the layer). In the options bar: the foreground or background colour, or the Patterns panel's pattern (its **Pattern scale** and **Pattern rotation**, repeated from the painting's top left), the brush's opacity and blending or its own, the layers it looks at (the active one, all of them, or those with chosen colour labels), up to a boundary colour, **Threshold**, **Spread**, **Close gap** (gaps in line art up to 32 px), the selection as a boundary, then anti-aliasing, grow or shrink (stopping at the darkest pixels if you like) and feather. Dragging fills more regions, of any colour or only like the first. Each press is one undo step |
| Colourize mask | The Colourize mask tool fills flat colours into line art from a few rough strokes. Press on a layer to give it a colourize mask (or pick the one it has), then paint key strokes in each colour inside the areas to fill; **Update** (or `Enter`) lets each colour flow out from its strokes up to the lines; while it works a bar shows how far it is, and **Cancel update** stops it, leaving the colours as they were. **Edit key strokes** shows the strokes, with the line art greyed as it is read; **Show output** shows the colours, behind the line art (or multiplied, for line art on white). **Edge detection** helps line art with large solid areas (set it to the thinnest lines' width), **Gap close hint** closes gaps in the lines up to its size, **Clean up** takes back strokes that leak over a line, **Limit to layer bounds** keeps the colours to where the layer has paint. Under **Key Strokes**, a click on a colour picks it; **Transparent** makes it fill with nothing (for the background), **Remove** takes it away. Hold `Ctrl`+`Shift` while painting to turn **Edit key strokes** the other way for that stroke, or `Alt`+`Shift` to turn **Show output** the other way: the stroke is still a key stroke, and the switch comes back when you let go. The colours are kept in the file |
| Smart patch | The Smart patch tool takes away what you paint over: drag the brush (its size across, shown as a circle) over a blemish or an object, and when you let go that part of the layer is filled from the picture round it. **Accuracy** sets how much picture round it is looked at (higher is slower), **Patch Radius** the size of the patches it copies. It fills only inside the selection, if there is one. Each patch is one undo step |
| Enclose and fill | The Enclose and fill tool fills the regions inside an area you draw round line art, so a whole drawing's shapes fill in one go. Draw the area as its **Enclosing method** says: a rectangle, an ellipse, a Bezier curve (clicked and dragged out as with the Bezier curve selection), a lasso, or a brush (discs at the brush's size). **Target regions** says which regions inside it are filled: all of them, those of a specific colour or transparent, all but those, or those a specific colour or transparency surrounds (the region colour beside it). Regions touching the area's edge are left out unless **Include contour regions** is on, and **Invert** fills the other regions instead. The rest of its options are the Fill tool's: what it fills with, the layers it looks at, **Threshold**, **Spread**, **Close gap**, the selection as a boundary, anti-aliasing, grow or shrink and feather. Each area is one undo step |
| Shapes | Line, Rectangle, Ellipse, Polygon and Polyline, beside the brush in the toolbox, paint with the brush. **Line**: drag; `Shift` keeps it to steps of 15°, `Alt` moves it; it follows the pen's pressure (**Use sensors**), is painted as you drag (**Show preview**) and shows a guide (**Show guideline**); **Snap to Assistants** takes both its ends to an assistant (see the Assistant tool), **Snap Eraser** too while it erases. **Rectangle** and **Ellipse**: drag; `Shift` makes a square or circle, `Ctrl` grows it from its middle, `Alt` moves it, `Ctrl`+`Alt` turns it; **Width**, **Height** and **Ratio** follow the drag, and a value you type is fixed (its lock); a rectangle's corners can be rounded (**Round X**, **Round Y**, linked at first). **Polygon** and **Polyline**: click each point; a double-click, `Enter` or `Shift`+click ends it, a click on the first point closes it, the right button or `Shift`+`Z` takes the last point back, `Escape` drops it. Each is filled (**Fill**: the foreground or background colour) and outlined (**Outline**: the brush, or the brush in the background colour) as the options bar says; each is one undo step |
| Gradient | The Gradient tool (`G`): drag from where the gradient starts to where it ends (`Shift` keeps the line to steps of 15°); it covers the layer, or the selection, at the brush's opacity and blending. In the options bar: **Shape** (Linear, Bi-linear, Radial, Square, Conical, Conical symmetric, Spiral, Reverse spiral, and Shaped, which follows the selection's outline), **Repeat** (None, Forwards, Alternating), **Anti-alias threshold** (softens a repeat's hard edge), **Reverse** and **Dither**. The gradient button on the bar chooses the gradient: foreground to background, foreground to transparent, or a gradient from the resource folder or a bundle (GIMP `.ggr` and SVG gradients); one undo step |
| Colour | The Colour panel: the colour picker (it fits the panel: its wheel sits beside its other controls wherever that makes it larger, as in a short or wide panel, and under them in a narrow or tall one; its colour model and layout lists sit beside the two colour squares at the top, its numbers and saved colours take the panel's width, its saved colours are one row that scrolls sideways, and it shows no recent colours of its own, as the history is that list), a second colour (`X` swaps them, `D` makes them black and white), the colour history (along the panel's right edge when it stands beside the picker; the colours painted with last, never the eraser's; ✕ empties it) and the colours from the image (the painting's main colours; ⟳, before them, takes them again). A strip that scrolls sideways scrolls with the plain mouse wheel too. Each strip has its own settings in Settings › Painting: shown or not, standing beside the picker or lying under it, how many, lines, square size, scrolling; the history can be kept per painting and the image's colours taken again after every stroke (slow on big paintings). `K` and `L` make the colour darker and lighter. `Alt`+click, or the picker's eyedropper, takes a colour from the painting |
| Smoothing | In the options bar, as the freehand brush's options: **None** (the pen's points as they are), **Basic** (a curve through them, the default), **Weighted** (each point pulled toward the ones before it: *Distance at max speed* and *Distance at min speed*; *Stroke ending* keeps a lifting pen's tail; *Smooth pressure*; *Scalable distance* keeps the distances on the screen at any zoom), **Stabilizer** (the line is the average of the pen's last places, so it goes on catching up while the pen rests: *Sample count at max speed* and *at min speed*; *Delay* holds it until the pen is that far away; *Finish line* takes it to where the pen lifted; *Stabilize sensors* averages pressure and tilt too) and **Pixel** (lines one pixel wide with no L-shaped corners, for pixel art). Weighted and Stabilizer share their two values; the link beside them keeps their ratio when one of them moves (on at first). Under them, **Snap to Assistants** (the Freehand brush's and the Multibrush's own, `Ctrl`+`Shift`+`L`) makes strokes follow the assistants: **Magnetism** sets how strongly, **Snap to Single Line** keeps a stroke to the first assistant it follows, **Snap Eraser** snaps while erasing too. It starts off each time the app opens |
| Pressure curve | How pressure becomes size and paint, for every brush: Straight, Soft or Firm in Settings › Painting, or drawn in **Settings › Tablet Settings…** of the Painting view's menu (drag a point, press the line to add one, up to eight), which makes it Custom. Each brush's own curves are in the brush editor |
| Opacity | A stroke never covers more than its opacity, however often it crosses itself |
| Sliders | The app's own: hold one with the pen or the mouse and it follows you outside it until you lift; a double-click puts back its default |

### Brush files

Paint with the brushes you already have: brush files from other painting apps, and bundles shared online.

![A brush's menu in the Brushes panel over Yellow fruit, color study: Assign to tag open on its tags, Sketching among them](docs/screenshots/painting-brush-files.webp)

| | |
| --- | --- |
| Bring them in | **Import brushes** in the Brushes panel: brush presets (`.kpp`), MyPaint brushes (`.myb`), bundles (`.bundle`), brush tips (`.gbr`, `.gih`, `.png`, `.svg`: an SVG tip is drawn as a grey mask, as the original does) and patterns (`.pat`). Presets of every engine the app paints are read as the original saves them, those that keep no tip of their own (particle, grid, deform) and MyPaint ones too |
| Animated tips | An animated tip (`.gih`) holds several pictures; each dab paints the one its header picks, as the original's: one after another, at random, by the stroke's direction (thick-paint brushes with their light drawn in turn their light with the stroke), by pressure, by the pen's tilt or by speed |
| Where they go | The resource folder in the Library (Settings › Painting, *Painting resources* at first), each kind in its own folder: bundles, brushes, paintoppresets, patterns, gradients, palettes, gamutmasks, workspaces and tags. Files you put there yourself are read too (gradients: `.ggr` and `.svg` files in its gradients folder, and those in bundles), and in the desktop app a file put there while the app is open, a bundle in its bundles folder say, is read by itself a moment later; **Reload resources** reads them all again |
| Find them | By a bundle's tags, picked at the top of the panel, or by name in the search box of its action bar, at its bottom |
| Your own tags | The **Tags** button beside the tag list: **New tag…**, **Rename tag…** and **Delete tag** (the brushes stay; **Undo deletion** brings the last one back). Right-click a brush for **Assign to tag** (a tag, or a **New tag…** with it) and **Remove from this tag**. A bundle's tag can be changed the same way; your tags are kept with your painting settings |
| How they are read | Bundles stay packed. The panel lists every brush from an index of the resource folder (`resourcecache.json` in it), made once and updated only for files that are new or changed; a brush is read from its file or its bundle only when it is picked |
| How they look | Each brush shows the picture its preset holds; the list button switches between **Thumbnails** (the pictures alone) and **Details** (with names), and its **Thumbnail size** slider sizes the pictures; `Ctrl` + the wheel over the list does too |
| What paints | Presets of every brush kind: pixel, colour smudge, filter (with any filter that can paint), sketch, spray, curve, grid, particle, hatching, deform, quick, shape, clone, tangent normal, bristle and MyPaint, with their tips, textures and curves; a preset of a kind the app does not know is left out, and the panel says which and why |

### Painting layers

Keep the sketch, the colours and the light apart, and change one without spoiling the others.

![The Layers panel of Yellow fruit, color study: the Construction and Light layers over the study's own layer](docs/screenshots/painting-layers.webp)

| | |
| --- | --- |
| The list | The top layer first, each with a small picture (a group's shows all its layers together). A press picks the layer to paint on (`Ctrl` and `Shift` pick more); a double-click on its name renames it; drag to move into or out of a group (a mask dragged onto a layer becomes its mask; among masks, a drag changes their order; **Move up** and **Move down** keep a mask among its layer's masks); a group stays open or folded as you left it (its arrow) |
| Its buttons | Over the list, each on one line: the blending mode, then the opacity (a slider and its number; moved again and again it is one undo step). The action bar under the list: **Add** (its arrow lists every kind), **Duplicate**, **Move down**, **Move up**, **Properties** (its arrow lists what can be done to the layer) and, at the far end, **Delete**. **Filter the layers** and **Panel settings** are in the panel's title bar |
| Blending modes | A layer's **Blending Mode** list has every mode of the 8-bit colour space, 134 of them, under their groups (Arithmetic, Binary, Darken, HSI, HSL, HSV, HSY, Lighten, Misc, Mix, Modulo, Negative, Quadratic): from Normal, Multiply and Screen to Behind, Grain Merge, Divide, Hard Mix and Luminosity/Shine. It is kept in the painting's file and read from files of other programs that name the same modes |
| A layer's tip | Rest the pointer on a layer's row: its name, its picture at a larger size, and its opacity, blending mode and switches (visible, locked, inherit alpha, alpha locked or pass through) |
| Layer preview | Hover a layer's small picture: a larger picture with its opacity, blending and switches. The rest of its row shows its name only |
| Its settings | The cog in the panel's title bar: **Thumbnail size** (`Ctrl` + the wheel anywhere over the Layers panel too) and **Tree indentation** as sliders (a group's layers step in from its picture by the indentation at every size and panel width, a line under each group's arrow; in a narrow panel the step is smaller); **Blending info** (none, simple: only an opacity or mode that changed, balanced: both when either changed, detailed: both always), its opacity and **Inline** (beside the name or under it); **Checkbox for selecting layers**, a box on each row that picks it with the others. Kept with the workspace |
| Kinds | Paint layers, groups, fill layers, filter layers (a filter of everything under them), clone layers and file layers (a picture from the Library); masks: transparency, filter, colourize, colour overlay, transform and local selection. **Add** and the right-click menu have them all, with cut, copy and paste of layers, convert, split alpha, isolate and Select opaque |
| Fill layer generators | A fill layer's **Properties** pick its **Generator**, as the original's list: **Colour** (its colour everywhere), **Gradient**, **Multigrid**, **Pattern** (a pattern of the Patterns panel, sized, moved, sheared and turned), **Screentone** or **Simplex Noise**; the generator's own settings show under it, the same as in Halftone's screens, and the layer is drawn again as they change |
| Vector layers | **Add** > **Vector layer** (`Shift`+`Insert`): shapes, paths, text, comic panels and speech balloons, made with the canvas's own tools. While a vector layer is the one picked, the canvas's tools take the toolbox's place (one set of tools, as in the original), in the toolbox's own look and following its Icon size and Layout; the Colour panel shows a selected shape's fill, and a colour picked there fills the selected shapes; the magnet also catches on the painting's edges and on the box of what the other shown layers hold and work there as on the canvas, their options in the bar over the painting; with shapes selected, the value chips stand by them and the **Actions** bar along the bottom of the painting, as on the canvas, with what works on a painting's shapes (Objects, Edit shapes, Arrange, Selection, Find; not the canvas's Files, Adjust, Attach, View in library, Tag, Sheets or Hide); the painting's own tools, the brush's bar and the painting tools' options step aside: Select, Edit nodes, Pen, Shape and Path, Speech balloon, Comic panel, Lasso, Text, Object eraser and Reshape, with their options and the right-click menu. The canvas's panels, the Hand, Scale, Sheet and Note tools, Import, Screenshot and Search are left out there. Each change is one step of the painting's undo; the layer blends, fades and stacks with the painting's other layers, and is saved with the painting (other programs see its picture). Pick another layer to paint again |
| Properties | `F3`: its name, colour label, blend, opacity and its kind's own settings, previewed until OK |
| Convert and flatten | **Convert** in the right-click menu turns a paint layer into a transparency, filter or selection mask of the layer under it (its greys say where it shows or works), and any layer or mask into a paint layer of what it shows; **Flatten layer** makes a group, or a layer and its masks, one paint layer of what it shows (its local selections stay) |
| Painting on masks | A transparency, filter or selection mask picked is painted on as a layer is, in greys (white shows, black hides), and so is a fill or filter layer, to show it only in places (it starts white: everywhere): with the brushes and the eraser, and also the Fill tool, the gradient, the shape tools, **Fill with Foreground Colour** and the others of the Edit menu, **Clear** (`Delete`: it hides) and the Filter menu (a blur softens its edge) |
| Layer styles | **Layer style…** in the right-click menu: effects made from the layer's shape: **Drop Shadow**, **Inner Shadow**, **Outer Glow**, **Inner Glow**, **Bevel and Emboss** (the edge raised or sunk as if lit: its **Style** Outer Bevel, Inner Bevel, Emboss or Pillow Emboss, **Depth**, **Direction**, **Size**, **Soften**, the light's **Angle** and **Altitude**, and the highlight's and shadow's mode, colour and opacity; under it **Contour** shapes the edge's slope with its **Range**, and **Texture** presses a pattern into it, at its **Scale** and **Depth**, **Invert** and **Link with Layer**), **Satin** (a silky sheen: the shape's blurred edge moved both ways along an angle, or its **Invert**), **Colour Overlay**, **Gradient Overlay** (a gradient over the paint: its **Style** Linear, Radial, Angle, Reflected or Diamond, **Reverse**, **Align with Layer**, **Angle**, **Scale** and **Dither**), **Pattern Overlay** (a pattern repeated over the paint, its **Scale**, **Link with Layer**) and **Stroke** (an outline round the paint: its **Size**, **Position** Outside, Inside or Centre, and a **Fill Type** of a colour, a gradient or a pattern), each with its blending mode (any of a layer's), opacity and size (angle and distance for shadows; **Use global light** turns every shadow at once). The gradient or pattern is a button that opens its list. The painting shows them as they change; OK keeps them as one undo step, Cancel puts back the ones before. **Copy Layer Style** and **Paste Layer Style** (right-click menu and Edit menu) put one layer's effects on another. **Saved styles**: **New Style…** keeps the style by a name in the resource folder's style library *CustomStyles.asl*; **Import Style…** brings in a layer style library (.asl, the file other painting programs use); the **Styles** page lists each library's styles, and one picked is the style shown and edited; **Export Style…** downloads the style alone as a library file. Kept in the painting's file |
| Find | The funnel: layers by name and colour label |
| On each | Show or hide (the eye), lock, and lock its transparency (paint only where it has paint, for shading inside a shape); a mask has the eye and the lock. A locked layer or mask is not changed, moved or deleted (with several picked, one locked keeps them all) |
| Blend and opacity | Normal, Multiply, Screen, Overlay, Darken, Lighten, Colour dodge and burn, Hard and Soft light, Difference, Exclusion, Hue, Saturation, Colour and Luminosity |
| Transform layers | The Layers panel's menu (the arrow beside its properties button): **Transform** mirrors, scales, rotates (by an angle, 90° or 180°), shears or offsets the picked layers, round the middle of what they hold, keeping the painting's size; with a selection, only the selected pixels change. **Transform All Layers** does the same to every layer. Locked layers are left as they are |
| Layer pictures in and out | The Layers panel's menu › **Import/Export**: **Save Layer/Mask…** saves the active layer as it shows (or a mask) as a PNG picture in the Library; **Import Layer…** brings a Library picture in as a new paint layer at the painting's top left, at its own size, named after its file, or as a transparency, filter (Levels) or selection mask of the active layer, from its lightness and opacity. **Split alpha › Save merged…** on a transparency mask saves its layer with the mask as its opacity, as a PNG named after the layer, and leaves the layer as it is |
| Split layer | The Layers panel's menu › **Split layer…**: a new layer for every colour of the layer (clear parts left out), named by the nearest swatch of the Palette panel's palette or by its red, green, blue and alpha values. **Fuzziness** (0 to 200) counts near colours as one; the layers can go in a *Colour* group, each in a group of its own, alpha-locked, sorted with the fewest pixels on top, the original hidden; or **Split Into Local Selection Masks** puts one selection mask per colour on the layer |
| To file layer | The Layers panel's menu › Convert › **To file layer**: the layer saved as a PNG in the Library, named after the painting and the layer, and put back as a file layer showing that picture |
| Edit metadata | The Layers panel's menu › **Edit metadata…**: the layer's creator name, publisher, rights, date, title and description, kept in the file; an empty field is taken away |
| Save vector layer as SVG | The same Import/Export menu › **Save Vector Layer as SVG…**: a vector layer's shapes as an SVG in the Library, on a page of the painting's size, named after the layer |
| Save group layers | The Layers panel's menu › Import/Export › **Save Group Layers…**: each group layer as a PNG of the painting's size in the Library, named after the painting and the group. **Convert Invisible Groups** takes hidden groups too; **Export Only Toplevel Groups**, on at first, leaves out the groups inside groups |
| Clones array | The Layers panel's menu › **Clones array…**: clone layers of the active layer in a grid, which change as it changes. Give the columns and rows before and after it and each step as an X and Y offset or as a distance and angle (one follows the other); the clones go in a *+ Array of* group above it and a *- Array of* group under it, **Column Preference** choosing which clones count as after it |
| Keys | New paint layer (`Insert`), Group (`Ctrl`+`G`), Ungroup (`Ctrl`+`Alt`+`G`), Duplicate (`Ctrl`+`J`), Merge down (`Ctrl`+`E`: what the layer shows, its masks and style with it, goes onto what the layer under it shows, of any kind, which keeps its name, opacity and blending mode; with several layers picked it merges them into one, where the top one was), Flatten image (`Ctrl`+`Shift`+`E`), Remove (`Shift`+`Delete`), up and down (`Ctrl`+`Page Up` and `Page Down`: past a group's edge it goes in or out), the layer above or below (`Page Up`, `Page Down`), the one active before (`;`). Copy or cut the selection to a new layer: `Ctrl`+`Alt`+`J`, `Ctrl`+`Shift`+`J` |

### Painting selections

Paint only inside a shape: what is outside the selection is dimmed and no brush, fill or clear reaches it.

![Yellow fruit, color study with the left pear selected, everything outside it dimmed, a shading stroke kept inside the selection](docs/screenshots/painting-selection.webp)

| | |
| --- | --- |
| Tools | Rectangular selection (`Ctrl`+`R`), Elliptical selection (`J`), Polygonal selection (click each point; a double-click, `Enter` or a click on the first point closes it, the right button or `Shift`+`Z` takes the last point back), Freehand selection, Contiguous selection (the region like the pixel you click), Similar colour selection (every pixel of its colour) and Bezier curve selection (corners clicked and curves dragged out as with the Bezier curve tool; a double-click, `Enter` or a click on the first point closes it, the right button takes the last point back; `Shift` and `Alt` at its first click add and take away, as they do for the others) and Magnetic selection (each click is an anchor, joined to the one before along the picture's edges; dragging lays anchors as you go, every **Anchor Gap** px where it finds an edge as strong as **Threshold**; drag an anchor to move it; a click on the first anchor closes the path and a second click there selects it, as do `Enter`, **Complete selection** in the options bar or letting go of `Ctrl` held between clicks; `Shift`+`Z` takes the last anchor back; `Escape` or **Discard selection** lets it go; **Filter Radius** sets how blurred the edges it looks for are, **Search Radius** how far round the line it looks), the last six with no key until you give them one; the brush is `B`. The rectangle and the ellipse are dragged as the Rectangle and Ellipse tools are, with their keys and sizes |
| Add and take away | Hold `Shift` as you start to add, `Alt` to take away, both for only where they overlap, `Ctrl` and `Alt` for where only one of them is, `Ctrl` for a new one; or pick the action in the options bar. A click with no drag deselects |
| Adjustments | In the options bar, for each selection tool: **Anti-aliasing** (smooth edges, on at first), **Grow** (or shrink, below 0) and **Feather**; the two colour selections also look at the layers you choose, with **Threshold**, **Spread**, and for Contiguous selection a boundary colour, **Close gap** and the selection as a boundary |
| Select opaque | Where a layer has paint, partly where it is partly clear (a mask: where it shows; a group, a fill, filter, clone, file or vector layer: what it shows): its button in Layers, or `Ctrl`+click on a layer's picture (with `Shift` to add, `Alt` to take away, both to intersect). A group gives the paint of every layer in it |
| Select all, none, again, invert | `Ctrl`+`A`, `Ctrl`+`Shift`+`A`, `Ctrl`+`Shift`+`D` (the selection let go last), `Ctrl`+`Shift`+`I` |
| A selection tool's right button | Its **Selection Actions** menu in place of the pie: Select all, Deselect, Reselect, Invert selection, Cut or Copy selection to new layer, **Transform** (while there is a selection: Grow, Shrink, Border, Smooth, Feather) and **Trim to selection** (Crop to selection) |
| The Select menu | Its button in the bar above the painting: Select all, Deselect, Reselect, Invert selection, Select opaque, then the changes below, and the selection bar on or off |
| Grow and shrink | **Grow selection…** widens the selection all round by the number of pixels you give, its corners rounded; **Shrink selection…** narrows it, and with **Shrink from image border** off it stays where it meets the painting's edge |
| Scale and display | **Scale…** resizes the selection's box to the width and height you give, round its middle, with a pixel filter; **Display Selection** (`Ctrl`+`H`) hides or shows the selection's outline, the selection still in use; **Show Global Selection Mask** puts a **Selection** row at the top of the Layers panel: pick it and the brush paints on the selection itself (painted means selected, erased means not), one undo step a stroke; pick a layer to paint on it again |
| Convert to shape | The Select menu › **Convert to Shape**: the selection's outline as a vector shape with a 1 px outline of the foreground colour and no fill, on the active vector layer, or on a new vector layer above the active layer |
| Colour range | **Colour Range…** selects where the active layer has reds, yellows, greens, cyans, blues or magentas, or its highlights, midtones or shadows; **Fuzziness** says how near (0 to 200), **Invert** takes what does not match, and Add or Subtract changes the selection. **Select** adds a step at once and **Deselect** takes the last one back; **Cancel** takes them all back |
| Border, feather, smooth | **Border selection…** keeps only a band round its edge, as wide as you give either side (**Anti-aliasing** softens its outer side, for widths over 1); **Feather selection…** (`Shift`+`F6`) softens its edge that many pixels each way; **Smooth** rounds off its jagged steps. A selection left with nothing in it goes |
| Fill and clear | Fill paints the selection, or the whole layer: `Shift`+`Backspace` in the colour, `Backspace` in the second colour; Clear (`Delete`) empties it |
| The selection bar | While there is a selection, below it: Select all, Invert, Deselect, Fill, Clear, Selection to layer and Crop to selection. Its pin keeps it at the bottom of the view, its grip moves it (the place is kept), and Settings › Painting turns it off |
| Crop to selection | The painting cut to the selection's box, the selection kept with it; Undo brings the whole painting back |
| Undo | Every change of the selection is an undo step |

### Painting filters

Change the colours of a layer, blur, sharpen or stylise it, and see the change on the painting before you keep it.

![The Levels window over Yellow fruit, color study, the black point of its input levels moved up and the study darker in its preview](docs/screenshots/painting-filters.webp)

| | |
| --- | --- |
| The menu | **Filter** on the bar: **Apply Filter Again**, **Apply Filter Again (Reprompt)** (its window, with the last settings), then the groups Adjust, Artistic, Blur, Colours, Edge Detection, Emboss, Enhance, Map and Other, each with its filters by their names. A filter with nothing to set (Invert, Auto Contrast, Maximize Channel…) runs at once |
| Its window | A filter opens a window titled with its name that leaves the canvas free to move and zoom, and the painting shows the filter as you change its settings (**Preview**, on at first). The button at its bottom left shows or hides the list of every filter, in folding groups, to switch to another. Besides its sliders, ticks and choices, a filter may have a curve for each channel (Colour Adjustment curves; Cross-channel adjustment curves also has each curve's **Driver channel**; the point last pressed shows as **Input** and **Output** numbers you can type, the red, green, blue or alpha histogram shows behind the curve, **Logarithmic** or not, and **Reset** puts the channel's curve back), a **Gradient**, a **Palette** or a **Pattern** from your resources (*Choose…*; palettes are .kpl or .gpl files in the resource folder, patterns are those of the Patterns panel), a grid of **Colours** (Index Colours: a row a shade, each colour with its tick; a swatch changes it), or a **Reference image** from the Library. Two sizes that go together (a blur's two radii, Pixelize's width and height) have a chain button beside them that keeps them linked. **OK** (or `Enter`) changes the layer, one undo step; **Cancel** (or `Esc`) leaves it as it was |
| HSV Adjustment | **Type** (HSV, HSL, HSI, HSY or YUV), then its three sliders, each bar coloured with what it does from where the others stand. **Colourize** lays one colour over the lightness: its hue runs 0 to 360 and its saturation 0 to 100, and switching it moves each slider to the same place along its new range |
| Levels | **Modify lightness only** or **Modify all channels independently** (then the channel: RGB, Red, Green, Blue, Alpha, Hue, Saturation, Lightness), and **Reset channel**. **Input Levels**: the channel's histogram (linear or logarithmic, scaled to fit or to cut long peaks; drag it up or down to scale it, double-click to switch), the black point, gamma and white point on a slider (drag a handle or click beside it; the arrows move the handle picked, `Ctrl`+arrows pick another, `Shift` moves it finely) and as numbers. **Output Levels**: black and white points the same way. **Apply auto levels** opens Auto Levels: how much to clip of the shadows and highlights, how far the points may move, the shadow, highlight and midtone colours and how to set the midtones; its changes show at once and **Cancel** takes them back. With all channels, auto levels and **Reset** for all of them |
| Threshold | Its lightness histogram (**Logarithmic** or not) over a slider whose one handle is the **Threshold level** (drag it or use the arrows, `Shift` finely), also as a number |
| Halftone | Turns the layer into printed dots or lines: by its brightness (a foreground over a background), each colour channel on its own, or only its opacity. Each page picks its screen: **Colour**, **Gradient** (a gradient from your resources, black to white until you choose one, with its shape, repeat, start and end in pixels or as a share of a side, the end also by angle and distance), **Multigrid** (a tiling of rhombs, at 5 dimensions a Penrose tiling, coloured from a gradient, green to blue until you choose one, with line width, connector marks and colour factors), **Pattern** (a pattern of the Patterns panel, sized, moved, sheared, turned and, if you like, kept on whole pixels so it repeats without seams), **Screentone** or **Simplex Noise**; then **Hardness** and **Invert** |
| Dithering | Gradient Map (Colour Mode **Dither**) and Palettize (**Dither**, and Alpha Mode **Dither**) pick between two colours by a threshold: **Pattern** reads it from a pattern you choose (its lightness or its opacity, *Auto* takes whichever changes more), repeated from the painting's corner; **Noise** from a seed. **Spread** narrows it round the middle. Until a pattern is chosen (or while the one named isn't in your resources) the threshold is the middle |
| A filter mask | **Create Filter Mask** in its window keeps the filter as a mask of the layer instead, to change or hide later without touching its pixels. Made while something is selected, it shows only there; paint on it in white to show the filter, in black to hide it |
| Inside a selection | Only what is selected changes, its soft edge blended in |
| Filter layers and masks | Their properties (`F3`) show the same settings as the window, with the filter to choose; a new one starts with Levels |
| Keys | `Ctrl`+`I` Invert, `Ctrl`+`Shift`+`U` Desaturate, `Ctrl`+`U` HSV Adjustment, `Ctrl`+`L` Levels, `Ctrl`+`M` Colour Adjustment curves, `Ctrl`+`B` Colour Balance; `Ctrl`+`F` Apply Filter Again |

### Quick keys

Keep your eyes and your hand on the painting: change brush, colour, a value or the view at the pen, with one key.

![The brush pie open over Yellow fruit, color study: brushes on a dark ring, the one the pointer moves toward lit, a settings button at its bottom right](docs/screenshots/painting-pie.webp)

| | |
| --- | --- |
| Pies | Hold a pie's key: a ring of values opens under the pointer. Move toward one (its part of the ring lights up) and let go of the key: it is picked. Let go in the middle: nothing, the top value, or the value picked before, as the pie is set |
| The pies | Brush presets (red, green, blue and this painting's own; red holds the brushes tagged *★ My Favourites*, as Krita's pop-up palette, green *Sketch* and blue *Paint*), Misc tools (Crop, Reference Images, Gradient, Multibrush, Assistant), Painting blending modes, New layer with a blending mode, Actions (red, green and blue: view, selection and layer actions), Transform tool modes (Free, Perspective, Warp, Cage, Liquify, Mesh: the Transform tool in that mode), Foreground colour, Opacity and Brush size. `Q` holds the brush pie and `W` the tools; the right button opens the pie Settings › Painting names (the brush pie at first); on a touch screen, a long press with one finger opens it, slide and lift |
| Edit a pie | While its key is held, press the settings button at its bottom right: the pie stays open with a list beside it. Drag values round the ring, out of it to take them away, or in from the list (it has a search, and an action pie's list is grouped as the original plugin's). The value you drag follows the pointer, and the pie makes room for it and marks with a dashed ring where it will land; off the pie, a value from the ring turns dashed red, as letting go there takes it away. The tabs above the list stay in one row at the top; **Preferences** sets, on the app's own rows of settings, its size, its icons' size, what the middle does, its own colours, its opacity and how its names are cut, and holds **Reset values** (back to the pie's default) and **Set as default** (its values as they are now become the default Reset values goes back to); **Save location** keeps its values in the workspace or with this painting. The tick in its middle keeps the changes |
| Pies of your own | Settings › Painting › **Pies**: **New pie** asks what it holds (brush presets, tools, blending modes, a new layer with a blending mode, actions, colours, opacity, brush size, brush flow, the active layer's opacity or blending mode, the active layer itself, canvas zoom, canvas rotation or brush rotation) and its name; a pie of layers shows the painting's layers as they are now, all of them, only the shown ones, or those shown or hidden as the active one is (its **Layers** preference); **Show all** lists every pie, yours with Rename and Delete. **New pie** in a pie's Preferences makes a copy of that pie. Up to 24; give each a key in Settings › Shortcuts |
| Cycling keys | Each press takes the next value; a long press goes back to the first: opacity (70, 50, 30, 100 %; from a tool that cannot paint it picks the brush tool first), the selection tools (freehand, rectangle, contiguous; a long press: the brush tool), the brushes tagged *Erasers* (a long press: *Marker Details*). Held a moment, a button at the top left edits its values; a brush cycle follows a tag (**Tag mode**) or holds brushes picked by hand |
| Held keys | The eraser (Preserve alpha off) or Preserve alpha (the eraser off) while held, a short press switches it, and from a tool that cannot paint the brush tool is picked first; the Move tool while held; the painting without the active layer, or without the layers above it, while held |
| Drag to change | Hold the key and move the pointer: brush size (left and right) and opacity (up and down); canvas turn and zoom; the undo history (left undoes, right redoes); the layers (up and down, the active one alone while held: every layer, group and mask bottom to top, but not what is in a folded group or under a folded layer) |
| Rotation dial | Hold its key and point: between the middle and the ring the canvas, or the brush's tip, turns in steps (24 at first), past the ring exactly where you point, in whole degrees. Its settings button (at its bottom right, or at the painting's top left when the dial is hidden) sets what the original's does: **Hide widget**, **On deadzone** (keep the change, go back to the angle before, or 0), **Inverse zones** (the exact zone first), **Divisions**, **Deadzone scale**, **Inner zone scale**, **Active colour**, **Outline opacity**, **Counterclockwise** and **Offset** (where 0° is) |
| Quick keys of your own | Settings › Painting › **Pies** › **New key**, as the original plugin's templates: a **Held key** (a toggle such as View grid or Isolate layer, or any value a pie can hold, such as 50 % opacity or the Fill tool, while held; a short press switches it), a **Cycling key** (the values of any kind a pie holds, actions too: each press the next), a **Cursor tracker** (brush size, opacity, flow, layer opacity, zoom, canvas or brush rotation, the undo history or the layers, across and up and down; its layers all, the shown ones or those shown as the active one is) or a **Rotation dial** (the canvas or the brush). Each has **Steps**, the original's instructions: any of eleven toggles on or off when pressed, or on or off while held; the brush tool on tools that cannot paint; an undo when pressed; the active layer or the layers above it hidden while held. **Show all** lists every key, yours with Edit, Rename and Delete. Up to 24; give each a key in Settings › Shortcuts |
| The original's actions | Every action of the original plugin's action pies the painting has is in an action pie's list, under the original's name and group (File, Canvas navigation, Filters shortcuts, Layer stack, Brush property editing and the rest), with every other command of the painting after them (*More commands*): among them the colour steps (lighter, darker, more or less saturated, hue clockwise or counter-clockwise, redder, greener, bluer, yellower, as Krita's canvas controls step them; `K` and `L` step lightness the same way), flow, fade and scatter up and down, Brush Option Sliders 1 to 5, Use Pen Pressure, Instant Preview, Toggle Brush Outline, Toggle Selection Display Mode (marching ants or a red mask), Rename Current Layer, Toggle Layer Soloing, Move Into Next and Previous Group, Show Snap Options Popup, Docker Box, the MyPaint and Minimal shade selectors and the colour history at the pointer, Force Palette Colours, Eraser Preset, Set Copy From, Show Coordinates (while the Move tool drags), Export Layers, Next and Previous document, Search Actions, Show Docker Titlebars and the two toolbars hidden or shown. Not here: Detach Canvas (the painting is in one window) and Lock Toolbars (its bars do not move) |
| Panels under the pointer | Each panel can have a key: it opens at the pointer, works as it does in its place, and goes back when the pointer leaves it (not while a menu, list or popover it opened is open) or the key is pressed again |
| Keys | Only `Q` and `W` have a key at first: give the others theirs in Settings › Shortcuts, in the groups Painting: pies, quick keys and panels under the pointer |
| Every choice a command | Each pie value, key and button runs a command, so they are in the command palette (`Ctrl`+`Enter`) and in macros too |
| Every action in the palette | The command palette (`Ctrl`+`Enter`, as everywhere in the app and as the original's action search) finds every action of the Painting view by its name: each row of its menus (*Gaussian Blur*, *Snap To Grid*), each tool (*Painting tool: Fill*), brush preset and blending mode, and asks for a value a command needs (*Brush size*). Outside the Painting view, type `@painting` first |

### Checkpoints

Keep a layer as it is before a bold change, and go back to it if the change does not work.

![The Checkpoints of the Construction layer in the Layers panel: two checkpoints, Rough ovals and Contour, each with a small picture, the time, a button to go back and one to delete](docs/screenshots/painting-versions.webp)

| | |
| --- | --- |
| Show them | The **Checkpoints** button beside the filter in the Layers panel's title bar splits the panel in two: the layers above, the picked layer's checkpoints under them; press it again to put them away |
| Save one | **Save checkpoint** under the checkpoints, or `Ctrl`+`Alt`+`S`: the active layer as it is now, of any kind: its pixels and settings, its masks, and for a group every layer in it |
| Go back | Its back button: the layer as it was then, with all it held (a group gets back the layers it had then). Undo brings back what was there before |
| Cost | Checkpoints share every square of the layer that has not changed, so they take little memory |
| Kept | While the painting is open; they are not saved in its file |

### Timelapse

Share how a painting grew: a picture every few strokes, not a video of the screen, as Krita's Recorder keeps it.

![The Timelapse panel recording every 2 strokes, its last picture of Yellow fruit, color study, the number of pictures and its buttons](docs/screenshots/painting-timelapse.webp)

| | |
| --- | --- |
| Record | Its switch in the Timelapse panel; a picture every 4 strokes at first (every stroke to every 16). Undone strokes come off the count |
| Resolution | The pictures' size: **Original** (the painting's, at first), **Half** or **Quarter**, from the next picture |
| Quality | 1 to 100 (80 at first): finer pictures above, smaller ones below |
| Play | Plays in the panel |
| Export… | The **Export timelapse** window: **Format** (Video, as MP4 where the browser makes it, else WebM; or GIF), **Frame rate** (30 pictures a second at first), **Result first** (the finished painting shown for 2 s before the film), **Hold the end** (5 s), **Longest side** (0: as recorded; a GIF without one is kept under 2 MB) and the **Library folder** it goes to (the Paintings folder at first). Its heading says how long the film will be; what you choose is kept for next time. A video takes as long as it plays |
| Timelapse GIF, Timelapse video | In the command palette: made at once with the options last chosen |
| Kept | In the painting's file, beside its layers |

### Saving paintings

Keep versions of a painting, and hand it on in the format the next person needs.

![The File options menu beside Save open over Yellow fruit, color study: Save As, versions, Export and the recent paintings](docs/screenshots/painting-saving.webp)

| | |
| --- | --- |
| The file | OpenRaster (`.ora`), the open layered format that painting apps read: every layer with its name, blend, opacity and locks, the groups, the whole picture and a thumbnail |
| The original's file | A `.kra` opens as it was: its paint layers, groups, filter layers, fill layers (a colour or a generator), clone layers, transparency, selection, filter, transform and colourize masks, layer styles, vector layers (its shape layers), file layers and colour masks (as its Colour Overlay) both ways, transform masks with shear, tilt and perspective, filters canvast lacks (kept and written back unchanged), CMYK and Lab colours (turned into RGB), its grid, guides and assistants, names, blend modes, opacity, visibility, locks, Inherit Alpha, Alpha Lock, colour labels, resolution and document information. **Save As…** with a name ending in `.kra` writes one the original opens the same way, without a warning: the colour profile is in it for the image and beside each paint layer, as the original writes them; the painting stays a `.kra` from then on. A file the original made in 8-bit RGBA under another colour profile than sRGB is saved back under that profile. What the original has no words for is kept for canvast inside the file |
| Where | The Library, in the Paintings folder (Settings › Painting), tagged `painting`. Saved again, it is a new version in its place everywhere, the older one in the trash |
| When | Only when you save: **Save** (`Ctrl`+`S`), Save As and the File menu's other saves. Switching views keeps the painting open, unsaved |
| While it saves | A notice says what it is doing and, after a few seconds, how long it has taken; it goes when the file is kept, or says why it was not. Export shows one too. You can keep painting meanwhile: the layers are packed on the computer's other cores, and a layer that did not change since the last save is not packed again |
| Autosave | While a painting has changes, a copy of it is kept beside its file every 7 minutes and when the app closes, as `name-autosave.kra` (Settings › Painting › *Autosave every*, 0 turns it off); your file is not touched. Saving deletes the copy. It shows no notice unless it takes more than a few seconds |
| Autosave found | Opening a file with an autosave copy asks: **Open autosave** (with its changes, not saved yet; Save writes the file) or **Open file** (as last saved: the copy is deleted). At start, the copies of paintings never saved are offered back: **Open them**, **Delete them** or **Not now** |
| Backup on saving | A save that writes over a `.kra` or `.ora` keeps the file as it was beside it as `name~` (Settings › Painting: *Backup on saving*, on at first; *Backups kept*: more than 1 numbers them, `name.1~` the newest; *Backup suffix*) |
| Pictures | A PNG, JPEG, WebP, GIF, BMP or AVIF opens as a painting of one layer; **Save** asks every time: **Save a copy** (the choice already marked) keeps the picture as it was and saves the painting beside it as `.ora` with its layers (the next free name), which it is from then on; **Replace file** writes the picture over (the layers' picture, as one; a JPEG on white), the one there going to the trash; **Cancel** saves nothing. GIF, BMP and AVIF cannot be written, so only a copy is offered. Closing, **Save Incremental Backup** and **Place on canvas** ask the same way. **Save As…** with the picture's own name asks before replacing it; with another `.png`, `.jpg` or `.webp` name it saves a picture too |
| Photoshop files | A `.psd` (or `.psb`, its kind for big pictures) opens with its pixel layers, their names, blending modes, opacity, visibility, Alpha Lock and clipping (as Inherit Alpha), its groups (pass-through ones too), each layer's mask and its resolution; RGB and grey, 8, 16 or 32 bits a channel. **Save** writes it back as a `.psd` (a `.psb` is saved beside it as one); a file with no layers opens as one |
| Clip Studio files | A `.clip` opens with its layers, folders (pass-through ones too), names, blending modes, opacity, visibility, Alpha Lock, clipping, each layer's mask and its paper colour (as a fill layer). It is not written: **Save** puts the painting beside it as a `.kra` |
| Save as, versions, backups | The arrow beside **Save** (its File menu): **Save As…** (`Ctrl`+`Shift`+`S`) saves a new file by the name you give, and the painting is that file from then on; **Save Incremental Version** saves the next numbered file beside it (`name_001.ora`, then `_002`), a letter added when that name is taken; **Save Incremental Backup** (`F4`) saves the painting and keeps the file as it was before as `name~000.ora` (the next free number) |
| Export | The File menu (the arrow beside Save) › **Export** saves the picture as a PNG in the Library; **Export Advanced…** asks first: the file's name with the extension of its type; what a flat picture loses (the layers merged, assistants, reference images, the grid); **File** (the type, PNG, JPEG or WebP, and **Also save painting** to keep its layers too); **Picture** (keep the transparency or fill it with a colour, the quality); and **Size** (width and height in pixels, linked by the link beside Width, a PNG's resolution and the scaling filter), the picture flattened before it is scaled |
| Templates | The File menu › **Create Template From Image…** keeps the painting, under the name you give, as an OpenRaster file in the Library tagged *template*; **New From Template…** opens a copy of one, not tied to its file |
| Copy and close all | **Create Copy From Current Image** opens the painting as it is now, every layer, in a new tab named "(Copy)", not saved yet; **Close All** (`Ctrl`+`Shift`+`W` in the desktop app) closes every painting in turn, asking about changes not saved, and stops if you cancel |
| Document information | File › **Document Information** edits the painting's title, subject, keywords, licence and description, and shows when it was made and last saved, its revision number (one more each save, autosaves too) and total editing time (pauses of more than 30 seconds between changes not counted); **Reset** starts those three again. Its Author part shows who saved it last: Settings › **Active Author Profile** (or Settings › Painting › *Active author*) picks Anonymous or the author profile filled in under Settings › Painting (nickname, names, initials, title, position, company, contact). All of it is kept in the painting's file |
| Open Recent | The same File menu: **Open Recent** lists the last ten paintings opened or saved, newest first, each by its name now; press one to open it again; **Clear** empties the list; the start page (no painting open) lists them too, with its own **Clear**. A hidden item is never listed |
| Rename | The same File menu: **Rename…** gives the open painting's file a new name, its type kept; a saved painting is renamed in the Library as its Rename does (undo, links and the file on disk with it), its tab at once |
| Sessions | The same File menu: **Sessions…** opens the Session Manager: **New…** keeps the open paintings under a name, **Switch To** closes the open paintings (asking about changes) and opens the session's, **Rename…** and **Delete…** (only the list: the paintings stay). Paintings never saved and hidden items are not kept |
| Quit | The same File menu: **Quit** (`Ctrl`+`Q`) closes every painting, asking about each one's changes (**Cancel** keeps the rest open), then shows the canvas; the app itself stays open |
| Reload and open as new | The same File menu: **Reload** opens the painting again as it was last saved, after asking when it has changes; **Open existing Document as Untitled Document…** opens a saved painting without tying it to its file, so Save makes a new file |
| Open | **Open painting** lists the Library's OpenRaster, `.kra`, `.psd` and `.clip` files, those made elsewhere too, and its pictures. **Open in painting** opens one of them from where you see it: its right-click menu or the button in its details (in the Library and its viewer), a selected picture on a canvas (right-click menu or the Actions bar), and the button on a picture in a note. The last one is opened again with the view |
| Place on canvas | Saves it and puts it on the open canvas as a picture of its file: paint more and save, and every canvas that shows it shows the new version |
| AI agents | They can make, open, save, place and arrange paintings, set brushes and read what is there; painting strokes, filling and clearing are refused to them, except in a test setup |

### Painting settings

![Settings, Painting page: the paintings folder, a new painting's size and paper colour, and how often it saves](docs/screenshots/painting-settings.webp)

Everything the Painting view keeps is the workspace's: on every device that opens it, and in its backups. That is its settings here, its brushes, colours and pressure curve, its pies, its keys and where its panels are.

| | |
| --- | --- |
| General | **Reopen last painting** (off at first: the painting tool starts on the start page with no painting open; on, the painting open last opens again, or the start page when there is none), the paintings folder, a new painting's width and height (0: the screen's) and paper colour, how often it saves (0: only when you save, leave or close), how many undo steps it keeps (200 by default; fewer when they would hold more than about 384 MB), **Maximum brush size** (1000 px at first, up to 10000), and the automatic layer names: **“Merged” names** (merged layers end in “Merged”), **“(pasted)” names** and **“Copy of” names** (a duplicated layer starts with “Copy of”), each on at first; **Show root layer** puts a “root” row, the group every layer is in, at the top of the Layers panel |
| Brush flow mode | **Creamy** (flow thins each dab, the opacity caps the stroke) or **Hard**, the original's older way: flow also lowers the opacity and thin dabs still build up over each other |
| Cursor | **Brush cursor icon**: no cursor (the default), the tool's own icon, an arrow, a small circle, a crosshair, a triangle for the right or left hand, or a black or white pixel. **Brush outline shape**: the tip's own shape (the default), a circle round it, the circle with a mark that points where the pen leans and grows the more it leans, or no outline. **Show outline while painting**, and **Effective outline size** (the outline shrinks and grows with the size pressure gives each dab). **Brush outline colour**: magenta at first; the line is drawn in that colour over a thin edge that stands out from it (white round a dark colour, dark round a light one), so it shows on light and dark alike. While you only hover, an outline up to 128 screen pixels across with no cursor icon is the pointer's own picture, which the system moves, so moving the pointer costs nothing; a bigger one, one with an icon or with the pen's lean, is drawn over the painting. **Use separate settings for eraser**: the eraser gets its own icon (an eraser at first), outline, colour (light green) and switches. The mouse and the pen get the same cursor and outline |
| Tablet | The pressure curve every brush goes through: Straight, Soft, Firm, or Custom (drawn in Tablet Settings, in the Painting view's Settings menu); **Maximum brush speed** (the pen speed a Speed sensor reads as its fastest, 30 px per ms at first), **Brush speed smoothing** (how many pen moves the speed is averaged over, 3 at first) and **Tilt direction offset** (degrees added to the pen's tilt direction) |
| Canvas input | What the mouse wheel does (zoom or move), the keys held with a click that pick a colour (**Pick colour**: the whole picture, `Ctrl` at first; **Pick from layer**: the current layer, `Ctrl`+`Alt`), how far `4` and `6` turn the canvas, which pie the right button opens |
| Display | Graphics acceleration; the checkers where a painting is see-through (their size in screen px, their two colours, and **Move checkers** to scroll them with the painting); the colour around the painting; the pixel grid's colour and the zoom it shows from (View › **Show Pixel Grid** turns it on or off) |
| Colour | How many colours the colour history keeps |
| Clipping | What a layer that inherits alpha shows through: **Whole group under** (everything under it in its group, the original's way) or **Layer under** (only the layer right under it, as most painting programs and PSD files: the clipped layers over a layer drawn together on it, with that layer's opacity and blending) |
| Quick keys | The long press time, how fast the drag-to-change keys change a value and how far the pointer moves before they start; the pies' size, icon size, middle size, fade-in, opacity, highlight and colour; **Highlight animation** (how long a value's highlight takes to grow in or fade out), **FPS limit** (the most times a second pies, trackers and dials are drawn again; 0: no limit), **Pie text size** and **Own highlight** (off: the theme's highlight) |
## Comics and storyboards

Pages and panels are [sheets](#sheets) with real ratios, laid out by [auto layout](#auto-layout); speech balloons and text tell the story; [Export…](#export) makes the pages.

| Section | What is in it |
| --- | --- |
| [A page of panels](#a-page-of-panels) | Sheets, ratios and auto layout for pages and storyboards |
| [Comic pages](#comic-pages) | The Panel tool: a page cut into panels, its gutters and corners as handles |
| [Speech balloons](#speech-balloons) | Bodies, tails, words and connectors |
| [Text](#text) | Rich text, fonts, text on a path and in a shape |

### A page of panels

Lay out a comic page in panels and letter it with every kind of balloon.

![A comic page made with the Panel tool, a wide panel over four, in plain tints, lettered with a caption box across the top, a speech balloon, a thought cloud, a burst shouting Shout! and a soft balloon, each tail pointing into its panel](docs/screenshots/comic.webp)

| Step | How |
| --- | --- |
| A page | Draw a sheet (`C`) and give it a ratio: `A4 portrait`, `16:9`, a size in px or a saved custom ratio |
| Panels | Each panel a sheet: draw them, or select pictures and choose *Sheet for each* (a picture's sheet is exactly its size) |
| Laying them out | Select the panels and press `Shift+A`: a page that holds them in a grid, with a gap and padding (the **Storyboard Frames** guide of the Pattern panel is there too, as a guide to draw over) |
| Words | Speech balloons and captions over the panels; each panel cuts what goes past its edge |
| Out | Export the page, or every panel on its own, to PNG, JPEG, WebP, SVG or a multi-page PDF |

### Comic pages

Lay a page out in panels with the Panel tool, cut a panel at any angle as you would with a knife, and adjust each gutter by hand.

![A comic page in the Manga layout made with the Panel tool, its middle row cut again by a slanted gutter, each panel in a plain tint, the page selected with the handles of its gutters](docs/screenshots/comic-panels.webp)

| | |
| --- | --- |
| A page | The **Panel** tool (`J`, beside the speech balloon): drag on the canvas, in the layout chosen in its options (one panel, or the guides' layouts), inside a margin |
| Cutting | Drag across the page: every panel the line crosses is cut, at any angle (`Shift`: straight or at 45°); the line and the gutter it leaves show until you let go. The Panel tool's cursor says what a drag does: the cut icon on a page, the move cursor on a gutter, the page icon off a page |
| Gutters | Each gutter has a handle in its middle (drag to move it, even past a panel's corner: the panels on each side are cut again along it; double-click to merge the two panels) and one at each end (drag to turn it, `Shift` by 15°); the one under the pointer shows a grip on each side to change its width |
| Corners | A selected panel has a handle at each corner; panels stay convex |
| Width and margin | The **Comic page** options: the gutter of the whole page, or of the gutter you clicked; the margin of the next page and of the selected one (its outer panel edges move, the gutters stay). Panels have black borders unless the tool's outline sets another |
| Styles | **Save** keeps the page's ratio, panels, gutter and border as a style, for the next page or a selected one |
| Panels | Each panel is a sheet: what you draw or place in it is cut at its edges |

### Speech balloons

Press `Q`, drag to draw a balloon, and double-click it to type its words. A balloon starts as a white oval with a black outline; the colours and body you set are the tool's for the next one, apart from the Shape tool's.

Pick the balloon that fits the line: speech, thought, a shout, a caption box or a soft voice.

![Five lettered balloons side by side, each tail pointing another way: a speech balloon, a thought cloud with bubbles, a burst shouting Shout!, a yellow caption box with no tail and a soft balloon with a curved tail](docs/screenshots/balloon-kinds.webp)

Point a balloon's tail where you want it: drag its tip, and set its kind and widths.

![A speech balloon saying The tail points where you drag it, selected with the handles of its tail, its Tail chip's options open: tail kind, base and middle width, round tip and base](docs/screenshots/balloons.webp)

| Part | What you can do |
| --- | --- |
| **Handles** | Set the tail tip, base, width, middle width and bend, the rounding or bump depth, the body's size, and its place while the tail tip stays; they snap when Snap is on |
| **Tails** | Double-click the outline to add one; let a tip go inside the body to remove it |
| **Options** | Chips of the Properties bar by the selection: **Balloon** (twelve bodies, presets, hand-drawn, a double line, *Save as style*, *Convert to path*), **Tail** (its kind, widths, rounded tip, base, *Add tail* and *Remove tail*; *Which tail* when there are several), **Text in shape** (alignment across and down, padding for each side, what happens to text that does not fit, **Fit text to shape**) and **Connector** (its kind, width and bend, when one is selected) |
| **Styles** | *Save as style* keeps size, ratio, tails, paint and the look of the text; its text goes only into a balloon that has none |
| **Connectors** | Select two or more balloons and *Connect balloons* joins them, left to right. A connector is a neck, pinch, line or dots, and follows its balloons; its handles set the width, the bend and where each end stands on its balloon |
| **Paint** | The normal fill and outline, including dashes |

| Behaviour | |
| --- | --- |
| The next balloon | Takes the look of the last one changed |
| What belongs to it | A balloon's text, connectors and their cover pieces are in its group and sheet, in front of it, and its row in Layers stands for them. Connect balloons joins balloons on the same sheet |
| Deleting | A balloon removes its connectors and leaves its text as a text of its own; deleting it with its text removes both |
| Copying | Copy, cut and duplicate take a balloon's text with it, and a connector only when both its balloons go too |
| *Convert to path* | Gives up the balloon's numbers for node editing |

### Text

Press `T`, click and type. Text is stored as Markdown, and you can zoom into a letter as far as you like: the font's real outlines are drawn.

Set type in fonts of your own: a title and a subtitle.

![A plain card with a subtitle in Cormorant Garamond italic and the title A TITLE being set in Bangers above it, its format bar over it](docs/screenshots/text.webp)

| Making text | |
| --- | --- |
| Click or drag | A click makes a text as wide as its words; a drag makes a box of that width |
| Editing | Double-click to edit; `Esc` or `Ctrl/⌘+Enter` finishes. In a balloon or a shape, words of nearly its own colour (white on white) get a shade behind them while you type |
| Spaces, tabs, blank lines | Kept as typed, but for those at the end of a line or of the text; a tab goes to the next stop, one every 4 spaces. Copied as Markdown they are `&nbsp;` (a blank line too) and `&#9;`, which Markdown programs show as spaces |
| Resizing | The left and right handles change only the width of the box, and the text wraps again at the same size; the other handles scale the text |

| Feature | What it does |
| --- | --- |
| **Formatting** | Bold, italic, underline, strikethrough, links, colour and size of any range (bigger, smaller, back to the text's own size, or typed or dragged in px: the words change as you drag), headings 1 to 6, bulleted, numbered, task (lines to tick: a press on a box ticks it) and nested lists, and **No list** for plain lines again (`Tab` nests a list item). A list's number, dot or box takes the colour of its line's first word. While words are selected, the Properties chips' colour, size and font act on them alone, and show theirs. The format bar stands just above the text being typed, as the Properties chips stand by the selection, and keeps its tools in groups with a line between them: style, the selected text (link, colour, the size menu, the size of the selected words in px, and the font), paragraph (the paragraph and list menus) and finish. Its menus stay open after a choice, ticking the one made, until `Esc` or a click outside, and never cover the text. **Copy Markdown** is one click away |
| **Keys on selected texts** | With texts selected (not typed in), `Ctrl+B`, `Ctrl+I` and `Ctrl+U` make every word of every selected text bold, italic or underlined, or take it off when all have it; one undo step |
| **Appearance** | Colour or gradient, outline, size, line height, letter spacing, alignment, auto or fixed width, paragraph spacing, indent (less than 0: a hanging indent, the lines after the first further in), case, line limit, a set height, kerning, OpenType features (in **Font options**: a Position choice, normal, superscript or subscript, then the font's features in order, letters, numbers, stylistic sets and character variants, each with its tag) and the axes of variable fonts |
| **Fonts** | Import `.ttf`, `.otf`, `.woff` or `.woff2` into the library, including variable fonts. One text may use several fonts. The font list (the Text tool's, and the format bar's for selected words) shows each font in your own words (the text's, or the selected ones, cut to 12 letters; with no text, the font's name) in its own letters, then its name as the font names itself, its file name on hover, and has a search field (by name or file); a click tries a font with the list still open, `Enter` takes one and closes it. A font added to the library shows in the list at once. Right-to-left and mixed-direction text are supported |
| **Its box** | A text is selected, snapped, aligned and laid out by its lines (with its card, when it has one), as a design tool's text box: no margin round them. Italics, bold and an outline may draw a little past it |
| **Font options** | Two tabs. **Basics**: Decoration (a line under or through all the words), Letter case, List style (all the lines bulleted, numbered or plain, headings kept), Paragraph space, First line in (less than 0: a hanging indent), Most lines and **Trim space** (the box hugs the letters: from the capitals' top to the last baseline and from the first letter's ink, so it lines up and snaps by the letters; descenders and accents reach past it). **Details**: the font's name, Position, kerning, the font's OpenType features with their tags, and a variable font's axes. The tab last used opens next |
| **Paragraph and box** | At the start of the text's bar: a set height and where the words sit in it (only with a set height: greyed out otherwise), and the card settings (a text can sit on a coloured card, one of six or a colour of your own from the colour picker; **Make note files** turns such texts into notes) |
| **Text on a path** | *Path tools > Text on path*: the text follows the path when it moves or changes, in the same undo step, and is plain text again when the path is deleted. A path put into a boolean group is followed as the group looks: its result. Two handles on the selected text: a diamond on the path slides it along (*Start at*), two arrows above the letters set how far off the path it sits. *Paragraph and box* sets the same, with the alignment along it and the side |
| **Text in a shape** | Select a text and a closed shape (a boolean shape or a group works too: the text goes in its biggest piece), then *Path tools > Text in shape*. The shape sets where the words go (see below) |
| **Text to path** | `Ctrl/⌘+E` turns letters into editable outlines |
| **Off its path or shape** | *Free the text* sets them straight again |

Set a title along an arch over a picture, and slide it into place with its handles.

![VALUE STUDY in Bangers set along an arch over Value study, its diamond handle on the arch named Start at, two arrows above the letters](docs/screenshots/text-on-path.webp)

**Text in a shape**, in detail:

| | |
| --- | --- |
| Following | The words follow the shape in the same undo step, and a text moved on its own goes back into it |
| Handles | Its corner handles change its letter size, and each side handle changes the padding on its side |
| Fitting | A long first word moves down to where it fits whole. Words that do not fit go on below it (a note says when some do not). Holes in a shape are avoided |
| While typing | The words sit in a box in the middle of the shape, on its colour, and take the shape's flow when you finish |
| Options | **Text in shape** in the Properties bar (or its chip by the selection): alignment across and down (with Justify), padding for each side, overflow and **Fit text to shape** |
| Deleting the shape | Or the speech balloon: leaves plain text |

---

## The Library

Every file you import, kept once, with folders, tags and search: your collection of references, art files, documents, models, fonts and notes. Switch between **Canvas** and **Library** at the top left. The canvas keeps its view, selection and undo history while you are away; the pictures it had ready are let go meanwhile (drawn again when you are back), so the two do not add up in memory. In the desktop app, the pictures the Library had ready are let go too, half a minute after you leave it, once the app rests; so are those of a canvas when you open another.

Keep every reference once, in folders, and see a study's details beside the grid.

![The Library in the light theme: a folder for each year from 2021 to 2026 in the sidebar, the gallery of studies, Take me back to November, NFT selected with its details beside the grid](docs/screenshots/library.webp)

| Section | What is in it |
| --- | --- |
| [The gallery](#the-gallery) | Grid or list, sorting, the status bar |
| [Search](#search) | Words, keywords, operators, saved searches, filters |
| [Folders and tags](#folders-and-tags) | The sidebar's trees, Organize, quick filters |
| [The viewer](#the-viewer) | Filmstrip, zoom, slideshow, players |
| [PDFs and 3D models](#pdfs-and-3d-models) | A reader for PDFs, a lit view of 3D models and their line art |
| [ZIPs and comic books](#zips-and-comic-books) | Look inside a ZIP, read a comic book (CBZ) page by page |
| [Art files](#art-files) | Pictures from `.kra`, `.psd`, `.procreate` and others |
| [Fonts](#fonts) | Samples of the library's fonts |
| [Similar pictures](#similar-pictures) | Duplicates and near-duplicates |
| [Selecting and details](#selecting-and-details) | Several items at once, properties, thumbnails, renaming |
| [Taking files out](#taking-files-out) | The clipboard, real files, other apps, exports |
| [Deleting and Trash](#deleting-and-trash) | Safe deletion, Trash, missing files |
| [The library folder](#the-library-folder) | The browser version's files on your disk |

### The gallery

Every file with its size, type and usage (*4 uses · 3 canvases*). A click selects an item and the details panel shows it.

Read a collection as a list, with each file's size, pixels and tags.

![The Library as a list: name, pixels, type, size and tags of each study, Random sketch selected](docs/screenshots/library-list.webp)

| Feature | What it does |
| --- | --- |
| **Grid or list** | The buttons at the right end of the status bar. In the list, drag a column header's edge to resize it (double-click for its usual width). **List columns** adds any **property** as a column by its name (`status`, `created`); a click on its head sorts by it, as the Sort menu's *Properties* do: dates by date, numbers by number, and items without it last either way. Columns, widths and the thumbnail size are kept |
| **Thumbnail size** | A slider in the same place in both, each with its own size; `Ctrl` + the wheel over the items, `Ctrl+=` and `Ctrl+-` step it too |
| **Sort** | Newest, Name A–Z, Largest, Most used, Most pixels, Type, Tags, Folder, Favourites, Widest, Tallest, Most canvases or a property; the button beside it turns the order the other way (Oldest, Smallest, Narrowest, Shortest…), its name always saying which |
| **Thumbnails** | Made in the background after an import, so the grid fills in on its own; the cards in view come first, several at once (as many as the computer has cores, up to six). Then come about 500 around the view, and the rest slowly, never while you scroll. A file that cannot be read yet (still arriving in a synced folder) is tried again a few times while its card is on screen |
| **Sections** | The sidebar's sections (Folders, File types, Tags, Canvas tags, Saved searches) and the details panel's (a note's or file's information, Tags and Folder, Properties, Linked from and Links, Where it is used) can be reordered by dragging their heads (the list scrolls when you drag near its top or bottom, or past it) |
| **Dragging items** | Shows up to five of them stacked, with their count. Drop them on a folder, a tag or Favourites in the sidebar to file them, or on the strip across the top to place them on the open canvas (the library stays open) |
| **Back to top** | A button over the bottom of the grid, in the middle (beside the chip of what is filtered when there is one), once you have scrolled down |
| **Status bar** | How many items are listed (*3 of 5 items*), how many are selected and their size, and the size of the whole library. At its right end: the list's columns, grid or list, the thumbnail size, and **Reload the library**, which reads the library again and draws every card anew when something looks out of date |

### Search

The search box over the gallery finds items by name, words, tags and what the files are.

Find the tall sketches with one search.

![The search #sketch orientation:portrait finding the tall sketches, with the chip of what is filtered](docs/screenshots/search.webp)

Look up the search words while typing.

![The search help card: each operator and keyword with an example](docs/screenshots/search-help.webp)

| Write | Finds |
| --- | --- |
| Words | Names, descriptions, properties and the words in notes and PDFs (the desktop app's paged list of a very large library, 20,000 items or more, does not search note words yet) |
| `AND`, `OR`, `XOR`, `NOT`, `-`, parentheses, `"phrases"` | Combinations (operators in capitals) |
| `#tag`, `.png` | A tag, a file type |
| `width>1000`, `height<`, `pixels>2mp`, `size<5mb` | By pixels and size |
| `ratio:16x9`, `orientation:portrait`, `colour:blue` | By shape and colour |
| `kind:` | picture, video, audio, gif, font, file; and by what a file is: note, vector, document, archive, 3d, preset, icon, art |
| `is:` | favourite, used, unused, missing, filed, unfiled, tagged, untagged, thumbed (has a custom thumbnail), unthumbed, copy (its file is also elsewhere in the library, under any name), samename (another item has its name, whatever its content) |
| `uses>2`, `canvases>1` | By how often it is used |
| `date:2026-10` | A month; also a day or a year, `today`, `yesterday`, `week`, `month`, `year`, and `date>` / `date<` for after and before |
| `on:name` | Placed on a canvas or board of that name |
| `folder:`, `description:` | In a folder, by its description |
| `property:source`, `property:source=web`, `property:created>2025-01`, `property:rating>=4`, `property:status>m` | By a property and what it says: dates, numbers, or the alphabet; any item of a list counts; `note:` and `field:` mean the same |
| `duration>30s` | By length (`2m`, `1:30`) |

They combine: `kind:video duration>1m -is:used`. The box's help card lists them, each with an example.

| Feature | What it does |
| --- | --- |
| **Saved searches** | The save button in the box keeps the search typed and, in the Library, the look of the library at that moment (grid or list, columns, sort): listed under **Saved searches** in the sidebar, one click brings back the search and its look, so a saved search works as a view (`kind:note property:status=draft`, sorted by `created`). See [Saved searches](#saved-searches) for the rest |
| **Filters** | Show (all, in use, unused), Sort by and its direction, and the sidebar's list are kept over a restart |
| **What is filtered** | While a search, a section of the sidebar or *In use* / *Unused* hides items, a chip over the bottom of the grid says so (*Showing 12 of 340 items: Unused · Refs*) with **Show all items** |
| **Reset all filters** | The funnel-with-a-cross button beside the sort: it shows while a filter is on or a search is typed, and clears them all (the search too), as **Show all items** does |
| **While typing** | Results are redrawn when typing pauses for a quarter of a second |

### Folders and tags

An item is in one folder and can have many tags. Both show as trees in the sidebar.

Pin the folder you work from most, nest tags by subject and keep the searches you repeat.

![The Library's sidebar: 2022 pinned first among the folders, tags nested as study/color, study/texture and study/value, and two saved searches](docs/screenshots/sidebar.webp)

| Sidebar list | What it holds |
| --- | --- |
| **Folders** | An item lives in one folder; folders nest. They start folded, so a library of many folders opens quickly: a click on a folder that has subfolders opens it, and a click on it while it is the one shown closes it (coming back to an open folder keeps it open) (a small branch mark before its count says it has some), or Expand all / Collapse all on the Folders header; what you open is remembered on this device, and the folders that lead to the one in view always open |
| **Several folders** | **Ctrl+click** a folder to show it too (or take it out again), **Shift+click** to show every folder between the last one clicked and this one, as the list shows them; **Ctrl+Shift+click** adds that run. Each comes with its subfolders; the filter chip names them, and a file imported or a note made then goes into the first |
| **Tags** | Several per item. A tag with a `/` (`reference/anatomy`) is a branch of a tree, with arrows that fold it and a parent that finds and counts what is nested under it, each item once; or all in a row with their whole names, by the button on the Tags header. Renamed in one dialog, from a tag's ⋯ menu in the sidebar or the Tags panel, or a double-click on it in the details |
| **Favourites**, **File types**, **Canvas tags** | The starred items; each kind of file; the tags of the canvases' objects |
| **Unfiled**, **Missing** | Items in no folder; the items whose file is gone (as `is:missing`), shown while there are some. A missing item is listed only there and by a search for it, never in its folder, a tag or All items (whose count still includes it: *5 of 6 items*) |
| **Similar pictures** | Duplicates and near-duplicates found by their pixels (see [Similar pictures](#similar-pictures)) |
| **Saved searches** | With how many each finds |
| **Trash** | Desktop app (see [Deleting and Trash](#deleting-and-trash)) |
| **Hidden** | Kept out of every list, and listed only in hidden mode (see [Privacy and hidden items](#privacy-and-hidden-items)) |

| Feature | How |
| --- | --- |
| **Rows** | Every list has the same rows: a count chip, a ⋯ that shows under the pointer (always on touch screens). A right click on a folder or tag opens its menu |
| **Search a list** | Folders, Tags and Canvas tags each have a search box for their own list: it finds a folder by name or path, opens what leads to it, and `Esc` empties it. It only narrows that list: the items shown change when you choose a row |
| **Show more** | A long list shows its first rows and **Show N more**, remembered on this device |
| **Sort a list** | The sort button in its head (or `Alt+↑` / `Alt+↓` on a section's name) changes the order at each click, remembered on this device: folders A to Z, Z to A, newest first and oldest first; tags A to Z and Z to A; file types the most first, A to Z, Z to A. Newest and oldest follow the order the library holds its folders in, as folders have no date of their own: one found on the disk counts from when it was found, and one hidden and shown again can count as newer |
| **Pin a folder** | The pin button on a folder's row (it shows when the pointer is on the row, not on small or touch screens; a pinned folder always shows its filled pin), or **Pin to top** in its ⋯ menu or on a right click, puts it first in the Folders list, a subfolder too, with an arrow on its folder icon; **Unpin** puts it back. Pins are kept in the workspace (pins made before on a device move there), and a search shows every folder in its usual place |
| **Conceal a folder** | **Conceal folder** in a folder's ⋯ menu: a view filter. Its items, and its subfolders', are listed only when that folder (or one in it) is opened: not in All items, a search, a file type, a tag, another folder, Similar pictures, the pickers of the Library and of notes, or a note's link and tag suggestions. Nothing of the folder or its items changes, and they stay on the canvases they are placed on, in exports and on the disk. The folder shows a fog mark; **Reveal folder** lists its items everywhere again. Kept in the workspace, for every device; Settings > Privacy counts them and lists them |
| **Quick filters** | A file type or a tag in the sidebar lists only those items; `Ctrl`+click (`⌘` on a Mac) adds another type or tag to the filter, or takes it out: any of the types chosen and any of the tags chosen |
| **File by dragging** | Drop items onto a folder to move them into it, onto *Unfiled* to take them out of their folders, onto a tag to tag them, onto *Favourites* to mark them; a selected item carries the whole selection |
| **Tidy a folder's names** | **Tidy names…** in its ⋯ menu: the [Rename](#rename) dialog for its items and its subfolders', on *Tidy names*, with a preview to untick |
| **Move a folder** | **Move to…** in its ⋯ menu, or a drag onto another folder (see [Move a folder](#move-a-folder)): a new folder can be typed there, and the folder itself and those inside it are not offered. A shown folder cannot go into a hidden one, and a folder that was hidden by the one it leaves stays hidden |
| **Progress** | A rename or a move shows a notice with a bar until it is done; in the desktop app, until the files are in their new places |

#### Organize

**Organize…** (`O`, the right-click menu, or the details panel) moves what is selected to a folder and sets its tags from one dialog, with a search, as a tree or in a row. **Unfiled**, first in the Folder tab, takes them out of every folder (in the desktop app their files go back to the folder of their kind). Nothing changes until Apply.

File a reference and tag it in one dialog.

![The Organize dialog for Yellow fruit, color study: the folders as a tree with 2024 chosen, and the Tags tab](docs/screenshots/organize.webp)

#### Move a folder

**Move to…** in a folder's ⋯ menu puts it, with its subfolders and items, inside another folder or at the **Top level**, in the Organize dialog. Dragging the folder onto another, or onto the Folders heading, does the same.

Gather the oldest years under an Archive folder as the collection grows.

![Move folder 2021: the folder list with Top level first, Archive chosen, and 2021 itself not offered](docs/screenshots/folder-move.webp)

### The viewer

Double-click a card to see it large, with a filmstrip, zoom, pan, a slideshow and the details panel.

Check a study's values: see it in greyscale in the viewer.

![Take me back to November, NFT in the viewer, shown in greyscale, the strip of the other studies below](docs/screenshots/viewer-grey.webp)

| Feature | How |
| --- | --- |
| **Moving** | The arrows go to the previous and next file; a click on the left or right edge does too (Settings > Media and playback) |
| **Controls** | The button beside the details button (or `F`) hides and shows them; with them hidden, the picture gets their room, and they come back while the pointer is about as near their edge as they are tall (a note's header then waits at the bottom, as its own toolbar is at the top) |
| **Back to the library** | **Library**, at the left of its header, or `Esc` goes back to the grid; the viewer and its details panel fill the page edge to edge |
| **Deleting** | Deleting the open file keeps the viewer open, on the file before it in the list (the first one deleted: the next); it closes when none is left |
| **Background** | A button switches the background behind the picture: chequered, grey, black, white and the theme's own colour |
| **Greyscale** | Another button shows the picture in greyscale for now (it goes with the next item or on closing, and the file stays as it is) |
| **Where it is used** | The details show where an item is used (*Used on 3 canvases (4 times)*, then each canvas with its own count; past five canvases, **Show all** lists the rest), and the locate button beside one takes you to it on the canvas at any depth |
| **Video and GIFs** | Play with the canvas's player, floating over the bottom of the picture. While the pointer rests, playing or paused, the player fades away (after *Hide the player* in Settings > Library, 1.5 s by default), also with the pointer resting on it; only a move of the mouse, a click or a touch brings it back, never a key. While the focus is in the player (click any part of it, its empty space too; also once it has faded), `Left` and `Right` step the file and `Space` plays or pauses it. A GIF whose frames were never counted (imported long ago, or taken from a workspace folder) gets the player too |
| **Slideshow** | Plays the shown items, or the selected ones, one after another (*Slideshow time* in Settings) |
| **Phones** | A double tap opens it |

### PDFs and 3D models

A PDF or a 3D model shows as its picture in the library and opens in a view of its own: in the viewer, and in the [panel on a canvas](#notes-on-a-canvas) with a double-click on its card.

Read a study handout beside your pictures, without another app.

![A PDF handout, Notes on light and value, open in the Library's PDF view: its first page, the page box, and its thumbnails](docs/screenshots/pdf-view.webp)

Turn a simple 3D object under a light, as the start of a still-life lighting study.

![A turned vase in the 3D view, lit from one side, its camera and surface settings beside it under the View tab](docs/screenshots/model-view.webp)

Look at a scene made in Blender without opening Blender, here a still life set up for a lighting study.

![A Blender file of a still life, a bottle, a block and a ball on a low base, open in the 3D view in plain grey, lit from one side](docs/screenshots/model-blend.webp)

| | PDF | 3D model (GLB, glTF, STL, OBJ, PLY, Blender `.blend`) |
| --- | --- | --- |
| In the library and details | Its first page | Its first view |
| Moving around | Page buttons, a page number, Page Up and Down, Home, End; zoom with its buttons, Ctrl+wheel or Ctrl and + or - | Drag to turn, Shift or right drag to slide, wheel to zoom, double-click for the first view; on a touch screen, two fingers pinch to zoom and move together to slide |
| Remembered | The page it was left at, kept as the view closes | The view it was left at, with its lights, kept as the view closes |
| Opened from a card | At the page that card shows | At the view that card shows |
| Bookmarks | Pages, and the contents the PDF carries; **Bookmark current page** in the details | Views; **Bookmark current view** in the details |
| On a card on a canvas | Its page's shape; **Show this page on the card** | **Show this view on the card** |
| Placed from the view (**Place**) | The page in sight | The view in sight |
| Several cards at once | **Place pages**: a card for each page typed, such as `1-4, 9` | **Place a turnaround**: eight cards, from all around |
| Finding | Ctrl+F in it; the library's search finds its words too | |
| Blender files | | Read without Blender, compressed or not: the mesh objects where the scene places them, as last edited (see [Limitations](#limitations)) |
| As a picture file | **Extract this page**: the page in sight as a picture in the library, at 150, 300 or 600 dots an inch, named and tagged as an [extracted frame](#video-audio-and-gifs) is (`book-p03.png`) and filed in the PDF's own folder (Settings > Saving to the library: *Extracted pages folder*); from a card on a canvas it is placed beside the card | The view's lines: **Save the lines as SVG** |

Copy a diagram out of a handout to draw over it, as a picture of its own.

![A PDF handout's card on a canvas and, beside it, its second page extracted as a picture](docs/screenshots/pdf-extract.webp)

Bookmarks are in the view's bar and in the details, each with a ⋯ to rename or delete it. In the panel on a canvas, Ctrl+S shows the page or view on that card. What a card shows belongs to that card, so copies can show different pages or views; it is one step of undo, and nothing new is stored.

#### The 3D view's settings

The settings are in three tabs: **View** (camera, surface, background, pose), **Lines** and **Light**. In a narrow view, such as a phone or a small panel on a canvas, they are a sheet under the model, and the bar keeps turning, lighting and line styles, with the rest in its ⋯ menu.

| Setting | What it does |
| --- | --- |
| **Camera** | Around, height, zoom, lens and focal length |
| **Surface** | Its own, clay, tones, one colour, wireframe; which way is up; shadows |
| **Mirror** | Flips the picture, to check a drawing against it |
| **Pose** | The animation and moment, when the file has animations |
| **Background** | A colour or none, so a card can be see-through |
| **Lights** | Three lights (sun, point, spot or off, each with a colour, strength and direction), with light all around. They stand still round the model while the camera turns, as lamps in a room. **Lighting** in the bar sets a classic setup: Rembrandt, loop, butterfly, split, rim, three-point, even |
| **Tones** | Shows the light in 2 to 5 flat steps of value, to read shadow shapes |
| **Reset** | Double-click a setting's name for that one, the button on a group for the group, or the one in the bar for all, as in the Pattern panel |

#### Line art of a 3D model

Draw a model as a technical illustration or a print: its outline, creases and the edges behind, with hatching or dots where the light does not fall.

![The vase drawn as an etching in the 3D view: an ink outline, cross-hatched shadows on its dark side, on cream paper, with the Lines tab beside it](docs/screenshots/model-lines.webp)

| Setting | What it does |
| --- | --- |
| **Show** | Off, over the model, on a flat fill of one colour, or the lines alone |
| **Find by** | *Model edges*: the lines of its own faces, exact, at any size. *The picture*: lines where the view changes in depth or turn, for scans and very dense models (with its outline, inner detail and reach) |
| **Outline** | Where the surface turns away: the outer shape and its overlaps, with its width and colour |
| **Creases** | Where two faces meet at a sharper turn than the crease angle, with their own width and colour |
| **Hidden edges** | The edges behind, dashed, with their colour, opacity and dash, as a technical drawing shows them |
| **Shading** | The light's shadows as hatching, cross-hatching, halftone dots or stippling, with their colour, spacing, strength, width and angle. They follow the lights of the Light tab |
| **Hand-drawn** | A wobble, as by hand; far lines fading; near lines thicker |

Give a model the look of a blueprint or a comic in one choice, and keep your own looks for other models.

![The Line styles menu of the 3D view open over the vase: Blueprint, Ink, Architectural, Etching, Patent, Comic dots, Pencil and Toon, then Save line style](docs/screenshots/model-line-styles.webp)

| Line styles (in the bar) | |
| --- | --- |
| Built in | Blueprint, Ink, Architectural, Etching, Patent, Comic dots, Pencil, Toon: each sets all the lines, their fill and the background (Toon also the surface) |
| Your own | *Save line style* keeps them in the [Styles](#styles) panel as a 3D line style, offered in this menu for any model; clicking its card in the panel gives it to the 3D view in front |

| Using the lines | |
| --- | --- |
| **Place the lines** | Puts this view's line art on the canvas as paths to edit, which copy and export like any shape: from the model's edges, the outline, creases, hidden edges, tones and the fill, each kind in its own paths; from the picture, its lines followed along their middles, as one line width (a dense scan gives many short lines: raise *Min. placed*, the shortest line placed, or lower *Inner detail*) |
| **Save the lines as SVG** | Saves this view's line art as an SVG file with each kind in its own group, on the background; over the model, the picture of the model is under the lines |

Check a figure's pose on a phone: the model above, its settings below.

![The 3D view on a phone: the vase in ink lines above, the Lines tab as a sheet under it, and the bar's other buttons folded into its ⋯ button](docs/screenshots/model-narrow.webp)

### ZIPs and comic books

A ZIP or a comic book (`.cbz`) opens in a view of its own, in the viewer and in the panel on a canvas, without unzipping it first: look through a downloaded reference pack, take only the pictures you want, or read a comic page by page.

Look through a pack of studies someone sent you, and take only the ones you want into the library.

![A ZIP of studies of 2022 open in the Library's ZIP view: its files listed, two of the studies selected, and Import in the bar](docs/screenshots/zip-view.webp)

| | |
| --- | --- |
| **Files** | Its folders and files as a list (open a folder, go back by the path above it); a picture, a video, a sound or a text opens inside the view |
| **Pages** | Its pictures one at a time, in natural order (page 2 before page 10), as a comic is read; a `.cbz` opens here, at its cover |
| Moving around | Page buttons, a click on the page, the page number; zoom with its buttons |
| **Import** | Into the library: the page in sight, the files selected (Ctrl and Shift pick several) or the folder; **Import and open** for one file. They are filed in the ZIP's own folder, or in the extracted frames' folder (Settings > Saving to the library: *Extracted pages folder*) |
| Bookmarks | Pages, as in a PDF: **Bookmark current page** in the details, renamed or deleted from their ⋯ |
| On a card on a canvas | Its cover; **Show this page on the card** |
| A password | Asked once when a file inside needs it, kept in this view only, never stored |

### Art files

`.kra`, `.ora`, `.psd`, `.psb`, `.procreate`, `.sketch`, `.fig`, `.figcraft` and `.clip` show the picture they keep: on their library card and details, in the viewer and on a canvas. The file is only read; its layers stay its program's.

Keep paintings in progress from other apps beside their references: their picture shows without opening them.

![A Krita file and an OpenRaster file in the Library, each showing the picture it keeps, the Krita file made from Sketch selected](docs/screenshots/art-files.webp)

| | |
| --- | --- |
| Backup copies | `a.kra~`, `a-autosave.kra` show their picture too, and say they are automatic backups: on the card and in the details |
| What it shows | A preview as the file was last saved |
| Photoshop | A file without a stored thumbnail shows its merged picture when that is 8-bit RGB or grey; the viewer shows that merged picture too, reduced to 64 megapixels when it is bigger |
| Size | An art file of any size is only read in parts, also one past the import limit that lies in the desktop app's `library/`. A picture stored inside a ZIP-based file (`.kra`, `.ora`, `.procreate`, `.sketch`, `.fig`, `.figcraft`) is used up to 256 MiB unpacked; past that its next, smaller picture is used, or its tile if it has none |
| On a canvas | A newly imported art file has its picture's shape; one imported earlier keeps a 4:3 card, its picture cropped to fit |
| Sharp on a canvas | A Photoshop file's card shows the small picture it keeps (about 160 px), enlarged. *Settings › Performance › Art file pictures › Full size* shows its whole merged picture instead: sharp at any zoom, slower for a large file. Krita and OpenRaster files show their full-size picture either way |
| Other art files | `.xcf`, `.ai`, `.sai`, `.afphoto`, `.afdesign` keep their tile |

Show a Photoshop file sharp on the canvas: its whole merged picture instead of the small one it keeps.

![The Art file pictures row of Settings, Performance: Quick or Full size](docs/screenshots/art-pictures.webp)

### Fonts

The library's fonts (`.ttf`, `.otf`, `.woff`, `.woff2`) are the fonts of the canvas's text and of notes.

Keep the fonts of a project with its pictures and see each one set.

![The Bangers font selected in the Library: its card in its own letters and a sample in the details](docs/screenshots/font.webp)

| Where | What shows |
| --- | --- |
| A card | "Aa" in its letters (on the canvas too) |
| The details | A sample sentence |
| The viewer | Four sizes with the alphabet and digits, on the same background as a see-through picture (by the same button); another button changes the sample sentence, and a box under the samples takes your own words. All three are kept, and its preview in the details and its card on a canvas show the same |

### Similar pictures

**Similar pictures** in the sidebar groups duplicates and near-duplicates found by their pixels: a scan and its crop, a picture saved twice at two sizes.

Find a second export of the same study hiding in the collection.

![Similar pictures: Value study beside a smaller, warmer second export of it](docs/screenshots/similar.webp)

### Selecting and details

Click to select, `Ctrl`+click to add, `Shift`+click for a range. The details panel (`I`) acts on what is selected.

Tag or file several drawings at once.

![Three value studies selected, the details panel listing their tags with how many have each, their folder, and what can be done to all three](docs/screenshots/bulk.webp)

| Selecting | |
| --- | --- |
| A click | Selects an item; the details panel opens and closes with its button (or `I`). A click never moves the grid under the pointer |
| Laid out again | When the grid is laid out again (the panel toggled, the window or thumbnails resized), the selected item stays where it is on the screen |
| `Ctrl+A`, `Ctrl`+click, `Shift`+click | All shown (a plain click then selects one alone), add or remove, a range. A selected item shows a coloured border (no checkboxes) |
| **Select several** | A card's menu (right click, or a long touch on a phone or tablet): from then on each tap or click adds an item or takes it away, until nothing is selected or `Esc`. The way to pick several without a keyboard |
| Hidden by a filter | Selected items hidden by a search or filter are counted in the panel, with a button to keep only the shown ones |
| File details | The file's line in the details panel (its kind, pixels and size, with the info icon at its right end) opens its metadata below, in the same card, and stays open or closed as you left it. A double-click on the name at the top renames the item |

| Several at once | |
| --- | --- |
| Tags | The details panel lists every tag any of them has, with how many have it (*2/4*). **×** takes a tag off all of them; **+** puts it on the rest. The tag field suggests the library's tags and takes several at once, separated by commas |
| Folders | The panel says which folder they are in (for a mixed selection, each with how many). **Organize…** moves them to a folder, makes a new one, and sets tags |
| Speed | Changes to hundreds of items are one write, so they take a moment, not minutes |

#### Properties

Every kind of file has properties, in the details panel of one item. A markdown note's are its YAML (see [Properties](#properties-1) under Notes); every other file's stay in the library, and the file itself never changes.

Catalogue a study with what its file name says: artist, date and title.

![Yellow fruit, color study selected, its details listing the properties artist @emarpiee, date 2024-07-03 and title Yellow fruit, color study](docs/screenshots/properties.webp)

| Part | What it does |
| --- | --- |
| **Description** | A plain-text box (not Markdown) |
| **Add a property** | A row with a name you choose and its value: `link` and an address, `author`, `source`, `licence`… Names already used in the library are suggested, and so are the values others of that name have (the most used first, each item of a list on its own) |
| Saving | Each is saved when you leave it or press `Enter`. **×** removes a property; the grip at its start moves it (drag it, or press `↑` / `↓` on it). `Ctrl+Z` undoes |
| Finding | The library search (All) finds words in descriptions and in properties; see [Search](#search) for the rest |
| Travelling | Descriptions and properties travel in backups and in the library index. Importing keeps an item's own description (the backup's fills an empty one) and adds the properties it does not have yet |

#### Custom thumbnail

The picture button beside ★ and Hide in the details panel (**Thumbnail…** for several selected): what the Library shows for an item instead of its own picture, also for a file with no preview (a font, a 3D file, a document), and what its card shows on a canvas.

Choose the picture a card shows: a detail that tells two studies apart.

![The thumbnail choice for Random sketch: upload a picture, choose one from the library, or keep the original](docs/screenshots/thumbnail.webp)

| Choice | What it is |
| --- | --- |
| **Uploaded thumbnails** | One uploaded or pasted before, with how many items use each; **Delete uploaded thumbnail…** |
| **From the library** | Another item's picture |
| **Upload a picture**, **Paste a picture** | Kept small, 512 px, in its own place: never a library item; `Ctrl`+`V` while the dialog is open pastes at once |
| **Original** | Its own picture again |

Changing it can be undone. In hidden mode an uploaded one is a hidden thumbnail: listed and shown only there (normal mode never sees it), sealed with the hidden items' key in the desktop app. Hiding an item takes its uploaded thumbnail with it (sealed, unless shown items use it too); showing it again makes it normal.

#### Rename

Rename one item or many at once, with a preview: number them, replace text, add text, change the extension or tidy the names. Each name that changes has a tick in the preview: untick it and that one keeps its name. Renaming one item edits only the name before the extension (it stays, so it cannot change by accident); *Change the extension too* opens the whole name.

Give a reference a name you will search for.

![The Rename dialog for Random sketch, its name ready to change](docs/screenshots/rename.webp)

Numbering several items (*Enumerate*) uses a name pattern, the same as Export's file names:

| Write | It becomes |
| --- | --- |
| `#`, `###` | The number, zero-padded to as many digits as `#` (`###` → 001); *starting with* sets the first. No `#`: the number follows a space |
| `{name}` | The item's old name |
| `{date}`, `{date:FORMAT}` | A date, 2026-11-11, or in a format of `YYYY` `YY` `MM` `DD` `HH` `mm` `ss`: `{date:YYYYMMDD}` → 20261111, `{date:DD.MM.YY}` → 11.11.26; any other character stays as written |
| Which date | *Today*, *This date* (a day you set), or *Date added* (each item's own). The Date row shows while the pattern holds a date |

*Tidy names* writes each name in lowercase, `_` between words and `-` between parts: `Hand Study (Side).PNG` becomes `hand_study-side.png`; the ending stays as it is, in lowercase. It works on the items you picked, or on every item of a folder and its subfolders with **Tidy names…** in the folder's ⋯ menu. Nothing changes until you press Rename, and only the names you left ticked: in the desktop app their files are renamed with them.

Number the studies of one series with the day they were filed:

![Rename 3 items for three value studies: Enumerate with the pattern value-studies-{date:YYYYMMDD}-###, the token chips, the Date row set to This date, 2 November 2026, and the preview from value-studies-20261102-001](docs/screenshots/rename-many.webp)

#### Undo in the library

`Ctrl+Z` undoes the last change to tags, favourites, folders or names (`Ctrl+Shift+Z` or `Ctrl+Y` redoes), up to 50 steps; deleting from the library has its own safety (files are kept while undo on a canvas can need them).

### Taking files out

Take items to other apps, as a picture, as words, or as real files.

Take a reference out of the app: download it or export it.

![The right-click menu of Sketch in the Library: its download, export and other commands](docs/screenshots/take-out.webp)

| To | Do this | What arrives |
| --- | --- | --- |
| Paste in an image app or a note | **Copy**, or `Ctrl+C` | A picture as a PNG; a note as its words |
| Paste in a file manager | **Copy file** (desktop app) | The real files, of any kind |
| Drop in another program | Drag the card (desktop app); hold `Alt` if it is refused | The real files |
| Open it elsewhere | **Open externally** (desktop app) | Your system's app for that file |
| Find it on disk | **Show in folder** (desktop app) | Its folder, with the file selected |
| A `.canvast` archive, or download files | **Export** | |
| All files as a plain ZIP | **Export**: sorted by file type or by folder | |
| One folder and its subfolders | **Export the files…** (its ⋯ menu): a ZIP, or a folder in the desktop app | |

| In detail | |
| --- | --- |
| **Copy** | `Ctrl+C` in the library and its viewer, or the menu: a picture goes as a PNG, also a GIF's first frame and an SVG drawn, which the message says; only the first of several pictures fits. The PNG goes alone on the clipboard (a name beside it would be pasted instead of the picture by many programs). A markdown note goes as markdown with its properties on top, a plain text note as its text, several notes joined. A video or sound goes as its library picture. Any other file, or a picture the app cannot draw (TIFF, HEIC, PSD), goes as its name, which the message says. On a canvas, `Ctrl+C` on one note card gives the note's words and pastes back as the card |
| *Copy file name*, *Paste* | The name as text; *Paste* brings a picture from the clipboard in, named by the text beside it when there is one and it is a file name, else by **Pasted picture name** (Settings > Saving to the library) |
| **Copy file** | Desktop app; the same menu and a right click on a canvas: puts the real files on the clipboard, of any kind, to paste in a file manager |
| **Dragging out** | Desktop app: drag a card onto a file manager or another program, as a copy; several selected go together, up to 1,000. If a program refuses it, hold `Alt` as you start the drag for a real file drag, which nothing inside the app receives. Hidden items stay in: use **Copy file** |
| **Open externally** | Desktop app; in the details, the right-click menu, and a file card's Actions bar on a canvas: opens an item's file in your system's app for that kind of file, for a file canvast cannot show, or to edit a picture elsewhere |
| **Show in folder** | Desktop app; in the details of one item, and its right-click menu: opens the item's folder with its file selected |
| **Export the files…** | Writes the folder's files and those of its subfolders, under their names in the library: as a ZIP, or in the desktop app as a folder where you choose (outside the workspace), either keeping its folders (from the folder itself down) or with all the files together (two of the same name are numbered). Each file written to a folder is read back and checked against its SHA-256. In hidden mode it exports the hidden items in it, written readable after you confirm; outside hidden mode, only the shown ones |
| **Hidden items** | No *Show in folder*; *Open externally* (in hidden mode, after asking once per session) opens a readable copy written to the app's own temporary folder, deleted when the hidden items are locked or canvast closes. Copying one to the system's clipboard, or **Copy file**, asks first, once a session: other programs can see and keep what is there. They cannot be dragged out. Outside hidden mode, hidden items' property names and values are never offered as suggestions, columns or sorts |

A picture pasted with no file name of its own (copied in a browser or another app) takes **Pasted picture name** (Settings > Saving to the library), with the same words in braces as a screenshot's name.

Name the references you paste after the canvas they are for.

![Settings, Saving to the library: Pasted picture name set to ref-{canvas}-{yyyymmdd}](docs/screenshots/paste-name.webp)

### Deleting and Trash

**A file is erased only when nothing, undo included, can bring it back.**

Bring back a file deleted by mistake: the workspace folder keeps deleted files in its Trash.

![The Trash in the Library of the desktop app: deleted drawings as cards, one selected with Restore and Delete permanently](docs/screenshots/trash.webp)

| Action | What happens |
| --- | --- |
| **Delete…** on an unused item | It leaves the library |
| **Delete…** on an item in use | Deleted everywhere, after a confirmation that says where it is used (the first three canvases and how many others). Its instances are removed from every canvas first; a text using it as its font keeps its text in the default font. Undo brings them back on the open canvas, not on the others |
| **Delete everywhere** | A selected item's right-click menu on a canvas, the command palette, and the library's details: the file and every instance of it, after saying where it is used; on a canvas, text and shapes selected with it stay. Outside hidden mode, a hidden item is a padlock: Delete everywhere, Copy file and copying a note card do not reach it, whatever the password state |
| **Trash** (desktop app) | The library's sidebar: puts `is:trash` in the search box and shows the files in this workspace's `.trash` folder as cards in place of the grid, each with the picture the library gives its kind (a note's page, a PDF's, a video's frame, an art file's picture…), not your system's trash; anything else typed filters by name, and anything else in the sidebar goes back to the library. Pick files as in the library (Ctrl, Shift, Ctrl+A): **Restore** and **Delete permanently** are in the details panel and the right-click menu. A file comes back where it was, never over another; its tags and folder come back only if the library still remembers it. A file the library already has (the same content, under any name) stays in the trash, and the message names that item, so nothing is lost. Delete permanently asks first. Hidden files there are listed only in hidden mode with the Hidden items open; outside it they neither show nor count. Boards and canvases in `.trash` are not listed |
| **Missing files** | For example after clearing site data, or a file taken out of the library folder: listed under **Missing** with their usage and where they were; importing the same file again restores every instance and puts it back in its folder |
| **Find moved files** | Desktop app, in the Missing view: each missing item is looked for in `library/` by its content and reconnected to its file where it is now, under its name there and in that folder. When its file is already a second item (a copy then delete that an older version took in as a new item), it asks first, then joins the two into one item with the tags, note, properties and places on canvases of both. No file is moved, renamed or deleted; it says how many are still missing. At start, the app says when there are such pairs |
| **Remove missing items** | In the Missing view: the items whose file is gone leave the library; those a canvas uses stay. Settings > Saving to the library > *Forget deleted files* (desktop app, off by default) does it by itself whenever a file is deleted outside the app. A file moved inside `library/` is found again by its content and is never missing |

### The library folder

Browser version, Chromium only: keep the library's files on your disk instead of in the browser's storage, so its size is limited by your disk.

| Step | How |
| --- | --- |
| **Set it up** | Settings > Storage, *Choose library folder…*. Files are named by their content and keep their extension (`a07c9f….png`), so other programs can open them. *Move into folder* and *Move back to browser* move what is already there |
| **The library index** | `.canvast-index`, a hidden file beside the files, is the whole workspace without the files: boards, canvases, objects, names, tags, folders, descriptions, properties, styles, settings. It is saved by itself shortly after each change (a checkbox turns that off; **Save index** saves at once). It is not a backup (a `.canvast` backup holds the files), and not a cache to delete: on another device it is your canvases |
| **On another device** | Choose the same folder: you are offered to open its index (**Open index** does it later). The canvases are added and every file is matched by name. Do this on a device with no canvases of its own yet, or they are added twice |
| **After a restart** | The browser asks for permission again: press *Reconnect folder* |
| **Leave the files alone** | Don't move, rename or edit them, as canvast finds each by its name. Files kept before extensions were added get one with *Add extensions* on the card |

---

## Notes

Markdown and plain text notes, written in canvast's own Markdown editor, in the library and beside the canvas. Each note is a real file, so study plans, scripts and project notes live next to the references they talk about, and what is saved is exactly what was typed.

Keep study notes on a reference: its facts as properties, the study embedded, a checklist of what to look at and a plan for the next one.

![A markdown note, Yellow fruit, color study, open in the notes editor: the study embedded, a checklist of what to look at, and a table of the next study](docs/screenshots/notes-editor.webp)

| Section | What is in it |
| --- | --- |
| [Writing](#writing) | Making a note, the toolbar, typing, menus, the outline, Note styles |
| [Live, Source and Preview](#live-source-and-preview) | The three ways to see a note, and moving between them |
| [Callouts, tasks and comments](#callouts-tasks-and-comments) | Callout cards, task states, `%%comments%%`, folding |
| [Code, math and diagrams](#code-math-and-diagrams) | Code cards, line numbers, math, diagrams full size |
| [Pictures, links and files in a note](#pictures-links-and-files-in-a-note) | Pictures and their tools, pasted addresses, HTML tags, escapes |
| [Notes on a canvas](#notes-on-a-canvas) | Note cards and the Note panel |
| [Saving notes](#saving-notes) | Manual saving, what a save may change by itself |
| [Links and tags](#links-and-tags) | `[[links]]`, the link popover, backlinks, `#tags`, renames that follow |
| [Properties](#properties-1) | YAML properties, types, automatic ones |
| [Working with Obsidian](#working-with-obsidian) | Pasting from it and copying to it |
| [The Notes view](#the-notes-view) | Every note by folder or tag, beside the editor |
| [Tasks](#tasks) | Every checklist line of every note, added in plain words, by day |
| [Kanban](#kanban) | Columns of cards to drag, saved as notes |
| [Calendar](#calendar) | A month of events, dated tasks and day notes |
| [Alarms](#alarms) | Reminders that ring in the app, and outside it |

### Writing

**+ Note** in the [Notes view](#the-notes-view) (or *New note* in the command palette) makes a markdown note in the open folder (else in the **Notes** folder, whose name is set in Settings > Notes) and opens it. On a canvas the **Note tool** (`M`) does the same where you click: drag a box to set the card's width; a click makes it as wide as *Note card size*.

| Kind of note | Files |
| --- | --- |
| Markdown | `.md`, `.markdown`: the three modes, formats, links and properties |
| Plain text | `.txt`, and as plain text the likes of `.json`, `.csv`, `.yaml`, `.xml`, `.log` and code files, up to 5 MiB and in UTF-8: two modes, **Preview** (JSON laid out and coloured, other text as written) and **Source** (to edit it: the whole width, its lines numbered, no formats) |

Format selected words, or turn their block into a list or a heading, from the bar over them.

![In a note of a palette for the next study, the words for the next painting and for the board's swatches selected, the selection bar over them: Turn into, bold, italic, strikethrough, highlight, code, link and Clear formatting](docs/screenshots/notes-selection-bar.webp)

| The editor | |
| --- | --- |
| **Toolbar** | Undo and Redo, the mode (Live, Source, Preview), Bold and Italic, then **Format** (Strikethrough, Highlight and its colours, Code, Link, Clear formatting) and **Insert** (Heading, List, Quote, Callout, Code block, Math, Table, Diagram, Divider, Picture, Video, Audio, File), then Outline, Find and Save; what is chosen acts on the words selected. In Preview only the mode, Undo, Redo, Outline, Find and Save stay on |
| **Selection bar** | Over selected words: **Turn into** (text, headings, lists, task list, quote, code block, table), bold, italic, strikethrough, highlight, code, link and Clear formatting |
| **The `/` menu** | `/` at a line's start, then words to find a block (headings, lists, quote, callout, code, math, table, diagram, picture, video, audio, file), **Page** (a new note, opened), and the templates: *Meeting notes*, *To-do list*, *Journal entry*, *Reference sheet*, then any note of the library tagged `template`, its `{{date}}`, `{{time}}` and `{{title}}` filled in |
| **Lists as you type** | `[[` offers the library's notes, files and canvases, `#` its tags, `@` **Date…** (a small calendar, the date written where the `@` was) |
| **Right-click menu** | The link under the pointer (open, copy, Replace…), highlights in eight colours, cut, copy, paste, Clear formatting when there is a format there, a callout (make, change, remove), Task state on a task, select all (also the Menu key and `Shift+F10`) |
| **Typing over selected words** | `"`, `'`, `(`, `[`, `{`, `<`, `*`, `_`, `~`, `` ` ``, `=` and `%` go round them, which stay selected, so a second `*` makes them bold. **Auto-surround selected text** (Settings > Notes) turns it off |
| **The word under the cursor** | `Ctrl+B`, `Ctrl+I` and the other format keys inside a word format the whole word, or take a format off when the cursor is in one; elsewhere they make an empty pair to type in |
| **Lists** | Enter adds the next item right below (Backspace at its mark takes it off), numbered lists keep counting, `Alt+↑` and `Alt+↓` move lines, `Tab` and `Shift+Tab` indent |
| **Moving a block** | The grip beside a block (on the pointer's line) drags it to another place in the note; it follows the block under the pointer while the note scrolls |
| **Tables** | Drawn as tables in Live, their cells edited in place (`Tab`, `Shift+Tab`, `Enter`, `Escape`), a row or a column added by its button; columns resized and dragged (a table with resized columns fills the page, its columns in proportion, and scrolls sideways when they add up to more); a cell's right-click menu sorts and acts on its row and column |
| **Find** | `Ctrl+F` finds (and replaces) in the note, with match case, whole words and regular expressions; in Preview it finds in the page |
| **Outline** | The outline button floats the note's headings at the left or the right (kept from note to note); a heading clicked goes to it |
| **Zoom** | The viewer's **−**, **+** and percentage, `+`, `-` and `0` (or with `Ctrl` while typing) and `Ctrl` + wheel: only the words grow, the file does not change |
| **Vim or Helix keys** | **Keys in notes** (Settings > Notes): Normal, **Vim** (normal, insert and visual modes, counts, registers, marks) or **Helix** (select, then act: normal, insert and select modes, the space and goto menus). The mode shows under the note; `:w` saves, `:q` closes, `:wq` and `:x` save and close. Escape is the editor's there: it never closes the note (its × or `:q` does). A table's cells keep the usual keys |

![A note written with Vim keys: its checklist, and under it Vim's command line with :w typed, to save it](docs/screenshots/notes-keys.webp)

| Keys | |
| --- | --- |
| `Ctrl+B`, `Ctrl+I`, `Ctrl+Shift+S`, `Ctrl+Shift+H` | Bold, italic, strikethrough, highlight |
| `Ctrl+K` | A link; `Ctrl+Shift+K` opens the link popover at the cursor |
| `Ctrl+Shift+M` | Math |
| `Ctrl+L` | Makes the line a task, or ticks it |
| `Ctrl+/` | Makes the selection (or the line) a comment, or takes it off |
| `Alt+]`, `Alt+[` | Step over a mark |
| `Alt+Q` | Joins a wrapped paragraph into one line |
| `Ctrl+Alt+F`, `Ctrl+Alt+U` | Fold and unfold where the cursor is |
| `Ctrl+E`, `Ctrl+Shift+E`, `Ctrl+4` `5` `6` | The modes (see below) |
| `Ctrl+S` | Save |

`⌘` takes the place of `Ctrl` on a Mac.

Find your way in long study notes by their headings.

![The notes of Yellow fruit, color study open in the Library, the outline of their headings floating at the right of the note](docs/screenshots/notes-outline.webp)

Make a note's headings easy to scan: each level in its own colour of a rainbow.

![Settings, Notes: the top of the Note styles card, Reset all at its right, and its sample note with its six headings in rainbow colours](docs/screenshots/notes-styles.webp)

| Note styles (Settings > Notes) | |
| --- | --- |
| Headings | Their sizes (in steps or all one), the first's size, their colours (each its own, or rainbow) |
| Spacing | In Preview and on a note's card: the space between paragraphs (1 × the text's size at first), above headings (2 ×) and below them (0.5 ×), so a heading reads with what follows it. The note's first heading has none above. Live shows the file's blank lines as they are |
| Words | The weight of bold; the colours of bold, italic, bold italic, links inside the library and web links |
| Lists and tasks | The bullet (disc, circle, square, dash, arrow), the numbering (1, a, A, i, I), the room between items, the task boxes' colour and roundness |
| Tables | The colours of the header, cells, rows and columns, and of their words |
| The sample | Shows every style as a note's preview draws it; **Reset all** puts every style back |

| New notes | |
| --- | --- |
| Name | *New note name* (Settings > Notes; `Note {yyyy}-{mm}-{dd} {hhmmss}` at first), which is also its title; numbered (`-2`) when the library has one of that name |
| Where it is filed | Made in the Library (**New note**, a note's `/Page` or a `[[link]]` to a note not made yet): in the folder open in the sidebar, else (All items, a tag, a search) in the Notes folder. Made on a canvas: in the Notes folder. In hidden mode it is hidden |
| From the Note tool | The note goes in the Notes folder, its card is placed where you clicked and it opens in the Note panel; the tool goes back to Select (`V`), the card selected, so a second click makes no second note |
| From texts on a card | Texts on a card (what the Note tool made before notes were files; a card is also one of a text's box options) become notes with **Make note files** in their Actions bar: the same place, width and stacking, the text in a `.md` file named by its first line |

### Live, Source and Preview

A note opens in Preview, to read; **Notes open in** (Settings > Notes) sets Live, Source or Preview, and each note's toolbar switches between them. A note you have just made opens to write in (Live, or Source for a text file) whatever that setting says.

Switch a checklist between writing it and reading it: the mode list, each mode in its colour.

![A note of the passes of a class practice in Preview, its toolbar's mode list open on Live in green, Source in amber and Preview in blue](docs/screenshots/notes-modes.webp)

| Mode | What it shows |
| --- | --- |
| **Live** (green) | The note as it reads while you write: the lines being written show their marks (links, wiki links and highlights only under the cursor); elsewhere pictures, task boxes, tables, callouts, code cards, math and diagrams are drawn |
| **Source** (amber) | The Markdown as written, styled as it reads (heading sizes, emphasis, code in the code font), with line numbers |
| **Preview** (blue) | The page drawn, to read: a click on a link follows it, a task's box ticks, a task state's icon lists the states, a picture or diagram opens full size |
| A text file | Two modes: **Preview**, where it opens (unless *Notes open in* is Source), and **Source** to edit it. No Live |

| Moving between them | |
| --- | --- |
| Keys | `Ctrl+E` Preview and back, `Ctrl+Shift+E` Source and back; `Ctrl+4`, `Ctrl+5`, `Ctrl+6` Live, Source, Preview |
| **Double-click in Preview** | Anywhere in the note, its empty room too, opens the words to write in: Live, the cursor where the double-click was (beside the words, the nearest line; under them, the end), the block where it stood on screen. A double-click dragged over words selects them and stays in Preview; a link, a box, a picture or a diagram keeps its own press |
| Where it opens | Preview opens at the cursor's block, at the height the cursor had; back in Live or Source, the words open at the place being read |
| Changes in Preview | A task ticked or its state changed in Preview is a step of the note's undo: `Ctrl+Z`, `Ctrl+Y` and the toolbar's Undo and Redo work there, and the page shows the text as it is |

### Callouts, tasks and comments

Write a critique as callouts: what works, what to watch, a question for the class, a quote.

![A critique of a class practice in Preview as four callouts, each with its icon and colour: a teal tip What works, an orange warning Watch the values, a question and a grey quote, Note to self](docs/screenshots/notes-callouts.webp)

| Callouts | |
| --- | --- |
| Writing one | `> [!tip] Title` and its lines starting with `>`; `[!` in a quote lists the types, and Insert > Callout lists them with their icons. The right-click menu makes a block a callout, changes its type or takes it off |
| Types | note, abstract, info, todo, tip, success, question, warning, failure, danger, bug, example and quote (and the names that mean them, such as `faq` or `caution`), each with its icon and colour; a type of one's own looks as a note. The title keeps its words' formats, and `[!type|meta]` is kept |
| Folding | `> [!faq]-` starts folded and `+` open; the arrow after its title folds and opens it, in Live and in Preview. Folded, it is a whole card showing its title |

Track the passes of a study with task states: done, in progress, important, a question, a star.

![The passes of a class practice as tasks, each state with its icon and colour, the list of task states open in two columns under them](docs/screenshots/notes-task-states.webp)

| Tasks | |
| --- | --- |
| Boxes | `- [ ]` and `- [x]`: a click ticks the box (in Live and Preview), `Ctrl+L` makes and ticks one. The box is the app's checkbox, in the colour and roundness of Note styles |
| States | The box's character gives the task its icon and colour: in progress `/`, cancelled `-`, forwarded `>`, scheduled `<`, question `?`, important `!`, star `*`, quote `"`, location `l`, bookmark `b`, information `i`, savings `S`, idea `I`, pros `p`, cons `c`, fire `f`, key `k`, win `w`, up `u`, down `d`, and draft, open and merged pull requests `D` `P` `M` |
| Changing a state | A press on a task's icon (in Live or Preview), or **Task state** in the right-click menu, lists the states in two columns, To do and Done first with their marks |

| Comments and folding | |
| --- | --- |
| Comments | `%%words%%` in a line, or a `%%` block across lines: faded while writing, left out of Preview and the note's cards; their links and tags count for nothing. `Ctrl+/` makes or takes off one |
| Folding | Headings (all under them), list items with children and callouts fold by the arrow beside them, or `Ctrl+Alt+F` and `Ctrl+Alt+U` |

### Code, math and diagrams

Keep a palette as code, to copy into another app.

![A note in Preview with a palette for the next study as a CSS code block, its lines numbered, its language css and the Copy button in its corner](docs/screenshots/notes-code.webp)

| Code | |
| --- | --- |
| Code cards | A fenced code block is a card in Live and Preview alike, with its corner: its language (a list that writes the one chosen on the fence), the line numbers' switch and **Copy**, always shown (a phone has no pointer to rest on it) |
| Colours | A block with a language is coloured, in every mode; one that names none is coloured as a guess, its label saying so (never written into the note). **Code colours** (Settings > Notes) turns it off. Nothing in the note changes |
| Line numbers | The button in a block's corner numbers the lines of every code block in every note, in Live and Preview; kept as **Code line numbers** (Settings > Notes) |

Plan the order of a study as a diagram, and read it full size.

![A flowchart of a study's passes from Thumbnail through Big shapes, Values in grey and Colour to Edges and details, open full size with its zoom buttons](docs/screenshots/notes-diagram.webp)

| Math and diagrams | |
| --- | --- |
| Math | `$…$` in a line and `$$…$$` as a block, drawn with KaTeX; its source shows where the cursor is |
| Diagrams | A ```` ```mermaid ```` block, in Mermaid's syntax, is drawn by Pele in the app's theme, colours and font, following light and dark at once |
| Full size | The button in a diagram's corner (Live) or a click on it (Preview) opens it full size, to zoom (buttons, `+` and `−`, the wheel) and pan (drag); the arrows go to the note's other diagrams, `Esc` closes |

### Pictures, links and files in a note

Pictures, video, sound and files come from the library: Insert > Picture, Video, Audio or File opens the library chooser, and a file pasted, dropped or chosen is put in the library first, on a line of its own in the note.

Paste a reference's address under the palette and choose whether it is a link or plain words.

![A web address of a reference photo just pasted at the end of a note, the small Pasted address menu under it offering Link and Keep as text](docs/screenshots/notes-paste-link.webp)

| Feature | What it does |
| --- | --- |
| **Pictures** | Drawn in place, never opened into their Markdown by the cursor: a click or an arrow key selects one; `+` and `−` resize it, `0` resets, `Enter` edits its Markdown, `Space` opens it full size. Its tools: resize, view full size, edit its Markdown, duplicate, **Replace…** (another file of the library in its place, keeping its words, size and style) and remove |
| **A pasted address** | A web or mail address pasted alone goes in as written and a small menu asks: **Link** (`Enter`) makes it `[site/path](address)`, its site and path as its words (the app reads no page: it is offline); **Keep as text** (`Esc`) leaves it. Pasted over words, it makes them the link, as a `[[link]]` does |
| **A pasted page** | A page copied from a browser or a notes app becomes Markdown (its front matter, embeds and pictures too), unless its plain text is Markdown already |
| **HTML tags** | `<kbd>Ctrl</kbd>` is drawn as a key cap; in Live the simple tags (kbd, u, sup, sub, mark, s, del, ins, small, b, strong, i, em, span) show their words as the tag draws them, the tags hidden while the cursor is out of them. Other HTML is kept as written and drawn, cleaned of scripts, in Preview |
| **Escapes** | A sign after `\` is a plain sign, as notes apps read it: `\*`, `\#`, `\[[`, `\==`, `\%%`, `1\.` and the others show the sign and make no format, link, tag or list. Brackets with no address and no `[name]: address` in the note are words |
| **Footnotes** | `[^1]` and its line: the pointer on a reference shows its words, and a click goes to the other end |

### Notes on a canvas

Double-click a note's card (or **Edit note** in its Actions bar) and it opens in the **Note** panel, with the canvas still usable beside it: the same editor and saving as in the library.

Keep the notes beside the picture they are about, and edit them there.

![Yellow fruit, color study on a canvas beside the card of its notes, the note open in the Note panel](docs/screenshots/notes-panel.webp)

| Feature | How |
| --- | --- |
| **Where it opens** | *Canvas files* (Settings > Notes): **Panel** (the default) or **Window**, centred over the canvas until it is closed (a click beside it closes it, asking about unsaved changes) |
| **The panel** | A panel like Layers (it never folds): it floats, docks to a side (keeping its own width), its width and height can be dragged. ✕ or `Esc` closes it (the editor's own menus and dialogs close first) (asking about unsaved changes); the card shows the saved version at once |
| **Undo** | Saving is no step of the canvas's undo: undo and redo on the canvas keep the saved version (they never bring an older one back) |
| **Renaming** | The rename button in its header (or F2) renames the note with the library's rename dialog; the extension stays as it is |
| **Card size** | A side handle lays the page out at the new width or height, the text keeping its size; dragging a corner evenly (`Shift`) zooms the whole card. A new version keeps the card's width. **Reset size** in a card's Actions bar puts it back to its Note card size |
| **Whole note or part** | **Note cards show** (Settings > Notes) applies to every card at once: *Whole note* (the default), the height follows the note, also when it is saved longer; *Part*, you set the height and what does not fit fades out into the page's paper |
| **Labels** | **Cards show properties** (Settings > Notes) takes names separated by commas (`status, type, tags`): their values show as small labels at the top of each note's card and library picture, at once. They say what the details panel says, written into the file or not, and change as soon as a property does |
| **Hidden notes** | A hidden note opens there only while the hidden items show, and closes (its changes saved) as soon as they no longer do: hidden mode ended, the hidden items locked |

| Previews | |
| --- | --- |
| In the library | A note's card and details show the top of its page (headings, lists, tables, callouts). Every note's card has that one shape, however long the note, so its title shows whole |
| On a canvas | Its card is its page, laid out at the card's own size and drawn at twice that so it stays sharp when zoomed in. Shown small, it is drawn from a copy at that size |
| What it shows | The pictures it links to (also Obsidian's `![[picture]]`), a video by its picture with ▶, a sound by its waveform with ♪, a GIF by its first frame; never a hidden item's, and never its `%%comments%%`. Its text is in the system's font in the preview only |
| Light or dark | **Preview look** (Settings > Notes: Auto, the default, follows the app's theme); a change redraws every preview at once, so a note's previews are made when shown, never stored |

### Saving notes

**Saving is manual:** `Ctrl+S` or the toolbar's Save. Until you save, changes live only in the open editor, and **there is no version history: a saved note replaces the file.** What is saved is exactly what was typed: nothing is read into another form and written back, and a file's line ends (CR LF) are kept.

| Situation | What happens |
| --- | --- |
| Saving | The note's own file is rewritten in place (in the desktop app, the same file in `library/`, so other programs see it); it keeps its folder, tags, note and fields, and its name unless **Name from title** gives it a new one |
| Leaving with unsaved changes | It asks: *Save them*, *Don't save* or Cancel (or saves without asking, with **Save on close** on); so does closing the desktop app's window, and the browser asks before the page is left |
| Changed in another app since it was opened | Saving asks before putting your version in their place |
| A `.note.html` file | Rich text notes of older versions are pages of the library now: they keep their name and folder, and open as pages, not notes |

| What a save may change by itself (Settings > Notes) | |
| --- | --- |
| **Name from title** (on by default) | A save names the note's own file by its title property, or its first heading when it has none, as written: `My Plan: Part 1` becomes `My Plan- Part 1.md`. Only what a system refuses (`/ \ : * ? " < > \|`) and what a link cannot hold (`# ^ [ ]`) becomes `-`; a name Windows keeps for itself (`CON`) gets `_file`; a long title is cut to fit every system. Only that note's file is renamed, in its own folder, and links to it follow; another note with that name already makes it `-2`. Day notes keep their date names. Off: the file keeps its name |
| **Write note properties** (off by default) | Writes what is changed in the library into the file too; off, the file changes only when you save its text, and what its YAML says is still read into the library |
| **Automatic dates** (off by default) | Both properties are always there, not editable or removable in the details panel (also before the first save). A save writes the time into modified, and into created when the note has none (from when it came into the library). Their names (`created-on`, say) and the **Date format** (`YYYY-MM-DDTHH:mm`) are settings; sorting and date searches need the numbers in that order |
| **Title** (off by default) | *First heading*: a save writes the first H1 into the title property, which is then not editable or removable there. With no H1 the title stays. The title shown for a note is the file's name (as in Obsidian); a `title:` property is one of its properties |
| **Pasted notes** | A title or created pasted with a note is kept over what the note had for that save; modified becomes the time of the save. Links rewritten after a rename do not count as a save |

Plain text notes are left alone by all of these. A save never renames any other file, and never moves a note to another folder.

### Links and tags

Link notes and files as Obsidian does. Renaming or moving an item updates the links to it.

Link notes to each other and see what links to a note.

Read a linked note without leaving the one you are writing.

![The pointer on the link to Value study in the notes of Yellow fruit, color study, that note open in a small popover over it](docs/screenshots/notes-link-popover.webp)

Mend the links of notes whose pictures were renamed outside the app, in one press.

![Settings, Notes: the Links in notes card, with Repair note links and what it wrote again](docs/screenshots/notes-repair.webp)

![The note Value study selected in the Library, its details listing the notes of Yellow fruit, color study under Linked from](docs/screenshots/notes-links.webp)

| Write | What it does |
| --- | --- |
| `[[Plan]]`, `[[Plan\|shown text]]`, `[[Projects/Plan]]`, `[[Plan#Part]]` | A link to a note or file (the path when two items share a name). Type `[[` and the library's notes and files are offered |
| `[[canvas:Characters]]` | A link to a canvas; `[[` offers the workspace's canvases too |
| `[words](address)`, `[words][name]` | A web link, or one to its `[name]: address` line |
| `#tag` in the words | One of the item's tags; `#` offers the library's |

| Feature | What it does |
| --- | --- |
| **Opening a link** | A plain click puts the cursor in a link to edit its words; **Ctrl+click** (⌘ on a Mac) opens the note or file it points at in the viewer (asking first about unsaved changes), or that canvas; in Preview a click follows it. Links to web addresses are not opened from a note (the app never goes online) |
| **Link popover** | The pointer resting on a `[[link]]` (or `Ctrl+Shift+K` at the cursor) opens its note in a small editor to read and write in, saved into that note; a link to a note that does not exist offers to make it. A link to a picture shows its picture; a canvas link has none |
| **Linked from and Links** | A note's details list the notes that link to it and what it links to (notes, pictures, any file, each with its folder), each with a count; a link that finds nothing is greyed. Click a row to open it. They follow the saved file, so a new link shows after saving. Plain text files and escaped links (`\[[…]]`) are not tracked |
| **Renaming or moving** | An item in the library writes the links to it in every note again (`[[old name]]` when that name was its alone, a path to its old place), and a note that moved has its own paths written from its new folder; each changed note is saved as a new version |
| **#tags in the words** | As Obsidian reads them: `#` then a word with a letter in it, not in code and not escaped; `#123` and `# Heading` are none. With a YAML block, the item's tags are exactly its `tags:` and its #tags, and taking a `#tag` out of the text takes the tag away at the next save; tags added in the library go into the YAML, never into the text. A note without YAML only adds its #tags |
| **Search inside notes** | The library search (All) finds a note by the words in it too (read once per version while searching) |

| How links are written | |
| --- | --- |
| A markdown note | Keeps them as `[[…]]`; `![[…]]` (an Obsidian embed) is kept as it is written, and shows its picture in the editor when it is one (`![[file.png|200]]` a width) |
| Links to library items | Written as their path from the root of the library (`Pictures/cat.png`, brackets and spaces encoded), whichever folder the note is in |
| Repairing them | **Settings > Notes > Repair note links** writes again the links that find nothing (a file renamed or moved by another program while its links did not follow) to the item they meant |
| Finding them | By the file a link names on disk, read from the note's folder, then from the root of the library (`library/Pictures/cat.png` too), then the one item of that name anywhere; so a path relative to the note, written elsewhere, still works, as does `<my cat.png>`, and a copy of an item's file shows that item. The app's own link `canvast:<sha-256>` is read too, and kept as written |
| Other apps' folders | A folder whose name starts with a dot in `library/` (Obsidian's `.obsidian/`, say) is never taken into the library |

### Properties

A markdown note's YAML block is its tags, description and properties, and each property has a type, as in Obsidian.

Keep a study's facts (artist, date, status) as properties you can search.

![The details of the notes of Yellow fruit, color study: properties artist @emarpiee, date 2024-07-03 and status, and its tags](docs/screenshots/note-properties.webp)

See and edit a study's facts at the top of the note while you write.

![The notes of Yellow fruit, color study with their properties (artist, date, status) shown at the top of the note, above its title](docs/screenshots/notes-props-in-note.webp)

| Part | What it does |
| --- | --- |
| **YAML** | The block at its top (`---` … `---`) is its item's tags (`tags:`), its description (`description:`) and its properties (every other key; a list shows as `a, b`). Importing the note or saving it, here or elsewhere (Obsidian), reads them into the item, and the file wins. Changing them in the library (the details panel, bulk tags, renaming or deleting a tag, undo) stays in the library, unless **Write note properties** is on: then it is written into the file too, as a new version |
| **In the note** | The button at the right end of the details' Properties title shows the properties at the top of the open note instead, in one name column with values of one width, kept from note to note; pressed again, they go back to the details |
| Blocks and maps | A `|` or `>` block is read as text with its lines (a value of several lines is edited in a larger box), and written back as it was while it is unchanged. A nested map is kept as written and not shown. The editor shows the note without its YAML |
| Other notes | A plain text note keeps its properties in the library only |
| **Types** | The button before a property's name chooses its type: *Text*, *List*, *Number*, *Checkbox*, *Date* or *Date & time*. A type belongs to the name, for every item with that name. A name with no type of its own takes one from its value (`4` a number, `true` a checkbox, `2025-01-31` a date, `2025-01-31T10:30` a date and time; `aliases` and `cssclasses` are lists); editing such a value keeps that type for the name |
| Checkboxes, dates | A checkbox is a box to tick and a date a picker. In the file a checkbox is written as a bare `true` or `false` |
| **Lists** | A row of items, each kept whole (a comma is part of an item): Enter adds what is typed, × or Backspace in the empty box removes, dragging moves one, and it is a real YAML list in the file |
| **A value that does not fit** | **Never changed**: it stays as it is in a plain box, marked in red with what the type expects, also while it is typed |
| `tags`, `description` | Have their own places in the panel and no type button |
| Narrow panel | A property's value has a line of its own under its name, and a long value wraps, so neither is cut |

### Working with Obsidian

| Do this | What you get |
| --- | --- |
| Paste a note copied from Obsidian | A note: its `![[embeds]]` show their pictures when the files are in the library (found by name, wherever they lie; one not there stays as `![[name]]`), and `[[links]]` and footnotes stay as Obsidian writes them. Its properties join the note's own at the next save: tags are added, a key the note does not have (or has empty) is added, and what the note already says stays. Undoing or deleting all that was pasted takes them back; when only properties were pasted, closing the note without saving does |
| Paste markdown copied as words (a chat app's copy button, a `.md` file in a text editor) | Goes in as written, so lists, headings, quotes, tables, code, bold and links read as they are meant |
| `Ctrl+A`, then `Ctrl+C`, in a note | Its words only. With **Copy with properties** on (Settings > Notes, off at first), its markdown file, with its properties as YAML at the top, as the details panel has them, so pasted at the top of an empty note in another app they arrive as properties |
| **Copy** on one markdown note in the library | Its markdown file, with its properties as YAML at the top. Copying (or cutting) part of a note copies that part as it is written |
| Callouts, task states, comments, highlights, embeds, escapes | Written and drawn as Obsidian and its themes write and draw them, so a note reads the same in both |
| Keep `.obsidian/` in `library/` | Any folder starting with a dot is never taken in |

### The Notes view

Plan a comic, keep a study journal and track commissions in one place: the **Notes** tab beside Library shows every note of the workspace with its tasks, kanban and calendars, all made of ordinary files in the library.

Plan a project in plain notes: every note of the workspace in one list, the one open beside it.

![The Notes view in the light theme: the Library's sidebar of notes, the list of notes with their tags, and the Picture book plan open with its tasks and a table](docs/screenshots/notes-view.webp)

| Page | What it shows |
| --- | --- |
| **Notes** | The Library's own sidebar for notes (All notes, Favourites, Unfiled, the folders that hold notes and, under a line that folds, the other folders, each under its parents as in the Library, tags, with the same menus; a note dragged from the list onto a folder or a tag is filed or tagged there, and a new note goes in the folder chosen; its counts are of notes, and what is chosen, folded or opened there is its own, apart from the Library's), the notes of its choice, and the open note. Several notes open at once in tabs and splits (see [Tabs and splits](#tabs-and-splits)). All, Tasks, Kanban and Days above the list narrow it to the notes with tasks, the kanban or the day notes; the button at their right sorts the list by name or by last change. The status bar under the view says what is listed (the notes, the open note's words and when it changed; on Tasks: open, today, late, done; on Kanban: its cards; on Calendar: the chosen day's events and tasks) |
| **Tasks** | Every task of every note and kanban (see [Tasks](#tasks)) |
| **Kanban** | One kanban at a time, its columns side by side (see [Kanban](#kanban)) |
| **Calendar** | A month, with the chosen day's list beside it (see [Calendar](#calendar)) |

| | |
| --- | --- |
| A note in the list | Its title (its title property, else its first heading, else its file name), its file name, its first words, its tags as chips in one row (more scroll sideways; a click shows the notes with that tag), its date and how many of its tasks are done |
| The open note | In the notes editor beside the list, in a tab (see [Tabs and splits](#tabs-and-splits)); **Properties** on a tab bar shows the focused note's properties and details beside the notes (and hides them); **⋯** there splits it, places it on the canvas or shows it in the Library |
| Panel edges | Drag the edge between two panels to size them (kept for next time); a double-click gives a panel back its width |
| Its own command | Each page (Go to Notes, Tasks, Kanban, Calendar) is a command: in the commands' list and Settings > Shortcuts |
| A small screen | One pane at a time: the sidebar opens over the page from the button at its top left, a note opens over the list (**←** at the top goes back to the list, the note staying open), the day's list sits under the month, a kanban shows a column at a time |
| Search | On Notes: by title, file name, tags or any word in them. On Tasks: their words or their note's name. On Kanban: the cards' titles and tags. On Calendar: the events' titles, places and notes, and the tasks |
| Undo and redo | **Undo** and **Redo** at the top, or **Ctrl+Z** and **Ctrl+Shift+Z** (**Ctrl+Y**): the last change to a task, a card, a column or an event (up to 100), a kanban's title, and a note, kanban or calendar made or deleted in the view; a file renamed elsewhere is followed. While nothing is typed (a note's editor and a card's words keep their own). The modified date a save stamps in is not a change; a file whose words changed since (in its editor, on another device) is left as it is, and that is said |
| Right click | A note of the list: **Open**, **Open in tab**, **Open beside**, **Show in Library**, **Delete** (Undo brings it back). An event: **Edit**, **Delete**. A day: **New event**, **Day note**. A task: its **⋯** menu |
| A note open while it changes elsewhere | A task ticked on Tasks, Kanban or Calendar, or the file changed in another app: the open note shows it at once while nothing is typed in it; with words typed, saving asks first |
| The first time | The Notes list shows at once; the view reads every note once as the app opens, in quiet moments, and Tasks, Kanban and Calendar wait for it, saying how many are read |
| **Focus mode** (the status bar's button) | The note alone: the sidebar and the notes list are hidden, and stay hidden the next time, until it is pressed again |
| Hidden and other notes together | While the hidden items are open (their password given, or in hidden mode), each card of the sidebar lists the other kind too, under a line of its own named **Hidden** (in hidden mode, **Not hidden**), as the folders with no note have theirs: its **All notes** among the views, its folders under the folders, its tags under the tags, each working as the others (a click folds the line). Exporting one of its folders, and dragging its folders, is done in the Library. The list shows both kinds, a hidden note marked by a closed eye; a note made while that part is chosen is of its kind. Locking the hidden items closes their notes and takes the part away. What is done to a hidden folder (rename, move, delete) is done in the Library |
| **Today** | Opens today's note (`YYYY-MM-DD.md`, made when there is none): a journal page with a Tasks heading |

#### Tabs and splits

Keep a script beside its thumbnails, or a reference list above a draft: notes open in tabs, and groups of tabs sit side by side or one above the other, split again as far as wanted. One tab is the focused one (marked under its title): the properties, the list's highlight and the status bar follow it; the list marks the other notes open by a line at their left.

Keep a script beside the plan it belongs to: two notes side by side in splits, each with its tabs.

![Two notes open side by side in the Notes view: the Picture book plan on the left and the script of page 4 on the right, each in its own split with its tab](docs/screenshots/notes-tabs.webp)

| | |
| --- | --- |
| Click a note in the list | Opens it in the focused tab, or goes to it when it is open already |
| **Ctrl+click** (⌘ on a Mac) or a **middle click** | Opens it in a new tab; **Ctrl+Alt+click** opens it split to the right |
| A new note, a new kanban, Today's note | Each opens in a new tab: the notes open stay open. A new note is ready to type in at once, the caret after its heading. Another view chosen while a new note or Today's note is being made: the app stays there, the note in the list |
| A note deleted | Its tabs close, wherever it is deleted (the list, the Library, a canvas, a command). Words not saved in it: the list asks about them first (*Save them*, *Don't save*, or Cancel, which keeps the note); from anywhere else it is not deleted until they are saved or let go |
| A tab | The one worked in has the accent colour (as its note in the list); each other group's shown tab is lightly filled. A click shows it; its × or a middle click closes it (asking first about changes not saved); a right click or the bar's **⋯**: **Split right**, **Split down**, **Place on canvas**, **Show in Library**. On a touch screen every tab shows its × |
| Keys | **Ctrl+W** closes the tab shown; **Ctrl+Tab** and **Ctrl+Shift+Tab** (or **Ctrl+Page Down** and **Page Up**, where the browser keeps the others) go to the next tab and the one before |
| **Pin tab** (a tab's right click or **⋯**) | The tab keeps its note: a note opened from the list or a link goes to a new tab, its × becomes a pin (a click unpins it), Ctrl+W and a middle click leave it, and it stands before the others |
| Drag a tab | Onto another group's tabs or middle: moved there; onto the left, right, top or bottom of a note: split there. A note dragged from the list opens there the same way |
| The edge between two splits | Drag it to size them (kept); a double-click gives them equal room |
| Kept | The tabs and splits are kept on this device and open again with the view |
| A small screen | Only the focused tab shows |

### Tasks

Write `- [ ] Ink page 4` in any note and it is a task: the Tasks page gathers them from every note and kanban, by when they are due.

Add a task in plain words and see it read as you type: its day, time, priority and repeat.

![The Tasks page on Today: the tasks gathered from the notes, and in the box at the top Ink page 5 fri 9am !high every week, read as a day, a time, a high priority and a weekly repeat](docs/screenshots/tasks.webp)

| Do this | What you get |
| --- | --- |
| Type in the box at the top: `Ink page 4 fri 9am !high every week` | A task in the inbox note (Settings > Notes > **Inbox note**), on Friday, with an alarm at 9:00, high priority, repeating weekly. What it read shows under the box as you type |
| Words it reads | A day (`today`, `tomorrow`, `fri`, `next week`, `in 3 days`, `dec 24`, `2026-12-24`), a time (`9am`, `14:30`, `at 5pm`), a priority (`!high`, `!med`, `!low`, `!!!`), a repeat (`every day`, `every 2 weeks`, `every weekday`). `sun`, `sat`, `wed` and `mon` are days only after `on`, `next` or `this` ("Paint the sun study" has no day) |
| With a tag chosen | A task typed in the box gets that `#tag`, so it stays in the list |
| Today, Upcoming, Anytime, All, Done | What is due today and late, every later day, the tasks with no day, all, and what was done (by the day it was ticked) |
| Click a task | Opens it: its title, tags, day, reminder, priority, state and repeat, saved as you change them; **Open note**; **Delete** |
| Tick its box | Done, with today's date (`✅ 2026-12-14`) written in its note; a repeating task adds its next one above it |
| Its **⋯** | Today, Tomorrow, Next week or No day; a reminder at a time; its priority; Doing; Open note; Delete |
| A tag | Shows only the tasks with that `#tag` |
| **Ctrl+click** (⌘ on a Mac) a task | Selects it (again: lets it go); **Shift+click** selects the tasks between; **Ctrl+A** every task listed; **Esc** lets them go |
| The bar over selected tasks | **Done**, **To do**, **Day** (Today, Tomorrow, Next week, a day of your choice, No day), **Priority**, **Delete** (asks first; also the Delete key), for all of them at once, each note written once |

Tasks are written as the Obsidian Tasks plugin writes them (`📅` due, `⏳` scheduled, `🛫` start, `✅` done, `🔁` repeat, `⏫ 🔼 🔽` priority), so the same notes work in both; a reminder is `⏰ 2026-12-14 09:00`. What other apps write is kept as written: their own states (`[>]`, `[!]`), `🔺` and `⏬`, `➕ ❌ 🆔 ⛔ 🏁`, a repeat `when done` (counted from the day it is ticked), and tasks inside quotes and callouts (`> - [ ]`).

### Kanban

Track a project's pages from sketch to ink: a kanban is a note of columns and cards, in the Obsidian Kanban format: each column a panel with its cards inside it and two add buttons under it.

Track a book's pages from sketch to ink on a kanban made of a note.

![A kanban of a picture book's pages in four columns, Sketch, Pencils, Ink and Done, its cards with tags, two of them coloured and with a line of text](docs/screenshots/kanban.webp)

Open a card to write what it needs: its title, its text, its tags and a colour.

![A kanban card open: its title Page 4, its text written in the notes editor, its tag and its colour](docs/screenshots/kanban-card.webp)

| Do this | What you get |
| --- | --- |
| **New kanban** | A kanban with To do, Doing and Done |
| Hold and drag a card | A tilted copy follows the pointer and a faded one shows where it will land, the others making room; let go to move it there (Escape puts it back). While dragging, **Drop here to delete** shows under the columns; near an edge the board scrolls |
| Click a card's title | Rename it in place (Enter or Escape keeps it; on the last card of a column, Enter starts a new card under it) |
| A card's ✎ | Opens it: its **Title**, its **Content** (written in the notes editor, with its toolbar; drawn on the card as a note draws it), its **Tags**, its **Day** and **Reminder**, and its **Colour** (**None** or one of eight). What you change is saved as you change it; **Close** or Escape ends it; **Delete**. Drag the window's corner or its content box's to size them (kept on this device) |
| A card's day | Shows on the card, with its reminder, as the Tasks page shows a task's; a card ticked counts as done |
| A long card | Cut with a fade, and **Show all** under it (**Show less** folds it again) |
| **Alt+arrows** on a card | Up and down in its column, left and right to the next column; Enter opens it |
| A kanban's **⋯** in the sidebar (or a right click) | **Rename**, **Duplicate**, **Export**, **Import kanban**, **Open as text**, **Show in Library**, **Delete** (asked first). A kanban's name is its title, written in its note; **Rename** changes that, never its file's name (`kanban-<date>-<time>.md`) |
| **Ctrl+click** (⌘ on a Mac) a card | Selects it (again: lets it go); **Shift+click** selects the cards between; **Ctrl+A** every card shown; a column's **⋯**, **Select cards**, all of its own; **Esc** lets them go |
| The bar over selected cards | **Move** (to the end of a column, or to another kanban), **Colour**, **Delete** (asks first; also the Delete key), for all of them, one undo each. One of them dragged takes the others with it |
| **Ctrl+click** (⌘ on a Mac) a kanban in the sidebar | Selects it; **Shift+click** the ones between, **Ctrl+A** all of them; **Delete** in the bar over them (or the Delete key, or a right click) deletes them together, asked first, and one undo brings them back |
| The two buttons under a column | Add a card at its top or at its end, written in place: Enter adds it and starts the next, Escape stops (`#tags` in it are its tags; a `#` and digits only, as in `Comic strip #01`, stays in its title, as in notes) |
| Click a column's name | Rename it in place (Enter or Escape keeps it) |
| **+** after the last column | Adds a column, its name written in place |
| Hold and drag a column's head | Moves the column; the others make room where it will land |
| Drag a column's edge | Sizes it (a double-click gives it its own width back); kept on this device |
| A column's ✎ | Its title and colour (a colour fills its head; a card's fills the card, its words dark or light to be read) |
| A column's **⋯** (or a right click on its head) | Rename, move it left or right, delete it |
| Move to another kanban | Drag a card or a column onto another kanban in the sidebar, or **Move to** in a card's window, or **Move to kanban** in a column's **⋯**: it goes to that kanban's column of the same name, else (a card) its first column, else (a column) after its columns |
| A tag above the columns | Shows only the cards with that `#tag` (several: every one; again: all); a card added then gets them too. The tags stay on one row, scrolled sideways with the wheel |
| **Titles only** | Each card's title alone, without its content and tags |
| **Text** | The kanban's Markdown, in the notes editor |
| **Import** (beside its title) | A kanban file (the kinds Import kanban reads) added to the kanban shown: its cards go to the end of the column of the same name, and its other columns come after; no kanban is made, and Undo takes it back |
| **Export** (beside its title, or a kanban's **⋯**) | That kanban, as **Kanban JSON** (`.json`, which CryptPad's kanban imports) or as its note (`.md`), the file named by the kanban's title |
| **Import kanban** (a kanban's **⋯**, or the page with no kanban yet) | A kanban from CryptPad (its exported `.json`), from Trello (its `.json`), or a kanban note (`.md`), made a kanban note: columns, cards, their content, tags and colours. A `.json` holds no title, so its file's name is the kanban's; a kanban note keeps its own |

A card is a card, not a task: it is not listed on the Tasks page nor shown on the calendar (a task belongs in a note). A card's day written by Obsidian's Kanban (`@{2026-12-20}`, `@@{09:30}`) is read and written back the same way. Every change shows at once and is saved behind it. A colour is kept in the file as a comment no Markdown app shows. A kanban opens as a kanban in the library's viewer and beside a canvas too.

### Calendar

See the month's classes, deadlines and journal days together: events come from calendar files (`.ics`), and tasks with a day and day notes show with them.

See the month's classes, deadlines and the tasks with a day in one calendar.

![The calendar's month: a weekly life drawing class, a colour class, the day the pages go to the editor, and the tasks with a day beside them](docs/screenshots/calendar.webp)

| Do this | What you get |
| --- | --- |
| **Month**, **Week**, **Agenda** | The month; the week of the chosen day, everything on each day; or the next 60 days that hold something, as lists. The arrows go by a month, a week or 30 days; **Today** comes back |
| Click a day | Its list beside the month: events, tasks, its day note, a box to add a task to that day (into the day's note, made if needed) |
| The arrow keys on a day | Go from day to day (up and down by a week), **Home** and **End** to the week's ends, **Page Up** and **Page Down** by a month; **Enter** opens the day's note |
| Double-click a day, or **Event** | A new event: title, start and end, all day or times, repeat, reminder, calendar, place, notes. With no calendar yet, saving makes one with the event in it |
| Drag an event or a task to another day | It moves there (a repeating event moves every time it happens). On a touch screen, hold it a moment, then move it |
| An event of several days | One bar across its days |
| Delete a repeating event | Asks: **Only** that day, or **Every time** |
| A repeating task | Its later days show faded with 🔁 (ticked on its own day) |
| **Repeat** in an event | Never, every day, weekday, week, month, the same weekday of the month ("Every 2nd Tuesday", "Every last Friday") or year |
| Drag a task from **No day yet** onto a day | It is due that day |
| A calendar's box | Shows or hides its events |
| A calendar's **⋯** | **Rename** it, give its events another **Colour**, or **Delete** it (asked first) |
| The note mark on a day | Opens that day's note |
| **New calendar** | A `.ics` file in the library, in its own colour |

A calendar is a standard `.ics` file: one exported from another calendar app opens here, and one made here opens in them. Times written for a time zone show in the computer's own time (and are written back as the same moment); one time of a series changed in another app shows on its new day. A `.ics` file opens as its month in the library's viewer and beside a canvas.

### Alarms

A task's reminder (`⏰`) and an event's reminder ring while the app is open. A new event rings at its start unless its **Reminder** is set to *None*.

Let a task's reminder ring while the app is open, and snooze it or open the task.

![An alarm ringing as a notice in the corner of the Notes view, with its task and the buttons to snooze it or close it](docs/screenshots/alarm.webp)

| | |
| --- | --- |
| The alarm | A notice that stays until answered: **Snooze** (5 minutes to tomorrow), **Done** (ticks the task), **Open** (a task's note, or an event's day in the calendar), or dismiss. A short chime plays (**Alarm sound**) |
| On time | An alarm rings on its minute |
| Snoozed, then done | A task ticked done (or dropped) while its alarm is snoozed: the alarm will not ring again, and a notice says so |
| Missed | Alarms of the last day that rang while the app was closed ring when it opens, marked *Missed* |
| **Run in background** (desktop app, Settings > Notes) | Closing the window only minimizes it, so alarms still ring; **Quit** in the File menu (Alt shows it) ends the app. Off at first |
| Outside the window | **Desktop alarms** (Settings > Notes, on at first): the system's notification in the desktop app; the browser's notification in the browser (it asks once, when an event with a reminder is saved) |

---

## Exporting and sharing

Copy to other apps, export a page, a picture or selected shapes and get what you see, or let others on your network look at the workspace.

| Section | What is in it |
| --- | --- |
| [Copying to other apps](#copying-to-other-apps) | The system clipboard, pasting back |
| [Export…](#export) | PNG, WebP, JPEG, SVG and PDF at any size |
| [For the printer, and as a film](#for-the-printer-and-as-a-film) | A PDF with bleed and crop marks; how a sheet is built up, as a video |
| [What you export is what you see](#what-you-export-is-what-you-see) | Colours, inks, the one SVG exception |
| [Sharing on the local network](#sharing-on-the-local-network) | Guests in a browser or the desktop app, a folder for file managers |

### Copying to other apps

`Ctrl/⌘+C` keeps the real objects for pasting back here, and also puts a PNG picture on the system clipboard, with the SVG beside it for vector shapes and SVG files, where the browser allows it. Which it takes is up to the program you paste into. In the desktop app the real files go too, of any kind and any number, for a program that takes files (a cropped, flipped or adjusted picture goes as its PNG alone, or among several as a new file; each shape or group is an SVG file of its own).

| You copy | The PNG is |
| --- | --- |
| Shapes | The shapes as drawn (their SVG text is a separate command, *Copy the selection as SVG*, in the right-click menu) |
| A picture | One PNG at full size, as it looks with its crop, flip and adjustments |
| A GIF or video | The frame it shows |
| A shape with a picture or objects fill, or anything mixed | It as drawn, at most 1024 px on the long side |

| | |
| --- | --- |
| The picture alone | It goes with no text beside it (an app offered both often takes the text). Copied texts carry their words too |
| A hidden item | Leaves the clipboard after 30 seconds, or the time set in Settings > Privacy (0 keeps it), and on locking or closing. Something copied since is left alone; a clipboard history of your system may keep its own copy |
| `Ctrl/⌘+X` | Puts the text only (the shape is gone before a picture could be drawn) |
| In a browser | Browsers cannot put files on the clipboard, so there a file goes as its picture or its name, and audio or a PDF stays in canvast |

**Pasting back in canvast** brings the objects back exactly as they were (links, masks, crop, adjustments, their places relative to each other), under the pointer, as long as nothing else was copied in between.

| You paste | What happens |
| --- | --- |
| What was copied here | The objects; shapes and texts come back even from another tab; a picture or GIF only while this window keeps the focus (after switching windows it comes back as a new picture; see [Limitations](#limitations)) |
| An SVG | Shapes |
| An image | A picture |
| A CSS colour or gradient | The fill of the selected shapes |
| Any other words | A new text under the pointer (a long one wrapped) |
| Into a text field, the notes editor, a dialog or a menu | It stays there: nothing is imported or placed |
| A middle click | Ending a pan with the middle button never pastes, on Linux too, where a middle click is a system paste |

### Export…

**Export…** (the Export menu of the Actions bar, or the command palette) works on a sheet, a picture or selected shapes.

Export a page at print size, as PNG, WebP, JPEG or PDF.

![The Export dialog for a page of four studies: a large preview, the format, the size, the background and the name, with the file it makes listed under it, and More options](docs/screenshots/export.webp)

Export several pictures at once: leave some out, name the files by a pattern, and add a 2× copy of each.

![Export with four colour studies selected, in More options: three ticked and one left out, faded to grey, the title counting only what goes, the file names made from the pattern ###-{name} (001-, 002-…) listed under it with their @2x copies](docs/screenshots/export-each.webp)

| Choice | What it does |
| --- | --- |
| Two parts | First what most exports need: a large preview, the format, the size, the background and the name, with the file it makes listed under it. **More options** holds the rest (saved settings, the size of each, print resolution, padding, name patterns, the ZIP's name, extra copies); its button names those that are set, and it stays open or closed as you left it |
| Size | From the shape: a width or height in px, in, cm or mm, a size it is made for (A4, Full HD, a story, the picture's own pixels), or 1× to 4× its size on screen. **Print resolution** (72–600 ppi, in More options) matters only for sizes in inches, cm or mm and for PDF; a file in px only records it |
| Padding | Room around it, in px of the file or % of its longer side, in every format |
| Formats | PNG, WebP, JPEG, SVG and PDF. What is on a sheet that clips is cut to the sheet in every format. PNG, JPEG and WebP carry their resolution |
| Background | Transparent, white, black, the canvas colour, or any colour |
| Saved settings | *Save these settings…* keeps the choices (format, quality, background, padding, resolution, size, name pattern, size rule, extra copies) as a saved style; choose one from *Saved settings*, update it there, or manage them in the Styles panel |
| Again | It opens as you last exported that sheet or selection on this device; *Export again* in the Export menu does it with no dialog. `Enter` exports as last time, `Ctrl+C` copies |
| Result | Download it, copy it, or keep it in the library. One file downloads as itself, several as one ZIP. Copy takes one picture: when it cannot, it is greyed and says why beside it |
| Several objects | Selected sheets, or with *Separate files* any selected objects (pictures at their own pixels). A balloon and its text are one object, and a connector is none. Otherwise a selection is one picture |
| What goes | Each item has a tick: click an item anywhere to leave it out (it fades to grey, loses its number and says *Left out*; the title counts only what goes, "Export 3 of 4 objects") or bring it back; `Ctrl`+click (`⌘` on a Mac) several, `Shift`+click to set a whole run like the last one clicked, or use *All* and *None*. `Space` on an item ticks or unticks it, `Delete` leaves it out. Reorder them with the arrows or by dragging |
| Large preview | For several items, a double-click on one shows it large with its file's size; a click or `Esc` goes back to the list |
| Output | For several items: *Separate files* (one ZIP), *PDF pages* (one PDF, a page for each, in the order shown) or *One picture* (all of them together) |
| Size of each | For several objects: *Same width*, *Same height*, *Longest side*, or *Scale* (1× to 4× each one's size on the canvas, so big objects stay bigger) |
| Names | A name pattern, the same as the Library's Rename: `###` (the number, as many digits as `#`, from *Starting with*; `{n}` is `##`), `{name}` (without its file's extension; click an item's name to give it another), `{date}` or `{date:YYYYMMDD}` (today or a day you set, see [Rename](#rename)), and Export's own `{w}` `{h}` (pixels), `{canvas}`, `{format}`. The files it makes are listed under it before you export; two alike get `-2`. The ZIP or PDF has its own name |
| Name patterns | *Name pattern* in More options: built-in patterns, yours, and *Save this pattern…*; the buttons under it (*Name*, *Number*, *Date*, *Width* …) put a part in where the cursor is. They are saved styles, managed in the Styles panel, and go with the workspace's backups. Settings > Saving to the library sets the pattern and the size rule a new export starts with |
| Also save | Extra copies of each file: *@2x* and *@3x* (twice and three times as big, named `…@2x.png`), and *SVG copy* beside each picture when it is vectors (not offered when the format is SVG or PDF) |
| Vectors | Plain shapes are true vectors in PDF and SVG; masks are SVG masks; picture and pattern fills are embedded pictures clipped to the shape |

### For the printer, and as a film

Send a poster to a print shop, or show how a drawing came together. Select one sheet, then **Export** in the Actions bar; both files go into the library.

Send a comic page to a print shop: one sheet exported as a PDF with bleed and crop marks.

![A comic page made with the Panel tool and lettered with every kind of balloon, selected with the Export menu open on Export for print and Film a drawing](docs/screenshots/print-export.webp)

Show how a page came together: the sheet filmed as it is built up, panel by panel.

![A comic page's sheet and, beside it, the film made of it: the video placed on the canvas, its player half way through, part of the page built so far](docs/screenshots/film.webp)

| | |
| --- | --- |
| **Export for print** | A PDF page 210 mm wide at 300 dpi, with 3 mm of bleed (the sheet's own edge, mirrored) and crop marks at its corners. It says which main colours will print duller than on the screen |
| **Film a drawing** | A video of about twelve seconds (WebM): the sheet empty, then its items laid one after another from the back to the front |

### What you export is what you see

| | |
| --- | --- |
| Colours, widths and shapes | The ones stored in the document; the theme never changes them, on the canvas or in an export |
| Ink | The default ink is chosen when an object is made and stored with it (see [Shapes](#shapes)) |
| **SVG has no angular gradient** | The one exception: an SVG then holds a picture of it (a PNG up to 384 px a side, cut to the shape) plus the real gradient, which canvast reads back (so *Make vector copy* or pasting the SVG gives it back editable; other programs show the picture). The Export dialog and the SVG saves warn about it |

### Sharing on the local network

The desktop app can let others on the same network look at the open workspace, in a browser or in their own desktop app (guests), and open its library as a folder in a file manager (the folder). Each is turned on by itself, and *Settings > Sharing* groups them: Guests, Folder for file managers, then Both (starting with the app, the activity).

Show a project on a tablet on the same network, read-only, without copying it there.

![Settings, Sharing in the desktop app: sharing the workspace on the local network, its address, code and the devices allowed](docs/screenshots/sharing.webp)

| Step | On the computer that shares | On the guest's |
| --- | --- | --- |
| 1 | *Settings > Sharing*: turn on **Share with guests**. It shows an address, a six-digit code and a fingerprint | Open the address in a browser (it warns once about the certificate), or in the desktop app: *Switch workspace > Join shared workspace…* (computers sharing on the network are listed) |
| 2 | | Type the code |
| 3 | You are asked *Let … see this workspace?*: **Allow** | The workspace opens, read-only |

| Guests | |
| --- | --- |
| **What they see** | Every board, canvas and library item, live as you change them, read a part at a time (a big video plays from the middle without the rest) |
| **Follow the host** | In a guest's read-only bar: it goes where you are, on your canvas, as you move; moving the view yourself stops it |
| **Hidden items** | Only with **Share hidden items too**. Their files go out encrypted, as they are in the folder; a guest needs your Hidden password, and its own browser or app opens them. Your computer never decrypts them for a guest |
| **Allowed devices** | Listed in *Settings > Sharing*, with whether each is connected; **Remove** stops one at once. Sharing is off at every start of the app |
| **The code and the folder's password** | Stay the same across starts, until you click **New code**, **New password** or **Set a password…** (at least 8 characters). Devices already allowed stay allowed. Five wrong codes in a row pause pairing for a minute |
| **The desktop app as a guest** | Checks the fingerprint the first time (compare it with the sharing computer's *Settings > Sharing*) and then accepts only that certificate |
| **Share on start** | Off by default. The hidden items are never shared at a start: you turn that on yourself each time |
| **Activity** | *Settings > Sharing* lists what happened (devices allowed or refused, wrong codes, connected and left, the folder's sign-ins and files opened, with time and address) and the apps using the folder; **Open log file** shows all of it (a file in the app's own settings folder, the latest megabyte and one older file). **Keep log** says how long: until canvast closes (at first), or 1, 7 or 30 days; what is older is deleted by itself. **Off** writes nothing down and deletes what was kept. A hidden item's name is never in it |

| A folder for file managers | |
| --- | --- |
| **Turning it on** | Its own switch (**Share the folder**): guests, the folder or both can be on. *Settings > Sharing* shows `davs://127.0.0.1:<port>/dav/` and a password (kept until you change it); **Open in the file manager** opens it (Dolphin, Nautilus and others read WebDAV) |
| **What it holds** | *Library*: your library's files in their folders, read-only. While the Hidden items are open here, a *Hidden* folder holds them too (on this computer, and for a device whose login may see them), each decrypted only as it is read. While they are locked, it holds one note saying so; open them here, then refresh the folder |
| **Another device** | Uses the `https://<address>:<port>/dav/` Settings lists for it (as a WebDAV server; Linux file managers write it `davs://…`), with the same password: Dolphin, Nautilus and most file managers on Linux; macOS Finder's *Connect to Server*; on Android, a file app's WebDAV server, such as X-plore's *Web storage*. It accepts the certificate once |
| **Logins** | The shared password only reads (it can be turned off). **Add a device…** gives a device its own user name and password, a name you choose (renamed any time) and its own rights, each a switch: **Add** (on at first), **Edit**, **Move and rename**, **Delete** (into the workspace's `.trash`), **See hidden items** (while they are open here, decrypted on this computer and sent to that device over the encrypted connection). A device's user name signs in with its own password only, never the shared one; a refused sign-in is in the activity with the user name tried. What a device adds or changes is taken in by the app as any file changed in the workspace folder. **Remove** stops its login at once |

⚠️ Anyone on your network with a password can read what is shared (hidden items too, when you share them), and their device may keep copies or thumbnails of what it opened. Stop sharing when you are done.

---

## The endless canvas

There is no edge and no zoom limit, in either direction. A line drawn at one scale stays sharp at any other, and what you drew a thousand zoom levels ago is still there when you come back.

Go anywhere on one canvas: the showcase's Solar System at home.

![The showcase canvas at home: the Solar System, with the title canvast and its two lines](docs/screenshots/hero.webp)

| Section | What is in it |
| --- | --- |
| [Moving around](#moving-around) | Zoom, pan, return, jump to a level |
| [Boards and canvases](#boards-and-canvases) | The board and canvas menu |
| [Bookmarks and tours](#bookmarks-and-tours) | Saved places, played as a tour |
| [Search on the canvas](#search-on-the-canvas) | By name, tag or bookmark, with keywords; saved searches |
| [Stepping from object to object](#stepping-from-object-to-object) | `W` `A` `S` `D` and `F` |
| [Camera travel](#camera-travel) | How the view gets to a far place |
| [Try the showcase: powers of two](#try-the-showcase-powers-of-two) | A million and one thousand zoom levels on one canvas |

### Moving around

Check a drawing with fresh eyes: the view turned, mirrored and in greys, the drawing itself unchanged.

![Sketch seen with the view turned a step, mirrored and in greys](docs/screenshots/view-turn.webp)

| To | Use |
| --- | --- |
| Zoom | The wheel, a trackpad pinch, `+` and `−` (`Shift` for a 4× step), or the on-screen buttons. The point under the pointer (or between your fingers) stays where it is |
| Pan | The middle button, `Space`+drag, the Hand tool (`H`), two fingers, `Shift`+wheel or the arrow keys |
| Pan or zoom, not both | A pan with a pen or a mouse only pans until it is lifted: the wheel, or a second pen or mouse pointer, zooms nothing meanwhile. A turn of the wheel stays what it began as (a pan with `Shift`, or a zoom) until it pauses. Two fingers on a touch screen still pan and zoom together |
| A clean picture while it moves | While the view pans or zooms, the hover outline, the object names, the selection's outlines and handles, the selection's chips and its Actions bar step aside, at the top or docked at the bottom too, with a chip's options closed; they come back as soon as it rests. The selection itself stays |
| Pan while dragging objects | With the pointer near an edge of the view the view pans too, the nearer the edge the faster, and keeps panning while the pointer rests there; what you drag follows the pointer. **Pan while dragging** (Settings > Navigation) turns this off, and **Drag pan speed** sets how fast |
| Go back to the start | `0`, `Home` or the house button |
| Turn, mirror, greys | `<` and `>` turn the view by 15°, `Shift+M` mirrors it to check a drawing, `Shift+N` sets it straight; two fingers turn it too. **View in greys** shows the lights and darks alone. All of them are in the **Turn and mirror** button of the view controls, and nothing on the canvas changes |
| Walk back and forth | *Previous view* and *Next view* (`Alt+Shift+←`, `Alt+Shift+→`) go through where you have been; the dice button takes you to a random empty place |
| Jump to a level | Click the zoom in the info bar and type it (`3000`, `2^-500`, `10^900`). One jump can travel up to 2^50 levels |
| Know where you are | A hierarchical grid, the axes and the position in the info bar show it, even very deep |

### Boards and canvases

The board and canvas menu (the name at the top left) switches between them, and holds their commands.

Keep a project's boards and canvases in one place and jump between them.

![The board and canvas menu: the workspace at the top with Rename and its ⋯, then a Picture book board with Cover, Spread 1 and Spread 2, and a References board with Value studies and Colour studies](docs/screenshots/switcher.webp)

| | |
| --- | --- |
| Finding one | It and *Place on…* have a search field, *Find a board or canvas* |
| Many boards | With more than four, each is folded to its name except the open one (click a name to unfold it) |
| The workspace | Its row at the top (Workspace > Board > Canvas): its name, **Rename**, and its ⋯: **Back up workspace**, **Export as ZIP**, **Import .canvast/ZIP…**, and in the desktop app **Switch workspace…** |
| Points in time | **Keep a point** in a canvas's ⋯ keeps it as it is now, on a board of its own (*Points in time*), named by the canvas and the time. **Go back to** there makes a canvas of it again; the one you were on stays |
| Commands | New, rename, duplicate, move or delete a board or a canvas, **Export as .canvast** or **Export as ZIP**, from their ⋯ menus |

### Bookmarks and tours

A bookmark saves a place and a zoom, with a small picture of it, in the **Bookmarks** panel.

Play a canvas's bookmarks as a tour, for a talk or a review.

![A tour of the showcase's bookmarks, in the light theme: the bookmark list and the tour's bar at the bottom](docs/screenshots/tour.webp)

Bookmark each study on a long reference canvas to go back to it in one click.

![The Bookmarks panel listing four bookmarks of a canvas of studies, each named with its study's title and with its picture](docs/screenshots/bookmarks.webp)

| Feature | How |
| --- | --- |
| **Add** | *Add bookmark* saves the view as it is; the check-mark button saves one that brings the selected objects into view (the camera stays where it is) |
| **Change** | Rename, update, move or delete one from its ⋯ menu, or drag a card to reorder the list |
| **Go** | `Alt+1`…`Alt+9` go to the first nine; `]` and `[` to the next and previous (changeable in Shortcuts). Getting there is a glide; a far one zooms out from here and in to there (see [Camera travel](#camera-travel)) |
| **Tour** | *Play bookmark tour*: they play in list order, the bars fade, `→` and `←` step, `Esc` ends it. With *Tour stop wait* (Settings) it moves on by itself. The tour has its own travel speed |

### Search on the canvas

**Search** (`Ctrl+F`) finds objects on the canvas by name, tag or bookmark.

Find the studies tagged #sketch on a busy canvas.

![Search on the canvas for #sketch, the tagged sketches found](docs/screenshots/canvas-search.webp)

| Write | Finds |
| --- | --- |
| Words | Names, tags and bookmarks, combined with space or `AND`, `OR`, `XOR`, `NOT`, parentheses and `"phrases"` |
| `/`, `#`, `@` at the start | Names only, tags only, bookmarks only |
| `kind:` | picture, video, gif, audio, note (a note's card), text, stroke, shape, sheet |
| `group:name`, `in:name` | In a group of that name, on a sheet of that name |
| `fill:red`, `stroke:#2563eb`, `colour:` | The colour of the fill, of the outline, or either |
| `is:` | locked, masked, offscreen, tagged, named, rotated, grouped |

Searches that found something are remembered, and a help card lists the syntax.

#### Saved searches

The save button in the search box keeps the search typed (pressed while it is saved; click it again to remove it).

Keep a search you repeat and run it again in one click.

![The Library's sidebar with two saved searches, #study/value chosen: the value studies listed, the search box showing it pressed](docs/screenshots/saved-searches.webp)

| | |
| --- | --- |
| Finding them | With the box empty, the eight used last are listed above the recent ones, with how many more there are; while typing, the saved searches that hold the words typed are offered, so a long list is found by typing. The search box lists them newest first |
| Where they are kept | The canvas search and the library search each keep their own list (up to 200 each), in the workspace (its folder, on desktop), and they travel in a workspace backup with the other settings. With the Hidden items open, the library keeps a separate list on this device only |
| In the Library | A saved search also keeps its layout, columns and sort, in the same list; *Update* in its ⋯ in the sidebar gives it the ones shown now. In the sidebar each row shows how many items it finds (not in a library listed a page at a time) and opens with the look it was saved with (its tooltip says grid or list); its ⋯ renames it (a name of its own, its words stay what it searches for), updates its look, moves it up or down (in your order), or deletes it. In your order a row can also be dragged to its place among the others. The sort button in the section's head lists them in your order, A to Z, Z to A, or the most found first. A new one goes last |

### Stepping from object to object

| Key | What it does |
| --- | --- |
| `W` `A` `S` `D` | Step to the next object: the nearest in view (when you are zoomed in on an object and nothing is near enough on the screen, the nearest of its size that way, however far), the nearest anywhere, by layer or by name A to Z (each either among the objects in the window or among all of them; `W` and `A` go back, `S` and `D` on). On arriving, focus on the object or keep the zoom (Settings > Navigation) |
| On sheets | A step stays at the level of what is selected: from a sheet to the next sheet (taken with what is on it, as a click takes it), and from something on a sheet to the next thing on that sheet (`Enter` goes onto a sheet, `Shift+Enter` back) |
| `F` | Brings the selection into view; press it again to fit everything, a third time to go back to the selection |

### Camera travel

**Camera travel** (Settings > Navigation) is how the view gets to a bookmark or a previous view.

| Style | What it does |
| --- | --- |
| *Fly* | One continuous path. When one place is in view of the other (nested views, a bookmark you can see), it is one zoom in or out at any depth. Farther apart, up to 20,000 zoom levels away, it zooms out until both places are about a view apart, crosses over and zooms in, so you see the way |
| *Glide near only* | Flies to near places and cuts to far ones |
| *Cut* | Always arrives at once |

| | |
| --- | --- |
| Timing | The time can grow with the distance (up to *Longest trip*) or stay fixed; *Travel time (base)* sets a short trip's length. Easing is smooth, linear or ease-out. A key or a drag ends the glide |
| Very far trips | More than a view apart and over 20,000 levels away: it zooms out 24 levels from here and in to there, with a brief dip to dark at the switch (*Fade at the switch*, on by default) |
| Reduced motion | With Animation set to None the view always cuts. When the system asks for reduced motion the view cuts too and says so once, unless *Follow reduced motion* is off |

### Try the showcase: powers of two

[`showcase.canvast`](showcase.canvast) is a journey through **one million and one thousand zoom levels** on a single canvas. Each scene is hidden inside a speck of the one above it, so you can get from one end to the other with nothing but the mouse wheel:

Zoom in past any limit: one million levels below home, everything still works.

![A heart one million zoom levels below the Solar System, with the title One million zoom levels](docs/screenshots/deep-zoom.webp)

Zoom out as far as in: the multiverse a thousand levels above.

![The multiverse, a thousand zoom levels above the Solar System: bubbles of universes, ours marked](docs/screenshots/zoom-out.webp)

| Out (zoom out from home) | In (zoom into Earth) |
| --- | --- |
| The Solar System (home, level 0) | Earth, the Moon and a rocket (+5) |
| The heliosphere and the Voyager probes (−9) | An island with a reef and two boats (+12) |
| The Sun's neighbourhood, every star within 20 light years (−18) | A tree, seen from above (+19) |
| The Milky Way, with *You are here* (−27) | A leaf, its veins and pores (+25) |
| The Local Group: Andromeda, Triangulum, the Magellanic Clouds (−32) | Plant cells and their nuclei (+32) |
| The observable universe and its cosmic web (−40) | DNA (+40), a carbon atom (+47), its nucleus (+54) |
| Other universes, **1,000 levels up** | Inside a proton (+60), the Planck length (+116) |
| | Universes again at **+1,000**, and a last scene **one million levels down** |

To open it: click the save indicator at the bottom left, choose **Import .canvast/ZIP…** and choose the file (or drop it on the page). Open the canvas *Powers of two*, then either scroll, or open **Bookmarks** and click **Play bookmark tour** (`→` and `←` step through its 19 stops).

How the showcase and its pictures are made is in [Releasing and project scripts](#releasing-and-project-scripts).

---

## Your workspace and data

| Section | What is in it |
| --- | --- |
| [Saving](#saving) | Saved as you work, verified |
| [Several tabs](#several-tabs) | One tab edits, the others follow |
| [Backups](#backups) | `.canvast` files of everything, or of what you choose |
| [What can delete data](#what-can-delete-data) | The only actions that remove anything |
| [Where the data lives](#where-the-data-lives) | The browser's storage, or a folder |
| [The workspace folder (desktop app)](#the-workspace-folder-desktop-app) | Your workspace as ordinary files |
| [canvast tools: without the app](#canvast-tools-without-the-app) | Decrypt, encrypt and share with Node.js alone |

### Saving

See that the work is saved and verified, how much space it takes, and make a backup.

![Settings, Storage: the space used, the saving state, and the backup buttons](docs/screenshots/storage.webp)

| | |
| --- | --- |
| When | Every change is saved automatically within a fraction of a second, with the camera. Only the objects that changed are written, in one atomic transaction, then read back to check |
| The indicator | Shows *Unsaved changes… → Saving… → Saved → Saved (verified)*. Click it to open **Settings > Storage**: space used, whether the browser keeps the data, the library folder, how saving is going (and this tab's role) and backups |
| Reloading | Restores the canvas and the view |
| The desktop app | The workspace folder follows these saves (see [The workspace folder](#the-workspace-folder-desktop-app)) |
| No storage | If storage cannot be opened, canvast keeps working in memory and says so |

### Several tabs

The first tab to open a workspace edits it. Other tabs are read-only, follow its changes live, and offer **Take over**. A stale tab can never overwrite newer data; its save is rejected and reported.

A second tab on the same workspace follows the first and can take over.

![A second tab on the same canvas, read-only, offering Take over](docs/screenshots/take-over.webp)

### Backups

A backup is one `.canvast` file: a standard, uncompressed ZIP you can open with any unzip tool (do not re-compress it). Backups made in one browser import into another (tested between Chromium and Firefox), and between the browser and the desktop app either way. The browser does not say whether a download finished, so keep your backups somewhere safe.

| Kind | What it holds |
| --- | --- |
| **Back up workspace** (Settings > Storage, or the workspace's ⋯ at the top of the board and canvas menu) | Every board, canvas, object and view, plus every file once, and your settings (the workspace's and this device's: theme, shortcuts, panel layout). When you import it, only the settings this device has not set itself are restored; the ones you changed here are kept, and the import dialog says how many it will restore |
| **Back up changes** | An incremental backup, after the first full one |
| A board, a canvas, a library item | **Export as .canvast** (its ⋯ menu): it alone, with only the files it uses. To keep or share, not a backup |
| **Export as ZIP** | Only the original files, as they are, of a board, a canvas, the selected items or the whole workspace |
| **Advanced export** (Settings > Storage) | Only what you choose (below) |

#### Advanced export

Back up only part of a collection: three studies, ticked.

![Advanced export: a search field, three studies ticked among the items, and the size of what is chosen](docs/screenshots/advanced-export.webp)

| | |
| --- | --- |
| Choosing | Search for items and folders and tick them, or tick *Everything*. A folder brings what is inside it, its folders too. The total size is shown as you choose |
| Hidden items | Asked about first, so their password is asked once |
| *Also the canvases* | Every file a canvas shows goes too |
| *Saved styles* | On by default: the styles and the fonts and pictures they use; custom ratios go either way |
| Limits | A partial backup can only be added, never used to update a workspace, and does not count as the last backup for *Back up changes*. Links in notes to items left out stay as they are and find nothing until those items are there |

#### Importing a backup

**Import .canvast/ZIP…** (or drop a `.canvast` file on the page) verifies every checksum first, asks how to import a workspace backup, shows what it contains and any problems, and only then writes, in a single transaction. Files you already have are not stored twice.

Bring a backup back: update this workspace, or add its boards beside what is here.

![The How to import question over Settings, Storage: Update this workspace, and Add as boards, each with what it does](docs/screenshots/import-choice.webp)

| Choice | What happens |
| --- | --- |
| **Update this workspace** | First when the backup holds this workspace's canvases, or this workspace is empty: this workspace is made as the backup is. Its boards and canvases are matched by their ids and replaced; an item's details (name, tags, favourite, folder, note, properties) are the backup's; the saved styles and the workspace's settings are the backup's. A canvas changed here since your last backup is kept beside, as *(conflict …)*; a canvas this workspace had at its last backup that the backup does not have is put on a board *Not in the backup*, never erased; such an item is deleted (on desktop its file goes to `.trash`) |
| **Add as boards** | Beside what is here; nothing here changes, and an item's details are merged (tags added, a note only filling an empty one) |

**Working elsewhere and coming back:** export a backup at home; elsewhere, import it with *Update* into the browser file or the desktop app (an empty workspace keeps its ids); work; export again; at home import that one with *Update*. Export at home just before leaving, so a change made at home meanwhile is known as one.

| What a backup carries | |
| --- | --- |
| Library folders | Every one, empty ones too, and a hidden one stays hidden (in the browser's backup; the desktop app's are in its sealed key file) |
| Copies (desktop) | A copy of a file elsewhere in the library goes as its first item |
| Older content | Paintings and brush presets in a backup from an older version are left out, and the summary says so |
| Hidden items and passwords | Asked about; by default they stay out (see [Privacy and hidden items](#privacy-and-hidden-items)) |
| Hidden items from the desktop app | Go in **still encrypted**, with their key file: nothing of them is readable in it, and importing it in the desktop app brings them back once the Hidden items are opened with their password |
| Into the browser | It asks their Hidden password when it imports such a backup (stretching it takes a few seconds and about 128 MB of memory there), then brings them in as hidden items in hidden folders of their names; there they are kept as the browser keeps its own hidden items, not encrypted. Without the password they are left out |
| Readable hidden items into the desktop app | Made in a browser with no Hidden password, or by an older version: encrypted by the desktop app in the import itself. It asks for the Hidden password first (the backup's own when it brings one and this workspace has none, else this workspace's, or a new one typed twice), and starts again only when every one is encrypted |
| Hidden items' details | Their date added, tags, note, properties and favourite come too: a backup carries the hidden items' index, sealed with their key, in both apps (a backup from an older version has only their files, names and folders: export it again) |

**Bringing a browser workspace into the desktop app:** export a full backup in the browser and import it in the desktop app. One screen shows the import and how many files are written into the folder; then the app starts again on them and says what was imported, without asking for the workspace password again (it was given before the import).

### What can delete data

Only these remove anything:

Start from scratch, safely: it asks, offers a backup and wants DELETE typed.

![The Delete all data dialog: what will be deleted, the backup offered, and the field for DELETE](docs/screenshots/delete-all.webp)

| Action | What it removes |
| --- | --- |
| Deleting objects | Those objects (undo brings them back) |
| Deleting a canvas or board | It, after a confirmation; this cannot be undone. Pictures placed there stay in the library |
| *Delete…* in the library | An unused file, once undo can no longer need it |
| **Delete all data** (Settings > Storage, *Start from scratch*) | Everything canvast keeps in this browser. It asks first, offers a backup, an export of the files and the library index, and makes you type `DELETE`. Files on your disk (a library folder) stay where they are |

Damaged objects found when loading are skipped and reported, never silently changed.

### Where the data lives

| Version | Where |
| --- | --- |
| Browser version | The IndexedDB database `canvast`, in the browser's storage for local files (the [online copy](#trying-it-online) has its own, for its web address). Moving the HTML file to another folder keeps your data. A different browser, profile or private window starts empty, and clearing the site data deletes it: this is why regular backups matter. The browser's storage has a size limit, so the browser version suits projects rather than very large collections (see [Limitations](#limitations)) |
| Desktop app | A folder you choose ([below](#the-workspace-folder-desktop-app)) |

### The workspace folder (desktop app)

In the desktop app your workspace is a **folder of ordinary files** that you choose, so any sync tool, backup tool or file manager can see it. It works offline and loads nothing from the network.

Keep a project as a plain folder that any sync or backup tool can carry, and switch between projects.

![The desktop app on a workspace folder named Picture book: its References canvas of four studies, and the board and canvas menu with Switch workspace open](docs/screenshots/desktop.webp)

The same workspace on disk, as a file manager shows it:

```
Illustration studio/
  .canvast/
    boards/
      picture_book/cover.cvst, spread_1.cvst
      references/color_studies.cvst
    devices/<device id>.json
    folder.json
    library/index.json, items-00.json … items-ff.json
    library.json
    workspace.json
  library/
    2024/yellow_fruit-color_study-20240703.jpg
    2022/random_sketch-20220819.jpg
    fonts/space_grotesk.ttf
    notes/study_plan.md
```

#### Switching workspaces

*Switch workspace…* is in the board and canvas menu (the workspace's ⋯, at its top), in Settings > Storage and in the command palette, with its choices to open a folder or make a new workspace; the lock screen of a workspace with a password has those two as well, and the workspace stays locked. `Ctrl`+`Shift`+`O` opens a workspace folder.

| | |
| --- | --- |
| The list | The open workspace and the five latest ones whose folders still exist, plus **Open a folder…** (an existing workspace, or any folder to start one in) and **New workspace…** (an empty folder you name). **Clear the recent list** keeps only the open one (no folder is touched) |
| A switch | Writes your last edits into the folder, closes the window and starts the app again on the other folder |
| At start-up | The app opens the last workspace. The first time, or if its folder is gone (moved or deleted), the app opens on an empty canvas with a welcome card over it that offers **Start now** (the workspace *canvast* in your Documents folder, made there the first time, with no folder to choose), **New workspace…**, **Open a folder…**, the recent ones still there, and **Quit**; it says so when the last folder is gone |
| Opening | A start screen shows what is being done. Each step and its time also go to the developer tools' console (`Ctrl`+`Shift`+`I`) |
| One window | A workspace is open in one window at a time: starting it while it is still closing waits for it, and one open in another window is asked about |
| Closing while files are written | When the app is still writing many files into the folder (an import's), closing asks first: *Close anyway* keeps your work safe in the app and writes the rest the next time you open the workspace |
| Window size | Settings > Appearance > **Remember window size** (on by default): the window opens at the size and place it had when it closed, maximized if it was. A place on a screen no longer there is left to the system. Off: the first size each time |

#### The window's frame

Settings > Appearance > **Window frame**: *System* (the default) is the title bar your desktop draws; *Off* has none, for more room.

![Settings, Appearance in the desktop app: Window frame set to Off and Remember window size on](docs/screenshots/window-settings.webp)

| With the frame off | |
| --- | --- |
| The row | Move the pointer to the very top edge and a row comes over the app, with the workspace's name, minimize, maximize and close |
| Moving the window | Drag the row's title, as an app's own title bar (the desktop moves it, on X11 and Wayland alike) |
| When it shows | For a moment at each start, and it goes when the pointer leaves. It stays while the opening, lock and busy screens are up, so the workspace's name and the buttons are always there |
| Applying | At the next start, for every workspace |

#### What is in the folder

| In the folder | What it is |
| --- | --- |
| `.canvast/boards/<board>/` | A board, named after it (lowercase, `_` between words, `-` between parts; `-2` on a clash). Inside the app's own folder, so canvases are not edited by accident |
| `.canvast/boards/<board>/<canvas>.cvst` | A canvas: one JSON file with its objects, frames and bookmarks |
| `library/<folder path>/`, `library/images/`… | The library's files, named after their names in the library: in the folders of their library folders, or when in none, at the top of `library/` or by kind: `images`, `vectors` (svg, eps), `icons` (ico, icns), `art_sources` (psd, kra, xcf, clip, procreate, sai, ai, afphoto, …), `presets` (brushes and swatches: abr, kpp, ase, aco, gpl, …), `3d` (obj, fbx, glb, gltf, stl, blend, …), `video`, `audio`, `fonts`, `notes` (md, markdown, txt, and the rich text notes of older versions, note.html), `documents` (pdf, office files, epub, html, …), `archives` (zip, rar, 7z, tar, gz, …), `other` |
| `.canvast/workspace.json`, `.canvast/library/` | Names, order, styles, the workspace's settings and passwords' kept forms; the library's names, tags, folders, descriptions and properties, in parts so a change rewrites one small file |
| `.canvast/library.json` | A copy of the library in one file, for an older version of the app (kept up to 10,000 items) |
| `.canvast/devices/` | One file per device: its open canvas and cameras |
| `.canvast/folder.json` | This folder's own id, so a new folder at the same place is a new workspace |
| `.hidden/`, `.canvast/hidden.json`, `.canvast/keys/hidden.json` | Hidden items, encrypted, and a spare of their key (see [Hidden items and passwords](#hidden-items-and-passwords)) |
| `.canvast/thumbnails/<hash>.webp`, `.hidden/thumbnails/` | Custom thumbnails uploaded for items, by their SHA-256; hidden ones encrypted, each named so it says nothing of its picture |
| `.trash/` | What canvast deleted, when Settings > Storage says so (the default) |

#### How it saves

| What | How |
| --- | --- |
| **Every edit** | Saved first in the app's own storage on this device, then written to the folder about 2 seconds after editing pauses, and when the window closes |
| **The library on this device** | Its items, names, tags, folders and where each file is: kept in a SQLite database in the app's own data folder (`~/.config/canvast/library-db/`), not in the workspace folder. It is a working copy of the folder's library files, one per workspace folder (not per path: a folder renamed onto the path of another opened before starts its own copy): a new device, or one whose copy was deleted, makes it again from them. Only the parts of the library that changed are read at start-up and written after an edit |
| **Library folders** | Real folders: an item filed in a library folder lives under `library/<folder path>/`; an unfiled one under its kind's folder, and one you put at the top of `library/` stays there. A file is moved or renamed only when you do it to its item in the app (filing or renaming it, renaming or moving its library folder), never by a rule of its own; a file you add, whatever its name holds, stays as it is and where it is. Filing or renaming an item moves its file; the library's undo moves it back; an emptied folder of a renamed or deleted library folder is removed |
| **Deleted files** | Deleting a library item, a canvas or a board moves its file at once to where Settings > Storage says: `.trash/` in the workspace folder (the default: it syncs, and you can put things back), the system trash, or away for good. Undo on a canvas can bring back the picture of an item you deleted, but not its file: the picture shows as missing until you put the file back from `.trash/`. **Empty .trash after** (*Never* by default): 30 days, 90 days or a year after something went into `.trash/`, it is deleted for good when the app starts on this device |
| **Sync tools** | Every file is written whole to a temporary name (`….tmp-…`) and then renamed, so a sync tool never copies a half-written file. You can tell it to ignore `*.tmp-*` (and `.trash/`, if deleted files need not travel between your devices) |
| **Hidden items** | Encrypted into `.hidden/` (see [Hidden items and passwords](#hidden-items-and-passwords)). A readable file put there from outside becomes a hidden item and is encrypted (once the Hidden items are opened); a folder put there becomes a hidden library folder of the same name (with the folders inside it), its files are encrypted and the emptied readable folders are removed |
| **Check library files** | Command palette: every file of the library is read and compared with what the library knows of it; the ones changed or damaged, and the ones gone, are named (hidden items are left out: that needs their key). *Check library files (quick)* only looks that each file is there and has the size the library knows, without reading it: seconds on a big library, but it cannot see a change that keeps the size |
| **A password** | On the workspace, it is asked for wherever its folder is opened from |
| **Safety** | An item whose file is still in the folder is never taken as erased, whatever the library's lists say, so an app stopped mid-write or a sync tool bringing files one by one cannot delete anything |
| **The folder's id** | `.canvast/folder.json`: a new folder made where a deleted one was is a new, empty workspace. Nothing of the deleted one comes back, and its copy on this device is cleared |
| **After a crash or a power cut** | The next start clears what the app left: its own half-written files (`.tmp-` and an id, beside the file; once ten minutes old), readable copies of hidden items opened in another app, and a board or canvas left half moved (`.canvast/moving/`), which goes back where `workspace.json` says, or into `.trash` when that place is taken. Your own files are never touched, whatever their names |

#### The library's files

`.canvast/library/` holds `index.json` (the library folders and the list of parts) and the items in **256 parts**, `items-00.json` to `items-ff.json`, each holding the items whose SHA-256 starts with those two characters, one item per line. Items spread evenly, so each part holds about 1/256 of the library; a part with no items is not written. An edit rewrites only the part its item is in, and a start reads only the parts that changed (this device's database holds the rest):

| Items in the library | Parts | Items per part | Size of a part | All parts |
| --- | --- | --- | --- | --- |
| 3,000 | 256 | ~12 | ~3 KB | ~0.8 MB |
| 100,000 | 256 | ~390 | ~105 KB | ~28 MB |
| 1,000,000 | 256 | ~3,900 | ~1.1 MB | ~275 MB |
| 10,000,000 | 256 | ~39,000 | ~11 MB | ~2.8 GB |

So with a sync tool, an edit uploads one part: a few KB for most libraries, about a megabyte past a million items.

| | |
| --- | --- |
| **Library files** (Settings > Storage, in the Workspace folder card) | Splits it another way for the whole workspace: **16 files** (by one character: a tidier folder for a small library), **256** (the default) or **4,096** (by three: each about 16 times smaller, for a very large library or a slow connection); it shows about how big one file is for this library. Changing it writes every part again once and removes the old ones; the split is kept in `index.json`, so every device follows it. Older versions read only 256: update the app on every device first |
| A copy in one file | A library of up to 10,000 items also has a copy of all of it in `.canvast/library.json` (for older versions of the app) |
| If `.canvast/library/` is deleted | All of it or some parts: your files are not in it (they are in `library/` and `.hidden/`), and hidden items keep their own list (`.canvast/hidden.json`). A missing index or part is never taken to mean its items were deleted. Any device that still has its copy of the library (its database) writes every missing part back the next time it saves, with the names, tags, folders, notes and fields; a library of up to 10,000 items is also read back from `.canvast/library.json`. Only if the folder is gone **and** no device has its copy (a new computer, say) are the tags, notes, fields and favourites of the shown items lost: their files come back from `library/` (named and filed by where they are), hidden items come back whole. A `.canvast` backup keeps all of it |

#### Copies of a file

A file with the same content as an item, put in `library/` by you or another program (another folder, any name), is an item of its own: its own card, name, folder, tags and notes, renamed, moved and deleted on its own, and never removed for being a copy. Its details list the other items with the same file (*Same file as …*, a missing one marked *Missing*); `is:copy` finds them. Empty files (0 bytes) all have the same content, so they are never copies of each other: each one is an item of its own, and none is taken for another moved or renamed. The app itself never makes a second copy: importing a file the library has places the one it has. Placed on a canvas, a copy places its content (as the first item of it). A backup keeps each content once, with the first item's details, not each copy's.

#### Names on disk

| | |
| --- | --- |
| **A file you add** (in a file manager, a sync tool or another app) | Keeps its name and its place exactly as they are, whatever its name holds: `what?.png`, `a:b.txt`, accents and emoji, and also when another item has that name in other capitals or its file is missing. Its item takes that name. Only a name with a backslash is not listed (it is left on the disk as it is) |
| **A file the app writes** (an import, a paste, a picture saved to the library) and **a rename in the app** | The name as you give it; only characters a system forbids (`<>:"/\|?*`, control characters, dots and spaces at the ends) become `-` or go, a name Windows reserves (`CON`) gets `_file`, and characters no one sees (right-to-left marks, zero-width spaces) go, so the file can travel to any system. A note's name also holds none of `# ^ [ ]`, which a link cannot. A new library folder is named so too; one that is already on the disk keeps its spelling |

The library lists each file by its name on disk, one to one: two items given one name are `image.png` and `image-2.png` in the library as on the disk, so each is found by the name you see. A file renamed outside the app takes its new name in the library too. A hidden item keeps its own name, since its file's name on disk is sealed.

| Rule | |
| --- | --- |
| Names that can bite elsewhere | A leading `-` or `~`, `%`, `&`, `;`, `$`, a backtick, `!`, `'`, or an ending such as `.part` that the library skips when it reads its folder: they work, with a word about it when you choose them |
| Dots | A dot in a name stays part of the name unless it gives a kind of file, so `Scan v2.1` on a picture is `Scan v2.1.png` |
| Endings | The file's ending is never changed or made up: `art.kra~` stays `art.kra~`, and a file with no ending gets none |
| **Names other systems refuse** | When the Library lists items or folders whose names hold `\ : * ? " < > \|`, which work on Linux but not on other systems, it asks once in one dialog: each name with a tick and its new name, and what to use instead: **Dash**, **Underscore** or **Other** (one character you type; a space counts). **Rename** renames only the ticked ones, as a rename of your own (Undo puts them back); a new name another item or folder has there gets `-2`, so nothing is overwritten. **Not now** changes nothing. A name left as it is is not asked about again; **Check file names** in the commands lists every one again, and says so when there is none. Nothing is renamed until you press Rename |
| A folder named outside the app | A library folder keeps its spelling on the disk (`My Art: 2024?`): renamed in the app and put back with Undo, Redo or by hand, it takes that same spelling again, never its `-` form |
| **No newer rule renames what is on your disk** | A file named by an earlier version stays, also on opening a folder |
| Two folders a disk would take for one | `A: B`, `a- b`, `Refs`, `refs`: naming, renaming or unhiding one asks: **Merge** into one folder (a file with the same name gets `-2`, nothing is overwritten, one undo step; later it cannot be split automatically), or **Keep separate** under a numbered name |
| Two items of one name in one place | The later one's file gets `-2` and the item takes that name, so the app says what the disk says |
| Long names | Kept whole in the app (up to 1,000 characters); on disk cut to fit the 255-byte limit of file systems (about 230 letters, fewer in scripts that take more bytes per letter) |

#### Changes made outside the app

By a sync tool, another device or a file manager: canvast watches the folder while it runs and catches up at start-up. A file renamed or moved outside the app, in either case, stays the same item, and the links to it in notes are written again.

| What changed | What canvast does |
| --- | --- |
| A canvas file another device wrote | Reads it in; the open canvas is loaded again with its camera kept |
| The same canvas changed here and there | Keeps both: the folder's version, and this device's beside it as `<name> (conflict <date>)`. A file is never written over another device's newer version |
| A sync tool kept two versions of a canvas file (`heroes (1).cvst`, `heroes.sync-conflict-….cvst`) | Keeps the other version as a canvas of its own on the same board, `<name> (conflict from sync <date>)`, and moves the copy to where deleted files go. The device that saved that version does it at once; another device waits 10 minutes first, so two devices do not both do it. A copy that is the same as the canvas's file is only moved away |
| A canvas file or board folder renamed in `.canvast/boards/` | Renames the canvas or board (its files then take their safe names) |
| A canvas file moved into another board's folder | Moves the canvas to that board |
| A canvas file (`.cvst`) copied in from another workspace | Takes it in as a new canvas of the board whose folder it is in (a folder of no board becomes a board), keeping the file's name, and tells you. A copy saved by another device of this workspace waits 10 minutes first, as a sync copy does |
| A file in `library/` renamed or moved | Finds it again by its content; the item takes its new folder and name, and the links to it in notes follow. When several items of that content are missing, the one of the same name is taken first, then one in the same folder. An empty file is found again only by its name in its folder, or as a rename in the same moment |
| A folder in `library/` renamed or moved, or renamed by letter case only (`Refs` to `refs`) | Its items follow at once, matched by file name and size, so nothing shows as missing while a big folder is read; each file is then read to be sure, and one whose content differs becomes its item's new version. Moving files into a folder of the same name in other letter cases is a move too |
| A file or folder moved as a copy, then the first one deleted (a sync or backup tool, or another drive) | A move: the item takes the copy's file, keeping its tags, note and places on canvases, and no copy item is left. Only a copy nobody worked on in the app (no tags, note or place on a canvas); else both stay, and [Find moved files](#deleting-and-trash) joins them when you agree |
| The empty one of two folders of one name in two letter cases deleted (a backup tool may refuse such pairs) | The library folder stays, with the name of the one left, and no file moves |
| A file in `library/` saved again by the program it is worked on in (a painting, a scene, a document: any kind of file) | Follows it: the item becomes the new version where it lies, keeping its name, folder, tags, note, fields and favourite, and every picture or card of it on any canvas shows the new version. A file still being saved (its size not yet still) is taken a moment later. The file is never written over or removed by this |
| A file in `library/` saved under a new name by its program (the old file gone and one new file of the same kind in its folder, in the same moment) | The same item: it takes the new file's name and content as its new version, keeping its tags, note and places on canvases. While the app runs only; with two files gone or two new at once, nothing is guessed |
| A new file in `library/` | Imports it where it lies, into the library folder of its folder (made if needed); a batch shows a progress notice |
| A note's file edited outside the app | Its tags and properties follow what the file says, also with *Write note properties* off: a tag taken out of the file leaves the library too, and one added in the app only stays |
| A picture a note shows changed outside the app | The note's picture in the Library is made again with the new look |
| A copy of a library file put in another folder (the same content, any name) | Makes it an item of its own, never removed for being a copy; its details list the others, and `is:copy` finds them |
| A library folder deleted from `library/` | Stays deleted: it leaves the library, and its items stay, shown as missing when their files went with it. Only a place this device has seen on disk counts, so a folder from another device is made, and with `library/` itself gone nothing is concluded |
| A file deleted from `library/` | Shows the item as missing (see [Remove missing items](#deleting-and-trash)). A file that only changed, still in its place, is never missing. Deleting an item moves its file to the trash as it is now, changes included |
| A file still being written (temporary, partial download) | Leaves it alone |
| A canvas file that does not read whole (damaged, or still arriving) | Opens the workspace anyway, keeps showing this device's copy of that canvas, says so once, and reads the file again when it changes. It never writes over that file: delete it, or put a good copy back, to have this device's version written again |
| The library's files (`.canvast/library/`) on a device with no copy yet | Takes the library from them; a device with no copy at all opens the whole workspace from the folder |
| `library.json` changed by an older version of the app | Takes what it changed; a workspace that has only `library.json` (made by an older version) is read from it and gets the parts |
| Boards or the library changed on two devices at once (the sync tool keeps a copy such as `workspace (1).json`, `.canvast/library/items-3 (1).json`, `library (1).json`) | Takes the canvases, library items and library folders the other device added from the copy (a canvas only when its file is there), then moves the copy to where deleted files go. What this device knew and the kept file no longer has was deleted on the other device, and does not come back. The same item changed on both is combined: tags added on either stay, tags taken off on either go, and each other field (name, folder, note, favourite) comes from the device that changed it, the newer one when both did |
| Workspace settings changed on two devices at once | Each setting comes from the device that changed it, so a change on each keeps both; when both changed one setting, the newer wins |
| The hidden items changed on two devices at once (the sync tool keeps a copy such as `.canvast/hidden (1).json`) | Once the Hidden items are opened, takes the copy's items too, then deletes the copy. A copy made under another Hidden password is joined when that password is the same as this one; otherwise the app says so, and `hidden-items.mjs` opens it with its own password |
| An encrypted file in `.hidden/` that no hidden item names (its entry lost in such a clash), or a sync tool's copy of one (`… (1)`) | A copy of an item's file is deleted. Any other file comes back as a hidden item with the name, folder, tags and note it holds (a file encrypted by an older version holds none, and is named `recovered-<hash>.<ext>`, its kind read from its content: a note `.md`, JSON, text, a picture…), once it has had no entry for 30 seconds (its entry may still be on its way). An encrypted file is never encrypted a second time |
| A hidden file renamed or moved inside `.hidden/` (a file manager, a sync tool) | Once the Hidden items are opened, finds it by the content hash inside it; the item takes the name and folders its new place says |
| `.canvast/library/` deleted, all of it or some parts | Never taken to mean items were deleted; this device's copy writes every missing part back at the next save (see [The library's files](#how-it-saves)) |
| `.hidden/` has encrypted files but `.canvast/hidden.json` has not arrived yet | Setting a first Hidden password is refused until it arrives: a new key would be a second one, and the files of one device would not open on the other |

### canvast tools: without the app

**`canvast-tools.mjs`** is one file that works on any computer with [Node.js](https://nodejs.org) 20 or later (Linux, macOS, Windows), with nothing to install. Download it from the [latest release](https://github.com/emarpiee/canvast/releases/latest/download/canvast-tools.mjs), open a terminal in its folder and run `node canvast-tools.mjs`: a menu asks what to do, in plain words. Drag a folder or a file into the terminal when it asks for one.

Open your hidden items, hide files or share a folder on any computer with Node.js, without the app.

![A terminal running node canvast-tools.mjs: its numbered menu in plain words](docs/screenshots/tools-menu.webp)

```
canvast tools
  1) Open my hidden items (decrypt them into a folder)
  2) Hide files into a workspace (encrypt)
  3) Share a folder with another device (phone, laptop)
  4) Saved devices for sharing
  5) Help
  6) Connect an AI agent
  0) Quit
```

| Choice | What it does | Changes your files? |
| --- | --- | --- |
| **Open my hidden items** | Decrypts a workspace's hidden items into a new folder, with their names and library folders (as [Decrypting and encrypting outside the app](#decrypting-and-encrypting-outside-the-app)) | No: it only writes the new folder |
| **Hide files into a workspace** | Encrypts files into the workspace's `.hidden` folder; canvast lists them as hidden items. Close canvast on that workspace first | Yes: only `.hidden` and `hidden.json` |
| **Share a folder** | Shares **any folder** with devices on your network, as a folder their file manager opens (WebDAV over HTTPS): a canvast workspace (its *Library*, and *Hidden* if you choose) or any other folder of yours | Only if you allow changes |
| **Saved devices** | Devices with their own name, user name, password and rights, kept between runs | No |
| **Connect an AI agent** | Shows the pairing code for Settings > [AI agents](#ai-agents) and what to put in the agent's settings. The agent then starts the tools itself, as `node canvast-tools.mjs mcp` | No |

#### Sharing a folder with the tools

1. Choose **3**, drag the folder in, or press **Enter** to share the folder the tool itself is in (keep `canvast-tools.mjs` in a workspace or any folder to share it in one step). The same goes for opening and hiding hidden items: **Enter** picks the tool's own folder when it fits; **b** goes back.
2. A workspace with hidden items asks whether to share them too (then the Hidden password). A plain folder has no such question.
3. Answer whether other devices may change files (*no* by default).
4. With saved devices, choose who signs in: one login for this run, your saved devices, or both.
5. The tool shows the address for other devices, the user name and password, and the certificate's fingerprint. On the phone, add a WebDAV server with that address (`https://…`), user name and password; accept the certificate once. **Ctrl+C** stops sharing.

| | |
| --- | --- |
| **Read only by default** | With changes allowed, a device can add, replace, move and delete; deleted files go to a `.trash` folder inside the shared folder (a workspace's own `.trash`), never away for good |
| **Hidden items** | Decrypted only as they are read, a part at a time, in the tool's memory: nothing readable is written. Only a login allowed to see them (this run's, when you chose to share them, or a saved device with *See hidden items*) sees *Hidden* |
| **Never shared** | Names starting with a dot (`.git`, settings; `--dotfiles` shares them), links that point outside the folder, and anything outside it |
| **Logins** | One login per run gets a new password each time (`--password` sets your own). **Saved devices** keep theirs; they are kept in your user settings folder (`~/.config/canvast-tools/` on Linux, `~/Library/Application Support/canvast-tools/` on a Mac, `%APPDATA%\canvast-tools` on Windows), readable by you only, never in a shared folder. The certificate is kept there too, so a device trusts it once |
| **The window shows** | Who signed in, from where and with which app, the files opened and changed, and refused sign-ins (with the user name tried, never the password) |
| **The same code** | As the desktop app's *folder for file managers*: what one does, the other does |

#### The tools as one-line commands

```sh
node canvast-tools.mjs decrypt ~/Art/my-workspace ~/decrypted        # --flat: every file at the top
node canvast-tools.mjs encrypt ~/Art/my-workspace ~/decrypted/sketch.png
node canvast-tools.mjs share ~/Photos                                 # read only, a new password
node canvast-tools.mjs share ~/Art/my-workspace --hidden --write      # Hidden too; devices may change files
node canvast-tools.mjs share ~/Photos --devices --port 8484           # saved devices sign in too
node canvast-tools.mjs devices                                        # add, rename, change or delete saved devices
node canvast-tools.mjs --help
```

#### canvast with no window

The tools can run the desktop app hidden on a workspace, for scripts and AI agents that need no open window: it opens the workspace, runs the commands and closes it as a window closes, its last changes saved. Close canvast on that workspace first.

```sh
node canvast-tools.mjs commands ~/Art/my-workspace --app ~/canvast.AppImage            # every command and its options, as JSON
node canvast-tools.mjs run ~/Art/my-workspace steps.json --app ~/canvast.AppImage       # a script of commands, in order
node canvast-tools.mjs export ~/Art/my-workspace ~/out --format png                      # the open canvas as a picture file
node canvast-tools.mjs mcp --headless ~/Art/my-workspace                                 # an AI agent's link, with no window
```

| | |
| --- | --- |
| **A script** | A JSON list of steps, each `{"id": "item.create", "options": {"kind": "rect"}}`, the ids and options `commands` lists. It stops at the first step that fails; what the steps answered is printed as JSON, and the exit code is 1 when one failed |
| **Export** | Everything on the canvas the workspace opens on, as one file in the folder (`--format` png, webp, jpeg, svg or pdf; `--background`), with Export's other choices as you last set them. The file's path is printed; a name already there gets ` (2)` |
| **An AI agent** | `mcp --headless <workspace>` is the agent's MCP server, as `mcp` is, to canvast with no window: the agent starts it in its settings, and canvast opens and closes with the agent |
| **The app** | `--app` names the desktop app (its AppImage or program), or set `CANVAST_APP` once |
| **Asking first** | Commands that ask you in the app (deleting, hidden items, using or writing files) are refused with no window, unless `--allow` lets them run. The password and the AI agent settings are never the tools' |
| **Pairing** | Each run makes a pairing code of its own and gives it to the app it starts; Settings > AI agents is not changed |

⚠️ Anyone on your network with a password can read what is shared (hidden items too, when you share them), and their device may keep copies or thumbnails of what it opened. Stop sharing when you are done.

---

## Privacy and hidden items

To report a security problem, see [SECURITY.md](SECURITY.md).

| Section | What is in it |
| --- | --- |
| [What stays on your machine](#what-stays-on-your-machine) | No network, no telemetry |
| [Hidden items and passwords](#hidden-items-and-passwords) | Hiding, hidden mode, the two passwords |
| [In the desktop app, hidden items are encrypted](#in-the-desktop-app-hidden-items-are-encrypted) | How and where |
| [Hidden items: the file format](#hidden-items-the-file-format) | Open, documented files |

### What stays on your machine

| | |
| --- | --- |
| **No network** | The page's Content Security Policy is `default-src 'none'` with `connect-src 'none'`: it cannot make network requests, even if code tried. Only inline script and style are allowed, images come from `blob:` and `data:`, and workers (if any) from `blob:`. WebAssembly may compile (`'wasm-unsafe-eval'`), only for the decoders of scanned PDFs that are inside the file; it runs no text as code |
| **No dependencies at run time** | canvast makes no network requests (the [online copy](#trying-it-online) is fetched once, as the page itself, and then makes none either). The interface font is supplied from memory, so no font source is allowed either. `npm run check:offline` and the end-to-end suite both verify this on every build |
| **The desktop app** | The same page in Electron: it opens no connection either (its updates are fetched by an AppImage updater, not by the app), except while you share the workspace ([Sharing on the local network](#sharing-on-the-local-network)): then it listens on the local network over HTTPS, answers only devices you allowed, and only with reads. The page it gives a browser guest is the same file with its policy opened to that computer only (`connect-src 'self'`) |
| **Imports in a browser** | Limited to files of at most 256 MiB, and each is decoded before being stored; a backup's item past that is skipped, and said. Files that fail to decode are rejected with a message |
| **Big files in the desktop app** | A bigger file comes in as a card (its name, kind and size, and the picture an art file keeps), by import or put into `library/`: it opens in the system's app for its kind; a video or sound plays in the app, read a part at a time, but is not placed on a canvas. It is read and written a part at a time, so it needs no memory of its size but room on the disk: hiding it, showing it again or bringing it back from a backup keeps a second copy until the new one is proven (each 1 MiB piece against what was read, and the file's SHA-256, read by the app's main process). Every file past 16 MiB is hidden and shown a part at a time, so memory stays flat whatever the size. A backup or a ZIP with one in it is written where you choose in a save dialog, after being read through once to check it, so it takes as long as reading it three times. A hidden item's card shows no picture while the Hidden items are locked. `scripts/hidden-items.mjs` and the canvast tools open and encrypt hidden files of any size, a part at a time |
| **Archives** | Verified completely (structure, checksums and content hashes) before anything is written |
| **Passwords** | Optional, for the workspace and the Hidden items (below). Only a salted PBKDF2 hash of the workspace password is kept. In the browser, nothing is encrypted; in the desktop app, the hidden items' files and index are encrypted (AES-256-GCM), in a documented format you can [decrypt outside the app](#decrypting-and-encrypting-outside-the-app). The library index on disk, and any export you leave them out of, carry neither hidden items nor passwords |
| **No accounts** | No analytics, no telemetry, no account |

### Hidden items and passwords

For a workspace that is shown in a public place, an item of the Library can be **hidden**, and the workspace or the hidden items can be guarded by a **password**. In the browser both are gates in front of the data, not encryption; in the desktop app hidden files are encrypted (see [below](#in-the-desktop-app-hidden-items-are-encrypted)).

Hide a drawing you must not show (work under NDA, say) before sharing the screen.

![Sketch selected in the Library, the pointer on the Hide button beside the star in its details](docs/screenshots/library-hide.webp)

#### Hiding

A hidden drawing already placed on a canvas shows a padlock, not its picture.

![A canvas with Take me back to November, NFT and, beside it, the hidden study drawn as a padlock](docs/screenshots/padlock.webp)

| | |
| --- | --- |
| Out of every list | A hidden item is left out of *All items*, every folder, tag and file type, the counts and totals, searches and their suggestions, *Similar pictures*, and the pickers that list the library (a texture fill's picture, the fonts) |
| On a canvas | Where it is already placed, its picture shows a padlock at once (with or without a password) until it is shown again, and it is named *Hidden item* there (its label, the Layers panel): its name shows only with its picture. Canvas files hold no name of a hidden item: the file name a placed item took as its layer name goes when the item is hidden (a name you typed yourself stays). A hidden video or sound does not play |
| Remembered password | With *Remember the Hidden password* on (Settings > Privacy), once the password is given its picture shows on the canvas until the tab or app closes, the hidden items are locked, or remembering is turned off. That is the screen only: exports, copies, pattern fills, baked pictures, screenshots and bookmark pictures still draw the padlock, so nothing readable of it leaves the app |
| The file | Hiding does not move, delete or change the file. In hidden mode, the same button shows the item again |
| Open while hidden | An item open in the viewer, or in its panel on a canvas, is closed first (a note asks about its unsaved changes, and what is saved then is what is hidden); **Cancel** keeps it open and nothing is hidden. **Hide folder** does the same for a file of the folder |
| A hidden item's painting | What Painting saves or makes from it is hidden too: the file saved, copies, versions, backups, autosave copies, exports, timelapses, and a new painting made with **Paste into New Image** from what was cut or copied in it |
| **Hide folder** | A library folder's ⋯ menu: hides the folder, its subfolders and every item in them. An item filed into a hidden folder later is hidden with it, and a folder made inside one is hidden too. Showing one item again shows its folder (and the ones above it) again; its other items stay hidden. In the desktop app a hidden folder's name is kept only encrypted, and its real folder leaves `library/` |

#### Hidden mode

Work on the hidden drawings in hidden mode: the Library lists only them.

![Hidden mode: the Library listing only the four hidden studies, the Hidden mode chip with its pin, Exit and Lock at the start of the status bar](docs/screenshots/hidden-list.webp)

Set the opening word, remembering, and the two passwords.

![Settings, Privacy: the word that opens the Hidden items, remembering the Hidden password, and both passwords set](docs/screenshots/privacy.webp)

A workspace with a password shows nothing until it is given.

![The lock screen: This workspace is locked, a password field and Open](docs/screenshots/lock-screen.webp)

| | |
| --- | --- |
| Beginning it | Outside it, nothing hidden is listed, counted or suggested anywhere. Type the **opening word** in the library's search box (`hidden:` by default; change it, or empty it to turn this off, in Settings > Privacy); the password is asked for if there is one |
| In it | The Library is the same view with every function (folders, *Unfiled*, *Favourites*, tags, file types, *Similar pictures*, search, sorts, layouts, the viewer and slideshow, rename, descriptions and properties, filing, bulk actions), over the hidden items only. The folders listed are the hidden ones and those holding hidden items; the counts are of hidden items |
| The chip | At the start of the status bar: *Hidden mode*, with a pin (filled when on: stay in hidden mode when leaving the library), **Exit** and **Lock** (on a phone, the eye and *Exit*) |
| Importing | What comes in while hidden mode is on is hidden at once: a paste, a drop, **Import**, a dropped folder (its folders hidden too) or a new note, into the folder open in the sidebar, as outside hidden mode. Its file is in `library/` for a moment, until it is encrypted |
| Folders | A folder made in hidden mode is hidden. **Unhide folder** (a folder's ⋯ menu in hidden mode) shows the folder, its subfolders and every item in them again, also the items in it that were hidden one by one, and the folders above it |
| Ending it | **Exit** on that chip, locking the hidden items, or leaving the library, unless the chip's pin (or *Stay hidden outside*, Settings > Privacy) keeps it on until then. While hidden mode stays on outside the library, hidden items placed on canvases show their pictures on the screen (files, copies and screenshots keep the padlock). The library is then as it was before (its list, search and scroll), and the hidden items' pictures are dropped from memory. With *Remember Hidden password* (Settings > Privacy) it begins again without the password until the tab is closed or reloaded |

**Exit and Lock are not the same** (desktop app):

| | Exit (hidden mode) | Lock |
| --- | --- | --- |
| Hidden items on this screen | Leave it | Leave it |
| The key in memory | Kept: the items stay unlocked | Removed |
| Devices they are shared with (Sharing) | Can still open them | Cannot, until the password is typed again |
| Where | **Exit** on the hidden mode chip | **Lock** on that chip, **Lock now** in Settings > Privacy, *Lock hidden items* (command palette), or closing the app |

*Remember the Hidden password* only spares typing it again when hidden mode begins; it never locks or unlocks.

**Two passwords, set separately** in Settings > Privacy (each is typed twice; changing or removing one asks for the old one). Every password field has an eye button at its end that shows what was typed, and hides it again:

| Password | Asked | Guards |
| --- | --- | --- |
| **Workspace** | Every time the app opens or is reloaded, before anything of the workspace is read. Escape does not close the screen | The whole workspace |
| **Hidden items** | When the opening word is typed (unless the tab remembers it), and before an export that includes hidden items | Hidden mode and exporting hidden items |

#### Exports and backups ask

Decide whether a backup carries the hidden items.

![The question before a backup: one hidden item would be in it; Leave them out, chosen, or Include them](docs/screenshots/export-hidden.webp)

| Export | What is asked | If you leave it out |
| --- | --- | --- |
| Any export with hidden items in it (backup, board, canvas, files as ZIP) | *Include them, with their files and names, or leave them out?* Including asks the Hidden password first | The file has no trace of them; pictures on a canvas that use them show as missing when it is imported |
| A workspace backup, when a password or a changed privacy setting exists | *Include the passwords and the privacy settings (the opening word, keeping the list open)?* Each password is asked first, unless it was typed a moment ago | A copy restored from it starts with no password and the default settings |
| The library index kept in the library folder | Nothing: it is written by itself, so it always leaves hidden items and passwords out | |

Whether an item is hidden is data of the item, so it travels in any export that includes it and the item comes back hidden. Importing a backup that carries a password sets it only on a device that has none, and the import dialog says so.

#### What this is not (browser version)

| | |
| --- | --- |
| Gates | The passwords are asked by the app; the files are stored as they are. They keep out people at your screen, not someone who can open this browser's storage or who has an exported file with hidden items in it |
| What is kept | Only a salted hash of each password: in this browser, and in an archive only if you include it |
| ⚠️ Forgotten passwords | Cannot be recovered. The only way back into a locked workspace is to clear this site's data in the browser, which deletes it, so keep a backup (one made without the password opens without one) |
| Encryption | In the browser, hidden files are not encrypted in its storage (in the desktop app they are, below); a backup made there encrypts them with the Hidden password, as the desktop app's do, so either app opens it with that password |

### In the desktop app, hidden items are encrypted

| | |
| --- | --- |
| **Hiding** | Asks for a Hidden password first, and warns that a lost password means lost files. Hiding five files or more at once shows a notice with how far the encrypting is; the app can be used meanwhile |
| **The file** | Encrypted (AES-GCM) into `.hidden/`, read back to prove it, and the readable file is deleted (not moved to `.trash/`). As encrypting sync tools do (rclone's crypt, for one), its place says what it is: it is kept in the folders of its library folder's path, each folder's name encrypted, and named by its own name encrypted (`Hidden Art/Items/Study.png` becomes three runs of letters and digits). Renaming or moving it, or its folder, renames on disk; changing its tags, note, fields or favourite changes only the encrypted index (`.canvast/hidden.json`). A file is encrypted again only when its content is new, so a sync tool sees renames, not new files. What stays visible: how many folders and files there are, how deep they go and their sizes; never a name or a picture |
| **Its details** | Its name, tags, note and fields are kept only in an encrypted index (`.canvast/hidden.json`); its thumbnail is stored only encrypted with the same key, in the app's own cache on each device (made once there, so the Library does not open the whole file again each time), and opened only while the hidden items are |
| **The password** | Stretched with **scrypt** (128 MiB of memory for each guess, so guessing it on many machines at once is costly), it wraps one random key, so changing the password never re-encrypts a file. ⚠️ So copies of `.canvast/hidden.json` from before a change (in backups, a sync tool's history) still open the hidden items with the old password, as in other tools that work this way (VeraCrypt, Cryptomator, LUKS); changing the password says so. It is checked only by its vault: no cheaper form of it is written into the workspace folder |
| **New key** | Settings > Privacy, under the Hidden password: a new random key under the same password, and every hidden file encrypted again with it, in the background, one at a time, each checked before the old one goes (their encrypted names too). Afterwards, old copies of `hidden.json` and the old password open nothing: make a new backup. Stopped half-way (the app closed), it goes on the next time the hidden items are opened. It takes about as long as hiding them. It cannot be removed while any item is hidden. A workspace from an older version (PBKDF2) is upgraded the next time the password is given |
| **The key in memory** | Once given (to begin hidden mode, or when hiding), the key stays in memory until the app closes or you lock them (**Lock** in hidden mode, **Lock now** in Settings > Privacy, or *Lock hidden items* in the command palette); leaving hidden mode does not lock them. It is held so that no code in the page can read it out; changing the password therefore asks for the current one |
| **A spare of the key** | Kept in `.canvast/keys/hidden.json`: if `hidden.json` is lost or damaged, the same password still opens every hidden file, and the app writes `hidden.json` again |
| **Standing on their own** | `.hidden/` copied anywhere, with the key file and the password, gives back every file with its name and folders (`scripts/hidden-items.mjs decrypt`), even with the index lost; only the tags, notes, fields and favourites are in the index. A file renamed or moved inside `.hidden/` outside the app (a file manager, a sync tool) is found again by the content hash inside it, and its item takes the name and folder its new place says |
| **Interrupted** | If the app stops while a file is being encrypted, the next start checks the encrypted file opens before the readable one is deleted (otherwise the readable one stays, and is encrypted again) |
| **On a canvas, on other devices** | A hidden picture placed on a canvas shows a padlock (on the screen, its picture while the password is remembered). Another device on the same folder learns of hidden items only when the password is given there |
| **Showing it again** | Decrypts it back to its place in `library/` |

### Hidden items: the file format

In a desktop workspace folder the hidden items are open, documented files, so they can be read without canvast. Everything is standard WebCrypto (or any crypto library):

| Part | Where | What it is |
| --- | --- | --- |
| The vault | `.canvast/hidden.json` | JSON: `format: "canvast-hidden"`, `version: 2`, `kdf: { name: "scrypt", N, r, p, salt }` (N = 131072, r = 8, p = 1, a 16-byte random salt), `key`, `check` and `index`. Version 1, from older versions, has `kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt }` instead, and is still read |
| The data key | `key` in the vault | A random 256-bit AES-GCM key, wrapped (AES-KW, RFC 3394) by the 32-byte key scrypt (RFC 7914; PBKDF2-SHA-256 in version 1) makes from the Hidden password (UTF-8) and the salt. A wrong password fails to unwrap it. Changing the password wraps the same key again, so no file is encrypted again |
| A hidden file | `.hidden/<encrypted folder>/…/<encrypted name>` (its library folder's path, at the top when it is in none; its name, encrypted like a folder's, `-2`, `-3`… before the extension when two share one; a long one `0…` with the name in `<that>.name` beside it). Files sealed by older versions are `<32 random hex digits>.bin` until they are next placed (renamed, never encrypted again) | Version 2: the 8 bytes `CVSTHID2`; the header's 12-byte IV; the header's length (4 bytes, little-endian); the header, sealed with AES-256-GCM under the data key (with `CVSTHID2` as associated data): JSON `{ v: 2, chunk, prefix, item }`, where `item` is `{ hash }`, the SHA-256 of the content, which ties the file to its entry in the index (older files hold the whole entry there, which is no longer read when the place says it), `chunk` is 1048576 and `prefix` 7 random bytes (base64). Then the file's bytes in chunks of `chunk` bytes, each sealed on its own with AES-256-GCM (its 16-byte tag after it) under the nonce `prefix` + the chunk's number (4 bytes, big-endian) + 1 for the last chunk or 0, so a chunk cut off, moved or changed does not open. An empty file is one empty chunk. The name says nothing about the item. A file of version 1 (12 bytes of IV, then the whole file as one AES-256-GCM ciphertext) is still read, and left as it is (its place gives its name) |
| An encrypted folder name | a folder of `.hidden/` | The library folder's name (UTF-8, NFC) under keys made from the data key: AES-256-GCM of the text `canvast hidden folder names v1` under a 12-byte IV of zeros, its first 32 bytes put through HKDF-SHA-256 (no salt) with the info `mac` (an HMAC-SHA-256 key) and `enc` (an AES-256-CTR key). The folder is the lowercase base32 (no padding) of the name's HMAC (its first 16 bytes, also the CTR counter, 64-bit) followed by the name under AES-CTR: one name always gives the same folder. A name too long for that (a folder of more than 240 letters) is `0` and the base32 of its HMAC's first 20 bytes, with the name sealed beside its files in `.name` (a hidden file's format, item `{ kind: "folderName" }`) |
| The spare | `.canvast/keys/hidden.json` | The same `format`, `version`, `kdf`, `key` and `check` as the vault, without the index |
| The key check | `check` in the vault: `{ iv, data }` | The text `canvast-hidden` sealed with the data key, so the app knows whether a vault holds its key without the password (an older vault may lack it) |
| The index | `index` in the vault: `{ iv, data }` | A JSON list sealed the same way (`iv` and `data`, base64): one entry per hidden item as in `library.json` (its `hash`, `file`, `name`, `type`, `size`, `tags`, `note`, `fields`, …), which names each item's `.hidden/` file |

All binary values in the vault are base64. The SHA-256 of a decrypted file is its `hash` in the index.

### Decrypting and encrypting outside the app

The [canvast tools](#canvast-tools-without-the-app) do this from a menu. `scripts/hidden-items.mjs`, the same code as a script of its own, does both with nothing but Node.js 20 or later (no install step, no dependencies). Close canvast on that workspace first. It asks for the Hidden password without showing it (or reads it from a pipe).

#### The simple way to decrypt

1. Put three things in one folder: the script `hidden-items.mjs`, the `.hidden` folder, and `hidden.json` (from `.canvast/`, put loose beside `.hidden`). Folders starting with a dot are hidden in file managers: `Ctrl+H` shows them.
2. Open a terminal in that folder (in most file managers: right-click, *Open Terminal Here*).
3. Run `node hidden-items.mjs` and type the Hidden items password (nothing shows as you type).

Your files come out in `output/` in the same folder, with their names and library folders; nothing else is changed. If something is missing, the script lists what it found and what it did not.

```
my-folder/
├── hidden-items.mjs
├── .hidden/
└── hidden.json
```

#### With folders named

```sh
# Every hidden item's file, under its name in the library and in its library folders, with hidden-items.json (names, tags, notes,
# fields, where each was written) at the top; --flat puts every file at the top instead
node scripts/hidden-items.mjs decrypt ~/Art/my-workspace ~/decrypted

# Seal files into .hidden/ and the index: the app then lists them as hidden items
node scripts/hidden-items.mjs encrypt ~/Art/my-workspace ~/decrypted/sketch.png
```

`decrypt` changes nothing in the workspace. The folder tree comes from the encrypted folders of `.hidden/` (opened with the password; a file at the top uses the library folders its own encrypted header names), so copying `.hidden/` and `.canvast/hidden.json` (or its spare, `.canvast/keys/hidden.json`) to another machine is enough to get the files back with their names and folders; tags, notes and fields are in `hidden-items.json`. It also reads copies of `hidden.json` that a sync tool left beside it (each opened with the password given), and writes any encrypted file of `.hidden/` that no entry names under the name it holds (`recovered-<hash>.<ext>` for one encrypted by an older version); with `hidden.json` lost, the spare of its key opens the files. `encrypt` writes files that stand on their own too. `encrypt` takes back files that came out of `decrypt` with their names, tags, notes and fields (it finds them in the `hidden-items.json` beside them or in a folder above them), and new PNG or JPEG pictures (it reads their size). For any other new file, put it in `.hidden/` while canvast runs with the Hidden items open: the app reads it, encrypts it and lists it. `encrypt` leaves the readable files where they are, so delete them yourself when you no longer need them.

---

## The interface, settings and keys

| Section | What is in it |
| --- | --- |
| [The interface](#the-interface) | The bars, panels and menus |
| [The command palette](#the-command-palette) | Any command by name |
| [Macros](#macros) | Lists of commands the workspace keeps: recorded, made of what was done lately, edited, run again, given to an AI agent |
| [Activity](#activity) | What you and AI agents did: run it again, keep it as a macro, clear it |
| [Context menus](#context-menus) | What fits where you are |
| [The info bar](#the-info-bar) | Zoom, position, saving, and what the app is doing |
| [Settings](#settings) | Where each is kept, and the groups |
| [AI agents](#ai-agents) | Let an AI agent on this computer use canvast (alpha), off until you turn it on, and see what it does |
| [Accessibility](#accessibility) | Keyboard, screen readers, motion, contrast |
| [Keyboard and pointer reference](#keyboard-and-pointer-reference) | Every default shortcut |

### The interface

Go between the Library, the Notes and the canvas from the top left.

![The view buttons at the top left: Library, Notes, Paint and the canvas with its name Studies](docs/screenshots/view-buttons.webp)

Open the panels from the right edge: they dock beside the column of their buttons.

![The panels' buttons in a column on the right edge under the Settings button, the Layers panel docked beside them listing three colour studies](docs/screenshots/panel-buttons.webp)

| Part | Where | What it does |
| --- | --- | --- |
| **View buttons** | Top left | Two sets apart: **Library**, **Notes** and **Paint**; the canvas (its icon goes to it, its name opens the board and canvas menu). **Settings** is the gear in the top right corner |
| **Panels' buttons** | Right edge | A column under the Settings button: Adjust, Layers, Tags, Styles, Pattern and Bookmarks. The panels docked on the right open beside it; a short window scrolls it |
| **Tool rail** | Left | Undo and Redo, the tools (Scale after Select, Import after Note), then Screenshot and Search |
| **Lists that scroll** | Colour strips, saved colours, the brush, pattern and palette lists | Drag them with the left button to scroll, as a finger does; a press that hardly moves still picks, and a long press on a colour still copies it |
| **Properties bar** | By the selection, or at the top (the whole top row is its own) | The options of the tool or of what is selected, as named chips just above what is selected, each showing its first value (a group of three buttons at most, as **Appearance**: Fill, Outline and Outline options, or a text's colour and outline, shows them at once, with nothing to open first); a chip opens its options as a short form, one named option a row; the menus it opens (Outline, Paragraph and box, Font, Columns and rows) are forms too, with switches for what is on or off. They never stand under the bars on the edges nor over another floating bar (a video's or a sound's player): just past or beside the one in the way, stacked. With nothing selected, or another tool picked, the chips stand at the top. On a small window the chips scroll sideways |
| **Actions bar** | Bottom | What can be done with the selection, in named groups (Objects, Files, Adjust, Edit shapes, Arrange, Attach, Selection, Find), always in that order, some of them menus (Align, Arrange, Shapes, Masks, Path tools, Sheets, Export, Initial state) that list only what applies. The names of its groups show over the buttons. When wider than the window it shows a fade and an arrow; the mouse wheel scrolls it sideways |
| **Panels** | Either side, or floating | Layers, Bookmarks, Tags, Styles, Adjust, Pattern: they float or dock to either side, are resizable, and can minimize when inactive. *Reset panel layout* puts them back |
| **Zen mode** | `Z`, or the leaf button | Fades the bars and panels until the pointer is over them |
| **Menus and lists** | Everywhere | Each row has an icon, a name and a few words; what is chosen has a tick at the row's right end, the same in every menu and list of the app |
| **Screenshot** | The camera button | Saves the selection, or the whole view, to the library. Settings choose the format, quality, name, folder and tags, and whether to include the canvas pattern and the interface, a transparent background, and a copy on the clipboard |
| **Hint line** | Bottom | What the tool does, and what each key does over a handle: plain text on the canvas, on one line (a long hint ends with …) |
| **Tooltips** | Over a button | A few words: what it is, and its key. Drawn by the app, always inside the window and over the canvas and the painting. *Hints and tooltips* in Settings > Appearance turns them off |
| **Notices** | Above the Actions bar | Report results, often with a *View* button that opens what was made. They fade after a time that fits their length (an error stays to be read), and stack above the Actions bar, never over it |
| **Long work** | A notice | Exporting, importing, opening a library, moving files, deleting everything: a notice with a progress bar and its current stage, which stays until the work ends and then says the result |
| **Layouts** | | Adapt to large, medium and phone-sized screens, with scroll cues on bars that scroll. The panels keep their place when the options at the top come and go |
| **Selecting words** | Everywhere | The interface's words (buttons, labels, menus, dialogs, panels, bars, pies, help lines) cannot be selected, so a drag or a double click across them never paints them. What you type in or copy can: every text field, the words you edit (text on the canvas, a note), a note's words in its preview, and a file's facts in the Library (its hash and path) |
| **Fields** | Everywhere | Every number, text and list field has one look. Numbers sit at the right and have no arrows: type one, drag it, or step it with the arrow keys |
| **Resetting a value** | Everywhere | Double-click a value's name (or its slider) to put it back to its usual value: a shape's radius, sides and points, text spacing, auto layout's gaps and padding, the outline's width, position, corners and ends, as in Adjust, Patterns and Settings |
| **What opens a list** | Everywhere | Nothing takes room beside the words: a list field looks like a field, a chip like a chip, a note's Format and Insert like words in a menu bar, and while their list is open they stay held down. Only a button that is an icon alone (the Actions bar's groups, the tools with kinds, the top bar's Fill, Outline and Outline options) wears a small mark in its bottom-right corner. A button that is nothing but its arrow, and what folds open in place, keep the arrow |
| **Drop-downs** | Everywhere | A field to choose one thing in (a list field, the Styles panel's kind, the Pins source) opens its list straight under it, from its left edge, or above it when there is no room below. Only what opens from the bars that edit the selection (its chips, their options, the Actions bar) moves aside so the shape being edited stays in view; a menu of a panel, the Library or Settings opens where you asked |
| **Buttons** | Everywhere | Icon buttons are quieter than the text at rest, as the text under the pointer, fainter (still seen) when they cannot be used; a button that is on (Details, Properties, the sort's direction) is filled with the accent. An icon and its words keep one room between them |
| **Cards** | Everywhere | Every card's title (Settings cards, the cards beside a file, the sidebar's sections) is in small capitals |
| **Lists** | Every dropdown | One list in the app's look, placed off the selection. The arrow keys move through it, and a choice rested on for a moment is taken with the list still open (a font can be tried at once); `Enter` or a click takes it and closes the list, `Esc` closes it, typing jumps to a choice (a list with a search field, as the font list, searches instead) |

### The command palette

`/` runs any command by name (each action once; what is only for AI agents and tests is left out), anywhere in the app but while typing in a field, takes a value where one is needed (`@kind` narrows the list), and runs [macros](#macros).

Run any command by name: typing flip finds the flip commands for the selected picture.

![The command palette with flip typed, listing the flip commands, Take me back to November, NFT selected behind it](docs/screenshots/command-palette.webp)

### Macros

Keep a series of actions as a named list, to do it again in one step or to give it to an AI agent to repeat: a study set-up, an export routine, what an agent did well.

![Macros: Mirror check and Tidy references, two steps each with what they do, each with Run, Edit, Rename and Delete, under New macro… and Save recent actions…](docs/screenshots/macros.webp)

| | |
| --- | --- |
| Record | **Record a macro** (the palette), do it with the buttons, menus, keys or the palette, then **Save the macro**. A slider's steps are left out, the value it ends on is kept |
| From what was done | **Macros > Save recent actions…** (every recent action listed, oldest first, all ticked; **The last** ticks only the newest ones, and any can be ticked or not), or rows chosen in [Activity](#activity) |
| Edit | **Macros > Edit**: its name, what it does, and its steps, one a line: a command's name, then its options as written (`library.tag {"tag":"study"}`). A step that is no command is refused, with its line |
| Run | **Run** in **Macros**, or **Run** and its name in the palette. Each step runs as its own command: one an agent runs still asks you where its command asks |
| Rename, delete | In **Macros** |
| Where they are kept | In the workspace, with its settings: they move with it, its copies and its archives. Macros made on this device before are moved into the workspace once |
| For AI agents | An agent lists them (`macro.list`), reads one step by step (`macro.get`), reads what was done lately (`macro.recent`, yours and its own), saves any of it (`macro.fromRecent`, a count or the steps it picks) or writes one (`macro.set`), and runs one (`macro.run`) |

### Context menus

A right click, the menu key, or a long press on a touch screen opens a menu at the pointer (to its left when there is no room), of what fits where you are.

Reach what fits the object under the pointer with a right click.

![The context menu of a picture on the canvas: its commands in groups, each with an icon and a short description](docs/screenshots/context-menu.webp)

| Where | What it offers |
| --- | --- |
| On something on the canvas | The commands for it. On a picture, *Rename* renames its file in the library (a layer with a name of its own takes the new name) |
| On empty canvas | The canvas commands. A long touch first lists what is under the finger |
| On a library item | Its details-panel actions, plus *Copy*, *Copy file name* and *Paste* |
| In the viewer (the picture, or a picture of the filmstrip) | The same as on a library item, for the one shown (or that picture of the filmstrip) |
| On empty library ground | *Select everything*, *Paste*, the imports, *New folder*, *Slideshow* and the details panel |
| In Settings | A setting's reset; a shortcut's key actions |

| In every menu | |
| --- | --- |
| Colours by family | An action's words and icon say what it does: green what makes (Add, New, Insert, Duplicate, Restore), blue what goes through the clipboard (Copy, Cut, Paste), amber what moves (Move, Send, Bring, Organize), violet what hides (Hide, Lock, Encrypt, Conceal), red what takes away (Delete, Remove, Empty) |
| Long lists | A menu is at most about sixteen rows tall, and scrolls past them (the many colours of a selection, any long list); a menu of actions too long for that (a layer's right-click menu) shows each row on one line, as tall as the window; a list of many short choices (a note's task states) opens in two columns |

### The info bar

The bottom left shows the zoom, the save state and how many objects are selected out of all on the canvas, as `3/120` (the position and more under *Information shown*); the bottom-right buttons cycle the canvas pattern (grid and others) and the object names (always, when selected, hidden). *Information shown* (the ⓘ button) switches between simple, more and technical.

See what the app is doing: zoom, frame times and memory, with Information shown set to Technical.

![The info bar with Information shown set to Technical: the exact zoom, frame times and what the pictures and the undo history hold in memory](docs/screenshots/info-bar.webp)

| Technical shows | |
| --- | --- |
| Zoom and frames | The exact zoom as a power of two, the frame rate and frame times. Frames are counted only while the canvas draws: at rest it says *At rest*, and the app asks the screen for nothing, so it does not keep the computer busy |
| Memory | What the pictures, the kept pictures of the view, undo history (at most 64 MiB: big edits keep fewer steps), the Library's thumbnails and the JS heap hold; in the desktop app, each of its processes (the app, the page, the GPU) as the system's own list shows them |
| Stops | How long the Library took to open and its slowest steps; the longest time the page could not answer in the last minute (Chromium and the desktop app) |
| A long row | It scrolls sideways with the wheel, with a fade at the end that has more |

### Settings

Open Settings with the gear button. Each setting says what it is on one line; **More** under it has the whole explanation, and the search box (at the top of the list of pages) finds words in both. The view buttons at the top left go back to the canvas or the Library. Each says where it is kept, at the end of its row: *This device* or *This workspace*. On a wide screen a tab's cards sit in two columns. Settings can be reset one by one (the undo-arrow icon at the end of a row) or together. Every group has an icon in the list on the left, and the groups are indented under their heading. All of them travel in a workspace backup (see [Backups](#backups)).

Make the app yours: theme, theme colour, density and the canvas.

![Settings, Appearance, in the light theme: theme, theme colour, colourfulness and the canvas and info bar rows](docs/screenshots/settings.webp)

| Kept in | Settings |
| --- | --- |
| This workspace (in its folder, `.canvast/workspace.json`, on desktop) | How notes are written and named (properties, dates, names, titles, saving, their folder) and what their cards show; file names and placement (keep file names, sort files, the folder, name, tags, format and quality of saved edits, frames, screenshots, exports, patterns and SVGs); where deleted files go and for how long; property types; saved searches; pinned folders |
| This device | Everything else: theme, density, panels, shortcuts, tools, colours, motion, media, the Hidden items' privacy settings, memory and indexing. A change in one tab is taken by the app's other tabs in that browser. These, and the Library's look, are kept in the browser's local storage with a copy in the workspace's database, which is taken back when a reload lost the newest of them |

| Workspace settings | |
| --- | --- |
| Shared | Every device that opens the workspace folder uses its settings, and a change on one is read by the others, as canvases are. Deleting the app's own data on a device keeps them |
| The first time | A workspace that has none yet takes those of the device that opens it, so nothing changes. A folder written by an older version keeps the settings each device had |
| Hidden items | Saved searches made with the Hidden items open stay on the device, in their own list, and out of a backup unless *privacy settings* are included; nothing of them is written to the folder |
| Limits | Saved searches made with the Hidden items open in an older version are in the workspace's list, as they cannot be told apart: remove those you do not want in the folder. When a sync tool keeps two copies of `workspace.json`, one device's settings are kept |

| Group | What it holds |
| --- | --- |
| Drawing and selection | Pen, colour picker model and layout, pen width and stabilizer, lasso filter, snapping, align to the selection box, grid spacing for Arrange, from how many things a drag is grey, initial shape and paint, the distance Fill gaps closes openings by, eraser |
| Painting | The painting tool on or off, whether the last painting opens again, the Paintings folder, a new painting's width, height and paper colour, how often an autosave copy of a painting with changes is kept, and the backups made on saving (see [Painting](#painting)) |
| Navigation | How `W` `A` `S` `D` choose the next object (nearest in view or anywhere, by layer or by name A to Z, in view or anywhere); focus on the object or keep the zoom; camera travel (style, time, longest trip, easing) and the wait at each tour stop; whether dragging near an edge pans the view, and how fast (Pan at the edge while dragging, Edge panning speed) |
| Shortcuts | Rebind any shortcut to a key or a chord; the full list is also on `?` |
| Notes | The Notes view, its alarms, their sound, desktop alarms, the week's first day and the inbox note; on a canvas, Panel or Window; the mode notes open in (Live, Source or Preview; Preview at first); colours in code, line numbers in code blocks, Keys in notes (Normal, Vim or Helix), Auto-surround selected text, Copy with properties; Save on close; a new note's name (a pattern, as screenshots have), the Notes folder new notes are filed in and the width of the Note tool's card; whether note cards show the whole note or a part (Note cards show), and which properties they show (Cards show properties); light or dark previews (Preview look); Write note properties, automatic dates, titles and renames on save; Repair note links; Note styles (headings, words, lists, tasks, tables) |
| Media and playback | Players: starting volume and step sizes. The library viewer: its edges (a click on the left or right goes to the previous or next item), how long the player stays while a video plays, slideshow time |
| Saving to the library | Extracted frames and PDF pages (format, quality, a page's resolution, folder, name, tags) and edited pictures (format, quality, folder, name, tags), and the folder and tags of what is saved to the library from the canvas, one pair for each kind: pictures from Export… (*Exports*, `export`), patterns (*Patterns*, `pattern`) and shapes saved as SVG (*Shapes*, `shape`); screenshots have theirs in the Screenshot group. **Pasted picture name**: a picture pasted from another app has no name of its own (browsers call it `image.png`), so it is named by this pattern, `pasted-{yyyy}-{mm}-{dd}-{hhmmss}` by default, with the words of a screenshot's name; a file copied in a file manager keeps its own |
| Folder settings | Every setting that names a library folder (notes, frames, pages, edited pictures, exports, patterns, shapes, screenshots) suggests the library's folders as you type; the arrows and `Enter`, or a click, take one |
| Screenshot | Format, quality, pattern, transparency, interface, clipboard, folder, name and tags |
| Appearance | Theme (system, light, dark), theme colour (or adaptive, from the canvas background), colourfulness, information shown, hints and tooltips, canvas pattern, object names, density (comfortable, compact, dense), round or sharp corners, Zen mode; panels: minimize inactive ones, how many stay open |
| Performance | Adaptive quality, fixed quality level, art file pictures on the canvas (quick or full size), memory for pictures, animation and its speed |
| Storage | Space used and whether the browser keeps the data; the library folder (choose it, move files in and out, the library index and its automatic saving); how saving is going; backups (export, Advanced export, changes only, files as ZIP, import); in the desktop app, where deleted files go and when `.trash` is emptied; *Start from scratch* (delete all data, after a warning with a backup offered first) |
| Privacy | The word that begins hidden mode, remembering the Hidden password until the tab closes, the passwords of the workspace and of the Hidden items, Lock now and New key; what stays on your machine |
| AI agents | Whether an AI agent on this computer may use canvast, its pairing code, and whether it may only look ([AI agents](#ai-agents)) |
| About and diagnostics | Version and diagnostics |
| Develop | Developer tools (see [Building from source](#building-from-source)) |

### Activity

See what was done, by you and by AI agents, and do it again or keep it: the **Activity** button at the top right (a clock), the palette's **Activity**, or the AI agent button.

![Activity on its You tab, 7 actions under Just now: Duplicate ×3 by a key with its icon in the colour of adding, then Flip horizontally, Select items, Tag items and Clear the activity, each DONE](docs/screenshots/activity.webp)

| | |
| --- | --- |
| Its window | Over everything, in every view, as a [Pins](#pins) window is: moved by its title, sized from its edges, kept where you put it, closed and opened again or after a restart; × closes it |
| Two tabs | It opens on **You**: your actions (and your macros' steps). **AI agents**, there while **Settings > AI agents** is on: theirs, each row naming the agent that did it (as its program calls itself: Claude Code, Codex…) |
| A row | Newest first, under when it was done (Just now, minutes ago, the hour): its command's icon in the colour of its kind of action as in the menus (Add, Delete, Move…), what was done, who did it when it was not plainly you (a key, the palette, a macro, an agent) and why it failed under it, and its state at the right: **DONE**, **FAILED**, **REFUSED** (not allowed, or yours only), **UNKNOWN** (no such command). The same action done again and again in a row (Move path, on whatever path) is one row with how many times; choosing it chooses every one. Hold the pointer on it for all of it |
| On a row | Its buttons show under the pointer: the target shows what it made or changed on the canvas; the circling arrows do it again |
| Choose rows | A row's box takes its icon's place under the pointer: tick them, or the box at the top for all: **Run again** does them in order, **Save as macro…** keeps them as a [macro](#macros). A step that cannot be done again (a stroke, a drop) has no box |
| Macros, Clear | At the top right: the play button opens the [macros](#macros); the bin clears all of this tab, the last hour, or what is older than an hour. Only the list is cleared: what was done stays done |
| How long | Until canvast closes, or **Settings > AI agents > Activity keeps** an hour, a day or a week (older actions go by themselves). The last 500 at most |

### AI agents

Let an AI agent (a program that speaks MCP, such as Claude Desktop or Claude Code) arrange a board, tag a folder of references or export pictures for you, while you watch and allow what matters.

> **Alpha.** AI agents are new and still changing. Every action is a command, and an agent uses canvast open, or the desktop app with no window through the [canvast tools](#canvast-with-no-window). Options and answers may change between versions; a command that is renamed keeps answering to its old name.

![Settings, AI agents: Allow AI agents turned on, a pairing code typed, Agents read-only off, Canvases agents use, and Activity keeps until canvast closes](docs/screenshots/ai-agents.webp)

Let an AI agent draw beside you, on its own view of the canvas, while you go on working.

![Shapes an AI agent has just drawn on a canvas, a still life of a ball and a box, its pointer labelled AI agent: Make an item on the last one](docs/screenshots/agents-drawing.webp)

| | |
| --- | --- |
| Turn it on | **Settings > AI agents > Allow AI agents**. Off until you turn it on |
| Pairing | Run the [canvast tools](#canvast-tools-without-the-app) and choose **Connect an AI agent**: they show a pairing code and what to put in the agent's settings. Type the code in **Pairing code**. The desktop app finds the code of the canvast tools on the same computer by itself: leave the field empty |
| What it can do | Every action of canvast is a command with a name: the agent lists them, then runs them with their options (which items, which colour, which folder) and reads what happened: what it made, changed or removed. A command that works on what is selected also takes the ids of the items to change (their fill, outline, words, place, size) and leaves your selection as it was. An edit that changed nothing says so, and a batch of commands answers with how many items it made, changed or removed (and their ids while they are few). It can also make shapes, sheets and texts with their fill and outline (a text's fill is the colour of its words), and read the items of a canvas (with their paint, and a pattern's settings), the boards and canvases, and a search of the Library |
| Your files | Before an agent sees the names of your files, reads them or puts one on a canvas, canvast asks **Let … use your files?** It asks once for each agent; your answer, **Allow** or **Cancel**, holds until the agent disconnects. Canvases with files on them count: their items' names are the files' |
| What asks you first | Deleting for good (*Delete everywhere*, Library items, canvases, boards), hidden items, replacing the workspace and writing files to the disk: canvast shows the agent's name (**Claude Code wants to…**, or **An AI agent wants to…** when it gives none) with **Allow** and **Cancel**. Deleting things from a canvas does not ask: Undo brings them back |
| What it never does | Passwords, unlocking hidden items, these settings, sharing on the network and erasing the trash for good stay yours |
| When it waits for you | If canvast is not the window you are in, the system tells you (**… is waiting for you**) and canvast's window asks for attention (the desktop app; a browser once it may show notifications). The agent is told you have not answered yet, and takes your answer when it asks again |
| Which canvas | The one open when it starts, and those it makes; each other one it asks for once (**Canvases agents use**: *Ask me*, *Any*, or *Only the open one*). It works in the background, in a view of its own: your canvas, zoom, selection and tool stay as they are, on the canvas you have open too |
| On your canvas | What you are dragging or typing in is left alone, and it waits while you draw. `Ctrl/⌘+Z` takes back your steps only, never its own |
| What it shares | Saved styles, settings and tags count for every canvas: before it changes one it did not make, it asks |
| Only look | **Agents read-only**: it can list, search and read, and changes nothing |
| Where it connects | To the canvast tools on this computer only (127.0.0.1), and only while it is on |
| Several agents | As many at once as you like, on this computer with the same pairing code: each has a name of its own (two of one program are numbered), its colour, canvas, view, selection and undo. A canvas is one agent's at a time: another is told who works there, and you can let it in. After a restart each goes on where it was |

#### Seeing what an agent does

Watch an agent work as you would watch someone at your desk: where it is, what it just did, and what it did before.

![Two studies on a dark canvas and, under them, a note an AI agent has just written, outlined, with the agent's pointer on it labelled AI agent: Make an item](docs/screenshots/agent-pointer.webp)

![The AI agent's pointer on the Pen button of the tools at the left, labelled with what it ran: the Pen tool](docs/screenshots/agent-control.webp)

![The AI agent button first of the buttons at the top right, before Activity, New note, Pins and Settings, its dot green: an agent is connected](docs/screenshots/agent-button.webp)

![Activity on its AI agents tab, an agent connected: what it did, newest first under Just now: Zoom to selection, Tag items, Put the selection on a sheet and Select items, each with its icon, An AI agent under it and DONE](docs/screenshots/agent-activity.webp)

| | |
| --- | --- |
| Its pointer | Labelled **AI agent** and what it did, it goes to what the agent made or changed (or to the selection) and fades after a few seconds; those items are outlined for a moment. Your view never moves for it |
| On the interface | When a command it runs is a control on the screen (a bar's button, a menu row, the Library's details, a note's toolbar), its pointer glides there with the command's name and shows a press; a batch's steps one after another. It is over every panel and dialog and never takes a click |
| Work off the view | The pointer waits at the edge of the view, turned toward the place, with a ring pulsing round it |
| The info bar | Says each action as it happens |
| The AI agent button | First of the buttons at the top right while **Allow AI agents** is on; its dot is green while an agent is connected, beats while one works, warns while one is paused or stopped, and is grey while it waits for one. Its tooltip says who works on which canvas |
| Its menu | Each agent with what it does and where: click it to see its canvas; **Pause**, **Stop**, or **Undo its work**, all it did on that canvas |
| What it did | **What they did**, in the button's menu, opens the [Activity](#activity) list, on its **AI agents** tab: each action, which agent did it, its state, **Go there** and **Run again**, and rows to save as a macro |
| Reduced motion | The pointer jumps instead of gliding, and the ring stays still |

### Accessibility

| | |
| --- | --- |
| Keyboard | Controls are keyboard reachable with visible focus; panels have title bars that work by keyboard |
| Screen readers | Status changes are announced; what is under the pointer while `Ctrl` is held is said through the hint line |
| Motion | The system's reduced-motion preference is honoured, and animation can be turned off |
| Contrast | Colour contrast is audited automatically, in both themes |

### Keyboard and pointer reference

Every shortcut can be changed in **Settings > Shortcuts**: press a key to change it (one key or a chord), **+** gives a command another key (two read *A or B*), its **×** takes one away, and ↺ puts back its own; a key that clashes with another command or the browser is asked about under its row. Its search box finds a shortcut by its name or its keys, typed or pressed (**Press keys**). `?` opens the full list. Defaults:

Change any shortcut, with a warning when two clash.

![Settings, Shortcuts: every command with its keys, in the dark theme](docs/screenshots/shortcuts.webp)

| Action | Input |
| --- | --- |
| Zoom at pointer | Wheel · trackpad pinch · `Ctrl`+wheel |
| Zoom at centre | `+` / `−` (`Shift` = 4× step) |
| Pan | Middle-drag · `Space`+drag · Hand tool · two fingers · `Shift`+wheel · arrow keys |
| Return to origin | `0` · `Home` |
| Turn the view · mirror it · straight again | `<` `>` · `Shift+M` · `Shift+N` |
| Tools | `V` select · `K` scale · `P` pen · `L` lasso · `H` hand · `T` text · `M` note · `U` shape · `Q` speech balloon · `J` comic panels · `B` path · `N` nodes · `C` sheet · `E` eraser · `R` reshape |
| Pins (a canvas or the library's pictures in a window above every view) | `Shift+R` |
| Undo · redo | `Ctrl/⌘+Z` · `Ctrl/⌘+Shift+Z` or `Ctrl+Y` |
| Copy · cut · paste · duplicate | `Ctrl/⌘+C` · `X` · `V` · `D` |
| Select all · clear · cancel a gesture | `Ctrl/⌘+A` · `Esc` |
| Delete | `Delete` · `Backspace` |
| Group · ungroup | `Ctrl/⌘+G` · `Ctrl/⌘+Shift+G` |
| Put the selection on a sheet · flatten | `Ctrl+Alt+G` · `Ctrl/⌘+E` (text to paths, a boolean group to one path) |
| Auto layout on or off (selected sheets), or a new sheet that lays out the selected objects | `Shift+A` |
| Flip horizontally · vertically (pictures, shapes, paths) | `Shift+H` · `Shift+V` |
| Bring to front · send to back | `Ctrl/⌘+]` · `Ctrl/⌘+[` |
| Bookmarks | `[` previous · `]` next · `Alt+1` … `Alt+9` go to bookmark 1 to 9 |
| Previous view · next view | `Alt+Shift+←` · `Alt+Shift+→` |
| Command palette | `Ctrl`+`Enter` (anywhere but in a field), or **Find** at the end of the Actions bar (`@kind` narrows it; commands can take a value; macros record and replay) |
| Context menu | Right-click the canvas |
| Search | `Ctrl+F` (library: `Ctrl+Shift+F`); on the canvas `#` searches tags and `@` bookmarks; `Ctrl`+`Enter` is the command palette and `?` the shortcut list |
| Focus on selection · fit everything | `F` · `F` again |
| Isolate selection · show all again | `Shift+I` · `Shift+I` |
| Step to next object | `W` `A` `S` `D` |
| Zen mode | `Z` (bars fade out until the pointer is over them) |
| Text editing | `Ctrl/⌘+B` · `Ctrl/⌘+I` · `Tab` nests a list item, elsewhere types a tab · `Esc` or `Ctrl/⌘+Enter` finishes |
| Resize | Drag a handle (with `Alt`, anywhere along a side): shapes, sheets and note cards stretch (along their own sides when turned), pictures, videos and other files keep their proportions; `Shift` keeps proportions, `Alt` resizes about the middle, `Ctrl` turns snapping off. One turned too little to be seen still snaps. A box stops at a small size and never flips. A note card lays its words out again for its new size; until then its paper fills the box |
| Turn | Drag the round handle above the selection (below it when the selection is near the top of the window); `Shift` turns by 15°; a double-click on it turns the selection straight again |
| Move straight | `Shift` while moving: only across or only up and down |
| Shift snaps | `Shift` while dragging snaps what is dragged: the Path tool's next point to 45° steps and a curve handle to 15°; a node across or down only; a Shift-press of the pen draws a straight line on from where the last stroke ended; a gradient's direction and a balloon's tail to 15°; a picture's crop corner keeps its proportions; a corner radius, an auto layout gap or padding to 5 px; a star's ratio to 5%; a text's padding in a shape to a quarter of its size |
| Same size | The **Size** menu in the Actions bar gives the selected pictures, note cards, shapes, strokes and text the width or height of the smallest, the middle or the largest of them, in proportion |
| Reset size | Several selected keep their layout: they move apart only as far as it takes to keep their gaps. **Reset size** in the Size menu on the Actions bar puts the selected pictures, videos, GIFs, sounds and note cards back to the size they are placed at, at the current zoom (one pixel of the file for one of the screen; a note card at Settings > Notes > Note card size), about their middle |
| Copy by dragging | `Alt` as the drag starts |
| Layer selection | `Ctrl`+click toggles · `Shift`+click selects a range |
| Jump to a zoom level | Click the zoom in the info bar, type `3000`, `2^-500` or `10^900`, Enter |

**Touch:** two-finger drag pans and pinches zooms; a two-finger tap is undo and a three-finger tap is redo; a long press on Select lists what is under the finger; a resting finger while another drags acts as `Shift`, two as `Alt`. Number fields change by dragging their name.

---

## Limitations

What canvast does not do today, for both versions, then each. **The limits that can cost you data or privacy are marked ⚠️.** None of the others is promised to change.

### Both versions

#### Content

| Area | Limitation |
| --- | --- |
| PDF | Forms are shown but not filled; links to the web are not opened; a password is asked each time and a card shows no picture of such a PDF; a font a PDF does not carry comes from the system, and East Asian text that needs one may not show |
| 3D | GLB, glTF, STL, OBJ, PLY and Blender files only, one file each: what lies in another file (an OBJ's materials, a glTF's textures) and compressed glTF are not read; a model over 1 GB does not open, and over 512 MB has a plain card. A Blender file shows its mesh objects as last edited, in plain grey: modifiers, geometry nodes, curves, text, materials and textures are drawn only in Blender (tested with files of Blender 4.2 and 5.3) |
| 3D line art | On a model of millions of triangles, lines from its edges come a moment after the view; placed lines are paths only, without the model's surface |
| Place in a file | A PDF's page, a comic's page or a model's view is kept when its view closes, not at each turn |
| ZIPs | A text inside is shown up to 2 MB (a bigger one is imported to be read); one import takes at most 5,000 files; comic books as `.cbr` or `.cb7` are not read (a card says to open them in a comic reader) |
| Painting | Not yet: animation (frames on a timeline) |
| Painting | A brush's blending mode beyond the brush bar's list (picked from a pie: Linear Burn, Hard Mix and the rest of the layer's modes) paints its strokes; the Fill tool, gradients, shapes and Fill or Stroke Selection paint with Normal then |
| Painting | Quick keys: soft proofing and onion skins are not among the toggles (the painting has neither yet); Detach Canvas and Lock Toolbars are not actions here |
| Painting | **New Document** has one colour space (8-bit RGB with alpha, sRGB), square pixels and no artboards; its presets give a size only |
| Painting | With a very big brush, a wet or smudging brush or an airbrush, the paint can trail behind the pen while you paint and go on for a moment after you lift it; doing something else then waits for it to finish |
| Painting | The web version, opened as a file, lays a big brush mark on one core: the browser lets helpers share memory only with the desktop app's page |
| Painting | A big brush's quick preview is softer than the stroke (it is painted on a smaller copy): the same marks, its textures and thick paint less sharp; the stroke in full replaces it. Multibrush, mirror copies, the clone brush and painting the selection have no preview. On a very big file the copy is made smaller, so the preview is softer; a filter layer or mask whose filter Krita previews in full (such as Unsharp Mask) keeps its full sizes on the copy, so it looks a little stronger there until the stroke in full replaces it |
| Painting | Checkpoints last while the painting is open: they are not saved in its file |
| Painting | Autosave keeps a copy of the painting shown only, not of the others open in tabs; unnamed autosave copies are kept in the Paintings folder as ordinary files (hidden only for a copy of a hidden item's painting), and backups always sit beside their file (the original can also put them in your home or temporary folder) |
| Painting | ⚠️ Brushes, palettes, gradients, patterns and layer styles saved into the resource folder are not hidden, even when made while painting a hidden item |
| Painting | ⚠️ What was copied in a hidden item's painting is followed only into **Paste into New Image**, while canvast stays open: pasted into another painting, onto a canvas or in another program, it is not hidden |
| Painting | A picture replaced, or a `.psd` saved again, keeps no backup of itself (its older version goes to the trash); a picture keeps 8 bits a channel and no layers, and its metadata (camera data, colour profile) is not written back |
| Painting | A `.psd` is written in 8-bit RGB with pixel layers only: vector, fill, filter and clone layers go in as their pictures, a layer keeps one mask (its first transparency mask), and layer styles, adjustment layers, text and vector shapes of a `.psd` are not read (their layers open as their pixels); CMYK, Lab, indexed and 1-bit files do not open |
| Painting | A `.clip` only opens (never saved as one): its vector, text, gradient, tone and 3D layers open as the pictures they show, and its filter (correction) layers and animation are left out |
| Painting | A `.kra` written here gives the original its vector layers as shape layers (texts as the outlines of their letters, so not editable as text there; one holding a picture or a letter in a system font as its picture; every shape as a path, which looks the same but no longer has the handles of the original's rectangle or ellipse tool) and its file layers as file layers, which find their file by its path from the painting's folder (the file must be at that place on the disk for the original); all come back whole in canvast. One made by the original opens its shape layers as vector layers (one holding text or a picture, and an SVG the canvas cannot read, as its picture, so text made in the original is no longer editable text after canvast saves it), and without its animation. A file layer whose file is not in the Library at its path opens empty, its path kept and written back. CMYK colours are turned into RGB plainly, without the file's colour profile, so they can look a little different; a CMYK, Lab or grey file, or one of 16 or 32 bits a channel, is saved back as 8-bit RGB in sRGB, so its depth and colour profile are not kept. A layer with a colour profile of its own, other than the image's, is saved back under the image's. Another colour space (XYZ, YCbCr…) opens as its merged picture in one layer |
| Painting | Layer styles have every effect of the original but Bevel and Emboss's Technique (which the original keeps but does not use) and its Stroke Emboss (which it lists but does not draw); every contour is Linear, a glow is filled with its colour only (not a gradient), the Stroke does not first harden the layer's edge as the original does (a soft edge can show a faint fringe under it); a copied style pastes only inside the app |
| Painting | A layer style library (.asl) carries each style's effects but not its gradients, patterns or contours (a style read from one takes the default gradient and pattern, and Linear contours), nor the global light's angle; a style library inside a bundle is listed but New Style saves only into the resource folder's own *CustomStyles.asl* |
| Painting | The filter window keeps no presets of a filter's settings; a curve has at most 64 points, and its first and last points stay at the left and right edges; only the filters with a key of their own can have one; G'MIC is not built in; palettes give only their RGB and grey colours; Halftone's screen can't come from an expression yet; the gradient and multigrid screens take a gradient from your resources rather than one edited in the window, and the gradient screen's Dithering uses the Gradient tool's own fine pattern; a pattern is picked from the Patterns panel's list, and the default dither pattern is only there once you bring it in; Auto Levels on one channel reads the colours you choose as their lightness |
| Painting | Stroke Selection paints only on pixel layers: on a vector layer it does not yet add the edge as a shape, as the original does |
| Painting | Separate Image reads a clear pixel's colour as black: a browser keeps no colour where nothing shows. Its window has no **Downscale to 8-bit** (paintings here are 8-bit) and no **Activate the current channel** (layers here have no channel switches) yet |
| Painting | Only paint layers keep pixels outside the painting (moved, transformed or pasted there, or kept by Resize Canvas); a mask, filter layer or group holds nothing outside it. A crop and the Image menu's other changes cut what falls past the painting's new edges, so making the canvas bigger again does not bring it back |
| Painting | Scale, rotate and shear start the painting's undo history again, as a crop does: undo takes the change back first, then the steps before it |
| Painting | A file layer keeps its picture where it is when the image is turned, sheared or scaled; a transform mask's own scale and turn stay as they were |
| Painting | A filter layer that reads the whole picture at once (rather than round each pixel, such as Small Tiles) is worked out again over the whole painting for each change: in a big painting each stroke under it lands a moment later; inside a group, or as a filter mask, every layer is drawn again for it |
| Painting | In the Layers panel, a group's small picture shows its layer styles and filters at their size in the painting, so a shadow or a blur looks a little larger there than in the painting |
| Painting | A layer in a blending mode the browser's canvas lacks (all but Normal, Multiply, Screen, Overlay, Darken, Lighten, Colour Dodge and Burn, Hard and Soft Light (SVG), Difference, Exclusion, Hue, Saturation, Colour, Luminosity, Addition and Erase) is mixed pixel by pixel without the graphics card, so a large painting with one shows changes more slowly; brushes, fills and layer styles keep the canvas's modes |
| Painting | Strokes are drawn by the browser's own canvas: on a computer without a usable graphics card, very large brushes on a very large painting can lag |
| Painting | A painting is at most 8192 px a side; each layer of 4000 × 3000 px takes about 48 MB of memory while it is open |
| Painting | Saving often fills the trash with older versions, as notes do: the trash's own settings empty it |
| Painting | ⚠️ A palette's changes are kept in memory until **Save palette** or another palette is loaded: closing the app before that loses them. A palette is not kept inside a painting, a lock lasts until the app closes, and swatches are 8-bit sRGB colours (others in a file are left out) |
| Painting | Snapshots last only while the painting is open, are not saved with it, and start again empty after a crop or a change of the painting's size |
| Painting | The mirror lines' places are not saved with a painting; mirror painting does not mirror a shape's fill, nor a stroke made by a command alone |
| Painting | Wrap Around Mode wraps the brush, line and shape tools only (not the fill, selection or other tools, nor a press outside the painting with them), and a Multibrush making more than 200 copies is not wrapped |
| Painting | In a browser, `Ctrl`+`Shift`+`W` closes the browser window, not the paintings (use the File menu's **Close All**); `Ctrl`+`Q` may quit the browser instead of the paintings (use the File menu's **Quit**); Save Incremental Version has no key (`Ctrl`+`Alt`+`S` is Save checkpoint) |
| Painting | Split Layer stops at 256 colours (raise the Fuzziness for a photo) |
| Painting | Save Vector Layer as SVG writes shapes only: text, pictures and other items of the layer are left out, as in the canvas's own SVG export |
| Painting | On the global selection mask's row only brush strokes paint the selection (fills, filters and the other tools still work on the active layer), and the stroke shows when the pen lifts |
| Painting | Of the original's General › Tools settings, CMYK blending has no use (no CMYK) |
| Painting | One author profile only (the original keeps several); Document Information has no Last printed, Type or Path; the Performance settings are not built (the browser manages memory and threads) |
| Painting | A text tip's font is a font installed on the computer, typed by name (no font list; an unknown one is drawn in the sans serif); text tips are painted without the graphics chip |
| Painting | A colour picture tip's way of painting and its brightness and contrast come from its preset (the brush editor does not set them yet); it is painted without the graphics chip, its lightness map at full strength, and its colours from the stroke's colour (not changed dab by dab) |
| Painting | A Colour Smudge brush's thick paint is kept only while the painting is open, and it starts again after an undo or any other change to the layer; its Paint Thickness page is not greyed out without a lightness tip |
| Painting | On the Artistic Colour Selector a drag on a smooth ring or the strip keeps the colour when let go (the original's changes it as it moves) |
| Painting | Gamut masks are used by the Colour panel's *Colour disc* and the Artistic Colour Selector only (not the other layouts of the colour picker), and a mask's turn is not saved into its file; a mask's shapes are read from paths, rectangles, circles, ellipses and polygons |
| Painting | Views of one painting are tabs: two views are never shown side by side, and a view's own zoom is not kept when the painting is closed |
| Painting | Configure Toolbars has the one painting bar, and cannot change an action's icon or text |
| Painting | Manage Resource Libraries lists bundles only (not the resource folder itself) and cannot create or edit a bundle |
| Painting | Manage Resources picks one resource at a time, edits only brush presets' tags, and has no Create a Bundle or Save Tags to Folder; it lists only the types the painting reads |
| Painting | The On-Canvas Brush Editor is a panel, not a box floating over the painting; its properties are chosen from a menu in a fixed order (no Up and Down), and the tip's spacing is not among them |
| Painting | While a gamut mask is edited, another mask cannot be picked, the selector keeps the last mask until Preview, and an edited mask's shapes come back as one traced shape |
| Painting | A MyPaint brush's settings that follow the pen are kept from its file but not drawn in the editor (only their base values change); it has no Airbrush page, so a pen held still adds no dabs, and Posterize and smudge buckets are not drawn, as in the original |
| Painting | A Tangent Normal brush has no Texture or Strength, and ignores a mirrored view |
| Painting | A Clone brush has no Correct the perspective, Texture or Strength; its dabs build up where they overlap, and its source is forgotten when the painting closes |
| Painting | A Filter brush's Filter page shows its filter's plain settings only: a filter's curves, gradient or palette (Colour Adjustment, Gradient Map, Palettize) come from the preset and cannot be changed there |
| Painting | A Shape brush fills with the colour only: a preset that fills with the pattern is brought in with the colour |
| Painting | A Deform brush has no **Use counter** tick (the original's does nothing that can be relied on); its Rotation option is added to its angle as the original adds them |
| Painting | A Hatching brush has no Texture or Strength pages; lines thicker than 1 px are smoothed by distance, close to the original's |
| Painting | A Grid brush's Anti-aliased pixel shape (a line widening from 1 to 10 px) is drawn as ten pieces of growing width |
| Painting | A Spray brush's picture particles (its Image shape) are not read: ellipses stand in; its distribution curves are read from the brush file but not drawn in the editor |
| Painting | A Sketch brush's lines wider than 1 px have square ends and are smoothed by distance, close to but not exactly the original's |
| Painting | Show Canvas Only hides the painting's own bars and panels, not the app's around it; it has no Scrollbars choice, as the painting has none; a browser may refuse full screen, and `Esc` leaves full screen but not Canvas only |
| Painting | Saved reference images keep each picture inside the file, even one linked to a Library item; a file that links to a picture on a disk loads without it. An assistants or reference images file is saved into the Library under the painting's name and loaded from the Library, not from a folder of your choice |
| Painting | A fill layer has every generator but the expression one (SeExpr, a scripting language), and its pattern cannot be turned round X or Y (in depth) |
| Painting | The Move tool does not move a vector layer: its shapes move with the vector tools |
| Painting | Equal spacing is caught by the Move tool and by a move of the whole picture in the Transform tool's Free and Perspective modes; points dragged in Warp, Cage, Liquify and Mesh do not catch it |
| Painting | Equal spacing measures a layer by the box round its pixels; fill and filter layers, which show over the whole painting, are not in a row |
| Painting | A transform mask keeps a free transform and a perspective: the Transform tool's Warp, Cage, Liquify and Mesh do not work on it, nor on one from the original's file whose box is turned (its properties, `F3`, change that one) |
| Painting | The Transform tool's turn in space, a perspective, a warp, a cage, a liquify or a mesh is drawn with plain smoothing between four pixels, and the preview of a warp, a liquify or a mesh is worked out at full size, so it can lag on a large painting |
| Text | No Indic shaping; other computers can wrap missing characters differently |
| Text | Letter spacing, case, OpenType features, outline, gradient and the paragraph options are the whole text's, never a few selected words' |
| Text | Trim space takes the side space of each line's first letter only on left-aligned and justified lines (the last letter's on right-aligned ones); centred lines and texts on a path or in a shape are not trimmed |
| Text | Letters filled with objects show a plain colour while they are typed |
| Turned view | While the view is turned by other than a quarter, the picture is a little softer, **Fit all** can leave corners out of the window, and the pointer's resize arrows do not turn with it |
| Own brushes, symmetry | A brush is at most 60 items, one line at most 2,000 of them; pictures are not repeated by Symmetry; both are for the open canvas, not a pinned one |
| Reshape | A video, a GIF, a sheet and a live boolean group are not bent; a smudge, a soften and a print look are pictures and do not follow what is under them when it changes, and each keeps a file in the library |
| Light | Its shadows are set when it is run, not as you move things |
| Trace | The subject is told by its colours: one like its background needs a point on it (AI agents), or a mask by hand |
| Export for print | The PDF is RGB; which colours will print duller is an estimate |
| Film | It follows the layers from back to front, not the order things were drawn in |
| Objects fill | A picture of the library fills shapes only, not an outline or letters; a pen stroke and the line round letters are one colour |
| Text | While a text with a gradient on a card is typed, its words show the gradient's first colour; a text's line limit shows all its lines while typed |
| Partial backups | ⚠️ An Advanced export can only be added, never used to update a workspace. Links in notes to items left out find nothing until those items are there |
| Pins | A pinned canvas edits text, lists what lies under the pointer and searches only through the main view; the Actions and Properties bars follow the main view |
| Dragging | Of more than 300 things dragged at once, they show over what lies above some of them, and things far outside the view come into it only once let go |
| Pins | A pinned canvas is for looking and arranging: a text is written or edited, the list of what is under the pointer opened and the canvas searched in the main view; Always on top is a picture of the window, updated as it changes, not a window you can work in |
| Comic pages | Panels are convex: an L-shaped panel is two panels |
| AI agents | In alpha: command options and answers may change between versions; many commands work only on what is selected |
| AI agents | With no window only through the desktop app and the canvast tools; in a browser, canvast must be open |
| AI agents | `svg.insert` as shapes leaves out the SVG's pictures (as a picture it keeps them, in the library), and `<pattern>` fills, arrow heads, filters other than a plain blur and the rules of a `<style>`; the answer names what was left out. Its text, and a path's, is 100,000 characters at most |
| AI agents | `read.image` is 2,000 px on its longest side at most; a big one with photos comes as JPEG. An agent started before canvast was updated must be started again to see pictures |
| AI agents | The canvast tools need Node.js 20 or later |
| AI agents | On a canvas you do not have open, an agent draws, edits, reads and sees; the clipboard, exports, picture adjustments, bookmarks and comic pages are for the open one. Its undo steps there last while canvast keeps the canvas ready (the last three) |
| AI agents | canvast with no window needs the desktop app and a workspace not open in another canvast; `export` exports the canvas the workspace opens on, all of it |
| AI agents | Off the view, the pointer finds only items in the canvas's own space, not items deep inside a nested frame (the info bar and the list still say what it did) |
| Concealed folders | A view filter, not privacy: no password, nothing encrypted, the files stay readable on the disk. The canvas's font list and texture picker still offer their items |
| Adjustment shapes | In an SVG, what is under one is written again through its filter; made into shapes again, it comes back as a plain path |
| Saturation in SVG and video | An SVG and a playing video or GIF keep a colour's luminance when they take its colour away or place it on a gradient map, not how light it looks: the grey of a strong colour can differ a little from the canvas's |
| Blur types, pixelate | An SVG writes a motion, zoom, spin or one-sided blur as a soft one (its advanced settings with it) and leaves out pixelate; a surface on a shape's fill is a repeated picture; a playing video or GIF shows a soft blur, no pixelate and no surface |
| Surface | Kept as a share of the item's size; seen from so far that one repeat is under 24 px, it is not drawn |
| Colours along a pen's line | By command only (`colors`, `fade`); outlined or made a path, the line has one colour |
| Gradient mesh | Made by command only: in the colour picker it shows as a gradient of its top and bottom colours, and a change there makes it one. An SVG holds a picture of it; a PDF of it is a picture |
| Skew and perspective | Not for a sheet, a video or a GIF. Curves get more nodes; an outline keeps one width, near and far. A skew is by command only |
| Perspective by hand | What is not applied yet is gone when you open another canvas. While you drag, a picture shows softer and over everything. Not for pictures in a Pins window. Only the Perspective and Ground Plane guides have points to snap to |
| Pictures by path | Only through the canvast tools, which read the file on the agent's own computer; 20 MB at most |
| Text in a shape | While typing, the lines are straight, in a box in the shape; they take the shape's flow when you finish |
| Text in a shape | A text moved on its own goes back into its shape; on a turned balloon the words stay upright |
| Text on a path | A text set along a path by an older version does not follow it until it is set again |
| Speech balloons | Connectors join balloons in the same frame; two far apart in zoom may not connect |
| ⚠️ Notes | No autosave and no version history: a saved note replaces the file |
| Notes | Markdown holds no fonts, sizes or alignment: notes have none (inline HTML can colour words). Rich text notes of older versions (`.note.html`) open as pages of the library, not as notes. Embedded web pages (YouTube, posts) and PDF export are not in the editor: they need a server or another library the app does not ship. A table's cells hold inline Markdown on one line. HTML other than the simple tags (kbd, u, sup, sub, mark, s, del, ins, small, b, strong, i, em, span) is drawn only in Preview, cleaned of scripts. No grammar or spelling check of the app's own. Obsidian's `![[embed]]` shows its picture in the editor when it is one, and stays as written when it is another kind of file. Saving is manual (no autosave while you work; **Save on close** saves on leaving a note) and there is no version history: a saved note replaces the file |
| Notes view | Alarms ring only while the app is open (one missed in the last day rings when it opens). An event made here is kept in the computer's own time; one read with a time zone is written back in UTC. A calendar shows events that repeat by day, week, month, the nth weekday of a month or year; rarer rules (several weekdays of a month, by week number) show only their first time. Week and Agenda have no hours grid: events are listed in their day. In a browser, Ctrl+W and Ctrl+Tab may belong to the browser (use Ctrl+Page Down and Page Up). A minimized window may ring an alarm up to a minute late. Notes larger than 2 MB are listed but their tasks are not read. Its sidebar has no Properties list (a property is searched for in the Library); in a library of 20,000 items or more its counts are of the notes read so far. A note is open in one tab at a time: opening it in another split moves it there. |
| Angular gradient in SVG | Exported as a picture, not vectors, with a warning |
| Varied fills | Repeat after 16 to 31 cells |
| Pattern | No rotated sheets; at most 600 shapes |
| Auto layout | A masonry and justified rows resize the objects; a turned sheet has none; a sort rule cannot order by colour |
| SVG import | No text, patterns or markers from inside an SVG |
| Adjustments and shadows | Not on a playing video or GIF; only shapes keep them in SVG |
| Boolean groups | No per-corner radii |
| Fill gaps | Only closed places, or slits under the closing distance |
| Eraser | Trims strokes, not vector paths |
| Files | 256 MiB per file in a browser; no such limit on desktop |
| Clipboard | Pasting back needs nothing else copied since; Cut puts text only |
| Video | Only what the built-in engine plays: HEVC does not, on desktop or in most browsers |

#### Content limits, in full

| Area | Limitation |
| --- | --- |
| PDF | Forms are shown but not filled, and links to the web are not opened (links inside a PDF are followed). A PDF's password is asked each time it opens and kept nowhere, and its card shows no picture. A font a PDF does not carry comes from the system, and East Asian text that needs one may not show. The library's search reads PDFs up to 128 MB and 2000 pages |
| 3D | Only GLB, glTF, STL, OBJ, PLY and Blender files are read, one file each: an OBJ's materials, a glTF's textures in other files and compressed glTF are not. A Blender file shows its mesh objects as last edited, in plain grey (no modifiers, geometry nodes, curves, text, materials or textures). A model over 1 GB does not open, and one over 512 MB has a plain card. Without 3D graphics in the browser or machine a model stays a card |
| 3D line art | Lines from a model's edges are worked out off the page, a view at a time: on a model of millions of triangles they come a moment after the view, and coarser while it turns (*The picture* keeps up with any model). Placed lines are paths only: the model's own surface is not placed, and an SVG holds it as a picture only when the lines are over the model. Hidden edges, shading and hand-drawn lines come only from the model's edges |
| Place in a file | The page or view a file was left at is written to the library when its view closes, not at each page turned: each write is a change of the library, and in the desktop app a write of its files, which made turning pages lag. Bookmarks are written at once |
| Text | Complex scripts that need Indic shaping are not supported; OpenType positioning goes no further than kerning. Characters missing from the interface font fall back to a system font: their width then comes from the browser, so such text can wrap differently on another computer and pixelates at extreme depth |
| Note zoom | Only a note's text grows; pictures keep their size |
| Size menu | Locked objects, sheets and a flat line on the side it has no size are left out. Objects at different depths of the canvas keep their layout separately, so they could overlap |
| Notes | Markdown cannot hold fonts, sizes, alignment, table styles or the page layout: such a note is saved as a rich text note (or that formatting is dropped). Math, embedded web pages (YouTube, posts) and PDF export are not in the editor: they need a server or another library the app does not ship. A save changes only the blocks that were edited; those are written in one spelling (`- ` for lists, `**` for bold, ` ``` ` for code, an underlined heading as `#`). Obsidian's `![[embed]]` shows its picture in the editor when it is one, and stays as written when it is another kind of file. Saving is manual (no autosave while you work; **Save on close** saves on leaving a note) and there is no version history: a saved note replaces the file |
| Angular gradient in SVG | SVG has no sweep gradient, so an SVG holds a picture of it (up to 384 px a side, about 300 KB), not vectors; the Export dialog, Save as SVG and Copy as SVG warn. A PDF of such a shape is made as a picture, and picture exports are exact |
| Varied fills | The copies of a varied texture repeat after a block of 16 to 31 cells |
| Pattern | A rotated sheet or shape is refused. A result is at most 600 shapes. Ungrouping a pattern, or moving one of its shapes out of its group, ends its link with the panel (the shapes stay as ordinary ones). Resizing the sheet makes the pattern again at the new size from its settings and seed, so a generator whose layout depends on the size (how many waves fit, say) can place its shapes differently |
| Auto layout | A turned sheet cannot have one. A masonry and justified rows resize the items to their places: a pen stroke and a turned object are scaled as a whole, text only gets wider (it wraps again). A grid places spanning items row by row in order, so a hole a big item leaves is not filled by a later small one. A sort rule orders by what the canvas holds (a picture's name as placed and when its file came into the library, a text's first words, size, kind), not by colour; a picture placed before it kept its date gets it from the library when a date order is chosen. Lengths of a saved layout style are px as seen when it was saved |
| SVG import | Text, patterns, markers and filters other than a plain blur inside an SVG are not imported; a dropped SVG file is placed as a picture (make a vector copy to edit it) |
| Adjustments and shadows | Shadows are not shown on a video or GIF while it plays. Adjustments (and shadows) are written to an exported SVG only for shapes (not pen strokes or text), as an SVG filter that matches the canvas closely but not exactly (curves, levels and the gradient map are sampled; grain differs). A shape bigger than about 8 million pixels on screen is drawn unadjusted. Grain on a shape is fixed to the screen pixels, not to the shape |
| Boolean groups | Per-corner radii on a boolean result are not available |
| Fill gaps | Only places closed in on every side, or by slits narrower than the closing distance (on the screen, at the zoom you are at), are gaps; a wider opening leaves the place unfilled |
| Eraser | Trimming works on strokes, not on vector paths |
| Files | In a browser, imports are limited to 256 MiB per file; the desktop app has no such limit |
| Concealed folders | Concealing is a view filter, not privacy: there is no password and nothing is encrypted, so the files stay readable on the disk and in exports, and the items still show on the canvases they are placed on. The canvas's font list and texture picker still offer a concealed folder's fonts and pictures. Hide (see [Privacy and hidden items](#privacy-and-hidden-items)) keeps items out of view for real |
| Adjustment shapes | SVG cannot read what lies behind a shape: an exported SVG writes what is under an adjustment shape again, through its adjustments, cut by its outline (other programs show it as on the canvas). Made into shapes again in this app, the copy is left out and the adjustment shape comes back as a plain path, which cannot be one. A blur over a large, busy area is drawn again whenever what is under it changes |
| Adjustment shapes over much of the view | A blur or sharpen still slows panning a little (a frame about 25 to 40 ms on a test machine); grain, pixelate and the colour adjustments pan smoothly |
| Saturation in SVG and video | A filter cannot measure OKLab lightness: an exported SVG and a playing video or GIF take saturation away (and place colours on a gradient map) by luminance in linear light, the closest a filter comes. A strong colour's grey can then differ a little from the one on the canvas, which keeps its OKLab lightness |
| Blur types, pixelate | SVG has only a soft blur: a motion, zoom, spin or one-sided blur is written as a soft one of the same width, and pixelate is left out (the exported picture formats draw both). A playing video or GIF is adjusted by the browser's own filter, which has a soft blur only and no pixelate; its paused frame shows them |
| Clipboard | Ctrl+C keeps the real objects for pasting back only while nothing else was copied: a picture copied for other apps pastes back as the objects only if the window kept the focus and the app copied nothing else in between (otherwise it comes back as a new picture, and shapes as an SVG import or a picture). A copy of a single picture, GIF or video is one PNG (a GIF or video is its current frame); files such as audio and PDF cannot be put on the system clipboard by a web page; Cut puts text only |
| Video | Only what the built-in browser engine plays: HEVC (H.265) video, the format of many phones, does not play in the desktop app or in most browsers (the viewer says so; *Open externally* plays it in the system's player), and shows as a card on Firefox for Android (it still plays from the player) |

#### Scale and precision

| Area | Limitation |
| --- | --- |
| Far trips | Over 20,000 levels and a view apart, the camera switches instead of flying |
| Camera precision | Within 2^-96 px after zooming out 4,096 levels past the deepest point and back |
| Very deep views | No limit, but each level costs more CPU per frame |
| Dense scenes | Zooming shows a scaled image, exact about 150 ms after you stop |
| Far zoom-out | Too-small content is a soft mark you cannot select |
| Very large documents | A million objects: about 940 MB and 6 s to load |
| Undo on a canvas | The last 500 steps, or about 64 MiB of them if that comes first: big edits (pictures, patterns, large drawings made or changed) keep fewer steps. Moving or duplicating something big costs little, as steps share its points |
| Large libraries | From 20,000 items on desktop, listed in pages; no *Similar pictures*, no counts on saved searches, no list of an item's copies in its details |
| Copies of a file (desktop) | A copy found in another folder is an item of its own on desktop only; placed on a canvas it is its first item, and a backup carries it as its first item (not its own name, folder or tags) |
| Frame rate | Measured on one desktop machine only |

#### Scale and precision limits, in full

| Area | Limitation |
| --- | --- |
| Far trips | A trip to a bookmark that is more than a view apart and more than 20,000 levels of zoom away is not flown: it zooms out 24 levels from here and in to there, switching where both are tiny (with a brief dip to dark, unless turned off). A trip to a place within a view, however deep, is flown |
| Camera precision | After zooming out more than 4,096 levels beyond the deepest point and back in, the view returns to within 2^-96 px of the file rather than exactly |
| Very deep views | Magnification has no limit, but each level of depth enlarges the numbers involved, so extreme depths cost more CPU per frame |
| Dense scenes | With hundreds to thousands of objects in view, a zoom shows a soft picture while it moves and the sharp one a fraction of a second after it stops. A long fast zoom out started before the view has rested shows a very soft picture at first |
| Small text far out | Text too small to read is drawn as a grey line per line of words, while zooming too; a zoom out over text near that size can look a little softer while it moves |
| Dragging thousands | From 500 things selected (a setting), a drag shows one grey rectangle instead of them; grabbing tens of thousands still pauses for about a third of a second |
| Far zoom-out | Content too small to draw is shown as a soft mark in its own colour (pictures as grey). Marks cannot be selected; zoom in to edit |
| Very large documents | A board of one million objects needs about 940 MB of memory and about 6 s to build its index on load |
| Large libraries | The Library draws only the cards near the view, so scrolling stays smooth however deep you go (measured with 20,000 items: opening about 1 s, wheel scrolling at 60 frames a second at the top and at the end, no stall while typing a search). Search results are redrawn when typing pauses for a quarter of a second. A thumbnail missing from storage is made from its file, three at a time. Backups of many gigabytes have not been measured; an import holds about one 128 MiB batch of files in memory at a time, and each canvas is read whole. In the desktop app a library of 20,000 items or more is listed a page at a time: only the cards near the view are read, and search, sort and counts are worked out where the library is kept; *Similar pictures* is then not offered (it reads how every picture looks), and a selection of more than 5,000 items shows its count but not its size. Measured on a GitHub runner with a million files: the app opens in about 8 s and the Library shows them all about 2 s later (about 500 MB); the first open on a new device takes about 2 minutes; a file put into `library/` from outside is listed in about 3 s |
| Frame rate | Measured on one desktop machine, and panning and zooming on GitHub's Linux machines in Chromium ([the pan and zoom standard](#the-pan-and-zoom-standard)); no results exist for Firefox, phones, tablets or other device classes |

#### Platform

| Area | Limitation |
| --- | --- |
| Rendering | The canvas is Canvas 2D, on the main thread. While a zoom moves, the last picture is shown scaled (soft) and the sharp one is drawn a band at a time once the zoom has held still for a moment; on a very full view zoomed far out, one band can still take a frame of about a tenth of a second. A 3D model draws with WebGL in its own view |
| Collaboration | Only looking: the desktop app shares a workspace read-only on the local network. Nobody can edit together; the single file never connects anywhere |

### The browser version

| Area | Limitation |
| --- | --- |
| ⚠️ Storage | Browsers cap it; when full, imports are refused and edits wait. **Back up workspace regularly** |
| Library size | Not for a very large archive; a Chromium library folder removes the limit |
| What to do about it | Keep long-term collections in your own folders |
| ⚠️ Library folder | Files removed there show as missing, outside the browser's protection |
| ⚠️ Origin | Data belongs to the browser profile: another browser, profile or private window starts empty |
| Browsers | Tested in Chromium and Firefox on Linux; Safari is untested; touch by emulation |
| Eyedropper | Picks only from what is drawn (the canvas, pictures, videos): not the bars, panels or text; pictures fitted inside their box are read stretched |
| ⚠️ Passwords | Gates, not encryption: they do not stop someone with access to the storage or an export, and cannot be recovered |

#### Browser limits, in full

| Area | Limitation |
| --- | --- |
| Library size | The Library manages the files your projects use. It is not meant to hold a very large archive. Files are stored in the browser's storage for local files, whose size limit depends on the browser and on the free disk space, so a library that grows past it stops accepting new files, says so in plain words and loses nothing already stored. canvast asks the browser once to keep the data under storage pressure, and warns once when 80% of the browser's quota is used. In Chromium a *library folder* removes the limit (see Library); Firefox cannot offer one |
| What to do about it | Keep working files in canvast and long-term collections in your own folders. Use `.canvast` backups to move finished projects out, and *Delete…* in the library to free space |
| Storage | Browsers cap local storage, and the cap grows once the browser agrees to keep the data (*Protect it*, Settings > Storage): Firefox allows at most 10 GiB (or 10% of the disk, if smaller) before that and up to half the disk after, Chromium about 10 GiB (a Chromium library folder is not counted). Settings > Storage shows the current figure. With a library folder, files in it are outside the browser's protection: files removed there show as missing, and each session needs one click to allow access again. When the browser's storage is full, an import is refused with a notice that points to the backup and to *Delete from library*; edits stay queued and the indicator shows the error. Export backups regularly |
| Origin | Data belongs to the browser profile. Another browser, profile or private window starts empty |
| Browsers | Tested on Chromium and Firefox on one Linux machine. Safari has not been tested. Touch is tested by emulation |
| Passwords | In the browser the workspace and Hidden passwords are gates, not encryption: the data is stored as it is, so they do not stop someone with access to the browser's storage or to an exported file that includes hidden items. They cannot be recovered. The workspace password is asked at every open and reload |

### The desktop app

| Area | Limitation |
| --- | --- |
| Sharing | Read-only, on the local network only (no internet, no relay). A browser guest sees a certificate warning once: the sharing computer makes its own certificate |
| Sharing | ⚠️ Anyone with the code still needs your Allow, but an allowed device sees the whole workspace until you remove it. Hidden items are shared only when you turn that on, and stay encrypted on the way |
| Sharing | ⚠️ A file manager showing the *Hidden* folder may keep its own thumbnails of what it shows (outside canvast, unencrypted, often in `~/.cache/thumbnails`); turn thumbnails off for remote folders in it, or clear them |
| Sharing | Through the folder, only a device with its own login and the right for it can add, change, move or delete, and only in *Library*; *Hidden* is never written there. A file put there is at most 256 MiB. Apps that need WebDAV locks to write (some versions of macOS Finder, Windows) can only read |
| Sharing | Finding shared computers uses one UDP broadcast (port 47321); a network that blocks it needs the address typed. A guest's browser keeps what it saw in its own storage, like any site |
| Platform | Linux only; other systems are out of scope for now |
| Outside changes | Watching the folder is verified on Linux only. A file renamed and changed in one step stays the same item only when it is the one file gone and the one new file of its kind in that folder at once; otherwise the new file is a new item and the old one shows as missing. Find moved files finds a missing item's file only by its content, inside `library/`: a file moved and then changed, or moved out of `library/`, stays missing. Two devices' changes to one item or to the workspace's settings are combined only when this device saw the item or the settings before them both (they were synced once); otherwise the newer change is kept |
| File names | A file whose name holds a backslash is left on the disk as it is but not listed |
| Watched folders | Linux limits how many folders one person's programs can watch (`fs.inotify.max_user_watches`). Past it, canvast says so once and checks the folders it cannot watch every 30 seconds instead, so changes made there outside the app show up a little later: a file added, removed or renamed within 30 seconds, a file saved again under the same name within 5 minutes |
| ⚠️ Canvas files | Written about 2 s after editing pauses; another device waits for that |
| ⚠️ Hidden items: deleted file | Deleting the readable file does not overwrite its disk blocks |
| ⚠️ Hidden items: while locked | An item hidden while locked stays readable until the password is given |
| ⚠️ Hidden items: this device | The app's cache keeps names and tags while the hidden items are open (locked too, with *Lock hidden names* off) |
| ⚠️ Hidden items: what shows | Canvas files and backups name content hashes; how many, how deep and how big can be seen in `.hidden/` |
| ⚠️ Hidden items: browser backups | A backup made in the browser includes hidden items encrypted with its Hidden password (as the desktop app's); with no Hidden password set there, they go in readable |
| ⚠️ Hidden items: lost keys | Losing both `.canvast/hidden.json` and its spare loses every hidden item: keep backups |
| Sync tools | Tested with their copy names, not live; the same canvas changed on two devices stays two canvases |
| Copy file | Tried in KDE's file manager; a workflow tries five on X11 |
| Dragging out | Not hidden items, which are encrypted: use **Copy file**. At most 1,000 at once |
| Window frame off | No desktop window menu; the row comes only from the very top edge; while a dialog is open its title does not move the window |
| Packages | x86_64 and aarch64; only the AppImage updates itself |
| Wayland | Drawn through X11 (XWayland) when there is one: at a fractional display scale it may look softer ([Desktop command line](#desktop-command-line)) |

#### Desktop limits, in full

| Area | Limitation |
| --- | --- |
| Platform | Built for Linux: Windows, macOS and other systems are out of scope for now (open for contribution), with no packages for them or a Flatpak; watching the folder for outside changes is verified on Linux only. A file changed in `library/` outside the app is looked at alone; a folder added or removed there makes canvast look through the whole of `library/` again. At start-up only the files that changed since the last look on this device are looked at (all of them the first time). A canvas file is written about 2 seconds after editing pauses: until then the edit is safe in the app's own storage on this device, but another device does not see it yet |
| Hidden items in the desktop app | The files and index are encrypted, but: deleting the readable file does not overwrite the disk blocks it used; an item hidden while the key is locked stays a readable file until the password is given; the app's own cache on the device keeps hidden items' names and tags (their thumbnails only encrypted) while they are open, and locked too with *Lock hidden names* (Settings > Privacy) off; a canvas file names the content hash of each picture placed on it (and a backup, the content hash of each hidden item); a backup made in the browser with no Hidden password set carries its hidden items readable. The names of `.hidden/`'s folders and files are encrypted, but how many there are, how deep they go and their sizes can be seen (as with other encrypting sync tools), and one name always gives the same encrypted name, so two hidden files or folders of the same name in one place can be told to share it. A name too long to encrypt into a file name (more than about 140 bytes) is kept, encrypted, in a small `.name` file beside it |
| Hiding speed | ⚠️ Hiding a file checks it fully before the original goes, so it takes time: about 40 MB/s and showing about 50 MB/s on a GitHub test machine, up to 2 GB a file. A faster disk helps |
| Sync tools | Tested with the copy names sync tools use (`name (1).ext`, `name.sync-conflict-….ext`), not live with each tool. The same canvas changed on two devices at once is kept as two canvases, not merged; the same library item changed on both is combined (tags joined, each other field from the device that changed it; when both changed one field, the newer). A canvas copy saved by another device waits 10 minutes before this device takes it. A copy of the hidden items under another Hidden password is opened only with `hidden-items.mjs`, and a hidden file encrypted by an older version whose entry was lost comes back without its name (`recovered-…`) if it was not sealed again first. Losing both `.canvast/hidden.json` and its spare `.canvast/keys/hidden.json` loses every hidden item: keep backups |
| Copy file | The paste has been tried in KDE's file manager on a desktop; the `File managers` workflow tries it on a virtual screen (X11) in five Linux file managers. |
| Dragging out of the app | Hidden items cannot be dragged out: their files are encrypted, and a drag cannot stop to ask before a readable copy leaves the app, as **Copy file** does. At most 1,000 items at once. Which programs take the plain drag depends on the program. |
| Window frame off | No title bar, so the desktop's window menu on it is gone; the row comes only from the very top edge, and the window moves by its row's title: a drag area while the row shows, the row being the page's own element then (in the top layer, a drag area once took the mouse from the whole app on KDE Wayland); in a dialog it has none. On a touch screen, tap the top edge. Its look and feel on a real desktop or Wayland are checked by hand, not by a test. |
| Packages | Linux only, for x86_64 and aarch64. The `.deb` and `.rpm` are not in a package repository, so the system's updates do not include them; only the AppImage updates itself. The `.deb` and `.rpm` are checked for their contents before a release, not installed on every distribution they name |
| Display server | On Linux under a Wayland session the app draws through X11 (XWayland) when an X server is there, as the pen of a drawing tablet shows the system's arrow through Wayland itself, without the brush outline or the pick's pipette. At a fractional display scale (125 %, 150 %) an X11 window may look softer, as the desktop scales it; `--ozone-platform=wayland` draws through Wayland ([Desktop command line](#desktop-command-line)) |

#### How firm these limits are

These are canvast's current limits: first those of both versions, then those of the browser version and of the desktop app. They describe the app as it is today. Some of them, such as fuller support for PDF and 3D files, may be lifted in later versions, but none is promised and there is no schedule: if one matters to you, plan around it as it stands.

---

# For developers

How canvast is made, and how to build, test and change it.

## How it works

This part is for readers who want to know why canvast behaves as it does.

### Exact coordinates

The algorithms behind the pens and deep zoom are described in [Pen and deep-zoom algorithms](docs/reference/pen-and-depth-algorithms.md), and the nested frames in [Nested frames](docs/reference/nested-frames.md).

Positions are not floating-point numbers. Each coordinate is a **dyadic number**: a `BigInt` mantissa times 2^exponent, so any position at any distance from the origin is stored exactly. The camera is a centre plus an integer-quantized log2 zoom, which makes zooming and panning exactly reversible. Plain doubles appear only when drawing, and only relative to the camera or to a cell, never as stored world positions.

When the view is very deep inside an object, drawing and selecting switch to exact arithmetic for that object; sizes in the numbers grow with depth, but nothing is clamped. Nested coordinate frames keep the cost per frame flat however deep you go.

### Rendering

Rendering is CPU-first **Canvas 2D**.

| | |
| --- | --- |
| Shared projection | Drawing and hit-testing use the same object-to-screen projection, so what you see is what you select. |
| Spatial index | A multi-scale index (levels × `BigInt` cells) with no world bounds returns the visible objects. Off-screen content costs almost nothing, even when it is 2^5000 away. |
| Level of detail | Content far below a pixel is skipped or summarized; identical opaque strokes are drawn in one call. On the canvas (never in an export or a screenshot), words smaller than 4 screen pixels are drawn as one faint bar per line, and a plain filled shape smaller than 2 pixels each way as its colour over its box |
| Kept layouts and a near lookup | Each text is laid out once and kept until it, or the fonts, change. What is under the pointer is looked up only in the index cells under it, so moving the pointer over a full canvas costs next to nothing |
| Kept picture of the view | The canvas's things are drawn once into a picture of the view, kept on the graphics card. A pan moves it by whole pixels and draws only the strips it uncovers; an edit draws again only where the changed things were and are; a zoom shows it scaled, with quick soft previews of the view drawn meanwhile (ahead of a fast zoom out, and none while a kept picture is as sharp), until the zoom holds still for 0.12 s; then the new picture is drawn in bands sized by how many things they hold (a crowded band over several frames), and swapped in whole. While the view rests, what is round it is drawn two, four, six and eight levels out, and all of the canvas once (while part of the view has nothing but a very soft picture, its preview has a still view's time a frame), and the sharp picture is drawn with up to 24 ms a frame (8 ms while the view moves). During a zoom the sharpest picture is laid first and each softer one only where the sharper do not reach; the pictures are carried on when the view moves into another frame of the canvas. A change while a picture is being drawn is drawn again once it is whole. What is being moved, resized, written or coloured is drawn in it too, its areas drawn again at each step. Pictures let go are drawn into again, and the bands take less of each frame while the graphics card is behind. Blurs, shadows and a sheet's adjustments are drawn in it too, each band taking in the effects that reach into it, each blur or shadow made once for a zoom and kept (about 100 MB at most). On a canvas with 24 or more items with effects, each sheet (and loose item) is a picture of its own instead of what is round the view: the canvas is shown from them while it moves, right after a large copy and when it is opened again, until the sharp picture is ready; copies share one picture (about 220 MB for a canvas at most, and as much for those used before). A canvas of more than 20,000 items is not shown in pieces while it opens. Only a view with a blend mode that mixes with the canvas's own ground (not on a sheet with a solid fill) is drawn directly. A pan by part of a pixel, or a picture not ready when drawn, is made exact once the view rests Where each sheet has a picture of its own (a canvas with many effects), the sharp picture is drawn only once the view has stopped. |
| Overlays over it | The hover outline, the selection's outlines and handles and the names are drawn over the kept picture each frame: hovering, selecting or showing handles never draws the things again |
| What is dragged | A picture of its own, drawn once and laid where it is at each step (drawn ahead while the pointer rests on the selection), over the kept picture made without it; its outlines and names too when many are dragged. Of more than 300 things it is laid over everything until they are let go; let go, it is cut by the sheet it was put on |
| Shared outlines | A path's curves are flattened once per octave of zoom (each doubling) and shared by every path with the same points: copies of a drawing, and a path moved, flatten nothing again; the last three octaves of each shape are kept. A zoom always uses its own octave, so the same view draws the same pixels whatever was zoomed to before. |
| Pictures at their shown size | A big picture (a photo, a long note's page) is drawn from the smallest copy of 512, 1024, 2048 or 4096 px that is as big as it is on the screen (in screen pixels, fewer in a soft preview); all its pixels are read only when it is shown bigger than all of them. Each copy is made once, then kept while memory allows; a copy a zoom has passed by is let go first, even a moment after it was drawn. |
| At rest | When nothing has been drawn for 30 seconds, the pictures that are not on the screen are let go (made again when they come back into view), and of each picture on the screen only the copy it is shown from stays: a canvas left open holds only what it shows. Nothing is drawn, counted or checked over and over while nothing changes |
| Deep zoom into any kind of object | Every kind has a sampler so its colour never disappears when the view is inside it. |
| Text | Uses the browser's glyphs normally and the font's exact outlines past about 2,000 px per letter. |
| 3D models | Drawn with WebGL (three.js) in their own view, not on the canvas, where a card shows a picture of a view. Their line art from the model's edges is worked out in a worker, a view at a time, and laid over the picture; the same drawing becomes placed paths and SVG files. |

Measured on a CPU-only configuration with about 500 visible objects: 1.7 ms per frame (p50) with 10 thousand objects in the document, 2.2 ms with 100 thousand, 7.7–9.6 ms with one million.

### Editing model

1. Input produces a transient preview, which is never stored.
2. On pointer-up the gesture becomes one validated transaction.
3. The document store applies it and reports the changed ids; the spatial index and undo history are updated, and the canvas redraws.
4. After a 150 ms debounce the changed objects are written in one atomic, revision-checked IndexedDB commit, then read back to verify it.

Every object is validated before it enters the document or is loaded: finite numbers, known kinds, well-formed ids and hashes.

### Storage

| | |
| --- | --- |
| One boundary | The app reaches storage only through the interfaces in `src/storage/store.ts` (the workspace, backups, the library's entries and its files). The browser's IndexedDB is one implementation (`src/storage/idb-storage.ts`), the workspace folder the other; `npm run check:storage` keeps IndexedDB out of the rest of the code. |
| The desktop library is SQLite | In the desktop app the library's entries and the records of its files are in a SQLite database ([better-sqlite3](https://github.com/WiseLibs/better-sqlite3), in the main process: `desktop/library-db.ts`), one per workspace in the app's data folder; the page reaches it through the preload bridge (`src/storage/desktop-library.ts`), never with SQL. The main process reads and writes the library's part files itself, so a million items never pass through the page to open or save. The page's IndexedDB keeps the canvases, thumbnails and passwords. The database is a working copy: the part files in the workspace folder stay what the devices share. |
| Layout | Workspace → Boards → Canvases. The IndexedDB schema (version 13) has stores for workspaces, boards, canvases, objects (one record each), per-canvas views, frames, bookmarks, thumbnails, assets, the asset catalog and metadata. |
| Files | Are content-addressed by SHA-256 and stored once; objects on the canvas reference them. They are removed only by reference-checked garbage collection. |
| Several tabs | A writer lease guarantees a stale tab cannot overwrite newer data. |
| Library folder | A file is named `<sha256>.<ext>`; it is written, read back and compared before the browser keeps a stub of it (an `assets` record with an empty blob and `ext: 1`), so every rule keyed by hash is unchanged. |

**Archives.** A `.canvast` archive holds a versioned `manifest.json`, one JSON file per canvas, and each file once under `assets/<sha256>`, with a CRC on every entry. It is an uncompressed ZIP (ZIP64 beyond 4 GiB or 65,535 files), always one file however big.

| Archive import step | |
| --- | --- |
| Verify | Import is verified completely before anything is written. |
| Files | Files are then written a batch at a time (up to 128 MiB each), so an import needs about that much memory whatever the backup's size. |
| Everything else | Everything else (boards, canvases, library entries) is written in one transaction: it shows all at once or not at all. |
| Unfinished | Files written by an import that did not finish are erased at once, or when the app next opens. |

### Source layout

```
src/
  core/          exact numbers (dyadic) and the camera
  doc/           objects, transactions, document store, undo/redo, groups, clipboard
  render/        projection, drawing, hit-testing, the kept picture, density preview
  scene/         multi-scale spatial index
  text/          font reading, Markdown model, layout
  interaction/   navigation, tools, snapping, pens, item stepping
  assets/        content addressing, decoding, catalog, garbage collection, 3D models and their line art
  storage/       IndexedDB, workspace repository, persistence, writer lease, ZIP, archives
  search/        boolean query parser and evaluator, canvas search keywords, recent and saved searches
  settings/      declared settings, scopes, rebindable shortcuts
  commands/      command registry, palette providers, macros
  gen/           the pattern generators, a standalone module that imports nothing from the app: seeded random, geometry helpers, one pure function per pattern, an SVG writer
  colour-picker/ the colour picker, a standalone module that imports nothing from the app
  painting/      the painting tool, a package that imports nothing from the app; ui/painting-host.ts is its one link
  integrations/  which integrations this build carries (integrated(id)); none today
  ui/            toolbars, panels, library, settings view, menus, player
  app/           bootstrap, editor state, actions, debug hook
native/          the parts written in Rust, built to WebAssembly (the brush dabs' loops); their built files are kept in src/
scripts/         single-file build, offline check, naming and token checks
tests/           unit (Vitest) and end-to-end (Playwright)
docs/            reference notes, test logs, status
```

**Integrations, on and off.** The build lists the integrations the file carries (`INTEGRATIONS` in `scripts/build.mjs`, none today); it writes that list into the app, and leaves out what an integration brings. Every part an integration adds (a view's tab, a button, a menu row, a command, a Settings tab) asks `integrated(id)` from `src/integrations/`, so a part turned off leaves nothing behind. A new integration is a row in `INTEGRATIONS`, its id in the editions, and its parts asking `integrated`; dropping one is taking its id out of an edition.

**The painting tool, on and off.** `src/painting/` holds the whole tool: its engine, brushes, view and panels ([src/painting/README.md](src/painting/README.md)). It imports nothing of the app (`npm run check:painting`), and only `src/ui/painting-host.ts` imports it, the first time its view opens; the host gives it icons, the colour picker and a dock, runs each of its actions as a command `painting.<action>`, and keeps paintings in the Library. It is switched off in one place, its line in `src/app/packages.ts` (`painting: false`), for maintenance or while it has a problem: the app then builds and runs without it, with no tab, view, panel, command or Settings page of it, and its code never loads; paintings stay in the Library. There is no switch for the person using the app. The tests run the app once that way with `#debug-no-painting` (`tests/e2e/painting.spec.ts`).

The colour picker can be built alone with `npm run build:picker`, and the pattern generators with `npm run build:patterns` (a script with the global `CanvastPatterns`, an ES module, TypeScript declarations and a demo page in `dist-patterns/`; see [src/gen/README.md](src/gen/README.md) for the API). Both are made to be published as packages of their own.

---

## API and file formats

canvast has no network API of its own: it never opens a connection, apart from the desktop app's read-only sharing and the link to [AI agents](#ai-agents), each only while you turn it on. Other programs work with it through its files, which are documented and versioned, and through the entry points below. Each format names itself (`format`) and its `version`; a newer version than an app reads is refused, never half-read.

### File formats

| File | Format | What is in it |
| --- | --- | --- |
| `.canvast` backup | `canvast-archive`, version 7 | An uncompressed ZIP (ZIP64 when large): `manifest.json` (format, version, scope, the boards and canvases, the list of files), `canvases/<id>.json` (`objects`, `frames`, `view`) and each library file once as `assets/<sha256>`, with a CRC on every entry. From the desktop app, hidden items it includes are `sealed/<sha256>.bin` (each file as it is in `.hidden/`, listed in the manifest's `sealed` by content hash only) with `hidden-key.json` (the key file), and their hidden custom thumbnails as `sealed-thumbnails/<name>.bin` (each as it is in `.hidden/thumbnails/`, listed in `sealedThumbnails` by its file name only). Any unzip tool opens it; do not re-compress it |
| `.canvast/boards/<board>/<canvas>.cvst` | `canvast-canvas`, version 1 | One canvas as JSON: a header (`format`, `version`, `id`, `revision`, `savedAt`, `savedBy`) and the same canvas data a backup holds |
| `.canvast/workspace.json` | `canvast-workspace` | The boards and canvases (names, order, ids), styles, and the workspace password's kept form (a salted PBKDF2 hash; the Hidden password's is not written there); `deleted`: the ids of canvases and boards deleted lately, so another device deletes only those |
| `.canvast/library/index.json` | `canvast-library`, version 3 | The library folders (`folders`) and the parts there are (`parts`: `00` to `ff`). Version 2, from older versions, had 16 parts, `0` to `f`, and is still read. Version 4: another split than 256, `split` 1 (16 parts, `0` to `f`) or 3 (4,096, `000` to `fff`); an older app reads neither as parts, so never takes its items for erased |
| `.canvast/library/items-<xx>.json` | `canvast-library-items`, version 2 | The items whose hash starts with `xx`, one per line: `hash` (SHA-256), `file` (its path under `library/`), `name`, `type`, `size`, `pixelW`, `pixelH`, `importedAt`, `tags`, `favorite`, `folderId`, `note`, `fields`, `state`. A value that only says nothing (no tags, not a favourite, in no folder, no note, no fields, `active`) is left out of the line, about a quarter shorter; a reader takes it as that empty value |
| `.canvast/library.json` | `canvast-library`, version 1 | The same library in one file (`folders`, `items`), kept for older versions of the app while the library has up to 10,000 items. The app's own copy says `"copyOf": ".canvast/library"`; one without it was written by an older version and what it changed is taken |
| `.canvast/devices/<id>.json` | `canvast-device`, version 1 | One device's open canvas and camera per canvas |
| `.canvast/hidden.json`, `.hidden/…` | `canvast-hidden`, version 2 | The encrypted hidden items: see [Hidden items: the file format](#hidden-items-the-file-format) |
| `library/…` | The files themselves | Each library file under its own name, as you would expect to find it |
| Painting `.kra` | The original's own file | A ZIP: `mimetype`, `maindoc.xml` (the layers, the top first), each paint device under `canvast/layers/` as 64 px tiles split by channel and packed with LZF (`VERSION 2` header), the colour profile (sRGB, or the one of the file it came from) as `canvast/annotations/icc` and beside each paint layer as `canvast/layers/<layer>.icc`, `documentinfo.xml`, `mergedimage.png`, `preview.png`; canvast's extras as `canvast-node` attributes and `canvast/` parts, as in OpenRaster |

Object positions are exact: a coordinate is a dyadic number (an integer mantissa and a power-of-two exponent), written as text, so nothing is lost at any depth (see [Exact coordinates](#exact-coordinates)).

### Desktop command line

| Option | What it does |
| --- | --- |
| `--workspace=<folder>` | Open that workspace folder (an empty folder starts a new one), instead of the last one opened |
| `--ozone-platform=wayland` | On Linux, draw through Wayland itself instead of X11 (the same as setting `CANVAST_DISPLAY=wayland`); `--ozone-platform=x11` draws through X11 |

On Linux under a Wayland session the app draws through X11 (XWayland) when an X server is there, and through Wayland when there is none: through Wayland, a drawing tablet's pen shows the system's arrow over the painting instead of the brush outline and the pick's pipette. To draw through X11 it starts itself again with `--ozone-platform=x11`, so a start under Wayland takes a moment longer; it does not when told which to use, or while a debugger or a test drives it.

Any other option is passed to Electron (for example `--user-data-dir=<folder>` to keep the app's own copy and settings elsewhere).

### Standalone modules

Two parts of canvast are made to be used on their own, with no dependency on the app:

| Module | Build | Documentation |
| --- | --- | --- |
| The colour picker | `npm run build:picker` | [src/colour-picker/README.md](src/colour-picker/README.md) |
| The pattern generators | `npm run build:patterns` (a script with the global `CanvastPatterns`, an ES module, TypeScript declarations and a demo page in `dist-patterns/`) | [src/gen/README.md](src/gen/README.md) |

### Commands

Every action of canvast is a command with a fixed name (`edit.undo`, `library.move`, `export.picture`), and the buttons, menus, keys, the command palette, macros and AI agents all run it by that name. The link to AI agents is in alpha ([AI agents](#ai-agents)): its options and answers may still change. An agent reads the list and runs commands through the canvast tools (`canvast-tools mcp`), an MCP server on its standard input and output:

| MCP tool | What it does |
| --- | --- |
| `command_list` | Every command: its id, name, hint, options (name, type, whether needed), risk, and whether it can run now and why not |
| `command_run` | One command by id with its options; the answer says what it made or changed, or why not |
| `command_batch` | Several in order, stopping at the first that fails (or not); not one undo step |
| `canvast_<group>` | While canvast is connected, one tool per group of commands (`canvast_library`, `canvast_text`, …), so the agent's tool list reads like the app: each runs one of its group's commands, and is marked read-only or destructive from their risks |

Each of the last three takes `canvas`, the id of the canvas to work on (`read.canvases`). Left out, it is the one the agent worked on last, else the one open; an answer from a canvas that is not open names it. A command only for the screen (the clipboard, a panel) says so and does nothing there.

The notes editor's keys, buttons and drags are commands too (`notes.bold`, `notes.undo`, `notes.cells` for a table's selected cells, `notes.moveBlock`), on the note used last. A stroke or a drag on the canvas ends in `canvas.gesture`, a drop in `canvas.drop`, and a paste in `edit.pasted`; those take what is in the page, so they are the person's only.

Canvas items can be placed and set by their numbers too, without a drag:

| Command | What it does |
| --- | --- |
| `item.create` | A shape, a sheet or a text at a place and size, with its fill, outline colour, outline `width` and `dash` (solid, dashed, dotted), `name`, `opacity`, and a text's `font` (by name) and `size` |
| `stroke.create`, `strokes.create` | A line drawn with any pen through points, as wide as `width` says, each point with its pressure if wanted; `smooth` curves it through them, `taper` thins its ends, `wobble` shakes it; `colors` change along it from start to end, see-through ones too, and `fade` makes it as see-through as it is pressed lightly; `above` and `below` put it beside an item. `objects` lays your own items along it instead. Several lines are one undo step and one named group |
| `stroke.setPen`, `stroke.erase` | Another pen, width, taper or shake for strokes already drawn, or their lines smoothed; a part of strokes erased along a line |
| A gradient mesh | In any fill or outline: `{"type": "mesh", "colours": [[…], […]]}`, a grid of colours over the shape, smooth between them every way, its points moved if wanted. For skin, folds and curved metal |
| `strokes.inShape` | Hair, fur, grass or threads: up to 2,000 fine lines that begin inside a shape, in one group, or (`as: "one"`) as a few light shapes. Their direction (or lines they follow), length, curl, range of colours and a seed |
| `path.blend` | Shapes between two shapes, from the outline and colour of one to the other's: with enough steps no edge is seen |
| `paint.set` | The fill or outline: a colour, a gradient, or an **objects fill** of the canvas's own items, live: each item, group or sheet is one motif. An outline takes one too, and a text's letters |
| `edit.linkedCopy`, `fill.makeTile` | A copy that follows its original; one seamless tile of a shape's objects fill, in free room or at `x`, `y` (on a `sheet`), repeating after as many motifs as `cells` says |
| `bool.union` and the other three | The group they make (its id) and the shape in it |
| `path.create` | A path from SVG path data (`d`), curves too |
| `style.setMode`, `sheet.setMode` | A style's value in a mode, and the mode a sheet shows its styles in |
| `read.styles`, `style.select`, `style.detach`, `style.merge` | The saved styles with their values and how many items follow each; the items that follow one; items taken off theirs; two made one. `style.apply` and `style.applyColour` take `ids`, and a paint can be a style: `{"style": id}`, as can a stop of a gradient and the background and colours of an objects fill |
| `svg.insert` | SVG text as shapes to edit, in a named group, or as one picture. Its page (viewBox, or width and height) is what is fitted, so several line up; `fit: content` fits what is drawn; `above` and `below` put it beside an item in the layers. The answer lists its named parts with their ids. Gradients, opacity and clip paths are kept, and texts come in as texts; what would run or reach outside it (scripts, links) is taken out |
| `path.getNodes`, `path.setNodes` | A path's points and curve handles, read and set |
| `picture.insert` | A picture from a file (`path`), from the library (`asset`) or from its data (PNG, JPEG, WebP, GIF), `locked` and see-through if wanted, to draw over. Its file goes into the library, so canvast asks you first |
| `picture.trace` | A picture, or an `area` of it, as flat colour shapes over it (2 to 32 colours, three levels of detail), or as its contour `lines` |
| `picture.outline` | One thing in a picture as a closed path: found by a point on it, or by standing out in the middle |
| `paint.meshFrom` | Shapes filled with a mesh in the colours under them |
| `item.setEffects` | Blur, a drop shadow and an inner shadow, for soft shading, as shares of each item's size or in px (`unit`), so a small item is as soft as a large one; `towards` makes a blur soft on one side only; `surface` gives the fill a material |
| `item.setStroke` | The width, ends, corners and dashes of lines already drawn, in px of the sheet, and where an outline lies on the edge |
| `item.transform` | Skew, perspective by where four corners go, or a `plane` that goes away to a vanishing point: a label on a wall, a floor |
| `read.vanishing` | The vanishing points of the perspective guides on the canvas, to draw lines to or to give to `item.transform` as a `plane` |
| `item.warp`, `picture.smudge` | Items bent into an arc, laid `along` a line, moved by a `grid` of points or a `push`; colours pulled or softened along a line |
| `brush.save`, `brush.paint` | An own brush from items, and a line painted with it (or with items, nothing saved) |
| `item.symmetry` | Copies turned and mirrored about a place |
| `path.offset`, `path.setWidths` | A path larger or smaller all round, also several as one border; widths along a line |
| `item.recolour` | A drawing in new main colours (`swap`, or a `palette`), shades, gradients and meshes with them |
| `light.set`, `picture.printLook` | One light with matching shadows; halftone, hatching, film or a colour shift |
| `export.print`, `export.film` | A sheet as a PDF in mm with bleed and crop marks; a short video of how it is built up |
| `canvas.keepPoint`, `canvas.goBack`, `canvas.comparePoint` | A point in time of a canvas kept, made a canvas again, or what changed since |
| `"sheet": "canvas"` | In any command that takes a sheet: px of the canvas at 100% from a point that never moves, whatever the view shows. `item.create` with `near` finds the free room beside an item |
| `clipTo` | What is drawn or inserted shows only inside a shape, which stays as it is: folds and shadows that end at its edge |
| `"as": "group"` | In `layer.setOpacity`, `layer.setBlend` and `item.setEffects`: the items are faded, blended or blurred as one picture, with no overlap or seam seen |
| `"unit": "px"` | Line widths, corners and letter sizes in px of the sheet at 100%, not as seen now |
| `brief` | In `command_list` and `read.item`: short answers, to find a command or to see what thousands of items are together. How a paint is written is in `read.paints` |
| `command_batch` | `later`: it answers at once and runs on; ask how far it is, or `stop` it, by its `batch` id. `undo: "one"`: all of it one undo step; `all_or_nothing`: taken back when one step fails |
| `text.setWords` | Other words in a text already there, its look kept |
| `item.rotate` | Items turned `by` an angle, or each set `to` one |
| `item.move` | Items (`ids`) to a place on the view (`x`, `y`) or by an amount (`dx`, `dy`), one undo step |
| `item.size` | Items to a width and height; one of the two alone keeps the proportions |
| `picture.setAdjust` | Adjustments of pictures or shapes by number, by `ids` or of what is selected (`{"saturation": -100}`); the others stay |

What is on the canvas is read without changing anything:

| Command | What it gives |
| --- | --- |
| `read.colour` | The colours at points, or an area's average and main colours |
| `read.compare` | A drawing and its reference side by side at one height, a picture of where they differ, or a `grid` of numbers: how much lighter or darker the drawing is in each place, and how far its colour is |
| `read.image` | A picture of the view, of a `sheet`, of some items or of one `area`, as an MCP image. It is saved nowhere; hidden items are left out |
| `read.item` | Items in full: their place (on their sheet too), order, rotation, opacity, look, a text's words, style and where its letters are. Sizes are the px of the sheet it is on, or of the view |
| `read.groups` | The groups: name, how many items, sheet and place |
| `read.fonts` | The fonts a text can be set in, with their kind (handwriting, serif…) when the font says; `filter` keeps those with some words |
| `read.patterns` | The pattern generators, and one's settings; `filter` too |

A group's id stands for all its items wherever a command takes `ids`, and an answer about more than 20 items names their groups instead of each one.

Numbers are px of the view. With `sheet`, they are px from that sheet's corner at 100%, so they mean the same wherever the view is and however far it is zoomed. The first time an agent reads or sees your library files (a picture on the canvas, the fonts' names), canvast asks you.

**From this repository**, an agent needs no setup of its own. Each of these clients reads a file of the repository that starts `node scripts/mcp.mjs`, which builds the canvast tools when they are missing or older than their source and runs `canvast-tools mcp`:

| Client | Its file | |
| --- | --- | --- |
| Claude Code | `.mcp.json` | Allow canvast when it asks |
| Codex CLI | `.codex/config.toml` | Read once the project is trusted |
| Cursor | `.cursor/mcp.json` | |
| VS Code | `.vscode/mcp.json` | |
| Any other (Claude Desktop, …) | Its own settings | The command `node /full/path/to/canvast/scripts/mcp.mjs`, or the line the canvast tools show under **Connect an AI agent** |

Then turn on Settings > AI agents: in the desktop app nothing more; in a browser, type the code the canvast tools show under **Connect an AI agent**. Several agents can use canvast at once: the first one's tools hold the port, and the others go through them.

| Risk | Means |
| --- | --- |
| `read` | It only reads |
| `edit` | It changes what can be undone or put back |
| `confirm` | canvast asks you before an agent's run |
| `refused` | Never an agent's |

### Automation hook

Opening the app with `#debug` at the end of its address (or turning on Settings → Develop) adds `window.__canvastDebug`, which the test suite uses to drive the app: the camera, the document, storage, the library and the clipboard. It is made for tests and changes with them; it is not a stable API.

---

## Building from source

```sh
git clone https://github.com/emarpiee/canvast.git
cd canvast
npm ci               # Node.js 26.4 (see .nvmrc) and npm
npm run build        # → dist/canvast.html
npm run build:all    # also the desktop packages in dist-package/ (needs zsyncmake and rpmbuild)
npm run build:appimage   # or only the AppImage (needs zsyncmake)
```

Requires Node.js 26.4 (see `.nvmrc`) and npm. Packaging the desktop app also needs `zsyncmake` (the `zsync` package) and `rpmbuild` (`rpm-build` on Fedora, `rpm` on Debian and Ubuntu), and the network once (electron-builder fetches its packaging tools).

Open `dist/canvast.html` directly. Developer tools (a floating panel with the camera internals and everything the Technical info bar shows, jump buttons, auto-zoom, the test hook) are in *Settings → Develop*, or add `#debug` to the address.

| Command | Purpose |
| --- | --- |
| `npm run build` | The single file, `dist/canvast.html` |
| `npm run desktop` | Build the app and run it in the desktop shell (Electron) on a workspace folder: `--workspace=<path>` after `electron dist-desktop`, else the last one opened, else a folder dialog |
| `npm run package:desktop` | Package the desktop app for this machine's architecture into `dist-package/` (emptied first): `canvast-X.Y.Z-<arch>.AppImage`, `.deb`, `.rpm` and `.tar.gz`, each with its SHA-256; the AppImage with its update address written in and its `.zsync` beside it. The AppImage and the tarball are started on a fresh workspace folder and must write it; the `.deb` and `.rpm` must hold the app and its menu entry; a package that fails is deleted. Name formats to make only those: `node scripts/package-desktop.mjs appimage deb` |
| `npm run package:appimage`, `package:deb`, `package:rpm`, `package:tar` | One format only, checked the same way (the AppImage needs `zsyncmake`, the `.rpm` needs `rpmbuild`) |
| `npm run build:all` | Everything a person can try: the single file, the desktop shell and all the packages |
| `npm run build:appimage` | The single file and the AppImage only |
| `npm run build:tools` | The standalone tools, `dist-tools/canvast-tools.mjs` (from `scripts/tools/`, with the app's sharing code) |
| `npm run build:picker` · `npm run build:patterns` | The standalone modules (see [Standalone modules](#standalone-modules)) |
| `npm run build:native` | The Rust parts (`native/`) into the WebAssembly files kept beside their code (`src/painting/native/dab.wasm`); needs Rust (`rustup`, the version in each part's `rust-toolchain.toml`). Only after changing `native/`: the app's build uses the kept files and needs no Rust. `npm run check:native` (CI) fails when a kept file is not what its source makes |

### Reproducible build

The build is deterministic: the same source produces the same `canvast.html`, and `npm run build` prints its SHA-256. Dependencies are pinned to exact versions and line endings to LF. `npm run check:repro` builds twice in different folders, time zones and locales and compares the SHA-256.

---

## Testing

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | TypeScript check |
| `npm run test:unit` | Unit tests (seconds) |
| `npm test` | Typecheck, unit tests, the end-to-end **groups the changes need** (`test:affected`), token, storage, picker and pattern-generator checks |
| `npm run test:affected` | Only the end-to-end groups needed by what changed since `origin/main` (`-- --dry` shows which, and how long); `npm run test:group -- <group…>` runs named groups; `npm run test:all` every group (about an hour). Groups and the change map: [docs/testing/README.md](docs/testing/README.md) |
| `npm run check:patterns` | Fail if the pattern generators import from, or touch, anything outside their folder |
| `npm run check:commands` | Fail if an action (a button, a menu row, a key, a pointer, a drop, a paste, a key binding) runs no command and does not say why it is not one: it only changes the view, or is typing. `npm run build` and `npm run release` stop on it too; `npm run audit:commands -- --list` lists each one. In the end-to-end tests the app also reports every change of your data made outside a command, and the test fails |
| `npm run test:full` | The full suite with long stress loops (about 1.5 hours) |
| `npm run test:snap -- <files or -g pattern>` | Run chosen end-to-end specs |
| `npm run test:status` | List test builds with their result and how far each is behind the source |
| `npm run bench` | Scale benchmarks |
| `node scripts/bench-library.mjs <N> --dir <folder>` | The desktop app on a workspace folder of N library files (made in `--dir`, outside any synced folder): first and second open, a file put in from outside, one rename. `--memory`: what each part of the app holds in memory at rest in each view, instead |
| `node scripts/bench-pan.mjs [strokes \| file.canvast] [--check]` | Panning and wheel zooming a drawing of long hatching strokes (or the *Powers of two* canvas of a `.canvast` file, at a bookmark) with real mouse input: frames per second, frame and draw times, and a CPU profile of where the time goes (the `Bench pan` workflow runs it). `--check` holds the runs to the [pan and zoom standard](#the-pan-and-zoom-standard) |
| `node scripts/bench-vectors.mjs [app.AppImage] [copies] [drawing.svg]` | Wheel flicks, pans and deep zooms on a large vector drawing (generated, or an SVG given) and its copies, with real input: frames per second, slow frames and how each was drawn, the share of the picture on screen mid-zoom. An AppImage opens on a throwaway workspace and profile |
| `npm run bench:zoom-pan -- [app.AppImage]` | The same zoom and pan test on the brand guidelines workspace in `docs/brand/` (its logo and guidelines), imported into a throwaway workspace; `PROF=<prefix>` records a CPU profile of each phase |
| `node scripts/bench-drag.mjs [app.AppImage] [n]` | Grabbing, dragging and letting go of `n` things at once (16,000 by default), with real input: the pause at the grab, frames while dragging, the worst frame after the drop and the long tasks of each; `PROF=<prefix>` records a CPU profile of the grab and of the drop |
| `node scripts/bench-live.mjs <app.AppImage> <out folder> <canvas.canvast…>` | The app opened for a person to try by hand, on a throwaway workspace with the canvases given: each second the frames, the longest one, how the view was drawn, the memory and the processor, and CPU profiles saved while nothing moves. Wait for "recording" before touching the window. Linux |
| `node scripts/check-moves.mjs <canvas.canvast> <others…>` | Random zooms, pans, copies of everything and changes of canvas (`SEED`), with real input: whether a frame ever shows a piece missing, misplaced or old, and the frame times beside the other canvases. No picture is kept |
| `node scripts/check-copies.mjs [app.AppImage]` | Everything on a canvas copied by an Alt-drag, twice, then another canvas and back (`WORKSPACE` and `OTHER`: the two `.canvast` files): how long the grey shape stays, and whether the canvas opens in pieces |
| `npm run bench:profile -- <file>` | Reads what the zoom and pan test recorded: the functions that take the time (`.cpuprofile`, `--fn <name>` for one), or each thread's time (`.trace.json`) |
| `node scripts/bench-vanish.mjs [app.AppImage] [outDir]` | Every kind of item (shapes, dashed and dotted outlines, text, pictures, GIF, video, PDF, 3D model, note, stroke, a clipping mask, a boolean shape, adjusted pictures), loose, in an auto layout and with an inner shadow, and a shape and a sheet with each adjustment, zoomed into fast and deep: reports any that vanish or change colour, with a screenshot of each |
| `node scripts/stress-hidden.mjs --dir <folder>` | Hidden items under load and crashes, in the desktop app: 10,000 items hidden, locked, opened, shown and hidden again, decrypted by the outside tool (times, CPU, peak memory, every file checked by SHA-256); then rounds where the app is killed at a random moment during a hide, show, move or lock, each checked for lost or damaged files. `--big 1` puts about 15 GB of files from 50 KB to 2 GB beside the small ones instead of the first part: each size hidden, read back through the folder for file managers (its first megabyte, a part in the middle, the whole file), shown again or decrypted by the outside tool, with its time, speed, peak memory and the disk used beyond the files. The `Stress hidden` workflow runs it on GitHub; it also opens, reads and writes big files on a new device |
| `npm run check:offline` | Fail if the built file references anything outside itself |
| `npm run check:name-rules` | Fail if file and folder name rules are written outside their module |
| `npm run check:components` | Fail if a shared interface component is copied instead of used |
| `npm run check:picker` | Fail if the colour picker imports from outside its folder |
| `npm run check:tokens` | Fail on a hard-coded colour, size, space or radius in the CSS |
| `npm run check:spacing` | Fail on a field's wrapper with no style (no room between its name and its field) and on spacing that is not a Density token; `npm run build` and `npm run release` stop on it. `tests/e2e/spacing.spec.ts` measures the room between, inside and around every part as drawn, at each Density |
| `npm run check:selectable` | Fail on a style that lets the interface's words be selected: every element is set not selectable, only text fields, editors, a note's words, the Library's file facts and what is marked `data-selectable="<why>"` are; no other rule, reset (`all: unset`) or code may change it. `npm run build` and `npm run release` stop on it. In every end-to-end test the app reports a selection of the interface's words and a press where they could be selected, and what is shown when the test ends is looked at: the test fails. `tests/e2e/selectable.spec.ts` opens every part of the app and tries to select its words with the mouse |
| `npm run check:storage` | Fail if code outside the storage implementation uses IndexedDB instead of the storage interfaces |
| `npm run check:names` | Fail if certain other products' names appear in the app's source or the built file |
| `npm run check:groups` | Fail if an end-to-end spec is in no test group |
| `npm run check:shots` | Fail if the manual (`MANUAL.md`) shows a picture no shot declares, or a declared shot is not shown (`tests/shots/manifest.ts`) |
| `npm run check:site` | Build the website into `dist-site/` and fail if a word of the manual is missing from it, a link inside it goes nowhere or a picture is missing (`npm run site` builds it to look at: open `dist-site/index.html`) |
| `npm run check:repro` | Build twice in different folders, time zones and locales and compare (see [Reproducible build](#reproducible-build)) |

**How the tests work**

| | |
| --- | --- |
| Own build | Every end-to-end run builds its own copy of the app into `test-builds/` and tests that copy, so `dist/` can be rebuilt while tests run. |
| In a browser | Tests open the built file from `file://`, drive it through a debug hook, and fail on any network request. They run in Chromium (three set-ups) and Firefox; the desktop app has its own project, which runs the Electron build on a fresh workspace folder. |
| Fixtures | Fixtures are generated in code; no binary fixtures are committed. |
| Limits | Performance limits are fixed in advance and never loosened. |
| Logs | Test logs with environments and timings are in [docs/testing/](docs/testing/); [docs/status.md](docs/status.md) is the status record. |

**On GitHub** (every push to `main` and every pull request; `CI` and `Tests` can also be run on another branch by hand)

| Workflow | What it runs |
| --- | --- |
| `CI` (`.github/workflows/ci.yml`) | Typecheck, unit tests, the build, the offline, naming, token, storage, picker and pattern checks, and the reproducible-build check; keeps the built file as an artifact |
| `Tests` (`.github/workflows/tests.yml`) | The whole end-to-end suite in every browser set-up (Chromium, Chromium CPU-only, Chromium at pixel ratio 2 with touch, Firefox) and the desktop app under a virtual display, packed into 19 jobs of about the same length by the times the tests took there (`scripts/ci-plan.mjs`), all at once: about 13 minutes. The full suite every Sunday and on request; on request with a *spec*, only those tests, run many times in one browser set-up with their traces kept, to chase a failure that comes now and then |
| `Pan and zoom` (`.github/workflows/pan-zoom.yml`) | The [pan and zoom standard](#the-pan-and-zoom-standard): panning and wheel zooming the showcase, held to a fixed budget |

Shared machines vary in speed, so a failure there in a test that measures time is checked again on the reference machine before it counts.

#### The pan and zoom standard

Every change is held to how smoothly the canvas pans and zooms. The `Pan and zoom` workflow draws the *Powers of two* showcase (about 7,000 objects), opens it at its first bookmark, and pans and wheel-zooms it with real mouse input in Chromium. A change that breaks the budget in `scripts/lib/pan-zoom-budget.mjs` has made the canvas view slower, and `npm run release` refuses a commit where it (or CI, or Tests) has not passed.

| Run | What it does |
| --- | --- |
| Pan at a whole zoom | Mouse drags at 60 moves a second, a fast mouse (4 a frame), and a pointer between pixels (as Wayland, scaled screens and touchpads report it) |
| Pan at a fraction of a zoom level | The same at 2^-0.3, where a pan is not a whole number of pixels |
| Wheel zoom | In and out over two levels, a notch a frame and four a frame |

| Measure (each run) | At most |
| --- | --- |
| Frame time, 95th percentile | 25 ms (smooth: 17 ms, one frame at 60 Hz) |
| Longest frame | 500 ms |
| The app's own drawing, 95th percentile | 16 ms |

The budget is never loosened to let a change pass. A time over it once is run again before it counts (shared machines vary). Chrome's profiler is started before the frames are counted (its own start stops the page for about half a second). *Run workflow* with `trace` set to `1` also keeps a Chromium trace of the first run, every thread, in the artifact.

---

## Releasing and project scripts

### Releasing

`npm run release` publishes a version. Run it after the version is bumped, `CHANGELOG.md` has its `## X.Y.Z — Title (date)` section, and everything is pushed.

1. It builds and checks `dist/canvast.html`, and stops unless every check on GitHub passed on the commit: `CI` (typecheck, unit tests, every `check:*`), `Tests` (the whole end-to-end suite) and the [pan and zoom standard](#the-pan-and-zoom-standard). A run still going, failed or cancelled stops it.
2. It creates (or updates) the GitHub release `vX.Y.Z` with `canvast.html` and its SHA-256, and the [canvast tools](#canvast-tools-without-the-app) built from the same commit (`canvast-tools.mjs`), and marks it **Latest**.
3. It reads the release back to confirm it is the latest and serves the same file, then closes the GitHub issues the release fixes (see below).
4. Publishing starts the `Release packages` workflow (`.github/workflows/release-packages.yml`). On an x86_64 and an ARM machine it builds the app from the tag, checks that its single file is the one released (the build is reproducible), makes the packages with `npm run package:desktop` (which checks each), and adds them with their SHA-256 and the AppImage's `.zsync`. No package is uploaded from the developer's machine; the workflow can also be run by hand for a tag.
5. When `Release packages` ends, the `Try it online` workflow (`.github/workflows/pages.yml`) checks the released `canvast.html` against its SHA-256 and puts it on GitHub Pages as the [online copy](#trying-it-online), which the website's Try it page (`try/`) opens; the website itself is the first page. It can be run by hand to publish the latest release again.

`npm run release -- --dry-run` does everything but publish and prints the notes, and which issues it would close. The notes are made from the CHANGELOG sections since the last release, each line once:

| Part of the notes | From the CHANGELOG |
| --- | --- |
| Title and summary | The release's section: its title, and one to three sentences under it (a release without them stops) |
| ✨ Highlights | Its `### Highlights`: three to six lines |
| ⚠️ Before you update | Every `### Before you update` since the last release: something renamed, removed, or a change to your data |
| 👩‍🎨 For users | The plain bullets, as 🆕 New (`**Added:**`), 🔧 Improved (`**Changed:**`, `**Removed:**`) and 🐛 Fixed (`**Fixed:**`), each with a link to its section of the manual (a line without one is named) |
| 🛠️ For developers | Every `### For developers`: tests, CI, scripts, build, file formats, the API |
| Left out | `**Fixed before release:**` (a fix to something not released yet) and `**Docs:**` (the README, the manual or their pictures, with no change of the app) |
| ⬇️ Download, full list | The files and their SHA-256, and links to the whole CHANGELOG and to the code's changes |

**Issues close on release**, not on commit: a patch is not something people can download, a release is.

| When | What happens |
| --- | --- |
| A fix is committed | Its CHANGELOG bullet names the issue as `issue #N`; the issue gets the label `fixed: next release` and a comment that the fix is on `main` and ships in the next release. It stays open |
| The release is published | `npm run release` finds every `issue #N` in the release's notes, comments on each with the release's link, takes the label off and closes it. One already closed is left alone; one it cannot reach is named, and the release stands |

Only `issue #N` (or `issues #N`) counts, never a bare `#N`, which could be a colour.

### The showcase and the screenshots

Every picture in this manual is made by code: each one is a Playwright test in `tests/shots/`, written like the end-to-end tests, that builds a real piece of work in the app and takes the picture of the feature in use.

| Part | How it is made |
| --- | --- |
| The showcase | `scripts/showcase/build.mjs` draws it by driving the app like a person: it pastes SVG, combines shapes, draws with the Pen, writes the labels and adds the bookmarks. The labels are in **Space Grotesk** (SIL Open Font License 1.1, in `scripts/showcase/fonts/`), imported into the library and chosen in the Text tool, so the two font files travel inside `showcase.canvast`. On the bright scenes (the island, the tree, the cells, DNA, the proton) the text sits on a dark plate; the script measures every label's contrast against the pixels behind it (WCAG 2: 4.5 : 1 under 24 px, 3 : 1 from 24 px), and the last build had none below (the tightest is 4.69 : 1) |
| The studies | `scripts/showcase/art/`: a showcase selection of the developer's own studies (by @emarpiee), at most 900 px on their longest side and with no metadata, kept under the owner's own file names, with `art.json` giving each one's title (the words of its file name, nothing invented), date and credit and, for a fan study, whom or what it is of. [CREDITS.md](docs/screenshots/CREDITS.md) lists them. Everything else in the pictures (shapes, patterns, SVG, text, balloons, notes) is made in the app by the shot itself |
| The fonts | `scripts/showcase/fonts/`: Comic Neue (lettering), Bangers (shouts and titles), Caveat (handwritten notes), Cormorant Garamond (labels and titles) and Space Grotesk, all under the SIL Open Font License, each with its licence |
| A picture | A test in `tests/shots/<area>.shot.ts` on the end-to-end harness (a fresh page of the built app, input that must land where it says, waits on the app's own state) with the helpers of `tests/shots/scene.ts`: the art and fonts into the library, SVG pasted, text set in a font, the camera fitted, the theme and theme colour chosen, and the picture cropped round the feature |
| Its words | `tests/shots/manifest.ts` gives each picture its section, the use it shows and its alt text; `npm run check:shots` fails when the manual and the manifest disagree |
| On GitHub | The `Screenshots` workflow (*Run workflow*) takes again only the pictures whose inputs changed since they were last taken: their own test, what all pictures share, and the part of the app they show (`scripts/shots-plan.mjs`, which keeps the record in `docs/screenshots/shots.json`), so a run after a change only to words or tests takes none; *all* takes every picture (before a release) and *grep* the pictures named. It takes them in parallel and gives them as WebP (`cwebp -q 78`, at most 1280 px wide); a picture that fails leaves its trace and its last screen in a second artifact; with *push* ticked it also commits the pictures it took into `docs/screenshots` on that branch (never `main`) |
| For app stores | A shot marked `store` in the manifest (a canvas in use, the Library) is also kept whole as PNG in `docs/screenshots/store/` (the workflow's *store-shots*): the screenshots of `desktop/canvast.metainfo.xml`, the AppStream description the AppImage carries for catalogs and software centres |
| The desktop app | `tests/shots/desktop.shot.ts` starts the desktop build (`npm run build:desktop`) in Electron on a new workspace folder: the folder with Switch workspace, its Trash and Sharing |
| The animation at the top | `canvast-60s.gif` is a 78-second video of the app in use (the Painting view in its last part), made by the `Showcase GIF` workflow (*Run workflow*; the GIF and the video come as an artifact) from `scripts/showcase/motion/`: each clip recorded frame by frame with Playwright on the shot harness, laid out with HTML, CSS and GSAP; the video has no sound. The GIF is 640 px wide at 10 frames a second with its own 96-colour palette made from what changes between frames (`ffmpeg … palettegen=stats_mode=diff`, `paletteuse=dither=bayer:diff_mode=rectangle`), then `gifsicle -O3 --lossy=150`; *Run workflow* with *push* ticked also commits it to the branch (never `main`) |

| Area | Its pictures (`tests/shots/`) |
| --- | --- |
| `boards.shot.ts` | A board of three masters, importing, crop, flip, corners, a value study, shadows, an A4 sheet, auto layout, arrange and align, a master study in layers, reveal, canvas tags, a clip |
| `drawing.shot.ts` | Lines of action, a thumbnail of shapes, a crest built from shapes and its nodes, a vignette mask, a gradient, an endpaper pattern, a golden spiral, a palette from a print, colour matching, text on a curve |
| `comics.shot.ts` | A lettered comic page, the balloon kinds, a balloon's tail, a cover's type |
| `library.shot.ts` | The gallery, the list, the sidebar, search and its help, greyscale in the viewer, Organize, several selected, similar images, art files, a font, properties, rename, a thumbnail, taking a file out |
| `notes.shot.ts` | Study notes in the editor, their links and properties, the note beside its print |
| `views.shot.ts` | A PDF handout and a page extracted from it, a 3D vase, its line art, its line styles and the 3D view on a phone, the *How to import* question |
| `privacy.shot.ts` | The context menu, hiding, hidden mode, the padlock, the backup question, Settings > Privacy, the lock screen |
| `workspace.shot.ts` | The showcase (home, deep, far out, a tour), boards and canvases, bookmarks, search on the canvas, the command palette, Settings, Shortcuts, the info bar, Storage, Advanced export, Delete all, a second tab, Export |
| `tools.shot.ts` | The canvast tools' menu in a terminal |
| `desktop.shot.ts` | The desktop app: a project's folder, its Trash, Sharing |

```sh
npm run build && npm run build:tools
node scripts/showcase/build.mjs showcase.canvast        # the showcase, for the pictures of the endless canvas
CANVAST_BUILD_DIR=dist npx playwright test -c playwright.shots.config.ts -g flip   # pictures by name, into shots/
```

A new picture is a test in the area's file and an entry in `manifest.ts`; its name is the file the manual links.

The `File managers` workflow (`scripts/file-manager-paste.mjs`, every week and by hand) pastes a **Copy file** in five Linux file managers on a virtual screen and compares the file.

### The logo and its guidelines

```sh
npm run build
node scripts/brand/build.mjs docs/brand/canvast-brand-guidelines.canvast docs/brand/previews/   # draws the brand board in the app and exports the canvas (PNG of each page in previews/)
node scripts/brand/icons.mjs docs/brand/icons/      # the logo files: SVG masters, PNG 16–512 px, favicon.ico
node scripts/brand/preview.mjs preview/ 1,3         # a quick look at pages without the app
node scripts/brand/cover.mjs docs/brand/cover.webp  # the cover at the top of this README (cwebp -q 85)
node scripts/brand/cover.mjs social.png 800         # the same cover at 2:1, scaled to 1280 × 640 for docs/brand/social-preview.png
node scripts/brand/header.mjs docs/brand/            # the README's header: the logo with the wordmark (dark and light)
```

The made files are kept in `docs/brand/`: the board (`canvast-brand-guidelines.canvast`, open it with **Import .canvast/ZIP…**), the logo files in `icons/`, the page pictures in `previews/`, the cover and `social-preview.png` (the cover drawn at 2:1 and scaled to 1280 × 640 for the repository).

| | |
| --- | --- |
| Defined in | `scripts/brand/pages.mjs`: the logo (a frame, a window cut from it a little low and to the right, and a dot in the window's middle), its colours (the default theme's Stone, a warm grey, in light mode, with an orange dot) and the nine guideline pages. |
| Drawn in the app | The build draws the pages on one canvas as nine sheets with bookmarks. The construction glyph is made with the Shape tool and *Subtract*, the crosses with the Path tool, the labels with the Text tool in Space Grotesk. The cover's dot holds the mark again at 1/64, twenty times over (121 zoom levels). The scripts work on a copy of `dist/canvast.html` in the system's temp folder. |
| Every size | One drawing, the favicon too |
| In the app | The full-colour logo is only the favicon (inline in `src/index.html`). Everywhere else (over the lock screen, beside the name in Settings > About and diagnostics) the app shows the one-colour mark in the theme's text colour, so it follows light, dark and the theme colour (`src/ui/brand.ts`, the same geometry as `pages.mjs`). |
| The README cover | `docs/brand/cover.webp`, made by `cover.mjs`, is drawn as a canvas in the default light theme: the grid and the orange origin axes, the tile selected with its dot on the origin, the wordmark on the x axis, and the status bar along the bottom. |

---

## Contributing and support

| You want to | How |
| --- | --- |
| **Report a bug** or **ask for a feature** | [Open an issue](https://github.com/emarpiee/canvast/issues/new/choose) with its form; [CONTRIBUTING.md](CONTRIBUTING.md) says what helps |
| **See what is planned** | [BACKLOG.md](BACKLOG.md): the work not done yet, each item with its priority (high, medium, low) and status (open, closed, removed); closed and removed items stay, with the version or the reason |
| **Send a change** | Pull requests are welcome: [CONTRIBUTING.md](CONTRIBUTING.md) has the steps and the project's rules |
| **Build for Windows or macOS** | Open for contribution, with a maintainer per system: [Builds for other systems](CONTRIBUTING.md#builds-for-other-systems) |
| **Report a security problem** | Privately, as [SECURITY.md](SECURITY.md) says, not in a public issue |
| **Support the developer** | If canvast helps your work, you can support its development through [PayPal](https://paypal.me/emarpiee) |

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

---

## Licence

canvast is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License** as published by the Free Software Foundation, either **version 3** of the License, or (at your option) any later version. It is distributed in the hope that it will be useful, but without any warranty; see [LICENSE](LICENSE) for the full text. Copyright (C) 2026 emarpiee.

The colour picker in `src/colour-picker/` is also published on its own and keeps its own MIT licence ([src/colour-picker/LICENSE](src/colour-picker/LICENSE)), with Björn Ottosson's notice for the OKHSL and OKHSV code.

| Part | Licence |
| --- | --- |
| Lucide icons, in the built file | ISC |
| Inter font, in the built file | SIL Open Font License 1.1 |
| CodeMirror and Lezer (the notes editor), in the built file | MIT |
| KaTeX (math in notes), Pele (diagrams in notes) and codemirror-vim (Vim keys in notes), in the built file | MIT |
| codemirror-helix (Helix keys in notes), in the built file, unmodified ([its source](https://gitlab.com/_rvidal/codemirror-helix)) | MPL-2.0 |
| pdf.js (draws PDFs), in the built file | Apache-2.0 |
| three.js (draws 3D models), in the built file | MIT |
| The Painting view, based on Krita (its tools, brush engines, panels and file formats follow Krita's source) | GNU GPL, as Krita's (version 2 or later for most of its code, 3 or later as a whole); canvast's GPL v3 or later covers it |
| Krita's default brush presets and their tips (82 and 26, from its default bundle), in the built file | CC0 1.0, by David Revoy (Deevad) with derivations of the brushes of Ramon Miranda and others |
| Electron and Chromium, in the desktop packages | MIT and Chromium's licences (inside the packaged app) |
| Space Grotesk, two library files in `showcase.canvast` | SIL Open Font License 1.1, copyright 2020 The Space Grotesk Project Authors ([OFL.txt](scripts/showcase/fonts/OFL.txt)) |
| The studies in `scripts/showcase/art/`, shown in the manual's and the website's pictures | By @emarpiee, shown with the artist's permission, all rights reserved; not under canvast's licence; see [CREDITS.md](docs/screenshots/CREDITS.md) |

The notices of what the built file bundles are embedded at its top, with canvast's own licence, and listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Development-only tools, which are not shipped: TypeScript, esbuild, Vitest, Playwright and electron-builder.

A history of changes is in [CHANGELOG.md](CHANGELOG.md).
