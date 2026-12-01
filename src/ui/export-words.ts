// The words for taking work out of canvast and bringing it back: one set for every menu, button, command, dialog and progress line, so they
// read the same wherever they are. A backup is the whole workspace (the way back); an export is a part of it, or its files. A new way out or
// in takes its words from here: `npm run check:components` refuses the old wordings anywhere else.

export type ExportScope = "workspace" | "board" | "canvas" | "folder" | "item" | "items";
const THE: Readonly<Record<ExportScope, string>> = { workspace: "the workspace", board: "a board", canvas: "a canvas", folder: "the folder", item: "the item", items: "the selected items" };
const ITS: Readonly<Record<ExportScope, string>> = { workspace: "every file of the workspace", board: "the files it uses", canvas: "the files it uses", folder: "the files in it", item: "its file", items: "their files" };

export const EXPORT_WORDS = {
  /** The whole workspace, everything (its files and settings too), as one .canvast file: what puts it back. */
  backup: { label: "Back up the workspace", hint: "All of it, one .canvast file: the way back", progress: "Backing up the workspace" },
  /** Only what changed since the last backup, as a .canvast file added after it. */
  changes: { label: "Back up the changes", hint: "Only what changed since the last backup", progress: "Backing up the changes" },
  /** A part of the workspace (a board, a canvas, a folder, items) as a .canvast file, to keep or to share. */
  canvast: (s: ExportScope) => ({ label: "Export as .canvast", title: `Export ${THE[s]} as .canvast`, hint: "A file to keep or share: Import opens it", progress: "Exporting as .canvast" }),
  /** The original files, as they are, in a ZIP. */
  zip: (s: ExportScope) => ({ label: "Export the files as ZIP", title: s === "workspace" ? "Export the workspace's files as ZIP" : `Export the files of ${THE[s]} as ZIP`, hint: `${ITS[s][0]!.toUpperCase()}${ITS[s].slice(1)}, as they are`, progress: "Exporting the files as ZIP" }),
  /** A library folder's files, under their names: as a ZIP, or as a folder on the disk (the desktop app). */
  folderFiles: { label: "Export the files…", title: "Export the files of a folder", hint: "As a ZIP, or a folder (desktop app)", progress: "Exporting the files" },
  /** A .canvast file (a backup or an export) or a ZIP brought into this workspace. */
  import: { label: "Import a .canvast or ZIP…", hint: "A backup or an export, into this workspace" },
} as const;
