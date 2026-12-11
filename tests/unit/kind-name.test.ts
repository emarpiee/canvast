import { expect, it } from "vitest";
import type { CanvasObject } from "../../src/doc/model";
import { kindName } from "../../src/search/kind-name";

it("each thing on a canvas is called by what it is", () => {
  const o = (v: object): CanvasObject => v as CanvasObject;
  const page = o({ kind: "path", container: { clip: true, comic: {} } });
  expect([
    kindName(o({ kind: "stroke" })), kindName(o({ kind: "text" })), kindName(o({ kind: "path", shape: "rect", container: { clip: true } })), kindName(page),
    kindName(o({ kind: "path", container: { clip: true } }), "", page), kindName(o({ kind: "path", shape: "rect" })), kindName(o({ kind: "path", shape: "balloon" })),
    kindName(o({ kind: "path" })), kindName(o({ kind: "path", params: { link: {} } })), kindName(o({ kind: "image" }), "a.png"), kindName(o({ kind: "image", media: { kind: "video" } }), "a.mp4"),
    kindName(o({ kind: "image" }), "words.md"), kindName(o({ kind: "image" })),
  ]).toEqual(["Stroke", "Text", "Sheet", "Page", "Panel", "Rectangle", "Speech balloon", "Path", "Connector", "Picture", "Video", "Note", "Picture"]);
});
