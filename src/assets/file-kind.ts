import { noteKindOf } from "../notes/note-file";
import { isArtFile } from "./art-preview";
/**
 * Any file can go in the library (ADR 0078). What the browser can show is shown (pictures, video, audio, GIF); every other file, and any
 * picture, video or sound the browser cannot read, is kept as it is and shown as a card with its extension, its name and what it is, with
 * the buttons that make sense for it (download it; open it in a tab when a browser can show it).
 */

/** Pictures, videos and sounds are the types the browser may be able to show. */
export const isMediaType = (type: string): boolean => /^(image|video|audio)\//.test(type);

/** Shown as a card: not something the browser can show (any other file), or a picture, video or sound it could not read. */
export const isCard = (x: { type: string; card?: boolean }): boolean => !isMediaType(x.type) || x.card === true;

/** A font file (shown by its letters: a thumbnail of "Aa" in that font). */
export const isFontFile = (x: { type: string; name: string }): boolean => /^font\//.test(x.type) || /^(TTF|OTF|WOFF2?|TTC)$/.test(extOf(x.name));

/** A PDF (its pages are drawn). */
export const isPdfFile = (x: { type?: string; name: string }): boolean => x.type === "application/pdf" || extOf(x.name) === "PDF";

/** A 3D model this app reads. */
export const isModelFile = (name: string): boolean => ["GLB", "GLTF", "STL", "OBJ", "PLY", "BLEND"].includes(extOf(name));

/** A ZIP or a comic book (CBZ: a ZIP of its pages), opened in the archive view. */
export const isArchiveFile = (name: string): boolean => ["ZIP", "CBZ"].includes(extOf(name));
/** A comic book: it opens on its pages. */
export const isComicFile = (name: string): boolean => extOf(name) === "CBZ";

/** A file card with a thumbnail of its own (a font's letters, a note's page, a PDF's first page, a 3D model's view), else a card shows the file tile. */
export const hasThumb = (x: { type: string; name: string; card?: boolean }): boolean => !isCard(x) || isFontFile(x) || isArtFile(x.name) || noteKindOf(x.name) !== null || isPdfFile(x) || isModelFile(x.name) || isArchiveFile(x.name) || (x.card === true && x.type.startsWith("video/"));

/** The extension of a file name, upper case and at most eight letters or digits; "" when there is none. */
export function extOf(name: string): string {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name.trim());
  return m ? m[1]!.toUpperCase() : "";
}

/** A copy a program saved by itself: `a.kra~` (the mark of a backup on Linux, Krita's among them) or `a-autosave.kra`. */
export const isAutoCopy = (name: string): boolean => /~$|-autosave\.[^.]+$/i.test(name.trim());
/** The one way the app says so. */
export const AUTO_COPY_NOTE = "An automatic backup its program saved by itself, not your own save.";

/** What to say on the chip: the extension (with its `~` on a backup copy, which is listed apart), else the subtype of the type ("model/gltf-binary" is GLTF-BINARY, cut to eight), else FILE. */
export function chipOf(name: string, type: string): string {
  const e = extOf(name.trim().replace(/~$/, ""));
  if (e) return /~\s*$/.test(name) ? `${e}~` : e;
  const sub = /^[a-z]+\/(?:x-|vnd\.)?([a-z0-9+.-]+)/i.exec(type)?.[1];
  return sub && type !== "application/octet-stream" ? sub.toUpperCase().slice(0, 8) : "FILE";
}

interface Category {
  readonly label: string;
  readonly exts: readonly string[];
  /** What to do with it, in one sentence. */
  readonly todo: string;
}

