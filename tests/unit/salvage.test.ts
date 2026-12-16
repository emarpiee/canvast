import { describe, expect, it } from "vitest";
import { type SerializedObject, deserializeObject, serializeObject } from "../../src/doc/model";
import { salvageLine, salvageObject } from "../../src/doc/salvage";
import { readCanvasData } from "../../src/storage/archive";
import { EVERY, complete } from "./every-object";

const stored = (): SerializedObject[] => EVERY.map((o) => JSON.parse(JSON.stringify(serializeObject(o))) as SerializedObject);

describe("a canvas goes out to a file and comes back whole (HH1)", () => {
  it("one of every kind of object, with every property it can have, is the same after it", () => {
    expect(complete).toBe(true);
    const problems: string[] = [], back = readCanvasData(JSON.parse(JSON.stringify({ objects: stored(), frames: [] })), "All", problems, new Set());
    expect(problems).toEqual([]);
    expect(back.objects.map((o) => JSON.parse(JSON.stringify(serializeObject(o))))).toEqual(stored());
    for (const o of EVERY) for (const k of Object.keys(o)) expect(Object.keys(deserializeObject(serializeObject(o))), `${o.kind}: ${k}`).toContain(k);
  });

  it("an object with something this version does not know is kept without it, and what was given up is said; storage in good order says nothing", () => {
    const [path, , stroke] = stored() as Array<Record<string, unknown>>;
    const odd = [{ ...path, fill: { type: "hologram", avg: "#336699" } }, { ...stroke, id: "7".repeat(32), adjust: { sparkle: 3 } }, { ...stroke, id: "8".repeat(32), pen: { kind: "quill" }, blend: "glow" }, { id: "9".repeat(32), kind: "cloud" }];
    const problems: string[] = [], back = readCanvasData({ objects: odd, frames: [] }, "Canvas 1", problems, new Set());
    expect(back.objects).toHaveLength(3);
    expect(back.objects[0]).toMatchObject({ kind: "path", fill: "#336699", width: 2 });
    expect(back.objects[1]).not.toHaveProperty("adjust");
    expect(problems[0]).toContain("3 objects on “Canvas 1” have something this version does not know");
    expect(problems[0]).toContain("effects (");
    expect(problems[1]).toContain("1 damaged object");
    expect(salvageObject(stored()[0]!).lost).toEqual([]);
    expect(salvageLine("x", [])).toBeNull();
  });
});
