import { commands, pressCommand } from "../commands/registry";
/**
 * What the paint chooser needs for texture fills (ADR 0154) from the app: choosing the source on the canvas, taking a picture file into the
 * library, the average colour of a source, and words for it. The controls themselves are `ui/texture-editor.ts`.
 */
import type { DocumentStore } from "../doc/document-store";
import { rootsOf } from "../doc/containers";
import type { CanvasObject, ImageObject } from "../doc/model";
import type { TextureSource } from "../doc/texture";
import { mainColour } from "../doc/motif-colours";
import { averageColour, textureUnits } from "../render/texture";
import { plural } from "../doc/plural";
import { labelOf } from "../ui/layers-panel";
import { shapesOf } from "./texture-host";
import type { TextureHost } from "../render/texture";
import type { EditorState } from "./editor-state";
import { holdColourPopover } from "../ui/colour-popover";
import type { TextureHooks } from "../ui/texture-editor";
import { openLibraryPicker } from "../ui/library-picker";
import type { LibraryPicture } from "../ui/library-picker";

/** The most letters of a name on a button. */
const NAME_SHOWN = 24;

export function createTextureHooks(deps: {
  /** The names of the Library's files, by hash. */
  names(): ReadonlyMap<string, string>;
  doc: DocumentStore;
  editor: EditorState;
  host: TextureHost;
  /** A picture file into the library: its hash, or null when it is not a picture. */
  importPicture(file: File): Promise<string | null>;
  /** The pictures of the library (still pictures that can be shown), for the chooser. */
  libraryPictures(): Promise<LibraryPicture[]>;
  nameOf(hash: string): string | undefined;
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
  /** What these are called in the Layers: a group by its name, a sheet or a shape by its own; the first two names, and how many more. */
  const namesOf = (units: ReadonlyArray<readonly string[]>): string => {
    const count = new Map<string, number>();
    for (const ids of units) {
      const objs = ids.map((id) => deps.doc.get(id)).filter((o): o is CanvasObject => !!o);
      if (!objs.length) continue;
      const top = rootsOf(objs), gid = top.length > 1 ? top[0]!.groups?.find((g) => top.every((o) => o.groups?.includes(g))) : undefined;
      const name = gid ? (top[0]!.groupNames?.[gid] ?? "Group") : labelOf(top[0]!, deps.names()).text;
      const short = name.length > NAME_SHOWN ? `${name.slice(0, NAME_SHOWN - 1)}…` : name;
      count.set(short, (count.get(short) ?? 0) + 1);
    }
    const shown = [...count].slice(0, 2), more = [...count].slice(2).reduce((n, [, k]) => n + k, 0);
    return shown.map(([name, k]) => (k > 1 ? `${name} ×${k}` : name)).join(", ") + (more ? ` and ${more} more` : "");
  };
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
     * view panned and zoomed meanwhile, and used when the person says so (the Actions bar, Enter). The shape being filled is put aside and
     * selected again after.
     */
    pickSource: (kind, now = []) =>
      new Promise((resolve) => {
        end(null); // (a pick that is still waiting is over)
        const was = { ids: [...editor.selection], entered: [...editor.entered], tool: editor.tool, made: [...editor.made] };
        const own = new Set(was.ids);
        const chosen = (): CanvasObject[] => rootsOf(deps.doc.ordered().filter((o) => editor.selection.has(o.id) && !own.has(o.id))); // (a sheet is what is on it too)
        // (what a fill takes of it: objects as they are selected; a picture, the one still picture among them, in a group or on a sheet too)
        const pictures = (): ImageObject[] => [...new Map(shapesOf(deps.doc, chosen().map((o) => o.id)).map((id) => deps.doc.get(id)).filter((o): o is ImageObject => o?.kind === "image" && !o.media).map((o) => [o.assetId, o])).values()]; // (one file placed twice is one picture)
        const take = (apart: boolean): TextureSource | null => {
          if (kind === "image") {
            const list = pictures();
            return list.length === 1 ? { kind: "asset", hash: list[0]!.assetId } : null;
          }
          const ids = chosen().map((o) => o.id);
          return ids.length ? { kind: "objects", ids, ...(apart ? { parts: true } : {}) } : null;
        };
        finish = (src, back = true) => {
          finish = null;
          editor.sourcePick = null;
          holdColourPopover(false);
          if (back) {
            if (editor.tool !== was.tool) editor.setTool(was.tool);
            editor.entered = was.entered;
            editor.select(was.ids.filter((id) => deps.doc.get(id)));
            for (const id of was.made) editor.made.add(id);
          }
          resolve(src);
        };
        holdColourPopover(true);
        editor.sourcePick = {
          hint: `Select the ${kind === "image" ? "picture to fill with" : "objects to repeat"}, here or in the Layers · Shift adds · drag a box · Enter uses ${kind === "image" ? "it" : "them"} · Esc cancels`,
          bar: () => {
            const ids = chosen().map((o) => o.id);
            if (kind === "image") {
              const list = pictures(), n = list.length;
              return { ready: n === 1, whole: false, say: n === 1 ? namesOf([[list[0]!.id]]) : n ? `${plural(n, "picture")}: select one` : ids.length ? "No still picture" : "Select a picture" };
            }
            const units = textureUnits(ids), n = units.length, shapes = shapesOf(deps.doc, ids).length;
            return { ready: n > 0, whole: shapes > n, say: !n ? "Select objects" : n > 1 ? `${plural(n, "object")}: ${namesOf(units)}` : `${namesOf(units)}${shapes > 1 ? `, ${plural(shapes, "shape")}` : ""}` };
          },
          use: (apart = false) => {
            const src = take(apart);
            if (src) end(src);
          },
          cancel: () => end(null),
        };
        if (editor.tool !== "select") editor.setTool("select");
        editor.entered = [];
        editor.select(now.filter((id) => deps.doc.get(id)));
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
    mains(src) {
      if (src.kind === "asset") return [this.avg(src)];
      return textureUnits(src.ids, src.parts).slice(0, 60).map((ids) => {
        const own = mainColour(ids.map((id) => deps.doc.get(id)).filter((o): o is CanvasObject => !!o)), tile = own ? null : host.objects(ids, 16);
        return own ?? (tile ? averageColour(tile.canvas) : "#808080");
      });
    },
    motifs: (src) => (src.kind === "asset" ? [] : textureUnits(src.ids, src.parts).map((ids) => ({ ids, name: namesOf([ids]) }))),
    describe(src) {
      if (src.kind === "asset") return `Picture ${deps.nameOf(src.hash) ?? src.hash.slice(0, 8)}`;
      const units = textureUnits(src.ids, src.parts); // (a group or a sheet is one)
      return units.length > 1 ? `${plural(units.length, "object")}: ${namesOf(units)}` : namesOf(units);
    },
  };
}