const CATEGORIES: readonly Category[] = [
  { label: "3D model", exts: ["glb", "gltf", "obj", "fbx", "stl", "blend", "3ds", "dae", "usdz", "usd", "usda", "usdc", "ply", "step", "stp", "iges", "igs", "3mf", "skp", "max", "ma", "mb", "c4d", "abc"], todo: "Download it and open it in a 3D viewer or editor, such as Blender." },
  { label: "Document", exts: ["pdf", "doc", "docx", "odt", "rtf", "pages", "epub", "mobi", "tex", "wpd"], todo: "Download it and open it in a reader or word processor." },
  { label: "Spreadsheet", exts: ["xls", "xlsx", "ods", "numbers", "xlsm"], todo: "Download it and open it in a spreadsheet app." },
  { label: "Presentation", exts: ["ppt", "pptx", "odp", "key"], todo: "Download it and open it in a presentation app." },
  { label: "Comic book", exts: ["cbz", "cbr", "cb7"], todo: "Download it and open it in a comic reader." },
  { label: "Archive", exts: ["zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz", "iso", "dmg"], todo: "Download it and unpack it with an archive tool." },
  { label: "Design file", exts: ["psd", "psb", "ai", "xd", "sketch", "fig", "figcraft", "afdesign", "afphoto", "kra", "clip", "xcf", "indd", "eps"], todo: "Download it and open it in the app that made it." },
  { label: "Font", exts: ["ttf", "otf", "woff", "woff2", "eot"], todo: "Download it and install it, or open it in a font viewer." },
  { label: "Text or code", exts: ["txt", "md", "markdown", "csv", "tsv", "json", "xml", "yaml", "yml", "toml", "ini", "log", "html", "htm", "css", "js", "mjs", "ts", "tsx", "jsx", "py", "rb", "go", "rs", "java", "c", "h", "cpp", "hpp", "cs", "php", "sh", "sql", "tex"], todo: "Download it and open it in a text or code editor." },
  { label: "Data", exts: ["db", "sqlite", "sqlite3", "parquet", "npy", "npz", "h5", "hdf5", "mat", "bin", "dat"], todo: "Download it and open it in the program that reads it." },
  { label: "Camera raw", exts: ["raw", "cr2", "cr3", "nef", "arw", "dng", "orf", "rw2", "raf", "heic", "heif"], todo: "Download it and open it in a photo editor, or convert it to PNG or JPEG." },
];

export interface FileDescription {
  /** The extension on the chip. */
  readonly chip: string;
  /** What kind of file this is, in words ("3D model"). */
  readonly category: string;
  /** What to do with it. */
  readonly todo: string;
  /** How a browser tab can show it when asked: a document (PDF) or plain text, else null. */
  readonly openIn: "pdf" | "text" | null;
}

const TEXT_EXTS = new Set(["txt", "md", "markdown", "csv", "tsv", "json", "xml", "yaml", "yml", "toml", "ini", "log"]);

export function describeFile(name: string, type: string): FileDescription {
  const ext = extOf(name.trim().replace(/~$/, "")).toLowerCase();
  const found = CATEGORIES.find((c) => c.exts.includes(ext));
  const t = type.toLowerCase();
  const openIn = ext === "pdf" || t === "application/pdf" ? "pdf" : TEXT_EXTS.has(ext) || t === "text/plain" || t === "text/csv" || t === "application/json" ? "text" : null;
  const category = found?.label ?? (t.startsWith("image/") ? "Picture" : t.startsWith("video/") ? "Video" : t.startsWith("audio/") ? "Audio" : t.startsWith("text/") ? "Text or code" : "File");
  const todo = found?.todo ?? "Download it and open it in the app that made it.";
  return { chip: chipOf(name, type), category, todo, openIn };
}

/** The blob a browser tab can show for this file (a typed copy: PDF as a PDF, text as plain text, never as a page that could run). */
export function viewableBlob(blob: Blob, how: "pdf" | "text"): Blob {
  return new Blob([blob], { type: how === "pdf" ? "application/pdf" : "text/plain;charset=utf-8" });
}

/** A note's picture in the library: the top of its page, this wide for its height (the whole page is as tall as the note). */
export const NOTE_THUMB_RATIO = 4 / 3;

/**
 * The shape of an item's card in the library's grid, width over height: its picture's proportions (between 0.4 and 3); a note's, its
 * picture's (the top of its page), whatever its length, so its card never crops the title off the sides.
 */
export const cardRatio = (e: { name: string; pixelW: number; pixelH: number }): number =>
  noteKindOf(e.name) !== null ? NOTE_THUMB_RATIO : Math.max(0.4, Math.min(3, e.pixelW / Math.max(1, e.pixelH)));
