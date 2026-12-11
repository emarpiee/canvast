/** What a thing on a canvas is called, wherever its kind is said (the canvas search, the Ctrl list, Layers, an export's file name). */
import { describeFile } from "../assets/file-kind";
import { isBackdrop } from "../doc/model";
import type { CanvasObject } from "../doc/model";
import { SHAPE_NAMES } from "../doc/path";
import { noteKindOf } from "../notes/note-file";

/** `file`: a placed file's name in the library, when known. `parent`: the sheet it is on (a comic page's panel is a sheet on a page). */
export function kindName(o: CanvasObject, file = "", parent?: CanvasObject): string {
  if (o.kind === "stroke") return "Stroke";
  if (o.kind === "text") return "Text";
  if (o.kind === "image") {
    if (o.media) return { video: "Video", gif: "GIF", audio: "Audio" }[o.media.kind];
    return noteKindOf(file) ? "Note" : describeFile(file, "image/").category; // (a PDF's or a 3D model's card by what its file is)
  }
  if (o.container) return o.container.comic ? "Page" : parent?.kind === "path" && parent.container?.comic ? "Panel" : "Sheet";
  if (isBackdrop(o)) return "Adjustment";
  return o.params?.link ? "Connector" : SHAPE_NAMES[o.shape ?? "path"];
}
