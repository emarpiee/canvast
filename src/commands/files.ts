import type { Options, ResolvedCommand } from "./types";

/**
 * The commands that reach the person's files: list or tell their names, read them, or put them on a canvas (the Library's, its folders' and
 * trash's, notes', the viewer's). An outside caller's first one asks the person (registry.ts); a new command that reaches files and is not of
 * these areas says so itself (`files`).
 */
const AREAS = /^(library|libraryFolder|folder|file|viewer|notes?|trash|photocraft|pins)[.:]/;
const ONES = new Set([
  "find.library", "edit.copyFile", "item.open", "item.editNote", "item.makeNotes", "item.showInLibrary", "canvas.importFiles", "canvas.drop", "canvas.newNoteAt", "fill.importPicture",
  "picture.photocraft", "artcraft.photocraft.open", "export.svgToLibrary", "workspace.checkFiles", "workspace.checkFilesQuick", "macro.recent", "macro.fromRecent",
]);

export const reachesFiles = (c: ResolvedCommand, options: Options): boolean => AREAS.test(c.id) || ONES.has(c.id) || (c.files?.(options) ?? false);
