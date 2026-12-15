import { describe, expect, it } from "vitest";
import * as D from "../../src/core/dyadic";
import { paintedWith } from "../../src/app/actions";
import { linkedUpdates } from "../../src/app/style-sync";
import { DocumentStore } from "../../src/doc/document-store";
import { deserializeObject, newObjectId, serializeObject } from "../../src/doc/model";
import type { ImageObject, PathObject } from "../../src/doc/model";
import { rectSubs } from "../../src/doc/path";
import { StyleLibrary, type StyleItem } from "../../src/assets/styles";
import { followMerged, followModes } from "../../src/app/style-commands";
import type { Gradient } from "../../src/doc/paint";

const path = (extra: Partial<PathObject> = {}): PathObject => ({ id: newObjectId(), kind: "path", anchor: { x: D.ZERO, y: D.ZERO }, unit: 0, z: 1, opacity: 1, attachmentTargetId: null, sub: rectSubs(0, 0, 10, 10), fill: "#112233", stroke: null, width: 2, ...extra });
const colour = (id: string, c: string): StyleItem => ({ id, kind: "colour", name: "wow", at: 0, data: c });

describe("objects that follow a saved colour (ADR 0157)", () => {
  it("applying a style links the part; changing the part by hand unlinks it", () => {
    const linked = paintedWith(path(), { fill: "#ff0000" }, { fill: "s1" }) as PathObject;
    expect(linked.fill).toBe("#ff0000");
    expect(linked.styles).toEqual({ fill: "s1" });
    expect(paintedWith(linked, { fill: "#00ff00" }).styles).toBeUndefined();
    expect(paintedWith(linked, { stroke: "#00ff00" }).styles, "another part leaves the link").toEqual({ fill: "s1" });
  });
  it("a picture has no fill: a style put on its fill changes nothing", () => {
    const pic = { id: "i", kind: "image", anchor: { x: D.ZERO, y: D.ZERO }, unit: 0, z: 1, opacity: 1, attachmentTargetId: null, w: 10, h: 10, hash: "h" } as unknown as ImageObject;
    expect(paintedWith(pic, { fill: "#ff0000" }, { fill: "s1" })).toBe(pic);
  });
  it("a style that changed is put on the objects that follow it, and only on them", () => {
    const doc = new DocumentStore();
    const a = paintedWith(path(), { fill: "#ff0000" }, { fill: "s1" }) as PathObject;
    const b = path({ fill: "#ff0000" }); // the same colour, not linked
    doc.load([a, b]);
    expect(linkedUpdates(doc, [colour("s1", "#ff0000")])).toEqual([]);
    const next = linkedUpdates(doc, [colour("s1", "#0000ff")]) as PathObject[];
    expect(next.map((o) => [o.id, o.fill])).toEqual([[a.id, "#0000ff"]]);
    expect(next[0]!.styles).toEqual({ fill: "s1" });
  });
  it("a colour of a palette is followed by its id, wherever it stands in it", () => {
    const doc = new DocumentStore(), a = paintedWith(path(), { fill: "#ff0000" }, { fill: "p:one" }) as PathObject;
    doc.load([a]);
    const palette = (colours: unknown[]): StyleItem => ({ id: "p", kind: "palette", name: "P", at: 0, data: { colours } });
    expect((linkedUpdates(doc, [palette([{ c: "#00ff00" }, { c: "#0000ff", id: "one" }])]) as PathObject[])[0]!.fill).toBe("#0000ff");
    expect((linkedUpdates(doc, [palette([{ c: "#00ff00" }])]) as PathObject[])[0]!.styles, "the colour is gone from it").toBeUndefined();
  });
  it("two styles made one: what followed the one that went follows the other, on a canvas opened later too", async () => {
    let n = 0;
    const l = new StyleLibrary(async () => undefined, () => (++n).toString(16).padStart(32, "0"));
    const from = (await l.add("colour", "A", "#ff0000"))!, to = (await l.add("colour", "B", "#0000ff"))!;
    const doc = new DocumentStore();
    doc.load([paintedWith(path(), { fill: "#ff0000" }, { fill: from.id }) as PathObject]);
    expect(await l.merge(from.id, to.id)).toBe(true);
    const next = followMerged(doc, l) as PathObject[];
    expect(next.map((o) => [o.fill, o.styles])).toEqual([["#0000ff", { fill: to.id }]]);
    doc.load(next);
    expect(followMerged(doc, l)).toEqual([]);
  });
  it("modes: what is on a sheet shows its styles in the sheet's mode, put there later or with the mode changed; another sheet keeps its own", async () => {
    let n = 0;
    const l = new StyleLibrary(async () => undefined, () => (++n).toString(16).padStart(32, "0")), sky = (await l.add("colour", "Sky", "#88ccff"))!;
    expect(await l.setMode(sky.id, "Night", "#101840")).toBe(true);
    expect(await l.setMode(sky.id, "Night", "blue")).toBe(false);
    expect(l.modes()).toEqual(["Night"]);
    const was = DocumentStore.follow, doc = new DocumentStore();
    DocumentStore.follow = (d, next) => followModes(d, next, l);
    try {
      const sheet = path({ container: { clip: true } }), other = path({ container: { clip: true } }), on = (parent: string) => paintedWith(path({ parent }), { fill: "#88ccff" }, { fill: sky.id }) as PathObject, a = on(sheet.id), b = on(other.id);
      doc.load([sheet, other, a, b]);
      const fill = (o: PathObject) => (doc.get(o.id) as PathObject).fill;
      doc.commit(doc.transaction("mode", [{ ...sheet, container: { clip: true, mode: "Night" } }]));
      expect([fill(a), fill(b)]).toEqual(["#101840", "#88ccff"]);
      const c = on(sheet.id), g: Gradient = { type: "linear", x0: 0, y0: 0, x1: 1, y1: 0, stops: [{ o: 0, c: "#88ccff", link: sky.id }, { o: 1, c: "#ffffff" }] }, d = path({ parent: sheet.id, fill: g });
      doc.commit(doc.transaction("new ones", [c, d]));
      expect(fill(c)).toBe("#101840");
      expect((fill(d) as Gradient).stops.map((s) => s.c), "a colour inside a gradient too").toEqual(["#101840", "#ffffff"]);
      doc.commit(doc.transaction("off", [{ ...(doc.get(sheet.id) as PathObject), container: { clip: true } }]));
      expect([fill(a), fill(c), (fill(d) as Gradient).stops[0]!.c]).toEqual(["#88ccff", "#88ccff", "#88ccff"]);
      doc.undo();
      expect(fill(a), "one step with its sheet").toBe("#101840");
    } finally {
      DocumentStore.follow = was;
    }
  });
  it("a style that is gone unlinks the object and keeps its paint", () => {
    const doc = new DocumentStore();
    const a = paintedWith(path(), { stroke: "#ff0000" }, { stroke: "s1" }) as PathObject;
    doc.load([a]);
    const [n] = linkedUpdates(doc, []) as PathObject[];
    expect(n!.stroke).toBe("#ff0000");
    expect(n!.styles).toBeUndefined();
  });
  it("the links are stored and read back", () => {
    const a = paintedWith(path(), { fill: "#ff0000" }, { fill: "s1" }) as PathObject;
    expect(deserializeObject(JSON.parse(JSON.stringify(serializeObject(a)))).styles).toEqual({ fill: "s1" });
  });
  it("undo after an update brings back the old paint with its link; an update is a step only when there are steps, whoever made them", () => {
    const doc = new DocumentStore();
    const a = paintedWith(path(), { fill: "#ff0000" }, { fill: "s1" }) as PathObject;
    doc.load([a]);
    doc.refit("style", linkedUpdates(doc, [colour("s1", "#0000ff")]));
    expect((doc.get(a.id) as PathObject).fill).toBe("#0000ff");
    expect(doc.canUndo, "a quiet change leaves nothing to undo").toBe(false);
    doc.commit(doc.transaction("x", linkedUpdates(doc, [colour("s1", "#00ff00")])));
    // an AI agent changes the style while the steps are the person's: not a step of its own yet, but a history all the same (AA1)
    const was = DocumentStore.actor;
    DocumentStore.actor = () => "agent-1";
    try {
      expect(doc.canUndo).toBe(false);
      doc.refit("style", linkedUpdates(doc, [colour("s1", "#ffffff")]));
      expect((doc.get(a.id) as PathObject).fill).toBe("#ffffff");
      doc.undo();
    } finally {
      DocumentStore.actor = was;
    }
    expect((doc.get(a.id) as PathObject).fill).toBe("#00ff00");
    doc.undo();
    expect((doc.get(a.id) as PathObject).fill).toBe("#0000ff");
  });
});
