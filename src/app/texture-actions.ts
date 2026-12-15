import { commands, pressCommand } from "../commands/registry";
/**
 * What the paint chooser needs for texture fills (ADR 0154) from the app: choosing the source on the canvas, taking a picture file into the
 * library, the average colour of a source, and words for it. The controls themselves are `ui/texture-editor.ts`.
 */
import type { DocumentStore } from "../doc/document-store";
import { rootsOf } from "../doc/containers";
import type { CanvasObject } from "../doc/model";
import type { TextureSource } from "../doc/texture";
import { averageColour, textureUnits } from "../render/texture";
import { plural } from "../doc/plural";
import type { TextureHost } from "../render/texture";
import type { EditorState } from "./editor-state";
import { holdColourPopover } from "../ui/colour-popover";
import type { TextureHooks } from "../ui/texture-editor";
import { openLibraryPicker } from "../ui/library-picker";
import type { LibraryPicture } from "../ui/library-picker";

export function createTextureHooks(deps: {
  doc: DocumentStore;
  editor: EditorState;
  host: TextureHost;
  /** A picture file into the library: its hash, or null when it is not a picture. */
  importPicture(file: File): Promise<string | null>;
  /** The pictures of the library (still pictures that can be shown), for the chooser. */
  libraryPictures(): Promise<LibraryPicture[]>;
  nameOf(hash: string): string | undefined;
  /** A message for the person (empty: take the message away). */
  say(text: string): void;
}): TextureHooks {
  const { editor, host } = deps;
  let finish: ((src: TextureSource | null, back?: boolean) => void) | null = null;
  const end = (src: TextureSource | null, back = true): void => finish?.(src, back);
  // view-state: (Enter and Escape press the bar's two commands while the objects of a fill are chosen)
  document.addEventListener(
    "keydown",
    (e) => {
      if (!finish || (e.key !== "Escape" && e.key !== "Enter") || (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable], dialog, .pop-menu") || (e.key === "Enter" && (e.target as HTMLElement).closest?.("button"))) return;
      e.preventDefault();
      e.stopImmediatePropagation(); // (the chooser and the popover it came from stay open)
      void pressCommand(e.key === "Enter" ? "fill.useSelected" : "fill.cancelChoosing", {}, "key");
    },
    true,
  );
  deps.doc.subscribe((source) => void (source === "load" && end(null, false))); // (another canvas: what was selected here is gone)
  // (a picture file chosen for a fill or an outline is kept in the library: a command, as every change is, ADR 0205)
  commands.setProvider("fill-import", () => [
    { id: "fill.importPicture", group: "Properties", kind: "selection", title: "Import fill picture", hint: "Into the library, for the fill", risk: "edit", why: () => null,
      options: [{ name: "file", type: "json", doc: "the picture file (in the page)", required: true }],
      exec: async (o) => {
        if (!(o["file"] instanceof File)) return { ok: false, error: '"file" is a picture file (in the page).' };
        const hash = await deps.importPicture(o["file"]);
        return hash ? { ok: true, value: hash } : { ok: false, error: "That file could not be imported." };
      } },
  ]);
  return {
    /**
     * The objects (or the picture) of a fill are selected as anything is: a click, Shift, a box, the lasso, Ctrl+click, the Layers, with the
     * view panned and zoomed meanwhile. The shape being filled is put aside and selected again after. A picture is taken as soon as it is
     * selected; objects when the person says so (the Actions bar, Enter).
     */
    pickSource: (kind, now = []) =>
      new Promise((resolve) => {
        end(null); // (a pick that is still waiting is over)
        const was = { ids: [...editor.selection], entered: [...editor.entered], tool: editor.tool, made: [...editor.made] };
        const own = new Set(was.ids);
        const chosen = (): CanvasObject[] => rootsOf(deps.doc.ordered().filter((o) => editor.selection.has(o.id) && !own.has(o.id))); // (a sheet is what is on it too)
        const say = (): void => deps.say(kind === "image" ? "Select a picture, on the canvas or in the Layers (Esc cancels)." : "Select what to repeat, any way you like: Shift adds, a drag draws a box, the Layers too. Enter uses it, Esc cancels.");
        const off = editor.subscribe(() => {
          if (kind !== "image" || !editor.selection.size) return;
          const pic = chosen().find((o) => o.kind === "image" && !o.media);
          // (a moment later: the click that selected it ends first)
          if (pic?.kind === "image") queueMicrotask(() => end({ kind: "asset", hash: pic.assetId }));
        });
        finish = (src, back = true) => {
          finish = null;
          off();
          editor.sourcePick = null;
          holdColourPopover(false);
          if (back) {
            if (editor.tool !== was.tool) editor.setTool(was.tool);
            editor.entered = was.entered;
            editor.select(was.ids.filter((id) => deps.doc.get(id)));
            for (const id of was.made) editor.made.add(id);
          }
          deps.say("");
          resolve(src);
        };
        holdColourPopover(true);
        editor.sourcePick = {
          kind,
          count: () => textureUnits(chosen().map((o) => o.id)).length,
          use: () => {
            const ids = chosen().map((o) => o.id);
            if (kind === "objects" && ids.length) end({ kind: "objects", ids });
          },
          cancel: () => end(null),
        };
        if (editor.tool !== "select") editor.setTool("select");
        editor.entered = [];
        editor.select(now.filter((id) => deps.doc.get(id)));
        say();
      }),
    async chooseFromLibrary(anchor) {
      const hash = await openLibraryPicker(anchor, await deps.libraryPictures());
      return hash ? { kind: "asset", hash } : null;
    },
    async importFile(file) {
      const r = await commands.execute("fill.importPicture", { file });
      return r.ok && typeof r.value === "string" ? { kind: "asset", hash: r.value } : null;
    },
    avg(src) {
      const source = src.kind === "asset" ? host.picture(src.hash, 64)?.source : host.objects(src.ids, 16)?.canvas;
      return source ? averageColour(source) : "#808080";
    },
    describe(src) {
      if (src.kind === "asset") return `Picture ${deps.nameOf(src.hash) ?? src.hash.slice(0, 8)}`;
      return plural(textureUnits(src.ids).length, "object"); // (a group or a sheet is one)
    },
  };
}
